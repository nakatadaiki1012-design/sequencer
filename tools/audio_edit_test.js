// 録音トラックの編集：音声ファイルを入れる・動かす・はしを切る・フェード・分ける・テイク・ずれの測り方・ファイルに入れる
const { chromium } = require('playwright');
(async () => {
  const wav = process.argv[2]; const out = process.argv[3] || 'tools';
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const cx = await b.newContext({ viewport: { width: 1366, height: 900 }, permissions: ['microphone'] });
  const p = await cx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    loadSong({ v: 2, title: '編集テスト', bpm: 120, bars: 8, key: 0, tracks: [{ type: 'melody', inst: 'piano', notes: [{ s: 0, p: 60, l: 48 }] }] }, { own: true }); ui.countIn = 0; ui.startTick = barStart(1); });
  const r = {};
  // 開く（音声ファイル）→ 録音トラックができて、2小節目に入る
  await p.setInputFiles('#fileIn', wav); await p.waitForTimeout(1500);
  r['ファイルを入れる'] = await p.evaluate(() => { const L = song.audio && song.audio[0]; const c = L && L.clips[0]; return c ? `${L.name}・${c.b + 1}小節・${c.dur}秒・2ch=${audioBufs.get(c.k).numberOfChannels === 2}` : 'なし'; });
  // 編集の板
  await p.click('.track.audiotr .aedb'); await p.waitForTimeout(300);
  r['編集の板が出る'] = await p.evaluate(() => !document.querySelector('#audEd').hidden && !!document.querySelector('#audEd .aecv'));
  const geo = () => p.evaluate(() => { const L = song.audio[0]; const c = L.clips.filter((q) => !q.alt)[0]; const [xa, xz] = aeClipX(L, c); const r = document.querySelector('#audEd .aecv').getBoundingClientRect(); return { xa: r.left + xa, xz: r.left + xz, y: r.top + AE_RULER + AE_ROW / 2 + 8, yTop: r.top + AE_RULER + 6, ppt: AE.ppt, bar: barLen(0) }; });
  let g = await geo();
  // 1小節ぶん右へ動かす
  await p.mouse.move((g.xa + g.xz) / 2, g.y); await p.mouse.down(); await p.mouse.move((g.xa + g.xz) / 2 + g.bar * g.ppt, g.y, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(200);
  r['動かす（2→3小節）'] = await p.evaluate(() => { const c = song.audio[0].clips[0]; return `${c.b + 1}小節・ずれ${c.off}`; });
  // 右はしを、半小節ぶん左へ（短く）
  g = await geo();
  await p.mouse.move(g.xz - 2, g.y); await p.mouse.down(); await p.mouse.move(g.xz - 2 - g.bar * g.ppt / 2, g.y, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(200);
  r['おわりを切る'] = await p.evaluate(() => { const c = song.audio[0].clips[0]; return `長さ ${cLen(c).toFixed(2)}秒（te=${c.te}）`; });
  // 左はしを、1拍ぶん右へ
  g = await geo();
  await p.mouse.move(g.xa + 2, g.y); await p.mouse.down(); await p.mouse.move(g.xa + 2 + (g.bar / 4) * g.ppt, g.y, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(200);
  r['はじめを切る'] = await p.evaluate(() => { const c = song.audio[0].clips[0]; return `ts=${c.ts}・長さ ${cLen(c).toFixed(2)}秒・${c.b + 1}小節+${c.off}`; });
  // フェードイン（左上のつまみを右へ）
  g = await geo();
  await p.mouse.move(g.xa + 1, g.yTop); await p.mouse.down(); await p.mouse.move(g.xa + 1 + (g.bar / 4) * g.ppt, g.yTop, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(200);
  r['フェードイン'] = await p.evaluate(() => song.audio[0].clips[0].fi || 0);
  await p.screenshot({ path: out + '/audio_edit.png' });
  // 書き出しで、フェードと切りとりが効いている（はじめは小さく、だんだん大きく）
  r['書き出し：フェードで小さくはじまる'] = await p.evaluate(async () => { song.tracks[0].mute = true; song.reverb = 0; const L = song.audio[0]; const c = L.clips[0]; const s = clipStartSec(L, c); const ab = await renderSong(); const d = ab.getChannelData(0); const sr = ab.sampleRate; const rms = (a, z) => { let q = 0; for (let i = Math.round(a * sr); i < Math.round(z * sr); i++) q += d[i] * d[i]; return Math.sqrt(q / Math.max(1, (z - a) * sr)); }; const o = 0.05 + s; song.tracks[0].mute = false; return `はじめ ${rms(o, o + 0.05).toFixed(3)} → あと ${rms(o + c.fi + 0.1, o + c.fi + 0.3).toFixed(3)}・おわりのあと ${rms(o + cLen(c) + 0.05, o + cLen(c) + 0.2).toFixed(3)}`; });
  // 分ける（カーソルを録音のまん中に）
  r['分ける'] = await p.evaluate(() => { const L = song.audio[0]; const c = L.clips[0]; const [a, z] = clipSpan(L, c); AE.cursor = Math.round(tickAtAbs((a + z) / 2)); AE.sel = { lid: L.id, c }; aeSplit(); const cs = L.clips; return `${cs.length}つ：${cs.map((q) => cLen(q).toFixed(2) + '秒').join('・')}・すきま ${(clipSpan(L, cs[1])[0] - clipSpan(L, cs[0])[1]).toFixed(4)}`; });
  r['もどす'] = await p.evaluate(() => { undo(); return song.audio[0].clips.length; });
  // テイク：同じ所に2回録音 → 前のはテイクにのこる
  await p.evaluate(() => { audioEditorClose(); ui.startTick = barStart(5); });
  for (let i = 0; i < 2; i++) {
    await p.evaluate(() => { const L = song.audio[0]; ui.startTick = barStart(5); audioRecStart(L); });
    await p.waitForTimeout(3600);
    await p.evaluate(() => stop()); await p.waitForTimeout(500);
  }
  r['テイクがのこる'] = await p.evaluate(() => { const L = song.audio[0]; return `ぜんぶ${L.clips.length}・使っていない${L.clips.filter((c) => c.alt).length}・ワークレットで録音=${!!(workletP)}`; });
  r['テイクをえらぶ'] = await p.evaluate(async () => { const L = song.audio[0]; const old = L.clips.find((c) => c.alt); aeChooseTake(L, old); return `${!old.alt}・ほかは使っていない=${aeTakesOf(L, old).filter((t) => t !== old).every((t) => t.alt)}`; });
  // ずれの測り方（計算だけ）：予定より 12ms おそく「カッ」が入った音
  r['ずれの計算'] = await p.evaluate(() => { const sr = 48000, t0 = 1.0; const x = new Float32Array(sr * 5); const ex = []; for (let i = 0; i < 8; i++) { const e = 1.5 + i * 0.45; ex.push(e); const st = Math.round((e + 0.012 - t0) * sr); for (let q = 0; q < 200; q++) x[st + q] = Math.sin(q) * 0.5; } return calibFind(x, sr, t0, ex); });
  r['ずれの計算（音がない）'] = await p.evaluate(() => calibFind(new Float32Array(48000), 48000, 0, [0.5, 1, 1.5]));
  // ファイルに入れる（2チャンネルのまま）
  r['ファイルに入れて読みもどす'] = await p.evaluate(async () => { const d = await audioPack(song); const ks = Object.keys(d); const sg = JSON.parse(JSON.stringify({ ...song, audioData: d })); await audioUnpack(sg.audioData); delete sg.audioData; audioBufs.clear(); loadSong(sg, { own: true }); const L = song.audio[0]; const first = L.clips.find((c) => c.k === ks[0]); const bf = await audioBufOf(ks[0]); return `${ks.length}つ・2ch=${bf.numberOfChannels === 2}・切りとりがのこる=${L.clips.some((c) => c.ts || c.te)}`; });
  r.errs = errs;
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
