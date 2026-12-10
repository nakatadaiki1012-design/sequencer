// フルスコア（オーケストラ・吹奏楽）は、たたく音が入っている打楽器を はじめから楽譜に入れる
const { chromium } = require('playwright');
const fs = require('fs');
const E = `<note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>`;
const U = `<note><unpitched><display-step>C</display-step><display-octave>5</display-octave></unpitched><duration>1</duration><voice>1</voice><type>quarter</type></note>`;
const A = (c) => `<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>${c}</attributes>`;
const XML = `<?xml version="1.0"?><score-partwise><part-list><score-part id="A"><part-name>Flute</part-name></score-part><score-part id="B"><part-name>Snare Drum</part-name></score-part><score-part id="C"><part-name>Bass Drum</part-name></score-part></part-list>
<part id="A"><measure number="1">${A('<clef><sign>G</sign><line>2</line></clef>')}${E.repeat(4)}</measure></part>
<part id="B"><measure number="1">${A('<clef><sign>percussion</sign></clef>')}${U.repeat(4)}</measure></part>
<part id="C"><measure number="1">${A('<clef><sign>percussion</sign></clef>')}<note><rest measure="yes"/><duration>4</duration></note></measure></part></score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const af = process.env.AFX && fs.existsSync(process.env.AFX) ? fs.readFileSync(process.env.AFX, 'utf8') : null;
  const r = await p.evaluate(async ([XML, af]) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const load = async (x) => { const sg = await MusicXMLImport.readFile(new TextEncoder().encode(x).buffer, 'a.musicxml'); loadSong(sanitizeSong(JSON.parse(JSON.stringify(sg)))); };
    const pick = (orch) => { song.score = song.score || {}; song.score.orch = orch; scoreSel = null; openScore(); const ids = [...scoreSel]; const dl = document.querySelector('dialog[open]'); if (dl) dl.close(); return song.tracks.filter((t) => ids.includes(t.id)).map((t) => t.type + ':' + t.name); };
    const o = {};
    await load(XML);
    o.types = song.tracks.map((t) => t.type + ':' + t.name);
    o.orch = pick(true); o.plain = pick(false);
    if (af) { await load(af); o.afOrch = !!(song.score && song.score.orch); scoreSel = null; openScore(); const ids = [...scoreSel]; o.afDrum = song.tracks.filter((t) => t.type === 'drum' && ids.includes(t.id)).map((t) => t.name); o.afN = scorePlan(ids).o.parts.filter((q) => q.perc).length; const dl = document.querySelector('dialog[open]'); if (dl) dl.close(); }
    return o;
  }, [XML, af]);
  const ok = {};
  ok['フルスコア：音が入っている打楽器は入る・からっぽの打楽器は入らない'] = r.orch.length === 2 && r.orch.some((x) => /^drum:/.test(x)) && r.orch.some((x) => /^melody:/.test(x));
  ok['ふつうの楽譜：今までどおり（メロディだけ）'] = r.plain.length === 1 && /^melody:/.test(r.plain[0]);
  if (af) ok['アッフェローチェ：開いてすぐ、打楽器の2段（Perc.1・Perc.2）が楽譜に入る'] = r.afOrch && r.afDrum.length === 2 && r.afN === 2;
  ok['エラーなし'] = errs.length === 0;
  console.log(JSON.stringify({ r, ok, errs }, null, 1));
  await b.close();
})();
