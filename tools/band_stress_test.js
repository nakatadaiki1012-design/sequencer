// 吹奏楽くらいの重い曲（30パート・速い連打入り）を鳴らして、重さと「ぷつぷつ」をはかる
//  ・同時に鳴る音の数、上限をこえて消された音の数
//  ・書き出しにかかる時間（音を作る計算の重さの目安）
//  ・波形のとび（ぷつっという音）の数
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.text().startsWith('RENDER') || m.text().startsWith('DBG')) console.log(m.text()); });
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); });
  const r = await p.evaluate(async ([only, pre, songJson, range]) => {
    if (pre) eval(pre);
    const SR = 44100, BARS = 8, B = 192;
    const mk = (id, inst, f) => ({ type: 'melody', id, name: id, inst, range: 'all', notes: Array.from({ length: BARS }, (_, b) => f(b).map(([s, pch, l]) => ({ s: b * B + s, p: pch, l }))).flat() });
    const ch = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [60, 64, 67], [57, 60, 64], [62, 65, 69], [67, 71, 74], [60, 64, 67]];
    const long = (o, k) => (b) => [[0, ch[b][k % 3] + o, 96], [96, ch[b][(k + 1) % 3] + o, 96]];
    const run = (o) => (b) => Array.from({ length: 16 }, (_, i) => [i * 12, ch[b][i % 3] + o + (i % 4 === 3 ? 12 : 0), 12]);
    const rep = (o, k) => (b) => Array.from({ length: 16 }, (_, i) => [i * 12, ch[b][k] + o, 12]); // 同じ音の連打
    const tracks = [
      mk('picc', 'piccolo', run(24)), mk('fl1', 'flute', run(12)), mk('fl2', 'flute', long(12, 1)), mk('ob', 'oboe', long(12, 2)), mk('bn', 'bassoon', long(-24, 0)),
      mk('cl1', 'clarinet', run(12)), mk('cl2', 'clarinet', long(0, 1)), mk('cl3', 'clarinet', long(0, 0)), mk('bcl', 'clarinet', long(-24, 0)),
      mk('as1', 'sax', long(0, 2)), mk('as2', 'sax', long(0, 1)), mk('ts', 'sax', long(-12, 0)), mk('bs', 'sax', long(-24, 0)),
      mk('tp1', 'trumpet', rep(12, 0)), mk('tp2', 'trumpet', long(0, 2)), mk('tp3', 'trumpet', long(0, 1)),
      mk('hn1', 'horn', long(0, 0)), mk('hn2', 'horn', long(-12, 2)), mk('hn3', 'horn', long(-12, 1)), mk('hn4', 'horn', long(-12, 0)),
      mk('tb1', 'trombone', long(-12, 2)), mk('tb2', 'trombone', long(-12, 1)), mk('tb3', 'trombone', long(-24, 0)), mk('eu', 'brassens', long(-12, 0)), mk('tu', 'tuba', long(-24, 0)), mk('cb', 'contrabass', long(-24, 0)),
      mk('timp', 'timpani', rep(-24, 0)), mk('glk', 'glocken', rep(24, 0)), mk('xyl', 'xylophone', rep(12, 1)), mk('mar', 'marimba', rep(0, 2)), mk('vib', 'vibraphone', run(12)), mk('pf', 'piano', (bb) => [...rep(0, 0)(bb), ...rep(-12, 0)(bb), ...run(12)(bb)]),
      { type: 'drum', name: 'perc', kit: 'drums', grid: { hihat: Object.fromEntries(Array.from({ length: BARS * 16 }, (_, i) => [i * 12, 1])), snare: Object.fromEntries(Array.from({ length: BARS * 2 }, (_, i) => [48 + i * 96, 2])), kick: Object.fromEntries(Array.from({ length: BARS * 2 }, (_, i) => [i * 96, 2])), crash: Object.fromEntries(Array.from({ length: BARS }, (_, i) => [i * B, 2])) } },
    ].filter((t) => !only || songJson || only.includes(t.id));
    if (songJson) loadSong(JSON.parse(songJson), { own: true }); else
    loadSong({ v: 2, title: 'band', bpm: 144, bars: BARS, meter: [4, 4], key: 0, scale: 'major', tracks }, { own: true });
    const ropt = range ? { range } : {};
    if (only && songJson) ropt.only = (song.tracks.find((t) => only.includes(t.name)) || {}).id;
    await renderSong(null, ropt); // 1回目は録音を読みこむ時間が入るので、2回目をはかる
    Sound.Samples.steals = 0; Sound.Samples.peak = 0; Sound.Samples.cuts = 0; Sound.Samples.stealLv = 0; Sound.Samples.stealLoud = 0;
    const t0 = performance.now();
    const buf = await renderSong(null, ropt);
    const ms = performance.now() - t0;
    const x = buf.getChannelData ? buf.getChannelData(0) : buf[0];
    // ぷつっ（波形のとび）：となりどうしの差の変わり方が、まわり（前の 3ms）の 12 倍をこえる所
    let clicks = 0, last = -1e9; const W = 128;
    let acc = 0; const d2 = new Float32Array(x.length);
    for (let i = 2; i < x.length; i++) d2[i] = Math.abs(x[i] - 2 * x[i - 1] + x[i - 2]);
    for (let i = W; i < x.length; i++) { acc += d2[i - 1] - (i - 1 - W >= 0 ? d2[i - 1 - W] : 0); const m = acc / W; if (d2[i] > 0.02 && d2[i] > m * 12 && i - last > 441) { clicks++; last = i; if (clicks <= 20) (window._ck || (window._ck = [])).push(+(i / SR).toFixed(3)); } }
    // 処理落ちの見はり：音の時計がおくれたときだけ「軽くする」と言う（ふつうのとき・画面が止まっただけのときは言わない）
    const sim = (lag) => { const w = { base: null, at: 0, last: 0 }; let hit = 0, c = 0; for (let i = 0; i < 400; i++) { const now = 100 + i * 0.025; c = now - 100 - lag(i); if (loadGuardStep(w, now, c)) hit++; } return hit; };
    const guard = { ふつう: sim(() => 0), 音がおくれる: sim((i) => (i > 100 ? Math.min(0.3, (i - 100) * 0.004) : 0)), 時計のずれだけ: sim((i) => i * 0.00001) };
    let pk = 0; for (let i = 0; i < x.length; i++) pk = Math.max(pk, Math.abs(x[i]));
    return { パート: song.tracks.length, 秒: +(x.length / SR).toFixed(1), 書き出しms: Math.round(ms), 実時間の何倍速: +((x.length / SR) / (ms / 1000)).toFixed(1), 同時の音の最大: Sound.Samples.peak, 消された音: Sound.Samples.steals, のばしている音を切った: Sound.Samples.cuts, まだ聞こえる音を消した: Sound.Samples.stealLoud, 消した音の平均の大きさ: +(Sound.Samples.stealLv / Math.max(1, Sound.Samples.steals)).toFixed(4), ぷつっ: clicks, 場所: window._ck || [], 最大: +pk.toFixed(2), 見はり: guard };
  }, [process.argv[2] && process.argv[2] !== 'all' ? process.argv[2].split(',') : null, process.env.PRE || '', process.env.SONG ? require('fs').readFileSync(process.env.SONG, 'utf8') : null, process.env.RANGE ? process.env.RANGE.split(',').map(Number) : null]);
  console.log(JSON.stringify(r), 'エラー', errs.length, errs.slice(0, 2));
  if (!process.argv[2] || process.argv[2] === 'all') console.log(JSON.stringify({ 'まだ聞こえる音を消さない': r.まだ聞こえる音を消した === 0, 'のばしている音を切らない': r.のばしている音を切った === 0, 'ぷつっが2回まで': r.ぷつっ <= 2, '見はり：ふつうは何もしない': r.見はり.ふつう === 0 && r.見はり.時計のずれだけ === 0, '見はり：音がおくれたら軽くする': r.見はり.音がおくれる >= 1, 'エラーなし': errs.length === 0 }, null, 1));
  await b.close();
})();
