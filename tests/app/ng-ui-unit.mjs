// tests/app/ng-ui-unit.mjs - verifies ng-ui.js drains its own MutationObserver records after pass()
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.resolve(here, '../../brand/twitchng/web/ng-ui.js'), 'utf8');

let fails = 0;
function ok(cond, msg, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + msg + (extra !== undefined ? '  ' + JSON.stringify(extra) : ''));
  if (!cond) fails++;
}

const observers = [];
const rafQueue = [];

class FakeMutationObserver {
  constructor(cb) {
    this.cb = cb;
    this.target = null;
    this.queue = [];
    this.takeCalls = 0;
    observers.push(this);
  }
  observe(target) {
    this.target = target;
  }
  takeRecords() {
    this.takeCalls++;
    const out = this.queue.slice();
    this.queue.length = 0;
    return out;
  }
  disconnect() {
    this.target = null;
  }
}

function notifyMutation(target, rec) {
  for (const o of observers) {
    if (o.target === target) o.queue.push(rec);
  }
}

function mkEl(opts = {}) {
  return {
    nodeType: 1,
    className: opts.className || '',
    id: opts.id || '',
    parentNode: opts.parentNode || null,
    children: opts.children || [],
    _text: opts.text || '',
    get textContent() { return this._text; },
    set textContent(v) {
      this._text = String(v);
      if (screensHolder) notifyMutation(screensHolder, { target: this, addedNodes: [] });
    },
    querySelector(sel) { return opts.querySelector ? opts.querySelector(sel) : null; },
    querySelectorAll(sel) { return opts.querySelectorAll ? opts.querySelectorAll(sel) : []; },
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      if (screensHolder) notifyMutation(screensHolder, { target: this, addedNodes: [child] });
      return child;
    },
    removeChild(child) {
      const i = this.children.indexOf(child);
      if (i >= 0) this.children.splice(i, 1);
      child.parentNode = null;
    }
  };
}

const badgeHolder = mkEl({ className: 'stream_thumbnail_live_img' });
const viewsEl = mkEl({ id: 'live_views_1', text: '12,345 viewers' });
const sinceEl = mkEl({ id: 'live_since_1', text: 'Since 01:23:45' });
const gameEl = mkEl({ id: 'live_game_1', text: 'Playing Just Chatting' });
const liveIcon = mkEl({ className: 'live_icon' });
const nameEl = mkEl({
  className: 'stream_info_live_name',
  querySelector: (s) => (s === '.live_icon' ? liveIcon : null)
});
const cardEl = mkEl({
  className: 'stream_thumbnail_live_holder',
  querySelector: (s) => {
    if (s === '.stream_info_live_name') return nameEl;
    if (s === '.stream_thumbnail_live_img') return badgeHolder;
    if (s === '[id*="_views_"]') return viewsEl;
    if (s === '[id*="_since_"]') return sinceEl;
    if (s === '[id*="_game_"]') return gameEl;
    return null;
  }
});

const screensHolder = mkEl({
  id: 'screens_holder',
  querySelectorAll: () => [cardEl]
});
cardEl.parentNode = screensHolder;

const htmlEl = mkEl({ className: 'ng ng-ui' });
const doc = {
  readyState: 'complete',
  documentElement: htmlEl,
  createElement: (tag) => mkEl({ tag }),
  getElementById: (id) => (id === 'screens_holder' ? screensHolder : null),
  addEventListener: () => {}
};

const win = {
  document: doc,
  localStorage: { getItem: () => null },
  navigator: { language: 'en-US' },
  MutationObserver: FakeMutationObserver,
  requestAnimationFrame: (fn) => { rafQueue.push(fn); return rafQueue.length; },
  setTimeout,
  TwitchNG: { version: '1.1.1' }
};
win.window = win;

vm.runInNewContext(src, win, { filename: 'ng-ui.js' });

// Run the initial queued pass and flush any undrained observer records into callbacks
function flushObserverMicrotasks() {
  for (const o of observers) {
    if (o.queue.length) {
      const batch = o.queue.splice(0, o.queue.length);
      o.cb(batch);
    }
  }
}

ok(typeof win.NgUi === 'object' && win.NgUi.version === '1.1.1', 'NgUi inherits version from TwitchNG (1.1.1)', win.NgUi && win.NgUi.version);
ok(observers.length >= 1, 'MutationObserver attached to #screens_holder', { count: observers.length });

const initialRaf = rafQueue.shift();
if (initialRaf) initialRaf();
const passesAfterFirst = win.NgUi.state().passes;
const cardsAfterFirst = win.NgUi.state().cards;
flushObserverMicrotasks();

ok(passesAfterFirst === 1 && cardsAfterFirst === 1, 'Initial pass processed 1 card', { passes: passesAfterFirst, cards: cardsAfterFirst });
ok(rafQueue.length === 0, 'Self-mutations inside pass() were drained and did NOT schedule a redundant second pass', { queuedRaf: rafQueue.length });
ok(observers[0].takeCalls >= 1, 'takeRecords() was called on #screens_holder observer after pass()', observers.map((o) => o.takeCalls));

console.log(fails ? `\n${fails} FAILED` : '\nALL NG-UI UNIT CHECKS PASSED');
process.exit(fails ? 1 : 0);
