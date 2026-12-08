// MusicXML の段の区切り（<print new-system="yes">）を、楽譜の改行（score.breaks）として読む
const { chromium } = require('playwright');
const nt = `<note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note>`;
const mk = (brk) => `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1">${Array.from({ length: 12 }, (_, i) => `<measure number="${i + 1}">${i === 0 ? '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>' : ''}${brk.includes(i) ? `<print ${i === 9 ? 'new-page' : 'new-system'}="yes"/>` : ''}${nt}</measure>`).join('')}</part></score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 800 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate(async (xs) => {
    const a = sanitizeSong(JSON.parse(JSON.stringify(MusicXMLImport.parse(xs[0])))); const n = MusicXMLImport.parse(xs[1]);
    song = a; cur = 0; version++; setView('score'); await new Promise((q) => setTimeout(q, 500));
    const L = document.querySelector('#scoreEditView')._layout;
    return { breaks: a.score.breaks, なし: n.score.breaks || null, 段のはじまり: L ? L.systems.map((s) => s.bars[0].b) : null };
  }, [mk([3, 5, 9]), mk([])]);
  const ok = { '区切り（4・6・10小節目から新しい段）を読む': (r.breaks || []).join() === '3,5,9', '区切りのない楽譜には何も足さない（自動のまま）': r.なし === null, '楽譜がその区切りで改行される': r.段のはじまり && [0, 3, 5, 9].every((x) => r.段のはじまり.includes(x)), 'エラーなし': errs.length === 0 };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
