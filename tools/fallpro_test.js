// ピアノで弾く：苦手な所・だんだん速く・指番号・楽譜といっしょ・聞き返す・手の位置
const { chromium } = require('playwright');
const out = process.argv[2] || '.';
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1366, height: 820 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = {};
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d && d.open) d.close(); loadSong(sampleSong()); selectTrack(0); try { localStorage.removeItem('otsumiki-fall'); } catch (e) {} openFall(); fnSet({ mode: 'wait', speed: 1 }); });
  r['指番号（さいしょの10音）'] = await p.evaluate(() => FN.notes.slice(0, 10).map((n) => FN_DOREMI[n.p % 12] + n.fa).join(' '));
  r['指番号は1〜5'] = await p.evaluate(() => FN.notes.every((n) => n.fa >= 1 && n.fa <= 5));
  // 待つ：2小節目でまちがえて、さいごまで
  r['弾いて結果'] = await p.evaluate(async () => {
    fnPlay(true);
    for (const g of FN.groups) {
      FN.S = g.ts;
      if (FN.ord[fnKAt(g.ts)] === 1) { fnPress(g.notes[0].p + 1); fnRelease(g.notes[0].p + 1); fnPress(g.notes[0].p + 2); fnRelease(g.notes[0].p + 2); }
      for (const q of g.ps) fnPress(q);
      FN.S = g.ts + 0.2;
      for (const q of g.ps) fnRelease(q);
    }
    FN.S = FN.endS + 0.6; await new Promise((res) => setTimeout(res, 150));
    return `${FN.done}・○${FN.hits}・まちがい${FN.wrong}・録った音${(FN.lastRec || []).length}`;
  });
  r['小節の地図'] = await p.evaluate(() => [...document.querySelectorAll('#dlgFall .fnc')].map((c) => c.textContent + c.className.slice(4)).join(' '));
  r['苦手な所のボタン'] = await p.evaluate(() => (document.querySelector('#dlgFall .fnworst') || {}).textContent);
  await p.screenshot({ path: out + '/fallpro_result.png' });
  await p.click('#dlgFall .fnworst'); await p.waitForTimeout(200);
  r['苦手な所だけ'] = await p.evaluate(() => `${JSON.stringify(FN.range)}・くり返し${FN.loop}・${document.querySelector('#dlgFall .fnchip').textContent.trim()}・${(FN.endS - FN.startS).toFixed(2)}秒`);
  // 待つで、範囲の前の音で止まらない
  await p.waitForTimeout(1200);
  r['範囲のはじめの音で待つ'] = await p.evaluate(() => FN.groups[FN.gi] && Math.abs(FN.groups[FN.gi].ts - FN.startS) < 0.01);
  // だんだん速く：1回うまく弾くと速く
  r['だんだん速く'] = await p.evaluate(async () => {
    document.querySelector('#dlgFall .fnrampc').click();
    const s0 = FN.speed;
    for (const g of FN.groups.filter((g) => g.ts >= FN.startS - 0.001 && g.ts < FN.endS)) { FN.S = g.ts; for (const q of g.ps) { fnPress(q); fnRelease(q); } }
    FN.S = FN.endS + 0.49;
    await new Promise((res) => setTimeout(res, 200));
    return `${Math.round(s0 * 100)}% → ${Math.round(FN.speed * 100)}%・${document.querySelector('#dlgFall .fnchip').textContent.trim()}`;
  });
  await p.waitForTimeout(150);
  await p.screenshot({ path: out + '/fallpro_ramp.png' });
  // 範囲をやめる
  await p.evaluate(() => { document.querySelector('#dlgFall .fnrampc').click(); document.querySelector('#dlgFall .fnchip [data-x]').click(); });
  r['曲ぜんぶにもどす'] = await p.evaluate(() => `${FN.range}・${FN.loop}`);
  // 聞き返す
  r['じぶんの演奏を聞く'] = await p.evaluate(async () => {
    fnReplay('me');
    await new Promise((res) => setTimeout(res, 2500));
    return `${FN.mode}・弾いた音${FN.notes.filter((n) => n.rec).length}・お手本(線)${FN.notes.filter((n) => n.ghost).length}・鳴らす音${FN.acc.filter((e) => e.own).length}・${document.querySelector('#dlgFall .fnchip').textContent.trim()}`;
  });
  await p.screenshot({ path: out + '/fallpro_replay.png' });
  await p.evaluate(() => fnReplayBack());
  r['練習にもどる'] = await p.evaluate(() => `${FN.mode}・${FN.replay}`);
  // 楽譜といっしょに
  await p.evaluate(() => { document.querySelector('#dlgFall .fnscon').click(); fnSet({ mode: 'wait' }); fnPlay(true); });
  await p.waitForTimeout(400);
  const a = await p.evaluate(() => document.querySelector('#dlgFall .fnscin').style.transform);
  await p.evaluate(() => { fnPlay(false); const g = FN.groups[6]; FN.S = g.ts; });
  await p.waitForTimeout(200);
  const z = await p.evaluate(() => document.querySelector('#dlgFall .fnscin').style.transform);
  r['楽譜が動く'] = `${a} → ${z}`;
  await p.screenshot({ path: out + '/fallpro_score.png' });
  // スマホ横
  await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(400);
  await p.screenshot({ path: out + '/fallpro_phone.png' });
  r['エラー'] = errs;
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
