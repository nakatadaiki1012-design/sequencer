// 同じ音の連打（ピアノ・鉄琴・木琴・マリンバ）：前の音の余韻が重なって、音がだんだん大きく・にごらないこと
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = await p.evaluate(async () => {
    const SR = 44100, out = {};
    const c0 = new OfflineAudioContext(1, 1, SR);
    for (const [inst, midi] of [['piano', 60], ['glocken', 84], ['xylophone', 72], ['marimba', 60], ['vibraphone', 65]]) {
      await Sound.Samples.load(inst, c0);
      const go = async (choke) => {
        Sound.Samples.choke = choke; Sound.Samples.peak = 0;
        const ctx = new OfflineAudioContext(1, SR * 4, SR); const g = ctx.createGain(); g.connect(ctx.destination);
        for (let i = 0; i < 24; i++) Sound.playNote(ctx, g, inst, midi, 0.05 + i * 0.104, 0.1, 0.8, true); // 144 のテンポの16分音符
        const x = (await ctx.startRendering()).getChannelData(0);
        const lv = (i) => { let q = 0; const a = Math.round((0.05 + i * 0.104) * SR); for (let k = 0; k < 4000; k++) q += x[a + k] * x[a + k]; return Math.sqrt(q / 4000); };
        // 音ごとの大きさ：さいごの8つの「いちばん大きい÷いちばん小さい」（重なってにごると、音ごとに大きさがばらつく）
        const tail = Array.from({ length: 8 }, (_, i) => lv(16 + i));
        // となりどうしの音が、どれだけ同じ波形か（1＝まったく同じ録音のくり返し）
        const seg = (i) => x.subarray(Math.round((0.05 + i * 0.104) * SR), Math.round((0.05 + i * 0.104) * SR) + 3500);
        const cor = (u, w) => { let a = 0, bq = 0, c = 0; for (let k = 0; k < u.length; k++) { a += u[k] * w[k]; bq += u[k] * u[k]; c += w[k] * w[k]; } return a / Math.sqrt(bq * c); };
        const same = +cor(seg(20), seg(21)).toFixed(2);
        return { 同じさ: same, ふくらみ: +(tail.reduce((q, w) => q + w, 0) / 8 / lv(0)).toFixed(2), ばらつき: +(Math.max(...tail) / Math.min(...tail)).toFixed(2), 同時の音: Sound.Samples.peak };
      };
      out[inst] = { 前: await go(false), 今: await go(true) };
    }
    Sound.Samples.choke = true;
    return out;
  });
  const ok = {};
  for (const k in r) { ok[k + '：音がふくらまない（1.25倍まで）'] = r[k].今.ふくらみ < 1.25; ok[k + '：音ごとの大きさの差が、人が打つくらい（1.35倍まで）'] = r[k].今.ばらつき <= 1.35; ok[k + '：同時の音が4つまで'] = r[k].今.同時の音 <= 4; ok[k + '：1打ごとに音色が少しちがう'] = r[k].今.同じさ < r[k].前.同じさ - 0.02; }
  ok['エラーなし'] = errs.length === 0;
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); await b.close();
})();
