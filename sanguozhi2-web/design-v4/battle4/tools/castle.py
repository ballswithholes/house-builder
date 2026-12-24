#!/usr/bin/env python3
"""Paints the materials of the fortress (castle.js): eleven tiles of 512 x 512 in one strip -> skin/castle.js
   python3 castle.py FONTDIR [--png out.png]     FONTDIR holds sg-brush.ttf and sg-kai-md.ttf (made from fonts/*.woff2 with fontTools)"""
import sys, io, os, base64, numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy import ndimage as nd
S = 512; R = np.random.default_rng(7); Y, X = np.mgrid[0:S, 0:S].astype(np.float32); FD = sys.argv[1]
def noise(f, seed=0, oct=4, sx=1, sy=1):                      # seamless value noise 0..1
    r = np.random.default_rng(seed + 1000); o = np.zeros((S, S), np.float32); a = 1; t = 0
    for i in range(oct):
        n = max(2, int(f * 2 ** i)); nx = max(2, int(n * sx)); ny = max(2, int(n * sy)); g = r.random((ny, nx)).astype(np.float32); o += a * nd.map_coordinates(g, [Y / S * ny, X / S * nx], order=3, mode='grid-wrap'); t += a; a *= .5
    o /= t; return np.clip((o - .5) * 1.5 + .5, 0, 1)
def lerp(a, b, k): k = np.asarray(k, np.float32); k = k[..., None] if k.ndim == 2 else k; return a * (1 - k) + b * k
def col(h): return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)
def light(h, k=1.0, amb=.62):                                 # relief: light from the upper left
    gy, gx = np.gradient(np.pad(h, 2, mode='wrap')); gx = gx[2:-2, 2:-2]; gy = gy[2:-2, 2:-2]; return np.clip(amb + .38 - (gx * .6 + gy * -.0 + gy * .8) * -k * 1.0, .25, 1.5)
def cells(nx, ny, off, gap, rnd=.10, jit=0, seed=0):          # courses of blocks: height, id, distance to the joint
    r = np.random.default_rng(seed); wob = (noise(6, seed + 5) - .5) * jit; row = np.floor((Y + wob * 8) / S * ny).astype(int) % ny; xs = (X + wob * 8) / S * nx + off * (row % 2); shift = r.random((ny,)) * (0 if off == .5 else .5); xs = xs + shift[row]; ci = np.floor(xs).astype(int) % nx; fx = xs - np.floor(xs); fy = (Y + wob * 8) / S * ny % 1; bw, bh = S / nx, S / ny; dx = np.minimum(fx, 1 - fx) * bw; dy = np.minimum(fy, 1 - fy) * bh; d = np.minimum(dx, dy); rr = rnd * min(bw, bh); cx = np.maximum(rr - dx, 0); cy = np.maximum(rr - dy, 0); d = np.where((dx < rr) & (dy < rr), rr - np.hypot(cx, cy), d); h = np.clip((d - gap) / (gap * 1.6), 0, 1); return h, row * nx + ci, d
def tone(idx, n, seed, amt): r = np.random.default_rng(seed); return (1 + (r.random((n, 3)) - .5) * amt * .22 + (r.random((n, 1)) - .5) * amt * 2.0)[idx % n].astype(np.float32)
def sharpen(c): b = np.stack([nd.gaussian_filter(c[..., i], 1.4, mode='wrap') for i in range(3)], -1); return c + (c - b) * .55
def brick(weak=0):
    h, i, d = cells(4, 8, .5, 3.4, .16, .55, 3 + weak); chip = np.clip((noise(20, 11) - .66) * 6, 0, 1) * (d < 12); h = h * (1 - chip * .8); hh = nd.gaussian_filter(h, 1.2, mode='wrap') * 9 + noise(24, 4) * 3.2 + noise(60, 5, 2) * 1.6
    c = np.ones((S, S, 3), np.float32) * col('8b929b'); c *= tone(i, 32, 9, .20); warm = np.random.default_rng(21).random(32)[i % 32] > .84; c = np.where(warm[..., None], c * np.array([1.10, 1.0, .88]), c); c = lerp(c, c * np.array([.82, .86, .92]), noise(5, 6)); c = lerp(col('4c4a4a') * np.ones_like(c) * (.8 + .4 * noise(40, 7))[..., None], c, np.clip(h * 1.15, 0, 1)); m = np.clip((noise(4, 8) - .60) * 4, 0, 1) * np.clip(1.2 - h, .25, 1); c = lerp(c, col('67703f') * np.ones_like(c), m * .55)
    if weak:                                                  # great cracks, fallen facing with rubble behind, boards nailed over it
        n = noise(3, 31, 3); fall = np.clip((n - .60) * 9, 0, 1); edge = np.clip(1 - np.abs(n - .60) * 26, 0, 1); r2, j, d2 = cells(6, 7, .3, 3.0, .45, 1.6, 77); hh = np.where(fall > .5, nd.gaussian_filter(r2, 2, mode='wrap') * 14 - 10, hh) - edge * 5; c = lerp(c, col('a08c6c') * tone(j, 42, 5, .4) * (.45 + .6 * r2[..., None]), fall)
        im = Image.new('L', (S, S), 0); dr = ImageDraw.Draw(im); r = np.random.default_rng(12)
        for s in range(7):
            x, y = r.random() * S, 0; a = 1.3 + r.random() * .6
            for k in range(26): nx, ny = x + np.cos(a) * 24, y + np.sin(a) * 24; dr.line((x, y, nx, ny), fill=255, width=int(5 - k * .12) if k < 20 else 2); x, y = nx, ny; a += (r.random() - .5) * 1.3; a = np.clip(a, .7, 2.5)
        q = nd.gaussian_filter(np.asarray(im, np.float32) / 255, .9); hh = hh - q * 9; c = lerp(c, c * .22, q)
    return sharpen(c * light(hh, .16)[..., None])
def ashlar():
    h, i, d = cells(3, 4, .33, 4.0, .10, .35, 5); chis = noise(8, 14, 3, 6, 1); hh = nd.gaussian_filter(h, 2.0, mode='wrap') * 13 + chis * 4 + noise(40, 15, 2) * 2.4; c = np.ones((S, S, 3), np.float32) * col('a59c8c'); c *= tone(i, 24, 19, .20); c = lerp(c, c * np.array([.72, .74, .74]), noise(6, 16) * .8); c = lerp(col('453f3a') * np.ones_like(c), c, np.clip(h * 1.1 + .05, 0, 1)); rim = np.clip(1 - np.abs(d - 9) / 3, 0, 1); c *= (1 + rim * .16)[..., None]; m = np.clip((noise(5, 18) - .55) * 4, 0, 1); c = lerp(c, col('62703c') * np.ones_like(c), m * .45); return sharpen(c * light(hh, .15)[..., None])
def pave():
    h, i, d = cells(4, 4, .5, 3.0, .08, .5, 15); hh = nd.gaussian_filter(h, 1.6, mode='wrap') * 8 + noise(18, 24) * 4; c = np.ones((S, S, 3), np.float32) * col('b3a68f'); c *= tone(i, 16, 29, .24); c = lerp(c, c * .74, noise(5, 26) * .8); c = lerp(col('5a5041') * np.ones_like(c), c, np.clip(h * 1.1, 0, 1)); return sharpen(c * light(hh, .15)[..., None])
def timber():
    n = 5; w = S / n; k = np.floor(X / w).astype(int); f = X % w; e = np.minimum(f, w - f); g = noise(3, 41, 5, 14, 1) + .25 * np.sin((X * .22 + noise(2, 43, 3, 3, 1) * 26)); knot = np.clip((noise(5, 44, 2, 1, .6) - .74) * 7, 0, 1); hh = np.clip(e / 4, 0, 1) * 9 + g * 7 - knot * 4; c = np.ones((S, S, 3), np.float32) * col('77573a'); c *= tone(k, 5, 49, .30); c = lerp(c, c * .55, np.clip(g * 1.1 - .25, 0, 1)); c = lerp(c, c * .45, knot); c = lerp(col('20160f') * np.ones_like(c), c, np.clip(e / 3.4, 0, 1)); o = c * light(hh, .13)[..., None]
    for j in range(n):
        for y in (40, 296):
            for dx in (.28, .72): cx, cy = (j + dx) * w, y; r = np.hypot(X - cx, Y - cy); o = lerp(o, o * .45, np.clip(1 - (np.hypot(X - cx - 2, Y - cy - 3) - 6) / 4, 0, 1) * .8); o = lerp(o, col('6d7078') * np.ones_like(o) * (1.25 - .07 * ((X - cx) + (Y - cy)))[..., None].clip(.4, 1.7), np.clip(6.5 - r, 0, 1))
    return sharpen(o)
def lacquer():
    g = noise(3, 51, 5, 16, 1); c = np.ones((S, S, 3), np.float32) * col('a62a1c'); c = lerp(c, c * .66, g * .8); c = lerp(c, col('d85a38') * np.ones_like(c), np.clip((noise(4, 53, 3, 6, 1) - .62) * 2.2, 0, .5)); wear = np.clip((noise(9, 55) - .74) * 6, 0, 1); c = lerp(c, col('6e4530') * np.ones_like(c), wear * .8); return sharpen(c * light(g * 5, .12)[..., None])
def img(fn, sc=2):
    im = Image.new('RGB', (S * sc, S * sc)); fn(ImageDraw.Draw(im), S * sc, im); return np.asarray(im.resize((S, S), Image.LANCZOS), np.float32) / 255
G1, G2, G3 = (232, 184, 84), (156, 104, 36), (255, 232, 160)
def frieze():                                                 # upper half: blue and green painted beam; lower half: red with a gold meander
    def f(d, n, im):
        H = n // 2; d.rectangle((0, 0, n, H), fill=(28, 84, 118)); d.rectangle((0, 0, n, H * .10), fill=G2); d.rectangle((0, H * .02, n, H * .075), fill=G1); d.rectangle((0, H * .90, n, H), fill=G2); d.rectangle((0, H * .925, n, H * .98), fill=G1)
        for k in range(3):
            x0 = k * n / 3; w = n / 3; cx = x0 + w / 2; cy = H / 2; d.polygon([(x0, H * .14), (x0 + w * .22, cy), (x0, H * .86)], fill=(32, 118, 86)); d.polygon([(x0 + w, H * .14), (x0 + w * .78, cy), (x0 + w, H * .86)], fill=(32, 118, 86)); d.line([(x0, H * .14), (x0 + w * .22, cy), (x0, H * .86)], fill=G1, width=8); d.line([(x0 + w, H * .14), (x0 + w * .78, cy), (x0 + w, H * .86)], fill=G1, width=8)
            for r, c in ((H * .31, G2), (H * .28, G1), (H * .235, (150, 32, 24)), (H * .19, G1), (H * .15, (24, 70, 104)), (H * .07, G3)): d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=c)
            for a in range(8): q = a * np.pi / 4; d.line((cx + np.cos(q) * H * .08, cy + np.sin(q) * H * .08, cx + np.cos(q) * H * .22, cy + np.sin(q) * H * .22), fill=G1, width=6)
        d.rectangle((0, H, n, n), fill=(150, 34, 24)); d.rectangle((0, H, n, H * 1.09), fill=G2); d.rectangle((0, H * 1.02, n, H * 1.07), fill=G1); d.rectangle((0, H * 1.91, n, n), fill=G2); d.rectangle((0, H * 1.93, n, H * 1.98), fill=G1); m = 8; w = n / m
        for k in range(m): x = k * w; y0, y1 = H * 1.24, H * 1.76; u = w / 8; v = (y1 - y0) / 6; P = [(x + u, y1), (x + u, y0), (x + 7 * u, y0), (x + 7 * u, y1 - v), (x + 3 * u, y1 - v), (x + 3 * u, y0 + 2 * v), (x + 5 * u, y0 + 2 * v), (x + 5 * u, y0 + 3.4 * v)]; d.line(P, fill=G1, width=12, joint='curve'); d.line((x + u, y1, x + w + u, y1), fill=G1, width=12)
    c = img(f); return sharpen(c * (.72 + .42 * noise(14, 61))[..., None] * light(c.mean(-1) * 9, .10, .64)[..., None])
def door():                                                   # one leaf: iron-bound red boards, rows of gilded studs, a lion's head with a ring
    base = lacquer() * .82; k = X % (S / 4); e = np.minimum(k, S / 4 - k); base = lerp(base * .30, base, np.clip(e / 3, 0, 1)); hh = np.zeros((S, S), np.float32); o = base
    for y in (30, 256, 482): b = np.clip((26 - np.abs(Y - y)) / 2, 0, 1); hh += b * 6; o = lerp(o, col('4a4d55') * np.ones_like(o) * (.75 + .5 * noise(20, 71))[..., None], b)
    b = np.clip((18 - np.minimum(X, S - 1 - X)) / 2, 0, 1); hh = np.maximum(hh, b * 6); o = lerp(o, col('4a4d55') * np.ones_like(o) * (.75 + .5 * noise(20, 72))[..., None], b); o = o * light(hh, .12)[..., None]
    def dome(o, cx, cy, r, c): q = np.hypot(X - cx, Y - cy); o = lerp(o, o * .30, np.clip(1 - (np.hypot(X - cx - r * .25, Y - cy - r * .4) - r) / (r * .35), 0, 1) * .75); z = np.sqrt(np.clip(1 - (q / r) ** 2, 0, 1)); l = .34 + .72 * np.clip(z * .55 - (X - cx) / r * .42 - (Y - cy) / r * .58, 0, 1.4) + .9 * np.clip(1 - np.hypot(X - cx + r * .34, Y - cy + r * .42) / (r * .30), 0, 1); return lerp(o, col(c) * np.ones_like(o) * l[..., None], np.clip(r - q, 0, 1))
    for y in (84, 143, 202, 310, 369, 428):
        for x in (72, 164, 256, 348, 440): o = dome(o, x, y, 21, 'e0a83e')
    cx, cy = 410, 256; o = dome(o, cx, cy, 46, 'c98d34'); o = dome(o, cx - 17, cy - 12, 11, 'ffd070'); o = dome(o, cx + 17, cy - 12, 11, 'ffd070'); o = dome(o, cx, cy + 8, 14, 'e8b04a'); q = np.abs(np.hypot(X - cx, Y - (cy + 46)) - 36); o = lerp(o, col('f0bc56') * np.ones_like(o) * (1.2 - q / 9)[..., None].clip(.3, 1.2), np.clip(7 - q, 0, 1) * (Y > cy + 14)); return sharpen(np.clip(o, 0, 1.4))
def glyph(im, ch, box, font, fill, stroke=0, sf=None): f = ImageFont.truetype(f'{FD}/{font}.ttf', int(box[2])); d = ImageDraw.Draw(im); b = d.textbbox((0, 0), ch, font=f, stroke_width=stroke); d.text((box[0] - (b[0] + b[2]) / 2, box[1] - (b[1] + b[3]) / 2), ch, font=f, fill=fill, stroke_width=stroke, stroke_fill=sf)
def banner():                                                 # left: long hanging banner. right: flag for a pole
    def f(d, n, im):
        for x0, w, tail in ((0, n // 2, 1), (n // 2, n // 2, 0)):
            d.rectangle((x0, 0, x0 + w, n), fill=(146, 22, 20)); 
            for yy in range(0, n, 128):                       # damask: rings and lozenges, tone in tone
                for xx in range(0, w, 128): X0 = x0 + xx + (64 if (yy // 128) % 2 else 0); d.ellipse((X0 + 26, yy + 26, X0 + 102, yy + 102), outline=(170, 38, 30), width=7); d.polygon([(X0 + 64, yy + 44), (X0 + 84, yy + 64), (X0 + 64, yy + 84), (X0 + 44, yy + 64)], fill=(170, 38, 30))
            b = 30; d.rectangle((x0, 0, x0 + w - 1, n - 1), outline=(40, 14, 16), width=b); d.rectangle((x0 + b, b, x0 + w - b, n - b), outline=G1, width=10); d.rectangle((x0 + b + 18, b + 18, x0 + w - b - 18, n - b - 18), outline=G2, width=5); cx = x0 + w / 2; cy = n * .40 if tail else n * .44; r = w * .335
            d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(40, 14, 16)); d.ellipse((cx - r + 9, cy - r + 9, cx + r - 9, cy + r - 9), outline=G1, width=11); glyph(im, '曹', (cx, cy, r * 1.42), 'sg-brush', G3, 3, G2)
            y = n * .72 if tail else n * .80
            for k in range(3): q = y + k * n * .06; d.line([(x0 + w * (.16 + .68 * t / 40), q + np.sin(t / 40 * 6 * np.pi) * 16) for t in range(41)], fill=G1 if k != 1 else G2, width=9, joint='curve')
    c = img(f); fold = np.sin(X / S * 4 * np.pi * 2 + noise(2, 91, 2) * 4) * .5 + noise(3, 92, 3, 3, 1); return c * (.62 + .46 * fold)[..., None].clip(.4, 1.25) * (.86 + .28 * noise(40, 93, 2))[..., None]
def relief():                                                 # upper half: carved cloud scroll. lower half: a row of corbels
    def f(d, n, im):
        H = n // 2; d.rectangle((0, 0, n, n), fill=(70, 70, 70)); d.rectangle((0, 0, n, H * .12), fill=(210, 210, 210)); d.rectangle((0, H * .88, n, H), fill=(210, 210, 210)); w = n / 4
        for k in range(-1, 5):
            x = k * w; P = []
            for t in range(60): a = t / 59 * 4.2 * np.pi; r = H * .30 * (1 - t / 62); P.append((x + w * .5 + np.cos(a) * r, H * .5 + np.sin(a) * r))
            d.line(P, fill=(230, 230, 230), width=26, joint='curve'); d.line([(x + w * .5 + H * .30, H * .5), (x + w * .95, H * .30), (x + w * 1.25, H * .72)], fill=(230, 230, 230), width=24, joint='curve')
        m = 4; w = n / m
        for k in range(m): x = k * w; d.rectangle((x, H, x + w, n), fill=(24, 24, 24)); d.polygon([(x + w * .22, H), (x + w * .78, H), (x + w * .78, H * 1.45), (x + w * .66, H * 1.80), (x + w * .34, H * 1.80), (x + w * .22, H * 1.45)], fill=(200, 200, 200)); d.rectangle((x, H, x + w, H * 1.14), fill=(230, 230, 230))
    h = nd.gaussian_filter(img(f).mean(-1), 2.2, mode='wrap'); c = col('a79d8b') * np.ones((S, S, 3), np.float32) * (.50 + .58 * h)[..., None]; c = lerp(c, c * np.array([.78, .84, .74]), noise(6, 81)); return sharpen(c * light(h * 26 + noise(30, 82) * 2, .16)[..., None])
def plaque():                                                 # the name board of the gate, and below it plain gilded bronze
    def f(d, n, im):
        H = n // 2; d.rectangle((0, 0, n, H), fill=G2); d.rectangle((14, 14, n - 14, H - 14), fill=G1); d.rectangle((40, 40, n - 40, H - 40), fill=G2); d.rectangle((52, 52, n - 52, H - 52), fill=(18, 44, 82)); d.rectangle((72, 72, n - 72, H - 72), outline=G2, width=5); glyph(im, '城', (n * .29, H * .5, H * .70), 'sg-kai-md', G3, 5, G1); glyph(im, '樊', (n * .71, H * .5, H * .70), 'sg-kai-md', G3, 5, G1); d.rectangle((0, H, n, n), fill=(206, 152, 60))
    c = img(f); c[S // 2:] *= (.55 + .8 * noise(8, 95))[S // 2:, :, None]; h = c.mean(-1); return sharpen(c * light(nd.gaussian_filter(h, 1.2) * 14, .14)[..., None])
T = [brick(), ashlar(), pave(), timber(), lacquer(), frieze(), door(), banner(), brick(1), relief(), plaque()]
im = Image.fromarray((np.clip(np.concatenate(T, 0), 0, 1) * 255).astype(np.uint8)); b = io.BytesIO(); im.save(b, 'WEBP', quality=86, method=6); out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'skin', 'castle.js'); open(out, 'w').write('/* the painted materials of the fortress, made by tools/castle.py */\nwindow.RT_CASTLE = "data:image/webp;base64,' + base64.b64encode(b.getvalue()).decode() + '";\n'); print(len(T), 'tiles', os.path.getsize(out) // 1024, 'KB')
if '--png' in sys.argv: w = Image.new('RGB', (S * 6, S * 2)); [w.paste(im.crop((0, i * S, S, i * S + S)), (i % 6 * S, i // 6 * S)) for i in range(len(T))]; w.resize((1800, 600), Image.LANCZOS).save(sys.argv[sys.argv.index('--png') + 1])
