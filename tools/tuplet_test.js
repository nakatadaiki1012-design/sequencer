// 5連符・7連符：MusicXML から読める／数字「5」「7」で書ける／再生の間かくが等しい／書き出しても連符のまま／古いファイルは今までどおり
const { chromium } = require('playwright');
const note = (step, oct, dur, type, tm, extra = '') => `<note><pitch><step>${step}</step><octave>${oct}</octave></pitch><duration>${dur}</duration><voice>1</voice><type>${type}</type>${tm ? `<time-modification><actual-notes>${tm[0]}</actual-notes><normal-notes>${tm[1]}</normal-notes></time-modification>` : ''}${extra}</note>`;
const rest = (dur, type, tm) => `<note><rest/><duration>${dur}</duration><voice>1</voice><type>${type}</type>${tm ? `<time-modification><actual-notes>${tm[0]}</actual-notes><normal-notes>${tm[1]}</normal-notes></time-modification>` : ''}</note>`;
// divisions 420：4分＝420。16分の5連符＝84、16分の7連符＝60、8分の3連符＝140
const XML = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Marimba</part-name></score-part></part-list><part id="P1">
<measure number="1"><attributes><divisions>420</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
${['C', 'D', 'E', 'F', 'G'].map((s) => note(s, 4, 84, '16th', [5, 4])).join('')}
${['C', 'D', 'E', 'F', 'G', 'A', 'B'].map((s) => note(s, 4, 60, '16th', [7, 4])).join('')}
${['C', 'D', 'E'].map((s) => note(s, 5, 140, 'eighth', [3, 2])).join('')}
${note('C', 5, 84, '16th', [5, 4])}${rest(84, '16th', [5, 4])}${note('E', 5, 168, 'eighth', [5, 4])}${note('G', 5, 84, '16th', [5, 4])}
</measure></part></score-partwise>`;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 800 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = await p.evaluate(async (xml) => {
    const s = MusicXMLImport.parse(xml);
    const tr = s.tracks[0];
    const out = { 音の数: tr.notes.length, tup: tr.notes.filter((n) => n.tup).map((n) => n.tup.join('/')), 位置: tr.notes.map((n) => n.s) };
    const ld = sanitizeSong ? sanitizeSong(JSON.parse(JSON.stringify(s))) : s;
    out.保存後のtup = ld.tracks[0].notes.filter((n) => n.tup).length;
    song = ld; cur = 0; setView('score'); await new Promise((q) => setTimeout(q, 500));
    const svg = document.querySelector('#scoreEditView svg');
    out.七 = [...svg.querySelectorAll('text')].filter((t) => t.textContent === '7').length;
    { const d5 = (Glyphs.svg('tuplet5', 0, 0, 1, '').match(/d="([^"]{30})/) || [])[1]; out.html5 = d5 ? svg.innerHTML.split(d5).length - 1 : -1; }
    // 書いた音符・休符（小節1）
    const evs = Notation.buildEvents(ld.tracks[0].notes, 1, 192, 48, [4, 4])[0];
    out.音符 = evs.map((e) => (e.rest ? 'r' : 'n') + e.base + (e.dot ? '.' : '') + (e.tupG ? '/' + e.tupG.n : e.trip ? '/3' : ''));
    // 再生の時こく
    const X = Notation.tupGroupsOf(ld.tracks[0].notes);
    const ts = ld.tracks[0].notes.filter((n) => n.tup && n.tup[0] === 7).map((n) => X.of.get(n).s);
    out.七の間かく = ts.slice(1).map((t, i) => +(t - ts[i]).toFixed(3));
    const ex = Notation.musicXML ? null : null;
    return out;
  }, XML);
  const xmlOut = await p.evaluate(() => { try { const f = typeof exportMusicXML === 'function' ? exportMusicXML : null; const o = scoreOpts(scoreEditIds(), true); return Notation.musicXML ? Notation.musicXML(o) : ''; } catch (e) { return 'ERR ' + e.message; } });
  await p.evaluate(() => { const sv = document.querySelector('#scoreEditView svg'); const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;width:1200px;height:800px;background:#fff;z-index:2147483647;overflow:hidden'; d.innerHTML = sv.outerHTML; document.documentElement.appendChild(d); document.body.style.display = 'none'; });
  await p.screenshot({ path: (process.env.OUT || '/tmp/') + 'tuplet.png', clip: { x: 0, y: 0, width: 1200, height: 260 } });
  const ok = {};
  ok['5連符（4つ）・7連符（7つ）を読める'] = r.tup.filter((t) => t.startsWith('5/4')).length === 8 && r.tup.filter((t) => t.startsWith('7/4')).length === 7;
  ok['3連符は今までどおり（tup なし）'] = r.音の数 === 18 && r.tup.length === 15 && r.tup.slice(12).join(' ') === '5/4/0/12 5/4/2/12 5/4/4/12';
  ok['保存・読み直しても消えない'] = r.保存後のtup === 15;
  ok['音符の書き方：5連符は16分×5、7連符は16分×7、3連符は8分×3'] = r.音符.slice(0, 15).join(' ') === 'n12/5 n12/5 n12/5 n12/5 n12/5 n12/7 n12/7 n12/7 n12/7 n12/7 n12/7 n12/7 n24/3 n24/3 n24/3';
  ok['5連符の中の休符と8分音符'] = r.音符.slice(15).join(' ') === 'n12/5 r12/5 n24/5 n12/5';
  ok['数字「7」が1つ・「5」が2つ'] = r.七 === 1 && r.html5 === 2;
  ok['7連符の再生の間かくが等しい'] = r.七の間かく.every((d) => Math.abs(d - 48 / 7) < 0.002);
  ok['書き出し：5連符・7連符として出す'] = /<actual-notes>5<\/actual-notes><normal-notes>4/.test(xmlOut) && /<actual-notes>7<\/actual-notes>/.test(xmlOut);
  ok['エラーなし'] = errs.length === 0;
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); if (!ok['書き出し：5連符・7連符として出す']) console.log(String(xmlOut).slice(0, 300));
  await b.close();
})();
