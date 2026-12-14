// 原譜どおりの「詰め方」：小節の幅（score.barW）・五線の間隔（score.staffGap / evenStaves）・ページの下まで広げない（score.fill）・好きな紙と上下左右の余白（score.paper / margins）
const { chromium } = require('playwright');
const path = require('path');
const SHOT = process.argv[2];
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = await p.evaluate(() => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const mk = (score) => {
      const s = newSong(); s.bars = 12; s.title = 'テスト';
      const mel = (id, name, inst, base, hi) => { const notes = []; for (let b = 0; b < 12; b++) { if (b % 6 === 3) for (let i = 0; i < 12; i++) notes.push({ s: b * 192 + i * 16, p: base + (i % 5), l: 16 }); else if (b % 6 === 1) for (let i = 0; i < 2; i++) notes.push({ s: b * 192 + i * 96, p: base + (hi && b === 1 ? 26 : 2), l: 96 }); else for (let i = 0; i < 4; i++) notes.push({ s: b * 192 + i * 48, p: base + i * 2 - (hi && b === 4 ? 20 : 0), l: 48 }); } return { id, type: 'melody', name, inst, notes }; };
      s.tracks = [mel('fl', 'Flute', 'flute', 72, true), mel('ob', 'Oboe', 'oboe', 67, false), mel('cl', 'Clarinet', 'clarinet', 60, true), mel('hn', 'Horn', 'horn', 55, false), mel('vc', 'Cello', 'cello', 43, true)];
      s.score = Object.assign({ orch: true, perLine: 6 }, score);
      loadSong(sanitizeSong(s));
      const ids = song.tracks.map((t) => t.id);
      const { o, a } = scorePlan(ids); const res = ScoreFit.run(o, a); const L = Notation.lastLayout;
      const sy = L.systems[0], W = sy.bars[sy.bars.length - 1].x1 - sy.bars[0].x0;
      const tops = sy.staves.map((st) => st.top);
      const P = a.papers[res.paperIdx];
      return { bw: sy.bars.map((B) => +((B.x1 - B.x0) / W).toFixed(4)), bw2: L.systems[1] ? L.systems[1].bars.map((B) => +((B.x1 - B.x0) / (L.systems[1].bars[5].x1 - L.systems[1].bars[0].x0)).toFixed(4)) : [], gaps: tops.slice(1).map((t, i) => +((t - tops[i]) / 8).toFixed(2)), nSys: L.systems.length, paper: [P.w, P.h, P.n], ratio: +o.pageRatio.toFixed(4), fill: o.fillPage, mono: sy.bars.every((B) => B.xs.every((x, i) => i === 0 || x > B.xs[i - 1]) && B.xs[0] > B.x0 && B.xs[B.xs.length - 1] < B.x1), score: JSON.stringify(song.score.barW || null), svg: res.svg };
    };
    const base = mk({});
    const want = { 0: 0.171, 1: 0.155, 2: 0.141, 3: 0.189, 4: 0.167, 5: 0.178 };
    const bw = mk({ barW: want });
    const part = mk({ barW: { 3: 0.3 } }); // 1つだけ決める
    const even = mk({ evenStaves: 11 });
    const gap = mk({ evenStaves: 11, staffGap: { hn: 24 } });
    const nofill = mk({ fill: false });
    const paper = mk({ paper: { w: 270, h: 342 }, margins: { t: 10, b: 14, l: 18, r: 12 } });
    const bad = mk({ barW: { x: 3, 2: 9, 4: 'a' }, staffGap: { fl: 1 }, evenStaves: 999, paper: { w: 3, h: 5 }, margins: 7, fill: 'no' });
    const out = { base, bw, part, even, gap, nofill, paper, bad };
    const svgs = { base: base.svg, tuned: mk({ barW: want, evenStaves: 11, fill: false }).svg };
    for (const k in out) delete out[k].svg;
    return { out, svgs };
  });
  const o = r.out; const ok = {};
  const want = [0.171, 0.155, 0.141, 0.189, 0.167, 0.178], sumW = want.reduce((a, v) => a + v, 0);
  console.log('自動の小節の幅', o.base.bw.join(' '), '／決めたあと', o.bw.bw.join(' '));
  ok['小節の幅：決めた比率どおりになる（ずれ 0.002 まで）'] = o.bw.bw.every((v, i) => Math.abs(v - want[i] / sumW) <= 0.002);
  ok['決めていない段（2段目）は、自動のまま'] = JSON.stringify(o.bw.bw2) === JSON.stringify(o.base.bw2);
  ok['小節の中の音符は、左から順にならび、小節からはみ出さない'] = o.bw.mono && o.part.mono;
  console.log('1つだけ決める', o.part.bw.join(' '));
  { const rest = (1 - 0.3 / (0.3 + 1 - o.base.bw[3])); const exp = o.base.bw.map((v, i) => (i === 3 ? 0.3 / (0.3 + 1 - o.base.bw[3]) : v / (0.3 + 1 - o.base.bw[3])));
    ok['1つだけ決めたとき：その小節が決めた広さになり、のこりは 自動の比率のまま 分け合う'] = o.part.bw.every((v, i) => Math.abs(v - exp[i]) <= 0.003) && rest > 0; }
  console.log('自動の段の間隔', o.base.gaps.join(' '), '／一定(11)', o.even.gaps.join(' '), '／ホルンの上だけ 24', o.gap.gaps.join(' '));
  ok['自動では 段の間隔が ばらばら（高い音・低い音のある段が広い）'] = Math.max(...o.base.gaps) - Math.min(...o.base.gaps) > 1;
  ok['段の間隔を一定に（11）：ぜんぶの段が 11'] = o.even.gaps.every((v) => Math.abs(v - 11) < 0.02);
  ok['パートごとの間隔：ホルンの上だけ 24、ほかは 11'] = JSON.stringify(o.gap.gaps.map((v) => Math.round(v * 10) / 10)) === JSON.stringify([11, 11, 24, 11]);
  ok['fill＝false：ページの下まで広げない（オーケストラの設定は そのまま）'] = o.base.fill === true && o.nofill.fill === false;
  console.log('紙', o.base.paper.join(' '), o.base.ratio, '→', o.paper.paper.join(' '), o.paper.ratio);
  ok['好きな紙（270×342mm）と 上下左右の余白：ページのたてよこの比が (342−10−14)/(270−18−12)'] = o.paper.paper[0] === 270 && o.paper.paper[1] === 342 && Math.abs(o.paper.ratio - (342 - 24) / (270 - 30)) < 0.001;
  ok['おかしな値（文字・大きすぎる数・小さすぎる紙）は すてて、自動と同じになる'] = JSON.stringify(o.bad) === JSON.stringify(o.base);
  ok['何も決めないとき：前と同じ（小節の幅の合計が 1）'] = Math.abs(o.base.bw.reduce((a, v) => a + v, 0) - 1) < 0.001;
  // 印刷のページ：紙の大きさと余白が CSS に入る
  const css = await p.evaluate(() => { song.score = Object.assign(song.score || {}, { paper: { w: 270, h: 342 }, margins: { t: 10, b: 14, l: 18, r: 12 } }); const ids = song.tracks.map((t) => t.id); scoreFull = scoreSvg(ids); scorePages = []; let html = ''; printScoreTo({ document: { write: (h) => { html += h; }, close() {} } }); const m = /@page\{[^}]*\}/.exec(html); return m ? m[0] : ''; });
  console.log(css);
  ok['印刷：@page に 270mm 342mm と、余白 10mm 12mm 14mm 18mm が入る'] = css.includes('270mm 342mm') && css.includes('margin:10mm 12mm 14mm 18mm');
  // 画面：「楽譜をつくる」の「原譜に合わせる」で 数字を入れる
  await p.evaluate(() => { delete song.score.paper; delete song.score.margins; delete song.score.barW; delete song.score.evenStaves; delete song.score.fill; openScore(); });
  await p.waitForTimeout(900);
  const ui0 = await p.evaluate(() => ({ has: !!document.querySelector('#scFine'), open: document.querySelector('#scFine').open, fill: document.querySelector('[data-fine="fill"]').checked }));
  await p.evaluate(() => { document.querySelector('#scFine').open = true; });
  const setv = async (k, v) => { await p.fill(`[data-fine="${k}"]`, String(v)); await p.dispatchEvent(`[data-fine="${k}"]`, 'change'); };
  await setv('even', 11); await setv('barw', '1=0.171, 2=0.155、3=0.141 4=0.189 5＝0.167 6:0.178 999=0.5 x=1');
  await setv('pw', 270); await setv('ph', 342); await setv('mt', 10); await setv('mb', 14); await setv('ml', 18); await setv('mr', 12);
  await p.uncheck('[data-fine="fill"]'); await p.waitForTimeout(1200);
  const ui1 = await p.evaluate(() => ({ S: JSON.stringify({ e: song.score.evenStaves, b: song.score.barW, p: song.score.paper, m: song.score.margins, f: song.score.fill }), sel: document.querySelector('[data-s="paper"]').value, txt: document.querySelector('[data-fine="barw"]').value, info: (document.querySelector('#scFitInfo') || {}).textContent || '', svg: !!document.querySelector('#scoreView svg') }));
  console.log(ui1.S, '|', ui1.sel, '|', ui1.txt, '|', ui1.info);
  ok['画面：「原譜に合わせる」のらんがあり、はじめは とじている'] = ui0.has && ui0.open === false && ui0.fill === true;
  ok['画面：入れた数字が 曲に入る（小節は 1から数えた番号で書く・おかしな所は すてる）'] = ui1.S === JSON.stringify({ e: 11, b: { 0: 0.171, 1: 0.155, 2: 0.141, 3: 0.189, 4: 0.167, 5: 0.178 }, p: { w: 270, h: 342 }, m: { t: 10, b: 14, l: 18, r: 12 }, f: false });
  ok['画面：用紙が「自由な大きさ」になり、楽譜が出て、紙の大きさが下に出る'] = ui1.sel === 'custom' && ui1.svg && ui1.info.includes('270×342mm');
  if (SHOT) await p.screenshot({ path: path.join(SHOT, 'spacing_dialog.png') });
  // 空にもどすと 自動にもどる／保存して開きなおしても 残る
  const rt = await p.evaluate(() => { const j = JSON.parse(JSON.stringify(song)); const s2 = sanitizeSong(j); return JSON.stringify([s2.score.barW, s2.score.evenStaves, s2.score.paper, s2.score.margins, s2.score.fill]); });
  ok['保存して開きなおしても、数字が そのまま残る'] = rt === JSON.stringify([{ 0: 0.171, 1: 0.155, 2: 0.141, 3: 0.189, 4: 0.167, 5: 0.178 }, 11, { w: 270, h: 342 }, { t: 10, b: 14, l: 18, r: 12 }, false]);
  await setv('even', ''); await setv('barw', ''); await setv('pw', ''); await setv('mt', ''); await setv('mb', ''); await setv('ml', ''); await setv('mr', ''); await p.check('[data-fine="fill"]'); await p.waitForTimeout(600);
  const ui2 = await p.evaluate(() => JSON.stringify([song.score.evenStaves, song.score.barW, song.score.paper, song.score.margins, song.score.fill]));
  ok['画面：空にもどすと、自動にもどる'] = ui2 === JSON.stringify([null, null, 'auto', null, null]);
  if (SHOT) { const pg = await b.newPage({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1 }); for (const k of ['base', 'tuned']) { await pg.setContent(`<body style="margin:0;background:#fff"><div style="width:1000px">${r.svgs[k]}</div></body>`); await pg.screenshot({ path: path.join(SHOT, `spacing_${k}.png`) }); } }
  ok['エラーなし'] = errs.length === 0; if (errs.length) console.log(errs);
  let ng = 0; for (const k in ok) { console.log(ok[k] ? 'OK ' : 'NG ', k); if (!ok[k]) ng++; }
  console.log(ng ? `NG ${ng}` : 'ぜんぶ OK'); await b.close(); process.exit(ng ? 1 : 0);
})();
