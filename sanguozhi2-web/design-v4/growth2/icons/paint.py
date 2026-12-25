#!/usr/bin/env python3
"""Paints the photographs of studio.js as one sheet: paint.py <folder with name.png> <out.webp> name,name,...   (10 columns, 160 px a picture, as art/icons.webp)"""
import sys
import numpy as np
from PIL import Image, ImageFilter
D, OUT, L = sys.argv[1], sys.argv[2], sys.argv[3].split(','); T, C, N = 160, 10, 640
def blur(a, r): return np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255
def kuwahara(c, r):  # flat patches with crisp borders: the look of brush strokes
    H, W, _ = c.shape; p = np.pad(c, ((r, r), (r, r), (0, 0)), 'edge'); S = np.zeros((H + 2 * r + 1, W + 2 * r + 1, 3)); Q = S.copy(); S[1:, 1:] = p.cumsum(0).cumsum(1); Q[1:, 1:] = (p * p).cumsum(0).cumsum(1); k = r + 1; best = None
    for dy in (0, r):
        for dx in (0, r):
            f = lambda I: (I[dy + k:dy + k + H, dx + k:dx + k + W] - I[dy:dy + H, dx + k:dx + k + W] - I[dy + k:dy + k + H, dx:dx + W] + I[dy:dy + H, dx:dx + W]) / (k * k)
            m = f(S); v = (f(Q) - m * m).sum(2)
            if best is None: best = (v, m)
            else: w = v < best[0]; best = (np.where(w, v, best[0]), np.where(w[..., None], m, best[1]))
    return best[1]
def paint(n):
    im = Image.open(f'{D}/{n}.png').convert('RGBA'); a = np.asarray(im)[..., 3]; ys, xs = np.where(a > 40); im = im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)); k = N * 0.93 / max(im.size); im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS); f = Image.new('RGBA', (N, N)); f.paste(im, ((N - im.width) // 2, (N - im.height) // 2))
    q = np.asarray(f, np.float32) / 255; c, a = q[..., :3], q[..., 3]; big = blur(np.repeat(a[..., None], 3, 2), 9)[..., 0]
    fill = np.where(a[..., None] > 0.5, c, 0); w = blur(np.repeat((a > 0.5)[..., None].astype(np.float32), 3, 2), 6); c = np.where(a[..., None] > 0.5, c, blur(fill, 6) / np.maximum(w, 0.02)); c = np.clip(c, 0, 1)
    c = kuwahara(c, 3) * 0.72 + c * 0.28; l = c.mean(2, keepdims=True)
    edge = np.abs(l - blur(np.repeat(l, 3, 2), 4)[..., :1]); c = c * (1 - np.clip((blur(np.repeat(l, 3, 2), 4)[..., :1] - l) * 2.6, 0, 0.55))            # dark drawn lines in the folds
    c = np.clip((c - 0.5) * 1.12 + 0.49, 0, 1); m = c.mean(2, keepdims=True); c = np.clip(m + (c - m) * 0.90, 0, 1) * np.array([0.97, 0.93, 0.90])
    sh = np.roll(np.roll(a, 9, 0), 6, 1); rim = np.clip(a - sh, 0, 1)[..., None]; c = np.clip(c + rim * np.array([0.42, 0.33, 0.18]) * 0.7, 0, 1)
    y = np.mgrid[0:N, 0:N][0] / N; c = c * (1.06 - 0.24 * np.clip((y - 0.35) / 0.65, 0, 1))[..., None]
    out = np.clip(blur(np.repeat(a[..., None], 3, 2), 3)[..., 0] * 2.6, 0, 1); col = c * a[..., None] + np.array([0.075, 0.05, 0.035]) * (1 - a[..., None])
    r = np.dstack([np.clip(col, 0, 1), np.maximum(out, a)]); return Image.fromarray((r * 255).astype(np.uint8)).resize((T, T), Image.LANCZOS).filter(ImageFilter.UnsharpMask(0.9, 60, 1))
H = -(-len(L) // C); s = Image.new('RGBA', (C * T, H * T))
for i, n in enumerate(L): s.paste(paint(n), (i % C * T, i // C * T))
s.save(OUT, quality=88, method=6); print(OUT, s.size)
