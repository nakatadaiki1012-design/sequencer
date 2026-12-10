// 奏法の文字を音に：ミュート（Cup・Straight・con sord.）は open／senza sord. まで、
// ビブラフォンの Motor On は Motor Off まで大きさが 1秒に5回ゆれる、with Mallets はシンバルの出だしがやわらかい
const { chromium } = require('playwright');
const XML = `<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"><part-name>Trumpet</part-name></score-part></part-list><part id="P1">
<measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
<direction placement="above"><direction-type><words>espr.</words></direction-type><sound><play><mute>cup</mute></play></sound></direction>
<note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note></measure>
<measure number="2"><note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type><notations><technical><other-technical>senza sord.</other-technical></technical></notations></note></measure>
</part></score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const r = await p.evaluate(async (XML) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const words = ['Cup mute', 'Straight mute', 'con sord.', 'mute', 'Harmon mute', 'open', 'senza sord.', 'Motor On', 'motor off', 'with Mallets', 'w/ soft mallets', 'with sticks', 'espr.', 'Solo', 'dolce', 'open hi-hat?'];
    const kinds = Object.fromEntries(words.map((w) => [w, techKind(w)]));
    const sr = 44100;
    const render = async (song0, a, z) => { loadSong(song0); const buf = await renderSong(null, { range: [a, z] }); return buf.getChannelData(0); };
    const spec = (x, from) => { // 2000Hz より上の割合（かんたんな高い音の量：となりとの差）
      let e = 0, dd = 0; const a = Math.round(from * sr), z = a + Math.round(0.5 * sr); for (let i = a; i < z; i++) { e += x[i] * x[i]; dd += (x[i] - x[i - 1]) ** 2; } return { db: +(10 * Math.log10(e / (z - a))).toFixed(1), br: +Math.sqrt(dd / e).toFixed(4) };
    };
    // トランペット：1小節目 文字、2小節目 open
    const tp = (tx) => ({ v: 2, title: 't', bpm: 120, bars: 2, key: 0, meter: [4, 4], tracks: [{ id: 'tp', type: 'melody', inst: 'trumpet', notes: [{ s: 0, l: 180, p: 72 }, { s: 192, l: 180, p: 72 }], texts: tx }] });
    const plain = await render(tp([]), 0, 384), cup = await render(tp([{ t: 0, x: 'Cup mute' }, { t: 192, x: 'open' }]), 0, 384), str = await render(tp([{ t: 0, x: 'Straight mute' }]), 0, 384);
    const T = { plain: [spec(plain, 0.4), spec(plain, 2.4)], cup: [spec(cup, 0.4), spec(cup, 2.4)], str: spec(str, 0.4) };
    // ビブラフォン：のばした音の大きさのゆれ
    const vib = (tx) => ({ v: 2, title: 't', bpm: 60, bars: 1, key: 0, meter: [4, 4], tracks: [{ id: 'v', type: 'melody', inst: 'vibraphone', notes: [{ s: 0, l: 192, p: 72 }], texts: tx }] });
    const wob = (x) => { // 10ms ごとの大きさ → ゆっくりの変化をのぞいて、2〜10Hz でいちばん強いゆれ
      const w = Math.round(0.01 * sr), env = []; for (let a = Math.round(0.3 * sr); a + w < Math.round(2.3 * sr); a += w) { let q = 0; for (let i = a; i < a + w; i++) q += x[i] * x[i]; env.push(Math.log(Math.sqrt(q / w) + 1e-9)); }
      const n = env.length, sm = env.map((_, i) => { let s = 0, c = 0; for (let j = Math.max(0, i - 25); j <= Math.min(n - 1, i + 25); j++) { s += env[j]; c++; } return s / c; }), dv = env.map((v, i) => v - sm[i]);
      let best = [0, 0]; for (let f = 2; f <= 10; f += 0.25) { let re = 0, im = 0; dv.forEach((v, i) => { re += v * Math.cos(2 * Math.PI * f * i * 0.01); im += v * Math.sin(2 * Math.PI * f * i * 0.01); }); const a = 2 * Math.hypot(re, im) / n; if (a > best[1]) best = [f, a]; }
      return { hz: best[0], depth: +best[1].toFixed(3) };
    };
    const V = { off: wob(await render(vib([]), 0, 192)), on: wob(await render(vib([{ t: 0, x: 'Motor On' }]), 0, 192)), onoff: wob(await render(vib([{ t: 0, x: 'Motor On' }, { t: 0, x: 'Motor Off' }]), 0, 192)) };
    // シンバル：出だし（はじめ 15ms）と そのあと（0.1〜0.2秒）の大きさの比
    const cym = (tx) => ({ v: 2, title: 't', bpm: 120, bars: 1, key: 0, meter: [4, 4], tracks: [{ id: 'c', type: 'drum', kit: 'drums', grid: { susCym: { 0: 1 } }, texts: tx }] });
    const att = (x) => { const r = (a, n) => { let q = 0; for (let i = a; i < a + n; i++) q += x[i] * x[i]; return Math.sqrt(q / n); }; let on = 0; while (on < x.length && Math.abs(x[on]) < 1e-4) on++; return +(r(on, Math.round(0.015 * sr)) / r(on + Math.round(0.1 * sr), Math.round(0.1 * sr))).toFixed(3); };
    const C = { stick: att(await render(cym([]), 0, 192)), mallet: att(await render(cym([{ t: 0, x: 'with Mallets' }]), 0, 192)) };
    // MusicXML：<play><mute>cup</mute> と <other-technical>senza sord.</other-technical>
    const s = sanitizeSong(JSON.parse(JSON.stringify(MusicXMLImport.parse(XML))));
    const xmlTech = s.tracks[0].techChg;
    // 文字を消すと、音ももとどおり
    loadSong(tp([{ t: 0, x: 'Cup mute' }])); const tk1 = eventList().filter((e) => e.tk).length; song.tracks[0].texts = []; version++; const tk2 = eventList().filter((e) => e.tk).length;
    const san = sanitizeSong({ ...tp([]), tracks: [{ ...tp([]).tracks[0], techChg: [{ t: 0, k: 'cup' }, { t: 5, k: 'nope' }, { t: -1, k: 'open' }] }] }).tracks[0].techChg;
    return { kinds, T, V, C, xmlTech, tk: [tk1, tk2], san };
  }, XML);
  const K = r.kinds;
  const ok = {
    '文字の読みとり（Cup・Straight・con sord.・Harmon・open・senza sord.・Motor On/Off・Mallets・sticks）': K['Cup mute'] === 'cup' && K['Straight mute'] === 'straight' && K['con sord.'] === 'mute' && K.mute === 'mute' && K['Harmon mute'] === 'harmon' && K.open === 'open' && K['senza sord.'] === 'open' && K['Motor On'] === 'motor' && K['motor off'] === 'motorOff' && K['with Mallets'] === 'mallet' && K['w/ soft mallets'] === 'mallet' && K['with sticks'] === 'stick',
    'ほかの言葉（espr.・Solo・dolce）は奏法にしない': K['espr.'] === null && K.Solo === null && K.dolce === null,
    'Cup mute：トランペットの高い音がへる（小さくもなる）': r.T.cup[0].br < r.T.plain[0].br * 0.8 && r.T.cup[0].db < r.T.plain[0].db - 3,
    'open で もとの音にもどる': Math.abs(r.T.cup[1].br - r.T.plain[1].br) < 0.002 && Math.abs(r.T.cup[1].db - r.T.plain[1].db) < 0.3,
    'Straight mute：小さく、Cup とちがう音（細く明るい）': r.T.str.db < r.T.plain[0].db - 3 && r.T.str.br > r.T.cup[0].br * 1.2,
    'Motor On：ビブラフォンの大きさが 4〜6Hz でゆれる': r.V.on.hz >= 4 && r.V.on.hz <= 6 && r.V.on.depth > 0.15,
    'モーターなし・Motor Off では、ゆれは録音のもとのまま（Motor On の半分より小さい）': r.V.off.depth < r.V.on.depth * 0.5 && r.V.onoff.depth === r.V.off.depth,
    'with Mallets：シンバルの出だしがやわらかい': r.C.mallet < r.C.stick * 0.6,
    'MusicXML の <play><mute> と <other-technical> を読む': JSON.stringify(r.xmlTech) === JSON.stringify([{ t: 0, k: 'cup' }, { t: 192, k: 'open' }]),
    '文字を消すと、奏法も消える': r.tk[0] > 0 && r.tk[1] === 0,
    '保存：へんな値は消す': JSON.stringify(r.san) === JSON.stringify([{ t: 0, k: 'cup' }]),
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
