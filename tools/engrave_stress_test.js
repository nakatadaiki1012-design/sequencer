// 浄書のいじわるテスト：記号をつめこんだ曲を描いて、画像にする（目で見て確かめる用）＋記号どうしの重なりを数える
// 使い方：OUT=フォルダ node -r ./tools/_serve.js tools/engrave_stress_test.js [曲の名前] [はば]
const { chromium } = require('playwright');
const SONGS = require('./engrave_stress_songs.js');
const OUT = process.env.OUT || 'undefined/';
const only = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2] : null;
const W = +(process.argv[3] || 1366);
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: W, height: 900 }, deviceScaleFactor: +(process.env.DPR || 2) }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(1000);
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); });
  const res = {};
  for (const [name, sg] of Object.entries(SONGS)) {
    if (only && only !== name) continue;
    await p.evaluate((sg) => { loadSong(JSON.parse(JSON.stringify(sg)), { own: true }); const S = scoreSettings(); Object.assign(S, sg.score || {}); S.accomp = false; Notation.clearCache(); setView('grid'); setView('score'); }, sg);
    await p.waitForTimeout(600);
    // 楽譜だけを、白い紙の上にならべて撮る（画面のスクロールに切られないように）
    await p.evaluate(() => { let o = document.querySelector('#stressShot'); if (!o) { o = document.createElement('div'); o.id = 'stressShot'; o.style.cssText = 'position:absolute;left:0;top:0;z-index:99999;background:#fff;width:1021px'; document.body.appendChild(o); } const svg = document.querySelector('#scoreEditView svg').cloneNode(true); svg.querySelectorAll('.sccur,.scsel,.schover').forEach((e) => e.remove()); svg.style.width = '1021px'; svg.style.height = 'auto'; o.innerHTML = ''; o.appendChild(svg); });
    const el = await p.$('#stressShot');
    await el.screenshot({ path: `${OUT}stress_${name}.png` });
    res[name] = await p.evaluate(() => { const svg = document.querySelector('#scoreEditView svg'); const vb = svg.viewBox.baseVal; return `${Math.round(vb.width)}x${Math.round(vb.height)}`; });
  }
  console.log(JSON.stringify(res), 'エラー', errs.length, errs.slice(0, 3)); await b.close();
})();
