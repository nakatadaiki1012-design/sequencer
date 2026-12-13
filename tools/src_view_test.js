// もとの楽譜（原譜）と ならべて見る：絵・PDF を読みこむ／ページ ⇔ 小節／いまの小節のページが出る／大きくできる／絵は曲に入らない
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate(async () => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const o = {};
    loadSong(sanitizeSong({ title: 'x', bpm: 108, meter: [2, 4], bars: 163, tracks: [{ type: 'melody', name: 'Fl', inst: 'flute', notes: Array.from({ length: 163 }, (_, i) => ({ p: 72, s: i * 8, l: 4 })) }] }));
    setView('score'); await wait(300);
    document.querySelector('#btnSrcView').click(); await wait(100);
    const dl = document.querySelector('#dlgSrc');
    o.open = dl.open && !dl.matches(':modal');
    o.empty = /えらぶと、ここに出ます/.test(dl.querySelector('#srcView').textContent);
    // 絵を 25まい 作る（ページ番号を大きく書いた PNG）
    const files = [];
    for (let i = 1; i <= 25; i++) { const c = document.createElement('canvas'); c.width = 300; c.height = 420; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 300, 420); g.fillStyle = '#000'; g.font = '80px sans-serif'; g.fillText('p' + i, 80, 220); const blob = await new Promise((r) => c.toBlob(r, 'image/png')); files.push(new File([blob], `scan-${i}.png`, { type: 'image/png' })); }
    await srcLoad(files.slice().reverse()); // ばらばらの順でわたしても、名前の順（2 のつぎは 3。10 ではない）
    o.pages = SV.pages; o.first = SV.page; o.order = SV.urls.length === 25;
    // ページと小節を まとめて入れる（1ページ 6小節ずつ … 20ページ目は 125〜130小節）
    const txt = Array.from({ length: 25 }, (_, i) => `${i + 1}:${i < 20 ? 1 + i * 6 + (i >= 1 ? 4 : 0) : 131 + (i - 20) * 7}`).join(' ').replace('20:119', '20:125');
    dl.querySelector('#srcMany').value = '1:1 2:7 19:119 20:125 21:131 22:138'; dl.querySelector('#srcManyB').click();
    o.map = JSON.stringify(song.srcMap);
    // 128小節目を見る → 20ページ（125〜130小節）
    ui.sc.cursor = barStart(127); await wait(600);
    o.page128 = SV.page; o.pg = dl.querySelector('#srcPg').textContent; o.range = dl.querySelector('#srcRange').textContent;
    const im = dl.querySelector('#srcView img'); await wait(100);
    o.imgOk = !!im && im.naturalWidth === 300 && im.src === SV.urls[19];
    // 大きくする
    const w0 = im.getBoundingClientRect().width; dl.querySelector('#srcZoomI').click(); dl.querySelector('#srcZoomI').click(); await wait(50);
    o.zoom = [SV.zoom, +(dl.querySelector('#srcView img').getBoundingClientRect().width / w0).toFixed(2)];
    o.scroll = dl.querySelector('#srcView').scrollWidth > dl.querySelector('#srcView').clientWidth;
    // ほかの小節へ → ページがかわる。ついていくのを切ると、かわらない
    ui.sc.cursor = barStart(2); await wait(600); o.page3 = SV.page;
    ui.sc.cursor = barStart(134); await wait(600); o.page135 = SV.page;
    dl.querySelector('#srcFollowC').click(); ui.sc.cursor = barStart(0); await wait(600); o.noFollow = SV.page;
    dl.querySelector('#srcNow').click(); o.now = SV.page;
    // このページは ○小節目から
    srcGo(3); dl.querySelector('#srcFirst').value = '13'; dl.querySelector('#srcSet').click(); o.set3 = song.srcMap[3]; o.range2 = srcRangeOf(2).join('-');
    // 曲のファイルには、絵は入らない（ページと小節の表だけ）
    const js = JSON.stringify(song); o.noImg = !/blob:|data:image|scan-/.test(js) && /"srcMap"/.test(js) && js.length < 20000;
    o.again = JSON.stringify(sanitizeSong(JSON.parse(js)).srcMap) === JSON.stringify(song.srcMap);
    o.bad = JSON.stringify(sanitizeSong({ title: 'x', bpm: 100, bars: 4, tracks: [{ type: 'melody', name: 'a', inst: 'flute', notes: [] }], srcMap: { 0: 1, 2: 'a', 3: 5, 1000: 2, x: 1, 4: -1 } }).srcMap);
    o.none = sanitizeSong({ title: 'x', bpm: 100, bars: 4, tracks: [{ type: 'melody', name: 'a', inst: 'flute', notes: [] }] }).srcMap === undefined;
    // 小節を足すと、うしろのページの「はじめの小節」も ずれる
    shiftBarMarks(10, 2); o.shift = [song.srcMap[1], song.srcMap[2], song.srcMap[20]].join(',');
    // PDF：3ページの小さな PDF
    const pdf = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R 4 0 R 5 0 R]/Count 3>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\n4 0 obj<</Type /Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\n5 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF';
    await srcLoad([new File([pdf], 'score.pdf', { type: 'application/pdf' })]);
    srcGo(2);
    const fr = dl.querySelector('#srcView iframe');
    o.pdf = { kind: SV.kind, pages: SV.pages, src: fr ? fr.src.replace(/^blob:[^#]*/, 'blob') : null };
    o.wrong = await srcLoad([new File(['x'], 'a.txt', { type: 'text/plain' })]);
    dl.querySelector('#srcClose').click(); await wait(60); o.closed = !dl.open && SV.timer === 0;
    return o;
  });
  const ok = {};
  ok['メニューから開ける・うしろの楽譜もさわれる（モーダルではない）'] = r.open && r.empty;
  ok['絵 25まい：1まいが1ページ。名前の数字の順にならぶ'] = r.pages === 25 && r.order;
  ok['ページと小節を まとめて入れられる'] = r.map === JSON.stringify({ 1: 0, 2: 6, 19: 118, 20: 124, 21: 130, 22: 137 });
  ok['128小節目を見ているとき、20ページ（125〜130小節）が出る'] = r.page128 === 20 && r.pg === '20 / 25 ページ' && r.range === '125〜130小節' && r.imgOk;
  ok['大きくできる（＋を2回で 約1.56倍）・はみ出したら スクロールできる'] = r.zoom[0] === 156 && Math.abs(r.zoom[1] - 1.56) < 0.03 && r.scroll;
  ok['ほかの小節へ行くと、ページもかわる（3小節目→1ページ、135小節目→21ページ）'] = r.page3 === 1 && r.page135 === 21;
  ok['「いまの小節のページを出す」を切ると かわらない・「いまの小節へ」で行ける'] = r.noFollow === 21 && r.now === 1;
  ok['「このページは 13小節目から」→ 3ページ目が 13小節から、2ページ目は 7〜12小節'] = r.set3 === 12 && r.range2 === '6-11';
  ok['曲のファイルに 絵は入らない（ページと小節の表だけ）・開きなおしても同じ'] = r.noImg && r.again;
  ok['おかしな値は すてる・表のない曲は 今までどおり'] = r.bad === JSON.stringify({ 3: 5 }) && r.none;
  ok['小節を足すと、うしろのページの はじめの小節も ずれる'] = r.shift === '0,6,126';
  ok['PDF：ページ数（3）が分かる・2ページ目を出す（#page=2）'] = r.pdf.kind === 'pdf' && r.pdf.pages === 3 && r.pdf.src === 'blob#page=2&zoom=156';
  ok['PDF・絵でないファイルは ことわる・とじると 見はりも止まる'] = r.wrong === false && r.closed;
  ok['エラーなし'] = errs.length === 0;
  console.log(JSON.stringify({ r, ok, errs }, null, 1));
  await b.close();
})();
