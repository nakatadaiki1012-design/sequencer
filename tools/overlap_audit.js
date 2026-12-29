// 表示の重なり・文字切れ・はみ出しを、画面サイズ × 画面の状態 で調べる
const { chromium } = require('playwright'); const fs = require('fs');
const OUT = process.env.AUD; const ONLY = process.env.SIZES ? process.env.SIZES.split(',') : null;
const SIZES = [['phone390', 390, 844, true], ['tab820', 820, 1180, true], ['tab1024', 1024, 768, true], ['pc1366', 1366, 768, false], ['phone360', 360, 640, true], ['pc1280', 1280, 720, false]].filter((s) => !ONLY || ONLY.includes(s[0]));
const SKIP = /^btn(Play|Rec|Stop|Mp3|Wav|Stems|Midi|Ktk|ExportJson|ImportJson|Print.*|XmlScore|MsczScore|PngScore|SvgScore|SendUrl|CopyUrl|Undo|Redo|Tap|New|Save|Open|Sample|MidiIn|Tuner|Tune|Sing|Present|Tour|Live|Amp|VoiceFx|Ear|StepRec)$/;
const AUDIT = () => {
  const iw = innerWidth, ih = innerHeight; const R = { cover: [], text: [], clip: [], off: [], hscroll: document.documentElement.scrollWidth > iw + 1 };
  const modal = [...document.querySelectorAll('dialog[open]')].filter((d) => d.matches(':modal')).pop(); const scope = modal || document.body;
  const nm = (el) => { const t = (el.textContent || el.getAttribute('title') || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 16); const c = typeof el.className === 'string' ? el.className.split(' ')[0] : (el.className && el.className.baseVal || ''); return (el.id ? '#' + el.id : el.tagName.toLowerCase() + (c ? '.' + c : '')) + (t ? '「' + t + '」' : ''); };
  const visRect = (el) => { let r = el.getBoundingClientRect(); let x0 = Math.max(0, r.left), y0 = Math.max(0, r.top), x1 = Math.min(iw, r.right), y1 = Math.min(ih, r.bottom);
    for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) { const s = getComputedStyle(a); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return null; if (/(hidden|auto|scroll|clip)/.test(s.overflowX + s.overflowY)) { const q = a.getBoundingClientRect(); x0 = Math.max(x0, q.left); y0 = Math.max(y0, q.top); x1 = Math.min(x1, q.right); y1 = Math.min(y1, q.bottom); } }
    return x1 - x0 > 2 && y1 - y0 > 2 ? { x0, y0, x1, y1, full: r } : null; };
  const shown = (el) => { const s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.05; };
  const rel = (a, b) => a === b || a.contains(b) || b.contains(a);
  const scrollAnc = (el) => { for (let a = el.parentElement; a; a = a.parentElement) { const s = getComputedStyle(a); if (/(auto|scroll)/.test(s.overflowX + s.overflowY)) return true; } return false; };
  // 1) 部品がほかの物にかくれている
  const ctrls = [...scope.querySelectorAll('button, select, input, summary, a[href], label, [role=button]')].filter(shown);
  for (const el of ctrls) { const v = visRect(el); if (!v) continue; const r = v.full;
    if ((r.right > iw + 2 || r.left < -2 || r.bottom > ih + 2 || r.top < -2) && !scrollAnc(el) && getComputedStyle(el).position !== 'fixed' || ((r.right > iw + 2 || r.left < -2) && !scrollAnc(el))) R.off.push(nm(el) + ` [${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}]`);
    if (el.disabled || getComputedStyle(el).pointerEvents === 'none') continue;
    const pts = [[(v.x0 + v.x1) / 2, (v.y0 + v.y1) / 2], [v.x0 + 3, (v.y0 + v.y1) / 2], [v.x1 - 3, (v.y0 + v.y1) / 2]]; let hid = 0, by = null;
    for (const [x, y] of pts) { const t = document.elementFromPoint(x, y); if (t && !rel(t, el) && !(el.tagName === 'LABEL' && el.control && rel(t, el.control)) && !(t.closest('label') && t.closest('label').control === el)) { hid++; by = t; } }
    if (hid) R.cover.push(nm(el) + ' ← ' + nm(by) + (hid === 3 ? '（全部）' : '（一部）')); }
  // 2) 文字と文字が重なっている
  const texts = []; const w = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) { if (!n.nodeValue.trim()) continue; const el = n.parentElement; if (!el || /^(SCRIPT|STYLE|OPTION|TITLE)$/i.test(el.tagName) || !shown(el)) continue; const v = visRect(el); if (!v) continue; const rg = document.createRange(); rg.selectNodeContents(n);
    for (const q of rg.getClientRects()) { const x0 = Math.max(q.left, v.x0), y0 = Math.max(q.top, v.y0), x1 = Math.min(q.right, v.x1), y1 = Math.min(q.bottom, v.y1); if (x1 - x0 < 3 || y1 - y0 < 3) continue; const t = document.elementFromPoint((x0 + x1) / 2, (y0 + y1) / 2); const pe = getComputedStyle(el).pointerEvents === 'none'; if (t && !rel(t, el) && !pe && !(getComputedStyle(t).pointerEvents === 'none')) { continue; } texts.push({ el, x0, y0, x1, y1 }); } }
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) { const a = texts[i], b = texts[j]; if (rel(a.el, b.el)) continue; const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0); if (ox > 3 && oy > 4) R.text.push(nm(a.el) + ' × ' + nm(b.el)); }
  // 3) 文字が切れている
  for (const el of scope.querySelectorAll('*')) { if (!shown(el) || /^(SELECT|INPUT|TEXTAREA|svg|CANVAS)$/i.test(el.tagName) || el.closest('svg')) continue; if (![...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())) continue; const s = getComputedStyle(el); const v = visRect(el); if (!v) continue;
    if (el.scrollWidth > el.clientWidth + 1 && /(hidden|clip)/.test(s.overflowX)) R.clip.push(nm(el) + (s.textOverflow === 'ellipsis' ? '（…で省略）' : '（横に切れる）') + ` ${el.scrollWidth}>${el.clientWidth}`);
    else if (el.scrollHeight > el.clientHeight + 3 && /(hidden|clip)/.test(s.overflowY) && el.clientHeight > 0) R.clip.push(nm(el) + '（下が切れる）' + ` ${el.scrollHeight}>${el.clientHeight}`); }
  for (const k of ['cover', 'text', 'clip', 'off']) R[k] = [...new Set(R[k])];
  return R;
};
(async () => { const b = await chromium.launch(); const all = {};
  for (const [name, w, h, touch] of SIZES) { all[name] = {};
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch && w < 700, serviceWorkers: 'block', permissions: [] }); const p = await ctx.newPage(); p.on('dialog', (d) => d.dismiss().catch(() => {})); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    const fresh = async () => { await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(700); await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d && d.open) d.close(); loadSong(sampleSong()); selectTrack(0); }); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500); };
    const take = async (state) => { await p.waitForTimeout(450); const r = await p.evaluate(AUDIT).catch((e) => ({ err: e.message })); all[name][state] = r; const n = r.err ? 1 : r.cover.length + r.text.length + r.clip.length + r.off.length + (r.hscroll ? 1 : 0); if (n) await p.screenshot({ path: `${OUT}/${name}_${state}.png` }).catch(() => {}); };
    await fresh(); await take('00マス目');
    await p.evaluate(() => { setView('score'); ui.sc.input = true; renderScoreEdit(); }); await take('01楽譜_入力');
    await p.evaluate(() => { ui.sc.cursor = 192 * 5 + 48; renderScoreEdit(); }); await take('02楽譜_2段目');
    await p.evaluate(() => { selectTrack(2); setView('roll'); }); await take('03コード伴奏'); await p.evaluate(() => { selectTrack(3); }); await take('04ドラム');
    await p.evaluate(() => { const m = [...document.querySelectorAll('.trk .more, .track .more, [data-act=more]')].find((x) => x.offsetWidth); if (m) m.click(); }); await take('05トラックのメニュー');
    for (const d of ['dlgStart', 'dlgHelp', 'dlgKeys', 'dlgTheme']) { await fresh(); await p.evaluate((d) => { const x = document.querySelector('#' + d); if (x && !x.open) x.showModal(); }, d); await take('dlg_' + d); }
    const ids = await p.evaluate(() => [...document.querySelectorAll('button[id^=btn]')].map((x) => x.id));
    for (const id of [...new Set(ids)]) { if (SKIP.test(id)) continue; await fresh(); const ok = await p.evaluate((id) => { const x = document.getElementById(id); if (!x || x.disabled) return false; x.click(); return true; }, id).catch(() => false); if (ok) await take('btn_' + id); }
    all[name]._errs = errs.slice(0, 5); await ctx.close(); console.log('done', name);
    fs.writeFileSync(OUT + '/audit.json', JSON.stringify(all, null, 1)); }
  await b.close(); })();
