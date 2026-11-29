/* 運指・勘所を、音符の下に書くための計算（楽譜の絵は notation.js が書く）
   ・弦楽器（バイオリン・ビオラ・チェロ・コントラバス）：第1ポジションで、どの弦を、どの指で押さえるか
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
const KK_POS = [
  ['合', 0, 0], ['乙', 0, 2], ['老', 0, 4], ['下老', 0, 5],
  ['四', 1, 0], ['上', 1, 2], ['中', 1, 4], ['尺', 1, 5],
  ['工', 2, 0], ['五', 2, 2], ['六', 2, 4], ['七', 2, 5], ['八', 2, 7], ['九', 2, 9],
];
// 三線の調弦（男弦・中弦・女弦が、本調子の男弦から何半音上か）
const KK_TUNINGS = { honchoshi: ['本調子', [0, 5, 12]], niagari: ['二揚げ', [0, 7, 12]], sansage: ['三下げ', [0, 5, 10]], ichiagari: ['一揚げ', [2, 5, 12]] };
const KK_HON = ['1本', '2本', '3本', '4本', '5本', '6本', '7本', '8本', '9本', '10本', '11本', '12本'];
// この楽器で、音符の下に書けるもの
function fbKinds(inst) {
  if (BOW_TUN[inst]) return [['', 'なし'], ['num', '指番号と弦（第1ポジション）'], ['dia', '指板の図（第1ポジション）']];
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
  const f = off < fing.length ? fing[off] : null; // null＝第1ポジションでは届かない（高いポジション）
  return { s, name: BOW_STR[inst][s], off, f, n: tun.length };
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
  for (const n of t.notes) {
    const b = bowFinger(t.inst, n.p, n.str);
    if (!b) { marks[n.s + ':' + n.p] = { t: '？' }; continue; }
    const fgOwn = n.fg ? +String(n.fg)[0] : null; // 自分で書いた指番号があれば、それを使う
    marks[n.s + ':' + n.p] = { f: fgOwn != null && !Number.isNaN(fgOwn) ? fgOwn : b.f, s: b.s, name: b.name, off: b.off, n: b.n };
  }
  return { k, marks };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { fbKinds, bowFinger, kkOpens, kkName, fbPart, KK_TUNINGS, KK_HON };
