// パート譜の段組み：1段の小節の目安（自動は 4〜5）。音がこまかい小節は少なく。目安なしなら段いっぱい。ページの下まで使う
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = await p.evaluate(() => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    // 1〜48小節：4分音符。49〜56小節：16分音符がつづく（こまかい）。57〜72小節：2分音符
    const notes = [];
    for (let bb = 0; bb < 48; bb++) for (let k = 0; k < 4; k++) notes.push({ s: bb * 192 + k * 48, p: 67 + ((bb + k) % 5), l: 48 });
    for (let bb = 48; bb < 56; bb++) for (let k = 0; k < 16; k++) notes.push({ s: bb * 192 + k * 12, p: 72 + (k % 8), l: 12 });
    for (let bb = 56; bb < 72; bb++) for (let k = 0; k < 2; k++) notes.push({ s: bb * 192 + k * 96, p: 69, l: 96 });
    loadSong({ v: 2, title: 't', bpm: 100, bars: 72, key: 0, tracks: [{ id: 'f', type: 'melody', name: 'Flute', inst: 'flute', notes }] });
    const run = (bpl) => {
      song.score = song.score || {};
      if (bpl === undefined) delete song.score.partBarsPerLine; else song.score.partBarsPerLine = bpl;
      let L = null;
      const keepR = Notation.render; Notation.render = (o) => { const s = keepR(o); L = Notation.lastLayout; return s; };
      const keep = window.open; window.open = () => ({ document: { write() {}, open() {}, close() {}, body: {} } });
      scoreSel = new Set(['f']);
      try { printParts(); } finally { window.open = keep; Notation.render = keepR; }
      const lines = L.systems.map((S) => S.bars.filter((B) => B.x1 - B.x0 > 1).map((B) => B.b));
      const sky = measureSky(L);
      const plan = Notation.pagePlan(L, pageRatio(PAPERS.a4), { sky });
      return { lines: lines.map((x) => x.length), plain: lines.slice(0, -1).filter((x) => !x.every((bb) => bb >= 48 && bb < 56)).map((x) => x.length), dense: lines.filter((x) => x.every((bb) => bb >= 48 && bb < 56)).map((x) => x.length), fill: plan.map((pg) => Math.round((pg.h / pg.room) * 100) / 100) };
    };
    const auto = run(undefined), free = run(0), three = run(3);
    const kept = sanitizeSong(JSON.parse(JSON.stringify({ ...song, score: { ...song.score, partBarsPerLine: 5 } }))).score.partBarsPerLine;
    const bad = sanitizeSong(JSON.parse(JSON.stringify({ ...song, score: { ...song.score, partBarsPerLine: 99 } }))).score.partBarsPerLine;
    return { auto, free, three, kept, bad };
  });
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const body = r.auto.plain; // さいごの段と、こまかい音だけの段はのぞく
  const ok = {
    '自動：ほとんどの段が 4〜5小節（3〜6小節の はんい）': body.every((n) => n >= 3 && n <= 6) && body.filter((n) => n === 4 || n === 5).length >= body.length * 0.7,
    '音がこまかい小節だけの段は、3小節まで': r.auto.dense.length > 0 && r.auto.dense.every((n) => n <= 3),
    '目安なし：段いっぱいに入れる（1段の小節が多い）': avg(r.free.lines) > avg(r.auto.lines) + 1,
    '目安 3小節：ほとんどの段が 3小節くらい': r.three.lines.slice(0, -1).filter((n) => n === 3).length >= r.three.lines.length * 0.6,
    'ページの下まで使う（さいご いがいのページは 8割以上うまる）': r.auto.fill.slice(0, -1).every((f) => f >= 0.8),
    '保存して開きなおしても目安はそのまま（へんな値は消す）': r.kept === 5 && r.bad === undefined,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
