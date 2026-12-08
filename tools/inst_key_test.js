// とちゅうで持ちかえた楽器の調号・音部記号（ソプラノサックス↔アルトサックス、バスクラリネット→ファゴット）
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 800 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate(async () => {
    const T = 192;
    const notes = (n) => Array.from({ length: n }, (_, i) => ({ s: i * T, p: 67, l: T }));
    const base = (tr) => sanitizeSong({ v: 2, title: 't', bpm: 100, meter: [4, 4], bars: 6, key: 0, scale: 'major', score: { orch: true }, tracks: tr });
    song = base([
      { id: 'ss', type: 'melody', name: 'Soprano Sax.', inst: 'sopsax', notes: notes(6), instChg: [{ t: 2 * T, inst: 'sax' }, { t: 4 * T, inst: 'sopsax' }] },
      { id: 'cl', type: 'melody', name: 'Clarinet', inst: 'clarinet', notes: notes(6) },
      { id: 'bc', type: 'melody', name: 'Bass Clarinet', inst: 'bassclarinet', notes: notes(6).map((n) => ({ ...n, p: 50 })), instChg: [{ t: 3 * T, inst: 'bassoon' }] },
    ]);
    cur = 0; version++;
    const o = scoreOpts(['ss', 'cl', 'bc'], true);
    const svg = Notation.render(o);
    const L = Notation.lastLayout;
    const st = (id) => L.systems[0].staves.find((s) => o.parts[s.pi].id === id);
    const kc = (id) => st(id).kcs.slice(0, 6).join(',');
    const ks = (b) => (svg.match(new RegExp(`class="ksig" data-b="${b}"`, 'g')) || []).length;
    const bcP = o.parts.find((q) => q.id === 'bc');
    // 曲ファイルを読みなおしても同じ
    const again = sanitizeSong(JSON.parse(JSON.stringify(song))); song = again; version++;
    const svg2 = Notation.render(scoreOpts(['ss', 'cl', 'bc'], true));
    // 自分で音部記号を決めたパートは、そのまま
    song.score.clefs = { bc: 'treble' }; version++;
    const o3 = scoreOpts(['bc'], true);
    return { ss: kc('ss'), cl: kc('cl'), ks2: ks(2), ks4: ks(4), bcClef: bcP.clefChg || null, same: svg2 === svg, own: o3.parts[0].clefChg || null };
  });
  const ok = {
    'ソプラノサックス（B♭）：はじめは♯2つ、3小節目からアルトサックス（E♭）の♯3つ、5小節目で♯2つにもどる': r.ss === '2,2,3,3,2,2',
    '持ちかえていないクラリネットは、♯2つのまま': r.cl === '2,2,2,2,2,2',
    '調号を書きなおすのは、持ちかえた段だけ': r.ks2 === 1 && r.ks4 === 1,
    'バスクラリネット→ファゴット：4小節目からヘ音記号': JSON.stringify(r.bcClef) === JSON.stringify({ 3: 'bass' }),
    '曲ファイルを読みなおしても同じ楽譜': r.same,
    '自分で音部記号を決めたパートは、自動でかえない': r.own === null,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
