#!/usr/bin/env python3
"""The hide of a horse, painted from the side: light and dark only, the coat colour comes from the palette. python3 horse.py [--png dir] -> ../skin/horse-h.js
   512 x 512: z from -1.10 to 1.46 metres across (200 points a metre), y from 2.06 metres down."""
import sys, os, io, json, base64
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
N, K, Z0, Y0 = 512, 200, -1.10, 2.06; HERE = os.path.dirname(os.path.abspath(__file__)); rn = np.random.RandomState(7)
X, Y = np.meshgrid(np.arange(N), np.arange(N)); z, y = X / K + Z0, Y0 - Y / K; P = lambda a, b: ((a - Z0) * K, (Y0 - b) * K); sm = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
def blob(cz, cy, rz, ry, rot=0): c, s = np.cos(rot), np.sin(rot); a, b = z - cz, y - cy; return np.exp(-(((a * c + b * s) / rz) ** 2 + ((-a * s + b * c) / ry) ** 2))
L = np.full((N, N), .54)
# round forms: light from above, dark below
L += .10 * sm(1.0, 1.36, y) * sm(.75, .45, z) - .20 * sm(1.02, .80, y) * sm(.36, .22, np.abs(z)) + .05 * sm(1.3, 1.9, y - .9 * (z - .5)) * sm(.45, .75, z)
for a in [(-.52, 1.24, .20, .15, .3, .12), (.40, 1.20, .12, .20, .4, .10), (-.12, 1.20, .30, .12, 0, .05), (.70, 1.48, .16, .10, .9, .08), (1.03, 1.76, .06, .07, .8, .10), (1.16, 1.62, .03, .12, .85, .10), (-.42, .92, .07, .13, .5, .07), (.46, .95, .05, .12, 0, .07), (.43, .49, .03, .04, 0, .10), (-.66, .53, .03, .04, 0, .10)]: L += a[5] * blob(*a[:5])
for a in [(-.30, 1.02, .07, .14, .5, .10), (.27, 1.08, .06, .20, .35, .09), (.56, 1.20, .05, .16, .5, .08), (.88, 1.60, .10, .05, .95, .06), (1.10, 1.70, .05, .05, 0, .10), (-.70, 1.04, .07, .10, 0, .08), (.95, 1.86, .05, .04, 0, .06)]: L -= a[5] * blob(*a[:5])
L -= .26 * sm(.56, .18, y); mz = sm(.085, .03, np.hypot(z - 1.335, y - 1.455)); L -= .24 * mz                      # darker below the knee, dark nose
# ink: the lines of muscle and bone
im = Image.new('L', (N * 4, N * 4), 0); q = ImageDraw.Draw(im)
def ink(pts, w=2.0, k=255):
    pts = np.array(pts, float); t = np.linspace(0, len(pts) - 1, 60); i = np.minimum(t.astype(int), len(pts) - 2); u = (t - i)[:, None]; g = lambda j: pts[np.clip(j, 0, len(pts) - 1)]; c = .5 * (2 * g(i) + (g(i + 1) - g(i - 1)) * u + (2 * g(i - 1) - 5 * g(i) + 4 * g(i + 1) - g(i + 2)) * u ** 2 + (3 * g(i) - g(i - 1) - 3 * g(i + 1) + g(i + 2)) * u ** 3)
    for a, (cz, cy) in zip(np.linspace(0, 1, 60), c): x0, y0 = P(cz, cy); r = w * 2 * (.25 + np.sin(a * np.pi) ** .7); q.ellipse([x0 * 4 - r * 2, y0 * 4 - r * 2, x0 * 4 + r * 2, y0 * 4 + r * 2], fill=k)
ink([(.30, 1.34), (.22, 1.20), (.26, 1.02), (.40, .92)], 2.2, 210); ink([(.52, 1.36), (.60, 1.22), (.58, 1.08), (.52, .98)], 2.0, 200); ink([(.34, 1.10), (.42, 1.02), (.50, 1.04)], 1.4, 150)              # shoulder
ink([(-.30, 1.32), (-.26, 1.18), (-.32, 1.02), (-.30, .90)], 2.4, 210); ink([(-.62, 1.28), (-.70, 1.12), (-.62, .94), (-.55, .80)], 1.8, 170); ink([(-.44, 1.06), (-.36, .96), (-.38, .84)], 1.6, 170); ink([(-.52, .92), (-.60, .74), (-.67, .62)], 1.6, 180)      # haunch
for a in (-.14, -.05, .04, .13): ink([(a + .02, 1.20), (a - .01, 1.08), (a - .06, .97)], 1.1, 80)
ink([(.62, 1.30), (.80, 1.50), (.97, 1.72)], 1.9, 190); ink([(.56, 1.48), (.70, 1.60), (.86, 1.78)], 1.2, 110); ink([(.70, 1.30), (.86, 1.46), (1.00, 1.66)], 1.2, 120)                                                                                                     # neck
ink([(1.02, 1.86), (1.00, 1.76), (1.05, 1.67), (1.12, 1.64)], 2.0, 220); ink([(1.13, 1.76), (1.19, 1.68), (1.25, 1.58)], 1.4, 170); ink([(1.26, 1.44), (1.31, 1.47), (1.35, 1.46)], 1.6, 230); ink([(1.33, 1.52), (1.36, 1.50), (1.35, 1.47)], 1.8, 240); ink([(1.07, 1.80), (1.10, 1.81), (1.13, 1.78)], 1.8, 230)      # head
for cz in (.415, .455): ink([(cz, .82), (cz + .006, .66), (cz, .52)], 1.0, 120); ink([(cz, .43), (cz - .004, .30), (cz, .18)], 1.1, 150)
for cz in (-.63, -.595): ink([(cz - .02, .48), (cz - .005, .34), (cz + .01, .18)], 1.1, 150)
I = np.asarray(im.resize((N, N), Image.LANCZOS)).astype(float) / 255; L -= .30 * I + .10 * ndi.gaussian_filter(I, 4); L += .06 * np.roll(ndi.gaussian_filter(I, 1.6), (2, 3), (0, 1))
# hairs lie along the body, down the legs, along the neck
def hair(ang, l=7): n = rn.randn(N + 200, N + 200); n = ndi.gaussian_filter(n, (.55, l)); n = ndi.rotate(n, ang, reshape=False, order=1)[100:-100, 100:-100]; return n / n.std()
b, g, nk = hair(-8), hair(84), hair(42); wl = sm(.98, .84, y); wn = sm(.50, .72, z) * sm(1.18, 1.34, y); h = b * (1 - wl) * (1 - wn) + g * wl + nk * wn * (1 - wl); L += .034 * h
d = ndi.gaussian_filter(rn.randn(N, N), 5); d /= d.std(); L += .022 * d * sm(.4, -.3, z) + .02 * ndi.gaussian_filter(rn.randn(N, N), 22) / .009 * .4
L = np.clip((L - .5) * 1.45 + .47, .05, .98); a = np.where(mz > .5, 164, 164).astype(np.uint8); im = (L * 255 * .88).astype(np.uint8)
if '--png' in sys.argv: Image.fromarray(im).save(sys.argv[sys.argv.index('--png') + 1] + '/horse.png')
web = lambda x, q: base64.b64encode((lambda b: (x.save(b, 'WEBP', method=6, quality=q), b.getvalue())[1])(io.BytesIO())).decode(); u, v = web(Image.fromarray(im).convert('RGB'), 80), web(Image.fromarray(a).resize((64, 64)).convert('RGB'), 60)
open(os.path.join(HERE, '../skin/horse-h.js'), 'w').write(f'RT.skinHead("horse", "data:image/webp;base64,{u}", "data:image/webp;base64,{v}", {{}});\n'); print('horse', len(u) // 1365, 'KB')
