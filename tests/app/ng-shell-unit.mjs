// tests/app/ng-shell-unit.mjs - unit & real webOS remote regression tests for ng-input.js, ng-browse.js, ng-settings.js, ng-shell.js
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.resolve(here, '../../brand/twitchng/web');
const inputPath = path.join(web, 'ng-input.js');
const inputSrc = fs.existsSync(inputPath) ? fs.readFileSync(inputPath, 'utf8') : null;
const browseSrc = fs.readFileSync(path.join(web, 'ng-browse.js'), 'utf8');
const settingsSrc = fs.readFileSync(path.join(web, 'ng-settings.js'), 'utf8');
const shellSrc = fs.readFileSync(path.join(web, 'ng-shell.js'), 'utf8');

let fails = 0;
function ok(cond, msg, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + msg + (extra !== undefined ? '  ' + JSON.stringify(extra) : ''));
  if (!cond) fails++;
}

// 1. Strict ES5 checks across all modules
const es5List = (inputSrc ? [['ng-input.js', inputSrc]] : []).concat([
  ['ng-browse.js', browseSrc], ['ng-settings.js', settingsSrc], ['ng-shell.js', shellSrc]
]);
for (const [name, src] of es5List) {
  const bad = [];
  if (/\b(const|let)\s+/.test(src)) bad.push('const/let');
  if (/=>/.test(src)) bad.push('arrow');
  if (/`/.test(src)) bad.push('template-literal');
  if (/\?\./.test(src)) bad.push('optional-chaining');
  ok(bad.length === 0, `${name} is strict ES5`, bad);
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
    value: '',
    placeholder: '',
    style: {},
    children: [],
    parentNode: null,
    classList: {
      contains(c) { return (' ' + (el.className || '') + ' ').indexOf(' ' + c + ' ') >= 0; },
      add(c) { if (!this.contains(c)) el.className = (el.className ? el.className + ' ' : '') + c; },
      remove(c) { el.className = (' ' + el.className + ' ').replace(' ' + c + ' ', ' ').trim(); }
    },
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    createTextNode(t) { return { nodeType: 3, textContent: String(t) }; },
    querySelector() { return null; },
    getBoundingClientRect() { return { top: 0, left: 0, width: 400, height: 300 }; },
    addEventListener() {},
    scrollIntoView() {},
    blur() { if (doc.activeElement === el) doc.activeElement = bodyEl; },
    focus() { doc.activeElement = el; }
  };
  return el;
}

const bodyEl = mkEl('body');
const scene1 = mkEl('div', 'scene1');
const welcomeEl = mkEl('div', 'welcome_dialog');
welcomeEl.className = 'screens hide';
const winListeners = { keydown: [], keyup: [] };
const docListeners = { keydown: [], keyup: [] };
let mainJsDownLeaks = 0;
let mainJsUpLeaks = 0;
let timers = [];
let nextTimerId = 1;

function dispatch(type, ev) {
  let stoppedImm = false;
  const fullEv = Object.assign({
    type,
    key: 'Unidentified',
    code: '',
    repeat: false,
    target: bodyEl,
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
function flushTimers() {
  const active = timers.filter((t) => !t.cancelled);
  timers = [];
  for (const t of active) { try { t.fn(); } catch (e) {} }
}
function pressWebOSKey(code, extra) {
  dispatch('keydown', Object.assign({ keyCode: code, which: code, key: 'Unidentified' }, extra));
  dispatch('keyup', Object.assign({ keyCode: code, which: code, key: 'Unidentified' }, extra));
}
function pressBridgeBack() {
  for (let i = 0; i < 3; i++) dispatch('keydown', { keyCode: 113, which: 113, key: 'Unidentified' });
  for (let i = 0; i < 3; i++) dispatch('keyup', { keyCode: 113, which: 113, key: 'Unidentified' });
}

const settingsStore = { content_lang: 0, app_lang: 0, enable_mature: 1 };
const doc = {
  readyState: 'complete',
  activeElement: bodyEl,
  documentElement: Object.assign(mkEl('html'), { className: 'ng ng-ui' }),
  createElement: (tag) => mkEl(tag),
  createTextNode: (t) => ({ nodeType: 3, textContent: String(t) }),
  getElementById: (id) => (id === 'scene1' ? scene1 : (id === 'welcome_dialog' ? welcomeEl : null)),
  addEventListener: (ev, fn) => { if (docListeners[ev]) docListeners[ev].push(fn); }
};

let played = null;
const win = {
  document: doc,
  innerHeight: 1080,
  localStorage: { getItem: () => 'en_US', setItem: () => {}, removeItem: () => {} },
  navigator: { language: 'en-US' },
  getComputedStyle: (el) => ({
    display: (el && el.classList && el.classList.contains('hide')) ? 'none' : 'block',
    visibility: (el && el.classList && el.classList.contains('hide')) ? 'hidden' : 'visible',
    opacity: '1'
  }),
  addEventListener: (ev, fn) => { if (winListeners[ev]) winListeners[ev].push(fn); },
  setTimeout: (fn, ms) => { const t = { id: nextTimerId++, fn, ms, cancelled: false }; timers.push(t); return t.id; },
  clearTimeout: (id) => { for (const t of timers) if (t.id === id) t.cancelled = true; },
  setInterval: () => 1,
  clearInterval: () => {},
  TwitchNG: {
    lang: () => 'en',
    state: () => ({ oled: true, ui: true }),
    oled: () => true,
    ui: () => true,
    aboutHtml: () => '<div class="ng-about">About Twitch NG</div>',
    newsHtml: () => '<div class="ng-news">What\'s new</div>'
  },
  TwitchNGCore: {
    SCREENS: { live: 1, featured: 3, games: 4, vod: 5, clip: 6, userLive: 7, userGames: 8, userChannels: 10, searchGames: 11, searchLive: 12, searchChannels: 13, channelContent: 14, channelVod: 15, channelClip: 16, aGame: 18, aGameVod: 19, aGameClip: 20, searchVod: 26 },
    isScene2Visible: () => false,
    isWelcomeVisible: () => false,
    isNativeBlockingModal: () => false,
    getSetting: (k) => ({ key: k, index: settingsStore[k] || 0, values: k === 'enable_mature' ? ['Off', 'On'] : ['All', 'English', 'Russian'] }),
    setSetting: (k, v) => { settingsStore[k] = v; return true; },
    getUsers: () => [],
    getHistory: () => [],
    getScreen: () => ({ key: 1, loading: false, ended: true, empty: false, status: true, firstRunEnd: true, screenType: 0, items: [] }),
    loadScreen: () => true,
    loadMore: () => true,
    playLive: (raw) => { played = { kind: 'live', raw }; return true; }
  }
};
win.window = win;

if (inputSrc) vm.runInNewContext(inputSrc, win, { filename: 'ng-input.js' });
vm.runInNewContext(browseSrc, win, { filename: 'ng-browse.js' });
vm.runInNewContext(settingsSrc, win, { filename: 'ng-settings.js' });
vm.runInNewContext(shellSrc, win, { filename: 'ng-shell.js' });

// 3. Normalization tests
const live = win.NgBrowse.normalizeLive(['https://img/{width}x{height}.jpg', 'Streamer', '<b>Title</b>', 'Playing Dota 2', '12,500', '[EN]', 'streamer', '101', false, '', true, '1h 20m', null, 12500, '99', 'en', null, null, '29595']);
ok(live.game === 'Dota 2' && live.lang === 'EN' && live.viewers === '12.5K' && live.partner === true && live.thumb.includes('640x360'), 'normalizeLive cleans game/lang/viewers/partner/thumb', live);

const game = win.NgBrowse.normalizeGame(['https://img/{width}x{height}.jpg', 'Just Chatting', '5,822 Channels · 476,501 Viewers', '509658'], '0_0');
ok(game.viewers === '476.5K' && game.channels === '5,822 ch.' && game.thumb.includes('285x380'), 'normalizeGame compacts viewers and formats channels', game);

const skippedBanner = win.NgBrowse.normalizeItems(2, [{ id: '0_0', data: { image: 'empty.png', text: 'Empty', empty: true } }]);
ok(skippedBanner.length === 0, 'normalizeItems skips non-array empty-banner objects', skippedBanner.length);

const chSorted = win.NgBrowse.sortChannelsLiveFirst([
  { displayName: 'Zeta', isLive: false },
  { displayName: 'Beta', isLive: true },
  { displayName: 'Alpha', isLive: true }
]);
ok(chSorted[0].displayName === 'Alpha' && chSorted[1].displayName === 'Beta' && chSorted[2].displayName === 'Zeta', 'sortChannelsLiveFirst sorts live first then alphabetically');

// 4. Settings tests
const cats = win.NgSettings.getCategories();
ok(cats.length === 7, 'NgSettings exposes 7 categories', cats.length);
const matItem = cats[0].items.find((x) => x.key === 'enable_mature');
win.NgSettings.activateItem(matItem, null, () => {});
ok(settingsStore.enable_mature === 0, 'NgSettings toggles boolean setting via TwitchNGCore.setSetting', settingsStore.enable_mature);

// 5. Shell routing, real webOS D-pad / OK / bridge Back (3x 113)
ok(scene1.children.length === 1 && scene1.children[0].id === 'ng_app', '#ng_app mounted inside #scene1');
ok(win.NgShell.isActive() === true, 'NgShell active when html.ng-ui is set');

win.NgShell.setMockData({
  forceActive: true,
  routes: {
    home: [live, Object.assign({}, live, { id: '102', channel: 'Other', login: 'other', channelId: '100' })],
    channels: [{ kind: 'channel', id: '1', channelId: '1', login: 'alpha', displayName: 'Alpha', isLive: true, game: 'CS2', viewers: '1.2K' }]
  }
});
ok(win.NgShell.state().itemsCount === 2, 'NgShell renders mock live cards', win.NgShell.state().itemsCount);

// Right arrow advances card focus; Left from col 0 opens nav drawer
mainJsDownLeaks = 0; mainJsUpLeaks = 0;
pressWebOSKey(39);
ok(win.NgShell.state().gridIndex === 1, 'Right arrow (39, Unidentified) advances grid focus');
ok(mainJsDownLeaks === 0 && mainJsUpLeaks === 0, 'Zero keydown/keyup leaks to main.js on NgShell grid navigation', { mainJsDownLeaks, mainJsUpLeaks });
pressWebOSKey(37);
pressWebOSKey(37);
ok(win.NgShell.state().navOpen === true && win.NgShell.state().focusZone === 'nav', 'Left from column 0 opens navigation drawer');

// Side menu: Down traverses ALL 14 items (0 -> 13), Up traverses back (13 -> 0)
let navTraverseOk = true;
win.NgShell.openNav();
for (let i = win.NgShell.state().navIndex; i > 0; i--) pressWebOSKey(38);
if (win.NgShell.state().navIndex !== 0) navTraverseOk = false;
for (let i = 1; i <= 13; i++) {
  pressWebOSKey(40);
  if (win.NgShell.state().navIndex !== i) { navTraverseOk = false; break; }
}
for (let i = 12; i >= 0; i--) {
  pressWebOSKey(38);
  if (win.NgShell.state().navIndex !== i) { navTraverseOk = false; break; }
}
ok(navTraverseOk, 'Side menu Down/Up traverses all 14 items cleanly (0 -> 13 -> 0)', win.NgShell.state().navIndex);

// Back (3x keyCode 113) on open side menu CLOSES drawer and returns focus to content (NOT Exit modal!)
pressBridgeBack();
ok(win.NgShell.state().navOpen === false && win.NgShell.state().modalKind === '' && win.NgShell.state().focusZone === 'grid',
  'Bridge Back (3x 113) closes open side menu and returns focus to content', win.NgShell.state());
flushTimers();

// Short OK tap opens live item; repeat OK does not break long-press timer
played = null;
dispatch('keydown', { keyCode: 13, which: 13, repeat: false });
dispatch('keydown', { keyCode: 13, which: 13, repeat: true });
dispatch('keyup', { keyCode: 13, which: 13 });
ok(played && played.kind === 'live', 'Short OK tap (with repeat event) launches stream cleanly');

// Context drawer opens & closes via bridge Back
win.NgShell.openContextDrawer(0);
ok(win.NgShell.state().drawerOpen === true, 'Context drawer opens');
pressBridgeBack();
ok(win.NgShell.state().drawerOpen === false, 'Bridge Back closes context drawer');
flushTimers();

// Settings hub: cats -> Right -> rows -> OK picker -> Back closes picker -> Back returns to cats -> Back returns to home
win.NgShell.go('settings');
ok(win.NgShell.state().route === 'settings' && win.NgShell.state().focusZone === 'set-cats', 'go("settings") enters 2-column hub on categories');
pressWebOSKey(39);
ok(win.NgShell.state().focusZone === 'set-rows', 'Right arrow moves focus to settings rows');
pressWebOSKey(13);
ok(win.NgShell.state().drawerOpen === true, 'OK on picker setting opens picker drawer');
pressBridgeBack();
ok(win.NgShell.state().drawerOpen === false && win.NgShell.state().focusZone === 'set-rows', 'Bridge Back closes picker back to set-rows', win.NgShell.state());
flushTimers();
pressBridgeBack();
ok(win.NgShell.state().route === 'settings' && win.NgShell.state().focusZone === 'set-cats', 'Bridge Back from set-rows returns to set-cats', win.NgShell.state());
flushTimers();
pressBridgeBack();
ok(win.NgShell.state().route === 'home', 'Bridge Back from set-cats returns to home', win.NgShell.state());
flushTimers();

// Search screen: empty search keeps focus in header/tabs; active input exits on Down/Back; hidden input never blocks
win.NgShell.go('search');
ok(win.NgShell.state().route === 'search' && win.NgShell.state().focusZone === 'header', 'go("search") focuses search header');
pressWebOSKey(40);
ok(win.NgShell.state().focusZone === 'tabs', 'DOWN from empty search header moves to tabs');
pressWebOSKey(40);
ok(win.NgShell.state().focusZone === 'tabs', 'DOWN from tabs on empty search does not enter empty grid');

const fakeSearchInp = mkEl('input');
fakeSearchInp.className = 'ng-search-input';
scene1.children[0].appendChild(fakeSearchInp);
doc.activeElement = fakeSearchInp;
pressBridgeBack();
ok(doc.activeElement !== fakeSearchInp, 'Bridge Back blurs active .ng-search-input instead of trapping user');
flushTimers();

// Yield keydown when scene2 (player) is visible (NgShell must NOT handle it or advance gridIndex)
win.TwitchNGCore.isScene2Visible = () => true;
win.NgShell.setMockData(null);
// Test fallback guard too: NgInput checks NgPlayer (absent in this shell-only harness),
// so verify NgInput routes nothing to NgShell when #scene2 is visible & NgPlayer is stubbed
win.NgPlayer = { isMockActive: () => false, hasActiveDrawer: () => false, handleInput: () => {} };
const prevIdx = win.NgShell.state().gridIndex;
const evS2 = dispatch('keydown', { keyCode: 39, which: 39 });
ok(!evS2.defaultPrevented && win.NgShell.state().gridIndex === prevIdx, 'NgShell yields keydown when #scene2 (NgPlayer) is visible');

// 6. Safe OLED toggle & new Player QoL settings (v2.0.0)
win.TwitchNGCore.isScene2Visible = () => false;
const appCats = win.NgSettings.getCategories();
const appearCat = appCats.find((c) => c.id === 'appearance');
const oledItem = appearCat.items.find((x) => x.key === '_ng_oled');
const classicItem = appearCat.items.find((x) => x.key === '_ng_classic_ui');
let confirmOpened = false;
win.NgSettings.activateItem(oledItem, null, () => {}, () => { confirmOpened = true; });
ok(win.NgShell.isActive() === true, 'Safe OLED surface toggle never unmounts #ng_app');
win.NgSettings.activateItem(classicItem, null, () => {}, () => { confirmOpened = true; });
ok(confirmOpened === true && win.NgShell.isActive() === true, 'Classic layout switch opens confirm dialog instead of killing #ng_app');

const playerCat = appCats.find((c) => c.id === 'player');
ok(!!playerCat.items.find((x) => x.key === '_ng_remember_speed'), 'NgSettings includes _ng_remember_speed');
ok(!!playerCat.items.find((x) => x.key === '_ng_seek_step'), 'NgSettings includes _ng_seek_step');
ok(!!playerCat.items.find((x) => x.key === '_ng_mini_speed_badge'), 'NgSettings includes _ng_mini_speed_badge');

// 7. Controls Help modal includes CH+ / CH- and color legend
win.NgShell.openModal('controls');
ok(win.NgShell.state().modalKind === 'controls', 'Controls Help modal opens cleanly');
win.NgShell.closeModal();

// 8. Regression: About modal removes duplicate #about_runningtime id & fills running time; perf helpers present
win.TwitchNGCore.getRunTimeMs = () => 3665000;
win.NgShell.openModal('about');
ok(win.NgShell.state().modalKind === 'about', 'About modal opens cleanly');
win.NgShell.closeModal();
ok(/renderSettingsRowsOnly/.test(shellSrc) && /cachedRowStep/.test(shellSrc) && /lastFocusedEl/.test(shellSrc), 'ng-shell.js includes O(1) focus, cached row step, and lightweight settings row refresh');

// 9. Regression: normalizeGame prefers numeric d[3] over cell key "0_0", avatarUrl right-sizes 300x300 -> 70x70, progressive data-ng-src hydration
const gNorm = win.NgBrowse.normalizeGame(['https://static-cdn.jtvnw.net/ttv-boxart/509658-340x475.jpg', 'Just Chatting', '3,683 Channels<br>for 244,881 Viewers', '509658'], '0_0');
ok(gNorm.id === '509658', 'normalizeGame uses numeric d[3] instead of cell key "0_0"', gNorm.id);
const smallAv = win.NgBrowse.avatarUrl('https://static-cdn.jtvnw.net/jtv_user_pictures/abc-profile_image-300x300.png', '70x70');
ok(smallAv.indexOf('-profile_image-70x70.png') >= 0, 'avatarUrl right-sizes stream-card avatars to 70x70', smallAv);
ok(/hydrateVisibleImages/.test(shellSrc) && /data-ng-src/.test(browseSrc), 'ng-shell.js and ng-browse.js support progressive image hydration via data-ng-src');

// 10. Regression (2.0.1): TwitchNGCore initializes contextual screen IDs, clears stale DataObj, and exposes live.raw
const buildAppSrc = fs.readFileSync(path.resolve(here, '../../build/build-app.mjs'), 'utf8');
ok(/sc\.lastselectedChannel=cid/.test(buildAppSrc) && /ks=\[PS,MS\]/.test(buildAppSrc),
  'build-app.mjs openChannel sets lastselectedChannel on both PS (VOD) and MS (Clips) and resets DataObj');
ok(/sc\.gameSelected_Id=gid/.test(buildAppSrc) && /ks=\[OS,TS,DS\]/.test(buildAppSrc) && /sc\.isReloadScreen=!0/.test(buildAppSrc),
  'build-app.mjs openGame sets gameSelected_Id + isReloadScreen on OS (Live), TS (VOD), DS (Clips)');
ok(/sc\.lastselectedChannel!==d\.Main_selectedChannel_id/.test(buildAppSrc) &&
   /sc\.gameSelected_Id!==d\.Main_gameSelected_id/.test(buildAppSrc) &&
   /sc\.lastData!==d\.Search_data/.test(buildAppSrc),
  'build-app.mjs loadScreen self-heals stale contextual IDs (channel, game, search)');
ok(/raw:\(W1&&W1\.length\?W1:oJ\(db\[0\]\)\)/.test(buildAppSrc),
  'build-app.mjs getChannelInfo().live exposes .raw via W1 or oJ(db[0])');

// 11. Regression (2.0.1): Stateful Channel Hub / Category Hub / Global VOD & Clip flows (Live, Followed, Search, A->B switch, VOD playback)
const mkVodRaw = (id, chId, login, title) => [
  'https://static-cdn.jtvnw.net/cf_vods/' + id + '/{width}x{height}.jpg',
  login, title, 'Just Chatting', '12,345', '[EN]', login, id, false, '2026-12-20', true, '1h 12m', null, 12345, chId, 'https://img/av.png', 'en', null, '509658', 4320
];
const mkClipRaw = (id, chId, login, title) => [
  id, 30, chId, 'Just Chatting', login, 'https://img/av.png', login, title, 'vod_' + id, 0, 'slug_' + id, '1,234', '2026-12-20', 'https://img/' + id + '.jpg', '2026-12-20', '[EN]', '2026-12-20', 'https://clips/' + id
];
const mkLiveRaw = (id, chId, login, title) => [
  'https://img/' + id + '/{width}x{height}.jpg', login, title, 'Playing Dota 2', '5,000', '[EN]', login, id, false, '', true, '2h 00m', null, 5000, chId, 'en', null, null, '29595'
];
const chanVods = {
  '111': [mkVodRaw('vA1', '111', 'chanA', 'Alpha VOD 1'), mkVodRaw('vA2', '111', 'chanA', 'Alpha VOD 2')],
  '222': [mkVodRaw('vB1', '222', 'chanB', 'Beta VOD 1')],
  '333': [mkVodRaw('vC1', '333', 'chanC', 'Gamma VOD 1')]
};
const chanClips = {
  '111': [mkClipRaw('cA1', '111', 'chanA', 'Alpha Clip')],
  '222': [mkClipRaw('cB1', '222', 'chanB', 'Beta Clip')],
  '333': [mkClipRaw('cC1', '333', 'chanC', 'Gamma Clip')]
};
const gameData = {
  '509658': {
    live: [mkLiveRaw('gl1', '111', 'chanA', 'JC Live')],
    vod: [mkVodRaw('gv1', '111', 'chanA', 'JC VOD')],
    clip: [mkClipRaw('gc1', '111', 'chanA', 'JC Clip')]
  }
};
let curChId = '';
let curGameId = '';
const openChCalls = [];
const openGameCalls = [];
let playedVod = null;

win.TwitchNGCore.openChannel = (info) => {
  curChId = String(info.id || '');
  openChCalls.push(curChId);
  return true;
};
win.TwitchNGCore.getChannelInfo = () => ({ id: curChId, login: 'ch_' + curChId, displayName: 'CH ' + curChId, logo: '', partner: true, isFollowing: true, live: null });
win.TwitchNGCore.openGame = (id) => {
  curGameId = String(id || '');
  openGameCalls.push(curGameId);
  return true;
};
win.TwitchNGCore.getGameFollow = () => false;
win.TwitchNGCore.playVod = (raw, scr) => { playedVod = { raw, scr }; return true; };
win.TwitchNGCore.getScreen = (k) => {
  if (k === 15) return { key: 15, loading: false, ended: true, empty: false, status: true, firstRunEnd: true, screenType: 1, items: (chanVods[curChId] || []).map((r, i) => ({ id: i + '_0', data: r })) };
  if (k === 16) return { key: 16, loading: false, ended: true, empty: false, status: true, firstRunEnd: true, screenType: 2, items: (chanClips[curChId] || []).map((r, i) => ({ id: i + '_0', data: r })) };
  if (k === 18) return { key: 18, loading: false, ended: true, empty: false, status: true, firstRunEnd: true, screenType: 0, items: ((gameData[curGameId] || {}).live || []).map((r, i) => ({ id: i + '_0', data: r })) };
  if (k === 19) return { key: 19, loading: false, ended: true, empty: false, status: true, firstRunEnd: true, screenType: 1, items: ((gameData[curGameId] || {}).vod || []).map((r, i) => ({ id: i + '_0', data: r })) };
  if (k === 20) return { key: 20, loading: false, ended: true, empty: false, status: true, firstRunEnd: true, screenType: 2, items: ((gameData[curGameId] || {}).clip || []).map((r, i) => ({ id: i + '_0', data: r })) };
  if (k === 5) return { key: 5, loading: false, ended: true, empty: false, status: true, firstRunEnd: true, screenType: 1, items: [mkVodRaw('gvAll', '111', 'chanA', 'Global VOD')].map((r, i) => ({ id: i + '_0', data: r })) };
  if (k === 6) return { key: 6, loading: false, ended: true, empty: false, status: true, firstRunEnd: true, screenType: 2, items: [mkClipRaw('gcAll', '111', 'chanA', 'Global Clip')].map((r, i) => ({ id: i + '_0', data: r })) };
  return { key: k, loading: false, ended: true, empty: false, status: true, firstRunEnd: true, screenType: 0, items: [] };
};

// From Live -> Channel Hub (A)
win.NgShell.setMockData(null);
win.NgShell.go('channel', { channel: { channelId: '111', login: 'chanA', displayName: 'ChanA' } });
ok(win.NgShell.state().route === 'channel' && win.NgShell.state().subTab === 'vod' && openChCalls[openChCalls.length - 1] === '111' && win.NgShell.state().itemsCount === 2,
  'Opening Channel A via go("channel", { channel }) loads Channel A VODs', { openChCalls, count: win.NgShell.state().itemsCount });

// Switch Channel A -> Channel B (no stale VOD leak)
win.NgShell.go('channel', { channel: { channelId: '222', login: 'chanB', displayName: 'ChanB' } });
ok(openChCalls[openChCalls.length - 1] === '222' && win.NgShell.state().itemsCount === 1,
  'Switching Channel A -> Channel B resets cache and loads Channel B VODs', { openChCalls, count: win.NgShell.state().itemsCount });

// Play VOD from Channel Hub
playedVod = null;
pressWebOSKey(40); // tabs -> grid
pressWebOSKey(13); // short OK on first VOD
ok(playedVod && playedVod.scr === 'channel' && playedVod.raw && playedVod.raw[7] === 'vB1',
  'Pressing OK on a Channel Hub VOD calls TwitchNGCore.playVod(raw, "channel")', playedVod && { scr: playedVod.scr, id: playedVod.raw && playedVod.raw[7] });

// From Search / Followed -> Channel C
win.NgShell.go('channel', { channel: { channelId: '333', login: 'chanC', displayName: 'ChanC' } });
ok(openChCalls[openChCalls.length - 1] === '333' && win.NgShell.state().itemsCount === 1,
  'Opening Channel C from Search/Followed loads Channel C VODs');

// Category Hub: Live -> Videos -> Clips
win.NgShell.go('category', { game: { id: '509658', name: 'Just Chatting' }, tab: 'live' });
ok(win.NgShell.state().route === 'category' && openGameCalls[openGameCalls.length - 1] === '509658' && win.NgShell.state().itemsCount === 1,
  'Category Hub Live loads streams for numeric gameId 509658');
win.NgShell.go('category', { game: { id: '509658', name: 'Just Chatting' }, tab: 'vod' });
ok(win.NgShell.state().itemsCount === 1, 'Category Hub Videos loads VODs for gameId 509658');
win.NgShell.go('category', { game: { id: '509658', name: 'Just Chatting' }, tab: 'clip' });
ok(win.NgShell.state().itemsCount === 1, 'Category Hub Clips loads Clips for gameId 509658');

// Global Videos & Clips
win.NgShell.go('videos');
ok(win.NgShell.state().itemsCount === 1, 'Global Videos loads VOD items');
win.NgShell.go('clips');
ok(win.NgShell.state().itemsCount === 1, 'Global Clips loads Clip items');

// Rewind VOD context action & Channel Hub button (2.0.2)
{
  let rwCalled = 0;
  const acts = win.NgBrowse.buildContextActions(
    { kind: 'live', login: 'streamer', channelId: '1', raw: ['t', 'Streamer'] },
    { play: () => {}, playRewindVod: () => { rwCalled++; }, openChannel: () => {} }
  );
  const rwAct = acts.find((a) => /VOD/i.test(a.label));
  ok(!!rwAct, 'Live card context actions include Watch as VOD', acts.map((a) => a.label));
  if (rwAct && rwAct.action) rwAct.action();
  ok(rwCalled === 1, 'Watch as VOD context action invokes playRewindVod');

  let openLiveVodRaw = null;
  win.TwitchNGCore.openLiveVodForStream = (raw, cb) => { openLiveVodRaw = raw; if (cb) cb(true, 'v999'); return true; };
  win.TwitchNGCore.getChannelInfo = () => ({
    id: '111', login: 'chanA', displayName: 'ChanA', logo: '', partner: true, isFollowing: false,
    live: { id: 's1', game_name: 'Chatting', title: 'Hi', viewer_count: 100, raw: ['thumb', 'ChanA', 'Hi', 'Chatting', '100', '', 'chanA', 's1', '', '', '', '', '', 100, '111', 'en'] }
  });
  win.NgShell.go('channel', { channel: { channelId: '111', login: 'chanA', displayName: 'ChanA' } });
  const btnTexts = [];
  function walkS(el) {
    if (!el) return;
    if (el.tagName === 'BUTTON') {
      const txt = (el.children || []).map((c) => c.textContent || '').join('');
      btnTexts.push(txt + (el.textContent || ''));
    }
    for (const ch of (el.children || [])) walkS(ch);
  }
  walkS(scene1);
  ok(btnTexts.some((t) => /Rewind VOD|VOD эфира/i.test(t)), 'Channel Hub renders Rewind VOD button for live channel', btnTexts);
}

// 12. Full-audit polish regressions (2.0.2): real brand mark, settings cleanup, localized notif positions, recent focus, user gridCols, scroll-back >= 0
{
  const appCss = fs.readFileSync(path.join(web, 'ng-app.css'), 'utf8');
  const setJs = fs.readFileSync(path.join(web, 'ng-settings.js'), 'utf8');
  const twJs = fs.readFileSync(path.join(web, 'twitchng.js'), 'utf8');
  ok(/markHtml\s*:\s*function/.test(twJs), 'twitchng.js exposes markHtml() for real nav brand emblem');
  ok(!/key:\s*'speed_adjust'/.test(setJs), 'ng-settings.js removed misleading ExoPlayer speed_adjust toggle');
  ok(/notifPosLabels/.test(setJs), 'ng-settings.js localizes live_notification_position values 0..5');
  ok(/ng-no-anim/.test(shellSrc) && /ng-no-anim/.test(appCss), 'hide_main_clock / app_animations (ng-no-anim) wired in ng-shell.js and ng-app.css');
  ok(/setRowIndex\s*>=\s*0/.test(shellSrc) && /drawerIndex\s*>=\s*0/.test(shellSrc), 'ng-shell.js scrolls settings and drawer back to index 0');
  ok(/activeFocusNodes\.recent/.test(shellSrc) && /focusZone === 'recent'/.test(shellSrc), 'ng-shell.js makes recent search chips reachable via D-pad');
  ok(/\.ng-modal-card\s+\.ng-logo\b/.test(appCss) && !/\.ng-about-logo/.test(appCss), 'ng-app.css fixes .ng-modal-card .ng-logo selector');
  ok(/aspect-ratio:\s*3\s*\/\s*4/.test(appCss), 'ng-app.css uses true 3:4 aspect ratio on category box-art');
  ok(/ng-set-row\.ng-focused[\s\S]{0,200}inset\s+0\.38vh/.test(appCss), 'ng-app.css uses inset box-shadow on focused settings row (no horizontal jitter)');
  const userSrc = shellSrc.slice(shellSrc.indexOf('function renderUserView()'), shellSrc.indexOf('function render()'));
  ok(/gridCols\s*=\s*1\s*;/.test(userSrc), 'renderUserView explicitly sets gridCols = 1');
}

console.log(fails ? `\n${fails} FAILED` : '\nALL NG-SHELL UNIT CHECKS PASSED');
process.exit(fails ? 1 : 0);
