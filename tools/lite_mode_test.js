// 授業モード（機能をしぼる）のテスト
const { chromium, devices } = require('playwright');
const vis = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return !!(r.width && r.height) && getComputedStyle(e).visibility !== 'hidden'; }, sel);
(async () => {
  const b = await chromium.launch(); const ok = {};
  const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.text().startsWith('open')) console.log(m.text()); });
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d && d.open) d.close(); const s = newSong(); s.title = 'じゅぎょう'; loadSong(sanitizeSong(s)); applySimple(false, true); }); await p.waitForTimeout(300);
  const HIDE = ['#btnProj', '#btnRec', '#btnFallTop', '#viewSeg', '#btnStepRec', '#btnAuto', '#btnSimple', '#popPractice', '#btnCmd'];
  const KEEP = ['#btnPlay', '#btnStop', '#btnLoop', '#btnMetro', '#bpm', '#btnUndo', '#btnRedo', '#btnShare', '#btnScore', '#btnPal', '#popRules', '#popKey', '#addRow', '#cv', '#ov'];
  let all = true; for (const s of [...HIDE, ...KEEP]) all = all && await vis(p, s);
  ok['ふつうのときは、ぜんぶのボタンが出ている'] = all;
  ok['ふつうのときは、授業モードではない'] = !(await p.evaluate(() => liteOn()));
  // 先生用設定でオン
  await p.evaluate(() => openTeacher()); await p.waitForTimeout(200);
  ok['先生用設定に「授業モード」がある'] = await p.evaluate(() => !!document.querySelector('#lkLite') && !document.querySelector('#lkLite').checked);
  await p.evaluate(() => { document.querySelector('#lkLite').checked = true; document.querySelector('#teachSave').click(); }); await p.waitForTimeout(400);
  ok['オンにすると授業モードになる'] = await p.evaluate(() => liteOn() && song.locks.lite === true);
  let hid = true; for (const s of HIDE) hid = hid && !(await vis(p, s)); ok['かくすボタンが見えない（曲全体・録音・弾く・楽譜の画面・鍵盤入力・おまかせ・さがす）'] = hid;
  let kept = true; for (const s of KEEP) kept = kept && await vis(p, s); ok['のこすボタンは見える（再生・テンポ・調・もどす・送る・印刷・ミキサー・追加・マス目）'] = kept;
  // メニュー
  await p.click('details[data-pop="menu"] > summary'); await p.waitForTimeout(200);
  const menu = await p.evaluate(() => [...document.querySelectorAll('details[data-pop="menu"] .dd > button')].filter((e) => e.getBoundingClientRect().height > 0).map((e) => e.id));
  ok['メニューは 14こだけ'] = menu.length === 14 && ['btnMidi', 'btnHist', 'btnNew', 'btnSave', 'btnOpen', 'btnExportJson', 'btnImportJson', 'btnMp3', 'btnWav', 'btnKtk', 'btnPresent', 'btnTeach', 'btnTheme', 'btnHelp'].every((i) => menu.includes(i));
  await p.keyboard.press('Escape');
  // 追加：メロディとリズムだけ
  await p.click('#addRow > summary'); await p.waitForTimeout(150);
  ok['追加は メロディとリズムだけ'] = (await vis(p, '#addMelody')) && (await vis(p, '#addDrum')) && !(await vis(p, '#addChord')) && !(await vis(p, '#addAudio'));
  await p.keyboard.press('Escape');
  // トラックは8つまで
  const n = await p.evaluate(() => { for (let i = 0; i < 12; i++) addTrack(i % 2 ? 'drum' : 'melody'); return song.tracks.length; });
  ok['トラックは8つまで'] = n === 8;
  // 近道
  await p.keyboard.press('F4'); await p.waitForTimeout(200);
  ok['楽器えらびの小窓の中でも、F4 で曲全体が開かない'] = await p.evaluate(() => !(document.querySelector('#dlgProj') || {}).open);
  await p.evaluate(() => { document.querySelectorAll('dialog').forEach((d) => d.open && d.close()); document.activeElement && document.activeElement.blur(); }); await p.mouse.click(900, 700);
  await p.keyboard.press('F4'); await p.keyboard.press('Control+/'); await p.keyboard.press('?'); await p.waitForTimeout(300);
  ok['近道で かくした機能が開かない（曲全体・機能をさがす・近道の一覧）'] = await p.evaluate(() => { const o = [...document.querySelectorAll('dialog')].filter((d) => d.open).map((d) => d.id); if (o.length) console.log('open', o.join(',')); return !o.length; });
  // 音を置く・もどす・再生は できる
  const n0 = await p.evaluate(() => { selectTrack(0); return track().notes.length; });
  await p.evaluate(() => { edit(() => { track().notes.push({ p: 60, s: 0, l: 24, v: 0.8 }); }, 'テスト'); draw(); });
  await p.keyboard.press('Control+z'); await p.waitForTimeout(100);
  ok['Ctrl+Z でもどせる'] = (await p.evaluate(() => track().notes.length)) === n0;
  await p.keyboard.press(' '); await p.waitForTimeout(300); const playing = await p.evaluate(() => player.on); await p.keyboard.press(' ');
  ok['スペースキーで再生できる'] = playing === true;
  // 楽譜の画面には行かない
  ok['画面はマス目のまま'] = await p.evaluate(() => ui.view === 'grid' && !ui.showScore);
  // ファイルに入る・開きなおしても授業モード
  const kept2 = await p.evaluate(() => { const j = JSON.parse(JSON.stringify(song)); const s = sanitizeSong(j); return s.locks.lite === true; });
  ok['曲ファイルに入る'] = kept2;
  await p.evaluate(() => { const s = newSong(); loadSong(sanitizeSong(s)); }); await p.waitForTimeout(300);
  ok['ふつうの曲を開くと、もとにもどる'] = await p.evaluate(() => !liteOn()) && await vis(p, '#btnProj');
  ok['古い曲（lite なし）は そのまま'] = await p.evaluate(() => { const s = sanitizeSong(newSong()); return !('lite' in s.locks) || s.locks.lite !== true; });
  // 楽譜の画面にいるときにオン → マス目へ
  await p.evaluate(() => { setView('score'); }); await p.waitForTimeout(400);
  await p.evaluate(() => { song.locks.lite = true; renderSettings(); }); await p.waitForTimeout(400);
  ok['楽譜の画面でオンにすると、マス目にもどる'] = await p.evaluate(() => ui.view === 'grid' && liteOn());
  if (process.argv[2]) await p.screenshot({ path: process.argv[2] + '/lite_pc.png' });
  // アドレスに ?jugyo
  const p2 = await c.newPage(); await p2.goto('http://localhost:8765/?notour&jugyo'); await p2.waitForTimeout(900);
  await p2.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d && d.open) d.close(); loadSong(sanitizeSong(newSong())); }); await p2.waitForTimeout(300);
  ok['?jugyo で開くと授業モード（曲に入っていなくても）'] = await p2.evaluate(() => liteOn() && !song.locks.lite) && !(await vis(p2, '#btnProj'));
  // スマホ
  const c3 = await b.newContext({ ...devices['iPhone 13'] }); const p3 = await c3.newPage(); p3.on('pageerror', (e) => errs.push(e.message));
  await p3.goto('http://localhost:8765/?notour&jugyo'); await p3.waitForTimeout(900);
  await p3.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d && d.open) d.close(); }); await p3.waitForTimeout(200);
  ok['スマホ：下のタブに「楽譜」が出ない'] = !(await vis(p3, '.phonenav [data-view="score"]')) && await vis(p3, '.phonenav [data-view="edit"]');
  if (process.argv[2]) await p3.screenshot({ path: process.argv[2] + '/lite_phone.png' });
  ok['エラーなし'] = errs.length === 0; if (errs.length) console.log(errs);
  let bad = 0; for (const [k, v] of Object.entries(ok)) { console.log(v ? 'OK ' : 'NG ', k); if (!v) bad++; }
  console.log(bad ? `NG ${bad}` : `ぜんぶ OK（${Object.keys(ok).length}項目）`);
  await b.close(); process.exit(bad ? 1 : 0);
})();
