// パート譜の名前に「in B♭」：移調楽器だけ。1ページ目の見出しと、2ページ目からの上の見出しに。印刷の画面で、つける／つけない
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = await p.evaluate(() => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const notes = [];
    for (let bb = 0; bb < 160; bb++) for (let k = 0; k < 8; k++) notes.push({ s: bb * 192 + k * 24, p: 67 + ((bb + k) % 7), l: 24 });
    const mk = (score) => ({ v: 2, title: 'テスト', bpm: 100, bars: 160, key: 0, score,
      tracks: [
        { id: 'c', type: 'melody', name: '1st Clarinet', inst: 'clarinet', trans: 2, notes },
        { id: 'h', type: 'melody', name: 'Horn', inst: 'horn', trans: 7, notes },
        { id: 'x', type: 'melody', name: 'Bari Sax.', inst: 'barisax', trans: 21, notes },
        { id: 'f', type: 'melody', name: 'Flute', inst: 'flute', notes },
        { id: 'p', type: 'melody', name: 'Piccolo', inst: 'piccolo', trans: -12, notes },
        { id: 'a', type: 'melody', name: 'Clarinet in A', inst: 'clarinet', trans: 3, notes },
      ] });
    const heads = (score) => {
      loadSong(mk(score));
      let h = '';
      const fake = { document: { write: (s) => { h += s; }, open: () => { h = ''; }, close: () => {}, body: {} } };
      const keep = window.open; window.open = () => fake;
      scoreSel = new Set(['c', 'h', 'x', 'f', 'p', 'a']);
      try { printParts(); } finally { window.open = keep; }
      const box = document.createElement('div'); box.innerHTML = h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/^[\s\S]*?<\/style>/, '');
      const first = [...box.querySelectorAll('.parthead')].map((e) => e.textContent);
      const more = [...box.querySelectorAll('text.pghead')].map((e) => e.textContent);
      return { first, more: [...new Set(more)] };
    };
    const orch = heads({ orch: true, partNamePlain: true, pageHeadPart: true });
    const plain = heads({});
    const off = heads({ orch: true, partNameIn: false });
    const on = heads({ partNameIn: true });
    // 保存して開きなおす：true/false はそのまま、へんな値は消す
    loadSong(mk({ orch: true, partNameIn: false })); const s1 = JSON.parse(JSON.stringify(sanitizeSong(JSON.parse(JSON.stringify(song))))).score.partNameIn;
    loadSong(mk({ partNameIn: 'yes' })); const s2 = sanitizeSong(JSON.parse(JSON.stringify(song))).score.partNameIn;
    // 印刷の画面のチェック：吹奏楽の書き方なら、ふだん ついている
    loadSong(mk({ orch: true }));
    let box = null;
    try { openScore(); box = document.querySelector('[data-c="partNameIn"]'); } catch (e) { /* 画面の開き方がちがうとき */ }
    const ui = box ? box.checked : null;
    return { orch, plain, off, on, s1, s2, ui };
  });
  const has = (a, s) => a.some((x) => x === s);
  const ok = {
    '吹奏楽：1st Clarinet in B♭・Horn in F・Bari Sax. in E♭': has(r.orch.first, '1st Clarinet in B♭') && has(r.orch.first, 'Horn in F') && has(r.orch.first, 'Bari Sax. in E♭'),
    'Flute・Piccolo（オクターブだけ）は そのまま': has(r.orch.first, 'Flute') && has(r.orch.first, 'Piccolo'),
    '名前に「in A」が入っていれば、2回書かない': has(r.orch.first, 'Clarinet in A') && !r.orch.first.some((x) => /in A in/.test(x)),
    '2ページ目からの上の見出しにも': r.orch.more.includes('1st Clarinet in B♭') && r.orch.more.includes('Flute'),
    '吹奏楽の書き方でないときは、ふだん つけない': has(r.plain.first, '1st Clarinet') && !r.plain.first.some((x) => / in [A-G]/.test(x) && x !== 'Clarinet in A'),
    '「つけない」にすると つけない／「つける」にすると つける': has(r.off.first, '1st Clarinet') && has(r.on.first, '1st Clarinet in B♭'),
    '保存して開きなおしても そのまま（へんな値は消す）': r.s1 === false && r.s2 === undefined,
    '印刷の画面のチェック（吹奏楽なら ついている）': r.ui === true,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
