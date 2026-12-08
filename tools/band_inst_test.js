// 吹奏楽の楽器（バスクラ・サックス3種・ユーフォニアムなど）：一覧にある／音が出る／略称・移調・音域がある／MusicXML のパート名からえらべる
const { chromium } = require('playwright');
const part = (id, name, prog) => `<score-part id="${id}"><part-name>${name}</part-name>${prog != null ? `<midi-instrument id="${id}-I1"><midi-channel>1</midi-channel><midi-program>${prog}</midi-program></midi-instrument>` : ''}</score-part>`;
const NAMES = [['Bass Clarinet', 72, 'bassclarinet'], ['Tenor Sax', 67, 'tenorsax'], ['Baritone Sax', 68, 'barisax'], ['Soprano Saxophone', 65, 'sopsax'], ['Alto Sax 1', 66, 'sax'], ['Euphonium', 59, 'euphonium'], ['String Bass', 44, 'contrabass'], ['Clarinet in Bb 1', 72, 'clarinet'], ['Alto Clarinet', 72, 'altoclarinet'], ['Contrabassoon', 71, 'contrabassoon'], ['Cornet 1', 57, 'cornet'], ['Flugelhorn', 57, 'flugelhorn'], ['Tuba', 59, 'tuba'], ['Trumpet 1', 57, 'trumpet'], ['テナーサックス', null, 'tenorsax'], ['Bassoon', 71, 'bassoon']];
const XML = `<?xml version="1.0"?><score-partwise version="3.1"><part-list>${NAMES.map((n, i) => part('P' + i, n[0], n[1])).join('')}</part-list>${NAMES.map((n, i) => `<part id="P${i}"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note></measure></part>`).join('')}</score-partwise>`;
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = await p.evaluate(async (xml) => {
    const NEW = ['sopsax', 'tenorsax', 'barisax', 'altoclarinet', 'bassclarinet', 'contrabassoon', 'euphonium', 'cornet', 'flugelhorn'];
    const out = { 一覧: NEW.every((k) => Sound.INSTRUMENTS[k] && Sound.GM[k] != null && Sound.INST_CAT[k]), 表: NEW.every((k) => ORCH[k] && ORCH[k][1] && INST_RANGE[k] && ORCH_INST.includes(k)), 略称: NEW.map((k) => ORCH[k][1]).join(' '), 移調: NEW.map((k) => ORCH[k][2] || 0).join(' '), 絵: NEW.every((k) => InstIcons.has(k)) };
    const s = MusicXMLImport.parse(xml);
    out.読みこみ = s.tracks.map((t) => t.inst);
    // 音が出る（本物の録音・電子音のどちらでも）
    const SR = 44100; const c0 = new OfflineAudioContext(1, 1, SR); out.音 = {};
    for (const k of NEW) {
      await Sound.Samples.load(k, c0).catch(() => {});
      const mid = Math.round((INST_RANGE[k][2] + INST_RANGE[k][3]) / 2);
      const lv = async (real) => { const ctx = new OfflineAudioContext(1, SR, SR); const g = ctx.createGain(); g.connect(ctx.destination); Sound.playNote(ctx, g, k, mid, 0.05, 0.6, 0.8, real); const x = (await ctx.startRendering()).getChannelData(0); let q = 0; for (let i = 0; i < x.length; i++) q += x[i] * x[i]; return +Math.sqrt(q / x.length).toFixed(3); };
      out.音[k] = [Sound.Samples.has(k), Sound.Samples.ready(k), await lv(true), await lv(false), Sound.isSustain(k)];
    }
    // 古い曲：sax は今までどおり
    out.sax = [Sound.INSTRUMENTS.sax, ORCH.sax[1], ORCH.sax[2]];
    return out;
  }, XML);
  const ok = {};
  ok['9つの楽器が一覧にある（名前・GM・なかま・絵）'] = r.一覧 && r.絵;
  ok['略称・移調・音域・スコアの並び順がある'] = r.表 && r.略称 === 'S.Sax. T.Sax. B.Sax. A.Cl. B.Cl. C.Fg. Euph. Cor. Flg.' && r.移調 === '2 14 21 9 14 12 0 2 2';
  ok['音が出る（録音・電子音）・のばす楽器としてあつかう'] = Object.values(r.音).every((v) => v[0] && v[1] && v[2] > 0.01 && v[3] > 0.005 && v[4]);
  ok['パート名から正しい楽器をえらぶ'] = r.読みこみ.join() === NAMES.map((n) => n[2]).join();
  ok['アルトサックス（sax）は今までどおり'] = r.sax[1] === 'A.Sax.' && r.sax[2] === 9;
  ok['エラーなし'] = errs.length === 0;
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs);
  await b.close();
})();
