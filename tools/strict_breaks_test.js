// 原譜の区切りどおり（score.strictBreaks）：改行と改行のあいだの小節を、つめる・小さくするで必ず1段に入れる
const { chromium } = require('playwright');
const n16 = `<note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>16th</type></note>`;
const mk = (brk, bars, per) => `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part><score-part id="P2"><part-name>Oboe</part-name></score-part></part-list>${['P1', 'P2'].map((id) => `<part id="${id}">${Array.from({ length: bars }, (_, i) => `<measure number="${i + 1}">${i === 0 ? '<attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>' : ''}${brk.includes(i) ? '<print new-system="yes"/>' : ''}${n16.repeat(per)}</measure>`).join('')}</part>`).join('')}</score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 800 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate(async (xs) => {
    const starts = (s, w) => { song = s; cur = 0; version++; const o = scoreOpts(s.tracks.map((t) => t.id), true); o.width = w; Notation.render(o); const L = Notation.lastLayout; return { st: [...new Set(L.systems.map((y) => y.b0))], sc: L.systems.map((y) => y.s), folded: L.folded || null }; };
    const a = sanitizeSong(JSON.parse(JSON.stringify(MusicXMLImport.parse(xs[0]))));
    const on = starts(a, 780);
    const a2 = JSON.parse(JSON.stringify(a)); delete a2.score.strictBreaks;
    const off = starts(sanitizeSong(a2), 780);
    const d = sanitizeSong(JSON.parse(JSON.stringify(MusicXMLImport.parse(xs[1]))));
    const dense = starts(d, 780);
    // 古い曲ファイル（strictBreaks なし）：前と同じ
    const old = sanitizeSong(JSON.parse(JSON.stringify(a2)));
    const oldR = starts(old, 780);
    // 画面の楽譜
    song = sanitizeSong(JSON.parse(JSON.stringify(a))); cur = 0; version++; setView('score'); await new Promise((q) => setTimeout(q, 600));
    const L = document.querySelector('#scoreEditView')._layout;
    return { strict: a.score.strictBreaks, on, off, dense, oldStrict: old.score.strictBreaks ?? null, oldSame: JSON.stringify(oldR.st) === JSON.stringify(off.st), screen: L ? [...new Set(L.systems.map((y) => y.bars[0].b))] : null };
  }, [mk([6, 12], 18, 16), mk([12], 24, 16)]);
  const ok = {
    '区切りのある MusicXML を読むと、自動でオンになる': r.strict === true,
    'オン：1・7・13小節目から段がはじまる（原譜どおり）': r.on.st.join() === '0,6,12',
    'オン：入りきらない段は小さくして入れる': r.on.sc.some((s) => s < 1),
    'オフ：前のとおり、自動で段を分ける': r.off.st.length > 3 && r.off.sc.every((s) => s === 1),
    '古い曲ファイル（スイッチなし）は前と同じ': r.oldStrict === null && r.oldSame,
    '読めないほどつまる所だけ、2段以上に分けて知らせる': (r.dense.folded || []).includes(0) && r.dense.st.includes(12),
    '画面の楽譜も同じ段組み': r.screen && r.screen.join() === '0,6,12',
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
