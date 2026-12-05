// 歌の音程直し・フェードアウト
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1366, height: 820 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = {};
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d && d.open) d.close(); loadSong(sampleSong()); });
  // 声のような音（倍音つき）を作る。hz は時間で変えられる
  await p.evaluate(() => {
    window.mkVoice = (sr, sec, hzAt) => { const n = Math.round(sr * sec), x = new Float32Array(n); let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr; ph += (2 * Math.PI * hzAt(t)) / sr; const env = Math.min(1, t * 20, (sec - t) * 20); x[i] = env * 0.3 * (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.3 * Math.sin(3 * ph) + 0.15 * Math.sin(4 * ph)); } return x; };
    window.avgMidi = (x, sr, a, z) => { const { f0, hopSec } = gbPitchTrack(x, sr); const w = []; for (let f = Math.round(a / hopSec); f < Math.min(f0.length, Math.round(z / hopSec)); f++) if (f0[f] > 0) w.push(69 + 12 * Math.log2(f0[f] / 440)); return w.length ? w.reduce((p, q) => p + q, 0) / w.length : null; };
  });
  r['高さを調べる（452Hz＝ラ+47）'] = await p.evaluate(() => { const x = mkVoice(44100, 1, () => 452); return avgMidi(x, 44100, 0.2, 0.8).toFixed(2); });
  r['直す：ラより40セント高い声 → ラ'] = await p.evaluate(() => { const hz = 440 * Math.pow(2, 0.4 / 12); const x = mkVoice(44100, 1.2, () => hz); const o = gbTuneBuffer([x], 44100, { strength: 1, pcs: null }); return `${avgMidi(x, 44100, 0.3, 1).toFixed(2)} → ${avgMidi(o.chans[0], 44100, 0.3, 1).toFixed(2)}・ずれ${o.cents}セント`; });
  r['直す：やさしく（半分だけ）'] = await p.evaluate(() => { const hz = 440 * Math.pow(2, -0.4 / 12); const x = mkVoice(44100, 1.2, () => hz); const o = gbTuneBuffer([x], 44100, { strength: 0.5, pcs: null }); return avgMidi(o.chans[0], 44100, 0.3, 1).toFixed(2); });
  r['直す：曲の音階だけ（ハ長調。ド♯に近い声 → ド か レ）'] = await p.evaluate(() => { const hz = 440 * Math.pow(2, (61.3 - 69) / 12); const x = mkVoice(44100, 1.2, () => hz); const o = gbTuneBuffer([x], 44100, { strength: 1, pcs: new Set([0, 2, 4, 5, 7, 9, 11]) }); return avgMidi(o.chans[0], 44100, 0.3, 1).toFixed(2); });
  r['直す：2つの音（ド+30 → ミ−30）'] = await p.evaluate(() => { const x = mkVoice(44100, 2, (t) => 440 * Math.pow(2, ((t < 1 ? 60.3 : 63.7) - 69) / 12)); const o = gbTuneBuffer([x], 44100, { strength: 1, pcs: null }); return `${avgMidi(o.chans[0], 44100, 0.3, 0.9).toFixed(2)}・${avgMidi(o.chans[0], 44100, 1.3, 1.9).toFixed(2)}`; });
  r['直す：大きさと長さは変わらない・音がこわれない'] = await p.evaluate(() => { const x = mkVoice(44100, 1.2, () => 450); const o = gbTuneBuffer([x], 44100, { strength: 1, pcs: null }).chans[0]; const rms = (a) => { let s = 0; for (let i = 8000; i < a.length - 8000; i++) s += a[i] * a[i]; return Math.sqrt(s / (a.length - 16000)); }; let mx = 0, bad = 0; for (let i = 0; i < o.length; i++) { mx = Math.max(mx, Math.abs(o[i])); if (!Number.isFinite(o[i])) bad++; } return `長さ${o.length === x.length}・大きさ${(rms(o) / rms(x)).toFixed(2)}倍・最大${mx.toFixed(2)}・こわれた所${bad}`; });
  r['直す：声のない所（しずか・雑音）はそのまま'] = await p.evaluate(() => { const n = 44100, x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = (Math.random() * 2 - 1) * 0.05; const o = gbTuneBuffer([x], 44100, { strength: 1, pcs: null }); let d = 0; for (let i = 1000; i < n - 1000; i++) d = Math.max(d, Math.abs(o.chans[0][i] - x[i])); return `声${o.voiced}・ちがい${d.toFixed(3)}`; });
  r['直す：10秒の録音にかかる時間（ミリ秒）'] = await p.evaluate(() => { const x = mkVoice(44100, 10, (t) => 300 + 20 * Math.sin(t * 5)); const t0 = performance.now(); gbTuneBuffer([x], 44100, { strength: 1, pcs: null }); return Math.round(performance.now() - t0); });
  // 録音トラックに入れて、画面から直す
  r['画面から直す'] = await p.evaluate(async () => {
    addAudioLane();
    const L = song.audio[song.audio.length - 1];
    const sr = 44100, x = mkVoice(sr, 1.5, () => 440 * Math.pow(2, 0.35 / 12));
    const pcm = new Int16Array(x.length); for (let i = 0; i < x.length; i++) pcm[i] = Math.round(x[i] * 32767);
    const k = newAudioKey(); await AudioStore.put(k, { sr, pcm, ch: 1 }); rememberBuf(k, bufFromPcm(pcm, sr, 1));
    L.clips = [{ k, b: 0, off: 0, dur: 1.5 }];
    gbTuneOpen();
    const opt = document.querySelector('#gbTnClip').options.length;
    document.querySelector('#dlgTune [data-k="strength"] [data-v="1"]').click();
    document.querySelector('#dlgTune [data-k="scale"] [data-v="all"]').click();
    document.querySelector('#gbTnGo').click();
    await new Promise((res) => setTimeout(res, 1500));
    const c = L.clips[0];
    const after = avgMidi(audioBufs.get(c.k).getChannelData(0), audioBufs.get(c.k).sampleRate, 0.3, 1.2);
    const changed = c.k !== k;
    undo();
    return `えらべる録音${opt}・べつの音になった${changed}・${after.toFixed(2)}・もとにもどす${song.audio[song.audio.length - 1].clips[0].k === k}`;
  });
  // フェードアウト
  r['フェード：はんい（おわりの2小節）'] = await p.evaluate(() => { song.fadeOut = 2; const [a, z] = gbFadeRange(); return `${a}〜${z}・${playStarts()[playStarts().length - 3]}`; });
  r['フェード：書き出した音（おわりの1秒の大きさ ÷ フェードなし）'] = await p.evaluate(async () => {
    const lv = async () => { const buf = await renderSong(null); const d = buf.getChannelData(0), sr = buf.sampleRate; const end = Math.round((0.05 + absSec(playTotal())) * sr); const rms = (a, z) => { let s = 0; for (let i = a; i < z; i++) s += d[i] * d[i]; return Math.sqrt(s / (z - a)); }; return [rms(end - sr, end), rms(sr, sr * 3)]; };
    song.fadeOut = 2; const a = await lv(); delete song.fadeOut; const z = await lv();
    return `おわり${(a[0] / z[0]).toFixed(2)}倍・はじめ${(a[1] / z[1]).toFixed(2)}倍`;
  });
  r['フェード：再生中に音量が下がる'] = await p.evaluate(async () => {
    song.fadeOut = 2; song.bpm = 200; song.tempos = {}; ui.countIn = 0; ui.startTick = barStart(song.bars - 2) + 48; play();
    await new Promise((res) => setTimeout(res, 700));
    const g = player.graph ? player.graph.out.gain.value : null; const f = player.graph && player.graph._fade; stop();
    ui.startTick = 0; play(); await new Promise((res) => setTimeout(res, 300)); const g0 = player.graph.out.gain.value; stop();
    return `${f}・${g != null && g < song.master * 0.8}・はじめは${g0.toFixed(2)}`;
  });
  r['フェード：画面'] = await p.evaluate(() => { delete song.fadeOut; document.querySelector('#btnFade').click(); document.querySelector('#gbFadeSeg [data-v="4"]').click(); const v = song.fadeOut; undo(); document.querySelector('#dlgFade').close(); return `${v}・もどす${song.fadeOut}`; });
  r['フェード：しまっても消えない'] = await p.evaluate(() => { song.fadeOut = 4; const s = JSON.parse(JSON.stringify(song)); loadSong(s); return song.fadeOut; });
  r['エラー'] = errs.join(' / ') || 'なし';
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
