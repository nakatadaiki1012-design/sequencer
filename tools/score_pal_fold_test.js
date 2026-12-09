// 楽譜の入力の道具：たたんだ1行で、グループの中が2行にならない（6連・和音・8va が下に落ちない）。「▾ もっと」はいつも見える
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const errs = []; const r = {};
  for (const W of [1900, 1520, 1320]) {
    const p = await b.newPage({ viewport: { width: W, height: 900 } }); p.on('pageerror', (e) => errs.push(e.message));
    await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
    r[W] = await p.evaluate(() => {
      const d = document.querySelector('#dlgStart'); if (d.open) d.close();
      setView('score'); lsSet('otsumiki-scpal', '1'); ui.sc.compact = true; renderScorePal(); renderScoreEdit();
      const pal = document.querySelector('#scorePal'), row = pal.querySelector('.prow');
      const split = [...row.querySelectorAll('.grp, .seg')].filter((g) => new Set([...g.children].filter((c) => c.offsetParent).map((c) => Math.round(c.getBoundingClientRect().top))).size > 1).length;
      const fold = document.querySelector('#scFold').getBoundingClientRect(), pr = pal.getBoundingClientRect();
      return { h: Math.round(row.getBoundingClientRect().height), split, foldIn: fold.right <= pr.right + 1 && fold.left >= pr.left, fits: row.scrollWidth <= row.clientWidth + 1 };
    });
    await p.close();
  }
  const ok = {
    'たたんだ行は1行の高さ（40px まで）': Object.values(r).every((x) => x.h <= 40),
    'グループの中で2行にならない（6連・和音・8va）': Object.values(r).every((x) => x.split === 0),
    '「▾ もっと」は、いつも右はしに見える': Object.values(r).every((x) => x.foldIn),
    '1520px（ノートPC）なら、横にスクロールしなくても全部見える': r[1520].fits,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
