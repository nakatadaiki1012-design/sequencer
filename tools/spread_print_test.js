// 見開き印刷（A4 2ページ → A3 よこ1枚）と、全パート譜をまとめて1つに（パートの番号の順・どのパートも新しい紙から）
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = await p.evaluate(() => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const busy = (bars, base) => { const n = []; for (let bb = 0; bb < bars; bb++) for (let k = 0; k < 16; k++) n.push({ s: bb * 192 + k * 12, p: base + ((k * 5 + bb) % 12), l: 12 }); return n; };
    const easy = (bars, base) => Array.from({ length: bars }, (_, bb) => ({ s: bb * 192, p: base, l: 192 }));
    loadSong({ v: 2, title: 't', bpm: 100, bars: 80, key: 0, tracks: [
      { id: 'tA', type: 'melody', name: 'Trumpet', inst: 'trumpet', partNo: '02', notes: busy(80, 64) },
      { id: 'tB', type: 'melody', name: 'Flute', inst: 'flute', partNo: '01', notes: easy(80, 72) },
      { id: 'tC', type: 'melody', name: 'Tuba', inst: 'tuba', notes: easy(80, 40) }] });
    let html = '';
    const fake = { document: { write: (s) => { html += s; }, open: () => { html = ''; }, close: () => {}, body: {} } };
    const keepOpen = window.open; window.open = () => fake;
    const run = (fn) => { html = ''; fn(); const box = document.createElement('div'); box.innerHTML = html.replace(/<script[\s\S]*?<\/script>/g, ''); return box; };
    try {
      // 見開きなし：パート譜をまとめて
      const one = run(() => printAllParts());
      const names1 = [...one.querySelectorAll('.pg')].map((pg) => (pg.textContent.match(/Trumpet|Flute|Tuba/) || [''])[0]);
      const page1 = /@page\{size:A4;/.test(html);
      // 見開き
      song.score = { ...(song.score || {}), spread: true };
      const two = run(() => printAllParts());
      const sizeOk = /@page\{size:420mm 297mm;margin:0\}/.test(html);
      const sheets = [...two.querySelectorAll('.sh')].map((sh) => [...sh.querySelectorAll('.hf')].map((hf) => (hf.textContent.match(/Trumpet|Flute|Tuba/) || ['(白)'])[0]));
      // フルスコアも見開きで
      const full = run(() => printScore());
      const fullSheets = full.querySelectorAll('.sh').length;
      const kept = sanitizeSong(JSON.parse(JSON.stringify(song))).score.spread;
      return { names1, page1, sizeOk, sheets, fullSheets, kept };
    } finally { window.open = keepOpen; }
  });
  // パートごとのページ数
  const runs = []; for (const n of r.names1) { if (runs.length && runs[runs.length - 1][0] === n) runs[runs.length - 1][1]++; else runs.push([n, 1]); }
  const ok = {
    'ならぶ順：パートの番号の順（01 Flute → 02 Trumpet）、番号のない Tuba はそのあと': runs.map((x) => x[0]).join(',') === 'Flute,Trumpet,Tuba',
    '見開きなし：A4 の1ページずつ（今までどおり）': r.page1,
    'Trumpet は2ページ以上（見開きの確かめ用）': runs.some((x) => x[0] === 'Trumpet' && x[1] >= 2),
    '見開き：用紙は A3 よこ（420×297mm）': r.sizeOk,
    '見開き：1枚に2ページずつ': r.sheets.every((sh) => sh.length === 2),
    '見開き：どのパートも新しい紙の左からはじまる': r.sheets.every((sh) => sh[1] === '(白)' || sh[1] === sh[0] || sh[0] === sh[1]) && ['Flute', 'Trumpet', 'Tuba'].every((n) => r.sheets.some((sh) => sh[0] === n)),
    '見開き：ページを落とさない': r.sheets.flat().filter((x) => x !== '(白)').length === r.names1.length,
    'フルスコアも見開きにできる': r.fullSheets >= 1,
    '保存しても見開きのまま': r.kept === true,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify({ ...r, runs })); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
