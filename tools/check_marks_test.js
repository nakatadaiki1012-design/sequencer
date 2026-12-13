// たしかめる所（あやしい所のメモ）：曲のファイルの中にしまう・楽譜に「？」・一覧・たしかめたチェック・印刷はえらんだ時だけ
const { chromium } = require('playwright');
const fs = require('fs');
// [小節, パート名のあたま, 文]
const SPOTS = [[10, 'Piccolo', '音の高さ（1段ずれかも）'], [10, 'Flutes', '前打音の高さ'], [24, 'Oboes', '和音の下の音'], [41, 'Bb Clarinet 2', '臨時記号'], [63, 'Bb Tenor', 'リズム（付点かどうか）'],
  [80, 'F Horns 1/3', '和音の音'], [80, 'F Horns 2/4', '和音の音'], [101, 'Trombone 1', 'タイかスラーか'], [128, 'Cymbals', 'どの打楽器か'], [150, 'Basses', 'オクターブ'], [5, '', 'パートを決めていないメモ']];
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const arj = process.env.ARJ && fs.existsSync(process.env.ARJ) ? fs.readFileSync(process.env.ARJ, 'utf8') : null;
  const r = await p.evaluate(async ([arj, SPOTS]) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const o = {};
    // 1) 曲のファイルの決まり
    const mk = (cm) => ({ title: 'x', bpm: 100, bars: 8, tracks: [{ id: 'aaa', type: 'melody', name: 'Flute', inst: 'flute', notes: [{ pitch: 72, start: 0, dur: 4 }] }, { id: 'bbb', type: 'melody', name: 'Tuba', inst: 'tuba', notes: [{ pitch: 40, start: 0, dur: 4 }] }], comments: cm });
    const s1 = sanitizeSong(mk([{ b: 1, x: 'ふつう', who: 'せんせい', at: 5 }, { b: 2, x: 'あ', t: 'bbb', kind: 'check' }, { b: 3, x: 'い', t: 'aaa', kind: 'check', ok: true }, { b: 4, x: 'う', t: 7, kind: 'memo', ok: 'yes' }, { b: 5, x: 'え'.repeat(400), kind: 'check' }]));
    o.san = s1.comments;
    o.san500 = sanitizeSong(mk(Array.from({ length: 700 }, (_, i) => ({ b: i % 8, x: 'm' + i, kind: 'check' })))).comments.length;
    o.oldSame = JSON.stringify(sanitizeSong(mk([{ b: 1, x: 'ふつう', who: 'せんせい', at: 5 }])).comments) === JSON.stringify([{ b: 1, x: 'ふつう', who: 'せんせい', at: 5 }]);
    // 2) 楽譜の画面の印
    loadSong(s1); setView('score'); await new Promise((r) => setTimeout(r, 300));
    const marks = () => [...document.querySelectorAll('#scoreEditView .cmt.chk')].map((g) => ({ b: +g.dataset.b, y: Math.round(g.getBoundingClientRect().top), col: g.querySelector('circle').getAttribute('stroke') }));
    o.m1 = marks();
    o.note1 = document.querySelectorAll('#scoreEditView .cmt:not(.chk)').length;
    // 印をおす → 文が読める
    const g = [...document.querySelectorAll('#scoreEditView .cmt.chk')].find((x) => +x.dataset.b === 2);
    g.dispatchEvent(new MouseEvent('click', { bubbles: true })); g.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); g.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 100));
    const dc = document.querySelector('#dlgCmt'); o.pop = dc && dc.open ? dc.textContent.replace(/\s+/g, ' ').slice(0, 80) : null; if (dc && dc.open) dc.close();
    // 3) 印刷：はじめは出ない・えらぶと「まだ」の所だけ
    const ids = song.tracks.map((t) => t.id);
    const cnt = (svg) => (svg.match(/class="cmt chk"/g) || []).length;
    o.print0 = cnt(Notation.render(scoreOpts(ids)));
    scoreSettings().checkMarks = true; o.print1 = cnt(Notation.render(scoreOpts(ids)));
    o.printTitle = /<title>たしかめる/.test(Notation.render(scoreOpts(ids)));
    delete scoreSettings().checkMarks;
    // コメントのない曲は、今までと同じ絵
    const plain = (cm) => { loadSong(sanitizeSong(mk(cm))); return Notation.render(scoreOpts(song.tracks.map((t) => t.id))); };
    o.samePrint = plain(undefined) === plain([{ b: 2, x: 'あ', t: 'bbb', kind: 'check' }]);
    // 小節を足す・消すと、メモもいっしょに動く
    loadSong(sanitizeSong(mk([{ b: 1, x: 'a', kind: 'check' }, { b: 3, x: 'b', kind: 'check' }, { b: 5, x: 'c' }])));
    shiftBarMarks(2, 2); const up = song.comments.map((c) => c.b).join(','); shiftBarMarks(6, -1); o.shift = up + ' / ' + song.comments.map((c) => c.b).join(',');
    // 4) 一覧のパネル
    const load2 = (src) => { const sg = JSON.parse(src); const id = (n) => (sg.tracks.find((t) => n && t.name.startsWith(n)) || {}).id; sg.comments = SPOTS.map(([bar, n, x]) => ({ b: bar - 1, x, kind: 'check', ...(id(n) ? { t: id(n) } : {}) })); loadSong(sanitizeSong(sg)); };
    if (arj) load2(arj); else loadSong(sanitizeSong(mk(SPOTS.slice(0, 4).map(([bar, n, x], i) => ({ b: i, x, kind: 'check', t: i % 2 ? 'aaa' : 'bbb' })))));
    o.nSong = song.comments.length; o.withT = song.comments.filter((c) => c.t).length;
    setView('score'); await new Promise((r) => setTimeout(r, 600));
    const t0 = performance.now(); checkList(); o.listMs = Math.round(performance.now() - t0);
    const dl = document.querySelector('#dlgChk');
    o.rows = dl.querySelectorAll('.chkrow').length; o.count0 = dl.querySelector('#chkCount').textContent;
    o.row0 = dl.querySelector('.chkrow').textContent.replace(/\s+/g, ' ').trim();
    o.modal = dl.matches(':modal');
    // たしかめた
    const cb = dl.querySelectorAll('[data-ok]')[1]; cb.checked = true; cb.dispatchEvent(new Event('change'));
    o.count1 = dl.querySelector('#chkCount').textContent; o.done = dl.querySelectorAll('.chkrow.done').length; o.okSaved = song.comments.filter((c) => c.ok === true).length;
    o.dim = +getComputedStyle(dl.querySelector('.chkrow.done')).opacity;
    const on = dl.querySelector('#chkOnly'); on.checked = true; on.dispatchEvent(new Event('change'));
    o.onlyShown = [...dl.querySelectorAll('.chkrow')].filter((x) => x.offsetParent).length;
    // 保存して開きなおしても、のこっている
    o.again = sanitizeSong(JSON.parse(JSON.stringify(song))).comments.filter((c) => c.kind === 'check').map((c) => (c.ok ? 1 : 0)).join('');
    // 行をおす → その小節へ
    const last = [...dl.querySelectorAll('[data-go]')].pop(); last.click(); await new Promise((r) => setTimeout(r, 400));
    o.goBar = barOf(ui.sc.cursor) + 1; o.wantBar = Math.max(...song.comments.map((c) => c.b)) + 1;
    o.marksNow = document.querySelectorAll('#scoreEditView .cmt.chk').length;
    // ▶ → そこから鳴らす
    const pl = [...dl.querySelectorAll('[data-play]')][2]; const want = song.comments[+pl.dataset.play].b; pl.click(); await new Promise((r) => setTimeout(r, 300));
    o.play = player.on && barOf(ui.startTick) === want; stop();
    dl.close();
    return o;
  }, [arj, SPOTS]);
  const ok = {};
  const S = r.san;
  ok['ふつうのコメントは 今までと同じ形（t・ok・kind はつかない）'] = r.oldSame && JSON.stringify(S[0]) === JSON.stringify({ b: 1, x: 'ふつう', who: 'せんせい', at: 5 });
  ok['たしかめる所：t・kind・ok が のこる'] = S[1].t === 'bbb' && S[1].kind === 'check' && S[1].ok === undefined && S[2].ok === true && S[2].t === 'aaa';
  ok['おかしな値（t が数字・kind がちがう・ok が文字）は すてる'] = S[3].t === undefined && S[3].kind === undefined && S[3].ok === undefined;
  ok['文は 300文字まで・ぜんぶで 500こ まで（今までどおり）'] = S[4].x.length === 300 && r.san500 === 500;
  const mA = r.m1.find((m) => m.b === 3), mB = r.m1.find((m) => m.b === 2), mN = r.m1.find((m) => m.b === 5);
  ok['楽譜に「？」が出る（3つ）。パートの段の上に出る（チューバの印は、フルートの印より下）'] = r.m1.length === 3 && mB.y > mA.y + 20;
  ok['パートを決めていない印は、いちばん上の段'] = !!mN && Math.abs(mN.y - mA.y) < 6;
  ok['たしかめた印は はい色、まだの印は オレンジ'] = mA.col === '#9aa3b2' && mB.col === '#e8590c';
  ok['ふつうのコメントの ふせんは 今までどおり（2つ）'] = r.note1 === 2;
  ok['印をおすと、文が読める'] = !!r.pop && /あ/.test(r.pop) && /Tuba/.test(r.pop);
  ok['印刷：はじめは出ない／えらぶと、まだの所だけ出る（文は出ない）'] = r.print0 === 0 && r.print1 === 2 && !r.printTitle;
  ok['印刷：えらんでいなければ、たしかめる所があっても 絵は同じ'] = r.samePrint;
  ok['小節を2つ足すと うしろのメモが2つずれる・小節を消すと その小節のメモは消える'] = r.shift === '1,5,7 / 1,6';
  ok['一覧：行の数が合う・「まだ ○こ」が出る'] = r.rows === r.nSong && r.count0 === `まだ ${r.nSong}こ ／ ぜんぶで ${r.nSong}こ`;
  ok['一覧は、うしろの楽譜もさわれる（モーダルではない）'] = r.modal === false;
  ok['「たしかめた」をおす → 数がへる・行がうすくなる・曲にしまわれる'] = r.count1 === `まだ ${r.nSong - 1}こ ／ ぜんぶで ${r.nSong}こ` && r.done === 1 && r.okSaved === 1 && r.dim < 0.7;
  ok['「まだの所だけ見る」で、たしかめた行がかくれる'] = r.onlyShown === r.nSong - 1;
  ok['保存して開きなおしても、チェックがのこる'] = (r.again.match(/1/g) || []).length === 1 && r.again.length === r.nSong;
  ok['行の小節をおす → その小節へ行く'] = r.goBar === r.wantBar;
  ok['▶ → その小節から鳴る'] = r.play === true;
  if (arj) ok['アルセナール：11こ入れて、10こがパートつき。一覧を出す時間は 50ミリ秒より短い'] = r.nSong === 11 && r.withT === 10 && r.listMs < 50;
  ok['エラーなし'] = errs.length === 0;
  console.log(JSON.stringify({ r: { ...r, san: undefined }, ok, errs }, null, 1));
  await b.close();
})();
