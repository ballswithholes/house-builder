#!/usr/bin/env python3
"""pack.py <sheet.webp> <frame folder> <list.json> <icons.js> : pictures and frames as one script (inside the page they may also be drawn on a canvas, even from a file)"""
import base64, io, json, os, sys
from PIL import Image
if sys.argv[1] == 'skills':  # pack.py skills <sheet.webp> <list.json> <icons-skills.js> : the pictures of the skills, one sheet more
    L = [q['n'] for q in json.load(open(sys.argv[3]))]; open(sys.argv[4], 'w').write('/* made by icons/skills.py from the photographs of studio.js: the 52 skills of the generals */\n(window.RT = window.RT || {}).ICONS_SK = ' + json.dumps({'c': 8, 'n': L, 'sheet': 'data:image/webp;base64,' + base64.b64encode(open(sys.argv[2], 'rb').read()).decode()}) + ';\n'); print(sys.argv[4], os.path.getsize(sys.argv[4]) // 1024, 'KB'); sys.exit()
sheet, F, LIST, OUT = sys.argv[1:5]; u = lambda b: 'data:image/webp;base64,' + base64.b64encode(b).decode()
def web(p, **k): b = io.BytesIO(); Image.open(p).save(b, 'WEBP', method=6, **k); return u(b.getvalue())
L = [q['n'] for q in json.load(open(LIST))]; d = {'t': 160, 'c': 8, 'n': L, 'sheet': u(open(sheet, 'rb').read()), 'frame': web(F + '/frame.png', quality=90), 'on': web(F + '/frame-on.png', quality=90), 'plate': web(F + '/plate.png', quality=88)}
open(OUT, 'w').write('/* made by icons/pack.py from the photographs of studio.js: the action pictures and their frames */\n(window.RT = window.RT || {}).ICONS = ' + json.dumps(d) + ';\n'); print(OUT, len(open(OUT).read()) // 1024, 'KB')
