/* ============================================================
   曲全体の画面（Cubase のプロジェクト画面のような画面）
   左：インスペクター（えらんだトラックの設定）とトラックの列
   右：横に小節、たてにトラック。音のかたまり（ブロック）を、動かす・コピー・分ける・つなぐ・消す
   ブロック：tr.parts＝[[はじめの小節, おわりの小節], ...]（なければ、音のある小節のつながりから自動で作る）
   ============================================================ */
const PJ = { open: false, bw: 56, tool: 'arrow', sel: [], drag: null, hover: null, raf: 0, auto: {} };
// 上の帯：小節の目もり（PJ_RT）と、曲の部分の段（アレンジャー、PJ_ARR）
const PJ_ROW = 58, PJ_RT = 30, PJ_ARR = 26, PJ_RULER = PJ_RT + PJ_ARR, PJ_AH = 70;
// 行の位置（オートメーションの線をひらいた行は、下に1段ふえる）
function pjGeo() {
  let y = PJ_RULER;
  return pjRows().map((row) => { const o = { y, ay: null, ak: null }; y += PJ_ROW; const k = PJ.auto[row.ch.id]; if (k) { o.ay = y; o.ak = k; y += PJ_AH; } return o; }).concat([{ y, end: true }]);
}
const pjRowY = (r) => pjGeo()[r].y;
// たての位置 → 行（オートメーションの段なら auto: true）
function pjRowAt(cy) {
  const G = pjGeo();
  for (let r = 0; r < G.length - 1; r++) { if (cy >= G[r].y && cy < G[r].y + PJ_ROW) return { r }; if (G[r].ay != null && cy >= G[r].ay && cy < G[r].ay + PJ_AH) return { r, auto: true }; }
  return { r: G.length - 1, end: true };
}
const PJ_MARKS = ['dyn', 'hairpins', 'slurs', 'texts', 'instChg', 'pedals', 'ottava', 'trills', 'vgap'];
const PJ_TOOLS = {
  arrow: ['選ぶ', '1', 'ブロックをクリックでえらぶ・ドラッグで動かす（Alt か Ctrl を押しながらはなすとコピー）・ダブルクリックで中を編集。何もない所をドラッグで、まとめてえらぶ'],
  cut: ['はさみ', '2', 'ブロックをクリックした小節の所で、2つに分けます（録音は Shift で小節にそろえずに）'],
  glue: ['のり', '3', 'ブロックをクリックすると、右どなりのブロックとつなげます'],
  erase: ['消しゴム', '4', 'クリックしたブロックの中身を消します'],
};

/* ---------- ブロックを数える ---------- */
function pjContentBars(tr) {
  const has = new Uint8Array(song.bars);
  if (tr.type === 'melody') {
    for (const n of tr.notes) { const a = barOf(n.s); const z = barOf(Math.max(n.s, n.s + n.l - 1)); for (let b = Math.max(0, a); b <= Math.min(z, song.bars - 1); b++) has[b] = 1; }
  } else if (tr.type === 'drum') {
    for (const id in tr.grid) for (const s in tr.grid[id]) { const b = barOf(+s); if (b >= 0 && b < song.bars) has[b] = 1; }
  } else for (let b = 0; b < song.bars; b++) if (tr.chords[b]) has[b] = 1;
  return has;
}
function pjParts(tr) {
  return (Array.isArray(tr.parts) ? tr.parts : []).filter((p) => Array.isArray(p) && p[0] <= p[1] && p[0] < song.bars).map((p) => [p[0], Math.min(p[1], song.bars - 1)]).sort((x, y) => x[0] - y[0]);
}
function blocksOf(tr) {
  const parts = pjParts(tr);
  const has = pjContentBars(tr);
  const inPart = new Int16Array(song.bars).fill(-1);
  parts.forEach((p, i) => { for (let b = p[0]; b <= p[1]; b++) inPart[b] = i; });
  const out = parts.map((p) => ({ a: p[0], z: p[1] }));
  // ブロックに入っていない、音のある小節のつながり
  for (let b = 0; b < song.bars; b++) {
    if (!has[b] || inPart[b] >= 0) continue;
    let z = b;
    while (z + 1 < song.bars && has[z + 1] && inPart[z + 1] < 0) z++;
    out.push({ a: b, z, auto: true });
    b = z;
  }
  return out.sort((x, y) => x.a - y.a);
}
function pjMaterialize(tr) { tr.parts = blocksOf(tr).map((b) => [b.a, b.z]); }
function pjSetParts(tr, list) {
  const s = list.filter((p) => p[0] <= p[1]).sort((x, y) => x[0] - y[0]);
  // 重なりは、あとから置いた方を優先して切る
  if (s.length) tr.parts = s; else delete tr.parts;
}
// 範囲 [a,z] にかかるブロックを切りとる
function pjCarve(list, a, z) {
  const out = [];
  for (const [p, q] of list) {
    if (q < a || p > z) { out.push([p, q]); continue; }
    if (p < a) out.push([p, a - 1]);
    if (q > z) out.push([z + 1, q]);
  }
  return out;
}

/* ---------- 中身を取り出す・消す・入れる ---------- */
function pjExtract(tr, a, z) {
  const A = barStart(a), Z = barStart(z + 1);
  const d = { len: z - a + 1, A };
  if (tr.type === 'melody') {
    d.notes = tr.notes.filter((n) => n.s >= A && n.s < Z).map((n) => ({ ...n, s: n.s - A }));
    d.marks = {};
    for (const k of PJ_MARKS) if (Array.isArray(tr[k])) d.marks[k] = tr[k].filter((x) => { const t = x.t != null ? x.t : x.s; return t >= A && t < Z; }).map((x) => { const y = JSON.parse(JSON.stringify(x)); for (const f of ['t', 's', 'e']) if (y[f] != null) y[f] -= A; return y; });
  } else if (tr.type === 'drum') d.grid = extractBars(tr, a, z);
  else d.chords = tr.chords.slice(a, z + 1).map((c) => (c ? JSON.parse(JSON.stringify(c)) : null));
  return d;
}
function pjClear(tr, a, z) {
  const A = barStart(a), Z = barStart(z + 1);
  clearBars(tr, a, z);
  if (tr.type === 'melody') for (const k of PJ_MARKS) if (Array.isArray(tr[k])) tr[k] = tr[k].filter((x) => { const t = x.t != null ? x.t : x.s; return !(t >= A && t < Z); });
}
function pjPaste(tr, d, to) {
  const z = to + d.len - 1;
  if (z >= song.bars) {
    const nb = Math.min(MAX_BARS, z + 1);
    if (nb > song.bars) { song.bars = nb; for (const t of song.tracks) if (t.type === 'chord') while (t.chords.length < song.bars) t.chords.push(null); }
  }
  const last = Math.min(z, song.bars - 1);
  pjClear(tr, to, last);
  const off = barStart(to), lim = barStart(last + 1);
  if (tr.type === 'melody') {
    tr.notes.push(...d.notes.filter((n) => n.s + off < lim).map((n) => ({ ...n, s: n.s + off })));
    for (const k in d.marks) {
      if (!d.marks[k].length) continue;
      tr[k] = (tr[k] || []).concat(d.marks[k].map((x) => { const y = { ...x }; for (const f of ['t', 's', 'e']) if (y[f] != null) y[f] += off; return y; }));
    }
    tr.notes.sort((x, y) => x.s - y.s);
  } else if (tr.type === 'drum') { for (const id in d.grid) for (const s in d.grid[id]) if (+s + off < lim) (tr.grid[id] = tr.grid[id] || {})[+s + off] = d.grid[id][s]; }
  else d.chords.forEach((c, i) => { if (to + i <= last) tr.chords[to + i] = c; });
  return [to, last];
}

/* ---------- 行（トラック・録音トラック） ---------- */
function pjRows() {
  return [...song.tracks.map((t, i) => ({ kind: 't', i, ch: t, color: TRACK_COLORS[i % TRACK_COLORS.length], name: `${i + 1}. ${t.name}` })),
    ...audioLanes().map((a, li) => ({ kind: 'a', li, ch: a, color: MX_AUDIO_COLOR, name: '🎙 ' + a.name }))];
}
// ブロックの一覧（描く・さがす用）
function pjAllBlocks() {
  const out = [];
  pjRows().forEach((row, r) => {
    if (row.kind === 't') blocksOf(row.ch).forEach((b) => out.push({ r, kind: 't', t: row.i, a: b.a, z: b.z, auto: !!b.auto, x0: b.a * PJ.bw, x1: (b.z + 1) * PJ.bw }));
    else (row.ch.clips || []).forEach((c, ci) => {
      if (c.alt) return;
      const [s0, s1] = clipSpan(row.ch, c);
      out.push({ r, kind: 'a', li: row.li, ci, c, x0: pjXT(tickAtAbs(s0)), x1: pjXT(tickAtAbs(s1)) });
    });
  });
  return out;
}
const pjXT = (t) => { const b = clamp(barOf(Math.max(0, Math.min(t, totalTicks() - 1))), 0, song.bars - 1); return b * PJ.bw + ((t - barStart(b)) / barLen(b)) * PJ.bw; };
const pjKey = (b) => (b.kind === 't' ? `t${b.t}:${b.a}` : `a${b.li}:${b.ci}`);
const pjIsSel = (b) => PJ.sel.includes(pjKey(b));

/* ---------- 画面 ---------- */
function pjDialog() {
  let d = $('#dlgProj');
  if (d) return d;
  d = document.createElement('dialog');
  d.id = 'dlgProj';
  d.className = 'mixcon pjcon';
  d.innerHTML = `<div class="mxhead"><h3>曲全体</h3>
      <button class="tbtn mxplay" type="button" title="再生・停止（スペース）"></button>
      <span class="seg pjtools" role="group" aria-label="道具">${Object.entries(PJ_TOOLS).map(([k, v]) => `<button class="mini" type="button" data-tool="${k}" title="${v[0]}（${v[1]}）：${v[2]}">${v[0]}</button>`).join('')}</span>
      <span class="muted small pjhint"></span>
      <span class="sp"></span>
      <span class="seg"><button class="mini pjz" data-z="-1" type="button" title="横を小さく" aria-label="横を小さく">－</button><button class="mini pjz" data-z="0" type="button" title="曲ぜんぶが見えるように">全体</button><button class="mini pjz" data-z="1" type="button" title="横を大きく" aria-label="横を大きく">＋</button></span>
      <button class="mini pjmix" type="button" title="ミキサー（F3）">ミキサー</button>
      <button class="close dlgx" type="button" title="閉じる" aria-label="閉じる">✕</button></div>
    <div class="pjmain">
      <aside class="pjinsp"><section class="arrbox" aria-label="曲の部分の順番（アレンジャー）"></section><section class="pjinspin" aria-label="インスペクター（えらんだトラックの設定）"></section></aside>
      <div class="pjheads"><div class="pjrulerpad"><span>トラック</span><div class="pjarrpad"><b>部分</b><label class="arron" title="下に並べた順番で再生します（アレンジャー）"><input type="checkbox" class="arrplay"> この順で再生</label></div></div><div class="pjheadin"></div></div>
      <div class="pjview" tabindex="0" aria-label="曲全体（たて＝トラック、横＝小節）"><div class="pjsizer"></div><canvas class="pjcv"></canvas></div>
    </div>`;
  document.body.appendChild(d);
  const q = (s) => d.querySelector(s);
  q('.dlgx').onclick = () => d.close();
  d.addEventListener('close', () => { PJ.open = false; cancelAnimationFrame(PJ.raf); });
  q('.mxplay').onclick = () => { player.on ? stop() : play(); };
  q('.pjmix').onclick = () => { d.close(); openMixer(); };
  d.querySelectorAll('[data-tool]').forEach((b) => (b.onclick = () => pjTool(b.dataset.tool)));
  d.querySelectorAll('.pjz').forEach((b) => (b.onclick = () => pjZoom(+b.dataset.z)));
  const view = q('.pjview');
  view.addEventListener('scroll', () => { q('.pjheadin').style.transform = `translateY(${-view.scrollTop}px)`; pjDraw(); });
  view.addEventListener('pointerdown', pjDown);
  view.addEventListener('pointermove', pjMove);
  view.addEventListener('pointerup', pjUp);
  view.addEventListener('pointercancel', () => { PJ.drag = null; pjDraw(); });
  view.addEventListener('dblclick', pjDbl);
  view.addEventListener('pointerleave', () => { PJ.hover = null; pjDraw(); });
  view.addEventListener('wheel', (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); pjZoom(e.deltaY < 0 ? 1 : -1, e); } }, { passive: false });
  d.addEventListener('keydown', pjKeyDown);
  new ResizeObserver(() => PJ.open && pjDraw()).observe(view);
  return d;
}
function pjTool(t) {
  PJ.tool = t;
  const d = $('#dlgProj');
  d.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
  d.querySelector('.pjhint').textContent = PJ_TOOLS[t][2];
  d.querySelector('.pjview').dataset.tool = t;
}
function pjZoom(dir, e) {
  const view = $('#dlgProj .pjview');
  const fx = e ? e.clientX - view.getBoundingClientRect().left : view.clientWidth / 2;
  const at = (view.scrollLeft + fx) / PJ.bw;
  if (dir === 0) PJ.bw = clamp((view.clientWidth - 30) / Math.max(1, song.bars), 6, 200);
  else PJ.bw = clamp(PJ.bw * (dir > 0 ? 1.25 : 0.8), 6, 200);
  pjSizer();
  view.scrollLeft = dir === 0 ? 0 : at * PJ.bw - fx;
  pjDraw();
}
function pjSizer() {
  const d = $('#dlgProj');
  const G = pjGeo();
  d.querySelector('.pjsizer').style.width = Math.max(song.bars + 8, 16) * PJ.bw + 'px';
  d.querySelector('.pjsizer').style.height = G[G.length - 1].y + PJ_ROW + 'px';
}
function openProject() {
  const d = pjDialog();
  if (PJ.open) return;
  if (typeof closePops === 'function') closePops();
  for (const o of $$('dialog[open]')) if (o !== d) o.close();
  d.showModal();
  PJ.open = true;
  PJ.sel = [];
  pjTool(PJ.tool);
  pjRender();
  d.querySelector('.pjview').focus({ preventScroll: true });
  // 再生中は、再生位置を動かして描く
  const loop = () => { if (!PJ.open) return; if (player.on) { pjDraw(); pjFollow(); } pjPlayBtn(); PJ.raf = requestAnimationFrame(loop); };
  cancelAnimationFrame(PJ.raf);
  PJ.raf = requestAnimationFrame(loop);
}
function pjPlayBtn() { const b = $('#dlgProj .mxplay'); if (b) { const t = player.on ? '■ 止める' : '▶ 再生'; if (b.textContent !== t) b.textContent = t; } }
function pjFollow() {
  const view = $('#dlgProj .pjview');
  const p = playheadTick();
  if (p == null) return;
  const x = pjXT(p);
  if (x < view.scrollLeft || x > view.scrollLeft + view.clientWidth - 40) view.scrollLeft = Math.max(0, x - 40);
}
function pjRender() {
  if (!PJ.open) return;
  pjSizer();
  pjHeads();
  pjInspector();
  pjDraw();
}
function pjAfterRestore() { if (PJ.open) { PJ.sel = []; pjRender(); } }

/* ---------- 左のトラックの列 ---------- */
function pjHeads() {
  const box = $('#dlgProj .pjheadin');
  const lockMute = !!(song.locks && song.locks.mute);
  box.innerHTML = pjRows().map((row, r) => `<div class="pjhead ${row.kind === 't' && row.i === cur ? 'cur' : ''} ${row.ch.mute ? 'muted' : ''}" data-r="${r}" style="--tc:${row.color};height:${PJ_ROW}px">
      <i class="stripe"></i><span class="nm" title="${escapeHtml(row.name)}">${escapeHtml(row.name)}</span>
      <span class="ms"><button class="mini pm ${row.ch.mute ? 'on' : ''}" title="消音" ${lockMute ? 'disabled' : ''}>M</button><button class="mini ps ${row.ch.solo ? 'on' : ''}" title="ソロ" ${lockMute ? 'disabled' : ''}>S</button><button class="mini pa ${PJ.auto[row.ch.id] ? 'on' : ''} ${autoAny(row.ch) ? 'has' : ''}" title="オートメーション：曲の途中で音量・左右・響き・明るさを自動で変える線を出す">A</button></span>
      <small class="muted">${row.kind === 't' ? escapeHtml(row.ch.type === 'drum' ? 'ドラム' : row.ch.type === 'chord' ? 'コード' : Sound.INSTRUMENTS[row.ch.inst] || '') : '録音'}${row.ch.locked ? '・ロック' : ''}</small></div>${PJ.auto[row.ch.id] ? autoHeadHtml(row) : ''}`).join('') + `<div class="pjhead add" style="height:${PJ_ROW}px"><button class="mini pjaddA" type="button">＋ 録音トラック</button></div>`;
  box.querySelectorAll('.pjhead[data-r]').forEach((el) => {
    const row = pjRows()[+el.dataset.r];
    el.onclick = (e) => { if (e.target.closest('button')) return; if (row.kind === 't') { selectTrack(row.i, false); pjHeads(); pjInspector(); pjDraw(); } };
    el.querySelector('.pm').onclick = () => { edit(() => { row.ch.mute = !row.ch.mute; }, '消音'); if (typeof mixLiveAll === 'function') mixLiveAll(); pjRender(); };
    el.querySelector('.ps').onclick = () => { edit(() => { row.ch.solo = !row.ch.solo; }, 'ソロ'); if (typeof mixLiveAll === 'function') mixLiveAll(); pjRender(); };
    el.querySelector('.pa').onclick = () => { if (PJ.auto[row.ch.id]) delete PJ.auto[row.ch.id]; else PJ.auto[row.ch.id] = autoFirstKey(row.ch); pjRender(); };
  });
  autoHeadWire(box);
  box.querySelector('.pjaddA').onclick = () => { addAudioLane(); pjRender(); };
}
/* ---------- インスペクター（えらんだトラック） ---------- */
function pjInspector() {
  const box = $('#dlgProj .pjinspin');
  const tr = song.tracks[cur];
  if (!tr) { box.innerHTML = ''; return; }
  if (typeof arrPanel === 'function') arrPanel();
  const c = { kind: 'track', ch: tr, idx: cur, max: 1.5 };
  const f = chFx(tr);
  const dis = tr.locked ? 'aria-disabled="true"' : '';
  box.style.setProperty('--tc', TRACK_COLORS[cur % TRACK_COLORS.length]);
  box.innerHTML = `<div class="mxname">${escapeHtml(`${cur + 1}. ${tr.name}`)}</div>
    <div class="pjrow"><span class="muted small">楽器</span><b>${escapeHtml(tr.type === 'drum' ? 'ドラム' : tr.type === 'chord' ? 'コード伴奏・' + (Sound.INSTRUMENTS[tr.inst] || '') : Sound.INSTRUMENTS[tr.inst] || '')}</b></div>
    <label class="pjrow"><span class="muted small">音量</span><input type="range" class="pjvol" min="0" max="1" step="0.001" value="${volToFader(+tr.vol || 0, 1.5)}" ${tr.locked ? 'disabled' : ''}><output>${volDb(+tr.vol || 0)}</output></label>
    <div class="mxsec"><b>音質</b>${knobHtml('hi', f.hi, dis)}${knobHtml('mid', f.mid, dis)}${knobHtml('lo', f.lo, dis)}</div>
    <div class="mxsec"><b>つぶ・送り・左右</b>${knobHtml('comp', f.comp, dis)}${knobHtml('rev', f.rev, dis)}${knobHtml('pan', +tr.pan || 0, dis)}</div>
    <div class="mxsec"><b>ひずみ・ゆれ・やまびこ</b>${knobHtml('dist', f.dist, dis)}${knobHtml('cho', f.cho, dis)}${knobHtml('dly', f.dly, dis)}</div>
    <div class="pjbtns"><button class="mini pjedit" type="button">このトラックを編集</button><button class="mini pjmix2" type="button">ミキサーでくわしく</button></div>
    <p class="muted small pjhelp">ブロックをダブルクリックすると、その小節の中を編集できます。</p>`;
  box.querySelectorAll('.knob').forEach((kn) => knobWire(kn, c));
  const v = box.querySelector('.pjvol');
  v.oninput = () => { tr.vol = +faderToVol(+v.value, 1.5).toFixed(3); mixLive(c); box.querySelector('label output').textContent = volDb(tr.vol); };
  v.onpointerdown = v.onfocus = () => mxBegin();
  v.onchange = () => mxEnd('音量');
  box.querySelector('.pjedit').onclick = () => pjOpenEditor(cur, ui.sel && ui.sel.t === cur ? ui.sel.b0 : 0);
  box.querySelector('.pjmix2').onclick = () => { $('#dlgProj').close(); openMixer(); };
}
function pjOpenEditor(t, b) {
  $('#dlgProj').close();
  selectTrack(t, false);
  selectBars(t, b, b);
  ui.startTick = barStart(b);
  ui.inputTick = ui.startTick;
  scrollEditorToBar(b);
  if (typeof isPhone !== 'undefined' && isPhone && typeof setPhoneView === 'function') setPhoneView('edit');
  draw(); drawOverview(); updateMini();
}

/* ---------- 描く ---------- */
function pjDraw() {
  if (!PJ.open) return;
  const view = $('#dlgProj .pjview');
  const cv = view.querySelector('.pjcv');
  const W = view.clientWidth, H = view.clientHeight;
  const dpr = devicePixelRatio || 1;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const sx = view.scrollLeft, sy = view.scrollTop;
  const bw = PJ.bw;
  const rows = pjRows();
  g.fillStyle = '#1f2127';
  g.fillRect(0, 0, W, H);
  // 行
  g.save();
  g.beginPath(); g.rect(0, PJ_RULER, W, H - PJ_RULER); g.clip();
  const G = pjGeo();
  rows.forEach((row, r) => {
    const y = G[r].y - sy;
    if (G[r].ay != null) autoLaneDraw(g, row, G[r].ak, G[r].ay - sy, W, sx);
    if (y > H || y + PJ_ROW < PJ_RULER) return;
    g.fillStyle = row.kind === 't' && row.i === cur ? '#2a2e38' : r % 2 ? '#22252c' : '#25282f';
    g.fillRect(0, y, W, PJ_ROW);
    g.fillStyle = '#15171b';
    g.fillRect(0, y + PJ_ROW - 1, W, 1);
  });
  // 小節の線
  const b0 = Math.max(0, Math.floor(sx / bw)), b1 = Math.min(song.bars + 8, Math.ceil((sx + W) / bw));
  const every = bw < 14 ? 8 : bw < 28 ? 4 : 1;
  for (let b = b0; b <= b1; b++) {
    const x = Math.round(b * bw - sx) + 0.5;
    g.fillStyle = b % every === 0 ? 'rgba(255,255,255,.10)' : 'rgba(255,255,255,.04)';
    g.fillRect(x, PJ_RULER, 1, H);
  }
  // 曲のおわりより後ろ
  const xe = song.bars * bw - sx;
  if (xe < W) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(xe, PJ_RULER, W - xe, H); }
  // ブロック
  const blocks = pjAllBlocks();
  const dr = PJ.drag && PJ.drag.mode === 'move' && PJ.drag.moved ? PJ.drag : null;
  for (const bl of blocks) {
    const row = rows[bl.r];
    const y = G[bl.r].y - sy + 3;
    const x = bl.x0 - sx, w = Math.max(3, bl.x1 - bl.x0);
    if (x > W || x + w < 0 || y > H || y + PJ_ROW < 0) continue;
    pjBlock(g, bl, row, x, y, w, PJ_ROW - 6, pjIsSel(bl), dr && pjIsSel(bl) ? 0.35 : 1);
  }
  // 動かしている途中の形
  if (dr) {
    for (const bl of blocks) {
      if (!pjIsSel(bl)) continue;
      const nr = bl.r + dr.dRow;
      if (nr < 0 || nr >= rows.length) continue;
      const y = G[nr].y - sy + 3;
      const x = bl.x0 + dr.dBar * bw - sx;
      g.save();
      g.globalAlpha = 0.85;
      pjBlock(g, bl, rows[bl.r], x, y, Math.max(3, bl.x1 - bl.x0), PJ_ROW - 6, true, 1);
      g.restore();
      g.strokeStyle = dr.copy ? '#3fb96c' : '#fff';
      g.setLineDash([4, 3]); g.lineWidth = 1.5;
      g.strokeRect(x + 0.5, y + 0.5, Math.max(3, bl.x1 - bl.x0) - 1, PJ_ROW - 7);
      g.setLineDash([]);
    }
    if (dr.copy) { g.fillStyle = '#3fb96c'; g.font = 'bold 12px "Doremi UI", sans-serif'; g.fillText('＋ コピー', dr.cx + 14, dr.cy + 4); }
  }
  // まとめてえらぶ四角
  if (PJ.drag && PJ.drag.mode === 'band' && PJ.drag.moved) {
    const D = PJ.drag;
    g.fillStyle = 'rgba(79,163,255,.15)'; g.strokeStyle = '#4fa3ff';
    const x = Math.min(D.x0, D.x1) - sx, y = Math.min(D.y0, D.y1) - sy;
    g.fillRect(x, y, Math.abs(D.x1 - D.x0), Math.abs(D.y1 - D.y0));
    g.strokeRect(x + 0.5, y + 0.5, Math.abs(D.x1 - D.x0), Math.abs(D.y1 - D.y0));
  }
  // はさみの線
  if (PJ.hover && PJ.tool === 'cut' && PJ.hover.bl) {
    const x = PJ.hover.cx - sx;
    g.fillStyle = '#ffd43b';
    g.fillRect(Math.round(x), G[PJ.hover.bl.r].y - sy, 2, PJ_ROW);
  }
  g.restore();
  // 目もり（上）
  g.fillStyle = '#17191e';
  g.fillRect(0, 0, W, PJ_RULER);
  if (ui.loopRange) {
    const xa = ui.loopRange[0] * bw - sx, xz = ui.loopRange[1] * bw - sx;
    g.fillStyle = ui.loopOn ? 'rgba(79,163,255,.45)' : 'rgba(140,150,170,.3)';
    g.fillRect(xa, 0, xz - xa, 8);
  }
  g.font = '11px "Doremi UI", sans-serif';
  g.textBaseline = 'middle';
  for (let b = b0; b < Math.min(b1, song.bars); b++) {
    const x = b * bw - sx;
    g.fillStyle = 'rgba(255,255,255,.25)';
    g.fillRect(Math.round(x), b % every === 0 ? 14 : 22, 1, PJ_RT - (b % every === 0 ? 14 : 22));
    if (b % every === 0) { g.fillStyle = '#c9ceda'; g.fillText(String(b + 1), x + 3, 20); }
    const rm = song.rehearsal && song.rehearsal[b];
    if (rm) { const txt = typeof rm === 'string' ? rm : rm.t || String(rm); g.fillStyle = '#ffd43b'; g.font = 'bold 11px "Doremi UI", sans-serif'; g.fillText(String(txt).slice(0, 12), x + (b % every === 0 ? 22 : 3), 9); g.font = '11px "Doremi UI", sans-serif'; }
  }
  g.fillStyle = '#000'; g.fillRect(0, PJ_RT - 1, W, 1);
  if (typeof arrLaneDraw === 'function') arrLaneDraw(g, W, sx);
  g.fillStyle = '#000'; g.fillRect(0, PJ_RULER - 1, W, 1);
  // 再生位置
  const p = player.on ? playheadTick() : ui.startTick || 0;
  if (p != null) {
    const x = Math.round(pjXT(p) - sx) + 0.5;
    g.fillStyle = player.on ? '#ff4d4f' : '#e8e8e8';
    g.fillRect(x - 0.5, 0, 1.5, H);
    g.beginPath(); g.moveTo(x - 6, 0); g.lineTo(x + 6, 0); g.lineTo(x, 9); g.closePath(); g.fill();
  }
}
function pjBlock(g, bl, row, x, y, w, h, sel, alpha) {
  g.save();
  g.globalAlpha = alpha;
  const col = row.color;
  g.fillStyle = col;
  g.globalAlpha = alpha * (sel ? 0.55 : 0.32);
  pjRound(g, x + 0.5, y, w - 1, h, 4); g.fill();
  g.globalAlpha = alpha;
  g.fillStyle = col;
  pjRound(g, x + 0.5, y, w - 1, 13, [4, 4, 0, 0]); g.fill();
  g.strokeStyle = sel ? '#ffffff' : 'rgba(0,0,0,.6)';
  g.lineWidth = sel ? 1.5 : 1;
  pjRound(g, x + 0.5, y, w - 1, h, 4); g.stroke();
  g.save();
  g.beginPath(); g.rect(x + 1, y, w - 2, h); g.clip();
  g.fillStyle = '#0d0f14';
  g.font = 'bold 10px "Doremi UI", sans-serif';
  g.textBaseline = 'middle';
  const label = row.kind === 'a' ? row.ch.name : row.ch.name;
  if (w > 24) g.fillText(label, x + 4, y + 7);
  // 中身
  const iy = y + 15, ih = h - 17;
  g.fillStyle = 'rgba(255,255,255,.85)';
  if (bl.kind === 't') {
    const tr = row.ch;
    const A = barStart(bl.a), Z = barStart(bl.z + 1);
    if (tr.type === 'melody') {
      const ns = tr.notes.filter((n) => n.s >= A && n.s < Z);
      if (ns.length) {
        let lo = 127, hi = 0; for (const n of ns) { lo = Math.min(lo, n.p); hi = Math.max(hi, n.p); }
        lo -= 2; hi += 2;
        for (const n of ns) { const nx = pjXT(n.s) - pjXT(A) + x, nw = Math.max(1.5, pjXT(Math.min(n.s + n.l, totalTicks() - 1)) - pjXT(n.s) - 1); g.fillRect(nx, iy + ih - ((n.p - lo) / (hi - lo)) * ih - 1, nw, 2); }
      }
    } else if (tr.type === 'drum') {
      for (const id in tr.grid) for (const s in tr.grid[id]) { const t = +s; if (t < A || t >= Z) continue; g.fillRect(pjXT(t) - pjXT(A) + x, iy + ((id.charCodeAt(0) * 7 + id.length * 13) % Math.max(1, ih - 3)), 1.5, 3); }
    } else {
      g.font = '10px "Doremi UI", sans-serif';
      for (let b = bl.a; b <= bl.z; b++) if (tr.chords[b] && PJ.bw > 26) g.fillText(chordLabel(tr.chords[b]), x + (b - bl.a) * PJ.bw + 3, iy + ih / 2, PJ.bw - 5);
    }
  } else {
    const pk = audioPeaks.get(bl.c.k);
    if (!pk) audioBufOf(bl.c.k);
    else {
      const ts = cTs(bl.c), len = cLen(bl.c), mid = iy + ih / 2;
      for (let px = 0; px < w; px++) {
        const j = Math.floor((ts + (px / w) * len) / PEAK_SEC), j2 = Math.floor((ts + ((px + 1) / w) * len) / PEAK_SEC);
        let m = 0; for (let q2 = j; q2 <= Math.max(j, j2 - 1) && q2 < pk.length; q2++) m = Math.max(m, pk[q2]);
        const hh = Math.max(0.5, Math.min(1, m * 1.6) * (ih / 2));
        g.fillRect(x + px, mid - hh, 1, hh * 2);
      }
    }
  }
  g.restore();
  g.restore();
}
function pjRound(g, x, y, w, h, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, Math.max(1, w), h, r); else g.rect(x, y, Math.max(1, w), h); }

/* ---------- さわる ---------- */
function pjPt(e) {
  const view = $('#dlgProj .pjview');
  const R = view.getBoundingClientRect();
  const vx = e.clientX - R.left, vy = e.clientY - R.top;
  return { vx, vy, cx: vx + view.scrollLeft, cy: vy + view.scrollTop, ruler: vy < PJ_RT, arr: vy >= PJ_RT && vy < PJ_RULER };
}
function pjHit(pt) {
  if (pt.ruler) return null;
  const at = pjRowAt(pt.cy);
  if (at.auto) return { r: at.r, auto: true, bl: null };
  const r = at.r;
  const bls = pjAllBlocks().filter((b) => b.r === r && pt.cx >= b.x0 && pt.cx < Math.max(b.x1, b.x0 + 4));
  return { r, bl: bls[bls.length - 1] || null };
}
function pjDown(e) {
  if (e.button > 0) return;
  const view = $('#dlgProj .pjview');
  const pt = pjPt(e);
  if (pt.vx > view.clientWidth || pt.vy > view.clientHeight) return; // スクロールバー
  view.focus({ preventScroll: true });
  if (pt.arr) { arrDown(e, pt); return; }
  if (pt.ruler) {
    const b = clamp(Math.floor(pt.cx / PJ.bw), 0, song.bars - 1);
    PJ.drag = { mode: 'ruler', b0: b, b1: b, moved: false, x: e.clientX };
    view.setPointerCapture(e.pointerId);
    return;
  }
  const h = pjHit(pt);
  const rows = pjRows();
  if (h && h.auto) { autoLaneDown(e, rows[h.r], pt, h.r); return; }
  if (h && h.r >= 0 && h.r < rows.length && rows[h.r].kind === 't' && rows[h.r].i !== cur) { selectTrack(rows[h.r].i, false); pjHeads(); pjInspector(); }
  if (PJ.tool !== 'arrow') { if (h && h.bl) pjToolAct(h.bl, pt, e); return; }
  if (h && h.bl) {
    const k = pjKey(h.bl);
    if (e.shiftKey) PJ.sel = PJ.sel.includes(k) ? PJ.sel.filter((x) => x !== k) : [...PJ.sel, k];
    else if (!PJ.sel.includes(k)) PJ.sel = [k];
    PJ.drag = { mode: 'move', x: e.clientX, y: e.clientY, cx0: pt.cx, cy0: pt.cy, dBar: 0, dRow: 0, moved: false, copy: false };
  } else if (e.pointerType === 'touch') {
    // 指で何もない所をさわったら、画面を動かす
    PJ.drag = { mode: 'pan', x: e.clientX, y: e.clientY, sl: view.scrollLeft, st: view.scrollTop, moved: false };
  } else {
    if (!e.shiftKey) PJ.sel = [];
    PJ.drag = { mode: 'band', x: e.clientX, y: e.clientY, x0: pt.cx, y0: pt.cy, x1: pt.cx, y1: pt.cy, moved: false, base: [...PJ.sel] };
  }
  view.setPointerCapture(e.pointerId);
  pjDraw();
}
function pjMove(e) {
  const pt = pjPt(e);
  const D = PJ.drag;
  if (D && D.mode === 'auto') { autoLaneMove(e, pt); return; }
  if (D && D.mode === 'arr') { arrMove(e, pt); return; }
  if (!D) {
    const h = PJ.tool === 'cut' ? pjHit(pt) : null;
    const nh = h && h.bl ? { bl: h.bl, cx: pjCutX(h.bl, pt.cx, e.shiftKey) } : null;
    if (JSON.stringify(nh && [nh.cx, nh.bl.r]) !== JSON.stringify(PJ.hover && [PJ.hover.cx, PJ.hover.bl.r])) { PJ.hover = nh; pjDraw(); }
    return;
  }
  if (!D.moved && Math.hypot(e.clientX - D.x, e.clientY - D.y) < 5) return;
  D.moved = true;
  if (D.mode === 'pan') {
    const view = $('#dlgProj .pjview');
    view.scrollLeft = D.sl - (e.clientX - D.x);
    view.scrollTop = D.st - (e.clientY - D.y);
    return;
  }
  if (D.mode === 'ruler') {
    D.b1 = clamp(Math.floor(pt.cx / PJ.bw), 0, song.bars - 1);
    ui.loopRange = [Math.min(D.b0, D.b1), Math.max(D.b0, D.b1) + 1];
    ui.loopOn = true;
    const bl = $('#btnLoop'); if (bl) bl.classList.add('on');
  } else if (D.mode === 'move') {
    D.dBar = Math.round((pt.cx - D.cx0) / PJ.bw);
    D.dRow = pjRowAt(pt.cy).r - pjRowAt(D.cy0).r;
    D.copy = e.altKey || e.ctrlKey || e.metaKey;
    D.cx = pt.vx; D.cy = pt.vy;
  } else if (D.mode === 'band') {
    D.x1 = pt.cx; D.y1 = pt.cy;
    const xa = Math.min(D.x0, D.x1), xz = Math.max(D.x0, D.x1), ya = Math.min(D.y0, D.y1), yz = Math.max(D.y0, D.y1);
    const G = pjGeo(); const inside = pjAllBlocks().filter((b) => { const y = G[b.r].y; return b.x1 > xa && b.x0 < xz && y + PJ_ROW > ya && y < yz; }).map(pjKey);
    PJ.sel = [...new Set([...D.base, ...inside])];
  }
  pjDraw();
}
function pjUp(e) {
  const D = PJ.drag;
  PJ.drag = null;
  if (!D) return;
  if (D.mode === 'auto') { autoLaneUp(D); return; }
  if (D.mode === 'arr') { arrUp(D); return; }
  if (D.mode === 'pan') { if (!D.moved) { PJ.sel = []; pjDraw(); } return; }
  if (D.mode === 'ruler') {
    if (!D.moved) {
      const was = player.on;
      if (was) stop();
      ui.startTick = barStart(D.b0);
      ui.inputTick = ui.startTick;
      if (was) play();
      drawOverview(); draw(); updateMini();
    } else { drawOverview(); toast(`${ui.loopRange[0] + 1}〜${ui.loopRange[1]}小節をくりかえします`); }
    pjDraw();
    return;
  }
  if (D.mode === 'move' && D.moved && (D.dBar || D.dRow)) pjMoveSel(D.dBar, D.dRow, e.altKey || e.ctrlKey || e.metaKey);
  pjDraw();
}
function pjDbl(e) {
  const pt = pjPt(e);
  if (pt.arr) { arrDbl(pt); return; }
  const h = pjHit(pt);
  if (!h || !h.bl) return;
  if (h.auto) return;
  if (h.bl.kind === 'a') { $('#dlgProj').close(); audioEditorOpen(audioLanes()[h.bl.li].id); return; }
  pjOpenEditor(h.bl.t, clamp(Math.floor(pt.cx / PJ.bw), h.bl.a, h.bl.z));
}
function pjKeyDown(e) {
  if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || e.target.closest('.knob')) return;
  const k = e.key;
  if (k === ' ') { e.preventDefault(); player.on ? stop() : play(); return; }
  if (k === 'F3') { e.preventDefault(); $('#dlgProj').close(); openMixer(); return; }
  const tl = Object.keys(PJ_TOOLS).find((t) => PJ_TOOLS[t][1] === k);
  if (tl && !e.ctrlKey && !e.metaKey) { e.preventDefault(); pjTool(tl); return; }
  if ((k === 'Delete' || k === 'Backspace') && PJ.arrSel) { e.preventDefault(); arrDelete(PJ.arrSel); return; }
  if ((k === 'Delete' || k === 'Backspace') && PJ.sel.length) { e.preventDefault(); pjDeleteSel(); return; }
  if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'd' && PJ.sel.length) { e.preventDefault(); pjDuplicate(); return; }
  if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'a') { e.preventDefault(); PJ.sel = pjAllBlocks().map(pjKey); pjDraw(); return; }
  if ((k === 'ArrowLeft' || k === 'ArrowRight') && PJ.sel.length && !e.ctrlKey) { e.preventDefault(); pjMoveSel(k === 'ArrowLeft' ? -1 : 1, 0, false); return; }
  if (e.ctrlKey || e.metaKey) {
    // もどす・やり直す（ほかの窓が開いているときも使えるように）
    if (k.toLowerCase() === 'z' || k.toLowerCase() === 'y') return;
  }
}
// はさみで切る位置（小節の線にそろえる。録音で Shift のときは、そのまま）
function pjCutX(bl, cx, free) {
  if (bl.kind === 'a' && free) return cx;
  const b = Math.round(cx / PJ.bw);
  const lo = bl.kind === 't' ? bl.a + 1 : Math.ceil(bl.x0 / PJ.bw + 0.01);
  const hi = bl.kind === 't' ? bl.z : Math.floor(bl.x1 / PJ.bw - 0.01);
  return clamp(b, lo, Math.max(lo, hi)) * PJ.bw;
}
const pjSelBlocks = () => pjAllBlocks().filter(pjIsSel);
function pjLockedMsg(tr) { if (locked(tr)) { toast(`「${tr.name}」はロックされています`); return true; } return false; }

/* ---------- 道具 ---------- */
function pjToolAct(bl, pt, e) {
  const t = PJ.tool;
  if (bl.kind === 'a') {
    const lane = audioLanes()[bl.li];
    if (t === 'erase') { edit(() => { lane.clips.splice(bl.ci, 1); }, '録音を消す'); }
    else if (t === 'glue') { toast('録音は、つなげられません（分けた録音は、録音の編集で動かせます）'); return; }
    else if (t === 'cut') {
      const cx = pjCutX(bl, pt.cx, e.shiftKey);
      if (cx <= bl.x0 + 2 || cx >= bl.x1 - 2) return toast('ここでは分けられません');
      const T = cx / PJ.bw;
      const b = Math.floor(T);
      const tick = barStart(b) + (T - b) * barLen(b);
      const at = absSec(playTickOf(Math.min(tick, totalTicks() - 1)));
      const c = bl.c;
      const [a] = clipSpan(lane, c);
      edit(() => {
        const right = { ...c, ts: Math.round((cTs(c) + (at - a)) * 10000) / 10000 };
        delete right.fi;
        c.te = right.ts;
        delete c.fo;
        setClipStart(lane, right, tick);
        lane.clips.splice(lane.clips.indexOf(c) + 1, 0, right);
      }, '録音を分ける');
    }
    PJ.sel = [];
    pjAfterEdit();
    return;
  }
  const tr = song.tracks[bl.t];
  if (pjLockedMsg(tr)) return;
  if (t === 'erase') {
    edit(() => { pjMaterialize(tr); pjClear(tr, bl.a, bl.z); pjSetParts(tr, pjCarve(tr.parts, bl.a, bl.z)); }, `${bl.a + 1}〜${bl.z + 1}小節を消す`);
  } else if (t === 'cut') {
    const b = Math.round(pjCutX(bl, pt.cx) / PJ.bw);
    if (!(b > bl.a && b <= bl.z)) return toast('1小節のブロックは、分けられません');
    edit(() => { pjMaterialize(tr); pjSetParts(tr, [...pjCarve(tr.parts, bl.a, bl.z), [bl.a, b - 1], [b, bl.z]]); }, 'ブロックを分ける');
  } else if (t === 'glue') {
    const next = blocksOf(tr).find((x) => x.a > bl.z);
    if (!next) return toast('右どなりにブロックがありません');
    edit(() => { pjMaterialize(tr); pjSetParts(tr, [...pjCarve(tr.parts, bl.a, next.z), [bl.a, next.z]]); }, 'ブロックをつなぐ');
  }
  PJ.sel = [];
  pjAfterEdit();
}
function pjAfterEdit() {
  if (typeof ovCacheKey !== 'undefined') ovCacheKey = '';
  pjRender();
}
// えらんだブロックを動かす（copy＝コピー）。dRow＝何行うごかすか（同じ種類のトラックへ）
function pjMoveSel(dBar, dRow, copy) {
  const sel = pjSelBlocks();
  if (!sel.length) return;
  const rows = pjRows();
  // 行き先の確認
  for (const bl of sel) {
    const nr = bl.r + dRow;
    const src = rows[bl.r], dst = rows[nr];
    if (!dst) return toast('そこには動かせません');
    if (src.kind !== dst.kind || (src.kind === 't' && src.ch.type !== dst.ch.type)) return toast('ちがう種類のトラックには動かせません');
    if (src.kind === 't' && (locked(src.ch) || locked(dst.ch))) return toast('ロックされたトラックがあります');
    if (bl.kind === 't' && bl.a + dBar < 0) return toast('曲のはじめより前には動かせません');
  }
  const newSel = [];
  edit(() => {
    // トラックのブロック：先に全部取り出してから、消して、入れる
    const tb = sel.filter((b) => b.kind === 't').map((b) => ({ b, d: pjExtract(song.tracks[b.t], b.a, b.z), dst: rows[b.r + dRow].i }));
    for (const x of tb) { const tr = song.tracks[x.b.t]; pjMaterialize(tr); }
    for (const x of tb) { const tr = song.tracks[x.dst]; pjMaterialize(tr); }
    if (!copy) for (const x of tb) { const tr = song.tracks[x.b.t]; pjClear(tr, x.b.a, x.b.z); tr.parts = pjCarve(tr.parts, x.b.a, x.b.z); }
    for (const x of tb) {
      const tr = song.tracks[x.dst];
      const [a, z] = pjPaste(tr, x.d, x.b.a + dBar);
      pjSetParts(tr, [...pjCarve(tr.parts || [], a, z), [a, z]]);
      newSel.push(`t${x.dst}:${a}`);
    }
    for (const tr of song.tracks) if (tr.parts) pjSetParts(tr, tr.parts);
    // 録音のブロック
    const ab = sel.filter((b) => b.kind === 'a');
    const moves = ab.map((b) => { const lane = audioLanes()[b.li]; const T0 = Math.round(tickAtAbs(clipStartSec(lane, b.c)) * 10) / 10; /* 計算の小さなずれで、前の小節にならないように */ const b0 = barOf(Math.max(0, T0)); const nb = clamp(b0 + dBar, 0, song.bars - 1); return { b, lane, to: audioLanes()[b.li + dRow], T: barStart(nb) + (T0 - barStart(b0)) * (barLen(nb) / barLen(b0)) }; });
    for (const m of moves) {
      let c = m.b.c;
      if (copy) c = JSON.parse(JSON.stringify(c));
      else if (m.to !== m.lane) m.lane.clips.splice(m.lane.clips.indexOf(c), 1);
      if (copy || m.to !== m.lane) m.to.clips.push(c);
      setClipStart(m.to, c, m.T);
    }
  }, copy ? 'ブロックをコピー' : 'ブロックを動かす');
  PJ.sel = newSel;
  pjAfterEdit();
}
function pjDeleteSel() {
  const sel = pjSelBlocks();
  if (sel.some((b) => b.kind === 't' && locked(song.tracks[b.t]))) return toast('ロックされたトラックがあります');
  edit(() => {
    for (const b of sel.filter((x) => x.kind === 't')) { const tr = song.tracks[b.t]; pjMaterialize(tr); pjClear(tr, b.a, b.z); pjSetParts(tr, pjCarve(tr.parts, b.a, b.z)); }
    const ab = sel.filter((x) => x.kind === 'a');
    for (const b of ab) { const lane = audioLanes()[b.li]; const i = lane.clips.indexOf(b.c); if (i >= 0) lane.clips.splice(i, 1); }
  }, 'ブロックを消す');
  PJ.sel = [];
  pjAfterEdit();
}
// えらんだブロックを、すぐ右にもう1つ（Ctrl+D）
function pjDuplicate() {
  const sel = pjSelBlocks().filter((b) => b.kind === 't');
  if (!sel.length) return toast('録音のコピーは、Alt を押しながらドラッグしてください');
  const a = Math.min(...sel.map((b) => b.a)), z = Math.max(...sel.map((b) => b.z));
  PJ.sel = sel.map(pjKey);
  pjMoveSel(z - a + 1, 0, true);
}

addEventListener('keydown', (e) => {
  if (e.key !== 'F4' || e.defaultPrevented) return;
  if (/INPUT|SELECT|TEXTAREA/.test((e.target && e.target.tagName) || '')) return;
  e.preventDefault();
  if (PJ.open) $('#dlgProj').close(); else openProject();
});
