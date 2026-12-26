// tests/app/ng-player-unit.mjs - unit & webOS remote regression tests for ng-player.js (+ ng-input.js)
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.resolve(here, '../../brand/twitchng/web');
const playerSrc = fs.readFileSync(path.join(web, 'ng-player.js'), 'utf8');
const inputPath = path.join(web, 'ng-input.js');
const inputSrc = fs.existsSync(inputPath) ? fs.readFileSync(inputPath, 'utf8') : null;

let fails = 0;
function ok(cond, msg, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + msg + (extra !== undefined ? '  ' + JSON.stringify(extra) : ''));
  if (!cond) fails++;
}

// 1. Strict ES5 syntax check (no let/const/arrow/template literals/optional chaining)
for (const [name, src] of [['ng-player.js', playerSrc]].concat(inputSrc ? [['ng-input.js', inputSrc]] : [])) {
  const es6Hits = [];
  if (/\b(const|let)\s+/.test(src)) es6Hits.push('const/let');
  if (/=>/.test(src)) es6Hits.push('arrow');
  if (/`/.test(src)) es6Hits.push('template-literal');
  if (/\?\./.test(src)) es6Hits.push('optional-chaining');
  ok(es6Hits.length === 0, `${name} is strict ES5`, es6Hits);
}

// 2. Minimal DOM harness faithful to webOS + webosCompatBridge capture order
function mkEl(tag, id) {
  const el = {
    tagName: (tag || 'div').toUpperCase(),
    id: id || '',
    className: '',
    textContent: '',
    innerHTML: '',
    src: '',
    alt: '',
    type: '',
    style: {},
    attrs: {},
    children: [],
    parentNode: null,
    onclick: null,
    classList: {
      contains(c) { return (' ' + (el.className || '') + ' ').indexOf(' ' + c + ' ') >= 0; },
      add(c) { if (!this.contains(c)) el.className = (el.className ? el.className + ' ' : '') + c; },
      remove(c) { el.className = (' ' + el.className + ' ').replace(' ' + c + ' ', ' ').trim(); }
    },
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k] || null; },
    addEventListener() {},
    scrollIntoView() {},
    blur() {}
  };
  return el;
}

const byId = { scene2: mkEl('div', 'scene2') };
const winListeners = { keydown: [], keyup: [] };
const docListeners = { keydown: [], keyup: [] };
let mainJsDownLeaks = 0;
let mainJsUpLeaks = 0;
let exitPlayerCalls = 0;

function dispatch(type, ev) {
  let stoppedImm = false;
  const fullEv = Object.assign({
    type,
    key: 'Unidentified',
    code: '',
    repeat: false,
    target: { tagName: 'DIV' },
    defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true; },
    stopPropagation() {},
    stopImmediatePropagation() { stoppedImm = true; }
  }, ev);
  for (const fn of (winListeners[type] || [])) {
    if (stoppedImm) break;
    fn(fullEv);
  }
  for (const fn of (docListeners[type] || [])) {
    if (stoppedImm) break;
    fn(fullEv);
  }
  if (!stoppedImm) {
    if (type === 'keydown') mainJsDownLeaks++;
    if (type === 'keyup') mainJsUpLeaks++;
  }
  return fullEv;
}

// Simulates real webosCompatBridge.js behavior on physical LG remote Back (461):
// kills 461 and dispatches synthetic keyCode: 113 (F2) 3 times for keydown and 3 times for keyup
function pressBridgeBack() {
  for (let i = 0; i < 3; i++) dispatch('keydown', { keyCode: 113, which: 113, key: 'Unidentified' });
  for (let i = 0; i < 3; i++) dispatch('keyup', { keyCode: 113, which: 113, key: 'Unidentified' });
}
function pressWebOSKey(code, extra) {
  dispatch('keydown', Object.assign({ keyCode: code, which: code, key: 'Unidentified' }, extra));
  dispatch('keyup', Object.assign({ keyCode: code, which: code, key: 'Unidentified' }, extra));
}

const doc = {
  documentElement: Object.assign(mkEl('html'), { className: 'ng ng-ui' }),
  activeElement: mkEl('body'),
  createElement: (tag) => mkEl(tag),
  getElementById: (id) => byId[id] || null,
  addEventListener: (ev, fn) => { if (docListeners[ev]) docListeners[ev].push(fn); }
};
let mockTimers = [];
const win = {
  document: doc,
  localStorage: { getItem: () => 'en-US' },
  navigator: { language: 'en-US' },
  getComputedStyle: () => ({ display: 'block', opacity: '1', visibility: 'visible' }),
  addEventListener: (ev, fn) => { if (winListeners[ev]) winListeners[ev].push(fn); },
  setTimeout: (fn) => { mockTimers.push(fn); return mockTimers.length; },
  clearTimeout: () => {},
  setInterval: () => 1,
  clearInterval: () => {},
  TwitchNGCore: {
    isScene2Visible: () => true,
    isWelcomeVisible: () => false,
    isNativeBlockingModal: () => false,
    isScreenOff: () => false,
    exitPlayer: () => { exitPlayerCalls++; },
    togglePlay: () => { mockPlayToggles++; }
  }
};
let mockPlayToggles = 0;
win.window = win;

if (inputSrc) vm.runInNewContext(inputSrc, win, { filename: 'ng-input.js' });
vm.runInNewContext(playerSrc, win, { filename: 'ng-player.js' });

function flushTimers() {
  const fns = mockTimers.slice();
  mockTimers = [];
  for (const f of fns) { try { f(); } catch (e) {} }
}

ok(typeof win.NgPlayer === 'object', 'window.NgPlayer exported');
ok(win.NgPlayer.formatTime(0) === '00:00', 'formatTime(0) === 00:00');
ok(win.NgPlayer.formatTime(65) === '01:05', 'formatTime(65) === 01:05');
ok(win.NgPlayer.formatTime(3661) === '1:01:01', 'formatTime(3661) === 1:01:01');

// 3. Mock state & drawer lifecycle
win.NgPlayer.setMockState({
  scene2: true,
  stayOpen: true,
  mode: 'vod',
  playing: true,
  channel: 'test_channel',
  title: 'Test VOD',
  game: 'Just Chatting',
  badge: 'VOD',
  cur: 300,
  dur: 600,
  buf: 450,
  speed: 1.25,
  speedIndex: 4,
  qualityLabel: '1080p60',
  qualityIndex: 1,
  qualities: [
    { index: 0, id: 'Auto', band: '', codec: '' },
    { index: 1, id: '1080p60', band: '6 Mbps', codec: 'AVC' }
  ]
});
ok(win.NgPlayer.state().open === true, 'setMockState opens OSD');
ok(byId.scene2.children.length >= 1 && byId.scene2.children[0].id === 'ng_player_osd', '#ng_player_osd mounted inside #scene2');

// 4. More Options drawer + REAL LG webOS bridge Back (3x keyCode 113)
mainJsDownLeaks = 0; mainJsUpLeaks = 0;
win.NgPlayer.openDrawer('more');
ok(win.NgPlayer.state().drawer === 'more' && win.NgPlayer.state().zone === 'drawer', 'more drawer opens');
pressWebOSKey(40); // Down
ok(win.NgPlayer.state().drawerIndex === 1, 'Down (40) navigates inside More Options drawer', win.NgPlayer.state().drawerIndex);
pressWebOSKey(38); // Up
ok(win.NgPlayer.state().drawerIndex === 0, 'Up (38) navigates back up inside More Options drawer', win.NgPlayer.state().drawerIndex);

pressBridgeBack();
ok(win.NgPlayer.state().drawer === '' && win.NgPlayer.state().zone === 'dock' && win.NgPlayer.state().open === true,
  'Bridge Back (3x keyCode 113) closes ONLY More drawer once without trapping or double-closing OSD', win.NgPlayer.state());
ok(mainJsDownLeaks === 0 && mainJsUpLeaks === 0, 'Zero keydown/keyup leaks to main.js during More drawer Back', { mainJsDownLeaks, mainJsUpLeaks });
flushTimers();

// 5. Speed & Quality drawers close cleanly via bridge Back (3x 113)
for (const d of ['speed', 'quality']) {
  win.NgPlayer.openDrawer(d);
  pressBridgeBack();
  ok(win.NgPlayer.state().drawer === '' && win.NgPlayer.state().open === true, `Bridge Back closes ${d} drawer cleanly`, win.NgPlayer.state());
  flushTimers();
}

// 6. Backdrop click closes active drawer
win.NgPlayer.openDrawer('more');
const osdEl = byId.scene2.children[0];
const backdrop = osdEl.children.find((c) => c.className && c.className.indexOf('ng-osd-drawer-backdrop') >= 0);
if (backdrop && backdrop.onclick) backdrop.onclick({ stopPropagation() {} });
ok(win.NgPlayer.state().drawer === '', 'Clicking drawerBackdrop closes active drawer');

// 7. Media key Play/Pause (415 / 19 / 179) toggles playback
const playBefore = win.NgPlayer.state().open;
win.NgPlayer.setMockState({ scene2: true, stayOpen: true, mode: 'vod', playing: true, channel: 'c', title: 't', cur: 100, dur: 600, buf: 200, speed: 1, qualityLabel: 'Auto', qualities: [{ index: 0, id: 'Auto' }], qualityIndex: 0 });
pressWebOSKey(415);
pressWebOSKey(179);
// In mock mode, media Play/Pause toggles mockState.playing (starts true -> false -> true).
// Test live core path by clearing mockState while keeping scene2 visible.
win.NgPlayer.setMockState(null);
mockPlayToggles = 0;
pressWebOSKey(415);
pressWebOSKey(179);
ok(mockPlayToggles === 2, 'Media Play/Pause keys (415/179) toggle playback via TwitchNGCore', mockPlayToggles);
win.NgPlayer.setMockState({ scene2: true, stayOpen: true, mode: 'vod', playing: true, channel: 'test_channel', title: 'Test VOD', game: 'Just Chatting', badge: 'VOD', cur: 300, dur: 600, buf: 450, speed: 1.25, speedIndex: 4, qualityLabel: '1080p60', qualityIndex: 1, qualities: [{ index: 0, id: 'Auto', band: '', codec: '' }, { index: 1, id: '1080p60', band: '6 Mbps', codec: 'AVC' }] });

// 8. Back (461 / 3x 113) closes OSD, then next Back exits player
pressBridgeBack();
ok(win.NgPlayer.state().open === false, 'Bridge Back with OSD open closes OSD');
flushTimers();
pressBridgeBack();
ok(exitPlayerCalls === 1, 'Bridge Back with OSD closed calls TwitchNGCore.exitPlayer() once', exitPlayerCalls);
flushTimers();

// 9. Keydown bails cleanly when INPUT is focused
let prevented = 0;
const inp = mkEl('input');
doc.activeElement = inp;
const evInp = dispatch('keydown', { keyCode: 37, which: 37, target: inp, preventDefault() { prevented++; } });
ok(prevented === 0 && !evInp.defaultPrevented, 'keydown ignores visible INPUT targets');
doc.activeElement = mkEl('body');

// 10. Dock + timeline navigation with Unidentified key
win.NgPlayer.open();
pressWebOSKey(39);
ok(win.NgPlayer.state().dockIndex === 2, 'Right arrow (Unidentified key) advances dock focus');
pressWebOSKey(38);
ok(win.NgPlayer.state().zone === 'timeline', 'Up arrow focuses timeline in VOD mode');
pressWebOSKey(40);
ok(win.NgPlayer.state().zone === 'dock', 'Down arrow returns to dock');
pressWebOSKey(461);
ok(win.NgPlayer.state().open === false, 'Direct Back (461) closes OSD');

// 11. In-place dock update keeps same button DOM element across refresh()
win.NgPlayer.open();
const osdRoot = byId.scene2.children[0];
const bottomEl = osdRoot.children[osdRoot.children.length - 3]; // bottom cluster
const dockEl = bottomEl.children[2];
const playBtnBefore = dockEl.children[0].children[1];
win.NgPlayer.refresh();
const playBtnAfter = dockEl.children[0].children[1];
ok(playBtnBefore === playBtnAfter, 'refresh() updates dock buttons in place (no DOM rebuild thrash)');

// 12. Color hotkeys (403 Red chat, 404 Green speed/toast, 405 Yellow quality, 406 Blue stats)
const mockVod = { scene2: true, stayOpen: true, mode: 'vod', playing: true, channel: 'c', title: 't', cur: 100, dur: 600, buf: 200, speed: 1.5, qualityLabel: 'Auto', qualities: [{ index: 0, id: 'Auto' }], qualityIndex: 0, chatShown: false, statsShown: false };
win.NgPlayer.setMockState(mockVod);
pressWebOSKey(403);
ok(mockVod.chatShown === true, 'Red key (403) toggles chat on');
pressWebOSKey(404);
ok(win.NgPlayer.state().drawer === 'speed', 'Green key (404) opens Speed drawer in VOD mode', win.NgPlayer.state().drawer);
pressWebOSKey(461);
pressWebOSKey(405);
ok(win.NgPlayer.state().drawer === 'quality', 'Yellow key (405) opens Quality drawer', win.NgPlayer.state().drawer);
pressWebOSKey(461);
pressWebOSKey(406);
ok(mockVod.statsShown === true, 'Blue key (406) toggles playback stats on');

// 13. Mini speed badge visible when OSD closed & speed != 1x
win.NgPlayer.close();
ok(win.NgPlayer.state().miniSpeedVisible === true, 'Persistent mini speed badge visible when OSD closed and speed 1.5x');

// 14. Live Channel Zapping (Ch+ 427 / Ch- 428) + Zap HUD + Green toast in Live
const mockLive = {
  scene2: true, stayOpen: true, mode: 'live', playing: true, channel: 'alpha', title: 'Live A', game: 'Dota 2',
  zapList: [
    { id: '1', login: 'alpha', channel: 'Alpha', game: 'Dota 2', viewers: '12K' },
    { id: '2', login: 'beta', channel: 'Beta', game: 'CS2', viewers: '8K' },
    { id: '3', login: 'gamma', channel: 'Gamma', game: 'VALORANT', viewers: '5K' }
  ]
};
win.NgPlayer.setMockState(mockLive);
pressWebOSKey(427);
ok(win.NgPlayer.state().zapVisible === true && win.NgPlayer.state().zapIdx === 1, 'Ch+ (427) shows Zap HUD and advances to channel 1', win.NgPlayer.state());
pressWebOSKey(427);
ok(win.NgPlayer.state().zapIdx === 2, 'Rapid Ch+ (427) advances immediately to channel 2', win.NgPlayer.state().zapIdx);
pressWebOSKey(428);
ok(win.NgPlayer.state().zapIdx === 1, 'Ch- (428) steps back to channel 1', win.NgPlayer.state().zapIdx);
pressWebOSKey(404);
ok(/VOD|клип|запис/i.test(win.NgPlayer.state().toastText), 'Green key (404) in Live mode shows helpful toast', win.NgPlayer.state().toastText);
win.NgPlayer.close();
ok(win.NgPlayer.state().miniSpeedVisible === false, 'Mini speed badge hidden on Live streams');

// 15. Regression: onStreamStart polling cancels cleanly on close(), and mini speed badge hides immediately when speed returns to 1x
const mockVod2 = { scene2: true, stayOpen: false, mode: 'vod', playing: true, channel: 'v', title: 'VOD', speed: 1.5, cur: 10, dur: 100 };
win.NgPlayer.setMockState(mockVod2);
win.NgPlayer.close();
ok(win.NgPlayer.state().miniSpeedVisible === true, 'Mini speed badge shown at 1.5x with OSD closed');
mockVod2.speed = 1;
win.NgPlayer.updateMiniSpeed();
ok(win.NgPlayer.state().miniSpeedVisible === false, 'Mini speed badge hides immediately when speed restored to 1x');
ok(/autoSpeedTimer/.test(playerSrc) && /lastStatsSig/.test(playerSrc) && /createDocumentFragment/.test(playerSrc), 'ng-player.js includes autoSpeedTimer polling, statsSig cache, and DocumentFragment batching');

// 16. Regression: Blue (406) deterministically toggles persistent #ng_player_stats across Live, VOD, Clip (both OSD closed and open)
if (win.NgPlayer.state().statsEnabled) pressWebOSKey(406);
for (const m of ['live', 'vod', 'clip']) {
  const mk = { scene2: true, stayOpen: false, mode: m, playing: true, channel: 'test_' + m, title: 'T', cur: 10, dur: m === 'live' ? 0 : 100, speed: 1, statsShown: false };
  win.NgPlayer.setMockState(mk);
  win.NgPlayer.close(); // OSD hidden!
  pressWebOSKey(406);
  const sOn = win.NgPlayer.state();
  ok(sOn.statsVisible === true && sOn.statsEnabled === true && sOn.open === false, `Blue (406) turns stats ON while OSD hidden (${m})`, sOn);
  win.NgPlayer.open();
  ok(win.NgPlayer.state().statsVisible === true, `Stats stay ON when OSD opens (${m})`);
  pressWebOSKey(406);
  const sOff = win.NgPlayer.state();
  ok(sOff.statsVisible === false && sOff.statsEnabled === false, `Blue (406) turns stats OFF while OSD open (${m})`, sOff);
  win.NgPlayer.close();
}

// 17. Live-updating VOD (Rewind VOD) entry points & hotkeys (2.0.2)
{
  let rewindCalls = 0;
  let curRwMode = 'live';
  const prevGetMode = win.TwitchNGCore.getMode;
  const prevGetTime = win.TwitchNGCore.getTime;
  win.TwitchNGCore.getMode = () => curRwMode;
  win.TwitchNGCore.hasLiveRewind = () => true;
  win.TwitchNGCore.openLiveRewind = (cb) => { rewindCalls++; if (cb) cb(true, 'vod123'); return true; };
  win.TwitchNGCore.canOpenLive = () => true;
  win.TwitchNGCore.canOpenClipVod = () => true;
  win.TwitchNGCore.getTime = () => ({ cur: 120, dur: 7200, buf: 150, jumpTo: 0, jumpDelta: 0, isJumping: false, isLiveVod: true });
  win.NgPlayer.setMockState(null);
  win.NgPlayer.open();
  const dockIds = [];
  function walk(el, fn) {
    if (!el) return;
    fn(el);
    for (const ch of (el.children || [])) walk(ch, fn);
  }
  walk(byId.scene2, (el) => { if (el.attrs && el.attrs['data-ng-id']) dockIds.push(el.attrs['data-ng-id']); });
  ok(dockIds.includes('rewind'), 'Live player dock includes VOD rewind button', dockIds);
  // GREEN (404) triggers live rewind in Live mode
  pressWebOSKey(404);
  ok(rewindCalls === 1, 'GREEN (404) in Live mode calls openLiveRewind()', { rewindCalls });
  // REWIND (412) triggers live rewind in Live mode
  pressWebOSKey(412);
  ok(rewindCalls === 2, 'REWIND (412) in Live mode calls openLiveRewind()', { rewindCalls });
  // Live More drawer has Watch live VOD row
  win.NgPlayer.openDrawer('more');
  const liveDrawerTexts = [];
  walk(byId.scene2, (el) => { if (el.className && el.className.includes('ng-osd-drawer-row-label')) liveDrawerTexts.push(el.textContent); });
  ok(liveDrawerTexts.some((t) => /live VOD|VOD эфира/i.test(t)), 'Live More drawer includes Watch live VOD option', liveDrawerTexts);
  win.NgPlayer.closeDrawer();
  // Live-updating VOD pill displays LIVE VOD
  curRwMode = 'vod';
  win.NgPlayer.refresh();
  const pillTexts = [];
  walk(byId.scene2, (el) => { if (el.className && el.className.includes('ng-osd-pill')) pillTexts.push(el.textContent); });
  ok(pillTexts.includes('LIVE VOD'), 'Live-updating VOD displays LIVE VOD pill', pillTexts);
  // Clip More drawer exposes Switch to Live & Open full VOD
  curRwMode = 'clip';
  win.NgPlayer.openDrawer('more');
  const clipDrawerTexts = [];
  walk(byId.scene2, (el) => { if (el.className && el.className.includes('ng-osd-drawer-row-label')) clipDrawerTexts.push(el.textContent); });
  ok(clipDrawerTexts.some((t) => /Switch to Live|Переключиться на эфир/i.test(t)), 'Clip More drawer includes Switch to Live', clipDrawerTexts);
  ok(clipDrawerTexts.some((t) => /Open full VOD|Открыть полный VOD/i.test(t)), 'Clip More drawer includes Open full VOD', clipDrawerTexts);
  win.NgPlayer.closeDrawer();
  win.NgPlayer.close();
  win.TwitchNGCore.getMode = prevGetMode;
  win.TwitchNGCore.getTime = prevGetTime;
}

// 18. Regression: timeline scrubber thumb is a sibling of .ng-osd-track (not distorted by track scaleY)
{
  const cssSrc = fs.readFileSync(path.join(web, 'ng-player.css'), 'utf8');
  win.NgPlayer.open();
  let thumbEl = null, trackEl = null, trackHitEl = null;
  function findNodes(el) {
    if (!el) return;
    const cls = ' ' + (el.className || '') + ' ';
    if (cls.includes(' ng-osd-thumb ')) thumbEl = el;
    if (cls.includes(' ng-osd-track ')) trackEl = el;
    if (cls.includes(' ng-osd-track-hit ')) trackHitEl = el;
    for (const ch of (el.children || [])) findNodes(ch);
  }
  findNodes(byId.scene2);
  ok(!!thumbEl && !!trackEl && !!trackHitEl && thumbEl.parentNode === trackHitEl && thumbEl.parentNode !== trackEl,
    'Scrubber thumb (.ng-osd-thumb) is a direct child of .ng-osd-track-hit, not inside .ng-osd-track');
  const trackRule = /\.ng-osd-track\s*\{[^}]*\}/.exec(cssSrc);
  ok(!!trackRule && /overflow:\s*hidden/.test(trackRule[0]), '.ng-osd-track uses overflow: hidden for crisp pill ends');
  const thumbRules = cssSrc.match(/\.ng-osd-thumb[^{]*\{[^}]*\}/g) || [];
  ok(thumbRules.length >= 2 && thumbRules.every((r) => !/scaleY\s*\(/.test(r)),
    '.ng-osd-thumb never applies non-uniform scaleY transform');
  win.NgPlayer.close();
}

// 19. Full-audit polish regressions (2.0.2): immediate seek pill, drawer scroll-back >= 0, hide_player_clock, osd/drawer root classes, no dead prev/next on live
{
  const pJs = fs.readFileSync(path.join(web, 'ng-player.js'), 'utf8');
  const pCss = fs.readFileSync(path.join(web, 'ng-player.css'), 'utf8');
  ok(!/var\(--ng-ink\b/.test(pCss) && !/var\(--ng-accent-hi\b/.test(pCss), 'ng-player.css has zero undefined --ng-ink / --ng-accent-hi vars');
  ok(/ng-player-osd-open/.test(pCss) && /ng-player-drawer-open/.test(pCss), 'ng-player.css dims chat when OSD or drawer is open');
  ok(/drawerIndex\s*>=\s*0/.test(pJs), 'ng-player.js scrolls drawer back to index 0');
  ok(/syncSeekPill/.test(pJs), 'ng-player.js syncs seek pill immediately inside updateFocus');
  ok(/hide_player_clock/.test(pJs), 'ng-player.js honors hide_player_clock setting');
  ok(/snap\.mode !== 'live' \|\| snap\.hasPrev \|\| snap\.hasNext/.test(pJs), 'ng-player.js hides dead prev/next buttons on live streams without playlist');
  ok(/top:\s*4\.5vh/.test(pCss) && /#ng_zap_hud/.test(pCss), 'ng-player.css positions Zap HUD in top-left safe area away from bottom OSD');
}

console.log(fails ? `\n${fails} FAILED` : '\nALL NG-PLAYER UNIT CHECKS PASSED');
process.exit(fails ? 1 : 0);
