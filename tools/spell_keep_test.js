// ♯・♭の書き方：読みこんだ MusicXML の書き方（D♭ なら D♭、C♯ なら C♯）のまま、楽譜・パート譜・書き出しに出す。
// 移調楽器も、移調の音程どおりに書く音の書き方を出す。高さを変えた音・今までの曲は、今までどおり調号から決める
const { chromium } = require('playwright');
const fs = require('fs');
const note = (st, al, oc, extra = '') => `<note><pitch><step>${st}</step>${al ? `<alter>${al}</alter>` : ''}<octave>${oc}</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type>${extra}</note>`;
const XML = `<?xml version="1.0"?><score-partwise><part-list><score-part id="F"><part-name>Flute</part-name></score-part><score-part id="C"><part-name>Clarinet in Bb</part-name></score-part></part-list>
<part id="F"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
${note('D', -1, 5)}${note('C', 1, 5)}${note('B', -2, 4)}${note('F', 2, 5)}</measure>
<measure number="2">${note('E', 1, 5)}${note('F', 0, 5)}${note('G', -1, 5)}${note('F', 1, 5)}</measure></part>
<part id="C"><measure number="1"><attributes><divisions>1</divisions><key><fifths>2</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef><transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose></attributes>
${note('E', -1, 5)}${note('D', 1, 5)}${note('A', 1, 4)}${note('B', -1, 4)}</measure><measure number="2">${note('E', -1, 5)}${note('D', 1, 5)}${note('A', 1, 4)}${note('B', -1, 4)}</measure></part></score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const af = process.env.AFX && fs.existsSync(process.env.AFX) ? fs.readFileSync(process.env.AFX, 'utf8') : null;
  const r = await p.evaluate(async ([XML, af]) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const P = new DOMParser();
    const spells = (x) => { const doc = P.parseFromString(x, 'application/xml'); return [...doc.querySelectorAll('part')].map((part) => [...part.querySelectorAll('note')].filter((n) => n.querySelector('pitch')).map((n) => { const pt = n.querySelector('pitch'); const al = +((pt.querySelector('alter') || {}).textContent || 0); return pt.querySelector('step').textContent + (al > 0 ? '#'.repeat(al) : 'b'.repeat(-al)); })); };
    const exp = () => { const o = scoreOpts(song.tracks.map((t) => t.id), true); o.chords = o.chordObjs; return Notation.musicXML(o); };
    const load = async (x) => { const sg = await MusicXMLImport.readFile(new TextEncoder().encode(x).buffer, 'a.musicxml'); loadSong(sanitizeSong(JSON.parse(JSON.stringify(sg)))); };
    await load(XML);
    const got = spells(exp());
    const saved = song.tracks[0].notes.slice(0, 4).map((n) => n.sa);
    // 高さを変えた音（D♭ → D）は、調号から決める（D のまま）。保存しなおしても高さのちがう書き方はのこらない
    song.tracks[0].notes[0].p += 1; version++;
    const moved = spells(exp())[0][0];
    const san = sanitizeSong(JSON.parse(JSON.stringify(song))).tracks[0].notes[0].sa;
    // 書き方のない曲（手で入れた音）は今までどおり：C♯／D♭ の音は、前と同じ書き方（つぎの音との音程で決める）
    loadSong({ v: 2, title: 't', bpm: 120, bars: 1, key: 0, meter: [4, 4], tracks: [{ id: 'm', type: 'melody', inst: 'flute', notes: [{ s: 0, l: 48, p: 73 }, { s: 48, l: 48, p: 70 }] }] });
    const plain = spells(exp())[0];
    let afr = null;
    if (af) {
      const A = spells(af);
      await load(af);
      const B = spells(exp());
      // 同じ小節・同じ高さの音で くらべる
      const byBar = (x) => { const doc = P.parseFromString(x, 'application/xml'); return [...doc.querySelectorAll('part')].map((part) => { const m = new Map(); part.querySelectorAll('measure').forEach((ms, mi) => ms.querySelectorAll('note').forEach((n) => { const pt = n.querySelector('pitch'); if (!pt || n.querySelector('grace')) return; const al = +((pt.querySelector('alter') || {}).textContent || 0); const st = pt.querySelector('step').textContent; const midi = (+pt.querySelector('octave').textContent + 1) * 12 + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[st] + al; const k = mi + ':' + midi; (m.get(k) || m.set(k, []).get(k)).push(st + al); })); return m; }); };
      const a = byBar(af), bb = byBar(exp()); let tot = 0, same = 0;
      a.forEach((m, i) => { for (const [k, list] of m) { const c = bb[i] && bb[i].get(k); if (!c) continue; for (const s of list) { tot++; if (c.includes(s)) same++; } } });
      const fi = song.tracks.findIndex((t) => /1st & 2nd Flute/.test(t.name));
      const fl7 = (() => { const doc = P.parseFromString(exp(), 'application/xml'); const part = doc.querySelectorAll('part')[fi]; const ms = part.querySelectorAll('measure')[6]; return [...ms.querySelectorAll('pitch')].map((pt) => pt.querySelector('step').textContent + ((pt.querySelector('alter') || {}).textContent || '')); })();
      afr = { tot, same, ratio: +(same / tot).toFixed(4), fl7 };
      setView('score'); await new Promise((q) => setTimeout(q, 2500));
    }
    return { got, saved, moved, san, plain, afr, A: af ? null : null };
  }, [XML, af]);
  if (af && process.env.OUT) await p.screenshot({ path: process.env.OUT + '/spell_score.png' });
  const ok = {
    'フルート：D♭・C♯・B𝄫・F𝄪・E♯・F・G♭・F♯ が そのまま': JSON.stringify(r.got[0]) === JSON.stringify(['Db', 'C#', 'Bbb', 'F##', 'E#', 'F', 'Gb', 'F#']),
    'クラリネット（B♭管）：書いた E♭・D♯・A♯・B♭ が そのまま（移調しても書き方がずれない）': JSON.stringify(r.got[1]) === JSON.stringify(['Eb', 'D#', 'A#', 'Bb', 'Eb', 'D#', 'A#', 'Bb']),
    '保存：[高さ, ♯・♭の数] で残る': JSON.stringify(r.saved) === JSON.stringify([[73, -1], [73, 1], [69, -2], [79, 2]]),
    '高さを変えた音は、調号から決める（書き方は消える）': r.moved === 'D' && r.san === undefined,
    '書き方のない曲は今までどおり': JSON.stringify(r.plain) === JSON.stringify(['Db', 'A#']),
    'アッフェローチェ：フルートの7小節目が D♭': !r.afr || r.afr.fl7.includes('D-1'),
    'アッフェローチェ：原譜の書き方と 99% 以上そろう': !r.afr || r.afr.ratio >= 0.99,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
