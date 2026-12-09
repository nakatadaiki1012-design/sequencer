// パート譜の印刷：ことばどうし・ことばと四角・強弱が重ならない。長いことばは2行に（「!」のあとで切る）。フルスコアは今までどおり
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = await p.evaluate(() => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const notes = [];
    for (let bb = 0; bb < 40; bb++) for (let k = 0; k < 4; k++) notes.push({ s: bb * 192 + k * 48, p: 67 + ((bb + k) % 5), l: 48 });
    // 小節 10：同じ所に「Solo」と、とても長いことば。そのすぐ右（小節 12）に練習番号 B・Tranquillo と「Solo」
    // 小節 10：強弱 mf の1拍あとに「dolce」（五線の下）
    const T = 10 * 192 + 24;
    loadSong({ v: 2, title: 'テスト', bpm: 100, bars: 40, key: 0, rehearsal: { 12: 'B' }, tempoWords: { 12: 'Tranquillo' },
      score: { partNamePlain: true },
      tracks: [{ id: 'c', type: 'melody', name: 'Clarinet', inst: 'clarinet', notes,
        texts: [{ t: T, x: 'Solo' }, { t: T, x: 'Mouthpiece and Barrel play! A pitch is changed with a finger' }, { t: T, x: 'dolce', below: true }, { t: 12 * 192, x: 'Solo' }],
        dyn: [{ t: T - 24, v: 'mf' }] }] });
    let h = '';
    const fake = { document: { write: (s) => { h += s; }, open: () => { h = ''; }, close: () => {}, body: {} } };
    const keep = window.open; window.open = () => fake;
    scoreSel = new Set(['c']);
    try { printParts(); } finally { window.open = keep; }
    const box = document.createElement('div'); box.style.cssText = 'position:absolute;left:0;top:0;width:800px';
    box.innerHTML = h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/^[\s\S]*?<\/style>/, '');
    document.body.appendChild(box);
    const R = (e) => e.getBoundingClientRect();
    const over = []; let lines = [], rehGap = 1e9, dolceGap = 1e9;
    for (const sv of box.querySelectorAll('.pg svg')) {
      const long = [...sv.querySelectorAll('.stxt')].find((e) => /Mouthpiece/.test(e.textContent));
      if (long) lines = [...long.querySelectorAll('tspan')].map((t) => t.textContent);
      // ことば・四角・速さ・強弱が、たがいに重ならない（ふれるのもだめ：1px あける）
      const els = [...sv.querySelectorAll('.rehbox, .twords, text.tempo, .stxt, .dynm')].map((e) => ({ c: e.getAttribute('class') + ':' + e.textContent.slice(0, 10), r: R(e) }));
      for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { const A = els[i].r, B = els[j].r; if (A.left < B.right + 1 && B.left < A.right + 1 && A.top < B.bottom + 1 && B.top < A.bottom + 1) over.push(els[i].c + ' / ' + els[j].c); }
      // 練習番号の四角と、右の Tranquillo のあき
      const rb = sv.querySelector('.rehbox'), tw = sv.querySelector('.twords');
      if (rb && tw) rehGap = R(tw).left - R(rb).right;
      // mf と dolce のあき
      const dl = [...sv.querySelectorAll('.stxtb')].find((e) => e.textContent === 'dolce'), mf = sv.querySelector('.dynm');
      if (dl && mf) dolceGap = R(dl).left - R(mf).right;
    }
    box.remove();
    // フルスコア：ことばは1行のまま（見た目を変えない）
    const full = Notation.render({ ...scoreOpts(['c'], true), width: 1200 });
    return { lines, over, rehGap: Math.round(rehGap), dolceGap: Math.round(dolceGap), fullTspan: /<tspan/.test(full), fullK: /data-k=/.test(full) };
  });
  const ok = {
    '長いことばは2行に（「play!」のあとで切る）': r.lines.length === 2 && /play!$/.test(r.lines[0]),
    'ことば・四角・速さ・強弱が重ならない': r.over.length === 0,
    '練習番号の四角と右のことばのあいだを、少しあける（6px 以上）': r.rehGap >= 6,
    '強弱 mf と dolce が ふれない（3px 以上）': r.dolceGap >= 3,
    'フルスコアは今までどおり（ことばは1行）': !r.fullTspan && !r.fullK,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
