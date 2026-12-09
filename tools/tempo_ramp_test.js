// 一番上のパートの「rit.」「accel.」を速さの変化として読み、全部のパートに書く。練習番号と速さのことば・♩＝ は同じ行に
const { chromium } = require('playwright');
const meas = (n, dirs, tempo) => `<measure number="${n}">${n === 1 ? '<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>' : ''}${dirs || ''}${tempo ? `<sound tempo="${tempo}"/>` : ''}<note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><type>whole</type></note></measure>`;
const w = (s, pl) => `<direction placement="${pl || 'above'}"><direction-type><words>${s}</words></direction-type></direction>`;
const reh = (s) => `<direction placement="above"><direction-type><rehearsal enclosure="square">${s}</rehearsal></direction-type></direction>`;
const part = (id, top) => `<part id="${id}">` + Array.from({ length: 12 }, (_, i) => {
  const n = i + 1;
  if (!top) return meas(n);
  if (n === 1) return meas(n, w('Allegro'), 120);
  if (n === 3) return meas(n, w('rit.'));
  if (n === 5) return meas(n, reh('A') + w('Tranquillo'), 90);
  if (n === 7) return meas(n, w('accel.'));
  if (n === 8) return meas(n, reh('B'), 130);
  if (n === 10) return meas(n, w('rit.', 'below'));
  return meas(n);
}).join('') + '</part>';
const XML = `<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"><part-name>Flute</part-name></score-part><score-part id="P2"><part-name>Oboe</part-name></score-part></part-list>${part('P1', true)}${part('P2', false)}</score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = await p.evaluate((xml) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const s0 = MusicXMLImport.parse(xml); loadSong(JSON.parse(JSON.stringify(s0)));
    const out = { ramps: song.ramps, tempos: song.tempos, tw: song.tempoWords || {} };
    // 2つめのパート（オーボエ）だけのパート譜にも rit. が出るか
    const box = document.createElement('div'); document.body.appendChild(box);
    const rowOf = (o) => {
      box.innerHTML = Notation.render({ ...o, width: 1200 });
      const y = (sel, bb) => { const e = box.querySelector(`${sel}[data-b="${bb}"]`); if (!e) return null; const R = e.getBoundingClientRect(); return (R.top + R.bottom) / 2; };
      return { words: [...box.querySelectorAll('.twords')].map((e) => +e.getAttribute('data-b') + 1 + ':' + e.textContent), rA: y('.rehbox', 4), wA: y('.twords', 4), rB: y('.rehbox', 7), tB: y('text.tempo', 7) };
    };
    const ob = song.tracks.find((t) => /Oboe/.test(t.name));
    const po = scoreOpts([ob.id], true); po.part = true;
    out.part = rowOf(po);
    out.full = rowOf(scoreOpts(song.tracks.map((t) => t.id), true));
    box.remove();
    return out;
  }, XML);
  const same = (a, c) => a != null && c != null && Math.abs(a - c) < 8;
  const sp = r.tempos;
  const ok = {
    '3小節目の rit. → 速さの変化（4小節目の終わりまで）': r.ramps && r.ramps[2] && r.ramps[2].type === 'rit' && r.ramps[2].n === 2,
    'rit. のあいだ、少しずつおそく（120→102）': sp[2] < 120 && sp[3] < sp[2] && sp[3] >= 100,
    '7小節目の accel. → 速くなる変化': r.ramps && r.ramps[6] && r.ramps[6].type === 'acc' && sp[6] > 90,
    '段の下の rit.（演奏の注意）は、速さの変化にしない': !(r.ramps && r.ramps[9]),
    'オーボエのパート譜にも rit.・accel. が出る': r.part.words.includes('3:rit.') && r.part.words.includes('7:accel.'),
    'パート譜：「A」と「Tranquillo」が同じ行': same(r.part.rA, r.part.wA),
    'パート譜：「B」と「♩=130」が同じ行': same(r.part.rB, r.part.tB),
    'フルスコア：「A」と「Tranquillo」が同じ行': same(r.full.rA, r.full.wA),
    'フルスコア：「B」と「♩=130」が同じ行': same(r.full.rB, r.full.tB),
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
