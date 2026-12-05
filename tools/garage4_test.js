// じぶんのシンセ・アルペジエーター・耳のトレーニング・テンポ
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1366, height: 820 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = {};
  await p.evaluate(() => {
    const d = document.querySelector('#dlgStart'); if (d && d.open) d.close(); loadSong(sampleSong());
    // シンセの音を、中で鳴らして波にする
    window.synRender = async (P, midi, dur, len) => { const sr = 44100; const ctx = new OfflineAudioContext(1, Math.round(sr * (len || 2)), sr); synPlay(ctx, ctx.destination, synClean(P), midi, 0.01, dur, 0.9); const buf = await ctx.startRendering(); return buf.getChannelData(0); };
    window.rmsAt = (x, a, z) => { let s = 0; const i0 = Math.round(a * 44100), i1 = Math.round(z * 44100); for (let i = i0; i < i1; i++) s += x[i] * x[i]; return Math.sqrt(s / (i1 - i0)); };
    window.bright = (x, a, z) => { let q = 0, e = 0; const i0 = Math.round(a * 44100), i1 = Math.round(z * 44100); for (let i = i0 + 1; i < i1; i++) { const d2 = x[i] - x[i - 1]; q += d2 * d2; e += x[i] * x[i]; } return Math.sqrt(q / e) * 44100 / (2 * Math.PI); };
  });
  r['シンセ：形ぜんぶ鳴る（大きさ・割れない）'] = await p.evaluate(async () => { const out = []; for (const k in SYN_PRESETS) { const x = await synRender(SYN_PRESETS[k].p, 60, 0.8, 3); let mx = 0, bad = 0; for (const v of x) { if (!(v === v)) bad++; if (Math.abs(v) > mx) mx = Math.abs(v); } out.push(`${SYN_PRESETS[k].name}${mx.toFixed(2)}${bad ? '×' : ''}`); } return out.join(' '); });
  r['シンセ：明るさのつまみ（こもる → キラキラ）'] = await p.evaluate(async () => { const a = bright(await synRender({ ...SYN_DEF, cut: 300, env: 0 }, 60, 1), 0.3, 0.9), c = bright(await synRender({ ...SYN_DEF, cut: 8000, env: 0 }, 60, 1), 0.3, 0.9); return `${a.toFixed(0)}Hz → ${c.toFixed(0)}Hz ${c > a * 2}`; });
  r['シンセ：立ち上がり・よいん・のばしたときの大きさ'] = await p.evaluate(async () => {
    const fast = await synRender({ ...SYN_DEF, a: 0.005 }, 60, 1), slow = await synRender({ ...SYN_DEF, a: 1 }, 60, 1.5);
    const shortR = await synRender({ ...SYN_DEF, r: 0.03 }, 60, 0.5), longR = await synRender({ ...SYN_DEF, r: 2 }, 60, 0.5, 4);
    const s0 = await synRender({ ...SYN_DEF, s: 0, d: 0.1 }, 60, 1.5), s1 = await synRender({ ...SYN_DEF, s: 1 }, 60, 1.5);
    return `はじめ0.1秒 すぐ${rmsAt(fast, 0.02, 0.12).toFixed(3)}/ゆっくり${rmsAt(slow, 0.02, 0.12).toFixed(3)} ・ はなして0.3秒後 短${rmsAt(shortR, 0.8, 0.9).toFixed(4)}/長${rmsAt(longR, 0.8, 0.9).toFixed(3)} ・ のばし1秒後 消える${rmsAt(s0, 1, 1.3).toFixed(4)}/そのまま${rmsAt(s1, 1, 1.3).toFixed(3)}`;
  });
  r['シンセ：高さが正しい（ラ＝440Hz）・低い音を足すと1オクターブ下が入る'] = await p.evaluate(async () => { const x = await synRender({ ...SYN_DEF, wave: 'sine', voices: 1, det: 0, sub: 0, cut: 12000, env: 0, vib: 0 }, 69, 1); const { f0 } = gbPitchTrack(x, 44100); const v = Array.from(f0).filter((q) => q > 0); const y = await synRender({ ...SYN_DEF, wave: 'sine', voices: 1, det: 0, sub: 1, cut: 12000, env: 0, vib: 0 }, 69, 1); const f2 = Array.from(gbPitchTrack(y, 44100).f0).filter((q) => q > 0); return `${v[v.length >> 1].toFixed(1)}Hz / 足す ${f2[f2.length >> 1].toFixed(1)}Hz`; });
  r['シンセ：画面（形をえらぶ・つまみ・楽器にする・元に戻す）'] = await p.evaluate(() => {
    cur = 0; renderTracks(); gbSynthOpen();
    document.querySelector('#synPre [data-v="pad"]').click();
    const a = song.synth.a;
    const inp = document.querySelector('.synk input[data-k="cut"]'); inp.value = 1; inp.dispatchEvent(new Event('input')); inp.dispatchEvent(new Event('change'));
    const cut = Math.round(song.synth.cut);
    document.querySelector('#synUse').click(); const inst = song.tracks[0].inst;
    undo(); const inst2 = song.tracks[0].inst; undo(); const cut2 = Math.round(song.synth.cut);
    redo(); redo();
    return `立ち上がり${a} 明るさ${cut} 楽器${inst} → 戻す${inst2}・明るさ${cut2} つまみ${document.querySelectorAll('.synk').length}こ`;
  });
  await p.waitForTimeout(200); await p.screenshot({ path: 'undefined/synth.png' });
  r['シンセ：曲の中で鳴る（書き出し）・保存して読みなおしても同じ音'] = await p.evaluate(async () => {
    document.querySelector('#synClose').click();
    song.tracks.forEach((t, i) => { t.mute = i !== 0; });
    const m = gbLoud(await renderSong());
    const s2 = sanitizeSong(JSON.parse(JSON.stringify(song)));
    const bad = sanitizeSong({ ...JSON.parse(JSON.stringify(song)), synth: { wave: 'x<', cut: 'abc', res: 9e9 } });
    song.tracks.forEach((t) => { t.mute = false; });
    return `${m.db.toFixed(1)}dB 楽器${s2.tracks[0].inst} 同じ${JSON.stringify(synClean(s2.synth)) === JSON.stringify(synOf())} わるい値→${JSON.stringify(synClean(bad.synth)).slice(0, 60)}`;
  });
  r['シンセ：ふつうの再生でも鳴る・ほかの楽器はそのまま'] = await p.evaluate(async () => { play(); await new Promise((res) => setTimeout(res, 500)); const on = player.on; stop(); const ctx = ensureAudio(); Sound.playNote(ctx, previewOut, 'piano', 60, ctx.currentTime, 0.2, 0.5, true); return on; });
  // ---- アルペジエーター ----
  r['アルペジオ：動き方（C の和音・2オクターブ）'] = await p.evaluate(() => { const t = arTones({ r: 0, q: 'M' }, 2); const rnd = gbRng(1); return `音${t.join(',')} ／ 上${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => arPick(t, 'up', i, rnd)).join(' ')} ／ 下${[0, 1, 2].map((i) => arPick(t, 'down', i, rnd)).join(' ')} ／ 上下${Array.from({ length: 14 }, (_, i) => arPick(t, 'updown', i, rnd)).join(' ')}`; });
  r['アルペジオ：曲のコードに合わせる（ぜんぶコードの音・こまかさ・小節からはみ出さない）'] = await p.evaluate(() => {
    const out = [];
    for (const rate of [48, 24, 16, 12]) for (const dir of ['up', 'random']) { const ns = arNotes({ ...gbAr, rate, dir, oct: 2, gate: 0.8 }); let bad = 0; for (const n of ns) { const bb = barOf(n.s); const c = gbChordAt(bb, n.s - barStart(bb)); if (!CHORD_Q[c.q].iv.some((v) => (c.r + v) % 12 === n.p % 12)) bad++; } out.push(`${rate}/${dir}:${ns.length}音 はずれ${bad} はみ出し${ns.filter((n) => n.s + n.l > totalTicks()).length}`); }
    return out.join(' | ');
  });
  r['アルペジオ：コードが変わると下からはじめる'] = await p.evaluate(() => { const ns = arNotes({ ...gbAr, rate: 24, dir: 'up', oct: 1 }); const b1 = barStart(1); const f = ns.find((n) => n.s === b1); const c = gbChordAt(1, 0); return `${chordName(c)} のはじめの音${f.p % 12}（ルート${c.r}）`; });
  r['アルペジオ：画面（コードをおすと鳴る・変える・止まる）'] = await p.evaluate(async () => {
    gbArpOpen(); const bs = document.querySelectorAll('.arch [data-i]');
    bs[0].click(); await new Promise((res) => setTimeout(res, 300)); const a = `${!!gbAr.timer}/${gbAr.i > 0}`;
    bs[3].click(); const c = chordName(gbAr.chord); await new Promise((res) => setTimeout(res, 150));
    document.querySelector('#dlgArp').dispatchEvent(new KeyboardEvent('keydown', { key: '4', bubbles: true })); const off = !gbAr.timer;
    return `鳴る${a} コード${bs.length}こ 変える→${c} もう一度おすと止まる${off}`;
  });
  await p.screenshot({ path: 'undefined/arp.png' });
  r['アルペジオ：曲に入れる → トラック・もう一度で入れかえ・シンセでも・とじると止まる'] = await p.evaluate(async () => {
    const n0 = song.tracks.length;
    document.querySelector('#dlgArp [data-k="rate"] [data-v="12"]').click(); document.querySelector('#dlgArp [data-k="dir"] [data-v="updown"]').click();
    document.querySelector('#arOk').click(); const tr = song.tracks[song.tracks.length - 1]; const n1 = song.tracks.length, cnt = tr.notes.length;
    gbArpOpen(); document.querySelector('#dlgArp [data-k="inst"] [data-v="mysynth"]').click(); document.querySelector('#dlgArp [data-k="rate"] [data-v="24"]').click();
    document.querySelectorAll('.arch [data-i]')[1].click(); document.querySelector('#arOk').click();
    const t2 = song.tracks.find((t) => t.gbBand === 'arp');
    return `${n0}→${n1}「${tr.name}」${cnt}音 → 入れかえ${song.tracks.length}・${t2.notes.length}音・${t2.inst} 止まる${!gbAr.timer}`;
  });
  // ---- 耳のトレーニング ----
  r['耳：問題の作り（どのレベルも答えが正しい）'] = await p.evaluate(() => {
    const rnd = gbRng(5); const out = [];
    for (const L of EAR_LEVELS) { let ok = 0; const seen = new Set(); for (let i = 0; i < 200; i++) { const q = earMake(L, rnd, null); seen.add(q.ans); const s = q.seq; let good;
      if (L.kind === 'hl') good = (s[1][2][0] > s[0][2][0]) === (q.ans === 0) && s[1][2][0] !== s[0][2][0];
      else if (L.kind === 'note') good = s[0][2][0] === 60 && s[1][2][0] - 60 === EAR_MAJ[L.degs[q.ans]];
      else if (L.kind === 'chord') good = JSON.stringify(s[0][2].map((x) => x - s[0][2][0])) === JSON.stringify(CHORD_Q[L.qs[q.ans]].iv);
      else good = s[1][2][0] - s[0][2][0] === L.ivs[q.ans];
      if (good) ok++; } out.push(`${L.name}:${ok}/200 答え${seen.size}種類`); }
    return out.join(' | ');
  });
  r['耳：画面（正解 → つぎへ・まちがい → 正しい答えを見せる）'] = await p.evaluate(async () => {
    gbEarOpen(); document.querySelector('#earLv [data-v="1"]').click();
    const q1 = ear.q; document.querySelectorAll('.earb')[q1.ans].click(); const m1 = document.querySelector('.earmsg').textContent;
    await new Promise((res) => setTimeout(res, 1100)); const moved = ear.n === 2 && ear.picked === -1;
    const wrong = (ear.q.ans + 1) % 3; document.querySelector('#dlgEar').dispatchEvent(new KeyboardEvent('keydown', { key: String(wrong + 1), bubbles: true })); const m2 = document.querySelector('.earmsg').textContent; const cls = [...document.querySelectorAll('.earb')].map((x) => (x.classList.contains('ok') ? 'o' : x.classList.contains('ng') ? 'x' : '-')).join('');
    return `${m1} → つぎへ${moved} → ${m2} ${cls} 正解${ear.ok} れんぞく${ear.streak}`;
  });
  await p.screenshot({ path: 'undefined/ear.png' });
  r['耳：10問でおわり・結果とベスト記録'] = await p.evaluate(async () => {
    clearTimeout(ear.timer); earStart(0);
    for (let i = 0; i < 10; i++) { earAnswer(ear.q.ans); clearTimeout(ear.timer); earNext(); }
    const t = document.querySelector('.earres').textContent.replace(/\s+/g, ' ').slice(0, 50); const best = earBest().hl;
    const up = !!document.querySelector('#earUp'); document.querySelector('#earUp').click(); const lv = ear.lv; document.querySelector('#earClose').click();
    return `${t} ベスト${best} つぎのレベルへ${up}→${lv}`;
  });
  // ---- テンポ ----
  r['テンポ：たたく（0.5秒ごと＝120、0.6秒＝100、1回ずれても平気、間があくとやりなおし）'] = await p.evaluate(() => {
    const run = (iv, n, jit) => { tap.times = []; let t = 1000, v = 0; for (let i = 0; i < n; i++) { v = tapHit(t + (i === 3 && jit ? jit : 0)); t += iv; } return v; };
    const a = run(500, 6), c = run(600, 8), d = run(500, 8, 90), two = run(500, 2);
    tap.times = []; tapHit(0); tapHit(500); tapHit(1000); const e = tapHit(5000);
    return `${a} / ${c} / ずれあり${d} / 2回だけ${two} / 間があく${e}`;
  });
  r['テンポ：画面（たたく → この速さにする → 元に戻す）'] = await p.evaluate(async () => {
    const b0 = song.bpm; gbTapOpen();
    for (let i = 0; i < 5; i++) { document.querySelector('#tapBtn').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await new Promise((res) => setTimeout(res, 400)); }
    const shown = tap.bpm; document.querySelector('#tapUse').click(); const b1 = song.bpm, ui1 = document.querySelector('#bpmNum') ? document.querySelector('#bpmNum').value : '-';
    undo(); return `はじめ${b0} たたいた${shown} → 曲${b1}（画面${ui1}） → 戻す${song.bpm}`;
  });
  await p.screenshot({ path: 'undefined/tap.png' });
  r['速さを調べる：カチカチの音（90・120・128・150）'] = await p.evaluate(() => {
    const sr = 22050; const mk = (bpm, sec) => { const x = new Float32Array(sr * sec); const iv = 60 / bpm; for (let k = 0; k * iv < sec; k++) { const o = Math.round(k * iv * sr); for (let i = 0; i < 800 && o + i < x.length; i++) x[o + i] += Math.sin(i * 0.5) * Math.exp(-i / 150) * (k % 4 ? 0.5 : 0.9); } return x; };
    return [90, 120, 128, 150].map((v) => { const q = bpmDetect(mk(v, 20), sr); return `${v}→${q ? q.bpm : '×'}`; }).join(' ');
  });
  r['速さを調べる：ドラムのパターン（8分のハイハット入り 100）・音のない録音・短すぎる録音'] = await p.evaluate(() => {
    const sr = 22050, bpm = 100, sec = 20; const x = new Float32Array(sr * sec); const e8 = 30 / bpm;
    for (let k = 0; k * e8 < sec; k++) { const o = Math.round(k * e8 * sr); const kick = k % 4 === 0, sn = k % 4 === 2; for (let i = 0; i < 1500 && o + i < x.length; i++) x[o + i] += (Math.random() * 2 - 1) * Math.exp(-i / 60) * 0.25 + (kick ? Math.sin(i * 0.03) * Math.exp(-i / 400) * 0.9 : 0) + (sn ? (Math.random() * 2 - 1) * Math.exp(-i / 300) * 0.6 : 0); }
    const q = bpmDetect(x, sr); return `${q.bpm}（たしかさ${q.sure.toFixed(2)}） しずか${bpmDetect(new Float32Array(sr * 10), sr)} 短い${bpmDetect(new Float32Array(sr), sr)}`;
  });
  r['速さを調べる：画面（録音をえらぶ → 調べる → その速さにする）'] = await p.evaluate(async () => {
    const sr = 22050, sec = 12, x = new Float32Array(sr * sec); for (let k = 0; k * 0.4 < sec; k++) { const o = Math.round(k * 0.4 * sr); for (let i = 0; i < 800; i++) x[o + i] = Math.sin(i * 0.5) * Math.exp(-i / 150) * 0.8; }
    addAudioLane(); const L = song.audio[song.audio.length - 1]; const pcm = new Int16Array(x.length); for (let i = 0; i < x.length; i++) pcm[i] = Math.round(x[i] * 32767);
    const k = newAudioKey(); await AudioStore.put(k, { sr, pcm, ch: 1 }); rememberBuf(k, bufFromPcm(pcm, sr, 1)); L.clips = [{ k, b: 0, off: 0, dur: sec }];
    gbTapOpen(); document.querySelector('#tapFind').click();
    for (let i = 0; i < 50 && !tap.found; i++) await new Promise((res) => setTimeout(res, 100));
    const t = document.querySelector('#tapMsg').textContent.slice(0, 40); document.querySelector('#tapUse2').click(); const v = song.bpm; document.querySelector('#tapClose').click();
    return `${t} → 曲の速さ${v}`;
  });
  r['メニューとコマンド'] = await p.evaluate(() => `${['btnHarm', 'btnVoiceFx', 'btnSynth', 'btnArp', 'btnEar', 'btnTap'].map((id) => !!(document.getElementById(id) && document.getElementById(id).onclick)).join('/')} コマンド${cmdList().filter((c) => /ハモリ|声を変える|シンセ：|アルペジエーター|耳のトレーニング|テンポをたたいて/.test(c.n)).length}`);
  await p.setViewportSize({ width: 390, height: 780 });
  await p.evaluate(() => gbSynthOpen()); await p.waitForTimeout(200); await p.screenshot({ path: 'undefined/synth_phone.png' });
  r['スマホ：シンセの画面が横にはみ出さない'] = await p.evaluate(() => { const d = document.querySelector('#dlgSynth'); const rc = d.getBoundingClientRect(); return `幅${rc.width.toFixed(0)} 中身${d.scrollWidth} ${d.scrollWidth <= d.clientWidth + 1}`; });
  for (const k in r) console.log(k, '→', r[k]);
  console.log('エラー', errs.length, errs.slice(0, 5));
  await b.close();
})();
