// 録音トラック：入れる・録音する（にせのマイク）・いっしょに鳴らす・書き出しに入る・ファイルに入る・もどす
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const ctxB = await b.newContext({ viewport: { width: 1366, height: 900 }, permissions: ['microphone'] });
  const p = await ctxB.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    loadSong({ v: 2, title: '録音テスト', bpm: 120, bars: 4, key: 0, tracks: [{ type: 'melody', inst: 'piano', notes: [{ s: 0, p: 60, l: 48 }] }] }, { own: true }); ui.countIn = 0; });
  const r = {};
  await p.click('#addRow summary'); await p.click('#addAudio'); await p.waitForTimeout(200);
  r['録音トラックが入る'] = await p.evaluate(() => song.audio && song.audio.length === 1 && !!document.querySelector('.track.audiotr'));
  r['曲の地図に行'] = await p.evaluate(() => ovRows().some((x) => x.kind === 'audio'));
  await p.click('.track.audiotr .arecb'); await p.waitForTimeout(400);
  r['録音中'] = await p.evaluate(() => arec.on && player.on);
  await p.waitForTimeout(3500);
  r['マイクの音が来ている'] = await p.evaluate(() => arec.chunks.length > 10);
  await p.click('#btnStop'); await p.waitForTimeout(500);
  r['録音が入った'] = await p.evaluate(() => { const c = song.audio[0].clips[0]; return c ? `${c.b + 1}小節目・${c.dur}秒・ずれ ${c.off}` : 'なし'; });
  r['もどす'] = await p.evaluate(() => { const n0 = song.audio[0].clips.length; undo(); const n1 = song.audio && song.audio[0] ? song.audio[0].clips.length : -1; redo(); return `${n0}→${n1}→${song.audio[0].clips.length}`; });
  r['カウント0にもどる'] = await p.evaluate(() => ui.countIn === 0);
  // しまった音を、もう一度読みこめるか
  r['しまった音を読める'] = await p.evaluate(async () => { const k = song.audio[0].clips[0].k; audioBufs.delete(k); const bf = await audioBufOf(k); return !!bf && Math.round(bf.duration * 10) / 10; });
  // 書き出し：ピアノを消音して、録音だけの音が入るか
  r['書き出しに録音が入る'] = await p.evaluate(async () => { song.tracks[0].mute = true; song.reverb = 0; const ab = await renderSong(); const d = ab.getChannelData(0); let m = 0; for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i])); song.tracks[0].mute = false; return Math.round(m * 1000) / 1000; });
  r['消音で書き出しから消える'] = await p.evaluate(async () => { song.tracks[0].mute = true; song.audio[0].mute = true; const ab = await renderSong(); const d = ab.getChannelData(0); let m = 0; for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i])); song.tracks[0].mute = false; song.audio[0].mute = false; return m < 0.001; });
  // 再生：鳴らしはじめると、録音の音を予約する
  r['再生で鳴る'] = await p.evaluate(async () => { play(); await new Promise((res) => setTimeout(res, 400)); const n = AP.srcs.length; stop(); return n; });
  // ファイルに書き出して、読みもどす
  r['ファイルに音が入る'] = await p.evaluate(async () => { const d = await audioPack(song); const k = Object.keys(d)[0]; return !!k && d[k].pcm16.length > 1000; });
  r['ファイルから音をもどす'] = await p.evaluate(async () => { const d = await audioPack(song); const k = Object.keys(d)[0]; const sg = JSON.parse(JSON.stringify({ ...song, audioData: d })); await audioUnpack(sg.audioData); delete sg.audioData; audioBufs.clear(); loadSong(sg, { own: true }); const bf = await audioBufOf(k); return !!bf && !('audioData' in song); });
  await p.screenshot({ path: (process.argv[2] || 'tools') + '/audio_track.png' });
  r.errs = errs;
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
