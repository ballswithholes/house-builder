#!/usr/bin/env python3
"""The common soldiers from the painted officer sheets: one picture 1024 x 1024 for all four kinds.
     python3 men.py [--png dir]      writes ../skin/men.js
   front figures 200 x 384 side by side in the first 384 rows, back figures below them; round heads 224 x 224 at x = 800; shields, plates, brocade from row 768 down.
   Cloth in the colour of the side: brightness only, with the mask at two thirds (draw.js puts the colour in)."""
import sys, os, io, json, base64, colorsys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
import skin, heads
from skin import HERE, CH, cut, spread, parts, box, tight, alpha
MEN = ['wangping', 'huojun', 'xushu', 'wuyi']; W, H = 200, 384
def load(i, w):
    p = f'{CH}/shu/{i}-{w}.webp'; q = alpha(p); return q if q[..., 3].min() < 10 and (q[..., 3] > 128).mean() < 0.9 else cut(Image.open(p))
def hsv(a): r, g, b = [a[..., j] / 255 for j in range(3)]; mx, mn = np.maximum(np.maximum(r, g), b), np.minimum(np.minimum(r, g), b); d = mx - mn + 1e-6; h = np.where(mx == r, (g - b) / d % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60; return h, d / (mx + 1e-6), mx
# which paint is cloth of the side: hue from, to, least saturation
HUE = dict(wangping=(35, 100, .24, .56), huojun=(8, 28, .64, 9), xushu=(200, 350, .045, 9), wuyi=(338, 376, .36, 9))
def cloth(a, i):
    h, s, v = hsv(a); lo, hi, m, M = HUE[i]; h = np.where(h < hi - 360, h + 360, h); k = np.clip((h - lo) / 4, 0, 1) * np.clip((hi - h) / 4, 0, 1) * np.clip((s - m) / .08, 0, 1) * np.clip((M - s) / .06, 0, 1) * np.clip((v - .07) / .06, 0, 1); k = ndi.gaussian_filter(k, 2.2); return np.clip(ndi.gaussian_filter(np.clip((k - .38) * 5, 0, 1), .7), 0, 1)
def shrink(a, k): h, w = max(1, round(a.shape[0] * k)), max(1, round(a.shape[1] * k)); q = a.copy(); q[..., :3] *= q[..., 3:4] / 255; r = np.dstack([np.asarray(Image.fromarray(q[..., j]).resize((w, h), Image.LANCZOS)) for j in range(q.shape[2])]); r[..., :3] = r[..., :3] / np.maximum(r[..., 3:4], 1) * 255; return np.clip(r, 0, 255)
def grid(im, name, step=20):
    g = Image.new('RGBA', im.size, (150, 160, 175, 255)); g.alpha_composite(im); q = ImageDraw.Draw(g)
    for k in range(0, max(im.size), step): c = (255, 0, 255, 255) if k % (step * 5) == 0 else (0, 90, 255, 90); q.line([(k, 0), (k, im.size[1])], fill=c); q.line([(0, k), (im.size[0], k)], fill=c); k % (step * 5) or (q.text((k + 2, 1), str(k), fill=(0, 0, 0, 255)), q.text((1, k + 1), str(k), fill=(0, 0, 0, 255)))
    g.convert('RGB').save(name)
def grey(p, m):
    """cloth of the side: its brightness only, one half in the middle"""
    l = p[..., :3] @ np.array([.30, .59, .11]); w = m > .6; md = np.median(l[w]) if w.sum() > 50 else 128; g = np.clip(l / md * 122, 8, 250); q = p.copy(); q[..., :3] = p[..., :3] * (1 - m[..., None]) + g[..., None] * m[..., None]; return q
def scars(p, i, m):
    if i != 'huojun': return p
    r, g, b = [p[..., j] for j in range(3)]; w = ndi.gaussian_filter(((r - g > 42) & (np.abs(g - b) < 26) & (r < 175)).astype(np.float32), 1.2); w = np.clip(w * 2.4, 0, 1) * (1 - m); l = r * .3 + g * .59 + b * .11 + 26; q = p.copy()
    for j, t in enumerate((1.04, .99, .92)): q[..., j] = p[..., j] * (1 - w) + l * t * w
    return q
def swatch(i, n):
    q = load(i, 'parts'); o = [r for r in SW[i]]; x, y, w = o[n]; a = q[y:y + w, x:x + w].copy(); a[..., 3] = 255; return a
SW = dict(mifang=[(1500, 746, 250)], wangping=[(1052, 874, 136), (1228, 874, 132)], huojun=[(1162, 790, 210), (1470, 790, 228)], xushu=[(1256, 748, 212), (1532, 748, 212)])      # cloth, second cloth or armour on the sheet of 1800 x 1200
def main(png=None):
    A = np.zeros((1024, 1024, 4), np.float32); d = {'h': []}
    def put(q, x, y): A[y:y + q.shape[0], x:x + q.shape[1]] = q
    for n, i in enumerate(MEN):
        t = load(i, 'turn'); xs = parts(t)
        for z, y in ((0, 0), (2, 384)):
            f = box(t[:, xs[z][0]:xs[z][1]]); m = cloth(f, i); f = scars(f, i, m)
            if i == 'huojun' and z: yy_, xx_ = np.mgrid[0:f.shape[0], 0:f.shape[1]]; u_, v_ = xx_ / f.shape[1], yy_ / f.shape[0]; h_, s_, l_ = hsv(f); cape = (v_ > .225) & (v_ < .775) & (np.abs(u_ - .53) < .245 + .055 * (v_ - .2)); m = np.maximum(m, cape * np.clip(ndi.gaussian_filter(((s_ < .52) & (l_ < .72) & (h_ < 60)).astype(np.float32), 1.0) * 2.2 - .5, 0, 1))            # the cape too
            q = grey(skin.tune(spread(f), 1.12), m); a = f[..., 3]; q = np.dstack([q[..., :3], a, m * 255]); k = min(W / f.shape[1], H / f.shape[0]); r = shrink(q, k); o = np.zeros((H, W, 5), np.float32); o[H - r.shape[0]:, (W - r.shape[1]) // 2:(W - r.shape[1]) // 2 + r.shape[1]] = r; al = o[..., 3].copy(); e = spread(np.dstack([o[..., :3], al])); put(np.dstack([e[..., :3], al * (1 - .36 * o[..., 4] / 255)]), n * W, y)
        P, al, e, dg, yy = heads.head(i, raw=1); m = cloth(P, i); m = m * np.where(np.abs(dg) < 62, yy > .15 if i == 'xushu' else yy < -.03, True); P = scars(P, i, m); q = grey(P, m); q = np.dstack([q[..., :3], al * (1 - .36 * m)]); put(np.dstack([np.asarray(Image.fromarray(np.clip(q[..., j], 0, 255).astype(np.float32)).resize((224, 224), Image.LANCZOS)) for j in range(4)]), 800, n * 224); d['h'].append(e)
    # shields, plates, cloth with gold
    def obj(i, x0, y0, x1, y1): q = load(i, 'parts')[y0:y1, x0:x1]; r, _, _ = tight(q); return skin.tune(spread(r), 1.12)
    sh = obj('huojun', 30, 400, 780, 726); sh = scars(sh, 'huojun', np.zeros(sh.shape[:2])); h_, s_, l_ = hsv(sh); go = np.clip(ndi.gaussian_filter(np.clip((s_ - .40) / .08, 0, 1) * np.clip((l_ - .36) / .1, 0, 1), .8), 0, 1); sh = np.dstack([grey(sh, 1 - go)[..., :3], sh[..., 3] * (.64 + .36 * go)]); put(shrink(sh, .54)[:123, :360], 0, 770); s = obj('wangping', 960, 420, 1262, 750); s = shrink(s, 200 / max(s.shape[:2])); put(s[:200, :200], 364, 770)
    def tile(a, w, h, k=1, tint=1):
        a = np.concatenate([a, a[:, ::-1]], 1); a = np.concatenate([a, a[::-1] if k == 2 else a], 0); r = shrink(np.dstack([a[..., :3], np.full(a.shape[:2], 255.)]), 1); r = np.dstack([np.asarray(Image.fromarray(r[..., j]).resize((w, h), Image.LANCZOS)) for j in range(4)]); return r
    pl = tile(skin.tune(swatch('mifang', 0)[8:-8, 8:-8], 1.0), 200, 200); h, s_, v = hsv(pl); gold = np.clip((s_ - .42) / .1, 0, 1); pl = grey(pl, 1 - gold); pl[..., 3] = 255 * (.64 + .36 * gold); put(pl, 580, 770)
    br = tile(skin.tune(swatch('xushu', 1)[8:-8, 8:-8], 1.1), 360, 100, 2); h, s_, v = hsv(br); gold = np.clip((br[..., 0] - br[..., 2] - 20) / 30, 0, 1); br = grey(br, 1 - gold); br[..., 3] = 255 * (.64 + .36 * gold); put(br, 0, 900)
    im = np.clip(A, 0, 255).astype(np.uint8); rgb, mask = Image.fromarray(im[..., :3]), Image.fromarray(im[..., 3])
    if png: g = Image.new('RGBA', (1024, 1024), (90, 140, 220, 255)); q = im.copy(); q[..., 3] = np.where(im[..., 3] > 100, 255, 0); g.alpha_composite(Image.fromarray(q, 'RGBA')); g.convert('RGB').save(f'{png}/men.png'); mask.save(f'{png}/men-mask.png'); o = Image.new('RGBA', (1640, 1560), (255, 255, 255, 255))
    if png:
        for n in range(4):
            for z in (0, 1): c = Image.fromarray(np.dstack([im[z * 384:z * 384 + 384, n * 200:n * 200 + 200, :3], np.where(im[z * 384:z * 384 + 384, n * 200:n * 200 + 200, 3] > 100, 255, 0).astype(np.uint8)]), 'RGBA').resize((400, 768), Image.LANCZOS); grid(c, f'{png}/g.png'); o.paste(Image.open(f'{png}/g.png'), (n * 410, z * 780))
        o.convert('RGB').save(f'{png}/men-grid.png')
    def web(im, **o): b = io.BytesIO(); im.save(b, 'WEBP', method=6, **o); return base64.b64encode(b.getvalue()).decode()
    u, v = web(rgb, quality=82), web(mask.convert('RGB'), quality=50); open(os.path.join(HERE, '../skin/men.js'), 'w').write(f'RT.skin("men", "data:image/webp;base64,{u}", "data:image/webp;base64,{v}", {json.dumps(d, separators=(",", ":"))});\n'); print('men', len(u) // 1365, '+', len(v) // 1365, 'KB', [hex(e['sk']) for e in d['h']], [e['t'] for e in d['h']])
if __name__ == '__main__': main(sys.argv[sys.argv.index('--png') + 1] if '--png' in sys.argv else None)
