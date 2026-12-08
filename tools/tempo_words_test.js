// 曲のとちゅうの速さのことば：その小節の一番上に太字で出す（総譜・パート譜）。楽器の段の文字としては出さない（二重にしない）
// ほかのパートにもある表情のことば（cantabile）・段の下のことば（leggiero）・ほかのパートだけのことば（Free style）は、そのパートの文字のまま
const { chromium } = require('playwright');
const nt = `<note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note>`;
const w = (s, place = 'above', extra = '') => `<direction placement="${place}"><direction-type><words font-weight="bold">${s}</words></direction-type>${extra}</direction>`;
const met = '<direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>70</per-minute></metronome></direction-type><sound tempo="70"/>';
const M = (i, a, b) => `<measure number="${i + 1}">${i === 0 ? '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>' : ''}${a}${nt}</measure>`;
const P1 = [w('Con energico', 'above', met), w('Tranquillo'), w('cantabile'), w('leggiero', 'below'), w('Allargando'), ''];
const P2 = ['', '', w('cantabile'), '', '', w('Free style')];
const XML = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part><score-part id="P2"><part-name>Clarinet</part-name></score-part></part-list><part id="P1">${P1.map((a, i) => M(i, a)).join('')}</part><part id="P2">${P2.map((a, i) => M(i, a)).join('')}</part></score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 800 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate(async (xml) => {
    const s = sanitizeSong(JSON.parse(JSON.stringify(MusicXMLImport.parse(xml)))); song = s; cur = 0; version++;
    const svg = Notation.render(scoreOpts(s.tracks.map((t) => t.id), true));
    const po = scoreOpts([s.tracks[1].id], true); po.partMode = true; const sp = Notation.render(po);
    const cnt = (h, x) => h.split('>' + x + '<').length - 1;
    return { tt: s.tempoText, tw: s.tempoWords, texts: s.tracks.map((t) => (t.texts || []).map((x) => x.x)), 総譜: ['Con energico', 'Tranquillo', 'Allargando'].map((x) => cnt(svg, x)), パート譜: ['Con energico', 'Tranquillo', 'Allargando'].map((x) => cnt(sp, x)), 太字: /font-weight="bold"[^>]*>Tranquillo</.test(svg) };
  }, XML);
  const ok = {
    '1小節目のことば（♩＝といっしょ）は曲のはじめ': r.tt === 'Con energico',
    'とちゅうのことばは、その小節（2小節目 Tranquillo・5小節目 Allargando）': JSON.stringify(r.tw) === '{"1":"Tranquillo","4":"Allargando"}',
    '表情のことば・段の下・ほかのパートのことばは、パートの文字のまま': r.texts[0].join() === 'cantabile,leggiero' && r.texts[1].join() === 'cantabile,Free style',
    '総譜にも、パート譜にも、1回ずつ・太字で出る（二重にならない）': r.総譜.join() === '1,1,1' && r.パート譜.join() === '1,1,1' && r.太字,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
