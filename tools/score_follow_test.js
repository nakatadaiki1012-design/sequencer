// 楽譜：再生中に自分で上下に動かしたら、しばらく（6秒）は再生の位置に引きもどさない
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); const p = await b.newPage({ viewport: { width: 1200, height: 700 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    loadSong({ v: 2, title: 't', bpm: 120, bars: 40, key: 0, tracks: Array.from({ length: 8 }, (_, k) => ({ type: 'melody', name: 'p' + k, inst: 'piano', notes: Array.from({ length: 160 }, (_, i) => ({ s: i * 48, p: 60 + (i % 12), l: 48 })) })) }); setView('score'); });
  await p.waitForTimeout(800);
  await p.click('#btnPlay'); await p.waitForTimeout(1500);
  const top0 = await p.evaluate(() => $('#scoreEditView').scrollTop);
  // ホイールで下へ
  await p.mouse.move(600, 400); await p.mouse.wheel(0, 1500); await p.waitForTimeout(1500);
  const top1 = await p.evaluate(() => $('#scoreEditView').scrollTop);
  await p.waitForTimeout(6500);
  const top2 = await p.evaluate(() => $('#scoreEditView').scrollTop);
  await p.evaluate(() => stop());
  const ok = {
    'ホイールで下に動かしたあと、引きもどされない': top1 > top0 + 500,
    '6秒たつと、また再生の位置についていく': top2 < top1 - 300,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify({ top0, top1, top2 })); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
