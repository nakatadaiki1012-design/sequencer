// このアプリで書き出した .ktk を、本物のカトカトーン（katokatone.com）で開いて、中身が合っているかを見る。
// そのあと、カトカトーンの曲の中身をこのアプリにもどして、音が同じかを見る。
// 使い方：node tools/ktk_katokatone_test.js （katokatone.com につながる必要があります）
const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const SHOT = process.argv[2] || os.tmpdir();
(async () => {
  const b = await chromium.launch();
  const out = {};
  // 1) このアプリで曲を作って書き出す
  const p = await b.newPage({ acceptDownloads: true });
  const errs = [];
  p.on('pageerror', (e) => errs.push('app: ' + e.message));
  await p.goto('http://localhost:8765/?notour');
  await p.waitForTimeout(900);
  const want = await p.evaluate(() => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const melody = (name, inst, notes) => ({ type: 'melody', name, inst, notes });
    const sg = {
      v: 2, title: 'ためしの曲', bpm: 150, meter: [3, 4], bars: 6, key: 7, scale: 'minor', swing: 0.3, swingUnit: 12,
      tempos: { 2: 90 }, keys: { 3: { key: 2, minor: false } }, meters: { 4: [4, 4] },
      tracks: [
        melody('フルート', 'flute', [{ s: 0, p: 79, l: 48 }, { s: 48, p: 81, l: 24 }, { s: 72, p: 82, l: 72 }, { s: 300, p: 74, l: 96 }, { s: 600, p: 86, l: 12 }]),
        melody('バイオリン', 'violin', [{ s: 0, p: 67, l: 144 }, { s: 144, p: 69, l: 144 }]),
        melody('トランペット', 'trumpet', [{ s: 432, p: 72, l: 192 }]),
        { type: 'drum', name: 'ドラム', kit: 'drums', grid: { kick: { 0: 1, 96: 1, 432: 2 }, snare: { 48: 1, 144: 1 }, hihat: { 0: 1, 24: 1, 48: 1 }, crash: { 432: 1 } } },
        { type: 'drum', name: '音楽室', kit: 'school', grid: { tamb: { 0: 1, 48: 1 }, odaiko: { 144: 1 } } },
        { type: 'chord', name: 'コード', inst: 'piano', chords: [] },
      ],
    };
    loadSong(sg, { own: true });
    return { notes: song.tracks.filter((t) => t.type === 'melody').map((t) => t.notes.map((n) => `${n.s}/${n.p}/${n.l}`).join(',')), drums: song.tracks.filter((t) => t.type === 'drum').map((t) => Object.keys(t.grid).sort().map((k) => k + ':' + Object.keys(t.grid[k]).sort((a, c) => a - c).join('.')).join(' ')) };
  });
  const dl = p.waitForEvent('download');
  await p.evaluate(() => exportKtk());
  const file = path.join(os.tmpdir(), 'from_app.ktk');
  await (await dl).saveAs(file);
  out['書き出しのお知らせ'] = await p.evaluate(() => [...document.querySelectorAll('.toast')].map((x) => x.textContent).join(' / '));

  // 2) カトカトーンで開く
  const ctx = await b.newContext({ viewport: { width: 1400, height: 900 }, userAgent: UA });
  const k = await ctx.newPage();
  k.on('pageerror', (e) => errs.push('katokatone: ' + e.message));
  const logs = [];
  k.on('console', (m) => { if (logs.length < 30) logs.push(m.type() + ': ' + m.text().slice(0, 160)); });
  k.on('requestfailed', (r) => { if (!/googletag/.test(r.url())) logs.push('failed: ' + r.url().slice(0, 100) + ' ' + (r.failure() || {}).errorText); });
  const dialogs = [];
  k.on('dialog', (d) => { dialogs.push(d.message()); d.accept().catch(() => {}); });
  await k.goto('https://katokatone.com/', { waitUntil: 'networkidle', timeout: 60000 });
  await k.waitForTimeout(2000);
  // はじめの画面の「ファイルを開く」をおして、ファイルをえらぶ
  // はじめの画面の「ファイルを開く」をおす（音の準備がはじまる）。ファイルをえらぶ窓が出たら、そこでえらぶ
  const fc = k.waitForEvent('filechooser', { timeout: 8000 }).catch(() => null);
  await k.mouse.click(1085, 333); // ボタンは絵なので、場所でおす（画面のはば 1400×900 のとき）
  const ch = await fc;
  if (ch) await ch.setFiles(file); else await k.setInputFiles('#open-file-input', file);
  // 楽器の音（大きなファイル）を読みこんでから開くので、少し待つ
  await k.waitForFunction(() => { const s = document.querySelector('#app').__vue_app__.config.globalProperties.$store.state; return s.songName !== 'タイトル' && s.songReady !== false; }, null, { timeout: 120000 }).catch(() => {});
  await k.waitForTimeout(2500);
  if (process.env.KDEBUG) console.log(logs, await k.evaluate(() => { const s = document.querySelector('#app').__vue_app__.config.globalProperties.$store.state; return { songReady: s.songReady, gawwBusy: s.gawwBusy, importBusy: s.importBusy, ac: typeof AudioWorkletNode }; }));
  await k.screenshot({ path: path.join(SHOT, 'katokatone_opened.png') });
  const st = await k.evaluate(() => {
    const s = document.querySelector('#app').__vue_app__.config.globalProperties.$store.state;
    const keys = ['BPM', 'swing', 'swingSubdivision', 'timeSignature', 'keyNumber', 'numberOfDisplayedTracks', 'songName', 'trackUIOrderMap', 'masterGainValue', 'EQLow', 'EQMid', 'EQHigh', 'instrumentTracks', 'seqData', 'ruleTrackData'];
    const o = {};
    for (const x of keys) o[x] = JSON.parse(JSON.stringify(s[x]));
    const vis = [...document.querySelectorAll('*')].filter((e) => e.offsetParent && e.childElementCount === 0 && /エラー|読み込めません|失敗/.test(e.textContent)).map((e) => e.textContent.trim()).slice(0, 5);
    return { o, vis };
  });
  const s = st.o;
  out['カトカトーンのエラー表示'] = st.vis;
  out['カトカトーン：曲名'] = s.songName;
  out['カトカトーン：テンポ・拍子・調・スウィング'] = [s.BPM, s.timeSignature.join('/'), s.keyNumber, s.swing, s.swingSubdivision].join(' ');
  out['カトカトーン：トラック'] = s.instrumentTracks.map((t) => `${t.gadgetType}:${t.programNumber}`).join(' ');
  out['カトカトーン：音の数'] = s.seqData.map((tr) => tr.reduce((a, bar) => a + bar.noteData.length, 0)).join(' ');
  out['カトカトーン：小節ごとのきまり'] = JSON.stringify(s.ruleTrackData);
  out['カトカトーン：小節の数'] = s.seqData[0].length;

  // 3) カトカトーンの中身を、そのまま .ktk の中身にして、このアプリで開く
  const back = path.join(os.tmpdir(), 'from_katokatone.ktk');
  fs.writeFileSync(back, JSON.stringify(s)); // zip なしの中身だけでも開ける
  await p.setInputFiles('#fileIn', back);
  await p.waitForTimeout(1000);
  const got = await p.evaluate(() => ({ notes: song.tracks.filter((t) => t.type === 'melody').map((t) => t.notes.map((n) => `${n.s}/${n.p}/${n.l}`).join(',')), drums: song.tracks.filter((t) => t.type === 'drum').map((t) => Object.keys(t.grid).sort().map((k) => k + ':' + Object.keys(t.grid[k]).sort((a, c) => a - c).join('.')).join(' ')), bpm: song.bpm, meter: song.meter.join('/'), key: song.key, scale: song.scale, tempos: song.tempos, keys: song.keys, meters: song.meters, swing: song.swing, swingUnit: song.swingUnit, inst: song.tracks.map((t) => t.inst || t.kit) }));
  out['もどした：メロディの音が同じ'] = JSON.stringify(got.notes) === JSON.stringify(want.notes);
  out['もどした：ドラムの音が同じ'] = JSON.stringify(got.drums) === JSON.stringify(want.drums);
  out['もどした：テンポ・拍子・調'] = `${got.bpm} ${got.meter} ${got.key}${got.scale} テンポ${JSON.stringify(got.tempos)} 調${JSON.stringify(got.keys)} 拍子${JSON.stringify(got.meters)} スウィング${got.swing}/${got.swingUnit}`;
  out['もどした：楽器'] = got.inst.join(' ');
  if (!out['もどした：メロディの音が同じ']) out.diff = { want: want.notes, got: got.notes };
  if (!out['もどした：ドラムの音が同じ']) out.diffD = { want: want.drums, got: got.drums };
  console.log(JSON.stringify({ ...out, dialogs, errs }, null, 1));
  await b.close();
})();
