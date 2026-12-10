// ウインドチャイム：高さがばらばらの小さな金属の棒が少しずつずれて鳴る、キラキラした音（2〜3秒）。
// MusicXML の「wind chime」「W. Chime」から この音に。前に読みこんだ楽譜（ベルツリー＋「W. Chime」の文字）も この音で鳴る
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const tori = process.env.SONG && fs.existsSync(process.env.SONG) ? fs.readFileSync(process.env.SONG, 'utf8') : null;
  const r = await p.evaluate(async (tori) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const sr = 44100;
    const hit = async (id, at = 0.05) => { const ctx = new OfflineAudioContext(1, sr * 4, sr); Sound.playDrum(ctx, ctx.destination, id, at, 0.8, true); return (await ctx.startRendering()).getChannelData(0); };
    // 0.2秒ずつの大きさ → いちばん大きい所から -40dB になるまで
    const ringOf = (x) => { const w = Math.round(0.05 * sr), e = []; for (let a = 0; a + w < x.length; a += w) { let q = 0; for (let i = a; i < a + w; i++) q += x[i] * x[i]; e.push(Math.sqrt(q / w)); } const pk = Math.max(...e), ip = e.indexOf(pk); let k = e.length - 1; while (k > ip && e[k] < pk * 0.01) k--; return +((k + 1) * 0.05 - 0.05).toFixed(2); };
    // 高さのならび：0.05秒ごとに いちばん強い高さ（ゼロ交差から）。ベルツリーは だんだん下がる、ウインドチャイムは ばらばら
    const zc = (x, a, n) => { let c = 0; for (let i = a + 1; i < a + n; i++) if ((x[i - 1] < 0) !== (x[i] < 0)) c++; return (c / 2) * (sr / n); };
    const seq = (x) => Array.from({ length: 12 }, (_, k) => Math.round(zc(x, Math.round((0.06 + k * 0.05) * sr), Math.round(0.03 * sr))));
    const downs = (a) => a.slice(1).filter((v, i) => v < a[i]).length / (a.length - 1);
    const w1 = await hit('windchime', 0.05), w2 = await hit('windchime', 0.73), bt = await hit('belltree');
    const t0 = performance.now(); Sound.prewarm(new OfflineAudioContext(1, 100, 48000), 'windchime'); const buildMs = Math.round(performance.now() - t0);
    const peak = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    // MusicXML：書き出し → 読みこみで windchime のまま。楽器名「W. Chime」「Wind Chimes」も windchime、「Bell Tree」は belltree のまま
    loadSong({ v: 2, bars: 1, tracks: [{ type: 'drum', grid: { windchime: { 0: 1 }, belltree: { 96: 1 } } }] });
    const o = scoreOpts(song.tracks.map((t) => t.id), true); o.chords = o.chordObjs; const xml = Notation.musicXML(o);
    const ids = async (x) => { const sg = await MusicXMLImport.readFile(new TextEncoder().encode(x).buffer, 'x.musicxml'); const dt = sg.tracks.find((t) => t.type === 'drum'); return dt ? Object.keys(dt.grid).sort().join(',') : 'なし'; };
    const xr = [await ids(xml), await ids(xml.replace(/<instrument-name>windchime</g, '<instrument-name>W. Chime<')), await ids(xml.replace(/<instrument-name>windchime</g, '<instrument-name>Wind Chimes<'))];
    // 前の楽譜：ベルツリーの音符でも、「W. Chime」と書いた所からは ウインドチャイム、「Bell tree」と書いた所からは ベルツリー
    loadSong({ v: 2, bars: 3, tracks: [{ id: 'd', type: 'drum', grid: { belltree: { 0: 1, 192: 1, 384: 1 } }, texts: [{ t: 180, x: 'W. Chime' }, { t: 380, x: 'Bell tree' }] }] });
    const sw = eventList().filter((e) => e.kind === 'drum').sort((a, c) => a.t - c.t).map((e) => e.id);
    let tor = null;
    let roll = null;
    if (tori) {
      loadSong(JSON.parse(tori)); const tr = song.tracks.find((t) => t.type === 'drum' && /4th Perc/.test(t.name)); const wt = tr.texts.find((x) => /W\. Chime/.test(x.x)).t;
      const ev = eventList().filter((e) => e.kind === 'drum' && e.tr === tr && (e.id === 'windchime' || e.id === 'belltree'));
      tor = { before: ev.filter((e) => e.t < wt).map((e) => e.id), after: ev.filter((e) => e.t >= wt).map((e) => e.id), bars: [barOf(Math.min(...ev.filter((e) => e.t >= wt).map((e) => e.t))) + 1, barOf(Math.max(...ev.map((e) => e.t))) + 1], n: ev.filter((e) => e.t >= wt).length };
      // ロールの所（細かく打つ所）を鳴らしても、同時に鳴る音は4つまで
      const sr2 = 44100, ctx = new OfflineAudioContext(1, sr2 * 4, sr2); const hits = ev.filter((e) => e.t >= wt).slice(0, 40); const t0 = absSec(hits[0].t);
      let made = 0; const orig = ctx.createBufferSource.bind(ctx); ctx.createBufferSource = () => { made++; return orig(); };
      for (const e of hits) Sound.playDrum(ctx, ctx.destination, 'windchime', absSec(e.t) - t0 + 0.05, 0.6, true);
      const x = (await ctx.startRendering()).getChannelData(0); roll = { hits: hits.length, played: made, span: +(absSec(hits[hits.length - 1].t) - t0).toFixed(2), pk: +x.reduce((m, v) => Math.max(m, Math.abs(v)), 0).toFixed(3) };
    }
    return { roll, ring: [ringOf(w1), ringOf(bt)], seqW: seq(w1), seqB: seq(bt), downs: [downs(seq(w1)), downs(seq(bt))], vary: seq(w1).join() !== seq(w2).join(), buildMs, pk: +peak(w1).toFixed(3), xr, sw, tor, names: [Sound.DRUMS.windchime && Sound.DRUMS.windchime.name, Sound.DRUMS.belltree && Sound.DRUMS.belltree.name] };
  }, tori);
  const ok = {
    'ウインドチャイムの音がある（名前）': r.names[0] === 'ウインドチャイム',
    '2〜3秒 鳴る': r.ring[0] >= 2 && r.ring[0] <= 3.2,
    'キラキラ：高い音（2000Hz より上）': r.seqW.filter((f) => f > 2000).length >= 9,
    'ベルツリーとちがう：高さがばらばら（ベルツリーは だんだん下がる）': r.downs[1] >= 0.7 && r.downs[0] < 0.7,
    '打つたびに 少しちがう音': r.vary,
    '音を作るのは1回・短い時間（100ミリ秒より短い）': r.buildMs < 100,
    '音が割れない': r.pk < 1,
    'MusicXML：書き出し・読みこみ、「W. Chime」「Wind Chimes」': r.xr.every((x) => x === 'belltree,windchime'),
    '前の楽譜：「W. Chime」の文字から ウインドチャイム、「Bell tree」から ベルツリー': JSON.stringify(r.sw) === JSON.stringify(['belltree', 'windchime', 'belltree']),
    '鳥之石楠船神：4th Percussion の「W. Chime」から ウインドチャイム（その前のベルツリーは そのまま）': !r.tor || (r.tor.n > 0 && r.tor.after.every((x) => x === 'windchime') && r.tor.before.every((x) => x === 'belltree')),
    'ロール（細かく打つ所）でも、音を作るのは少しだけ・割れない': !r.roll || (r.roll.played <= Math.ceil(r.roll.span / 0.2) + 1 && r.roll.played < r.roll.hits / 2 && r.roll.pk < 1),
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
