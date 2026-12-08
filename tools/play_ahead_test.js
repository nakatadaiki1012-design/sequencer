// 再生：はじめの音を先に予約しておく／画面を見ていないとき（ほかのタブ）は4秒先まで予約しておく／トリルの速さ
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(900);
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    loadSong({ v: 2, title: 't', bpm: 120, bars: 16, key: 0, tracks: [{ type: 'melody', name: 'p', inst: 'piano', notes: Array.from({ length: 128 }, (_, i) => ({ s: i * 12, p: 60 + (i % 12), l: 12 })) }] }); });
  await p.click('#btnPlay');
  const r = {};
  // 押した直後：はじめの 0.8 秒ぶん（16分音符 ×6 以上）が、もう予約されている
  r.はじめ = await p.evaluate(() => ({ ahead: +(timeOf(player.lastT) - actx.currentTime).toFixed(2), n: player.idx }));
  await p.waitForTimeout(300);
  // 画面を見ていない（document.hidden）とき：つぎの予約で4秒先まで
  r.裏 = await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); tick(); const a = timeOf(player.lastT) - actx.currentTime; delete document.hidden; return +a.toFixed(2); });
  r.表 = await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); return true; });
  await p.evaluate(() => stop());
  // トリル：速さにかかわらず、1つの音が 0.06〜0.08 秒。もとの音からはじまり、もとの音で終わる
  r.トリル = await p.evaluate(() => [60, 90, 140].map((bpm) => { song.bpm = bpm; song.tempos = {}; const o = ornamentNotes({ s: 0, p: 72, l: 96, art: ['tr'] }, 96, null, null, {}); const sec = 60 / (bpm * 48); return [+(o[0].l * sec).toFixed(3), o[0].p, o[o.length - 1].p, o.every((x, i) => i === 0 || x.p !== o[i - 1].p)]; }));
  const ok = {
    '再生を押した直後に、0.8秒先まで予約してある（はじめの音が鳴らないことがないように）': r.はじめ.ahead >= 0.7,
    'ほかのタブ・アプリにいるときは、4秒先まで予約する（ぶつ切れにならないように）': r.裏 >= 3.5,
    'トリル：1つの音が 0.06〜0.09 秒': r.トリル.every((x) => x[0] >= 0.055 && x[0] <= 0.09),
    'トリル：もとの音からはじまり、もとの音で終わる・同じ音がつづかない': r.トリル.every((x) => x[1] === 72 && x[2] === 72 && x[3]),
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
