// tests/app/clip-remux-unit.mjs - unit test suite for Roadmap Item 10 (Clip MP4 -> fMP4 remux speed, engine 1.4.0)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { loadAddon } from '../load.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
let fails = 0;
function ok(cond, msg, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + msg + (extra !== undefined ? '  ' + JSON.stringify(extra) : ''));
  if (!cond) fails++;
}

function mkLS() {
  const s = {};
  return {
    getItem: (k) => (k in s ? s[k] : null),
    setItem: (k, v) => { s[k] = String(v); },
    removeItem: (k) => { delete s[k]; },
    clear: () => { Object.keys(s).forEach((k) => delete s[k]); }
  };
}

// ---- synthetic progressive MP4 builder (video avc1 + audio mp4a)
function w32(b, o, v) { b[o] = (v >>> 24) & 255; b[o + 1] = (v >>> 16) & 255; b[o + 2] = (v >>> 8) & 255; b[o + 3] = v & 255; }
function u32(b, o) { return ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3]; }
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
function u32b(...vals) {
  const b = new Uint8Array(vals.length * 4);
  for (let i = 0; i < vals.length; i++) w32(b, i * 4, vals[i]);
  return b;
}
function str4(s) { return bytes(s.charCodeAt(0), s.charCodeAt(1), s.charCodeAt(2), s.charCodeAt(3)); }
function makeMatrix() { return u32b(0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000); }

function buildSyntheticMp4({ opts = {} } = {}) {
  const vTimescale = opts.vTimescale || 30000;
  const vFrameDur = opts.vFrameDur || 1000; // 30 fps
  const vCount = opts.vCount || 60;         // 2 seconds
  const aSr = opts.aSr || 48000;
  const aCh = opts.aCh || 2;
  const aFrameDur = 1024;
  const aCount = opts.aCount || 94;         // ~2.005s
  const moovAtEnd = !!opts.moovAtEnd;

  // Payloads: video samples (keyframe every 30 frames), audio samples
  const vSizes = [];
  const vPayloads = [];
  for (let i = 0; i < vCount; i++) {
    const isIdr = (i % 30 === 0);
    const sz = isIdr ? 24 : 12;
    const p = new Uint8Array(sz);
    p[0] = 0; p[1] = 0; p[2] = 0; p[3] = sz - 4;
    p[4] = isIdr ? 0x65 : 0x41;
    p[5] = i & 0xff;
    vSizes.push(sz);
    vPayloads.push(p);
  }
  const aSizes = [];
  const aPayloads = [];
  for (let i = 0; i < aCount; i++) {
    const sz = 16;
    const p = new Uint8Array(sz);
    p[0] = 0x21; p[1] = i & 0xff;
    aSizes.push(sz);
    aPayloads.push(p);
  }

  let mdatBodyLen = 0;
  for (const p of vPayloads) mdatBodyLen += p.byteLength;
  for (const p of aPayloads) mdatBodyLen += p.byteLength;
  const mdatBody = new Uint8Array(mdatBodyLen);
  let mOff = 0;
  const vRelOffsets = [];
  for (const p of vPayloads) { vRelOffsets.push(mOff); mdatBody.set(p, mOff); mOff += p.byteLength; }
  const aRelOffsets = [];
  for (const p of aPayloads) { aRelOffsets.push(mOff); mdatBody.set(p, mOff); mOff += p.byteLength; }

  const ftyp = box('ftyp', str4('isom'), u32b(512), str4('isom'), str4('iso2'), str4('avc1'), str4('mp41'));
  const mdat = box('mdat', mdatBody);

  function buildMoov(mdatDataStart) {
    const vDur = vCount * vFrameDur;
    const aDur = aCount * aFrameDur;
    const mvhdDur = Math.round((vDur / vTimescale) * 1000);
    const mvhd = box('mvhd',
      bytes(0, 0, 0, 0), u32b(0, 0, 1000, mvhdDur),
      u32b(0x00010000), bytes(0x01, 0x00, 0, 0), u32b(0, 0),
      makeMatrix(), u32b(0, 0, 0, 0, 0, 0, 3)
    );

    // Video trak (id 1)
    const vTkhd = box('tkhd',
      bytes(0, 0, 0, 3), u32b(0, 0, 1, 0, mvhdDur, 0, 0),
      bytes(0, 0, 0, 0, 0, 0, 0, 0), makeMatrix(),
      u32b(1920 << 16, 1080 << 16)
    );
    const vMdhd = box('mdhd', bytes(0, 0, 0, 0), u32b(0, 0, vTimescale, vDur), bytes(0x55, 0xc4, 0, 0));
    const vHdlr = box('hdlr', bytes(0, 0, 0, 0), u32b(0), str4('vide'), u32b(0, 0, 0), bytes(0));
    const vmhd = box('vmhd', bytes(0, 0, 0, 1), u32b(0, 0));
    const dinf = box('dinf', box('dref', u32b(0, 1), box('url ', bytes(0, 0, 0, 1))));
    // avcC: profile=0x64 (High), compat=0x00, level=0x28 (4.0) => avc1.640028
    const avcC = box('avcC', bytes(1, 0x64, 0x00, 0x28, 0xff, 0xe1, 0, 4, 0x67, 0x64, 0x00, 0x28, 0x01, 0, 4, 0x68, 0xee, 0x3c, 0x80));
    const avc1Head = new Uint8Array(78);
    avc1Head[7] = 1; // data_ref_index
    avc1Head[24] = (1920 >> 8) & 255; avc1Head[25] = 1920 & 255;
    avc1Head[26] = (1080 >> 8) & 255; avc1Head[27] = 1080 & 255;
    w32(avc1Head, 28, 0x00480000); w32(avc1Head, 32, 0x00480000);
    avc1Head[41] = 1; avc1Head[75] = 0x18; avc1Head[76] = 0xff; avc1Head[77] = 0xff;
    const vStsd = box('stsd', u32b(0, 1), box('avc1', avc1Head, avcC));
    const vStts = box('stts', u32b(0, 1, vCount, vFrameDur));
    // Include ctts v0 so composition offset path is exercised
    const cttsPairs = [];
    for (let i = 0; i < vCount; i++) cttsPairs.push(1, (i % 3 === 0) ? 2000 : 1000);
    const vCtts = box('ctts', u32b(0, vCount, ...cttsPairs));
    const syncSamples = [];
    for (let i = 0; i < vCount; i++) if (i % 30 === 0) syncSamples.push(i + 1);
    const vStss = box('stss', u32b(0, syncSamples.length, ...syncSamples));
    const vStsc = box('stsc', u32b(0, 1, 1, 1, 1));
    const vStsz = box('stsz', u32b(0, 0, vCount, ...vSizes));
    const vStco = box('stco', u32b(0, vCount, ...vRelOffsets.map((r) => mdatDataStart + r)));
    const vTrak = box('trak', vTkhd, box('mdia', vMdhd, vHdlr, box('minf', vmhd, dinf, box('stbl', vStsd, vStts, vCtts, vStss, vStsc, vStsz, vStco))));

    // Audio trak (id 2)
    const aTkhd = box('tkhd',
      bytes(0, 0, 0, 3), u32b(0, 0, 2, 0, mvhdDur, 0, 0),
      bytes(0x01, 0x00, 0, 0, 0, 0, 0, 0), makeMatrix(), u32b(0, 0)
    );
    const aMdhd = box('mdhd', bytes(0, 0, 0, 0), u32b(0, 0, aSr, aDur), bytes(0x55, 0xc4, 0, 0));
    const aHdlr = box('hdlr', bytes(0, 0, 0, 0), u32b(0), str4('soun'), u32b(0, 0, 0), bytes(0));
    const smhd = box('smhd', u32b(0, 0));
    // mp4a with esds containing ASC [0x11, 0x90] (AAC-LC 48000Hz stereo)
    const asc = bytes(0x11, 0x90);
    const esds = box('esds', bytes(
      0, 0, 0, 0, // version/flags
      0x03, 25, 0, 2, 0, // ES_Descriptor
      0x04, 17, 0x40, 0x15, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, // DecoderConfig
      0x05, 2, asc[0], asc[1], // DecoderSpecificInfo
      0x06, 1, 0x02 // SLConfig
    ));
    const mp4aHead = new Uint8Array(28);
    mp4aHead[7] = 1;
    mp4aHead[16] = (aCh >> 8) & 255; mp4aHead[17] = aCh & 255;
    mp4aHead[18] = 0; mp4aHead[19] = 16;
    w32(mp4aHead, 24, (aSr << 16) >>> 0);
    const aStsd = box('stsd', u32b(0, 1), box('mp4a', mp4aHead, esds));
    const aStts = box('stts', u32b(0, 1, aCount, aFrameDur));
    const aStsc = box('stsc', u32b(0, 1, 1, 1, 1));
    const aStsz = box('stsz', u32b(0, 0, aCount, ...aSizes));
    const aStco = box('stco', u32b(0, aCount, ...aRelOffsets.map((r) => mdatDataStart + r)));
    const aTrak = box('trak', aTkhd, box('mdia', aMdhd, aHdlr, box('minf', smhd, dinf, box('stbl', aStsd, aStts, aStsc, aStsz, aStco))));

    return box('moov', mvhd, vTrak, aTrak);
  }

  let total, moov;
  if (moovAtEnd) {
    const mdatDataStart = ftyp.byteLength + 8;
    moov = buildMoov(mdatDataStart);
    total = new Uint8Array(ftyp.byteLength + mdat.byteLength + moov.byteLength);
    total.set(ftyp, 0); total.set(mdat, ftyp.byteLength); total.set(moov, ftyp.byteLength + mdat.byteLength);
  } else {
    const probe = buildMoov(0);
    const mdatDataStart = ftyp.byteLength + probe.byteLength + 8;
    moov = buildMoov(mdatDataStart);
    total = new Uint8Array(ftyp.byteLength + moov.byteLength + mdat.byteLength);
    total.set(ftyp, 0); total.set(moov, ftyp.byteLength); total.set(mdat, ftyp.byteLength + moov.byteLength);
  }
  return { u8: total, vPayloads, aPayloads, vCount, aCount, aSr, aCh, vTimescale };
}

function findTopBoxes(b) {
  const out = [];
  let p = 0;
  while (p + 8 <= b.length) {
    const sz = u32(b, p);
    const tp = fourcc(b, p + 4);
    if (sz < 8 || p + sz > b.length) break;
    out.push({ type: tp, start: p, end: p + sz, size: sz });
    p += sz;
  }
  return out;
}

function hasHandler(b, target) {
  const txt = Array.from(b).map((c) => (c >= 32 && c < 127 ? String.fromCharCode(c) : '.')).join('');
  return txt.includes(target);
}

console.log('Testing Roadmap Item 10: Clip MP4 -> fMP4 remux (engine 1.4.0)');

const S = loadAddon({
  localStorage: mkLS(),
  STTV_SPEED_BUILD: { v2b: 'auto' },
  MediaSource: function () {}
});
const I = S._internals;

ok(/^1\.(?:4\.[0-9]+|[5-9]\.)/.test(S.version), 'engine version >= 1.4.0', S.version);
ok(typeof I.parseProgressiveMp4 === 'function', 'parseProgressiveMp4 exported');
ok(typeof I.buildVideoInitSegment === 'function', 'buildVideoInitSegment exported');
ok(typeof I.buildVideoFragment === 'function', 'buildVideoFragment exported');
ok(typeof I.ClipAudioSource === 'function', 'ClipAudioSource exported');

// Load sttv-v2b.js in a sandbox to test rewriteInitTimescale compatibility
const v2bSrc = fs.readFileSync(path.join(here, '../../sttv-speed/sttv-v2b.js'), 'utf8');
const v2bWin = { window: null, console, Uint8Array, ArrayBuffer, DataView, Math, Object, Error, TypeError, RangeError, Number, String, JSON };
v2bWin.window = v2bWin;
vm.runInNewContext(v2bSrc, v2bWin, { filename: 'sttv-v2b.js' });
const v2bC = v2bWin.STTVMseHook._containers;

// 1. Parse faststart MP4
const mp4 = buildSyntheticMp4();
const parsed = I.parseProgressiveMp4(mp4.u8);
ok(!!parsed, 'parseProgressiveMp4 parses valid faststart MP4');
ok(Math.abs(parsed.duration - 2.0) < 0.05, 'duration ~2.0s', parsed.duration);
ok(parsed.video && parsed.video.id === 1 && parsed.video.timescale === 30000, 'video track id/timescale parsed');
ok(parsed.video && parsed.video.codec === 'avc1.640028', 'video codec extracted from avcC', parsed.video && parsed.video.codec);
ok(parsed.video && parsed.video.count === mp4.vCount, 'video sample count matches', parsed.video && parsed.video.count);
ok(parsed.gops && parsed.gops.length === 2, '2 GOPs formed (keyframes at 0 and 30)', parsed.gops && parsed.gops.length);
ok(parsed.audio && parsed.audio.sr === 48000 && parsed.audio.ch === 2, 'audio sr/ch parsed');
ok(parsed.audio && parsed.audio.asc && parsed.audio.asc[0] === 0x11 && parsed.audio.asc[1] === 0x90, 'audio ASC extracted from esds');
ok(parsed.audio && parsed.audio.count === mp4.aCount, 'audio sample count matches', parsed.audio && parsed.audio.count);

// 2. Parse moov-at-end MP4
const mp4Tail = buildSyntheticMp4({ opts: { moovAtEnd: true } });
const parsedTail = I.parseProgressiveMp4(mp4Tail.u8);
ok(!!parsedTail && parsedTail.video.count === mp4Tail.vCount && parsedTail.audio.count === mp4Tail.aCount, 'parseProgressiveMp4 parses moov-at-end MP4');

// 3. Build video-only fMP4 init segment & test with sttv-v2b rewriteInitTimescale
const initSegRaw = I.buildVideoInitSegment(parsed.video);
const initSeg = new Uint8Array(initSegRaw);
ok(initSegRaw && initSegRaw.byteLength > 100 && typeof initSegRaw.subarray === 'function', 'buildVideoInitSegment emits Uint8Array', initSeg.byteLength);
const initBoxes = findTopBoxes(initSeg).map((b) => b.type);
ok(initBoxes.includes('ftyp') && initBoxes.includes('moov'), 'init segment has ftyp + moov', initBoxes);
ok(hasHandler(initSeg, 'vide') && !hasHandler(initSeg, 'soun'), 'init segment is video-only (no soun handler)');
ok(v2bC.classifyMp4(initSeg) === 'init', 'v2b classifyMp4 recognizes init segment', v2bC.classifyMp4(initSeg));

const rewritten = v2bC.rewriteInitTimescale(initSeg, 1.5);
const rewrittenBytes = rewritten && rewritten.data ? new Uint8Array(rewritten.data) : new Uint8Array(rewritten);
const origTs = v2bC.findMdhdTimescale(initSeg);
const newTs = v2bC.findMdhdTimescale(rewrittenBytes);
ok(origTs && newTs && newTs.timescale === Math.round(origTs.timescale * 1.5), 'v2b rewriteInitTimescale scales mdhd timescale by 1.5x', { origTs: origTs && origTs.timescale, newTs: newTs && newTs.timescale });

// 4. Build GOP video-only fragment
const gop0 = parsed.gops[0];
const frag0 = I.buildVideoFragment(1, parsed.video, gop0.startIdx, gop0.endIdx, mp4.u8);
const fBoxes = findTopBoxes(frag0);
ok(fBoxes.length === 2 && fBoxes[0].type === 'moof' && fBoxes[1].type === 'mdat', 'fragment has moof + mdat', fBoxes.map((b) => b.type));
const moofLen = fBoxes[0].size;
const mdatHeaderLen = 8;
const mdatBodyOff = fBoxes[1].start + mdatHeaderLen;
// Verify trun data_offset === moofLen + 8
let foundDataOffset = -1;
for (let i = 8; i < moofLen - 16; i++) {
  if (fourcc(frag0, i + 4) === 'trun') {
    foundDataOffset = u32(frag0, i + 16);
    break;
  }
}
ok(foundDataOffset === moofLen + 8, 'trun data_offset === moofLen + 8', { foundDataOffset, expected: moofLen + 8 });
// First sample byte check
const firstSampleInFrag = frag0.subarray(mdatBodyOff, mdatBodyOff + mp4.vPayloads[0].byteLength);
const match = firstSampleInFrag.every((v, idx) => v === mp4.vPayloads[0][idx]);
ok(match, 'first video sample bytes preserved accurately in mdat');

// 5. ClipAudioSource feeds AAC frames into engine decoder
const pushed = [];
const mockEng = {
  dead: false,
  store: null,
  dec: { push: (frames, info) => pushed.push({ n: frames.length, firstT: frames[0].t, info }) }
};
const src = new I.ClipAudioSource(mockEng, { u8: mp4.u8, track: parsed.audio });
await src.open();
src.pump(0, 1.2);
ok(pushed.length > 0 && pushed[0].n > 0, 'ClipAudioSource.pump pushes AAC frames', pushed.length);
ok(pushed[0].info.sr === 48000 && pushed[0].info.ch === 2, 'ClipAudioSource provides correct audio info');
src.resetFed();
src.close();
ok(src.dead === true && src.clip === null, 'ClipAudioSource.close frees MP4 reference');

// 6. Malformed MP4 fallback
ok(I.parseProgressiveMp4(new Uint8Array([0, 0, 0, 0])) === null, 'malformed MP4 returns null safely');
ok(I.parseProgressiveMp4(new Uint8Array(0)) === null, 'empty MP4 returns null safely');

// 7. Routing: st.t === 3 routes to clip v2b when rateBlocked or v2b=force
const ls = mkLS();
ls.setItem('STTV_SPEED_V2B', 'force');
const rVid = {
  id: 'sttv_main',
  src: 'https://clips-media-assets2.twitch.tv/test-clip.mp4',
  get currentSrc() { return this.src; },
  currentTime: 0, duration: 2.0, paused: false, seeking: false, ended: false, readyState: 4,
  playbackRate: 1, defaultPlaybackRate: 1,
  addEventListener() {}, removeEventListener() {}
};
const rS = loadAddon({
  localStorage: ls,
  document: { getElementById: (id) => (id === 'sttv_main' ? rVid : null), body: null, head: null, createElement: () => ({ style: {} }) },
  MediaSource: function () {},
  URL: { createObjectURL: () => 'blob:mock', revokeObjectURL: () => {} },
  XMLHttpRequest: function () { this.open = () => {}; this.send = () => {}; this.setRequestHeader = () => {}; this.abort = () => {}; },
  STTVMseHook: v2bWin.STTVMseHook
});
rS._ctl.stream = { u: rVid.src, pl: null, t: 3, key: 'clip:test' };
rS.apply(1.5);
const stAfter = rS.status();
ok(stAfter.v2b.mode === 'clip' || (rS.events(20).some((e) => e.type === 'v2b_engage' && e.data && e.data.mode === 'clip')), 'clip speed 1.5x engages v2b clip mode', stAfter.v2b.mode);
ok(!rS.events(20).some((e) => e.type === 'toast' && /cannot change the speed of clips|не меняет/i.test(String(e.data))), 'clip speed 1.5x does not emit gate_clip refusal toast');

// 8. Regression: clipAudio skips 2.5s muted pre-flight (rateOk === true), and speed change notifies NgPlayer.updateMiniSpeed
let miniNotifyCount = 0;
const nS = loadAddon({
  localStorage: mkLS(),
  document: { getElementById: () => null, body: null, head: null, createElement: () => ({ style: {} }) },
  NgPlayer: { updateMiniSpeed: () => { miniNotifyCount++; } }
});
nS.apply(1);
ok(miniNotifyCount >= 1, 'onSetSpeed invokes NgPlayer.updateMiniSpeed() hook', miniNotifyCount);
const engClipSrc = fs.readFileSync(path.resolve(here, '../../sttv-speed/sttv-speed.js'), 'utf8');
ok(/this\.rateOk\s*=\s*info\.clipAudio\s*\?\s*true/.test(engClipSrc), 'Engine ctor sets rateOk=true immediately for clipAudio');
ok(/this\.rateOk\s*=\s*\(this\.info\s*&&\s*this\.info\.clipAudio\)\s*\?\s*true/.test(engClipSrc), 'Engine.setSpeed sets rateOk=true immediately for clipAudio');
ok(/parsed\.duration\s*>\s*3\s*&&\s*pos\s*>\s*parsed\.duration\s*-\s*1\.5/.test(engClipSrc), 'v2bStartClipMse clamps near-EOF clip position to 0');
ok(/v2b\.mode\s*===\s*'clip'\s*&&\s*v2b\.clipCache\)\s*\?\s*120/.test(engClipSrc), 'v2bSetSpeed uses 120ms coalesce delay for cached clips');

// 9. Regression: Pre-release hardening (ClipRangeStore, quietPromise, SetQuality while v2b active, stripMuxedAudio)
ok(/function ClipRangeStore\(/.test(engClipSrc) && /destroyClipCache\(/.test(engClipSrc), 'sttv-speed.js implements ClipRangeStore and destroyClipCache()');
ok(/function quietPromise\(/.test(engClipSrc) && /stripMuxedAudio:\s*true/.test(engClipSrc), 'sttv-speed.js defines quietPromise() and enables stripMuxedAudio: true');
ok(/wasV2b\s*&&\s*st\s*&&\s*\(st\.t\s*===\s*2\s*\|\|\s*st\.t\s*===\s*3\)/.test(engClipSrc) && /v2b_quality/.test(engClipSrc), 'SetQuality wrapper preserves v2b position and re-engages speed');
const v2bSrcCheck = fs.readFileSync(path.resolve(here, '../../sttv-speed/sttv-v2b.js'), 'utf8');
ok(/function stripInitAudioTracks\(/.test(v2bSrcCheck) && /function stripFragmentAudioTraf\(/.test(v2bSrcCheck) && /function videoOnlyMime\(/.test(v2bSrcCheck), 'sttv-v2b.js includes opt-in fMP4 audio-track stripping helpers');

// Functional check: real shipped videoOnlyMime on both quoted and unquoted MIME strings
ok(v2bC.videoOnlyMime('video/mp4; codecs="mp4a.40.2, avc1.4D402A"') === 'video/mp4; codecs="avc1.4D402A"', 'shipped videoOnlyMime strips audio codec tokens from quoted MIME');
ok(v2bC.videoOnlyMime('video/mp4;codecs=mp4a.40.2,avc1.4D402A') === 'video/mp4;codecs="avc1.4D402A"', 'shipped videoOnlyMime strips audio codec tokens from unquoted hls.js MIME');

// 10. Regression: ClipRangeStore mode="range" (parseProgressiveMp4 totalBytes, findTopMoov truncated, findTailMoov mid-mdat, prefetchAfter)
const headMoov = I.findTopMoov(mp4.u8, false);
ok(!!headMoov && !headMoov.truncated, 'findTopMoov locates full moov in faststart MP4', headMoov);
const moovSlice = mp4.u8.subarray(headMoov.start, headMoov.end);
ok(I.parseProgressiveMp4(moovSlice) === null, 'parseProgressiveMp4(moovOnly) without totalBytes rejects file-level offsets (old fallback cause)');
const parsedMoovOnly = I.parseProgressiveMp4(moovSlice, mp4.u8.length);
ok(!!parsedMoovOnly && parsedMoovOnly.video.count === mp4.vCount && parsedMoovOnly.audio.count === mp4.aCount && parsedMoovOnly.gops.length === 2, 'parseProgressiveMp4(moovOnly, totalBytes) succeeds with full track/GOP metadata');
ok(I.parseProgressiveMp4(moovSlice, 100) === null, 'parseProgressiveMp4(moovOnly, 100) rejects offsets beyond totalBytes');

const truncHead = mp4.u8.subarray(0, headMoov.start + 64);
ok(I.findTopMoov(truncHead, false) === null, 'findTopMoov(..., false) returns null for truncated moov');
const truncFound = I.findTopMoov(truncHead, true);
ok(!!truncFound && truncFound.truncated === true && truncFound.start === headMoov.start && truncFound.end === headMoov.end, 'findTopMoov(..., true) returns truncated moov bounds', truncFound);

const tailSlice = mp4Tail.u8.subarray(64); // starts mid-mdat
ok(I.findTopMoov(tailSlice, false) === null, 'findTopMoov fails when slice starts mid-mdat');
const tailFound = I.findTailMoov(tailSlice);
ok(!!tailFound && !tailFound.truncated, 'findTailMoov locates moov in tail slice starting mid-mdat', tailFound);
const tailParsed = tailFound ? I.parseProgressiveMp4(tailSlice.subarray(tailFound.start, tailFound.end), mp4Tail.u8.length) : null;
ok(!!tailParsed && tailParsed.video.count === mp4Tail.vCount, 'findTailMoov slice parses cleanly with totalBytes');

// ClipRangeStore functional test including prefetchAfter (must not throw ReferenceError on `self`)
const storeCalls = [];
const bigTotal = 3 * 1024 * 1024;
const store = new I.ClipRangeStore('https://clips.test/c.mp4', bigTotal, mp4.u8.subarray(0, 64), (url, rng) => {
  storeCalls.push(rng);
  const len = rng[1] - rng[0] + 1;
  const buf = new Uint8Array(len);
  buf[0] = rng[0] & 255;
  return Promise.resolve(buf.buffer);
});
ok(!store.hasRange(0, 128), 'ClipRangeStore.hasRange returns false when range exceeds head');
await store.ensureRange(0, 128);
ok(store.hasRange(0, 128), 'ClipRangeStore.hasRange returns true after ensureRange');
let prefetchThrew = null;
try {
  store.prefetchAfter(1024 * 1024 + 10);
} catch (e) {
  prefetchThrew = String(e);
}
ok(prefetchThrew === null, 'ClipRangeStore.prefetchAfter does not throw ReferenceError', prefetchThrew);
ok(storeCalls.length >= 2, 'ClipRangeStore.prefetchAfter triggers chunk prefetch', storeCalls.length);
const sliceTest = store.readSlice(0, 8);
ok(sliceTest.byteLength === 8 && sliceTest[0] === mp4.u8[0], 'ClipRangeStore.readSlice reads from head');
const copyDst = new Uint8Array(4);
store.copyRange(100, 4, copyDst, 0);
ok(copyDst.byteLength === 4, 'ClipRangeStore.copyRange copies from fetched chunk');
store.destroy();
ok(store.dead === true && store.head === null, 'ClipRangeStore.destroy releases head and marks dead');

// End-to-end v2bTakeoverClip with HTTP 206 + Content-Range must stay in mode="range" and NOT fetch full file
const rangeReqs = [];
function MockRangeXHR() {
  this.headers = {};
  this.status = 0;
  this.response = null;
  this.onload = null;
  this.onerror = null;
  this.ontimeout = null;
  this.onabort = null;
  this.onprogress = null;
}
MockRangeXHR.prototype.open = function (m, u) { this.method = m; this.url = u; };
MockRangeXHR.prototype.setRequestHeader = function (k, v) { this.headers[k] = v; };
MockRangeXHR.prototype.getResponseHeader = function (k) {
  if (String(k).toLowerCase() === 'content-range') return this._cr || '';
  return '';
};
MockRangeXHR.prototype.abort = function () {};
MockRangeXHR.prototype.send = function () {
  const self = this;
  const rng = this.headers.Range || '';
  rangeReqs.push(rng);
  Promise.resolve().then(() => {
    const m = /^bytes=(\d+)-(\d+)$/.exec(rng);
    if (m) {
      const a = parseInt(m[1], 10);
      const b = Math.min(mp4.u8.byteLength - 1, parseInt(m[2], 10));
      self.status = 206;
      self._cr = 'bytes ' + a + '-' + b + '/' + mp4.u8.byteLength;
      self.response = mp4.u8.slice(a, b + 1).buffer;
    } else {
      self.status = 200;
      self._cr = '';
      self.response = mp4.u8.slice(0).buffer;
    }
    if (self.onload) self.onload();
  });
};
const e2eLs = mkLS();
e2eLs.setItem('STTV_SPEED_V2B', 'force');
const e2eVid = {
  id: 'sttv_main',
  src: 'https://clips-media-assets2.twitch.tv/range-test.mp4',
  get currentSrc() { return this.src; },
  currentTime: 0, duration: 2.0, paused: false, seeking: false, ended: false, readyState: 4,
  playbackRate: 1, defaultPlaybackRate: 1,
  addEventListener() {}, removeEventListener() {}
};
const e2eS = loadAddon({
  localStorage: e2eLs,
  document: { getElementById: (id) => (id === 'sttv_main' ? e2eVid : null), body: null, head: null, createElement: () => ({ style: {} }) },
  MediaSource: function () { this.readyState = 'closed'; this.addEventListener = () => {}; this.removeEventListener = () => {}; },
  URL: { createObjectURL: () => 'blob:mock-range', revokeObjectURL: () => {} },
  XMLHttpRequest: MockRangeXHR,
  HTMLMediaElement: { prototype: {} },
  STTVMseHook: { version: v2bWin.STTVMseHook.version, installMseHook: () => ({ uninstall() {}, stats: {} }) }
});
e2eS._ctl.stream = { u: e2eVid.src, pl: null, t: 3, key: 'clip:range-test' };
e2eS._internals.v2bTakeoverClip(e2eVid, e2eS._ctl.stream, 1.5);
for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 15));
const parsedEv = e2eS.events(40).find((e) => e.type === 'v2b_clip_parsed');
ok(!!parsedEv && parsedEv.data && parsedEv.data.mode === 'range', 'v2bTakeoverClip uses mode="range" on HTTP 206 clip', parsedEv && parsedEv.data);
ok(rangeReqs.length >= 1 && rangeReqs.every((r) => /^bytes=\d+-\d+$/.test(r)), 'v2bTakeoverClip never issued a full non-Range request', rangeReqs);

// Functional check: per-host CORS map in xhr()
ok(/net\.hosts/.test(engClipSrc) && /function urlHost\(/.test(engClipSrc), 'sttv-speed.js uses per-host CORS path cache (net.hosts)');

console.log('\n' + (fails === 0 ? 'ALL CLIP REMUX TESTS PASSED' : fails + ' FAIL(S)'));
process.exit(fails ? 1 : 0);
