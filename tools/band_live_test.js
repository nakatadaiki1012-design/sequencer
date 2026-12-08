// 重い曲を「ふつうに再生」して、音の予約がおくれないか・画面が止まらないかをはかる（力の弱い端末をまねて、CPU をおそくする）
//  使い方：node -r ./tools/_serve.js tools/band_live_test.js [score|grid] [CPUを何倍おそく]
const { chromium } = require('playwright');
(async () => {
  const view = process.argv[2] || 'score', slow = +(process.argv[3] || 1);
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  if (process.env.LOWP) await p.addInitScript(() => { Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 2 }); });
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); });
  await p.evaluate(async ([view, BARS]) => {
    const B = 192;
    const mk = (id, inst, f) => ({ type: 'melody', id, name: id, inst, range: 'all', notes: Array.from({ length: BARS }, (_, b) => f(b % 8).map(([s, pch, l]) => ({ s: b * B + s, p: pch, l }))).flat() });
    const ch = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [60, 64, 67], [57, 60, 64], [62, 65, 69], [67, 71, 74], [60, 64, 67]];
    const long = (o, k) => (b) => [[0, ch[b][k % 3] + o, 96], [96, ch[b][(k + 1) % 3] + o, 96]];
    const run = (o) => (b) => Array.from({ length: 16 }, (_, i) => [i * 12, ch[b][i % 3] + o + (i % 4 === 3 ? 12 : 0), 12]);
    const rep = (o, k) => (b) => Array.from({ length: 16 }, (_, i) => [i * 12, ch[b][k] + o, 12]);
    const tracks = [
      mk('picc', 'piccolo', run(24)), mk('fl1', 'flute', run(12)), mk('fl2', 'flute', long(12, 1)), mk('ob', 'oboe', long(12, 2)), mk('bn', 'bassoon', long(-24, 0)),
      mk('cl1', 'clarinet', run(12)), mk('cl2', 'clarinet', long(0, 1)), mk('cl3', 'clarinet', long(0, 0)), mk('bcl', 'clarinet', long(-24, 0)),
      mk('as1', 'sax', long(0, 2)), mk('as2', 'sax', long(0, 1)), mk('ts', 'sax', long(-12, 0)), mk('bs', 'sax', long(-24, 0)),
      mk('tp1', 'trumpet', rep(12, 0)), mk('tp2', 'trumpet', long(0, 2)), mk('tp3', 'trumpet', long(0, 1)),
      mk('hn1', 'horn', long(0, 0)), mk('hn2', 'horn', long(-12, 2)), mk('hn3', 'horn', long(-12, 1)), mk('hn4', 'horn', long(-12, 0)),
      mk('tb1', 'trombone', long(-12, 2)), mk('tb2', 'trombone', long(-12, 1)), mk('tb3', 'trombone', long(-24, 0)), mk('eu', 'brassens', long(-12, 0)), mk('tu', 'tuba', long(-24, 0)), mk('cb', 'contrabass', long(-24, 0)),
      mk('timp', 'timpani', rep(-24, 0)), mk('glk', 'glocken', rep(24, 0)), mk('xyl', 'xylophone', rep(12, 1)), mk('mar', 'marimba', rep(0, 2)), mk('vib', 'vibraphone', run(12)), mk('pf', 'piano', (bb) => [...rep(0, 0)(bb), ...rep(-12, 0)(bb), ...run(12)(bb)]),
      { type: 'drum', name: 'perc', kit: 'drums', grid: { hihat: Object.fromEntries(Array.from({ length: BARS * 16 }, (_, i) => [i * 12, 1])), snare: Object.fromEntries(Array.from({ length: BARS * 2 }, (_, i) => [48 + i * 96, 2])), kick: Object.fromEntries(Array.from({ length: BARS * 2 }, (_, i) => [i * 96, 2])) } },
    ];
    loadSong({ v: 2, title: 'band', bpm: 144, bars: BARS, meter: [4, 4], key: 0, scale: 'major', tracks }, { own: true });
    setView(view);
    // 録音を先に読んでおく（読みこみ待ちをはからないように）
    const c0 = audioCtx();
    await Promise.all(song.tracks.flatMap((t) => (t.type === 'drum' ? [Sound.Samples.loadDrums(c0)] : [Sound.Samples.has(t.inst) ? Sound.Samples.load(t.inst, c0) : null])).map((q) => q && q.catch(() => null)));
  }, [view, 24]);
  await p.waitForTimeout(1500);
  const cdp = await p.context().newCDPSession(p);
  if (slow > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
  await p.evaluate(() => {
    const S = (window._S = { n: 0, late: 0, worst: 0, gaps: [], lastTick: 0, long: 0, cap: [] });
    const se = window.scheduleEvent;
    window.scheduleEvent = function (ctx, graph, e, when, m) { S.n++; const d = ctx.currentTime - when; if (d > 0.002) { S.late++; S.worst = Math.max(S.worst, d); } return se.apply(this, arguments); };
    const tb = window.tickBody;
    window.tickBody = function () { const now = performance.now(); if (S.lastTick) { const g = now - S.lastTick; if (g > 100) S.long++; S.gaps.push(g); } S.lastTick = now; const r = tb.apply(this, arguments); S.tickMs = Math.max(S.tickMs || 0, performance.now() - now); return r; };
    try { new PerformanceObserver((l) => { for (const en of l.getEntries()) { S.lt = (S.lt || 0) + 1; S.ltMax = Math.max(S.ltMax || 0, en.duration); } }).observe({ entryTypes: ['longtask'] }); } catch (e) { /* なし */ }
    Sound.Samples.steals = 0; Sound.Samples.cuts = 0; Sound.Samples.peak = 0;
    const ac = audioCtx();
    if (ac.renderCapacity) { ac.renderCapacity.addEventListener('update', (e) => S.cap.push([+e.averageLoad.toFixed(2), +e.peakLoad.toFixed(2), +e.underrunRatio.toFixed(3)])); ac.renderCapacity.start({ updateInterval: 1 }); }
    play();
  });
  await p.waitForTimeout(14000);
  const r = await p.evaluate(() => { const S = window._S; stop(); const g = S.gaps.slice().sort((a, b) => a - b); return { 画面: ui.view, LOW_POWER, 予約した音: S.n, おくれて予約: S.late, いちばんのおくれms: Math.round(S.worst * 1000), 予約の間が100msこえ: S.long, 間の最大ms: Math.round(g[g.length - 1] || 0), 予約1回の最大ms: Math.round(S.tickMs || 0), 長い処理: S.lt || 0, 長い処理の最大ms: Math.round(S.ltMax || 0), 同時の音の最大: Sound.Samples.peak, 消された音: Sound.Samples.steals, のばしている音を切った: Sound.Samples.cuts, 音の計算の負荷: S.cap.length ? { 平均: Math.max(...S.cap.map((c) => c[0])), 山: Math.max(...S.cap.map((c) => c[1])), とぎれ: Math.max(...S.cap.map((c) => c[2])) } : 'はかれない' }; });
  console.log('CPU', slow + '倍おそく', JSON.stringify(r), 'エラー', errs.length, errs.slice(0, 2));
  await b.close();
})();
