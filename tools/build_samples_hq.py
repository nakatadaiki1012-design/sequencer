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
LOOP_PAD = 0.06                # ループの終わりのうしろに足しておく長さ（秒）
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


BASE_GAIN = 0.5
_gain_hint = {}


def _render_raw(fs, sfid, prog, m, vel, hold, tail, cents, gain):
    fs.setting('synth.gain', float(gain))
    fs.program_select(0, sfid, 0, prog)
    # 高さのずれを直すときは、ピッチベンドで少しだけ上げ下げして録る（ベンドの幅は ±2半音）
    fs.pitch_bend(0, int(round(max(-8191, min(8191, cents / 200.0 * 8192)))))
    fs.get_samples(64)
    fs.noteon(0, m, vel)
    a = np.array(fs.get_samples(int(SR * hold)), dtype=np.float32)
    fs.noteoff(0, m)
    b = np.array(fs.get_samples(int(SR * tail)), dtype=np.float32) if tail > 0 else np.zeros(0, np.float32)
    x = np.concatenate([a, b]).reshape(-1, 2).astype(np.float64) / 32768.0
    fs.all_notes_off(0); fs.system_reset(); fs.get_samples(int(SR * 0.3))   # 次の音に前の音が残らないように
    return x


def render(fs, sfid, prog, m, vel, hold, tail, cents=0.0):
    """1音を録る。fluidsynth は 16 ビットの整数で音を返すので、小さい音のまま録ると、
    こまかい段差の雑音（サーッという音）が目立つ。そこで、割れないぎりぎりまで音量を上げて録り、
    あとで元の大きさにもどす（もとの音量 BASE_GAIN で録ったのと同じ大きさになる）"""
    g = _gain_hint.get((prog, vel), 2.0)
    x = None
    for _ in range(6):
        x = _render_raw(fs, sfid, prog, m, vel, hold, tail, cents, g)
        pk = float(np.abs(x).max())
        if pk >= 0.97 and g > 0.05:      # 割れた：下げてやり直し
            g *= 0.5
        elif pk < 0.35 and g < 10.0 and pk > 0:   # 小さすぎる：上げてやり直し
            g = min(10.0, g * 0.7 / pk)
        else:
            break
    _gain_hint[(prog, vel)] = g
    return x * (BASE_GAIN / g)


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
    """LOOP_A〜LOOP_B をくりかえせるように、終わりの手前を始まりの手前の音とまぜておく（クロスフェード・ループ）。
    終わりの位置は、始まりの手前と「波の形がいちばん重なる所」をさがして決める。
      1) 長く（XF 秒）重なる所があれば、そこで長くまぜる（ビブラートの山と谷もそろう）
      2) なければ、つなぎ目のすぐ手前（60ms）だけ重なる所で、短くまぜる（長くまぜると、波がずれて音がやせるため）
      3) それも無い音（合奏・合唱など、もともと波がそろわない音）は、長くまぜて、小さくなるぶんをおぎなう"""
    a, b0 = int(LOOP_A * SR), int(LOOP_B * SR)
    mono = x.mean(1)
    def zc(i):  # i の近くの、上向きのゼロ交差
        for d in range(0, 400):
            for j in (i + d, i - d):
                if 1 <= j < len(mono) and mono[j - 1] <= 0 < mono[j]:
                    return j
        return i
    a = zc(a)
    R = min(int(0.2 * SR), len(mono) - b0 - 1)
    def best(n):  # 始まりの手前 n サンプルと、いちばん重なる終わりの位置・その重なり具合（1 がぴったり）
        ref = mono[a - n:a]
        reg = mono[b0 - n - R: b0 + R]
        N = 1 << (len(reg) + n).bit_length()
        cc = np.fft.irfft(np.fft.rfft(reg, N) * np.conj(np.fft.rfft(ref, N)))[: 2 * R + 1]
        cs = np.cumsum(np.concatenate([[0.0], reg ** 2]))
        nc = cc / (np.sqrt((cs[n: n + 2 * R + 1] - cs[: 2 * R + 1]) * np.sum(ref ** 2)) + 1e-20)
        k = int(np.argmax(nc))
        return b0 - R + k, float(min(1.0, nc[k]))
    xf = int(XF * SR)
    b, r = best(xf)
    if r < 0.9:
        b2, r2 = best(int(0.06 * SR))
        if r2 >= 0.9:
            b, r, xf = b2, r2, int(0.06 * SR)
        elif r < 0.3:
            b = zc(b0)
            seg, ref = mono[b - xf:b], mono[a - xf:a]
            r = float(max(0.0, np.dot(seg, ref) / (np.linalg.norm(seg) * np.linalg.norm(ref) + 1e-20)))
    y = x[:b].copy()
    w = np.linspace(0, 1, xf)[:, None]
    w = np.sin(w * np.pi / 2) ** 2
    # まぜた所の大きさ：重なり具合 r のとき (1-w)^2 + w^2 + 2r·w(1-w) 倍になるので、そのぶん割りもどす
    comp = np.sqrt((1 - w) ** 2 + w ** 2 + 2 * r * w * (1 - w))
    y[b - xf:b] = (x[b - xf:b] * (1 - w) + x[a - xf:a] * w) / comp
    # 終わりのうしろに、始まりの続きを少しだけ足しておく。ブラウザによって mp3 の頭の無音の長さがちがい、
    # くりかえす位置が数十ミリ秒ずれることがあるが、こうしておけば、ずれてもつなぎ目はなめらかなまま
    pad = x[a:a + int(LOOP_PAD * SR)].copy()
    n = SR // 500
    pad[-n:] *= np.linspace(1, 0, n)[:, None]
    return np.concatenate([y, pad]), a, b


# ---- 整音（せいおん）：録ったあとで、耳で聞いた大きさ・高さ・のばした音のゆれをととのえる ----
_AW = {}
def a_weight(n):
    """耳の感度に合わせた重み（A特性）。低い音・とても高い音は小さく聞こえるぶんを数える"""
    if n not in _AW:
        f = np.fft.rfftfreq(n, 1.0 / SR)
        f2 = f * f
        w = (12194.0 ** 2 * f2 * f2) / ((f2 + 20.6 ** 2) * np.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194.0 ** 2) + 1e-30)
        _AW[n] = w * 1.2589
    return _AW[n]


def loudness(x, sus):
    """大きさ（dB）を2通りではかる：(耳の感度の重みつき, 重みなし)。
    のばす楽器は 0.3〜1.5 秒の平均、たたく・はじく楽器は 0.2 秒ごとに見ていちばん大きい所"""
    m = x.mean(1)[: int(1.6 * SR)]
    n = 1 << 17
    out = []
    for y in (np.fft.irfft(np.fft.rfft(m, n) * a_weight(n))[: len(m)], m):
        if sus:
            seg = y[int(0.3 * SR): int(1.5 * SR)]
            out.append(10 * np.log10(np.mean(seg ** 2) + 1e-20))
        else:
            w, hop = int(0.2 * SR), int(0.05 * SR)
            e = [np.mean(y[i:i + w] ** 2) for i in range(0, max(1, len(y) - w), hop)] or [np.mean(y ** 2)]
            out.append(10 * np.log10(max(e) + 1e-20))
    return tuple(out)


def measure_cents(x, m):
    """高さのずれ（セント）。3か所ではかって、そろっているときだけ答える（そろわなければ None）"""
    f = 440.0 * 2 ** ((m - 69) / 12.0)
    mono = x.mean(1)
    N = 16384 if f > 80 else 32768
    out = []
    for t0 in (0.35, 0.9, 1.5):
        seg = mono[int(t0 * SR): int(t0 * SR) + N]
        if len(seg) < N:
            continue
        seg = seg - seg.mean()
        ac = np.fft.irfft(np.abs(np.fft.rfft(seg * np.hanning(N), 2 * N)) ** 2)
        lo, hi = int(SR / (f * 1.06)), int(SR / (f / 1.06)) + 2
        if lo < 3 or hi >= N:
            continue
        k = lo + int(np.argmax(ac[lo:hi]))
        if k <= lo or k >= hi - 1 or ac[k] < 0.5 * ac[0]:
            continue
        a, b, c = ac[k - 1], ac[k], ac[k + 1]
        k2 = k + 0.5 * (a - c) / (a - 2 * b + c + 1e-20)
        out.append(1200 * np.log2(SR / k2 / f))
    if len(out) < 2 or max(out) - min(out) > 8:
        return None
    return float(np.median(out))


def flatten_loop(x):
    """くりかえす所の大きさのゆっくりしたうねりをならす（長い音で 2 秒ごとに「わんわん」しないように）。
    ビブラートのような速いゆれ（0.35 秒より短い）はそのまま残す"""
    mono = x.mean(1)
    w = int(0.35 * SR)
    c = np.cumsum(np.concatenate([[0.0], mono ** 2]))
    half = w // 2
    i = np.arange(len(mono))
    lo, hi = np.maximum(0, i - half), np.minimum(len(mono), i + half)
    env = np.sqrt((c[hi] - c[lo]) / np.maximum(1, hi - lo) + 1e-20)
    a, b = int(LOOP_A * SR), min(len(mono), int(LOOP_B * SR))
    ref = float(np.median(env[a - int(XF * SR): b]))
    g = np.clip(ref / env, 0.5, 2.0)
    t0, t1 = a - int(XF * SR) - int(0.4 * SR), a - int(XF * SR)   # ここから少しずつ効かせる（出だしはそのまま）
    mix = np.clip((i - t0) / float(t1 - t0), 0, 1)
    return x * (1 + (g - 1) * mix)[:, None]


def onset_ms(mono):
    """出だしの速さ：鳴りはじめてから、半分の大きさになるまでの時間（ミリ秒）。
    弦や合唱は音ごとに 30〜190ms とばらつくので、アプリはこのぶんだけ早めに鳴らして、拍にそろえる"""
    w = SR // 200
    e = np.sqrt(np.convolve(mono[: SR] ** 2, np.ones(w) / w, 'same'))
    # 「半分の大きさ」のくらべる相手を3通りにして、いちばん早い答えをとる（＝早める量はひかえめ）。
    # 早すぎる音は、おそい音よりも耳ざわりなので、ゆっくりふくらむ音で早めすぎないようにする
    rms_ = lambda a, b: np.sqrt(np.mean(mono[int(a * SR): int(b * SR)] ** 2))
    refs = (e[: int(0.4 * SR)].max(), rms_(0.5, 1.2), rms_(0.25, 0.45))
    return int(round(min(float(np.argmax(e > r * 0.5)) for r in refs) / SR * 1000))


def write_js(iid, pack, loops, onsets):
    with open(os.path.join(ROOT, 'samples', iid + '.js'), 'w') as f:
        # 3つめはループの位置、4つめは出だしの速さ（file:// で開いたときは index.json が読めないので、ここにも入れる）
        f.write('Samples.add(%s,%s,%s,%s);\n' % (json.dumps(iid), json.dumps(pack, separators=(',', ':')),
                                                  json.dumps(loops, separators=(',', ':')), json.dumps(onsets, separators=(',', ':'))))


def measure_onsets(idx):
    """いまある録音から出だしの速さだけを測って、index.json と samples/<楽器>.js に書く（録り直さない）"""
    idx.setdefault('onset', {})
    for iid in sorted(SUSTAIN):
        if iid not in idx['insts']:
            continue
        ons, pack = {}, {}
        keys = ['%d' % m for m in idx['insts'][iid]] + ['%dp' % m for m in idx.get('soft', {}).get(iid, [])]
        for k in keys:
            path = os.path.join(OUT, iid, k + '.mp3')
            raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout
            ons[k] = onset_ms(np.frombuffer(raw, '<f4').astype(np.float64))
            pack[k] = base64.b64encode(open(path, 'rb').read()).decode()
        idx['onset'][iid] = ons
        write_js(iid, pack, idx.get('loops', {}).get(iid, {}), ons)
        v = sorted(ons.values())
        print('%-12s 出だし %3d〜%3d ms（まん中 %d）' % (iid, v[0], v[-1], v[len(v) // 2]), flush=True)


def voicing(levels):
    """となりの音とくらべて飛び出している・へこんでいる音を、まわりの流れに合わせる量（dB）。
    levels: [(音, 大きさdB)]（音の順）。高い音ほど小さい、などの自然な流れはそのまま残す"""
    ms = np.array([m for m, _ in levels], float)
    L = np.array([v for _, v in levels], float)
    if len(L) < 5:
        return {int(m): 0.0 for m in ms}
    wr = np.ones(len(L))
    trend = L.copy()
    for _ in range(3):
        for j in range(len(L)):
            d = np.abs(ms - ms[j]) / (STEP * 4.5)
            w = np.clip(1 - d ** 3, 0, 1) ** 3 * wr
            if (w > 1e-6).sum() < 3:
                trend[j] = L[j]; continue
            A = np.stack([np.ones(len(L)), ms - ms[j]], 1) * w[:, None] ** 0.5
            trend[j] = np.linalg.lstsq(A, L * w ** 0.5, rcond=None)[0][0]
        r = L - trend
        sc = max(1.0, 6 * np.median(np.abs(r)))
        wr = np.clip(1 - (r / sc) ** 2, 0, 1) ** 2
    cor = np.clip(trend - L, -9, 9) * 0.85
    cor -= np.median(cor)   # 楽器ぜんたいの大きさは変えない
    return {int(m): float(c) for m, c in zip(ms, cor)}


# 高さを直す楽器：のばす楽器と、はじく弦（鐘・鉄琴・ピアノは、音の成り立ちがちがうので直さない）
TUNE = SUSTAIN | {'guitar', 'steelguitar', 'eguitar', 'rockguitar', 'acbass', 'ebass', 'harp', 'koto', 'shamisen',
                  'harpsichord', 'clavinet', 'pizz'}
TUNE_MIN, TUNE_MAX = 4.0, 60.0   # これより小さいずれは直さない／大きすぎるものは測りまちがいとみて直さない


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
    tuned = 0
    loud = {}
    for m in notes:
        for suf, vel in layers:
            hold, tail = (HOLD_SUS + 0.2, 0) if sus else (MAX_DECAY.get(iid, DEFAULT_DECAY), 0.2)
            x = trim_start(render(fs, sfid, prog, m, vel, hold, tail))
            if np.abs(x).max() < 0.003 or (sus and len(x) < int((LOOP_B + 0.05) * SR)):
                continue
            # 高さ：ずれていたら、そのぶんだけ上げ下げして録り直す
            if iid in TUNE:
                c = measure_cents(x, m)
                if c is not None and TUNE_MIN <= abs(c) <= TUNE_MAX:
                    x2 = trim_start(render(fs, sfid, prog, m, vel, hold, tail, -c))
                    c2 = measure_cents(x2, m)
                    if c2 is not None and abs(c2) < abs(c) and len(x2) >= len(x) - SR // 10:
                        x = x2; tuned += 1
            if sus:
                x = flatten_loop(x)
                y, a, b = make_loop(x)
                rendered[(m, suf)] = (y, (a, b))
            else:
                rendered[(m, suf)] = (trim_decay(x, hold), None)
            loud[(m, suf)] = loudness(rendered[(m, suf)][0], sus)
    # 音量：強い録音を前の録音と同じくらいの大きさに（楽器どうしのつりあいと GAIN_REAL をそのまま使えるように）
    # 音域のまん中の半分だけでくらべる（はしの音は録音ごとの差が大きいので）
    have = [m for m in notes if (m, '') in rendered]
    q = len(have) // 4
    mid = have[q: len(have) - q] or have
    ratios = [old_level(iid, m) / rms(rendered[(m, '')][0]) for m in mid if old_level(iid, m)]
    g = float(np.median(ratios)) if ratios else 1.0
    # 整音：となりの音とくらべた大きさのでこぼこをならす
    # 2通りのはかり方（耳の重みつき・重みなし）の両方が「でこぼこ」と言う所だけ、小さいほうの量で直す
    va, vf = (voicing([(m, loud[(m, '')][k]) for m in have]) for k in (0, 1))
    voice = {m: (min(abs(va[m]), abs(vf[m])) * (1 if va[m] > 0 else -1) if va[m] * vf[m] > 0 else 0.0) for m in va}
    out_notes, soft_notes, loops, onsets = [], [], {}, {}
    for (m, suf), (y, lp) in sorted(rendered.items()):
        yy = y * g * 10 ** (voice.get(m, 0.0) / 20)
        if suf == 'p':  # 弱い録音は、同じ高さの強い録音と「耳で聞いて」同じ大きさにそろえる（音量はアプリが強弱で決める）
            if (m, '') not in rendered:
                continue
            yy = yy * 10 ** ((sum(loud[(m, '')]) - sum(loud[(m, 'p')])) / 2 / 20)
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
            onsets['%d%s' % (m, suf)] = onset_ms(yy.mean(1))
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
        idx['onset'][iid] = onsets
    else:
        idx['loops'].pop(iid, None)
        idx['onset'].pop(iid, None)
    # file:// 用の samples/<楽器>.js（"60" と "60p" の両方）
    pack = {}
    for m in out_notes:
        pack[str(m)] = base64.b64encode(open(os.path.join(OUT, iid, '%d.mp3' % m), 'rb').read()).decode()
    for m in soft_notes:
        pack['%dp' % m] = base64.b64encode(open(os.path.join(OUT, iid, '%dp.mp3' % m), 'rb').read()).decode()
    write_js(iid, pack, loops, onsets)
    size = sum(os.path.getsize(os.path.join(OUT, iid, fn)) for fn in os.listdir(os.path.join(OUT, iid)))
    vv = list(voice.values()) or [0]
    print('%-12s 強%2d 弱%2d ループ%2d  %4d KB  音量補正 %.2f  整音 %+.1f〜%+.1f dB  高さを直した音 %d' % (iid, len(out_notes), len(soft_notes), len(loops), size // 1024, g, min(vv), max(vv), tuned), flush=True)


# ---------- 打楽器 ----------
# アプリの打楽器ID → (キット, 打楽器の番号)。キット 0＝ドラムセット、48＝オーケストラの打楽器、58＝マーチングのシンバル
# 大太鼓・小太鼓・合わせシンバルは、前はドラムセットの音の使い回しだった → オーケストラの打楽器の音に
DRUM_SRC = {
    'kick': (0, 36), 'snare': (0, 38), 'hihat': (0, 42), 'ohat': (0, 46), 'tomL': (0, 45), 'tomH': (0, 50), 'ride': (0, 51), 'crash': (0, 49),
    'odaiko': (48, 36), 'kodaiko': (48, 38), 'awase': (48, 57), 'susCym': (48, 59),
    'tamb': (0, 54), 'triangle': (0, 81), 'triMute': (0, 80),
    'woodL': (0, 77), 'woodH': (0, 76), 'bongoL': (0, 61), 'bongoH': (0, 60), 'congaL': (0, 64), 'congaH': (0, 63), 'congaM': (0, 62), 'cowbell': (0, 56),
    'maracas': (0, 70), 'clave': (0, 75), 'guiro': (0, 74), 'agogoL': (0, 68), 'agogoH': (0, 67), 'clap': (0, 39),
    'fuchi': (0, 37), 'hyoshigi': (0, 75), 'kane': (0, 53), 'gong': (0, 52), 'whistle': (0, 71),
    'castanet': (0, 85), 'suzu': (0, 83), 'shaker': (0, 82),   # 前は録音がなく、電子音だった
}
DRUM_REF = 'cc1f122'   # 大きさの基準にする、前の録音（git の版）
ROLL_P = {'cymRoll': 3.0, 'roll': 2.0}   # ロール（のばす音）：くり返す長さ（秒）
ROLL_LEAD, ROLL_TAIL = 0.1, 0.5          # くり返しの前後につける、つづきの音（mp3 のはしのずれをよける）


def drum_raw(fs, sfid, kit, note, vel=127, hold=8.0):
    """打楽器を1つ、割れないぎりぎりの音量で録る（小さく録ると、音のしっぽにザラザラが出る）"""
    g = 2.0
    for _ in range(7):
        fs.setting('synth.gain', float(g))
        fs.program_select(9, sfid, 128, kit)
        fs.get_samples(64)
        fs.noteon(9, note, vel)
        x = np.array(fs.get_samples(int(SR * hold)), dtype=np.float32).reshape(-1, 2).astype(np.float64) / 32768.0
        fs.noteoff(9, note); fs.system_reset(); fs.get_samples(int(SR * 0.3))
        pk = float(np.abs(x).max())
        if pk >= 0.97:
            g *= 0.5
        elif pk < 0.35 and g < 40:
            g = min(40.0, g * 0.7 / max(pk, 1e-6))
        else:
            break
    return x / g   # 音源のもとの大きさにもどす


def encode_drum(m, path):
    """打楽器はモノラル。高い音が多いもの（シンバルなど）は、にごらないように高いビットレートで"""
    seg = m[:int(SR * 0.4)]
    sp = np.abs(np.fft.rfft(seg)) ** 2
    cen = float((sp * np.fft.rfftfreq(len(seg), 1 / SR)).sum() / max(sp.sum(), 1e-12))
    br = '112k' if cen > 3000 else '72k'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', 'pipe:0',
                    '-codec:a', 'libmp3lame', '-abr', '1', '-b:a', br, '-cutoff', '19000', path],
                   input=m.astype('<f4').tobytes(), check=True)


def old_drum(did):
    rel = os.path.relpath(os.path.join(OUT, 'drums', did + '.mp3'), ROOT)
    src = subprocess.run(['git', '-C', ROOT, 'show', '%s:%s' % (DRUM_REF, rel)], capture_output=True)
    if src.returncode != 0:
        return None
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', 'pipe:0', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], input=src.stdout, capture_output=True).stdout
    return np.frombuffer(raw, '<f4').astype(np.float64)


def periodic(x, P):
    """x のはじめ P 秒を、つぎ目なくくり返せる音にする（おわりを、はじめへなめらかにつなぐ）。lead＋P＋tail の長さで返す"""
    n = int(P * SR)
    f = int(0.4 * SR)
    core = x[:n].copy()
    w = np.sin(np.linspace(0, np.pi / 2, f)) ** 2
    # おわりの f 秒に、はじめの手前（x[n:n+f] のかわりに x の先）を重ねるのではなく、はじめの f 秒を「前の周のおわり」とまぜる
    core[:f] = core[:f] * np.sqrt(w) + x[n:n + f] * np.sqrt(1 - w)
    lead, tail = int(ROLL_LEAD * SR), int(ROLL_TAIL * SR)
    return np.concatenate([core[-lead:], core, core[:tail]])


def build_drums(fs, sfid, idx):
    ddir = os.path.join(OUT, 'drums')
    djs = os.path.join(ROOT, 'samples', 'drums.js')
    txt = open(djs).read()
    pack = json.loads(txt[txt.index('(') + 1: txt.rindex(')')])
    made = {}
    for did, (kit, note) in DRUM_SRC.items():
        y = trim_decay(trim_start(drum_raw(fs, sfid, kit, note)), 8.0).mean(1)
        made[did] = y
    # 大きさ：前の録音と同じ（いちばん大きい所）。音が変わったもの・新しいものは、近い楽器に合わせる
    lv = {}
    for did, y in made.items():
        old = old_drum(did)
        lv[did] = float(np.abs(old).max()) if old is not None else None
    rms = lambda z: float(np.sqrt((z[:int(SR * 0.3)] ** 2).mean()))
    for did, y in made.items():
        if did in ('odaiko', 'kodaiko', 'awase', 'susCym'):
            # 音が長くなった・やわらかくなったぶん、聞こえる大きさ（はじめの 0.3 秒）を、前の録音にそろえる
            ref = old_drum({'susCym': 'awase'}.get(did, did))
            k = rms(ref) / max(rms(y), 1e-9) * (0.8 if did == 'susCym' else 1.0)
            y = y * min(k, 0.98 / np.abs(y).max())
        else:
            y = y * ((lv[did] or lv['tamb'] * 0.8) / np.abs(y).max())
        made[did] = y
    # シンバルのロール：のびるロールの録音（マーチングのシンバルの 93 番）から、つぎ目なくくり返せる 3 秒を作る
    x = drum_raw(fs, sfid, 58, 93, 110, 10.0).mean(1)
    seg = periodic(x[int(2.8 * SR):], ROLL_P['cymRoll'])
    crash_r = rms(made['crash'])
    made['cymRoll'] = seg * (crash_r * 0.75 / float(np.sqrt((seg ** 2).mean())))
    # 小太鼓のロール：小太鼓を、左右の手でこまかく打ちつづける（1秒に約24回、強さと間をばらつかせる）。くり返せる 2 秒
    P = ROLL_P['roll']
    n = int(P * SR)
    rng = np.random.RandomState(7)
    hits = [trim_start(drum_raw(fs, sfid, 48, nt, v, 1.5)).mean(1)[:int(0.6 * SR)] for nt in (38, 40) for v in (50, 62, 74)]
    ring = np.zeros(n)
    t = 0.0
    k = 0
    while t < P:
        h = hits[(k % 2) * 3 + rng.randint(3)] * rng.uniform(0.8, 1.1)
        i0 = int(t * SR)
        ii = (i0 + np.arange(len(h))) % n
        np.add.at(ring, ii, h)
        t += (1 / 24.0) * rng.uniform(0.88, 1.12)
        k += 1
    lead, tail = int(ROLL_LEAD * SR), int(ROLL_TAIL * SR)
    seg = np.concatenate([ring[-lead:], ring, ring[:tail]])
    made['roll'] = seg * (rms(made['snare']) * 0.8 / float(np.sqrt((seg ** 2).mean())))
    for did, y in made.items():
        y = y * min(1.0, 0.98 / float(np.abs(y).max()))
        path = os.path.join(ddir, did + '.mp3')
        encode_drum(y, path)
        pack[did] = base64.b64encode(open(path, 'rb').read()).decode()
        print('打楽器 %-8s %.2f 秒 %d KB' % (did, len(y) / SR, os.path.getsize(path) // 1024), flush=True)
    idx['drums'] = sorted(set(idx.get('drums', [])) | set(made))
    idx['droll'] = ROLL_P
    with open(djs, 'w') as f:
        f.write('Samples.addDrums(%s);\n' % json.dumps(pack, separators=(',', ':')))


# あとから足した打楽器（吹奏楽の小物）。ほかの録音は録り直さず、これだけ足す：python3 tools/build_samples_hq.py --drums-add
#   (キット, 音) か、音程のある音色から録るときは ('m', バンク, 音色, 音)
DRUM_ADD = {
    'belltree': (0, 84), 'whip': (0, 28), 'vibraslap': (0, 58),
    'tb1': ('m', 1, 115, 58), 'tb2': ('m', 1, 115, 59), 'tb3': ('m', 1, 115, 60), 'tb4': ('m', 1, 115, 61), 'tb5': ('m', 1, 115, 62),   # テンプルブロック（低い→高い）
}


def melodic_raw(fs, sfid, bank, prog, note, vel=115, hold=3.0):
    g = 2.0
    for _ in range(7):
        fs.setting('synth.gain', float(g))
        fs.program_select(0, sfid, bank, prog)
        fs.get_samples(64)
        fs.noteon(0, note, vel)
        x = np.array(fs.get_samples(int(SR * hold)), dtype=np.float32).reshape(-1, 2).astype(np.float64) / 32768.0
        fs.noteoff(0, note); fs.system_reset(); fs.get_samples(int(SR * 0.3))
        pk = float(np.abs(x).max())
        if pk >= 0.97:
            g *= 0.5
        elif pk < 0.35 and g < 40:
            g = min(40.0, g * 0.7 / max(pk, 1e-6))
        else:
            break
    return x / g


def build_drums_add(fs, sfid, idx):
    ddir = os.path.join(OUT, 'drums')
    djs = os.path.join(ROOT, 'samples', 'drums.js')
    txt = open(djs).read()
    pack = json.loads(txt[txt.index('(') + 1: txt.rindex(')')])
    ref = old_drum('tamb')
    ref_pk = float(np.abs(ref).max()) * 0.8 if ref is not None else 0.5
    for did, src in DRUM_ADD.items():
        x = melodic_raw(fs, sfid, src[1], src[2], src[3]) if src[0] == 'm' else drum_raw(fs, sfid, src[0], src[1])
        y = trim_decay(trim_start(x), 8.0).mean(1)
        y = y * (ref_pk / float(np.abs(y).max()))
        path = os.path.join(ddir, did + '.mp3')
        encode_drum(y, path)
        pack[did] = base64.b64encode(open(path, 'rb').read()).decode()
        print('打楽器 %-9s %.2f 秒 %d KB' % (did, len(y) / SR, os.path.getsize(path) // 1024), flush=True)
    idx['drums'] = sorted(set(idx.get('drums', [])) | set(DRUM_ADD))
    with open(djs, 'w') as f:
        f.write('Samples.addDrums(%s);\n' % json.dumps(pack, separators=(',', ':')))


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
    idx.setdefault('onset', {})
    if '--onsets' in sys.argv:   # 録り直さずに、出だしの速さだけ測って書く
        measure_onsets(idx)
        with open(ip, 'w') as f:
            json.dump(idx, f, separators=(',', ':'))
        return
    fs, sfid = synth(sf2)
    if '--drums-add' in sys.argv:   # 足した打楽器だけ録る（ほかはそのまま）
        build_drums_add(fs, sfid, idx)
        only = {'-'}
    if '--drums' in sys.argv:    # 打楽器の直しだけ
        build_drums(fs, sfid, idx)
        only = {'-'}   # 楽器は録り直さない（下で版の番号だけ付けなおす）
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
