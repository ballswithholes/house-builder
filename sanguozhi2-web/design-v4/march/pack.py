#!/usr/bin/env python3
"""Marching figures for the world map: cuts out the photographs of run.js, adds a fine ink outline and a soft shadow, packs one sheet and its dye.
   python3 -I pack.py <folder of photographs> <name: march | march-g> <frames>   ->  art/land/<name>.js
   Every cell: [x, y, w, h, foot x, foot y] in pixels of the sheet, 40 pixels to the metre (ram and cart 30); the dye sheet is half as fine: how much of the ruler's colour each point takes."""
import base64, io, json, os, sys
import numpy as np
from PIL import Image, ImageFilter
SRC, NAME, F = sys.argv[1], sys.argv[2], int(sys.argv[3]); ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); N, PIT, W = 400, 0.60, 2048
foot = {'spear': (0.34, 0.30), 'shield': (0.36, 0.32), 'bow': (0.34, 0.30), 'ram': (2.5, 1.15), 'cart': (3.1, 0.75), 'huangzhong': (0.40, 0.34), 'zhugeliang': (0.40, 0.34), 'dianwei': (0.42, 0.36)}   # half length and width of the shadow, metres
UP = {'horse': 1.4, 'ram': 1.35, 'huangzhong': 0.9, 'zhugeliang': 0.9, 'dianwei': 0.9}   # as in run.js
order = ['spear', 'shield', 'bow', 'horse', 'cart', 'ram'] if NAME == 'march' else sorted(f[:-7] for f in os.listdir(SRC) if f.endswith('.0.webp'))
def blur(a, r): return np.asarray(Image.fromarray(np.clip(a * 255, 0, 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r))).astype(float) / 255
cells = []; cut = 0
for k in order:
    px = 60 if k in ('ram', 'cart') else 80; A, B = [np.asarray(Image.open('%s/%s.%d.webp' % (SRC, k, t)).convert('RGBA')).astype(float) / 255 for t in (0, 1)]; a0, b0 = foot.get(k, (1.15, 0.36))
    for d in range(5):
        for i in range(F):
            p, q = [M[d * N:(d + 1) * N, i * N:(i + 1) * N] for M in (A, B)]; al = p[..., 3]; cut += int(max(al[0].max(), al[-1].max(), al[:, 0].max(), al[:, -1].max()) > 0.5)
            dye = np.clip((q[..., :3] - p[..., :3]).max(-1), 0, 1) * (al > 0.02)
            # the ground under the figure: a point of the picture -> metres to the right and away, turned into the figure's own directions
            yy, xx = np.mgrid[0:N, 0:N]; fy = N / 2 + UP.get(k, 1.5 if NAME == 'march-g' else 0.9) * np.cos(PIT) * px; X = (xx - N / 2) / px + 0.05; Y = -(yy - fy) / px / np.sin(PIT) + 0.02; t = d * np.pi / 4; f, s = X * np.sin(t) + Y * np.cos(t), X * np.cos(t) - Y * np.sin(t)
            sh = np.clip(1.25 - np.hypot(f / a0, s / b0) * 0.85, 0, 1) ** 1.2 * 0.50
            P = np.dstack([p[..., :3] * al[..., None], al, dye * al]); n = N // 2; P = P.reshape(n, 2, n, 2, 5).mean((1, 3)); al, c, dy = P[..., 3], P[..., :3], P[..., 4]; sh = sh.reshape(n, 2, n, 2).mean((1, 3))
            c = c / np.maximum(al, 1e-4)[..., None]; c = np.clip((c - 0.42) * 1.10 + 0.47, 0, 1); e = np.clip(blur(al, 0.9) * 2.4, 0, 1) * 0.80 * (1 - al)                    # a touch brighter and crisper; the outline
            o = al + e + sh * (1 - al - e); rgb = (c * al[..., None] + np.array([0.13, 0.09, 0.07]) * e[..., None] + np.array([0.06, 0.07, 0.05]) * (sh * (1 - al - e))[..., None]) / np.maximum(o, 1e-4)[..., None]
            ys, xs = np.where(o > 0.03); x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
            cells.append((k, d, i, np.dstack([rgb, o])[y0:y1, x0:x1], (dy / np.maximum(o, 1e-4))[y0:y1, x0:x1], n / 2 - x0, fy / 2 - y0))
at = {k: [None] * (5 * F) for k in order}; x = y = 4; h = 0; spots = []
for c in sorted(cells, key=lambda c: -c[3].shape[0]):
    h1, w1 = c[3].shape[:2]; w2, h2 = (w1 + 5) & ~1, (h1 + 5) & ~1
    if x + w2 > W: x, y, h = 4, y + h, 0
    spots.append((c, x, y)); at[c[0]][c[1] * F + c[2]] = [x, y, w1, h1, round(c[5], 1), round(c[6], 1)]; x += w2; h = max(h, h2)
H = (y + h + 4 + 7) // 8 * 8; S = np.zeros((H, W, 4)); D = np.zeros((H, W))
for c, x, y in spots: h1, w1 = c[3].shape[:2]; S[y:y + h1, x:x + w1] = c[3]; D[y:y + h1, x:x + w1] = c[4]
D = D.reshape(H // 2, 2, W // 2, 2).max((1, 3))
def enc(im, q): b = io.BytesIO(); im.save(b, 'WEBP', quality=q, method=6, alpha_quality=86); return b.getvalue()
sb = enc(Image.fromarray((S * 255).astype('uint8'), 'RGBA'), 82); db = enc(Image.fromarray((D * 255).astype('uint8')).convert('RGB'), 72)
with open('%s/art/land/%s.js' % (ROOT, NAME), 'w') as f:
    f.write('/* 三国志 · 大地图上行军的人马（design-v4/march：战场上的兵将照下来的） */\nSG.Land.put(%s,%s);\n' % (json.dumps(NAME + '-at'), json.dumps({'h': H, 'f': F, 'at': at}, separators=(',', ':'))))
    f.write("SG.Land.put('%s','data:image/webp;base64,%s');\nSG.Land.put('%s-d','data:image/webp;base64,%s');\n" % (NAME, base64.b64encode(sb).decode(), NAME, base64.b64encode(db).decode()))
print(NAME, W, 'x', H, len(sb) // 1024, 'KB +', len(db) // 1024, 'KB dye,', len(cells), 'cells,', cut, 'touch the edge')
if len(sys.argv) > 4: v = np.array([0.42, 0.50, 0.26]) * (1 - S[..., 3:]) + (S[..., :3] + np.kron(D, np.ones((2, 2)))[..., None] * np.array([0.16, 0.42, 0.72])).clip(0, 1) * S[..., 3:]; Image.fromarray((v * 255).astype('uint8')).save(sys.argv[4], quality=88)
