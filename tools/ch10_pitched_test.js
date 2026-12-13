// MIDI のチャンネル10 を、それだけで「打楽器」と決めない（パートが16より多い楽譜で、ふつうの楽器がチャンネル10になることがある）
const { chromium } = require('playwright');
const fs = require('fs');
const N = `<note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>`;
const U = `<note><unpitched><display-step>C</display-step><display-octave>5</display-octave></unpitched><duration>1</duration><voice>1</voice><type>quarter</type></note>`;
const A = (clef) => `<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef>${clef}</clef></attributes>`;
const G = '<sign>G</sign><line>2</line>', PC = '<sign>percussion</sign>';
const SP = (id, name, ch, prog) => `<score-part id="${id}"><part-name>${name}</part-name><score-instrument id="${id}-I"><instrument-name>${name}</instrument-name></score-instrument><midi-instrument id="${id}-I"><midi-channel>${ch}</midi-channel><midi-program>${prog}</midi-program></midi-instrument></score-part>`;
const P = (id, clef, body) => `<part id="${id}"><measure number="1">${A(clef)}${body}</measure></part>`;
const R = '<note><rest measure="yes"/><duration>4</duration></note>';
const XML = `<?xml version="1.0"?><score-partwise><part-list>${SP('A', 'Eb Alto Clarinet', 10, 72)}${SP('B', 'Snare Drum', 10, 1)}${SP('C', 'Drum Set', 10, 1)}${SP('D', 'Rhythm', 10, 1)}${SP('E', 'Tambourine', 10, 1)}${SP('F', 'Flute', 1, 74)}${SP('H', 'Extra', 10, 1)}</part-list>
${P('A', G, N.repeat(4))}${P('B', G, N.repeat(4))}${P('C', PC, N.repeat(4))}${P('D', G, U.repeat(4))}${P('E', G, R)}${P('F', G, N.repeat(4))}${P('H', G, R)}</score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  let af = process.env.ARX && fs.existsSync(process.env.ARX) ? fs.readFileSync(process.env.ARX, 'utf8') : null;
  // アルセナール：Alto Clarinet のチャンネルを 10 に書きかえる
  if (af) af = af.replace(/(<part-name>Eb Alto Clarinet<\/part-name>[\s\S]*?<midi-channel>)\d+(<\/midi-channel>)/, '$110$2');
  const r = await p.evaluate(async ([XML, af]) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const load = async (x) => { const sg = await MusicXMLImport.readFile(new TextEncoder().encode(x).buffer, 'a.musicxml'); loadSong(sanitizeSong(JSON.parse(JSON.stringify(sg)))); };
    await load(XML);
    const o = { t: song.tracks.map((t) => t.name + ':' + t.type + ':' + (t.inst || '')) };
    if (af) { await load(af); const t = song.tracks.find((x) => /Alto Clarinet/.test(x.name)); const sp = scoreOpts(song.tracks.map((x) => x.id), true).parts.find((q) => q.id === t.id);
      o.af = { type: t.type, inst: t.inst, trans: t.trans, notes: (t.notes || []).length, clef: sp && sp.clef, drums: song.tracks.filter((x) => x.type === 'drum').map((x) => x.name).join(',') }; }
    return o;
  }, [XML, af]);
  const ok = {};
  const T = Object.fromEntries(r.t.map((x) => { const [n, ty, inst] = x.split(':'); return [n, ty + ':' + inst]; }));
  ok['チャンネル10・高さのある音符だけ・ふつうの楽器名 → ふつうの楽器（アルトクラリネット）'] = T['Eb Alto Clarinet'] === 'melody:altoclarinet';
  ok['チャンネル10・名前が打楽器（Snare Drum）→ 打楽器（今までどおり）'] = /^drum:/.test(T['Snare Drum']);
  ok['音部記号が percussion → 打楽器（今までどおり）'] = /^drum:/.test(T['Drum Set']);
  ok['<unpitched> の音符 → 打楽器（今までどおり）'] = /^drum:/.test(T['Rhythm']);
  ok['チャンネル10・音符なし → 打楽器（今までどおり）'] = /^drum:/.test(T['Tambourine']) && /^drum:/.test(T['Extra']);
  ok['チャンネル1 のふつうの楽器は そのまま'] = T['Flute'] === 'melody:flute';
  if (af) ok['アルセナール：Alto Clarinet をチャンネル10 にしても、アルトクラリネット（ト音記号・音符 442こ）'] = r.af.type === 'melody' && r.af.inst === 'altoclarinet' && r.af.trans === 9 && r.af.notes === 442 && r.af.clef === 'treble' && r.af.drums === 'Cymbals / Bass Drum';
  ok['エラーなし'] = errs.length === 0;
  console.log(JSON.stringify({ r, ok, errs }, null, 1));
  await b.close();
})();
