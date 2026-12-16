#!/usr/bin/env python3
"""把开源字体裁成游戏用得到的字，写入 fonts/（woff2）。

用法：python3 tools/fonts-build.py <字体源目录>
  需要 fonttools 与 brotli（pip install fonttools brotli）。源字体（均为 SIL OFL 1.1）：
    MaShanZheng-Regular.ttf      github.com/google/fonts  ofl/mashanzheng       马善政毛笔楷书 → sg-brush.woff2（标题）
    LXGWWenKai-Regular.ttf       github.com/lxgw/LxgwWenKai releases v1.520     霞鹜文楷       → sg-kai.woff2（正文）
    LXGWWenKai-Medium.ttf        同上                                             霞鹜文楷 中粗  → sg-kai-md.woff2（粗体）
    EBGaramond[wght].ttf         github.com/google/fonts  ofl/ebgaramond         → sg-garamond.woff2（拉丁字母 · 数字）
    EBGaramond-Italic[wght].ttf  同上                                             → sg-garamond-it.woff2
  字表：js/*.js 与 index.html 里出现过的全部非 ASCII 字符，再加 ASCII、拉丁补充、常用标点。
  改了文案出现新字时重跑本脚本（tests/fonts.js 会报告字体里缺的字）。
"""
import os, sys, subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1] if len(sys.argv) > 1 else None
if not SRC:
    sys.exit(__doc__)
OUT = os.path.join(ROOT, 'fonts')
os.makedirs(OUT, exist_ok=True)

chars = set()
files = [os.path.join(ROOT, 'js', f) for f in os.listdir(os.path.join(ROOT, 'js')) if f.endswith('.js')]
files.append(os.path.join(ROOT, 'index.html'))
for f in files:
    with open(f, encoding='utf-8') as fh:
        for ch in fh.read():
            if ord(ch) > 0x7e:
                chars.add(ord(ch))
used = ','.join('U+%04X' % c for c in sorted(chars))
BASE = 'U+0020-007E,U+00A0-00FF,U+2010-2027,U+2030-205E,U+3000-303F,U+FF01-FF5E'
LATIN = 'U+0020-007E,U+00A0-017F,U+2010-2027,U+2030-203A,U+20AC,U+2122,U+2190-2193,U+2212'

JOBS = [
    ('MaShanZheng-Regular.ttf', 'sg-brush.woff2', BASE + ',' + used, '*'),
    ('LXGWWenKai-Regular.ttf', 'sg-kai.woff2', BASE + ',' + used, 'kern,liga,locl'),
    ('LXGWWenKai-Medium.ttf', 'sg-kai-md.woff2', BASE + ',' + used, 'kern,liga,locl'),
    ('EBGaramond[wght].ttf', 'sg-garamond.woff2', LATIN, 'kern,liga,lnum,tnum,onum,pnum,smcp,c2sc'),
    ('EBGaramond-Italic[wght].ttf', 'sg-garamond-it.woff2', LATIN, 'kern,liga,lnum,tnum'),
]
for src, out, uni, feat in JOBS:
    p = os.path.join(SRC, src)
    if not os.path.exists(p):
        print('skip (missing source)', src)
        continue
    subprocess.run(['pyftsubset', p, '--unicodes=' + uni, '--flavor=woff2', '--layout-features=' + feat,
                    '--no-hinting', '--desubroutinize', '--output-file=' + os.path.join(OUT, out)], check=True)
    print('%-22s %8d bytes' % (out, os.path.getsize(os.path.join(OUT, out))))
print('chars', len(chars))
