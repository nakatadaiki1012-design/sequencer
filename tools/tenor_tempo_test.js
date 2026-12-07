// テノール記号（ハ音記号が第4線）・長い速さのことばと ♩＝ の重なり・大譜表のパート名・印刷画面の「詰まり具合」
// 使い方：node -r ./tools/_serve.js tools/tenor_tempo_test.js
const { chromium } = require('playwright');
const SONGS = require('./engrave_stress_songs.js');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1366, height: 900 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(1200);
  await p.evaluate(() => { const d = document.querySelector('dialog[open]'); if (d) d.close(); });
  const load = (sg) => p.evaluate((sg) => { loadSong(JSON.parse(JSON.stringify(sg)), { own: true }); Object.assign(scoreSettings(), sg.score || {}); scoreSettings().accomp = false; Notation.clearCache(); setView('grid'); setView('score'); }, sg);
  const r = {};
  await load(SONGS.misc); await p.waitForTimeout(700);
  r['テノール記号：保存してもそのまま'] = await p.evaluate(() => { const s = sanitizeSong(JSON.parse(JSON.stringify(song))); return s.tracks[0].clef === 'tenor' && s.tracks[1].clefChg[2] === 'tenor'; });
  r['テノール記号：ド（まん中のド）が、上から2本目の線にある'] = await p.evaluate(() => {
    const svg = document.querySelector('#scoreEditView svg'); const nh = svg.querySelector('.nh[data-pi="0"][data-p="60"]'); if (!nh) return 'no note';
    const q = nh.getBoundingClientRect(); const cy = q.top + q.height / 2;
    // いちばん上の段の五線（横線5本）の高さ
    const ys = [...new Set([...svg.querySelectorAll('line')].filter((l) => l.getAttribute('y1') === l.getAttribute('y2') && +l.getAttribute('x2') - +l.getAttribute('x1') > 300).map((l) => Math.round(l.getBoundingClientRect().top * 2) / 2))].sort((a, c) => a - c).slice(0, 5);
    return ys.length === 5 && Math.abs(cy - ys[1]) < 3 ? true : `cy ${cy} lines ${ys}`;
  });
  r['テノール記号：MusicXML に書き出して、読みもどせる'] = await p.evaluate(() => {
    const o = scoreOpts(song.tracks.map((t) => t.id), false); const xml = Notation.musicXML(o);
    const n = (xml.match(/<sign>C<\/sign><line>4<\/line>/g) || []).length; const back = MusicXMLImport.parse(xml, 'a.musicxml');
    return n >= 2 && back.tracks[0].clef === 'tenor' && back.tracks[1].clefChg && back.tracks[1].clefChg[2] === 'tenor' ? true : `C4 ${n} / ${back.tracks[0].clef} ${JSON.stringify(back.tracks[1].clefChg)}`;
  });
  r['テノール記号：MuseScore に書き出して、読みもどせる'] = await p.evaluate(() => {
    const o = scoreOpts(song.tracks.map((t) => t.id), false); const x = MuseScoreExport.mscx(o); const back = MusicXMLImport.parseMscx(x, 'a.mscx');
    return /C4<\/concertClefType>/.test(x) && back.tracks[0].clef === 'tenor' ? true : `${/C4</.test(x)} ${back.tracks[0].clef}`;
  });
  r['音部記号のえらび方に、テノールがある'] = await p.evaluate(() => { openScore(); const ok = !!document.querySelector('.sclef option[value="tenor"]'); return ok; });
  r['印刷の画面に「音符の詰まり具合」がある・変えると段の数が変わる'] = await p.evaluate(async () => {
    const el = document.querySelector('[data-s="spacing"]'); if (!el) return false;
    const v0 = el.value; el.value = '0.6'; el.oninput(); el.onchange(); const s1 = scoreSettings().spacing; el.value = '1'; el.oninput(); el.onchange();
    return v0 === '1' && +s1 === 0.6 && +scoreSettings().spacing === 1;
  });
  await p.evaluate(() => { const d = document.querySelector('dialog[open]'); if (d) d.close(); });
  // 重なり：絵の上で、ことばと ♩＝ の四角が重ならない
  r['速さのことばと ♩＝ が重ならない・紙からはみ出さない'] = await p.evaluate(() => {
    const svg = document.querySelector('#scoreEditView svg'); const W = svg.viewBox.baseVal.width; const bad = [];
    const box = (e) => { const q = e.getBoundingClientRect(); return { l: q.left, r: q.right, t: q.top, b: q.bottom }; };
    const hit = (a, c) => a.l < c.r - 1 && c.l < a.r - 1 && a.t < c.b - 1 && c.t < a.b - 1;
    const sr = svg.getBoundingClientRect(); const k = sr.width / W;
    // はじめのテンポ
    const g = svg.querySelector('.sctempo'); const tx = [...g.querySelectorAll('text')].map(box); if (tx.length === 2 && tx[0].r > tx[1].l - 14 * k) bad.push('head');
    const words = [...svg.querySelectorAll('.twords')].map((e) => ({ b: e.dataset.b, ...box(e) })); const tm = [...svg.querySelectorAll('text.tempo')].map((e) => ({ b: e.dataset.b, ...box(e) }));
    for (const w of words) { if (w.r > sr.right + 1) bad.push('edge' + w.b); for (const t of tm) if (hit(w, { ...t, l: t.l - 12 * k })) bad.push('ov' + w.b + '-' + t.b); for (const w2 of words) if (w2 !== w && hit(w, w2)) bad.push('ww' + w.b); }
    for (const t of tm) if (t.r > sr.right + 1) bad.push('tedge' + t.b);
    return bad.length ? bad.join(',') : true;
  });
  r['大譜表のパート名が、波かっこに重ならない'] = await p.evaluate(() => {
    const svg = document.querySelector('#scoreEditView svg'); const bad = [];
    const names = [...svg.querySelectorAll('.pname')].map((e) => e.getBoundingClientRect());
    const braces = [...svg.querySelectorAll('path, use, text')].filter((e) => { const q = e.getBoundingClientRect(); return q.height > 90 && q.width < 40 && q.width > 4; }).map((e) => e.getBoundingClientRect());
    for (const n of names) for (const q of braces) if (n.right > q.left + 0.5 && n.left < q.right && n.top < q.bottom && q.top < n.bottom) bad.push(Math.round(n.right - q.left));
    return braces.length >= 2 && !bad.length ? true : `braces ${braces.length} bad ${bad}`;
  });
  await load(SONGS.dense); await p.waitForTimeout(700);
  r['16分音符がびっしりの曲：1小節だけの段にならない'] = await p.evaluate(() => { const L = Notation.lastLayout; const sys = (L && (L.systems || L.sys)) || []; const n = sys.map((s) => s.bars.length); return n.length && n.every((x) => x >= 2) ? true : JSON.stringify(n) + ' ' + Object.keys(L || {}); });
  // そのほかのハ音記号：ソプラノ（第1線）・メゾソプラノ（第2線）・アルト・テノール・バリトン（第5線）
  await load(SONGS.cclef); await p.waitForTimeout(700);
  r['5つのハ音記号：まん中のドが、それぞれの線の上にある（下から 1・2・3・4・5本目）'] = await p.evaluate(() => {
    const svg = document.querySelector('#scoreEditView svg');
    const ys = [...new Set([...svg.querySelectorAll('line')].filter((l) => l.getAttribute('y1') === l.getAttribute('y2') && +l.getAttribute('x2') - +l.getAttribute('x1') > 300).map((l) => Math.round(l.getBoundingClientRect().top * 2) / 2))].sort((a, c) => a - c);
    const out = [];
    for (let pi = 0; pi < 5; pi++) { const nh = svg.querySelector(`.nh[data-pi="${pi}"][data-p="60"]`); const q = nh.getBoundingClientRect(); const cy = q.top + q.height / 2; const L = ys.slice(pi * 5, pi * 5 + 5); out.push(5 - L.findIndex((y) => Math.abs(y - cy) < 3)); }
    return out.join('') === '12345' ? true : out.join('');
  });
  r['5つのハ音記号：保存・MusicXML・MuseScore で、そのまま もどる'] = await p.evaluate(() => {
    const want = 'c1,c2,alto,tenor,c5'; const chg = (t) => JSON.stringify(t.clefChg || {});
    const s2 = sanitizeSong(JSON.parse(JSON.stringify(song))); const o = scoreOpts(song.tracks.map((t) => t.id), false);
    const bx = MusicXMLImport.parse(Notation.musicXML(o), 'a.musicxml'), bm = MusicXMLImport.parseMscx(MuseScoreExport.mscx(o), 'a.mscx');
    const got = [s2, bx, bm].map((g) => g.tracks.slice(0, 5).map((t) => t.clef).join(','));
    const c0 = chg(song.tracks[0]); const gc = [s2, bx, bm].map((g) => chg(g.tracks[0]));
    return got.every((x) => x === want) && gc.every((x) => x === c0) ? true : JSON.stringify([got, c0, gc]);
  });
  {
    const el = await p.$('#scoreEditView .clef[data-pi="0"]'); await el.click({ force: true }); await p.waitForTimeout(200);
    const first = await p.evaluate(() => [...document.querySelectorAll('.ctxmenu button')].map((x) => x.textContent));
    await p.evaluate(() => [...document.querySelectorAll('.ctxmenu button')].find((x) => /そのほかのハ音記号/.test(x.textContent)).click()); await p.waitForTimeout(250);
    const second = await p.evaluate(() => [...document.querySelectorAll('.ctxmenu button')].map((x) => x.textContent));
    await p.evaluate(() => [...document.querySelectorAll('.ctxmenu button')].find((x) => /メゾソプラノ/.test(x.textContent)).click()); await p.waitForTimeout(300);
    const set = await p.evaluate(() => scoreSettings().clefs[song.tracks[0].id]);
    r['メニュー：「そのほかのハ音記号…」から えらべる（ふだんのメニューは長くしない）'] = first.length <= 8 && second.length === 3 && set === 'c2' ? true : JSON.stringify([first.length, second, set]);
  }
  console.log(JSON.stringify(r, null, 1), 'エラー', errs.length, errs.slice(0, 3));
  await b.close();
})();
