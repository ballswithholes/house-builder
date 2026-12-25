#!/usr/bin/env python3
"""Paints the flags that stand at the places of the open field: nobody's, the own, the enemy's -> skin/flags.js
   python3 flags.py FONTDIR [--png out.png]     FONTDIR holds sg-brush.ttf (made from fonts/*.woff2 with fontTools)"""
import sys, io, os, base64, numpy as np
from PIL import Image, ImageDraw, ImageFont
W, H, K = 256, 400, 3; FD = sys.argv[1]; G1, G2, G3 = (232, 184, 84), (156, 104, 36), (255, 236, 172)
def flag(cloth, deep, pat, ch, gold=1):
    w, h = W * K, H * K; im = Image.new('RGB', (w, h), cloth); d = ImageDraw.Draw(im); g1, g2, g3 = (G1, G2, G3) if gold else ((150, 128, 92), (120, 100, 70), (120, 100, 70))
    for yy in range(0, h, 132):
        for xx in range(-66, w, 132):
            x = xx + (66 if (yy // 132) % 2 else 0); d.ellipse((x + 26, yy + 26, x + 106, yy + 106), outline=pat, width=8); d.polygon([(x + 66, yy + 44), (x + 88, yy + 66), (x + 66, yy + 88), (x + 44, yy + 66)], fill=pat)
    b = 34; d.rectangle((0, 0, w - 1, h - 1), outline=deep, width=b); d.rectangle((b, b, w - b, h - b), outline=g1, width=11); d.rectangle((b + 20, b + 20, w - b - 20, h - b - 20), outline=g2, width=5); cx, cy, r = w / 2, h * .42, w * .34
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=deep); d.ellipse((cx - r + 10, cy - r + 10, cx + r - 10, cy + r - 10), outline=g1, width=12)
    if ch: f = ImageFont.truetype(FD + '/sg-brush.ttf', int(r * 1.42)); q = d.textbbox((0, 0), ch, font=f, stroke_width=3); d.text((cx - (q[0] + q[2]) / 2, cy - (q[1] + q[3]) / 2), ch, font=f, fill=g3, stroke_width=3, stroke_fill=g2)
    else: d.ellipse((cx - r * .42, cy - r * .42, cx + r * .42, cy + r * .42), outline=g3, width=26)
    for k in range(3): y = h * .80 + k * h * .052; d.line([(w * (.17 + .66 * t / 40), y + np.sin(t / 40 * 6 * np.pi) * 14) for t in range(41)], fill=g1 if k != 1 else g2, width=10, joint='curve')
    a = np.asarray(im.resize((W, H), Image.LANCZOS), np.float32) / 255; X = np.mgrid[0:H, 0:W][1] / W; return a * (.84 + .20 * np.sin(X * 4 * np.pi + .6))[..., None]
a = np.concatenate([flag((214, 200, 168), (120, 100, 74), (198, 182, 146), '', 0), flag((24, 82, 176), (12, 26, 62), (40, 104, 200), '刘'), flag((160, 26, 22), (44, 14, 16), (186, 46, 34), '曹')], 1)
im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)); b = io.BytesIO(); im.save(b, 'WEBP', quality=88, method=6); out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'skin', 'flags.js')
open(out, 'w').write('/* the flags of the open field, made by tools/flags.py: nobody, own, enemy */\nwindow.RT_FLAGS = "data:image/webp;base64,' + base64.b64encode(b.getvalue()).decode() + '";\n'); print(os.path.getsize(out) // 1024, 'KB')
if '--png' in sys.argv: im.save(sys.argv[sys.argv.index('--png') + 1])
