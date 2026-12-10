// フェルマータ：どれかのパートにフェルマータ（音符・休符）があると、曲全体がそこで止まる。そのあと 0.3秒の間。
// 楽譜のカーソル（時刻→位置）・MIDI の書き出しも同じ時間。小節ごとに長さを変えられる
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const tori = process.env.SONG && fs.existsSync(process.env.SONG) ? fs.readFileSync(process.env.SONG, 'utf8') : null;
  const r = await p.evaluate((tori) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    // ♩=120・4/4・4小節。A：全音符（2小節目にフェルマータ）、B：4分音符ずっと、C：4小節目の休符にフェルマータ
    const mk = (extra = {}) => ({ v: 2, title: 't', bpm: 120, bars: 5, key: 0, meter: [4, 4], ...extra,
      tracks: [
        { id: 'a', type: 'melody', inst: 'flute', notes: [0, 1, 2, 3, 4].map((k) => ({ s: k * 192, l: 192, p: 72, ...(k === 1 ? { art: ['ferm'] } : {}) })) },
        { id: 'b', type: 'melody', inst: 'clarinet', notes: Array.from({ length: 20 }, (_, k) => ({ s: k * 48, l: 48, p: 64 })) },
        { id: 'c', type: 'melody', inst: 'horn', notes: [{ s: 3 * 192, l: 144, p: 60 }, { s: 4 * 192, l: 192, p: 60 }], restMarks: [{ t: 3 * 192 + 144, art: ['ferm'] }] },
      ] });
    const barSec = () => [0, 1, 2, 3, 4, 5].map((k) => +absSec(barStart(k)).toFixed(3));
    loadSong(mk());
    const base = barSec();
    // B の 3小節目の はじめの音（フェルマータのあと）がいつ鳴るか
    const bNote3 = +absSec(2 * 192).toFixed(3);
    // のばした音は、ブレスの前で切る
    const br = breathIn(192, 384);
    // 時刻 → 位置（カーソル）：行って帰ってくる
    let inv = 0; for (let s = 0; s < base[5]; s += 0.037) { const t = tickAtSec(s); inv = Math.max(inv, Math.abs(absSec(t) - s) > 0.002 && breathIn(t - 0.5, t + 0.5) === 0 ? 1 : 0); }
    // ブレスのあいだ、カーソルは止まる
    const stop = [tickAtSec(base[2] - 0.25), tickAtSec(base[2] - 0.05)];
    // MIDI：テンポの変化から、3小節目のはじまりの時刻を計算する
    const m = midiBytes(); let i = 14, len = (m[18] << 24) | (m[19] << 16) | (m[20] << 8) | m[21]; const end = 22 + len; i = 22;
    const tempos = []; let tick = 0, rs = 0;
    const vlq = () => { let v = 0; for (;;) { const c = m[i++]; v = (v << 7) | (c & 127); if (!(c & 128)) return v; } };
    while (i < end) { tick += vlq(); if (m[i] === 0xff) { const ty = m[i + 1]; i += 2; const l = vlq(); if (ty === 0x51) tempos.push([tick, (m[i] << 16) | (m[i + 1] << 8) | m[i + 2]]); i += l; } else i++; }
    const ppq = (m[12] << 8) | m[13];
    const midiSec = (tk) => { let s = 0, last = 0, us = 500000; for (const [t, u] of tempos) { if (t >= tk) break; s += (t - last) / ppq * us / 1e6; last = t; us = u; } return s + (tk - last) / ppq * us / 1e6; };
    const midi3 = +midiSec(2 * ppq * 4).toFixed(3), midi5 = +midiSec(4 * ppq * 4).toFixed(3);
    // 書き出した MIDI を開きなおしても、小節のテンポは ♩=120 のまま（フェルマータの おそいテンポを、小節のテンポにしない）
    const back = importMidi(m, 't.mid'); const backT = Object.values(back.tempos || {}).filter((v) => v !== 120).length;
    // 小節の設定：3倍／のばさない
    loadSong(mk({ fermata: { 1: 3 } })); const x3 = barSec();
    loadSong(mk({ fermata: { 1: 1, 3: 1 } })); const x1 = barSec();
    // ゆっくりの曲（♩=60）は 1.5倍
    loadSong(mk({ bpm: 60 })); const slow = barSec();
    // 保存：へんな値は消す
    const san = sanitizeSong(mk({ fermata: { 1: 2, 2: 9, x: 2 } })).fermata;
    // 鳥之石楠船神：2小節目のフェルマータで、全体がそろって止まる
    let tor = null;
    if (tori) {
      loadSong(JSON.parse(tori));
      const fb = fermataByBar();
      const keep = song.fermata; song.fermata = Object.fromEntries(Object.keys(fb).map((k) => [k, 1])); version++; const off = +absSec(barStart(2)).toFixed(3);
      song.fermata = keep; version++; const on = +absSec(barStart(2)).toFixed(3);
      tor = { bars: Object.keys(fb).map((k) => +k + 1), off, on };
    }
    return { base, bNote3, br, inv, stop, midi3, midi5, backT, x3, x1, slow, san, tor };
  }, tori);
  const near = (a, z) => Math.abs(a - z) < 0.01;
  const ok = {
    '2小節目のフェルマータ：全体が 1拍(0.5秒)＋間 0.3秒 だけ止まる（3小節目は 0.8秒おくれて 4.8秒から）': near(r.base[2], 2 + 2.8),
    'ほかのパート（B）の3小節目の音も、そのぶん待つ': near(r.bNote3, r.base[2]),
    '休符のフェルマータでも止まる（4小節目）': near(r.base[4] - r.base[3], 2.8),
    'のばした音は、間の前で切る（0.3秒）': near(r.br, 0.3),
    'カーソル：時刻→位置が正しい／間のあいだは止まる': r.inv === 0 && r.stop[0] === r.stop[1] && r.stop[0] === 384,
    'MIDI の書き出しも同じ時間': near(r.midi3, r.base[2]) && near(r.midi5, r.base[4]),
    'MIDI を開きなおしても、小節のテンポは そのまま': r.backT === 0,
    '小節の設定で 3倍／のばさない': near(r.x3[2] - r.x3[1], 2 + 0.5 * 2 + 0.3) && near(r.x1[2] - r.x1[1], 2) && near(r.x1[4] - r.x1[3], 2),
    'ゆっくりの曲（♩=60）は 1.5倍': near(r.slow[2] - r.slow[1], 4 + 0.5 + 0.3),
    '保存：へんな値は消す': JSON.stringify(r.san) === '{"1":2}',
    '鳥之石楠船神：2小節目で全体が止まり、3小節目がおくれて始まる': !r.tor || (r.tor.bars.includes(2) && r.tor.on - r.tor.off > 0.5),
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
