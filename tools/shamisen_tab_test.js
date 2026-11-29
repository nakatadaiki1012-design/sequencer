// 三味線のTAB譜（文化譜）：五線とつながったTAB譜。勘所を 0・1・2・3・#・4… で書く。糸は上から 三・二・一
// 使い方：node tools/shamisen_tab_test.js [写真を置くフォルダ]
const { chromium } = require('playwright');
const os = require('os');
const path = require('path');
const SHOT = process.argv[2] || os.tmpdir();
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 1000 }, deviceScaleFactor: 2 });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour');
  await p.waitForFunction(() => typeof loadSong === 'function');
  await p.waitForTimeout(500);
  const out = {};
  const N = (ps, l = 48) => ps.map((pp, i) => ({ s: i * l, p: pp, l }));
  // 本調子・4本（一の糸 C3・二の糸 F3・三の糸 C4）。C D E♭ E F G A B♭ B C D …
  await p.evaluate((notes) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    loadSong({ v: 2, title: '三味線', bpm: 100, bars: 4, key: 0, tracks: [{ type: 'melody', name: '三味線', inst: 'shamisen', kk: { tun: 'honchoshi', hon: 4 }, notes }] }, { own: true });
    setView('score');
    setTabMode(track(), 'both');
  }, N([48, 50, 51, 52, 53, 55, 57, 58, 59, 60, 62, 64, 65, 67, 72, 76]));
  await p.waitForTimeout(800);
  out['糸の名前（上から）'] = await p.evaluate(() => [...document.querySelectorAll('#scoreEditView .tabclef')].map((t) => t.textContent).reverse().join(''));
  out['勘所の字'] = await p.evaluate(() => [...document.querySelectorAll('#scoreEditView .tabn')].map((g) => '一二三'[+g.dataset.str] + g.querySelector('text').textContent).join(' '));
  await (await p.$('#scoreEditView svg')).screenshot({ path: path.join(SHOT, 'shamisen_tab.png') });
  // 二上り・3本にすると、糸の高さがかわる
  await p.evaluate(() => { edit(() => { track().kk = { tun: 'niagari', hon: 3 }; }, 'x'); renderScoreEdit(); });
  await p.waitForTimeout(400);
  out['二上り・3本の糸'] = await p.evaluate(() => tabTunOf(track()).map(noteName).join(' '));
  // 勘所の番号で入れる：一の糸で「4」→ F（C から5つ上）、「#」の場所は「4」より1つ下
  await p.evaluate(() => { edit(() => { track().kk = { tun: 'honchoshi', hon: 4 }; track().notes = []; }, 'x'); renderScoreEdit(); ui.sc.cursor = 0; tabPop(null, null, { mode: 'fret', str: 0 }); });
  out['パネルの見出し'] = await p.evaluate(() => $('#tabPop .dphead b').textContent);
  out['パネルのボタン'] = await p.evaluate(() => [...document.querySelectorAll('#tabPop [data-f]')].map((x) => x.textContent).join(' '));
  await p.keyboard.press('4');
  await p.waitForTimeout(300);
  await p.evaluate(() => { const b = [...document.querySelectorAll('#tabPop [data-f]')].find((x) => x.textContent === '#'); b.click(); });
  await p.waitForTimeout(300);
  await p.keyboard.press('1');
  await p.keyboard.press('0');
  await p.waitForTimeout(300);
  out['入れた音（4・#・10）'] = await p.evaluate(() => track().notes.map((n) => noteName(n.p)).join(' '));
  // 五線の音を直すと、TAB譜もかわる
  await p.evaluate(() => { tabPopClose(); edit(() => { track().notes[0].p += 2; }, 'x'); renderScoreEdit(); });
  await p.waitForTimeout(400);
  out['五線を直すとTABも'] = await p.evaluate(() => [...document.querySelectorAll('#scoreEditView .tabn text')].map((t) => t.textContent).join(' '));
  // ギターはいつもどおり「TAB」と数字
  await p.evaluate(() => { loadSong({ v: 2, title: 'g', bpm: 100, bars: 1, key: 0, tracks: [{ type: 'melody', name: 'ギター', inst: 'guitar', notes: [{ s: 0, p: 52, l: 48 }, { s: 48, p: 57, l: 48 }] }] }, { own: true }); setView('score'); setTabMode(track(), 'both'); });
  await p.waitForTimeout(500);
  out['ギターはいつもどおり'] = await p.evaluate(() => [...document.querySelectorAll('#scoreEditView .tabclef')].map((t) => t.textContent).join('') + ' ' + [...document.querySelectorAll('#scoreEditView .tabn text')].map((t) => t.textContent).join(' '));
  console.log(JSON.stringify({ ...out, errs }, null, 1));
  await b.close();
})();
