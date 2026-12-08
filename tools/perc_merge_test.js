// 音の高さのある打楽器（ティンパニ）と、ない打楽器（大太鼓）を、1つの段に（score.merge）
const { chromium } = require('playwright');
const tim = (st, o) => `<note><pitch><step>${st}</step><octave>${o}</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type><instrument id="P1-I1"/></note>`;
const bd = `<note><unpitched><display-step>A</display-step><display-octave>4</display-octave></unpitched><duration>4</duration><voice>1</voice><type>quarter</type><instrument id="P1-I2"/></note>`;
const sd = `<note><unpitched><display-step>C</display-step><display-octave>5</display-octave></unpitched><duration>4</duration><voice>1</voice><type>quarter</type><instrument id="P1-I3"/></note>`;
const rest = `<note><rest/><duration>16</duration><voice>1</voice><type>whole</type></note>`;
const M = [
  `<attributes><divisions>4</divisions><key><fifths>-3</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>F</sign><line>4</line></clef></attributes>${tim('G', 2)}${tim('C', 3)}${tim('G', 2)}${tim('C', 3)}`,
  `${tim('C', 3)}${tim('C', 3)}${tim('G', 2)}${tim('G', 2)}`,
  `<attributes><clef><sign>percussion</sign></clef></attributes>${bd}${bd}${sd}${bd}`,
  `${bd}${bd}${bd}${bd}`,
  rest,
  `<attributes><clef><sign>F</sign><line>4</line></clef></attributes>${tim('G', 2)}${tim('G', 2)}${tim('G', 2)}${tim('G', 2)}`,
  `${tim('C', 3)}${tim('C', 3)}${tim('C', 3)}${tim('C', 3)}<backup><duration>16</duration></backup>${bd.replace('<voice>1</voice>', '<voice>2</voice>').repeat(4)}`,
];
const xml = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P0"><part-name>Flute</part-name></score-part><score-part id="P1"><part-name>1st Percussion</part-name><score-instrument id="P1-I1"><instrument-name>Timpani</instrument-name></score-instrument><score-instrument id="P1-I2"><instrument-name>Bass Drum</instrument-name></score-instrument><score-instrument id="P1-I3"><instrument-name>Snare Drum</instrument-name></score-instrument></score-part></part-list>
<part id="P0">${M.map((_, i) => `<measure number="${i + 1}">${i === 0 ? '<attributes><divisions>4</divisions><key><fifths>-3</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>' : ''}${rest}</measure>`).join('')}</part>
<part id="P1">${M.map((m, i) => `<measure number="${i + 1}">${m}</measure>`).join('')}</part></score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 800 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate(async (x) => {
    song = sanitizeSong(JSON.parse(JSON.stringify(MusicXMLImport.parse(x)))); cur = 0; version++;
    const tr = song.tracks.map((t) => [t.id || '', t.type, t.inst || t.kit || '', t.type === 'melody' ? t.notes.length : Object.values(t.grid).reduce((a, g) => a + Object.keys(g).length, 0)]);
    const ids = song.tracks.map((t) => t.id);
    const o = scoreOpts(ids, true);
    const svg = Notation.render(o);
    const mp = o.parts.find((q) => q.merged);
    const L = Notation.lastLayout;
    // 曲ファイルに書き出して、読みなおしても同じ
    const again = sanitizeSong(JSON.parse(JSON.stringify(song)));
    song = again; version++;
    const svg2 = Notation.render(scoreOpts(again.tracks.map((t) => t.id), true));
    // まとめないとき（書き出し・スイッチなし）
    const o3 = scoreOpts(ids, true, true);
    // 音はトラックごと
    const ev = eventList();
    return { tr, merge: song.score.merge, staves: o.parts.length, clef0: mp && mp.clef, clefChg: mp && mp.clefChg, noKey: mp && mp.noKey, v2: mp ? mp.notes.filter((n) => n.v === 2).length : -1, xh: mp ? mp.notes.filter((n) => n.nh === 'x').length : -1,
      percClef: (svg.match(/class="clefchg"/g) || []).length, sameAfter: svg2 === svg, sepParts: o3.parts.length, evDrum: ev.filter((e) => e.drum || e.type === 'drum' || e.id).length, ev0: JSON.stringify(ev[ev.length - 1]), evAll: ev.length, sys: L.systems.length };
  }, xml);
  const ok = {
    'まざったパートは、ティンパニのトラックと打楽器のトラックに分かれる': r.tr.length === 3 && r.tr[1][1] === 'melody' && r.tr[2][1] === 'drum' && r.tr[1][1] === 'melody' && r.tr[1][2] === 'timpani' && r.tr[1][3] === 16 && r.tr[2][3] === 12,
    '2つは楽譜で1つの段にまとまる（score.merge）': JSON.stringify(r.merge) === JSON.stringify([[r.tr[1][0], r.tr[2][0]]]) && r.staves === 2,
    'はじめはヘ音記号、3小節目から打楽器の記号、6小節目でヘ音記号にもどる': r.clef0 === 'bass' && JSON.stringify(r.clefChg) === JSON.stringify({ 2: 'percC', 5: 'bass' }),
    '両方に音のある小節（7小節目）は、上の声部と下の声部': r.v2 === 4,
    '打楽器の音は×の符頭ではなく、楽器の位置（大太鼓・小太鼓はふつうの符頭）': r.xh === 0,
    '打楽器をまとめた段には調号を書かない': r.noKey === true,
    '音部記号を書きなおす所が2つ': r.percClef >= 2,
    '曲ファイルに書き出して読みなおしても同じ楽譜': r.sameAfter,
    '書き出し（MusicXML・MuseScore）では、トラックごとのパートのまま': r.sepParts === 3,
    '音はトラックごとに鳴る（打楽器の音も消えない）': r.evDrum >= 12,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
