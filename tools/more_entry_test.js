// コードに合わせる・予測の候補いくつか・手拍子・口ドラム・鼻歌・ふんいき・スマホではじく
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const ctx = await b.newContext({ viewport: { width: 1300, height: 900 }, permissions: ['microphone'] });
  await ctx.addInitScript(() => {
    class FakeSR { constructor() { window.__sr = this; } start() { this.started = true; } stop() { this.started = false; if (this.onend) this.onend(); } }
    window.SpeechRecognition = FakeSR;
    window.__say = (txt) => { const res = Object.assign([{ transcript: txt }], { isFinal: true }); window.__sr.onresult({ resultIndex: 0, results: [res] }); };
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour');
  await p.waitForFunction(() => typeof loadSong === 'function');
  await p.waitForTimeout(500);
  const out = {};
  const load = (notes, extra = []) => p.evaluate(([notes, extra]) => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); loadSong({ v: 2, title: 't', bpm: 120, bars: 4, key: 0, tracks: [{ type: 'melody', name: 'm', inst: 'piano', notes }, ...extra] }, { own: true }); setView('score'); selectTrack(0, false); ui.sc.input = true; ui.sc.cursor = 0; ui.sc.dur = 48; ui.sc.lastIns = null; ui.sc.rhy = null; renderScoreEdit(); }, [notes, extra]);
  const notes = () => p.evaluate(() => song.tracks[0].notes.slice().sort((a, c) => a.s - c.s || a.p - c.p).map((n) => n.s + ':' + noteName(n.p, true) + ':' + n.l).join(' '));
  const type = async (s) => { for (const c of s) { await p.keyboard.press(c); await p.waitForTimeout(40); } await p.waitForTimeout(150); };
  // 1) コードに合わせる：C のコードの小節で、レ（D4）の所をクリック → ミ か ド
  await load([], [{ type: 'chord', name: 'c', chords: [{ r: 0, q: 'M' }, { r: 7, q: '7' }, null, null] }]);
  await p.evaluate(() => { lsSet('otsumiki-chordsnap', '1'); renderScoreEdit(); });
  await p.waitForTimeout(300);
  const clickAt = async (bar, beat, sp) => { const pt = await p.evaluate(([bar, beat, sp]) => { const L = $('#scoreEditView')._layout; const sys = L.systems.find((s) => s.bars.some((B) => B.b === bar)); const B = sys.bars.find((B) => B.b === bar); const st = sys.staves.find((q) => q.pi === 0); const rel = beat * 48; let x = B.xs[0]; for (let i = 0; i < B.ticks.length - 1; i++) if (rel >= B.ticks[i]) x = B.xs[i] + ((Math.min(rel, B.ticks[i + 1]) - B.ticks[i]) / (B.ticks[i + 1] - B.ticks[i] || 1)) * (B.xs[i + 1] - B.xs[i]); const r = $('#scoreEditView svg').getBoundingClientRect(); const k = r.width / L.width; return { x: r.left + (x + 3) * k, y: r.top + (st.top + 32 - sp * 4) * k }; }, [bar, beat, sp]); await p.mouse.click(pt.x, pt.y); await p.waitForTimeout(200); };
  await clickAt(0, 0, -1); // D4
  await clickAt(1, 0, 3);  // A4 → G7 のコード（ソ シ レ ファ）
  out['コード合わせ：C でレ・G7 でラ'] = await notes();
  await p.evaluate(() => lsSet('otsumiki-chordsnap', '0'));
  // 2) 予測の候補がいくつか：ド レ ミ（音階）→ 候補、Tab でつぎ、Enter で入れる
  await load([]);
  await type('cdecdef');
  const pr = () => p.evaluate(() => ui.sc.pred ? `${ui.sc.pred.kind} ${ui.sc.pred.i + 1}/${ui.sc.pred.n}: ` + ui.sc.pred.notes.map((n) => noteName(n.p, true) + ':' + n.l).join(' ') + ' / ' + document.querySelector('#predChip').textContent : 'なし');
  out['候補1'] = await pr();
  await p.keyboard.press('Tab'); await p.waitForTimeout(150);
  out['Tab → 候補2'] = await pr();
  await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  out['Enter で入れた'] = await notes();
  // 3) 手拍子（マイク）：4分・4分・2分 の手拍子（いつも 30ms おそい）
  await load([{ s: 0, p: 67, l: 48 }]);
  await p.evaluate(() => { ui.sc.cursor = 192; renderScoreEdit(); scTapRhythm(true); });
  await p.waitForTimeout(400);
  out['手拍子：マイク'] = await p.evaluate(() => !!(ui.sc.tap && ui.sc.tap.clap) + ' / ' + $('#tapPad').textContent.slice(0, 12));
  await p.evaluate(() => { const T = ui.sc.tap; for (const bt of [0, 1, 2, 4]) T.onClap(T.start + bt * T.spb + 0.03); });
  await p.evaluate(() => tapStop(true));
  await p.waitForTimeout(150);
  out['手拍子のあと'] = await notes();
  out['マイクとめた'] = await p.evaluate(() => !ui.sc.tap);
  // 4) 口ドラム：Ctrl+E と 声
  await load([], [{ type: 'drum', name: 'd', kit: 'drums', grid: {} }]);
  await p.evaluate(() => { selectTrack(1, false); ui.sc.cursor = 0; ui.sc.dur = 24; renderScoreEdit(); });
  await p.keyboard.press('Control+e'); await p.waitForTimeout(150); await p.keyboard.type('ドン ツ タン ツ ドン+シャーン! ウン タン'); await p.waitForTimeout(100);
  out['口ドラムの見本'] = await p.evaluate(() => $('#popInHint').textContent);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  const grid = () => p.evaluate(() => JSON.stringify(song.tracks[1].grid));
  out['口ドラム Ctrl+E'] = await grid();
  await p.evaluate(() => { scMouthDrum(); __say('ぶんちっぱんちっ'); });
  out['口ドラム 声（ひらがな）'] = await grid();
  await p.evaluate(() => scSpeakStop());
  // 5) 鼻歌：ド(4分) レ(4分) ミ(2分)…（すこしふらつく）
  await load([]);
  await p.evaluate(() => { scHumRec(); });
  await p.waitForTimeout(500);
  out['鼻歌：はじめた'] = await p.evaluate(() => !!ui.sc.hum + ' / mic ' + (typeof Mic !== 'undefined' && Mic.on));
  await p.evaluate(() => { const H = ui.sc.hum; const at = (bt) => H.start + bt * H.spb + 0.09 + 0.02; H.onEv('on', 60, at(0)); H.onEv('on', 62, at(1)); H.onEv('on', 63, at(2)); H.onEv('off', 63, at(3.9)); H.onEv('on', 67, at(4)); H.onEv('off', 67, at(4.45)); });
  await p.evaluate(() => humStop(true));
  out['鼻歌のあと（ミ♭はミに）'] = await notes();
  // 6) ふんいき
  await load([{ s: 0, p: 60, l: 24 }, { s: 24, p: 62, l: 24 }, { s: 48, p: 64, l: 24 }, { s: 72, p: 65, l: 24 }, { s: 96, p: 67, l: 48 }, { s: 144, p: 69, l: 24 }, { s: 168, p: 71, l: 24 }]);
  await p.evaluate(() => { ui.sc.input = false; ui.sc.sel = new Set(track().notes.map((n) => n.s + ':' + n.p)); scMood('bounce'); });
  out['はずむ'] = await notes();
  await p.evaluate(() => scMood('straight'));
  out['まっすぐ'] = await notes();
  await p.evaluate(() => scMood('minor'));
  out['悲しく（短調）'] = await notes();
  await p.keyboard.press('h'); await p.waitForTimeout(150);
  out['H のメニュー'] = await p.evaluate(() => [...document.querySelectorAll('.ctxmenu button')].map((x) => x.textContent).join(' / '));
  await p.keyboard.press('2'); await p.waitForTimeout(150);
  out['2＝明るく'] = await notes();
  await p.screenshot({ path: '/tmp/claude-0/-home-user-sequencer/1fd52628-984d-5b2e-8540-c986d0f14b2b/scratchpad/more.png' });
  // 7) スマホ：はじく
  const ph = await b.newContext({ ...devices['iPhone 13'] });
  const q = await ph.newPage();
  q.on('pageerror', (e) => errs.push('phone: ' + e.message));
  await q.goto('http://localhost:8765/?notour');
  await q.waitForFunction(() => typeof loadSong === 'function');
  await q.waitForTimeout(500);
  await q.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); loadSong({ v: 2, title: 't', bpm: 100, bars: 4, key: 0, tracks: [{ type: 'melody', name: 'm', inst: 'piano', notes: [{ s: 0, p: 64, l: 48 }, { s: 48, p: 67, l: 48 }] }] }, { own: true }); setView('score'); ui.sc.input = false; ui.sc.sel = new Set(['0:64']); renderScoreEdit(); });
  await q.waitForTimeout(500);
  const flick = (dx, dy) => q.evaluate(async ([dx, dy]) => {
    const el = [...document.querySelectorAll('#scoreEditView .nh')].find((x) => x.dataset.s === '0');
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const ev = (type, xx, yy, tgt) => tgt.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: xx, clientY: yy, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
    ev('pointerdown', x, y, el);
    for (let i = 1; i <= 5; i++) { ev('pointermove', x + (dx * i) / 5, y + (dy * i) / 5, window); await new Promise((r2) => setTimeout(r2, 16)); }
    ev('pointerup', x + dx, y + dy, window);
    await new Promise((r2) => setTimeout(r2, 150));
    return track().notes.map((n) => n.s + ':' + noteName(n.p, true) + ':' + n.l).join(' ') + ' / えらんだ音の touch-action: ' + (document.querySelector('#scoreEditView .nh[data-s="0"]') || {}).style?.touchAction;
  }, [dx, dy]);
  out['はじく：上'] = await flick(0, -50);
  out['はじく：右（長く）'] = await flick(50, 0);
  await ph.close();
  out.errs = errs;
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
