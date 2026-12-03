/* ============================================================
   録音トラック：マイクで録った声・楽器の音を、曲といっしょに鳴らす
   ・曲データ（song.audio）には、どの小節から鳴らすか・音量などだけを入れる
   ・音そのものは、この機械の中（IndexedDB）にしまう（曲データが大きくならないように）
   ・曲ファイル（.soranote.json）に書き出すときは、音もいっしょに入れる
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
// 読みこんだ音（AudioBuffer）と、曲の地図に描く波の形
const audioBufs = new Map();
const audioPeaks = new Map();
const audioLoading = new Map();
function audioBufOf(k) {
  if (audioBufs.has(k)) return Promise.resolve(audioBufs.get(k));
  if (audioLoading.has(k)) return audioLoading.get(k);
  const p = AudioStore.get(k).then((v) => {
    if (!v || !v.pcm) { audioBufs.set(k, null); return null; }
    const pcm = v.pcm instanceof Int16Array ? v.pcm : new Int16Array(v.pcm);
    const ctx = ensureAudio();
    const buf = ctx.createBuffer(1, Math.max(1, pcm.length), v.sr);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 32768;
    audioBufs.set(k, buf);
    audioPeaks.set(k, peaksOf(ch, v.sr));
    setTimeout(() => { if (typeof drawOverview === 'function') { ovCacheKey = ''; drawOverview(); } }, 0);
    return buf;
  }).catch(() => { audioBufs.set(k, null); return null; }).finally(() => audioLoading.delete(k));
  audioLoading.set(k, p);
  return p;
}
const PEAK_SEC = 0.04;
function peaksOf(ch, sr) {
  const step = Math.max(1, Math.round(sr * PEAK_SEC));
  const out = new Float32Array(Math.ceil(ch.length / step));
  for (let j = 0; j < out.length; j++) { let m = 0; for (let i = j * step, z = Math.min(ch.length, i + step); i < z; i++) { const a = Math.abs(ch[i]); if (a > m) m = a; } out[j] = m; }
  return out;
}
const audioLanes = () => (Array.isArray(song.audio) ? song.audio : []);
// 録音のはじまり（曲の時間・秒）：小節 b のはじめ＋ずれ
function clipStartSec(lane, c) { return absSec(playTickOf(barStart(Math.min(c.b, song.bars - 1)))) + (c.off || 0) + (+lane.adj || 0) / 1000; }
function laneAudible(lane) {
  if (lane.mute) return false;
  const anySolo = song.tracks.some((t) => t.solo) || audioLanes().some((a) => a.solo);
  return anySolo ? !!lane.solo : true;
}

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
      const key = lane.id + ':' + i + ':' + c.k;
      if (AP.started.has(key)) return;
      const buf = audioBufs.get(c.k);
      if (buf === undefined) { audioBufOf(c.k); return; }
      if (!buf) { AP.started.add(key); return; }
      const when = seg.time + (clipStartSec(lane, c) - segAbs) / rate;
      const end = when + buf.duration / rate;
      if (end <= now + 0.02 || when >= endT) { AP.started.add(key); return; }
      if (when > now + 0.6) return;
      const at = Math.max(when, now + 0.03);
      const into = (at - when) * rate;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      src.connect(g);
      src.start(at, into);
      if (endT < Infinity) src.stop(endT);
      AP.srcs.push(src);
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
      const buf = await audioBufOf(c.k);
      if (!buf) continue;
      const s0 = clipStartSec(lane, c);
      if (s0 >= zSec || s0 + buf.duration <= off) continue;
      const when = 0.05 + s0 - off;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(g);
      src.start(Math.max(0, when), Math.max(0, -when));
      src.stop(0.05 + zSec - off + 0.5);
    }
  }
}

/* ---------- 録音する ---------- */
const arec = { on: false, lane: null, stream: null, node: null, chunks: [], t0: null, sr: 44100 };
async function audioRecStart(lane) {
  if (arec.on) return audioRecStop();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('このブラウザではマイクを使えません'); return; }
  const ctx = ensureAudio();
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); } catch (e) { toast('マイクを使えませんでした（ブラウザでマイクを許可してください）', 4500); return; }
  stop();
  const src = ctx.createMediaStreamSource(stream);
  const BS = 2048;
  const node = ctx.createScriptProcessor(BS, 1, 1);
  const mute = ctx.createGain();
  mute.gain.value = 0;
  Object.assign(arec, { on: true, lane, stream, src, node, mute, chunks: [], t0: null, sr: ctx.sampleRate, bs: BS, level: 0 });
  node.onaudioprocess = (e) => {
    if (!arec.on) return;
    const x = e.inputBuffer.getChannelData(0);
    if (arec.t0 == null) arec.t0 = e.playbackTime;
    arec.chunks.push(new Float32Array(x));
    let m = 0; for (let i = 0; i < x.length; i += 8) m = Math.max(m, Math.abs(x[i]));
    arec.level = Math.max(m, arec.level * 0.85);
  };
  src.connect(node); node.connect(mute); mute.connect(ctx.destination);
  // カウント（1小節）を入れてから、曲を鳴らしながら録る
  const keepCount = ui.countIn;
  if (!(ui.countIn > 0)) ui.countIn = 1;
  play();
  ui.countIn = keepCount;
  arec.seg = player.seg && { ...player.seg };
  arec.bar = barOf(srcTick(player.seg ? player.seg.tick : 0));
  document.body.classList.add('arecording');
  renderTracks();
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
  try { arec.src.disconnect(); arec.node.disconnect(); arec.mute.disconnect(); } catch (e) { /* もう外れている */ }
  arec.stream.getTracks().forEach((t) => t.stop());
  document.body.classList.remove('arecording');
  if (player.on && !fromStop) stop();
  const lane = arec.lane;
  const seg = arec.seg;
  const n = arec.chunks.reduce((a, c) => a + c.length, 0);
  if (!seg || arec.t0 == null || n < arec.sr * 0.3) { renderTracks(); toast('録音が短すぎました'); return; }
  const ctx = actx;
  // 時間のずれ：マイクから入るまでのおくれ（バッファ1つぶん）と、スピーカーから出るまでのおくれを引く
  const inLat = arec.bs / arec.sr;
  const outLat = (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
  // 録った音の i 番目は、曲の時間で seg.tick から (t0 - inLat - outLat - seg.time) + i/sr 秒の所
  const rel0 = arec.t0 - inLat - outLat - seg.time;
  const cut = Math.max(0, Math.round(-rel0 * arec.sr)); // カウントの間の音はすてる
  const len = n - cut;
  if (len < arec.sr * 0.3) { renderTracks(); toast('録音が短すぎました'); return; }
  const pcm = new Int16Array(len);
  let i = 0, j = 0;
  for (const c of arec.chunks) for (let q = 0; q < c.length; q++, i++) { if (i < cut) continue; pcm[j++] = Math.round(clamp(c[q], -1, 1) * 32767); }
  const k = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const startSec = absSec(seg.tick) + rel0 + cut / arec.sr;
  const b = barOf(srcTick(seg.tick));
  const off = startSec - absSec(playTickOf(barStart(b)));
  const dur = len / arec.sr;
  AudioStore.put(k, { sr: arec.sr, pcm }).catch(() => toast('録音を、この機械にしまえませんでした'));
  // すぐに鳴らせるように、読みこんだものとしておく
  const buf = ctx.createBuffer(1, len, arec.sr);
  const ch = buf.getChannelData(0);
  for (let q = 0; q < len; q++) ch[q] = pcm[q] / 32768;
  audioBufs.set(k, buf);
  audioPeaks.set(k, peaksOf(ch, arec.sr));
  arec.chunks = [];
  edit(() => {
    const L = audioLanes().find((x) => x.id === lane.id);
    if (!L) return;
    // 重なる前の録音は、新しい録音におきかえる（とり直し）
    const s0 = clipStartSec(L, { b, off });
    L.clips = (L.clips || []).filter((c) => { const a = clipStartSec(L, c); const bb = audioBufs.get(c.k); const z = a + (bb ? bb.duration : c.dur || 0); return z <= s0 || a >= s0 + dur; });
    L.clips.push({ k, b, off: Math.round(off * 1000) / 1000, dur: Math.round(dur * 100) / 100 });
  }, '録音');
  renderTracks();
  ovCacheKey = '';
  drawOverview();
  toast(`${b + 1}小節目から ${dur.toFixed(1)} 秒 録音しました。▶ で聞けます`);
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
  toast('録音トラックを入れました。「● 録音」をおすと、1小節のカウントのあと、曲を鳴らしながら録音します', 5000);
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
    const nClip = (lane.clips || []).length;
    const secs = (lane.clips || []).reduce((a, c) => a + (c.dur || 0), 0);
    d.innerHTML = `
      <div class="trow"><span class="ticon">${I('mic')}</span><span class="tname" title="${escapeHtml(lane.name)}">${escapeHtml(lane.name)}</span>
        <button class="mini arecb ${recNow ? 'on' : ''}" title="${recNow ? '録音を止める' : '1小節のカウントのあと、曲を鳴らしながら録音します（えらんだ小節から）'}">${recNow ? '■ 止める' : '● 録音'}</button>
        <button class="mini icon mute ${lane.mute ? 'on' : ''}" title="消音">消音</button>
        <button class="mini icon solo ${lane.solo ? 'on' : ''}" title="ソロ：この録音だけ鳴らす">ソロ</button>
        <details class="pop right tmenu"><summary class="mini icon" title="名前・ずれ・消す">${I('more')}</summary><div class="popbody menu-list">
          <button data-a="rename">${I('pencil')}名前を変える</button>
          <label class="srow" title="録音が曲より少しおくれて聞こえるときは、マイナスにします">ずれ <input type="range" class="aadj" min="-300" max="300" step="5" value="${+lane.adj || 0}"> <span class="aadjv">${+lane.adj || 0}ms</span></label>
          <label class="srow">左右 <input type="range" class="apan" min="-1" max="1" step="0.1" value="${+lane.pan || 0}"></label>
          <button data-a="undoClip" ${nClip ? '' : 'disabled'}>${I('undo')}さいごの録音を消す</button>
          <button data-a="clear" ${nClip ? '' : 'disabled'}>${I('trash')}録音をぜんぶ消す</button>
          <button data-a="del">${I('x')}このトラックを消す</button>
        </div></details>
      </div>
      <div class="arow2"><input type="range" class="avol" min="0" max="1.5" step="0.01" value="${+lane.vol || 0}" aria-label="音量" title="音量"><span class="muted small">${nClip ? `${nClip}つ・${secs.toFixed(1)}秒` : 'まだ録音なし'}</span>${recNow ? '<span class="alevel" title="マイクの音の大きさ"><i></i></span>' : ''}</div>`;
    const q = (s) => d.querySelector(s);
    q('.arecb').onclick = () => audioRecStart(lane);
    q('.mute').onclick = () => { edit(() => { lane.mute = !lane.mute; }, '消音'); renderTracks(); };
    q('.solo').onclick = () => { edit(() => { lane.solo = !lane.solo; }, 'ソロ'); renderTracks(); };
    const vol = q('.avol');
    let snap = null;
    vol.onpointerdown = vol.onfocus = () => { snap = snap || snapshot(); };
    vol.oninput = () => { lane.vol = +vol.value; if (AP.gains[lane.id]) AP.gains[lane.id].gain.value = laneAudible(lane) ? lane.vol : 0; };
    vol.onchange = () => { if (snap && snapshot() !== snap) pushUndo(snap, '録音の音量'); snap = null; changed(); };
    const adj = q('.aadj');
    adj.oninput = () => { lane.adj = +adj.value; q('.aadjv').textContent = lane.adj + 'ms'; };
    adj.onchange = () => { changed(); ovCacheKey = ''; drawOverview(); };
    const pan = q('.apan');
    pan.oninput = () => { lane.pan = +pan.value; };
    pan.onchange = () => changed();
    d.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => {
      const a = b.dataset.a;
      if (a === 'rename') { const nm = prompt('録音トラックの名前', lane.name); if (nm && nm.trim()) edit(() => { lane.name = nm.trim().slice(0, 30); }, '名前を変える'); }
      if (a === 'undoClip') edit(() => { lane.clips.pop(); }, 'さいごの録音を消す');
      if (a === 'clear' && confirm(`「${lane.name}」の録音をぜんぶ消しますか？（「もどす」でもどせます）`)) edit(() => { lane.clips = []; }, '録音を消す');
      if (a === 'del' && confirm(`録音トラック「${lane.name}」を消しますか？（「もどす」でもどせます）`)) edit(() => { song.audio.splice(li, 1); }, '録音トラックを消す');
      renderTracks(); ovCacheKey = ''; drawOverview();
    }));
    list.appendChild(d);
  });
}
// 曲の地図：録音トラックの行に、音の波の形を描く
function audioOvDraw(g, lane, y, rh, bw, sx, t0, t1) {
  g.fillStyle = '#e8590c';
  for (const c of lane.clips || []) {
    const pk = audioPeaks.get(c.k);
    if (!pk) { audioBufOf(c.k); continue; }
    const b = Math.min(c.b, song.bars - 1);
    const pt = playTickOf(barStart(b));
    const spt = Math.max(1e-6, absSec(pt + 1) - absSec(pt)); // 1tick の秒（この小節のテンポ）
    const startT = barStart(b) + ((c.off || 0) + (+lane.adj || 0) / 1000) / spt;
    const tPer = PEAK_SEC / spt;
    const x0 = OV_LW - sx;
    const xOf = (t) => { const bb = clamp(barOf(Math.max(0, t)), 0, song.bars - 1); return x0 + bb * bw + ((t - barStart(bb)) / barLen(bb)) * bw; };
    const mid = y + rh / 2;
    const amp = rh / 2 - 2;
    let px = -1;
    for (let j = 0; j < pk.length; j++) {
      const t = startT + j * tPer;
      if (t < t0 || t > t1) continue;
      const x = Math.round(xOf(t));
      if (x === px) continue;
      px = x;
      const h = Math.max(1, Math.min(1, pk[j] * 1.6) * amp);
      g.fillRect(x, mid - h, 1, h * 2);
    }
  }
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
    out[c.k] = { sr: v.sr, pcm16: btoa(bin) };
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
    await AudioStore.put(k, { sr: +v.sr, pcm }).catch(() => null);
    audioBufs.delete(k);
  }
}
