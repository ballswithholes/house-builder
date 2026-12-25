#!/usr/bin/env python3
"""把文案里新出现、正文字体还没有的字补进 fonts/sg-kai*.woff2（不必重建整套字体）。

用法：python3 tools/fonts-add.py <目录>
  目录 = 解开的 npm 包 lxgw-wenkai-webfont（SIL OFL 1.1；与 fonts-build.py 同一字体，按小块切好）：
    npm pack lxgw-wenkai-webfont && tar xzf lxgw-wenkai-webfont-*.tgz     → <目录> = package
  需要 fonttools 与 brotli。没有缺字时什么也不做。
"""
import os, re, sys, tempfile
from fontTools import subset, merge
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if len(sys.argv) < 2: sys.exit(__doc__)
SRC = sys.argv[1]
chars = set()
files = [os.path.join(ROOT, 'js', f) for f in os.listdir(os.path.join(ROOT, 'js')) if f.endswith('.js')] + [os.path.join(ROOT, 'index.html')]
for f in files:
    with open(f, encoding='utf-8') as fh: chars |= {ord(c) for c in fh.read()}
want = {c for c in chars if 0x3400 <= c <= 0x9fff}

def parts(css):
    for m in re.finditer(r"url\('\./([^']+)'\).*?unicode-range:\s*([^}]+)}", open(os.path.join(SRC, css), encoding='utf-8').read(), re.S):
        r = set()
        for p in m.group(2).replace(';', '').split(','):
            a = p.strip()[2:].split('-'); r |= set(range(int(a[0], 16), int(a[-1], 16) + 1))
        yield m.group(1), r

for name, css in (('sg-kai.woff2', 'lxgwwenkai-regular.css'), ('sg-kai-md.woff2', 'lxgwwenkai-bold.css')):
    path = os.path.join(ROOT, 'fonts', name)
    base = TTFont(path); miss = want - set(base.getBestCmap())
    if not miss: print(name, 'complete'); continue
    with tempfile.TemporaryDirectory() as tmp:
        base.flavor = None; b = os.path.join(tmp, 'base.ttf'); base.save(b); todo = [b]
        for i, (f, r) in enumerate(parts(css)):
            hit = miss & r
            if not hit: continue
            t = TTFont(os.path.join(SRC, f)); s = subset.Subsetter(subset.Options(layout_features=[], name_IDs=['*'], notdef_outline=True)); s.populate(unicodes=hit); s.subset(t)
            t.flavor = None; p = os.path.join(tmp, 'p%d.ttf' % i); t.save(p); todo.append(p)
        for p in todo:                       # 只留合并得动的表
            t = TTFont(p)
            for k in list(t.keys()):
                if k not in ('GlyphOrder', 'head', 'hhea', 'maxp', 'OS/2', 'hmtx', 'cmap', 'loca', 'glyf', 'name', 'post', 'vhea', 'vmtx') and not (p == b and k in ('GPOS', 'GSUB', 'GDEF')): del t[k]
            if p != b:
                for k in ('vhea', 'vmtx'):
                    if k in t and k not in base: del t[k]
            t.save(p)
        out = merge.Merger().merge(todo); out.flavor = 'woff2'; out.save(path)
    left = want - set(TTFont(path).getBestCmap())
    print(name, 'added', len(miss) - len(left), 'still missing', ''.join(map(chr, sorted(left))))
