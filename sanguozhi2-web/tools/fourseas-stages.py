#!/usr/bin/env python3
"""python3 tools/fourseas-stages.py <folder>   (needs Pillow and numpy)
Composes the backgrounds of the duels from this game's own paintings (art/): skies, mountains, trees, cities, harbours, in the look of the
fighting game's Red Cliffs stage: strong colours, dark frames left and right, a calm middle, a flat floor from y = 709 on, pixels of two.
Writes <folder>/<name>.webp, 1672 x 941. Nothing is fetched; the same call always makes the same pictures."""
import base64, io, os, re, sys
import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'art')
W, H, FLOOR = 1672, 941, 709
BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16 - .47


def art(path, i=0):
    text = open(os.path.join(ROOT, path + '.js'), encoding='utf-8').read()
    return Image.open(io.BytesIO(base64.b64decode(re.findall(r'data:image/\w+;base64,([A-Za-z0-9+/=]+)', text)[i]))).convert('RGBA')


def cell(im, cols, rows, n):
    w, h = im.width / cols, im.height / rows
    c = im.crop((int(n % cols * w) + 3, int(n // cols * h) + 3, int((n % cols + 1) * w) - 3, int((n // cols + 1) * h) - 3))
    a = c.getchannel('A').point(lambda v: 255 if v > 60 else 0)
    return c.crop(a.getbbox())


def rgb(h):
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float)


def tone(im, mul='ffffff', haze=None, amount=0., sat=1., dark=1., low=0.):
    """colour of the light, haze of the distance (more of it towards the foot: low)"""
    a = np.asarray(im).astype(float)
    c = a[..., :3]
    grey = c.mean(-1, keepdims=True)
    c = (grey + (c - grey) * sat) * rgb(mul) / 255 * dark
    if haze:
        t = np.clip(amount + low * np.linspace(0, 1, a.shape[0])[:, None, None] ** 1.6, 0, 1)
        c = c * (1 - t) + rgb(haze) * t
    return Image.fromarray(np.dstack([np.clip(c, 0, 255), a[..., 3]]).astype('uint8'), 'RGBA')


def noise(w, h, seed, steps=5):
    r, out, amp = np.random.default_rng(seed), np.zeros((h, w)), 1.
    for k in range(steps):
        n = 2 ** (k + 2)
        g = Image.fromarray((r.random((max(2, n * h // w + 2), n)) * 255).astype('uint8')).resize((w, h), 3)
        out += np.asarray(g) / 255. * amp
        amp *= .58
    out -= out.min()
    return out / out.max()


class Stage:
    def __init__(self, name, sky, mul='ffffff', sat=1.2, dark=1., flip=False, top=0):
        self.name, self.r = name, np.random.default_rng(sum(map(ord, name)))
        s = art('city/env/sky-' + sky)
        s = s.transpose(0) if flip else s
        s = s.resize((int(s.width * 760 / s.height), 760), 3)
        x = (s.width - W) // 2
        self.im = Image.new('RGBA', (W, H), (0, 0, 0, 255))
        self.im.paste(tone(s.crop((x, top, x + W, 760)), mul, sat=sat, dark=dark), (0, 0))

    def put(self, im, x, foot, w=None, h=None, flip=False, **t):
        k = w / im.width if w else h / im.height
        im = im.resize((max(1, int(im.width * k)), max(1, int(im.height * k))), 3)
        im = im.transpose(0) if flip else im
        im = tone(im, **t) if t else im
        self.im.alpha_composite(Image.new('RGBA', (W, H)), (0, 0))
        lay = Image.new('RGBA', (W, H))
        lay.paste(im, (int(x - im.width / 2), int(foot - im.height)))
        self.im.alpha_composite(lay)

    def sun(self, x, y, r, core, glow):
        yy, xx = np.mgrid[0:H, 0:W]
        d = np.hypot(xx - x, yy - y)
        a = np.asarray(self.im).astype(float).copy()
        g = (np.clip(1 - d / (r * 5), 0, 1) ** 2.2 * .75)[..., None]
        a[..., :3] = a[..., :3] * (1 - g) + rgb(glow) * g
        k = (np.clip(r - d, 0, 1))[..., None]
        a[..., :3] = a[..., :3] * (1 - k) + rgb(core) * k
        self.im = Image.fromarray(a.clip(0, 255).astype('uint8'), 'RGBA')

    def mist(self, y, h, color, amount):
        n = noise(W, H, self.r.integers(1e6), 4)
        band = np.exp(-((np.arange(H) - y) / h) ** 2)[:, None] * (.35 + .9 * n) * amount
        a = np.asarray(self.im).astype(float).copy()
        t = np.clip(band, 0, 1)[..., None]
        a[..., :3] = a[..., :3] * (1 - t) + rgb(color) * t
        self.im = Image.fromarray(a.clip(0, 255).astype('uint8'), 'RGBA')

    def water(self, y0, y1, deep, shine, amount=.62):
        a = np.asarray(self.im).astype(float).copy()
        for y in range(y0, y1):
            u = (y - y0) / (y1 - y0)
            src = a[max(0, int(y0 - 1 - (y - y0) * 1.7)), :, :3]
            src = np.roll(src, int(5 * np.sin(y * 1.3) * (.4 + u)), 0)
            a[y, :, :3] = src * amount + rgb(deep) * (1 - amount)
        g = noise(W, y1 - y0, 7, 7)
        rows = self.r.random((y1 - y0, W // 24 + 1)).repeat(24, 1)[:, :W]
        m = ((rows > .86) & (np.arange(y0, y1)[:, None] % 5 < 2) & (g > .42))[..., None]
        a[y0:y1, :, :3] = np.where(m, a[y0:y1, :, :3] * .45 + rgb(shine) * .55, a[y0:y1, :, :3])
        self.im = Image.fromarray(a.clip(0, 255).astype('uint8'), 'RGBA')

    def floor(self, kind, dark, mid, light, glow=None, gx=836):
        """ground seen from the side: everything gets wider towards the viewer"""
        h = H - FLOOR
        v = np.linspace(0, 1, h)[:, None]
        z = 1 / (.16 + v * .84)
        x = (np.arange(W)[None, :] - W / 2) * z
        n1 = noise(2048, 2048, 11, 8)
        fold = lambda q: np.minimum(q.astype(int) % 4094, 4094 - q.astype(int) % 4094)      # back and forth, so no seam
        u, t = fold(x * .9 + 9000), fold(z * 330)
        g = n1[t, u] * .30 + n1[fold(z * 1900 + 300), fold(x * 3.1 + 9000)] * .40 + n1[fold(z * 5200), fold(x * 8.3 + 9000)] * .30
        g = np.clip((g - .33) / .36, 0, 1)
        if kind == 'stone':
            row = np.floor(z * 4.2)
            ex = np.abs(((x / 250 + (row % 2) * .5) % 1) - .5) * 2
            ez = np.abs(((z * 4.2) % 1) - .5) * 2
            crack = (ex > .985) | (ez > .93)
            g = np.where(crack, 0, g * .7 + .18 + .1 * np.sin(np.floor(x / 250 + (row % 2) * .5) * 5 + row * 3))
        if kind == 'wood':
            ez = ((z * 6.2) % 1)
            g = np.where(ez > .93, 0, n1[(np.floor(z * 6.2) * 97).astype(int) % 2048, (x * .35 + np.floor(z * 6.2) * 300).astype(int) % 2048] * .8 + .1)
        if kind == 'sand':
            g = np.clip(.52 + .30 * np.sin(z * 34 + n1[t, u] * 9 + x * .004) + (g - .5) * .3, 0, 1)
        if kind == 'earth':      # ruts and dry cracks run along the ground
            r = np.abs(n1[fold(z * 900 + 77), fold(x * 1.1 + 5000)] - .5)
            g = np.where(r < .012, g * .25, g)
        c = np.where((g < .5)[..., None], rgb(dark) + (rgb(mid) - rgb(dark)) * (g * 2)[..., None], rgb(mid) + (rgb(light) - rgb(mid)) * (g * 2 - 1)[..., None])
        if glow:
            k = np.exp(-((np.arange(W) - gx) / 190.) ** 2)[None, :] * (1 - v * .45) * (.35 + g * .6)
            c = c + (rgb(glow) - c) * np.clip(k * .7, 0, 1)[..., None]
        if kind in ('earth', 'sand'):      # stones: lit above, dark below
            yy, xx = np.mgrid[0:h, 0:W]
            for _ in range(64 if kind == 'earth' else 16):
                q = self.r.random() ** 1.5
                cy, cx, b = 8 + q * (h - 14), self.r.random() * W, (1.6 + 5.5 * q) * (.6 + self.r.random() * .9)
                a0, a1, b0, b1 = max(0, int(cy - b - 3)), min(h, int(cy + b + 4)), max(0, int(cx - 3 * b - 3)), min(W, int(cx + 3 * b + 4))
                dy, dx = (yy[a0:a1, b0:b1] - cy) / b, (xx[a0:a1, b0:b1] - cx) / (b * 1.9)
                way, far = np.arange(6) * 1.047 + self.r.random(6) * .7, .62 + self.r.random(6) * .38
                d, part = np.max([(dx * np.cos(w) + dy * np.sin(w)) / f for w, f in zip(way, far)], 0), c[a0:a1, b0:b1]
                part[(d < 1.3) & (dy > 0)] = rgb(dark) * .7
                part[d < 1] = rgb(dark) * .5 + rgb(mid) * .42
                part[(d < .9) & (dy + dx * .35 < .05)] = rgb(mid) * .55 + rgb(light) * .38
        c = c * (1 - .42 * v ** 2)[..., None]
        c[:5] *= .38
        a = np.asarray(self.im).astype(float).copy()
        a[FLOOR:, :, :3] = c
        self.im = Image.fromarray(a.clip(0, 255).astype('uint8'), 'RGBA')

    def save(self, out, sat=1.22, contrast=1.12, colors=150):
        im = self.im.convert('RGB')
        yy, xx = np.mgrid[0:H, 0:W]
        v = 1 - .5 * np.clip(np.abs(xx / W - .5) * 2 - .55, 0, 1) ** 1.3
        im = Image.fromarray((np.asarray(im) * v[..., None]).astype('uint8'))
        im = ImageEnhance.Contrast(ImageEnhance.Color(im).enhance(sat)).enhance(contrast)
        # two screen pixels to one painted pixel, few colours, a woven dither between them
        s = im.resize((W // 2, (H + 1) // 2), Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.1, 95, 2))
        d = np.asarray(s).astype(float) + np.tile(BAYER, ((H + 1) // 8 + 1, W // 8 + 1))[:(H + 1) // 2, :W // 2, None] * 9
        s = Image.fromarray(d.clip(0, 255).astype('uint8'))
        s = s.quantize(colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert('RGB')
        os.makedirs(out, exist_ok=True)
        s.resize((W, (H + 1) // 2 * 2), 0).crop((0, 0, W, H)).save(os.path.join(out, self.name + '.webp'), quality=93, method=6)


def main(out):
    M = [cell(art('city/env/mountains'), 3, 4, i) for i in range(12)]
    life, trees = art('land/things', 0), art('land/things', 1)
    T = [cell(trees, 5, 4, i) for i in range(20)]
    city, old = art('city/c3-0'), art('city/c2-0')
    hua, isle, ships = art('city/env/port-hua'), art('city/env/port-isle'), art('city/env/ships')
    P = lambda im: im.crop((0, 0, im.width, int(im.height * .67))).crop(im.crop((0, 0, im.width, int(im.height * .67))).getbbox())
    S = [cell(ships, 5, 2, i) for i in range(10)]

    def rank(s, kinds, y, n, h, jitter=.25, span=(0, W), **t):
        for i in range(n):
            x = span[0] + (i + .5 + (s.r.random() - .5) * .8) / n * (span[1] - span[0])
            s.put(T[kinds[s.r.integers(len(kinds))]], x, y + s.r.integers(-4, 5), h=h * (1 + (s.r.random() - .5) * 2 * jitter), flip=s.r.random() < .5, **t)

    # open plain: dusk, low hills, yellow grass
    s = Stage('plain', 'gold', 'ffb27a', 1.45, .86)
    s.sun(1010, 430, 78, 'fff3a0', 'ffb13c')
    for x, w, i, f in ((250, 900, 11, 0), (1420, 980, 11, 1), (830, 760, 4, 0)):
        s.put(M[i], x, 640, w=w, flip=f, mul='d08a86', haze='e08a5a', amount=.42, low=.35, sat=.9)
    s.mist(640, 46, 'ffc074', .75)
    for x, w, i, f in ((120, 860, 11, 1), (1560, 900, 11, 0)):
        s.put(M[i], x, 716, w=w, flip=f, mul='d9a05c', sat=1.1, dark=.72)
    rank(s, [19], 716, 26, 52, .35, mul='ffcf70', dark=.62)
    s.put(T[16], 90, 722, h=430, mul='c98a58', dark=.42); s.put(T[12], 1600, 722, h=400, flip=True, mul='c98a58', dark=.42)
    rank(s, [19], 728, 5, 120, .3, (0, 300), mul='e0a050', dark=.5); rank(s, [19], 728, 5, 120, .3, (1380, W), mul='e0a050', dark=.5)
    s.floor('earth', '3a1d16', '8a5228', 'd89a48', 'ffcf6a', 1010); s.save(out)

    # farmland: a clear morning, terraces of green, willows
    s = Stage('fields', 'fair', 'd8f0ff', 1.3, .95)
    for x, w, i, f in ((300, 820, 0, 0), (1360, 860, 5, 1), (840, 700, 9, 0)):
        s.put(M[i], x, 650, w=w, flip=f, mul='9fd0d8', haze='a8d8e8', amount=.38, low=.4)
    s.mist(640, 40, 'e8f6e0', .8)
    rank(s, [1, 14, 4, 2], 690, 17, 84, .3, mul='c0e0b0', haze='b8e0c8', amount=.2)
    rank(s, [8, 19], 714, 22, 46, .3, mul='a8e070', dark=.85)
    s.put(T[2], 120, 724, h=520, mul='b8d890', dark=.62); s.put(T[3], 1590, 724, h=440, mul='ffd8e0', dark=.74); s.put(T[5], 1440, 722, h=330, mul='b0d890', dark=.6); s.put(T[5], 290, 722, h=280, mul='b0d890', dark=.6)
    s.floor('earth', '2c2c16', '6f6a30', 'c0b060'); s.save(out)

    # deep forest: green gloom, shafts of light
    s = Stage('forest', 'rain', '78b890', .9, .62)
    s.sun(820, 250, 46, 'f4ffc8', 'b8e890')
    for y, h, n, d, z in ((560, 300, 16, .75, .62), (620, 380, 15, .66, .42), (676, 440, 13, .55, .22)):
        rank(s, [0, 7, 18, 14], y, n, h, .22, mul='90c8a0', haze='8cc89c', amount=z, dark=d); s.mist(y, 44, 'a8dca8', .55)
    rank(s, [8, 19], 716, 20, 70, .3, mul='80b868', dark=.55)
    for x, k, h, f in ((70, 14, 700, 0), (270, 0, 600, 1), (1420, 18, 620, 0), (1610, 14, 720, 1)):
        s.put(T[k], x, 730, h=h, flip=f, mul='78a870', dark=.34)
    rank(s, [8], 732, 4, 120, .2, (0, 420), mul='78b058', dark=.42); rank(s, [8], 732, 4, 120, .2, (1260, W), mul='78b058', dark=.42)
    s.floor('earth', '121a12', '3c4a28', '8a9a50', 'c8e890', 820); s.save(out)

    # desert: red rocks, white heat
    s = Stage('desert', 'autumn', 'ffc8a0', 1.3, .95, True)
    s.sun(620, 300, 66, 'fffbe0', 'ffd070')
    for x, w, i, f in ((200, 900, 6, 0), (1300, 1000, 6, 1), (760, 700, 7, 0)):
        s.put(M[i], x, 650, w=w, flip=f, mul='e0a0a0', haze='f0b080', amount=.38, low=.4)
    s.mist(648, 40, 'ffd898', .8)
    for x, w, i, f in ((60, 900, 4, 0), (1500, 980, 4, 1), (800, 900, 4, 1)):
        s.put(M[i], x, 726 if x != 800 else 738, w=w, flip=f, mul='ffc080', sat=1.2, dark=.86 if x == 800 else .7)
    s.put(T[10], 110, 724, h=420, mul='d0a060', dark=.5); s.put(T[11], 1580, 724, h=430, flip=True, mul='d0a060', dark=.5); rank(s, [19], 724, 9, 50, .3, mul='ffd080', dark=.7)
    s.floor('sand', '8a4a24', 'd08a48', 'ffd890', 'fff0b0', 620); s.save(out)

    # before the walls of a city: fires behind the roofs
    s = Stage('siege', 'autumn', 'ff8a70', 1.5, .72)
    s.put(M[1], 250, 640, w=900, mul='90609a', haze='b04a50', amount=.45, low=.2); s.put(M[2], 1480, 640, w=900, mul='90609a', haze='b04a50', amount=.45, low=.2)
    walls = city.crop((420, 0, 2048, 720)); walls = walls.crop(walls.getbbox())
    s.sun(1030, 360, 90, 'ffd070', 'ff7a2a'); s.put(walls, 860, 760, w=1560, mul='ffb088', sat=1.15, dark=.74)
    s.mist(716, 34, 'ff9050', .7)
    s.put(T[9], 70, 726, h=560, mul='a06050', dark=.4); s.put(T[6], 1610, 726, h=420, mul='ff9a70', dark=.62); rank(s, [8], 728, 3, 110, .2, (0, 260), mul='a07050', dark=.4); rank(s, [8], 728, 3, 110, .2, (1420, W), mul='a07050', dark=.4)
    s.floor('earth', '2a1018', '6e3a2c', 'c87844', 'ff9a50', 1030); s.save(out)

    # the same city from within, under a storm: paving, blue night
    s = Stage('walls', 'rain', '8ca4e8', .9, .84)
    s.put(M[2], 300, 640, w=900, mul='5a70a8', haze='405080', amount=.5); s.put(M[3], 1400, 640, w=940, mul='5a70a8', haze='405080', amount=.5)
    hall = old.crop((0, 0, old.width, int(old.height * .66))); hall = hall.crop(hall.getbbox())
    s.put(hall, 836, 770, w=1700, mul='a8b8f8', sat=.95, dark=1.06); s.mist(712, 36, '8098d0', .55)
    s.put(T[9], 70, 726, h=600, mul='506090', dark=.42); s.put(T[9], 1610, 726, h=560, flip=True, mul='506090', dark=.42)
    s.floor('stone', '0c1020', '3a4668', '8c9cc8', 'b8c8f0'); s.save(out)

    # bandit country: bare rock in the evening
    s = Stage('hills', 'gold', 'c088c0', 1.25, .74, True)
    s.sun(560, 330, 60, 'ffe8b0', 'f08a70')
    for x, w, i, f in ((330, 980, 1, 0), (1290, 1060, 2, 1), (830, 760, 10, 0)):
        s.put(M[i], x, 660, w=w, flip=f, mul='9a78b0', haze='b070a0', amount=.38, low=.35)
    s.mist(650, 46, 'e0a0b0', .75)
    for x, w, i, f in ((90, 980, 8, 0), (1590, 1000, 8, 1)):
        s.put(M[i], x, 728, w=w, flip=f, mul='b890a0', dark=.62)
    rank(s, [9, 0], 718, 12, 90, .35, mul='907890', dark=.5); s.put(T[9], 130, 728, h=500, mul='806070', dark=.38); s.put(T[9], 1560, 728, h=540, flip=True, mul='806070', dark=.38)
    s.floor('earth', '1e1420', '5e4450', 'b08478', 'ffb890', 560); s.save(out)

    # harbour: pirates and sea fights, planks over green water
    s = Stage('harbour', 'spring', 'a8f0e0', 1.25, .86)
    s.put(M[2], 380, 560, w=760, mul='80c0c0', haze='90d8d0', amount=.5, low=.3); s.put(M[9], 1300, 560, w=800, mul='80c0c0', haze='90d8d0', amount=.5, low=.3)
    s.mist(556, 30, 'e0fff0', .8)
    for i, x, w, f in ((0, 560, 150, 0), (3, 760, 110, 1), (0, 960, 120, 1), (6, 1130, 130, 0)):
        s.put(S[i], x, 590, w=w, flip=f, mul='b0d8d0', haze='90d8d0', amount=.22)
    s.water(572, FLOOR, '0e5a66', 'e8fff0')
    port = P(isle); s.put(port, 1290, 722, w=900, mul='e0f0d0', dark=.78); s.put(S[0], 300, 716, w=440, mul='f0e0c0', dark=.8)
    s.put(T[11], 60, 726, h=560, mul='80b080', dark=.42); s.put(T[11], 1630, 726, h=520, flip=True, mul='80b080', dark=.42)
    s.floor('wood', '1c1210', '6a4426', 'b88850', 'e8ffe0', 760); s.save(out)


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1])
