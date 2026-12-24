// tests/app/ng-shell-unit.mjs - unit tests for ng-browse.js, ng-settings.js, and ng-shell.js
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.resolve(here, '../../brand/twitchng/web');
const browseSrc = fs.readFileSync(path.join(web, 'ng-browse.js'), 'utf8');
const settingsSrc = fs.readFileSync(path.join(web, 'ng-settings.js'), 'utf8');
const shellSrc = fs.readFileSync(path.join(web, 'ng-shell.js'), 'utf8');

let fails = 0;
function ok(cond, msg, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + msg + (extra !== undefined ? '  ' + JSON.stringify(extra) : ''));
  if (!cond) fails++;
}

// 1. Strict ES5 checks across all new modules
for (const [name, src] of [['ng-browse.js', browseSrc], ['ng-settings.js', settingsSrc], ['ng-shell.js', shellSrc]]) {
  const bad = [];
  if (/\b(const|let)\s+/.test(src)) bad.push('const/let');
  if (/=>/.test(src)) bad.push('arrow');
  if (/`/.test(src)) bad.push('template-literal');
  if (/\?\./.test(src)) bad.push('optional-chaining');
  ok(bad.length === 0, `${name} is strict ES5`, bad);
}

// 2. Minimal DOM harness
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
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    createTextNode(t) { return { nodeType: 3, textContent: String(t) }; },
    querySelector() { return null; },
    getBoundingClientRect() { return { top: 0, left: 0, width: 400, height: 300 }; },
    scrollIntoView() {},
    blur() {},
    focus() {}
  };
  return el;
}

const scene1 = mkEl('div', 'scene1');
const listeners = {};
const settingsStore = { content_lang: 0, app_lang: 0, enable_mature: 1 };
const doc = {
  readyState: 'complete',
  documentElement: Object.assign(mkEl('html'), { className: 'ng ng-ui' }),
  createElement: (tag) => mkEl(tag),
  createTextNode: (t) => ({ nodeType: 3, textContent: String(t) }),
  getElementById: (id) => (id === 'scene1' ? scene1 : null),
  addEventListener: (ev, fn) => { listeners[ev] = fn; }
};

let played = null;
const win = {
  document: doc,
  innerHeight: 1080,
  localStorage: {
    getItem: () => 'en_US',
    setItem: () => {},
    removeItem: () => {}
  },
  navigator: { language: 'en-US' },
  setTimeout: () => 1,
  clearTimeout: () => {},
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

// 5. Shell routing, focus & modals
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

// Right arrow moves card focus; Left from col 0 opens nav drawer
listeners.keydown({ keyCode: 39, target: { tagName: 'DIV' }, preventDefault() {}, stopPropagation() {} });
ok(win.NgShell.state().gridIndex === 1, 'Right arrow advances grid focus');
listeners.keydown({ keyCode: 37, target: { tagName: 'DIV' }, preventDefault() {}, stopPropagation() {} });
listeners.keydown({ keyCode: 37, target: { tagName: 'DIV' }, preventDefault() {}, stopPropagation() {} });
ok(win.NgShell.state().navOpen === true && win.NgShell.state().focusZone === 'nav', 'Left from column 0 opens navigation drawer');

// Back on nav opens Exit modal; Back closes modal
listeners.keydown({ keyCode: 461, target: { tagName: 'DIV' }, preventDefault() {}, stopPropagation() {} });
ok(win.NgShell.state().modalKind === 'exit', 'Back on nav opens unified Exit modal');
listeners.keydown({ keyCode: 461, target: { tagName: 'DIV' }, preventDefault() {}, stopPropagation() {} });
ok(win.NgShell.state().modalKind === '', 'Back closes Exit modal');

// Context drawer opens & closes
win.NgShell.closeNav();
win.NgShell.openContextDrawer(0);
ok(win.NgShell.state().drawerOpen === true, 'Context drawer opens');
win.NgShell.closeDrawer();
ok(win.NgShell.state().drawerOpen === false, 'Context drawer closes');

// Settings hub navigation
win.NgShell.go('settings');
ok(win.NgShell.state().route === 'settings' && win.NgShell.state().focusZone === 'set-cats', 'go("settings") enters 2-column hub on categories');
listeners.keydown({ keyCode: 39, target: { tagName: 'DIV' }, preventDefault() {}, stopPropagation() {} });
ok(win.NgShell.state().focusZone === 'set-rows', 'Right arrow moves focus to settings rows');

// Empty search keeps focus in header/tabs and does not enter empty grid
win.NgShell.go('search');
ok(win.NgShell.state().route === 'search' && win.NgShell.state().focusZone === 'header', 'go("search") focuses search header');
listeners.keydown({ keyCode: 40, target: { tagName: 'DIV' }, preventDefault() {}, stopPropagation() {} });
ok(win.NgShell.state().focusZone === 'tabs', 'DOWN from empty search header moves to tabs');
listeners.keydown({ keyCode: 40, target: { tagName: 'DIV' }, preventDefault() {}, stopPropagation() {} });
ok(win.NgShell.state().focusZone === 'tabs', 'DOWN from tabs on empty search does not enter empty grid');

// Yield keydown when scene2 (player) is visible
let prevented = 0;
win.TwitchNGCore.isScene2Visible = () => true;
win.NgShell.setMockData(null);
listeners.keydown({ keyCode: 39, target: { tagName: 'DIV' }, preventDefault() { prevented++; }, stopPropagation() {} });
ok(prevented === 0, 'NgShell yields keydown when #scene2 (NgPlayer) is visible');

console.log(fails ? `\n${fails} FAILED` : '\nALL NG-SHELL UNIT CHECKS PASSED');
process.exit(fails ? 1 : 0);
