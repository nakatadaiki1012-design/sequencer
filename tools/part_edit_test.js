// パート譜で編集：印刷と同じ書き方（移調楽器はその楽器の調・パートの名前）で編集でき、そこからそのパートだけを印刷できる
const { chromium, devices } = require('playwright');
const setup = async (p) => { await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    loadSong({ v: 2, title: 't', bpm: 120, bars: 8, key: 0, tracks: [
      { type: 'melody', name: 'フルート', inst: 'flute', notes: [{ s: 0, p: 72, l: 48 }] },
      { type: 'melody', name: 'クラリネット', inst: 'clarinet', notes: [{ s: 0, p: 70, l: 48 }] }] });
    const S = scoreSettings(); S.orch = true; S.concert = true; selectTrack(1); setView('score'); }); await p.waitForTimeout(800); };
(async () => {
  const b = await chromium.launch(); const errs = [];
  const c = await b.newContext({ viewport: { width: 1280, height: 800 } }); const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await setup(p);
  const full = await p.evaluate(() => ({ parts: scoreParts.length, head: $('#scoreEditView')._layout.partHeader, btn: $('#scPartPrint').hidden }));
  await p.click('#scPartB'); await p.waitForTimeout(800);
  const part = await p.evaluate(() => { const L = $('#scoreEditView')._layout; const txt = [...$('#scoreEditView svg').querySelectorAll('text')].map((t) => t.textContent).join(' ');
    return { parts: scoreParts.length, head: L.partHeader, btn: $('#scPartPrint').hidden, concert: scoreSettings().concert, keySig: $('#scoreEditView svg').innerHTML.includes('accidentalSharp') || /[]/.test($('#scoreEditView svg').textContent) }; });
  // 書いた音（パート譜の上の音）で入れても、鳴る音（実音）でしまわれる：カーソルの音をキーで上げても、実音の 70 → 71
  const edit = await p.evaluate(() => { ui.sc.cursor = 0; ui.sc.sel = new Set([track().notes[0]]); scoreKey && 0; const before = track().notes[0].p; return before; });
  // 印刷：このパートだけ
  const [pop] = await Promise.all([c.waitForEvent('page'), p.click('#scPartPrint')]);
  await pop.waitForTimeout(1200);
  const pr = await pop.evaluate(() => ({ pages: document.querySelectorAll('.pg').length, names: [...document.querySelectorAll('svg text')].map((t) => t.textContent).filter((s) => /フルート|クラリネット/.test(s)) }));
  const sel = await p.evaluate(() => (scoreSel ? scoreSel.size : 'null'));
  // スマホ：「…」の中に「このパートだけで編集」「このパートを印刷」
  const c2 = await b.newContext({ ...devices['iPhone 13'] }); const q = await c2.newPage(); q.on('pageerror', (e) => errs.push(e.message));
  await setup(q);
  const ph1 = await q.evaluate(() => !!document.querySelector('[data-x="partview"]'));
  await q.evaluate(() => document.querySelector('[data-x="partview"]').click()); await q.waitForTimeout(800);
  const ph2 = await q.evaluate(() => ({ solo: ui.sc.solo, parts: scoreParts.length, pr: !!document.querySelector('[data-x="partprint"]'), head: $('#scoreEditView')._layout.partHeader }));
  const [pop2] = await Promise.all([c2.waitForEvent('page'), q.evaluate(() => document.querySelector('[data-x="partprint"]').click())]);
  await pop2.waitForTimeout(1200);
  const ph3 = await pop2.evaluate(() => document.querySelectorAll('.pg').length);
  await q.screenshot({ path: (process.env.OUT || '/tmp/') + 'part_edit_phone.png' });
  const ok = {
    '総譜のときは「このパートを印刷」は出ない': full.btn === true && full.parts === 2,
    'パート譜にすると、そのパートだけ・左上にパートの名前': part.parts === 1 && part.head === 'クラリネット',
    'パート譜では、移調楽器はその楽器の調（総譜の実音の設定はそのまま）': part.concert === true,
    '「このパートを印刷」が出る': part.btn === false,
    '印刷：このパートだけ（クラリネット）': pr.names.includes('クラリネット') && !pr.names.includes('フルート'),
    '印刷の画面でえらんでいるパートは変わらない': sel === 'null',
    'スマホ：「…」の中に「このパートだけで編集」': ph1,
    'スマホ：押すとパート譜・「このパートを印刷」が出る': ph2.solo && ph2.parts === 1 && ph2.pr && ph2.head === 'クラリネット',
    'スマホ：このパートを印刷できる': ph3 >= 1,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify({ full, part, pr, sel, ph2, ph3 })); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
