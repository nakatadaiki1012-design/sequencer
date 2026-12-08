"""楽器の録音を、MuseScore General（MIT、一部 CC0・パブリックドメイン）から作り直すスクリプト。

前の録音（FluidR3、モノラル 32kHz・48kbps・どれも 3.2 秒）より、
  ・音質を上げる：44.1kHz・64kbps（ピアノはステレオ 96kbps）
  ・長さを楽器に合わせる：ピアノなどは自然に消えるまで（最大 8 秒）。前は 3.2 秒で切れていた
  ・強弱で音色を変える：おもな生楽器は「弱く弾いた録音」（<音>p.mp3）も作る。強い音ほど明るい音色になる
  ・のばす楽器は、くりかえす所（ループ）をなめらかにつないでおき、その位置を index.json に書く

作るもの
  samples/mp3/<楽器>/<MIDI番号>.mp3    … 強く弾いた録音（前と同じ名前）
  samples/mp3/<楽器>/<MIDI番号>p.mp3   … 弱く弾いた録音（SOFT の楽器だけ）
  samples/mp3/index.json               … どの音があるか・弱い録音・ループの位置
  samples/<楽器>.js                    … file:// で開いたとき用（両方の録音を base64 で）
打楽器（drums）はそのまま使います。

使い方: python3 tools/build_samples_hq.py [サウンドフォント.sf2] [--only piano,violin]
必要なもの: fluidsynth（apt の fluidsynth）、pyfluidsynth、numpy、ffmpeg
サウンドフォント: apt の musescore-general-soundfont-lossless（/usr/share/sounds/sf2/MuseScore_General_Full.sf2）
"""
import base64, hashlib, json, os, subprocess, sys
import numpy as np
import fluidsynth

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
OUT = os.path.join(ROOT, 'samples', 'mp3')
SR = 44100
STEP = 3          # 3半音ごとに録音（間の音は高さをずらして鳴らす。前と同じ）
VEL_F, VEL_P = 100, 50   # 強い録音・弱い録音の強さ（MIDI）

# アプリの楽器ID: (GMの楽器番号, 低い音, 高い音)。音域は前と同じ
INSTS = {
    'piano': (0, 21, 108), 'epiano': (4, 28, 103), 'epiano2': (5, 28, 103), 'clavinet': (7, 36, 96),
    'harpsichord': (6, 29, 89), 'organ': (16, 24, 96), 'pipeorgan': (19, 24, 96), 'accordion': (21, 41, 89),
    'kenhamo': (22, 53, 89), 'celesta': (8, 60, 108), 'glocken': (9, 53, 108), 'musicbox': (10, 48, 108),
    'vibraphone': (11, 53, 89), 'marimba': (12, 36, 96), 'xylophone': (13, 53, 108), 'tubularbell': (14, 48, 84),
    'strings': (48, 28, 96), 'violin': (40, 55, 100), 'cello': (42, 36, 76), 'contrabass': (43, 28, 67),
    'pizz': (45, 28, 96), 'harp': (46, 24, 103), 'timpani': (47, 36, 60), 'choir': (52, 40, 84),
    'trumpet': (56, 52, 86), 'trombone': (57, 34, 77), 'horn': (60, 34, 77), 'tuba': (58, 24, 60),
    'brassens': (61, 34, 86), 'sax': (65, 49, 81), 'oboe': (68, 58, 91), 'clarinet': (71, 50, 91),
    'bassoon': (70, 34, 75), 'flute': (73, 60, 96), 'piccolo': (72, 74, 108), 'recorder': (74, 60, 98),
    'ocarina': (79, 60, 96), 'acbass': (32, 28, 67), 'guitar': (24, 40, 84), 'steelguitar': (25, 40, 84),
    'eguitar': (27, 40, 88), 'rockguitar': (30, 40, 88), 'ebass': (33, 28, 67), 'koto': (107, 48, 96),
    'shamisen': (106, 48, 88), 'shakuhachi': (77, 55, 91), 'steeldrum': (114, 48, 96), 'kalimba': (108, 48, 96),
    'bagpipe': (109, 55, 84), 'taikodrum': (116, 36, 72),
}
# 弱い録音も作る楽器（強弱で音色が大きく変わるもの）
SOFT = {'piano', 'epiano', 'strings', 'violin', 'cello', 'contrabass', 'harp', 'guitar', 'steelguitar', 'acbass',
        'trumpet', 'trombone', 'horn', 'tuba', 'brassens', 'sax', 'oboe', 'clarinet', 'bassoon', 'flute', 'marimba',
        'xylophone', 'vibraphone', 'timpani', 'choir'}
# のばす楽器（アプリの SUSTAIN と同じ）：一定の長さで録って、ループをつくる
SUSTAIN = {'organ', 'pipeorgan', 'accordion', 'kenhamo', 'strings', 'violin', 'cello', 'contrabass', 'choir',
           'trumpet', 'trombone', 'horn', 'tuba', 'brassens', 'sax', 'oboe', 'clarinet', 'bassoon', 'flute',
           'piccolo', 'recorder', 'ocarina', 'shakuhachi', 'bagpipe'}
STEREO = {'piano'}
HOLD_SUS = 4.0                 # のばす楽器を録る長さ（秒）
LOOP_A, LOOP_B, XF = 1.6, 3.6, 0.30   # ループの始まり・終わり・つなぎ目をまぜる長さ（秒）
MAX_DECAY = {'piano': 8.0, 'harp': 6.0, 'tubularbell': 7.0, 'vibraphone': 6.0, 'celesta': 5.0, 'glocken': 5.0,
             'timpani': 5.0, 'steelguitar': 5.0, 'guitar': 5.0, 'koto': 5.0, 'kalimba': 4.0, 'musicbox': 4.0}
DEFAULT_DECAY = 3.5            # たたく・はじく楽器の、いちばん長い長さ（秒）
SILENCE_DB = -60               # ピークからこれより小さくなったら終わり
FADE = 0.04
REF_REV = 'd1993bb'           # 音量の基準にする元の録音（FluidR3）が入っている版


def synth(sf2):
    fs = fluidsynth.Synth(samplerate=float(SR), gain=0.5)
    fs.setting('synth.reverb.active', 0)   # 響きはアプリが付けるので、録音には入れない
    fs.setting('synth.chorus.active', 0)
    sfid = fs.sfload(sf2)
    return fs, sfid


def render(fs, sfid, prog, m, vel, hold, tail):
    fs.program_select(0, sfid, 0, prog)
    fs.get_samples(64)
    fs.noteon(0, m, vel)
    a = np.array(fs.get_samples(int(SR * hold)), dtype=np.float32)
    fs.noteoff(0, m)
    b = np.array(fs.get_samples(int(SR * tail)), dtype=np.float32) if tail > 0 else np.zeros(0, np.float32)
    x = np.concatenate([a, b]).reshape(-1, 2).astype(np.float64) / 32768.0
    fs.all_notes_off(0); fs.system_reset(); fs.get_samples(int(SR * 0.3))   # 次の音に前の音が残らないように
    return x


def trim_start(x):
    """音の出だしの前の無音を取る（1ms だけ残す）"""
    e = np.abs(x).max(1)
    pk = e.max()
    if pk <= 0:
        return x
    i = int(np.argmax(e > pk * 10 ** (-50 / 20)))
    return x[max(0, i - SR // 1000):]


def trim_decay(x, max_len):
    """ピークから SILENCE_DB 下がった所（または max_len）で切って、短くフェードアウト"""
    x = x[:int(max_len * SR)]
    e = np.abs(x).max(1)
    pk = e.max()
    win = SR // 50
    env = np.array([e[i:i + win].max() for i in range(0, len(e), win)])
    loud = np.nonzero(env > pk * 10 ** (SILENCE_DB / 20))[0]
    end = min(len(x), (int(loud[-1]) + 2) * win) if len(loud) else len(x)
    end = max(end, int(0.25 * SR))
    x = x[:end].copy()
    n = int(FADE * SR)
    x[-n:] *= np.linspace(1, 0, n)[:, None]
    return x


def make_loop(x):
    """LOOP_A〜LOOP_B をくりかえせるように、終わりの XF 秒を始まりの手前の音とまぜておく（クロスフェード・ループ）。
    ゼロ交差（波が0をよこぎる所）で切ると、つなぎ目でプツッといいにくい"""
    a, b, xf = int(LOOP_A * SR), int(LOOP_B * SR), int(XF * SR)
    mono = x.mean(1)
    def zc(i):  # i の近くの、上向きのゼロ交差
        for d in range(0, 400):
            for j in (i + d, i - d):
                if 1 <= j < len(mono) and mono[j - 1] <= 0 < mono[j]:
                    return j
        return i
    a, b = zc(a), zc(b)
    y = x[:b].copy()
    w = np.linspace(0, 1, xf)[:, None]
    w = np.sin(w * np.pi / 2) ** 2  # 音量が落ちこまない混ぜ方
    y[b - xf:b] = x[b - xf:b] * (1 - w) + x[a - xf:a] * w
    return y, a, b


def rms(x):
    m = x.mean(1)
    return float(np.sqrt(np.mean(m[: SR] ** 2)) + 1e-12)


def encode(x, path, stereo):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    data = (x if stereo else x.mean(1, keepdims=True)).astype('<f4').tobytes()
    ch = 2 if stereo else 1
    br = '96k' if stereo else '64k'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', 'pipe:0',
                    '-codec:a', 'libmp3lame', '-abr', '1', '-b:a', br, '-cutoff', '18000', path],
                   input=data, check=True)


def old_level(iid, m):
    """前の録音の大きさ（楽器どうしの音量のつりあいを前と同じにするため）"""
    # 作り直しても毎回同じ基準になるように、git に入っている元の録音（REF_REV）を使う
    rel = os.path.relpath(os.path.join(OUT, iid, '%d.mp3' % m), ROOT)
    src = subprocess.run(['git', '-C', ROOT, 'show', '%s:%s' % (REF_REV, rel)], capture_output=True)
    if src.returncode != 0 or not src.stdout:
        return None
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', 'pipe:0', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                         input=src.stdout, capture_output=True).stdout
    y = np.frombuffer(raw, '<f4').astype(np.float64)[:, None]
    return rms(y) if len(y) else None


def build(fs, sfid, iid, prog, lo, hi, idx):
    notes = [m for m in range(lo - lo % STEP, hi + STEP + 1, STEP) if 21 <= m <= 108]
    sus = iid in SUSTAIN
    stereo = iid in STEREO
    layers = [('', VEL_F)] + ([('p', VEL_P)] if iid in SOFT else [])
    rendered = {}
    for m in notes:
        for suf, vel in layers:
            if sus:
                x = trim_start(render(fs, sfid, prog, m, vel, HOLD_SUS + 0.2, 0))
                if len(x) < int((LOOP_B + 0.05) * SR) or np.abs(x).max() < 0.003:
                    continue
                y, a, b = make_loop(x)
                rendered[(m, suf)] = (y, (a, b))
            else:
                mx = MAX_DECAY.get(iid, DEFAULT_DECAY)
                x = trim_start(render(fs, sfid, prog, m, vel, mx, 0.2))
                if np.abs(x).max() < 0.003:
                    continue
                rendered[(m, suf)] = (trim_decay(x, mx), None)
    # 音量：強い録音を前の録音と同じくらいの大きさに（楽器どうしのつりあいと GAIN_REAL をそのまま使えるように）
    # 音域のまん中の半分だけでくらべる（はしの音は録音ごとの差が大きいので）
    have = [m for m in notes if (m, '') in rendered]
    q = len(have) // 4
    mid = have[q: len(have) - q] or have
    ratios = [old_level(iid, m) / rms(rendered[(m, '')][0]) for m in mid if old_level(iid, m)]
    g = float(np.median(ratios)) if ratios else 1.0
    out_notes, soft_notes, loops = [], [], {}
    for (m, suf), (y, lp) in sorted(rendered.items()):
        yy = y * g
        if suf == 'p':  # 弱い録音は、同じ高さの強い録音と同じ大きさにそろえる（音量はアプリが強弱で決める）
            if (m, '') not in rendered:
                continue
            yy = yy * (rms(rendered[(m, '')][0]) / rms(y))
        pk = np.abs(yy).max()
        if pk > 0.98:  # 割れないように（このときは少しだけ小さくなる）
            yy = yy * (0.98 / pk)
        encode(yy, os.path.join(OUT, iid, '%d%s.mp3' % (m, suf)), stereo)
        if suf == '':
            out_notes.append(m)
        else:
            soft_notes.append(m)
        if lp:
            loops['%d%s' % (m, suf)] = [lp[0], lp[1], len(yy)]
    # もう使わない古い録音を消す
    keep = {'%d%s.mp3' % (m, s) for m in out_notes for s in ('',)} | {'%dp.mp3' % m for m in soft_notes}
    for fn in os.listdir(os.path.join(OUT, iid)):
        if fn.endswith('.mp3') and fn not in keep:
            os.remove(os.path.join(OUT, iid, fn))
    idx['insts'][iid] = out_notes
    if soft_notes:
        idx['soft'][iid] = soft_notes
    else:
        idx['soft'].pop(iid, None)
    if loops:
        idx['loops'][iid] = loops
    else:
        idx['loops'].pop(iid, None)
    # file:// 用の samples/<楽器>.js（"60" と "60p" の両方）
    pack = {}
    for m in out_notes:
        pack[str(m)] = base64.b64encode(open(os.path.join(OUT, iid, '%d.mp3' % m), 'rb').read()).decode()
    for m in soft_notes:
        pack['%dp' % m] = base64.b64encode(open(os.path.join(OUT, iid, '%dp.mp3' % m), 'rb').read()).decode()
    with open(os.path.join(ROOT, 'samples', iid + '.js'), 'w') as f:
        # 3つめはループの位置（file:// で開いたときは index.json が読めないので、ここにも入れる）
        f.write('Samples.add(%s,%s,%s);\n' % (json.dumps(iid), json.dumps(pack, separators=(',', ':')),
                                               json.dumps(loops, separators=(',', ':'))))
    size = sum(os.path.getsize(os.path.join(OUT, iid, fn)) for fn in os.listdir(os.path.join(OUT, iid)))
    print('%-12s 強%2d 弱%2d ループ%2d  %4d KB  音量補正 %.2f' % (iid, len(out_notes), len(soft_notes), len(loops), size // 1024, g), flush=True)


def main():
    argv = sys.argv[1:]
    only = None
    if '--only' in argv:
        i = argv.index('--only')
        only = set(argv[i + 1].split(','))
        del argv[i:i + 2]
    args = [a for a in argv if not a.startswith('--')]
    sf2 = args[0] if args else '/usr/share/sounds/sf2/MuseScore_General_Full.sf2'
    ip = os.path.join(OUT, 'index.json')
    idx = json.load(open(ip))
    idx.setdefault('soft', {})
    idx.setdefault('loops', {})
    fs, sfid = synth(sf2)
    for iid, (prog, lo, hi) in INSTS.items():
        if only and iid not in only:
            continue
        build(fs, sfid, iid, prog, lo, hi, idx)
    h = hashlib.sha1()
    for root, _, files in sorted(os.walk(OUT)):
        for fn in sorted(files):
            if fn.endswith('.mp3'):
                h.update(fn.encode()); h.update(open(os.path.join(root, fn), 'rb').read())
    idx['v'] = h.hexdigest()[:10]
    with open(ip, 'w') as f:
        json.dump(idx, f, separators=(',', ':'))
    print('index v', idx['v'])


if __name__ == '__main__':
    main()
