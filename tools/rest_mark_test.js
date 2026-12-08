// 休符の上のフェルマータ：MusicXML から読める（メロディ・打楽器）／楽譜に出る／書き出せる／古いファイルは今までどおり
const { chromium } = require('playwright');
const nt = `<note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note>`;
const un = `<note><unpitched><display-step>C</display-step><display-octave>5</display-octave></unpitched><duration>4</duration><voice>1</voice><type>whole</type></note>`;
const rf = `<note><rest measure="yes"/><duration>4</duration><voice>1</voice><notations><fermata type="upright"/></notations></note>`;
const at = '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time>';
const XML = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part><score-part id="P2"><part-name>Percussion</part-name><midi-instrument id="P2-I1"><midi-channel>10</midi-channel></midi-instrument></score-part></part-list>
<part id="P1"><measure number="1">${at}<clef><sign>G</sign><line>2</line></clef></attributes>${nt}</measure><measure number="2">${rf}</measure><measure number="3">${nt}</measure></part>
<part id="P2"><measure number="1">${at}<clef><sign>percussion</sign></clef></attributes>${un}</measure><measure number="2">${rf}</measure><measure number="3">${un}</measure></part></score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 800 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate(async (xml) => {
    const s = sanitizeSong(JSON.parse(JSON.stringify(MusicXMLImport.parse(xml)))); song = s; cur = 0; version++;
    const fd = Glyphs.svg('fermataAbove', 0, 0, 1, '').match(/d="([^"]{24})/)[1];
    const o = scoreOpts(s.tracks.map((t) => t.id), true); const svg = Notation.render(o); window.__svg = svg; const xo = Notation.musicXML(o);
    const old = sanitizeSong({ ...JSON.parse(JSON.stringify(s)), tracks: s.tracks.map((t) => ({ ...t, restMarks: undefined })) }); song = old; version++;
    const svg2 = Notation.render(scoreOpts(old.tracks.map((t) => t.id), true));
    return { marks: s.tracks.map((t) => t.restMarks), 数: svg.split(fd).length - 1, 古い数: svg2.split(fd).length - 1, 古いに足さない: old.tracks.every((t) => t.restMarks === undefined), 書き出し: (xo.match(/<rest measure="yes"\/>[^]*?<\/note>/g) || []).filter((x) => /fermata/.test(x)).length };
  }, XML);
  await p.evaluate(() => { const s = JSON.parse(JSON.stringify(song)); const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;width:1200px;height:800px;background:#fff;z-index:2147483647;overflow:hidden'; d.innerHTML = window.__svg || ''; document.documentElement.appendChild(d); document.body.style.display = 'none'; });
  if (process.env.OUT) await p.screenshot({ path: process.env.OUT + 'restmark.png', clip: { x: 0, y: 0, width: 900, height: 300 } });
  const ok = { 'メロディ・打楽器の両方で、2小節目の休符のフェルマータを読む': r.marks.every((m) => m && m.length === 1 && m[0].t === 192 && m[0].art[0] === 'ferm'), '楽譜に2つ（各パートに1つ）出る': r.数 === 2, '書き出し：休符にフェルマータ': r.書き出し === 2, '古いファイルは今までどおり（何も出ない・何も足さない）': r.古い数 === 0 && r.古いに足さない, 'エラーなし': errs.length === 0 };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
