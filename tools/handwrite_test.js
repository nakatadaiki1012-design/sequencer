// 手書き入力のテスト：ふるえ・かたむきを入れた「手書きらしい線」を作って、正しく読み取れるかを数える。
// さいごに、ほんとうにマウスで書いて、曲に入るところまで たしかめる。
// 使い方：node -r ./tools/_serve.js tools/handwrite_test.js [絵をしまうフォルダ]
const { chromium } = require('playwright');
const path = require('path');
const SHOT = process.argv[2];
const G = 20, YB = 190;
let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const J = (a) => (rnd() - 0.5) * 2 * a;
const line = (x1, y1, x2, y2, n = 14) => Array.from({ length: n + 1 }, (_, i) => ({ x: x1 + ((x2 - x1) * i) / n + J(0.8), y: y1 + ((y2 - y1) * i) / n + J(0.8) }));
const ell = (cx, cy, rx, ry, a0, a1) => { const o = []; for (let a = a0; a <= a1; a += 0.22) { const x = Math.cos(a) * rx, y = Math.sin(a) * ry, r = -0.3; o.push({ x: cx + x * Math.cos(r) - y * Math.sin(r) + J(0.8), y: cy + x * Math.sin(r) + y * Math.cos(r) + J(0.8) }); } return o; };
const hollowHead = (cx, cy) => ell(cx, cy, 12 + J(1.5), 8 + J(1), 0.3 + J(0.3), Math.PI * 2 + (rnd() < 0.5 ? 0.5 : -0.25)); // とじきらない丸も まぜる
const filledHead = (cx, cy) => { const o = []; const n = 7; for (let i = 0; i <= n; i++) { const x = -11 + (22 * i) / n, hh = 8 * Math.sqrt(Math.max(0.1, 1 - (x / 12) ** 2)); o.push(...line(cx + x, cy + (i % 2 ? hh : -hh) - x * 0.3, cx + x + 22 / n, cy + (i % 2 ? -hh : hh) - (x + 22 / n) * 0.3, 4)); } return o; };
// 1つの音符の線たち。kind：w h q e s（全・2分・4分・8分・16分）、up：棒が上、dot：付点
function note(cx, step, kind, up, dot) {
  const cy = YB - step * 10 + J(2); const S = [];
  S.push(kind === 'w' || kind === 'h' ? hollowHead(cx, cy) : filledHead(cx, cy));
  let sx = 0, ey = 0;
  if (kind !== 'w') { sx = up ? cx + 11 : cx - 11; ey = up ? cy - 62 + J(6) : cy + 62 + J(6); const lean = J(4); S.push(line(sx, cy + (up ? -2 : 2), sx + lean, ey, 20)); sx += lean; }
  const flag = (y) => { const d = up ? 1 : -1; const o = []; for (let t = 0; t <= 1.001; t += 0.1) o.push({ x: sx + 16 * t + J(0.7), y: y + d * (26 * t * t + 4 * t) + J(0.7) }); return o; };
  if (kind === 'e' || kind === 's') S.push(flag(ey));
  if (kind === 's') S.push(flag(ey + (up ? 13 : -13)));
  if (dot) S.push([{ x: cx + 24, y: cy - 3 }, { x: cx + 25, y: cy - 2 }, { x: cx + 24.5, y: cy - 2.5 }]);
  return { S, sx, ey };
}
const rest = (x, yc) => [[...line(x, yc - 30, x + 10, yc - 16, 6), ...line(x + 10, yc - 16, x - 2, yc - 2, 6), ...line(x - 2, yc - 2, x + 10, yc + 12, 6), ...line(x + 10, yc + 12, x + 2, yc + 26, 6)]];
const LEN = { w: 192, h: 96, q: 48, e: 24, s: 12 };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 850 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); const s = newSong(); s.tracks = [{ type: 'melody', name: 'ふえ', inst: 'recorder', notes: [] }]; loadSong(sanitizeSong(s)); });
  // 1) たくさんの形を、まとめて読ませる
  const cases = [];
  for (const kind of ['w', 'h', 'q', 'e', 's']) for (const up of [true, false]) for (let step = -2; step <= 10; step++) for (let k = 0; k < 3; k++) { if (kind === 'w' && !up) continue; const dot = kind !== 'w' && kind !== 's' && k === 2; const n = note(200, step, kind, up, dot); cases.push({ kind, up, dot, step, S: n.S, want: LEN[kind] * (dot ? 1.5 : 1) }); }
  const got = await p.evaluate(({ cases, G, YB }) => cases.map((c) => { const r = HandWrite.recognize(c.S, G, YB, 'treble', 0); return r.length === 1 && r[0].kind === 'note' ? [r[0].step, r[0].l] : [r.length, r.map((x) => x.kind).join('+')]; }), { cases, G, YB });
  const acc = {}; const bad = [];
  cases.forEach((c, i) => { const k = { w: '全音符', h: '2分音符', q: '4分音符', e: '8分音符', s: '16分音符' }[c.kind]; acc[k] = acc[k] || [0, 0]; acc[k][1]++; if (got[i][0] === c.step && got[i][1] === c.want) acc[k][0]++; else if (bad.length < 12) bad.push(`${c.kind}${c.up ? '上' : '下'}${c.dot ? '点' : ''} 段${c.step} → ${JSON.stringify(got[i])}`); });
  const ok = {};
  for (const k in acc) { console.log(k, `${acc[k][0]} / ${acc[k][1]}`); ok[`${k}：${acc[k][1]}このうち 9わり5ぶ以上を 正しく読む（高さも長さも）`] = acc[k][0] / acc[k][1] >= 0.95; }
  if (bad.length) console.log('まちがい', bad);
  // 2) ならべて書く：4分・4分・8分2つ（線でつなぐ）・2分・休み・全音符
  const row = await p.evaluate(({ S, G, YB }) => HandWrite.recognize(S, G, YB, 'treble', 0).map((r) => r.kind === 'note' ? r.step + ':' + r.l : r.kind), (() => {
    const S = []; const a = note(100, 0, 'q', true), bb = note(160, 2, 'q', true), c1 = note(230, 4, 'q', true), c2 = note(280, 3, 'q', true), h = note(350, 6, 'h', false), w = note(500, 1, 'w', true);
    S.push(...a.S, ...bb.S, ...c1.S, ...c2.S, line(c1.sx - 1, c1.ey, c2.sx + 1, c2.ey, 12), ...h.S, ...rest(425, 150), ...w.S);
    return { S, G, YB };
  })());
  console.log('ならべて書く', row.join(' '));
  ok['ならべて書く：ミ4分・ソ4分・シ8分・ラ8分（線でつなぐ）・レ2分・休み・ファ全音符'] = row.join(' ') === '0:48 2:48 4:24 3:24 6:96 rest 1:192';
  // 2b) ほんとうの手書きに多い形：たまが棒から少しはなれている・棒と上の線を1本で書く・線が2本（16分音符4つ）
  const real = await p.evaluate(({ S, G, YB }) => HandWrite.recognize(S, G, YB, 'treble', 0).map((r) => r.kind === 'note' ? r.step + ':' + r.l : r.kind), (() => {
    const blob = (cx, cy) => [...line(cx - 8, cy + 3, cx + 6, cy - 4, 5), ...line(cx + 6, cy - 4, cx - 5, cy + 5, 5), ...line(cx - 5, cy + 5, cx + 8, cy - 1, 5)]; // 小さな たま
    const xs = [150, 235, 320, 400], st = [2, 3, 4, 3]; const S = [];
    xs.forEach((x, i) => S.push(blob(x - 14, YB - st[i] * 10 + 2))); // たまは、棒の左に 6px はなす
    S.push([...line(150, 150, 151, 82, 18), ...line(153, 80, 398, 58, 40), ...line(400, 60, 400, 148, 20)]); // 左の棒→上の線→右の棒 を1本で
    S.push(line(150, 106, 402, 84, 40)); // 2本目の線
    S.push(line(236, 74, 238, 142, 18), line(322, 68, 318, 132, 18)); // まん中の棒2本
    S.push(blob(470 - 15, YB - 2 * 10 + 2), line(470, 150, 471, 70, 18)); // はなれた たま＋棒＝4分音符
    return { S, G, YB };
  })());
  console.log('ほんとうの手書きに多い形', real.join(' '));
  ok['たまが棒からはなれた 16分音符4つ（線2本・棒と線を1本で書く）＋4分音符'] = real.join(' ') === '2:12 3:12 4:12 3:12 2:48';
  // 2b') 2まい目の画面の形：はばの広い 4分休符／棒にとどかない線でつないだ 8分音符2つ（右の棒は かたむき、たまは はなれる）
  const real2 = await p.evaluate(({ S, G, YB }) => HandWrite.recognize(S, G, YB, 'treble', 0).map((r) => r.kind === 'note' ? r.step + ':' + r.l : r.kind + (r.l || '')), (() => {
    const blob = (cx, cy) => [...line(cx - 8, cy + 3, cx + 6, cy - 4, 5), ...line(cx + 6, cy - 4, cx - 5, cy + 5, 5), ...line(cx + 6, cy + 4, cx + 8, cy - 1, 5)];
    const S = [];
    S.push([...line(60, 78, 88, 98, 8), ...line(88, 98, 64, 130, 8), ...line(64, 130, 84, 150, 6), ...line(84, 150, 50, 160, 6), ...line(50, 160, 76, 176, 6)]); // 大きな 4分休符（はば 38px・高さ 98px）
    S.push(blob(140, 178), line(158, 174, 160, 100, 18)); // 1つ目：たま＋棒
    S.push([...line(172, 104, 250, 108, 16), ...line(252, 110, 268, 172, 16)]); // 棒から 12px はなれて始まる線 → 右の棒（かたむく）
    S.push(blob(240, 170)); // 2つ目の たま（棒から はなれる）
    return { S, G, YB };
  })());
  console.log('2まい目の形', real2.join(' '));
  ok['はばの広い4分休符＋棒にとどかない線でつないだ8分音符2つ'] = real2.join(' ') === 'rest48 1:24 2:24';
  // 2c) 和音と休符
  const chord = (cx, steps, kind, up, flagged) => { const S = []; const ys = steps.map((st) => YB - st * 10 + J(1.5)); ys.forEach((cy) => S.push(kind === 'w' || kind === 'h' ? hollowHead(cx, cy) : filledHead(cx, cy)));
    if (kind !== 'w') { const sx = up ? cx + 11 : cx - 11; const y0 = up ? Math.max(...ys) : Math.min(...ys), y1 = up ? Math.min(...ys) - 62 : Math.max(...ys) + 62; const lean = J(3); S.push(line(sx, y0, sx + lean, y1, 24)); if (flagged) { const o = []; for (let t = 0; t <= 1.001; t += 0.1) o.push({ x: sx + lean + 16 * t, y: y1 + (up ? 1 : -1) * (26 * t * t + 4 * t) }); S.push(o); } }
    return S; };
  const rest8 = (x, yt, hgt) => [[...line(x, yt, x + 14, yt + 1, 6), ...line(x + 14, yt + 1, x + 14 - hgt * 0.3, yt + hgt, 14)]];
  const rest16 = (x, yt, hgt) => [...rest8(x, yt, hgt), line(x - 3, yt + 13, x + 9, yt + 14, 5)];
  const block = (x, yc) => { const o = []; for (let i = 0; i < 6; i++) o.push(...line(x + i * 4, yc + (i % 2 ? 4 : -4), x + i * 4 + 4, yc + (i % 2 ? -4 : 4), 3)); return [o]; };
  const dash = (x, yc) => [line(x, yc, x + 22, yc + J(1), 8)];
  const cr = { ch: [0, 0], re: [0, 0] }; const crBad = [];
  const CH = []; for (let k = 0; k < 6; k++) { for (const up of [true, false]) { CH.push({ S: chord(200, [0 + k % 3, 2 + k % 3, 4 + k % 3], 'q', up), want: `${k % 3},${2 + k % 3},${4 + k % 3}:48` }); CH.push({ S: chord(200, [1 + k % 4, 3 + k % 4], 'h', up), want: `${1 + k % 4},${3 + k % 4}:96` }); CH.push({ S: chord(200, [2 + k % 3, 5 + k % 3], 'e', up, true), want: `${2 + k % 3},${5 + k % 3}:24` }); } CH.push({ S: chord(200, [1 + k % 4, 3 + k % 4, 5 + k % 4], 'w', true), want: `${1 + k % 4},${3 + k % 4},${5 + k % 4}:192` }); }
  const RE = []; for (let k = 0; k < 8; k++) { RE.push({ S: rest8(200, 110 + k * 3, 34 + (k % 3) * 6), want: 24 }, { S: rest16(200, 110 + k * 3, 36 + (k % 3) * 6), want: 12 }, { S: block(200, YB - 60 + 5 + J(1.5)), want: 192 }, { S: block(200, YB - 40 - 5 + J(1.5)), want: 96 }, { S: dash(200, YB - 60 + 4 + J(1)), want: 192 }, { S: dash(200, YB - 40 - 4 + J(1)), want: 96 }, { S: rest(200, 150 + J(4)), want: 48 }); }
  const cg = await p.evaluate(({ CH, RE, G, YB }) => ({ ch: CH.map((x) => { const r = HandWrite.recognize(x.S, G, YB, 'treble', 0); return r.length === 1 && r[0].kind === 'note' ? (r[0].chord || [r[0]]).map((h) => h.step).join(',') + ':' + r[0].l : r.map((q) => q.label).join('|'); }), re: RE.map((x) => { const r = HandWrite.recognize(x.S, G, YB, 'treble', 0); return r.length === 1 && r[0].kind === 'rest' ? r[0].l : r.map((q) => q.label).join('|'); }) }), { CH: CH.map((x) => ({ S: x.S })), RE: RE.map((x) => ({ S: x.S })), G, YB });
  CH.forEach((x, i) => { cr.ch[1]++; if (cg.ch[i] === x.want) cr.ch[0]++; else if (crBad.length < 10) crBad.push(`和音 ${x.want} → ${cg.ch[i]}`); });
  RE.forEach((x, i) => { cr.re[1]++; if (cg.re[i] === x.want) cr.re[0]++; else if (crBad.length < 10) crBad.push(`休符 ${x.want} → ${cg.re[i]}`); });
  console.log('和音', cr.ch.join(' / '), '休符', cr.re.join(' / ')); if (crBad.length) console.log('まちがい', crBad);
  ok[`和音：${cr.ch[1]}このうち 9わり以上を 正しく読む（2つ・3つ重ね、棒上・下、白・黒・はた・全音符）`] = cr.ch[0] / cr.ch[1] >= 0.9;
  ok[`休符：${cr.re[1]}このうち 9わり以上を 正しく読む（全・2分・4分・8分・16分）`] = cr.re[0] / cr.re[1] >= 0.9;
  // 和音を 窓で書いて、曲に入れる
  await p.click('#btnHand'); await p.waitForTimeout(250);
  { const box = await p.locator('#hwCanvas').boundingBox(); const S = [...chord(150, [0, 2, 4], 'q', true), ...rest8(240, 120, 40), ...chord(320, [1, 3], 'h', false)];
    for (const st of S) { await p.mouse.move(box.x + st[0].x, box.y + st[0].y); await p.mouse.down(); for (let i = 1; i < st.length; i++) await p.mouse.move(box.x + st[i].x, box.y + st[i].y); await p.mouse.up(); }
    await p.waitForTimeout(150); const t = await p.evaluate(() => document.querySelector('#hwRead').textContent); console.log(t); if (SHOT) await p.screenshot({ path: path.join(SHOT, 'hand_chord.png') });
    await p.click('#hwOk'); await p.waitForTimeout(200);
    const nn = await p.evaluate(() => { const r = song.tracks[0].notes.map((n) => `${n.s}/${n.p}/${n.l}`).sort().join(' '); undo(); return r; });
    ok['窓：和音・8分休符・和音と書くと「ミ・ソ・シ 4分　8分休符　ファ・ラ 2分」と出る'] = /ミ・ソ・シ 4分.*8分休符.*ファ・ラ 2分/.test(t);
    ok['楽譜に入れる：ミソシが同じ場所、8分休みのあと、ファラが入る'] = nn === ['0/64/48', '0/67/48', '0/71/48', '72/65/96', '72/69/96'].sort().join(' ');
    await p.click('#hwClose'); await p.waitForTimeout(100); }
  // 2d) ♯・♭ を手で書く
  const sharp = (x, y) => [line(x, y - 22 + J(2), x + J(1.5), y + 22 + J(2), 14), line(x + 9, y - 24 + J(2), x + 9 + J(1.5), y + 20 + J(2), 14), line(x - 6, y - 4, x + 15, y - 10 + J(1.5), 8), line(x - 6, y + 9, x + 15, y + 3 + J(1.5), 8)];
  const flat = (x, y) => [[...line(x, y - 38 + J(3), x + J(1), y + 8, 14), ...line(x, y - 3, x + 9, y - 2, 4), ...line(x + 9, y - 2, x + 8, y + 4, 3), ...line(x + 8, y + 4, x, y + 9, 4)]];
  const AC = [];
  for (let step = -1; step <= 9; step++) for (let k = 0; k < 3; k++) { const y = YB - step * 10; const kind = ['q', 'h', 'e'][k]; const up = (step + k) % 2 === 0;
    AC.push({ S: [...sharp(155, y), ...note(200, step, kind, up).S], step, sign: 1, l: LEN[kind] }, { S: [...flat(168, y), ...note(200, step, kind, up).S], step, sign: -1, l: LEN[kind] }); }
  const acg = await p.evaluate(({ AC, G, YB }) => AC.map((x) => { const r = HandWrite.recognize(x.S, G, YB, 'treble', 1); return r.length === 1 && r[0].kind === 'note' ? [r[0].step, r[0].l, r[0].p - HandWrite.pitchOf(r[0].step, 'treble', 0).p, r[0].name] : [r.map((q) => q.label).join('|')]; }), { AC: AC.map((x) => ({ S: x.S })), G, YB });
  const ac = { 1: [0, 0], '-1': [0, 0] }; const acBad = [];
  AC.forEach((x, i) => { ac[x.sign][1]++; const g = acg[i]; if (g[0] === x.step && g[1] === x.l && g[2] === x.sign) ac[x.sign][0]++; else if (acBad.length < 8) acBad.push(`${x.sign > 0 ? '♯' : '♭'} 段${x.step} → ${JSON.stringify(g)}`); });
  console.log('♯', ac[1].join(' / '), '♭', ac[-1].join(' / '), acg[2][3], acg[3][3]); if (acBad.length) console.log('まちがい', acBad);
  ok[`♯：${ac[1][1]}このうち 9わり以上（ト長調でも、書いた♯♭が先）`] = ac[1][0] / ac[1][1] >= 0.9;
  ok[`♭：${ac[-1][1]}このうち 9わり以上`] = ac[-1][0] / ac[-1][1] >= 0.9;
  const acc2 = await p.evaluate(({ a, b2, c3, G, YB }) => [HandWrite.recognize(a, G, YB, 'treble', 0).map((r) => r.label).join('|'), HandWrite.recognize(b2, G, YB, 'treble', 0).map((r) => r.label).join('|'), HandWrite.recognize(c3, G, YB, 'treble', 0).map((r) => r.label).join('|')], { a: [...sharp(150, YB - 20), ...chord(200, [0, 2, 4], 'q', true)], b2: sharp(150, YB - 20), c3: [...note(120, 1, 'q', true).S, ...sharp(175, YB - 10), ...note(220, 1, 'q', true).S], G, YB });
  console.log(acc2.join('  /  '));
  ok['和音の まん中の音に♯／♯だけでは 音にしない／♯は その音だけ（前の音には つかない）'] = acc2[0] === 'ミ・ソ♯・シ 4分' && acc2[1] === '？' && acc2[2] === 'ファ 4分|ファ♯ 4分';
  // 2e) ♮（ナチュラル）：4本で書く形と、L字 2本で書く形
  const nat4 = (x, y) => [line(x, y - 24 + J(2), x + J(1), y + 8, 12), line(x + 10, y - 8, x + 10 + J(1), y + 24 + J(2), 12), line(x, y - 6, x + 10, y - 10 + J(1), 6), line(x, y + 10, x + 10, y + 6 + J(1), 6)];
  const nat2 = (x, y) => [[...line(x, y - 24 + J(2), x, y + 10, 12), ...line(x, y + 10, x + 10, y + 6, 6)], [...line(x, y - 6, x + 10, y - 10, 6), ...line(x + 10, y - 10, x + 10 + J(1), y + 24 + J(2), 12)]];
  const NA = []; for (let step = -1; step <= 9; step++) for (let k = 0; k < 4; k++) NA.push({ S: [...(k % 2 ? nat2 : nat4)(160, YB - step * 10), ...note(200, step, ['q', 'h', 'e', 'q'][k], (step + k) % 2 === 0).S], step, l: [48, 96, 24, 48][k] });
  // ♯4つの調（ホ長調）にして、ファ・ド・ソ・レ に ♮ をつけると、♯のない高さになる
  const nag = await p.evaluate(({ NA, G, YB }) => NA.map((x) => { const r = HandWrite.recognize(x.S, G, YB, 'treble', 4); return r.length === 1 && r[0].kind === 'note' ? [r[0].step, r[0].l, r[0].p - HandWrite.pitchOf(r[0].step, 'treble', 0).p, r[0].accS || '', r[0].label] : [r.map((q) => q.label).join('|')]; }), { NA: NA.map((x) => ({ S: x.S })), G, YB });
  let naOk = 0; const naBad = []; NA.forEach((x, i) => { const g = nag[i]; if (g[0] === x.step && g[1] === x.l && g[2] === 0 && g[3] === '♮') naOk++; else if (naBad.length < 8) naBad.push(`♮ 段${x.step} → ${JSON.stringify(g)}`); });
  console.log('♮', naOk, '/', NA.length, nag[8][4]); if (naBad.length) console.log('まちがい', naBad);
  ok[`♮：${NA.length}このうち 9わり以上（♯4つの調でも、♮を書いた音は もとの高さ）`] = naOk / NA.length >= 0.9;
  const noNat = await p.evaluate(({ S, G, YB }) => HandWrite.recognize(S, G, YB, 'treble', 4).map((r) => r.label + ':' + r.p).join('|'), { S: note(200, 1, 'q', true).S, G, YB });
  ok['♮を書かなければ、調のとおり（ホ長調のファは ファ♯）'] = noNat === 'ファ♯ 4分:66';
  // 2f) 3まい目の画面の形：長い加線つきの ド（たまが少し下）／ななめに始まる線でつないだ8分3つ／かぎのついた 8分休符／大きく ぬりつぶした 2分休符
  const real3 = await p.evaluate(({ S, G, YB }) => HandWrite.recognize(S, G, YB, 'treble', 0).map((r) => r.kind === 'note' ? r.step + ':' + r.l : r.kind + (r.l || '')), (() => {
    const blob = (cx, cy) => [...line(cx - 8, cy + 3, cx + 6, cy - 4, 5), ...line(cx + 6, cy - 4, cx - 5, cy + 5, 5), ...line(cx + 6, cy + 4, cx + 8, cy - 1, 5)];
    const S = [];
    S.push(blob(70, YB + 27), line(82, YB + 22, 84, YB - 40, 16), line(40, YB + 20, 104, YB + 19, 16)); // ド：加線は 64px、たまは 線より 7px 下
    S.push(blob(150, 188), line(160, 186, 161, 100, 18), blob(228, 168), line(240, 166, 241, 82, 18), blob(305, 128));
    S.push([...line(172, 98, 225, 64, 10), ...line(225, 64, 318, 44, 16), ...line(319, 46, 318, 126, 16)]); // 棒から 12px はなれて ななめに始まる線 → 右の棒
    S.push([[...line(390, 107, 398, 113, 3), ...line(398, 113, 427, 100, 6), ...line(427, 100, 392, 160, 14)]].flat()); // かぎつきの 8分休符
    const blk = []; for (let i = 0; i < 8; i++) blk.push(...line(470 + (i % 2 ? 50 : 0), 136 + i * 2, 470 + (i % 2 ? 0 : 50), 137 + i * 2, 10)); S.push(blk); // 52×16px の ぬりつぶし
    return { S, G, YB };
  })());
  console.log('3まい目の形', real3.join(' '));
  ok['加線つきのド・ななめの線でつないだ8分3つ・かぎつき8分休符・ぬりつぶした2分休符'] = real3.join(' ') === '-2:48 0:24 2:24 6:24 rest24 rest96';
  // 2f) タイ・3連符
  const arc = (x1, x2, y, sag) => { const o = []; for (let i = 0; i <= 16; i++) { const t = i / 16; o.push({ x: x1 + (x2 - x1) * t + J(0.8), y: y + sag * 4 * t * (1 - t) + J(0.8) }); } return [o]; };
  const three = (x, y, h = 24, w = 13) => { const o = []; const half = (y0) => { for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + (Math.PI * i) / 8; o.push({ x: x + Math.cos(a) * w * (0.9 + J(0.05)) + J(0.6), y: y0 + h / 4 + (Math.sin(a) * h) / 4 + J(0.6) }); } }; o.push({ x: x - w * 0.5, y: y + 2 }); half(y); half(y + h / 2); o.push({ x: x - w * 0.6, y: y + h - 1 }); return [o]; };
  const beam3 = (xs, steps, up, kind = 'q') => { const ns = xs.map((x, i) => note(x, steps[i], kind, up)); const S = []; const far = up ? Math.min(...ns.map((n) => n.ey)) : Math.max(...ns.map((n) => n.ey)); ns.forEach((n) => { const st = n.S[1]; n.S[1] = line(st[0].x, st[0].y, n.sx, far, 22); S.push(...n.S); n.ey = far; }); return { S, ns }; };
  const TT = [];
  // タイ：同じ高さの 2つの音を 弓でつなぐ（上の弓・下の弓、いろいろな長さ）
  for (let step = -1; step <= 9; step += 1) for (let k = 0; k < 3; k++) { const up = (step + k) % 2 === 0, kinds = [['q', 'q'], ['h', 'e'], ['e', 'q']][k]; const a = note(150, step, kinds[0], up), b2 = note(250 + k * 15, step, kinds[1], up); const yh = YB - step * 10, below = up; TT.push({ S: [...a.S, ...b2.S, ...arc(153, 247 + k * 15, yh + (below ? 13 : -13), below ? 11 : -11)], want: `${step}:${LEN[kinds[0]]} ~${step}:${LEN[kinds[1]]}` }); }
  // 高さがちがう 2つの音の 弓（スラー）は、タイにしない
  for (let step = 0; step <= 6; step += 2) { const a = note(150, step, 'q', true), b2 = note(250, step + 2, 'q', true); TT.push({ S: [...a.S, ...b2.S, ...arc(153, 247, YB - step * 10 + 14, 10)], want: `${step}:48 ${step + 2}:48` }); }
  // 3連符：線でつないだ 8分音符3つの 上（下）に 3
  for (let step = 0; step <= 8; step += 1) for (const up of [true, false]) { const g = beam3([150, 200, 250], [step, step + 1, step], up); const ey = up ? Math.min(...g.ns.map((n) => n.ey)) - 4 : Math.max(...g.ns.map((n) => n.ey)) + 4; const S = [...g.S, line(g.ns[0].sx - 1, ey, g.ns[2].sx + 1, ey + J(3), 20), ...three(g.ns[1].sx + J(6), up ? ey - 36 : ey + 10)]; TT.push({ S, want: `${step}:16 ${step + 1}:16 ${step}:16` }); }
  // 3連符：4分音符3つの上に、弓と 3 ／ かっこ（3 の所で切れた線）と 3
  for (let step = -1; step <= 3; step++) { const g = beam3([150, 215, 280], [step, step + 2, step + 1], true); const top = Math.min(...g.ns.map((n) => n.ey)); TT.push({ S: [...g.S, ...arc(150, 295, top - 10, -12), ...three(222, top - 52)], want: `${step}:32 ${step + 2}:32 ${step + 1}:32` });
    const g2 = beam3([150, 215, 280], [step, step + 2, step + 1], true); const t2 = Math.min(...g2.ns.map((n) => n.ey)) - 22; TT.push({ S: [...g2.S, [...line(150, t2 + 8, 151, t2, 4), ...line(151, t2, 205, t2 - 1, 10)], [...line(245, t2 - 1, 296, t2, 10), ...line(296, t2, 297, t2 + 8, 4)], ...three(224, t2 - 12)], want: `${step}:32 ${step + 2}:32 ${step + 1}:32` }); }
  // 3連符のあとに ふつうの音（3 は まん中の3つだけに かかる）／3連符の中に休符
  { const g = beam3([150, 200, 250], [2, 3, 4], true); const ey = Math.min(...g.ns.map((n) => n.ey)) - 4; const q = note(330, 1, 'q', true); TT.push({ S: [...g.S, line(g.ns[0].sx - 1, ey, g.ns[2].sx + 1, ey, 20), ...three(g.ns[1].sx, ey - 36), ...q.S], want: '2:16 3:16 4:16 1:48' }); }
  const tg = await p.evaluate(({ TT, G, YB }) => TT.map((x) => HandWrite.recognize(x.S, G, YB, 'treble', 0).map((r) => r.kind === 'note' ? (r.tied ? '~' : '') + r.step + ':' + r.l : r.kind + (r.l || '')).join(' ')), { TT, G, YB });
  let tOk = 0; const tBad = []; TT.forEach((x, i) => { if (tg[i] === x.want) tOk++; else if (tBad.length < 12) tBad.push(`${x.want} → ${tg[i]}`); });
  console.log('タイ・3連符', tOk, '/', TT.length); if (tBad.length) console.log('まちがい', tBad);
  ok[`タイ・3連符：${TT.length}このうち 9わり以上を 正しく読む（タイ・スラーは別・3連8分・3連4分の弓／かっこ）`] = tOk / TT.length >= 0.9;
  // 窓で書いて入れる：ソ4分 ⌒ ソ8分 → 1つの音（72）。そのあと 3連8分 3つ（16ずつ）
  await p.click('#btnHand'); await p.waitForTimeout(250);
  { const box = await p.locator('#hwCanvas').boundingBox(); const a = note(120, 2, 'q', true), b2 = note(200, 2, 'e', true); const g = beam3([300, 350, 400], [4, 5, 6], true); const ey = Math.min(...g.ns.map((n) => n.ey)) - 4;
    const S = [...a.S, ...b2.S, ...arc(123, 197, YB - 20 + 13, 11), ...g.S, line(g.ns[0].sx - 1, ey, g.ns[2].sx + 1, ey, 20), ...three(g.ns[1].sx, ey - 36)];
    for (const st of S) { await p.mouse.move(box.x + st[0].x, box.y + st[0].y); await p.mouse.down(); for (let i = 1; i < st.length; i++) await p.mouse.move(box.x + st[i].x, box.y + st[i].y); await p.mouse.up(); }
    await p.waitForTimeout(150); const t = await p.evaluate(() => document.querySelector('#hwRead').textContent); console.log(t); if (SHOT) await p.screenshot({ path: path.join(SHOT, 'hand_tie.png') });
    await p.click('#hwOk'); await p.waitForTimeout(200);
    const nn = await p.evaluate(() => { const r = song.tracks[0].notes.map((n) => `${n.s}/${n.p}/${n.l}`).join(' '); undo(); return r; });
    console.log(nn);
    ok['窓：「ソ 4分　⌒ソ 8分　シ 3連8分　ド 3連8分　レ 3連8分」と出る'] = /ソ 4分.*⌒ソ 8分.*シ 3連8分.*ド 3連8分.*レ 3連8分/.test(t);
    ok['楽譜に入れる：タイの2音は 1つの長い音（72）、3連符は 16ずつ'] = nn === '0/67/72 72/71/16 88/72/16 104/74/16';
    await p.click('#hwClose'); await p.waitForTimeout(100); }
  // 3) 調：ト長調（♯1つ）でファの所に書くと ファ♯／ヘ音記号では べつの高さ
  const keyp = await p.evaluate(({ S, G, YB }) => [HandWrite.recognize(S, G, YB, 'treble', 1)[0].p, HandWrite.recognize(S, G, YB, 'treble', 0)[0].p, HandWrite.recognize(S, G, YB, 'bass', 0)[0].p, HandWrite.recognize(S, G, YB, 'treble', -1).map((r) => r.p)[0], HandWrite.keyCount(7, false), HandWrite.keyCount(2, true)], { S: note(200, 1, 'q', true).S, G, YB });
  ok['調：ト長調では ファ♯（66）、ハ長調では ファ（65）、ヘ音記号では ラ（45）'] = keyp[0] === 66 && keyp[1] === 65 && keyp[2] === 45 && keyp[4] === 1 && keyp[5] === -1;
  // 4) らくがき・点だけ・たての線だけは、音にしない
  const junk = await p.evaluate(({ a, b2, G, YB }) => [HandWrite.recognize(a, G, YB, 'treble', 0).filter((r) => r.kind === 'note').length, HandWrite.recognize(b2, G, YB, 'treble', 0).filter((r) => r.kind === 'note').length], { a: [[{ x: 50, y: 100 }, { x: 51, y: 101 }]], b2: [line(100, 80, 101, 180, 20)], G, YB });
  ok['点だけ・たての線だけは、音にしない'] = junk[0] === 0 && junk[1] === 0;
  // 5) ほんとうに窓をあけて、マウスで書いて、曲に入れる
  await p.click('#btnHand'); await p.waitForTimeout(300);
  const bal = () => p.evaluate(() => { const d = document.querySelector('#dlgHand'), r = d.getBoundingClientRect(), t = d.querySelector('.hwtail').getBoundingClientRect(), g = document.querySelector('#cv').getBoundingClientRect(), sc = document.querySelector('#scroller'); const at = song.tracks[0].notes.reduce((m, n) => Math.max(m, n.s + n.l), 0); return { on: d.classList.contains('balloon'), tail: Math.round(t.left + t.width / 2), want: Math.round(g.left + LW + at * ppt() - sc.scrollLeft), top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), gtop: Math.round(g.top), vw: innerWidth, vh: innerHeight, title: d.querySelector('#hwTitle').textContent, help: d.querySelector('#hwHelp').hidden, line: Math.round(d.querySelector('.hwline').getBoundingClientRect().height) }; });
  const b0 = await bal(); console.log('吹き出し', JSON.stringify(b0));
  ok['吹き出し：しっぽが、音の入る場所（マス目の 1小節目の頭）を指す'] = b0.on && Math.abs(b0.tail - b0.want) <= 3 && b0.title.includes('ここに');
  ok['吹き出し：画面の中におさまり、マス目の上のほうは かくさない（線がマス目までのびる）'] = b0.left >= 0 && b0.right <= b0.vw && b0.bottom <= b0.vh && b0.top >= b0.gtop + 38 && b0.line >= 30;
  ok['書き方の説明は たたんであり、「？ 書き方」でひらく'] = b0.help === true && await p.evaluate(() => { document.querySelector('#hwHelpBtn').click(); const a = !document.querySelector('#hwHelp').hidden; document.querySelector('#hwHelpBtn').click(); return a && document.querySelector('#hwHelp').hidden; });
  const box = await p.locator('#hwCanvas').boundingBox();
  const drawS = async (S) => { for (const s of S) { await p.mouse.move(box.x + s[0].x, box.y + s[0].y); await p.mouse.down(); for (let i = 1; i < s.length; i++) await p.mouse.move(box.x + s[i].x, box.y + s[i].y); await p.mouse.up(); } };
  await drawS([...note(120, 0, 'q', true).S, ...note(200, 2, 'h', true).S, ...note(290, 4, 'e', true).S, ...note(370, 5, 'w', true).S]);
  await p.waitForTimeout(200);
  const read1 = await p.evaluate(() => ({ t: document.querySelector('#hwRead').textContent, open: document.querySelector('#dlgHand').open, clef: document.querySelector('#hwClef .on').textContent }));
  console.log(read1.t);
  const map1 = await p.evaluate(() => ({ pos: document.querySelector('#hwPos').textContent, boxes: [...document.querySelectorAll('#hwMap .hwbox')].map((b) => b.querySelector('b').textContent + (b.classList.contains('hit') ? '*' : '') + (b.classList.contains('add') ? '+' : '') + ':' + b.querySelectorAll('i.new').length).join(' ') }));
  console.log(map1.pos, '|', map1.boxes);
  ok['入る場所：「1小節目 から（2小節 まで）」と出て、小節の地図の 1・2小節に 色がつく'] = /入る場所：1小節目 から（2小節目? ?まで）/.test(map1.pos) && /^1\*:4 2\*:1 3:0/.test(map1.boxes);
  ok['窓：マウスで書くと「ミ 4分　ソ 2分　シ 8分　ド 全音符」と出る'] = read1.open && /ミ 4分.*ソ 2分.*シ 8分.*ド 全音符/.test(read1.t) && read1.clef === 'ト音記号';
  if (SHOT) await p.screenshot({ path: path.join(SHOT, 'hand_pc.png') });
  await p.click('#hwOk'); await p.waitForTimeout(300);
  const in1 = await p.evaluate(() => ({ n: song.tracks[0].notes.map((n) => `${n.s}/${n.p}/${n.l}`).join(' '), bars: song.bars, left: HandWrite._strokes().length, undo: !document.querySelector('#btnUndo').disabled }));
  console.log(in1.n);
  ok['楽譜に入れる：ミ・ソ・シ・ド が 順番に入る（4分・2分・8分・全）'] = in1.n === '0/64/48 48/67/96 144/71/24 168/72/192';
  ok['入れたあと：窓の中は空になり、小節がたりる、もどせる'] = in1.left === 0 && in1.bars * 192 >= 360 && in1.undo;
  // つづきから：もう1つ書くと、前の音のあとに入る
  const b1 = await bal(); console.log('入れたあと', JSON.stringify(b1));
  ok['入れたあと：しっぽが、次に入る場所へ動く'] = b1.on && Math.abs(b1.tail - b1.want) <= 3 && b1.tail > b0.tail + 20;
  if (SHOT) await p.screenshot({ path: path.join(SHOT, 'hand_after.png') });
  const posAfter = await p.evaluate(() => document.querySelector('#hwPos').textContent); console.log(posAfter);
  await drawS(note(150, 1, 'q', false, true).S); await p.waitForTimeout(150);
  await p.click('#hwOk'); await p.waitForTimeout(200);
  const in2 = await p.evaluate(() => song.tracks[0].notes.map((n) => `${n.s}/${n.p}/${n.l}`).pop());
  ok['つづき：次は「2小節目の 4拍目のとちゅう から」と出る'] = posAfter.includes('2小節目の 4拍目のとちゅう から');
  ok['つづきから：付点4分のファが、前の音のあと（360）に入る'] = in2 === '360/65/72';
  // 1つもどす・ぜんぶ消す
  await drawS(note(150, 1, 'q', true).S); await p.click('#hwUndo'); const u1 = await p.evaluate(() => HandWrite._strokes().length); await p.click('#hwClear'); const u2 = await p.evaluate(() => [HandWrite._strokes().length, document.querySelector('#hwOk').disabled]);
  ok['五線の上で 長おし・右クリックしても、ブラウザのメニュー（名前を付けて保存など）を出さない'] = await p.evaluate(() => { const c = document.querySelector('#hwCanvas'); return ['contextmenu', 'dragstart', 'selectstart'].every((t) => { const e = new Event(t, { bubbles: true, cancelable: true }); c.dispatchEvent(e); return e.defaultPrevented; }) && getComputedStyle(c).userSelect === 'none'; });
  ok['1つもどす・ぜんぶ消す'] = u1 === 1 && u2[0] === 0 && u2[1] === true;
  await p.click('#hwClose'); await p.waitForTimeout(150);
  // もどす（Ctrl+Z）で、手書きで入れた音が消える
  await p.evaluate(() => undo()); const un = await p.evaluate(() => song.tracks[0].notes.length);
  ok['「もどす」で、さいごに入れた音が消える'] = un === 4;
  // ドラムのトラックでは ひらかない／授業モードでは ボタンが出ない
  const dr = await p.evaluate(() => { const s = newSong(); s.tracks = [{ type: 'drum', name: 'd', kit: 'drums', grid: {} }]; loadSong(sanitizeSong(s)); document.querySelector('#btnHand').click(); return document.querySelector('#dlgHand').open; });
  ok['ドラムのトラックでは ひらかない'] = dr === false;
  const p2 = await b.newPage({ viewport: { width: 1300, height: 850 } }); await p2.goto('http://localhost:8765/?notour&jugyo'); await p2.waitForTimeout(900);
  ok['授業モードでは 手書きボタンを出さない'] = await p2.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); return getComputedStyle(document.querySelector('#btnHand')).display === 'none'; });
  // スマホ
  const ph = await b.newPage({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true }); await ph.goto('http://localhost:8765/?notour'); await ph.waitForTimeout(900);
  const phr = await ph.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); const s = newSong(); s.tracks = [{ type: 'melody', name: 'ふえ', inst: 'recorder', notes: [] }]; loadSong(sanitizeSong(s)); HandWrite.open(); const c = document.querySelector('#hwCanvas').getBoundingClientRect(); return { w: c.width, vw: innerWidth, open: document.querySelector('#dlgHand').open, right: c.right }; });
  const phb = await ph.evaluate(() => { const r = document.querySelector('#dlgHand').getBoundingClientRect(); return [r.left >= 0, r.right <= innerWidth, r.top >= 0, r.bottom <= innerHeight]; }); console.log('スマホの窓', phb.join(' '));
  ok['スマホ：窓ぜんたいが 画面の中におさまる'] = phb.every(Boolean);
  ok['スマホ：窓がひらき、五線が画面の中におさまる'] = phr.open && phr.w >= 280 && phr.right <= phr.vw;
  await ph.waitForTimeout(350);
  if (SHOT) await ph.screenshot({ path: path.join(SHOT, 'hand_phone.png') });
  ok['エラーなし'] = errs.length === 0;
  let ng = 0; for (const k in ok) { console.log(ok[k] ? 'OK ' : 'NG ', k); if (!ok[k]) ng++; }
  if (errs.length) console.log(errs);
  console.log(ng ? `NG ${ng}` : 'ぜんぶ OK');
  await b.close(); process.exit(ng ? 1 : 0);
})();
