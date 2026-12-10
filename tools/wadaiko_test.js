// 和太鼓（長胴太鼓・桶胴太鼓・締太鼓）：録音で鳴る。余韻の長さ・高さが目安どおり。弱く打つと柔らかい録音。1打ごとに少しちがう
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate(async () => {
    const SR = 44100;
    // 1打を鳴らして、数字にする（-40dB までの長さ・いちばん強い高さ・明るさ）
    const hit = async (id, vel, at = 0.05, n = 1, gap = 0.125) => {
      const ctx = new OfflineAudioContext(1, SR * 3.2, SR);
      await Sound.Samples.loadDrums(ctx, [id]);
      for (let k = 0; k < n; k++) Sound.playDrum(ctx, ctx.destination, id, at + k * gap, vel, true);
      return (await ctx.startRendering()).getChannelData(0);
    };
    const info = (x) => {
      const N = 441, fr = Math.floor(x.length / N), rms = [];
      for (let i = 0; i < fr; i++) { let s = 0; for (let j = 0; j < N; j++) s += x[i * N + j] ** 2; rms.push(Math.sqrt(s / N) + 1e-12); }
      const mx = Math.max(...rms), i0 = rms.indexOf(mx);
      let i40 = rms.findIndex((v, i) => i > i0 && 20 * Math.log10(v / mx) < -40); if (i40 < 0) i40 = fr;
      // いちばん強い高さ（はじめの 0.3秒、40〜1000Hz を 2Hz ごとに）
      const a = Math.round(0.05 * SR), L = Math.round(0.3 * SR);
      let best = 0, bf = 0;
      for (let f = 40; f <= 1000; f += 2) { let re = 0, im = 0; for (let i = 0; i < L; i += 2) { const w = 2 * Math.PI * f * i / SR; re += x[a + i] * Math.cos(w); im += x[a + i] * Math.sin(w); } const m = re * re + im * im; if (m > best) { best = m; bf = f; } }
      // 明るさ：はじめの 0.1秒の、となりとの差の大きさ ÷ 大きさ（高い音が多いほど大きい）
      let d = 0, e = 0; for (let i = a + 1; i < a + 0.1 * SR; i++) { d += (x[i] - x[i - 1]) ** 2; e += x[i] ** 2; }
      return { ring: +((i40 - i0) * 0.01).toFixed(2), hz: bf, bright: +Math.sqrt(d / e).toFixed(4), peak: +x.reduce((m, v) => Math.max(m, Math.abs(v)), 0).toFixed(3) };
    };
    const out = {};
    for (const id of ['chodaiko', 'okedo', 'shime']) out[id] = { ff: info(await hit(id, 0.95)), p: info(await hit(id, 0.45)) };
    // 16分音符で4打：1打ごとの大きさが少しずつちがう
    const x = await hit('shime', 0.8, 0.05, 4, 0.125);
    const pk = [0, 1, 2, 3].map((k) => { let m = 0; const s = Math.round((0.05 + k * 0.125) * SR); for (let i = s; i < s + 0.03 * SR; i++) m = Math.max(m, Math.abs(x[i])); return +m.toFixed(4); });
    return { out, pk, has: ['chodaiko', 'okedo', 'shime'].every((id) => Sound.Samples.hasDrum(id)) };
  });
  const o = r.out;
  const ok = {
    '3つの太鼓は録音で鳴る': r.has,
    '長胴太鼓：低く（60〜110Hz）、余韻 1.5〜2.5秒': o.chodaiko.ff.hz >= 60 && o.chodaiko.ff.hz <= 110 && o.chodaiko.ff.ring >= 1.5 && o.chodaiko.ff.ring <= 2.5,
    '桶胴太鼓：中くらい（100〜200Hz）、余韻 0.5〜1.2秒': o.okedo.ff.hz >= 100 && o.okedo.ff.hz <= 200 && o.okedo.ff.ring >= 0.5 && o.okedo.ff.ring <= 1.2,
    '締太鼓：高く（250Hz より上）、短い（0.45秒まで）': o.shime.ff.hz > 250 && o.shime.ff.ring <= 0.45,
    '強く打つと、弱く打つより明るい（3つとも）': ['chodaiko', 'okedo', 'shime'].every((id) => o[id].ff.bright > o[id].p.bright * 1.1),
    '1打ごとに強さが少しちがう（機械っぽくない）': new Set(r.pk).size >= 3 && Math.max(...r.pk) / Math.min(...r.pk) < 1.35,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
