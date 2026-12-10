// 読みこんだ楽譜の音符の分け方（裏拍の4分音符・タイ）を、原譜のとおりに書く。手で入れた音・動かした音は今までどおり分ける
const { chromium } = require('playwright');
const fs = require('fs');
const N = (ty, st, extra = '', dur = ty === 'quarter' ? 2 : 1) => `<note>${st ? `<pitch><step>${st}</step><octave>4</octave></pitch>` : '<rest/>'}<duration>${dur}</duration>${extra.includes('tie') ? extra.match(/<tie[^>]*>/g).join('') : ''}<voice>1</voice><type>${ty}</type>${extra.includes('tied') ? `<notations>${extra.match(/<tied[^>]*>/g).join('')}</notations>` : ''}</note>`;
const XML = `<?xml version="1.0"?><score-partwise><part-list><score-part id="C"><part-name>Clarinet</part-name></score-part></part-list>
<part id="C"><measure number="1"><attributes><divisions>2</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
${N('eighth', '')}${N('quarter', 'A')}${N('quarter', 'A')}${N('quarter', 'A')}${N('eighth', 'A', '<tie type="start"/><tied type="start"/>')}</measure>
<measure number="2">${N('eighth', 'A', '<tie type="stop"/><tied type="stop"/>')}${N('quarter', 'A')}${N('quarter', 'A')}${N('quarter', 'A')}${N('eighth', 'A')}</measure></part></score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const af = process.env.AFX && fs.existsSync(process.env.AFX) ? fs.readFileSync(process.env.AFX, 'utf8') : null;
  const r = await p.evaluate(async ([XML, af]) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const P = new DOMParser();
    const exp = () => { const o = scoreOpts(song.tracks.map((t) => t.id), true); o.chords = o.chordObjs; return Notation.musicXML(o); };
    const shape = (x) => [...P.parseFromString(x, 'application/xml').querySelectorAll('part')[0].querySelectorAll('note')].map((n) => (n.querySelector('rest') ? 'r' : '') + ((n.querySelector('type') || {}).textContent || '').slice(0, 3) + [...n.querySelectorAll('tie')].map((t) => (t.getAttribute('type') === 'start' ? '~' : '')).join(''));
    const load = async (x) => { const sg = await MusicXMLImport.readFile(new TextEncoder().encode(x).buffer, 'a.musicxml'); loadSong(sanitizeSong(JSON.parse(JSON.stringify(sg)))); };
    await load(XML);
    const got = shape(exp());
    const saved = song.tracks[0].notes.map((n) => n.wl || null);
    // 音を動かすと（はじまりが変わる）、原譜の分け方は使わない（保存しなおすと消える）
    const n0 = song.tracks[0].notes[0]; n0.s += 6; n0.l -= 6; version++;
    const san = sanitizeSong(JSON.parse(JSON.stringify(song))).tracks[0].notes[0].wl;
    // 手で入れた同じ音：今までどおり（裏拍の4分音符は 8分＋8分のタイ）
    loadSong({ v: 2, title: 't', bpm: 120, bars: 1, key: 0, meter: [4, 4], tracks: [{ id: 'm', type: 'melody', inst: 'clarinet', notes: [{ s: 24, l: 48, p: 69 }, { s: 72, l: 48, p: 69 }, { s: 120, l: 48, p: 69 }, { s: 168, l: 24, p: 69 }] }] });
    const plain = shape(exp());
    let afr = null;
    if (af) {
      const ties = (x) => P.parseFromString(x, 'application/xml').querySelectorAll('tie[type="start"]').length;
      await load(af);
      const x2 = exp();
      const ci = song.tracks.findIndex((t) => /1st Clarinet/.test(t.name));
      const cl = [...P.parseFromString(x2, 'application/xml').querySelectorAll('part')[ci].querySelectorAll('measure')].slice(5, 9).map((m) => [...m.querySelectorAll('note')].map((n) => (n.querySelector('type') || {}).textContent.slice(0, 3)).join(' '));
      afr = { orig: ties(af), now: ties(x2), cl, withWl: song.tracks.reduce((a, t) => a + (t.notes || []).filter((n) => n.wl).length, 0), notes: song.tracks.reduce((a, t) => a + (t.notes || []).length, 0), size: JSON.stringify(song).length };
    }
    return { got, saved, san, plain, afr };
  }, [XML, af]);
  const ok = {
    '裏拍の4分音符は4分音符のまま、小節をまたぐ所だけタイ': JSON.stringify(r.got) === JSON.stringify(['reig', 'qua', 'qua', 'qua', 'eig~', 'eig', 'qua', 'qua', 'qua', 'eig']),
    '保存：分けて書く音・拍の頭にない音だけ [はじまり, 長さ…]': JSON.stringify(r.saved) === JSON.stringify([[24, 48], [72, 48], [120, 48], [168, 24, 24], [216, 48], [264, 48], [312, 48], null]),
    '音を動かすと、原譜の分け方は消える': r.san === undefined,
    '手で入れた音は今までどおり（8分＋8分のタイ）': r.plain.filter((x) => x === 'eig~').length === 3,
    'アッフェローチェ：クラリネットの6〜9小節目が 8分休符・4分・4分・4分・8分': !r.afr || r.afr.cl.every((s, i) => s === (i ? 'eig qua qua qua eig' : 'eig qua qua qua eig')),
    'アッフェローチェ：タイの数が原譜に近づく': !r.afr || r.afr.now <= r.afr.orig * 1.15,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
