/* ============================================================
   ギターで弾く（「ピアノで弾く」のギター版）
   ・TAB譜と同じならび（上が1弦）の線の上を、フレットの番号が入った音が右から左へ流れてくる
   ・左の線（弾く所）に来たら弾く。下の指板で、押さえる場所が光る
   ・本物のギター：マイクで音を聞いて判定（1音ずつ。和音はどれか1音が聞こえたらOK）
   ・画面の指板をタッチしても弾ける
   ・聞く／待つ／いっしょに弾く／じゆうに弾く、苦手な所・だんだん速く・聞き返す・楽譜 は、ピアノと同じ
   ============================================================ */
// 弦の色（1弦から）
const GT_COL = ['#e5484d', '#f5c542', '#4c8fe8', '#f08c2e', '#43c463', '#b06cf0'];
const fnGtCol = (si) => GT_COL[(FN.gtTun.length - 1 - si) % 6];
const fnIsGt = () => FN.inst === 'guitar';

function fnGtTun(tr) {
  const t = tr && TAB_INST[tr.inst] && typeof tabTunOf === 'function' ? tabTunOf(tr) : null;
  return t && t.length ? t : TAB_TUN.guitar;
}
// 音に、弦とフレットをつける（TAB譜と同じえらび方）。ギターで出ない高さは、オクターブを変える
function fnGtBuild(notes, tr) {
  const tun = fnGtTun(tr);
  FN.gtTun = tun;
  const lo = Math.min(...tun), hi = Math.max(...tun) + 17;
  FN.gtOct = false;
  for (const n of notes) {
    let p = n.p;
    while (p < lo) p += 12;
    while (p > hi) p -= 12;
    if (p !== n.p) { n.p = p; FN.gtOct = true; }
  }
  let hand = 2, maxF = 0;
  for (let i = 0; i < notes.length;) {
    let j = i;
    while (j < notes.length && notes[j].ts - notes[i].ts < 0.03) j++;
    const grp = notes.slice(i, j);
    const ps = [...new Set(grp.map((n) => n.p))];
    let fix = null;
    for (const n of grp) if (n.str != null && n.str < tun.length) (fix || (fix = {}))[n.p] = n.str;
    const fr = Notation.fretsFor(ps, tun, hand, fix);
    const used = new Set();
    for (const n of grp) {
      const q = fr.find((x) => tun[x.si] + x.f === n.p && !used.has(x.si));
      if (q) { used.add(q.si); n.si = q.si; n.f = q.f; maxF = Math.max(maxF, q.f); } else { n.si = null; n.mine = false; } // 弦が足りない音は、伴奏で鳴らす
    }
    const nz = fr.filter((q) => q.f > 0);
    if (nz.length) hand = nz.reduce((a, q) => a + q.f, 0) / nz.length;
    i = j;
  }
  FN.gtNf = clamp(maxF + 2, 12, 19);
  FN.gtMaxF = maxF;
  FN.gtKey = null;
}
// 音の高さ → 弦とフレット（タッチした所・いま弾く音・弾きやすい所の順）
function fnGtWhere(p) {
  const t = FN.gtTouch && FN.gtTouch.get(p);
  if (t) return t;
  let best = null;
  for (const n of FN.notes) {
    if (n.ts > FN.S + 1.5 * FN.speed) break;
    if (n.si == null || n.p !== p || n.ts < FN.S - 1.5 * FN.speed) continue;
    if (!best || Math.abs(n.ts - FN.S) < Math.abs(best.ts - FN.S)) best = n;
  }
  if (best) return { si: best.si, f: best.f };
  const q = Notation.fretsFor([p], FN.gtTun, 2)[0];
  return q || null;
}
function fnGtPos(p) {
  const G = FN.geo;
  if (!G || !G.gt) return null;
  const w = fnGtWhere(p);
  if (!w) return { x: G.gt.fall ? G.W / 2 : G.gt.hx, y: G.top / 2 };
  if (G.gt.fall) return { x: G.gt.fretX(w.f), y: G.gt.fbY(w.si), si: w.si, f: w.f };
  return { x: G.gt.hx, y: G.gt.rowY(w.si), si: w.si, f: w.f };
}
// マイクで聞こえた音：オクターブちがいでも、弾く音と同じ音名ならそちらにする
function fnGtSnap(m) {
  const want = [];
  if (FN.mode === 'wait') { const g = FN.groups[FN.gi]; if (g) want.push(...g.ps); }
  else for (const n of FN.notes) { if (n.ts > FN.S + 0.4 * FN.speed) break; if (n.mine && n.hit === null && n.ts > FN.S - 0.4 * FN.speed) want.push(n.p); }
  let best = null;
  for (const c of want) if (((c - m) % 12 + 12) % 12 === 0 && Math.abs(c - m) <= 24 && (best == null || Math.abs(c - m) < Math.abs(best - m))) best = c;
  return best != null ? best : m;
}
function fnGtMic(on) {
  if (!on) { if (FN.mic) micStop(); FN.mic = false; FN.micP = null; if (FN.micOn != null) fnRelease(FN.micOn); FN.micOn = null; fnUI(); return; }
  micStart((type, m) => {
    if (!FN.open) return;
    if (type === 'frame') { FN.micP = m; return; }
    if (type === 'on') { if (FN.micOn != null) fnRelease(FN.micOn); const q = fnGtSnap(m); FN.micOn = q; fnPress(q, true); }
    else if (type === 'off') { if (FN.micOn != null) fnRelease(FN.micOn); FN.micOn = null; }
  }).then((ok) => { FN.mic = !!ok; if (ok) toast('ギターを弾いてみてね。1音ずつ聞きとります（和音は、どれか1音が聞こえたらOK）'); fnUI(); });
}
// 指板のタッチ → 音の高さ
function fnGtKeyAt(x, y) {
  const G = FN.geo;
  if (!G || !G.gt || y < G.top) return null;
  const T = G.gt;
  const ns = FN.gtTun.length;
  let si = null, bd = 1e9;
  for (let s = 0; s < ns; s++) { const d = Math.abs(T.fbY(s) - y); if (d < bd) { bd = d; si = s; } }
  if (si == null || bd > T.sg) return null;
  let f = 0;
  if (x >= T.fx0) { f = T.nf; for (let k = 1; k <= T.nf; k++) if (x < T.xf(k)) { f = k; break; } }
  const p = FN.gtTun[si] + f;
  (FN.gtTouch || (FN.gtTouch = new Map())).set(p, { si, f });
  return p;
}

/* ---------- 指板の絵（重くならないように、絵にしてとっておく） ---------- */
function fnGtBoard(W, H, top, fbH, T, dpr) {
  const key = [W, H, dpr, FN.gtTun.join(','), T.nf, T.fall].join('|');
  if (FN.gtKey === key && FN.gtCache) return FN.gtCache;
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); return [c, g]; };
  const ns = FN.gtTun.length;
  // 上：流れてくる所の背景
  const [bg, b] = mk(W, top);
  let gr = b.createLinearGradient(0, 0, 0, top);
  gr.addColorStop(0, '#0d0f1c'); gr.addColorStop(1, '#181b30');
  b.fillStyle = gr; b.fillRect(0, 0, W, top);
  if (T.fall) {
    // 上から降ってくる：フレットごとの通り道
    b.fillStyle = 'rgba(255,255,255,.025)'; b.fillRect(T.fx0 - 36, 0, 36, top);
    for (let f = 1; f <= T.nf; f++) {
      if ([3, 5, 7, 9, 12, 15, 17].includes(f)) { b.fillStyle = 'rgba(255,255,255,.035)'; b.fillRect(T.xf(f - 1), 0, T.xf(f) - T.xf(f - 1), top); }
      b.fillStyle = 'rgba(180,190,230,.08)'; b.fillRect(Math.round(T.xf(f)), 0, 1, top);
    }
    b.fillStyle = 'rgba(233,226,207,.12)'; b.fillRect(T.fx0 - 3, 0, 2, top);
  } else b.fillStyle = 'rgba(255,255,255,.03)', b.fillRect(0, 0, T.hx, top);
  for (let s = 0; s < (T.fall ? 0 : ns); s++) {
    const y = T.rowY(s);
    const col = fnGtCol(s);
    b.fillStyle = fnRgba(col, 0.07); b.fillRect(0, y - T.gap / 2 + 2, W, T.gap - 4);
    const th = 0.8 + (1 - s / Math.max(1, ns - 1)) * 1.6;
    b.fillStyle = 'rgba(210,215,230,.55)'; b.fillRect(0, y - th / 2, W, th);
    // 弦の名前
    b.font = 'bold 12px "Doremi UI", sans-serif'; b.textBaseline = 'middle'; b.textAlign = 'left';
    b.fillStyle = col; b.fillText(`${ns - s}`, 6, y);
    b.fillStyle = 'rgba(255,255,255,.5)'; b.font = '10px "Doremi UI", sans-serif'; b.fillText(FN_DOREMI[FN.gtTun[s] % 12], 18, y);
  }
  // 下：指板
  const [fb, c] = mk(W, fbH);
  c.fillStyle = '#120c08'; c.fillRect(0, 0, W, fbH);
  const y0 = T.fbY(ns - 1) - T.sg / 2, y1 = T.fbY(0) + T.sg / 2;
  const wood = c.createLinearGradient(0, y0 - top, 0, y1 - top);
  wood.addColorStop(0, '#3b2414'); wood.addColorStop(0.5, '#4d3019'); wood.addColorStop(1, '#2e1b0e');
  c.fillStyle = wood; c.fillRect(T.fx0, y0 - top, T.xf(T.nf) - T.fx0 + 6, y1 - y0);
  // 木目
  c.globalAlpha = 0.12; c.strokeStyle = '#000';
  for (let i = 0; i < 14; i++) { const yy = y0 - top + ((i * 37) % 100) / 100 * (y1 - y0); c.beginPath(); c.moveTo(T.fx0, yy); c.bezierCurveTo(W * 0.3, yy + 3, W * 0.6, yy - 3, W, yy + 1); c.stroke(); }
  c.globalAlpha = 1;
  // ポジションマーク
  const midY = (y0 + y1) / 2 - top;
  const dot = (f, yy) => { const x = (T.xf(f - 1) + T.xf(f)) / 2; c.fillStyle = 'rgba(235,225,205,.75)'; c.beginPath(); c.arc(x, yy, Math.min(6, T.sg * 0.28), 0, Math.PI * 2); c.fill(); };
  for (const f of [3, 5, 7, 9, 15, 17]) if (f <= T.nf) dot(f, midY);
  if (12 <= T.nf) { dot(12, midY - (y1 - y0) * 0.22); dot(12, midY + (y1 - y0) * 0.22); }
  // フレット
  for (let f = 1; f <= T.nf; f++) {
    const x = T.xf(f);
    c.fillStyle = '#8d939c'; c.fillRect(x - 1.5, y0 - top, 3, y1 - y0);
    c.fillStyle = 'rgba(255,255,255,.55)'; c.fillRect(x - 0.5, y0 - top, 1, y1 - y0);
  }
  // ナット
  c.fillStyle = '#e9e2cf'; c.fillRect(T.fx0 - 5, y0 - top - 2, 5, y1 - y0 + 4);
  // フレットの番号
  c.fillStyle = 'rgba(255,255,255,.45)'; c.font = '10px "Doremi UI", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'top';
  for (let f = 1; f <= T.nf; f++) if ([1, 3, 5, 7, 9, 12, 15, 17, 19].includes(f)) c.fillText(String(f), (T.xf(f - 1) + T.xf(f)) / 2, y1 - top + 3);
  c.fillText('開放', T.fx0 - 18, y1 - top + 3);
  // 弦
  for (let s = 0; s < ns; s++) {
    const yy = T.fbY(s) - top;
    const th = 0.8 + (1 - s / Math.max(1, ns - 1)) * 1.8;
    c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(0, yy + 1, W, th);
    const sg2 = c.createLinearGradient(0, yy - th / 2, 0, yy + th / 2);
    sg2.addColorStop(0, '#f4f1ea'); sg2.addColorStop(1, s < ns / 2 ? '#a5875c' : '#9aa0a8');
    c.fillStyle = sg2; c.fillRect(0, yy - th / 2, W, th);
    c.fillStyle = fnGtCol(s); c.font = 'bold 11px "Doremi UI", sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillText(`${ns - s}`, 4, yy);
  }
  // ふちの影
  gr = c.createLinearGradient(0, 0, 0, 10); gr.addColorStop(0, 'rgba(0,0,0,.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = gr; c.fillRect(0, 0, W, 10);
  FN.gtKey = key;
  FN.gtCache = { bg, fb };
  return FN.gtCache;
}

/* ---------- 描く ---------- */
function fnGtDraw(cv, g, W, H) {
  const ns = FN.gtTun.length;
  const fall = FN.gtView !== 'tab'; // 上から降ってくる（ふつう）／横に流れる（TAB譜のよう）
  const fbH = Math.round(fall ? clamp(H * 0.38, 130, 280) : clamp(H * 0.3, 100, 210));
  const top = H - fbH;
  const hx = Math.round(clamp(W * 0.16, 64, 150));
  const pad = 22;
  const gap = (top - pad - 16) / ns;
  const rowY = (si) => pad + (ns - 1 - si + 0.5) * gap;
  const sg = (fbH - 26) / ns;
  const fbY = (si) => top + 8 + (ns - 1 - si + 0.5) * sg;
  const fx0 = 44, fx1 = W - 8;
  const nf = W < 600 ? clamp((FN.gtMaxF || 5) + 2, 7, FN.gtNf || 12) : FN.gtNf || 12; // せまい画面は、使うフレットまで大きく
  const Lsc = (fx1 - fx0) / (1 - Math.pow(2, -nf / 12));
  const xf = (f) => fx0 + Lsc * (1 - Math.pow(2, -f / 12));
  const fretX = (f) => (f === 0 ? fx0 - 18 : (xf(f - 1) + xf(f)) / 2);
  const T = { hx, gap, rowY, sg, fbY, fx0, nf, xf, fretX, fall };
  FN.geo = { W, H, kbH: fbH, top, gt: T };
  const C = fnGtBoard(W, H, top, fbH, T, Math.min(2, devicePixelRatio || 1));
  const now = performance.now();
  const dt = Math.min(0.05, (now - (FN.pLast || now)) / 1000);
  FN.pLast = now;
  FN.ft = FN.ft == null ? 16 : FN.ft * 0.95 + dt * 1000 * 0.05;
  if (!FN.lite && FN.ft > 30) { FN.liteN = (FN.liteN || 0) + 1; if (FN.liteN > 90) FN.lite = true; } else FN.liteN = 0;
  g.drawImage(C.bg, 0, 0, W, top);
  g.drawImage(C.fb, 0, top, W, fbH);
  const free = FN.mode === 'free';
  const pps = (W - hx) / (FN.win * FN.speed);
  const S = FN.S;
  const xOf = (s) => hx + (s - S) * pps;
  const pulse = 0.5 + 0.5 * Math.sin(now / 160);
  const lit = new Map(); // 指板で光らせる所 "si:f" → 色
  const tw = FN.fx && !FN.lite;
  const nextG = FN.mode === 'wait' ? FN.groups[FN.gi] : null;
  let r, nextTs = null;
  if (fall) ({ r, nextTs } = fnGtFall(g, W, top, T, S, now, pulse, nextG, lit, free, tw));
  else {
  // 小節の線
  if (!free && FN.barS) {
    g.font = '11px "Doremi UI", sans-serif'; g.textBaseline = 'top'; g.textAlign = 'left';
    for (let k = 0; k < FN.barS.length - 1; k++) {
      const x = xOf(FN.barS[k]);
      if (x > W) break;
      if (x < hx - 30) continue;
      g.fillStyle = 'rgba(170,190,255,.16)'; g.fillRect(Math.round(x), pad - 6, 1, top - pad);
      g.fillStyle = 'rgba(200,210,255,.45)'; g.fillText(String(fnBarName(k)), x + 3, 4);
    }
  }
  // 弾く所の線
  g.save();
  g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(hx - 14, pad - 8, 28, top - pad - 4);
  g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(hx - 1, pad - 8, 2, top - pad - 4);
  for (let s = 0; s < ns; s++) { g.strokeStyle = fnRgba(fnGtCol(s), 0.7); g.lineWidth = 2; g.beginPath(); g.arc(hx, rowY(s), Math.min(16, gap * 0.38), 0, Math.PI * 2); g.stroke(); }
  g.restore(); g.lineWidth = 1;
  // 流れてくる音
  r = Math.max(7, Math.min(17, gap * 0.38));
  const chords = new Map();
  for (const n of FN.notes) {
    if (n.ts > S + FN.win * FN.speed + 0.1) break;
    if (n.te < S - 0.6) continue;
    if (n.si == null) { if (n.rec || n.ghost) { const q = Notation.fretsFor([n.p], FN.gtTun, 2)[0]; if (!q) continue; n.si = q.si; n.f = q.f; } else continue; }
    const y = rowY(n.si);
    const xh = xOf(n.ts), xt = Math.min(W + 20, xOf(n.te));
    const col = n.rec ? FN_COL.x : fnGtCol(n.si);
    const show = n.mine || FN.mode === 'listen';
    const sounding = n.ts <= S && n.te > S;
    if (!n.ghost && sounding) lit.set(n.si + ':' + n.f, n.hit === true ? '#ffd43b' : show ? col : '#9aa3b8');
    if (!n.ghost && show && n.ts > S && nextTs == null && n.hit === null) nextTs = n.ts;
    // のこっている音（伸ばす線）
    const x0 = Math.max(hx, xh);
    if (xt > x0 + 2) {
      g.globalAlpha = n.ghost ? 0.3 : show ? (n.hit === false ? 0.25 : 0.55) : 0.2;
      g.fillStyle = n.hit === true ? '#ffc933' : col;
      pjRound(g, x0, y - r * 0.32, xt - x0, r * 0.64, r * 0.32); g.fill();
      g.globalAlpha = 1;
    }
    if (xh < hx - 40) continue;
    const a = xh < hx ? clamp(1 - (hx - xh) / 40, 0, 1) : 1;
    if (n.ghost) { g.globalAlpha = 0.6 * a; g.strokeStyle = col; g.lineWidth = 1.5; g.setLineDash([3, 3]); g.beginPath(); g.arc(xh, y, r, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); g.lineWidth = 1; g.globalAlpha = 1; continue; }
    if (show && !n.rec) { const ck = Math.round(n.ts * 100); const c0 = chords.get(ck); if (c0) { c0.y0 = Math.min(c0.y0, y); c0.y1 = Math.max(c0.y1, y); c0.n++; } else chords.set(ck, { x: xh, y0: y, y1: y, n: 1, a }); }
    const fill = n.hit === true ? '#ffc933' : show ? col : '#59607a';
    g.globalAlpha = (show ? (n.hit === false ? 0.3 : 1) : 0.35) * a;
    if (show && Math.abs(xh - hx) < r * 1.5 && !FN.lite) { g.save(); g.shadowBlur = 18; g.shadowColor = fill; g.fillStyle = fill; g.beginPath(); g.arc(xh, y, r, 0, Math.PI * 2); g.fill(); g.restore(); }
    // 石（まるい音）
    const gr = g.createRadialGradient(xh - r * 0.35, y - r * 0.4, r * 0.1, xh, y, r);
    gr.addColorStop(0, fnLight(fill.length === 7 ? fill : '#59607a', 0.55)); gr.addColorStop(1, fill);
    g.fillStyle = gr; g.beginPath(); g.arc(xh, y, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1.5; g.stroke(); g.lineWidth = 1;
    // 待っている音：ふちが光る
    if (nextG && nextG.notes.includes(n)) { g.strokeStyle = `rgba(255,255,255,${0.5 + pulse * 0.5})`; g.lineWidth = 2.5; g.beginPath(); g.arc(xh, y, r + 3 + pulse * 2, 0, Math.PI * 2); g.stroke(); g.lineWidth = 1; }
    // フレットの番号
    g.font = `bold ${Math.round(r * 1.05)}px "Doremi UI", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.6)'; g.strokeText(String(n.f), xh, y + 1);
    g.fillStyle = '#fff'; g.fillText(String(n.f), xh, y + 1); g.lineWidth = 1;
    if (FN.doremi && show && r >= 10) { g.font = '10px "Doremi UI", sans-serif'; g.fillStyle = 'rgba(255,255,255,.75)'; g.fillText(FN_DOREMI[n.p % 12], xh, y - r - 6); }
    if (tw && n.hit !== false && show && Math.sin(now / 300 + n.ts * 7) > 0.97) { g.fillStyle = '#fff'; fnStar(g, xh + r * 0.4, y - r * 0.4, 5); }
    g.globalAlpha = 1; g.textAlign = 'left';
  }
  // 和音：いっしょに弾く音を、たての線でつなぐ
  for (const c of chords.values()) if (c.n > 1) { g.globalAlpha = 0.5 * c.a; g.fillStyle = '#fff'; g.fillRect(c.x - 1, c.y0, 2, c.y1 - c.y0); g.globalAlpha = 1; }
  // じゆうに弾く：弾いた音が右へ流れていく
  if (free) {
    const sp = 140;
    for (const q of FN.rib) {
      if (q.si == null) continue;
      const y = rowY(q.si);
      const xa = hx + (now - q.at) / 1000 * sp, xb = q.end == null ? hx : hx + (now - q.end) / 1000 * sp;
      if (xb > W) continue;
      const col = fnGtCol(q.si);
      g.globalAlpha = 0.85; g.fillStyle = col; pjRound(g, xb, y - r * 0.45, Math.max(4, xa - xb), r * 0.9, r * 0.45); g.fill();
      g.globalAlpha = 1; g.font = `bold ${Math.round(r * 0.9)}px "Doremi UI", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(String(q.f), xa - r * 0.5, y + 1); g.textAlign = 'left';
    }
    FN.rib = FN.rib.filter((q) => q.end == null || hx + (now - q.end) / 1000 * sp < W);
  }
  }
  // 指板：次に押さえる所（うすい丸）
  if (!free && !fall && FN.mode !== 'listen') {
    const ng = FN.mode === 'wait' ? nextG : null;
    const list = ng ? ng.notes : nextTs != null && nextTs - S < 1.5 * FN.speed ? FN.notes.filter((n) => n.mine && Math.abs(n.ts - nextTs) < 0.03 && n.si != null) : [];
    for (const n of list) {
      if (lit.has(n.si + ':' + n.f)) continue;
      const x = fretX(n.f), y = fbY(n.si);
      g.strokeStyle = fnGtCol(n.si); g.lineWidth = 2.5; g.globalAlpha = 0.6 + pulse * 0.4;
      g.beginPath(); g.arc(x, y, Math.min(11, sg * 0.45), 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 1; g.lineWidth = 1;
    }
  }
  if (free && FN.lock !== 'off') fnGtLockDots(g, T, ns, sg);
  // 指板：いま鳴っている所
  g.save(); g.globalCompositeOperation = 'lighter';
  for (const [k, col] of lit) {
    const [si, f] = k.split(':').map(Number);
    const x = fretX(f), y = fbY(si);
    g.globalAlpha = 0.35; g.fillStyle = col; g.fillRect(f === 0 ? 0 : xf(f - 1), y - 2, f === 0 ? fx0 : xf(f) - xf(f - 1), 4);
    g.globalAlpha = 1;
    if (FN.fx && Math.random() < (FN.lite ? 0.2 : 0.6)) fnSpark(x, y, col, 1, 0.5);
  }
  g.restore();
  for (const [k, col] of lit) {
    const [si, f] = k.split(':').map(Number);
    const x = fretX(f), y = fbY(si), rr = Math.min(11, sg * 0.45);
    if (!FN.lite) { g.save(); g.shadowBlur = 14; g.shadowColor = col; g.fillStyle = col; g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill(); g.restore(); }
    g.fillStyle = col; g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.5; g.stroke(); g.lineWidth = 1;
    g.font = `bold ${Math.round(rr * 1.1)}px "Doremi UI", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(String(f), x, y + 1); g.textAlign = 'left';
  }
  // 指板：じぶんが弾いている所（白い輪）
  for (const p of FN.down.keys()) {
    const w = fnGtWhere(p);
    if (!w) continue;
    const x = fretX(w.f), y = fbY(w.si);
    g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, Math.min(13, sg * 0.52), 0, Math.PI * 2); g.stroke(); g.lineWidth = 1;
    // 弾く所の線の上も光らせる
    if (!fall) { g.fillStyle = fnRgba(fnGtCol(w.si), 0.45); g.beginPath(); g.arc(hx, rowY(w.si), r + 4, 0, Math.PI * 2); g.fill(); }
    if (free) { g.fillStyle = 'rgba(255,255,255,.8)'; g.font = 'bold 12px "Doremi UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText(`${ns - w.si}弦 ${w.f}フレット（${FN_DOREMI[p % 12]}）`, clamp(x, 70, W - 70), top - 2); g.textAlign = 'left'; }
  }
  // キラキラ
  g.save(); g.globalCompositeOperation = 'lighter';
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
    if (!f.txt) continue;
    const a = (now - f.at) / 900;
    const pos = f.big ? null : fnGtPos(f.p);
    g.globalAlpha = 1 - a;
    g.font = `bold ${f.big ? 26 : 16}px "Doremi UI", sans-serif`; g.textAlign = f.big || fall ? 'center' : 'left'; g.textBaseline = 'middle';
    const tx = f.big ? W / 2 : fall ? clamp(pos ? pos.x : W / 2, 50, W - 50) : hx + r + 8, ty = f.big ? top * 0.45 - a * 30 : fall ? top - 18 - a * 34 : (pos ? pos.y : top / 2) - a * 24;
    g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.55)'; g.strokeText(f.txt, tx, ty);
    g.fillStyle = f.col; g.fillText(f.txt, tx, ty);
    g.textAlign = 'left'; g.globalAlpha = 1; g.lineWidth = 1;
  }
  // まちがえたとき：弾く所の線が赤く光る
  const bad = FN.flash.find((f) => !f.txt && now - f.at < 300);
  if (bad) { g.fillStyle = `rgba(229,72,77,${0.35 * (1 - (now - bad.at) / 300)})`; if (fall) g.fillRect(0, top, W, fbH); else g.fillRect(hx - 14, pad - 8, 28, top - pad - 4); }
  // マイク：聞こえている音
  if (FN.mic) {
    const m = FN.micP;
    g.font = '12px "Doremi UI", sans-serif'; g.textAlign = 'right'; g.textBaseline = 'top';
    g.fillStyle = m == null ? 'rgba(255,255,255,.45)' : '#8fe3a0';
    g.fillText(m == null ? '🎤 聞いています…' : `🎤 ${FN_DOREMI[((Math.round(m) % 12) + 12) % 12]}${Math.floor(Math.round(m) / 12) - 1}`, W - 8, 4);
    g.textAlign = 'left';
  }
  // 文字
  if (FN.mode === 'wait' && !FN.paused && FN.gi < FN.groups.length && FN.S >= FN.groups[FN.gi].ts - 0.001) {
    g.fillStyle = 'rgba(255,255,255,.85)'; g.font = 'bold 14px "Doremi UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top';
    g.fillText(FN.groups[FN.gi].notes.length > 1 ? '光っている所を弾いてね（和音はどれか1音でOK）' : '光っている所を弾いてね', fall ? W / 2 : (hx + W) / 2, 4); g.textAlign = 'left';
  }
  if (free && !FN.rib.length && !FN.down.size) {
    g.fillStyle = 'rgba(255,255,255,.75)'; g.font = 'bold 18px "Doremi UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('すきな所を弾いてみよう', (fall ? W : hx + W) / 2, top / 2 - 10);
    g.font = '13px "Doremi UI", sans-serif'; g.fillStyle = 'rgba(255,255,255,.5)';
    g.fillText('下の指板をタッチ・「🎤 マイク」で本物のギター', (fall ? W : hx + W) / 2, top / 2 + 16);
    g.textAlign = 'left';
  } else if (FN.paused && !FN.done && !free) {
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, 0, W, top);
    g.fillStyle = '#fff'; g.font = 'bold 18px "Doremi UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(FN.mode === 'listen' ? '▶ を押すと、お手本が始まります' : '▶ を押すか、ギターを弾くと始まります', W / 2, top / 2 - 10);
    g.font = '13px "Doremi UI", sans-serif'; g.fillStyle = 'rgba(255,255,255,.7)';
    g.fillText(FN.mode === 'listen' ? '数字は「何フレットを押さえるか」です（0＝押さえない）' : FN.mic ? 'マイクで聞いています。本物のギターで弾いてね' : '下の指板をタッチ、または「🎤 マイク」で本物のギター', W / 2, top / 2 + 16);
    if (FN.gtOct) { g.fillStyle = 'rgba(255,215,120,.8)'; g.fillText('ギターで出ない高さの音は、オクターブを変えています', W / 2, top / 2 + 36); }
    g.textAlign = 'left';
  }
  const pr = free ? 0 : clamp((FN.S - FN.startS) / Math.max(0.1, FN.endS - FN.startS), 0, 1);
  const bar = $('#dlgFall .fnprog i');
  if (bar) bar.style.width = (pr * 100).toFixed(1) + '%';
}

// 上から降ってくる見せ方：音がフレットの上の、うすいゴールに向かって落ちてくる
function fnGtFall(g, W, top, T, S, now, pulse, nextG, lit, free, tw) {
  const ns = FN.gtTun.length;
  const r = clamp(T.sg * 0.5, 7, 15);
  const span = FN.win * FN.speed;
  const pps = top / span;
  const yOf = (n, t) => T.fbY(n.si) - (t - S) * pps;
  let nextTs = null;
  // 小節の線（1弦のゴールの高さを基準に）
  if (!free && FN.barS) {
    const y0 = T.fbY(ns - 1);
    g.font = '11px "Doremi UI", sans-serif'; g.textBaseline = 'bottom'; g.textAlign = 'left';
    for (let k = 0; k < FN.barS.length - 1; k++) {
      const y = y0 - (FN.barS[k] - S) * pps;
      if (y < 0) break;
      if (y > top) continue;
      g.fillStyle = 'rgba(170,190,255,.14)'; g.fillRect(0, Math.round(y), W, 1);
      g.fillStyle = 'rgba(200,210,255,.4)'; g.fillText(String(fnBarName(k)), 4, y - 2);
    }
  }
  const vis = [];
  for (const n of FN.notes) {
    if (n.ts > S + span + 0.1) break;
    if (n.te < S - 0.3) continue;
    if (n.si == null) { if (n.rec || n.ghost) { const q = Notation.fretsFor([n.p], FN.gtTun, 2)[0]; if (!q) continue; n.si = q.si; n.f = q.f; } else continue; }
    vis.push(n);
  }
  // うすいゴール（近づくほど、こくなる）
  const goals = new Map();
  for (const n of vis) {
    const show = n.mine || FN.mode === 'listen';
    if (n.ghost || n.rec || !show || n.ts <= S - 0.02 || n.hit !== null) continue;
    const k = n.si + ':' + n.f, a = 0.14 + 0.5 * clamp(1 - (n.ts - S) / span, 0, 1);
    if (!goals.has(k) || goals.get(k).a < a) goals.set(k, { n, a });
  }
  for (const { n, a } of goals.values()) {
    const x = T.fretX(n.f), y = T.fbY(n.si), col = fnGtCol(n.si);
    g.globalAlpha = a * 0.55; g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    g.globalAlpha = Math.min(1, a * 1.3); g.strokeStyle = col; g.lineWidth = 2; g.setLineDash([4, 3]); g.beginPath(); g.arc(x, y, r + 1, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); g.lineWidth = 1;
    g.globalAlpha = a; g.fillStyle = '#fff'; g.font = `bold ${Math.round(r)}px "Doremi UI", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n.f), x, y + 1);
    g.globalAlpha = 1; g.textAlign = 'left';
  }
  // 降ってくる音
  const chords = new Map();
  for (const n of vis) {
    const x = T.fretX(n.f), gy = T.fbY(n.si);
    const yh = yOf(n, n.ts), yt = Math.max(-10, yOf(n, n.te));
    const col = n.rec ? FN_COL.x : fnGtCol(n.si);
    const show = n.mine || FN.mode === 'listen';
    const sounding = n.ts <= S && n.te > S;
    if (!n.ghost && sounding) lit.set(n.si + ':' + n.f, n.hit === true ? '#ffd43b' : show ? col : '#9aa3b8');
    if (!n.ghost && show && n.ts > S && nextTs == null && n.hit === null) nextTs = n.ts;
    const yb = Math.min(yh, gy);
    // のばす線
    if (yb - yt > 2) {
      g.globalAlpha = n.ghost ? 0.3 : show ? (n.hit === false ? 0.25 : 0.55) : 0.2;
      g.fillStyle = n.hit === true ? '#ffc933' : col;
      pjRound(g, x - r * 0.32, yt, r * 0.64, yb - yt, r * 0.32); g.fill();
      g.globalAlpha = 1;
    }
    const a = yh > gy ? clamp(1 - (S - n.ts) / (0.25 * FN.speed), 0, 1) : 1; // ゴールに着いたら、すっと消える
    if (a <= 0) continue;
    if (n.ghost) { g.globalAlpha = 0.6 * a; g.strokeStyle = col; g.lineWidth = 1.5; g.setLineDash([3, 3]); g.beginPath(); g.arc(x, yb, r, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); g.lineWidth = 1; g.globalAlpha = 1; continue; }
    // ゴールまでの、うすい道
    if (show && yh < gy - r) { g.globalAlpha = 0.12; g.fillStyle = col; g.fillRect(x - 1, yh + r, 2, gy - yh - r * 2); g.globalAlpha = 1; }
    if (show && !n.rec) { const ck = Math.round(n.ts * 100); const c0 = chords.get(ck); if (c0) { c0.pts.push([x, yb]); } else chords.set(ck, { pts: [[x, yb]], a }); }
    const fill = n.hit === true ? '#ffc933' : show ? col : '#59607a';
    g.globalAlpha = (show ? (n.hit === false ? 0.3 : 1) : 0.35) * a;
    if (show && gy - yh < r * 2.5 && !FN.lite) { g.save(); g.shadowBlur = 18; g.shadowColor = fill; g.fillStyle = fill; g.beginPath(); g.arc(x, yb, r, 0, Math.PI * 2); g.fill(); g.restore(); }
    const gr = g.createRadialGradient(x - r * 0.35, yb - r * 0.4, r * 0.1, x, yb, r);
    gr.addColorStop(0, fnLight(fill.length === 7 ? fill : '#59607a', 0.55)); gr.addColorStop(1, fill);
    g.fillStyle = gr; g.beginPath(); g.arc(x, yb, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1.5; g.stroke(); g.lineWidth = 1;
    if (nextG && nextG.notes.includes(n)) { g.strokeStyle = `rgba(255,255,255,${0.5 + pulse * 0.5})`; g.lineWidth = 2.5; g.beginPath(); g.arc(x, yb, r + 3 + pulse * 2, 0, Math.PI * 2); g.stroke(); g.lineWidth = 1; }
    g.font = `bold ${Math.round(r * 1.05)}px "Doremi UI", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.6)'; g.strokeText(String(n.f), x, yb + 1);
    g.fillStyle = '#fff'; g.fillText(String(n.f), x, yb + 1); g.lineWidth = 1;
    if (FN.doremi && show && r >= 9 && yh < gy - r * 2) { g.font = '10px "Doremi UI", sans-serif'; g.fillStyle = 'rgba(255,255,255,.75)'; g.fillText(FN_DOREMI[n.p % 12], x, yb - r - 6); }
    if (tw && n.hit !== false && show && Math.sin(now / 300 + n.ts * 7) > 0.97) { g.fillStyle = '#fff'; fnStar(g, x + r * 0.4, yb - r * 0.4, 5); }
    g.globalAlpha = 1; g.textAlign = 'left';
  }
  // 和音：いっしょに弾く音を、線でつなぐ
  for (const c of chords.values()) {
    if (c.pts.length < 2) continue;
    c.pts.sort((p, q) => p[0] - q[0]);
    g.globalAlpha = 0.4 * c.a; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath();
    c.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke(); g.lineWidth = 1; g.globalAlpha = 1;
  }
  // じゆうに弾く：弾いた音が上へのぼっていく
  if (free) {
    const sp = 150;
    for (const q of FN.rib) {
      if (q.si == null) continue;
      const x = T.fretX(q.f), gy = T.fbY(q.si);
      const ya = gy - (now - q.at) / 1000 * sp, yb = q.end == null ? gy : gy - (now - q.end) / 1000 * sp;
      if (yb < -20) continue;
      const col = fnGtCol(q.si);
      g.globalAlpha = 0.85; g.fillStyle = col; pjRound(g, x - r * 0.45, ya, r * 0.9, Math.max(4, yb - ya), r * 0.45); g.fill();
      g.globalAlpha = 1; g.font = `bold ${Math.round(r * 0.9)}px "Doremi UI", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(String(q.f), x, ya + r * 0.5); g.textAlign = 'left';
    }
    FN.rib = FN.rib.filter((q) => q.end == null || T.fbY(q.si || 0) - (now - q.end) / 1000 * sp > -20);
  }
  return { r, nextTs };
}

// 音階ロック：指板の上に、音階の音の場所を出す（主音は金色）
function fnGtLockDots(g, T, ns, sg) {
  const set = fnLockSet(), tonic = ((song.key % 12) + 12) % 12;
  for (let si = 0; si < ns; si++) for (let f = 0; f <= T.nf; f++) {
    const pc = (FN.gtTun[si] + f) % 12;
    if (!set.has(pc)) continue;
    const x = T.fretX(f), y = T.fbY(si), r = Math.min(7, sg * 0.3);
    g.fillStyle = pc === tonic ? 'rgba(255,212,59,.9)' : 'rgba(255,255,255,.55)';
    g.beginPath(); g.arc(x, y, pc === tonic ? r : r * 0.7, 0, Math.PI * 2); g.fill();
  }
}

// メニューの「ギターで弾く」
for (const id of ['#btnFallGt', '#btnFallGtMenu']) { const b = $(id); if (b) b.onclick = () => { if (typeof closePops === 'function') closePops(); openFall('guitar'); }; }
