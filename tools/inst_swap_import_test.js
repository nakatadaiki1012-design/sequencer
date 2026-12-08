// MusicXML：パートの略称を読む／とちゅうの移調の変化・楽器名の文字から「持ちかえ」を作る／持ちかえ中は、その楽器の高さで書く・その楽器の音で鳴る
const { chromium } = require('playwright');
const n = (step, oct, dur = 1, extra = '') => `<note>${extra}<pitch><step>${step}</step><octave>${oct}</octave></pitch><duration>${dur}</duration><voice>1</voice><type>quarter</type></note>`;
const XML = `<?xml version="1.0"?><score-partwise version="3.1"><part-list>
<score-part id="P1"><part-name>Piccolo</part-name><part-abbreviation>Picc.</part-abbreviation><midi-instrument id="P1-I1"><midi-channel>1</midi-channel><midi-program>73</midi-program></midi-instrument></score-part>
<score-part id="P2"><part-name>Alto Saxophone 1</part-name><part-abbreviation>A. Sax. 1</part-abbreviation></score-part>
<score-part id="P3"><part-name>Flute</part-name><part-abbreviation>Fl.</part-abbreviation></score-part>
</part-list>
<part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef><transpose><diatonic>0</diatonic><chromatic>0</chromatic><octave-change>1</octave-change></transpose></attributes>${n('B', 4)}${n('B', 4)}${n('B', 4)}${n('B', 4)}</measure>
<measure number="2"><attributes><transpose><diatonic>0</diatonic><chromatic>0</chromatic><octave-change>0</octave-change></transpose></attributes><direction><direction-type><words>Flute</words></direction-type></direction>${n('B', 4)}${n('B', 4)}${n('B', 4)}${n('B', 4)}</measure>
<measure number="3"><attributes><transpose><diatonic>0</diatonic><chromatic>0</chromatic><octave-change>1</octave-change></transpose></attributes>${n('B', 4)}${n('B', 4)}${n('B', 4)}${n('B', 4)}</measure></part>
<part id="P2"><measure number="1"><attributes><divisions>1</divisions><key><fifths>3</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef><transpose><diatonic>-5</diatonic><chromatic>-9</chromatic></transpose></attributes>${n('A', 4, 4)}</measure><measure number="2"><direction><direction-type><words>espressivo</words></direction-type></direction>${n('A', 4, 4)}</measure><measure number="3">${n('A', 4, 4)}</measure></part>
<part id="P3"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${n('C', 5, 4)}</measure><measure number="2">${n('C', 5, 4)}</measure><measure number="3">${n('C', 5, 4)}</measure></part>
</score-partwise>`;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 800 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = await p.evaluate(async (xml) => {
    const s = sanitizeSong(JSON.parse(JSON.stringify(MusicXMLImport.parse(xml))));
    const [pc, sx, fl] = s.tracks;
    const out = { 楽器: s.tracks.map((t) => t.inst), 略称: s.tracks.map((t) => t.short || ''), 持ちかえ: pc.instChg, サックスの持ちかえ: sx.instChg || null, 鳴る高さ: pc.notes.map((n) => n.p).filter((v, i) => i % 4 === 0), orch: !!(s.score && s.score.orch) };
    song = s; cur = 0; version++;
    scoreSettings().orch = true;
    const o = scoreOpts(s.tracks.map((t) => t.id), true);
    out.transpose = o.parts[0].transpose; out.transChg = o.parts[0].transChg;
    out.名前 = o.parts.map((q) => q.short);
    setView('score'); await new Promise((q) => setTimeout(q, 600));
    // 書かれた高さ：どの小節も「シ」（第3線）＝同じ高さに見える
    const ys = [...document.querySelectorAll('#scoreEditView svg [data-pi="0"][data-p]')].map((e) => +e.dataset.p);
    out.おすと鳴る高さ = [...new Set(ys)];
    out.音色 = [0, 192, 384].map((t) => instAt(song.tracks[0], t));
    return out;
  }, XML);
  const ok = {};
  ok['略称（Picc.・A. Sax. 1・Fl.）を読む'] = r.略称.join('|') === 'Picc.|A. Sax. 1|Fl.' && r.名前.slice().sort().join('|') === 'A. Sax. 1|Fl.|Picc.';
  ok['ピッコロ→フルート→ピッコロの持ちかえを作る'] = JSON.stringify((r.持ちかえ || []).map((c) => [c.t, c.inst])) === '[[192,"flute"],[384,"piccolo"]]';
  ok['鳴る高さ：ピッコロは1オクターブ上（83）、フルートの間は書いたとおり（71）'] = r.鳴る高さ.join() === '83,71,83';
  ok['楽譜：持ちかえ中はフルートの移調で書く（1オクターブ分のちがい）'] = r.transpose === -12 && JSON.stringify(r.transChg) === '[{"t":192,"d":12},{"t":384,"d":0}]';
  ok['音色：持ちかえ中はフルート'] = r.音色.join() === 'piccolo,flute,piccolo';
  ok['関係ない文字（espressivo）では持ちかえない'] = r.サックスの持ちかえ === null && r.楽器[1] === 'sax';
  ok['エラーなし'] = errs.length === 0;
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs);
  await b.close();
})();
