// 近い楽器の録音を借りている楽器の音色：ユーフォニアムはチューバより明るく・出だしがやわらかく、
// バリトンサックスはアルトサックスより低い音が太く、バスクラリネットはクラリネットより低く・こもった音に
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate(async () => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const fft = (x) => { // 実数 → 大きさ（2のべき乗の長さ）
      const n = x.length, re = Float64Array.from(x), im = new Float64Array(n);
      for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
      for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len; for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) { const c = Math.cos(a * k), s = Math.sin(a * k), ur = re[i + k], ui = im[i + k], vr = re[i + k + len / 2] * c - im[i + k + len / 2] * s, vi = re[i + k + len / 2] * s + im[i + k + len / 2] * c; re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi; } }
      return Array.from({ length: n / 2 }, (_, i) => Math.hypot(re[i], im[i]));
    };
    const one = async (inst, midi) => {
      const sr = 44100, ctx = new OfflineAudioContext(1, sr * 2, sr);
      await Sound.Samples.load(inst, ctx, [midi]);
      Sound.playNote(ctx, ctx.destination, inst, midi, 0.05, 1.5, 0.8, true);
      const buf = await ctx.startRendering(), x = buf.getChannelData(0);
      const N = 16384, a = Math.round(0.35 * sr), seg = Array.from({ length: N }, (_, i) => x[a + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)));
      const m = fft(seg); let e = 0, c = 0, lo = 0, hi = 0, mid = 0;
      m.forEach((v, i) => { const f = i * sr / N, p = v * v; e += p; c += f * p; if (f < 300) lo += p; if (f > 2000) hi += p; if (f > 600) mid += p; });
      // 出だしのかたさ：はじめの 25ms の大きさ ÷ 0.3秒あとの大きさ
      const rms = (a0, n) => { let q = 0; for (let i = a0; i < a0 + n; i++) q += x[i] * x[i]; return Math.sqrt(q / n); };
      const att = rms(Math.round(0.05 * sr), Math.round(0.025 * sr)) / rms(Math.round(0.35 * sr), Math.round(0.1 * sr));
      return { cent: Math.round(c / e), lo: +(lo / e).toFixed(3), hi: +(hi / e).toFixed(4), mid: +(mid / e).toFixed(4), att: +att.toFixed(3), real: Sound.Samples.ready(inst) };
    };
    return { tuba: await one('tuba', 46), euph: await one('euphonium', 46), sax: await one('sax', 49), bari: await one('barisax', 49), cl: await one('clarinet', 52), bcl: await one('bassclarinet', 52), tsax: await one('tenorsax', 52), tsaxBase: await one('sax', 52) };
  });
  const ok = {
    '録音で鳴っている': r.tuba.real && r.euph.real && r.bari.real && r.bcl.real,
    'ユーフォニアムはチューバより明るい（高い音が多い）': r.euph.cent > r.tuba.cent * 1.15 && r.euph.mid > r.tuba.mid * 1.5,
    'ユーフォニアムは出だしがやわらかい': r.euph.att < r.tuba.att * 0.85,
    'バリトンサックスはアルトサックスより低い音が多く、高い音が少ない（太く・低く）': r.bari.lo > r.sax.lo * 1.3 && r.bari.cent < r.sax.cent,
    'バスクラリネットはクラリネットより低い音が多く、こもっている': r.bcl.lo > r.cl.lo * 1.3 && r.bcl.hi < r.cl.hi * 0.6,
    'テナーサックスは今までどおり（アルトサックスの録音のまま）': r.tsax.cent === r.tsaxBase.cent,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
