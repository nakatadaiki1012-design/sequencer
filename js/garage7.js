/* ============================================================
   らくらく曲づくりの道具（つづき）
   16. 耳のトレーニング：鳴った音や和音を当てるクイズ（高い・低い → ドレミ → 和音 → 音のはば）
   17. テンポをたたいて決める・録音の速さを調べる
   ============================================================ */

/* ---------- 16. 耳のトレーニング ---------- */
const EAR_DOREMI = ['ド', 'レ', 'ミ', 'ファ', 'ソ', 'ラ', 'シ', '高いド'];
const EAR_MAJ = [0, 2, 4, 5, 7, 9, 11, 12];
// kind：hl＝高い低い、note＝ドのあとに鳴った音、chord＝和音の種類、intv＝2つの音のはば
const EAR_LEVELS = [
  { id: 'hl', name: '高い？ 低い？', tip: '2つの音を聞いて、2つ目が高いか低いかを当てます', kind: 'hl', ans: ['高い', '低い'] },
  { id: 'dms', name: 'ド・ミ・ソ', tip: 'はじめに「ド」が鳴ります。つぎの音はどれ？', kind: 'note', degs: [0, 2, 4] },
  { id: 'drm5', name: 'ドレミファソ', tip: 'はじめに「ド」が鳴ります。つぎの音はどれ？', kind: 'note', degs: [0, 1, 2, 3, 4] },
  { id: 'scale', name: 'ドレミファソラシド', tip: 'はじめに「ド」が鳴ります。つぎの音はどれ？', kind: 'note', degs: [0, 1, 2, 3, 4, 5, 6, 7] },
  { id: 'mm', name: '明るい和音・暗い和音', tip: '和音を聞いて、明るい（メジャー）か暗い（マイナー）かを当てます', kind: 'chord', qs: ['M', 'm'], ans: ['明るい（メジャー）', '暗い（マイナー）'] },
  { id: 'intv', name: '2つの音のはば', tip: '2つの音がどれくらいはなれているかを当てます', kind: 'intv', ivs: [2, 4, 5, 7, 12], ans: ['2度（となり）', '3度', '4度', '5度', 'オクターブ'] },
  { id: 'ch4', name: '和音の種類', tip: '4種類の和音を聞き分けます', kind: 'chord', qs: ['M', 'm', '7', 'dim'], ans: ['メジャー', 'マイナー', 'セブンス', 'ディミニッシュ'] },
];
const EAR_N = 10; // 1回の問題の数
const ear = { lv: 0, q: null, n: 0, ok: 0, streak: 0, best: 0, picked: -1, done: false, timer: 0, rnd: Math.random };
function earBest() { try { return JSON.parse(lsGet('otsumiki-ear') || '{}') || {}; } catch (e) { return {}; } }
function earSaveBest(id, ok) { const b = earBest(); if (!(b[id] >= ok)) { b[id] = ok; try { lsSet('otsumiki-ear', JSON.stringify(b)); } catch (e) { /* 保存できなくても使える */ } } }
const earLv = () => EAR_LEVELS[ear.lv];
const earChoices = (L) => (L.kind === 'note' ? L.degs.map((d) => EAR_DOREMI[d]) : L.ans);
// 問題を作る：{ ans＝正しい答えの番号, seq＝[[はじまり（秒）, 長さ, [音…]]…] }
function earMake(L, rnd, prev) {
  const ri = (n) => Math.floor(rnd() * n);
  if (L.kind === 'hl') {
    const a = 55 + ri(18);
    // 正解がつづくほど、音のはばを小さく（むずかしく）する
    const max = ear.streak >= 6 ? 2 : ear.streak >= 3 ? 4 : 9;
    const d = 1 + ri(max);
    const up = rnd() < 0.5;
    return { ans: up ? 0 : 1, seq: [[0, 0.6, [a]], [0.75, 0.9, [a + (up ? d : -d)]]] };
  }
  if (L.kind === 'note') {
    let i = ri(L.degs.length);
    if (prev && prev.ans === i && L.degs.length > 2) i = (i + 1 + ri(L.degs.length - 1)) % L.degs.length;
    return { ans: i, seq: [[0, 0.55, [60]], [0.8, 1, [60 + EAR_MAJ[L.degs[i]]]]], ref: true };
  }
  if (L.kind === 'chord') {
    const i = ri(L.qs.length), root = 52 + ri(10);
    return { ans: i, seq: [[0, 1.4, CHORD_Q[L.qs[i]].iv.map((v) => root + v)]] };
  }
  const i = ri(L.ivs.length), a = 55 + ri(12);
  return { ans: i, seq: [[0, 0.6, [a]], [0.7, 0.6, [a + L.ivs[i]]], [1.5, 1.1, [a, a + L.ivs[i]]]] };
}
function earPlay(q) {
  if (!q) return;
  const ctx = ensureAudio();
  const t0 = ctx.currentTime + 0.06;
  for (const [at, len, ps] of q.seq) for (const p of ps) Sound.playNote(ctx, previewOut, 'piano', p, t0 + at, len, ps.length > 1 ? 0.6 : 0.8, true);
}
function earNext() {
  clearTimeout(ear.timer);
  if (ear.n >= EAR_N) { ear.done = true; earSaveBest(earLv().id, ear.ok); earRender(); return; }
  ear.q = earMake(earLv(), ear.rnd, ear.q);
  ear.picked = -1; ear.n++;
  earRender();
  earPlay(ear.q);
}
function earStart(lv) { if (lv != null) ear.lv = lv; ear.n = 0; ear.ok = 0; ear.streak = 0; ear.best = 0; ear.done = false; ear.q = null; earNext(); }
function earAnswer(i) {
  if (!ear.q || ear.picked >= 0 || ear.done) return;
  ear.picked = i;
  const ok = i === ear.q.ans;
  if (ok) { ear.ok++; ear.streak++; ear.best = Math.max(ear.best, ear.streak); } else ear.streak = 0;
  earRender();
  // まちがえたときは、正しい音をもう一度聞かせる
  if (!ok) earPlay(ear.q);
  ear.timer = setTimeout(earNext, ok ? 900 : 2600);
}
function earRender() {
  const dlg = $('#dlgEar');
  if (!dlg) return;
  const L = earLv(), best = earBest();
  const head = `<h3>耳のトレーニング</h3>
    <div class="seg gbwrap" id="earLv">${EAR_LEVELS.map((x, i) => `<button class="mini ${i === ear.lv ? 'on' : ''}" data-v="${i}" title="${x.tip}">${i + 1}. ${x.name}${best[x.id] != null ? ` <small>${best[x.id]}/${EAR_N}</small>` : ''}</button>`).join('')}</div>`;
  if (ear.done) {
    const stars = ear.ok >= EAR_N ? 3 : ear.ok >= EAR_N * 0.8 ? 2 : ear.ok >= EAR_N * 0.5 ? 1 : 0;
    dlg.innerHTML = `${head}<div class="earres"><h4>${['もう一回やってみよう', 'できたね！', 'じょうず！', 'ぜんぶ正解！すばらしい！'][stars]}</h4><div class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
      <p>${EAR_N}問中 <b>${ear.ok}</b>問 正解　いちばん長いれんぞく <b>${ear.best}</b></p>
      <p class="muted small">${stars >= 2 && ear.lv < EAR_LEVELS.length - 1 ? `つぎは「${EAR_LEVELS[ear.lv + 1].name}」にもチャレンジしてみよう` : 'くり返すと、だんだん聞き分けられるようになります'}</p></div>
      <div class="btnrow" style="margin-top:12px"><span style="flex:1"></span><button class="mini accent" id="earAgain">もう一度</button>${stars >= 2 && ear.lv < EAR_LEVELS.length - 1 ? '<button class="mini" id="earUp">つぎのレベルへ</button>' : ''}<button class="mini" id="earClose">とじる</button></div>`;
  } else {
    const ch = earChoices(L), q = ear.q;
    dlg.innerHTML = `${head}<p class="muted small">${L.tip}</p>
      <div class="earbar"><span>${ear.n} / ${EAR_N} 問目</span><span>正解 ${ear.ok}</span><span>れんぞく ${ear.streak}</span></div>
      <div class="btnrow"><button class="tbtn" id="earListen">🔊 もう一度聞く</button></div>
      <div class="earans">${ch.map((nm, i) => `<button class="mini earb ${ear.picked >= 0 ? (i === q.ans ? 'ok' : i === ear.picked ? 'ng' : '') : ''}" data-i="${i}" ${ear.picked >= 0 ? 'disabled' : ''}>${nm}${i < 9 ? `<kbd>${i + 1}</kbd>` : ''}</button>`).join('')}</div>
      <p class="earmsg" aria-live="polite">${ear.picked < 0 ? '　' : ear.picked === q.ans ? '⭕ 正解！' : `❌ ざんねん。正しくは「${ch[q.ans]}」`}</p>
      <div class="btnrow" style="margin-top:8px"><span style="flex:1"></span><button class="mini" id="earClose">とじる</button></div>`;
  }
  dlg.querySelectorAll('#earLv [data-v]').forEach((b) => (b.onclick = () => earStart(+b.dataset.v)));
  dlg.querySelectorAll('.earb').forEach((b) => (b.onclick = () => earAnswer(+b.dataset.i)));
  const on = (id, fn) => { const b = dlg.querySelector(id); if (b) b.onclick = fn; };
  on('#earListen', () => earPlay(ear.q));
  on('#earAgain', () => earStart());
  on('#earUp', () => earStart(ear.lv + 1));
  on('#earClose', () => dlg.close());
}
function gbEarOpen() {
  let dlg = $('#dlgEar');
  if (!dlg) {
    dlg = document.createElement('dialog'); dlg.id = 'dlgEar'; dlg.className = 'dlg small gbdlg gbear'; document.body.appendChild(dlg);
    dlg.addEventListener('close', () => clearTimeout(ear.timer));
    dlg.addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === ' ' || e.key === 'r') { e.preventDefault(); earPlay(ear.q); return; }
      const i = '123456789'.indexOf(e.key);
      if (i >= 0 && i < earChoices(earLv()).length) { e.preventDefault(); earAnswer(i); }
    });
  }
  if (player.on) stop();
  const ctx = ensureAudio();
  if (Sound.Samples && Sound.Samples.has && Sound.Samples.has('piano') && Sound.Samples.load) Sound.Samples.load(ctx, 'piano');
  if (!dlg.open) dlg.showModal();
  earStart();
}

/* ---------- 17. テンポをたたいて決める・録音の速さを調べる ---------- */
const tap = { times: [], bpm: 0, found: null };
function tapHit(now) {
  now = now == null ? performance.now() : now;
  const T = tap.times;
  if (T.length && now - T[T.length - 1] > 2500) T.length = 0; // 間があいたら、はじめから
  T.push(now);
  if (T.length > 9) T.shift();
  if (T.length < 3) { tap.bpm = 0; return 0; }
  const d = [];
  for (let i = 1; i < T.length; i++) d.push(T[i] - T[i - 1]);
  d.sort((a, b) => a - b);
  // まん中あたりの間かくの平均（1回だけずれても、ひきずられない）
  const mid = d.slice(Math.floor(d.length * 0.2), Math.ceil(d.length * 0.8));
  const avg = mid.reduce((a, b) => a + b, 0) / mid.length;
  tap.bpm = clamp(Math.round(60000 / avg), 30, 240);
  return tap.bpm;
}
function tapSetBpm(v) {
  v = clamp(Math.round(v), 30, 240);
  const k = v / song.bpm;
  edit(() => { if (song.tempos) for (const b in song.tempos) song.tempos[b] = clamp(Math.round(song.tempos[b] * k), 20, 300); song.bpm = v; }, 'テンポ');
  const a = $('#bpm'), n = $('#bpmNum');
  if (a) a.value = v;
  if (n) n.value = v;
  if (typeof updateMini === 'function') updateMini();
  if (typeof draw === 'function') draw();
  return v;
}
// 録音の速さ（1分間の拍の数）を調べる：音の強くなる所（たたいた所）をさがして、くり返しの間かくを見つける
function bpmDetect(x, sr) {
  const hop = Math.max(1, Math.round(sr / 200)), fs = sr / hop;
  const n = Math.floor(x.length / hop);
  if (n < fs * 3) return null;
  const env = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < hop; k++) { const v = x[i * hop + k]; s += v * v; } env[i] = Math.log(1 + 1000 * Math.sqrt(s / hop)); }
  // 強くなった分だけ（たたいたしゅんかん）
  const on = new Float32Array(n);
  let mean = 0;
  for (let i = 1; i < n; i++) { on[i] = Math.max(0, env[i] - env[i - 1]); mean += on[i]; }
  mean /= n;
  if (mean < 1e-4) return null;
  for (let i = 0; i < n; i++) on[i] -= mean;
  const m = Math.min(n, Math.round(fs * 60)); // はじめの60秒まで
  const ac = (lag) => { let s = 0; for (let i = 0; i + lag < m; i++) s += on[i] * on[i + lag]; return s / (m - lag); };
  const a0 = ac(0);
  if (!(a0 > 0)) return null;
  const lo = Math.round((fs * 60) / 200), hi = Math.round((fs * 60) / 55);
  let best = 0, bl = 0;
  const sc = new Float32Array(hi + 2);
  for (let lag = lo; lag <= hi + 1; lag++) {
    // 2倍・3倍の間かくでもそろっていれば、たしかな拍
    let v = ac(lag) + 0.5 * ac(lag * 2) + 0.25 * ac(lag * 3);
    const bpm = (fs * 60) / lag;
    v *= Math.exp(-0.5 * Math.pow(Math.log2(bpm / 115) / 0.9, 2)); // ふつうの速さ（115くらい）を少しだけ大事に
    sc[lag] = v;
    if (lag <= hi && v > best) { best = v; bl = lag; }
  }
  if (!bl) return null;
  const a = sc[bl - 1] || best, c = sc[bl + 1] || best, den = a + c - 2 * best;
  const lag = bl + (den < 0 ? clamp((a - c) / (2 * den), -0.5, 0.5) : 0);
  return { bpm: Math.round(((fs * 60) / lag) * 10) / 10, sure: clamp(ac(bl) / a0, 0, 1) };
}
function gbTapOpen() {
  let dlg = $('#dlgTap');
  if (!dlg) {
    dlg = document.createElement('dialog'); dlg.id = 'dlgTap'; dlg.className = 'dlg small gbdlg gbtap'; document.body.appendChild(dlg);
    dlg.addEventListener('keydown', (e) => { if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target.matches && e.target.matches('select'))) return; if (e.key === ' ' || e.key.toLowerCase() === 't') { e.preventDefault(); tapHit(); tapRender(); } });
  }
  tap.times = []; tap.bpm = 0; tap.found = null;
  if (!dlg.open) dlg.showModal();
  tapRender();
}
function tapRender() {
  const dlg = $('#dlgTap');
  if (!dlg) return;
  const clips = typeof vxClips === 'function' ? vxClips() : [];
  const n = tap.times.length;
  dlg.innerHTML = `<h3>テンポをたたいて決める</h3>
    <p class="muted small">頭の中の曲や、流れている音楽に合わせて、下のボタンをトントンとたたいてください（スペースキーでも）。たたいた速さが、曲の速さになります。</p>
    <button class="tapbtn" id="tapBtn" type="button">${tap.bpm ? `<b>${tap.bpm}</b><small>1分間に${tap.bpm}拍</small>` : n ? `<b>…</b><small>あと${3 - n}回</small>` : '<b>トン</b><small>ここをたたく</small>'}</button>
    <div class="btnrow"><span class="small muted">いまの曲の速さ：${song.bpm}</span><span style="flex:1"></span><button class="mini" id="tapReset">やりなおす</button><button class="mini accent" id="tapUse" ${tap.bpm ? '' : 'disabled'}>この速さにする</button></div>
    ${clips.length ? `<div class="sub" style="margin-top:14px">録音の速さを調べる</div>
    <p class="muted small">読みこんだ音楽や、録音した演奏の速さを自動で調べます。ドラムや手びょうしなど、拍がはっきりした音ほど正しく出ます。</p>
    <div class="btnrow"><select id="tapClip">${clips.map((x, i) => `<option value="${i}">${escapeHtml(x.L.name || '録音')}：${x.c.b + 1}小節目から（${cLen(x.c).toFixed(1)}秒）</option>`).join('')}</select><button class="mini" id="tapFind">🔍 調べる</button></div>
    <p class="small" id="tapMsg">${tap.found ? (tap.found.bpm ? `この録音は、1分間に <b>${tap.found.bpm}</b> 拍くらいです${tap.found.sure < 0.15 ? '（拍がはっきりしないので、ちがうかもしれません）' : ''}。${[tap.found.bpm / 2 >= 40 ? `半分の ${Math.round(tap.found.bpm / 2)}` : '', tap.found.bpm * 2 <= 240 ? `2倍の ${Math.round(tap.found.bpm * 2)}` : ''].filter(Boolean).join('、')} のこともあります。 <button class="mini accent" id="tapUse2">${Math.round(tap.found.bpm)} にする</button>` : '拍を見つけられませんでした（短すぎるか、拍のない音です）') : ''}</p>` : ''}
    <div class="btnrow" style="margin-top:8px"><span style="flex:1"></span><button class="mini" id="tapClose">とじる</button></div>`;
  const on = (id, fn) => { const b = dlg.querySelector(id); if (b) b.onclick = fn; };
  const btn = dlg.querySelector('#tapBtn');
  btn.onpointerdown = (e) => { e.preventDefault(); tapHit(); tapRender(); const b2 = $('#tapBtn'); if (b2) { b2.classList.add('hit'); b2.focus(); } };
  on('#tapReset', () => { tap.times = []; tap.bpm = 0; tapRender(); });
  on('#tapUse', () => { const v = tapSetBpm(tap.bpm); toast(`曲の速さを ${v} にしました`); tapRender(); });
  on('#tapUse2', () => { const v = tapSetBpm(tap.found.bpm); toast(`曲の速さを ${v} にしました`); tapRender(); });
  on('#tapFind', async () => {
    const x = clips[+dlg.querySelector('#tapClip').value];
    const msg = dlg.querySelector('#tapMsg');
    msg.textContent = '調べています…';
    await new Promise((res) => setTimeout(res, 30));
    const buf = x && (await audioBufOf(x.c.k));
    if (!buf) { msg.textContent = '録音の音が見つかりません'; return; }
    // 使っている所だけ（切りとった録音は、その中だけ）
    const a = Math.round(cTs(x.c) * buf.sampleRate), z = Math.min(buf.length, Math.round(cTe(x.c) * buf.sampleRate));
    const mono = new Float32Array(Math.max(0, z - a));
    for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < mono.length; i++) mono[i] += d[a + i] / buf.numberOfChannels; }
    tap.found = bpmDetect(mono, buf.sampleRate) || { bpm: 0, sure: 0 };
    tapRender();
  });
  on('#tapClose', () => dlg.close());
}
GB_CMDS.push(['耳のトレーニング（音あてクイズ：高い低い・ドレミ・和音）', 'ear training quiz 耳 トレーニング クイズ 音あて 聞き分け 聴音 ソルフェージュ 和音', () => gbEarOpen()]);
GB_CMDS.push(['テンポをたたいて決める・録音の速さを調べる', 'tap tempo bpm detect タップ テンポ 速さ たたく 調べる 拍', () => gbTapOpen()]);
gbBtn('btnEar', gbEarOpen);
gbBtn('btnTap', gbTapOpen);
