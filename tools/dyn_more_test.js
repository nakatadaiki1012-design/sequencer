// 強弱記号の種類（ffp・fz・rfz・sffz・pf・sfp など）：読める／楽譜に書ける／再生に反映／書き出せる。今までの記号は前と同じ
const { chromium } = require('playwright');
const d = (v) => `<direction placement="below"><direction-type><dynamics>${v}</dynamics></direction-type></direction>`;
const nt = `<note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>`;
const XML = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${d('<mf/>')}${nt}${d('<fz/>')}${nt}${nt}${d('<other-dynamics>ffp</other-dynamics>')}${nt}</measure><measure number="2">${nt}${d('<sffz/>')}${nt}${d('<rfz/>')}${nt}${d('<pf/>')}${nt}</measure></part></score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 800 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate(async (xml) => {
    const s = sanitizeSong(JSON.parse(JSON.stringify(MusicXMLImport.parse(xml))));
    song = s; cur = 0; version++;
    const tr = s.tracks[0]; const ex = expression(tr);
    const out = { dyn: tr.dyn.map((x) => x.v), 大きさ: tr.notes.sort((a, c) => a.s - c.s).map((n) => +ex(n).v.toFixed(2)) };
    const xo = Notation.musicXML(scoreOpts([tr.id], true));
    out.書き出し = ['<fz/>', '<other-dynamics>ffp</other-dynamics>', '<sffz/>', '<rfz/>', '<pf/>', '<mf/>'].map((k) => xo.includes(k));
    setView('score'); await new Promise((q) => setTimeout(q, 500));
    out.エラーなく書けた = !!document.querySelector('#scoreEditView svg');
    // 今までの記号：sf はその音だけ、fp は強く入ってすぐ弱く
    const t2 = { ...tr, dyn: [{ t: 0, v: 'mp' }, { t: 48, v: 'sf' }, { t: 96, v: 'fp' }], hairpins: [] }; const e2 = expression(t2);
    out.前と同じ = [0, 48, 96, 144].map((q) => +e2({ s: q }).v.toFixed(2));
    return out;
  }, XML);
  const ok = {};
  ok['fz・ffp・sffz・rfz・pf を読める'] = r.dyn.join() === 'mf,fz,ffp,sffz,rfz,pf';
  ok['再生：fz・sffz・rfz はその音だけ強く／ffp は強く入ってすぐ弱く／pf は少し強く'] = r.大きさ.join() === '0.72,1,0.72,0.95,0.5,1,0.95,0.78';
  ok['書き出し：名前のあるものはそのまま、ffp は other-dynamics'] = r.書き出し.every(Boolean);
  ok['楽譜に書ける'] = r.エラーなく書けた;
  ok['今までの記号（mp・sf・fp）は前と同じ'] = r.前と同じ.join() === '0.6,1,0.85,0.5';
  ok['エラーなし'] = errs.length === 0;
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
