#!/usr/bin/env python3
"""Cuts the painted sheets of a general into one picture of 1024 x 1024 that is laid on the 3D body (heroes.js).
     python3 skin.py [id ...]      writes ../skin/<id>.js (and with --png <dir> a picture with a grid to find the places)
   Cells: front figure 0,0 400x768 - back figure 400,0 400x768 - head front 800,0 224x300 - head back 800,300 224x300 - extra 800,600 224x168 - weapon 0,768 1024x256
   The five Wei generals have no sheets with a back: their painted full figure fills 0,0 700x768, the portrait 700,0 324x324."""
import sys, re, io, base64, os, json
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '../../..'); CH = os.path.join(ROOT, 'design-v4/characters'); ART = os.path.join(ROOT, 'art/ch')
SHU = 'guanyu zhangfei zhaoyun machao huangzhong liubei zhugeliang lubu'.split(); WEI = 'caocao xiahoudun zhangliao simayi dianwei'.split()

def cut(im, tol=16):
    """background = everything of nearly the colour of the border that hangs together with it"""
    a = np.asarray(im.convert('RGB')).astype(np.float32); h, w, _ = a.shape; bg = np.median(np.concatenate([a[:6].reshape(-1, 3), a[-6:].reshape(-1, 3), a[:, :6].reshape(-1, 3), a[:, -6:].reshape(-1, 3)]), 0)
    blur = ndi.gaussian_filter(a, (9, 9, 0)); like = np.abs(a - bg).max(2) < tol; lab, n = ndi.label(like); edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])); back = np.isin(lab, edge[edge > 0])
    # closed holes of exactly the background colour (between arm and body)
    size = ndi.sum(like, lab, np.arange(n + 1)); flat = ndi.mean(np.abs(a - bg).max(2), lab, np.arange(n + 1)); big = np.where((size > 700) & (flat < 5))[0]; back |= np.isin(lab, big[big > 0])
    m = ndi.binary_opening(~back, iterations=1); return np.dstack([a, ndi.gaussian_filter(m.astype(np.float32), 0.7) * 255])

def spread(p, reach=40):
    """colours of the rim grow outwards so that nothing of the background is ever seen"""
    m = p[..., 3] > 200; i = ndi.distance_transform_edt(~m, return_distances=True, return_indices=True); d, (y, x) = i; q = p.copy(); q[..., :3] = np.where((~m)[..., None], p[y, x, :3], p[..., :3]); return q

def tune(p, sat=1.22, lift=0.10, gain=1.10):
    c = p[..., :3] / 255; l = c @ np.array([0.30, 0.59, 0.11]); c = l[..., None] + (c - l[..., None]) * sat; c = np.clip(c, 0, 1); c = c ** 0.86; c = np.clip(c * gain + lift * (1 - c) * 0.35, 0, 1); q = p.copy(); q[..., :3] = c * 255; return q

def fit(p, w, h, anchor='bottom'):
    """keeps the shape, returns the picture and (scale, dx, dy)"""
    k = min(w / p.shape[1], h / p.shape[0]); W, H = max(1, round(p.shape[1] * k)), max(1, round(p.shape[0] * k)); im = Image.fromarray(np.clip(p, 0, 255).astype(np.uint8), 'RGBA').resize((W, H), Image.LANCZOS); o = Image.new('RGBA', (w, h), (0, 0, 0, 0)); o.paste(im, ((w - W) // 2, h - H if anchor == 'bottom' else 0)); return np.asarray(o).astype(np.float32)

def parts(p):
    """the four figures of a sheet: cut where the picture is emptiest"""
    c = ndi.gaussian_filter1d((p[..., 3] > 128).sum(0).astype(np.float32), 2); W = len(c); at = [0] + [int(a * W) + int(np.argmin(c[int(a * W):int(b * W)])) for a, b in [(0.265, 0.32), (0.42, 0.49), (0.70, 0.765)]] + [W]; return list(zip(at, at[1:]))

def box(p):
    m = p[..., 3] > 128; lab, n = ndi.label(m); big = np.argmax(ndi.sum(m, lab, np.arange(1, n + 1))) + 1; near = ndi.binary_dilation(lab == big, iterations=12); p = p.copy(); p[..., 3] *= near; m &= near; y = np.where(m.any(1))[0]; x = np.where(m.any(0))[0]; return p[y[0]:y[-1] + 1, x[0]:x[-1] + 1]

def alpha(name):
    im = Image.open(name); return np.asarray(im.convert('RGBA')).astype(np.float32)

def tight(p):
    """like box, with where it was taken from"""
    m = p[..., 3] > 128; lab, n = ndi.label(m); big = np.argmax(ndi.sum(m, lab, np.arange(1, n + 1))) + 1; m &= ndi.binary_dilation(lab == big, iterations=12); y = np.where(m.any(1))[0]; x = np.where(m.any(0))[0]; return box(p), x[0], y[0]

# the weapons of the five Wei generals are cut out of the painting along a line: butt, tip (places in the finished picture), half width
LINE = dict(caocao=((290, 196), (599, 20), 30), xiahoudun=((34, 359), (668, 384), 34), zhangliao=((68, 224), (601, 3), 72), simayi=((283, 246), (266, 146), 92), dianwei=((122, 212), (268, 2), 78))

def line(p, k, dx, dy, i):
    (x0, y0), (x1, y1), hw = LINE[i]; x0, y0, x1, y1 = [(v - o) / k for v, o in zip((x0, y0, x1, y1), (dx, dy, dx, dy))]; hw /= k; L = np.hypot(x1 - x0, y1 - y0); ux, uy = (x1 - x0) / L, (y1 - y0) / L; s = min(1016 / L, 256 / (2 * hw)); W, H = int(L * s) + 6, int(2 * hw * s); X, Y = np.meshgrid(np.arange(W) / s, (np.arange(H) + 0.5) / s - hw)
    sx, sy = x0 + ux * X - uy * Y, y0 + uy * X + ux * Y; o = np.dstack([ndi.map_coordinates(p[..., c], [sy, sx], order=1, cval=0) for c in range(4)]); return o, H / 2

def patch(A):
    """Xiahou Dun: the shaft in front of the skirt is painted over with the plates below it"""
    y0, y1, h = 340, 392, 52; w = np.clip(np.minimum(np.arange(h), h - 1 - np.arange(h)) / 5, 0, 1)[:, None, None]; r = A[y0:y1, 138:384]; r[...] = r * (1 - w) + A[y1:y1 + h, 138:384] * w

def sheet(i):
    A = np.zeros((1024, 1024, 4), np.float32); put = lambda q, x, y: A.__setitem__((slice(y, y + q.shape[0]), slice(x, x + q.shape[1])), q); d = {}; cy = 0
    if i in SHU:
        D = os.path.join(CH, 'world/design' if i == 'lubu' else 'shu'); t = cut(Image.open(f'{D}/{i}-turn.webp')); xs = parts(t); f, b = box(t[:, xs[0][0]:xs[0][1]]), box(t[:, xs[2][0]:xs[2][1]]); put(fit(tune(spread(f)), 400, 768), 0, 0); put(fit(tune(spread(b)), 400, 768), 400, 0)
        q = alpha(f'{D}/{i}-parts.webp'); q = q if q[..., 3].min() < 10 and (q[..., 3] > 128).mean() < 0.9 else cut(Image.open(f'{D}/{i}-parts.webp')); m = q[..., 3] > 128; lab, n = ndi.label(ndi.binary_dilation(m, iterations=2)); ob = [(s, k + 1) for k, s in enumerate(ndi.find_objects(lab)) if (s[0].stop - s[0].start) * (s[1].stop - s[1].start) > 4000]
        def piece(s, k): r = q[s].copy(); r[..., 3] = np.where(lab[s] == k, r[..., 3], 0); r, x, y = tight(r); return r, y + s[0].start
        hs = sorted([o for o in ob if o[0][0].start < 120 and o[0][0].stop - o[0][0].start > 200 and o[0][1].stop - o[0][1].start < 560], key=lambda o: o[0][1].start); d['h'] = []
        for o, y in ((hs[0], 0), (hs[2], 300)): r, oy = piece(*o); d['h'] += [round(min(224 / r.shape[1], 300 / r.shape[0]), 4), int(oy)]; put(fit(tune(spread(r)), 224, 300, 'top'), 800, y)
        ws = sorted([o for o in ob if o[0][1].stop - o[0][1].start > 700], key=lambda o: o[0][0].start); put(fit(tune(spread(piece(*ws[0])[0]), 1.1), 1024, 256, 'top'), 0, 768)
    else:
        s = open(f'{ART}/{i}.js').read(); p = np.asarray(Image.open(io.BytesIO(base64.b64decode(re.search(r'base64,([^"]+)', s).group(1)))).convert('RGBA')).astype(np.float32); b = box(p); k = min(700 / b.shape[1], 768 / b.shape[0]); q = fit(tune(spread(b)), 700, 768); put(q, 0, 0); w, cy = line(tune(b, 1.1), k, (700 - round(b.shape[1] * k)) // 2, 768 - round(b.shape[0] * k), i); put(w, 0, 768)
        f = Image.open(f'{ART}/{i}-f.webp').convert('RGBA'); put(tune(np.asarray(f.resize((324, 324), Image.LANCZOS)).astype(np.float32)), 700, 0); i == 'xiahoudun' and patch(A)
    # outline of the weapon: every 8 points the piece nearest to its axis (the bow: the upper piece)
    m = A[768:, :, 3] > 128
    if not cy: cy = {'guanyu': 60, 'zhangfei': 32, 'zhaoyun': 24, 'machao': 24, 'lubu': 57, 'liubei': 59, 'zhugeliang': 140, 'huangzhong': 60}[i]
    E = []
    for x in range(4, 1024, 8):
        lab, n = ndi.label(m[:, x]); r = [(s[0].start, s[0].stop) for s in ndi.find_objects(lab)]; r = [z for z in r if z[1] - z[0] > 3]
        if not r: E += [0, 0]; continue
        a = {'lubu': (76, 186, 0, 122), 'zhangliao': (766, 930, 0, 256), 'dianwei': (236, 340, 0, 256)}.get(i)               # crescents: everything between the outermost points, the mask cuts out the rest
        if a and a[0] <= x <= a[1]: r = [z for z in r if z[0] >= a[2] and z[1] <= a[3]] or r; E += [int(r[0][0]), int(r[-1][1])]; continue
        z = r[0] if i == 'huangzhong' else min(r, key=lambda z: 0 if z[0] <= cy <= z[1] else min(abs(z[0] - cy), abs(z[1] - cy))); E += [int(z[0]), int(z[1])]
    d['e'] = E; d['cy'] = round(cy); return A, d

CELLS = [(0, 0, 400, 768), (400, 0, 400, 768), (800, 0, 224, 300), (800, 300, 224, 300), (800, 600, 224, 168), (0, 768, 1024, 256)]; CELLW = [(0, 0, 700, 768), (700, 0, 324, 324), (700, 324, 324, 444), (0, 768, 1024, 256)]

if __name__ == '__main__':
    a = sys.argv[1:]; png = a[a.index('--png') + 1] if '--png' in a else None; ids = [x for x in a if x in SHU + WEI] or SHU + WEI; os.makedirs(os.path.join(HERE, '../skin'), exist_ok=True)
    for i in ids:
        A, d = sheet(i)
        for x, y, w, h in (CELLS if i in SHU else CELLW):                       # every cell is filled up with the colours of its rims
            c = A[y:y + h, x:x + w]
            if (c[..., 3] > 200).any(): c[...] = spread(c)
        A = np.clip(A, 0, 255).astype(np.uint8); im = Image.fromarray(A, 'RGBA'); rgb = Image.fromarray(A[..., :3], 'RGB'); mask = Image.fromarray(A[..., 3], 'L')
        if png:
            g = Image.new('RGBA', im.size, (150, 160, 175, 255)); g.alpha_composite(im); q = ImageDraw.Draw(g)
            for k in range(0, 1024, 50): q.line([(k, 0), (k, 1023)], fill=(255, 0, 255, 255) if k % 100 == 0 else (0, 90, 255, 255)); q.line([(0, k), (1023, k)], fill=(255, 0, 255, 255) if k % 100 == 0 else (0, 90, 255, 255)); k % 100 or (q.text((k + 2, 1), str(k), fill=(0, 0, 0, 255)), q.text((1, k + 1), str(k), fill=(0, 0, 0, 255)))
            g.convert('RGB').save(f'{png}/skin-{i}.png'); im.save(f'{png}/raw-{i}.png')
        def web(im, **o): b = io.BytesIO(); im.save(b, 'WEBP', method=6, **o); return base64.b64encode(b.getvalue()).decode()
        u, v = web(rgb, quality=82), web(mask.resize((512, 512), Image.LANCZOS).convert('RGB'), quality=40); open(os.path.join(HERE, f'../skin/{i}.js'), 'w').write(f'RT.skin("{i}", "data:image/webp;base64,{u}", "data:image/webp;base64,{v}", {json.dumps(d, separators=(",", ":"))});\n'); print(i, len(u) // 1365, '+', len(v) // 1365, 'KB', d.get('h'))
