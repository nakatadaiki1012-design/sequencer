// フルスコアの印刷：段のあいだを「ぶつからない分だけ」につめて五線を大きく。パート名・速さの文字は小さくしすぎない
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const af = process.env.AFX && fs.existsSync(process.env.AFX) ? fs.readFileSync(process.env.AFX, 'utf8') : null;
  const r = await p.evaluate(async (af) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    // 14パートの曲（上の7つは、まん中の音だけ。下の7つは）：上の段は低い音＋強弱、下の段は高い音。小節をずらして入れる（同じ小節では ぶつからない）
    const mk = (i) => i < 7 ? { id: 't' + i, type: 'melody', name: 'Part ' + (i + 1), inst: 'flute', vol: 0.8, pan: 0, notes: [{ s: 0, l: 384, p: 71, v: 1 }] } : ({ id: 't' + i, type: 'melody', name: 'Part ' + (i + 1), inst: 'flute', vol: 0.8, pan: 0, notes: [
      { s: 0, l: 96, p: 60 + (i % 3), v: 1 }, { s: 384 * 2, l: 96, p: i % 2 ? 52 : 90, v: 1 }, { s: 384 * 5, l: 96, p: i % 2 ? 90 : 52, v: 1 }, { s: 384 * 7 + 96, l: 48, p: 72, v: 1 }],
      dyn: [{ t: 0, v: 'mf' }, { t: 384 * 5, v: 'ff' }], hairpins: [{ s: 384 * 2, e: 384 * 3, type: 'cresc' }], texts: [{ t: 384 * 7, x: 'solo' }, { t: 384 * 6, x: 'cresc.', below: 1 }] });
    const s0 = sanitizeSong({ title: 'T', bpm: 100, bars: 8, meter: [4, 4], key: 0, tempos: { 4: 120 }, tempoWords: { 4: 'Allegro' }, rehearsal: { 4: 'A' }, tracks: Array.from({ length: 14 }, (_, i) => mk(i)), score: { orch: true, paper: 'b4', hideEmpty: false } });
    loadSong(s0);
    const plan = () => { const S = scoreSettings(); S.paper = 'b4'; S.hideEmpty = false; S.size = 'auto'; S.orch = true; return scorePlan(song.tracks.filter((t) => t.type === 'melody' || t.type === 'drum').map((t) => t.id)); };
    const run = (mod) => { const { o, a } = plan(); if (mod) mod(o); const res = ScoreFit.run(o, a); const L = Notation.lastLayout; const box = document.createElement('div'); box.innerHTML = res.svg; return { o, res, L, box }; };
    const A = run();
    const gaps = (L) => L.systems.map((sy) => sy.staves.map((st, i) => (i ? st.top - sy.staves[i - 1].top : 0)).slice(1));
    const gA = gaps(A.L)[0];
    const fs = (box, sel) => Math.max(0, ...[...box.querySelectorAll(sel)].map((e) => +e.getAttribute('font-size') || 0));
    const umm = A.o.unitMm;
    const out = { tight: A.o.tight, mm: A.res.mm, minGap: Math.min(...gA), maxGap: Math.max(...gA), pnameMm: fs(A.box, '.pname') * umm, twMm: fs(A.box, '.twords') * umm, rehMm: fs(A.box, '.reh') * umm, n: A.L.systems.length };
    // ページを下まで広げないで見る：何もない所は つまり、ぶつかる所だけ広い
    { const N = run((o) => { o.fillPage = false; }); const g = gaps(N.L)[0]; out.natMin = Math.min(...g); out.natMax = Math.max(...g); }
    // つめないとき（tight なし）：文字の大きさは今までどおり
    const B = run((o) => { o.tight = false; });
    out.loose = { mm: B.res.mm, pname: fs(B.box, '.pname'), tw: fs(B.box, '.twords'), reh: fs(B.box, '.reh'), minGap: Math.min(...gaps(B.L)[0]) };
    // ふつうの楽譜（印刷でない）：unitMm がなくても同じ
    const o2 = scoreOpts(song.tracks.map((t) => t.id), true); const b2 = document.createElement('div'); b2.innerHTML = Notation.render({ ...o2, width: 1300 });
    out.plain = { pname: fs(b2, '.pname'), tw: fs(b2, '.twords'), reh: fs(b2, '.reh') };
    if (af) {
      const sg = await MusicXMLImport.readFile(new TextEncoder().encode(af).buffer, 'a.musicxml'); loadSong(sanitizeSong(JSON.parse(JSON.stringify(sg))));
      const t0 = performance.now(); const C = run(); const ms = Math.round(performance.now() - t0);
      const pages = Notation.paginate(C.res.svg, C.L, pageRatio(PAPERS.b4));
      const sh = C.L.systems.filter((x) => x.s < 0.999).map((x) => x.s);
      out.af = { mm: C.res.mm, pages: pages.length, staves: C.L.systems[0].staves.length, shrunk: sh.length, minS: Math.min(1, ...sh), ms, pnameMm: fs(C.box, '.pname') * C.o.unitMm, twMm: fs(C.box, '.twords') * C.o.unitMm, minGap: Math.min(...gaps(C.L).flat()) };
    }
    return out;
  }, af);
  const ok = {
    'フルスコア（14パート）は、つめて組む': r.tight === true,
    'ぶつからない所は つまり（上から上まで 58〜80）、ぶつかる所だけ広い': r.natMin >= 57.9 && r.natMin <= 82 && r.natMax > r.natMin + 10,
    'つめないときより、せまい': r.minGap < r.loose.minGap,
    'パート名は 2.0mm より小さくしない': r.pnameMm >= 2.0,
    '速さのことば・練習番号は 2.8mm より小さくしない': r.twMm >= 2.8 && r.rehMm >= 2.8,
    'つめない楽譜の文字は今までどおり（11・13.5・14）': r.loose.pname === 11 && r.loose.tw === 13.5 && r.loose.reh === 14,
    '画面の楽譜の文字も今までどおり': r.plain.pname === 11 && r.plain.tw === 13.5 && r.plain.reh === 14,
    'エラーなし': errs.length === 0,
  };
  if (r.af) {
    ok['アッフェローチェ：B4・33段（打楽器も）で、五線 2.7mm 以上（前は 2.2mm）'] = r.af.mm >= 2.7 && r.af.staves === 33;
    ok['アッフェローチェ：39ページのまま'] = r.af.pages === 39;
    ok['アッフェローチェ：小さくするページは 8 ページまで・1割まで'] = r.af.shrunk <= 8 && r.af.minS >= 0.9;
    ok['アッフェローチェ：五線が かさならない（上から上まで 58 以上）'] = r.af.minGap >= 57.9;
  }
  console.log(JSON.stringify(r, null, 1)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs);
  await b.close();
})();
