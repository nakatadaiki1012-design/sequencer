// 足した楽器の音色：イングリッシュホルン（オーボエの録音を太く・やわらかく）、コントラバスクラリネット（ファゴットの低い録音を まるく こもった音に）、
// タムタム（ドラの録音を低く・長く）。楽器名からあてる。「Tam-t」と書いた所のドラは タムタムの音で
const { chromium } = require('playwright');
const fs = require('fs');
const PART = (id, nm) => `<score-part id="${id}"><part-name>${nm}</part-name></score-part>`;
const M = (id) => `<part id="${id}"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note></measure></part>`;
const names = ['English Horn', 'Cor anglais', 'E.H.', 'Contrabass Clarinet', 'Cb. Cl.', 'Bass Clarinet', 'Oboe', 'Horn in F'];
const XML = `<?xml version="1.0"?><score-partwise><part-list>${names.map((n, i) => PART('P' + i, n)).join('')}</part-list>${names.map((n, i) => M('P' + i)).join('')}</score-partwise>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const af = process.env.AFX && fs.existsSync(process.env.AFX) ? fs.readFileSync(process.env.AFX, 'utf8') : null;
  const r = await p.evaluate(async ([XML, af]) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const fft = (x) => { // 実数 → 大きさ（2のべき乗の長さ）
      const n = x.length, re = Float64Array.from(x), im = new Float64Array(n);
      for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
      for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len; for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) { const c = Math.cos(a * k), s = Math.sin(a * k), ur = re[i + k], ui = im[i + k], vr = re[i + k + len / 2] * c - im[i + k + len / 2] * s, vi = re[i + k + len / 2] * s + im[i + k + len / 2] * c; re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi; } }
      return Array.from({ length: n / 2 }, (_, i) => Math.hypot(re[i], im[i]));
    };
    const one = async (inst, midi) => {
      const sr = 44100, ctx = new OfflineAudioContext(1, sr * 2, sr);
      await Sound.Samples.load(inst, ctx, [midi]);
      Sound.playNote(ctx, ctx.destination, inst, midi, 0.05, 1.5, 0.8, true);
      const buf = await ctx.startRendering(), x = buf.getChannelData(0);
      const N = 16384, a = Math.round(0.35 * sr), seg = Array.from({ length: N }, (_, i) => x[a + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)));
      const m = fft(seg); let e = 0, c = 0, lo = 0, hi = 0, mid = 0;
      m.forEach((v, i) => { const f = i * sr / N, p = v * v; e += p; c += f * p; if (f < 300) lo += p; if (f > 2000) hi += p; if (f > 600) mid += p; });
      // 出だしのかたさ：はじめの 25ms の大きさ ÷ 0.3秒あとの大きさ
      const rms = (a0, n) => { let q = 0; for (let i = a0; i < a0 + n; i++) q += x[i] * x[i]; return Math.sqrt(q / n); };
      const att = rms(Math.round(0.05 * sr), Math.round(0.025 * sr)) / rms(Math.round(0.35 * sr), Math.round(0.1 * sr));
      return { cent: Math.round(c / e), lo: +(lo / e).toFixed(3), hi: +(hi / e).toFixed(4), mid: +(mid / e).toFixed(4), att: +att.toFixed(3), real: Sound.Samples.ready(inst) };
    };
    const sg = await MusicXMLImport.readFile(new TextEncoder().encode(XML).buffer, 'a.musicxml');
    const insts = sg.tracks.map((t) => t.inst);
    const ring = async (id) => { const sr = 44100, ctx = new OfflineAudioContext(1, sr * 9, sr); Sound.playDrum(ctx, ctx.destination, id, 0.02, 0.8, true); const x = (await ctx.startRendering()).getChannelData(0); const w = Math.round(0.05 * sr), e = []; for (let a = 0; a + w < x.length; a += w) { let q = 0; for (let i = a; i < a + w; i++) q += x[i] * x[i]; e.push(Math.sqrt(q / w)); } const pk = Math.max(...e), ip = e.indexOf(pk); let k = ip; while (k < e.length && e[k] > pk * 0.01) k++; let zc = 0; const a0 = Math.round(0.3 * sr), n0 = Math.round(0.5 * sr); for (let i = a0 + 1; i < a0 + n0; i++) if ((x[i - 1] < 0) !== (x[i] < 0)) zc++; return { len: +((k - ip) * 0.05).toFixed(2), zc: Math.round(zc / 2 / 0.5), pk: +pk.toFixed(3) }; };
    await Sound.Samples.loadDrums(new OfflineAudioContext(1, 100, 44100)).catch(() => {}); const realD = !!Sound.Samples.drumsReady();
    const gong = await ring('gong'), tt = await ring('tamtam');
    const ob = await one('oboe', 64), eh = await one('englishhorn', 64), ehLow = await one('englishhorn', 53);
    const bsn = await one('bassoon', 36), cbcl = await one('contrabassclarinet', 36), bcl = await one('bassclarinet', 40);
    let afr = null;
    if (af) {
      const s2 = await MusicXMLImport.readFile(new TextEncoder().encode(af).buffer, 'a.musicxml'); loadSong(sanitizeSong(JSON.parse(JSON.stringify(s2))));
      const eht = song.tracks.find((t) => /^English Horn/.test(t.name)), cb = song.tracks.find((t) => /^Contrabass Clarinet/.test(t.name));
      const ev = eventList().filter((e) => e.kind === 'drum' && (e.id === 'gong' || e.id === 'tamtam'));
      afr = { eh: [eht.inst, (eht.instChg || []).map((c) => c.inst)], cb: cb.inst, tt: ev.filter((e) => e.id === 'tamtam').length, gong: ev.filter((e) => e.id === 'gong').length };
    }
    return { realD, insts, gong, tt, ob, eh, ehLow, bsn, cbcl, bcl, afr };
  }, [XML, af]);
  const ok = {
    '楽器名：English Horn・Cor anglais・E.H. → イングリッシュホルン、Contrabass Clarinet・Cb. Cl. → コントラバスクラリネット（ほかは今までどおり）': JSON.stringify(r.insts) === JSON.stringify(['englishhorn', 'englishhorn', 'englishhorn', 'contrabassclarinet', 'contrabassclarinet', 'bassclarinet', 'oboe', 'horn']),
    'イングリッシュホルンは オーボエより やわらかい（高い音が少ない）・低い E3 も録音で鳴る': r.eh.cent < r.ob.cent && r.eh.hi < r.ob.hi && r.ehLow.real && r.ehLow.cent > 0,
    'コントラバスクラリネットは ファゴットより まるく こもった音': r.cbcl.real && r.cbcl.cent < r.bsn.cent && r.cbcl.hi < r.bsn.hi,
    'タムタムは ドラより低く、長く鳴る': r.tt.zc < r.gong.zc && r.tt.len > r.gong.len && r.tt.pk > 0.05,
    'アッフェローチェ：English Horn の段は イングリッシュホルン（とちゅうで オーボエに持ちかえ）、Contrabass Clarinet の段は コントラバスクラリネット': !r.afr || (r.afr.eh[0] === 'englishhorn' && r.afr.eh[1].includes('oboe') && r.afr.cb === 'contrabassclarinet'),
    'アッフェローチェ：「Tam-t」の所のドラは タムタムの音で': !r.afr || (r.afr.tt > 0 && r.afr.gong === 0),
    '録音で鳴らしてくらべた': r.realD === true,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
