/* ============================================================
   録音トラック：マイクで録った声・楽器の音や、音声ファイルを、曲といっしょに鳴らす
   ・曲データ（song.audio）には、どの小節から鳴らすか・切りとり・フェード・音量などだけを入れる
   ・音そのものは、この機械の中（IndexedDB）にしまう（曲データが大きくならないように）
   ・曲ファイル（.soranote.json）に書き出すときは、音もいっしょに入れる
   ・録音の切りとり・分けるは、もとの音をけずらない（いつでももどせる）
   ============================================================ */
const AudioStore = (() => {
  let dbP = null;
  const open = () => dbP || (dbP = new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('この機械では録音をしまえません'));
    const r = indexedDB.open('otsumiki-audio', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('clips');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction('clips', mode); const st = t.objectStore('clips'); const q = fn(st); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
  return {
    put: (k, v) => tx('readwrite', (st) => st.put(v, k)),
    get: (k) => tx('readonly', (st) => st.get(k)),
  };
})();
// 読みこんだ音（AudioBuffer）と、波の形
const audioBufs = new Map();
const audioPeaks = new Map();
const audioLoading = new Map();
const newAudioKey = () => 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
// しまってある形（16ビット・1〜2チャンネルをまぜて交互にならべたもの）から、鳴らせる音にする
function bufFromPcm(pcm, sr, nch) {
  const ctx = ensureAudio();
  const n = Math.max(1, Math.floor(pcm.length / nch));
  const buf = ctx.createBuffer(nch, n, sr);
  for (let c = 0; c < nch; c++) { const ch = buf.getChannelData(c); for (let i = 0; i < n; i++) ch[i] = pcm[i * nch + c] / 32768; }
  return buf;
}
function rememberBuf(k, buf) {
  audioBufs.set(k, buf);
  audioPeaks.set(k, peaksOf(buf));
}
function audioBufOf(k) {
  if (audioBufs.has(k)) return Promise.resolve(audioBufs.get(k));
  if (audioLoading.has(k)) return audioLoading.get(k);
  const p = AudioStore.get(k).then((v) => {
    if (!v || !v.pcm) { audioBufs.set(k, null); return null; }
    const pcm = v.pcm instanceof Int16Array ? v.pcm : new Int16Array(v.pcm);
    rememberBuf(k, bufFromPcm(pcm, v.sr, v.ch === 2 ? 2 : 1));
    setTimeout(() => { if (typeof drawOverview === 'function') { ovCacheKey = ''; drawOverview(); } if (AE.open) aeDraw(); }, 0);
    return audioBufs.get(k);
  }).catch(() => { audioBufs.set(k, null); return null; }).finally(() => audioLoading.delete(k));
  audioLoading.set(k, p);
  return p;
}
const PEAK_SEC = 0.02;
function peaksOf(buf) {
  const sr = buf.sampleRate;
  const step = Math.max(1, Math.round(sr * PEAK_SEC));
  const chs = [];
  for (let c = 0; c < buf.numberOfChannels; c++) chs.push(buf.getChannelData(c));
  const len = buf.length;
  const out = new Float32Array(Math.ceil(len / step));
  for (let j = 0; j < out.length; j++) { let m = 0; for (const ch of chs) for (let i = j * step, z = Math.min(len, i + step); i < z; i++) { const a = Math.abs(ch[i]); if (a > m) m = a; } out[j] = m; }
  return out;
}
const audioLanes = () => (Array.isArray(song.audio) ? song.audio : []);
// 録音の1つ（クリップ）：k＝音のかぎ・b＝小節・off＝小節のはじめからの秒・ts/te＝音の中の使う所（秒）・fi/fo＝フェード（秒）・alt＝使っていないテイク
const cTs = (c) => +c.ts || 0;
function cTe(c) { const b = audioBufs.get(c.k); const full = b ? b.duration : +c.dur || 0; return c.te != null ? Math.min(+c.te, full || +c.te) : full; }
const cLen = (c) => Math.max(0, cTe(c) - cTs(c));
// 録音のはじまり（曲の時間・秒）：小節 b のはじめ＋ずれ
function clipStartSec(lane, c) { return absSec(playTickOf(barStart(Math.min(c.b, song.bars - 1)))) + (c.off || 0) + (+lane.adj || 0) / 1000; }
function laneAudible(lane) {
  if (lane.mute) return false;
  const anySolo = song.tracks.some((t) => t.solo) || audioLanes().some((a) => a.solo);
  return anySolo ? !!lane.solo : true;
}
// 曲の時間（秒）→ 楽譜の位置（tick）
function tickAtAbs(sec) {
  let lo = 0, hi = playTotal();
  if (sec <= 0) return srcTick(0) + sec / Math.max(1e-6, absSec(1) - absSec(0));
  if (sec >= absSec(hi)) { const spt = Math.max(1e-6, absSec(hi) - absSec(hi - 1)); return srcTick(Math.max(0, hi - 1)) + 1 + (sec - absSec(hi)) / spt; }
  for (let it = 0; it < 40 && hi - lo > 0.01; it++) { const mid = (lo + hi) / 2; if (absSec(mid) < sec) lo = mid; else hi = mid; }
  const pt = Math.floor(lo);
  return srcTick(Math.min(pt, playTotal() - 1)) + (lo - pt);
}
// 楽譜の位置（tick）に、クリップのはじまりを置く
function setClipStart(lane, c, T) {
  T = Math.max(0, Math.min(T, totalTicks() - 1));
  const b = barOf(T);
  c.b = b;
  c.off = Math.round((absSec(playTickOf(T)) - absSec(playTickOf(barStart(b))) - (+lane.adj || 0) / 1000) * 10000) / 10000;
}
const clipSpan = (lane, c) => { const s = clipStartSec(lane, c); return [s, s + cLen(c)]; };

/* ---------- 再生：曲を鳴らしている間、録音の音もいっしょに鳴らす ---------- */
const AP = { seg: null, started: new Set(), srcs: [], graph: null, gains: {} };
function audioLaneGain(ctx, graph, lane) {
  if (AP.graph !== graph) { AP.graph = graph; AP.gains = {}; }
  let g = AP.gains[lane.id];
  if (!g) {
    g = ctx.createGain();
    let last = g;
    if (ctx.createStereoPanner) { const pn = ctx.createStereoPanner(); pn.pan.value = clamp(+lane.pan || 0, -1, 1); g.connect(pn); last = pn; }
    last.connect(graph.session);
    AP.gains[lane.id] = g;
  }
  g.gain.value = laneAudible(lane) ? clamp(+lane.vol || 0, 0, 1.5) : 0;
  return g;
}
// クリップを1つ鳴らす（フェードつき）。whenS＝クリップのはじまりの時間、at＝じっさいに鳴らしはじめる時間
function playClip(ctx, dest, buf, c, whenS, at, rate, stopAt) {
  const ts = cTs(c), len = cLen(c);
  const into = Math.max(0, (at - whenS) * rate);
  if (into >= len - 0.005) return null;
  const whenE = whenS + len / rate;
  const fi = Math.min(+c.fi || 0, len / 2) / rate, fo = Math.min(+c.fo || 0, len / 2) / rate;
  const env = (t) => { let v = 1; if (fi > 0 && t < whenS + fi) v = Math.max(0, (t - whenS) / fi); if (fo > 0 && t > whenE - fo) v = Math.min(v, Math.max(0, (whenE - t) / fo)); return v; };
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const fg = ctx.createGain();
  src.connect(fg); fg.connect(dest);
  fg.gain.setValueAtTime(env(at), at);
  if (fi > 0 && at < whenS + fi) fg.gain.linearRampToValueAtTime(env(whenS + fi), whenS + fi);
  if (fo > 0) { const t2 = Math.max(at, whenE - fo); if (t2 > at) fg.gain.setValueAtTime(env(t2), t2); fg.gain.linearRampToValueAtTime(0, whenE); }
  src.start(at, ts + into, len - into);
  if (stopAt < whenE) src.stop(stopAt);
  return src;
}
function audioTick() {
  if (!player.on || !player.graph || !actx) return;
  const lanes = audioLanes();
  if (!lanes.length) return;
  const ctx = actx;
  const seg = player.seg;
  if (AP.seg !== seg) {
    // くり返し（ループ）でもどった：前の回の音は、ここで止める
    for (const s of AP.srcs) { try { s.stop(Math.max(ctx.currentTime, seg.time)); } catch (e) { /* もう止まっている */ } }
    AP.srcs = [];
    AP.seg = seg;
    AP.started = new Set();
  }
  const now = ctx.currentTime;
  const segAbs = absSec(seg.tick);
  const [, le] = loopBounds();
  const endT = ui.loopOn ? seg.time + absSec(le) - segAbs : Infinity;
  const rate = playSpeed || 1;
  for (const lane of lanes) {
    const g = audioLaneGain(ctx, player.graph, lane);
    (lane.clips || []).forEach((c, i) => {
      if (c.alt) return;
      const key = lane.id + ':' + i + ':' + c.k + ':' + cTs(c);
      if (AP.started.has(key)) return;
      const buf = audioBufs.get(c.k);
      if (buf === undefined) { audioBufOf(c.k); return; }
      if (!buf) { AP.started.add(key); return; }
      const when = seg.time + (clipStartSec(lane, c) - segAbs) / rate;
      const end = when + cLen(c) / rate;
      if (end <= now + 0.02 || when >= endT) { AP.started.add(key); return; }
      if (when > now + 0.6) return;
      const src = playClip(ctx, g, buf, c, when, Math.max(when, now + 0.03), rate, endT);
      if (src) AP.srcs.push(src);
      AP.started.add(key);
    });
  }
}
function audioStopAll(silent) {
  const now = actx ? actx.currentTime : 0;
  for (const s of AP.srcs) { try { s.stop(now + 0.02); } catch (e) { /* もう止まっている */ } }
  AP.srcs = [];
  AP.seg = null;
  AP.started = new Set();
  if (arec.on && !silent) audioRecStop(true);
  if (AE.open) setTimeout(aeDraw, 0);
}
// 音声ファイルに書き出すとき（OfflineAudioContext）
async function audioOffline(ctx, graph, ra, rz, off) {
  const lanes = audioLanes().filter((l) => (l.clips || []).length && laneAudible(l));
  if (!lanes.length || graph.only) return;
  const zSec = absSec(rz);
  for (const lane of lanes) {
    const g = ctx.createGain();
    g.gain.value = clamp(+lane.vol || 0, 0, 1.5);
    let last = g;
    if (ctx.createStereoPanner) { const pn = ctx.createStereoPanner(); pn.pan.value = clamp(+lane.pan || 0, -1, 1); g.connect(pn); last = pn; }
    last.connect(graph.session);
    for (const c of lane.clips) {
      if (c.alt) continue;
      const buf = await audioBufOf(c.k);
      if (!buf) continue;
      const s0 = clipStartSec(lane, c);
      if (s0 >= zSec || s0 + cLen(c) <= off) continue;
      const when = 0.05 + s0 - off;
      playClip(ctx, g, buf, c, when, Math.max(0, when), 1, 0.05 + zSec - off + 0.5);
    }
  }
}

/* ---------- 録音する（AudioWorklet。使えないブラウザでは ScriptProcessor） ---------- */
const arec = { on: false, lane: null, stream: null, node: null, chunks: [], t0: null, sr: 44100 };
const LAT_KEY = 'otsumiki-latency';
const latCalib = () => { const v = +lsGet(LAT_KEY, ''); return Number.isFinite(v) && Math.abs(v) < 1 ? v : 0; };
let workletP = null;
function recWorklet(ctx) {
  if (!ctx.audioWorklet || typeof AudioWorkletNode === 'undefined') return Promise.resolve(false);
  if (workletP) return workletP;
  const code = `class R extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(2048);this.n=0;this.t=0;}process(inp){const x=inp[0]&&inp[0][0];if(x){if(this.n===0)this.t=currentTime;this.b.set(x,this.n);this.n+=x.length;if(this.n>=2048-128){this.port.postMessage({t:this.t,d:this.b.slice(0,this.n)});this.n=0;}}return true;}}registerProcessor('otsumiki-rec',R);`;
  const url = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
  workletP = ctx.audioWorklet.addModule(url).then(() => true, () => false);
  return workletP;
}
// マイクの音を、時間つきで集める（録音・ずれの測定の両方で使う）
async function micCapture(ctx, stream, onChunk) {
  const src = ctx.createMediaStreamSource(stream);
  const mute = ctx.createGain();
  mute.gain.value = 0;
  let node;
  if (await recWorklet(ctx)) {
    node = new AudioWorkletNode(ctx, 'otsumiki-rec', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
    node.port.onmessage = (e) => onChunk(e.data.d, e.data.t);
  } else {
    const BS = 2048;
    node = ctx.createScriptProcessor(BS, 1, 1);
    node.onaudioprocess = (e) => onChunk(new Float32Array(e.inputBuffer.getChannelData(0)), e.playbackTime - BS / ctx.sampleRate);
  }
  src.connect(node); node.connect(mute); mute.connect(ctx.destination);
  return () => { try { src.disconnect(); node.disconnect(); mute.disconnect(); if (node.port) node.port.onmessage = null; } catch (e) { /* もう外れている */ } };
}
const getMic = () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
async function audioRecStart(lane) {
  if (arec.on) return audioRecStop();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('このブラウザではマイクを使えません'); return; }
  const ctx = ensureAudio();
  let stream;
  try { stream = await getMic(); } catch (e) { toast('マイクを使えませんでした（ブラウザでマイクを許可してください）', 4500); return; }
  stop();
  Object.assign(arec, { on: true, lane, stream, chunks: [], t0: null, sr: ctx.sampleRate, level: 0 });
  arec.off = await micCapture(ctx, stream, (x, t) => {
    if (!arec.on) return;
    if (arec.t0 == null) arec.t0 = t;
    arec.chunks.push(x);
    let m = 0; for (let i = 0; i < x.length; i += 8) m = Math.max(m, Math.abs(x[i]));
    arec.level = Math.max(m, arec.level * 0.85);
  });
  // カウント（1小節）を入れてから、曲を鳴らしながら録る
  const keepCount = ui.countIn;
  if (!(ui.countIn > 0)) ui.countIn = 1;
  play();
  ui.countIn = keepCount;
  arec.seg = player.seg && { ...player.seg };
  document.body.classList.add('arecording');
  renderTracks();
  if (AE.open) aeRender();
  audioRecMeter();
  toast('録音しています。止めるときは ■（停止）か「止める」', 3500);
}
function audioRecMeter() {
  if (!arec.on) return;
  document.querySelectorAll('.alevel i').forEach((el) => { el.style.width = Math.min(100, arec.level * 140) + '%'; });
  requestAnimationFrame(audioRecMeter);
}
function audioRecStop(fromStop) {
  if (!arec.on) return;
  arec.on = false;
  if (arec.off) arec.off();
  arec.stream.getTracks().forEach((t) => t.stop());
  document.body.classList.remove('arecording');
  if (player.on && !fromStop) stop();
  const lane = arec.lane;
  const seg = arec.seg;
  const n = arec.chunks.reduce((a, c) => a + c.length, 0);
  const done = (msg) => { renderTracks(); if (AE.open) aeRender(); if (msg) toast(msg); };
  if (!seg || arec.t0 == null || n < arec.sr * 0.3) return done('録音が短すぎました');
  const ctx = actx;
  // 時間のずれ：スピーカーから出るまでのおくれと、測ったずれ（ずれを自動で測る）を引く
  const outLat = (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
  // 録った音の i 番目は、曲の時間で seg.tick から (t0 - outLat - 測ったずれ - seg.time) + i/sr 秒の所
  const rel0 = arec.t0 - outLat - latCalib() - seg.time;
  const cut = Math.max(0, Math.round(-rel0 * arec.sr)); // カウントの間の音はすてる
  const len = n - cut;
  if (len < arec.sr * 0.3) return done('録音が短すぎました');
  const pcm = new Int16Array(len);
  let i = 0, j = 0;
  for (const c of arec.chunks) for (let q = 0; q < c.length; q++, i++) { if (i < cut) continue; pcm[j++] = Math.round(clamp(c[q], -1, 1) * 32767); }
  arec.chunks = [];
  const k = newAudioKey();
  AudioStore.put(k, { sr: arec.sr, pcm, ch: 1 }).catch(() => toast('録音を、この機械にしまえませんでした'));
  rememberBuf(k, bufFromPcm(pcm, arec.sr, 1));
  const startSec = absSec(seg.tick) + rel0 + cut / arec.sr;
  const b = barOf(srcTick(seg.tick));
  const dur = len / arec.sr;
  let nTake = 0;
  edit(() => {
    const L = audioLanes().find((x) => x.id === lane.id);
    if (!L) return;
    const c = { k, b, off: 0, dur: Math.round(dur * 1000) / 1000 };
    c.off = Math.round((startSec - absSec(playTickOf(barStart(b))) - (+L.adj || 0) / 1000) * 10000) / 10000;
    // 重なる前の録音は「前のテイク」としてのこす（あとで、えらびなおせる）
    const [s0, s1] = clipSpan(L, c);
    for (const o of L.clips || []) { if (o.alt) continue; const [a, z] = clipSpan(L, o); if (z > s0 + 0.05 && a < s1 - 0.05) { o.alt = 1; nTake++; } }
    L.clips = L.clips || [];
    L.clips.push(c);
    AE.sel = { lid: L.id, c };
  }, '録音');
  ovCacheKey = '';
  drawOverview();
  done(`${b + 1}小節目から ${dur.toFixed(1)} 秒 録音しました。▶ で聞けます${nTake ? `（前の録音は「テイク」にのこしてあります）` : ''}`);
}

/* ---------- 録音のずれを自動で測る：スピーカーから「カッ」と鳴らして、マイクで聞く ---------- */
async function audioCalibrate() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('このブラウザではマイクを使えません'); return null; }
  const ctx = ensureAudio();
  let stream;
  try { stream = await getMic(); } catch (e) { toast('マイクを使えませんでした（ブラウザでマイクを許可してください）', 4500); return null; }
  stop();
  toast('スピーカーから「カッ」と8回鳴ります。静かにしていてね（ヘッドホンははずして）', 4000);
  const chunks = [];
  let t0 = null;
  const off = await micCapture(ctx, stream, (x, t) => { if (t0 == null) t0 = t; chunks.push(x); });
  const N = 8, GAP = 0.45;
  const T0 = ctx.currentTime + 0.6;
  const sched = [];
  for (let i = 0; i < N; i++) {
    const t = T0 + i * GAP;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.value = 1800; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9, t + 0.001); g.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
    o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.04);
    sched.push(t);
  }
  await new Promise((r) => setTimeout(r, (0.6 + N * GAP + 0.6) * 1000));
  off();
  stream.getTracks().forEach((t) => t.stop());
  const sr = ctx.sampleRate;
  const all = new Float32Array(chunks.reduce((a, c) => a + c.length, 0));
  { let p = 0; for (const c of chunks) { all.set(c, p); p += c.length; } }
  const outLat = (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
  const res = calibFind(all, sr, t0, sched.map((t) => t + outLat));
  if (!res) { toast('うまく測れませんでした。スピーカーの音を大きくして、静かな所でもう一度ためしてください', 5000); return null; }
  lsSet(LAT_KEY, String(res));
  toast(`ずれを測りました：${Math.round(res * 1000)} ミリ秒。これからの録音は、このぶんを直して置きます`, 5000);
  return res;
}
// 録った音から「カッ」の始まりを見つけて、予定の時間とのちがい（秒）を返す。ばらつきが大きいときは null
function calibFind(x, sr, t0, expect) {
  if (t0 == null || !x.length) return null;
  let peak = 0; for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  if (peak < 0.02) return null;
  const th = Math.max(0.02, peak * 0.35);
  const ds = [];
  for (const e of expect) {
    const a = Math.max(0, Math.round((e - 0.05 - t0) * sr)), z = Math.min(x.length, Math.round((e + 0.3 - t0) * sr));
    for (let i = a; i < z; i++) if (Math.abs(x[i]) >= th) { ds.push(t0 + i / sr - e); break; }
  }
  if (ds.length < 5) return null;
  ds.sort((a, b) => a - b);
  const med = ds[ds.length >> 1];
  const close = ds.filter((d) => Math.abs(d - med) < 0.008);
  if (close.length < 5) return null;
  return Math.round((close.reduce((a, b) => a + b, 0) / close.length) * 10000) / 10000;
}

/* ---------- 音声ファイル（WAV・MP3 など）を録音トラックに入れる ---------- */
const AUDIO_EXT = /\.(wav|wave|mp3|m4a|aac|ogg|oga|opus|flac|webm|aif|aiff)$/i;
async function audioImportFile(file, laneId, tick) {
  if (!file) return;
  if (file.size > 150 * 1024 * 1024) { toast('ファイルが大きすぎます（150MB まで）'); return; }
  toast('音声ファイルを読みこんでいます…', 6000);
  const ctx = ensureAudio();
  let buf;
  try { buf = await ctx.decodeAudioData(await file.arrayBuffer()); } catch (e) { toast('この音声ファイルは読めませんでした（WAV・MP3・M4A などにしてください）', 5000); return; }
  const maxSec = 12 * 60;
  const nch = Math.min(2, buf.numberOfChannels);
  const n = Math.min(buf.length, Math.round(maxSec * buf.sampleRate));
  if (buf.length > n) toast('長いので、はじめの12分だけ入れます', 4000);
  const pcm = new Int16Array(n * nch);
  for (let c = 0; c < nch; c++) { const ch = buf.getChannelData(c); for (let i = 0; i < n; i++) pcm[i * nch + c] = Math.round(clamp(ch[i], -1, 1) * 32767); }
  const k = newAudioKey();
  try { await AudioStore.put(k, { sr: buf.sampleRate, pcm, ch: nch }); } catch (e) { toast('この機械に、音をしまえませんでした（空きが足りないかもしれません）', 5000); return; }
  rememberBuf(k, bufFromPcm(pcm, buf.sampleRate, nch));
  const T = tick != null ? tick : barStart(barOf(Math.min(ui.startTick || 0, totalTicks() - 1)));
  const name = String(file.name || '音声').replace(/\.[^.]+$/, '').slice(0, 30);
  edit(() => {
    if (!Array.isArray(song.audio)) song.audio = [];
    let L = laneId && song.audio.find((x) => x.id === laneId);
    if (!L) {
      if (song.audio.length >= 8) L = song.audio[song.audio.length - 1];
      else { L = { id: 'au' + Date.now().toString(36), name, vol: 0.9, mute: false, solo: false, adj: 0, clips: [] }; song.audio.push(L); }
    }
    const c = { k, b: 0, off: 0, dur: Math.round((n / buf.sampleRate) * 1000) / 1000 };
    setClipStart(L, c, T);
    L.clips = L.clips || [];
    L.clips.push(c);
    AE.sel = { lid: L.id, c };
  }, '音声ファイルを入れる');
  renderTracks();
  ovCacheKey = '';
  drawOverview();
  if (AE.open) aeRender();
  toast(`「${name}」を ${barOf(T) + 1}小節目に入れました（${(n / buf.sampleRate).toFixed(1)}秒）。「編集」で位置や長さを変えられます`, 5000);
}
function audioPickFile(laneId, tick) {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'audio/*,.wav,.mp3,.m4a,.aac,.ogg,.flac,.aif,.aiff';
  inp.onchange = () => { if (inp.files[0]) audioImportFile(inp.files[0], laneId, tick); };
  inp.click();
}
function dropAudioOn(el, getTarget) {
  el.addEventListener('dragover', (e) => { if ([...(e.dataTransfer.items || [])].some((it) => it.kind === 'file')) { e.preventDefault(); el.classList.add('adrop'); } });
  el.addEventListener('dragleave', () => el.classList.remove('adrop'));
  el.addEventListener('drop', (e) => {
    el.classList.remove('adrop');
    const f = [...(e.dataTransfer.files || [])].find((x) => AUDIO_EXT.test(x.name) || /^audio\//.test(x.type));
    if (!f) return;
    e.preventDefault();
    e.stopPropagation();
    const t = getTarget(e);
    audioImportFile(f, t.lid, t.tick);
  });
}

/* ---------- トラックの一覧：録音トラックの行 ---------- */
function addAudioLane() {
  if (audioLanes().length >= 8) return toast('録音トラックは8つまでです');
  edit(() => {
    if (!Array.isArray(song.audio)) song.audio = [];
    song.audio.push({ id: 'au' + Date.now().toString(36), name: '録音' + (song.audio.length + 1), vol: 0.9, mute: false, solo: false, adj: 0, clips: [] });
  }, '録音トラックを追加');
  renderTracks();
  drawOverview();
  toast('録音トラックを入れました。「● 録音」で録音、「編集」で切る・動かす・フェード。音声ファイルをここへドラッグしても入ります', 5500);
}
function audioLaneRows(list) {
  const lanes = audioLanes();
  if (!lanes.length) return;
  const head = document.createElement('div');
  head.className = 'audiohead';
  head.textContent = '録音トラック';
  list.appendChild(head);
  lanes.forEach((lane, li) => {
    const d = document.createElement('div');
    const recNow = arec.on && arec.lane && arec.lane.id === lane.id;
    d.className = 'track audiotr' + (recNow ? ' recnow' : '');
    d.dataset.aid = lane.id;
    const act = (lane.clips || []).filter((c) => !c.alt);
    const nAlt = (lane.clips || []).length - act.length;
    const secs = act.reduce((a, c) => a + cLen(c), 0);
    d.innerHTML = `
      <div class="trow"><span class="ticon">${I('mic')}</span><span class="tname" title="${escapeHtml(lane.name)}">${escapeHtml(lane.name)}</span>
        <button class="mini arecb ${recNow ? 'on' : ''}" title="${recNow ? '録音を止める' : '1小節のカウントのあと、曲を鳴らしながら録音します（えらんだ小節から）'}">${recNow ? '■ 止める' : '● 録音'}</button>
        <button class="mini aedb" title="録音を、動かす・切る・分ける・フェード・テイクをえらぶ">編集</button>
        <button class="mini icon mute ${lane.mute ? 'on' : ''}" title="消音">消音</button>
        <button class="mini icon solo ${lane.solo ? 'on' : ''}" title="ソロ：この録音だけ鳴らす">ソロ</button>
        <details class="pop right tmenu"><summary class="mini icon" title="名前・ずれ・ファイル・消す">${I('more')}</summary><div class="popbody menu-list">
          <button data-a="rename">${I('pencil')}名前を変える</button>
          <button data-a="file">${I('upload')}音声ファイルを入れる…</button>
          <button data-a="calib" title="スピーカーとマイクのおくれを測って、これからの録音を直して置きます">${I('clock')}録音のずれを自動で測る</button>
          <label class="srow" title="このトラックの録音が、曲より少しおくれて（早く）聞こえるときに動かします">ずれ <input type="range" class="aadj" min="-300" max="300" step="5" value="${+lane.adj || 0}"> <span class="aadjv">${+lane.adj || 0}ms</span></label>
          <label class="srow">左右 <input type="range" class="apan" min="-1" max="1" step="0.1" value="${+lane.pan || 0}"></label>
          <button data-a="clear" ${(lane.clips || []).length ? '' : 'disabled'}>${I('trash')}録音をぜんぶ消す</button>
          <button data-a="del">${I('x')}このトラックを消す</button>
        </div></details>
      </div>
      <div class="arow2"><input type="range" class="avol" min="0" max="1.5" step="0.01" value="${+lane.vol || 0}" aria-label="音量" title="音量"><span class="muted small">${act.length ? `${act.length}つ・${secs.toFixed(1)}秒${nAlt ? `・テイク${nAlt}` : ''}` : 'まだ録音なし（ファイルをドラッグでも）'}</span>${recNow ? '<span class="alevel" title="マイクの音の大きさ"><i></i></span>' : ''}</div>`;
    const q = (s) => d.querySelector(s);
    q('.arecb').onclick = () => audioRecStart(lane);
    q('.aedb').onclick = () => audioEditorOpen(lane.id);
    q('.mute').onclick = () => { edit(() => { lane.mute = !lane.mute; }, '消音'); renderTracks(); };
    q('.solo').onclick = () => { edit(() => { lane.solo = !lane.solo; }, 'ソロ'); renderTracks(); };
    const vol = q('.avol');
    let snap = null;
    vol.onpointerdown = vol.onfocus = () => { snap = snap || snapshot(); };
    vol.oninput = () => { lane.vol = +vol.value; if (AP.gains[lane.id]) AP.gains[lane.id].gain.value = laneAudible(lane) ? lane.vol : 0; };
    vol.onchange = () => { if (snap && snapshot() !== snap) pushUndo(snap, '録音の音量'); snap = null; changed(); };
    const adj = q('.aadj');
    adj.oninput = () => { lane.adj = +adj.value; q('.aadjv').textContent = lane.adj + 'ms'; };
    adj.onchange = () => { changed(); ovCacheKey = ''; drawOverview(); if (AE.open) aeDraw(); };
    const pan = q('.apan');
    pan.oninput = () => { lane.pan = +pan.value; };
    pan.onchange = () => changed();
    d.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => {
      const a = b.dataset.a;
      if (a === 'rename') { const nm = prompt('録音トラックの名前', lane.name); if (nm && nm.trim()) edit(() => { lane.name = nm.trim().slice(0, 30); }, '名前を変える'); }
      if (a === 'file') { closePops(); audioPickFile(lane.id); return; }
      if (a === 'calib') { closePops(); audioCalibrate(); return; }
      if (a === 'clear' && confirm(`「${lane.name}」の録音をぜんぶ消しますか？（「もどす」でもどせます）`)) edit(() => { lane.clips = []; }, '録音を消す');
      if (a === 'del' && confirm(`録音トラック「${lane.name}」を消しますか？（「もどす」でもどせます）`)) edit(() => { song.audio.splice(li, 1); }, '録音トラックを消す');
      renderTracks(); ovCacheKey = ''; drawOverview(); if (AE.open) aeRender();
    }));
    dropAudioOn(d, () => ({ lid: lane.id, tick: null }));
    list.appendChild(d);
  });
}
// 曲の地図：録音トラックの行に、音の波の形を描く
function audioOvDraw(g, lane, y, rh, bw, sx, t0, t1) {
  const x0 = OV_LW - sx;
  const xOf = (t) => { const bb = clamp(barOf(Math.max(0, t)), 0, song.bars - 1); return x0 + bb * bw + ((t - barStart(bb)) / barLen(bb)) * bw; };
  for (const c of lane.clips || []) {
    if (c.alt) continue;
    const pk = audioPeaks.get(c.k);
    if (!pk) { audioBufOf(c.k); continue; }
    const S = clipStartSec(lane, c);
    const ts = cTs(c), len = cLen(c);
    const mid = y + rh / 2;
    const amp = rh / 2 - 2;
    const xa = xOf(tickAtAbs(S)), xz = xOf(tickAtAbs(S + len));
    if (xz < OV_LW || xa > OV_LW + 4000) continue;
    g.fillStyle = 'rgba(232,89,12,.16)';
    g.fillRect(xa, y + 2, Math.max(1, xz - xa), rh - 4);
    g.fillStyle = '#e8590c';
    const steps = Math.max(1, Math.round(xz - xa));
    for (let px = 0; px < steps; px++) {
      const sec = ts + (px / steps) * len;
      const j = Math.floor(sec / PEAK_SEC);
      let m = 0; const j2 = Math.floor((ts + ((px + 1) / steps) * len) / PEAK_SEC);
      for (let q = j; q <= Math.max(j, j2 - 1) && q < pk.length; q++) m = Math.max(m, pk[q]);
      const h = Math.max(0.5, Math.min(1, m * 1.6) * amp);
      g.fillRect(xa + px, mid - h, 1, h * 2);
    }
  }
}

/* ---------- 録音の編集（下からせり上がる板）：動かす・はしを切る・分ける・フェード・テイク ---------- */
const AE = { open: false, ppt: 0.9, snap: true, sel: null, cursor: 0, drag: null };
const AE_RULER = 22, AE_ROW = 70;
function audioEditorOpen(lid) {
  let box = $('#audEd');
  if (!box) {
    box = document.createElement('div');
    box.id = 'audEd';
    box.className = 'audioed';
    box.tabIndex = 0;
    box.setAttribute('role', 'region');
    box.setAttribute('aria-label', '録音の編集');
    document.body.appendChild(box);
    box.addEventListener('keydown', aeKey);
  }
  AE.open = true;
  box.hidden = false;
  AE.cursor = barStart(barOf(Math.min(ui.startTick || 0, totalTicks() - 1)));
  if (lid && !(AE.sel && AE.sel.lid === lid)) {
    const L = audioLanes().find((x) => x.id === lid);
    const c = L && (L.clips || []).find((q) => !q.alt);
    AE.sel = c ? { lid, c } : { lid, c: null };
  }
  // はじめは、曲の全体が見えるくらいの大きさ
  const w = Math.max(400, innerWidth - 40);
  if (!AE.fitted) { AE.ppt = clamp((w - 60) / Math.max(1, totalTicks()), 0.05, 6); AE.fitted = true; }
  aeRender();
  box.focus();
}
function audioEditorClose() { const box = $('#audEd'); if (box) box.hidden = true; AE.open = false; }
function aeLane() { return AE.sel ? audioLanes().find((x) => x.id === AE.sel.lid) : null; }
function aeClip() { const L = aeLane(); return L && AE.sel.c && (L.clips || []).includes(AE.sel.c) ? AE.sel.c : null; }
function aeTakesOf(L, c) { if (!L || !c) return []; const [a, z] = clipSpan(L, c); return (L.clips || []).filter((o) => { const [p, q] = clipSpan(L, o); return q > a + 0.05 && p < z - 0.05; }); }
function aeRender() {
  const box = $('#audEd');
  if (!box || !AE.open) return;
  const L = aeLane();
  const c = aeClip();
  const takes = aeTakesOf(L, c);
  box.innerHTML = `
    <div class="aebar">
      <b>録音の編集</b>
      <button class="mini" data-e="play" title="カーソルの所から鳴らす（スペースキー）">${player.on ? '■ 止める' : '▶ 鳴らす'}</button>
      <button class="mini arecb ${arec.on ? 'on' : ''}" data-e="rec" ${L ? '' : 'disabled'} title="えらんだトラックに、カーソルの小節から録音">${arec.on ? '■ 録音を止める' : '● 録音'}</button>
      <span class="sep"></span>
      <button class="mini" data-e="split" ${c ? '' : 'disabled'} title="カーソルの所で2つに分ける（S キー）">✂ 分ける</button>
      <button class="mini" data-e="del" ${c ? '' : 'disabled'} title="えらんだ録音を消す（Delete キー）">${I('trash')}消す</button>
      <button class="mini" data-e="nofade" ${c && (c.fi || c.fo) ? '' : 'disabled'} title="フェードをなくす">フェードなし</button>
      <label class="mini" title="テイク：同じ所を録りなおしたときの、前の録音">テイク <select data-e="take" ${takes.length > 1 ? '' : 'disabled'}>${takes.length > 1 ? takes.map((t, i) => `<option value="${i}" ${t === c ? 'selected' : ''}>${i + 1}（${cLen(t).toFixed(1)}秒${t.alt ? '' : '・使用中'}）</option>`).join('') : '<option>1つだけ</option>'}</select></label>
      <span class="sep"></span>
      <label class="mini chk" title="動かす・切るときに、拍にぴったり合わせる（Alt キーをおしながらだと合わせない）"><input type="checkbox" data-e="snap" ${AE.snap ? 'checked' : ''}> 拍に合わせる</label>
      <button class="mini icon" data-e="zout" title="小さく">－</button><button class="mini icon" data-e="zin" title="大きく">＋</button>
      <button class="mini" data-e="file" title="音声ファイル（WAV・MP3 など）を、カーソルの所に入れる。ここへドラッグしても入ります">${I('upload')}ファイル…</button>
      <button class="mini" data-e="calib" title="スピーカーとマイクのおくれを測る">ずれを測る</button>
      <span class="grow"></span>
      <button class="mini" data-e="close" aria-label="とじる">✕ とじる</button>
    </div>
    <p class="aehint muted small">録音をドラッグで動かす（上下で、ほかの録音トラックへ）・左右のはしで切る・上のすみの ◢ でフェード・あいている所をおすとカーソル</p>
    <div class="aescroll"><canvas class="aecv"></canvas></div>`;
  const q = (s) => box.querySelector(s);
  box.querySelectorAll('[data-e]').forEach((el) => {
    const e = el.dataset.e;
    if (el.tagName === 'SELECT' || el.tagName === 'INPUT') return;
    el.onclick = () => aeAction(e);
  });
  q('[data-e="snap"]').onchange = (ev) => { AE.snap = ev.target.checked; };
  q('[data-e="take"]').onchange = (ev) => { const t = takes[+ev.target.value]; if (t) aeChooseTake(L, t); };
  const cv = q('.aecv');
  cv.addEventListener('pointerdown', aeDown);
  dropAudioOn(q('.aescroll'), (ev) => { const p = aePos(ev); return { lid: p.lane ? p.lane.id : L && L.id, tick: aeSnap(p.t, ev) }; });
  aeDraw();
  const sc = q('.aescroll');
  sc.onscroll = () => aeDraw();
  const cx = AE.cursor * AE.ppt;
  if (cx > sc.clientWidth) sc.scrollLeft = cx - sc.clientWidth / 3;
}
function aeAction(e) {
  const L = aeLane(), c = aeClip();
  if (e === 'close') return audioEditorClose();
  if (e === 'play') { if (player.on) stop(); else { ui.startTick = AE.cursor; play(); aeAnim(); } return aeRender(); }
  if (e === 'rec') { if (arec.on) return audioRecStop(); if (L) { ui.startTick = barStart(barOf(AE.cursor)); audioRecStart(L); aeAnim(); } return; }
  if (e === 'split') return aeSplit();
  if (e === 'del' && c) { edit(() => { L.clips.splice(L.clips.indexOf(c), 1); const o = aeTakesOf(L, c).find((t) => t.alt); if (o) delete o.alt; }, '録音を消す'); AE.sel.c = null; return aeAfter(); }
  if (e === 'nofade' && c) { edit(() => { delete c.fi; delete c.fo; }, 'フェードなし'); return aeAfter(); }
  if (e === 'zin' || e === 'zout') { AE.ppt = clamp(AE.ppt * (e === 'zin' ? 1.5 : 1 / 1.5), 0.03, 12); return aeRender(); }
  if (e === 'file') return audioPickFile(L && L.id, AE.cursor);
  if (e === 'calib') return audioCalibrate();
}
function aeAfter() { renderTracks(); ovCacheKey = ''; drawOverview(); aeRender(); }
function aeChooseTake(L, t) {
  edit(() => { for (const o of aeTakesOf(L, t)) o.alt = 1; delete t.alt; }, 'テイクをえらぶ');
  AE.sel = { lid: L.id, c: t };
  aeAfter();
  toast('このテイクを使います');
}
function aeSplit() {
  const L = aeLane();
  let c = aeClip();
  // カーソルの所にある録音（えらんでいなければ）
  const at = absSec(playTickOf(Math.min(AE.cursor, totalTicks() - 1)));
  if (!c || !(clipSpan(L, c)[0] < at && clipSpan(L, c)[1] > at)) {
    for (const lane of audioLanes()) for (const o of lane.clips || []) { if (o.alt) continue; const [a, z] = clipSpan(lane, o); if (a < at && z > at) { AE.sel = { lid: lane.id, c: o }; c = o; } }
  }
  const L2 = aeLane();
  if (!c || !L2) return toast('カーソルを、分けたい録音の上に置いてください');
  const [a, z] = clipSpan(L2, c);
  if (!(at > a + 0.02 && at < z - 0.02)) return toast('カーソルを、分けたい録音の上に置いてください');
  edit(() => {
    const cut = cTs(c) + (at - a);
    const right = { ...c, ts: Math.round(cut * 10000) / 10000 };
    delete right.fi;
    if (c.fo) right.fo = c.fo;
    c.te = right.ts;
    delete c.fo;
    setClipStart(L2, right, AE.cursor);
    L2.clips.splice(L2.clips.indexOf(c) + 1, 0, right);
    AE.sel = { lid: L2.id, c: right };
  }, '録音を分ける');
  aeAfter();
}
function aeKey(e) {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  const k = e.key;
  if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); return audioEditorClose(); }
  if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); e.stopPropagation(); return aeAction('del'); }
  if (k === 's' || k === 'S') { e.preventDefault(); e.stopPropagation(); return aeSplit(); }
  if (k === ' ') { e.preventDefault(); e.stopPropagation(); return aeAction('play'); }
  if (k === 'ArrowLeft' || k === 'ArrowRight') {
    e.preventDefault(); e.stopPropagation();
    const b = barOf(AE.cursor);
    const step = e.shiftKey ? barLen(b) : beatAt(b);
    AE.cursor = clamp(AE.cursor + (k === 'ArrowLeft' ? -step : step), 0, totalTicks() - 1);
    ui.startTick = AE.cursor;
    return aeDraw();
  }
}
// 拍に合わせる
function aeSnap(t, ev) {
  t = clamp(t, 0, totalTicks() - 1);
  if (!AE.snap || (ev && ev.altKey)) return t;
  const b = barOf(t);
  const bt = beatAt(b) / (AE.ppt * beatAt(b) > 80 ? 2 : 1);
  return Math.min(totalTicks() - 1, barStart(b) + Math.round((t - barStart(b)) / bt) * bt);
}
function aePos(ev) {
  const cv = $('#audEd .aecv');
  const r = cv.getBoundingClientRect();
  const x = ev.clientX - r.left, y = ev.clientY - r.top;
  const li = Math.floor((y - AE_RULER) / AE_ROW);
  const lanes = audioLanes();
  return { x, y, t: x / AE.ppt, li, lane: li >= 0 && li < lanes.length ? lanes[li] : null };
}
// クリップの絵の位置（x）
function aeClipX(lane, c) { const [a, z] = clipSpan(lane, c); return [tickAtAbs(a) * AE.ppt, tickAtAbs(z) * AE.ppt, a, z]; }
function aeHit(p) {
  if (!p.lane) return null;
  const y0 = AE_RULER + p.li * AE_ROW;
  const cl = (p.lane.clips || []).filter((c) => !c.alt);
  for (let i = cl.length - 1; i >= 0; i--) {
    const c = cl[i];
    const [xa, xz, a, z] = aeClipX(p.lane, c);
    if (p.x < xa - 6 || p.x > xz + 6) continue;
    const len = z - a;
    const xfi = tickAtAbs(a + Math.min(+c.fi || 0, len)) * AE.ppt, xfo = tickAtAbs(z - Math.min(+c.fo || 0, len)) * AE.ppt;
    let part = 'move';
    if (p.y < y0 + 16 && Math.abs(p.x - xfi) < 9) part = 'fi';
    else if (p.y < y0 + 16 && Math.abs(p.x - xfo) < 9) part = 'fo';
    else if (p.x < xa + 7) part = 'l';
    else if (p.x > xz - 7) part = 'r';
    return { c, part, xa, xz, a, z };
  }
  return null;
}
function aeDown(ev) {
  ev.preventDefault();
  $('#audEd').focus();
  const p = aePos(ev);
  if (p.y < AE_RULER) { AE.cursor = aeSnap(p.t, ev); ui.startTick = AE.cursor; aeDraw(); return; }
  const h = aeHit(p);
  if (!h) {
    AE.cursor = aeSnap(p.t, ev);
    ui.startTick = AE.cursor;
    if (p.lane) AE.sel = { lid: p.lane.id, c: null };
    aeRender();
    return;
  }
  const L = p.lane;
  AE.sel = { lid: L.id, c: h.c };
  const snap = snapshot();
  const c = h.c;
  const orig = { ...c };
  const t0 = tickAtAbs(h.a);
  const full = (audioBufs.get(c.k) || { duration: +c.dur || cTe(c) }).duration;
  let moved = false;
  let laneNow = L;
  const mv = (e) => {
    const q = aePos(e);
    const dt = q.t - p.t;
    if (!moved && Math.abs(q.x - p.x) < 3 && Math.abs(q.y - p.y) < 3) return;
    moved = true;
    Object.assign(c, orig);
    if (orig.fi == null) delete c.fi;
    if (orig.fo == null) delete c.fo;
    if (orig.te == null) delete c.te;
    if (orig.ts == null) delete c.ts;
    if (h.part === 'move') {
      // 上下：ほかの録音トラックへ
      if (q.lane && q.lane !== laneNow) { laneNow.clips.splice(laneNow.clips.indexOf(c), 1); q.lane.clips = q.lane.clips || []; q.lane.clips.push(c); laneNow = q.lane; AE.sel = { lid: laneNow.id, c }; }
      setClipStart(laneNow, c, Math.max(0, aeSnap(t0 + dt, e)));
    } else if (h.part === 'l') {
      const T = aeSnap(t0 + dt, e);
      const newA = absSec(playTickOf(Math.max(0, T))) ;
      let d = newA - h.a;
      d = clamp(d, -cTs(orig), cLen(orig) - 0.05);
      c.ts = Math.round((cTs(orig) + d) * 10000) / 10000;
      if (c.ts <= 0) delete c.ts;
      setClipStart(laneNow, c, tickAtAbs(h.a + d));
    } else if (h.part === 'r') {
      const T = aeSnap(tickAtAbs(h.z) + dt, e);
      const newZ = absSec(playTickOf(Math.min(T, totalTicks() - 1)));
      const te = clamp(cTs(orig) + (newZ - h.a), cTs(orig) + 0.05, full);
      if (Math.abs(te - full) < 0.001) delete c.te; else c.te = Math.round(te * 10000) / 10000;
    } else {
      const sec = absSec(playTickOf(clamp(q.t, 0, totalTicks() - 1)));
      const len = cLen(orig);
      let f = h.part === 'fi' ? sec - h.a : h.z - sec;
      f = clamp(Math.round(f * 100) / 100, 0, len / 2);
      if (f < 0.01) delete c[h.part]; else c[h.part] = f;
      if (typeof toastQuiet === 'function') toastQuiet(`フェード${h.part === 'fi' ? 'イン' : 'アウト'}：${f.toFixed(2)}秒`);
    }
    version++;
    aeDraw();
  };
  const up = () => {
    removeEventListener('pointermove', mv);
    removeEventListener('pointerup', up);
    if (!moved) { AE.cursor = aeSnap(p.t, ev); ui.startTick = AE.cursor; aeRender(); return; }
    if (snapshot() !== snap) pushUndo(snap, { move: '録音を動かす', l: '録音のはじめを切る', r: '録音のおわりを切る', fi: 'フェードイン', fo: 'フェードアウト' }[h.part]);
    changed();
    aeAfter();
  };
  addEventListener('pointermove', mv);
  addEventListener('pointerup', up);
}
function aeDraw() {
  const cv = document.querySelector('#audEd .aecv');
  if (!cv || !AE.open) return;
  const lanes = audioLanes();
  const W = Math.ceil(totalTicks() * AE.ppt) + 40;
  const H = AE_RULER + Math.max(1, lanes.length) * AE_ROW + 4;
  const dpr = devicePixelRatio || 1;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = C('--panel'); g.fillRect(0, 0, W, H);
  // 小節・拍の線
  g.font = '11px sans-serif'; g.textBaseline = 'middle';
  for (let b = 0; b < song.bars; b++) {
    const x = barStart(b) * AE.ppt;
    const bw = barLen(b) * AE.ppt;
    g.fillStyle = C('--line-bar'); g.fillRect(Math.round(x), 0, 1, H);
    const step = bw < 22 ? Math.ceil(22 / Math.max(1, bw)) : 1;
    if (b % step === 0) { g.fillStyle = C('--text'); g.fillText(String(b + 1), x + 3, AE_RULER / 2); }
    if (bw > 40) { g.fillStyle = C('--line-beat'); for (let s = beatAt(b); s < barLen(b); s += beatAt(b)) g.fillRect(Math.round(x + s * AE.ppt), AE_RULER, 1, H - AE_RULER); }
  }
  g.fillStyle = C('--line-bar'); g.fillRect(0, AE_RULER - 1, W, 1);
  // トラックの行
  lanes.forEach((L, li) => {
    const y0 = AE_RULER + li * AE_ROW;
    g.fillStyle = li % 2 ? 'rgba(0,0,0,.025)' : 'rgba(0,0,0,0)';
    g.fillRect(0, y0, W, AE_ROW);
    g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(0, y0 + AE_ROW - 1, W, 1);
    const cl = (L.clips || []).filter((c) => !c.alt);
    for (const c of cl) {
      const pk = audioPeaks.get(c.k);
      if (!pk) audioBufOf(c.k);
      const [xa, xz, a, z] = aeClipX(L, c);
      const sel = AE.sel && AE.sel.c === c;
      const yT = y0 + 3, hh = AE_ROW - 6;
      g.fillStyle = sel ? 'rgba(232,89,12,.30)' : 'rgba(232,89,12,.18)';
      roundRect(g, xa, yT, Math.max(2, xz - xa), hh, 5); g.fill();
      g.lineWidth = sel ? 2 : 1; g.strokeStyle = sel ? '#d9480f' : 'rgba(232,89,12,.7)'; g.stroke();
      // 波の形
      if (pk) {
        g.fillStyle = sel ? '#c2410c' : '#e8590c';
        const mid = yT + hh / 2 + 4, amp = hh / 2 - 8;
        const ts = cTs(c), len = z - a, steps = Math.max(1, Math.round(xz - xa));
        for (let px = 0; px < steps; px++) {
          const j = Math.floor((ts + (px / steps) * len) / PEAK_SEC), j2 = Math.floor((ts + ((px + 1) / steps) * len) / PEAK_SEC);
          let m = 0; for (let q = j; q <= Math.max(j, j2 - 1) && q < pk.length; q++) m = Math.max(m, pk[q]);
          const h = Math.max(0.5, Math.min(1, m * 1.4) * amp);
          g.fillRect(xa + px, mid - h, 1, h * 2);
        }
      }
      // フェード（白っぽい三角）と、つまみ
      const fi = Math.min(+c.fi || 0, z - a), fo = Math.min(+c.fo || 0, z - a);
      const xfi = tickAtAbs(a + fi) * AE.ppt, xfo = tickAtAbs(z - fo) * AE.ppt;
      g.fillStyle = 'rgba(255,255,255,.55)';
      if (fi > 0) { g.beginPath(); g.moveTo(xa, yT); g.lineTo(xfi, yT); g.lineTo(xa, yT + hh); g.closePath(); g.fill(); }
      if (fo > 0) { g.beginPath(); g.moveTo(xz, yT); g.lineTo(xfo, yT); g.lineTo(xz, yT + hh); g.closePath(); g.fill(); }
      if (xz - xa > 24) { g.fillStyle = '#d9480f'; g.fillRect(xfi - 3, yT, 6, 6); g.fillRect(xfo - 3, yT, 6, 6); }
      // 名前（トラック）・長さ・テイクの数
      const nT = aeTakesOf(L, c).length;
      if (xz - xa > 60) { g.fillStyle = '#7a2e0a'; g.font = '10px sans-serif'; g.fillText(`${(z - a).toFixed(1)}秒${nT > 1 ? `・テイク${nT}` : ''}`, xa + 8, yT + 11, xz - xa - 14); }
    }
    g.fillStyle = C('--text'); g.font = 'bold 11px sans-serif';
    g.fillText('🎤 ' + L.name, 4 + ($('#audEd .aescroll') ? $('#audEd .aescroll').scrollLeft : 0), y0 + AE_ROW - 10);
  });
  if (!lanes.length) { g.fillStyle = C('--muted'); g.fillText('録音トラックがありません（トラックの「追加」から）', 10, AE_RULER + 30); }
  // カーソルと、再生の位置
  g.fillStyle = C('--accent'); g.fillRect(Math.round(AE.cursor * AE.ppt) - 1, 0, 2, H);
  g.beginPath(); g.moveTo(AE.cursor * AE.ppt - 6, 0); g.lineTo(AE.cursor * AE.ppt + 6, 0); g.lineTo(AE.cursor * AE.ppt, 8); g.closePath(); g.fill();
  const ph = player.on ? playheadTick() : null;
  if (ph != null) { g.fillStyle = C('--playhead'); g.fillRect(Math.round(ph * AE.ppt) - 1, 0, 2, H); }
}
function aeAnim() {
  if (!AE.open) return;
  aeDraw();
  if (player.on || arec.on) requestAnimationFrame(aeAnim);
  else aeRender();
}

/* ---------- 曲ファイル：録音の音もいっしょに入れる・とり出す ---------- */
async function audioPack(sg) {
  const out = {};
  for (const lane of Array.isArray(sg.audio) ? sg.audio : []) for (const c of lane.clips || []) {
    if (out[c.k]) continue;
    const v = await AudioStore.get(c.k).catch(() => null);
    if (!v || !v.pcm) continue;
    const u8 = new Uint8Array(v.pcm.buffer || v.pcm, v.pcm.byteOffset || 0, v.pcm.byteLength);
    let bin = '';
    for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    out[c.k] = { sr: v.sr, ch: v.ch === 2 ? 2 : 1, pcm16: btoa(bin) };
  }
  return out;
}
async function audioUnpack(data) {
  if (!data || typeof data !== 'object') return;
  for (const k in data) {
    const v = data[k];
    if (!/^a[a-z0-9]{4,30}$/.test(k) || !v || typeof v.pcm16 !== 'string' || !(+v.sr >= 8000 && +v.sr <= 96000)) continue;
    const bin = atob(v.pcm16);
    const u8 = new Uint8Array(bin.length & ~1);
    for (let i = 0; i < u8.length; i++) u8[i] = bin.charCodeAt(i);
    const pcm = new Int16Array(u8.buffer);
    await AudioStore.put(k, { sr: +v.sr, pcm, ch: v.ch === 2 ? 2 : 1 }).catch(() => null);
    audioBufs.delete(k);
  }
}
