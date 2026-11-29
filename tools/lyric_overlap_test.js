// 歌詞が音符・ぼう・連桁・記号にかぶらないか（いろいろな高さ・声部2・スラー・強弱）
// 使い方：node tools/lyric_overlap_test.js [楽器（piano・flute など）]
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour');
  await p.waitForTimeout(800);
  const r = await p.evaluate((INST) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    // ひくい音・高い音・下向きのぼう・付点・連桁・声部2・スラー・強弱・アクセント
    const P = [55, 53, 52, 50, 48, 47, 45, 60, 72, 74, 76, 79, 81, 84, 59, 57, 62, 64, 65, 67, 69, 71, 43, 41];
    const notes = [];
    let s = 0;
    P.forEach((p, i) => { const l = [48, 24, 24, 72, 24, 96, 12, 12, 24][i % 9]; notes.push({ s, p, l, ly: ['さ', 'くら', 'さく', 'ら', 'の', 'は', 'な', 'が', 'さ', 'い', 'た', 'よ'][i % 12] + (i % 5 === 0 ? 'ああ' : ''), ...(i % 4 === 1 ? { art: ['acc', 'stac'] } : {}) }); s += l; });
    // 声部2（下）
    const v2 = [];
    for (let t = 0; t < s; t += 96) v2.push({ s: t, p: 43 + ((t / 96) % 5), l: 96, v: 2 });
    const bars = Math.ceil(s / 192) + 1;
    loadSong({ v: 2, title: '歌詞', bpm: 100, bars, key: 0, tracks: [{ type: 'melody', name: 'うた', inst: INST, notes: notes.concat(v2), dyn: [{ t: 0, v: 'mf' }, { t: 384, v: 'p' }], slurs: [{ s: 0, e: 96 }, { s: 288, e: 480, below: true }], hairpins: [{ s: 96, e: 288, k: 'cresc' }] }] }, { own: true });
    const ids = song.tracks.map((t) => t.id);
    const { o } = scorePlan(ids);
    const svg = Notation.render({ ...o });
    const div = document.createElement('div'); div.innerHTML = svg; document.body.appendChild(div);
    const root = div.querySelector('svg');
    const lyr = [...root.querySelectorAll('text.lyr, text.lyr2, text.lyr3')];
    const rb = (e) => { const q = e.getBBox(); return { x0: q.x, x1: q.x + q.width, y0: q.y, y1: q.y + q.height }; };
    const hit = (a, c) => a.x0 < c.x1 - 0.5 && c.x0 < a.x1 - 0.5 && a.y0 < c.y1 - 0.5 && c.y0 < a.y1 - 0.5;
    // ぶつかる相手：歌詞・五線・小節線・のばし線・ハイフン以外の、絵のぜんぶ
    const others = [...root.querySelectorAll('path, line, text, use, rect, polygon, ellipse')].filter((e) => {
      if (e.closest('.lyr, .lyr2, .lyr3, .lyhy, .lyrno, .lyrbase')) return false;
      if (/lyr|lyhy|lyrno|lyrbase|meli/.test(e.getAttribute('class') || '')) return false;
      if (e.tagName === 'rect' && (e.getAttribute('fill') === '#fff' || e.getAttribute('fill') === 'transparent' || e.getAttribute('width') === '100%')) return false;
      if (e.tagName === 'line') { const y1 = +e.getAttribute('y1'), y2 = +e.getAttribute('y2'), x1 = +e.getAttribute('x1'), x2 = +e.getAttribute('x2'); if (y1 === y2 && Math.abs(x2 - x1) > 60) return false; } // 五線・メリスマ
      return true;
    });
    const ob = others.map((e) => ({ e, b: rb(e) })).filter((x) => x.b.x1 - x.b.x0 < 400);
    const bad = [];
    for (const l of lyr) {
      const a = rb(l);
      for (const x of ob) if (hit(a, x.b)) { bad.push(`${l.textContent}${JSON.stringify(a).slice(0,60)}×${x.e.outerHTML.slice(0,140)}${x.e.tagName}.${x.e.getAttribute('class') || ''}${x.e.tagName === 'text' ? '「' + x.e.textContent + '」' : ''}`); break; }
    }
    return { lyrics: lyr.length, bad };
  }, process.argv[2] || 'piano');
  console.log(JSON.stringify({ '歌詞の数': r.lyrics, 'かぶっている歌詞': r.bad.length, くわしく: r.bad.slice(0, 15), errs }, null, 1));
  await b.close();
})();
