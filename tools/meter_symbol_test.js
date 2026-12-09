// 拍子記号を「C」（4/4）・「₵」（2/2）で書く：MusicXML の <time symbol> を読む・書く・保存・小節の設定でえらぶ
const { chromium } = require('playwright');
const tm = (n, d, sym) => `<attributes>${n === null ? '' : ''}<time${sym ? ` symbol="${sym}"` : ''}><beats>${n}</beats><beat-type>${d}</beat-type></time></attributes>`;
const note = (dur) => `<note><pitch><step>A</step><octave>4</octave></pitch><duration>${dur}</duration><type>whole</type></note>`;
const first = '<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time symbol="common"><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>';
const XML = `<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1">${[
  `<measure number="1">${first}${note(4)}</measure>`,
  `<measure number="2">${tm(2, 4)}${note(2)}</measure>`,
  `<measure number="3">${tm(4, 4, 'common')}${note(4)}</measure>`,
  `<measure number="4">${tm(3, 4)}${note(3)}</measure>`,
  `<measure number="5">${tm(2, 2, 'cut')}${note(4)}</measure>`,
  `<measure number="6">${tm(4, 4)}${note(4)}</measure>`,
].join('')}</part></score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = await p.evaluate((xml) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    loadSong(JSON.parse(JSON.stringify(MusicXMLImport.parse(xml))));
    const sym = { ...(song.meterSym || {}) };
    // 拍子記号ごとの字の数（数字なら2つ以上、記号なら1つ）
    const glyphs = () => { const box = document.createElement('div'); box.innerHTML = Notation.render({ ...scoreOpts([song.tracks[0].id], true), width: 1400 }); return Object.fromEntries([...box.querySelectorAll('.tsig')].map((g) => [+g.dataset.b + 1, [...g.children].filter((c) => c.tagName !== 'rect').length])); };
    const g1 = glyphs();
    const back = MusicXMLImport.parse(Notation.musicXML({ ...scoreOpts([song.tracks[0].id], true), title: 't' })).meterSym || {};
    const kept = sanitizeSong(JSON.parse(JSON.stringify(song))).meterSym || {};
    // 小節の設定：6小節目（4/4）を C に
    openBarDialog(5);
    const rowShown = document.querySelector('#barSymRow').style.display !== 'none';
    document.querySelector('#barSym').checked = true; document.querySelector('#barSym').onchange();
    document.querySelector('#barOk').click();
    const afterUi = { ...(song.meterSym || {}) };
    // 4小節目（3/4）では、えらべない
    openBarDialog(3);
    const rowHid = document.querySelector('#barSymRow').style.display === 'none';
    document.querySelector('#dlgBar') && document.querySelector('#dlgBar').open && document.querySelector('#dlgBar').close();
    [...document.querySelectorAll('dialog[open]')].forEach((x) => x.close());
    return { sym, g1, back, kept, rowShown, afterUi, rowHid, g2: glyphs() };
  }, XML);
  const ok = {
    '読みこみ：1・3小節目は C、5小節目は ₵': r.sym[0] === 'common' && r.sym[2] === 'common' && r.sym[4] === 'cut' && !r.sym[5],
    '楽譜：1・3・5小節目は記号1つ': r.g1[1] === 1 && r.g1[3] === 1 && r.g1[5] === 1,
    '楽譜：2/4・3/4・ふつうの 4/4 は数字のまま': r.g1[2] >= 2 && r.g1[4] >= 2 && r.g1[6] >= 2,
    'MusicXML に書き出して読みもどしても同じ': r.back[0] === 'common' && r.back[2] === 'common' && r.back[4] === 'cut' && !r.back[5],
    '保存して開きなおしても同じ': r.kept[0] === 'common' && r.kept[4] === 'cut',
    '小節の設定：4/4 の小節で「記号で書く」がえらべて、C になる': r.rowShown && r.afterUi[5] === 'common' && r.g2[6] === 1,
    '小節の設定：3/4 の小節では出ない': r.rowHid,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
