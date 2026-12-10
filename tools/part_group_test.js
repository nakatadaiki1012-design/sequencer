// なかまのかっこ・小節線を、MusicXML の <part-group> のとおりに（ないときは今までどおり楽器のなかまで）
const { chromium } = require('playwright');
const fs = require('fs');
const E = `<note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note>`;
const A = `<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>`;
const SP = (id, n) => `<score-part id="${id}"><part-name>${n}</part-name></score-part>`;
const GS = (n, sym) => `<part-group type="start" number="${n}"><group-symbol>${sym}</group-symbol><group-barline>yes</group-barline></part-group>`;
const GE = (n) => `<part-group type="stop" number="${n}"/>`;
const PARTS = ['A', 'B', 'C', 'D', 'E'].map((id) => `<part id="${id}"><measure number="1">${A}${E}</measure><measure number="2">${E}</measure></part>`).join('');
// フルート＋トランペットを1つのかっこに（楽器のなかまとは ちがう分け方）／クラリネットは外／ホルン2本は別のかっこ（中に brace）
const LIST = GS(1, 'bracket') + SP('A', 'Flute') + SP('B', 'Trumpet') + GE(1) + SP('C', 'Clarinet') + GS(2, 'bracket') + GS(3, 'brace') + SP('D', 'Horn 1') + SP('E', 'Horn 2') + GE(3) + GE(2);
const X1 = `<?xml version="1.0"?><score-partwise><part-list>${LIST}</part-list>${PARTS}</score-partwise>`;
const X0 = `<?xml version="1.0"?><score-partwise><part-list>${['A:Flute', 'B:Trumpet', 'C:Clarinet', 'D:Horn 1', 'E:Horn 2'].map((x) => SP(...x.split(':'))).join('')}</part-list>${PARTS}</score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const af = process.env.AFX && fs.existsSync(process.env.AFX) ? fs.readFileSync(process.env.AFX, 'utf8') : null;
  const r = await p.evaluate(async ([X1, X0, af]) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const load = async (x) => { const sg = await MusicXMLImport.readFile(new TextEncoder().encode(x).buffer, 'a.musicxml'); loadSong(sanitizeSong(JSON.parse(JSON.stringify(sg)))); };
    const all = () => song.tracks.filter((t) => t.type !== 'chord').map((t) => t.id);
    // かっこの数と、それぞれが何段ぶんか（五線1つ＝32。段のあいだもふくむ高さから）
    const brk = (orch) => { song.score = { ...(song.score || {}), orch, ordered: true, hideEmpty: false }; const box = document.createElement('div'); box.innerHTML = Notation.render({ ...scorePlan(all()).o, width: 1300 }); const L = Notation.lastLayout; const n0 = L.systems[0].staves ? L.systems[0].staves.length : 0; return { n: box.querySelectorAll('path.bracket').length, hs: [...box.querySelectorAll('path.bracket')].slice(0, 4).map((q) => { const m = /M[\d.-]+ ([\d.-]+) V([\d.-]+)/.exec(q.getAttribute('d')); return Math.round(m[2] - m[1]); }), staves: n0, sys: L.systems.length }; };
    const o = {};
    await load(X1); o.g1 = song.tracks.map((t) => t.grp).join(','); o.b1 = brk(true); o.b1plain = brk(false);
    const s2 = sanitizeSong({ ...JSON.parse(JSON.stringify(song)), tracks: JSON.parse(JSON.stringify(song.tracks)).map((t, i) => ({ ...t, grp: [1.5, -1, 'x', 200, 2][i] })) }); o.san = s2.tracks.map((t) => String(t.grp)).join(',');
    await load(X0); o.g0 = song.tracks.map((t) => String(t.grp)).join(','); o.b0 = brk(true);
    if (af) { await load(af); o.afG = song.tracks.map((t) => t.grp).join(''); o.afB = brk(true); }
    return o;
  }, [X1, X0, af]);
  const ok = {};
  ok['<part-group> のまとまりを読む（外がわの bracket。中の brace は数えない）'] = r.g1 === '1,1,0,2,2';
  ok['そのとおりに かっこが2つ（フルート＋トランペット／ホルン2本）'] = r.b1.n === 2;
  ok['総譜でない楽譜には かっこを書かない（今までどおり）'] = r.b1plain.n === 0;
  ok['<part-group> がないファイルは、今までどおり（楽器のなかまで）'] = r.g0 === 'undefined,undefined,undefined,undefined,undefined' && r.b0.n >= 1;
  ok['こわれた値は すてる'] = r.san === 'undefined,undefined,undefined,undefined,2';
  if (af) ok['アッフェローチェ：木管・クラリネット・サックス・ホルン＋トランペット・トロンボーン〜弦バス の5つ'] = /^1+2+3+4+5+0+$/.test(r.afG) && r.afB.n === 5 * r.afB.sys;
  ok['エラーなし'] = errs.length === 0;
  console.log(JSON.stringify({ r, ok, errs }, null, 1));
  await b.close();
})();
