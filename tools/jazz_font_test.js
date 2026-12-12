// 記号と文字の形「ジャズ（手書き風）」：Petaluma の記号と字で楽譜を書く。えらばなければ今までと同じ
const { chromium } = require('playwright');
const E = `<note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>`;
const XML = `<?xml version="1.0"?><score-partwise><work><work-title>Jazz Test</work-title></work><part-list><score-part id="A"><part-name>Flute</part-name></score-part></part-list><part id="A">
<measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><direction placement="above"><direction-type><words font-weight="bold">Swing</words></direction-type><sound tempo="120"/></direction>${E.repeat(4)}</measure><measure number="2">${E.repeat(4)}</measure></part></score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const reqs = []; p.on('request', (q) => { if (/glyphs_jazz|jazz\.css|petaluma/.test(q.url())) reqs.push(q.url().split('/').pop()); });
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate(async (XML) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const sg = await MusicXMLImport.readFile(new TextEncoder().encode(XML).buffer, 'a.musicxml'); loadSong(sanitizeSong(JSON.parse(JSON.stringify(sg))));
    const ids = () => song.tracks.map((t) => t.id);
    const draw = () => Notation.render({ ...scoreOpts(ids(), true), width: 1000 });
    const o = {};
    const plain0 = draw();
    o.notLoaded = typeof GlyphsJazz === 'undefined'; // えらぶまでは読まない
    // 画面でえらぶ
    openScore();
    const sel = document.querySelector('#scoreSide [data-s="musicFont"]');
    o.hasSel = !!sel && sel.value === '';
    sel.value = 'jazz'; sel.oninput(); sel.onchange();
    o.saved = song.score.musicFont;
    await loadJazz(); await new Promise((r2) => setTimeout(r2, 300));
    o.loaded = typeof GlyphsJazz !== 'undefined';
    const jz = draw();
    o.jazzFont = /font-family="'Sora Jazz',/.test(jz);
    o.jazzClef = jz.includes(GlyphsJazz.g.gClef.d) && !jz.includes(Glyphs.g.gClef.d.slice(0, 60) + 'XX');
    o.baseBack = Glyphs.g.gClef.d !== GlyphsJazz.g.gClef.d; // 組みおわったら、もとの形にもどっている
    // 裏で組む（印刷のページ）も同じ
    const { o: po, a: pa } = scorePlan(ids()); const res = await scoreFullAsync(po, pa);
    o.workerJazz = res.svg.includes(GlyphsJazz.g.gClef.d) && /Sora Jazz/.test(res.pages[0]);
    // 画像にするとき、字体を絵の中に入れる
    { const h = document.createElement('div'); h.innerHTML = jz; const svg = h.querySelector('svg'); await embedSerifFont(svg); const st = svg.querySelector('style'); o.embed = !!st && /font-family:'Sora Jazz'/.test(st.textContent); }
    o.fontOk = (await document.fonts.load("16px 'Sora Jazz'", 'Swing')).length > 0 && document.fonts.check("16px 'Sora Jazz'", 'Swing');
    // もどす → 今までとまったく同じ絵
    sel.value = ''; sel.oninput(); sel.onchange();
    o.unsaved = song.score.musicFont === undefined;
    o.same = draw() === plain0;
    // こわれた値
    o.san = sanitizeSong({ ...JSON.parse(JSON.stringify(song)), score: { ...song.score, musicFont: 'xx' } }).score.musicFont === undefined && sanitizeSong({ ...JSON.parse(JSON.stringify(song)), score: { ...song.score, musicFont: 'jazz' } }).score.musicFont === 'jazz';
    return o;
  }, XML);
  const ok = {};
  ok['えらぶまでは、ジャズの記号を読みこまない（重くならない）'] = r.notLoaded;
  ok['楽譜の画面に「記号と文字の形」がある'] = r.hasSel;
  ok['えらぶと曲に入り、記号と字体が読みこまれる'] = r.saved === 'jazz' && r.loaded && reqs.includes('glyphs_jazz.js') && reqs.includes('jazz.css');
  ok['楽譜の記号が Petaluma の形・文字が手書き風になる'] = r.jazzFont && r.jazzClef;
  ok['字体が使える'] = r.fontOk;
  ok['組みおわったら、もとの形にもどる'] = r.baseBack;
  ok['裏で組む印刷のページも ジャズになる'] = r.workerJazz;
  ok['画像にするとき、字体を絵に入れる'] = r.embed;
  ok['「ふつう」にもどすと、今までとまったく同じ絵'] = r.unsaved && r.same;
  ok['こわれた値は すてる'] = r.san;
  ok['エラーなし'] = errs.length === 0;
  console.log(JSON.stringify({ r, ok, reqs, errs }, null, 1));
  await b.close();
})();
