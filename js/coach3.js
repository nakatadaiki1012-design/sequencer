/* ============================================================
   きみも作曲家・その3（レベル3）
   レベル2が終わったあと、「1曲として通して聞ける形」に仕上げる段階。
   ・ポップス：イントロ・落とす所・さいごのサビで調を上げる（転調）・終わり方
   ・クラシック：もう1本の旋律（対旋律）・変奏・コーダ（アーメン終止）
   ・ハウス：32小節の構成・ドロップの前の「ため」・2つ目のリフ
   ============================================================ */

/* ---------- 部品 ---------- */
// 曲の頭に小節を足す（イントロ）。今ある音は、足した分だけ後ろへずらす
function coInsertFront(d, chords) {
  const n = chords.length, sh = barStart(n) - barStart(0);
  const full = Array.from({ length: song.bars }, (_, b) => d.chords[b % d.chords.length]);
  d.chords = chords.concat(full);
  const mv = (o) => { const out = {}; for (const b in o || {}) out[+b + n] = o[b]; return out; };
  for (const tr of song.tracks) {
    if (tr.type === 'melody') for (const x of tr.notes) x.s += sh;
    else if (tr.type === 'drum') for (const id in tr.grid) { const g = {}; for (const t in tr.grid[id]) g[+t + sh] = tr.grid[id][t]; tr.grid[id] = g; }
    else if (tr.type === 'chord') tr.chords = Array(n).fill(null).concat(tr.chords);
  }
  song.tempos = mv(song.tempos);
  if (song.keys) song.keys = mv(song.keys);
  if (song.meters) song.meters = mv(song.meters);
  song.bars = Math.min(song.bars + n, 64);
  if (d.ritSet) d.ritSet = d.ritSet.map((b) => b + n);
  if (d.harm && d.harm.b0 != null) { d.harm.b0 += n; d.harm.b1 += n; }
}
// コードの名前を n 半音上げる
const CO_NOTE = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const coTrans = (name, n) => { const c = coCh(name); return CO_NOTE[(c.r + n) % 12] + (c.q === 'M' ? '' : c.q); };
// b0 小節目から後ろを、n 半音上げる（転調）。えらび直しても、ずれないようにもとの形をおぼえておく
function coModulate(d, b0, n) {
  const old = d.modu ? d.modu.n : 0;
  if (!d.chords0) d.chords0 = d.chords.slice();
  d.chords = d.chords0.map((c, b) => (b >= b0 && n ? coTrans(c, n) : c));
  const mel = coTr('mel'), a = barStart(b0);
  if (mel) for (const x of mel.notes) if (x.s >= a) x.p += n - old;
  song.keys = song.keys || {};
  if (n) song.keys[b0] = { key: (song.key + n) % 12, minor: MINORISH.includes(song.scale), ...(n === 1 ? { fl: 1 } : {}) }; else delete song.keys[b0];
  d.modu = n ? { b: b0, n } : null;
}
// 変奏：もとのメロディをおぼえておいて、かざりをつける
function coVary(d, b0, b1, k) {
  const tr = coTr('mel'); if (!tr) return;
  if (!d.var0) d.var0 = coBarNotes(tr, b0, b1).map((x) => [x.s, x.p, x.l]);
  const sc = coScale(36, 108), up = (p) => sc.find((x) => x > p) || p;
  const out = [];
  d.var0.forEach(([s, p, l], i) => {
    const last = i === d.var0.length - 1;
    if (k === 'kizami' && !last && l >= 24) { out.push({ s, p, l: l / 2 }, { s: s + l / 2, p, l: l / 2 }); }
    else if (k === 'kazari' && !last && l >= 48) { out.push({ s, p, l: l / 2 }, { s: s + l / 2, p: up(p), l: l / 4 }, { s: s + (l * 3) / 4, p, l: l / 4 }); }
    else out.push({ s, p, l });
  });
  const a = barStart(b0), z = barStart(b1) + barLen(b1);
  tr.notes = tr.notes.filter((x) => !(x.s >= a && x.s < z)).concat(out).sort((x, y) => x.s - y.s);
}
// 「休む所」をえらぶ歩。opts＝[k, 名前, ひとこと, 休む役のならび]
const coOffPick = (t, say, why, key, b0, b1, opts, x) => coPick(t, say, why, key, opts.map(([k, name, sub, parts]) => ({ k, name, sub, ap: (d) => { d.off = { ...d.off, [key]: parts.length ? [[b0, b1, parts]] : null }; } })), x);
const CO_END3 = { kind: 'end', t: 'レベル3 クリア！', say: 'おめでとう！はじまりから終わりまで、通して聞ける「1曲」になりました。ここで使ったワザは、プロの作曲家が毎日使っているものです。' };

/* ---------- ポップス ---------- */
// レベル2のあと：Aメロ(1-4) サビ(5-8) ブリッジ(9-12) サビ(13-16) → イントロを足して 20小節に
CO_RECIPES.pops.more3 = {
  desc: 'イントロをつける・ブリッジで音をへらす・さいごのサビで調を上げる（転調）・終わり方',
  steps: [
    coTell('レベル3：1曲に仕上げる', '今の曲は、いきなり始まって、いきなり終わるね。ここからは「始まり」「山」「終わり」を作って、通して聞ける1曲にするよ。えらぶのが中心だから、だいじょうぶ！', 'プロの曲は、イントロ → Aメロ → サビ → … → 大サビ → アウトロ、と場面がならんでいます。この場面のならべ方と、音の足し引きを決めることを「編曲（アレンジ）」といいます。'),
    coTell('① イントロを足す', '曲の頭に、4小節の「イントロ」を足したよ。今までの曲は、5小節目から始まります。コードは、サビと同じにしてあるよ。', 'イントロは「これからこんな曲が始まるよ」という予告。サビと同じコードを使うと、あとでサビが来たときに「あ、さっきの！」と気づいてもらえます。', { role: 'mel', bars: [0, 3], enter: (d) => { if (d.intro) return; d.intro = 4; const f = Array.from({ length: song.bars }, (_, b) => d.chords[b % d.chords.length]); coInsertFront(d, f.slice(4, 8)); } }),
    coOffPick('② イントロの楽器', 'イントロを、だれがひくか決めよう。聞きくらべてえらんでね。', '全員でいきなり始めると元気に、ピアノだけで始めると「これから何が起こるんだろう」と引きこまれます。少ない音で始めるほど、全員が入ったときの差が大きくなります。', 'offIn', 0, 3, [['piano', 'ピアノだけ', 'しずかに始まる', ['drum', 'bass']], ['nodrum', 'ピアノとベース', 'ドラムはあとから', ['drum']], ['band', 'みんなで', '元気に始まる', []]]),
    coCopy('③ サビをちらっと見せる', 'イントロの1〜2小節目に、サビのメロディを写そう。ボタンをおすだけ！', 'サビのメロディをイントロで先に聞かせるのは、ヒット曲の定番。3〜4小節目は休みにして、歌の入りを待ちます。', 8, 0, 2, { actName: '📋 サビを写す', after: '写せた！イントロでサビを「予告」できたね' }),
    coOffPick('④ ブリッジで音をへらす', '13〜16小節目のブリッジで、楽器をへらしてみよう。そのあとのサビが、どう聞こえるかな？', '盛り上げたい所の「前」で、わざと音をへらすのがコツ。静かな所があるから、にぎやかな所が大きく聞こえます。「引き算」のアレンジです。', 'offBr', 12, 15, [['quiet', 'ピアノだけ', 'ぐっと静かに', ['drum', 'bass']], ['nodrum', 'ドラムを休む', '少し静かに', ['drum']], ['full', 'そのまま', 'ずっとにぎやか', []]], { pro: 'さいごのサビの前で音をへらし、歌とピアノだけにする形を「落ちサビ」とよぶこともあります。ここでは、その手前のブリッジを落としています。' }),
    coPick('⑤ さいごのサビで調を上げる', 'さいごのサビ（17〜20小節目）を、まるごと高くしてみよう。メロディも伴奏も、先生がいっしょに上げるよ。', '曲のとちゅうで調（キー）を変えることを「転調」といいます。さいごのサビで上げると、同じメロディなのに、ぐっと盛り上がって聞こえます。J-POPのバラードでよく使われます。', 'moduK', [{ k: 'up2', name: '1音上げる', sub: 'ド→レ・はなやか', ap: (d) => coModulate(d, 16, 2) }, { k: 'up1', name: '半音上げる', sub: 'ド→ド♯・じわっと', ap: (d) => coModulate(d, 16, 1) }, { k: 'none', name: 'そのまま', sub: '上げない', ap: (d) => coModulate(d, 16, 0) }], { role: 'mel', bars: [16, 19], pro: 'ハ長調（C）→ ニ長調（D）への転調。コードは C→D、G→A、Am→Bm のように、ぜんぶ同じ幅だけ上がります。楽譜では、17小節目に新しい調号（♯2つ）が出ます。' }),
    coEndPick('⑥ 終わり方', 'さいごに、曲の終わり方をえらぼう。', '全員で音を合わせて止まる「ジャーン」は、ライブ向き。だんだんゆっくりする終わり方は、バラード向きです。'),
    coPlay('通して聞く', '▶ をおして、イントロから聞いてみよう。静かな所と、盛り上がる所の差がついたかな？', '上の「楽譜」に切りかえると、転調した所に新しい調号が出ているのが見られます。'),
    CO_END3,
  ],
};

/* ---------- クラシック ---------- */
// レベル2のあと：A(1-8) B(9-12) A'(13-16) → コーダを足して 18小節に
{
  const CT = { role: 'counter', lo: 48, hi: 64, rh: 'amb', ct: true };
  CO_RECIPES.classic.more3 = {
    desc: 'もう1本の旋律（対旋律）をチェロで・もどってきた A を「変奏」する・コーダ（しめくくり）を足す',
    steps: [
      coTell('レベル3：ひびきを深くする', 'クラシックの作曲家が大切にした3つのワザを足すよ。「対旋律」「変奏」「コーダ」。むずかしそうな名前だけど、やることは今までと同じ！', '1本のメロディに、もう1本の旋律を重ねるのが、クラシックのいちばんの特ちょう。バッハは、これの名人でした。'),
      { ...coMel('① チェロの旋律を作る', 'チェロで、低い旋律を足そう。1〜4小節目に、長い音を4つ（1小節に1つ）。色のついた行をえらべば、きれいにひびくよ。', 'メロディの下で、ゆっくり動くもう1本の旋律を「対旋律（たいせんりつ）」といいます。上が細かく動くときは、下は長い音でささえると、おたがいがよく聞こえます。', 0, 3, { ...CT, need: 4, pro: 'コツは3つ。①上のメロディが動くときは止まる、止まるときは動く。②上が上がるときは下がる（反行）。③強い拍では、上の音と3度・6度・オクターブになるようにする。' }), enter: (d) => { d.counter = 1; coEnsureTrack('counter', 'melody', { name: 'チェロ', inst: 'cello', range: 'tenor', vol: 0.55 }); } },
      { kind: 'do', t: '② のこりも、チェロで', say: '5小節目からさいごまでも、同じようにチェロを入れよう。ボタンをおすと、先生が同じやり方でつづきを作るよ。', why: '先生は「その小節の和音の音を、長くのばす」というやり方で作ります。きみがさっき作ったのと同じ考え方です。あとで自由に直せるよ。', role: 'counter', bars: [4, 15], glow: '#coAct', ok: () => coBarNotes(coTr('counter'), 4, 15).length >= 6, act: () => coMelGen('counter', 4, 15, CT), actName: '🪄 つづきを作ってもらう', hint: () => 'できた！2本の旋律が、からみ合って聞こえるね' },
      coPick('③ 変奏する', 'もどってきた A（13〜16小節目）を、少しかざってみよう。同じメロディなのに、ちがって聞こえるよ。', '同じメロディを、形を変えてもう一度出すことを「変奏（へんそう）」といいます。「きらきら星変奏曲」は、1つのメロディを12通りに変えた曲です。', 'vari', [{ k: 'kazari', name: 'かざりをつける', sub: 'となりの音をはさむ' }, { k: 'kizami', name: '細かくきざむ', sub: '同じ音を2回' }, { k: 'none', name: 'そのまま', sub: 'かざらない' }].map((o) => ({ ...o, ap: (d) => coVary(d, 12, 15, o.k) })), { role: 'mel', bars: [12, 15], pro: '長い音を「もとの音 → 1つ上の音 → もとの音」に分けるかざりは、刺繍音（ししゅうおん）といいます。和音に合わない音が一瞬入りますが、すぐもどるので、きれいに聞こえます。' }),
      coTell('④ コーダを足す', '曲のさいごに、2小節の「コーダ」を足したよ。コードは F → C。「アーメン」と聞こえる、やさしい終わり方です。', 'コーダは、イタリア語で「しっぽ」。曲が終わったあとに、もう一言そえて、しめくくります。F→C（Ⅳ→Ⅰ）は、讃美歌のさいごの「アーメン」で使われるので、「アーメン終止」とよばれます。', { role: 'mel', bars: [16, 17], enter: (d) => { if (d.coda) return; d.coda = 1; coAppend(d, ['F', 'C']); coMelGen('counter', 16, 17, CT); } }),
      coMel('⑤ コーダのメロディ', '17〜18小節目に、長い音を2つ。さいごは ★ の「ド」で、長くのばして終わろう。', '言いたいことは、もう言い終わっています。コーダでは、少ない音で、ゆっくり「おしまい」を伝えます。', 16, 17, { lo: 67, hi: 79, need: 2, end: 0, rh: 'amb' }),
      coPlay('通して聞く', '▶ をおして、さいしょから聞いてみよう。フルートとチェロの、2本の旋律が聞こえるかな？', '上の「楽譜」に切りかえると、2本の旋律が上下にならんでいるのが見られます。'),
      CO_END3,
    ],
  };
}

/* ---------- ハウス・テクノ ---------- */
// 32小節の構成。文字＝鳴らす役（K キック・H ハイハット・C クラップ・B ベース・P コード・L リード）
const CO_FORM = {
  club: [[0, 3, 'KH'], [4, 7, 'KHCB'], [8, 15, 'KHCBPL'], [16, 19, 'PL'], [20, 23, 'HCPL'], [24, 31, 'KHCBPL']],
  step: [[0, 3, 'K'], [4, 7, 'KH'], [8, 11, 'KHB'], [12, 15, 'KHCBP'], [16, 19, 'P'], [20, 23, 'HBPL'], [24, 31, 'KHCBPL']],
  song: [[0, 3, 'PL'], [4, 11, 'KHCBPL'], [12, 15, 'HP'], [16, 27, 'KHCBPL'], [28, 31, 'KH']],
};
const CO_FORM_L = { kick: 'K', hat: 'H', clap: 'C', bass: 'B', comp: 'P', lead: 'L' };
const coFormOn = (F, part, b) => { const s = F.find(([a, z]) => b >= a && b <= z); return !s || s[2].includes(CO_FORM_L[part] || '?'); };
// ドロップ＝全部の楽器がそろう所のはじまり
const coDrops = (F) => F.filter((x, i) => i > 0 && x[2].length === 6 && F[i - 1][2].length < 6).map((x) => x[0]);
{
  const H = CO_RECIPES.house, act0 = H.act;
  H.act = function (d, part, b) {
    if (!d.form || d.riffEdit) return act0.call(this, d, part, b);
    const F = CO_FORM[d.form];
    if (d.riff2Edit && part === 'lead' && b >= 24) return false;
    if (d.gap && d.gap !== 'none' && coDrops(F).includes(b + 1)) return d.gap === 'stop' ? false : part !== 'kick' && coFormOn(F, part, b);
    return coFormOn(F, part, b);
  };
  const formPick = (k, name, sub) => ({ k, name, sub, ap: (d) => { d.form = k; if (song.bars < 32) coAppend(d, 32 - song.bars); } });
  H.more3 = {
    desc: '32小節の「構成」を組む・ドロップの前の「ため」・2つ目のドロップでリフを変える',
    steps: [
      coTell('レベル3：1本のトラックに仕上げる', 'クラブで流れる曲は、イントロ → 盛り上げ → ドロップ → ブレイク → ドロップ、と大きな波でできています。曲を32小節にのばして、この波を作ろう。', 'いちばん盛り上がる所を「ドロップ」、キックが消えて静かになる所を「ブレイク」といいます。ダンス音楽の作曲は、この波をどうえがくかで決まります。'),
      coPick('① 曲の形をえらぶ', '32小節の形を、3つからえらぼう。上の「曲の地図」で、楽器の出入りが見えるよ。', 'DJは、前の曲とまぜやすいように、始まりと終わりがドラムだけの曲を好みます。歌ものに近い形は、いきなりメロディから始まります。', 'form', [formPick('club', 'クラブ用', 'ドラムから始まる・まん中でブレイク'), formPick('step', '1つずつ足す', '4小節ごとにふえる・じっくり'), formPick('song', '歌もの風', 'メロディから始まる・ドラムで終わる')], { pro: 'クラブ用：イントロ(4) → 足す(4) → ドロップ(8) → ブレイク(4) → 盛り上げ(4) → ドロップ(8)。多くのダンス曲は、8小節や16小節のかたまりで場面が変わります。' }),
      coPick('② ドロップの前の「ため」', 'ドロップの直前の1小節で、音を引いてみよう。一瞬の「間」が、ドロップを大きくするよ。', '人は、音が消えると「つぎに何か来る！」と身がまえます。ドロップの直前でキックを抜いたり、ぜんぶ止めたりするのは、そのためです。', 'gap', [{ k: 'kick', name: 'キックを抜く', sub: '足もとがふわっとうく' }, { k: 'stop', name: 'ぜんぶ止める', sub: '1小節の「間」' }, { k: 'none', name: 'そのまま', sub: '止めない' }]),
      {
        ...coMel('③ 2つ目のリフ', '25小節目からのドロップ用に、新しいリフを作ろう。25小節目に、音を3つ。', '2回目のドロップを1回目とまったく同じにすると、少しあきてしまいます。リフだけ変えると、「同じ曲なのに新しい」と感じます。', 24, 24, { role: 'lead', lo: 69, hi: 84, need: 3, rh: 'rock' }),
        enter: (d) => { d.riff2Edit = 1; d.riff2 = null; },
        leave: (d) => { const a = barStart(24); d.riff2 = coBarNotes(coTr('lead'), 24, 24).map((n) => [n.s - a, n.p, n.l]); d.riff2Edit = 0; }, rebuild: true,
      },
      coPlay('通して聞く', '▶ をおして、さいしょから聞いてみよう。ドロップの所で、体が動くかな？', '長い曲になっても、使っている材料（キック・ベース・コード・リフ）は同じ。ならべ方だけで、これだけ変化がつけられます。'),
      CO_END3,
    ],
  };
}
