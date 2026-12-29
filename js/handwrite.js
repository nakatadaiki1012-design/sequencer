/* 手書き入力：五線に 手（指・ペン・マウス）で音符を書くと、形を見分けて、曲に入れる。
   見分けるのは、このアプリの中だけ（インターネットに送らない・お金がかからない・ネットがなくても使える）。
   窓をあけたときだけ動くので、ふだんの画面は重くならない。
   見分けるもの：全音符・2分音符・4分音符・8分音符・16分音符（はた または つなぐ線）・付点・和音・休符（全・2分・4分・8分・16分）・♯♭♮・タイ・3連符。 */
const HandWrite = (() => {
  const LET = [0, 2, 4, 5, 7, 9, 11];
  const NAME = ['ド', 'レ', 'ミ', 'ファ', 'ソ', 'ラ', 'シ'];
  const SHARPS = [3, 0, 4, 1, 5, 2, 6], FLATS = [6, 2, 5, 1, 4, 0, 3];
  const KEYSIG = { 0: 0, 7: 1, 2: 2, 9: 3, 4: 4, 11: 5, 6: 6, 5: -1, 10: -2, 3: -3, 8: -4, 1: -5 };
  const LEN_NAME = { 192: '全音符', 96: '2分', 48: '4分', 24: '8分', 12: '16分' };
  function keyCount(key, minor) { const pc = ((((minor ? key + 3 : key) % 12) + 12) % 12); return minor && pc === 6 ? -6 : KEYSIG[pc]; }
  // 五線の上の場所（step：いちばん下の線が 0。線と間で 1 ずつ上へ）→ 音の高さ
  function pitchOf(step, clef, kc) {
    const d = step + (clef === 'bass' ? 4 + 2 * 7 : 2 + 4 * 7); // ド（C0）から数えた段
    const letter = ((d % 7) + 7) % 7, oct = Math.floor(d / 7);
    let p = 12 * (oct + 1) + LET[letter], acc = '';
    if (kc > 0 && SHARPS.slice(0, kc).includes(letter)) { p++; acc = '♯'; }
    if (kc < 0 && FLATS.slice(0, -kc).includes(letter)) { p--; acc = '♭'; }
    return { p, name: NAME[letter] + acc };
  }

  /* ---------- 形を見分ける ---------- */
  function resample(pts, d) {
    if (pts.length < 2) return pts.map((q) => ({ x: q.x, y: q.y }));
    const out = [{ x: pts[0].x, y: pts[0].y }];
    let px = pts[0].x, py = pts[0].y, need = d;
    for (let i = 1; i < pts.length; i++) {
      let dx = pts[i].x - px, dy = pts[i].y - py, L = Math.hypot(dx, dy);
      while (L >= need && L > 0) { px += (dx * need) / L; py += (dy * need) / L; out.push({ x: px, y: py }); dx = pts[i].x - px; dy = pts[i].y - py; L = Math.hypot(dx, dy); need = d; }
      need -= L; px = pts[i].x; py = pts[i].y;
    }
    const last = pts[pts.length - 1];
    out.push({ x: last.x, y: last.y });
    return out;
  }
  const box = (pts) => { let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity; for (const q of pts) { if (q.x < x1) x1 = q.x; if (q.x > x2) x2 = q.x; if (q.y < y1) y1 = q.y; if (q.y > y2) y2 = q.y; } return { x1, y1, x2, y2, w: x2 - x1, h: y2 - y1 }; };
  // 線の中から、まっすぐな部分（たて または よこ）をさがす。[はじめ, おわり, 長さ] の一覧
  function runs(pts, vertical, k = 10, ratio = 0.5) {
    const out = [];
    let a = -1;
    const ok = (i) => { const j = Math.min(pts.length - 1, i + k); const dx = Math.abs(pts[j].x - pts[i].x), dy = Math.abs(pts[j].y - pts[i].y); return vertical ? dx <= ratio * dy : dy <= ratio * dx; };
    for (let i = 0; i < pts.length - 1; i++) {
      if (ok(i)) { if (a < 0) a = i; } else if (a >= 0) { out.push([a, i]); a = -1; }
    }
    if (a >= 0) out.push([a, pts.length - 1]);
    return out.map(([s, e]) => [s, e, vertical ? Math.abs(pts[e].y - pts[s].y) : Math.abs(pts[e].x - pts[s].x)]);
  }
  // 線が、左右に 何回 向きを変えたか（くねくねの数）。h より小さい ゆれは数えない
  function turns(pts, h) {
    let dir = 0, ext = pts[0].x, n = 0;
    for (const q of pts) {
      if (dir >= 0 && q.x > ext) ext = q.x; else if (dir <= 0 && q.x < ext) ext = q.x;
      if (dir === 0) { if (Math.abs(q.x - pts[0].x) > h) { dir = q.x > pts[0].x ? 1 : -1; ext = q.x; } continue; }
      if (dir > 0 && q.x < ext - h) { dir = -1; ext = q.x; n++; } else if (dir < 0 && q.x > ext + h) { dir = 1; ext = q.x; n++; }
    }
    return n;
  }
  // 左右の向きを変えずに進んだ ひとつづきの部分で、いちばん たてに長いものの長さ（7 の形は、1本の ななめ線が ほとんど全部）
  function monoY(pts, h) {
    let dir = 0, ext = pts[0].x, extI = 0, from = 0, best = 0;
    const span = (a, b) => { let lo = Infinity, hi = -Infinity; for (let i = a; i <= b; i++) { if (pts[i].y < lo) lo = pts[i].y; if (pts[i].y > hi) hi = pts[i].y; } return hi - lo; };
    for (let i = 0; i < pts.length; i++) {
      const q = pts[i];
      if (dir === 0) { if (Math.abs(q.x - pts[0].x) > h) { dir = q.x > pts[0].x ? 1 : -1; ext = q.x; extI = i; } continue; }
      if ((dir > 0 && q.x > ext) || (dir < 0 && q.x < ext)) { ext = q.x; extI = i; }
      if ((dir > 0 && q.x < ext - h) || (dir < 0 && q.x > ext + h)) { best = Math.max(best, span(from, extI)); from = extI; dir = -dir; ext = q.x; extI = i; }
    }
    return Math.max(best, span(from, pts.length - 1));
  }
  // 線たちを、高さ（まん中の y）が近いものどうしで まとめる（和音の たま 1つずつ）
  function clusterY(list, tol) {
    const cs = [];
    for (const q of list.slice().sort((a, b) => a.my - b.my)) { const l = cs[cs.length - 1]; if (l && q.my - l.my <= tol) { const n = l.n + q.n; l.my = (l.my * l.n + q.my * q.n) / n; l.mx = (l.mx * l.n + q.mx * q.n) / n; l.n = n; l.x1 = Math.min(l.x1, q.bb.x1); l.x2 = Math.max(l.x2, q.bb.x2); l.y1 = Math.min(l.y1, q.bb.y1); l.y2 = Math.max(l.y2, q.bb.y2); } else cs.push({ my: q.my, mx: q.mx, n: q.n, x1: q.bb.x1, x2: q.bb.x2, y1: q.bb.y1, y2: q.bb.y2 }); }
    return cs;
  }
  const pieceInfo = (pc) => { let my = 0, mx = 0; for (const q of pc) { my += q.y; mx += q.x; } return { pc, my: my / pc.length, mx: mx / pc.length, n: pc.length, bb: box(pc) }; };
  // strokes：[[{x,y},…],…]  G：線と線のあいだ（px）  yBottom：いちばん下の線の y
  function recognize(strokes, G, yBottom, clef, kc) {
    const d = G * 0.05;
    const beams = [], dots = [], parts = [], blocks = [], arcs = [], threes = [];
    // 弓の形（タイ・スラー・3連符の かっこ）：よこに長く、まん中が 片がわへ ふくらんだ 1本の線
    const arcOf = (pts, bb) => {
      if (bb.w < 1.2 * G || bb.h > 0.5 * bb.w || bb.h > 1.8 * G) return null;
      const a = pts[0], z = pts[pts.length - 1], L = Math.hypot(z.x - a.x, z.y - a.y);
      if (L < 0.85 * bb.w || (pts.length - 1) * d > 1.35 * L) return null;
      let mx = 0, mn = 0, mi = 0, best = 0;
      for (let i = 0; i < pts.length; i++) { const v = ((pts[i].x - a.x) * (z.y - a.y) - (pts[i].y - a.y) * (z.x - a.x)) / L; if (v > mx) mx = v; if (v < mn) mn = v; if (Math.abs(v) > best) { best = Math.abs(v); mi = i; } }
      const dev = Math.max(mx, -mn), opp = Math.min(mx, -mn), t = mi / (pts.length - 1);
      if (dev < Math.max(0.25 * G, 0.07 * L) || opp > 0.15 * G + 0.2 * dev || t < 0.2 || t > 0.8) return null;
      return { x1: bb.x1, x2: bb.x2, y: (bb.y1 + bb.y2) / 2 };
    };
    // 数字の 3 の形：上の左から書きはじめ、右へ2回ふくらんで、下の左で終わる 小さな線
    const threeOf = (pts, bb) => {
      if (bb.h < 0.8 * G || bb.h > 2.6 * G || bb.w < 0.3 * G || bb.w > 1.8 * G || bb.h < 1.1 * bb.w) return false;
      if ((pts.length - 1) * d > 4.5 * bb.h) return false;
      const a = pts[0], z = pts[pts.length - 1];
      if (a.y > bb.y1 + 0.35 * bb.h || z.y < bb.y2 - 0.35 * bb.h || a.x > bb.x1 + 0.75 * bb.w || z.x > bb.x1 + 0.75 * bb.w) return false;
      if (runs(pts, true).some((r) => r[2] > 0.5 * bb.h)) return false; // 長い たての棒がある形（♭など）は 3 ではない
      const tn = turns(pts, Math.max(0.1 * G, 0.18 * bb.w));
      return tn >= 2 && tn <= 4;
    };
    const all = []; for (const raw of strokes) { if (!raw || !raw.length) continue; const pts = resample(raw, d); all.push({ pts, bb: box(pts) }); }
    // 3 は、五線の外にあるか、ほかの線（音符・つなぐ線）の 上か下に はなれて書いてあるものだけ（五線の中に ひとりで立つ くねくねは 4分休符）
    for (const q of all) {
      if (!threeOf(q.pts, q.bb)) continue;
      const cy = (q.bb.y1 + q.bb.y2) / 2, st = (yBottom - cy) / (G / 2);
      let ok = st > 8.6 || st < -0.6;
      if (!ok) { let lo = Infinity, hi = -Infinity, n = 0; for (const o of all) { if (o === q || o.bb.x2 < q.bb.x1 - 0.2 * G || o.bb.x1 > q.bb.x2 + 0.2 * G) continue; for (const w of o.pts) if (w.x >= q.bb.x1 - 0.2 * G && w.x <= q.bb.x2 + 0.2 * G) { n++; if (w.y < lo) lo = w.y; if (w.y > hi) hi = w.y; } } ok = n >= 3 && (cy < lo - 0.1 * G || cy > hi + 0.1 * G); }
      if (ok) { q.three = true; threes.push({ x: (q.bb.x1 + q.bb.x2) / 2, cy, x1: q.bb.x1, x2: q.bb.x2 }); }
    }
    for (const { pts, bb, three } of all) {
      if (three) continue;
      if (Math.max(bb.w, bb.h) <= 0.42 * G) { dots.push({ bb }); continue; } // 小さな点
      // 平たく ぬりつぶした かたまり（行ったり来たりして書いた 全休符・2分休符）
      if (bb.h <= 0.5 * bb.w && bb.h <= 1.1 * G && bb.w >= 0.6 * G && bb.w <= 3.5 * G && (pts.length - 1) * d >= 1.7 * bb.w) { const l = blocks[blocks.length - 1]; if (l && bb.x1 <= l.x2 + 0.3 * G && bb.x2 >= l.x1 - 0.3 * G) { l.x1 = Math.min(l.x1, bb.x1); l.x2 = Math.max(l.x2, bb.x2); l.y1 = Math.min(l.y1, bb.y1); l.y2 = Math.max(l.y2, bb.y2); } else blocks.push({ x1: bb.x1, x2: bb.x2, y1: bb.y1, y2: bb.y2 }); continue; }
      // よこにまっすぐ長い部分＝音符をつなぐ線（連桁）。たての線といっしょに1本で書いたときは、そこで切る
      // ふるえて とぎれた よこ線は、つないで 1本にする
      const hr = []; for (const r of runs(pts, false, 10, 0.7)) { const l = hr[hr.length - 1]; if (l && r[0] - l[1] <= 0.6 * G / d) { l[1] = r[1]; l[2] = Math.abs(pts[l[1]].x - pts[l[0]].x); } else hr.push(r.slice()); }
      const hs = hr.filter((r) => r[2] >= 1.6 * G);
      { const a = arcOf(pts, bb); if (a) { arcs.push(a); continue; } }
      // 3連符の かっこ（3 と同じ高さの よこ線。3 の所で 切れていてもよい）は、つなぐ線に数えない
      if (hs.length && bb.h <= 1.3 * G) { let br = null; for (const t of threes) { const yAt = (bb.y1 + bb.y2) / 2; if ((bb.x1 <= t.x && bb.x2 >= t.x && Math.abs(yAt - t.cy) <= 0.4 * G) || ((bb.x2 < t.x ? t.x1 - bb.x2 : bb.x1 > t.x ? bb.x1 - t.x2 : 9e9) <= 1.6 * G && Math.abs(yAt - t.cy) <= 0.7 * G)) br = t; } if (br) { br.sx1 = Math.min(br.sx1 == null ? 9e9 : br.sx1, bb.x1); br.sx2 = Math.max(br.sx2 == null ? -9e9 : br.sx2, bb.x2); continue; } }
      if (!hs.length) { parts.push({ pts, bb }); continue; }
      let from = 0;
      for (const [s, e] of hs) {
        beams.push({ x1: Math.min(pts[s].x, pts[e].x), x2: Math.max(pts[s].x, pts[e].x), ya: pts[s].x < pts[e].x ? pts[s].y : pts[e].y, yb: pts[s].x < pts[e].x ? pts[e].y : pts[s].y });
        if (s - from > 6) { const seg = pts.slice(from, s); parts.push({ pts: seg, bb: box(seg) }); }
        from = e + 1;
      }
      if (pts.length - from > 6) { const seg = pts.slice(from); parts.push({ pts: seg, bb: box(seg) }); }
    }
    // 左から順に、よこに重なる線を 1つの記号にまとめる
    parts.sort((a, b) => a.bb.x1 - b.bb.x1);
    const groups = [];
    for (const s of parts) {
      const g = groups[groups.length - 1];
      if (g && s.bb.x1 <= g.x2 + 0.2 * G) { g.parts.push(s); g.x2 = Math.max(g.x2, s.bb.x2); g.y1 = Math.min(g.y1, s.bb.y1); g.y2 = Math.max(g.y2, s.bb.y2); } else groups.push({ parts: [s], x1: s.bb.x1, x2: s.bb.x2, y1: s.bb.y1, y2: s.bb.y2 });
    }
    // たての棒：いちばん長い、たてにまっすぐな部分
    const findStem = (g) => { let stem = null; for (const s of g.parts) for (const [a, e, len] of runs(s.pts, true)) if (len >= 1.8 * G && (!stem || len > stem.len)) { let sx = 0; for (let i = a; i <= e; i++) sx += s.pts[i].x; const up = s.pts[a].y < s.pts[e].y; stem = { len, x: sx / (e - a + 1), y1: Math.min(s.pts[a].y, s.pts[e].y), y2: Math.max(s.pts[a].y, s.pts[e].y), xa: up ? s.pts[a].x : s.pts[e].x, xb: up ? s.pts[e].x : s.pts[a].x, s, a, e }; } return stem; };
    for (const g of groups) g.stem = findStem(g);
    // ♯・♮：近くにならんだ たての線 2本を、よこ（ななめ）の線 2本が つないでいる形
    //   ♯＝よこ線が 左右に はみ出す・たて線の高さは ほぼ同じ   ♮＝よこ線は はみ出さない・左のたて線が上、右のたて線が下に ずれる
    for (const g of groups) {
      if (g.x2 - g.x1 > 2.4 * G || g.y2 - g.y1 > 4.5 * G) continue;
      const vs = [], hz = [];
      for (const q of g.parts) { for (const [a, e, len] of runs(q.pts, true)) if (len >= 1.1 * G) vs.push({ x: (q.pts[a].x + q.pts[e].x) / 2, yc: (q.pts[a].y + q.pts[e].y) / 2 }); for (const [a, e, len] of runs(q.pts, false, 6, 0.9)) if (len >= 0.35 * G) hz.push([Math.min(q.pts[a].x, q.pts[e].x), Math.max(q.pts[a].x, q.pts[e].x)]); }
      vs.sort((a, b) => a.x - b.x);
      if (vs.length < 2) continue;
      const L = vs[0], R = vs[vs.length - 1];
      if (R.x - L.x < 0.2 * G || R.x - L.x > 1.3 * G) continue;
      const bars = hz.filter(([a, b]) => a <= L.x + 0.25 * G && b >= R.x - 0.25 * G);
      if (bars.length < 2) continue;
      const over = bars.reduce((m, [a, b]) => m + (L.x - a) + (b - R.x), 0) / (bars.length * 2); // よこ線が はみ出している長さ（平均）
      g.acc = R.yc - L.yc >= 0.45 * G && over < 0.3 * G ? 'nat' : 'sharp';
    }
    // 棒から少しはなれて書いた たま（小さなかたまり）は、いちばん近い棒の音符にまとめる
    for (const g of groups) {
      if (g.stem || g.acc || g.x2 - g.x1 > 2 * G || g.y2 - g.y1 > 1.6 * G) continue;
      const cy = (g.y1 + g.y2) / 2;
      let best = null, bd = 1.2 * G;
      for (const o of groups) { if (!o.stem || o.gone || o.acc) continue; const sxAt = o.stem.xa + (o.stem.xb - o.stem.xa) * Math.max(0, Math.min(1, (cy - o.stem.y1) / Math.max(1, o.stem.y2 - o.stem.y1))); const gap = Math.max(0, g.x1 - sxAt, sxAt - g.x2); if (gap <= bd && cy >= o.stem.y1 - 1.4 * G && cy <= o.stem.y2 + 1.4 * G) { best = o; bd = gap; } }
      if (best) { best.parts.push(...g.parts); best.x1 = Math.min(best.x1, g.x1); best.x2 = Math.max(best.x2, g.x2); best.y1 = Math.min(best.y1, g.y1); best.y2 = Math.max(best.y2, g.y2); g.gone = true; }
    }
    for (let i = groups.length - 1; i >= 0; i--) if (groups[i].gone) groups.splice(i, 1);
    const out = [];
    const c = G / 10; // マス目の大きさ
    for (const g of groups) {
      const pad = 3, gx = g.x1 - pad * c, gy = g.y1 - pad * c;
      const cols = Math.ceil((g.x2 - g.x1) / c) + pad * 2 + 1, rows = Math.ceil((g.y2 - g.y1) / c) + pad * 2 + 1;
      const ink = new Uint8Array(cols * rows);
      for (const s of g.parts) for (const q of s.pts) ink[Math.floor((q.y - gy) / c) * cols + Math.floor((q.x - gx) / c)] = 1;
      // たての棒：いちばん長い、たてにまっすぐな部分
      const stem = g.stem;
      // ある四角の中の、インクの広がり（棒のまわりは のぞく）
      const stemCol = (r) => { const y = gy + (r + 0.5) * c; const t = Math.max(-0.3, Math.min(1.3, (y - stem.y1) / Math.max(1, stem.y2 - stem.y1))); return Math.floor((stem.xa + (stem.xb - stem.xa) * t - gx) / c); };
      const region = (ya, yb, skip) => {
        const r1 = Math.max(0, Math.floor((ya - gy) / c)), r2 = Math.min(rows - 1, Math.floor((yb - gy) / c));
        let n = 0, x1 = 1e9, x2 = -1, y1 = 1e9, y2 = -1, sy = 0, sx = 0;
        const mg = skip === true ? 1 : skip || 0; for (let r = r1; r <= r2; r++) { const sc = skip ? stemCol(r) : -99; for (let q = 0; q < cols; q++) if (ink[r * cols + q] && Math.abs(q - sc) > mg) { n++; sy += r; sx += q; if (q < x1) x1 = q; if (q > x2) x2 = q; if (r < y1) y1 = r; if (r > y2) y2 = r; } }
        return { n, x1, x2, y1, y2, cy: n ? sy / n : 0, cx: n ? sx / n : 0 };
      };
      // 四角の中に、かこまれた白い所（穴）がどのくらいあるか。少しのすき間は、線を太らせて ふさぐ
      const hollow = (b, grow = 1) => {
        const x1 = b.x1 - grow - 1, y1 = b.y1 - grow - 1, w = b.x2 - b.x1 + 3 + grow * 2, h = b.y2 - b.y1 + 3 + grow * 2;
        const m = new Uint8Array(w * h); // 1＝インク
        let inkN = 0;
        for (let r = b.y1; r <= b.y2; r++) for (let q = b.x1; q <= b.x2; q++) if (ink[r * cols + q]) { inkN++; for (let dy = -grow; dy <= grow; dy++) for (let dx = -grow; dx <= grow; dx++) m[(r - y1 + dy) * w + (q - x1 + dx)] = 1; }
        const st = [0]; m[0] = m[0] || 2;
        while (st.length) { const i = st.pop(); const x = i % w, y = (i - x) / w; for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) { if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue; const j = ny * w + nx; if (!m[j]) { m[j] = 2; st.push(j); } } }
        let hole = 0; for (let i = 0; i < m.length; i++) if (!m[i]) hole++;
        const area = (b.x2 - b.x1 + 1) * (b.y2 - b.y1 + 1);
        return { hole: hole / area, dens: inkN / area };
      };
      const item = { x: (g.x1 + g.x2) / 2, x1: g.x1, x2: g.x2, kind: 'unknown' };
      if (g.acc) { Object.assign(item, { kind: 'acc', acc: g.acc === 'nat' ? 0 : 1, step: Math.round((yBottom - (g.y1 + g.y2) / 2) / (G / 2)) }); out.push(item); continue; }
      const setHead = (b, len) => {
        const yc = gy + (b.cy + 0.5) * c; // インクの重心（まん中）
        const step = Math.round((yBottom - yc) / (G / 2));
        const pn = pitchOf(step, clef, kc);
        Object.assign(item, { kind: 'note', step, p: Math.max(21, Math.min(108, pn.p)), name: pn.name, l: len, hx: gx + (b.cx + 0.5) * c });
      };
      const cellBox = (k) => ({ x1: Math.max(0, Math.floor((k.x1 - gx) / c)), x2: Math.min(cols - 1, Math.floor((k.x2 - gx) / c)), y1: Math.max(0, Math.floor((k.y1 - gy) / c)), y2: Math.min(rows - 1, Math.floor((k.y2 - gy) / c)) });
      const isOpen = (b) => { const hh = hollow(b); return hh.dens < 0.5 && (hh.hole >= 0.12 || hollow(b, 2).hole >= 0.05); };
      // 和音：たま（高さごとの かたまり）を、下から順に入れる
      const setChord = (cl, len) => {
        const ch = cl.map((k) => { const step = Math.round((yBottom - k.my) / (G / 2)); const pn = pitchOf(step, clef, kc); return { step, p: Math.max(21, Math.min(108, pn.p)), name: pn.name, hx: k.mx }; }).sort((a, b) => a.step - b.step).filter((q, i, a) => !i || q.step !== a[i - 1].step);
        Object.assign(item, { kind: 'note', step: ch[0].step, p: ch[0].p, name: ch.map((q) => q.name).join('・'), l: len, hx: ch.reduce((a, q) => a + q.hx, 0) / ch.length });
        if (ch.length > 1) item.chord = ch;
      };
      const setRest = (len) => Object.assign(item, { kind: 'rest', l: len, name: '休み' });
      const longPieces = (list) => list.filter((pc) => pc.length >= 0.4 * G / d).map(pieceInfo);
      if (stem) {
        const half = Math.min(1.0 * G, stem.len * 0.45);
        const top = region(stem.y1 - 1.7 * G, stem.y1 + half, true), bot = region(stem.y2 - half, stem.y2 + 1.7 * G, true);
        const pcs = []; for (const s of g.parts) { if (s === stem.s) pcs.push(s.pts.slice(0, stem.a), s.pts.slice(stem.e + 1)); else pcs.push(s.pts); }
        const info = longPieces(pcs);
        // 8分休符・16分休符（数字の 7 の形）：ななめの線の上に、左へ出た かぎ。下には何もない
        if (region(stem.y2 - half, stem.y2 + 1.7 * G, 3).n < 4 && top.n >= 4 && stem.xa - stem.xb >= 0.15 * stem.len && gx + top.x1 * c < stem.xa - 0.25 * G && gx + (top.x2 + 1) * c <= stem.xa + 0.4 * G && g.y2 - g.y1 <= 3.2 * G) setRest(info.length >= 2 ? 12 : 24);
        else if (Math.max(top.n, bot.n) >= 5) {
          const headBot = bot.n >= top.n; // たまは、インクが多いほうのはし
          const hb = headBot ? bot : top, far = headBot ? top : bot, farY = headBot ? stem.y1 : stem.y2;
          // たまの四角には、棒も入れて、穴をさがす
          const full = region(gy + hb.y1 * c, gy + (hb.y2 + 0.99) * c, false);
          const hbox = { x1: Math.min(full.x1, hb.x1), x2: Math.max(full.x2, hb.x2), y1: hb.y1, y2: hb.y2 };
          const hh = hollow(hbox);
          const isHollow = hh.dens < 0.5 && (hh.hole >= 0.12 || hollow(hbox, 2).hole >= 0.05); // 少しあいた丸も、白い丸にする
          // はた：たまと反対のはしで、棒から よこに出ている線の数
          let flags = 0;
          if (far.n >= 5) {
            // 棒と たま のほかの線を数える（1本＝はた1つ）。棒といっしょに1本で書いた線は、棒の前と後ろに分けて見る
            const headY = headBot ? stem.y2 : stem.y1;
            const pieces = [];
            for (const s of g.parts) { if (s === stem.s) { pieces.push(s.pts.slice(0, stem.a), s.pts.slice(stem.e + 1)); } else pieces.push(s.pts); }
            for (const pc of pieces) {
              if (pc.length < 0.4 * G / d) continue; // みじかすぎる線
              let my = 0, near = 1e9; for (const q of pc) { my += q.y; near = Math.min(near, Math.abs(q.x - stem.x)); } my /= pc.length;
              if (Math.abs(my - farY) < Math.abs(my - headY) && near <= 0.8 * G) flags++;
            }
            flags = Math.max(1, Math.min(2, flags));
          }
          // つなぐ線（連桁）：棒の、たまと反対のはしの近くを通る線の数
          let nb = 0;
          for (const b of beams) { if (stem.x < b.x1 - 0.9 * G || stem.x > b.x2 + 0.9 * G) continue; const t = b.x2 > b.x1 ? Math.max(0, Math.min(1, (stem.x - b.x1) / (b.x2 - b.x1))) : 0; const y = b.ya + (b.yb - b.ya) * t; const inw = headBot ? y - farY : farY - y; /* たまのほうへ どれだけ入っているか */ if (inw >= -1.0 * G && inw <= Math.max(1.0 * G, stem.len * 0.6)) { nb++; b.used = (b.used || 0) + 1; } }
          const tails = Math.min(2, Math.max(flags, nb));
          // 和音：棒の先から 1.6 より はなれた所に、たまが 2つ以上あるとき
          const heads = info.filter((q) => (headBot ? q.my - farY : farY - q.my) > 1.6 * G && q.bb.h <= 1.7 * G && Math.max(0, q.bb.x1 - stem.x, stem.x - q.bb.x2) <= 1.2 * G);
          const cl = clusterY(heads, 0.4 * G);
          if (cl.length >= 2) {
            const fl = Math.min(2, info.filter((q) => (headBot ? q.my - farY : farY - q.my) <= 1.6 * G && Math.max(0, q.bb.x1 - stem.x, stem.x - q.bb.x2) <= 0.8 * G).length);
            const open = cl.filter((k) => isOpen(cellBox(k))).length * 2 > cl.length;
            const tl = Math.min(2, Math.max(fl, nb));
            setChord(cl, open ? 96 : tl === 2 ? 12 : tl === 1 ? 24 : 48);
          } else {
            setHead(hb, isHollow ? 96 : tails === 2 ? 12 : tails === 1 ? 24 : 48);
            // ♭かもしれない形：棒の下の右がわに ふくらみ（はた・つなぐ線はない）。すぐ右に 同じ高さの音符があれば ♭にする
            if (headBot && far.n < 5 && !nb && gx + hb.x1 * c >= stem.xb - 0.2 * G) item.flatLike = true;
          }
        }
      } else {
        const all = region(g.y1, g.y2, false);
        const w = g.x2 - g.x1, h = g.y2 - g.y1;
        const info = longPieces(g.parts.map((q) => q.pts));
        const cl = info.every((q) => q.bb.h <= 1.5 * G) ? clusterY(info, 0.4 * G) : [];
        const open = isOpen(all);
        const dens = hollow(all).dens;
        const longest = g.parts.reduce((a, q) => (q.pts.length > a.pts.length ? q : a), g.parts[0]);
        if (cl.length >= 2 && w <= 3 * G && cl[cl.length - 1].my - cl[0].my >= 0.8 * G) setChord(cl, cl.filter((k) => isOpen(cellBox(k))).length * 2 > cl.length ? 192 : 48); // 棒のない和音（全音符を重ねる）
        else if (open && h <= 2.2 * G && w <= 3 * G) setHead(all, 192); // 棒のない白い丸＝全音符
        else if (h <= 0.5 * w && h <= 0.9 * G && w >= 0.6 * G) setRest((yBottom - (g.y1 + g.y2) / 2) / (G / 2) >= 5 ? 192 : 96); // 平たい四角：上から2本目の線に ぶらさがる＝全休符、まん中の線に のる＝2分休符
        else if (h >= 1.5 * G && w <= Math.max(1.8 * G, 0.65 * h)) setRest(turns(longest.pts, 0.2 * G) >= 2 && monoY(longest.pts, 0.2 * G) < 0.62 * h ? 48 : g.parts.length >= 2 ? 12 : 24); // たてに長い：くねくね＝4分休符、7の形＝8分休符（かぎが2つ＝16分休符）
        else if (h >= 1.0 * G && w <= 1.6 * G && dens < 0.3 && turns(longest.pts, 0.2 * G) <= 1) setRest(g.parts.length >= 2 ? 12 : 24); // 小さめの 7 の形
        else if (Math.max(w, h) < 0.6 * G) { dots.push({ bb: { x1: g.x1, x2: g.x2, y1: g.y1, y2: g.y2 } }); continue; } // 小さすぎるものは 点（付点）として見る
        else if (h <= 1.6 * G && w <= 2.2 * G && dens >= 0.3) setHead(all, 48); // 棒のない黒い丸も 4分音符にする
      }
      out.push(item);
    }
    // 五線の外の音：たまを通る よこ線（加線）があれば、その線の高さに合わせる（たまが少しずれていても、ド は ド）
    for (const it of out) {
      if (it.kind !== 'note' || it.chord || (it.step > -1 && it.step < 9)) continue;
      for (const b of beams) {
        if (b.x2 - b.x1 > 4 * G || b.x1 > it.hx + 0.3 * G || b.x2 < it.hx - 0.3 * G) continue;
        const t = b.x2 > b.x1 ? Math.max(0, Math.min(1, (it.hx - b.x1) / (b.x2 - b.x1))) : 0, ls = 2 * Math.round((yBottom - (b.ya + (b.yb - b.ya) * t)) / G);
        if ((ls <= -2 || ls >= 10) && Math.abs(ls - it.step) <= 1) { b.used = 1; if (ls !== it.step) { const pn = pitchOf(ls, clef, kc); it.step = ls; it.p = Math.max(21, Math.min(108, pn.p)); it.name = pn.name; } }
      }
    }
    for (const k of blocks) { if (out.some((it) => it.kind !== 'unknown' && k.x1 <= it.x2 + 0.3 * G && k.x2 >= it.x1 - 0.3 * G)) continue; out.push({ x: (k.x1 + k.x2) / 2, x1: k.x1, x2: k.x2, kind: 'rest', name: '休み', l: (yBottom - (k.y1 + k.y2) / 2) / (G / 2) >= 5 ? 192 : 96 }); }
    // どの棒にも ついていない、みじかい よこ線（1本で書いた 全休符・2分休符）
    for (const b of beams) {
      if (b.used || b.x2 - b.x1 > 2.6 * G || out.some((it) => it.kind !== 'unknown' && b.x1 <= it.x2 + 0.3 * G && b.x2 >= it.x1 - 0.3 * G)) continue;
      out.push({ x: (b.x1 + b.x2) / 2, x1: b.x1, x2: b.x2, kind: 'rest', name: '休み', l: (yBottom - (b.ya + b.yb) / 2) / (G / 2) >= 5 ? 192 : 96 });
    }
    out.sort((a, b) => a.x1 - b.x1);
    // ♯・♭：すぐ右の音符（和音なら、いちばん高さの近い たま）につける。その音だけ、調の♯♭より 手で書いた記号を先にする
    for (let i = 0; i < out.length; i++) {
      const a = out[i];
      if (a.kind !== 'acc' && !a.flatLike) continue;
      const n = out[i + 1];
      let tone = null;
      if (n && n.kind === 'note' && n.x1 - a.x2 <= (a.kind === 'acc' ? 2.2 : 1.6) * G) { for (const h of n.chord || [n]) if (!tone || Math.abs(h.step - a.step) < Math.abs(tone.step - a.step)) tone = h; if (a.flatLike && Math.abs(tone.step - a.step) > 1) tone = null; }
      if (!tone) { if (a.kind === 'acc') a.kind = 'unknown'; delete a.flatLike; continue; }
      const sign = a.kind === 'acc' ? a.acc : -1, nat = pitchOf(tone.step, clef, 0);
      tone.accS = sign > 0 ? '♯' : sign < 0 ? '♭' : '♮'; tone.p = Math.max(21, Math.min(108, nat.p + sign)); tone.name = nat.name + tone.accS;
      if (n.chord) { n.p = n.chord[0].p; n.name = n.chord.map((q) => q.name).join('・'); }
      out.splice(i, 1); i--;
    }
    // 付点：たまの右どなりの 小さな点
    for (const dt of dots) {
      let best = null;
      for (const it of out) if (it.kind === 'note' && dt.bb.x1 >= it.hx && dt.bb.x1 - it.x2 <= 1.8 * G && (!best || it.x2 > best.x2)) best = it;
      if (best && !best.dot && best.l >= 24) { best.dot = true; best.l = best.l * 1.5; }
    }
    // 3連符：3 の下（上）の 3つ。弓や かっこが あれば、その はばに入るもの全部。長さを 3分の2 にする
    const seq = out.filter((it) => it.kind === 'note' || it.kind === 'rest'), cxOf = (it) => (it.kind === 'note' ? it.hx : it.x);
    for (const t of threes) {
      let x1 = t.sx1, x2 = t.sx2;
      if (x1 == null) for (const a of arcs) if (!a.used && a.x1 <= t.x && a.x2 >= t.x && Math.abs(a.y - t.cy) <= 2.2 * G) { x1 = a.x1; x2 = a.x2; a.used = true; break; }
      let grp = x1 == null ? [] : seq.filter((it) => cxOf(it) >= x1 - 0.8 * G && cxOf(it) <= x2 + 0.8 * G);
      if (grp.length < 2 && seq.length >= 3) { let bi = 0, bd = Infinity; for (let i = 0; i + 2 < seq.length; i++) { const m = Math.abs((cxOf(seq[i]) + cxOf(seq[i + 2])) / 2 - t.x) + Math.abs(cxOf(seq[i + 1]) - t.x) * 0.5; if (m < bd) { bd = m; bi = i; } } grp = bd <= 6 * G ? seq.slice(bi, bi + 3) : []; }
      for (const it of grp) if (!it.trip && it.l % 3 === 0) { it.trip = true; it.l = (it.l * 2) / 3; }
    }
    // タイ：となりどうしの 同じ高さの音を つなぐ弓。2つ目の音は 打ちなおさず、前の音を のばす（高さがちがえば スラーなので、何もしない）
    for (const a of arcs) {
      if (a.used) continue;
      const near = (x) => { let b = -1, bd = Infinity; seq.forEach((it, i) => { const dd = Math.abs(cxOf(it) - x); if (dd < bd) { bd = dd; b = i; } }); return b; };
      const i = near(a.x1), j = near(a.x2);
      if (i < 0 || j !== i + 1) continue;
      const A = seq[i], B = seq[j];
      if (A.kind !== 'note' || B.kind !== 'note') continue;
      const gap = B.hx - A.hx; if (Math.abs(a.x1 - A.hx) > 0.45 * gap + 0.5 * G || Math.abs(a.x2 - B.hx) > 0.45 * gap + 0.5 * G) continue;
      const sa = (A.chord || [A]).map((h) => h.step), sb = (B.chord || [B]).map((h) => h.step);
      if (sa.join() !== sb.join() || Math.abs(a.y - (yBottom - (sa[0] * G) / 2)) > 3 * G + ((sa[sa.length - 1] - sa[0]) * G) / 2) continue;
      B.tied = true; B.p = A.p; B.name = A.name; if (A.chord) B.chord = A.chord.map((h, k) => Object.assign({}, B.chord[k], { p: h.p, name: h.name, accS: h.accS })); else if (A.accS) B.accS = A.accS;
    }
    for (const it of out) { const base = Math.round(it.l / (it.dot ? 1.5 : 1) / (it.trip ? 2 / 3 : 1)), tr3 = it.trip ? '3連' : ''; it.label = it.kind === 'unknown' ? '？' : it.kind === 'rest' ? tr3 + ({ 192: '全休符', 96: '2分休符', 48: '4分休符', 24: '8分休符', 12: '16分休符' })[base] : `${it.tied ? '⌒' : ''}${it.name} ${it.dot ? '付点' : ''}${tr3}${LEN_NAME[base]}`; }
    return out;
  }

  /* ---------- 窓 ---------- */
  const G = 20, H = 290, YB = 190; // 線のあいだ・高さ・いちばん下の線
  let dlg = null, cv = null, c2 = null, W = 800, strokes = [], curS = null, clef = 'treble', result = [];
  const cssVar = (n, fb) => (getComputedStyle(document.body).getPropertyValue(n) || '').trim() || fb;
  function build() {
    dlg = document.createElement('dialog');
    dlg.id = 'dlgHand';
    dlg.className = 'wide';
    dlg.innerHTML = `<i class="hwline" aria-hidden="true"></i><i class="hwtail" aria-hidden="true"></i><div class="hwin"><div class="hwhead"><h3><span id="hwTitle">ここに 手書きで入力</span> <button class="mini" id="hwHelpBtn" aria-expanded="false">？ 書き方</button></h3>
      
<div class="hwbar">
        <span class="seg" id="hwClef"><button class="mini" data-c="treble">ト音記号</button><button class="mini" data-c="bass">ヘ音記号</button></span>
        <button class="mini" id="hwUndo">1つ もどす</button><button class="mini" id="hwClear">ぜんぶ消す</button>
        <label>入れる場所 <select id="hwWhere"><option value="end">つづきから</option><option value="cursor">再生の線から</option></select></label>
      </div></div>
      <p class="hwhelp" id="hwHelp" hidden>五線に 音符を書くと、下に 読み取った音が出ます。よければ「楽譜に入れる」をおします。<br><small>読み取れる形：全音符・2分・4分・8分・16分音符、付点、和音（たまを たてに重ねる）、休符（全・2分・4分・8分・16分）、♯・♭・♮（音符の左に、少しはなして書く）、タイ（同じ高さの となりの音を 弓でつなぐ）、3連符（3つの音の 上か下に 数字の 3 を書く。弓や かっこを つけてもよい）。音符と音符は 少しはなして書きます。書かなければ、♯・♭は 曲の調のとおりにつきます（♮を書くと、その音は もとの高さ）。</small></p>
      <div id="hwPos" class="hwpos"></div>
      <div id="hwMap" class="hwmap" aria-hidden="true"></div>
      <canvas id="hwCanvas" height="${H}" style="width:100%;height:${H}px;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;border-radius:12px;border:1px solid var(--border);background:#fff;cursor:crosshair;display:block"></canvas>
      <div class="dlgfoot"><div id="hwRead" class="hwread" aria-live="polite"></div><button class="tbtn" id="hwClose">とじる</button><button class="tbtn" id="hwPlay">▶ 聞く</button><button class="tbtn primary" id="hwOk">楽譜に入れる</button></div></div>`;
    document.body.appendChild(dlg);
    cv = dlg.querySelector('#hwCanvas');
    c2 = cv.getContext('2d');
    const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    cv.addEventListener('pointerdown', (e) => { e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (er) { /* 古いブラウザ */ } curS = [pos(e)]; strokes.push(curS); paint(); });
    cv.addEventListener('pointermove', (e) => { if (!curS) return; const q = pos(e), l = curS[curS.length - 1]; if (Math.hypot(q.x - l.x, q.y - l.y) < 1) return; curS.push(q); paint(); });
    // 長おし・右クリック・つかんで動かす で出る ブラウザのメニュー（「名前を付けて保存」など）を出さない
    for (const ev of ['contextmenu', 'dragstart', 'selectstart']) cv.addEventListener(ev, (e) => e.preventDefault());
    cv.draggable = false;
    const up = () => { if (!curS) return; curS = null; read(); };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    dlg.querySelector('#hwClef').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; clef = b.dataset.c; read(); };
    dlg.querySelector('#hwUndo').onclick = () => { strokes.pop(); read(); };
    dlg.querySelector('#hwClear').onclick = () => { strokes = []; read(); };
    dlg.querySelector('#hwClose').onclick = () => dlg.close();
    dlg.querySelector('#hwPlay').onclick = play;
    dlg.querySelector('#hwOk').onclick = insert;
    dlg.querySelector('#hwWhere').onchange = read;
    dlg.querySelector('#hwHelpBtn').onclick = (e) => { const h = dlg.querySelector('#hwHelp'); h.hidden = !h.hidden; e.currentTarget.setAttribute('aria-expanded', String(!h.hidden)); place(); };
  }
  // 吹き出し：マス目の「音が入る場所」を しっぽで指す。指せないとき（楽譜の画面・せまい画面）は、ふつうの窓にする
  let placedAt = -1;
  function place(scroll) {
    const tr = typeof track === 'function' ? track() : null;
    const g = document.querySelector('#cv'), sc = document.querySelector('#scroller');
    const r = g && g.getBoundingClientRect();
    const st = dlg.style, tail = dlg.querySelector('.hwtail'), ln = dlg.querySelector('.hwline');
    const plain = () => { dlg.classList.remove('balloon'); st.left = st.top = st.margin = ''; dlg.querySelector('#hwTitle').textContent = '手書きで入力'; };
    if (!tr || tr.type !== 'melody' || !r || !sc || r.width < 200 || r.height < 60 || typeof ppt !== 'function') return plain();
    const at = startAt(tr), k = ppt();
    if (scroll || at !== placedAt) { // 入る場所が 画面の外なら、マス目を そこまで動かす（開いたとき・場所が変わったときだけ）
      const xa = at * k, vis = sc.clientWidth - LW;
      if (xa < sc.scrollLeft || xa > sc.scrollLeft + vis - 60) sc.scrollLeft = Math.max(0, xa - vis * 0.3);
      placedAt = at;
    }
    const vw = window.innerWidth, vh = window.innerHeight, w = dlg.offsetWidth, h = dlg.offsetHeight;
    const x = Math.max(r.left + LW, Math.min(r.right - 6, r.left + LW + at * k - sc.scrollLeft));
    const want = r.top + 30 + 64; // 上の目もり＋マス2つ分は 見せておく
    const top = Math.max(8, Math.min(want, vh - 8 - h));
    if (top < r.top + 30 + 8) return plain(); // マス目を かくしてしまう高さなら、しっぽは出さない
    // 書いているとちゅうで 窓が横に動くと書きにくいので、しっぽが 窓のはばに おさまる間は、窓は動かさない
    const cur = dlg.classList.contains('balloon') && !scroll ? parseFloat(st.left) : NaN;
    const left = cur === cur && x >= cur + 26 && x <= cur + w - 26 && cur + w <= vw - 8 ? cur : Math.max(8, Math.min(vw - 8 - w, x - w * 0.28));
    dlg.classList.add('balloon');
    st.margin = '0'; st.left = left + 'px'; st.top = top + 'px';
    const tx = Math.max(26, Math.min(w - 26, x - left)) - dlg.clientLeft;
    tail.style.left = tx + 'px';
    ln.style.left = tx + 'px'; ln.style.height = Math.max(0, top - r.top - 12) + 'px';
    dlg.querySelector('#hwTitle').textContent = 'ここに 手書きで入力';
  }
  function size() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(280, Math.round(cv.getBoundingClientRect().width));
    cv.width = W * dpr; cv.height = H * dpr;
    c2.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  // t（チック）が、何小節目か。曲の終わりより先は、さいごの小節と同じ長さで ふえていくと考える
  function barAt(t) {
    const tot = totalTicks();
    if (t < tot) { const b = barOf(t); return { b, s: barStart(b), l: barStart(b + 1) - barStart(b) }; }
    const l = Math.max(1, tot - barStart(song.bars - 1)), k = Math.floor((t - tot) / l);
    return { b: song.bars + k, s: tot + k * l, l };
  }
  function barAtIndex(b) { const tot = totalTicks(); if (b < song.bars) return { b, s: barStart(b), l: barStart(b + 1) - barStart(b) }; const l = Math.max(1, tot - barStart(song.bars - 1)); return { b, s: tot + (b - song.bars) * l, l }; }
  function posText(t, short) {
    const bi = barAt(t), beatLen = 192 / (meterAt(Math.min(bi.b, song.bars - 1))[1] || 4), beat = (t - bi.s) / beatLen;
    const bt = beat < 0.01 ? '' : `${Math.floor(beat) + 1}拍目${beat % 1 > 0.01 ? 'のとちゅう' : ''}`;
    return short ? `${bi.b + 1}小節${bt ? '・' + bt : ''}` : `${bi.b + 1}小節目${bt ? 'の ' + bt : ''}`;
  }
  function startAt(tr) { return dlg.querySelector('#hwWhere').value === 'cursor' ? Math.max(0, ui.startTick || 0) : tr.notes.reduce((m, n) => Math.max(m, n.s + n.l), 0); }
  // 小節の地図：今ある音（灰色）と、これから入る音（色）
  function drawMap(tr, at0, end) {
    const el = dlg.querySelector('#hwMap');
    const bA = barAt(at0).b, bB = barAt(Math.max(at0, end - 1)).b;
    const first = Math.max(0, bA - 1), last = Math.min(first + 7, Math.max(bB, bA + 2));
    let h = '';
    for (let b = first; b <= last; b++) {
      const bi = barAtIndex(b); const seg = (s, e, cls) => { const a = Math.max(s, bi.s), z = Math.min(e, bi.s + bi.l); return z > a ? `<i class="${cls}" style="left:${(((a - bi.s) / bi.l) * 100).toFixed(1)}%;width:${(((z - a) / bi.l) * 100).toFixed(1)}%"></i>` : ''; };
      let inner = '';
      for (const n of tr.notes) inner += seg(n.s, n.s + n.l, 'old');
      for (const r of result) if (r.at != null) inner += seg(r.at, r.at + r.l, r.kind === 'rest' ? 'new rest' : 'new');
      h += `<div class="hwbox${b >= song.bars ? ' add' : ''}${b >= bA && b <= bB && end > at0 ? ' hit' : ''}"><b>${b + 1}</b>${inner}${b === bA ? `<u style="left:${(((at0 - bi.s) / bi.l) * 100).toFixed(1)}%"></u>` : ''}</div>`;
    }
    el.innerHTML = h;
  }
  function kcNow() { return keyCount(song.key || 0, song.scale === 'minor'); }
  function read() {
    result = recognize(strokes, G, YB, clef, kcNow());
    const trNow = typeof track === 'function' ? track() : null;
    if (trNow && trNow.type === 'melody') {
      const at0 = startAt(trNow); let at = at0;
      for (const r of result) if (r.kind !== 'unknown') { r.at = at; at += r.l; }
      dlg.querySelector('#hwPos').textContent = `入る場所：${posText(at0)} から` + (at > at0 ? `（${posText(at - 1).replace(/の .*$/, '')} まで）` : '') + (barAt(Math.max(at0, at - 1)).b >= song.bars ? '　※小節が ふえます' : '');
      drawMap(trNow, at0, at);
    }
    paint();
    const good = result.filter((r) => r.kind !== 'unknown');
    dlg.querySelector('#hwRead').textContent = !strokes.length ? 'ここに、読み取った音が出ます。' : good.length ? '読み取り：' + result.map((r) => r.label).join('　') : 'まだ 音符に見えません。たま（丸）と 棒を、はっきり書いてみてください。';
    dlg.querySelector('#hwOk').disabled = !good.length;
    dlg.querySelector('#hwPlay').disabled = !good.length;
    for (const b of dlg.querySelectorAll('#hwClef button')) b.classList.toggle('on', b.dataset.c === clef);
    place();
  }
  function paint() {
    const acc = cssVar('--accent', '#6c4cf1');
    c2.clearRect(0, 0, W, H);
    c2.fillStyle = '#fff'; c2.fillRect(0, 0, W, H);
    // 五線と、上下の うすい線（加線の場所のめやす）
    c2.lineWidth = 1;
    for (let i = -3; i <= 7; i++) { const y = YB - i * G + 0.5; const main = i >= 0 && i <= 4; c2.strokeStyle = main ? '#333' : '#e4e4ea'; c2.setLineDash(main ? [] : [4, 6]); c2.beginPath(); c2.moveTo(main ? 10 : 60, y); c2.lineTo(W - 10, y); c2.stroke(); }
    c2.setLineDash([]);
    c2.fillStyle = '#555'; c2.font = '13px "Doremi UI", sans-serif'; c2.textAlign = 'left';
    c2.fillText(clef === 'bass' ? 'ヘ音' : 'ト音', 14, YB - 4 * G - 10);
    const kc = kcNow();
    if (kc) c2.fillText(kc > 0 ? `♯${kc}つ` : `♭${-kc}つ`, 14, YB + 22);
    // 手で書いた線
    c2.strokeStyle = '#111'; c2.lineWidth = 3; c2.lineCap = 'round'; c2.lineJoin = 'round';
    for (const s of strokes) { if (!s.length) continue; c2.beginPath(); c2.moveTo(s[0].x, s[0].y); if (s.length === 1) c2.lineTo(s[0].x + 0.1, s[0].y); for (let i = 1; i < s.length; i++) c2.lineTo(s[i].x, s[i].y); c2.stroke(); }
    // どの小節に入るか：小節がかわる所に、点線と「○小節」
    if (!curS) {
      let pb = -1; c2.font = 'bold 12px "Doremi UI", sans-serif'; c2.textAlign = 'left';
      for (const r of result) {
        if (r.at == null) continue;
        const bi = barAt(r.at);
        if (bi.b !== pb) { const x = Math.max(4, r.x1 - 12) + 0.5; c2.strokeStyle = acc; c2.globalAlpha = 0.7; c2.lineWidth = 1.5; c2.setLineDash([5, 4]); c2.beginPath(); c2.moveTo(x, YB - 4 * G - 14); c2.lineTo(x, YB + 14); c2.stroke(); c2.setLineDash([]); c2.globalAlpha = 1; c2.fillStyle = acc; c2.fillText(posText(r.at, true), x + 3, YB - 4 * G - 20 - (pb < 0 ? 0 : 0)); pb = bi.b; }
      }
    }
    // 読み取った結果：たまの場所に 色の丸、下に 名前
    c2.font = '12px "Doremi UI", sans-serif'; c2.textAlign = 'center';
    for (const r of curS ? [] : result) {
      c2.fillStyle = r.kind === 'unknown' ? '#c33' : acc;
      c2.fillText(r.kind === 'unknown' ? '？' : r.kind === 'rest' ? '休み' : r.name, r.kind === 'note' ? r.hx : r.x, H - 10);
      if (r.kind !== 'note') continue;
      c2.globalAlpha = 0.45; c2.strokeStyle = acc; c2.lineWidth = 2.5;
      for (const h of r.chord || [r]) { c2.beginPath(); c2.ellipse(h.hx, YB - (h.step * G) / 2, G * 0.68, G * 0.48, -0.3, 0, Math.PI * 2); if (r.l / (r.dot ? 1.5 : 1) >= 96) c2.stroke(); else c2.fill(); if (h.accS) { c2.globalAlpha = 0.9; c2.font = '20px "Doremi UI", sans-serif'; c2.fillText(h.accS, h.hx - G * 1.5, YB - (h.step * G) / 2 + 7); c2.font = '12px "Doremi UI", sans-serif'; c2.globalAlpha = 0.45; } }
      c2.globalAlpha = 1;
    }
    if (!curS) {
      c2.strokeStyle = acc; c2.fillStyle = acc; c2.lineWidth = 2; c2.globalAlpha = 0.6; c2.font = 'bold 12px "Doremi UI", sans-serif';
      let prev = null;
      for (const r of result) {
        if (r.kind === 'unknown') continue;
        if (r.kind === 'note' && r.tied && prev && prev.kind === 'note') { const y = YB - (r.step * G) / 2 + G * 0.8; c2.beginPath(); c2.moveTo(prev.hx, y); c2.quadraticCurveTo((prev.hx + r.hx) / 2, y + G * 0.7, r.hx, y); c2.stroke(); }
        if (r.trip) c2.fillText('3', r.kind === 'note' ? r.hx : r.x, H - 24);
        prev = r;
      }
      c2.globalAlpha = 1;
    }
  }
  function target() {
    const tr = typeof track === 'function' ? track() : null;
    if (!tr || tr.type !== 'melody') { toast('メロディのトラックをえらんでから、手書きをひらいてください'); return null; }
    if (locked(tr)) { toast('このトラックは、ロックされています'); return null; }
    return tr;
  }
  // 入れる音の一覧（タイで つないだ音は、前の音を のばして 1つにする）
  function events(items) {
    const ev = []; let at = 0, last = null;
    for (const it of items) {
      if (it.kind === 'note') { if (it.tied && last && last.s + last.l === at) last.l += it.l; else { last = { s: at, ps: (it.chord || [it]).map((h) => h.p), l: it.l }; ev.push(last); } } else last = null;
      at += it.l;
    }
    return { ev, total: at };
  }
  function play() {
    const tr = target(); if (!tr) return;
    const ctx = ensureAudio(); const sec = 60 / (song.bpm || 100) / 48; let t = ctx.currentTime + 0.05;
    for (const e of events(result.filter((r) => r.kind !== 'unknown')).ev) for (const q of e.ps) Sound.playNote(ctx, previewOut, tr.inst, q, t + e.s * sec, e.l * sec * 0.95, 0.8, tr.real !== false);
  }
  function insert() {
    const tr = target(); if (!tr) return;
    const items = result.filter((r) => r.kind !== 'unknown');
    if (!items.length) return;
    const at = startAt(tr), E = events(items);
    let n = 0;
    edit(() => { for (const e of E.ev) for (const q of e.ps) { tr.notes.push({ s: at + e.s, p: q, l: e.l }); n++; } ensureLength(at + E.total); }, '手書きで入力');
    strokes = []; read();
    toast(`${n}この音を入れました。つづけて書けます`);
  }
  function open() {
    if (!target()) return;
    if (!dlg) build();
    const tr = track();
    const avg = tr.notes.length ? tr.notes.reduce((a, n) => a + n.p, 0) / tr.notes.length : /bass|tuba|trombone|bassoon|cello|contrabass/.test(tr.inst || '') ? 45 : 67;
    clef = avg < 56 ? 'bass' : 'treble';
    strokes = []; curS = null;
    dlg.querySelector('#hwHelp').hidden = true; placedAt = -1;
    dlg.showModal();
    size(); read(); place(true);
  }
  if (typeof window !== 'undefined') window.addEventListener('resize', () => { if (dlg && dlg.open) { size(); paint(); place(); } });
  return { open, recognize, pitchOf, keyCount, _strokes: () => strokes, _set: (s) => { strokes = s; read(); }, _result: () => result };
})();
