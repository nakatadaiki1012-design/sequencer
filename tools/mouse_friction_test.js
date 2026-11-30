// マウス・指での入力のやりにくさを直したところ
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('dialog', (d) => d.accept());
  await p.goto('http://localhost:8765/?notour');
  await p.waitForFunction(() => typeof loadSong === 'function');
  await p.waitForTimeout(500);
  const out = {};
  const load = (notes, input) => p.evaluate(([notes, input]) => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); loadSong({ v: 2, title: 't', bpm: 100, bars: 4, key: 0, tracks: [{ type: 'melody', name: 'm', inst: 'piano', notes }] }, { own: true }); setView('score'); ui.sc.input = input; ui.sc.dur = 48; renderScoreEdit(); }, [notes, input]);
  const notes = () => p.evaluate(() => track().notes.slice().sort((a, b) => a.s - b.s || a.p - b.p).map((n) => n.s + ':' + n.p + ':' + n.l).join(' '));
  // 1) 休符の玉の左はしをおしても、その拍に入る
  await load([{ s: 0, p: 64, l: 48 }, { s: 48, p: 64, l: 48 }], true);
  await p.waitForTimeout(400);
  const rest = await p.$$eval('#scoreEditView .rest', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return { s: +e.dataset.s, x: r.left, y: r.top + r.height / 2, w: r.width }; }));
  await p.waitForTimeout(0); const r96 = rest.find((q) => q.s === 96);
  await p.mouse.click(r96.x + 1, r96.y);
  await p.waitForTimeout(300);
  out['3拍目の休符の左はしをおした'] = await notes();
  // 2) 音符をおして2pxぶれても、高さはかわらない
  await load([{ s: 0, p: 60, l: 48 }], false);
  const nh = await p.$('#scoreEditView .nh');
  const bb = await nh.boundingBox();
  await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await p.mouse.down();
  await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2 - 2);
  await p.mouse.up();
  await p.waitForTimeout(200);
  out['2pxぶれ'] = await notes();
  // 3) ちゃんとドラッグすれば動く
  const nh2 = await p.$('#scoreEditView .nh');
  const b2 = await nh2.boundingBox();
  await p.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2);
  await p.mouse.down();
  for (let i = 1; i <= 6; i++) await p.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2 - i * 3);
  await p.mouse.up();
  await p.waitForTimeout(200);
  out['18px上へドラッグ'] = await notes();
  // 4) 五線の外をおすと、えらんだのが外れる
  await p.evaluate(() => { ui.sc.sel = new Set([track().notes[0].s + ':' + track().notes[0].p]); renderScoreEdit(); });
  const sv = await (await p.$('#scoreEditView svg')).boundingBox();
  await p.mouse.click(sv.x + sv.width / 2, sv.y + sv.height - 4);
  await p.waitForTimeout(200);
  out['五線の外をおした：えらんだ数'] = await p.evaluate(() => ui.sc.sel.size) + ' / 音:' + await notes();
  // 5) 楽譜の画面の「小節を入れる」は、カーソルの小節の前に
  await load([{ s: 0, p: 60, l: 48 }, { s: 192, p: 62, l: 48 }, { s: 384, p: 64, l: 48 }], false);
  await p.evaluate(() => { ui.sc.cursor = 192; ui.sc.sel = new Set(); insertBars(); });
  out['2小節目で小節を入れる'] = await notes() + ' / 小節数 ' + await p.evaluate(() => song.bars);
  await p.evaluate(() => { ui.sc.cursor = 192; ui.sc.sel = new Set(); deleteBars(); });
  out['2小節目で小節を詰める'] = await notes() + ' / 小節数 ' + await p.evaluate(() => song.bars);
  // 6) 曲のはじめの「拍子・調」で、調もえらべる
  await p.evaluate(() => openBarDialog(0));
  out['はじめの設定に調'] = await p.evaluate(() => { const l = $('#barKey').closest('label'); return getComputedStyle(l).display !== 'none'; });
  await p.evaluate(() => { $('#barKey').value = '2:0'; $('#barOk').click(); });
  out['調をDに'] = await p.evaluate(() => song.key + ' / 音:' + track().notes.map((n) => n.p).join(','));
  console.log(JSON.stringify({ ...out, errs }, null, 1));
  await b.close();
})();
