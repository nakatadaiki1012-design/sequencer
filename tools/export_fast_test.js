// 音声の書き出し：長い曲でも おそくならない（音符を少しずつ足す）・のこり時間・「やめる」で本当に止まる
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); const p = await b.newPage({ viewport: { width: 1200, height: 800 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate(async () => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    // 8パート・bars 小節。16分音符をしきつめる
    const mk = (bars) => ({ title: 'x', bpm: 120, bars, tracks: Array.from({ length: 8 }, (_, k) => ({ type: 'melody', name: 'P' + k, inst: ['flute', 'clarinet', 'trumpet', 'trombone', 'horn', 'tuba', 'oboe', 'bassoon'][k], real: false, notes: Array.from({ length: bars * 16 }, (_, i) => ({ p: 48 + k * 3 + (i % 5), s: i, l: 1 })) })) });
    const stat = (buf) => { const ch = buf.getChannelData(0); const third = Math.floor(ch.length / 3); const e = [0, 0, 0]; let pk = 0; for (let i = 0; i < ch.length; i++) { const v = ch[i]; e[Math.min(2, Math.floor(i / third))] += v * v; if (Math.abs(v) > pk) pk = Math.abs(v); } return { len: ch.length, pk: +pk.toFixed(4), e: e.map((x) => +Math.sqrt(x / third).toFixed(4)) }; };
    const o = {};
    const run = async (bars) => { loadSong(sanitizeSong(mk(bars))); const t0 = performance.now(); const prog = []; const buf = await renderSong((q) => prog.push(q)); return { ms: Math.round(performance.now() - t0), n: song.tracks.reduce((a, t) => a + t.notes.length, 0), prog, ...stat(buf) }; };
    o.a = await run(20); o.b = await run(80);
    // 同じ曲を2回 → 同じ音
    const again = await run(20); o.same = again.len === o.a.len && again.e.every((x, i) => Math.abs(x - o.a.e[i]) < 0.03 * o.a.e[i]); o.again = again.e;
    // のこり時間の表示（はじめは出ない・とちゅうで出る）
    exportJob = { cancel: false, t0: performance.now() - 60000 };
    exportProgress('音を作っています…', 0.5); o.eta = document.querySelector('#expPct').textContent;
    exportJob.t0 = performance.now() - 20000; exportProgress('音を作っています…', 0.5); o.eta2 = document.querySelector('#expPct').textContent;
    exportJob.t0 = performance.now(); exportProgress('音を作っています…', 0.5); o.eta0 = document.querySelector('#expPct').textContent;
    exportProgress(null); exportJob = null;
    // 「やめる」：とちゅうで止まる（さいごまで作らない）
    loadSong(sanitizeSong(mk(80)));
    const t0 = performance.now(); let n = 0;
    const pr = exportWav();
    await new Promise((res) => { const iv = setInterval(() => { if (document.querySelector('#dlgExport').open && parseInt(document.querySelector('#expPct').textContent) >= 5) { clearInterval(iv); res(); } }, 20); });
    o.cancelBtn = !!document.querySelector('#expCancel') && document.querySelector('#expCancel').offsetParent !== null;
    document.querySelector('#expCancel').click();
    const out = await pr.then((v) => (v === undefined ? 'stopped' : 'finished'), (e) => 'error:' + e.message);
    o.cancel = { out, ms: Math.round(performance.now() - t0), dlg: document.querySelector('#dlgExport').open, job: exportJob === null };
    return o;
  });
  const ok = {};
  ok['音が出ている・曲のさいごまで音がある（あとから足した音符も鳴っている）'] = r.a.pk > 0.05 && r.b.e.every((x) => x > 0.01);
  ok['進みぐあいが、少しずつ ふえながら とどく'] = r.b.prog.length >= 10 && r.b.prog.every((x, i) => i === 0 || x >= r.b.prog[i - 1]);
  ok['長さが4倍の曲で、時間は 8倍より少ない（長いほど ぐんとおそくなる、がない）'] = r.b.ms < r.a.ms * 8;
  ok['同じ曲を2回書き出すと、同じ長さ・同じ大きさ（電子音のゆらぎの分、3%まで）'] = r.same;
  ok['のこり時間：「のこり およそ 1分」「のこり およそ 20秒」と出る・はじめは出ない'] = /のこり およそ 1分/.test(r.eta) && /のこり およそ 20秒/.test(r.eta2) && r.eta0 === '50%';
  ok['「やめる」ボタンがある・おすと とちゅうで止まる（画面もとじる）'] = r.cancelBtn && r.cancel.out === 'stopped' && !r.cancel.dlg && r.cancel.job && r.cancel.ms < r.b.ms * 0.8;
  ok['エラーなし'] = errs.length === 0;
  console.log(JSON.stringify({ again: r.again, a: { ...r.a, prog: r.a.prog.length }, b: { ...r.b, prog: r.b.prog.length }, eta: [r.eta, r.eta2, r.eta0], cancel: r.cancel, ok, errs }, null, 1));
  await b.close();
})();
