// 楽譜の設定・テンポも「もどす」でもどせる。曲全体のテンポを変えると、とちゅうのテンポも同じ割合で
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour');
  await p.waitForFunction(() => typeof loadSong === 'function');
  await p.waitForTimeout(400);
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); loadSong({ v: 2, title: 'x', bpm: 100, bars: 8, key: 0, tempos: { 4: 80 }, tracks: [{ type: 'melody', name: 'p', inst: 'piano', notes: [{ s: 0, p: 60, l: 48 }] }] }, { own: true }); });
  const out = {};
  // 楽譜の設定：用紙を変える → もどす
  await p.evaluate(() => { edit(() => { track().notes[0].p = 62; }, '音'); openScore(); });
  await p.waitForTimeout(600);
  out['設定の画面'] = await p.evaluate(() => $('#dlgScore').open);
  await p.selectOption('#scoreSide [data-s="paper"]', 'b4');
  await p.waitForTimeout(200);
  out['用紙'] = await p.evaluate(() => song.score.paper);
  await p.evaluate(() => $('#dlgScore').close());
  await p.keyboard.press('Control+z');
  await p.waitForTimeout(200);
  out['1回もどす：用紙がもどり、音はそのまま'] = await p.evaluate(() => (song.score.paper || 'auto') + '・' + track().notes[0].p);
  await p.keyboard.press('Control+z');
  out['2回もどす：音ももどる'] = await p.evaluate(() => track().notes[0].p);
  // テンポ：100 → 150（とちゅうの 80 は 120 に）→ もどす
  await p.fill('#bpmNum', '150');
  await p.dispatchEvent('#bpmNum', 'change');
  await p.waitForTimeout(200);
  out['テンポ 150・とちゅう'] = await p.evaluate(() => song.bpm + '・' + song.tempos[4]);
  await p.evaluate(() => document.activeElement.blur());
  await p.keyboard.press('Control+z');
  await p.waitForTimeout(200);
  out['もどす'] = await p.evaluate(() => song.bpm + '・' + song.tempos[4]);
  console.log(JSON.stringify({ ...out, errs }, null, 1));
  await b.close();
})();
