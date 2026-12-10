// グリッサンド：管楽器・弦楽器・ティンパニは、1つの音のまま高さがなめらかにすべる。鍵盤・ハープ・鉄琴は今までどおり半音ずつ。波線のグリッサンドも同じ
const { chromium } = require('playwright');
const XML = (lt) => `<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"><part-name>Trombone</part-name></score-part></part-list><part id="P1">
<measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>F</sign><line>4</line></clef></attributes>
<note><pitch><step>C</step><octave>3</octave></pitch><duration>2</duration><voice>1</voice><type>half</type><notations><glissando type="start" line-type="${lt}"/></notations></note>
<note><pitch><step>G</step><octave>3</octave></pitch><duration>2</duration><voice>1</voice><type>half</type><notations><glissando type="stop" line-type="${lt}"/></notations></note></measure></part></score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate(async ([xw, xs]) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    // ♩=60：2分音符（2秒）の C4 → G4（7半音上）
    const mk = (inst, a = 60, z = 67) => ({ v: 2, title: 't', bpm: 60, bars: 1, key: 0, meter: [4, 4], tracks: [{ id: 'g', type: 'melody', inst, notes: [{ s: 0, l: 96, p: a, art: ['gliss'] }, { s: 96, l: 96, p: z }] }] });
    const evs = (inst) => { loadSong(mk(inst)); return eventList().filter((e) => e.tr && e.t < 96).map((e) => ({ p: e.p, gl: e.gl || 0 })); };
    const E = Object.fromEntries(['trombone', 'violin', 'timpani', 'flute', 'piano', 'harp', 'marimba'].map((i) => [i, evs(i)]));
    // 音の高さを 20ms ごとに調べる（自己相関）
    const track = async (inst, a, z) => {
      loadSong(mk(inst, a, z)); const buf = await renderSong(null, { range: [0, 96] }); const x = buf.getChannelData(0), sr = buf.sampleRate;
      const W = 2048, out = [];
      for (let t0 = 1.05; t0 < 1.9; t0 += 0.02) {
        const i0 = Math.round(t0 * sr); let best = 0, bl = 0;
        for (let lag = Math.round(sr / 1100); lag < Math.round(sr / 70); lag++) { let c = 0, e1 = 0, e2 = 0; for (let i = 0; i < W; i += 2) { c += x[i0 + i] * x[i0 + i + lag]; e1 += x[i0 + i] ** 2; e2 += x[i0 + i + lag] ** 2; } const v = c / Math.sqrt(e1 * e2 + 1e-12); if (v > best) { best = v; bl = lag; } }
        // となりの値で なめらかに（放物線）
        const ac = (lag) => { let c = 0, e1 = 0, e2 = 0; for (let i = 0; i < W; i += 2) { c += x[i0 + i] * x[i0 + i + lag]; e1 += x[i0 + i] ** 2; e2 += x[i0 + i + lag] ** 2; } return c / Math.sqrt(e1 * e2 + 1e-12); };
        const y0 = ac(bl - 1), y1 = best, y2 = ac(bl + 1), dl = (y0 - y2) / (2 * (y0 - 2 * y1 + y2) || 1);
        out.push(+(69 + 12 * Math.log2(sr / (bl + dl) / 440)).toFixed(2));
      }
      return out;
    };
    const tb = await track('trombone', 48, 55);
    const xmlArt = [xw, xs].map((x) => { const s = sanitizeSong(JSON.parse(JSON.stringify(MusicXMLImport.parse(x)))); return (s.tracks[0].notes[0].art || []).includes('gliss'); });
    return { E, tb, xmlArt };
  }, [XML('wavy'), XML('solid')]);
  const offSemi = (a) => a.filter((m) => Math.abs(m - Math.round(m)) > 0.15).length / a.length;
  const tb = r.tb;
  const ok = {
    '管楽器・弦楽器・ティンパニ：1つの音で すべる（7半音上へ）': ['trombone', 'violin', 'timpani', 'flute'].every((i) => r.E[i].length === 1 && r.E[i][0].gl === 7),
    '鍵盤・ハープ・マリンバ：今までどおり半音ずつ': ['piano', 'harp', 'marimba'].every((i) => r.E[i].length >= 7 && r.E[i].every((e) => !e.gl)),
    'トロンボーン：高さが C から G へ だんだん上がる': tb[0] < 48.6 && tb[tb.length - 1] > 54 && tb.every((m, i) => i === 0 || m >= tb[i - 1] - 0.15),
    'トロンボーン：とちゅうは半音と半音のあいだの高さも通る（なめらか）': offSemi(tb.slice(3, -3)) > 0.5,
    'トロンボーン：とびがない（20ミリ秒ごとの変化が 0.3半音より小さい）': tb.every((m, i) => i === 0 || Math.abs(m - tb[i - 1]) < 0.3),
    '波線のグリッサンド（line-type="wavy"）も読む': r.xmlArt[0] && r.xmlArt[1],
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify({ E: Object.fromEntries(Object.entries(r.E).map(([k, v]) => [k, v.length])), tb, xmlArt: r.xmlArt })); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
