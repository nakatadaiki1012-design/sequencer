/* ============================================================
   きみも作曲家：先生が1歩ずつ教える、ジャンルごとの作曲レシピ
   ・言われたとおりに進めると、いつのまにか1曲できあがる
   ・えらぶ → 聞く → 少し置く → まねる … と、少しずつむずかしくなる
   ・どの歩にも「せんせいにおまかせ」があるので、止まらない
   ・「どうして？」を開くと、そのジャンルのセオリーが読める
   ============================================================ */
const CO_KEY = 'otsumiki-coach';
const CO_ROLE = { mel: 'メロディ', bass: 'ベース', drum: 'ドラム', chord: 'コード', comp: 'ばんそう', arp: 'アルペジオ', lead: 'リード' };
const coach = { on: false, g: null, lv: 1, i: 0, d: {}, mini: false, done: false, ver: -1, played: false, timer: 0, ptr: null, ptrCell: null, praise: '' };
const CO_PCN = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const coRecipe = () => CO_RECIPES[coach.g];
// レベル：1＝steps、2＝more、3＝more3
const coLvOf = (R, lv) => (!R ? null : lv === 3 ? R.more3 : lv === 2 ? R.more : lv === 1 ? R : null);
const coLvOk = (g, lv) => (lv > 1 && CO_RECIPES[g] && coLvOf(CO_RECIPES[g], lv) ? lv : 1);
const coLvName = (lv) => (lv > 1 ? '・レベル' + lv : '');
const coSteps = () => { const L = coLvOf(coRecipe(), coach.lv); return L ? L.steps : []; };
const coMoreNext = () => coLvOf(coRecipe(), coach.lv + 1);
// 休ませる所：d.off＝{ なまえ: [[はじめの小節, おわりの小節, [役…]]] }
const coOff = (d, part, b) => !!d.off && Object.values(d.off).some((l) => l && l.some(([a, z, ps]) => b >= a && b <= z && ps.includes(part)));
const coStep = () => coSteps()[coach.i] || null;
const coTr = (role) => song.tracks.find((t) => t.co === role);
const coCh = (s) => { const m = /^([A-G])([b#]?)(m7|M7|m|7|)$/.exec(s) || ['', 'C', '', '']; return { r: (CO_PCN[m[1]] + (m[2] === '#' ? 1 : m[2] ? -1 : 0) + 12) % 12, q: m[3] || 'M' }; };
const coChordAt = (b) => {
  const l = coach.d.chords;
  if (!l || !l.length) return { r: song.key, q: SCALES[song.scale] && MINORISH.includes(song.scale) ? 'm' : 'M' };
  const c = coCh(l[b % l.length]), sv = coach.d.sev, mo = coach.d.modu, key = song.key + (mo && b >= mo.b ? mo.n : 0);
  // レベル2：コードをおしゃれにする（3つの音のコードだけ変える）
  if (sv === 'sev' && (c.q === 'M' || c.q === 'm')) c.q = c.q === 'm' ? 'm7' : (c.r - key + 24) % 12 === 7 ? '7' : 'M7';
  if (sv === 'add9' && (c.q === 'M' || c.q === 'm')) c.q = c.q === 'm' ? 'm7' : 'add9';
  return c;
};
const coTones = (b) => { const c = coChordAt(b); return new Set((CHORD_Q[c.q] || CHORD_Q.M).iv.map((v) => (c.r + v) % 12)); };
const coPcName = (pc) => NAMES.doremi[0][((pc % 12) + 12) % 12];
const coScale = (lo, hi) => { const pcs = new Set(SCALES[song.scale].steps.map((v) => (v + song.key) % 12)); const out = []; for (let p = lo; p <= hi; p++) if (pcs.has(p % 12)) out.push(p); return out; };
const coBarNotes = (tr, b0, b1) => (tr ? tr.notes.filter((n) => n.s >= barStart(b0) && n.s < barStart(b1) + barLen(b1)) : []);
const coState = () => JSON.stringify({ g: coach.g, lv: coach.lv, i: coach.i, d: coach.d, title: song.title });
const coSave = () => { if (coach.on) lsSet(CO_KEY, coState()); else lsSet(CO_KEY, ''); };

/* ---------- 自動で入れる部品 ---------- */
// ドラム：fn(b) → { 行の名前: 'X...x...' }（16マス。Xは強く、xはふつう）
function coPutDrums(fn, kit) {
  const tr = coTr('drum'); if (!tr) return;
  const pats = Array.from({ length: song.bars }, (_, b) => fn(b));
  if (!pats.some((x) => x)) return;
  tr.grid = {}; if (kit) tr.kit = kit;
  for (let b = 0; b < song.bars; b++) {
    const P = pats[b]; if (!P) continue;
    for (const id in P) {
      const str = P[id], unit = barLen(b) / str.length;
      for (let i = 0; i < str.length; i++) { const v = str[i] === 'X' ? 2 : str[i] === 'x' ? 1 : 0; if (v) (tr.grid[id] || (tr.grid[id] = {}))[barStart(b) + Math.round(i * unit)] = v; }
    }
  }
}
// ベースの型：[はじめ, 長さ, 根音からの高さ]（16分＝1）。't'＝コードの3度
const CO_BASS = {
  root8: [0, 2, 4, 6, 8, 10, 12, 14].map((s) => [s, 2, 0]),
  root4: [[0, 4, 0], [4, 4, 0], [8, 4, 0], [12, 4, 0]],
  r5: [[0, 6, 0], [6, 2, 0], [8, 6, 7], [14, 2, 7]],
  oct: [0, 2, 4, 6, 8, 10, 12, 14].map((s) => [s, 2, (s / 2) % 2 ? 12 : 0]),
  long: [[0, 16, 0]],
  off: [2, 6, 10, 14].map((s) => [s, 2, 0]),
  pulse: Array.from({ length: 16 }, (_, s) => [s, 1, 0]),
  walk: [[0, 4, 0], [4, 4, 't'], [8, 4, 7], [12, 4, 9]],
  boogie: [[0, 2, 0], [2, 2, 0], [4, 2, 't'], [6, 2, 't'], [8, 2, 7], [10, 2, 7], [12, 2, 9], [14, 2, 7]],
};
function coPutBass(style, act) {
  const tr = coTr('bass'), P = CO_BASS[style]; if (!tr || !P) return;
  tr.notes = [];
  for (let b = 0; b < song.bars; b++) {
    if (act && !act(b)) continue;
    const c = coChordAt(b), iv = (CHORD_Q[c.q] || CHORD_Q.M).iv;
    let root = 36 + c.r; if (root > 43) root -= 12;
    for (const [s, l, o] of P) tr.notes.push({ s: barStart(b) + s * 12, p: root + (o === 't' ? iv[1] : o), l: l * 12 });
  }
}
// 伴奏（音で入れる）
// role は役わりの名前でも、トラックそのものでもよい
function coPutComp(role, style, act) {
  const tr = typeof role === 'string' ? coTr(role) : role; if (!tr) return;
  tr.notes = [];
  for (let b = 0; b < song.bars; b++) {
    if (act && !act(b)) continue;
    const c = coChordAt(b), iv = (CHORD_Q[c.q] || CHORD_Q.M).iv, bs = barStart(b);
    const put = (s, l, p, v) => tr.notes.push(v ? { s: bs + s * 12, p, l: l * 12, v } : { s: bs + s * 12, p, l: l * 12 });
    const low = 40 + ((c.r - 4 + 12) % 12); // ミ2〜レ♯3
    const voi = [...new Set(iv.slice(0, 3).map((v) => { let p = 48 + c.r + v; while (p < 57) p += 12; while (p >= 69) p -= 12; return p; }))].sort((x, y) => x - y);
    if (style === 'power8') for (let s = 0; s < 16; s += 2) { put(s, 2, low); put(s, 2, low + 7); }
    else if (style === 'power4') for (let s = 0; s < 16; s += 4) { put(s, 4, low); put(s, 4, low + 7); }
    else if (style === 'powerL') { put(0, 16, low); put(0, 16, low + 7); }
    else if (style === 'pad') voi.forEach((p) => put(0, 16, p));
    else if (style === 'stab') [2, 6, 10, 14].forEach((s) => voi.forEach((p) => put(s, 1.5, p)));
    else if (style === 'stab2') [0, 3, 6, 10, 14].forEach((s) => voi.forEach((p) => put(s, 1.5, p)));
    else if (style === 'arp16') for (let s = 0; s < 16; s++) put(s, 1, [60 + c.r % 12, 60 + c.r % 12 + iv[1], 60 + c.r % 12 + iv[2], 72 + c.r % 12][s % 4] - (c.r > 6 ? 12 : 0));
    else if (style === 'arp8') for (let s = 0; s < 16; s += 2) put(s, 2, [60 + c.r % 12, 60 + c.r % 12 + iv[1], 60 + c.r % 12 + iv[2], 72 + c.r % 12][(s / 2) % 4] - (c.r > 6 ? 12 : 0));
    else if (style === 'arpud') for (let s = 0; s < 16; s++) put(s, 1, [0, iv[1], iv[2], 12, iv[2] + 12, 12, iv[2], iv[1]][s % 8] + 60 + c.r % 12 - (c.r > 6 ? 12 : 0));
    else if (style === 'drone') { const t = 48 + c.r % 12 - (c.r > 6 ? 12 : 0); put(0, 8, t); put(4, 4, t + 7); put(8, 8, t + 12); put(12, 4, t + 7); }
    else if (typeof coCompX === 'function' && coCompX(style, put, c, iv, voi, low)) { /* 追加の型（coach2.js） */ }
    else if (style === 'shami') { const t = 48 + c.r % 12 - (c.r > 6 ? 12 : 0); [0, 4, 6, 8, 12, 14].forEach((s) => put(s, 2, s === 6 || s === 14 ? t + 7 : t)); }
  }
}
function coPutChords() {
  const tr = coTr('chord'); if (!tr || !coach.d.chords) return;
  tr.chords = Array.from({ length: song.bars }, (_, b) => (coOff(coach.d, 'chord', b) ? null : coChordAt(b)));
}
// メロディを写す（まね）
function coCopyBars(role, from, to, n) {
  const tr = coTr(role); if (!tr) return;
  const a = barStart(from), z = barStart(from + n - 1) + barLen(from + n - 1), d = barStart(to) - a;
  const src = tr.notes.filter((x) => x.s >= a && x.s < z);
  tr.notes = tr.notes.filter((x) => !(x.s >= a + d && x.s < z + d)).concat(src.map((x) => ({ ...x, s: x.s + d })));
  tr.notes.sort((x, y) => x.s - y.s);
}
// メロディをおまかせで作る：強い拍はコードの音、あいだはとなりの音
const CO_RH = {
  pop: [[[0, 4], [4, 4], [8, 4], [12, 4]], [[0, 4], [4, 2], [6, 2], [8, 8]], [[0, 2], [2, 2], [4, 4], [8, 4], [12, 4]], [[0, 6], [6, 2], [8, 4], [12, 4]]],
  calm: [[[0, 4], [4, 4], [8, 4], [12, 4]], [[0, 8], [8, 4], [12, 4]], [[0, 4], [4, 4], [8, 8]]],
  blues: [[[0, 4], [4, 2], [6, 2], [8, 8]], [[2, 2], [4, 4], [8, 4], [12, 4]], [[0, 2], [2, 2], [4, 4], [8, 8]]],
  rock: [[[0, 2], [2, 2], [4, 4], [8, 2], [10, 2], [12, 4]], [[0, 4], [4, 2], [6, 2], [8, 4], [12, 4]], [[0, 2], [2, 2], [4, 2], [6, 2], [8, 8]]],
  wa: [[[0, 8], [8, 4], [12, 4]], [[0, 4], [4, 4], [8, 8]], [[0, 6], [6, 2], [8, 8]]],
  game: [[[0, 2], [2, 2], [4, 2], [6, 2], [8, 4], [12, 4]], [[0, 4], [4, 2], [6, 2], [8, 2], [10, 2], [12, 4]], [[0, 3], [3, 3], [6, 2], [8, 8]]],
};
function coMelGen(role, b0, b1, o) {
  const tr = coTr(role); if (!tr) return;
  const rnd = gbRng((coach.d.seed = (coach.d.seed || 11) + 7) + b0 * 13);
  const sc = coScale(o.lo, o.hi), RH2 = CO_RH[o.rh] || CO_RH.pop;
  const near = (list, p) => list.reduce((best, x) => (Math.abs(x - p) < Math.abs(best - p) ? x : best), list[0]);
  let prev = o.from != null ? o.from : sc[Math.floor(sc.length / 2)];
  const out = [];
  for (let b = b0; b <= b1; b++) {
    const tn = coTones(b), last = b === b1;
    const pool0 = b0 === b1 ? RH2.filter((x) => x.length >= (o.need || 0)) : RH2;
    const pat = o.rh === 'amb' && last ? [[0, 16]] : last && b1 > b0 ? [[0, 4], [4, 4], [8, 8]] : (pool0.length ? pool0 : RH2)[Math.floor(rnd() * (pool0.length || RH2.length))];
    pat.forEach(([s, l], k) => {
      let p;
      const ct = sc.filter((x) => tn.has(x % 12));
      if ((s % 8 === 0 || o.ct) && ct.length && !o.free) { const c2 = ct.filter((x) => Math.abs(x - prev) <= 5); const pool = c2.length ? c2 : [near(ct, prev)]; p = pool[Math.floor(rnd() * pool.length)]; }
      else { const i = sc.indexOf(near(sc, prev)); const stp = [-1, 1, 1, -1, 2, -2, 0][Math.floor(rnd() * 7)]; p = sc[clamp(i + (o.up ? Math.abs(stp) : stp), 0, sc.length - 1)]; }
      if (last && k === pat.length - 1 && o.end != null) { const ends = sc.filter((x) => [].concat(o.end).includes(x % 12)); if (ends.length) p = near(ends, prev); }
      out.push({ s: barStart(b) + s * 12, p, l: l * 12 });
      prev = p;
    });
  }
  const a = barStart(b0), z = barStart(b1) + barLen(b1);
  tr.notes = tr.notes.filter((x) => !(x.s >= a && x.s < z)).concat(out);
  tr.notes.sort((x, y) => x.s - y.s);
}
// いままでにえらんだものから、自動の部品をぜんぶ作りなおす
function coBuildNow() {
  const R = coRecipe(), d = coach.d; if (!R) return;
  const act = (part) => { const f = R.act ? (b) => R.act(d, part, b) : null; return d.off ? (b) => !coOff(d, part, b) && (!f || f(b)) : f; };
  coPutChords();
  if (R.drumAt) coPutDrums((b) => (coOff(d, 'drum', b) ? null : typeof coFill === 'function' ? coFill(R.drumAt(d, b), d, b, R) : R.drumAt(d, b)), R.kit);
  if (d.bass) coPutBass(d.bass, act('bass'));
  if (d.comp) coPutComp(R.compRole || 'comp', d.comp, act('comp'));
  if (R.after) R.after(d);
  if (typeof coExtras === 'function') coExtras(d, R, act);
}
function coBuild(label, fn, rebuild = true) {
  edit(() => { if (fn) fn(); if (rebuild) coBuildNow(); }, label || 'きみも作曲家');
  if (typeof renderSettings === 'function') renderSettings();
  renderTracks(); draw();
}

/* ---------- 歩（ステップ）の作り方 ---------- */
const coTell = (t, say, why, x) => ({ kind: 'tell', t, say, why, ...x });
// 「音のキャラクター」をえらぶ歩（opts は [k, 名前, ひとこと] のならび）
const coToneSet = (role, k) => { if (typeof toneSet === 'function') toneSet(coTr(role), k); };
const coTonePick = (t, say, why, role, opts) => coPick(t, say, why, 'tone', opts.map(([k, name, sub]) => ({ k, name, sub, ap: (d) => { d.tone = k; coToneSet(role, k); } })));
const coPick = (t, say, why, key, opts, x) => ({ kind: 'pick', t, say, why, key, opts, ...x });
const coPlay = (t, say, why, x) => ({ kind: 'play', t, say, why, glow: '#btnPlay', ...x });
// メロディを置く歩。o＝{ role, lo, hi, need, end, rh, pcs, free, up }
function coMel(t, say, why, b0, b1, o) {
  const role = o.role || 'mel';
  return {
    kind: 'do', t, say, why, role, bars: [b0, b1], glow: 'grid', pro: o.pro, o,
    guide() {
      const cells = [], labels = [];
      for (let b = b0; b <= b1; b++) {
        const tn = o.pcs ? new Set(o.pcs) : o.free ? null : coTones(b);
        if (tn) { for (const p of coScale(o.lo, o.hi)) if (tn.has(p % 12)) cells.push({ row: p, s: barStart(b), l: barLen(b) }); labels.push({ s: barStart(b), text: [...tn].map(coPcName).join('・') }); }
      }
      if (o.end != null) for (const p of coScale(o.lo, o.hi)) if ([].concat(o.end).includes(p % 12)) cells.push({ row: p, s: barStart(b1) + barLen(b1) / 2, l: barLen(b1) / 2, star: true });
      return { cells, labels, range: [barStart(b0), barStart(b1) + barLen(b1)] };
    },
    mid: (o.lo + o.hi) / 2,
    ok: () => coBarNotes(coTr(role), b0, b1).length >= (o.need || 4),
    count: () => `${Math.min(coBarNotes(coTr(role), b0, b1).length, o.need || 4)} / ${o.need || 4}`,
    hint() {
      const ns = coBarNotes(coTr(role), b0, b1); if (!ns.length) return '';
      if (o.end != null) { const last = ns[ns.length - 1]; if (![].concat(o.end).includes(last.p % 12)) return `さいごの音を ★ の「${[].concat(o.end).map(coPcName).join('」か「')}」にすると、もっとそれらしく終わるよ（このままでもOK）`; }
      if (!o.free && !o.pcs) for (const n of ns) { const b = barOf(n.s); if ((n.s - barStart(b)) % 96 === 0 && !coTones(b).has(n.p % 12)) return `${b + 1}小節目の強い拍の音を、色のついた行に動かすと、もっと合うよ（このままでもOK）`; }
      return o.end != null ? 'きれいに終われているよ！' : 'いいね！伴奏によく合っているよ';
    },
    help: () => coMelGen(role, b0, b1, { lo: o.lo, hi: o.hi, end: o.end, rh: o.rh, free: o.free, up: o.up, need: o.need, ct: o.ct }),
    helpName: '🪄 せんせいにおまかせ',
  };
}
// まねをする歩
function coCopy(t, say, why, from, to, n, o = {}) {
  const role = o.role || 'mel';
  return {
    kind: 'do', t, say, why, role, bars: [to, to + n - 1], glow: '#coAct',
    ok: () => coBarNotes(coTr(role), to, to + n - 1).length >= Math.min(3, coBarNotes(coTr(role), from, from + n - 1).length || 3),
    act: () => { for (const tb of [].concat(o.also || [], to)) coCopyBars(role, from, tb, n); },
    actName: o.actName || '📋 まねして入れる',
    hint: () => o.after || 'まねできた！さいごの音を1つだけ上か下に動かすと、もっといい感じ（そのままでもOK）',
  };
}
const CO_END = { kind: 'end', t: '完成！', say: 'おめでとう！きみの曲ができました。名前をつけて、聞いてみよう。' };

/* ---------- ジャンルごとのレシピ ---------- */
const CO_DR = {
  pop8: { kick: 'X.......X.x.....', snare: '....X.......X...', hihat: 'x.x.x.x.x.x.x.x.' },
  bounce: { kick: 'X..x....X.x.....', snare: '....X.......X...', hihat: 'x.x.x.x.x.x.x.x.' },
  slow: { kick: 'X.........x.....', snare: '........X.......', hihat: 'x...x...x...x...' },
  rock8: { kick: 'X.......X.X.....', snare: '....X.......X...', hihat: 'X.x.X.x.X.x.X.x.' },
  tom: { kick: 'X...X...X...X...', snare: '....X.......X...', tomL: 'x.x.x.x.x.x.x.x.' },
  half: { kick: 'X.....x.........', snare: '........X.......', hihat: 'x.x.x.x.x.x.x.x.' },
  shuffle: { kick: 'X.......x.......', snare: '....X.......X...', hihat: 'x.x.x.x.x.x.x.x.' },
  slowbl: { kick: 'X...............', snare: '........X.......', hihat: 'x...x.x.x...x.x.' },
  ride: { kick: 'x.......x.......', snare: '....x.......x...', ride: 'X...x.x.X...x.x.' },
  game1: { kick: 'X...X...X...X...', snare: '....X.......X...', hihat: 'x.xxx.xxx.xxx.xx' },
  game2: { kick: 'X.....X.X.....X.', snare: '....X.......X..x', hihat: 'x.x.x.x.x.x.x.x.' },
  game3: { kick: 'X.x...X.X.x...X.', snare: '....X.......X.xx', hihat: 'xxxxxxxxxxxxxxxx' },
  taiko: { chodaiko: 'X.......X...x...', shime: '....x.x.....x.x.' },
  matsuri: { chodaiko: 'X...X...X.x.X...', shime: '..x...x...x...xx', kane: 'x...x...x...x...' },
};
const coDrumPick = (keys) => keys.map(([k, name, sub]) => ({ k, name, sub }));
const coProgPick = (list) => list.map(([name, prog, sub]) => ({ k: name, name, sub: sub || prog.replace(/ /g, '→'), ap: (d) => { d.chords = prog.split(' '); d.prog = name; } }));
const coCrash = (P, b, every) => (b % every === 0 ? { ...P, crash: 'X...............' } : P);

const CO_RECIPES = {
  pops: {
    name: 'ポップス', icon: '🎤', lv: 1, desc: 'コード進行とくり返しで作る、歌ものの基本', title: 'わたしのポップス',
    song: { bpm: 112, bars: 8, key: 0, scale: 'major' },
    tracks: [['mel', 'melody', { inst: 'piano' }], ['chord', 'chord', { inst: 'piano', pattern: 'pop8', vol: 0.5 }], ['bass', 'melody', { inst: 'ebass', range: 'bass' }], ['drum', 'drum', {}]],
    drumAt: (d, b) => (d.drum ? coCrash(CO_DR[d.drum], b, 4) : null),
    steps: [
      coTell('ポップスの作り方', 'ポップスは「コード進行」と「くり返し」でできています。前の4小節がAメロ、後ろの4小節がサビ。下の楽器から順に積んでいこう！', 'ポップスの多くは、ドラム・ベース・コード・メロディの4つの役でできています。土台（リズム）から順に積むと、まよいません。'),
      coPick('① リズムをえらぶ', 'まずはドラム。3つの中から、すきなリズムをおしてみよう。おすと音が鳴るよ。', '8ビート：ハイハットを1小節に8回。バスドラは1拍目と3拍目、スネアは2拍目と4拍目。世界中のポップスの土台です。', 'drum', coDrumPick([['pop8', '8ビート', 'きほんの形'], ['bounce', 'はずむ', 'バスドラが多め'], ['slow', 'ゆったり', 'バラード向き']])),
      coPick('② コード進行をえらぶ', 'つぎは曲の色を決める「コード進行」。聞きくらべて、すきなものをえらぼう。', 'C（ド）は「家」、G（ソ）は「家に帰りたくなる」、F（ファ）は「出かける」役。どの進行も、さいごは C に帰って終わります。', 'prog', coProgPick([['王道進行', 'F G Em Am F G C C', 'せつない・J-POPの定番'], ['カノン進行', 'C G Am Em F C G C', 'あたたかい・卒業ソング'], ['小室進行', 'Am F G C Am F G C', 'かっこいい・90年代'], ['1-5-6-4', 'C G Am F C G F C', '明るい・世界の定番']]), { pro: '度数で書くと：王道＝Ⅳ→Ⅴ→Ⅲm→Ⅵm、カノン＝Ⅰ→Ⅴ→Ⅵm→Ⅲm→Ⅳ→Ⅰ、小室＝Ⅵm→Ⅳ→Ⅴ→Ⅰ。上の「調」で移調しても、度数の関係は同じです。' }),
      coPick('③ ベースをえらぶ', 'ベースは低い音で曲をささえる役。型をえらぼう。', 'ベースは、コードのいちばん下の音（ルート）をひくのが基本。バスドラと同じタイミングで鳴ると、どっしり聞こえます。', 'bass', [{ k: 'root8', name: '8分できざむ', sub: '元気' }, { k: 'r5', name: 'ルートと5度', sub: 'ポップスらしい' }, { k: 'long', name: 'のばす', sub: 'おちついた' }]),
      coMel('④ Aメロのはじまり', 'いよいよメロディ！1〜2小節目のマス目をおして、音を4つ置こう。色のついた行をえらぶと、かならず伴奏に合うよ。', '強い拍（1拍目・3拍目）にコードの音を置くと、伴奏ときれいにひびきます。あいだは、となりの音でつなぐとなめらか。', 0, 1, { lo: 60, hi: 72, need: 4, rh: 'pop' }),
      coCopy('⑤ まねをする', '3〜4小節目は、さっきのまね！下のボタンで写そう。', 'ポップスは「くり返し＋ちょっと変える」。同じ形が2回出ると、聞く人がおぼえてくれます。', 0, 2, 2),
      coMel('⑥ サビを作る', 'サビは、いちばん盛り上がる所。5〜8小節目に、Aメロより高い音で6つ置こう。さいごは ★ の「ド」で終わると、すっきり。', 'サビで曲のいちばん高い音が出ると、盛り上がって聞こえます。さいごを主音（ド）にすると「終わった」感じになります。', 4, 7, { lo: 64, hi: 77, need: 6, end: 0, rh: 'pop' }),
      coPlay('⑦ 通して聞く', '▶ をおして、さいしょから聞いてみよう！', 'プロも、作っては聞き、聞いては直す、をくり返します。気になる所は、あとで自由に直せます。'),
      CO_END,
    ],
  },
  classic: {
    name: 'クラシック', icon: '🎻', lv: 1, desc: '「問い」と「答え」で作る、8小節の小さな曲', title: 'わたしの小さなメヌエット',
    song: { bpm: 96, bars: 8, key: 0, scale: 'major' },
    tracks: [['mel', 'melody', { inst: 'flute' }], ['chord', 'chord', { inst: 'piano', pattern: 'alberti', vol: 0.5 }]],
    steps: [
      coTell('クラシックの作り方', 'クラシックの曲は「問いと答え」。前の4小節で「？」と問いかけ、後ろの4小節で「。」と答えます。ドラムは使いません。', 'モーツァルトやベートーヴェンの時代の曲は、4小節＋4小節の形がとても多いです。これを「楽節（がくせつ）」といいます。'),
      coPick('① 和音の流れをえらぶ', 'まず伴奏の和音を決めよう。どれも、4小節目で「？」、8小節目で「。」になるよ。', '4小節目を G で止めると「まだ続く？」、さいごを G→C にすると「おしまい」に聞こえます。この終わり方を「終止（カデンツ）」といいます。', 'prog', coProgPick([['きほん', 'C C G G C F G C', 'すっきり'], ['やさしい', 'C F C G C F G C', 'ゆれる感じ'], ['少しせつない', 'C Am F G C Am G C', '短調の和音入り']]), { pro: '4小節目の Ⅴ で止まるのが「半終止」、Ⅴ→Ⅰ で終わるのが「完全終止」。Ⅳ→Ⅴ→Ⅰ は、いちばん基本のカデンツです。' }),
      coPick('② 伴奏の形をえらぶ', '同じ和音でも、ひき方で感じが変わるよ。', '「ドソミソ」とくり返す伴奏は「アルベルティ・バス」。モーツァルトの時代のピアノ曲で、とてもよく使われました。', 'pat', [{ k: 'alberti', name: 'ドソミソ', sub: 'モーツァルト風' }, { k: 'arp', name: 'ポロロン', sub: '分散和音' }, { k: 'whole', name: 'じゃーん', sub: 'のばす' }].map((o) => ({ ...o, ap: (d) => { d.pat = o.k; const tr = coTr('chord'); if (tr) tr.pattern = o.k; } }))),
      coMel('③ 問いのはじまり', '1〜2小節目に音を4つ。色のついた行から始めて、となりの音へ、階段のように進んでみよう。', 'クラシックのメロディは、となりの音へ進む「順次進行（じゅんじしんこう）」が中心。大きくとぶのは、ときどきだけにします。', 0, 1, { lo: 67, hi: 79, need: 4, rh: 'calm' }),
      coMel('④ 問いのおわり', '3〜4小節目に音を3つ。さいごは ★ の「レ」か「ソ」でのばすと、「？」の形になるよ。', '4小節目の和音は G（ソ・シ・レ）。その音で止まると、まだ先がある感じがします。', 2, 3, { lo: 67, hi: 79, need: 3, end: [2, 7], rh: 'calm' }),
      coCopy('⑤ 答えのはじまり', '答えは、問いと同じはじまりにするよ。ボタンで5〜6小節目に写そう。', '前半と後半のはじまりを同じにすると、まとまった1つの曲に聞こえます。ちがうのは、終わり方だけ。', 0, 4, 2, { after: '写せた！ここは変えなくてOK。つぎで終わり方を作るよ' }),
      coMel('⑥ 答えのおわり', '7〜8小節目に音を3つ。さいごは ★ の「ド」で終わろう。その前を「レ」か「シ」にすると、もっと本物らしいよ。', '「レ→ド」「シ→ド」は、主音へ帰るいちばん自然な動き。シは「導音（どうおん）」といって、ドに行きたがる音です。', 6, 7, { lo: 67, hi: 79, need: 3, end: 0, rh: 'calm' }),
      coPlay('⑦ 通して聞く', '▶ をおして聞いてみよう。4小節目で「？」、8小節目で「。」と聞こえるかな？', 'できた曲は、上の「楽譜」に切りかえると、五線譜で見たり印刷したりできます。'),
      CO_END,
    ],
  },
  house: {
    name: 'ハウス・テクノ', icon: '🎧', lv: 2, desc: '4つ打ちのキックと、足し算・引き算で作るダンス音楽', title: 'わたしのダンストラック',
    song: { bpm: 124, bars: 16, key: 9, scale: 'minor' },
    kit: 'edm', compRole: 'comp',
    tracks: [['drum', 'drum', { kit: 'edm' }], ['bass', 'melody', { inst: 'sbass1', range: 'bass' }], ['comp', 'melody', { inst: 'synpluck', range: 'wide' }], ['lead', 'melody', { inst: 'lead4', range: 'soprano' }]],
    act: (d, part, b) => {
      const a = d.arr || 'full';
      if (d.riffEdit && part === 'lead') return b === 0;
      if (a === 'add') return part === 'kick' || part === 'hat' ? true : part === 'clap' ? b >= 4 : part === 'bass' ? b >= 4 : part === 'comp' ? b >= 8 : b >= 12;
      if (a === 'break') return b >= 8 && b < 12 ? part === 'comp' || part === 'hat' : part === 'lead' ? b >= 4 : true;
      return true;
    },
    drumAt(d, b) {
      if (!d.kick) return null;
      const H = { basic: { hihatE: '..x...x...x...x.', clapE: '....X.......X...' }, busy: { hihatE: 'x.xxx.xxx.xxx.xx', clapE: '....X.......X...' }, open: { ohatE: '..x...x...x...x.', clapE: '....X.......X...', hihatE: 'x...x...x...x...' } }[d.hat];
      const P = {};
      if (this.act(d, 'kick', b)) P.kick808 = 'X...X...X...X...';
      if (H) for (const id in H) if (this.act(d, id === 'clapE' ? 'clap' : 'hat', b)) P[id] = H[id];
      if (b % 8 === 0 && b > 0 && d.hat) P.crashE = 'X...............';
      return P;
    },
    after(d) {
      const tr = coTr('lead'); if (!tr || !d.riff) return;
      tr.notes = [];
      for (let b = 0; b < song.bars; b++) if (this.act(d, 'lead', b)) for (const n of (d.riff2 && b >= 24 ? d.riff2 : d.riff)) tr.notes.push({ s: barStart(b) + n[0], p: n[1], l: n[2] });
    },
    steps: [
      coPick('どっちを作る？', 'ダンス音楽は「くり返し」と「足し算・引き算」の音楽。同じ型を鳴らしつづけて、音を足したり引いたりして変化をつけます。まず種類をえらぼう。', 'ハウスは1980年代のシカゴ、テクノはデトロイトで生まれました。どちらも「ドン・ドン・ドン・ドン」と同じ速さで鳴るキックが土台です。', 'kind', [{ k: 'house', name: 'ハウス', sub: 'テンポ124・明るめ', ap: (d) => { d.kind = 'house'; song.bpm = 124; const c = coTr('comp'); if (c) c.inst = 'synpluck'; } }, { k: 'techno', name: 'テクノ', sub: 'テンポ132・かため', ap: (d) => { d.kind = 'techno'; song.bpm = 132; const c = coTr('comp'); if (c) c.inst = 'supersaw'; } }], { listen: false }),
      {
        kind: 'do', t: '① キックを置く', say: 'まずはキック（ドン）。1小節目の、光っている4つのマスをおそう。', why: '1拍に1回キックが鳴るのを「4つ打ち」といいます。ハウスやテクノの心ぞうです。おどる人は、このキックに合わせて足をふみます。', role: 'drum', bars: [0, 0], glow: 'grid',
        guide: () => ({ cells: [0, 48, 96, 144].map((s) => ({ row: 'kick808', s, l: 12, dot: true })), labels: [], range: [0, 192] }),
        ok: () => { const g = (coTr('drum') || { grid: {} }).grid.kick808 || {}; return [0, 48, 96, 144].every((s) => g[s]); },
        count: () => { const g = (coTr('drum') || { grid: {} }).grid.kick808 || {}; return `${[0, 48, 96, 144].filter((s) => g[s]).length} / 4`; },
        help: () => { const tr = coTr('drum'); if (tr) { tr.grid.kick808 = tr.grid.kick808 || {}; [0, 48, 96, 144].forEach((s) => { tr.grid.kick808[s] = 2; }); } },
        helpName: '🪄 せんせいにおまかせ', hint: () => 'ドン・ドン・ドン・ドン！「つぎへ」で、のこりの小節にも先生が入れておくよ',
        leave: (d) => { d.kick = 1; }, rebuild: true,
      },
      coPick('② ハイハットとクラップ', 'キックのあいだに「チッ」を入れよう。3つから、すきなものをえらんでね。', 'キックのない所（うら拍）にハイハットを入れると「ドン・チッ・ドン・チッ」と体がゆれるリズムに。クラップ（手びょうし）は2拍目と4拍目に入れます。', 'hat', [{ k: 'basic', name: 'うら打ち', sub: 'きほん' }, { k: 'busy', name: 'こまかく', sub: 'いそがしい' }, { k: 'open', name: 'ひらいた音', sub: 'のびる「チー」' }]),
      coPick('③ コードをえらぶ', '4つのコードを、ずっとくり返すよ。色をえらぼう。', 'ダンス音楽は、4つのコードをずっとくり返すことが多いです。コードを変えないから、音色や、足し引きの変化が目立ちます。', 'prog', coProgPick([['せつない', 'Am F C G'], ['暗くてクール', 'Am Am F G'], ['のぼっていく', 'Am G F G']]), { before: (d) => { d.comp = d.comp || 'stab'; } }),
      coPick('④ ベースをえらぶ', '低い音を足そう。キックとぶつからない型がポイント。', 'キックのない所にベースを置くと、音がぶつからず、気持ちよくはねます。これが「うら打ちベース」。', 'bass', [{ k: 'off', name: 'うら打ち', sub: 'ハウスの定番' }, { k: 'pulse', name: 'こまかくきざむ', sub: 'テクノ風' }, { k: 'oct', name: 'オクターブ', sub: 'とびはねる' }]),
      {
        ...coMel('⑤ リフを作る', 'リード（目立つ音）で、1小節だけの短いフレーズ＝「リフ」を作ろう。1小節目に音を3つ。色のついた行がおすすめ。', '短いフレーズを何度もくり返すと、頭に残ります。音は少ないほうが、かっこよく聞こえます。', 0, 0, { role: 'lead', lo: 69, hi: 81, need: 3, rh: 'rock' }),
        enter: (d) => { if (!d.riffEdit) { d.riffEdit = 1; return true; } }, leave: (d) => { d.riff = coBarNotes(coTr('lead'), 0, 0).map((n) => [n.s, n.p, n.l]); d.riffEdit = 0; }, rebuild: true,
      },
      coPick('⑥ 組み立てる', 'さいごに、16小節の中で「いつ・何を鳴らすか」を決めよう。これがダンス音楽の作曲のいちばん大事な所！', '「だんだん足す」と盛り上がり、「いちど引く（ブレイク）」と、もどった時にもっと盛り上がります。DJは、この足し引きでフロアをわかせます。', 'arr', [{ k: 'add', name: 'だんだん足す', sub: '4小節ごとに1つふえる' }, { k: 'break', name: 'いちど引く', sub: 'まん中でキックが消える' }, { k: 'full', name: 'ずっと全部', sub: 'くり返しを楽しむ' }]),
      coPlay('⑦ 通して聞く', '▶ をおして聞いてみよう。音がふえたり、へったりする所に注目！', '上の「曲の地図」を見ると、どの小節でどの楽器が鳴っているかが、ひと目でわかります。'),
      CO_END,
    ],
  },
  blues: {
    name: 'ブルース', icon: '🎷', lv: 2, desc: '決まった「12小節の型」にのせて、呼びかけと答えを作る', title: 'わたしのブルース',
    song: { bpm: 96, bars: 12, key: 0, scale: 'blues', swing: 1 },
    tracks: [['mel', 'melody', { inst: 'sax' }], ['chord', 'chord', { inst: 'epiano', pattern: 'beat', vol: 0.45, bassOn: false }], ['bass', 'melody', { inst: 'acbass', range: 'bass' }], ['drum', 'drum', {}]],
    drumAt: (d) => (d.drum ? CO_DR[d.drum] : null),
    steps: [
      coTell('ブルースの作り方', 'ブルースは「12小節の型」が決まっています。型どおりにコードをならべれば、もうブルース！ リズムは「タッカ・タッカ」とはねます。', 'ブルースは、100年以上前にアメリカで生まれた音楽。ロックもジャズも、ここから生まれました。'),
      coPick('① 12小節の型をえらぶ', 'コードのならべ方は、ほとんど決まっているよ。3つの型から、えらぼう。', 'C7を4小節 → F7を2小節 → C7を2小節 → G7 → F7 → C7。世界中のブルースが、この型です。ぜんぶ「7」のつくコードなのが、ブルースの味。', 'prog', coProgPick([['きほんの型', 'C7 C7 C7 C7 F7 F7 C7 C7 G7 F7 C7 C7', 'まずはこれ'], ['2小節目で動く', 'C7 F7 C7 C7 F7 F7 C7 C7 G7 F7 C7 C7', 'クイック・チェンジ'], ['さいごで折り返す', 'C7 C7 C7 C7 F7 F7 C7 C7 G7 F7 C7 G7', 'もう1回くり返したくなる']]), { pro: '度数で書くと Ⅰ7×4｜Ⅳ7×2｜Ⅰ7×2｜Ⅴ7｜Ⅳ7｜Ⅰ7｜Ⅰ7（またはⅤ7）。さいごのⅤ7を「ターンアラウンド」といいます。' }),
      coPick('② はねるリズムをえらぶ', 'ドラムをえらぼう。どれも「タッカ・タッカ」とはねるよ。', '8分音符の前を長く、後ろを短くひくのが「シャッフル」。この曲は、置いた音が自動ではねるようにしてあります。', 'drum', coDrumPick([['shuffle', 'シャッフル', 'きほん'], ['slowbl', 'ゆったり', 'スロー・ブルース'], ['ride', 'シンバルで', 'ジャズ風']])),
      coPick('③ ベースをえらぶ', 'ベースの歩き方をえらぼう。', '「ウォーキング・ベース」は、1拍に1つずつ、コードの音を歩くように上がり下がりします。', 'bass', [{ k: 'walk', name: '歩くベース', sub: 'ウォーキング' }, { k: 'boogie', name: 'ブギ', sub: 'にぎやか' }, { k: 'root4', name: 'どっしり', sub: 'ルートだけ' }]),
      coMel('④ 呼びかけを作る', '歌のかわりにサックスで「呼びかけ」を作ろう。1〜2小節目に音を3つ。マス目にはブルースの音だけが出ているので、どこに置いても合うよ。', 'ブルース音階（ド・ミ♭・ファ・ソ♭・ソ・シ♭）は、明るいコードの上で、少し暗い音を鳴らすのがミソ。この「にごり」がブルースらしさです。', 0, 1, { lo: 60, hi: 75, need: 3, rh: 'blues', free: true }),
      coCopy('⑤ もう1回、呼びかける', '5〜6小節目で、同じ呼びかけをもう1回！ボタンで写そう。', 'ブルースの歌は「AAB」の形。同じことを2回言って、3回目に答えを言います。下のコードが変わるので、同じメロディでも、ちがって聞こえます。', 0, 4, 2, { after: '写せた！同じメロディなのに、下のコードが F7 に変わると、ふんいきが変わるよ' }),
      coMel('⑥ 答えを作る', '9〜10小節目は「答え」。さっきとちがう形で音を3つ置いて、さいごは ★ の「ド」で終わろう。', '2回の呼びかけのあと、3回目で「オチ」を言うのがブルース。主音（ド）で終わると、話が終わった感じになります。', 8, 9, { lo: 60, hi: 75, need: 3, end: 0, rh: 'blues', free: true }),
      coPlay('⑦ 通して聞く', '▶ をおして聞こう。3〜4・7〜8・11〜12小節目は、わざと休みにしてあるよ。', '歌が休んでいる間に、楽器が答える。これを「コール＆レスポンス（呼びかけと答え）」といいます。空いている所に、あとで合いの手を入れてもOK。'),
      CO_END,
    ],
  },
  rock: {
    name: 'ロック', icon: '🎸', lv: 2, desc: 'パワーコードとリフで作る、力強い曲', title: 'わたしのロック',
    song: { bpm: 132, bars: 8, key: 9, scale: 'minor' },
    names: { comp: 'ギター', lead: 'リードギター' }, compRole: 'comp',
    tracks: [['lead', 'melody', { inst: 'eguitar', range: 'soprano' }], ['comp', 'melody', { inst: 'rockguitar', range: 'wide', vol: 0.6 }], ['bass', 'melody', { inst: 'ebass', range: 'bass' }], ['drum', 'drum', {}]],
    drumAt: (d, b) => (d.drum ? coCrash(CO_DR[d.drum], b, 4) : null),
    steps: [
      coTell('ロックの作り方', 'ロックは「パワーコード」と「リフ」。ひずんだギターで、同じ型を力強くくり返します。', 'ロックは、ブルースを速く・大きな音でひいた所から始まりました。ギター・ベース・ドラムの3つが基本の楽器です。'),
      coPick('① ギターのコードをえらぶ', 'まずギターの伴奏。3つの中から、かっこいいと思うものをえらぼう。', '「パワーコード」は、ルートと5度の2つの音だけ。明るい・暗いを決める音がないので、ひずませても、にごりません。', 'prog', coProgPick([['おりていく', 'Am G F G'], ['王道', 'Am F C G'], ['まっすぐ', 'Am C G Am']]), { before: (d) => { d.comp = d.comp || 'power8'; } }),
      coPick('② ドラムをえらぶ', 'ドラムをえらぼう。小節の頭には、シンバル（クラッシュ）を先生が入れておくよ。', 'バスドラ＝1・3拍、スネア＝2・4拍の「8ビート」をしっかりたたくのがロック。4小節ごとの頭にクラッシュを入れると、区切りがはっきりします。', 'drum', coDrumPick([['rock8', '8ビート', 'きほん'], ['tom', 'ドコドコ', 'タムで力強く'], ['half', 'ゆったり重く', 'ハーフタイム']])),
      coPick('③ ベースをえらぶ', 'ベースをえらぼう。', 'ロックのベースは、ギターと同じルートを8分できざむのが王道。ギターとベースが同じ動きをすると、太く聞こえます。', 'bass', [{ k: 'root8', name: '8分できざむ', sub: '王道' }, { k: 'oct', name: 'オクターブ', sub: 'はねる' }, { k: 'root4', name: 'どっしり', sub: '重い' }]),
      coMel('④ リフを作る', 'リードギターで、曲の顔になる短いフレーズ＝「リフ」を作ろう。1小節目に音を4つ。色のついた行だけで作ると、ロックらしくなるよ。', '色のついた行は「ラ・ド・レ・ミ・ソ」の5つの音（ペンタトニック）。ロックのギターソロは、ほとんどこの5つの音でできています。', 0, 0, { role: 'lead', lo: 64, hi: 79, need: 4, rh: 'rock', pcs: [9, 0, 2, 4, 7] }),
      coCopy('⑤ リフをくり返す', 'リフは、くり返すほどかっこいい！ボタンで、2〜4小節目にも入れよう。', '同じリフの下で、コードだけが変わっていく。これがロックの気持ちよさです。', 0, 1, 1, { role: 'lead', also: [2, 3], actName: '📋 リフを4回くり返す', after: 'いいね！コードが変わっても、リフは同じ。これがロックの形' }),
      coMel('⑥ サビを作る', '5〜8小節目はサビ。リフより高い所で音を5つ置いて、さいごは ★ の「ラ」で長くのばそう。', 'サビでは、こまかいリフをやめて、高くて長い音を使うと、広がって聞こえます。', 4, 7, { role: 'lead', lo: 69, hi: 84, need: 5, end: 9, rh: 'rock' }),
      coTonePick('⑦ ギターの音をえらぶ', 'さいごに、ギターの「ひずみ」をえらぼう。', 'ひずみ（ディストーション）は、アンプの音を大きくしすぎて音が割れたのが始まり。その「割れた音」がかっこいい、となってロックの音になりました。', 'comp', [['crunch', 'ひずみ', 'ロック'], ['heavy', 'はげしいひずみ', 'ハードロック'], ['normal', 'きれいな音', 'ひずみなし']]),
      coPlay('⑧ 通して聞く', '▶ をおして、さいしょから聞いてみよう！', '「音のキャラクター」を開くと、ひずみの強さや、ひびきを、もっと細かく変えられます。'),
      CO_END,
    ],
  },
  wafu: {
    name: '和風', icon: '🏮', lv: 1, desc: '5つの音だけで作る、日本のメロディ', title: 'わたしの和のうた',
    song: { bpm: 84, bars: 8, key: 0, scale: 'penta' },
    names: { comp: 'こと', drum: 'たいこ' }, kit: 'wa', compRole: 'comp',
    tracks: [['mel', 'melody', { inst: 'shinobue' }], ['comp', 'melody', { inst: 'koto', range: 'wide', vol: 0.6 }], ['drum', 'drum', { kit: 'wa' }]],
    drumAt: (d, b) => (d.drum ? CO_DR[d.drum] || {} : null),
    steps: [
      coTell('和風の曲の作り方', '和風の曲は「5つの音」でできています。ドレミファソラシの7つから2つぬくと、とたんに日本の音になるよ。メロディが主役なので、メロディから作ります。', '日本の古い音楽は、和音（コード）をほとんど使いません。1本のメロディと、「間（ま）」を大切にします。'),
      coPick('① 音階をえらぶ', 'どの「5つの音」を使うか、えらぼう。', '「ヨナ抜き」は、4番目（ファ）と7番目（シ）をぬいた音階。「赤とんぼ」「夕焼け小焼け」などが、この音階です。', 'sc', [['penta', 0, 'ヨナ抜き', '明るい・童謡'], ['minyo', 9, '民謡', '力強い・お祭り'], ['miyako', 4, '都節', 'しっとり・お琴']].map(([sc, key, name, sub]) => ({ k: sc, name, sub, ap: (d) => { d.sc = sc; song.scale = sc; song.key = key; d.chords = null; } })), { listen: false, sound: () => { const c = ensureAudio(); coScale(60 + song.key, 72 + song.key).forEach((p, i) => Sound.playNote(c, previewOut, 'shinobue', p + 12, c.currentTime + 0.02 + i * 0.22, 0.22, 0.7, true)); }, pro: 'ヨナ抜き＝ド・レ・ミ・ソ・ラ／民謡＝ラ・ド・レ・ミ・ソ／都節＝ミ・ファ・ラ・シ・ド。都節の「ミ→ファ」「シ→ド」の半音が、しっとりした感じを出します。' }),
      coPick('② 楽器をえらぶ', 'メロディをふく楽器をえらぼう。', '篠笛（しのぶえ）はお祭りの笛、尺八（しゃくはち）は竹のたて笛、箏（こと）は13本の糸をはじく楽器です。', 'inst', [['shinobue', '篠笛', 'お祭りの笛'], ['shakuhachi', '尺八', 'しぶい・息の音'], ['koto', '箏（こと）', 'はじく音']].map(([k, name, sub]) => ({ k, name, sub, ap: (d) => { d.inst = k; const tr = coTr('mel'); if (tr) tr.inst = k; } })), { listen: false, sound: (k) => [72, 69, 67].forEach((p, i) => { const c = ensureAudio(); Sound.playNote(c, previewOut, k, p + (SCALES[song.scale].steps.includes((p - song.key + 120) % 12) ? 0 : 1), c.currentTime + 0.02 + i * 0.3, 0.3, 0.7, true); }) }),
      coMel('③ メロディのはじまり', '1〜2小節目に音を3つ置こう。マス目には5つの音しか出ていないので、どこに置いても和風になるよ。長い音を多めに。', '和の音楽は「間（ま）」が大事。音をつめこまず、のばす音や休みを入れると、それらしくなります。', 0, 1, { lo: 64, hi: 81, need: 3, rh: 'wa', free: true }),
      coCopy('④ まねをする', '3〜4小節目は、さっきのまね。ボタンで写そう。', 'わらべうたや民謡は、同じ形のくり返しでできています。くり返すと、おぼえやすく、歌いやすくなります。', 0, 2, 2),
      coMel('⑤ 山を作る', '5〜6小節目は、高いほうへ上がって、曲の「山」を作ろう。音を3つ。', '曲のまん中より少し後ろに、いちばん高い音を置くと、自然な盛り上がりになります。', 4, 5, { lo: 69, hi: 86, need: 3, rh: 'wa', free: true, up: true }),
      { ...coMel('⑥ おわりを作る', '7〜8小節目は、下がってきて、★ の音で長くのばして終わろう。音を2つ以上。', '★ は、この音階の中心の音（主音）。そこにもどって長くのばすと、「おしまい」の感じになります。', 6, 7, { lo: 60, hi: 76, need: 2, rh: 'wa', free: true }), dynEnd: true },
      coPick('⑦ 伴奏をえらぶ', 'お琴の伴奏を足そう。', '和の伴奏は、コードを変えずに、中心の音と5度上の音をずっと鳴らすことが多いです（ドローン）。メロディが自由に動けます。', 'comp', [{ k: 'drone', name: 'ポロン…', sub: 'ゆったり' }, { k: 'shami', name: 'チャンチャン', sub: '三味線風にきざむ' }]),
      coPick('⑧ 太鼓をえらぶ', 'さいごに太鼓。なしでもいいよ。', '和太鼓は「ドン（大きい太鼓）」と「カッ・テン（しめ太鼓）」の組み合わせ。お祭りでは、鉦（かね）も入ります。', 'drum', coDrumPick([['taiko', 'ドン・テテン', 'おちついた'], ['matsuri', 'お祭り', 'にぎやか'], ['none', 'なし', 'しずかに']])),
      coPlay('⑨ 通して聞く', '▶ をおして、さいしょから聞いてみよう！', '上の「楽譜」から、篠笛の指づかいや、三味線の文化譜でも見られます。'),
      CO_END,
    ],
  },
  game: {
    name: 'ゲーム音楽', icon: '🎮', lv: 2, desc: 'ピコピコ音と速いアルペジオで作る、8ビットの曲', title: 'わたしのゲーム音楽',
    song: { bpm: 150, bars: 8, key: 0, scale: 'major' },
    compRole: 'arp',
    tracks: [['mel', 'melody', { inst: 'chip', real: false }], ['arp', 'melody', { inst: 'chip2', range: 'wide', vol: 0.45, real: false }], ['bass', 'melody', { inst: 'chip3', range: 'bass', real: false }], ['drum', 'drum', { real: false }]],
    drumAt: (d) => (d.drum ? CO_DR[d.drum] : null),
    steps: [
      coTell('ゲーム音楽の作り方', 'むかしのゲーム機は、同時に「3つの音＋ザッという音」しか出せませんでした。その中でのくふうが、ゲーム音楽の味。同じくふうで作ってみよう！', '1980年代のゲーム機の音楽を「チップチューン」といいます。メロディ・アルペジオ・ベースの3つと、ノイズのドラムで作ります。'),
      coPick('① 場面をえらぶ', 'どんな場面の曲にする？ コードの流れが決まるよ。', 'ゲームの曲は、ずっとくり返して流れます。さいごのコードを G（帰りたくなる音）にしておくと、最初の C にきれいにつながります。', 'prog', coProgPick([['草原をすすむ', 'C G Am F C G F G', '明るい'], ['ぼうけん', 'C F G C Am F G G', 'ゆうかん'], ['ボスとたたかう', 'Am G F G Am G F E', 'ピンチ']]), { before: (d) => { d.comp = d.comp || 'arp16'; } }),
      coPick('② アルペジオをえらぶ', 'コードの音を、1つずつ速く鳴らすよ。型をえらぼう。', '和音を同時に鳴らせないので、コードの音を1つずつ速く鳴らして、和音のように聞かせます。これが「アルペジオ」。ゲーム音楽のいちばんの特ちょうです。', 'comp', [{ k: 'arp16', name: 'はやく上へ', sub: '16分音符' }, { k: 'arpud', name: '上がって下がる', sub: '波のよう' }, { k: 'arp8', name: 'ゆっくり', sub: '8分音符' }]),
      coPick('③ ベースをえらぶ', 'ベースをえらぼう。', 'ベースがオクターブ（同じ名前の高い音と低い音）をとびはねると、ゲームらしい元気さが出ます。', 'bass', [{ k: 'oct', name: 'とびはねる', sub: 'オクターブ' }, { k: 'root8', name: 'きざむ', sub: '8分音符' }, { k: 'root4', name: 'どっしり', sub: '4分音符' }]),
      coPick('④ ドラムをえらぶ', 'ザッ・ザッというノイズのドラムをえらぼう。', 'むかしのゲーム機には太鼓の音がなく、「ザー」というノイズを短く切って、ドラムのかわりにしていました。', 'drum', coDrumPick([['game1', 'はしる', 'きほん'], ['game2', 'とびはねる', 'ジャンプ！'], ['game3', 'いそげ！', 'こまかい']])),
      coMel('⑤ メロディのはじまり', 'メロディの出番！1〜2小節目に音を4つ置こう。色のついた行をえらぶと、かならず合うよ。', 'ゲームの曲は、何百回も聞くことになります。短くて、口ずさめるメロディがいちばん。', 0, 1, { lo: 67, hi: 81, need: 4, rh: 'game' }),
      coCopy('⑥ まねをする', '3〜4小節目は、さっきのまね！ボタンで写そう。', '短いフレーズをくり返すと、すぐにおぼえてもらえます。有名なゲームの曲も、ほとんどがくり返しです。', 0, 2, 2),
      { ...coMel('⑦ 後半を作る', '5〜8小節目に音を6つ。さいごは ★ の音で止めると、最初にもどりたくなるよ。', 'ゲームの曲は終わらずに、最初へもどってくり返します（ループ）。さいごを「まだ続く」音にしておくのがコツです。', 4, 7, { lo: 67, hi: 84, need: 6, rh: 'game' }), dynEnd: true },
      coPlay('⑧ 通して聞く', '▶ をおして聞いてみよう。上の「くり返し」ボタンをおすと、ゲームのようにずっと流れるよ。', '「じぶんで音を作る（シンセ）」を開くと、ピコピコ音の波の形から、自分で作れます。'),
      CO_END,
    ],
  },
};
// さいごの音が、えらんだ音階やコードで変わる歩（★を、そのときに決める）
function coDynEnd(s) {
  if (!s || !s.dynEnd || !s.o) return s;
  const b1 = s.bars[1];
  const end = s.o.free ? [song.key] : [...coTones(b1)];
  const base = coMel(s.t, s.say, s.why, s.bars[0], b1, { ...s.o, role: s.role, end });
  return { ...base, dynEnd: true };
}
const coCur = () => coDynEnd(coStep());

/* ---------- はじめる・進む・もどる ---------- */
function coStart(g) {
  const R = CO_RECIPES[g]; if (!R) return;
  const s = newSong();
  Object.assign(s, R.song, { title: R.title });
  s.tracks = R.tracks.map(([role, type, o]) => newTrack(type, { name: (R.names && R.names[role]) || CO_ROLE[role], co: role, ...o }));
  const dlg = $('#dlgCoach'); if (dlg && dlg.open) dlg.close();
  const st = $('#dlgStart'); if (st && st.open) st.close();
  loadSong(s);
  if (typeof mission !== 'undefined' && mission.on) { mission.on = false; renderMission(); }
  setView('grid');
  Object.assign(coach, { on: true, g, lv: 1, i: 0, d: {}, mini: false, min: false, done: false, played: false, praise: '' });
  coEnter();
}
function coEnterKeep() { coach.keep = true; coEnter(); coach.keep = false; }
function coEnter() {
  const s = coCur(); if (!s) return;
  coach.played = false; coach.praise = '';
  if (player.on) stop();
  if (s.kind === 'play') ui.startTick = 0;
  if (s.enter && !coach.keep) coBuild('きみも作曲家', () => s.enter(coach.d));
  if (s.role) { const i = song.tracks.indexOf(coTr(s.role)); if (i >= 0 && i !== cur) selectTrack(i); if (ui.view !== 'grid') setView('grid'); if (isPhone && typeof setPhoneView === 'function') setPhoneView('edit'); }
  if (s.bars && s.role) coScroll(s);
  coach.mini = !!(isPhone && s.kind === 'do' && s.glow === 'grid');
  coach.min = false;
  { const pm = $('#phoneMore'); if (pm) pm.classList.remove('open'); }
  coSave(); coRender(); draw();
  clearInterval(coach.timer); coach.timer = setInterval(coTick, 350);
}
function coScroll(s) {
  const sc = $('#scroller'), tr = coTr(s.role); if (!sc || !tr) return;
  sc.scrollLeft = Math.max(0, barStart(s.bars[0]) * ppt() - 8);
  if (tr.type === 'melody' && s.guide) {
    const rows = rowsFor(tr);
    { const mid = s.mid || 67; const ri = rows.findIndex((r) => r.p <= mid); if (ri >= 0) sc.scrollTop = Math.max(0, ri * rowH(tr) - (sc.clientHeight - RH) / 2); }
  }
}
function coDoneNow() {
  const s = coCur(); if (!s) return false;
  try {
    if (s.kind === 'tell' || s.kind === 'end') return true;
    if (s.kind === 'pick') return coach.d[s.key] != null;
    if (s.kind === 'play') return coach.played;
    if (s.role && !coTr(s.role)) return true;
    return !!s.ok();
  } catch (e) { return true; }
}
function coNext() {
  const R = coRecipe(), s = coCur(), ST = coSteps(); if (!R || !coDoneNow()) return;
  if (s.leave) s.leave(coach.d);
  if (s.rebuild) coBuild('きみも作曲家');
  if (coach.i >= ST.length - 1) return coClose(true);
  coach.i++;
  coEnter();
  if (coCur().kind === 'end') { stop(); if (typeof cheer === 'function') cheer(true); }
}
function coBack() { if (coach.i > 0) { coach.i--; coEnter(); } }
function coClose(fin) {
  coach.on = false; clearInterval(coach.timer);
  $$('.coachGlow').forEach((e) => e.classList.remove('coachGlow'));
  const p = $('#coPtr'); if (p) p.remove();
  const box = $('#coach'); if (box) box.remove();
  const bub = $('#coBubble'); if (bub) bub.remove();
  if (fin) lsSet(CO_KEY, ''); else lsSet(CO_KEY, coState());
  draw();
  if (!fin) toast('先生はお休み。メニューの「きみも作曲家」から、つづきができます');
}
function coPickDo(k) {
  const s = coCur(); const o = s.opts.find((x) => x.k === k); if (!o) return;
  coBuild(s.t, () => { if (s.before) s.before(coach.d); if (o.ap) o.ap(coach.d); coach.d[s.key] = k; });
  coach.praise = '';
  coSave(); coRender();
  if (s.sound) { try { s.sound(k); } catch (e) { /* 音が出なくても進める */ } }
  else if (s.listen !== false) { ui.startTick = 0; play(); }
}

/* ---------- 画面 ---------- */
const CO_PRAISE = ['できた！👏', 'いいね！✨', 'その調子！🎵', 'ばっちり！👍', 'すごい！🌟'];
function coRender() {
  let box = $('#coach');
  if (!coach.on) { if (box) box.remove(); return; }
  const R = coRecipe(), s = coCur(), ST = coSteps(), n = ST.length;
  // しまってあるとき：小さな丸いボタンだけ
  let bub = $('#coBubble');
  if (coach.min) {
    if (box) box.remove();
    if (!bub) { bub = document.createElement('button'); bub.id = 'coBubble'; bub.type = 'button'; bub.title = '先生をもどす'; document.body.appendChild(bub); bub.onclick = () => { coach.min = false; coach.mini = false; coRender(); }; }
    coach.done = coDoneNow(); coach.ver = version; coStat(); coGlow();
    return;
  }
  if (bub) bub.remove();
  if (!box) { box = document.createElement('div'); box.id = 'coach'; box.setAttribute('role', 'region'); box.setAttribute('aria-label', '作曲の先生'); document.body.appendChild(box); }
  const whyOpen = box.querySelector('.cowhy') && box.querySelector('.cowhy').open && box.dataset.i === String(coach.i);
  box.dataset.i = coach.i;
  box.className = 'coach' + (coach.mini ? ' cosmall' : '');
  const dots = ST.map((_, i) => `<i class="${i < coach.i ? 'ok' : i === coach.i ? 'now' : ''}"></i>`).join('');
  let mid = '';
  if (s.kind === 'pick') mid = `<div class="copick${coach.d[s.key] == null ? ' need' : ''}">${s.opts.map((o) => `<button class="cocard${coach.d[s.key] === o.k ? ' on' : ''}" data-k="${o.k}"><b>${s.listen === false && !s.sound ? '' : '🔊 '}${escapeHtml(o.name)}</b><small>${escapeHtml(o.sub || '')}</small></button>`).join('')}</div>`;
  if (s.kind === 'do' && s.act) mid = `<div class="coacts"><button id="coAct" class="tbtn accent">${s.actName}</button></div>`;
  if (s.kind === 'end') mid = `<label class="coname">曲の名前 <input id="coTitle" maxlength="40" value="${escapeHtml(song.title)}"></label><div class="coacts wrap"><button class="tbtn accent" id="coListen">▶ 聞く</button><button class="tbtn" id="coShare">📤 送る</button></div><p class="cosub">このあとは自由！ ここから先は、開くとどんどん細かくさわれます。</p><div class="coacts wrap"><button class="mini" id="coTone">🎨 音のキャラクター</button><button class="mini" id="coFin">✨ おまかせ仕上げ</button><button class="mini" id="coAgain">🎓 べつのジャンルも作る</button></div>${coMoreNext() ? `<div class="comore"><b>🚀 ${coach.lv === 1 ? 'もう少し、ふみこんでみる？' : 'さらに、1曲に仕上げてみる？'}</b><small>${coMoreNext().desc}</small><button id="coMore" class="tbtn primary">レベル${coach.lv + 1}をやってみる ▶</button></div>` : ''}`;
  box.innerHTML = `<div class="cohead"><span class="coface" aria-hidden="true">🧑‍🏫</span><b>${R.icon} ${R.name}${coLvName(coach.lv)}</b><span class="costep">${coach.i + 1} / ${n}</span>${coach.mini ? '<button id="coBig" class="coic" title="大きくする" aria-label="大きくする">▲</button>' : ''}<button id="coMini" class="coic" title="先生をしまう（丸いボタンをおすと、もどります）" aria-label="先生をしまう">▼</button><button id="coX" class="coic" title="先生をとじる（つづきは、メニューの「きみも作曲家」から）" aria-label="先生をとじる">✕</button></div>
    <div class="codots" aria-hidden="true">${dots}</div>
    <div class="cobody"><h4>${s.t}</h4><p class="cosay">${s.say}</p>${mid}<p class="costat" id="coStat" aria-live="polite"></p>
    ${s.why ? `<details class="cowhy"${whyOpen ? ' open' : ''}><summary>💡 どうして？（セオリー）</summary><p>${s.why}</p>${s.pro ? `<p class="copro"><b>もっとくわしく</b>　${s.pro}</p>` : ''}</details>` : ''}</div>
    <div class="cofoot">${coach.i > 0 && s.kind !== 'end' ? '<button id="coBack" class="tbtn">◀ もどる</button>' : '<span></span>'}${s.help ? `<button id="coHelp" class="tbtn" title="むずかしいときは、先生がお手本を入れます（何回おしても、ちがう案が出ます）">${s.helpName}</button>` : ''}<button id="coNext" class="tbtn primary">${s.kind === 'end' ? 'おわる' : 'つぎへ ▶'}</button></div>`;
  const on = (id, fn) => { const e = box.querySelector(id); if (e) e.onclick = fn; };
  on('#coX', () => coClose(false));
  on('#coMini', () => { coach.min = true; coRender(); });
  on('#coBig', () => { coach.mini = false; coRender(); });
  on('#coNext', coNext); on('#coBack', coBack);
  on('#coHelp', () => { coBuild(s.t + '（おまかせ）', () => s.help(), false); coTick(true); });
  on('#coAct', () => { coBuild(s.t, () => s.act(), false); coTick(true); });
  box.querySelectorAll('.cocard').forEach((b) => (b.onclick = () => coPickDo(b.dataset.k)));
  if (coach.mini) box.querySelector('.cobody').onclick = (e) => { if (!e.target.closest('button,summary,input')) { coach.mini = false; coRender(); } };
  if (s.kind === 'end') {
    const ti = box.querySelector('#coTitle');
    ti.onchange = () => { const v = ti.value.trim().slice(0, 40); if (v && v !== song.title) { edit(() => { song.title = v; }, '曲の名前'); if (typeof renderSettings === 'function') renderSettings(); } };
    on('#coListen', () => { ui.startTick = 0; play(); });
    on('#coShare', () => { const b = $('#btnShare'); if (b) b.click(); });
    on('#coTone', () => { if (typeof gbToneOpen === 'function') gbToneOpen(cur); });
    on('#coFin', () => { if (typeof gbFinishOpen === 'function') gbFinishOpen(); });
    on('#coAgain', () => { coClose(true); gbCoachOpen(); });
    on('#coMore', () => { if (!coMoreNext()) return; coach.lv++; coach.i = 0; coEnter(); });
  }
  coach.done = coDoneNow(); coach.ver = version;
  coStat(); coGlow();
}
function coStat() {
  const s = coCur(), el = $('#coStat'), nx = $('#coNext'), bub = $('#coBubble'); if (!s) return;
  const done = coach.done;
  if (bub) {
    const fin = done && (s.kind === 'do' || s.kind === 'play');
    bub.className = 'cobubble' + (fin ? ' ok coachGlow' : '');
    bub.innerHTML = `<span class="coface" aria-hidden="true">🧑‍🏫</span><span>${fin ? 'できた！おして、つぎへ' : s.kind === 'do' && s.count ? `先生　いま ${s.count()}` : `先生　${coach.i + 1} / ${coSteps().length}`}</span>`;
  }
  if (!el) return;
  let txt = '';
  if (s.kind === 'pick') txt = done ? 'えらべた！ほかのも聞きくらべてOK。決まったら「つぎへ」' : '👆 どれかをおしてみよう';
  else if (s.kind === 'play') txt = done ? '聞けたかな？「つぎへ」をおそう' : '👆 光っている ▶ をおそう';
  else if (s.kind === 'do') txt = done ? `${coach.praise || (coach.praise = CO_PRAISE[(coach.i + coach.g.length) % CO_PRAISE.length])}　${s.hint ? s.hint() : ''}` : (s.count ? `いま ${s.count()}` : '') + (s.act ? '　👆 光っているボタンをおそう' : '');
  el.textContent = txt;
  el.className = 'costat' + (done && s.kind !== 'tell' && s.kind !== 'end' ? ' ok' : '');
  if (nx) { nx.disabled = !done; nx.classList.toggle('coachGlow', done && s.kind !== 'end'); }
  const pk = $('#coach .copick'); if (pk) pk.classList.toggle('need', !done);
}
// 押すべき所を光らせる・指さす
function coGlow() {
  const s = coCur(); if (!coach.on || !s) return;
  let el = null;
  if (!coach.done) {
    if (s.glow === 'grid') el = $('#editorWrap');
    else if (s.glow) el = $(s.glow);
  }
  $$('.coachGlow').forEach((e) => { if (e !== el && e.id !== 'coNext' && e.id !== 'coBubble') e.classList.remove('coachGlow'); });
  if (el && el.offsetParent !== null) el.classList.add('coachGlow');
  // 指さし
  let ptr = $('#coPtr'), at = null;
  if (el && el.offsetParent !== null && !el.closest('#coach')) {
    const r = el.getBoundingClientRect();
    if (s.glow === 'grid') { if (coach.ptr && $('#cv')) { const c = $('#cv').getBoundingClientRect(); at = [c.left + coach.ptr.x, c.top + coach.ptr.y]; } }
    else at = [r.left + r.width / 2, r.bottom + 2];
  }
  if (!at) { if (ptr) ptr.remove(); }
  else {
    if (!ptr) { ptr = document.createElement('div'); ptr.id = 'coPtr'; ptr.className = 'coptr'; ptr.textContent = '👆'; ptr.setAttribute('aria-hidden', 'true'); document.body.appendChild(ptr); }
    // 先生の箱の上には出さない
    const bx = $('#coach'); if (bx && s.glow === 'grid') { const b = bx.getBoundingClientRect(); if (at[0] > b.left - 20 && at[0] < b.right + 10 && at[1] > b.top - 36) at[1] = b.top - 40; }
    ptr.style.left = `${Math.round(at[0] - 14)}px`; ptr.style.top = `${Math.round(at[1])}px`;
  }
  // 先生の箱が、光っている所にかぶったら、反対がわへよける
  const box = $('#coach');
  if (box && el && !el.closest('#coach') && s.glow !== 'grid') {
    const a = el.getBoundingClientRect(); box.classList.remove('left');
    const b = box.getBoundingClientRect();
    if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) box.classList.add('left');
  }
}
function coTick(force) {
  if (!coach.on) return;
  if (player.on) coach.played = true;
  const done = coDoneNow();
  if (force === true || done !== coach.done || version !== coach.ver) { coach.done = done; coach.ver = version; coStat(); }
  coGlow();
}
// マス目に、おすすめの場所を色で出す（draw から呼ばれる）
function coachDraw(g, tr, o) {
  coach.ptr = null; coach.ptrCell = null;
  if (!coach.on) return;
  const s = coCur(); if (!s || !s.guide || !s.role || tr !== coTr(s.role)) return;
  const G = s.guide(), { X, k, rh, sy, W, H, rowIndex } = o;
  g.save(); g.beginPath(); g.rect(LW, RH, W - LW, H - RH); g.clip();
  if (G.range) {
    const x0 = Math.max(LW, X(G.range[0])), x1 = Math.min(W, X(G.range[1]));
    if (x1 > x0) {
      g.fillStyle = 'rgba(255,200,0,.07)'; g.fillRect(x0, RH, x1 - x0, H - RH);
      g.strokeStyle = 'rgba(255,150,0,.8)'; g.lineWidth = 2; g.setLineDash([6, 4]); g.strokeRect(x0 + 1, RH + 1, x1 - x0 - 2, H - RH - 2); g.setLineDash([]);
      if (!coach.done && tr.type !== 'drum') coach.ptr = { x: x0 + Math.min(60, (x1 - x0) / 3), y: RH + (H - RH) * 0.45 };
    }
  }
  const has = (c) => (tr.type === 'drum' ? !!(tr.grid[c.row] && tr.grid[c.row][c.s]) : tr.notes.some((n) => n.p === c.row && n.s < c.s + c.l && n.s + n.l > c.s));
  for (const c of G.cells) {
    const ri = rowIndex.get(c.row); if (ri == null) continue;
    const x = X(c.s), w = c.l * k, y = RH + ri * rh - sy;
    if (x + w < LW || x > W || y + rh < RH || y > H) continue;
    if (c.dot) {
      if (has(c)) continue;
      g.fillStyle = 'rgba(255,170,0,.55)'; g.beginPath(); g.arc(x + w / 2, y + rh / 2, Math.min(w, rh) * 0.36, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255,140,0,.95)'; g.lineWidth = 2; g.stroke();
      if (!coach.ptr) coach.ptr = { x: x + w / 2, y: y + rh * 0.7 };
    } else if (c.star) {
      g.fillStyle = 'rgba(255,170,0,.38)'; g.fillRect(x, y + 1, w, rh - 2);
      g.strokeStyle = 'rgba(255,140,0,.95)'; g.lineWidth = 2; g.strokeRect(x + 1, y + 2, w - 2, rh - 4);
      g.fillStyle = 'rgba(200,100,0,.95)'; g.font = `${Math.min(15, rh - 6)}px "Doremi UI", sans-serif`; g.textBaseline = 'middle'; g.fillText('★', x + 5, y + rh / 2);
    } else {
      g.fillStyle = 'rgba(255,200,0,.2)'; g.fillRect(x, y + 1, w, rh - 2);
      if (!coach.done && !coach.ptrCell && x >= LW && y > RH && y < H - rh) coach.ptr = coach.ptrCell = { x: x + Math.min(w / 4, 40), y: y + rh * 0.7 };
    }
  }
  g.font = '11px "Doremi UI", sans-serif'; g.textBaseline = 'top'; g.fillStyle = 'rgba(160,90,0,.95)';
  for (const l of G.labels || []) {
    const x = X(l.s); if (x < LW - 2 || x >= W) continue;
    const txt = `おすすめ：${l.text}`, tw = g.measureText(txt).width;
    g.fillStyle = 'rgba(255,248,225,.95)'; g.fillRect(x + 30, RH + 2, tw + 10, 16);
    g.fillStyle = 'rgba(150,80,0,1)'; g.fillText(txt, x + 35, RH + 4);
  }
  g.restore();
}

/* ---------- ジャンルをえらぶ画面 ---------- */
function gbCoachOpen() {
  let dlg = $('#dlgCoach');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlgCoach'; dlg.className = 'dlg gbdlg gbcoach'; document.body.appendChild(dlg); }
  let saved = null;
  try { saved = JSON.parse(lsGet(CO_KEY, '') || 'null'); } catch (e) { saved = null; }
  const can = saved && CO_RECIPES[saved.g] && saved.title === song.title && !coach.on;
  dlg.innerHTML = `<h3>🎓 きみも作曲家<button class="close dlgx" type="button" title="閉じる" aria-label="閉じる">✕</button></h3>
    <p class="muted">先生が1歩ずつ教えます。言われたとおりに進めると、いつのまにか1曲できあがり！ ジャンルをえらんでね。</p>
    ${can ? `<button class="tbtn accent" id="coResume">▶ 「${escapeHtml(saved.title)}」のつづきから（${CO_RECIPES[saved.g].name}${coLvName(coLvOk(saved.g, saved.lv))}・${saved.i + 1}歩目）</button>` : ''}
    <div class="cogrid">${Object.entries(CO_RECIPES).map(([id, R]) => `<button class="cogenre" data-g="${id}"><span class="ci">${R.icon}</span><b>${R.name}</b><small>${R.desc}</small><em>${R.lv === 1 ? 'はじめてでも' : 'なれてきたら'}・${R.steps.length - 1}歩${R.more3 ? '＋レベル2・3' : R.more ? '＋レベル2' : ''}</em></button>`).join('')}</div>
    <p class="muted">今の曲は、自動で「マイ曲」にしまってから、新しい曲を始めます。</p>`;
  dlg.querySelector('.close').onclick = () => dlg.close();
  dlg.querySelectorAll('.cogenre').forEach((b) => (b.onclick = () => coStart(b.dataset.g)));
  const rs = dlg.querySelector('#coResume');
  if (rs) rs.onclick = () => { dlg.close(); Object.assign(coach, { on: true, g: saved.g, lv: coLvOk(saved.g, saved.lv), i: 0, d: saved.d || {}, mini: false, min: false }); coach.i = clamp(saved.i | 0, 0, coSteps().length - 1); coEnterKeep(); };
  if (!dlg.open) dlg.showModal();
}
GB_CMDS.push(['きみも作曲家（先生が1歩ずつ教える：ポップス・クラシック・ハウス・ブルース・ロック・和風・ゲーム音楽・ジャズ・ボサノバ・アンビエント・映画・ヒップホップ）', 'sakkyoku sensei coach lesson 作曲 先生 レッスン ジャンル セオリー りろん jazz bossa ambient hiphop lofi', gbCoachOpen]);
gbBtn('btnCoach', gbCoachOpen);
// 「どんな曲をつくる？」の画面にも入口を出す
if (typeof openStart === 'function') {
  const coOpenStart0 = openStart;
  openStart = function (first) {
    coOpenStart0(first);
    const box = $('#startBody');
    if (box && !box.querySelector('#tplCoach')) {
      const b = document.createElement('button');
      b.id = 'tplCoach'; b.className = 'tplcoach'; b.type = 'button';
      b.innerHTML = '<span class="ci">🎓</span><span><b>きみも作曲家</b><small>先生が1歩ずつ教えます。ジャンルをえらぶだけで、1曲できあがり</small></span>';
      b.onclick = () => { $('#dlgStart').close(); gbCoachOpen(); };
      box.insertBefore(b, box.firstChild);
    }
  };
}
