// 2つの音のトレモロ：2つの音を「合わせた長さ」の音符で書き（2分音符2つ → 全音符×2）、あいだに連桁を斜線の数だけわたす。
// 音は2つの音を交互にきざむ。トレモロのない曲は今までどおり
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const af = process.env.AFX && fs.existsSync(process.env.AFX) ? fs.readFileSync(process.env.AFX, 'utf8') : null;
  const r = await p.evaluate(async (af) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const P = new DOMParser();
    const exp = () => { const o = scoreOpts(song.tracks.map((t) => t.id), true); o.chords = o.chordObjs; return Notation.musicXML(o); };
    const types = (x, pi = 0) => [...P.parseFromString(x, 'application/xml').querySelectorAll('part')[pi].querySelectorAll('note')].map((n) => (n.querySelector('type') || {}).textContent);
    const draw = () => { const box = document.createElement('div'); box.innerHTML = Notation.render({ ...scoreOpts(song.tracks.map((t) => t.id), true), width: 1000 }); return box; };
    const mk = (notes) => ({ v: 2, title: 't', bpm: 120, bars: 2, key: 0, meter: [4, 4], tracks: [{ id: 'm', type: 'melody', inst: 'clarinet', notes }] });
    // 1小節目：2分音符2つ（斜線3本）、2小節目：4分音符2つ（斜線2本）＋2分音符
    loadSong(sanitizeSong(mk([{ s: 0, l: 96, p: 72, art: ['trem2'] }, { s: 96, l: 96, p: 76 }, { s: 192, l: 48, p: 72, art: ['trem2'], trs: 2 }, { s: 240, l: 48, p: 79 }, { s: 288, l: 96, p: 79 }])));
    const t1 = types(exp());
    const box = draw();
    const beams = box.querySelectorAll('.trem2').length;
    const bw = [...box.querySelectorAll('.trem2')].map((e) => { const n = e.getAttribute('d').match(/-?[\d.]+/g).map(Number); return n[2] - n[0]; });
    const saved = JSON.parse(JSON.stringify(song.tracks[0].notes.slice(0, 2)));
    // 音：2つの音を交互に
    const on = ornamentNotes({ s: 0, l: 96, p: 72, art: ['trem2'] }, 96, null, null, { partner: 76, partnerL: 96 }).map((x) => x.p);
    // トレモロのない曲：今までどおり（2分音符のまま）
    loadSong(sanitizeSong(mk([{ s: 0, l: 96, p: 72 }, { s: 96, l: 96, p: 76 }])));
    const plain = types(exp());
    let afr = null;
    if (af) {
      const sg = await MusicXMLImport.readFile(new TextEncoder().encode(af).buffer, 'a.musicxml'); loadSong(sanitizeSong(JSON.parse(JSON.stringify(sg))));
      const ids = song.tracks.filter((t) => /Clarinet/.test(t.name) && /1st|2nd|3rd/.test(t.name)).map((t) => t.id);
      let pairs = 0, whole = 0;
      for (const id of ids) {
        const o = scoreOpts([id], true); o.part = true; o.fromBar = 1; o.toBar = 5;
        const bx = document.createElement('div'); bx.innerHTML = Notation.render({ ...o, width: 1260 });
        pairs += bx.querySelectorAll('.trem2').length / 3;
      }
      // 原譜：2〜5小節目の2音間トレモロの数と、全音符の形のトレモロ
      const doc = P.parseFromString(af, 'application/xml');
      const want = [...doc.querySelectorAll('part')].filter((pt) => ['cl1', 'cl2', 'cl3'].includes(pt.id) || false);
      let orig = 0;
      for (const pt of doc.querySelectorAll('part')) {
        const nm = doc.querySelector(`score-part[id="${pt.id}"] part-name`); if (!nm || !/Clarinet/.test(nm.textContent) || /Bass|Contra|E/.test(nm.textContent.replace('Clarinet', ''))) continue;
        [...pt.querySelectorAll('measure')].slice(1, 5).forEach((m) => m.querySelectorAll('tremolo[type="start"]').forEach((t) => { orig++; if (t.closest('note').querySelector('type').textContent === 'whole') whole++; }));
      }
      afr = { ids: ids.length, pairs, orig, whole, want: want.length };
    }
    return { t1, beams, bw, saved, on, plain, afr };
  }, af);
  if (af && process.env.OUT) {
    await p.evaluate(async (af) => { const sg = await MusicXMLImport.readFile(new TextEncoder().encode(af).buffer, 'a.musicxml'); loadSong(sanitizeSong(JSON.parse(JSON.stringify(sg)))); }, af);
  }
  const ok = {
    '2分音符2つ → 全音符×2、4分音符2つ → 2分音符×2（書き出しの音符の形も）': JSON.stringify(r.t1) === JSON.stringify(['whole', 'whole', 'half', 'half', 'half']),
    '連桁が斜線の数だけ（3本＋2本）': r.beams === 5,
    '連桁は2つの音のあいだにわたる（はば 20 以上）': r.bw.every((w) => w >= 20),
    '保存は今までの形（trem2 の音と、つぎの音）': (r.saved[0].art || []).includes('trem2') && !r.saved[1].art,
    '音は2つの音を交互に': r.on.length >= 4 && r.on.every((q, i) => q === (i % 2 ? 76 : 72)),
    'トレモロのない曲は今までどおり': JSON.stringify(r.plain.slice(0, 2)) === JSON.stringify(['half', 'half']),
    'アッフェローチェ：クラリネット1〜3の2〜5小節目、原譜と同じ数のトレモロが連桁でつながる': !r.afr || (r.afr.pairs === r.afr.orig && r.afr.orig > 0),
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
