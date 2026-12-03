// マス目にも楽譜の記号を出す：スラー・歌詞・運指・連符・オクターブ・ペダル・くり返し・1番2番・D.C.・練習番号・コード・文字など
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || 'tools';
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1366, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const N = [
      { s: 0, p: 67, l: 24, fg: '3', ly: 'さ' }, { s: 24, p: 69, l: 24, fg: '4', ly: 'く' }, { s: 48, p: 71, l: 48, ly: 'ら' }, { s: 96, p: 72, l: 96, ly: 'さ', ly2: 'や' },
      { s: 192, p: 74, l: 16 }, { s: 208, p: 72, l: 16 }, { s: 224, p: 71, l: 16 }, { s: 240, p: 69, l: 48, art: ['gliss'] }, { s: 288, p: 76, l: 96, art: ['ferm'] },
      { s: 384, p: 79, l: 48 }, { s: 432, p: 81, l: 48 }, { s: 480, p: 83, l: 96 },
      { s: 576, p: 72, l: 192 }, { s: 768, p: 67, l: 192 },
    ];
    loadSong({ v: 2, title: '記号', bpm: 90, bars: 6, key: 0, tempoText: 'Allegretto',
      repeats: { start: [1], end: [3], volta: { 3: 1, 4: 2 } }, jumps: { fine: 4 }, rehearsal: { 2: 'A' }, barlines: { 1: 'double' }, ramps: { 4: { type: 'rit', n: 2 } }, comments: [{ b: 2, x: 'ここは やさしく' }],
      tracks: [{ type: 'melody', inst: 'piano', notes: N, slurs: [{ s: 0, e: 96 }], ottava: [{ s: 384, e: 576, k: 1 }], pedals: [{ s: 0, e: 180 }, { s: 576, e: 900 }], texts: [{ t: 576, x: 'dolce' }], clefChg: { 5: 'bass' }, dyn: [{ t: 0, v: 'mp' }], hairpins: [{ s: 192, e: 288, type: 'cresc' }] },
        { type: 'chord', chords: [{ r: 0, q: 'M' }, { r: 7, q: '7' }, { r: 9, q: 'm' }, { r: 5, q: 'M' }, { r: 7, q: 'M' }, { r: 0, q: 'M' }] }] }, { own: true });
    selectTrack(0); setView('grid'); layout.gridMarks = true; ui.zoom = 0; });
  await p.waitForTimeout(500);
  await p.evaluate(() => { const z = document.querySelector('#zoom'); z.value = 70; z.dispatchEvent(new Event('input')); const sc = document.querySelector('#scroller'); sc.scrollLeft = 0; sc.scrollTop = Math.max(0, (rowsFor(track()).findIndex((r) => r.id === 84)) * rowH(track()) - 40); draw(); });
  await p.waitForTimeout(400);
  await p.screenshot({ path: out + '/grid_marks.png' });
  // 記号を消す（表示のチェック）
  const r = {};
  r['表示のチェックがある'] = await p.evaluate(() => !!document.querySelector('#gridMarks'));
  await p.evaluate(() => { layout.gridMarks = false; draw(); }); await p.waitForTimeout(200);
  await p.screenshot({ path: out + '/grid_marks_off.png' });
  await p.evaluate(() => { layout.gridMarks = true; draw(); setView('grid'); selectTrack(1); }); await p.waitForTimeout(300);
  await p.evaluate(() => { selectTrack(0); draw(); });
  r.errs = errs;
  console.log(JSON.stringify(r));
  await b.close();
})();
