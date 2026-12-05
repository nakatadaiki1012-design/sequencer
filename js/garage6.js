/* ============================================================
   らくらく曲づくりの道具（つづき）
   14. じぶんのシンセ：波の形・明るさ・のび方のつまみで、オリジナルの音色を作る（楽器「じぶんのシンセ」として使える）
       song.synth = { wave, voices, det, sub, cut, res, env, a, d, s, r, vib }
   15. アルペジエーター：コードをおすだけで、音が自動でパラパラ動く。曲のコードに合わせてトラックにもできる
   ============================================================ */

/* ---------- 14. じぶんのシンセ ---------- */
const SYN_DEF = { wave: 'sawtooth', voices: 2, det: 10, sub: 0.2, cut: 2400, res: 3, env: 0.5, a: 0.01, d: 0.3, s: 0.6, r: 0.25, vib: 0 };
const SYN_PRESETS = {
  lead: { name: 'リード', tip: 'メロディ向きの、はっきりした音', p: { wave: 'sawtooth', voices: 2, det: 10, sub: 0.2, cut: 2400, res: 3, env: 0.5, a: 0.01, d: 0.3, s: 0.6, r: 0.25, vib: 0.3 } },
  bass: { name: 'ベース', tip: '太くて低い音', p: { wave: 'square', voices: 1, det: 0, sub: 0.7, cut: 700, res: 5, env: 0.7, a: 0.005, d: 0.25, s: 0.4, r: 0.12, vib: 0 } },
  pad: { name: 'パッド', tip: 'ふわっと広がる、やわらかい音', p: { wave: 'sawtooth', voices: 3, det: 18, sub: 0.1, cut: 1500, res: 1, env: 0.2, a: 0.6, d: 0.8, s: 0.8, r: 1.2, vib: 0.15 } },
  pico: { name: 'ピコピコ', tip: 'むかしのゲームのような音', p: { wave: 'square', voices: 1, det: 0, sub: 0, cut: 9000, res: 0, env: 0, a: 0.002, d: 0.12, s: 0.5, r: 0.05, vib: 0 } },
  bell: { name: 'ベル', tip: 'すんだ、かねのような音', p: { wave: 'sine', voices: 2, det: 6, sub: 0, cut: 8000, res: 0, env: 0.3, a: 0.002, d: 1.2, s: 0, r: 0.9, vib: 0 } },
  brass: { name: 'ブラス', tip: 'ラッパのように、ふくらむ音', p: { wave: 'sawtooth', voices: 2, det: 7, sub: 0, cut: 900, res: 2, env: 0.9, a: 0.07, d: 0.4, s: 0.75, r: 0.2, vib: 0.1 } },
  wow: { name: 'ワウ', tip: '「ミョーン」と口を開くような音', p: { wave: 'sawtooth', voices: 1, det: 0, sub: 0.3, cut: 350, res: 12, env: 1, a: 0.01, d: 0.5, s: 0.3, r: 0.3, vib: 0 } },
  flute: { name: 'やさしい笛', tip: 'まるくて、やさしい音', p: { wave: 'triangle', voices: 1, det: 0, sub: 0, cut: 3000, res: 0, env: 0.1, a: 0.06, d: 0.3, s: 0.85, r: 0.25, vib: 0.4 } },
};
const SYN_WAVES = [['sine', 'まるい'], ['triangle', 'やわらか'], ['square', 'しかく'], ['sawtooth', 'ギザギザ']];
// つまみ：[名前, せつめい, 小さいとき, 大きいとき, 最小, 最大, 目もり（log＝かけ算で変わる）]
const SYN_KNOBS = [
  ['cut', '明るさ', 'こもる', 'キラキラ', 150, 12000, 'log'],
  ['res', 'くせ', 'すなお', 'ミョーン', 0, 15],
  ['env', '明るさの動き', 'ずっと同じ', 'はじめだけ明るい', 0, 1],
  ['a', '立ち上がり', 'すぐ鳴る', 'ゆっくり', 0.002, 1.5, 'log'],
  ['d', 'へり方', 'すぐへる', 'ゆっくりへる', 0.03, 2, 'log'],
  ['s', 'のばしたときの大きさ', '消える', 'そのまま', 0, 1],
  ['r', 'よいん', 'すぐ切れる', '長くのこる', 0.02, 2.5, 'log'],
  ['det', '厚み', '1本', 'にじむ', 0, 35],
  ['sub', '低い音を足す', 'なし', 'たっぷり', 0, 1],
  ['vib', 'ゆれ（ビブラート）', 'なし', '大きくゆれる', 0, 1],
];
function synClean(o) {
  const p = { ...SYN_DEF };
  if (!o || typeof o !== 'object') return p;
  if (SYN_WAVES.some(([w]) => w === o.wave)) p.wave = o.wave;
  p.voices = clamp(Math.round(+o.voices || 1), 1, 3);
  for (const [k, , , , lo, hi] of SYN_KNOBS) { const v = +o[k]; if (v === v) p[k] = clamp(v, lo, hi); }
  return p;
}
const synOf = () => synClean(song.synth);
function synPlay(ctx, out, P, midi, t, dur, vel) {
  const f = 440 * Math.pow(2, (midi - 69) / 12);
  const peak = clamp(vel == null ? 0.8 : vel, 0, 1.3) * 0.26;
  const end = t + Math.max(dur, P.a + 0.02);
  const stopAt = end + P.r * 1.8 + 0.05;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + P.a);
  g.gain.setTargetAtTime(peak * P.s + 0.00001, t + P.a, P.d / 3);
  g.gain.setTargetAtTime(0, end, P.r / 3);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = P.res;
  // 明るさ：高い音ほど少し明るく。「明るさの動き」があると、はじめだけ明るくして、もとの明るさへもどる
  const base = clamp(P.cut * Math.pow(2, (midi - 60) / 24), 60, 18000);
  const top = clamp(base * (1 + P.env * 7), 60, 18000);
  lp.frequency.setValueAtTime(P.env > 0.01 ? top : base, t);
  if (P.env > 0.01) lp.frequency.setTargetAtTime(base, t + P.a, Math.max(0.02, P.d / 2.5));
  lp.connect(g); g.connect(out);
  let lfoG = null;
  const oscs = [];
  if (P.vib > 0.01) {
    const lfo = ctx.createOscillator(); lfo.frequency.value = 5.5;
    lfoG = ctx.createGain(); lfoG.gain.setValueAtTime(0, t); lfoG.gain.linearRampToValueAtTime(f * 0.012 * P.vib, t + 0.25);
    lfo.connect(lfoG); lfo.start(t); lfo.stop(stopAt); oscs.push(lfo);
  }
  const n = P.det > 0.5 ? P.voices : 1;
  for (let i = 0; i < n; i++) {
    const o = ctx.createOscillator();
    o.type = P.wave; o.frequency.value = f;
    o.detune.value = n === 1 ? 0 : (i - (n - 1) / 2) * P.det * (2 / (n - 1 || 1));
    if (lfoG) lfoG.connect(o.frequency);
    const og = ctx.createGain(); og.gain.value = (P.wave === 'sine' || P.wave === 'triangle' ? 1.5 : 1) / Math.sqrt(n);
    o.connect(og); og.connect(lp); o.start(t); o.stop(stopAt); oscs.push(o);
  }
  if (P.sub > 0.01) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f / 2;
    const og = ctx.createGain(); og.gain.value = P.sub * 1.3;
    o.connect(og); og.connect(lp); o.start(t); o.stop(stopAt); oscs.push(o);
  }
}
const synRawPlay = Sound.playNote;
Sound.playNote = function (ctx, out, inst, midi, t, dur, vel) {
  if (inst !== 'mysynth') return synRawPlay.apply(this, arguments);
  return synPlay(ctx, out, synOf(), midi, t, dur, vel);
};
let synTimer = 0;
function synSet(fn, label) { edit(() => { song.synth = synClean(song.synth); fn(song.synth); }, label || 'シンセの音'); }
function synTry(kind) {
  const ctx = ensureAudio();
  const P = synOf(), t = ctx.currentTime + 0.03;
  if (kind === 'chord') [48, 60, 64, 67].forEach((m) => synPlay(ctx, previewOut, P, m, t, 1.2, 0.7));
  else if (kind === 'low') synPlay(ctx, previewOut, P, 36, t, 0.8, 0.9);
  else [60, 64, 67, 72].forEach((m, i) => synPlay(ctx, previewOut, P, m, t + i * 0.22, 0.2, 0.85));
}
const synPos = (k, v) => { const K = SYN_KNOBS.find((x) => x[0] === k); const lo = K[4], hi = K[5]; return K[6] === 'log' ? Math.log(v / lo) / Math.log(hi / lo) : (v - lo) / (hi - lo); };
const synVal = (k, pos) => { const K = SYN_KNOBS.find((x) => x[0] === k); const lo = K[4], hi = K[5]; return K[6] === 'log' ? lo * Math.pow(hi / lo, pos) : lo + (hi - lo) * pos; };
// 音の形（大きさの変わり方）の絵
function synDrawEnv(cv, P) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  const hold = 0.5, total = P.a + P.d + hold + P.r;
  const x = (s) => 6 + (s / total) * (W - 12), y = (v) => H - 6 - v * (H - 12);
  g.beginPath(); g.moveTo(x(0), y(0)); g.lineTo(x(P.a), y(1)); g.lineTo(x(P.a + P.d), y(P.s)); g.lineTo(x(P.a + P.d + hold), y(P.s)); g.lineTo(x(total), y(0));
  g.strokeStyle = getComputedStyle(cv).color || '#6b5cff'; g.lineWidth = 2.5; g.stroke();
  g.lineTo(x(0), y(0)); g.globalAlpha = 0.15; g.fillStyle = g.strokeStyle; g.fill(); g.globalAlpha = 1;
}
function gbSynthOpen() {
  let dlg = $('#dlgSynth');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlgSynth'; dlg.className = 'dlg gbdlg gbsynth'; document.body.appendChild(dlg); }
  const P = synOf();
  const tr = track();
  const canUse = tr && (tr.type === 'melody' || tr.type === 'chord');
  const using = song.tracks.filter((t) => t.inst === 'mysynth').length;
  dlg.innerHTML = `<h3>じぶんで音を作る（シンセ）</h3>
    <p class="muted small">つまみを動かして、オリジナルの音色を作ります。作った音は、楽器「じぶんのシンセ」として曲の中で使えます（曲といっしょに保存されます）。</p>
    <div class="sub">はじめの形（ここから作りはじめる）</div>
    <div class="seg gbwrap" id="synPre">${Object.entries(SYN_PRESETS).map(([k, v]) => `<button class="mini" data-v="${k}" title="${v.tip}">${v.name}</button>`).join('')}</div>
    <div class="sub">波の形</div>
    <div class="btnrow"><div class="seg" id="synWave">${SYN_WAVES.map(([w, nm]) => `<button class="mini ${P.wave === w ? 'on' : ''}" data-v="${w}">${nm}</button>`).join('')}</div>
      <span class="small muted">重ねる数</span><div class="seg" id="synVoices">${[1, 2, 3].map((v) => `<button class="mini ${P.voices === v ? 'on' : ''}" data-v="${v}">${v}</button>`).join('')}</div>
      <canvas id="synEnv" width="150" height="56" title="音の大きさの変わり方" style="color:var(--accent,#6b5cff)"></canvas></div>
    <div class="synknobs">${SYN_KNOBS.map(([k, nm, lo, hi]) => `<label class="synk"><span class="synn">${nm}</span><input type="range" min="0" max="1" step="0.005" value="${synPos(k, P[k]).toFixed(3)}" data-k="${k}" aria-label="${nm}"><span class="synl"><i>${lo}</i><i>${hi}</i></span></label>`).join('')}</div>
    <div class="btnrow" style="margin-top:12px"><button class="mini" id="synT1">▶ ドミソド</button><button class="mini" id="synT2">▶ 和音</button><button class="mini" id="synT3">▶ 低い音</button><span style="flex:1"></span>
      ${canUse ? `<button class="mini ${tr.inst === 'mysynth' ? 'on' : 'accent'}" id="synUse" title="いまえらんでいるトラックの楽器を「じぶんのシンセ」にします">${tr.inst === 'mysynth' ? `✓「${escapeHtml(tr.name)}」で使っています` : `「${escapeHtml(tr.name)}」の楽器にする`}</button>` : ''}<button class="mini" id="synClose">とじる</button></div>
    <p class="muted small">${using ? `いま ${using}つのトラックが「じぶんのシンセ」で鳴っています。つまみを動かすと、その音もいっしょに変わります。` : 'パソコンのキーボード（A S D F G H J K）でも、ためしに弾けます。'}</p>`;
  synDrawEnv(dlg.querySelector('#synEnv'), P);
  dlg.querySelectorAll('#synPre [data-v]').forEach((b) => (b.onclick = () => { synSet((s) => Object.assign(s, SYN_PRESETS[b.dataset.v].p), 'シンセの形'); gbSynthOpen(); synTry(); }));
  dlg.querySelectorAll('#synWave [data-v]').forEach((b) => (b.onclick = () => { synSet((s) => { s.wave = b.dataset.v; }); gbSynthOpen(); synTry(); }));
  dlg.querySelectorAll('#synVoices [data-v]').forEach((b) => (b.onclick = () => { synSet((s) => { s.voices = +b.dataset.v; if (s.voices > 1 && s.det < 1) s.det = 10; }); gbSynthOpen(); synTry(); }));
  dlg.querySelectorAll('.synk input').forEach((inp) => {
    // 動かしているあいだは音だけ変えて、はなしたときに「元に戻す」に入れる
    inp.oninput = () => { if (!inp._before) inp._before = JSON.stringify(song.synth || null); song.synth = synClean({ ...synOf(), [inp.dataset.k]: synVal(inp.dataset.k, +inp.value) }); synDrawEnv(dlg.querySelector('#synEnv'), synOf()); clearTimeout(synTimer); synTimer = setTimeout(() => synTry(), 120); };
    inp.onchange = () => { const v = synVal(inp.dataset.k, +inp.value); if (inp._before) { const b0 = JSON.parse(inp._before); if (b0) song.synth = b0; else delete song.synth; inp._before = null; } synSet((s) => { s[inp.dataset.k] = v; }); };
  });
  dlg.querySelector('#synT1').onclick = () => synTry();
  dlg.querySelector('#synT2').onclick = () => synTry('chord');
  dlg.querySelector('#synT3').onclick = () => synTry('low');
  const use = dlg.querySelector('#synUse');
  if (use) use.onclick = () => { if (tr.inst !== 'mysynth') { edit(() => { song.synth = synOf(); tr.inst = 'mysynth'; }, '楽器を「じぶんのシンセ」に'); renderTracks(); toast(`「${tr.name}」が、じぶんのシンセで鳴ります`); } gbSynthOpen(); };
  dlg.querySelector('#synClose').onclick = () => dlg.close();
  if (!dlg._keys) {
    dlg._keys = true;
    dlg.addEventListener('keydown', (e) => { if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target.matches && e.target.matches('input, select'))) return; const i = 'asdfghjk'.indexOf(e.key.toLowerCase()); if (i < 0) return; e.preventDefault(); const ctx = ensureAudio(); synPlay(ctx, previewOut, synOf(), [60, 62, 64, 65, 67, 69, 71, 72][i], ctx.currentTime, 0.35, 0.85); });
  }
  if (!dlg.open) dlg.showModal();
}

/* ---------- 15. アルペジエーター ---------- */
const AR_DIRS = { up: '上へ', down: '下へ', updown: '上と下', random: 'ばらばら' };
const AR_RATES = { 48: '4分', 24: '8分', 16: '3連', 12: '16分' };
const gbAr = { dir: 'up', rate: 24, oct: 2, gate: 0.8, inst: 'piano', chord: null, ci: -1, timer: 0, next: 0, i: 0, seed: 3 };
const arInsts = () => [['piano', 'ピアノ'], ['epiano', 'エレピ'], ['harp', 'ハープ'], ['steelguitar', 'ギター'], ['mysynth', 'じぶんのシンセ']].filter(([id]) => Sound.INSTRUMENTS[id]);
// コードの音を、下から順にならべる（oct オクターブぶん）
function arTones(c, oct) {
  const iv = (CHORD_Q[c.q] || CHORD_Q.M).iv.slice(0, 4);
  const root = 48 + ((c.r + 12) % 12);
  const out = [];
  for (let k = 0; k < oct; k++) for (const v of iv) out.push(root + (v % 12) + 12 * k);
  out.push(root + 12 * oct);
  return [...new Set(out)].sort((a, b) => a - b);
}
// i 番目に鳴らす音
function arPick(tones, dir, i, rnd) {
  const n = tones.length;
  if (n === 1) return tones[0];
  if (dir === 'down') return tones[n - 1 - (i % n)];
  if (dir === 'updown') { const m = 2 * n - 2, k = i % m; return tones[k < n ? k : m - k]; }
  if (dir === 'random') return tones[Math.floor(rnd() * n)];
  return tones[i % n];
}
// 曲のコードに合わせて、曲のおわりまでのアルペジオを作る
function arNotes(o) {
  gbChordBars(true);
  const rnd = gbRng(o.seed * 17 + 3);
  const notes = [];
  const end = totalTicks();
  let i = 0, key = '';
  for (let t = 0; t < end; t += o.rate) {
    const b = barOf(t);
    const c = gbChordAt(b, t - barStart(b));
    const ck = `${c.r}|${c.q}`;
    if (ck !== key) { key = ck; i = 0; } // コードが変わったら、はじめから
    const p = arPick(arTones(c, o.oct), o.dir, i++, rnd);
    notes.push({ s: t, l: Math.max(6, Math.min(Math.round(o.rate * o.gate), end - t)), p: clamp(p, 21, 108), vel: (t - barStart(b)) % 48 === 0 ? 0.95 : 0.78 });
  }
  return notes;
}
function arApply(o) {
  const notes = arNotes(o);
  let tr = song.tracks.find((t) => t.type === 'melody' && t.gbBand === 'arp');
  if (!tr && song.tracks.length >= MAX_TRACKS) return toast(`トラックは${MAX_TRACKS}つまでです`);
  edit(() => {
    if (o.inst === 'mysynth') song.synth = synOf();
    if (tr) { tr.notes = notes; tr.inst = o.inst; }
    else { tr = newTrack('melody', { name: 'アルペジオ', inst: o.inst, range: 'wide', notes, gbBand: 'arp' }); song.tracks.push(tr); }
    cur = song.tracks.indexOf(tr);
  }, 'アルペジエーター');
  if (typeof preloadSamples === 'function') preloadSamples();
  renderTracks();
  if (ui.view === 'score') { if (typeof renderScoreEdit === 'function') renderScoreEdit(); } else if (typeof draw === 'function') draw();
  return true;
}
function arStop() { clearInterval(gbAr.timer); gbAr.timer = 0; gbAr.chord = null; gbAr.ci = -1; }
function arTick() {
  const dlg = $('#dlgArp');
  if (!gbAr.chord || !dlg || !dlg.open) return arStop();
  const ctx = ensureAudio();
  const spt = 60 / (bpmAt(0) * (typeof playSpeed === 'number' ? playSpeed : 1)) / TPQ;
  const tones = arTones(gbAr.chord, gbAr.oct);
  const tr = { real: true };
  while (gbAr.next < ctx.currentTime + 0.15) {
    const p = arPick(tones, gbAr.dir, gbAr.i, gbAr.rnd);
    Sound.playNote(ctx, previewOut, gbAr.inst, p, Math.max(gbAr.next, ctx.currentTime), gbAr.rate * spt * gbAr.gate, (gbAr.i * gbAr.rate) % 48 === 0 ? 0.85 : 0.68, tr.real);
    gbAr.i++;
    gbAr.next += gbAr.rate * spt;
  }
}
// コードのボタン：おすと鳴りはじめる。同じボタンをもう一度おすと止まる。べつのボタンなら、とぎれずにコードが変わる
function arChord(i, c) {
  if (gbAr.ci === i) { arStop(); return; }
  const ctx = ensureAudio();
  if (player.on) stop();
  gbAr.chord = c; gbAr.ci = i;
  if (!gbAr.timer) { gbAr.next = ctx.currentTime + 0.05; gbAr.i = 0; gbAr.rnd = gbRng(gbAr.seed); gbAr.timer = setInterval(arTick, 40); arTick(); } else gbAr.i = 0;
}
function gbArpOpen() {
  let dlg = $('#dlgArp');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlgArp'; dlg.className = 'dlg small gbdlg'; document.body.appendChild(dlg); dlg.addEventListener('close', arStop); }
  const o = gbAr;
  if (!arInsts().some(([id]) => id === o.inst)) o.inst = 'piano';
  const chords = gbKeyChords();
  const seg = (key, list, wrap) => `<div class="seg ${wrap ? 'gbwrap' : ''}" data-k="${key}">${list.map(([v, nm]) => `<button class="mini ${String(o[key]) === String(v) ? 'on' : ''}" data-v="${v}">${nm}</button>`).join('')}</div>`;
  dlg.innerHTML = `<h3>アルペジエーター</h3>
    <p class="muted small">コードをおすだけで、音が自動でパラパラと動きます。気に入った動き方は「曲に入れる」で、曲のコードに合わせたトラックにできます。</p>
    <div class="sub">コード（おすと鳴る・もう一度おすと止まる。キーボードの 1〜8 でも）</div>
    <div class="gbstrips arch">${chords.map((c, i) => `<button class="gbchord ${o.ci === i ? 'on' : ''}" data-i="${i}">${escapeHtml(chordName(c))}</button>`).join('')}</div>
    <div class="sub">動き方</div>${seg('dir', Object.entries(AR_DIRS))}
    <div class="sub">こまかさ</div>${seg('rate', Object.entries(AR_RATES).sort((a, b) => b[0] - a[0]))}
    <div class="sub">音のはんい</div>${seg('oct', [[1, '1オクターブ'], [2, '2オクターブ'], [3, '3オクターブ']])}
    <div class="sub">音の長さ</div>${seg('gate', [[0.4, 'みじかく'], [0.8, 'ふつう'], [1.6, 'のばして重ねる']])}
    <div class="sub">楽器</div>${seg('inst', arInsts(), true)}
    <div class="btnrow" style="margin-top:12px"><span style="flex:1"></span><button class="mini" id="arPlay" title="曲のコードに合わせたアルペジオを作って、曲といっしょに聞きます">▶ 曲に入れて聞く</button><button class="mini accent" id="arOk">曲に入れる</button><button class="mini" id="arClose">とじる</button></div>`;
  dlg.querySelectorAll('[data-k] [data-v]').forEach((b) => (b.onclick = () => { const k = b.parentNode.dataset.k; o[k] = k === 'dir' || k === 'inst' ? b.dataset.v : +b.dataset.v; if (k === 'inst' && typeof preloadSamples === 'function') { const c0 = ensureAudio(); if (Sound.Samples && Sound.Samples.has && Sound.Samples.has(o.inst) && Sound.Samples.load) Sound.Samples.load(c0, o.inst); } gbArpOpen(); }));
  dlg.querySelectorAll('.arch [data-i]').forEach((b) => (b.onclick = () => { arChord(+b.dataset.i, chords[+b.dataset.i]); dlg.querySelectorAll('.arch [data-i]').forEach((x) => x.classList.toggle('on', +x.dataset.i === o.ci)); }));
  const make = (playIt) => { arStop(); if (player.on) stop(); if (!arApply(o)) return; toast('アルペジオのトラックを作りました（曲のコードに合わせて動きます）'); if (playIt) { dlg.close(); setTimeout(() => { if (typeof play === 'function') play(); }, 50); } };
  dlg.querySelector('#arPlay').onclick = () => make(true);
  dlg.querySelector('#arOk').onclick = () => { make(false); dlg.close(); };
  dlg.querySelector('#arClose').onclick = () => dlg.close();
  if (!dlg._keys) {
    dlg._keys = true;
    dlg.addEventListener('keydown', (e) => { if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return; const i = '12345678'.indexOf(e.key); if (i < 0) return; const b = dlg.querySelector(`.arch [data-i="${i}"]`); if (b) { e.preventDefault(); b.click(); } });
  }
  if (!dlg.open) dlg.showModal();
}
GB_CMDS.push(['じぶんで音を作る（シンセ：波の形・明るさ・のび方）', 'synth synthesizer sound design oscillator filter シンセ 音色 作る 音づくり 波形 つまみ', () => gbSynthOpen()]);
GB_CMDS.push(['アルペジエーター（コードをおすだけで音がパラパラ動く）', 'arpeggiator arp アルペジオ アルペジエーター 分散和音 パラパラ 自動', () => gbArpOpen()]);
gbBtn('btnSynth', gbSynthOpen);
gbBtn('btnArp', gbArpOpen);
