/* ============================================================
   らくらく曲づくりの道具 その4
   8. 歌の音程直し：録音した歌（1人の声・1本の楽器）の音程のずれを、音階の音に近づける
   9. 曲のおわりのフェードアウト：曲ぜんたいが、だんだん小さくなって終わる
   ============================================================ */
/* ---------- 8. 音程直し ----------
   ・声の高さを 10ミリ秒ごとに調べる（YIN という方法。速くするために、音を間引いてから調べる）
   ・それぞれの所で、いちばん近い音階の音をねらう（ビブラートで行ったり来たりしないように、ならしてから決める）
   ・声の波を1つずつ切りとって、間かくを変えてならべなおす（PSOLA という方法。声の質は変えずに、高さだけ変える） */
function gbPitchTrack(x, sr) {
  const D = Math.max(1, Math.round(sr / 11025));
  const n = Math.floor(x.length / D);
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < D; k++) s += x[i * D + k]; y[i] = s / D; }
  const fs = sr / D;
  const hop = Math.round(fs * 0.01), W = 512;
  const tMin = Math.floor(fs / 900), tMax = Math.min(W - 2, Math.ceil(fs / 70));
  const frames = Math.max(0, Math.floor((n - W - tMax) / hop));
  const f0 = new Float32Array(frames); // 0＝声なし
  const d = new Float32Array(tMax + 2);
  for (let f = 0; f < frames; f++) {
    const o = f * hop;
    let rms = 0;
    for (let i = 0; i < W; i++) rms += y[o + i] * y[o + i];
    rms = Math.sqrt(rms / W);
    if (rms < 0.01) continue;
    let run = 0, best = -1;
    d[0] = 1;
    for (let tau = 1; tau <= tMax + 1; tau++) {
      let s = 0;
      for (let i = 0; i < W; i += 2) { const a = y[o + i] - y[o + i + tau]; s += a * a; }
      run += s;
      d[tau] = run > 0 ? (s * tau) / run : 1;
    }
    for (let tau = tMin; tau <= tMax; tau++) if (d[tau] < 0.15 && d[tau] <= d[tau + 1]) { best = tau; break; }
    if (best < 0) continue;
    const a = d[best - 1], b = d[best], c = d[best + 1];
    const den = a + c - 2 * b;
    const tau = best + (den > 0 ? clamp((a - c) / (2 * den), -0.5, 0.5) : 0);
    f0[f] = fs / tau;
  }
  // とびはねた所をならす（5つのまん中の値）
  const out = new Float32Array(frames);
  const w = [];
  for (let f = 0; f < frames; f++) {
    if (!f0[f]) continue;
    w.length = 0;
    for (let k = -2; k <= 2; k++) if (f0[f + k] > 0) w.push(f0[f + k]);
    w.sort((p, q) => p - q);
    out[f] = w[w.length >> 1];
  }
  return { f0: out, hopSec: hop / fs };
}
// o＝{ strength 0〜1, pcs＝ねらう音（0〜11 の集まり。なければ半音ぜんぶ） }
function gbTuneBuffer(chans, sr, o) {
  const N = chans[0].length;
  const mono = new Float32Array(N);
  for (const c of chans) for (let i = 0; i < N; i++) mono[i] += c[i] / chans.length;
  const { f0, hopSec } = gbPitchTrack(mono, sr);
  const F = f0.length;
  const midi = new Float32Array(F), ratio = new Float32Array(F).fill(1);
  for (let f = 0; f < F; f++) midi[f] = f0[f] > 0 ? 69 + 12 * Math.log2(f0[f] / 440) : 0;
  const pcs = o.pcs && o.pcs.size ? o.pcs : null;
  const near = (m) => { if (!pcs) return Math.round(m); let b = Math.round(m), bd = 99; for (let p = Math.floor(m) - 6; p <= Math.ceil(m) + 6; p++) if (pcs.has(((p % 12) + 12) % 12) && Math.abs(p - m) < bd) { bd = Math.abs(p - m); b = p; } return b; };
  // ねらう音：前後 0.1秒をならした高さから決める。前の音からあまり変わらなければ、前と同じ音のまま
  let prev = null, fixed = 0, sumAbs = 0, voiced = 0;
  const w = [];
  for (let f = 0; f < F; f++) {
    if (!midi[f]) { prev = null; continue; }
    w.length = 0;
    for (let k = -5; k <= 5; k++) if (midi[f + k]) w.push(midi[f + k]);
    w.sort((p, q) => p - q);
    const m = w[w.length >> 1];
    let t = near(m);
    if (prev != null && t !== prev && Math.abs(m - prev) < Math.abs(m - t) + 0.25) t = prev;
    prev = t;
    const dev = t - midi[f];
    voiced++; sumAbs += Math.abs(dev);
    if (Math.abs(dev) > 0.08) fixed++;
    ratio[f] = Math.pow(2, (clamp(dev, -3, 3) * o.strength) / 12);
  }
  // 直す量を、なめらかに変える（急に変えると、ロボットのような声になる）
  for (let f = 1; f < F; f++) ratio[f] = ratio[f - 1] * 0.6 + ratio[f] * 0.4;
  for (let f = F - 2; f >= 0; f--) ratio[f] = ratio[f + 1] * 0.3 + ratio[f] * 0.7;
  const hop = hopSec * sr;
  const fAt = (t) => clamp(Math.round(t / hop), 0, F - 1);
  const Tdef = Math.round(sr / 200);
  // 波の山のしるし（声のある所は1周期ごと。山に合わせる）
  const marks = [];
  for (let t = 0; t < N;) {
    const f = F ? fAt(t) : 0;
    const v = F && f0[f] > 0;
    const T = v ? clamp(Math.round(sr / f0[f]), 16, Math.round(sr / 60)) : Tdef;
    let at = t;
    if (v && marks.length) { const r = Math.round(T * 0.2); let bm = -1; for (let i = Math.max(0, t - r); i <= Math.min(N - 1, t + r); i++) if (mono[i] > bm) { bm = mono[i]; at = i; } }
    marks.push(at, T);
    t = at + T;
  }
  const M = marks.length / 2;
  const outs = chans.map(() => new Float32Array(N));
  const wsum = new Float32Array(N);
  let j = 0;
  for (let ts = 0; ts < N;) {
    while (j + 1 < M && Math.abs(marks[(j + 1) * 2] - ts) <= Math.abs(marks[j * 2] - ts)) j++;
    const ta = marks[j * 2], T = marks[j * 2 + 1];
    const c0 = Math.round(ts);
    for (let k = -T; k < T; k++) {
      const si = ta + k, di = c0 + k;
      if (si < 0 || si >= N || di < 0 || di >= N) continue;
      const win = 0.5 * (1 + Math.cos((Math.PI * k) / T));
      wsum[di] += win;
      for (let c = 0; c < chans.length; c++) outs[c][di] += chans[c][si] * win;
    }
    const r = F ? ratio[fAt(ts)] : 1;
    ts += T / r;
  }
  for (let c = 0; c < chans.length; c++) { const d = outs[c]; for (let i = 0; i < N; i++) d[i] = wsum[i] > 0.05 ? d[i] / wsum[i] : chans[c][i]; }
  return { chans: outs, voiced, fixed, cents: voiced ? Math.round((sumAbs / voiced) * 100) : 0 };
}
const gbTn = { strength: 0.85, scale: 'key' };
async function gbTuneClip(lane, c) {
  const buf = await audioBufOf(c.k);
  if (!buf) return toast('録音の音が見つかりません');
  if (buf.duration > 300) return toast('長すぎます（5分まで）。「✂ 分ける」で短くしてからためしてね');
  const chans = [];
  for (let i = 0; i < buf.numberOfChannels; i++) chans.push(buf.getChannelData(i));
  const k0 = ((song.key % 12) + 12) % 12;
  const pcs = gbTn.scale === 'key' ? new Set((SCALES[song.scale] || SCALES.major).steps.map((x) => (x + k0) % 12)) : null;
  toast('音程を直しています…');
  await new Promise((res) => setTimeout(res, 30));
  const r = gbTuneBuffer(chans, buf.sampleRate, { strength: gbTn.strength, pcs });
  if (!r.voiced) return toast('声（音の高さ）を見つけられませんでした。和音や、まわりの音が大きい録音は直せません');
  const n = r.chans[0].length, nch = r.chans.length;
  const pcm = new Int16Array(n * nch);
  for (let ch = 0; ch < nch; ch++) for (let i = 0; i < n; i++) pcm[i * nch + ch] = Math.round(clamp(r.chans[ch][i], -1, 1) * 32767);
  const k = newAudioKey();
  AudioStore.put(k, { sr: buf.sampleRate, pcm, ch: nch }).catch(() => toast('直した音を、この機械にしまえませんでした'));
  rememberBuf(k, bufFromPcm(pcm, buf.sampleRate, nch));
  edit(() => { c.k = k; }, '音程を直す');
  if (typeof aeAfter === 'function' && AE.open) aeAfter(); else { renderTracks(); ovCacheKey = ''; drawOverview(); }
  toast(`音程を直しました（平均 ${r.cents} セントのずれ）。「元に戻す」で、直す前の声にもどせます`, 4500);
  return r;
}
function gbTuneOpen() {
  const lanes = typeof audioLanes === 'function' ? audioLanes() : [];
  let L = typeof aeLane === 'function' ? aeLane() : null, c = typeof aeClip === 'function' ? aeClip() : null;
  if (!c) { L = lanes.find((x) => (x.clips || []).some((q) => !q.alt)); c = L && L.clips.find((q) => !q.alt); }
  if (!c) return toast('録音がありません。「追加」→「録音トラック」で、歌を録音してからためしてね');
  let dlg = $('#dlgTune');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlgTune'; dlg.className = 'dlg small gbdlg'; document.body.appendChild(dlg); }
  const all = lanes.flatMap((x) => (x.clips || []).filter((q) => !q.alt).map((q) => ({ L: x, c: q })));
  const idx = Math.max(0, all.findIndex((x) => x.c === c));
  const seg = (key, list) => `<div class="seg" data-k="${key}">${list.map(([v, nm]) => `<button class="mini ${String(gbTn[key]) === String(v) ? 'on' : ''}" data-v="${v}">${nm}</button>`).join('')}</div>`;
  dlg.innerHTML = `<h3>歌の音程を直す</h3>
    <p class="muted small">録音した歌の、音程のずれを直します。1人の声や、1本の楽器（リコーダーなど）の録音に使えます。和音や、伴奏がいっしょに入った録音は直せません。</p>
    <div class="sub">直す録音</div><select id="gbTnClip">${all.map((x, i) => `<option value="${i}" ${i === idx ? 'selected' : ''}>${escapeHtml(x.L.name || '録音')}：${x.c.b + 1}小節目から（${(typeof cLen === 'function' ? cLen(x.c) : +x.c.dur || 0).toFixed(1)}秒）</option>`).join('')}</select>
    <div class="sub">直す強さ</div>${seg('strength', [[0.5, 'やさしく（自然）'], [0.85, 'ふつう'], [1, 'きっちり']])}
    <div class="sub">合わせる音</div>${seg('scale', [['key', 'この曲の音階'], ['all', '半音ぜんぶ']])}
    <div class="btnrow" style="margin-top:12px"><span style="flex:1"></span><button class="mini accent" id="gbTnGo">直す</button><button class="mini" id="gbTnClose">とじる</button></div>`;
  dlg.querySelectorAll('[data-k] [data-v]').forEach((b) => (b.onclick = () => { const k = b.parentNode.dataset.k; gbTn[k] = k === 'strength' ? +b.dataset.v : b.dataset.v; b.parentNode.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); }));
  dlg.querySelector('#gbTnGo').onclick = async () => { const x = all[+dlg.querySelector('#gbTnClip').value]; dlg.close(); if (x) await gbTuneClip(x.L, x.c); };
  dlg.querySelector('#gbTnClose').onclick = () => dlg.close();
  if (!dlg.open) dlg.showModal();
}

/* ---------- 9. フェードアウト：song.fadeOut＝おわりの何小節で消えていくか（0＝なし） ---------- */
// フェードのはじまりとおわり（再生の順番でのティック）
function gbFadeRange() {
  const n = Math.round(+song.fadeOut || 0);
  if (!(n > 0)) return null;
  const ps = playStarts();
  const bars = ps.length - 1;
  if (bars < 1) return null;
  return [ps[Math.max(0, bars - Math.min(n, bars))], playTotal()];
}
// 再生中：いまの場所に合わせて、全体の音量を下げていく（app.js の tickBody から呼ばれる）
function fadeLive() {
  const g = player.graph;
  if (!g || !g.out) return;
  const r = !(ui.loopOn && ui.loopRange) && gbFadeRange();
  const t = r ? playheadPlay() : null;
  if (!r || t == null || t < r[0]) { if (g._fade) { g._fade = false; g.out.gain.setTargetAtTime(song.master, actx.currentTime, 0.03); } return; }
  const a = absSec(r[0]), z = absSec(r[1]);
  const k = clamp(1 - (absSec(t) - a) / Math.max(0.05, z - a), 0, 1);
  g._fade = true;
  g.out.gain.setTargetAtTime(song.master * k * k, actx.currentTime, 0.04);
}
// 書き出すとき
function fadeOffline(graph, ra, rz, off) {
  const r = gbFadeRange();
  if (!r || rz < r[1]) return;
  const a = 0.05 + absSec(Math.max(r[0], ra)) - off, z = 0.05 + absSec(r[1]) - off;
  if (z <= a) return;
  const curve = new Float32Array(32);
  for (let i = 0; i < 32; i++) { const k = 1 - i / 31; curve[i] = song.master * k * k; }
  graph.out.gain.setValueAtTime(song.master, Math.max(0, a));
  graph.out.gain.setValueCurveAtTime(curve, Math.max(0, a), z - a);
}
function gbFadeOpen() {
  let dlg = $('#dlgFade');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlgFade'; dlg.className = 'dlg small gbdlg'; document.body.appendChild(dlg); }
  const cur = Math.round(+song.fadeOut || 0);
  dlg.innerHTML = `<h3>曲のおわりのフェードアウト</h3>
    <p class="muted small">曲のおわりで、ぜんたいの音がだんだん小さくなって消えていきます。再生するときも、音声ファイル（WAV・MP3）に書き出すときも、同じように消えます。</p>
    <div class="seg" id="gbFadeSeg">${[[0, 'なし'], [1, 'おわりの1小節'], [2, '2小節'], [4, '4小節'], [8, '8小節']].map(([v, nm]) => `<button class="mini ${cur === v ? 'on' : ''}" data-v="${v}">${nm}</button>`).join('')}</div>
    <div class="btnrow" style="margin-top:12px"><button class="mini" id="gbFadeTry" title="フェードの少し前から聞いてみる">▶ おわりを聞く</button><span style="flex:1"></span><button class="mini accent" id="gbFadeClose">とじる</button></div>`;
  dlg.querySelectorAll('#gbFadeSeg [data-v]').forEach((b) => (b.onclick = () => { const v = +b.dataset.v; edit(() => { if (v) song.fadeOut = v; else delete song.fadeOut; }, 'フェードアウト'); gbFadeOpen(); }));
  dlg.querySelector('#gbFadeTry').onclick = () => { if (player.on) stop(); const n = Math.max(1, Math.round(+song.fadeOut || 0)); ui.startTick = barStart(Math.max(0, song.bars - n - 1)); play(); };
  dlg.querySelector('#gbFadeClose').onclick = () => dlg.close();
  if (!dlg.open) dlg.showModal();
}
GB_CMDS.push(['歌の音程を直す（録音した声のずれを直す）', 'pitch correction autotune tune vocal 音程 補正 直す 歌 声 オートチューン ガレージバンド', () => gbTuneOpen()]);
GB_CMDS.push(['曲のおわりのフェードアウト', 'fade out フェードアウト だんだん小さく おわり', () => gbFadeOpen()]);
gbBtn('btnTune', gbTuneOpen);
gbBtn('btnFade', gbFadeOpen);
