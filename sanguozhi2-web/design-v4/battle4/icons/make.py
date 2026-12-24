#!/usr/bin/env python3
"""Paints the action icons from the studio's photographs. make.py <folder with name.b.png, name.w.png, name.bg.png> <out.webp> <list.json>"""
import json, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
D, OUT, LIST = sys.argv[1:4]; N = 512; T = 160
TONE = {'jade': ((0.05, 0.20, 0.19), (0.36, 0.74, 0.62)), 'red': ((0.22, 0.05, 0.04), (0.95, 0.52, 0.28)), 'amber': ((0.20, 0.12, 0.05), (0.98, 0.76, 0.42)), 'blue': ((0.05, 0.12, 0.24), (0.48, 0.74, 0.95))}
load = lambda p: np.asarray(Image.open(p).convert('RGB'), np.float32) / 255
blur = lambda a, r: np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255
def paint(q):
    b, w, bg = (load(f"{D}/{q['n']}.{k}.png") for k in ('b', 'w', 'bg')); a = np.clip(1 - (w - b).mean(2), 0, 1); a[a < 0.06] = 0
    lo, hi = (np.array(c, np.float32) for c in TONE[q.get('tone', 'jade')]); y, x = np.mgrid[0:N, 0:N] / N; r = np.hypot(x - 0.5, y - 0.42)
    glow = np.clip(1.16 - r * 1.55, 0, 1)[..., None] ** 1.2; base = lo + (hi - lo) * glow
    if q.get('bg', 0):   # the place itself, dimmed and coloured
        p = blur(bg, q.get('soft', 5)); l = p.mean(2, keepdims=True); p = l + (p - l) * 0.75; base = base * (1 - q['bg']) + (p * (0.45 + 0.75 * glow)) * q['bg'] * (0.55 + 0.45 * hi / hi.max())
    # brush strokes of light behind the figure
    rng = np.random.default_rng(len(q['n']) * 7 + 3); an = np.arctan2(y - 0.42, x - 0.5); ray = sum(np.cos(an * k + rng.random() * 6) * 0.5 ** i for i, k in enumerate((7, 13, 23))); base = base * (1 + 0.10 * ray[..., None] * np.clip(r * 2.2, 0, 1)[..., None])
    lum = b.mean(2, keepdims=True); sub = np.divide(b, np.maximum(a, 0.05)[..., None]); sub = np.clip(sub, 0, 1) ** 0.74; m = sub.mean(2, keepdims=True); sub = np.clip(m + (sub - m) * 1.14, 0, 1); sub = np.clip((sub - 0.5) * 1.10 + 0.53, 0, 1)
    fat = blur(np.repeat(a[..., None], 3, 2), 5)[..., 0]; out = np.clip(fat * 3.2, 0, 1)[..., None]; halo = blur(np.repeat(a[..., None], 3, 2), 26)[..., 0][..., None]
    pic = base + hi * halo * 0.38; pic = pic * (1 - out * 0.86) + np.array([0.03, 0.03, 0.04]) * out * 0.86
    # a rim of light on the side where the light comes from
    sh = np.roll(np.roll(a, 7, 0), 5, 1); rim = np.clip(a - sh, 0, 1)[..., None]; sub = np.clip(sub + rim * hi * 0.55, 0, 1); pic = pic * (1 - a[..., None]) + sub * a[..., None]
    if q.get('arrow'):
        im = Image.new('L', (N, N)); d = ImageDraw.Draw(im); P = {'l': [(40, 392), (150, 300), (150, 356), (300, 356), (300, 428), (150, 428), (150, 484)], 'd': [(400, 484), (300, 374), (362, 374), (362, 236), (438, 236), (438, 374), (500, 374)]}[q['arrow']]; d.polygon(P, fill=255); f = np.asarray(im, np.float32) / 255; o = np.clip(blur(np.repeat(f[..., None], 3, 2), 7) * 3.4, 0, 1); g2 = (np.array([1.0, 0.95, 0.80]) * (1.02 - 0.35 * np.clip((y - 0.45) * 1.8, 0, 1))[..., None]); pic = pic * (1 - o * 0.9) + np.array([0.05, 0.05, 0.05]) * o * 0.9; pic = pic * (1 - f[..., None]) + g2 * f[..., None]
    vig = np.clip(1.22 - r * 0.85, 0.35, 1)[..., None]; pic = np.clip(pic * vig, 0, 1); im = Image.fromarray((pic * 255).astype(np.uint8)).resize((T, T), Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.1, 70, 1)); return im
L = json.load(open(LIST)); C = 8; H = -(-len(L) // C); sheet = Image.new('RGB', (C * T, H * T))
for i, q in enumerate(L): sheet.paste(paint(q), (i % C * T, i // C * T))
sheet.save(OUT, quality=88, method=6); sheet.save(OUT.replace('.webp', '.png')); print(OUT, sheet.size, [q['n'] for q in L])
