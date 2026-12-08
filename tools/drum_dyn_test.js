// 打楽器トラックの強弱記号・クレッシェンド・文字：MusicXML から読める／楽譜に出る／再生の大きさが変わる／楽譜の上でつけられる
const { chromium } = require('playwright');
const un = (dur, type) => `<note><unpitched><display-step>C</display-step><display-octave>5</display-octave></unpitched><duration>${dur}</duration><voice>1</voice><type>${type}</type></note>`;
const dir = (inner) => `<direction placement="below"><direction-type>${inner}</direction-type></direction>`;
const XML = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Percussion</part-name><midi-instrument id="P1-I1"><midi-channel>10</midi-channel></midi-instrument></score-part></part-list><part id="P1">
<measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>percussion</sign></clef></attributes>
${dir('<dynamics><mp/></dynamics>')}${dir('<words>B. Dr.</words>')}${un(1, 'quarter')}${un(1, 'quarter')}${dir('<wedge type="crescendo" number="1"/>')}${un(1, 'quarter')}${un(1, 'quarter')}</measure>
<measure number="2">${dir('<wedge type="stop" number="1"/>')}${dir('<dynamics><ff/></dynamics>')}${un(1, 'quarter')}${un(1, 'quarter')}${un(1, 'quarter')}${un(1, 'quarter')}</measure>
</part></score-partwise>`;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 800 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = await p.evaluate(async (xml) => {
    const s = sanitizeSong(JSON.parse(JSON.stringify(MusicXMLImport.parse(xml))));
    const tr = s.tracks[0];
    const out = { 種類: tr.type, dyn: tr.dyn, hairpins: tr.hairpins, texts: tr.texts };
    song = s; cur = 0; version++;
    const pt = scoreOpts([tr.id], true).parts[0];
    out.楽譜へ = { dyn: (pt.dyn || []).length, hp: (pt.hairpins || []).length, tx: (pt.texts || []).length };
    out.大きさ = eventList().filter((e) => e.kind === 'drum').sort((a, c) => a.t - c.t).map((e) => +e.v.toFixed(2));
    setView('score'); await new Promise((q) => setTimeout(q, 500));
    const svg = document.querySelector('#scoreEditView svg').innerHTML;
    out.文字 = svg.includes('B. Dr.');
    // 楽譜の上でつける
    ui.sc.cursor = 192 + 96; ui.sc.sel = new Set(); scDynamic('p'); await new Promise((q) => setTimeout(q, 300));
    out.つけた = (song.tracks[0].dyn || []).map((d) => d.t + ':' + d.v);
    // 強弱のない古い打楽器トラックは、前と同じ大きさ
    const old = JSON.parse(JSON.stringify(song)); delete old.tracks[0].dyn; delete old.tracks[0].hairpins; delete old.tracks[0].texts; song = sanitizeSong(old); version++;
    out.古い大きさ = [...new Set(eventList().filter((e) => e.kind === 'drum').map((e) => +e.v.toFixed(2)))];
    out.古いに足さない = !('dyn' in song.tracks[0]) && !('texts' in song.tracks[0]);
    return out;
  }, XML);
  const ok = {};
  ok['強弱（mp・ff）・クレッシェンド・文字を読める'] = (r.dyn || []).map((d) => d.v).join() === 'mp,ff' && (r.hairpins || []).length === 1 && (r.texts || [])[0].x === 'B. Dr.';
  ok['楽譜にわたす・文字が出る'] = r.楽譜へ.dyn === 2 && r.楽譜へ.hp === 1 && r.楽譜へ.tx === 1 && r.文字;
  ok['再生：mp は小さく、クレッシェンドでだんだん大きく、ff は大きく'] = r.大きさ[0] < 0.6 && r.大きさ[2] <= r.大きさ[3] && r.大きさ[3] < r.大きさ[4] && r.大きさ[4] > 0.75;
  ok['楽譜の上で、打楽器に強弱記号をつけられる'] = r.つけた.includes('288:p');
  ok['強弱のない打楽器トラックは前と同じ（0.6）・何も足さない'] = r.古い大きさ.join() === '0.6' && r.古いに足さない;
  ok['エラーなし'] = errs.length === 0;
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs);
  await b.close();
})();
