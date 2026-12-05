// じゆうに弾く：音階ロック（ピアノ・ギター）
const { chromium } = require('playwright');
const out = process.argv[2] || '.';
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1366, height: 820 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = {};
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d && d.open) d.close(); loadSong(sampleSong()); try { localStorage.removeItem('otsumiki-fall'); } catch (e) {} openFall('piano'); fnSet({ mode: 'free' }); });
  r['えらぶ所は、じゆうに弾くのときだけ'] = await p.evaluate(() => { const a = getComputedStyle(document.querySelector('#dlgFall .fnlock')).display; fnSet({ mode: 'wait' }); const z = getComputedStyle(document.querySelector('#dlgFall .fnlock')).display; fnSet({ mode: 'free' }); return `${a}・${z}`; });
  r['なし：そのまま'] = await p.evaluate(() => { fnPress(61); const d = [...FN.down.keys()]; fnRelease(61); return d.join(',') + '・のこり' + FN.down.size; });
  r['曲の音階（ハ長調）：ド♯→ド、ファ♯→ファ、ラ♯→ラ'] = await p.evaluate(() => { const s = document.querySelector('#dlgFall .fnlock'); s.value = 'key'; s.dispatchEvent(new Event('change')); const o = []; for (const m of [61, 66, 70, 64]) { fnPress(m); o.push([...FN.down.keys()][0]); fnRelease(m); } return o.join(',') + '・のこり' + FN.down.size; });
  r['ペンタトニック：ファ→ミ、シ→ラ'] = await p.evaluate(() => { FN.lock = 'penta'; return [65, 71].map(fnLockSnap).join(','); });
  r['ブルース（ド）'] = await p.evaluate(() => { FN.lock = 'blues'; return [...fnLockSet()].sort((a, z) => a - z).join(','); });
  r['どの鍵盤をおしても音階の音'] = await p.evaluate(() => { FN.lock = 'penta'; const set = fnLockSet(); let ok = true; for (let m = 36; m < 96; m++) if (!set.has(fnLockSnap(m) % 12)) ok = false; return ok; });
  await p.evaluate(() => { fnPress(60); fnPress(64); }); await p.waitForTimeout(400);
  await p.screenshot({ path: out + '/lock_piano.png' });
  await p.evaluate(() => { fnRelease(60); fnRelease(64); document.querySelector('#dlgFall .fninst [data-i="guitar"]').click(); });
  await p.waitForTimeout(300);
  r['ギター：指板タッチも音階の音になる'] = await p.evaluate(() => { const cv = document.querySelector('#dlgFall .fncv'), rc = cv.getBoundingClientRect(), T = FN.geo.gt; const x = rc.left + (T.xf(0) + T.xf(1)) / 2, y = rc.top + T.fbY(5); cv.dispatchEvent(new PointerEvent('pointerdown', { clientX: x, clientY: y, pointerId: 1, bubbles: true })); const d = [...FN.down.keys()][0]; cv.dispatchEvent(new PointerEvent('pointerup', { clientX: x, clientY: y, pointerId: 1, bubbles: true })); return `1弦1フレット（ファ65）→${d}・のこり${FN.down.size}`; });
  await p.waitForTimeout(200);
  await p.screenshot({ path: out + '/lock_guitar.png' });
  r['エラー'] = errs.join(' / ') || 'なし';
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
