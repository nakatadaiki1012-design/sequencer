'use strict';
/* ============================================================
   音を作る部分（Web Audio API で楽器の音を合成します）
   すべての関数は ctx（AudioContext / OfflineAudioContext）を受け取るので
   リアルタイム再生にも WAV 書き出しにも同じコードを使えます。
   ============================================================ */
const Sound = (() => {
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  /* ---------- ノイズ（雑音）バッファ ---------- */
  const noiseBufs = new WeakMap();
  function noiseBuf(ctx) {
    let b = noiseBufs.get(ctx);
    if (!b) {
      b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      noiseBufs.set(ctx, b);
    }
    return b;
  }
  function noiseSrc(ctx) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf(ctx);
    s.loop = true; // 長いシンバルでも、雑音がとちゅうで切れない
    return s;
  }
  const curves = new Map();
  function driveCurve(amount) {
    if (curves.has(amount)) return curves.get(amount);
    const n = 1024;
    const c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      c[i] = Math.tanh(x * amount) / Math.tanh(amount);
    }
    curves.set(amount, c);
    return c;
  }

  /* ---------- 弦をはじく音（カープラス・ストロング法） ---------- */
  const KS = {
    harpsichord: { len: 1.8, t60: 1.6, bright: 1.0, hp: 300 },
    clavinet: { len: 1.0, t60: 0.6, bright: 0.95, hp: 400 },
    pizz: { len: 0.8, t60: 0.45, bright: 0.45 },
    acbass: { len: 1.8, t60: 1.3, bright: 0.22, lp: 1100 },
    harp: { len: 2.6, t60: 2.4, bright: 0.35 },
    guitar: { len: 2.2, t60: 2.0, bright: 0.55 },
    eguitar: { len: 2.6, t60: 3.0, bright: 0.6, drive: 3, lp: 4500 },
    rockguitar: { len: 2.6, t60: 3.5, bright: 0.7, drive: 25, lp: 3200 },
    ukulele: { len: 1.4, t60: 1.0, bright: 0.7 },
    ebass: { len: 2.0, t60: 1.8, bright: 0.3, lp: 1500 },
    koto: { len: 2.6, t60: 2.6, bright: 0.8 },
    shamisen: { len: 1.4, t60: 1.0, bright: 0.97, drive: 1.6, hp: 250 },
    sanshin: { len: 1.6, t60: 1.3, bright: 0.6 },
  };
  const ksCache = new Map();
  function ksBuffer(ctx, midi, kind) {
    const sr = ctx.sampleRate;
    const key = sr + '|' + midi + '|' + kind;
    if (ksCache.has(key)) {
      const v = ksCache.get(key);
      ksCache.delete(key);
      ksCache.set(key, v);
      return v;
    }
    const cfg = KS[kind];
    const f = mtof(midi);
    const N = Math.max(2, Math.floor(sr / f - 0.5));
    const f0 = sr / (N + 0.5);
    const len = Math.floor(sr * cfg.len);
    const buf = ctx.createBuffer(1, len, sr);
    const y = buf.getChannelData(0);
    let prev = 0;
    for (let i = 0; i < N; i++) {
      prev += cfg.bright * (Math.random() * 2 - 1 - prev);
      y[i] = prev;
    }
    let mean = 0;
    for (let i = 0; i < N; i++) mean += y[i];
    mean /= N;
    for (let i = 0; i < N; i++) y[i] -= mean;
    const damp = Math.pow(0.001, 1 / (f0 * cfg.t60 * (midi > 72 ? 0.7 : 1)));
    for (let i = N; i < len; i++) {
      const a = y[i - N];
      const b = i - N - 1 >= 0 ? y[i - N - 1] : 0;
      y[i] = damp * 0.5 * (a + b);
    }
    let peak = 0;
    for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(y[i]));
    if (peak > 0) for (let i = 0; i < len; i++) y[i] *= 0.8 / peak;
    const v = { buf, rate: f / f0 };
    ksCache.set(key, v);
    if (ksCache.size > 160) ksCache.delete(ksCache.keys().next().value);
    return v;
  }

  /* ---------- 発振器でつくる楽器 ----------
     layers: [波形, 倍音の倍率, 音量, デチューン(セント)]
     a/d/s/r: 立ち上がり・減衰・持続レベル・余韻
     perc: 打鍵楽器（だんだん小さくなる）  lp/hp: フィルター  lpEnv: 音の出だしで明るくする
     vib: [速さHz, 深さ]  breath: 息の音  formants: 人の声の響き  drive: ひずみ */
  const OSC = {
    piano: { layers: [['triangle', 1, 0.55], ['sine', 2, 0.25], ['sine', 4, 0.06]], a: 0.004, d: 0.8, s: 0.15, r: 0.25, lp: 5000, perc: true },
    epiano: { layers: [['sine', 1, 0.6], ['sine', 2, 0.12], ['sine', 14, 0.05]], a: 0.003, d: 1.1, s: 0.2, r: 0.3, perc: true, trem: [5, 0.15] },
    epiano2: { layers: [['sine', 1, 0.5], ['triangle', 3, 0.12], ['sine', 7, 0.06]], a: 0.003, d: 0.7, s: 0.15, r: 0.25, perc: true },
    organ: { layers: [['sine', 1, 0.4], ['sine', 2, 0.28], ['sine', 3, 0.14], ['sine', 4, 0.1]], a: 0.01, d: 0.1, s: 1, r: 0.06 },
    pipeorgan: { layers: [['sine', 0.5, 0.25], ['sine', 1, 0.35], ['sine', 2, 0.22], ['sine', 4, 0.12], ['triangle', 3, 0.06]], a: 0.08, d: 0.1, s: 1, r: 0.3 },
    accordion: { layers: [['sawtooth', 1, 0.17, -8], ['sawtooth', 1, 0.17, 8], ['square', 2, 0.05]], a: 0.04, d: 0.1, s: 0.9, r: 0.08, lp: 2600 },
    kenhamo: { layers: [['sawtooth', 1, 0.22], ['square', 1, 0.12]], a: 0.03, d: 0.1, s: 0.9, r: 0.06, lp: 2400, vib: [5, 0.003] },
    strings: { layers: [['sawtooth', 1, 0.2, -7], ['sawtooth', 1, 0.2, 7]], a: 0.15, d: 0.3, s: 0.85, r: 0.35, lp: 2600, vib: [5.5, 0.003] },
    brassens: { layers: [['sawtooth', 1, 0.2, -10], ['sawtooth', 1, 0.2, 10], ['sawtooth', 1, 0.15]], a: 0.05, d: 0.2, s: 0.8, r: 0.12, lp: 900, lpEnv: 2400 },
    trumpet: { layers: [['sawtooth', 1, 0.36]], a: 0.04, d: 0.2, s: 0.75, r: 0.1, lp: 900, lpEnv: 2600, vib: [5.5, 0.002] },
    trombone: { layers: [['sawtooth', 1, 0.36]], a: 0.06, d: 0.2, s: 0.8, r: 0.12, lp: 600, lpEnv: 1500 },
    horn: { layers: [['sawtooth', 1, 0.25], ['triangle', 1, 0.25]], a: 0.08, d: 0.2, s: 0.85, r: 0.18, lp: 700, lpEnv: 600 },
    tuba: { layers: [['sawtooth', 1, 0.3], ['sine', 1, 0.3]], a: 0.06, d: 0.2, s: 0.85, r: 0.12, lp: 400, lpEnv: 500 },
    sax: { layers: [['sawtooth', 1, 0.25], ['square', 1, 0.12]], a: 0.04, d: 0.2, s: 0.8, r: 0.1, lp: 1600, lpEnv: 1500, vib: [5, 0.004], breath: 0.03 },
    clarinet: { layers: [['square', 1, 0.3], ['sine', 3, 0.05]], a: 0.04, d: 0.1, s: 0.9, r: 0.08, lp: 1800 },
    oboe: { layers: [['sawtooth', 1, 0.25], ['square', 2, 0.08]], a: 0.04, d: 0.1, s: 0.85, r: 0.08, formants: [[1100, 1], [2800, 0.5]], vib: [5.5, 0.004] },
    bassoon: { layers: [['sawtooth', 1, 0.3]], a: 0.05, d: 0.1, s: 0.85, r: 0.08, formants: [[450, 1], [1200, 0.4]] },
    flute: { layers: [['sine', 1, 0.7], ['sine', 2, 0.05]], a: 0.07, d: 0.1, s: 0.9, r: 0.1, vib: [5.5, 0.006], breath: 0.09 },
    recorder: { layers: [['sine', 1, 0.7], ['triangle', 2, 0.07]], a: 0.04, d: 0.1, s: 0.9, r: 0.08, vib: [5, 0.004], breath: 0.05 },
    xylophone: { layers: [['sine', 1, 0.75], ['sine', 4, 0.18], ['sine', 10, 0.04]], a: 0.002, d: 0.16, s: 0, r: 0.2, perc: true },
    glocken: { layers: [['sine', 1, 0.6], ['sine', 2.76, 0.14], ['sine', 5.4, 0.07]], a: 0.002, d: 1.0, s: 0, r: 1.2, perc: true },
    tubularbell: { layers: [['sine', 1, 0.45], ['sine', 2.0, 0.2], ['sine', 3.0, 0.15], ['sine', 4.2, 0.1], ['sine', 5.4, 0.06]], a: 0.002, d: 2.2, s: 0, r: 2.0, perc: true },
    timpani: { layers: [['sine', 1, 0.8], ['sine', 1.5, 0.2], ['sine', 1.98, 0.1]], a: 0.004, d: 1.2, s: 0, r: 0.8, perc: true, pitchDrop: 0.03, thump: 0.3 },
    musicbox: { layers: [['sine', 1, 0.6], ['sine', 3, 0.1], ['sine', 6.1, 0.05]], a: 0.002, d: 0.7, s: 0, r: 0.9, perc: true },
    steeldrum: { layers: [['sine', 1, 0.55], ['sine', 2, 0.25], ['sine', 3.01, 0.12], ['sine', 4.1, 0.05]], a: 0.003, d: 0.6, s: 0, r: 0.5, perc: true },
    shakuhachi: { layers: [['sine', 1, 0.6], ['triangle', 2, 0.04]], a: 0.12, d: 0.1, s: 0.85, r: 0.15, vib: [4.5, 0.008], breath: 0.22 },
    shinobue: { layers: [['sine', 1, 0.55], ['sine', 2, 0.1], ['triangle', 3, 0.03]], a: 0.05, d: 0.08, s: 0.9, r: 0.12, vib: [5.5, 0.01], breath: 0.3 },
    choir: { layers: [['sawtooth', 1, 0.25, -6], ['sawtooth', 1, 0.25, 6]], a: 0.18, d: 0.2, s: 0.9, r: 0.35, formants: [[750, 1], [1150, 0.6], [2600, 0.25]], vib: [5, 0.005] },
    bagpipe: { layers: [['sawtooth', 1, 0.3], ['sawtooth', 0.5, 0.12]], a: 0.03, d: 0.1, s: 0.95, r: 0.05, formants: [[1000, 1], [2400, 0.6]] },
    synth1: { layers: [['sawtooth', 1, 0.2, -8], ['sawtooth', 1, 0.2, 8]], a: 0.2, d: 0.4, s: 0.8, r: 0.5, lp: 1800 },
    synth2: { layers: [['square', 1, 0.2, -5], ['square', 1, 0.2, 5]], a: 0.01, d: 0.2, s: 0.7, r: 0.1, lp: 3500 },
    synth3: { layers: [['sine', 1, 0.4], ['sine', 2.005, 0.2], ['sine', 0.5, 0.2]], a: 0.3, d: 0.5, s: 0.8, r: 0.8 },
    synthbell: { layers: [['sine', 1, 0.5], ['sine', 3.5, 0.2], ['sine', 7.1, 0.07]], a: 0.002, d: 0.9, s: 0, r: 1.0, perc: true },
    lead1: { layers: [['sawtooth', 1, 0.3]], a: 0.005, d: 0.2, s: 0.8, r: 0.08, lp: 4000, vib: [6, 0.004] },
    lead2: { layers: [['square', 1, 0.3]], a: 0.005, d: 0.2, s: 0.8, r: 0.08, lp: 3000, vib: [6, 0.004] },
    lead3: { layers: [['sawtooth', 1, 0.2], ['sawtooth', 1.5, 0.12]], a: 0.005, d: 0.2, s: 0.8, r: 0.08, lp: 3500 },
    chip: { layers: [['square', 1, 0.28]], a: 0.002, d: 0.05, s: 0.9, r: 0.02 },
    chip2: { layers: [['triangle', 1, 0.5]], a: 0.002, d: 0.05, s: 0.9, r: 0.02 },
    sbass1: { layers: [['sawtooth', 1, 0.35], ['square', 0.5, 0.15]], a: 0.005, d: 0.25, s: 0.5, r: 0.06, lp: 500, lpEnv: 1500 },
    sbass2: { layers: [['square', 1, 0.3]], a: 0.005, d: 0.3, s: 0.6, r: 0.06, lp: 700 },
    sbass3: { layers: [['sine', 1, 0.7], ['triangle', 1, 0.15]], a: 0.005, d: 0.4, s: 0.7, r: 0.08 },
    // ---- 追加の電子音（数字だけで作る音。ファイルは増えない） ----
    pad1: { layers: [['sawtooth', 1, 0.18, -9], ['sawtooth', 1, 0.18, 9], ['sine', 0.5, 0.12]], a: 0.5, d: 0.6, s: 0.85, r: 0.9, lp: 1100 },
    pad2: { layers: [['sine', 1, 0.4], ['sine', 2.01, 0.16], ['sine', 4.02, 0.06]], a: 0.4, d: 0.6, s: 0.85, r: 1.2 },
    pad3: { layers: [['square', 1, 0.14, -6], ['square', 1, 0.14, 6], ['triangle', 2, 0.08]], a: 0.35, d: 0.5, s: 0.8, r: 0.8, lp: 1500 },
    supersaw: { layers: [['sawtooth', 1, 0.14, -14], ['sawtooth', 1, 0.14, -5], ['sawtooth', 1, 0.14, 5], ['sawtooth', 1, 0.14, 14]], a: 0.01, d: 0.3, s: 0.8, r: 0.2, lp: 5000 },
    synpluck: { layers: [['sawtooth', 1, 0.3], ['square', 1, 0.1]], a: 0.002, d: 0.2, s: 0, r: 0.18, lp: 1200, lpEnv: 3000, perc: true },
    synstr: { layers: [['sawtooth', 1, 0.15, -11], ['sawtooth', 1, 0.15, 0], ['sawtooth', 1, 0.15, 11]], a: 0.25, d: 0.3, s: 0.9, r: 0.5, lp: 3200 },
    synbrass: { layers: [['sawtooth', 1, 0.18, -6], ['sawtooth', 1, 0.18, 6], ['sawtooth', 1, 0.12]], a: 0.03, d: 0.25, s: 0.8, r: 0.14, lp: 800, lpEnv: 3000 },
    lead4: { layers: [['sine', 1, 0.55], ['sine', 2, 0.08]], a: 0.01, d: 0.2, s: 0.9, r: 0.1, vib: [5.5, 0.005] },
    lead5: { layers: [['sawtooth', 1, 0.22], ['square', 2, 0.1]], a: 0.004, d: 0.15, s: 0.8, r: 0.07, lp: 6000 },
    lead6: { layers: [['triangle', 1, 0.5], ['square', 1, 0.08]], a: 0.01, d: 0.2, s: 0.85, r: 0.12, lp: 2500, vib: [5, 0.004] },
    organ2: { layers: [['sine', 1, 0.34], ['sine', 2, 0.26], ['sine', 3, 0.2], ['sine', 4, 0.1], ['sine', 6, 0.07]], a: 0.006, d: 0.1, s: 1, r: 0.05, trem: [6.5, 0.12] },
    organ3: { layers: [['sine', 1, 0.5], ['sine', 2, 0.1]], a: 0.02, d: 0.1, s: 1, r: 0.1 },
    epiano3: { layers: [['sine', 1, 0.55], ['sine', 4, 0.09], ['sine', 11, 0.03]], a: 0.003, d: 1.3, s: 0.15, r: 0.4, perc: true, trem: [4.5, 0.2] },
    toypiano: { layers: [['sine', 1, 0.55], ['sine', 3.9, 0.16], ['sine', 8.1, 0.05]], a: 0.002, d: 0.3, s: 0, r: 0.3, perc: true },
    bell2: { layers: [['sine', 1, 0.5], ['sine', 4.2, 0.14], ['sine', 9.3, 0.04]], a: 0.002, d: 1.3, s: 0, r: 1.4, perc: true },
    bell3: { layers: [['sine', 1, 0.5], ['sine', 2, 0.18], ['sine', 3.01, 0.1]], a: 0.004, d: 1.0, s: 0, r: 1.0, perc: true },
    chip3: { layers: [['square', 1, 0.2], ['square', 2, 0.1]], a: 0.002, d: 0.05, s: 0.9, r: 0.02 },
    chip4: { layers: [['sawtooth', 1, 0.24]], a: 0.002, d: 0.05, s: 0.9, r: 0.02 },
    chip5: { layers: [['square', 1, 0.26]], a: 0.002, d: 0.09, s: 0, r: 0.05, perc: true },
    sbass4: { layers: [['sawtooth', 1, 0.24, -8], ['sawtooth', 1, 0.24, 8]], a: 0.005, d: 0.3, s: 0.7, r: 0.08, lp: 350, lpEnv: 900 },
    sbass5: { layers: [['sine', 1, 0.85]], a: 0.004, d: 0.9, s: 0.3, r: 0.25, pitchDrop: 0.25 },
    sbass6: { layers: [['square', 1, 0.24], ['sawtooth', 1, 0.16]], a: 0.004, d: 0.18, s: 0.4, r: 0.06, lp: 500, lpEnv: 2600 },
    // 授業でよく使われるシンセ（シンセサイザー・リード・ベース 各7種類）にそろえるための音。立ち上がり・のび・倍音を、はかった数字に合わせて作った（録音は使わない）
    synth4: { layers: [['sawtooth', 1, 0.16, -10], ['sawtooth', 1, 0.16, 10], ['sawtooth', 2, 0.06]], a: 0.25, d: 0.3, s: 0.85, r: 0.35, lp: 6000 },
    synth5: { layers: [['sine', 1, 0.3], ['sine', 2, 0.24], ['sine', 3, 0.3], ['triangle', 4, 0.05]], a: 0.68, d: 0.3, s: 0.9, r: 0.08, trem: [6.9, 0.18] },
    synth6: { layers: [['sawtooth', 1, 0.22, -4], ['sawtooth', 1, 0.22, 4]], a: 0.42, d: 1.1, s: 0.15, r: 1.4, lp: 2400 },
    synth7: { layers: [['sawtooth', 1, 0.2, -7], ['square', 1, 0.12, 7], ['sawtooth', 2, 0.08]], a: 0.32, d: 0.75, s: 0, r: 0.8, lp: 5000, perc: true },
    synth8: { layers: [['square', 1, 0.3]], a: 0.004, d: 0.63, s: 0, r: 0.8, lp: 2500, perc: true },
    synth9: { layers: [['sawtooth', 1, 0.2, -8], ['sawtooth', 1, 0.2, 8]], a: 0.004, d: 0.5, s: 0.03, r: 0.8, lp: 6000, perc: true },
    synth10: { layers: [['sawtooth', 1, 0.2, -3], ['sawtooth', 1, 0.2, 3]], a: 0.78, d: 0.3, s: 0.9, r: 0.06, lp: 3500 },
    lead7: { layers: [['triangle', 1, 0.3], ['sine', 2, 0.28], ['sawtooth', 1, 0.05]], a: 0.22, d: 0.2, s: 0.9, r: 1.4, lp: 1500 },
    lead8: { layers: [['sawtooth', 1, 0.2], ['square', 2, 0.14]], a: 0.14, d: 0.3, s: 0.8, r: 1.2, lp: 4200, vib: [5, 0.003] },
    lead9: { layers: [['sawtooth', 1, 0.2], ['sawtooth', 2, 0.2]], a: 0.1, d: 0.2, s: 0.6, r: 0.04, lp: 6000 },
    lead10: { layers: [['sawtooth', 1, 0.32]], a: 0.1, d: 0.2, s: 0.85, r: 0.6, lp: 6500, vib: [5.5, 0.003] },
    lead11: { layers: [['pulse', 1, 0.3]], a: 0.005, d: 0.2, s: 0.9, r: 1.1, lp: 6000 },
    sbass7: { layers: [['sine', 1, 0.7], ['sawtooth', 1, 0.14]], a: 0.008, d: 0.3, s: 0.65, r: 0.05, lp: 160, lpEnv: 500 },
    sbass8: { layers: [['triangle', 1, 0.6], ['sine', 1, 0.3]], a: 0.012, d: 0.3, s: 0.75, r: 0.05, lp: 200, lpEnv: 700 },
    sbass9: { layers: [['sawtooth', 1, 0.3], ['sine', 7, 0.1]], a: 0.012, d: 0.4, s: 0.7, r: 0.5, lp: 600 },
    sbass10: { layers: [['sawtooth', 2, 0.3], ['sine', 1, 0.22]], a: 0.005, d: 0.3, s: 0.7, r: 0.05, lp: 600 },
    sbass11: { layers: [['sawtooth', 1, 0.3], ['sine', 3, 0.16]], a: 0.005, d: 0.25, s: 0.7, r: 0.05, lp: 500, lpEnv: 900 },
    sbass12: { layers: [['sawtooth', 1, 0.34]], a: 0.012, d: 0.3, s: 0.8, r: 0.05, lp: 5000 },
    whistle: { layers: [['sine', 1, 0.7]], a: 0.05, d: 0.1, s: 0.9, r: 0.1, vib: [5.5, 0.008], breath: 0.04 },
    windsyn: { layers: [['sine', 1, 0.45], ['triangle', 2, 0.05]], a: 0.15, d: 0.2, s: 0.85, r: 0.3, vib: [4.5, 0.005], breath: 0.25 },
  };

  /* ---------- 楽器の一覧（カテゴリーごと） ---------- */
  const CATS = [
    { id: 'key', name: '鍵盤', icon: '🎹', list: [['piano', 'ピアノ', 0], ['epiano', 'エレクトリックピアノ1', 4], ['epiano2', 'エレクトリックピアノ2', 5], ['clavinet', 'クラビネット', 7], ['harpsichord', 'チェンバロ', 6], ['organ', 'オルガン', 16], ['pipeorgan', 'パイプオルガン', 19], ['accordion', 'アコーディオン', 21], ['kenhamo', '鍵盤ハーモニカ', 22], ['celesta', 'チェレスタ', 8]] },
    { id: 'orch', name: 'オーケストラ', icon: '🎻', list: [['strings', 'ストリングス', 48], ['violin', 'バイオリン', 40], ['viola', 'ビオラ', 41], ['cello', 'チェロ', 42], ['contrabass', 'コントラバス', 43], ['pizz', 'ピチカート', 45], ['acbass', 'アコースティックベース', 32], ['brassens', 'ブラスアンサンブル', 61], ['trumpet', 'トランペット', 56], ['cornet', 'コルネット', 56], ['flugelhorn', 'フリューゲルホルン', 56], ['trombone', 'トロンボーン', 57], ['basstrombone', 'バストロンボーン', 57], ['horn', 'ホルン', 60], ['euphonium', 'ユーフォニアム', 58], ['tuba', 'チューバ', 58], ['sopsax', 'ソプラノサックス', 64], ['sax', 'アルトサックス', 65], ['tenorsax', 'テナーサックス', 66], ['barisax', 'バリトンサックス', 67], ['clarinet', 'クラリネット', 71], ['altoclarinet', 'アルトクラリネット', 71], ['bassclarinet', 'バスクラリネット', 71], ['contrabassclarinet', 'コントラバスクラリネット', 71], ['ebclarinet', 'E♭クラリネット', 71], ['oboe', 'オーボエ', 68], ['englishhorn', 'イングリッシュホルン', 69], ['bassoon', 'ファゴット', 70], ['contrabassoon', 'コントラファゴット', 70], ['piccolo', 'ピッコロ', 72], ['flute', 'フルート', 73], ['recorder', 'リコーダー', 74], ['ocarina', 'オカリナ', 79], ['xylophone', '木琴', 13], ['marimba', 'マリンバ', 12], ['vibraphone', 'ビブラフォン', 11], ['glocken', '鉄琴', 9], ['harp', 'ハープ', 46], ['tubularbell', 'チューブラーベル', 14], ['timpani', 'ティンパニ', 47]] },
    { id: 'wa', name: '和楽器', icon: '🎎', list: [['koto', '琴', 107], ['shamisen', '三味線', 106], ['sanshin', '三線', 106], ['shakuhachi', '尺八', 77], ['shinobue', '篠笛', 77], ['taikodrum', '太鼓（音程つき）', 116]] },
    { id: 'band', name: 'ギター・ベース', icon: '🎸', list: [['guitar', 'クラシックギター', 24], ['steelguitar', 'フォークギター', 25], ['eguitar', 'エレクトリックギター', 27], ['rockguitar', 'ロックギター', 30], ['ukulele', 'ウクレレ', 24], ['ebass', 'エレクトリックベース', 33]] },
    { id: 'synth', name: 'シンセサイザー', icon: '🎛', list: [['synth1', 'シンセ（やわらか）', 89], ['synth2', 'シンセ（四角い音）', 80], ['synth3', 'シンセ（ふんわり）', 88], ['synthbell', 'シンセベル', 98], ['lead1', 'シンセリード1', 81], ['lead2', 'シンセリード2', 80], ['lead3', 'シンセリード3', 87], ['chip', 'ピコピコ（8bit）', 80], ['chip2', 'ピコピコ（やわらか）', 80], ['sbass1', 'シンセベース1', 38], ['sbass2', 'シンセベース2', 39], ['sbass3', 'シンセベース3', 38]] },
    { id: 'synth2', name: 'シンセ（もっと）', icon: '🎚', list: [['pad1', 'パッド（あたたかい）', 89], ['pad2', 'パッド（ガラス）', 88], ['pad3', 'パッド（やわらかい四角）', 90], ['synstr', 'シンセストリングス', 50], ['synbrass', 'シンセブラス', 62], ['supersaw', 'スーパーソウ', 81], ['synpluck', 'シンセプラック', 84], ['lead4', 'リード（まるい）', 79], ['lead5', 'リード（するどい）', 81], ['lead6', 'リード（やさしい）', 80], ['whistle', '口笛', 78], ['windsyn', '風の笛', 77], ['organ2', 'ロックオルガン', 18], ['organ3', 'やわらかいオルガン', 16], ['epiano3', 'エレピ（きらきら）', 4], ['toypiano', 'トイピアノ', 8], ['bell2', 'ガラスのベル', 98], ['bell3', 'あたたかいベル', 14], ['chip3', 'ピコピコ（オクターブ）', 80], ['chip4', 'ピコピコ（ギザギザ）', 81], ['chip5', 'ピコピコ（みじかい）', 80], ['sbass4', 'ベース（うなる）', 38], ['sbass5', 'ベース（ドーンと低い）', 38], ['sbass6', 'ベース（ぶりぶり）', 39]] },
    { id: 'synth3', name: 'シンセ（授業でおなじみ）', icon: '🎹', list: [['synth8', 'シンセ（ポロン）', 80], ['synth9', 'シンセ（キラッ）', 81], ['synth10', 'シンセ（ゆっくり出る）', 89], ['synth4', 'シンセ（明るい）', 81], ['synth5', 'シンセ（ゆらゆら）', 88], ['synth6', 'シンセ（ゆっくり消える）', 89], ['synth7', 'シンセ（ふわっと消える）', 88], ['lead7', 'リード（あたたかい）', 79], ['lead8', 'リード（かがやく）', 81], ['lead9', 'リード（オクターブ）', 81], ['lead10', 'リード（のこぎり）', 81], ['lead11', 'リード（ほそい）', 80], ['sbass7', 'ベース（まるく太い）', 38], ['sbass12', 'ベース（のこぎり）', 38], ['sbass8', 'ベース（こもった）', 38], ['sbass9', 'ベース（ひびく）', 39], ['sbass10', 'ベース（オクターブ）', 39], ['sbass11', 'ベース（かたい）', 38]] },
    { id: 'other', name: 'その他', icon: '✨', list: [['steeldrum', 'スチールドラム', 114], ['kalimba', 'カリンバ', 108], ['musicbox', 'オルゴール', 10], ['choir', 'コーラス（あー）', 52], ['bagpipe', 'バグパイプ', 109]] },
  ];

  /* ============================================================
     本物の楽器の録音（FluidR3 GM サウンドフォント／CC BY 3.0）
     samples/<楽器>.js を必要になったときだけ読み込みます。
     3半音ごとの録音を使い、そのあいだの音は高さを少しずらして鳴らします。
     ============================================================ */
  // 楽器ごとの音量の補正（検証スクリプトで測った値から計算。どの楽器でも同じくらいの大きさに聞こえるように）
  const GAIN_SYN = {"synth4": 1.46, "synth5": 0.47, "synth6": 1.27, "synth7": 1.5, "synth8": 1.4, "synth9": 1.3, "synth10": 1.1, "lead7": 0.59, "lead8": 1.14, "lead9": 1.6, "lead10": 1.13, "lead11": 1.27, "sbass7": 0.37, "sbass8": 0.34, "sbass9": 1.15, "sbass10": 0.76, "sbass11": 1.23, "sbass12": 1.1, "pad1": 1.41, "pad2": 0.56, "synstr": 1.41, "synbrass": 1.12, "supersaw": 1.26, "synpluck": 2.82, "lead4": 0.35, "lead6": 0.45, "whistle": 0.28, "windsyn": 0.50, "organ2": 0.40, "organ3": 0.35, "epiano3": 0.50, "toypiano": 1.26, "bell2": 0.63, "bell3": 0.63, "chip3": 0.79, "chip4": 1.26, "chip5": 5.01, "sbass4": 0.89, "sbass5": 0.35, "shinobue": 0.48, "acbass": 0.73, "accordion": 1.45, "bagpipe": 1.75, "bassoon": 1.3, "brassens": 1.39, "celesta": 0.61, "cello": 1.63, "chip": 0.74, "chip2": 0.6, "choir": 1.98, "clarinet": 0.66, "clavinet": 1.25, "contrabass": 0.73, "ebass": 0.86, "eguitar": 0.44, "epiano": 0.46, "epiano2": 0.67, "flute": 0.38, "glocken": 0.53, "guitar": 0.78, "harp": 0.66, "harpsichord": 0.93, "horn": 0.75, "kalimba": 0.61, "kenhamo": 0.88, "koto": 0.75, "lead1": 1.27, "lead2": 0.73, "lead3": 1.7, "musicbox": 0.61, "oboe": 3.63, "ocarina": 0.36, "organ": 0.44, "piano": 0.63, "piccolo": 0.38, "pipeorgan": 0.49, "pizz": 1.45, "recorder": 0.36, "rockguitar": 0.34, "sanshin": 0.93, "sax": 0.88, "sbass1": 1.14, "sbass2": 0.83, "sbass3": 0.33, "shakuhachi": 0.48, "steeldrum": 0.64, "steelguitar": 0.78, "strings": 1.63, "synth1": 1.71, "synth2": 0.84, "synth3": 0.79, "synthbell": 0.62, "taikodrum": 0.37, "timpani": 0.38, "trombone": 1.1, "trumpet": 1.13, "tuba": 0.53, "tubularbell": 0.51, "ukulele": 1.1, "vibraphone": 0.53, "violin": 1.63, "viola": 1.63};
  const GAIN_REAL = {"shinobue": 1.47, "acbass": 2.69, "accordion": 3.59, "bagpipe": 3.2, "bassoon": 2.23, "brassens": 3.74, "celesta": 2.48, "cello": 7.37, "choir": 5.62, "clarinet": 2.34, "clavinet": 2.68, "contrabass": 7.94, "ebass": 2.33, "eguitar": 4.17, "epiano": 2.08, "epiano2": 3.39, "flute": 3.05, "glocken": 3.13, "guitar": 3.11, "harp": 2.16, "harpsichord": 2.57, "horn": 2.44, "kalimba": 5.07, "kenhamo": 3.63, "koto": 4.27, "marimba": 2.63, "musicbox": 3.51, "oboe": 3.37, "ocarina": 2.13, "organ": 3.31, "piano": 4.22, "piccolo": 3.04, "pipeorgan": 3.2, "pizz": 2.53, "recorder": 2.24, "rockguitar": 1.92, "sanshin": 6.46, "sax": 2.32, "shakuhachi": 1.47, "shamisen": 6.46, "steeldrum": 3.22, "steelguitar": 2.65, "strings": 3.0, "taikodrum": 2.65, "timpani": 7.94, "trombone": 1.67, "trumpet": 3.57, "tuba": 1.4, "tubularbell": 2.6, "vibraphone": 3.96, "violin": 3.72, "viola": 3.72, "xylophone": 7.94};
  const SAMPLE_IDS = ['piano', 'epiano', 'epiano2', 'clavinet', 'harpsichord', 'organ', 'pipeorgan', 'accordion', 'kenhamo', 'celesta', 'glocken', 'musicbox', 'vibraphone', 'marimba', 'xylophone', 'tubularbell', 'strings', 'violin', 'cello', 'contrabass', 'pizz', 'harp', 'timpani', 'choir', 'trumpet', 'trombone', 'horn', 'tuba', 'brassens', 'sax', 'oboe', 'clarinet', 'bassoon', 'flute', 'piccolo', 'recorder', 'ocarina', 'acbass', 'guitar', 'steelguitar', 'eguitar', 'rockguitar', 'ebass', 'koto', 'shamisen', 'shakuhachi', 'steeldrum', 'kalimba', 'bagpipe', 'taikodrum'];
  const SAMPLE_FILE = { sanshin: 'shamisen', viola: 'violin', shinobue: 'shakuhachi' }; // 篠笛は尺八の録音を使う
  // 書いた高さより、何半音ずらして鳴らすか（三味線は楽譜より1オクターブ下、篠笛は1オクターブ上で鳴る）
  const SOUND_OCT = { shamisen: -12, shinobue: 12 };
  // 録音のファイルの名前（音の高さ）と、じっさいに聞こえる高さがずれている楽器（オルガンの録音は2オクターブ低く鳴る）
  const SAMPLE_SHIFT = { organ: 24 };
  // 録音しかない楽器を電子音で代わりに鳴らすときの楽器
  const SYNTH_FALLBACK = { celesta: 'musicbox', vibraphone: 'glocken', marimba: 'xylophone', violin: 'strings', viola: 'strings', cello: 'strings', contrabass: 'acbass', piccolo: 'flute', ocarina: 'recorder', steelguitar: 'guitar', kalimba: 'musicbox', taikodrum: 'timpani' };
  // のばす楽器（録音が終わってもくりかえして鳴らす）
  const SUSTAIN = new Set(['shinobue', 'organ', 'pipeorgan', 'accordion', 'kenhamo', 'strings', 'violin', 'viola', 'cello', 'contrabass', 'choir', 'trumpet', 'trombone', 'horn', 'tuba', 'brassens', 'sax', 'oboe', 'clarinet', 'bassoon', 'flute', 'piccolo', 'recorder', 'ocarina', 'shakuhachi', 'bagpipe']);
  const DRUM_SAMPLES = ['kick', 'snare', 'hihat', 'ohat', 'tomL', 'tomH', 'ride', 'crash', 'odaiko', 'kodaiko', 'awase', 'tamb', 'triangle', 'triMute', 'woodL', 'woodH', 'bongoL', 'bongoH', 'congaL', 'congaH', 'congaM', 'cowbell', 'maracas', 'clave', 'guiro', 'agogoL', 'agogoH', 'clap', 'fuchi', 'hyoshigi', 'kane', 'gong', 'roll', 'whistle', 'susCym', 'cymRoll', 'castanet', 'suzu', 'shaker', 'belltree', 'whip', 'vibraslap', 'tb1', 'tb2', 'tb3', 'tb4', 'tb5', 'chodaiko', 'okedo', 'shime'];
  // 弱く打った音の録音もある打楽器（<id>_p。強さが SOFT_V より小さいときに使う）
  const DRUM_SOFT_REC = new Set(['chodaiko', 'okedo', 'shime']);
  // 1打ごとに、強さ・高さを少しずつ変える打楽器（同じ音が続いても機械っぽくならないように）
  // 録音を高さを変えて使う打楽器：id → [録音, 速さ（高さ）]。タム4つは、ハイタム・ロータムを 上下に約2半音ずつ
  // タムタム：ドラの録音を 低く（0.72倍）＝ くらく、長く鳴らす
  const DRUM_DERIVE = { tamtam: ['gong', 0.72], tom1: ['tomH', 1.122], tom2: ['tomH', 0.891], tom3: ['tomL', 1.122], tom4: ['tomL', 0.891] };
  const DRUM_VARY = { chodaiko: [0.015, 0.1], okedo: [0.015, 0.1], shime: [0.02, 0.12] };

  /* 読み込みのしくみ
     - http(s) で開いたとき: samples/mp3/<楽器>/<音>.mp3 を fetch で1音ずつ読む（曲で使う音だけ）
     - file:// で開いたときや mp3/ が無いとき: 今までどおり samples/<楽器>.js を読む
     - 鳴らしたい音がまだ無いときは、いちばん近い録音の高さをずらして鳴らし、その間に正しい録音を読む */
  const raw = {};      // 楽器 → {音: base64}（.js から読んだとき）。弱い音の録音は「楽器~p」に分けて入れる
  const loopsOf = {};  // 楽器 → {"60": [ループの始まり, 終わり, 全体の長さ]}（サンプル数）。弱い音は "60p"
  const onsetOf = {};  // 楽器 → {"60": 出だしの速さ（半分の大きさになるまでのミリ秒）}。のばす楽器だけ
  const ONSET_AIM = 0.03, ONSET_MAX = 0.14; // 拍の 30ms あとに半分の大きさになるよう、早めに鳴らす（多くても 140ms）
  const SR_LOOP = 44100;
  // 弱く弾いた録音（ピアノ・弦・木管など）。強さ vel がこれより小さい音はこちらを使う（mp と mf のあいだ）
  const SOFT_V = 0.66;
  const SOFT = '~p';
  const baseOf = (k) => (k.endsWith(SOFT) ? k.slice(0, -SOFT.length) : k);
  const sets = {};     // 楽器 → { notes: [...], buf: {midi: AudioBuffer} }（1音でも読めたらできる）
  const st = {};       // 楽器 → 読み込みの状態
  const waiting = {};
  let drumRaw = null;
  let drumBufs = null;  // 打楽器ID → AudioBuffer
  let drumSt = null;
  let drumRoll = { cymRoll: 3, roll: 2 }; // ロール（のばす音）の録音：くり返す長さ（秒）。index.json の droll が正しい数
  let base = 'samples/';
  let indexP = null;
  const MAX_FETCH = 6;  // 同時に読む数（画面が重くならないように）
  const b64 = (s) => { const bin = atob(s); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a.buffer; };
  const decode = (ctx, data) => new Promise((res, rej) => { const p = ctx.decodeAudioData(data, res, rej); if (p && p.catch) p.catch(rej); });
  function loadScript(name) {
    if (waiting[name]) return waiting[name];
    waiting[name] = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = base + name + '.js';
      s.onload = res;
      s.onerror = () => { delete waiting[name]; rej(new Error('録音を読み込めませんでした: ' + name)); };
      document.head.appendChild(s);
    });
    return waiting[name];
  }
  // samples/mp3/index.json（http(s) のときだけ。読めなければ null → .js を使う）
  function getIndex() {
    if (!indexP) {
      const http = typeof location !== 'undefined' && /^https?:$/.test(location.protocol);
      indexP = !http || typeof fetch !== 'function' ? Promise.resolve(null)
        : fetch(base + 'mp3/index.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    }
    return indexP;
  }
  // 同時に読む数を MAX_FETCH までにする順番待ち（急ぐものは前に入れる）
  const queue = [];
  let running = 0;
  function enqueue(fn, urgent) {
    return new Promise((res, rej) => {
      const job = { fn, res, rej };
      if (urgent) queue.unshift(job); else queue.push(job);
      pump();
    });
  }
  function pump() {
    while (running < MAX_FETCH && queue.length) {
      const j = queue.shift();
      running++;
      Promise.resolve().then(j.fn).then(j.res, j.rej).finally(() => { running--; pump(); });
    }
  }
  async function fetchBuf(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(r.status + ' ' + url);
    return r.arrayBuffer();
  }
  const silent = (b) => {
    const d = b.getChannelData(0);
    let peak = 0;
    for (let i = 0; i < d.length; i += 16) peak = Math.max(peak, Math.abs(d[i]));
    return peak <= 0.003;
  };
  const nearest = (list, m) => { let best = list[0]; for (const n of list) if (Math.abs(n - m) < Math.abs(best - m)) best = n; return best; };

  // 楽器の状態を用意する（どの音があるか・どこから読むか）
  function prepare(f) {
    if (!st[f]) {
      st[f] = { avail: null, src: null, ctx: null, notes: {}, init: null };
      st[f].init = (async () => {
        const idx = await getIndex();
        const b = baseOf(f), soft = b !== f;
        const list = idx && (soft ? idx.soft : idx.insts) && (soft ? idx.soft : idx.insts)[b];
        if (idx && idx.loops && idx.loops[b]) loopsOf[b] = idx.loops[b];
        if (idx && idx.onset && idx.onset[b]) onsetOf[b] = idx.onset[b];
        if (list && list.length) {
          st[f].avail = list.slice();
          st[f].src = (m) => fetchBuf(base + 'mp3/' + b + '/' + m + (soft ? 'p' : '') + '.mp3?v=' + idx.v);
        } else if (soft && idx && idx.insts && idx.insts[b]) st[f].avail = []; // mp3/ はあるが弱い録音は無い楽器
        else await useScript(f);
      })();
      st[f].init.catch(() => { delete st[f]; });
    }
    return st[f].init;
  }
  async function useScript(f) {
    await loadScript(baseOf(f));
    const s = st[f];
    s.avail = Object.keys(raw[f] || {}).map(Number).sort((a, b) => a - b);
    s.src = async (m) => b64(raw[f][m]);
  }
  // 1音を読む（読み終わった音・読んでいる音は二度読まない）
  function loadNote(f, m, urgent) {
    const s = st[f];
    if (!s.notes[m]) {
      s.notes[m] = enqueue(async () => {
        let data;
        try { data = await s.src(m); } catch (e) {
          // mp3/ が読めないとき（古い公開物など）は .js に切りかえる
          if (!raw[f]) { await useScript(f); data = await s.src(m); } else throw e;
        }
        const b = await decode(s.ctx, data);
        if (silent(b)) { s.avail = s.avail.filter((n) => n !== m); return null; } // 音域の外で無音になっている録音は使わない
        const set = sets[f] || (sets[f] = { notes: [], buf: {} });
        set.buf[m] = b;
        set.notes = Object.keys(set.buf).map(Number).sort((a, b2) => a - b2);
        if (raw[f] && s.avail.every((n) => set.buf[n])) delete raw[f];
        return b;
      }, urgent);
      s.notes[m].catch(() => { delete s.notes[m]; });
    }
    return s.notes[m];
  }
  // pitches（なければ全部）を鳴らすのに必要な録音を読む
  async function loadFor(f, pitches, urgent) {
    for (let tries = 0; tries < 4; tries++) {
      const s = st[f];
      if (!s.avail.length) return;
      const want = [...new Set(pitches ? pitches.map((p) => nearest(s.avail, p)) : s.avail)];
      want.sort((a, b) => Math.abs(a - 66) - Math.abs(b - 66)); // 真ん中の音から先に
      const res = await Promise.allSettled(want.map((m) => loadNote(f, m, urgent)));
      if (res.every((r) => r.status === 'fulfilled' && r.value)) return;
      if (res.every((r) => r.status === 'rejected') && !sets[f]) throw res[0].reason;
      if (!res.some((r) => r.status === 'fulfilled' && !r.value)) return; // 失敗した音はあとで鳴らすときにもう一度
    }
  }

  const Samples = {
    // map: {"60": base64, "60p": 弱い音の base64}, loops: {"60": [始まり, 終わり, 長さ]}
    add(id, map, loops, onsets) {
      if (onsets) onsetOf[id] = onsets;
      const strong = {}, soft = {};
      for (const k in map) { if (k.endsWith('p')) soft[k.slice(0, -1)] = map[k]; else strong[k] = map[k]; }
      raw[id] = strong;
      if (Object.keys(soft).length) raw[id + SOFT] = soft;
      if (loops) loopsOf[id] = loops;
    },
    addDrums(map) { drumRaw = map; },
    has: (id) => SAMPLE_IDS.includes(SAMPLE_FILE[id] || id),
    // 1音でも読めたら true（足りない音は近い録音の高さをずらして鳴らします）
    ready: (id) => !!sets[SAMPLE_FILE[id] || id],
    drumsReady: () => !!drumBufs,
    hasDrum: (id) => DRUM_SAMPLES.includes(id),
    // notes: 曲で使う音の高さ（MIDI番号）の配列。省略するとその楽器の録音を全部読みます
    async load(id, ctx, notes) {
      const f = SAMPLE_FILE[id] || id;
      if (!SAMPLE_IDS.includes(f)) return null;
      await prepare(f);
      if (!st[f].ctx) st[f].ctx = ctx;
      const pitches = Array.isArray(notes) && notes.length ? [...new Set(notes.map((m) => Math.round(m) + (SOUND_OCT[id] || 0) + (SAMPLE_SHIFT[f] || 0)))] : null;
      await loadFor(f, pitches, false);
      if (!sets[f]) throw new Error('録音を読み込めませんでした: ' + f);
      // 弱い音の録音もあれば読む（無くても強い録音で鳴らせるので、失敗しても止めない）
      try { await prepare(f + SOFT); if (!st[f + SOFT].ctx) st[f + SOFT].ctx = ctx; await loadFor(f + SOFT, pitches, false); } catch (e) { /* 強い録音だけで鳴らす */ }
      return sets[f];
    },
    // ids: 使う打楽器の配列。省略すると全部
    async loadDrums(ctx, ids) {
      if (!drumSt) {
        drumSt = { ctx, notes: {}, init: null };
        drumSt.init = (async () => {
          const idx = await getIndex();
          if (idx && idx.drums && idx.drums.length) {
            drumSt.avail = idx.drums.slice();
            if (idx.droll) drumRoll = idx.droll;
            drumSt.src = (k) => fetchBuf(base + 'mp3/drums/' + k + '.mp3?v=' + idx.v);
          } else await drumScript();
        })();
        drumSt.init.catch(() => { drumSt = null; });
      }
      const s = drumSt;
      await s.init;
      const want = (Array.isArray(ids) ? ids.flatMap((k) => (DRUM_SOFT_REC.has(k) ? [k, k + '_p'] : [k])) : s.avail).filter((k) => s.avail.includes(k));
      const res = await Promise.allSettled(want.map((k) => loadDrum(k, false)));
      if (res.length && res.every((r) => r.status === 'rejected') && !drumBufs) throw res[0].reason;
      if (!drumBufs) drumBufs = {};
      return drumBufs;
    },
    setBase(b) { base = b; indexP = null; },
    setVoiceLimit(n) { voiceLimit = Math.max(16, n | 0); },
  };
  async function drumScript() {
    await loadScript('drums');
    drumSt.avail = Object.keys(drumRaw);
    drumSt.src = async (k) => b64(drumRaw[k]);
  }
  function loadDrum(k, urgent) {
    const s = drumSt;
    if (!s.notes[k]) {
      s.notes[k] = enqueue(async () => {
        let data;
        try { data = await s.src(k); } catch (e) {
          if (!drumRaw) { await drumScript(); data = await s.src(k); } else throw e;
        }
        const b = await decode(s.ctx, data);
        (drumBufs || (drumBufs = {}))[k] = b;
        return b;
      }, urgent);
      s.notes[k].catch(() => { delete s.notes[k]; });
    }
    return s.notes[k];
  }

  // 同時に鳴らす録音の数の上限（こえたら、終わりかけの余韻から静かに消す。スマホでも音がとぎれないように）
  let voiceLimit = 64;
  function addVoice(ctx, v) {
    const L = ctx._voices || (ctx._voices = []);
    let w = 0;
    for (const x of L) if (x.stopAt > v.t) L[w++] = x;
    L.length = w;
    // v.t の時に鳴っている音だけを数える（トリルなどは先の時間の音もまとめて予約するので）
    let n = 0;
    for (const x of L) if (x.t <= v.t) n++;
    while (n >= voiceLimit) {
      // いま、いちばん小さく聞こえている音から消す（余韻がどれだけ消えたか・たたく楽器は鳴らしてからの時間で見積もる）。
      // 前は「いちばん早く終わった音」を消していたので、よくひびく楽器（鉄琴・ピアノなど）のまだ大きい余韻が、ぷつっと切れることがあった
      let bi = -1, bl = Infinity;
      for (let i = 0; i < L.length; i++) {
        const x = L[i];
        if (x.t > v.t) continue;
        let lv = x.pk || 0.5;
        if (x.end <= v.t) lv *= Math.exp(-(v.t - x.end) / (x.tau || 0.1)); else lv += 10; // まだのばしている音は、さいご
        if (x.dec) lv *= Math.exp(-(v.t - x.t) / x.dec);
        if (lv < bl) { bl = lv; bi = i; }
      }
      if (bi < 0) break;
      Samples.stealLv = (Samples.stealLv || 0) + bl; if (bl > 0.02) Samples.stealLoud = (Samples.stealLoud || 0) + 1;
      const x = L.splice(bi, 1)[0];
      n--;
      Samples.steals = (Samples.steals || 0) + 1; if (x.end > v.t) Samples.cuts = (Samples.cuts || 0) + 1; // 上限をこえて消した数・そのうち、まだのばしている音を切った数（テストではかる用）
      try { x.g.gain.cancelScheduledValues(v.t); x.g.gain.setTargetAtTime(0, v.t, 0.02); x.s.stop(v.t + 0.12); } catch (e) { /* もう止まっている */ }
    }
    L.push(v);
    if (n + 1 > (Samples.peak || 0)) Samples.peak = n + 1;
  }
  // 本物らしさ（部品はふやさない）：楽器ごとの音の消え方（rel 秒）・ビブラートの深さ（半音）・音が終わってものこる響き
  const FEEL = {
    strings: [0.22, 0.14], violin: [0.2, 0.2], viola: [0.2, 0.18], cello: [0.24, 0.17], contrabass: [0.26, 0.1], choir: [0.24, 0.14],
    flute: [0.12, 0.12], piccolo: [0.1, 0.1], oboe: [0.1, 0.1], clarinet: [0.1, 0], bassoon: [0.12, 0.05], sax: [0.12, 0.14], recorder: [0.07, 0], ocarina: [0.08, 0.06], shakuhachi: [0.14, 0.12], shinobue: [0.1, 0.12],
    trumpet: [0.12, 0.04], horn: [0.18, 0], trombone: [0.14, 0.03], tuba: [0.16, 0], brassens: [0.14, 0.02],
    organ: [0.07, 0], pipeorgan: [0.2, 0], accordion: [0.07, 0.03], kenhamo: [0.06, 0], bagpipe: [0.05, 0],
  };
  // たたく・はじく楽器で、音が終わってもしばらく鳴りのこるもの（ハープ・ティンパニ・鉄琴など）
  const RING = { harp: 0.9, timpani: 1.0, glocken: 0.9, vibraphone: 0.9, tubularbell: 1.1, celesta: 0.7, kalimba: 0.7, steeldrum: 0.6, musicbox: 0.7, marimba: 0.6, xylophone: 0.5, koto: 0.6, guitar: 0.6, steelguitar: 0.6 };
  // ビブラートのカーブ（音の高さのゆれ）。少しおくれて、だんだん深くなる
  function vibCurve(rate, depth, len) {
    const n = Math.min(400, Math.max(8, Math.ceil(len * 40)));
    const c = new Float32Array(n);
    const hz = 5.4;
    for (let i = 0; i < n; i++) {
      const tt = (i / (n - 1)) * len;
      const amt = depth * Math.min(1, tt / 0.45);
      c[i] = rate * Math.pow(2, (amt * Math.sin(2 * Math.PI * hz * tt)) / 12);
    }
    return c;
  }
  // 音のキャラクター（トラックごと）：soft＝立ち上がりをやわらかく（0〜1）、ring＝よいん（−1 短い〜1 長い）。部品は増やさない
  let TONE = null;
  function setTone(o) { TONE = o || null; }
  const toneRing = () => (TONE && TONE.ring ? Math.pow(2, Math.max(-1, Math.min(1, TONE.ring)) * 1.6) : 1);
  const toneSoft = () => (TONE && TONE.soft > 0 ? Math.min(1, TONE.soft) * 0.3 : 0);
  // 録音の出だし（0.1秒）の大きさ。1回はかったら覚えておく
  const bufLv = new WeakMap();
  function bufLevel(buf) {
    let v = bufLv.get(buf);
    if (v == null) { const d = buf.getChannelData(0), n = Math.min(d.length, Math.round(buf.sampleRate * 0.1)); let q = 0; for (let i = 0; i < n; i++) q += d[i] * d[i]; v = Math.sqrt(q / Math.max(1, n)) || 1e-6; bufLv.set(buf, v); }
    return v;
  }
  // 強弱の幅を広げる（吹奏楽・オーケストラの曲。DYN.wide のときだけ。ふだんは今までどおり）
  //   大きさ：強さ v を k 乗して、pp と ff で 20dB 以上の差に。とても弱い音も floor より小さくしない（聞こえるように）
  //   音色：管楽器は、弱いほど高い音をへらす（強いほど明るく鋭い）。録音の強い・弱いのえらび方は今までどおり（vel で）
  const DYN = { wide: false, k: 3.3, floor: 0.035 };
  // ff（0.95）より強い音（アクセント・同じ音をまとめた所）は、今までと同じ割合で大きく（大きくなりすぎないように）
  const loudOf = (v) => (!DYN.wide ? v : v >= 0.95 ? Math.min(1.3, v) : Math.max(DYN.floor, 0.95 * Math.pow(Math.max(0, v) / 0.95, DYN.k)));
  const WIND = new Set(['flute', 'piccolo', 'oboe', 'clarinet', 'bassoon', 'sax', 'sopsax', 'tenorsax', 'barisax', 'altoclarinet', 'bassclarinet', 'contrabassclarinet', 'ebclarinet', 'englishhorn', 'contrabassoon', 'trumpet', 'trombone', 'basstrombone', 'horn', 'tuba', 'euphonium', 'cornet', 'flugelhorn', 'brassens', 'recorder']);
  const brightHz = (midi, v) => Math.min(16000, 440 * Math.pow(2, (midi - 69) / 12) * (3 + 22 * v * v));
  // 出力先（トラック）ごとの覚え書き：同じ高さの前の音・さいごに使った録音の強さ
  const outMem = new WeakMap();
  function playSample(ctx, out, inst, midi, t, dur, vel, leg, tech, glide) {
    const f0 = SAMPLE_FILE[inst] || inst;
    let mem = outMem.get(out);
    if (!mem) outMem.set(out, (mem = { last: new Map(), soft: null }));
    // 弱い音は、弱く弾いた録音で（音色がやわらかくなる）。大きさは vel で決める。
    // 境目のあたりの強さがつづくときは、前と同じ録音を使う（音ごとに音色がパタパタ入れかわらないように）
    let useSoft = vel < SOFT_V;
    if (mem.soft != null && Math.abs(vel - SOFT_V) < 0.06) useSoft = mem.soft;
    mem.soft = useSoft;
    const f = useSoft && sets[f0 + SOFT] && sets[f0 + SOFT].notes.length ? f0 + SOFT : f0;
    const set = sets[f];
    midi += SAMPLE_SHIFT[f0] || 0;
    const best = nearest(set.notes, midi);
    // もっと近い録音があるのにまだ読んでいなければ、今は近い録音で鳴らし、後ろで読んでおく
    const info = st[f];
    if (info && info.avail && info.avail.length) {
      const right = nearest(info.avail, midi);
      if (right !== best && !info.notes[right]) loadNote(f, right, true).catch(() => {});
    }
    // 同じ音の連打（たたく・はじく楽器）：1つおきに、となりの録音（3半音となり）を高さを合わせて使う。
    // まったく同じ録音がくり返されると機械のように聞こえるので、人が打つときのように、1打ごとに少し音色を変える
    const pv0 = !SUSTAIN.has(inst) && Samples.choke !== false ? mem.last.get(midi) : null;
    let use = best, alt = false;
    if (pv0 && !pv0.alt && t - pv0.t < 0.7 && t > pv0.t) {
      let b2 = null;
      for (const k of set.notes) if (k !== best && set.buf[k] && Math.abs(k - midi) <= 4 && (b2 == null || Math.abs(k - midi) < Math.abs(b2 - midi))) b2 = k;
      if (b2 != null) { use = b2; alt = true; }
    }
    // となりの録音は大きさが少しちがうので、もとの録音の大きさに合わせる（1打ごとに強弱がつかないように）
    const altGain = alt ? Math.max(0.6, Math.min(1.6, bufLevel(set.buf[best]) / bufLevel(set.buf[use]))) : 1;
    const buf = set.buf[use];
    const rate = Math.pow(2, (midi - use) / 12);
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = rate;
    const len = buf.duration / rate;
    const sustain = SUSTAIN.has(inst);
    const lp = loopsOf[f0] && loopsOf[f0][use + (f !== f0 ? 'p' : '')];
    if (sustain && dur > len * 0.85 && buf.duration > 0.6) {
      s.loop = true;
      if (lp) {
        // つなぎ目をなめらかにしてある位置でくりかえす（mp3 の前に入る無音のぶんだけずらす）
        // 頭の無音は長くても 1105 サンプル（約 25ms）。うしろに付く無音まで数えないように、そこで止める
        // （録音はループの終わりのうしろに続きを 60ms 足してあるので、少しずれてもつなぎ目はなめらか）
        const off = buf.duration - lp[2] / SR_LOOP;
        const o = off > 0 && off < 0.1 ? Math.min(off, 1105 / SR_LOOP) : 0;
        s.loopStart = lp[0] / SR_LOOP + o;
        s.loopEnd = lp[1] / SR_LOOP + o;
      } else {
        s.loopStart = buf.duration * 0.45;
        s.loopEnd = buf.duration * 0.85;
      }
    }
    // 出だしがゆっくりな音（弦・合唱など）は、そのぶん早めに鳴らしはじめて、拍のところで音が立つようにする。
    // 音ごとに出だしの速さがちがう（30〜190ms）ので、そろえるとリズムがもたつかない。
    // いますぐ鳴らす音（鍵盤をひいたとき）は早められないので、そのまま
    const on = onsetOf[f0] && onsetOf[f0][use + (f !== f0 ? 'p' : '')];
    if (on && Samples.early !== false) {
      const pre = Math.min(ONSET_MAX, on / 1000 / rate - ONSET_AIM, t - ctx.currentTime - 0.005);
      if (pre > 0.004) { t -= pre; dur += pre; }
    }
    const g = ctx.createGain();
    const peak = loudOf(vel) * 0.9 * (GAIN_REAL[inst] || 1) * altGain;
    const fl = FEEL[inst];
    // 同じ高さの音の打ち直し（ピアノ・鉄琴・木琴・ハープなどの連打）：前の音の余韻は、新しい音が出る所でおさめる。
    // 本物は同じ弦・同じ板を打ち直すので、前の音と新しい音が2つ重なって鳴ることはない（重ねると、音がにごって、だんだん大きくなる）
    if (!sustain && Samples.choke !== false) {
      const pv = mem.last.get(midi);
      if (pv && pv.t < t && pv.stopAt > t) {
        try { pv.g.gain.cancelScheduledValues(t); pv.g.gain.setTargetAtTime(0, t, 0.04); pv.s.stop(t + 0.22); } catch (e) { /* もう止まっている */ }
        pv.stopAt = Math.min(pv.stopAt, t + 0.22); pv.end = Math.min(pv.end, t); pv.tau = 0.04;
      }
    }
    // スラーの中の音（のばす楽器）は、出だしをやわらかく
    const soft = toneSoft(), rk = toneRing();
    if (soft) { g.gain.setValueAtTime(peak * 0.02, t); g.gain.linearRampToValueAtTime(peak, t + soft); }
    else if (leg && sustain) { g.gain.setValueAtTime(peak * 0.35, t); g.gain.linearRampToValueAtTime(peak, t + 0.045); } else g.gain.setValueAtTime(peak, t);
    const end = t + Math.max(dur, 0.04);
    // 消え方：rel 秒くらいで聞こえなくなる（音が鳴っている時間は前とほぼ同じなので、重くならない）
    const ring0 = fl ? fl[0] : RING[inst];
    const ring = ring0 ? ring0 * rk : 0;
    const tau = ring ? ring / 2.5 : (sustain ? 0.06 : 0.25) * rk;
    g.gain.setTargetAtTime(0, end, tau);
    // 長くのばす音には、少しおくれてビブラート（弦・フルート・歌など）
    const vd = fl ? fl[1] : 0;
    // なめらかなグリッサンド：音の高さを、すべる時間のあいだに つぎの音まで変える（細かい高さ＝detune を動かす）
    if (glide) { const a = t + glide.a; s.detune.setValueAtTime(0, a); s.detune.linearRampToValueAtTime(glide.d * 100, a + glide.len); }
    if (vd && dur > 0.5 && Samples.vib !== false && !glide) { try { const len = Math.min(dur - 0.22, 12); s.playbackRate.setValueCurveAtTime(vibCurve(rate, vd, len), t + 0.22, len); } catch (e) { /* ゆらさない */ } }
    let lpf = null, head = g;
    // 近い楽器の録音を借りている楽器は、フィルターで音色を少し変える（ユーフォニアム＝チューバより明るく・やわらかく など）。
    // ミュート（金管・弦）も、フィルターで音色を変える
    const shp = TONE_SHAPE[inst];
    const mu = tech && tech.mute ? (STR.has(inst) ? 'str' : BRASS.has(inst) ? tech.mute : null) : null;
    const chain = (shp || []).concat(mu ? MUTE[mu] : []);
    if (chain.length) { lpf = []; for (let i = chain.length - 1; i >= 0; i--) { const [ty, fq, x] = chain[i], bq = ctx.createBiquadFilter(); bq.type = ty; bq.frequency.value = fq; if (ty === 'lowpass' || ty === 'highpass') bq.Q.value = x; else if (ty === 'peaking') { bq.gain.value = x; bq.Q.value = 1.2; } else bq.gain.value = x; bq.connect(head); head = bq; lpf.push(bq); } }
    // 強弱の幅を広げるとき：管楽器の弱い音は、高い音をへらす（強い音 ff はそのまま）
    if (DYN.wide && WIND.has(inst) && vel < 0.93) { const w = ctx.createBiquadFilter(); w.type = 'lowpass'; w.Q.value = 0.5; w.frequency.value = brightHz(midi, vel); w.connect(head); head = w; (lpf = lpf || []).push(w); }
    s.connect(head);
    if (shp && shp.soft && !soft && !(leg && sustain)) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(peak * 0.25, t); g.gain.linearRampToValueAtTime(peak, t + shp.soft); }
    // ミュートした音は小さく。ビブラフォンのモーター（Motor On）は、大きさを 1秒に5回 ゆらす
    const motor = tech && tech.motor && MOTOR.has(inst);
    let tg = null;
    if (mu || motor) { tg = ctx.createGain(); tg.gain.value = mu ? MUTE_GAIN[mu] : 1; g.connect(tg); tg.connect(out); (lpf = lpf || []).push(tg); } else g.connect(out);
    s.start(t);
    // 余韻は rel の4倍（-35dB）まで。それより先は聞こえないので止める
    const stopAt = ring ? (s.loop ? end + ring * 1.6 : Math.min(t + len, end + ring * 1.6)) : s.loop ? end + tau * 5 : Math.min(t + len, end + tau * 4);
    if (motor) { try { tg.gain.setValueCurveAtTime(motorCurve(t, Math.min(stopAt - t, 10)), t, Math.min(stopAt - t, 10)); } catch (e) { /* ゆらさない */ } }
    // 止める直前の 30 ミリ秒で、のこりの音をすっと消す（小さな音でも、いきなり切ると「ぷつっ」と聞こえる）
    if (stopAt - 0.03 > end) g.gain.setTargetAtTime(0, stopAt - 0.03, 0.006);
    s.stop(stopAt);
    // 鳴り終わったら音量の部品もはずす（つないだままだと、ずっと計算し続けて重くなる）
    s.onended = () => { try { g.disconnect(); if (lpf) for (const x of lpf) x.disconnect(); } catch (e) { /* もうはずれている */ } };
    const v = { s, g, t, end, stopAt, pk: peak, tau, dec: sustain ? 0 : 1.2, alt };
    if (!sustain) { mem.last.set(midi, v); if (mem.last.size > 96) mem.last.delete(mem.last.keys().next().value); }
    addVoice(ctx, v);
  }

  // 吹奏楽の楽器：近い楽器の録音を、音域にあわせて使う（新しい録音は足さないので、アプリは重くならない）
  // 音色を変えるフィルター：[種類, 高さ(Hz), 強さ(dB)・lowpass は Q]。soft は出だしをやわらかくする時間（秒）
  const TONE_SHAPE = {
    euphonium: Object.assign([['lowshelf', 240, -6], ['highshelf', 700, 6]], { soft: 0.06 }), // チューバより 低い音をへらし、明るく。出だしはやわらかく
    barisax: [['lowshelf', 260, 6], ['highshelf', 2400, -5]], // アルトサックスより 低い音を太く、高い音をおさえる
    bassclarinet: [['lowshelf', 220, 5], ['lowpass', 1900, 0.7]], // クラリネットより 低い音を足し、こもった音に
    englishhorn: [['lowshelf', 330, 4], ['peaking', 1400, -2], ['highshelf', 2400, -7]], // オーボエより 太く、やわらかく、少しくらい音に
    contrabassclarinet: Object.assign([['lowshelf', 160, 6], ['peaking', 650, -4], ['lowpass', 1100, 0.7]], { soft: 0.04 }), // ファゴットの低い音を、クラリネットのような まるく こもった音に
  };
  // ミュートの音色：[種類, 高さ(Hz), 強さ(dB)・lowpass/highpass は Q]
  const BRASS = new Set(['trumpet', 'cornet', 'flugelhorn', 'trombone', 'basstrombone', 'horn', 'tuba', 'euphonium', 'brassens']);
  const STR = new Set(['violin', 'viola', 'cello', 'contrabass', 'strings']);
  const MUTE = {
    mute: [['highpass', 550, 0.7], ['peaking', 2200, 4], ['lowpass', 7000, 0.7]], // ストレートミュート：低い音がへって細く、鼻にかかった音
    straight: [['highpass', 550, 0.7], ['peaking', 2200, 4], ['lowpass', 7000, 0.7]],
    cup: [['highpass', 160, 0.7], ['lowpass', 1300, 0.9]], // カップミュート：高い音がへって、やわらかく こもった音
    harmon: [['highpass', 700, 0.8], ['peaking', 2600, 9], ['lowpass', 6000, 0.7]], // ハーモンミュート：細く、ジーンとした音
    str: [['lowpass', 2400, 0.7], ['peaking', 900, -3]], // 弦の弱音器（con sord.）：明るさをおさえる
  };
  const MUTE_GAIN = { mute: 0.5, straight: 0.5, cup: 0.5, harmon: 0.45, str: 0.7 };
  const MOTOR = new Set(['vibraphone']);
  // モーター：1秒に 5回、大きさを ゆらす（ゆれ方は時間で決まるので、同時に鳴る音は いっしょにゆれる）
  function motorCurve(t0, len) {
    const n = Math.max(2, Math.round(len * 100)), c = new Float32Array(n);
    for (let i = 0; i < n; i++) c[i] = 1 - 0.55 * (0.5 - 0.5 * Math.cos(2 * Math.PI * 5 * (t0 + (i / (n - 1)) * len)));
    return c;
  }
  const KIN = { sopsax: 'sax', tenorsax: 'sax', barisax: 'sax', altoclarinet: 'clarinet', bassclarinet: 'clarinet', contrabassclarinet: 'bassoon', ebclarinet: 'clarinet', basstrombone: 'trombone', englishhorn: 'oboe', contrabassoon: 'bassoon', euphonium: 'tuba', cornet: 'trumpet', flugelhorn: 'trumpet' };
  for (const k in KIN) {
    const b = KIN[k];
    SAMPLE_FILE[k] = b; SYNTH_FALLBACK[k] = b; SUSTAIN.add(k);
    for (const tb of [GAIN_REAL, GAIN_SYN, FEEL, RING]) if (tb[b] != null) tb[k] = tb[b];
  }
  const INSTRUMENTS = {};
  const GM = {};
  const INST_CAT = {};
  for (const c of CATS) for (const [id, name, gm] of c.list) { INSTRUMENTS[id] = name; GM[id] = gm; INST_CAT[id] = c.id; }

  function playNote(ctx, out, inst, midi, t, dur, vel = 0.8, real = false, leg = false, tech = null, glide = null) {
    midi += SOUND_OCT[inst] || 0;
    if (real && sets[SAMPLE_FILE[inst] || inst]) return playSample(ctx, out, inst, midi, t, dur, vel, leg, tech, glide);
    vel = loudOf(vel) * (GAIN_SYN[inst] || 1); // 強弱の幅を広げるときは、電子音も同じように
    inst = SYNTH_FALLBACK[inst] || inst;
    if (KS[inst]) return playPluck(ctx, out, inst, midi, t, dur, vel);
    let c = OSC[inst] || OSC.piano;
    if (TONE && (TONE.soft > 0 || TONE.ring)) c = Object.assign({}, c, { a: c.a + toneSoft(), r: c.r * toneRing() });
    const f = mtof(midi);
    const g = ctx.createGain();
    const p = g.gain;
    const peak = vel * 0.5;
    const end = t + Math.max(dur, c.a + 0.01);
    const decay = c.perc ? c.d * (midi > 72 ? 0.7 : 1) : c.d;
    p.setValueAtTime(0.0001, t);
    p.linearRampToValueAtTime(peak, t + c.a);
    p.setTargetAtTime(peak * c.s + 0.00001, t + c.a, decay / 3);
    p.setTargetAtTime(0, end, c.r / 3);
    const stopAt = end + c.r * 1.6 + 0.05;

    let dest = g;
    let tail = g;
    if (c.trem) {
      const tg = ctx.createGain();
      const lfo = ctx.createOscillator();
      const d = ctx.createGain();
      lfo.frequency.value = c.trem[0];
      d.gain.value = c.trem[1];
      lfo.connect(d); d.connect(tg.gain);
      lfo.start(t); lfo.stop(stopAt);
      g.connect(tg);
      tail = tg;
    }
    if (c.formants) {
      const sum = ctx.createGain();
      for (const [ff, amt] of c.formants) {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = ff;
        bp.Q.value = 5;
        const fg = ctx.createGain();
        fg.gain.value = amt * 2.2;
        sum.connect(bp); bp.connect(fg); fg.connect(g);
      }
      dest = sum;
    } else if (c.lp) {
      const fl = ctx.createBiquadFilter();
      fl.type = 'lowpass';
      fl.Q.value = 0.7;
      const base = Math.min(c.lp + f * 1.5, 16000);
      if (c.lpEnv) {
        fl.frequency.setValueAtTime(base, t);
        fl.frequency.linearRampToValueAtTime(base + c.lpEnv, t + c.a + 0.02);
        fl.frequency.setTargetAtTime(base, t + c.a + 0.02, 0.12);
      } else fl.frequency.value = base;
      fl.connect(g);
      dest = fl;
    }
    tail.connect(out);

    let lfo = null;
    if (c.vib) {
      lfo = ctx.createOscillator();
      lfo.frequency.value = c.vib[0];
      const lg = ctx.createGain();
      lg.gain.setValueAtTime(0, t);
      lg.gain.linearRampToValueAtTime(f * c.vib[1], t + 0.3);
      lfo.connect(lg);
      lfo._g = lg;
      lfo.start(t);
      lfo.stop(stopAt);
    }
    for (const [type, mult, amt, det] of c.layers) {
      const o = ctx.createOscillator();
      if (type === 'pulse') o.setPeriodicWave(pulseWave(ctx)); else o.type = type;
      o.frequency.setValueAtTime(f * mult * (c.pitchDrop ? 1 + c.pitchDrop : 1), t);
      if (c.pitchDrop) o.frequency.setTargetAtTime(f * mult, t, 0.05);
      if (det) o.detune.value = det;
      if (glide) { o.detune.setValueAtTime(det || 0, t + glide.a); o.detune.linearRampToValueAtTime((det || 0) + glide.d * 100, t + glide.a + glide.len); }
      if (lfo) lfo._g.connect(o.frequency);
      const og = ctx.createGain();
      og.gain.value = amt;
      o.connect(og);
      og.connect(dest);
      o.start(t);
      o.stop(stopAt);
    }
    if (c.breath) {
      const n = noiseSrc(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = Math.min(f * 2, 12000);
      bp.Q.value = 2;
      const ng = ctx.createGain();
      ng.gain.value = c.breath;
      n.connect(bp); bp.connect(ng); ng.connect(dest);
      n.start(t, Math.random());
      n.stop(stopAt);
    }
    if (c.thump) {
      const n = noiseSrc(ctx);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 400;
      const ng = envGain(ctx, out, t, vel * c.thump, 0.15);
      n.connect(lp); lp.connect(ng);
      n.start(t, Math.random()); n.stop(t + 0.3);
    }
  }

  function playPluck(ctx, out, inst, midi, t, dur, vel) {
    const cfg = KS[inst];
    const { buf, rate } = ksBuffer(ctx, midi, inst);
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vel * 0.75, t);
    const end = t + Math.max(dur, 0.05);
    const longRing = inst === 'koto' || inst === 'harp' || inst === 'sanshin';
    g.gain.setTargetAtTime(0, end, longRing ? 0.25 : 0.08);
    let node = s;
    if (cfg.hp) { const h = ctx.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = cfg.hp; node.connect(h); node = h; }
    if (cfg.drive) {
      const pre = ctx.createGain();
      pre.gain.value = 1.2;
      const ws = ctx.createWaveShaper();
      ws.curve = driveCurve(cfg.drive);
      const post = ctx.createGain();
      post.gain.value = cfg.drive > 5 ? 0.35 : 0.6;
      node.connect(pre); pre.connect(ws); ws.connect(post); node = post;
    }
    if (cfg.lp) { const l = ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = cfg.lp; node.connect(l); node = l; }
    node.connect(g);
    g.connect(out);
    s.start(t);
    s.stop(Math.min(t + buf.duration / rate, end + 1.2));
  }

  /* ---------- 打楽器 ---------- */
  // ほそい四角い波（山のはばが 5分の1）。はじめて使うときに1回だけ作って、とっておく
  const pulseWaves = new WeakMap();
  function pulseWave(ctx) {
    let w = pulseWaves.get(ctx);
    if (!w) {
      const N = 40, re = new Float32Array(N), im = new Float32Array(N);
      for (let k = 1; k < N; k++) re[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * 0.2);
      w = ctx.createPeriodicWave(re, im);
      pulseWaves.set(ctx, w);
    }
    return w;
  }
  function envGain(ctx, out, t, peak, decay, attack = 0.001) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(out);
    return g;
  }
  function filt(ctx, type, freq, q = 1) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }
  function noiseHit(ctx, out, t, vel, decay, chain, attack) {
    const n = noiseSrc(ctx);
    const g = envGain(ctx, out, t, vel, decay, attack);
    let node = n;
    for (const f of chain) { node.connect(f); node = f; }
    node.connect(g);
    n.start(t, Math.random() * 1.5);
    n.stop(t + (attack || 0) + decay + 0.1);
  }
  function toneHit(ctx, out, t, vel, decay, type, f1, f2, sweep = 0.1) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f1, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + sweep);
    const g = envGain(ctx, out, t, vel, decay);
    o.connect(g);
    o.start(t);
    o.stop(t + decay + 0.1);
  }
  // 声・鳴き声（合成）：のこぎり波を、2つの「口の形」のフィルターに通す。録音は使わない（ファイルは増えない）
  // f0・F1・F2 は [[時間のわりあい 0〜1, Hz], …]。rough＝がらがら声（Hz）
  function voiceHit(ctx, out, t, vel, dur, f0, F1, F2, rough) {
    const ramp = (prm, pts) => { prm.setValueAtTime(pts[0][1], t); for (let i = 1; i < pts.length; i++) prm.linearRampToValueAtTime(pts[i][1], t + dur * pts[i][0]); };
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    ramp(o.frequency, f0);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(vel, 0.0002), t + Math.min(0.03, dur * 0.2));
    g.gain.setValueAtTime(Math.max(vel, 0.0002), t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(out);
    let dst = g;
    if (rough) { const am = ctx.createGain(); am.gain.value = 0.65; const l = ctx.createOscillator(); l.type = 'square'; l.frequency.value = rough; const lg = ctx.createGain(); lg.gain.value = 0.35; l.connect(lg); lg.connect(am.gain); am.connect(g); l.start(t); l.stop(t + dur + 0.05); dst = am; }
    for (const [pts, q, lv] of [[F1, 5, 1], [F2, 7, 0.6]]) { const f = filt(ctx, 'bandpass', pts[0][1], q); ramp(f.frequency, pts); const fg = ctx.createGain(); fg.gain.value = lv; o.connect(f); f.connect(fg); fg.connect(dst); }
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  function metal(ctx, out, t, vel, decay, freqs, hp = 3000) {
    const f = filt(ctx, 'highpass', hp);
    const g = envGain(ctx, out, t, vel, decay);
    f.connect(g);
    for (const fr of freqs) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = fr;
      o.connect(f);
      o.start(t);
      o.stop(t + decay + 0.1);
    }
  }
  // 細かい粒が重なる小物（レインスティック・リボンクラッシャー・鳴子）：音の形を、はじめて鳴らすときに1回だけ計算してとっておく。
  // そのあとは、とっておいた音を1つ鳴らすだけ（打つたびに部品を何十も作らない＝重くならない）
  const grainBufs = new Map();
  function grainBuf(ctx, id) {
    const key = id + ':' + ctx.sampleRate;
    let b = grainBufs.get(key);
    if (b) return b;
    const sr = ctx.sampleRate;
    let seed = id.length * 7919 + 17;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }; // いつも同じ音になるように、決まった乱数
    const len = id === 'rainstick' ? 2.4 : id === 'windchime' ? 3.0 : id === 'ribbon' ? 1.1 : 0.18;
    const x = new Float32Array(Math.ceil(len * sr));
    // 粒：ある高さで、すぐに消える音（f＝高さ、d＝消えるまでの秒、a＝大きさ）
    const grain = (t0, f, d, a) => {
      const i0 = Math.floor(t0 * sr), n = Math.min(x.length - i0, Math.ceil(d * 5 * sr));
      const w = (2 * Math.PI * f) / sr, k = Math.exp(-1 / (d * sr));
      let e = a;
      for (let i = 0; i < n; i++) { x[i0 + i] += Math.sin(w * i) * e; e *= k; }
    };
    if (id === 'rainstick') {
      // 筒の中を、小さな粒がつぎつぎに落ちる：はじめに多く、だんだん少なく（2秒あまり）
      for (let i = 0; i < 1400; i++) {
        const u = rnd();
        const t = 0.02 + 2.2 * (1 - Math.pow(1 - u, 1.6));
        grain(t, 2400 + rnd() * 5200, 0.0015 + rnd() * 0.003, (0.25 + rnd() * 0.75) * (1 - t / 2.5) * 0.11);
      }
    } else if (id === 'windchime') {
      // ウインドチャイム：たくさんの小さな金属の棒（高さはばらばら）が、少しずつずれて ふれ合う（キラキラ）。2〜3秒
      // 棒は 2つの高さ（f と 2.76f）で鳴る。ベルツリー（上から順に下がる）とちがい、順番もばらばら
      const rods = []; for (let i = 0; i < 22; i++) rods.push(2300 + Math.pow(rnd(), 0.8) * 5200);
      const ring = (t0, f, d, a) => { // 決まった高さで、ゆっくり消える音（sin を回転で計算して軽く）
        const i0 = Math.floor(t0 * sr), n = Math.min(x.length - i0, Math.ceil(d * 6 * sr));
        const w = (2 * Math.PI * f) / sr, cw = Math.cos(w), sw = Math.sin(w), k = Math.exp(-1 / (d * sr));
        let c = 1, s = 0, e = a;
        for (let i = 0; i < n; i++) { x[i0 + i] += s * e; const c2 = c * cw - s * sw; s = s * cw + c * sw; c = c2; e *= k; }
      };
      for (let i = 0; i < 46; i++) {
        const t = 0.004 + Math.pow(rnd(), 1.7) * 1.5, f = rods[Math.floor(rnd() * rods.length)], a = (0.35 + rnd() * 0.65) * Math.exp(-t * 0.9) * 0.05;
        ring(t, f, 0.35 + rnd() * 0.45, a);
        ring(t, f * 2.76, 0.12 + rnd() * 0.15, a * 0.35);
      }
    } else if (id === 'ribbon') {
      // リボンクラッシャー：金属の小さな輪がいっせいに鳴る（シャーン）。はじめに強く、少しのこる
      const P = [3150, 4720, 5930, 7810, 9370];
      for (let i = 0; i < 260; i++) {
        const t = Math.pow(rnd(), 2.4) * 0.5;
        const f = P[Math.floor(rnd() * P.length)] * (0.94 + rnd() * 0.12);
        grain(t, f, 0.03 + rnd() * 0.12, (0.3 + rnd() * 0.7) * Math.exp(-t * 4) * 0.09);
      }
    } else {
      // 鳴子：木の板が、カラカラッと3〜4回あたる
      [0, 0.028, 0.051, 0.07].forEach((t, i) => { const a = [1, 0.75, 0.55, 0.35][i] * 0.5; grain(t, 1150 + rnd() * 250, 0.012, a); grain(t, 2300 + rnd() * 500, 0.006, a * 0.5); grain(t, 620 + rnd() * 80, 0.02, a * 0.35); });
    }
    // さいごを、なめらかに消す
    const fo = Math.min(x.length, Math.floor(0.05 * sr));
    for (let i = 0; i < fo; i++) x[x.length - 1 - i] *= i / fo;
    b = ctx.createBuffer(1, x.length, sr);
    b.getChannelData(0).set(x);
    grainBufs.set(key, b);
    return b;
  }
  // ウインドチャイムのロール（とても細かく打つ所）：長い余韻が何十も重ならないように、
  // 0.2秒より短い間かくの音は打たない（前の音がまだキラキラ鳴っている）・同時に鳴らすのは4つまで（古い音を そっと消す）
  const chimeMem = new WeakMap();
  function grainHit(ctx, out, t, vel, id) {
    let q = null;
    if (id === 'windchime') {
      q = chimeMem.get(out); if (!q) chimeMem.set(out, (q = []));
      while (q.length && q[0].end <= t) q.shift();
      if (q.length && t - q[q.length - 1].t < 0.2 && t >= q[q.length - 1].t) return;
      while (q.length >= 4) { const o = q.shift(); try { o.g.gain.setTargetAtTime(0, t, 0.08); o.s.stop(t + 0.5); } catch (e) { /* もう止まっている */ } }
    }
    const s = ctx.createBufferSource();
    s.buffer = grainBuf(ctx, id);
    // ウインドチャイム：打つたびに 高さを少しだけ変える（同じ音のくり返しに聞こえないように。毎回同じ曲なら同じ）
    if (id === 'windchime') { const h = Math.sin(t * 9301.7) * 43758.5453; s.playbackRate.value = 0.97 + 0.06 * (h - Math.floor(h)); }
    const g = ctx.createGain();
    g.gain.value = vel * ({ ribbon: 0.6, naruko: 0.5, windchime: 0.9 }[id] || 1); // 録音のシンバル・カスタネットと同じくらいの大きさに
    s.connect(g);
    g.connect(out);
    s.start(t);
    if (q) q.push({ s, g, t, end: t + s.buffer.duration / s.playbackRate.value });
  }
  const D = {
    // ドラムセット
    kick: ['バスドラム', 36, (c, o, t, v) => { toneHit(c, o, t, v, 0.38, 'sine', 150, 45, 0.12); toneHit(c, o, t, v * 0.3, 0.015, 'square', 900); }],
    snare: ['スネア', 38, (c, o, t, v) => { noiseHit(c, o, t, v * 0.5, 0.16, [filt(c, 'highpass', 1500)]); toneHit(c, o, t, v * 0.35, 0.08, 'triangle', 190, 160); }],
    hihat: ['クローズハイハット', 42, (c, o, t, v) => noiseHit(c, o, t, v * 0.4, 0.05, [filt(c, 'highpass', 7000), filt(c, 'bandpass', 10000, 0.8)])],
    ohat: ['オープンハイハット', 46, (c, o, t, v) => noiseHit(c, o, t, v * 0.4, 0.32, [filt(c, 'highpass', 7000), filt(c, 'bandpass', 10000, 0.8)])],
    tomL: ['ロータム', 45, (c, o, t, v) => toneHit(c, o, t, v * 0.8, 0.35, 'sine', 160, 95, 0.25)],
    tomH: ['ハイタム', 50, (c, o, t, v) => toneHit(c, o, t, v * 0.8, 0.28, 'sine', 260, 170, 0.2)],
    // タム4つ（4 Toms・高い順）：録音は ハイタム・ロータムの高さを変えて使う（DRUM_DERIVE）
    tom1: ['タム1（高）', 50, (c, o, t, v) => toneHit(c, o, t, v * 0.8, 0.26, 'sine', 300, 195, 0.2)],
    tom2: ['タム2', 48, (c, o, t, v) => toneHit(c, o, t, v * 0.8, 0.3, 'sine', 235, 150, 0.22)],
    tom3: ['タム3', 45, (c, o, t, v) => toneHit(c, o, t, v * 0.8, 0.34, 'sine', 180, 110, 0.24)],
    tom4: ['タム4（低）', 43, (c, o, t, v) => toneHit(c, o, t, v * 0.8, 0.38, 'sine', 140, 85, 0.26)],
    ride: ['ライドシンバル', 51, (c, o, t, v) => { metal(c, o, t, v * 0.12, 0.9, [523, 811, 1077, 1573], 5000); noiseHit(c, o, t, v * 0.12, 0.5, [filt(c, 'bandpass', 9000, 2)]); }],
    crash: ['クラッシュシンバル', 49, (c, o, t, v) => { noiseHit(c, o, t, v * 0.45, 1.3, [filt(c, 'highpass', 5000)]); metal(c, o, t, v * 0.08, 0.9, [440, 667, 993, 1420]); }],
    // 音楽室キット
    odaiko: ['大太鼓（ばち）', 35, (c, o, t, v) => { toneHit(c, o, t, v, 0.7, 'sine', 90, 55, 0.25); noiseHit(c, o, t, v * 0.25, 0.12, [filt(c, 'lowpass', 600)]); }],
    kodaiko: ['小太鼓', 38, (c, o, t, v) => { noiseHit(c, o, t, v * 0.55, 0.2, [filt(c, 'highpass', 1800)]); toneHit(c, o, t, v * 0.3, 0.06, 'triangle', 220, 180); }],
    awase: ['合わせシンバル', 57, (c, o, t, v) => { noiseHit(c, o, t, v * 0.5, 1.8, [filt(c, 'highpass', 3500)]); metal(c, o, t, v * 0.1, 1.2, [380, 571, 860, 1230]); }],
    susCym: ['サスペンデッドシンバル', 55, (c, o, t, v) => { noiseHit(c, o, t, v * 0.42, 2.4, [filt(c, 'highpass', 3000)]); metal(c, o, t, v * 0.08, 1.6, [352, 540, 815, 1190]); }],
    cymRoll: ['シンバルのロール', 55, (c, o, t, v) => { for (let i = 0; i < 4; i++) noiseHit(c, o, t + i * 0.09, v * (0.12 + i * 0.03), 0.6, [filt(c, 'highpass', 3500)]); }],
    tamb: ['タンブリン', 54, (c, o, t, v) => { noiseHit(c, o, t, v * 0.35, 0.2, [filt(c, 'highpass', 6000)]); noiseHit(c, o, t + 0.015, v * 0.25, 0.15, [filt(c, 'bandpass', 9000, 3)]); }],
    // 吹奏楽の小物（録音がまだ読めていないときの、かんたんな電子音つき）
    belltree: ['ベルツリー', 84, (c, o, t, v) => { for (let i = 0; i < 14; i++) toneHit(c, o, t + i * 0.045, v * 0.06, 0.9, 'sine', 5200 - i * 230); }],
    windchime: ['ウインドチャイム', 84, (c, o, t, v) => grainHit(c, o, t, v, 'windchime')],
    whip: ['ムチ（スラップスティック）', 28, (c, o, t, v) => { noiseHit(c, o, t, v * 0.8, 0.05, [filt(c, 'bandpass', 2600, 1.2)]); }],
    rainstick: ['レインスティック', 70, (c, o, t, v) => grainHit(c, o, t, v, 'rainstick')],
    ribbon: ['リボンクラッシャー', 54, (c, o, t, v) => grainHit(c, o, t, v, 'ribbon')],
    naruko: ['鳴子', 85, (c, o, t, v) => grainHit(c, o, t, v, 'naruko')],
    vibraslap: ['ビブラスラップ', 58, (c, o, t, v) => { for (let i = 0; i < 14; i++) noiseHit(c, o, t + i * 0.035, v * 0.3 * Math.pow(0.85, i), 0.03, [filt(c, 'bandpass', 2200, 4)]); }],
    tb1: ['テンプルブロック1（低）', 0, (c, o, t, v) => toneHit(c, o, t, v * 0.5, 0.09, 'sine', 480)],
    tb2: ['テンプルブロック2', 0, (c, o, t, v) => toneHit(c, o, t, v * 0.5, 0.08, 'sine', 580)],
    tb3: ['テンプルブロック3', 0, (c, o, t, v) => toneHit(c, o, t, v * 0.5, 0.08, 'sine', 710)],
    tb4: ['テンプルブロック4', 0, (c, o, t, v) => toneHit(c, o, t, v * 0.5, 0.07, 'sine', 840)],
    tb5: ['テンプルブロック5（高）', 0, (c, o, t, v) => toneHit(c, o, t, v * 0.5, 0.07, 'sine', 1050)],
    castanet: ['カスタネット', 85, (c, o, t, v) => { noiseHit(c, o, t, v * 0.6, 0.025, [filt(c, 'bandpass', 3200, 3)]); toneHit(c, o, t, v * 0.2, 0.03, 'sine', 1800); }],
    suzu: ['すず', 83, (c, o, t, v) => { for (let i = 0; i < 5; i++) toneHit(c, o, t + i * 0.011, v * 0.07, 0.3, 'sine', 3800 + i * 610); }],
    triangle: ['トライアングル', 81, (c, o, t, v) => { toneHit(c, o, t, v * 0.18, 1.4, 'sine', 4200); toneHit(c, o, t, v * 0.08, 1.0, 'sine', 6930); }],
    triMute: ['トライアングル（ミュート）', 80, (c, o, t, v) => { toneHit(c, o, t, v * 0.18, 0.12, 'sine', 4200); toneHit(c, o, t, v * 0.08, 0.1, 'sine', 6930); }],
    // パーカッション1
    woodL: ['ウッドブロック（低）', 77, (c, o, t, v) => toneHit(c, o, t, v * 0.6, 0.08, 'sine', 800, 760)],
    woodH: ['ウッドブロック（高）', 76, (c, o, t, v) => toneHit(c, o, t, v * 0.6, 0.07, 'sine', 1200, 1150)],
    bongoL: ['ボンゴ（低）', 61, (c, o, t, v) => toneHit(c, o, t, v * 0.6, 0.18, 'sine', 330, 290, 0.05)],
    bongoH: ['ボンゴ（高）', 60, (c, o, t, v) => toneHit(c, o, t, v * 0.6, 0.14, 'sine', 470, 420, 0.05)],
    congaL: ['コンガ（低）', 64, (c, o, t, v) => toneHit(c, o, t, v * 0.7, 0.3, 'sine', 210, 185, 0.06)],
    congaH: ['コンガ（高）', 63, (c, o, t, v) => toneHit(c, o, t, v * 0.7, 0.25, 'sine', 300, 270, 0.06)],
    congaM: ['コンガ（ミュート）', 62, (c, o, t, v) => { toneHit(c, o, t, v * 0.6, 0.06, 'sine', 320, 280); noiseHit(c, o, t, v * 0.2, 0.03, [filt(c, 'bandpass', 2000, 2)]); }],
    cowbell: ['カウベル', 56, (c, o, t, v) => { const bp = filt(c, 'bandpass', 800, 2); const g = envGain(c, o, t, v * 0.5, 0.3); bp.connect(g); for (const f of [540, 800]) { const x = c.createOscillator(); x.type = 'square'; x.frequency.value = f; x.connect(bp); x.start(t); x.stop(t + 0.4); } }],
    // パーカッション2
    maracas: ['マラカス', 70, (c, o, t, v) => noiseHit(c, o, t, v * 0.3, 0.06, [filt(c, 'highpass', 5000)], 0.015)],
    clave: ['クラベス', 75, (c, o, t, v) => toneHit(c, o, t, v * 0.6, 0.06, 'sine', 2500)],
    guiro: ['ギロ', 73, (c, o, t, v) => { for (let i = 0; i < 9; i++) noiseHit(c, o, t + i * 0.022, v * 0.25, 0.015, [filt(c, 'bandpass', 3500, 4)]); }],
    shaker: ['シェーカー', 82, (c, o, t, v) => noiseHit(c, o, t, v * 0.25, 0.1, [filt(c, 'bandpass', 7000, 1)], 0.03)],
    agogoL: ['アゴゴー（低）', 68, (c, o, t, v) => { toneHit(c, o, t, v * 0.25, 0.35, 'sine', 660); toneHit(c, o, t, v * 0.08, 0.2, 'sine', 1720); }],
    agogoH: ['アゴゴー（高）', 67, (c, o, t, v) => { toneHit(c, o, t, v * 0.25, 0.3, 'sine', 990); toneHit(c, o, t, v * 0.08, 0.18, 'sine', 2580); }],
    tamtam: ['タムタム', 52, (c, o, t, v) => { for (const [f, a] of [[71, 0.3], [113, 0.22], [157, 0.16], [229, 0.1], [347, 0.06]]) toneHit(c, o, t, v * a, 5, 'sine', f * 1.02, f, 0.9); }],
    gong: ['ドラ', 52, (c, o, t, v) => { for (const [f, a] of [[110, 0.3], [167, 0.2], [233, 0.15], [311, 0.1], [523, 0.05]]) toneHit(c, o, t, v * a, 3.5, 'sine', f * 1.02, f, 0.5); noiseHit(c, o, t, v * 0.1, 0.8, [filt(c, 'bandpass', 800, 1)]); }],
    clap: ['クラップ（手拍子）', 39, (c, o, t, v) => { for (const d of [0, 0.011, 0.023]) noiseHit(c, o, t + d, v * 0.45, d === 0.023 ? 0.16 : 0.02, [filt(c, 'bandpass', 1200, 1.2)]); }],
    // 和楽器
    chodaiko: ['長胴太鼓', 41, (c, o, t, v) => { toneHit(c, o, t, v * 1.0, 0.9, 'sine', 95, 58, 0.3); noiseHit(c, o, t, v * 0.35, 0.18, [filt(c, 'lowpass', 500)]); }],
    fuchi: ['長胴太鼓（フチ打ち）', 37, (c, o, t, v) => { toneHit(c, o, t, v * 0.6, 0.05, 'triangle', 1500, 1200); noiseHit(c, o, t, v * 0.3, 0.03, [filt(c, 'bandpass', 2500, 3)]); }],
    okedo: ['桶胴太鼓', 43, (c, o, t, v) => { toneHit(c, o, t, v * 0.9, 0.45, 'sine', 140, 95, 0.2); noiseHit(c, o, t, v * 0.25, 0.1, [filt(c, 'lowpass', 900)]); }],
    shime: ['締太鼓', 47, (c, o, t, v) => { toneHit(c, o, t, v * 0.7, 0.15, 'sine', 420, 360, 0.05); noiseHit(c, o, t, v * 0.3, 0.05, [filt(c, 'bandpass', 2200, 2)]); }],
    otsuzumi: ['大つづみ', 66, (c, o, t, v) => { toneHit(c, o, t, v * 0.6, 0.1, 'triangle', 1300, 1100, 0.05); noiseHit(c, o, t, v * 0.4, 0.05, [filt(c, 'bandpass', 3000, 3)]); }],
    kotsuzumi: ['小つづみ', 65, (c, o, t, v) => { toneHit(c, o, t, v * 0.7, 0.35, 'sine', 420, 300, 0.15); toneHit(c, o, t, v * 0.15, 0.2, 'sine', 840, 600, 0.15); }],
    hyoshigi: ['拍子木', 75, (c, o, t, v) => { toneHit(c, o, t, v * 0.6, 0.06, 'triangle', 2500); noiseHit(c, o, t, v * 0.2, 0.02, [filt(c, 'bandpass', 3000, 4)]); }],
    kane: ['鉦（チャンチキ）', 80, (c, o, t, v) => { metal(c, o, t, v * 0.2, 0.25, [1450, 2230, 3100], 1200); toneHit(c, o, t, v * 0.2, 0.25, 'sine', 2900); }],
    // EDM
    kick808: ['キック（EDM）', 36, (c, o, t, v) => { toneHit(c, o, t, v, 0.7, 'sine', 120, 42, 0.08); toneHit(c, o, t, v * 0.4, 0.01, 'square', 1200); }],
    snareE: ['スネア（EDM）', 40, (c, o, t, v) => { noiseHit(c, o, t, v * 0.55, 0.22, [filt(c, 'bandpass', 4000, 0.7)]); toneHit(c, o, t, v * 0.4, 0.1, 'sine', 240, 180); }],
    hihatE: ['ハイハット（EDM）', 42, (c, o, t, v) => metal(c, o, t, v * 0.12, 0.05, [3150, 4410, 5630, 6890], 8000)],
    ohatE: ['オープンハット（EDM）', 46, (c, o, t, v) => metal(c, o, t, v * 0.12, 0.3, [3150, 4410, 5630, 6890], 8000)],
    tomE: ['タム（EDM）', 48, (c, o, t, v) => toneHit(c, o, t, v * 0.8, 0.3, 'sine', 300, 120, 0.2)],
    percE: ['パーカッション（EDM）', 76, (c, o, t, v) => toneHit(c, o, t, v * 0.4, 0.08, 'square', 1800, 900, 0.05)],
    clapE: ['クラップ（EDM）', 39, (c, o, t, v) => { for (const d of [0, 0.008, 0.016, 0.024]) noiseHit(c, o, t + d, v * 0.4, d === 0.024 ? 0.25 : 0.012, [filt(c, 'bandpass', 1500, 0.9)]); }],
    crashE: ['クラッシュ（EDM）', 49, (c, o, t, v) => noiseHit(c, o, t, v * 0.4, 1.6, [filt(c, 'highpass', 6000)])],
    // ドラムキット2（かわいた音）・EDMキット2・3：長さ・高さ・明るさを、はかった数字に合わせて作った（録音は使わない）
    kick2: ['バスドラム2', 36, (c, o, t, v) => { toneHit(c, o, t, v, 0.22, 'sine', 110, 48, 0.06); noiseHit(c, o, t, v * 0.25, 0.02, [filt(c, 'bandpass', 3000, 0.8)]); }],
    snare2: ['スネア2', 38, (c, o, t, v) => { toneHit(c, o, t, v * 0.45, 0.3, 'triangle', 372, 350); noiseHit(c, o, t, v * 0.4, 0.45, [filt(c, 'highpass', 1200)]); }],
    hihat2: ['クローズハイハット2', 42, (c, o, t, v) => noiseHit(c, o, t, v * 0.3, 0.28, [filt(c, 'highpass', 9000)])],
    ohat2: ['オープンハイハット2', 46, (c, o, t, v) => noiseHit(c, o, t, v * 0.3, 1.6, [filt(c, 'highpass', 9000)])],
    tomL2: ['ロータム2', 45, (c, o, t, v) => toneHit(c, o, t, v * 0.8, 0.9, 'sine', 125, 92, 0.3)],
    tomH2: ['ハイタム2', 50, (c, o, t, v) => toneHit(c, o, t, v * 0.8, 1.1, 'sine', 150, 116, 0.3)],
    ride2: ['ライドシンバル2', 51, (c, o, t, v) => { metal(c, o, t, v * 0.1, 0.9, [3579, 5100, 7300], 3000); noiseHit(c, o, t, v * 0.08, 0.3, [filt(c, 'bandpass', 7000, 2)]); }],
    crash2: ['クラッシュシンバル2', 49, (c, o, t, v) => { noiseHit(c, o, t, v * 0.42, 2.6, [filt(c, 'highpass', 3500)]); metal(c, o, t, v * 0.06, 0.8, [4080, 5450, 6800]); }],
    kickE2: ['キック（EDM2）', 36, (c, o, t, v) => toneHit(c, o, t, v, 0.5, 'sine', 100, 46, 0.07)],
    snareE2: ['スネア（EDM2）', 40, (c, o, t, v) => { toneHit(c, o, t, v * 0.4, 0.15, 'sine', 215, 205); noiseHit(c, o, t, v * 0.55, 0.22, [filt(c, 'highpass', 2000)]); }],
    hihatE2: ['ハイハット（EDM2）', 42, (c, o, t, v) => metal(c, o, t, v * 0.12, 0.12, [6470, 8100, 9700], 7000)],
    ohatE2: ['オープンハット（EDM2）', 46, (c, o, t, v) => metal(c, o, t, v * 0.14, 0.2, [5878, 6473, 8300], 7000)],
    tomE2: ['タム（EDM2）', 48, (c, o, t, v) => toneHit(c, o, t, v * 0.8, 0.5, 'sine', 130, 86, 0.1)],
    percE2: ['ピコ（EDM2）', 76, (c, o, t, v) => toneHit(c, o, t, v * 0.5, 0.25, 'triangle', 807)],
    clapE2: ['クラップ（EDM2）', 39, (c, o, t, v) => { for (const d of [0, 0.007, 0.014]) noiseHit(c, o, t + d, v * 0.45, d === 0.014 ? 0.14 : 0.01, [filt(c, 'bandpass', 1100, 1.2)]); }],
    crashE2: ['クラッシュ（EDM2）', 49, (c, o, t, v) => noiseHit(c, o, t, v * 0.4, 1.0, [filt(c, 'highpass', 5500)])],
    kickE3: ['キック（EDM3）', 36, (c, o, t, v) => toneHit(c, o, t, v, 0.42, 'sine', 165, 45, 0.14)],
    snareE3: ['スネア（EDM3）', 40, (c, o, t, v) => { noiseHit(c, o, t, v * 0.6, 0.5, [filt(c, 'highpass', 2500)]); toneHit(c, o, t, v * 0.15, 0.06, 'sine', 200, 170); }],
    hihatE3: ['ハイハット（EDM3）', 42, (c, o, t, v) => noiseHit(c, o, t, v * 0.4, 0.08, [filt(c, 'bandpass', 5600, 1)])],
    ohatE3: ['オープンハット（EDM3）', 46, (c, o, t, v) => noiseHit(c, o, t, v * 0.35, 0.7, [filt(c, 'bandpass', 4000, 0.8)])],
    tomLE3: ['ロータム（EDM3）', 45, (c, o, t, v) => toneHit(c, o, t, v * 0.8, 0.22, 'sine', 110, 69, 0.12)],
    tomHE3: ['ハイタム（EDM3）', 50, (c, o, t, v) => toneHit(c, o, t, v * 0.8, 0.22, 'sine', 150, 91, 0.12)],
    clapE3: ['クラップ（EDM3）', 39, (c, o, t, v) => { for (const d of [0, 0.009, 0.018, 0.027]) noiseHit(c, o, t + d, v * 0.4, d === 0.027 ? 0.35 : 0.012, [filt(c, 'bandpass', 1100, 0.9)]); }],
    crashE3: ['クラッシュ（EDM3）', 49, (c, o, t, v) => noiseHit(c, o, t, v * 0.4, 2.4, [filt(c, 'bandpass', 4500, 0.5)])],
    // 効果音
    orch1: ['オーケストラヒット1', 55, (c, o, t, v) => { for (const m of [48, 55, 60, 64, 67, 72]) { const x = c.createOscillator(); x.type = 'sawtooth'; x.frequency.value = mtof(m); const g = envGain(c, o, t, v * 0.08, 0.35); x.connect(g); x.start(t); x.stop(t + 0.5); } noiseHit(c, o, t, v * 0.2, 0.15, [filt(c, 'lowpass', 3000)]); }],
    orch2: ['オーケストラヒット2', 55, (c, o, t, v) => { for (const m of [45, 52, 57, 60, 64, 69]) { const x = c.createOscillator(); x.type = 'sawtooth'; x.frequency.value = mtof(m); const g = envGain(c, o, t, v * 0.08, 0.35); x.connect(g); x.start(t); x.stop(t + 0.5); } noiseHit(c, o, t, v * 0.2, 0.15, [filt(c, 'lowpass', 3000)]); }],
    airhorn: ['ホーン', 56, (c, o, t, v) => { for (const f of [440, 446, 554]) { const x = c.createOscillator(); x.type = 'sawtooth'; x.frequency.value = f; const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * 0.1, t + 0.02); g.gain.setValueAtTime(v * 0.1, t + 0.45); g.gain.linearRampToValueAtTime(0, t + 0.55); x.connect(g); g.connect(o); x.start(t); x.stop(t + 0.6); } }],
    roll: ['ドラムロール', 38, (c, o, t, v) => { for (let i = 0; i < 16; i++) noiseHit(c, o, t + i * 0.035, v * (0.2 + i * 0.015), 0.05, [filt(c, 'highpass', 1500)]); }],
    cat: ['ねこの鳴き声', 79, (c, o, t, v) => voiceHit(c, o, t, v * 0.9, 0.55, [[0, 520], [0.25, 770], [0.6, 700], [1, 430]], [[0, 350], [0.3, 900], [0.7, 780], [1, 420]], [[0, 2400], [0.3, 1600], [0.7, 1150], [1, 800]])],
    dog: ['いぬの鳴き声', 78, (c, o, t, v) => { noiseHit(c, o, t, v * 0.25, 0.05, [filt(c, 'bandpass', 1300, 1.5)]); voiceHit(c, o, t, v * 1.1, 0.2, [[0, 290], [0.25, 430], [1, 220]], [[0, 450], [0.3, 950], [1, 600]], [[0, 950], [0.3, 1450], [1, 1100]], 85); }],
    laugh: ['笑い声', 79, (c, o, t, v) => { [330, 345, 320, 295, 265].forEach((f, i) => { const tt = t + i * 0.13; noiseHit(c, o, tt, v * 0.12, 0.035, [filt(c, 'bandpass', 1600, 1)]); voiceHit(c, o, tt + 0.02, v * (0.9 - i * 0.08), 0.1, [[0, f * 1.06], [1, f * 0.92]], [[0, 850], [1, 800]], [[0, 1350], [1, 1250]]); }); }],
    kakegoe: ['かけ声（ハッ）', 78, (c, o, t, v) => { noiseHit(c, o, t, v * 0.3, 0.05, [filt(c, 'bandpass', 1500, 1)]); voiceHit(c, o, t + 0.025, v * 1.1, 0.24, [[0, 190], [0.3, 265], [1, 170]], [[0, 700], [0.3, 850], [1, 700]], [[0, 1200], [0.3, 1300], [1, 1100]], 55); }],
    beam: ['ビーム', 81, (c, o, t, v) => toneHit(c, o, t, v * 0.3, 0.35, 'square', 2400, 200, 0.3)],
    pop: ['ポン（あわ）', 81, (c, o, t, v) => toneHit(c, o, t, v * 0.5, 0.08, 'sine', 400, 1400, 0.06)],
    whistle: ['ホイッスル', 71, (c, o, t, v) => { const x = c.createOscillator(); x.frequency.value = 2500; const l = c.createOscillator(); l.frequency.value = 30; const lg = c.createGain(); lg.gain.value = 120; l.connect(lg); lg.connect(x.frequency); const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * 0.15, t + 0.02); g.gain.setValueAtTime(v * 0.15, t + 0.3); g.gain.linearRampToValueAtTime(0, t + 0.35); x.connect(g); g.connect(o); x.start(t); l.start(t); x.stop(t + 0.4); l.stop(t + 0.4); }],
    jump: ['ジャンプ', 81, (c, o, t, v) => toneHit(c, o, t, v * 0.3, 0.2, 'square', 300, 1200, 0.15)],
  };
  const DRUMS = {};
  for (const id in D) DRUMS[id] = { name: D[id][0], gm: D[id][1], play: D[id][2] };

  const KITS = [
    { id: 'drums', name: 'ドラムキット', icon: '🥁', list: ['crash', 'ride', 'ohat', 'hihat', 'tomH', 'tomL', 'snare', 'kick'] },
    { id: 'school', name: '音楽室キット', icon: '🏫', list: ['triMute', 'triangle', 'suzu', 'castanet', 'tamb', 'cymRoll', 'susCym', 'awase', 'kodaiko', 'odaiko'] },
    { id: 'wa', name: '和太鼓・和楽器', icon: '🏮', list: ['kakegoe', 'kane', 'hyoshigi', 'kotsuzumi', 'otsuzumi', 'shime', 'okedo', 'fuchi', 'chodaiko'] },
    { id: 'perc1', name: 'パーカッション1', icon: '🪘', list: ['cowbell', 'congaM', 'congaH', 'congaL', 'bongoH', 'bongoL', 'woodH', 'woodL'] },
    { id: 'perc2', name: 'パーカッション2', icon: '🪇', list: ['clap', 'gong', 'tamtam', 'agogoH', 'agogoL', 'shaker', 'guiro', 'clave', 'maracas'] },
    { id: 'band', name: '吹奏楽の小物', icon: '🎺', list: ['belltree', 'windchime', 'vibraslap', 'whip', 'rainstick', 'ribbon', 'naruko', 'tb5', 'tb4', 'tb3', 'tb2', 'tb1', 'tom1', 'tom2', 'tom3', 'tom4'] },
    { id: 'edm', name: 'EDMキット', icon: '🎧', list: ['crashE', 'clapE', 'percE', 'tomE', 'ohatE', 'hihatE', 'snareE', 'kick808'] },
    { id: 'drums2', name: 'ドラムキット2', icon: '🥁', list: ['crash2', 'ride2', 'ohat2', 'hihat2', 'tomH2', 'tomL2', 'snare2', 'kick2'] },
    { id: 'edm2', name: 'EDMキット2', icon: '🎧', list: ['crashE2', 'clapE2', 'percE2', 'tomE2', 'ohatE2', 'hihatE2', 'snareE2', 'kickE2'] },
    { id: 'edm3', name: 'EDMキット3', icon: '🎧', list: ['crashE3', 'clapE3', 'tomHE3', 'tomLE3', 'ohatE3', 'hihatE3', 'snareE3', 'kickE3'] },
    { id: 'fx', name: '効果音', icon: '💥', list: ['laugh', 'cat', 'dog', 'jump', 'whistle', 'pop', 'beam', 'roll', 'airhorn', 'orch2', 'orch1'] },
  ];

  // ロール（シンバルのロール・小太鼓のロール）：のびる録音を、くり返しながら鳴らす。
  // つづけて打ってある間は1つの音としてのばし（強さは打った強さへなめらかに変える）、打つのをやめたら、自然に消える
  const ROLL = { cymRoll: { a: 0.28, r: 0.9, hold: 0.3 }, roll: { a: 0.04, r: 0.13, hold: 0.2 } };
  const ROLL_LEAD = 0.1; // 録音のはじめの、くり返しに入る前の長さ（作るときと同じ数）
  const MALLET_CYM = new Set(['crash', 'susCym', 'ride', 'splash', 'china']);
  // トライアングルのビーター（w/Triangle beater）で打つシンバル・タムタム：細い金属の棒で打つので、高い音が多く（明るく）、低い音が少なく、短い
  const TRI_BEAT = new Set(['crash', 'susCym', 'ride', 'splash', 'china', 'awase', 'gong', 'tamtam']);
  const CYM_ROLL = new Set(['crash', 'awase', 'susCym']); // こまかく並べると、ロールになるシンバル
  const rollSt = new WeakMap(); // 出力先 → { 打楽器ID: 今のびている音 }
  function playRoll(ctx, out, id, t, vel, hold) {
    const R = ROLL[id], buf = drumBufs[id], P = drumRoll[id];
    let m = rollSt.get(out);
    if (!m) rollSt.set(out, (m = {}));
    const lv = vel * 0.9, h = Math.max(hold || 0, R.hold);
    let c = m[id];
    if (c && t >= c.t0 && t <= c.end + 0.03) {
      // つづき：消えはじめる予定を取り消して、のばす
      const tt = Math.max(t, c.t0 + R.a);
      c.g.gain.cancelScheduledValues(c.end - 0.001);
      if (lv !== c.lv) c.g.gain.setTargetAtTime(lv, tt, 0.08);
      c.lv = lv; c.end = Math.max(t + h, tt + 0.05);
    } else {
      const s = ctx.createBufferSource();
      s.buffer = buf;
      const g = ctx.createGain();
      const lead = Math.min(ROLL_LEAD, buf.duration / 4);
      if (P && buf.duration >= lead + P) { s.loop = true; s.loopStart = lead; s.loopEnd = lead + P; }
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(lv, t + R.a);
      s.connect(g); g.connect(out);
      const frac = Math.abs(Math.sin(t * 91.7 + 0.3)); // はじめる所を毎回ずらす（同じロールのくり返しに聞こえないように）
      s.start(t, lead + (s.loop ? frac * P * 0.9 : 0));
      c = m[id] = { s, g, lv, t0: t, end: Math.max(t + h, t + R.a + 0.05) };
    }
    c.g.gain.setTargetAtTime(0, c.end, R.r / 3.5);
    try { c.s.stop(c.end + R.r * 2); } catch (e) { /* もう止まっている */ }
  }
  // 弱く打つと、高い音がひかえめになる打楽器（本物の楽器と同じ）
  const DRUM_SOFT = new Set(['snare', 'kodaiko', 'hihat', 'ohat', 'ride', 'crash', 'awase', 'susCym', 'tamb', 'clap', 'shaker', 'maracas', 'suzu', 'fuchi']);
  // opt.roll＝こまかく並んだシンバル（つぎの音までの秒）→ ロールとしてのばす。opt.hold＝ロールをのばす長さ（秒）
  const drumMem = new WeakMap();
  function playDrum(ctx, out, id, t, vel = 0.8, real = false, opt) {
    // tv＝打った強さ（音色・弱く打った録音をえらぶ）。vel＝大きさ（強弱の幅を広げるときは loudOf で）
    const tv = vel;
    vel = loudOf(vel);
    const oid = id; // 録音を借りる前の名前（タムタムなど）
    let rateMul = 1;
    if (real && DRUM_DERIVE[id] && drumBufs && drumBufs[DRUM_DERIVE[id][0]]) { rateMul = DRUM_DERIVE[id][1]; id = DRUM_DERIVE[id][0]; }
    else if (real && DRUM_DERIVE[id] && drumSt && drumSt.avail && drumSt.avail.includes(DRUM_DERIVE[id][0]) && !drumSt.notes[DRUM_DERIVE[id][0]]) loadDrum(DRUM_DERIVE[id][0], true).catch(() => {});
    if (real && drumBufs && opt && opt.roll && Samples.rolls !== false && CYM_ROLL.has(id) && drumBufs.cymRoll) return playRoll(ctx, out, 'cymRoll', t, vel * 0.85, opt.roll);
    if (real && drumBufs && drumBufs[id]) {
      if (ROLL[id]) return playRoll(ctx, out, id, t, vel, opt && opt.hold);
      const s = ctx.createBufferSource();
      // 弱く打った音の録音があれば、それを使う（和太鼓）
      const soft = DRUM_SOFT_REC.has(id) && tv < SOFT_V && drumBufs[id + '_p'];
      s.buffer = soft || drumBufs[id];
      // 同じ音をつづけて打っても、まったく同じ音のくり返しにならないように、高さをほんの少しだけ変える（±0.5%）
      // 和太鼓は、強さ・高さを もう少し大きく変える（人がバチで打つのと同じ。毎回同じ曲なら、同じ変え方）
      const hz = Math.sin(t * 12543.7 + id.length * 7.13) * 43758.5453;
      const r1 = (hz - Math.floor(hz)) - 0.5;
      const vr = DRUM_VARY[id];
      const hz2 = Math.sin(t * 7919.3 + id.length * 3.71) * 24634.6345;
      const r2 = (hz2 - Math.floor(hz2)) - 0.5;
      s.playbackRate.value = (1 + r1 * (vr ? vr[0] * 2 : 0.01)) * rateMul;
      const g = ctx.createGain();
      g.gain.value = vel * 0.9 * (vr ? 1 + r2 * vr[1] * 2 : 1);
      // マレットで打つシンバル（with Mallets）：「シャーン」の出だしをやわらかく、高い音を少なく
      let triStop = 0;
      if (opt && opt.tri && TRI_BEAT.has(oid)) {
        const pk = g.gain.value, f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter();
        f1.type = 'highpass'; f1.frequency.value = 900; f2.type = 'highshelf'; f2.frequency.value = 4000; f2.gain.value = 6;
        g.gain.value = pk * 0.8; g.gain.setTargetAtTime(0, t + 0.12, 0.35); // 0.12秒のあと、すっと小さく（-40dB まで 約1.7秒）
        s.connect(f1); f1.connect(f2); f2.connect(g); triStop = t + 2.2; s.onended = () => { try { f1.disconnect(); f2.disconnect(); g.disconnect(); } catch (e) { /* もうはずれている */ } };
      } else
      if (opt && opt.mallet && MALLET_CYM.has(id)) {
        const pk = g.gain.value, f = ctx.createBiquadFilter(); f.type = 'highshelf'; f.frequency.value = 3500; f.gain.value = -9;
        g.gain.setValueAtTime(pk * 0.08, t); g.gain.linearRampToValueAtTime(pk * 0.8, t + 0.09);
        s.connect(f); f.connect(g); s.onended = () => { try { f.disconnect(); g.disconnect(); } catch (e) { /* もうはずれている */ } };
      } else
      if (tv < 0.8 && DRUM_SOFT.has(id)) {
        const f = ctx.createBiquadFilter(); f.type = 'highshelf'; f.frequency.value = 5000; f.gain.value = -(1 - Math.max(0.2, tv)) * 9;
        s.connect(f); f.connect(g);
      } else s.connect(g);
      g.connect(out);
      s.start(t);
      if (triStop) s.stop(triStop); // トライアングルのビーター：短く止める
      // 同じ打楽器を細かく打ちつづけても、長い余韻が何十も重ならないようにする（処理落ちをふせぐ）：
      // 同じ音は3つまで（とても細かい連打は2つまで）。いちばん古い余韻を、そっと消す
      const dur = s.buffer.duration;
      if (dur > 0.35 && Samples.drumCap !== false) {
        let m = drumMem.get(out); if (!m) { m = new Map(); drumMem.set(out, m); }
        let q = m.get(id); if (!q) { q = []; m.set(id, q); }
        while (q.length && q[0].end <= t) q.shift();
        const cap = q.length && t - q[q.length - 1].t < 0.09 ? 2 : 3;
        while (q.length >= cap) { const o = q.shift(); try { o.g.gain.setTargetAtTime(0, t, 0.03); o.s.stop(t + 0.2); } catch (e) {} Samples.drumCuts = (Samples.drumCuts || 0) + 1; }
        q.push({ s, g, t, end: t + dur });
      }
      return;
    }
    // まだ読んでいない打楽器は電子音で鳴らし、後ろで読んでおく
    if (real && drumSt && drumSt.avail && drumSt.avail.includes(id) && !drumSt.notes[id]) loadDrum(id, true).catch(() => {});
    const d = DRUMS[id];
    if (d && opt && opt.tri && TRI_BEAT.has(oid)) {
      // 電子音でも、トライアングルのビーター：低い音をへらし、高い音をふやし、短く
      const g = ctx.createGain(), f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter();
      f1.type = 'highpass'; f1.frequency.value = 900; f2.type = 'highshelf'; f2.frequency.value = 4000; f2.gain.value = 6;
      g.gain.setValueAtTime(0.8, t); g.gain.setTargetAtTime(0, t + 0.12, 0.35);
      f1.connect(f2); f2.connect(g); g.connect(out);
      d.play(ctx, f1, t, vel);
      if (typeof window !== 'undefined' && !(ctx instanceof OfflineAudioContext)) setTimeout(() => { try { f1.disconnect(); f2.disconnect(); g.disconnect(); } catch (e) { /* もうはずれている */ } }, Math.max(0, (t - ctx.currentTime + 3) * 1000));
      return;
    }
    if (d) d.play(ctx, out, t, vel);
  }

  const METRO_SOUNDS = { click: 'ピッ（電子音）', wood: 'カッ（木の音）', bell: 'チーン（ベル）' };
  function click(ctx, out, t, accent, kind = 'click') {
    if (kind === 'wood') toneHit(ctx, out, t, accent ? 0.7 : 0.45, 0.06, 'sine', accent ? 1500 : 1100);
    else if (kind === 'bell') { toneHit(ctx, out, t, accent ? 0.35 : 0.2, accent ? 0.5 : 0.15, 'sine', accent ? 2093 : 1568); }
    else toneHit(ctx, out, t, accent ? 0.5 : 0.3, 0.05, 'square', accent ? 1600 : 1000);
  }

  /* ---------- ホールの響き（リバーブ） ---------- */
  const revCache = new WeakMap();
  function makeReverb(ctx, seconds = 2.0) {
    // 響きのデータは一度だけ作って使い回す（再生開始を速くするため）
    let m = revCache.get(ctx);
    if (!m) { m = {}; revCache.set(ctx, m); }
    if (m[seconds]) { const cv = ctx.createConvolver(); cv.buffer = m[seconds]; return cv; }
    // ホールの響き：はじめに壁からの反射がいくつか、そのあと高い音から先に消えていく残響（左右で少しちがう）
    // 長さは前と同じなので、計算の重さは変わらない
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * seconds);
    const buf = ctx.createBuffer(2, len, sr);
    const pre = Math.floor(sr * 0.012);
    const decay = 6.9 / seconds; // seconds でおよそ -60dB
    let seed = 12345;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x3fffffff - 1; };
    let target = 0;
    for (let i = 0; i < len; i++) target += Math.pow(1 - i / len, 6) / 3; // 前の響きと同じくらいの大きさにする
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let y = 0;
      for (let i = pre; i < len; i++) {
        const tt = (i - pre) / sr;
        const a = 0.85 - 0.75 * Math.min(1, tt / seconds); // 高い音は早く消える
        y += a * (rnd() - y);
        d[i] = y * Math.exp(-decay * tt) * Math.min(1, tt / 0.02 + 0.3);
      }
      // 壁からの反射（左右でちがう時間）
      for (let k = 0; k < 7; k++) { const at = pre + Math.floor(sr * (0.006 + 0.009 * k + 0.004 * ((k * 7 + ch * 3) % 5))); if (at < len) d[at] += (ch ? -1 : 1) * (k % 2 ? -1 : 1) * 0.55 * Math.pow(0.78, k); }
      let e = 0;
      for (let i = 0; i < len; i++) e += d[i] * d[i];
      const k2 = Math.sqrt(target / Math.max(1e-9, e));
      for (let i = 0; i < len; i++) d[i] *= k2;
    }
    m[seconds] = buf;
    const cv = ctx.createConvolver();
    cv.buffer = buf;
    return cv;
  }

  // なめらかにすべるグリッサンドの楽器（管楽器・弦楽器・ティンパニ）。鍵盤・ハープ・鉄琴などは半音ずつ
  const GLIDE = new Set([...WIND, 'violin', 'viola', 'cello', 'contrabass', 'strings', 'timpani']);
  return { DYN, loudOf, TONE_SHAPE, GLIDE, prewarm: (ctx, id) => grainBuf(ctx, id), Samples, isSustain: (i) => SUSTAIN.has(i), mtof, SOUND_OCT, setTone, playNote, playDrum, click, makeReverb, driveCurve, INSTRUMENTS, INST_CAT, CATS, DRUMS, KITS, GM, METRO_SOUNDS };
})();
window.Samples = Sound.Samples;
