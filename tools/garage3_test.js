// おまかせ仕上げ・おまかせベース／伴奏・ドラムをたたく
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1366, height: 820 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = {};
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d && d.open) d.close(); loadSong(sampleSong()); });
  const shot = (n) => p.screenshot({ path: `undefined/${n}.png` });
  // ---- 仕上げ ----
  r['仕上げ：なしのとき書き出しは前と同じ長さ・音あり'] = await p.evaluate(async () => { const buf = await renderSong(); const m = gbLoud(buf); window.base = m; return `${m.db.toFixed(1)}dB peak ${m.peak.toFixed(1)}`; });
  r['仕上げ：画面でえらぶ'] = await p.evaluate(() => { gbFinishOpen(); document.querySelector('#gbFinK [data-v="power"]').click(); return JSON.stringify(song.finish) + ' ボタン' + document.querySelectorAll('#gbFinK button').length; });
  await shot('finish');
  r['仕上げ：種類ごとの音（大きさ・山）'] = await p.evaluate(async () => {
    const out = [];
    for (const k of Object.keys(GB_FIN)) { song.finish = { k, amt: 1, gain: 0 }; const m = gbLoud(await renderSong()); out.push(`${GB_FIN[k].name} ${m.db.toFixed(1)}/${m.peak.toFixed(1)}`); }
    return out.join('、');
  });
  r['仕上げ：きらきらは高い音がふえる・あたたかいはへる'] = await p.evaluate(async () => {
    const hf = (buf) => { const x = buf.getChannelData(0); let s = 0, a = 0; for (let i = 1; i < x.length; i++) { const d = x[i] - x[i - 1]; s += d * d; a += x[i] * x[i]; } return s / a; };
    delete song.finish; const n = hf(await renderSong());
    song.finish = { k: 'bright', amt: 1, gain: 0 }; const br = hf(await renderSong());
    song.finish = { k: 'warm', amt: 1, gain: 0 }; const wm = hf(await renderSong());
    return `${(br / n).toFixed(2)}倍 / ${(wm / n).toFixed(2)}倍 → ${br > n * 1.1 && wm < n * 0.95}`;
  });
  r['仕上げ：ひろがりは左右の差がふえる'] = await p.evaluate(async () => {
    const side = (buf) => { const l = buf.getChannelData(0), q = buf.getChannelData(1); let s = 0, m = 0; for (let i = 0; i < l.length; i++) { s += (l[i] - q[i]) ** 2; m += (l[i] + q[i]) ** 2; } return s / m; };
    song.tracks[0].pan = -0.5; song.tracks[1].pan = 0.5;
    delete song.finish; const n = side(await renderSong());
    song.finish = { k: 'wide', amt: 1, gain: 0 }; const w = side(await renderSong());
    return `${(w / n).toFixed(2)}倍 → ${w > n * 1.5}`;
  });
  r['仕上げ：大きさをそろえる（小さい曲は上げる）'] = await p.evaluate(async () => {
    song.finish = { k: 'natural', amt: 1, gain: 0 }; const m0 = song.master; song.master = 0.25;
    const a = await gbFinAuto(); song.finish.gain = a.gain; const m = gbLoud(await renderSong());
    song.master = m0;
    return `はじめ${a.first.db.toFixed(1)} → 調整${a.gain} → ${m.db.toFixed(1)}dB 山${m.peak.toFixed(1)}（割れない${m.peak < 0}）`;
  });
  r['仕上げ：大きさをそろえる（大きい曲は下げる）'] = await p.evaluate(async () => {
    song.finish = { k: 'power', amt: 1.4, gain: 9 };
    const a = await gbFinAuto(); song.finish.gain = a.gain; const m = gbLoud(await renderSong());
    return `はじめ${a.first.db.toFixed(1)} → 調整${a.gain} → ${m.db.toFixed(1)}dB 山${m.peak.toFixed(1)}（割れない${m.peak < 0}）`;
  });
  r['仕上げ：画面の「調べる」ボタン'] = await p.evaluate(async () => {
    song.finish = { k: 'natural', amt: 1, gain: 0 }; gbFinishOpen();
    document.querySelector('#gbFinAuto').click();
    for (let i = 0; i < 100 && !/調べた結果/.test(document.querySelector('#gbFinMsg').textContent); i++) await new Promise((res) => setTimeout(res, 100));
    return document.querySelector('#gbFinMsg').textContent;
  });
  r['仕上げ：再生中に切りかえ・元の音とくらべる'] = await p.evaluate(async () => {
    play(); await new Promise((res) => setTimeout(res, 400));
    const f = actx._live.fin; const on1 = f.on;
    document.querySelector('#gbFinAB').click(); const on2 = actx._live.fin.on;
    document.querySelector('#gbFinAB').click(); const on3 = actx._live.fin.on;
    document.querySelector('#gbFinK [data-v=""]').click(); const on4 = actx._live.fin.on;
    stop();
    document.querySelector('#gbFinClose').click();
    return `${on1}/${on2}/${on3}/${on4} 設定${JSON.stringify(song.finish || null)}`;
  });
  r['仕上げ：保存して読みなおしても残る・元に戻せる'] = await p.evaluate(() => { song.finish = { k: 'wide', amt: 1.4, gain: 3 }; const s = sanitizeSong(JSON.parse(JSON.stringify(song))); const bad = sanitizeSong({ ...JSON.parse(JSON.stringify(song)), finish: { k: '<x>', amt: 99 } }); return JSON.stringify(s.finish) + ' / わるい値' + JSON.stringify(bad.finish || null); });
  await p.evaluate(() => { delete song.finish; });
  // ---- ベース・伴奏 ----
  r['ベース：どの弾き方もコードの音（1拍目はルート）'] = await p.evaluate(() => {
    const ct = song.tracks.find((t) => t.type === 'chord');
    ct.chords = [{ r: 0, q: 'M' }, { r: 9, q: 'm' }, { r: 5, q: 'M' }, { r: 7, q: '7' }, { r: 0, q: 'M' }, { r: 9, q: 'm' }, { r: 5, q: 'M', h: { r: 7, q: 'M' } }, { r: 0, q: 'M' }];
    const out = [];
    for (const st of Object.keys(GB_BASS)) {
      const ns = gbBandNotes({ ...gbBd, part: 'bass', bass: st, power: 1 });
      let rootOk = 0, bars = 0, inRange = ns.every((n) => n.p >= 27 && n.p <= 52), over = 0;
      for (let bb = 0; bb < song.bars; bb++) { const f = ns.filter((n) => barOf(n.s) === bb).sort((a, c) => a.s - c.s)[0]; if (!f) continue; bars++; if (f.p % 12 === gbChordAt(bb, f.s - barStart(bb)).r) rootOk++; }
      const srt = ns.slice().sort((a, c) => a.s - c.s); for (let i = 1; i < srt.length; i++) if (srt[i - 1].s + srt[i - 1].l > srt[i].s) over++;
      out.push(`${st}:${ns.length}音 ルート${rootOk}/${bars} 音域${inRange} 重なり${over}`);
    }
    return out.join(' | ');
  });
  r['ベース：とちゅうでコードが変わる小節（7小節目 F→G）'] = await p.evaluate(() => { const ns = gbBandNotes({ ...gbBd, part: 'bass', bass: 'ballad', power: 1 }).filter((n) => barOf(n.s) === 6); return ns.map((n) => `${(n.s - barStart(6)) / 12}:${n.p % 12}×${n.l / 12}`).join(' '); });
  r['伴奏：どの弾き方も、鳴っている音はコードの音だけ'] = await p.evaluate(() => {
    const out = [];
    for (const part of ['keys', 'gtr']) for (const st of Object.keys(GB_COMP)) {
      const ns = gbBandNotes({ ...gbBd, part, [part]: st, power: 1 });
      let bad = 0;
      for (const n of ns) { const bb = barOf(n.s); const c = gbChordAt(bb, n.s - barStart(bb)); const pcs = CHORD_Q[c.q].iv.map((v) => (c.r + v) % 12); if (!pcs.includes(n.p % 12)) bad++; }
      out.push(`${part}/${st}:${ns.length}音 はずれ${bad}`);
    }
    return out.join(' | ');
  });
  r['伴奏：3拍子・6/8でも小節からはみ出さない'] = await p.evaluate(() => {
    const m0 = song.meter; const out = [];
    for (const m of [[3, 4], [6, 8], [5, 4]]) { song.meter = m; changed(true); const ns = gbBandNotes({ ...gbBd, part: 'keys', keys: 'pop' }).concat(gbBandNotes({ ...gbBd, part: 'bass', bass: 'funk' })); const end = totalTicks(); out.push(`${m.join('/')}:${ns.length}音 はみ出し${ns.filter((n) => n.s + n.l > end || n.s < 0).length}`); }
    song.meter = m0; changed(true); return out.join(' ');
  });
  r['画面：ベースを作る → トラックができる・コード伴奏のベースは止まる'] = await p.evaluate(() => {
    const n0 = song.tracks.length; gbBandOpen();
    document.querySelector('#dlgBand [data-k="part"] [data-v="bass"]').click();
    document.querySelector('#dlgBand [data-k="bass"] [data-v="walk"]').click();
    document.querySelector('#gbBdOk').click();
    const tr = song.tracks[song.tracks.length - 1]; const ct = song.tracks.find((t) => t.type === 'chord');
    return `${n0}→${song.tracks.length} ${tr.name} ${tr.inst} ${tr.notes.length}音 bassOn=${ct.bassOn}`;
  });
  r['画面：もう一度作ると同じトラックを入れかえ・べつの弾き方で変わる'] = await p.evaluate(() => {
    const n0 = song.tracks.length; gbBandOpen();
    const tr = song.tracks.find((t) => t.gbBand === 'bass'); const a = JSON.stringify(tr.notes);
    document.querySelector('#gbBdAgain').click(); const b2 = JSON.stringify(song.tracks.find((t) => t.gbBand === 'bass').notes);
    document.querySelector('#gbBdClose').click();
    return `トラック数${n0}→${song.tracks.length} 変わった${a !== b2}`;
  });
  r['画面：ピアノとギターも作る → 元に戻す'] = await p.evaluate(() => {
    gbBandOpen(); document.querySelector('#dlgBand [data-k="part"] [data-v="keys"]').click(); document.querySelector('#gbBdOk').click();
    gbBandOpen(); document.querySelector('#dlgBand [data-k="part"] [data-v="gtr"]').click(); document.querySelector('#dlgBand [data-k="gtr"] [data-v="cut"]').click();
    const n1 = song.tracks.length; const ct = song.tracks.find((t) => t.type === 'chord');
    document.querySelector('#gbBdOk').click();
    const n2 = song.tracks.length, mute = ct.mute; undo(); const n3 = song.tracks.length;
    redo();
    return `${n1}→${n2} コード伴奏消音${mute} 戻す→${n3} 名前:${song.tracks.slice(-2).map((t) => t.name + '/' + t.inst).join('、')}`;
  });
  await p.evaluate(() => gbBandOpen()); await shot('band'); await p.evaluate(() => document.querySelector('#gbBdClose').click());
  r['できた曲が再生・書き出しできる'] = await p.evaluate(async () => { const m = gbLoud(await renderSong()); play(); await new Promise((res) => setTimeout(res, 500)); const on = player.on; stop(); return `${m.db.toFixed(1)}dB 再生${on}`; });
  // ---- ドラムをたたく ----
  r['ドラム：開く（レーンと印）'] = await p.evaluate(() => { gbDrummerApply({ ...gbDr, style: Object.keys(GB_DRUM_STYLES)[0] }); openDrumFall(); dfSet({ mode: 'play', part: 'all', speed: 1 }); return `レーン${DF.lanes.map((l) => l.name + '(' + l.key + ')').join(' ')} 印${DF.notes.length} 自分の${DF.notes.filter((n) => n.mine).length}`; });
  r['ドラム：バスドラとスネアだけ'] = await p.evaluate(() => { dfSet({ part: 'easy' }); const mine = DF.notes.filter((n) => n.mine); const ok = mine.every((n) => /kick|snare/.test(n.id)); const auto = DF.acc.filter((e) => e.kind === 'drum' && e.tr === song.tracks[DF.ti]).length; dfSet({ part: 'all' }); return `自分の${mine.length} ぜんぶキックかスネア${ok} 自動で鳴る${auto}`; });
  // ぴったりのタイミングでたたく（時計を手で進める）
  r['ドラム：いっしょにたたく（ぜんぶぴったり）'] = await p.evaluate(async () => {
    dfSet({ mode: 'play' }); dfPlay(true);
    cancelAnimationFrame(DF.raf); DF.open = false; // 自動の時計を止めて、手で進める
    const mine = DF.notes.filter((n) => n.mine);
    for (const n of mine) { DF.S = n.ts + 0.01; dfPress(n.li); }
    DF.open = true; DF.last = performance.now(); DF.raf = requestAnimationFrame(dfFrame);
    const res = `${DF.hits}/${mine.length} ぴったり${DF.perfect} ミス${DF.miss} れんぞく${DF.best}`;
    dfPlay(false); return res;
  });
  r['ドラム：ずれ（0.1秒＝OK、0.3秒＝あたらない）・たたかないとミス'] = await p.evaluate(async () => {
    dfReset(); DF.paused = false; cancelAnimationFrame(DF.raf); DF.open = false;
    const mine = DF.notes.filter((n) => n.mine && n.id === 'kick');
    DF.S = mine[0].ts - 0.3; const w0 = DF.wrong; dfPress(mine[0].li); const b2 = DF.wrong - w0;
    DF.S = mine[0].ts + 0.1; dfPress(mine[0].li); const a = `${DF.hits}/${DF.perfect}`;
    const far = mine.find((n) => n.ts > mine[0].ts + 1.2);
    DF.open = true; DF.S = far.ts + 1; DF.last = performance.now(); dfFrame(performance.now()); const miss = DF.miss;
    dfPlay(false);
    return `0.1秒:あたり/ぴったり=${a} 0.3秒:よぶん${b2} 通りすぎたミス${miss > 0}`;
  });
  r['ドラム：待つ（たたくまで進まない・たたくと進む）'] = await p.evaluate(async () => {
    dfSet({ mode: 'wait', part: 'easy' }); dfPlay(true);
    await new Promise((res) => setTimeout(res, 2600));
    const g0 = DF.groups[0]; const stuck = Math.abs(DF.S - g0.ts) < 0.01;
    for (const n of g0.notes) dfPress(n.li);
    await new Promise((res) => setTimeout(res, 300));
    const moved = DF.gi === 1 && DF.S > g0.ts;
    const w0 = DF.wrong; const other = DF.lanes.findIndex((l, i) => !DF.groups[1].notes.some((n) => n.li === i)); dfPress(other);
    dfPlay(false);
    return `止まって待つ${stuck} 進む${moved} ちがうパッドは×${DF.wrong - w0}`;
  });
  r['ドラム：キーボードとタッチ'] = await p.evaluate(async () => {
    dfSet({ mode: 'free' });
    const d = document.querySelector('#dlgDrumFall'); const n0 = DF.rip.length;
    d.dispatchEvent(new KeyboardEvent('keydown', { key: DF.lanes[0].key, bubbles: true }));
    await new Promise((res) => setTimeout(res, 60));
    const cv = d.querySelector('.fncv'); const rc = cv.getBoundingClientRect(); const G = DF.geo;
    cv.dispatchEvent(new PointerEvent('pointerdown', { clientX: rc.left + G.x0 + G.lw * 2.5, clientY: rc.bottom - 30, bubbles: true }));
    return `レーン${DF.lanes.length} たたいた${DF.rip.length - n0} さいごのレーン${DF.rip[DF.rip.length - 1].li}`;
  });
  await p.waitForTimeout(200); await shot('drumfall_free');
  r['ドラム：電子ドラム（MIDI 36＝バスドラ、38＝スネア）'] = await p.evaluate(() => { const n0 = DF.rip.length; const a = fallMidi(36, true), c = fallMidi(38, true); const ids = DF.rip.slice(n0).map((x) => DF.lanes[x.li].id).join(','); return `${a}/${c} ${ids}`; });
  r['ドラム：おわると結果が出る'] = await p.evaluate(async () => {
    dfSet({ mode: 'play', part: 'all' }); dfPlay(true); DF.S = DF.endS + 0.6;
    await new Promise((res) => setTimeout(res, 200));
    const box = document.querySelector('#dlgDrumFall .fnres');
    return `${!box.hidden} ${box.textContent.replace(/\s+/g, ' ').slice(0, 60)}`;
  });
  await p.evaluate(() => { document.querySelector('#dlgDrumFall .fnres').hidden = true; dfSet({ mode: 'play' }); dfPlay(true); DF.S = DF.startS + 1.2; });
  await p.waitForTimeout(500); await shot('drumfall_play');
  r['ドラム：とじると音が止まる・ピアノの練習はそのまま使える'] = await p.evaluate(async () => {
    document.querySelector('#dlgDrumFall .dlgx').click(); await new Promise((res) => setTimeout(res, 100));
    const closed = !DF.open && !DF.graph;
    openFall('piano'); const ok = FN.open; const m = fallMidi(60, true); fallMidi(60, false); document.querySelector('#dlgFall').close();
    return `${closed} ピアノ${ok} MIDI${m}`;
  });
  r['ドラム：音のないとき（じゆうにたたくで開く）'] = await p.evaluate(async () => { loadSong(newSong()); openDrumFall(); const res = `${DF.mode} レーン${DF.lanes.length} ほかのボタン使えない${document.querySelector('#dlgDrumFall [data-m="play"]').disabled}`; document.querySelector('#dlgDrumFall').close(); return res; });
  r['メニューとコマンド'] = await p.evaluate(() => `${['btnFinish', 'btnBand', 'btnFallDr', 'btnFallDrMenu'].map((id) => !!document.getElementById(id).onclick).join('/')} コマンド${cmdList().filter((c) => /おまかせ仕上げ|おまかせベース|ドラムをたたく/.test(c.n)).length}`);
  // スマホ
  await p.setViewportSize({ width: 390, height: 780 });
  await p.evaluate(() => { loadSong(sampleSong()); gbDrummerApply({ ...gbDr }); openDrumFall(); dfSet({ mode: 'play' }); dfPlay(true); DF.S = DF.startS + 1; });
  await p.waitForTimeout(400); await shot('drumfall_phone');
  r['スマホ：はみ出さない'] = await p.evaluate(() => { const G = DF.geo; const cv = document.querySelector('#dlgDrumFall .fncv'); return `幅${cv.clientWidth} レーン${G.n}×${G.lw.toFixed(0)} 右はし${(G.x0 + G.n * G.lw).toFixed(0)} 高さ${cv.clientHeight}`; });
  for (const k in r) console.log(k, '→', r[k]);
  console.log('エラー', errs.length, errs.slice(0, 5));
  await b.close();
})();
