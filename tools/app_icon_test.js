// アプリのアイコン（タブ・ホーム画面）：ファイルがあって読めること・名前が合っていること
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 800 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const bad = []; p.on('response', (r) => { if (r.status() >= 400) bad.push(r.url().split('/').pop()); });
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(600);
  const r = await p.evaluate(async () => {
    const o = {};
    const hrefs = [...document.querySelectorAll('link[rel="icon"],link[rel="apple-touch-icon"],link[rel="manifest"]')].map((l) => l.getAttribute('href'));
    o.links = hrefs.join(',');
    const man = await (await fetch('manifest.webmanifest')).json();
    o.name = man.short_name; o.title = document.title;
    const all = [...hrefs.filter((h) => !/manifest/.test(h)), ...man.icons.map((i) => i.src)];
    o.sizes = {};
    for (const src of [...new Set(all)]) { const im = new Image(); im.src = src; try { await im.decode(); o.sizes[src] = im.naturalWidth + 'x' + im.naturalHeight; } catch (e) { o.sizes[src] = 'x'; } }
    const sw = await (await fetch('sw.js')).text();
    o.cached = ['manifest.webmanifest', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'].every((f) => sw.includes("'" + f + "'"));
    return o;
  });
  const ok = {};
  ok['タブ・ホーム画面のアイコンと、アプリの情報がつながっている'] = r.links === 'icons/icon.svg,icons/icon-192.png,icons/icon-180.png,manifest.webmanifest';
  ok['アイコンの絵が読める（180・192・512 の大きさ）'] = r.sizes['icons/icon-180.png'] === '180x180' && r.sizes['icons/icon-192.png'] === '192x192' && r.sizes['icons/icon-512.png'] === '512x512' && r.sizes['icons/icon.svg'] !== 'x';
  ok['名前が「ドレミノート」'] = r.name === 'ドレミノート' && /^ドレミノート/.test(r.title);
  ok['オフラインでも出るように、端末に入れるファイルに入っている'] = r.cached;
  ok['読めないファイルがない・エラーなし'] = bad.length === 0 && errs.length === 0;
  console.log(JSON.stringify({ r, ok, bad, errs }, null, 1));
  await b.close();
})();
