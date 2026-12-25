// ui-lab.mjs - design lab for the Twitch NG UI (dev tool, not a test): runs a BUILT IPK in Chromium like tests/app/twitchng.mjs
// (webOS stubs, 1920x1080, real Twitch API), optionally injects extra CSS / JS on top (iterate without rebuilding), walks the
// main screens and saves screenshots (+ DOM dumps with --dump).
// Usage: node tools/ui-lab.mjs <twitchng.ipk> <outDir> [--css a.css[,b.css]] [--js file.js] [--dump 1]
//   [--screens intro,home,home2,down,side,side2,side3,games,switch,videos,clips,featured,search,search2,user,news,exit,about,settings,player]
// [--fontsets DIR] (screen fonts) [--probe f.js] (a JS expression evaluated at every shot -> probe-<screen>.json, e.g. element boxes)
// [--pre f.js] (a JS expression evaluated before every shot);
// NG_LANG=ru_RU NG_LOCALE=ru-RU for the Russian UI
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const argv = process.argv.slice(2), opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const IPK = path.resolve(argv[0] || ''), OUT = path.resolve(argv[1] || '/tmp/ui-lab');
if (!fs.existsSync(IPK)) { console.error('usage: node tools/ui-lab.mjs <twitchng.ipk> <outDir> [--css f] [--js f] [--screens a,b] [--dump 1]'); process.exit(2); }
// --css a.css,b.css: concatenated into release/githubio/css/ui-lab.css (next to the app's twitchng.css, so url(fonts/...) resolves the
// same way as in a build); each file's sibling fonts/ dir is copied into githubio/css/fonts. --js: inlined after the app scripts.
const CSS_FILES = opt('css') ? opt('css').split(',').map((f) => path.resolve(f)) : [];
const CSS = CSS_FILES.length ? CSS_FILES.map((f) => fs.readFileSync(f, 'utf8')).join('\n') : null, JS = opt('js') ? fs.readFileSync(path.resolve(opt('js')), 'utf8') : null;
const SCREENS = (opt('screens', 'home,side,games,settings,about,exit')).split(','), DUMP = opt('dump', '0') === '1';
// --fontsets DIR: DIR/<name>/fonts.css (+ font files) re-declare 'NG Sans' / 'Roboto' / 'Roboto-Bold'; screen "fonts" shoots the
// home screen once per set (font-<name>.png), same page and data, so only the typeface changes
const FONTSETS = opt('fontsets') ? path.resolve(opt('fontsets')) : null;
const PROBE = opt('probe') ? fs.readFileSync(path.resolve(opt('probe')), 'utf8') : null;
// --pre f.js: a JS expression evaluated right before every shot (e.g. to simulate DOM states the lab cannot reach), then 0.4 s settle
const PRE = opt('pre') ? fs.readFileSync(path.resolve(opt('pre')), 'utf8') : null;
const W = path.join(OUT, '.app');
fs.rmSync(W, { recursive: true, force: true });
for (const d of ['ar', 'root', 'stub/webos-service']) fs.mkdirSync(path.join(W, d), { recursive: true });
execFileSync('ar', ['x', IPK], { cwd: path.join(W, 'ar') });
execFileSync('tar', ['-xzf', path.join(W, 'ar', 'data.tar.gz'), '-C', path.join(W, 'root')]);
const PK = path.join(W, 'root/usr/palm/packages');
const pinfo = JSON.parse(fs.readFileSync(path.join(PK, fs.readdirSync(PK)[0], 'packageinfo.json'), 'utf8'));
const ID = pinfo.app, SID = pinfo.services[0];
const APP = path.join(W, 'root/usr/palm/applications', ID), SVC = path.join(W, 'root/usr/palm/services', SID);
if (FONTSETS) fs.cpSync(FONTSETS, path.join(APP, 'release/githubio/css/fontsets'), { recursive: true });
if (CSS) {
  const cssDir = path.join(APP, 'release/githubio/css');
  fs.writeFileSync(path.join(cssDir, 'ui-lab.css'), CSS);
  for (const f of CSS_FILES) { const fd = path.join(path.dirname(f), 'fonts');
    if (fs.existsSync(fd)) for (const n of fs.readdirSync(fd)) fs.copyFileSync(path.join(fd, n), path.join(cssDir, 'fonts', n)); }
}
fs.writeFileSync(path.join(W, 'stub/webos-service/index.js'),
  'function Service(name) { this.name = name; global.__svc = { name: name, methods: {} }; }\n' +
  'Service.prototype.register = function (m, cb) { global.__svc.methods[m] = cb; return { on: function () {} }; };\nmodule.exports = Service;\n');
process.env.NODE_PATH = path.join(W, 'stub');
createRequire(import.meta.url)('module').Module._initPaths();
createRequire(import.meta.url)(path.join(SVC, JSON.parse(fs.readFileSync(path.join(SVC, 'package.json'), 'utf8')).main));
const svc = global.__svc;
const exe = process.env.CHROMIUM || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', '--disable-web-security', '--no-sandbox'] });
const VP = opt('viewport', '1080p') === '720p' ? { width: 1280, height: 720 } : { width: 1920, height: 1080 };
const ctx = await browser.newContext({ viewport: VP, locale: process.env.NG_LOCALE || 'en-US',
  userAgent: 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 WebAppManager' });
await ctx.exposeFunction('__luna', (uri, params) => new Promise((res) => {
  const m = /^luna:\/\/([^/]+)\/(.+)$/.exec(uri || ''), p = (() => { try { return JSON.parse(params); } catch (e) { return {}; } })();
  if (uri === 'luna://com.webos.service.tv.systemproperty/getSystemInfo') return res(JSON.stringify({ returnValue: true, modelName: 'OLED65M59LA', firmwareVersion: '33.30.97', sdkVersion: '10.3.0' }));
  if (!m || m[1] !== SID || !svc.methods[m[2]]) return res(JSON.stringify({ returnValue: false, errorText: 'unknown ' + uri }));
  svc.methods[m[2]]({ payload: p, respond: (r) => res(JSON.stringify(r)) });
}));
await ctx.addInitScript(({ id, css, js, lang }) => {
  window.PalmSystem = { identifier: id + ' 1001', launchParams: '{}', activate() {}, platformBack() {}, stageReady() {},
    deviceInfo: JSON.stringify({ modelName: 'OLED65M59LA', platformVersion: '33.30.97', platformVersionMajor: 33, screenWidth: 1920, screenHeight: 1080 }) };
  window.PalmServiceBridge = function () {
    const self = this;
    this.call = (uri, params) => { window.__luna(uri, params).then((r) => { if (self.onservicecallback) self.onservicecallback(r); }); };
    this.cancel = () => { self.onservicecallback = null; };
  };
  if (lang) try { localStorage.setItem('app_lang_string', lang); } catch (e) {}
  try { localStorage.setItem('show_feed_player', '1'); } catch (e) {}
  if (css || js) document.addEventListener('DOMContentLoaded', () => {
    if (!/\/release\/index\.html/.test(location.pathname)) return;
    if (css) { const l = document.createElement('link'); l.id = 'ui-lab-css'; l.rel = 'stylesheet'; l.href = 'githubio/css/ui-lab.css?' + Date.now(); document.head.appendChild(l); }
    if (js) { const s = document.createElement('script'); s.textContent = js; document.head.appendChild(s); }
  });
}, { id: ID, css: CSS, js: JS, lang: process.env.NG_LANG || null });
const page = await ctx.newPage();
page.on('console', msg => console.log('PAGE:', msg.text().slice(0, 150)));
const errors = [];
page.on('pageerror', (e) => errors.push(String(e && e.message || e).slice(0, 200)));
await page.goto('file://' + path.join(APP, 'index.html'));
await page.waitForURL(/\/release\/index\.html\?sttv_webos_launch=/, { timeout: 15000 }).catch(() => {});
await page.waitForFunction(() => window.TwitchNG, null, { timeout: 15000 }).catch(() => {});
await page.waitForFunction(() => { const d = document.getElementById('welcome_dialog'); return d && !d.classList.contains('hide'); }, null, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(1200);
const shot = async (n) => { if (PRE) { await page.evaluate(PRE).catch((e) => console.log('pre ' + n + ': ' + e)); await page.waitForTimeout(400); }
  await page.screenshot({ path: path.join(OUT, n + '.png') }); console.log('shot ' + n);
  if (PROBE) fs.writeFileSync(path.join(OUT, 'probe-' + n + '.json'), JSON.stringify(await page.evaluate(PROBE).catch((e) => ({ error: String(e) })), null, 1));
  if (DUMP) fs.writeFileSync(path.join(OUT, 'dom-' + n + '.html'), (await page.content()).replace(/(src|onerror)="(data:|this\.onerror)[^"]*"/g, '$1="…"')); };
const key = async (k, n = 1, ms = 650) => { for (let i = 0; i < n; i++) { await page.keyboard.press(k); await page.waitForTimeout(ms); } await page.waitForTimeout(700); };
if (SCREENS.includes('intro')) await shot('intro');
await key('Enter');
await page.waitForFunction(() => document.querySelectorAll('img').length > 6, null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(2500);
if (DUMP) {
  const d = await page.evaluate(() => {
    const f = document.querySelector('[class*="stream_thumbnail_focused"], .stream_thumbnail_focused') || document.querySelector('[id^="live_thumbdiv"]');
    const card = f ? (f.closest('[id*="cell"]') || f.parentElement) : null;
    const vis = [...document.querySelectorAll('body > *')].filter((e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed').map((e) => e.id || e.className).slice(0, 40);
    return { card: card ? card.outerHTML.slice(0, 6000) : null, focusedClass: f ? f.className : null, top: vis };
  });
  fs.writeFileSync(path.join(OUT, 'dom-home.json'), JSON.stringify(d, null, 1));
  fs.writeFileSync(path.join(OUT, 'dom-full.html'), await page.content());
}
if (SCREENS.includes('home')) await shot('home');
if (SCREENS.includes('fonts') && FONTSETS) {
  await shot('font-0-base');
  for (const n of fs.readdirSync(FONTSETS).filter((d) => fs.existsSync(path.join(FONTSETS, d, 'fonts.css'))).sort()) {
    await page.evaluate((href) => new Promise((res) => { let l = document.getElementById('ng-fontset');
      if (!l) { l = document.createElement('link'); l.id = 'ng-fontset'; l.rel = 'stylesheet'; document.head.appendChild(l); }
      l.onload = () => document.fonts.ready.then(() => setTimeout(res, 1200)); l.href = href; }), 'githubio/css/fontsets/' + n + '/fonts.css');
    await shot('font-' + n);
  }
  await page.evaluate(() => { const l = document.getElementById('ng-fontset'); if (l) l.remove(); });
}
if (SCREENS.includes('home2')) { await key('ArrowRight'); await shot('home2'); await key('ArrowLeft'); }
// down: third row focused = the grid scrolled (rows above pass under the header)
if (SCREENS.includes('down')) { await key('ArrowDown', 2); await page.waitForTimeout(1200); await shot('down'); await key('ArrowUp', 2); }
// ---- New self-owned NgShell captures (real API for browse, mock ONLY for auth-gated channels/history/device-code)
const isRuLab = /^ru/i.test(process.env.NG_LANG || '');
const waitShell = async (ms = 800) => { await page.waitForTimeout(ms); };
const mkPoster = (title, c1, c2) => 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 285 380">' +
  '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient></defs>' +
  '<rect width="285" height="380" fill="url(#g)"/>' +
  '<text x="142" y="205" text-anchor="middle" font-family="sans-serif" font-size="38" font-weight="800" fill="#fff">' + title + '</text></svg>'
);
const mkThumb = (label, c1, c2) => 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">' +
  '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient></defs>' +
  '<rect width="640" height="360" fill="url(#g)"/>' +
  '<circle cx="320" cy="180" r="95" fill="rgba(255,255,255,0.08)"/>' +
  '<text x="320" y="192" text-anchor="middle" font-family="sans-serif" font-size="36" font-weight="800" fill="rgba(255,255,255,0.92)">' + label + '</text></svg>'
);
const labMock = {
  forceActive: false,
  users: [{ index: 0, id: '1', name: 'vyacheslav', displayName: isRuLab ? 'Вячеслав' : 'Vyacheslav', logo: '', hasToken: true }],
  auth: { code: 'WXYZ-4821', uri: 'https://www.twitch.tv/activate' },
  channelInfo: {
    id: '42', login: 'just_ns', displayName: isRuLab ? 'just_ns' : 'tarik', partner: true, followers: 1245000,
    bio: isRuLab ? 'Ежедневные трансляции турниров, разборы патчей и ламповое общение.' : 'Daily esports watch parties, ranked grind, and community nights.',
    isFollowing: true, live: { game_name: isRuLab ? 'Dota 2' : 'VALORANT' }
  },
  gameInfo: {
    id: '29595', name: isRuLab ? 'Dota 2' : 'VALORANT', viewers: isRuLab ? '184,2 тыс.' : '142.8K',
    channels: isRuLab ? '2 410 кан.' : '1,840 ch.', thumb: mkPoster(isRuLab ? 'Dota 2' : 'VAL', '#5B21B6', '#09070F')
  },
  routes: {
    channel: {
      vod: [
        { kind: 'vod', id: 'cv1', channel: isRuLab ? 'just_ns' : 'tarik', login: isRuLab ? 'just_ns' : 'tarik', channelId: '42', partner: true, lang: isRuLab ? 'RU' : 'EN', title: isRuLab ? 'Старпёрхаб — Гранд-финал! День 3' : 'VCT Champions — Grand Finals Day 3', game: isRuLab ? 'Dota 2' : 'VALORANT', views: isRuLab ? '124 тыс.' : '124K', dur: '5:42:10', date: isRuLab ? '23 дек' : 'Dec 23', progress: 62, thumb: mkThumb(isRuLab ? 'День 3 · Гранд-финал' : 'Day 3 · Grand Finals', '#3B1D6A', '#0D0B14') },
        { kind: 'vod', id: 'cv2', channel: isRuLab ? 'just_ns' : 'tarik', login: isRuLab ? 'just_ns' : 'tarik', channelId: '42', partner: true, lang: isRuLab ? 'RU' : 'EN', title: isRuLab ? 'Разбор нового патча и меты' : 'Ranked Grind + Patch Review', game: isRuLab ? 'Dota 2' : 'VALORANT', views: isRuLab ? '88 тыс.' : '88K', dur: '3:15:40', date: isRuLab ? '21 дек' : 'Dec 21', progress: 25, thumb: mkThumb(isRuLab ? 'Разбор патча' : 'Patch Review', '#1E3A5F', '#0B0E17') },
        { kind: 'vod', id: 'cv3', channel: isRuLab ? 'just_ns' : 'tarik', login: isRuLab ? 'just_ns' : 'tarik', channelId: '42', partner: true, lang: isRuLab ? 'RU' : 'EN', title: isRuLab ? 'Шоуматч и общение с чатом' : 'Late Night Variety & Chat', game: isRuLab ? 'Общение' : 'Just Chatting', views: isRuLab ? '61 тыс.' : '61K', dur: '2:48:05', date: isRuLab ? '19 дек' : 'Dec 19', progress: 0, thumb: mkThumb(isRuLab ? 'Шоуматч' : 'Showmatch', '#4C1D4E', '#0D0910') }
      ]
    },
    category: {
      live: [
        { kind: 'live', id: 'gl1', channel: isRuLab ? 'just_ns' : 'tarik', login: isRuLab ? 'just_ns' : 'tarik', channelId: '42', partner: true, lang: isRuLab ? 'RU' : 'EN', title: isRuLab ? 'Плей-офф — карта 3, решающий пик' : 'Playoffs — Map 3 Decider Live', game: isRuLab ? 'Dota 2' : 'VALORANT', viewers: isRuLab ? '54 тыс.' : '54.2K', uptime: isRuLab ? '3 ч 12 мин' : '3h 12m', thumb: mkThumb('LIVE · ' + (isRuLab ? 'Карта 3' : 'Map 3'), '#6D28D9', '#0B0914') },
        { kind: 'live', id: 'gl2', channel: isRuLab ? 'Nix' : 'TenZ', login: isRuLab ? 'nix' : 'tenz', channelId: '43', partner: true, lang: isRuLab ? 'RU' : 'EN', title: isRuLab ? 'Аналитика и каст верхней сетки' : 'Upper Bracket Watch Party', game: isRuLab ? 'Dota 2' : 'VALORANT', viewers: isRuLab ? '32 тыс.' : '31.8K', uptime: isRuLab ? '2 ч 40 мин' : '2h 40m', thumb: mkThumb('LIVE · ' + (isRuLab ? 'Верхняя сетка' : 'Upper Bracket'), '#1D4ED8', '#090C18') },
        { kind: 'live', id: 'gl3', channel: isRuLab ? 'Stray228' : 'FNS', login: isRuLab ? 'stray228' : 'fns', channelId: '44', partner: true, lang: isRuLab ? 'RU' : 'EN', title: isRuLab ? 'Вечерний мм + розыгрыш' : 'Evening Ranked Games', game: isRuLab ? 'Dota 2' : 'VALORANT', viewers: isRuLab ? '19 тыс.' : '18.6K', uptime: isRuLab ? '1 ч 18 мин' : '1h 18m', thumb: mkThumb('LIVE · ' + (isRuLab ? 'Рейтинг' : 'Ranked'), '#9333EA', '#0C0912') }
      ]
    },
    channels: [
      { kind: 'channel', id: '1', channelId: '1', login: 'just_ns', displayName: 'just_ns', partner: true, isLive: true, game: 'Dota 2', viewers: isRuLab ? '54,2 тыс.' : '54.2K' },
      { kind: 'channel', id: '2', channelId: '2', login: 'nix', displayName: 'Nix', partner: true, isLive: true, game: 'Dota 2', viewers: isRuLab ? '31,8 тыс.' : '31.8K' },
      { kind: 'channel', id: '3', channelId: '3', login: 'tarik', displayName: 'tarik', partner: true, isLive: true, game: 'VALORANT', viewers: isRuLab ? '28,4 тыс.' : '28.4K' },
      { kind: 'channel', id: '4', channelId: '4', login: 'shroud', displayName: 'shroud', partner: true, isLive: false },
      { kind: 'channel', id: '5', channelId: '5', login: 'buster', displayName: 'buster', partner: true, isLive: false },
      { kind: 'channel', id: '6', channelId: '6', login: 'evelone', displayName: 'Evelone2004', partner: true, isLive: false },
      { kind: 'channel', id: '7', channelId: '7', login: 'stray228', displayName: 'Stray228', partner: true, isLive: false },
      { kind: 'channel', id: '8', channelId: '8', login: 's1mple', displayName: 's1mple', partner: true, isLive: false }
    ],
    history: {
      live: [
        { kind: 'history-live', id: 'h1', histId: 'h1', histType: 'live', channel: 'just_ns', login: 'just_ns', channelId: '1', partner: true, lang: 'RU', title: isRuLab ? 'Старпёрхаб — Гранд-финал!' : 'Watch Party — Grand Finals', game: 'Dota 2', viewers: '54K', uptime: isRuLab ? '3 ч 12 мин' : '3h 12m', watchedAt: isRuLab ? '24 дек' : 'Dec 24', progress: 42 },
        { kind: 'history-live', id: 'h2', histId: 'h2', histType: 'live', channel: 'tarik', login: 'tarik', channelId: '2', partner: true, lang: 'EN', title: 'VCT Champions Co-Stream', game: 'VALORANT', viewers: '48K', uptime: isRuLab ? '2 ч 05 мин' : '2h 05m', watchedAt: isRuLab ? '23 дек' : 'Dec 23', progress: 68 }
      ]
    }
  }
};
const hasShell = await page.evaluate(() => !!(window.NgShell && window.NgShell.isActive()));
const waitGridLoaded = async () => {
  await page.waitForFunction(() => document.querySelectorAll('#ng_app .ng-card').length > 0 && !document.querySelector('#ng_app .ng-skel-media'), null, { timeout: 12000 }).catch(() => {});
  await page.waitForTimeout(700);
};
if (hasShell) {
  if (SCREENS.includes('home-scrolled')) { await page.evaluate(() => { window.NgShell.go('home'); window.NgShell.scrollToRow(1); }); await waitShell(450); await shot('home-scrolled'); }
  if (SCREENS.includes('side')) { await page.evaluate(() => { window.NgShell.go('home'); window.NgShell.openNav(); }); await waitShell(400); await shot('side'); await page.evaluate(() => window.NgShell.closeNav()); }
  if (SCREENS.includes('channels')) { await page.evaluate((m) => { window.NgShell.setMockData(m); window.NgShell.go('channels'); }, labMock); await waitShell(400); await shot('channels'); await page.evaluate(() => window.NgShell.setMockData(null)); }
  if (SCREENS.includes('channel-hub')) { await page.evaluate((m) => { window.NgShell.setMockData(m); window.NgShell.go('channel', { tab: 'vod' }); }, labMock); await waitShell(600); await shot('channel-hub'); await page.evaluate(() => window.NgShell.setMockData(null)); }
  if (SCREENS.includes('games')) { await page.evaluate(() => window.NgShell.go('games')); await waitGridLoaded(); await shot('games'); }
  if (SCREENS.includes('category-hub')) { await page.evaluate((m) => { window.NgShell.setMockData(m); window.NgShell.go('category', { tab: 'live' }); }, labMock); await waitShell(600); await shot('category-hub'); await page.evaluate(() => window.NgShell.setMockData(null)); }
  if (SCREENS.includes('videos')) { await page.evaluate(() => window.NgShell.go('videos')); await waitGridLoaded(); await shot('videos'); }
  if (SCREENS.includes('clips')) { await page.evaluate(() => window.NgShell.go('clips')); await waitGridLoaded(); await shot('clips'); }
  if (SCREENS.includes('history')) { await page.evaluate((m) => { window.NgShell.setMockData(m); window.NgShell.go('history', { tab: 'live' }); }, labMock); await waitShell(400); await shot('history'); await page.evaluate(() => window.NgShell.setMockData(null)); }
  if (SCREENS.includes('search')) { await page.evaluate(() => window.NgShell.go('search')); await waitShell(400); await shot('search'); }
  if (SCREENS.includes('settings')) { await page.evaluate(() => window.NgShell.go('settings')); await waitShell(400); await shot('settings'); }
  if (SCREENS.includes('settings-picker')) { await page.evaluate(() => window.NgShell.openSettingsPicker(0, 0)); await waitShell(400); await shot('settings-picker'); await page.evaluate(() => window.NgShell.closeDrawer()); }
  if (SCREENS.includes('context-drawer')) { await page.evaluate(() => { window.NgShell.go('home'); window.NgShell.openContextDrawer(0); }); await waitShell(400); await shot('context-drawer'); await page.evaluate(() => window.NgShell.closeDrawer()); }
  if (SCREENS.includes('user')) { await page.evaluate((m) => { window.NgShell.setMockData(m); window.NgShell.go('user'); }, labMock); await waitShell(400); await shot('user'); await page.evaluate(() => window.NgShell.setMockData(null)); }
  if (SCREENS.includes('news')) { await page.evaluate(() => window.NgShell.openModal('news')); await waitShell(350); await shot('news'); await page.evaluate(() => window.NgShell.closeModal()); }
  if (SCREENS.includes('exit')) { await page.evaluate(() => window.NgShell.openModal('exit')); await waitShell(350); await shot('exit'); await page.evaluate(() => window.NgShell.closeModal()); }
  if (SCREENS.includes('about')) { await page.evaluate(() => window.NgShell.openModal('about')); await waitShell(350); await shot('about'); await page.evaluate(() => window.NgShell.closeModal()); }
  if (SCREENS.includes('controls')) { await page.evaluate(() => window.NgShell.openModal('controls')); await waitShell(350); await shot('controls'); await page.evaluate(() => window.NgShell.closeModal()); }
} else {
  const side = () => page.evaluate(() => { const m = document.getElementById('side_panel_movel'); let f = null;
    for (let i = 0; i < 15; i++) { const e = document.getElementById('side_panel_movel_new_' + i);
      if (e && (e.classList.contains('side_panel_new_icons_text') || e.classList.contains('side_panel_new_icons_text_botton'))) f = { i: i, text: e.innerText.trim() }; }
    return { open: !!m && m.style.transform.indexOf('translateX(5%)') >= 0, f: f }; });
  async function sideGo(re, lo = 0, hi = 15, enter = true) {
    for (let n = 0; n < 3 && !(await side()).open; n++) await key('Escape');
    const t = await page.evaluate(([src, lo, hi]) => { const r = new RegExp(src, 'i');
      for (let i = lo; i < hi; i++) { const e = document.getElementById('side_panel_movel_new_' + i); if (e && r.test(e.innerText)) return i; } return -1; }, [re.source, lo, hi]);
    for (let n = 0; n < 16 && t >= 0; n++) { const s = await side(); if (!s.open || !s.f) break;
      if (s.f.i === t) { if (enter) await key('Enter'); return s.f; }
      await page.keyboard.press(s.f.i < t ? 'ArrowDown' : 'ArrowUp'); await page.waitForTimeout(450); }
    return null;
  }
  if (SCREENS.includes('side')) { await key('Escape'); await shot('side'); await key('Escape'); }
  if (SCREENS.includes('games')) { await sideGo(/^(games|категории)$/); await page.waitForTimeout(3500); await shot('games'); }
  if (SCREENS.includes('videos')) { await sideGo(/^(videos|видео)$/); await page.waitForTimeout(3500); await shot('videos'); }
  if (SCREENS.includes('search')) { await sideGo(/^(search|поиск)$/); await page.waitForTimeout(1500); await shot('search'); await key('Escape'); }
  if (SCREENS.includes('user')) { await sideGo(/(add user|аккаунт|account)/, 0, 1); await page.waitForTimeout(2000); await shot('user'); await key('Escape'); }
  if (SCREENS.includes('news')) { await sideGo(/(what.s new|что нового)/, 10); await page.waitForTimeout(1000); await shot('news'); await key('Escape'); }
  if (SCREENS.includes('exit')) { await sideGo(/(exit|выход)/, 10); await shot('exit'); await key('Escape'); }
  if (SCREENS.includes('about')) { await sideGo(/(about|описание|о приложении)/, 10); await page.waitForTimeout(1000); await shot('about'); await key('Escape'); }
  if (SCREENS.includes('settings')) { await sideGo(/(settings|настройки)/, 10); await key('ArrowDown', 2); await shot('settings'); await key('Escape'); }
}
if (SCREENS.some((s) => s === 'player' || s.startsWith('player-') || ['chat', 'vod-start', 'end-stream', 'controls'].includes(s))) {
  const isRu = /^ru/i.test(process.env.NG_LANG || '');
  const setupPlayer = async (opts) => {
    await page.evaluate(({ isRu, opts }) => {
      const s1 = document.getElementById('scene1');
      if (s1) s1.style.display = 'none';
      const s2 = document.getElementById('scene2');
      if (s2) {
        s2.classList.remove('hide');
        s2.style.display = 'block';
        s2.style.opacity = '1';
      }
      // Hide extra dialog overlays between shots
      ['chat_container0', 'dialog_vod_start', 'dialog_end_stream', 'dialog_controls', 'dialog_loading_play', 'dialog_loading'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) { el.classList.add('hide'); el.style.display = 'none'; }
      });
      // Remove any old test frame and add a clean simulated video plane behind the transparent #scene2
      let bg = document.getElementById('ng_lab_video_plane');
      if (!bg) {
        bg = document.createElement('div');
        bg.id = 'ng_lab_video_plane';
        bg.style.cssText = 'position:fixed;inset:0;z-index:0;pointer-events:none;';
        document.body.insertBefore(bg, document.body.firstChild);
      }
      bg.style.background = opts.bright
        ? 'linear-gradient(135deg, #f5f5f5 0%, #ffffff 50%, #e4e4e7 100%)'
        : 'radial-gradient(circle at 62% 38%, #1d1233 0%, #0a0812 58%, #020204 100%)';
      const avatarSvg = 'data:image/svg+xml;utf8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">' +
        '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
        '<stop offset="0" stop-color="#9146FF"/><stop offset="1" stop-color="#5B21B6"/></linearGradient></defs>' +
        '<rect width="96" height="96" fill="url(#g)"/>' +
        '<text x="48" y="59" text-anchor="middle" font-family="sans-serif" font-size="36" font-weight="800" fill="#fff">' +
        (isRu ? 'NS' : 'TK') + '</text></svg>'
      );
      const statsObj = opts.statsShown
        ? (isRu
            ? { 'Разрешение': '1920×1080', 'Кадры': '60.0 fps', 'Битрейт': '6.4 Мбит/с', 'Буфер': '14.2 с', 'Движок': 'v2b WSOLA' }
            : { Resolution: '1920×1080', FPS: '60.0', Bitrate: '6.4 Mbps', Buffer: '14.2 s', Engine: 'v2b WSOLA' })
        : null;
      const base = {
        scene2: true,
        stayOpen: true,
        mode: opts.mode || 'vod',
        playing: true,
        avatar: avatarSvg,
        channel: isRu ? 'just_ns' : 'tarik',
        verified: true,
        title: isRu ? 'Старпёрхаб — Гранд-финал! День 3' : 'VCT Champions — Grand Finals Day 3',
        game: isRu ? 'Dota 2' : 'VALORANT',
        badge: opts.mode === 'live' ? 'LIVE' : 'VOD',
        lang: isRu ? 'RU' : 'EN',
        meta: isRu ? '54,2 тыс. зрителей' : '48.5K viewers',
        clock: '23:45',
        cur: opts.cur !== undefined ? opts.cur : 1725,
        dur: 6130,
        buf: 3400,
        isJumping: !!opts.isJumping,
        jumpTo: opts.cur !== undefined ? opts.cur : 1725,
        jumpDelta: opts.jumpDelta || 0,
        speed: opts.speed || 1.25,
        speedIndex: 4,
        qualityLabel: '1080p60',
        qualityIndex: 1,
        qualities: [
          { index: 0, id: 'Auto', band: '', codec: '' },
          { index: 1, id: '1080p60', band: '6.4 Mbps', codec: 'AVC' },
          { index: 2, id: '720p60', band: '3.2 Mbps', codec: 'AVC' },
          { index: 3, id: '480p30', band: '1.1 Mbps', codec: 'AVC' }
        ],
        chatShown: !!opts.chatShown,
        statsShown: !!opts.statsShown,
        stats: statsObj,
        hasNext: true,
        hasPrev: true,
        followed: true
      };
      window.NgPlayer.setMockState(base);
      if (opts.drawer) window.NgPlayer.openDrawer(opts.drawer);
      else window.NgPlayer.closeDrawer();
      window.NgPlayer.refresh();
    }, { isRu, opts });
    await page.waitForTimeout(320);
  };
  if (SCREENS.includes('player')) { await setupPlayer({ statsShown: true }); await shot('player'); }
  if (SCREENS.includes('player-bright')) { await setupPlayer({ bright: true }); await shot('player-bright'); }
  if (SCREENS.includes('player-speed')) { await setupPlayer({ drawer: 'speed' }); await shot('player-speed'); }
  if (SCREENS.includes('player-quality')) { await setupPlayer({ drawer: 'quality' }); await shot('player-quality'); }
  if (SCREENS.includes('player-more')) { await setupPlayer({ drawer: 'more' }); await shot('player-more'); }
  if (SCREENS.includes('player-timeline-0')) { await setupPlayer({ cur: 0, isJumping: true, jumpDelta: -30 }); await shot('player-timeline-0'); }
  if (SCREENS.includes('player-timeline-100')) { await setupPlayer({ cur: 6130, isJumping: true, jumpDelta: 30 }); await shot('player-timeline-100'); }
  if (SCREENS.includes('player-zap')) {
    await setupPlayer({ mode: 'live' });
    await page.evaluate((isRu) => {
      window.NgPlayer.close();
      window.NgPlayer.showZapHud({
        channel: isRu ? 'just_ns' : 'tarik',
        game: isRu ? 'Dota 2' : 'VALORANT',
        viewers: isRu ? '54,2 тыс.' : '48.5K',
        avatar: ''
      }, 2, 14);
    }, isRu);
    await page.waitForTimeout(260);
    await shot('player-zap');
    await page.evaluate(() => window.NgPlayer.hideZapHud());
  }
  if (SCREENS.includes('player-mini-speed')) {
    await setupPlayer({ mode: 'vod', speed: 1.5 });
    await page.evaluate(() => { window.NgPlayer.close(); window.NgPlayer.updateMiniSpeed(); });
    await page.waitForTimeout(260);
    await shot('player-mini-speed');
  }
  if (SCREENS.includes('chat')) {
    await setupPlayer({ chatShown: true });
    await page.evaluate((isRu) => {
      const c = document.getElementById('chat_container0');
      const cn = document.getElementById('chat_container_name0');
      const inner = document.getElementById('chat_inner_container0');
      if (c) {
        c.classList.remove('hide');
        c.style.cssText = 'position:fixed;top:0;right:0;bottom:0;width:24vw;display:flex;flex-direction:column;z-index:940;';
      }
      if (cn) cn.textContent = isRu ? 'Чат трансляции' : 'Stream Chat';
      if (inner) {
        inner.innerHTML = '';
        const msgs = isRu
          ? [['#BF94FF', 'kirill_tv', 'Какой же камбэк на третьей карте!'], ['#00C9B7', 'dota_fan', 'Таймкоды в описании, скорость 1.25x идеально'], ['#FF9966', 'alex_kzn', 'Звук чистейший на OLED, кайф'], ['#A78BFA', 'streamer_mod', 'Напоминаем про правила чата']]
          : [['#BF94FF', 'viper_main', 'What a clutch on round 24!'], ['#00C9B7', 'esports_pro', '1.25x speed sounds super natural'], ['#FF9966', 'night_owl', 'Clean OLED UI on this TV'], ['#A78BFA', 'mod_bot', 'Welcome to the chat!']];
        for (const [col, u, m] of msgs) {
          const line = document.createElement('div');
          line.className = 'chat_line';
          const us = document.createElement('span');
          us.style.cssText = 'font-weight:700;margin-right:0.4vw;color:' + col;
          us.textContent = u + ':';
          line.appendChild(us);
          line.appendChild(document.createTextNode(' ' + m));
          inner.appendChild(line);
        }
      }
    }, isRu);
    await page.waitForTimeout(200);
    await shot('chat');
  }
  if (SCREENS.includes('vod-start')) {
    await setupPlayer({});
    await page.evaluate((isRu) => {
      const d = document.getElementById('dialog_vod_start');
      const txt = document.getElementById('dialog_vod_text');
      const t0 = document.getElementById('dialog_vod_saved_text');
      const t1 = document.getElementById('dialog_vod_start_text');
      if (d) { d.classList.remove('hide'); d.style.display = 'block'; }
      if (txt) txt.textContent = isRu ? 'Продолжить просмотр с 28:45?' : 'Resume watching from 28:45?';
      if (t0) t0.textContent = isRu ? 'Продолжить' : 'Resume';
      if (t1) t1.textContent = isRu ? 'С начала' : 'From start';
    }, isRu);
    await page.waitForTimeout(200);
    await shot('vod-start');
  }
  if (SCREENS.includes('end-stream')) {
    await setupPlayer({});
    await page.evaluate((isRu) => {
      const d = document.getElementById('dialog_end_stream');
      const txt = document.getElementById('dialog_end_stream_text');
      const r0 = document.getElementById('dialog_end_replay_text_0');
      if (d) { d.classList.remove('hide'); d.style.display = 'block'; }
      if (txt) txt.textContent = isRu ? 'Трансляция завершена' : 'Stream has ended';
      if (r0) r0.textContent = isRu ? 'Повтор' : 'Replay';
    }, isRu);
    await page.waitForTimeout(200);
    await shot('end-stream');
  }
}
console.log('errors ' + JSON.stringify(errors.slice(0, 5)));
await page.close(); await browser.close();
process.exit(0);
