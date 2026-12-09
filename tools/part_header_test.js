// パート譜の見出し・ページの飾り：題名の上の行・ふりがな・作曲者2行目・著作権・パートの番号・楽器の一覧・ページ番号の位置・2ページ目からの見出し
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = await p.evaluate(() => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const notes = []; for (let bar = 0; bar < 90; bar++) for (let k = 0; k < 8; k++) notes.push({ s: bar * 192 + k * 24, p: 72 + (k % 5), l: 24 });
    const mk = (score, tr = {}) => ({ v: 2, title: '鳥の歌', bpm: 100, bars: 90, key: 0, score, tracks: [{ type: 'melody', name: 'Flute', inst: 'flute', notes, ...tr }, { type: 'melody', name: 'Tuba', inst: 'tuba', notes: [{ s: 0, p: 40, l: 192 }] }] });
    const pagesOf = () => { scoreSel = new Set([song.tracks[0].id]); let h = ''; const o0 = window.open; window.open = () => ({ document: { write: (s) => { h += s; }, close() {}, open() {}, body: {} } }); printParts(); window.open = o0; const box = document.createElement('div'); box.innerHTML = h.split('<script>')[0]; return [...box.querySelectorAll('.pg svg')]; };
    const txt = (svg, cls) => [...svg.querySelectorAll('.' + cls)].map((e) => e.textContent);
    // 新しい項目あり
    loadSong(mk({ subtitle: '〜小編成版', dedication: '○○音楽隊 委嘱作品', titleRuby: 'とりのうた', composer: '山田 太郎', composer2: 'Taro Yamada', copyright: '© 2025 by Example Co., Ltd. All rights reserved.', partNamePlain: true, pageHeadPart: true, pageNumPos: 'bottom' }, { partNo: '02', instList: 'Timpani, Maracas, Suspended Cymbal' }));
    const P = pagesOf();
    const p1 = P[0], p2 = P[1];
    const y = (svg, sel) => { const e = svg.querySelector(sel); return e ? +e.getAttribute('y') : null; };
    const newR = {
      pages: P.length,
      ded: txt(p1, 'scded'), ruby: txt(p1, 'scruby'), no: txt(p1, 'partno'), il: txt(p1, 'instlist').join(' '), head: txt(p1, 'parthead'), box: !!p1.querySelector('rect[rx="4"]'),
      order: [y(p1, '.scded'), y(p1, '.scruby'), y(p1, '[data-look="title"]'), y(p1, '[data-look="sub"]')],
      credits: [...p1.querySelectorAll('[data-look="credit"]')].map((e) => e.textContent),
      copy: txt(p1, 'copyright').join(' '), copyY: y(p1, '.copyright'), H: +p1.getAttribute('viewBox').split(' ')[3],
      p2head: p2 ? txt(p2, 'pghead') : null, p2num: p2 ? txt(p2, 'pgnum') : null, p2copy: p2 ? txt(p2, 'copyright').length : null,
    };
    // 書き出して読みもどしても残る
    const back = sanitizeSong(JSON.parse(JSON.stringify(song)));
    const kept = ['dedication', 'titleRuby', 'composer2', 'copyright', 'pageNumPos', 'pageHeadPart', 'partNamePlain'].every((k) => back.score[k] === song.score[k]) && back.tracks[0].partNo === '02' && back.tracks[0].instList === song.tracks[0].instList;
    // 古いファイル：今までどおり（四角の名前・ページ番号は上・2ページ目は「題名 ― パート名」）
    loadSong(mk({ composer: '山田 太郎' }));
    const O = pagesOf(); const o1 = O[0], o2 = O[1];
    const oldR = { box: !!o1.querySelector('rect[rx="4"]'), extra: ['scded', 'scruby', 'partno', 'instlist', 'copyright'].map((c) => o1.querySelectorAll('.' + c).length).reduce((a, c) => a + c, 0), titleY: y(o1, '[data-look="title"]'), p2: o2 ? [...o2.querySelectorAll('text')].slice(0, 2).map((e) => e.textContent) : null };
    // MusicXML の credit
    const xml = `<?xml version="1.0"?><score-partwise version="3.1"><work><work-title>鳥の歌</work-title></work><identification><creator type="composer">山田 太郎</creator><rights>© 2025 Example</rights></identification>
      <credit page="1"><credit-words justify="center" valign="top">○○音楽隊　委嘱作品</credit-words></credit>
      <credit page="1"><credit-type>title</credit-type><credit-words justify="center" valign="top">鳥の歌</credit-words></credit>
      <credit page="1"><credit-type>subtitle</credit-type><credit-words justify="center" valign="top">〜小編成版</credit-words></credit>
      <credit page="1"><credit-type>composer</credit-type><credit-words justify="right" valign="top">山田 太郎 作曲</credit-words></credit>
      <credit page="1"><credit-type>composer</credit-type><credit-words justify="right" valign="top">Taro Yamada</credit-words></credit>
      <credit page="1"><credit-type>rights</credit-type><credit-words justify="left" valign="bottom">© Copyright 2025 by Example Co., Ltd. All rights reserved.</credit-words></credit>
      <part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><type>whole</type></note></measure></part></score-partwise>`;
    const s0 = MusicXMLImport.parse(xml, 'x.musicxml');
    const xr = { t: s0.title, ded: s0.score.dedication, sub: s0.score.subtitle, c: s0.score.composer, c2: s0.score.composer2, cp: s0.score.copyright };
    return { newR, kept, oldR, xr };
  });
  const n = r.newR, o = r.oldR;
  const ok = {
    '1ページ目の上：題名の上の行・ふりがな・題名・副題が、上から順に': n.ded[0] === '○○音楽隊 委嘱作品' && n.ruby[0] === 'とりのうた' && n.order.every((v, i, a) => v != null && (i === 0 || v > a[i - 1])),
    '作曲者は2行（2行目はローマ字）': n.credits.length === 2 && n.credits[1] === 'Taro Yamada',
    '左上：パートの番号・名前（枠なし）・楽器の一覧': n.no[0] === '02' && n.head[0] === 'Flute' && !n.box && /Timpani, Maracas/.test(n.il),
    '1ページ目の左下に著作権の表示': /Example Co/.test(n.copy) && n.copyY > n.H * 0.9,
    '2ページ目：上のまん中にパート名・下のまん中に「- 2 -」・著作権は出ない': n.pages >= 2 && n.p2head[0] === 'Flute' && n.p2num[0] === '- 2 -' && n.p2copy === 0,
    '書き出して読みもどしても残る': r.kept,
    '古いファイル：パート名は四角・新しい飾りは出ない・題名の高さも同じ': o.box && o.extra === 0 && o.titleY === 32,
    '古いファイル：2ページ目は「題名 ― パート名」とページ番号（上）': o.p2 && /鳥の歌.*Flute/.test(o.p2[0]) && o.p2[1] === '2',
    'MusicXML：委嘱の行・副題・作曲者2つ・著作権を読む': r.xr.ded === '○○音楽隊 委嘱作品' && r.xr.sub === '〜小編成版' && r.xr.c === '山田 太郎' && r.xr.c2 === 'Taro Yamada' && /Example Co/.test(r.xr.cp),
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
