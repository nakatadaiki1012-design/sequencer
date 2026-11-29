// 笛の指づかいを書くパート：篠笛の指づかいは篠笛のパートだけ（三味線には書かず、場所もとらない）
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour');
  await p.waitForFunction(() => typeof loadSong === 'function');
  await p.waitForTimeout(400);
  const N = (ps) => ps.map((pp, i) => ({ s: i * 48, p: pp, l: 48 }));
  const run = (tracks, finger) => p.evaluate(([tracks, finger]) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    loadSong({ v: 2, title: 'x', bpm: 100, bars: 2, key: 0, tracks }, { own: true });
    scoreSettings().finger = finger;
    const { o } = scorePlan(song.tracks.map((t) => t.id));
    const div = document.createElement('div'); div.innerHTML = Notation.render({ ...o }); document.body.appendChild(div);
    const L = Notation.lastLayout;
    const r = { shino: div.querySelectorAll('g.shino').length, rec: div.querySelectorAll('g.finger:not(.shino)').length, h: div.querySelector('svg').getAttribute('height') };
    // 篠笛の絵が、どのパートの段の下にあるか
    const staves = L && L.systems ? L.systems[0].staves.map((s) => ({ pi: s.pi, top: s.top })) : [];
    r.under = [...div.querySelectorAll('g.shino circle:first-child')].map((c) => { const y = +c.getAttribute('cy'); const st = staves.filter((s) => s.top < y).sort((a, c2) => c2.top - a.top)[0]; return st ? song.tracks[st.pi].inst : '?'; }).filter((v, i, a) => a.indexOf(v) === i).join(',');
    div.remove();
    return r;
  }, [tracks, finger]);
  const shino = { type: 'melody', name: '篠笛', inst: 'shinobue', notes: N([60, 62, 64, 65]) };
  const sham = { type: 'melody', name: '三味線', inst: 'shamisen', notes: N([60, 65, 67, 72]) };
  const flute = { type: 'melody', name: 'フルート', inst: 'flute', notes: N([72, 74, 76, 77]) };
  const out = {};
  const both = await run([shino, sham], 'shino8');
  const shOnly = await run([shino, sham], '');
  out['篠笛＋三味線：篠笛の絵の数・どの段'] = both.shino + '・' + both.under;
  out['三味線のぶんの場所をとらない（指づかいあり−なし の高さ＝篠笛1段ぶんだけ）'] = (+both.h - +shOnly.h);
  out['三味線だけ・篠笛の指づかい：絵なし'] = (await run([sham], 'shino8')).shino;
  out['フルートだけ・篠笛の指づかい：前のように出る'] = (await run([flute], 'shino8')).shino;
  out['リコーダー（フルートだけ）：前のように出る'] = (await run([flute], 'baroque')).rec;
  out['リコーダー（フルート＋三味線）：三味線には出ない'] = (await run([flute, sham], 'baroque')).rec;
  console.log(JSON.stringify({ ...out, errs }, null, 1));
  await b.close();
})();
