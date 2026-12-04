// 曲全体の画面：ブロックを動かす・コピー・分ける・つなぐ・消す・Ctrl+D・目もり・ダブルクリック
const { chromium } = require('playwright');
const out = process.argv[2] || '.';
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 860 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = {};
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d && d.open) d.close(); loadSong(sampleSong()); });
  await p.keyboard.press('F4'); await p.waitForTimeout(300);
  r['F4でひらく'] = await p.evaluate(() => document.querySelector('#dlgProj').open);
  const info = () => p.evaluate(() => ({ bars: song.bars, blocks: pjAllBlocks().map((b) => (b.kind === 't' ? `${b.t}:${b.a + 1}-${b.z + 1}` : 'a')), first: song.tracks[0].notes[0] && song.tracks[0].notes[0].s, n0: song.tracks[0].notes.length }));
  const before = await info();
  r['はじめのブロック'] = before.blocks.join(' ');
  // ブロックの画面の位置
  const at = (t, a, dx = 0.5) => p.evaluate(([t, a, dx]) => { const v = document.querySelector('#dlgProj .pjview'); const R = v.getBoundingClientRect(); const bl = pjAllBlocks().find((x) => x.kind === 't' && x.t === t && x.a <= a && x.z >= a); if (!bl) return null; return { x: R.left + (a + dx) * PJ.bw - v.scrollLeft, y: R.top + PJ_RULER + bl.r * PJ_ROW + PJ_ROW / 2 - v.scrollTop }; }, [t, a, dx]);
  const drag = async (from, dxBars, dyRows = 0, mod) => { const bw = await p.evaluate(() => PJ.bw); await p.mouse.move(from.x, from.y); await p.mouse.down(); if (mod) await p.keyboard.down(mod); await p.mouse.move(from.x + dxBars * bw, from.y + dyRows * 58, { steps: 8 }); await p.mouse.up(); if (mod) await p.keyboard.up(mod); await p.waitForTimeout(100); };
  // 1つ目のトラックの、さいしょのブロックを 2小節右へ
  const b0 = await p.evaluate(() => blocksOf(song.tracks[0])[0]);
  await drag(await at(0, b0.a), 2);
  const mv = await info();
  r['2小節右へ動かす（はじめの音の位置）'] = `${before.first} → ${mv.first}（1小節=${await p.evaluate(() => barLen(0))}）・音の数 ${before.n0}→${mv.n0}`;
  r['動かしたあとのブロック'] = mv.blocks.filter((x) => x.startsWith('0:')).join(' ');
  await p.keyboard.press('Control+z'); await p.waitForTimeout(100);
  r['Ctrl+Zでもどる'] = JSON.stringify(await info()) === JSON.stringify(before);
  // Alt を押しながら、うしろにコピー
  const lastBar = await p.evaluate(() => song.bars);
  const bl0 = await p.evaluate(() => blocksOf(song.tracks[0])[0]);
  await drag(await at(0, bl0.a), lastBar - bl0.a, 0, 'Alt');
  const cp = await info();
  r['Altでコピー（曲が長くなる・音がふえる）'] = `${before.bars}→${cp.bars}小節・音 ${before.n0}→${cp.n0}`;
  await p.keyboard.press('Control+z');
  // はさみで分けて、のりでつなぐ
  await p.keyboard.press('2');
  const big = await p.evaluate(() => { const bl = blocksOf(song.tracks[0]).find((x) => x.z - x.a >= 2); return bl; });
  const c1 = await at(0, big.a + 1, 0.05);
  await p.mouse.click(c1.x, c1.y); await p.waitForTimeout(100);
  r['はさみで分ける'] = await p.evaluate(() => JSON.stringify(song.tracks[0].parts));
  await p.keyboard.press('3');
  const g1 = await at(0, big.a);
  await p.mouse.click(g1.x, g1.y); await p.waitForTimeout(100);
  r['のりでつなぐ'] = await p.evaluate(() => JSON.stringify(song.tracks[0].parts));
  // 消しゴム
  await p.keyboard.press('4');
  const e1 = await at(1, (await p.evaluate(() => blocksOf(song.tracks[1])[0])).a);
  const n1 = await p.evaluate(() => song.tracks[1].notes.length);
  await p.mouse.click(e1.x, e1.y); await p.waitForTimeout(100);
  r['消しゴムで消す（2つ目の音の数）'] = `${n1} → ${await p.evaluate(() => song.tracks[1].notes.length)}`;
  await p.keyboard.press('Control+z');
  await p.keyboard.press('1');
  // えらんで Ctrl+D
  const d1 = await p.evaluate(() => blocksOf(song.tracks[2])[0]);
  const dpt = await at(2, d1.a);
  await p.mouse.click(dpt.x, dpt.y);
  await p.keyboard.press('Control+d'); await p.waitForTimeout(100);
  r['Ctrl+Dで右にもう1つ'] = await p.evaluate((d1) => blocksOf(song.tracks[2]).some((x) => x.a === d1.z + 1), d1);
  await p.keyboard.press('Control+z');
  // 目もり：クリックで再生位置、ドラッグでくりかえし
  const v = await p.evaluate(() => { const r = document.querySelector('#dlgProj .pjview').getBoundingClientRect(); return { x: r.left, y: r.top, bw: PJ.bw }; });
  await p.mouse.click(v.x + v.bw * 3.5, v.y + 15);
  r['目もりをクリック（再生位置の小節）'] = await p.evaluate(() => barOf(ui.startTick) + 1);
  await p.mouse.move(v.x + v.bw * 1.5, v.y + 15); await p.mouse.down(); await p.mouse.move(v.x + v.bw * 4.5, v.y + 15, { steps: 5 }); await p.mouse.up();
  r['目もりをドラッグ（くりかえし）'] = await p.evaluate(() => `${ui.loopRange[0] + 1}〜${ui.loopRange[1]}小節・${ui.loopOn}`);
  await p.evaluate(() => { ui.loopOn = false; ui.loopRange = null; });
  // インスペクター
  r['インスペクター'] = await p.evaluate(() => document.querySelectorAll('#dlgProj .pjinsp .knob').length);
  await p.screenshot({ path: out + '/project.png' });
  // 保存・小節を入れる
  r['保存で残る'] = await p.evaluate(() => { song.tracks[0].parts = [[0, 1], [2, 3]]; const s = sanitizeSong(JSON.parse(JSON.stringify(song))); return JSON.stringify(s.tracks[0].parts); });
  r['小節を入れるとずれる'] = await p.evaluate(() => { shiftAll(1, 2); return JSON.stringify(song.tracks[0].parts); });
  await p.evaluate(() => { loadSong(sampleSong()); openProject(); pjRender(); });
  // ダブルクリックで中を編集
  const dd = await at(0, (await p.evaluate(() => blocksOf(song.tracks[0])[1] || blocksOf(song.tracks[0])[0])).a);
  await p.mouse.dblclick(dd.x, dd.y); await p.waitForTimeout(200);
  r['ダブルクリックで編集へ'] = await p.evaluate(() => `閉じた=${!document.querySelector('#dlgProj').open}・トラック${cur + 1}・${ui.sel.b0 + 1}小節`);
  r['録音のブロックを2小節右へ・Altでコピー'] = await p.evaluate(() => { addAudioLane(); const L = song.audio[0]; L.clips = [{ k: 'atest1', b: 1, off: 0, dur: 2 }]; pjRender(); PJ.sel = [pjKey(pjAllBlocks().find((x) => x.kind === 'a'))]; pjMoveSel(2, 0, false); const m = L.clips[0].b; PJ.sel = [pjKey(pjAllBlocks().find((x) => x.kind === 'a'))]; pjMoveSel(1, 0, true); return `2小節目→${m + 1}小節目・コピー ${L.clips.map((c) => c.b + 1).join('と')}小節目`; });
  // スマホ
  const m = await b.newPage({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
  m.on('pageerror', (e) => errs.push('phone: ' + e.message));
  await m.goto('http://localhost:8765/?notour'); await m.waitForTimeout(900);
  await m.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d && d.open) d.close(); loadSong(sampleSong()); openProject(); });
  await m.waitForTimeout(300);
  await m.screenshot({ path: out + '/project_phone.png' });
  r['エラー'] = errs;
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
