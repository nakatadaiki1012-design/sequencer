// 音域の色分け：そのとき持っている楽器の音域で（持ちかえ）。吹奏楽の音域。印刷には出さない
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 800 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate(async () => {
    const T = 192;
    // ピッコロのパート：1〜2小節はピッコロ（D6）、3〜4小節はフルートに持ちかえて C4・G4（ピッコロでは出せない音）
    song = sanitizeSong({ v: 2, title: 't', bpm: 100, meter: [4, 4], bars: 6, key: 0, scale: 'major', score: { orch: true }, tracks: [
      { id: 'pc', type: 'melody', name: 'Piccolo', inst: 'piccolo', notes: [{ s: 0, p: 86, l: T }, { s: T, p: 98, l: T }, { s: 2 * T, p: 60, l: T }, { s: 3 * T, p: 67, l: T }, { s: 4 * T, p: 62, l: T }], instChg: [{ t: 2 * T, inst: 'flute' }, { t: 4 * T, inst: 'piccolo' }] },
      { id: 'fl', type: 'melody', name: 'Flute', inst: 'flute', notes: [{ s: 0, p: 60, l: T }, { s: T, p: 95, l: T }, { s: 2 * T, p: 96, l: T }, { s: 3 * T, p: 98, l: T }, { s: 4 * T, p: 100, l: T }] },
    ] });
    cur = 0; version++;
    const cols = (svg, pi) => { const out = []; const re = /<(?:path|use|g)[^>]*class="nh" data-pi="(\d+)" data-s="(\d+)"[^>]*>/g; let m; while ((m = re.exec(svg))) if (+m[1] === pi) { const f = /fill="([^"]+)"/.exec(m[0]); out.push([+m[2] / T + 1, f ? f[1] : '']); } return out; };
    const o = scoreOpts(['pc', 'fl'], true);
    o.edit = { part: 0, sel: new Set() };
    const svg = Notation.render(o);
    const o2 = scoreOpts(['pc', 'fl'], true);
    const pr = Notation.render(o2);
    return { pc: cols(svg, 0), fl: cols(svg, 1), printRed: (pr.match(/#e03131|#d9480f/g) || []).length };
  });
  const red = (a, bar) => a.some(([b, f]) => b === bar && f === '#e03131');
  const orange = (a, bar) => a.some(([b, f]) => b === bar && f === '#d9480f');
  const plain = (a, bar) => a.some(([b, f]) => b === bar && f === '#111');
  const ok = {
    'ピッコロの段：フルートに持ちかえた所の C4・G4 は赤くならない': plain(r.pc, 3) && plain(r.pc, 4),
    'ピッコロにもどった所の D4（ピッコロでは出せない）は赤': red(r.pc, 5),
    'フルート：C4〜C7 はふつう、C♯7〜D7 はオレンジ、それより上は赤': plain(r.fl, 1) && plain(r.fl, 2) && plain(r.fl, 3) && orange(r.fl, 4) && red(r.fl, 5),
    '印刷の楽譜には、赤・オレンジを出さない': r.printRed === 0,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
