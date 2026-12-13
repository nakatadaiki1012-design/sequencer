// 声・鳴き声の音（ねこ・いぬ・笑い声・かけ声）のテスト
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = await p.evaluate(async () => {
    const d = document.querySelector('#dlgStart'); if (d && d.open) d.close();
    const out = {};
    for (const id of ['cat', 'dog', 'laugh', 'kakegoe', 'pop', 'kane']) {
      const sr = 44100; const c = new OfflineAudioContext(1, sr * 1.2, sr); Sound.playDrum(c, c.destination, id, 0.05, 0.8, false);
      const x = (await c.startRendering()).getChannelData(0);
      let peak = 0, sq = 0, first = -1, last = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > peak) peak = a; sq += a * a; if (a > 0.01) { if (first < 0) first = i; last = i; } }
      // 高さ（自己相関）：はじめ・まん中・おわり
      const f0 = (at) => { const N = 2048, s0 = Math.floor(at * sr); let best = 0, bl = 0; for (let l = Math.floor(sr / 1000); l < sr / 120; l++) { let s = 0; for (let i = 0; i < N; i++) s += x[s0 + i] * x[s0 + i + l]; if (s > best) { best = s; bl = l; } } return bl ? Math.round(sr / bl) : 0; };
      const dur = (last - first) / sr;
      out[id] = { peak: +peak.toFixed(3), rms: +Math.sqrt(sq / x.length).toFixed(4), dur: +dur.toFixed(2), f: [f0(first / sr + dur * 0.1), f0(first / sr + dur * 0.4), f0(first / sr + dur * 0.75)] };
    }
    const fx = Sound.KITS.find((k) => k.id === 'fx').list, wa = Sound.KITS.find((k) => k.id === 'wa').list;
    // 古い曲：効果音キットの曲が、そのまま開ける
    const s = newSong(); s.tracks = [{ type: 'drum', name: 'こうか', kit: 'fx', grid: { pop: { 0: 1 }, jump: { 24: 1 }, cat: { 48: 1 } } }]; loadSong(sanitizeSong(s));
    const kept = Object.keys(song.tracks[0].grid).sort().join(',');
    return { out, fx, wa, kept, names: ['cat', 'dog', 'laugh', 'kakegoe'].map((i) => Sound.DRUMS[i] && Sound.DRUMS[i].name), icons: ['cat', 'dog', 'laugh', 'kakegoe'].map((i) => typeof InstIcons !== 'undefined' && InstIcons.drum ? !!InstIcons.drum(i) : null) };
  });
  console.log(JSON.stringify(r.out)); console.log(r.names, r.icons);
  const o = r.out; const ok = {};
  for (const id of ['cat', 'dog', 'laugh', 'kakegoe']) { ok[id + '：鳴る・音割れしない'] = o[id].peak > 0.05 && o[id].peak < 0.95 && o[id].rms > 0.005; }
  ok['ねこ：0.4〜0.7秒で、高さが上がって下がる'] = o.cat.dur > 0.4 && o.cat.dur < 0.7 && o.cat.f[1] > o.cat.f[0] && o.cat.f[2] < o.cat.f[1];
  ok['いぬ：みじかい（0.3秒より短い）'] = o.dog.dur < 0.3;
  ok['笑い声：0.5秒より長い（ハハハ…）'] = o.laugh.dur > 0.5;
  ok['かけ声：ねこより低い声'] = o.kakegoe.f[1] > 0 && o.kakegoe.f[1] < o.cat.f[1];
  ok['効果音キットに ねこ・いぬ・笑い声'] = ['cat', 'dog', 'laugh'].every((i) => r.fx.includes(i)) && ['jump', 'whistle', 'pop', 'beam', 'roll', 'airhorn', 'orch2', 'orch1'].every((i) => r.fx.includes(i));
  ok['和太鼓キットに かけ声（鉦ものこる）'] = r.wa.includes('kakegoe') && r.wa.includes('kane');
  ok['前からの音（ポン・鉦）は鳴る'] = o.pop.peak > 0.05 && o.kane.peak > 0.02;
  ok['曲に入れて開ける'] = r.kept === 'cat,jump,pop';
  // カトカトーンのファイル
  const k = await p.evaluate(async () => {
    const mk = (kit, grid) => { const s = newSong(); s.tracks = [{ type: 'drum', name: 'd', kit, grid }]; return sanitizeSong(s); };
    const rt = async (sg) => { loadSong(sg); const g = geo(); const { json } = KtkFile.write(song, { starts: g.starts, meterAt, INSTRUMENTS: Sound.INSTRUMENTS, minor: false }); const blob = new Blob([new TextEncoder().encode('ktk '), makeZip([{ name: 'zipInside', data: json }])]); const back = await KtkFile.read(await blob.arrayBuffer(), 'a.ktk', Sound.INSTRUMENTS); return Object.keys(back.song.tracks[0].grid).sort().join(','); };
    return { a: await rt(mk('fx', { cat: { 0: 1 }, dog: { 24: 1 }, laugh: { 48: 1 } })), b: await rt(mk('wa', { kakegoe: { 0: 1 } })), c: await rt(mk('fx', { pop: { 0: 1 } })) };
  }).catch((e) => ({ err: e.message }));
  console.log(JSON.stringify(k));
  ok['カトカトーンのファイル：ねこ・いぬ・笑い声が行って帰る'] = k.a === 'cat,dog,laugh';
  ok['カトカトーンのファイル：かけ声が行って帰る'] = k.b === 'kakegoe';
  ok['カトカトーンのファイル：前の音（ポン）は、同じ場所（いぬ）に出る'] = k.c === 'dog';
  // 画面
  await p.evaluate(() => { const s = newSong(); s.tracks = [{ type: 'drum', name: '効果音', kit: 'fx', grid: { cat: { 0: 1, 48: 1 }, dog: { 24: 1 }, laugh: { 96: 1 } } }]; loadSong(sanitizeSong(s)); }); await p.waitForTimeout(500);
  if (process.argv[2]) await p.screenshot({ path: process.argv[2] + '/voice_grid.png' });
  ok['エラーなし'] = errs.length === 0; if (errs.length) console.log(errs);
  let bad = 0; for (const [n, v] of Object.entries(ok)) { console.log(v ? 'OK ' : 'NG ', n); if (!v) bad++; }
  console.log(bad ? `NG ${bad}` : `ぜんぶ OK（${Object.keys(ok).length}項目）`); await b.close(); process.exit(bad ? 1 : 0);
})();
