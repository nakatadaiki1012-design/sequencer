// ほかのパートからコード・ベース音を考える
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1366, height: 820 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = {};
  await p.evaluate(() => {
    const d = document.querySelector('#dlgStart'); if (d && d.open) d.close();
    window.mk = (bars, tracks, key = 0, scale = 'major') => { const s = newSong(); s.bars = bars; s.key = key; s.scale = scale; s.tracks = tracks.map((ns, i) => newTrack('melody', { name: 'P' + i, inst: 'piano', range: 'all', notes: ns.map(([st, l, pp]) => ({ s: st * 12, l: l * 12, p: pp })) })); s.tracks.push(newTrack('chord')); loadSong(s); };
    window.names = () => gbChordBars(true).map((x, bb) => (x ? chordSegs(x.c, bb).map((y) => chordName(y.c)).join('·') + (x.src === 'track' ? '*' : '') : '-')).join(' ');
    window.arp = (bar, ps) => ps.map((pp, i) => [bar * 16 + i * 4, 4, pp]);
  });
  r['メロディだけ（ドミソ｜ファラド｜ソシレ｜ドミソ）'] = await p.evaluate(() => { mk(4, [[...arp(0, [60, 64, 67, 64]), ...arp(1, [65, 69, 72, 69]), ...arp(2, [67, 71, 74, 71]), ...arp(3, [72, 67, 64, 60])]]); return names(); });
  r['ピアノの和音（Am F C G）'] = await p.evaluate(() => { const ch = (bar, ps) => ps.map((pp) => [bar * 16, 16, pp]); mk(4, [[...ch(0, [57, 60, 64]), ...ch(1, [53, 57, 60]), ...ch(2, [48, 52, 55]), ...ch(3, [55, 59, 62])]]); return names(); });
  r['メロディ＋低い音（低い音がルートを決める：ミソ → C でなく Em／ラ下なら Am）'] = await p.evaluate(() => {
    const mel = [[0, 8, 64], [8, 8, 67], [16, 8, 64], [24, 8, 67]];
    mk(2, [mel, [[0, 16, 40], [16, 16, 45]]]); const a = names();
    mk(2, [mel, [[0, 16, 36], [16, 16, 36]]]); return a + ' ／ ' + names();
  });
  r['低い音が3度（ドミソ＋低いミ → C/E）・ベース音'] = await p.evaluate(() => { mk(1, [[[0, 16, 60], [0, 16, 64], [0, 16, 67]], [[0, 16, 40]]]); const c = gbChordAt(0, 0); const ns = gbBandNotes({ ...gbBd, part: 'bass', bass: 'root4' }); return `${names()} ベースの音${[...new Set(ns.map((n) => n.p % 12))].join(',')}`; });
  r['1小節に2つ（前半 C・後半 G）'] = await p.evaluate(() => { mk(2, [[[0, 4, 60], [4, 4, 64], [8, 4, 67], [12, 4, 62], [8, 8, 71], [16, 16, 60], [16, 16, 64]]]); return names(); });
  r['7th（ソシレファ → G7、ドミソシ → CM7）'] = await p.evaluate(() => { const ch = (bar, ps) => ps.map((pp) => [bar * 16, 16, pp]); mk(2, [[...ch(0, [55, 59, 62, 65]), ...ch(1, [48, 52, 55, 59])]]); return names(); });
  r['短調（イ短調：ラドミ｜レファラ｜ミソ♯シ｜ラドミ）'] = await p.evaluate(() => { mk(4, [[...arp(0, [57, 60, 64, 60]), ...arp(1, [62, 65, 69, 65]), ...arp(2, [64, 68, 71, 68]), ...arp(3, [69, 64, 60, 57])]], 9, 'minor'); return names(); });
  r['調にない和音（ハ長調で B♭・E）'] = await p.evaluate(() => { const ch = (bar, ps) => ps.map((pp) => [bar * 16, 16, pp]); mk(2, [[...ch(0, [58, 62, 65]), ...ch(1, [52, 56, 59])]]); return names(); });
  r['音のない小節は前のコード・はじめは次のコード'] = await p.evaluate(() => { mk(4, [[...arp(1, [65, 69, 72, 69])]]); return `${names()} → 0小節目${chordName(gbChordAt(0, 0))} 3小節目${chordName(gbChordAt(3, 0))}`; });
  r['コード伴奏のコードがある小節はそれを使う（*）・ない小節だけ考える'] = await p.evaluate(() => { mk(3, [[...arp(0, [60, 64, 67, 64]), ...arp(1, [65, 69, 72, 69]), ...arp(2, [67, 71, 74, 71])]]); song.tracks.find((t) => t.type === 'chord').chords = [{ r: 9, q: 'm' }, null, null]; return names(); });
  r['作ったベースは、考える材料にしない（ぐるぐる回らない）'] = await p.evaluate(() => { mk(2, [[...arp(0, [60, 64, 67, 64]), ...arp(1, [65, 69, 72, 69])]]); const a = names(); gbBandApply({ ...gbBd, part: 'bass', bass: 'walk' }); gbBandApply({ ...gbBd, part: 'keys', keys: 'arp' }); return `${a} → ${names()} トラック${song.tracks.length}`; });
  r['サンプル曲：コードを消して考えたものと、もとのコード'] = await p.evaluate(() => { loadSong(sampleSong()); const ct = song.tracks.find((t) => t.type === 'chord'); const orig = ct.chords.map((c) => (c ? chordName(c) : '-')).join(' '); ct.chords = []; return `もと ${orig} ／ 考えた ${names()}`; });
  r['画面：説明と「コード伴奏に書きこむ」'] = await p.evaluate(() => { gbBandOpen(); const t = document.querySelector('#dlgBand .gbinf').textContent.slice(0, 80); document.querySelector('#gbBdWrite').click(); const ct = song.tracks.find((t2) => t2.type === 'chord'); const n = ct.chords.filter(Boolean).length; const t2 = document.querySelector('#dlgBand .gbinf').textContent.slice(0, 40); undo(); return `${t} → 書いた${n}小節 → ${t2} → 戻す${song.tracks.find((x) => x.type === 'chord').chords.filter(Boolean).length}`; });
  await p.screenshot({ path: 'undefined/band_infer.png' });
  r['速さ：200小節・6パート（ミリ秒）'] = await p.evaluate(() => { const tr = []; for (let k = 0; k < 6; k++) { const ns = []; for (let bb = 0; bb < 200; bb++) for (let i = 0; i < 8; i++) ns.push([bb * 16 + i * 2, 2, 48 + k * 5 + ((bb * 7 + i * 3) % 12)]); tr.push(ns); } mk(200, tr); const t0 = performance.now(); gbChordBars(true); const a = performance.now() - t0; const t1 = performance.now(); gbBandNotes({ ...gbBd, part: 'bass', bass: 'funk' }); return `${a.toFixed(0)} / 作る${(performance.now() - t1).toFixed(0)}`; });
  for (const k in r) console.log(k, '→', r[k]);
  console.log('エラー', errs.length, errs.slice(0, 5));
  await b.close();
})();
