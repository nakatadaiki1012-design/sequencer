// カトカトーンのファイル（.ktk）を読む・書く
// ファイルの作り：はじめに「ktk 」の4文字、そのあとに zip。zip の中の「zipInside」が、曲の中身（JSON）
//   BPM（30〜210）・swing（0〜100）・swingSubdivision（8 か 16）・timeSignature [分子, 分母]・keyNumber（調の番号）・songName
//   instrumentTracks[i] = { gadgetType（0＝なし・1＝楽器・2＝ドラム）, programNumber, programName, gainValue, instrumentTrackOnOff }
//   seqData[i][小節] = { noteData: [{ timing（小節の頭から）, length, pitch }] }（4分音符＝192）
//     ドラム：pitch 36〜43 が、ドラムのならびの下から上（36＝いちばん下）
//   ruleTrackData[小節] = { bpm, swing, key, timeSignature }（その小節から変わるものだけ）
//   trackUIOrderMap：トラックをならべる順番。トラックは8つまで
const KtkFile = (() => {
  const KQ = 192; // カトカトーンの4分音符の長さ
  const Q = 48; // このアプリの4分音符の長さ
  const MAXTR = 8;
  // カトカトーンの楽器（番号：名前）。番号は、カトカトーンの楽器の一覧の順番
  const PROGS = { 0: 'ピアノ', 1: 'エレクトリックピアノ１', 2: 'エレクトリックピアノ２', 3: 'クラビネット', 4: 'チェンバロ', 5: 'オルガン', 6: 'パイプオルガン', 7: 'アコーディオン', 8: '鍵盤ハーモニカ', 9: 'ストリングス', 10: 'ピチカート', 11: 'アコースティックベース', 12: 'ブラスアンサンブル', 13: 'トランペット', 14: 'トロンボーン', 15: 'ホルン', 16: 'チューバ', 17: 'サクソフォーン', 18: 'クラリネット', 19: 'オーボエ', 20: 'ファゴット', 21: 'フルート', 22: 'リコーダー', 23: '木琴', 24: '鉄琴', 25: 'ハープ', 26: 'チューブラーベル', 27: 'ティンパニ', 28: 'シンセサイザー１', 29: 'シンセサイザー２', 30: 'シンセサイザー３', 31: 'シンセサイザー４', 32: 'シンセサイザー５', 33: 'シンセサイザー６', 34: 'シンセサイザー７', 35: 'シンセリード１', 36: 'シンセリード２', 37: 'シンセリード３', 38: 'シンセリード４', 39: 'シンセリード５', 40: 'シンセリード６', 41: 'シンセリード７', 42: 'シンセベース１', 43: 'シンセベース２', 44: 'シンセベース３', 45: 'シンセベース４', 46: 'シンセベース５', 47: 'シンセベース６', 48: 'シンセベース７', 49: 'アコースティックギター', 50: 'エレクトリックギター', 51: 'ロックギター', 52: 'ウクレレ', 53: 'エレクトリックベース', 54: '尺八', 55: '箏', 56: '三味線', 57: '三線', 58: 'バグパイプ', 59: 'スチールドラム', 60: 'コーラス' };
  // カトカトーンの番号 → このアプリの楽器
  // シンセ・リード・シンセベース（各7種類）は、1つずつ べつの音にしてある（カトカトーンの音をはかって、立ち上がり・のび・倍音を近づけた音）
  const FROM = { 0: 'piano', 1: 'epiano', 2: 'epiano2', 3: 'clavinet', 4: 'harpsichord', 5: 'organ', 6: 'pipeorgan', 7: 'accordion', 8: 'kenhamo', 9: 'strings', 10: 'pizz', 11: 'acbass', 12: 'brassens', 13: 'trumpet', 14: 'trombone', 15: 'horn', 16: 'tuba', 17: 'sax', 18: 'clarinet', 19: 'oboe', 20: 'bassoon', 21: 'flute', 22: 'recorder', 23: 'xylophone', 24: 'glocken', 25: 'harp', 26: 'tubularbell', 27: 'timpani', 28: 'synth8', 29: 'synth9', 30: 'synth10', 31: 'synth4', 32: 'synth5', 33: 'synth6', 34: 'synth7', 35: 'lead7', 36: 'lead3', 37: 'lead8', 38: 'lead9', 39: 'lead10', 40: 'lead2', 41: 'lead11', 42: 'sbass3', 43: 'sbass12', 44: 'sbass7', 45: 'sbass8', 46: 'sbass9', 47: 'sbass10', 48: 'sbass11', 49: 'steelguitar', 50: 'eguitar', 51: 'rockguitar', 52: 'ukulele', 53: 'ebass', 54: 'shakuhachi', 55: 'koto', 56: 'shamisen', 57: 'sanshin', 58: 'bagpipe', 59: 'steeldrum', 60: 'choir' };
  // このアプリの楽器 → カトカトーンの番号（同じ楽器がないときは、近い楽器）
  const TO = {};
  for (const [n, id] of Object.entries(FROM)) if (TO[id] == null) TO[id] = +n;
  // 電子音は、カトカトーンでいちばん近い音へ（はかってえらんだ）
  Object.assign(TO, { synth1: 31, synth2: 28, synth3: 30, synthbell: 28, lead1: 38, lead2: 40, lead3: 36, chip: 40, chip2: 40, sbass1: 43, sbass2: 43, sbass3: 42 });
  TO.shinobue = TO.shakuhachi; // カトカトーンに篠笛はないので、尺八にする
  const NEAR = { violin: 9, viola: 9, cello: 9, contrabass: 11, piccolo: 21, ocarina: 22, marimba: 23, vibraphone: 24, celesta: 24, musicbox: 24, kalimba: 24, guitar: 49, taikodrum: 27 };
  // ドラム：カトカトーンのキット（番号）ごとに、pitch 36〜43 の音 → このアプリのドラムの音
  const KITS = {
    0: ['kick', 'snare', 'hihat', 'ohat', 'tomL', 'tomH', 'ride', 'crash'], // ドラムキット１
    1: ['kick2', 'snare2', 'hihat2', 'ohat2', 'tomL2', 'tomH2', 'ride2', 'crash2'], // ドラムキット２
    2: ['odaiko', 'kodaiko', 'awase', 'tamb', 'castanet', 'suzu', 'triangle', 'triMute'], // 音楽室キット
    3: ['woodL', 'woodH', 'bongoL', 'bongoH', 'congaL', 'congaH', 'congaM', 'cowbell'], // パーカッションキット１
    4: ['maracas', 'clave', 'guiro', 'shaker', 'agogoL', 'agogoH', 'gong', 'clap'], // パーカッションキット２
    5: ['chodaiko', 'fuchi', 'okedo', 'shime', 'otsuzumi', 'kotsuzumi', 'kakegoe', 'hyoshigi'], // パーカッションキット３（和）
    6: ['orch1', 'orch2', 'airhorn', 'roll', 'dog', 'cat', 'beam', 'laugh'], // パーカッションキット４（効果音）
    7: ['kick808', 'snareE', 'hihatE', 'ohatE', 'tomE', 'percE', 'clapE', 'crashE'], // EDMキット１
    8: ['kickE2', 'snareE2', 'hihatE2', 'ohatE2', 'tomE2', 'percE2', 'clapE2', 'crashE2'], // EDMキット２
    9: ['kickE3', 'snareE3', 'hihatE3', 'ohatE3', 'tomLE3', 'tomHE3', 'clapE3', 'crashE3'], // EDMキット３
  };
  // カトカトーンにない音は、書き出すとき、同じ場所の音にする（前からの書き出しと同じ場所）
  const KIT_ALT = { pop: 'dog', whistle: 'cat', jump: 'laugh', kane: 'kakegoe' };
  const KIT_NAMES = ['ドラムキット１', 'ドラムキット２', '音楽室キット', 'パーカッションキット１', 'パーカッションキット２', 'パーカッションキット３', 'パーカッションキット４', 'EDMキット１', 'EDMキット２', 'EDMキット３'];
  const KIT_OF = { 0: 'drums', 1: 'drums2', 2: 'school', 3: 'perc1', 4: 'perc2', 5: 'wa', 6: 'fx', 7: 'edm', 8: 'edm2', 9: 'edm3' }; // このアプリのキット
  const KIT_TO = { drums: 0, drums2: 1, school: 2, perc1: 3, perc2: 4, wa: 5, fx: 6, edm: 7, edm2: 8, edm3: 9 };
  // 調の番号：0〜11＝長調（ハ・変ニ・ニ…）、12〜23＝短調（ハ・嬰ハ・ニ…）、24＝嬰ヘ長調、25＝嬰ニ短調
  const keyFrom = (k) => { k = Math.round(+k) || 0; if (k === 24) return { key: 6, minor: false }; if (k === 25) return { key: 3, minor: true }; return k >= 12 && k < 24 ? { key: k - 12, minor: true } : { key: ((k % 12) + 12) % 12, minor: false }; };
  const keyTo = (key, minor) => (minor ? 12 : 0) + ((((key | 0) % 12) + 12) % 12);
  const enc = new TextEncoder();

  async function inflateRaw(data) {
    if (typeof DecompressionStream === 'undefined') throw new Error('このブラウザでは、このファイルを開けません');
    const s = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  // zip の中から「zipInside」（なければ1つ目のファイル）をとり出す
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

  // .ktk → このアプリの曲
  async function read(buf, fileName, INSTRUMENTS) {
    const bytes = new Uint8Array(buf);
    let z = -1;
    for (let i = 0; i < Math.min(bytes.length - 3, 64); i++) if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 3 && bytes[i + 3] === 4) { z = i; break; }
    let json;
    if (z >= 0) json = new TextDecoder().decode(await unzipFirst(bytes.subarray(z)));
    else json = new TextDecoder().decode(bytes); // zip にしていない（中身だけの）ファイル
    let d;
    try { d = JSON.parse(json); } catch (e) { throw new Error('カトカトーンのファイルではないようです'); }
    if (!d || !Array.isArray(d.seqData)) throw new Error('カトカトーンの曲が見つかりません');
    const okTS = (x) => Array.isArray(x) && x[0] > 0 && x[1] > 0;
    const ts = okTS(d.timeSignature) ? [d.timeSignature[0] | 0, d.timeSignature[1] | 0] : [4, 4];
    const bars = Math.max(1, ...d.seqData.map((t) => (Array.isArray(t) ? t.length : 0)));
    const rules = Array.isArray(d.ruleTrackData) ? d.ruleTrackData : [];
    const k0 = keyFrom(d.keyNumber);
    // 小節の頭（とちゅうで拍子が変わってもよいように）と、小節ごとのきまり
    const meters = {};
    const tempos = {};
    const keys = {};
    const starts = [0];
    let m = ts;
    for (let b = 0; b < bars; b++) {
      const r = rules[b] || {};
      if (okTS(r.timeSignature) && String(r.timeSignature) !== String(m)) { m = [r.timeSignature[0] | 0, r.timeSignature[1] | 0]; if (b > 0) meters[b] = m; }
      if (b > 0 && +r.bpm > 0) tempos[b] = Math.round(+r.bpm);
      if (b > 0 && r.key != null && r.key !== '' && Number.isFinite(+r.key)) keys[b] = keyFrom(r.key);
      starts.push(starts[b] + (m[0] * KQ * 4) / m[1]);
    }
    // 1小節目にきまりがあれば、曲全体のきまりにする
    const r0 = rules[0] || {};
    const meter0 = okTS(r0.timeSignature) ? [r0.timeSignature[0] | 0, r0.timeSignature[1] | 0] : ts;
    const toT = (k) => Math.round((k * Q) / KQ);
    const n = d.seqData.length;
    const order = Array.isArray(d.trackUIOrderMap) && d.trackUIOrderMap.length === n && new Set(d.trackUIOrderMap).size === n ? d.trackUIOrderMap : d.seqData.map((_, i) => i);
    const tracks = [];
    for (const i of order) {
      const info = (d.instrumentTracks || [])[i] || {};
      const gt = +info.gadgetType;
      const list = [];
      (d.seqData[i] || []).forEach((bar, b) => {
        for (const x of (bar && bar.noteData) || []) {
          if (!Number.isFinite(+x.timing) || !Number.isFinite(+x.pitch) || !(+x.length > 0)) continue;
          list.push({ s: toT(starts[b] + +x.timing), p: Math.max(0, Math.min(127, Math.round(+x.pitch))), l: Math.max(1, toT(+x.length)) });
        }
      });
      if (gt !== 1 && gt !== 2 && !list.length) continue; // つかっていないトラック
      const vol = Number.isFinite(+info.gainValue) ? Math.max(0, Math.min(1, +info.gainValue)) : 0.8;
      const mute = info.instrumentTrackOnOff === false;
      if (gt === 2) {
        // ドラム：音の高さ（36〜43）を、ドラムの音にする
        const kn = Math.max(0, Math.min(9, Math.round(+info.programNumber) || 0));
        const map = KITS[kn];
        const grid = {};
        for (const x of list) { const id = map[x.p - 36]; if (!id) continue; (grid[id] = grid[id] || {})[x.s] = 1; }
        tracks.push({ type: 'drum', name: (info.programName || KIT_NAMES[kn] || 'ドラム').slice(0, 20), kit: KIT_OF[kn], grid, vol, mute, ktk: { gt: 2, prog: kn, name: info.programName || KIT_NAMES[kn] } });
        continue;
      }
      let inst = FROM[+info.programNumber];
      if (!inst || !INSTRUMENTS[inst]) inst = 'piano';
      list.sort((a, b) => a.s - b.s || a.p - b.p);
      tracks.push({
        type: 'melody', name: (info.programName || PROGS[+info.programNumber] || INSTRUMENTS[inst] || 'トラック').slice(0, 20), inst, notes: list, vol, mute,
        ktk: { gt: 1, prog: +info.programNumber, name: info.programName || PROGS[+info.programNumber] || '', inst }, // 書き出すとき、もとの楽器の番号にもどす
      });
    }
    if (!tracks.length) tracks.push({ type: 'melody', name: 'メロディ', inst: 'piano', notes: [] });
    // スウィング：カトカトーンの 50 が、このアプリの 1（3連符のはね）と同じ。カトカトーンの 100 は、このアプリの 2（もっと強くはねる）
    const sw = Math.max(0, Math.min(100, +d.swing || 0));
    return {
      song: {
        v: 2, title: String(d.songName || String(fileName || '').replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '') || 'カトカトーンの曲').slice(0, 60),
        bpm: Math.max(20, Math.min(300, Math.round(+r0.bpm || +d.BPM || 120))), meter: meter0, bars, key: (r0.key != null ? keyFrom(r0.key) : k0).key, scale: (r0.key != null ? keyFrom(r0.key) : k0).minor ? 'minor' : 'major',
        swing: sw / 50, swingUnit: +d.swingSubdivision === 16 ? 12 : 24,
        tempos, meters, keys, tracks,
        // 全体の音量（カトカトーンの 1 ＝ このアプリのふつうの 0.9）
        master: Number.isFinite(+d.masterGainValue) ? Math.max(0, Math.min(1.5, +d.masterGainValue * 0.9)) : 0.9,
      },
      unknown: 0,
    };
  }

  // このアプリの曲 → .ktk（opts：{ starts（小節の頭）, meterAt(b), INSTRUMENTS, minor（曲が短調か） }）
  function write(song, opts) {
    const { starts, meterAt, INSTRUMENTS } = opts;
    const bars = song.bars;
    const toK = (t) => Math.round((t * KQ) / Q);
    const usable = song.tracks.filter((t) => t.type === 'melody' || t.type === 'drum');
    const outT = usable.slice(0, MAXTR);
    const skipped = song.tracks.filter((t) => t.type === 'chord').map((t) => t.name).concat(usable.slice(MAXTR).map((t) => t.name));
    const near = [];
    const barOf = (t) => { let lo = 0, hi = bars - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= t) lo = mid; else hi = mid - 1; } return lo; };
    const instrumentTracks = [];
    const seqData = [];
    for (let i = 0; i < MAXTR; i++) {
      const t = outT[i];
      const bs = Array.from({ length: bars }, () => ({ noteData: [] }));
      seqData.push(bs);
      if (!t) { instrumentTracks.push({ gadgetType: 0, programNumber: 0, gainValue: 101 / 127, instrumentTrackOnOff: true, programName: '' }); continue; }
      const gain = Math.max(0, Math.min(1, t.vol == null ? 0.8 : +t.vol));
      if (t.type === 'drum') {
        const kn = t.ktk && t.ktk.gt === 2 && KIT_OF[t.ktk.prog] === t.kit ? t.ktk.prog : KIT_TO[t.kit] != null ? KIT_TO[t.kit] : 0;
        const map = KITS[kn];
        const lost = new Set();
        for (const id in t.grid || {}) {
          let pi = map.indexOf(id);
          if (pi < 0 && KIT_ALT[id]) pi = map.indexOf(KIT_ALT[id]);
          for (const s in t.grid[id]) {
            if (+s >= starts[bars]) continue;
            if (pi < 0) { lost.add(id); continue; }
            const b = barOf(+s);
            bs[b].noteData.push({ timing: toK(+s - starts[b]), length: KQ / 4, pitch: 36 + pi });
          }
        }
        for (const x of bs) x.noteData.sort((a, c) => a.timing - c.timing || a.pitch - c.pitch);
        if (lost.size) near.push(`${t.name}の一部の音（${lost.size}種類）`);
        instrumentTracks.push({ gadgetType: 2, programNumber: kn, gainValue: gain, instrumentTrackOnOff: !t.mute, programName: KIT_NAMES[kn] });
        continue;
      }
      let prog;
      if (t.ktk && t.ktk.gt === 1 && t.ktk.inst === t.inst && PROGS[t.ktk.prog]) prog = t.ktk.prog;
      else if (TO[t.inst] != null) prog = TO[t.inst];
      else { prog = NEAR[t.inst] != null ? NEAR[t.inst] : 0; near.push(`${t.name}（${INSTRUMENTS[t.inst] || t.inst}→${PROGS[prog]}）`); }
      for (const n of t.notes) {
        if (n.s >= starts[bars]) continue;
        const b = barOf(n.s);
        bs[b].noteData.push({ timing: toK(n.s - starts[b]), length: Math.max(1, toK(n.l)), pitch: n.p });
      }
      for (const x of bs) x.noteData.sort((a, c) => a.timing - c.timing || a.pitch - c.pitch);
      instrumentTracks.push({ gadgetType: 1, programNumber: prog, gainValue: gain, instrumentTrackOnOff: !t.mute, programName: PROGS[prog] });
    }
    const minor = !!opts.minor;
    const ruleTrackData = Array.from({ length: bars }, (_, b) => {
      const r = {};
      if (b > 0 && song.meters && song.meters[b]) r.timeSignature = meterAt(b).slice();
      if (b > 0 && song.tempos && song.tempos[b]) r.bpm = Math.max(30, Math.min(210, Math.round(song.tempos[b])));
      if (b > 0 && song.keys && song.keys[b]) r.key = keyTo(song.keys[b].key, song.keys[b].minor);
      return r;
    });
    const nT = Math.max(1, outT.length);
    const d = {
      BPM: Math.max(30, Math.min(210, Math.round(song.bpm))), swing: Math.round(Math.max(0, Math.min(2, +song.swing || 0)) * 50), swingSubdivision: song.swingUnit === 12 ? 16 : 8,
      timeSignature: song.meter.slice(), keyNumber: keyTo(song.key, minor), numberOfDisplayedTracks: nT, songName: song.title || '',
      trackUIOrderMap: Array.from({ length: MAXTR }, (_, i) => i), masterGainValue: Math.max(0, Math.min(1, (song.master == null ? 0.9 : +song.master) / 0.9)), EQLow: 0.5, EQMid: 0.5, EQHigh: 0.5,
      instrumentTracks, seqData, ruleTrackData,
      activeRange: [1, Math.min(bars, 4)], activeDetailRange: [1, 1], loopRange: [1, 1], activeTrackNumber: 0,
      pianoRollScrollPositions: Array(MAXTR).fill(0.4805), sharpOrFlat: 'sharp', otamachopIndexArr: Array(MAXTR).fill(0), magnifyIndexArr: Array(MAXTR).fill(2),
      canvasNumberOfReallyDisplayedTracks: nT, canvasScrollPosition: 0, pianorollKeyboardFilter: Array(12).fill(true),
      oneTrackView: false, songChartShownPosition: 0, stretchOrMove: 'stretch', showRuleTrack: !!ruleTrackData.some((r) => Object.keys(r).length), metronomeOn: false, metronomeVolume: 0.5, metronomeSoundId: 0, loopOn: false, enableNumberOfTracks: true,
    };
    const warn = [];
    if (song.bpm > 210 || song.bpm < 30) warn.push(`テンポ ${song.bpm} は、カトカトーンでは ${d.BPM} になります`);
    return { json: enc.encode(JSON.stringify(d)), skipped, guess: near, warn };
  }
  return { read, write, PROGS, KITS };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = KtkFile;
