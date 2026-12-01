// リズムの型（P）・歌詞から音符（U）・モチーフを育てる（M）
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour');
  await p.waitForFunction(() => typeof loadSong === 'function');
  await p.waitForTimeout(500);
  const out = {};
  const load = (notes, key = 0) => p.evaluate(([notes, key]) => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); loadSong({ v: 2, title: 't', bpm: 120, bars: 4, key, tracks: [{ type: 'melody', name: 'm', inst: 'piano', notes }] }, { own: true }); setView('score'); ui.sc.input = true; ui.sc.cursor = 0; ui.sc.dur = 48; ui.sc.lastIns = null; ui.sc.rhy = null; renderScoreEdit(); }, [notes, key]);
  const notes = () => p.evaluate(() => song.tracks[0].notes.slice().sort((a, c) => a.s - c.s || a.p - c.p).map((n) => n.s + ':' + noteName(n.p, true) + ':' + n.l + (n.ly ? ':' + n.ly : '')).join(' '));
  const type = async (s) => { for (const c of s) { await p.keyboard.press(c); await p.waitForTimeout(40); } await p.waitForTimeout(150); };
  // 1) リズムの型 8. 16
  await load([]);
  p.once('dialog', (d) => d.accept('8. 16'));
  await p.keyboard.press('p'); await p.waitForTimeout(200);
  await type('cdefg');
  out['型 8. 16 で cdefg'] = await notes();
  out['ボタンの表示'] = await p.evaluate(() => $('#scWaysB') && $('#scWaysB').textContent);
  // 文字のフレーズも型どおり（長さを書いたものはそのまま）
  await p.keyboard.press('Control+e'); await p.waitForTimeout(150); await p.keyboard.type('ラ シ ド2'); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  out['型のまま Ctrl+E「ラ シ ド2」'] = await notes();
  await p.keyboard.press('p'); await p.waitForTimeout(100);
  out['P でやめる'] = await p.evaluate(() => ui.sc.rhy);
  // 3連の型
  await load([]);
  await p.evaluate(() => scRhyPattern('8t 8t 8t'));
  await type('cde');
  out['型 3連'] = await notes();
  // 2) 歌詞から
  await load([]);
  p.once('dialog', (d) => d.accept('さいた さいたー、ちゅーりっぷ'));
  await p.keyboard.press('u'); await p.waitForTimeout(250);
  out['歌詞から'] = await notes();
  out['高さ入れモード'] = await p.evaluate(() => ui.sc.repitch + ' end ' + ui.sc.repitchEnd);
  await type('cdecde');
  out['ドレミドレミ と高さ'] = await notes();
  // 3) モチーフを育てる
  for (const k of ['seq1', 'inv', 'ret', 'aug', 'dim', 'ans']) {
    await load([{ s: 0, p: 60, l: 48 }, { s: 48, p: 62, l: 24 }, { s: 72, p: 64, l: 24 }, { s: 96, p: 67, l: 96 }]);
    await p.evaluate((k) => { ui.sc.input = false; ui.sc.sel = new Set(['0:60', '48:62', '72:64', '96:67']); scDevelop(k); }, k);
    out['育てる ' + k] = (await notes()).split(' ').slice(4).join(' ');
  }
  // キー M → メニュー → 1 でゼクエンツ、もう一度 M 1
  await load([{ s: 0, p: 60, l: 48 }, { s: 48, p: 64, l: 48 }]);
  await p.evaluate(() => { ui.sc.input = false; ui.sc.sel = new Set(['0:60', '48:64']); renderScoreEdit(); });
  await p.waitForTimeout(150);
  await p.keyboard.press('m'); await p.waitForTimeout(150);
  out['メニュー'] = await p.evaluate(() => [...document.querySelectorAll('.ctxmenu button')].map((x) => x.textContent).join(' / '));
  await p.keyboard.press('1'); await p.waitForTimeout(150);
  await p.keyboard.press('m'); await p.waitForTimeout(150);
  await p.keyboard.press('1'); await p.waitForTimeout(150);
  out['M 1 を2回'] = await notes();
  // メニューで ↓ をおしても、音は動かない
  await p.keyboard.press('m'); await p.waitForTimeout(150);
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  out['メニューで↓（音は動かない）'] = await notes();
  out.errs = errs;
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
