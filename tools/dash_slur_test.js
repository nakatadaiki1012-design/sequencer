// 点線のスラー・「cresc.」＋点線：MusicXML から読める／楽譜に点線で書ける／書き出せる。ふつうのスラーは前と同じ
const { chromium } = require('playwright');
const n = (step, sl) => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type>${sl ? `<notations>${sl}</notations>` : ''}</note>`;
const XML = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${n('C', '<slur type="start" number="1" line-type="dashed"/>')}${n('D', '<slur type="stop" number="1"/>')}${n('E', '<slur type="start" number="1"/>')}${n('F', '<slur type="stop" number="1"/>')}</measure>
<measure number="2"><direction placement="below"><direction-type><words>cresc.</words></direction-type><direction-type><dashes type="start" number="1"/></direction-type></direction>${n('C')}${n('D')}${n('E')}<direction><direction-type><dashes type="stop" number="1"/></direction-type></direction>${n('F')}</measure></part></score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 800 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate(async (xml) => {
    const s = sanitizeSong(JSON.parse(JSON.stringify(MusicXMLImport.parse(xml)))); song = s; cur = 0; version++;
    const tr = s.tracks[0]; const o = scoreOpts([tr.id], true); const svg = Notation.render(o); const xo = Notation.musicXML(o);
    const paths = [...svg.matchAll(/<path class="slur" [^>]*>/g)].map((m) => (/stroke-dasharray/.test(m[0]) ? 'dash' : 'solid'));
    return { slurs: tr.slurs, hp: tr.hairpins, paths, 書き出し: [/line-type="dashed"/.test(xo), /<dashes type="start"/.test(xo), (xo.match(/<slur type="start"/g) || []).length], cresc: /cresc\./.test(svg) };
  }, XML);
  const ok = { '点線のスラーと、ふつうのスラーを読み分ける': r.slurs.length === 2 && r.slurs[0].d === 1 && !r.slurs[1].d, '楽譜：1つ目は点線、2つ目は実線': r.paths.join() === 'dash,solid', '「cresc.」＋点線を読む・書く': r.hp.length === 1 && r.hp[0].w === 1 && r.cresc, '書き出し：点線のスラー・cresc. の点線': r.書き出し[0] && r.書き出し[1] && r.書き出し[2] === 2, 'エラーなし': errs.length === 0 };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
