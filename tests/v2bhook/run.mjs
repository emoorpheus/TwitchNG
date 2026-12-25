// v1.3.2 regression: MediaSource.duration set BEFORE the first addSourceBuffer() (hls.js does it on 'sourceopen' and on
// LEVEL_UPDATED) must read back as content time through the element shim (TV report on 1.3.1: UI duration = S x VOD).
// Usage: node tests/v2bhook/run.mjs [path/to/sttv-v2b.js]   (default: sttv-speed/sttv-v2b.js of this kit)
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HOOK = process.argv[2] || path.join(KIT, 'sttv-speed/sttv-v2b.js');
const exe = process.env.CHROMIUM || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.route('https://hook.test/**', r => r.request().url().endsWith('/hook.js')
  ? r.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(HOOK) })
  : r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><video id="v"></video><script src="/hook.js"></script>' }));
await page.goto('https://hook.test/');
const res = await page.evaluate(async () => {
  const P = HTMLMediaElement.prototype, nd = Object.getOwnPropertyDescriptor(P, 'duration'), MSd = Object.getOwnPropertyDescriptor(MediaSource.prototype, 'duration');
  let speed = 1;
  const hook = STTVMseHook.installMseHook(window, { getSpeed: () => speed, onError: e => out.errors.push(String(e && e.message || e)),
    createAudioSink: () => ({ configure() {}, push() {}, discard() {}, reset() {}, destroy() {} }), onRateRequest() {}, onNativeAudio() {} });
  const out = { version: STTVMseHook.version, errors: [], cases: [] };
  const VID = ['video/mp4; codecs="avc1.4d401f"', 'video/webm; codecs="vp8"', 'video/webm; codecs="vp9"'].find((t) => MediaSource.isTypeSupported(t));
  const AUD = ['audio/mp4; codecs="mp4a.40.2"', 'audio/webm; codecs="opus"'].find((t) => MediaSource.isTypeSupported(t));
  async function run(S, preDur, postDur, order) {
    speed = S;
    const v = document.createElement('video'); document.body.appendChild(v);
    const ms = new MediaSource();
    v.src = URL.createObjectURL(ms);
    await new Promise(r => ms.addEventListener('sourceopen', r, { once: true }));
    if (preDur) ms.duration = preDur;                    // hls.js: _onMediaSourceOpen / onLevelUpdated without SourceBuffers
    const r = { S, preDur, postDur, order };
    for (const m of order) ms.addSourceBuffer(m === 'v' ? VID : AUD);
    r.afterSb = { el: v.duration, native: nd.get.call(v), ms: ms.duration, msNative: MSd.get.call(ms) };
    if (postDur) {                                       // hls.js later: only grows the duration (levelDuration > ms/media)
      const msD = Number.isFinite(ms.duration) ? ms.duration : 0, mD = v.duration;   // hls.js updateMediaElementDuration()
      const grow = (postDur > msD && postDur > mD) || !Number.isFinite(mD);
      if (grow) ms.duration = postDur;
      r.grow = grow;
      r.afterPost = { el: v.duration, native: nd.get.call(v), ms: ms.duration };
    }
    try { const sk = v.seekable; r.seekEnd = sk.length ? sk.end(sk.length - 1) : null; } catch (e) { r.seekEnd = 'err ' + e.message; }
    r.hookStats = hook.stats ? JSON.parse(JSON.stringify(hook.stats)) : null;
    v.removeAttribute('src'); v.load(); v.remove();
    out.cases.push(r);
  }
  await run(2, 3600, 0, ['a', 'v']);          // hls.js order (audio first), the TV case at 2x
  await run(1.5, 53591.201, 0, ['v', 'a']);   // e2e VOD length at 1.5x, video first
  await run(1.25, 0, 7200, ['v', 'a']);       // duration set only after the SourceBuffers (patched setter path)
  await run(2, 3600, 3700, ['a', 'v']);       // pre-set, then the playlist grows (EVENT playlist reload)
  await run(0.25, 53591.201, 0, ['a', 'v']); // 1.3.3: 0.25x (slow motion: native duration = 4 x content)
  await run(1, 3600, 0, ['a', 'v']);          // 1x: hook not engaged, value untouched
  hook.uninstall();
  return out;
});
// 1.3.8 leak (found by tests/app/leak.mjs: +2 closed MediaSource per v2b cycle): the hook's url -> MediaSource map pinned
// every MediaSource while the hook is installed (all page long). hls.js-like lifecycle x12 (createObjectURL -> src ->
// sourceopen -> 2 SourceBuffers -> revoke + detach), then GC and count the live MediaSource objects over CDP with the
// hook still installed; a player that never revokes must not grow the map past 8.
const cdp = await page.context().newCDPSession(page);
async function liveMediaSource() {
  await cdp.send('HeapProfiler.enable'); await cdp.send('HeapProfiler.collectGarbage'); await new Promise((r) => setTimeout(r, 300)); await cdp.send('HeapProfiler.collectGarbage');
  const proto = await cdp.send('Runtime.evaluate', { expression: 'MediaSource.prototype', objectGroup: 'leak' });
  const q = await cdp.send('Runtime.queryObjects', { prototypeObjectId: proto.result.objectId, objectGroup: 'leak' });
  const n = (await cdp.send('Runtime.callFunctionOn', { objectId: q.objects.objectId, returnByValue: true, functionDeclaration: 'function () { return this.length; }' })).result.value;
  await cdp.send('Runtime.releaseObjectGroup', { objectGroup: 'leak' });
  return n;
}
const leak = { before: await liveMediaSource() };
leak.afterRevoke = await page.evaluate(async () => {
  const VID = ['video/mp4; codecs="avc1.4d401f"', 'video/webm; codecs="vp8"', 'video/webm; codecs="vp9"'].find((t) => MediaSource.isTypeSupported(t));
  const AUD = ['audio/mp4; codecs="mp4a.40.2"', 'audio/webm; codecs="opus"'].find((t) => MediaSource.isTypeSupported(t));
  const hook = window.__leakHook = STTVMseHook.installMseHook(window, { getSpeed: () => 2, onError() {}, onRateRequest() {}, onNativeAudio() {},
    createAudioSink: () => ({ configure() {}, push() {}, discard() {}, reset() {}, destroy() {} }) });
  for (let i = 0; i < 12; i++) {
    const v = document.createElement('video'); document.body.appendChild(v);
    const ms = new MediaSource(), u = URL.createObjectURL(ms);
    v.src = u;
    await new Promise((r) => ms.addEventListener('sourceopen', r, { once: true }));
    ms.addSourceBuffer(AUD); ms.addSourceBuffer(VID);
    URL.revokeObjectURL(u); v.removeAttribute('src'); v.load(); v.remove();
  }
  return hook.stats.urlMap;
});
leak.liveAfterRevoke = await liveMediaSource();
Object.assign(leak, await page.evaluate(() => {
  const hook = window.__leakHook;
  for (let i = 0; i < 12; i++) URL.createObjectURL(new MediaSource());
  const r = { neverRevoked: hook.stats.urlMap };
  hook.uninstall();
  r.afterUninstall = hook.stats.urlMap;
  return r;
}));
// 1.4.0 regression: hls.js passes unquoted codecs (video/mp4;codecs=mp4a.40.2,avc1.4D402A) for fMP4 VODs.
// videoOnlyMime must strip audio codecs for both unquoted and quoted strings, stripInitAudioTracks must drop
// soun trak + trex, stripFragmentAudioTraf must drop audio traf + sidx and adjust trun.data_offset (only when
// tfhd does not use explicit base_data_offset 0x1), and a real MediaSource must accept the stripped init + frag.
const muxed = await page.evaluate(async () => {
  const C = STTVMseHook._containers;
  function w32(b, o, v) { b[o] = (v >>> 24) & 255; b[o + 1] = (v >>> 16) & 255; b[o + 2] = (v >>> 8) & 255; b[o + 3] = v & 255; }
  function u32(b, o) { return ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3]; }
  function i32(b, o) { return (b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]; }
  function fourcc(b, o) { return String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]); }
  function box(type, ...parts) {
    let len = 8;
    for (const p of parts) len += p.byteLength;
    const out = new Uint8Array(len);
    w32(out, 0, len);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    let off = 8;
    for (const p of parts) { out.set(p, off); off += p.byteLength; }
    return out;
  }
  function bytes(...arr) { return new Uint8Array(arr); }
  function u32b(...vals) { const b = new Uint8Array(vals.length * 4); for (let i = 0; i < vals.length; i++) w32(b, i * 4, vals[i]); return b; }
  function str4(s) { return bytes(s.charCodeAt(0), s.charCodeAt(1), s.charCodeAt(2), s.charCodeAt(3)); }
  function makeMatrix() { return u32b(0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000); }
  function topBoxes(b) {
    const out = []; let p = 0;
    while (p + 8 <= b.length) { const sz = u32(b, p); out.push({ type: fourcc(b, p + 4), start: p, size: sz, end: p + sz }); if (sz < 8 || p + sz > b.length) break; p += sz; }
    return out;
  }
  function findChild(b, s, e, tp) {
    let p = s;
    while (p + 8 <= e) { const sz = u32(b, p); const t = fourcc(b, p + 4); if (sz < 8 || p + sz > e) break; if (t === tp) return { start: p, end: p + sz, size: sz }; p += sz; }
    return null;
  }

  // Minimal valid 16x16 H.264 Baseline avcC (from standard Annex-B SPS/PPS)
  const sps = bytes(0x67, 0x42, 0xc0, 0x0a, 0xf8, 0x41, 0xa2);
  const pps = bytes(0x68, 0xce, 0x38, 0x80);
  const idr = bytes(0x65, 0x88, 0x84, 0x00, 0x20);
  const idrSample = new Uint8Array(4 + idr.length);
  w32(idrSample, 0, idr.length);
  idrSample.set(idr, 4);
  const audSample = bytes(0x21, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06);

  // Build muxed init segment: Track 1 = soun (mp4a), Track 2 = vide (avc1)
  const ftyp = box('ftyp', str4('isom'), u32b(512), str4('isom'), str4('iso5'), str4('iso6'), str4('mp41'));
  const mvhd = box('mvhd', bytes(0, 0, 0, 0), u32b(0, 0, 1000, 0), u32b(0x00010000), bytes(0x01, 0, 0, 0), u32b(0, 0), makeMatrix(), u32b(0, 0, 0, 0, 0, 0, 3));
  const dinf = box('dinf', box('dref', u32b(0, 1), box('url ', bytes(0, 0, 0, 1))));
  const empty8 = new Uint8Array(8), empty12 = new Uint8Array(12);

  // Track 1: audio (soun)
  const aTkhd = box('tkhd', bytes(0, 0, 0, 3), u32b(0, 0, 1, 0, 0, 0, 0), u32b(0, 0), makeMatrix(), u32b(0, 0));
  const aMdhd = box('mdhd', bytes(0, 0, 0, 0), u32b(0, 0, 48000, 0), bytes(0x55, 0xc4, 0, 0));
  const aHdlr = box('hdlr', u32b(0, 0), str4('soun'), u32b(0, 0, 0), bytes(0));
  const smhd = box('smhd', u32b(0, 0));
  const mp4aHead = new Uint8Array(28); mp4aHead[7] = 1; mp4aHead[17] = 2; mp4aHead[19] = 16; w32(mp4aHead, 24, (48000 << 16) >>> 0);
  const esds = box('esds', bytes(0, 0, 0, 0, 0x03, 25, 0, 1, 0, 0x04, 17, 0x40, 0x15, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x05, 2, 0x11, 0x90, 0x06, 1, 0x02));
  const aStbl = box('stbl', box('stsd', u32b(0, 1), box('mp4a', mp4aHead, esds)), box('stts', empty8), box('stsc', empty8), box('stsz', empty12), box('stco', empty8));
  const aTrak = box('trak', aTkhd, box('mdia', aMdhd, aHdlr, box('minf', smhd, dinf, aStbl)));

  // Track 2: video (vide)
  const vTkhd = box('tkhd', bytes(0, 0, 0, 3), u32b(0, 0, 2, 0, 0, 0, 0), u32b(0, 0), makeMatrix(), u32b(16 << 16, 16 << 16));
  const vMdhd = box('mdhd', bytes(0, 0, 0, 0), u32b(0, 0, 30000, 0), bytes(0x55, 0xc4, 0, 0));
  const vHdlr = box('hdlr', u32b(0, 0), str4('vide'), u32b(0, 0, 0), bytes(0));
  const vmhd = box('vmhd', bytes(0, 0, 0, 1), u32b(0, 0));
  const avcC = box('avcC', bytes(1, sps[1], sps[2], sps[3], 0xff, 0xe1, 0, sps.length), sps, bytes(1, 0, pps.length), pps);
  const avc1Head = new Uint8Array(78); avc1Head[7] = 1; avc1Head[25] = 16; avc1Head[27] = 16; w32(avc1Head, 28, 0x00480000); w32(avc1Head, 32, 0x00480000); avc1Head[41] = 1; avc1Head[75] = 0x18; avc1Head[76] = 0xff; avc1Head[77] = 0xff;
  const vStbl = box('stbl', box('stsd', u32b(0, 1), box('avc1', avc1Head, avcC)), box('stts', empty8), box('stsc', empty8), box('stsz', empty12), box('stco', empty8));
  const vTrak = box('trak', vTkhd, box('mdia', vMdhd, vHdlr, box('minf', vmhd, dinf, vStbl)));

  const mvex = box('mvex', box('trex', u32b(0, 1, 1, 0, 0, 0)), box('trex', u32b(0, 2, 1, 0, 0, 0)));
  const moov = box('moov', mvhd, aTrak, vTrak, mvex);
  const initSeg = new Uint8Array(ftyp.length + moov.length);
  initSeg.set(ftyp, 0); initSeg.set(moov, ftyp.length);

  // Build muxed fragment: sidx + emsg + moof (traf tid=1 audio + traf tid=2 video) + mdat (audio + video)
  const sidx = box('sidx', u32b(0, 2, 30000, 0, 0, 1, 0x00000100, 1000, 0x80000000));
  const emsg = box('emsg', u32b(0x01000000, 1000, 0, 0, 0, 0), bytes(0, 0));
  const aTraf = box('traf',
    box('tfhd', u32b(0x020000, 1)),
    box('tfdt', u32b(0x01000000, 0, 0)),
    box('trun', u32b(0x000301, 1, 0, 1024, audSample.length))
  );
  const vTraf = box('traf',
    box('tfhd', u32b(0x020000, 2)),
    box('tfdt', u32b(0x01000000, 0, 0)),
    box('trun', u32b(0x000701, 1, 0, 1000, idrSample.length, 0x02000000))
  );
  const mfhd = box('mfhd', u32b(0, 1));
  const moofRaw = box('moof', mfhd, aTraf, vTraf);
  // Set trun data_offsets: audio right after moof+8, video right after audio payload
  const aDataOff = moofRaw.length + 8;
  const vDataOff = aDataOff + audSample.length;
  const aTrunOff = 8 + mfhd.length + 8 + 16 + 20; // inside moofRaw (tfhd=16, tfdt v1=20)
  const vTrunOff = 8 + mfhd.length + aTraf.length + 8 + 16 + 20;
  w32(moofRaw, aTrunOff + 16, aDataOff);
  w32(moofRaw, vTrunOff + 16, vDataOff);
  const mdat = box('mdat', audSample, idrSample);
  const fragSeg = new Uint8Array(sidx.length + emsg.length + moofRaw.length + mdat.length);
  let fp = 0;
  for (const part of [sidx, emsg, moofRaw, mdat]) { fragSeg.set(part, fp); fp += part.length; }

  // Also test explicit tfhd base_data_offset (0x1) keeps trun.data_offset untouched
  const vTrafAbs = box('traf',
    box('tfhd', u32b(0x000001, 2, 0, 0)),
    box('tfdt', u32b(0x01000000, 0, 0)),
    box('trun', u32b(0x000301, 1, 999, 1000, idrSample.length))
  );
  const fragAbs = box('moof', mfhd, aTraf, vTrafAbs);
  const strippedAbs = C.stripFragmentAudioTraf(fragAbs, 2);
  const moofAbsBox = topBoxes(strippedAbs).find((b) => b.type === 'moof');
  const trafAbsBox = findChild(strippedAbs, moofAbsBox.start + 8, moofAbsBox.end, 'traf');
  const trunAbsBox = findChild(strippedAbs, trafAbsBox.start + 8, trafAbsBox.end, 'trun');
  const absDataOff = i32(strippedAbs, trunAbsBox.start + 16);

  // Direct container checks
  const unquotedIn = 'video/mp4;codecs=mp4a.40.2,avc1.4D402A';
  const quotedIn = 'video/mp4; codecs="mp4a.40.2, avc1.4D402A"';
  const mimeUnquoted = C.videoOnlyMime(unquotedIn);
  const mimeQuoted = C.videoOnlyMime(quotedIn);
  const initRes = C.stripInitAudioTracks(initSeg);
  const initMoov = topBoxes(initRes.data).find((b) => b.type === 'moov');
  const initTraks = [];
  let ip = initMoov.start + 8;
  while (ip + 8 <= initMoov.end) { const sz = u32(initRes.data, ip); const t = fourcc(initRes.data, ip + 4); if (t === 'trak') initTraks.push(ip); ip += sz; }
  const initMvex = findChild(initRes.data, initMoov.start + 8, initMoov.end, 'mvex');
  const initTrexIds = [];
  let mp = initMvex.start + 8;
  while (mp + 8 <= initMvex.end) { const sz = u32(initRes.data, mp); if (fourcc(initRes.data, mp + 4) === 'trex') initTrexIds.push(u32(initRes.data, mp + 12)); mp += sz; }

  const strippedFrag = C.stripFragmentAudioTraf(fragSeg, initRes.videoTrackId);
  const sfTop = topBoxes(strippedFrag);
  const sfMoof = sfTop.find((b) => b.type === 'moof');
  const sfTraf = findChild(strippedFrag, sfMoof.start + 8, sfMoof.end, 'traf');
  const sfTrun = findChild(strippedFrag, sfTraf.start + 8, sfTraf.end, 'trun');
  const sfDataOff = i32(strippedFrag, sfTrun.start + 16);

  // Real Chromium MediaSource test with unquoted MIME string (exact hls.js format).
  // Open-source Linux Chromium (CI) lacks proprietary H.264 MSE support; in that case, intercept
  // addSourceBuffer before installing the hook to verify the rewritten MIME and stripped bytes.
  const h264Ok = MediaSource.isTypeSupported('video/mp4;codecs="avc1.4D402A"');
  const hookErrors = [];
  const sbErrors = [];
  let bufferedLen = 0;
  let capturedMime = null;
  let capturedInitHandlers = [];
  let capturedFragHasSidx = null;
  let capturedFragDataOff = null;
  const origAddSb = MediaSource.prototype.addSourceBuffer;
  if (!h264Ok) {
    MediaSource.prototype.addSourceBuffer = function(mime) {
      capturedMime = mime;
      const fakeSb = {
        timestampOffset: 0,
        appendWindowStart: 0,
        appendWindowEnd: Infinity,
        buffered: { length: 0, start: () => 0, end: () => 0 },
        appendBuffer(data) {
          const u8 = new Uint8Array(data);
          const tops = topBoxes(u8);
          if (tops.some((b) => b.type === 'moov')) {
            const hs = [];
            for (let i = 0; i + 12 <= u8.length; i++) {
              if (u8[i] === 0x68 && u8[i + 1] === 0x64 && u8[i + 2] === 0x6c && u8[i + 3] === 0x72) {
                hs.push(String.fromCharCode(u8[i + 12], u8[i + 13], u8[i + 14], u8[i + 15]));
              }
            }
            capturedInitHandlers = hs;
          } else if (tops.some((b) => b.type === 'moof')) {
            capturedFragHasSidx = tops.some((b) => b.type === 'sidx');
            const mBox = tops.find((b) => b.type === 'moof');
            const tBox = mBox ? findChild(u8, mBox.start + 8, mBox.end, 'traf') : null;
            const rBox = tBox ? findChild(u8, tBox.start + 8, tBox.end, 'trun') : null;
            if (rBox) capturedFragDataOff = i32(u8, rBox.start + 16);
          }
        },
        remove() {},
        addEventListener() {},
        removeEventListener() {}
      };
      return fakeSb;
    };
  }
  const hook = STTVMseHook.installMseHook(window, {
    getSpeed: () => 2,
    stripMuxedAudio: true,
    onError: (e) => hookErrors.push(String(e && e.message || e)),
    createAudioSink: () => ({ configure() {}, push() {}, discard() {}, reset() {}, destroy() {} }),
    onRateRequest() {},
    onNativeAudio() {}
  });
  try {
    if (h264Ok) {
      const v = document.createElement('video');
      document.body.appendChild(v);
      const ms = new MediaSource();
      v.src = URL.createObjectURL(ms);
      await new Promise((r) => ms.addEventListener('sourceopen', r, { once: true }));
      const sb = ms.addSourceBuffer(unquotedIn);
      sb.addEventListener('error', () => sbErrors.push('sb_error'));
      const waitUpdate = () => new Promise((res) => sb.addEventListener('updateend', res, { once: true }));
      const p1 = waitUpdate();
      sb.appendBuffer(initSeg);
      await p1;
      if (!sbErrors.length) {
        const p2 = waitUpdate();
        sb.appendBuffer(fragSeg);
        await p2;
      }
      bufferedLen = sb.buffered.length;
      v.removeAttribute('src'); v.load(); v.remove();
    } else {
      const fakeMs = Object.create(MediaSource.prototype);
      Object.defineProperty(fakeMs, 'duration', { get: () => NaN, set: () => {}, configurable: true });
      Object.defineProperty(fakeMs, 'sourceBuffers', { get: () => ({ length: 0, item: () => undefined }), configurable: true });
      const sb = fakeMs.addSourceBuffer(unquotedIn);
      sb.appendBuffer(initSeg);
      sb.appendBuffer(fragSeg);
    }
  } finally {
    hook.uninstall();
    if (!h264Ok) MediaSource.prototype.addSourceBuffer = origAddSb;
  }

  return {
    h264Ok,
    mimeUnquoted,
    mimeQuoted,
    videoTrackId: initRes.videoTrackId,
    initTrakCount: initTraks.length,
    initTrexIds,
    hasSidxAfterStrip: sfTop.some((b) => b.type === 'sidx'),
    expectedDataOff: vDataOff - aTraf.length,
    sfDataOff,
    absDataOff,
    hookErrors,
    sbErrors,
    bufferedLen,
    capturedMime,
    capturedInitHandlers,
    capturedFragHasSidx,
    capturedFragDataOff
  };
});

await browser.close();
const near = (a, b, eps = 1e-3) => typeof a === 'number' && Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));
let pass = 0, fail = 0;
function ok(c, name, data) { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + name + (data !== undefined ? '  ' + JSON.stringify(data) : '')); }
console.log('hook', res.version, 'from', path.relative(KIT, HOOK) || HOOK);
for (const c of res.cases) {
  const want = c.postDur && (c.grow || !c.preDur) ? c.postDur : c.preDur;
  const last = c.afterPost || c.afterSb;
  ok(near(last.el, want), `S=${c.S} pre=${c.preDur} post=${c.postDur}: video.duration = ${want} (content time)`, last);
  ok(near(last.native, want / c.S), `S=${c.S}: native element duration = ${(want / c.S).toFixed(3)} (element time)`, { native: last.native });
  ok(near(c.seekEnd, want), `S=${c.S}: seekable end = ${want}`, { seekEnd: c.seekEnd });
  if (c.S !== 1 && c.postDur && c.preDur) ok(c.grow === true, `S=${c.S}: a longer playlist still grows the duration (hls.js rule)`, { grow: c.grow });
}
const st = res.cases[res.cases.length - 1].hookStats;
if (st) ok(st.sessions === 5 && st.durationRebased === 4 && st.rebaseErrors === 0, 'hook stats: 5 sessions, 4 rebased, 0 errors', st);
ok(res.errors.length === 0, 'no hook errors', res.errors);
ok(leak.afterRevoke === 0 && leak.neverRevoked <= 8 && leak.afterUninstall === 0, '1.3.8: url map empties on revokeObjectURL, capped at 8 without revoke, cleared on uninstall', leak);
ok(leak.liveAfterRevoke - leak.before <= 1, '1.3.8: 12 revoked + detached MediaSource objects are garbage-collected while the hook is installed', leak);
ok(muxed.mimeUnquoted === 'video/mp4;codecs="avc1.4D402A"', '1.4.0: videoOnlyMime strips audio from unquoted hls.js MIME', muxed.mimeUnquoted);
ok(muxed.mimeQuoted === 'video/mp4; codecs="avc1.4D402A"', '1.4.0: videoOnlyMime strips audio from quoted MIME', muxed.mimeQuoted);
ok(muxed.videoTrackId === 2 && muxed.initTrakCount === 1 && muxed.initTrexIds.length === 1 && muxed.initTrexIds[0] === 2, '1.4.0: stripInitAudioTracks drops soun trak & trex tid=1, keeps vide tid=2', { videoTrackId: muxed.videoTrackId, initTrakCount: muxed.initTrakCount, initTrexIds: muxed.initTrexIds });
ok(!muxed.hasSidxAfterStrip && muxed.sfDataOff === muxed.expectedDataOff, '1.4.0: stripFragmentAudioTraf drops sidx and adjusts trun.data_offset by dropped traf size', { hasSidx: muxed.hasSidxAfterStrip, sfDataOff: muxed.sfDataOff, expectedDataOff: muxed.expectedDataOff });
ok(muxed.absDataOff === 999, '1.4.0: stripFragmentAudioTraf leaves trun.data_offset untouched when tfhd has explicit base_data_offset (0x1)', muxed.absDataOff);
ok(
  muxed.h264Ok
    ? (muxed.hookErrors.length === 0 && muxed.sbErrors.length === 0 && muxed.bufferedLen > 0)
    : (muxed.hookErrors.length === 0 && muxed.capturedMime === 'video/mp4;codecs="avc1.4D402A"' && muxed.capturedInitHandlers.length === 1 && muxed.capturedInitHandlers[0] === 'vide' && muxed.capturedFragHasSidx === false && muxed.capturedFragDataOff === muxed.expectedDataOff),
  muxed.h264Ok
    ? '1.4.0: real Chromium MediaSource accepts stripped muxed fMP4 init + fragment with unquoted hls.js MIME'
    : '1.4.0: MSE hook rewrites unquoted hls.js MIME and strips init + fragment bytes (H.264 unavailable in this Chromium)',
  muxed.h264Ok
    ? { hookErrors: muxed.hookErrors, sbErrors: muxed.sbErrors, bufferedLen: muxed.bufferedLen }
    : { hookErrors: muxed.hookErrors, capturedMime: muxed.capturedMime, capturedInitHandlers: muxed.capturedInitHandlers, capturedFragHasSidx: muxed.capturedFragHasSidx, capturedFragDataOff: muxed.capturedFragDataOff, expectedDataOff: muxed.expectedDataOff }
);
console.log(fail ? `${fail} FAILED, ${pass} passed` : `ALL ${pass} V2B HOOK TIMELINE CHECKS PASS`);
process.exit(fail ? 1 : 0);
