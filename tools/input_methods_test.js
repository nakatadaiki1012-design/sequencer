// いろいろな操作のしかた：窓の切りかえ・取り消し・トラックパッド・Esc・右クリック・ダブルクリック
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
  const load = (view) => p.evaluate((view) => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); loadSong({ v: 2, title: 't', bpm: 100, bars: 8, key: 0, tracks: [{ type: 'melody', name: 'm', inst: 'piano', notes: [{ s: 0, p: 60, l: 48 }, { s: 192, p: 64, l: 48 }] }] }, { own: true }); setView(view); if (view === 'score') { ui.sc.input = false; renderScoreEdit(); } }, view);
  const notes = () => p.evaluate(() => track().notes.slice().sort((a, c) => a.s - c.s).map((n) => n.s + ':' + n.p + ':' + n.l).join(' '));
  const at = (t, pitch) => p.evaluate(([t, pitch]) => { const sc = $('#scroller'); const r = sc.getBoundingClientRect(); const rows = rowsFor(track()); const ri = rows.findIndex((q) => q.p === pitch); sc.scrollTop = Math.max(0, RH + ri * rowH(track()) - 200); sc.scrollLeft = 0; const rh = rowH(track()); return { x: r.left + LW + t * ppt() - sc.scrollLeft, y: r.top + RH + ri * rh + rh / 2 - sc.scrollTop }; }, [t, pitch]);
  // 1) ピアノロール：音のおわりをのばしているとちゅうで、窓をはなれる → そこで終わる
  await load('grid'); await p.waitForTimeout(300);
  let q = await at(46, 60);
  await p.mouse.move(q.x, q.y); await p.mouse.down(); await p.mouse.move(q.x + 40, q.y, { steps: 4 });
  await p.evaluate(() => dispatchEvent(new Event('blur')));
  await p.mouse.move(q.x + 200, q.y, { steps: 4 });
  const afterBlur = await notes();
  await p.mouse.up();
  out['窓をはなれたらドラッグ終わり'] = afterBlur + ' / ドラッグ中:' + await p.evaluate(() => !!drag);
  // 2) 取り消し（pointercancel）：やりかけの移動は元にもどる
  await load('grid'); await p.waitForTimeout(300);
  q = await at(10, 60);
  await p.mouse.move(q.x, q.y); await p.mouse.down(); await p.mouse.move(q.x + 120, q.y - 40, { steps: 5 });
  const mid = await notes();
  await p.evaluate(() => $('#scroller').dispatchEvent(new PointerEvent('pointercancel', { bubbles: true })));
  await p.mouse.up();
  out['取り消し：とちゅう → あと'] = mid + ' → ' + await notes();
  // 3) ダブルクリックでは消えない
  await load('grid'); await p.waitForTimeout(300);
  q = await at(10, 60);
  await p.mouse.dblclick(q.x, q.y); await p.waitForTimeout(200);
  out['ダブルクリックのあと'] = await notes();
  // 4) 右クリックのメニュー（ピアノロール）
  q = await at(10, 60);
  await p.mouse.click(q.x, q.y, { button: 'right' }); await p.waitForTimeout(150);
  out['右クリック（ロール）'] = await p.evaluate(() => [...document.querySelectorAll('.ctxmenu button:not([disabled])')].map((x) => x.firstChild.textContent).join('・'));
  await p.keyboard.press('Escape');
  out['Esc でメニューがとじる'] = await p.evaluate(() => !document.querySelector('.ctxmenu'));
  // 5) 楽譜：トラックパッドの小さなつまむ操作でも大きさが変わる
  await load('score'); await p.waitForTimeout(400);
  const box = await (await p.$('#scoreEditView')).boundingBox();
  await p.mouse.move(box.x + 300, box.y + 200);
  for (let i = 0; i < 30; i++) { await p.evaluate(() => $('#scoreEditView').dispatchEvent(new WheelEvent('wheel', { deltaY: -1, ctrlKey: true, bubbles: true, cancelable: true, clientX: 300, clientY: 300 }))); await p.waitForTimeout(20); }
  await p.waitForTimeout(100);
  out['楽譜：小さなつまむ操作30回の大きさ'] = await p.evaluate(() => ui.sc.zoom);
  // 6) 楽譜の右クリック
  const nh = await (await p.$('#scoreEditView .nh')).boundingBox();
  await p.mouse.click(nh.x + nh.width / 2, nh.y + nh.height / 2, { button: 'right' }); await p.waitForTimeout(200);
  out['右クリック（楽譜）'] = await p.evaluate(() => [...document.querySelectorAll('.ctxmenu button')].length + '個 / えらんだ:' + [...ui.sc.sel].join());
  await p.evaluate(() => { const b0 = [...document.querySelectorAll('.ctxmenu button')].find((x) => x.textContent.startsWith('移調')); b0 && 0; ctxClose(); });
  // 7) 小窓の中のえらぶ欄で Esc → 小窓がとじる
  await p.evaluate(() => { const d = $('#popRules'); d.open = true; d.querySelector('select').focus(); });
  await p.keyboard.press('Escape');
  out['小窓の中で Esc'] = await p.evaluate(() => ($('#popRules').open ? 'ひらいたまま' : 'とじた'));
  // 8) 鍵盤を押さえたまま窓をはなれる → 止まる
  await load('grid'); await p.waitForTimeout(200);
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  await p.keyboard.down('a'); await p.waitForTimeout(100);
  const h1 = await p.evaluate(() => held.size);
  await p.evaluate(() => dispatchEvent(new Event('blur')));
  out['鍵盤：押さえた数 → 窓をはなれたあと'] = h1 + ' → ' + await p.evaluate(() => held.size);
  await p.keyboard.up('a');
  console.log(JSON.stringify({ ...out, errs }, null, 1));
  await b.close();
})();
