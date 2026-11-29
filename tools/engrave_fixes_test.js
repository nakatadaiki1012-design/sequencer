// 浄書の直し：段のおわりちょうどで終わるペダルで止まらない／大譜表で右手のスラーが左手に出ない／8分の拍子の連桁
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
    const R = (sg, extra = {}) => { loadSong(sg, { own: true }); Object.assign(scoreSettings(), extra); const { o } = scorePlan(song.tracks.map((t) => t.id)); const div = document.createElement('div'); try { div.innerHTML = Notation.render({ ...o }); } catch (e) { return { err: e.message }; } return { div }; };
    const r = {};
    // 1) ペダル：4小節で1段、ペダルが 0〜4小節のおわりちょうど
    const notes = []; for (let i = 0; i < 32; i++) notes.push({ s: i * 24, p: 60 + (i % 8), l: 24 });
    const a = R({ v: 2, title: 'x', bpm: 100, bars: 8, key: 0, tracks: [{ type: 'melody', name: 'ピアノ', inst: 'piano', notes: notes.concat([{ s: 0, p: 48, l: 192 }]), pedals: [{ s: 0, e: 768 }] }] }, { perLine: 4 });
    r['ペダル（段のおわりちょうど）'] = a.err ? 'エラー：' + a.err : 'Ped.' + a.div.querySelectorAll('.ped').length;
    // 2) 大譜表：右手のスラー（左手はおわりに音がない）
    const c = R({ v: 2, title: 'x', bpm: 100, bars: 2, key: 0, tracks: [{ type: 'melody', name: 'ピアノ', inst: 'piano', notes: [{ s: 0, p: 72, l: 48 }, { s: 48, p: 74, l: 48 }, { s: 96, p: 76, l: 48 }, { s: 144, p: 77, l: 24 }, { s: 168, p: 79, l: 24 }, { s: 0, p: 48, l: 96 }, { s: 96, p: 43, l: 96 }, { s: 192, p: 48, l: 192 }, { s: 192, p: 72, l: 192 }], slurs: [{ s: 0, e: 168 }] }] }, { clefs: { } });
    document.body.appendChild(c.div);
    const paths = [...c.div.querySelectorAll('path')].filter((e) => { const d2 = e.getAttribute('d') || ''; return /C/.test(d2) && e.getAttribute('fill') !== 'none'; });
    r['スラーの数（右手だけ＝1）'] = paths.length;
    c.div.remove();
    // 3) 8分の拍子：8分音符の連桁
    for (const [n, dnm] of [[3, 8], [5, 8], [7, 8], [6, 8]]) {
      const ns = []; for (let i = 0; i < n * 2; i++) ns.push({ s: i * 24, p: 72, l: 24 });
      const x = R({ v: 2, title: 'x', bpm: 100, bars: 2, key: 0, meter: [n, dnm], tracks: [{ type: 'melody', name: 'フルート', inst: 'flute', notes: ns }] });
      document.body.appendChild(x.div);
      const L = Notation.lastLayout;
      r[`${n}/${dnm} の連桁の数（2小節）`] = x.div.querySelectorAll('.beam, path.beam, polygon').length + ' / 旗' + x.div.querySelectorAll('[class*=flag]').length;
      x.div.remove();
    }
    return r;
  });
  console.log(JSON.stringify({ ...out, errs }, null, 1));
  await b.close();
})();
