// 速さのことば：曲のはじめ（1小節目）のものだけを tempoText にする。とちゅう・おわりの「Free Tempo」を1小節目に出さない
const { chromium } = require('playwright');
const w = (s) => `<direction placement="above"><direction-type><words>${s}</words></direction-type></direction>`;
const nt = `<note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note>`;
const mk = (m1, m3) => `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${m1}${nt}</measure><measure number="2">${nt}</measure><measure number="3">${m3}${nt}</measure></part></score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate((xs) => xs.map((x) => MusicXMLImport.parse(x).tempoText || ''), [mk('', w('Free Tempo')), mk(w('Allegro'), w('Free Tempo')), mk(w('Andante'), ''), mk('', '')]);
  const ok = { 'おわりの方の Free Tempo だけ → 1小節目には出さない': r[0] === '', '1小節目の Allegro を使う（あとの Free Tempo は使わない）': r[1] === 'Allegro', '1小節目の Andante': r[2] === 'Andante', 'ことばなし': r[3] === '', 'エラーなし': errs.length === 0 };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); await b.close();
})();
