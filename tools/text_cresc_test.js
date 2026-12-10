// 文字の「cresc.」「dim.」などで、音がだんだん大きく／小さくなる（つぎの強弱記号まで。なければ2小節）。楽譜の見た目は変わらない
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const tori = process.env.SONG && fs.existsSync(process.env.SONG) ? fs.readFileSync(process.env.SONG, 'utf8') : null;
  const r = await p.evaluate((tori) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    // 4分音符をずっと（6小節）。1小節目 mp、2小節目の頭に文字、4小節目の頭に f
    const notes = Array.from({ length: 24 }, (_, i) => ({ s: i * 48, l: 48, p: 67 }));
    const mk = (texts, dyn, extra = {}) => ({ v: 2, title: 't', bpm: 120, bars: 6, key: 0, meter: [4, 4], tracks: [{ id: 'f', type: 'melody', inst: 'flute', notes, dyn, texts, ...extra }] });
    const vs = (song0) => { loadSong(song0); return eventList().filter((e) => e.tr && e.kind !== 'drum').sort((a, c) => a.t - c.t).map((e) => +e.v.toFixed(3)); };
    const incr = (a) => a.every((x, i) => i === 0 || x >= a[i - 1] - 1e-9) && a[a.length - 1] > a[0];
    const decr = (a) => a.every((x, i) => i === 0 || x <= a[i - 1] + 1e-9) && a[a.length - 1] < a[0];
    const res = {};
    const c1 = vs(mk([{ t: 192, x: 'cresc.' }], [{ t: 0, v: 'mp' }, { t: 576, v: 'f' }]));
    res.cresc = { before: c1.slice(0, 4), during: c1.slice(4, 12), after: c1.slice(12, 16) };
    const none = vs(mk([], [{ t: 0, v: 'mp' }, { t: 576, v: 'f' }]));
    res.none = none.slice(4, 12);
    const c2 = vs(mk([{ t: 192, x: 'poco a poco crescendo' }], [{ t: 0, v: 'mp' }]));
    res.noEnd = { during: c2.slice(4, 12), after: c2.slice(12, 16) };
    const d1 = vs(mk([{ t: 192, x: 'dim.' }], [{ t: 0, v: 'f' }, { t: 576, v: 'p' }]));
    res.dim = d1.slice(4, 13);
    const d2 = vs(mk([{ t: 192, x: 'decresc.' }], [{ t: 0, v: 'f' }, { t: 576, v: 'p' }]));
    const d3 = vs(mk([{ t: 192, x: 'diminuendo' }], [{ t: 0, v: 'f' }, { t: 576, v: 'p' }]));
    const other = vs(mk([{ t: 192, x: 'dimension' }, { t: 200, x: 'dolce' }], [{ t: 0, v: 'mp' }]));
    // 線のクレッシェンドがある所は、線のほうを使う（2重にしない）
    const both = vs(mk([{ t: 192, x: 'cresc.' }], [{ t: 0, v: 'mp' }, { t: 576, v: 'f' }], { hairpins: [{ s: 192, e: 576, type: 'cresc' }] }));
    const line = vs(mk([], [{ t: 0, v: 'mp' }, { t: 576, v: 'f' }], { hairpins: [{ s: 192, e: 576, type: 'cresc' }] }));
    // 打楽器も
    loadSong({ v: 2, title: 't', bpm: 120, bars: 6, key: 0, meter: [4, 4], tracks: [{ id: 'd', type: 'drum', kit: 'drums', grid: { snare: Object.fromEntries(Array.from({ length: 24 }, (_, i) => [i * 48, 1])) }, dyn: [{ t: 0, v: 'p' }, { t: 576, v: 'ff' }], texts: [{ t: 192, x: 'cresc.' }] }] });
    const dr = eventList().filter((e) => e.kind === 'drum').sort((a, c) => a.t - c.t).map((e) => +e.v.toFixed(3));
    // 楽譜の見た目は同じ（文字は文字のまま、線はふえない）
    loadSong(mk([{ t: 192, x: 'cresc.' }], [{ t: 0, v: 'mp' }, { t: 576, v: 'f' }]));
    const svgHp = document.querySelectorAll('#score .hp, svg .hp').length;
    let tor = null;
    if (tori) {
      loadSong(JSON.parse(tori)); const tr = song.tracks.find((t) => t.name === '1st Clarinet'); const tx = (tr.texts || []).find((x) => /cresc/.test(x.x));
      const b0 = barOf(tx.t), nd = (tr.dyn || []).find((q) => q.t > tx.t);
      const ev = eventList().filter((e) => e.tr === tr && e.t >= tx.t && e.t < (nd ? nd.t : tx.t + 1e9)).sort((a, c) => a.t - c.t).map((e) => +e.v.toFixed(3));
      tor = { bar: b0 + 1, until: nd ? [barOf(nd.t) + 1, nd.v] : null, first: ev[0], last: ev[ev.length - 1], n: ev.length };
    }
    return { res, d2: d2.slice(4, 13), d3: d3.slice(4, 13), other: other.slice(4, 12), both: both.slice(4, 12), line: line.slice(4, 12), dr: [dr.slice(4, 12), dr.slice(0, 4)], svgHp, tor };
  }, tori);
  const R = r.res;
  const same = (a, c) => JSON.stringify(a) === JSON.stringify(c);
  const up = (a) => a.every((x, i) => i === 0 || x >= a[i - 1]) && a[a.length - 1] > a[0] + 0.05;
  const down = (a) => a.every((x, i) => i === 0 || x <= a[i - 1]) && a[a.length - 1] < a[0] - 0.05;
  const flat = (a) => a.every((x) => x === a[0]);
  const ok = {
    'cresc.：文字から つぎの f まで だんだん大きく': up(R.cresc.during) && R.cresc.during[0] <= R.cresc.before[0] + 0.01 && R.cresc.after[0] >= R.cresc.during[R.cresc.during.length - 1],
    '文字がなければ、今までどおり（同じ大きさ）': flat(R.none),
    'つぎの強弱記号がないときは 2小節で終わる': up(R.noEnd.during) && flat(R.noEnd.after) && R.noEnd.after[0] >= R.noEnd.during[7],
    'dim.：だんだん小さく': down(r.res.dim),
    'decresc.・diminuendo も同じ': same(r.d2, r.res.dim) && same(r.d3, r.res.dim),
    'ほかの言葉（dimension・dolce）では変わらない': flat(r.other),
    '線のクレッシェンドと文字が両方あっても、線だけと同じ': same(r.both, r.line),
    '打楽器も だんだん大きく': up(r.dr[0]),
    '楽譜に線はふえない': r.svgHp === 0,
    '鳥之石楠船神：cresc. から つぎの強弱記号まで大きくなる': !r.tor || r.tor.last > r.tor.first,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
