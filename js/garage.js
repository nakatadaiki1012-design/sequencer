/* ============================================================
   らくらく曲づくりの道具（GarageBand のような機能）
   1. ループ素材の箱：短いフレーズをえらんで、曲に入れる（曲の速さ・調・コードに自動で合う）
   2. おまかせドラマー：ジャンルとはげしさをえらぶと、曲の長さぶんのドラムを自動でたたく
   ============================================================ */
const GB_STEP = 12; // 16分音符
const gbIsMinor = () => (typeof isMinor === 'function' ? isMinor() : false);
/* ---------- コードを知る ----------
   1. コード伴奏のトラックにコードが入っている小節は、それを使う
   2. 入っていない小節は、ほかのパート（メロディ・ピアノ・ベースなど）の音から考える
      ・その小節で鳴っている音（長い音・拍の頭の音ほど大事）がいちばん多く入るコード
      ・低い音（ベースや左手）は「ルート」の手がかり。コードの3度・5度が低い音なら「C/E」のようにベース音にする
      ・前半と後半で音がはっきりちがえば、1小節に2つのコード
   3. 音もない小節は、前の小節のコードをつづける。それもなければ、曲の調の主和音 */
const GB_INF_Q = ['M', 'm', '7', 'm7', 'M7', 'dim', 'sus4'];
function gbInferSources() { return song.tracks.filter((t) => t.type === 'melody' && !t.gbBand && !t.mute && t.notes && t.notes.length); }
function gbInferBars() {
  const src = gbInferSources();
  const out = new Array(song.bars).fill(null);
  if (!src.length) return out;
  const byBar = Array.from({ length: song.bars }, () => []);
  src.forEach((t, ti) => { for (const n of t.notes) { const b0 = barOf(Math.max(0, n.s)), b1 = barOf(Math.min(totalTicks() - 1, n.s + n.l - 1)); for (let b = b0; b <= b1 && b < song.bars; b++) if (b >= 0) byBar[b].push([n, ti]); } });
  // その時間の、音の重み（12の音ごと）と、低い音の重み
  const weigh = (b, a, z) => {
    const w = new Array(12).fill(0), bw = new Array(12).fill(0);
    let any = 0, low = 0;
    const bt = beatAt(b);
    // いちばん低い音（ソ3より下）をさがすために、はじまりの順にならべる
    const ns = byBar[b].filter(([n]) => n.s < z && n.s + n.l > a);
    for (const [n] of ns) {
      const d = (Math.min(n.s + n.l, z) - Math.max(n.s, a)) / 48;
      let v = d;
      if (n.s >= a && (n.s - a) % bt === 0) v += 0.4;
      if (n.s === a) v += 0.4;
      const pc = ((n.p % 12) + 12) % 12;
      w[pc] += v; any += v;
      if (n.p < 55) {
        // 同じ時にもっと低い音があれば、ベースではない
        const under = ns.some(([m]) => m !== n && m.p < n.p && m.s <= n.s && m.s + m.l > n.s);
        if (!under) { bw[pc] += v + (n.s === a ? 1 : 0); low += v + (n.s === a ? 1 : 0); }
      }
    }
    return { w, bw, any, low };
  };
  const dia = (b) => (typeof diatonic === 'function' ? diatonic(b) : []);
  const pick = (b, a, z, prev, last) => {
    const { w, bw, any, low } = weigh(b, a, z);
    if (!any) return null;
    const dl = dia(b);
    const kinds = w.filter((x) => x > 0).length;
    let best = null, bs = -1e9;
    for (let r = 0; r < 12; r++) for (const q of GB_INF_Q) {
      const iv = CHORD_Q[q].iv, tones = new Set(iv.map((x) => (r + x) % 12));
      let sc = 0, hit = 0;
      for (let pc = 0; pc < 12; pc++) if (w[pc]) { if (tones.has(pc)) { sc += w[pc]; hit++; } else sc -= 0.55 * w[pc]; }
      sc /= any; // 0〜1 くらいにそろえる
      const d = dl.find((c) => c.r === r && c.q === q) || (q === 'm7' || q === 'M7' || q === '7' ? dl.find((c) => c.r === r && ((c.q === 'm') === (q === 'm7')) && c.q !== 'dim') : null);
      if (d) { sc += 0.22; if (/^Ⅰ/.test(d.deg)) sc += 0.08; else if (/^Ⅳ|^Ⅴ/.test(d.deg)) sc += 0.05; if (last && /^Ⅰ/.test(d.deg)) sc += 0.5; }
      else sc -= 0.12;
      if (q === 'dim' || q === 'sus4') sc -= 0.15;
      // 7th は、その音が鳴っているときだけ。音が少ないとき（メロディだけ）は三和音
      if (iv.length > 3) { const sev = (r + iv[3]) % 12; sc += w[sev] > 0 && hit === iv.length ? 0.04 : -0.25; }
      // 鳴っていない音が多いコードはへらす。和音が鳴っているのに、ルートが鳴っていないコードは、とくにへらす
      sc -= (iv.length - hit) * 0.06;
      if (kinds >= 3 && !w[r]) sc -= iv.length > 3 ? 0.3 : 0.05;
      if (low) sc += (bw[r] / low) * 0.6 + (iv.slice(1).some((x) => bw[(r + x) % 12] > 0) ? 0.05 : 0);
      if (prev && prev.r === r && prev.q === q) sc += 0.04;
      if (sc > bs) { bs = sc; best = { r, q }; }
    }
    // 低い音がルートでなく、コードの中のべつの音なら、ベース音にする（C/E など）
    if (best && low) {
      let top = 0; for (let pc = 1; pc < 12; pc++) if (bw[pc] > bw[top]) top = pc;
      if (top !== best.r && bw[top] / low > 0.6 && CHORD_Q[best.q].iv.some((x) => (best.r + x) % 12 === top)) best.on = top;
    }
    return best && { c: best, s: bs };
  };
  let prev = null, lastBar = 0;
  for (let b = 0; b < song.bars; b++) if (byBar[b].length) lastBar = b;
  for (let b = 0; b < song.bars; b++) {
    const a = barStart(b), z = barStart(b + 1);
    const W = pick(b, a, z, prev, b === lastBar);
    if (!W) continue;
    let c = W.c;
    const h = a + chordHalf(b);
    if (b !== lastBar && h > a && h < z) {
      const A = pick(b, a, h, prev, false), B = A && pick(b, h, z, A.c, false);
      const tn = (x) => new Set(CHORD_Q[x.q].iv.map((v) => (x.r + v) % 12));
      const shared = A && B ? [...tn(A.c)].filter((x) => tn(B.c).has(x)).length : 3;
      if (A && B && (A.c.r !== B.c.r || A.c.q !== B.c.q) && shared < 2 && (A.s + B.s) / 2 > W.s + 0.12) c = { ...A.c, h: B.c };
    }
    out[b] = c;
    prev = c.h || c;
  }
  return out;
}
// 小節ごとのコード（コード伴奏 → ほかのパートから考えたもの）。src＝'track'／'infer'
const gbChordMemo = { at: 0, song: null, list: null };
function gbChordBars(fresh) {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!fresh && gbChordMemo.song === song && gbChordMemo.list && gbChordMemo.list.length === song.bars && now - gbChordMemo.at < 250) return gbChordMemo.list;
  const ct = song.tracks.find((t) => t.type === 'chord' && t.chords && t.chords.some(Boolean));
  let inf = null;
  const list = [];
  for (let b = 0; b < song.bars; b++) {
    if (ct && ct.chords[b]) { list.push({ c: ct.chords[b], src: 'track' }); continue; }
    if (!inf) inf = gbInferBars();
    list.push(inf[b] ? { c: inf[b], src: 'infer' } : null);
  }
  Object.assign(gbChordMemo, { at: now, song, list });
  return list;
}
// その小節・その場所のコード
function gbChordAt(b, o) {
  if (b >= 0 && b < song.bars) {
    const list = gbChordBars();
    let bb = b;
    while (bb >= 0 && !list[bb]) bb--;
    if (bb >= 0) {
      const segs = chordSegs(list[bb].c, bb);
      let c = segs[0] && segs[0].c;
      if (bb === b) for (const s of segs) if (s.o <= o) c = s.c; else break;
      else if (segs.length) c = segs[segs.length - 1].c;
      if (c) return c;
    }
    // 曲のはじめに音がないとき：さいしょに出てくるコードを使う
    const nx = list.find(Boolean);
    if (nx) { const sg = chordSegs(nx.c, list.indexOf(nx)); if (sg[0]) return sg[0].c; }
  }
  return { r: ((song.key % 12) + 12) % 12, q: gbIsMinor() ? 'm' : 'M' };
}
// コードの根音からの半音（長調のかたちで書いたもの）を、そのコードに合わせる（短調なら3度を下げる、など）
function gbFit(semi, c) {
  const iv = (CHORD_Q[c.q] || CHORD_Q.M).iv;
  const o = Math.floor(semi / 12) * 12, s = ((semi % 12) + 12) % 12;
  if (s === 4 && !iv.includes(4)) return o + (iv.includes(3) ? 3 : iv.includes(5) ? 5 : iv.includes(2) ? 2 : 4);
  if (s === 7 && !iv.includes(7)) return o + (iv.includes(6) ? 6 : iv.includes(8) ? 8 : 7);
  if (s === 11 && !iv.includes(11)) return o + 10;
  if (s === 9 && iv.includes(3) && !iv.includes(9)) return o + 8 + (iv.includes(10) ? 2 : 0); // 短調の6度（m7 なら短7度へ）
  if (s === 2 && iv.includes(3) && iv.includes(6)) return o + 1;
  return semi;
}
const GB_MAJ = [0, 2, 4, 5, 7, 9, 11], GB_MIN = [0, 2, 3, 5, 7, 8, 10];
// 音階の何番目か（0＝主音、7＝1オクターブ上の主音）→ 半音
function gbDeg(d) { const sc = gbIsMinor() ? GB_MIN : GB_MAJ; return Math.floor(d / 7) * 12 + sc[((d % 7) + 7) % 7]; }

/* ---------- ループ素材 ----------
   ドラム：g = { 楽器: '16文字×小節'（x＝ふつう、X＝強く、.＝なし） }
   音の高さのあるもの：n = [[はじまり(16分), 長さ(16分), 高さ, 強さ]]
     follow＝'chord'：高さは、コードの根音からの半音（長調で書く。短いコードには自動で合わせる）
     follow＝'key'：高さは、曲の音階の何番目か（0＝ド、7＝上のド）
   base＝根音（主音）を置く、いちばん低い高さ */
const GB_CATS = [['drum', '🥁 ドラム'], ['bass', '🎸 ベース'], ['gtr', '🎸 ギター'], ['keys', '🎹 ピアノ・キーボード'], ['mel', '🎵 メロディ・シンセ']];
const GB_LOOPS = [
  // ドラム
  { id: 'd8', cat: 'drum', name: '8ビート（きほん）', bars: 1, g: { kick: 'X.......x.......', snare: '....X.......X...', hihat: 'X.x.X.x.X.x.X.x.' } },
  { id: 'd8b', cat: 'drum', name: '8ビート（ドドタン）', bars: 1, g: { kick: 'X.....x.x.......', snare: '....X.......X...', hihat: 'X.x.X.x.X.x.X.x.' } },
  { id: 'drock', cat: 'drum', name: 'ロック（力づよく）', bars: 2, g: { kick: 'X.....x.X.x.....X.....x.X.x...x.', snare: '....X.......X.......X.......X.x.', ohat: '................................', hihat: 'X.X.X.X.X.X.X.X.X.X.X.X.X.X.X.X.', crash: 'X...............................' } },
  { id: 'd16', cat: 'drum', name: '16ビート', bars: 1, g: { kick: 'X.....x...x.....', snare: '....X.......X...', hihat: 'XxxxXxxxXxxxXxxx' } },
  { id: 'd4', cat: 'drum', name: '4つ打ち（ダンス）', bars: 1, g: { kick: 'X...X...X...X...', snare: '....X.......X...', hihat: '..x...x...x...x.', ohat: '..X...X...X...X.' }, kit: 'drums' },
  { id: 'dedm', cat: 'drum', name: 'EDM', bars: 1, kit: 'edm', g: { kick808: 'X...X...X...X...', clapE: '....X.......X...', hihatE: 'x.x.x.x.x.x.x.x.', ohatE: '..X...X...X...X.' } },
  { id: 'dhip', cat: 'drum', name: 'ヒップホップ', bars: 2, g: { kick: 'X.......x.x.....X..x....x.......', snare: '....X.......X.......X.......X...', hihat: 'x.x.x.x.x.x.x.x.x.x.x.x.x.xxx.x.' } },
  { id: 'dfunk', cat: 'drum', name: 'ファンク', bars: 1, g: { kick: 'X..x..x...x..x..', snare: '....X..x.x..X..x', hihat: 'xxxxxxxxxxxxxxxx' } },
  { id: 'dbal', cat: 'drum', name: 'バラード（ゆったり）', bars: 1, g: { kick: 'X.........x.....', snare: '........X.......', hihat: 'x...x...x...x...' } },
  { id: 'dbossa', cat: 'drum', name: 'ボサノバ', bars: 2, g: { kick: 'X.....x.X.....x.X.....x.X.....x.', snare: 'x..x..x...x..x..x..x..x...x..x..', hihat: 'x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.' } },
  { id: 'dregg', cat: 'drum', name: 'レゲエ', bars: 1, g: { kick: '........X.......', snare: '........X.......', hihat: 'x.X.x.X.x.X.x.X.' } },
  { id: 'dmarch', cat: 'drum', name: 'マーチ', bars: 1, g: { kick: 'X.......X.......', snare: 'x.xxx.x.x.xxx.x.', crash: '................' } },
  { id: 'dfill', cat: 'drum', name: 'フィル（つなぎ）', bars: 1, g: { kick: 'X.......x.......', snare: '....X...xxxx....', tomH: '............xx..', tomL: '..............xx', hihat: 'X.x.X.x.........' } },
  { id: 'dwa', cat: 'drum', name: '和太鼓（ドンドコ）', bars: 1, kit: 'wa', g: { chodaiko: 'X...x.x.X...x.x.', shime: '..x...x...x.x.xx', kane: 'x.......x.......' } },
  { id: 'dperc', cat: 'drum', name: 'ラテンのパーカッション', bars: 1, kit: 'perc1', g: { congaH: '..x...x...x.x...', congaL: 'x.....x.x.......', cowbell: 'x...x...x...x...', bongoH: '...x...x.x.x...x' } },
  // ベース
  { id: 'b8', cat: 'bass', name: '8分きざみ', bars: 1, inst: 'ebass', follow: 'chord', base: 28, n: [0, 2, 4, 6, 8, 10, 12, 14].map((s) => [s, 2, 0, s % 8 ? 0.75 : 1]) },
  { id: 'bpop', cat: 'bass', name: 'ポップス', bars: 1, inst: 'ebass', follow: 'chord', base: 28, n: [[0, 3, 0, 1], [3, 1, 0, 0.7], [4, 4, 0, 0.9], [8, 3, 0, 1], [11, 1, 7, 0.7], [12, 2, 7, 0.9], [14, 2, 4, 0.8]] },
  { id: 'brock', cat: 'bass', name: 'ロック（ルートと5度）', bars: 1, inst: 'ebass', follow: 'chord', base: 28, n: [[0, 2, 0, 1], [2, 2, 0, 0.8], [4, 2, 0, 0.9], [6, 2, 7, 0.8], [8, 2, 0, 1], [10, 2, 0, 0.8], [12, 2, 7, 0.9], [14, 2, 12, 0.8]] },
  { id: 'bwalk', cat: 'bass', name: 'ウォーキング（ジャズ）', bars: 2, inst: 'acbass', follow: 'chord', base: 28, n: [[0, 4, 0, 1], [4, 4, 4, 0.85], [8, 4, 7, 0.9], [12, 4, 9, 0.85], [16, 4, 12, 1], [20, 4, 9, 0.85], [24, 4, 7, 0.9], [28, 4, 4, 0.85]] },
  { id: 'bfunk', cat: 'bass', name: 'ファンク', bars: 1, inst: 'ebass', follow: 'chord', base: 28, n: [[0, 2, 0, 1], [3, 1, 0, 0.7], [6, 1, 12, 0.9], [7, 1, 0, 0.7], [10, 2, 10, 0.85], [12, 1, 12, 0.9], [14, 2, 7, 0.8]] },
  { id: 'bbal', cat: 'bass', name: 'バラード（のばす）', bars: 1, inst: 'ebass', follow: 'chord', base: 28, n: [[0, 8, 0, 0.9], [8, 6, 0, 0.8], [14, 2, 7, 0.7]] },
  { id: 'bdance', cat: 'bass', name: 'ダンス（うら打ち）', bars: 1, inst: 'sbass1', follow: 'chord', base: 28, n: [2, 6, 10, 14].map((s) => [s, 2, 0, 0.9]) },
  { id: 'boct', cat: 'bass', name: 'オクターブ（ディスコ）', bars: 1, inst: 'sbass2', follow: 'chord', base: 28, n: [0, 2, 4, 6, 8, 10, 12, 14].map((s, i) => [s, 2, i % 2 ? 12 : 0, i % 2 ? 0.75 : 0.95]) },
  { id: 'bbossa', cat: 'bass', name: 'ボサノバ', bars: 1, inst: 'acbass', follow: 'chord', base: 28, n: [[0, 6, 0, 0.9], [6, 2, 7, 0.75], [8, 6, 7, 0.85], [14, 2, 0, 0.75]] },
  // ギター
  { id: 'gstrum', cat: 'gtr', name: 'コードストローク', bars: 1, inst: 'steelguitar', follow: 'chord', base: 48, n: [0, 4, 6, 8, 10, 12, 14].flatMap((s, i) => [0, 7, 12, 16].map((p) => [s, s === 0 ? 4 : 2, p, i % 2 ? 0.55 : 0.8])) },
  { id: 'garp', cat: 'gtr', name: 'アルペジオ', bars: 1, inst: 'guitar', follow: 'chord', base: 48, n: [[0, 2, 0, 0.9], [2, 2, 7, 0.7], [4, 2, 12, 0.75], [6, 2, 16, 0.7], [8, 2, 19, 0.8], [10, 2, 16, 0.7], [12, 2, 12, 0.75], [14, 2, 7, 0.7]] },
  { id: 'gpower', cat: 'gtr', name: 'パワーコード（ロック）', bars: 1, inst: 'rockguitar', follow: 'chord', base: 40, n: [0, 2, 4, 6, 8, 10, 12, 14].flatMap((s) => [0, 7, 12].map((p) => [s, 2, p, s % 4 ? 0.7 : 0.95])) },
  { id: 'gcut', cat: 'gtr', name: 'カッティング（ファンク）', bars: 1, inst: 'eguitar', follow: 'chord', base: 52, n: [0, 3, 6, 7, 10, 12, 15].flatMap((s) => [4, 7, 10].map((p) => [s, 1, p, 0.75])) },
  { id: 'gregg', cat: 'gtr', name: 'うら打ち（レゲエ・スカ）', bars: 1, inst: 'eguitar', follow: 'chord', base: 52, n: [2, 6, 10, 14].flatMap((s) => [0, 4, 7].map((p) => [s, 1, p, 0.8])) },
  { id: 'griff', cat: 'gtr', name: 'ロックのリフ', bars: 2, inst: 'rockguitar', follow: 'chord', base: 40, n: [[0, 2, 0, 1], [2, 2, 0, 0.8], [4, 2, 3, 0.9], [6, 2, 0, 0.8], [8, 2, 5, 0.9], [10, 2, 0, 0.8], [12, 2, 3, 0.85], [14, 2, 0, 0.8], [16, 2, 0, 1], [18, 2, 0, 0.8], [20, 2, 3, 0.9], [22, 2, 0, 0.8], [24, 2, 6, 0.9], [26, 2, 5, 0.9], [28, 4, 3, 0.85]] },
  { id: 'guke', cat: 'gtr', name: 'ウクレレ（ゆったり）', bars: 1, inst: 'ukulele', follow: 'chord', base: 60, n: [0, 4, 6, 10, 12, 14].flatMap((s, i) => [0, 4, 7, 12].map((p) => [s, 2, p, i % 2 ? 0.6 : 0.8])) },
  // ピアノ・キーボード
  { id: 'kblock', cat: 'keys', name: 'ピアノ（4つきざみ）', bars: 1, inst: 'piano', follow: 'chord', base: 48, n: [0, 4, 8, 12].flatMap((s) => [0, 4, 7, 12].map((p) => [s, 4, p, s ? 0.65 : 0.8])) },
  { id: 'kpop', cat: 'keys', name: 'ピアノ（ポップス）', bars: 1, inst: 'piano', follow: 'chord', base: 48, n: [[0, 3, 0], [0, 3, 4], [0, 3, 7], [3, 3, 4], [3, 3, 7], [3, 3, 12], [6, 2, 0], [6, 2, 4], [6, 2, 7], [8, 3, 4], [8, 3, 7], [8, 3, 12], [11, 3, 0], [11, 3, 4], [11, 3, 7], [14, 2, 4], [14, 2, 7], [14, 2, 12]].map((x) => [...x, 0.7]) },
  { id: 'kbal', cat: 'keys', name: 'ピアノ（バラードの分散和音）', bars: 1, inst: 'piano', follow: 'chord', base: 36, n: [[0, 8, 0, 0.85], [2, 6, 7, 0.6], [4, 4, 12, 0.65], [6, 2, 16, 0.6], [8, 4, 19, 0.7], [10, 2, 16, 0.6], [12, 4, 12, 0.65], [14, 2, 7, 0.55]] },
  { id: 'kep', cat: 'keys', name: 'エレピ（おしゃれ）', bars: 2, inst: 'epiano', follow: 'chord', base: 48, n: [[0, 6, 0], [0, 6, 4], [0, 6, 7], [0, 6, 11], [7, 3, 4], [7, 3, 7], [7, 3, 11], [10, 6, 0], [10, 6, 4], [10, 6, 7], [16, 3, 4], [16, 3, 7], [16, 3, 11], [19, 5, 0], [19, 5, 4], [19, 5, 7], [26, 6, 4], [26, 6, 7], [26, 6, 11]].map((x) => [...x, 0.65]) },
  { id: 'korg', cat: 'keys', name: 'オルガン（のばす）', bars: 1, inst: 'organ', follow: 'chord', base: 48, n: [0, 4, 7, 12].map((p) => [0, 16, p, 0.6]) },
  { id: 'kstr', cat: 'keys', name: 'ストリングス（つつむ）', bars: 2, inst: 'strings', follow: 'chord', base: 48, n: [[0, 16, 0, 0.6], [0, 16, 7, 0.55], [0, 16, 16, 0.6], [16, 16, 0, 0.6], [16, 16, 7, 0.55], [16, 16, 12, 0.6]] },
  { id: 'kpad', cat: 'keys', name: 'シンセのパッド', bars: 2, inst: 'synth2', follow: 'chord', base: 48, n: [0, 7, 12, 16].map((p) => [0, 32, p, 0.5]) },
  // メロディ・シンセ
  { id: 'marp', cat: 'mel', name: 'シンセのアルペジオ（16分）', bars: 1, inst: 'synth1', follow: 'chord', base: 60, n: [0, 4, 7, 12, 7, 4, 0, 4, 7, 12, 16, 12, 7, 4, 7, 12].map((p, i) => [i, 1, p, i % 4 ? 0.6 : 0.8]) },
  { id: 'mbell', cat: 'mel', name: 'ベルのきらきら', bars: 2, inst: 'synthbell', follow: 'chord', base: 72, n: [[0, 4, 12, 0.7], [4, 4, 7, 0.6], [8, 4, 16, 0.7], [12, 4, 7, 0.6], [16, 4, 19, 0.7], [20, 4, 12, 0.6], [24, 8, 16, 0.7]] },
  { id: 'mlead', cat: 'mel', name: 'リード（元気なフレーズ）', bars: 2, inst: 'lead1', follow: 'key', base: 60, n: [[0, 2, 4, 0.9], [2, 2, 4, 0.7], [4, 2, 5, 0.8], [6, 2, 7, 0.9], [8, 4, 9, 0.9], [12, 4, 7, 0.8], [16, 2, 4, 0.9], [18, 2, 2, 0.7], [20, 2, 4, 0.8], [22, 2, 5, 0.8], [24, 8, 4, 0.9]] },
  { id: 'mpenta', cat: 'mel', name: 'ペンタトニック（のびのび）', bars: 2, inst: 'flute', follow: 'key', base: 72, n: [[0, 4, 0, 0.8], [4, 2, 1, 0.7], [6, 2, 2, 0.7], [8, 6, 4, 0.85], [14, 2, 2, 0.7], [16, 4, 5, 0.8], [20, 4, 4, 0.75], [24, 8, 2, 0.8]] },
  { id: 'mchip', cat: 'mel', name: 'ピコピコ（ゲーム風）', bars: 1, inst: 'chip', follow: 'chord', base: 72, n: [0, 12, 7, 12, 4, 12, 7, 12].map((p, i) => [i * 2, 1, p, i % 2 ? 0.6 : 0.85]) },
  { id: 'mkoto', cat: 'mel', name: '琴（和風）', bars: 2, inst: 'koto', follow: 'key', base: 62, n: [[0, 4, 0, 0.85], [4, 2, 2, 0.7], [6, 2, 3, 0.7], [8, 4, 4, 0.8], [12, 4, 3, 0.7], [16, 2, 2, 0.8], [18, 2, 0, 0.7], [20, 2, -2, 0.7], [22, 2, 0, 0.7], [24, 8, 0, 0.85]] },
  { id: 'mmusic', cat: 'mel', name: 'オルゴール', bars: 2, inst: 'musicbox', follow: 'chord', base: 72, n: [[0, 2, 0, 0.8], [2, 2, 7, 0.6], [4, 2, 12, 0.7], [6, 2, 7, 0.6], [8, 2, 16, 0.8], [10, 2, 12, 0.6], [12, 4, 7, 0.7], [16, 2, 4, 0.8], [18, 2, 7, 0.6], [20, 2, 12, 0.7], [22, 2, 16, 0.6], [24, 8, 12, 0.8]] },
];
// ループの音を、曲の小節に合わせて作る（b0＝はじめの小節、reps＝くり返す回数）
//   もどり値：ドラム＝[{ id, s, v }]、ほか＝[{ s, l, p, vel }]
function gbLoopEvents(lp, b0, reps) {
  const out = [];
  for (let k = 0; k < reps * lp.bars; k++) {
    const b = b0 + k;
    if (b >= song.bars) break;
    const bs = barStart(b), bl = barLen(b), lb = k % lp.bars;
    if (lp.g) {
      for (const id in lp.g) {
        const str = lp.g[id];
        for (let i = 0; i < 16; i++) { const ch = str[lb * 16 + i]; const o = i * GB_STEP; if (ch && ch !== '.' && o < bl) out.push({ id, s: bs + o, v: ch === 'X' ? 2 : 1 }); }
      }
      continue;
    }
    for (const [st, len, pv, vel] of lp.n) {
      if (st < lb * 16 || st >= (lb + 1) * 16) continue;
      const o = (st - lb * 16) * GB_STEP;
      if (o >= bl) continue;
      let p;
      if (lp.follow === 'key') { const tonic = ((song.key % 12) + 12) % 12; p = lp.base + ((tonic - (lp.base % 12) + 12) % 12) + gbDeg(pv); }
      else { const c = gbChordAt(b, o); p = lp.base + ((c.r - (lp.base % 12) + 12) % 12) + gbFit(pv, c); }
      // 小節をまたぐ長い音は、ループのおわり・曲のおわりまで
      const maxL = barStart(Math.min(song.bars, b0 + reps * lp.bars)) - (bs + o);
      out.push({ s: bs + o, l: Math.max(GB_STEP / 2, Math.min(len * GB_STEP, maxL)), p: clamp(p, 21, 108), vel: vel == null ? 0.8 : vel });
    }
  }
  return out;
}
let gbPrevStop = null;
function gbStopPreview() { if (gbPrevStop) { gbPrevStop(); gbPrevStop = null; } }
function gbPreview(lp, b0) {
  gbStopPreview();
  if (player.on) stop();
  const ctx = ensureAudio();
  const out = ctx.createGain();
  out.connect(previewOut);
  const spt = 60 / (bpmAt(b0) * TPQ);
  const t0 = ctx.currentTime + 0.06, s0 = barStart(b0);
  const reps = lp.bars === 1 ? 2 : 1;
  for (const e of gbLoopEvents(lp, b0, reps)) {
    const t = t0 + (e.s - s0) * spt;
    if (e.id) Sound.playDrum(ctx, out, e.id, t, e.v === 2 ? 0.9 : 0.6, true);
    else Sound.playNote(ctx, out, lp.inst, e.p, t, e.l * spt * 0.95, e.vel * 0.8, true);
  }
  gbPrevStop = () => { try { out.gain.setTargetAtTime(0, ctx.currentTime, 0.02); setTimeout(() => out.disconnect(), 200); } catch (e) { /* なし */ } };
}
function gbInsert(lp, b0, reps) {
  if (song.tracks.length >= MAX_TRACKS) return toast(`トラックは${MAX_TRACKS}つまでです`);
  const ev = gbLoopEvents(lp, b0, reps);
  if (!ev.length) return toast('入れる所がありません（小節の番号をたしかめてね）');
  edit(() => {
    let tr;
    if (lp.g) {
      tr = newTrack('drum', { name: lp.name, kit: lp.kit || 'drums' });
      for (const e of ev) (tr.grid[e.id] || (tr.grid[e.id] = {}))[e.s] = e.v;
    } else {
      tr = newTrack('melody', { name: lp.name, inst: lp.inst, range: lp.cat === 'bass' ? 'bass' : 'wide', vol: lp.cat === 'mel' ? 0.7 : 0.6 });
      tr.notes = ev.map((e) => ({ s: e.s, l: e.l, p: e.p, ...(Math.abs(e.vel - 0.8) > 0.04 ? { vel: Math.round((e.vel / 0.8) * 100) / 100 } : {}) })).sort((a, b) => a.s - b.s || a.p - b.p);
    }
    song.tracks.push(tr);
    cur = song.tracks.length - 1;
  }, 'ループを入れる');
  renderTracks();
  toast(`「${lp.name}」を ${b0 + 1}小節目から入れました（あたらしいトラック）`);
  return true;
}
let gbCat = 'drum';
function gbLoopsOpen() {
  let dlg = $('#dlgLoops');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlgLoops'; dlg.className = 'dlg small gbdlg'; document.body.appendChild(dlg); dlg.addEventListener('close', gbStopPreview); }
  const b0 = clamp(ui.selBar != null && ui.selBar >= 0 ? ui.selBar : 0, 0, song.bars - 1);
  const keep = { from: dlg.querySelector('#gbFrom') ? +dlg.querySelector('#gbFrom').value : b0 + 1, fill: dlg.querySelector('#gbFill') ? dlg.querySelector('#gbFill').value : 'end' };
  const hasCh = song.tracks.some((t) => t.type === 'chord' && t.chords && t.chords.some(Boolean));
  dlg.innerHTML = `<h3>ループ素材の箱</h3>
    <p class="muted small">短いフレーズをえらんで、曲に入れます。曲の速さと調に自動で合います。${hasCh ? 'ベースやギターは、コード伴奏のコードにも合わせます。' : 'コード伴奏にコードを入れておくと、ベースやギターがコードに合わせて動きます。'}</p>
    <div class="seg gbcats">${GB_CATS.map(([id, nm]) => `<button class="mini ${id === gbCat ? 'on' : ''}" data-cat="${id}">${nm}</button>`).join('')}</div>
    <ul class="cmtlist verlist gblist">${GB_LOOPS.filter((l) => l.cat === gbCat).map((l) => `<li><div class="vinfo"><b>${escapeHtml(l.name)}</b><br><small class="muted">${l.bars}小節${l.g ? '' : '・' + escapeHtml(Sound.INSTRUMENTS[l.inst] || '')}</small></div><span class="grow"></span><button class="mini" data-pv="${l.id}" title="聞いてみる">▶ 聞く</button><button class="mini accent" data-in="${l.id}" title="曲に入れる（あたらしいトラックができます）">入れる</button></li>`).join('')}</ul>
    <div class="btnrow gbrow"><label class="small">入れる所：<input type="number" id="gbFrom" min="1" max="${song.bars}" value="${clamp(keep.from, 1, song.bars)}" style="width:4.5em"> 小節目から</label>
      <label class="small"><select id="gbFill"><option value="end">曲のおわりまで</option><option value="1">1回だけ</option><option value="2">2回</option><option value="4">4回</option><option value="8">8回</option></select></label>
      <span class="grow"></span><button class="mini" id="gbStop">■ 止める</button><button class="mini accent" id="gbClose">とじる</button></div>`;
  dlg.querySelector('#gbFill').value = keep.fill;
  const find = (id) => GB_LOOPS.find((l) => l.id === id);
  const from = () => clamp((+dlg.querySelector('#gbFrom').value || 1) - 1, 0, song.bars - 1);
  dlg.querySelectorAll('[data-cat]').forEach((b) => (b.onclick = () => { gbCat = b.dataset.cat; gbStopPreview(); gbLoopsOpen(); }));
  dlg.querySelectorAll('[data-pv]').forEach((b) => (b.onclick = () => gbPreview(find(b.dataset.pv), from())));
  dlg.querySelectorAll('[data-in]').forEach((b) => (b.onclick = () => {
    const lp = find(b.dataset.in), f = dlg.querySelector('#gbFill').value;
    const reps = f === 'end' ? Math.ceil((song.bars - from()) / lp.bars) : +f;
    gbStopPreview();
    if (gbInsert(lp, from(), reps)) { b.textContent = '✓ 入れた'; b.disabled = true; }
  }));
  dlg.querySelector('#gbStop').onclick = gbStopPreview;
  dlg.querySelector('#gbClose').onclick = () => dlg.close();
  if (!dlg.open) dlg.showModal();
}

/* ---------- おまかせドラマー ----------
   パターンは 1小節＝16文字（16分）か 12文字（3連の8分。ジャズ・シャッフル）。lv＝はげしさ 0〜2 */
const GB_DRUM_STYLES = {
  rock: { name: 'ロック', k: ['X.......x.......', 'X.....x.x.......', 'X.....x.X.x.....'], s: ['....X.......X...', '....X.......X...', '....X.......X...'], h: ['x...x...x...x...', 'X.x.X.x.X.x.X.x.', 'X.X.X.X.X.X.X.X.'], hi: ['hihat', 'hihat', 'ohat'], xk: [6, 10, 14, 3], gs: [7, 9, 15] },
  pop: { name: 'ポップス', k: ['X.......x.......', 'X......xx.......', 'X..x...xx.....x.'], s: ['....X.......X...', '....X.......X...', '....X.......X...'], h: ['x...x...x...x...', 'X.x.X.x.X.x.X.x.', 'XxxxXxxxXxxxXxxx'], hi: ['hihat', 'hihat', 'hihat'], xk: [10, 7, 14], gs: [15, 9] },
  ballad: { name: 'バラード', k: ['X...............', 'X.........x.....', 'X.....x...x.....'], s: ['........x.......', '........X.......', '........X.......'], h: ['x...x...x...x...', 'x.x.x.x.x.x.x.x.', 'X.x.X.x.X.x.X.x.'], hi: ['hihat', 'hihat', 'ride'], xk: [14, 7], gs: [15] },
  dance: { name: 'ダンス（4つ打ち）', k: ['X...X...X...X...', 'X...X...X...X...', 'X...X...X...X...'], s: ['............x...', '....X.......X...', '....X.......X...'], h: ['..x...x...x...x.', '..X...X...X...X.', 'x.Xxx.Xxx.Xxx.Xx'], hi: ['hihat', 'ohat', 'ohat'], xk: [15, 7], gs: [15, 11] },
  hiphop: { name: 'ヒップホップ', k: ['X.........x.....', 'X.......x.x.....', 'X..x....x.x....x'], s: ['....X.......X...', '....X.......X...', '....X.......X...'], h: ['x.x.x.x.x.x.x.x.', 'x.x.x.x.x.x.x.x.', 'x.xxx.x.x.xxx.xx'], hi: ['hihat', 'hihat', 'hihat'], xk: [7, 11, 15], gs: [9, 15] },
  funk: { name: 'ファンク', k: ['X.....x...x.....', 'X..x..x...x..x..', 'X..x..x.x.x..x..'], s: ['....X.......X...', '....X..x.x..X...', '....X..x.x..X..x'], h: ['x.x.x.x.x.x.x.x.', 'xxxxxxxxxxxxxxxx', 'XxxxXxxxXxxxXxxx'], hi: ['hihat', 'hihat', 'hihat'], xk: [13, 11], gs: [2, 15, 10] },
  jazz: { name: 'ジャズ（スウィング）', tri: true, k: ['x...........', 'x.....x.....', 'x.....x....x'], s: ['............', '.....x......', '.....x..x..x'], h: ['X..x.xX..x.x', 'X..x.xX..x.x', 'X..X.xX..X.x'], hi: ['ride', 'ride', 'ride'], ped: '...X.....X..', xk: [11, 5], gs: [2, 8, 11] },
  shuffle: { name: 'シャッフル', tri: true, k: ['X.....x.....', 'X.....x....x', 'X....xX....x'], s: ['...X.....X..', '...X.....X..', '...X.....X..'], h: ['x.xx.xx.xx.x', 'X.xX.xX.xX.x', 'X.XX.XX.XX.X'], hi: ['hihat', 'hihat', 'ride'], xk: [5, 11], gs: [2, 8] },
  bossa: { name: 'ボサノバ', k: ['X.....x.X.....x.', 'X.....x.X.....x.', 'X.....x.X.....x.'], s: ['x.....x.....x...', 'x..x..x...x..x..', 'x..x..x...x..x..'], h: ['x.x.x.x.x.x.x.x.', 'x.x.x.x.x.x.x.x.', 'xxxxxxxxxxxxxxxx'], hi: ['hihat', 'hihat', 'ride'], xk: [], gs: [] },
  reggae: { name: 'レゲエ', k: ['........X.......', '........X.......', 'x.......X.......'], s: ['........x.......', '........X.......', '........X.....x.'], h: ['..x...x...x...x.', 'x.X.x.X.x.X.x.X.', 'x.X.x.X.xxX.x.X.'], hi: ['hihat', 'hihat', 'hihat'], xk: [], gs: [14, 6] },
};
// フィル（つなぎ）：後ろの2拍ぶん（16分×8）。s＝スネア、h＝高いタム、l＝低いタム、k＝キック
const GB_FILLS = [
  ['s.s.ssss', 's.sshhll', 'sshhllkk'],
  ['....s.ss', 'ss..hhll', 'sssshhll'],
  ['......ss', 's..sh.l.', 's.shsl.l'],
  ['....ssss', 'hh.hl.ll', 'ssshhhll'],
];
const GB_FILLS_TRI = [['...sss', 's.shll', 'ssshll'], ['....ss', 'sshh.l', 'sshhll']];
function gbRng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// o＝{ style, power 0〜2, detail 0〜2, fill 0|4|8, shape 'flat'|'build'|'chorus', seed, from, to }
function gbDrummerGrid(o) {
  const st = GB_DRUM_STYLES[o.style] || GB_DRUM_STYLES.rock;
  const rnd = gbRng(o.seed || 1);
  const unit = st.tri ? 16 : 12, per = st.tri ? 12 : 16;
  const grid = {};
  const put = (id, t, v) => { (grid[id] || (grid[id] = {}))[t] = Math.max(v, (grid[id] && grid[id][t]) || 0); };
  const from = clamp(o.from || 0, 0, song.bars - 1), to = clamp(o.to == null ? song.bars - 1 : o.to, from, song.bars - 1);
  const n = to - from + 1;
  const lvOf = (i) => {
    let lv = o.power;
    if (o.shape === 'build') lv = clamp(Math.round(o.power - 1 + (i / Math.max(1, n - 1)) * 2), 0, 2);
    else if (o.shape === 'chorus') lv = clamp(i >= Math.floor(n / 2) ? o.power + 1 : o.power - (o.power > 0 ? 1 : 0), 0, 2);
    return lv;
  };
  // 4小節ごとに、同じゆらぎをくり返す（でたらめに聞こえないように）
  const vary = Array.from({ length: 4 }, () => ({ xk: rnd(), xi: rnd(), gs: rnd(), gi: rnd() }));
  for (let i = 0; i < n; i++) {
    const b = from + i, bs = barStart(b), bl = barLen(b);
    const lv = lvOf(i);
    const isFill = o.fill && (i + 1) % o.fill === 0 || (i < n - 1 && lvOf(i + 1) > lv && o.fill);
    const first = i === 0 || (o.fill && i % o.fill === 0) || (i > 0 && lvOf(i - 1) !== lv);
    const hat = st.hi[lv];
    const cut = isFill ? bl - (o.detail === 0 ? 48 : 96) : bl; // フィルの小節は、後ろをあける
    const rows = [['kick', st.k[lv]], ['snare', st.s[lv]], [hat, st.h[lv]]];
    if (st.ped) rows.push(['hihat', st.ped]);
    for (let t = 0; t < bl; t += unit) {
      const idx = (t / unit) % per;
      for (const [id, str] of rows) {
        const ch = str[idx];
        if (ch === '.' || !ch) continue;
        if (t >= cut && id !== 'kick') continue;
        if (t >= cut && id === 'kick' && t !== cut) continue;
        put(id, bs + t, ch === 'X' ? 2 : 1);
      }
    }
    // こまかさ：キックを足す・スネアの小さい音（ゴーストノート）
    const v = vary[i % 4];
    if (o.detail >= 1 && st.xk.length && v.xk < (o.detail === 2 ? 0.75 : 0.4)) { const t = st.xk[Math.floor(v.xi * st.xk.length)] * unit; if (t < cut) put('kick', bs + t, 1); }
    if (o.detail >= 1 && st.gs.length && v.gs < (o.detail === 2 ? 0.85 : 0.4)) { const t = st.gs[Math.floor(v.gi * st.gs.length)] * unit; if (t < cut && !(grid.snare && grid.snare[bs + t])) put('snare', bs + t, 1); }
    if (o.detail === 2 && st.gs.length > 1 && i % 2 === 1) { const t = st.gs[(Math.floor(v.gi * st.gs.length) + 1) % st.gs.length] * unit; if (t < cut && !(grid.snare && grid.snare[bs + t])) put('snare', bs + t, 1); }
    // まとまりのはじめ：シンバル
    if (first && (lv > 0 || i === 0)) { put('crash', bs, 2); put('kick', bs, 2); if (grid[hat]) delete grid[hat][bs]; }
    // フィル
    if (isFill && cut < bl) {
      const list = st.tri ? GB_FILLS_TRI : GB_FILLS;
      const f = list[Math.floor(rnd() * list.length)][o.detail];
      const m = { s: 'snare', h: 'tomH', l: 'tomL', k: 'kick' };
      const len = bl - cut, nn = Math.round(len / unit);
      const part = f.slice(f.length - nn);
      for (let j = 0; j < part.length; j++) if (m[part[j]]) put(m[part[j]], bs + cut + j * unit, j === part.length - 1 || part[j] === 's' && j % 2 === 0 ? 2 : 1);
    }
  }
  return grid;
}
const gbDr = { style: 'rock', power: 1, detail: 1, fill: 4, shape: 'flat', seed: 1, target: 'new' };
function gbDrummerApply(o) {
  const grid = gbDrummerGrid(o);
  const curTr = track();
  const replace = o.target === 'cur' && curTr && curTr.type === 'drum';
  if (!replace && song.tracks.length >= MAX_TRACKS) return toast(`トラックは${MAX_TRACKS}つまでです`);
  edit(() => {
    if (replace) { curTr.grid = grid; curTr.kit = 'drums'; }
    else {
      // 前に作った「ドラマー」のトラックがあれば、それを入れかえる
      let tr = song.tracks.find((t) => t.type === 'drum' && t.gbDrummer);
      if (tr) { tr.grid = grid; tr.kit = 'drums'; cur = song.tracks.indexOf(tr); }
      else { tr = newTrack('drum', { name: 'ドラマー', kit: 'drums', gbDrummer: 1 }); tr.grid = grid; song.tracks.push(tr); cur = song.tracks.length - 1; }
    }
  }, 'おまかせドラマー');
  renderTracks();
  return true;
}
function gbDrummerOpen() {
  let dlg = $('#dlgDrummer');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlgDrummer'; dlg.className = 'dlg small gbdlg'; document.body.appendChild(dlg); }
  const o = gbDr;
  const curTr = track();
  const canCur = curTr && curTr.type === 'drum' && !curTr.gbDrummer;
  if (!canCur) o.target = 'new';
  const seg = (key, list) => `<div class="seg" data-k="${key}">${list.map(([v, nm]) => `<button class="mini ${String(o[key]) === String(v) ? 'on' : ''}" data-v="${v}">${nm}</button>`).join('')}</div>`;
  dlg.innerHTML = `<h3>おまかせドラマー</h3>
    <p class="muted small">えらぶだけで、曲のはじめからおわりまで、ドラムを自動でたたきます。気に入らなければ「べつのたたき方」で何度でも作りなおせます。</p>
    <div class="sub">ジャンル</div><div class="seg gbwrap" data-k="style">${Object.entries(GB_DRUM_STYLES).map(([id, s]) => `<button class="mini ${o.style === id ? 'on' : ''}" data-v="${id}">${s.name}</button>`).join('')}</div>
    <div class="sub">はげしさ</div>${seg('power', [[0, 'しずか'], [1, 'ふつう'], [2, 'はげしい']])}
    <div class="sub">こまかさ</div>${seg('detail', [[0, 'シンプル'], [1, 'ふつう'], [2, 'こまかい']])}
    <div class="sub">つなぎ（フィル）</div>${seg('fill', [[0, 'なし'], [4, '4小節ごと'], [8, '8小節ごと']])}
    <div class="sub">盛り上がり</div>${seg('shape', [['flat', 'ずっと同じ'], ['build', 'だんだん盛り上げる'], ['chorus', '後半（サビ）を盛り上げる']])}
    ${canCur ? `<div class="sub">入れる所</div>${seg('target', [['new', 'あたらしいトラック'], ['cur', `いまのトラック（${escapeHtml(curTr.name)}）を入れかえ`]])}` : ''}
    <div class="btnrow" style="margin-top:12px"><button class="mini" id="gbDrAgain" title="同じ設定で、ちがうたたき方にします">🎲 べつのたたき方</button><span class="grow"></span><button class="mini" id="gbDrPlay">▶ 作って聞く</button><button class="mini accent" id="gbDrOk">作る</button><button class="mini" id="gbDrClose">とじる</button></div>`;
  dlg.querySelectorAll('[data-k] [data-v]').forEach((b) => (b.onclick = () => { const k = b.parentNode.dataset.k; o[k] = /^(power|detail|fill)$/.test(k) ? +b.dataset.v : b.dataset.v; gbDrummerOpen(); }));
  const make = (playIt) => { if (player.on) stop(); if (!gbDrummerApply(o)) return; toast(`ドラマーが「${GB_DRUM_STYLES[o.style].name}」でたたきます`); if (playIt) { dlg.close(); setTimeout(() => { if (typeof play === 'function') play(); }, 50); } };
  dlg.querySelector('#gbDrAgain').onclick = () => { o.seed = (o.seed * 7 + 13) % 99991; make(false); };
  dlg.querySelector('#gbDrPlay').onclick = () => make(true);
  dlg.querySelector('#gbDrOk').onclick = () => { make(false); dlg.close(); };
  dlg.querySelector('#gbDrClose').onclick = () => dlg.close();
  if (!dlg.open) dlg.showModal();
}

/* ---------- メニュー・コマンド（garage2.js・garage3.js からも足す） ---------- */
const GB_CMDS = [
  ['ループ素材の箱（ドラム・ベース・ギターのフレーズを入れる）', 'loop loops apple garageband ループ 素材 フレーズ ガレージバンド', () => gbLoopsOpen()],
  ['おまかせドラマー（ドラムを自動で）', 'drummer drum auto ドラマー ドラム 自動 リズム ガレージバンド', () => gbDrummerOpen()],
];
function garageCmds() { return GB_CMDS.map(([n, k, run]) => ({ n, k, run })); }
function gbBtn(id, fn) { const b = document.getElementById(id); if (b) b.onclick = () => { if (typeof closePops === 'function') closePops(); fn(); }; }
gbBtn('btnLoops', gbLoopsOpen);
gbBtn('btnDrummer', gbDrummerOpen);
