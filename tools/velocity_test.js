// 強さ（ベロシティ）のレーン：見る・ドラッグで変える／強さから強弱記号（鳴る大きさはそのまま）
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || 'tools';
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1366, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.evaluate(() => { const L = JSON.parse(localStorage.getItem('otsumiki-layout') || '{}'); delete L.velLane; localStorage.setItem('otsumiki-layout', JSON.stringify(L)); }); await p.reload(); await p.waitForTimeout(900);
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    // 1〜4小節：弱い（0.55前後）、5〜8小節：強い（1.2前後）、9〜12：ふつう。ばらつきあり
    const N = []; let r = 7; const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280 - 0.5) * 0.12;
    for (let i = 0; i < 48; i++) { const base = i < 16 ? 0.55 : i < 32 ? 1.2 : 1; N.push({ s: i * 48, p: 60 + (i % 5) * 2, l: 48, vel: Math.round((base + rnd()) * 100) / 100 }); }
    loadSong({ v: 2, title: '強さ', bpm: 100, bars: 12, key: 0, tracks: [{ type: 'melody', inst: 'piano', notes: N }] }, { own: true });
    selectTrack(0); setView('grid'); });
  await p.waitForTimeout(400);
  const r = {};
  await p.click('#dynLane .dlvel'); await p.waitForTimeout(300);
  r['強さのレーンが出る'] = await p.evaluate(() => !document.querySelector('#velLane').hidden && document.querySelectorAll('#velLane .vbar').length);
  await p.screenshot({ path: out + '/vel_lane.png' });
  // 1つめの棒の所を、上へドラッグ（強く）
  const pos = await p.evaluate(() => { const L = document.querySelector('#velLane'); const r = L.getBoundingClientRect(); const bar = L.querySelector('.vbar'); const br = bar.getBoundingClientRect(); return { x: br.left + 2, y0: r.bottom - 20, y1: r.top + 8 }; });
  await p.mouse.move(pos.x, pos.y0); await p.mouse.down(); await p.mouse.move(pos.x, pos.y1, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(200);
  r['ドラッグで強くなる'] = await p.evaluate(() => song.tracks[0].notes[0].vel);
  r['もどせる'] = await p.evaluate(() => { undo(); const v = song.tracks[0].notes[0].vel; return v; });
  // 強さから強弱記号
  const before = await p.evaluate(() => { const tr = song.tracks[0]; const ex = expression(tr); return tr.notes.map((n) => ex(n).v * (n.vel || 1)); });
  await p.click('#velLane .vdyn'); await p.waitForTimeout(300);
  r['つけた強弱記号'] = await p.evaluate(() => song.tracks[0].dyn.map((d) => `${barOf(d.t) + 1}小節:${d.v}`).join(' '));
  const after = await p.evaluate(() => { const tr = song.tracks[0]; const ex = expression(tr); return tr.notes.map((n) => ex(n).v * (n.vel || 1)); });
  r['鳴る大きさのちがい（いちばん大きい）'] = Math.max(...before.map((v, i) => Math.abs(v - after[i]))).toFixed(3);
  r['強さの数が1に近づく'] = await p.evaluate(() => { const vs = song.tracks[0].notes.map((n) => n.vel || 1); return Math.round(Math.max(...vs.map((v) => Math.abs(v - 1))) * 100) / 100; });
  await p.screenshot({ path: out + '/vel_lane2.png' });
  // 楽譜にも出る
  await p.evaluate(() => { setView('score'); renderScoreEditNow(); }); await p.waitForTimeout(400);
  r['楽譜に強弱記号'] = await p.evaluate(() => document.querySelectorAll('#scoreEditView .dynm').length);
  await p.screenshot({ path: out + '/vel_score.png' });
  r['もどす'] = await p.evaluate(() => { undo(); return (song.tracks[0].dyn || []).length; });
  r.errs = errs;
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
