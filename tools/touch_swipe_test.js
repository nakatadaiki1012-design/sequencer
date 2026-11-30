// 指で音符の上からなぞってスクロールしても、音の高さはかわらない（長おしのあとならドラッグで動く）
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour');
  await p.waitForFunction(() => typeof loadSong === 'function');
  await p.waitForTimeout(500);
  const out = {};
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); loadSong({ v: 2, title: 't', bpm: 100, bars: 4, key: 0, tracks: [{ type: 'melody', name: 'm', inst: 'piano', notes: [{ s: 0, p: 76, l: 48 }] }] }, { own: true }); setView('score'); ui.sc.input = false; renderScoreEdit(); });
  await p.waitForTimeout(500);
  const swipe = (hold) => p.evaluate(async (hold) => {
    const el = document.querySelector('#scoreEditView .nh');
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const ev = (type, yy, tgt) => tgt.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: yy, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
    ev('pointerdown', y, el);
    if (hold) await new Promise((r2) => setTimeout(r2, 380));
    for (let i = 1; i <= 10; i++) { ev('pointermove', y - i * 6, window); await new Promise((r2) => setTimeout(r2, 16)); }
    ev('pointerup', y - 60, window);
    await new Promise((r2) => setTimeout(r2, 100));
    return track().notes.map((n) => n.p).join(',');
  }, hold);
  out['なぞった（すぐ動かす）'] = await swipe(false);
  out['長おししてから動かす'] = await swipe(true);
  console.log(JSON.stringify({ ...out, errs }, null, 1));
  await b.close();
})();
