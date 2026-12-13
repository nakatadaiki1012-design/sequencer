// トラック（パート）の名前を 20文字で切らない（40文字まで。せまい所は「…」で見た目だけ ちぢめる）
const { chromium } = require('playwright');
const fs = require('fs');
const N = `<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>`;
const A = `<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>`;
const NAMES = ['Bb Contrabass Clarinet', 'Eb Alto Saxophones 1/2', 'A'.repeat(50), 'Flute'];
const XML = `<?xml version="1.0"?><score-partwise><part-list>${NAMES.map((n, i) => `<score-part id="P${i}"><part-name>${n}</part-name></score-part>`).join('')}</part-list>${NAMES.map((n, i) => `<part id="P${i}"><measure number="1">${A}${N.repeat(4)}</measure></part>`).join('')}</score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const ar = process.env.ARX && fs.existsSync(process.env.ARX) ? fs.readFileSync(process.env.ARX, 'utf8') : null;
  const r = await p.evaluate(async ([XML, ar]) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const load = async (x) => { const sg = await MusicXMLImport.readFile(new TextEncoder().encode(x).buffer, 'a.musicxml'); loadSong(sanitizeSong(JSON.parse(JSON.stringify(sg)))); };
    const w0 = document.querySelector('.tracks').getBoundingClientRect().width;
    await load(XML);
    const o = { names: song.tracks.map((t) => t.name) };
    // 保存して開きなおしても同じ
    o.again = sanitizeSong(JSON.parse(JSON.stringify(song))).tracks.map((t) => t.name);
    // トラックのならび：はばは変わらず、長い名前は「…」
    const el = [...document.querySelectorAll('.tracks .tname')][0]; const cs = el && getComputedStyle(el);
    o.ui = el ? { w: document.querySelector('.tracks').getBoundingClientRect().width === w0, ell: cs.textOverflow === 'ellipsis' && cs.overflow === 'hidden' && cs.whiteSpace === 'nowrap', cut: el.scrollWidth > el.clientWidth, over: el.getBoundingClientRect().right <= document.querySelector('.tracks').getBoundingClientRect().right + 1 } : null;
    // 楽譜（フルスコア）の1段目には、名前がぜんぶ出る
    const S = scoreSettings(); S.orch = true;
    const svg = scoreSvg(song.tracks.map((t) => t.id));
    o.svg = [svg.includes('Bb Contrabass Clarinet'), svg.includes('Eb Alto Saxophones 1/2')];
    if (ar) { await load(ar); const S2 = scoreSettings(); S2.paper = 'b4'; const sv = scoreSvg(song.tracks.filter((t) => t.type === 'melody').map((t) => t.id)); o.ar = { names: song.tracks.map((t) => t.name).filter((n) => n.length > 20), svg: ['Bb Contrabass Clarinet', 'Eb Alto Saxophones 1/2', 'Eb Baritone Saxophone'].map((n) => sv.includes(n)) }; }
    return o;
  }, [XML, ar]);
  const ok = {};
  ok['22文字の名前（Bb Contrabass Clarinet・Eb Alto Saxophones 1/2）が、切れずに入る'] = r.names[0] === NAMES[0] && r.names[1] === NAMES[1];
  ok['50文字の名前は 40文字まで'] = r.names[2].length === 40;
  ok['みじかい名前は そのまま'] = r.names[3] === 'Flute';
  ok['保存して開きなおしても、名前は同じ'] = JSON.stringify(r.again) === JSON.stringify(r.names);
  ok['トラックのならび：はばは変わらない・長い名前は「…」でちぢめて、はみ出さない'] = !!r.ui && r.ui.w && r.ui.ell && r.ui.over;
  ok['楽譜の1段目に、名前がぜんぶ出る'] = r.svg.every(Boolean);
  if (r.ar) ok['アルセナール：1ページ目に「Bb Contrabass Clarinet」「Eb Alto Saxophones 1/2」「Eb Baritone Saxophone」がぜんぶ出る'] = r.ar.svg.every(Boolean) && r.ar.names.length === 3;
  ok['エラーなし'] = errs.length === 0;
  console.log(JSON.stringify({ r, ok, errs }, null, 1));
  await b.close();
})();
