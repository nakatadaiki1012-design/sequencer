// あたらしい入れ方：文字でフレーズ・小節 +N・Alt+クリック・Alt+←→・リズムをたたく・なぞって書く
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour');
  await p.waitForFunction(() => typeof loadSong === 'function');
  await p.waitForTimeout(500);
  const out = {};
  const load = (notes, key = 0) => p.evaluate(([notes, key]) => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); loadSong({ v: 2, title: 't', bpm: 120, bars: 4, key, tracks: [{ type: 'melody', name: 'm', inst: 'piano', notes }, { type: 'melody', name: 'm2', inst: 'flute', notes: [] }] }, { own: true }); setView('score'); ui.sc.input = true; ui.sc.cursor = 0; ui.sc.dur = 48; ui.sc.lastIns = null; renderScoreEdit(); }, [notes, key]);
  const notes = (i = 0) => p.evaluate((i) => song.tracks[i].notes.slice().sort((a, c) => a.s - c.s || a.p - c.p).map((n) => n.s + ':' + noteName(n.p, true) + ':' + n.l).join(' '), i);
  const pop = async (txt) => { await p.keyboard.press('Control+e'); await p.waitForTimeout(150); await p.keyboard.type(txt); await p.waitForTimeout(100); const hint = await p.evaluate(() => $('#popInHint').textContent); await p.keyboard.press('Enter'); await p.waitForTimeout(200); return hint; };
  // 1) 文字でフレーズ
  await load([]);
  out['ドレミファ ソ2 の見本'] = await pop('ドレミファ ソ2');
  out['ドレミファ ソ2'] = await notes();
  await load([]);
  await pop("c8 d e f g4 <ceg>2");
  out['c8 d e f g4 <ceg>2'] = await notes();
  await load([], 2);
  await pop("f g a bb c' r4");
  out["ニ長調 f g a bb c' r4（調号どおり・♭）"] = (await notes()) + ' / bb の書き方:' + await p.evaluate(() => track().notes.find((n) => n.p === 70).enh);
  await load([]);
  await pop('e2~ e4 d');
  out['タイ e2~ e4 d'] = await notes();
  // 2) +2 小節
  await load([{ s: 0, p: 60, l: 48 }, { s: 192, p: 62, l: 48 }]);
  await p.evaluate(() => { ui.sc.cursor = 192; });
  out['+2 の見本'] = await pop('+2');
  out['+2 のあと'] = (await notes()) + ' / 小節 ' + await p.evaluate(() => song.bars);
  // 3) Alt+←→・Alt+Shift+→
  await load([{ s: 0, p: 60, l: 48 }, { s: 48, p: 62, l: 48 }, { s: 96, p: 64, l: 48 }]);
  await p.evaluate(() => { ui.sc.input = false; ui.sc.sel = new Set(['0:60']); ui.sc.dur = 24; renderScoreEdit(); });
  await p.keyboard.press('Alt+ArrowRight'); await p.waitForTimeout(100);
  out['Alt+→（8分ずつ）'] = await notes();
  await p.keyboard.press('Alt+Shift+ArrowRight'); await p.waitForTimeout(100);
  out['Alt+Shift+→（長く）'] = await notes();
  // 4) Alt+クリックで、ほかのパートへコピー
  await load([{ s: 0, p: 72, l: 48 }, { s: 48, p: 74, l: 48 }]);
  await p.evaluate(() => { ui.sc.input = false; ui.sc.sel = new Set(['0:72', '48:74']); renderScoreEdit(); });
  await p.waitForTimeout(300);
  const tgt = await p.evaluate(() => { const L = $('#scoreEditView')._layout; const sys = L.systems[0]; const st = sys.staves.find((q) => q.pi === 1); const B = sys.bars[1]; const r = $('#scoreEditView svg').getBoundingClientRect(); const k = r.width / L.width; return { x: r.left + (B.x0 + 20) * k, y: r.top + (st.top + 16) * k }; });
  await p.keyboard.down('Alt'); await p.mouse.click(tgt.x, tgt.y); await p.keyboard.up('Alt'); await p.waitForTimeout(200);
  out['Alt+クリック：2パート目の2小節目へ'] = await notes(1);
  // 5) リズムをたたく：4分・8分・8分・2分（少しおくれてたたく人のまね：いつも 40ms おそい）
  await load([{ s: 0, p: 67, l: 48 }]);
  await p.evaluate(() => { ui.sc.cursor = 192; renderScoreEdit(); });
  await p.keyboard.press('y'); await p.waitForTimeout(100);
  await p.evaluate(async () => {
    const T = ui.sc.tap; const spb = T.spb;
    const ev = (type) => dispatchEvent(new KeyboardEvent(type, { key: ' ', code: 'Space', bubbles: true }));
    const at = (beat) => new Promise((res) => { const f = () => { if (T.ctx.currentTime >= T.start + beat * spb + 0.04) res(); else requestAnimationFrame(f); }; f(); });
    const seq = [[0, 0.9], [1, 0.4], [1.5, 0.4], [2, 1.9]];
    for (const [b0, len] of seq) { await at(b0); ev('keydown'); await at(b0 + len); ev('keyup'); }
    ev('keydown'); ev('keyup');
  });
  await p.evaluate(() => { const T = ui.sc.tap; T.taps.pop(); });
  await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  out['たたいたリズム（2小節目）'] = (await notes()).split(' ').slice(1).map((x) => x.split(':')[0] + '/' + x.split(':')[2]).join(' ');
  out['つぎは高さモード'] = await p.evaluate(() => ui.sc.repitch);
  for (const k of ['c', 'd', 'e', 'f', 'g']) { await p.keyboard.press(k); await p.waitForTimeout(60); }
  out['高さを打ったあと'] = await notes();
  // 6) なぞって書く（マウス）
  await load([]);
  await p.evaluate(() => { ui.sc.dur = 24; scDrawToggle(); });
  await p.waitForTimeout(200);
  const g = await p.evaluate(() => { const L = $('#scoreEditView')._layout; const sys = L.systems[0]; const st = sys.staves.find((q) => q.pi === 0); const B = sys.bars[0]; const r = $('#scoreEditView svg').getBoundingClientRect(); const k = r.width / L.width; return { x0: r.left + (B.x0 + 14) * k, x1: r.left + (B.x1 - 6) * k, y0: r.top + (st.top + 32) * k, y1: r.top + (st.top + 4) * k }; });
  await p.mouse.move(g.x0, g.y0); await p.mouse.down();
  for (let i = 1; i <= 24; i++) await p.mouse.move(g.x0 + (g.x1 - g.x0) * i / 24, g.y0 + (g.y1 - g.y0) * i / 24);
  await p.mouse.up(); await p.waitForTimeout(200);
  out['なぞった（8分・右上がり）'] = await notes();
  console.log(JSON.stringify({ ...out, errs }, null, 1));
  await b.close();
})();
