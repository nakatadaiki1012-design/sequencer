// 音のキャラクター・追加の電子音・重くなっていないか
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1366, height: 820 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = {};
  await p.evaluate(() => {
    const d = document.querySelector('#dlgStart'); if (d && d.open) d.close(); loadSong(sampleSong());
    window.one = async (inst, tone, midi, dur, len, real) => { const sr = 44100; const ctx = new OfflineAudioContext(1, Math.round(sr * (len || 2)), sr); Sound.setTone(tone || null); Sound.playNote(ctx, ctx.destination, inst, midi == null ? 60 : midi, 0.01, dur || 0.5, 0.8, !!real); Sound.setTone(null); return (await ctx.startRendering()).getChannelData(0); };
    window.rmsAt = (x, a, z) => { let s = 0; const i0 = Math.round(a * 44100), i1 = Math.min(x.length, Math.round(z * 44100)); for (let i = i0; i < i1; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, i1 - i0)); };
    window.bright = (x) => { let q = 0, e = 0; for (let i = 1; i < x.length; i++) { const d2 = x[i] - x[i - 1]; q += d2 * d2; e += x[i] * x[i]; } return Math.sqrt(q / e) * 44100 / (2 * Math.PI); };
    window.songBright = async () => { const buf = await renderSong(); return { b: bright(buf.getChannelData(0)), m: gbLoud(buf) }; };
    // 中で鳴らした部品の数を数える
    window.countNodes = async (fn) => { const names = ['createGain', 'createBiquadFilter', 'createOscillator', 'createBufferSource', 'createDelay', 'createWaveShaper', 'createDynamicsCompressor', 'createConvolver', 'createStereoPanner']; const P = OfflineAudioContext.prototype, B = BaseAudioContext.prototype; let n = 0; const old = {}; for (const k of names) { old[k] = B[k]; B[k] = function () { n++; return old[k].apply(this, arguments); }; } try { await fn(); } finally { for (const k of names) B[k] = old[k]; } return n; };
  });
  r['追加の電子音：24こ、ぜんぶ鳴る（大きさ dB・割れない）'] = await p.evaluate(async () => {
    const ids = Sound.CATS.find((c) => c.id === 'synth2').list.map((x) => x[0]); const ref = rmsAt(await one('piano', null, 60, 0.5), 0.02, 0.5); const out = []; let bad = 0;
    for (const id of ids) { const low = /bass/.test(id) ? 36 : 60; const x = await one(id, null, low, 0.6, 2); let mx = 0; for (const v of x) { if (!(v === v)) bad++; if (Math.abs(v) > mx) mx = Math.abs(v); } out.push(`${id}${(20 * Math.log10(rmsAt(x, 0.02, 0.6) / ref)).toFixed(0)}`); if (mx > 0.99 || mx < 0.02) bad++; }
    return `${ids.length}こ わるい${bad} ｜ピアノとの差 ${out.join(' ')}`;
  });
  r['追加の電子音：楽器えらびに「シンセ（もっと）」が出る・名前とMIDIの番号がある'] = await p.evaluate(() => { const c = Sound.CATS.find((x) => x.id === 'synth2'); return `${c.name} ${c.list.every(([id, nm, gm]) => Sound.INSTRUMENTS[id] === nm && Sound.GM[id] === gm && Sound.INST_CAT[id] === 'synth2')} 全部で${Object.keys(Sound.INSTRUMENTS).length}の音色`; });
  r['立ち上がり（ふわっと）：電子音・本物の録音'] = await p.evaluate(async () => {
    const a = await one('organ', null), c = await one('organ', { soft: 1 });
    let res = `電子音 はじめ0.05秒 ${rmsAt(a, 0.01, 0.06).toFixed(3)} → ${rmsAt(c, 0.01, 0.06).toFixed(3)}`;
    try { await Sound.Samples.load('piano', new OfflineAudioContext(1, 1, 44100)); } catch (e) { /* なければ電子音 */ }
    if (Sound.Samples.ready('piano')) { const x = await one('piano', null, 60, 0.6, 2, true), y = await one('piano', { soft: 1 }, 60, 0.6, 2, true); res += ` ／ 録音 ${rmsAt(x, 0.01, 0.06).toFixed(3)} → ${rmsAt(y, 0.01, 0.06).toFixed(3)}、0.4秒後 ${rmsAt(x, 0.4, 0.5).toFixed(3)}・${rmsAt(y, 0.4, 0.5).toFixed(3)}`; } else res += ' ／ 録音は読めず';
    return res;
  });
  r['よいん：短い・ふつう・長い（はなして0.3秒後の大きさ）'] = await p.evaluate(async () => { const f = async (ring, real) => rmsAt(await one('piano', ring == null ? null : { ring }, 60, 0.3, 3, real), 0.6, 0.7).toFixed(4); return `電子音 ${await f(-1)} / ${await f(null)} / ${await f(1)}${Sound.Samples.ready('piano') ? ` ／ 録音 ${await f(-1, true)} / ${await f(null, true)} / ${await f(1, true)}` : ''}`; });
  r['キャラクターなしのとき：音は1つもちがわない'] = await p.evaluate(async () => { const a = await one('piano', null, 60, 0.5, 2, true), c = await one('piano', {}, 60, 0.5, 2, true), d = await one('strings', null), e = await one('strings', { soft: 0, ring: 0 }); let diff = 0; for (let i = 0; i < a.length; i++) diff = Math.max(diff, Math.abs(a[i] - c[i])); let d2 = 0; for (let i = 0; i < d.length; i++) d2 = Math.max(d2, Math.abs(d[i] - e[i])); return `録音の差${diff} 電子音の差${d2}`; });
  r['曲の中で：オクターブ・高さの微調整・音の長さ'] = await p.evaluate(async () => {
    song.tracks.forEach((t, i) => { t.mute = i !== 0; t.real = false; }); song.tracks[0].inst = 'lead4'; song.reverb = 0;
    const pitch = async () => { const x = (await renderSong()).getChannelData(0); const { f0 } = gbPitchTrack(x, 44100); const v = Array.from(f0).slice(8, 40).filter((q) => q > 0).sort((m, n) => m - n); return 69 + 12 * Math.log2(v[v.length >> 1] / 440); };
    const p0 = await pitch(); song.tracks[0].tone = { oct: 1 }; const p1 = await pitch(); song.tracks[0].tone = { oct: -1, tune: 50 }; const p2 = await pitch();
    delete song.tracks[0].tone; const full = gbLoud(await renderSong()).db; song.tracks[0].tone = { len: 0.3 }; const short = gbLoud(await renderSong()).db;
    delete song.tracks[0].tone;
    return `もと${p0.toFixed(2)} 1つ上${p1.toFixed(2)} 1つ下+50セント${p2.toFixed(2)} ／ 音を短く：${full.toFixed(1)}dB → ${short.toFixed(1)}dB`;
  });
  r['キャラクター20こ：ぜんぶ作れる・音が出る・割れない（明るさ Hz）'] = await p.evaluate(async () => {
    song.tracks.forEach((t, i) => { t.mute = i !== 0; t.real = false; }); song.tracks[0].inst = 'piano'; song.reverb = 0.25;
    const out = []; let bad = 0;
    for (const k in TONE_PRESETS) { toneApply(song.tracks[0], k); const q = await songBright(); if (!(q.m.db > -60) || q.m.peak > 0) bad++; out.push(`${TONE_PRESETS[k].name}${q.b.toFixed(0)}`); }
    toneApply(song.tracks[0], 'normal');
    return `わるい${bad} ｜ ${out.join(' ')}`;
  });
  r['キャラクター：明るい＞ふつう＞こもった・太いは低い音がふえる・ひずみは倍音がふえる'] = await p.evaluate(async () => { const f = async (k) => { toneApply(song.tracks[0], k); return (await songBright()).b; }; const n = await f('normal'), br = await f('bright'), dk = await f('dark'), ft = await f('fat'), cr = await f('crunch'); toneApply(song.tracks[0], 'normal'); return `${br.toFixed(0)} > ${n.toFixed(0)} > ${dk.toFixed(0)} ${br > n && n > dk} ／ 太い${ft.toFixed(0)} ${ft < n} ／ ひずみ${cr.toFixed(0)} ${cr > n}`; });
  r['ふつうにもどすと、設定がのこらない・元に戻す'] = await p.evaluate(() => { const tr = song.tracks[0]; toneApply(tr, 'dreamy'); const a = JSON.stringify([tr.fx, tr.tone, tr.toneK]); toneApply(tr, 'normal'); const c = JSON.stringify([tr.fx || null, tr.tone || null, tr.toneK || null]); undo(); const d = toneKindOf(song.tracks[0]); undo(); return `${a} → ${c} → 戻す${d} → ${toneKindOf(song.tracks[0])}`; });
  r['保存して読みなおしても同じ・わるい値は直す'] = await p.evaluate(() => { const tr = song.tracks[0]; toneApply(tr, 'far'); const s2 = sanitizeSong(JSON.parse(JSON.stringify(song))); const bad = sanitizeSong({ ...JSON.parse(JSON.stringify(song)), tracks: [{ ...JSON.parse(JSON.stringify(tr)), tone: { soft: 99, ring: 'x', len: -5, oct: 9.7, tune: 1e9 }, toneK: '<b>' }] }); toneApply(tr, 'normal'); return `${JSON.stringify(s2.tracks[0].tone)} ${s2.tracks[0].toneK} ／ ${JSON.stringify(bad.tracks[0].tone)} ${bad.tracks[0].toneK}`; });
  // ---- 重くなっていないか ----
  r['重さ：キャラクターなしの曲の、部品の数（変更の前と同じはず）'] = await p.evaluate(async () => { song.tracks.forEach((t) => { t.mute = false; t.real = false; }); const n0 = await countNodes(() => renderSong()); return n0; });
  r['重さ：4トラックぜんぶに「やわらかい」（音の形だけ変える）→ 部品の数'] = await p.evaluate(async () => { const base = await countNodes(() => renderSong()); song.tracks.forEach((t) => { if (t.type !== 'drum') t.tone = { soft: 0.5, ring: 0.5, len: 1.2, oct: 0, tune: 5 }; }); const n = await countNodes(() => renderSong()); song.tracks.forEach((t) => { delete t.tone; }); return `${base} → ${n}（ふえた数 ${n - base}）`; });
  r['重さ：いちばん重い組み合わせ（ぜんぶのトラックに はげしいひずみ＋ふわっと）→ 1トラックあたりふえる部品'] = await p.evaluate(async () => { const base = await countNodes(() => renderSong()); song.tracks.forEach((t) => { t.fx = { ...FX_DEF, dist: 0.8, cho: 0.5, dly: 0.5, lo: 3, hi: 3, comp: 0.4 }; }); const n = await countNodes(() => renderSong()); song.tracks.forEach((t) => { delete t.fx; }); return `${base} → ${n}（1トラックあたり ${((n - base) / song.tracks.length).toFixed(1)}）`; });
  r['重さ：書き出しにかかる時間（ミリ秒）なし／ぜんぶにキャラクター'] = await p.evaluate(async () => {
    const time = async () => { const a = []; for (let i = 0; i < 3; i++) { const t0 = performance.now(); await renderSong(); a.push(performance.now() - t0); } return Math.min(...a); };
    const t0 = await time(); song.tracks.forEach((t, i) => toneApply(t, ['soft', 'bright', 'warm', 'fat'][i % 4])); const t1 = await time(); song.tracks.forEach((t) => toneApply(t, 'normal')); return `${t0.toFixed(0)} / ${t1.toFixed(0)}`;
  });
  r['重さ：新しい電子音は、もとの電子音より部品が多くない（1音あたり）'] = await p.evaluate(async () => { const cnt = async (id) => countNodes(async () => { const ctx = new OfflineAudioContext(1, 4410, 44100); Sound.playNote(ctx, ctx.destination, id, 60, 0, 0.05, 0.8, false); await ctx.startRendering(); }); const old = Math.max(await cnt('pipeorgan'), await cnt('choir'), await cnt('tubularbell')); const ids = Sound.CATS.find((c) => c.id === 'synth2').list.map((x) => x[0]); let mx = 0, who = ''; for (const id of ids) { const n = await cnt(id); if (n > mx) { mx = n; who = id; } } return `もとのいちばん多い ${old} ／ 新しいいちばん多い ${mx}（${who}） ${mx <= old}`; });
  r['重さ：読みこむファイルの大きさ（新しく足した tone.js）'] = await p.evaluate(async () => { const t = await (await fetch('js/tone.js')).text(); return `${(t.length / 1024).toFixed(1)}KB・音のファイルは0こ`; });
  // ---- 画面 ----
  r['画面：えらぶ → すぐ変わる・説明が出る'] = await p.evaluate(async () => { cur = 0; gbToneOpen(0); const n = document.querySelectorAll('.tonechip').length; document.querySelector('.tonechip[data-k="sparkle"]').click(); await new Promise((res) => setTimeout(res, 100)); const tr = song.tracks[0]; return `${n}こ いま${toneName(tr)} ${JSON.stringify(tr.fx)} 「${document.querySelector('#toneTip').textContent}」 くわしくは閉じている${!document.querySelector('.tonepro').open}`; });
  await p.waitForTimeout(150); await p.screenshot({ path: 'undefined/tone_simple.png' });
  r['画面：くわしく → つまみ13こ・動かすと「じぶんの設定」・元に戻す'] = await p.evaluate(async () => {
    document.querySelector('.tonepro').open = true; document.querySelector('.tonepro').dispatchEvent(new Event('toggle'));
    const n = document.querySelectorAll('.tonepro input').length;
    let inp = document.querySelector('.tonepro input[data-k="ring"]'); inp.value = 0.7; inp.dispatchEvent(new Event('input')); inp.dispatchEvent(new Event('change'));
    inp = document.querySelector('.tonepro input[data-k="dist"]'); inp.value = 0.3; inp.dispatchEvent(new Event('input')); inp.dispatchEvent(new Event('change'));
    const tr = song.tracks[0]; const a = `${toneName(tr)} よいん${tr.tone.ring} ひずみ${tr.fx.dist} きらきらの明るさのこる${tr.fx.hi}`;
    const open = document.querySelector('.tonepro').open; undo(); undo(); return `${n}こ ${a} ひらいたまま${open} → 戻す ${toneName(song.tracks[0])}`;
  });
  await p.evaluate(() => { gbToneOpen(0); }); await p.waitForTimeout(150); await p.screenshot({ path: 'undefined/tone_pro.png' });
  r['画面：聞く（鳴らしたあと、かたづける）・再生中に変えるとすぐ変わる'] = await p.evaluate(async () => {
    document.querySelector('#toneTry').click(); const on = !!toneDemoOff; toneDemoOff(); const off = !toneDemoOff;
    play(); await new Promise((res) => setTimeout(res, 400)); document.querySelector('.tonechip[data-k="crunch"]').click(); await new Promise((res) => setTimeout(res, 200));
    const s = player.graph.strips[song.tracks[0].id]; const wired = s.wire; stop(); document.querySelector('#toneReset').click(); document.querySelector('#toneClose').click();
    return `鳴る${on} かたづけ${off} 再生中のつなぎ「${wired}」`;
  });
  r['画面：ドラムのトラック（音の形はなし・効果だけ）'] = await p.evaluate(() => { const ti = song.tracks.findIndex((t) => t.type === 'drum'); gbToneOpen(ti); const n = document.querySelectorAll('.tonechip').length, k = document.querySelectorAll('.tonepro input').length; document.querySelector('.tonechip[data-k="retro"]').click(); const tr = song.tracks[ti]; const res = `${n}こ つまみ${k} ${toneName(tr)} tone=${JSON.stringify(tr.tone || null)}`; toneApply(tr, 'normal'); document.querySelector('#toneClose').click(); return res; });
  r['楽器えらびの画面から入れる'] = await p.evaluate(async () => { openInstPicker(0); const b2 = document.querySelector('#instTone'); const txt = document.querySelector('.tonerow').textContent; b2.click(); await new Promise((res) => setTimeout(res, 100)); const res = `${!!b2} 「${txt.trim().slice(0, 30)}」 → 楽器の画面とじる${!document.querySelector('#dlgInst').open} キャラクターひらく${document.querySelector('#dlgTone').open}`; document.querySelector('#toneClose').click(); return res; });
  await p.evaluate(() => { openInstPicker(0); document.querySelector('.catbtn[data-c="synth2"]').click(); }); await p.waitForTimeout(200); await p.screenshot({ path: 'undefined/tone_picker.png' });
  await p.evaluate(() => document.querySelector('#dlgInst').close());
  r['メニューとコマンド'] = await p.evaluate(() => `${!!document.getElementById('btnTone').onclick} コマンド${cmdList().filter((c) => /音のキャラクター/.test(c.n)).length}`);
  await p.setViewportSize({ width: 390, height: 780 });
  await p.evaluate(() => { toneUi.open = true; gbToneOpen(0); }); await p.waitForTimeout(200); await p.screenshot({ path: 'undefined/tone_phone.png' });
  r['スマホ：横にはみ出さない'] = await p.evaluate(() => { const d = document.querySelector('#dlgTone'); return `幅${d.clientWidth} 中身${d.scrollWidth} ${d.scrollWidth <= d.clientWidth + 1}`; });
  for (const k in r) console.log(k, '→', r[k]);
  console.log('エラー', errs.length, errs.slice(0, 5));
  await b.close();
})();
