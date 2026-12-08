// 画面から入れる：5連・7連／ドラムのロール・強弱・文字／休符のフェルマータ／装飾音符の♯♭／破線スラー／2つの音のグリッサンド／パートの設定の「とちゅうで持ちかえ」
// 曲ファイルに書き出して読みなおしても、同じ楽譜になること
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1366, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  p.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'Ribbon Crasher' : undefined));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    loadSong({ v: 2, title: 't', bpm: 100, bars: 4, key: 0, tracks: [
      { type: 'melody', name: 'Flute', inst: 'flute', notes: [{ s: 0, p: 72, l: 48 }, { s: 48, p: 74, l: 48 }, { s: 96, p: 76, l: 48 }, { s: 144, p: 77, l: 48 }, { s: 192, p: 72, l: 48, gr: 70 }, { s: 240, p: 79, l: 48 }, { s: 288, p: 67, l: 48 }, { s: 384, p: 60, l: 48 }, { s: 480, p: 72, l: 96 }], slurs: [{ s: 48, e: 144 }] },
      { type: 'drum', name: 'Perc', kit: 'drums', grid: { snare: { 0: 1, 48: 1, 96: 1 }, kick: { 0: 1 } } },
    ] });
    cur = 0; setView('score'); });
  await p.waitForTimeout(600);
  const r = {};
  const ev = (f, a) => p.evaluate(f, a);
  // 5連：1つめの4分音符をえらんで、記号ボックスの「5」
  await ev(() => { ui.sc.sel = new Set(['0:72']); scPalette(false); });
  await ev((q) => document.querySelector(q).click(), '#dlgSym [data-tup="5"]'); await p.waitForTimeout(200);
  r.五連 = await ev(() => song.tracks[0].notes.filter((n) => n.tup && n.tup[0] === 5).map((n) => n.s + '/' + n.l + '/' + n.tup.join(':')).join(' '));
  // 7連：Ctrl+7（2つめの4分音符）
  await ev(() => { ui.sc.sel = new Set(['48:74']); });
  await p.keyboard.press('Control+7'); await p.waitForTimeout(200);
  r.七連 = await ev(() => song.tracks[0].notes.filter((n) => n.tup && n.tup[0] === 7).length);
  // 休符のフェルマータ：休符（3小節目のはじめ＝384 の前の 336）にカーソル
  await ev(() => { ui.sc.sel = new Set(); ui.sc.cursor = 336; scArt('ferm'); });
  r.休符 = await ev(() => JSON.stringify(song.tracks[0].restMarks));
  // 装飾音符の♯♭：装飾音符つきの音をえらんで「♯で」
  await ev(() => { ui.sc.sel = new Set(['192:72']); });
  await ev((q) => document.querySelector(q).click(), '#dlgSym [data-gre="1"]'); await p.waitForTimeout(100);
  r.装飾 = await ev(() => song.tracks[0].notes.find((n) => n.s === 192).gre);
  // 破線スラー：スラーのある音をえらんで、ボタン1回＝破線
  await ev(() => { ui.sc.sel = new Set(['96:76']); });
  await ev((q) => document.querySelector(q).click(), '#dlgSym #palSlurD'); await p.waitForTimeout(100);
  r.スラー = await ev(() => song.tracks[0].slurs.map((x) => x.d || 0).join());
  // グリッサンド：2つの音（240 と 288）をえらんで
  await ev(() => { ui.sc.sel = new Set(['240:79', '288:67']); });
  await ev((q) => document.querySelector(q).click(), '#dlgSym [data-art="gliss"]'); await p.waitForTimeout(100);
  r.グリッサンド = await ev(() => song.tracks[0].notes.filter((n) => (n.art || []).includes('gliss')).map((n) => n.s).join());
  // パートの設定：とちゅうで持ちかえ（3小節目からピッコロ）
  await ev(() => partDlg(song.tracks[0].id));
  await p.click('#ptIcAdd');
  await p.fill('#dlgPart .icrow:last-child .icBar', '3');
  await p.selectOption('#dlgPart .icrow:last-child .icInst', 'piccolo');
  await p.click('#ptOk'); await p.waitForTimeout(300);
  r.持ちかえ = await ev(() => JSON.stringify(song.tracks[0].instChg));
  // ドラム：ロール（マス目で打音をえらんで、ボタン）・強弱・文字
  await ev(() => { selectTrack(1); setView('grid'); });
  await p.waitForTimeout(300);
  await ev(() => { nsel = new Set(['snare|48', 'snare|96']); updateSelBar(); });
  r.ロールのボタン = await ev(() => !document.querySelector('#selRoll').hidden);
  await p.click('#selRoll'); await p.waitForTimeout(100);
  r.ロール1 = await ev(() => JSON.stringify(song.tracks[1].gx));
  await p.click('#selRoll'); await p.waitForTimeout(100);
  r.ロール2 = await ev(() => song.tracks[1].gx.snare[48].trem);
  await ev(() => { setView('score'); ui.sc.cursor = 0; scDynamic('f'); ui.sc.cursor = 96; scStaffText(); });
  await p.waitForTimeout(200);
  r.ドラムの記号 = await ev(() => JSON.stringify([song.tracks[1].dyn, song.tracks[1].texts]));
  // ドラムの休符にフェルマータ（4小節目のはじめ）
  await ev(() => { ui.sc.cursor = 576; scArt('ferm'); });
  r.ドラムの休符 = await ev(() => JSON.stringify(song.tracks[1].restMarks));
  // 書き出して読みなおしても、同じ楽譜
  r.同じ = await ev(() => {
    const ids = song.tracks.map((t) => t.id);
    const a = Notation.render(scoreOpts(ids, true));
    const s2 = sanitizeSong(JSON.parse(snapshot()));
    const keep = song; song = s2; version++;
    const b2 = Notation.render(scoreOpts(s2.tracks.map((t) => t.id), true));
    song = keep; version++;
    return a === b2 && a.length > 1000;
  });
  r.書けた = await ev(() => { const s = Notation.render(scoreOpts(song.tracks.map((t) => t.id), true)); return { 五: (s.match(/>5</g) || []).length, 七: (s.match(/>7</g) || []).length }; });
  const ok = {
    '5連：4分音符のところに5つ（等しい間かく）': r.五連.split(' ').length === 5 && r.五連.startsWith('0/10/5:4:0:12'),
    '7連：Ctrl+7 で7つ': r.七連 === 7,
    '休符のフェルマータ（音符をえらばず、休符の所で）': r.休符 === JSON.stringify([{ t: 336, art: ['ferm'] }]),
    '装飾音符を♯で書く': r.装飾 === 1,
    'スラーを破線に': r.スラー === '1',
    'グリッサンド：えらんだ2つの音のあいだ（はじめの音につく）': r.グリッサンド === '240',
    'パートの設定で、3小節目からピッコロに持ちかえ': r.持ちかえ === JSON.stringify([{ t: 384, inst: 'piccolo' }]),
    'ドラム：ロールのボタンが出る・おすたびに斜線3本→2本': r.ロールのボタン && r.ロール1 === JSON.stringify({ snare: { 48: { trem: 3 }, 96: { trem: 3 } } }) && r.ロール2 === 2,
    'ドラム：強弱記号・文字を入れられる': r.ドラムの記号 === JSON.stringify([[{ t: 0, v: 'f' }], [{ t: 96, x: 'Ribbon Crasher' }]]),
    'ドラムの休符にもフェルマータ': r.ドラムの休符 === JSON.stringify([{ t: 576, art: ['ferm'] }]),
    '曲ファイルに書き出して読みなおしても、同じ楽譜': r.同じ,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
