// ハモリ・声を変える
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1366, height: 820 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = {};
  await p.evaluate(() => {
    const d = document.querySelector('#dlgStart'); if (d && d.open) d.close(); loadSong(sampleSong());
    // 声のような音（倍音と、声らしい山＝フォルマントつき）
    window.mkVoice = (sr, sec, midiAt) => { const n = Math.round(sr * sec), x = new Float32Array(n); let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr; const hz = 440 * Math.pow(2, (midiAt(t) - 69) / 12); ph += (2 * Math.PI * hz) / sr; const env = Math.min(1, t * 30, (sec - t) * 30); let s = 0; for (let h = 1; h <= 12; h++) { const f = hz * h; const fm = Math.exp(-((f - 700) ** 2) / 180000) + 0.6 * Math.exp(-((f - 1800) ** 2) / 300000) + 0.08; s += Math.sin(ph * h) * fm / h; } x[i] = s * 0.35 * env; } return x; };
    window.avgMidi = (x, sr, a, z) => { const { f0, hopSec } = gbPitchTrack(x, sr); const w = []; for (let f = Math.round(a / hopSec); f < Math.min(f0.length, Math.round(z / hopSec)); f++) if (f0[f] > 0) w.push(69 + 12 * Math.log2(f0[f] / 440)); w.sort((p2, q) => p2 - q); return w.length ? w[w.length >> 1] : 0; };
    window.rms = (x) => { let s = 0; for (const v of x) s += v * v; return Math.sqrt(s / x.length); };
    // 明るさ（声の山の高さの目安）：重心の周波数
    window.bright = (x, sr) => { let a = 0, d = 0; for (let i = 1; i < x.length; i++) { const q = x[i] - x[i - 1]; d += q * q; a += x[i] * x[i]; } return Math.sqrt(d / a) * sr / (2 * Math.PI); };
    window.putClip = async (x, sr, bar) => { if (!song.audio || !song.audio.length) addAudioLane(); const L = song.audio[0]; const pcm = new Int16Array(x.length); for (let i = 0; i < x.length; i++) pcm[i] = Math.round(x[i] * 32767); const k = newAudioKey(); await AudioStore.put(k, { sr, pcm, ch: 1 }); rememberBuf(k, bufFromPcm(pcm, sr, 1)); L.clips = [{ k, b: bar || 0, off: 0, dur: x.length / sr }]; return k; };
  });
  // ハ長調。ド ミ ソ ラ を歌う
  r['ハモリ：3度上（ド→ミ、ミ→ソ、ソ→シ、ラ→ド）'] = await p.evaluate(() => { const sr = 44100; const x = mkVoice(sr, 4, (t) => [60, 64, 67, 69][Math.min(3, Math.floor(t))]); const o = vxHarmony([x], sr, { kind: 'up3' }); window.hx = x; return [0, 1, 2, 3].map((i) => avgMidi(o.chans[0], sr, i + 0.25, i + 0.8).toFixed(2)).join(' '); });
  r['ハモリ：3度下（ド→ラ、ミ→ド、ソ→ミ、ラ→ファ）'] = await p.evaluate(() => { const sr = 44100; const o = vxHarmony([hx], sr, { kind: 'down3' }); return [0, 1, 2, 3].map((i) => avgMidi(o.chans[0], sr, i + 0.25, i + 0.8).toFixed(2)).join(' '); });
  r['ハモリ：1オクターブ下・5度上・6度下'] = await p.evaluate(() => { const sr = 44100; return ['oct', 'up5', 'down6'].map((k) => avgMidi(vxHarmony([hx], sr, { kind: k }).chans[0], sr, 0.25, 0.8).toFixed(2)).join(' '); });
  r['ハモリ：コードに合わせる（G のコードでド→3度上はミ…コードの音でないので レ か ソ へ）'] = await p.evaluate(() => { const sr = 44100; const o = vxHarmony([hx], sr, { kind: 'up3', chord: true, chordAt: () => ({ r: 7, q: 'M' }) }); return [0, 1, 2, 3].map((i) => avgMidi(o.chans[0], sr, i + 0.25, i + 0.8).toFixed(1)).join(' '); });
  r['ハモリ：少し低く歌った声（ド−30セント）でも、音階の音にハモる・歌のゆれはのこる'] = await p.evaluate(() => { const sr = 44100; const x = mkVoice(sr, 1.5, (t) => 59.7 + 0.3 * Math.sin(t * 35)); const o = vxHarmony([x], sr, { kind: 'up3' }); const { f0 } = gbPitchTrack(o.chans[0], sr); const m = Array.from(f0).filter((v) => v > 0).map((v) => 69 + 12 * Math.log2(v / 440)).slice(20, 120); return `${avgMidi(o.chans[0], sr, 0.3, 1.2).toFixed(2)} ゆれ幅${(Math.max(...m) - Math.min(...m)).toFixed(2)}`; });
  r['ハモリ：長さ・大きさは同じ／声のない所は変えない'] = await p.evaluate(() => { const sr = 44100; const o = vxHarmony([hx], sr, { kind: 'up3' }); const z = new Float32Array(sr); const o2 = vxHarmony([z], sr, { kind: 'up3' }); return `${o.chans[0].length === hx.length} ${(rms(o.chans[0]) / rms(hx)).toFixed(2)}倍 声なし${o2.voiced}`; });
  r['画面：ハモリを作る → 「ハモリ」トラックに同じ場所で入る'] = await p.evaluate(async () => {
    const sr = 44100; await putClip(hx, sr, 2);
    vxHarmOpen(); document.querySelector('#vxHKind [data-v="down3"]').click();
    document.querySelector('#vxHGo').click();
    for (let i = 0; i < 60 && song.audio.length < 2; i++) await new Promise((res) => setTimeout(res, 100));
    const L = song.audio[1]; const c = L && L.clips[0]; if (!c) return 'できない';
    const m = avgMidi(audioBufs.get(c.k).getChannelData(0), sr, 0.25, 0.8);
    return `${song.audio.length}トラック「${L.name}」音量${L.vol} 小節${c.b + 1} 高さ${m.toFixed(2)} 画面とじた${!document.querySelector('#dlgHarm').open}`;
  });
  r['画面：もう一度作ると入れかえ（ふえない）・元に戻す'] = await p.evaluate(async () => {
    vxHarmOpen(); document.querySelector('#vxHKind [data-v="up3"]').click(); const k0 = song.audio[1].clips[0].k; document.querySelector('#vxHGo').click();
    for (let i = 0; i < 60 && song.audio[1].clips[0].k === k0; i++) await new Promise((res) => setTimeout(res, 100));
    const n = `${song.audio.length}トラック・${song.audio[1].clips.length}こ`; undo(); undo();
    return `${n} → 戻す${song.audio.length}トラック`;
  });
  r['画面：ためしに聞く'] = await p.evaluate(async () => { vxHarmOpen(); document.querySelector('#vxHTry').click(); for (let i = 0; i < 60 && !vxSrc; i++) await new Promise((res) => setTimeout(res, 100)); const on = !!vxSrc; document.querySelector('#vxHClose').click(); await new Promise((res) => setTimeout(res, 100)); return `鳴る${on} とじると止まる${!vxSrc}`; });
  await p.evaluate(() => vxHarmOpen()); await p.screenshot({ path: 'undefined/harmony.png' }); await p.evaluate(() => document.querySelector('#vxHClose').click());
  // 声を変える
  r['声：高い声（+5）・低い声（−5）：高さだけ変わる（明るさはほぼ同じ）'] = await p.evaluate(() => { const sr = 44100; const x = mkVoice(sr, 1.5, () => 60); window.vx0 = x; const b0 = bright(x, sr); return ['high', 'low'].map((k) => { const y = vxVoiceFx([x], sr, k)[0]; return `${k} ${avgMidi(y, sr, 0.3, 1.2).toFixed(2)} 明るさ${(bright(y, sr) / b0).toFixed(2)}倍 長さ${y.length === x.length}`; }).join(' / '); });
  r['声：リス・巨人：高さも声の太さも変わる・長さは同じ'] = await p.evaluate(() => { const sr = 44100; const b0 = bright(vx0, sr); return ['chip', 'giant'].map((k) => { const y = vxVoiceFx([vx0], sr, k)[0]; return `${k} ${avgMidi(y, sr, 0.3, 1.2).toFixed(2)} 明るさ${(bright(y, sr) / b0).toFixed(2)}倍 長さ${y.length === vx0.length} 大きさ${(rms(y) / rms(vx0)).toFixed(2)}`; }).join(' / '); });
  r['声：ロボット（高さが動く歌 → ずっと同じ高さ）'] = await p.evaluate(() => { const sr = 44100; const x = mkVoice(sr, 3, (t) => [60, 64, 67][Math.min(2, Math.floor(t))]); const y = vxVoiceFx([x], sr, 'robot')[0]; return [0, 1, 2].map((i) => avgMidi(y, sr, i + 0.25, i + 0.8).toFixed(1)).join(' '); });
  r['声：電話（低い音と高い音がへる）・やまびこ（0.32秒あとに返ってくる）'] = await p.evaluate(() => { const sr = 44100; const tone = (hz) => { const x = new Float32Array(sr / 2); for (let i = 0; i < x.length; i++) x[i] = 0.2 * Math.sin((2 * Math.PI * hz * i) / sr); return x; }; const g = (hz) => (rms(vxVoiceFx([tone(hz)], sr, 'phone')[0]) / rms(tone(hz))).toFixed(2); const imp = new Float32Array(sr); imp[100] = 1; const e = vxVoiceFx([imp], sr, 'echo')[0]; const d = Math.round(sr * 0.32); return `80Hz ${g(80)} / 1000Hz ${g(1000)} / 8000Hz ${g(8000)} ／ やまびこ ${e[100].toFixed(2)} → ${e[100 + d].toFixed(2)} → ${e[100 + 2 * d].toFixed(2)}`; });
  r['声：音がこわれない（どれも割れない・NaN なし）'] = await p.evaluate(() => { const sr = 44100; return Object.keys(VX_FX).map((k) => { const y = vxVoiceFx([vx0], sr, k)[0]; let mx = 0, bad = 0; for (const v of y) { if (!(v === v)) bad++; if (Math.abs(v) > mx) mx = Math.abs(v); } return `${k}:${mx.toFixed(2)}${bad ? '×' : ''}`; }).join(' '); });
  r['画面：声を変える → 録音が入れかわる → 元に戻す'] = await p.evaluate(async () => {
    const sr = 44100; const k = await putClip(vx0, sr, 0);
    vxFxOpen(); document.querySelector('#vxFKind [data-v="chip"]').click(); document.querySelector('#vxFGo').click();
    for (let i = 0; i < 60 && song.audio[0].clips[0].k === k; i++) await new Promise((res) => setTimeout(res, 100));
    const c = song.audio[0].clips[0]; const m = avgMidi(audioBufs.get(c.k).getChannelData(0), sr, 0.3, 1.2); undo();
    return `変わった${c.k !== k} 高さ${m.toFixed(2)} 戻す${song.audio[0].clips[0].k === k}`;
  });
  await p.evaluate(() => vxFxOpen()); await p.screenshot({ path: 'undefined/voicefx.png' });
  r['画面：ためしに聞く（8秒まで）'] = await p.evaluate(async () => { document.querySelector('#vxFTry').click(); for (let i = 0; i < 60 && !vxSrc; i++) await new Promise((res) => setTimeout(res, 100)); const on = !!vxSrc; document.querySelector('#vxFClose').click(); await new Promise((res) => setTimeout(res, 100)); return `鳴る${on} とじると止まる${!vxSrc}`; });
  r['速さ：30秒の録音（ミリ秒）ハモリ／リス'] = await p.evaluate(() => { const sr = 44100; const x = mkVoice(sr, 30, (t) => 60 + (Math.floor(t) % 5)); let t0 = performance.now(); vxHarmony([x], sr, { kind: 'up3' }); const a = performance.now() - t0; t0 = performance.now(); vxVoiceFx([x], sr, 'chip'); return `${a.toFixed(0)} / ${(performance.now() - t0).toFixed(0)}`; });
  r['録音がないとき'] = await p.evaluate(() => { loadSong(newSong()); vxHarmOpen(); vxFxOpen(); return `${!document.querySelector('#dlgHarm').open}/${!document.querySelector('#dlgVoiceFx').open}`; });
  for (const k in r) console.log(k, '→', r[k]);
  console.log('エラー', errs.length, errs.slice(0, 5));
  await b.close();
})();
