/* ============================================================
   らくらく曲づくりの道具 その2
   3. スマート楽器：コードのボタンをおすだけで、ギター・ピアノ・ストリングス・ベースが鳴る
      ・おまかせ演奏（1〜4）：コードをおすと、その楽器らしいパターンを曲の速さでくり返す
      ・曲に合わせて録音：曲を流しながら弾いたものを、あたらしいトラックに入れる
   ============================================================ */
const GB_SMART = {
  guitar: { name: '🎸 ギター', inst: 'steelguitar', base: 40, dur: 1.8, strum: 0.016, pats: ['gstrum', 'garp', 'gcut', 'gregg'], tones: (c) => gbChordTones(c, 40, [0, 7, 12, 16, 19, 24]) },
  piano: { name: '🎹 ピアノ', inst: 'piano', base: 48, dur: 1.4, strum: 0, pats: ['kblock', 'kpop', 'kbal'], tones: (c) => gbChordTones(c, 48, [-12, 0, 4, 7, 12, 16]) },
  strings: { name: '🎻 ストリングス', inst: 'strings', base: 48, dur: 2.4, strum: 0, pats: ['kstr'], tones: (c) => gbChordTones(c, 48, [-12, 0, 7, 12, 16, 19]) },
  bass: { name: '🎸 ベース', inst: 'ebass', base: 28, dur: 0.9, strum: 0, single: true, pats: ['b8', 'bpop', 'brock', 'bwalk'], tones: (c) => gbChordTones(c, 28, [0, 4, 7, 12, 16, 19]) },
};
// コードの音（長調のかたちの半音のならびを、そのコードに合わせる）
function gbChordTones(c, base, list) {
  const root = base + ((c.r - (base % 12) + 12) % 12);
  return list.map((s) => root + gbFit(s, c));
}
// 調のコード（8つ）。曲にコードが入っていれば、それも使える
function gbKeyChords() {
  const k = ((song.key % 12) + 12) % 12;
  const C = (d, q) => ({ r: (k + d) % 12, q });
  return gbIsMinor()
    ? [C(0, 'm'), C(5, 'm'), C(7, 'm'), C(3, 'M'), C(8, 'M'), C(10, 'M'), C(7, '7'), C(2, 'dim')]
    : [C(0, 'M'), C(2, 'm'), C(4, 'm'), C(5, 'M'), C(7, 'M'), C(9, 'm'), C(7, '7'), C(10, 'M')];
}
function gbSongChords() {
  const out = [], seen = new Set();
  for (const t of song.tracks) if (t.type === 'chord' && t.chords) for (let b = 0; b < song.bars; b++) for (const s of chordSegs(t.chords[b], b)) { const key = s.c.r + ':' + s.c.q; if (!seen.has(key)) { seen.add(key); out.push({ r: s.c.r, q: s.c.q }); } }
  return out.slice(0, 8);
}
const gbSm = { inst: 'guitar', auto: 0, set: 'key', chord: null, ci: -1, timer: 0, next: 0, step: 0, lastTick: -1, rec: null, lit: new Map() };
const gbSmSpt = () => 60 / (bpmAt(player.on && playheadTick() != null ? barOf(playheadTick()) : 0) * TPQ) / (player.on ? playSpeed || 1 : 1);
// 1つの音を鳴らす（録音中なら、おぼえておく）
function gbSmNote(p, when, dur, vel) {
  const I = GB_SMART[gbSm.inst];
  const ctx = ensureAudio();
  Sound.playNote(ctx, previewOut, I.inst, p, when, dur, vel, true);
  const R = gbSm.rec;
  if (R && player.on) {
    const t = playheadTick();
    if (t == null) return;
    const spt = gbSmSpt();
    R.notes.push({ s: t + (when - ctx.currentTime) / spt, l: dur / spt, p, vel });
  }
}
// コードのボタン：じゃーん（おまかせ演奏のときは、パターンを始める・変える・止める）
function gbSmChord(i, c) {
  const I = GB_SMART[gbSm.inst];
  const ctx = ensureAudio();
  if (gbSm.auto > 0) {
    if (gbSm.timer && gbSm.ci === i) { gbSmStopAuto(); gbSmPaint(); return; }
    gbSm.chord = c; gbSm.ci = i;
    if (!gbSm.timer) { gbSm.next = ctx.currentTime + 0.05; gbSm.step = 0; gbSm.lastTick = -1; gbSm.timer = setInterval(gbSmTick, 30); gbSmTick(); }
    gbSmPaint();
    return;
  }
  gbSm.chord = c; gbSm.ci = i;
  const tones = I.single ? [I.tones(c)[0]] : I.tones(c);
  tones.forEach((p, k) => gbSmNote(p, ctx.currentTime + 0.01 + k * I.strum, I.dur, k === 0 ? 0.85 : 0.7));
  gbSmFlash(i, -1);
}
// コードの下の音（1つずつ）
function gbSmZone(i, c, z) {
  const I = GB_SMART[gbSm.inst];
  gbSmNote(I.tones(c)[z], ensureAudio().currentTime + 0.01, I.dur, 0.8);
  gbSmFlash(i, z);
}
function gbSmFlash(i, z) { gbSm.lit.set(i + ':' + z, performance.now()); gbSmPaint(); setTimeout(gbSmPaint, 260); }
function gbSmStopAuto() { clearInterval(gbSm.timer); gbSm.timer = 0; gbSm.ci = -1; }
// おまかせ演奏：1拍ずつ先に予約する。曲が流れているときは、曲の拍に合わせる
function gbSmTick() {
  const I = GB_SMART[gbSm.inst];
  const lp = GB_LOOPS.find((l) => l.id === I.pats[clamp(gbSm.auto - 1, 0, I.pats.length - 1)]);
  const dlg = $('#dlgSmart');
  if (!lp || !gbSm.chord || !dlg || !dlg.open) return gbSmStopAuto();
  const ctx = ensureAudio();
  const spt = gbSmSpt();
  const cyc = lp.bars * 16;
  const beat = (step, when) => {
    for (const [st, len, pv, vel] of lp.n) {
      if (st < step || st >= step + 4) continue;
      const p = lp.base + ((gbSm.chord.r - (lp.base % 12) + 12) % 12) + gbFit(pv, gbSm.chord);
      gbSmNote(clamp(p, 21, 108), when + (st - step) * GB_STEP * spt, len * GB_STEP * spt * 0.95, (vel == null ? 0.8 : vel) * 0.85);
    }
  };
  if (player.on) {
    const t = playheadTick();
    if (t == null) return; // カウント中
    const nb = Math.ceil((t + 0.5) / TPQ) * TPQ;
    if (nb === gbSm.lastTick || (nb - t) * spt > 0.14) return;
    gbSm.lastTick = nb;
    const b = barOf(Math.min(nb, totalTicks() - 1));
    const step = ((b % lp.bars) * 16 + Math.round((nb - barStart(b)) / GB_STEP)) % cyc;
    beat(step - (step % 4), ctx.currentTime + (nb - t) * spt);
    return;
  }
  while (gbSm.next < ctx.currentTime + 0.14) {
    beat(gbSm.step, Math.max(gbSm.next, ctx.currentTime + 0.005));
    gbSm.step = (gbSm.step + 4) % cyc;
    gbSm.next += 4 * GB_STEP * spt;
  }
}
/* ---------- 曲に合わせて録音 ---------- */
function gbSmRecStart() {
  if (song.tracks.length >= MAX_TRACKS) return toast(`トラックは${MAX_TRACKS}つまでです`);
  if (player.on) stop();
  gbSmStopAuto();
  gbSm.rec = { notes: [], inst: gbSm.inst, started: false };
  const keep = ui.countIn, keepStart = ui.startTick;
  if (!ui.countIn) ui.countIn = 1;
  play();
  ui.countIn = keep;
  gbSm.rec.poll = setInterval(() => { const R = gbSm.rec; if (!R) return; if (player.on) R.started = true; else if (R.started || !player.on) gbSmRecStop(); }, 120);
  gbSmPaint();
  toast('録音中：カウントのあと、コードをおして弾いてね。曲のおわりか「■ 録音をやめる」で止まります', 4000);
  void keepStart;
}
function gbSmRecStop() {
  const R = gbSm.rec;
  if (!R) return;
  clearInterval(R.poll);
  gbSm.rec = null;
  gbSmStopAuto();
  if (player.on) stop();
  const end = totalTicks();
  const seen = new Set();
  const notes = [];
  for (const n of R.notes) {
    const s = Math.round(n.s / GB_STEP) * GB_STEP;
    if (s < 0 || s >= end || seen.has(s + ':' + n.p)) continue;
    seen.add(s + ':' + n.p);
    notes.push({ s, l: clamp(Math.round(n.l / GB_STEP) * GB_STEP, GB_STEP, end - s), p: n.p, ...(Math.abs(n.vel - 0.8) > 0.06 ? { vel: Math.round((n.vel / 0.8) * 100) / 100 } : {}) });
  }
  gbSmPaint();
  if (!notes.length) return toast('音が入りませんでした（カウントのあとに、コードをおしてね）');
  const I = GB_SMART[R.inst];
  edit(() => {
    const tr = newTrack('melody', { name: 'スマート' + I.name.replace(/^\S+ /, ''), inst: I.inst, range: R.inst === 'bass' ? 'bass' : 'wide', vol: 0.6 });
    tr.notes = notes.sort((a, b) => a.s - b.s || a.p - b.p);
    song.tracks.push(tr);
    cur = song.tracks.length - 1;
  }, 'スマート楽器の録音');
  renderTracks();
  toast(`${notes.length}個の音を、あたらしいトラックに入れました`);
}
/* ---------- 画面 ---------- */
function gbSmChords() { const s = gbSm.set === 'song' ? gbSongChords() : []; return s.length ? s : gbKeyChords(); }
function gbSmPaint() {
  const dlg = $('#dlgSmart');
  if (!dlg || !dlg.open) return;
  const now = performance.now();
  dlg.querySelectorAll('.gbstrip').forEach((el) => {
    const i = +el.dataset.i;
    el.classList.toggle('on', gbSm.timer ? gbSm.ci === i : now - (gbSm.lit.get(i + ':-1') || 0) < 250);
    el.querySelectorAll('[data-z]').forEach((z) => z.classList.toggle('on', now - (gbSm.lit.get(i + ':' + z.dataset.z) || 0) < 250));
  });
  const rb = dlg.querySelector('#gbSmRec');
  if (rb) { rb.textContent = gbSm.rec ? '■ 録音をやめる' : '● 曲に合わせて録音'; rb.classList.toggle('recon', !!gbSm.rec); }
}
function gbSmartOpen() {
  let dlg = $('#dlgSmart');
  if (!dlg) {
    dlg = document.createElement('dialog'); dlg.id = 'dlgSmart'; dlg.className = 'dlg gbdlg gbsmart'; document.body.appendChild(dlg);
    dlg.addEventListener('close', () => { if (gbSm.rec) gbSmRecStop(); gbSmStopAuto(); });
    dlg.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || /INPUT|SELECT/.test(e.target.tagName)) return;
      const i = '12345678'.indexOf(e.key);
      const list = gbSmChords();
      if (i >= 0 && list[i]) { e.preventDefault(); gbSmChord(i, list[i]); }
    });
  }
  const I = GB_SMART[gbSm.inst];
  if (gbSm.auto > I.pats.length) gbSm.auto = I.pats.length;
  const list = gbSmChords();
  const hasSong = gbSongChords().length > 0;
  const zn = I.single ? ['根音', '3度', '5度', '上の根音', '上の3度', '上の5度'] : null;
  dlg.innerHTML = `<h3>スマート楽器 <small class="muted">コードをおすだけ</small></h3>
    <div class="gbsmtop">
      <div class="seg" data-k="inst">${Object.entries(GB_SMART).map(([id, x]) => `<button class="mini ${gbSm.inst === id ? 'on' : ''}" data-v="${id}">${x.name}</button>`).join('')}</div>
      <div class="seg" data-k="auto" title="おまかせ演奏：コードをおすと、パターンをくり返します。同じコードをもう一度おすと止まります"><button class="mini ${gbSm.auto === 0 ? 'on' : ''}" data-v="0">じぶんで弾く</button>${I.pats.map((id, k) => `<button class="mini ${gbSm.auto === k + 1 ? 'on' : ''}" data-v="${k + 1}" title="${escapeHtml(GB_LOOPS.find((l) => l.id === id).name)}">おまかせ${k + 1}</button>`).join('')}</div>
      ${hasSong ? `<div class="seg" data-k="set"><button class="mini ${gbSm.set === 'key' ? 'on' : ''}" data-v="key">調のコード</button><button class="mini ${gbSm.set === 'song' ? 'on' : ''}" data-v="song">この曲のコード</button></div>` : ''}
    </div>
    <div class="gbstrips">${list.map((c, i) => `<div class="gbstrip" data-i="${i}">
        <button class="gbchord" data-c="${i}" title="キーボードの ${i + 1}"><b>${escapeHtml(chordName(c))}</b><small>${i + 1}</small></button>
        ${[5, 4, 3, 2, 1, 0].map((z) => `<button class="gbzone" data-c="${i}" data-z="${z}" title="${zn ? zn[z] : FN_DOREMI[I.tones(c)[z] % 12]}">${FN_DOREMI[I.tones(c)[z] % 12]}</button>`).join('')}
      </div>`).join('')}</div>
    <p class="muted small">上の大きいボタン＝${I.single ? '根音' : 'コードぜんぶ（じゃーん）'}。下の小さいボタン＝コードの音を1つずつ（上ほど高い音）。「おまかせ」をえらぶと、コードをおすだけで伴奏がつづきます。</p>
    <div class="btnrow gbrow"><button class="mini" id="gbSmRec"></button><button class="mini" id="gbSmPlay" title="曲を流しながら、合わせて弾いてみる（録音はしません）">▶ 曲を流す／止める</button><span class="grow" style="flex:1"></span><button class="mini accent" id="gbSmClose">とじる</button></div>`;
  dlg.querySelectorAll('[data-k] [data-v]').forEach((b) => (b.onclick = () => { const k = b.parentNode.dataset.k; gbSmStopAuto(); gbSm[k] = k === 'auto' ? +b.dataset.v : b.dataset.v; gbSmartOpen(); }));
  const down = (el, fn) => el.addEventListener('pointerdown', (e) => { e.preventDefault(); fn(); });
  dlg.querySelectorAll('.gbchord').forEach((b) => down(b, () => gbSmChord(+b.dataset.c, list[+b.dataset.c])));
  dlg.querySelectorAll('.gbzone').forEach((b) => down(b, () => gbSmZone(+b.dataset.c, list[+b.dataset.c], +b.dataset.z)));
  dlg.querySelector('#gbSmRec').onclick = () => (gbSm.rec ? gbSmRecStop() : gbSmRecStart());
  dlg.querySelector('#gbSmPlay').onclick = () => { if (gbSm.rec) return gbSmRecStop(); if (player.on) stop(); else play(); };
  dlg.querySelector('#gbSmClose').onclick = () => dlg.close();
  if (!dlg.open) dlg.showModal();
  gbSmPaint();
}
GB_CMDS.push(['スマート楽器（コードをおすだけで伴奏）', 'smart instrument chord strum guitar piano スマート コード 伴奏 ギター ピアノ ストローク ガレージバンド', () => gbSmartOpen()]);
gbBtn('btnSmart', gbSmartOpen);

/* ============================================================
   4. ライブループ：マス目にフレーズをならべて、タッチで鳴らしたり止めたりして曲を組み立てる
      ・マスをおすと、次の小節の頭から始まる（もう一度おすと、次の小節の頭で止まる）
      ・たての列（A・B・C…）の ▶ で、その列をまとめて鳴らす
      ・録音すると、鳴らしたとおりに曲（トラック）になる
   ============================================================ */
const GB_LIVE_ROWS = [['drum', '🥁 ドラム'], ['bass', '🎸 ベース'], ['gtr', '🎸 ギター'], ['keys', '🎹 キーボード'], ['mel', '🎵 メロディ']];
const GB_LIVE_DEF = { drum: ['dbal', 'd8', 'drock', 'd16'], bass: ['bbal', 'b8', 'bpop', 'brock'], gtr: ['garp', 'gstrum', 'gcut', 'gpower'], keys: ['kbal', 'kblock', 'kpop', 'korg'], mel: ['', 'mbell', 'marp', 'mlead'] };
const GB_PROGS = {
  1564: [[[0, 'M'], [7, 'M'], [9, 'm'], [5, 'M']], [[0, 'm'], [10, 'M'], [8, 'M'], [7, 'M']]],
  1645: [[[0, 'M'], [9, 'm'], [5, 'M'], [7, 'M']], [[0, 'm'], [8, 'M'], [5, 'm'], [7, 'M']]],
  6415: [[[9, 'm'], [5, 'M'], [0, 'M'], [7, 'M']], [[0, 'm'], [8, 'M'], [3, 'M'], [10, 'M']]],
  1: [[[0, 'M']], [[0, 'm']]],
};
const gbLv = { cells: null, on: false, bar: 0, nextT: 0, timer: 0, playing: {}, queued: {}, start: {}, prog: '1564', edit: false, rec: null, out: null, barT: 0, barDur: 2 };
function gbLvLoad() {
  if (gbLv.cells) return;
  let c = null;
  try { c = JSON.parse(lsGet('otsumiki-live') || 'null'); } catch (e) { /* なし */ }
  gbLv.cells = {};
  for (const [row] of GB_LIVE_ROWS) gbLv.cells[row] = (c && Array.isArray(c[row]) ? c[row] : GB_LIVE_DEF[row]).slice(0, 4).map((id) => (GB_LOOPS.some((l) => l.id === id && l.cat === row) ? id : ''));
  for (const [row] of GB_LIVE_ROWS) while (gbLv.cells[row].length < 4) gbLv.cells[row].push('');
}
function gbLvSave() { try { lsSet('otsumiki-live', JSON.stringify(gbLv.cells)); } catch (e) { /* 保存できない */ } }
function gbLvProgChords() {
  const k = ((song.key % 12) + 12) % 12;
  return (GB_PROGS[gbLv.prog] || GB_PROGS[1])[gbIsMinor() ? 1 : 0].map(([d, q]) => ({ r: (k + d) % 12, q }));
}
// その小節のコード（o＝小節の中の場所）
function gbLvChord(bar, o) {
  if (gbLv.prog === 'song') return gbChordAt(bar % song.bars, o);
  const list = gbLvProgChords();
  return list[bar % list.length];
}
// ループの1小節ぶん（lb＝ループの何小節目か）。場所は小節の頭からのティック
function gbLoopBar(lp, lb, chordFn) {
  const out = [];
  if (lp.g) {
    for (const id in lp.g) for (let i = 0; i < 16; i++) { const ch = lp.g[id][lb * 16 + i]; if (ch && ch !== '.') out.push({ id, o: i * GB_STEP, v: ch === 'X' ? 2 : 1 }); }
    return out;
  }
  for (const [st, len, pv, vel] of lp.n) {
    if (st < lb * 16 || st >= (lb + 1) * 16) continue;
    const o = (st - lb * 16) * GB_STEP;
    let p;
    if (lp.follow === 'key') { const tonic = ((song.key % 12) + 12) % 12; p = lp.base + ((tonic - (lp.base % 12) + 12) % 12) + gbDeg(pv); }
    else { const c = chordFn(o); p = lp.base + ((c.r - (lp.base % 12) + 12) % 12) + gbFit(pv, c); }
    out.push({ o, l: Math.min(len * GB_STEP, (lp.bars - lb) * 192 - o), p: clamp(p, 21, 108), vel: vel == null ? 0.8 : vel });
  }
  return out;
}
function gbLvOut() {
  const ctx = ensureAudio();
  if (!gbLv.out) { gbLv.out = ctx.createGain(); gbLv.out.connect(previewOut); }
  return gbLv.out;
}
function gbLvCut() { const o = gbLv.out; gbLv.out = null; if (o) { try { o.gain.setTargetAtTime(0, actx.currentTime, 0.03); setTimeout(() => o.disconnect(), 300); } catch (e) { /* なし */ } } }
function gbLvTick() {
  if (!gbLv.on) return;
  const ctx = ensureAudio();
  const spt = 60 / (song.bpm * TPQ);
  const barDur = 192 * spt;
  while (gbLv.nextT < ctx.currentTime + 0.15) {
    // 小節の頭で、予約していた切りかえをする
    for (const row in gbLv.queued) { const q = gbLv.queued[row]; if (q !== gbLv.playing[row]) { gbLv.playing[row] = q; gbLv.start[row] = gbLv.bar; } }
    gbLv.queued = {};
    const out = gbLvOut();
    const t0 = Math.max(gbLv.nextT, ctx.currentTime + 0.005);
    let any = false;
    for (const [row] of GB_LIVE_ROWS) {
      const col = gbLv.playing[row];
      if (col == null || col < 0) continue;
      const lp = GB_LOOPS.find((l) => l.id === gbLv.cells[row][col]);
      if (!lp) continue;
      any = true;
      const lb = (gbLv.bar - (gbLv.start[row] || 0)) % lp.bars;
      const bar = gbLv.bar;
      const ev = gbLoopBar(lp, lb, (o) => gbLvChord(bar, o));
      for (const e of ev) {
        if (e.id) Sound.playDrum(ctx, out, e.id, t0 + e.o * spt, e.v === 2 ? 0.9 : 0.6, true);
        else Sound.playNote(ctx, out, lp.inst, e.p, t0 + e.o * spt, e.l * spt * 0.95, e.vel * 0.8, true);
      }
      if (gbLv.rec) gbLv.rec.bars.push({ k: gbLv.bar - gbLv.rec.bar0, row, lp, ev });
    }
    if (gbLv.rec) gbLv.rec.n = gbLv.bar - gbLv.rec.bar0 + 1;
    gbLv.barT = t0; gbLv.barDur = barDur;
    gbLv.bar++;
    gbLv.nextT = t0 + barDur;
    if (!any && !gbLv.rec) { gbLv.idle = (gbLv.idle || 0) + 1; if (gbLv.idle > 1) { gbLvStop(false); return; } } else gbLv.idle = 0;
  }
}
function gbLvStart() {
  if (gbLv.on) return;
  if (player.on) stop();
  const ctx = ensureAudio();
  gbLv.on = true; gbLv.bar = 0; gbLv.idle = 0; gbLv.start = {}; gbLv.playing = {};
  gbLv.nextT = ctx.currentTime + 0.08;
  gbLv.timer = setInterval(gbLvTick, 30);
  gbLv.paint = setInterval(gbLvPaint, 70);
}
function gbLvStop(cut = true) {
  gbLv.on = false;
  clearInterval(gbLv.timer); clearInterval(gbLv.paint);
  gbLv.playing = {}; gbLv.queued = {};
  if (cut) gbLvCut();
  if (gbLv.rec) gbLvRecStop();
  gbLvPaint();
}
// マスをおす：鳴っていなければ始める（次の小節の頭から）。鳴っていれば止める
function gbLvCell(row, col) {
  if (!gbLv.cells[row][col]) return;
  const curCol = row in gbLv.queued ? gbLv.queued[row] : gbLv.playing[row];
  gbLv.queued[row] = curCol === col ? -1 : col;
  gbLvStart();
  gbLvTick();
  gbLvPaint();
}
function gbLvScene(col) {
  for (const [row] of GB_LIVE_ROWS) gbLv.queued[row] = gbLv.cells[row][col] ? col : -1;
  gbLvStart();
  gbLvTick();
  gbLvPaint();
}
/* ---------- 録音して曲にする ---------- */
function gbLvRecStart() {
  gbLv.rec = { bars: [], bar0: gbLv.on ? gbLv.bar : 0, n: 0, prog: gbLv.prog };
  toast('録音中：マスをおして、曲を組み立ててね。「■ 録音をやめる」で、曲のトラックになります', 4000);
  gbLvPaint();
}
function gbLvRecStop() {
  const R = gbLv.rec;
  gbLv.rec = null;
  gbLvPaint();
  if (!R) return;
  const used = R.bars.filter((x) => x.k >= 0);
  if (!used.length) return toast('まだ何も鳴らしていません');
  const n = Math.min(MAX_BARS, Math.max(...used.map((x) => x.k)) + 1);
  // 楽器（ドラムはキット）ごとに、1つのトラック
  const groups = new Map();
  for (const x of used) { const key = x.lp.g ? 'd:' + (x.lp.kit || 'drums') : 'm:' + x.lp.inst; if (!groups.has(key)) groups.set(key, { lp: x.lp, list: [] }); groups.get(key).list.push(x); }
  if (song.tracks.length + groups.size > MAX_TRACKS) return toast(`トラックは${MAX_TRACKS}つまでです`);
  edit(() => {
    if (song.bars < n) song.bars = n;
    for (const { lp, list } of groups.values()) {
      const tr = lp.g ? newTrack('drum', { name: 'ライブ ' + (Sound.KITS.find((k) => k.id === (lp.kit || 'drums')) || Sound.KITS[0]).name, kit: lp.kit || 'drums' })
        : newTrack('melody', { name: 'ライブ ' + (Sound.INSTRUMENTS[lp.inst] || ''), inst: lp.inst, range: lp.cat === 'bass' ? 'bass' : 'wide', vol: 0.6 });
      for (const x of list) {
        if (x.k >= n) continue;
        const bs = barStart(x.k), bl = barLen(x.k);
        for (const e of x.ev) {
          if (e.o >= bl) continue;
          if (e.id) (tr.grid[e.id] || (tr.grid[e.id] = {}))[bs + e.o] = e.v;
          else tr.notes.push({ s: bs + e.o, l: Math.max(6, Math.min(e.l, barStart(n) - bs - e.o)), p: e.p, ...(Math.abs(e.vel - 0.8) > 0.04 ? { vel: Math.round((e.vel / 0.8) * 100) / 100 } : {}) });
        }
      }
      if (tr.notes) tr.notes.sort((a, b) => a.s - b.s || a.p - b.p);
      song.tracks.push(tr);
    }
    // コード伴奏が空なら、鳴らしたコードを書いておく
    const ct = song.tracks.find((t) => t.type === 'chord');
    if (ct && R.prog !== 'song' && !ct.chords.some(Boolean)) { const list = (GB_PROGS[R.prog] || GB_PROGS[1])[gbIsMinor() ? 1 : 0]; const k = ((song.key % 12) + 12) % 12; for (let b = 0; b < n; b++) { const [d, q] = list[(R.bar0 + b) % list.length]; ct.chords[b] = { r: (k + d) % 12, q }; } ct.mute = true; }
    cur = song.tracks.length - 1;
  }, 'ライブループの録音');
  changed(true);
  toast(`${n}小節ぶんを、曲のトラックにしました（${groups.size}トラック）`);
}
/* ---------- 画面 ---------- */
function gbLvPaint() {
  const dlg = $('#dlgLive');
  if (!dlg || !dlg.open) return;
  const now = actx ? actx.currentTime : 0;
  const ph = gbLv.on ? clamp((now - gbLv.barT) / gbLv.barDur, 0, 1) : 0;
  dlg.querySelectorAll('.gbcell').forEach((el) => {
    const row = el.dataset.row, col = +el.dataset.col;
    const playing = gbLv.on && gbLv.playing[row] === col;
    const q = gbLv.queued[row];
    el.classList.toggle('on', playing && q !== -1);
    el.classList.toggle('wait', q === col && !playing);
    el.classList.toggle('ending', playing && q != null && q !== col);
    el.style.setProperty('--ph', playing ? (ph * 100).toFixed(0) + '%' : '0%');
  });
  const beat = gbLv.on ? Math.min(3, Math.floor(ph * 4)) : -1;
  dlg.querySelectorAll('.gbbeat i').forEach((el, i) => el.classList.toggle('on', i === beat));
  const rb = dlg.querySelector('#gbLvRec');
  if (rb) { rb.textContent = gbLv.rec ? `■ 録音をやめる（${gbLv.rec.n}小節）` : '● 録音して曲にする'; rb.classList.toggle('recon', !!gbLv.rec); }
  const ch = dlg.querySelector('.gbnow');
  if (ch) ch.textContent = gbLv.on ? 'いまのコード：' + chordName(gbLvChord(Math.max(0, gbLv.bar - 1), 0)) : '';
}
function gbLiveOpen() {
  gbLvLoad();
  let dlg = $('#dlgLive');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlgLive'; dlg.className = 'dlg gbdlg gblive'; document.body.appendChild(dlg); dlg.addEventListener('close', () => gbLvStop(true)); }
  const hasSong = gbSongChords().length > 0;
  if (gbLv.prog === 'song' && !hasSong) gbLv.prog = '1564';
  const pname = (id) => { const keep = gbLv.prog; gbLv.prog = id; const s = gbLvProgChords().map(chordName).join('→'); gbLv.prog = keep; return s; };
  dlg.innerHTML = `<h3>ライブループ <small class="muted">マスをおして、曲を組み立てる</small></h3>
    <div class="gbsmtop"><label class="small">コードの進み方：<select id="gbLvProg">${hasSong ? '<option value="song">この曲のコード</option>' : ''}${Object.keys(GB_PROGS).map((id) => `<option value="${id}">${escapeHtml(id === '1' ? pname(id) + '（ずっと同じ）' : pname(id))}</option>`).join('')}</select></label>
      <span class="gbbeat" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="gbnow muted small"></span>
      <span style="flex:1"></span><label class="small"><input type="checkbox" id="gbLvEdit" ${gbLv.edit ? 'checked' : ''}> ✎ マスの中身を変える</label></div>
    <div class="gbgrid" style="--cols:4">
      <span></span>${[0, 1, 2, 3].map((c) => `<button class="mini gbscene" data-scene="${c}" title="この列をまとめて鳴らす">▶ ${'ABCD'[c]}</button>`).join('')}
      ${GB_LIVE_ROWS.map(([row, nm]) => `<span class="gbrowname">${nm}</span>${gbLv.cells[row].map((id, c) => {
        const lp = GB_LOOPS.find((l) => l.id === id);
        return gbLv.edit ? `<select class="gbpick" data-row="${row}" data-col="${c}"><option value="">（なし）</option>${GB_LOOPS.filter((l) => l.cat === row).map((l) => `<option value="${l.id}" ${l.id === id ? 'selected' : ''}>${escapeHtml(l.name)}</option>`).join('')}</select>`
          : `<button class="gbcell ${lp ? '' : 'empty'}" data-row="${row}" data-col="${c}" ${lp ? '' : 'disabled'}>${lp ? escapeHtml(lp.name) : ''}</button>`;
      }).join('')}`).join('')}
    </div>
    <p class="muted small">マスをおすと、次の小節の頭から鳴りはじめます（1つの段で鳴るのは1つ）。もう一度おすと止まります。速さと調は、曲と同じです。</p>
    <div class="btnrow gbrow"><button class="mini" id="gbLvRec"></button><button class="mini" id="gbLvStop">■ ぜんぶ止める</button><span style="flex:1"></span><button class="mini accent" id="gbLvClose">とじる</button></div>`;
  dlg.querySelector('#gbLvProg').value = gbLv.prog;
  dlg.querySelector('#gbLvProg').onchange = (e) => { gbLv.prog = e.target.value; };
  dlg.querySelector('#gbLvEdit').onchange = (e) => { gbLv.edit = e.target.checked; if (gbLv.edit) gbLvStop(true); gbLiveOpen(); };
  dlg.querySelectorAll('.gbpick').forEach((s) => (s.onchange = () => { gbLv.cells[s.dataset.row][+s.dataset.col] = s.value; gbLvSave(); }));
  dlg.querySelectorAll('.gbcell').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); gbLvCell(b.dataset.row, +b.dataset.col); }));
  dlg.querySelectorAll('.gbscene').forEach((b) => (b.onclick = () => { if (gbLv.edit) return; gbLvScene(+b.dataset.scene); }));
  dlg.querySelector('#gbLvRec').onclick = () => (gbLv.rec ? gbLvRecStop() : gbLvRecStart());
  dlg.querySelector('#gbLvStop').onclick = () => gbLvStop(true);
  dlg.querySelector('#gbLvClose').onclick = () => dlg.close();
  if (!dlg.open) dlg.showModal();
  gbLvPaint();
}
GB_CMDS.push(['ライブループ（マス目でフレーズを鳴らして曲を組み立てる）', 'live loops grid launchpad dj ライブ ループ マス目 ガレージバンド', () => gbLiveOpen()]);
gbBtn('btnLive', gbLiveOpen);
