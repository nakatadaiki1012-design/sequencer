/* ============================================================
   音のキャラクター（トラックごとの音色づくり）
   ・ぱっと見：えらぶだけの「キャラクター」20種類（やわらかい・明るい・太い・ひずみ…）
   ・開くと：13このつまみで細かく（音の形・音の色・効果）
   ・重くしない工夫：音を出す部品はふやさない。
       音の色・効果 → もとからあるトラックの通り道（tr.fx：使うものだけつながる）の設定を変えるだけ
       音の形 → 1音ごとの「鳴らし方の数字」を変えるだけ（tr.tone：立ち上がり・よいん・長さ・オクターブ・高さの微調整）
     キャラクターを使っていないトラックは、今までとまったく同じ道を通る
   ============================================================ */
const TONE_PRESETS = {
  normal: { name: 'ふつう', icon: '🎵', tip: 'その楽器の、そのままの音' },
  soft: { name: 'やわらかい', icon: '☁️', tip: '角のとれた、やさしい音', fx: { hi: -5 }, tone: { soft: 0.25 } },
  bright: { name: '明るい', icon: '☀️', tip: 'はっきりして、前に出てくる音', fx: { hi: 6, mid: 1 } },
  sparkle: { name: 'きらきら', icon: '✨', tip: '高い音がかがやいて、少しゆれる', fx: { hi: 8, cho: 0.35 } },
  warm: { name: 'あたたかい', icon: '🧡', tip: '低い音がふくよかで、耳にやさしい', fx: { lo: 3, hi: -4, comp: 0.2 } },
  fat: { name: '太い', icon: '🐘', tip: 'どっしりして、力のある音', fx: { lo: 6, mid: -1, comp: 0.3 } },
  thin: { name: '細い', icon: '🪶', tip: '低い音をけずった、軽い音', fx: { lo: -8, hi: 3 } },
  dark: { name: 'こもった', icon: '🌙', tip: 'ふたをしたような、おとなしい音', fx: { hi: -10, mid: -2 } },
  far: { name: '遠くで鳴る', icon: '🏔', tip: '遠くから聞こえてくるような音', fx: { hi: -7, lo: -3, dly: 0.15 }, tone: { soft: 0.35, ring: 0.4 } },
  near: { name: '近くで鳴る', icon: '👂', tip: 'ひびきをへらした、目の前の音', fx: { rev: 0.15, mid: 2 } },
  wide: { name: '広がる', icon: '🌊', tip: 'ゆらゆら重なって、左右に広がる', fx: { cho: 0.6 } },
  dreamy: { name: 'ふわっと', icon: '🫧', tip: 'ゆっくり立ち上がって、長くのこる', fx: { cho: 0.4, hi: -3 }, tone: { soft: 0.8, ring: 0.8 } },
  echo: { name: 'やまびこ', icon: '🗻', tip: '音がくり返して返ってくる', fx: { dly: 0.5 } },
  retro: { name: 'レトロ', icon: '📻', tip: '古いラジオから聞こえるような音', fx: { lo: -10, hi: -8, mid: 7, dist: 0.12 } },
  crunch: { name: 'ひずみ', icon: '⚡', tip: 'ロックギターのような、ざらっとした音', fx: { dist: 0.45, mid: 3 } },
  heavy: { name: 'はげしいひずみ', icon: '🔥', tip: 'ハードロックのような、はげしい音', fx: { dist: 0.85, lo: 3, comp: 0.4 } },
  short: { name: 'みじかくはずむ', icon: '🏀', tip: '音を短く切って、はずむように', tone: { len: 0.5, ring: -0.6 } },
  long: { name: 'たっぷりのばす', icon: '🎻', tip: '音をつなげて、長くひびかせる', tone: { len: 1.3, ring: 0.6 } },
  octup: { name: '1オクターブ上', icon: '⬆️', tip: '楽譜はそのまま、高い音で鳴らす', tone: { oct: 1 } },
  octdn: { name: '1オクターブ下', icon: '⬇️', tip: '楽譜はそのまま、低い音で鳴らす', tone: { oct: -1 } },
};
const TONE_DEF = { soft: 0, ring: 0, len: 1, oct: 0, tune: 0 };
// つまみ：[場所（tone＝音の形／fx＝通り道）, かぎ, 名前, 小さいとき, 大きいとき, 最小, 最大, きざみ]
const TONE_KNOBS = {
  '音の形': [
    ['tone', 'soft', '立ち上がり', 'すぐ鳴る', 'ふわっと', 0, 1, 0.01],
    ['tone', 'ring', 'よいん', '短い', '長い', -1, 1, 0.01],
    ['tone', 'len', '音の長さ', '短く切る', 'つなげる', 0.3, 1.6, 0.01],
    ['tone', 'oct', 'オクターブ', '2つ下', '2つ上', -2, 2, 1],
    ['tone', 'tune', '高さの微調整', '少し低く', '少し高く', -50, 50, 1],
  ],
  '音の色': [
    ['fx', 'lo', '太さ（低い音）', '細い', '太い', -12, 12, 0.5],
    ['fx', 'mid', 'まん中の音', 'へこむ', '前に出る', -12, 12, 0.5],
    ['fx', 'hi', '明るさ（高い音）', 'こもる', 'きらきら', -12, 12, 0.5],
  ],
  '効果': [
    ['fx', 'dist', 'ひずみ', 'なし', 'はげしい', 0, 1, 0.01],
    ['fx', 'cho', 'ゆれ・広がり', 'なし', '大きい', 0, 1, 0.01],
    ['fx', 'dly', 'やまびこ', 'なし', '大きい', 0, 1, 0.01],
    ['fx', 'rev', 'ひびき', 'なし', 'たっぷり', 0, 1, 0.01],
    ['fx', 'comp', 'まとまり（音のつぶをそろえる）', 'なし', '強い', 0, 1, 0.01],
  ],
};
const toneUi = { ti: 0, open: false };
function toneOf(tr) { return Object.assign({}, TONE_DEF, tr.tone || {}); }
function toneClean(o) { const t = { soft: clamp(+o.soft || 0, 0, 1), ring: clamp(+o.ring || 0, -1, 1), len: clamp(+o.len || 1, 0.3, 1.6), oct: clamp(Math.round(+o.oct || 0), -2, 2), tune: clamp(+o.tune || 0, -50, 50) }; return t.soft || t.ring || t.len !== 1 || t.oct || t.tune ? t : null; }
// いまの設定が、どのキャラクターと同じか（つまみを動かしたら「じぶんの設定」）
function toneKindOf(tr) {
  const f = chFx(tr), t = toneOf(tr);
  for (const k in TONE_PRESETS) {
    const P = TONE_PRESETS[k], pf = Object.assign({}, FX_DEF, P.fx || {}), pt = Object.assign({}, TONE_DEF, P.tone || {});
    if (Object.keys(FX_DEF).every((x) => Math.abs(pf[x] - f[x]) < 0.005) && Object.keys(TONE_DEF).every((x) => Math.abs(pt[x] - t[x]) < 0.005)) return k;
  }
  return '';
}
function toneName(tr) { const k = toneKindOf(tr); return k ? TONE_PRESETS[k].name : 'じぶんの設定'; }
// プリセットをトラックに書きこむだけ（元にもどす記録はしない。先生モードからも使う）
function toneSet(tr, k) {
  const P = TONE_PRESETS[k];
  if (!tr || !P) return false;
  const fx = sanFx(Object.assign({}, FX_DEF, P.fx || {}));
  if (fx) tr.fx = fx; else delete tr.fx;
  const t = P.tone && tr.type !== 'drum' ? toneClean(Object.assign({}, TONE_DEF, P.tone)) : null;
  if (t) tr.tone = t; else delete tr.tone;
  if (k === 'normal') delete tr.toneK; else tr.toneK = k;
  return true;
}
function toneApply(tr, k) {
  if (!TONE_PRESETS[k]) return;
  edit(() => toneSet(tr, k), '音のキャラクター');
  toneLive(tr);
}
function toneLive(tr) { if (typeof mixLive === 'function') mixLive({ ch: tr }); }
// ためしに鳴らす：そのトラックの通り道と同じものを1つだけ作って鳴らし、鳴り終わったらかたづける
let toneDemoOff = null;
function toneDemo(tr) {
  const ctx = ensureAudio();
  if (toneDemoOff) toneDemoOff();
  const sess = ctx.createGain(); sess.connect(previewOut);
  const send = ctx.createGain();
  const live = ctx._live;
  if (live && live.rev && song.reverb > 0) send.connect(live.rev);
  const graph = { session: sess, send, outs: {}, strips: {}, pans: {} };
  const s = mixStrip(ctx, graph, { id: '_tone', pan: 0, fx: tr.fx }, 1);
  const t0 = ctx.currentTime + 0.05;
  const real = tr.real !== false;
  if (tr.type === 'drum') {
    const kit = Sound.KITS.find((k) => k.id === tr.kit) || Sound.KITS[0];
    const L = kit.list, n = L.length;
    [L[n - 1], L[n - 4] || L[0], L[n - 2] || L[0], L[n - 4] || L[0]].forEach((id, i) => Sound.playDrum(ctx, s.in, id, t0 + i * 0.22, 0.9, real));
  } else {
    const tn = toneOf(tr);
    const low = ['ebass', 'acbass', 'contrabass', 'cello', 'sbass1', 'sbass2', 'sbass3', 'sbass4', 'sbass5', 'sbass6', 'sbass7', 'sbass8', 'sbass9', 'sbass10', 'sbass11', 'sbass12', 'tuba', 'bassoon', 'trombone', 'basstrombone', 'timpani'].includes(tr.inst) ? 41 : 60;
    const seq = tr.type === 'chord' ? [[0, 0.5, [0, 4, 7]], [0.55, 0.9, [-3, 0, 4]]] : [[0, 0.25, [0]], [0.22, 0.25, [4]], [0.44, 0.25, [7]], [0.66, 0.7, [12]]];
    Sound.setTone(tr.tone || null);
    for (const [at, len, ps] of seq) for (const p of ps) Sound.playNote(ctx, s.in, tr.inst, low + p + tn.oct * 12 + tn.tune / 100, t0 + at, len * tn.len, 0.75, real);
    Sound.setTone(null);
  }
  let done = false;
  const off = () => { if (done) return; done = true; clearTimeout(tm); try { sess.gain.setTargetAtTime(0, ctx.currentTime, 0.02); } catch (e) { /* もう止まっている */ } setTimeout(() => { try { sess.disconnect(); send.disconnect(); if (s.hOsc) s.hOsc.stop(); } catch (e) { /* もうはずれている */ } }, 150); if (toneDemoOff === off) toneDemoOff = null; };
  const tm = setTimeout(off, 3800);
  toneDemoOff = off;
}
function gbToneOpen(ti) {
  if (ti == null) ti = typeof cur === 'number' ? cur : 0;
  const tr = song.tracks[ti];
  if (!tr) return;
  if (typeof locked === 'function' && locked(tr)) return toast('このトラックはロックされています');
  toneUi.ti = ti;
  let dlg = $('#dlgTone');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'dlgTone'; dlg.className = 'dlg gbdlg gbtone'; document.body.appendChild(dlg); dlg.addEventListener('close', () => { if (toneDemoOff) toneDemoOff(); renderTracks(); }); }
  const kind = toneKindOf(tr);
  const f = chFx(tr), tn = toneOf(tr);
  const drum = tr.type === 'drum';
  const instName = drum ? (Sound.KITS.find((k) => k.id === tr.kit) || Sound.KITS[0]).name : Sound.INSTRUMENTS[tr.inst] || tr.inst;
  const val = (place, k) => (place === 'fx' ? f[k] : tn[k]);
  const show = (k, v) => (k === 'oct' ? (v > 0 ? `+${v}` : `${v}`) : k === 'tune' ? `${v > 0 ? '+' : ''}${Math.round(v)}` : k === 'len' ? `${Math.round(v * 100)}%` : ['lo', 'mid', 'hi'].includes(k) ? `${v > 0 ? '+' : ''}${(+v).toFixed(1)}` : `${Math.round(v * 100)}`);
  dlg.innerHTML = `<h3>音のキャラクター</h3>
    <div class="btnrow"><select id="toneTr" aria-label="トラック">${song.tracks.map((t, i) => `<option value="${i}" ${i === ti ? 'selected' : ''}>${escapeHtml(t.name)}</option>`).join('')}</select><span class="muted small">楽器：${escapeHtml(instName)}</span><span style="flex:1"></span><button class="mini" id="toneTry">▶ 聞く</button></div>
    <p class="muted small">同じ楽器でも、えらぶだけで音のふんいきが変わります。おすと、すぐに音で確かめられます。</p>
    <div class="tonegrid">${Object.entries(TONE_PRESETS).filter(([, P]) => !drum || !P.tone || P.fx).map(([k, P]) => `<button class="tonechip ${kind === k ? 'on' : ''}" data-k="${k}" title="${P.tip}"><span class="ti">${P.icon}</span><span>${P.name}</span></button>`).join('')}</div>
    <p class="muted small" id="toneTip">${kind ? TONE_PRESETS[kind].tip : 'じぶんで細かく決めた設定です'}</p>
    <details class="tonepro" ${toneUi.open ? 'open' : ''}><summary>くわしく設定する（つまみ13こ）${kind ? '' : '　<b>● じぶんの設定</b>'}</summary>
      ${Object.entries(TONE_KNOBS).filter(([g]) => !(drum && g === '音の形')).map(([g, list]) => `<div class="sub">${g}</div><div class="toneknobs">${list.map(([place, k, nm, lo, hi, mn, mx, st]) => `<label class="synk"><span class="synn">${nm} <output>${show(k, val(place, k))}</output></span><input type="range" min="${mn}" max="${mx}" step="${st}" value="${val(place, k)}" data-p="${place}" data-k="${k}" aria-label="${nm}"><span class="synl"><i>${lo}</i><i>${hi}</i></span></label>`).join('')}</div>`).join('')}
      <p class="muted small">「音の色」と「効果」は、ミキサー（F3）のつまみと同じものです。どちらで変えても同じ音になります。</p>
    </details>
    <div class="btnrow" style="margin-top:12px"><button class="mini" id="toneReset" ${kind === 'normal' ? 'disabled' : ''}>ふつうにもどす</button><span style="flex:1"></span><button class="mini accent" id="toneClose">とじる</button></div>`;
  dlg.querySelector('#toneTr').onchange = (e) => gbToneOpen(+e.target.value);
  dlg.querySelector('#toneTry').onclick = () => toneDemo(tr);
  dlg.querySelectorAll('.tonechip').forEach((b) => (b.onclick = () => { toneApply(tr, b.dataset.k); gbToneOpen(ti); if (!player.on) toneDemo(tr); }));
  dlg.querySelector('.tonepro').addEventListener('toggle', (e) => { toneUi.open = e.target.open; });
  let tm = 0;
  dlg.querySelectorAll('.tonepro input').forEach((inp) => {
    const place = inp.dataset.p, k = inp.dataset.k;
    const put = (v) => { if (place === 'fx') { const fx = sanFx(Object.assign({}, chFx(tr), { [k]: v })); if (fx) tr.fx = fx; else delete tr.fx; } else { const t = toneClean(Object.assign({}, toneOf(tr), { [k]: v })); if (t) tr.tone = t; else delete tr.tone; } delete tr.toneK; };
    // 動かしているあいだは音だけ変えて、はなしたときに「元に戻す」に入れる
    inp.oninput = () => { if (!inp._before) inp._before = JSON.stringify([tr.fx || null, tr.tone || null, tr.toneK || null]); put(+inp.value); inp.parentNode.querySelector('output').textContent = show(k, +inp.value); toneLive(tr); clearTimeout(tm); if (!player.on) tm = setTimeout(() => toneDemo(tr), 150); };
    inp.onchange = () => {
      const v = +inp.value;
      if (inp._before) { const [fx0, t0, k0] = JSON.parse(inp._before); if (fx0) tr.fx = fx0; else delete tr.fx; if (t0) tr.tone = t0; else delete tr.tone; if (k0) tr.toneK = k0; else delete tr.toneK; inp._before = null; }
      edit(() => put(v), '音のキャラクター（つまみ）');
      toneLive(tr);
      clearTimeout(tm);
      gbToneOpen(ti);
    };
  });
  dlg.querySelector('#toneReset').onclick = () => { toneApply(tr, 'normal'); gbToneOpen(ti); if (!player.on) toneDemo(tr); };
  dlg.querySelector('#toneClose').onclick = () => dlg.close();
  if (!dlg.open) dlg.showModal();
}
// 楽器えらびの画面に、入り口を足す
const toneRenderPicker0 = renderPicker;
// eslint-disable-next-line no-func-assign
renderPicker = function () {
  toneRenderPicker0.apply(this, arguments);
  const box = $('#instBody');
  if (!box || !picker || box.querySelector('.tonerow')) return;
  const tr = song.tracks[picker.ti];
  if (!tr) return;
  box.insertAdjacentHTML('beforeend', `<div class="tonerow"><button class="mini" id="instTone" type="button" title="同じ楽器のまま、音のふんいきを変えます（やわらかい・明るい・ひずみ など20種類。くわしい設定もできます）">🎨 音のキャラクターを変える</button><span class="muted small">いま：${escapeHtml(toneName(tr))}</span></div>`);
  box.querySelector('#instTone').onclick = () => { const ti = picker.ti; $('#instOk').click(); gbToneOpen(ti); };
};
GB_CMDS.push(['音のキャラクター（同じ楽器のまま、やわらかい・明るい・太い・ひずみ などに変える）', 'tone timbre character sound 音色 音質 キャラクター やわらかい 明るい 太い ひずみ 音の長さ オクターブ よいん 立ち上がり', () => gbToneOpen()]);
gbBtn('btnTone', () => gbToneOpen());
