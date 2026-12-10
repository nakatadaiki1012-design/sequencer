// 原譜で、同じ高さの音が「あいだにほかの音をはさんで」タイでつながっている所：あとの音を消さない（休符にしない）。
// ふつうのタイ（となりの音）は今までどおり1つの長い音にする
const { chromium } = require('playwright');
const N = (st, tie = '') => `<note><pitch><step>${st}</step><octave>5</octave></pitch><duration>1</duration>${tie ? `<tie type="${tie}"/>` : ''}<voice>1</voice><type>16th</type>${tie ? `<notations><tied type="${tie}"/></notations>` : ''}</note>`;
const XML = `<?xml version="1.0"?><score-partwise><part-list><score-part id="C"><part-name>Clarinet</part-name></score-part></part-list>
<part id="C"><measure number="1"><attributes><divisions>4</divisions><time><beats>1</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
${N('A', 'start')}${N('D')}${N('E')}${N('A', 'stop')}</measure><measure number="2">${N('B', 'start')}${N('B', 'stop')}${N('C')}${N('D')}</measure></part></score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate(async (XML) => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); const sg = await MusicXMLImport.readFile(new TextEncoder().encode(XML).buffer, 'a.musicxml'); return sg.tracks[0].notes.map((n) => [n.s, n.l, n.p]); }, XML);
  const ok = {
    'はさんだタイ：あとの A が消えない（4つの音）': JSON.stringify(r.slice(0, 4).map((x) => x[2])) === JSON.stringify([81, 74, 76, 81]),
    'となりの音のタイは1つの長い音': r.length === 7 && r[4][1] === 2 * r[1][1],
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); await b.close();
})();
