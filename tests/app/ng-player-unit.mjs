// tests/app/ng-player-unit.mjs - unit tests for brand/twitchng/web/ng-player.js
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.resolve(here, '../../brand/twitchng/web/ng-player.js'), 'utf8');

let fails = 0;
function ok(cond, msg, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + msg + (extra !== undefined ? '  ' + JSON.stringify(extra) : ''));
  if (!cond) fails++;
}

// 1. Strict ES5 syntax check (no let/const/arrow/template literals/optional chaining)
const es6Hits = [];
if (/\b(const|let)\s+/.test(src)) es6Hits.push('const/let');
if (/=>/.test(src)) es6Hits.push('arrow');
if (/`/.test(src)) es6Hits.push('template-literal');
if (/\?\./.test(src)) es6Hits.push('optional-chaining');
ok(es6Hits.length === 0, 'ng-player.js is strict ES5', es6Hits);

// 2. Minimal DOM harness for behavioral tests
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
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k] || null; },
    scrollIntoView() {}
  };
  return el;
}

const byId = {
  scene2: mkEl('div', 'scene2')
};
const listeners = {};
const doc = {
  documentElement: Object.assign(mkEl('html'), { className: 'ng ng-ui' }),
  createElement: (tag) => mkEl(tag),
  getElementById: (id) => byId[id] || null,
  addEventListener: (ev, fn) => { listeners[ev] = fn; }
};
const win = {
  document: doc,
  localStorage: { getItem: () => 'en-US' },
  navigator: { language: 'en-US' },
  getComputedStyle: () => ({ opacity: '1', visibility: 'visible' }),
  setTimeout: () => 1,
  clearTimeout: () => {},
  setInterval: () => 1,
  clearInterval: () => {}
};
win.window = win;

vm.runInNewContext(src, win, { filename: 'ng-player.js' });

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
ok(byId.scene2.children.length === 1 && byId.scene2.children[0].id === 'ng_player_osd', '#ng_player_osd mounted inside #scene2');

win.NgPlayer.openDrawer('speed');
ok(win.NgPlayer.state().drawer === 'speed' && win.NgPlayer.state().zone === 'drawer', 'speed drawer opens');
win.NgPlayer.openDrawer('quality');
ok(win.NgPlayer.state().drawer === 'quality', 'quality drawer opens');
win.NgPlayer.openDrawer('more');
ok(win.NgPlayer.state().drawer === 'more', 'more drawer opens');
win.NgPlayer.closeDrawer();
ok(win.NgPlayer.state().drawer === '' && win.NgPlayer.state().zone === 'dock', 'closeDrawer returns focus to dock');

// 4. Keydown bails cleanly when scene2 is hidden or input is focused
let prevented = 0;
listeners.keydown({ keyCode: 37, target: { tagName: 'INPUT' }, preventDefault() { prevented++; }, stopPropagation() {} });
ok(prevented === 0, 'keydown ignores INPUT targets');

win.NgPlayer.close();
ok(win.NgPlayer.state().open === false, 'close() closes OSD');

// 5. Keydown moves focus when open and respects Back
win.NgPlayer.open();
listeners.keydown({ keyCode: 39, target: { tagName: 'DIV' }, preventDefault() { prevented++; }, stopPropagation() {} });
ok(win.NgPlayer.state().dockIndex === 2, 'Right arrow advances dock focus');
listeners.keydown({ keyCode: 38, target: { tagName: 'DIV' }, preventDefault() { prevented++; }, stopPropagation() {} });
ok(win.NgPlayer.state().zone === 'timeline', 'Up arrow focuses timeline in VOD mode');
listeners.keydown({ keyCode: 40, target: { tagName: 'DIV' }, preventDefault() { prevented++; }, stopPropagation() {} });
ok(win.NgPlayer.state().zone === 'dock', 'Down arrow returns to dock');
listeners.keydown({ keyCode: 461, target: { tagName: 'DIV' }, preventDefault() { prevented++; }, stopPropagation() {} });
ok(win.NgPlayer.state().open === false, 'Back key closes OSD');

console.log(fails ? `\n${fails} FAILED` : '\nALL NG-PLAYER UNIT CHECKS PASSED');
process.exit(fails ? 1 : 0);
