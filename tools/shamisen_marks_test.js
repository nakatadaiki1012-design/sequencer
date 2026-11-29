// 三味線の奏法（ス・ハ・ウ・スリ）と左手の指（Ⅰ・Ⅱ・Ⅲ）、篠笛の指づかい
// 使い方：node tools/shamisen_marks_test.js [写真を置くフォルダ]
const { chromium } = require('playwright');
const os = require('os');
const path = require('path');
const SHOT = process.argv[2] || os.tmpdir();
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 1000 }, deviceScaleFactor: 2 });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour');
  await p.waitForFunction(() => typeof loadSong === 'function');
  await p.waitForTimeout(500);
  const out = {};
  const N = (ps, l = 48) => ps.map((pp, i) => ({ s: i * l, p: pp, l }));
  // 三味線：記号ボックスでつける
  await p.evaluate((notes) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    loadSong({ v: 2, title: '三味線', bpm: 100, bars: 2, key: 0, tracks: [{ type: 'melody', name: '三味線', inst: 'shamisen', notes }] }, { own: true });
    setView('score');
    setTabMode(track(), 'both');
  }, N([48, 50, 53, 55, 60, 62, 65, 67]));
  await p.waitForTimeout(600);
  const sel = (i) => p.evaluate((i) => { const n = track().notes[i]; ui.sc.sel = new Set([n.s + ':' + n.p]); ui.sc.cursor = n.s; renderScoreEdit(); }, i);
  await p.evaluate(() => scPalette(false));
  await p.waitForTimeout(300);
  out['記号ボックスに三味線（開いている）'] = await p.evaluate(() => { const s = document.querySelector('#dlgSym details[data-sec="三味線"]'); return !!s && s.open && [...s.querySelectorAll('button')].map((x) => x.textContent).join(' '); });
  const press = (t) => p.evaluate((t) => [...document.querySelectorAll('#dlgSym details[data-sec="三味線"] button')].find((x) => x.textContent === t).click(), t);
  await sel(1); await press('ス'); await press('Ⅰ');
  await sel(2); await press('ハ'); await press('Ⅱ');
  await sel(3); await press('ウ'); await press('Ⅲ');
  await sel(5); await press('スリ');
  await p.waitForTimeout(400);
  out['音についた記号'] = await p.evaluate(() => track().notes.map((n) => (n.art || []).join('+') + (n.fg ? '/' + n.fg : '')).join(' '));
  out['文化譜の奏法の字'] = await p.evaluate(() => [...document.querySelectorAll('#scoreEditView .smart')].map((t) => t.textContent).join(' '));
  out['文化譜の指'] = await p.evaluate(() => [...document.querySelectorAll('#scoreEditView .smfg')].map((t) => t.textContent).join(' '));
  out['五線の上の指もⅠⅡⅢ'] = await p.evaluate(() => [...document.querySelectorAll('#scoreEditView .fing')].map((t) => t.textContent).join(' '));
  await p.evaluate(() => { $('#dlgSym').close(); ui.sc.sel = new Set(); renderScoreEdit(); });
  await (await p.$('#scoreEditView svg')).screenshot({ path: path.join(SHOT, 'shamisen_marks.png') });
  // ほかの楽器では、三味線の記号はたたんである
  await p.evaluate(() => { try { localStorage.removeItem('otsumiki-palshut'); } catch (e) {} loadSong({ v: 2, title: 'f', bpm: 100, bars: 1, key: 0, tracks: [{ type: 'melody', name: 'フルート', inst: 'flute', notes: [{ s: 0, p: 72, l: 48 }] }] }, { own: true }); setView('score'); scPalette(false); });
  await p.waitForTimeout(300);
  out['フルートでは三味線はたたむ'] = await p.evaluate(() => { const s = document.querySelector('#dlgSym details[data-sec="三味線"]'); const r = !!s && !s.open; $('#dlgSym').close(); return r; });
  await p.evaluate(() => { const d = $('#dlgSym'); if (d && d.open) d.close(); });
  // 篠笛：八本調子。呂の 筒・一〜七、甲の 1〜3、半音
  await p.evaluate((notes) => { loadSong({ v: 2, title: '篠笛', bpm: 100, bars: 4, key: 0, tracks: [{ type: 'melody', name: '篠笛', inst: 'flute', notes }] }, { own: true }); scoreSettings().finger = 'shino8'; setView('score'); }, N([69, 72, 74, 76, 77, 79, 81, 83, 84, 86, 88, 73, 78, 89, 96, 98]));
  await p.waitForTimeout(700);
  out['篠笛 八本調子の字'] = await p.evaluate(() => [...document.querySelectorAll('#scoreEditView .shinol')].map((t) => t.textContent).join(' '));
  out['篠笛 一の穴（歌口→管尻）'] = await p.evaluate(() => { const g = document.querySelectorAll('#scoreEditView g.shino')[1]; return [...g.querySelectorAll('circle')].map((c) => (c.getAttribute('fill') === '#111' ? '●' : '○')).join(''); });
  await (await p.$('#scoreEditView svg')).screenshot({ path: path.join(SHOT, 'shinobue.png') });
  // 六本調子にすると、同じ音でも字がかわる（六本：一＝B♭）
  await p.evaluate(() => { scoreSettings().finger = 'shino6'; renderScoreEdit(); });
  await p.waitForTimeout(400);
  out['篠笛 六本調子の字'] = await p.evaluate(() => [...document.querySelectorAll('#scoreEditView .shinol')].map((t) => t.textContent).join(' '));
  // リコーダーはいつもどおり
  await p.evaluate(() => { scoreSettings().finger = 'baroque'; renderScoreEdit(); });
  await p.waitForTimeout(400);
  out['リコーダーはいつもどおり'] = await p.evaluate(() => document.querySelectorAll('#scoreEditView g.finger').length > 0 && document.querySelectorAll('#scoreEditView g.shino').length === 0);
  console.log(JSON.stringify({ ...out, errs }, null, 1));
  await b.close();
})();
