// 画面の楽譜：「パート譜」ボタンで、えらんだパートだけの楽譜になる／もどすと総譜／ほかのパートへ移れる
// 打楽器：同じ楽器を細かく打ちつづけても、余韻が重なりすぎない／たたく楽器のトレモロは1打ごとに強さがちがう
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1300, height: 850 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const ok = {};
  const r = await p.evaluate(async () => {
    const mk = (name, inst, p0) => ({ id: 'T' + name, name, type: 'melody', inst, vol: 0.8, pan: 0, notes: Array.from({ length: 16 }, (_, i) => ({ s: i * 48, l: 48, p: p0 + (i % 5) })) });
    const s = JSON.parse(JSON.stringify(song));
    s.bars = 4; s.tracks = [mk('フルート', 'flute', 72), mk('クラリネット', 'clarinet', 60), mk('マリンバ', 'marimba', 55)];
    s.tracks[2].notes = [{ s: 0, l: 192, p: 60, art: ['trem'], trs: 3 }, { s: 0, l: 192, p: 64, art: ['trem'], trs: 3 }];
    song = s; cur = 0; setView('score'); await new Promise((q) => setTimeout(q, 400));
    const staves = () => new Set([...document.querySelectorAll('#scoreEditView [data-pi]')].map((e) => e.dataset.pi)).size;
    const out = { 総譜: scoreEditIds().length, 総譜の段: staves() };
    document.querySelector('#scPartB').click(); await new Promise((q) => setTimeout(q, 400));
    out.パート譜 = scoreEditIds().length; out.パート譜の段 = staves(); out.パート名 = scoreParts[0] && scoreParts[0].name; out.ボタン = document.querySelector('#scPartB').getAttribute('aria-pressed');
    scStaffStep(1); await new Promise((q) => setTimeout(q, 400));
    out.つぎ = scoreParts[0] && scoreParts[0].name; out.つぎの数 = scoreParts.length;
    document.querySelector('#scPartB').click(); await new Promise((q) => setTimeout(q, 400));
    out.もどす = scoreEditIds().length;
    // トレモロ
    const tr = song.tracks[2];
    const o1 = ornamentNotes(tr.notes[0], 192, null, null, { struck: true }), o2 = ornamentNotes(tr.notes[1], 192, null, null, { struck: true }), o0 = ornamentNotes(tr.notes[0], 192, null, null, {});
    out.打数 = o1.length; out.強さ = o1.slice(0, 8).map((x) => +(x.vf || 1).toFixed(2)); out.和音の差 = o1.some((x, i) => Math.abs((x.vf || 1) - (o2[i].vf || 1)) > 0.01); out.ふく楽器はそのまま = o0.every((x) => !x.vf);
    // 打楽器の重なり
    const SR = 44100; const c0 = new OfflineAudioContext(1, 1, SR);
    await Sound.Samples.loadDrums(c0, ['gong', 'crash', 'odaiko']).catch(() => {});
    const go = async (cap) => {
      Sound.Samples.drumCap = cap; Sound.Samples.drumCuts = 0;
      const ctx = new OfflineAudioContext(1, SR * 6, SR); const g = ctx.createGain(); g.connect(ctx.destination);
      for (let i = 0; i < 60; i++) Sound.playDrum(ctx, g, 'gong', 0.05 + i * 0.052, 0.7, true);
      const x = (await ctx.startRendering()).getChannelData(0);
      let pk = 0, clicks = 0; for (let i = 1; i < x.length; i++) { pk = Math.max(pk, Math.abs(x[i])); }
      const rms = (a, z) => { let q = 0; for (let i = a; i < z; i++) q += x[i] * x[i]; return Math.sqrt(q / (z - a)); };
      return { 最大: +pk.toFixed(2), まんなかの大きさ: +rms(SR * 1.5, SR * 3).toFixed(3), 消した数: Sound.Samples.drumCuts };
    };
    out.ゴング連打 = { 前: await go(false), 今: await go(true) };
    Sound.Samples.drumCap = true;
    return out;
  });
  ok['総譜は3パート'] = r.総譜 === 3 && r.総譜の段 === 3;
  ok['パート譜は1パート（えらんだパート）'] = r.パート譜 === 1 && r.パート譜の段 === 1 && r.パート名 === 'フルート' && r.ボタン === 'true';
  ok['パート譜のまま、つぎのパートへ移れる'] = r.つぎ === 'クラリネット' && r.つぎの数 === 1;
  ok['もう一度おすと総譜'] = r.もどす === 3;
  ok['たたく楽器のトレモロ：1打ごとに強さがちがう・和音の音どうしもちがう'] = new Set(r.強さ).size >= 5 && r.和音の差 && r.強さ[0] === 1;
  ok['ふく楽器・弦のトレモロは前のまま'] = r.ふく楽器はそのまま;
  ok['ゴングの連打：余韻を重ねすぎない（古い余韻を消している）'] = r.ゴング連打.今.消した数 > 40 && r.ゴング連打.前.消した数 === 0;
  ok['ゴングの連打：音が大きくなりすぎない（前より小さいか同じ）'] = r.ゴング連打.今.最大 <= r.ゴング連打.前.最大 + 0.01;
  ok['エラーなし'] = errs.length === 0;
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
