#!/usr/bin/env python3
"""pack.py <sheet.webp> <frame folder> <list.json> <icons.js> : pictures and frames as one script (inside the page they may also be drawn on a canvas, even from a file)"""
import base64, io, json, sys
from PIL import Image
sheet, F, LIST, OUT = sys.argv[1:5]; u = lambda b: 'data:image/webp;base64,' + base64.b64encode(b).decode()
def web(p, **k): b = io.BytesIO(); Image.open(p).save(b, 'WEBP', method=6, **k); return u(b.getvalue())
L = [q['n'] for q in json.load(open(LIST))]; d = {'t': 160, 'c': 8, 'n': L, 'sheet': u(open(sheet, 'rb').read()), 'frame': web(F + '/frame.png', quality=90), 'on': web(F + '/frame-on.png', quality=90), 'plate': web(F + '/plate.png', quality=88)}
open(OUT, 'w').write('/* made by icons/pack.py from the photographs of studio.js: the action pictures and their frames */\n(window.RT = window.RT || {}).ICONS = ' + json.dumps(d) + ';\n'); print(OUT, len(open(OUT).read()) // 1024, 'KB')
