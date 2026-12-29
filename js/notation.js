'use strict';
/* ============================================================
   楽譜（五線譜）エンジン
   打ち込んだ音（ノート）を清書した五線譜（SVG）にします。
   - 調号・臨時記号（前後の流れで ♯/♭ を決める）・連桁（かたむき付き）・タイ・3連符
   - アーティキュレーション・強弱記号・クレッシェンド・スラー・フェルマータ
   - くり返し記号・1番/2番かっこ・弱起・大譜表・打楽器譜・移調楽器・歌詞・階名
   - 楽譜の上で編集するための「位置の地図」（layout）も作ります
   時間の単位：4分音符 = 48 ティック
   ============================================================ */
const Notation = (() => {
  const FONT = `"Noto Music","Bravura","Segoe UI Symbol","Apple Symbols","Noto Sans Symbols 2",serif`;
  const SP = 8; // 五線の間隔
  const NOTE_COLS = { red: '#e03131', blue: '#1971c2', green: '#2f9e44', orange: '#e8590c', purple: '#7048e8' }; // 音符の色
  const LYR_GAP = 14; // 歌詞の行（1番・2番・3番）の間隔
  // 楽譜フォント Bravura の形（js/glyphs.js）で記号を描く
  const G = (name, x, y, attrs = '', sp = SP) => Glyphs.svg(name, +x.toFixed(2), +y.toFixed(2), sp, attrs || 'fill="#111"');
  const GW = (name, sp = SP) => (Glyphs.g[name] ? Glyphs.g[name].w : 1) * sp;
  // 記号の形をえらぶ：'jazz'＝手書き風（Petaluma。js/glyphs_jazz.js を読みこんであるときだけ）。ほかは今までどおり Bravura
  const G_BASE = Glyphs.g;
  let G_JAZZ = null, fontDepth = 0;
  const jazzOn = (opts) => !!opts && opts.musicFont === 'jazz' && typeof GlyphsJazz !== 'undefined';
  const useFont = (jazz) => { Glyphs.g = jazz ? G_JAZZ || (G_JAZZ = { ...G_BASE, ...GlyphsJazz.g }) : G_BASE; };
  const JAZZ_TEXT = "'Sora Jazz',";
  // 五線の上に書く記号（装飾記号・弓）。'ferm' はべつに書く
  const ABOVE_ART = new Set(['tr', 'prall', 'mord', 'turn', 'iturn', 'upb', 'dnb', 'ferm', 'harm', 'open', 'stop', 'snap', 'smSu', 'smHa', 'smU', 'smSuri']);
  // 三味線の奏法（文化譜の書き方）：スクイ＝ス、ハジキ＝ハ、ウチ＝ウ、スリ＝スリ
  const SM_ART = { smSu: 'ス', smHa: 'ハ', smU: 'ウ', smSuri: 'スリ' };
  const SM_FING = { 1: 'Ⅰ', 2: 'Ⅱ', 3: 'Ⅲ', 4: 'Ⅳ' };
  const SM_FONT = "'Hiragino Sans','Yu Gothic','Noto Sans JP',sans-serif";
  const ORN_G = { tr: 'ornamentTrill', prall: 'ornamentShortTrill', mord: 'ornamentMordent', turn: 'ornamentTurn', iturn: 'ornamentTurnInverted', upb: 'stringsUpBow', dnb: 'stringsDownBow' };
  // 字体にない記号は、図形で描く（ハーモニクスの○・ホルンのオープン○・ストップ＋・スナップピチカート）
  const SHAPE_ART = {
    harm: (x, y) => `<circle cx="${x}" cy="${y - 3}" r="2.6" fill="none" stroke="#111" stroke-width="1"/>`,
    open: (x, y) => `<circle cx="${x}" cy="${y - 3.5}" r="3.2" fill="none" stroke="#111" stroke-width="1.1"/>`,
    stop: (x, y) => `<path d="M${x - 3.6} ${y - 3.5}H${x + 3.6}M${x} ${y - 7.1}V${y + 0.1}" stroke="#111" stroke-width="1.3"/>`,
    snap: (x, y) => `<circle cx="${x}" cy="${y - 3.5}" r="3.2" fill="none" stroke="#111" stroke-width="1"/><path d="M${x} ${y - 3.5}V${y - 9}" stroke="#111" stroke-width="1"/>`,
  };
  for (const k of ['smSu', 'smHa', 'smU', 'smSuri']) SHAPE_ART[k] = (x, y) => `<text x="${x}" y="${y}" font-size="${k === 'smSuri' ? 8.5 : 10}" font-weight="700" text-anchor="middle" fill="#111" font-family="${SM_FONT}" class="smart">${SM_ART[k]}</text>`;
  const grOf = (g) => (g == null ? [] : Array.isArray(g) ? g : [g]);
  // 弦の開放の音（低い弦から）
  const TUNING = { guitar: [40, 45, 50, 55, 59, 64], ukulele: [67, 60, 64, 69], bass: [28, 33, 38, 43] };
  // 和音のそれぞれの音を、どの弦の何フレットで弾くか（手の位置 pos の近くを、えらぶ）
  //   fix：{ 音の高さ: 弦 }（自分でえらんだ弦。その弦で弾く）
  function fretsFor(pitches, tun, pos, fix) {
    // 和音ぜんぶで、いちばん弾きやすい組み合わせをさがす（開放弦は楽、手のはばは4フレットまで、手の位置の近く）
    const ps = pitches.slice().sort((a, b) => b - a).slice(0, tun.length);
    const fx = (p) => (fix && fix[p] != null && fix[p] < tun.length && p - tun[fix[p]] >= 0 && p - tun[fix[p]] <= 24 ? fix[p] : null);
    let best = null;
    const pick = [];
    const go = (i, used) => {
      if (i === ps.length) {
        const fr = pick.map((q) => q.f).filter((f) => f > 0);
        const span = fr.length ? Math.max(...fr) - Math.min(...fr) : 0;
        if (span > 4 && !fix) return;
        const low = tun.length === 3 ? 0.6 : 0; // 三味線（3本の糸）：高い音は、上の糸の低い勘所で
        const cost = pick.reduce((a, q) => a + (q.f === 0 ? 0 : 1 + Math.abs(q.f - pos) * 0.8 + Math.max(0, q.f - 7) * 0.3 + q.f * low), 0) + span * 0.3;
        if (!best || cost < best.cost) best = { cost, list: pick.slice() };
        return;
      }
      const want = fx(ps[i]);
      tun.forEach((o, si) => {
        if (used & (1 << si)) return;
        if (want != null && si !== want) return;
        const f = ps[i] - o;
        if (f < 0 || f > (want != null ? 24 : 20)) return;
        pick.push({ si, f });
        go(i + 1, used | (1 << si));
        pick.pop();
      });
    };
    go(0, 0);
    if (best) return best.list;
    // 弾けない組み合わせ（はばが広い）は、1音ずつ近い所
    const used = new Set();
    const out = [];
    for (const p of ps) {
      let b2 = null;
      const want = fx(p);
      tun.forEach((o, si) => { const f = p - o; if (used.has(si) || f < 0 || f > 24 || (want != null && si !== want)) return; const c = Math.abs(f - pos) + (f > 20 ? 9 : 0); if (!b2 || c < b2.c) b2 = { si, f, c }; });
      if (b2) { used.add(b2.si); out.push({ si: b2.si, f: b2.f }); }
    }
    return out;
  }
  // パートの音ぜんぶの弦とフレット（TAB譜と同じえらび方）→ Map「はじまり:高さ」→ { si, f }（書き出し用）
  function tabFrets(notes, tun, bars, geo, meter) {
    const out = new Map();
    let handPos = 2;
    for (const ev of buildEvents(notes, bars, geo, null, meter).flat()) {
      if (ev.rest || !ev.first) continue;
      const fr = fretsFor(ev.pitches, tun, handPos, ev.strs);
      const nz = fr.filter((q) => q.f > 0);
      if (nz.length) handPos = nz.reduce((a, q) => a + q.f, 0) / nz.length;
      for (const q of fr) out.set(ev.src + ':' + (tun[q.si] + q.f), q);
    }
    return out;
  }
  // ギターのコード図（shape：{ f: 6本の弦のフレット（-1＝弾かない）, base: いちばん上のフレット }）。x,y＝図の左上
  const DIAG_H = 48;
  function diagramSvg(x, y, shape) {
    const ns = shape.f.length; // 弦の数（ギター6・ウクレレ4）
    const gw = ns <= 4 ? 6 : 5;
    const gh = 6.5;
    const W = gw * (ns - 1);
    const o = [];
    const top = y + 7;
    for (let i = 0; i < ns; i++) o.push(`<line x1="${x + i * gw}" x2="${x + i * gw}" y1="${top}" y2="${top + gh * 4}" stroke="#222" stroke-width="0.6"/>`);
    for (let j = 0; j <= 4; j++) o.push(`<line x1="${x}" x2="${x + W}" y1="${top + j * gh}" y2="${top + j * gh}" stroke="#222" stroke-width="${j === 0 && shape.base === 1 ? 2 : 0.6}"/>`);
    if (shape.base > 1) o.push(`<text x="${x - 2}" y="${top + gh * 0.8}" font-size="6.5" text-anchor="end" fill="#222">${shape.base}fr</text>`);
    shape.f.forEach((f, i) => {
      const cx = x + i * gw;
      if (f < 0) o.push(`<text x="${cx}" y="${top - 1.5}" font-size="6" text-anchor="middle" fill="#222">×</text>`);
      else if (f === 0) o.push(`<circle cx="${cx}" cy="${top - 3}" r="1.6" fill="none" stroke="#222" stroke-width="0.6"/>`);
      else o.push(`<circle cx="${cx}" cy="${top + (f - shape.base + 0.5) * gh}" r="2.1" fill="#111"/>`);
    });
    return `<g class="cdiag">${o.join('')}</g>`;
  }
  // 運指・勘所の印（音符の下）。k：'kk'（工工四の字）・'num'（指番号と弦）・'dia'（指板の図）。ms：その音の印（和音なら2つ以上）
  // 三味線の文化譜の字（fboard.js の bunkaLabel と同じ。楽譜を書く worker でも使えるように、ここにも置く）
  function bunkaLbl(f) { const B = ['0', '1', '2', '3', '#', '4', '5', '6', '7', '8', '9', '♭']; const o = Math.floor(f / 12), l = B[f % 12]; return o === 0 || !/\d/.test(l) ? l : String(o * 10 + +l); }
  const RMN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
  function fbSvg(k, x, y, ms) {
    const SER = "'Hiragino Mincho ProN','Yu Mincho','YuMincho','Noto Serif JP',serif";
    if (k === 'kk') {
      const t = ms.map((m) => m.t).join('');
      const n = [...t.replace(/[♯♭]/g, '')].length;
      const fs = n >= 3 ? 9.5 : n === 2 ? 11 : 13.5;
      return `<text x="${x.toFixed(1)}" y="${(y + 14).toFixed(1)}" font-size="${fs}" text-anchor="middle" fill="#111" font-family="${SER}" class="kk">${t.replace(/[&<]/g, '')}</text>`;
    }
    if (k === 'num') {
      const fs = ms.map((m) => (m.t ? m.t : m.f == null ? '–' : String(m.f))).join(' ');
      const ss = ms.map((m) => (m.name || '') + (m.pos > 1 && m.f != null ? ' ' + (RMN[m.pos] || m.pos) : '')).join(' ');
      return `<g class="fbn"><text x="${x.toFixed(1)}" y="${(y + 10).toFixed(1)}" font-size="10.5" font-weight="700" text-anchor="middle" fill="#111">${fs}</text><text x="${x.toFixed(1)}" y="${(y + 21).toFixed(1)}" font-size="8.5" text-anchor="middle" fill="#555">${ss}</text></g>`;
    }
    // 指板の図：たての線が弦（左が低い弦）、上の太い線が上駒。横の色の線＝指の場所にはったシール（第1ポジション）
    // 黒丸＝押さえる所（数字は指）、白丸＝開放弦。高いポジションは、右の「かっこ」が手の場所、ローマ数字がポジション
    const m0 = ms.find((m) => m.n) || ms[0];
    const n = (m0 && m0.n) || 4;
    const gw = 6.2;
    const W = gw * (n - 1);
    const x0 = x - W / 2;
    const top = y + 7;
    const len = 44;
    const semis = (m0 && m0.span) || 9; // 見せる長さ（半音いくつぶん）。パートに高い音があるほど、つめて書く
    const step = len / semis;
    const yOf = (off) => top + off * step - step / 2;
    const o = [];
    const tape = (m0 && m0.tape) || [];
    for (const tp of tape) o.push(`<line x1="${(x0 - 1.2).toFixed(1)}" x2="${(x0 + W + 1.2).toFixed(1)}" y1="${yOf(tp).toFixed(1)}" y2="${yOf(tp).toFixed(1)}" stroke="#e0913a" stroke-width="1.1" opacity="0.85" class="tape"/>`);
    for (let i = 0; i < n; i++) o.push(`<line x1="${(x0 + i * gw).toFixed(1)}" x2="${(x0 + i * gw).toFixed(1)}" y1="${top}" y2="${top + len}" stroke="#444" stroke-width="0.55"/>`);
    o.push(`<line x1="${(x0 - 0.6).toFixed(1)}" x2="${(x0 + W + 0.6).toFixed(1)}" y1="${top}" y2="${top}" stroke="#111" stroke-width="1.6"/>`);
    const hp = ms.find((m) => m.pos > 1 && m.f != null);
    if (hp) {
      // 手の場所（1の指〜4の指）と、ポジションの数字
      const bx = x0 + W + 2.6, y1 = yOf(hp.base) - step * 0.4, y2 = yOf(hp.top) + step * 0.4;
      o.push(`<path d="M${(bx - 1.2).toFixed(1)} ${y1.toFixed(1)} h1.2 V${y2.toFixed(1)} h-1.2" fill="none" stroke="#1d4ed8" stroke-width="0.7" class="posbr"/>`);
      o.push(`<text x="${(bx + 1.4).toFixed(1)}" y="${((y1 + y2) / 2 + 2.3).toFixed(1)}" font-size="6.5" font-weight="700" fill="#1d4ed8" class="posno">${RMN[hp.pos] || hp.pos}</text>`);
    }
    for (const m of ms) {
      if (m.t || m.s == null) continue;
      const cx = (x0 + m.s * gw).toFixed(1);
      if (m.off === 0) o.push(`<circle cx="${cx}" cy="${top - 3}" r="1.7" fill="#fff" stroke="#111" stroke-width="0.7"/>`);
      else if (m.off < semis) {
        const cy = yOf(m.off).toFixed(1);
        o.push(`<circle cx="${cx}" cy="${cy}" r="2.6" fill="#111"/>`);
        if (m.f != null) o.push(`<text x="${(+cx - 3.6).toFixed(1)}" y="${(+cy + 2.6).toFixed(1)}" font-size="7.5" text-anchor="end" fill="#111">${m.f}</text>`);
      } else o.push(`<text x="${cx}" y="${top + len - 2}" font-size="7" text-anchor="middle" fill="#111">↑</text>`);
    }
    return `<g class="fbd">${o.join('')}</g>`;
  }
  const CLEF_BASE = { percC: 30, treble: 30, treble8: 23, alto: 24, tenor: 22, bass: 18, c1: 28, c2: 26, c5: 20 }; // tenor＝ハ音記号が第4線（テノール記号）
  // そのほかの位置のハ音記号：c1＝第1線（ソプラノ記号）・c2＝第2線（メゾソプラノ記号）・c5＝第5線（バリトン記号）。数は、記号を書く高さと、MusicXML の line
  const C_CLEF = { alto: [4, 3], tenor: [6, 4], c1: [0, 1], c2: [2, 2], c5: [8, 5] };
  const ACC_G = { 1: 'accidentalSharp', '-1': 'accidentalFlat', 0: 'accidentalNatural', 2: 'accidentalDoubleSharp', '-2': 'accidentalDoubleFlat' };
  const DYN_G = { p: 'dynamicPiano', m: 'dynamicMezzo', f: 'dynamicForte', s: 'dynamicSforzando', z: 'dynamicZ', r: 'dynamicRinforzando' };
  const headName = (base, shape) => (shape === 1 ? 'noteheadXBlack' : shape === 2 ? 'noteheadCircleX' : base >= 192 ? 'noteheadWhole' : base >= 96 ? 'noteheadHalf' : 'noteheadBlack');
  const KEYSIG = { 0: 0, 7: 1, 2: 2, 9: 3, 4: 4, 11: 5, 6: 6, 5: -1, 10: -2, 3: -3, 8: -4, 1: -5 };
  const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6];
  const FLAT_ORDER = [6, 2, 5, 1, 4, 0, 3];
  const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
  const ACC_CH = { 1: '♯', '-1': '♭', 0: '♮', 2: '𝄪', '-2': '𝄫' };
  const TYPE_NAME = { 192: 'whole', 96: 'half', 48: 'quarter', 24: 'eighth', 12: '16th', 6: '32nd' };
  const VALUES = [
    [192, 192, 0, 0], [144, 96, 1, 0], [96, 96, 0, 0], [72, 48, 1, 0], [48, 48, 0, 0],
    [36, 24, 1, 0], [24, 24, 0, 0], [18, 12, 1, 0], [12, 12, 0, 0], [6, 6, 0, 0],
    [32, 48, 0, 1], [16, 24, 0, 1], [8, 12, 0, 1],
  ];
  // 打楽器の五線上の位置（0＝第1線）と符頭
  const DRUM_POS = {
    kick: [1, 'n'], kick808: [1, 'n'], odaiko: [1, 'n'], chodaiko: [1, 'n'], taiko: [1, 'n'],
    tomL: [3, 'n'], okedo: [3, 'n'], tomE: [3, 'n'], congaL: [3, 'n'], bongoL: [3, 'n'],
    snare: [5, 'n'], kodaiko: [5, 'n'], snareE: [5, 'n'], shime: [5, 'n'], roll: [5, 'n'],
    tomH: [6, 'n'], congaH: [6, 'n'], congaM: [6, 'x'], bongoH: [6, 'n'], otsuzumi: [6, 'n'], kotsuzumi: [6, 'n'],
    clap: [4, 'x'], clapE: [4, 'x'], fuchi: [5, 'x'], hyoshigi: [7, 'x'], clave: [7, 'x'], castanet: [7, 'x'], woodH: [8, 'n'], woodL: [7, 'n'],
    hihat: [9, 'x'], hihatE: [9, 'x'], ohat: [9, 'o'], ohatE: [9, 'o'], ride: [8, 'x'], crash: [10, 'x'], crashE: [10, 'x'], awase: [10, 'x'], cymbal: [10, 'x'], susCym: [10, 'x'], cymRoll: [10, 'x'],
    tamb: [7, 'x'], maracas: [8, 'x'], shaker: [8, 'x'], guiro: [7, 'x'], cowbell: [7, 'x'], agogoH: [9, 'n'], agogoL: [8, 'n'],
    triangle: [10, 'x'], triMute: [10, 'x'], suzu: [9, 'x'], kane: [9, 'x'], gong: [10, 'x'], tamtam: [10, 'x'],
    kick2: [1, 'n'], kickE2: [1, 'n'], kickE3: [1, 'n'], tomL2: [3, 'n'], tomE2: [3, 'n'], tomLE3: [3, 'n'], snare2: [5, 'n'], snareE2: [5, 'n'], snareE3: [5, 'n'], tomH2: [6, 'n'], tomHE3: [6, 'n'], clapE2: [4, 'x'], clapE3: [4, 'x'],
    hihat2: [9, 'x'], hihatE2: [9, 'x'], hihatE3: [9, 'x'], ohat2: [9, 'o'], ohatE2: [9, 'o'], ohatE3: [9, 'o'], ride2: [8, 'x'], crash2: [10, 'x'], crashE2: [10, 'x'], crashE3: [10, 'x'],
    tom1: [8, 'n'], tom2: [6, 'n'], tom3: [4, 'n'], tom4: [2, 'n'], // タム4つ（高い順に、線の上に）
    tb1: [0, 'n'], tb2: [2, 'n'], tb3: [4, 'n'], tb4: [6, 'n'], tb5: [8, 'n'], belltree: [10, 'x'], windchime: [10, 'x'], whip: [7, 'x'], vibraslap: [8, 'x'], rainstick: [7, 'n'], ribbon: [9, 'x'], naruko: [6, 'n'],
  };

  // 変ホ短調（E♭m）は♭6つ（平行調の G♭ 長調）。KEYSIG の F♯ 長調（♯6）を使わない
  const keyCount = (key, minor, fl) => { const pc = (((minor ? key + 3 : key) % 12) + 12) % 12; return (minor || fl) && pc === 6 ? -6 : KEYSIG[pc]; }; // fl＝変ト長調（♭6つ）で書く
  // 連桁のまとまり（何番目のまとまりか）。8分の拍子は、3/8＝3つ、5/8＝3＋2、7/8＝2＋2＋3、4/8＝2＋2 でまとめる（ほかは拍ごと）
  const BEAM_8 = { 2: [2], 3: [3], 4: [2, 2], 5: [3, 2], 7: [2, 2, 3], 8: [3, 3, 2], 10: [3, 3, 2, 2], 11: [3, 3, 3, 2] };
  // 足した拍子（2/4+3/8 など）：'2/4+3/8' → [[2,4],[3,8]]。小節の長さ m と合わないときは null
  const addParts = (str, m) => {
    if (typeof str !== 'string' || !/^\d{1,2}\/\d{1,2}(\+\d{1,2}\/\d{1,2})+$/.test(str)) return null;
    const ps = str.split('+').map((x) => x.split('/').map(Number));
    if (ps.some(([n, d]) => !n || ![1, 2, 4, 8, 16].includes(d))) return null;
    return m && ps.reduce((a, [n, d]) => a + (n * 192) / d, 0) === (m[0] * 192) / m[1] ? ps : null;
  };
  // 足した拍子のまとまり（tick）：2/4＝4分×2、3/8＝付点4分×1、5/8＝3＋2 … → 2/4+3/8 は [48, 48, 72]（8分で 2＋2＋3）
  const addGroups = (ps) => ps.flatMap(([n, d]) => (d === 8 && n % 3 === 0 ? Array(n / 3).fill(72) : d === 8 && BEAM_8[n] ? BEAM_8[n].map((k) => k * 24) : Array(n).fill(192 / d)));
  // れんこうのまとめ方：'2+3'（5/8 を 8分音符 2つ＋3つ）→ [48, 72]。拍子と合わないときは null
  const beamGrpOf = (str, m) => {
    if (typeof str !== 'string' || !/^[1-9](\+[1-9]){1,7}$/.test(str) || !m) return null;
    const ks = str.split('+').map(Number);
    return ks.reduce((a, k) => a + k, 0) === m[0] ? ks.map((k) => (k * 192) / m[1]) : null;
  };
  const beamIdxOf = (pos, meter, grp) => {
    if (grp) { let acc = 0; for (let i = 0; i < grp.length; i++) { acc += grp[i]; if (pos < acc) return i; } return grp.length; }
    const g = meter && meter[1] === 8 && BEAM_8[meter[0]];
    if (!g) return Math.floor(pos / beatOf(meter));
    let acc = 0;
    for (let i = 0; i < g.length; i++) { acc += g[i] * 24; if (pos < acc) return i; }
    return g.length;
  };
  // 調が変わるときの打ち消しの♮の数（前の調の♯・♭のうち、新しい調にないもの）と、場所の幅
  const kcCancel = (ok, nk) => (!ok ? 0 : !nk || Math.sign(ok) !== Math.sign(nk) ? Math.abs(ok) : Math.max(0, Math.abs(ok) - Math.abs(nk)));
  const kcW = (ok, nk) => { const c = kcCancel(ok, nk); return Math.max(1, c + Math.abs(nk)) * 8.5 + 6 + (c && nk ? 3 : 0); };
  const beatOf = (meter) => (meter[1] === 8 && meter[0] % 3 === 0 && meter[0] > 3 ? 72 : 192 / meter[1]);
  function keyAccOf(kc) {
    const a = [0, 0, 0, 0, 0, 0, 0];
    if (kc > 0) for (let i = 0; i < kc; i++) a[SHARP_ORDER[i]] = 1;
    if (kc < 0) for (let i = 0; i < -kc; i++) a[FLAT_ORDER[i]] = -1;
    return a;
  }
  // 音の高さ → 音名（letter 0=C..6=B）と臨時記号。pref: +1=♯で書きたい, -1=♭で書きたい, 0=調に合わせる
  let MINOR = false; // いま書いている曲が短調か（render / musicXML でセット）
  function spellPref(midi, kc, pref) {
    const pc = ((midi % 12) + 12) % 12;
    const keyAcc = keyAccOf(kc);
    // 調の中の音ならそのまま
    for (let l = 0; l < 7; l++) if ((LETTER_PC[l] + keyAcc[l] + 12) % 12 === pc) return mk(midi, l, keyAcc[l]);
    // 短調の「導音」（第7音を半音上げた音）と、上げた第6音は、調の音を半音上げて書く（ニ短調の C♯ を D♭ にしない）
    if (MINOR && !pref) {
      const mt = ((((kc * 7) % 12) + 12) % 12 + 9) % 12; // 短調の主音
      if (pc === (mt + 11) % 12 || pc === (mt + 9) % 12) {
        for (let l = 0; l < 7; l++) if ((LETTER_PC[l] + keyAcc[l] + 1 + 12) % 12 === pc) return mk(midi, l, keyAcc[l] + 1);
      }
    }
    // 調の主音からの距離で、よく使う書き方に（♭3・♭6・♭7 は♭、♯1・♯4 は♯）
    let want = pref || (kc < 0 ? -1 : 1);
    if (!pref) {
      const tonic = MINOR ? ((((kc * 7) % 12) + 12) % 12 + 9) % 12 : (((kc * 7) % 12) + 12) % 12;
      const rel = (pc - tonic + 12) % 12;
      if (MINOR ? rel === 1 : [3, 8, 10].includes(rel)) want = -1;
      else if (rel === 6 || (!MINOR && rel === 1)) want = 1;
    }
    // pref（J で決めた書き方）があれば、白い鍵盤の音でも ♭・♯ で書く（シ→ド♭、ミ→ファ♭、ド→シ♯、ファ→ミ♯）
    for (const acc of pref ? [pref, 0, -pref] : [0, want, -want]) {
      for (let l = 0; l < 7; l++) if ((LETTER_PC[l] + acc + 12) % 12 === pc) return mk(midi, l, acc);
    }
    return mk(midi, 0, 0);
  }
  function mk(midi, letter, acc) {
    const oct = Math.floor((midi - acc - LETTER_PC[letter]) / 12) - 1;
    return { letter, acc, oct, dn: oct * 7 + letter, step: 'CDEFGAB'[letter] };
  }
  const spell = (midi, kc) => spellPref(midi, kc, 0);
  // 読みこんだ楽譜の ♯・♭ の書き方（a＝♯・♭の数。2＝ダブルシャープ、−2＝ダブルフラット）で書く。書けないときは null
  function spellExact(midi, a) {
    if (a == null || a < -2 || a > 2) return null;
    const l = LETTER_PC.indexOf((((midi - a) % 12) + 12) % 12);
    return l < 0 ? null : mk(midi, l, a);
  }
  const pcOf = (m) => ((m % 12) + 12) % 12;
  const spellEv = (ev, m, kc) => (ev && ev.sps && spellExact(m, ev.sps[pcOf(m)])) || spell(m, kc); // 音符のまとまり（ev）の音
  // 鳴る音の書き方（sa）→ 移調して書く音の ♯・♭ の数（d＝移調の半音の数）。高さが変わった音（sa の高さとちがう）は null
  function wsaOf(n, d) {
    if (!n.sa || n.sa[0] !== n.p) return null;
    const cl = LETTER_PC.indexOf(pcOf(n.p - n.sa[1]));
    if (cl < 0) return null;
    const wl = (((cl + Math.round((d * 7) / 12)) % 7) + 7) % 7;
    let a = pcOf(n.p + d - LETTER_PC[wl]); if (a > 6) a -= 12;
    return a >= -2 && a <= 2 ? a : null;
  }
  const spellN = (n, kc) => (n.wsa != null && spellExact(n.p, n.wsa)) || spell(n.p, kc); // 1つの音
  // メロディの中の臨時記号：前後の音との音程が「2度・3度…」として正しく読める書き方をえらぶ
  // （F♯→E は2度、G♭→E は減3度なので F♯。G→G♭→F のような下がる半音階は♭）
  function spellLine(m, kc, prevP, nextP) {
    const def = spellPref(m, kc, 0);
    const up = spellPref(m, kc, 1);
    const dn = spellPref(m, kc, -1);
    if (up.letter === dn.letter && up.acc === dn.acc) return def;
    if (def.acc === 0 || ((LETTER_PC[def.letter] + keyAccOf(kc)[def.letter] + 12) % 12 === ((m % 12) + 12) % 12)) return def; // 調の中の音
    const OK = { 0: [0], 1: [1, 2], 2: [3, 4], 3: [5, 6], 4: [6, 7], 5: [8, 9], 6: [10, 11] };
    const good = (c, o) => {
      if (o == null) return 0;
      const so = spell(o, kc);
      const semis = Math.abs(m - o);
      const lets = Math.abs(c.dn - so.dn);
      if (lets > 6 || semis > 11) return 0;
      return (OK[lets] || []).includes(semis) ? 1 : -1;
    };
    const sc = (c) => good(c, nextP) * 2 + good(c, prevP);
    const a = sc(up);
    const z = sc(dn);
    if (a === z) return def;
    return a > z ? up : dn;
  }
  // 音部記号を自動でえらぶ：加線がいちばん少ないもの。テノールのパートは「ト音記号の8つ下」
  function autoClef(notes, name) {
    if (!notes.length) return 'treble';
    if (/テノール|テナー|tenor/i.test(name || '') && !/サックス|sax|トロンボーン|trombone|チューバ|tuba/i.test(name || '')) return 'treble8';
    const ledg = (base) => notes.reduce((a, n) => { const pos = Math.round(((n.p - base) * 7) / 12); return a + Math.max(0, pos - 9) + Math.max(0, -1 - pos); }, 0);
    // 第1線（ト音：ミ4=64、ヘ音：ソ2=43）からの、だいたいの線の位置
    const t = ledg(64);
    const bs = ledg(43);
    return bs < t * 0.8 ? 'bass' : 'treble';
  }

  // 長さを読みやすい音符の組み合わせに分ける（拍や小節のまん中をかくさない）
  function decompose(pos, len, beat, barTicks, meter, rest) {
    const out = [];
    const mid = meter[0] === 4 && meter[1] === 4 ? 96 : 0;
    let guard = 0;
    const compound = [36, 72, 144].includes(beat); // 6/8 などの複合拍子（1拍＝付点）
    while (len > 0 && guard++ < 64) {
      let chosen = null;
      // 3連符の位置・長さ（6でわりきれない）なら、まず3連符でさがす（16分＋32分…のように書かない）
      const trip = len % 6 !== 0 || pos % 6 !== 0;
      for (const pass of trip ? [1, 0] : [0]) {
        for (const v of VALUES) {
          if (pass && !v[3]) continue;
          // 休符：拍の頭以外からは付点にしない・拍をまたがない（2拍目からの付点2分休符 → 4分休符＋2分休符）
          if (rest && !compound && v[2] && pos % (v[1] * 2) !== 0) continue;
          if (rest && !compound && v[0] > (beat || 48) && pos % Math.min(v[0], 96) !== 0) continue;
          if (rest && compound && pos % beat !== 0 && (pos % beat) + v[0] > beat) continue; // 6/8 の休符は拍をまたがない
          if (v[0] > len) continue;
          // 6/8 などで、拍の中の「8分＋4分」（♪♩）は、4分音符のまま書く（拍のおわりまで）
          const fillBeat = compound && !rest && !v[2] && (pos % beat) + v[0] === beat;
          if (v[3]) { if (pos % (v[0] / 2) !== 0) continue; } else if (!fillBeat && (compound ? (pos % beat) % Math.min(v[0], beat) !== 0 : pos % Math.min(v[1], beat) !== 0)) continue;
          // 拍のとちゅうから始まる音は、次の拍の頭をまたがない（付点8分＋16分ではなく、8分＋8分のタイ）
          if (!compound && !v[3] && beat && pos % beat !== 0 && pos + v[0] > (Math.floor(pos / beat) + 1) * beat) continue;
          // 4/4拍子では、小節の頭から始まる音・2分音符以上で拍の頭から始まる音以外は、まん中（3拍目）をまたがない
          if (mid && pos < mid && pos + v[0] > mid && pos !== 0 && !(v[1] >= 96 && pos % 48 === 0)) continue;
          chosen = v;
          break;
        }
        if (chosen) break;
      }
      if (!chosen) chosen = [len, 6, 0, 0];
      out.push({ pos, len: chosen[0], base: chosen[1], dot: chosen[2], trip: chosen[3] });
      pos += chosen[0];
      len -= chosen[0];
    }
    return out;
  }

  // ノートの列 → 小節ごとの「音符/休符」（タイ・歌詞・アーティキュレーションつき）
  // geo（{ starts, meters }）を barTicks の代わりにわたすと、小節ごとに拍子を変えられます
  function geoOf(bars, barTicks, meter) {
    if (barTicks && typeof barTicks === 'object') return barTicks;
    return { starts: Array.from({ length: bars + 1 }, (_, i) => i * barTicks), meters: Array(bars).fill(meter || [4, 4]) };
  }
  function barIndex(starts, bars, t) {
    let lo = 0;
    let hi = bars - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= t) lo = mid; else hi = mid - 1; }
    return lo;
  }
  // 5連符・7連符など（音符の tup: [何連符, 何こ分, 何番目, もとの音符の長さ]）：まとまりごとの「はじまり・長さ」を出す
  //   位置の数字（s・l）は今までどおり整数。まとまりの中の正しい位置は、ここで計算する
  const TUP_W = [6, 12, 24, 48, 96];
  function tupGroupsOf(notes) {
    const list = notes.filter((n) => Array.isArray(n.tup) && n.tup[0] >= 2 && n.tup[1] >= 1);
    if (!list.length) return null;
    list.sort((x, y) => x.s - y.s);
    const groups = [];
    const of = new Map();
    for (const n of list) {
      const [N, M] = n.tup;
      let w = n.tup[3];
      if (!TUP_W.includes(w)) { const want = (n.l * N) / M; w = TUP_W.reduce((q, v) => (Math.abs(v - want) < Math.abs(q - want) ? v : q), 6); }
      const span = M * w;
      let g = null;
      if (n.tup[2] != null) { const gs = Math.round(n.s - (n.tup[2] * span) / N); g = groups.find((q) => q.n === N && q.span === span && Math.abs(q.s - gs) <= 1 && (q.v || 1) === (n.v || 1) && (q.st || 0) === (n.st || 0)); if (!g) { g = { s: gs, span, n: N, m: M, w, v: n.v, st: n.st }; groups.push(g); } }
      else { g = groups.find((q) => q.n === N && q.span === span && n.s >= q.s && n.s < q.s + q.span - 1 && (q.v || 1) === (n.v || 1) && (q.st || 0) === (n.st || 0)); if (!g) { g = { s: n.s, span, n: N, m: M, w, v: n.v, st: n.st }; groups.push(g); } }
      const k = n.tup[2] != null ? n.tup[2] : Math.round(((n.s - g.s) * N) / span);
      const u = Math.max(1, Math.round((n.l * N) / span));
      of.set(n, { g, k, u, s: g.s + (k * span) / N, l: (u * span) / N });
    }
    return { groups, of };
  }
  function buildEvents(notes, bars, barTicks, beat, meter) {
    const geo = geoOf(bars, barTicks, meter);
    const bst = geo.starts;
    const total = bst[bars];
    const groups = new Map();
    for (const n of notes) {
      if (n.s >= total || n.s < 0) continue;
      if (!groups.has(n.s)) groups.set(n.s, []);
      groups.get(n.s).push(n);
    }
    const starts = [...groups.keys()].sort((a, b) => a - b);
    const tupI = tupGroupsOf(notes);
    const tupL = tupI ? tupI.groups.slice().sort((x, y) => x.s - y.s) : null;
    const segs = [];
    let t = 0;
    starts.forEach((s, i) => {
      const g = groups.get(s);
      const next = i + 1 < starts.length ? starts[i + 1] : total;
      const end = Math.min(Math.max(...g.map((n) => n.s + n.l)), next, total);
      if (s > t) segs.push({ s: t, e: s, pitches: null });
      const art = [...new Set(g.flatMap((n) => n.art || []))];
      const ly = (g.find((n) => n.ly) || {}).ly || '';
      const ly2 = (g.find((n) => n.ly2) || {}).ly2 || '';
      const ly3 = (g.find((n) => n.ly3) || {}).ly3 || '';
      const fg = g.filter((n) => n.fg).sort((a, b) => b.p - a.p).map((n) => n.fg).join('');
      const gn = g.find((n) => n.gr != null) || {};
      const gr = gn.gr;
      const gre = gn.gre;
      const enh = (g.find((n) => n.enh) || {}).enh || 0; // J で入れかえた ♯・♭ の書き方
      const tra = (g.find((n) => n.tra != null) || {}).tra;
      const trs = (g.find((n) => n.trs) || {}).trs;
      let nhs = null;
      for (const n of g) if (n.nh) (nhs || (nhs = {}))[n.p] = n.nh;
      let strs = null;
      for (const n of g) if (n.str != null) (strs || (strs = {}))[n.p] = n.str;
      // 音符ごとの見た目：ぼうの向き（sd）・色（col）・小さい音符（sm）
      const sd = (g.find((n) => n.sd) || {}).sd || 0;
      const sm = g.some((n) => n.sm);
      let cols = null;
      for (const n of g) if (n.col) (cols || (cols = {}))[n.p] = n.col;
      let sps = null;
      for (const n of g) if (n.wsa != null) (sps || (sps = {}))[((n.p % 12) + 12) % 12] = n.wsa;
      // 原譜の音符の分け方（読みこんだ楽譜だけ）：音を動かした・長さを変えた・和音で長さがちがうときは使わない
      const wn = g[0].wl ? g[0] : null;
      let wb = null;
      if (wn && wn.wl[0] === s && end === s + wn.l && g.every((n) => n.l === wn.l) && wn.wl.slice(1).reduce((a, x) => a + x, 0) === wn.l) { wb = []; let q = s; for (const x of wn.wl.slice(1)) { q += x; wb.push(q); } }
      segs.push({ s, e: end, pitches: [...new Set(g.map((n) => n.p))].sort((a, b) => a - b), art, ly, ly2, ly3, fg, gr, gre, grl: !!gn.grl, tra, trs, nhs, strs, sd, sm, cols, enh, sps, wb, src: s, vel: Math.max(...g.map((n) => n.vel || 1)), t6: g.some((n) => n.t6) });
      t = Math.max(t, end);
    });
    if (t < total) segs.push({ s: t, e: total, pitches: null });
    const perBar = Array.from({ length: bars }, () => []);
    let syll = 0;
    for (const sg of segs) {
      let s = sg.s;
      let first = true;
      while (s < sg.e) {
        const b = barIndex(bst, bars, s);
        const a0 = bst[b];
        const bl = bst[b + 1] - a0;
        const m = geo.meters[b] || meter || [4, 4];
        let be = Math.min(sg.e, bst[b + 1]);
        const isRest = !sg.pitches;
        // 5連符・7連符などの中：1つの音符（休符）として、そのまま書く（ふつうの音符に分けない）
        let tg = null;
        if (tupL) { for (const q of tupL) { if (s >= q.s && s < q.s + q.span - 1) { tg = q; break; } if (q.s > s && q.s < be) { be = q.s; break; } } }
        if (tg) {
          be = Math.min(be, tg.s + tg.span);
          const u = Math.max(1, Math.round(((be - s) * tg.n) / tg.span));
          const wr = u * tg.w;
          const val = VALUES.find((v) => !v[3] && v[0] === wr) || VALUES.find((v) => !v[3] && v[0] <= wr) || [wr, 6, 0, 0];
          const ev = { pos: s - a0, len: be - s, base: val[1], dot: val[2], trip: 1, tupG: tg, rest: isRest, pitches: sg.pitches, abs: s, src: sg.src, srcEnd: sg.e, vel: sg.vel, enh: sg.enh, sps: sg.sps, nhs: sg.nhs, strs: sg.strs, sd: sg.sd, sm: sg.sm, cols: sg.cols };
          if (!isRest && first) { ev.first = true; ev.syll = syll++; ev.art = sg.art; ev.ly = sg.ly; ev.ly2 = sg.ly2; ev.ly3 = sg.ly3; ev.fg = sg.fg; ev.gr = sg.gr; ev.gre = sg.gre; ev.grl = sg.grl; ev.tra = sg.tra; ev.trs = sg.trs; first = false; }
          perBar[b].push(ev);
        } else if (isRest && s === a0 && be === bst[b + 1]) {
          perBar[b].push({ pos: 0, len: bl, rest: true, whole: true, base: 192, abs: s });
        } else {
          let parts = null;
          // 原譜の分け方どおりに：分け目で切り、1つ1つがふつうの音符の長さなら、そのまま（裏拍の4分音符を8分のタイにしない）
          if (sg.wb && !isRest) {
            parts = [];
            let q = s;
            for (const c of [...sg.wb.filter((x) => x > s && x < be), be]) {
              const v = VALUES.find((w) => !w[3] && w[0] === c - q);
              if (v) parts.push({ pos: q - a0, len: v[0], base: v[1], dot: v[2], trip: 0 }); else parts.push(...decompose(q - a0, c - q, beatOf(m), bl, m, false));
              q = c;
            }
          }
          (parts || decompose(s - a0, be - s, beatOf(m), bl, m, isRest)).forEach((p) => {
            const ev = { ...p, rest: isRest, pitches: sg.pitches, abs: a0 + p.pos, src: sg.src, srcEnd: sg.e, vel: sg.vel, enh: sg.enh, sps: sg.sps, nhs: sg.nhs, strs: sg.strs, sd: sg.sd, sm: sg.sm, cols: sg.cols, ...(sg.t6 ? { t6: true } : {}) };
            if (!isRest && first) { ev.first = true; ev.syll = syll++; ev.art = sg.art; ev.ly = sg.ly; ev.ly2 = sg.ly2; ev.ly3 = sg.ly3; ev.fg = sg.fg; ev.gr = sg.gr; ev.gre = sg.gre; ev.grl = sg.grl; ev.tra = sg.tra; ev.trs = sg.trs; first = false; }
            perBar[b].push(ev);
          });
        }
        s = be;
      }
    }
    // 2つの音のトレモロ：2つの音を「合わせた長さ」の音符で書く（2分音符2つで1小節なら、全音符×2）。あいだの連桁は、書くときに
    for (const evs of perBar) {
      for (let i = 0; i < evs.length - 1; i++) {
        const a = evs[i];
        if (a.rest || !a.first || a.trip || !(a.art || []).includes('trem2') || a.srcEnd !== a.abs + a.len) continue;
        const b = evs.find((e) => e.abs === a.abs + a.len && !e.rest && e.first && !e.trip && e.len === a.len && e.srcEnd === e.abs + e.len);
        const v = b && a.len * 2 >= 48 ? VALUES.find((q) => !q[3] && q[0] === a.len * 2) : null;
        if (!v) continue;
        a.b0 = b.b0 = [a.base, a.dot]; // もとの長さ（MuseScore の書き出しは、もとの長さで書く）
        a.base = b.base = v[1];
        a.dot = b.dot = v[2];
        a.t2 = b; // あいての音
        b.t2b = true;
      }
    }
    const flat = perBar.flat();
    for (let i = 0; i < flat.length - 1; i++) {
      const a = flat[i];
      const b = flat[i + 1];
      if (!a.rest && !b.rest && a.pitches === b.pitches) { a.tie = true; b.tieEnd = true; }
    }
    return perBar;
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  // パート譜の見出しの名前（「1st Clarinet in B♭」）：♭・♯ のあとをつめる（フルスコアの左の名前と同じ）
  function escPH(s) { return esc(s).replace(/ in ([A-G])([♭♯])$/, (m, a, b) => ` in ${a}<tspan dx="-0.1em">${b}</tspan>`); }
  let textW = (t) => [...String(t || '')].reduce((a, c) => a + (c.charCodeAt(0) > 255 ? 12 : 7), 0);
  // 太字の欧文（速さのことば）のはば：字ごとのはばで見つもる（「m・w」は広く「i・l・,」はせまい）。fs＝文字の大きさ
  // 長いことばを2行に（「!」「.」のあと、なければ空白で。まん中に近い所で切る）。短いことば・切れない文字は1行のまま
  const wrapText = (t, maxW) => {
    t = String(t || '');
    if (textW(t) <= maxW) return [t];
    let best = -1, bs = 1e9;
    for (let i = 1; i < t.length - 1; i++) {
      if (t[i] !== ' ') continue;
      const pr = /[!.?！。]/.test(t[i - 1]) ? 0 : 1; // 文の切れ目のほうを先に
      const sc = Math.abs(textW(t.slice(0, i)) - textW(t.slice(i + 1))) + pr * textW(t) * 0.25;
      if (sc < bs) { bs = sc; best = i; }
    }
    return best < 0 ? [t] : [t.slice(0, best), t.slice(best + 1)];
  };
  const boldW = (t, fs) => [...String(t || '')].reduce((a, c) => a + (c.charCodeAt(0) > 255 ? 1.0 : /[iljtf.,:;'!| ]/.test(c) ? 0.36 : /[mwMW]/.test(c) ? 0.92 : /[A-Z@%&]/.test(c) ? 0.74 : /[0-9]/.test(c) ? 0.56 : 0.6), 0) * fs * 1.04;
  // 音の長さ → 横の間隔。16分・32分は符頭がくっつかないよう、少し多めにとる
  const sysCache = { key: null, m: new Map() };
  const spaceFor = (d) => 10 + 8.2 * Math.log2(Math.max(d, 4) / 6) + (d < 24 ? ((24 - Math.max(d, 4)) / 18) * 4 : 0);

  /* ------------------------------------------------------------
     render(opts) → SVG文字列（Notation.lastLayout に位置の地図）
     opts.parts: [{ id, name, notes, clef:'auto'|'treble'|'bass'|'grand', perc:bool(打楽器), transpose(半音),
                   lyrics(配列, 音にlyがないとき), dyn, hairpins, slurs }]
     ほか: bars, barTicks, meter, key, minor, title, bpm, tempoText, chords, meta, nameOf,
          perLine, scale, width, pickup, repeats, edit: { part, cursor, sel:Set('s:p'), grid }
     ------------------------------------------------------------ */
  const FINGERING = (() => {
    const base = {
      60: [1, 1, 1, 1, 1, 1, 1, 1], 62: [1, 1, 1, 1, 1, 1, 1, 0], 64: [1, 1, 1, 1, 1, 1, 0, 0],
      67: [1, 1, 1, 1, 0, 0, 0, 0], 69: [1, 1, 1, 0, 0, 0, 0, 0], 70: [1, 1, 0, 1, 1, 0, 0, 0], 71: [1, 1, 0, 0, 0, 0, 0, 0],
      72: [1, 0, 1, 0, 0, 0, 0, 0], 73: [0, 1, 1, 0, 0, 0, 0, 0], 74: [0, 0, 1, 0, 0, 0, 0, 0],
      76: [0.5, 1, 1, 1, 1, 1, 0, 0], 79: [0.5, 1, 1, 1, 0, 0, 0, 0], 81: [0.5, 1, 1, 0, 0, 0, 0, 0],
      83: [0.5, 1, 1, 0, 1, 1, 0, 0], 84: [0.5, 1, 0, 0, 1, 1, 0, 0],
    };
    return {
      baroque: { ...base, 65: [1, 1, 1, 1, 1, 0, 1, 1], 66: [1, 1, 1, 1, 0, 1, 1, 0], 77: [0.5, 1, 1, 1, 1, 0, 1, 0] },
      german: { ...base, 65: [1, 1, 1, 1, 1, 0, 0, 0], 77: [0.5, 1, 1, 1, 1, 0, 0, 0] },
    };
  })();
  // 篠笛（唄用・七穴・ドレミ調）の指づかい。hon＝何本調子か（8本＝一がド C5）。穴は歌口がわ→管尻がわ。1＝ふさぐ・0＝あける・0.5＝半分
  // 呂音は 一〜七（漢数字）、甲音は 1〜7、大甲は 1〜7 に点。半音は、つぎの音であける穴を半分あける
  const SHINO_H = { '-3': [1, 1, 1, 1, 1, 1, 1], 0: [1, 1, 1, 1, 1, 1, 0], 2: [1, 1, 1, 1, 1, 0, 0], 4: [1, 1, 1, 1, 0, 0, 0], 5: [1, 1, 1, 0, 0, 0, 0], 7: [1, 1, 0, 0, 0, 0, 0], 9: [1, 0, 0, 0, 0, 0, 0], 11: [0, 0, 0, 0, 0, 0, 0] };
  const SHINO_N = { 0: 0, 2: 1, 4: 2, 5: 3, 7: 4, 9: 5, 11: 6 };
  function shinoMap(hon) {
    const one = 72 + (hon - 8); // 呂の一
    const m = { shino: true };
    const half = (h, i) => h.map((v, j) => (j === i ? 0.5 : v));
    for (let o = 0; o < 3; o++) {
      const num = (k) => (o === 0 ? '一二三四五六七'[k] : String(k + 1) + (o === 2 ? '\u0307' : ''));
      for (let d = 0; d < 12; d++) {
        if (o === 2 && d > 7) break; // 大甲は 五 くらいまで
        const p = one + 12 * o + d;
        if (SHINO_H[d]) { m[p] = { h: SHINO_H[d], l: num(SHINO_N[d]) }; continue; }
        // 半音：下の音の指で、つぎの音であける穴を半分
        const dn = d - 1;
        const i = SHINO_H[dn].lastIndexOf(1);
        m[p] = { h: half(SHINO_H[dn], i), l: num(SHINO_N[dn]) + '♯' };
      }
    }
    m[one - 3] = { h: SHINO_H['-3'], l: '筒' };
    m[one - 2] = { h: half(SHINO_H['-3'], 6), l: '筒♯' };
    m[one - 1] = { h: half(SHINO_H['-3'], 6), l: '一♭' };
    return m;
  }
  const fingMap = (k) => { const mm = /^shino(\d+)$/.exec(k || ''); return mm ? shinoMap(Math.max(1, Math.min(12, +mm[1]))) : FINGERING[k] || null; };
  // 篠笛の指づかいの絵：7つの穴をたてにならべる（上が歌口がわ。左手3つ・右手4つのあいだを少しあける）。下に数字譜の字
  function shinoSvg(x, y, f) {
    const r = 2.2;
    let s = `<g class="finger shino" stroke="#111" stroke-width="0.7">`;
    f.h.forEach((v, i) => {
      const cy = y + i * 4.7 + (i >= 3 ? 1.8 : 0);
      if (v === 1) s += `<circle cx="${x}" cy="${cy}" r="${r}" fill="#111"/>`;
      else if (v === 0.5) s += `<circle cx="${x}" cy="${cy}" r="${r}" fill="#fff"/><path d="M${x} ${cy - r}A${r} ${r} 0 0 0 ${x} ${cy + r}Z" fill="#111"/>`;
      else s += `<circle cx="${x}" cy="${cy}" r="${r}" fill="#fff"/>`;
    });
    const ly = y + 6 * 4.7 + 1.8 + 12;
    s += `</g><text x="${x}" y="${ly}" font-size="${f.l.length > 2 ? 8 : 10}" font-weight="700" text-anchor="middle" fill="#111" font-family="'Hiragino Mincho ProN','Yu Mincho','Noto Serif JP',serif" class="shinol">${f.l}</text>`;
    return s;
  }
  // 指づかいの絵（上から：うら穴、1〜7。ぬりつぶし＝ふさぐ）
  function fingerSvg(x, y, f) {
    if (!Array.isArray(f)) return shinoSvg(x, y, f);
    const r = 2.3;
    let s = `<g class="finger" stroke="#111" stroke-width="0.7">`;
    f.forEach((v, i) => {
      const cx = i === 0 ? x - 3.2 : x;
      const cy = y + (i === 0 ? 0 : 3 + i * 4.6 + (i >= 4 ? 1.6 : 0));
      if (v === 1) s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#111"/>`;
      else if (v === 0.5) s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff"/><path d="M${cx} ${cy - r}A${r} ${r} 0 0 0 ${cx} ${cy + r}Z" fill="#111"/>`;
      else s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff"/>`;
    });
    return s + '</g>';
  }
  // とても音の多い小節を、拍の切れ目で「かけら」に分けて書く。小節番号を使う設定は、分けたあとの番号になおす。
  // 書いたあとの地図（lastLayout）は、もとの小節の番号（b）にもどし、かけらの番号（pb）と、もとの小節の頭からのずれ（off）をつける
  function renderSplit(opts, plan) {
    const n0 = opts.bars;
    const G0 = opts.geo || { starts: Array.from({ length: n0 + 1 }, (_, i) => i * opts.barTicks), meters: Array(n0).fill(opts.meter), keys: Array(n0).fill({ key: opts.key, minor: opts.minor }) };
    const starts = [];
    const meters = [];
    const keys = [];
    const orig = [];
    const piece = [];
    const om = [];
    const first = [];
    const last = [];
    for (let b = 0; b < n0; b++) {
      first[b] = starts.length;
      const s0 = G0.starts[b];
      const Lb = G0.starts[b + 1] - s0;
      const m = G0.meters[b] || opts.meter;
      const cs = plan.get(b) || [];
      const pts = [0, ...cs];
      pts.forEach((p, i) => {
        const len = (i + 1 < pts.length ? pts[i + 1] : Lb) - p;
        const unit = 192 / m[1];
        starts.push(s0 + p);
        meters.push(cs.length ? [Math.max(1, Math.round(len / unit)), m[1]] : m);
        keys.push(G0.keys[b]);
        orig.push(b);
        piece.push(i);
        om.push(m);
      });
      last[b] = starts.length - 1;
    }
    first[n0] = starts.length;
    starts.push(G0.starts[n0]);
    const nb = starts.length - 1;
    const F = (b) => first[Math.max(0, Math.min(n0, b))];
    const mapK = (obj) => { if (!obj) return obj; const o = {}; for (const k in obj) { const b = +k; if (Number.isInteger(b) && b >= 0 && b < n0) o[first[b]] = obj[k]; } return o; };
    const mapA = (arr) => (Array.isArray(arr) ? Array.from({ length: nb }, (_, i) => (piece[i] === 0 ? arr[orig[i]] : null)) : arr);
    const J = opts.jumps || {};
    const J2 = {};
    for (const k in J) if (Number.isInteger(J[k]) && J[k] >= 0 && J[k] < n0) J2[k] = ['segno', 'coda'].includes(k) ? first[J[k]] : last[J[k]];
    const rp = opts.repeats;
    const cutsAt = [];
    for (let i = 0; i < nb; i++) if (piece[i] > 0) cutsAt.push(i);
    const o2 = {
      ...opts, _splitInfo: { orig, piece, om }, bars: nb, geo: { starts, meters, keys },
      barlines: (() => { if (!opts.barlines) return opts.barlines; const o = {}; for (const k in opts.barlines) { const b = +k; if (Number.isInteger(b) && b >= 0 && b < n0) o[last[b]] = opts.barlines[k]; } return o; })(), tempos: mapK(opts.tempos), tempoMark: opts.tempoMark && mapK(opts.tempoMark), beamGrp: opts.beamGrp && mapK(opts.beamGrp), meterSym: opts.meterSym && mapK(opts.meterSym), soundTempos: mapK(opts.soundTempos), words: mapK(opts.words), rehearsal: mapK(opts.rehearsal), marks: mapK(opts.marks),
      chords: mapA(opts.chords), chordObjs: mapA(opts.chordObjs), jumps: J2,
      repeats: rp ? { start: (rp.start || []).map((b) => F(b)), end: (rp.end || []).map((b) => last[b] ?? b), volta: mapK(rp.volta || {}) } : rp,
      blankBars: (opts.blankBars || []).flatMap((b) => (b >= 0 && b < n0 ? Array.from({ length: last[b] - first[b] + 1 }, (_, i) => first[b] + i) : [])),
      breaks: [...(opts.breaks || []).map((b) => F(+b)), ...cutsAt], // 分けた所では、段をかえる
      window: Array.isArray(opts.window) ? [F(Math.floor(opts.window[0])), F(Math.floor(opts.window[1]))] : opts.window,
      comments: Array.isArray(opts.comments) ? opts.comments.map((c) => ({ ...c, b: F(c.b) })) : opts.comments,
      ...(opts.look && opts.look.sysScale ? { look: { ...opts.look, sysScale: mapK(opts.look.sysScale) } } : {}),
      parts: (opts.parts || []).map((p) => ({ ...p, ...(p.clefChg ? { clefChg: mapK(p.clefChg) } : {}), ...(p.mrep ? { mrep: Object.fromEntries(Object.entries(mapK(p.mrep)).filter(([k]) => piece[+k] === 0 && last[orig[+k]] === +k)) } : {}) })),
    };
    const svg = render(o2);
    const L = Notation.lastLayout;
    // 地図は、もとの小節の番号にもどす（書いた段は保存されているので、写しを作ってから書きかえる）
    const L2 = { ...L, split: { orig, piece, first }, systems: L.systems.map((sys) => ({ ...sys, bars: sys.bars.map((B) => { const off = starts[B.b] - G0.starts[orig[B.b]]; return { ...B, pb: B.b, b: orig[B.b], off, ticks: B.ticks ? B.ticks.map((t) => t + off) : B.ticks }; }) })) };
    Notation.lastLayout = L2;
    return svg;
  }
  // 楽譜を組む。記号の形（ふつう・ジャズ）は、組んでいるあいだだけ切りかえて、おわったら もとにもどす
  function render(opts) {
    if (fontDepth++ === 0) useFont(jazzOn(opts));
    try { return render1(opts); } finally { if (--fontDepth === 0) useFont(false); }
  }
  function render1(opts) {
    MINOR = !!opts.minor;
    const { bars, barTicks, meter, key, minor, title, bpm, chords, nameOf } = opts;
    let parts = opts.parts;
    const meta = opts.meta || {};
    const PART = !!opts.partMode; // パート譜（1つのパートだけを、演奏する人のために組む）
    const BLANK = new Set(opts.blankBars || []); // 穴うめ：音符を書かない小節
    // ソプラノリコーダーの指づかい（いちばん低いド＝C4 として）。たしかなものだけ。[うら穴, 1〜7]（1＝ふさぐ、0.5＝半分）
    const FING = opts.finger ? fingMap(opts.finger) : null;
    const FROOM = FING && FING.shino ? 50 : 42; // 指づかいの絵の高さ
    // 指づかいを書くパート：篠笛の指づかいは篠笛のパート、リコーダーはリコーダーのパートがあれば、そのパートだけに書く
    // （なければ前のように、打楽器以外のパートに）。弦をはじく楽器（三味線・ギターなど）には書かない
    const FING_FOR = FING ? (FING.shino ? 'shinobue' : 'recorder') : null;
    const FING_ONLY = !!FING && (opts.parts || []).some((p) => p.inst === FING_FOR);
    const fingOn = (st) => !!FING && st.clef !== 'perc' && st.clef !== 'tab' && !(st.part && (st.part.perc || st.part.tabTuning)) && (!FING_ONLY || (st.part && st.part.inst === FING_FOR));
    const scale = opts.scale || 1;
    // 楽譜の文字：ローマ字は Libre Caslon（Sora Text）、日本語は明朝体（Sora Serif）
    const JAZZ = jazzOn(opts);
    const SERIF = (JAZZ ? JAZZ_TEXT : '') + "'Sora Text','Sora Serif','Hiragino Mincho ProN','Yu Mincho','YuMincho','Noto Serif JP','Noto Serif CJK JP','Times New Roman',serif";
    let OUTW = opts.width || 780;
    let width = OUTW / scale;
    const SPC = Math.max(0.4, Math.min(2.5, +opts.spacing || 1)); // 小節の詰まり具合（小さい＝つめる）
    // 見た目の調整（楽譜をつくる画面で、タップして変える）：曲名・サブタイトル・作詞作曲・テンポの大きさと位置、パート名の大きさ、段の間、段ごとの大きさ
    const LK = opts.look || {};
    const lkT = (k) => { const v = LK[k] || {}; return { s: Math.max(0.5, Math.min(3, +v.s || 1)), dx: Math.max(-400, Math.min(400, +v.dx || 0)), dy: Math.max(-200, Math.min(200, +v.dy || 0)) }; };
    // フルスコア（つめて組む）の印刷：五線が小さくても、パート名と、速さ・練習番号の文字は、読める大きさより小さくしない。
    //   opts.unitMm＝楽譜の 1 が、紙の上で何 mm か（印刷で組むときだけ わたされる）
    const UMM = opts.tight && +opts.unitMm > 0 ? +opts.unitMm : 0;
    const minK = (font, mm) => (UMM ? Math.max(1, Math.min(2.6, mm / (font * UMM))) : 1);
    const NK = minK(11, 2.1); // パート名：字の高さ 2.1mm（6ポイント）より小さくしない
    const TK = minK(13.5, 2.9); // 速さのことば・練習番号：2.9mm（8ポイント）より小さくしない
    const PNK = Math.max(0.6, Math.min(2, +LK.pname || 1)) * NK; // パート名の大きさ
    const SGAP = Math.max(-12, Math.min(120, +LK.gap || 0)); // 段と段のあいだに足す
    const SS = LK.sysScale || null; // 段ごとの大きさ（その段のはじめの小節 → 倍率）
    const AS = {}; // 原譜の区切りどおり（strictBreaks）：入りきらない段を、自動で小さくする（その段のはじめの小節 → 倍率）
    const sAt = (b) => { const v = SS && +SS[b]; return v > 0 ? Math.max(0.5, Math.min(1.6, v)) : AS[b] || 1; };
    // 小節の表（途中で拍子・調が変わってもよい）
    const GEO = opts.geo || { starts: Array.from({ length: bars + 1 }, (_, i) => i * barTicks), meters: Array(bars).fill(meter), keys: Array(bars).fill({ key, minor }) };
    const bS = (b) => GEO.starts[Math.max(0, Math.min(bars, b))];
    const bL = (b) => bS(b + 1) - bS(b);
    const mAt = (b) => GEO.meters[Math.max(0, Math.min(bars - 1, b))] || meter;
    // 2段に分けた小節（SI）：分けたあとの小節ごとに、もとの小節の番号・何番目のかけらか・もとの拍子
    const SI = opts._splitInfo || null;
    const mShow = (b) => (SI ? SI.om[Math.max(0, Math.min(bars - 1, b))] : mAt(b)); // 書く拍子記号は、もとの拍子
    // 足した拍子（2/4+3/8）：拍子が変わった小節に書いてあれば、つぎに拍子が変わるまで
    const addArr = [];
    if (opts.meterSym) { let cur = null; for (let b = 0; b < bars; b++) { if (b === 0 || String(mShow(b)) !== String(mShow(b - 1)) || opts.meterSym[b]) cur = addParts(opts.meterSym[b], mShow(b)); addArr.push(cur); } }
    const addAt = (b) => addArr[b] || null;
    // れんこう（はた）のまとめ方（5/8 を「2＋3」など）：書いてある小節から、つぎに拍子が変わるか、つぎに書いてある小節まで
    const grpArr = [];
    if (opts.beamGrp) { let cur = null; for (let b = 0; b < bars; b++) { if (b === 0 || String(mAt(b)) !== String(mAt(b - 1))) cur = null; if (opts.beamGrp[b]) cur = beamGrpOf(opts.beamGrp[b], mAt(b)); grpArr.push(cur); } }
    const grpAt = (b) => (addAt(b) ? addGroups(addAt(b)) : grpArr[b] || null);
    const addW = (ps) => ps.reduce((a, [n, d]) => a + Math.max(String(n).length, String(d).length) * GW('timeSig4'), 0) + (ps.length - 1) * 14; // 足した拍子のはば
    const cutAfter = (b) => !!(SI && b + 1 < bars && SI.piece[b + 1] > 0); // この小節のあとは、同じ小節のつづき（小節線を引かない）
    const barOfT = (t) => barIndex(GEO.starts, bars, t);
    const pickup = opts.pickup > 0 && opts.pickup < bL(0) ? opts.pickup : 0;
    const rep = opts.repeats || { start: [], end: [], volta: {} };
    const BL = opts.barlines || {}; // 小節のおわりの線（double＝複縦線・final＝終止線）
    const J = opts.jumps || {};
    const hasJ = (k) => J[k] != null && J[k] >= 0 && J[k] < bars;
    const anyJump = ['segno', 'coda', 'tocoda', 'fine', 'dc', 'ds'].some(hasJ);
    // 大きな曲：opts.window＝[はじめの小節, おわりの小節) だけを書く。その外の音は、はじめから使わない（軽くする）
    let WIN = null;
    if (Array.isArray(opts.window) && !opts.continuous) {
      const w0 = Math.max(0, Math.min(bars - 1, Math.floor(opts.window[0])));
      const w1 = Math.max(w0 + 1, Math.min(bars, Math.floor(opts.window[1])));
      if (w0 > 0 || w1 < bars) WIN = [w0, w1];
    }
    if (WIN) {
      const a = bS(WIN[0]);
      const z = bS(WIN[1]);
      const ov = (s0, e0) => s0 < z && e0 > a;
      parts = parts.map((p) => ({
        ...p,
        notes: (p.notes || []).filter((n) => ov(n.s, n.s + n.l)),
        ...(p.slurs ? { slurs: p.slurs.filter((x) => ov(x.s, x.e + 1)) } : {}),
        ...(p.hairpins ? { hairpins: p.hairpins.filter((x) => ov(x.s, x.e + 1)) } : {}),
        ...(p.pedals ? { pedals: p.pedals.filter((x) => ov(x.s, x.e + 1)) } : {}),
        ...(p.ottava ? { ottava: p.ottava.filter((x) => ov(x.s, x.e)) } : {}),
        ...(p.trills ? { trills: p.trills.filter((x) => ov(x.s, x.e)) } : {}),
        ...(p.dyn ? { dyn: p.dyn.filter((x) => x.t >= a && x.t < z) } : {}),
        ...(p.texts ? { texts: p.texts.filter((x) => x.t >= a && x.t < z) } : {}),
      }));
    }
    const edit = opts.edit || null;
    // たしかめる所（kind: 'check' のコメント）：小節ごとにまとめておく。印は、そのパートの段の上に「？」
    const CHK = (() => { const l = Array.isArray(opts.comments) ? opts.comments.filter((c) => c && c.kind === 'check') : []; if (!l.length || !(edit || opts.checkMarks)) return null; const m = {}; for (const c of l) (m[c.b] = m[c.b] || []).push(c); return m; })();
    const CHK_IDS = CHK ? new Set((opts.parts || []).map((p) => p.id)) : null;
    const SELC = (edit && edit.color) || '#1971c2';

    // ---- 段（五線）を用意する（大譜表は2段） ----
    const staves = [];
    parts.forEach((p, pi) => {
      const tr = p.transpose || 0;
      // とちゅうで楽器を持ちかえた所（ピッコロ→フルートなど）は、その楽器の移調で書く（transChg: [{ t, d }]＝そこからの、移調のちがい）
      const tcg = p.transChg && p.transChg.length ? p.transChg : null;
      const trAt = tcg ? (t) => { let d = 0; for (const c of tcg) { if (c.t <= t) d = c.d; else break; } return tr + d; } : () => tr;
      // 調号も、持ちかえた楽器の調にする（ソプラノサックス→アルトサックスなら、その小節から E♭ の楽器の調号）。小節のとちゅうで持ちかえたときは、次の小節から
      const trBar = (b) => (tcg ? trAt(bS(b)) : tr);
      const kcs = GEO.keys.map((k, b) => { const t = trBar(b); return p.noKey ? 0 : keyCount(k.key + t, k.minor, k.fl && !(t % 12)); }); // noKey：調号を書かない段（打楽器をまとめた段）
      const kc = kcs[0];
      // 読みこんだ楽譜の ♯・♭ の書き方（sa＝[鳴る音の高さ, ♯・♭の数]）：移調する楽器は、移調の音程のとおりに 書く音の ♯・♭ を出す（wsa）
      const hasSa = !p.perc && p.notes.some((n) => n.sa);
      const all = tr || tcg || hasSa ? p.notes.map((n) => { const d = trAt(n.s), w = hasSa ? wsaOf(n, d) : null; return w != null ? { ...n, p: n.p + d, wsa: w } : d ? { ...n, p: n.p + d } : n; }) : p.notes;
      // オクターブ記号（8va・8vb）：その間の音は1オクターブずらして書く（鳴る音はそのまま）
      const ott = (p.ottava || []).filter((q) => q.e > q.s && q.k);
      const ottAt = (t) => { const q = ott.find((o2) => t >= o2.s && t < o2.e); return q ? q.k : 0; };
      const common = { pi, part: p, kc, kcs, tr, trAt, lyrics: p.lyrics || [], ott, ottAt };
      if (p.perc) {
        // オープンハイハットは、×の符頭の上に ○（ドラム譜のふつうの書き方）。オープンのすぐあとのクローズには ＋（とじる）
        const hhSeq = p.notes.filter((n) => /^o?hat/.test(n.id) || /^hihat/.test(n.id)).sort((x, y) => x.s - y.s);
        const hhMark = new Map(); let hhOpen = false;
        for (const n of hhSeq) { const op = (DRUM_POS[n.id] || [])[1] === 'o'; if (op) hhMark.set(n, 'open'); else if (hhOpen) hhMark.set(n, 'stop'); hhOpen = op; }
        const pn = p.notes.map((n) => { const dp = (p.dpos && p.dpos[n.id]) || DRUM_POS[n.id] || [5, 'n']; /* dpos：読みこんだ楽譜の、段の上の位置と符頭 */ const mk = hhMark.get(n); return { ...n, p: 1000 + dp[0] * 10 + (dp[1] === 'n' ? 0 : 1), ...(mk ? { art: [...(n.art || []), mk] } : {}) }; });
        staves.push({ ...common, clef: 'perc', notes: pn, notes2: [], sub: 0, kc: 0, kcs: kcs.map(() => 0) });
        return;
      }
      // 声部：v:2 の音は「下の声部」（ぼうを下向き）
      // 大譜表：8va は上の段（右手）だけ、8vb は下の段（左手）だけにかかる
      const gLow = (n) => (n.st === 1 || n.st === 0 ? n.st === 1 : n.p < 60);
      const ottFor = (n) => { const k = ottAt(n.s); return !k || p.clef !== 'grand' ? k : (k > 0) !== gLow(n) ? k : 0; };
      const allO = ott.length ? all.map((n) => { const k = ottFor(n); return k ? { ...n, p: n.p - 12 * k } : n; }) : all;
      const notes = allO.filter((n) => n.v !== 2 && n.v !== 3);
      const notes2 = allO.filter((n) => n.v === 2);
      const notes3 = allO.filter((n) => n.v === 3); // 声部3（1つの段に3つめのメロディ）
      let clef = p.clef || 'auto';
      if (clef === 'grand') {
        // どちらの段か：音符に書いてあれば、そのとおり（st:1＝下の段）。なければ、ド4より下は下の段
        const lowSt = (n) => (n.st === 1 || n.st === 0 ? n.st === 1 : n.p < 60);
        staves.push({ ...common, ottAt: (t) => Math.max(0, ottAt(t)), clef: 'treble', notes: notes.filter((n) => !lowSt(n)), notes2: notes2.filter((n) => !lowSt(n)), notes3: notes3.filter((n) => !lowSt(n)), sub: 0, grand: true });
        staves.push({ ...common, ottAt: (t) => Math.min(0, ottAt(t)), clef: 'bass', notes: notes.filter(lowSt), notes2: notes2.filter(lowSt), notes3: notes3.filter(lowSt), sub: 1, grand: true, lyrics: [] });
        return;
      }
      if (clef === 'auto') clef = autoClef(all, p.name);
      // TAB譜（ギター・ウクレレ・ベース）：'both' は五線の下に、'only' はTABだけ
      const tun = p.tab ? p.tabTun || TUNING[p.tabTuning] || TUNING.guitar : null;
      const bunka = p.tabTuning === 'shamisen'; // 三味線は文化譜（勘所を 0・1・2・3・#・4… で書く）
      if (p.tab !== 'only') staves.push({ ...common, clef, notes, notes2, notes3, sub: 0 });
      // 弦とフレットは、パートの音ぜんぶで先に決める（書き出し・読みこみと同じ結果になるように）
      if (tun) staves.push({ ...common, clef: 'tab', tab: tun, bunka, frets: tabFrets(p.notes, tun, bars, GEO, meter), notes: allO.slice(), notes2: [], sub: p.tab === 'only' ? 0 : 2, tabOf: p.tab !== 'only' });
    });
    for (const st of staves) {
      // 声部2だけの小節は、ふつうの1声部として書く
      if (st.notes2.length) {
        // 前の小節からのびてきている音（タイ）も「声部1がある」に数える
        const has1 = new Set();
        for (const n of st.notes) { const b0 = barOfT(Math.max(0, n.s)), b1 = barOfT(Math.max(0, n.s + n.l - 1)); for (let b = b0; b <= b1; b++) has1.add(b); }
        const lone = new Set(st.notes2.filter((n) => !has1.has(barOfT(Math.max(0, n.s)))));
        if (lone.size) { st.notes = st.notes.concat([...lone]); st.notes2 = st.notes2.filter((n) => !lone.has(n)); }
      }
      st.bars = buildEvents(st.notes, bars, GEO, null, meter);
      if (!st.notes3) st.notes3 = [];
      // 声部3だけの小節（声部1・2がない）は、声部1として書く
      if (st.notes3.length) {
        const has12 = new Set();
        for (const n of st.notes.concat(st.notes2)) { const b0 = barOfT(Math.max(0, n.s)), b1 = barOfT(Math.max(0, n.s + n.l - 1)); for (let b = b0; b <= b1; b++) has12.add(b); }
        const lone3 = new Set(st.notes3.filter((n) => !has12.has(barOfT(Math.max(0, n.s)))));
        if (lone3.size) { st.notes = st.notes.concat([...lone3]); st.notes3 = st.notes3.filter((n) => !lone3.has(n)); }
      }
      st.bars3 = st.notes3.length ? buildEvents(st.notes3, bars, GEO, null, meter) : null;
      st.has3 = Array(bars).fill(false);
      for (const n of st.notes3) if (n.s >= 0 && n.s < bS(bars)) for (let b = barOfT(n.s), b1 = barOfT(Math.min(bS(bars) - 1, n.s + n.l - 1)); b <= b1; b++) st.has3[b] = true; // のびて次の小節に入る音も
      st.bars2 = st.notes2.length ? buildEvents(st.notes2, bars, GEO, null, meter) : null;
      st.has2 = Array(bars).fill(false);
      for (const n of st.notes2) if (n.s >= 0 && n.s < bS(bars)) for (let b = barOfT(n.s), b1 = barOfT(Math.min(bS(bars) - 1, n.s + n.l - 1)); b <= b1; b++) st.has2[b] = true;
      st.evAt = (b) => { let e = st.has2[b] ? st.bars[b].concat(st.bars2[b]) : st.bars[b]; if (st.has3[b]) e = e.concat(st.bars3[b]); return e; };
      // とちゅうで音部記号が変わる（小節の頭で）
      st.clef0 = st.clef;
      const chg = st.clef !== 'perc' && !st.grand ? st.part.clefChg || {} : {};
      st.clefChg = chg;
      st.clefAt = (b) => { let c = st.clef0; for (let i = 1; i <= b; i++) if (chg[i] && CLEF_BASE[chg[i]] != null) c = chg[i]; return c; };
      st.baseAt = (b) => CLEF_BASE[st.clefAt(b)] != null ? CLEF_BASE[st.clefAt(b)] : 30;
      st.baseDn = st.baseAt(0);
      // 歌詞の行の数（1番・2番・3番）。入力中の番も数える
      st.lyrN = st.sub !== 0 ? 0 : Math.max(st.notes.some((n) => n.ly3) ? 3 : st.notes.some((n) => n.ly2) ? 2 : st.notes.some((n) => n.ly) || st.lyrics.some(Boolean) ? 1 : 0, opts.ivPart && st.part.id === opts.ivPart ? 1 : 0, opts.lyrPart && st.part.id === opts.lyrPart ? Math.max(1, +opts.lyrVerse || 1) : 0);
      st.hasLyr = st.lyrN > 0;
      // 強弱記号：ピアノの大譜表は、2つの段のあいだ（上の段の下）に書く
      st.hasDyn = st.sub === 0 && ((st.part.dyn || []).length || (st.part.hairpins || []).length || (st.part.texts || []).some((x) => x.below));
      st.dynAbove = !!(st.hasDyn && st.sub === 0 && !st.grand && (st.notes.some((n) => n.ly) || st.lyrics.some(Boolean)));
      // 五線の外にはみ出す音（加線）の分だけ、段の上下をあける
      let lo = 0;
      let hi = 8;
      st.loB = new Array(bars).fill(0); // 小節ごとの、いちばん低い・高い音の位置（段ごとに上下のあきを決める）
      st.hiB = new Array(bars).fill(8);
      // フルスコア（つめて組む）：小節を 8 つに分けた「ます」ごとにも、いちばん低い・高い所をおぼえる
      // （上の段の低い音と、下の段の高い音が、同じ小節でも はなれた拍にあるなら、段のあいだを つめられる）
      const SLN = 8;
      const slotOf = (t) => { const b = Math.min(bars - 1, barOfT(Math.max(0, t))); return b * SLN + Math.max(0, Math.min(SLN - 1, Math.floor(((Math.max(0, t) - bS(b)) * SLN) / Math.max(1, bS(b + 1) - bS(b))))); };
      st.loS = opts.tight ? new Array(bars * SLN).fill(0) : null;
      st.hiS = opts.tight ? new Array(bars * SLN).fill(8) : null;
      st.ornS = opts.tight ? new Array(bars * SLN).fill(0) : null;
      const shS = opts.tight ? new Uint8Array(bars * SLN) : null;
      st.stS = opts.tight ? new Uint8Array(bars * SLN) : null; // ぼうの向き（1＝上、2＝下、3＝両方）：連符の数字は、ぼうのがわに書く
      const shMin = new Array(bars).fill(99); // 短い音（連桁になる音）のいちばん低い・高い位置：連桁が上向きになるかもしれない小節
      const shMax = new Array(bars).fill(-99);
      // 2つの声部がある小節：上の声部はぼうが上、下の声部はぼうが下（中央線に関係なく）
      const v2Bars = new Set();
      for (const n of st.notes.concat(st.notes2, st.notes3 || [])) if (n.v === 2 || n.v === 3) v2Bars.add(barOfT(Math.max(0, n.s)));
      const lowV1 = {};
      const posOf = (n, nb) => (st.clef === 'perc' ? Math.floor((n.p - 1000) / 10) : spellN(n, st.kcs[nb] || 0).dn - st.baseAt(nb));
      // 和音は、いちばん上と下の音でぼうの向きが決まる（中央線から遠いほうの反対へ）
      const chordOf = new Map();
      if (st.clef !== 'perc') for (const n of st.notes.concat(st.notes2, st.notes3 || [])) {
        if (n.l >= 192) continue;
        const k = n.s + ':' + (n.v || 1);
        const q = posOf(n, barOfT(Math.max(0, n.s)));
        const c = chordOf.get(k);
        if (c) { c.hi = Math.max(c.hi, q); c.lo = Math.min(c.lo, q); c.n++; } else chordOf.set(k, { hi: q, lo: q, n: 1 });
      }
      for (const n of st.notes.concat(st.notes2, st.notes3 || [])) {
        const nb = barOfT(Math.max(0, n.s));
        const pos = posOf(n, nb);
        const ch = chordOf.get(n.s + ':' + (n.v || 1));
        const chDown = ch && ch.n > 1 ? (ch.hi - 4 > 4 - ch.lo || (ch.hi - 4 === 4 - ch.lo && ch.hi >= 4)) : pos >= 4;
        if (pos < lo) lo = pos;
        if (pos > hi) hi = pos;
        const two = st.clef !== 'perc' && v2Bars.has(nb);
        if (two && n.v !== 2) lowV1[nb] = Math.min(lowV1[nb] == null ? 99 : lowV1[nb], pos);
        // 符尾（ぼう）の先も入れる：中央線より上の音はぼうが下へ、下の音は上へ（3.5間ぶん）
        const stem = n.l < 192 && st.clef !== 'perc' ? (two ? (n.v === 2 ? pos - 7 : pos + 7) : chDown ? pos - 7 : pos + 7) : pos;
        // スタッカート・アクセントなど：符頭の、符尾と反対がわに書く（ぼうが下なら上、全音符は上）
        const arts = (n.art || []).filter((a) => ['stac', 'stacc2', 'ten', 'acc', 'marc'].includes(a));
        let artUp = arts.length && (pos >= 4 || n.l >= 192) ? pos + 2 + arts.length * 2 + (arts.includes('marc') ? 1 : 0) : pos;
        let artDn = arts.length && !(pos >= 4 || n.l >= 192) ? pos - 2 - arts.length * 2 : pos;
        // ぼうのない音（全音符）のトレモロ：音の上に斜線を書くぶん
        if ((n.art || []).includes('trem') && n.l >= 192) artUp = Math.max(artUp, pos + 7);
        if (nb >= 0 && nb < bars) { st.loB[nb] = Math.min(st.loB[nb], pos, stem, artDn); st.hiB[nb] = Math.max(st.hiB[nb], pos, stem, artUp); if (n.l < 48 && st.clef !== 'perc') { shMin[nb] = Math.min(shMin[nb], pos); shMax[nb] = Math.max(shMax[nb], pos); } }
        if (st.loS && nb >= 0 && nb < bars) {
          const k = slotOf(n.s), pst = st.clef === 'perc' && n.l < 192 ? pos + 7 : pos; // 打楽器のぼう（上向き）
          st.loS[k] = Math.min(st.loS[k], pos, stem, artDn); st.hiS[k] = Math.max(st.hiS[k], pos, stem, artUp, pst);
          if (n.l < 48 && st.clef !== 'perc') shS[k] = 1;
          st.stS[k] |= stem > pos || pst > pos ? 1 : stem < pos ? 2 : 0;
          // のびている間（タイの弧・つぎの小節へつづく音）
          // タイで分けて書くときは、つづきにも符頭とぼうが出る：ぼうのぶんも入れておく
          if (n.l > 0) { const kz = slotOf(n.s + n.l - 1), sx = st.clef === 'perc' ? pos : two ? (n.v === 2 ? pos - 7 : pos + 7) : chDown ? pos - 7 : pos + 7; for (let q = k + 1; q <= kz && q < st.loS.length; q++) { st.loS[q] = Math.min(st.loS[q], pos - (pos < 4 ? 2 : 0), sx); st.hiS[q] = Math.max(st.hiS[q], pos + (pos >= 4 ? 2 : 0), sx); st.stS[q] |= sx > pos ? 1 : sx < pos ? 2 : 0; } }
        }
        // 小節をまたいでのびる音（タイでつなぐ）：つづきの小節にも、その高さ（とタイの弧）を入れる
        if (nb >= 0 && n.l > 0) { const ne = Math.min(bars - 1, barOfT(Math.max(n.s, n.s + n.l - 1))); for (let b2 = nb + 1; b2 <= ne; b2++) { st.loB[b2] = Math.min(st.loB[b2], pos - (pos < 4 ? 2 : 0)); st.hiB[b2] = Math.max(st.hiB[b2], pos + (pos >= 4 ? 2 : 0)); } }
      }
      st.hiBeam = shMin.map((m, b) => (m < 4 ? shMax[b] + 7 : 0));
      // 連桁は、まとまりごとに向きが決まる：高い音と低い音がまざる小節は、上にも下にもぼうがのびるかもしれない
      // （中央線から遠い音のほうで、ぼうの向きを見つもる）
      for (let b = 0; b < bars; b++) { if (shMin[b] < 4 && shMax[b] >= 4 && !v2Bars.has(b)) { if (shMax[b] - 4 > 4 - shMin[b]) st.loB[b] = Math.min(st.loB[b], shMin[b] - 7); else st.hiB[b] = Math.max(st.hiB[b], shMax[b] + 7); } }
      if (st.loS) for (let b = 0; b < bars; b++) { if (shMin[b] < 4 && shMax[b] >= 4 && !v2Bars.has(b)) for (let k = b * SLN; k < (b + 1) * SLN; k++) { if (!shS[k]) continue; st.stS[k] = 3; if (shMax[b] - 4 > 4 - shMin[b]) st.loS[k] = Math.min(st.loS[k], shMin[b] - 7); else st.hiS[k] = Math.max(st.hiS[k], shMax[b] + 7); } }
      // 下の声部の休符は、上の声部の低い音をよけて下へ出る：そのぶんも下をあける（強弱記号がかさならないように）
      for (const b in lowV1) if (lowV1[b] < 4 && +b < bars) st.loB[b] = Math.min(st.loB[b], lowV1[b] - 7);
      if (st.loS) for (const b in lowV1) if (lowV1[b] < 4 && +b < bars) for (let k = +b * SLN; k < (+b + 1) * SLN; k++) st.loS[k] = Math.min(st.loS[k], lowV1[b] - 7);
      // スラーは、ぼうの先や符頭の上を通るので、その小節の上のあきに入れる
      // （ぼうがみんな上向きのスラーは下を通るので、下のあきに入れる：強弱記号とかさならないように）
      if (st.clef !== 'perc') for (const sl of st.part.slurs || []) {
        let pk = -99;
        let tr = 99;
        let allUp = true;
        let any = false;
        const dnB = new Set(), trB = new Map(); // 小節ごと：ぼうが下向きの音があるか・いちばん低い所
        for (const n of st.notes.concat(st.notes2, st.notes3 || [])) {
          if (n.s < sl.s || n.s > sl.e) continue;
          if (sl.v === 2 ? n.v !== 2 : sl.v === 1 && n.v === 2) continue;
          const nb = barOfT(Math.max(0, n.s));
          const pos = spellN(n, st.kcs[nb] || 0).dn - st.baseAt(nb);
          any = true;
          if (n.l < 192 && !(v2Bars.has(nb) ? n.v !== 2 : pos < 4)) { allUp = false; dnB.add(nb); }
          trB.set(nb, Math.min(trB.has(nb) ? trB.get(nb) : 99, pos - 6));
          pk = Math.max(pk, (pos < 4 && n.l < 192 ? pos + 7 : pos + 1) + 5);
          tr = Math.min(tr, pos - 6);
        }
        if (!any) continue;
        // 長いスラーは、段ごとに上か下かが決まる（その段の音のぼうがみんな上向きなら下）：段が決まってから fitLine で下のあきに入れる
        if (!allUp && sl.up !== 1 && sl.up !== -1) (st.slLate || (st.slLate = [])).push({ dnB, trB });
        for (let bb = barOfT(Math.max(0, sl.s)); bb <= barOfT(Math.max(sl.s, sl.e)) && bb < bars; bb++) if (bb >= 0) { if (allUp) st.loB[bb] = Math.min(st.loB[bb], tr); else st.hiB[bb] = Math.max(st.hiB[bb], pk); }
        if (st.loS) { const ka = slotOf(sl.s), kz = Math.min(st.loS.length - 1, slotOf(Math.max(sl.s, sl.e))); for (let k = ka; k <= kz; k++) { if (allUp) st.loS[k] = Math.min(st.loS[k], tr); else st.hiS[k] = Math.max(st.hiS[k], pk); } }
      }
      st.above = Math.max(0, hi - 10) * (SP / 2) + (hi > 9 ? 6 : 0);
      // 装飾記号・指番号・弓の記号・譜表テキストの分も、上をあける
      let stack = 0;
      for (const n of st.notes) stack = Math.max(stack, (n.art || []).filter((a) => ABOVE_ART.has(a)).length * 1.3 + (n.fg ? String(n.fg).length : 0));
      st.orn = stack;
      // 声部がとちゅうで終わっている所（小節ごと）
      st.gapB = null;
      if (st.sub === 0 && (st.part.vgap || []).length) { st.gapB = new Map(); for (const g of st.part.vgap) { const b = barOfT(Math.max(0, g.s)); if (!st.gapB.has(b)) st.gapB.set(b, []); st.gapB.get(b).push(g); } }
      // 小節ごとの、上に書く記号の数（ことば・トリルの線を、その小節の音のすぐ上に置くため）
      st.ornB = new Array(bars).fill(0);
      for (const n of st.notes) { const k = (n.art || []).filter((a) => ABOVE_ART.has(a)).length * 1.3 + (n.fg ? String(n.fg).length : 0); if (k) { const nb = barOfT(Math.max(0, n.s)); if (nb < bars) st.ornB[nb] = Math.max(st.ornB[nb], k); } }
      if (st.ornS) for (const n of st.notes) { const k = (n.art || []).filter((a) => ABOVE_ART.has(a)).length * 1.3 + (n.fg ? String(n.fg).length : 0); if (k && n.s >= 0 && n.s < bS(bars)) { const q = slotOf(n.s); st.ornS[q] = Math.max(st.ornS[q], k); } }
      st.textRoom = st.sub === 0 && (st.part.texts || []).some((x) => !x.below) ? 20 : 0;
      // 運指・勘所（音符の下）：弦楽器の指番号・指板の図、三線の工工四の字
      st.fbH = st.sub === 0 && st.part.fb && st.part.fb.marks && !st.part.perc ? { kk: 23, num: 27, dia: 59 }[st.part.fb.k] || 0 : 0;
      st.above += stack * 11 + st.textRoom;
      st.aboveX = stack * 11 + st.textRoom;
      // ギターのコード図：いちばん上の段の上に、コードネームと五線の間をあける
      if (opts.diagrams && opts.chordShape && st === staves[0] && opts.chordObjs && opts.chordObjs.some(Boolean)) { st.above += DIAG_H; st.aboveX += DIAG_H; st.diagH = DIAG_H; }
      st.belowX = 0;
      st.below = Math.max(0, -2 - lo) * (SP / 2) + (lo < -1 ? 6 : 0);
      // ピアノのペダル（Ped. ＊）：大譜表は下の段の下、ふつうは五線の下
      st.hasPed = (st.part.pedals || []).length > 0 && (st.grand ? st.sub === 1 : st.sub === 0);
      if (st.hasPed) { st.below += 16; st.belowX += 16; }
      // 小節のくり返し記号：前の小節とまったく同じなら、記号で書く
      const mr = st.part.mrep || {};
      const sig = (b) => { const a = bS(b); const z = bS(b + 1); return st.notes.concat(st.notes2, st.notes3 || []).filter((n) => n.s >= a && n.s < z).map((n) => `${n.s - a}/${n.p}/${Math.min(n.l, z - n.s)}/${n.v || 1}`).sort().join(','); };
      st.mrepSame = (b) => !!(b > 0 && mr[b] && String(mAt(b)) === String(mAt(b - 1)) && sig(b) && sig(b) === sig(b - 1) && !st.notes.concat(st.notes2, st.notes3 || []).some((n) => n.s < bS(b) && n.s + n.l > bS(b)) && !st.notes.concat(st.notes2, st.notes3 || []).some((n) => n.s < bS(b + 1) && n.s + n.l > bS(b + 1)));
      st.ottUp = st.ott && st.ott.some((q) => q.k > 0) && st.sub === 0;
      st.ottDn = st.ott && st.ott.some((q) => q.k < 0) && (st.grand ? st.sub === 1 : true);
      if (st.ottUp) { st.above += 18; st.aboveX += 18; }
      st.trl = st.clef !== 'perc' && st.sub === 0 && (st.part.trills || []).length > 0; // トリルの波線
      const trR = st.trl ? ((st.part.trills || []).some((q) => q.a != null) ? 40 : 30) : 0;
      if (st.trl) { st.above += trR; st.aboveX += trR; }
      // 段ごとに、その段にあるものだけ上をあける（ことば・8va・トリルがない段は、つめる）
      if (st.loS) st.loBS = st.loB.slice(); // あとで（段が決まってから）下げたぶんが わかるように
      st.x0 = { od: !!st.ottDn, tx: st.textRoom, ot: st.ottUp, tr: st.trl, r: trR, base: st.aboveX - st.textRoom - (st.ottUp ? 18 : 0) - trR - stack * 11 };
      if (st.ottDn) { st.below += 18; st.belowX += 18; }
      if (st.clef === 'tab') { st.above = 0; st.below = 0; st.hasPed = false; st.ottUp = st.ottDn = false; st.textRoom = 0; st.orn = 0; st.hasLyr = false; st.lyrN = 0; st.hasDyn = false; st.dynAbove = false; st.mrepSame = () => false; }
    }

    // ---- 小節ごとの「音の始まる位置」と自然な幅 ----
    const barStartTick = (b) => (b === 0 && pickup ? bL(0) - pickup : 0);
    const barInfo = [];
    textW = (t) => [...String(t || '')].reduce((a, c) => a + (c.charCodeAt(0) > 255 ? 12 : 7), 0);
    for (let b = 0; b < bars; b++) {
      const set = new Set([barStartTick(b), bL(b)]);
      // 拍子・調が変わる小節は、頭に記号を書く場所をとる
      const keyChg = b > 0 && staves.some((st) => st.kcs[b] !== st.kcs[b - 1]);
      const mChg = b > 0 && ((SI ? SI.piece[b] === 0 && String(SI.om[b]) !== String(SI.om[b - 1]) : String(mAt(b)) !== String(mAt(b - 1))) || (!!addAt(b) && String(addAt(b)) !== String(addAt(b - 1))));
      let chgRoom = 0;
      if (keyChg) chgRoom += Math.max(...staves.map((st) => kcW(st.kcs[b - 1], st.kcs[b])));
      const clefChg = b > 0 && staves.some((st) => st.clefChg && st.clefChg[b] && st.clefAt(b) !== st.clefAt(b - 1));
      if (clefChg) chgRoom += 22;
      if (mChg) chgRoom += addAt(b) ? addW(addAt(b)) + 8 : 20 + (Math.max(String(mAt(b)[0]).length, String(mAt(b)[1]).length) > 1 ? 10 : 0);
      let accRoom = 0;
      const need = new Map(); // 位置 → { w: 文字のはば, acc: 臨時記号がつくか }
      for (const st of staves) {
        const comb = new Map(); // 位置 → 2つの声部の臨時記号（いっしょに列をならべる）
        const v1lo = new Map();
        const v2hi = new Map();
        const ev2 = st.has2[b] ? new Set(st.bars2[b]) : null;
        // 臨時記号がつく音：書くときと同じく、小節の中で前に出た♯・♭・♮もおぼえて数える（♭のあとの♮なども）
        const needAcc = new Map();
        if (st.clef !== 'perc' && !st.part.slash) {
          const kA = keyAccOf(st.kcs[b] || 0);
          const bAcc = {};
          for (const ev of [...st.evAt(b)].sort((x, y) => x.pos - y.pos)) {
            if (!ev.pitches) continue;
            const list = [];
            for (const p of ev.pitches) {
              const sp = ev.enh ? spellPref(p, st.kcs[b] || 0, ev.enh) : spellEv(ev, p, st.kcs[b] || 0);
              const cur = sp.dn in bAcc ? bAcc[sp.dn] : kA[sp.letter];
              if (cur !== sp.acc && !ev.tieEnd) { list.push(sp.dn); bAcc[sp.dn] = sp.acc; }
            }
            if (list.length) needAcc.set(ev, list);
          }
        }
        for (const ev of st.evAt(b)) {
          if (ev.pos < barStartTick(b)) continue;
          set.add(ev.pos);
          if (ev2 && ev.pitches && st.clef !== 'perc') {
            const dns = ev.pitches.map((p) => spellEv(ev, p, st.kcs[b] || 0).dn);
            if (ev2.has(ev)) v2hi.set(ev.pos, Math.max(v2hi.get(ev.pos) ?? -1e9, ...dns)); else v1lo.set(ev.pos, Math.min(v1lo.get(ev.pos) ?? 1e9, ...dns));
          }
          const n = need.get(ev.pos) || { w: 0, acc: false, pre: 0 };
          if (needAcc.has(ev)) {
            // 臨時記号の列の数（和音で近い音に臨時記号が2つ以上あると、左へ何列もならぶ）
            const ds = needAcc.get(ev).slice().sort((x, y) => y - x);
            let col = 0;
            let mx = 0;
            let last = 1e9;
            for (const d of ds) { col = last - d < 6 ? col + 1 : 0; last = d; mx = Math.max(mx, col); }
            const all = ev.pitches.map((p) => spellEv(ev, p, st.kcs[b] || 0).dn).sort((x, y) => x - y);
            const second = all.some((d, i) => i && d - all[i - 1] === 1); // 2度の和音は符頭が左右にずれる
            n.acc = Math.max(+n.acc || 0, mx + 1 + (second ? 1 : 0));
            if (ev2) { const c = comb.get(ev.pos) || []; c.push(...ds); comb.set(ev.pos, c); }
          }
          // 装飾音符・アルペジオは、音の前に場所をとる
          if (ev.first && ev.pitches) n.pre = Math.max(n.pre || 0, (ev.gr != null ? 6 + 9 * grOf(ev.gr).length : 0) + ((ev.art || []).includes('arp') ? 9 : 0));
          if (ev.first && st.sub === 0) {
            if (st._anyLy == null) st._anyLy = st.notes.some((x) => x.ly); // 1回だけしらべる（音の数×音の数にならないように）
            const ly = ev.ly || (st._anyLy ? '' : st.lyrics[ev.syll]);
            n.w = Math.max(n.w, textW(ly), textW(ev.ly2 || ''), textW(ev.ly3 || ''), nameOf && st.clef !== 'perc' && ev.pitches ? ev.pitches.length * 11 : 0);
          }
          // TAB譜：2けたのフレットの数字（10・12 など）は、となりの数字とくっつかないはばをとる
          if (st.clef === 'tab' && st.frets && ev.first && ev.pitches && ev.pitches.some((p) => { const q = st.frets.get(ev.src + ':' + p); return q && q.f >= 10; })) n.w = Math.max(n.w, 21);
          if (ev.t2) n.t2 = 44; // 2つの音のトレモロ：あいだに連桁をわたす場所
          need.set(ev.pos, n);
          if (ev.pitches && ev.pos === barStartTick(b) && (n.acc || n.pre)) accRoom = Math.max(accRoom, (+n.acc || 0) * 9 + (n.pre || 0));
        }
        // 2つの声部が同じ時に臨時記号をもつ：列をいっしょにならべるので、そのぶん左をあける
        for (const [pos, ds] of comb) {
          const srt = [...new Set(ds)].sort((x, y) => y - x);
          let col = 0;
          let mx = 0;
          let last = 1e9;
          for (const d of srt) { col = last - d < 6 ? col + 1 : 0; last = d; mx = Math.max(mx, col); }
          const n = need.get(pos);
          if (n) { n.acc = Math.max(+n.acc || 0, mx + 1 + (srt.length > 1 ? 1 : 0)); if (pos === barStartTick(b)) accRoom = Math.max(accRoom, n.acc * 9 + (n.pre || 0)); }
        }
        // 上の声部が下の声部と2度以内（または交差）：上の声部を右へずらすので、そのぶん広く
        for (const [pos, lo1] of v1lo) { const hi2 = v2hi.get(pos); if (hi2 != null && lo1 - hi2 <= 1) { const n = need.get(pos); if (n) n.w = Math.max(n.w, 26); } }
      }
      if (edit && edit.cursor != null && edit.cursor < bS(bars) && barOfT(edit.cursor) === b) set.add(edit.cursor - bS(b));
      // 1小節にいくつものコード：コードが変わる位置にも場所をとり、コードネームが重ならないように
      const cso = opts.chordObjs && opts.chordObjs[b] && opts.chordObjs[b].segs;
      if (cso && cso.length > 1) for (const sg of cso) { const at = sg.o; if (at >= bL(b)) continue; set.add(at); const n = need.get(at) || { w: 0, acc: false, pre: 0 }; n.w = Math.max(n.w, textW(sg.name) + 4); need.set(at, n); }
      const ticks = [...set].sort((a, c) => a - c);
      const segW = [];
      const segP = []; // のびちぢみする分（d：音の長さの間隔）・ちぢまない分（m：歌詞の幅、f：臨時記号・装飾音の場所）
      for (let i = 0; i < ticks.length - 1; i++) {
        const a = need.get(ticks[i]) || { w: 0 };
        const z = need.get(ticks[i + 1]) || { w: 0, acc: false };
        // 音の長さに合った間隔・歌詞が重ならない間隔・臨時記号の分
        // どんなにつめても、符頭どうしがかさならない間隔（符頭のはば＋少し）はのこす
        const minGap = Math.max((a.w + z.w) / 2 + 5, 10.5, a.t2 || 0);
        segW.push(Math.max(spaceFor(ticks[i + 1] - ticks[i]) * SPC, minGap) + (+z.acc || 0) * 9 + (z.pre || 0));
        segP.push({ d: spaceFor(ticks[i + 1] - ticks[i]) * SPC, m: minGap, f: (+z.acc || 0) * 9 + (z.pre || 0) });
      }
      const nat = 14 + chgRoom + accRoom + segW.reduce((a, w) => a + w, 0) + 6;
      barInfo.push({ ticks, segW, segP, nat, accRoom, chgRoom, keyChg, mChg, clefChg });
    }
    // ---- とても音の多い小節：1段に入らないときは、拍の切れ目で2段（以上）に分けて書く ----
    const STRICT = !!opts.strictBreaks && !PART && !SI && !opts.perLine && !opts.continuous && (opts.breaks || []).length > 0;
    if (!SI && !PART && !opts.noSplit && !STRICT) {
      const room = width - 150; // 2段目からの、小節を書ける幅（だいたい）
      const plan = new Map();
      for (let b = 0; b < barInfo.length && b < bars; b++) {
        const bi = barInfo[b];
        if (!bi || bi.nat <= room * 1.08 || (b === 0 && pickup) || !bi.ticks || bi.ticks.length < 4) continue;
        if (WIN && (b < WIN[0] || b >= WIN[1])) continue;
        const k = Math.ceil(bi.nat / (room * 0.92));
        const beat = beatOf(mAt(b));
        let acc = 14 + bi.chgRoom + bi.accRoom;
        const xs2 = [acc];
        for (let i = 1; i < bi.ticks.length; i++) { acc += bi.segW[i - 1]; xs2.push(acc); }
        const cuts = [];
        for (let i = 1; i < k; i++) {
          const target = (bi.nat * i) / k;
          let best = null;
          let bd = Infinity;
          bi.ticks.forEach((t, j) => {
            if (t <= 0 || t >= bL(b) || t % beat || (cuts.length && t <= cuts[cuts.length - 1] + beat - 1)) return;
            const dd = Math.abs(xs2[j] - target);
            if (dd < bd) { bd = dd; best = t; }
          });
          if (best != null && bd < room * 0.5) cuts.push(best);
        }
        if (cuts.length) plan.set(b, cuts);
      }
      if (plan.size) return renderSplit(opts, plan);
    }

    // ---- 段組み（1段に何小節入れるか） ----
    const left = 16;
    const kcMax = Math.max(0, ...staves.flatMap((s) => s.kcs.map(Math.abs)));
    // 移調楽器は、名前の下の行に「in B♭」（浄書のきまり）
    const partIn = (st) => (st.tr % 12 ? `in ${['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'][((-st.tr % 12) + 12) % 12]}` : '');
    const partLabel = (st) => st.part.name;
    // パート名（1段目は名前と「in B♭」の2行、2段目からは短い名前）
    // ♭・♯ は日本語の字体で書かれて、右があきすぎる：つぎの字をつめる
    const escA = (t) => esc(t).replace(/([♭♯♮])(.?)/g, (m, a, c) => `<tspan dx="-0.1em">${a}</tspan>${c ? `<tspan dx="-0.3em">${c}</tspan>` : ''}`);
    const pnameSvg = (st, x, y, first) => {
      const nm = first ? partLabel(st) : partShort(st);
      const sub0 = first ? partIn(st) : '';
      const sub = sub0 && !nm.includes(sub0) ? sub0 : ''; // 名前に「in F」が入っていれば、書かない
      const da = st.part.id != null ? ` data-id="${esc(String(st.part.id))}"` : ''; // ダブルクリックで、そのパートの設定をひらく
      if (!sub) return `<text x="${x}" y="${y + (PNK - 1) * 3}" text-anchor="end" font-size="${11 * PNK}" fill="#111" class="pname"${da}>${escA(nm)}</text>`;
      return `<text x="${x}" y="${y - 5.5 * PNK}" text-anchor="end" font-size="${11 * PNK}" fill="#111" class="pname"${da}>${escA(nm)}</text><text x="${x}" y="${y + 7 * PNK}" text-anchor="end" font-size="${10 * PNK}" fill="#111" class="pname"${da}>${escA(sub)}</text>`;
    };
    // 2段目からは短い名前（Fl.・Vn. など）
    const partShort = (st) => st.part.short || ([...st.part.name].length <= 4 ? st.part.name : [...st.part.name].slice(0, 3).join('') + '.');
    // パートの仲間（木管・金管・弦…）のかっこ
    const BRK = new Set(['ww', 'br', 'perc', 'vo', 'str']);
    // MusicXML の <part-group> を読んだ曲（どれかのパートに grp がある）は、そのまとまりのとおりに。ないときは楽器のなかまで
    const GRP = opts.parts.some((p) => Number.isInteger(p.grp));
    const groupsOf = (list) => {
      const gs = [];
      if (GRP) {
        list.forEach((st, si) => { const k = st.part.grp || 0, g = gs[gs.length - 1]; if (k && g && g.fam === 'g' + k && g.z === si - 1) g.z = si; else if (k) gs.push({ fam: 'g' + k, a: si, z: si }); });
        return gs;
      }
      list.forEach((st, si) => {
        const fam = st.part.family;
        const g = gs[gs.length - 1];
        if (fam && BRK.has(fam) && g && g.fam === fam && g.z === si - 1) g.z = si;
        else if (fam && BRK.has(fam)) gs.push({ fam, a: si, z: si });
      });
      return gs;
    };
    const groups = groupsOf(staves);
    const brk = groups.some((g) => g.z > g.a) ? 9 : 0;
    // 大譜表の波かっこ（ブレース）は、五線の左の外に書く。そのぶん、五線を右へよせる
    const grd = staves.some((s) => s.grand) ? 10 : 0;
    const nameW = (staves.length > 1 ? Math.min(130 * PNK, Math.max(0, ...staves.filter((st) => st.sub === 0).map((st) => Math.max(textW(partLabel(st)), textW(partIn(st))) * 0.95 * PNK)) + 10) + brk : 0) + grd;
    const nameW2 = (staves.length > 1 && !opts.noShortNames ? Math.min(60 * NK, Math.max(0, ...staves.filter((st) => st.sub === 0).map((st) => textW(partShort(st)) * 0.95 * PNK)) + 10) + brk : brk) + grd;
    const headW = (first) => 34 + kcMax * 8.5 + (first ? 26 + nameW : 6 + nameW2);
    // 全部の段が「くり返し記号」の小節は、せまくする
    for (let b = 1; b < bars; b++) {
      if (staves.length && staves.every((st) => st.mrepSame && st.mrepSame(b))) {
        const bi = barInfo[b];
        bi.mr = true;
        bi.ticks = [barStartTick(b), bL(b)];
        bi.segW = [60];
        bi.segP = null;
        bi.accRoom = 0;
        bi.nat = 14 + bi.chgRoom + 60 + 6;
      }
    }
    // 長い休みをまとめる（パート譜）：休みだけの小節が2つ以上つづいたら、1つの小節に「太い線と数字」
    // パート譜では、コードネームがあっても休みはまとめる（休んでいる人にコードはいらない）
    if (opts.mmRest) {
      const quiet = (b) => staves.every((st) => !st.notes.concat(st.notes2, st.notes3 || []).some((n) => n.s < bS(b + 1) && n.s + n.l > bS(b)) && !(st.part.dyn || []).some((d) => d.t >= bS(b) && d.t < bS(b + 1)) && !(st.part.texts || []).some((t) => t.t >= bS(b) && t.t < bS(b + 1)));
      const plain = (b) => !barInfo[b].keyChg && !barInfo[b].mChg && !(opts.rehearsal && opts.rehearsal[b]) && !(opts.tempos && opts.tempos[b]) && !(opts.words && opts.words[b]) && !(rep.start || []).includes(b) && !rep.volta[b] && !(!PART && chords && chords[b]) && !['segno', 'coda'].some((k) => hasJ(k) && J[k] === b);
      const breakAfter = (b) => (rep.end || []).includes(b) || ['fine', 'tocoda', 'dc', 'ds'].some((k) => hasJ(k) && J[k] === b);
      for (let r0 = pickup ? 1 : 0; r0 < bars; r0++) {
        if (!quiet(r0) || (r0 > 0 && breakAfter(r0 - 1) && false)) continue;
        let r1 = r0 + 1;
        while (r1 < bars && quiet(r1) && plain(r1) && !breakAfter(r1 - 1)) r1++;
        if (r1 - r0 >= 2) {
          barInfo[r0].mm = r1 - r0;
          barInfo[r0].nat = Math.max(90, 14 + barInfo[r0].chgRoom + 70);
          for (let r = r0 + 1; r < r1; r++) { barInfo[r].hide = true; barInfo[r].nat = 0; }
          r0 = r1 - 1;
        }
      }
    }
    // 段組み：自分で入れた改行（breaks）ごとに区切って、その中で1段に入る小節を決める
    const lines = [];
    const forced = [...new Set([...(opts.breaks || []), ...Object.keys(SS || {})].map(Number).filter((x) => x > 0 && x < bars))].sort((x, y) => x - y); // 大きさを変えた段は、その小節から始める
    // パート譜の1段の小節の目安 [すくなくとも, おおくても]（opts.barsPerLine：数、または [下, 上]）
    const BPL = PART && opts.barsPerLine ? (Array.isArray(opts.barsPerLine) ? opts.barsPerLine : [Math.max(1, Math.floor(opts.barsPerLine)), Math.max(1, Math.ceil(opts.barsPerLine))]) : null;
    const folded = []; // 原譜の区切りどおりにすると読めなくなるので、2段以上に分けた区切り（はじめの小節）
    const chunk = (a, z) => {
      if (STRICT && !barInfo.slice(a, z).some((x) => x.hide)) {
        // 原譜の区切りどおり：区切りのあいだを、つめる → 小さくする（0.6倍まで）で、必ず1段に入れる。
        // それでも16分音符の間が五線の間1つぶんより せまくなる（読めない）ときだけ、ふつうの段組みにする
        const head = headW(lines.length === 0);
        const fixW = (bi) => 20 + bi.accRoom + bi.chgRoom;
        const minW = (bi) => { if (!bi.segP) return bi.nat * 0.75; let w = fixW(bi); for (const q of bi.segP) w += Math.max(q.d * 0.5, q.m) + q.f; return w; };
        let need = 0, nat = 0, gap = Infinity;
        for (let b = a; b < z; b++) { const bi = barInfo[b]; need += minW(bi); nat += bi.nat; for (const w of bi.segW || []) gap = Math.min(gap, w); }
        const room = (s) => width / s - left - head - 10;
        const s0 = SS && +SS[a] > 0 ? sAt(a) : 1;
        let s = s0;
        if (need > room(s0)) {
          let lo = 0.6, hi = s0;
          for (let it = 0; it < 30; it++) { const mid = (lo + hi) / 2; if (need > room(mid)) hi = mid; else lo = mid; }
          s = lo;
        }
        // 0.6倍でも つめきれない：全部を同じ割合でつめる。いちばんせまい音の間が、五線の間（8）より せまくなるなら読めない
        const ok = need <= room(s) * 1.001 || (gap * room(s)) / nat >= 8;
        if (ok) {
          if (s < 0.999 && !(SS && +SS[a] > 0)) AS[a] = Math.round(s * 1000) / 1000;
          lines.push([a, z]);
          return;
        }
        folded.push(a);
      }
      if (opts.perLine) {
        for (let b = a; b < z; b += opts.perLine) lines.push([b, Math.min(z, b + opts.perLine)]);
        return;
      }
      // いちばんよい改行の場所を、曲全体を見て決める（どの段も同じくらいの詰まり具合に）
      const n = z - a;
      const best = new Array(n + 1).fill(Infinity);
      const from = new Array(n + 1).fill(-1);
      best[0] = 0;
      for (let i = 0; i < n; i++) {
        if (best[i] === Infinity) continue;
        const avail = width / sAt(a + i) - left - headW(lines.length === 0 && i === 0) - 10; // 小さくした段は、そのぶん多く入る
        let w = 0;
        for (let j = i + 1; j <= n; j++) {
          w += barInfo[a + j - 1].nat;
          // 少しだけなら、つめて入れる（8%まで）。1小節だけの段になりそうなときは、2小節目を 30% までつめて入れる
          // （30% つめても、16分音符の間は五線の間 2つぶん＝ふつうの楽譜の間隔より せまくならない）
          const two = j === i + 2 && !barInfo[a + i].mm && !barInfo[a + j - 1].mm;
          if (w > avail * (two ? 1.3 : 1.08) && j > i + 1) break;
          if (j < n && barInfo[a + j].hide) continue; // まとめた休みの途中では改行しない
          const fill = w / avail;
          const lastLine = j === n && z === bars;
          // ゆるすぎる段・きつすぎる段ほど悪い。さいごの段は短くてもよいが、短すぎはさける
          let bad = fill > 1 ? (fill - 1) * (fill - 1) * (two && fill > 1.08 ? 300 : 900) : lastLine ? (fill < 0.6 ? (0.6 - fill) * (0.6 - fill) * 150 : 0) : (1 - fill) * (1 - fill) * (BPL ? 30 : 100); // さいごの段が短くなりすぎるなら、前の段から小節を回して、つり合わせる
          if (BPL) {
            // パート譜：1段の小節の目安（ふつう 4〜5）。長い休みは 1小節と数えて、その段は2つ多くてもよい。
            // 音がこまかくて、目安より少ない小節で段がいっぱいになるときは、少なくてもよい
            let cnt = 0, mmIn = false; for (let q = a + i; q < a + j; q++) { if (barInfo[q].hide) continue; cnt++; if (barInfo[q].mm) mmIn = true; }
            const lo = BPL[0], hi = BPL[1] + (mmIn ? 2 : 0);
            if (cnt > hi) bad += (cnt - hi) * (cnt - hi) * 22;
            else if (cnt < lo && fill < 0.82 && !lastLine) bad += (lo - cnt) * (lo - cnt) * 22;
          }
          if (j - i === 1 && n > 1 && !barInfo[a + i].mm) bad += lastLine ? 24 : 6; // 1小節だけの段（とくに、さいごの段）は、なるべくつくらない
          bad += 12; // 段の数はなるべく少なく
          if (PART) {
            // パート譜：練習番号（リハーサル記号）や長い休みのあとは、段の頭から始めると読みやすい。4小節ごとの区切りもそろえる
            const nb = a + j; // 次の段のはじめの小節
            if (j < n && opts.rehearsal && opts.rehearsal[nb]) bad -= 9;
            if (j < n && nb > 0 && barInfo[nb - 1].hide) bad -= 3; // 長い休みのすぐあと
            const cnt = j - i;
            if (cnt >= 2 && !barInfo[a + i].mm) bad -= cnt % 4 === 0 ? 3 : cnt % 2 === 0 ? 1 : 0;
          }
          if (best[i] + bad < best[j]) { best[j] = best[i] + bad; from[j] = i; }
        }
      }
      const loc = [];
      for (let j = n; j > 0; j = from[j]) loc.unshift([a + from[j], a + j]);
      lines.push(...loc);
    };
    if (opts.continuous) {
      // 横に1列（右へ進んでいく）：段の幅を、小節の長さの合計にする
      lines.push([0, bars]);
      width = left + headW(true) + 10 + barInfo.reduce((q, x) => q + x.nat, 0) + 12;
      OUTW = width * scale;
    } else {
      if (WIN) {
        // 窓の前と後ろは「書かない段」として1つずつ置く（段の番号の意味をかえないため）
        if (WIN[0] > 0) lines.push([0, WIN[0]]);
        const cuts = [WIN[0], ...forced.filter((x) => x > WIN[0] && x < WIN[1]), WIN[1]];
        for (let c = 0; c < cuts.length - 1; c++) chunk(cuts[c], cuts[c + 1]);
        if (WIN[1] < bars) lines.push([WIN[1], bars]);
      } else {
        const cuts = [0, ...forced, bars];
        for (let c = 0; c < cuts.length - 1; c++) chunk(cuts[c], cuts[c + 1]);
      }
    }


    const chordRow = chords && chords.some(Boolean) ? 16 : 0;
    const anyVolta = Object.keys(rep.volta || {}).length > 0;
    const anyReh = !!(opts.rehearsal && Object.keys(opts.rehearsal).some((k) => +k < bars));
    // パート譜：コードネームやリハーサル記号のない段では、そのぶんの場所をとらない（1ページにたくさんの段が入る）
    // 1番/2番かっこを、コードネームや速さのことば（同じ小節にあるとき）の上へ上げるぶん
    const voltaUpOf = (line) => {
      if (!anyVolta) return 0;
      const [b0, b1] = lines[line];
      let ch = false, tw = false, vo = false, tx = false;
      for (let b = b0; b < b1; b++) { if (barInfo[b].hide || !rep.volta[b]) continue; vo = true; if (chords && chords[b]) ch = true; if ((opts.words && opts.words[b]) || (b > 0 && opts.tempos && opts.tempos[b])) { tw = true; if (parts[0] && (parts[0].texts || []).some((x) => x.t >= bS(b) && x.t < bS(b + 1))) tx = true; } }
      return vo ? (ch ? 10 : 0) + (tw ? 15 : 0) + (tx ? 18 : 0) : 0;
    };
    const topRowOf = (line) => topRow0(line) + voltaUpOf(line);
    const topRow0 = (line) => {
      const [b0, b1] = lines[line];
      let ch = false, rh = false;
      for (let b = b0; b < b1; b++) { if (barInfo[b].hide) continue; if (chords && chords[b] && !barInfo[b].mm) ch = true; if (opts.rehearsal && opts.rehearsal[b] != null && opts.rehearsal[b] !== '') rh = true; }
      // フルスコアも：練習番号のない段では、そのぶんの場所をとらない（曲名と楽譜のあいだが、むだにあかないように）
      // 長い速さのことばが2つ近くにある段：2つ目を上にかさねるぶんをあけておく
      let stack2 = 0;
      let prevW = -9; // この段に、速さのことば・♩＝ があるか
      { let prev = -9; for (let b = b0; b < b1; b++) { const w = (opts.words && opts.words[b] ? boldW(opts.words[b], 13.5) : 0) + (b > 0 && opts.tempos && opts.tempos[b] ? 60 : 0) + (b === 0 && line === 0 ? 0 : 0); if (!w) continue; if (w > 180 && b - prev <= 3) stack2 = 17; prev = b; prevW = b; } }
      if (!PART) return stack2 + (ch ? chordRow : 0) + (anyVolta ? 16 : 0) + (anyJump ? 18 : 0) + (opts.marks ? 16 : 0) + (rh ? (ch ? 27 : 22) : 0) + (TK > 1 && (rh || prevW > -9) ? (TK - 1) * 20 : 0); // コードネームのある段は、リハーサル記号の四角がコードにふれないぶんを足す
      return stack2 + (ch ? 16 : 0) + (anyVolta ? 16 : 0) + (anyJump ? 18 : 0) + (opts.marks ? 16 : 0) + (rh ? 28 : 0);
    };
    const chordRowOf = (line) => { if (!PART) return chordRow; const [b0, b1] = lines[line]; for (let b = b0; b < b1; b++) if (!barInfo[b].hide && !barInfo[b].mm && chords && chords[b]) return 16; return 0; };
    let PADL = 0; // ページを下までうめるために、五線ごとに足すあき（段ごと）
    const TIGHT = !!opts.tight; // フルスコア：五線と五線のあいだを、ぶつからない分だけにつめる（五線を大きく書けるように）
    const staffH = (st) => st.clef === 'tab' ? (st.tab.length - 1) * 12 + 24 + (st.sub === 0 ? 8 : 0) : (st.clef === 'perc' ? (TIGHT ? 8 : 9.5) : st.grand && st.sub === 0 ? 8.5 : PART || TIGHT ? 8.5 : 10.5) * SP + (nameOf && st.clef !== 'perc' ? 15 : 0) + (fingOn(st) ? FROOM : 0) + (st.hasLyr ? 18 + (st.lyrN - 1) * LYR_GAP : 0) + (st.hasDyn ? 18 : 0) + (st.clef !== 'tab' ? st.fbH || 0 : 0) + st.above + st.below + (st.adj != null ? st.adj : PADL) - (st.sq || 0);
    const dynRoom = (st) => (st.dynAbove ? 18 : 0); // 上に強弱を書くぶん
    // 空の段をかくす（フルスコア）：2段目からは、その段で音のないパートを書かない
    const busy = (st, a, z) => st.notes.concat(st.notes2, st.notes3 || []).some((n) => n.s < z && n.s + n.l > a) || (st.part.dyn || []).some((d) => d.t >= a && d.t < z);
    const vis = lines.map(([b0, b1], line) => {
      if (line === 0 || !opts.hideEmpty || staves.length < 3) return staves;
      const a = bS(b0);
      const z = bS(b1);
      const keep = new Set(staves.filter((st) => busy(st, a, z)).map((st) => st.pi));
      const v = staves.filter((st) => keep.has(st.pi));
      return v.length ? v : staves.slice(0, 1);
    });
    // 段ごとに、その段の音だけで上下のあきを決める（低い音がない段は、歌詞が五線の近くに来る）
    // 五線と五線の間隔を、数字で決める（原譜どおりに組むとき）。上の五線のいちばん上の線から、この五線のいちばん上の線まで（五線のすきま何個分）
    //   opts.staffGap＝{ パートの id: 個数 }（大譜表の下の段は「id/2」）・opts.evenStaves＝ぜんぶの段を同じ個数に
    const GAPS = !PART && ((opts.staffGap && Object.keys(opts.staffGap).length) || +opts.evenStaves > 0) ? { m: opts.staffGap || {}, e: +opts.evenStaves > 0 ? +opts.evenStaves : 0 } : null;
    const gapWant = (st) => { if (!GAPS || st.clef === 'tab') return 0; const v = +GAPS.m[st.grand && st.sub ? st.part.id + '/2' : st.part.id]; return v >= 4 && v <= 80 ? v : GAPS.e >= 4 && GAPS.e <= 80 ? GAPS.e : 0; };
    const fitLine = (line) => { fitLine0(line); if (!GAPS) return; const V = vis[line]; for (const st of V) st.adj = null; const P0 = PADL; PADL = 0;
      for (let i = 0; i + 1 < V.length; i++) { const u = V[i], l = V[i + 1], g = gapWant(l); if (!g || u.clef === 'tab') continue; u.adj = g * SP - (staffH(u) - u.above - dynRoom(u) + l.above + dynRoom(l)); }
      PADL = P0; };
    const fitLine0 = (line) => {
      const [b0, b1] = lines[line];
      for (const st of vis[line]) {
        if (st.clef === 'tab' || !st.loB) continue;
        let lo = 0;
        let hi = 8;
        // この段の中では、ぼうがみんな上向きのスラー：下を通るので、下のあきに入れる（ペダル・強弱記号とかさならないように）
        if (st.slLate) for (const q of st.slLate) {
          let tr = 99, dn = false;
          for (let b = b0; b < b1; b++) { if (q.dnB.has(b)) dn = true; if (q.trB.has(b)) tr = Math.min(tr, q.trB.get(b)); }
          if (!dn && tr < 99) for (let b = b0; b < b1; b++) if (q.trB.has(b)) st.loB[b] = Math.min(st.loB[b], tr);
        }
        for (let b = b0; b < b1; b++) { lo = Math.min(lo, st.loB[b]); hi = Math.max(hi, st.hiB[b]); }
        if (st.x0) {
          const a = bS(b0);
          const z = bS(b1);
          st.textRoom = st.x0.tx && (st.part.texts || []).some((x) => !x.below && x.t >= a && x.t < z) ? st.x0.tx : 0;
          st.ottUp = !!(st.x0.ot && st.ott.some((q) => q.k > 0 && q.e > a && q.s < z));
          st.trl = !!(st.x0.tr && st.part.trills.some((q) => q.e > a && q.s < z));
          st.txTr = st.textRoom && st.trl ? 14 : 0; // ことばとトリルの線が両方ある段は、2段ぶんあける
          // 記号（アクセント・指番号など）を重ねる数も、この段の小節だけで決める（曲のどこかに多い所があっても、ほかの段はつめる）
          let stk = 0; for (let b = b0; b < b1; b++) stk = Math.max(stk, st.ornB[b] || 0);
          st.aboveX = st.x0.base + stk * 11 + st.textRoom + (st.ottUp ? 18 : 0) + (st.trl ? st.x0.r : 0) + st.txTr;
        }
        st.above = Math.max(0, hi - 10) * (SP / 2) + (hi > 9 ? 6 : 0) + st.aboveX;
        // フルスコア（つめて組む）：8vb も、その段にあるときだけ下をあける（曲のどこかに1つあるだけで、ぜんぶの段が広がらないように）
        let bx = st.belowX;
        if (TIGHT && st.x0 && st.x0.od) { st.ottDn = st.ott.some((q) => q.k < 0 && q.e > bS(b0) && q.s < bS(b1)); if (!st.ottDn) bx -= 18; }
        st.below = Math.max(0, -2 - lo) * (SP / 2) + (lo < -1 ? 6 : 0) + bx;
      }
      // 下の段の高い音のぶん：上の段の下に何も書かないとき（強弱・歌詞・ペダル・指番号・音名がない）は、
      // そこのあきを先に使う。高い音があるたびに、段の間が広がりすぎないように（20 まで）
      const V = vis[line];
      V.forEach((u, i) => {
        const l = V[i + 1];
        u.sq = 0;
        // 大譜表（ピアノなど）の上の段と下の段のあいだ：
        // 今までは「ふつうのあき」＋「強弱のぶん」＋「上の段の低い音」＋「下の段の高い音」をぜんぶ足していたので、
        // 音が少しはみ出すだけで広がりすぎた。はみ出した音は、まず「ふつうのあき」の中に入れる。
        // 小節ごとに「はみ出しの合計＋すきま」と「ふつうのあき（強弱のある小節はそのぶんも）」の大きいほうをとる
        if (l && !TIGHT && u.grand && u.sub === 0 && l.grand && u.clef !== 'tab' && l.clef !== 'tab' && u.loB && l.hiB
          && !u.hasLyr && !u.hasPed && !u.ottDn && !u.fbH && !fingOn(u) && !(nameOf && u.clef !== 'perc')) {
          const fLo = (lo) => Math.max(0, -2 - lo) * (SP / 2) + (lo < -1 ? 6 : 0), fHi = (hi) => Math.max(0, hi - 10) * (SP / 2) + (hi > 9 ? 6 : 0);
          const BASE = 4.5 * SP, DYN = u.hasDyn ? 18 : 0, GAP = 14;
          let lo = 0, hi = 8, stk = 0;
          for (let b = b0; b < b1; b++) { lo = Math.min(lo, u.loB[b]); hi = Math.max(hi, l.hiB[b]); stk = Math.max(stk, (l.ornB && l.ornB[b]) || 0); }
          const kB = Math.max(0, (u.below || 0) - fLo(lo)), kA = Math.max(0, (l.above || 0) - fHi(hi) - stk * 11); // 音いがいのぶん（記号・ことばなど）
          const fixedTop = l.dynAbove || l.textRoom || l.ottUp || l.trl || l.diagH;
          const a0 = bS(b0), z0 = bS(b1);
          const dynIn = (b) => { if (!DYN) return false; const a = bS(Math.max(b0, b - 1)), z = bS(Math.min(b1, b + 2)); return (u.part.dyn || []).some((d) => d.t >= a && d.t < z) || (u.part.hairpins || []).some((h) => h.e >= a && h.s < z); };
          const near = (arr, b, f, z) => { let v = z; for (let q = Math.max(b0, b - 1); q <= Math.min(b1 - 1, b + 1); q++) v = f(v, arr[q]); return v; };
          let need = BASE;
          for (let b = b0; b < b1; b++) {
            const d = dynIn(b) ? DYN : 0;
            const bb = fLo(near(u.loB, b, Math.min, 0)) + kB;
            const aa = fixedTop ? (l.above || 0) : fHi(near(l.hiB, b, Math.max, 8)) + (l.ornB ? near(l.ornB, b, (v, x) => Math.max(v, x || 0), 0) : 0) * 11 + kA;
            need = Math.max(need, BASE + d, bb + aa + d + GAP);
          }
          u.sq = Math.max(0, Math.min(BASE + DYN + (u.below || 0) + (l.above || 0) - need, DYN + (u.below || 0) + (l.above || 0)));
          return;
        }
        // フルスコア（つめて組む）：上の段の下に出るもの（低い音・強弱）と、下の段の上に出るもの（高い音・記号・ことば）を、
        // 小節ごとに見て、ぶつからない分だけ あける。何もない所は、五線1つぶんくらいまで つめる（五線を大きく書けるように）
        if (l && TIGHT && u.clef !== 'tab' && l.clef !== 'tab' && u.loB && l.hiB && !u.hasLyr && !u.fbH && !fingOn(u) && !(nameOf && u.clef !== 'perc') && !l.diagH && !l.dynAbove && !u.dynAbove) {
          const eLo = (lo) => (lo < 0 ? -lo * (SP / 2) + 4 : 0), eHi = (hi) => (hi > 8 ? (hi - 8) * (SP / 2) + 4 : 0); // 五線の外に出ている長さ（符頭の半分も入れる）
          const BASE = ((u.clef === 'perc' ? 8 : 8.5) - 4) * SP, DYN = u.hasDyn ? 18 : 0;
          const total = BASE + DYN + (u.below || 0) + (l.above || 0);
          const MIN = 3.25 * SP, DYNH = 24, GAP = 5;
          const row = 2.7 * SP + 9 + (u.below || 0); // 強弱の行（いちばん下に置いたとき）の下のはし
          const fixedB = u.hasPed || u.ottDn;
          const dynLocal = DYN && !fixedB; // 強弱を、その場所の音のすぐ下に置く段
          const inT = (arr, f) => (arr || []).some(f);
          const SLN = 8, k0 = b0 * SLN, k1 = b1 * SLN, N = k1 - k0;
          const slotOf = (t) => { const b = Math.min(bars - 1, barOfT(Math.max(0, t))); return b * SLN + Math.max(0, Math.min(SLN - 1, Math.floor(((Math.max(0, t) - bS(b)) * SLN) / Math.max(1, bS(b + 1) - bS(b))))); };
          const tupB = (st, b) => [st.bars, st.bars2, st.bars3].some((bs) => bs && bs[b] && bs[b].some((e) => e.trip));
          // 上の段の「下に出ている長さ」・下の段の「上に出ている長さ」（ますごと）
          const lo = new Array(N), bbS = new Array(N), aaS = new Array(N);
          // 連符のかっこ・数字は、まとまりの中でいちばん高い音（ぼう・アクセントも）の上に書く：前後 2 ますも見る
          const hiW = (k) => { let v = 8; if (!l.hiS) return l.hiB[b0 + Math.floor(k / SLN)]; for (let q = Math.max(0, k - 2); q <= Math.min(N - 1, k + 2); q++) v = Math.max(v, l.hiS[k0 + q]); return v; };
          for (let k = 0; k < N; k++) {
            const b = b0 + Math.floor(k / SLN);
            lo[k] = Math.min(u.loS ? u.loS[k0 + k] : u.loB[b], u.slLate && u.loBS && u.loB[b] < u.loBS[b] ? u.loB[b] : 0);
            bbS[k] = fixedB ? (u.below || 0) + 8 : Math.max(eLo(lo[k]), (!u.stS || u.stS[k0 + k] & 2) && tupB(u, b) ? -lo[k] * (SP / 2) + 16 : 0); // 連符の数字・かっこは、ぼうの先の外がわ
            const hi = l.hiS ? l.hiS[k0 + k] : l.hiB[b];
            aaS[k] = Math.max(eHi(hi), tupB(l, b) && (!l.stS || l.stS[k0 + k]) ? Math.max(hiW(k) - 8, 0) * (SP / 2) + 22 : 0) + (l.ornS ? l.ornS[k0 + k] : (l.ornB && l.ornB[b]) || 0) * 11;
          }
          const loOf = (ka, kz) => { let v = 0; for (let q = Math.max(0, ka); q <= Math.min(N - 1, kz); q++) v = Math.min(v, lo[q]); return v; };
          const put = (arr, ka, kz, v) => { for (let q = Math.max(0, ka); q <= Math.min(N - 1, kz); q++) arr[q] = Math.max(arr[q], v); };
          const ta = bS(b0), tz = bS(b1);
          if (DYN) {
            // 強弱・松葉・下のことば：その場所の音のすぐ下に置く（つながっている組は、低いほうにそろう）
            const its = [];
            const hOf = (ka, kz, x) => (dynLocal ? Math.min(row, Math.max(DYNH, eLo(loOf(ka - 1, kz + 1)) + 24 + (x || 0))) : row); // 記号の上のはしは、音の 4 下。記号の高さは 16 くらい
            for (const d of u.part.dyn || []) if (d.t >= ta && d.t < tz) { const k = slotOf(d.t) - k0; its.push({ t: d.t, ka: k, kz: k + 1, v: hOf(k, k + 1) }); }
            for (const x of u.part.texts || []) if (x.below && x.x && x.t >= ta && x.t < tz) { const k = slotOf(x.t) - k0; its.push({ ka: k, kz: k + 1 + Math.ceil(String(x.x).length / 4), v: hOf(k, k + 2, -1) }); }
            for (const h of u.part.hairpins || []) if (h.e > ta && h.s < tz) { const ka = h.s >= ta ? slotOf(h.s) - k0 : 0, kz = h.e < tz ? slotOf(h.e) - k0 : N - 1; its.push({ hp: 1, s: h.s, e: h.e, ka, kz, v: hOf(ka, kz, -2) }); }
            for (let pass = 0; pass < 2; pass++) for (const it of its) if (it.hp) for (const d of its) if (d.t != null && (Math.abs(d.t - it.s) <= 6 || (d.t > it.s && Math.abs(d.t - it.e) <= 12)) && Math.abs(d.v - it.v) <= 18 + 6) d.v = it.v = Math.max(d.v, it.v);
            for (const it of its) put(bbS, it.ka, it.kz, it.v);
          }
          // 下の段の上のことば・トリルの線・8va：その段の「上の行」に書くので、行の高さまで
          const topV = (l.above || 0) + 20;
          // 上のことば（a2・solo など）は、その小節の音のすぐ上に書く：その小節（と つぎの小節）のいちばん高い所 ＋ 字の高さ
          if (l.textRoom) for (const x of l.part.texts || []) if (!x.below && x.t >= ta && x.t < tz) {
            const k = slotOf(x.t) - k0, b = barOfT(x.t), bz = Math.min(b1 - 1, b + 1);
            const trH = l.trl && (l.part.trills || []).some((q) => q.e > bS(b) && q.s < bS(b + 1));
            const v = trH ? topV : Math.min(topV, eHi(Math.max(l.hiB[b], l.hiB[bz])) + Math.max((l.ornB && l.ornB[b]) || 0, (l.ornB && l.ornB[bz]) || 0) * 11 + 38);
            put(aaS, k - 1, k + 2 + Math.ceil(String(x.x || '').length / 3), v);
          }
          if (l.trl) for (const q of l.part.trills || []) if (q.e > ta && q.s < tz) put(aaS, slotOf(Math.max(ta, q.s)) - k0 - 1, slotOf(Math.min(tz - 1, q.e)) - k0 + 1, topV);
          if (l.ottUp) for (const q of l.ott || []) if (q.k > 0 && q.e > ta && q.s < tz) put(aaS, slotOf(Math.max(ta, q.s)) - k0 - 1, slotOf(Math.min(tz - 1, q.e)) - k0 + 1, topV);
          let need = MIN;
          for (let k = 0; k < N; k++) {
            const bb = Math.max(bbS[k], k > 0 ? bbS[k - 1] : 0, k < N - 1 ? bbS[k + 1] : 0), aa = aaS[k]; // となりの ますも見る（ななめに近づく所）
            need = Math.max(need, bb + aa + (bb || aa ? GAP : 0));
          }
          u.sq = Math.max(-48, total - need); // ぶつかる所は、今までより広げることもある（連符のかっこ・上のことば など）
          return;
        }
        if (!l || TIGHT || PART || u.clef === 'tab' || l.clef === 'tab' || (u.grand && u.sub === 0)) return;
        if (u.hasDyn || u.hasLyr || u.hasPed || u.ottDn || u.fbH || fingOn(u) || (nameOf && u.clef !== 'perc')) return;
        u.sq = Math.min(20, l.above || 0);
        // 小節ごとに見る：上の段の低い音と、下の段の高い音が、べつの小節にあるなら、両方のぶんを足さなくてよい。
        // どの小節でも「上の段のいちばん下」と「下の段のいちばん上」の間が、ふつうの段の間より 20 せまいだけ、になるようにする
        if (!u.loB || !l.hiB) return;
        const fLo = (lo) => Math.max(0, -2 - lo) * (SP / 2) + (lo < -1 ? 6 : 0), fHi = (hi) => Math.max(0, hi - 10) * (SP / 2) + (hi > 9 ? 6 : 0);
        const fixedTop = l.dynAbove || l.textRoom || l.ottUp || l.trl || l.diagH; // 下の段の上に、段ぜんたいで高さをそろえるものがある
        let lo = 0, hi = 8, stk = 0, worst = 0;
        for (let b = b0; b < b1; b++) { lo = Math.min(lo, u.loB[b]); hi = Math.max(hi, l.hiB[b]); stk = Math.max(stk, (l.ornB && l.ornB[b]) || 0); }
        const B = fLo(lo), A = fHi(hi) + stk * 11;
        // となりの小節の音も見る（小節のさかいで、ななめに近づくことがあるので）
        const at = (arr, b, f, z) => { let v = z; for (let q = Math.max(b0, b - 1); q <= Math.min(b1 - 1, b + 1); q++) v = f(v, arr[q]); return v; };
        for (let b = b0; b < b1; b++) {
          const bb = fLo(Math.min(0, u.loB[b]));
          const aa = fixedTop ? A : fHi(at(l.hiB, b, Math.max, 8)) + (l.ornB ? at(l.ornB, b, (v, x) => Math.max(v, x || 0), 0) : 0) * 11;
          worst = Math.max(worst, bb + aa);
        }
        u.sq = Math.max(u.sq, Math.min(20 + B + A - worst, B + (l.above || 0)));
      });
    };
    const padOf = {};
    const sysHOf = (line) => { fitLine(line); PADL = padOf[line] || 0; return topRowOf(line) + vis[line].reduce((a, s) => a + staffH(s), 0) + (PART ? 8 : 16) + SGAP; };
    const lineS = (line) => sAt(lines[line][0]); // この段の大きさ
    const sysHS = (line) => sysHOf(line) * lineS(line); // この段の、ページの上での高さ
    // 大きな曲：opts.window＝[はじめの小節, おわりの小節) にかかる段だけを書く（画面を軽くする）
    const W = WIN;
    // 大きな曲を画面で書くとき：部品の数をへらす（ぼう・加線・連桁などを、段ごとに1つの図形にまとめる）。
    // 部品が何万個もあると、音を1つ入れるたびの書きなおしが重くなる。印刷・書き出し・小さな曲は今までどおり
    const COMPACT = !!(W && edit);
    // 画面で書くとき（曲の大きさによらず）：段ごとに <g> でくるみ、絵をとっておく。変わった段だけを入れかえられる
    const SYSG = !!(edit && opts.cacheSalt != null);
    const LINE_RE = /^<line x1="(-?[\d.]+)" x2="(-?[\d.]+)" y1="(-?[\d.]+)" y2="(-?[\d.]+)" stroke="#111" stroke-width="([\d.]+)"\/>$/;
    const POLY_RE = /^<path d="(M-?[\d.]+ -?[\d.]+(?: L-?[\d.]+ -?[\d.]+)+ Z)" fill="#111"\/>$/;
    const compact = (arr) => {
      const out = [];
      const byW = new Map(); // 線の太さ → { i: 置く場所, d: 図形 }
      let poly = null;
      for (const sx of arr) {
        let m;
        const c1 = sx.charCodeAt(1); // 'l'=108（line）・'p'=112（path）。それ以外は調べない（速くするため）
        if (c1 === 108 && sx.length < 140 && (m = LINE_RE.exec(sx))) {
          let q = byW.get(m[5]);
          if (!q) { q = { i: out.length, d: '' }; byW.set(m[5], q); out.push(''); }
          q.d += `M${m[1]} ${m[3]}L${m[2]} ${m[4]}`;
        } else if (c1 === 112 && sx.length < 260 && sx.charCodeAt(9) === 77 && (m = POLY_RE.exec(sx))) {
          if (!poly) { poly = { i: out.length, d: '' }; out.push(''); }
          poly.d += m[1];
        } else out.push(sx);
      }
      for (const [w, q] of byW) out[q.i] = `<path d="${q.d}" stroke="#111" stroke-width="${w}" fill="none"/>`;
      if (poly) out[poly.i] = `<path d="${poly.d}" fill="#111"/>`;
      return out;
    };
    const inWin = (line) => !W || (lines[line][0] >= W[0] && lines[line][1] <= W[1]);
    // フルスコア：1ページに1段しか入らないとき、五線の間を広げて、ページの下までそろえる（下が大きく空かないように）
    if (opts.fillPage && (!W || W[0] === 0) && lines.length > 1) { // はじめの数ページだけを書くときも、同じように
      const PH = width * (opts.pageRatio || 273 / 186);
      const top0 = 62 + (TK - 1) * 14 + (meta.nameLine ? 24 : 0) + (meta.subtitle ? 18 : 0);
      const hs = lines.map((_, i) => sysHS(i));
      let i = 0;
      let page = 0;
      while (i < lines.length && inWin(i)) {
        const room = PH - 34 - (page === 0 ? top0 : 46) - 6;
        let j = i;
        let h = 0;
        while (j < lines.length && (j === i || h + hs[j] <= room)) { h += hs[j]; j++; }
        // フルスコア（つめて組む）：とてもこみ合うページ（1段で、ページからはみ出す）は、そのページだけ少し小さくする（1割まで）。
        // いちばんこみ合う1ページのために、曲ぜんたいの五線が小さくならないように
        if (TIGHT && j - i === 1 && h > room && !(SS && +SS[lines[i][0]] > 0)) {
          const k = Math.max(0.9, room / h), b = lines[i][0];
          AS[b] = Math.round((AS[b] || 1) * k * 1000) / 1000;
          hs[i] = h = sysHS(i);
        }
        // ページの下があまる：五線と五線のあいだを少しずつ広げて、ページ全体を使う（段が1つのページも、2つ以上のページも）
        const nSt = lines.slice(i, j).reduce((a, _, k) => a + vis[i + k].length, 0);
        if (nSt > 3 && h < room - 4 && (j - i > 1 || h > room * 0.3)) {
          const extra = room - h;
          const use = j - i === 1 ? Math.min(extra, h * 1.0) : Math.min(extra * 0.6, h * 0.5); // 2段以上のときは、のこりを段のあいだに
          // 広げすぎない：五線と五線のあいだは、五線の高さの3倍くらいまで（パートの少ないページが、すかすかに見えないように）
          for (let k = i; k < j; k++) padOf[k] = Math.min(use / nSt / lineS(k), 48);
        }
        i = j;
        page++;
      }
    }
    const systemH = sysHOf(0);
    const NL = meta.nameLine ? 24 : 0; // 名前のらんのぶん、下げる
    const LT = lkT('title');
    const LS = lkT('sub');
    const LC = lkT('credit');
    const LTP = lkT('tempo');
    // 曲名を大きくした・下へ動かしたぶん、楽譜を下げる
    const HX = Math.max(0, (LT.s - 1) * 22 + Math.max(0, LT.dy) * 0.6 + (meta.subtitle ? (LS.s - 1) * 13 + Math.max(0, LS.dy) * 0.6 : 0), (LTP.s - 1) * 14);
    // 題名の上の行（委嘱・献呈）と、題名のふりがな（どちらもあるときだけ、そのぶん下げる）
    const DED = meta.dedication ? 17 : 0;
    const RB = meta.titleRuby ? 12 : 0;
    // パート譜：左上に番号・名前・使う楽器の一覧（枠なしのとき）。楽器の一覧が長いときは、そのぶん下げる
    const PNP = !!(opts.partHeader && opts.partNamePlain);
    const ilH = PNP && opts.instList ? 14 : 0;
    const top = 62 + (TK - 1) * 14 + NL + (meta.subtitle ? 18 : 0) + HX + DED + RB + Math.max(0, (PNP && opts.partNo ? 18 : 0) + ilH - (meta.subtitle ? 18 : 0) - DED - RB);
    const lineTop = [];
    { let y = 0; lines.forEach((_, i) => { lineTop.push(y); if (inWin(i)) y += sysHS(i); }); }
    let height = top + lines.reduce((a, _, i) => a + (inWin(i) ? sysHS(i) : 0), 0) + 24;
    // ページで見る（編集の画面）：印刷と同じように、段をページにわけて置く（ページの間は、すきまをあける）
    let pageBg = null;
    let pagePlan = null;
    if (opts.pages && !opts.continuous && lines.length) {
      const PH = width * (opts.pages.ratio || 273 / 186);
      const PG = opts.pages.gap || 28;
      const idx = lines.map((_, i) => i).filter(inWin);
      if (idx.length) {
        pagePlan = planPages(idx.map(sysHS), top, PH, !!opts.partHeader);
        pagePlan.forEach((pg, k) => {
          let y = k * (PH + PG) + pg.yTop;
          for (let q = pg.a; q < pg.z; q++) { lineTop[idx[q]] = y - top; y += sysHS(idx[q]) + pg.gap; }
          pg.y = k * (PH + PG);
          pg.h = PH;
        });
        height = pagePlan.length * (PH + PG) - PG;
        pageBg = '<defs><filter id="pgsh" x="-5%" y="-5%" width="110%" height="110%"><feDropShadow dx="0" dy="1.5" stdDeviation="2.5" flood-opacity=".22"/></filter></defs>';
        pageBg += pagePlan.map((pg, k) => `<rect x="0" y="${pg.y}" width="${width}" height="${PH}" fill="#fff" class="pgsheet" filter="url(#pgsh)"/>${k ? `<g transform="translate(0 ${pg.y})" class="pghead">${pageHead(width, k, title, opts.partHeader, opts, PH)}</g>` : meta.copyright ? `<g transform="translate(0 ${pg.y})">${copyrightSvg(width, PH, meta.copyright)}</g>` : ''}<text x="${width - 8}" y="${pg.y + PH + PG * 0.7}" text-anchor="end" font-size="11" fill="#7a8190" class="pgno">${k + 1} / ${pagePlan.length}</text>`).join('');
      }
    }
    const o = [];
    const layout = { systems: [], width, height, scale, barTicks, starts: GEO.starts, pages: pagePlan, ...(STRICT ? { strict: true, folded } : {}) };
    o.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${OUTW}" height="${height * scale}" viewBox="0 0 ${width} ${height}" font-family="${SERIF}">`);
    o.push(pageBg || `<rect width="100%" height="100%" fill="#fff"/>`);
    const HY = DED + RB; // 題名から下を下げるぶん
    if (meta.dedication) o.push(`<text x="${width / 2 + LT.dx}" y="${14 + NL + LT.dy}" text-anchor="middle" font-size="11.5" fill="#222" font-family="${SERIF}" class="sctitle scded">${esc(meta.dedication)}</text>`);
    if (meta.titleRuby) o.push(`<text x="${width / 2 + LT.dx}" y="${14 + NL + DED + LT.dy}" text-anchor="middle" font-size="9.5" letter-spacing="1" fill="#333" font-family="${SERIF}" class="sctitle scruby">${esc(meta.titleRuby)}</text>`);
    o.push(`<text x="${width / 2 + LT.dx}" y="${32 + NL + HY + (LT.s - 1) * 16 + LT.dy}" text-anchor="middle" font-size="${22 * LT.s}" font-weight="bold" fill="#111" font-family="${SERIF}" class="sctitle" data-look="title">${esc(title)}</text>`);
    if (meta.subtitle) o.push(`<text x="${width / 2 + LS.dx}" y="${52 + NL + HY + (LT.s - 1) * 22 + (LS.s - 1) * 10 + LS.dy}" text-anchor="middle" font-size="${13.5 * LS.s}" fill="#333" font-family="${SERIF}" class="sctitle" data-look="sub">${esc(meta.subtitle)}</text>`);
    // パート譜：左上にパートの名前（四角でかこむ／出版譜のように、番号・名前・楽器の一覧を枠なしで）
    if (opts.partHeader && !PNP) o.push(`<rect x="14" y="${12 + NL}" width="${textW(opts.partHeader) * 1.05 + 14}" height="22" rx="4" fill="none" stroke="#111" stroke-width="1"/><text x="21" y="${28 + NL}" font-size="13.5" font-weight="bold" fill="#111" class="parthead">${escPH(opts.partHeader)}</text>`);
    if (PNP) {
      let py = 20 + NL;
      if (opts.partNo) { o.push(`<text x="16" y="${py + 4}" font-size="19" font-weight="bold" fill="#111" class="partno">${esc(opts.partNo)}</text>`); py += 20; }
      o.push(`<text x="16" y="${py + 4}" font-size="14" font-weight="bold" fill="#111" class="parthead">${escPH(opts.partHeader)}</text>`);
      // 楽器の一覧：題名にかからないはばで、入らなければ2行に
      if (opts.instList) {
        const maxW = width / 2 - 16 - Math.max(textW(title) * 0.75, 60);
        const words = String(opts.instList).split(/(?<=,)\s*/);
        const rows = [''];
        for (const w of words) { const t = rows[rows.length - 1] ? rows[rows.length - 1] + ' ' + w : w; if (textW(t) * 0.72 > maxW && rows[rows.length - 1] && rows.length < 3) rows.push(w); else rows[rows.length - 1] = t; }
        rows.forEach((t, i) => o.push(`<text x="16" y="${py + 18 + i * 11}" font-size="9.5" font-style="italic" fill="#222" class="instlist">${esc(t)}</text>`));
      }
    }
    const credits = [meta.lyricist ? '作詞：' + meta.lyricist : '', meta.composer ? '作曲：' + meta.composer : '', meta.composer2 || ''].filter(Boolean);
    // 名前を書くらん（プリント用）
    if (meta.nameLine) o.push(`<text x="${width - 340}" y="20" font-size="12" fill="#111">　年　　組　　番　名前</text><line x1="${width - 216}" y1="23" x2="${width - 16}" y2="23" stroke="#111" stroke-width="0.8"/>`);
    credits.forEach((c, i) => o.push(`<text x="${width - 16 + LC.dx}" y="${top - 26 + i * 15 * LC.s - (credits.length - 1) * 15 * (LC.s - 1) + LC.dy}" text-anchor="end" font-size="${12.5 * LC.s}" fill="#222" font-family="${SERIF}" class="sctitle" data-look="credit">${esc(c)}</text>`));
    // 楽譜を書く画面だけ：作詞・作曲を入れるための、うすい印（印刷には出ない）
    if (opts.edit && !credits.length) o.push(`<text x="${width - 16}" y="${top - 26 + (width / 2 + textW(title) * 0.75 + 8 > width - 100 ? 14 : 0)}" text-anchor="end" font-size="11" fill="#9aa1ad" class="sctitle scadd">＋ 作詞・作曲</text>`);
    // 速さの記号を「何の音符で書くか」（tempoMark：MusicXML から読んだときだけ ある。なければ今までどおり）
    //   u＝音符（'h'・'q'・'e'、付点は 'q.' のように）、ca＝「ca.」（約）をつける、par＝かっこ（ ）でかこむ
    const TM_U = { h: ['metNoteHalfUp', 2], q: ['metNoteQuarterUp', 1], e: ['metNote8thUp', 0.5] };
    const tempoMk = (b, bpmQ, defU) => {
      const k = (opts.tempoMark && opts.tempoMark[b]) || null;
      const u = k && k.u && TM_U[k.u[0]] && Glyphs.g[TM_U[k.u[0]][0]] ? k.u : defU;
      const dot = u[1] === '.', U = TM_U[u[0]];
      return { g: U[0], dot, wide: dot || u[0] === 'e', n: Math.round(bpmQ / (U[1] * (dot ? 1.5 : 1))), ca: !!(k && k.ca), par: !!(k && k.par) };
    };
    const tempoMkW = (b) => { const k = opts.tempoMark && opts.tempoMark[b]; return k ? (k.par ? 11 : 0) + (k.ca ? 17 : 0) : 0; };
    // 曲のはじめのテンポ（とちゅうのページだけを書くときは出さない：そのページの頭のテンポは、小節の上に書く）
    if (!(WIN && WIN[0] > 0)) {
      // テンポ（曲のはじめ）：ことば・音符・数を1つのまとまりにして、大きさと位置を変えられるように
      const tw = opts.tempoText ? boldW(opts.tempoText, 14) + 9 : 0; // ことばと ♩＝ が重ならないはば
      const tX = left + nameW + LTP.dx; // 五線の左はしにそろえる（パート名の上ではなく）
      // 1段目に、とても高い音があると、五線が下がって、テンポだけが上に取りのこされる。
      // はじめの小節の音が低いときは、その音のすぐ上まで下ろす（上の行に、コード名・練習番号などがあるときは、そのまま）
      const tNear = (() => {
        if (!lines.length || !inWin(0) || lineS(0) !== 1 || PART) return null;
        fitLine(0);
        const st = vis[0][0], [b0, b1] = lines[0], bz = Math.min(b1, b0 + (tw > 50 ? 2 : 1)); // ことばが長いときは、つぎの小節の音も見る
        if (!st || !st.hiB || st.clef === 'tab' || st.dynAbove || st.diagH || anyVolta || anyJump || opts.marks) return null;
        let hi = 8, orn = 0, txt = false;
        for (let b = b0; b < bz; b++) {
          if ((chords && chords[b]) || (opts.rehearsal && opts.rehearsal[b] != null && opts.rehearsal[b] !== '') || (opts.words && opts.words[b]) || (b > b0 && opts.tempos && opts.tempos[b])) return null;
          hi = Math.max(hi, st.hiB[b] + (st.has2 && (st.has2[b] || (st.has3 && st.has3[b])) ? 7 : 0), st.hiBeam ? st.hiBeam[b] : 0);
          orn = Math.max(orn, st.ornB ? st.ornB[b] || 0 : 0);
          if ((st.part.texts || []).some((x) => x.t >= bS(b) && x.t < bS(b + 1))) txt = true;
        }
        const a = bS(b0), z = bS(bz);
        if ((st.trl && (st.part.trills || []).some((q) => q.e > a && q.s < z)) || (st.ottUp && st.ott.some((q) => q.k > 0 && q.e > a && q.s < z))) return null;
        const stTop = top + lineTop[0] + topRowOf(0) + 2 * SP + st.above;
        return stTop - Math.max(0, hi - 10) * (SP / 2) - (hi > 9 ? 6 : 0) - (orn ? orn * 11 + 5 : 0) - (txt ? 18 : 0) - 16; // 五線の上 2 間ぶん
      })();
      const tY = (tNear != null && TK === 1 && tNear > top - 12 + 8 ? tNear : top - 12) + LTP.dy; // 文字を大きくしているとき（TK）は、音の近くまで下ろさない（フェルマータなどに かさなるので）
      const ts = LTP.s * TK;
      o.push(`<g class="sctempo" data-look="tempo" transform="translate(${tX} ${tY}) scale(${ts})">`);
      if (opts.tempoText) o.push(`<text x="0" y="0" font-size="14" font-weight="bold" fill="#111">${esc(opts.tempoText)}</text>`);
      const m0 = mAt(0);
      const compound = m0[1] === 8 && m0[0] % 3 === 0 && m0[0] > 3;
      const mk0 = tempoMk(0, bpm, compound ? 'q.' : 'q');
      const px0 = mk0.par ? 6 : 0;
      if (mk0.par) o.push(`<text x="${tw}" y="0" font-size="13.5" font-weight="bold" fill="#111" font-family="${SERIF}">(</text>`);
      o.push(G(mk0.g, tw + px0, 0, 'fill="#111"', 6.5));
      if (mk0.dot) o.push(G('metAugmentationDot', tw + px0 + 9, 0, 'fill="#111"', 6.5));
      o.push(`<text x="${tw + px0 + (mk0.wide ? 15 : 11)}" y="0" font-size="13.5" font-weight="bold" fill="#111" font-family="${SERIF}">&#8202;= ${mk0.ca ? 'ca.' : ''}${mk0.n}${mk0.par ? ')' : ''}</text>`);
      // おしやすいように、すきとおった当たり
      o.push(`<rect x="-4" y="-16" width="${tw + 70}" height="22" fill="transparent"/></g>`);
    }

    let prevStretch = 1.2;
    let prevLam = null;
    // 段ごとの絵のとりおき（大きな曲を画面で書くときだけ）。
    // 全体にかかわるもの（設定・強弱・スラー・段の高さなど）が変わったら全部すてる。音符は、その段（と前後1小節）の分だけを見る
    let SYSKEY = null;
    let selSpans = [];
    let barHash = null; // パートごと・小節ごとの、音符の中身のしるし
    if (SYSG) {
      const hs = (h, str) => { for (let i = 0; i < str.length; i++) h = (Math.imul(h, 31) + str.charCodeAt(i)) | 0; return h; };
      const hashNote = (n) => { let h = (n.s * 7 + n.p * 131 + n.l * 17) | 0; for (const k in n) { if (k === 's' || k === 'p' || k === 'l') continue; const v = n[k]; if (v == null) continue; h = hs(hs(h, k), typeof v === 'object' ? JSON.stringify(v) : String(v)); } return h; };
      try {
        SYSKEY = opts.cacheSalt + JSON.stringify(opts, (k, v) => {
          if (k === 'notes' && Array.isArray(v)) return 0;
          if (k === 'edit' && v) { const e2 = { ...v }; delete e2.cursor; delete e2.sel; delete e2.curLabel; delete e2.part; return e2; } // どのパートをえらんでいるかは、カーソル・えらんだ音のある段だけに関係する
          if (k === 'cacheSalt' || k === 'partTracks') return undefined;
          if (typeof v === 'function') return 'fn';
          if (v instanceof Set) return [...v];
          return v;
        }) + JSON.stringify(staves.map((st) => {
          const q = [];
          // 歌詞のある段：歌詞は遠くの音にもよる（1音ずつ順にわりあてる・のばす線は次の歌詞まで）ので、音か歌詞が変わったら全部の段を描きなおす
          const hasLy = (Array.isArray(st.lyrics) ? st.lyrics.length : st.lyrics) || st.notes.some((x) => x.ly) || st.notes2.some((x) => x.ly);
          if (hasLy) { let h = 0; for (const ns of [st.notes, st.notes2]) for (const n of ns) h = hs(h, n.s + ',' + n.l + ',' + (n.ly || '') + ',' + (n.ly2 || '') + ',' + (n.ly3 || '') + ';'); q.push('ly', h, st.notes.length, st.notes2.length); }
          for (const k in st) { const v = st[k]; if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') q.push(k, v); } return q; }));
      } catch (e) { SYSKEY = null; }
      if (SYSKEY != null) {
        if (sysCache.key !== SYSKEY) { sysCache.key = SYSKEY; sysCache.m = new Map(); }
        barHash = new Int32Array(bars + 2);
        for (let si = 0; si < staves.length; si++) for (const ns of [staves[si].notes, staves[si].notes2, staves[si].notes3 || []]) for (let i = 0; i < ns.length; i++) {
          const n = ns[i];
          const h = Math.imul(hashNote(n) ^ (si * 7919 + (ns === staves[si].notes2 ? 104729 : ns === staves[si].notes3 ? 130363 : 0)), 2654435761) | 0;
          const ba = barOfT(Math.min(n.s, bS(bars) - 1));
          const bz = barOfT(Math.min(Math.max(n.s, n.s + n.l - 1), bS(bars) - 1));
          for (let b = ba; b <= bz; b++) barHash[b] = (barHash[b] + h) | 0; // 足し算：音のならぶ順にはよらない
        }
        // えらんでいる音が鳴っている範囲（タイで次の段につづく音は、次の段でも色がつく）
        const pn = (opts.parts[edit.part] || {}).notes || [];
        if (edit.sel && edit.sel.size) for (const id of edit.sel) { const [ss, pp] = String(id).split(':').map(Number); const n = pn.find((q) => q.s === ss && q.p === pp); selSpans.push([id, ss, n ? ss + n.l : ss + 1]); }
        selSpans.sort((a, c) => (a[0] < c[0] ? -1 : 1));
      }
    }
    // 臨時記号は段ごと・小節ごとに覚える
    layout.title = title;
    layout.partHeader = opts.partHeader || '';
    layout.pageNumPos = opts.pageNumPos === 'bottom' ? 'bottom' : 'top';
    layout.pageHeadPart = !!opts.pageHeadPart;
    layout.copyright = meta.copyright ? String(meta.copyright) : '';
    layout.barNat = barInfo.map((x) => Math.round(x.nat));
    layout.window = W ? [lines.find((_, i) => inWin(i))[0], lines.filter((_, i) => inWin(i)).pop()[1]] : null;
    lines.forEach(([b0, b1], line) => {
      if (!inWin(line)) return;
      if (line === 0) layout.headSvg = o.slice(2).join(''); // 曲名・作曲者・テンポなど（1ページ目の上）
      const oStart = o.length;
      // 大きさを変えた段：その段だけ、はばを（1/大きさ）にして組み、あとで大きさをかける（ページのはばにぴったり）
      const sL = lineS(line);
      const width0 = width;
      if (sL !== 1) width = width0 / sL;
      const topRowL = topRowOf(line), chordRowL = chordRowOf(line);
      const sysTop = top + lineTop[line] + topRowL;
      const VS = vis[line];
      fitLine(line);
      PADL = padOf[line] || 0;
      const hx = left + headW(line === 0);
      const L = left + (line === 0 ? nameW : nameW2); // 段の左はし（パート名のぶん右へ。2段目からは短い名前）
      // 次の段の頭で調・拍子が変わるなら、この段の終わりに予告を書く場所をとる
      const nb = b1 < bars ? barInfo[b1] : null;
      const cautK = nb && nb.keyChg ? Math.max(...staves.map((st) => kcW(st.kcs[b1 - 1], st.kcs[b1]))) : 0;
      const cautM = nb && nb.mChg ? (addAt(b1) ? addW(addAt(b1)) + 6 : 18) : 0;
      const caut = cautK || cautM ? cautK + cautM + 8 : 0;
      const avail = width - hx - 10 - caut;
      const natSum = barInfo.slice(b0, b1).reduce((a, x) => a + x.nat, 0);
      // 段の幅に合わせて広げる・つめる：のびちぢみするのは「音の長さの間隔」だけ。
      // 臨時記号・装飾音の場所や、歌詞に必要な幅は変えない（臨時記号の多い小節だけ間のびしないように）
      const barFix = (bi) => 20 + bi.accRoom + bi.chgRoom;
      const barW = (bi, lam) => {
        if (bi.hide) return 0;
        if (!bi.segP || bi.mm) return barFix(bi) + (bi.nat - barFix(bi)) * lam;
        let w = barFix(bi);
        for (const q of bi.segP) w += Math.max(q.d * lam, q.m) + q.f;
        return w;
      };
      const sysW = (lam) => { let w = 0; for (let bb = b0; bb < b1; bb++) w += barW(barInfo[bb], lam); return w; };
      let stretch = avail / natSum;
      let lam = null; // null＝ちぢまない分だけで段からはみ出す → 全部を同じ割合でつめる（前と同じ）
      if (sysW(0.2) <= avail) {
        let lo = 0.2, hi = 60;
        for (let it = 0; it < 40; it++) { const mid = (lo + hi) / 2; if (sysW(mid) > avail) hi = mid; else lo = mid; }
        lam = lo;
      }
      if (line === lines.length - 1 && lines.length > 1 && prevLam != null && lam != null && sysW(prevLam) < avail * 0.67) lam = prevLam;
      else if (line === lines.length - 1 && lines.length > 1 && lam == null && natSum * prevStretch < avail * 0.67) stretch = prevStretch;
      if (line < lines.length - 1) { prevStretch = stretch; prevLam = lam; }
      // 小節の幅を 数字で決める（opts.barW＝{ 小節番号: 段の幅を 1 としたときの比率 }）。指定のない小節は、自動の幅の比率のまま
      let wFix = null;
      if (opts.barW && !PART) {
        const base = []; let any = false, sum0 = 0;
        for (let bb = b0; bb < b1; bb++) { const bi = barInfo[bb], w0 = bi.hide ? 0 : lam != null ? barW(bi, lam) : bi.nat * stretch; base.push(w0); sum0 += w0; if (!bi.hide && !bi.mm && +opts.barW[bb] > 0) any = true; }
        if (any && sum0 > 0) { const wt = base.map((w0, i) => { const bi = barInfo[b0 + i], v = +opts.barW[b0 + i]; return bi.hide ? 0 : v > 0 && !bi.mm ? Math.min(1, v) : w0 / sum0; }); const tot = wt.reduce((a, v) => a + v, 0); wFix = wt.map((v) => (sum0 * v) / tot); }
      }
      // 大きな曲：前に書いたときと、曲も設定も同じで、この段にカーソルもえらんだ音もかかっていなければ、前の絵をそのまま使う
      // （カーソルを動かす・音符をえらぶだけで、全部の段を描きなおさない）
      let sysSig = null;
      if (SYSKEY) {
        const ta = bS(b0), tz = bS(b1);
        const cIn = edit.cursor != null && edit.cursor >= ta && edit.cursor <= tz;
        let nh = 0; for (let b = Math.max(0, b0 - 1); b <= Math.min(bars - 1, b1); b++) nh = (Math.imul(nh, 31) + barHash[b]) | 0;
        sysSig = [b0, b1, lam, stretch, wFix ? wFix.map((v) => Math.round(v * 10)).join('.') : '', sysTop, hx, L, avail, nh, cIn ? edit.part + '/' + (edit.sub || 0) + '/' + edit.cursor + '/' + (edit.curLabel || '') : '', selSpans.filter((q) => q[1] < tz + 1 && q[2] > ta - 1).map((q) => edit.part + '/' + q[0]).join(',')].join('|');
        const hit = sysCache.m.get(line);
        if (hit && hit.sig === sysSig) { for (const q of hit.strs) o.push(q); layout.systems.push(hit.sys); width = width0; return; }
      }
      const sys = { y0: sysTop - topRowL, y1: sysTop - topRowL + sysHS(line), bars: [], staves: [], s: sL, line, b0 };
      // 小節の x 位置
      let x = hx;
      for (let bb = b0; bb < b1; bb++) {
        const bi = barInfo[bb];
        const w = wFix ? wFix[bb - b0] : lam != null ? barW(bi, lam) : bi.nat * stretch;
        const k = bi.hide ? 0 : Math.max(0.05, (w - 20 - bi.accRoom - bi.chgRoom) / (bi.segW.reduce((a, v) => a + v, 0) || 1));
        // 幅を決めた小節：その幅にちょうど合う のび方を、小節ごとにさがす（のびるのは 音の長さの間隔だけ）。入りきらないほど せまいときは、全部を同じ割合でつめる
        let lamB = lam;
        if (wFix && bi.segP && !bi.mm && !bi.hide) { if (barW(bi, 0.05) <= w) { let lo = 0.05, hi = 80; for (let it = 0; it < 36; it++) { const mid = (lo + hi) / 2; if (barW(bi, mid) > w) hi = mid; else lo = mid; } lamB = lo; } else lamB = null; }
        const own = lamB != null && bi.segP && !bi.mm && !bi.hide; // 間隔ごとに、のびる分・のびない分を分けて置く
        const xs = [];
        let cx = x + 14 + bi.chgRoom + bi.accRoom;
        bi.ticks.forEach((t, i) => { xs.push(cx); if (i < bi.segW.length) cx += own ? Math.max(bi.segP[i].d * lamB, bi.segP[i].m) + bi.segP[i].f : bi.segW[i] * k; });
        sys.bars.push({ b: bb, x0: x, x1: x + w, ticks: bi.ticks, xs, keyChg: bi.keyChg, mChg: bi.mChg, clefChg: bi.clefChg });
        x += w;
      }
      const barOf = (bb) => sys.bars[bb - b0];
      const xAt = (bb, pos) => {
        const B = barOf(bb);
        if (pos <= B.ticks[0]) return B.xs[0];
        for (let i = 0; i < B.ticks.length - 1; i++) if (pos <= B.ticks[i + 1]) return B.xs[i] + ((pos - B.ticks[i]) / (B.ticks[i + 1] - B.ticks[i])) * (B.xs[i + 1] - B.xs[i]);
        return B.xs[B.xs.length - 1];
      };
      const xEnd = sys.bars[sys.bars.length - 1].x1;
      // 小節番号
      const num = (bb) => { const ob = SI ? SI.orig[bb] : bb; return pickup ? ob : ob + 1; };
      // 段のはじめ：いちばん上の五線の左はし（音部記号の上）に書く
      if (line > 0 && VS.length) { const y0 = sysTop + 2 * SP + VS[0].above + dynRoom(VS[0]); o.push(`<text x="${L + 2}" y="${(y0 - 15).toFixed(1)}" font-size="10.5" font-style="italic" fill="#444" class="bnum" data-b="${b0}">${num(b0)}</text>`); }
      // 1番/2番かっこ
      if (anyVolta) {
        for (const B of sys.bars) {
          const v = rep.volta[B.b];
          if (!v) continue;
          const prev = rep.volta[B.b - 1];
          const next = rep.volta[B.b + 1];
          const y = sysTop - chordRowL - 6 - voltaUpOf(line);
          o.push(`<path d="M${B.x0 + 2} ${prev === v && B.b !== b0 ? y : y + 12} V${y} H${B.x1 - 4}${next !== v ? ` V${y + 12}` : ''}" fill="none" stroke="#222"/>`);
          if (edit) o.push(`<path class="volta" data-b="${B.b}" d="M${B.x0 + 2} ${y} H${B.x1 - 4}" fill="none" stroke="transparent" stroke-width="8" style="pointer-events:stroke"/>`);
          if (prev !== v || B.b === b0) o.push(`<text x="${B.x0 + 6}" y="${y + 11}" font-size="11" fill="#111">${v}.</text>`);
        }
      }
      if (anyJump) {
        const jy = sysTop - chordRowL - (anyVolta ? 16 : 0) - 3 - voltaUpOf(line);
        const al = hasJ('fine') ? ' al Fine' : hasJ('coda') ? ' al Coda' : '';
        for (const B of sys.bars) {
          if (hasJ('segno') && J.segno === B.b) o.push(G('segno', B.x0 + 3, jy + 1, `class="jump" data-b="${B.b}" fill="#111"`, 5.5));
          if (hasJ('coda') && J.coda === B.b) o.push(G('coda', B.x0 + 3, jy + 1, `class="jump" data-b="${B.b}" fill="#111"`, 5.5));
          const txt = [];
          if (hasJ('fine') && J.fine === B.b) txt.push('Fine');
          if (hasJ('tocoda') && J.tocoda === B.b) txt.push('To Coda');
          if (hasJ('dc') && J.dc === B.b) txt.push('D.C.' + al);
          else if (hasJ('ds') && J.ds === B.b) txt.push('D.S.' + al);
          if (txt.length) {
            const t = txt.join('　');
            const toc = hasJ('tocoda') && J.tocoda === B.b && txt.length === 1;
            o.push(`<text class="jump" data-b="${B.b}" x="${B.x1 - 4 - (toc ? 16 : 0)}" y="${jy}" text-anchor="end" font-size="12" font-style="italic" font-weight="bold" fill="#111">${esc(t)}</text>`);
            if (toc) o.push(G('coda', B.x1 - 17, jy + 1, 'fill="#111"', 5));
          }
        }
      }
      let yAcc = sysTop;
      VS.forEach((st, si) => {
        const stTop = yAcc + 2 * SP + st.above + dynRoom(st);
        yAcc += staffH(st);
        if (st.clef !== 'perc' && st.clefAt) { st.clef = st.clefAt(b0); st.baseDn = st.baseAt(b0); }
        const perc = st.clef === 'perc';
        const yOf = (pos) => stTop + (8 - pos) * (SP / 2);
        if (st.clef === 'tab') {
          // ---- TAB譜：弦の線・「TAB」・小節線・フレットの数字 ----
          const n = st.tab.length;
          const gap = 12;
          const yS = (si2) => stTop + (n - 1 - si2) * gap; // 低い弦が下
          sys.staves.push({ si, pi: st.pi, sub: st.sub, top: stTop, clef: 'tab', perc: true, baseDn: 30, kc: 0, kcs: st.kcs, tr: 0, tabH: (n - 1) * gap, nStr: n, tabTun: st.tab });
          for (let i = 0; i < n; i++) o.push(`<line x1="${L}" x2="${xEnd}" y1="${stTop + i * gap}" y2="${stTop + i * gap}" stroke="#222" stroke-width="0.9"/>`);
          if (st.bunka) for (let i = 0; i < n; i++) o.push(`<rect x="${L + 2}" y="${yS(i) - 6}" width="14" height="12" fill="#fff"/><text x="${L + 9}" y="${yS(i) + 4.2}" font-size="12" text-anchor="middle" fill="#111" font-family="'Hiragino Mincho ProN','Yu Mincho','Noto Serif JP',serif" class="tabclef">${'㊀㊁㊂'[i] || ''}</text>`);
          else 'TAB'.split('').forEach((c, i) => o.push(`<text x="${L + 12}" y="${stTop + ((n - 1) * gap) / 2 - 11 + i * 12}" font-size="11.5" font-weight="bold" text-anchor="middle" fill="#111" font-family="serif" class="tabclef">${c}</text>`));
          if (staves.length > 1 && st.sub === 0) o.push(pnameSvg(st, L - 6 - brk - grd, stTop + ((n - 1) * gap) / 2 + 3.5, line === 0));
          for (const B of sys.bars) {
            const bb = B.b;
            o.push(`<line x1="${B.x1}" x2="${B.x1}" y1="${stTop}" y2="${stTop + (n - 1) * gap}" stroke="#222"/>`);
            if (barInfo[bb].hide || barInfo[bb].mm) continue;
            for (const ev of st.bars[bb]) {
              if (ev.rest || !ev.first || (bb === 0 && pickup && ev.pos < bL(0) - pickup)) continue;
              const x = xAt(bb, ev.pos);
              const ok = 12 * st.ottAt(ev.abs);
              const real = (m) => m - st.trAt(ev.abs) + ok; // 鳴る音（＝トラックの音の高さ）
              const fr = ev.pitches.map((m) => st.frets.get(ev.src + ':' + real(m))).filter(Boolean);
              for (const q of fr) {
                const y = yS(q.si);
                const t = st.bunka ? bunkaLbl(q.f) : String(q.f);
                const w = t.length * 6.5 + 3;
                const pReal = st.tab[q.si] + q.f;
                const isSel = edit && edit.sel && st.pi === edit.part && edit.sel.has(ev.src + ':' + pReal);
                const own = ev.strs && Object.keys(ev.strs).some((m) => real(+m) === pReal);
                o.push(`<g class="nh tabn" data-pi="${st.pi}" data-s="${ev.src}" data-e="${ev.srcEnd}" data-p="${pReal}" data-str="${q.si}"><rect x="${x - w / 2 - 1}" y="${y - 6.5}" width="${w + 2}" height="13" fill="#fff"/><text x="${x}" y="${y + 4}" font-size="11" text-anchor="middle" fill="${isSel ? SELC : '#111'}"${own && edit ? ' font-weight="bold"' : ''} class="fret">${t}</text></g>`);
              }
              // 三味線の文化譜：奏法（ス・ハ・ウ・スリ）は数字の上、左手の指（Ⅰ・Ⅱ・Ⅲ）は数字の右下
              if (st.bunka && fr.length) {
                const top = fr.reduce((a, q) => (q.si > a.si ? q : a), fr[0]);
                const y = yS(top.si);
                const w = bunkaLbl(top.f).length * 6.5 + 3;
                const sm = (ev.art || []).filter((a) => SM_ART[a]);
                sm.forEach((a, i) => o.push(`<text x="${x}" y="${y - 8 - i * 10}" font-size="${a === 'smSuri' ? 8 : 9.5}" font-weight="700" text-anchor="middle" fill="#111" font-family="${SM_FONT}" class="smart">${SM_ART[a]}</text>`));
                if (ev.fg) o.push(`<text x="${x + w / 2 + 0.5}" y="${y + 9}" font-size="8" fill="#111" class="smfg">${String(ev.fg).split('').map((c) => SM_FING[c] || c).join('')}</text>`);
              }
              if (st.tab.length < ev.pitches.length || fr.length < ev.pitches.length) {
                // 弦が足りない・弾けない音は、×で知らせる
                if (edit) o.push(`<text x="${x}" y="${stTop - 4}" font-size="9" text-anchor="middle" fill="#c92a2a" class="tabwarn">×</text>`);
              }
            }
          }
          return;
        }
        sys.staves.push({ si, pi: st.pi, sub: st.sub, top: stTop, clef: st.clef, baseDn: st.baseDn, baseAt: st.baseAt, kc: st.kcs[b0], kcs: st.kcs, tr: st.tr, trAt: st.trAt, perc });
        for (let i = 0; i < 5; i++) o.push(`<line x1="${L}" x2="${xEnd + caut}" y1="${stTop + i * SP}" y2="${stTop + i * SP}" stroke="#222" stroke-width="1.05"/>`);
        if (staves.length > 1 && st.sub === 0 && (line === 0 || !opts.noShortNames)) { if (st.grand) st._pn = o.length; o.push(pnameSvg(st, L - 6 - brk - grd, stTop + (st.grand ? 4 * SP + 10 : 2 * SP + 3.5), line === 0)); }
        const cl = L;
        // ト音記号は第2線（ソ）、ヘ音記号は第4線（ファ）が原点（おすと音部記号をかえられるように、まとめる）
        o.push(`<g class="clef" data-pi="${st.pi}" data-b="${b0}"><rect x="${cl + 2}" y="${stTop - 6}" width="24" height="${4 * SP + 12}" fill="transparent"/>`);
        if (perc || st.clef === 'percC') o.push(G('unpitchedPercussionClef1', cl + 7, yOf(4)));
        else if (st.clef === 'treble') o.push(G('gClef', cl + 4, yOf(2)));
        else if (st.clef === 'alto') o.push(G('cClef', cl + 4, yOf(4)));
        else if (C_CLEF[st.clef]) o.push(G('cClef', cl + 4, yOf(C_CLEF[st.clef][0])));
        else if (st.clef === 'treble8') { o.push(G('gClef', cl + 4, yOf(2))); o.push(`<text x="${cl + 4 + GW('gClef') / 2}" y="${yOf(-4) + 2}" text-anchor="middle" font-size="9.5" font-weight="bold" fill="#111" font-family="serif">8</text>`); }
        else o.push(G('fClef', cl + 4, yOf(6)));
        o.push('</g>');
        // 調号（nat=true で、取り消しのナチュラル）
        const keySig = (kc, x0, nat, from = 0) => {
          for (let i = from; i < Math.abs(kc); i++) {
            let pos = (kc >= 0 ? [8, 5, 9, 6, 3, 7, 4] : [4, 7, 3, 6, 2, 5, 1])[i];
            if (st.clef === 'bass') pos -= 2;
            if (st.clef === 'alto') pos -= 1;
            if (st.clef === 'tenor') pos = (kc >= 0 ? [2, 6, 3, 7, 4, 8, 5] : [5, 8, 4, 7, 3, 6, 2])[i]; // テノール記号の調号（♯はファとソを下に書く）
            // ソプラノ・メゾソプラノ・バリトン記号：ト音記号の形を、その記号のぶんだけ上下にずらす。五線からはみ出すものは、1オクターブ動かす
            if (st.clef === 'c1' || st.clef === 'c2' || st.clef === 'c5') { pos += { c1: 2, c2: -3, c5: 3 }[st.clef]; if (pos > 9) pos -= 7; if (pos < 1) pos += 7; }
            o.push(G(nat ? 'accidentalNatural' : kc >= 0 ? 'accidentalSharp' : 'accidentalFlat', x0 + (i - from) * 8.5, yOf(pos)));
          }
        };
        // 調が変わるところ：前の調の、新しい調にない ♯・♭ を ♮ で打ち消してから、新しい調号
        const keyChange = (ok, nk, x0) => {
          const c = kcCancel(ok, nk);
          if (c) keySig(ok, x0, true, Math.abs(ok) - c);
          if (nk) keySig(nk, x0 + c * 8.5 + (c ? 3 : 0), false);
        };
        // 拍子を C・₵ で書く小節（4/4・2/2 のときだけ）
        const symAt = (b) => { const sy = opts.meterSym && opts.meterSym[b], m = mShow(b); return sy === 'common' && m[0] === 4 && m[1] === 4 ? 'timeSigCommon' : sy === 'cut' && m[0] === 2 && m[1] === 2 ? 'timeSigCutCommon' : null; };
        const digits = (str, y, cx) => {
          const cs = [...String(str)];
          const tot = cs.reduce((a, c) => a + GW('timeSig' + c), 0);
          let xx = cx - tot / 2;
          for (const c of cs) { o.push(G('timeSig' + c, xx, y)); xx += GW('timeSig' + c); }
        };
        // 足した拍子：分数をならべて、あいだに「＋」（x0＝左のはし）
        const addSig = (ps, x0) => {
          let xx = x0;
          ps.forEach(([n, d], i) => {
            if (i) { const cy = yOf(4); o.push(`<path class="tplus" d="M${xx + 2} ${cy - 1.2}h10v2.4h-10z M${xx + 5.8} ${cy - 5}h2.4v10h-2.4z" fill="#111"/>`); xx += 14; }
            const w = Math.max(String(n).length, String(d).length) * GW('timeSig4');
            digits(n, yOf(6), xx + w / 2); digits(d, yOf(2), xx + w / 2); xx += w;
          });
        };
        if (!perc && st.kcs[b0]) { o.push(`<g class="ksig" data-b="${b0}"><rect x="${cl + 28}" y="${stTop - 6}" width="${Math.abs(st.kcs[b0]) * 8.5 + 4}" height="${4 * SP + 12}" fill="transparent"/>`); keySig(st.kcs[b0], cl + 30, false); o.push('</g>'); }
        if (line === 0) {
          const tx = cl + 34 + kcMax * 8.5;
          o.push(`<g class="tsig" data-b="0"><rect x="${tx - 3}" y="${stTop - 2}" width="20" height="${4 * SP + 4}" fill="transparent"/>`);
          if (addAt(0)) addSig(addAt(0), tx);
          else if (!symAt(0)) { digits(mShow(0)[0], yOf(6), tx + 7); digits(mShow(0)[1], yOf(2), tx + 7); } else { const gn = symAt(0); o.push(G(gn, tx + 7 - GW(gn) / 2, yOf(4))); }
          o.push('</g>');
        }
        const textY = stTop + 4 * SP + 2.7 * SP + st.below;
        const fOff = fingOn(st) ? FROOM : 0;
        const fingY = textY + (nameOf && !perc ? 15 : 0) - 4;
        const fbH = !perc && st.clef !== 'tab' ? st.fbH || 0 : 0;
        const fbY = textY + (nameOf && !perc ? 15 : 0) + fOff - 9; // 運指・勘所の行の上のはし
        const lyrY = textY + (nameOf && !perc ? 15 : 0) + fOff + fbH;
        const pedSwap = st.hasPed && st.hasDyn && !st.dynAbove && !st.hasLyr && !fOff && !fbH && !(nameOf && !perc);
        const dynY = st.dynAbove ? stTop - st.above - 2 * SP + 2 : (st.hasLyr ? lyrY + 18 + (st.lyrN - 1) * LYR_GAP : textY + (nameOf && !perc ? 15 : 0) + fOff + fbH) + 2 - (pedSwap ? 16 : 0);
        const headsAt = new Map(); // abs tick → {x, ys[], up}（スラー用）
        const tempoRowY = new Map(); // 小節 → テンポ・速さのことばを書いた高さ（いちばん上の段）
        const tempoRowX = new Map(); // パート譜：小節 → その行（四角・ことば・♩＝）の左右のはし
        const headsB = new Map(); // 下の声部の音（下の声部のスラー用）
        const headsA = new Map(); // 上の声部の音
        // 1つの音節を何音かでのばすとき（メリスマ）は、歌詞のあとに横線をひく
        const lyOwn = st.sub === 0 && st.notes.some((n) => n.ly);
        const lastLy = lyOwn ? Math.max(...st.notes.filter((n) => n.ly).map((n) => n.s)) : -1;
        const inSlur = (a, z) => (st.part.slurs || []).some((sl) => sl.s <= a && sl.e >= z);
        let mel = null;
        const lyrBuf = []; // 歌詞は段ごとにまとめて書く（せまいときは、となりと重ならないように小さく）
        const melFlush = () => {
          if (mel && !mel.hy && mel.last != null && mel.last + 5 > mel.x0 + 4) o.push(`<line x1="${mel.x0}" x2="${mel.last + 5}" y1="${lyrY + 1}" y2="${lyrY + 1}" stroke="#111" stroke-width="1.1"/>`);
          mel = null;
        };
        const prevOf = { A: null, B: null, C: null };
        for (const B of sys.bars) {
          const bb = B.b;
          if (barInfo[bb].hide) continue; // まとめた休みの2つ目から
          const kcB = st.kcs[bb];
          const keyAcc = keyAccOf(kcB);
          const barAcc = {};
          // 拍子・調が変わる小節の頭
          {
            let cx2 = B.x0 + 5;
            // 音部記号が変わる（小さく書く）
            if (B.clefChg) {
              if (!perc && st.clefAt && bb > 0 && st.clefAt(bb) !== st.clefAt(bb - 1)) {
                st.clef = st.clefAt(bb);
                st.baseDn = st.baseAt(bb);
                if (bb !== b0) {
                  const sp2 = SP * 0.78;
                  if (st.clef === 'percC') o.push(G('unpitchedPercussionClef1', cx2 + 5, yOf(4), `class="clefchg" data-pi="${st.pi}" data-b="${bb}" fill="#111"`, sp2));
                  else if (st.clef === 'bass') o.push(G('fClef', cx2 + 2, yOf(6), `class="clefchg" data-pi="${st.pi}" data-b="${bb}" fill="#111"`, sp2));
                  else if (st.clef === 'alto') o.push(G('cClef', cx2 + 2, yOf(4), `class="clefchg" data-pi="${st.pi}" data-b="${bb}" fill="#111"`, sp2));
                  else if (C_CLEF[st.clef] && st.clef !== 'alto') o.push(G('cClef', cx2 + 2, yOf(C_CLEF[st.clef][0]), `class="clefchg" data-pi="${st.pi}" data-b="${bb}" fill="#111"`, sp2));
                  else o.push(G('gClef', cx2 + 2, yOf(2), `class="clefchg" data-pi="${st.pi}" data-b="${bb}" fill="#111"`, sp2));
                }
              }
              cx2 += 22;
            }
            if (B.keyChg && !perc) {
              const nk = kcB;
              const ok = st.kcs[bb - 1];
              if (bb !== b0 && ok !== nk) { o.push(`<g class="ksig" data-b="${bb}">`); keyChange(ok, nk, cx2); o.push('</g>'); } // 調が変わらない段（ほかの段だけが持ちかえた）には書かない
              cx2 += Math.max(...staves.map((s2) => kcW(s2.kcs[bb - 1], s2.kcs[bb])));
            } else if (B.keyChg) cx2 += Math.max(...staves.map((s2) => kcW(s2.kcs[bb - 1], s2.kcs[bb])));
            if (B.mChg) { const mm2 = mShow(bb); const wide = Math.max(String(mm2[0]).length, String(mm2[1]).length) > 1 ? GW('timeSig4') / 2 + 1 : 0; o.push(`<g class="tsig" data-b="${bb}">`); if (addAt(bb)) addSig(addAt(bb), cx2 - 1); else if (symAt(bb)) o.push(G(symAt(bb), cx2 + 6 - GW(symAt(bb)) / 2, yOf(4))); else { digits(mm2[0], yOf(6), cx2 + 6 + wide); digits(mm2[1], yOf(2), cx2 + 6 + wide); } o.push('</g>'); } // 2けたの数字（12/8 など）は、小節線にかからないように右へ
          }
          const notPick = (ev) => !(bb === 0 && pickup && ev.pos < bL(0) - pickup);
          const gapsB = st.gapB ? st.gapB.get(bb) : null;
          const accAt = new Map(); // この小節の、位置 → 書いた臨時記号（2つの声部で列をいっしょに）
          // mode 0: 1声部だけ / 1: 上の声部（ぼう上） / 2: 下の声部（ぼう下）
          const drawEvs = (evs, mode, stream, allBars, other) => {
          const drawn = [];
          const tripRests = []; // 3連符の中の休符（かぎの はばに入れる）
          const restLater = [];
          let prevHead = prevOf[stream];
          // 2つの声部の休符：上の声部は上へ、下の声部は下へ。同じ時間に鳴っている相手の声部の音にかさなるときは、もっと外へよける
          const yRof = (ev) => {
            if (!mode || st.part.merged) return yOf;
            let sh = mode === 1 ? 4 : -4;
            const len = ev.whole ? bL(bb) : ev.len;
            const hh = ev.whole || ev.base >= 96 ? 1 : ev.base === 24 ? 2 : 3; // 休符の高さの半分（線の位置の数）
            for (const e of other || []) {
              if (e.rest || !e.pitches || e.pos >= ev.pos + len || e.pos + e.len <= ev.pos) continue;
              for (const pp of e.pitches) {
                const q = perc ? Math.floor((pp - 1000) / 10) : spell(pp, kcB).dn - st.baseDn;
                if (mode === 2) sh = Math.min(sh, 2 * Math.floor((q - 5 - hh) / 2)); else sh = Math.max(sh, 2 * Math.ceil((q - 3 + hh) / 2));
              }
            }
            sh = Math.max(-10, Math.min(10, sh));
            return (q) => yOf(q + sh);
          };
          for (let ei = 0; ei < evs.length; ei++) {
            const ev = evs[ei];
            if (BLANK.has(bb)) { prevHead = null; continue; }
            const x0 = xAt(bb, ev.pos);
            if (ev.rest) {
              const rx = ev.whole ? (B.x0 + B.x1) / 2 - 5 : x0;
              // 読みこんだ楽譜で、この声部がとちゅうで終わっている所：休符を書かない
              if (mode && gapsB && gapsB.some((g) => g.v === mode && ev.abs >= g.s && ev.abs < g.e)) { prevHead = null; continue; }
              // 声部3は、足した音だけを書く（休符は書かない。楽譜ソフトの「かくした休符」と同じ）
              if (stream === 'C') { prevHead = null; continue; }
              // まとめた打楽器の段（ティンパニと打楽器など）：休符は1組だけ。下の声部の休符は書かない。
              // 上の声部の休符も、その間に下の声部の音が鳴っていれば書かない（両方とも休みの所だけ、ふつうの高さに1つ）
              const MRG = mode && st.part.merged;
              if (MRG && mode === 2) { prevHead = null; continue; }
              if (MRG && mode === 1) { const len = ev.whole ? bL(bb) : ev.len; if ((other || []).some((e) => !e.rest && e.pos < ev.pos + len && e.pos + e.len > ev.pos)) { prevHead = null; continue; } }
              // 休符につけた記号（フェルマータ）：休符の上、五線の外に書く
              if (stream === 'A' && st.part.restMarks && st.sub === 0) { const rm = st.part.restMarks.find((m) => m.t >= ev.abs && m.t < ev.abs + ev.len); if (rm && (rm.art || []).includes('ferm')) o.push(G('fermataAbove', rx + 5 - GW('fermataAbove') / 2, Math.min(yOf(8) - 7, st.rmY != null ? st.rmY : Infinity))); }
              const yR = yRof(ev);
              // 8分・16分などの休符は、連桁の中にあるかもしれないので、連桁を書いたあとに置く
              if (!ev.whole && ev.base < 48) restLater.push({ ev, x: rx, yOf: yR });
              else drawRest(o, ev, rx, yR, 0, st.pi, stream);
              if (ev.trip) tripRests.push({ x: rx, ev, rest: true, yOf: yR });
              if (stream === 'A') melFlush();
              prevHead = null;
              continue;
            }
            // 次の音（♯/♭の向きを決める）
            let nextP = null;
            for (let j = ei + 1; j < evs.length; j++) if (!evs[j].rest) { nextP = evs[j].pitches[evs[j].pitches.length - 1]; break; }
            if (nextP == null && allBars[bb + 1]) { const nx = allBars[bb + 1].find((e) => !e.rest); if (nx) nextP = nx.pitches[nx.pitches.length - 1]; }
            let prevP = null;
            for (let j = ei - 1; j >= 0; j--) if (!evs[j].rest) { prevP = evs[j].pitches[evs[j].pitches.length - 1]; break; }
            if (prevP == null && bb > 0 && allBars[bb - 1]) { const pv = [...allBars[bb - 1]].reverse().find((e) => !e.rest); if (pv) prevP = pv.pitches[pv.pitches.length - 1]; }
            let heads;
            if (perc) {
              heads = ev.pitches.map((p) => ({ pos: Math.floor((p - 1000) / 10), shape: (p - 1000) % 10, accTxt: null, p }));
            } else {
              heads = ev.pitches.map((m) => {
                const top = ev.pitches[ev.pitches.length - 1];
                const sp = ev.enh ? spellPref(m, kcB, ev.enh) : (ev.sps && spellExact(m, ev.sps[pcOf(m)])) || (m === top ? spellLine(m, kcB, prevP, nextP) : spellPref(m, kcB, 0));
                const pos = sp.dn - st.baseDn;
                const cur = sp.dn in barAcc ? barAcc[sp.dn] : keyAcc[sp.letter];
                let accTxt = null;
                if (cur !== sp.acc && !ev.tieEnd) { accTxt = ACC_CH[sp.acc]; barAcc[sp.dn] = sp.acc; }
                return { pos, accTxt, acc: sp.acc, p: m - st.trAt(ev.abs) + 12 * st.ottAt(ev.abs) };
              });
            }
            heads.sort((a, c) => a.pos - c.pos);
            const lo = heads[0].pos;
            const hi = heads[heads.length - 1].pos;
            // 相手の声部がもう終わっている所（休符も書かない）では、ぼうの向きを自由にする（1つの声部のときと同じ）
            const free = !!(mode && gapsB && gapsB.some((g) => g.v !== mode && ev.abs >= g.s && ev.abs < g.e));
            const modeE = free ? 0 : mode;
            const up = ev.sd && !perc ? ev.sd > 0 : perc || modeE === 1 ? true : modeE === 2 ? false : !((hi - 4) > (4 - lo) || ((hi - 4) === (4 - lo) && hi >= 4));
            // 2度の音は符頭を横にずらす
            const disp = new Array(heads.length).fill(0);
            if (up) { for (let i = 1; i < heads.length; i++) if (heads[i].pos - heads[i - 1].pos === 1 && !disp[i - 1]) disp[i] = 10.5; }
            else { for (let i = heads.length - 2; i >= 0; i--) if (heads[i + 1].pos - heads[i].pos === 1 && !disp[i + 1]) disp[i] = -10.5; }
            // 上の声部の音が、下の声部の音と2度以内（または交差）：上の声部を右へずらす（浄書のきまり）。同じ音（同じ形）なら符頭を共有
            let shiftX = 0;
            if (stream === 'C' && modeE === 1 && other && other.some((e) => !e.rest && e.pitches && e.pos === ev.pos)) shiftX = GW('noteheadBlack') + 2;
            else if (modeE === 1 && other && !perc) {
              const oe = other.find((e) => !e.rest && e.pitches && e.pos === ev.pos);
              if (oe) {
                const oPos = oe.pitches.map((pp) => spell(pp, kcB).dn - st.baseDn);
                // 同じ高さ・同じ形の音は、符頭を共有できる（ずらさない）。それ以外で2度以内にある音があれば、ずらす
                const share = (ev.base < 96) === (oe.base < 96) && ev.base < 192 && oe.base < 192 && !!ev.dot === !!oe.dot;
                const clash = heads.some((h) => oPos.some((q) => Math.abs(q - h.pos) <= 1 && !(q === h.pos && share)));
                if (clash) shiftX = GW('noteheadBlack') + 1;
              }
            }
            const x = x0 + shiftX;
            const filled = ev.base < 96;
            const sel = edit && edit.sel && edit.part === st.pi;
            let accCol = 0;
            let lastAccPos = 99;
            const ysAll = [];
            // 装飾音符（小さな8分音符・斜線つき）
            if (!perc && ev.first && ev.gr != null) {
              // 装飾音符：1つなら8分音符（短前打音は斜線つき・長前打音は斜線なし）、2つ以上は16分音符を連桁でつなぐ
              const gl = grOf(ev.gr);
              const SPg = SP * 0.62;
              const gw = GW('noteheadBlack', SPg);
              const anyAcc = heads.some((h) => h.accTxt);
              const gEnd = x - GW('noteheadBlack') / 2 - (anyAcc ? 11 : 0) - ((ev.art || []).includes('arp') ? 9 : 0) - 11;
              const gap = gw + 4.5;
              const gxs = gl.map((_, i) => gEnd - (gl.length - 1 - i) * gap);
              const gys = [];
              gl.forEach((gp, i) => {
                const gs = spellPref(gp + st.trAt(ev.abs) - 12 * st.ottAt(ev.abs), kcB, (Array.isArray(ev.gre) ? ev.gre[i] : ev.gre) || 0); // gre：前打音の ♯・♭ の書き方（1＝♯、−1＝♭）
                const gpos = gs.dn - st.baseDn;
                const gy = yOf(gpos);
                const gx = gxs[i];
                gys.push(gy);
                for (let lp = -2; lp >= gpos; lp -= 2) o.push(`<line x1="${gx - gw / 2 - 2}" x2="${gx + gw / 2 + 2}" y1="${yOf(lp)}" y2="${yOf(lp)}" stroke="#111" stroke-width="1"/>`);
                for (let lp = 10; lp <= gpos; lp += 2) o.push(`<line x1="${gx - gw / 2 - 2}" x2="${gx + gw / 2 + 2}" y1="${yOf(lp)}" y2="${yOf(lp)}" stroke="#111" stroke-width="1"/>`);
                o.push(G('noteheadBlack', gx - gw / 2, gy, 'class="grace" fill="#111"', SPg));
                const gcur = gs.dn in barAcc ? barAcc[gs.dn] : keyAcc[gs.letter];
                if (gcur !== gs.acc) { const an = ACC_G[gs.acc] || 'accidentalNatural'; o.push(G(an, gx - gw / 2 - GW(an, SPg) - 1.5, gy, 'fill="#111"', SPg)); barAcc[gs.dn] = gs.acc; }
              });
              const top = Math.min(...gys) - 2.6 * SP;
              const sxs = gxs.map((gx) => gx + gw / 2 - 0.4);
              gl.forEach((_, i) => o.push(`<line x1="${sxs[i]}" x2="${sxs[i]}" y1="${gys[i] - 1}" y2="${gl.length > 1 ? top : gys[i] - 2.6 * SP}" stroke="#111" stroke-width="0.8"/>`));
              if (gl.length === 1) {
                const sy2 = gys[0] - 2.6 * SP;
                o.push(G('flag8thUp', sxs[0] - 0.4, sy2, 'fill="#111"', SPg));
                if (!ev.grl) o.push(`<line x1="${sxs[0] - 4}" x2="${sxs[0] + 5}" y1="${sy2 + 11}" y2="${sy2 + 4}" stroke="#111" stroke-width="0.9"/>`);
              } else {
                // 16分音符の連桁（2本）
                o.push(`<rect x="${sxs[0]}" y="${top}" width="${sxs[sxs.length - 1] - sxs[0] + 0.8}" height="2.4" fill="#111"/><rect x="${sxs[0]}" y="${top + 4}" width="${sxs[sxs.length - 1] - sxs[0] + 0.8}" height="2.4" fill="#111"/>`);
              }
            }
            const dotIdx = []; // 付点の位置（旗があれば、あとで旗の右へずらす）
            for (let i = heads.length - 1; i >= 0; i--) {
              const h = heads[i];
              const hx2 = x + disp[i];
              const y = yOf(h.pos);
              ysAll.push(y);
              const nhk = !perc && ev.nhs ? ev.nhs[h.p] : null; // ひし形（ハーモニクス）・×の符頭
              const hn = nhk === 'x' ? (ev.base >= 96 ? 'noteheadXHalf' : 'noteheadXBlack') : headName(ev.base, perc ? h.shape : 0);
              const hw = GW(hn) / 2;
              const le = hw + 0.4 * SP;
              if (h.pos < -1) for (let lp = -2; lp >= h.pos; lp -= 2) o.push(`<line x1="${x - le + Math.min(0, disp[i])}" x2="${x + le + Math.max(0, disp[i])}" y1="${yOf(lp)}" y2="${yOf(lp)}" stroke="#111" stroke-width="1.3"/>`);
              if (h.pos > 9) for (let lp = 10; lp <= h.pos; lp += 2) o.push(`<line x1="${x - le + Math.min(0, disp[i])}" x2="${x + le + Math.max(0, disp[i])}" y1="${yOf(lp)}" y2="${yOf(lp)}" stroke="#111" stroke-width="1.3"/>`);
              const isSel = sel && edit.sel.has(ev.src + ':' + h.p);
              // 楽器の音域の外（画面で書いているときだけ）：赤＝出せない、オレンジ＝むずかしい
              let R = edit && st.part.range;
              if (edit && st.part.rangeChg) for (const c of st.part.rangeChg) { if (c.t <= ev.abs) R = c.r; else break; } // 持ちかえた楽器の音域
              const outP = R && (h.p < R[0] || h.p > R[1]);
              const outA = R && !outP && (h.p < R[2] || h.p > R[3]);
              const col = isSel ? SELC : outP ? '#e03131' : outA ? '#d9480f' : (ev.cols && NOTE_COLS[ev.cols[h.p]]) || '#111';
              const data = `class="nh" data-pi="${st.pi}" data-s="${ev.src}" data-e="${ev.srcEnd}" data-p="${h.p}"${stream === 'B' ? ' data-v="2"' : ''}`;
              // 符頭のまわりに、クリックしやすい透明な当たりを入れる
              if (!COMPACT) o.push(`<rect ${data.replace('class="nh"', 'class="nhhit"')} x="${hx2 - hw - 2}" y="${y - 5}" width="${hw * 2 + 4}" height="10" fill="transparent"/>`);
              if (st.part.slash) o.push(`<path ${data} d="M${hx2 - 6} ${y + 6} L${hx2 + 2} ${y - 6} L${hx2 + 6} ${y - 6} L${hx2 - 2} ${y + 6} Z" fill="${col}"/>`); // スラッシュ（コードのリズム）
              else if (nhk === 'diamond') {
                const dw = hw + 0.6;
                const dh = SP / 2 + 0.6;
                o.push(`<path ${data} d="M${hx2 - dw} ${y} L${hx2} ${y - dh} L${hx2 + dw} ${y} L${hx2} ${y + dh} Z" fill="${ev.base >= 96 ? 'none' : col}" stroke="${col}" stroke-width="${ev.base >= 96 ? 1.3 : 0.6}"/>`);
              } else if (ev.sm && !perc) { const sps = SP * 0.72; const hws = GW(hn, sps) / 2; o.push(G(hn, up ? hx2 + hw - 2 * hws : hx2 - hw, y, `${data} fill="${col}"`, sps)); } // 小さい音符：ぼうの側にそろえる
              else o.push(G(hn, hx2 - hw, y, COMPACT ? `${data} fill="${col}" stroke="transparent" stroke-width="0.45" pointer-events="all"` : `${data} fill="${col}"`)); // まとめるときは、当たりの四角のかわりに、すきとおったふちで、おしやすく
              if (h.accTxt && !st.part.slash) {
                if (lastAccPos - h.pos < 6) accCol++; else accCol = 0;
                lastAccPos = h.pos;
                // もう一方の声部の臨時記号と、同じ列でかさならないように（左の列へ）
                const occ = accAt.get(ev.pos) || [];
                while (occ.some((q) => q.col === accCol && Math.abs(q.pos - h.pos) < 6)) accCol++;
                occ.push({ pos: h.pos, col: accCol });
                accAt.set(ev.pos, occ);
                const an = ACC_G[h.acc] || 'accidentalNatural';
                o.push(G(an, x0 - hw - GW(an) - 2.5 - accCol * 9 + Math.min(0, ...disp), y, `fill="${col}"`)); // 左にずれた符頭（2度）がある和音では、その分だけ左へ
              }
              if (ev.dot) { const dy = h.pos % 2 === 0 ? -SP / 2 : 0; dotIdx.push(o.length); o.push(G('augmentationDot', x + hw + 3 + Math.max(0, ...disp), y + dy, `fill="${col}"`)); }
            }
            // 階名・歌詞
            if (!perc && nameOf && ev.first && stream === 'A') o.push(`<text x="${x}" y="${textY}" font-size="10.5" font-weight="600" text-anchor="middle" fill="#1e3a8a">${esc(heads.map((h) => nameOf(h.p)).reverse().join('・'))}</text>`);
            if (fbH && ev.first && stream === 'A') {
              const ms = heads.map((h) => st.part.fb.marks[ev.abs + ':' + h.p]).filter(Boolean);
              if (ms.length) o.push(fbSvg(st.part.fb.k, x, fbY, ms));
            }
            if (!perc && fingOn(st) && ev.first && stream === 'A' && heads.length === 1) {
              const f = FING[heads[0].p + (FING.shino && st.part.inst === 'shinobue' ? 12 : 0)]; // 篠笛のパートは、書いた音より1オクターブ上で鳴る
              if (f) o.push(fingerSvg(x, fingY, f));
            }
            const lyr0 = ev.first ? (ev.ly || (st.notes.some((n) => n.ly) ? '' : st.lyrics[ev.syll])) : '';
            const lyHy = /.-$/.test(lyr0 || ''); // 「Hap-」＝つぎの音節とハイフンでつなぐ
            const lyr = lyHy ? lyr0.slice(0, -1) : lyr0;
            if (st.sub === 0 && lyr && stream === 'A') lyrBuf.push({ x, t: lyr, hy: lyHy, row: 0, s: ev.abs });
            // 2番・3番の歌詞は、1番の下の行に
            if (st.sub === 0 && ev.first && stream === 'A') for (const [k, row] of [['ly2', 1], ['ly3', 2]]) { const v = ev[k]; if (v) { const hy = /.-$/.test(v); lyrBuf.push({ x, t: hy ? v.slice(0, -1) : v, hy, row, s: ev.abs }); } }
            // 対位法：定旋律との音程の数字
            if (opts.ivNums && st.part.id === opts.ivPart && ev.first && stream === 'A' && opts.ivNums[ev.src] != null) o.push(`<text x="${x}" y="${lyrY}" font-size="11.5" font-weight="600" text-anchor="middle" fill="#1e3a8a">${esc(opts.ivNums[ev.src])}</text>`);
            if (lyOwn && stream === 'A') {
              if (lyr) { melFlush(); mel = { x0: x + textW(lyr) / 2 + 2, last: null, s: ev.abs, hy: lyHy }; }
              else if (mel && (!ev.first || ev.abs < lastLy || inSlur(mel.s, ev.abs))) mel.last = x;
              else melFlush();
            }
            const flags = ev.base <= 6 ? 3 : ev.base <= 12 ? 2 : ev.base <= 24 ? 1 : 0;
            const d = { x, up, lo, hi, flags: st.part.slash ? 0 : flags, hasStem: ev.base < 192 && !st.part.slash, ev, yOf, beatIdx: beamIdxOf(ev.pos, mAt(bb), grpAt(bb)), heads, disp, forced: ev.sd && !perc ? ev.sd > 0 : modeE ? modeE === 1 : perc ? true : null, free, tw: !!modeE, dotIdx };
            drawn.push(d);
            if (!headsAt.has(ev.abs) || stream === 'A') headsAt.set(ev.abs, d);
            (stream === 'A' ? headsA : headsB).set(ev.abs, d);
            if (prevHead && prevHead.ev.tie) drawTie(o, prevHead, d, yOf);
            prevHead = d;
          }
          prevOf[stream] = prevHead;
          // 2つの音のトレモロ：2つのぼうの向きをそろえる（中央線からいちばん遠い音で決める）
          for (const d of drawn) {
            if (!d.ev.t2 || !d.hasStem || d.forced != null) continue;
            const e = drawn.find((q) => q.ev === d.ev.t2);
            if (!e || e.forced != null || e.up === d.up) continue;
            const hiF = Math.max(d.hi, e.hi) - 4, loF = 4 - Math.min(d.lo, e.lo);
            d.up = e.up = !(hiF >= loF);
          }
          drawStemsAndBeams(o, drawn, mAt(bb));
          for (const R of restLater) drawRest(o, R.ev, R.x, R.yOf, restShift(R, drawn), st.pi, stream);
          drawTriplets(o, drawn, yOf, tripRests, st.hasLyr && st.sub === 0 && stream === 'A' && !st.notes2.length); // 歌詞のある段は、3連符の数字を上に（歌詞とぶつからないように）
          return drawn;
          };
          const MM = barInfo[bb].mm;
          if (MM) {
            // まとめた休み：五線のまん中に太い線、上に小節の数
            const xa = B.x0 + 14 + barInfo[bb].chgRoom;
            const xz = B.x1 - 10;
            o.push(`<rect class="mmrest" x="${xa}" y="${yOf(4) - SP * 0.45}" width="${xz - xa}" height="${SP * 0.9}" fill="#111"/><line x1="${xa}" x2="${xa}" y1="${yOf(6)}" y2="${yOf(2)}" stroke="#111" stroke-width="1.3"/><line x1="${xz}" x2="${xz}" y1="${yOf(6)}" y2="${yOf(2)}" stroke="#111" stroke-width="1.3"/>`);
            digits(MM, yOf(12), (xa + xz) / 2);
          }
          const MR = !MM && st.mrepSame && st.mrepSame(bb);
          if (MR) {
            // 小節のくり返し記号（％のような形）
            const cx = (B.x0 + 14 + barInfo[bb].chgRoom + B.x1) / 2;
            o.push(`<path class="mrep" data-pi="${st.pi}" data-b="${bb}" d="M${cx - 9} ${yOf(2) + 1} L${cx + 5} ${yOf(6) - 1} L${cx + 9} ${yOf(6) - 1} L${cx - 5} ${yOf(2) + 1} Z" fill="#111"/><circle cx="${cx - 7}" cy="${yOf(5)}" r="2.1" fill="#111"/><circle cx="${cx + 7}" cy="${yOf(3)}" r="2.1" fill="#111"/>`);
          }
          const two = !MM && !MR && st.has2[bb];
          const three = !MM && !MR && st.has3[bb];
          const drawn = MM || MR ? [] : drawEvs(st.bars[bb].filter(notPick), two || three ? 1 : 0, 'A', st.bars, two ? st.bars2[bb] : three ? st.bars3[bb] : null);
          if (two) drawn.push(...drawEvs(st.bars2[bb].filter(notPick), 2, 'B', st.bars2, st.bars[bb]));
          else prevOf.B = null;
          // 声部3：声部2がない小節はぼう下（2つの声部と同じ）。声部2もあるときは、ぼう上で、声部1の音と同じ時は右へずらす
          if (three) drawn.push(...drawEvs(st.bars3[bb].filter(notPick), two ? 1 : 2, 'C', st.bars3, st.bars[bb]));
          else prevOf.C = null;
          // アーティキュレーション（符頭の、ぼうと反対がわ）
          for (const d of drawn) {
            const arts = d.ev.first ? d.ev.art || [] : [];
            let k = 0;
            let artTop = Infinity; // 符頭の上に書いた記号のいちばん上
            let edge = null; // いま書いた記号の外がわのはし
            for (const a of arts) {
              if (ABOVE_ART.has(a) || !['stac', 'ten', 'acc', 'marc', 'stacc2'].includes(a)) continue;
              // 2つの声部がある小節：記号は、ぼうの先（外がわ）に書く。符頭がわに書くと、相手の声部の音にかさなる
              const stemSide = d.tw && d.hasStem;
              const below = stemSide ? !d.up : d.up;
              const tipA = d.tipY != null ? d.tipY : stemEnd(d);
              const nm = { stac: 'articStaccato', ten: 'articTenuto', acc: 'articAccent', marc: 'articMarcato', stacc2: 'articStaccatissimo' }[a] + (below ? 'Below' : 'Above');
              if (!Glyphs.g[nm]) continue;
              const bbA = Glyphs.g[nm].bbox || [0, -0.5, 1, 0];
              const gT = bbA[1] * SP; // 記号の上のはし（書く位置から）
              const gB = bbA[3] * SP; // 下のはし
              // 記号の、符頭（ぼうの先）がわのはしを置く高さ
              const near = edge != null ? edge + (below ? 2.5 : -2.5) : stemSide ? (d.up ? tipA - 3 : tipA + 3) : below ? d.yOf(d.lo) + 5 : d.yOf(d.hi) - 5;
              let yy = below ? near - gT : near - gB;
              // アクセント・マルカートは五線の外に、いちばん外の線から少しはなして（線にくっつくと見にくい）
              const big = a === 'acc' || a === 'marc';
              if (big && !below && yy + gB > yOf(8) - 3) yy -= yy + gB - (yOf(8) - 3);
              if (big && below && yy + gT < yOf(0) + 3) yy += yOf(0) + 3 - (yy + gT);
              // 五線の中に入るときは、線と線のあいだ（間）のまん中に（線の上にかからないように）。外がわへずらす
              const cy0 = yy + (gT + gB) / 2;
              if (!big && cy0 > yOf(8) - 1 && cy0 < yOf(0) + 1) {
                const q = (yOf(0) - cy0) / (SP / 2); // 位置（線＝偶数）
                let qq = Math.round(q);
                if (qq % 2 === 0) qq += below ? -1 : 1; // 線の上なら、外がわの間へ
                if (below ? qq > q + 0.01 : qq < q - 0.01) qq += below ? -2 : 2; // 内がわへもどらない
                const cy1 = yOf(qq);
                if (cy1 > yOf(8) - 1 && cy1 < yOf(0) + 1) yy += cy1 - cy0;
              }
              const ax = stemSide ? stemX(d) : d.x; // ぼうがわの記号は、ぼうの上（浄書のきまり）
              o.push(G(nm, ax - GW(nm) / 2, yy));
              const aT = yy + gT;
              const aB = yy + gB;
              if (!below) artTop = Math.min(artTop, aT - 1);
              edge = below ? aB : aT;
              // 書いた記号の上下のはし（3連符の数字・スラーをその外へ）
              if (below) d.outB = Math.max(d.outB == null ? -Infinity : d.outB, aB); else d.outT = Math.min(d.outT == null ? Infinity : d.outT, aT);
              k++;
            }
            // フェルマータ・指番号・装飾記号は、スラーを書いたあとで、その外がわに置く（スラーが記号を横切らないように）
            if (arts.some((a) => ABOVE_ART.has(a)) || (d.ev.first && d.ev.fg)) (st._orn || (st._orn = [])).push((slurY) => {
            let yy = Math.min(d.yOf(9.5), d.yOf(d.hi) - 8, d.up && d.hasStem ? (d.tipY != null ? d.tipY : stemEnd(d)) - 4 : Infinity, artTop - 2, d.tupTop != null ? d.tupTop - 2 : Infinity);
            // 2つの声部の下の声部（ぼうが下）：フェルマータ・装飾記号は下（ぼうの先の外）に書く
            const lowV = d.tw && d.hasStem && !d.up;
            let yb = lowV ? Math.max(d.tipY != null ? d.tipY : stemEnd(d), d.outB != null ? d.outB : -Infinity, d.tupBot != null ? d.tupBot : -Infinity) + 4 : 0;
            {
              // スラーが十分に高い所を通るなら、記号はスラーの内がわ（音の近く）のまま。せまいときだけ、スラーの外へ出す
              const sy = slurY(d, !lowV);
              const room = 13 * (arts.filter((a) => ABOVE_ART.has(a)).length + (d.ev.first && d.ev.fg ? String(d.ev.fg).length : 0)) + 4;
              if (sy != null) { if (lowV) { if (sy < yb + room) yb = Math.max(yb, sy + 7); } else if (sy > yy - room) yy = Math.min(yy, sy - 7); }
            }
            if (arts.includes('ferm')) {
              if (lowV && Glyphs.g.fermataBelow) { const bbF = Glyphs.g.fermataBelow.bbox; o.push(G('fermataBelow', d.x - GW('fermataBelow') / 2, yb - (bbF ? bbF[1] * SP : 0))); yb += (bbF ? (bbF[3] - bbF[1]) * SP : 12) + 3; }
              else { o.push(G('fermataAbove', d.x - GW('fermataAbove') / 2, yy)); yy -= 14; }
            }
            // 指番号（音にいちばん近く）
            if (d.ev.first && d.ev.fg) {
              const fs = String(d.ev.fg);
              const rom = st.part.tabTuning === 'shamisen'; // 三味線の左手の指は Ⅰ・Ⅱ・Ⅲ
              fs.split('').forEach((c) => { o.push(`<text x="${d.x}" y="${yy}" font-size="10.5" font-weight="600" text-anchor="middle" fill="#111" class="fing">${esc(rom ? SM_FING[c] || c : c)}</text>`); yy -= 10; });
              yy -= 3;
            }
            // 装飾記号・弓の記号（その上へ、積み重ねる）
            for (const a of arts) {
              if (SHAPE_ART[a]) { o.push(SHAPE_ART[a](d.x, yy)); yy -= 11; continue; }
              const nm = ORN_G[a];
              if (!nm || !Glyphs.g[nm]) continue;
              if (a === 'tr' && (st.part.trills || []).some((q) => q.s === d.ev.src)) continue; // 波線つきのトリルは、線のほうで書く
              const bb2 = Glyphs.g[nm].bbox;
              if (lowV && !(a === 'tr' && d.ev.tra != null)) { o.push(G(nm, stemX(d) - GW(nm) / 2, yb - (bb2 ? bb2[1] * SP : -12))); yb += (bb2 ? (bb2[3] - bb2[1]) * SP : 12) + 3; continue; }
              const bot = bb2 ? bb2[3] * SP : 0;
              o.push(G(nm, d.x - GW(nm) / 2, yy - bot));
              yy -= (bb2 ? (bb2[3] - bb2[1]) * SP : 12) + 3;
              // トリルの上の音の ♯・♭・♮（小さく、トリルの上に）
              if (a === 'tr' && d.ev.tra != null) {
                const an = ACC_G[d.ev.tra] || 'accidentalNatural';
                o.push(G(an, d.x - GW(an, SP * 0.6) / 2, yy - 5, 'fill="#111"', SP * 0.6));
                yy -= 13;
              }
            }
            if (lowV) d.ornB = yb; else d.ornT = yy + 2;
            });
            // トレモロ（ぼうの上に斜線3本）
            if (arts.includes('trem')) {
              const tg = 'tremolo' + ([1, 2, 3].includes(d.ev.trs) ? d.ev.trs : 3); // 斜線の数（1本＝8分・2本＝16分・3本＝32分）
              if (d.hasStem) {
                const sx3 = stemX(d);
                const ym = d.up ? d.yOf(d.hi) - 2 * SP : d.yOf(d.lo) + 2 * SP;
                o.push(G(tg, sx3, ym));
              } else o.push(G(tg, d.x, d.yOf(d.hi) - 2 * SP));
            }
            // 2つの音のトレモロ：つぎの音とのあいだに、太い斜線
            const d2 = arts.includes('trem2') && d.ev.t2 ? drawn.find((q) => q.ev === d.ev.t2) : null;
            if (d2) {
              // あいての音まで、連桁を斜線の数だけわたす（全音符は符頭のあいだ、ぼうのある音は、ぼうとぼうのあいだ）
              const n2 = [1, 2, 3].includes(d.ev.trs) ? d.ev.trs : 3;
              const mid = (q) => (q.yOf(q.hi) + q.yOf(q.lo)) / 2;
              let xa, xb, ya, yb, dir;
              if (d.hasStem && d2.hasStem && d.up === d2.up) {
                xa = stemX(d) - (d.up ? 0.6 : 0); xb = stemX(d2) + (d2.up ? 0.6 : 0);
                dir = d.up ? 1 : -1; // 連桁は、ぼうの先から内がわへ重ねる
                ya = (d.tipY != null ? d.tipY : stemEnd(d)) + dir * 2; yb = (d2.tipY != null ? d2.tipY : stemEnd(d2)) + dir * 2;
              } else {
                xa = d.x + 9; xb = d2.x - 9;
                dir = 1;
                const c = (mid(d) + mid(d2)) / 2;
                ya = c + (mid(d) - c) * 0.5 - (n2 - 1) * 3.75; yb = c + (mid(d2) - c) * 0.5 - (n2 - 1) * 3.75;
              }
              const sl = Math.max(-SP, Math.min(SP, yb - ya)); // かたむきは、すこしだけ
              yb = ya + sl;
              for (let k2 = 0; k2 < n2; k2++) { const off = dir * k2 * 7.5; o.push(`<path class="trem2" d="M${xa} ${ya + off - 2} L${xb} ${yb + off - 2} L${xb} ${yb + off + 2} L${xa} ${ya + off + 2} Z" fill="#111"/>`); }
            } else if (arts.includes('trem2')) {
              const n2 = [1, 2, 3].includes(d.ev.trs) ? d.ev.trs : 3;
              const ym = (d.yOf(d.hi) + d.yOf(d.lo)) / 2 + (d.up ? -2 * SP : 2 * SP);
              const xa = d.x + 8;
              for (let k2 = 0; k2 < n2; k2++) { const yk = ym + (k2 - (n2 - 1) / 2) * 5.5; o.push(`<path class="trem2" d="M${xa} ${yk + 2} L${xa + 16} ${yk - 2} L${xa + 16} ${yk + 0.6} L${xa} ${yk + 4.6} Z" fill="#111"/>`); }
            }
            // アルペジオ（和音の左に波線）
            if (arts.includes('arp')) {
              // アルペジオの波線：楽譜の字体（Bravura）の波の部品を、下から上へたてにならべる（太く、はっきりした波）
              const ax = d.x - 6 - (d.heads.some((h) => h.accTxt) ? 11 : 0) - 5;
              const ya = d.yOf(d.hi) - 5;
              const yz = d.yOf(d.lo) + 5;
              const seg = GW('wiggleArpeggiatoUp');
              const n = Math.max(2, Math.ceil((yz - ya) / seg));
              let g = '';
              for (let k2 = 0; k2 < n; k2++) g += G('wiggleArpeggiatoUp', k2 * seg, 0);
              o.push(`<g class="arp" transform="translate(${ax} ${yz + (n * seg - (yz - ya)) / 2}) rotate(-90)">${g}</g>`);
            }
            // ブレス（息つぎ）・カエスーラ（区切り）
            if (arts.includes('breath')) o.push(G('breathMarkComma', d.x + 12, d.yOf(9.5)));
            if (arts.includes('caes')) o.push(G('caesura', d.x + 12, d.yOf(8)));
          }
          // 小節線（くり返し記号つき）
          const yT = stTop;
          const yB = stTop + 4 * SP;
          const isStart = (rep.start || []).includes(bb);
          const bEnd = MM ? bb + MM - 1 : bb; // まとめた休みは、さいごの小節の線
          const isEnd = (rep.end || []).includes(bEnd);
          if (isStart) {
            const xs0 = B.x0 + (bb === b0 ? 0 : 0);
            o.push(`<rect x="${xs0 + 1}" y="${yT}" width="3" height="${4 * SP}" fill="#222"/><line x1="${xs0 + 7}" x2="${xs0 + 7}" y1="${yT}" y2="${yB}" stroke="#222"/><circle cx="${xs0 + 11}" cy="${yOf(5)}" r="1.8" fill="#222"/><circle cx="${xs0 + 11}" cy="${yOf(3)}" r="1.8" fill="#222"/>`);
          }
          const ex = B.x1;
          if (isEnd) o.push(`<circle cx="${ex - 11}" cy="${yOf(5)}" r="1.8" fill="#222"/><circle cx="${ex - 11}" cy="${yOf(3)}" r="1.8" fill="#222"/><line x1="${ex - 7}" x2="${ex - 7}" y1="${yT}" y2="${yB}" stroke="#222"/><rect x="${ex - 4}" y="${yT}" width="3" height="${4 * SP}" fill="#222"/>`);
          else if (BL[bEnd] === 'final' || (!BL[bEnd] && (bEnd === bars - 1 || (hasJ('fine') && J.fine === bEnd)))) o.push(`<line x1="${ex - 5}" x2="${ex - 5}" y1="${yT}" y2="${yB}" stroke="#222"/><rect x="${ex - 3}" y="${yT}" width="3" height="${4 * SP}" fill="#222"/>`);
          else if (BL[bEnd] === 'double') o.push(`<line x1="${ex - 3.5}" x2="${ex - 3.5}" y1="${yT}" y2="${yB}" stroke="#222"/><line x1="${ex}" x2="${ex}" y1="${yT}" y2="${yB}" stroke="#222"/>`);
          else if (!cutAfter(bEnd)) o.push(`<line x1="${ex}" x2="${ex}" y1="${yT}" y2="${yB}" stroke="#222"/>`);
          if (si === 0 && chords && chords[bb] && !(PART && barInfo[bb].mm)) {
            const co = opts.chordObjs && opts.chordObjs[bb];
            if (opts.diagrams && opts.chordShape && co && st === staves[0]) {
              const yN = stTop - 2.9 * SP - dynRoom(st) - st.above;
              const segs = co.segs && co.segs.length ? co.segs : [{ o: 0, r: co.r, q: co.q }];
              for (const sg of segs) { const sh = opts.chordShape(sg.r, sg.q); if (sh) o.push(diagramSvg((sg.o ? xAt(bb, sg.o) : B.xs[0]) - 2, yN + 4, sh)); }
            }
            const parts = String(chords[bb]).split('・');
            if (co && co.segs && co.segs.length > 1) {
              for (const sg of co.segs) o.push(`<text x="${(sg.o ? xAt(bb, sg.o) : B.xs[0]) - 4}" y="${stTop - 2.9 * SP - dynRoom(st) - st.above}" font-size="13.5" font-weight="bold" fill="${edit ? '#c2410c' : '#111'}" class="chd" data-b="${bb}" data-o="${sg.o}">${esc(sg.name)}</text>`);
            } else if (co && co.h && co.hAt && parts.length === 2) {
              o.push(`<text x="${B.xs[0] - 4}" y="${stTop - 2.9 * SP - dynRoom(st) - st.above}" font-size="13.5" font-weight="bold" fill="${edit ? '#c2410c' : '#111'}" class="chd" data-b="${bb}" data-h="1">${esc(parts[0])}</text>`);
              o.push(`<text x="${xAt(bb, co.hAt) - 4}" y="${stTop - 2.9 * SP - dynRoom(st) - st.above}" font-size="13.5" font-weight="bold" fill="${edit ? '#c2410c' : '#111'}" class="chd" data-b="${bb}" data-h="2">${esc(parts[1])}</text>`);
            } else o.push(`<text x="${B.xs[0] - 4}" y="${stTop - 2.9 * SP - dynRoom(st) - st.above}" font-size="13.5" font-weight="bold" fill="${edit ? '#c2410c' : '#111'}" class="chd" data-b="${bb}">${esc(chords[bb])}</text>`);
          }
          // コメントの印（編集の画面だけ。印刷には出ない）：小節の右上に、ふせん
          if (si === 0 && edit && opts.comments && !barInfo[bb].hide) {
            const nC = opts.comments.filter((c) => c.b === bb && c.kind !== 'check').length;
            if (nC) { const cx = B.x1 - 16; const cy = stTop - 2.9 * SP - dynRoom(st) - st.above - 12; o.push(`<g class="cmt" data-b="${bb}" style="cursor:pointer"><title>コメント ${nC}件（おすと読めます）</title><rect x="${cx - 2}" y="${cy - 9}" width="${nC > 1 ? 22 : 16}" height="13" rx="3" fill="#ffe066" stroke="#e0a800" stroke-width="0.8"/><path d="M${cx + 2} ${cy + 4}l2 4l2-4z" fill="#ffe066" stroke="#e0a800" stroke-width="0.8"/><text x="${cx + (nC > 1 ? 9 : 6)}" y="${cy + 0.5}" font-size="8.5" text-anchor="middle" fill="#7a5b00">${nC > 1 ? '…' + nC : '…'}</text></g>`); }
          }
          // たしかめる所の印「？」：そのパートの段の、小節の右上（パートが楽譜に出ていない時・パートを決めていない時は、いちばん上の段）
          if (CHK && CHK[bb] && st.sub === 0 && !barInfo[bb].hide) {
            const mine = CHK[bb].filter((c) => (c.t && st.part && st.part.id === c.t) || (si === 0 && (!c.t || !CHK_IDS.has(c.t))));
            const todo = mine.filter((c) => !c.ok).length;
            if (mine.length && (edit || todo)) {
              const cx = B.x1 - 9 - (si === 0 && edit && opts.comments.some((c) => c.b === bb && c.kind !== 'check') ? 24 : 0), cy = stTop - 8;
              const col = todo ? '#e8590c' : '#9aa3b2';
              o.push(`<g class="cmt chk" data-b="${bb}"${edit ? ' style="cursor:pointer"' : ''}>${edit ? `<title>たしかめる所 ${mine.length}こ（まだ ${todo}こ）。おすと読めます</title>` : ''}<circle cx="${cx}" cy="${cy}" r="6" fill="${todo ? '#fff4e6' : '#f1f3f5'}" stroke="${col}" stroke-width="1"/><text x="${cx}" y="${cy + 3.2}" font-size="9.5" font-weight="bold" text-anchor="middle" fill="${col}">?</text></g>`);
            }
          }
          // 対位法のチェックの印（赤＝まちがい、オレンジ＝注意）
          if (si === 0 && opts.marks && opts.marks[bb]) {
            let mx = B.xs[0] - 4;
            const my = stTop - 2.9 * SP - dynRoom(st) - st.above - (chords && chords[bb] ? 15 : 0) - (opts.words && opts.words[bb] ? 15 : 0);
            for (const m of opts.marks[bb]) { o.push(`<text x="${mx}" y="${my}" font-size="11" font-weight="bold" fill="${m.err ? '#e03131' : '#e67700'}">${esc(m.t)}</text>`); mx += textW(m.t) * 0.95 + 6; }
          }
          // rit. / accel. はコード名の上に（かさならないように）
          // 練習番号（四角の文字）と同じ小節なら、その右に書く（かさならないように）
          // テンポのことば・♩＝：その小節の音・記号のすぐ上（段のいちばん高い音に合わせて、遠くに浮かせない）
          const wx00 = si === 0 && anyReh && opts.rehearsal[bb] != null && opts.rehearsal[bb] !== '' ? Math.max(B.xs[0], B.x0 + (textW(String(opts.rehearsal[bb])) * 1.15 + 18) * TK) : B.xs[0];
          const wWord = opts.words && opts.words[bb] ? boldW(opts.words[bb], 13.5 * TK) : 0;
          const wAll = wWord + (bb > 0 && opts.tempos && opts.tempos[bb] ? (wWord ? 10 : 0) + (52 + tempoMkW(bb)) * TK : 0);
          const rhHere = si === 0 && anyReh && opts.rehearsal[bb] != null && opts.rehearsal[bb] !== '';
          const wx0 = Math.max(sys.bars[0].xs[0], Math.min(wx00, xEnd - wAll), rhHere ? B.x0 + (bb === b0 ? 0 : -2) + (textW(String(opts.rehearsal[bb])) * 1.15 + (PART ? 19 : 16)) * TK : -1e9); // 紙の右はしをこえない（練習番号の四角には、かさねない）
          const covB = []; for (let b2 = b0; b2 < b1; b2++) { const Bq = sys.bars[b2 - b0]; if (b2 === bb || (Bq && Bq.x1 > wx0 + 2 && (b2 === b0 ? Bq.x0 : Bq.xs[0] - 6) < wx0 + wAll)) covB.push(b2); }
          const tyNear = (() => {
            let hi = 8;
            // ことばの下にある小節ぜんぶの音を見る（長いことばは、となりの小節の上まで のびる）
            if (st.hiB) for (const b2 of covB) hi = Math.max(hi, st.hiB[b2] + (st.has2 && (st.has2[b2] || (st.has3 && st.has3[b2])) ? 7 : 0), st.hiBeam ? st.hiBeam[b2] : 0);
            if (covB.some((b2) => barInfo[b2].mm)) hi = Math.max(hi, 17); // まとめた休みの数字の上に
            const orn = st.ornB ? Math.max(0, ...covB.map((b2) => st.ornB[b2] || 0)) : 0;
            const txtHere = (st.part.texts || []).some((x) => !x.below && x.t >= bS(covB[0]) && x.t < bS(covB[covB.length - 1] + 1));
            const trHere = st.trl && (st.part.trills || []).some((q) => q.e > bS(covB[0]) && q.s < bS(covB[covB.length - 1] + 1));
            const ottHere = st.ottUp && st.ott.some((q) => q.k > 0 && q.e > bS(covB[0]) && q.s < bS(covB[covB.length - 1] + 1));
            return stTop - Math.max(0, hi - 10) * (SP / 2) - (hi > 9 ? 6 : 0) - (PART && hi > 9 ? 6 : 0) - (orn ? orn * 11 + 5 : 0) - (txtHere ? 18 : 0) - (trHere ? 24 : 0) - (ottHere ? 20 : 0) - dynRoom(st) - 12;
          })();
          // 前のことばと同じ高さで重なるなら、その上に
          let tyDone = null;
          const tyT = (y0) => {
            if (tyDone != null) return tyDone;
            // パート譜：音のすぐ上（高い音・タイがあれば、その上）。ふつうの楽譜：いつもの高さより下には下げない
            let y = st.dynAbove ? y0 : PART ? Math.max(y0 - 40, Math.min(tyNear, stTop - 14)) : Math.max(y0, Math.min(tyNear, stTop - 14));
            if (si === 0 && wAll && st._tmLast && st._tmLast.line === line && st._tmLast.r > wx0 - 8 && Math.abs(st._tmLast.y - y) < 16) y = Math.min(y, st._tmLast.y) - 17;
            if (si === 0) { tempoRowY.set(bb, y); if (wAll) st._tmLast = { line, r: wx0 + wAll, y }; }
            if (si === 0 && PART) tempoRowX.set(bb, [rhHere ? B.x0 - 4 : wx0 - 2, Math.max(wx0 + wAll, rhHere ? B.x0 + textW(String(opts.rehearsal[bb])) * 1.15 + 10 : 0) + 2]);
            return (tyDone = y);
          };
          const trow0 = PART && si === 0 ? o.length : -1;
          // リハーサル記号（四角でかこんだ文字）
          //   パート譜：その小節の音のすぐ上（速さのことばと同じ高さ）。フルスコア：段のいちばん上。
          //   同じ小節に速さのことば・♩＝ があるときは、どちらも、その行に左から「四角・ことば」とならべる
          if (si === 0 && anyReh && opts.rehearsal[bb] != null && opts.rehearsal[bb] !== '') {
            const t = String(opts.rehearsal[bb]);
            const withW = wAll > 0;
            const ry = PART || withW ? tyT(stTop - 2.9 * SP - dynRoom(st) - st.above - (chords && chords[bb] ? 15 : 0)) - 14 * TK : sys.y0 + 4;
            const rw = (textW(t) * 1.15 + 10) * TK;
            const rx = B.x0 + (bb === b0 ? 0 : -2);
            o.push(`<rect x="${rx}" y="${ry}" width="${rw}" height="${18 * TK}" fill="#fff" stroke="#111" stroke-width="1.3" class="rehbox" data-b="${bb}"/><text x="${rx + rw / 2}" y="${ry + 14 * TK}" font-size="${14 * TK}" font-weight="bold" text-anchor="middle" fill="#111" class="reh" data-b="${bb}">${esc(t)}</text>`);
          }
          if (si === 0 && opts.words && opts.words[bb]) o.push(`<text x="${wx0}" y="${tyT(stTop - 2.9 * SP - dynRoom(st) - st.above - (chords && chords[bb] ? 15 : 0))}" font-size="${13.5 * TK}" font-style="${/^(rit|rall|accel|string|allarg|a tempo)/i.test(opts.words[bb]) ? 'italic' : 'normal'}" font-weight="bold" fill="#111" class="twords" data-b="${bb}">${esc(opts.words[bb])}</text>`);
          // とちゅうのテンポの変化（♩ = 80）
          if (si === 0 && bb > 0 && opts.tempos && opts.tempos[bb]) {
            const ty = tyT(stTop - 2.9 * SP - dynRoom(st) - st.above - (chords && chords[bb] ? 15 : 0));
            // ことばの右に、すこしあけて（太字の欧文は、文字数の見つもりより広い）
            const tx = wx0 + (wWord ? wWord + 10 : 0);
            const mm = mAt(bb);
            const cmp = mm[1] === 8 && mm[0] % 3 === 0 && mm[0] > 3;
            const e8 = !cmp && mm[1] === 8 && !!Glyphs.g.metNote8thUp; // 3/8 など：8分音符を1拍に数える（♪＝68）
            const mk = tempoMk(bb, opts.tempos[bb], cmp ? 'q.' : e8 ? 'e' : 'q');
            const px = mk.par ? 6 * TK : 0;
            if (mk.par) o.push(`<text x="${tx}" y="${ty}" font-size="${13 * TK}" fill="#111" class="tempo" data-b="${bb}">(</text>`);
            o.push(G(mk.g, tx + px, ty, `class="tempo" data-b="${bb}" fill="#111"`, 6.5 * TK));
            if (mk.dot) o.push(G('metAugmentationDot', tx + px + 9 * TK, ty, 'fill="#111"', 6.5 * TK));
            o.push(`<text x="${tx + px + (mk.wide ? 15 : 11) * TK}" y="${ty}" font-size="${13 * TK}" fill="#111" class="tempo" data-b="${bb}">= ${mk.ca ? 'ca.' : ''}${mk.n}${mk.par ? ')' : ''}</text>`);
          }
          if (trow0 >= 0 && o.length > trow0) { o[trow0] = `<g class="trow" data-b="${bb}">` + o[trow0]; o.push('</g>'); } // パート譜の印刷：あとで、すぐ下の音の近くまで下げられるように、1つにまとめる
        }
        melFlush();
        // 2番からあるときは、段のはじめに「1.」「2.」と番号を書く
        if (st.lyrN > 1) for (let r = 0; r < st.lyrN; r++) { const f = lyrBuf.filter((q) => q.row === r).sort((a, c) => a.x - c.x)[0]; if (f) o.push(`<text x="${(f.x - textW(f.t) / 2 - 4).toFixed(1)}" y="${lyrY + r * LYR_GAP}" font-size="10" text-anchor="end" fill="#444" font-family="${SERIF}" class="lyrno">${r + 1}.</text>`); }
        // 歌詞の文字の大きさは、段の中でそろえる（となりとぶつかる所があれば、その行を全部同じだけ小さく）
        // 文字の幅は、字の種類ごとに見つもる（英字の i・l は細く、m・w は太い）
        const lyW = (t) => 1.04 * [...String(t || '')].reduce((a, c) => a + (c.charCodeAt(0) > 255 ? 12.5 : /[MW]/.test(c) ? 11.2 : /[iljtfrI.,'!\- ]/.test(c) ? 4.2 : /[A-Z]/.test(c) ? 8.8 : /[mw]/.test(c) ? 9.5 : 6.2), 0);
        for (let row = 0; row < 3; row++) {
          const rowL = lyrBuf.filter((q) => q.row === row).sort((a, c) => a.x - c.x);
          let f = 1;
          for (let i = 1; i < rowL.length; i++) { const need = (lyW(rowL[i - 1].t) + lyW(rowL[i].t)) / 2 + 4; const dx = rowL[i].x - rowL[i - 1].x; if (need > dx) f = Math.min(f, dx / need); }
          const fs = Math.max(8.5, Math.floor(12 * f * 2) / 2);
          const lyrY1 = lyrY + row * LYR_GAP;
          const wOf = (q) => (lyW(q.t) * fs) / 12;
          // 小節線をまたぐ歌詞は、小節線のこちらがわへずらす（2段の楽譜では、小節線が歌詞の行を通るので）
          const bx = sys.bars.map((B) => B.x0).concat([xEnd]);
          for (const L of rowL) { const hw = wOf(L) / 2 + 2; for (const xb of bx) if (xb > L.x - hw && xb < L.x + hw) L.x = +(xb <= L.x ? xb + hw : xb - hw).toFixed(1); }
          rowL.forEach((L, i) => {
            const prev = rowL[i - 1];
            const next = rowL[i + 1];
            // それでも入らない字だけ、横につめる
            const room = Math.min(prev ? 2 * (L.x - prev.x) - wOf(prev) : 1e9, next ? 2 * (next.x - L.x) - wOf(next) : 1e9) - 4;
            const w = wOf(L);
            const fit = w > room + 0.5 && 12 * f < 8.5 ? ` textLength="${Math.max(8, Math.min(w, room)).toFixed(1)}" lengthAdjust="spacingAndGlyphs"` : '';
            o.push(`<text x="${L.x}" y="${lyrY1}" font-size="${fs}" text-anchor="middle" fill="#111" font-family="${SERIF}" class="lyr${row ? ' lyr' + (row + 1) : ''}" data-pi="${st.pi}" data-s="${L.s}" data-row="${row}"${fit}>${esc(L.t)}</text>`);
            if (L.hy) { // ハイフン：となりの音節とのあいだのまん中（段のおわりなら、すぐうしろ）
              const a = L.x + w / 2;
              const z = next ? next.x - wOf(next) / 2 : a + 12;
              if (z - a > 5) o.push(`<line x1="${((a + z) / 2 - 3).toFixed(1)}" x2="${((a + z) / 2 + 3).toFixed(1)}" y1="${lyrY1 - 4}" y2="${lyrY1 - 4}" stroke="#111" stroke-width="1.1" class="lyhy"/>`);
            }
          });
        }
        if (st.hasLyr && opts.lyrPart && st.part.id === opts.lyrPart) { const yv = lyrY + (Math.max(1, +opts.lyrVerse || 1) - 1) * LYR_GAP; o.push(`<line class="lyrbase" data-pi="${st.pi}" x1="${L}" x2="${xEnd}" y1="${yv}" y2="${yv}" stroke="none"/>`); }
        // 予告の調号・拍子（段の終わり）
        if (caut) {
          let cx3 = xEnd + 7;
          if (cautK && !perc) {
            const nk = st.kcs[b1];
            const ok = st.kcs[b1 - 1];
            if (nk !== ok) keyChange(ok, nk, cx3);
            cx3 += cautK;
          } else if (cautK) cx3 += cautK;
          if (cautM && addAt(b1)) addSig(addAt(b1), cx3 - 1);
          else if (cautM) { digits(mShow(b1)[0], yOf(6), cx3 + 6); digits(mShow(b1)[1], yOf(2), cx3 + 6); }
          o.push(`<line x1="${xEnd - 3}" x2="${xEnd - 3}" y1="${stTop}" y2="${stTop + 4 * SP}" stroke="#222"/>`);
        }
        // スラー
        const slurGeo = [];
        for (const sl of st.part.slurs || []) {
          // スラーは、その声部の音につける（2つの声部がある段で、相手の声部の音につながらないように）
          const own = sl.v === 2 && headsB.has(sl.s) ? headsB : sl.v !== 2 && headsA.has(sl.s) ? headsA : headsAt;
          const a = own.get(sl.s) || headsAt.get(sl.s);
          const z = own.get(sl.e) || headsAt.get(sl.e);
          if (!a && !z) continue;
          const inSys = (t) => t >= bS(b0) && t < bS(b1);
          if (!inSys(sl.s) && !inSys(sl.e) && !(sl.s < bS(b0) && sl.e >= bS(b1))) continue;
          // はし（はじめ・おわり）がこの段の中にあるのに、この譜表に音がない → ほかの譜表（大譜表のもう片方）のスラー。ここには書かない
          if ((inSys(sl.s) && !a) || (inSys(sl.e) && !z)) continue;
          // スラーの中の音（この段の分）
          const inside = [...(own === headsAt ? headsAt : new Map([...headsAt, ...own])).entries()].filter(([t]) => t >= sl.s && t <= sl.e).map(([, d]) => d);
          // 上か下か：ぼうがみんな下向きなら上、みんな上向きなら下、まざっていたら上（浄書のきまり）
          let above;
          if (sl.up === 1 || sl.up === -1) above = sl.up === 1; // 自分で決めた向き
          else if ((a || z).forced != null) above = (a || z).forced;
          else {
            const ups = inside.filter((d) => d.hasStem).map((d) => d.up);
            above = !ups.length ? !(a || z).up : ups.every((u) => u) ? false : true;
          }
          // はしの高さ：ぼうがスラーの側にある音は、ぼうの先から。スタッカートなど・3連符の数字がそのがわにあれば、その外
          const tip = (d) => (d.tipY != null ? d.tipY : stemEnd(d));
          const endY = (d) => {
            let y = above ? (d.hasStem && d.up ? tip(d) - 4 : d.yOf(d.hi) - 8) : (d.hasStem && !d.up ? tip(d) + 4 : d.yOf(d.lo) + 8);
            if (above) { if (d.outT != null) y = Math.min(y, d.outT - 3); if (d.tupTop != null) y = Math.min(y, d.tupTop - 2); }
            else { if (d.outB != null) y = Math.max(y, d.outB + 3); if (d.tupBot != null) y = Math.max(y, d.tupBot + 2); }
            return y;
          };
          const xa = a ? a.x + (above && a.hasStem && a.up ? 4 : 0) : sys.bars[0].xs[0] - 6;
          const xz = z ? z.x - (!above && z.hasStem && !z.up ? 4 : 0) : xEnd - 6;
          // 前の段から続くスラー（はじめの音がこの段にない）は、終わりの音と同じ高さから、なだらかに始める。次の段へ続くスラーも同じ
          const ya = a ? endY(a) : z ? endY(z) : above ? yOf(9) : yOf(-1);
          const yz = z ? endY(z) : ya;
          const W = Math.max(1, xz - xa);
          // ふくらみ：横の長さに合わせる（短いスラーでも、ふくらみが見えるように）。とても急なスラーは、ふくらみを小さく（「（」の形にならないように）
          const steep = Math.min(1, Math.max(0.4, W / (Math.abs(yz - ya) + 1)));
          let lift = Math.min(24, 7 + W / 10) * steep * (above ? -1 : 1);
          const lim = (d) => endY(d) + (above ? -2 : 2);
          // 中の音（符頭・ぼう・連桁・記号）にさわらないよう、カーブを高く（深く）する。カーブの式：y(t) = はしを結ぶ線 + 3t(1-t)・lift（x はまっすぐ進む）
          for (const d of inside) {
            if (d === a || d === z || W < 4) continue;
            const t = (d.x - xa) / W;
            if (t < 0.2 || t > 0.8) continue;
            const need = lim(d) - (ya + (yz - ya) * t);
            const k3 = 3 * t * (1 - t);
            if (above ? need < lift * k3 : need > lift * k3) lift = need / k3;
          }
          lift = Math.max(-72, Math.min(72, lift));
          // 長さのわりに高すぎる山は、形がくずれる：はしごと外へ出して、山の高さはそのまま
          let yA = ya;
          let yZ = yz;
          const cap = 9 + W * 0.28;
          if (Math.abs(lift) > cap) { const ex = (Math.abs(lift) - cap) * 0.75 * Math.sign(lift); yA += ex; yZ += ex; lift = Math.sign(lift) * cap; }
          // まだ、はしの近くの音（急に上がる連桁など）にさわるなら、近いほうのはしを外へ出す
          for (let pass = 0; pass < 2; pass++) {
            let sA = 0;
            let sZ = 0;
            for (const d of inside) {
              if (d === a || d === z) continue;
              const t = (d.x - xa) / W;
              if (t <= 0 || t >= 1) continue;
              const y = yA + (yZ - yA) * t + 3 * t * (1 - t) * lift;
              const v = above ? y - lim(d) : lim(d) - y; // 正なら、さわっている
              if (v <= 0) continue;
              if (t < 0.5) sA = Math.max(sA, (v - sZ * t) / (1 - t)); else sZ = Math.max(sZ, (v - sA * (1 - t)) / t);
            }
            if (!sA && !sZ) break;
            yA += above ? -sA : sA;
            yZ += above ? -sZ : sZ;
          }
          // はしを結ぶ線を基準にした、左右対称のカーブ（ななめのスラーも、きれいな弓の形に）
          const c1x = xa + W / 3;
          const c2x = xa + (2 * W) / 3;
          const c1y = yA + (yZ - yA) / 3 + lift;
          const c2y = yA + (2 * (yZ - yA)) / 3 + lift;
          const th = Math.sign(lift) * Math.min(2.4, Math.abs(lift) * 0.3); // まん中の太さ（約1.8）
          slurGeo.push({ above, xa, W, yA, yZ, lift, inside });
          // 点線のスラー（sl.d）：1本の線を、点線で書く
          if (sl.d) o.push(`<path class="slur" data-pi="${st.pi}" data-s="${sl.s}" d="M${xa} ${yA} C${c1x} ${c1y - th / 2} ${c2x} ${c2y - th / 2} ${xz} ${yZ}" fill="none" stroke="#111" stroke-width="1.1" stroke-dasharray="${sl.d === 2 ? '1 3' : '5 3.5'}" stroke-linecap="${sl.d === 2 ? 'round' : 'butt'}"/>`);
          else o.push(`<path class="slur" data-pi="${st.pi}" data-s="${sl.s}" d="M${xa} ${yA} C${c1x} ${c1y} ${c2x} ${c2y} ${xz} ${yZ} C${c2x} ${c2y - th} ${c1x} ${c1y - th} ${xa} ${yA}" fill="#111" stroke="#111" stroke-width="0.5"/>`);
          if (edit) o.push(`<path class="slur slurhit" data-pi="${st.pi}" data-s="${sl.s}" d="M${xa} ${yA} C${c1x} ${c1y} ${c2x} ${c2y} ${xz} ${yZ}" fill="none" stroke="transparent" stroke-width="7" style="pointer-events:stroke"/>`); // 細いので、おしやすい幅の見えない線
        }
        // あとまわしにした記号（フェルマータ・指番号・装飾記号）：その音の上を通るスラーがあれば、その外に
        if (st._orn) {
          const slurY = (d, up) => {
            let best = null;
            for (const g of slurGeo) {
              if (g.above !== up || !g.inside.includes(d)) continue;
              const t = Math.max(0, Math.min(1, (d.x - g.xa) / g.W));
              const y = g.yA + (g.yZ - g.yA) * t + 3 * t * (1 - t) * g.lift;
              best = best == null ? y : up ? Math.min(best, y) : Math.max(best, y);
            }
            return best;
          };
          for (const f of st._orn) f(slurY);
          st._orn = null;
        }
        // 強弱記号・クレッシェンドの高さ：段でいちばん低い（高い）音に合わせず、その場所の音のすぐ外に置く。
        // つながっているもの（p ＜ f のような組）は、高さが近ければ同じ高さにそろえる。行き先は「いちばん近い所」から「今までの行」の間だけ
        const dynLoc = new Map(), hpLoc = new Map(), txtLoc = new Map();
        if (st.hasDyn && (st.dynAbove ? !st.ottUp && !st.trl && !st.diagH : !st.hasLyr && !fOff && !fbH && !(nameOf && !perc) && (!st.hasPed || pedSwap) && !st.ottDn)) {
          const up = !!st.dynAbove, INF = Infinity;
          const ds = [...new Set([...headsAt.values(), ...headsA.values(), ...headsB.values()])].filter((d) => d && !d.rest && d.x != null && d.yOf && d.lo != null);
          const tipOf = (d) => (d.tipY != null ? d.tipY : stemEnd(d));
          const nn = (v, z) => (v == null || !isFinite(v) ? z : v);
          const edge = (d) => (up
            ? Math.min(d.yOf(d.hi) - 5, d.hasStem && d.up ? tipOf(d) : INF, nn(d.outT, INF), nn(d.tupTop, INF), nn(d.ornT, INF))
            : Math.max(d.yOf(d.lo) + 5, d.hasStem && !d.up ? tipOf(d) : -INF, nn(d.outB, -INF), nn(d.tupBot, -INF), nn(d.ornB, -INF)));
          const pts = ds.map((d) => [d.x, edge(d)]);
          // x の はんい の中で、いちばん外に出ているものの高さ（音・ぼう・スタッカートなど・連符・スラー）
          const ext = (xa, xz) => {
            let e = up ? INF : -INF;
            for (const [x, y] of pts) if (x >= xa - 12 && x <= xz + 12) e = up ? Math.min(e, y) : Math.max(e, y);
            for (const g of slurGeo) {
              if (g.above !== up || g.W <= 0) continue;
              const l = Math.max(xa - 4, g.xa), r = Math.min(xz + 4, g.xa + g.W);
              if (l > r) continue;
              for (let k = 0; k <= 6; k++) { const t = (l + ((r - l) * k) / 6 - g.xa) / g.W; const y = g.yA + (g.yZ - g.yA) * t + 3 * t * (1 - t) * g.lift; e = up ? Math.min(e, y - 2) : Math.max(e, y + 2); }
            }
            return e;
          };
          const near = up ? stTop - 2 * SP + 2 : stTop + 6.5 * SP - 2; // いちばん近い所：文字の下の線が、五線の下 2.5 間ぶん／上 1.5 間ぶん（MuseScore のきまりの数字と同じ）
          const fit = (v) => (up ? Math.max(dynY, Math.min(near, v)) : Math.min(dynY, Math.max(near, v)));
          const txq = (t) => { if (t < 0 || t >= bS(bars)) return null; const bb = barOfT(t); if (bb < b0 || bb >= b1) return null; return xAt(bb, t - bS(bb)); };
          const items = [];
          const dyns = st.part.dyn || [];
          for (const dy of dyns) {
            const x0 = txq(dy.t); if (x0 == null) continue;
            let w = 0, top = 0, bot = 0;
            for (const c of dy.v) { const nm = DYN_G[c]; if (!nm) continue; w += GW(nm) * 0.92; const bb = Glyphs.g[nm] && Glyphs.g[nm].bbox; top = Math.min(top, bb ? bb[1] * SP : -12); bot = Math.max(bot, bb ? bb[3] * SP : 5); }
            const e = ext(x0 - 5, x0 - 5 + w);
            items.push({ k: dy, v: fit(!isFinite(e) ? near : up ? e - 4 - bot - 2 : e + 4 - top - 2), g: null });
          }
          const itOf = (dy) => items.find((q) => q.k === dy);
          for (const hp of st.part.hairpins || []) {
            if (hp.e <= bS(b0) || hp.s >= bS(b1)) continue;
            const xa = hp.s >= bS(b0) ? txq(hp.s) : sys.bars[0].xs[0], xz = hp.e < bS(b1) ? txq(hp.e) : xEnd - 6;
            if (xa == null || xz == null) continue;
            const e = ext(xa, xz);
            const it = { k: hp, hp: true, v: fit(!isFinite(e) ? near : up ? e - 6 : e + 16), g: null }; // 松葉と音の間は 0.7 間ぶん
            items.push(it);
            const dA = dyns.find((q) => Math.abs(q.t - hp.s) <= 6), dZ = dyns.find((q) => q.t > hp.s && Math.abs(q.t - hp.e) <= 12);
            it.link = [dA && itOf(dA), dZ && itOf(dZ)].filter(Boolean);
          }
          // フルスコア（つめて組む）：五線の下のことば（cresc. など）も、その場所の音のすぐ下に（段でいちばん低い音に合わせて、遠くへ下げない）
          if (TIGHT && !up) for (const tx2 of st.part.texts || []) {
            if (!tx2.below || !tx2.x) continue;
            const x0 = txq(tx2.t); if (x0 == null) continue;
            const e = ext(x0 - 4, x0 - 4 + textW(tx2.x) * 0.85);
            txtLoc.set(tx2, fit(!isFinite(e) ? near : e + 14));
          }
          // つながっている組をまとめる
          const root = (q) => { while (q.g) q = q.g; return q; };
          for (const it of items) for (const l of it.link || []) { if (Math.abs(it.v - l.v) > 18) continue; const a2 = root(it), b2 = root(l); if (a2 !== b2) b2.g = a2; } // 高さが大きくちがうときは、そろえない（片方が遠くへ引っぱられないように）
          for (const it of items) { const r0 = root(it); r0.gv = r0.gv == null ? it.v : up ? Math.min(r0.gv, it.v) : Math.max(r0.gv, it.v); }
          for (const it of items) (it.hp ? hpLoc : dynLoc).set(it.k, root(it).gv);
        }
        const dynYOf = (dy) => (dynLoc.has(dy) ? dynLoc.get(dy) : dynY);
        // グリッサンド：その音から、つぎの音への線
        for (const n of st.notes.concat(st.notes2, st.notes3 || [])) {
          if (!(n.art || []).includes('gliss') || n.s < bS(b0) || n.s >= bS(b1)) continue;
          const a = headsAt.get(n.s);
          if (!a) continue;
          const pool = (n.v === 2 ? st.notes2 : n.v === 3 ? st.notes3 : st.notes).filter((m) => m.s > n.s).sort((p1, p2) => p1.s - p2.s);
          const nx = pool[0];
          if (!nx) continue;
          const z = headsAt.get(nx.s);
          const ya = a.yOf(a.hi);
          const xa = a.x + 9;
          const xz = z && nx.s < bS(b1) ? z.x - 9 - (z.heads.some((h) => h.accTxt) ? 10 : 0) : xEnd - 4;
          const yz = z && nx.s < bS(b1) ? z.yOf(z.hi) : ya + (nx.p > n.p ? -10 : 10);
          o.push(`<line class="gliss" x1="${xa}" y1="${ya}" x2="${xz}" y2="${yz}" stroke="#111" stroke-width="1.3"/>`);
          if (xz - xa > 46) { const ang = (Math.atan2(yz - ya, xz - xa) * 180) / Math.PI; o.push(`<text x="${(xa + xz) / 2}" y="${(ya + yz) / 2 - 3}" font-size="9" font-style="italic" text-anchor="middle" fill="#111" transform="rotate(${ang.toFixed(1)} ${(xa + xz) / 2} ${(ya + yz) / 2})">gliss.</text>`); }
        }
        // オクターブ記号：「8va- - - -┐」（上）・「8vb- - - -┘」（下）
        if (st.ottUp || st.ottDn) {
          const ox = (t) => { if (t >= bS(bars)) return xEnd - 6; const bb = barOfT(t); return xAt(bb, t - bS(bb)); };
          for (const q of st.ott) {
            if (q.e <= bS(b0) || q.s >= bS(b1)) continue;
            const up = q.k > 0;
            if (up ? !st.ottUp : !st.ottDn) continue;
            const y = up ? stTop - st.above + (st.diagH || 0) + st.textRoom + 11 : stTop + 4 * SP + st.below - (st.hasPed ? 16 : 0) - 4;
            const xa = q.s >= bS(b0) ? ox(q.s) - 6 : sys.bars[0].xs[0] - 8;
            const lastStart = Math.max(q.s, ...st.notes.filter((n) => n.s >= q.s && n.s < q.e).map((n) => n.s));
            const xz = q.e <= bS(b1) ? ox(lastStart) + 11 : xEnd - 4; // おわりのかぎは、さいごの符頭の右に
            const lab = Math.abs(q.k) === 2 ? (up ? '15ma' : '15mb') : (up ? '8va' : '8vb');
            o.push(`<text x="${xa}" y="${y}" font-size="12" font-style="italic" font-weight="bold" fill="#111" class="ott" data-pi="${st.pi}" data-s="${q.s}">${lab}</text>`);
            const lx = xa + textW(lab) * 0.9 + 2;
            if (xz > lx + 4) {
              o.push(`<line x1="${lx}" x2="${xz}" y1="${y - 4}" y2="${y - 4}" stroke="#111" stroke-width="0.8" stroke-dasharray="3 4" stroke-linecap="butt"/>`);
              if (q.e <= bS(b1)) o.push(`<line x1="${xz}" x2="${xz}" y1="${y - 4}" y2="${up ? y + 1 : y - 9}" stroke="#111" stroke-width="0.8"/>`);
            }
          }
        }
        // その小節の音（ぼう・スラー・記号をふくむ）のすぐ上の高さ。8va の線がある小節は、段のいちばん上を使う（null）
        const nearTop = (ba, bz) => {
          if (!st.hiB || st.diagH) return null;
          if (st.ottUp && st.ott.some((q) => q.k > 0 && q.e > bS(ba) && q.s < bS(bz + 1))) return null;
          let hi = 8;
          let orn = 0;
          const tup = (b) => [st.bars, st.bars2, st.bars3].some((bs) => bs && bs[b] && bs[b].some((e) => e.trip)); // 連符の数字のぶん
          for (let b = Math.max(b0, ba); b <= Math.min(b1 - 1, bz); b++) { hi = Math.max(hi, Math.max(st.hiB[b] + (st.has2 && (st.has2[b] || (st.has3 && st.has3[b])) ? 7 : 0), st.hiBeam ? st.hiBeam[b] : 0) + (tup(b) ? 5 : 0)); orn = Math.max(orn, st.ornB ? st.ornB[b] : 0); }
          return stTop - Math.max(0, hi - 10) * (SP / 2) - (hi > 9 ? 6 : 0) - (orn ? orn * 11 + 5 : 0);
        };
        // トリルの波線：「tr～～～～」
        if (st.trl) {
          const tx = (t) => { if (t >= bS(b1) || t >= bS(bars)) return xEnd - 6; const bb = barOfT(t); if (bb < b0) return sys.bars[0].xs[0]; return xAt(bb, t - bS(bb)); }; // 段の外（切れ目）は、段のはし
          const y = stTop - st.above + (st.diagH || 0) + st.textRoom + (st.txTr || 0) + (st.ottUp ? 18 : 0) + ((st.part.trills || []).some((q) => q.a != null) ? 23 : 13);
          const yTop = y;
          for (const q of st.part.trills) {
            if (q.e <= bS(b0) || q.s >= bS(b1)) continue;
            // 段のいちばん上ではなく、その音のすぐ上に書く
            const nt = nearTop(barOfT(Math.max(q.s, bS(b0))), barOfT(Math.min(q.e, bS(b1)) - 1));
            const y = nt == null ? yTop : Math.max(yTop, nt - 17);
            const xa = q.s >= bS(b0) ? tx(q.s) - 5 : sys.bars[0].xs[0] - 8;
            const xz = q.e <= bS(b1) ? tx(q.e) - 4 : xEnd - 4;
            let lx = xa;
            if (q.s >= bS(b0)) {
              o.push(G('ornamentTrill', xa, y, `class="trl" data-pi="${st.pi}" data-s="${q.s}" fill="#111"`));
              lx = xa + GW('ornamentTrill') + 2;
              if (q.a != null) { const an = ACC_G[q.a] || 'accidentalNatural'; o.push(G(an, xa + 3, y - 20, 'fill="#111"', SP * 0.6)); }
            }
            if (xz > lx + 6) {
              let pth = `M${lx} ${y - 3}`;
              for (let xv = lx, k2 = 0; xv < xz - 3; xv += 3, k2++) pth += ` Q${xv + 1.5} ${y - 3 + (k2 % 2 ? 2.4 : -2.4)} ${xv + 3} ${y - 3}`;
              o.push(`<path d="${pth}" fill="none" stroke="#111" stroke-width="1.1"/>`);
            }
          }
        }
        // ペダル：ふむ所に「Ped.」、はなす所に「＊」
        if (st.hasPed) {
          const pedY = pedSwap ? textY + 12 : textY - 10;
          const px = (t) => { const bb = Math.max(b0, Math.min(b1 - 1, barOfT(Math.min(t, bS(bars) - 1)))); return t >= bS(bars) ? xEnd - 8 : xAt(bb, t - bS(bb)); }; // 段のおわりちょうどではなすときも、この段の中で
          for (const pd of st.part.pedals) {
            if (pd.e <= bS(b0) || pd.s >= bS(b1) || pd.e <= pd.s) continue;
            // 線で書くペダル（Ped.＿＿＿┘）：ふみかえは ∧ の形でつなぐ
            if (pd.ln) {
              const xs0 = pd.s >= bS(b0) ? px(pd.s) : sys.bars[0].xs[0] - 6;
              const xe0 = pd.e <= bS(b1) ? px(pd.e) - 3 : xEnd - 2;
              const ly = pedY + 3;
              const re = st.part.pedals.some((q) => q !== pd && q.ln && q.e === pd.s); // まえのペダルからふみかえ
              let xl = xs0;
              if (pd.s >= bS(b0) && !re) { o.push(G('keyboardPedalPed', xs0 - 6, pedY, `class="ped" data-pi="${st.pi}" data-s="${pd.s}" fill="#111"`)); xl = xs0 + 24; }
              else if (pd.s >= bS(b0)) { o.push(`<path d="M${xs0 - 4} ${ly} L${xs0} ${ly - 7} L${xs0 + 4} ${ly}" fill="none" stroke="#111" stroke-width="1"/>`); xl = xs0 + 4; }
              const nx = st.part.pedals.some((q) => q !== pd && q.ln && q.s === pd.e); // つぎのペダルへふみかえ（∧ はつぎのほうで書く）
              const xr = nx && pd.e <= bS(b1) ? xe0 - 1 : xe0;
              if (xr > xl) o.push(`<line x1="${xl}" x2="${xr}" y1="${ly}" y2="${ly}" stroke="#111" stroke-width="1"/>`);
              if (pd.e <= bS(b1) && !nx) o.push(`<line x1="${xe0}" x2="${xe0}" y1="${ly}" y2="${ly - 8}" stroke="#111" stroke-width="1"/>`);
              continue;
            }
            if (pd.s >= bS(b0)) o.push(G('keyboardPedalPed', px(pd.s) - 6, pedY, `class="ped" data-pi="${st.pi}" data-s="${pd.s}" fill="#111"`));
            if (pd.e <= bS(b1)) o.push(G('keyboardPedalUp', px(pd.e) - 10, pedY, 'fill="#111"'));
          }
        }
        // 譜表テキスト（音の上に書くことば）
        if (st.textRoom) {
          const placedT = []; // この段に書いたことば [左, 右, 下の字の高さ, 上のはし]：かさなるときは上へずらす
          // パート譜：この段の「四角・速さのことば」の行も、さける（長いことばが となりの小節の上まで のびるとき）
          if (PART && si === 0) for (const [b3, xr] of tempoRowX) { const y3 = tempoRowY.get(b3); if (y3 != null) placedT.push([xr[0], xr[1], y3 + 5, y3 - 16, 1]); }
          const partW = xEnd - sys.bars[0].xs[0];
          for (const [tk, tx2] of (st.part.texts || []).entries()) {
            if (tx2.t < bS(b0) || tx2.t >= bS(b1) || !tx2.x || tx2.below) continue;
            const lines = PART ? wrapText(tx2.x, partW / 3) : [tx2.x];
            const bb2 = barOfT(tx2.t);
            // 加線・装飾記号より上、コード名などより上。リハーサル記号にはかからない
            const tyA = stTop - 2 * SP - st.above - dynRoom(st) + 12;
            const tyB = stTop - 2.9 * SP - dynRoom(st) - st.above - (si === 0 && chords && chords[bb2] ? 15 : 0) - (si === 0 && opts.words && opts.words[bb2] ? 15 : 0) - (si === 0 && opts.marks && opts.marks[bb2] ? 15 : 0);
            // 上がつまっていて（段のいちばん上）コード名にかかるときは、コード名の下（ことばの場所）に。コード図があれば、その下
            const lim = si === 0 ? sys.y0 + (anyReh ? 24 : 0) + 12 : -1e9;
            const tyA2 = tyA + (st.diagH || 0);
            let ty = st.diagH ? Math.max(lim, tyB < lim ? tyA2 : tyB) : tyB < lim ? Math.max(lim, tyA) : Math.min(tyA, tyB);
            const tRow = tempoRowY.get(bb2);
            // その小節の音のすぐ上に書く（段のいちばん高い音に合わせない）。トリルの線がある小節は、その上
            if (tRow != null) ty = Math.min(ty, tRow - (PART ? 24 : 22)); // テンポの行と同じ小節：その上に
            else if (!(si === 0 && ((chords && chords[bb2]) || (opts.words && opts.words[bb2]) || (opts.marks && opts.marks[bb2]) || (opts.tempos && opts.tempos[bb2]) || (opts.rehearsal && opts.rehearsal[bb2])))) {
              const late = tx2.t - bS(bb2) > bL(bb2) * 0.55;
              const nt = nearTop(bb2, late ? bb2 + 1 : bb2);
              if (nt != null) {
                const trHere = st.trl && st.part.trills.some((q) => q.e > bS(bb2) && q.s < bS(bb2 + 1));
                ty = Math.max(ty, nt - 12 - dynRoom(st) - (trHere ? 24 : 0));
              }
            }
            // 同じ小節のリハーサル記号（四角）と同じ高さになるときは、四角の右へよける
            let txX = xAt(bb2, tx2.t - bS(bb2)) - 4;
            // 強弱を上に書く段（歌）：同じ所に強弱記号があれば、その右に、同じ高さでならべる（mp dolce のように）
            if (st.dynAbove) {
              const dy = (st.part.dyn || []).find((q) => Math.abs(q.t - tx2.t) < 24);
              if (dy) {
                let w = 0; for (const c of dy.v) if (DYN_G[c]) w += GW(DYN_G[c]) * 0.92;
                const nx = Math.max(txX, xAt(bb2, Math.max(0, dy.t - bS(bb2))) - 5 + w + 7), nR = nx + textW(tx2.x) * 1.05;
                // 右にならべると、クレッシェンドの線にかかるとき：ならべずに、強弱の行をさけるだけ
                const hp = (st.part.hairpins || []).some((h) => h.e > tx2.t && h.s < bS(b1) && h.s >= bS(b0) && xAt(barOfT(h.s), h.s - bS(barOfT(h.s))) < nR + 6 && h.e > dy.t);
                if (!hp) { txX = nx; ty = dynYOf(dy) + 2; } else if (Math.abs(ty - (dynYOf(dy) + 2)) < 15) ty = dynYOf(dy) - 15;
              }
            }
            if (si === 0 && anyReh && opts.rehearsal[bb2] != null && opts.rehearsal[bb2] !== '') {
              const ry = sys.y0 + (PART ? 1 : 4), rR = sys.bars[bb2 - b0].x0 + textW(String(opts.rehearsal[bb2])) * 1.15 + 16;
              if (ty - 11 < ry + 18 && ty + 3 > ry && txX < rR) txX = rR;
            }
            { const w2 = Math.max(...lines.map(textW)) * 1.02, hL = 14 * (lines.length - 1);
              for (let k = 0; k < 8; k++) { const hit = placedT.find((q) => txX < q[1] + 4 && txX + w2 > q[0] - 4 && ty - 11 - hL < q[2] + 1 && ty + 3 > q[3] - 1); if (!hit) break; ty = hit[3] - (hit[4] ? 5 : 4); }
              placedT.push([txX, txX + w2, ty + 3, ty - 11 - hL, 0]); }
            const it = /^[a-z]/.test(tx2.x) ? 'font-style="italic" ' : '';
            const body = lines.length > 1 ? lines.map((ln, k) => `<tspan x="${txX}" y="${ty - 14 * (lines.length - 1 - k)}">${esc(ln)}</tspan>`).join('') : esc(tx2.x);
            o.push(`<text x="${txX}" y="${ty}" font-size="13" ${it}fill="#111" class="stxt" data-pi="${st.pi}" data-t="${tx2.t}"${PART ? ` data-k="${tk}"` : ''}>${body}</text>`);
          }
        }
        // 強弱記号・クレッシェンド
        if (st.hasDyn) {
          const tx = (t) => { if (t < 0 || t >= bS(bars)) return null; const bb = barOfT(t); if (bb < b0 || bb >= b1) return null; return xAt(bb, t - bS(bb)); };
          for (const dy of st.part.dyn || []) {
            let xx = tx(dy.t);
            if (xx == null) continue;
            xx -= 5;
            o.push(`<g class="dynm" data-pi="${st.pi}" data-t="${dy.t}">`);
            for (let ci = 0; ci < dy.v.length; ci++) { const c = dy.v[ci]; const nm = DYN_G[c]; if (!nm) continue; o.push(G(nm, xx, dynYOf(dy) + 2)); xx += GW(nm) * (c === 'f' && dy.v[ci + 1] === 'z' ? 0.7 : 0.92); } // f のあとの z は、少しつめる（sfz・fz がはなれて見えないように）
            o.push('</g>');
          }
          // 五線の下のことば（leggiero・espr. など）：強弱記号の行に。同じ所に強弱記号があれば、その右に「mf leggiero」とならべる
          { const placedB = [];
            for (const tx2 of st.part.texts || []) {
              if (!tx2.below || !tx2.x || tx2.t < bS(b0) || tx2.t >= bS(b1)) continue;
              const bb2 = barOfT(tx2.t);
              let txX = xAt(bb2, tx2.t - bS(bb2)) - 4, ty = (txtLoc.has(tx2) ? txtLoc.get(tx2) : dynY) + 2;
              const dy = (st.part.dyn || []).find((q) => Math.abs(q.t - tx2.t) < 24 && q.t >= bS(b0) && q.t < bS(b1));
              if (dy) { let w = 0; for (const c of dy.v) if (DYN_G[c]) w += GW(DYN_G[c]) * 0.92; const bq = barOfT(dy.t); txX = Math.max(txX, xAt(bq, dy.t - bS(bq)) - 5 + w + (PART ? 11 : 7)); ty = dynYOf(dy) + 2; }
              else {
                // 近くの強弱記号と同じ高さに（なければ、強弱の行）
                const dn = (st.part.dyn || []).filter((q) => q.t >= bS(bb2) && q.t < bS(bb2 + 1)).sort((p1, p2) => Math.abs(p1.t - tx2.t) - Math.abs(p2.t - tx2.t))[0];
                if (dn) ty = dynYOf(dn) + 2;
              }
              // パート譜：左どなりの強弱記号（少し前の mf など）にふれるときは、その右へ
              if (PART) for (const q of st.part.dyn || []) {
                if (q.t < bS(b0) || q.t >= bS(b1) || q.t > tx2.t || Math.abs(dynYOf(q) + 2 - ty) > 8) continue;
                let w = 0; for (const c of q.v) if (DYN_G[c]) w += GW(DYN_G[c]) * 0.92;
                const bq = barOfT(q.t), r = xAt(bq, q.t - bS(bq)) - 5 + w + 11;
                if (r > txX) txX = r;
              }
              const w2 = textW(tx2.x) * 1.02;
              // クレッシェンドの線・前のことばにかかるときは、下へ
              for (let k = 0; k < 4; k++) {
                const hit = placedB.find((q) => txX < q[1] + 4 && txX + w2 > q[0] - 4 && Math.abs(q[2] - ty) < 14);
                const hp = !hit && (st.part.hairpins || []).find((h) => { if (h.e <= bS(b0) || h.s >= bS(b1)) return false; const ya = (hpLoc.has(h) ? hpLoc.get(h) : dynY) - 5; const xa = h.s >= bS(b0) ? xAt(barOfT(h.s), h.s - bS(barOfT(h.s))) : sys.bars[0].xs[0]; const xz = h.e < bS(b1) ? xAt(barOfT(h.e), h.e - bS(barOfT(h.e))) : xEnd; return xa < txX + w2 && xz > txX && Math.abs(ya - (ty - 4)) < 12; });
                if (!hit && !hp) break;
                ty = (hit ? hit[2] : ty) + 14;
              }
              placedB.push([txX, txX + w2, ty]);
              o.push(`<text x="${txX}" y="${ty}" font-size="13" ${/^[a-z]/.test(tx2.x) ? 'font-style="italic" ' : ''}fill="#111" class="stxt stxtb" data-pi="${st.pi}" data-t="${tx2.t}">${esc(tx2.x)}</text>`);
            }
          }
          for (const [hpi, hp] of (st.part.hairpins || []).entries()) {
            if (hp.e <= bS(b0) || hp.s >= bS(b1)) continue;
            // はじめ・おわりに強弱記号（f・p など）があれば、その文字にかからないように
            const dynW = (v) => [...v].reduce((a, c) => a + (DYN_G[c] ? GW(DYN_G[c]) * 0.92 : 0), 0);
            const dA = (st.part.dyn || []).find((q) => Math.abs(q.t - hp.s) <= 6);
            const dZ = (st.part.dyn || []).find((q) => q.t > hp.s && Math.abs(q.t - hp.e) <= 12);
            const xa = hp.s >= bS(b0) ? (dA && tx(dA.t) != null ? tx(dA.t) - 5 + dynW(dA.v) + 5 : tx(hp.s) + 6) : sys.bars[0].xs[0];
            let xz = hp.e < bS(b1) ? tx(hp.e) - 4 : xEnd - 6;
            if (dZ && tx(dZ.t) != null) xz = Math.min(xz, tx(dZ.t) - 5 - 8);
            if (xz - xa < 8) continue;
            const yy = (hpLoc.has(hp) ? hpLoc.get(hp) : dynY) - 5;
            const open = hp.type === 'cresc';
            const wa = open ? 0 : 5;
            const wz = open ? 5 : 0;
 // ことばで書く（cresc. - - - ・dim. - - -）：段のはじめからつづくときは（cresc.）
            if (hp.w) {
              const word = (open ? 'cresc.' : 'dim.');
              const lab = hp.s >= bS(b0) ? word : '(' + word + ')';
              const tw = lab.length * 6.2 + 4;
              o.push(`<text class="hpw" x="${xa}" y="${yy + 4}" font-size="13" font-style="italic" font-family="serif" fill="#111">${lab}</text>`);
              if (xz - (xa + tw) > 6) o.push(`<line x1="${xa + tw}" x2="${xz}" y1="${yy}" y2="${yy}" stroke="#111" stroke-width="1" stroke-dasharray="4 4"/>`);
              if (edit) o.push(`<rect class="hp" data-i="${hpi}" data-s="${hp.s}" data-e="${hp.e}" data-pi="${st.pi}" x="${xa - 2}" y="${yy - 8}" width="${Math.max(tw, xz - xa) + 4}" height="16" fill="transparent"/>`);
              continue;
            }
            // クレッシェンドは「＜」、デクレッシェンドは「＞」（開いているがわに2本の線）
            o.push(open ? `<path d="M${xz} ${yy - wz} L${xa} ${yy} L${xz} ${yy + wz}" fill="none" stroke="#111" stroke-width="1.1"/>` : `<path d="M${xa} ${yy - wa} L${xz} ${yy} L${xa} ${yy + wa}" fill="none" stroke="#111" stroke-width="1.1"/>`);
            if (edit) o.push(`<rect class="hp" data-i="${hpi}" data-s="${hp.s}" data-e="${hp.e}" data-pi="${st.pi}" x="${xa - 2}" y="${yy - 8}" width="${xz - xa + 4}" height="16" fill="transparent"/>`);
            if (!open) o.push(`<path d="M${xa} ${yy - wa} L${xz} ${yy}" fill="none" stroke="none"/>`);
          }
        }
        // 編集カーソル
        // 大譜表は、いま入れている段（上・下）だけに出す
        if (edit && edit.part === st.pi && st.sub === (st.grand ? edit.sub || 0 : 0) && edit.cursor != null) {
          const cb = edit.cursor >= bS(bars) ? bars : barOfT(edit.cursor);
          if (cb >= b0 && cb < b1) {
            const cxx = xAt(cb, edit.cursor - bS(cb));
            const grandH = 0;
            o.push(`<rect class="cursor" pointer-events="none" x="${cxx - 7}" y="${stTop - 12}" width="${Math.max(14, (edit.curLen || 0) ? 14 : 14)}" height="${4 * SP + 24 + grandH}" rx="4" fill="${SELC}" fill-opacity=".14" stroke="${SELC}" stroke-width="1.2"/>`);
            // いま入れる長さを、カーソルの上に小さく
            if (edit.curLabel) { // 今の長さの音符（絵で描く）＋付点・3連のしるし
              const [cv, cs] = String(edit.curLabel).split(':');
              o.push(`<g pointer-events="none">${Glyphs.note(+cv || 48, cxx - 2.5, stTop - 18, 3.4, `fill="${SELC}"`)}${cs ? `<text x="${cxx + 4}" y="${stTop - 17}" font-size="11" fill="${SELC}">${esc(cs)}</text>` : ''}</g>`);
            }
          }
        }
      });
      // 段をつなぐ線・大譜表のかっこ
      const tops = sys.staves.map((s) => s.top);
 if (staves.length > 1) o.push(`<line x1="${L}" x2="${L}" y1="${tops[0]}" y2="${tops[tops.length - 1] + (sys.staves[sys.staves.length - 1].tabH || 4 * SP)}" stroke="#222" stroke-width="2"/>`);
      // パートの仲間ごとの角かっこと、その中をつなぐ小節線
      // 段と段のあいだをつなぐ小節線（おわりの線・くり返しの線は太い線も）
      const conn = (B, y1, y2) => {
        const ex = B.x1;
        if (y2 <= y1) return '';
        if ((rep.end || []).includes(B.b)) return `<line x1="${ex - 7}" x2="${ex - 7}" y1="${y1}" y2="${y2}" stroke="#222"/><rect x="${ex - 4}" y="${y1}" width="3" height="${y2 - y1}" fill="#222"/>`;
        if (BL[B.b] === 'final' || (!BL[B.b] && (B.b === bars - 1 || (hasJ('fine') && J.fine === B.b)))) return `<line x1="${ex - 5}" x2="${ex - 5}" y1="${y1}" y2="${y2}" stroke="#222"/><rect x="${ex - 3}" y="${y1}" width="3" height="${y2 - y1}" fill="#222"/>`;
        if (BL[B.b] === 'double') return `<line x1="${ex - 3.5}" x2="${ex - 3.5}" y1="${y1}" y2="${y2}" stroke="#222"/><line x1="${ex}" x2="${ex}" y1="${y1}" y2="${y2}" stroke="#222"/>`;
        if (cutAfter(B.b)) return '';
        return `<line x1="${ex}" x2="${ex}" y1="${y1}" y2="${y2}" stroke="#222"/>`;
      };
      // 五線とその TAB譜は、小節線をつなぐ
      VS.forEach((st, si) => { if (st.tabOf && si > 0 && VS[si - 1].pi === st.pi) for (const B of sys.bars) o.push(conn(B, tops[si - 1] + 4 * SP, tops[si])); });
      for (const g of groupsOf(VS)) {
        if (g.z === g.a) continue;
        const yA = tops[g.a] - 4;
        const yZ = tops[g.z] + 4 * SP + 4;
        const bx = L - 6;
        o.push(`<path class="bracket" d="M${bx + 1.6} ${yA} V${yZ}" stroke="#111" stroke-width="3.2"/><path d="M${bx} ${yA + 0.6} q5 0 8 -4.5 M${bx} ${yZ - 0.6} q5 0 8 4.5" fill="none" stroke="#111" stroke-width="1.4"/>`);
        for (let si = g.a; si < g.z; si++) for (const B of sys.bars) o.push(conn(B, tops[si] + 4 * SP, tops[si + 1]));
      }
      VS.forEach((st, si) => {
        if (st.grand && st.sub === 0 && VS[si + 1]) {
          const yA = tops[si];
          const yZ = tops[si + 1] + 4 * SP;
          // 波かっこは、左のたて線のすぐ外がわ（左）に。高さは2つの五線ぴったり
          const bsc = (yZ - yA) / 4;
          o.push(G('brace', L - 2.5 - 0.277 * bsc, yZ, 'fill="#111"', bsc));
          // パート名：波かっこ（高さに合わせて太る）の左に、2つの五線のまん中の高さで書きなおす
          if (st._pn != null && staves.length > 1 && (line === 0 || !opts.noShortNames)) { o[st._pn] = pnameSvg(st, Math.min(L - 6 - brk - grd, L - 2.5 - 0.277 * bsc - 4 - brk), (yA + yZ) / 2 + 3.5, line === 0); st._pn = null; }
          o.push(`<line x1="${L}" x2="${L}" y1="${yA}" y2="${yZ}" stroke="#222"/>`);
          for (const B of sys.bars) o.push(conn(B, yA + 4 * SP, tops[si + 1]));
        }
      });
      // 段ごとに <g> でくるむ（画面では、変わった段だけを入れかえられるように）
      // 大きさを変えた段：段の上のはしを中心に、大きさをかける。どの段か（data-line）は、楽譜をつくる画面でおしたときに使う
      if (opts.lookEdit || sL !== 1) { o.splice(oStart, 0, `<g class="syss" data-line="${line}" data-b0="${b0}" data-s="${sL}"${sL !== 1 ? ` transform="translate(0 ${sys.y0}) scale(${sL}) translate(0 ${-sys.y0})"` : ''}>`); o.push('</g>'); }
      width = width0;
      if (SYSG) { let part = o.splice(oStart); if (COMPACT) part = compact(part); o.push('<g class="sys">'); for (const q of part) o.push(q); o.push('</g>'); }
      sys.svg = o.slice(oStart).join('');
      if (SYSKEY) sysCache.m.set(line, { sig: sysSig, strs: [sys.svg], sys });
      layout.systems.push(sys);
    });
    o.push('</svg>');
    if (JAZZ) layout.jazz = true;
    Notation.lastLayout = layout;
    return o.join('');
  }

  function drawTie(o, a, b, yOf) {
    for (let i = 0; i < Math.min(a.heads.length, b.heads.length); i++) {
      // 2声部のときは、上の声部のタイは上、下の声部のタイは下
      const up = a.forced != null ? a.forced : a.heads.length > 1 ? i >= a.heads.length / 2 : !a.up;
      const y0 = yOf(a.heads[i].pos) + (up ? -6 : 6);
      const y1 = yOf(b.heads[i].pos) + (up ? -6 : 6);
      // ぼうの側にかけるタイは、ぼう・旗をよけて少し右から
      // 付点のある音からのタイは、付点の右から
      const x0 = a.x + (up === a.up && a.hasStem ? 9 : 6) + (a.ev && a.ev.dot && !up === !(a.heads[i].pos % 2 === 0) ? 0 : 0) + (a.ev && a.ev.dot ? 6 : 0);
      const x1 = b.x - 6;
      // ふくらみは長さに合わせる（長いタイが、まっすぐな線に見えないように）。太さはまん中で約1.6
      const hgt = Math.max(3.5, Math.min(9, 2.5 + (x1 - x0) * 0.045));
      const c = (up ? -1 : 1) * hgt * 2;
      const c2 = c - Math.sign(c) * 3.2;
      o.push(`<path class="tie" d="M${x0} ${y0} Q${(x0 + x1) / 2} ${(y0 + y1) / 2 + c} ${x1} ${y1} Q${(x0 + x1) / 2} ${(y0 + y1) / 2 + c2} ${x0} ${y0}" fill="#111" stroke="#111" stroke-width="0.6"/>`);
    }
  }
  const restName = (base) => (base >= 192 ? 'restWhole' : base >= 96 ? 'restHalf' : base >= 48 ? 'restQuarter' : base >= 24 ? 'rest8th' : base >= 12 ? 'rest16th' : 'rest32nd');
  function drawRest(o, ev, x, yOf, dpos = 0, pi = null, stream = 'A') {
    const base = ev.whole ? 192 : ev.base;
    const data = `class="rest" data-s="${ev.abs}"${pi != null ? ` data-pi="${pi}" data-v="${stream === 'B' ? 2 : 1}"` : ''} fill="#111"`;
    const nm = restName(base);
    // 全休符は第4線（上から2本目）からぶら下がる。ほかは中央の線（連桁とぶつかるときは dpos だけずらす）
    const y = nm === 'restWhole' ? yOf(6) : yOf(4 + dpos);
    o.push(G(nm, x - GW(nm) / 2, y, data));
    if (ev.dot) o.push(G('augmentationDot', x + GW(nm) / 2 + 3, yOf(5 + dpos)));
  }
  // 連桁の中の休符：連桁にぶつからないよう、線の位置（1間ずつ）で上か下へずらす
  function restShift(R, drawn) {
    const pos = R.ev.pos;
    let prev = null;
    let next = null;
    for (const d of drawn) { if (d.ev.pos < pos) prev = d; else if (d.ev.pos > pos && !next) next = d; }
    if (!prev || !next || !prev.bg || prev.bg !== next.bg || !prev.bg.yAt) return 0;
    const g = prev.bg;
    let lv = 1;
    while (lv < 3 && prev.flags > lv && next.flags > lv) lv++;
    const bb = (Glyphs.g[restName(R.ev.base)] || {}).bbox || [0, -1, 1, 1];
    const by = g.yAt(R.x);
    const y0 = R.yOf(4);
    let dpos = 0;
    for (let k = 0; k < 12; k++) {
      const y = y0 + (dpos * -SP) / 2;
      if (g.up ? y + bb[1] * SP >= by + (lv - 1) * 6 + 4 + 3 : y + bb[3] * SP <= by - (lv - 1) * 6 - 4 - 3) break;
      dpos += g.up ? -2 : 2;
    }
    return dpos;
  }
  // 符尾は符頭のはし（Bravura の stemUpSE / stemDownNW）
  const stemX = (d) => (d.up ? d.x + 4.25 : d.x - 4.25);
  function stemEnd(d) {
    const len = 3.5 * SP;
    let y = d.up ? d.yOf(d.hi) - len : d.yOf(d.lo) + len;
    // 加線の多い音はぼうを中央線までのばす
    if (d.up && y > d.yOf(4)) y = d.yOf(4);
    if (!d.up && y < d.yOf(4)) y = d.yOf(4);
    return y;
  }
  function drawStemsAndBeams(o, drawn, meter) {
    let groups = [];
    let curG = null;
    // 6連符は、拍をこえても1本の連桁でつなぐ
    if (drawn.some((d) => d.ev.t6 || d.ev.tupG)) tripGroups(drawn.map((d) => d.ev));
    const sameSix = (a, d) => !!((d.ev.t6 && a.ev._tg && a.ev._tg === d.ev._tg && a.ev._tg.six) || (d.ev.tupG && a.ev.tupG === d.ev.tupG));
    for (const d of drawn) {
      if (d.flags > 0 && curG && (curG[curG.length - 1].beatIdx === d.beatIdx || sameSix(curG[curG.length - 1], d)) && !!curG[0].ev.trip === !!d.ev.trip && curG[0].ev.tupG === d.ev.tupG) curG.push(d);
      else if (d.flags > 0) { curG = [d]; groups.push(curG); } else curG = null;
    }
    if (meter && meter[0] === 4 && meter[1] === 4) {
      const pure8 = (g) => g.length === 2 && g.every((d) => d.flags === 1 && !d.ev.trip && !d.ev.dot) && g[0].ev.pos % 48 === 0;
      const merged = [];
      for (let i = 0; i < groups.length; i++) {
        const a = groups[i];
        const z = groups[i + 1];
        if (z && pure8(a) && pure8(z) && a[0].beatIdx % 2 === 0 && z[0].beatIdx === a[0].beatIdx + 1) { merged.push([...a, ...z]); i++; } else merged.push(a);
      }
      groups = merged;
    }
    if (meter && meter[1] === 4 && (meter[0] === 2 || meter[0] === 3)) {
      const pure8 = (g) => g.length === 2 && g.every((d) => d.flags === 1 && !d.ev.trip && !d.ev.dot) && g[0].ev.pos % 48 === 0;
      const n = meter[0];
      const idx = groups.findIndex((g) => pure8(g) && g[0].beatIdx === 0);
      if (idx >= 0 && groups.length >= idx + n && groups.slice(idx, idx + n).every((g, i) => pure8(g) && g[0].beatIdx === i)) {
        groups.splice(idx, n, groups.slice(idx, idx + n).flat());
      }
    }
    const beamed = new Set();
    for (const g of groups) {
      if (g.length < 2) continue;
      // 連桁の向き：いちばん中央線から遠い音で決める
      const far = g.reduce((a, d) => Math.max(a, Math.abs(d.hi - 4), Math.abs(d.lo - 4)), 0);
      const farHi = g.some((d) => d.hi - 4 === far);
      const up = g[0].forced != null ? g[0].forced : !(farHi && g.every((d) => !(4 - d.lo > far)));
      g.forEach((d) => { d.up = up; d.bg = g; beamed.add(d); });
      // かたむき：最初と最後の音の高さの差（最大で1間）
      const f = g[0];
      const l = g[g.length - 1];
      const yF = up ? f.yOf(f.hi) : f.yOf(f.lo);
      const yL = up ? l.yOf(l.hi) : l.yOf(l.lo);
      const dx = stemX(l) - stemX(f) || 1;
      const rise = Math.max(-SP, Math.min(SP, (yL - yF) * 0.5));
      let slope = rise / dx;
      // 内がわの音が、両はしの音より連桁がわに出ている（へこんだ形）なら水平に
      const tip = (d) => (up ? d.yOf(d.hi) : d.yOf(d.lo));
      const inner = g.slice(1, -1);
      if (inner.length && inner.some((d) => (up ? tip(d) < Math.min(yF, yL) : tip(d) > Math.max(yF, yL)))) slope = 0;
      // せまい2音でかたむきすぎないように（はば の1/4まで）
      if (Math.abs(slope) > 0.25) slope = Math.sign(slope) * 0.25;
      // すべてのぼうが短くなりすぎないように平行移動
      // 連桁が3本（32分）のときは、ぼうを長くして、いちばん内がわの連桁と符頭のあいだをあける
      const maxFl = Math.max(...g.map((d) => d.flags));
      const minLen = Math.max(3.25 * SP, (maxFl - 1) * 6 + 4 + 2 * SP);
      let off = up ? Infinity : -Infinity;
      for (const d of g) {
        // 加線の多い音：ぼうを五線の中央の線までのばす（連桁が加線のあいだに浮かないように）
        const need = up ? Math.min(d.yOf(d.hi) - minLen, d.yOf(4)) : Math.max(d.yOf(d.lo) + minLen, d.yOf(4));
        const lineY = slope * (stemX(d) - stemX(f));
        off = up ? Math.min(off, need - lineY) : Math.max(off, need - lineY);
      }
      // 五線の中の連桁は、線に「のる・ぶらさがる・またがる」位置にそろえる（線と連桁のあいだに細いすきま＝くさびを作らない）
      {
        const Lref = f.yOf(0);
        const topL = f.yOf(8);
        const X1 = stemX(l) - stemX(f) || 1;
        const depth = (maxFl - 1) * 6 + 4;
        const inStaff = (e) => { const a = up ? e : e - depth; const z = up ? e + depth : e; return z > topL - 1.5 && a < Lref + 1.5; };
        // 外がわのふち e の、線からの位置（8で1間）：上向き＝ぶらさがる0・またがる6・のる4、下向きはその反対
        const okSet = up ? (maxFl > 1 ? [0, 6] : [0, 4, 6]) : (maxFl > 1 ? [0, 2] : [0, 2, 4]);
        const rel = (e) => ((Math.round((e - Lref) * 2) / 2) % 8 + 8) % 8;
        const okPos = (e) => !inStaff(e) || okSet.some((a) => Math.abs(rel(e) - a) < 0.26 || Math.abs(rel(e) - a) > 7.74);
        const lattice = (center, span) => { const out = []; const k0 = Math.floor((center - span - Lref) / 8) - 1; const k1 = Math.ceil((center + span - Lref) / 8) + 1; for (let k = k0; k <= k1; k++) for (const a of okSet) out.push(Lref + 8 * k + a); return out; };
        const r0 = slope * X1;
        const minNeed = (d) => (up ? Math.min(d.yOf(d.hi) - minLen, d.yOf(4)) : Math.max(d.yOf(d.lo) + minLen, d.yOf(4)));
        const fits = (e1, r) => g.every((d) => { const y = e1 + (r * (stemX(d) - stemX(f))) / X1; return up ? y <= minNeed(d) + 0.5 : y >= minNeed(d) - 0.5; });
        if (inStaff(off) || inStaff(off + r0)) {
          let best = null;
          let bc = Infinity;
          const e1s = [off, ...lattice(off, 12)].filter((e) => (up ? e <= off + 0.01 : e >= off - 0.01) && Math.abs(e - off) <= 12);
          for (const e1 of e1s) {
            if (!okPos(e1)) continue;
            const e2s = [e1 + r0, ...lattice(e1 + r0, 10)];
            for (const e2 of e2s) {
              const r = e2 - e1;
              if (Math.abs(r) > SP + 0.01 || Math.abs(r) > Math.abs(r0) + 2.01) continue;
              if (r0 !== 0 && r !== 0 && Math.sign(r) !== Math.sign(r0)) continue;
              if (r0 === 0 && Math.abs(r) > 0.01) continue;
              if (!okPos(e2) || !fits(e1, r)) continue;
              const c = Math.abs(e1 - off) + Math.abs(r - r0) * 1.3;
              if (c < bc) { bc = c; best = [e1, r]; }
            }
          }
          if (best) { off = best[0]; slope = best[1] / X1; }
        }
      }
      const by = (d) => off + slope * (stemX(d) - stemX(f));
      g.up = up;
      g.yAt = (X) => off + slope * (X - stemX(f));
      for (const d of g) d.tipY = by(d);
      for (const d of g) o.push(`<line x1="${stemX(d)}" x2="${stemX(d)}" y1="${up ? d.yOf(d.lo) - 1.3 : d.yOf(d.hi) + 1.3}" y2="${by(d)}" stroke="#111" stroke-width="1"/>`);
      const beam = (xa, xz, lvl) => {
        const dy = (up ? 1 : -1) * (lvl - 1) * 6;
        o.push(`<path class="beam" d="M${xa} ${by({ x: xa - (up ? 5 : -5), up }) + dy} L${xz} ${by({ x: xz - (up ? 5 : -5), up }) + dy} L${xz} ${by({ x: xz - (up ? 5 : -5), up }) + dy + (up ? 4 : -4)} L${xa} ${by({ x: xa - (up ? 5 : -5), up }) + dy + (up ? 4 : -4)} Z" fill="#111"/>`);
      };
      beam(stemX(f) - 0.6, stemX(l) + 0.6, 1);
      for (let level = 2; level <= 3; level++) {
        for (let i = 0; i < g.length; i++) {
          if (g[i].flags < level) continue;
          if (i + 1 < g.length && g[i + 1].flags >= level) beam(stemX(g[i]), stemX(g[i + 1]), level);
          else if (!(i > 0 && g[i - 1].flags >= level)) { const dir = i === g.length - 1 ? -1 : 1; beam(Math.min(stemX(g[i]), stemX(g[i]) + dir * 7), Math.max(stemX(g[i]), stemX(g[i]) + dir * 7), level); }
        }
      }
    }
    for (const d of drawn) {
      if (beamed.has(d) || !d.hasStem) continue;
      const x = stemX(d);
      const ye = stemEnd(d) + (d.up ? -1 : 1) * Math.max(0, d.flags - 1) * 4;
      d.tipY = ye;
      o.push(`<line x1="${x}" x2="${x}" y1="${d.up ? d.yOf(d.lo) - 1.3 : d.yOf(d.hi) + 1.3}" y2="${ye}" stroke="#111" stroke-width="1"/>`);
      const fl = `flag${d.flags === 1 ? '8th' : d.flags === 2 ? '16th' : '32nd'}${d.up ? 'Up' : 'Down'}`;
      if (d.flags) o.push(G(fl, x - 0.5, ye));
      // 上向きの旗がある付点音符：付点は旗の右に（旗にかさならないように）
      if (d.flags && d.up && d.dotIdx && d.dotIdx.length) for (const k of d.dotIdx) o[k] = o[k].replace(/translate\(([-\d.]+) /, (m, v) => `translate(${Math.max(+v, x + GW(fl) + 1.5).toFixed(2)} `);
    }
  }
  // 3連符：1つの「3」の組（2拍ぶんなど）ごとに数字を1つ。連桁でまとまっていなければ、かぎ（ブラケット）をつける（浄書のきまり）
  // 3連符のまとまり：となりあう3連符を、ふつうの拍の位置（6でわりきれる）にもどるまで1組にする
  //   ♪♪♪（16×3）も、♩♪（32＋16）も、1つの「3」になる
  function tripGroups(evs) {
    const groups = [];
    let g = null;
    for (const ev of evs) {
      if (!ev || !ev.trip) { g = null; continue; }
      if (ev.tupG) { // 5連符・7連符など：同じまとまりを1組に
        if (!g || g.tg !== ev.tupG) { g = { start: ev.pos, evs: [], six: false, unit: ev.len, tg: ev.tupG, num: ev.tupG.n, total: ev.tupG.span }; groups.push(g); }
        g.evs.push(ev); ev._tg = g; continue;
      }
      if (g && g.tg) g = null;
      // 6連符：2つ分の3連符（いちばん短い音の6つ分）までを1組にする
      if (!g) { g = { start: ev.pos, evs: [], six: !!ev.t6, unit: ev.len }; groups.push(g); }
      g.evs.push(ev);
      ev._tg = g;
      g.unit = Math.min(g.unit, ev.len);
      const end = ev.pos + ev.len;
      if ((end % 6 === 0 && (!g.six || end - g.start >= g.unit * 6)) || end - g.start >= 192) { g.total = end - g.start; g = null; }
    }
    for (const q of groups) if (q.total == null) q.total = q.evs[q.evs.length - 1].pos + q.evs[q.evs.length - 1].len - q.start;
    return groups;
  }
  function drawTriplets(o, drawn, yOf, rests = [], above = false) {
    const all = [...drawn, ...rests].sort((a, c) => a.ev.pos - c.ev.pos);
    const byEv = new Map(all.map((d) => [d.ev, d]));
    const groups = tripGroups(all.map((d) => d.ev)).map((g) => ({ list: g.evs.map((ev) => byEv.get(ev)), six: g.six, num: g.num }));
    for (const { list: L0, six, num } of groups) {
      const numG = num === 5 ? 'tuplet5' : num === 6 || (!num && six) ? 'tuplet6' : num && num !== 3 ? null : 'tuplet3';
      const list = L0.map((d) => (d.rest ? { x: d.x + 5, rest: true, ev: d.ev, hi: 8, lo: 0, yOf: d.yOf } : d));
      const notes = list.filter((d) => !d.rest);
      const up = above || (notes.length ? notes.filter((d) => d.up).length * 2 >= notes.length : true);
      const x0 = list[0].x;
      const x1 = list[list.length - 1].x;
      // スタッカートなど（あとで書く）が数字のがわに来るなら、そのぶん外へ
      const artOut = (d) => {
        const n = d.ev.first ? (d.ev.art || []).filter((a) => ['stac', 'ten', 'acc', 'marc', 'stacc2'].includes(a)).length : 0;
        if (!n) return null;
        const stemSide = d.tw && d.hasStem;
        const aboveA = stemSide ? d.up : !d.up;
        if (aboveA !== up) return null;
        const base = stemSide ? (d.tipY != null ? d.tipY : stemEnd(d)) : up ? d.yOf(d.hi) : d.yOf(d.lo);
        const r = 3 + n * 9 + 4; // 間のまん中にずらすぶんも見こむ
        return up ? base - r : base + r;
      };
      const edge = list.map((d) => { const e0 = d.rest ? (up ? yOf(8) : yOf(0)) : d.hasStem && d.up === up ? (d.tipY != null ? d.tipY + (up ? -2 : 2) : stemEnd(d)) : up ? d.yOf(d.hi) - 6 : d.yOf(d.lo) + 6; const ao = d.rest ? null : artOut(d); return ao == null ? e0 : up ? Math.min(e0, ao) : Math.max(e0, ao); });
      const beamedAll = !list[0].rest && list[0].bg && list.every((d) => d.bg === list[0].bg) && list[0].bg.length === list.length;
      // 数字・かぎは、五線の外（線にかからない所）へ。連桁のときは連桁のすぐ外
      let y = up ? Math.min(yOf(10) - 2, ...edge.map((e) => e - 7)) : Math.max(yOf(-2) + 2, ...edge.map((e) => e + 14));
      const cx = beamedAll ? (stemX(list[0]) + stemX(list[list.length - 1])) / 2 : (x0 + x1) / 2;
      const nw = numG ? GW(numG, 7) : String(num).length * 6;
      if (!beamedAll) {
        // かぎ：はしは符頭のはばまで。まん中は数字のぶんあける
        const ya = up ? y - 5 : y - 4;
        const xa = x0 - 6;
        const xz = x1 + 6;
        const hook = up ? 4 : -4;
        o.push(`<path d="M${xa} ${ya + hook} L${xa} ${ya} L${cx - nw / 2 - 2} ${ya} M${cx + nw / 2 + 2} ${ya} L${xz} ${ya} L${xz} ${ya + hook}" stroke="#111" stroke-width="0.9" fill="none"/>`);
        y = ya + 3.5;
      }
      o.push(numG ? G(numG, cx - nw / 2, y, 'fill="#111"', 7) : `<text x="${cx}" y="${y}" text-anchor="middle" font-size="15" font-style="italic" font-weight="bold" font-family="Georgia, 'Times New Roman', serif" fill="#111">${num}</text>`);
      // 数字（かぎ）の外がわのはし：スラー・装飾記号は、その外へ
      for (const d of notes) { if (up) d.tupTop = Math.min(d.tupTop == null ? Infinity : d.tupTop, y - 11); else d.tupBot = Math.max(d.tupBot == null ? -Infinity : d.tupBot, y + 2); }
    }
  }

  // 楽譜の上のクリック位置 → { part, tick, pitch }（編集用）
  function hit(layout, x, y) {
    if (!layout) return null;
    for (const sys of layout.systems) {
      if (y < sys.y0 - 10 || y > sys.y1 + 10) continue;
      let best = null;
      for (const st of sys.staves) {
        const mid = st.clef === 'tab' ? st.top + st.tabH / 2 : st.top + 2 * SP;
        const dist = st.clef === 'tab' ? Math.max(0, Math.abs(y - mid) - st.tabH / 2) : Math.abs(y - mid);
        if (!best || dist < best.dist) best = { st, dist };
      }
      if (!best) return null;
      const st = best.st;
      const B = sys.bars.find((bb) => x >= bb.x0 && x < bb.x1) || (x < sys.bars[0].x0 ? sys.bars[0] : sys.bars[sys.bars.length - 1]);
      let pos = B.ticks[0];
      if (x >= B.xs[B.xs.length - 1]) pos = B.ticks[B.ticks.length - 1] - 1;
      else for (let i = 0; i < B.xs.length - 1; i++) if (x < B.xs[i + 1]) { pos = B.ticks[i] + ((x - B.xs[i]) / (B.xs[i + 1] - B.xs[i])) * (B.ticks[i + 1] - B.ticks[i]); break; }
      const PB = B.pb != null ? B.pb : B.b; // 2段に分けた小節は、分けたあとの番号で位置を計算
      const bLen = layout.starts ? layout.starts[PB + 1] - layout.starts[PB] : layout.barTicks;
      pos = Math.max(B.ticks[0], Math.min(bLen - 1, pos));
      const posLine = Math.round((st.top + 4 * SP - y) / (SP / 2));
      let pitch = null;
      if (!st.perc) {
        const dn = posLine + (st.baseAt ? st.baseAt(PB) : st.baseDn);
        const letter = ((dn % 7) + 7) % 7;
        const oct = Math.floor(dn / 7);
        pitch = 12 * (oct + 1) + LETTER_PC[letter] + keyAccOf(st.kcs ? st.kcs[PB] : st.kc)[letter] - (st.trAt ? st.trAt((layout.starts ? layout.starts[PB] : PB * layout.barTicks) + pos) : st.tr);
      }
      // TAB譜：どの弦の上か（0＝いちばん低い弦。線は12ずつ、低い弦が下）
      const tabStr = st.clef === 'tab' ? Math.max(0, Math.min(st.nStr - 1, Math.round((st.top + st.tabH - y) / 12))) : null;
      return { pi: st.pi, sub: st.sub, bar: B.b, tick: (layout.starts ? layout.starts[PB] : B.b * layout.barTicks) + pos, pitch, staffPos: posLine, perc: st.perc, tab: st.clef === 'tab' ? st.tabTun : null, tabStr };
    }
    return null;
  }

  function single(midi, key, minor) {
    const kc = keyCount(key, minor);
    const sp = spell(midi, kc);
    const clef = midi < 57 ? 'bass' : 'treble';
    const pos = sp.dn - (clef === 'treble' ? 30 : 18);
    const W = 92;
    const H = 64;
    const st = 18;
    const s = 0.85;
    const yOf = (p) => st + (8 - p) * (SP / 2) * s;
    const o = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`];
    for (let i = 0; i < 5; i++) o.push(`<line x1="2" x2="${W - 2}" y1="${st + i * SP * s}" y2="${st + i * SP * s}" stroke="currentColor" stroke-width="0.8"/>`);
    if (clef === 'treble') o.push(Glyphs.svg('gClef', 4, yOf(2), SP * s));
    else o.push(Glyphs.svg('fClef', 4, yOf(6), SP * s));
    const x = 60;
    const y = yOf(pos);
    if (pos < -1) for (let lp = -2; lp >= pos; lp -= 2) o.push(`<line x1="${x - 8}" x2="${x + 8}" y1="${yOf(lp)}" y2="${yOf(lp)}" stroke="currentColor"/>`);
    if (pos > 9) for (let lp = 10; lp <= pos; lp += 2) o.push(`<line x1="${x - 8}" x2="${x + 8}" y1="${yOf(lp)}" y2="${yOf(lp)}" stroke="currentColor"/>`);
    o.push(Glyphs.svg('noteheadBlack', x - GW('noteheadBlack', SP * s) / 2, y, SP * s));
    const keyAcc = keyAccOf(kc);
    if (sp.acc !== keyAcc[sp.letter]) { const an = ACC_G[sp.acc]; o.push(Glyphs.svg(an, x - GW('noteheadBlack', SP * s) / 2 - GW(an, SP * s) - 2, y, SP * s)); }
    o.push('</svg>');
    return o.join('');
  }

  // 歌詞1つ → [文字, single/begin/middle/end]（「Hap-」はつぎへハイフンでつづく）
  function sylOf(ly, prevHy) {
    const hy = /.-$/.test(ly);
    return [hy ? ly.slice(0, -1) : ly, hy ? (prevHy ? 'middle' : 'begin') : prevHy ? 'end' : 'single'];
  }
  function splitLyrics(text) {
    if (!text) return [];
    const out = [];
    const re = /\(([^)]*)\)|[A-Za-z0-9'’,.!?-]+|\S/g;
    let m;
    while ((m = re.exec(text))) {
      const tok = m[1] != null ? m[1] : m[0];
      if (m[1] == null && /^[ゃゅょぁぃぅぇぉっャュョァィゥェォッ゛゜]$/.test(tok) && out.length) out[out.length - 1] += tok;
      else if (m[1] == null && /[A-Za-z]-+[A-Za-z]/.test(tok)) { const ps = tok.split(/-+/).filter(Boolean); ps.forEach((q, i) => out.push(q + (i < ps.length - 1 ? '-' : ''))); } // Hap-py → Hap- / py
      else out.push(tok);
    }
    return out;
  }

  // MusicXML（楽譜ソフト用のファイル）を作る
  function musicXML(opts) {
    // 速さの記号：tempoMark（何の音符で書くか・ca.・かっこ）があれば、そのとおりに書き出す
    const metX = (b, q) => {
      const k = (opts.tempoMark && opts.tempoMark[b]) || {};
      const U = { h: ['half', 2], q: ['quarter', 1], e: ['eighth', 0.5] }[(k.u || 'q')[0]] || ['quarter', 1];
      const dot = !!k.u && k.u[1] === '.';
      return `<metronome${k.par ? ' parentheses="yes"' : ''}><beat-unit>${U[0]}</beat-unit>${dot ? '<beat-unit-dot/>' : ''}<per-minute>${k.ca ? 'ca.' : ''}${Math.round(q / (U[1] * (dot ? 1.5 : 1)))}</per-minute></metronome>`;
    };
    MINOR = !!opts.minor;
    const { parts, bars, barTicks, meter, key, minor, title, bpm, chords, meta = {} } = opts;
    const rep = opts.repeats || { start: [], end: [], volta: {} };
    const BL = opts.barlines || {}; // 小節のおわりの線（double＝複縦線・final＝終止線）
    const GEO = opts.geo || { starts: Array.from({ length: bars + 1 }, (_, i) => i * barTicks), meters: Array(bars).fill(meter), keys: Array(bars).fill({ key, minor }) };
    const bL = (b) => GEO.starts[b + 1] - GEO.starts[b];
    const pickup = opts.pickup > 0 && opts.pickup < bL(0) ? opts.pickup : 0;
    const J = opts.jumps || {};
    const hasJ = (k) => J[k] != null && J[k] >= 0 && J[k] < bars;
    const x = [];
    x.push('<?xml version="1.0" encoding="UTF-8" standalone="no"?>');
    x.push('<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">');
    x.push('<score-partwise version="3.1">');
    x.push(`<work><work-title>${esc(title)}</work-title></work>`);
    if (meta.subtitle) x.push(`<movement-title>${esc(meta.subtitle)}</movement-title>`);
    x.push('<identification>');
    if (meta.composer) x.push(`<creator type="composer">${esc(meta.composer)}</creator>`);
    if (meta.lyricist) x.push(`<creator type="lyricist">${esc(meta.lyricist)}</creator>`);
    x.push('<encoding><software>ドレミノート</software></encoding></identification>');
    x.push('<part-list>');
    const drumIds = parts.map((p) => (p.perc ? [...new Set(p.notes.map((n) => n.id))] : null));
    parts.forEach((p, i) => x.push(p.perc && drumIds[i].length ? `<score-part id="P${i + 1}"><part-name>${esc(p.name)}</part-name>${drumIds[i].map((id, k) => `<score-instrument id="P${i + 1}-I${k + 1}"><instrument-name>${esc(id)}</instrument-name></score-instrument>`).join('')}${drumIds[i].map((id, k) => `<midi-instrument id="P${i + 1}-I${k + 1}"><midi-channel>10</midi-channel><midi-unpitched>${((opts.drumGm || {})[id] || 38) + 1}</midi-unpitched></midi-instrument>`).join('')}</score-part>` : `<score-part id="P${i + 1}"><part-name>${esc(p.name)}</part-name>${p.gm != null ? `<score-instrument id="P${i + 1}-I1"><instrument-name>${esc(p.name)}</instrument-name></score-instrument><midi-instrument id="P${i + 1}-I1">${p.perc ? '<midi-channel>10</midi-channel>' : ''}<midi-program>${(p.gm || 0) + 1}</midi-program></midi-instrument>` : ''}</score-part>`));
    x.push('</part-list>');
    const HK = { M: 'major', m: 'minor', 7: 'dominant', M7: 'major-seventh', m7: 'minor-seventh', sus4: 'suspended-fourth', dim: 'diminished', aug: 'augmented', 6: 'major-sixth', m6: 'minor-sixth', add9: 'major', 9: 'dominant-ninth', M9: 'major-ninth', m9: 'minor-ninth', '7sus4': 'dominant', m7b5: 'half-diminished', dim7: 'diminished-seventh', mM7: 'major-minor', '7b9': 'dominant', '7s9': 'dominant' };
    Object.assign(HK, { sus2: 'suspended-second', 69: 'major-sixth', 11: 'dominant-11th', m11: 'minor-11th', 13: 'dominant-13th', '7s11': 'dominant', '7b13': 'dominant', M7s11: 'major-seventh', '7b5': 'dominant', aug7: 'augmented-seventh' });
    const HT = { add9: 'add9', '7sus4': '7sus4', '7b9': '7b9', '7s9': '7#9', 69: '6/9', '7s11': '7#11', '7b13': '7b13', M7s11: 'maj7#11', '7b5': '7b5' }; // <kind> だけでは表せない種類は、text でも書いておく
    const hk = (q) => `<kind${HT[q] ? ` text="${HT[q]}"` : ''}>${HK[q] || 'major'}</kind>`;
    // 分数コードのベース（C/E の E）
    const hb = (on, tR, kc2) => { if (!Number.isInteger(on)) return ''; const b = spellPref(tR(on) + 48, kc2, [1, 3, 6, 8, 10].includes(tR(on)) ? (kc2 > 0 ? 1 : -1) : 0); return `<bass><bass-step>${b.step}</bass-step>${b.acc ? `<bass-alter>${b.acc}</bass-alter>` : ''}</bass>`; };
    const DYN = new Set(['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'sf', 'sfz', 'fp', 'pppp', 'ffff', 'pf', 'ffp', 'sfp', 'sfpp', 'fz', 'sffz', 'rf', 'rfz']);
    const DYN_STD = new Set(['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'sf', 'sfz', 'fp', 'pppp', 'ffff', 'pf', 'sfp', 'sfpp', 'fz', 'sffz', 'rf', 'rfz']); // MusicXML に名前のある強弱記号（ほかは other-dynamics で出す）
    parts.forEach((p, pi) => {
      const tr = p.transpose || 0;
      // とちゅうで楽器を持ちかえた所（transChg）は、楽譜と同じく、その楽器の移調・調号で書き出す
      const tcgX = !p.perc && p.transChg && p.transChg.length ? p.transChg : null;
      const trAtX = tcgX ? (t) => { let d = 0; for (const c of tcgX) { if (c.t <= t) d = c.d; else break; } return tr + d; } : () => tr;
      const trBarX = (b) => (tcgX ? trAtX(GEO.starts[b]) : tr);
      const kcs = GEO.keys.map((k, b) => { const t = trBarX(b); return keyCount(k.key + t, k.minor, k.fl && !(t % 12)); });
      let kc = kcs[0];
      let clef = p.clef || 'auto';
      if (p.perc) clef = 'perc';
      const dIds = drumIds[pi] || [];
      const allN = p.perc ? p.notes.map((n) => ({ ...n, p: 2000 + dIds.indexOf(n.id) })) : p.notes.some((n) => n.sa) ? p.notes.map((n) => { const d = trAtX(n.s), w = wsaOf(n, d); return w != null ? { ...n, p: n.p + d, wsa: w } : d ? { ...n, p: n.p + d } : n; }) : tr || tcgX ? p.notes.map((n) => { const d = trAtX(n.s); return d ? { ...n, p: n.p + d } : n; }) : p.notes;
      const notes = allN.filter((n) => n.v !== 2 && n.v !== 3);
      const notes2 = allN.filter((n) => n.v === 2);
      const notes3 = allN.filter((n) => n.v === 3);
      if (clef === 'auto') clef = autoClef(allN, p.name);
      const evBars = buildEvents(notes, bars, GEO, null, meter);
      const evBars2 = notes2.length ? buildEvents(notes2, bars, GEO, null, meter) : null;
      const evBars3 = notes3.length ? buildEvents(notes3, bars, GEO, null, meter) : null;
      const lyr = p.lyrics || [];
      const useNoteLy = p.notes.some((n) => n.ly);
      let hyOpen = false; // まえの音節がハイフンでつづいている
      const hyOpenV = {}; // 2番・3番
      const slurStarts = new Map((p.slurs || []).map((s, i) => [s.s, i + 1]));
      const slurDashAt = new Map((p.slurs || []).filter((s) => s.d).map((s) => [s.s, s.d])); // 点線のスラー
      const glissOpen = [false, false]; // グリッサンドの始まりが出ている（声部ごと）
      const trem2Open = [0, 0]; // 2つの音のトレモロ：つぎの音で stop を書く（声部ごと）
      // トリルの波線：はじまりの音と、さいごの音
      const trlAt = new Map();
      const trlEnd = new Set();
      for (const q of p.trills || []) {
        trlAt.set(q.s, q);
        const inQ = notes.filter((n) => n.s >= q.s && n.s < q.e).map((n) => n.s);
        trlEnd.add(inQ.length ? Math.max(...inQ) : q.s);
      }
      const slurEnds = new Map((p.slurs || []).map((s, i) => [s.e, i + 1]));
      // TAB譜（ギター・ウクレレ・ベース）：'both'＝五線の下にTAB譜の段（同じ音）、'only'＝TAB譜だけ。音には弦とフレットの番号
      const tun = !p.perc && p.tab && p.tabTuning && (p.tabTun || TUNING[p.tabTuning]) ? p.tabTun || TUNING[p.tabTuning] : null;
      const tabMode = tun ? p.tab : '';
      const frets = tun ? tabFrets(p.notes, tun, bars, GEO, meter) : null;
      const tuneXml = tun ? `<staff-lines>${tun.length}</staff-lines>` + tun.map((o, i) => { const sp = spell(o, 0); return `<staff-tuning line="${i + 1}"><tuning-step>${sp.step}</tuning-step>${sp.acc ? `<tuning-alter>${sp.acc}</tuning-alter>` : ''}<tuning-octave>${sp.oct}</tuning-octave></staff-tuning>`; }).join('') : '';
      x.push(`<part id="P${pi + 1}">`);
      for (let b = 0; b < bars; b++) {
        x.push(`<measure number="${pickup ? b : b + 1}"${pickup && b === 0 ? ' implicit="yes"' : ''}>`);
        const mStart = x.length;
        if ((rep.start || []).includes(b) || rep.volta[b] && rep.volta[b - 1] !== rep.volta[b]) {
          x.push(`<barline location="left">${(rep.start || []).includes(b) ? '<bar-style>heavy-light</bar-style>' : ''}${rep.volta[b] && rep.volta[b - 1] !== rep.volta[b] ? `<ending number="${rep.volta[b]}" type="start"/>` : ''}${(rep.start || []).includes(b) ? '<repeat direction="forward"/>' : ''}</barline>`);
        }
        kc = kcs[b];
        const mB = GEO.meters[b] || meter;
        // 足した拍子は <beats>2</beats><beat-type>4</beat-type><beats>3</beats><beat-type>8</beat-type> と書く
        const tBody = (b2, m2) => { const ps = opts.meterSym && addParts(opts.meterSym[b2], m2); return ps ? ps.map(([n, d]) => `<beats>${n}</beats><beat-type>${d}</beat-type>`).join('') : `<beats>${m2[0]}</beats><beat-type>${m2[1]}</beat-type>`; };
        const tSym = (b2, m2) => { const sy = opts.meterSym && opts.meterSym[b2]; return sy === 'common' && m2[0] === 4 && m2[1] === 4 ? ' symbol="common"' : sy === 'cut' && m2[0] === 2 && m2[1] === 2 ? ' symbol="cut"' : ''; };
        const kChg = b > 0 && kcs[b] !== kcs[b - 1] && clef !== 'perc';
        const mChg = b > 0 && (String(mB) !== String(GEO.meters[b - 1]) || !!(opts.meterSym && addParts(opts.meterSym[b], mB)));
        const cChg = b > 0 && clef !== 'perc' && p.clefChg && p.clefChg[b];
        if (cChg) x.push(`<attributes>${({ treble: '<clef><sign>G</sign><line>2</line></clef>', bass: '<clef><sign>F</sign><line>4</line></clef>', alto: '<clef><sign>C</sign><line>3</line></clef>', tenor: '<clef><sign>C</sign><line>4</line></clef>', c1: '<clef><sign>C</sign><line>1</line></clef>', c2: '<clef><sign>C</sign><line>2</line></clef>', c5: '<clef><sign>C</sign><line>5</line></clef>', treble8: '<clef><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef>' })[p.clefChg[b]] || ''}</attributes>`);
        const tChg = b > 0 && tcgX && trBarX(b) !== trBarX(b - 1), tNow = trBarX(b);
        if (b > 0 && (kChg || mChg || tChg)) x.push(`<attributes>${kChg || tChg ? `<key><fifths>${kc}</fifths><mode>${GEO.keys[b].minor ? 'minor' : 'major'}</mode></key>` : ''}${mChg ? `<time${tSym(b, mB)}>${tBody(b, mB)}</time>` : ''}${tChg ? `<transpose><diatonic>${-Math.round(tNow * 7 / 12)}</diatonic><chromatic>${-tNow}</chromatic></transpose>` : ''}</attributes>`);
        if (pi === 0 && hasJ('segno') && J.segno === b) x.push('<direction placement="above"><direction-type><segno/></direction-type><sound segno="s1"/></direction>');
        if (pi === 0 && hasJ('coda') && J.coda === b) x.push('<direction placement="above"><direction-type><coda/></direction-type><sound coda="c1"/></direction>');
        if (b === 0) {
          x.push('<attributes><divisions>48</divisions>');
          if (clef !== 'perc') x.push(`<key><fifths>${kc}</fifths><mode>${GEO.keys[0].minor ? 'minor' : 'major'}</mode></key>`);
          x.push(`<time${tSym(0, mB)}>${tBody(0, mB)}</time>`);
          if (tabMode === 'both') x.push('<staves>2</staves>');
          if (tr) x.push(`<transpose><diatonic>${-Math.round(tr * 7 / 12)}</diatonic><chromatic>${-tr}</chromatic></transpose>`);
          if (tabMode === 'only') x.push(`<clef><sign>TAB</sign><line>5</line></clef><staff-details>${tuneXml}</staff-details>`);
          else if (tabMode === 'both') x.push(`<clef number="1"><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef><clef number="2"><sign>TAB</sign><line>5</line></clef><staff-details number="2">${tuneXml}</staff-details>`);
          else x.push(clef === 'perc' ? '<clef><sign>percussion</sign></clef>' : clef === 'bass' ? '<clef><sign>F</sign><line>4</line></clef>' : clef === 'treble8' ? '<clef><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef>' : C_CLEF[clef] && clef !== 'alto' ? `<clef><sign>C</sign><line>${C_CLEF[clef][1]}</line></clef>` : clef === 'alto' ? '<clef><sign>C</sign><line>3</line></clef>' : '<clef><sign>G</sign><line>2</line></clef>');
          if (tabMode === 'both' && clef !== 'treble8') x[x.length - 1] = x[x.length - 1].replace(/<clef number="1">.*?<\/clef>/, clef === 'bass' ? '<clef number="1"><sign>F</sign><line>4</line></clef>' : '<clef number="1"><sign>G</sign><line>2</line></clef>');
          x.push('</attributes>');
          if (pi === 0) x.push(`<direction placement="above"><direction-type>${opts.tempoText ? `<words font-weight="bold">${esc(opts.tempoText)}</words></direction-type><direction-type>` : ''}${metX(0, bpm)}</direction-type><sound tempo="${bpm}"/></direction>`);
        }
        if (pi === 0 && opts.words && opts.words[b]) x.push(`<direction placement="above"><direction-type><words font-style="italic">${esc(opts.words[b])}</words></direction-type></direction>`);
        if (pi === 0 && opts.soundTempos && opts.soundTempos[b] && b > 0 && !(opts.tempos && opts.tempos[b])) x.push(`<direction placement="above"><direction-type><words/></direction-type><sound tempo="${opts.soundTempos[b]}"/></direction>`);
        if (pi === 0 && opts.tempos) { const t = opts.tempos[b]; if (t && b > 0) x.push(`<direction placement="above"><direction-type>${metX(b, t)}</direction-type><sound tempo="${t}"/></direction>`); }
        if (pi === 0 && chords && chords[b]) {
          const c = chords[b];
          const rootPref = (r) => ([1, 3, 6, 8, 10].includes(((r % 12) + 12) % 12) ? (kc > 0 || (r % 12 === 6 && kc >= 0) ? 1 : -1) : 0);
          // 移調楽器のパートでは、コードネームもその楽器の調で（MusicXML のコードネームは「書く音」）
          const tR = (r) => (((r + (p.perc ? 0 : tr)) % 12) + 12) % 12;
          const sp = spellPref(tR(c.r) + 60, kc, rootPref(tR(c.r)));
          x.push(`<harmony><root><root-step>${sp.step}</root-step>${sp.acc ? `<root-alter>${sp.acc}</root-alter>` : ''}</root>${hk(c.q)}${hb(c.on, tR, kc)}</harmony>`);
          const more = c.segs ? c.segs.filter((sg) => sg.o > 0) : c.h && c.hAt ? [{ o: c.hAt, r: c.h.r, q: c.h.q, on: c.h.on }] : [];
          for (const sg of more) {
            const sh = spellPref(tR(sg.r) + 60, kc, rootPref(tR(sg.r)));
            x.push(`<harmony><root><root-step>${sh.step}</root-step>${sh.acc ? `<root-alter>${sh.acc}</root-alter>` : ''}</root>${hk(sg.q)}${hb(sg.on, tR, kc)}<offset>${sg.o}</offset></harmony>`);
          }
        }
        if (pi === 0 && opts.rehearsal && opts.rehearsal[b]) x.push(`<direction placement="above"><direction-type><rehearsal enclosure="square">${esc(opts.rehearsal[b])}</rehearsal></direction-type></direction>`);
        const dirAt = (t) => {
          for (const pd of p.pedals || []) {
            const ln = pd.ln ? 'yes' : 'no';
            const chg = pd.ln && (p.pedals || []).some((q) => q !== pd && q.ln && q.e === pd.s && q.e === t);
            if (pd.s === t && chg) x.push('<direction placement="below"><direction-type><pedal type="change" line="yes"/></direction-type></direction>');
            else if (pd.s === t) x.push(`<direction placement="below"><direction-type><pedal type="start" line="${ln}"/></direction-type></direction>`);
            if (pd.e === t && !(pd.ln && (p.pedals || []).some((q) => q !== pd && q.ln && q.s === t))) x.push(`<direction placement="below"><direction-type><pedal type="stop" line="${ln}"/></direction-type></direction>`);
          }
          for (const tx of p.texts || []) if (tx.t === t && tx.x) x.push(`<direction placement="${tx.below ? 'below' : 'above'}"><direction-type><words>${esc(tx.x)}</words></direction-type></direction>`);
          for (const dy of p.dyn || []) if (dy.t === t && DYN.has(dy.v)) x.push(`<direction placement="below"><direction-type><dynamics>${DYN_STD.has(dy.v) ? `<${dy.v}/>` : `<other-dynamics>${dy.v}</other-dynamics>`}</dynamics></direction-type></direction>`);
          for (const hp of p.hairpins || []) {
            if (hp.w) {
              // ことばと点線（cresc. - - -）
              if (hp.s === t) x.push(`<direction placement="below"><direction-type><words font-style="italic">${hp.type === 'cresc' ? 'cresc.' : 'dim.'}</words></direction-type><direction-type><dashes type="start"/></direction-type></direction>`);
              if (hp.e === t) x.push('<direction placement="below"><direction-type><dashes type="stop"/></direction-type></direction>');
              continue;
            }
            if (hp.s === t) x.push(`<direction placement="below"><direction-type><wedge type="${hp.type === 'cresc' ? 'crescendo' : 'diminuendo'}"/></direction-type></direction>`);
            if (hp.e === t) x.push('<direction placement="below"><direction-type><wedge type="stop"/></direction-type></direction>');
          }
        };
        const notPick = (ev) => !(b === 0 && pickup && ev.pos < bL(0) - pickup);
        const voices = evBars2 && evBars2[b].some((ev) => !ev.rest) ? [evBars[b].filter(notPick), evBars2[b].filter(notPick)] : [evBars[b].filter(notPick)];
        if (evBars3 && evBars3[b].some((ev) => !ev.rest)) { if (voices.length < 2) voices.push(evBars2 ? evBars2[b].filter(notPick) : []); voices.push(evBars3[b].filter(notPick)); }
        voices.forEach((evs, vi) => {
        const vx = voices.length > 1 ? `<voice>${vi + 1}</voice>` : '';
        if (vi > 0) x.push(`<backup><duration>${voices[0].reduce((a, ev) => a + ev.len, 0)}</duration></backup>`);
        tripGroups(evs);
        // 3連符のかぎ（はじめ・おわり）
        const tupXml = (ev) => (ev._tg ? (ev._tg.evs[0] === ev ? '<tuplet type="start" bracket="yes"/>' : '') + (ev._tg.evs[ev._tg.evs.length - 1] === ev ? '<tuplet type="stop"/>' : '') : '');
        // 前後の音（臨時記号の書き方を、楽譜の絵と同じにする）
        const flat = (vi === 0 ? evBars : vi === 2 ? evBars3 : evBars2 || []).flat().filter((e) => !e.rest);
        const idxOf = new Map(flat.map((e, i) => [e, i]));
        for (const ev of evs) {
          if (vi === 0) dirAt(ev.abs);
          const typeXml = (e) => `<type>${TYPE_NAME[e.base] || 'whole'}</type>${e.dot ? '<dot/>' : ''}${e.trip ? (e.tupG ? `<time-modification><actual-notes>${e.tupG.n}</actual-notes><normal-notes>${e.tupG.m}</normal-notes></time-modification>` : e.t6 ? '<time-modification><actual-notes>6</actual-notes><normal-notes>4</normal-notes></time-modification>' : '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>') : ''}`;
          if (ev.rest) { const tq = tupXml(ev) + (vi === 0 && (p.restMarks || []).some((m) => m.t >= ev.abs && m.t < ev.abs + ev.len && (m.art || []).includes('ferm')) ? '<fermata type="upright"/>' : ''); x.push(`<note${vi === 2 ? ' print-object="no"' : ''}><rest${ev.whole ? ' measure="yes"' : ''}/><duration>${ev.len}</duration>${vx}${ev.whole ? '' : typeXml(ev)}${tq ? `<notations>${tq}</notations>` : ''}</note>`); continue; }
          ev.pitches.forEach((m, k) => {
            let pitch;
            const did = p.perc ? dIds[m - 2000] : null;
            const dpos = p.perc ? (DRUM_POS[did] || [5, 'n']) : null;
            if (p.perc) pitch = `<unpitched><display-step>${'CDEFGAB'[(dpos[0] + 2) % 7]}</display-step><display-octave>${4 + Math.floor((dpos[0] + 2) / 7)}</display-octave></unpitched>`;
            else { const ii = idxOf.get(ev); const top = ev.pitches[ev.pitches.length - 1]; const tp = (e) => (e ? e.pitches[e.pitches.length - 1] : null); const sp = ev.enh ? spellPref(m, kc, ev.enh) : (ev.sps && spellExact(m, ev.sps[pcOf(m)])) || (m === top && ii != null ? spellLine(m, kc, tp(flat[ii - 1]), tp(flat[ii + 1])) : spell(m, kc)); pitch = `<pitch><step>${sp.step}</step>${sp.acc ? `<alter>${sp.acc}</alter>` : ''}<octave>${sp.oct}</octave></pitch>`; }
            const ties = (ev.tieEnd ? '<tie type="stop"/>' : '') + (ev.tie ? '<tie type="start"/>' : '');
            let nots = (ev.tieEnd ? '<tied type="stop"/>' : '') + (ev.tie ? '<tied type="start"/>' : '') + (k === 0 ? tupXml(ev) : '');
            if (k === 0 && ev.first) {
              if (slurStarts.has(ev.abs)) nots += `<slur type="start" number="${slurStarts.get(ev.abs) % 6 + 1}"${slurDashAt.has(ev.abs) ? ` line-type="${slurDashAt.get(ev.abs) === 2 ? 'dotted' : 'dashed'}"` : ''}/>`;
              if (slurEnds.has(ev.abs)) nots += `<slur type="stop" number="${slurEnds.get(ev.abs) % 6 + 1}"/>`;
              const A = ev.art || [];
              const arts = A.map((a) => ({ stac: '<staccato/>', acc: '<accent/>', ten: '<tenuto/>', marc: '<strong-accent type="up"/>', stacc2: '<staccatissimo/>', breath: '<breath-mark/>', caes: '<caesura/>' }[a] || '')).join('');
              if (arts) nots += `<articulations>${arts}</articulations>`;
              const ACCM = { 1: 'sharp', '-1': 'flat', 0: 'natural' };
              const tq2 = trlAt.get(ev.abs);
              let orn = A.map((a) => ({ tr: '<trill-mark/>' + (ev.tra != null ? `<accidental-mark>${ACCM[ev.tra]}</accidental-mark>` : ''), prall: '<inverted-mordent/>', mord: '<mordent/>', turn: '<turn/>', iturn: '<inverted-turn/>', trem: `<tremolo type="single">${ev.trs || 3}</tremolo>`, trem2: `<tremolo type="start">${ev.trs || 3}</tremolo>` }[a] || '')).join('');
              // トリルの波線
              if (tq2 && !A.includes('tr')) orn += '<trill-mark/>' + (tq2.a != null ? `<accidental-mark>${ACCM[tq2.a]}</accidental-mark>` : '');
              if (tq2) orn += '<wavy-line type="start" number="1"/>';
              if (trlEnd.has(ev.abs)) orn += '<wavy-line type="stop" number="1"/>';
              if (trem2Open[vi]) { orn += `<tremolo type="stop">${trem2Open[vi]}</tremolo>`; trem2Open[vi] = 0; }
              if (A.includes('trem2')) trem2Open[vi] = ev.trs || 3;
              if (orn) nots += `<ornaments>${orn}</ornaments>`;
              const tech = A.map((a) => ({ upb: '<up-bow/>', dnb: '<down-bow/>', harm: '<harmonic/>', open: '<open-string/>', stop: '<stopped/>', snap: '<snap-pizzicato/>' }[a] || '')).join('');
              if (tech) nots += `<technical>${tech}</technical>`;
              if (A.includes('ferm')) nots += '<fermata type="upright"/>';
            }
            if (ev.first && (ev.art || []).includes('arp') && ev.pitches.length > 1) nots += '<arpeggiate/>';
            if (k === 0 && ev.first && glissOpen[vi]) { nots += '<glissando type="stop" number="1"/>'; if (k === ev.pitches.length - 1 || true) glissOpen[vi] = false; }
            if (k === 0 && ev.first && (ev.art || []).includes('gliss')) { nots += '<glissando type="start" number="1" line-type="solid">gliss.</glissando>'; glissOpen[vi] = true; }
            if (ev.first && ev.fg && !p.perc) {
              const fc = String(ev.fg)[ev.pitches.length - 1 - k] || (ev.pitches.length === 1 ? String(ev.fg)[0] : '');
              if (fc) nots += `<technical><fingering>${esc(fc)}</fingering></technical>`;
            }
            // 弦（1＝いちばん高い弦）とフレット
            const fq = frets && frets.get(ev.src + ':' + (m - tr));
            if (fq) nots += `<technical><string>${tun.length - fq.si}</string><fret>${fq.f}</fret></technical>`;
            // 装飾音符（前打音）は、主音符の前に
            if (k === 0 && ev.first && ev.gr != null && !p.perc) {
              const gl = grOf(ev.gr);
              gl.forEach((gp, gi) => {
                const gs = spellPref(gp + trAtX(ev.abs), kc, (Array.isArray(ev.gre) ? ev.gre[gi] : ev.gre) || 0); // 楽譜と同じ：移調楽器は書く音で、♯・♭ の書き方（gre）も そのまま
                const bm = gl.length > 1 ? `<beam number="1">${gi === 0 ? 'begin' : gi === gl.length - 1 ? 'end' : 'continue'}</beam><beam number="2">${gi === 0 ? 'begin' : gi === gl.length - 1 ? 'end' : 'continue'}</beam>` : '';
                x.push(`<note><grace slash="${ev.grl && gl.length === 1 ? 'no' : 'yes'}"/><pitch><step>${gs.step}</step>${gs.acc ? `<alter>${gs.acc}</alter>` : ''}<octave>${gs.oct}</octave></pitch>${vx}<type>${gl.length > 1 ? '16th' : 'eighth'}</type><stem>up</stem>${bm}</note>`);
              });
            }
            const ly = k === 0 && ev.first && vi === 0 ? (useNoteLy ? ev.ly : lyr[ev.syll]) : '';
            let lyric = '';
            if (ly) { const [lt, sy] = sylOf(ly, hyOpen); hyOpen = /.-$/.test(ly); lyric = `<lyric number="1"><syllabic>${sy}</syllabic><text>${esc(lt)}</text></lyric>`; }
            if (k === 0 && ev.first && vi === 0) for (const [key, no] of [['ly2', 2], ['ly3', 3]]) { const v = ev[key]; if (v) { const [lt, sy] = sylOf(v, hyOpenV[no]); hyOpenV[no] = /.-$/.test(v); lyric += `<lyric number="${no}"><syllabic>${sy}</syllabic><text>${esc(lt)}</text></lyric>`; } }
            x.push(`<note${!p.perc && ev.vel && ev.vel !== 1 ? ` dynamics="${Math.round(ev.vel * 100)}"` : ''}${!p.perc && ev.cols && NOTE_COLS[ev.cols[m]] ? ` color="${NOTE_COLS[ev.cols[m]].toUpperCase()}"` : ''}>${k > 0 ? '<chord/>' : ''}${pitch}<duration>${ev.len}</duration>${ties}${p.perc ? `<instrument id="P${pi + 1}-I${m - 2000 + 1}"/>` : ''}${vx}${typeXml(ev)}${ev.sd && !p.perc ? `<stem>${ev.sd > 0 ? 'up' : 'down'}</stem>` : ''}${p.perc && dpos[1] !== 'n' ? `<notehead>${dpos[1] === 'o' ? 'circle-x' : 'x'}</notehead>` : !p.perc && ev.nhs && ev.nhs[m] ? `<notehead>${ev.nhs[m]}</notehead>` : ''}${nots ? `<notations>${nots}</notations>` : ''}${lyric}</note>`);
          });
        }
        });
        if (pi === 0) {
          const al = hasJ('fine') ? ' al Fine' : hasJ('coda') ? ' al Coda' : '';
          const words = (t, snd) => x.push(`<direction placement="above"><direction-type><words font-style="italic">${esc(t)}</words></direction-type><sound ${snd}/></direction>`);
          if (hasJ('fine') && J.fine === b) words('Fine', 'fine="yes"');
          if (hasJ('tocoda') && J.tocoda === b) words('To Coda', 'tocoda="c1"');
          if (hasJ('dc') && J.dc === b) words('D.C.' + al, 'dacapo="yes"');
          else if (hasJ('ds') && J.ds === b) words('D.S.' + al, 'dalsegno="s1"');
        }
        // 五線＋TAB：五線の音に <staff>1</staff>、同じ音を TAB譜の段（staff 2・声部5〜）にもう一度書く
        if (tabMode === 'both') {
          const putStaff = (ln, st) => ln.replace(/(<beam|<notations|<lyric|<\/note>)/, `<staff>${st}</staff>$1`);
          const copy = [];
          let len = 0;
          let seenBackup = false;
          for (let i = mStart; i < x.length; i++) {
            const ln = x[i];
            if (ln.startsWith('<backup')) { seenBackup = true; copy.push(ln); continue; }
            if (ln.startsWith('<forward')) { copy.push(ln); continue; }
            if (!ln.startsWith('<note')) continue;
            x[i] = putStaff(ln, 1);
            if (!seenBackup && !/<chord\/>|<grace/.test(ln)) len += +((/<duration>(\d+)<\/duration>/.exec(ln) || [])[1] || 0);
            let t = ln.replace(/<lyric[\s\S]*?<\/lyric>/g, '');
            const nm = /<notations>([\s\S]*?)<\/notations>/.exec(t);
            if (nm) { const keep = (nm[1].match(/<tied [^>]*\/>|<tuplet [^>]*\/>|<technical><string>\d+<\/string><fret>\d+<\/fret><\/technical>/g) || []).join(''); t = t.replace(nm[0], keep ? `<notations>${keep}</notations>` : ''); }
            t = t.replace(/<stem>[a-z]+<\/stem>/, '');
            if (/<voice>\d+<\/voice>/.test(t)) t = t.replace(/<voice>(\d+)<\/voice>/, (_, v) => `<voice>${+v + 4}</voice>`);
            else if (/<\/duration>/.test(t)) t = t.replace(/(<\/duration>(?:<tie [^>]*\/>)*)/, '$1<voice>5</voice>');
            else t = t.replace(/(<type>)/, '<voice>5</voice>$1');
            copy.push(putStaff(t, 2));
          }
          if (copy.length && len > 0) { x.push(`<backup><duration>${len}</duration></backup>`); x.push(...copy); }
        }
        const isEnd = (rep.end || []).includes(b);
        const voltaEnd = rep.volta[b] && rep.volta[b + 1] !== rep.volta[b];
        const fin = BL[b] === 'final' || (!BL[b] && (b === bars - 1 || (hasJ('fine') && J.fine === b)));
        const dbl = !isEnd && !fin && BL[b] === 'double';
        const reg = !isEnd && b === bars - 1 && BL[b] === 'normal';
        if (isEnd || voltaEnd || fin || dbl || reg) {
          x.push(`<barline location="right">${isEnd || fin ? '<bar-style>light-heavy</bar-style>' : dbl ? '<bar-style>light-light</bar-style>' : reg ? '<bar-style>regular</bar-style>' : ''}${voltaEnd ? `<ending number="${rep.volta[b]}" type="${isEnd ? 'stop' : 'discontinue'}"/>` : ''}${isEnd ? '<repeat direction="backward"/>' : ''}</barline>`);
        }
        x.push('</measure>');
      }
      x.push('</part>');
    });
    x.push('</score-partwise>');
    return x.join('\n');
  }

  // 印刷用：楽譜を A4 のページに分ける（段のとちゅうでは切らない）
  // ratio = ページの高さ ÷ はば（A4・よはく12mm で 273/186）
  // ページに分ける：段をページにつめ、ページの中で段の間を同じだけあけて、下までそろえる（さいごのページは、つめすぎのときだけ）
  // 2ページ目からは、上に小さく曲名とページ番号（外がわのすみ）
  // 何ページになるか・ページごとの段の数（入るだけ入れたとき）
  // ページの割りふり（つめる印刷）：[{ a, z, h, room, gap }]
  function pagePlan(layout, ratio = 273 / 186, more = {}) {
    if (!layout || !layout.systems.length) return [];
    const sys0 = layout.systems, PH = layout.width * ratio;
    const tb = more.sky && layout.partHeader ? partTB(layout, PH) : [46, 34, 34];
    return planPages(sys0.map((x) => x.y1 - x.y0), sys0[0].y0, PH, !!layout.partHeader, more.sky ? skySteps(layout, more.sky) : null, brkSet(layout, more.pageBreaks), more.sky ? skyHT(layout, more.sky) : null, ...tb);
  }
  function pageCounts(layout, ratio = 273 / 186, more) {
    if (!layout || !layout.systems.length) return [0];
    if (more) { const sys0 = layout.systems; const tb = more.sky && layout.partHeader ? partTB(layout, layout.width * ratio) : [46, 34, 34]; return planPages(sys0.map((x) => x.y1 - x.y0), sys0[0].y0, layout.width * ratio, !!layout.partHeader, more.sky ? skySteps(layout, more.sky) : null, brkSet(layout, more.pageBreaks), more.sky ? skyHT(layout, more.sky) : null, ...tb).map((pg) => pg.z - pg.a); }
    const PH = layout.width * ratio;
    const sys = layout.systems;
    const out = [];
    let i = 0;
    while (i < sys.length) {
      const room = PH - 34 - (out.length === 0 ? sys[0].y0 : 46);
      let j = i, h = 0;
      while (j < sys.length && (j === i || h + (sys[j].y1 - sys[j].y0) <= room)) { h += sys[j].y1 - sys[j].y0; j++; }
      out.push(j - i);
      i = j;
    }
    return out;
  }
  const PG_SERIF0 = "'Sora Text','Sora Serif','Hiragino Mincho ProN','Yu Mincho','YuMincho','Noto Serif JP','Times New Roman',serif";
  let PG_SERIF = PG_SERIF0; // ページの字体（ジャズのときは、手書き風の字を先に）
  // 段をページにわける（印刷と、編集画面の「ページで見る」の両方で使う）
  //   hs：段ごとの高さ・top0：1ページ目のはじめの段の上・PH：ページの高さ → [{ a, z, yTop, gap }]
  // steps（なくてもよい）：段 q の上から、つぎの段の上までの、つめた間（段どうしのでっぱりが、ぶつからないところまで）
  // brk（なくてもよい）：この段からは新しいページにする（段の番号の集まり）
  // ht（なくてもよい）：{ heads, tails }＝段の上の、インクのない高さ／段の上から、いちばん下のインクまで（ページのはじめ・おわりの段をつめる）
  function planPages(hs, top0, PH, partMode, steps, brk, ht, TOPn = 46, BOT = 34, BOT1 = BOT) {
    // i〜j-1 の段を1ページに置いたときの高さ（ページのはじめの段の上の、インクのないあきは入れない。1ページ目は見出しから少しはなす）
    const lastH = (q) => (ht ? Math.min(hs[q], ht.tails[q] + 10) : hs[q]);
    const headOf = (i) => (ht ? Math.max(0, ht.heads[i] - (i === 0 ? 12 : 6)) : 0);
    const hOf = (i, j) => { let h = 0; for (let q = i; q < j - 1; q++) h += steps ? Math.min(hs[q], steps[q]) : hs[q]; return h + lastH(j - 1) - headOf(i); };
    const fillPages = (cap) => {
      // cap：1ページに入れる段の数の上限（ならすとき）。なければ、入るだけ入れる
      const out = [];
      let i = 0;
      while (i < hs.length) {
        const first = out.length === 0;
        const yTop = first ? top0 : TOPn;
        const room = PH - (first ? BOT1 : BOT) - yTop;
        let j = i + 1;
        while (j < hs.length && !(brk && brk.has(j)) && hOf(i, j + 1) <= room && (!cap || j - i < cap)) j++;
        out.push({ a: i, z: j, yTop, room, h: hOf(i, j), head: headOf(i) });
        i = j;
      }
      return out;
    };
    let pages = fillPages(0);
    // さいごのページに1〜2段だけ残るのはさける。同じページ数のまま、段の数をならす（パート譜も、ふつうの楽譜も）
    if (pages.length > 1) {
      const lastN = pages[pages.length - 1].z - pages[pages.length - 1].a;
      const fullN = Math.max(...pages.map((pg) => pg.z - pg.a));
      if (lastN < Math.max(3, fullN * 0.45)) {
        for (let cap = Math.ceil(hs.length / pages.length); cap < fullN; cap++) {
          const tryP = fillPages(cap);
          if (tryP.length === pages.length) { pages = tryP; break; }
        }
      }
    }
    let prevGap = 0;
    const GMAX = steps ? 48 : 90; // つめたとき：段の間を広げすぎない
    pages.forEach((pg, k) => {
      const n = pg.z - pg.a;
      const last = k === pages.length - 1;
      const extra = Math.max(0, pg.room - pg.h);
      // 段と段のあいだに、あまりを同じだけ足す（あけすぎない。さいごのページは7割以上うまっているときだけ）
      const fillOk = !last || pg.h > pg.room * 0.7;
      let gap = n > 1 && fillOk ? Math.min(extra / (n - 1), GMAX) : 0;
      // パート譜：さいごのページも、前のページと同じあき方にそろえる（入るなら）。1ページだけのときも、少しあける
      if (partMode && n > 1 && !fillOk) gap = Math.min(extra / (n - 1), k > 0 ? prevGap : 24);
      prevGap = gap;
      pg.gap = gap;
    });
    return pages;
  }
  // 2ページ目からの見出し（曲名とページ番号）
  // L：{ pageNumPos: 'top'|'bottom', pageHeadPart: パート譜で、見出しをパート名だけにする }
  function pageHead(W, k, title, partHeader, L = {}, PH = 0) {
    const odd = (k + 1) % 2 === 1;
    const esc2 = (t) => String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const head = L.pageHeadPart && partHeader ? `<text x="${W / 2}" y="24" text-anchor="middle" font-size="13" font-weight="bold" fill="#111" font-family="${PG_SERIF}" class="pghead">${escPH(partHeader)}</text>` : `<text x="${W / 2}" y="24" text-anchor="middle" font-size="11" fill="#444" font-family="${PG_SERIF}">${esc2(title)}${partHeader ? '　―　' + esc2(partHeader) : ''}</text>`;
    const num = L.pageNumPos === 'bottom' && PH ? `<text x="${W / 2}" y="${PH - 8}" text-anchor="middle" font-size="12" fill="#222" font-family="${PG_SERIF}" class="pgnum">- ${k + 1} -</text>` : `<text x="${odd ? W - 16 : 16}" y="24" text-anchor="${odd ? 'end' : 'start'}" font-size="12" fill="#222" font-family="${PG_SERIF}">${k + 1}</text>`;
    return head + num;
  }
  // 1ページ目の左下：著作権の表示（長いときは2〜3行に）
  function copyrightSvg(W, PH, text) {
    if (!text) return '';
    const esc2 = (t) => String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const rows = [];
    for (const para of String(text).split(/\n/)) {
      let cur = '';
      for (const w of para.split(/ +/)) { const t = cur ? cur + ' ' + w : w; if (cur && t.length * 4.6 > W * 0.62) { rows.push(cur); cur = w; } else cur = t; }
      if (cur) rows.push(cur);
    }
    return rows.slice(0, 3).map((t, i, a) => `<text x="16" y="${PH - 8 - (a.length - 1 - i) * 10.5}" font-size="8.5" fill="#222" font-family="${PG_SERIF}" class="copyright">${esc2(t)}</text>`).join('');
  }
  // 段どうしの間をつめる（パート譜の印刷）：sky[q] = { top, bot }（はば BK ごとの、いちばん上・下のインクの位置）から、
  // 上の段のいちばん下と、下の段のいちばん上が、PAD より近づかないところまで、つぎの段を上げる
  const SKY_BK = 8;
  function skySteps(layout, sky, PAD = 6) {
    const sys = layout.systems;
    if (!sky || sky.length !== sys.length) return null;
    const out = [];
    for (let q = 0; q < sys.length - 1; q++) {
      const A = sys[q], B = sys[q + 1], a = sky[q], b = sky[q + 1];
      let need = -1e9;
      for (let i = 0; i < a.bot.length; i++) {
        const lo = a.bot[i];
        if (!(lo > -1e8)) continue;
        // 同じはばの所だけ見る（部品は、左右に少し広げて記録してあるので、ななめに近づいても ふれない）
        const hi = b.top[i];
        if (hi > 1e8) continue;
        need = Math.max(need, lo - A.y0 + PAD - (hi - B.y0));
      }
      // 五線と五線のあいだは、五線の高さの 1.2倍より せまくしない（出版譜と同じくらい）
      const aBot = A.staves.length ? A.staves[A.staves.length - 1].top + 32 - A.y0 : A.y1 - A.y0;
      const bTop = B.staves.length ? B.staves[0].top - B.y0 : 0;
      need = Math.max(need, aBot + 38 - bTop);
      out.push(Math.min(A.y1 - A.y0, need));
    }
    out.push(sys.length ? sys[sys.length - 1].y1 - sys[sys.length - 1].y0 : 0);
    return out;
  }
  // 何小節目から新しいページにするか（opts.pageBreaks）→ 段の番号
  const skyHT = (layout, sky) => { if (!sky || sky.length !== layout.systems.length) return null; const heads = [], tails = []; layout.systems.forEach((S, q) => { let t = 1e9, b = -1e9; for (const v of sky[q].top) t = Math.min(t, v); for (const v of sky[q].bot) b = Math.max(b, v); heads.push(t < 1e8 ? Math.max(0, t - S.y0) : 0); tails.push(b > -1e8 ? b - S.y0 : S.y1 - S.y0); }); return { heads, tails }; };
  // パート譜の印刷（つめるとき）：2ページ目からの上（見出し）と、下（ページ番号・1ページ目は著作権）にとっておく高さ
  const partTB = (layout, PH) => {
    const W = layout.width;
    const cr = copyrightSvg(W, PH, layout.copyright);
    const rows = (cr.match(/class="copyright"/g) || []).length;
    const bot = layout.pageNumPos === 'bottom' ? 16 : 4; // さいごの段の下には、もともと 10 のあきを数えている
    return [36, bot, Math.max(bot, rows ? 6 + rows * 10.5 : 0)];
  };
  const brkSet = (layout, pb) => { if (!pb || !pb.length) return null; const set = new Set(); layout.systems.forEach((S, q) => { if (q > 0 && S.b0 != null && pb.includes(S.b0)) set.add(q); }); return set.size ? set : null; };
  function paginate(svg, layout, ratio = 273 / 186, more) {
    PG_SERIF = (layout && layout.jazz ? JAZZ_TEXT : '') + PG_SERIF0;
    if (!layout || !layout.systems.length) return [svg];
    const W = layout.width;
    const PH = W * ratio;
    const sc = layout.scale || 1;
    const sys = layout.systems;
    if (!sys.every((x) => x.svg != null)) return [svg];
    const steps = more && more.sky ? skySteps(layout, more.sky) : null;
    const brk = more ? brkSet(layout, more.pageBreaks) : null;
    const pages = planPages(sys.map((x) => x.y1 - x.y0), sys[0].y0, PH, !!layout.partHeader, steps, brk, steps ? skyHT(layout, more.sky) : null, ...(steps && layout.partHeader ? partTB(layout, PH) : [46, 34, 34]));
    if (pages.length === 1 && !steps && !layout.copyright) return [svg];
    return pages.map((pg, k) => {
      let y = pg.yTop - (pg.head || 0);
      const body = [];
      for (let q = pg.a; q < pg.z; q++) {
        const S = sys[q];
        body.push(`<g transform="translate(0 ${(y - S.y0).toFixed(2)})">${S.svg}</g>`);
        y += (steps ? Math.min(S.y1 - S.y0, steps[q]) : S.y1 - S.y0) + pg.gap;
      }
      const head = k === 0 ? (layout.headSvg || '') + copyrightSvg(W, PH, layout.copyright) : pageHead(W, k, layout.title, layout.partHeader, layout, PH);
      return `<svg xmlns="http://www.w3.org/2000/svg" class="page" width="${W * sc}" height="${PH * sc}" viewBox="0 0 ${W} ${PH}" overflow="hidden" font-family="${PG_SERIF}"><rect width="${W}" height="${PH}" fill="#fff"/>${head}${body.join('')}</svg>`;
    });
  }

  return { clearCache: () => { sysCache.key = null; sysCache.m = new Map(); }, render, paginate, pageCounts, pagePlan, planPages, skySteps, skyHT, SKY_BK, single, hit, keyCount, addParts, addGroups, beamGrpOf, buildEvents, spell, spellPref, spellLine, splitLyrics, sylOf, tripGroups, tupGroupsOf, CLEF_BASE, NOTE_COLS, musicXML, autoClef, DRUM_POS, TUNING, fretsFor, tabFrets, lastLayout: null };
})();
