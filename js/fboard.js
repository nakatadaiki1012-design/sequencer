/* 運指・勘所を、音符の下に書くための計算（楽譜の絵は notation.js が書く）
   ・弦楽器（バイオリン・ビオラ・チェロ・コントラバス）：どの弦を、どの指で押さえるか。第1ポジションで届かない音は、高いポジション（ローマ数字）で
       表示は「指番号と弦の名前」か「小さな指板の図」
   ・三線：工工四の勘所の字（合・乙・老・下老／四・上・中・尺／工・五・六・七・八・九）。半音は ♯・♭ をつける
       勘所の表は、工工四エディタ（kunkunshi）と同じ。4本＝C（男弦 C3）、本調子は C・F・C
   ・ギターのコード図・ウクレレのコード図（コードネームの上に書く）は pro.js の guitarShape・ukuleleShape */
const BOW_TUN = { violin: [55, 62, 69, 76], viola: [48, 55, 62, 69], cello: [36, 43, 50, 57], contrabass: [28, 33, 38, 43] };
const BOW_STR = { violin: ['G', 'D', 'A', 'E'], viola: ['C', 'G', 'D', 'A'], cello: ['C', 'G', 'D', 'A'], contrabass: ['E', 'A', 'D', 'G'] };
// 開放弦から何半音上か → 指（第1ポジション）。0＝開放弦
const BOW_FING = {
  violin: [0, 1, 1, 2, 2, 3, 3, 4],
  viola: [0, 1, 1, 2, 2, 3, 3, 4],
  cello: [0, 1, 1, 2, 3, 4, 4],
  contrabass: [0, 1, 1, 2, 4],
};
// ポジション（1の指が、開放弦から何半音上か）。第1ポジションより高い音は、いちばん低く届くポジションで弾く
const BOW_POS = {
  violin: [[1, 2], [2, 4], [3, 5], [4, 7], [5, 9], [6, 10], [7, 12], [8, 14]],
  viola: [[1, 2], [2, 4], [3, 5], [4, 7], [5, 9], [6, 10], [7, 12], [8, 14]],
  cello: [[1, 2], [2, 3], [3, 5], [4, 7], [5, 9], [6, 10], [7, 12]],
  contrabass: [[1, 2], [2, 3], [3, 4], [4, 5], [5, 7], [6, 9], [7, 10], [8, 12]],
};
// 指板にはるシール（第1ポジションの指の場所。開放弦から何半音上か）。バイオリン：E線なら F♯・G♯・A・H
const BOW_TAPE = { violin: [2, 4, 5, 7], viola: [2, 4, 5, 7], cello: [2, 4, 5], contrabass: [2, 3, 4] };
const KK_POS = [
  ['合', 0, 0], ['乙', 0, 2], ['老', 0, 4], ['下老', 0, 5],
  ['四', 1, 0], ['上', 1, 2], ['中', 1, 4], ['尺', 1, 5],
  ['工', 2, 0], ['五', 2, 2], ['六', 2, 4], ['七', 2, 5], ['八', 2, 7], ['九', 2, 9],
];
// 三線の調弦（男弦・中弦・女弦が、本調子の男弦から何半音上か）
const KK_TUNINGS = { honchoshi: ['本調子', [0, 5, 12]], niagari: ['二揚げ', [0, 7, 12]], sansage: ['三下げ', [0, 5, 10]], ichiagari: ['一揚げ', [2, 5, 12]] };
const KK_HON = ['1本', '2本', '3本', '4本', '5本', '6本', '7本', '8本', '9本', '10本', '11本', '12本'];
// 三味線：文化譜の勘所の書き方（開放弦から何半音上か → 字）。3と4のあいだが「#」、9と10のあいだが「♭」、10＝1オクターブ上
const BUNKA = ['0', '1', '2', '3', '#', '4', '5', '6', '7', '8', '9', '♭'];
function bunkaLabel(f) {
  if (!(f >= 0)) return '';
  const o = Math.floor(f / 12), i = f % 12;
  const l = BUNKA[i];
  if (o === 0) return l;
  return /\d/.test(l) ? String(o * 10 + +l) : l; // 上のオクターブも、#・♭ はそのまま
}
// 文化譜の数字（打った番号）→ 開放弦から何半音上か。0〜3 はそのまま、4〜9 は1つ上、10〜13 は1オクターブ上…
function bunkaToSemi(n) {
  const o = Math.floor(n / 10), d = n % 10;
  return o * 12 + (d <= 3 ? d : d + 1);
}
// 三味線の調子（一の糸・二の糸・三の糸が、一の糸から何半音上か）
const SM_TUNINGS = { honchoshi: ['本調子', [0, 5, 12]], niagari: ['二上り', [0, 7, 12]], sansage: ['三下り', [0, 5, 10]] };
// 三味線のTAB譜（文化譜）の糸の高さ。書いた音の多くが弾けない高さのときだけ、いちばん多く弾けるオクターブに合わせる
function shamiTun(t) {
  const kt = (t && t.kk) || {};
  const off = (SM_TUNINGS[kt.tun] || SM_TUNINGS.honchoshi)[1];
  // 4本：一の糸＝ド4（C4）、本調子の三の糸＝ド5（C5）
  const root = 56 + Math.max(1, Math.min(12, kt.hon | 0 || 4));
  const ps = ((t && t.notes) || []).map((n) => n.p);
  const fit = (lo) => ps.filter((p) => p >= lo && p <= lo + 12 + 24).length;
  // ふつうはこの高さのまま。半分より多くの音が弾けないときだけ、オクターブを合わせる
  let best = 0;
  if (ps.length && fit(root) * 2 < ps.length) { let bestN = -1; for (const sh of [0, -12, 12, -24]) { const n = fit(root + sh); if (n > bestN) { bestN = n; best = sh; } } }
  return off.map((o) => root + best + o);
}
// この楽器で、音符の下に書けるもの
function fbKinds(inst) {
  if (BOW_TUN[inst]) return [['', 'なし'], ['num', '指番号と弦（高いポジションはローマ数字）'], ['dia', '指板の図（シールの線・ポジション）']];
  if (inst === 'sanshin') return [['', 'なし'], ['kk', '工工四の勘所（合・乙・老…）']];
  return null;
}
// 弦楽器：1つの音の弦と指。str（0＝いちばん低い弦）を音に決めてあれば、その弦で
function bowFinger(inst, p, str) {
  const tun = BOW_TUN[inst];
  const fing = BOW_FING[inst];
  if (!tun) return null;
  let s = -1;
  if (Number.isInteger(str) && str >= 0 && str < tun.length && p >= tun[str]) s = str;
  else for (let i = tun.length - 1; i >= 0; i--) if (p >= tun[i]) { s = i; break; }
  if (s < 0) return null; // いちばん低い弦より低い
  const off = p - tun[s];
  const r = { s, name: BOW_STR[inst][s], off, f: null, pos: 1, n: tun.length, tape: BOW_TAPE[inst] };
  if (off < fing.length) { r.f = fing[off]; return r; } // 第1ポジション
  // 高いポジション：1の指の場所 b から数えて、第1ポジションと同じ指の形で
  for (const [ps, b] of BOW_POS[inst]) {
    const i = off - b + 2;
    if (ps > 1 && i >= 1 && i < fing.length) { r.f = fing[i]; r.pos = ps; r.base = b; r.top = b + fing.length - 3; return r; }
  }
  return r; // とても高い音（f＝null）
}
// 弦楽器：決まったポジション ps のまま弾けるか（高い弦から見る。only＝この弦だけ）。弾けなければ null
function bowAt(inst, p, ps, only) {
  const tun = BOW_TUN[inst], fing = BOW_FING[inst];
  const e = (BOW_POS[inst] || []).find(([q]) => q === ps);
  if (!e || ps <= 1) return null;
  const b = e[1];
  for (let s = tun.length - 1; s >= 0; s--) {
    const off = p - tun[s], i = off - b + 2;
    if (off === 0 || (only != null && s !== only)) continue;
    if (i >= 1 && i < fing.length) return { s, name: BOW_STR[inst][s], off, f: fing[i], pos: ps, base: b, top: b + fing.length - 3, n: tun.length, tape: BOW_TAPE[inst] };
  }
  return null;
}
// 三線：開放弦の高さ（MIDI）。hon＝1〜12本（4本＝C3）
function kkOpens(tun, hon) {
  const off = (KK_TUNINGS[tun] || KK_TUNINGS.honchoshi)[1];
  const root = 44 + (Math.max(1, Math.min(12, hon | 0 || 4)));
  return off.map((o) => root + o);
}
// 三線：1つの音の勘所の字。flat＝♭を使う（フラットの調）
function kkName(p, opens, flat) {
  const at = (q) => KK_POS.filter(([, s, o]) => opens[s] + o === q);
  const pick = (list) => list.sort((a, b) => (a[2] === 0 ? -1 : 0) - (b[2] === 0 ? -1 : 0) || a[2] - b[2])[0];
  const ex = at(p);
  if (ex.length) return pick(ex)[0];
  const up = at(p - 1); // 半音上げる（♯）
  const dn = at(p + 1); // 半音下げる（♭）
  if (flat ? dn.length : !up.length && dn.length) return pick(dn)[0] + '♭';
  if (up.length) return pick(up)[0] + '♯';
  return null;
}
// トラック → 楽譜に書くための印（音ごと）。{ k, marks: { 's:p': { t（字）| f・s・name・off（弦楽器） } } }
function fbPart(t, keyFlat) {
  const k = t && t.fb;
  if (!k || t.type !== 'melody') return null;
  const kinds = fbKinds(t.inst);
  if (!kinds || !kinds.some(([v]) => v === k)) return null;
  const marks = {};
  if (k === 'kk') {
    const kt = t.kk || {};
    let opens = kkOpens(kt.tun, kt.hon || 4);
    // 書いた音が三線の音域とオクターブちがうときは、いちばん多く入るオクターブに合わせる
    if (!kt.oct && kt.oct !== 0) {
      let best = 0, bestN = -1;
      for (const sh of [-24, -12, 0, 12, 24]) { const o2 = opens.map((x) => x + sh); const n = t.notes.filter((x) => kkName(x.p, o2, keyFlat)).length; if (n > bestN) { bestN = n; best = sh; } }
      opens = opens.map((x) => x + best);
    } else opens = opens.map((x) => x + 12 * kt.oct);
    for (const n of t.notes) { const nm = kkName(n.p, opens, keyFlat); marks[n.s + ':' + n.p] = { t: nm || '？' }; }
    return { k, marks };
  }
  // 高いポジションに上がったら、同じ弦で届くあいだはそのポジションのまま（行ったり来たりしない）
  let cur = 1, curS = -1, curStr = -1;
  const ns = t.notes.slice().sort((a, c) => a.s - c.s || c.p - a.p);
  for (const n of ns) {
    let b = null;
    if (cur > 1 && !Number.isInteger(n.str)) b = bowAt(t.inst, n.p, cur, curStr);
    const stay = !!b;
    if (!b) b = bowFinger(t.inst, n.p, n.str);
    if (!stay && b && b.pos > 1 && b.f != null && !Number.isInteger(n.str)) {
      // 上へうつるときは、このあとの音がたくさん同じポジションで弾けるところへ（1音ごとにうつらない）
      const next = ns.filter((x) => x.s > n.s).slice(0, 6);
      let best = b, bestN = -1;
      for (const [ps] of BOW_POS[t.inst]) {
        const c = bowAt(t.inst, n.p, ps, b.s);
        if (!c) continue;
        const k2 = next.filter((x) => bowAt(t.inst, x.p, ps, b.s)).length;
        if (k2 > bestN) { bestN = k2; best = c; }
      }
      b = best;
    }
    if (b && n.s !== curS) { cur = b.f == null ? 1 : b.pos; curStr = b.s; }
    curS = n.s;
    if (!b) { marks[n.s + ':' + n.p] = { t: '？' }; continue; }
    const fgOwn = n.fg ? +String(n.fg)[0] : null; // 自分で書いた指番号があれば、それを使う
    marks[n.s + ':' + n.p] = { ...b, f: fgOwn != null && !Number.isNaN(fgOwn) ? fgOwn : b.f };
  }
  // 指板の図の長さは、パートの中でそろえる（シールの場所が図ごとにずれないように）
  const hi = Math.max(0, ...Object.values(marks).map((m) => (m.f == null ? 0 : Math.max(m.off || 0, m.top || 0))));
  const span = Math.max(9, Math.min(25, hi + 1.5));
  for (const m of Object.values(marks)) m.span = span;
  return { k, marks };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { bunkaLabel, bunkaToSemi, shamiTun, SM_TUNINGS, BOW_POS, BOW_TAPE, fbKinds, bowFinger, kkOpens, kkName, fbPart, KK_TUNINGS, KK_HON };
