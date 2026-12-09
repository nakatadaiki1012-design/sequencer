// パート譜の印刷：1ページに出版譜なみの段（五線 6.5mm で 12段以上）。練習番号・速さのことば・ことばは、すぐ下の音の近くに。重ならない
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = await p.evaluate(() => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    // 240小節：ふつうの高さの4分音符。ところどころ高い音（加線）と、練習番号・速さ・ことば
    const notes = [];
    for (let bb = 0; bb < 240; bb++) for (let k = 0; k < 4; k++) notes.push({ s: bb * 192 + k * 48, p: (bb % 12 === 5 && k === 2) ? 91 : 67 + ((bb + k) % 5), l: 48 });
    const reh = {}; for (let bb = 8; bb < 240; bb += 16) reh[bb] = String.fromCharCode(65 + (bb - 8) / 16);
    loadSong({ v: 2, title: 'テスト', bpm: 100, bars: 240, key: 0, rehearsal: reh, tempos: { 24: 90, 56: 120 }, tempoWords: { 40: 'Tranquillo' },
      score: { partNamePlain: true, pageHeadPart: true, pageNumPos: 'bottom', copyright: '© test' },
      tracks: [{ id: 'f', type: 'melody', name: 'Flute', inst: 'flute', notes, texts: [{ t: 8 * 192 + 96, x: 'Solo' }, { t: 60 * 192, x: 'espr.' }], dyn: [{ t: 0, v: 'mf' }, { t: 8 * 192, v: 'f' }] }] });
    let h = '';
    const fake = { document: { write: (s) => { h += s; }, open: () => { h = ''; }, close: () => {}, body: {} } };
    const keep = window.open; window.open = () => fake;
    scoreSel = new Set(['f']);
    try { printParts(); } finally { window.open = keep; }
    const sizeMm = partFitInfo.f.size;
    const margin = (/@page\{size:A4;margin:([\d.]+)mm [\d.]+mm ([\d.]+)mm\}/.exec(h) || []).slice(1).map(Number);
    const box = document.createElement('div'); box.style.cssText = 'position:absolute;left:0;top:0;width:800px';
    box.innerHTML = h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/^[\s\S]*?<\/style>/, '');
    document.body.appendChild(box);
    const pgs = [...box.querySelectorAll('.pg svg')];
    // ページごとの段の数（五線のいちばん上の線＝はばの広い横線の数 / 5）
    const perPage = pgs.map((sv) => [...sv.querySelectorAll('line')].filter((l) => Math.abs(+l.getAttribute('y1') - +l.getAttribute('y2')) < 0.1 && +l.getAttribute('x2') - +l.getAttribute('x1') > 500).length / 5);
    // 練習番号の四角と、その下の五線の上の線との あき（五線の高さを 1 として）
    const R = (e) => e.getBoundingClientRect();
    const gaps = [];
    const over = [];
    for (const sv of pgs) {
      const lines = [...sv.querySelectorAll('line')].filter((l) => Math.abs(+l.getAttribute('y1') - +l.getAttribute('y2')) < 0.1 && +l.getAttribute('x2') - +l.getAttribute('x1') > 500).map(R);
      const staffH = lines.length >= 5 ? lines[4].top - lines[0].top : 30;
      for (const rb of sv.querySelectorAll('.rehbox')) {
        const rr = R(rb); const below = lines.filter((l) => l.top > rr.bottom).sort((a, c) => a.top - c.top)[0];
        if (below) gaps.push((below.top - rr.bottom) / staffH);
      }
      // ことば・四角・速さ・強弱が、たがいに重ならない
      const els = [...sv.querySelectorAll('.rehbox, .twords, text.tempo, .stxt, .dynm')].map((e) => ({ c: e.getAttribute('class'), r: R(e) }));
      for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { const A = els[i].r, B = els[j].r; if (A.left < B.right - 1 && B.left < A.right - 1 && A.top < B.bottom - 1 && B.top < A.bottom - 1 && !(/rehbox/.test(els[i].c) && /reh/.test(els[j].c))) over.push(els[i].c + '/' + els[j].c); }
    }
    box.remove();
    // フルスコアには、まとまり（trow）を書かない（見た目を変えない）
    const full = Notation.render({ ...scoreOpts(['f'], true), width: 1200 });
    return { sizeMm, margin, perPage, gaps: gaps.map((x) => Math.round(x * 100) / 100), over, fullTrow: /class="trow"/.test(full) };
  });
  const ok = {
    '五線は自動の 6.5mm': r.sizeMm === 6.5,
    '1ページ目（見出しつき）に 12段以上': r.perPage[0] >= 12,
    '2ページ目からも 12段以上（さいごのページはのぞく）': r.perPage.slice(1, -1).every((n) => n >= 12) && r.perPage.length >= 2,
    '出版譜のような見出し：よはくは 上 10mm・下 12mm': r.margin[0] === 10 && r.margin[1] === 12,
    '練習番号の四角は、五線の近く（五線の高さの 1.2倍まで）': r.gaps.length > 0 && Math.max(...r.gaps) <= 1.2,
    'ことば・四角・速さ・強弱が重ならない': r.over.length === 0,
    'フルスコアは今までどおり（まとまりを書かない）': !r.fullTrow,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
