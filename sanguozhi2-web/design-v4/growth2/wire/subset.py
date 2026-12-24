# Makes wire/kai.woff2 and wire/brush.woff2: only the characters wire.html shows. Needs fonttools and brotli.
import json, subprocess, sys, os
from fontTools import subset
H = os.path.dirname(os.path.abspath(__file__)); G = H + '/..'
t = json.loads(subprocess.check_output(['node', '-e', f"console.log(JSON.stringify(require('{G}/data/build-text.js')))"]))
c = json.load(open(G + '/data/cities.json')); p = [x['k'] for x in json.load(open(H + '/pos.json'))['c']]; m = json.load(open(G + '/data/materials.json'))
base = ''.join(chr(i) for i in range(32, 127)) + '，。·、：（）“”→★✓×−–…中文'
names = ''.join(c[k]['zh'] + c[k]['good']['zh'] for k in p) + ''.join(ch for ch in json.dumps({k: m[k] for k in ('materials', 'buildings', 'callings')}, ensure_ascii=False) if ord(ch) > 0x2000)
kai = set(base + names + ''.join(v[0] for v in t.values())); brush = set(base + ''.join(c[k]['zh'] for k in p) + ''.join(v[0] for k, v in t.items() if k.startswith(('tab.', 'm.', 'date', 'year'))))
for src, out, ch in (('sg-kai', 'kai', kai), ('sg-brush', 'brush', brush)):
    o = subset.Options(); o.flavor = 'woff2'; o.layout_features = []; o.hinting = False; f = subset.load_font(f'{G}/../../fonts/{src}.woff2', o); s = subset.Subsetter(o); s.populate(text=''.join(ch)); s.subset(f); subset.save_font(f, f'{H}/{out}.woff2', o); print(out, len(ch), os.path.getsize(f'{H}/{out}.woff2'))
