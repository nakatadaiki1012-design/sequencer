// 録音の「質」を、アプリで実際に鳴らしてはかる
//  1) のばす楽器：9秒のばして、くり返しのつなぎ目で音が切れない・うねらない
//  2) 強弱：弱い録音と強い録音の切りかわり目で、音量が逆転しない
//  3) 音階：となりの音どうしの大きさがそろっている
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); if (process.env.DBG) { p.on('console', (m) => console.log(m.text())); await p.addInitScript(() => { window.DBG = 1; }); }
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = await p.evaluate(async () => {
    const SR = 44100;
    const idx = await (await fetch('samples/mp3/index.json')).json();
    const SUS = ['organ', 'pipeorgan', 'accordion', 'kenhamo', 'strings', 'violin', 'cello', 'contrabass', 'choir', 'trumpet', 'trombone', 'horn', 'tuba', 'brassens', 'sax', 'oboe', 'clarinet', 'bassoon', 'flute', 'piccolo', 'recorder', 'ocarina', 'shakuhachi', 'bagpipe'];
    const play = async (inst, midi, dur, len, vel) => { const ctx = new OfflineAudioContext(1, Math.round(SR * len), SR); Sound.Samples.vib = false; Sound.playNote(ctx, ctx.destination, inst, midi, 0.01, dur, vel, true); return (await ctx.startRendering()).getChannelData(0); };
    const win = (x, t0, t1, w) => { const out = []; const n = Math.round(w * SR); for (let i = Math.round(t0 * SR); i + n <= Math.round(t1 * SR); i += n) { let s = 0; for (let j = i; j < i + n; j++) s += x[j] * x[j]; out.push(10 * Math.log10(s / n + 1e-20)); } return out; };
    const med = (a) => { const s = a.slice().sort((m, n) => m - n); return s[s.length >> 1]; };
    // 耳に近い大きさ：0.2秒ごとのいちばん大きい所（たたく楽器）・0.3〜1.2秒（のばす楽器）
    const loud = (x, sus) => (sus ? 10 * Math.log10(win(x, 0.3, 1.2, 0.9).map((d) => 10 ** (d / 10))[0]) : Math.max(...win(x, 0, 1.2, 0.2)));
    const out = { loop: {}, soft: {}, scale: {} };
    const ctx0 = new OfflineAudioContext(1, 1, SR);
    for (const inst of Object.keys(idx.insts)) {
      const ns = idx.insts[inst]; const mid = ns[ns.length >> 1];
      const sus = SUS.includes(inst);
      const scale = []; for (let m = mid - 6; m <= mid + 6; m++) scale.push(m);
      const want = sus ? [...new Set([...ns, ...scale])] : scale;
      try { await Sound.Samples.load(inst, ctx0, want); } catch (e) { out.loop[inst] = 'よめない'; continue; }
      if (sus) {
        // ぜんぶの録音の高さで 9 秒のばす：20ミリ秒ごとの大きさの「落ちこみ」と、0.25秒ごとの「うねり」
        let drop = 0, sw = 0, worst = '';
        for (const m of ns) {
          const x = await play(inst, m, 9, 9.5, 0.8);
          // 落ちこみ：くり返しに入ったあと（3.2秒〜）の落ちこみから、もとの音にもともとあるゆれ（1.2〜3.2秒）を引いたもの
          const w = m < 48 ? 0.06 : 0.02;
          const nat = win(x, 1.2, 3.2, w), fine = win(x, 3.2, 8.8, w), slow = win(x, 2, 8.8, 0.25);
          const d = (med(fine) - Math.min(...fine)) - (med(nat) - Math.min(...nat)), s = Math.max(...slow) - Math.min(...slow);
          if (d > drop) { drop = d; worst = m; }
          sw = Math.max(sw, s);
        }
        out.loop[inst] = [+drop.toFixed(1), +sw.toFixed(1), worst];
      }
      // 強弱の切りかわり目（弱い録音 0.64 ↔ 強い録音 0.68）：大きさの差。ほぼ同じ強さなので、差は小さいほどよい
      if (idx.soft && idx.soft[inst]) {
        let mx = 0;
        for (const m of [mid - 6, mid - 3, mid, mid + 3, mid + 6]) { const a = loud(await play(inst, m, 1.3, 1.5, 0.64), sus), c = loud(await play(inst, m, 1.3, 1.5, 0.68), sus); const d = (c - a) - 20 * Math.log10(0.68 / 0.64); if (Math.abs(d) > Math.abs(mx)) mx = d; }
        out.soft[inst] = +mx.toFixed(1);
      }
      // 音階（半音ずつ13音）：となりどうしの大きさの差のうち、いちばん大きいもの
      const lv = []; for (const m of scale) lv.push(loud(await play(inst, m, 1.3, 1.5, 0.8), sus));
      let j = 0; for (let i = 1; i < lv.length; i++) j = Math.max(j, Math.abs(lv[i] - lv[i - 1]));
      out.scale[inst] = +j.toFixed(1);
    }
    // 出だしのそろい：半音ずつ 13 音を 1.2 秒おきに鳴らし、「拍から、音が半分の大きさになるまで」の時間をはかる
    out.onset = {};
    for (const inst of ['strings', 'violin', 'cello', 'contrabass', 'choir', 'flute', 'pipeorgan', 'trumpet']) {
      const ns = idx.insts[inst]; const mid = ns[ns.length >> 1];
      const run = async (early) => {
        Sound.Samples.early = early; Sound.Samples.vib = false;
        const ctx = new OfflineAudioContext(1, Math.round(SR * 16.5), SR);
        for (let i = 0; i < 13; i++) Sound.playNote(ctx, ctx.destination, inst, mid - 6 + i, 0.3 + i * 1.2, 0.5, 0.8, true);
        const x = (await ctx.startRendering()).getChannelData(0);
        const lag = [];
        for (let i = 0; i < 13; i++) {
          const t0 = 0.3 + i * 1.2, w = 220; let ref = 0;
          for (let j = Math.round((t0 + 0.3) * SR); j < Math.round((t0 + 0.48) * SR); j++) ref += x[j] * x[j];
          ref = Math.sqrt(ref / (0.18 * SR)) * 0.5;
          let k = Math.round((t0 - 0.12) * SR);
          for (; k < (t0 + 0.4) * SR; k += 44) { let e = 0; for (let j = k; j < k + w; j++) e += x[j] * x[j]; if (Math.sqrt(e / w) > ref) break; }
          lag.push((k / SR - t0) * 1000);
        }
        const mean = lag.reduce((a, c) => a + c, 0) / lag.length;
        if (window.DBG) console.log(inst, early, lag.map((v) => Math.round(v)).join(" "));
        return [Math.round(mean), Math.round(Math.max(...lag) - Math.min(...lag))];
      };
      const a = await run(false), c = await run(true);
      out.onset[inst] = `${a[0]}ms(ばらつき${a[1]}) → ${c[0]}ms(ばらつき${c[1]})`;
    }
    Sound.Samples.early = true;
    return out;
  });
  const f = (o) => Object.entries(o).map(([k, v]) => k + ' ' + (Array.isArray(v) ? v.join('/') : v)).join('  ');
  console.log('のばす音：くり返しで増えた落ちこみdB/うねりdB/いちばんわるい音\n ' + f(r.loop));
  console.log('強弱の切りかわり目の音量差dB\n ' + f(r.soft));
  console.log('音階のとなりどうしの差dB（最大）\n ' + f(r.scale));
  console.log('出だし：拍からのおくれ（平均）とばらつき  そろえない → そろえる\n ' + f(r.onset));
  const L = Object.values(r.loop).filter(Array.isArray);
  console.log('まとめ', JSON.stringify({ 'のばす音の落ちこみ 最大': Math.max(...L.map((v) => v[0])), 'うねり 最大': Math.max(...L.map((v) => v[1])), 'うねり3dBこえの楽器': L.filter((v) => v[1] > 3).length, '切りかわり目 最大': Math.max(...Object.values(r.soft).map(Math.abs)), '切りかわり目2dBこえ': Object.values(r.soft).filter((v) => Math.abs(v) > 2).length, '音階の差 平均': +(Object.values(r.scale).reduce((a, c) => a + c, 0) / Object.values(r.scale).length).toFixed(2), '音階の差3dBこえ': Object.values(r.scale).filter((v) => v > 3).length }));
  console.log('errors', errs); await b.close();
})();
