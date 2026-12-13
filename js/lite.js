// 授業モード（機能をしぼる）：マス目での曲づくりだけにする。
//   ・先生用設定の「授業モード」（song.locks.lite。曲ファイル・共有URLに入る。なくてもよい項目）
//   ・アドレスのうしろに ?jugyo をつけて開く（その画面のあいだ ずっと）
// ボタンをかくすのは CSS（body.lite）。ここは、切りかえ・キーボードの近道・トラックの数だけ。
const LITE_URL = /[?&]jugyo\b/.test(location.search);
const LITE_MAX_TRACKS = 8;
function liteOn() { return document.body.classList.contains('lite'); }
function liteFull() { return liteOn() && song.tracks.length >= LITE_MAX_TRACKS; }
function applyLite() {
  const on = LITE_URL || !!(song && song.locks && song.locks.lite);
  if (on === liteOn()) return;
  document.body.classList.toggle('lite', on);
  try {
    if (on) {
      if (ui.view === 'score') setView('grid');
      if (ui.showScore) { ui.showScore = false; const cb = $('#btnScorePanel'); if (cb) cb.checked = false; renderScorePanel(); }
      if (ui.stepRec && typeof setStepRec === 'function') setStepRec(false);
    }
    renderEditorTools(); resizeEditor(); draw(); drawOverview();
  } catch (e) { /* 画面がまだなら、つぎに書くときに出る */ }
}
// キーボードの近道：授業モードでは、かくした機能の近道（曲全体・機能をさがす・鍵盤入力など）を止める
addEventListener('keydown', (e) => {
  if (!liteOn()) return;
  const k0 = e.key || '';
  if (k0 === 'F4' || ((e.ctrlKey || e.metaKey) && k0 === '/')) { e.stopPropagation(); return; } // どこにいても止める（曲全体・機能をさがす）
  const t = e.target;
  const tag = ((t && t.tagName) || '').toLowerCase();
  if (tag === 'input' || tag === 'select' || tag === 'textarea' || (t && t.isContentEditable)) return;
  if (t && t.closest && t.closest('dialog[open]')) return; // 開いている小窓の中は、その小窓にまかせる
  const k = e.key || '';
  if (e.ctrlKey || e.metaKey) { if (!e.altKey && 'zycvxads'.includes(k.toLowerCase()) && k.length === 1) return; }
  else if (!e.altKey && /^( |Escape|Enter|Tab|Delete|Backspace|Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown)$/.test(k)) return;
  e.stopPropagation(); // ブラウザの近道（再読みこみなど）は そのまま
}, true);
if (LITE_URL) document.body.classList.add('lite'); // アドレスで開いたときは、曲を読む前から
