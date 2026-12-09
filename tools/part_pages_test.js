// 「パート譜を ○ページにおさめる」：パートごとに、入るいちばん大きい五線（6.5 → 6 → 5.5mm）。入らないパートは知らせる。パートごとの五線の大きさ
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = await p.evaluate(() => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const fill = (bars, per, f) => { const n = []; for (let bb = 0; bb < bars; bb++) for (let k = 0; k < per; k++) n.push({ s: bb * 192 + k * (192 / per), p: f(bb, k), l: 192 / per }); return n; };
    const B = 150;
    loadSong({ v: 2, title: 't', bpm: 100, bars: B, key: 0, tracks: [
      { id: 'tb', type: 'melody', name: 'Tuba', inst: 'tuba', notes: fill(B, 2, () => 43) },
      { id: 'fl', type: 'melody', name: 'Flute', inst: 'flute', notes: fill(B, 8, (bb, k) => 74 + ((bb + k) % 7)) },
      { id: 'cl', type: 'melody', name: 'Clarinet', inst: 'clarinet', partSize: 6.5, notes: fill(B, 8, (bb, k) => 70 + ((bb + k) % 7)) },
      { id: 'pc', type: 'melody', name: 'Perc', inst: 'marimba', notes: fill(B, 16, (bb, k) => 72 + ((bb * 3 + k) % 12)) }] });
    song.score = { ...(song.score || {}), partPages: 2 };
    let h = '';
    const keep = window.open; window.open = () => ({ document: { write: (s) => { h += s; }, open: () => { h = ''; }, close() {}, body: {} } });
    const pagesOf = (id) => { scoreSel = new Set([id]); try { printParts(); } catch (e) { return -1; } return (h.match(/class="pg"/g) || []).length; };
    const out = {};
    try {
      for (const id of ['tb', 'fl', 'cl', 'pc']) { const n = pagesOf(id); out[id] = { pages: n, ...partFitInfo[id], note: /class="pnote"/.test(h) ? (/<div class="pnote">([^<]*)/.exec(h) || [])[1] : '' }; }
      // ページ数を決めないとき（今までどおり）：五線は 6.5mm のまま
      delete song.score.partPages;
      out.autoFl = { pages: pagesOf('fl'), ...partFitInfo.fl };
    } finally { window.open = keep; }
    const s2 = sanitizeSong(JSON.parse(JSON.stringify({ ...song, score: { ...song.score, partPages: 2 } })));
    out.kept = { pp: s2.score.partPages, ps: s2.tracks.find((t) => t.id === 'cl').partSize, bad: sanitizeSong(JSON.parse(JSON.stringify({ ...song, score: { partPages: 9 } }))).score.partPages };
    return out;
  });
  const ok = {
    'Tuba（音が少ない）：2ページ・五線 6.5mm のまま': r.tb.pages <= 2 && r.tb.size === 6.5,
    'Flute（音が多い）：2ページに入るように、五線を小さく': r.fl.pages <= 2 && r.fl.size < 6.5,
    'Clarinet：パートの設定の五線（6.5mm）を使う': r.cl.size === 6.5,
    '入らないパートは、印刷の画面で知らせる': r.pc.pages > 2 ? /Perc は\d+ページ/.test(r.pc.note.replace('Perc', 'Perc ')) || /Perc/.test(r.pc.note) : true,
    'Perc（とても多い）は、いちばん小さい五線 5.5mm まで': r.pc.size === 5.5,
    'ページ数を決めないとき：五線は 6.5mm（今までどおり）': r.autoFl.size === 6.5 && r.autoFl.pages > 2,
    '保存して開きなおしても、ページ数・パートの五線はそのまま（へんな値は消す）': r.kept.pp === 2 && r.kept.ps === 6.5 && r.kept.bad === undefined,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
