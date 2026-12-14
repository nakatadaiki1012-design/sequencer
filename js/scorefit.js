// 印刷の楽譜を、用紙に合わせて組む（五線の大きさ・用紙をえらぶ）。画面（app.js）と、裏で組む作業（scoreworker.js）の両方で使う
// 使い方：ScoreFit.run(opts, { papers, target, auto, margin }) → { svg, layout, paperIdx, mm, scale }
const ScoreFit = (() => {
  // よはく m：数字（上下左右とも同じ）か、{ t, b, l, r }（mm）
  const iw = (P, m) => (typeof m === 'object' && m ? P.w - m.l - m.r : P.w - 2 * m); // よはくの内がわのはば（mm）
  const ratio = (P, m) => (typeof m === 'object' && m ? P.h - m.t - m.b : P.h - 2 * m) / iw(P, m); // ページの高さ ÷ はば
  // 1段がページに入る、いちばん大きな五線の大きさ（scale）。段の高さ（楽譜の単位）は、五線の大きさではほとんど変わらないので、1回組んだ地図から計算できる
  function fitScaleOf(L, OUTW, P, m, scaleNow) {
    if (!L || !L.systems.length) return scaleNow;
    const top0 = L.systems[0].y0;
    let need = 0;
    L.systems.forEach((sy, i) => { need = Math.max(need, (sy.y1 - sy.y0) + 34 + (i === 0 ? top0 : 46)); });
    // ページの高さ（単位）＝ (OUTW/scale)・比 ≧ need → scale ≦ OUTW・比 / need
    return (OUTW * ratio(P, m)) / need;
  }
  function fitToPaper(o, P, m, targetMm, L0) {
    const OUTW = o.width || 780;
    o.pageRatio = ratio(P, m);
    const want = targetMm ? (targetMm * OUTW) / (32 * iw(P, m)) : +o.scale || 1;
    let scale = Math.min(want, L0 ? fitScaleOf(L0, OUTW, P, m, want) * 0.99 : want);
    let svg = '';
    for (let it = 0; it < 3; it++) {
      o.scale = scale;
      o.unitMm = (iw(P, m) * scale) / OUTW; // 楽譜の 1 が、紙の上で何 mm か（文字を小さくしすぎないために使う）
      svg = Notation.render(o);
      const f = fitScaleOf(Notation.lastLayout, OUTW, P, m, scale);
      if (scale <= f * 1.0005) break;
      scale = f * 0.99; // 段の組み方が変わって、少しはみ出した：もう一度
    }
    return { svg, mm: (32 * (+o.scale || 1) * iw(P, m)) / OUTW, scale };
  }
  // ページ数をととのえる（組んだあとに、五線の大きさを少しだけ変えて組みなおす）
  //   ① a.pages（1〜4）：そのページ数におさまる、いちばん大きな五線にする（五線 4mm まで）
  //   ② 自動（a.auto）で、さいごのページに少しだけ残るとき：五線を少し小さくして、ページをへらす（1段譜は 6mm まで）
  //   どちらも、小さな曲だけ（大きな曲は、組みなおしに時間がかかるので そのまま）
  // かえす tidy：'fit'＝①でおさめた・'over'＝①でおさまらなかった・'save'＝②で1ページへらした
  const MIN_MM = 4; // これより小さい五線にはしない（読めなくなる）
  function tidyPages(o, P, m, r, a) {
    const OUTW = o.width || 780, R = ratio(P, m);
    const mmOf = (sc) => (32 * sc * iw(P, m)) / OUTW;
    const nOf = (L) => (Notation.pagePlan ? Notation.pagePlan(L, R).length : 1);
    let best = { svg: r.svg, L: Notation.lastLayout, scale: r.scale, n: nOf(Notation.lastLayout) };
    const done = (tidy) => { if (Notation.lastLayout !== best.L) Notation.lastLayout = best.L; return { svg: best.svg, mm: mmOf(best.scale), scale: best.scale, pages: best.n, tidy }; };
    const small = (o.bars || 0) * ((o.parts || []).length || 1) <= 2400;
    if (o.partMode || !small || best.n < 2) return done('');
    const at = (sc) => { o.scale = sc; o.unitMm = (iw(P, m) * sc) / OUTW; const svg = Notation.render(o); const L = Notation.lastLayout; return { svg, L, scale: sc, n: nOf(L) }; };
    const want = +a.pages >= 1 && +a.pages <= 4 ? +a.pages : 0;
    if (want) {
      if (best.n <= want) return done('');
      // ページ数は、五線の大きさの2乗にだいたい比例する（1段の小節がふえ、1ページの段もふえる）
      let hi = best, lo = null;
      for (let it = 0; it < 6 && !lo; it++) {
        const sc = Math.max((MIN_MM / mmOf(1)), hi.scale * Math.sqrt(want / hi.n) * 0.97);
        if (sc >= hi.scale * 0.999) break;
        const t = at(sc);
        if (t.n <= want) lo = t; else hi = t;
        if (mmOf(sc) <= MIN_MM + 0.001) break;
      }
      if (!lo) { best = hi; return done('over'); }
      // 入った。もう少し大きくても入るか、1回だけためす
      if (hi.scale > lo.scale * 1.04) { const t = at((hi.scale + lo.scale) / 2); if (t.n <= want) lo = t; }
      best = lo;
      return done('fit');
    }
    if (!a.auto || o.tight) return done('');
    // さいごのページが うすい（1〜2段だけ、または ほかのページの半分より少ない）ときだけ
    const thin = (L) => { const cnt = Notation.pageCounts(L, R); return cnt.length > 1 && cnt[cnt.length - 1] < Math.max(3, Math.max(...cnt) * 0.45); };
    if (!thin(best.L)) return done('');
    // どこまで小さくしてよいか：1段の五線が多いほど、小さくてもよい（1段譜 6mm・2段 5.6mm・3段より多い 5.2mm）
    const nSt = (best.L.systems[0].staves || []).length || 1;
    const floor = Math.max(MIN_MM, nSt >= 3 ? 5.2 : nSt === 2 ? 5.6 : 6);
    let saved = false;
    for (const k of [0.95, 0.9, 0.86, 0.8, 0.75]) {
      if (mmOf(r.scale * k) < floor - 0.001) break;
      const t = at(r.scale * k);
      if (t.n < best.n) { best = t; saved = true; if (!thin(t.L)) break; }
    }
    if (o.scale !== best.scale) at(best.scale); // えらんだ大きさで組んだ形にそろえる（設定 o.scale・地図）
    return done(saved ? 'save' : '');
  }
  function run(o, a) {
    const { papers, target, auto } = a;
    const m = a.margin || 12;
    const OUTW = o.width || 780;
    if (!auto) o.scale = +a.size || 1;
    // まず1回組んで段の高さを見て、どの用紙なら五線が 3mm 以上になるかを計算で決める（何度も組みなおさない）
    let L0 = null;
    let pi = 0;
    if (papers.length > 1 || auto) {
      o.scale = (target * OUTW) / (32 * iw(papers[0], m)) || 1;
      o.pageRatio = ratio(papers[0], m);
      o.unitMm = (iw(papers[0], m) * o.scale) / OUTW;
      Notation.render(o);
      L0 = Notation.lastLayout;
      for (let k = 0; k < papers.length; k++) {
        pi = k;
        const Q = papers[k];
        const mm = (32 * Math.min((target * OUTW) / (32 * iw(Q, m)), fitScaleOf(L0, OUTW, Q, m, 1)) * iw(Q, m)) / OUTW;
        if (mm >= 3) break;
      }
    }
    const r = fitToPaper(o, papers[pi], m, auto ? target : null, L0);
    const t = tidyPages(o, papers[pi], m, r, a);
    return { svg: t.svg, layout: Notation.lastLayout, paperIdx: pi, mm: t.mm, scale: t.scale, pages: t.pages, ...(t.tidy ? { tidy: t.tidy } : {}) };
  }
  return { run, ratio, iw, fitScaleOf };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ScoreFit;
