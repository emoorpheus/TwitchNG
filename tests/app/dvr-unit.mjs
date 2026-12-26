// tests/app/dvr-unit.mjs - unit tests for live-updating DVR VOD (engine 1.4.1, Twitch NG 2.0.2)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const engineSrc = fs.readFileSync(path.join(root, 'sttv-speed/sttv-speed.js'), 'utf8');
const buildSrc = fs.readFileSync(path.join(root, 'build/build-app.mjs'), 'utf8');

let fails = 0;
function ok(cond, msg, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + msg + (extra !== undefined ? '  ' + JSON.stringify(extra) : ''));
  if (!cond) fails++;
}

// 1. Version & ES5 checks
ok(/var VERSION = '1\.4\.1';/.test(engineSrc), 'sttv-speed.js version is 1.4.1');
{
  const stripped = engineSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  const bad = [];
  if (/\b(const|let)\s+/.test(stripped)) bad.push('const/let');
  if (/=>/.test(stripped)) bad.push('arrow');
  if (/`/.test(stripped)) bad.push('template-literal');
  if (/\?\./.test(stripped)) bad.push('optional-chaining');
  ok(bad.length === 0, 'sttv-speed.js is strict ES5', bad);
}

// 2. Build-app.mjs bridge & TwitchNGCore checks
ok(buildSrc.includes('BRIDGE_PATCHES') && buildSrc.includes('out.seekStartSeconds >= 0'), 'build-app.mjs patches negative seekStartSeconds in webosCompatBridge.js');
ok(buildSrc.includes('timeline.seekStartSeconds >= 0'), 'build-app.mjs patches seekMainToMs for non-negative seekStartSeconds');
ok(buildSrc.includes('video.buffered.end(video.buffered.length - 1)'), 'build-app.mjs falls back to buffered end when duration/seekable unavailable');
for (const sym of ['openLiveRewind', 'openLiveVodForStream', 'hasLiveRewind', 'canOpenLive', 'canOpenClipVod', 'isLiveVod', 'LP=!1']) {
  ok(buildSrc.includes(sym), `build-app.mjs TwitchNGCore includes ${sym}`);
}

// 3. Load sttv-speed.js in sandbox
const xhrCalls = [];
function FakeXHR() {
  this.headers = {};
  this.readyState = 0;
  this.status = 0;
  this.responseType = '';
  this.responseText = '';
  this.response = null;
}
FakeXHR.prototype.open = function (method, url) { this.method = method; this.url = url; xhrCalls.push(url); };
FakeXHR.prototype.setRequestHeader = function (k, v) { this.headers[k] = v; };
FakeXHR.prototype.send = function () {
  const self = this;
  const body = FakeXHR.responder ? FakeXHR.responder(self.url) : '';
  setTimeout(() => {
    self.status = 200;
    self.readyState = 4;
    self.responseText = body;
    self.response = body;
    if (self.onload) self.onload();
  }, 0);
};
FakeXHR.prototype.abort = function () {};

const winListeners = {};
const win = {
  __sttvSpeedNoAutoInstall: true,
  addEventListener(type, fn) { (winListeners[type] = winListeners[type] || []).push(fn); },
  removeEventListener(type, fn) {
    if (!winListeners[type]) return;
    winListeners[type] = winListeners[type].filter((f) => f !== fn);
  },
  document: {
    currentScript: null,
    getElementById: () => null,
    createElement: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
    addEventListener() {},
    head: { appendChild() {} },
    documentElement: { appendChild() {} }
  },
  location: { href: 'https://example.invalid/release/index.html', protocol: 'https:', host: 'example.invalid' },
  navigator: { userAgent: 'Mozilla/5.0 Web0S Chrome/120' },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  performance: { now: () => Date.now() },
  XMLHttpRequest: FakeXHR,
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  URL: Object.assign(function (u, b) { return new URL(u, b); }, { createObjectURL: () => 'blob:mock', revokeObjectURL() {} }),
  MediaSource: function () {},
  HTMLMediaElement: { prototype: {} },
  Promise,
  console,
  smartTwitchTV: {
    durationCalls: [],
    Play_UpdateDurationDiv(ms) { this.durationCalls.push(ms); }
  }
};
win.window = win;
win.self = win;
vm.runInNewContext(engineSrc, win, { filename: 'sttv-speed.js' });
const inn = win.STTVSpeed._internals;

// 4. hasBadSeekable & isLiveDvrVod
const badSeekVideo = {
  duration: Infinity,
  src: 'https://cdn.example.invalid/abc/index-dvr.m3u8',
  currentSrc: 'https://cdn.example.invalid/abc/index-dvr.m3u8',
  seekable: { length: 1, start: () => -9223372036.85, end: () => -9223372026.85 }
};
const goodVodVideo = {
  duration: 3600,
  src: 'https://cdn.example.invalid/abc/index-dvr.m3u8',
  currentSrc: 'https://cdn.example.invalid/abc/index-dvr.m3u8',
  seekable: { length: 1, start: () => 0, end: () => 3600 }
};
const dvrNoSeekVideo = {
  duration: Infinity,
  src: 'https://cdn.example.invalid/abc/index-dvr.m3u8',
  currentSrc: 'https://cdn.example.invalid/abc/index-dvr.m3u8',
  seekable: { length: 0, start: () => 0, end: () => 0 }
};
const normalLiveVideo = {
  duration: Infinity,
  src: 'https://cdn.example.invalid/live.m3u8',
  currentSrc: 'https://cdn.example.invalid/live.m3u8',
  seekable: { length: 1, start: () => 0, end: () => 10 }
};
ok(inn.hasBadSeekable(badSeekVideo) === true, 'hasBadSeekable detects INT64_MIN negative seekable');
ok(inn.hasBadSeekable(goodVodVideo) === false, 'hasBadSeekable ignores non-negative seekable');
ok(inn.hasBadSeekable(dvrNoSeekVideo) === false, 'hasBadSeekable handles empty seekable safely');
ok(inn.isLiveDvrVod(badSeekVideo, { t: 2 }) === true, 'isLiveDvrVod detects VOD with Infinity duration and negative seekable');
ok(inn.isLiveDvrVod(dvrNoSeekVideo, { t: 2 }) === true, 'isLiveDvrVod detects VOD with Infinity duration and index-dvr.m3u8');
ok(inn.isLiveDvrVod(goodVodVideo, { t: 2 }) === false, 'isLiveDvrVod returns false for finite VOD duration');
ok(inn.isLiveDvrVod(badSeekVideo, { t: 1 }) === false, 'isLiveDvrVod returns false for live stream (t=1)');
ok(inn.isLiveDvrVod(badSeekVideo, { t: 3 }) === false, 'isLiveDvrVod returns false for clip (t=3)');
ok(inn.isLiveDvrVod(normalLiveVideo, { t: 2 }) === false, 'isLiveDvrVod returns false for non-DVR stream with normal seekable');

// 5. HlsSource._refreshPl appends new segments without losing decoded state
const pl1 = '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:10\n#EXTINF:10.0,\n0.ts\n#EXTINF:10.0,\n1.ts\n';
const pl2 = '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:10\n#EXTINF:10.0,\n0.ts\n#EXTINF:10.0,\n1.ts\n#EXTINF:10.0,\n2.ts\n#EXTINF:10.0,\n3.ts\n';
let kicked = 0;
const srcObj = new inn.HlsSource({ info: { u: 'https://cdn.example.invalid/a.m3u8' }, kick() { kicked++; } });
srcObj.s = { audio: 'https://cdn.example.invalid/audio.m3u8' };
srcObj.pl = inn.parseMedia(pl1, srcObj.s.audio);
srcObj.pl.segs[0].st = 2;
srcObj.pl.segs[1].st = 2;
FakeXHR.responder = () => pl2;
srcObj._refreshPl();
await new Promise((r) => setTimeout(r, 30));
ok(srcObj.pl.segs.length === 4, 'HlsSource._refreshPl appends new segments to live-updating playlist', srcObj.pl.segs.length);
ok(srcObj.pl.segs[0].st === 2 && srcObj.pl.segs[1].st === 2, 'HlsSource._refreshPl preserves already-decoded segment states');
ok(srcObj.pl.segs[2].i === 2 && srcObj.pl.segs[3].i === 3, 'HlsSource._refreshPl assigns sequential segment indices');
ok(srcObj.pl.total === 40 && kicked === 1, 'HlsSource._refreshPl updates total duration and kicks engine', { total: srcObj.pl.total, kicked });

// 6. Test dvrStart / dvrStop lifecycle with mocked Hls
let hlsCreated = 0;
let hlsDestroyed = 0;
let hlsHandlers = {};
let lastHlsConfig = null;
function FakeHls(cfg) {
  hlsCreated++;
  hlsHandlers = {};
  lastHlsConfig = cfg || null;
}
FakeHls.Events = { LEVEL_LOADED: 'LEVEL_LOADED', MANIFEST_PARSED: 'MANIFEST_PARSED', ERROR: 'ERROR' };
FakeHls.ErrorTypes = { MEDIA_ERROR: 'mediaError', NETWORK_ERROR: 'networkError' };
FakeHls.prototype.on = function (ev, fn) { hlsHandlers[ev] = fn; };
FakeHls.prototype.loadSource = function (u) { this.url = u; };
FakeHls.prototype.attachMedia = function (v) { this.media = v; };
FakeHls.prototype.destroy = function () { hlsDestroyed++; };

inn.v2b.Hls = FakeHls;
inn.v2b.libs = Promise.resolve();
inn.v2b.hook = { stats: {} };
const mockMain = {
  id: 'sttv_main',
  currentTime: 120,
  paused: false,
  duration: Infinity,
  src: 'https://cdn.example.invalid/live/index-dvr.m3u8',
  currentSrc: 'https://cdn.example.invalid/live/index-dvr.m3u8',
  seekable: { length: 1, start: () => -9223372036.85, end: () => -9223372026.85 },
  play() { return Promise.resolve(); },
  pause() {}
};
win.document.getElementById = (id) => (id === 'sttv_main' ? mockMain : null);
FakeXHR.responder = () => pl1;
inn.dvrStart(mockMain, { t: 2, key: 'vod:999' }, mockMain.src, 120, true);
await new Promise((r) => setTimeout(r, 30));
ok(hlsCreated === 1 && win.STTVSpeed.isDvr() === true && inn.v2b.msSpeed === 1, 'dvrStart attaches hls.js with msSpeed=1 passthrough', { hlsCreated, isDvr: win.STTVSpeed.isDvr(), msSpeed: inn.v2b.msSpeed });
if (hlsHandlers.LEVEL_LOADED) {
  hlsHandlers.LEVEL_LOADED('LEVEL_LOADED', { details: { fragments: [{ start: 0 }], totalduration: 7785.75, live: true } });
}
ok(win.STTVSpeed.dvrDur() === 7785.75, 'dvrDur reports LEVEL_LOADED totalduration', win.STTVSpeed.dvrDur());
ok(win.STTVSpeed.status().dvr.active === true && win.STTVSpeed.status().dvr.live === true, 'status().dvr exposes active/dur/live');
ok(win.smartTwitchTV.durationCalls.includes(7785750), 'LEVEL_LOADED pushes updated duration ms to Play_UpdateDurationDiv', win.smartTwitchTV.durationCalls);
inn.dvrStop('test');
ok(hlsDestroyed === 1 && win.STTVSpeed.isDvr() === false && win.STTVSpeed.dvrDur() === 0, 'dvrStop destroys hls.js and clears DVR state');

// 7. dvrStart with startPos=-1 preserves live edge and v2bShield stops loadedmetadata propagation while DVR owns <video>
inn.dvrStart(mockMain, { t: 2, key: 'vod:1000' }, mockMain.src, -1, true);
await new Promise((r) => setTimeout(r, 30));
ok(lastHlsConfig && lastHlsConfig.startPosition === -1, 'dvrStart(-1) passes startPosition: -1 to Hls', lastHlsConfig && lastHlsConfig.startPosition);
let metaStopped = false;
for (const fn of (winListeners.loadedmetadata || [])) {
  fn({ type: 'loadedmetadata', target: mockMain, stopImmediatePropagation() { metaStopped = true; } });
}
ok(metaStopped === true, 'v2bShield stops loadedmetadata propagation while DVR owns <video>');
inn.dvrStop('test-end');
ok((winListeners.loadedmetadata || []).length === 0, 'dvrStop removes v2bShield listeners when v2b is idle');

// 8. Regression: dvrMaintain auto-plays (play: true) on fresh takeover even when <video> is transiently paused
{
  const savedPaused = mockMain.paused;
  mockMain.paused = true;
  let startedWithPlay = null;
  const origStart = inn.dvrStart;
  const eng = fs.readFileSync(path.join(root, 'sttv-speed/sttv-speed.js'), 'utf8');
  const dm = /function dvrMaintain[\s\S]*?\n    \}/.exec(eng);
  ok(!!dm && !/play\s*=\s*!v\.paused/.test(dm[0]) && /play\s*=\s*true/.test(dm[0]),
    'dvrMaintain defaults fresh DVR takeover to play=true (does not stay paused after live->VOD switch)');
  mockMain.paused = savedPaused;
  void startedWithPlay; void origStart;
}

console.log(fails ? `\n${fails} FAILED` : '\nALL DVR UNIT CHECKS PASSED');
process.exit(fails ? 1 : 0);
