// 前打音の ♯／♭ の書き分け：A♯ で書いた前打音は A♯、B♭ で書いたものは B♭ のまま出る
const { chromium } = require('playwright');
const g = (step, alter) => `<note><grace slash="yes"/><pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>5</octave></pitch><voice>1</voice><type>eighth</type></note>`;
const nt = `<note><pitch><step>B</step><octave>5</octave></pitch><duration>2</duration><voice>1</voice><type>half</type></note>`;
const XML = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${g('A', 1)}${nt}${g('B', -1)}${nt}</measure></part></score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 800 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate(async (xml) => {
    const s = sanitizeSong(JSON.parse(JSON.stringify(MusicXMLImport.parse(xml)))); const ns = s.tracks[0].notes.sort((a, c) => a.s - c.s);
    const out = { gr: ns.map((n) => n.gr), gre: ns.map((n) => n.gre) };
    const svgOf = (notes) => { song = sanitizeSong({ ...JSON.parse(JSON.stringify(s)), tracks: [{ ...s.tracks[0], notes }] }); version++; return Notation.render(scoreOpts([song.tracks[0].id], true)); };
    const sharp = Glyphs.svg('accidentalSharp', 0, 0, 1, '').match(/d="([^"]{24})/)[1], flat = Glyphs.svg('accidentalFlat', 0, 0, 1, '').match(/d="([^"]{24})/)[1];
    const cnt = (h) => [h.split(sharp).length - 1, h.split(flat).length - 1];
    out.両方 = cnt(svgOf(ns)); out.シャープだけ = cnt(svgOf([ns[0]])); out.フラットだけ = cnt(svgOf([{ ...ns[1], s: 0 }])); out.古い = cnt(svgOf([{ ...ns[0], gre: undefined }]));
    return out;
  }, XML);
  const ok = { '読み込み：同じ高さ（82）で、書き方（♯＝1、♭＝−1）をおぼえる': r.gr.join() === '82,82' && r.gre.join() === '1,-1', 'A♯ は ♯ で、B♭ は ♭ で書く': r.シャープだけ.join() === '1,0' && r.フラットだけ.join() === '0,1' && r.両方.join() === '1,1', '書き方の情報がない古い音符は、今までどおり（どちらか1つ）': r.古い[0] + r.古い[1] === 1, 'エラーなし': errs.length === 0 };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
