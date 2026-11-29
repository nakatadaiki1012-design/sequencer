// カトカトーンのファイル（.ktk）：読みこむ → 書き出す → もう一度読みこむ と、音がかわらない
// 使い方：node tools/ktk_test.js [カトカトーンのファイル]（なければ、その場で小さな .ktk を作る）
const { chromium } = require('playwright');
const fs = require('fs');
const zlib = require('zlib');
const os = require('os');
const path = require('path');
const F = process.argv[2];
function makeKtk() {
  // 小さな曲：2トラック（クラリネット・ピアノ）、4/4、2小節
  const d = {
    BPM: 132, swing: 0, swingSubdivision: 8, timeSignature: [4, 4], keyNumber: 2, songName: 'ためし', trackUIOrderMap: [0, 1, 2],
    instrumentTracks: [
      { gadgetType: 1, programNumber: 18, gainValue: 0.6, instrumentTrackOnOff: true, programName: 'クラリネット' },
      { gadgetType: 1, programNumber: 0, gainValue: 0.8, instrumentTrackOnOff: false, programName: 'ピアノ' },
      { gadgetType: 0, programNumber: 0, gainValue: 0.8, instrumentTrackOnOff: true, programName: '' },
    ],
    seqData: [
      [{ noteData: [{ timing: 0, length: 192, pitch: 74 }, { timing: 192, length: 96, pitch: 76 }, { timing: 672, length: 384, pitch: 78 }] }, { noteData: [{ timing: 24, length: 24, pitch: 79 }] }],
      [{ noteData: [{ timing: 0, length: 768, pitch: 50 }] }, { noteData: [] }],
      [{ noteData: [] }, { noteData: [] }],
    ],
    ruleTrackData: [{}, {}],
  };
  const raw = Buffer.from(JSON.stringify(d));
  const comp = zlib.deflateRawSync(raw);
  const name = Buffer.from('zipInside');
  const crc = zlib.crc32 ? zlib.crc32(raw) : 0;
  const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(crc >>> 0, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(name.length, 26);
  const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(crc >>> 0, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(0, 42);
  const off = 30 + name.length + comp.length;
  const cd = Buffer.concat([ch, name]);
  const eo = Buffer.alloc(22); eo.writeUInt32LE(0x06054b50, 0); eo.writeUInt16LE(1, 8); eo.writeUInt16LE(1, 10); eo.writeUInt32LE(cd.length, 12); eo.writeUInt32LE(off, 16);
  const p = path.join(os.tmpdir(), 'ktk_test_in.ktk');
  fs.writeFileSync(p, Buffer.concat([Buffer.from('ktk '), lh, name, comp, cd, eo]));
  return { p, d };
}
// .ktk の中身（JSON）をとり出す（node で）
function readKtkJson(buf) {
  const z = buf.indexOf(Buffer.from([0x50, 0x4b, 3, 4]));
  const b = buf.subarray(z);
  const method = b.readUInt16LE(8);
  const cs = b.readUInt32LE(18);
  const st = 30 + b.readUInt16LE(26) + b.readUInt16LE(28);
  const data = b.subarray(st, st + cs);
  return JSON.parse((method === 8 ? zlib.inflateRawSync(data) : data).toString('utf8'));
}
const notesOf = (d) => d.seqData.map((tr, i) => ({ g: (d.instrumentTracks[i] || {}).gadgetType, n: tr.flatMap((bar, b) => bar.noteData.map((n) => `${b}:${n.timing}:${n.length}:${n.pitch}`)).sort().join(',') })).filter((x) => x.n || x.g === 1).map((x) => x.n);
(async () => {
  let file = F;
  let orig;
  if (file && fs.existsSync(file)) orig = readKtkJson(fs.readFileSync(file));
  else { const m = makeKtk(); file = m.p; orig = m.d; }
  const b = await chromium.launch();
  const p = await b.newPage({ acceptDownloads: true });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/?notour');
  await p.waitForTimeout(900);
  await p.evaluate(() => { const d = document.querySelector('#dlgStart'); if (d.open) d.close(); });
  await p.setInputFiles('#fileIn', file);
  await p.waitForFunction(() => song.tracks.length && /カトカトーン/.test(document.body.innerText + (document.querySelector('.toast') || {}).textContent), null, { timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(500);
  const out = {};
  const info = await p.evaluate(() => ({ title: song.title, bpm: song.bpm, bars: song.bars, key: song.key, meter: song.meter.join('/'), tracks: song.tracks.map((t) => `${t.name}/${t.inst}/${t.notes ? t.notes.length : '-'}${t.mute ? '/消音' : ''}`) }));
  out['読みこんだ曲'] = info;
  out['曲名'] = info.title === orig.songName;
  out['テンポ'] = info.bpm === orig.BPM;
  out['小節の数'] = info.bars === Math.max(...orig.seqData.map((t) => t.length));
  const dl = p.waitForEvent('download');
  await p.evaluate(() => exportKtk());
  const d = await dl;
  const outPath = path.join(os.tmpdir(), 'ktk_test_out.ktk');
  await d.saveAs(outPath);
  const buf = fs.readFileSync(outPath);
  out['はじめが ktk'] = buf.subarray(0, 4).toString() === 'ktk ';
  const back = readKtkJson(buf);
  out['書き出した音が、もとと同じ'] = JSON.stringify(notesOf(back)) === JSON.stringify(notesOf(orig));
  out['楽器の番号が、もとと同じ'] = JSON.stringify(back.instrumentTracks.filter((x) => x.gadgetType === 1).map((x) => [x.programNumber, x.programName])) === JSON.stringify(orig.instrumentTracks.filter((x) => x.gadgetType === 1 || notesOf({ seqData: [orig.seqData[orig.instrumentTracks.indexOf(x)]], instrumentTracks: [x] }).some(Boolean)).map((x) => [x.programNumber, x.programName]));
  out['テンポ・拍子・調が、もとと同じ'] = back.BPM === orig.BPM && String(back.timeSignature) === String(orig.timeSignature) && back.keyNumber === orig.keyNumber;
  out['消音が、もとと同じ'] = JSON.stringify(back.instrumentTracks.filter((x) => x.gadgetType === 1).map((x) => x.instrumentTrackOnOff)) === JSON.stringify(orig.instrumentTracks.filter((x) => x.gadgetType === 1).map((x) => x.instrumentTrackOnOff));
  // 書き出したものを、もう一度読みこめる
  await p.setInputFiles('#fileIn', outPath);
  await p.waitForTimeout(800);
  out['もう一度読みこめる'] = await p.evaluate((n) => song.tracks.reduce((a, t) => a + (t.notes ? t.notes.length : 0), 0) === n, notesOf(orig).join(',').split(',').filter(Boolean).length);
  console.log(JSON.stringify({ ...out, errs }, null, 1));
  await b.close();
})();
