#!/usr/bin/env python3
"""Pack the exported characters into one ZIP with a preview.
   python3 pack.py [--src out/characters] [--zip out/sanguozhi-characters.zip]
   Needs Pillow. Run after run-export.mjs. Views are palette-compressed (they are flat-coloured ink renders,
   so 256 colours is visually lossless); portraits, models and data are copied as they are."""
import csv, io, json, os, sys, zipfile, html
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
def arg(k, d):
    return sys.argv[sys.argv.index('--' + k) + 1] if '--' + k in sys.argv else d
SRC = os.path.abspath(arg('src', os.path.join(HERE, 'out', 'characters')))
ZIP = os.path.abspath(arg('zip', os.path.join(HERE, 'out', 'sanguozhi-characters.zip')))
TOP = 'sanguozhi-characters'
VIEWS = ['front', 'three-quarter', 'side', 'back']
FONT = next((p for p in ['/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc', '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
                         '/System/Library/Fonts/PingFang.ttc'] if os.path.exists(p)), None)

def font(n):
    return ImageFont.truetype(FONT, n) if FONT else ImageFont.load_default()

def quant(path):
    im = Image.open(path).convert('RGBA')
    q = im.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    b = io.BytesIO(); q.save(b, 'PNG', optimize=True)
    return b.getvalue()

def main():
    slugs = sorted(d for d in os.listdir(SRC) if os.path.isfile(os.path.join(SRC, d, 'character.json')))
    if not slugs:
        sys.exit('nothing exported in ' + SRC)
    rows, gallery = [], []
    for s in slugs:
        d = json.load(open(os.path.join(SRC, s, 'character.json'), encoding='utf-8'))
        sc = d['scenarios'][0] if d.get('scenarios') else {}
        st = sc.get('stats') or {}
        fa = sc.get('faction') or {}
        w = d.get('weapon') or {}
        rows.append({
            'id': d.get('id'), 'folder': s, 'name': d['name'], 'nameEn': d.get('nameEn') or '', 'sex': d.get('sex'),
            'culture': d.get('culture'), 'cultureEn': d.get('cultureEn'), 'born': d.get('born'), 'died': d.get('died'),
            'ageAtStart': d.get('ageAtStart'), 'height_m': (d.get('body') or {}).get('height_m'), 'build': (d.get('body') or {}).get('build'),
            'weapon': w.get('name'), 'weaponEn': w.get('nameEn'), 'weaponStyle': w.get('style'),
            'war': st.get('war'), 'intel': st.get('intel'), 'pol': st.get('pol'),
            'faction': fa.get('name'), 'city': sc.get('city'), 'scenarios': '+'.join(x['scenario'] for x in d.get('scenarios', [])),
            'historicity': d.get('historicity'), 'hasHistory': bool(d.get('history')),
        })
        gallery.append({'f': s, 'n': d['name'], 'e': d.get('nameEn') or '', 'x': d.get('sex'), 'c': d.get('cultureEn') or d.get('culture'),
                        'h': (d.get('body') or {}).get('height_m'), 'w': w.get('name'), 'we': w.get('nameEn'),
                        's': [st.get('war'), st.get('intel'), st.get('pol')], 'fa': fa.get('name'), 'fc': fa.get('color'),
                        'r': d.get('role'), 'b': d.get('history'), 'y': [d.get('born'), d.get('died')], 'hi': d.get('historicity')})

    os.makedirs(os.path.dirname(ZIP), exist_ok=True)
    tmp = ZIP + '.part'
    with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        def put(name, data, store=False):
            z.writestr(zipfile.ZipInfo(TOP + '/' + name, date_time=(2026, 12, 18, 0, 0, 0)), data,
                       compress_type=zipfile.ZIP_STORED if store else zipfile.ZIP_DEFLATED)
        # characters
        for i, s in enumerate(slugs):
            base = os.path.join(SRC, s)
            for fn in sorted(os.listdir(base)):
                p = os.path.join(base, fn)
                if fn.startswith('view-') and fn.endswith('.png'):
                    put('characters/' + s + '/' + fn, quant(p), store=True)
                elif fn.endswith('.png'):
                    put('characters/' + s + '/' + fn, open(p, 'rb').read(), store=True)
                else:
                    put('characters/' + s + '/' + fn, open(p, 'rb').read())
            if (i + 1) % 100 == 0:
                print(f'{i + 1}/{len(slugs)}', flush=True)
        # index files
        put('characters.json', json.dumps(rows, ensure_ascii=False, indent=1))
        b = io.StringIO(); w = csv.DictWriter(b, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)
        put('characters.csv', '\ufeff' + b.getvalue())
        # contact sheets
        for k, png in enumerate(sheets(slugs, rows)):
            put(f'preview/sheet-{k + 1:02d}.png', png, store=True)
        put('preview/index.html', gallery_html(gallery))
        for fn in ['README.md', 'NEEDS-INTEGRATION.md']:
            p = os.path.join(HERE, 'pack-docs', fn)
            put(fn, open(p, encoding='utf-8').read().replace('{COUNT}', str(len(slugs))))
        put('LICENSE-three.txt', open(os.path.join(HERE, 'vendor', 'THREE-LICENSE'), encoding='utf-8').read())
    os.replace(tmp, ZIP)
    print('wrote', ZIP, round(os.path.getsize(ZIP) / 1e6, 1), 'MB,', len(slugs), 'characters')

def sheets(slugs, rows, cols=10, per=80, cw=190, ch=232):
    f1, f2 = font(20), font(13)
    for k in range(0, len(slugs), per):
        part = list(zip(slugs[k:k + per], rows[k:k + per]))
        n_rows = (len(part) + cols - 1) // cols
        im = Image.new('RGB', (cols * cw + 20, n_rows * ch + 56), (239, 230, 210))
        dr = ImageDraw.Draw(im)
        dr.text((12, 12), f'三国志 · 霸王的世界 — characters {k + 1}–{k + len(part)} of {len(slugs)}  (front view, shared scale)', fill=(40, 30, 20), font=f1)
        for i, (s, r) in enumerate(part):
            x, y = 10 + (i % cols) * cw, 48 + (i // cols) * ch
            v = Image.open(os.path.join(SRC, s, 'view-front.png')).convert('RGBA').resize((cw - 6, cw - 6), Image.LANCZOS)
            im.paste(v, (x + 3, y), v)
            dr.text((x + 6, y + cw - 4), r['name'], fill=(30, 20, 10), font=f1)
            dr.text((x + 6, y + cw + 18), f"{r['nameEn']}  {r['war']}/{r['intel']}/{r['pol']}", fill=(90, 70, 50), font=f2)
        b = io.BytesIO(); im.save(b, 'PNG', optimize=True)
        yield b.getvalue()

def gallery_html(g):
    data = json.dumps(g, ensure_ascii=False).replace('</', '<\\/')
    return GALLERY.replace('/*DATA*/[]', data)

GALLERY = r"""<!doctype html>
<html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Character reference</title>
<style>
:root{--bg:#efe6d2;--card:#f8f2e4;--ink:#22180e;--mute:#6b5a46;--line:#cdbb9b;--acc:#8a2a24}
@media (prefers-color-scheme:dark){:root{--bg:#1d1913;--card:#29231b;--ink:#efe4cf;--mute:#b3a284;--line:#4a3f30;--acc:#d9644f}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.45 system-ui,"PingFang SC","Microsoft YaHei",sans-serif}
header{position:sticky;top:0;z-index:2;background:var(--bg);border-bottom:1px solid var(--line);padding:12px 16px;display:flex;gap:12px;flex-wrap:wrap;align-items:center}
h1{font-size:18px;margin:0 12px 0 0}input,select{font:inherit;padding:6px 8px;border:1px solid var(--line);border-radius:6px;background:var(--card);color:var(--ink)}
#n{color:var(--mute)}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;padding:16px}
.c{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:6px;cursor:pointer;text-align:center}
.c:hover{border-color:var(--acc)}.c img{width:100%;aspect-ratio:1;object-fit:contain;display:block}
.c b{display:block;font-size:16px}.c small{color:var(--mute)}
dialog{max-width:min(1100px,96vw);width:100%;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink);padding:16px}
dialog::backdrop{background:#0008}.vs{display:flex;gap:6px;overflow-x:auto}.vs img{width:200px;flex:none;background:var(--bg);border-radius:6px}
.vs img.p{width:140px;height:140px;align-self:flex-start}.meta{margin-top:10px}.meta td{padding:2px 10px 2px 0;vertical-align:top}.meta td:first-child{color:var(--mute);white-space:nowrap}
button{font:inherit;padding:6px 12px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:var(--ink);cursor:pointer;float:right}
</style></head><body>
<header><h1>三国志 · 霸王的世界 — characters</h1>
<input id="q" placeholder="Search name / 姓名 / weapon" size="26">
<select id="cu"><option value="">All cultures</option></select>
<select id="so"><option value="">Game order</option><option value="0">War</option><option value="1">Intellect</option><option value="2">Politics</option><option value="h">Height</option></select>
<span id="n"></span></header>
<main id="g"></main>
<dialog id="d"><button onclick="d.close()">Close</button><div id="dc"></div></dialog>
<script>
const G=/*DATA*/[];
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const P=f=>'../characters/'+encodeURIComponent(f)+'/';
[...new Set(G.map(x=>x.c))].sort().forEach(c=>$('#cu').insertAdjacentHTML('beforeend','<option>'+esc(c)+'</option>'));
function draw(){const q=$('#q').value.trim().toLowerCase(),cu=$('#cu').value,so=$('#so').value;
let L=G.filter(x=>(!cu||x.c===cu)&&(!q||[x.n,x.e,x.w,x.we,x.fa].join(' ').toLowerCase().includes(q)));
if(so==='h')L=L.slice().sort((a,b)=>(b.h||0)-(a.h||0));else if(so)L=L.slice().sort((a,b)=>(b.s[+so]||0)-(a.s[+so]||0));
$('#n').textContent=L.length+' / '+G.length;
$('#g').innerHTML=L.map(x=>'<div class="c" data-f="'+esc(x.f)+'"><img loading="lazy" src="'+P(x.f)+'view-front.png" alt=""><b>'+esc(x.n)+'</b><small>'+esc(x.e)+'<br>'+x.s.join(' / ')+'</small></div>').join('');}
$('#g').onclick=e=>{const c=e.target.closest('.c');if(!c)return;const x=G.find(y=>y.f===c.dataset.f);
const v=['front','three-quarter','side','back'].map(n=>'<img src="'+P(x.f)+'view-'+n+'.png" alt="'+n+'">').join('');
const row=(k,v)=>v==null||v===''?'':'<tr><td>'+k+'</td><td>'+v+'</td></tr>';
$('#dc').innerHTML='<h2>'+esc(x.n)+' <small>'+esc(x.e)+'</small></h2><div class="vs"><img class="p" src="'+P(x.f)+'portrait.png" alt="portrait">'+v+'</div><table class="meta">'+
row('Role',esc(x.r))+row('History',esc(x.b))+row('Years',(x.y[0]||'?')+' – '+(x.y[1]||'?'))+row('Status',esc(x.hi))+row('Sex',esc(x.x))+row('Culture',esc(x.c))+row('Height',x.h?x.h+' m':'')+
row('Weapon',esc(x.w)+(x.we?' · '+esc(x.we):''))+row('War / Int / Pol',x.s.join(' / '))+row('Faction',esc(x.fa))+row('Files','<a href="'+P(x.f)+'character.json">character.json</a> · <a href="'+P(x.f)+'model.glb">model.glb</a>')+'</table>';
$('#d').showModal();};
['q','cu','so'].forEach(i=>$('#'+i).oninput=draw);draw();
</script></body></html>
"""

if __name__ == '__main__':
    main()
