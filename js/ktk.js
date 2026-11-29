// カトカトーンのファイル（.ktk）を読む・書く
// ファイルの作り：はじめに「ktk 」の4文字、そのあとに zip。zip の中の「zipInside」が、曲の中身（JSON）
//   BPM・timeSignature [分子, 分母]・keyNumber・songName・swing・swingSubdivision
//   instrumentTracks[i] = { gadgetType（1＝楽器）, programNumber, programName, gainValue, instrumentTrackOnOff }
//   seqData[i][小節] = { noteData: [{ timing（小節の頭から）, length, pitch }] }（4分音符＝192）
//   ruleTrackData[小節]：小節ごとのきまり（とちゅうで変わるとき）
//   trackUIOrderMap：トラックをならべる順番
const KtkFile = (() => {
  const KQ = 192; // カトカトーンの4分音符の長さ
  const Q = 48; // このアプリの4分音符の長さ
  // カトカトーンの楽器の番号（わかっているものだけ）。ほかの楽器は、名前で合わせる
  const PROG = { piano: [0, 'ピアノ'], strings: [9, 'ストリングス'], clarinet: [18, 'クラリネット'] };
  const enc = new TextEncoder();

  async function inflateRaw(data) {
    if (typeof DecompressionStream === 'undefined') throw new Error('このブラウザでは、このファイルを開けません');
    const s = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  // zip の中から1つ目のファイルをとり出す
  async function unzipFirst(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('ファイルがこわれています');
    let p = dv.getUint32(eocd + 16, true);
    const count = dv.getUint16(eocd + 10, true);
    const names = new TextDecoder();
    let pick = null;
    for (let k = 0; k < count; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('ファイルがこわれています');
      const ent = { method: dv.getUint16(p + 10, true), csize: dv.getUint32(p + 20, true), off: dv.getUint32(p + 42, true) };
      const nlen = dv.getUint16(p + 28, true);
      ent.name = names.decode(bytes.subarray(p + 46, p + 46 + nlen));
      if (!pick || ent.name === 'zipInside') pick = ent;
      p += 46 + nlen + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
    }
    if (!pick) throw new Error('ファイルに曲が入っていません');
    const st = pick.off + 30 + dv.getUint16(pick.off + 26, true) + dv.getUint16(pick.off + 28, true);
    const data = bytes.subarray(st, st + pick.csize);
    if (pick.method === 0) return data;
    if (pick.method === 8) return inflateRaw(data);
    throw new Error('このファイルの圧縮のしかたには対応していません');
  }

  // 楽器：番号でわかるものは番号で、ほかは名前で合わせる
  function instOf(prog, name, INSTRUMENTS) {
    for (const [id, [n]] of Object.entries(PROG)) if (n === prog && (!name || name === PROG[id][1])) return id;
    const nm = String(name || '').trim();
    if (nm) {
      const ent = Object.entries(INSTRUMENTS);
      const hit = ent.find(([, v]) => v === nm) || ent.find(([, v]) => v.startsWith(nm) || nm.startsWith(v)) || ent.find(([, v]) => v.includes(nm) || nm.includes(v));
      if (hit) return hit[0];
      const KW = [[/ストリング|弦/, 'strings'], [/バイオリン|ヴァイオリン/, 'violin'], [/ベース/, 'ebass'], [/ギター/, 'guitar'], [/オルガン/, 'organ'], [/ピアノ/, 'piano'], [/サックス|サクソ/, 'sax'], [/フルート/, 'flute'], [/トランペット/, 'trumpet'], [/シンセ/, 'synth1'], [/コーラス|声/, 'choir'], [/ブラス/, 'brassens'], [/ハーモニカ/, 'kenhamo'], [/リコーダー|笛/, 'recorder'], [/木琴|マリンバ/, 'marimba'], [/鉄琴|グロッケン/, 'glocken']];
      for (const [re, id] of KW) if (re.test(nm) && INSTRUMENTS[id]) return id;
    }
    return 'piano';
  }

  // .ktk → このアプリの曲
  async function read(buf, fileName, INSTRUMENTS) {
    const bytes = new Uint8Array(buf);
    const z = bytes.findIndex((b, i) => b === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 3 && bytes[i + 3] === 4);
    if (z < 0) throw new Error('カトカトーンのファイルではないようです');
    const json = new TextDecoder().decode(await unzipFirst(bytes.subarray(z)));
    let d;
    try { d = JSON.parse(json); } catch (e) { throw new Error('ファイルの中身が読めません'); }
    if (!d || !Array.isArray(d.seqData)) throw new Error('カトカトーンの曲が見つかりません');
    const ts = Array.isArray(d.timeSignature) && d.timeSignature[0] > 0 && d.timeSignature[1] > 0 ? [d.timeSignature[0] | 0, d.timeSignature[1] | 0] : [4, 4];
    const bars = Math.max(1, ...d.seqData.map((t) => (Array.isArray(t) ? t.length : 0)));
    const rules = Array.isArray(d.ruleTrackData) ? d.ruleTrackData : [];
    // 小節の頭（とちゅうで拍子が変わってもよいように）
    const meters = {};
    const tempos = {};
    const keys = {};
    const starts = [0];
    let m = ts;
    for (let b = 0; b < bars; b++) {
      const r = rules[b] || {};
      if (b > 0 && Array.isArray(r.timeSignature) && r.timeSignature[0] > 0 && r.timeSignature[1] > 0 && String(r.timeSignature) !== String(m)) { m = [r.timeSignature[0] | 0, r.timeSignature[1] | 0]; meters[b] = m; }
      if (b > 0 && +r.BPM > 0) tempos[b] = Math.round(+r.BPM);
      if (b > 0 && Number.isFinite(+r.keyNumber) && r.keyNumber !== '') keys[b] = { key: (((+r.keyNumber) % 12) + 12) % 12, minor: false };
      starts.push(starts[b] + (m[0] * KQ * 4) / m[1]);
    }
    const toT = (k) => Math.round((k * Q) / KQ);
    const order = Array.isArray(d.trackUIOrderMap) && d.trackUIOrderMap.length === d.seqData.length ? d.trackUIOrderMap : d.seqData.map((_, i) => i);
    const tracks = [];
    let unknown = 0;
    for (const i of order) {
      const info = (d.instrumentTracks || [])[i] || {};
      const notes = [];
      (d.seqData[i] || []).forEach((bar, b) => {
        for (const n of (bar && bar.noteData) || []) {
          if (!Number.isFinite(+n.timing) || !Number.isFinite(+n.pitch) || !(+n.length > 0)) continue;
          notes.push({ s: toT(starts[b] + +n.timing), p: Math.max(0, Math.min(127, Math.round(+n.pitch))), l: Math.max(1, toT(+n.length)) });
        }
      });
      if (!notes.length && info.gadgetType !== 1) continue; // つかっていないトラック
      if (info.gadgetType !== 1) unknown++;
      const inst = instOf(info.programNumber, info.programName, INSTRUMENTS);
      notes.sort((a, b) => a.s - b.s || a.p - b.p);
      tracks.push({
        type: 'melody', name: (info.programName || INSTRUMENTS[inst] || 'トラック').slice(0, 20), inst, notes,
        vol: Number.isFinite(+info.gainValue) ? Math.max(0, Math.min(1, +info.gainValue)) : 0.8,
        mute: info.instrumentTrackOnOff === false,
        ktk: { prog: info.programNumber, name: info.programName || '', inst }, // 書き出すとき、もとの楽器の番号にもどす
      });
    }
    if (!tracks.length) tracks.push({ type: 'melody', name: 'メロディ', inst: 'piano', notes: [] });
    const sw = +d.swing || 0;
    return {
      song: {
        v: 2, title: String(d.songName || String(fileName || '').replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '') || 'カトカトーンの曲').slice(0, 60),
        bpm: Math.max(20, Math.min(300, Math.round(+d.BPM || 120))), meter: ts, bars, key: ((((+d.keyNumber || 0) % 12) + 12) % 12), scale: 'major',
        swing: sw > 1 ? Math.min(1, sw / 100) : Math.max(0, sw), swingUnit: +d.swingSubdivision === 16 ? 12 : 24,
        tempos, meters, keys, tracks,
      },
      unknown,
    };
  }

  // このアプリの曲 → .ktk（opts：{ starts（小節の頭）, meterAt(b) } ）
  function write(song, opts) {
    const { starts, meterAt, INSTRUMENTS } = opts;
    const bars = song.bars;
    const toK = (t) => Math.round((t * KQ) / Q);
    const mel = song.tracks.filter((t) => t.type === 'melody');
    const skipped = song.tracks.filter((t) => t.type !== 'melody').map((t) => t.name);
    const guess = [];
    const N = Math.max(8, mel.length);
    const barOf = (t) => { let lo = 0, hi = bars - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= t) lo = mid; else hi = mid - 1; } return lo; };
    const instrumentTracks = [];
    const seqData = [];
    for (let i = 0; i < N; i++) {
      const t = mel[i];
      const bs = Array.from({ length: bars }, () => ({ noteData: [] }));
      if (!t) { instrumentTracks.push({ gadgetType: 0, programNumber: 0, gainValue: 0.7952755905511811, instrumentTrackOnOff: true, programName: '' }); seqData.push(bs); continue; }
      let prog, pname;
      if (t.ktk && t.ktk.inst === t.inst && Number.isFinite(+t.ktk.prog)) { prog = +t.ktk.prog; pname = t.ktk.name; }
      else if (PROG[t.inst]) [prog, pname] = PROG[t.inst];
      else { [prog, pname] = PROG.piano; guess.push(`${t.name}（${INSTRUMENTS[t.inst] || t.inst}）`); }
      for (const n of t.notes) {
        const b = barOf(n.s);
        bs[b].noteData.push({ timing: toK(n.s - starts[b]), length: Math.max(1, toK(n.l)), pitch: n.p });
      }
      for (const x of bs) x.noteData.sort((a, c) => a.timing - c.timing || a.pitch - c.pitch);
      instrumentTracks.push({ gadgetType: 1, programNumber: prog, gainValue: Math.max(0, Math.min(1, t.vol == null ? 0.8 : +t.vol)), instrumentTrackOnOff: !t.mute, programName: pname });
      seqData.push(bs);
    }
    const ruleTrackData = Array.from({ length: bars }, (_, b) => {
      const r = {};
      if (b > 0 && song.meters && song.meters[b]) r.timeSignature = meterAt(b).slice();
      if (b > 0 && song.tempos && song.tempos[b]) r.BPM = song.tempos[b];
      if (b > 0 && song.keys && song.keys[b]) r.keyNumber = song.keys[b].key;
      return r;
    });
    const d = {
      BPM: song.bpm, swing: song.swing ? Math.round(song.swing * 100) : 0, swingSubdivision: song.swingUnit === 12 ? 16 : 8,
      timeSignature: song.meter.slice(), keyNumber: song.key || 0, numberOfDisplayedTracks: Math.min(N, Math.max(1, mel.length)), songName: song.title || '',
      trackUIOrderMap: Array.from({ length: N }, (_, i) => i), masterGainValue: 1, EQLow: 0.5, EQMid: 0.5, EQHigh: 0.5,
      instrumentTracks, seqData, ruleTrackData,
      activeRange: [1, bars], activeDetailRange: [1, 1], loopRange: [1, 1], activeTrackNumber: 0,
      pianoRollScrollPositions: Array(N).fill(0.4), sharpOrFlat: 'sharp', otamachopIndexArr: Array(N).fill(0), magnifyIndexArr: Array(N).fill(2),
      canvasNumberOfReallyDisplayedTracks: Math.min(N, Math.max(1, mel.length)), canvasScrollPosition: 0, pianorollKeyboardFilter: Array(12).fill(true),
      oneTrackView: false, songChartShownPosition: 0, stretchOrMove: 'stretch', showRuleTrack: false, metronomeOn: false, metronomeVolume: 0.5, metronomeSoundId: 0, loopOn: false, enableNumberOfTracks: true,
    };
    return { json: enc.encode(JSON.stringify(d)), skipped, guess };
  }
  return { read, write, PROG };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = KtkFile;
