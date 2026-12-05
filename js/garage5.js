/* ============================================================
   らくらく曲づくりの道具（つづき）
   10. おまかせ仕上げ：曲ぜんたいの音を、ボタン1つで「完成品らしい音」に整える（マスタリング）
       song.finish = { k: 仕上げの種類, amt: 強さ, gain: 音の大きさの調整（dB） }
   11. おまかせベース・伴奏：コードに合わせて、ベース・ピアノ・ギターを曲のおわりまで自動で弾く
   ============================================================ */

/* ---------- 10. おまかせ仕上げ ---------- */
const GB_FIN = {
  natural: { name: 'ととのえる', tip: 'くせをつけずに、まとまりのある音に', low: 1, high: 1.5, thr: -18, ratio: 2.5, width: 0.1, gain: 0 },
  power: { name: 'はくりょく', tip: '低い音を太く、ぜんたいを力強く', low: 3.5, high: 2, thr: -24, ratio: 4, width: 0.15, gain: 1.5 },
  warm: { name: 'あたたかい', tip: 'やわらかく、耳にやさしい音に', low: 3, high: -2.5, thr: -18, ratio: 2.5, width: 0.05, gain: 0 },
  bright: { name: 'きらきら', tip: '高い音をはっきり、明るく', low: 0, high: 4.5, thr: -18, ratio: 2.5, width: 0.2, gain: 0 },
  wide: { name: 'ひろがり', tip: '左右に広がって、つつまれる感じに', low: 1, high: 2, thr: -16, ratio: 2, width: 0.5, gain: 0 },
};
let gbFinBypass = false; // 「元の音とくらべる」のあいだ・大きさをはかるあいだ
const gbDb = (d) => Math.pow(10, d / 20);
function finOn() { return !gbFinBypass && song.finish && GB_FIN[song.finish.k] ? GB_FIN[song.finish.k] : null; }
// 音の出口に、仕上げの部品をつなぐ（app.js の buildGraph から呼ばれる）
function finAttach(ctx, g, dest) {
  const inp = ctx.createGain();
  const lo = ctx.createBiquadFilter(); lo.type = 'lowshelf'; lo.frequency.value = 110;
  const hi = ctx.createBiquadFilter(); hi.type = 'highshelf'; hi.frequency.value = 7500;
  const comp = ctx.createDynamicsCompressor(); comp.knee.value = 12; comp.attack.value = 0.02; comp.release.value = 0.25;
  const mk = ctx.createGain(); mk.channelCount = 2; mk.channelCountMode = 'explicit';
  // 左右の広がり：左 ＝ 左×(1+w) − 右×w、右 ＝ 右×(1+w) − 左×w
  const sp = ctx.createChannelSplitter(2), mg = ctx.createChannelMerger(2);
  const ll = ctx.createGain(), rl = ctx.createGain(), rr = ctx.createGain(), lr = ctx.createGain();
  // 音が割れないようにする、さいごの見はり（リミッター）
  const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.003; lim.release.value = 0.08;
  inp.connect(lo); lo.connect(hi); hi.connect(comp); comp.connect(mk); mk.connect(sp);
  sp.connect(ll, 0); ll.connect(mg, 0, 0); sp.connect(rl, 1); rl.connect(mg, 0, 0);
  sp.connect(rr, 1); rr.connect(mg, 0, 1); sp.connect(lr, 0); lr.connect(mg, 0, 1);
  mg.connect(lim); lim.connect(dest);
  g.fin = { inp, lo, hi, comp, mk, ll, rl, rr, lr, lim, dest, on: null };
  finApply(g);
}
// いまの設定を音に反映する（使わないときは、部品を通さずにまっすぐ出す）
function finApply(g) {
  const f = g && g.fin;
  if (!f) return;
  const P = finOn();
  const want = !!P;
  if (f.on !== want) {
    try { if (f.on != null) g.out.disconnect(want ? f.dest : f.inp); } catch (e) { /* つながっていない */ }
    g.out.connect(want ? f.inp : f.dest);
    f.on = want;
  }
  if (!P) return;
  const a = clamp(+song.finish.amt || 1, 0.3, 1.5);
  f.lo.gain.value = P.low * a;
  f.hi.gain.value = P.high * a;
  f.comp.threshold.value = clamp(-6 + (P.thr + 6) * a, -40, 0);
  f.comp.ratio.value = 1 + (P.ratio - 1) * a;
  f.mk.gain.value = gbDb(P.gain * a + clamp(+song.finish.gain || 0, -12, 12));
  const w = clamp(P.width * a, 0, 0.8);
  f.ll.gain.value = f.rr.gain.value = 1 + w;
  f.rl.gain.value = f.lr.gain.value = -w;
}
function finLive() { if (typeof actx !== 'undefined' && actx && actx._live) finApply(actx._live); }
// 音の大きさをはかる：0.4秒ごとの平均の強さ（しずかな所はのぞく）と、いちばん大きい山
function gbLoud(buf) {
  const n = buf.length, sr = buf.sampleRate, ch = buf.numberOfChannels;
  const d = []; for (let c = 0; c < ch; c++) d.push(buf.getChannelData(c));
  const win = Math.round(sr * 0.4);
  const blocks = [];
  let peak = 0;
  for (let i = 0; i + win <= n; i += win) {
    let s = 0;
    for (let c = 0; c < ch; c++) { const x = d[c]; for (let j = i; j < i + win; j++) { const v = x[j]; s += v * v; const av = v < 0 ? -v : v; if (av > peak) peak = av; } }
    blocks.push(s / (win * ch));
  }
  const loud = blocks.filter((p) => p > 1e-5); // −50dB より小さい所は数えない
  if (!loud.length) return { db: -99, peak: peak > 0 ? 20 * Math.log10(peak) : -99 };
  const mean = loud.reduce((a, b) => a + b, 0) / loud.length;
  const gated = loud.filter((p) => p > mean * 0.1);
  const m2 = gated.reduce((a, b) => a + b, 0) / gated.length;
  return { db: 10 * Math.log10(m2), peak: 20 * Math.log10(Math.max(peak, 1e-6)) };
}
const GB_FIN_TARGET = -15; // めざす大きさ（dB）
// 曲を1回、中で鳴らして大きさをはかり、ちょうどよい大きさにする
async function gbFinAuto(onProg) {
  if (!song.finish || !GB_FIN[song.finish.k]) return null;
  const before = +song.finish.gain || 0;
  let gain = before, first = null, last = null;
  for (let pass = 0; pass < 2; pass++) {
    song.finish.gain = gain;
    const buf = await renderSong(onProg ? (p) => onProg((pass + p) / 2) : null);
    const m = gbLoud(buf);
    if (!first) first = m;
    last = m;
    if (m.db < -80) break; // 音がない
    const next = clamp(gain + (GB_FIN_TARGET - m.db), -9, 12);
    if (Math.abs(next - gain) < 0.7) break;
    gain = Math.round(next * 2) / 2;
    if (pass === 1) last = { db: m.db + (gain - song.finish.gain) * 0.7, peak: m.peak };
  }
  song.finish.gain = before;
  return { gain, first, last };
}
const gbFinWord = (db) => (db < -80 ? '音がありません' : db < GB_FIN_TARGET - 5 ? 'かなり小さい' : db < GB_FIN_TARGET - 1.5 ? '小さめ' : db <= GB_FIN_TARGET + 1.5 ? 'ちょうどいい' : db <= GB_FIN_TARGET + 5 ? '大きめ' : 'かなり大きい');
let gbFinMsg = '';
function gbFinishOpen() {
  let dlg = $('#dlgFinish');
  if (!dlg) {
    dlg = document.createElement('dialog'); dlg.id = 'dlgFinish'; dlg.className = 'dlg small gbdlg'; document.body.appendChild(dlg);
    dlg.addEventListener('close', () => { if (gbFinBypass) { gbFinBypass = false; finLive(); } });
  }
  const f = song.finish && GB_FIN[song.finish.k] ? song.finish : null;
  const amt = f ? +f.amt || 1 : 1;
  dlg.innerHTML = `<h3>おまかせ仕上げ</h3>
    <p class="muted small">曲ぜんたいの音を、えらぶだけで「完成品らしい音」に整えます。再生するときも、音声ファイル（WAV・MP3）に書き出すときも、同じ音になります。</p>
    <div class="sub">仕上げ方</div>
    <div class="seg gbwrap" id="gbFinK"><button class="mini ${f ? '' : 'on'}" data-v="">なし</button>${Object.entries(GB_FIN).map(([k, p]) => `<button class="mini ${f && f.k === k ? 'on' : ''}" data-v="${k}" title="${p.tip}">${p.name}</button>`).join('')}</div>
    <p class="muted small" id="gbFinTip">${f ? GB_FIN[f.k].tip : '仕上げをしません（そのままの音）'}</p>
    ${f ? `<div class="sub">かかり方</div><div class="seg" id="gbFinA">${[[0.5, 'ひかえめ'], [1, 'ふつう'], [1.4, 'つよめ']].map(([v, nm]) => `<button class="mini ${Math.abs(amt - v) < 0.01 ? 'on' : ''}" data-v="${v}">${nm}</button>`).join('')}</div>
    <div class="sub">音の大きさ</div>
    <div class="btnrow"><button class="mini" id="gbFinAuto" title="曲をはじめからおわりまで調べて、小さすぎず大きすぎない音にします">🔍 曲を調べて、ちょうどいい大きさにする</button></div>
    <p class="muted small" id="gbFinMsg">${gbFinMsg || (f.gain ? `いまの調整：${f.gain > 0 ? '+' : ''}${f.gain}` : 'まだ調べていません')}</p>` : ''}
    <div class="btnrow" style="margin-top:12px"><button class="mini" id="gbFinPlay">▶ 聞く</button>${f ? `<button class="mini ${gbFinBypass ? 'on' : ''}" id="gbFinAB" title="おすたびに、仕上げる前の音と、仕上げた音が入れかわります">${gbFinBypass ? '👂 いま：元の音' : '👂 元の音とくらべる'}</button>` : ''}<span style="flex:1"></span><button class="mini accent" id="gbFinClose">とじる</button></div>`;
  dlg.querySelectorAll('#gbFinK [data-v]').forEach((b) => (b.onclick = () => {
    const k = b.dataset.v;
    gbFinMsg = '';
    edit(() => { if (k) song.finish = { k, amt: (song.finish && +song.finish.amt) || 1, gain: (song.finish && +song.finish.gain) || 0 }; else delete song.finish; }, 'おまかせ仕上げ');
    gbFinBypass = false; finLive(); gbFinishOpen();
  }));
  dlg.querySelectorAll('#gbFinA [data-v]').forEach((b) => (b.onclick = () => { edit(() => { song.finish.amt = +b.dataset.v; }, '仕上げのかかり方'); finLive(); gbFinishOpen(); }));
  const au = dlg.querySelector('#gbFinAuto');
  if (au) au.onclick = async () => {
    const msg = dlg.querySelector('#gbFinMsg');
    au.disabled = true;
    try {
      const r = await gbFinAuto((p) => { msg.textContent = `調べています… ${Math.round(p * 100)}%`; });
      if (!r || r.first.db < -80) gbFinMsg = '音が入っていないので、調べられませんでした';
      else {
        const d = r.gain - (+song.finish.gain || 0);
        edit(() => { song.finish.gain = r.gain; }, '音の大きさをそろえる');
        gbFinMsg = `調べた結果：${gbFinWord(r.first.db)} → ${Math.abs(d) < 0.7 ? 'そのままでちょうどよいです' : d > 0 ? '少し上げました' : '少し下げました'}（調整 ${r.gain > 0 ? '+' : ''}${r.gain}）`;
      }
    } catch (e) { gbFinMsg = '調べられませんでした'; }
    finLive(); gbFinishOpen();
  };
  dlg.querySelector('#gbFinPlay').onclick = () => { if (player.on) stop(); else play(); };
  const ab = dlg.querySelector('#gbFinAB');
  if (ab) ab.onclick = () => { gbFinBypass = !gbFinBypass; finLive(); gbFinishOpen(); };
  dlg.querySelector('#gbFinClose').onclick = () => dlg.close();
  if (!dlg.open) dlg.showModal();
}

/* ---------- 11. おまかせベース・伴奏 ----------
   型：[はじまり（16分の何こ目）, 長さ, 音, 強さ]
   ベースの音：0＝ルート、4＝3度、7＝5度、12＝1オクターブ上、'a'＝つぎのコードへ半音でつなぐ音
   伴奏の音：'c'＝和音ぜんぶ、'l'＝下の音、'm'＝まん中、'h'＝上の音、'u'＝下の音いがい、'b'＝低いルート */
const GB_BASS = {
  root4: { name: '4分でどっしり', n: [[0, 4, 0, 1], [4, 4, 0, 0.85], [8, 4, 0, 0.95], [12, 4, 0, 0.85]] },
  root8: { name: '8分できざむ（ロック）', n: [0, 2, 4, 6, 8, 10, 12].map((s) => [s, 2, 0, s % 4 ? 0.8 : 1]).concat([[14, 2, 'a', 0.8]]) },
  oct: { name: 'オクターブ（ディスコ）', n: [0, 2, 4, 6, 8, 10, 12, 14].map((s) => [s, 2, (s / 2) % 2 ? 12 : 0, (s / 2) % 2 ? 0.8 : 1]) },
  r5: { name: 'ルートと5度（ポップス）', n: [[0, 6, 0, 1], [6, 2, 0, 0.7], [8, 6, 7, 0.9], [14, 2, 7, 0.7]] },
  synco: { name: 'シンコペーション', n: [[0, 6, 0, 1], [6, 4, 0, 0.85], [10, 2, 7, 0.75], [12, 2, 0, 0.9], [14, 2, 'a', 0.8]] },
  walk: { name: 'ウォーキング（ジャズ）', inst: 'acbass', n: [[0, 4, 0, 1], [4, 4, 4, 0.85], [8, 4, 7, 0.9], [12, 4, 'a', 0.85]], alt: [[0, 4, 0, 1], [4, 4, 7, 0.85], [8, 4, 12, 0.9], [12, 4, 'a', 0.85]] },
  funk: { name: 'ファンク', n: [[0, 2, 0, 1], [3, 1, 0, 0.65], [6, 1, 12, 0.9], [7, 1, 0, 0.65], [10, 2, 0, 0.95], [12, 1, 7, 0.8], [14, 2, 'a', 0.85]] },
  reggae: { name: 'レゲエ', n: [[4, 2, 0, 1], [6, 2, 0, 0.8], [8, 3, 7, 0.9], [12, 2, 0, 0.9], [14, 2, 4, 0.75]] },
  bossa: { name: 'ボサノバ', n: [[0, 6, 0, 1], [6, 2, 7, 0.75], [8, 6, 7, 0.9], [14, 2, 0, 0.75]] },
  ballad: { name: 'バラード（のばす）', n: [[0, 12, 0, 0.95], [12, 4, 7, 0.75]] },
};
const GB_COMP = {
  block: { name: 'じゃーん（のばす）', n: [[0, 16, 'c', 0.9]] },
  beat4: { name: '4分できざむ', n: [[0, 4, 'c', 1], [4, 4, 'c', 0.8], [8, 4, 'c', 0.9], [12, 4, 'c', 0.8]] },
  eight: { name: '8分できざむ（ロック）', n: [0, 2, 4, 6, 8, 10, 12, 14].map((s) => [s, 2, 'c', s % 4 ? 0.7 : 1]) },
  pop: { name: 'ポップス（シンコペ）', n: [[0, 6, 'c', 1], [6, 4, 'c', 0.85], [10, 4, 'c', 0.8], [14, 2, 'c', 0.75]] },
  arp: { name: 'アルペジオ', n: ['l', 'm', 'h', 'm', 'l', 'm', 'h', 'm'].map((w, i) => [i * 2, 4, w, i % 2 ? 0.75 : 0.9]) },
  arp16: { name: 'こまかいアルペジオ', n: Array.from({ length: 16 }, (_, i) => [i, 2, 'lmhm'[i % 4], i % 4 ? 0.7 : 0.9]) },
  ballad: { name: 'バラード', n: [[0, 8, 'b', 0.9], [2, 6, 'l', 0.7], [4, 4, 'm', 0.75], [6, 2, 'h', 0.8], [8, 8, 'c', 0.8]] },
  ska: { name: 'うら打ち（スカ）', n: [2, 6, 10, 14].map((s) => [s, 2, 'c', 0.9]) },
  reggae: { name: 'レゲエ（2・4拍）', n: [[4, 2, 'c', 1], [12, 2, 'c', 1]] },
  bossa: { name: 'ボサノバ', n: [[0, 3, 'c', 1], [3, 3, 'u', 0.8], [6, 4, 'c', 0.9], [10, 3, 'u', 0.8], [13, 3, 'c', 0.85]] },
  cut: { name: 'カッティング（ファンク）', n: [[0, 1, 'c', 1], [3, 1, 'c', 0.7], [4, 1, 'c', 0.55], [6, 2, 'c', 0.9], [10, 1, 'c', 0.8], [12, 1, 'c', 0.6], [15, 1, 'c', 0.85]] },
};
const GB_BAND_PARTS = {
  bass: { name: '🎸 ベース', track: 'おまかせベース', styles: GB_BASS, inst: 'ebass', range: 'bass' },
  keys: { name: '🎹 ピアノ', track: 'おまかせピアノ', styles: GB_COMP, inst: 'piano', range: 'wide', lo: 55 },
  gtr: { name: '🎸 ギター', track: 'おまかせギター', styles: GB_COMP, inst: 'steelguitar', range: 'wide', lo: 52 },
};
const gbBd = { part: 'bass', bass: 'root8', keys: 'pop', gtr: 'eight', power: 1, seed: 7, quiet: true };
const gbChordKey = (c) => `${c.r}|${c.q}|${c.on == null ? '' : c.on}`;
const gbBassPc = (c) => (((c.on != null ? +c.on : +c.r) % 12) + 12) % 12;
const gbBassRoot = (c) => 28 + ((gbBassPc(c) - 4 + 12) % 12); // ミ1〜レ♯2
// 和音の音を、きまった高さの中にならべる（コードが変わっても、手があまり動かない）
function gbVoicing(c, lo) {
  const iv = (CHORD_Q[c.q] || CHORD_Q.M).iv.slice(0, 4);
  const ps = [...new Set(iv.map((v) => { let p = 48 + c.r + v; while (p < lo) p += 12; while (p >= lo + 12) p -= 12; return p; }))].sort((a, b) => a - b);
  return ps;
}
// 1小節ぶんの型を、その小節のコードに合わせて音にする
function gbBandBar(part, style, b, o, rnd) {
  const P = GB_BAND_PARTS[part], S = P.styles[style];
  const bs = barStart(b), len = barLen(b);
  const steps = Math.max(1, Math.round(len / GB_STEP));
  const chords = Array.from({ length: steps }, (_, i) => gbChordAt(b, i * GB_STEP));
  const next = b + 1 < song.bars ? gbChordAt(b + 1, 0) : chords[0];
  let pat;
  if (steps === 16) {
    pat = (S.alt && rnd() < 0.5 ? S.alt : S.n).map((x) => x.slice());
    // しずか：弱い音をぬく。はげしい：小節のおわりに、つぎへつなぐ音を足す
    if (o.power === 0) { const p2 = pat.filter((x) => x[3] >= 0.8); if (p2.length) pat = p2; }
    if (part === 'bass' && o.power === 2 && b % 4 === 3 && rnd() < 0.8 && style !== 'walk') pat = pat.filter((x) => x[0] < 12).concat([[12, 2, 7, 0.85], [14, 2, 'a', 0.9]]);
  } else {
    // 4/4 いがい：拍ごとに弾く
    const bt = Math.max(1, Math.round(beatAt(b) / GB_STEP));
    pat = [];
    for (let s = 0; s < steps; s += bt) pat.push([s, Math.min(bt, steps - s), part === 'bass' ? 0 : 'c', s ? 0.8 : 1]);
  }
  pat.sort((x, y) => x[0] - y[0]);
  // とちゅうでコードが変わる所：のばしている音を切って、そこから弾きなおす
  const out = [];
  for (let i = 0; i < pat.length; i++) {
    const [s, l, w, v] = pat[i];
    if (s >= steps) continue;
    let e = Math.min(steps, s + l);
    for (let k = s + 1; k < e; k++) if (gbChordKey(chords[k]) !== gbChordKey(chords[s])) { const nx = pat.find((x) => x[0] >= k); const stop = Math.min(e, nx && nx[0] < e ? nx[0] : e); e = k; if (!pat.some((x) => x[0] === k)) pat.splice(i + 1, 0, [k, stop - k, part === 'bass' ? 0 : 'c', 0.9]); break; }
    out.push([s, e - s, w, v, chords[s]]);
  }
  const notes = [];
  const vk = o.power === 0 ? 0.82 : o.power === 2 ? 1.08 : 0.95;
  for (const [s, l, w, v, c] of out) {
    const vel = Math.round(clamp(v * vk, 0.3, 1.2) * 100) / 100;
    const ps = [];
    if (part === 'bass') {
      const root = gbBassRoot(c);
      if (w === 'a') {
        const nr = gbBassRoot(next);
        if (gbChordKey(next) === gbChordKey(c) || b + 1 >= song.bars) ps.push(root + gbFit(7, c));
        else ps.push(nr + (nr > root || (nr === root && rnd() < 0.5) ? -1 : 1));
      } else ps.push(root + gbFit(+w, c));
    } else {
      const vo = gbVoicing(c, P.lo);
      const mid = vo[Math.min(1, vo.length - 1)], top = vo[vo.length - 1];
      if (w === 'c') ps.push(...vo);
      else if (w === 'l') ps.push(vo[0]);
      else if (w === 'm') ps.push(mid);
      else if (w === 'h') ps.push(top);
      else if (w === 'u') ps.push(...(vo.length > 1 ? vo.slice(1) : vo));
      else if (w === 'b') ps.push(36 + ((gbBassPc(c) - 0 + 12) % 12));
    }
    for (const p of ps) notes.push({ s: bs + s * GB_STEP, l: Math.max(6, l * GB_STEP), p: clamp(p, 21, 108), vel });
  }
  return notes;
}
function gbBandNotes(o) {
  gbChordBars(true);
  const style = o[o.part];
  const rnd = gbRng(o.seed * 31 + 5);
  const notes = [];
  for (let b = 0; b < song.bars; b++) notes.push(...gbBandBar(o.part, style, b, o, rnd));
  // 同じ高さの音が重ならないように、前の音を切る
  const last = new Map();
  notes.sort((a, b) => a.s - b.s);
  for (const n of notes) { const q = last.get(n.p); if (q && q.s + q.l > n.s) q.l = Math.max(1, n.s - q.s); last.set(n.p, n); }
  const end = totalTicks();
  return notes.filter((n) => n.s < end).map((n) => (n.s + n.l > end ? { ...n, l: end - n.s } : n));
}
function gbBandApply(o) {
  const P = GB_BAND_PARTS[o.part], S = P.styles[o[o.part]];
  const notes = gbBandNotes(o);
  let tr = song.tracks.find((t) => t.type === 'melody' && t.gbBand === o.part);
  if (!tr && song.tracks.length >= MAX_TRACKS) return toast(`トラックは${MAX_TRACKS}つまでです`);
  const inst = S.inst && Sound.INSTRUMENTS[S.inst] ? S.inst : P.inst;
  const ct = song.tracks.find((t) => t.type === 'chord' && t.chords && t.chords.some(Boolean));
  edit(() => {
    if (tr) { tr.notes = notes; tr.inst = inst; }
    else { tr = newTrack('melody', { name: P.track, inst, range: P.range, notes, gbBand: o.part }); song.tracks.push(tr); }
    cur = song.tracks.indexOf(tr);
    // もとのコード伴奏と音がぶつからないように
    if (o.quiet && ct) { if (o.part === 'bass') ct.bassOn = false; else ct.mute = true; }
  }, 'おまかせベース・伴奏');
  if (typeof preloadSamples === 'function') preloadSamples();
  renderTracks();
  if (ui.view === 'score') { if (typeof renderScoreEdit === 'function') renderScoreEdit(); } else if (typeof draw === 'function') draw();
  return true;
}
// コードをどこから知ったかを、ことばで見せる
function gbBandInfo() {
  const list = gbChordBars(true);
  const nt = list.filter((x) => x && x.src === 'track').length, inf = list.map((x, b) => (x && x.src === 'infer' ? b : -1)).filter((b) => b >= 0);
  if (!inf.length) return nt ? `🎼 コード伴奏のコード（${nt}小節）に合わせて弾きます。` : '🎼 コードも、ほかのパートの音もないので、曲の調の和音だけで弾きます。メロディやコードを入れると、それに合わせて動きます。';
  const names = inf.slice(0, 8).map((b) => chordSegs(list[b].c, b).map((x) => chordName(x.c)).join('·')).join(' | ');
  return `🔎 ${nt ? `コードが入っていない${inf.length}小節は、` : ''}ほかのパート（メロディなど）の音から、コードとベースの音を考えました：<b>${escapeHtml(names)}</b>${inf.length > 8 ? ' …' : ''}　<button class="mini" id="gbBdWrite" title="考えたコードを、コード伴奏のトラックに書きこみます（あとで自由に直せます）">コード伴奏に書きこむ</button>`;
}
// 考えたコードを、コード伴奏のトラックに書きこむ（コードがない小節だけ）
function gbBandWrite() {
  const list = gbChordBars(true);
  let ct = song.tracks.find((t) => t.type === 'chord');
  if (!ct && song.tracks.length >= MAX_TRACKS) return toast(`トラックは${MAX_TRACKS}つまでです`);
  let n = 0;
  edit(() => {
    if (!ct) { ct = newTrack('chord', { mute: true }); song.tracks.push(ct); }
    while (ct.chords.length < song.bars) ct.chords.push(null);
    for (let b = 0; b < song.bars; b++) if (!ct.chords[b] && list[b] && list[b].src === 'infer') { ct.chords[b] = JSON.parse(JSON.stringify(list[b].c)); n++; }
  }, '考えたコードを書きこむ');
  renderTracks();
  toast(`${n}小節にコードを書きこみました`);
  return n;
}
function gbBandOpen() {
  let dlg = $('#dlgBand');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlgBand'; dlg.className = 'dlg small gbdlg'; document.body.appendChild(dlg); }
  const o = gbBd, P = GB_BAND_PARTS[o.part];
  const ct = song.tracks.find((t) => t.type === 'chord' && t.chords && t.chords.some(Boolean));
  const seg = (key, list, wrap) => `<div class="seg ${wrap ? 'gbwrap' : ''}" data-k="${key}">${list.map(([v, nm]) => `<button class="mini ${String(o[key]) === String(v) ? 'on' : ''}" data-v="${v}">${nm}</button>`).join('')}</div>`;
  dlg.innerHTML = `<h3>おまかせベース・伴奏</h3>
    <p class="muted small">コード伴奏のコードに合わせて、曲のはじめからおわりまで自動で弾きます。できた音はふつうの音符なので、あとから自由に直せます。</p>
    <p class="small gbinf">${gbBandInfo()}</p>
    <div class="sub">楽器</div>${seg('part', Object.entries(GB_BAND_PARTS).map(([k, p]) => [k, p.name]))}
    <div class="sub">弾き方</div>${seg(o.part, Object.entries(P.styles).map(([k, s]) => [k, s.name]), true)}
    <div class="sub">はげしさ</div>${seg('power', [[0, 'しずか'], [1, 'ふつう'], [2, 'はげしい']])}
    ${ct ? `<label class="chk small" style="margin-top:8px"><input type="checkbox" id="gbBdQuiet" ${o.quiet ? 'checked' : ''}> ${o.part === 'bass' ? 'もとのコード伴奏の、ベースの音は止める' : 'もとのコード伴奏は、消音にする'}（音がぶつからないように）</label>` : ''}
    <div class="btnrow" style="margin-top:12px"><button class="mini" id="gbBdAgain" title="同じ設定で、ちがう弾き方にします">🎲 べつの弾き方</button><span class="grow" style="flex:1"></span><button class="mini" id="gbBdPlay">▶ 作って聞く</button><button class="mini accent" id="gbBdOk">作る</button><button class="mini" id="gbBdClose">とじる</button></div>`;
  dlg.querySelectorAll('[data-k] [data-v]').forEach((b) => (b.onclick = () => { const k = b.parentNode.dataset.k; o[k] = k === 'power' ? +b.dataset.v : b.dataset.v; gbBandOpen(); }));
  const wr = dlg.querySelector('#gbBdWrite');
  if (wr) wr.onclick = () => { gbBandWrite(); gbBandOpen(); };
  const qc = dlg.querySelector('#gbBdQuiet');
  if (qc) qc.onchange = () => { o.quiet = qc.checked; };
  const make = (playIt) => {
    if (player.on) stop();
    if (!gbBandApply(o)) return;
    toast(`${P.name.replace(/^\S+\s/, '')}を「${P.styles[o[o.part]].name}」で弾きます`);
    if (playIt) { dlg.close(); setTimeout(() => { if (typeof play === 'function') play(); }, 50); }
  };
  dlg.querySelector('#gbBdAgain').onclick = () => { o.seed = (o.seed * 7 + 13) % 99991; make(false); };
  dlg.querySelector('#gbBdPlay').onclick = () => make(true);
  dlg.querySelector('#gbBdOk').onclick = () => { make(false); dlg.close(); };
  dlg.querySelector('#gbBdClose').onclick = () => dlg.close();
  if (!dlg.open) dlg.showModal();
}

GB_CMDS.push(['おまかせ仕上げ（曲ぜんたいの音を整える・マスタリング）', 'mastering master finish 仕上げ マスタリング 音圧 迫力 整える 完成 ガレージバンド', () => gbFinishOpen()]);
GB_CMDS.push(['おまかせベース・伴奏（ベース・ピアノ・ギターを自動で）', 'bass comping accompaniment auto ベース 伴奏 ピアノ ギター 自動 バンド ガレージバンド', () => gbBandOpen()]);
gbBtn('btnFinish', gbFinishOpen);
gbBtn('btnBand', gbBandOpen);
