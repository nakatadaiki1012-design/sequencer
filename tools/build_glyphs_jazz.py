#!/usr/bin/env python3
"""js/glyphs_jazz.js を作る：手書き風（ジャズ譜）の楽譜記号。SMuFL フォント Petaluma から。

js/glyphs.js にある記号と同じ名前のものを Petaluma から取り出します（ない記号は Bravura のまま）。
字体（fonts/jazz/petaluma-script.woff2）とライセンス（fonts/OFL-Petaluma.txt）も書き出します。

つかい方:  pip install fonttools brotli
          python3 tools/build_glyphs_jazz.py [--cache DIR]

Petaluma (c) Steinberg Media Technologies GmbH, SIL Open Font License 1.1.
"""
import argparse
import json
import os
import re
import sys
import tempfile
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_glyphs import num, to_path, pt  # noqa: E402  同じ書き方で出す

from fontTools.pens.recordingPen import DecomposingRecordingPen  # noqa: E402
from fontTools.ttLib import TTFont  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = 'https://raw.githubusercontent.com/steinbergmedia/petaluma/master/redist/'
SOURCES = {
    'Petaluma.otf': RAW + 'otf/Petaluma.otf',
    'PetalumaScript.otf': RAW + 'otf/PetalumaScript.otf',
    'petaluma_metadata.json': RAW + 'petaluma_metadata.json',
    'OFL.txt': RAW + 'OFL.txt',
    'glyphnames.json': 'https://raw.githubusercontent.com/w3c/smufl/gh-pages/metadata/glyphnames.json',
}

TIME_K = 0.62  # 拍子の数字を小さくする倍率


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--cache', default=os.path.join(tempfile.gettempdir(), 'petaluma-cache'))
    args = ap.parse_args()
    os.makedirs(args.cache, exist_ok=True)
    src = {}
    for name, url in SOURCES.items():
        path = os.path.join(args.cache, name)
        if not (os.path.exists(path) and os.path.getsize(path) > 100):
            with urllib.request.urlopen(url, timeout=120) as r, open(path, 'wb') as f:
                f.write(r.read())
        src[name] = path

    base = open(os.path.join(ROOT, 'js', 'glyphs.js'), encoding='utf-8').read()
    want = re.findall(r'^    ([A-Za-z0-9_]+): \{d:', base, re.M)
    meta = json.load(open(src['petaluma_metadata.json'], encoding='utf-8'))
    names = json.load(open(src['glyphnames.json'], encoding='utf-8'))
    font = TTFont(src['Petaluma.otf'])
    scale = 4.0 / font['head'].unitsPerEm
    cmap = font.getBestCmap()
    gs = font.getGlyphSet()
    hmtx = font['hmtx']

    glyphs, missing = {}, []
    for name in want:
        info = names.get(name)
        gname = cmap.get(int(info['codepoint'][2:], 16)) if info else None
        bb = meta['glyphBBoxes'].get(name)
        if gname is None or not bb:
            missing.append(name)
            continue
        pen = DecomposingRecordingPen(gs)
        gs[gname].draw(pen)
        # Petaluma の拍子の数字は とても大きい（4 は五線いっぱい）。上下にならべて書けるように、小さくして入れる
        k = TIME_K if re.match(r'timeSig(\d|CutCommon)$', name) else 1.0
        d = to_path(pen.value, scale * k)
        if not d:
            missing.append(name)
            continue
        bbox = [k * bb['bBoxSW'][0], -k * bb['bBoxNE'][1], k * bb['bBoxNE'][0], -k * bb['bBoxSW'][1]]
        w = k * meta.get('glyphAdvanceWidths', {}).get(name, hmtx[gname][0] * scale)
        glyphs[name] = {'d': d, 'w': float(num(w)), 'bbox': [float(num(v)) for v in bbox]}
    anchors = {}
    for name in glyphs:
        a = meta['glyphsWithAnchors'].get(name)
        if a:
            anchors[name] = {k: pt(v) for k, v in sorted(a.items())}
    defaults = {k: v for k, v in meta['engravingDefaults'].items() if isinstance(v, (int, float))}

    def js(o):
        return json.dumps(o, separators=(',', ':'), ensure_ascii=False)

    lines = [
        '// glyphs_jazz.js — 手書き風（ジャズ譜）の楽譜記号の形のデータ。楽譜の「記号の形」で「ジャズ（手書き風）」をえらんだときだけ読みこみます。',
        '// tools/build_glyphs_jazz.py で自動生成。手で編集しないでください。',
        '// 形は SMuFL フォント Petaluma から取り出したものです。',
        '// Petaluma © Steinberg Media Technologies GmbH, SIL Open Font License 1.1',
        '// （ライセンス本文: fonts/OFL-Petaluma.txt）',
        '// 単位・原点は js/glyphs.js と同じ。ここにない記号は、js/glyphs.js の形を使います。',
        '// font: %s %s' % (meta.get('fontName'), meta.get('fontVersion')),
        '/* eslint-disable */',
        'const GlyphsJazz = {',
        '  g: {',
    ]
    for name, g in glyphs.items():
        lines.append('    %s: {d:%s,w:%s,bbox:%s},' % (name, js(g['d']), num(g['w']), js(g['bbox'])))
    lines += ['  },', '  anchors: %s,' % js(anchors), '  defaults: %s,' % js(defaults), '};',
              "if (typeof module !== 'undefined' && module.exports) module.exports = GlyphsJazz;", '']
    with open(os.path.join(ROOT, 'js', 'glyphs_jazz.js'), 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines))

    os.makedirs(os.path.join(ROOT, 'fonts', 'jazz'), exist_ok=True)
    with open(os.path.join(ROOT, 'fonts', 'OFL-Petaluma.txt'), 'w', encoding='utf-8') as f:
        f.write(open(src['OFL.txt'], encoding='utf-8').read())
    tf = TTFont(src['PetalumaScript.otf'])
    tf.flavor = 'woff2'
    tf.save(os.path.join(ROOT, 'fonts', 'jazz', 'petaluma-script.woff2'))
    print('glyphs: %d / %d   missing: %s' % (len(glyphs), len(want), ' '.join(missing) or '-'))


if __name__ == '__main__':
    main()
