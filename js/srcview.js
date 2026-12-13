/* ---------- もとの楽譜（原譜）と ならべて見る ----------
   スキャンした楽譜（PDF・PNG・JPEG）を、画面の右に出して、いまの小節のページを見られるようにする。
   ・絵そのものは、曲のファイルには入れない（そのつど、えらんで読みこむ。アプリも曲も重くならない）
   ・「何ページ目が、何小節目からか」だけを、曲のファイルに入れる：song.srcMap = { ページ: はじめの小節（0はじまり） }
   ・PDF は、ブラウザに はじめから入っている PDF の表示を使う（新しい部品は足さない） */
const SV = { kind: '', urls: [], name: '', pages: 0, page: 1, zoom: 100, follow: true, timer: 0, lastBar: -1 };

// いまの小節（楽譜の画面ではカーソル、ほかの画面では再生をはじめる所）
function srcBarNow() { return barOf(Math.min(ui.view === 'score' ? ui.sc.cursor || 0 : ui.startTick || 0, totalTicks() - 1)); }
// ページ ⇔ 小節
function srcPairs() { return Object.entries(song.srcMap || {}).map(([p, b]) => [+p, +b]).sort((a, z) => a[0] - z[0]); }
function srcPageOf(bar) { let pg = 0; for (const [p, b] of srcPairs()) if (b <= bar) pg = p; return pg; } // 0＝まだ決めていない
function srcRangeOf(page) {
  const ps = srcPairs(); const i = ps.findIndex((x) => x[0] === page);
  if (i < 0) return null;
  const next = ps.slice(i + 1).find((x) => x[1] > ps[i][1]);
  return [ps[i][1], next ? next[1] - 1 : song.bars - 1];
}
function srcSetFirst(page, barNo) {
  // barNo＝画面に出ている小節番号（1はじまり。弱起の曲は 0 から）
  const b = song.pickup ? barNo : barNo - 1;
  edit(() => { song.srcMap = { ...(song.srcMap || {}) }; if (Number.isInteger(b) && b >= 0 && b < song.bars) song.srcMap[page] = b; else delete song.srcMap[page]; if (!Object.keys(song.srcMap).length) delete song.srcMap; }, 'もとの楽譜のページ');
}
// まとめて入れる：「1:1 2:7 3:13」（ページ:はじめの小節）
function srcSetMany(text) {
  const pairs = [...String(text).matchAll(/(\d+)\s*[:：=＝]\s*(\d+)/g)].map((m) => [+m[1], +m[2]]).filter(([p]) => p >= 1 && p <= 999);
  if (!pairs.length) return 0;
  edit(() => { song.srcMap = { ...(song.srcMap || {}) }; for (const [p, n] of pairs) { const b = song.pickup ? n : n - 1; if (b >= 0 && b < song.bars) song.srcMap[p] = b; } if (!Object.keys(song.srcMap).length) delete song.srcMap; }, 'もとの楽譜のページ');
  return pairs.length;
}
// PDF のページ数（ファイルの中の「ページ」のしるしを数える。数えられない PDF もあるので、その時は 0）
function srcPdfPages(u8) {
  let s = ''; const CH = 65536;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
  const m = s.match(/\/Type\s*\/Page(?![s\w])/g);
  return m ? m.length : 0;
}
async function srcLoad(files) {
  const list = [...files].filter((f) => /pdf|png|jpe?g/i.test(f.type) || /\.(pdf|png|jpe?g)$/i.test(f.name));
  if (!list.length) { toast('PDF・PNG・JPEG のファイルをえらんでください'); return false; }
  for (const u of SV.urls) URL.revokeObjectURL(u);
  const pdf = list.find((f) => /pdf/i.test(f.type) || /\.pdf$/i.test(f.name));
  if (pdf) {
    SV.kind = 'pdf'; SV.urls = [URL.createObjectURL(pdf)]; SV.name = pdf.name;
    SV.pages = srcPdfPages(new Uint8Array(await pdf.arrayBuffer()));
  } else {
    // 絵は、1まいが1ページ。名前の順（数字は数として）にならべる
    list.sort((a, z) => a.name.localeCompare(z.name, undefined, { numeric: true }));
    SV.kind = 'img'; SV.urls = list.map((f) => URL.createObjectURL(f)); SV.name = list.length > 1 ? `${list[0].name} ほか ${list.length - 1}まい` : list[0].name; SV.pages = list.length;
  }
  SV.page = srcPageOf(srcBarNow()) || 1; SV.lastBar = -1;
  srcDraw();
  return true;
}
function srcGo(page) {
  page = Math.max(1, SV.pages ? Math.min(SV.pages, page) : page);
  if (page === SV.page && $('#srcView') && $('#srcView').firstChild) return;
  SV.page = page; srcDraw();
}
function srcZoom(z) { SV.zoom = clamp(Math.round(z), 50, 400); srcDraw(); }
// いまの小節のページへ（決めてある時だけ）
function srcFollow(force) {
  const b = srcBarNow();
  if (!force && b === SV.lastBar) return;
  SV.lastBar = b;
  const pg = srcPageOf(b);
  if (pg) srcGo(pg);
}
function srcDraw() {
  const dlg = $('#dlgSrc');
  if (!dlg) return;
  const rg = srcRangeOf(SV.page);
  const num = (b) => (song.pickup ? b : b + 1);
  dlg.querySelector('#srcPg').textContent = SV.kind ? `${SV.page}${SV.pages ? ' / ' + SV.pages : ''} ページ` : '';
  dlg.querySelector('#srcRange').textContent = SV.kind ? (rg ? `${num(rg[0])}〜${num(rg[1])}小節` : '（小節は まだ決めていません）') : '';
  dlg.querySelector('#srcZoomV').textContent = SV.zoom + '%';
  dlg.querySelector('#srcFirst').value = rg ? num(rg[0]) : '';
  dlg.querySelector('#srcName').textContent = SV.name || '';
  const v = dlg.querySelector('#srcView');
  if (!SV.kind) { v.innerHTML = '<p class="muted">もとの楽譜（PDF・PNG・JPEG）をえらぶと、ここに出ます。<br>絵は、曲のファイルには入りません（アプリをとじると消えます）。<br>「何ページ目が 何小節目からか」だけ、曲といっしょに しまわれます。</p>'; return; }
  if (SV.kind === 'pdf') {
    // ページを変えるときは、わくごと作りなおす（#page= を変えるだけでは、うごかないブラウザがある）
    v.innerHTML = '';
    const f = document.createElement('iframe');
    f.className = 'srcpdf'; f.title = 'もとの楽譜'; f.src = `${SV.urls[0]}#page=${SV.page}&zoom=${SV.zoom}`;
    v.appendChild(f);
  } else {
    let im = v.querySelector('img');
    if (!im) { v.innerHTML = ''; im = document.createElement('img'); im.alt = 'もとの楽譜'; im.className = 'srcimg'; v.appendChild(im); }
    const u = SV.urls[SV.page - 1];
    if (im.src !== u) { im.src = u; v.scrollTop = 0; }
    im.style.width = SV.zoom + '%';
  }
}
function srcOpen() {
  let dlg = $('#dlgSrc');
  if (!dlg) {
    dlg = document.createElement('dialog'); dlg.id = 'dlgSrc'; dlg.className = 'dlg srcpanel';
    dlg.innerHTML = `<div class="srchead"><h3>もとの楽譜</h3><span id="srcName" class="muted small"></span><span class="grow"></span><button class="mini" id="srcWide" title="パネルを広く／せまく">⇔</button><button class="mini" id="srcClose" title="とじる">✕</button></div>
      <div class="srcbar"><label class="mini srcpick">ファイルをえらぶ<input type="file" id="srcFile" accept="application/pdf,image/png,image/jpeg,.pdf,.png,.jpg,.jpeg" multiple hidden></label>
        <button class="mini" id="srcPrev" title="前のページ">◀</button><b id="srcPg"></b><button class="mini" id="srcNext" title="つぎのページ">▶</button>
        <span id="srcRange" class="muted small"></span><span class="grow"></span>
        <button class="mini" id="srcZoomO" title="小さく">−</button><span id="srcZoomV" class="small"></span><button class="mini" id="srcZoomI" title="大きく">＋</button></div>
      <div class="srcbar"><label class="chk small"><input type="checkbox" id="srcFollowC" checked> いまの小節のページを出す</label><button class="mini" id="srcNow">いまの小節へ</button><span class="grow"></span>
        <label class="small">このページは <input type="number" id="srcFirst" min="0" max="2000" style="width:5em"> 小節目から</label><button class="mini" id="srcSet">きめる</button></div>
      <details class="srcmany"><summary class="small">ページと小節を まとめて入れる</summary><p class="muted small">「ページ:はじめの小節」を ならべます。れい：1:1 2:7 3:13</p><textarea id="srcMany" rows="2" placeholder="1:1 2:7 3:13"></textarea><button class="mini" id="srcManyB">入れる</button></details>
      <div id="srcView" class="srcview"></div>`;
    document.body.appendChild(dlg);
    const q = (s) => dlg.querySelector(s);
    q('#srcClose').onclick = () => dlg.close();
    dlg.addEventListener('close', () => { clearInterval(SV.timer); SV.timer = 0; });
    q('#srcWide').onclick = () => dlg.classList.toggle('wide');
    q('#srcFile').onchange = (e) => { srcLoad(e.target.files); e.target.value = ''; };
    q('#srcPrev').onclick = () => srcGo(SV.page - 1);
    q('#srcNext').onclick = () => srcGo(SV.page + 1);
    q('#srcZoomO').onclick = () => srcZoom(SV.zoom / 1.25);
    q('#srcZoomI').onclick = () => srcZoom(SV.zoom * 1.25);
    q('#srcFollowC').onchange = (e) => { SV.follow = e.target.checked; if (SV.follow) srcFollow(true); };
    q('#srcNow').onclick = () => { if (!srcPageOf(srcBarNow())) toast('このあたりのページは、まだ決めていません'); srcFollow(true); };
    q('#srcSet').onclick = () => { const n = parseInt(q('#srcFirst').value, 10); srcSetFirst(SV.page, Number.isFinite(n) ? n : -1); srcDraw(); };
    q('#srcManyB').onclick = () => { const n = srcSetMany(q('#srcMany').value); toast(n ? `${n}ページぶんを入れました` : '「1:1 2:7」のように書いてください'); srcDraw(); if (SV.follow) srcFollow(true); };
  }
  srcDraw();
  if (!dlg.open) dlg.show(); // show：うしろの楽譜も さわれる
  // 開いているあいだだけ、いまの小節を ときどき見て、ページを合わせる（軽い しらべものだけ）
  if (!SV.timer) SV.timer = setInterval(() => { if (SV.follow && SV.kind && dlg.open) srcFollow(false); }, 400);
}
