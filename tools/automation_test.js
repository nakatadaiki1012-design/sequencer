// オートメーション：線を引く・動かす・消す・もどす・書き出しに入る・再生で変わる・保存・小節を入れる
const { chromium } = require('playwright');
const out = process.argv[2] || '.';
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = {};
  // 書き出し：はじめ大きく、おわりで0にした線
  Object.assign(r, await p.evaluate(async () => {
    const d = document.querySelector('#dlgStart'); if (d && d.open) d.close();
    loadSong(sampleSong());
    song.bars = 4;
    song.tracks.forEach((t, i) => { if (i > 0) t.mute = true; t.real = false; });
    const half = async () => { const buf = await renderSong(); const L = buf.getChannelData(0), R = buf.getChannelData(1); const n = Math.floor(buf.sampleRate * (absSec(playTotal()) / 2)); let a = 0, z = 0, l = 0, rr = 0; for (let i = 0; i < L.length; i++) { const e = L[i] * L[i]; if (i < n) a += e; else z += e; l += e; rr += R[i] * R[i]; } return { a: Math.sqrt(a / n), z: Math.sqrt(z / (L.length - n)), lr: l / (rr || 1e-9) }; };
    const base = await half();
    song.tracks[0].auto = { vol: [{ t: 0, v: 1 }, { t: barStart(2), v: 1 }, { t: barStart(2) + 24, v: 0 }] };
    const fade = await half();
    song.tracks[0].auto = { pan: [{ t: 0, v: -1 }] };
    const left = await half();
    delete song.tracks[0].auto;
    song.tracks[0].auto = { vol: [{ t: 5, v: 0.5 }, { t: 3, v: 9 }, { t: -1, v: 1 }, { x: 1 }], foo: [{ t: 1, v: 1 }] };
    const s2 = sanitizeSong(JSON.parse(JSON.stringify(song)));
    song.tracks[0].auto = { vol: [{ t: barStart(2), v: 0.3 }] };
    shiftAll(1, 1);
    const sh = song.tracks[0].auto.vol[0].t / barLen(0);
    return {
      '書き出し：音量の線で後半が消える（前半・後半の大きさ）': `線なし ${base.a.toFixed(3)}・${base.z.toFixed(3)} → 線あり ${fade.a.toFixed(3)}・${fade.z.toFixed(4)}`,
      '書き出し：左右の線で左へ（左÷右）': +left.lr.toFixed(1),
      '保存（へんな点は消える・ならべかえる）': JSON.stringify(s2.tracks[0].auto),
      '小節を入れると点もずれる（3小節目→4小節目）': sh + 1,
    };
  }));
  await p.evaluate(() => { loadSong(sampleSong()); });
  await p.keyboard.press('F4'); await p.waitForTimeout(300);
  // 1つ目のトラックの「A」
  await p.click('#dlgProj .pjhead[data-r="0"] .pa'); await p.waitForTimeout(100);
  const G = await p.evaluate(() => { const v = document.querySelector('#dlgProj .pjview').getBoundingClientRect(); const g = pjGeo()[0]; return { x: v.left, y: v.top + g.ay, bw: PJ.bw, ah: PJ_AH }; });
  r['線の段が出る'] = await p.evaluate(() => !!document.querySelector('#dlgProj .pjahead'));
  // クリックで点を3つ
  await p.mouse.click(G.x + G.bw * 1, G.y + 10);
  await p.mouse.click(G.x + G.bw * 4, G.y + G.ah - 10);
  await p.mouse.click(G.x + G.bw * 6, G.y + G.ah / 2);
  r['クリックで点を足す'] = await p.evaluate(() => song.tracks[0].auto.vol.map((q) => `${(q.t / barLen(0)).toFixed(2)}小節:${q.v.toFixed(2)}`).join(' '));
  // 2つ目の点をドラッグで上へ
  await p.mouse.move(G.x + G.bw * 4, G.y + G.ah - 10); await p.mouse.down(); await p.mouse.move(G.x + G.bw * 4.5, G.y + 20, { steps: 6 }); await p.mouse.up();
  r['ドラッグで動かす'] = await p.evaluate(() => { const q = song.tracks[0].auto.vol[1]; return `${(q.t / barLen(0)).toFixed(2)}小節:${q.v.toFixed(2)}`; });
  await p.screenshot({ path: out + '/automation.png' });
  // ダブルクリックで消す
  await p.mouse.dblclick(G.x + G.bw * 6, G.y + G.ah / 2); await p.waitForTimeout(100);
  r['ダブルクリックで消す（のこりの点）'] = await p.evaluate(() => song.tracks[0].auto.vol.length);
  await p.keyboard.press('Control+z'); await p.waitForTimeout(100);
  r['Ctrl+Zでもどる'] = await p.evaluate(() => song.tracks[0].auto.vol.length);
  // 別のもの（左右）に切りかえる
  await p.selectOption('#dlgProj .pjahead .ak', 'pan');
  await p.mouse.click(G.x + G.bw * 2, G.y + 10);
  r['左右の線'] = await p.evaluate(() => JSON.stringify(Object.keys(song.tracks[0].auto)));
  // 再生中にあたいが変わる
  await p.evaluate(() => { song.tracks[0].auto = { vol: [{ t: 0, v: 1 }, { t: barStart(1), v: 1 }, { t: barStart(1) + 12, v: 0.05 }] }; ui.startTick = 0; pjRender(); });
  await p.click('#dlgProj .mxplay'); await p.waitForTimeout(400);
  const v1 = await p.evaluate(() => player.graph.strips[song.tracks[0].id].in.gain.value);
  await p.waitForTimeout(2600);
  const v2 = await p.evaluate(() => [player.graph.strips[song.tracks[0].id].in.gain.value, barOf(playheadTick()) + 1]);
  await p.screenshot({ path: out + '/automation_play.png' });
  await p.click('#dlgProj .mxplay');
  r['再生中の音量（はじめ → 2小節目のあと）'] = `${v1.toFixed(2)} → ${v2[0].toFixed(2)}（${v2[1]}小節目）`;
  // 消すボタン
  await p.selectOption('#dlgProj .pjahead .ak', 'vol'); await p.click('#dlgProj .pjahead .aclr');
  r['消すボタン'] = await p.evaluate(() => JSON.stringify(song.tracks[0].auto || null));
  r['エラー'] = errs;
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
