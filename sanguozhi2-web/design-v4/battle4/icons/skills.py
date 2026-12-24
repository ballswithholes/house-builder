#!/usr/bin/env python3
"""Paints the skill pictures: the photograph of the general (studio.js) and round him, with a soft brush, what he does. skills.py <folder> <list.json> <out.webp> [only,these]"""
import json, sys, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
D, LIST, OUT = sys.argv[1:4]; ONLY = sys.argv[4].split(',') if len(sys.argv) > 4 else None; N = 512; T = 160
load = lambda p: np.asarray(Image.open(p).convert('RGB'), np.float32) / 255
def blur(a, r):
    q = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)); return np.asarray(q, np.float32) / 255
y, x = np.mgrid[0:N, 0:N] / N; W = np.array([1, 0.98, 0.92], np.float32)
def noise(rng, k):
    s = 0; 
    for i in range(3): s = s + np.asarray(Image.fromarray((rng.random((k * 2 ** i, k * 2 ** i)) * 255).astype(np.uint8)).resize((N, N), Image.BICUBIC), np.float32) / 255 * 0.5 ** i
    return s / 1.75
class Lay:
    """two sheets of light, behind and before the figure, and one of paint that covers"""
    def __init__(s, c, rng): s.c = np.array(c, np.float32); s.rng = rng; s.b = np.zeros((N, N, 3), np.float32); s.f = np.zeros((N, N, 3), np.float32); s.ink = np.zeros((N, N), np.float32); s.dark = 0
    def glow(s, m, col=None, front=0, core=0.7, soft=(3, 14, 34)):
        c = s.c if col is None else np.array(col, np.float32); g = blur(m, soft[0])[..., None] * (c * (1 - core) + W * core) + blur(m, soft[1])[..., None] * c * 0.75 + blur(m, soft[2])[..., None] * c * 0.55
        if front: s.f += g
        else: s.b += g
    def mask(s, f): im = Image.new('L', (N * 2, N * 2)); f(ImageDraw.Draw(im)); return np.asarray(im.resize((N, N), Image.LANCZOS), np.float32) / 255
def poly(P): return [(px * N * 2, py * N * 2) for px, py in P]
def slash(L, cx, cy, r, a0, a1, w=1):
    """a brush stroke along an arc: thin, swelling, thin, with dry ends"""
    def m(t0, t1, thick, dr=0):
        def f(d):
            n = 60; o, i = [], []
            for k in range(n + 1):
                t = t0 + (t1 - t0) * k / n; a = math.radians(a0 + (a1 - a0) * t); th = thick * math.sin(math.pi * min(1, max(0, t)) ** 0.75) ** 0.9; R = r + dr
                o.append((cx + math.cos(a) * (R + th * 0.35), cy + math.sin(a) * (R + th * 0.35) * 0.72)); i.append((cx + math.cos(a) * (R - th * 0.65), cy + math.sin(a) * (R - th * 0.65) * 0.72))
            d.polygon(poly(o + i[::-1]), fill=255)
        return L.mask(f)
    big = m(0, 1, 0.115 * w); dry = np.clip(noise(L.rng, 9) * 2.6 - 0.75, 0, 1); L.glow(big * (0.45 + 0.55 * dry), core=0.35); a = m(0.05, 0.97, 0.045 * w); fr = np.clip((y - cy) * 6 + 0.5, 0, 1); L.glow(a, core=0.92, soft=(1.6, 9, 24)); L.glow(big * (0.35 + 0.65 * dry) * fr, front=1, core=0.45); L.glow(a * fr, front=1, core=0.95, soft=(1.6, 8, 20))
    for _ in range(14):
        t = L.rng.random(); a_ = math.radians(a0 + (a1 - a0) * t); R = r + 0.02 + L.rng.random() * 0.10; px, py = cx + math.cos(a_) * R, cy + math.sin(a_) * R * 0.72; s = 0.002 + L.rng.random() * 0.006; L.glow(L.mask(lambda d: d.ellipse(poly([(px - s, py - s), (px + s, py + s)]), fill=255)), front=py > cy, core=0.8, soft=(1, 5, 12))
def streak(L, x0, y0, x1, y1, w, front=1, core=0.85, col=None):
    dx, dy = x1 - x0, y1 - y0; l = math.hypot(dx, dy) or 1; nx, ny = -dy / l * w, dx / l * w; L.glow(L.mask(lambda d: d.polygon(poly([(x0, y0), (x0 + dx * 0.72 + nx, y0 + dy * 0.72 + ny), (x1, y1), (x0 + dx * 0.72 - nx, y0 + dy * 0.72 - ny)]), fill=255)), col, front, core, (1.4, 8, 22))
def star(L, cx, cy, r, front=1):
    for k in range(4):
        a = k * math.pi / 4 + 0.2; R = r * (1 if k % 2 == 0 else 0.5); streak2(L, cx, cy, a, R, 0.012 * (r / 0.2), front)
def streak2(L, cx, cy, a, R, w, front):
    c, s = math.cos(a), math.sin(a); L.glow(L.mask(lambda d: d.polygon(poly([(cx - c * R, cy - s * R), (cx - s * w, cy + c * w), (cx + c * R, cy + s * R), (cx + s * w, cy - c * w)]), fill=255)), None, front, 0.95, (1.4, 8, 24))
def dots(L, n, col, size=(0.004, 0.012), area=(0.05, 0.95, 0.08, 0.95), front=0.5, core=0.7):
    for f in (0, 1):
        def g(d):
            for _ in range(int(n * (front if f else 1 - front))):
                px = area[0] + L.rng.random() * (area[1] - area[0]); py = area[2] + L.rng.random() * (area[3] - area[2]); s = size[0] + L.rng.random() ** 2 * (size[1] - size[0]); d.ellipse(poly([(px - s, py - s), (px + s, py + s)]), fill=int(130 + 125 * L.rng.random()))
        L.glow(L.mask(g), col, f, core, (1.2, 7, 20))
def flames(L, k, col=None, front=0.55):
    c = np.array(col if col else L.c, np.float32); n1, n2 = noise(L.rng, 5), noise(L.rng, 9)
    for f, h in ((0, 0.95 * k), (1, 0.50 * k * front / 0.55)):
        yy = 1 - y; xx = x + (n1 - 0.5) * 0.22 * (0.4 + yy); wob = np.sin(xx * (19 + 6 * f) + n2 * 7) * 0.5 + 0.5; top = h * (0.35 + 0.65 * wob ** 1.5) * (0.75 + 0.5 * np.abs(x - 0.5) * 1.4); m = np.clip((top - yy) / (0.24 * max(k, 0.3)), 0, 1) * np.clip(n2 * 2.1 - 0.35, 0, 1); hot = np.clip(m * 1.5 - 0.75, 0, 1)[..., None]
        g = m[..., None] * (c * np.array([1, 0.62, 0.45])) * 0.9 + hot * (c * 0.35 + np.array([1, 0.86, 0.45]) * 0.65 if c[0] > 0.8 else c * 0.5 + W * 0.5); g = g + blur(m, 22)[..., None] * c * 0.35
        if f: L.f += g * 0.9
        else: L.b += g
def ell(cx, cy, rx, ry): return np.hypot((x - cx) / rx, (y - cy) / ry)
def do(L, fx):
    k, a = fx[0], fx[1:]; R = L.rng
    if k == 'slash': slash(L, *a)
    elif k == 'star': star(L, *a)
    elif k == 'thrust':
        x0, y0, x1, y1 = a; streak(L, x0, y0, x1, y1, 0.030); streak(L, x0, y0, x1, y1, 0.012, 1, 1); 
        for _ in range(7): o = (R.random() - 0.5) * 0.18; t = R.random() * 0.4; streak(L, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + o * 0.6, x0 + (x1 - x0) * (0.7 + 0.3 * R.random()), y0 + (y1 - y0) * 0.9 + o, 0.004, 1, 0.6)
        star(L, x1 + (x0 - x1) * 0.06, y1 + (y0 - y1) * 0.06, 0.15)
    elif k == 'speed':
        for _ in range(a[0]): py = 0.10 + R.random() * 0.85; l = 0.25 + R.random() * 0.45; px = 0.10 + R.random() * 0.55; streak(L, px - l, py - 0.10 * l, px, py, 0.003 + R.random() * 0.006, R.random() < 0.35, 0.55)
    elif k == 'flames': flames(L, *a)
    elif k == 'aura':
        n = noise(R, 6); r = np.hypot((x - 0.5) * 1.15, (y - 0.52)); m = np.clip(1 - np.abs(r - 0.34 - (n - 0.5) * 0.16) / 0.13, 0, 1) ** 1.6; L.b += m[..., None] * L.c * 0.95 + blur(m, 26)[..., None] * L.c * 0.6; yy = np.clip((y - 0.70) * 3.2, 0, 1); L.f += (m * yy)[..., None] * L.c * 0.5
    elif k == 'motes': c = a[1] if len(a) > 1 else None; dots(L, a[0], c, (0.004, 0.016)); [streak(L, px, py, px, py - 0.08 - R.random() * 0.1, 0.004, 0, 0.5, c) for px, py in R.random((8, 2)) * [0.9, 0.5] + [0.05, 0.4]]
    elif k == 'wave':
        n = noise(R, 7); cr = 0.60 + 0.07 * np.sin(x * 9 + 0.6) + 0.03 * np.sin(x * 23) + (n - 0.5) * 0.08 - np.clip(x - 0.55, 0, 1) * 0.28; d = y - cr; body = np.clip(d * 14, 0, 1); foam = np.clip(1 - np.abs(d) / 0.035, 0, 1) + np.clip(1 - np.abs(d - 0.09 - (n - 0.5) * 0.1) / 0.02, 0, 1) * 0.6 + np.clip(1 - np.abs(d - 0.21 - (n - 0.5) * 0.16) / 0.02, 0, 1) * 0.45
        water = np.array([0.05, 0.40, 0.44]) * (1.25 - 0.8 * np.clip(d * 2.2, 0, 1))[..., None] + np.array([0.2, 0.55, 0.48]) * (np.clip(np.sin(x * 34 + n * 14 + d * 30), 0, 1) ** 3 * 0.35)[..., None]; L.cover = (body, water + (np.clip(foam, 0, 1) ** 1.2)[..., None] * np.array([0.85, 0.98, 0.95])); dots(L, 80, [0.8, 1, 0.95], (0.002, 0.009), (0, 1, 0.30, 0.68), 1, 0.9)
        d2 = y - cr + 0.20 + np.clip(0.4 - x, 0, 1) * 0.5; L.b += (np.clip(d2 * 9, 0, 1) * np.clip(1 - body, 0, 1))[..., None] * np.array([0.05, 0.36, 0.36]) + np.clip(1 - np.abs(d2) / 0.03, 0, 1)[..., None] * np.array([0.6, 0.9, 0.85])
    elif k == 'shout':
        cx, cy = a; n = noise(R, 8); r = np.hypot(x - cx, y - cy)
        for i, q in enumerate((0.20, 0.31, 0.43, 0.56)): m = np.clip(1 - np.abs(r - q - (n - 0.5) * 0.03) / (0.012 + i * 0.004), 0, 1); L.b += m[..., None] * (L.c * 0.5 + W * 0.5) * (0.95 - i * 0.14); L.b += blur(m, 9)[..., None] * L.c * 0.9; L.f += (m * np.clip((r - 0.2) * 3, 0, 1))[..., None] * L.c * 0.28
    elif k == 'quake':
        cy = a[0]; n = noise(R, 9)
        for q, w in ((0.42, 0.05), (0.30, 0.03), (0.54, 0.03)): r = ell(0.5, cy, q, q * 0.30) + (n - 0.5) * 0.12; m = np.clip(1 - np.abs(r - 1) / (w / q), 0, 1); f = np.clip((y - cy) * 12 + 0.5, 0, 1); L.b += (m * (1 - f))[..., None] * (L.c * 0.7 + W * 0.3); L.f += (m * f)[..., None] * (L.c * 0.7 + W * 0.3); L.b += blur(m, 16)[..., None] * L.c * 0.8
        def g(d):
            for i in range(11):
                an = i / 11 * 6.283 + R.random() * 0.4; px, py = 0.5, cy
                for j in range(5): an += (R.random() - 0.5) * 0.9; qx, qy = px + math.cos(an) * 0.10, py + math.sin(an) * 0.035; d.line(poly([(px, py), (qx, qy)]), fill=255, width=9 - j); px, py = qx, qy
        L.glow(L.mask(g), None, 0, 0.7, (1, 7, 18))
    elif k in ('stones', 'rocks'):
        def rock(cx, cy, s, sh):
            P = [(cx + math.cos(i * 0.9 + sh) * s * (0.7 + R.random() * 0.5), cy + math.sin(i * 0.9 + sh) * s * (0.6 + R.random() * 0.4)) for i in range(7)]; m = L.mask(lambda d: d.polygon(poly(P), fill=255)); li = np.clip(0.75 - (y - cy) / s * 0.4 - (x - cx) / s * 0.2, 0.25, 1.2)[..., None]; L.stuff.append((m, np.array([0.50, 0.46, 0.42]) * li + L.c * 0.18 * li))
        if k == 'stones':
            for _ in range(a[0]): rock(R.random(), 0.25 + R.random() * 0.65, 0.008 + R.random() ** 2 * 0.034, R.random() * 6)
        else:
            for px, py, s in ((0.10, 0.62, 0.10), (0.88, 0.58, 0.11), (0.20, 0.88, 0.09), (0.82, 0.90, 0.10), (0.50, 0.95, 0.07)): rock(px, py, s, R.random() * 6)
    elif k == 'petals':
        c = np.array(a[1] if len(a) > 1 else [1, 0.70, 0.78])
        for _ in range(a[0]):
            px, py, s, t = R.random(), R.random(), 0.010 + R.random() ** 2 * 0.030, R.random() * 6.3; P = [(px + math.cos(t) * s * u - math.sin(t) * s * v, py + math.sin(t) * s * u + math.cos(t) * s * v) for u, v in ((-1, 0), (-0.3, -0.62), (0.7, -0.45), (1, 0.05), (0.6, 0.45), (-0.3, 0.55))]; m = L.mask(lambda d: d.polygon(poly(P), fill=255)); m = blur(m, 0.8 + (s > 0.03) * 2); L.stuff.append((m, c * (0.75 + 0.35 * R.random()) + 0.12 * R.random()))
    elif k == 'bubble':
        cx, cy, r = a; q = np.hypot(x - cx, (y - cy) * 1.02) / r; n = noise(R, 6); rim = np.clip(1 - np.abs(q - 1) / 0.055, 0, 1) ** 1.3; inn = np.clip(q, 0, 1) ** 5 * (q < 1); L.f += (rim * (0.55 + 0.6 * n))[..., None] * (L.c * 0.45 + W * 0.55) + inn[..., None] * L.c * 0.42; h = np.clip(1 - np.hypot((x - cx + r * 0.42) / 0.13, (y - cy + r * 0.62) / 0.05), 0, 1); L.f += h[..., None] * W * 0.55; L.b += blur(rim, 18)[..., None] * L.c
    elif k == 'cross':
        for i in range(a[0]): t = R.random() * 6.28 if i else 0.5; t = i * math.pi / a[0] + 0.15; o = (R.random() - 0.5) * 0.22; c, s = math.cos(t), math.sin(t); cx, cy = 0.5 - s * o, 0.52 + c * o; streak(L, cx - c * 0.62, cy - s * 0.62, cx + c * 0.62, cy + s * 0.62, 0.012, i % 3 == 0, 0.8)
    elif k == 'volley':
        n, cx, cy = a
        for i in range(n): t = (i - (n - 1) / 2) * 0.16; arrow(L, cx + 0.03, cy, t, 0.40, 1, 1.7)
    elif k == 'rain':
        for i in range(a[0]): arrow(L, R.random() * 1.2, R.random() * 0.85 - 0.12, math.pi / 2 + 0.42 + (R.random() - 0.5) * 0.06, 0.20 + R.random() * 0.12, R.random() < 0.6)
    elif k == 'stuck':
        for i in range(a[0]): s = 1 if i % 2 else -1; arrow(L, 0.5 + s * (0.42 + R.random() * 0.06), 0.35 + R.random() * 0.35, (math.pi if s > 0 else 0) + (R.random() - 0.5) * 0.5, 0.20, 1)
    elif k == 'fireball':
        cx, cy, r = a; q = np.hypot(x - cx, y - cy) / r + (noise(R, 9) - 0.5) * 0.9; m = np.clip(1.15 - q, 0, 1); L.f += m[..., None] * np.array([1, 0.45, 0.12]) * 1.1 + np.clip(m * 2 - 0.9, 0, 1)[..., None] * np.array([0.6, 0.6, 0.35]); L.b += blur(m, 40)[..., None] * np.array([1, 0.45, 0.15]); [streak(L, cx - 0.34, cy - 0.10 + i * 0.05, cx, cy, 0.02, 0, 0.3, [1, 0.5, 0.15]) for i in range(4)]
    elif k == 'bagua':
        cy, r = a; sq = 0.34; m = np.zeros((N, N), np.float32); q = ell(0.5, cy, r, r * sq); m += np.clip(1 - np.abs(q - 1) / 0.022, 0, 1) + np.clip(1 - np.abs(q - 0.60) / 0.03, 0, 1)
        def g(d):
            for i, b in enumerate((7, 3, 5, 1, 0, 4, 2, 6)):
                t = i * math.pi / 4 + 0.2
                for j in range(3):
                    R0 = r * (0.67 + j * 0.10)
                    for u0, u1 in (((-0.23, 0.23),) if b >> j & 1 else ((-0.23, -0.05), (0.05, 0.23))): P = [(0.5 + math.cos(t + u) * R_, cy + math.sin(t + u) * R_ * sq) for R_, us in ((R0, (u0, u1)), (R0 + r * 0.055, (u1, u0))) for u in us]; d.polygon(poly(P), fill=255)
        m = np.clip(m + L.mask(g), 0, 1); f = np.clip((y - cy) * 14 + 0.5, 0, 1); L.glow(m * (1 - f), None, 0, 0.5, (0.8, 7, 20)); L.glow(m * f, None, 1, 0.5, (0.8, 6, 18))
    elif k == 'starmap':
        P = [(0.10, 0.16), (0.22, 0.10), (0.33, 0.18), (0.68, 0.10), (0.82, 0.18), (0.90, 0.34), (0.76, 0.30), (0.08, 0.40), (0.18, 0.52), (0.92, 0.58)]; dots(L, 60, [0.8, 1, 1], (0.001, 0.004), (0, 1, 0, 0.7), 0, 0.9); [streak(L, *P[i], *P[j], 0.0028, 0, 0.7) for i, j in ((0, 1), (1, 2), (3, 4), (4, 5), (5, 6), (6, 3), (0, 7), (7, 8), (5, 9))]; [star(L, px, py, 0.045 + 0.03 * (i % 3 == 0), 0) for i, (px, py) in enumerate(P)]
    elif k == 'twister':
        c = np.array(a[0]); n = noise(R, 6); yy = 1 - y; w = 0.16 + 0.42 * yy ** 0.8; u = (x - 0.5 - 0.05 * np.sin(yy * 7)) / w; band = np.sin(u * 2.4 + yy * 20 + n * 5) * 0.5 + 0.5; m = np.clip((1.1 - np.abs(u)) * 1.8, 0, 1) * (0.35 + 0.65 * band ** 1.2); hot = np.clip(m * 1.7 - 0.8, 0, 1); g = m[..., None] * c * 1.0 + hot[..., None] * np.array([0.5, 0.6, 0.3]); L.b += g + blur(m, 30)[..., None] * c * 0.5; L.f += g * (np.clip(yy * 1.3, 0, 1) * np.clip(np.abs(u) * 1.4 - 0.3, 0, 1) * 0.55)[..., None]; dots(L, 40, [1, 0.7, 0.3], (0.002, 0.007), core=0.8)
    elif k == 'plums':
        for px, py in ((0.10, 0.18), (0.24, 0.10), (0.38, 0.06), (0.16, 0.34), (0.86, 0.12), (0.74, 0.06), (0.92, 0.30), (0.06, 0.52), (0.93, 0.50))[:a[0]]:
            s = 0.055 + R.random() * 0.018; q = np.hypot(x - px, y - py) / s; m = np.clip((1 - q) * 12, 0, 1); li = np.clip(1 - np.hypot(x - px + s * 0.35, y - py + s * 0.4) / s * 0.75, 0.15, 1); L.back.append((m, np.array([0.45, 0.72, 0.22]) * li[..., None] * 1.25 + (np.clip(1 - np.hypot(x - px + s * 0.4, y - py + s * 0.45) / (s * 0.3), 0, 1) ** 2)[..., None] * 0.7 + np.array([0.35, 0, 0.08]) * np.clip(q - 0.4, 0, 1)[..., None]))
    elif k == 'darkness': L.dark = 1
    elif k == 'spikes':
        for i in range(16): t = i / 16 * 6.283 + R.random() * 0.2; r0, r1 = 0.30, 0.42 + R.random() * 0.18; streak(L, 0.5 + math.cos(t) * r0, 0.46 + math.sin(t) * r0, 0.5 + math.cos(t) * r1 * 1.2, 0.46 + math.sin(t) * r1 * 1.2, 0.022, 0, 0.45)
        star(L, 0.44, 0.40, 0.16)
    elif k == 'frost':
        for i in range(17):
            t = -math.pi / 2 + (i / 16 - 0.5) * 2.4 + (R.random() - 0.5) * 0.1; l = 0.24 + R.random() * 0.30; bx, by = 0.22 + (i / 16 - 0.5) * 0.42, 0.99; w = 0.020 + R.random() * 0.018; ex, ey = bx + math.cos(t) * l, by + math.sin(t) * l; nx, ny = -math.sin(t) * w, math.cos(t) * w; mx, my = bx + (ex - bx) * 0.7, by + (ey - by) * 0.7
            L.stuff.append((L.mask(lambda d: d.polygon(poly([(bx - nx, by - ny), (mx - nx, my - ny), (ex, ey), (mx + nx, my + ny), (bx + nx, by + ny)]), fill=255)) * 0.92, np.array([0.62, 0.78, 1.0]) * (0.55 + 0.5 * R.random()) + 0)); L.stuff.append((L.mask(lambda d: d.polygon(poly([(bx, by), (mx, my), (ex, ey), (mx + nx, my + ny), (bx + nx, by + ny)]), fill=255)) * 0.55, np.array([0.95, 0.98, 1.0])))
        dots(L, 70, [0.8, 0.88, 1], (0.002, 0.008), (0, 0.8, 0.2, 1), 0.7, 0.9); n = noise(R, 5); L.b += (np.clip(n * 1.6 - 0.6, 0, 1) * np.clip(1.1 - np.hypot(x - 0.25, y - 0.75) * 1.5, 0, 1))[..., None] * np.array([0.55, 0.65, 1])
    elif k == 'drain':
        cx, cy = a
        for i in range(9):
            P = []; o = (i - 4) * 0.05; ph = R.random() * 6
            for j in range(26): t = j / 25; P.append((cx * (1 - t) + (-0.05) * t, cy + (0.5 * o + 0.10 * math.sin(t * 5 + ph)) * t + 0.35 * t * t))
            L.glow(L.mask(lambda d: d.line(poly(P), fill=255, width=7 if i % 3 else 14, joint='curve')), None, 1, 0.55, (1.2, 8, 22))
        star(L, cx, cy, 0.12)
    elif k == 'bolts':
        for i in range(a[0]):
            px = (0.14, 0.84, 0.32, 0.68)[i]; py = -0.02; P = [(px, py)]; end = (0.95, 0.90, 0.55, 0.62)[i]
            while py < end: px += (R.random() - 0.5) * 0.12; py += 0.05 + R.random() * 0.05; P.append((px, py))
            w = (22, 18, 9, 9)[i]
            def g(d):
                for j in range(len(P) - 1): d.line(poly(P[j:j + 2]), fill=255, width=max(3, int(w * (1 - 0.5 * j / len(P)))))
                for j in range(1, len(P) - 1, 2):
                    qx, qy = P[j]
                    for _ in range(3): ex, ey = qx + (R.random() - 0.5) * 0.14, qy + 0.04 + R.random() * 0.03; d.line(poly([(qx, qy), (ex, ey)]), fill=200, width=4); qx, qy = ex, ey
            L.glow(L.mask(g), None, i < 2, 0.95, (1.2, 10, 34)); 
            if i < 2: star(L, P[-1][0], min(0.93, P[-1][1]), 0.16)
    elif k == 'ghost': L.pale = 1
    elif k == 'smoke':
        n = noise(R, 5); m = np.clip(n * 2 - 0.75, 0, 1) * np.clip((y - 0.55) * 2.6, 0, 1); L.f += m[..., None] * (L.c * 0.5 + W * 0.4) * 0.75; L.b += (np.clip(noise(R, 4) * 2 - 0.8, 0, 1))[..., None] * L.c * 0.5
    elif k == 'disc':
        cx, cy, r = a; slash(L, cx, cy, r, 20, 200, 0.75); slash(L, cx, cy, r, 200, 370, 0.75); streak(L, 0.42, cy * 0.6 + 0.20, cx, cy, 0.010, 0, 0.5)
    elif k == 'hand':
        cx, cy = a; m = np.clip(1 - np.hypot(x - cx, y - cy) / 0.30, 0, 1) ** 2; L.f += m[..., None] * np.array([0.55, 1, 0.60]) * 0.7; L.b += blur(m, 40)[..., None] * np.array([0.5, 1, 0.6]); L.glow(np.clip(1 - np.abs(np.hypot(x - cx, y - cy) - 0.17) / 0.012, 0, 1), [0.6, 1, 0.6], 1, 0.5, (1.5, 8, 20))
def arrow(L, x0, y0, t, l, front, th=1):
    c, s = math.cos(t), math.sin(t); hx, hy = x0 + c * l, y0 + s * l; w = 0.0045 * th; n = (-s, c); q = lambda u, v: (x0 + c * u + n[0] * v, y0 + s * u + n[1] * v); m = L.mask(lambda d: d.polygon(poly([q(0, -w), q(l * 0.9, -w), q(l * 0.9, w), q(0, w)]), fill=255)); L.arrows.append((m, np.array([0.42, 0.27, 0.15]), front)); m = L.mask(lambda d: d.polygon(poly([q(l * 0.86, -0.014), q(l + 0.012, 0), q(l * 0.86, 0.014), q(l * 0.90, 0)]), fill=255)); L.arrows.append((m, np.array([0.92, 0.95, 1.0]), front)); m = L.mask(lambda d: d.polygon(poly([q(-0.012, -0.017), q(l * 0.16, -0.004), q(l * 0.16, 0.004), q(-0.012, 0.017), q(0.012, 0)]), fill=255)); L.arrows.append((m, np.array([0.90, 0.86, 0.78]), front)); streak(L, x0 - c * l * 0.7, y0 - s * l * 0.7, x0 + c * l * 0.3, y0 + s * l * 0.3, 0.005, front, 0.6)
def paint(q):
    b, w, bg = (load(f"{D}/{q['n']}.{k}.png") for k in ('b', 'w', 'bg')); a = np.clip(1 - (w - b).mean(2), 0, 1); a[a < 0.06] = 0; rng = np.random.default_rng(sum(map(ord, q['n'])) * 7); L = Lay(q['col'], rng); L.stuff, L.back, L.arrows, L.cover, L.pale = [], [], [], None, 0
    for fx in q['fx']: do(L, fx)
    c = L.c; lo = c * 0.10 + np.array([0.03, 0.035, 0.05]); hi = c * 0.62 + 0.04; r = np.hypot(x - 0.5, y - 0.46); glow = np.clip(1.12 - r * 1.6, 0, 1)[..., None] ** 1.3; n = noise(rng, 4)[..., None]; base = lo + (hi - lo) * glow * (0.62 + 0.55 * n) * (0.45 if L.dark else 0.85)
    if q.get('bg'): p = blur(bg, q.get('soft', 5)); l = p.mean(2, keepdims=True); base = base * (1 - q['bg']) + (l + (p - l) * 0.7) * (0.40 + 0.6 * glow) * q['bg']
    pic = base * 0.9 + np.clip(L.b, 0, 1.6); pic = pic / (1 + 0.18 * np.clip(pic - 0.8, 0, 9))
    def put(p, m, col): m = m[..., None]; return p * (1 - m) + col * m
    for m, col in L.back: pic = put(pic, m, col)
    for m, col, f in L.arrows:
        if not f: pic = put(pic, m, col)
    sub = np.divide(b, np.maximum(a, 0.05)[..., None]); sub = np.clip(sub, 0, 1) ** 0.74; m = sub.mean(2, keepdims=True); sub = np.clip(m + (sub - m) * 1.14, 0, 1); sub = np.clip((sub - 0.5) * 1.12 + 0.53, 0, 1)
    if L.pale: k = np.clip((np.abs(x - 0.5) - 0.13) * 9, 0, 1)[..., None] * 0.8; sub = sub * (1 - k) + (m * 0.75 + 0.22) * (c * 0.55 + 0.45) * k
    if L.dark: sh = np.clip(1.15 - (x - 0.12) * 1.25, 0.18, 1)[..., None]; sub = sub * sh + c * 0.05 * (1 - sh)
    fat = blur(np.repeat(a[..., None], 3, 2), 5)[..., 0]; out = np.clip(fat * 3.2, 0, 1)[..., None]; pic = pic * (1 - out * 0.80) + np.array([0.03, 0.03, 0.04]) * out * 0.80
    up = np.roll(np.roll(a, 7, 0), 5, 1); rim = np.clip(a - up, 0, 1)[..., None]; up2 = np.roll(np.roll(a, -4, 0), -7, 1); rim2 = np.clip(a - up2, 0, 1)[..., None]; sub = np.clip(sub + rim * c * 0.60 + rim2 * c * 0.45, 0, 1); al = a[..., None] * (0.9 if L.pale else 1); pic = pic * (1 - al) + sub * al
    if L.cover: m, col = L.cover; pic = put(pic, m, col)
    for m, col in L.stuff: pic = put(pic, m, col)
    for m, col, f in L.arrows:
        if f: pic = put(pic, m, col)
    f = np.clip(L.f, 0, 1.3); pic = 1 - (1 - np.clip(pic, 0, 1)) * (1 - np.clip(f * 0.88, 0, 1)); vig = np.clip(1.24 - r * 0.86, 0.35, 1)[..., None]; pic = np.clip(pic * vig, 0, 1); return Image.fromarray((pic * 255).astype(np.uint8)).resize((T, T), Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.1, 65, 1))
if __name__ == '__main__':
    from multiprocessing import Pool
    A = json.load(open(LIST)); A = [q for q in A if not ONLY or q['n'] in ONLY]; C = 8; H = -(-len(A) // C); sheet = Image.new('RGB', (C * T, H * T))
    with Pool(4) as p:
        for i, im in enumerate(p.imap(paint, A)): sheet.paste(im, (i % C * T, i // C * T))
    sheet.save(OUT, quality=84, method=6); print(OUT, sheet.size, len(A))
