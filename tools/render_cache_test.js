// 楽譜の「前に書いた段を使い回す」しくみ：音を足す・消す・のばす（段をまたぐタイ）・歌詞・スラー・声部2 など
// でたらめな編集をくり返して、毎回「全部作りなおした絵」と同じになるか（パソコンとスマホのはば）
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const out = {};
  const errs = [];
  for (const [name, opt] of [['パソコン', { viewport: { width: 1366, height: 860 } }], ['スマホ', devices['Pixel 7']]]) {
    const ctx = await b.newContext(opt);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto('http://localhost:8765/?notour');
    await p.waitForFunction(() => typeof loadSong === 'function');
    await p.waitForTimeout(600);
    out[name] = await p.evaluate(() => {
      const d = document.querySelector('#dlgStart'); if (d.open) d.close();
      const tracks = []; for (let k = 0; k < 3; k++) { const notes = []; for (let i = 0; i < 24 * 4; i++) notes.push({ s: i * 48, p: 60 + ((i * 5 + k * 3) % 12), l: 48 }); tracks.push({ type: 'melody', name: 'P' + k, inst: 'piano', notes }); }
      loadSong({ v: 2, title: 'cache', bpm: 120, bars: 24, tracks }, { own: true }); setView('score'); selectTrack(0, false); ui.sc.input = true; ui.sc.cursor = 0; renderScoreEditNow();
      const box = document.querySelector('#scoreEditView');
      const same = () => { const a = box.innerHTML; Notation.clearCache(); box._frame = null; renderScoreEditNow(); return a === box.innerHTML; };
      let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
      const bad = [];
      const kinds = ['add', 'del', 'long', 'pitch', 'lyric', 'slur', 'v2', 'cursor', 'sel', 'track', 'chordnote', 'lyricAll'];
      for (let i = 0; i < 70; i++) {
        const tr = song.tracks[rnd(3)];
        const kind = kinds[rnd(kinds.length)];
        const ns = tr.notes;
        const n = ns[rnd(ns.length)];
        if (kind === 'add') edit(() => { const s = rnd(24 * 8) * 24; tr.notes = tr.notes.filter((x) => x.s + x.l <= s || x.s >= s + 24); tr.notes.push({ s, p: 55 + rnd(20), l: 24 }); }, 't');
        else if (kind === 'del' && n) edit(() => { tr.notes = tr.notes.filter((x) => x !== n); }, 't');
        else if (kind === 'long' && n) edit(() => { const l = [96, 192, 288, 384][rnd(4)]; tr.notes = tr.notes.filter((x) => x === n || x.s + x.l <= n.s || x.s >= n.s + l); n.l = l; }, 't'); // 小節・段をまたぐ（タイ）
        else if (kind === 'pitch' && n) edit(() => { n.p += rnd(2) ? 1 : -1; }, 't');
        else if (kind === 'lyric' && n) edit(() => { if (n.ly) delete n.ly; else n.ly = ['あ', 'いー', 'sun-', 'ka'][rnd(4)]; }, 't');
        else if (kind === 'lyricAll') edit(() => { tr.lyrics = tr.lyrics ? null : 'き ら き ら ひ か る'; }, 't');
        else if (kind === 'slur' && n) edit(() => { tr.slurs = tr.slurs || []; if (tr.slurs.length > 3) tr.slurs.shift(); tr.slurs.push({ s: n.s, e: n.s + 48 * (1 + rnd(12)) }); }, 't');
        else if (kind === 'v2' && n) edit(() => { if (n.v === 2) delete n.v; else n.v = 2; }, 't');
        else if (kind === 'chordnote' && n) edit(() => { tr.notes.push({ s: n.s, p: n.p + 4, l: n.l }); }, 't');
        else if (kind === 'cursor') ui.sc.cursor = rnd(24 * 4) * 48;
        else if (kind === 'sel' && n) ui.sc.sel = rnd(3) ? new Set([n.s + ':' + n.p]) : new Set();
        else if (kind === 'track') selectTrack(rnd(3), false);
        renderScoreEditNow();
        if (!same()) bad.push(i + ':' + kind);
      }
      return bad.length ? 'ちがう：' + bad.join(' ') : '同じ（70回）';
    });
    await ctx.close();
  }
  out.errs = errs;
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
