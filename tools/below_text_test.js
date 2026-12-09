// MusicXML の placement="below" のことば：五線の下、強弱記号のとなりに書く。読みもどしても下のまま
const { chromium } = require('playwright');
const dir = (inner, pl) => `<direction placement="${pl}"><direction-type>${inner}</direction-type></direction>`;
const meas = (n, dirs) => `<measure number="${n}">${n === 1 ? '<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>' : ''}${dirs || ''}<note><pitch><step>A</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure>`;
const XML = `<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1">${
  meas(1, dir('<dynamics><mf/></dynamics>', 'below') + dir('<words>leggiero</words>', 'below'))}${
  meas(2, dir('<words>Solo</words>', 'above'))}${
  meas(3, dir('<words>espr.</words>', 'below'))}${meas(4)}</part></score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = await p.evaluate((xml) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    loadSong(JSON.parse(JSON.stringify(MusicXMLImport.parse(xml))));
    const tr = song.tracks[0];
    const texts = tr.texts;
    const box = document.createElement('div'); document.body.appendChild(box);
    const o = scoreOpts([tr.id], true); o.part = true;
    box.innerHTML = Notation.render({ ...o, width: 1200 });
    const R = (e) => e && e.getBoundingClientRect();
    const lines = [...box.querySelectorAll('line')].map(R).filter((q) => q.width > 300 && q.height < 3).map((q) => q.top).sort((a, c) => a - c);
    const staffBot = lines[4];
    const tx = Object.fromEntries([...box.querySelectorAll('.stxt')].map((e) => [e.textContent, R(e)]));
    const mf = R(box.querySelector('.dynm'));
    box.remove();
    const xmlOut = Notation.musicXML ? Notation.musicXML({ ...scoreOpts([tr.id], true), title: 't' }) : '';
    const back = xmlOut ? MusicXMLImport.parse(xmlOut).tracks[0].texts : null;
    const kept = sanitizeSong(JSON.parse(JSON.stringify(song))).tracks[0].texts;
    return { texts, staffBot, leg: tx.leggiero && [tx.leggiero.left, tx.leggiero.top, tx.leggiero.bottom], dol: tx.Solo && tx.Solo.bottom, esp: tx['espr.'] && tx['espr.'].top, mf: mf && [mf.left, mf.right, mf.top, mf.bottom], back, kept };
  }, XML);
  const ok = {
    '読みこみ：下のことばに below の印': r.texts.some((x) => x.x === 'leggiero' && x.below) && r.texts.some((x) => x.x === 'espr.' && x.below) && r.texts.some((x) => x.x === 'Solo' && !x.below),
    'leggiero は五線の下': r.leg && r.leg[1] > r.staffBot,
    'leggiero は mf の右、同じ高さ（mf leggiero）': r.leg && r.mf && r.leg[0] >= r.mf[1] && Math.abs(r.leg[2] - r.mf[3]) < 8,
    '強弱のない所（espr.）も五線の下': r.esp > r.staffBot,
    'Solo（上）は今までどおり五線の上': r.dol < r.staffBot - 30,
    '保存して開きなおしても below のまま': r.kept.some((x) => x.x === 'leggiero' && x.below),
    'MusicXML に書き出して読みもどしても下のまま': !!r.back && r.back.some((x) => x.x === 'leggiero' && x.below) && r.back.some((x) => x.x === 'Solo' && !x.below),
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
