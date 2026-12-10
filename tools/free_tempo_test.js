// 自由な速さ：「Free Tempo」「Free Style」「ad lib」などの所で、速さと音の時間を少しゆらす（毎回同じ）。設定で ゆらさない にもできる
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const tori = process.env.SONG && fs.existsSync(process.env.SONG) ? fs.readFileSync(process.env.SONG, 'utf8') : null;
  const r = await p.evaluate((tori) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    // ♩=120・4/4・10小節。3小節目（番号2）から Free Tempo、8小節目（番号7）で a tempo
    const notes = Array.from({ length: 40 }, (_, i) => ({ s: i * 48, l: 48, p: 67 }));
    const mk = (extra = {}, tx) => ({ v: 2, title: 't', bpm: 120, bars: 10, key: 0, meter: [4, 4], tempoWords: { 2: 'Free Tempo', 7: 'a tempo' }, ...extra,
      tracks: [{ id: 'm', type: 'melody', inst: 'flute', notes }, { id: 'q', type: 'melody', inst: 'clarinet', notes: notes.map((n) => ({ ...n, p: 60 })), ...(tx ? { texts: tx } : {}) }] });
    const bars = () => Array.from({ length: 10 }, (_, k) => +(absSec(barStart(k + 1)) - absSec(barStart(k))).toFixed(3));
    loadSong(mk()); const on = bars(), on2 = (version++, bars());
    const ev = eventList(); const fj = (k) => ev.filter((e) => e.t >= barStart(k) && e.t < barStart(k + 1)).map((e) => e.fj || 0);
    const jit = { in: Math.max(...fj(3)), inMin: Math.min(...fj(3)), out: Math.max(...fj(0), ...fj(8)) };
    // カーソル：時間 → 位置 が もどる
    const curOk = [barStart(3) + 30, barStart(6) + 100].every((t) => Math.abs(tickAtSec(absSec(t)) - t) < 0.01);
    // MIDI の書き出し：テンポから小節の時刻を計算すると、再生と同じ。開きなおすと、小節のテンポは ♩=120 のまま
    const m = midiBytes(); let i = 22; const len = (m[18] << 24) | (m[19] << 16) | (m[20] << 8) | m[21], end = 22 + len;
    const tempos = []; let tick = 0;
    const vlq = () => { let v = 0; for (;;) { const c = m[i++]; v = (v << 7) | (c & 127); if (!(c & 128)) return v; } };
    while (i < end) { tick += vlq(); if (m[i] === 0xff) { const ty = m[i + 1]; i += 2; const l = vlq(); if (ty === 0x51) tempos.push([tick, (m[i] << 16) | (m[i + 1] << 8) | m[i + 2]]); i += l; } else i++; }
    const ppq = (m[12] << 8) | m[13];
    const midiSec = (tk) => { let s = 0, last = 0, us = 500000; for (const [t, u] of tempos) { if (t >= tk) break; s += (t - last) / ppq * us / 1e6; last = t; us = u; } return s + (tk - last) / ppq * us / 1e6; };
    const midiT = [5, 8, 10].map((k) => +midiSec(k * ppq * 4).toFixed(3)), playT = [5, 8, 10].map((k) => +absSec(barStart(k)).toFixed(3));
    const back = importMidi(m, 't.mid'); const backT = Object.values(back.tempos || {}).filter((v) => v !== 120).length;
    // ゆらさない
    loadSong(mk({ freeTempo: false })); const off = bars(); const offJ = eventList().filter((e) => e.fj).length;
    // パートに「ad lib」：そのパートだけ、音の時間が少しずれる（速さは変わらない。4小節まで）
    loadSong({ ...mk({}, [{ t: 0, x: 'ad lib' }]), tempoWords: {} }); const ev2 = eventList();
    const part = { bars: bars(), q: ev2.filter((e) => e.tr && e.tr.id === 'q' && e.fj).map((e) => barOf(e.t)), m: ev2.filter((e) => e.tr && e.tr.id === 'm' && e.fj).length };
    const san = [sanitizeSong(mk({ freeTempo: false })).freeTempo, sanitizeSong(mk({ freeTempo: 'x' })).freeTempo, sanitizeSong(mk({ freeTempo: true })).freeTempo];
    let tor = null;
    if (tori) {
      loadSong(JSON.parse(tori)); const fr = freeTempoBars(); const ks = Object.keys(fr).map(Number);
      const len0 = (k) => absSec(barStart(k + 1)) - absSec(barStart(k));
      const a = ks.map(len0); song.freeTempo = false; version++; const z = ks.map(len0);
      const other = [10, 100, 150].map((k) => { song.freeTempo = undefined; delete song.freeTempo; version++; const x = len0(k); song.freeTempo = false; version++; return Math.abs(x - len0(k)) < 1e-9; });
      tor = { bars: ks.map((k) => k + 1), ratio: a.map((x, j) => +(x / z[j]).toFixed(3)), other: other.every(Boolean) };
    }
    return { on, on2, off, jit, curOk, midiT, playT, backT, offJ, part, san, tor };
  }, tori);
  const R = r;
  const ratio = R.on.map((x, k) => x / R.off[k]);
  const ok = {
    'Free Tempo の所（3〜7小節目）だけ、速さがゆれる': ratio.slice(2, 7).some((x) => x > 1.02) && ratio.slice(2, 7).some((x) => x < 0.98) && [0, 1, 7, 8, 9].every((k) => Math.abs(ratio[k] - 1) < 1e-9),
    'ゆれは小さい（±15% まで）': ratio.every((x) => x > 0.85 && x < 1.15),
    'さいごの小節は少しゆっくり': ratio[6] > 1.04,
    '毎回同じゆれ方': JSON.stringify(R.on) === JSON.stringify(R.on2),
    '音の時間も 0〜25ミリ秒ずつ ずれる（ほかの所はずれない）': R.jit.in > 0.003 && R.jit.in <= 0.025 && R.jit.inMin >= 0 && R.jit.out === 0,
    '再生の位置（カーソル）も合う': R.curOk,
    'MIDI の書き出しも同じ時間': R.midiT.every((x, k) => Math.abs(x - R.playT[k]) < 0.002),
    'MIDI を開きなおしても、小節のテンポは変わらない': R.backT === 0,
    '「ゆらさない」：今までどおり（1小節 2.0秒・ずれなし）': R.off.every((x) => x === 2) && R.offJ === 0,
    'パートの「ad lib」：そのパートだけ 4小節まで音がずれる（速さは同じ）': R.part.bars.every((x) => x === 2) && R.part.m === 0 && R.part.q.length > 0 && Math.max(...R.part.q) === 3,
    '保存：false だけのこす': R.san[0] === false && R.san[1] === undefined && R.san[2] === undefined,
    '鳥之石楠船神：Free Style（195〜200小節目）だけ ゆれる': !R.tor || (R.tor.bars.length >= 3 && R.tor.bars[0] === 195 && R.tor.other && R.tor.ratio.some((x) => x !== 1)),
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
