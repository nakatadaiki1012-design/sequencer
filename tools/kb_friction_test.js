// キーボード入力のやりにくさを直したところ
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('dialog', (d) => d.accept('5'));
  await p.goto('http://localhost:8765/?notour');
  await p.waitForFunction(() => typeof loadSong === 'function');
  await p.waitForTimeout(500);
  const out = {};
  const load = (notes, inst = 'piano', extra = {}) => p.evaluate(([notes, inst, extra]) => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); loadSong({ v: 2, title: 't', bpm: 100, bars: 6, key: 0, tracks: [{ type: 'melody', name: 'm', inst, notes, ...extra }] }, { own: true }); setView('score'); ui.sc.input = false; renderScoreEdit(); }, [notes, inst, extra]);
  const notes = () => p.evaluate(() => track().notes.slice().sort((a, b) => a.s - b.s || a.p - b.p).map((n) => n.s + ':' + n.p + (n.v === 2 ? 'v2' : '')).join(' '));
  const keys = async (...ks) => { for (const k of ks) { await p.keyboard.press(k); await p.waitForTimeout(60); } };
  // 1) 声部1と2に同じ高さ：↑で声部1だけ
  await load([{ s: 0, p: 60, l: 48 }, { s: 0, p: 60, l: 48, v: 2 }, { s: 48, p: 64, l: 48 }]);
  await p.evaluate(() => { ui.sc.voice = 1; ui.sc.sel = new Set(['0:60']); renderScoreEdit(); });
  await keys('ArrowUp');
  out['同じ高さの声部1だけ↑'] = await notes();
  // 2) Backspace（えらんでいない）：いまの声部だけ
  await load([{ s: 0, p: 67, l: 48 }, { s: 0, p: 60, l: 48, v: 2 }]);
  await p.evaluate(() => { ui.sc.voice = 1; ui.sc.sel = new Set(); ui.sc.cursor = 48; renderScoreEdit(); });
  await keys('Backspace');
  out['Backspace で声部1だけ消える'] = await notes();
  // 3) 小節ごとコピー：休みもふくめて、小節の線にそろう
  await load([{ s: 48, p: 60, l: 48 }, { s: 96, p: 62, l: 48 }]);
  await p.evaluate(() => { ui.sc.sel = new Set(); ui.sc.cursor = 0; renderScoreEdit(); });
  await keys('Control+Shift+ArrowRight', 'Control+c', 'Control+ArrowRight');
  out['Ctrl+Shift+→ のあと Ctrl+→ のカーソル'] = await p.evaluate(() => ui.sc.cursor);
  await keys('Control+v', 'Control+v', 'Control+v');
  out['3回貼りつけ'] = await notes();
  // 4) えらんだ和音に Shift＋音名
  await load([{ s: 0, p: 60, l: 48 }, { s: 0, p: 64, l: 48 }]);
  await p.evaluate(() => { ui.sc.sel = new Set(['0:60', '0:64']); ui.sc.lastIns = null; renderScoreEdit(); });
  await keys('Shift+G');
  out['えらんだ和音に Shift+G'] = await notes();
  // 5) ベースの和音：根音が上がっていかない
  await load([], 'bass');
  await p.evaluate(() => { ui.sc.input = true; ui.sc.cursor = 0; ui.sc.lastIns = { t: 0, d: 0, p: null, ref: 48 }; renderScoreEdit(); });
  await keys('c', 'Shift+E', 'Shift+G', 'a', 'Shift+C', 'Shift+E', 'f', 'Shift+A', 'Shift+C', 'g', 'Shift+B', 'Shift+D');
  out['ベースの和音の根音'] = await p.evaluate(() => [0, 48, 96, 144].map((t) => Math.min(...track().notes.filter((n) => n.s === t).map((n) => n.p))).join(' '));
  // 6) 入れたばかりの音を Backspace：すきまをあけない
  await load([]);
  await p.evaluate(() => { ui.sc.input = true; ui.sc.cursor = 0; ui.sc.lastIns = null; renderScoreEdit(); });
  await keys('c', 'd', 'Backspace', 'e');
  out['C D ⌫ E'] = await notes();
  // 7) Ctrl+K は、カーソルの拍に
  await load([{ s: 0, p: 60, l: 48 }, { s: 96, p: 64, l: 48 }]);
  await p.evaluate(() => { ui.sc.sel = new Set(['96:64']); ui.sc.cursor = 96; renderScoreEdit(); scChord(); });
  out['Ctrl+K の拍'] = await p.evaluate(() => ui.chd && ui.chd.o);
  await p.evaluate(() => { const c = document.querySelector('#chdEd'); if (c) c.hidden = true; ui.chd = null; });
  // 8) えらんだ音を移調（5半音）
  await load([{ s: 0, p: 60, l: 48 }, { s: 48, p: 64, l: 48 }]);
  await p.evaluate(() => { ui.sc.sel = new Set(['0:60', '48:64']); renderScoreEdit(); scTransposeSel(); });
  out['4度上へ移調'] = await notes() + ' / えらんだまま:' + await p.evaluate(() => [...ui.sc.sel].join(' '));
  console.log(JSON.stringify({ ...out, errs }, null, 1));
  await b.close();
})();
