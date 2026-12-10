// タム4つ（4 Toms）：MusicXML で3つ以上の高さに書いてあるタムは、高い順に tom1〜tom4。4つのちがう高さで鳴り、楽譜でも4つの位置に出る。
// 2つの高さだけのタム・今までの tomH・tomL は今までどおり
const { chromium } = require('playwright');
const U = (st, oc, id) => `<note><unpitched><display-step>${st}</display-step><display-octave>${oc}</display-octave></unpitched><duration>1</duration><instrument id="${id}"/><voice>1</voice><type>quarter</type></note>`;
const XML = (two) => `<?xml version="1.0"?><score-partwise><part-list><score-part id="P"><part-name>Percussion</part-name><score-instrument id="T"><instrument-name>4 Toms</instrument-name></score-instrument><score-instrument id="S"><instrument-name>Snare Drum</instrument-name></score-instrument></score-part></part-list>
<part id="P"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>percussion</sign></clef></attributes>
${two ? U('E', 5, 'T') + U('A', 4, 'T') + U('E', 5, 'T') + U('A', 4, 'T') : U('E', 5, 'T') + U('D', 5, 'T') + U('B', 4, 'T') + U('A', 4, 'T')}</measure>
<measure number="2">${U('C', 5, 'S')}${U('A', 4, 'T')}${two ? U('A', 4, 'T') : U('B', 4, 'T')}${U('E', 5, 'T')}</measure></part></score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate(async ([x4, x2]) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const load = async (x) => { const sg = await MusicXMLImport.readFile(new TextEncoder().encode(x).buffer, 'a.musicxml'); loadSong(sanitizeSong(JSON.parse(JSON.stringify(sg)))); };
    await load(x4);
    const tr = song.tracks.find((t) => t.type === 'drum' || t.grid);
    const ids = Object.keys(tr.grid).sort();
    const at = (s) => Object.keys(tr.grid).find((k) => tr.grid[k][s] != null);
    const order = [0, 48, 96, 144, 240, 288, 336].map(at);
    // 楽譜：4つのタムの符頭の高さ
    const box = document.createElement('div'); box.innerHTML = Notation.render({ ...scoreOpts([tr.id], true), width: 1200 }); document.body.appendChild(box);
    const pos = ['tom1', 'tom2', 'tom3', 'tom4'].map((k) => Notation.DRUM_POS[k][0]);
    // 書き出して読みもどしても同じ
    const o = scoreOpts([tr.id], true); o.chords = o.chordObjs; const xo = Notation.musicXML(o);
    await load(xo);
    const back = Object.keys(song.tracks.find((t) => t.grid).grid).sort();
    await load(x2);
    const two = Object.keys(song.tracks.find((t) => t.grid).grid).sort();
    // 音：録音（ハイタム・ロータム）を読んでから、4つの高さをくらべる
    const sr = 44100;
    const hit = async (id) => { const ctx = new OfflineAudioContext(1, sr * 1, sr); Sound.playDrum(ctx, ctx.destination, id, 0.02, 0.8, true); return (await ctx.startRendering()).getChannelData(0); };
    await Sound.Samples.loadDrums(new OfflineAudioContext(1, 100, 44100)).catch(() => {}); const realD = !!Sound.Samples.drumsReady();
    // 基本の高さ（自己相関、50〜400Hz、0.05〜0.25秒）
    const zc = (x) => { const a = Math.round(0.05 * sr), n = Math.round(0.2 * sr); let best = 0, bl = 1; for (let lag = Math.round(sr / 400); lag <= Math.round(sr / 50); lag++) { let c = 0, e1 = 0, e2 = 0; for (let i = a; i < a + n; i++) { c += x[i] * x[i + lag]; e1 += x[i] * x[i]; e2 += x[i + lag] * x[i + lag]; } const v = c / Math.sqrt(e1 * e2); if (v > best) { best = v; bl = lag; } } return Math.round(sr / bl); };
    const f = []; for (const id of ['tom1', 'tom2', 'tom3', 'tom4', 'tomH', 'tomL']) f.push(zc(await hit(id)));
    const loud = []; for (const id of ['tom1', 'tom4', 'tomH']) { const x = await hit(id); loud.push(+Math.max(...x.map(Math.abs)).toFixed(3)); }
    document.body.removeChild(box);
    return { realD, ids, order, pos, back, two, f, loud };
  }, [XML(false), XML(true)]);
  const ok = {
    '4つの高さのタムが、高い順に tom1〜tom4（スネアは そのまま）': JSON.stringify(r.order) === JSON.stringify(['tom1', 'tom2', 'tom3', 'tom4', 'tom4', 'tom3', 'tom1']) && r.ids.includes('snare'),
    '楽譜で4つの位置（上から順に）': r.pos.every((v, i) => !i || v < r.pos[i - 1]) && new Set(r.pos).size === 4,
    '書き出して読みもどしても同じ': JSON.stringify(r.back) === JSON.stringify(r.ids),
    '2つの高さだけのタムは、今までどおり ハイタム・ロータム': JSON.stringify(r.two) === JSON.stringify(['snare', 'tomH', 'tomL']),
    '4つのちがう高さで鳴る（高い順）': r.f.slice(0, 4).every((v, i) => !i || v < r.f[i - 1]),
    '大きさは ハイタムと同じくらい': r.loud.every((v) => v > r.loud[2] * 0.6 && v < r.loud[2] * 1.6),
    '録音で鳴らしてくらべた': r.realD === true,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
