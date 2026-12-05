// らくらく曲づくり：ループ素材・おまかせドラマー
const { chromium } = require('playwright');
const out = process.argv[2] || '.';
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1366, height: 820 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = {};
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d && d.open) d.close(); loadSong(sampleSong()); });
  // ループ
  r['ループの数'] = await p.evaluate(() => GB_CATS.map(([id, nm]) => nm.replace(/^\S+ /, '') + GB_LOOPS.filter((l) => l.cat === id).length).join('・'));
  r['ぜんぶのループが作れる（楽器・ドラムの名前も正しい）'] = await p.evaluate(() => GB_LOOPS.every((l) => { const ev = gbLoopEvents(l, 0, 2); return ev.length > 0 && (l.g ? ev.every((e) => Sound.DRUMS[e.id]) && Object.values(l.g).every((s) => s.length === l.bars * 16) : !!Sound.INSTRUMENTS[l.inst] && ev.every((e) => e.p >= 21 && e.p <= 108 && e.l > 0)); }));
  // コードに合わせる：サンプルは C Am G G7 Am F G C
  r['ベースがコードの根音に合う'] = await p.evaluate(() => { const l = GB_LOOPS.find((x) => x.id === 'b8'); const ev = gbLoopEvents(l, 0, 8); return [0, 1, 2, 5].map((bb) => ev.find((e) => e.s === barStart(bb)).p % 12).join(','); });
  r['短いコード（Am）では3度が下がる'] = await p.evaluate(() => { const l = GB_LOOPS.find((x) => x.id === 'kblock'); const ev = gbLoopEvents(l, 1, 1).filter((e) => e.s === barStart(1)).map((e) => e.p % 12).sort((a, z) => a - z); return ev.join(','); });
  await p.evaluate(() => document.querySelector('#btnLoops').click()); await p.waitForTimeout(200);
  await p.screenshot({ path: out + '/garage_loops.png' });
  r['聞く（エラーなし）'] = await p.evaluate(() => { document.querySelector('#dlgLoops [data-pv]').click(); return true; });
  r['入れる：ドラム'] = await p.evaluate(() => { const n0 = song.tracks.length; document.querySelector('#dlgLoops [data-in="drock"]').click(); const t = song.tracks[song.tracks.length - 1]; return `${song.tracks.length - n0}トラック・${t.type}・${t.name}・キック${Object.keys(t.grid.kick).length}`; });
  r['入れる：ベース（3小節目から2回）'] = await p.evaluate(() => {
    document.querySelector('#dlgLoops [data-cat="bass"]').click();
    document.querySelector('#gbFrom').value = 3; document.querySelector('#gbFill').value = '2';
    document.querySelector('#dlgLoops [data-in="bpop"]').click();
    const t = song.tracks[song.tracks.length - 1];
    return `${t.inst}・音${t.notes.length}・${barOf(t.notes[0].s) + 1}〜${barOf(t.notes[t.notes.length - 1].s) + 1}小節`;
  });
  r['もとにもどす'] = await p.evaluate(() => { const n = song.tracks.length; undo(); return n - song.tracks.length; });
  await p.evaluate(() => document.querySelector('#dlgLoops').close());
  // ドラマー
  r['ドラマー：ジャンルの数'] = await p.evaluate(() => Object.keys(GB_DRUM_STYLES).length);
  r['ドラマー：ぜんぶのジャンル×はげしさ×こまかさが作れる'] = await p.evaluate(() => { let ok = true; for (const style in GB_DRUM_STYLES) for (let pw = 0; pw < 3; pw++) for (let d = 0; d < 3; d++) for (const shape of ['flat', 'build', 'chorus']) { const g = gbDrummerGrid({ style, power: pw, detail: d, fill: 4, shape, seed: 3 }); if (!g.kick || !Object.keys(g).every((id) => Sound.DRUMS[id]) || !Object.values(g).every((row) => Object.keys(row).every((t) => +t >= 0 && +t < barStart(song.bars)))) ok = false; } return ok; });
  r['ドラマー：4小節目にフィル（タムかスネアが後ろに）'] = await p.evaluate(() => { const g = gbDrummerGrid({ style: 'rock', power: 1, detail: 1, fill: 4, shape: 'flat', seed: 1 }); const a = barStart(3) + 96, z = barStart(4); const cnt = (id) => Object.keys(g[id] || {}).filter((t) => +t >= a && +t < z).length; return `スネア${cnt('snare')}・タム${cnt('tomH') + cnt('tomL')}・ハイハット${cnt('hihat')}・5小節目の頭にシンバル${!!(g.crash && g.crash[barStart(4)])}`; });
  r['ドラマー：だんだん盛り上げる（1小節目と8小節目の音の数）'] = await p.evaluate(() => { const g = gbDrummerGrid({ style: 'pop', power: 1, detail: 1, fill: 0, shape: 'build', seed: 1 }); const cnt = (bb) => Object.values(g).reduce((a, row) => a + Object.keys(row).filter((t) => barOf(+t) === bb).length, 0); return `${cnt(0)} → ${cnt(7)}`; });
  r['ドラマー：同じ種なら同じ・べつの種ならちがう'] = await p.evaluate(() => { const f = (seed) => JSON.stringify(gbDrummerGrid({ style: 'funk', power: 1, detail: 2, fill: 4, shape: 'flat', seed })); return `${f(5) === f(5)}・${f(5) !== f(6)}`; });
  await p.evaluate(() => document.querySelector('#btnDrummer').click()); await p.waitForTimeout(200);
  await p.screenshot({ path: out + '/garage_drummer.png' });
  r['ドラマー：作る'] = await p.evaluate(() => { const n0 = song.tracks.length; document.querySelector('#dlgDrummer [data-k="style"] [data-v="jazz"]').click(); document.querySelector('#gbDrOk').click(); const t = song.tracks[song.tracks.length - 1]; return `${song.tracks.length - n0}トラック・${t.name}・ライド${Object.keys(t.grid.ride || {}).length}`; });
  r['ドラマー：もう一度作るとトラックはふえない'] = await p.evaluate(() => { const n0 = song.tracks.length; gbDrummerOpen(); document.querySelector('#gbDrAgain').click(); document.querySelector('#gbDrClose').click(); return song.tracks.length - n0; });
  r['再生できる'] = await p.evaluate(async () => { play(); await new Promise((res) => setTimeout(res, 600)); const on = player.on; stop(); return on; });
  await p.screenshot({ path: out + '/garage_song.png' });
  // スマート楽器
  await p.evaluate(() => document.querySelector('#btnSmart').click()); await p.waitForTimeout(200);
  r['スマート：コードのボタン（ハ長調）'] = await p.evaluate(() => [...document.querySelectorAll('#dlgSmart .gbchord b')].map((x) => x.textContent).join(' '));
  r['スマート：ギターのじゃーん（Amの音）'] = await p.evaluate(() => GB_SMART.guitar.tones({ r: 9, q: 'm' }).map((x) => FN_DOREMI[x % 12]).join(''));
  await p.evaluate(() => { const b = document.querySelector('#dlgSmart .gbchord'); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); });
  await p.waitForTimeout(100);
  await p.screenshot({ path: out + '/garage_smart.png' });
  r['スマート：おまかせ演奏が始まる・同じコードで止まる'] = await p.evaluate(async () => {
    document.querySelector('#dlgSmart [data-k="auto"] [data-v="1"]').click();
    const b = () => document.querySelector('#dlgSmart .gbchord');
    b().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await new Promise((res) => setTimeout(res, 400));
    const on = !!gbSm.timer;
    b().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    return `${on}・${!gbSm.timer}`;
  });
  r['スマート：曲に合わせて録音'] = await p.evaluate(async () => {
    const n0 = song.tracks.length;
    document.querySelector('#dlgSmart [data-k="inst"] [data-v="piano"]').click();
    document.querySelector('#dlgSmart [data-k="auto"] [data-v="1"]').click();
    ui.countIn = 0; song.bpm = 240; song.tempos = {};
    document.querySelector('#gbSmRec').click();
    await new Promise((res) => setTimeout(res, 1500));
    document.querySelectorAll('#dlgSmart .gbchord')[3].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await new Promise((res) => setTimeout(res, 1800));
    document.querySelector('#gbSmRec').click();
    const t = song.tracks[song.tracks.length - 1];
    return `${song.tracks.length - n0}トラック・${t.name}・音${t.notes.length}・ぜんぶ16分の所${t.notes.every((n) => n.s % 12 === 0)}・ファの和音${[...new Set(t.notes.map((n) => n.p % 12))].sort((a, z) => a - z).join(',')}`;
  });
  await p.evaluate(() => document.querySelector('#dlgSmart').close());
  // ライブループ
  await p.evaluate(() => { try { localStorage.removeItem('otsumiki-live'); } catch (e) {} song.bpm = 240; document.querySelector('#btnLive').click(); });
  await p.waitForTimeout(200);
  r['ライブ：マス目'] = await p.evaluate(() => `${document.querySelectorAll('#dlgLive .gbcell').length}マス・空${document.querySelectorAll('#dlgLive .gbcell.empty').length}`);
  r['ライブ：マスをおすと次の小節から鳴る'] = await p.evaluate(async () => {
    const c = document.querySelector('#dlgLive .gbcell[data-row="drum"][data-col="1"]');
    c.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    const w = c.classList.contains('wait') || c.classList.contains('on');
    await new Promise((res) => setTimeout(res, 500));
    return `${w}・${gbLv.on}・${gbLv.playing.drum}`;
  });
  r['ライブ：列をまとめて鳴らす・録音'] = await p.evaluate(async () => {
    document.querySelector('#gbLvRec').click();
    document.querySelector('#dlgLive .gbscene[data-scene="2"]').click();
    await new Promise((res) => setTimeout(res, 2300));
    return `${Object.values(gbLv.playing).join(',')}・${gbLv.rec.n}小節`;
  });
  await p.screenshot({ path: out + '/garage_live.png' });
  r['ライブ：録音をやめると曲になる'] = await p.evaluate(() => {
    const n0 = song.tracks.length;
    document.querySelector('#gbLvRec').click();
    const made = song.tracks.slice(n0);
    return `${made.length}トラック・${made.map((t) => t.name + (t.notes ? t.notes.length : Object.values(t.grid).reduce((a, x) => a + Object.keys(x).length, 0))).join('／')}`;
  });
  r['ライブ：同じ段をもう一度おすと止まる'] = await p.evaluate(async () => {
    const c = document.querySelector('#dlgLive .gbcell[data-row="drum"][data-col="2"]');
    c.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await new Promise((res) => setTimeout(res, 1300));
    return gbLv.playing.drum;
  });
  r['ライブ：中身を変える'] = await p.evaluate(() => { document.querySelector('#gbLvEdit').click(); const s = document.querySelector('#dlgLive .gbpick[data-row="mel"][data-col="0"]'); s.value = 'mkoto'; s.dispatchEvent(new Event('change')); document.querySelector('#gbLvEdit').click(); return document.querySelector('#dlgLive .gbcell[data-row="mel"][data-col="0"]').textContent; });
  await p.evaluate(() => document.querySelector('#dlgLive').close());
  r['ライブ：とじると止まる'] = await p.evaluate(() => !gbLv.on);
  r['エラー'] = errs.join(' / ') || 'なし';
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
