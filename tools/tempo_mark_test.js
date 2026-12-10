// 速さの記号を、原譜のとおりに：♩.＝132・「ca.」・かっこ（tempoMark）
const { chromium } = require('playwright');
const fs = require('fs');
const E = `<note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>eighth</type></note>`;
const T = (x) => `<attributes>${x}</attributes>`;
const D = (w, m, snd) => `<direction placement="above"><direction-type><words font-weight="bold">${w}</words></direction-type><direction-type>${m}</direction-type><sound tempo="${snd}"/></direction>`;
const XML = `<?xml version="1.0"?><score-partwise><part-list><score-part id="C"><part-name>Flute</part-name></score-part></part-list>
<part id="C"><measure number="1">${T('<divisions>2</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef>')}${D('Adagio', '<metronome parentheses="yes"><beat-unit>quarter</beat-unit><per-minute>ca.42</per-minute></metronome>', 42)}${E.repeat(8)}</measure>
<measure number="2">${T('<time><beats>5</beats><beat-type>8</beat-type></time>')}${D('Allegro', '<metronome parentheses="yes"><beat-unit>quarter</beat-unit><beat-unit-dot/><per-minute>132</per-minute></metronome>', 198)}${E.repeat(5)}</measure>
<measure number="3">${T('<time><beats>4</beats><beat-type>4</beat-type></time>')}${D('Andante', '<metronome><beat-unit>half</beat-unit><per-minute>40</per-minute></metronome>', 80)}${E.repeat(8)}</measure>
<measure number="4">${D('Moderato', '<metronome><beat-unit>quarter</beat-unit><per-minute>90</per-minute></metronome>', 90)}${E.repeat(8)}</measure>
<measure number="5">${T('<time><beats>6</beats><beat-type>8</beat-type></time>')}<direction><direction-type><words/></direction-type><sound tempo="180"/></direction>${E.repeat(6)}</measure></part></score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const af = process.env.AFX && fs.existsSync(process.env.AFX) ? fs.readFileSync(process.env.AFX, 'utf8') : null;
  const r = await p.evaluate(async ([XML, af]) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const exp = () => { const o = scoreOpts(song.tracks.map((t) => t.id), true); o.chords = o.chordObjs; return Notation.musicXML(o); };
    const load = async (x) => { const sg = await MusicXMLImport.readFile(new TextEncoder().encode(x).buffer, 'a.musicxml'); loadSong(sanitizeSong(JSON.parse(JSON.stringify(sg)))); };
    const draw = () => { const box = document.createElement('div'); box.innerHTML = Notation.render({ ...scoreOpts(song.tracks.map((t) => t.id), true), width: 1300 }); return box; };
    // その小節の速さの記号：［音符の形, 付点あり, 文字］
    const midAt = (box, bar) => { const q = [...box.querySelectorAll(`.tempo[data-b="${bar}"]`)]; const g = q.find((e) => e.tagName !== 'text'); const dot = g && g.nextElementSibling && g.nextElementSibling.tagName !== 'text'; return q.filter((e) => e.tagName === 'text').map((e) => e.textContent).join('') + (dot ? ' [dot]' : ''); };
    const headTxt = (box) => [...box.querySelectorAll('.sctempo text')].map((e) => e.textContent.replace(/ /g, '')).join('|');
    await load(XML);
    const mark = JSON.stringify(song.tempoMark), tempos = JSON.stringify(song.tempos), bpm = song.bpm;
    const box = draw();
    const head = headTxt(box), m1 = midAt(box, 1), m2 = midAt(box, 2), m3 = midAt(box, 3), m4 = midAt(box, 4);
    const x1 = exp();
    const mets = (x1.match(/<metronome.*?<\/metronome>/g) || []);
    await load(x1);
    const back = JSON.stringify(song.tempoMark);
    // 小節を1つ足す → 記号もずれる。速さを消す → 書き方も消える
    shiftBarMarks(1, 1); const moved = JSON.stringify(Object.keys(song.tempoMark || {}));
    const bad = sanitizeSong({ ...JSON.parse(JSON.stringify(song)), tempoMark: { 0: { u: 'x', ca: 1 }, 2: { u: 'q.' }, 9: { u: 'q.' }, a: { u: 'q' }, 3: 'zz' } }).tempoMark;
    // 今までの曲（tempoMark なし）：6/8 は ♩.、5/8 は ♪（今までどおり）
    delete song.tempoMark; song.tempos = { 1: 120 }; song.meters = { 1: [6, 8], 2: [5, 8] }; song.tempos[2] = 120; song.bars = 4;
    const ob = draw(); const o1 = midAt(ob, 1), o2 = midAt(ob, 2);
    let afr = null;
    if (af) { await load(af); const bx = draw(); afr = { mark: JSON.stringify(song.tempoMark), head: headTxt(bx), b20: midAt(bx, 20), b170: midAt(bx, 170), b3: midAt(bx, 3) }; }
    return { mark, tempos, bpm, head, m1, m2, m3, m4, mets, back, moved, bad: JSON.stringify(bad), o1, o2, afr };
  }, [XML, af]);
  const ok = {
    '読みこみ：音符・ca.・かっこ を おぼえる': r.mark === '{"0":{"ca":1,"par":1},"1":{"u":"q.","par":1},"2":{"u":"h"}}',
    '鳴る速さは今までどおり（4分音符で 42・198・80・90）': r.bpm === 42 && r.tempos === '{"1":198,"2":80,"3":90,"4":180}',
    '曲のはじめ「Adagio (♩= ca.42)」': r.head === 'Adagio|(|= ca.42)',
    '5/8 でも「(♩.= 132)」（付点4分）': r.m1 === '(= 132) [dot]',
    '2分音符で「= 40」': r.m2 === '= 40',
    'ふつうの ♩＝90 は今までどおり': r.m3 === '= 90',
    '6/8 で書き方がないときは ♩.（180 → 120）': r.m4 === '= 120 [dot]',
    '書き出し：付点・ca.・かっこ': /parentheses="yes"><beat-unit>quarter<\/beat-unit><per-minute>ca\.42</.test(r.mets[0]) && /parentheses="yes"><beat-unit>quarter<\/beat-unit><beat-unit-dot\/><per-minute>132</.test(r.mets[1]) && /<metronome><beat-unit>half<\/beat-unit><per-minute>40</.test(r.mets[2]),
    '書き出して読みなおしても同じ': r.back === r.mark,
    '小節を足すと、いっしょにずれる': r.moved === '["0","2","3"]',
    'こわれた値は通さない': r.bad === '{"0":{"ca":1},"2":{"u":"q."}}',
    '今までの曲：6/8 は ♩.＝80、5/8 は ♪＝240': r.o1 === '= 80 [dot]' && r.o2 === '= 240',
    'エラーなし': errs.length === 0,
  };
  if (r.afr) ok['アッフェローチェ：20小節目・170小節目が ♩.＝132'] = r.afr.b20 === '= 132 [dot]' && r.afr.b170 === '= 132 [dot]';
  console.log(JSON.stringify(r, null, 1).slice(0, 1800)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs);
  await b.close();
})();
