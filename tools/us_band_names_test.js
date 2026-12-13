// アメリカ式の吹奏楽の楽器名を、正しい楽器にあてる（E♭クラリネット・バストロンボーン・バリトン＝ユーフォニアム など）
const { chromium } = require('playwright');
const fs = require('fs');
const N = `<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>`;
const A = `<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>`;
// [パート名, 音色の番号（MusicXML は 1 はじまり）, なってほしい楽器]
const CASES = [
  ['Cor Anglais', 69, 'englishhorn'], ['Eng. Hn.', 69, 'englishhorn'], ['コーラングレ', 69, 'englishhorn'], ['Solo', 70, 'englishhorn'], ['Oboe', 69, 'oboe'],
  ['Eb Clarinet', 72, 'ebclarinet'], ['E♭ Clarinet', 72, 'ebclarinet'], ['E-flat Clarinet', 72, 'ebclarinet'], ['エスクラ', 72, 'ebclarinet'], ['Bb Clarinet 1', 72, 'clarinet'], ['Eb Alto Clarinet', 72, 'altoclarinet'],
  ['Bb Contrabass Clarinet', 72, 'contrabassclarinet'], ['Cb Cl', 72, 'contrabassclarinet'], ['Bb Bass Clarinet', 72, 'bassclarinet'],
  ['Bass Trombone', 58, 'basstrombone'], ['バストロンボーン', 58, 'basstrombone'], ['Trombone 2', 58, 'trombone'],
  ['Baritones 1/2', 59, 'euphonium'], ['Baritone', 59, 'euphonium'], ['バリトン', 59, 'euphonium'], ['Eb Baritone Saxophone', 68, 'barisax'], ['バリトンサックス', 68, 'barisax'], ['Euphonium', 59, 'euphonium'], ['Basses', 59, 'tuba'],
];
const XML = `<?xml version="1.0"?><score-partwise><part-list>${CASES.map((c, i) => `<score-part id="P${i}"><part-name>${c[0]}</part-name><midi-instrument id="P${i}-I"><midi-channel>${(i % 9) + 1}</midi-channel><midi-program>${c[1]}</midi-program></midi-instrument></score-part>`).join('')}</part-list>
${CASES.map((c, i) => `<part id="P${i}"><measure number="1">${A}${N.repeat(4)}</measure></part>`).join('')}</score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const ar = process.env.ARX && fs.existsSync(process.env.ARX) ? fs.readFileSync(process.env.ARX, 'utf8') : null;
  const r = await p.evaluate(async ([XML, ar]) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const load = async (x) => { const sg = await MusicXMLImport.readFile(new TextEncoder().encode(x).buffer, 'a.musicxml'); loadSong(sanitizeSong(JSON.parse(JSON.stringify(sg)))); };
    const rows = () => { const o = scoreOpts(song.tracks.map((t) => t.id), true); return song.tracks.map((t) => { const q = o.parts.find((x) => x.id === t.id) || {}; return { name: t.name, inst: t.inst, trans: t.trans || 0, short: q.short, clef: q.clef }; }); };
    await load(XML); const o = { syn: rows() };
    // 楽器えらびの一覧・音が出ること・古い曲がそのまま開けること
    o.list = ['ebclarinet', 'basstrombone'].map((id) => Sound.INSTRUMENTS[id] || '').join(',');
    o.gm = ['ebclarinet', 'basstrombone'].map((id) => Sound.GM[id]).join(',');
    // アプリの中で、新しい楽器のパートを作ったとき（移調・音部記号は、楽器のきまりから）
    loadSong(sanitizeSong({ title: 'x', bpm: 100, bars: 1, score: { orch: true }, tracks: [{ type: 'melody', name: 'a', inst: 'ebclarinet', notes: [{ pitch: 72, start: 0, dur: 4 }] }, { type: 'melody', name: 'b', inst: 'basstrombone', notes: [{ pitch: 43, start: 0, dur: 4 }] }] }));
    o.own = rows();
    const old = sanitizeSong({ title: 'x', bpm: 100, bars: 1, tracks: [{ type: 'melody', name: 'Cl', inst: 'clarinet', notes: [{ pitch: 60, start: 0, dur: 4 }] }, { type: 'melody', name: 'Tb', inst: 'trombone', notes: [] }, { type: 'melody', name: 'New', inst: 'ebclarinet', notes: [] }, { type: 'melody', name: 'New2', inst: 'basstrombone', notes: [] }] });
    o.old = old.tracks.map((t) => t.inst).join(',');
    if (ar) { await load(ar); o.ar = rows(); }
    return o;
  }, [XML, ar]);
  const ok = {};
  const bad = CASES.filter((c, i) => r.syn[i].inst !== c[2]).map((c, i) => c[0] + '→' + r.syn[CASES.indexOf(c)].inst);
  ok['パート名 24とおりが、ぜんぶ ねらった楽器になる'] = bad.length === 0;
  const S = (n) => r.syn[CASES.findIndex((c) => c[0] === n)]; // （名前が長いと切られることがあるので、ならび順でさがす）
  ok['E♭クラリネット：略称「E♭ Cl.」'] = S('Eb Clarinet').short === 'E♭ Cl.';
  ok['バストロンボーン：略称「B.Tbn.」'] = S('Bass Trombone').short === 'B.Tbn.';
  ok['楽器えらびに「E♭クラリネット」「バストロンボーン」がある'] = r.list === 'E♭クラリネット,バストロンボーン';
  ok['アプリの中で作ったパート：E♭クラリネットはト音記号、バストロンボーンはヘ音記号'] = r.own[0].clef !== 'bass' && r.own[1].clef === 'bass';
  ok['音色の番号 70（イングリッシュホルン）は、名前がふつうでも イングリッシュホルン'] = S('Solo').inst === 'englishhorn';
  ok['番号が2つならぶ名前（Baritones 1/2）は「Euph.1/2」（うしろの番号だけにしない）'] = S('Baritones 1/2').short === 'Euph.1/2';
  ok['バリトンサックスは 今までどおり バリトンサックス'] = S('Eb Baritone Saxophone').inst === 'barisax' && S('バリトンサックス').inst === 'barisax';
  ok['新しい楽器の入った曲も、古い曲も、そのまま開ける'] = r.old === 'clarinet,trombone,ebclarinet,basstrombone';
  if (r.ar) {
    const Q = (n) => r.ar.find((x) => x.name.startsWith(n)) || {};
    ok['アルセナール：Cor Anglais → イングリッシュホルン「E.H.」'] = Q('Cor Anglais').inst === 'englishhorn' && Q('Cor Anglais').short === 'E.H.' && Q('Cor Anglais').trans === 7;
    ok['アルセナール：Eb Clarinet → E♭クラリネット「E♭ Cl.」'] = Q('Eb Clarinet').inst === 'ebclarinet' && Q('Eb Clarinet').short === 'E♭ Cl.' && Q('Eb Clarinet').trans === -3;
    ok['アルセナール：Bb Contrabass Clarinet → コントラバスクラリネット「Cb.Cl.」'] = Q('Bb Contrabass').inst === 'contrabassclarinet' && Q('Bb Contrabass').short === 'Cb.Cl.';
    ok['アルセナール：Baritones 1/2 → ユーフォニアム「Euph.1/2」'] = Q('Baritones').inst === 'euphonium' && Q('Baritones').short === 'Euph.1/2';
    ok['アルセナール：Bass Trombone → バストロンボーン「B.Tbn.」'] = Q('Bass Trombone').inst === 'basstrombone' && Q('Bass Trombone').short === 'B.Tbn.';
    ok['アルセナール：Flutes 1/2・F Horns 1/3 は「Fl.1/2」「Hr.1/3」'] = Q('Flutes').short === 'Fl.1/2' && Q('F Horns 1/3').short === 'Hr.1/3';
  }
  ok['エラーなし'] = errs.length === 0;
  console.log(JSON.stringify({ bad, list: r.list, gm: r.gm, own: r.own, old: r.old, ok, errs }, null, 1));
  await b.close();
})();
