// 曲の部分（アレンジャー）：部分をつくる・並べる・その順で再生・書き出し・曲を作りなおす・保存・もどす
const { chromium } = require('playwright');
const out = process.argv[2] || '.';
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  p.on('dialog', (d) => d.type() === 'prompt' ? d.accept('サビ!') : d.accept());
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = {};
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d && d.open) d.close(); loadSong(sampleSong()); });
  await p.keyboard.press('F4'); await p.waitForTimeout(300);
  const v = await p.evaluate(() => { const r = document.querySelector('#dlgProj .pjview').getBoundingClientRect(); return { x: r.left, y: r.top + PJ_RT + PJ_ARR / 2, bw: PJ.bw }; });
  const dragBars = async (a, z) => { await p.mouse.move(v.x + v.bw * (a + 0.5), v.y); await p.mouse.down(); await p.mouse.move(v.x + v.bw * (z + 0.5), v.y, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(80); };
  await dragBars(0, 1); await dragBars(2, 3); await dragBars(4, 7);
  r['部分をつくる'] = await p.evaluate(() => song.sections.map((s) => `${s.n}:${s.a + 1}-${s.z + 1}`).join(' '));
  await dragBars(1, 2);
  r['重なるとつくらない'] = await p.evaluate(() => song.sections.length);
  // ダブルクリックで名前
  await p.mouse.dblclick(v.x + v.bw * 5, v.y); await p.waitForTimeout(100);
  r['ダブルクリックで名前'] = await p.evaluate(() => song.sections[2].n);
  // 並べる：イントロ → サビ! → Aメロ → サビ!
  const add = async (i) => { await p.click(`#dlgProj .arradd button:nth-child(${i})`); await p.waitForTimeout(50); };
  await add(1); await add(3); await add(2); await add(3);
  r['並べた順番'] = await p.evaluate(() => song.arr.map((id) => song.sections.find((s) => s.id === id).n).join(' → '));
  r['この順で再生がオン'] = await p.evaluate(() => song.arrOn && document.querySelector('#dlgProj .arrplay').checked);
  r['再生する小節の順番'] = await p.evaluate(() => playOrder().map((b) => b + 1).join(','));
  r['曲の長さ（秒）：ふつう → 並べた順'] = await p.evaluate(() => { const a = absSec(playTotal()); song.arrOn = false; version++; const n = absSec(playTotal()); song.arrOn = true; version++; return `${n.toFixed(1)} → ${a.toFixed(1)}`; });
  // ▲で入れかえ・✕で外す・もどす
  await p.click('#dlgProj .arrchain li[data-i="1"] [data-m="-1"]');
  r['▲で入れかえ'] = await p.evaluate(() => song.arr.map((id) => song.sections.find((s) => s.id === id).n).join(' → '));
  await p.keyboard.press('Control+z'); await p.waitForTimeout(80);
  r['もどす'] = await p.evaluate(() => song.arr.map((id) => song.sections.find((s) => s.id === id).n).join(' → '));
  // 書き出しの長さ
  r['書き出し（秒）'] = await p.evaluate(async () => { song.tracks.forEach((t) => (t.real = false)); const buf = await renderSong(); return +(buf.length / buf.sampleRate).toFixed(1); });
  // 再生：2つ目の「サビ!」から
  await p.evaluate(() => { const i = 1; arrPlayFrom(i); });
  await p.waitForTimeout(600);
  r['並べた所から再生（いまの小節）'] = await p.evaluate(() => barOf(playheadTick()) + 1);
  await p.screenshot({ path: out + '/arranger.png' });
  await p.evaluate(() => stop());
  // 保存
  r['保存で残る'] = await p.evaluate(() => { const s = sanitizeSong(JSON.parse(JSON.stringify(song))); return `${s.sections.length}つ・順番${s.arr.length}・${s.arrOn}`; });
  // 曲を作りなおす
  const before = await p.evaluate(() => ({ n0: song.tracks[0].notes.filter((n) => n.s >= barStart(4) && n.s < barStart(8)).map((n) => n.p).join(','), notes: song.tracks[0].notes.length }));
  await p.click('#dlgProj .arrbtns [data-act="flat"]'); await p.waitForTimeout(150);
  r['作りなおした曲'] = await p.evaluate(() => `${song.bars}小節・練習番号 ${Object.entries(song.rehearsal).map(([b, t]) => `${+b + 1}:${t}`).join(' ')}・順番 ${song.arr ? 'あり' : 'なし'}`);
  r['サビの音がうつった（2回目のサビ＝9〜12小節）'] = await p.evaluate((n0) => song.tracks[0].notes.filter((n) => n.s >= barStart(8) && n.s < barStart(12)).map((n) => n.p).join(',') === n0, before.n0);
  r['ふつうに再生で同じ長さ（秒）'] = await p.evaluate(() => +absSec(playTotal()).toFixed(1));
  await p.keyboard.press('Control+z'); await p.waitForTimeout(80);
  r['もどす（小節の数）'] = await p.evaluate(() => song.bars);
  r['エラー'] = errs;
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
