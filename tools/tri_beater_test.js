// 「S.Cym. w/Triangle beater」「Tam-t w/Triangle beater」：文字はそのまま。そこから、シンバル・タムタムを トライアングルのビーターの音（明るく、短く）で鳴らす。
// シンバル・タムタムの名前だけの文字（「C.Cym.」など）で、ふつうの音にもどる
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour'); await p.waitForTimeout(800);
  const af = process.env.AFX && fs.existsSync(process.env.AFX) ? fs.readFileSync(process.env.AFX, 'utf8') : null;
  const r = await p.evaluate(async (af) => {
    const d = document.querySelector('#dlgStart'); if (d.open) d.close();
    const kinds = ['S.Cym. w/Triangle beater', 'Tam-t w/Triangle beater', 'with triangle beaters', 'C.Cym.', 'S.Cym.', 'with Mallets', 'con sord.', 'Triangle'].map(techKind);
    const sr = 44100;
    const hit = async (id, opt) => { const ctx = new OfflineAudioContext(1, sr * 6, sr); Sound.playDrum(ctx, ctx.destination, id, 0.02, 0.8, true, opt); const x = (await ctx.startRendering()).getChannelData(0);
      const w = Math.round(0.05 * sr), e = []; for (let a = 0; a + w < x.length; a += w) { let q = 0; for (let i = a; i < a + w; i++) q += x[i] * x[i]; e.push(Math.sqrt(q / w)); }
      const pk = Math.max(...e), ip = e.indexOf(pk); let k = ip; while (k < e.length && e[k] > pk * 0.01) k++;
      // 明るさ：はじめ 0.3 秒の、となりの音の差（高い音が多いほど大きい）÷ 大きさ
      let dd = 0, aa = 0; for (let i = 1; i < Math.round(0.3 * sr); i++) { dd += Math.abs(x[i] - x[i - 1]); aa += Math.abs(x[i]); }
      return { len: +((k - ip) * 0.05).toFixed(2), bright: +(dd / aa).toFixed(3), pk: +pk.toFixed(3) }; };
    await Sound.Samples.loadDrums(new OfflineAudioContext(1, 100, 44100)).catch(() => {}); const realD = !!Sound.Samples.drumsReady();
    const cym = await hit('susCym'), cymT = await hit('susCym', { tri: true }), tt = await hit('tamtam'), ttT = await hit('tamtam', { tri: true }), sn = await hit('snare'), snT = await hit('snare', { tri: true });
    let afr = null;
    if (af) {
      const sg = await MusicXMLImport.readFile(new TextEncoder().encode(af).buffer, 'a.musicxml'); loadSong(sanitizeSong(JSON.parse(JSON.stringify(sg))));
      const p2 = song.tracks.find((t) => t.name === 'Percussion 2');
      const bOf = (t) => { const g = geo(); let k = 0; while (k + 1 < g.starts.length && g.starts[k + 1] <= t) k++; return k + 1; };
      const ev = eventList().filter((e) => e.tr === p2 && e.kind === 'drum');
      const tri = ev.filter((e) => e.tk && e.tk.tri).map((e) => bOf(e.t));
      const texts = p2.texts.map((x) => x.x);
      afr = { tri: tri.length, from: Math.min(...tri), to: Math.max(...tri), keep: texts.includes('S.Cym. w/Triangle beater') };
    }
    return { realD, kinds, cym, cymT, tt, ttT, sn, snT, afr };
  }, af);
  const ok = {
    '文字から：ビーター → tri、名前だけ → もどす、ほかの奏法は今までどおり': JSON.stringify(r.kinds) === JSON.stringify(['tri', 'tri', 'tri', 'triOff', 'triOff', 'mallet', 'mute', null]),
    'シンバル：明るく、短く': r.cymT.bright > r.cym.bright && r.cymT.len < r.cym.len * 0.8 && r.cymT.pk > r.cym.pk * 0.3,
    'タムタム：明るく、短く': r.ttT.bright > r.tt.bright && r.ttT.len < r.tt.len * 0.8 && r.ttT.pk > r.tt.pk * 0.3,
    'シンバル・タムタムでない打楽器は変わらない': JSON.stringify(r.sn) === JSON.stringify(r.snT),
    'アッフェローチェ：Percussion 2 の 212小節目から、C.Cym. と書いた 240小節目の前まで（文字はそのまま）': !r.afr || (r.afr.tri > 0 && r.afr.from >= 212 && r.afr.to < 240 && r.afr.keep),
    '録音で鳴らしてくらべた': r.realD === true,
    'エラーなし': errs.length === 0,
  };
  console.log(JSON.stringify(r)); console.log(JSON.stringify(ok, null, 1)); if (errs.length) console.log(errs); await b.close();
})();
