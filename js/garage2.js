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
