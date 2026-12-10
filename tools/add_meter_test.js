// 足した拍子（2/4+3/8）：組み合わせをおぼえて「2/4+3/8」と書き、連桁とメトロノームは 8分で 2＋2＋3
const { chromium } = require('playwright');
const fs = require('fs');
const E = (st = 'C') => `<note><pitch><step>${st}</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>eighth</type></note>`;
const T = (x) => `<attributes>${x}</attributes>`;
const XML = `<?xml version="1.0"?><score-partwise><part-list><score-part id="C"><part-name>Clarinet</part-name></score-part></part-list>
<part id="C"><measure number="1">${T('<divisions>2</divisions><key><fifths>0</fifths></key><time><beats>3</beats><beat-type>8</beat-type></time><clef><sign>G</sign><line>2</line></clef>')}${E()}${E()}${E()}</measure>
<measure number="2">${T('<time><beats>2</beats><beat-type>4</beat-type><beats>3</beats><beat-type>8</beat-type></time>')}${E().repeat(7)}</measure>
<measure number="3">${E().repeat(7)}</measure>
<measure number="4">${T('<time><beats>4</beats><beat-type>4</beat-type></time>')}${E().repeat(8)}</measure></part></score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const af = process.env.AFX && fs.existsSync(process.env.AFX) ? fs.readFileSync(process.env.AFX, 'utf8') : null;
  const r = await p.evaluate(async ([XML, af]) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const exp = () => { const o = scoreOpts(song.tracks.map((t) => t.id), true); o.chords = o.chordObjs; return Notation.musicXML(o); };
    const load = async (x) => { const sg = await MusicXMLImport.readFile(new TextEncoder().encode(x).buffer, 'a.musicxml'); loadSong(sanitizeSong(JSON.parse(JSON.stringify(sg)))); };
    await load(XML);
    const sym = JSON.stringify(song.meterSym), met = JSON.stringify(song.meters);
    const grp = [0, 1, 2, 3].map((k) => addGroupsAt(k));
    // メトロノーム：2小節目（tick 72〜240）で鳴る所
    const clicks = eventList().filter((e) => e.kind === 'metro' && e.t >= 72 && e.t < 240).map((e) => e.t - 72 + (e.acc ? 'A' : ''));
    const box = document.createElement('div'); box.innerHTML = Notation.render({ ...scoreOpts(song.tracks.map((t) => t.id), true), width: 1300 });
    const plus = box.querySelectorAll('.tplus').length;
    const beams = box.querySelectorAll('path.beam').length;
    const x1 = exp();
    const add = (x1.match(/<time><beats>2<\/beats><beat-type>4<\/beat-type><beats>3<\/beats><beat-type>8<\/beat-type><\/time>/g) || []).length;
    await load(x1);
    const back = JSON.stringify(song.meterSym);
    const bad = sanitizeSong({ v: 2, title: 't', bpm: 120, bars: 2, meter: [4, 4], meterSym: { 0: '2/4+', 1: 'common', 2: '3/8+2/4' }, tracks: [{ id: 'm', type: 'melody', inst: 'piano', notes: [] }] }).meterSym;
    let afr = null;
    if (af) { await load(af); afr = { sym: Object.fromEntries(Object.entries(song.meterSym || {}).filter(([, v]) => v.includes('+'))), g: [addGroupsAt(219), addGroupsAt(220), addGroupsAt(236), addGroupsAt(237), addGroupsAt(221)] }; }
    return { sym, met, grp, clicks, plus, beams, add, back, bad, afr };
  }, [XML, af]);
  const ok = {
    '組み合わせをおぼえる（2小節目に 2/4+3/8、長さは 7/8）': r.sym === '{"1":"2/4+3/8"}' && r.met.includes('"1":[7,8]'),
    'メトロノーム・連桁のまとまり：2/4+3/8 は 8分で 2＋2＋3（つぎに拍子が変わるまで）': JSON.stringify(r.grp) === JSON.stringify([null, [48, 48, 72], [48, 48, 72], null]),
    'メトロノーム：2小節目は 3回（はじめが強く、8分で 2＋2＋3）': JSON.stringify(r.clicks) === JSON.stringify(['0A', '48', '96']),
    '楽譜に「2/4+3/8」（＋は1つ。つづく小節には書かない）': r.plus === 1,
    '連桁：3/8＝1組、2/4+3/8＝3組×2小節、4/4＝2組（8分4つずつ）': r.beams === 1 + 3 + 3 + 2,
    'MusicXML に書き出して、読みもどしても同じ': r.add === 1 && r.back === r.sym,
    'へんな値は消える（C はのこる）': JSON.stringify(r.bad) === '{"1":"common","2":"3/8+2/4"}',
    'アッフェローチェ：220・237小節目が 2/4+3/8（つぎの小節も同じ拍子、222小節目の 5/8 でもどる）': !r.afr || (r.afr.sym['219'] === '2/4+3/8' && r.afr.sym['236'] === '2/4+3/8' && r.afr.g.every((g, i) => (i === 4 ? g === null : JSON.stringify(g) === '[48,48,72]'))),
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
