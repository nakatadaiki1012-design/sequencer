// 強弱の幅：吹奏楽・オーケストラの曲では pp と ff の差を 20dB 以上に。管楽器は強いほど明るい音。音は割れない。ほかの曲は今までどおり
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const tori = process.env.SONG && fs.existsSync(process.env.SONG) ? fs.readFileSync(process.env.SONG, 'utf8') : null;
  const r = await p.evaluate(async (tori) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    // クラリネット1つ：1小節目 pp、3小節目 ff（同じ高さ）。吹奏楽の書き方・パートは6つ（ほかは休み）
    const mk = (score, extra = {}) => ({ v: 2, title: 't', bpm: 120, bars: 4, key: 0, meter: [4, 4], score, ...extra,
      tracks: [{ id: 'c', type: 'melody', inst: 'clarinet', notes: [{ s: 0, l: 192, p: 67 }, { s: 384, l: 192, p: 67 }], dyn: [{ t: 0, v: 'pp' }, { t: 384, v: 'ff' }] },
        ...[1, 2, 3, 4, 5].map((k) => ({ id: 'x' + k, type: 'melody', inst: 'flute', notes: [] }))] });
    const meas = async (b0) => {
      const buf = await renderSong(null, { range: [barStart(b0), barStart(b0 + 1)] });
      const x = buf.getChannelData(0), sr = buf.sampleRate, a = Math.round(0.15 * sr), z = Math.round(1.0 * sr);
      let e = 0, dd = 0, pk = 0; for (let i = a; i < z; i++) { e += x[i] * x[i]; dd += (x[i] - x[i - 1]) ** 2; } for (let i = 0; i < x.length; i++) pk = Math.max(pk, Math.abs(x[i]));
      return { db: 10 * Math.log10(e / (z - a)), bright: Math.sqrt(dd / e), pk };
    };
    const one = async (song0) => { loadSong(song0); const pp = await meas(0), ff = await meas(2); return { on: wideDynOn(), diff: +(ff.db - pp.db).toFixed(1), bright: [+pp.bright.toFixed(4), +ff.bright.toFixed(4)], pk: +ff.pk.toFixed(3) }; };
    const orch = await one(mk({ orch: true }));
    const plain = await one(mk({}));
    const forcedOff = await one(mk({ orch: true }, { wideDyn: false }));
    const forcedOn = await one(mk({}, { wideDyn: true }));
    // 大きな音がたくさん重なっても割れない（ff の和音 12音）
    const loud = { v: 2, title: 't', bpm: 120, bars: 2, key: 0, meter: [4, 4], score: { orch: true }, tracks: Array.from({ length: 12 }, (_, k) => ({ id: 'l' + k, type: 'melody', inst: ['trumpet', 'trombone', 'horn', 'tuba'][k % 4], notes: [{ s: 0, l: 192, p: 48 + k * 3 }], dyn: [{ t: 0, v: 'ff' }] })) };
    loadSong(loud); const lb = await renderSong(null, { range: [0, 192] }); let lpk = 0; for (let ch = 0; ch < 2; ch++) { const x = lb.getChannelData(ch); for (let i = 0; i < x.length; i++) lpk = Math.max(lpk, Math.abs(x[i])); }
    const san = [sanitizeSong(mk({}, { wideDyn: true })).wideDyn, sanitizeSong(mk({}, { wideDyn: 'yes' })).wideDyn];
    let tor = null;
    if (tori) {
      const A = async (pre) => { loadSong(JSON.parse(tori)); pre(); const f = (o, v) => +Object.keys(o || {}).find((k) => o[k] === v); const a = f(song.rehearsal, 'A'), t = f(song.tempoWords, 'Tranquillo');
        const m = async (b0) => { const buf = await renderSong(null, { range: [barStart(b0), barStart(b0 + 2)] }); const x = buf.getChannelData(0), y = buf.getChannelData(1), sr = buf.sampleRate; const a0 = Math.round(0.05 * sr), z = Math.min(x.length, Math.round((0.05 + absSec(barStart(b0 + 2)) - absSec(barStart(b0))) * sr)); let e = 0; for (let i = a0; i < z; i++) { const v = (x[i] + y[i]) / 2; e += v * v; } return 10 * Math.log10(e / (z - a0)); };
        return +((await m(a)) - (await m(t))).toFixed(1); };
      tor = { wide: await A(() => {}), normal: await A(() => { song.wideDyn = false; }) };
    }
    return { orch, plain, forcedOff, forcedOn, lpk: +lpk.toFixed(3), san, tor };
  }, tori);
  const ok = {
    '吹奏楽（パート6つ以上）：自動で広げる／ふつうの曲は広げない': r.orch.on && !r.plain.on,
    '広げると pp と ff の差が 20dB 以上': r.orch.diff >= 20,
    'ふつうの曲は今までどおり（差は 15dB より小さい）': r.plain.diff < 15,
    '設定で えらべる（吹奏楽でも「ふつう」・ほかの曲でも「ひろく」）': !r.forcedOff.on && r.forcedOff.diff < 15 && r.forcedOn.on && r.forcedOn.diff >= 20,
    '管楽器は ff のほうが明るい（高い音が多い）': r.orch.bright[1] > r.orch.bright[0] * 1.15,
    '大きな音がたくさん重なっても割れない（1 より小さい）': r.lpk < 1,
    '保存：true はそのまま、へんな値は消す': r.san[0] === true && r.san[1] === undefined,
    '鳥之石楠船神：A（ff）と Tranquillo（p・mp）の差が 20dB 以上（ふつうなら今までどおり）': !r.tor || (r.tor.wide >= 20 && r.tor.normal < 12),
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
