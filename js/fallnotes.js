/* ============================================================
   ピアノで弾く（Synthesia・See Music のような、上から音が落ちてくる画面）
   ・聞く：お手本を鳴らして見る
   ・待つ：正しい鍵盤をおすまで、曲が止まって待つ
   ・いっしょに弾く：曲は止まらない。合っていたら点数
   ・弾く手（右手・左手・両手）、速さ、ドレミ、メトロノーム、くり返し
   ・MIDI鍵盤・パソコンのキーボード（A W S E D…）・画面の鍵盤（タッチ）で弾ける
   ============================================================ */
const FN = {
  open: false, mode: 'wait', ti: -1, hand: 'both', speed: 1, doremi: true, metro: false, loop: false,
  S: 0, paused: true, last: 0, raf: 0, graph: null, notes: [], groups: [], acc: [], ai: 0, gi: 0,
  down: new Map(), flash: [], hits: 0, miss: 0, wrong: 0, combo: 0, best: 0, kb: 60, startS: 0, endS: 0, done: false,
  win: 3, // 上から下まで何秒ぶん見せるか
};
const FN_DOREMI = ['ド', 'ド♯', 'レ', 'レ♯', 'ミ', 'ファ', 'ファ♯', 'ソ', 'ソ♯', 'ラ', 'ラ♯', 'シ'];
const FN_KEYS = 'awsedftgyhujkolp;';
const FN_COL = { r: '#43c463', l: '#4c8fe8', x: '#e8a33c' };
const fnBlack = (m) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);

function fnTracks() { return song.tracks.map((t, i) => ({ t, i })).filter((x) => x.t.type === 'melody' && x.t.notes.length); }
// 大譜表（ピアノ）なら段で右手・左手。そうでなければ、ド（C4）より上を右手
function fnHandOf(tr, n, hasSt) { return hasSt ? (n.st === 1 ? 'l' : 'r') : n.p >= 60 ? 'r' : 'l'; }

/* ---------- 曲を、秒の並びにする ---------- */
function fnBuild() {
  const tr = song.tracks[FN.ti];
  const order = playOrder(), ps = playStarts();
  const hasSt = tr.notes.some((n) => n.st === 1);
  const bySrc = Array.from({ length: song.bars }, () => []);
  for (const n of tr.notes) { const b = barOf(n.s); if (b >= 0 && b < song.bars) bySrc[b].push(n); }
  const notes = [];
  order.forEach((b, k) => {
    for (const n of bySrc[b]) {
      const t = ps[k] + (n.s - barStart(b));
      const hand = fnHandOf(tr, n, hasSt);
      const mine = FN.mode !== 'listen' && (FN.hand === 'both' || FN.hand === hand);
      notes.push({ t, l: n.l, p: n.p, hand, mine, ts: absSec(t), te: absSec(t + n.l), v: clamp(0.75 * (n.vel || 1), 0.1, 1.2), hit: null });
    }
  });
  notes.sort((a, b) => a.ts - b.ts || a.p - b.p);
  FN.notes = notes;
  FN.hasSt = hasSt;
  // 待つときの、いっしょにおす音のまとまり
  const groups = [];
  for (const n of notes) {
    if (!n.mine) continue;
    const g = groups[groups.length - 1];
    if (g && n.ts - g.ts < 0.03) { g.ps.add(n.p); g.notes.push(n); } else groups.push({ ts: n.ts, ps: new Set([n.p]), notes: [n], got: new Set() });
  }
  FN.groups = groups;
  // 鳴らす音：ほかのトラック（いつもの再生と同じ）＋このトラックの、弾かない音
  const acc = [];
  for (const e of eventList()) {
    if (e.kind === 'metro') { acc.push({ ...e, ts: absSec(e.t) }); continue; }
    if (e.tr === tr) {
      if (!e.alt || !e.alt.length) continue;
      const [a0, ...rest] = e.alt;
      acc.push({ ...e, tr: a0.tr, alt: rest.length ? rest : null, ts: absSec(e.t) });
      continue;
    }
    acc.push({ ...e, ts: absSec(e.t) });
  }
  for (const n of notes) if (!n.mine) acc.push({ tr, kind: 'note', t: n.t, p: n.p, l: n.l, v: n.v, ts: n.ts, own: true });
  acc.sort((a, b) => a.ts - b.ts);
  FN.acc = acc;
  // 鍵盤のはんい（このトラックの音が入るように、ドからシまで。2オクターブ以上）
  let lo = 127, hi = 0;
  for (const n of notes) { lo = Math.min(lo, n.p); hi = Math.max(hi, n.p); }
  if (lo > hi) { lo = 60; hi = 71; }
  lo = Math.floor(lo / 12) * 12; hi = Math.ceil((hi + 1) / 12) * 12 - 1;
  while (hi - lo < 23) { if (lo > 36) lo -= 12; else hi += 12; }
  FN.lo = lo; FN.hi = hi;
  // パソコンのキーボードの「A」＝弾く音のいちばん下のド
  const mineP = notes.filter((n) => n.mine).map((n) => n.p);
  FN.kb = mineP.length ? Math.floor(Math.min(...mineP) / 12) * 12 : 60;
  // はじめとおわり（くり返しの範囲があれば、そこ）
  const [ls, le] = loopBounds();
  FN.startS = absSec(ls);
  FN.endS = absSec(le);
  FN.loop = !!(ui.loopOn && ui.loopRange) || FN.loop;
}
function fnReset(fromS) {
  FN.hits = 0; FN.miss = 0; FN.wrong = 0; FN.combo = 0; FN.best = 0; FN.done = false;
  for (const n of FN.notes) n.hit = null;
  for (const g of FN.groups) g.got.clear();
  fnSeek(fromS != null ? fromS : FN.startS - 2 * FN.speed);
}
function fnSeek(S) {
  FN.S = S;
  fnKillAudio();
  FN.ai = FN.acc.findIndex((e) => e.ts >= S - 0.001); if (FN.ai < 0) FN.ai = FN.acc.length;
  FN.gi = FN.groups.findIndex((g) => g.ts >= S - 0.001); if (FN.gi < 0) FN.gi = FN.groups.length;
  for (const g of FN.groups) if (g.ts >= S - 0.001) g.got.clear();
  for (const n of FN.notes) if (n.ts >= S - 0.001) n.hit = null;
  if (!FN.paused) fnNewGraph();
}

/* ---------- 音 ---------- */
function fnNewGraph() {
  const ctx = ensureAudio();
  if (!FN.graph) FN.graph = buildGraph(ctx, ctx._comp, true);
}
function fnKillAudio() {
  const g = FN.graph;
  FN.graph = null;
  if (!g || !actx) return;
  const now = actx.currentTime;
  for (const n of [g.session, g.send, g.metro]) n.gain.setTargetAtTime(0, now, 0.02);
  setTimeout(() => { try { g.session.disconnect(); g.send.disconnect(); g.metro.disconnect(); } catch (e) { /* もう外れている */ } graphOscStop(g); }, 300);
}
// 少し先までの音を予約する（待つときは、待っている所より先は予約しない）
function fnSchedule() {
  const g = FN.graph;
  if (!g || FN.paused) return;
  const ctx = actx;
  const now = ctx.currentTime;
  const horizon = FN.S + 0.25 * FN.speed;
  const wait = FN.mode === 'wait' && FN.gi < FN.groups.length ? FN.groups[FN.gi].ts - 0.0005 : Infinity;
  const lim = Math.min(horizon, wait, FN.endS);
  while (FN.ai < FN.acc.length && FN.acc[FN.ai].ts < lim) {
    const e = FN.acc[FN.ai++];
    if (e.ts < FN.S - 0.05) continue;
    if (e.kind === 'metro' && !FN.metro) continue;
    const when = now + Math.max(0, (e.ts - FN.S) / FN.speed) + 0.02;
    if (e.kind === 'metro') { Sound.click(ctx, g.metro, when, e.acc, song.metro.kind); continue; }
    scheduleEvent(ctx, g, FN.speed !== 1 && e.kind === 'note' ? { ...e, lf: (e.lf || 0.96) / FN.speed } : e, when, false);
  }
}
// じぶんでおした音
function fnSound(p) {
  const tr = song.tracks[FN.ti];
  const ctx = ensureAudio();
  Sound.playNote(ctx, previewOut, tr.inst, p, ctx.currentTime, 0.9, 0.85, tr.real !== false);
}

/* ---------- 弾く ---------- */
function fnPress(p) {
  if (!FN.open) return false;
  FN.down.set(p, performance.now());
  fnSound(p);
  if (FN.mode === 'listen') return true;
  if (FN.paused && !FN.done) fnPlay(true);
  if (FN.mode === 'wait') {
    const g = FN.groups[FN.gi];
    if (g && g.ts - FN.S < 1.2 * FN.speed && g.ps.has(p)) {
      g.got.add(p);
      if (g.got.size >= g.ps.size) {
        for (const n of g.notes) n.hit = true;
        FN.hits += g.notes.length; FN.combo++; FN.best = Math.max(FN.best, FN.combo);
        fnFlash(p, g.ts - FN.S > 0.15 * FN.speed ? 'はやい！' : 'いいね！', FN_COL[g.notes[0].hand]);
        FN.gi++;
        // 待っていた所から、また進む
        if (FN.S >= g.ts - 0.01) FN.S = g.ts;
      }
    } else { FN.wrong++; FN.combo = 0; fnFlash(p, null, '#e5484d'); }
    return true;
  }
  // いっしょに弾く：近くにある、まだ弾いていない同じ音
  const tol = 0.2 * FN.speed;
  let best = null;
  for (const n of FN.notes) { if (n.ts > FN.S + tol) break; if (n.mine && n.p === p && n.hit === null && Math.abs(n.ts - FN.S) <= tol && (!best || Math.abs(n.ts - FN.S) < Math.abs(best.ts - FN.S))) best = n; }
  if (best) {
    best.hit = true; FN.hits++; FN.combo++; FN.best = Math.max(FN.best, FN.combo);
    const d = Math.abs(best.ts - FN.S) / FN.speed;
    fnFlash(p, d < 0.07 ? 'ぴったり！' : 'いいね', FN_COL[best.hand]);
  } else { FN.wrong++; FN.combo = 0; fnFlash(p, null, '#e5484d'); }
  return true;
}
function fnRelease(p) { if (!FN.open) return false; FN.down.delete(p); return true; }
function fnFlash(p, txt, col) { FN.flash.push({ p, txt, col, at: performance.now() }); if (FN.flash.length > 20) FN.flash.shift(); }
// MIDI鍵盤から（app.js の connectMidi から呼ばれる）
function fallMidi(note, on) { if (!FN.open) return false; return on ? fnPress(note) : fnRelease(note); }

/* ---------- 時間をすすめる ---------- */
function fnPlay(on) {
  if (on && FN.done) fnReset();
  FN.paused = !on;
  if (on) { if (player.on) stop(); fnNewGraph(); FN.last = performance.now(); } else fnKillAudio();
  fnUI();
}
function fnFrame(now) {
  if (!FN.open) return;
  const dt = Math.min(0.1, (now - FN.last) / 1000);
  FN.last = now;
  if (!FN.paused) {
    let S = FN.S + dt * FN.speed;
    if (FN.mode === 'wait' && FN.gi < FN.groups.length) S = Math.min(S, FN.groups[FN.gi].ts);
    FN.S = S;
    // いっしょに弾く：通りすぎた音は「ミス」
    if (FN.mode === 'play') {
      const tol = 0.2 * FN.speed;
      for (const n of FN.notes) { if (n.ts > FN.S - tol) break; if (n.mine && n.hit === null) { n.hit = false; FN.miss++; FN.combo = 0; } }
    }
    if (FN.S >= FN.endS + 0.5) {
      if (FN.loop) { fnReset(FN.startS - 1 * FN.speed); }
      else { FN.done = true; FN.paused = true; fnKillAudio(); fnResult(); }
    }
    fnSchedule();
  }
  fnDraw();
  fnScore();
  FN.raf = requestAnimationFrame(fnFrame);
}

/* ---------- 描く ---------- */
function fnKeyGeo(W) {
  const whites = [];
  for (let m = FN.lo; m <= FN.hi; m++) if (!fnBlack(m)) whites.push(m);
  const ww = W / whites.length, bw = ww * 0.62;
  const X = {};
  whites.forEach((m, i) => (X[m] = { x: i * ww, w: ww, black: false }));
  for (let m = FN.lo; m <= FN.hi; m++) if (fnBlack(m)) X[m] = { x: X[m - 1].x + ww - bw / 2, w: bw, black: true };
  return { X, ww, bw };
}
function fnDraw() {
  const cv = $('#dlgFall .fncv');
  if (!cv) return;
  const W = cv.clientWidth, H = cv.clientHeight;
  const dpr = devicePixelRatio || 1;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const kbH = Math.round(clamp(H * 0.2, 70, 170));
  const top = H - kbH;
  const { X } = fnKeyGeo(W);
  FN.geo = { W, H, kbH, top, X };
  const pps = top / (FN.win * FN.speed); // 1秒（曲の）あたりの高さ
  // 背景と、たての線（ド・ファの所）
  g.fillStyle = '#14161c'; g.fillRect(0, 0, W, top);
  for (let m = FN.lo; m <= FN.hi; m++) { const pc = m % 12; if (pc === 0 || pc === 5) { g.fillStyle = pc === 0 ? 'rgba(255,255,255,.09)' : 'rgba(255,255,255,.04)'; g.fillRect(Math.round(X[m].x), 0, 1, top); } }
  // 小節の線
  const ps = playStarts();
  g.font = '11px system-ui, sans-serif'; g.textBaseline = 'bottom';
  for (let k = 0; k < ps.length - 1; k++) {
    const s = absSec(ps[k]);
    const y = top - (s - FN.S) * pps;
    if (y < 0) break;
    if (y > top) continue;
    g.fillStyle = 'rgba(255,255,255,.13)'; g.fillRect(0, Math.round(y), W, 1);
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillText(String(playOrder()[k] + 1), 4, y - 2);
  }
  // 落ちてくる音
  const S = FN.S;
  const lit = new Map();
  for (const n of FN.notes) {
    if (n.ts > S + FN.win * FN.speed + 0.1) break;
    if (n.te < S - 0.3) continue;
    const k = X[n.p];
    if (!k) continue;
    const y1 = top - (n.ts - S) * pps, y0 = top - (n.te - S) * pps;
    const col = FN_COL[n.hand];
    const show = n.mine || FN.mode === 'listen';
    const sounding = n.ts <= S && n.te > S;
    if (sounding && (show || !n.mine)) lit.set(n.p, n.mine || FN.mode === 'listen' ? col : 'rgba(255,255,255,.35)');
    const x = k.x + (k.black ? 0 : k.w * 0.06), w = k.black ? k.w : k.w * 0.88;
    g.globalAlpha = show ? (n.hit === false ? 0.35 : 1) : 0.22;
    g.fillStyle = n.hit === true ? '#ffd43b' : show ? col : '#8a90a0';
    pjRound(g, x, Math.max(y0, -10), w, Math.max(4, y1 - Math.max(y0, -10)) - 1, Math.min(6, w / 3)); g.fill();
    if (show) { g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1; g.stroke(); }
    // 待っている音を光らせる
    if (FN.mode === 'wait' && n.mine && FN.groups[FN.gi] && FN.groups[FN.gi].notes.includes(n) && !FN.groups[FN.gi].got.has(n.p)) {
      g.strokeStyle = '#fff'; g.lineWidth = 2 + Math.sin(performance.now() / 120) * 1; pjRound(g, x, Math.max(y0, -10), w, Math.max(4, y1 - Math.max(y0, -10)) - 1, Math.min(6, w / 3)); g.stroke(); g.lineWidth = 1;
    }
    g.globalAlpha = 1;
    if (FN.doremi && show && y1 - y0 > 14 && w > 13) {
      g.fillStyle = '#0d0f14'; g.font = `bold ${Math.min(13, Math.max(9, w * 0.42))}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'bottom';
      g.fillText(FN_DOREMI[n.p % 12].replace('♯', '#'), x + w / 2, Math.min(top, y1) - 3);
      g.textAlign = 'left';
    }
  }
  // 鍵盤のすぐ上の線
  g.fillStyle = '#ff4d4f'; g.fillRect(0, top - 2, W, 2);
  // 鍵盤
  const now = performance.now();
  const pressCol = (m) => {
    if (!FN.down.has(m)) return null;
    const f = [...FN.flash].reverse().find((q) => q.p === m);
    return f ? f.col : '#ffd43b';
  };
  for (const black of [false, true]) {
    for (let m = FN.lo; m <= FN.hi; m++) {
      const k = X[m];
      if (k.black !== black) continue;
      const h = black ? kbH * 0.62 : kbH;
      const c = pressCol(m) || lit.get(m);
      g.fillStyle = c || (black ? '#1c1e24' : '#f4f4f2');
      g.fillRect(k.x + 0.5, top, k.w - 1, h);
      if (!black) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(k.x + k.w - 1, top, 1, h); }
      if (!black && m % 12 === 0) { g.fillStyle = c ? '#0d0f14' : '#888'; g.font = '10px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText('ド' + (Math.floor(m / 12) - 1), k.x + k.w / 2, top + h - 4); g.textAlign = 'left'; }
      // パソコンのキーボードの文字
      const ki = m - FN.kb;
      if (FN.showKeys && ki >= 0 && ki < FN_KEYS.length) { g.fillStyle = black ? '#9aa0ad' : '#999'; g.font = '10px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top'; g.fillText(FN_KEYS[ki].toUpperCase(), k.x + k.w / 2, top + (black ? h - 14 : kbH * 0.66)); g.textAlign = 'left'; }
    }
  }
  // ほめる文字
  FN.flash = FN.flash.filter((f) => now - f.at < 900);
  for (const f of FN.flash) {
    if (!f.txt || !X[f.p]) continue;
    const a = (now - f.at) / 900;
    g.globalAlpha = 1 - a;
    g.fillStyle = f.col; g.font = 'bold 16px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'bottom';
    g.fillText(f.txt, clamp(X[f.p].x + X[f.p].w / 2, 40, W - 40), top - 8 - a * 40);
    g.textAlign = 'left'; g.globalAlpha = 1;
  }
  // 待っているとき
  if (FN.mode === 'wait' && !FN.paused && FN.gi < FN.groups.length && FN.S >= FN.groups[FN.gi].ts - 0.001) {
    g.fillStyle = 'rgba(255,255,255,.8)'; g.font = 'bold 14px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top';
    g.fillText('光っている鍵盤をおしてね', W / 2, 12); g.textAlign = 'left';
  }
  if (FN.paused && !FN.done) {
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, 0, W, top);
    g.fillStyle = '#fff'; g.font = 'bold 18px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(FN.mode === 'listen' ? '▶ を押すと、お手本が始まります' : '▶ を押すか、鍵盤をおすと始まります', W / 2, top / 2);
    g.textAlign = 'left';
  }
  // 進みぐあい
  const pr = clamp((FN.S - FN.startS) / Math.max(0.1, FN.endS - FN.startS), 0, 1);
  const bar = $('#dlgFall .fnprog i');
  if (bar) bar.style.width = (pr * 100).toFixed(1) + '%';
}
function fnScore() {
  const el = $('#dlgFall .fnscore');
  if (!el) return;
  const t = FN.mode === 'listen' ? '' : FN.mode === 'wait' ? `○ ${FN.hits}　まちがい ${FN.wrong}　れんぞく ${FN.combo}` : `○ ${FN.hits}　ミス ${FN.miss}　まちがい ${FN.wrong}　れんぞく ${FN.combo}`;
  if (el.textContent !== t) el.textContent = t;
}
function fnResult() {
  const box = $('#dlgFall .fnres');
  const total = FN.notes.filter((n) => n.mine).length;
  const acc = FN.mode === 'wait' ? FN.hits / Math.max(1, FN.hits + FN.wrong) : FN.hits / Math.max(1, total + FN.wrong * 0.5);
  const stars = FN.mode === 'listen' ? 0 : acc >= 0.95 ? 3 : acc >= 0.8 ? 2 : acc >= 0.5 ? 1 : 0;
  box.innerHTML = FN.mode === 'listen' ? `<h4>おしまい</h4><p>こんどは「待つ」で弾いてみよう！</p><div class="btnrow"><button class="tbtn fnagain">もう一度</button></div>`
    : `<h4>${['もう一回やってみよう', 'できたね！', 'じょうず！', 'すばらしい！'][stars]}</h4><div class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
      <p>正しく弾けた音 <b>${FN.hits}</b> / ${total}　まちがえた鍵盤 <b>${FN.wrong}</b>${FN.mode === 'play' ? `　ミス <b>${FN.miss}</b>` : ''}　いちばん長いれんぞく <b>${FN.best}</b></p>
      <p class="muted small">${FN.mode === 'wait' ? 'なれてきたら「いっしょに弾く」で、止まらずに弾いてみよう' : stars < 3 ? '速さを下げると弾きやすくなります' : '速さを上げてチャレンジしてみよう'}</p>
      <div class="btnrow"><button class="tbtn fnagain">もう一度</button></div>`;
  box.hidden = false;
  box.querySelector('.fnagain').onclick = () => { box.hidden = true; fnReset(); fnPlay(true); };
  fnUI();
}

/* ---------- 画面 ---------- */
function fnDialog() {
  let d = $('#dlgFall');
  if (d) return d;
  d = document.createElement('dialog');
  d.id = 'dlgFall';
  d.className = 'mixcon fncon';
  d.innerHTML = `<div class="mxhead fnhead">
      <h3>ピアノで弾く</h3>
      <button class="tbtn fnplay" type="button" title="始める・止める（スペース）"></button>
      <button class="mini fnrew" type="button" title="はじめから">⏮</button>
      <span class="seg fnmode" role="group" aria-label="弾き方">
        <button class="mini" data-m="listen" type="button" title="お手本を聞いて見る">聞く</button>
        <button class="mini" data-m="wait" type="button" title="正しい鍵盤をおすまで、曲が止まって待ちます">待つ</button>
        <button class="mini" data-m="play" type="button" title="曲は止まりません。合わせて弾いて点数をとります">いっしょに弾く</button>
      </span>
      <select class="fntr" aria-label="弾くトラック"></select>
      <span class="seg fnhand" role="group" aria-label="弾く手">
        <button class="mini" data-h="r" type="button">右手</button><button class="mini" data-h="l" type="button">左手</button><button class="mini" data-h="both" type="button">両手</button>
      </span>
      <label class="fnsp" title="速さ（曲の速さは変わりません）">速さ <input type="range" class="fnspeed" min="0.25" max="1.5" step="0.05" aria-label="速さ"><output></output></label>
      <span class="sp"></span>
      <details class="pop right fnopt"><summary class="mini" title="見せ方・メトロノーム・くり返し">設定</summary><div class="popbody">
        <label class="chk"><input type="checkbox" class="fndo"> 音の名前（ドレミ）</label>
        <label class="chk"><input type="checkbox" class="fnkeys"> パソコンのキーの文字</label>
        <label class="chk"><input type="checkbox" class="fnmet"> メトロノーム</label>
        <label class="chk"><input type="checkbox" class="fnloop"> くり返す</label>
        <label class="srow">落ちる速さ <input type="range" class="fnwin" min="1.5" max="6" step="0.5" aria-label="落ちる速さ"></label>
        <p class="muted small">パソコンのキーボード：A＝ド、W＝ド♯、S＝レ … Z／X でオクターブを下げる／上げる</p>
      </div></details>
      <button class="mini fnmidi" type="button" title="MIDI鍵盤（電子ピアノ）をつなぐ">MIDI鍵盤</button>
      <span class="fnscore"></span>
      <button class="close dlgx" type="button" title="閉じる" aria-label="閉じる">✕</button></div>
    <div class="fnprog" title="クリックでそこから"><i></i></div>
    <div class="fnstage"><canvas class="fncv" aria-label="上から落ちてくる音と鍵盤"></canvas><div class="fnres" hidden></div></div>`;
  document.body.appendChild(d);
  const q = (s) => d.querySelector(s);
  q('.dlgx').onclick = () => d.close();
  d.addEventListener('close', fnClose);
  d.addEventListener('cancel', (e) => { if (!FN.paused) { e.preventDefault(); fnPlay(false); } });
  q('.fnplay').onclick = () => fnPlay(FN.paused);
  q('.fnrew').onclick = () => { $('#dlgFall .fnres').hidden = true; fnReset(); fnUI(); };
  d.querySelectorAll('.fnmode [data-m]').forEach((b) => (b.onclick = () => fnSet({ mode: b.dataset.m })));
  d.querySelectorAll('.fnhand [data-h]').forEach((b) => (b.onclick = () => fnSet({ hand: b.dataset.h })));
  q('.fntr').onchange = (e) => fnSet({ ti: +e.target.value });
  const sp = q('.fnspeed');
  sp.oninput = () => { const S = FN.S; FN.speed = +sp.value; fnSeek(S); fnUI(); fnSave(); };
  q('.fndo').onchange = (e) => { FN.doremi = e.target.checked; fnSave(); };
  q('.fnkeys').onchange = (e) => { FN.showKeys = e.target.checked; fnSave(); };
  q('.fnmet').onchange = (e) => { FN.metro = e.target.checked; fnSave(); };
  q('.fnloop').onchange = (e) => { FN.loop = e.target.checked; };
  q('.fnwin').oninput = (e) => { FN.win = +e.target.value; fnSave(); };
  q('.fnmidi').onclick = () => connectMidi();
  if (!navigator.requestMIDIAccess) q('.fnmidi').hidden = true;
  q('.fnprog').onpointerdown = (e) => {
    const r = q('.fnprog').getBoundingClientRect();
    const S = FN.startS + clamp((e.clientX - r.left) / r.width, 0, 1) * (FN.endS - FN.startS);
    $('#dlgFall .fnres').hidden = true; FN.done = false;
    fnSeek(S - 1 * FN.speed);
  };
  // 画面の鍵盤（タッチ・マウス）
  const cv = q('.fncv');
  const ptr = new Map();
  const keyAt = (e) => {
    const G = FN.geo; if (!G) return null;
    const r = cv.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    if (y < G.top) return null;
    for (let m = FN.lo; m <= FN.hi; m++) { const k = G.X[m]; if (k.black && y < G.top + G.kbH * 0.62 && x >= k.x && x < k.x + k.w) return m; }
    for (let m = FN.lo; m <= FN.hi; m++) { const k = G.X[m]; if (!k.black && x >= k.x && x < k.x + k.w) return m; }
    return null;
  };
  cv.addEventListener('pointerdown', (e) => {
    const m = keyAt(e);
    if (m == null) { if (!FN.done) fnPlay(FN.paused); return; }
    e.preventDefault(); cv.setPointerCapture(e.pointerId); ptr.set(e.pointerId, m); fnPress(m);
  });
  cv.addEventListener('pointermove', (e) => {
    if (!ptr.has(e.pointerId)) return;
    const m = keyAt(e);
    if (m != null && m !== ptr.get(e.pointerId)) { fnRelease(ptr.get(e.pointerId)); ptr.set(e.pointerId, m); fnPress(m); }
  });
  const up = (e) => { if (!ptr.has(e.pointerId)) return; fnRelease(ptr.get(e.pointerId)); ptr.delete(e.pointerId); };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  // パソコンのキーボード
  d.addEventListener('keydown', (e) => {
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === ' ') { e.preventDefault(); if (!e.repeat) fnPlay(FN.paused); return; }
    const k = e.key.toLowerCase();
    if (k === 'z' || k === 'x') { e.preventDefault(); FN.kb = clamp(FN.kb + (k === 'z' ? -12 : 12), 12, 108); FN.showKeys = true; q('.fnkeys').checked = true; toast('キーボードの「A」＝ド' + (Math.floor(FN.kb / 12) - 1)); return; }
    const i = FN_KEYS.indexOf(k);
    if (i < 0) return;
    e.preventDefault();
    if (e.repeat) return;
    fnPress(FN.kb + i);
  });
  d.addEventListener('keyup', (e) => { const i = FN_KEYS.indexOf(e.key.toLowerCase()); if (i >= 0) fnRelease(FN.kb + i); });
  return d;
}
function fnSave() { try { lsSet('otsumiki-fall', JSON.stringify({ speed: FN.speed, doremi: FN.doremi, metro: FN.metro, win: FN.win, showKeys: FN.showKeys, mode: FN.mode })); } catch (e) { /* 保存できない */ } }
function fnLoad() { try { const o = JSON.parse(lsGet('otsumiki-fall') || '{}'); for (const k of ['speed', 'doremi', 'metro', 'win', 'showKeys', 'mode']) if (o[k] != null) FN[k] = o[k]; } catch (e) { /* なし */ } }
function fnSet(o) {
  Object.assign(FN, o);
  FN.down.clear();
  $('#dlgFall .fnres').hidden = true;
  const was = !FN.paused;
  FN.paused = true;
  fnKillAudio();
  fnBuild();
  fnReset();
  if (was) fnPlay(true);
  fnUI();
  if ('mode' in o) fnSave();
}
function fnUI() {
  const d = $('#dlgFall');
  if (!d) return;
  const q = (s) => d.querySelector(s);
  q('.fnplay').textContent = FN.paused ? '▶ はじめる' : '❚❚ 止める';
  d.querySelectorAll('.fnmode [data-m]').forEach((b) => b.classList.toggle('on', b.dataset.m === FN.mode));
  d.querySelectorAll('.fnhand [data-h]').forEach((b) => b.classList.toggle('on', b.dataset.h === FN.hand));
  q('.fnhand').style.visibility = FN.mode === 'listen' ? 'hidden' : '';
  const sel = q('.fntr');
  sel.innerHTML = fnTracks().map((x) => `<option value="${x.i}" ${x.i === FN.ti ? 'selected' : ''}>${x.i + 1}. ${escapeHtml(x.t.name)}</option>`).join('');
  q('.fnspeed').value = FN.speed;
  q('.fnsp output').textContent = Math.round(FN.speed * 100) + '%';
  q('.fndo').checked = FN.doremi; q('.fnkeys').checked = !!FN.showKeys; q('.fnmet').checked = FN.metro; q('.fnloop').checked = FN.loop; q('.fnwin').value = FN.win;
}
function openFall() {
  const list = fnTracks();
  if (!list.length) return toast('弾ける音がありません（メロディのトラックに音を入れてください）');
  if (player.on) stop();
  fnLoad();
  // えらんでいるトラック。なければピアノのトラック
  const curOk = list.find((x) => x.i === cur);
  FN.ti = curOk ? cur : (list.find((x) => /piano/.test(x.t.inst)) || list[0]).i;
  const d = fnDialog();
  for (const o of $$('dialog[open]')) if (o !== d) o.close();
  if (typeof closePops === 'function') closePops();
  d.showModal();
  FN.open = true;
  FN.paused = true;
  FN.down.clear();
  $('#dlgFall .fnres').hidden = true;
  fnBuild();
  fnReset();
  fnUI();
  d.querySelector('.fncv').focus?.();
  FN.last = performance.now();
  cancelAnimationFrame(FN.raf);
  FN.raf = requestAnimationFrame(fnFrame);
}
function fnClose() {
  FN.open = false;
  FN.paused = true;
  cancelAnimationFrame(FN.raf);
  fnKillAudio();
}
