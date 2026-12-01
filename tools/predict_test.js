// 予測入力（Tab）・あいだを音階でうめる・声で入れる（聞きとりはにせもので）
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1300, height: 900 } });
  // にせの「声の聞きとり」：テストから結果を送る
  await ctx.addInitScript(() => {
    class FakeSR { constructor() { window.__sr = this; this.started = false; } start() { this.started = true; } stop() { this.started = false; if (this.onend) this.onend(); } }
    window.SpeechRecognition = FakeSR;
    window.__say = (txt, final = true) => { const r = window.__sr; const alt = { transcript: txt }; const res = Object.assign([alt], { isFinal: final }); r.onresult({ resultIndex: 0, results: [res] }); };
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour');
  await p.waitForFunction(() => typeof loadSong === 'function');
  await p.waitForTimeout(500);
  const out = {};
  const load = (notes, key = 0) => p.evaluate(([notes, key]) => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); loadSong({ v: 2, title: 't', bpm: 120, bars: 4, key, tracks: [{ type: 'melody', name: 'm', inst: 'piano', notes }] }, { own: true }); setView('score'); ui.sc.input = true; ui.sc.cursor = 0; ui.sc.dur = 48; ui.sc.lastIns = null; renderScoreEdit(); }, [notes, key]);
  const notes = () => p.evaluate(() => song.tracks[0].notes.slice().sort((a, c) => a.s - c.s || a.p - c.p).map((n) => n.s + ':' + noteName(n.p, true) + ':' + n.l).join(' '));
  const pred = () => p.evaluate(() => (ui.sc.pred ? ui.sc.pred.kind + ' ' + ui.sc.pred.notes.map((n) => n.s + ':' + noteName(n.p, true) + ':' + n.l).join(' ') : 'なし') + ' / うすい音符 ' + document.querySelectorAll('#predG .pn').length + ' / ボタン ' + !!document.querySelector('#predChip'));
  const type = async (s) => { for (const c of s) { await p.keyboard.press(c); await p.waitForTimeout(40); } await p.waitForTimeout(150); };
  // 1) 同じ形のつづき：ド レ ミ ド | (ドレミド をもう一度?) → 「ソ ラ シ」と打つと、ソ ラ シ ソ のつづきが出る（調の中で）
  await load([]);
  await type('cdec');           // 1小節目：ド レ ミ ド
  await type('ef');             // 2小節目：ミ ファ
  out['ドレミド ミファ のあと（候補なし？）'] = await pred();
  await type('g');              // ミ ファ ソ
  out['ドレミド ミファソ のあと'] = await pred();
  await load([]);
  await type('cdecgab');        // ド レ ミ ド ｜ ソ ラ シ → 形「上・上」で、つづき ソ（ドレミ→ド のように 1音目にもどる）
  out['ドレミド ソラシ のあと'] = await pred();
  await p.keyboard.press('Tab'); await p.waitForTimeout(250);
  if (await p.evaluate(() => ui.sc.predCycled)) { await p.keyboard.press('Enter'); await p.waitForTimeout(250); }
  out['Tab（候補がいくつかなら Tab → Enter）のあと'] = await notes();
  // 2) 小節のはじめ：前の小節をくり返す
  await load([]);
  await p.evaluate(() => { ui.sc.dur = 96; });
  await type('ce');
  out['2分 ド ミ のあと（小節のはじめ）'] = await pred();
  await p.keyboard.press('Shift+Tab'); await p.waitForTimeout(250);
  out['Shift+Tab（1つだけ）'] = await notes();
  // 3) すぐ先に音がある：音階でつなぐ
  await load([{ s: 192, p: 72, l: 48 }]);
  await p.evaluate(() => { ui.sc.dur = 48; });
  await type('c');
  out['ド のあと、2小節目のド(上)まで'] = await pred();
  await p.evaluate(() => { ui.sc.dur = 24; renderScoreEdit(); });
  await p.waitForTimeout(150);
  out['8分にすると'] = await pred();
  // ボタンをクリックして入れる
  await p.click('#predChip'); await p.waitForTimeout(250);
  out['ボタンをクリック'] = await notes();
  // 4) 打ちつづければ無視：候補が出ていても d を打てば d が入る
  await load([]);
  await type('cdecgab');
  await type('d');
  out['候補を無視して d'] = await notes();
  // 5) 予測を切る
  await p.evaluate(() => predToggle());
  await p.waitForTimeout(150);
  out['予測オフ'] = await pred();
  await p.evaluate(() => predToggle());
  // 6) あいだを音階でうめる（えらんだ2音）
  await load([{ s: 0, p: 60, l: 48 }, { s: 192, p: 67, l: 48 }]);
  await p.evaluate(() => { ui.sc.input = false; ui.sc.dur = 24; ui.sc.sel = new Set(['0:60', '192:67']); scFillSel(); });
  out['ド〜ソのあいだ（8分）'] = await notes();
  // 7) 声で
  await load([]);
  await p.evaluate(() => { scSpeak(); });
  out['声：はじめた'] = await p.evaluate(() => !!(window.__sr && window.__sr.started) + ' / ' + !!document.querySelector('#spkHud'));
  await p.evaluate(() => __say('ドレミファソ'));
  out['声：ドレミファソ'] = await notes();
  await p.evaluate(() => __say('8分 ラ シ たかいド'));
  out['声：8分 ラ シ たかいド'] = await notes();
  await p.evaluate(() => __say('休み シのフラット 2分'));
  out['声：休み シのフラット 2分'] = await notes();
  await p.evaluate(() => __say('もどす'));
  out['声：もどす'] = await notes();
  await p.evaluate(() => __say('どれみ'));
  out['声：ひらがな どれみ'] = await notes();
  out['声の文→書き方'] = await p.evaluate(() => ['四分音符 ド ソ', 'ドのシャープ レ', 'ひくいラ 付点4分 ソ', 'はちぶ', 'ミ 全音符'].map((t) => t + ' → ' + JSON.stringify(speechToPhrase(t))).join(' ｜ '));
  await p.evaluate(() => __say('おわり'));
  out['声：おわり'] = await p.evaluate(() => !!(window.__sr && window.__sr.started) + ' / ' + !!document.querySelector('#spkHud'));
  await p.screenshot({ path: '/tmp/claude-0/-home-user-sequencer/1fd52628-984d-5b2e-8540-c986d0f14b2b/scratchpad/pred.png' });
  out.errs = errs;
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
