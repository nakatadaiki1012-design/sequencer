/* ============================================================
   らくらく曲づくりの道具 その3
   5. ギターアンプ：マイクやオーディオインターフェースから入れたギターの音を、アンプの音にして鳴らす
   6. チューナー：弦の音を聞いて、高い・低いを針で教える
   ============================================================ */
/* ---------- 5. ギターアンプ ----------
   gain ひずみ 0〜1・lo/mid/hi −12〜12dB・cho ゆれ・dly やまびこ・rev ひびき 0〜1・vol 音量 0〜1 */
const GB_AMPS = {
  clean: { name: 'クリーン', icon: '✨', gain: 0.03, lo: 1, mid: 0, hi: 3, cho: 0.25, dly: 0, rev: 0.3, vol: 0.8 },
  crunch: { name: 'クランチ', icon: '🔥', gain: 0.22, lo: 2, mid: 2, hi: 2, cho: 0, dly: 0, rev: 0.2, vol: 0.7 },
  blues: { name: 'ブルース', icon: '🎷', gain: 0.14, lo: 3, mid: 4, hi: 0, cho: 0, dly: 0.15, rev: 0.3, vol: 0.75 },
  rock: { name: 'ロック', icon: '🎸', gain: 0.5, lo: 3, mid: 3, hi: 3, cho: 0, dly: 0.1, rev: 0.2, vol: 0.6 },
  metal: { name: 'メタル', icon: '🤘', gain: 0.95, lo: 6, mid: -5, hi: 5, cho: 0, dly: 0, rev: 0.1, vol: 0.5 },
  space: { name: 'スペース（ゆらゆら）', icon: '🌌', gain: 0.08, lo: 0, mid: 0, hi: 2, cho: 0.7, dly: 0.6, rev: 0.7, vol: 0.75 },
  bass: { name: 'ベースアンプ', icon: '🔊', gain: 0.06, lo: 7, mid: 1, hi: -3, cho: 0, dly: 0, rev: 0, vol: 0.8 },
};
const GB_AMP_KNOBS = [['gain', 'ひずみ', 0, 1], ['lo', '低い音', -12, 12], ['mid', 'まん中', -12, 12], ['hi', '高い音', -12, 12], ['cho', 'ゆれ', 0, 1], ['dly', 'やまびこ', 0, 1], ['rev', 'ひびき', 0, 1], ['vol', '音量', 0, 1]];
const gbAmp = { on: false, preset: 'crunch', p: { ...GB_AMPS.crunch }, n: null, stream: null, level: 0, timer: 0 };
function gbAmpIR(ctx) {
  const len = Math.round(ctx.sampleRate * 1.6), buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
  return buf;
}
// 音の通り道を作る：入力 → 低い雑音を切る → ひずみ → 低・中・高 → スピーカーの箱 → ゆれ → やまびこ → ひびき → 音量
function gbAmpBuild(ctx, src) {
  const n = { src };
  const mk = (type, f, q, g) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q != null) b.Q.value = q; if (g != null) b.gain.value = g; return b; };
  n.hp = mk('highpass', 70, 0.7);
  n.pre = mk('peaking', 900, 0.8, 5); // ひずみの前に、まん中をもち上げる（アンプらしい音）
  n.drive = ctx.createGain();
  n.shape = ctx.createWaveShaper(); n.shape.oversample = '4x';
  n.post = ctx.createGain();
  n.lo = mk('lowshelf', 180, null, 0); n.mid = mk('peaking', 800, 0.9, 0); n.hi = mk('highshelf', 3200, null, 0);
  n.cab1 = mk('highpass', 85, 0.7); n.cab2 = mk('peaking', 2400, 1.2, 3); n.cab3 = mk('lowpass', 5200, 0.7);
  n.sum = ctx.createGain();
  // ゆれ（コーラス）
  n.choD = ctx.createDelay(0.05); n.choD.delayTime.value = 0.014; n.choG = ctx.createGain(); n.choG.gain.value = 0;
  n.lfo = ctx.createOscillator(); n.lfo.frequency.value = 0.9; n.lfoG = ctx.createGain(); n.lfoG.gain.value = 0.003; n.lfo.connect(n.lfoG); n.lfoG.connect(n.choD.delayTime); n.lfo.start();
  // やまびこ（ディレイ）
  n.dly = ctx.createDelay(1.5); n.dly.delayTime.value = 0.34; n.dlyFb = ctx.createGain(); n.dlyFb.gain.value = 0.3; n.dlyG = ctx.createGain(); n.dlyG.gain.value = 0; n.dlyLp = mk('lowpass', 3800, 0.7);
  // ひびき（リバーブ）
  n.rev = ctx.createConvolver(); n.rev.buffer = gbAmpIR(ctx); n.revG = ctx.createGain(); n.revG.gain.value = 0;
  n.out = ctx.createGain();
  n.an = ctx.createAnalyser(); n.an.fftSize = 512;
  src.connect(n.hp); src.connect(n.an);
  n.hp.connect(n.pre); n.pre.connect(n.drive); n.drive.connect(n.shape); n.shape.connect(n.post);
  n.post.connect(n.lo); n.lo.connect(n.mid); n.mid.connect(n.hi); n.hi.connect(n.cab1); n.cab1.connect(n.cab2); n.cab2.connect(n.cab3);
  n.cab3.connect(n.sum);
  n.cab3.connect(n.choD); n.choD.connect(n.choG); n.choG.connect(n.sum);
  n.sum.connect(n.out);
  n.sum.connect(n.dly); n.dly.connect(n.dlyLp); n.dlyLp.connect(n.dlyFb); n.dlyFb.connect(n.dly); n.dlyLp.connect(n.dlyG); n.dlyG.connect(n.out);
  n.sum.connect(n.rev); n.rev.connect(n.revG); n.revG.connect(n.out);
  return n;
}
function gbAmpCurve(d) {
  const k = 1 + d * 60, N = 2048, c = new Float32Array(N), nk = Math.tanh(k);
  for (let i = 0; i < N; i++) { const x = (i / (N - 1)) * 2 - 1; c[i] = (Math.tanh(k * x) / nk) * (x < 0 ? 0.92 : 1); } // 上下を少しだけ変える（真空管らしいあたたかさ）
  return c;
}
const gbAmpPost = (d) => { const k = 1 + d * 60; return (Math.tanh(k) / k) * (1 + d * 14) * 1.6; };
function gbAmpApply() {
  const n = gbAmp.n, p = gbAmp.p;
  if (!n) return;
  const t = actx.currentTime;
  const set = (a, v) => a.setTargetAtTime(v, t, 0.02);
  if (n._d !== p.gain) { n._d = p.gain; n.shape.curve = gbAmpCurve(p.gain); }
  set(n.drive.gain, 1 + p.gain * 9);
  const k = 1 + p.gain * 60;
  set(n.post.gain, gbAmpPost(p.gain)); // ひずませても、うるさくなりすぎないように
  set(n.pre.gain, 2 + p.gain * 7);
  set(n.lo.gain, p.lo); set(n.mid.gain, p.mid); set(n.hi.gain, p.hi);
  set(n.choG.gain, p.cho * 0.8); set(n.lfoG.gain, 0.0015 + p.cho * 0.003);
  set(n.dlyG.gain, p.dly * 0.6); set(n.dlyFb.gain, 0.2 + p.dly * 0.35);
  set(n.revG.gain, p.rev * 0.9);
  set(n.out.gain, p.vol * 1.2);
}
async function gbAmpStart() {
  if (gbAmp.on) return true;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('このブラウザでは、マイクや楽器の入力を使えません'); return false; }
  try {
    const ctx = ensureAudio();
    if (ctx.state === 'suspended') await ctx.resume();
    gbAmp.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, latency: 0 } });
    gbAmp.n = gbAmpBuild(ctx, ctx.createMediaStreamSource(gbAmp.stream));
    gbAmp.n.out.connect(ctx._comp || ctx.destination);
    gbAmp.on = true;
    gbAmpApply();
    const buf = new Float32Array(512);
    gbAmp.timer = setInterval(() => { if (!gbAmp.n) return; gbAmp.n.an.getFloatTimeDomainData(buf); let m = 0; for (let i = 0; i < buf.length; i++) m = Math.max(m, Math.abs(buf[i])); gbAmp.level = Math.max(m, gbAmp.level * 0.85); const el = $('#dlgAmp .gbmeter i'); if (el) { el.style.width = Math.min(100, gbAmp.level * 130) + '%'; el.classList.toggle('hot', gbAmp.level > 0.9); } }, 50);
    return true;
  } catch (e) {
    toast(e && e.name === 'NotAllowedError' ? 'マイク（楽器の入力）を使えるように許可してね' : '入力を使えませんでした：' + ((e && e.message) || e));
    gbAmpStop();
    return false;
  }
}
function gbAmpStop() {
  clearInterval(gbAmp.timer);
  const n = gbAmp.n;
  if (n) { try { n.out.gain.setTargetAtTime(0, actx.currentTime, 0.02); n.lfo.stop(actx.currentTime + 0.2); setTimeout(() => { try { n.src.disconnect(); n.out.disconnect(); } catch (e) { /* なし */ } }, 250); } catch (e) { /* なし */ } }
  if (gbAmp.stream) gbAmp.stream.getTracks().forEach((t) => t.stop());
  gbAmp.on = false; gbAmp.n = null; gbAmp.stream = null; gbAmp.level = 0;
}
// アンプの音を、トラックのエフェクトにする（録音した音や、ギターのトラックに同じ音をかける）
function gbAmpToFx(p) { return { lo: p.lo, mid: p.mid, hi: p.hi, comp: p.gain > 0.3 ? 0.3 : 0, rev: clamp(0.4 + p.rev * 0.6, 0, 1), dist: Math.round(p.gain * 100) / 100, cho: p.cho, dly: p.dly }; }
function gbAmpToTrack() {
  const tr = track();
  if (!tr) return;
  if (typeof locked === 'function' && locked(tr)) return toast('このトラックはロックされています');
  edit(() => { tr.fx = gbAmpToFx(gbAmp.p); }, 'アンプの音をトラックにかける');
  toast(`「${tr.name}」に、このアンプの音（ひずみ・ゆれ・やまびこ）をかけました`);
}
function gbAmpOpen() {
  let dlg = $('#dlgAmp');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlgAmp'; dlg.className = 'dlg gbdlg gbamp'; document.body.appendChild(dlg); dlg.addEventListener('close', gbAmpStop); }
  const p = gbAmp.p;
  const tr = track();
  dlg.innerHTML = `<h3>ギターアンプ</h3>
    <p class="muted small">ギターをつないで（マイクでもOK）、アンプの音で鳴らします。<b>かならずイヤホン・ヘッドホンで聞いてください</b>（スピーカーだと「キーン」と鳴ります）。パソコンによっては、音が少しおくれて聞こえます。</p>
    <div class="gbamps">${Object.entries(GB_AMPS).map(([id, a]) => `<button class="gbampb ${gbAmp.preset === id ? 'on' : ''}" data-amp="${id}"><span>${a.icon}</span>${a.name}</button>`).join('')}</div>
    <div class="gbknobs">${GB_AMP_KNOBS.map(([k, nm, lo, hi]) => `<label class="gbknob"><span>${nm}</span><input type="range" data-k="${k}" min="${lo}" max="${hi}" step="${hi > 1 ? 1 : 0.01}" value="${p[k]}"><output>${hi > 1 ? (p[k] > 0 ? '+' : '') + p[k] : Math.round(p[k] * 100)}</output></label>`).join('')}</div>
    <div class="gbmeter" title="入ってくる音の大きさ"><i></i></div>
    <div class="btnrow gbrow"><button class="mini ${gbAmp.on ? 'recon' : 'accent'}" id="gbAmpOn">${gbAmp.on ? '■ アンプを切る' : '🔌 アンプを入れる'}</button>
      <button class="mini" id="gbAmpTuner">🎯 チューナー</button>
      ${tr && tr.type !== 'chord' ? `<button class="mini" id="gbAmpTr" title="録音したギターや、ギターのトラックを、同じ音にします">この音を「${escapeHtml(tr.name)}」にかける</button>` : ''}
      <span style="flex:1"></span><button class="mini" id="gbAmpClose">とじる</button></div>`;
  dlg.querySelectorAll('[data-amp]').forEach((b) => (b.onclick = () => { gbAmp.preset = b.dataset.amp; gbAmp.p = { ...GB_AMPS[b.dataset.amp] }; delete gbAmp.p.name; delete gbAmp.p.icon; gbAmpApply(); gbAmpOpen(); }));
  dlg.querySelectorAll('.gbknob input').forEach((r) => (r.oninput = () => { const k = r.dataset.k; p[k] = +r.value; r.nextElementSibling.textContent = +r.max > 1 ? (p[k] > 0 ? '+' : '') + p[k] : Math.round(p[k] * 100); gbAmpApply(); }));
  dlg.querySelector('#gbAmpOn').onclick = async () => { if (gbAmp.on) gbAmpStop(); else { if (player.on) stop(); await gbAmpStart(); } gbAmpOpen(); };
  dlg.querySelector('#gbAmpTuner').onclick = () => { dlg.close(); gbTunerOpen(); };
  const tb = dlg.querySelector('#gbAmpTr');
  if (tb) tb.onclick = gbAmpToTrack;
  dlg.querySelector('#gbAmpClose').onclick = () => dlg.close();
  if (!dlg.open) dlg.showModal();
}

/* ---------- 6. チューナー ---------- */
const GB_TUNINGS = {
  guitar: { name: 'ギター', strs: [40, 45, 50, 55, 59, 64], inst: 'guitar' },
  bass: { name: 'ベース', strs: [28, 33, 38, 43], inst: 'ebass' },
  ukulele: { name: 'ウクレレ', strs: [67, 60, 64, 69], inst: 'ukulele' },
  any: { name: 'なんでも（音の名前）', strs: null, inst: 'piano' },
};
const gbTu = { kind: 'guitar', on: false, p: null, sm: null, at: 0, pick: null, okAt: 0 };
// 聞こえた高さ（小数つきの MIDI 番号）→ ねらう音と、ずれ（セント）
function gbTunerRead(p, kind, pick) {
  const T = GB_TUNINGS[kind] || GB_TUNINGS.any;
  let target;
  if (T.strs) {
    if (pick != null && T.strs[pick] != null) target = T.strs[pick];
    else {
      // いちばん近い弦（1オクターブちがって聞こえても、同じ弦とみなす）
      let best = null;
      for (const s of T.strs) for (const o of [0, 12, -12]) { const d = Math.abs(p - (s + o)); if (best == null || d < best.d) best = { s, d, o }; }
      target = best.s;
      p -= best.o;
    }
  } else target = Math.round(p);
  const cents = (p - target) * 100;
  const si = T.strs ? T.strs.indexOf(target) : -1;
  return { target, cents, si, name: FN_DOREMI[((target % 12) + 12) % 12], strName: si >= 0 ? `${T.strs.length - si}弦` : '' };
}
function gbTunerFrame(p) {
  const now = performance.now();
  if (p == null) { if (now - gbTu.at > 900) { gbTu.p = null; gbTu.sm = null; } }
  else { gbTu.at = now; gbTu.sm = gbTu.sm == null || Math.abs(gbTu.sm - p) > 0.8 ? p : gbTu.sm * 0.75 + p * 0.25; gbTu.p = gbTu.sm; }
  gbTunerPaint();
}
function gbTunerPaint() {
  const dlg = $('#dlgTuner');
  if (!dlg || !dlg.open) return;
  const q = (s) => dlg.querySelector(s);
  const T = GB_TUNINGS[gbTu.kind];
  if (gbTu.p == null) {
    q('.gbtnote').textContent = gbTu.on ? '…' : '－';
    q('.gbtmsg').textContent = gbTu.on ? '弦を1本、ポーンと弾いてね' : '「🎤 はじめる」をおしてね';
    q('.gbtneedle').style.transform = 'rotate(0deg)'; q('.gbtdial').className = 'gbtdial';
    dlg.querySelectorAll('.gbtstr').forEach((b) => b.classList.remove('near'));
    return;
  }
  const r = gbTunerRead(gbTu.p, gbTu.kind, gbTu.pick);
  const c = clamp(r.cents, -50, 50);
  const ok = Math.abs(r.cents) < 5;
  q('.gbtnote').textContent = (r.strName ? r.strName + '　' : '') + r.name;
  q('.gbtneedle').style.transform = `rotate(${(c / 50) * 45}deg)`;
  q('.gbtdial').className = 'gbtdial ' + (ok ? 'ok' : r.cents < 0 ? 'low' : 'high');
  q('.gbtmsg').textContent = ok ? 'ぴったり！' : Math.abs(r.cents) > 50 ? (r.cents < 0 ? 'かなり低い：ペグをしめて、音を上げる' : 'かなり高い：ペグをゆるめて、音を下げる') : r.cents < 0 ? `少し低い（${Math.round(r.cents)}）：しめて、上げる` : `少し高い（+${Math.round(r.cents)}）：ゆるめて、下げる`;
  dlg.querySelectorAll('.gbtstr').forEach((b) => { b.classList.toggle('near', +b.dataset.si === r.si); if (+b.dataset.si === r.si && ok) b.classList.add('done'); });
  void T;
}
function gbTunerStop() { if (gbTu.on && typeof micStop === 'function') micStop(); gbTu.on = false; gbTu.p = null; gbTu.sm = null; }
function gbTunerOpen() {
  let dlg = $('#dlgTuner');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlgTuner'; dlg.className = 'dlg gbdlg gbtuner'; document.body.appendChild(dlg); dlg.addEventListener('close', gbTunerStop); }
  const T = GB_TUNINGS[gbTu.kind];
  dlg.innerHTML = `<h3>チューナー</h3>
    <div class="seg" data-k="kind">${Object.entries(GB_TUNINGS).map(([id, x]) => `<button class="mini ${gbTu.kind === id ? 'on' : ''}" data-v="${id}">${x.name}</button>`).join('')}</div>
    <div class="gbtdial"><div class="gbtscale"><span>低い</span><span>ぴったり</span><span>高い</span></div><div class="gbtneedle"></div><div class="gbtnote">－</div></div>
    <p class="gbtmsg"></p>
    ${T.strs ? `<div class="gbtstrs">${T.strs.map((s, i) => `<button class="gbtstr ${gbTu.pick === i ? 'on' : ''}" data-si="${i}" title="おすと、この弦の正しい音が鳴ります。もう一度おすと、自動でえらぶのにもどります"><b>${T.strs.length - i}弦</b>${FN_DOREMI[s % 12]}</button>`).join('')}</div>
    <p class="muted small">弦のボタンをおすと、その弦の正しい音が鳴って、その弦だけをねらいます。何もえらばなければ、弾いた弦を自動で見つけます。</p>` : '<p class="muted small">声や、どんな楽器でも、いちばん近い音の名前と、ずれを見せます。</p>'}
    <div class="btnrow gbrow"><button class="mini ${gbTu.on ? 'recon' : 'accent'}" id="gbTuOn">${gbTu.on ? '■ やめる' : '🎤 はじめる'}</button><span style="flex:1"></span><button class="mini" id="gbTuClose">とじる</button></div>`;
  dlg.querySelectorAll('[data-k="kind"] [data-v]').forEach((b) => (b.onclick = () => { gbTu.kind = b.dataset.v; gbTu.pick = null; gbTunerOpen(); }));
  dlg.querySelectorAll('.gbtstr').forEach((b) => (b.onclick = () => {
    const i = +b.dataset.si;
    gbTu.pick = gbTu.pick === i ? null : i;
    if (gbTu.pick != null) { const ctx = ensureAudio(); Sound.playNote(ctx, previewOut, T.inst, T.strs[i], ctx.currentTime + 0.01, 1.8, 0.8, true); }
    dlg.querySelectorAll('.gbtstr').forEach((x) => x.classList.toggle('on', +x.dataset.si === gbTu.pick));
  }));
  dlg.querySelector('#gbTuOn').onclick = async () => {
    if (gbTu.on) gbTunerStop();
    else { if (player.on) stop(); const ok = await micStart((type, m) => { if (type === 'frame') gbTunerFrame(m); }); gbTu.on = !!ok; }
    gbTunerOpen();
  };
  dlg.querySelector('#gbTuClose').onclick = () => dlg.close();
  if (!dlg.open) dlg.showModal();
  gbTunerPaint();
}
GB_CMDS.push(['ギターアンプ（ギターをつないでアンプの音で鳴らす）', 'amp amplifier guitar distortion アンプ ギター ひずみ エフェクター ガレージバンド', () => gbAmpOpen()]);
GB_CMDS.push(['チューナー（ギター・ベース・ウクレレの音合わせ）', 'tuner tuning チューナー チューニング 音合わせ ギター', () => gbTunerOpen()]);
gbBtn('btnAmp', gbAmpOpen);
gbBtn('btnTuner', gbTunerOpen);
