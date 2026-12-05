/* ============================================================
   声の道具（録音した歌・声に使う）
   12. 歌にハモリをつける：録音した歌から、3度上・3度下などの「もう1人の声」を作って、べつの録音トラックに重ねる
   13. 声を変える：高い声・低い声・リス・巨人・ロボット・電話・やまびこ
   どちらも、音程直し（garage4.js）と同じしくみ：声の高さを調べて、波を1つずつならべなおす
   ============================================================ */

// 声の波をならべなおす。ratio＝10ミリ秒ごとの「高さを何倍にするか」。stretch＝長さを何倍にするか（高さは変えない）
function vxPsola(chans, sr, f0, hopSec, ratio, stretch) {
  stretch = stretch || 1;
  const N = chans[0].length, F = f0.length;
  const No = Math.max(1, Math.round(N * stretch));
  const mono = new Float32Array(N);
  for (const c of chans) for (let i = 0; i < N; i++) mono[i] += c[i] / chans.length;
  const hop = hopSec * sr;
  const fAt = (t) => clamp(Math.round(t / hop), 0, F - 1);
  const Tdef = Math.round(sr / 200);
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
  const outs = chans.map(() => new Float32Array(No));
  const wsum = new Float32Array(No);
  let j = 0;
  for (let ts = 0; ts < No;) {
    const tin = ts / stretch;
    while (j + 1 < M && Math.abs(marks[(j + 1) * 2] - tin) <= Math.abs(marks[j * 2] - tin)) j++;
    while (j > 0 && Math.abs(marks[(j - 1) * 2] - tin) < Math.abs(marks[j * 2] - tin)) j--;
    const ta = marks[j * 2], T = marks[j * 2 + 1];
    const c0 = Math.round(ts);
    for (let k = -T; k < T; k++) {
      const si = ta + k, di = c0 + k;
      if (si < 0 || si >= N || di < 0 || di >= No) continue;
      const win = 0.5 * (1 + Math.cos((Math.PI * k) / T));
      wsum[di] += win;
      for (let c = 0; c < chans.length; c++) outs[c][di] += chans[c][si] * win;
    }
    const r = F && ratio ? ratio[fAt(tin)] || 1 : 1;
    ts += T / clamp(r, 0.25, 4);
  }
  for (let c = 0; c < chans.length; c++) { const d = outs[c]; for (let i = 0; i < No; i++) d[i] = wsum[i] > 0.05 ? d[i] / wsum[i] : (stretch === 1 ? chans[c][i] : 0); }
  return outs;
}
// 速さを変えて読みなおす（高さも声の太さもいっしょに変わる）。len＝できあがりの長さ
function vxResample(x, rate, len) {
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) { const p = i * rate, a = Math.floor(p), fr = p - a; out[i] = a + 1 < x.length ? x[a] * (1 - fr) + x[a + 1] * fr : a < x.length ? x[a] : 0; }
  return out;
}
function vxMono(chans) { const N = chans[0].length, m = new Float32Array(N); for (const c of chans) for (let i = 0; i < N; i++) m[i] += c[i] / chans.length; return m; }
function vxSmooth(ratio) { const F = ratio.length; for (let f = 1; f < F; f++) ratio[f] = ratio[f - 1] * 0.6 + ratio[f] * 0.4; for (let f = F - 2; f >= 0; f--) ratio[f] = ratio[f + 1] * 0.3 + ratio[f] * 0.7; return ratio; }

/* ---------- 12. ハモリ ---------- */
const VX_HARM = {
  up3: { name: '3度上', tip: 'メロディの少し上で、明るくよりそう', deg: 2 },
  down3: { name: '3度下', tip: 'メロディの少し下で、あたたかく支える', deg: -2 },
  down6: { name: '6度下', tip: '3度上を1オクターブ下げた、おちついたハモリ', deg: -5 },
  up5: { name: '5度上', tip: '力づよく、ロックのコーラスのように', deg: 4 },
  oct: { name: '1オクターブ下', tip: '同じメロディを低い声で重ねて、太くする', semi: -12 },
};
const vxH = { kind: 'up3', chord: true, vol: 0.6 };
// 音階の音（MIDI）を、音階の中で deg こ動かす
function vxScaleMove(m, deg, steps, key) {
  const pc = (((m - key) % 12) + 12) % 12;
  let i = steps.indexOf(pc);
  if (i < 0) { let bd = 99; steps.forEach((s, k) => { const d = Math.min(Math.abs(s - pc), 12 - Math.abs(s - pc)); if (d < bd) { bd = d; i = k; } }); }
  const base = m - pc + 0; // その音のオクターブの主音からの高さ
  const j = i + deg, n = steps.length;
  return base + Math.floor(j / n) * 12 + steps[((j % n) + n) % n];
}
// o＝{ kind, chord（コードの音に合わせる）, chordAt(秒) → コード }
function vxHarmony(chans, sr, o) {
  const mono = vxMono(chans);
  const { f0, hopSec } = gbPitchTrack(mono, sr);
  const F = f0.length;
  const K = VX_HARM[o.kind] || VX_HARM.up3;
  const key = ((song.key % 12) + 12) % 12, steps = (SCALES[song.scale] || SCALES.major).steps;
  const pcs = new Set(steps.map((s) => (s + key) % 12));
  const near = (m) => { let b = Math.round(m), bd = 99; for (let p = Math.floor(m) - 6; p <= Math.ceil(m) + 6; p++) if (pcs.has(((p % 12) + 12) % 12) && Math.abs(p - m) < bd) { bd = Math.abs(p - m); b = p; } return b; };
  const ratio = new Float32Array(F).fill(1);
  let prev = null, voiced = 0, lastT = -1, chord = null;
  const w = [];
  const notes = new Map();
  for (let f = 0; f < F; f++) {
    if (!(f0[f] > 0)) { prev = null; continue; }
    const m = 69 + 12 * Math.log2(f0[f] / 440);
    w.length = 0;
    for (let k = -5; k <= 5; k++) if (f0[f + k] > 0) w.push(69 + 12 * Math.log2(f0[f + k] / 440));
    w.sort((p, q) => p - q);
    const med = w[w.length >> 1];
    let t = near(med);
    if (prev != null && t !== prev && Math.abs(med - prev) < Math.abs(med - t) + 0.25) t = prev;
    prev = t;
    let h;
    if (K.semi != null) h = t + K.semi;
    else {
      h = vxScaleMove(t, K.deg, steps, key);
      // コードの音でなければ、となりの音階の音（コードの音）にかえる
      if (o.chord && o.chordAt) {
        if (f - lastT >= 10 || !chord) { chord = o.chordAt(f * hopSec); lastT = f; }
        if (chord) {
          const tones = new Set((CHORD_Q[chord.q] || CHORD_Q.M).iv.map((x) => (chord.r + x) % 12));
          const isTone = (p) => tones.has(((p % 12) + 12) % 12);
          if (!isTone(h)) { const a = vxScaleMove(t, K.deg + (K.deg > 0 ? 1 : -1), steps, key), b = vxScaleMove(t, K.deg - (K.deg > 0 ? 1 : -1), steps, key); if (isTone(a) && a !== t) h = a; else if (isTone(b) && b !== t) h = b; }
        }
      }
    }
    notes.set(h, (notes.get(h) || 0) + 1);
    voiced++;
    // 歌のゆれ（ビブラートなど）はそのままに、ねらった音との差のぶんだけ動かす
    ratio[f] = Math.pow(2, (h - t) / 12) * Math.pow(2, (t - m) / 12 * 0.5);
  }
  vxSmooth(ratio);
  return { chans: vxPsola(chans, sr, f0, hopSec, ratio, 1), voiced, notes };
}

/* ---------- 13. 声を変える ---------- */
const VX_FX = {
  high: { name: '高い声', tip: '声の感じはそのまま、高さだけ上げる', semi: 5 },
  low: { name: '低い声', tip: '声の感じはそのまま、高さだけ下げる', semi: -5 },
  chip: { name: 'リス', tip: '小さな生きもののような、かわいい声', rate: 1.5 },
  giant: { name: '巨人', tip: '大きな生きもののような、太い声', rate: 0.72 },
  robot: { name: 'ロボット', tip: '高さがずっと同じの、機械の声' },
  phone: { name: '電話', tip: '電話や古いラジオごしの声' },
  echo: { name: 'やまびこ', tip: '声が山にはね返ってくる' },
};
function vxVoiceFx(chans, sr, kind) {
  const K = VX_FX[kind];
  const N = chans[0].length;
  if (!K) return chans;
  if (kind === 'phone') {
    // 300〜3000Hz だけを通して、少しひずませる
    return chans.map((x) => {
      const y = new Float32Array(N);
      const a1 = Math.exp((-2 * Math.PI * 350) / sr), a2 = Math.exp((-2 * Math.PI * 2800) / sr);
      let lo = 0, lo2 = 0, lp = 0, lp2 = 0;
      for (let i = 0; i < N; i++) { lo = a1 * lo + (1 - a1) * x[i]; const h1 = x[i] - lo; lo2 = a1 * lo2 + (1 - a1) * h1; const hp = h1 - lo2; lp = a2 * lp + (1 - a2) * hp; lp2 = a2 * lp2 + (1 - a2) * lp; y[i] = Math.tanh(lp2 * 3.2) * 0.6; }
      return y;
    });
  }
  if (kind === 'echo') {
    const d = Math.round(sr * 0.32);
    return chans.map((x) => { const y = new Float32Array(N); for (let i = 0; i < N; i++) y[i] = x[i] * 0.85 + (i >= d ? y[i - d] * 0.45 : 0); return y; });
  }
  const mono = vxMono(chans);
  const { f0, hopSec } = gbPitchTrack(mono, sr);
  const F = f0.length;
  if (kind === 'robot') {
    const v = Array.from(f0).filter((x) => x > 0).sort((a, b) => a - b);
    const target = v.length ? clamp(v[v.length >> 1], 90, 300) : 150;
    const ratio = new Float32Array(F).fill(1);
    for (let f = 0; f < F; f++) if (f0[f] > 0) ratio[f] = target / f0[f];
    const out = vxPsola(chans, sr, f0, hopSec, ratio, 1);
    // 少しだけ金属っぽいひびきを足す
    const d = Math.round(sr / (target * 2));
    return out.map((x) => { const y = new Float32Array(N); for (let i = 0; i < N; i++) y[i] = (x[i] + (i >= d ? x[i - d] * 0.6 : 0)) * 0.7; return y; });
  }
  if (K.semi != null) { const ratio = new Float32Array(F).fill(Math.pow(2, K.semi / 12)); return vxPsola(chans, sr, f0, hopSec, ratio, 1); }
  // リス・巨人：長さをのばして（ちぢめて）から、速さを変えて読みなおす → 長さは同じで、高さと声の太さが変わる
  const long = vxPsola(chans, sr, f0, hopSec, null, K.rate);
  return long.map((x) => vxResample(x, K.rate, N));
}

/* ---------- 画面 ---------- */
function vxClips() { const lanes = typeof audioLanes === 'function' ? audioLanes() : []; return lanes.flatMap((L) => (L.clips || []).filter((q) => !q.alt).map((c) => ({ L, c }))); }
function vxPick() {
  const all = vxClips();
  const c = typeof aeClip === 'function' && typeof AE !== 'undefined' && AE.open ? aeClip() : null;
  return { all, idx: Math.max(0, all.findIndex((x) => x.c === c)) };
}
function vxChans(buf) { const ch = []; for (let i = 0; i < buf.numberOfChannels; i++) ch.push(buf.getChannelData(i)); return ch; }
function vxStore(chans, sr) {
  const n = chans[0].length, nch = chans.length;
  const pcm = new Int16Array(n * nch);
  for (let ch = 0; ch < nch; ch++) for (let i = 0; i < n; i++) pcm[i * nch + ch] = Math.round(clamp(chans[ch][i], -1, 1) * 32767);
  const k = newAudioKey();
  AudioStore.put(k, { sr, pcm, ch: nch }).catch(() => toast('作った音を、この機械にしまえませんでした'));
  rememberBuf(k, bufFromPcm(pcm, sr, nch));
  return k;
}
function vxRefresh() { if (typeof aeAfter === 'function' && typeof AE !== 'undefined' && AE.open) aeAfter(); else { renderTracks(); if (typeof ovCacheKey !== 'undefined') ovCacheKey = ''; if (typeof drawOverview === 'function') drawOverview(); } }
let vxSrc = null;
function vxStop() { if (vxSrc) { try { vxSrc.stop(); } catch (e) { /* もう止まっている */ } vxSrc = null; } }
// ためしに聞く（はじめの8秒まで）
function vxAudition(chans, sr, mix) {
  vxStop();
  const ctx = ensureAudio();
  const n = Math.min(chans[0].length, Math.round(sr * 8));
  const buf = ctx.createBuffer(chans.length, n, sr);
  for (let c = 0; c < chans.length; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) d[i] = chans[c][i] + (mix ? mix.chans[Math.min(c, mix.chans.length - 1)][i] * mix.vol : 0); }
  const s = ctx.createBufferSource(); s.buffer = buf; s.connect(previewOut); s.start();
  vxSrc = s;
  s.onended = () => { if (vxSrc === s) vxSrc = null; };
}
const vxClipOpts = (all, idx) => all.map((x, i) => `<option value="${i}" ${i === idx ? 'selected' : ''}>${escapeHtml(x.L.name || '録音')}：${x.c.b + 1}小節目から（${cLen(x.c).toFixed(1)}秒）</option>`).join('');
async function vxLoad(x) {
  const buf = await audioBufOf(x.c.k);
  if (!buf) { toast('録音の音が見つかりません'); return null; }
  if (buf.duration > 300) { toast('長すぎます（5分まで）。「✂ 分ける」で短くしてからためしてね'); return null; }
  return buf;
}
// ハモリを作る（x＝{ L, c }）→ { chans, sr, voiced }
async function vxHarmMake(x) {
  const buf = await vxLoad(x);
  if (!buf) return null;
  const start = clipStartSec(x.L, x.c) - cTs(x.c);
  const chordAt = (sec) => { const t = tickAtSec(Math.max(0, start + sec)); const st = typeof srcTick === 'function' ? srcTick(t) : t; const b = clamp(barOf(Math.min(st, totalTicks() - 1)), 0, song.bars - 1); return gbChordAt(b, Math.max(0, st - barStart(b))); };
  const r = vxHarmony(vxChans(buf), buf.sampleRate, { kind: vxH.kind, chord: vxH.chord, chordAt });
  return { ...r, sr: buf.sampleRate, src: vxChans(buf) };
}
function vxHarmApply(x, r) {
  if (audioLanes().length >= 8 && !audioLanes().some((L) => L.vxHarm)) { toast('録音トラックは8つまでです。使っていない録音トラックを消してからためしてね'); return false; }
  const k = vxStore(r.chans, r.sr);
  edit(() => {
    let L = song.audio.find((q) => q.vxHarm && q !== x.L);
    if (!L) { L = { id: 'au' + Date.now().toString(36), name: 'ハモリ', vol: vxH.vol, mute: false, solo: false, adj: +x.L.adj || 0, clips: [], vxHarm: 1 }; song.audio.push(L); }
    // 同じ所に前のハモリがあれば、入れかえる
    L.clips = L.clips.filter((q) => !(q.b === x.c.b && Math.abs((q.off || 0) - (x.c.off || 0)) < 0.01));
    const c2 = { ...JSON.parse(JSON.stringify(x.c)), k };
    delete c2.alt;
    L.clips.push(c2);
  }, 'ハモリをつける');
  vxRefresh();
  return true;
}
function vxHarmOpen() {
  const { all, idx } = vxPick();
  if (!all.length) return toast('録音がありません。「追加」→「録音トラック」で、歌を録音してからためしてね');
  let dlg = $('#dlgHarm');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlgHarm'; dlg.className = 'dlg small gbdlg'; document.body.appendChild(dlg); dlg.addEventListener('close', vxStop); }
  const K = VX_HARM[vxH.kind];
  dlg.innerHTML = `<h3>歌にハモリをつける</h3>
    <p class="muted small">録音した歌から「もう1人の声」を作って、べつの録音トラックに重ねます。1人の声（または1本の楽器）の録音に使えます。伴奏がいっしょに入った録音には使えません。</p>
    <div class="sub">もとの歌</div><select id="vxHClip">${vxClipOpts(all, idx)}</select>
    <div class="sub">ハモリの高さ</div><div class="seg gbwrap" id="vxHKind">${Object.entries(VX_HARM).map(([k, v]) => `<button class="mini ${vxH.kind === k ? 'on' : ''}" data-v="${k}" title="${v.tip}">${v.name}</button>`).join('')}</div>
    <p class="muted small">${K.tip}</p>
    ${K.semi == null ? `<label class="chk small"><input type="checkbox" id="vxHChord" ${vxH.chord ? 'checked' : ''}> コードに合わせる（にごる所は、となりの音にかえる）</label>` : ''}
    <div class="sub">ハモリの大きさ</div><div class="seg" id="vxHVol">${[[0.4, '小さめ'], [0.6, 'ふつう'], [0.85, '大きめ']].map(([v, nm]) => `<button class="mini ${Math.abs(vxH.vol - v) < 0.01 ? 'on' : ''}" data-v="${v}">${nm}</button>`).join('')}</div>
    <p class="muted small" id="vxHMsg"></p>
    <div class="btnrow" style="margin-top:12px"><button class="mini" id="vxHTry" title="もとの歌とハモリを重ねて、はじめの8秒を聞きます">▶ ためしに聞く</button><span style="flex:1"></span><button class="mini accent" id="vxHGo">ハモリを作る</button><button class="mini" id="vxHClose">とじる</button></div>`;
  const msg = dlg.querySelector('#vxHMsg');
  const cur = () => all[+dlg.querySelector('#vxHClip').value];
  dlg.querySelectorAll('#vxHKind [data-v]').forEach((b) => (b.onclick = () => { vxH.kind = b.dataset.v; vxHarmOpen(); }));
  dlg.querySelectorAll('#vxHVol [data-v]').forEach((b) => (b.onclick = () => { vxH.vol = +b.dataset.v; vxHarmOpen(); }));
  const ck = dlg.querySelector('#vxHChord');
  if (ck) ck.onchange = () => { vxH.chord = ck.checked; };
  const make = async () => { msg.textContent = 'ハモリを作っています…'; await new Promise((res) => setTimeout(res, 30)); const r = await vxHarmMake(cur()); if (!r) { msg.textContent = ''; return null; } if (!r.voiced) { msg.textContent = '声（音の高さ）を見つけられませんでした。和音や、まわりの音が大きい録音には使えません'; return null; } msg.textContent = ''; return r; };
  dlg.querySelector('#vxHTry').onclick = async () => { if (vxSrc) { vxStop(); return; } if (player.on) stop(); const r = await make(); if (r) vxAudition(r.src, r.sr, { chans: r.chans, vol: vxH.vol }); };
  dlg.querySelector('#vxHGo').onclick = async () => { vxStop(); const x = cur(); const r = await make(); if (r && vxHarmApply(x, r)) { dlg.close(); toast('「ハモリ」の録音トラックを作りました。大きさは、そのトラックの音量で変えられます。「元に戻す」で消せます', 5000); } };
  dlg.querySelector('#vxHClose').onclick = () => dlg.close();
  if (!dlg.open) dlg.showModal();
}

const vxF = { kind: 'chip' };
async function vxFxApply(x, kind) {
  const buf = await vxLoad(x);
  if (!buf) return false;
  const out = vxVoiceFx(vxChans(buf), buf.sampleRate, kind);
  const k = vxStore(out, buf.sampleRate);
  edit(() => { x.c.k = k; }, '声を変える');
  vxRefresh();
  return true;
}
function vxFxOpen() {
  const { all, idx } = vxPick();
  if (!all.length) return toast('録音がありません。「追加」→「録音トラック」で、声を録音してからためしてね');
  let dlg = $('#dlgVoiceFx');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlgVoiceFx'; dlg.className = 'dlg small gbdlg'; document.body.appendChild(dlg); dlg.addEventListener('close', vxStop); }
  dlg.innerHTML = `<h3>声を変える</h3>
    <p class="muted small">録音した声を、べつの声に変えます。「元に戻す」で、変える前の声にもどせます。</p>
    <div class="sub">変える録音</div><select id="vxFClip">${vxClipOpts(all, idx)}</select>
    <div class="sub">どんな声に</div><div class="seg gbwrap" id="vxFKind">${Object.entries(VX_FX).map(([k, v]) => `<button class="mini ${vxF.kind === k ? 'on' : ''}" data-v="${k}" title="${v.tip}">${v.name}</button>`).join('')}</div>
    <p class="muted small">${VX_FX[vxF.kind].tip}</p>
    <p class="muted small" id="vxFMsg"></p>
    <div class="btnrow" style="margin-top:12px"><button class="mini" id="vxFTry" title="変えた声の、はじめの8秒を聞きます">▶ ためしに聞く</button><span style="flex:1"></span><button class="mini accent" id="vxFGo">この声にする</button><button class="mini" id="vxFClose">とじる</button></div>`;
  const msg = dlg.querySelector('#vxFMsg');
  const cur = () => all[+dlg.querySelector('#vxFClip').value];
  dlg.querySelectorAll('#vxFKind [data-v]').forEach((b) => (b.onclick = () => { vxStop(); vxF.kind = b.dataset.v; vxFxOpen(); }));
  dlg.querySelector('#vxFTry').onclick = async () => {
    if (vxSrc) { vxStop(); return; }
    if (player.on) stop();
    msg.textContent = '声を変えています…'; await new Promise((res) => setTimeout(res, 30));
    const buf = await vxLoad(cur()); msg.textContent = '';
    if (!buf) return;
    // ためし聞きは、はじめの8秒だけ作る
    const n = Math.min(buf.length, Math.round(buf.sampleRate * 8));
    vxAudition(vxVoiceFx(vxChans(buf).map((c) => c.subarray(0, n)), buf.sampleRate, vxF.kind), buf.sampleRate);
  };
  dlg.querySelector('#vxFGo').onclick = async () => { vxStop(); msg.textContent = '声を変えています…'; await new Promise((res) => setTimeout(res, 30)); if (await vxFxApply(cur(), vxF.kind)) { dlg.close(); toast(`「${VX_FX[vxF.kind].name}」の声にしました。「元に戻す」で、もとの声にもどせます`, 4500); } else msg.textContent = ''; };
  dlg.querySelector('#vxFClose').onclick = () => dlg.close();
  if (!dlg.open) dlg.showModal();
}
GB_CMDS.push(['歌にハモリをつける（録音した歌から、もう1人の声を作る）', 'harmony harmonize vocal chorus ハモリ ハーモニー コーラス 歌 声 3度 重ねる', () => vxHarmOpen()]);
GB_CMDS.push(['声を変える（高い声・低い声・リス・巨人・ロボット・電話）', 'voice changer robot chipmunk pitch ボイスチェンジャー 声 変える ロボット 電話 高い 低い', () => vxFxOpen()]);
gbBtn('btnHarm', vxHarmOpen);
gbBtn('btnVoiceFx', vxFxOpen);
