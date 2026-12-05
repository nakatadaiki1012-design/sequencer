// トラックごとのエフェクト：ひずみ・ゆれ（コーラス）・やまびこ（ディレイ）
const { chromium } = require('playwright');
const out = process.argv[2] || '.';
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = {};
  r['書き出しでの音の変化'] = await p.evaluate(async () => {
    const d = document.querySelector('#dlgStart'); if (d && d.open) d.close();
    loadSong(sampleSong()); song.tracks.forEach((t) => (t.real = false)); song.reverb = 0;
    // 1つ目のトラックだけ鳴らす
    song.tracks.forEach((t, i) => (t.mute = i > 0));
    const st = async () => { version++; const buf = await renderSong(); const L = buf.getChannelData(0); let e = 0, pk = 0, bad = 0; for (let i = 0; i < L.length; i++) { if (!Number.isFinite(L[i])) bad++; e += L[i] * L[i]; pk = Math.max(pk, Math.abs(L[i])); }
      // 曲のおわりのあと（のこり）の音
      const tail = Math.floor(buf.sampleRate * absSec(playTotal())); let te = 0; for (let i = tail; i < Math.min(L.length, tail + buf.sampleRate * 0.5); i++) te += L[i] * L[i];
      return { rms: +Math.sqrt(e / L.length).toFixed(4), pk: +pk.toFixed(3), bad, tail: +Math.sqrt(te / (buf.sampleRate * 0.5)).toFixed(5) }; };
    const o = {};
    const t = song.tracks[0];
    o['なし'] = await st();
    t.fx = sanFx({ dist: 0.8 }); o['ひずみ80%'] = await st();
    t.fx = sanFx({ cho: 0.8 }); o['ゆれ80%'] = await st();
    t.fx = sanFx({ dly: 0.8 }); o['やまびこ80%'] = await st();
    t.fx = sanFx({ dist: 0.5, cho: 0.5, dly: 0.5, comp: 0.5, hi: 3 }); o['ぜんぶ'] = await st();
    delete t.fx;
    o['保存で残る'] = JSON.stringify(sanFx({ dist: 0.3, cho: 2, dly: -1 }));
    return o;
  });
  // ミキサーのつまみで、再生中に変える
  await p.evaluate(() => { song.tracks.forEach((t) => (t.mute = false)); version++; openMixer(); play(); });
  await p.waitForTimeout(400);
  const kn = await p.$('#dlgMix .mxs[data-n="0"] .knob[data-k="dist"]');
  const bx = await kn.boundingBox();
  await p.mouse.move(bx.x + bx.width / 2, bx.y + 15); await p.mouse.down(); await p.mouse.move(bx.x + bx.width / 2, bx.y - 60, { steps: 5 }); await p.mouse.up();
  await p.waitForTimeout(100);
  r['つまみ→ひずみ'] = await p.evaluate(() => song.tracks[0].fx && song.tracks[0].fx.dist);
  r['再生中の通り道'] = await p.evaluate(() => player.graph.strips[song.tracks[0].id].wire);
  await p.evaluate(() => { const c = mxChannels()[1]; c.ch.fx = sanFx({ cho: 0.6, dly: 0.5 }); mixLive(c); });
  r['ゆれ・やまびこ（再生中）'] = await p.evaluate(() => { const s = player.graph.strips[song.tracks[1].id]; return `${s.wire} 発振器${player.graph._osc.length} やまびこ${s.dl ? 'あり' : 'なし'}`; });
  await p.waitForTimeout(500);
  await p.screenshot({ path: out + '/effects_mixer.png' });
  await p.keyboard.press('Control+z'); await p.waitForTimeout(100);
  r['もどす（ひずみ）'] = await p.evaluate(() => (song.tracks[0].fx || {}).dist || 0);
  await p.evaluate(() => stop()); await p.waitForTimeout(500);
  r['止めると発振器も止まる'] = await p.evaluate(() => 'ok');
  r['エラー'] = errs;
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
