/* ============================================================
   オートメーション（Cubase のオートメーションのような、曲の途中で自動で変える線）
   ・曲全体の画面で、トラックの「A」を押すと、その下に線の段が出る
   ・線の上をクリックで点を足す・ドラッグで動かす・ダブルクリック（か消しゴム）で消す
   ・再生でも、書き出し（WAV・MP3）でも、その線のとおりに変わる
   ============================================================ */
const AUTO_KEYS = Object.keys(AUTO_DEF);
const autoAny = (ch) => !!(ch && ch.auto && Object.keys(ch.auto).length);
const autoHas = (ch, k) => !!(ch && ch.auto && ch.auto[k] && ch.auto[k].length);
function autoFirstKey(ch) { return AUTO_KEYS.find((k) => autoHas(ch, k)) || 'vol'; }
// いまのあたい（線がないときに使う、ミキサーのあたい）
function autoStatic(ch, k) {
  if (k === 'vol') return clamp(+ch.vol || 0, 0, 1.5);
  if (k === 'pan') return clamp(+ch.pan || 0, -1, 1);
  return chFx(ch)[k];
}
// 楽譜の位置 t（tick）での、線のあたい（点と点の間はまっすぐ）
function autoVal(ch, k, t) {
  const P = ch.auto && ch.auto[k];
  if (!P || !P.length) return null;
  if (t <= P[0].t) return P[0].v;
  const L = P[P.length - 1];
  if (t >= L.t) return L.v;
  let lo = 0, hi = P.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m].t <= t) lo = m; else hi = m; }
  const a = P[lo], b = P[hi];
  return b.t === a.t ? b.v : a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t);
}
// 通り道の、どの部品を動かすか
function autoParam(s, k) {
  if (!s) return null;
  if (k === 'vol') return s.in.gain;
  if (k === 'pan') return s.pan ? s.pan.pan : null;
  if (k === 'rev') return s.send.gain;
  if (k === 'hi') return s.hi.gain;
  return null;
}
const autoChannels = () => [...song.tracks, ...audioLanes()];
const isAudioLane = (ch) => audioLanes().includes(ch);

/* ---------- 再生中：25ミリ秒ごとに、いまの位置のあたいへ ---------- */
function autoLive() {
  const g = player.graph;
  if (!g || !g.strips) return;
  const pt = typeof playheadPlay === 'function' ? playheadPlay() : null;
  if (pt == null) return;
  const t = srcTick(Math.max(0, pt));
  const now = actx.currentTime;
  for (const ch of autoChannels()) {
    if (!autoAny(ch)) continue;
    const s = g.strips[ch.id];
    if (!s) continue;
    for (const k in ch.auto) {
      const prm = autoParam(s, k);
      if (!prm) continue;
      let v = autoVal(ch, k, t);
      if (v == null) continue;
      if (k === 'vol' && isAudioLane(ch) && !laneAudible(ch)) v = 0;
      prm.setTargetAtTime(v, now, 0.03);
    }
  }
}
/* ---------- 書き出し：線のとおりに、前もって予約する ---------- */
function autoOffline(graph, ra, rz, off) {
  if (!graph.strips) return;
  const step = 6; // 32分音符ごと
  for (const ch of autoChannels()) {
    if (!autoAny(ch)) continue;
    const s = graph.strips[ch.id];
    if (!s) continue;
    for (const k in ch.auto) {
      const prm = autoParam(s, k);
      if (!prm) continue;
      const at = (pt) => Math.max(0, 0.05 + absSec(pt) - off);
      let last = autoVal(ch, k, srcTick(ra));
      prm.setValueAtTime(last, 0);
      let lastPt = ra, pending = false;
      for (let pt = ra + step; pt <= rz; pt += step) {
        const v = autoVal(ch, k, srcTick(Math.min(pt, rz - 1)));
        if (Math.abs(v - last) < 1e-6) { pending = true; lastPt = pt; continue; }
        // 変わらない所のおわりに点を置いてから、変わる所へ
        if (pending) prm.linearRampToValueAtTime(last, at(lastPt));
        prm.linearRampToValueAtTime(v, at(pt));
        last = v; lastPt = pt; pending = false;
      }
    }
  }
}

/* ---------- 曲全体の画面：線の段 ---------- */
const AUTO_LAST = { p: null, at: 0 };
const AUTO_SNAP = 12; // 16分音符にそろえる（Shift で自由に）
function autoHeadHtml(row) {
  const k = PJ.auto[row.ch.id];
  const D = AUTO_DEF[k];
  return `<div class="pjhead pjahead" data-ar="${row.ch.id}" style="--tc:${row.color};height:${PJ_AH}px">
    <i class="stripe"></i>
    <select class="ak" aria-label="自動で変えるもの">${AUTO_KEYS.map((x) => `<option value="${x}" ${x === k ? 'selected' : ''}>${AUTO_DEF[x].name}${autoHas(row.ch, x) ? ' ●' : ''}</option>`).join('')}</select>
    <span class="aval muted small">${autoHas(row.ch, k) ? `${autoHas(row.ch, k) ? row.ch.auto[k].length : 0}つの点` : 'クリックで点を足す'}</span>
    <button class="mini aclr" type="button" title="この線を消す（ミキサーのあたいにもどる）" ${autoHas(row.ch, k) ? '' : 'disabled'}>消す</button>
    <small class="muted">${escapeHtml(D.name)}</small></div>`;
}
function autoHeadWire(box) {
  box.querySelectorAll('.pjahead').forEach((el) => {
    const ch = autoChannels().find((c) => c.id === el.dataset.ar);
    if (!ch) return;
    el.querySelector('.ak').onchange = (e) => { PJ.auto[ch.id] = e.target.value; pjRender(); };
    el.querySelector('.aclr').onclick = () => {
      const k = PJ.auto[ch.id];
      edit(() => { delete ch.auto[k]; if (!autoAny(ch)) delete ch.auto; }, AUTO_DEF[k].name + 'の線を消す');
      autoAfter(ch);
    };
  });
}
// 線の段の中の、あたい ↔ たての位置
function autoY(k, v, y) { const D = AUTO_DEF[k]; return y + 6 + (1 - (v - D.min) / (D.max - D.min)) * (PJ_AH - 12); }
function autoV(k, py, y) { const D = AUTO_DEF[k]; return clamp(D.min + (1 - (py - y - 6) / (PJ_AH - 12)) * (D.max - D.min), D.min, D.max); }
// 横の位置 → tick
function pjTX(x) { const T = clamp(x / PJ.bw, 0, song.bars); const b = Math.min(Math.floor(T), song.bars - 1); return Math.round(barStart(b) + (T - b) * barLen(b)); }
function autoFmt(k, v) {
  if (k === 'vol') return v <= 0.0005 ? '-∞dB' : (20 * Math.log10(v)).toFixed(1) + 'dB';
  if (k === 'pan') return Math.abs(v) < 0.01 ? 'まん中' : (v < 0 ? '左' : '右') + Math.round(Math.abs(v) * 100);
  if (k === 'rev') return Math.round(v * 100) + '%';
  return (v > 0 ? '+' : '') + v.toFixed(1) + 'dB';
}
function autoLaneDraw(g, row, k, y, W, sx) {
  const ch = row.ch;
  g.fillStyle = '#1a1c21';
  g.fillRect(0, y, W, PJ_AH);
  g.fillStyle = '#15171b';
  g.fillRect(0, y + PJ_AH - 1, W, 1);
  // まん中・0dB の目安の線
  const ref = k === 'vol' ? 1 : k === 'rev' ? null : 0;
  if (ref != null) { g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(0, Math.round(autoY(k, ref, y)), W, 1); }
  const P = (ch.auto && ch.auto[k]) || [];
  const col = row.color;
  if (!P.length) {
    // 線がないときは、ミキサーのあたいを点線で
    g.strokeStyle = 'rgba(255,255,255,.3)'; g.setLineDash([4, 4]);
    const yy = autoY(k, autoStatic(ch, k), y);
    g.beginPath(); g.moveTo(0, yy); g.lineTo(W, yy); g.stroke(); g.setLineDash([]);
    g.fillStyle = 'rgba(255,255,255,.35)'; g.font = '11px "Doremi UI", sans-serif'; g.textBaseline = 'bottom';
    g.fillText(`${AUTO_DEF[k].name}：${autoFmt(k, autoStatic(ch, k))}（線の上をクリックで点を足す）`, 8, yy - 3);
    return;
  }
  // ぬり
  const xs = P.map((p) => pjXT(p.t) - sx);
  g.beginPath();
  g.moveTo(0, autoY(k, P[0].v, y));
  P.forEach((p, i) => g.lineTo(xs[i], autoY(k, p.v, y)));
  g.lineTo(W, autoY(k, P[P.length - 1].v, y));
  g.lineTo(W, y + PJ_AH - 1); g.lineTo(0, y + PJ_AH - 1); g.closePath();
  g.globalAlpha = 0.18; g.fillStyle = col; g.fill(); g.globalAlpha = 1;
  // 線
  g.beginPath();
  g.moveTo(0, autoY(k, P[0].v, y));
  P.forEach((p, i) => g.lineTo(xs[i], autoY(k, p.v, y)));
  g.lineTo(W, autoY(k, P[P.length - 1].v, y));
  g.strokeStyle = col; g.lineWidth = 2; g.stroke(); g.lineWidth = 1;
  // 点
  const D = PJ.drag && PJ.drag.mode === 'auto' && PJ.drag.ch === ch ? PJ.drag : null;
  P.forEach((p, i) => {
    const x = xs[i];
    if (x < -8 || x > W + 8) return;
    const yy = autoY(k, p.v, y);
    const on = D && D.p === p;
    g.fillStyle = on ? '#fff' : col;
    g.strokeStyle = '#0d0f14';
    g.beginPath(); g.arc(x, yy, on ? 5.5 : 4, 0, Math.PI * 2); g.fill(); g.stroke();
    if (on) {
      g.fillStyle = '#fff'; g.font = 'bold 11px "Doremi UI", sans-serif'; g.textBaseline = 'bottom';
      const b = barOf(p.t);
      g.fillText(`${autoFmt(k, p.v)}・${b + 1}小節`, Math.min(x + 8, W - 120), Math.max(y + 14, yy - 4));
    }
  });
  // 再生中の、いまのあたい
  if (player.on) {
    const t = playheadTick();
    if (t != null) { const v = autoVal(ch, k, t); const x = pjXT(t) - sx; g.fillStyle = '#ff4d4f'; g.beginPath(); g.arc(x, autoY(k, v, y), 3.5, 0, Math.PI * 2); g.fill(); }
  }
}
function autoPtHit(ch, k, pt, ay) {
  const P = (ch.auto && ch.auto[k]) || [];
  let best = null, bd = 9;
  for (const p of P) { const d = Math.hypot(pjXT(p.t) - pt.cx, autoY(k, p.v, ay) - pt.cy); if (d < bd) { bd = d; best = p; } }
  return best;
}
function autoLaneDown(e, row, pt, r) {
  const ch = row.ch;
  if (row.kind === 't' && locked(ch)) return toast(`「${ch.name}」はロックされています`);
  const G = pjGeo()[r];
  const k = G.ak, ay = G.ay;
  const view = $('#dlgProj .pjview');
  const snap = snapshot();
  let p = autoPtHit(ch, k, pt, ay);
  // 消す：消しゴム・Alt・ダブルクリック（同じ点を0.4秒以内にもう一度）
  const dbl = p && AUTO_LAST.p === p && performance.now() - AUTO_LAST.at < 400;
  AUTO_LAST.p = p; AUTO_LAST.at = performance.now();
  if (p && (PJ.tool === 'erase' || e.altKey || dbl)) {
    AUTO_LAST.p = null;
    ch.auto[k].splice(ch.auto[k].indexOf(p), 1);
    if (!ch.auto[k].length) delete ch.auto[k];
    if (!autoAny(ch)) delete ch.auto;
    pushUndo(snap, AUTO_DEF[k].name + 'の点を消す'); updateUndoButtons();
    autoAfter(ch);
    return;
  }
  if (PJ.tool === 'erase') return;
  if (!p) {
    // はじめての点：線がないときは、ミキサーのあたいから
    const t = e.shiftKey ? pjTX(pt.cx) : Math.round(pjTX(pt.cx) / AUTO_SNAP) * AUTO_SNAP;
    p = { t: Math.max(0, t), v: autoV(k, pt.cy, ay) };
    if (!ch.auto) ch.auto = {};
    if (!ch.auto[k]) ch.auto[k] = [];
    ch.auto[k].push(p);
    ch.auto[k].sort((a, b) => a.t - b.t);
  }
  PJ.drag = { mode: 'auto', ch, k, ay, p, snap, x: e.clientX, y: e.clientY, moved: true, t0: p.t, v0: p.v, cx0: pt.cx, cy0: pt.cy };
  view.setPointerCapture(e.pointerId);
  autoRefresh(ch);
}
function autoLaneMove(e, pt) {
  const D = PJ.drag;
  const P = D.ch.auto[D.k];
  const i = P.indexOf(D.p);
  // となりの点はこえない
  const lo = i > 0 ? P[i - 1].t : 0, hi = i < P.length - 1 ? P[i + 1].t : totalTicks();
  let t = pjTX(D.cx0 + (pt.cx - D.cx0)) ;
  if (!e.shiftKey) t = Math.round(t / AUTO_SNAP) * AUTO_SNAP;
  D.p.t = clamp(t, lo, hi);
  D.p.v = autoV(D.k, pt.cy, D.ay);
  // まん中・0dB に吸いつける
  const ref = D.k === 'vol' ? 1 : D.k === 'pan' || D.k === 'hi' ? 0 : null;
  if (ref != null && !e.shiftKey && Math.abs(autoY(D.k, D.p.v, D.ay) - autoY(D.k, ref, D.ay)) < 4) D.p.v = ref;
  D.p.v = Math.round(D.p.v * 1000) / 1000;
  autoRefresh(D.ch);
}
function autoLaneUp(D) {
  if (snapshot() !== D.snap) { pushUndo(D.snap, AUTO_DEF[D.k].name + 'の線'); updateUndoButtons(); }
  autoAfter(D.ch);
}
function autoRefresh(ch) {
  pjDraw();
  // 止まっているときも、いまの位置のあたいをすぐ聞けるように
  if (player.on) autoLive();
}
function autoAfter(ch) {
  version++;
  autosaveSoon();
  // 明るさの線をはじめて引いたときは、音質の部品をつなぎなおす
  const s = player.graph && player.graph.strips && player.graph.strips[ch.id];
  if (s) { const f = !!(ch.auto && ch.auto.hi); if (s.forceEq !== f) { s.forceEq = f; stripApply(s, chFx(ch), false); } if (!autoHas(ch, 'vol') && typeof mixLiveAll === 'function') mixLiveAll(); }
  pjRender();
}
