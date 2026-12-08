// レインスティック・リボンクラッシャー・鳴子：専用の合成音。MusicXML の名前からえらぶ
const { chromium } = require('playwright');
const si = (id, name) => `<score-instrument id="${id}"><instrument-name>${name}</instrument-name></score-instrument>`;
const un = (inst, step, oct) => `<note><unpitched><display-step>${step}</display-step><display-octave>${oct}</display-octave></unpitched><duration>1</duration><instrument id="${inst}"/><voice>1</voice><type>quarter</type></note>`;
const XML = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>5th Percussion</part-name>${si('I1', 'Rain Stick')}${si('I2', 'Ribbon Crasher')}${si('I3', 'Naruko')}${si('I4', '鳴子')}</score-part></part-list><part id="P1">
<measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>percussion</sign></clef></attributes>${un('I1', 'E', 5)}${un('I2', 'G', 5)}${un('I3', 'D', 5)}${un('I4', 'D', 5)}</measure></part></score-partwise>`;
const wd = (w) => `<direction placement="above"><direction-type><words>${w}</words></direction-type></direction>`;
const XML2 = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>1st Percussion</part-name>${si('I1', 'Crash Cymbals')}${si('I2', 'Shaker')}</score-part></part-list><part id="P1">
<measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>percussion</sign></clef></attributes>${un('I1', 'A', 5)}${wd('Ribbon Crasher (with Timp. Mallets)')}${un('I1', 'A', 5)}${un('I1', 'A', 5)}${un('I1', 'A', 5)}</measure>
<measure number="2">${un('I1', 'A', 5)}${un('I1', 'A', 5)}${un('I1', 'A', 5)}${un('I1', 'A', 5)}</measure>
<measure number="3"><note><rest/><duration>4</duration><voice>1</voice><type>whole</type></note></measure>
<measure number="4"><note><rest/><duration>4</duration><voice>1</voice><type>whole</type></note></measure>
<measure number="5">${un('I1', 'A', 5)}${wd('Rain stick ad lib')}${un('I2', 'E', 5)}${un('I1', 'A', 5)}${un('I2', 'E', 5)}</measure></part></score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 800 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  await p.evaluate((x) => { window.__x2 = x; }, XML2);
  const r = await p.evaluate(async (xml) => {
    const s = sanitizeSong(JSON.parse(JSON.stringify(MusicXMLImport.parse(xml)))); const tr = s.tracks[0];
    const out = { ids: Object.keys(tr.grid).sort(), kit: ['rainstick', 'ribbon', 'naruko'].every((k) => Sound.DRUMS[k] && Sound.KITS.some((kk) => kk.list.includes(k))) };
    const XML2 = window.__x2;
    const SR = 44100;
    out.音 = {};
    for (const k of ['rainstick', 'ribbon', 'naruko']) {
      const ctx = new OfflineAudioContext(1, SR * 3, SR); const g = ctx.createGain(); g.connect(ctx.destination);
      Sound.playDrum(ctx, g, k, 0.02, 0.8, true);
      const x = (await ctx.startRendering()).getChannelData(0);
      let pk = 0, zc = 0, last = 0, e = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > pk) pk = a; if (a > 0.003) last = i; if (i && (x[i] > 0) !== (x[i - 1] > 0)) zc++; e += x[i] * x[i]; }
      out.音[k] = { 大きさ: +pk.toFixed(3), 長さ: +(last / SR).toFixed(2), 高さ: Math.round(zc / 2 / Math.max(0.01, last / SR)) };
    }
    // 重さ：レインスティックを200回打っても、すぐに計算できる（部品は1回に2つだけ）
    const t0 = performance.now();
    const ctx = new OfflineAudioContext(1, SR * 12, SR); const g = ctx.createGain(); g.connect(ctx.destination);
    for (let i = 0; i < 200; i++) Sound.playDrum(ctx, g, ['rainstick', 'ribbon', 'naruko'][i % 3], i * 0.05, 0.6, true);
    await ctx.startRendering();
    out.ms = Math.round(performance.now() - t0);
    song = s; cur = 0; version++;
    const svg = Notation.render(scoreOpts([tr.id], true));
    out.楽譜 = svg.length > 1000;
    out.icon = ['rainstick', 'ribbon', 'naruko'].every((k) => InstIcons.drum(k) !== InstIcons.drum('nothing-here'));
    const s2 = sanitizeSong(JSON.parse(JSON.stringify(MusicXMLImport.parse(XML2)))).tracks[0].grid;
    out.文字 = Object.fromEntries(Object.entries(s2).map(([k, v]) => [k, Object.keys(v).map((x) => +x / 192 + 1).join(',')]));
    return out;
  }, XML);
  const ok = {
    '名前から：Rain Stick→rainstick、Ribbon Crasher→ribbon、Naruko・鳴子→naruko': r.ids.join() === 'naruko,rainstick,ribbon',
    'キット「吹奏楽の小物」にある': r.kit,
    '3つとも音が出る': Object.values(r.音).every((v) => v.大きさ > 0.05),
    'レインスティック：粒の音が2秒ほどつづく': r.音.rainstick.長さ > 1.5,
    'リボンクラッシャー：金属の高い音（3000Hz より上）で、1秒くらい': r.音.ribbon.高さ > 3000 && r.音.ribbon.長さ > 0.4 && r.音.ribbon.長さ < 1.3,
    '鳴子：木の音で、短い（0.3秒より短い）': r.音.naruko.長さ < 0.3 && r.音.naruko.高さ < 2500,
    '200回打っても重くない（2秒以内に計算できる）': r.ms < 2000,
    '楽譜に書ける・絵がある': r.楽譜 && r.icon,
    '音符の上の文字（Ribbon Crasher・Rain stick）のあとの音も、その楽器の音にする': r.文字.ribbon === '1.25,1.5,1.75,2,2.25,2.5,2.75' && r.文字.awase === '1,5,5.5' && r.文字.rainstick === '5.25,5.75',
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
