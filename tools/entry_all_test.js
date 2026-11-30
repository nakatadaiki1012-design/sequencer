// 入力のしやすさ（まとめて）：MuseScore式キー・Esc・リズムだけかえる・記号ごと貼りつけ・和音ボタン・ピアノロール
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour');
  await p.waitForFunction(() => typeof loadSong === 'function');
  await p.waitForTimeout(500);
  const out = {};
  const load = (notes, extra = {}, view = 'score') => p.evaluate(([notes, extra, view]) => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); loadSong({ v: 2, title: 't', bpm: 100, bars: 4, key: 0, tracks: [{ type: 'melody', name: 'm', inst: 'piano', notes, ...extra }] }, { own: true }); setView(view); if (ui.sc) { ui.sc.input = false; ui.sc.dur = 48; } if (view === 'score') renderScoreEdit(); }, [notes, extra, view]);
  const notes = () => p.evaluate(() => track().notes.slice().sort((a, c) => a.s - c.s || a.p - c.p).map((n) => n.s + ':' + n.p + ':' + n.l).join(' '));
  const keys = async (...ks) => { for (const k of ks) { await p.keyboard.press(k); await p.waitForTimeout(60); } };
  // MuseScore式：↑＝半音
  await load([{ s: 0, p: 60, l: 48 }]);
  await p.evaluate(() => { localStorage.setItem('otsumiki-durkeys', 'musescore'); ui.sc.sel = new Set(['0:60']); renderScoreEdit(); });
  await keys('ArrowUp');
  const a1 = await notes();
  await keys('Shift+ArrowUp');
  out['MuseScore式 ↑ / Shift+↑'] = a1 + ' → ' + await notes();
  await p.evaluate(() => localStorage.setItem('otsumiki-durkeys', 'otsumiki'));
  await keys('ArrowUp');
  out['ふつう ↑（音階）'] = await notes();
  // Esc 1回で入力モードをやめる
  await load([]);
  await p.evaluate(() => { ui.sc.input = true; ui.sc.cursor = 0; renderScoreEdit(); });
  await keys('c', 'd', 'Escape');
  out['C D のあと Esc 1回'] = await p.evaluate(() => (ui.sc.input ? '入力のまま' : '選択モード') + ' / えらんだ数 ' + ui.sc.sel.size);
  // Alt+R：4分音符3つ → 8分音符にそろえる
  await load([{ s: 0, p: 60, l: 48 }, { s: 48, p: 62, l: 48 }, { s: 96, p: 64, l: 48 }, { s: 144, p: 65, l: 48 }]);
  await p.evaluate(() => { ui.sc.sel = new Set(['0:60', '48:62', '96:64']); ui.sc.dur = 24; renderScoreEdit(); });
  await keys('Alt+r');
  out['Alt+R（8分に）'] = await notes();
  // 記号ごと貼りつけ
  await load([{ s: 0, p: 60, l: 48 }, { s: 48, p: 62, l: 48 }, { s: 96, p: 64, l: 96 }], { slurs: [{ s: 0, e: 96 }], dyn: [{ t: 0, v: 'p' }], hairpins: [{ s: 0, e: 144, k: 'cresc' }] });
  await p.evaluate(() => { ui.sc.sel = new Set(); ui.sc.cursor = 0; renderScoreEdit(); });
  await keys('Control+Shift+ArrowRight', 'Control+c', 'Control+ArrowRight', 'Control+v');
  out['貼りつけた記号'] = await p.evaluate(() => JSON.stringify({ slurs: track().slurs, dyn: track().dyn, hp: track().hairpins.map((h) => h.s + '-' + h.e) }));
  // 和音ボタン（パレット）：ド・ミ・ソ → 1つの和音、→ で次へ
  await load([]);
  await p.evaluate(() => { ui.sc.input = true; ui.sc.cursor = 0; ui.sc.lastIns = null; renderScorePal(); renderScoreEdit(); });
  await p.click('#scChordMode');
  for (const l of [0, 2, 4]) await p.click(`#scorePal .snote[data-l="${l}"]`);
  await keys('ArrowRight');
  await p.click('#scorePal .snote[data-l="3"]');
  out['和音ボタン：ドミソ → 次にファ'] = await notes();
  await p.click('#scChordMode');
  // ピアノロール：1回目のクリックでえらぶ・2回目で消す、新しい音の長さ、貼りつけの位置
  await load([{ s: 0, p: 60, l: 48 }], {}, 'grid');
  await p.waitForTimeout(300);
  const at = (t, pitch) => p.evaluate(([t, pitch]) => { const sc = $('#scroller'); const r = sc.getBoundingClientRect(); const rows = rowsFor(track()); const ri = rows.findIndex((q) => q.p === pitch); sc.scrollTop = Math.max(0, RH + ri * rowH(track()) - 200); const rh = rowH(track()); return { x: r.left + LW + t * ppt() - sc.scrollLeft + 4, y: r.top + RH + ri * rh + rh / 2 - sc.scrollTop }; }, [t, pitch]);
  let q = await at(10, 60);
  await p.mouse.click(q.x, q.y); await p.waitForTimeout(150);
  out['ピアノロール1回目'] = (await notes()) + ' / えらんだ ' + await p.evaluate(() => nsel.size);
  q = await at(10, 60);
  await p.mouse.click(q.x, q.y); await p.waitForTimeout(150);
  out['ピアノロール2回目'] = (await notes()) || '消えた';
  q = await at(96, 64);
  await p.mouse.move(q.x, q.y); await p.mouse.down(); await p.mouse.move(q.x + 120, q.y, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(150);
  const l1 = await p.evaluate(() => track().notes[0].l);
  q = await at(384, 67);
  await p.mouse.click(q.x, q.y); await p.waitForTimeout(150);
  out['のばした長さ → つぎの音の長さ'] = l1 + ' → ' + await p.evaluate(() => track().notes.find((n) => n.s >= 384).l);
  // 貼りつけ：さいごにおした所へ
  await p.evaluate(() => { nsel = new Set([track().notes[0]]); selCopy(); });
  q = await at(576, 60);
  await p.mouse.click(q.x, q.y); await p.waitForTimeout(150); // 何もない所（えらぶのをやめる）
  await p.evaluate(() => selPaste());
  out['貼りつけた位置（4小節目でおした）'] = await notes();
  // スマホ：入力ボタン・和音ボタン
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  const m = await ctx.newPage();
  m.on('pageerror', (e) => errs.push('phone: ' + e.message));
  await m.goto('http://localhost:8765/?notour');
  await m.waitForFunction(() => typeof loadSong === 'function');
  await m.waitForTimeout(500);
  await m.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); loadSong({ v: 2, title: 't', bpm: 100, bars: 4, key: 0, tracks: [{ type: 'melody', name: 'm', inst: 'piano', notes: [] }] }, { own: true }); setView('score'); ui.sc.input = false; ui.sc.cursor = 0; ui.sc.lastIns = null; renderPhonePad(); renderScoreEdit(); });
  await m.waitForTimeout(300);
  out['スマホのボタン'] = await m.evaluate(() => [...document.querySelectorAll('#phonePad .pp-durs .pp-btn')].map((x) => x.textContent.trim()).join(' '));
  await m.tap('#phonePad [data-x="chordmode"]');
  for (const l of [0, 2, 4]) await m.tap(`#phonePad .pp-note[data-l="${l}"]`);
  out['スマホ和音'] = await m.evaluate(() => track().notes.map((n) => n.s + ':' + n.p).join(' '));
  await m.screenshot({ path: process.env.SHOT || '/tmp/pad.png' });
  console.log(JSON.stringify({ ...out, errs }, null, 1));
  await b.close();
})();
