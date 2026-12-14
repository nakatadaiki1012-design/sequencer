// 小節を消したとき、消した範囲の「すぐ後ろ」の記号（練習番号・速さ・rit.・複縦線など）が 消えないこと
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 850 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate(() => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const s = newSong(); s.bars = 80; s.tracks = [{ type: 'melody', name: 'a', inst: 'flute', notes: [{ s: 70 * 192, p: 60, l: 48 }] }];
    s.rehearsal = { 10: 'A', 53: 'G', 60: 'X', 69: 'H', 75: 'I' }; s.tempos = { 0: 100, 58: 90, 70: 120 }; s.barlines = { 62: 'double', 68: 'double', 74: 'double' }; s.tempoWords = { 71: 'rit.' };
    loadSong(sanitizeSong(s));
    shiftAll(68, -15); song.bars -= 15; // 54〜68小節目（0から数えて 53〜67）を消す
    const o = { reh: JSON.stringify(song.rehearsal), tempos: JSON.stringify(song.tempos), bl: JSON.stringify(song.barlines), tw: JSON.stringify(song.tempoWords), note: song.tracks[0].notes[0].s / 192 };
    // 入れるほう（前からの動き）も 変わらないこと
    shiftAll(5, 3);
    o.ins = JSON.stringify(song.rehearsal);
    return o;
  });
  const ok = {};
  ok['消した範囲（53〜67）の記号は消え、その後ろの 練習番号 H・I は 15小節 前へずれて残る'] = r.reh === JSON.stringify({ 10: 'A', 54: 'H', 60: 'I' });
  ok['速さ：消した範囲の 90 は消え、後ろの 120 は 55 に残る'] = r.tempos === JSON.stringify({ 0: 100, 55: 120 });
  ok['複縦線：消した範囲のすぐ後ろ（68→53）と その先（74→59）が残る'] = r.bl === JSON.stringify({ 53: 'double', 59: 'double' });
  ok['rit. が残る（71→56）・音符も 同じだけずれる（70→55）'] = r.tw === JSON.stringify({ 56: 'rit.' }) && r.note === 55;
  ok['小節を入れるとき：入れた所より後ろが 後ろへずれる（前と同じ）'] = r.ins === JSON.stringify({ 13: 'A', 57: 'H', 63: 'I' });
  ok['エラーなし'] = errs.length === 0;
  console.log(JSON.stringify(r)); let ng = 0; for (const k in ok) { console.log(ok[k] ? 'OK ' : 'NG ', k); if (!ok[k]) ng++; }
  console.log(ng ? `NG ${ng}` : 'ぜんぶ OK'); await b.close(); process.exit(ng ? 1 : 0);
})();
