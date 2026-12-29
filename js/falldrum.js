/* ============================================================
   ドラムをたたく（上から印が落ちてくる練習画面）
   ・聞く：お手本を聞いて見る
   ・待つ：正しいパッドをたたくまで、曲が止まって待つ
   ・いっしょにたたく：曲は止まらない。合っていたら点数（ぴったり・OK）
   ・じゆうにたたく：曲なしで、すきにたたく
   ・画面のパッド（タッチ）・パソコンのキーボード・電子ドラム（MIDI）でたたける
   ============================================================ */
const DF = {
  open: false, ti: -1, mode: 'play', part: 'all', speed: 1, metro: true, loop: false, win: 2.5,
  S: 0, paused: true, last: 0, raf: 0, graph: null, notes: [], groups: [], acc: [], ai: 0, gi: 0, lanes: [], barS: [],
  hits: 0, perfect: 0, miss: 0, wrong: 0, combo: 0, best: 0, startS: 0, endS: 0, done: false, flash: [], lit: [], rip: [],
};
const DF_COL = ['#f6c343', '#ffd98a', '#e5484d', '#3e63dd', '#30a46c', '#12a594', '#f76b15', '#8e4ec6'];
// ならべる順番（左から）：ドラムキットは、たたきやすいようにならべかえる
const DF_ORDER = { drums: ['hihat', 'ohat', 'snare', 'kick', 'tomH', 'tomL', 'crash', 'ride'], edm: ['hihatE', 'ohatE', 'snareE', 'kick808', 'clapE', 'percE', 'tomE', 'crashE'], drums2: ['hihat2', 'ohat2', 'snare2', 'kick2', 'tomH2', 'tomL2', 'crash2', 'ride2'], edm2: ['hihatE2', 'ohatE2', 'snareE2', 'kickE2', 'clapE2', 'percE2', 'tomE2', 'crashE2'], edm3: ['hihatE3', 'ohatE3', 'snareE3', 'kickE3', 'clapE3', 'tomHE3', 'tomLE3', 'crashE3'] };
const DF_SHORT = { hihat: 'ハイハット', ohat: 'オープン', crash: 'クラッシュ', ride: 'ライド', kick: 'バスドラ', snare: 'スネア', tomH: 'ハイタム', tomL: 'ロータム' };
const DF_EASY = /^(kick|snare|kick808|snareE|kick2|snare2|kickE2|snareE2|kickE3|snareE3)$/;
function dfTracks() { return song.tracks.map((t, i) => ({ t, i })).filter((x) => x.t.type === 'drum' && Object.keys(x.t.grid || {}).some((id) => Object.keys(x.t.grid[id] || {}).length)); }
function dfKeysFor(n) { return n <= 2 ? 'fj' : n <= 4 ? 'dfjk' : n <= 6 ? 'sdfjkl' : 'asdfjkl;'; }

/* ---------- 曲を、秒の並びにする ---------- */
function dfBuild() {
  const tr = song.tracks[DF.ti];
  const kit = Sound.KITS.find((k) => k.id === (tr ? tr.kit : 'drums')) || Sound.KITS[0];
  const order = DF_ORDER[kit.id] || kit.list;
  DF.notes = []; DF.groups = []; DF.acc = []; DF.rip = [];
  const mk = (ids) => { const keys = dfKeysFor(ids.length); DF.lanes = ids.map((id, i) => ({ id, name: (Sound.DRUMS[id] || {}).name || id, col: DF_COL[order.indexOf(id) % DF_COL.length], key: keys[i] || '' })); };
  if (DF.mode === 'free' || !tr) { mk(order.slice()); DF.startS = 0; DF.endS = 1e9; DF.barS = []; return; }
  const ps = playStarts();
  DF.barS = ps.map((t) => absSec(t));
  const used = new Set();
  const notes = [], acc = [];
  for (const e of eventList()) {
    const ts = absSec(e.t);
    if (e.kind === 'metro') { acc.push({ ...e, ts }); continue; }
    if (e.tr === tr && e.kind === 'drum') {
      used.add(e.id);
      const mine = DF.mode !== 'listen' && (DF.part === 'all' || DF_EASY.test(e.id));
      notes.push({ ts, id: e.id, v: e.v, mine, hit: null });
      if (!mine) acc.push({ ...e, ts });
      continue;
    }
    acc.push({ ...e, ts });
  }
  notes.sort((a, b) => a.ts - b.ts);
  acc.sort((a, b) => a.ts - b.ts);
  mk(order.filter((id) => used.has(id)));
  for (const n of notes) n.li = DF.lanes.findIndex((l) => l.id === n.id);
  DF.notes = notes; DF.acc = acc;
  const groups = [];
  for (const n of notes) {
    if (!n.mine) continue;
    const g = groups[groups.length - 1];
    if (g && n.ts - g.ts < 0.03) g.notes.push(n); else groups.push({ ts: n.ts, notes: [n] });
  }
  DF.groups = groups;
  const [ls, le] = loopBounds();
  DF.startS = absSec(ls); DF.endS = absSec(le);
}
function dfReset(fromS) {
  DF.hits = 0; DF.perfect = 0; DF.miss = 0; DF.wrong = 0; DF.combo = 0; DF.best = 0; DF.done = false; DF.flash = [];
  for (const n of DF.notes) n.hit = null;
  dfSeek(fromS != null ? fromS : DF.startS - 2 * DF.speed);
}
function dfSeek(S) {
  DF.S = S;
  dfKillAudio();
  DF.ai = DF.acc.findIndex((e) => e.ts >= S - 0.001); if (DF.ai < 0) DF.ai = DF.acc.length;
  DF.gi = DF.groups.findIndex((g) => g.ts >= Math.max(S, DF.startS) - 0.001); if (DF.gi < 0) DF.gi = DF.groups.length;
  for (const n of DF.notes) if (n.ts >= S - 0.001) n.hit = null;
  if (!DF.paused) dfNewGraph();
}

/* ---------- 音 ---------- */
function dfNewGraph() { const ctx = ensureAudio(); if (!DF.graph) DF.graph = buildGraph(ctx, ctx._comp, true); }
function dfKillAudio() {
  const g = DF.graph;
  DF.graph = null;
  if (!g || !actx) return;
  const now = actx.currentTime;
  for (const n of [g.session, g.send, g.metro]) if (n) n.gain.setTargetAtTime(0, now, 0.02);
  setTimeout(() => { try { g.session.disconnect(); g.send.disconnect(); if (g.metro) g.metro.disconnect(); } catch (e) { /* もう外れている */ } graphOscStop(g); }, 300);
}
function dfSchedule() {
  const g = DF.graph;
  if (!g || DF.paused) return;
  const ctx = actx, now = ctx.currentTime;
  const wait = DF.mode === 'wait' && DF.gi < DF.groups.length ? DF.groups[DF.gi].ts - 0.0005 : Infinity;
  const lim = Math.min(DF.S + 0.25 * DF.speed, wait, DF.endS);
  while (DF.ai < DF.acc.length && DF.acc[DF.ai].ts < lim) {
    const e = DF.acc[DF.ai++];
    if (e.ts < DF.S - 0.05) continue;
    if (e.kind === 'metro' && !DF.metro) continue;
    const when = now + Math.max(0, (e.ts - DF.S) / DF.speed) + 0.02;
    if (e.kind === 'metro') { Sound.click(ctx, g.metro, when, e.acc, song.metro.kind); continue; }
    scheduleEvent(ctx, g, DF.speed !== 1 && e.kind === 'note' ? { ...e, lf: (e.lf || 0.96) / DF.speed } : e, when, false);
  }
}
function dfSound(id, vel) {
  const tr = song.tracks[DF.ti];
  const ctx = ensureAudio();
  Sound.playDrum(ctx, previewOut, id, ctx.currentTime, vel || 0.9, !tr || tr.real !== false);
}

/* ---------- たたく ---------- */
function dfFlash(li, txt, col) { DF.flash.push({ li, txt, col, at: performance.now() }); if (DF.flash.length > 24) DF.flash.shift(); }
function dfGood(n, d) {
  n.hit = true;
  DF.hits++; DF.combo++; DF.best = Math.max(DF.best, DF.combo);
  const perfect = d < 0.06 * DF.speed;
  if (perfect) DF.perfect++;
  dfFlash(n.li, perfect ? 'ぴったり！' : 'OK', perfect ? '#ffd43b' : '#8ce99a');
}
function dfPress(li, vel) {
  const L = DF.lanes[li];
  if (!L) return false;
  dfSound(L.id, vel);
  DF.lit[li] = performance.now();
  if (DF.mode === 'free') { DF.rip.push({ li, at: performance.now() }); if (DF.rip.length > 60) DF.rip.shift(); return true; }
  if (DF.paused || DF.mode === 'listen') return true;
  if (DF.mode === 'wait') {
    const g = DF.groups[DF.gi];
    if (!g) return true;
    const n = g.notes.find((x) => x.li === li && x.hit === null);
    if (n && g.ts - DF.S < 0.35 * DF.speed) {
      dfGood(n, 0);
      if (g.notes.every((x) => x.hit)) DF.gi++;
    } else { DF.wrong++; DF.combo = 0; dfFlash(li, '×', '#ff8787'); }
    return true;
  }
  // いっしょにたたく：その楽器の、いちばん近い印
  const tol = 0.16 * DF.speed;
  let best = null, bd = tol;
  for (const n of DF.notes) {
    if (n.ts > DF.S + tol) break;
    if (!n.mine || n.li !== li || n.hit !== null) continue;
    const d = Math.abs(n.ts - DF.S);
    if (d <= bd) { best = n; bd = d; }
  }
  if (best) dfGood(best, bd); else { DF.wrong++; dfFlash(li, '', '#ff8787'); }
  return true;
}
// 電子ドラム・MIDI鍵盤：ドラムの音番号（GM）でたたく
const dfMidiPrev = typeof fallMidi === 'function' ? fallMidi : null;
// eslint-disable-next-line no-global-assign
fallMidi = function (note, on) {
  if (!DF.open) return dfMidiPrev ? dfMidiPrev(note, on) : false;
  if (on) {
    let li = DF.lanes.findIndex((l) => (Sound.DRUMS[l.id] || {}).gm === note);
    if (li < 0) { const alt = { 35: 'kick', 36: 'kick', 38: 'snare', 40: 'snare', 37: 'snare', 42: 'hihat', 44: 'hihat', 46: 'ohat', 49: 'crash', 57: 'crash', 51: 'ride', 59: 'ride', 48: 'tomH', 50: 'tomH', 47: 'tomH', 45: 'tomL', 43: 'tomL', 41: 'tomL' }[note]; li = DF.lanes.findIndex((l) => l.id === alt); }
    if (li >= 0) dfPress(li);
  }
  return true;
};

function dfPlay(on) {
  if (DF.mode === 'free') { DF.paused = true; dfUI(); return; }
  if (on && DF.done) dfReset();
  DF.paused = !on;
  if (on) { if (player.on) stop(); $('#dlgDrumFall .fnres').hidden = true; dfNewGraph(); DF.last = performance.now(); } else dfKillAudio();
  dfUI();
}
function dfFrame(now) {
  if (!DF.open) return;
  const dt = Math.min(0.1, (now - DF.last) / 1000);
  DF.last = now;
  if (!DF.paused) {
    let S = DF.S + dt * DF.speed;
    if (DF.mode === 'wait' && DF.gi < DF.groups.length && DF.groups[DF.gi].ts < DF.endS - 0.001) S = Math.min(S, DF.groups[DF.gi].ts);
    DF.S = S;
    if (DF.mode === 'play') {
      const tol = 0.16 * DF.speed;
      for (const n of DF.notes) { if (n.ts > DF.S - tol) break; if (n.mine && n.hit === null && n.ts >= DF.startS - 0.001 && n.ts < DF.endS - 0.001) { n.hit = false; DF.miss++; DF.combo = 0; dfFlash(n.li, 'ミス', '#ff8787'); } }
    }
    if (DF.S >= DF.endS + 0.5) {
      if (DF.loop) dfReset(DF.startS - 1 * DF.speed);
      else { DF.done = true; DF.paused = true; dfKillAudio(); dfResult(); dfUI(); }
    }
    dfSchedule();
  }
  dfDraw();
  const sc = $('#dlgDrumFall .fnscore');
  if (sc) sc.textContent = DF.mode === 'free' || DF.mode === 'listen' ? '' : `できた ${DF.hits}　れんぞく ${DF.combo}`;
  DF.raf = requestAnimationFrame(dfFrame);
}

/* ---------- 描く ---------- */
function dfGeo(W, H) {
  const n = Math.max(1, DF.lanes.length);
  const padH = clamp(Math.round(H * 0.24), 70, 150);
  const lw = Math.min(150, (W - 16) / n);
  const x0 = (W - lw * n) / 2;
  return { n, padH, lw, x0, hitY: H - padH - 6 };
}
function dfRR(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function dfDraw() {
  const cv = $('#dlgDrumFall .fncv');
  if (!cv) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = cv.clientWidth, H = cv.clientHeight;
  if (!W || !H) return;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const G = dfGeo(W, H);
  DF.geo = G;
  g.fillStyle = '#14161b'; g.fillRect(0, 0, W, H);
  const now = performance.now();
  const span = DF.win * DF.speed; // 画面の上から下までの、曲の秒数
  const yOf = (ts) => G.hitY - ((ts - DF.S) / span) * G.hitY;
  // レーン
  for (let i = 0; i < G.n; i++) {
    const x = G.x0 + i * G.lw;
    g.fillStyle = i % 2 ? '#1b1e25' : '#181b21'; g.fillRect(x, 0, G.lw, G.hitY);
    g.strokeStyle = '#2a2e38'; g.lineWidth = 1; g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, G.hitY); g.stroke();
  }
  // 小節の線・拍の線
  if (DF.mode !== 'free') {
    for (let k = 0; k < DF.barS.length; k++) {
      const a = DF.barS[k], z = DF.barS[k + 1];
      if (a > DF.S + span) break;
      if (z != null && z < DF.S - 0.2) continue;
      const y = yOf(a);
      if (y >= 0 && y <= G.hitY) { g.strokeStyle = '#4a5162'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(G.x0, y); g.lineTo(G.x0 + G.lw * G.n, y); g.stroke(); g.fillStyle = '#7d8598'; g.font = '11px "Doremi UI", sans-serif'; g.textAlign = 'left'; g.fillText(String(k + 1), G.x0 + 4, y - 3); }
      if (z != null) for (let q = 1; q < 4; q++) { const yb = yOf(a + ((z - a) * q) / 4); if (yb >= 0 && yb <= G.hitY) { g.strokeStyle = '#262a33'; g.lineWidth = 1; g.beginPath(); g.moveTo(G.x0, yb); g.lineTo(G.x0 + G.lw * G.n, yb); g.stroke(); } }
    }
  }
  // たたく所の線
  g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(G.x0, G.hitY - 9, G.lw * G.n, 18);
  g.strokeStyle = '#e9ecf5'; g.lineWidth = 2; g.beginPath(); g.moveTo(G.x0, G.hitY); g.lineTo(G.x0 + G.lw * G.n, G.hitY); g.stroke();
  // 落ちてくる印
  const nh = clamp(G.lw * 0.22, 12, 22);
  for (const n of DF.notes) {
    if (n.ts > DF.S + span) break;
    if (n.ts < DF.S - 0.4 * DF.speed || n.li < 0) continue;
    if (n.hit === true) continue;
    const y = yOf(n.ts);
    const L = DF.lanes[n.li];
    const strong = n.v >= 1;
    const w = G.lw * (strong ? 0.78 : 0.62), x = G.x0 + n.li * G.lw + (G.lw - w) / 2;
    g.globalAlpha = n.mine ? (n.hit === false ? 0.25 : 1) : 0.35;
    g.fillStyle = L.col;
    dfRR(g, x, y - nh / 2, w, nh, nh / 2); g.fill();
    if (strong && n.mine) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
    g.globalAlpha = 1;
  }
  // じゆうにたたく：たたいた印が上へのぼる
  for (const r of DF.rip) {
    const age = (now - r.at) / 1000;
    if (age > 1.6) continue;
    const y = G.hitY - age * G.hitY * 0.7;
    g.globalAlpha = Math.max(0, 1 - age / 1.6);
    g.fillStyle = DF.lanes[r.li].col;
    dfRR(g, G.x0 + r.li * G.lw + G.lw * 0.19, y - nh / 2, G.lw * 0.62, nh, nh / 2); g.fill();
    g.globalAlpha = 1;
  }
  // パッド
  const py = G.hitY + 10, ph = H - py - 8;
  for (let i = 0; i < G.n; i++) {
    const L = DF.lanes[i];
    const x = G.x0 + i * G.lw + 4, w = G.lw - 8;
    const lit = DF.lit[i] ? Math.max(0, 1 - (now - DF.lit[i]) / 180) : 0;
    g.fillStyle = '#252933'; dfRR(g, x, py, w, ph, 12); g.fill();
    g.globalAlpha = 0.35 + lit * 0.65; g.fillStyle = L.col; dfRR(g, x, py, w, ph, 12); g.fill(); g.globalAlpha = 1;
    g.strokeStyle = L.col; g.lineWidth = 2; dfRR(g, x, py, w, ph, 12); g.stroke();
    g.fillStyle = '#fff'; g.textAlign = 'center';
    // 名前がパッドに入るように、字を小さくする（それでも入らなければ短くする）
    let nm = DF_SHORT[L.id] || L.name, fs = clamp(Math.round(G.lw * 0.15), 10, 15);
    g.font = `bold ${fs}px "Doremi UI", sans-serif`;
    while (fs > 9 && g.measureText(nm).width > w - 6) { fs--; g.font = `bold ${fs}px "Doremi UI", sans-serif`; }
    while (nm.length > 2 && g.measureText(nm).width > w - 6) nm = nm.slice(0, -2) + '…';
    g.fillText(nm, x + w / 2, py + ph / 2 + 2);
    if (L.key && !DF.touch) { g.font = '11px "Doremi UI", sans-serif'; g.fillStyle = 'rgba(255,255,255,.75)'; g.fillText(L.key.toUpperCase(), x + w / 2, py + ph - 8); }
  }
  // 「ぴったり！」などの文字
  DF.flash = DF.flash.filter((f) => now - f.at < 600);
  for (const f of DF.flash) {
    const a = 1 - (now - f.at) / 600;
    const cx = G.x0 + f.li * G.lw + G.lw / 2;
    g.globalAlpha = a * 0.5; g.fillStyle = f.col; g.beginPath(); g.arc(cx, G.hitY, 10 + (1 - a) * G.lw * 0.5, 0, Math.PI * 2); g.fill();
    g.globalAlpha = a; g.font = 'bold 14px "Doremi UI", sans-serif'; g.textAlign = 'center'; g.fillText(f.txt, cx, G.hitY - 18 - (1 - a) * 18);
    g.globalAlpha = 1;
  }
  // はじまる前のカウント
  if (!DF.paused && DF.mode !== 'free' && DF.S < DF.startS) {
    g.fillStyle = 'rgba(255,255,255,.85)'; g.font = 'bold 44px "Doremi UI", sans-serif'; g.textAlign = 'center';
    g.fillText(String(Math.max(1, Math.ceil((DF.startS - DF.S) / DF.speed))), W / 2, G.hitY * 0.4);
  }
  if (DF.paused && !DF.done && DF.mode !== 'free') { g.fillStyle = 'rgba(255,255,255,.7)'; g.font = '15px "Doremi UI", sans-serif'; g.textAlign = 'center'; g.fillText('▶ をおすと始まります（スペースキーでも）', W / 2, G.hitY * 0.4); }
  if (DF.mode === 'free') { g.fillStyle = 'rgba(255,255,255,.5)'; g.font = '14px "Doremi UI", sans-serif'; g.textAlign = 'center'; g.fillText('下のパッドをたたいてみよう', W / 2, G.hitY * 0.3); }
  // 進みぐあい
  const pr = $('#dlgDrumFall .fnprog i');
  if (pr) pr.style.width = DF.mode === 'free' ? '0' : `${clamp(((DF.S - DF.startS) / Math.max(0.1, DF.endS - DF.startS)) * 100, 0, 100)}%`;
}
function dfResult() {
  const box = $('#dlgDrumFall .fnres');
  const total = DF.notes.filter((n) => n.mine && n.ts >= DF.startS - 0.001 && n.ts < DF.endS - 0.001).length;
  const acc = DF.mode === 'wait' ? DF.hits / Math.max(1, DF.hits + DF.wrong) : DF.hits / Math.max(1, total + DF.wrong * 0.25);
  const stars = acc >= 0.95 ? 3 : acc >= 0.8 ? 2 : acc >= 0.5 ? 1 : 0;
  box.innerHTML = DF.mode === 'listen' ? `<h4>おしまい</h4><p>こんどは「待つ」か「いっしょにたたく」でやってみよう！</p><div class="btnrow"><button class="tbtn fnagain">もう一度</button></div>`
    : `<h4>${['もう一回やってみよう', 'できたね！', 'じょうず！', 'すばらしい！'][stars]}</h4><div class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
      <p>たたけた数 <b>${DF.hits}</b> / ${total}${DF.mode === 'play' ? `　ぴったり <b>${DF.perfect}</b>　ミス <b>${DF.miss}</b>` : ''}　よぶんにたたいた数 <b>${DF.wrong}</b>　いちばん長いれんぞく <b>${DF.best}</b></p>
      <p class="muted small">${stars < 3 ? (DF.part === 'all' && DF.lanes.length > 2 ? '「バスドラとスネアだけ」にするか、速さを下げるとたたきやすくなります' : '速さを下げるとたたきやすくなります') : '速さを上げてチャレンジしてみよう'}</p>
      <div class="btnrow"><button class="tbtn fnagain">もう一度</button></div>`;
  box.hidden = false;
  box.querySelector('.fnagain').onclick = () => { box.hidden = true; dfReset(); dfPlay(true); };
}

/* ---------- 画面 ---------- */
function dfDialog() {
  let d = $('#dlgDrumFall');
  if (d) return d;
  d = document.createElement('dialog');
  d.id = 'dlgDrumFall';
  d.className = 'mixcon fncon';
  d.innerHTML = `<div class="mxhead fnhead">
      <h3 class="fnttl">ドラムをたたく</h3>
      <button class="tbtn fnplay" type="button" title="始める・止める（スペース）"></button>
      <button class="mini fnrew" type="button" title="はじめから">⏮</button>
      <span class="seg fnmode" role="group" aria-label="たたき方">
        <button class="mini" data-m="listen" type="button" title="お手本を聞いて見る">聞く</button>
        <button class="mini" data-m="wait" type="button" title="正しいパッドをたたくまで、曲が止まって待ちます">待つ</button>
        <button class="mini" data-m="play" type="button" title="曲は止まりません。合わせてたたいて点数をとります">いっしょにたたく</button>
        <button class="mini" data-m="free" type="button" title="曲なしで、すきにたたきます">じゆうにたたく</button>
      </span>
      <select class="fntr" aria-label="たたくトラック"></select>
      <select class="fntr dfpart" aria-label="たたく楽器" title="むずかしいときは、バスドラとスネアだけにできます（ほかは自動で鳴ります）">
        <option value="all">ぜんぶたたく</option><option value="easy">バスドラとスネアだけ</option>
      </select>
      <label class="fnsp" title="速さ">速さ <input type="range" class="fnspeed" min="0.25" max="1.5" step="0.05" aria-label="速さ"><output></output></label>
      <label class="chk small"><input type="checkbox" class="fnmet"> メトロノーム</label>
      <label class="chk small"><input type="checkbox" class="fnloop"> くり返す</label>
      <span class="fnscore"></span>
      <span class="sp"></span>
      <button class="close dlgx" type="button" title="閉じる" aria-label="閉じる">✕</button></div>
    <div class="fnprog"><i></i></div>
    <div class="fnstage"><canvas class="fncv" aria-label="上から落ちてくる印と、ドラムのパッド"></canvas><div class="fnres" hidden></div></div>`;
  document.body.appendChild(d);
  const q = (s) => d.querySelector(s);
  q('.dlgx').onclick = () => d.close();
  d.addEventListener('close', dfClose);
  d.addEventListener('cancel', (e) => { if (!DF.paused) { e.preventDefault(); dfPlay(false); } });
  q('.fnplay').onclick = () => dfPlay(DF.paused);
  q('.fnrew').onclick = () => { q('.fnres').hidden = true; dfReset(); dfUI(); };
  d.querySelectorAll('.fnmode [data-m]').forEach((b) => (b.onclick = () => dfSet({ mode: b.dataset.m })));
  q('.fntr').onchange = (e) => dfSet({ ti: +e.target.value });
  q('.dfpart').onchange = (e) => dfSet({ part: e.target.value });
  q('.fnspeed').oninput = (e) => { DF.speed = +e.target.value; dfSave(); dfUI(); };
  q('.fnmet').onchange = (e) => { DF.metro = e.target.checked; dfSave(); };
  q('.fnloop').onchange = (e) => { DF.loop = e.target.checked; dfSave(); };
  const cv = q('.fncv');
  cv.addEventListener('pointerdown', (e) => {
    const G = DF.geo;
    if (!G) return;
    if (e.pointerType === 'touch') DF.touch = true;
    const r = cv.getBoundingClientRect();
    const li = Math.floor((e.clientX - r.left - G.x0) / G.lw);
    if (li >= 0 && li < G.n) { e.preventDefault(); dfPress(li); }
  });
  d.addEventListener('keydown', (e) => {
    if (e.target.matches && e.target.matches('select, input[type=range]') && e.key !== ' ') return;
    if (e.key === ' ') { e.preventDefault(); dfPlay(DF.paused); return; }
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const li = DF.lanes.findIndex((l) => l.key && l.key === e.key.toLowerCase());
    if (li >= 0) { e.preventDefault(); dfPress(li); }
  });
  return d;
}
function dfSave() { try { lsSet('otsumiki-falldrum', JSON.stringify({ speed: DF.speed, metro: DF.metro, mode: DF.mode, part: DF.part, loop: DF.loop })); } catch (e) { /* 保存できなくても使える */ } }
function dfLoad() { try { const o = JSON.parse(lsGet('otsumiki-falldrum') || '{}'); if (o.speed >= 0.25 && o.speed <= 1.5) DF.speed = o.speed; if (typeof o.metro === 'boolean') DF.metro = o.metro; if (typeof o.loop === 'boolean') DF.loop = o.loop; if (/^(listen|wait|play|free)$/.test(o.mode)) DF.mode = o.mode; if (/^(all|easy)$/.test(o.part)) DF.part = o.part; } catch (e) { /* はじめて */ } }
function dfSet(o) {
  const was = DF.paused;
  if (!was) dfPlay(false);
  Object.assign(DF, o);
  $('#dlgDrumFall .fnres').hidden = true;
  dfBuild(); dfReset(); dfSave(); dfUI();
}
function dfUI() {
  const d = $('#dlgDrumFall');
  if (!d) return;
  const q = (s) => d.querySelector(s);
  const free = DF.mode === 'free';
  q('.fnplay').textContent = DF.paused ? '▶ はじめる' : '⏸ とめる';
  q('.fnplay').disabled = free;
  q('.fnrew').disabled = free;
  d.querySelectorAll('.fnmode [data-m]').forEach((b) => b.classList.toggle('on', b.dataset.m === DF.mode));
  const list = dfTracks();
  q('.fntr').innerHTML = list.map((x) => `<option value="${x.i}" ${x.i === DF.ti ? 'selected' : ''}>${escapeHtml(x.t.name)}</option>`).join('');
  q('.fntr').hidden = list.length < 2;
  const tr = song.tracks[DF.ti];
  const hasEasy = tr && Object.keys(tr.grid || {}).some((id) => DF_EASY.test(id) && Object.keys(tr.grid[id]).length);
  q('.dfpart').hidden = free || DF.mode === 'listen' || !hasEasy;
  q('.dfpart').value = DF.part;
  q('.fnspeed').value = DF.speed; q('.fnsp output').textContent = `${Math.round(DF.speed * 100)}%`;
  q('.fnsp').hidden = free;
  q('.fnmet').checked = DF.metro; q('.fnloop').checked = DF.loop;
}
function openDrumFall() {
  const list = dfTracks();
  dfLoad();
  const curTr = track();
  const pick = list.find((x) => x.t === curTr) || list[0];
  DF.ti = pick ? pick.i : -1;
  if (!pick) { DF.mode = 'free'; toast('リズム（ドラム）のトラックにまだ音がないので、「じゆうにたたく」で開きます。おまかせドラマーで作ると、練習できます', 5000); }
  if (player.on) stop();
  const d = dfDialog();
  if (!d.open) d.showModal();
  DF.open = true; DF.paused = true; DF.touch = false;
  const ctx = ensureAudio();
  if (Sound.Samples && Sound.Samples.loadDrums) Sound.Samples.loadDrums(ctx);
  d.querySelectorAll('.fnmode [data-m]').forEach((b) => { if (b.dataset.m !== 'free') b.disabled = !pick; });
  dfBuild(); dfReset(); dfUI();
  DF.last = performance.now();
  cancelAnimationFrame(DF.raf);
  DF.raf = requestAnimationFrame(dfFrame);
}
function dfClose() {
  DF.open = false; DF.paused = true;
  cancelAnimationFrame(DF.raf);
  dfKillAudio();
}
if (typeof GB_CMDS !== 'undefined') GB_CMDS.push(['ドラムをたたく（落ちてくる印に合わせてたたく練習）', 'drum practice pad falling ドラム 練習 たたく パッド 太鼓 リズム 落ちてくる', () => openDrumFall()]);
for (const id of ['btnFallDr', 'btnFallDrMenu']) { const b = document.getElementById(id); if (b) b.onclick = () => { if (typeof closePops === 'function') closePops(); openDrumFall(); }; }
