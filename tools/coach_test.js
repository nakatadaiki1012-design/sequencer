// きみも作曲家：7ジャンルを、先生の言うとおりに進めて、曲ができるか
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1366, height: 820 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  const r = {};
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d && d.open) d.close(); });
  r['入口：メニュー・コマンド・「どんな曲をつくる？」の画面'] = await p.evaluate(() => { openStart(); const t = !!document.querySelector('#tplCoach'); document.querySelector('#tplCoach').click(); const dl = document.querySelector('#dlgCoach'); const n = dl.querySelectorAll('.cogenre').length; const res = `${!!document.getElementById('btnCoach').onclick} コマンド${cmdList().filter((c) => /きみも作曲家/.test(c.n)).length} スタート画面${t} → ジャンル${n}こ ひらく${dl.open}`; return res; });
  await p.waitForTimeout(150); await p.screenshot({ path: 'undefined/coach_genres.png' });
  await p.evaluate(() => document.querySelector('#dlgCoach').close());
  // 1歩ずつ進める道具：えらぶ歩は pick 番目、置く歩は「おまかせ」か「まね」、聞く歩は ▶
  const defs = () => p.evaluate(() => {
    window.walk = async (g, pick, log) => {
      coStart(g); const R = CO_RECIPES[g]; const seen = [];
      for (let guard = 0; guard < 40 && coach.on; guard++) {
        const s = coCur(); const st = { t: s.t, kind: s.kind, before: coDoneNow() };
        st.glow = [...document.querySelectorAll('.coachGlow')].map((e) => e.id || e.className.split(' ')[0]).join(',') + (document.querySelector('.copick.need') ? ',えらぶ所' : '');
        if (s.kind === 'pick') { const cards = document.querySelectorAll('.cocard'); cards[Math.min(pick, cards.length - 1)].click(); }
        else if (s.kind === 'play') { document.querySelector('#btnPlay').click(); await new Promise((res) => setTimeout(res, 120)); coTick(); stop(); }
        else if (s.kind === 'do') { await new Promise((res) => setTimeout(res, 30)); st.ptr = !!document.querySelector('#coPtr'); (document.querySelector('#coAct') || document.querySelector('#coHelp')).click(); st.stat = document.querySelector('#coStat').textContent; }
        st.after = coDoneNow(); st.next = !document.querySelector('#coNext').disabled; seen.push(st);
        if (s.kind === 'end') { const mo = document.querySelector('#coMore'); if (mo && window.goMore) { st.more = true; mo.click(); continue; } break; }
        document.querySelector('#coNext').click();
      }
      stop();
      return seen;
    };
    window.sum = () => song.tracks.map((t) => `${t.name}:${t.type === 'drum' ? Object.values(t.grid).reduce((a, g) => a + Object.keys(g).length, 0) : t.type === 'chord' ? t.chords.filter(Boolean).length + 'コード' : t.notes.length}`).join(' ');
  });
  await defs();
  for (const g of ['pops', 'classic', 'house', 'blues', 'rock', 'wafu', 'game', 'jazz', 'bossa', 'ambient', 'cinema', 'hiphop']) {
    const out = await p.evaluate(async (g2) => {
      const seen = await walk(g2, 0);
      const R = CO_RECIPES[g2];
      const stuck = seen.filter((s) => !s.after || !s.next).map((s) => s.t);
      const early = seen.filter((s) => (s.kind === 'do' || s.kind === 'play') && s.before).map((s) => s.t);
      const noglow = seen.filter((s) => s.kind !== 'tell' && s.kind !== 'end' && !s.glow).map((s) => s.t);
      const mel = coTr('mel') || coTr('lead'); const last = mel.notes.slice().sort((a, c) => a.s - c.s).pop();
      const buf = await renderSong(); const L = gbLoud(buf);
      return `${seen.length}歩（${seen.map((s) => s.kind[0]).join('')}） 止まった歩[${stuck}] 先に進めてしまう歩[${early}] 光らない歩[${noglow}] さいごは完成${seen[seen.length - 1].kind === 'end'} ｜ ${song.bars}小節 ♩${song.bpm} ${sum()} ｜ メロディのさいごの音 ${NAMES.doremi[0][last.p % 12]} ｜ 音量${L.db.toFixed(1)}dB 割れ${L.peak > 0}`;
    }, g);
    r[`${g}：言われたとおりに進める`] = out;
    await p.evaluate(() => { coRender(); }); await p.waitForTimeout(120);
    if (g === 'pops') await p.screenshot({ path: 'undefined/coach_end.png' });
    await p.evaluate(() => { if (coach.on) coClose(true); });
  }
  // レベル2まで通す
  await p.evaluate(() => { window.goMore = true; });
  for (const g of Object.keys(await p.evaluate(() => CO_RECIPES))) {
    r[`${g}：レベル2まで進める`] = await p.evaluate(async (g2) => {
      const seen = await walk(g2, 0); const k = seen.findIndex((x) => x.more); const two = seen.slice(k + 1);
      const stuck = seen.filter((x) => !x.after || !x.next).map((x) => x.t); const early = two.filter((x) => (x.kind === 'do' || x.kind === 'play') && x.before).map((x) => x.t);
      const buf = await renderSong(); const L = gbLoud(buf);
      const res = `レベル1 ${k + 1}歩 ＋ レベル2 ${two.length}歩（${two.map((x) => x.kind[0]).join('')}） 止まった歩[${stuck}] 先に進める歩[${early}] さいごは完成${seen[seen.length - 1].kind === 'end' && coach.lv === 2 && !document.querySelector('#coMore')} ｜ ${song.bars}小節 ${sum()} ｜ えらんだもの ${['sev', 'fill', 'endk', 'echo', 'pad', 'layer', 'build'].filter((x) => coach.d[x]).map((x) => x + '=' + coach.d[x]).join(' ')}${coach.d.harm ? ' harm=' + coach.d.harm.k : ''} ｜ 音量${L.db.toFixed(1)}dB 割れ${L.peak > 0}`;
      coClose(true); return res;
    }, g);
  }
  r['レベル2：えらび方を変えても、こわれない（12ジャンル×3通り）'] = await p.evaluate(async () => { let n = 0, bad = 0; const why = []; for (const g in CO_RECIPES) for (let k = 0; k < 3; k++) { const seen = await walk(g, k); n++; const ok = seen[seen.length - 1].kind === 'end' && coach.lv === 2 && !seen.some((x) => !x.next); if (!ok) { bad++; why.push(g + k); } const s2 = sanitizeSong(JSON.parse(JSON.stringify(song))); if (s2.tracks.length !== song.tracks.length || s2.bars !== song.bars) { bad++; why.push(g + k + 'san'); } coClose(true); } return `${n}通り わるい${bad} ${why}`; });
  r['レベル2のセオリー：ポップス（セブンス・フィル・ブリッジはGの音で止まる・サビがもどる・ハモリは3度下）'] = await p.evaluate(async () => {
    await walk('pops', 1); const ch = coTr('chord').chords.map((c) => chordName(c)).join(' '); const m = coTr('mel'), h = coTr('harm'), d = coTr('drum');
    const same = JSON.stringify(coBarNotes(m, 4, 7).map((n) => [n.s - barStart(4), n.p])) === JSON.stringify(coBarNotes(m, 12, 15).map((n) => [n.s - barStart(12), n.p]));
    const br = coBarNotes(m, 8, 11).pop(); const iv = coBarNotes(m, 12, 15).map((n, i) => n.p - h.notes[i].p);
    const fill = Object.keys(d.grid.snare).filter((t) => +t >= barStart(3) + 96 && +t < barStart(4)).length;
    const res = `${ch} ｜ サビが同じ${same} ブリッジのさいご ${NAMES.doremi[0][br.p % 12]} ハモリの音の差 ${[...new Set(iv)].join(',')}半音（3度＝3か4／6度＝8か9） 4小節目のスネアのフィル ${fill}こ`; coClose(true); return res;
  });
  r['レベル2のセオリー：ハウス（ビルドアップ・パッド・重ね）／ブルース（合いの手は休みの所だけ）／和風（同じふしを重ねる・だんだんゆっくり）／ゲーム（エコー）'] = await p.evaluate(async () => {
    await walk('house', 0); const d = coTr('drum'); const roll = Object.keys(d.grid.snareE || {}).filter((t) => barOf(+t) === 3).length; const pad = coTr('pad'); const ld = coTr('lead'); const by = {}; for (const n of ld.notes) (by[n.s] || (by[n.s] = [])).push(n.p); const lay = Object.values(by).every((v) => v.length === 2 && Math.abs(v[0] - v[1]) === 12);
    const a = `スネアロール4小節目に${roll}こ パッド${pad ? pad.notes.length : 0}音 リフが2オクターブ${lay} さいごの小節のキック${Object.keys(d.grid.kick808).filter((t) => barOf(+t) === 15).length}こ`; coClose(true);
    await walk('blues', 0); const rs = coTr('resp'), m = coTr('mel'); const clash = rs.notes.filter((n) => [0, 1, 4, 5, 8, 9].includes(barOf(n.s))).length; const c = `合いの手 ${rs.notes.length}音・呼びかけの小節とかぶる ${clash}・3つの休みに同じ形 ${[2, 6, 10].map((bb) => coBarNotes(rs, bb, bb + 1).length).join('/')}`; coClose(true);
    await walk('wafu', 0); const h = coTr('harm'), mm = coTr('mel'); const oct = coBarNotes(mm, 12, 15).every((n, i) => n.p - h.notes[i].p === 12); const e = `${song.bars}小節 お琴が1オクターブ下 ${oct} テンポ ${song.bpm}→${song.tempos[14]}→${song.tempos[15]}`; coClose(true);
    await walk('game', 0); const ec = coTr('echo'), gm = coTr('mel'); const f = `エコー ${ec.notes.length}音・${ec.notes[0].s - gm.notes[0].s}ティックおくれ・音量${ec.vol}`; coClose(true);
    return `${a} ／ ${c} ／ ${e} ／ ${f}`;
  });
  r['新しいジャンルのセオリー：ジャズ（4つの音のコード・はねる）／ボサノバ／アンビエント（ドラムなし・音が少ない）／映画（場面で音階と速さが変わる）／ヒップホップ'] = await p.evaluate(async () => {
    window.goMore = false; const out = [];
    await walk('jazz', 0); out.push(`ジャズ ${coTr('chord').chords.map((c) => chordName(c)).join(' ')} はねる${song.swing} メロディがコードの音で終わる${coTones(7).has(coTr('mel').notes.slice().sort((a, c) => a.s - c.s).pop().p % 12)}`); coClose(true);
    await walk('bossa', 0); out.push(`ボサノバ ${coTr('chord').chords.map((c) => chordName(c)).join(' ')} 伴奏の型${coTr('chord').pattern} ♩${song.bpm}`); coClose(true);
    await walk('ambient', 0); out.push(`アンビエント ドラムなし${!song.tracks.some((t) => t.type === 'drum')} メロディ${coTr('mel').notes.length}音（8小節） パッドの音の長さ${coTr('comp').notes[0].l} ♩${song.bpm} ひびき${JSON.stringify(coTr('mel').fx && coTr('mel').fx.rev)}`); coClose(true);
    for (const k of [0, 1, 2, 3]) { await walk('cinema', k); out.push(`映画${coach.d.scene}:${SCALES[song.scale].name.slice(0, 5)}♩${song.bpm}・${coTr('mel').inst}・音階の音だけ${coTr('mel').notes.every((n) => SCALES[song.scale].steps.includes((n.p - song.key + 120) % 12))}`); coClose(true); }
    await walk('hiphop', 0); out.push(`ヒップホップ ♩${song.bpm} はね${song.swing}/${song.swingUnit} コード${coach.d.chords.join(' ')} エレピの音${coTr('comp').toneK}`); coClose(true);
    window.goMore = true; return out.join(' ／ ');
  });
  r['セオリー：ポップス（強い拍がコードの音・サビのほうが高い・ドで終わる）'] = await p.evaluate(async () => {
    let okN = 0, all = 0, hi = 0;
    for (let t = 0; t < 6; t++) { await walk('pops', t % 4); const m = coTr('mel'); for (const n of m.notes) { const bb = barOf(n.s); if ((n.s - barStart(bb)) % 96 === 0) { all++; if (coTones(bb).has(n.p % 12)) okN++; } } const A = Math.max(...coBarNotes(m, 0, 3).map((n) => n.p)), S = Math.max(...coBarNotes(m, 4, 7).map((n) => n.p)); if (S >= A) hi++; coClose(true); }
    return `強い拍 ${okN}/${all} サビが高い ${hi}/6`;
  });
  r['セオリー：クラシック（4小節目はGの音で止まる・8小節目はド）／ブルース（12小節・7のコード・はねる・AAB）'] = await p.evaluate(async () => {
    await walk('classic', 0); const m = coTr('mel'); const q = coBarNotes(m, 2, 3).pop(), a = coBarNotes(m, 6, 7).pop(); const same = JSON.stringify(coBarNotes(m, 0, 1).map((n) => [n.s, n.p])) === JSON.stringify(coBarNotes(m, 4, 5).map((n) => [n.s - barStart(4), n.p]));
    const c1 = `問いのおわり ${NAMES.doremi[0][q.p % 12]} 答えのおわり ${NAMES.doremi[0][a.p % 12]} はじまりが同じ ${same} ドラムなし ${!song.tracks.some((t) => t.type === 'drum')}`; coClose(true);
    await walk('blues', 0); const ch = coTr('chord').chords.map((c) => chordName(c)).join(' '); const m2 = coTr('mel');
    const aab = JSON.stringify(coBarNotes(m2, 0, 1).map((n) => n.p)) === JSON.stringify(coBarNotes(m2, 4, 5).map((n) => n.p)); const rest = coBarNotes(m2, 2, 3).length + coBarNotes(m2, 6, 7).length + coBarNotes(m2, 10, 11).length;
    const sc = new Set(SCALES.blues.steps); const inSc = m2.notes.every((n) => sc.has(n.p % 12));
    const c2 = `${ch} ｜ はねる ${song.swing} AAB ${aab} 休みの小節の音 ${rest} ブルースの音だけ ${inSc}`; coClose(true);
    return c1 + ' ／ ' + c2;
  });
  r['セオリー：ハウス（4つ打ち・だんだん足す・いちど引く）'] = await p.evaluate(async () => {
    await walk('house', 0); const d = coTr('drum'); const k = d.grid.kick808; const four = Array.from({ length: 16 }, (_, bb) => [0, 48, 96, 144].every((s) => k[barStart(bb) + s])).filter(Boolean).length;
    const first = (role) => { const t = coTr(role); return t.notes.length ? barOf(Math.min(...t.notes.map((n) => n.s))) + 1 : 0; };
    const add = `4つ打ちの小節 ${four}/16 ｜ だんだん足す：ベース${first('bass')}小節目から コード${first('comp')}から リード${first('lead')}から`;
    await new Promise((res) => setTimeout(res, 20)); coClose(true);
    await walk('house', 1); const k2 = coTr('drum').grid.kick808; const br = [8, 9, 10, 11].filter((bb) => k2[barStart(bb)]).length; const bassBr = coBarNotes(coTr('bass'), 8, 11).length; const riff = coBarNotes(coTr('lead'), 4, 4).length;
    const res = `${add} ／ いちど引く：まん中のキック ${br} ベース ${bassBr} リフは5小節目から ${riff > 0} テクノのテンポ ${song.bpm}`; coClose(true); return res;
  });
  r['セオリー：ロック（パワーコード＝ルートと5度だけ・リフ4回・ひずみ）／和風（5つの音だけ・主音で終わる）／ゲーム（電子音・速いアルペジオ）'] = await p.evaluate(async () => {
    await walk('rock', 0); const gt = coTr('comp'); const by = {}; for (const n of gt.notes) (by[n.s] || (by[n.s] = [])).push(n.p); const pw = Object.values(by).every((v) => v.length === 2 && Math.abs(v[0] - v[1]) === 7);
    const ld = coTr('lead'); const rf = [0, 1, 2, 3].map((bb) => JSON.stringify(coBarNotes(ld, bb, bb).map((n) => [n.s - barStart(bb), n.p]))); const a = `パワーコード ${pw} リフ4回同じ ${rf.every((x) => x === rf[0])} ひずみ ${gt.fx && gt.fx.dist}`; coClose(true);
    const w = [];
    for (const k of [0, 1, 2]) { await walk('wafu', k); const sc = new Set(SCALES[song.scale].steps.map((v) => (v + song.key) % 12)); const m = coTr('mel'); const last = m.notes.slice().sort((x, y) => x.s - y.s).pop(); w.push(`${SCALES[song.scale].name.slice(0, 4)}:音階だけ${m.notes.every((n) => sc.has(n.p % 12))}・主音で終わる${last.p % 12 === song.key}・伴奏${coTr('comp').notes.every((n) => sc.has(n.p % 12))}`); coClose(true); }
    await walk('game', 0); const ar = coTr('arp'); const c = `ぜんぶ電子音 ${song.tracks.every((t) => t.real === false)} アルペジオ1小節に${coBarNotes(ar, 0, 0).length}音・コードの音だけ ${ar.notes.every((n) => coTones(barOf(n.s)).has(n.p % 12))} さいごのコード ${coach.d.chords[7]}`; coClose(true);
    return `${a} ／ ${w.join(' ')} ／ ${c}`;
  });
  await p.evaluate(() => { window.goMore = false; });
  r['ぜんぶの選び方で、こわれない（7ジャンル×えらび方4通り）'] = await p.evaluate(async () => { let n = 0, bad = 0; for (const g in CO_RECIPES) for (let k = 0; k < 4; k++) { const seen = await walk(g, k); n++; if (seen[seen.length - 1].kind !== 'end' || seen.some((s) => !s.next)) bad++; const s2 = sanitizeSong(JSON.parse(JSON.stringify(song))); if (s2.tracks.length !== song.tracks.length) bad++; coClose(true); } return `${n}通り わるい${bad}`; });
  // じぶんで置く（おまかせを使わない）
  r['じぶんで置く：数がふえると表示が変わる・足りないと進めない・コードに合わない音にはやさしいヒント'] = await p.evaluate(async () => {
    coStart('pops'); for (let i = 0; i < 4; i++) { const s = coCur(); if (s.kind === 'pick') document.querySelector('.cocard').click(); document.querySelector('#coNext').click(); }
    stop(); const s = coCur(); const m = coTr('mel'); const a = `${s.t} ／ ${document.querySelector('#coStat').textContent} 進める${!document.querySelector('#coNext').disabled} マス目が光る${document.querySelector('#editorWrap').classList.contains('coachGlow')} メロディのトラックを開いた${track() === m}`;
    edit(() => { m.notes.push({ s: 0, p: 62, l: 48 }, { s: 48, p: 64, l: 48 }); }); coTick(); const c = document.querySelector('#coStat').textContent;
    edit(() => { m.notes.push({ s: 96, p: 65, l: 48 }, { s: 192, p: 67, l: 48 }); }); coTick(); const d = document.querySelector('#coStat').textContent;
    return `${a} → ${c} → ${d} 進める${!document.querySelector('#coNext').disabled}`;
  });
  await p.waitForTimeout(450); await p.screenshot({ path: 'undefined/coach_melody.png' });
  r['マス目のおすすめ：色の行とラベルが出る・指さしがマス目の上'] = await p.evaluate(() => { const s = coCur(); const G = s.guide(); const ptr = document.querySelector('#coPtr'); const cv2 = document.querySelector('#cv').getBoundingClientRect(); const pr = ptr ? ptr.getBoundingClientRect() : null; return `色の行${G.cells.length} ラベル「${G.labels.map((l) => l.text).join('｜')}」 指さし${pr ? pr.left > cv2.left && pr.top > cv2.top && pr.top < cv2.bottom : 'なし（できたので消える）'}`; });
  r['元に戻す・もどる・小さくする・とじる → つづきから'] = await p.evaluate(async () => {
    const n0 = coTr('mel').notes.length; undo(); coTick(); const a = `戻す${n0}→${coTr('mel').notes.length} 進める${!document.querySelector('#coNext').disabled}`; redo();
    document.querySelector('#coBack').click(); const c = coCur().t; document.querySelector('#coNext').click();
    document.querySelector('#coMini').click(); const bb = document.querySelector('#coBubble'); const t1 = bb.textContent; edit(() => { coTr('mel').notes = coTr('mel').notes.filter((n) => n.s >= 192); }); coTick(); const t2 = bb.textContent; undo(); coTick(); const t3 = bb.textContent + (bb.classList.contains('ok') ? '（光る）' : ''); const mini = `しまう${!document.querySelector('#coach')}「${t1}」→「${t2}」→「${t3}」`; bb.click(); const back = !!document.querySelector('#coach') && !document.querySelector('#coBubble');
    document.querySelector('.cowhy summary').click(); const why = document.querySelector('.cowhy').open;
    const i0 = coach.i; document.querySelector('#coX').click(); const gone = !document.querySelector('#coach') && !document.querySelector('.coachGlow') && !document.querySelector('#coPtr');
    gbCoachOpen(); const rs = document.querySelector('#coResume'); const txt = rs ? rs.textContent : ''; if (rs) rs.click();
    return `${a} ／ もどる「${c}」 ${mini} もどる${back} どうして？が開く${why} ／ とじる${gone} → 「${txt}」 → ${coach.on && coach.i === i0}`;
  });
  r['キックを自分で置く歩：光るマス4つ・置くたびに数がふえる'] = await p.evaluate(async () => {
    coClose(true); coStart('house'); document.querySelector('.cocard').click(); document.querySelector('#coNext').click();
    const s = coCur(); const t = coTr('drum'); const a = document.querySelector('#coStat').textContent; edit(() => { t.grid.kick808 = { 0: 2, 48: 2 }; }); coTick(); const c = document.querySelector('#coStat').textContent;
    return `${s.t} 光るマス${s.guide().cells.length} ドラムを開いた${track() === t} ${a} → ${c} 進める${!document.querySelector('#coNext').disabled}`;
  });
  await p.waitForTimeout(450); await p.screenshot({ path: 'undefined/coach_kick.png' });
  r['先生の箱は、光っているボタンにかぶらない'] = await p.evaluate(async () => { coClose(true); const seen = []; coStart('pops'); for (let i = 0; i < 12 && coCur().kind !== 'play'; i++) { const s = coCur(); if (s.kind === 'pick') document.querySelector('.cocard').click(); else if (s.kind === 'do') (document.querySelector('#coAct') || document.querySelector('#coHelp')).click(); document.querySelector('#coNext').click(); } stop(); coTick(); const a = document.querySelector('#btnPlay').getBoundingClientRect(), c = document.querySelector('#coach').getBoundingClientRect(); const ptr = document.querySelector('#coPtr').getBoundingClientRect(); return `▶が光る${document.querySelector('#btnPlay').classList.contains('coachGlow')} かぶらない${!(a.left < c.right && a.right > c.left && a.top < c.bottom && a.bottom > c.top)} 指さしが▶の下${Math.abs(ptr.left + 14 - (a.left + a.width / 2)) < 20}`; });
  await p.waitForTimeout(300); await p.screenshot({ path: 'undefined/coach_play.png' });
  r['先生なしのとき：何も動かない（重くしない）'] = await p.evaluate(() => { coClose(true); return `タイマー止まる${!coach.on} 光り${document.querySelectorAll('.coachGlow').length} ファイル${0}`; });
  r['ファイルの大きさ'] = await p.evaluate(async () => `${((await (await fetch('js/coach.js')).text()).length / 1024).toFixed(0)}KB`);
  // スマホ
  await p.setViewportSize({ width: 390, height: 780 }); await p.reload(); await p.waitForTimeout(900);
  r['スマホ：先生の箱がはみ出さない・置く歩は小さくなってマス目が見える'] = await p.evaluate(async () => {
    const d = document.querySelector('#dlgStart'); if (d && d.open) d.close();
    coStart('wafu'); const c0 = document.querySelector('#coach').getBoundingClientRect(); const a = `幅${Math.round(c0.width)} 右はし${Math.round(c0.right)} 高さ${Math.round(c0.height)}`;
    for (let i = 0; i < 3; i++) { const s = coCur(); if (s.kind === 'pick') document.querySelector('.cocard').click(); document.querySelector('#coNext').click(); }
    await new Promise((res) => setTimeout(res, 300)); const c = document.querySelector('#coach'); const cr = c.getBoundingClientRect(); const ed = document.querySelector('#editorWrap').getBoundingClientRect();
    return `${a} ／ ${coCur().t} 小さい${c.classList.contains('cosmall')} 高さ${Math.round(cr.height)} マス目の見える高さ${Math.round(Math.min(ed.bottom, cr.top) - ed.top)} マス目が出ている${ed.height > 100}`;
  });
  await p.waitForTimeout(400); await p.screenshot({ path: 'undefined/coach_phone.png' });
  await p.evaluate(() => { document.querySelector('#coBig').click(); }); await p.waitForTimeout(200); await p.screenshot({ path: 'undefined/coach_phone_full.png' });
  await p.evaluate(() => { document.querySelector('#coMini').click(); }); await p.waitForTimeout(200); await p.screenshot({ path: 'undefined/coach_phone_bubble.png' });
  await p.emulateMedia({ colorScheme: 'dark' }); await p.evaluate(() => { document.querySelector('#coBubble').click(); coBack(); coBack(); draw(); }); await p.waitForTimeout(300); await p.screenshot({ path: 'undefined/coach_phone_dark.png' });
  r['ダークモード：文字と地の色の差（4.5以上で読みやすい）'] = await p.evaluate(() => { const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); }; const bg = lum(getComputedStyle(document.querySelector('#coach')).backgroundColor); const cr = (sel) => { const e = document.querySelector(sel); if (!e) return 'なし'; const l = lum(getComputedStyle(e).color); return ((Math.max(l, bg) + 0.05) / (Math.min(l, bg) + 0.05)).toFixed(1); }; return `地の色 ${getComputedStyle(document.querySelector('#coach')).backgroundColor} ｜ 見出し${cr('.cobody h4')} 説明${cr('.cosay')} カード${cr('.cocard b')} カードの小さい字${cr('.cocard small')} ようす${cr('.costat')} どうして${cr('.cowhy summary')} もどる${cr('#coBack')}`; });
  // レベル2のさそい・ジャンルえらびの画面（PC）
  await p.emulateMedia({ colorScheme: 'light' }); await p.setViewportSize({ width: 1366, height: 820 }); await p.reload(); await p.waitForTimeout(900);
  await defs();
  await p.evaluate(async () => { const d = document.querySelector('#dlgStart'); if (d && d.open) d.close(); window.goMore = false; await walk('pops', 0); });
  await p.waitForTimeout(3200); await p.screenshot({ path: 'undefined/coach_more.png' });
  r['レベル2のさそい：完成の画面に出る・おすとレベル2の1歩目'] = await p.evaluate(() => { const m = document.querySelector('.comore'); const t = m ? m.textContent.slice(0, 60) : 'なし'; document.querySelector('#coMore').click(); return `「${t}」 → ${coach.lv}・${coCur().t}・${document.querySelector('.cohead b').textContent}`; });
  await p.evaluate(() => { for (let i = 0; i < 3; i++) { const s = coCur(); if (s.kind === 'pick') document.querySelector('.cocard').click(); document.querySelector('#coNext').click(); } stop(); }); await p.waitForTimeout(400); await p.screenshot({ path: 'undefined/coach_lv2.png' });
  r['レベル2：曲がのびて、新しい小節へ移動する'] = await p.evaluate(() => `${coCur().t} ${song.bars}小節 見えている所 ${Math.round(document.querySelector('#scroller').scrollLeft / ppt() / 192) + 1}小節目から`);
  await p.evaluate(() => { coClose(true); gbCoachOpen(); }); await p.waitForTimeout(200); await p.screenshot({ path: 'undefined/coach_genres.png' });
  for (const k in r) console.log(k, '→', r[k]);
  console.log('エラー', errs.length, errs.slice(0, 6));
  await b.close();
})();
