// 楽譜のカーソルの上の「位置の表示」と「目もり」：横に動かしても同じ高さ・目もりがカーソルと合う
const { chromium } = require('playwright');
const out = process.argv[2] || '.';
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1400, height: 850 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = {};
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d && d.open) d.close(); const s = newSong(); s.tracks = [s.tracks[0]]; s.tracks[0].inst = 'piano';
    // 高い音・コードネーム・強弱など、五線の上にいろいろある小節をまぜる
    s.tracks[0].notes = [{ s: 0, p: 72, l: 48 }, { s: 48, p: 91, l: 48 }, { s: 96, p: 60, l: 24 }, { s: 120, p: 62, l: 24 }, { s: 192 * 2, p: 96, l: 96 }, { s: 192 * 3 + 12, p: 64, l: 12 }];
    loadSong(sanitizeSong(s)); selectTrack(0); setView('score'); ui.sc.input = true; });
  await p.waitForTimeout(700);
  const at = async (t) => { await p.evaluate((t) => { ui.sc.cursor = t; renderScoreEdit(); }, t); await p.waitForTimeout(70); return p.evaluate(() => { const box = document.querySelector('#scoreEditView'); const el = box.querySelector('.scpos'); const cur = box.querySelector('rect.cursor'); if (!el || !cur) return null; const e = el.getBoundingClientRect(), c = cur.getBoundingClientRect(); const on = el.querySelector('.scrule .rt.on'); const o = on ? on.getBoundingClientRect() : null; const rl = el.querySelector('.scrule .rl').getBoundingClientRect();
    return { top: Math.round(e.top * 10) / 10, bottom: e.bottom, curTop: c.top, curX: c.left + c.width / 2, onX: o ? o.left + o.width / 2 : null, n: el.querySelectorAll('.scrule .rt').length, nb: el.querySelectorAll('.scrule .rt.b').length, rl: [rl.left, rl.right], ruleBottom: rl.bottom, text: el.textContent, below: el.classList.contains('below') }; }); };
  const pts = []; for (let t = 0; t < 192 * 4; t += 12) pts.push(await at(t));
  const tops = [...new Set(pts.map((q) => q.top))];
  r['1段の中で、高さがいつも同じ'] = tops.length === 1 ? true : 'NG ' + pts.map((q, i) => i * 12 + '=' + q.top + '/' + q.curTop.toFixed(1)).join(' ');
  r['目もりは五線のすぐ上'] = pts.every((q) => q.ruleBottom <= q.curTop + 4 && q.ruleBottom >= q.curTop - 1);
  // 曲名のある段：表示は曲名にかぶらない（その段ではずっと五線のすぐ下）。曲名のない段：五線の上
  r['曲名のある段：表示が曲名にかぶらない'] = await p.evaluate(() => { const box = document.querySelector('#scoreEditView'); const t = box.querySelector('svg text.sctitle:not(.scadd)').getBoundingClientRect(); let bad = 0; for (let c = 0; c < 192 * 4; c += 24) { ui.sc.cursor = c; renderScoreEditNow(); const e = box.querySelector('.scpos').getBoundingClientRect(); if (e.right > t.left && e.left < t.right && e.bottom > t.top && e.top < t.bottom) bad++; } return bad === 0 ? true : 'NG ' + bad; });
  r['曲名のない段：表示は五線の上'] = await p.evaluate(async () => { const s = newSong(); s.bars = 40; s.tracks = [s.tracks[0]]; loadSong(sanitizeSong(s)); selectTrack(0); setView('score'); ui.sc.input = true; const L0 = () => Notation.lastLayout; ui.sc.cursor = 0; renderScoreEditNow(); await new Promise((q) => setTimeout(q, 300)); const L = L0(); if (!L || L.systems.length < 2) return 'NG 段が1つ'; const b0 = L.systems[1].bars[0].b; const tops = new Set(); let above = true; const box = document.querySelector('#scoreEditView'); for (let k = 0; k < 8; k++) { ui.sc.cursor = barStart(b0) + k * 24; renderScoreEditNow(); const e = box.querySelector('.scpos').getBoundingClientRect(), c = box.querySelector('rect.cursor').getBoundingClientRect(); tops.add(Math.round((e.top - c.top) * 10)); if (e.bottom > c.top) above = false; } return above && tops.size === 1 ? true : 'NG ' + above + ' ' + [...tops]; });
  r['目もりの黄色がカーソルの真上'] = (() => { const d = Math.max(...pts.map((q) => Math.abs(q.onX - q.curX))); return d < 1.6 ? true : 'NG ' + d.toFixed(2); })();
  r['4/4：16分の線が17本・拍の線が5本'] = pts[0].n === 17 && pts[0].nb === 5 ? true : `NG ${pts[0].n}/${pts[0].nb}`;
  r['文字は前と同じ'] = pts[1].text.includes('1小節') && pts[1].text.includes('16分の2つ目') ? true : 'NG ' + pts[1].text;
  // 記号にかぶらない：その段の、五線のすぐ上の音符・文字と重ならない
  await at(48); r['五線の上の音符にかぶらない'] = await p.evaluate(() => { const box = document.querySelector('#scoreEditView'); const e = box.querySelector('.scpos').getBoundingClientRect(); const cur = box.querySelector('rect.cursor').getBoundingClientRect(); let bad = 0; for (const n of box.querySelectorAll('svg .nh')) { const q = n.getBoundingClientRect(); if (Math.abs(q.top - cur.top) < 200 && q.right > e.left && q.left < e.right && q.bottom > e.top && q.top < e.bottom + 11) bad++; } return bad === 0 ? true : 'NG ' + bad; });
  await p.screenshot({ path: out + '/ruler_1.png' });
  await at(192 + 36); await p.screenshot({ path: out + '/ruler_2.png' });
  // 3連符の所（16分の線の上にない）でも黄色が出る
  const tr = await at(16); r['3連の位置でも黄色が出る'] = tr.onX != null && Math.abs(tr.onX - tr.curX) < 1.6 ? true : 'NG';
  // 6/8：拍（付点4分）2つ
  const six = await p.evaluate(() => { const s = newSong(); s.meter = [6, 8]; s.tracks = [s.tracks[0]]; loadSong(sanitizeSong(s)); selectTrack(0); setView('score'); ui.sc.input = true; ui.sc.cursor = 0; renderScoreEdit(); }).then(() => p.waitForTimeout(500)).then(() => p.evaluate(() => { const el = document.querySelector('#scoreEditView .scpos'); return el ? `${el.querySelectorAll('.scrule .rt.b').length}` : 'なし'; }));
  r['6/8：拍の線が3本（頭・まん中・おわり）'] = six === '3' ? true : 'NG ' + six;
  // 再生中は出さない・描く時間
  r['1回の表示にかかる時間'] = await p.evaluate(() => { const box = document.querySelector('#scoreEditView'); const t0 = performance.now(); for (let i = 0; i < 50; i++) scPosShow(box); return ((performance.now() - t0) / 50).toFixed(2) + 'ms'; });
  r['エラーなし'] = errs.length ? errs.join(' / ') : true;
  for (const k in r) console.log((r[k] === true ? 'OK ' : '   ') + k + ': ' + r[k]);
  await b.close();
})();
