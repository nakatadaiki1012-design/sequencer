// 足した打楽器（ベルツリー・ムチ・ビブラスラップ・テンプルブロック5つ）：録音で鳴る／名前からえらべる／原譜の位置と符頭で書く
const { chromium } = require('playwright');
const si = (id, name) => `<score-instrument id="${id}"><instrument-name>${name}</instrument-name></score-instrument>`;
const un = (inst, step, oct, head) => `<note><unpitched><display-step>${step}</display-step><display-octave>${oct}</display-octave></unpitched><duration>1</duration><instrument id="${inst}"/><voice>1</voice><type>quarter</type>${head ? `<notehead>${head}</notehead>` : ''}</note>`;
const XML = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>4th Percussion</part-name>${si('I1', 'Temple Blocks')}${si('I2', 'Bell Tree')}${si('I3', 'Slapstick')}${si('I4', 'Rain Stick')}${si('I5', 'Wind Chimes')}<midi-instrument id="I1"><midi-channel>10</midi-channel></midi-instrument></score-part></part-list><part id="P1">
<measure number="1"><attributes><divisions>1</divisions><time><beats>5</beats><beat-type>4</beat-type></time><clef><sign>percussion</sign></clef></attributes>${un('I1', 'E', 4)}${un('I1', 'G', 4)}${un('I1', 'B', 4)}${un('I1', 'D', 5)}${un('I1', 'F', 5)}</measure>
<measure number="2">${un('I2', 'A', 5, 'x')}${un('I3', 'C', 5, 'x')}${un('I4', 'E', 5)}${un('I5', 'G', 5, 'x')}${un('I1', 'B', 4)}</measure></part></score-partwise>`;
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); const p = await b.newPage({ viewport: { width: 1200, height: 800 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate(async (xml) => {
    const NEW = ['belltree', 'whip', 'vibraslap', 'tb1', 'tb2', 'tb3', 'tb4', 'tb5'];
    const s = sanitizeSong(JSON.parse(JSON.stringify(MusicXMLImport.parse(xml)))); const tr = s.tracks[0];
    const out = { ids: Object.keys(tr.grid).sort(), dpos: tr.dpos, 一覧: NEW.every((k) => Sound.DRUMS[k] && Sound.KITS.some((kk) => kk.list.includes(k))) };
    out.tbの位置 = ['tb1', 'tb2', 'tb3', 'tb4', 'tb5'].map((k) => Object.keys(tr.grid[k] || {}).join('/'));
    const SR = 44100; const c0 = new OfflineAudioContext(1, 1, SR); await Sound.Samples.loadDrums(c0).catch(() => {});
    out.音 = {};
    for (const k of NEW) { const ctx = new OfflineAudioContext(1, SR, SR); const g = ctx.createGain(); g.connect(ctx.destination); Sound.playDrum(ctx, g, k, 0.02, 0.8, true); const x = (await ctx.startRendering()).getChannelData(0); let q = 0, zc = 0; for (let i = 1; i < 22050; i++) { q += x[i] * x[i]; if (i < 8000 && (x[i] > 0) !== (x[i - 1] > 0)) zc++; } out.音[k] = [+Math.sqrt(q / 22050).toFixed(3), zc]; }
    song = s; cur = 0; version++;
    const pt = scoreOpts([tr.id], true).parts[0]; out.楽譜へ = !!pt.dpos;
    setView('score'); await new Promise((q) => setTimeout(q, 500)); out.書けた = !!document.querySelector('#scoreEditView svg');
    // 古いドラムトラック（dpos なし）は何も足さない
    const old = sanitizeSong({ ...JSON.parse(JSON.stringify(s)), tracks: [{ type: 'drum', name: 'D', kit: 'drums', grid: { kick: { 0: 1 }, snare: { 48: 2 } } }] }); out.古い = Object.keys(old.tracks[0]).includes('dpos');
    return out;
  }, XML);
  const ok = {};
  ok['一覧（キット「吹奏楽の小物」）にある'] = r.一覧;
  ok['録音で鳴る（8つとも音が出る）'] = Object.values(r.音).every((v) => v[0] > 0.01);
  ok['テンプルブロック：低い→高い の順に高さが上がる'] = ['tb1', 'tb2', 'tb3', 'tb4', 'tb5'].every((k, i, a) => i === 0 || r.音[k][1] > r.音[a[i - 1]][1]);
  ok['テンプルブロック5つを、書かれた高さの順に tb1〜tb5 へ'] = r.tbの位置.join('|') === '0|48|96/432|144|192';
  ok['名前から：ベルツリー→belltree、ウィンドチャイム→windchime、スラップスティック→whip、レインスティック→rainstick（専用の音）'] = ['belltree', 'windchime', 'whip', 'rainstick'].every((k) => r.ids.includes(k)) && Object.keys(r.ids).length === 9;
  ok['原譜の位置と符頭をおぼえる（tb1＝第1線、ベルツリー＝×）'] = r.dpos && r.dpos.tb1.join() === '0,n' && r.dpos.tb5.join() === '8,n' && r.dpos.belltree[1] === 'x' && r.楽譜へ && r.書けた;
  ok['古いドラムトラックには何も足さない'] = r.古い === false;
  ok['エラーなし'] = errs.length === 0;
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
