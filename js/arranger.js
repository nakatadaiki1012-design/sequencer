/* ============================================================
   曲の部分（Cubase のアレンジャートラックのようなもの）
   ・曲全体の画面のいちばん上の段に「イントロ」「Aメロ」「サビ」のような部分をつくる
   ・左の「並べる順番」に部分を足していくと、その順番で再生する（「この順で再生」）
   ・「この順番で曲を作りなおす」で、ほんとうに小節を並べかえた曲にする
   ============================================================ */
const ARR_COLORS = ['#e5484d', '#3e63dd', '#30a46c', '#f5a524', '#8e4ec6', '#f76b15', '#12a594', '#d6409f', '#7c8a9e', '#a18072', '#5b5bd6', '#86ead4'];
const ARR_NAMES = ['イントロ', 'Aメロ', 'Bメロ', 'サビ', '間奏', 'Cメロ', 'アウトロ'];
const arrSecs = () => (Array.isArray(song.sections) ? song.sections : []);
const arrById = (id) => arrSecs().find((s) => s.id === id);
const arrIdNew = () => 's' + Math.random().toString(36).slice(2, 9);
function arrNextName() {
  const used = new Set(arrSecs().map((s) => s.n));
  const f = ARR_NAMES.find((n) => !used.has(n));
  if (f) return f;
  for (let i = 2; ; i++) for (const n of ARR_NAMES) if (!used.has(n + i)) return n + i;
}
const arrX = (b) => b * PJ.bw;

/* ---------- 上の段を描く ---------- */
function arrLaneDraw(g, W, sx) {
  const y = PJ_RT;
  g.fillStyle = '#1b1d22';
  g.fillRect(0, y, W, PJ_ARR);
  const chain = arrChain();
  // いま鳴っている部分
  let playing = null;
  if (player.on && chain && orderCache.pos) { const pt = playheadPlay(); if (pt != null) playing = chain[orderCache.pos[playBarOf(pt)]]; }
  for (const s of arrSecs()) {
    const x = arrX(s.a) - sx, w = arrX(s.z + 1) - arrX(s.a);
    if (x > W || x + w < 0) continue;
    const col = ARR_COLORS[s.c % ARR_COLORS.length];
    const sel = PJ.arrSel === s.id;
    g.fillStyle = col;
    g.globalAlpha = sel ? 1 : 0.8;
    pjRound(g, x + 1, y + 3, w - 2, PJ_ARR - 6, 4); g.fill();
    g.globalAlpha = 1;
    if (sel || (playing && playing.id === s.id)) { g.strokeStyle = playing && playing.id === s.id ? '#ff4d4f' : '#fff'; g.lineWidth = 2; pjRound(g, x + 1, y + 3, w - 2, PJ_ARR - 6, 4); g.stroke(); g.lineWidth = 1; }
    g.save(); g.beginPath(); g.rect(x + 2, y, w - 4, PJ_ARR); g.clip();
    g.fillStyle = '#0d0f14'; g.font = 'bold 12px "Doremi UI", sans-serif'; g.textBaseline = 'middle';
    const n = (song.arr || []).filter((id) => id === s.id).length;
    g.fillText(s.n + (n > 1 ? ` ×${n}` : ''), x + 6, y + PJ_ARR / 2);
    g.restore();
  }
  // つくっている途中
  const D = PJ.drag && PJ.drag.mode === 'arr' && PJ.drag.kind === 'new' && PJ.drag.moved ? PJ.drag : null;
  if (D) {
    const a = Math.min(D.b0, D.b1), z = Math.max(D.b0, D.b1);
    g.strokeStyle = '#fff'; g.setLineDash([4, 3]);
    g.strokeRect(arrX(a) - sx + 1.5, y + 3.5, arrX(z + 1) - arrX(a) - 3, PJ_ARR - 7);
    g.setLineDash([]);
  }
  if (!arrSecs().length && !D) {
    g.fillStyle = 'rgba(255,255,255,.35)'; g.font = '11px "Doremi UI", sans-serif'; g.textBaseline = 'middle';
    g.fillText('ここを横にドラッグすると、曲の部分（イントロ・Aメロ・サビ…）をつくれます', 8 - Math.min(sx, 0), y + PJ_ARR / 2);
  }
}
/* ---------- さわる ---------- */
function arrHitAt(cx) {
  const b = Math.floor(cx / PJ.bw);
  return arrSecs().find((s) => b >= s.a && b <= s.z) || null;
}
function arrDown(e, pt) {
  const view = $('#dlgProj .pjview');
  const b = clamp(Math.floor(pt.cx / PJ.bw), 0, song.bars - 1);
  const s = arrHitAt(pt.cx);
  const snap = snapshot();
  if (s && PJ.tool === 'erase') { arrDelete(s.id); return; }
  if (s) {
    PJ.arrSel = s.id;
    // はしをつかむと、長さを変える
    const xl = arrX(s.a), xr = arrX(s.z + 1);
    const edge = pt.cx - xl < 7 && s.z > s.a ? 'l' : xr - pt.cx < 7 ? 'r' : pt.cx - xl < 7 ? 'r' : null;
    PJ.drag = { mode: 'arr', kind: edge || 'move', s, snap, b0: b, a0: s.a, z0: s.z, x: e.clientX, y: e.clientY, moved: false };
  } else {
    PJ.arrSel = null;
    PJ.drag = { mode: 'arr', kind: 'new', snap, b0: b, b1: b, x: e.clientX, y: e.clientY, moved: false };
  }
  view.setPointerCapture(e.pointerId);
  pjDraw(); arrPanel();
}
// ほかの部分と重ならないように
function arrFree(a, z, skip) { return !arrSecs().some((s) => s !== skip && s.a <= z && s.z >= a); }
function arrMove(e, pt) {
  const D = PJ.drag;
  if (!D.moved && Math.hypot(e.clientX - D.x, e.clientY - D.y) < 4) return;
  D.moved = true;
  const b = clamp(Math.floor(pt.cx / PJ.bw), 0, song.bars - 1);
  if (D.kind === 'new') D.b1 = b;
  else {
    const s = D.s;
    let a = s.a, z = s.z;
    if (D.kind === 'l') a = Math.min(b, D.z0);
    else if (D.kind === 'r') z = Math.max(Math.round(pt.cx / PJ.bw) - 1, D.a0);
    else { const d = clamp(b - D.b0, -D.a0, song.bars - 1 - D.z0); a = D.a0 + d; z = D.z0 + d; }
    if (z >= song.bars) z = song.bars - 1;
    if (arrFree(a, z, s)) { s.a = a; s.z = z; }
  }
  pjDraw();
}
function arrUp(D) {
  if (D.kind === 'new') {
    const a = Math.min(D.b0, D.b1), z = Math.max(D.b0, D.b1);
    if (!D.moved) { pjDraw(); arrPanel(); return; }
    if (!arrFree(a, z)) { toast('ほかの部分と重なっています'); pjDraw(); return; }
    const s = { id: arrIdNew(), n: arrNextName(), a, z, c: arrSecs().length % ARR_COLORS.length };
    edit(() => { if (!song.sections) song.sections = []; song.sections.push(s); song.sections.sort((x, y) => x.a - y.a); }, '曲の部分をつくる');
    PJ.arrSel = s.id;
    toast(`「${s.n}」をつくりました（ダブルクリックで名前を変える）`);
  } else if (D.moved && snapshot() !== D.snap) {
    song.sections.sort((x, y) => x.a - y.a);
    pushUndo(D.snap, '曲の部分を動かす'); updateUndoButtons(); version++; autosaveSoon();
  }
  pjDraw(); arrPanel();
}
function arrDbl(pt) {
  const s = arrHitAt(pt.cx);
  if (!s) return;
  arrRename(s.id);
}
function arrRename(id) {
  const s = arrById(id);
  if (!s) return;
  const nm = prompt('部分の名前（イントロ・Aメロ・サビ など）', s.n);
  if (nm && nm.trim()) edit(() => { arrById(id).n = nm.trim().slice(0, 16); }, '部分の名前');
  pjDraw(); arrPanel();
}
function arrDelete(id) {
  const s = arrById(id);
  if (!s) return;
  edit(() => {
    song.sections = arrSecs().filter((x) => x.id !== id);
    if (song.arr) song.arr = song.arr.filter((x) => x !== id);
    if (!song.sections.length) delete song.sections;
    if (song.arr && !song.arr.length) { delete song.arr; delete song.arrOn; }
  }, `「${s.n}」を消す`);
  PJ.arrSel = null;
  pjDraw(); arrPanel();
}
function arrAfter() { version++; autosaveSoon(); pjDraw(); arrPanel(); if (typeof drawOverview === 'function') drawOverview(); updateMini(); }

/* ---------- 左：並べる順番 ---------- */
function arrPanel() {
  const box = $('#dlgProj .arrbox');
  if (!box) return;
  const chk = $('#dlgProj .arrplay');
  const secs = arrSecs();
  const chain = song.arr || [];
  if (chk) { chk.checked = !!song.arrOn; chk.disabled = !chain.length; chk.onchange = () => { edit(() => { song.arrOn = chk.checked; }, chk.checked ? '部分の順番で再生' : 'ふつうの順番で再生'); arrAfter(); toast(chk.checked ? '並べた順番で再生します' : '楽譜の順番で再生します'); }; }
  if (!secs.length) { box.innerHTML = `<div class="arrhead"><b>曲の部分</b></div><p class="muted small">上の「部分」の段を横にドラッグして、イントロ・Aメロ・サビなどをつくります。つくった部分を好きな順番に並べて再生できます。</p>`; return; }
  let total = 0;
  for (const id of chain) { const s = arrById(id); if (s) total += s.z - s.a + 1; }
  box.innerHTML = `<div class="arrhead"><b>並べる順番</b><small class="muted">${chain.length ? `${chain.length}つ・${total}小節` : ''}</small></div>
    <ol class="arrchain">${chain.map((id, i) => { const s = arrById(id); if (!s) return ''; return `<li style="--sc:${ARR_COLORS[s.c % ARR_COLORS.length]}" data-i="${i}"><i></i><span>${escapeHtml(s.n)}</span><small>${s.z - s.a + 1}</small><button class="mini" data-m="-1" title="前へ" aria-label="前へ" ${i ? '' : 'disabled'}>▲</button><button class="mini" data-m="1" title="うしろへ" aria-label="うしろへ" ${i < chain.length - 1 ? '' : 'disabled'}>▼</button><button class="mini" data-m="x" title="順番から外す" aria-label="外す">✕</button></li>`; }).join('') || '<li class="empty muted small">下のボタンで部分を足します</li>'}</ol>
    <div class="arradd">${secs.map((s) => `<button class="mini" data-add="${s.id}" style="--sc:${ARR_COLORS[s.c % ARR_COLORS.length]}" title="「${escapeHtml(s.n)}」（${s.a + 1}〜${s.z + 1}小節）を順番のさいごに足す">＋${escapeHtml(s.n)}</button>`).join('')}</div>
    <div class="arrbtns">
      <button class="mini" data-act="all" title="楽譜の順番どおりに、ぜんぶの部分を並べる">楽譜の順に並べる</button>
      <button class="mini" data-act="clear" ${chain.length ? '' : 'disabled'}>順番を空にする</button>
      <button class="mini accent" data-act="flat" ${chain.length ? '' : 'disabled'} title="並べた順番のとおりに小節をならべかえた曲にします（「もどす」でもどせます）">この順番で曲を作りなおす</button>
    </div>
    ${PJ.arrSel && arrById(PJ.arrSel) ? `<div class="arrsel"><span>えらんだ部分：<b>${escapeHtml(arrById(PJ.arrSel).n)}</b></span><button class="mini" data-act="ren">名前</button><button class="mini" data-act="col">色</button><button class="mini" data-act="del">消す</button></div>` : ''}`;
  box.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => {
    const first = !(song.arr || []).length;
    edit(() => { song.arr = [...(song.arr || []), b.dataset.add]; if (first) song.arrOn = true; }, '部分を並べる');
    arrAfter();
  }));
  box.querySelectorAll('.arrchain li[data-i]').forEach((li) => {
    const i = +li.dataset.i;
    li.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => {
      const m = b.dataset.m;
      edit(() => {
        const a = song.arr;
        if (m === 'x') a.splice(i, 1);
        else { const j = i + +m; [a[i], a[j]] = [a[j], a[i]]; }
        if (!a.length) { delete song.arr; delete song.arrOn; }
      }, '部分の順番');
      arrAfter();
    }));
    // 並べた所から再生
    li.querySelector('span').onclick = () => { const s = arrById(song.arr[i]); if (!s) return; arrPlayFrom(i); };
  });
  box.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => {
    const a = b.dataset.act;
    if (a === 'all') { edit(() => { song.arr = [...secs].sort((x, y) => x.a - y.a).map((s) => s.id); song.arrOn = true; }, '部分を並べる'); arrAfter(); }
    if (a === 'clear') { edit(() => { delete song.arr; delete song.arrOn; }, '順番を空にする'); arrAfter(); }
    if (a === 'flat') arrFlatten();
    if (a === 'ren') arrRename(PJ.arrSel);
    if (a === 'del') arrDelete(PJ.arrSel);
    if (a === 'col') { edit(() => { const s = arrById(PJ.arrSel); s.c = (s.c + 1) % ARR_COLORS.length; }, '部分の色'); arrAfter(); }
  }));
}
// 並べた順番の i 番目から再生
function arrPlayFrom(i) {
  if (!song.arrOn) { edit(() => { song.arrOn = true; }, '部分の順番で再生'); }
  const was = player.on;
  if (was) stop();
  playOrder();
  const pos = orderCache.pos || [];
  const k = pos.indexOf(i);
  const s = arrById(song.arr[i]);
  ui.startTick = barStart(s.a);
  // 同じ部分を2回以上並べたときも、その場所から
  ui.startPlay = k >= 0 ? playStarts()[k] : null;
  play();
  arrAfter();
}

/* ---------- この順番で曲を作りなおす ---------- */
function arrFlatten() {
  const chain = (song.arr || []).map(arrById).filter(Boolean);
  if (!chain.length) return;
  const total = chain.reduce((n, s) => n + Math.min(s.z, song.bars - 1) - s.a + 1, 0);
  if (total > MAX_BARS) return toast(`長すぎます（${MAX_BARS}小節まで）`);
  if (!confirm(`並べた順番（${chain.map((s) => s.n).join(' → ')}、${total}小節）のとおりに、小節をならべかえた曲にしますか？\n（くり返し記号・D.C. などは外します。「もどす」でもどせます）`)) return;
  edit(() => {
    const order = [], first = [];
    const secStart = [];
    for (const s of chain) { secStart.push([order.length, s]); for (let b = s.a; b <= Math.min(s.z, song.bars - 1); b++) { first.push(b === s.a); order.push(b); } }
    // 小節ごとの中身を、もとの曲から取り出す（部分ごとにまとめて）
    const chunks = chain.map((s) => { const z = Math.min(s.z, song.bars - 1); return { s, z, A0: barStart(s.a), Z0: barStart(z + 1), data: song.tracks.map((tr) => pjExtract(tr, s.a, z)) }; });
    const meters = order.map((b) => meterAt(b)), keys = order.map((b) => keyAt(b)), bpms = order.map((b) => bpmAt(b));
    const old = { ramps: song.ramps || {}, tempoWords: song.tempoWords || {}, tempoHid: song.tempoHid || {}, clef: song.tracks.map((t) => t.clefChg || {}), mrep: song.tracks.map((t) => t.mrep || {}) };
    // オーディオ（録音）のクリップ
    const clips = audioLanes().map((L) => L.clips || []);
    // 小節の記号を作りなおす
    song.bars = order.length;
    song.meter = meters[0];
    song.meters = {}; song.keys = {}; song.tempos = {}; song.ramps = {}; song.tempoWords = {}; song.tempoHid = {};
    const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
    order.forEach((b, k) => {
      if (k > 0 && !same(meters[k], meters[k - 1])) song.meters[k] = meters[k];
      if (k === 0 ? !same(keys[0], keyAt(0)) : !same(keys[k], keys[k - 1])) song.keys[k] = keys[k];
      if (k === 0 ? bpms[0] !== song.bpm : bpms[k] !== bpms[k - 1]) song.tempos[k] = bpms[k];
      if (old.ramps[b]) song.ramps[k] = old.ramps[b];
      if (old.tempoWords[b] && first[k]) song.tempoWords[k] = old.tempoWords[b];
    });
    if (song.keys[0] && same(song.keys[0], keyAt(0))) delete song.keys[0];
    song.repeats = { start: [], end: [], volta: {} };
    song.jumps = {};
    song.barlines = {};
    // 部分の名前を、練習番号にする
    song.rehearsal = {};
    // トラックの中身を空にして、順番に入れる
    song.tracks.forEach((tr, ti) => {
      if (tr.type === 'melody') { tr.notes = []; for (const k of PJ_MARKS) if (tr[k]) tr[k] = []; }
      else if (tr.type === 'drum') tr.grid = {};
      else tr.chords = Array(song.bars).fill(null);
      delete tr.parts;
      tr.clefChg = {}; tr.mrep = {};
    });
    const newSecs = [];
    let at = 0;
    for (const ch of chunks) {
      song.tracks.forEach((tr, ti) => pjPaste(tr, ch.data[ti], at));
      song.tracks.forEach((tr, ti) => { for (let b = ch.s.a; b <= ch.z; b++) { if (old.clef[ti][b] != null) tr.clefChg[at + b - ch.s.a] = old.clef[ti][b]; if (old.mrep[ti][b] != null) tr.mrep[at + b - ch.s.a] = old.mrep[ti][b]; } });
      song.rehearsal[at] = ch.s.n.slice(0, 8);
      ch.at = at;
      newSecs.push({ id: arrIdNew(), n: ch.s.n, a: at, z: at + ch.z - ch.s.a, c: ch.s.c });
      at += ch.z - ch.s.a + 1;
    }
    song.tracks.forEach((tr) => { if (!Object.keys(tr.clefChg).length) delete tr.clefChg; if (!Object.keys(tr.mrep).length) delete tr.mrep; for (const k of PJ_MARKS) if (Array.isArray(tr[k]) && !tr[k].length) delete tr[k]; });
    // 録音：その小節が出てくる所すべてに置く
    audioLanes().forEach((L, li) => {
      const out = [];
      for (const c of clips[li]) order.forEach((b, k) => { if (b === c.b) out.push({ ...c, b: k }); });
      L.clips = out;
    });
    // オートメーションの点も、並べた順に
    for (const ch of [...song.tracks, ...audioLanes()]) {
      if (!ch.auto) continue;
      for (const key in ch.auto) {
        const P = ch.auto[key], pts = [];
        for (const c of chunks) pts.push(...P.filter((p) => p.t >= c.A0 && p.t < c.Z0).map((p) => ({ t: barStart(c.at) + (p.t - c.A0), v: p.v })));
        if (pts.length) ch.auto[key] = pts.sort((x, y) => x.t - y.t); else delete ch.auto[key];
      }
      if (!Object.keys(ch.auto).length) delete ch.auto;
    }
    if (song.score && song.score.breaks) delete song.score.breaks;
    song.sections = newSecs;
    delete song.arr; delete song.arrOn;
  }, '部分の順番で曲を作りなおす');
  ui.startTick = 0;
  PJ.arrSel = null;
  toast('並べた順番で、曲を作りなおしました（部分の名前は練習番号になります）');
  if (typeof ovCacheKey !== 'undefined') ovCacheKey = '';
  pjRender();
  arrAfter();
}
