#!/usr/bin/env node
/**
 * tools/tv-capture-suite.mjs
 * Direct TV screenshot capture suite via Chrome DevTools Protocol (CDP).
 * Captures all 12 documented Twitch NG 2.0.1 screens in 1920x1080 directly
 * from the running app on LG OLED TV ($TV_HOST) using NgShell & NgPlayer.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HOST = process.env.TV_HOST;
const PORT = process.env.TV_PORT || '9998';
const LANG = process.argv[2] || 'ru'; // 'ru' or 'en'
const OUT_DIR = path.resolve(process.argv[3] || `docs/screenshots/${LANG}`);
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
const want = (name) => !ONLY.length || ONLY.includes(name);

if (!HOST) {
  console.error('No TV address: export TV_HOST=<TV_IP> (see tv.env.example)');
  process.exit(2);
}

fs.mkdirSync(OUT_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getWsUrl() {
  const list = await (await fetch(`http://${HOST}:${PORT}/json/list`)).json();
  const tgt = list.find((t) => t.type === 'page' && /com\.twitchng\.tv/.test(t.url || ''));
  if (!tgt) throw new Error('Twitch NG page not found in DevTools targets');
  return tgt.webSocketDebuggerUrl || `ws://${HOST}:${PORT}/devtools/page/${tgt.id}`;
}

async function connect() {
  const wsUrl = await getWsUrl();
  const ws = new WebSocket(wsUrl);
  let seq = 0;
  const pend = new Map();
  ws.addEventListener('message', (ev) => {
    const d = JSON.parse(String(ev.data));
    if (d.id && pend.has(d.id)) {
      pend.get(d.id)(d);
      pend.delete(d.id);
    }
  });
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', (e) => rej(new Error('WS connection error: ' + e)), { once: true });
  });

  const send = (method, params = {}) =>
    new Promise((res) => {
      const id = ++seq;
      pend.set(id, res);
      ws.send(JSON.stringify({ id, method, params }));
    });

  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.error) return { error: r.error.message };
    if (r.result && r.result.exceptionDetails) {
      return { error: (r.result.exceptionDetails.exception || {}).description || r.result.exceptionDetails.text };
    }
    return r.result && r.result.result ? r.result.result.value : r;
  };

  const waitUntil = async (expr, timeoutMs = 12000, stepMs = 250) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      const v = await ev(expr);
      if (v) return v;
      await sleep(stepMs);
    }
    return null;
  };

  const waitScreen = async (keyExpr, min = 1, timeoutMs = 12000) => {
    return waitUntil(
      `(function(){ var s = TwitchNGCore.getScreen(${keyExpr}); return s && !s.loading && s.itemsCount >= ${min} ? s.itemsCount : 0; })()`,
      timeoutMs
    );
  };

  const waitImages = async (timeoutMs = 5000) => {
    await sleep(450);
    await waitUntil(
      `(function(){
        var imgs = document.querySelectorAll('#ng_app .ng-card img[src^="http"]');
        if (!imgs.length) return false;
        var limit = Math.min(imgs.length, 6), ready = 0;
        for (var i = 0; i < limit; i++) if (imgs[i].complete && imgs[i].naturalWidth > 0) ready++;
        return ready >= Math.min(limit, 3);
      })()`,
      timeoutMs,
      250
    );
    await sleep(300);
  };

  const capture = async (name) => {
    console.log(`[${new Date().toISOString()}] Capturing: ${name}...`);
    const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
    if (!r.result || !r.result.data) throw new Error(`No screenshot data returned for ${name}`);
    const outJpg = path.join(OUT_DIR, `${name}.jpg`);
    const tmpJpg = path.join(os.tmpdir(), `tv-${LANG}-${name}-${process.pid}.jpg`);
    fs.writeFileSync(tmpJpg, Buffer.from(r.result.data, 'base64'));
    fs.copyFileSync(tmpJpg, outJpg);
    fs.rmSync(tmpJpg, { force: true });
    const sz = fs.statSync(outJpg).size;
    console.log(`[${new Date().toISOString()}] Saved ${outJpg} (${Math.round(sz / 1024)} KB)`);
  };

  return { ws, send, ev, waitUntil, waitScreen, waitImages, capture };
}

async function run() {
  console.log(`=== Starting TV Capture Suite 2.0.1 for LANG: ${LANG} ===`);
  const c = await connect();
  const origLang = await c.ev(`localStorage.getItem('app_lang_string')`);
  const targetLang = LANG === 'ru' ? 'ru_RU' : 'en_US';

  try {
    // Ensure player is closed and switch app language cleanly
    await c.ev(`(function(){
      if (window.TwitchNGCore && TwitchNGCore.isScene2Visible()) TwitchNGCore.exitPlayer();
      localStorage.setItem('app_lang_string', ${JSON.stringify(targetLang)});
      NgShell.closeModal();
      NgShell.closeDrawer();
      NgShell.closeNav();
    })()`);
    await sleep(300);

    // 1. HOME SCREEN
    if (want('home')) {
      console.log('--- Screen 1: home ---');
      await c.ev(`(function(){ NgShell.go('home'); TwitchNGCore.loadScreen(TwitchNGCore.SCREENS.live, false); })()`);
      await c.waitScreen('TwitchNGCore.SCREENS.live', 3);
      await c.ev(`NgShell.render()`);
      await c.waitImages();
      await c.capture('home');
    }

    // 2. SIDE NAVIGATION DRAWER
    if (want('side')) {
      console.log('--- Screen 2: side ---');
      await c.ev(`NgShell.openNav()`);
      await sleep(500);
      await c.capture('side');
      await c.ev(`NgShell.closeNav()`);
      await sleep(300);
    }

    // 3. CHANNEL HUB (VODs)
    if (want('channel-hub')) {
      console.log('--- Screen 3: channel-hub ---');
      await c.ev(`NgShell.go('channel', { channel: { channelId: '86277097', login: 'buster', displayName: 'buster', partner: true }, tab: 'vod' })`);
      await c.waitScreen('TwitchNGCore.SCREENS.channelVod', 3);
      await c.ev(`NgShell.render()`);
      await c.waitImages();
      await c.capture('channel-hub');
    }

    // 4. CATEGORIES / GAMES
    if (want('games')) {
      console.log('--- Screen 4: games ---');
      await c.ev(`NgShell.go('games')`);
      await c.waitScreen('TwitchNGCore.SCREENS.games', 5);
      await c.ev(`NgShell.render()`);
      await c.waitImages();
      await c.capture('games');
    }

    // 5. CATEGORY HUB (Live)
    if (want('game-streams')) {
      console.log('--- Screen 5: game-streams ---');
      await c.ev(`(function(){
        var s = TwitchNGCore.getScreen(TwitchNGCore.SCREENS.games);
        var it = s && s.items && s.items[0] ? s.items[0] : null;
        var g = it ? NgBrowse.normalizeGame(it.data, it.id) : { id: '509658', name: 'Just Chatting' };
        NgShell.go('category', { game: g, tab: 'live' });
      })()`);
      await c.waitScreen('TwitchNGCore.SCREENS.aGame', 3);
      await c.ev(`NgShell.render()`);
      await c.waitImages();
      await c.capture('game-streams');
    }

    // 6. VIDEOS (VODs)
    if (want('videos')) {
      console.log('--- Screen 6: videos ---');
      await c.ev(`NgShell.go('videos')`);
      await c.waitScreen('TwitchNGCore.SCREENS.vod', 3);
      await c.ev(`NgShell.render()`);
      await c.waitImages();
      await c.capture('videos');
    }

    // 7. CLIPS
    if (want('clips')) {
      console.log('--- Screen 7: clips ---');
      await c.ev(`NgShell.go('clips')`);
      await c.waitScreen('TwitchNGCore.SCREENS.clip', 3);
      await c.ev(`NgShell.render()`);
      await c.waitImages();
      await c.capture('clips');
    }

    // 8. SEARCH CHANNELS
    if (want('search-channels')) {
      console.log('--- Screen 8: search-channels ---');
      await c.ev(`(function(){
        NgShell.go('search');
        TwitchNGCore.setSearchQuery('buster');
        TwitchNGCore.loadScreen(TwitchNGCore.SCREENS.searchChannels, true);
      })()`);
      await c.waitScreen('TwitchNGCore.SCREENS.searchChannels', 3);
      await c.ev(`NgShell.render()`);
      await c.waitImages();
      await c.capture('search-channels');
    }

    // 9. SETTINGS (2-Column Hub, Player & Speed category)
    if (want('settings')) {
      console.log('--- Screen 9: settings ---');
      await c.ev(`NgShell.selectSettingsCategory(2)`);
      await sleep(500);
      await c.capture('settings');
    }

    // 10. WHAT'S NEW (2.0.1 modal)
    if (want('news')) {
      console.log('--- Screen 10: news ---');
      await c.ev(`NgShell.openModal('news')`);
      await sleep(450);
      await c.capture('news');
      await c.ev(`NgShell.closeModal()`);
      await sleep(250);
    }

    // 11 & 12. CINEMA PLAYER (OSD + SPEED DRAWER)
    if (want('player') || want('player-drawer')) {
      console.log('--- Screen 11: player ---');
      await c.ev(`NgShell.go('channel', { channel: { channelId: '86277097', login: 'buster', displayName: 'buster', partner: true }, tab: 'vod' })`);
      await c.waitScreen('TwitchNGCore.SCREENS.channelVod', 1, 12000);
      const vodInfo = await c.ev(`(function(){
        var s = TwitchNGCore.getScreen(TwitchNGCore.SCREENS.channelVod);
        if (!s || !s.items || !s.items.length) return null;
        var raw = s.items[0].data;
        var thumb = String(raw[0] || '').replace('{width}x{height}', '1920x1080').replace('%{width}x%{height}', '1920x1080');
        var ok = TwitchNGCore.playVod(raw, 'channel');
        return { ok: !!ok, thumb: thumb };
      })()`);
      if (!vodInfo || !vodInfo.ok) throw new Error('Failed to launch VOD for player screenshot');
      const s2Ready = await c.waitUntil(`TwitchNGCore.isScene2Visible() && (function(){ var v = document.querySelector('video'); return v && v.readyState >= 2; })()`, 15000, 350);
      if (!s2Ready) throw new Error('Player #scene2 did not become ready with video metadata');
      await sleep(900);

      // Apply darkened VOD thumbnail temporarily during capture so hardware video punch-through is not flattened to white
      if (vodInfo.thumb && /^https:\/\//.test(vodInfo.thumb)) {
        await c.ev(`(function(){
          var s2 = document.getElementById('scene2');
          if (!s2) return;
          s2.style.backgroundImage = 'linear-gradient(rgba(0,0,0,0.22), rgba(0,0,0,0.22)), url("' + ${JSON.stringify(vodInfo.thumb)} + '")';
          s2.style.backgroundSize = 'cover';
          s2.style.backgroundPosition = 'center';
          s2.style.backgroundColor = '#0b0a10';
        })()`);
        await sleep(700);
      }

      if (want('player')) {
        await c.ev(`if (window.NgPlayer && NgPlayer.open) NgPlayer.open()`);
        await sleep(500);
        await c.capture('player');
      }

      if (want('player-drawer')) {
        console.log('--- Screen 12: player-drawer ---');
        await c.ev(`if (window.NgPlayer && NgPlayer.openDrawer) NgPlayer.openDrawer('speed')`);
        await sleep(500);
        await c.capture('player-drawer');
      }

      // Immediately restore #scene2 transparency & exit player
      await c.ev(`(function(){
        if (window.NgPlayer && NgPlayer.closeDrawer) NgPlayer.closeDrawer();
        var s2 = document.getElementById('scene2');
        if (s2) {
          s2.style.backgroundImage = '';
          s2.style.backgroundSize = '';
          s2.style.backgroundPosition = '';
          s2.style.backgroundColor = '';
        }
        if (window.TwitchNGCore && TwitchNGCore.isScene2Visible()) TwitchNGCore.exitPlayer();
      })()`);
      await sleep(500);
    }

    console.log(`=== Done capturing all 12 screens for LANG: ${LANG} ===`);
  } finally {
    await c.ev(`(function(){
      var s2 = document.getElementById('scene2');
      if (s2) {
        s2.style.backgroundImage = '';
        s2.style.backgroundSize = '';
        s2.style.backgroundPosition = '';
        s2.style.backgroundColor = '';
      }
      if (window.TwitchNGCore && TwitchNGCore.isScene2Visible()) TwitchNGCore.exitPlayer();
      var orig = ${JSON.stringify(origLang)};
      if (orig === null) localStorage.removeItem('app_lang_string');
      else localStorage.setItem('app_lang_string', orig);
      NgShell.closeModal();
      NgShell.closeDrawer();
      NgShell.closeNav();
      NgShell.go('home');
    })()`).catch(() => {});
    c.ws.close();
  }
}

run().catch((e) => {
  console.error('Fatal error in tv-capture-suite:', e);
  process.exit(1);
});
