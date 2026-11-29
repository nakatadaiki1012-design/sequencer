// キーボードだけで入力：記号（Shift＋S・V・N・O）、小節のおわりまでえらぶ（Ctrl＋Shift＋→）、
// 小節へ行く（Ctrl＋G）、小節を入れる・取りのぞく（Ctrl＋Insert・Delete）
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  let answer = null;
  p.on('dialog', (d) => (answer != null ? d.accept(answer) : d.accept()));
  await p.goto('http://localhost:8765/?notour');
  await p.waitForFunction(() => typeof loadSong === 'function');
  await p.waitForTimeout(400);
  await p.evaluate(() => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    loadSong({ v: 2, title: 'x', bpm: 100, bars: 4, key: 0, tracks: [{ type: 'melody', name: 'p', inst: 'piano', notes: [] }] }, { own: true });
    setView('score');
    ui.sc.input = true; ui.sc.cursor = 0; ui.sc.dur = 48; renderScoreEdit();
  });
  await p.waitForTimeout(400);
  const out = {};
  const notes = () => p.evaluate(() => track().notes.map((n) => noteName(n.p) + (n.art ? '[' + n.art.join(',') + ']' : '')).join(' '));
  // 音を入れて、すぐに Shift＋S など
  for (const [key, art] of [['c', 'Shift+S'], ['d', 'Shift+V'], ['e', 'Shift+N'], ['f', 'Shift+O']]) { await p.keyboard.press(key); await p.keyboard.press(art); }
  await p.keyboard.press('g'); await p.keyboard.press('a'); await p.keyboard.press('b'); await p.keyboard.press('c');
  out['入れた音と記号'] = await notes();
  // もう一度おすと消える
  await p.keyboard.press('Shift+O');
  await p.keyboard.press('Shift+O');
  out['Shift+O を2回で消える（最後の音）'] = await p.evaluate(() => (track().notes.find((n) => n.s === 336).art || []).join() || 'なし');
  // S（Shift なし）はスラー、N（Shift なし）は入力モード切りかえ のまま
  await p.evaluate(() => { ui.sc.sel = new Set(['0:60']); renderScoreEdit(); });
  await p.keyboard.press('s');
  out['S はスラー'] = await p.evaluate(() => (track().slurs || []).length);
  await p.keyboard.press('Escape');
  // 選択：1小節目の2つ目の音から、Ctrl＋Shift＋→ で小節のおわりまで
  await p.evaluate(() => { ui.sc.sel = new Set(['48:62']); ui.sc.selByInput = false; renderScoreEdit(); });
  await p.keyboard.press('Control+Shift+ArrowRight');
  out['Ctrl+Shift+→（小節のおわりまで）'] = await p.evaluate(() => [...ui.sc.sel].map((k) => noteName(+k.split(':')[1])).join(''));
  await p.evaluate(() => { ui.sc.sel = new Set(['288:69']); ui.sc.selByInput = false; renderScoreEdit(); });
  await p.keyboard.press('Control+Shift+ArrowLeft');
  out['Ctrl+Shift+←（小節のはじめまで）'] = await p.evaluate(() => [...ui.sc.sel].map((k) => noteName(+k.split(':')[1])).join(''));
  // Ctrl＋G で3小節目へ
  answer = '3';
  await p.keyboard.press('Escape');
  await p.keyboard.press('Control+g');
  await p.waitForTimeout(200);
  out['Ctrl+G 3'] = await p.evaluate(() => barOf(ui.sc.cursor) + 1);
  // Ctrl＋Insert：2小節目の前に1小節（2小節目にいるとき）
  answer = null;
  await p.evaluate(() => { ui.sc.cursor = barStart(1); ui.sc.sel = new Set(); renderScoreEdit(); });
  await p.keyboard.press('Control+Insert');
  out['Ctrl+Insert のあと：小節数・2小節目の音の位置'] = await p.evaluate(() => song.bars + '・' + track().notes.filter((n) => n.s >= 192).map((n) => n.s).join(','));
  await p.keyboard.press('Control+Delete');
  out['Ctrl+Delete のあと：小節数・音の位置'] = await p.evaluate(() => song.bars + '・' + track().notes.filter((n) => n.s >= 192).map((n) => n.s).join(','));
  console.log(JSON.stringify({ ...out, errs }, null, 1));
  await b.close();
})();
