// 浄書の「いじわるテスト」用の曲：記号をわざとぎゅうぎゅうに入れて、重なりをさがす
const N = (s, p, l, x = {}) => ({ s, p, l, ...x });
// [高さ(または和音), 長さ, つけるもの]。高さ null は休み
const seq = (start, items) => { let t = start; const out = []; for (const it of items) { const [p, l, x] = it; if (p != null) (Array.isArray(p) ? p : [p]).forEach((pp) => out.push(N(t, pp, l, x || {}))); t += l; } return out; };
const A = (...a) => ({ art: a });
const B = 192;

module.exports = {
  // 1. アーティキュレーションとスラーの総当たり：符尾の上向き・下向き、連桁、和音、加線
  arts: { v: 2, title: 'いじわる1：スラーとアーティキュレーション', bpm: 100, bars: 12, meter: [4, 4], key: 4, scale: 'major',
    tracks: [{ type: 'melody', id: 'a', name: 'フルート', inst: 'flute', range: 'all',
      dyn: [{ t: 0, v: 'p' }, { t: B * 2, v: 'ff' }, { t: B * 4, v: 'mf' }, { t: B * 6, v: 'sfz' }, { t: B * 8, v: 'pp' }, { t: B * 10, v: 'fff' }],
      hairpins: [{ s: 48, e: B * 2 - 12, type: 'cresc' }, { s: B * 4 + 48, e: B * 5, type: 'dim' }, { s: B * 8 + 24, e: B * 10 - 24, type: 'cresc' }],
      slurs: [{ s: 0, e: 144 }, { s: B, e: B + 168 }, { s: B * 2, e: B * 2 + 144 }, { s: B * 3, e: B * 3 + 168 }, { s: B * 4, e: B * 5 + 144 }, { s: B * 6, e: B * 6 + 96 }, { s: B * 6 + 144, e: B * 7 + 96 }, { s: B * 8, e: B * 8 + 176 }, { s: B * 9, e: B * 9 + 168 }, { s: B * 10, e: B * 11 }],
      texts: [{ t: 0, x: 'dolce' }, { t: B * 6, x: 'con fuoco' }],
      notes: [
        // 1：符尾が上（低い音）にスタッカート・テヌート・アクセント・マルカート。スラーつき
        ...seq(0, [[64, 48, A('stac')], [66, 48, A('ten')], [68, 48, A('acc')], [69, 48, A('marc')]]),
        // 2：符尾が下（高い音）に同じもの。8分の連桁＋スラー
        ...seq(B, [[76, 24, A('stac')], [78, 24, A('stac')], [80, 24, A('ten')], [81, 24, A('acc')], [83, 24, A('marc')], [85, 24, A('stac', 'acc')], [86, 24, A('ten', 'acc')], [88, 24, A('stac', 'marc')]]),
        // 3：大きくとぶスラー（低→高→低）とフェルマータ
        ...seq(B * 2, [[59, 48, A('acc')], [83, 48, A('stac')], [61, 48, A('ten')], [88, 48, A('ferm')]]),
        // 4：16分の連桁にスタッカート、スラーの中にアクセント
        ...seq(B * 3, [[71, 12, A('stac')], [73, 12, A('stac')], [75, 12, A('stac')], [76, 12, A('stac')], [78, 12, A('acc')], [76, 12], [75, 12], [73, 12], [71, 24, A('stac', 'acc')], [69, 24, A('ten')], [68, 24, A('marc')], [66, 24, A('ferm')]]),
        // 5-6：小節をまたぐ長いスラー、タイ、トリル
        ...seq(B * 4, [[80, 96, A('tr')], [78, 48], [76, 48 + 48], [75, 48, A('prall')], [73, 48, A('mord')], [71, 48, A('turn')]]),
        // 7-8：加線の高い音・低い音にスラーとフェルマータ、装飾音
        ...seq(B * 6, [[93, 48, A('acc')], [95, 48, A('stac')], [97, 48, A('ferm')], [52, 48, { art: ['stac'], gr: [54, 56] }], [54, 48, A('ten')], [56, 48, A('marc')], [57, 48, { art: ['ferm'], gr: 59 }], [null, 48]]),
        // 9：3連符にスラーとスタッカート
        ...seq(B * 8, [[68, 16, A('stac')], [71, 16, A('stac')], [76, 16, A('stac')], [80, 16, A('acc')], [76, 16], [71, 16], [68, 32, A('ten')], [71, 32, A('ten')], [76, 32, A('ten')]]),
        // 10：和音にアーティキュレーション
        ...seq(B * 9, [[[64, 68, 71], 48, A('stac')], [[66, 69, 73], 48, A('acc')], [[76, 80, 83], 48, A('marc')], [[78, 81, 85], 24, A('stac')], [[80, 83, 88], 24, A('ten', 'acc')]]),
        // 11-12：タイとスラーが重なる。全音符のフェルマータ
        ...seq(B * 10, [[71, 96], [71, 96 + 48, A('acc')], [73, 48, A('stac')], [75, 48, A('stac')], [76, 48, A('ferm', 'acc')]]),
      ] }] },

  // 2. 歌詞3番まで＋低い音・高い音・強弱・ヘアピン・コード・リハーサル記号・1番2番かっこ
  lyrics: { v: 2, title: 'いじわる2：歌詞と強弱とコード', bpm: 84, bars: 10, meter: [4, 4], key: 10, scale: 'major', pickup: 48,
    repeats: { start: [1], end: [5], volta: { 4: 1, 5: 1, 6: 2 } }, rehearsal: { 1: 'A', 6: 'B' }, tempos: { 6: 120 },
    tracks: [
      { type: 'melody', id: 'v', name: 'うた', inst: 'flute', range: 'all',
        dyn: [{ t: 144, v: 'mp' }, { t: B * 3, v: 'f' }, { t: B * 5, v: 'pp' }, { t: B * 7, v: 'ff' }],
        hairpins: [{ s: B + 48, e: B * 3 - 12, type: 'cresc' }, { s: B * 3 + 48, e: B * 5 - 12, type: 'dim' }, { s: B * 6, e: B * 7 - 12, type: 'cresc' }],
        slurs: [{ s: B * 2, e: B * 2 + 72 }, { s: B * 4, e: B * 4 + 144 }, { s: B * 8, e: B * 8 + 96 }],
        texts: [{ t: 144, x: 'やさしく、語りかけるように' }, { t: B * 6, x: 'a tempo' }],
        notes: seq(144, [[65, 48, { ly: 'さ', ly2: 'the', ly3: 'ゆ' }],
          [58, 48, { ly: 'く', ly2: 'beau', ly3: 'き' }], [60, 48, { ly: 'ら', ly2: 'ti', ly3: 'が' }], [62, 24, { ly: 'さ', ly2: 'ful', ly3: 'ふ' }], [63, 24, { ly: 'く', ly2: 'strength', ly3: 'る' }], [65, 48, { ly: 'はる', ly2: 'through', ly3: 'ふゆ' }],
          [70, 24, { ly: 'の' }], [72, 24], [74, 24], [72, 24], [70, 48, { ly: 'そ', ly2: 'spring', ly3: 'よ' }], [67, 48, { ly: 'ら', ly2: 'time', ly3: 'る' }],
          [53, 48, { ly: 'ひくーい', ly2: 'low', ly3: 'ひ' }], [55, 48, { ly: 'お', ly2: 'notes', ly3: 'く' }], [56, 48, { ly: 'と', ly2: 'be', ly3: 'い' }], [58, 48, { ly: 'も', ly2: 'low', ly3: 'ね' }],
          [89, 48, { ly: 'たかーい', ly2: 'high', art: ['acc'] }], [91, 48, { ly: 'お', ly2: 'notes', art: ['ten'] }], [86, 48, { ly: 'と', ly2: 'a', art: ['stac'] }], [82, 48, { ly: 'も', ly2: 'bove' }],
          [77, 144, { ly: 'あー', ly2: 'Ah', ly3: 'うー' }], [75, 48, { ly: 'あ' }],
          [74, 96 + 96, { ly: 'る', ly2: 'end', art: ['ferm'] }],
          [70, 24, { ly: 'ス' }], [70, 24, { ly: 'ト' }], [70, 24, { ly: 'ラ' }], [70, 24, { ly: 'イ' }], [72, 24, { ly: 'ク' }], [72, 24, { ly: 'スルー' }], [74, 24, { ly: 'ザ' }], [74, 24, { ly: 'ワールド' }],
          [77, 72, { ly: 'きょう' }], [75, 24, { ly: 'も' }], [74, 48, { ly: 'げん' }], [72, 48, { ly: 'き' }],
          [70, 192, { ly: 'だ', art: ['ferm'] }]]) },
      { type: 'chord', name: 'コード', inst: 'piano', pattern: 'whole', chords: [null, { r: 10, q: 'M7' }, { r: 7, q: 'm7' }, { r: 3, q: 'M7' }, { r: 5, q: '7' }, { r: 10, q: 'M' }, { r: 10, q: 'sus4' }, { r: 0, q: 'm7' }, { r: 5, q: '7' }, { r: 10, q: 'M' }] },
    ] },

  // 3. ピアノ：大譜表、2声、和音のアーティキュレーション、ペダル、アルペジオ、オッターヴァ、段の間の強弱
  piano: { v: 2, title: 'いじわる3：ピアノ', bpm: 72, bars: 8, meter: [3, 4], key: 8, scale: 'major',
    tracks: [
      { type: 'melody', id: 'rh', name: '右手', inst: 'piano', range: 'all',
        dyn: [{ t: 0, v: 'p' }, { t: 144 * 2, v: 'mf' }, { t: 144 * 4, v: 'ff' }, { t: 144 * 6, v: 'pp' }],
        hairpins: [{ s: 48, e: 144 * 2 - 12, type: 'cresc' }, { s: 144 * 5, e: 144 * 6 - 12, type: 'dim' }],
        slurs: [{ s: 0, e: 120 }, { s: 144, e: 144 + 96 }, { s: 144 * 2, e: 144 * 3 + 96 }, { s: 144 * 6, e: 144 * 7 }],
        ottava: [{ s: 144 * 4, e: 144 * 5 + 96, k: 1 }], pedals: [{ s: 0, e: 132 }, { s: 144, e: 276 }, { s: 288, e: 144 * 4 - 12 }, { s: 144 * 6, e: 144 * 8 - 12 }],
        notes: [
          ...seq(0, [[[68, 72, 75], 48, A('arp')], [80, 24, A('stac')], [79, 24, A('stac')], [77, 24, A('stac')], [75, 24, A('stac')]]),
          ...seq(144, [[[72, 73], 48, A('acc')], [[75, 77, 80], 48, A('ten')], [[80, 84, 87], 48, A('marc')]]),
          // 2声：上の声と下の声、どちらにもスラーとアーティキュレーション
          ...seq(288, [[84, 72, A('ten')], [82, 24], [80, 48, A('stac')], [79, 48, A('acc')], [80, 96, A('ferm')]]),
          ...seq(288, [[72, 48, { v: 2, art: ['stac'] }], [70, 48, { v: 2, art: ['stac'] }], [68, 48, { v: 2, art: ['ten'] }], [67, 144, { v: 2 }]]),
          ...seq(144 * 4, [[[92, 96, 99], 48, A('marc')], [104, 24, A('stac')], [103, 24], [101, 24], [99, 24, A('acc')], [[96, 99, 104], 96, A('ferm')], [null, 48]]),
          ...seq(144 * 6, [[75, 16], [77, 16], [80, 16], [84, 16], [87, 16], [92, 16], [[80, 84, 87, 92], 48, A('arp', 'ten')], [[68, 72, 75, 80], 144, A('ferm')]]),
        ] },
      { type: 'melody', id: 'lh', name: '左手', inst: 'piano', range: 'all',
        slurs: [{ s: 0, e: 96 }, { s: 144 * 4, e: 144 * 4 + 120 }],
        notes: [
          ...seq(0, [[44, 48, A('ten')], [[51, 56, 60], 48, A('stac')], [[51, 56, 60], 48, A('stac')], [37, 48, A('acc')], [[49, 53, 56], 96], [32, 24], [39, 24], [44, 24], [48, 24], [51, 24], [56, 24], [27, 144, A('ferm')]]),
          ...seq(144 * 4, [[32, 24, A('stac')], [44, 24, A('stac')], [51, 24, A('stac')], [56, 24, A('stac')], [60, 24, A('acc')], [63, 24], [[44, 51, 56], 96, A('marc')], [null, 48], [[32, 44], 144, A('arp')], [[20, 32], 144, A('ferm')]]),
        ] },
    ] },

  // 4. ギター：五線＋TAB、和音、スラー、アーティキュレーション、歌詞、コード
  tab: { v: 2, title: 'いじわる4：ギターとTAB', bpm: 96, bars: 8, meter: [4, 4], key: 9, scale: 'major', score: { tab: { g: 'guitar', bs: 'bass' } },
    tracks: [
      { type: 'melody', id: 'g', name: 'ギター', inst: 'guitar', range: 'all',
        dyn: [{ t: 0, v: 'mf' }, { t: B * 4, v: 'f' }], hairpins: [{ s: B * 2, e: B * 4 - 12, type: 'cresc' }],
        slurs: [{ s: 0, e: 72 }, { s: B, e: B + 168 }, { s: B * 4, e: B * 4 + 36 }, { s: B * 4 + 48, e: B * 4 + 84 }, { s: B * 6, e: B * 7 }],
        notes: [
          ...seq(0, [[57, 24, { ly: 'ひ' }], [61, 24, { ly: 'い' }], [64, 24, { ly: 'て' }], [69, 24, { ly: 'み' }], [[57, 64, 69, 73], 48, { art: ['arp'], ly: 'よう' }], [[57, 64, 69, 73], 48, A('stac')]]),
          ...seq(B, [[76, 24, A('stac')], [78, 24], [80, 24, A('acc')], [81, 24], [83, 24, A('ten')], [85, 24], [88, 24, A('marc')], [93, 24, A('ferm')]]),
          ...seq(B * 2, [[[40, 47, 52, 56, 59, 64], 96, A('arp', 'acc')], [[45, 52, 57, 61, 64], 48, A('stac')], [[45, 52, 57, 61, 64], 48, A('stac')]]),
          ...seq(B * 3, [[64, 12], [66, 12], [68, 12], [69, 12], [71, 12], [73, 12], [75, 12], [76, 12], [78, 16], [76, 16], [73, 16], [69, 48, A('ferm')]]),
          ...seq(B * 4, [[69, 12, A('acc')], [71, 12], [73, 12], [71, 12], [73, 12, A('acc')], [74, 12], [76, 12], [74, 12], [[57, 61, 64], 48, A('ten')], [[59, 62, 66], 48, A('ten')]]),
          ...seq(B * 5, [[81, 48, { fg: '1' }], [83, 48, { fg: '3' }], [85, 48, { fg: '4', art: ['stac'] }], [86, 48, { fg: '2', art: ['acc'] }]]),
          ...seq(B * 6, [[[45, 57], 96, A('ten')], [[40, 52], 96, A('acc')], [[45, 52, 57, 61, 64, 69], 192, A('arp', 'ferm')]]),
        ] },
      { type: 'melody', id: 'bs', name: 'ベース', inst: 'ebass', range: 'bass',
        slurs: [{ s: B * 2, e: B * 2 + 144 }],
        notes: seq(0, [[33, 48, A('stac')], [33, 24], [40, 24], [45, 48, A('acc')], [40, 48], [28, 72, A('ten')], [35, 24], [40, 96],
          [33, 48], [35, 48], [37, 48], [40, 48], [45, 24, A('stac')], [45, 24, A('stac')], [44, 24, A('stac')], [44, 24, A('stac')], [42, 48, A('marc')], [40, 48],
          [33, 192], [28, 96], [35, 96], [33, 192], [33, 192, A('ferm')]]) },
      { type: 'chord', name: 'コード', inst: 'guitar', pattern: 'strum', chords: [{ r: 9, q: 'M' }, { r: 9, q: 'M7' }, { r: 4, q: '7' }, { r: 9, q: 'M' }, { r: 2, q: 'M' }, { r: 9, q: 'M' }, { r: 4, q: 'sus4' }, { r: 9, q: 'M' }] },
    ] },

  // 5. オーケストラ：木管・金管・打楽器・弦。全員に記号
  orch: { v: 2, title: 'いじわる5：フルスコア', bpm: 132, bars: 8, meter: [4, 4], key: 2, scale: 'major', rehearsal: { 0: 'A', 4: 'B' }, tempos: { 4: 96 }, score: { orch: true, ordered: true },
    tracks: (() => {
      const mk = (id, name, inst, base, x = {}) => ({ type: 'melody', id, name, inst, range: 'all', ...x,
        dyn: [{ t: 0, v: 'ff' }, { t: B * 2, v: 'p' }, { t: B * 4, v: 'mf' }, { t: B * 6, v: 'fff' }],
        hairpins: [{ s: B * 2 + 48, e: B * 4 - 12, type: 'cresc' }, { s: B * 6, e: B * 7 - 12, type: 'dim' }],
        slurs: [{ s: B, e: B + 168 }, { s: B * 2, e: B * 3 + 96 }, { s: B * 5, e: B * 5 + 144 }],
        notes: [
          ...seq(0, [[base + 2, 48, A('marc')], [base + 6, 48, A('marc')], [base + 9, 24, A('stac')], [base + 9, 24, A('stac')], [base + 14, 48, A('acc')]]),
          ...seq(B, [[base + 14, 24], [base + 13, 24], [base + 11, 24], [base + 9, 24], [base + 7, 24, A('stac')], [base + 6, 24, A('stac')], [base + 4, 24, A('stac')], [base + 2, 24, A('stac')]]),
          ...seq(B * 2, [[base + 2, 96, A('ten')], [base + 4, 96, A('ten')], [base + 6, 144, A('tr')], [base + 7, 48]]),
          ...seq(B * 4, [[base + 9, 12], [base + 11, 12], [base + 13, 12], [base + 14, 12], [base + 16, 48, A('acc')], [base + 14, 32, A('stac')], [base + 11, 32, A('stac')], [base + 9, 32, A('stac')]]),
          ...seq(B * 5, [[base + 6, 48], [base + 7, 48], [base + 9, 48], [base + 11, 48, A('ferm')]]),
          ...seq(B * 6, [[base + 14, 192 + 96, A('acc')], [null, 48], [base + 2, 48, A('marc', 'stac')]]),
        ] });
      return [
        mk('fl', 'フルート', 'flute', 72, { texts: [{ t: 0, x: 'Allegro con brio' }, { t: B * 4, x: 'Meno mosso' }] }), mk('ob', 'オーボエ', 'oboe', 65), mk('cl', 'クラリネット', 'clarinet', 60), mk('fg', 'ファゴット', 'bassoon', 41),
        mk('hn', 'ホルン', 'horn', 53), mk('tp', 'トランペット', 'trumpet', 62), mk('tb', 'トロンボーン', 'trombone', 46),
        { type: 'melody', id: 'tm', name: 'ティンパニ', inst: 'timpani', range: 'bass', dyn: [{ t: 0, v: 'ff' }], trills: [{ s: B * 6, e: B * 7 + 96 }], notes: seq(0, [[38, 48, A('acc')], [45, 48, A('acc')], [38, 24], [38, 24], [45, 48, A('marc')], [null, B * 5], [38, 192 + 96, A('tr')], [null, 48], [38, 48, A('marc')]]) },
        { type: 'drum', name: 'だがっき', kit: 'drums', grid: { crash: { 0: 2, [B * 4]: 2, [B * 7 + 144]: 2 }, snare: { 48: 1, 144: 1, 168: 1, [B + 48]: 2, [B + 144]: 2, [B * 4 + 48]: 1, [B * 4 + 144]: 1, [B * 4 + 156]: 1, [B * 4 + 168]: 1, [B * 4 + 180]: 1 }, kick: { 0: 2, 96: 1, [B]: 2, [B + 96]: 1, [B * 4]: 2, [B * 4 + 96]: 1 } } },
        mk('v1', 'バイオリン Ⅰ', 'violin', 74), mk('v2', 'バイオリン Ⅱ', 'violin', 67), mk('va', 'ビオラ', 'viola', 58), mk('vc', 'チェロ', 'cello', 43), mk('cb', 'コントラバス', 'contrabass', 31),
      ];
    })() },

  // 6. 変わった拍子・調・音部記号の変更・6連符・装飾音のかたまり・2声の歌
  odd: { v: 2, title: 'いじわる6：拍子と調がどんどん変わる', bpm: 110, bars: 8, meter: [5, 8], key: 6, scale: 'major', meters: { 2: [7, 8], 4: [3, 4], 6: [6, 8] }, keys: { 3: { key: 1, minor: false, fl: 1 }, 6: { key: 0, minor: false } },
    tracks: [
      { type: 'melody', id: 'o', name: 'クラリネット', inst: 'clarinet', range: 'all', clefChg: { 5: 'bass', 7: 'treble' },
        dyn: [{ t: 0, v: 'mp' }, { t: 240, v: 'sf' }, { t: 240 + 336, v: 'p' }],
        slurs: [{ s: 0, e: 96 }, { s: 120, e: 216 }, { s: 240, e: 240 + 144 }, { s: 240 + 336 * 2, e: 240 + 336 * 2 + 96 }],
        notes: [
          ...seq(0, [[66, 24, A('stac')], [68, 24], [70, 24, A('acc')], [71, 24], [73, 24, A('ten')], [75, 36], [73, 12], [71, 24], [70, 24, A('stac')], [68, 24, A('stac')]]),
          ...seq(240, [[78, 24, { gr: [73, 75, 77] }], [80, 24], [82, 24, A('acc')], [83, 48, A('tr')], [85, 24], [87, 24, A('stac')], [90, 24, A('ferm')],
            [61, 24], [63, 24, A('stac')], [65, 24, A('stac')], [66, 48, A('ten')], [68, 24], [70, 24], [72, 24, A('marc')]]),
          ...seq(240 + 336 * 2, [[73, 8, { t6: 1 }], [75, 8, { t6: 1 }], [77, 8, { t6: 1 }], [78, 8, { t6: 1 }], [80, 8, { t6: 1 }], [82, 8, { t6: 1 }], [85, 48, A('acc')], [89, 48, A('ferm')],
            [48, 48, A('stac')], [44, 48, A('ten')], [41, 48, A('marc')],
            [60, 72, A('acc')], [64, 24], [67, 24], [72, 24], [76, 144, A('ferm')]]),
        ] },
    ] },
};

// 7. ピアノ1トラックの大譜表（右手・左手・2声）＋歌＋コード2つ/小節＋指番号＋長いことば
module.exports.grand = { v: 2, title: 'いじわる7：歌とピアノ（大譜表）', bpm: 66, bars: 6, meter: [4, 4], key: 5, scale: 'major', rehearsal: { 0: 'Intro', 2: 'A' },
  tracks: [
    { type: 'melody', id: 'vo', name: 'うた', inst: 'flute', range: 'all',
      dyn: [{ t: B * 2, v: 'mp' }, { t: B * 4, v: 'f' }], hairpins: [{ s: B * 3, e: B * 4 - 12, type: 'cresc' }, { s: B * 5, e: B * 6 - 24, type: 'dim' }],
      slurs: [{ s: B * 2 + 96, e: B * 2 + 168 }, { s: B * 4, e: B * 4 + 72 }], texts: [{ t: B * 2, x: 'with deep feeling, molto espressivo' }],
      notes: seq(B * 2, [[65, 48, { ly: 'Twin', ly2: 'きら' }], [65, 48, { ly: 'kle,', ly2: 'きら' }], [72, 24, { ly: 'twin' }], [74, 24], [72, 24], [70, 24, { ly: 'kle' }],
        [69, 72, { ly: 'lit', ly2: 'ひ', art: ['ten'] }], [67, 24, { ly: 'tle', ly2: 'か' }], [65, 96, { ly: 'star,', ly2: 'る', art: ['ferm'] }],
        [77, 24, { ly: 'How', art: ['acc'] }], [79, 24], [81, 24], [82, 24, { ly: 'I' }], [84, 48, { ly: 'won', art: ['marc'] }], [86, 48, { ly: 'der', art: ['stac'] }],
        [84, 144, { ly: 'what', art: ['tr'] }], [77, 48, { ly: 'you' }]]) },
    { type: 'melody', id: 'pf', name: 'ピアノ', inst: 'piano', range: 'all',
      dyn: [{ t: 0, v: 'pp' }, { t: B * 4, v: 'mf' }], hairpins: [{ s: 48, e: B * 2 - 12, type: 'cresc' }], pedals: [{ s: 0, e: B - 12 }, { s: B, e: B * 2 - 12 }, { s: B * 2, e: B * 3 - 12 }, { s: B * 4, e: B * 6 - 12 }],
      slurs: [{ s: 0, e: 168 }, { s: B, e: B + 144 }],
      notes: [
        ...seq(0, [[77, 24, { fg: '5' }], [72, 24, { fg: '2' }], [69, 24, { fg: '1' }], [72, 24, { fg: '2' }], [77, 24, { fg: '5', art: ['ten'] }], [72, 24], [69, 24], [72, 24],
          [[70, 74, 77], 96, { art: ['arp'], fg: '135' }], [[69, 72, 77], 96, { art: ['ferm'] }]]),
        ...seq(B * 2, [[[65, 69], 96], [[64, 67], 96], [[65, 69, 72], 192], [[69, 72, 77], 48, A('stac')], [[69, 72, 77], 48, A('stac')], [[70, 74, 79], 96, A('acc')], [[69, 72, 77], 192, A('ferm')]]),
        ...seq(0, [[41, 96, { st: 1 }], [48, 96, { st: 1 }], [[34, 46], 96, { st: 1, art: ['ten'] }], [[36, 48], 96, { st: 1 }],
          [41, 24, { st: 1, art: ['stac'] }], [48, 24, { st: 1 }], [53, 24, { st: 1 }], [57, 24, { st: 1 }], [36, 24, { st: 1, art: ['stac'] }], [48, 24, { st: 1 }], [52, 24, { st: 1 }], [55, 24, { st: 1 }],
          [[29, 41], 192, { st: 1 }], [34, 48, { st: 1, art: ['acc'] }], [46, 48, { st: 1 }], [36, 48, { st: 1, art: ['acc'] }], [48, 48, { st: 1 }], [[29, 41], 192, { st: 1, art: ['ferm'] }]]),
      ] },
    { type: 'chord', name: 'コード', inst: 'piano', pattern: 'whole', chords: [{ r: 5, q: 'M7' }, { r: 10, q: 'M7', h: { r: 0, q: '7' } }, { r: 5, q: 'M', h: { r: 0, q: 'sus4' } }, { r: 5, q: 'M7' }, { r: 2, q: 'm7', h: { r: 0, q: '7' } }, { r: 5, q: 'M' }] },
  ] };

// 8. 「離れすぎ」をさがす：1か所だけ極端に低い（高い）音があっても、ほかの小節の強弱記号は音の近くにあるか
module.exports.far = { v: 2, title: 'いじわる8：1か所だけ極端な音', bpm: 90, bars: 8, meter: [4, 4], key: 0, scale: 'major',
  tracks: [
    { type: 'melody', id: 'f', name: 'フルート', inst: 'flute', range: 'all',
      dyn: [{ t: 0, v: 'p' }, { t: B, v: 'ff' }, { t: B * 2, v: 'mp' }, { t: B * 4, v: 'f' }, { t: B * 5, v: 'sfz' }, { t: B * 6, v: 'pp' }, { t: B * 7 + 96, v: 'fff' }],
      hairpins: [{ s: B * 2 + 48, e: B * 4 - 12, type: 'cresc' }, { s: B * 6 + 48, e: B * 7 + 84, type: 'cresc' }],
      slurs: [{ s: B * 4, e: B * 4 + 144 }],
      notes: [
        ...seq(0, [[72, 48], [74, 48], [76, 48], [77, 48]]),
        ...seq(B, [[48, 48, A('stac')], [45, 48, A('acc')], [43, 96, A('ferm')]]),
        ...seq(B * 2, [[79, 48], [77, 48], [76, 48], [74, 48], [72, 24], [74, 24], [76, 24], [77, 24], [79, 96]]),
        ...seq(B * 4, [[64, 48], [62, 48], [60, 48], [57, 48]]),
        ...seq(B * 5, [[84, 96], [52, 24, A('stac')], [50, 24, A('stac')], [48, 48]]),
        ...seq(B * 6, [[67, 48], [69, 48], [71, 48], [72, 48], [74, 48], [76, 48], [41, 96, A('marc')]]),
      ] },
    { type: 'melody', id: 'v', name: 'うた', inst: 'flute', range: 'all',
      dyn: [{ t: 0, v: 'mp' }, { t: B, v: 'ff' }, { t: B * 2, v: 'p' }, { t: B * 4, v: 'mf' }, { t: B * 6, v: 'f' }],
      hairpins: [{ s: B * 2 + 48, e: B * 4 - 12, type: 'cresc' }, { s: B * 4 + 48, e: B * 6 - 12, type: 'dim' }],
      texts: [{ t: B * 2, x: 'dolce' }],
      notes: [
        ...seq(0, [[64, 48, { ly: 'そ' }], [65, 48, { ly: 'ら' }], [67, 48, { ly: 'の' }], [69, 48, { ly: 'う' }]]),
        ...seq(B, [[96, 96, { ly: 'え', art: ['ferm'] }], [93, 48, { ly: 'ま' }], [91, 48, { ly: 'で' }]]),
        ...seq(B * 2, [[60, 48, { ly: 'ひ' }], [62, 48, { ly: 'く' }], [64, 48, { ly: 'い' }], [62, 48, { ly: 'と' }], [60, 96, { ly: 'こ' }], [59, 96, { ly: 'ろ' }]]),
        ...seq(B * 4, [[72, 48, { ly: 'ふ' }], [74, 48, { ly: 'つ' }], [76, 48, { ly: 'う' }], [77, 48, { ly: 'の' }], [79, 24, { ly: 'た' }], [81, 24], [83, 24], [84, 24], [88, 96, { ly: 'か' }]]),
        ...seq(B * 6, [[67, 96, { ly: 'さ' }], [65, 96, { ly: 'で' }], [64, 192, { ly: 'す' }]]),
      ] },
  ] };

// 9. 「離れすぎ」その2：速さのことば・音の上のことば・段の間（上の段の低い音と、下の段の高い音が、別の小節にある）
module.exports.far2 = { v: 2, title: 'いじわる9：ことばと段の間', bpm: 120, bars: 8, meter: [4, 4], key: 0, scale: 'major',
  tempos: { 4: 72 }, tempoWords: { 0: 'Allegro', 2: 'poco rit.', 4: 'Andante', 6: 'a tempo' }, rehearsal: { 4: 'B' },
  tracks: [
    { type: 'melody', id: 'a', name: 'フルート', inst: 'flute', range: 'all',
      texts: [{ t: 0, x: 'dolce' }, { t: B * 3, x: 'espressivo' }, { t: B * 5, x: 'leggiero' }, { t: B * 7, x: 'morendo' }],
      notes: [
        ...seq(0, [[72, 48], [74, 48], [76, 48], [77, 48]]),
        ...seq(B, [[98, 96], [100, 96]]),
        ...seq(B * 2, [[72, 96], [71, 96], [69, 48], [67, 48], [65, 48], [64, 48]]),
        ...seq(B * 4, [[67, 96], [69, 96], [45, 96], [43, 96]]),
        ...seq(B * 6, [[72, 192], [72, 192]]),
      ] },
    { type: 'melody', id: 'b', name: 'クラリネット', inst: 'clarinet', range: 'all',
      texts: [{ t: B, x: 'cantabile' }, { t: B * 6, x: 'sotto voce' }],
      notes: [
        ...seq(0, [[64, 96], [65, 96], [67, 96], [69, 96]]),
        ...seq(B * 2, [[96, 96], [98, 96]]),
        ...seq(B * 3, [[64, 192], [64, 192], [62, 192], [60, 192], [48, 192]]),
      ] },
    { type: 'melody', id: 'c', name: 'チェロ', inst: 'cello', range: 'bass',
      notes: [
        ...seq(0, [[48, 192], [47, 192], [45, 192], [43, 192], [48, 192], [50, 192], [76, 96], [79, 96], [48, 192]]),
      ] },
  ] };

// 10. テノール記号（ハ音記号が第4線）・長い速さのことば・長いパート名と大譜表
module.exports.misc = { v: 2, title: 'いじわる10：テノール記号・長いことば・長い名前', bpm: 80, bars: 6, meter: [4, 4], key: 2, scale: 'major',
  tempoText: 'Andantino grazioso, ma non troppo', tempos: { 2: 132, 4: 60 }, tempoWords: { 2: 'Più mosso e con brio', 4: 'Tempo primo, molto tranquillo e sostenuto' },
  score: { clefs: { pf: 'grand', pf2: 'grand' } },
  tracks: [
    { type: 'melody', id: 'vc', name: 'チェロ', inst: 'cello', range: 'tenor', clef: 'tenor',
      notes: seq(0, [[60, 48], [62, 48], [64, 48], [66, 48], [67, 96], [69, 96], [57, 48], [59, 48], [60, 48], [62, 48], [50, 96], [74, 96], [60, 192], [60, 192]]) },
    { type: 'melody', id: 'tb', name: 'トロンボーン', inst: 'trombone', range: 'tenor', clef: 'bass', clefChg: { 2: 'tenor', 4: 'bass' },
      notes: seq(0, [[48, 96], [50, 96], [52, 96], [54, 96], [60, 48], [62, 48], [64, 48], [66, 48], [67, 192], [48, 192], [50, 192]]) },
    { type: 'melody', id: 'pf', name: 'ピアノ伴奏（右手と左手）', inst: 'piano', range: 'all',
      notes: [...seq(0, [[[62, 66, 69], 192], [[62, 67, 71], 192], [[61, 64, 69], 192], [[62, 66, 69], 192], [[62, 67, 71], 192], [[62, 66, 69], 192]]),
        ...seq(0, [[38, 192, { st: 1 }], [43, 192, { st: 1 }], [45, 192, { st: 1 }], [38, 192, { st: 1 }], [43, 192, { st: 1 }], [38, 192, { st: 1 }]])] },
    { type: 'melody', id: 'pf2', name: 'Piano 2 (accompaniment)', inst: 'piano', range: 'all',
      dyn: [{ t: 0, v: 'mf' }], pedals: [{ s: 0, e: B * 2 - 12 }],
      // 右手にとても低い音・左手にとても高い音：2つの五線の間が広がり、波かっこが太くなる（パート名に重ならないか）
      notes: [...seq(0, [[74, 192], [40, 192], [73, 192], [74, 192], [74, 192], [74, 192]]), ...seq(0, [[50, 192, { st: 1 }], [50, 192, { st: 1 }], [84, 192, { st: 1 }], [50, 192, { st: 1 }], [50, 192, { st: 1 }], [50, 192, { st: 1 }]])] },
  ] };

// 11. 16分音符がびっしり（6/4 拍子・1小節に24こ）：1段に1小節だけにならないか
module.exports.dense = { v: 2, title: 'いじわる11：16分音符がびっしり', bpm: 60, bars: 8, meter: [6, 4], key: 7, scale: 'major',
  score: { clefs: { p1: 'grand' } },
  tracks: [
    { type: 'melody', id: 'vc', name: 'チェロ', inst: 'cello', range: 'tenor', clef: 'tenor',
      notes: seq(0, Array.from({ length: 8 }, (_, b) => [[67 - (b % 3), 192], [62, 96]]).flat()) },
    { type: 'melody', id: 'p1', name: 'ピアノ', inst: 'piano', range: 'all',
      notes: [...seq(0, Array.from({ length: 8 * 24 }, (_, i) => [[62, 67, 71, 67][i % 4] + (Math.floor(i / 24) % 2 ? 2 : 0), 12])),
        ...seq(0, Array.from({ length: 8 * 12 }, (_, i) => [[43, 50, 55, 50, 47, 50][i % 6], 24, { st: 1 }]))] },
  ] };

// 12. いろいろな位置のハ音記号：ソプラノ（第1線）・メゾソプラノ（第2線）・アルト・テノール・バリトン（第5線）。どの段も、まん中のド（60）から
const cRow = (id, name, clef, key) => ({ type: 'melody', id, name, inst: 'recorder', range: 'all', clef, clefChg: { 2: clef === 'c1' ? 'c5' : 'c1', 3: clef },
  notes: seq(0, [[60, 48], [62, 48], [64, 48], [65, 48], [67, 48], [69, 48], [71, 48], [72, 48], [60, 96], [60, 96], [60, 192]]) });
module.exports.cclef = { v: 2, title: 'いじわる12：いろいろなハ音記号', bpm: 90, bars: 4, meter: [4, 4], key: 9, scale: 'major', keys: { 3: { key: 8, minor: false, fl: 1 } },
  tracks: [cRow('s', 'ソプラノ記号', 'c1'), cRow('m', 'メゾソプラノ記号', 'c2'), cRow('a', 'アルト記号', 'alto'), cRow('t', 'テノール記号', 'tenor'), cRow('b', 'バリトン記号', 'c5')] };
// 13. 白鳥ふう：チェロ＋ピアノ2台。下の段の長いスラー（段をまたぐ）とペダルが、かさならないこと。大譜表の段の間が広すぎないこと
{
  const B = 288, rep = (n, f) => Array.from({ length: n }, (_, i) => f(i)).flat();
  module.exports.swan = { v: 2, title: 'いじわる13：白鳥ふう（ペダルとスラー）', bpm: 60, bars: 8, meter: [6, 4], key: 7, scale: 'major',
    tracks: [
      { type: 'melody', id: 'vc', name: 'チェロ', inst: 'cello', range: 'all', dyn: [{ t: 0, v: 'p' }], slurs: [{ s: 0, e: 144 }, { s: B, e: B + 240 }],
        notes: rep(8, (b) => seq(b * B, [[67 - (b % 3), 144], [59, 48], [60, 48], [62, 48]])) },
      { type: 'melody', id: 'p1', name: 'ピアノ1', inst: 'piano', range: 'all', dyn: [{ t: 0, v: 'pp' }],
        notes: rep(8, (b) => [...seq(b * B, rep(6, () => [[62, 12], [67, 12], [71, 12], [67, 12]])), ...seq(b * B, rep(3, () => [[43, 24], [50, 24], [55, 24], [50, 24]]))]) },
      { type: 'melody', id: 'p2', name: 'ピアノ2', inst: 'piano', range: 'all', dyn: [{ t: 0, v: 'pp' }],
        slurs: [{ s: 0, e: B * 3 + 144 }, { s: B * 4, e: B * 4 + 144 }, { s: B * 5, e: B * 7 + 144 }],
        pedals: rep(8, (b) => [{ s: b * B, e: b * B + 132 }, { s: b * B + 144, e: b * B + 276 }]),
        notes: rep(8, (b) => [...seq(b * B, [[[66, 69, 73, 76], 48], [null, 96], [[69, 72, 76, 79], 48], [null, 96]]), ...seq(b * B, [[b === 2 ? 52 : b === 6 ? 38 : 43, 144], [b === 5 ? 36 : 43, 144]])]) },
    ] };
}
// 14. ドラム：オープンハイハット（×の上に○）・そのあとのクローズ（＋）
module.exports.drum = { v: 2, title: 'いじわる14：ドラム（オープンハイハット）', bpm: 100, bars: 2, meter: [4, 4], key: 0, scale: 'major',
  tracks: [{ type: 'drum', name: 'ドラム', kit: 'drums', grid: {
    hihat: { 0: 1, 24: 1, 48: 1, 96: 1, 120: 1, 144: 1, 192: 1, 216: 1, 240: 1, 264: 1, 312: 1, 336: 1 }, ohat: { 72: 1, 168: 1, 288: 1, 360: 1 },
    snare: { 48: 2, 144: 2, 240: 2, 336: 2 }, kick: { 0: 2, 96: 2, 120: 1, 192: 2, 288: 2 }, crash: { 0: 1 } } }] };
