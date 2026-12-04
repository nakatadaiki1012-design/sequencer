// ピアノで弾く（上から音が落ちてくる画面）：待つ・いっしょに弾く・聞く・右手左手・速さ・画面の鍵盤・パソコンのキー・MIDI
const { chromium } = require('playwright');
const out = process.argv[2] || '.';
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1366, height: 820 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = {};
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d && d.open) d.close(); loadSong(sampleSong()); selectTrack(0); try { localStorage.removeItem('otsumiki-fall'); } catch (e) {} });
  // 練習のメニューからひらく
  await p.click('#popPractice summary'); await p.click('#btnFall'); await p.waitForTimeout(300);
  r['ひらく'] = await p.evaluate(() => document.querySelector('#dlgFall').open && FN.open);
  r['音の数・待つまとまり・鍵盤'] = await p.evaluate(() => `${FN.notes.length}・${FN.groups.length}・${FN.lo}〜${FN.hi}`);
  // 待つ：はじめて、さいしょの音で止まる
  await p.evaluate(() => fnSet({ mode: 'wait', speed: 1 }));
  await p.click('#dlgFall .fnplay');
  await p.waitForTimeout(2600);
  const w = await p.evaluate(() => ({ S: FN.S, g: FN.groups[0].ts, gi: FN.gi }));
  await p.waitForTimeout(500);
  r['待つ：さいしょの音で止まって待つ'] = await p.evaluate((w) => Math.abs(FN.S - w.g) < 0.001 && FN.gi === 0, w);
  // まちがえた鍵盤
  await p.evaluate(() => fnPress(FN.groups[0].notes[0].p + 1));
  r['まちがえるとかぞえる'] = await p.evaluate(() => FN.wrong);
  // 正しい鍵盤を、画面の鍵盤をクリックしておす
  const kx = await p.evaluate(() => { const G = FN.geo; const m = FN.groups[0].notes[0].p; const k = G.X[m]; const r = document.querySelector('#dlgFall .fncv').getBoundingClientRect(); return { x: r.left + k.x + k.w / 2, y: r.top + G.top + G.kbH * (k.black ? 0.3 : 0.85) }; });
  await p.mouse.click(kx.x, kx.y);
  await p.waitForTimeout(100);
  r['画面の鍵盤で正しくおすと進む'] = await p.evaluate(() => `${FN.gi}つ目まで・○${FN.hits}`);
  // 3つ続けて正しくおす（MIDI からと同じ道）
  await p.evaluate(async () => { for (let i = 0; i < 3; i++) { const g = FN.groups[FN.gi]; FN.S = g.ts; for (const q of g.ps) { fallMidi(q, true); fallMidi(q, false); } } });
  r['MIDI鍵盤から（れんぞく）'] = await p.evaluate(() => `${FN.gi}つ目まで・れんぞく ${FN.combo}`);
  r['伴奏も鳴らしている（予約した数）'] = await p.evaluate(() => FN.ai > 0);
  await p.screenshot({ path: out + '/fall_wait.png' });
  // パソコンのキー：A＝いちばん下のド
  r['パソコンのキー'] = await p.evaluate(() => { const before = FN.wrong + FN.hits; const ev = new KeyboardEvent('keydown', { key: 'a', bubbles: true }); document.querySelector('#dlgFall').dispatchEvent(ev); document.querySelector('#dlgFall').dispatchEvent(new KeyboardEvent('keyup', { key: 'a', bubbles: true })); return FN.wrong + FN.hits === before + 1; });
  // いっしょに弾く
  await p.evaluate(() => fnSet({ mode: 'play' }));
  r['いっしょに弾く：合った音・ずれた音'] = await p.evaluate(() => { const n = FN.notes.find((x) => x.mine); FN.paused = false; FN.S = n.ts + 0.05; fnPress(n.p); const n2 = FN.notes.filter((x) => x.mine)[3]; FN.S = n2.ts - 0.5; fnPress(n2.p); return `○${FN.hits}・まちがい${FN.wrong}`; });
  await p.evaluate(() => { fnPlay(true); });
  await p.waitForTimeout(3500);
  r['弾かずに通りすぎるとミス'] = await p.evaluate(() => FN.miss > 0);
  // 右手・左手（ピアノの大譜表）
  await p.evaluate(() => { loadSong(sampleSong()); const tr = song.tracks[0]; tr.notes.forEach((n, i) => { if (i % 2) { n.st = 1; n.p -= 12; } }); });
  await p.evaluate(() => fnSet({ mode: 'wait', ti: 0, hand: 'r' }));
  r['右手だけ（弾く音・鳴らす音）'] = await p.evaluate(() => `${FN.notes.filter((n) => n.mine).length}・${FN.acc.filter((e) => e.own).length}`);
  await p.evaluate(() => fnSet({ hand: 'both' }));
  r['両手'] = await p.evaluate(() => FN.notes.filter((n) => n.mine).length);
  // 速さ
  await p.evaluate(() => { const s = document.querySelector('#dlgFall .fnspeed'); s.value = 0.5; s.dispatchEvent(new Event('input')); });
  r['速さ50%'] = await p.evaluate(() => `${FN.speed}・${document.querySelector('#dlgFall .fnsp output').textContent}`);
  // 聞く：お手本が進む
  await p.evaluate(() => { fnPlay(false); fnSet({ mode: 'listen', speed: 1 }); });
  await p.click('#dlgFall .fnplay'); await p.waitForTimeout(3000);
  r['聞く：お手本が進む'] = await p.evaluate(() => `${FN.S.toFixed(1)}秒・鳴らした音 ${FN.ai}`);
  await p.screenshot({ path: out + '/fall_listen.png' });
  // おわりまで → 結果
  await p.evaluate(() => fnSet({ mode: 'wait', hand: 'both' }));
  await p.evaluate(() => { FN.paused = false; for (const g of FN.groups) { FN.S = g.ts; for (const q of g.ps) fnPress(q); } FN.S = FN.endS + 1; });
  await p.waitForTimeout(300);
  r['おわりの結果'] = await p.evaluate(() => { const b = document.querySelector('#dlgFall .fnres'); return !b.hidden && b.querySelector('.stars').textContent; });
  await p.screenshot({ path: out + '/fall_result.png' });
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  r['Escで閉じる'] = await p.evaluate(() => !FN.open);
  // スマホ
  const m = await b.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  m.on('pageerror', (e) => errs.push('phone: ' + e.message));
  await m.goto('http://localhost:8765/?notour'); await m.waitForTimeout(900);
  await m.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d && d.open) d.close(); loadSong(sampleSong()); openFall(); });
  await m.waitForTimeout(400);
  await m.screenshot({ path: out + '/fall_phone.png' });
  r['エラー'] = errs;
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
