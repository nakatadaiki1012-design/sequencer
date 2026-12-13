// シンセ（シンセサイザー・リード・ベース 各7）と、ドラムキット2・EDMキット2・3 を、カトカトーンとそろえたテスト。
// 「めやす」の数字は、カトカトーンで同じ音を鳴らして はかったもの（立ち上がりの秒・1秒後の大きさ dB・音の長さ）。
// 使い方：node -r ./tools/_serve.js tools/ktk_synth_kits_test.js
const { chromium } = require('playwright');
// カトカトーンの番号：[このアプリの音, 立ち上がり（秒）, 1秒のばしたときの大きさ（dB。いちばん大きいところが 0）]
const SYN = { 28: ['synth8', 0.005, -41], 29: ['synth9', 0.005, -30], 30: ['synth10', 0.965, -1], 31: ['synth4', 0.275, -7], 32: ['synth5', 0.61, -4], 33: ['synth6', 0.37, -13], 34: ['synth7', 0.275, -22],
  35: ['lead7', 0.235, -1], 36: ['lead3', null, -2], 37: ['lead8', 0.15, -5], 38: ['lead9', 0.12, -7], 39: ['lead10', 0.115, -2], 40: ['lead2', null, -4], 41: ['lead11', 0.005, -1],
  42: ['sbass3', 0.005, 0], 43: ['sbass12', 0.015, -4], 44: ['sbass7', 0.01, -4], 45: ['sbass8', 0.015, -3], 46: ['sbass9', 0.015, -1], 47: ['sbass10', 0.005, -5], 48: ['sbass11', 0.005, -4] };
// キットの番号：[このアプリのキット, 8つの音, 音が 10分の1 になるまでの秒（カトカトーン）]
const KIT = { 1: ['drums2', ['kick2', 'snare2', 'hihat2', 'ohat2', 'tomL2', 'tomH2', 'ride2', 'crash2'], [0.04, 0.126, 0.076, 0.548, 0.228, 0.31, 0.216, 0.754]],
  8: ['edm2', ['kickE2', 'snareE2', 'hihatE2', 'ohatE2', 'tomE2', 'percE2', 'clapE2', 'crashE2'], [0.064, 0.06, 0.04, 0.072, 0.136, 0.072, 0.008, 0.276]],
  9: ['edm3', ['kickE3', 'snareE3', 'hihatE3', 'ohatE3', 'tomLE3', 'tomHE3', 'clapE3', 'crashE3'], [0.126, 0.144, 0.024, 0.2, 0.02, 0.082, 0.104, 0.666]] };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = await p.evaluate(async ({ SYN, KIT }) => {
    const d = document.querySelector('#dlgStart'); if (d && d.open) d.close();
    const sr = 44100, W = 220; // 5ミリ秒ごとの大きさ
    const env = (x) => { const e = []; for (let i = 0; i + W <= x.length; i += W) { let q = 0; for (let j = 0; j < W; j++) q += x[i + j] * x[i + j]; e.push(Math.sqrt(q / W)); } return e; };
    const syn = {};
    for (const n in SYN) { const id = SYN[n][0]; const m = n >= 42 ? 36 : 60; const c = new OfflineAudioContext(1, sr * 4.5, sr); Sound.playNote(c, c.destination, id, m, 0, 2, 0.8, false);
      const x = (await c.startRendering()).getChannelData(0); const e0 = env(x); const e = e0.map((_, i) => { let q = 0, k = 0; for (let j = Math.max(0, i - 3); j <= Math.min(e0.length - 1, i + 3); j++) { q += e0[j] * e0[j]; k++; } return Math.sqrt(q / k); }); const pk = Math.max(...e.slice(0, 400)); let peak = 0; for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
      syn[n] = { id, peak: +peak.toFixed(3), att: +(e.findIndex((v) => v >= 0.9 * pk) * 0.005).toFixed(3), l10: +(20 * Math.log10(Math.max(e[200], 1e-6) / pk)).toFixed(1), name: Sound.INSTRUMENTS[id] }; }
    const kit = {};
    for (const n in KIT) { kit[n] = []; for (const id of KIT[n][1]) { const c = new OfflineAudioContext(1, sr * 2, sr); Sound.playDrum(c, c.destination, id, 0, 0.8, false); const x = (await c.startRendering()).getChannelData(0); const e = env(x); const pk = Math.max(...e); const ip = e.indexOf(pk); let k = e.slice(ip).findIndex((v) => v < pk * 0.1); let peak = 0; for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
      kit[n].push({ id, peak: +peak.toFixed(3), d20: +((k < 0 ? 400 : k) * 0.005).toFixed(3), name: Sound.DRUMS[id] && Sound.DRUMS[id].name, icon: typeof InstIcons !== 'undefined' && InstIcons.drum(id).length > 100 }); } }
    // カトカトーンのファイル：21のシンセと 10のキットが、1つずつ べつの音で開いて、同じ番号でもどる
    const mel = Object.keys(SYN).map(Number), back = {}, opened = {};
    for (let g = 0; g < 3; g++) { const part = mel.slice(g * 7, g * 7 + 7);
      const js = { songName: 't', BPM: 120, swing: 0, swingSubdivision: 16, timeSignature: [4, 4], keyNumber: 0, numberOfDisplayedTracks: 7, masterGainValue: 1, instrumentTracks: part.map((n) => ({ gadgetType: 1, programNumber: n, gainValue: 0.8, instrumentTrackOnOff: true })), seqData: part.map(() => [{ noteData: [{ timing: 0, length: 480, pitch: 60 }] }]), ruleTrackData: [{}] };
      const sg = await KtkFile.read(new TextEncoder().encode(JSON.stringify(js)).buffer, 't.ktk', Sound.INSTRUMENTS); loadSong(sanitizeSong(sg.song || sg)); const tr = song.tracks.filter((t) => t.type === 'melody'); part.forEach((n, i) => { opened[n] = tr[i] && tr[i].inst; });
      const ge = geo(); const w = JSON.parse(new TextDecoder().decode(KtkFile.write(song, { starts: ge.starts, meterAt, INSTRUMENTS: Sound.INSTRUMENTS, minor: false }).json)); part.forEach((n, i) => { back[n] = w.instrumentTracks[i] && w.instrumentTracks[i].programNumber; }); }
    const kOpen = {}, kBack = {}, kIds = {};
    for (const half of [[0, 1, 2, 3, 4], [5, 6, 7, 8, 9]]) {
      const js = { songName: 't', BPM: 120, swing: 0, swingSubdivision: 16, timeSignature: [4, 4], keyNumber: 0, numberOfDisplayedTracks: 5, masterGainValue: 1, instrumentTracks: half.map((n) => ({ gadgetType: 2, programNumber: n, gainValue: 0.8, instrumentTrackOnOff: true })), seqData: half.map(() => [0, 1].map((bar) => ({ noteData: [36, 37, 38, 39].map((pt, i) => ({ timing: i * 120, length: 60, pitch: pt + bar * 4 })) }))), ruleTrackData: [{}, {}] };
      const sg = await KtkFile.read(new TextEncoder().encode(JSON.stringify(js)).buffer, 't.ktk', Sound.INSTRUMENTS); loadSong(sanitizeSong(sg.song || sg)); const tr = song.tracks.filter((t) => t.type === 'drum'); half.forEach((n, i) => { kOpen[n] = tr[i] && tr[i].kit; kIds[n] = tr[i] && Object.keys(tr[i].grid).length; });
      const ge = geo(); const w = JSON.parse(new TextDecoder().decode(KtkFile.write(song, { starts: ge.starts, meterAt, INSTRUMENTS: Sound.INSTRUMENTS, minor: false }).json)); half.forEach((n, i) => { kBack[n] = w.instrumentTracks[i].programNumber + ':' + (w.seqData[i][0].noteData.length + w.seqData[i][1].noteData.length); }); }
    // 前からの曲：ドラムキット・EDMキットの曲は、そのままの音で開く
    const s = newSong(); s.tracks = [{ type: 'drum', name: 'd', kit: 'edm', grid: { kick808: { 0: 1 }, clapE: { 48: 1 } } }, { type: 'melody', name: 'm', inst: 'lead1', notes: [{ s: 0, p: 60, l: 48 }] }]; loadSong(sanitizeSong(s));
    const old = song.tracks.map((t) => (t.kit || t.inst) + ':' + Object.keys(t.grid || {}).join('.')).join(' ');
    const ge = geo(); const ow = JSON.parse(new TextDecoder().decode(KtkFile.write(song, { starts: ge.starts, meterAt, INSTRUMENTS: Sound.INSTRUMENTS, minor: false }).json)).instrumentTracks.map((t) => t.gadgetType + ':' + t.programNumber).join(' ');
    return { syn, kit, opened, back, kOpen, kBack, kIds, old, ow, kits: Sound.KITS.map((k) => k.id), cat: (Sound.CATS.find((c) => c.id === 'synth3') || { list: [] }).list.length, catIcon: InstIcons.cat('synth3').length > 100, kitIcon: InstIcons.kit('edm3').length > 100, instIcon: Object.values(SYN).every((v) => InstIcons.inst(v[0]).length > 100) };
  }, { SYN, KIT }).catch((e) => ({ err: e.message }));
  if (r.err) { console.log('ERR', r.err, errs); await b.close(); process.exit(1); }
  const ok = {};
  for (const n in SYN) { const v = r.syn[n], [id, att, l10] = SYN[n]; console.log(n, id, v.name, 'ピーク', v.peak, '立ち上がり', v.att, '(めやす ' + att + ')', '1秒後', v.l10, 'dB (めやす ' + l10 + ')'); }
  ok['シンセ21：カトカトーンの番号ごとに、べつの音で開く'] = new Set(Object.values(r.opened)).size === 21 && Object.keys(SYN).every((n) => r.opened[n] === SYN[n][0]);
  ok['シンセ21：書き出すと、同じ番号にもどる'] = Object.keys(SYN).every((n) => r.back[n] === +n);
  ok['シンセ21：鳴る・音割れしない'] = Object.values(r.syn).every((v) => v.peak > 0.05 && v.peak < 0.6);
  ok['シンセ21：名前と絵がある'] = Object.values(r.syn).every((v) => v.name) && r.instIcon;
  ok['立ち上がり：めやすと 0.08 秒より はなれない（新しい18の音）'] = Object.keys(SYN).every((n) => SYN[n][1] == null || /^(sbass3)$/.test(SYN[n][0]) || Math.abs(r.syn[n].att - SYN[n][1]) <= 0.08);
  ok['のび方：すぐ消える音（-15dB より小さい）と のびる音（-15dB より大きい）が、めやすと同じ'] = Object.keys(SYN).every((n) => (SYN[n][2] < -15) === (r.syn[n].l10 < -15));
  for (const n in KIT) console.log('キット', n, r.kit[n].map((v, i) => `${v.id} ${v.d20}(${KIT[n][2][i]}) pk${v.peak}`).join('  '));
  ok['キット10：カトカトーンの番号ごとに、べつのキットで開く'] = new Set(Object.values(r.kOpen)).size === 10 && Object.keys(KIT).every((n) => r.kOpen[n] === KIT[n][0]);
  ok['キット10：8つの音がぜんぶ入って、同じ番号にもどる'] = Object.keys(r.kBack).every((n) => r.kBack[n] === n + ':8') && Object.values(r.kIds).every((x) => x === 8);
  ok['新しいドラム24：鳴る・音割れしない・名前と絵がある'] = Object.values(r.kit).every((l) => l.every((v) => v.peak > 0.02 && v.peak < 0.95 && v.name && v.icon));
  ok['新しいドラム：長さが、めやすの 3分の1〜3倍（0.05秒より短い音は 0.1秒より短い）'] = Object.keys(KIT).every((n) => r.kit[n].every((v, i) => { const t = KIT[n][2][i]; return t < 0.05 ? v.d20 < 0.1 : v.d20 > t / 3 && v.d20 < t * 3; }));
  ok['キットの一覧に ドラムキット2・EDMキット2・3（前からのキットものこる）'] = ['drums', 'school', 'wa', 'perc1', 'perc2', 'band', 'edm', 'fx', 'drums2', 'edm2', 'edm3'].every((k) => r.kits.includes(k));
  ok['楽器の一覧に 新しいシンセ18・絵がある'] = r.cat === 18 && r.catIcon && r.kitIcon;
  ok['前からの曲：EDMキット・シンセリード1 は そのまま（書き出しの番号も同じ）'] = r.old.startsWith('edm:kick808.clapE lead1:') && r.ow.startsWith('2:7 1:38');
  ok['エラーなし'] = errs.length === 0;
  let ng = 0; for (const k in ok) { console.log(ok[k] ? 'OK ' : 'NG ', k); if (!ok[k]) ng++; }
  if (ng) console.log(JSON.stringify({ kBack: r.kBack, kIds: r.kIds, old: r.old, ow: r.ow, kits: r.kits, cat: r.cat }), errs);
  console.log(ng ? `NG ${ng}` : 'ぜんぶ OK');
  await b.close(); process.exit(ng ? 1 : 0);
})();
