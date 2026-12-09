// まとめた打楽器の段：楽器が変わる所に楽器名・休符は1組だけ・ことばは重ならない
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = await p.evaluate(() => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    // 1〜2小節：ティンパニ／3小節：マラカス（2拍目から）とティンパニ（1拍目だけ）が同じ小節／4〜5小節：マラカス／6小節：ティンパニ（「Timp. play」の文字あり）
    const timp = [{ s: 0, p: 43, l: 96 }, { s: 96, p: 45, l: 96 }, { s: 192, p: 43, l: 192 }, { s: 384, p: 43, l: 48 }, { s: 960, p: 45, l: 192 }];
    const mar = {}; for (let k = 0; k < 3; k++) mar[432 + k * 48] = 1; for (let t = 576; t < 960; t += 48) mar[t] = 1;
    loadSong({ v: 2, title: 't', bpm: 100, bars: 8, key: 0, score: { merge: [['t1', 'd1']] }, tracks: [
      { id: 't1', type: 'melody', name: '1st Perc.', inst: 'timpani', notes: timp, texts: [{ t: 960, x: 'Timp. play' }, { t: 1008, x: 'soft mallets' }] },
      { id: 'd1', type: 'drum', name: '1st Perc.', kit: 'perc2', grid: { maracas: mar } },
      { type: 'melody', name: 'Fl', inst: 'flute', notes: [{ s: 0, p: 72, l: 48 }] }] });
    const o = scoreOpts(mergeMates('t1'), true);
    const mp = o.parts.find((q) => q.merged);
    const lab = (mp.texts || []).map((x) => (barOf(x.t) + 1) + ':' + x.x);
    const svg = Notation.render({ ...o, width: 1400 });
    const box = document.createElement('div'); box.innerHTML = svg;
    const restsIn = (bar) => { const L = Notation.lastLayout; const B = L.systems.flatMap((S) => S.bars).find((q) => q.b === bar || q.bar === bar); return B ? [...box.querySelectorAll('.rest')].filter((e) => { const s = +e.getAttribute('data-s'); return s >= barStart(bar) && s < barStart(bar + 1); }).length : [...box.querySelectorAll('.rest')].filter((e) => { const s = +e.getAttribute('data-s'); return s >= barStart(bar) && s < barStart(bar + 1); }).length; };
    const restV2 = [...box.querySelectorAll('.rest[data-v="2"]')].length;
    const r3 = restsIn(2);
    // ことば：同じ小節の2つが重ならない
    document.body.appendChild(box);
    const tx = [...box.querySelectorAll('.stxt')].map((e) => e.getBoundingClientRect());
    const over = tx.some((a, i) => tx.some((c, j) => j > i && a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom));
    box.remove();
    return { lab, restV2, r3, over };
  });
  const ok = {
    '曲のはじめに「Timp.」': r.lab.includes('1:Timp.'),
    'マラカスになる所に「Maracas」': r.lab.includes('3:Maracas') || r.lab.includes('4:Maracas'),
    'ティンパニにもどる所：もう「Timp. play」があれば、二重に書かない': !r.lab.includes('6:Timp.') && r.lab.includes('6:Timp. play'),
    '下の声部の休符は書かない（休符は1組だけ）': r.restV2 === 0,
    '3小節目：ティンパニとマラカスが交代する所に、休符を書かない': r.r3 <= 1,
    'ことばどうしが重ならない': !r.over,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
