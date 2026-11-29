// 分数コード（C/E・G7/B）とテンションの多いコード：打って入れる・楽譜の表示・伴奏のベース・移調・MusicXML の書き出しと読みこみ
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour');
  await p.waitForFunction(() => typeof loadSong === 'function');
  await p.waitForTimeout(300);
  const out = await p.evaluate(() => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const r = {};
    r['読める'] = ['C/E', 'G7/B', 'Am7/G', 'F/G', 'Csus2', 'G13', 'C6/9', 'Dm11', 'C7#11', 'Bb/D', 'F#m7b5', 'Xyz'].map((t) => { const c = parseChord(t); return t + '→' + (c ? chordName(c) : '×'); }).join(' ');
    loadSong({ v: 2, title: 'x', bpm: 100, bars: 4, key: 0, tracks: [{ type: 'melody', name: 'うた', inst: 'flute', notes: [{ s: 0, p: 72, l: 192 }] }, { type: 'chord', name: 'コード', inst: 'piano', chords: [parseChord('C'), parseChord('C/E'), parseChord('G7/B'), parseChord('F/G')] }] }, { own: true });
    r['しまった形'] = JSON.stringify(song.tracks[1].chords);
    const { o } = scorePlan(song.tracks.map((t) => t.id));
    const div = document.createElement('div'); div.innerHTML = Notation.render({ ...o });
    r['楽譜のコード名'] = [...div.querySelectorAll('.chd')].map((t) => t.textContent).join(' ');
    // 伴奏のいちばん低い音（ベース）
    const ct = song.tracks[1];
    const ev = typeof chordEvents === 'function' ? chordEvents(ct) : [];
    r['伴奏のベース（小節ごと）'] = [0, 1, 2, 3].map((b) => { const ns = ev.filter((n) => n.s >= b * 192 && n.s < (b + 1) * 192); return ns.length ? noteName(Math.min(...ns.map((n) => n.p))) : '-'; }).join(' ');
    // MusicXML
    const xo = scoreOpts(song.tracks.filter((t) => t.type === 'melody').map((t) => t.id), true); xo.chords = xo.chordObjs;
    const xml = Notation.musicXML(xo);
    // 読みこみなおす
    try { const back = MusicXMLImport.parse(xml, "x.musicxml"); const ct2 = back.tracks.find((t) => t.type === 'chord'); r['MusicXML 読みこみ'] = ct2 ? ct2.chords.slice(0, 4).map((c) => (c ? chordName(c) : '-')).join(' ') : 'コードなし'; } catch (e) { r['MusicXML 読みこみ'] = 'エラー ' + e.message; }
    r['MusicXML の <bass>'] = (xml.match(/<bass-step>[A-G]<\/bass-step>/g) || []).map((x) => x.replace(/<\/?bass-step>/g, '')).join(' ');
    // 曲ぜんたいを D に移調
    changeKey(2, false, true, 2);
    r['移調（D）'] = song.tracks[1].chords.map((c) => chordName(c)).join(' ');
    return r;
  });
  console.log(JSON.stringify({ ...out, errs }, null, 1));
  await b.close();
})();
