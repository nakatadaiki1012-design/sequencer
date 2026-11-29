// 入力モードの ←→：休みを飛ばさず、えらんでいる長さごとに止まる。音符のところでは、その音をえらぶ
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour');
  await p.waitForFunction(() => typeof loadSong === 'function');
  await p.waitForTimeout(400);
  // 1小節目：ド(4分) 休み(4分) 休み(4分) ミ(4分)、2小節目：ソ(2分) 休み(2分)
  await p.evaluate(() => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    loadSong({ v: 2, title: 'x', bpm: 100, bars: 3, key: 0, tracks: [{ type: 'melody', name: 'p', inst: 'piano', notes: [{ s: 0, p: 60, l: 48 }, { s: 144, p: 64, l: 48 }, { s: 192, p: 67, l: 96 }] }] }, { own: true });
    setView('score');
  });
  await p.waitForTimeout(500);
  const out = {};
  const where = () => p.evaluate(() => ui.sc.cursor + (ui.sc.sel.size ? '(' + [...ui.sc.sel].map((k) => noteName(+k.split(':')[1])).join('') + ')' : ''));
  const walk = async (key, n) => { const r = []; for (let i = 0; i < n; i++) { await p.keyboard.press(key); await p.waitForTimeout(60); r.push(await where()); } return r.join(' '); };
  // 入力モード・4分音符
  await p.evaluate(() => { ui.sc.input = true; ui.sc.cursor = 0; ui.sc.sel = new Set(); renderScoreEdit(); document.activeElement && document.activeElement.blur(); });
  await p.evaluate(() => setScDurByTicks && setScDurByTicks(48)).catch(() => {});
  out['長さ'] = await p.evaluate(() => scDur());
  out['→（4分）'] = await walk('ArrowRight', 7);
  out['←（4分）'] = await walk('ArrowLeft', 7);
  // えらんでいない入力モードではない（選択モード）は、いままでどおり音から音へ
  await p.evaluate(() => { ui.sc.input = false; ui.sc.cursor = 0; ui.sc.sel = new Set(); renderScoreEdit(); });
  out['選択モードの→'] = await walk('ArrowRight', 3);
  // 音を入れたあとの → は、つぎのところへ
  await p.evaluate(() => { ui.sc.input = true; ui.sc.cursor = 384; ui.sc.sel = new Set(); renderScoreEdit(); });
  await p.keyboard.press('a');
  await p.waitForTimeout(100);
  out['入れたあと'] = await where();
  out['入れたあとの→'] = await walk('ArrowRight', 2);
  console.log(JSON.stringify({ ...out, errs }, null, 1));
  await b.close();
})();
