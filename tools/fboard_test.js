// 運指・勘所・コード図：バイオリンの指番号と弦・指板の図、三線の工工四の字、ギター・ウクレレのコード図
// 使い方：node tools/fboard_test.js [写真を置くフォルダ]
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
  await p.waitForTimeout(800);
  const out = {};
  const setUp = (sg) => p.evaluate((sg) => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); loadSong(sg, { own: true }); setView('score'); }, sg);
  const N = (ps, l = 48) => ps.map((pp, i) => ({ s: i * l, p: pp, l }));
  // バイオリン：指番号と弦
  await setUp({ v: 2, title: 'バイオリン', bpm: 100, bars: 2, key: 2, tracks: [{ type: 'melody', name: 'Vn', inst: 'violin', fb: 'num', notes: N([62, 64, 66, 67, 69, 71, 73, 74]) }] });
  await p.waitForTimeout(700);
  out['バイオリン：指番号と弦'] = await p.evaluate(() => [...document.querySelectorAll('#scoreEditView .fbn')].map((g) => [...g.querySelectorAll('text')].map((t) => t.textContent).join('')).join(' '));
  await (await p.$('#scoreEditView svg')).screenshot({ path: path.join(SHOT, 'fb_violin_num.png') });
  // 指板の図
  await p.evaluate(() => { edit(() => { track().fb = 'dia'; }, 'x'); renderScoreEdit(); });
  await p.waitForTimeout(500);
  out['バイオリン：指板の図の数'] = await p.evaluate(() => document.querySelectorAll('#scoreEditView .fbd').length);
  await (await p.$('#scoreEditView svg')).screenshot({ path: path.join(SHOT, 'fb_violin_dia.png') });
  out['バイオリン：シールの線（E線なら F♯・G♯・A・H の4本）'] = await p.evaluate(() => [...document.querySelector('#scoreEditView .fbd').querySelectorAll('.tape')].length);
  // 高いポジション：音階で上がって下りる。ポジションの数字（ローマ数字）と手の場所のかっこ
  await setUp({ v: 2, title: 'ポジション', bpm: 100, bars: 4, key: 2, tracks: [{ type: 'melody', name: 'Vn', inst: 'violin', fb: 'num', notes: N([67, 69, 71, 74, 76, 78, 80, 81, 83, 84, 86, 88, 86, 84, 83, 81]) }] });
  await p.waitForTimeout(700);
  out['高いポジション：指と弦'] = await p.evaluate(() => [...document.querySelectorAll('#scoreEditView .fbn')].map((g) => [...g.querySelectorAll('text')].map((t) => t.textContent).join('')).join(' '));
  await p.evaluate(() => { edit(() => { track().fb = 'dia'; }, 'x'); renderScoreEdit(); });
  await p.waitForTimeout(500);
  out['高いポジション：図のかっこと数字'] = await p.evaluate(() => [...document.querySelectorAll('#scoreEditView .posno')].map((t) => t.textContent).join(' '));
  await (await p.$('#scoreEditView svg')).screenshot({ path: path.join(SHOT, 'fb_violin_pos.png') });
  // 三線：工工四（てぃんさぐぬ花の出だしふう：ドミファソシド…）
  await setUp({ v: 2, title: '三線', bpm: 100, bars: 3, key: 0, tracks: [{ type: 'melody', name: '三線', inst: 'sanshin', fb: 'kk', notes: N([60, 64, 65, 67, 71, 72, 74, 76, 77, 79, 81, 70]) }] });
  await p.waitForTimeout(700);
  out['三線：工工四の字'] = await p.evaluate(() => [...document.querySelectorAll('#scoreEditView text.kk')].map((t) => t.textContent).join(' '));
  await (await p.$('#scoreEditView svg')).screenshot({ path: path.join(SHOT, 'fb_sanshin.png') });
  // 三線：二揚げ・3本にすると、字がかわる
  await p.evaluate(() => { edit(() => { track().kk = { tun: 'niagari', hon: 4 }; }, 'x'); renderScoreEdit(); });
  await p.waitForTimeout(400);
  out['三線：二揚げ'] = await p.evaluate(() => [...document.querySelectorAll('#scoreEditView text.kk')].map((t) => t.textContent).slice(0, 6).join(' '));
  // 歌詞があっても、字と歌詞がかさならない
  await p.evaluate(() => { edit(() => { track().kk = { tun: 'honchoshi', hon: 4 }; track().notes.forEach((n, i) => { n.ly = 'あいうえおかきくけこさし'[i]; }); }, 'x'); renderScoreEdit(); });
  await p.waitForTimeout(400);
  out['三線：字と歌詞がかさならない'] = await p.evaluate(() => { const ks = [...document.querySelectorAll('#scoreEditView text.kk')].map((e) => e.getBBox()); const ls = [...document.querySelectorAll('#scoreEditView text.lyr')].map((e) => e.getBBox()); return ks.length > 0 && ls.length > 0 && ks.every((k) => ls.every((l) => k.y + k.height <= l.y + 0.5 || l.y + l.height <= k.y + 0.5 || k.x + k.width <= l.x || l.x + l.width <= k.x)); });
  await (await p.$('#scoreEditView svg')).screenshot({ path: path.join(SHOT, 'fb_sanshin_lyrics.png') });
  // コード図：ギター → ウクレレ
  await setUp({ v: 2, title: 'コード', bpm: 100, bars: 4, key: 0, tracks: [{ type: 'melody', name: 'メロディ', inst: 'flute', notes: N([72, 74, 76, 77], 192) }, { type: 'chord', name: 'コード', inst: 'piano', chords: [{ r: 0, q: 'M' }, { r: 9, q: 'm' }, { r: 5, q: 'M' }, { r: 7, q: '7' }] }] });
  await p.evaluate(() => chordDiagramToggle('guitar'));
  await p.waitForTimeout(500);
  out['ギターのコード図（弦の数）'] = await p.evaluate(() => [...document.querySelectorAll('#scoreEditView .cdiag')].map((g) => g.querySelectorAll('line').length - 5).join(' '));
  await p.evaluate(() => chordDiagramToggle('ukulele'));
  await p.waitForTimeout(500);
  out['ウクレレのコード図（弦の数）'] = await p.evaluate(() => [...document.querySelectorAll('#scoreEditView .cdiag')].map((g) => g.querySelectorAll('line').length - 5).join(' '));
  out['ウクレレ C・Am・F・G7 の形'] = await p.evaluate(() => [[0, 'M'], [9, 'm'], [5, 'M'], [7, '7'], [3, 'm7'], [1, 'dim']].map(([r, q]) => ukuleleShape(r, q).f.join('')).join(' '));
  await (await p.$('#scoreEditView svg')).screenshot({ path: path.join(SHOT, 'fb_ukulele.png') });
  // パートの設定の画面に「音符の下に書くもの」が出る（バイオリン・三線だけ）
  await setUp({ v: 2, title: 'x', bpm: 100, bars: 1, key: 0, tracks: [{ type: 'melody', name: '三線', inst: 'sanshin', notes: N([60]) }, { type: 'melody', name: 'フルート', inst: 'flute', notes: N([72]) }] });
  out['パートの設定：三線にある'] = await p.evaluate(() => { partDlg(song.tracks[0].id); const ok = !!$('#ptFb') && !!$('#ptKkTun'); $('#dlgPart').close(); return ok; });
  out['パートの設定：フルートにはない'] = await p.evaluate(() => { partDlg(song.tracks[1].id); const ok = !$('#ptFb'); $('#dlgPart').close(); return ok; });
  console.log(JSON.stringify({ ...out, errs }, null, 1));
  await b.close();
})();
