/* ============================================================
   ピアノで弾く：練習の道具
   ・苦手な所だけ練習（弾いたあと、小節ごとに○×の地図。おした小節だけをくり返す）
   ・だんだん速く（うまく弾けたら 5% ずつ速く）
   ・指番号（楽譜の指番号。なければ、5本の指でとどくように自動でつける）
   ・楽譜といっしょに見る（上に楽譜。いまの場所に線）
   ・じぶんの演奏を聞き返す（お手本といっしょにも）
   ・手の位置ガイド（つぎに手をおく所を、鍵盤の上にうっすら）
   ============================================================ */
const FN_WI = [0, 0.5, 1, 1.5, 2, 3, 3.5, 4, 4.5, 5, 5.5, 6];
const fnWi = (p) => Math.floor(p / 12) * 7 + FN_WI[((p % 12) + 12) % 12]; // 白鍵でかぞえた位置（黒鍵は .5）
const fnWiKey = (w) => Math.floor(w / 7) * 12 + [0, 2, 4, 5, 7, 9, 11][((w % 7) + 7) % 7];

/* ---------- 指番号 ---------- */
// 右手は親指（1）がいちばん下、左手は親指がいちばん上。5本の指でとどく所までを先に見て、手の位置を決める
function fnFinger(notes) {
  for (const hand of ['r', 'l']) {
    const gs = [];
    for (const n of notes) {
      if (n.hand !== hand || n.rec) continue;
      const g = gs[gs.length - 1];
      if (g && n.ts - g.ts < 0.03) g.ns.push(n); else gs.push({ ts: n.ts, ns: [n] });
    }
    let a = null;
    for (let i = 0; i < gs.length; i++) {
      const ns = gs[i].ns.sort((x, y) => x.p - y.p);
      const ws = ns.map((n) => fnWi(n.p));
      const lo = ws[0], hi = ws[ws.length - 1];
      const fits = a != null && (hand === 'r' ? lo >= a && hi <= a + 4 : hi <= a && lo >= a - 4);
      if (!fits) {
        let mn = lo, mx = hi;
        for (let j = i + 1; j < gs.length && j < i + 16; j++) {
          const w2 = gs[j].ns.map((n) => fnWi(n.p));
          const m1 = Math.min(mn, ...w2), m2 = Math.max(mx, ...w2);
          if (m2 - m1 > 4) break;
          mn = m1; mx = m2;
        }
        a = hand === 'r' ? Math.floor(mn) : Math.ceil(mx);
      }
      if (hi - lo > 4) {
        // 5本の指でとどかない和音（オクターブなど）：はしは 1 と 5、あいだは間に
        ns.forEach((n, k) => { const t = (ws[k] - lo) / (hi - lo); n.fa = hand === 'r' ? Math.round(1 + t * 4) : Math.round(5 - t * 4); n.anc = hand === 'r' ? lo : hi; });
      } else {
        for (const n of ns) {
          const w = fnWi(n.p);
          let f = hand === 'r' ? Math.round(w - a) + 1 : Math.round(a - w) + 1;
          f = clamp(f, 1, 5);
          if (f === 1 && fnBlack(n.p)) f = 2; // 親指は、なるべく黒鍵にのせない
          n.fa = f; n.anc = a;
        }
      }
      // 同じ和音の中で、同じ指にならないように
      const seq = hand === 'r' ? ns : [...ns].reverse();
      for (let k = 1; k < seq.length; k++) if (seq[k].fa <= seq[k - 1].fa) seq[k].fa = Math.min(5, seq[k - 1].fa + 1);
    }
  }
}
const fnFingOf = (n) => (n.fg ? String(n.fg)[0] : n.fa ? String(n.fa) : '');

/* ---------- 手の位置ガイド ---------- */
function fnGuide(g, X, top, kbH) {
  if (!FN.guide || FN.mode === 'free' || FN.mode === 'listen') return;
  for (const hand of ['r', 'l']) {
    if (FN.hand !== 'both' && FN.hand !== hand) continue;
    const n = FN.notes.find((q) => q.mine && q.hand === hand && q.hit == null && q.te > FN.S && q.ts >= FN.startS - 0.001 && q.ts < FN.endS);
    if (!n || n.anc == null || n.ts - FN.S > FN.win * FN.speed) continue;
    const w0 = hand === 'r' ? n.anc : n.anc - 4, w1 = hand === 'r' ? n.anc + 4 : n.anc;
    const k0 = X[fnWiKey(w0)], k1 = X[fnWiKey(w1)];
    if (!k0 && !k1) continue;
    const x0 = k0 ? k0.x : 0, x1 = k1 ? k1.x + k1.w : FN.geo.W;
    const col = FN_COL[hand];
    // 近づくほど、こく
    const near = clamp(1 - (n.ts - FN.S) / (FN.win * FN.speed), 0.25, 1);
    g.globalAlpha = 0.16 * near; g.fillStyle = col; g.fillRect(x0 + 1, top + FN_FELT, x1 - x0 - 2, kbH - FN_FELT);
    g.globalAlpha = 0.75 * near; g.strokeStyle = col; g.lineWidth = 2; pjRound(g, x0 + 1, top + FN_FELT + 1, x1 - x0 - 2, kbH - FN_FELT - 2, 4); g.stroke(); g.lineWidth = 1;
    // 白鍵に指の番号
    g.globalAlpha = near; g.font = 'bold 12px "Doremi UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < 5; i++) {
      const w = hand === 'r' ? n.anc + i : n.anc - i;
      const k = X[fnWiKey(w)];
      if (!k) continue;
      const cx = k.x + k.w / 2, cy = top + kbH - 26;
      g.fillStyle = col; g.beginPath(); g.arc(cx, cy, 8, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.fillText(String(i + 1), cx, cy + 0.5);
    }
    g.textAlign = 'left'; g.globalAlpha = 1;
  }
}

/* ---------- 小節ごとの○× ---------- */
function fnKAt(S) {
  const bs = FN.barS || [];
  let lo = 0, hi = bs.length - 2;
  if (hi < 0) return 0;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (bs[mid] <= S + 0.001) lo = mid; else hi = mid - 1; }
  return Math.max(0, lo);
}
function fnMark(k, ok) {
  if (!FN.bm) return;
  const c = FN.bm[k] || (FN.bm[k] = { ok: 0, ng: 0 });
  if (ok) c.ok++; else c.ng++;
}
// いちばん苦手な小節（えらんでいる所の中で）。となりも苦手なら、いっしょに
function fnWorst() {
  const [ka, kz] = fnRangeK();
  const ng = (k) => (k >= ka && k <= kz && FN.bm[k] ? FN.bm[k].ng : 0);
  let w = -1;
  for (let k = ka; k <= kz; k++) if (ng(k) > 0 && (w < 0 || ng(k) > ng(w))) w = k;
  if (w < 0) return null;
  const nb = ng(w + 1) >= ng(w - 1) ? w + 1 : w - 1;
  return ng(nb) > 0 ? { a: Math.min(w, nb), z: Math.max(w, nb) } : { a: w, z: w };
}
function fnRangeK() { return [fnKAt(FN.startS), Math.max(fnKAt(FN.startS), fnKAt(FN.endS - 0.002))]; }
function fnBarName(k) { const b = FN.ord ? FN.ord[k] : k; return b + (song.pickup ? 0 : 1); }
function fnMapHtml() {
  const [ka, kz] = fnRangeK();
  const cells = [];
  for (let k = ka; k <= kz; k++) {
    const c = FN.bm[k] || { ok: 0, ng: 0 };
    const has = FN.notes.some((n) => n.mine && n.k === k);
    const lv = !has ? 'n' : c.ng === 0 && c.ok > 0 ? 'g' : c.ng === 0 ? 'n' : c.ng / (c.ok + c.ng) < 0.25 ? 'y' : 'r';
    cells.push(`<button type="button" class="fnc ${lv}" data-k="${k}" title="${fnBarName(k)}小節目：○${c.ok}　×${c.ng}（おすと、ここだけ練習）">${fnBarName(k)}</button>`);
  }
  return `<div class="fnmap" aria-label="小節ごとのできぐあい">${cells.join('')}</div><p class="muted small fnmaphint">緑＝できた・黄＝少しまちがい・赤＝苦手。小節をおすと、そこだけ練習できます</p>`;
}
function fnResultExtra(box) {
  const worst = fnWorst();
  const hasRec = FN.lastRec && FN.lastRec.length;
  const extra = `${fnMapHtml()}
    <div class="btnrow fnrbtns">
      ${worst ? `<button class="tbtn fnworst" type="button">苦手な所を練習（${fnBarName(worst.a)}${worst.z !== worst.a ? '〜' + fnBarName(worst.z) : ''}小節${worst.z !== worst.a ? '' : '目'}）</button>` : ''}
      <button class="mini fnramp" type="button" title="60%から始めて、うまく弾けたら5%ずつ速くします">ゆっくりから、だんだん速く</button>
      ${hasRec ? '<button class="mini fnme" type="button">🎧 じぶんの演奏を聞く</button><button class="mini fnboth" type="button">🎧 お手本といっしょに聞く</button>' : ''}
    </div>`;
  box.querySelector('.btnrow').insertAdjacentHTML('beforebegin', extra);
  box.querySelectorAll('.fnc').forEach((b) => (b.onclick = () => fnPracticeRange(+b.dataset.k, +b.dataset.k)));
  const w = box.querySelector('.fnworst');
  if (w) w.onclick = () => fnPracticeRange(worst.a, worst.z);
  box.querySelector('.fnramp').onclick = () => { box.hidden = true; FN.ramp = true; FN.speed = Math.min(FN.speed, 0.6); FN.loop = true; fnSave(); fnSet({}); fnPlay(true); };
  const me = box.querySelector('.fnme');
  if (me) me.onclick = () => fnReplay('me');
  const both = box.querySelector('.fnboth');
  if (both) both.onclick = () => fnReplay('both');
}
function fnPracticeRange(a, z) {
  $('#dlgFall .fnres').hidden = true;
  FN.range = [a, z];
  FN.loop = true;
  fnSet({});
  fnPlay(true);
}

/* ---------- だんだん速く ---------- */
// くり返しの1回ぶんが終わったとき
function fnPassEnd() {
  const tot = FN.hits + FN.wrong + FN.miss;
  if (!FN.ramp || FN.mode === 'listen' || !tot) return;
  const acc = FN.hits / tot;
  const G = FN.geo;
  const say = (txt, col) => { if (G) FN.flash.push({ p: FN.lo, txt, col, at: performance.now(), big: true }); };
  if (acc >= 0.9 && FN.speed < FN.rampTo - 0.001) {
    FN.speed = Math.min(FN.rampTo, Math.round((FN.speed + 0.05) * 100) / 100);
    say(`速さ ${Math.round(FN.speed * 100)}% にアップ！`, '#ffd43b');
    if (G) for (let i = 0; i < (FN.lite ? 8 : 24); i++) fnSpark(Math.random() * G.W, G.top - 2, ['#ffd43b', '#43c463', '#4c8fe8', '#ff7ab6'][i % 4], 1, 1.8);
  } else if (acc >= 0.9) say('この速さで、ばっちり！', '#43c463');
  else if (acc < 0.6 && FN.speed > 0.3) { FN.speed = Math.max(0.3, Math.round((FN.speed - 0.05) * 100) / 100); say(`少しゆっくり（${Math.round(FN.speed * 100)}%）にするね`, '#8fb7ff'); }
  fnUI();
}

/* ---------- 聞き返す ---------- */
function fnRecPress(p) { if (FN.mode === 'wait' || FN.mode === 'play') FN.rec.push({ p, ts: FN.S, te: null }); }
function fnRecRelease(p) { for (let i = FN.rec.length - 1; i >= 0; i--) { const r = FN.rec[i]; if (r.p === p && r.te == null) { r.te = Math.max(r.ts + 0.12, FN.S); break; } } }
function fnRecKeep() { if (FN.rec.length) { for (const r of FN.rec) if (r.te == null) r.te = r.ts + 0.3; FN.lastRec = FN.rec.slice(); } FN.rec = []; }
function fnReplay(kind) {
  if (!FN.lastRec || !FN.lastRec.length) return toast('まだ弾いた音がありません');
  $('#dlgFall .fnres').hidden = true;
  if (!FN.replay) FN.backMode = FN.mode;
  FN.replay = kind;
  FN.mode = 'listen';
  FN.down.clear();
  FN.paused = true;
  fnKillAudio();
  fnBuild();
  // 弾きはじめた所の少し前から
  const r0 = FN.lastRec[0].ts, r1 = FN.lastRec[FN.lastRec.length - 1].te;
  FN.startS = Math.max(FN.startS, r0 - 0.5); FN.endS = Math.min(FN.endS, r1 + 0.3);
  fnReset();
  fnPlay(true);
}
function fnReplayBack() {
  const m = FN.backMode || 'wait';
  FN.replay = null;
  fnSet({ mode: m });
}
// 弾いた音を、お手本の音のならびに足す
function fnReplayNotes(notes, acc, tr) {
  for (const n of notes) n.ghost = true;
  for (let i = acc.length - 1; i >= 0; i--) if (acc[i].own) { if (FN.replay === 'both') acc[i] = { ...acc[i], v: acc[i].v * 0.55 }; else acc.splice(i, 1); }
  for (const r of FN.lastRec) {
    const t = tickAtSec(r.ts), te = tickAtSec(r.te);
    const n = { t, l: Math.max(2, te - t), p: r.p, hand: 'x', mine: false, rec: true, ts: r.ts, te: r.te, v: 0.8, hit: null };
    notes.push(n);
    acc.push({ tr, kind: 'note', t: n.t, p: n.p, l: n.l, v: 0.85, ts: n.ts, own: true });
  }
  notes.sort((a, b) => a.ts - b.ts || a.p - b.p);
  acc.sort((a, b) => a.ts - b.ts);
}

/* ---------- 楽譜といっしょに ---------- */
function fnScoreBuild() {
  const box = $('#dlgFall .fnsc');
  if (!box) return;
  const on = !!FN.scoreOn && FN.mode !== 'free';
  box.hidden = !on;
  if (!on) return;
  const tr = song.tracks[FN.ti];
  const key = version + ':' + FN.ti;
  if (box._key === key && box.firstChild) return;
  box._key = key;
  let L = null, svg = '';
  try {
    const o = scoreOpts([tr.id], false);
    o.continuous = true;
    o.scale = 1;
    svg = Notation.render(o);
    L = Notation.lastLayout;
  } catch (e) { box.hidden = true; return; }
  FN.scL = L;
  box.innerHTML = `<div class="fnscin">${svg}</div><i class="fnsccur" aria-hidden="true"></i>`;
  const el = box.querySelector('svg');
  if (el && L && L.systems.length) {
    // 曲名などは見せない：五線のある所だけを切りとる
    const tops = L.systems[0].staves.map((s) => s.top);
    const y0 = Math.min(...tops) - 42, y1 = Math.max(...tops) + 4 * 8 + 34;
    el.setAttribute('viewBox', `0 ${y0} ${L.width} ${y1 - y0}`);
    el.removeAttribute('width'); el.removeAttribute('height');
    el.setAttribute('preserveAspectRatio', 'xMinYMid meet');
    FN.scH = y1 - y0;
  }
  FN.scX = null;
}
function fnScoreMove() {
  const box = $('#dlgFall .fnsc');
  if (!box || box.hidden || !FN.scL) return;
  const inn = box.firstChild;
  if (!inn) return;
  const L = FN.scL;
  const pt = Math.max(0, Math.min(tickAtSec(Math.max(0, FN.S)), playTotal() - 1));
  const st = srcTick(pt);
  const b = barOf(st);
  const rel = st - barStart(b);
  const { B } = layoutBar(L, b, rel);
  if (!B) return;
  let x = B.xs[0];
  for (let i = 0; i < B.ticks.length - 1; i++) if (rel >= B.ticks[i]) x = B.xs[i] + ((Math.min(rel, B.ticks[i + 1]) - B.ticks[i]) / (B.ticks[i + 1] - B.ticks[i] || 1)) * (B.xs[i + 1] - B.xs[i]);
  const k = box.clientHeight / (FN.scH || 1);
  const w = L.width * k;
  if (inn._w !== w) { inn._w = w; inn.style.width = w + 'px'; }
  const tx = Math.round(box.clientWidth * 0.3 - x * k);
  if (FN.scX !== tx) { FN.scX = tx; inn.style.transform = `translateX(${tx}px)`; }
}

/* ---------- 音階ロック（じゆうに弾く）：はずれた音が出ない ---------- */
function fnLockSet() {
  const k = ((song.key % 12) + 12) % 12;
  const minor = typeof isMinor === 'function' && isMinor();
  const steps = FN.lock === 'penta' ? (minor ? [0, 3, 5, 7, 10] : [0, 2, 4, 7, 9]) : FN.lock === 'blues' ? [0, 3, 5, 6, 7, 10] : (SCALES[song.scale] || SCALES.major).steps;
  return new Set(steps.map((x) => (x + k) % 12));
}
// いちばん近い音階の音（同じ近さなら、下の音）
function fnLockSnap(p) {
  const set = fnLockSet();
  for (let d = 0; d < 7; d++) { if (set.has((((p - d) % 12) + 12) % 12)) return p - d; if (set.has((p + d) % 12)) return p + d; }
  return p;
}
// 鍵盤の上に、音階の音のしるし（主音は金色）
function fnLockDots(g, X, top, kbH) {
  const set = fnLockSet(), tonic = ((song.key % 12) + 12) % 12;
  for (let m = FN.lo; m <= FN.hi; m++) {
    const k = X[m];
    if (!k || !set.has(m % 12)) continue;
    const x = k.x + k.w / 2, y = k.black ? top + kbH * 0.5 : top + kbH * 0.72, r = Math.max(3, Math.min(6, k.w * 0.22));
    g.fillStyle = m % 12 === tonic ? '#f5b301' : k.black ? 'rgba(255,255,255,.8)' : 'rgba(76,143,232,.85)';
    g.beginPath(); g.arc(x, y, m % 12 === tonic ? r * 1.25 : r, 0, Math.PI * 2); g.fill();
  }
}

// 上のバーとメニューの「ピアノで弾く」
for (const [id, inst] of [['#btnFallTop'], ['#btnFallMenu', 'piano']]) { const b = $(id); if (b) b.onclick = () => { if (typeof closePops === 'function') closePops(); openFall(inst); }; }
