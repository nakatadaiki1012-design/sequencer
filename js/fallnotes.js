/* ============================================================
   ピアノで弾く（Synthesia・See Music のような、上から音が落ちてくる画面）
   ・聞く：お手本を鳴らして見る
   ・待つ：正しい鍵盤をおすまで、曲が止まって待つ
   ・いっしょに弾く：曲は止まらない。合っていたら点数
   ・じゆうに弾く：曲なしで、すきに弾く（おした音が上へのぼっていく）
   ・弾く手（右手・左手・両手）、速さ、ドレミ、メトロノーム、くり返し
   ・MIDI鍵盤・パソコンのキーボード（A W S E D…）・画面の鍵盤（タッチ）で弾ける
   ============================================================ */
const FN = {
  open: false, inst: 'piano', gtView: 'fall', lock: 'off', lockMap: new Map(), mode: 'wait', ti: -1, hand: 'both', speed: 1, doremi: true, metro: false, loop: false,
  S: 0, paused: true, last: 0, raf: 0, graph: null, notes: [], groups: [], acc: [], ai: 0, gi: 0,
  down: new Map(), flash: [], hits: 0, miss: 0, wrong: 0, combo: 0, best: 0, kb: 60, startS: 0, endS: 0, done: false,
  win: 3, // 上から下まで何秒ぶん見せるか
  fx: !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches), // キラキラ
  lite: false, parts: [], rib: [], cache: null,
  fing: true, guide: true, scoreOn: false, ramp: false, rampTo: 1, range: null, bm: [], rec: [], lastRec: null, replay: null, // fallpro.js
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
  if (FN.mode === 'free') {
    FN.notes = []; FN.groups = []; FN.acc = []; FN.hasSt = false;
    if (fnIsGt()) { FN.gtTun = fnGtTun(tr); FN.gtNf = 12; FN.gtMaxF = 7; FN.gtKey = null; }
    const narrow = (innerWidth || 1000) < 700;
    FN.lo = narrow ? 60 : 48; FN.hi = narrow ? 83 : 83;
    FN.kb = 60; FN.startS = 0; FN.endS = 1e9; FN.rib = [];
    fnScoreBuild();
    return;
  }
  const order = playOrder(), ps = playStarts();
  const hasSt = tr.notes.some((n) => n.st === 1);
  const bySrc = Array.from({ length: song.bars }, () => []);
  for (const n of tr.notes) { const b = barOf(n.s); if (b >= 0 && b < song.bars) bySrc[b].push(n); }
  const notes = [];
  order.forEach((b, k) => {
    for (const n of bySrc[b]) {
      const t = ps[k] + (n.s - barStart(b));
      const hand = fnHandOf(tr, n, hasSt);
      const mine = FN.mode !== 'listen' && (fnIsGt() || FN.hand === 'both' || FN.hand === hand);
      notes.push({ t, l: n.l, p: n.p, hand, mine, k, fg: n.fg || null, str: n.str, ts: absSec(t), te: absSec(t + n.l), v: clamp(0.75 * (n.vel || 1), 0.1, 1.2), hit: null });
    }
  });
  notes.sort((a, b) => a.ts - b.ts || a.p - b.p);
  if (fnIsGt()) fnGtBuild(notes, tr); else fnFinger(notes);
  FN.notes = notes;
  FN.hasSt = hasSt;
  FN.ord = order;
  FN.barS = ps.map((t) => absSec(t));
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
  if (FN.replay) fnReplayNotes(notes, acc, tr);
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
  // 苦手な所だけ練習（えらんだ小節）
  if (FN.range) {
    const [a, z] = FN.range;
    if (a >= 0 && z < order.length && a <= z) { FN.startS = FN.barS[a]; FN.endS = FN.barS[z + 1]; FN.loop = true; } else FN.range = null;
  }
  fnScoreBuild();
}
function fnReset(fromS, again) {
  FN.hits = 0; FN.miss = 0; FN.wrong = 0; FN.combo = 0; FN.best = 0; FN.done = false;
  if (!again) FN.bm = []; // くり返しのときは、小節ごとの○×をのこす
  fnRecKeep();
  for (const n of FN.notes) n.hit = null;
  for (const g of FN.groups) g.got.clear();
  fnSeek(fromS != null ? fromS : FN.startS - 2 * FN.speed);
}
function fnSeek(S) {
  FN.S = S;
  fnKillAudio();
  FN.ai = FN.acc.findIndex((e) => e.ts >= S - 0.001); if (FN.ai < 0) FN.ai = FN.acc.length;
  FN.gi = FN.groups.findIndex((g) => g.ts >= Math.max(S, FN.startS) - 0.001); if (FN.gi < 0) FN.gi = FN.groups.length; // えらんだ所より前の音では待たない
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
  const gt = fnIsGt() && !TAB_INST[tr.inst]; // ギターで弾くとき、ギターでないトラックはギターの音で
  Sound.playNote(ctx, previewOut, gt ? 'guitar' : tr.inst, p, ctx.currentTime, 0.9, 0.85, gt || tr.real !== false);
}

/* ---------- 弾く ---------- */
// 音の高さ → 光らせる場所（ピアノ：鍵盤の上。ギター：弾く所の線の上）
function fnPos(p) {
  const G = FN.geo;
  if (!G) return null;
  if (G.gt) return fnGtPos(p);
  const k = G.X && G.X[p];
  return k ? { x: k.x + k.w / 2, y: G.top - 2 } : null;
}
function fnPress(p, silent) {
  if (!FN.open) return false;
  // 音階ロック（じゆうに弾く）：はずれた音は、いちばん近い音階の音にする
  if (FN.mode === 'free' && FN.lock !== 'off') { const q = fnLockSnap(p); FN.lockMap.set(p, q); p = q; }
  FN.down.set(p, performance.now());
  if (!silent) fnSound(p); // マイクで聞いた音は鳴らさない
  const pos = fnPos(p);
  if (FN.mode === 'free') {
    const col = pos && pos.si != null ? fnGtCol(pos.si) : FN_COL[p >= 60 ? 'r' : 'l'];
    FN.rib.push({ p, at: performance.now(), end: null, col, si: pos && pos.si, f: pos && pos.f });
    if (FN.rib.length > 120) FN.rib.shift();
    if (pos) fnSpark(pos.x, pos.y, col, 10);
    return true;
  }
  if (FN.mode === 'listen') return true;
  if (FN.paused && !FN.done) fnPlay(true);
  fnRecPress(p);
  if (FN.mode === 'wait') {
    const g = FN.groups[FN.gi];
    if (g && g.ts - FN.S < 1.2 * FN.speed && g.ps.has(p)) {
      g.got.add(p);
      if (g.got.size >= (fnIsGt() ? 1 : g.ps.size)) { // ギター：和音は、どれか1音でOK
        for (const n of g.notes) n.hit = true;
        FN.hits += g.notes.length; FN.combo++; FN.best = Math.max(FN.best, FN.combo);
        for (const n of g.notes) fnMark(n.k, true);
        fnFlash(p, g.ts - FN.S > 0.15 * FN.speed ? 'はやい！' : 'いいね！', FN_COL[g.notes[0].hand]);
        fnGood(g.ps, FN_COL[g.notes[0].hand]);
        FN.gi++;
        // 待っていた所から、また進む
        if (FN.S >= g.ts - 0.01) FN.S = g.ts;
      }
    } else { FN.wrong++; FN.combo = 0; fnFlash(p, null, '#e5484d'); fnMark(fnKAt(FN.S), false); }
    return true;
  }
  // いっしょに弾く：近くにある、まだ弾いていない同じ音
  const tol = 0.2 * FN.speed;
  let best = null;
  for (const n of FN.notes) { if (n.ts > FN.S + tol) break; if (n.mine && n.p === p && n.hit === null && Math.abs(n.ts - FN.S) <= tol && (!best || Math.abs(n.ts - FN.S) < Math.abs(best.ts - FN.S))) best = n; }
  if (best) {
    best.hit = true; FN.hits++; FN.combo++; FN.best = Math.max(FN.best, FN.combo);
    fnMark(best.k, true);
    // ギター：和音は、どれか1音でOK（いっしょの音も弾けたことにする）
    if (fnIsGt()) for (const n of FN.notes) if (n !== best && n.mine && n.hit === null && Math.abs(n.ts - best.ts) < 0.03) { n.hit = true; FN.hits++; }
    const d = Math.abs(best.ts - FN.S) / FN.speed;
    fnFlash(p, d < 0.07 ? 'ぴったり！' : 'いいね', FN_COL[best.hand]);
    fnGood([p], d < 0.07 ? '#ffd43b' : FN_COL[best.hand]);
  } else { FN.wrong++; FN.combo = 0; fnFlash(p, null, '#e5484d'); fnMark(fnKAt(FN.S), false); }
  return true;
}
function fnRelease(p) {
  if (!FN.open) return false;
  if (FN.lockMap.has(p)) { const q = FN.lockMap.get(p); FN.lockMap.delete(p); p = q; }
  FN.down.delete(p);
  fnRecRelease(p);
  if (FN.mode === 'free') for (const q of FN.rib) if (q.p === p && q.end == null) q.end = performance.now();
  return true;
}
// 正しく弾けたとき：キラキラをはじけさせる。10回れんぞくごとに、大きくほめる
function fnGood(ps, col) {
  const G = FN.geo;
  if (!G) return;
  for (const p of ps) { const q = fnPos(p); if (q) fnSpark(q.x, q.y, q.si != null ? fnGtCol(q.si) : col, FN.lite ? 6 : 16, 1.2); }
  if (FN.combo > 0 && FN.combo % 10 === 0) {
    FN.flash.push({ p: [...ps][0], txt: `${FN.combo} れんぞく！`, col: '#ffd43b', at: performance.now(), big: true });
    const n = FN.lite ? 8 : 24;
    for (let i = 0; i < n; i++) fnSpark(Math.random() * G.W, G.top - 2, ['#ffd43b', '#43c463', '#4c8fe8', '#ff7ab6'][i % 4], 1, 1.8);
  }
}
function fnFlash(p, txt, col) { FN.flash.push({ p, txt, col, at: performance.now() }); if (FN.flash.length > 20) FN.flash.shift(); }
// MIDI鍵盤から（app.js の connectMidi から呼ばれる）
function fallMidi(note, on) { if (!FN.open) return false; return on ? fnPress(note) : fnRelease(note); }

/* ---------- 時間をすすめる ---------- */
function fnPlay(on) {
  if (FN.mode === 'free') { FN.paused = true; fnUI(); return; }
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
    if (FN.mode === 'wait' && FN.gi < FN.groups.length && FN.groups[FN.gi].ts < FN.endS - 0.001) S = Math.min(S, FN.groups[FN.gi].ts);
    FN.S = S;
    // いっしょに弾く：通りすぎた音は「ミス」
    if (FN.mode === 'play') {
      const tol = 0.2 * FN.speed;
      for (const n of FN.notes) { if (n.ts > FN.S - tol) break; if (n.mine && n.hit === null && n.ts >= FN.startS - 0.001 && n.ts < FN.endS - 0.001) { n.hit = false; FN.miss++; FN.combo = 0; fnMark(n.k, false); } }
    }
    if (FN.S >= FN.endS + 0.5) {
      if ((FN.loop || FN.ramp) && !FN.replay) { fnPassEnd(); fnReset(FN.startS - 1 * FN.speed, true); }
      else { FN.done = true; FN.paused = true; fnKillAudio(); fnResult(); }
    }
    fnSchedule();
  }
  fnDraw();
  fnScoreMove();
  fnScore();
  FN.raf = requestAnimationFrame(fnFrame);
}

/* ---------- 描く ---------- */
function fnKeyGeo(W) {
  const whites = [];
  for (let m = FN.lo; m <= FN.hi; m++) if (!fnBlack(m)) whites.push(m);
  const ww = W / whites.length, bw = ww * 0.6;
  const X = {};
  whites.forEach((m, i) => (X[m] = { x: i * ww, w: ww, black: false }));
  // 黒鍵は、本物のピアノのように少しだけ左右にずらす（ド♯・レ♯は外側へ、ファ♯〜ラ♯は散らす）
  const off = { 1: -0.12, 3: 0.12, 6: -0.15, 8: 0, 10: 0.15 };
  for (let m = FN.lo; m <= FN.hi; m++) if (fnBlack(m)) X[m] = { x: X[m - 1].x + ww - bw / 2 + off[m % 12] * bw, w: bw, black: true };
  return { X, ww, bw };
}
const FN_FELT = 5; // 鍵盤の上の赤いフェルト
function fnRgba(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
function fnLight(hex, k) { const n = parseInt(hex.slice(1), 16); const f = (c) => Math.round(c + (255 - c) * k); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; }
// 動かない絵（背景・鍵盤）は、大きさが変わったときだけ描いて、使い回す（軽くするため）
function fnCache(W, H, top, kbH, X, dpr) {
  const key = [W, H, top, FN.lo, FN.hi, dpr].join();
  if (FN.cache && FN.cache.key === key) return FN.cache;
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * dpr)); c.height = Math.max(1, Math.round(h * dpr)); const g = c.getContext('2d'); g.scale(dpr, dpr); return [c, g]; };
  // 背景：夜空のようなグラデーション・黒鍵の通り道・ドの線・小さな星
  const [bg, b] = mk(W, top);
  const gr = b.createLinearGradient(0, 0, 0, top);
  gr.addColorStop(0, '#0b0d1a'); gr.addColorStop(0.6, '#141727'); gr.addColorStop(1, '#1c1f33');
  b.fillStyle = gr; b.fillRect(0, 0, W, top);
  for (let m = FN.lo; m <= FN.hi; m++) {
    const k = X[m];
    if (k.black) { b.fillStyle = 'rgba(0,0,0,.18)'; b.fillRect(k.x, 0, k.w, top); }
    const pc = m % 12;
    if (pc === 0 || pc === 5) { b.fillStyle = pc === 0 ? 'rgba(160,180,255,.10)' : 'rgba(160,180,255,.05)'; b.fillRect(Math.round(k.x), 0, 1, top); }
  }
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < Math.round((W * top) / 9000); i++) { b.fillStyle = `rgba(255,255,255,${0.05 + rnd() * 0.18})`; const s = rnd() < 0.15 ? 1.6 : 1; b.fillRect(rnd() * W, rnd() * top, s, s); }
  // 鍵盤
  const [kb, g] = mk(W, kbH);
  g.fillStyle = '#0a0a0c'; g.fillRect(0, 0, W, kbH);
  const wg = g.createLinearGradient(0, 0, 0, kbH);
  wg.addColorStop(0, '#d8d8d2'); wg.addColorStop(0.07, '#fbfbf7'); wg.addColorStop(0.8, '#f3f3ee'); wg.addColorStop(0.93, '#e6e6e0'); wg.addColorStop(1, '#c9c9c2');
  for (let m = FN.lo; m <= FN.hi; m++) {
    const k = X[m];
    if (k.black) continue;
    g.fillStyle = wg; pjRound(g, k.x + 0.6, FN_FELT - 2, k.w - 1.2, kbH - FN_FELT + 1, [0, 0, 3, 3]); g.fill();
    // 手前のへり
    g.fillStyle = 'rgba(0,0,0,.07)'; g.fillRect(k.x + 1, kbH - 7, k.w - 2, 1);
    g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(k.x + 1, FN_FELT, 1, kbH - FN_FELT - 8);
  }
  // フェルトの下のかげ
  const sh = g.createLinearGradient(0, FN_FELT, 0, FN_FELT + 9);
  sh.addColorStop(0, 'rgba(0,0,0,.28)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = sh; g.fillRect(0, FN_FELT, W, 9);
  const bh = kbH * 0.62;
  const bg1 = g.createLinearGradient(0, 0, 0, bh);
  bg1.addColorStop(0, '#26282e'); bg1.addColorStop(1, '#0c0d10');
  const bg2 = g.createLinearGradient(0, 0, 0, bh);
  bg2.addColorStop(0, '#3c3f47'); bg2.addColorStop(0.75, '#1b1d22'); bg2.addColorStop(1, '#2c2f36');
  for (let m = FN.lo; m <= FN.hi; m++) {
    const k = X[m];
    if (!k.black) continue;
    g.fillStyle = 'rgba(0,0,0,.28)'; pjRound(g, k.x + 2, FN_FELT, k.w, bh + 3, 3); g.fill(); // 白鍵に落ちるかげ
    g.fillStyle = bg1; pjRound(g, k.x, FN_FELT - 2, k.w, bh, [0, 0, 2.5, 2.5]); g.fill();
    // 上の面（つや）
    g.fillStyle = bg2; pjRound(g, k.x + k.w * 0.13, FN_FELT, k.w * 0.74, bh - 9, [0, 0, 2, 2]); g.fill();
    g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(k.x + k.w * 0.17, FN_FELT + 2, Math.max(1, k.w * 0.08), bh * 0.6);
  }
  // 赤いフェルト
  const fg = g.createLinearGradient(0, 0, 0, FN_FELT);
  fg.addColorStop(0, '#5c0d18'); fg.addColorStop(1, '#a3192c');
  g.fillStyle = fg; g.fillRect(0, 0, W, FN_FELT);
  FN.cache = { key, bg, kb, grad: {} };
  return FN.cache;
}
// 鍵盤の上にのびる光（色ごとに1回だけ作る）
function fnBeam(g, col, top) {
  const c = FN.cache.grad;
  const k = col + top;
  if (!c[k]) { const gr = g.createLinearGradient(0, top - 120, 0, top); gr.addColorStop(0, fnRgba(col, 0)); gr.addColorStop(1, fnRgba(col, 0.5)); c[k] = gr; }
  return c[k];
}
// キラキラ（火花）
function fnSpark(x, y, col, n, power = 1) {
  if (!FN.fx) return;
  const cap = FN.lite ? 70 : 280;
  for (let i = 0; i < n; i++) {
    if (FN.parts.length >= cap) FN.parts.shift();
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6;
    const v = (60 + Math.random() * 160) * power;
    FN.parts.push({ x: x + (Math.random() - 0.5) * 6, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 0.5 + Math.random() * 0.7, col: Math.random() < 0.3 ? '#ffffff' : col, s: 1.6 + Math.random() * 2.4, star: Math.random() < 0.35 });
  }
}
function fnStar(g, x, y, r) { const q = r * 0.22; g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + q, y - q); g.lineTo(x + r, y); g.lineTo(x + q, y + q); g.lineTo(x, y + r); g.lineTo(x - q, y + q); g.lineTo(x - r, y); g.lineTo(x - q, y - q); g.closePath(); g.fill(); }
function fnDraw() {
  const cv = $('#dlgFall .fncv');
  if (!cv) return;
  const W = cv.clientWidth, H = cv.clientHeight;
  if (!W || !H) return;
  const dpr = Math.min(2, devicePixelRatio || 1);
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (fnIsGt()) return fnGtDraw(cv, g, W, H);
  const kbH = Math.round(clamp(H * 0.22, 80, 190));
  const top = H - kbH;
  const { X } = fnKeyGeo(W);
  FN.geo = { W, H, kbH, top, X };
  const C = fnCache(W, H, top, kbH, X, dpr);
  const now = performance.now();
  const dt = Math.min(0.05, (now - (FN.pLast || now)) / 1000);
  FN.pLast = now;
  // 重いときは、自動でキラキラを少なくする
  FN.ft = FN.ft == null ? 16 : FN.ft * 0.95 + dt * 1000 * 0.05;
  if (!FN.lite && FN.ft > 30) { FN.liteN = (FN.liteN || 0) + 1; if (FN.liteN > 90) FN.lite = true; } else FN.liteN = 0;
  g.drawImage(C.bg, 0, 0, W, top);
  const pps = top / (FN.win * FN.speed); // 1秒（曲の）あたりの高さ
  const free = FN.mode === 'free';
  // 小節の線
  if (!free) {
    const ps = playStarts();
    const ord = playOrder();
    g.font = '11px "Doremi UI", sans-serif'; g.textBaseline = 'bottom';
    for (let k = 0; k < ps.length - 1; k++) {
      const s = absSec(ps[k]);
      const y = top - (s - FN.S) * pps;
      if (y < 0) break;
      if (y > top) continue;
      g.fillStyle = 'rgba(170,190,255,.13)'; g.fillRect(0, Math.round(y), W, 1);
      g.fillStyle = 'rgba(200,210,255,.4)'; g.fillText(String(ord[k] + 1), 4, y - 2);
    }
  }
  // 落ちてくる音
  const S = FN.S;
  const lit = new Map();
  const tw = FN.fx && !FN.lite;
  const glow = [];
  for (const n of FN.notes) {
    if (n.ts > S + FN.win * FN.speed + 0.1) break;
    if (n.te < S - 0.3) continue;
    const k = X[n.p];
    if (!k) continue;
    const y1 = top - (n.ts - S) * pps, y0 = Math.max(top - (n.te - S) * pps, -10);
    const col = FN_COL[n.hand];
    const show = n.mine || FN.mode === 'listen';
    const sounding = n.ts <= S && n.te > S;
    const x = k.x + (k.black ? 0.5 : k.w * 0.07), w = k.black ? k.w - 1 : k.w * 0.86;
    const h = Math.max(5, y1 - y0) - 1;
    const r = Math.min(7, w / 3);
    // 聞き返すとき：お手本は、うすい線だけ
    if (n.ghost) { g.globalAlpha = 0.55; g.strokeStyle = col; g.lineWidth = 1.5; g.setLineDash([4, 3]); pjRound(g, x, y0, w, h, r); g.stroke(); g.setLineDash([]); g.lineWidth = 1; g.globalAlpha = 1; continue; }
    if (sounding && (show || !n.mine)) lit.set(n.p, show ? (n.hit === true ? '#ffd43b' : col) : '#9aa3b8');
    const fill = n.hit === true ? '#ffc933' : show ? col : '#59607a';
    g.globalAlpha = show ? (n.hit === false ? 0.3 : 1) : 0.3;
    if (show && sounding && !FN.lite && glow.length < 10) { glow.push(1); g.save(); g.shadowBlur = 18; g.shadowColor = fill; g.fillStyle = fill; pjRound(g, x, y0, w, h, r); g.fill(); g.restore(); }
    g.fillStyle = fill; pjRound(g, x, y0, w, h, r); g.fill();
    if (show) {
      // つや：左がわを明るく、下のはし（鍵盤に当たる所）を光らせる
      g.fillStyle = 'rgba(255,255,255,.22)'; pjRound(g, x + 2, y0 + 2, Math.max(1, w * 0.28), Math.max(1, h - 4), r / 2); g.fill();
      g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x + r / 2, y0 + h - 3, w - r, 2);
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1; pjRound(g, x, y0, w, h, r); g.stroke();
      // ときどき、きらっと光る
      if (tw && h > 18 && n.hit !== false) {
        const hs = ((n.p * 7919 + Math.round(n.t) * 104729) % 1000) / 1000;
        const a = Math.pow(Math.max(0, Math.sin(now / 380 + hs * 40)), 6);
        if (a > 0.05) { g.globalAlpha = a * 0.9; g.fillStyle = '#fff'; fnStar(g, x + w * (0.3 + hs * 0.4), y0 + h * (0.2 + ((hs * 7) % 1) * 0.6), Math.min(7, 3 + w * 0.06)); }
      }
    }
    g.globalAlpha = 1;
    // 待っている音を光らせる
    if (FN.mode === 'wait' && n.mine && FN.groups[FN.gi] && FN.groups[FN.gi].notes.includes(n) && !FN.groups[FN.gi].got.has(n.p)) {
      g.strokeStyle = '#fff'; g.lineWidth = 2 + Math.sin(now / 120); pjRound(g, x, y0, w, h, r); g.stroke(); g.lineWidth = 1;
    }
    if (FN.doremi && show && h > 15 && w > 13) {
      g.fillStyle = 'rgba(10,12,20,.85)'; g.font = `bold ${Math.min(13, Math.max(9, w * 0.42))}px "Doremi UI", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'bottom';
      g.fillText(FN_DOREMI[n.p % 12].replace('♯', '#'), x + w / 2, Math.min(top, y1) - 4);
      g.textAlign = 'left';
    }
    // 指番号（まるの中の数字）
    const fgS = FN.fing && show && !n.rec ? fnFingOf(n) : '';
    if (fgS && w > 11) {
      const dr = FN.doremi && h > 15 && w > 13;
      if (h > (dr ? 36 : 16)) {
        const cy = Math.min(top, y1) - (dr ? 29 : 11), rr = Math.min(8, w * 0.36);
        g.fillStyle = 'rgba(255,255,255,.92)'; g.beginPath(); g.arc(x + w / 2, cy, rr, 0, Math.PI * 2); g.fill();
        g.fillStyle = n.hit === true ? '#8a6500' : col; g.font = `bold ${Math.round(rr * 1.35)}px "Doremi UI", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(fgS, x + w / 2, cy + 0.5); g.textAlign = 'left';
      }
    }
  }
  // 鳴っている音は、まわりをぼんやり光らせる（数が少ないときだけ、重い処理を使う）
  // じゆうに弾く：おした音が、上へのぼっていく
  if (free) {
    const v = top / FN.win;
    FN.rib = FN.rib.filter((q) => q.end == null || top - (now - q.end) / 1000 * v > -20);
    for (const q of FN.rib) {
      const k = X[q.p]; if (!k) continue;
      const yTop = top - ((now - q.at) / 1000) * v, yBot = q.end == null ? top : top - ((now - q.end) / 1000) * v;
      const x = k.x + (k.black ? 0.5 : k.w * 0.07), w = k.black ? k.w - 1 : k.w * 0.86;
      const h = Math.max(4, yBot - yTop);
      g.globalAlpha = clamp(yBot / top + 0.25, 0.15, 1);
      g.fillStyle = q.col; pjRound(g, x, yTop, w, h, Math.min(7, w / 3)); g.fill();
      g.fillStyle = 'rgba(255,255,255,.25)'; pjRound(g, x + 2, yTop + 2, Math.max(1, w * 0.28), Math.max(1, h - 4), 3); g.fill();
      g.globalAlpha = 1;
    }
  }
  // 鍵盤のすぐ上の、光る線
  const pulse = 0.75 + 0.25 * Math.sin(now / 400);
  const lg = g.createLinearGradient(0, top - 10, 0, top);
  lg.addColorStop(0, 'rgba(255,80,110,0)'); lg.addColorStop(1, `rgba(255,80,110,${0.45 * pulse})`);
  g.fillStyle = lg; g.fillRect(0, top - 10, W, 10);
  g.fillStyle = '#ff5a75'; g.fillRect(0, top - 2, W, 2);
  // 鍵盤（ふだんの絵を出して、光っている所だけ上から描く）
  g.drawImage(C.kb, 0, top, W, kbH);
  const pressCol = (m) => {
    if (!FN.down.has(m)) return null;
    const f = FN.flash.length ? [...FN.flash].reverse().find((q) => q.p === m) : null;
    return f ? f.col : free ? FN_COL[m >= 60 ? 'r' : 'l'] : '#ffd43b';
  };
  const on = [];
  for (let m = FN.lo; m <= FN.hi; m++) { const c = pressCol(m) || lit.get(m); if (c) on.push([m, c, FN.down.has(m)]); }
  const bh = kbH * 0.62;
  // 光っている白鍵（おしている鍵盤は、少しへこんで見える）
  for (const [m, c, dn] of on) {
    const k = X[m]; if (k.black) continue;
    const gr = g.createLinearGradient(0, top, 0, top + kbH);
    gr.addColorStop(0, fnLight(c.length === 7 ? c : '#ffd43b', 0.15)); gr.addColorStop(1, fnLight(c.length === 7 ? c : '#ffd43b', 0.55));
    g.fillStyle = gr; pjRound(g, k.x + 0.6, top + FN_FELT, k.w - 1.2, kbH - FN_FELT - (dn ? 0 : 3), [0, 0, 3, 3]); g.fill();
    if (dn) { const s2 = g.createLinearGradient(0, top + FN_FELT, 0, top + FN_FELT + 14); s2.addColorStop(0, 'rgba(0,0,0,.35)'); s2.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = s2; g.fillRect(k.x + 0.6, top + FN_FELT, k.w - 1.2, 14); }
    // 白鍵にかかる黒鍵を、上からもう一度
    for (const mb of [m - 1, m + 1]) { const kb2 = X[mb]; if (kb2 && kb2.black) g.drawImage(C.kb, (kb2.x - 1) * dpr, 0, (kb2.w + 4) * dpr, (bh + 4) * dpr, kb2.x - 1, top, kb2.w + 4, bh + 4); }
  }
  for (const [m, c, dn] of on) {
    const k = X[m]; if (!k.black) continue;
    const gr = g.createLinearGradient(0, top, 0, top + bh);
    const cc = c.length === 7 ? c : '#ffd43b';
    gr.addColorStop(0, cc); gr.addColorStop(1, fnLight(cc, 0.3));
    g.fillStyle = gr; pjRound(g, k.x, top + FN_FELT - 2, k.w, bh - (dn ? 3 : 0), [0, 0, 2.5, 2.5]); g.fill();
    g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(k.x + k.w * 0.17, top + FN_FELT + 2, Math.max(1, k.w * 0.08), bh * 0.5);
  }
  fnGuide(g, X, top, kbH);
  // 鍵盤の文字（ド・パソコンのキー）
  g.textAlign = 'center';
  for (let m = FN.lo; m <= FN.hi; m++) {
    const k = X[m];
    if (!k.black && m % 12 === 0) { g.fillStyle = lit.has(m) || FN.down.has(m) ? '#0d0f14' : '#8a8a86'; g.font = '10px "Doremi UI", sans-serif'; g.textBaseline = 'bottom'; g.fillText('ド' + (Math.floor(m / 12) - 1), k.x + k.w / 2, top + kbH - 8); }
    const ki = m - FN.kb;
    if (FN.showKeys && ki >= 0 && ki < FN_KEYS.length) { g.fillStyle = k.black ? '#9aa0ad' : '#9a9a96'; g.font = '10px "Doremi UI", sans-serif'; g.textBaseline = 'top'; g.fillText(FN_KEYS[ki].toUpperCase(), k.x + k.w / 2, top + (k.black ? bh - 16 : kbH * 0.62)); }
  }
  g.textAlign = 'left';
  if (free && FN.lock !== 'off') fnLockDots(g, X, top, kbH);
  // 光の柱と、キラキラ
  g.save(); g.globalCompositeOperation = 'lighter';
  for (const [m, c] of on) {
    const k = X[m];
    const cc = c.length === 7 ? c : '#ffd43b';
    g.fillStyle = fnBeam(g, cc, top); g.fillRect(k.x - k.w * 0.15, top - 120, k.w * 1.3, 120);
    // 音が鍵盤に当たる所の、まぶしい光
    g.globalAlpha = 0.55 + 0.25 * Math.sin(now / 90 + m); g.fillStyle = cc; g.beginPath(); g.ellipse(k.x + k.w / 2, top - 1, k.w * 0.75, 5, 0, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 0.9; g.fillStyle = '#fff'; g.beginPath(); g.ellipse(k.x + k.w / 2, top - 1, k.w * 0.32, 2, 0, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
    if (FN.fx && Math.random() < (FN.lite ? 0.25 : 0.8)) fnSpark(k.x + k.w / 2, top - 2, cc, FN.lite ? 1 : 2, 0.7);
  }
  for (const p of FN.parts) {
    p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 140 * dt; p.vx *= 0.98;
    const a = 1 - p.life / p.max;
    if (a <= 0) continue;
    g.globalAlpha = a; g.fillStyle = p.col;
    if (p.star) fnStar(g, p.x, p.y, p.s * 2.2); else { g.beginPath(); g.arc(p.x, p.y, p.s / 2, 0, Math.PI * 2); g.fill(); }
  }
  g.restore(); g.globalAlpha = 1;
  FN.parts = FN.parts.filter((p) => p.life < p.max);
  // ほめる文字
  FN.flash = FN.flash.filter((f) => now - f.at < 900);
  for (const f of FN.flash) {
    if (!f.txt || !X[f.p]) continue;
    const a = (now - f.at) / 900;
    g.globalAlpha = 1 - a;
    g.font = `bold ${f.big ? 26 : 16}px "Doremi UI", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'bottom';
    const tx = f.big ? W / 2 : clamp(X[f.p].x + X[f.p].w / 2, 40, W - 40), ty = f.big ? top * 0.4 - a * 30 : top - 10 - a * 40;
    g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.55)'; g.strokeText(f.txt, tx, ty);
    g.fillStyle = f.col; g.fillText(f.txt, tx, ty);
    g.textAlign = 'left'; g.globalAlpha = 1; g.lineWidth = 1;
  }
  // 待っているとき
  if (FN.mode === 'wait' && !FN.paused && FN.gi < FN.groups.length && FN.S >= FN.groups[FN.gi].ts - 0.001) {
    g.fillStyle = 'rgba(255,255,255,.85)'; g.font = 'bold 14px "Doremi UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top';
    g.fillText('光っている鍵盤をおしてね', W / 2, 12); g.textAlign = 'left';
  }
  if (free && !FN.rib.length) {
    g.fillStyle = 'rgba(255,255,255,.75)'; g.font = 'bold 18px "Doremi UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('すきな鍵盤を弾いてみよう', W / 2, top / 2);
    g.font = '13px "Doremi UI", sans-serif'; g.fillStyle = 'rgba(255,255,255,.5)';
    g.fillText('画面の鍵盤をタッチ・パソコンのキー（A W S E D…）・MIDI鍵盤', W / 2, top / 2 + 26);
    g.textAlign = 'left';
  } else if (FN.paused && !FN.done && !free) {
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, 0, W, top);
    g.fillStyle = '#fff'; g.font = 'bold 18px "Doremi UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(FN.mode === 'listen' ? '▶ を押すと、お手本が始まります' : '▶ を押すか、鍵盤をおすと始まります', W / 2, top / 2);
    g.textAlign = 'left';
  }
  // 進みぐあい
  const pr = free ? 0 : clamp((FN.S - FN.startS) / Math.max(0.1, FN.endS - FN.startS), 0, 1);
  const bar = $('#dlgFall .fnprog i');
  if (bar) bar.style.width = (pr * 100).toFixed(1) + '%';
}
function fnScore() {
  const el = $('#dlgFall .fnscore');
  if (!el) return;
  const t = FN.mode === 'listen' || FN.mode === 'free' ? '' : FN.mode === 'wait' ? `○ ${FN.hits}　まちがい ${FN.wrong}　れんぞく ${FN.combo}` : `○ ${FN.hits}　ミス ${FN.miss}　まちがい ${FN.wrong}　れんぞく ${FN.combo}`;
  if (el.textContent !== t) el.textContent = t;
}
function fnResult() {
  const box = $('#dlgFall .fnres');
  fnRecKeep();
  const total = FN.notes.filter((n) => n.mine && n.ts >= FN.startS - 0.001 && n.ts < FN.endS - 0.001).length;
  const acc = FN.mode === 'wait' ? FN.hits / Math.max(1, FN.hits + FN.wrong) : FN.hits / Math.max(1, total + FN.wrong * 0.5);
  const stars = FN.mode === 'listen' ? 0 : acc >= 0.95 ? 3 : acc >= 0.8 ? 2 : acc >= 0.5 ? 1 : 0;
  box.innerHTML = FN.replay ? `<h4>おしまい</h4><p>${FN.replay === 'both' ? 'お手本（うすい音）と、じぶんの演奏（オレンジ）をいっしょに聞きました' : 'じぶんの演奏（オレンジ）を聞きました。うすい線がお手本です'}</p><div class="btnrow"><button class="mini fnagain">もう一度聞く</button><button class="tbtn fnback">練習にもどる</button></div>`
    : FN.mode === 'listen' ? `<h4>おしまい</h4><p>こんどは「待つ」で弾いてみよう！</p><div class="btnrow"><button class="tbtn fnagain">もう一度</button></div>`
    : `<h4>${['もう一回やってみよう', 'できたね！', 'じょうず！', 'すばらしい！'][stars]}</h4><div class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
      <p>正しく弾けた音 <b>${FN.hits}</b> / ${total}　${fnIsGt() ? 'まちがえた音' : 'まちがえた鍵盤'} <b>${FN.wrong}</b>${FN.mode === 'play' ? `　ミス <b>${FN.miss}</b>` : ''}　いちばん長いれんぞく <b>${FN.best}</b></p>
      <p class="muted small">${FN.mode === 'wait' ? 'なれてきたら「いっしょに弾く」で、止まらずに弾いてみよう' : stars < 3 ? '速さを下げると弾きやすくなります' : '速さを上げてチャレンジしてみよう'}</p>
      <div class="btnrow"><button class="tbtn fnagain">もう一度</button></div>`;
  box.hidden = false;
  box.querySelector('.fnagain').onclick = () => { box.hidden = true; fnReset(); fnPlay(true); };
  if (FN.replay) box.querySelector('.fnback').onclick = () => { box.hidden = true; fnReplayBack(); };
  else if (FN.mode !== 'listen') fnResultExtra(box);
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
      <h3 class="fnttl">ピアノで弾く</h3>
      <span class="seg fninst" role="group" aria-label="楽器">
        <button class="mini" data-i="piano" type="button" title="鍵盤で弾く">🎹 ピアノ</button><button class="mini" data-i="guitar" type="button" title="ギターで弾く（TAB譜のように、フレットの番号が流れてきます）">🎸 ギター</button>
      </span>
      <button class="tbtn fnplay" type="button" title="始める・止める（スペース）"></button>
      <button class="mini fnrew" type="button" title="はじめから">⏮</button>
      <span class="seg fnmode" role="group" aria-label="弾き方">
        <button class="mini" data-m="listen" type="button" title="お手本を聞いて見る">聞く</button>
        <button class="mini" data-m="wait" type="button" title="正しい鍵盤をおすまで、曲が止まって待ちます">待つ</button>
        <button class="mini" data-m="play" type="button" title="曲は止まりません。合わせて弾いて点数をとります">いっしょに弾く</button>
        <button class="mini" data-m="free" type="button" title="曲なしで、すきに弾きます。おした音が上へのぼっていきます">じゆうに弾く</button>
      </span>
      <select class="fntr" aria-label="弾くトラック"></select>
      <select class="fnlock" aria-label="音階ロック" title="音階ロック：はずれた音が出ないようにします（どこをおしても、曲に合う音になります）">
        <option value="off">音階ロック：なし</option><option value="key">曲の音階だけ</option><option value="penta">ペンタトニック（5つの音）</option><option value="blues">ブルース</option>
      </select>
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
        <label class="chk"><input type="checkbox" class="fnfx"> キラキラ（光のエフェクト）</label>
        <label class="chk"><input type="checkbox" class="fnfg"> 指番号</label>
        <label class="chk"><input type="checkbox" class="fngd"> 手の位置ガイド</label>
        <label class="chk"><input type="checkbox" class="fnscon"> 楽譜もいっしょに見る</label>
        <label class="chk"><input type="checkbox" class="fngtv"> 横に流れる（TAB譜のように）</label>
        <label class="chk"><input type="checkbox" class="fnrampc"> だんだん速く（うまく弾けたら5%ずつ）</label>
        <label class="srow">落ちる速さ <input type="range" class="fnwin" min="1.5" max="6" step="0.5" aria-label="落ちる速さ"></label>
        <p class="muted small">パソコンのキーボード：A＝ド、W＝ド♯、S＝レ … Z／X でオクターブを下げる／上げる</p>
      </div></details>
      <button class="mini fnmidi" type="button" title="MIDI鍵盤（電子ピアノ）をつなぐ">MIDI鍵盤</button>
      <button class="mini fnmic" type="button" title="本物のギターの音をマイクで聞いて、判定します（1音ずつ）">🎤 マイク</button>
      <span class="fnchip" hidden></span>
      <span class="fnscore"></span>
      <button class="close dlgx" type="button" title="閉じる" aria-label="閉じる">✕</button></div>
    <div class="fnprog" title="クリックでそこから"><i></i></div>
    <div class="fnstage"><div class="fnsc" hidden aria-label="楽譜（いまの場所に赤い線）"></div><canvas class="fncv" aria-label="上から落ちてくる音と鍵盤"></canvas><div class="fnres" hidden></div></div>`;
  document.body.appendChild(d);
  const q = (s) => d.querySelector(s);
  q('.dlgx').onclick = () => d.close();
  d.addEventListener('close', fnClose);
  d.addEventListener('cancel', (e) => { if (!FN.paused) { e.preventDefault(); fnPlay(false); } });
  q('.fnplay').onclick = () => fnPlay(FN.paused);
  q('.fnrew').onclick = () => { $('#dlgFall .fnres').hidden = true; fnReset(); fnUI(); };
  d.querySelectorAll('.fnmode [data-m]').forEach((b) => (b.onclick = () => fnSet({ mode: b.dataset.m })));
  d.querySelectorAll('.fninst [data-i]').forEach((b) => (b.onclick = () => { if (b.dataset.i !== FN.inst) fnSet({ inst: b.dataset.i, ti: fnPickTrack(b.dataset.i, FN.ti) }); }));
  q('.fnmic').onclick = () => fnGtMic(!FN.mic);
  d.querySelectorAll('.fnhand [data-h]').forEach((b) => (b.onclick = () => fnSet({ hand: b.dataset.h })));
  q('.fnlock').onchange = (e) => { FN.lock = e.target.value; FN.lockMap.clear(); FN.down.clear(); fnSave(); if (FN.lock !== 'off') toast('音階ロック：どこをおしても、はずれた音が出ません（しるしのある音だけ鳴ります）'); };
  q('.fntr').onchange = (e) => fnSet({ ti: +e.target.value });
  const sp = q('.fnspeed');
  sp.oninput = () => { const S = FN.S; FN.speed = +sp.value; fnSeek(S); fnUI(); fnSave(); };
  q('.fndo').onchange = (e) => { FN.doremi = e.target.checked; fnSave(); };
  q('.fnkeys').onchange = (e) => { FN.showKeys = e.target.checked; fnSave(); };
  q('.fnmet').onchange = (e) => { FN.metro = e.target.checked; fnSave(); };
  q('.fnloop').onchange = (e) => { FN.loop = e.target.checked; };
  q('.fngtv').onchange = (e) => { FN.gtView = e.target.checked ? 'tab' : 'fall'; FN.gtKey = null; fnSave(); };
  q('.fnfg').onchange = (e) => { FN.fing = e.target.checked; fnSave(); };
  q('.fngd').onchange = (e) => { FN.guide = e.target.checked; fnSave(); };
  q('.fnscon').onchange = (e) => { FN.scoreOn = e.target.checked; fnSave(); fnScoreBuild(); };
  q('.fnrampc').onchange = (e) => { FN.ramp = e.target.checked; if (FN.ramp) { FN.loop = true; if (FN.speed > 0.6) { const S = FN.S; FN.speed = 0.6; fnSeek(S); } toast('60%から始めて、うまく弾けたら5%ずつ速くします（100%まで）'); } fnSave(); fnUI(); };
  q('.fnfx').onchange = (e) => { FN.fx = e.target.checked; FN.lite = false; if (!FN.fx) FN.parts = []; fnSave(); };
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
    if (G.gt) return fnGtKeyAt(x, y);
    if (y < G.top) return null;
    for (let m = FN.lo; m <= FN.hi; m++) { const k = G.X[m]; if (k.black && y < G.top + G.kbH * 0.62 && x >= k.x && x < k.x + k.w) return m; }
    for (let m = FN.lo; m <= FN.hi; m++) { const k = G.X[m]; if (!k.black && x >= k.x && x < k.x + k.w) return m; }
    return null;
  };
  cv.addEventListener('pointerdown', (e) => {
    const m = keyAt(e);
    if (m == null) { if (!FN.done && FN.mode !== 'free') fnPlay(FN.paused); return; }
    e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (er) { /* なし */ } ptr.set(e.pointerId, m); fnPress(m);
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
function fnSave() { try { lsSet('otsumiki-fall', JSON.stringify({ speed: FN.speed, doremi: FN.doremi, metro: FN.metro, win: FN.win, showKeys: FN.showKeys, mode: FN.mode, inst: FN.inst, gtView: FN.gtView, lock: FN.lock, fx: FN.fx, fing: FN.fing, guide: FN.guide, scoreOn: FN.scoreOn, ramp: FN.ramp })); } catch (e) { /* 保存できない */ } }
function fnLoad() { try { const o = JSON.parse(lsGet('otsumiki-fall') || '{}'); for (const k of ['speed', 'doremi', 'metro', 'win', 'showKeys', 'mode', 'inst', 'gtView', 'lock', 'fx', 'fing', 'guide', 'scoreOn', 'ramp']) if (o[k] != null) FN[k] = o[k]; } catch (e) { /* なし */ } }
function fnSet(o) {
  if (!('replay' in o)) FN.replay = null;
  if ('ti' in o || 'mode' in o || 'inst' in o) FN.range = null;
  if (o.inst === 'piano' && FN.mic) fnGtMic(false);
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
  if ('mode' in o || 'inst' in o) fnSave();
}
function fnUI() {
  const d = $('#dlgFall');
  if (!d) return;
  const q = (s) => d.querySelector(s);
  q('.fnplay').textContent = FN.paused ? '▶ はじめる' : '❚❚ 止める';
  d.querySelectorAll('.fnmode [data-m]').forEach((b) => b.classList.toggle('on', b.dataset.m === FN.mode));
  d.querySelectorAll('.fnhand [data-h]').forEach((b) => b.classList.toggle('on', b.dataset.h === FN.hand));
  const free = FN.mode === 'free';
  const gt = fnIsGt();
  q('.fnttl').textContent = gt ? 'ギターで弾く' : 'ピアノで弾く';
  d.querySelectorAll('.fninst [data-i]').forEach((b) => b.classList.toggle('on', b.dataset.i === FN.inst));
  q('.fnhand').style.visibility = FN.mode === 'listen' || free ? 'hidden' : '';
  q('.fnhand').style.display = gt ? 'none' : '';
  q('.fnmic').style.display = gt ? '' : 'none';
  q('.fnmic').classList.toggle('on', !!FN.mic);
  q('.fnmic').textContent = FN.mic ? '🎤 マイク ON' : '🎤 マイク';
  for (const c of ['.fnfg', '.fngd', '.fnkeys']) q(c).closest('label').hidden = gt;
  q('.fngtv').closest('label').hidden = !gt; q('.fngtv').checked = FN.gtView === 'tab';
  for (const c of ['.fnplay', '.fnrew', '.fnsp']) q(c).style.display = free ? 'none' : '';
  q('.fnprog').style.visibility = free ? 'hidden' : '';
  q('.fnlock').style.display = free ? '' : 'none'; q('.fnlock').value = FN.lock;
  q('.fntr').title = free ? '音色（このトラックの楽器の音で鳴ります）' : '弾くトラック';
  const sel = q('.fntr');
  sel.innerHTML = fnTracks().map((x) => `<option value="${x.i}" ${x.i === FN.ti ? 'selected' : ''}>${x.i + 1}. ${escapeHtml(x.t.name)}</option>`).join('');
  q('.fnspeed').value = FN.speed;
  q('.fnsp output').textContent = Math.round(FN.speed * 100) + '%';
  q('.fndo').checked = FN.doremi; q('.fnkeys').checked = !!FN.showKeys; q('.fnmet').checked = FN.metro; q('.fnloop').checked = FN.loop; q('.fnwin').value = FN.win; q('.fnfx').checked = FN.fx; q('.fnfg').checked = FN.fing; q('.fngd').checked = FN.guide; q('.fnscon').checked = FN.scoreOn; q('.fnrampc').checked = FN.ramp;
  // いま、なにをしているか（えらんだ小節だけ・聞き返し）
  const chip = q('.fnchip');
  if (FN.replay) { chip.hidden = false; chip.innerHTML = `🎧 ${FN.replay === 'both' ? 'お手本といっしょに' : 'じぶんの演奏を'}聞いています <button class="mini" type="button" data-x="replay">もどる</button>`; }
  else if (FN.range) { chip.hidden = false; chip.innerHTML = `${fnBarName(FN.range[0])}${FN.range[1] !== FN.range[0] ? '〜' + fnBarName(FN.range[1]) : ''}小節だけ練習中${FN.ramp ? `・速さ ${Math.round(FN.speed * 100)}%` : ''} <button class="mini" type="button" data-x="range" title="曲ぜんぶにもどす">✕</button>`; }
  else if (FN.ramp && FN.mode !== 'free' && FN.mode !== 'listen') { chip.hidden = false; chip.innerHTML = `だんだん速く：いま ${Math.round(FN.speed * 100)}%`; }
  else chip.hidden = true;
  const cx = chip.querySelector('[data-x]');
  if (cx) cx.onclick = () => { if (cx.dataset.x === 'replay') fnReplayBack(); else { FN.range = null; FN.loop = false; fnSet({}); } };
}
// 楽器にあうトラック（ギター：ギターのトラック。ピアノ：ピアノのトラック）。now＝いまのトラック
function fnPickTrack(inst, now) {
  const list = fnTracks();
  if (!list.length) return now;
  const ok = list.find((x) => x.i === now);
  if (inst === 'guitar') {
    if (ok && TAB_INST[ok.t.inst] && TAB_INST[ok.t.inst] !== 'bass') return now;
    const gt = list.find((x) => TAB_INST[x.t.inst] === 'guitar') || list.find((x) => TAB_INST[x.t.inst]);
    return gt ? gt.i : ok ? now : list[0].i;
  }
  if (ok && !TAB_INST[ok.t.inst]) return now;
  const pn = list.find((x) => /piano/.test(x.t.inst));
  return pn ? pn.i : ok ? now : list[0].i;
}
function openFall(inst) {
  const list = fnTracks();
  if (!list.length) return toast('弾ける音がありません（メロディのトラックに音を入れてください）');
  if (player.on) stop();
  fnLoad();
  if (inst === 'piano' || inst === 'guitar') FN.inst = inst;
  if (FN.inst !== 'guitar') FN.inst = 'piano';
  // えらんでいるトラック。なければ楽器にあうトラック
  const curOk = list.find((x) => x.i === cur);
  FN.ti = curOk && (FN.inst === 'piano' || TAB_INST[curOk.t.inst]) ? cur : fnPickTrack(FN.inst, curOk ? cur : -1);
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
  if (FN.mic) fnGtMic(false);
  FN.open = false;
  FN.paused = true;
  cancelAnimationFrame(FN.raf);
  fnKillAudio();
}
