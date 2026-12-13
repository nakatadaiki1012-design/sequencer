// 画面にファイルをドラッグして開く：ドレミノートの曲（.json）は開く。ちがう JSON・知らないファイルは開かず、今の曲はそのまま
// 使い方：node -r ./tools/_serve.js tools/drop_open_test.js
const { chromium } = require('playwright');
(async () => {
  const OUT = process.env.OUT || 'undefined/';
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(1200);
  await p.evaluate(() => { const d = document.querySelector('dialog[open]'); if (d) d.close(); });
  await p.evaluate(() => {
    // ファイルをドラッグしてきたときの出来事を、まねる
    window.fire = (type, files, target) => {
      const dt = new DataTransfer(); for (const f of files) dt.items.add(f);
      const ev = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt });
      (target || document.body).dispatchEvent(ev); return ev.defaultPrevented;
    };
    window.mk = (name, text, type) => new File([text], name, { type: type || '' });
    window.veilOn = () => !!document.querySelector('.dropveil.on');
    window.wait = (ms) => new Promise((r) => setTimeout(r, ms));
    window.SONG = JSON.stringify({ v: 2, title: 'ドラッグの曲', bpm: 96, bars: 2, meter: [4, 4], key: 0, scale: 'major', tracks: [{ type: 'melody', name: 'メロディ', inst: 'piano', notes: [{ s: 0, p: 60, l: 48 }, { s: 48, p: 64, l: 48 }, { s: 96, p: 67, l: 96 }] }] });
  });
  const r = {};
  r['ドラッグしてくると目じるしが出て、はなれると消える'] = await p.evaluate(() => { const f = [mk('a.soranote.json', SONG)]; fire('dragenter', f); const on = veilOn(); const pd = fire('dragover', f); fire('dragleave', f); return on && pd && !veilOn(); });
  await p.evaluate(() => { fire('dragenter', [mk('a.soranote.json', SONG)]); }); await p.screenshot({ path: OUT + 'drop_veil.png' });
  r['ドレミノートの曲ファイルを はなすと、開く'] = await p.evaluate(async () => { const f = [mk('a.soranote.json', SONG, 'application/json')]; const pd = fire('drop', f); await wait(600); return pd && !veilOn() && song.title === 'ドラッグの曲' && song.tracks[0].notes.length === 3; });
  r['拡張子が .json だけでも開く'] = await p.evaluate(async () => { fire('drop', [mk('b.json', SONG.replace('ドラッグの曲', '2つ目'))]); await wait(600); return song.title === '2つ目'; });
  r['ちがう JSON は開かない（今の曲はそのまま）'] = await p.evaluate(async () => { const pd = fire('drop', [mk('package.json', '{"name":"x","version":"1.0.0"}')]); await wait(600); return pd && song.title === '2つ目'; });
  r['こわれた JSON は開かない'] = await p.evaluate(async () => { fire('drop', [mk('c.json', '{こわれている')]); await wait(600); return song.title === '2つ目'; });
  r['知らないファイル（.txt）は開かないが、ブラウザにも開かせない'] = await p.evaluate(async () => { const pd = fire('drop', [mk('memo.txt', 'hello')]); await wait(400); return pd && song.title === '2つ目'; });
  r['文字をドラッグしただけのときは、何もしない'] = await p.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'abc'); const ev = new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt }); document.body.dispatchEvent(ev); return !veilOn(); });
  r['前の曲は「マイ曲」に残っている'] = await p.evaluate(() => { try { return Object.keys(localStorage).some((k) => (localStorage.getItem(k) || '').includes('ドラッグの曲')); } catch (e) { return false; } });
  r['ダイアログを開いていても開ける'] = await p.evaluate(async () => { const d = document.querySelector('#dlgStart') || document.querySelector('dialog'); if (d && !d.open) d.showModal(); fire('drop', [mk('d.json', SONG.replace('ドラッグの曲', '3つ目'))], d); await wait(600); const ok = song.title === '3つ目'; if (d && d.open) d.close(); return ok; });
  console.log(JSON.stringify(r, null, 1), 'エラー', errs.length, errs.slice(0, 3));
  await b.close();
})();
