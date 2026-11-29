// 入力の直し：弱起のカーソル・声部2の同音・Ctrl+↓ のあとの音の高さ・和音の R・音域のはし・前の曲のようすを持ちこさない・3連符が続く・+ でのばす・転調の ♮
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour');
  await p.waitForFunction(() => typeof loadSong === 'function');
  await p.waitForTimeout(300);
  const out = {};
  const load = (sg) => p.evaluate((sg) => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); loadSong(sg, { own: true }); setView('score'); ui.sc.input = true; renderScorePal(); }, sg);
  const notes = () => p.evaluate(() => track().notes.slice().sort((a, c) => a.s - c.s || a.p - c.p).map((n) => n.s + ':' + n.p + (n.v === 2 ? 'v2' : '') + (n.l !== 48 ? '/' + n.l : '')).join(' '));
  const keys = async (ks) => { for (const k of ks) { await p.keyboard.press(k); await p.waitForTimeout(30); } await p.waitForTimeout(120); };
  const S = (extra) => ({ v: 2, title: 'x', bpm: 100, bars: 4, key: 0, tracks: [{ type: 'melody', name: 'p', inst: 'flute', notes: [] }], ...extra });
  // 弱起
  await load(S({ pickup: 48 }));
  await p.waitForTimeout(300);
  out['弱起：カーソルのはじめ'] = await p.evaluate(() => ui.sc.cursor);
  await keys(['4', 'g', 'c', 'd']);
  out['弱起：入れた音'] = await notes();
  // 声部2の同音
  await load(S({ tracks: [{ type: 'melody', name: 'p', inst: 'flute', notes: [{ s: 0, p: 79, l: 96 }] }] }));
  await keys(['v']);
  await p.evaluate(() => { ui.sc.cursor = 0; ui.sc.lastIns = { p: 79, ref: 79, t: 0 }; });
  await keys(['4', 'g', 'e']);
  out['声部2で同じ高さ'] = await notes();
  // Ctrl+↓ のあとの音
  await load(S());
  await keys(['4', 'c', 'Control+ArrowDown', 'd', 'e']);
  out['Ctrl+↓ のあと'] = await notes();
  // 和音のあとの R
  await load(S());
  await keys(['4', 'c', 'Shift+e', 'Shift+g', 'r']);
  out['和音のあとの R'] = await notes();
  // 3連符が続く（T のあと、長さを変えても）
  await load(S());
  await keys(['3', 't', 'c', 'd', '4', 'e']);
  out['3連（T）のあと 4 にしても3連のまま'] = await p.evaluate(() => track().notes.map((n) => n.l).join(','));
  // + でのばす
  await load(S());
  await keys(['4', 'g', '+', 'a']);
  out['g のあと + （のばす）→ a'] = await notes();
  // 音域のはし：とても高く打ちつづけても、ド8 より上に行かず、同じ音にならない
  await load(S());
  await keys(['4', 'c', 'Control+ArrowUp', 'Control+ArrowUp', 'Control+ArrowUp', 'd', 'e', 'f', 'g', 'a', 'b', 'c', 'd']);
  out['高いはし'] = await p.evaluate(() => track().notes.map((n) => n.p).join(','));
  // 前の曲のようすを持ちこさない
  await p.evaluate(() => { ui.sc.voice = 2; });
  await load(S({ tracks: [{ type: 'melody', name: 'cb', inst: 'contrabass', notes: [] }] }));
  await keys(['4', 'e']);
  out['新しい曲（コントラバス）の1つ目の E'] = await notes();
  // 転調の ♮：ニ長調 → ヘ長調（♯2 を ♮ で消して ♭1）
  out['転調 D→F の記号'] = await p.evaluate(() => { loadSong({ v: 2, title: 'x', bpm: 100, bars: 4, key: 2, keys: { 2: { key: 5, minor: false } }, tracks: [{ type: 'melody', name: 'p', inst: 'flute', notes: [{ s: 0, p: 74, l: 192 }, { s: 384, p: 77, l: 192 }] }] }, { own: true }); const { o } = scorePlan(song.tracks.map((t) => t.id)); const div = document.createElement('div'); div.innerHTML = Notation.render({ ...o, perLine: 4 }); const uses = [...div.querySelectorAll('[data-g], use, path')].length; const svg = div.innerHTML; return { nat: (svg.match(/accidentalNatural/g) || []).length, html: svg.length }; });
  console.log(JSON.stringify({ ...out, errs }, null, 1));
  await b.close();
})();
