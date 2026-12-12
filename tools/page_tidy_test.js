// ページ数をととのえる：あと少しで1ページへる曲は五線を少し小さくする（自動）／「○ページにおさめる」
const { chromium } = require('playwright');
const E = (st, o, ty, d) => `<note><pitch><step>${st}</step><octave>${o}</octave></pitch><duration>${d}</duration><voice>1</voice><type>${ty}</type></note>`;
const PAT = [() => E('C', 5, 'quarter', 4) + E('D', 5, 'quarter', 4) + E('E', 5, 'half', 8), () => E('G', 4, 'eighth', 2).repeat(4) + E('A', 4, 'quarter', 4) + E('B', 4, 'quarter', 4), () => E('E', 5, '16th', 1).repeat(8) + E('D', 5, 'eighth', 2).repeat(4), () => E('C', 5, 'whole', 16)];
const NAMES = ['Flute', 'Clarinet', 'Violin', 'Cello'];
const mk = (bars, parts) => `<?xml version="1.0"?><score-partwise><work><work-title>Layout ${bars}</work-title></work><part-list>${NAMES.slice(0, parts).map((n, i) => `<score-part id="P${i}"><part-name>${n}</part-name></score-part>`).join('')}</part-list>${NAMES.slice(0, parts).map((n, i) => `<part id="P${i}">` + Array.from({ length: bars }, (_, k) => `<measure number="${k + 1}">${k === 0 ? '<attributes><divisions>4</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>' : ''}${PAT[k % 4]()}</measure>`).join('') + '</part>').join('')}</score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate(async (X) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const load = async (x) => { const sg = await MusicXMLImport.readFile(new TextEncoder().encode(x).buffer, 'a.musicxml'); loadSong(sanitizeSong(JSON.parse(JSON.stringify(sg)))); };
    const ids = () => song.tracks.map((t) => t.id);
    // 印刷のとおりに組む → ページ数・五線の高さ・ととのえ方・1ページに入らない段がないか
    const fit = (set) => { song.score = { ...(song.score || {}) }; delete song.score.fitPages; delete song.score.size; Object.assign(song.score, set || {});
      const svg = scoreSvg(ids()); const L = Notation.lastLayout; const R = pageRatio(printPaper); const pages = Notation.paginate(svg, L, R); const PH = L.width * R;
      return { n: pages.length, mm: Math.round(printFit.mm * 100) / 100, tidy: printFit.tidy, fits: L.systems.every((s, i) => s.y1 - s.y0 + 34 + (i === 0 ? L.systems[0].y0 : 46) <= PH + 0.5), bars: L.systems.reduce((a, s) => a + s.bars.length, 0) }; };
    const o = {};
    await load(X.a40); o.a40 = fit(); o.a40fix = fit({ size: '1' });
    await load(X.a24); o.a24 = fit();
    await load(X.a100); o.a100 = fit(); o.a100p2 = fit({ fitPages: 2 }); o.a100p4 = fit({ fitPages: 4 });
    // 裏で組むときも同じ
    { song.score.fitPages = 2; const { o: po, a } = scorePlan(ids()); const res = await scoreFullAsync(po, a); o.worker = { n: res.pages.length, tidy: res.tidy, mm: Math.round(res.mm * 100) / 100 }; delete song.score.fitPages; }
    await load(X.q40); o.q40 = fit();
    await load(X.q100); o.q100 = fit(); o.q100p1 = fit({ fitPages: 1 });
    // 画面：えらぶ所と、ひとこと
    await load(X.a100); openScore();
    const fp = document.querySelector('#scoreSide [data-fp]');
    o.hasSel = !!fp && fp.value === '';
    fp.value = '2'; fp.onchange(); await new Promise((r2) => setTimeout(r2, 400));
    o.saved = song.score.fitPages; o.info = document.querySelector('#scFitInfo').textContent;
    fp.value = ''; fp.onchange(); o.cleared = song.score.fitPages === undefined;
    o.san = [0, 5, 2.5, 'x', 3].map((v) => String(sanitizeSong({ ...JSON.parse(JSON.stringify(song)), score: { ...song.score, fitPages: v } }).score.fitPages)).join(',');
    // フルスコア（5パートより多い・つめて組む）は、自動では変えない
    return o;
  }, { a40: mk(40, 1), a24: mk(24, 1), a100: mk(100, 1), q40: mk(40, 4), q100: mk(100, 4) });
  const ok = {};
  ok['40小節・1段譜：2ページ目に1段だけ残る → 五線を少し小さくして 1ページ（6mm 以上）'] = r.a40.n === 1 && r.a40.mm >= 6 && r.a40.mm < 7 && r.a40.tidy === 'save';
  ok['五線の大きさを自分でえらんだときは、自動では変えない'] = r.a40fix.tidy === '' && r.a40fix.n === 2;
  ok['24小節：もともと1ページ → 7mm のまま'] = r.a24.n === 1 && r.a24.mm === 7 && r.a24.tidy === '';
  ok['100小節：さいごのページが うすくない → 7mm のまま 3ページ'] = r.a100.n === 3 && r.a100.mm === 7 && r.a100.tidy === '';
  ok['「2ページにおさめる」：2ページになる（五線 4mm 以上）'] = r.a100p2.n === 2 && r.a100p2.mm >= 4 && r.a100p2.tidy === 'fit';
  ok['「4ページにおさめる」：もう入っているので、そのまま'] = r.a100p4.n === 3 && r.a100p4.mm === 7 && r.a100p4.tidy === '';
  ok['裏で組むとき（印刷のページ）も同じ'] = r.worker.n === 2 && r.worker.tidy === 'fit' && r.worker.mm === r.a100p2.mm;
  ok['4パート・40小節：4ページ（さいごは1段だけ）→ 2ページ（5.2mm 以上）'] = r.q40.n === 2 && r.q40.mm >= 5.2 && r.q40.tidy === 'save';
  ok['4パート・100小節：9ページ → 5ページ'] = r.q100.n <= 5 && r.q100.mm >= 5.2;
  ok['入りきらないとき：4mm より小さくしないで、知らせる'] = r.q100p1.n > 1 && r.q100p1.mm >= 3.99 && r.q100p1.mm <= 4.2 && r.q100p1.tidy === 'over';
  ok['どの組み方でも、小節はへらない・1段はページに入る'] = [r.a40, r.a100p2, r.q40, r.q100, r.q100p1].every((x) => x.fits) && r.a40.bars === 40 && r.a100p2.bars === 100 && r.q100p1.bars === 100;
  ok['楽譜の画面に「ページ数」があり、えらぶと曲に入って、ひとことが出る'] = r.hasSel && r.saved === 2 && /2ページ/.test(r.info) && /おさめました/.test(r.info) && r.cleared;
  ok['こわれた値は すてる'] = r.san === 'undefined,undefined,undefined,undefined,3';
  ok['エラーなし'] = errs.length === 0;
  console.log(JSON.stringify({ r, ok, errs }, null, 1));
  await b.close();
})();
