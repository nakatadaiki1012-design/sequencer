// 音符をえらんでいるとき、←→で休符にも止まる（休符を飛ばさない）
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour');
  await p.waitForFunction(() => typeof loadSong === 'function');
  await p.waitForTimeout(500);
  await p.evaluate(() => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    loadSong({ v: 2, title: 't', bpm: 100, bars: 4, key: 0, tracks: [{ type: 'melody', name: 'm', inst: 'piano', notes: [{ s: 0, p: 60, l: 48 }, { s: 96, p: 62, l: 96 }, { s: 384, p: 64, l: 48 }, { s: 384, p: 67, l: 48 }] }] }, { own: true });
    setView('score');
    ui.sc.input = false; ui.sc.sel = new Set(['0:60']); ui.sc.cursor = 0; renderScoreEdit();
  });
  await p.waitForTimeout(400);
  const st = () => p.evaluate(() => `${ui.sc.cursor}:${[...ui.sc.sel].join('+') || (document.querySelectorAll('#scoreEditView .rest.rsel').length ? '休符' : 'なし')}`);
  const path = [await st()];
  for (let i = 0; i < 7; i++) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(120); path.push(await st()); }
  const back = [];
  for (let i = 0; i < 7; i++) { await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(120); back.push(await st()); }
  // 休符の所で音名を打つと、そこに入る
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(120);
  const at = await st();
  await p.keyboard.press('a'); await p.waitForTimeout(200);
  const typed = await p.evaluate(() => track().notes.map((n) => n.s + ':' + n.p).join(' '));
  console.log(JSON.stringify({ '右へ': path.join(' → '), '左へ': back.join(' → '), '休符で a': at + ' ⇒ ' + typed, errs }, null, 1));
  await b.close();
})();
