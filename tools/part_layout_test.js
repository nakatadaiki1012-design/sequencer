// パート譜の分量・段組み：五線 6.5mm・音の間をつめる・段どうしの でっぱり を見てつめる・ページの下までそろえる・パートごとの改行／改ページ
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = await p.evaluate(() => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    // 120小節：16分音符の多い所・高い音・練習番号・長い休み（フルートのパート譜のような曲）
    const notes = [];
    for (let bar = 0; bar < 120; bar++) {
      const s0 = bar * 192;
      if (bar % 20 >= 16) continue; // 長い休み
      if (bar % 4 === 1) for (let k = 0; k < 16; k++) notes.push({ s: s0 + k * 12, p: 79 + ((k * 5) % 14), l: 12 });
      else if (bar % 4 === 3) for (let k = 0; k < 4; k++) notes.push({ s: s0 + k * 48, p: 72 + k * 4, l: 48, dyn: k === 0 ? 'mf' : undefined });
      else for (let k = 0; k < 8; k++) notes.push({ s: s0 + k * 24, p: 74 + ((k * 3) % 9), l: 24 });
    }
    const reh = {}; for (let b = 8, c = 0; b < 120; b += 12, c++) reh[b] = 'ABCDEFGHIJ'[c];
    loadSong({ v: 2, title: 't', bpm: 100, bars: 120, key: 0, rehearsal: reh, tracks: [{ type: 'melody', name: 'Flute', inst: 'flute', notes }, { type: 'melody', name: 'Tuba', inst: 'tuba', notes: [{ s: 0, p: 40, l: 192 }] }] });
    const id = song.tracks[0].id;
    const run = (tid = id) => { scoreSel = new Set([tid]); let html = ''; const o0 = window.open; window.open = () => ({ document: { write: (s) => { html += s; }, close() {}, open() {}, body: {} } }); printParts(); window.open = o0; return html; };
    const html = run();
    const L = Notation.lastLayout; const sky = measureSky(L); const R = pageRatio(PAPERS.a4); const PH = L.width * R;
    const counts = Notation.pageCounts(L, R, { sky });
    const plain = Notation.pageCounts(L, R);
    const plan = Notation.planPages(L.systems.map((x) => x.y1 - x.y0), L.systems[0].y0, PH, true, Notation.skySteps(L, sky), null, Notation.skyHT(L, sky));
    const fill1 = (plan[0].h + plan[0].gap * (plan[0].z - plan[0].a - 1)) / plan[0].room;
    const mm = staffMmOf({ scale: L.scale, width: L.width * L.scale }, PAPERS.a4);
    const barsPer = L.systems.map((S) => S.bars.length);
    // パートごとの改行・改ページ
    song.score.partBreaks = { [id]: [30] }; song.score.partPageBreaks = { [id]: [60] };
    run(); const L2 = Notation.lastLayout; const sky2 = measureSky(L2);
    const plan2 = Notation.planPages(L2.systems.map((x) => x.y1 - x.y0), L2.systems[0].y0, L2.width * R, true, Notation.skySteps(L2, sky2), new Set(L2.systems.map((S, q) => (S.b0 === 60 ? q : -1)).filter((q) => q > 0)), Notation.skyHT(L2, sky2));
    const sysStarts = L2.systems.map((S) => S.b0);
    const pageStart = plan2.map((pg) => L2.systems[pg.a].b0);
    // 総譜には使わない
    const fullBreaks = scoreOpts([id], true).breaks;
    // 曲ファイルに書いて、読みもどしても残る／へんな値は消える
    const back = sanitizeSong(JSON.parse(JSON.stringify({ ...song, score: { ...song.score, partSize: 6, partSpacing: 9, partBreaks: { ...song.score.partBreaks, x: ['a'] } } })));
    // 小節を入れると、パートの改行もずれる
    shiftAll(0, 2);
    const shifted = song.score.partBreaks[id];
    // 古いファイル（設定なし）
    const old = sanitizeSong({ v: 2, title: 'o', bpm: 100, bars: 4, tracks: [{ type: 'melody', name: 'a', inst: 'flute', notes: [{ s: 0, p: 72, l: 48 }] }] });
    loadSong(old); const oldHtml = run(song.tracks[0].id);
    return { counts, plain, fill1: +fill1.toFixed(2), mm: +mm.toFixed(2), barsPer: barsPer.join(','), sysStarts: sysStarts.join(','), pageStart, fullBreaks, back: { ps: back.score.partSize, sp: back.score.partSpacing, br: back.score.partBreaks }, shifted, oldPages: (oldHtml.match(/<svg/g) || []).length, oldLen: oldHtml.length, pgs: (html.match(/class="pg"/g) || []).length };
  });
  const ok = {
    '五線は 6.5mm（自動）': Math.abs(r.mm - 6.5) < 0.05,
    '段どうしをつめると、ページがへる': r.counts.length < r.plain.length,
    '1ページ目は、ページの下までそろう（9割以上）': r.fill1 >= 0.9,
    '1段に、ふつうは4小節以上（16分音符の小節があっても）': r.barsPer.split(',').map(Number).filter((n) => n >= 4).length >= r.barsPer.split(',').length * 0.7,
    'パートの改行：31小節目から段が始まる': r.sysStarts.split(',').includes('30'),
    'パートの改ページ：61小節目から新しいページ': r.pageStart.includes(60),
    '総譜の改行には使わない': r.fullBreaks.length === 0,
    '書いて読みもどしても残る・へんな値は消える': r.back.ps === 6 && r.back.sp === undefined && r.back.br && !r.back.br.x,
    '小節を入れると、パートの改行もずれる': JSON.stringify(r.shifted) === '[32]',
    '古いファイルでもパート譜が出る': r.oldPages >= 1,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
