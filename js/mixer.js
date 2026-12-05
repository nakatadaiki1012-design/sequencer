/* ============================================================
   ミキサー画面（Cubase の MixConsole のような、たての音量つまみが並ぶ画面）
   トラックごと：音質（高・中・低）・音のつぶ（コンプ）・響きへ送る量・左右・消音・ソロ・音量・メーター
   いちばん右：全体（イコライザー・響き・全体の音量・左右のメーター）
   ============================================================ */
const MIX = { open: false, raf: 0, meters: {}, snap: null };
const MX_AUDIO_COLOR = '#c2703d';
const MX_KNOBS = {
  hi: { min: -12, max: 12, def: 0, cap: '高', title: '高い音の量（シャカシャカ・キラキラ）', fmt: (v) => (v > 0 ? '+' : '') + v.toFixed(1) + 'dB' },
  mid: { min: -12, max: 12, def: 0, cap: '中', title: 'まん中の音の量（声・メロディのあたり）', fmt: (v) => (v > 0 ? '+' : '') + v.toFixed(1) + 'dB' },
  lo: { min: -12, max: 12, def: 0, cap: '低', title: '低い音の量（ドンドン・ボンボン）', fmt: (v) => (v > 0 ? '+' : '') + v.toFixed(1) + 'dB' },
  comp: { min: 0, max: 1, def: 0, cap: 'つぶ', title: '音のつぶをそろえる（コンプレッサー）。右へ回すほど、小さい音と大きい音の差がへって前に出ます', fmt: (v) => (v ? Math.round(v * 100) + '%' : 'なし') },
  dist: { min: 0, max: 1, def: 0, cap: 'ひずみ', title: 'ひずみ（ディストーション）。右へ回すほど、エレキギターのような、ジャリッとした音になります', fmt: (v) => (v ? Math.round(v * 100) + '%' : 'なし') },
  cho: { min: 0, max: 1, def: 0, cap: 'ゆれ', title: 'ゆれ（コーラス）。少しずれた音を重ねて、ふわっと広がった音にします', fmt: (v) => (v ? Math.round(v * 100) + '%' : 'なし') },
  dly: { min: 0, max: 1, def: 0, cap: 'やまびこ', title: 'やまびこ（ディレイ）。8分音符ずつおくれて、音がくり返し聞こえます', fmt: (v) => (v ? Math.round(v * 100) + '%' : 'なし') },
  rev: { min: 0, max: 1, def: 1, cap: '響き', title: '響き（リバーブ）へ送る量。全体の響きの量は、いちばん右の「全体」で決めます', fmt: (v) => Math.round(v * 100) + '%' },
  pan: { min: -1, max: 1, def: 0, cap: '左右', title: '左右の位置（ダブルクリックでまん中）', fmt: (v) => (Math.abs(v) < 0.01 ? 'C' : (v < 0 ? 'L' : 'R') + Math.round(Math.abs(v) * 100)) },
};
// 音量つまみの位置（0〜1）と、じっさいの音量の関係（Cubase のように、上のほうが細かく動く）
const MX_POW = 2;
const faderToVol = (p, max) => max * Math.pow(p, MX_POW);
const volToFader = (v, max) => Math.pow(clamp(v / max, 0, 1), 1 / MX_POW);
const volDb = (v) => (v <= 0.0005 ? '-∞' : (20 * Math.log10(v)).toFixed(1));

function mxChannels() {
  const list = song.tracks.map((t, i) => ({ kind: 'track', ch: t, idx: i, name: `${i + 1}. ${t.name}`, color: TRACK_COLORS[i % TRACK_COLORS.length], max: 1.5 }));
  (Array.isArray(song.audio) ? song.audio : []).forEach((a, ai) => list.push({ kind: 'audio', ch: a, idx: ai, name: '🎙 ' + a.name, color: MX_AUDIO_COLOR, max: 1.5 }));
  return list;
}
function mxDialog() {
  let d = $('#dlgMix');
  if (d) return d;
  d = document.createElement('dialog');
  d.id = 'dlgMix';
  d.className = 'mixcon';
  d.innerHTML = `<div class="mxhead"><h3>ミキサー</h3>
      <button class="tbtn mxplay" type="button" title="再生・停止（スペース）"></button>
      <span class="muted small mxhint">つまみは上下にドラッグ・ダブルクリックでもとにもどす</span>
      <span class="sp"></span>
      <button class="mini mxreset" type="button" title="トラックの音質・つぶ・ひずみ・ゆれ・やまびこ・響きを、ぜんぶもとにもどします">エフェクトをリセット</button>
      <button class="mini mxmore" type="button" title="メトロノーム・エフェクトパッド">メトロノーム・パッド…</button>
      <button class="close dlgx" type="button" title="閉じる（F3）" aria-label="閉じる">✕</button></div>
    <div class="mxbody"></div>`;
  document.body.appendChild(d);
  d.querySelector('.dlgx').onclick = () => d.close();
  d.addEventListener('close', () => { MIX.open = false; cancelAnimationFrame(MIX.raf); });
  d.querySelector('.mxplay').onclick = () => { player.on ? stop() : play(); mxPlayBtn(); };
  d.querySelector('.mxmore').onclick = () => { d.close(); openPalette(); };
  d.querySelector('.mxreset').onclick = () => {
    if (!mxChannels().some((c) => c.ch.fx)) return toast('もうもとのままです');
    edit(() => { mxChannels().forEach((c) => delete c.ch.fx); }, 'エフェクトをリセット');
    mixLiveAll(); mixRender();
  };
  d.addEventListener('keydown', (e) => {
    if (e.key === ' ' && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && !e.target.closest('.knob')) { e.preventDefault(); player.on ? stop() : play(); mxPlayBtn(); }
    if (e.key === 'F3') { e.preventDefault(); d.close(); }
  });
  return d;
}
function mxPlayBtn() { const b = $('#dlgMix .mxplay'); if (b) b.textContent = player.on ? '■ 止める' : '▶ 再生'; }
function knobHtml(k, v, extra = '') {
  const K = MX_KNOBS[k];
  const a = ((v - K.min) / (K.max - K.min)) * 270 - 135;
  const bi = K.min < 0 && K.max > 0; // まん中から左右にのびる
  const z = bi ? 0.5 : 0, p = (v - K.min) / (K.max - K.min);
  return `<div class="knob ${v !== K.def ? 'moved' : ''}" role="slider" tabindex="0" data-k="${k}" ${extra} aria-label="${K.cap}" aria-valuemin="${K.min}" aria-valuemax="${K.max}" aria-valuenow="${v}" aria-valuetext="${K.fmt(v)}" title="${K.title}">
    <svg viewBox="0 0 40 40"><path class="kt" d="${arcPath(0, 1)}"/><path class="kv" d="${arcPath(Math.min(z, p), Math.max(z, p))}"/><line class="kn" x1="20" y1="20" x2="20" y2="7" transform="rotate(${a.toFixed(1)} 20 20)"/></svg>
    <small>${K.cap}</small><output>${K.fmt(v)}</output></div>`;
}
function arcPath(p0, p1) {
  if (p1 - p0 < 0.002) return '';
  const pt = (p) => { const a = ((p * 270 - 135 - 90) * Math.PI) / 180; return [20 + 15 * Math.cos(a), 20 + 15 * Math.sin(a)].map((x) => x.toFixed(2)).join(' '); };
  return `M${pt(p0)} A15 15 0 ${(p1 - p0) * 270 > 180 ? 1 : 0} 1 ${pt(p1)}`;
}
function mixRender() {
  const d = $('#dlgMix');
  if (!d) return;
  const body = d.querySelector('.mxbody');
  const sl = body.scrollLeft;
  const chs = mxChannels();
  const locked = (c) => c.kind === 'track' && c.ch.locked;
  const lockMute = !!(song.locks && song.locks.mute);
  body.innerHTML = chs.map((c, n) => {
    const f = chFx(c.ch);
    const dis = locked(c) ? 'aria-disabled="true"' : '';
    return `<div class="mxs ${c.ch.mute ? 'muted' : ''}" data-n="${n}" style="--tc:${c.color}">
      <div class="mxname" title="${escapeHtml(c.name)}">${escapeHtml(c.name)}</div>
      <div class="mxsec"><b>音質</b>${knobHtml('hi', f.hi, dis)}${knobHtml('mid', f.mid, dis)}${knobHtml('lo', f.lo, dis)}</div>
      <div class="mxsec"><b>つぶ・ひずみ</b>${knobHtml('comp', f.comp, dis)}${knobHtml('dist', f.dist, dis)}<i class="gr" title="いま音を小さくしている量（つぶ）"><i></i></i></div>
      <div class="mxsec"><b>ゆれ・やまびこ</b>${knobHtml('cho', f.cho, dis)}${knobHtml('dly', f.dly, dis)}</div>
      <div class="mxsec"><b>送り</b>${knobHtml('rev', f.rev, dis)}</div>
      <div class="mxsec pan">${knobHtml('pan', +c.ch.pan || 0, dis)}</div>
      <div class="mxms"><button class="mini mxm ${c.ch.mute ? 'on' : ''}" title="消音（ミュート）" ${lockMute ? 'disabled' : ''}>M</button><button class="mini mxso ${c.ch.solo ? 'on' : ''}" title="ソロ：これだけ鳴らす" ${lockMute ? 'disabled' : ''}>S</button></div>
      <div class="mxfad"><input type="range" class="fader" min="0" max="1" step="0.001" value="${volToFader(+c.ch.vol || 0, c.max)}" aria-label="${escapeHtml(c.name)}の音量" title="音量（ダブルクリックで 0dB）" ${locked(c) ? 'disabled' : ''}>${mxScale()}<canvas class="mtr" width="12" height="200"></canvas></div>
      <div class="mxdb"><output>${volDb(+c.ch.vol || 0)}</output><span class="pk" title="いちばん大きかった音（クリックで消す）">-∞</span></div>
    </div>`;
  }).join('') + `<div class="mxs master" style="--tc:var(--text)">
      <div class="mxname">全体</div>
      <div class="mxsec"><b>音質</b>${knobHtml('hi', song.eq.high, 'data-m="high"')}${knobHtml('mid', song.eq.mid, 'data-m="mid"')}${knobHtml('lo', song.eq.low, 'data-m="low"')}</div>
      <div class="mxsec"><b>響き</b>${knobHtml('rev', song.reverb, 'data-m="reverb"')}</div>
      <div class="mxfad"><input type="range" class="fader" min="0" max="1" step="0.001" value="${volToFader(song.master, 1.2)}" aria-label="全体の音量" title="全体の音量（ダブルクリックで 0dB）">${mxScale()}<canvas class="mtr" width="22" height="200"></canvas></div>
      <div class="mxdb"><output>${volDb(song.master)}</output><span class="pk" title="いちばん大きかった音（クリックで消す）">-∞</span></div>
    </div>`;
  body.scrollLeft = sl;
  // 全体のイコライザーのつまみは「全体」の意味に合わせて説明を変える
  body.querySelectorAll('.master .knob[data-k="rev"]').forEach((k) => (k.title = '全体の響き（リバーブ）の量'));
  MIX.meters = {};
  body.querySelectorAll('.mxs').forEach((el) => {
    const n = el.dataset.n;
    const c = n != null ? chs[+n] : null;
    const id = c ? c.ch.id : '_master';
    MIX.meters[id] = { cv: el.querySelector('.mtr'), pk: el.querySelector('.pk'), gr: el.querySelector('.gr i'), lv: [-99, -99], hold: [-99, -99], ht: [0, 0], peak: -Infinity };
    MIX.meters[id].pk.onclick = () => { MIX.meters[id].peak = -Infinity; MIX.meters[id].pk.textContent = '-∞'; MIX.meters[id].pk.classList.remove('clip'); };
    // 音量
    const fd = el.querySelector('.fader');
    const max = c ? c.max : 1.2;
    const setVol = (v) => {
      if (c) { c.ch.vol = v; mixLive(c); } else { song.master = v; if (player.graph) player.graph.out.gain.setTargetAtTime(v, actx.currentTime, 0.02); }
      el.querySelector('.mxdb output').textContent = volDb(v);
    };
    fd.oninput = () => setVol(+faderToVol(+fd.value, max).toFixed(3));
    fd.onpointerdown = fd.onfocus = () => mxBegin();
    fd.onchange = () => mxEnd('音量');
    fd.ondblclick = () => { mxBegin(); fd.value = volToFader(1, max); setVol(1); mxEnd('音量'); };
    if (c) {
      el.querySelector('.mxm').onclick = () => { edit(() => { c.ch.mute = !c.ch.mute; }, '消音'); mixLiveAll(); renderTracks(); mixRender(); };
      el.querySelector('.mxso').onclick = () => { edit(() => { c.ch.solo = !c.ch.solo; }, 'ソロ'); mixLiveAll(); renderTracks(); mixRender(); };
    }
    el.querySelectorAll('.knob').forEach((kn) => knobWire(kn, c));
  });
  mxPlayBtn();
}
function mxScale() {
  return `<div class="mxscale">${[6, 0, -6, -12, -24, -48].map((db) => `<span style="bottom:${(mDbPos(db) * 100).toFixed(1)}%">${db > 0 ? '+' + db : db}</span>`).join('')}</div>`;
}
// メーターの目もり：-60dB（下）〜 +6dB（上）
function mDbPos(db) { return clamp((db + 60) / 66, 0, 1); }
function mxBegin() { if (!MIX.snap) MIX.snap = snapshot(); }
function mxEnd(label) {
  if (MIX.snap && snapshot() !== MIX.snap) { pushUndo(MIX.snap, label); updateUndoButtons(); }
  MIX.snap = null;
  autosaveSoon();
}
function knobWire(kn, c) {
  if (kn.getAttribute('aria-disabled') === 'true') return;
  const k = kn.dataset.k, K = MX_KNOBS[k], m = kn.dataset.m;
  const get = () => {
    if (m) return m === 'reverb' ? song.reverb : song.eq[m];
    return k === 'pan' ? +c.ch.pan || 0 : chFx(c.ch)[k];
  };
  const set = (v) => {
    v = clamp(v, K.min, K.max);
    if (k === 'pan' && Math.abs(v) < 0.03) v = 0;
    v = Math.round(v * 1000) / 1000;
    if (m) mxMasterSet(m, v);
    else if (k === 'pan') { c.ch.pan = v; mixLive(c); }
    else { const f = chFx(c.ch); f[k] = v; const s = sanFx(f); if (s) c.ch.fx = s; else delete c.ch.fx; mixLive(c); }
    const tmp = document.createElement('div');
    tmp.innerHTML = knobHtml(k, v);
    const nk = tmp.firstElementChild;
    kn.querySelector('svg').replaceWith(nk.querySelector('svg'));
    kn.querySelector('output').textContent = K.fmt(v);
    kn.classList.toggle('moved', v !== K.def);
    kn.setAttribute('aria-valuenow', v);
    kn.setAttribute('aria-valuetext', K.fmt(v));
  };
  let drag = null;
  kn.onpointerdown = (e) => { e.preventDefault(); kn.focus(); mxBegin(); kn.setPointerCapture(e.pointerId); drag = { y: e.clientY, v: get() }; kn.classList.add('drag'); };
  kn.onpointermove = (e) => { if (!drag) return; const fine = e.shiftKey ? 0.2 : 1; set(drag.v + ((drag.y - e.clientY) / 140) * (K.max - K.min) * fine); };
  kn.onpointerup = kn.onpointercancel = () => { if (!drag) return; drag = null; kn.classList.remove('drag'); mxEnd(K.cap); };
  kn.ondblclick = () => { mxBegin(); set(K.def); mxEnd(K.cap); };
  kn.onwheel = (e) => { e.preventDefault(); mxBegin(); set(get() - Math.sign(e.deltaY) * (K.max - K.min) / 48); clearTimeout(kn._wt); kn._wt = setTimeout(() => mxEnd(K.cap), 400); };
  kn.onkeydown = (e) => {
    const st = (K.max - K.min) / (e.shiftKey ? 96 : 24);
    const d = { ArrowUp: st, ArrowRight: st, ArrowDown: -st, ArrowLeft: -st }[e.key];
    if (d != null) { e.preventDefault(); mxBegin(); set(get() + d); mxEnd(K.cap); }
    else if (e.key === 'Home' || e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); mxBegin(); set(K.def); mxEnd(K.cap); }
  };
}
function mxMasterSet(m, v) {
  const pg = player.graph;
  if (m === 'reverb') {
    song.reverb = v;
    if (pg) { pg.wet.gain.value = v * 0.6; if (v > 0 && !pg._revOn) { pg.send.connect(pg.rev); pg._revOn = true; } }
  } else {
    song.eq[m] = v;
    if (pg) { pg.eqL.gain.value = song.eq.low; pg.eqM.gain.value = song.eq.mid; pg.eqH.gain.value = song.eq.high; }
  }
}
// 再生中の音に、いまの設定を反映する
function mixLive(c) {
  const g = player.graph;
  if (!g || !g.strips) return;
  const s = g.strips[c.ch.id];
  if (!s) return;
  stripApply(s, chFx(c.ch), false);
  // オートメーションの線があるものは、線のほうで決める
  const au = c.ch.auto || {};
  if (s.pan && !au.pan) s.pan.pan.setTargetAtTime(clamp(+c.ch.pan || 0, -1, 1), actx.currentTime, 0.02);
  const vol = c.kind === 'audio' ? (laneAudible(c.ch) ? clamp(+c.ch.vol || 0, 0, 1.5) : 0) : c.ch.vol;
  if (!au.vol) s.in.gain.setTargetAtTime(vol, actx.currentTime, 0.02);
}
function mixLiveAll() { mxChannels().forEach(mixLive); }
function mixAfterRestore() {
  mixLiveAll();
  const g = player.graph;
  if (g) { mxMasterSet('reverb', song.reverb); mxMasterSet('low', song.eq.low); g.out.gain.value = song.master; }
  if (MIX.open) mixRender();
}
function openMixer() {
  const d = mxDialog();
  if (MIX.open) { d.close(); return; }
  try { ensureAudio(); } catch (e) { /* 音がまだ使えない */ }
  if (typeof closePops === 'function') closePops();
  if ($('#dlgPal').open) $('#dlgPal').close();
  d.showModal();
  MIX.open = true;
  mixRender();
  cancelAnimationFrame(MIX.raf);
  const buf = new Float32Array(1024);
  let last = performance.now();
  const peakOf = (an) => { an.getFloatTimeDomainData(buf); let p = 0; for (let i = 0; i < buf.length; i++) { const a = Math.abs(buf[i]); if (a > p) p = a; } return p; };
  const loop = (now) => {
    if (!MIX.open) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const g = player.graph;
    mxPlayBtn();
    for (const id in MIX.meters) {
      const M = MIX.meters[id];
      let ps = [0, 0];
      if (g) {
        if (id === '_master') { const B = g.base || g; if (B.anL) ps = [peakOf(B.anL), peakOf(B.anR)]; }
        else { const s = g.strips && g.strips[id]; if (s && s.an) { const p = peakOf(s.an); ps = [p, p]; } if (s && M.gr) M.gr.style.width = s.cOn ? Math.min(100, (-s.cp.reduction / 20) * 100) + '%' : '0'; }
      } else if (M.gr) M.gr.style.width = '0';
      const stereo = id === '_master';
      for (let ch = 0; ch < (stereo ? 2 : 1); ch++) {
        const db = ps[ch] > 0 ? 20 * Math.log10(ps[ch]) : -99;
        // 上がるのはすぐ、下がるのはゆっくり（1秒で 26dB）
        M.lv[ch] = Math.max(db, M.lv[ch] - 26 * dt);
        if (db >= M.hold[ch] || now - M.ht[ch] > 1500) { M.hold[ch] = db; M.ht[ch] = now; }
        if (db > -98 && db > M.peak) {
          M.peak = db;
          M.pk.textContent = db.toFixed(1);
          M.pk.classList.toggle('clip', db > -0.01);
        }
      }
      mxDrawMeter(M, stereo);
    }
    MIX.raf = requestAnimationFrame(loop);
  };
  MIX.raf = requestAnimationFrame(loop);
}
function mxDrawMeter(M, stereo) {
  const cv = M.cv;
  if (!cv) return;
  const h = cv.clientHeight || 200;
  if (cv.height !== h * 2) { cv.height = h * 2; cv.width = (stereo ? 22 : 12) * 2; }
  const x = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  x.clearRect(0, 0, W, H);
  const n = stereo ? 2 : 1;
  const bw = stereo ? (W - 2) / 2 : W;
  if (!M.grad || M.grad.h !== H) {
    const gr = x.createLinearGradient(0, H, 0, 0);
    gr.addColorStop(0, '#2fb36b'); gr.addColorStop(mDbPos(-18), '#5fd068'); gr.addColorStop(mDbPos(-6), '#e8c33a'); gr.addColorStop(mDbPos(-0.5), '#ef8a2c'); gr.addColorStop(mDbPos(0), '#e5484d'); gr.addColorStop(1, '#e5484d');
    M.grad = gr; M.grad.h = H;
  }
  for (let ch = 0; ch < n; ch++) {
    const x0 = ch * (bw + 2);
    x.fillStyle = 'rgba(127,127,127,.18)';
    x.fillRect(x0, 0, bw, H);
    const y = H - mDbPos(M.lv[ch]) * H;
    x.fillStyle = M.grad;
    x.fillRect(x0, y, bw, H - y);
    if (M.hold[ch] > -60) { const yh = H - mDbPos(M.hold[ch]) * H; x.fillStyle = M.hold[ch] > -0.01 ? '#e5484d' : '#e8e8e8'; x.fillRect(x0, Math.max(0, yh - 2), bw, 3); }
  }
  // 0dB の線
  x.fillStyle = 'rgba(229,72,77,.6)';
  x.fillRect(0, H - mDbPos(0) * H, W, 1);
}
addEventListener('keydown', (e) => {
  if (e.key !== 'F3' || e.defaultPrevented) return;
  if (/INPUT|SELECT|TEXTAREA/.test((e.target && e.target.tagName) || '') || (e.target && e.target.isContentEditable)) return;
  e.preventDefault();
  openMixer();
});
if ($('#btnPal')) $('#btnPal').onclick = openMixer;
