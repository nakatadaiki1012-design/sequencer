// 打楽器トラック：打音の長さ・タイ・ロール（斜線）・アクセントの種類・連符を、MusicXML から読んで楽譜に書ける／再生でロールになる／古いファイルは今までどおり
const { chromium } = require('playwright');
const un = (dur, type, extra = '', nots = '', tm = '') => `<note><unpitched><display-step>F</display-step><display-octave>4</display-octave></unpitched><duration>${dur}</duration><instrument id="P1-I36"/><voice>1</voice><type>${type}</type>${tm}${extra}${nots ? `<notations>${nots}</notations>` : ''}</note>`;
const XML = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>3rd Percussion</part-name><score-instrument id="P1-I36"><instrument-name>Bass Drum</instrument-name></score-instrument><midi-instrument id="P1-I36"><midi-channel>10</midi-channel><midi-unpitched>37</midi-unpitched></midi-instrument></score-part></part-list><part id="P1">
<measure number="1"><attributes><divisions>4</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>percussion</sign></clef></attributes>
${un(16, 'whole', '<tie type="start"/>', '<tied type="start"/>')}</measure>
<measure number="2">${un(16, 'whole', '<tie type="stop"/>', '<tied type="stop"/>')}</measure>
<measure number="3">${un(12, 'half', '<dot/>', '<ornaments><tremolo type="single">3</tremolo></ornaments>')}${un(4, 'quarter', '', '<articulations><strong-accent/></articulations>')}</measure>
<measure number="4">${un(2, 'eighth')}<note><rest/><duration>2</duration><voice>1</voice><type>eighth</type></note>${un(4, 'quarter', '', '<articulations><accent/></articulations>')}${un(8, 'half')}</measure>
</part></score-partwise>`;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 800 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = await p.evaluate(async (xml) => {
    const s0 = MusicXMLImport.parse(xml);
    const s = sanitizeSong(JSON.parse(JSON.stringify(s0)));
    const tr = s.tracks[0]; const id = Object.keys(tr.grid)[0];
    const out = { 種類: tr.type, id, grid: tr.grid[id], gx: tr.gx && tr.gx[id] };
    song = s; cur = 0;
    const o = scoreOpts([tr.id], true);
    out.音符 = o.parts[0].notes.sort((a, c) => a.s - c.s).map((n) => n.s + ':' + n.l + ':' + (n.art || []).join('+'));
    const pn = o.parts[0].notes.map((n) => ({ ...n, p: 60 }));
    out.書く = Notation.buildEvents(pn, 4, 192, 48, [4, 4]).map((bar) => bar.map((e) => (e.rest ? 'r' : 'n') + e.base + (e.dot ? '.' : '') + (e.tie ? '~' : '')).join(' '));
    // 古い形（gx なし）は前と同じ
    const old = sanitizeSong({ ...JSON.parse(JSON.stringify(s)), tracks: [{ ...JSON.parse(JSON.stringify(tr)), gx: undefined }] });
    song = old; out.古い = scoreOpts([old.tracks[0].id], true).parts[0].notes.sort((a, c) => a.s - c.s).map((n) => n.s + ':' + n.l + ':' + (n.art || []).join('+'));
    out.古いにgxなし = !('gx' in old.tracks[0]);
    // こわれた gx は捨てる
    const bad = sanitizeSong({ ...JSON.parse(JSON.stringify(s)), tracks: [{ ...JSON.parse(JSON.stringify(tr)), gx: { [id]: { 0: { l: 'x', trem: 9, art: ['zzz'] }, 9999: { l: 48 } }, nope: { 0: { l: 4 } } } }] });
    out.こわれたgx = JSON.stringify(bad.tracks[0].gx || null);
    // 再生：ロールの打音は、細かい連打（大太鼓）になる
    song = s; setView('score'); await new Promise((q) => setTimeout(q, 500));
    out.斜線 = document.querySelectorAll('#scoreEditView svg [data-trem], #scoreEditView svg .trem').length;
    out.svg長さ = document.querySelector('#scoreEditView svg').innerHTML.length;
    return out;
  }, XML);
  const evs = await p.evaluate(() => { try { const E = buildEvents ? null : null; } catch (e) {} const f = typeof songEvents === 'function' ? songEvents : null; return f ? 'has' : 'none'; });
  await p.evaluate(() => { const sv = document.querySelector('#scoreEditView svg'); const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;width:1200px;height:800px;background:#fff;z-index:2147483647;overflow:hidden'; d.innerHTML = sv.outerHTML; document.documentElement.appendChild(d); document.body.style.display = 'none'; });
  await p.screenshot({ path: (process.env.OUT || '/tmp/') + 'drumlen.png', clip: { x: 0, y: 0, width: 1200, height: 260 } });
  const ok = {};
  ok['大太鼓の打音は4つ＋…（タイは打ち直さない）'] = Object.keys(r.grid).join(',') === '0,384,528,576,624,672';
  ok['全音符＋タイ：長さ2小節ぶん'] = r.gx && r.gx[0] && r.gx[0].l === 384 && r.書く[0] === 'n192~' && r.書く[1] === 'n192';
  ok['ロール：付点2分音符に斜線（trem）'] = r.gx[384] && r.gx[384].trem === 3 && r.gx[384].l === 144 && r.書く[2].startsWith('n96.') && r.音符.some((x) => x === '384:144:trem');
  ok['マルカート（^）とアクセント（>）を区別'] = r.音符.includes('528:48:marc') && r.音符.includes('624:48:acc');
  ok['8分音符＋8分休符（長さをおぼえる）'] = r.書く[3] === 'n24 r24 n48 n96';
  ok['古いファイル（gx なし）は今までどおり'] = r.古いにgxなし && r.古い[0] === '0:48:' && r.古い.every((x) => !/trem|marc/.test(x));
  ok['こわれた追加情報は捨てる'] = r.こわれたgx === 'null';
  ok['エラーなし'] = errs.length === 0;
  console.log(JSON.stringify(r).slice(0, 1500)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs);
  await b.close();
})();
