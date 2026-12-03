// ページで見る：印刷と同じ段組み・ページわけで、そのまま編集できるか
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const song = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const out = process.argv[3] || 'tools';
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1366, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.evaluate(() => localStorage.removeItem('otsumiki-layout')); await p.reload(); await p.waitForTimeout(900);
  await p.evaluate((sg) => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); loadSong(sg, { own: true }); selectTrack(0); setView('score'); ui.sc.input = false; ui.sc.cursor = 0; renderScoreEditNow(); }, song);
  await p.waitForTimeout(400);
  await p.click('#scPageB'); await p.waitForTimeout(600);
  const res = await p.evaluate(() => {
    const L = document.querySelector('#scoreEditView')._layout;
    const ed = L.systems.map((s) => s.bars.map((x) => x.b).join('-')).map((x) => x.split('-')[0] + '…' + x.split('-').pop());
    const { o, a } = scorePlan(scoreEditIds());
    const r = ScoreFit.run(o, a);
    const PL = Notation.lastLayout;
    const pr = PL.systems.map((s) => s.bars.map((x) => x.b).join('-')).map((x) => x.split('-')[0] + '…' + x.split('-').pop());
    const prPages = Notation.paginate(r.svg, PL, ScoreFit.ratio(a.papers[r.paperIdx], a.margin)).length;
    return { ed: ed.join(' '), pr: pr.join(' '), edPages: (L.pages || []).map((g) => g.z - g.a).join(','), prPages, prCounts: Notation.pageCounts(PL, ScoreFit.ratio(a.papers[r.paperIdx], a.margin)).join(',') };
  });
  console.log('編集（ページ）段:', res.ed); console.log('印刷　　　　　段:', res.pr); console.log('ページごとの段:', res.edPages, '印刷のページ数:', res.prPages);
  console.log('段組みが同じ:', res.ed === res.pr ? 'OK' : 'NG');
  await p.screenshot({ path: out + '/page_view_1.png' });
  // 2ページ目の音符をおして、えらべるか
  const sel = await p.evaluate(async () => {
    const box = document.querySelector('#scoreEditView'); const L = box._layout;
    const pg2 = L.pages[1]; if (!pg2) return 'no page2';
    const s0 = L.systems[pg2.a];
    const el = [...box.querySelectorAll('.nh[data-pi="0"]')].find((e) => { const r = e.getBoundingClientRect(); const sv = box.querySelector('svg').getBoundingClientRect(); const y = (r.top + r.height / 2 - sv.top) * L.height / sv.height; return y > s0.y0 && y < s0.y1; });
    if (!el) return 'no note';
    el.scrollIntoView({ block: 'center' });
    await new Promise((r) => setTimeout(r, 100));
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, s: el.dataset.s, p: el.dataset.p };
  });
  if (sel.x) {
    await p.mouse.click(sel.x, sel.y); await p.waitForTimeout(300);
    const got = await p.evaluate(() => [...ui.sc.sel].join(' '));
    console.log('2ページ目の音符をおす:', got.includes(sel.s + ':' + sel.p) ? 'OK' : 'NG', got, sel.s + ':' + sel.p);
    await p.screenshot({ path: out + '/page_view_2.png' });
  } else console.log('2ページ目の音符:', sel);
  // もどす
  await p.click('#scPageB'); await p.waitForTimeout(300);
  console.log('もとにもどる:', await p.evaluate(() => !document.querySelector('#scoreEditView').classList.contains('pagemode') && !document.querySelector('#scoreEditView')._layout.pages ? 'OK' : 'NG'));
  console.log('エラー:', errs.length ? errs : 'なし');
  await b.close();
})();
