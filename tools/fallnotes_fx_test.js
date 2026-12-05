// ピアノで弾く：見た目（光る鍵盤・キラキラ・本物らしい鍵盤）と、じゆうに弾く・重さ
const { chromium } = require('playwright');
const out = process.argv[2] || '.';
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1366, height: 820 }, deviceScaleFactor: 2 }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = {};
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d && d.open) d.close(); loadSong(sampleSong()); selectTrack(0); try { localStorage.removeItem('otsumiki-fall'); } catch (e) {} openFall(); fnSet({ mode: 'listen', speed: 1 }); });
  await p.click('#dlgFall .fnplay');
  await p.waitForTimeout(3400);
  r['聞く：光っている鍵盤・キラキラの数'] = await p.evaluate(() => `${FN.parts.length}`);
  await p.screenshot({ path: out + '/fall_listen.png' });
  // 待つ：正しく10回れんぞく → 大きくほめる
  await p.evaluate(() => { fnSet({ mode: 'wait' }); fnPlay(true); for (let i = 0; i < 10; i++) { const g = FN.groups[FN.gi]; FN.S = g.ts; for (const q of g.ps) { fallMidi(q, true); fallMidi(q, false); } } });
  r['10回れんぞくでほめる'] = await p.evaluate(() => FN.flash.some((f) => f.big) ? FN.flash.find((f) => f.big).txt : 'なし');
  await p.waitForTimeout(250);
  await p.screenshot({ path: out + '/fall_combo.png' });
  // じゆうに弾く
  await p.evaluate(() => fnSet({ mode: 'free' }));
  r['じゆうに弾く：ボタン'] = await p.evaluate(() => ({ 再生: getComputedStyle(document.querySelector('#dlgFall .fnplay')).display, 速さ: getComputedStyle(document.querySelector('#dlgFall .fnsp')).display, 鍵盤: `${FN.lo}〜${FN.hi}` }));
  for (const k of ['a', 'd', 'g']) await p.keyboard.down(k);
  await p.waitForTimeout(700);
  for (const k of ['a', 'd', 'g']) await p.keyboard.up(k);
  await p.keyboard.down('k'); await p.waitForTimeout(300);
  r['じゆうに弾く：のぼっていく音'] = await p.evaluate(() => FN.rib.map((q) => `${FN_DOREMI[q.p % 12]}${q.end ? '' : '(おしている)'}`).join(' '));
  await p.screenshot({ path: out + '/fall_free.png' });
  await p.keyboard.up('k');
  // 重さ：1回描くのにかかる時間（キラキラいっぱい）
  r['1回描く時間（ミリ秒）'] = await p.evaluate(() => { for (let i = 0; i < 200; i++) fnSpark(Math.random() * 800, 500, '#43c463', 1); for (const m of [60, 62, 64, 65, 67]) FN.down.set(m, 0); const t0 = performance.now(); for (let i = 0; i < 60; i++) fnDraw(); const ms = (performance.now() - t0) / 60; FN.down.clear(); return +ms.toFixed(2); });
  r['キラキラを切る'] = await p.evaluate(() => { document.querySelector('#dlgFall .fnfx').click(); return `${FN.fx}・${FN.parts.length}`; });
  // スマホ横
  await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(300);
  await p.evaluate(() => { document.querySelector('#dlgFall .fnfx').click(); fnSet({ mode: 'free' }); for (const m of [60, 64, 67]) fnPress(m); });
  await p.waitForTimeout(400);
  await p.screenshot({ path: out + '/fall_phone.png' });
  r['エラー'] = errs;
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
