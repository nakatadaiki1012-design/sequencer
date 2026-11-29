// 楽譜を書く画面：歌詞・強弱・ことば・テンポ・練習番号をおすと、その場で直せる。歌詞は十字キーでとなりの音へ
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  const prompts = [];
  let answer = null;
  p.on('dialog', (d) => { prompts.push(d.message().split('\n')[0]); if (answer != null) d.accept(answer); else d.dismiss(); });
  await p.goto('http://localhost:8765/?notour');
  await p.waitForTimeout(800);
  await p.evaluate(() => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    loadSong({ v: 2, title: 'うた', bpm: 100, bars: 4, key: 0, tempos: { 2: 80 }, rehearsal: { 1: 'A' },
      tracks: [{ type: 'melody', name: 'うた', inst: 'flute', notes: [{ s: 0, p: 67, l: 48, ly: 'さ' }, { s: 48, p: 69, l: 48, ly: 'く' }, { s: 96, p: 71, l: 48, ly: 'ら' }, { s: 144, p: 72, l: 48 }, { s: 192, p: 74, l: 192, ly: 'よ' }],
        dyn: [{ t: 0, v: 'mf' }], texts: [{ t: 48, x: 'dolce' }] }] }, { own: true });
    setView('score');
  });
  await p.waitForTimeout(900);
  const out = {};
  const clickEl = async (sel) => { await p.waitForTimeout(150); const e = await p.$('#scoreEditView ' + sel); if (!e) return false; const bb = await e.boundingBox(); if (!bb) return false; await p.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.waitForTimeout(300); return true; };
  // 歌詞をおす → 「く」の欄が出る
  await clickEl('.lyr[data-s="48"]');
  out['歌詞をおすと、その歌詞の欄が出る'] = await p.evaluate(() => !$('#lyrEd').hidden && $('#lyrEd input').value === 'く' && ui.sc.lyr && ui.sc.lyr.t === 48);
  // → で次の音へ（字のいちばん右にいるとき）
  await p.keyboard.press('End');
  await p.keyboard.press('ArrowRight');
  await p.waitForTimeout(200);
  out['→ で次の音へ'] = await p.evaluate(() => ui.sc.lyr && ui.sc.lyr.t === 96 && $('#lyrEd input').value === 'ら');
  await p.keyboard.press('ArrowRight');
  await p.waitForTimeout(200);
  out['→ で歌詞のない音へも'] = await p.evaluate(() => ui.sc.lyr && ui.sc.lyr.t === 144 && $('#lyrEd input').value === '');
  await p.keyboard.type('ら');
  await p.keyboard.press('ArrowLeft'); // 字の左はしへ
  await p.keyboard.press('ArrowLeft'); // 左はしで ← ＝ 前の音へ
  await p.waitForTimeout(200);
  out['← で前の音へ（入れた字は残る）'] = await p.evaluate(() => ui.sc.lyr && ui.sc.lyr.t === 96 && track().notes.find((n) => n.s === 144).ly === 'ら');
  // 字のとちゅうでは、字のあいだを動く
  await p.keyboard.press('Escape');
  await clickEl('.lyr[data-s="0"]');
  await p.evaluate(() => { const i = $('#lyrEd input'); i.value = 'さく'; i.setSelectionRange(1, 1); });
  await p.keyboard.press('ArrowRight');
  out['字のとちゅうの → は、字のあいだを動く'] = await p.evaluate(() => ui.sc.lyr && ui.sc.lyr.t === 0 && $('#lyrEd input').selectionStart === 2);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(200);
  // 強弱をおす → パネル
  await clickEl('.dynm');
  out['強弱をおすと、かえるパネル'] = await p.evaluate(() => !!$('#dynPop') && !$('#dynPop').hidden);
  await p.evaluate(() => dynPopClose());
  // ことばをおす → 書きかえ
  answer = 'espressivo';
  await clickEl('.stxt[data-t]');
  out['ことばをおすと、書きかえられる'] = await p.evaluate(() => (track().texts || []).some((x) => x.t === 48 && x.x === 'espressivo'));
  // 練習番号をおす → 書きかえ
  answer = 'B';
  await clickEl('.reh[data-b]');
  out['練習番号をおすと、書きかえられる'] = await p.evaluate(() => song.rehearsal && song.rehearsal[1] === 'B');
  answer = null;
  // テンポをおす → その小節の設定
  await clickEl('.tempo[data-b]');
  out['テンポをおすと、その小節の設定'] = await p.evaluate(() => [...document.querySelectorAll('dialog[open]')].map((d) => d.id).join(','));
  console.log(JSON.stringify({ ...out, prompts, errs }, null, 1));
  await b.close();
})();
