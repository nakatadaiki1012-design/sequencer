// ミキサー画面：トラックごとの音質・つぶ・響き・左右・音量・メーター
const { chromium } = require('playwright');
const out = process.argv[2] || '.';
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1366, height: 860 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = {};
  Object.assign(r, await p.evaluate(async () => {
    const d = document.querySelector('#dlgStart'); if (d && d.open) d.close();
    loadSong(sampleSong());
    song.bars = 2;
    song.tracks.forEach((t, i) => { if (i > 0) t.mute = true; t.real = false; });
    const stats = async () => { const buf = await renderSong(); const L = buf.getChannelData(0); let e = 0, pk = 0; for (let i = 0; i < L.length; i++) { e += L[i] * L[i]; pk = Math.max(pk, Math.abs(L[i])); } return { rms: Math.sqrt(e / L.length), pk }; };
    // 高い音をけずると、音が小さくなる（エネルギーがへる）
    const base = await stats();
    song.tracks[0].fx = { lo: 12, mid: 0, hi: 0, comp: 0, rev: 1 };
    const dark = await stats();
    song.tracks[0].fx = { lo: 0, mid: 0, hi: 0, comp: 1, rev: 1 };
    const comp = await stats();
    song.reverb = 0.8;
    song.tracks[0].fx = { lo: 0, mid: 0, hi: 0, comp: 0, rev: 0 };
    const dry = await stats();
    song.tracks[0].fx = { lo: 0, mid: 0, hi: 0, comp: 0, rev: 1 };
    const wet = await stats();
    delete song.tracks[0].fx; song.reverb = 0.3;
    // 保存して読みこんでも残る
    song.tracks[1].fx = { hi: 3, comp: 0.5, foo: 9 };
    const s2 = sanitizeSong(JSON.parse(JSON.stringify(song)));
    delete song.tracks[1].fx;
    return {
      '低い音を上げる（音の大きさ比）': +(dark.rms / base.rms).toFixed(2),
      'つぶをそろえる（ピーク比・RMS比）': [+(comp.pk / base.pk).toFixed(2), +(comp.rms / base.rms).toFixed(2)],
      '響きの送り0と1（RMS）': [+dry.rms.toFixed(4), +wet.rms.toFixed(4)],
      '保存したfx': JSON.stringify(s2.tracks[1].fx),
    };
  }));
  // F3 でひらく
  await p.keyboard.press('F3'); await p.waitForTimeout(300);
  r['F3でひらく'] = await p.evaluate(() => document.querySelector('#dlgMix').open);
  r['チャンネルの数（トラック＋全体）'] = await p.evaluate(() => [document.querySelectorAll('#dlgMix .mxs').length, song.tracks.length + 1]);
  // つまみを上にドラッグ → 高い音が上がる、もどす（Ctrl+Z）
  const kb = await p.locator('#dlgMix .mxs[data-n="0"] .knob[data-k="hi"]').boundingBox();
  await p.mouse.move(kb.x + 20, kb.y + 15); await p.mouse.down(); await p.mouse.move(kb.x + 20, kb.y - 25, { steps: 5 }); await p.mouse.up();
  r['つまみで高い音を上げた'] = await p.evaluate(() => song.tracks[0].fx && song.tracks[0].fx.hi);
  await p.dblclick('#dlgMix .mxs[data-n="0"] .knob[data-k="hi"]');
  r['ダブルクリックでもどる'] = await p.evaluate(() => song.tracks[0].fx ? song.tracks[0].fx.hi : 'もとのまま');
  // 消音・ソロ
  await p.click('#dlgMix .mxs[data-n="1"] .mxm');
  r['Mボタン'] = await p.evaluate(() => song.tracks[1].mute);
  await p.click('#dlgMix .mxs[data-n="1"] .mxm');
  await p.evaluate(() => { song.tracks.forEach((t) => (t.mute = false)); song.bars = 8; mixRender(); });
  // 再生してメーターが動く
  await p.click('#dlgMix .mxplay'); await p.waitForTimeout(1800);
  r['再生中のメーター（いちばん大きかった音 dB）'] = await p.evaluate(() => Object.fromEntries(Object.entries(MIX.meters).map(([k, m]) => [k, Number.isFinite(m.peak) ? +m.peak.toFixed(1) : null])));
  // 再生中にフェーダーを動かすと音量が変わる
  r['再生中に音量を下げた'] = await p.evaluate(() => { const f = document.querySelector('#dlgMix .mxs[data-n="0"] .fader'); f.value = 0.3; f.dispatchEvent(new Event('input')); f.dispatchEvent(new Event('change')); return [song.tracks[0].vol, document.querySelector('#dlgMix .mxs[data-n="0"] .mxdb output').textContent]; });
  await p.screenshot({ path: out + '/mixer.png' });
  await p.keyboard.press('Control+z'); await p.waitForTimeout(100);
  r['Ctrl+Zで音量がもどる'] = await p.evaluate(() => song.tracks[0].vol);
  await p.click('#dlgMix .mxplay');
  // 録音トラックもならぶ
  await p.evaluate(() => { addAudioLane(); mixRender(); });
  r['録音トラックも出る'] = await p.evaluate(() => document.querySelectorAll('#dlgMix .mxs').length === song.tracks.length + 2);
  await p.keyboard.press('F3'); await p.waitForTimeout(200);
  r['F3で閉じる'] = await p.evaluate(() => !document.querySelector('#dlgMix').open);
  // スマホ
  const m = await b.newPage({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
  await m.goto('http://localhost:8765/?notour'); await m.waitForTimeout(900);
  await m.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d && d.open) d.close(); openMixer(); });
  await m.waitForTimeout(300);
  await m.screenshot({ path: out + '/mixer_phone.png' });
  r['エラー'] = errs;
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
