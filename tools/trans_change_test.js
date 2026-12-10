// とちゅうで移調が変わる持ちかえ：イングリッシュホルン → オーボエ、クラリネット in B♭ → in A（同じ楽器で移調だけ変わる）。
// 持ちかえた所から、その楽器の移調・調号で書く（鳴る音はそのまま）。書き出しも同じ
const { chromium } = require('playwright');
const fs = require('fs');
const N = (st, oc) => `<note><pitch><step>${st}</step><octave>${oc}</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note>`;
const XML = `<?xml version="1.0"?><score-partwise><part-list><score-part id="C"><part-name>Clarinet in Bb</part-name></score-part></part-list>
<part id="C"><measure number="1"><attributes><divisions>1</divisions><key><fifths>2</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef><transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose></attributes>${N('D', 5)}</measure>
<measure number="2">${N('E', 5)}</measure>
<measure number="3"><attributes><key><fifths>3</fifths></key><transpose><diatonic>-2</diatonic><chromatic>-3</chromatic></transpose></attributes>${N('A', 4)}</measure>
<measure number="4">${N('B', 4)}</measure></part></score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const af = process.env.AFX && fs.existsSync(process.env.AFX) ? fs.readFileSync(process.env.AFX, 'utf8') : null;
  const r = await p.evaluate(async ([XML, af]) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const P = new DOMParser();
    const exp = (ids) => { const o = scoreOpts(ids || song.tracks.map((t) => t.id), true); o.chords = o.chordObjs; return Notation.musicXML(o); };
    const load = async (x) => { const sg = await MusicXMLImport.readFile(new TextEncoder().encode(x).buffer, 'a.musicxml'); loadSong(sanitizeSong(JSON.parse(JSON.stringify(sg)))); };
    const bars = (x, pi = 0) => [...P.parseFromString(x, 'application/xml').querySelectorAll('part')[pi].querySelectorAll('measure')].map((m) => ({ k: (m.querySelector('key fifths') || {}).textContent, t: (m.querySelector('transpose chromatic') || {}).textContent, n: [...m.querySelectorAll('note pitch')].map((q) => q.querySelector('step').textContent + ((q.querySelector('alter') || {}).textContent || '') + q.querySelector('octave').textContent).join(' ') }));
    await load(XML);
    const tr = song.tracks[0];
    const sounding = tr.notes.map((n) => n.p);
    const chg = JSON.stringify(tr.instChg);
    const out = bars(exp());
    await load(exp());
    const back = { p: song.tracks[0].notes.map((n) => n.p), chg: JSON.stringify(song.tracks[0].instChg) };
    const bad = sanitizeSong({ v: 2, title: 't', bpm: 120, bars: 2, meter: [4, 4], tracks: [{ id: 'm', type: 'melody', inst: 'clarinet', notes: [], instChg: [{ t: 192, inst: 'clarinet', tr: 99 }, { t: 384, inst: 'clarinet', tr: 3 }] }] }).tracks[0].instChg;
    let afr = null;
    if (af) {
      await load(af);
      const eh = song.tracks.find((t) => /^English Horn/.test(t.name));
      const oi = [...P.parseFromString(af, 'application/xml').querySelectorAll('part')].findIndex((q) => q.id === 'ob2');
      const A = bars(af, oi), B = bars(exp([eh.id]));
      let same = 0, tot = 0; const diff = [];
      A.forEach((m, i) => { if (!m.n) return; tot++; if (B[i] && B[i].n === m.n) same++; else if (diff.length < 5) diff.push([i + 1, m.n, B[i] && B[i].n]); });
      // 楽譜：50小節目より後の調号（♯の数）
      const o = scoreOpts([eh.id], true); const box = document.createElement('div'); box.innerHTML = Notation.render({ ...o, width: 1260, part: true });
      afr = { chg: JSON.stringify(eh.instChg), k1: B[0].k, k50: B[49].k, t50: B[49].t, same, tot, diff, ksig: box.querySelectorAll('.ksig').length };
    }
    return { sounding, chg, out, back, bad, afr };
  }, [XML, af]);
  const ok = {
    '鳴る音：C5・D5（in B♭）、F♯4・G♯4（in A）': JSON.stringify(r.sounding) === JSON.stringify([72, 74, 66, 68]),
    '同じ楽器で移調だけ変わる持ちかえが残る（tr＝3）': r.chg === '[{"t":384,"inst":"clarinet","q":1,"tr":3}]',
    '書き出し：3小節目から in A の書き方（調号 ♯3つ・書いた音 A4・B4）': r.out[0].k === '2' && r.out[0].n === 'D5' && r.out[1].n === 'E5' && r.out[2].k === '3' && r.out[2].t === '-3' && r.out[2].n === 'A4' && r.out[3].n === 'B4',
    '書き出して読みもどしても同じ': JSON.stringify(r.back.p) === JSON.stringify(r.sounding) && r.back.chg === r.chg,
    'へんな tr は消える': JSON.stringify(r.bad) === '[{"t":192,"inst":"clarinet"},{"t":384,"inst":"clarinet","tr":3}]',
    'アッフェローチェ：2nd Oboe は 1〜49小節目が in F（♯1つ）、50小節目から調号なし（実音）': !r.afr || (r.afr.k1 === '1' && r.afr.k50 === '0' && r.afr.t50 === '0'),
    'アッフェローチェ：2nd Oboe の書いた音が、原譜の MusicXML と 99% 以上の小節で同じ': !r.afr || r.afr.same / r.afr.tot >= 0.99,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
