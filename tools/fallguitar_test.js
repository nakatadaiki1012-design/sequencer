// ギターで弾く：TABが流れてくる・指板・タッチ・マイク（にせの音）・待つ・いっしょに弾く・じゆう
const { chromium } = require('playwright');
const out = process.argv[2] || '.';
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const r = {};
  for (const [name, vp] of [['PC', { width: 1366, height: 820 }], ['phone', { width: 390, height: 760 }]]) {
    const p = await b.newPage({ viewport: vp }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
    await p.evaluate(() => {
      const d = document.querySelector('#dlgStart'); if (d && d.open) d.close();
      loadSong(sampleSong());
      // ギターのトラックを足す（和音つき）
      const tr = song.tracks.find((t) => t.type === 'melody' && t.notes.length);
      const g = JSON.parse(JSON.stringify(tr)); g.name = 'ギター'; g.inst = 'guitar';
      g.notes = g.notes.map((n) => ({ ...n, p: n.p - 12 }));
      g.notes.push({ s: 0, l: 48, p: 52, vel: 1 }, { s: 0, l: 48, p: 55, vel: 1 });
      song.tracks.push(g);
      selectTrack(0);
      try { localStorage.removeItem('otsumiki-fall'); } catch (e) {}
      openFall('guitar'); fnSet({ mode: 'wait', speed: 1 });
    });
    await p.waitForTimeout(300);
    const pre = name + '：';
    r[pre + 'ギターのトラックをえらぶ'] = await p.evaluate(() => `${FN.inst}・${song.tracks[FN.ti].name}・${document.querySelector('#dlgFall .fnttl').textContent}`);
    r[pre + '弦とフレット（さいしょの8音）'] = await p.evaluate(() => FN.notes.slice(0, 8).map((n) => `${FN.gtTun.length - n.si}弦${n.f}`).join(' '));
    r[pre + 'ぜんぶ弦とフレットがある'] = await p.evaluate(() => FN.notes.filter((n) => n.mine).every((n) => n.si != null && FN.gtTun[n.si] + n.f === n.p));
    r[pre + '手のボタンはかくれる・マイクが出る'] = await p.evaluate(() => `${getComputedStyle(document.querySelector('#dlgFall .fnhand')).display}・${getComputedStyle(document.querySelector('#dlgFall .fnmic')).display}`);
    await p.screenshot({ path: `${out}/fallguitar_${name}_start.png` });
    // 待つ：指板をタッチして弾く（和音は1音でOK）
    r[pre + '指板タッチで弾く'] = await p.evaluate(async () => {
      const cv = document.querySelector('#dlgFall .fncv'), rc = cv.getBoundingClientRect(), T = FN.geo.gt;
      const tap = (si, f) => { const x = rc.left + (f === 0 ? T.fx0 - 18 : (T.xf(f - 1) + T.xf(f)) / 2), y = rc.top + T.fbY(si); cv.dispatchEvent(new PointerEvent('pointerdown', { clientX: x, clientY: y, pointerId: 1, bubbles: true })); cv.dispatchEvent(new PointerEvent('pointerup', { clientX: x, clientY: y, pointerId: 1, bubbles: true })); };
      let ok = 0;
      for (let i = 0; i < 4; i++) { const g = FN.groups[FN.gi]; FN.S = g.ts; const n = g.notes[g.notes.length - 1]; tap(n.si, n.f); if (FN.gi === i + 1) ok++; }
      return `${ok}/4・○${FN.hits}・まちがい${FN.wrong}`;
    });
    // 待っている所で止めて、絵をとる
    await p.evaluate(() => { const g = FN.groups[FN.gi]; FN.S = g.ts - 0.6; FN.paused = false; });
    await p.waitForTimeout(800);
    await p.screenshot({ path: `${out}/fallguitar_${name}_wait.png` });
    // まちがい
    r[pre + 'まちがい'] = await p.evaluate(() => { const g = FN.groups[FN.gi]; FN.S = g.ts; const w0 = FN.wrong; fnPress([...g.ps][0] + 1); fnRelease([...g.ps][0] + 1); return FN.wrong - w0; });
    // マイク：オクターブちがいでもOK（にせのマイク）
    r[pre + 'マイク（オクターブちがい）'] = await p.evaluate(() => {
      const g = FN.groups[FN.gi]; FN.S = g.ts; const gi = FN.gi;
      const q = fnGtSnap([...g.ps][0] + 12); fnPress(q, true); fnRelease(q);
      return `${q === [...g.ps][0]}・すすんだ${FN.gi === gi + 1}`;
    });
    // いっしょに弾く：和音は1音でOK
    r[pre + 'いっしょに弾く'] = await p.evaluate(async () => {
      fnSet({ mode: 'play' }); fnPlay(true);
      const ch = FN.notes.filter((n) => n.mine && FN.notes.some((m) => m !== n && m.mine && Math.abs(m.ts - n.ts) < 0.03));
      FN.S = FN.notes.find((n) => n.mine).ts; fnPress(FN.notes.find((n) => n.mine).p); fnRelease(FN.notes.find((n) => n.mine).p);
      const c0 = ch[0]; FN.S = c0.ts; fnPress(c0.p); fnRelease(c0.p);
      const sib = FN.notes.filter((n) => n.mine && Math.abs(n.ts - c0.ts) < 0.03);
      FN.paused = false; FN.S = c0.ts + 0.5;
      return `和音${sib.length}音・ぜんぶ○${sib.every((n) => n.hit === true)}・○${FN.hits}`;
    });
    await p.waitForTimeout(500);
    await p.screenshot({ path: `${out}/fallguitar_${name}_play.png` });
    // さいごまで → 結果
    r[pre + '結果'] = await p.evaluate(async () => { FN.S = FN.endS + 0.6; await new Promise((res) => setTimeout(res, 200)); return document.querySelector('#dlgFall .fnres').hidden ? 'なし' : document.querySelector('#dlgFall .fnres h4').textContent + '・' + document.querySelector('#dlgFall .fnres p').textContent.replace(/\s+/g, ' ').slice(0, 40); });
    // じゆうに弾く
    await p.evaluate(() => { document.querySelector('#dlgFall .fnres').hidden = true; fnSet({ mode: 'free' }); });
    r[pre + 'じゆうに弾く'] = await p.evaluate(async () => {
      const cv = document.querySelector('#dlgFall .fncv'), rc = cv.getBoundingClientRect(), T = FN.geo.gt;
      const x = rc.left + (T.xf(2) + T.xf(3)) / 2, y = rc.top + T.fbY(FN.gtTun.length - 1);
      cv.dispatchEvent(new PointerEvent('pointerdown', { clientX: x, clientY: y, pointerId: 2, bubbles: true }));
      await new Promise((res) => setTimeout(res, 500));
      const d = [...FN.down.keys()][0];
      return `${d}（1弦3フレット＝67）・帯${FN.rib.length}`;
    });
    await p.screenshot({ path: `${out}/fallguitar_${name}_free.png` });
    await p.evaluate(() => { const cv = document.querySelector('#dlgFall .fncv'); cv.dispatchEvent(new PointerEvent('pointerup', { pointerId: 2, bubbles: true })); });
    // 横に流れる見せ方（TAB譜のよう）に切りかえ
    r[pre + '見せ方'] = await p.evaluate(async () => {
      const a = FN.gtView; const c = document.querySelector('#dlgFall .fngtv'); c.click();
      fnSet({ mode: 'wait' }); FN.S = FN.groups[2].ts - 0.5; FN.paused = false;
      await new Promise((res) => setTimeout(res, 400));
      const b = `${a}→${FN.gtView}・ゴールの位置${FN.geo.gt.fall}`; c.click(); return b;
    });
    await p.screenshot({ path: `${out}/fallguitar_${name}_tab.png` });
    await p.evaluate(() => fnSet({ mode: 'free' }));
    // ピアノにもどす
    await p.evaluate(() => document.querySelector('#dlgFall .fninst [data-i="piano"]').click());
    r[pre + 'ピアノにもどす'] = await p.evaluate(() => `${FN.inst}・${song.tracks[FN.ti].name}・${document.querySelector('#dlgFall .fnttl').textContent}・鍵盤${!!FN.geo}`);
    await p.waitForTimeout(200);
    r[pre + 'ピアノの絵'] = await p.evaluate(() => !!(FN.geo && FN.geo.X));
    // 楽譜といっしょ・聞き返す（ギター）
    await p.evaluate(() => document.querySelector('#dlgFall .fninst [data-i="guitar"]').click());
    r[pre + '聞き返す'] = await p.evaluate(async () => {
      fnSet({ mode: 'wait' }); fnPlay(true);
      for (const g of FN.groups.slice(0, 6)) { FN.S = g.ts; const q = [...g.ps][0]; fnPress(q); FN.S = g.ts + 0.2; fnRelease(q); }
      fnPlay(false); fnRecKeep(); fnReplay('both');
      await new Promise((res) => setTimeout(res, 1200));
      return `${FN.mode}・弾いた音${FN.notes.filter((n) => n.rec).length}・お手本${FN.notes.filter((n) => n.ghost).length}`;
    });
    await p.screenshot({ path: `${out}/fallguitar_${name}_replay.png` });
    await p.evaluate(() => fnReplayBack());
    r[pre + 'エラー'] = errs.join(' / ') || 'なし';
    await p.close();
  }
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
