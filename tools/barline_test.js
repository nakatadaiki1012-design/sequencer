// 複縦線（ダブルバー）・終止線：入れる・消す・楽譜にかく・MusicXML と MuseScore に書き出して読みもどす・小節を入れるとずれる
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour');
  await p.waitForTimeout(900);
  const r = await p.evaluate(async () => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const out = {};
    const notes = []; for (let i = 0; i < 8; i++) notes.push({ s: i * 192, p: 60 + i, l: 192 });
    loadSong({ v: 2, title: 'bl', bpm: 100, bars: 8, tracks: [{ type: 'melody', inst: 'piano', notes }], score: { clefs: {} } }, { own: true });
    setView('score'); await new Promise((r) => setTimeout(r, 300));
    ui.sc.cursor = 192 * 3; scBarMark('double'); // 3小節目のおわり
    ui.sc.cursor = 192 * 6; scBarMark('final'); // 6小節目のおわり
    ui.sc.cursor = 192 * 8; scBarMark('normal'); // さいごの小節：ふつうの線
    out['入れた'] = JSON.stringify(song.barlines);
    const svg = document.querySelector('#scoreEdit svg, .scoreEdit svg, svg.score') ? '' : '';
    const o = scoreOpts(song.tracks.map((t) => t.id), true);
    const s = Notation.render(o);
    out['楽譜：太い線（6小節目だけ。さいごはふつうの線）'] = (s.match(/<rect [^>]*width="3" height="[^"]*" fill="#222"/g) || []).length;
    const xml = Notation.musicXML(o);
    out['MusicXML：light-light'] = (xml.match(/light-light/g) || []).length;
    out['MusicXML：light-heavy'] = (xml.match(/light-heavy/g) || []).length;
    out['MusicXML：regular'] = (xml.match(/>regular</g) || []).length;
    const back = MusicXMLImport.parse(xml, 'x.musicxml');
    out['MusicXML から読みもどす'] = JSON.stringify(back.barlines);
    const mx = MuseScoreExport.mscx(o);
    out['MuseScore：BarLine'] = (mx.match(/<BarLine><subtype>[a-z]+<\/subtype><\/BarLine>/g) || []).join(' ');
    const back2 = MusicXMLImport.parseMscx(mx, 'x.mscx');
    out['MuseScore から読みもどす'] = JSON.stringify(back2.barlines);
    ui.sc.sel.clear(); ui.sc.cursor = 0; insertBars();
    out['1小節目の前に1小節入れたあと（3・6・8小節目のおわり→4・7・9）'] = JSON.stringify(song.barlines);
    undo(); out['元にもどす'] = JSON.stringify(song.barlines);
    ui.sc.cursor = 192 * 3; scBarMark('double');
    out['もう一度おすと消える'] = JSON.stringify(song.barlines);
    return out;
  });
  r.errs = errs;
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
