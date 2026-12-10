// 5/8・7/8 の はた（れんこう）のまとめ方：2＋3 か 3＋2 か（beamGrp）
const { chromium } = require('playwright');
const fs = require('fs');
const N = (bm) => `<note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>eighth</type>${bm ? `<beam number="1">${bm}</beam>` : ''}</note>`;
const R = (d) => `<note><rest/><duration>${d}</duration><voice>1</voice></note>`;
const Q = (d) => `<note><pitch><step>C</step><octave>5</octave></pitch><duration>${d}</duration><voice>1</voice></note>`;
const HEAD = '<attributes><divisions>2</divisions><key><fifths>0</fifths></key><time><beats>5</beats><beat-type>8</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>';
const mk = (ms) => `<?xml version="1.0"?><score-partwise><part-list><score-part id="C"><part-name>Flute</part-name></score-part></part-list><part id="C">${ms.map((m, i) => `<measure number="${i + 1}">${i === 0 ? HEAD : ''}${m}</measure>`).join('')}</part></score-partwise>`;
const E5 = N().repeat(5);
// ① 休符のあと3つ（2＋3）→ 8分5つ → 付点4分＋4分（3＋2 にもどる）→ 8分5つ → 4/4 → 5/8 にもどる（じどうにもどる）
const X1 = mk([R(2) + N().repeat(3), E5, Q(3) + Q(2), E5, '<attributes><time><beats>4</beats><beat-type>4</beat-type></time></attributes>' + N().repeat(8), '<attributes><time><beats>5</beats><beat-type>8</beat-type></time></attributes>' + E5]);
// ② <beam> があるとき：2＋3 でつないである
const X2 = mk([N('begin') + N('end') + N('begin') + N('continue') + N('end'), E5]);
// ③ きめ手がない（8分5つだけ）→ 何も書かない
const X3 = mk([E5, E5]);
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const af = process.env.AFX && fs.existsSync(process.env.AFX) ? fs.readFileSync(process.env.AFX, 'utf8') : null;
  const r = await p.evaluate(async ([X1, X2, X3, af]) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const load = async (x) => { const sg = await MusicXMLImport.readFile(new TextEncoder().encode(x).buffer, 'a.musicxml'); loadSong(sanitizeSong(JSON.parse(JSON.stringify(sg)))); };
    const draw = () => Notation.render({ ...scoreOpts(song.tracks.map((t) => t.id), true), width: 1300 });
    const o = {};
    await load(X1); o.g1 = JSON.stringify(song.beamGrp || null);
    const a = draw(); const keep = song.beamGrp; delete song.beamGrp; const a0 = draw();
    song.beamGrp = { 0: '3+2' }; const a32 = draw();
    song.beamGrp = { 0: '2+2' }; const aBad = draw(); // 拍子と合わない → 今までどおり
    song.beamGrp = keep;
    o.diff = a !== a0; o.same32 = a32 === a0; o.bad = aBad === a0;
    // 小節を足すと、番号がずれる
    shiftBarMarks(0, 2); o.shift = JSON.stringify(song.beamGrp); shiftBarMarks(0, -2);
    // こわれた値
    const s2 = sanitizeSong({ ...JSON.parse(JSON.stringify(song)), beamGrp: { 0: '2+3', 1: 'x', '-1': '2+3', 2: 5, 3: '2+3+', a: '2+3' } }); o.san = JSON.stringify(s2.beamGrp);
    const s3 = sanitizeSong({ ...JSON.parse(JSON.stringify(song)), beamGrp: 'zz' }); o.san3 = s3.beamGrp === undefined;
    // 画面（小節から変える）でえらぶ
    delete song.beamGrp; openBarDialog(1);
    o.rowShown = document.querySelector('#barGrpRow').style.display !== 'none';
    o.opts = [...document.querySelectorAll('#barGrp option')].map((x) => x.value).join(',');
    document.querySelector('#barGrp').value = '2+3'; document.querySelector('#barGrp').onchange();
    document.querySelector('#barOk').click();
    o.dlg = JSON.stringify(song.beamGrp || null);
    openBarDialog(4); o.rowHid = document.querySelector('#barGrpRow').style.display === 'none'; document.querySelector('#dlgBar').close();
    await load(X2); o.g2 = JSON.stringify(song.beamGrp || null);
    await load(X3); o.g3 = JSON.stringify(song.beamGrp || null);
    if (af) { await load(af); o.af = (song.beamGrp || {})[170]; o.afM = String(song.meters[170]); }
    return o;
  }, [X1, X2, X3, af]);
  const ok = {};
  ok['休符のあと8分3つ → 2＋3。付点4分＋4分 → 3＋2 にもどる。拍子が変わったら じどうにもどる'] = r.g1 === '{"0":"2+3","2":"3+2"}';
  ok['2＋3 にすると、楽譜の絵が変わる'] = r.diff;
  ok['3＋2 と書いても、今まで（じどう）と同じ絵'] = r.same32;
  ok['拍子と合わないまとめ方は、使わない（今までと同じ絵）'] = r.bad;
  ok['小節を足すと、番号がずれる'] = r.shift === '{"2":"2+3","4":"3+2"}';
  ok['こわれた値は すてる'] = r.san === '{"0":"2+3"}' && r.san3;
  ok['<beam> があれば、そのとおり（2＋3）'] = r.g2 === '{"0":"2+3"}';
  ok['きめ手がないときは、何も書かない（今までどおり 3＋2）'] = r.g3 === 'null';
  ok['5/8 の小節では「はたのまとめ方」がえらべる'] = r.rowShown && r.opts === ',3+2,2+3';
  ok['えらぶと、その小節に入る'] = r.dlg === '{"1":"2+3"}';
  ok['4/4 の小節では出ない'] = r.rowHid;
  if (af) ok['アッフェローチェ：171小節目（5/8）から 2＋3'] = r.af === '2+3' && r.afM === '5,8';
  ok['エラーなし'] = errs.length === 0;
  console.log(JSON.stringify({ r, ok, errs }, null, 1));
  await b.close();
})();
