"""和太鼓（長胴太鼓・桶胴太鼓・締太鼓）の録音を作るスクリプト。

もとの録音：samples/taikodrum.js（FluidR3 GM サウンドフォントの「Taiko Drum」、Frank Wen 作、CC BY 3.0）。
本物の太鼓の録音を、それぞれの太鼓の高さに変え（速く読む）、つぎの音を足します。
  - バチの当たる音（はじめの短い「カッ」）
  - 皮・胴の響き（いくつかの高さが重なった余韻。はじめに少し高さが下がる）
強く打った音（<id>.mp3）と、弱く打った音（<id>_p.mp3：バチの音が小さく、柔らかい）の2つを作ります。

  samples/mp3/drums/<id>.mp3, <id>_p.mp3   … http(s) で開いたとき
  samples/drums.js                          … file:// で開いたとき（同じ MP3 を base64 で）
  samples/mp3/index.json の drums           … 一覧に足す

乱数は種を決めてあるので、何回作っても同じ音になります。
使い方: python3 tools/build_wadaiko.py
"""
import base64, hashlib, json, os, subprocess, tempfile
import numpy as np

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
SR = 44100

# id: (もとの録音の高さ, 読む速さ, 響きの高さHz, -40dB までの目安秒, バチの音の強さ, バチの音の明るさHz, 響きの重なり, 大きさ)
DRUMS = {
    # 長胴太鼓：低く、長い余韻（1.5〜2.5秒）
    'chodaiko': dict(src=48, rate=1.28, f0=78, ring=1.9, click=0.22, ck=2200, modes=[(1, 1.0, 1.0), (1.52, 0.45, 0.7), (2.03, 0.3, 0.55), (2.48, 0.18, 0.4), (2.98, 0.1, 0.3)], peak=0.5, rec=0.55),
    # 桶胴太鼓：中くらいの高さ、余韻は1秒くらい
    'okedo': dict(src=60, rate=1.62, f0=135, ring=0.9, click=0.3, ck=2800, modes=[(1, 1.0, 1.0), (1.55, 0.5, 0.65), (2.1, 0.3, 0.5), (2.6, 0.18, 0.35)], peak=0.45, rec=0.5),
    # 締太鼓：高く、短く、かたい
    'shime': dict(src=72, rate=2.8, f0=330, ring=0.32, click=0.55, ck=4200, modes=[(1, 1.0, 1.0), (1.59, 0.55, 0.6), (2.14, 0.4, 0.45), (2.65, 0.25, 0.35), (3.15, 0.15, 0.25)], peak=0.5, rec=0.35),
}


def ffmpeg_decode(mp3):
    p = subprocess.run(['ffmpeg', '-v', 'error', '-i', 'pipe:0', '-ac', '1', '-ar', str(SR), '-f', 'f32le', 'pipe:1'], input=mp3, capture_output=True, check=True)
    return np.frombuffer(p.stdout, dtype='<f4').astype(np.float64)


def ffmpeg_encode(x):
    with tempfile.TemporaryDirectory() as d:
        w = os.path.join(d, 'a.f32')
        (x.astype('<f4')).tofile(w)
        out = os.path.join(d, 'a.mp3')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', w, '-codec:a', 'libmp3lame', '-abr', '1', '-b:a', '64k', '-cutoff', '18000', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', out], check=True)
        return open(out, 'rb').read()


def read_js(path):
    t = open(path, encoding='utf-8').read()
    obj, end = json.JSONDecoder().raw_decode(t, t.index('{'))  # はじめの {…}（録音の表）だけ
    return t, obj, t.index('{'), end


def resample(x, rate):
    """速く読む（高さが上がり、短くなる）"""
    n = int(len(x) / rate)
    return np.interp(np.arange(n) * rate, np.arange(len(x)), x)


def onepole_lp(x, fc):
    a = np.exp(-2 * np.pi * fc / SR)
    y = np.empty_like(x); s = 0.0
    for i, v in enumerate(x):
        s = (1 - a) * v + a * s; y[i] = s
    return y


def bandnoise(n, lo, hi, rng):
    s = np.fft.rfft(rng.standard_normal(n))
    f = np.fft.rfftfreq(n, 1 / SR)
    s[(f < lo) | (f > hi)] = 0
    return np.fft.irfft(s, n)


def make(id_, P, rec, soft):
    rng = np.random.default_rng(sum(map(ord, id_)) + (7 if soft else 0))
    L = int(SR * (P['ring'] * 1.35 + 0.15))
    t = np.arange(L) / SR
    tau = P['ring'] / np.log(100)  # ring 秒で -40dB
    # 皮・胴の響き：はじめに少し高さが下がる（強く打つほど大きく下がる）
    glide = (0.07 if not soft else 0.035) * np.exp(-t / 0.08)
    body = np.zeros(L)
    for k, (ratio, amp, dec) in enumerate(P['modes']):
        ph = 2 * np.pi * np.cumsum(P['f0'] * ratio * (1 + glide)) / SR + rng.uniform(0, 2 * np.pi)
        a = amp * (0.6 if soft and k else 1.0)
        body += a * np.sin(ph) * np.exp(-t / (tau * dec))
    body *= np.minimum(1, t / 0.002)
    # 本物の太鼓の録音（皮の手ざわり）
    r = resample(rec, P['rate'])[:L]
    r = np.pad(r, (0, L - len(r)))
    r /= np.abs(r).max() + 1e-9
    r *= np.exp(-t / (tau * 1.1))  # 長さを目安に合わせる
    # バチの当たる音：はじめの短い「カッ」
    nck = int(SR * 0.012)
    ck = bandnoise(nck, P['ck'] * 0.5, P['ck'] * 1.8, rng) * np.exp(-np.arange(nck) / (SR * 0.0025))
    ck /= np.abs(ck).max() + 1e-9
    thump = np.sin(2 * np.pi * P['ck'] * 0.25 * np.arange(nck) / SR) * np.exp(-np.arange(nck) / (SR * 0.004))
    x = P['rec'] * r + 0.8 * body / (np.abs(body).max() + 1e-9)
    x[:nck] += P['click'] * (0.35 if soft else 1.0) * (ck + 0.5 * thump)
    if soft:
        x = onepole_lp(x, P['f0'] * 6)  # 弱く打つと柔らかい音（高い音がへる）
    x *= P['peak'] * (0.8 if soft else 1.0) / (np.abs(x).max() + 1e-9)
    # 最後を 30ms でフェードアウト
    nf = int(SR * 0.03); x[-nf:] *= np.linspace(1, 0, nf)
    return x


def main():
    _, taiko, _, _ = read_js(os.path.join(ROOT, 'samples', 'taikodrum.js'))
    dpath = os.path.join(ROOT, 'samples', 'drums.js')
    dtext, drums, a0, a1 = read_js(dpath)
    out_dir = os.path.join(ROOT, 'samples', 'mp3', 'drums')
    made = {}
    for id_, P in DRUMS.items():
        rec = ffmpeg_decode(base64.b64decode(taiko[str(P['src'])]))
        for soft in (False, True):
            k = id_ + ('_p' if soft else '')
            mp3 = ffmpeg_encode(make(id_, P, rec, soft))
            open(os.path.join(out_dir, k + '.mp3'), 'wb').write(mp3)
            drums[k] = base64.b64encode(mp3).decode()
            made[k] = len(mp3)
    open(dpath, 'w', encoding='utf-8').write(dtext[:a0] + json.dumps(drums, separators=(',', ':')) + dtext[a1:])
    ipath = os.path.join(ROOT, 'samples', 'mp3', 'index.json')
    idx = json.load(open(ipath))
    idx['drums'] = sorted(set(idx['drums']) | set(made))
    h = hashlib.sha1()
    for k in sorted(made): h.update(open(os.path.join(out_dir, k + '.mp3'), 'rb').read())
    idx['v'] = (idx['v'][:6] + h.hexdigest()[:4])  # 新しい録音を読み直すように
    json.dump(idx, open(ipath, 'w'), separators=(',', ':'))
    for k, n in made.items(): print(k, n, 'bytes')


if __name__ == '__main__':
    main()
