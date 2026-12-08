// 打楽器のロール：こまかく並べたシンバル・ロールの音が、つぶつぶにならず、1つの音としてのびること
//  はかり方：20ミリ秒ごとの大きさの「ばらつき」（平均に対する割合）。ロールなら小さい、1つずつ打つと大きい
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); });
  const r = await p.evaluate(async () => {
    const SR = 44100;
    const steps = (from, to, st) => { const o = {}; for (let t = from; t < to; t += st) o[t] = 1; return o; };
    const run = async (grid, bpm, kit = 'school') => {
      loadSong({ v: 2, title: 't', bpm, bars: 2, meter: [4, 4], key: 0, scale: 'major', tracks: [{ type: 'drum', name: 'd', kit, grid }] }, { own: true });
      HUMANIZE = false;
      const buf = await renderSong(null, {});
      const x = buf.getChannelData ? buf.getChannelData(0) : buf[0];
      return x;
    };
    // 1小節目（bpm 60 なら 0〜4秒）のうち、0.6〜3.6秒の大きさのばらつき
    const wob = (x, a, z) => { const v = []; for (let i = Math.round(a * SR); i + 882 <= Math.round(z * SR); i += 882) { let s = 0; for (let k = 0; k < 882; k++) s += x[i + k] * x[i + k]; v.push(Math.sqrt(s / 882)); } const m = v.reduce((q, w) => q + w, 0) / v.length; const sd = Math.sqrt(v.reduce((q, w) => q + (w - m) * (w - m), 0) / v.length); return { m: +m.toFixed(4), cv: +(sd / m).toFixed(3) }; };
    const lv = (x, a, z) => wob(x, a, z).m;
    // 「つぶつぶ」の強さ：大きさの変化の中に、打つ速さ（1秒に hz 回）の成分がどれだけあるか（平均の大きさに対する割合）
    const grain = (x, a, z, hz) => { const H = 220, v = []; for (let i = Math.round(a * SR); i + H <= Math.round(z * SR); i += H) { let q = 0; for (let k = 0; k < H; k++) q += Math.abs(x[i + k]); v.push(q / H); } const m = v.reduce((q, w) => q + w, 0) / v.length; let re = 0, im = 0; v.forEach((w, i) => { const ph = 2 * Math.PI * hz * i * H / SR; re += (w - m) * Math.cos(ph); im += (w - m) * Math.sin(ph); }); return +(2 * Math.hypot(re, im) / v.length / m).toFixed(3); };
    const out = {};
    const a = await run({ crash: steps(0, 192, 6) }, 60); // 32分音符のシンバル（間 0.125 秒）
    out.こまかいシンバル = wob(a, 0.6, 3.6); out.つぶつぶ = grain(a, 1, 3.5, 8);
    out.こまかいシンバルのあと = +(lv(a, 5.5, 6.5) / lv(a, 2, 3)).toFixed(3); // 打ちおわって 1.5 秒あと：消えている
    Sound.Samples.rolls = false; // 前のやり方（1つずつ打つ）
    const od = await run({ crash: steps(0, 192, 6) }, 60); out.前のやり方 = wob(od, 0.6, 3.6); out.前のつぶつぶ = grain(od, 1, 3.5, 8);
    Sound.Samples.rolls = true;
    // 打つ瞬間の「カツッ」の強さ：5ミリ秒ごとの大きさが、前の5ミリ秒の何倍にとびあがるか（いちばん大きい所）
    out.ゆっくりは1つずつ = wob(await run({ crash: steps(0, 192, 48) }, 60), 0.6, 3.6).cv;
    const c = await run({ cymRoll: steps(0, 192, 24) }, 60); // ロールの音を8分音符ごと
    out.ロールの音 = wob(c, 0.6, 3.6);
    const c1 = await run({ cymRoll: { 0: 1 } }, 60); // ロールの音を1つだけ：短くふくらんで消える
    out.ロール1つ = { 鳴る: lv(c1, 0.2, 0.5) > 0.002, 消える: lv(c1, 3, 3.5) < lv(c1, 0.2, 0.5) * 0.05 };
    const cr = await run({ cymRoll: { 0: 1, 24: 1, 48: 1, 72: 1, 96: 2, 120: 2, 144: 2, 168: 2 } }, 60); // 後半を強く：だんだん大きく
    out.強くすると大きく = +(lv(cr, 3, 3.9) / lv(cr, 1, 1.9)).toFixed(2);
    const sn = await run({ roll: steps(0, 192, 24) }, 60, 'fx'); // 小太鼓のロール
    out.小太鼓のロール = wob(sn, 0.6, 3.6);
    out.ふつうの音 = { 大太鼓: lv(await run({ odaiko: { 0: 2 } }, 60), 0.05, 0.4) > 0.01, サスペンデッド: lv(await run({ susCym: { 0: 2 } }, 60), 0.05, 0.4) > 0.01, すず: lv(await run({ suzu: { 0: 2 } }, 60), 0.05, 0.4) > 0.003 };
    return out;
  });
  const ok = {
    'こまかいシンバルがロールになる（ばらつき 0.25 より小さい）': r.こまかいシンバル.cv < 0.25,
    'ロールは打ちおわると消える': r.こまかいシンバルのあと < 0.1,
    '前のやり方より、つぶつぶが少ない（半分より小さい）': r.つぶつぶ < r.前のつぶつぶ / 2,
    'ゆっくりのシンバルは1つずつ打つ（ロールにしない）': r.ゆっくりは1つずつ > r.こまかいシンバル.cv * 1.3,
    'ロールの音がなめらか': r.ロールの音.cv < 0.25,
    'ロール1つ：鳴って消える': r.ロール1つ.鳴る && r.ロール1つ.消える,
    '強くすると大きくなる': r.強くすると大きく > 1.2,
    '小太鼓のロールがつづく': r.小太鼓のロール.cv < 0.35,
    '新しい録音が鳴る': r.ふつうの音.大太鼓 && r.ふつうの音.サスペンデッド && r.ふつうの音.すず,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r, null, 1)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs.slice(0, 3));
  await b.close();
})();
