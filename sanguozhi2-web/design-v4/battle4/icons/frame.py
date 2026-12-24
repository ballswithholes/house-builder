#!/usr/bin/env python3
"""Sculpts the button frame and the plate of the panel: a height map lit from the upper left, dark patinated bronze, a fret in the channel, bosses in the corners.
   frame.py <out folder> -> frame.webp (ring, transparent middle), frame-on.webp (jade in the channel), plate.webp (nine-part border of the panel)"""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
OUT = sys.argv[1]; S = 4
def bl(a, r): return np.asarray(Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255
def sd(N, m, r, cut=0):   # distance to a rounded square with chamfered corners, positive inside
    y, x = np.mgrid[0:N, 0:N].astype(np.float32); h = N / 2 - m; qx, qy = np.abs(x + .5 - N / 2) - h + r, np.abs(y + .5 - N / 2) - h + r
    d = -(np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r)
    if cut: d = np.minimum(d, (2 * h - cut - (np.abs(x + .5 - N / 2) + np.abs(y + .5 - N / 2))) / 1.4142)
    return d
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def fret(N, band, w, inset):   # the squared scroll of old bronzes, run along the four sides
    im = Image.new('L', (N, N)); d = ImageDraw.Draw(im); u = band / 5; n = int((N - 2 * inset) // (u * 7)); st = (N - 2 * inset) / n
    for side in range(4):
        t = Image.new('L', (N, N)); e = ImageDraw.Draw(t)
        for i in range(n):
            x = inset + i * st; y = w; p = [(x + u * .6, y + band - u * .6), (x + u * .6, y + u * .6), (x + st - u * 1.4, y + u * .6), (x + st - u * 1.4, y + band - u * 1.4), (x + u * 2.4, y + band - u * 1.4), (x + u * 2.4, y + u * 2.3), (x + st - u * 3.0, y + u * 2.3)]; e.line(p, fill=255, width=max(2, int(u * .85)), joint='curve')
        im = Image.composite(Image.new('L', (N, N), 255), im, t.rotate(90 * side))
    return np.asarray(im, np.float32) / 255
def metal(H, mask, N, k=9, base=(0.30, 0.25, 0.18), pat=(0.10, 0.26, 0.23), low=None, hi=(1.0, 0.86, 0.62)):
    gy, gx = np.gradient(H); n = np.stack([-gx * k, -gy * k, np.ones_like(H)], 2); n /= np.linalg.norm(n, axis=2, keepdims=True); l = np.array([-0.50, -0.66, 0.56]); l = l / np.linalg.norm(l); dif = np.clip(n @ l, 0, 1); hv = l + np.array([0, 0, 1]); hv /= np.linalg.norm(hv); sp = np.clip(n @ hv, 0, 1)
    rng = np.random.default_rng(5); g = bl(rng.random((N, N)).astype(np.float32), 7); g = (g - g.min()) / (g.max() - g.min()); f = bl(rng.random((N, N)).astype(np.float32), 1.4); f = (f - f.min()) / (f.max() - f.min())
    occ = np.clip(1 - (bl((H - H.min()) / (H.max() - H.min() + 1e-6), 9) - (H - H.min()) / (H.max() - H.min() + 1e-6)) * 2.2, 0.25, 1.15); v = np.clip((g - 0.35) * 1.6, 0, 1) * np.clip(1.5 - occ, 0, 1) * 1.3; v = np.clip(v, 0, 0.85)[..., None]
    c = np.array(base) * (1 - v) + np.array(pat) * v; c = c * (0.85 + 0.3 * f[..., None]); c = c * (0.30 + 1.25 * dif[..., None]) * occ[..., None] + np.array(hi) * (sp[..., None] ** 34) * 0.55 + np.array(hi) * (sp[..., None] ** 8) * 0.10
    return np.clip(c, 0, 1)
def ring(N0, on):
    N = N0 * S; d = sd(N, 3 * S, 13 * S, 13 * S); w = 13 * S
    H = step(0, 2.2 * S, d) * 5 - step(3 * S, 4.2 * S, d) * 2.4 + step(8.6 * S, 9.8 * S, d) * 2.4 - step(11 * S, w, d) * 4.2
    fr = fret(N, 4.0 * S, 7.2 * S - 0.2 * S, 24 * S) * ((d > 4.0 * S) & (d < 9.2 * S)); H = H + bl(fr, 0.7) * 1.5
    y, x = np.mgrid[0:N, 0:N]; boss = np.zeros((N, N), np.float32)
    for cx in (11.5 * S, N - 11.5 * S):
        for cy in (11.5 * S, N - 11.5 * S):
            r = np.hypot(x - cx, y - cy); boss = np.maximum(boss, np.sqrt(np.clip(1 - (r / (6.6 * S)) ** 2, 0, 1)) * 6.5 + step(8.6 * S, 7.6 * S, r) * 2.0 * (r > 6.6 * S)); 
    H = np.maximum(H, boss + (boss > 0) * 1.6); a = np.clip(d / S + 0.5, 0, 1) * np.clip((w - d) / S + 0.5, 0, 1); a = np.maximum(a, (boss > 0) * np.clip(d / S + 0.5, 0, 1)); c = metal(bl(H / 12, 0.6) * 12, a, N)
    gem = np.zeros((N, N), np.float32)
    for cx in (11.5 * S, N - 11.5 * S):
        for cy in (11.5 * S, N - 11.5 * S): gem = np.maximum(gem, step(4.4 * S, 3.6 * S, np.hypot(x - cx, y - cy)))
    chan = np.clip(step(3.4 * S, 4.4 * S, d) * step(9.6 * S, 8.6 * S, d) - fr * .8 - (boss > 0), 0, 1); jade = np.array([0.20, 0.86, 0.64]) if on else np.array([0.10, 0.34, 0.29]); sh = np.clip(c.mean(2, keepdims=True) * 2.1, 0.25, 1.35)
    c = c * (1 - chan[..., None] * (0.85 if on else 0.55)) + jade * sh * chan[..., None] * (0.85 if on else 0.55); gl = np.clip(1.25 - np.hypot(((x % (N - 23 * S)) - 10 * S), ((y % (N - 23 * S)) - 9.5 * S)) / (4.6 * S), 0.1, 1.2)
    c = c * (1 - gem[..., None]) + (jade * (1.0 if on else 1.5) * (0.55 + 0.8 * gl[..., None])) * gem[..., None]
    # the shadow the ring throws on the picture inside
    inn = np.clip(1 - (d - w) / (7 * S), 0, 1) * (d >= w); al = np.maximum(a, inn ** 1.6 * 0.72); c = c * (a > 0.02)[..., None]
    im = Image.fromarray((np.dstack([np.clip(c, 0, 1), al]) * 255).astype(np.uint8), 'RGBA').resize((N0, N0), Image.LANCZOS); return im
def plate(N0):
    N = N0 * S; d = sd(N, 2 * S, 10 * S, 12 * S); H = step(0, 1.6 * S, d) * 4 - step(2.6 * S, 3.6 * S, d) * 3 + step(5.6 * S, 6.4 * S, d) * 1.6 - step(7.2 * S, 8.4 * S, d) * 2.2; y, x = np.mgrid[0:N, 0:N]
    q = Image.new('L', (N, N)); e = ImageDraw.Draw(q)   # a cloud scroll in every corner
    for sx, sy in ((0, 0), (1, 0), (0, 1), (1, 1)):
        P = lambda a, b: ((N - a * S) if sx else a * S, (N - b * S) if sy else b * S)
        for pts in ([(10, 30), (10, 14), (14, 10), (30, 10)], [(14, 25), (14, 17), (17, 14), (25, 14), (25, 18), (19, 18), (18, 19), (18, 25), (14, 25)]): e.line([P(*p) for p in pts], fill=255, width=int(1.7 * S), joint='curve')
    sc = np.asarray(q, np.float32) / 255; H = H + bl(sc, 0.8) * 2.4; a = np.clip(d / S + .5, 0, 1); c = metal(bl(H / 8, 0.6) * 8, a, N, k=8); body = step(6.8 * S, 8.4 * S, d) * (1 - np.clip(bl(sc, 0.5) * 1.6, 0, 1)); lac = np.array([0.055, 0.085, 0.092]) * (1.25 - 0.35 * (y / N)[..., None]); c = c * (1 - body[..., None]) + lac * body[..., None]; al = a * (1 - body * 0.10)
    return Image.fromarray((np.dstack([np.clip(c, 0, 1), al]) * 255).astype(np.uint8), 'RGBA').resize((N0, N0), Image.LANCZOS)
ring(176, 0).save(OUT + '/frame.png'); ring(176, 1).save(OUT + '/frame-on.png'); plate(160).save(OUT + '/plate.png'); print('ok')
