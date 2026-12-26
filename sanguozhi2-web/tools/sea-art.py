#!/usr/bin/env python3
"""海上的画：把已有的画（城景里的船、小码头，地图上的礁石、树、云）拼成一张图集 art/land/sea.js。
   python3 -I tools/sea-art.py        （要 numpy、Pillow）
   ship0–4 大船（华、地中海、阿拉伯、南岛、北方）· swift0–1 小船 · pir-* 黑帆的海寇船 · haven-* 贼巢 · ruin 平定后的废寨 · wake 浪花 · puff 烟
   海寇一律黑帆：不用写字也认得出。"""
import base64, io, json, os, re
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def art(f, k):
    s = open(ROOT + '/art/' + f).read(); b = re.search(r"put\('%s',\s*[\"']data:image/\w+;base64,([^'\"]+)" % k, s).group(1); return Image.open(io.BytesIO(base64.b64decode(b))).convert('RGBA')
A = art('city/env/ships.js', 'ships'); I = art('land/isles.js', 'isles'); N = art('city/env/port-north.js', 'port-north'); L = art('city/env/port-isle.js', 'port-isle'); T = art('land/things.js', 'wtrees'); W = art('land/things.js', 'life')
SH = [[4, 2, 179, 204], [208, 2, 178, 204], [412, 2, 173, 204], [616, 8, 196, 198], [820, 3, 179, 203], [4, 248, 196, 166], [208, 219, 196, 195]]      # js/city-land.js 的 SH
def cut(i): x,y,w,h=SH[i]; return A.crop((x,y,x+w,y+h))
def hsv(a): return np.asarray(Image.fromarray(np.clip(a,0,255).astype('uint8'),'RGB').convert('HSV')).astype(float)
def rgb(h): return np.asarray(Image.fromarray(np.clip(h,0,255).astype('uint8'),'HSV').convert('RGB')).astype(float)
def blur(m,r): return np.asarray(Image.fromarray(np.clip(m*255,0,255).astype('uint8')).filter(ImageFilter.GaussianBlur(r))).astype(float)/255
def pirate(i, split, sail, flag):
    a=np.asarray(cut(i)).astype(float); H,W=a.shape[:2]; yy,xx=np.mgrid[0:H,0:W]; c,al=a[...,:3],a[...,3]
    s=np.clip((split(xx/W)*H-yy)/10,0,1); Lu=(c@[.3,.59,.11])/255
    lum=Lu[...,None]; dark=np.array(sail,float)*(0.20+1.15*lum**1.15)
    h=hsv(c); h[...,1]*=.60; h[...,2]*=.70; hull=rgb(h)*np.array([1.0,.95,.90]); o=hull*(1-s[...,None])+dark*s[...,None]
    x0,y0,x1,y1=flag; box=((xx>=x0)&(xx<x1)&(yy>=y0)&(yy<y1)).astype(float); f=c.copy(); f=np.dstack([np.full((H,W),1.)*150*(.45+1.1*Lu),34*(.45+1.1*Lu),28*(.45+1.1*Lu)]); b=blur(box,1.0)[...,None]; o=o*(1-b)+f*b
    return Image.fromarray(np.dstack([np.clip(o,0,255),al]).astype('uint8'),'RGBA')
BLK=(92,86,92)
P={'east':pirate(0,lambda u:np.where(u<.42,.60,.70),BLK,(83,4,99,20)),'south':pirate(2,lambda u:.60,BLK,(82,4,140,26)),'north':pirate(4,lambda u:.60,(96,90,98),(77,4,116,18)),'boat':pirate(5,lambda u:np.where(u>.45,.62,.0),BLK,(0,0,0,0)),'med':pirate(1,lambda u:.62,BLK,(60,4,88,20))}
def fit(im,k): return im.resize((max(1,round(im.size[0]*k)),max(1,round(im.size[1]*k))),Image.LANCZOS)
def feather(im,l=0,r=0,b=0):
    a=np.asarray(im).astype(float).copy(); H,W=a.shape[:2]; xx=np.arange(W)[None]; m=np.ones((H,W)); 
    if l: m*=np.clip(xx/l,0,1)
    if r: m*=np.clip((W-1-xx)/r,0,1)
    if b: m*=np.clip((H-1-np.arange(H)[:,None])/b,0,1)
    a[...,3]*=m; return Image.fromarray(a.astype('uint8'),'RGBA')
base=I.crop((501,370,501+470,370+352))
def mask(im,fn):
    a=np.asarray(im).astype(float).copy(); H,W=a.shape[:2]; yy,xx=np.mgrid[0:H,0:W]; a[...,3]*=np.clip(fn(xx,yy),0,1); return Image.fromarray(a.astype('uint8'),'RGBA')
# 灯塔（贼巢里没有）那一条抹去；前景（船骸、礁石）留一层盖在屋脚上
back=mask(base,lambda x,y:np.where((x>196)&(x<284),np.clip((y-150)/10,0,1),1))
front=mask(base,lambda x,y:np.clip((y-(204+14*np.sin(x/38)))/8,0,1))
def sat(im,s,v):
    a=np.asarray(im).astype(float).copy(); h=hsv(a[...,:3]); h[...,1]*=s; h[...,2]*=v; a[...,:3]=rgb(h); return Image.fromarray(a.astype('uint8'),'RGBA')
def poly(im,pts,f=1.2):
    m=Image.new('L',(im.size[0]*2,im.size[1]*2),0); ImageDraw.Draw(m).polygon([(x*2,y*2) for x,y in pts],fill=255); m=m.resize(im.size,Image.LANCZOS).filter(ImageFilter.GaussianBlur(f)); a=np.asarray(im).astype(float).copy(); a[...,3]*=np.asarray(m)/255.; return Image.fromarray(a.astype('uint8'),'RGBA')
HUT=poly(L.crop((600,515,890,695)),[(0,92),(12,78),(48,30),(52,2),(66,18),(232,24),(286,84),(286,96),(276,100),(276,180),(30,180),(26,110),(4,100)])
LODGE=poly(N.crop((562,486,870,660)),[(0,98),(72,22),(66,2),(94,0),(104,16),(186,18),(196,8),(214,12),(214,20),(262,28),(304,86),(304,100),(288,104),(288,174),(16,174),(16,104)])
def haven(kind):
    o=Image.new('RGBA',(560,400),(0,0,0,0)); ox,oy=45,34; put=lambda im,x,y:o.alpha_composite(im,(int(x),int(y)))
    if kind=='south': put(fit(T.crop((445,772,725,1140)),.44),ox+62,oy+2); put(fit(T.crop((445,772,725,1140)).transpose(Image.FLIP_LEFT_RIGHT),.52),ox+296,oy-32); put(fit(T.crop((445,772,725,1140)),.36),ox+352,oy+22)
    elif kind=='north': put(fit(T.crop((40,4,340,382)),.40),ox+70,oy-8); put(fit(T.crop((40,4,340,382)),.36),ox+300,oy-6); put(fit(T.crop((40,4,340,382)),.27),ox+356,oy+40)
    elif kind=='med': put(fit(T.crop((400,1155,755,1525)),.44),ox+296,oy-6); put(fit(T.crop((880,390,1040,765)),.40),ox+86,oy+4); put(fit(T.crop((5,1170,370,1525)),.30),ox+48,oy+40)
    else: put(fit(T.crop((1545,425,1915,765)),.42),ox+300,oy-10); put(fit(T.crop((1545,425,1915,765)),.34),ox+60,oy+24)
    put(back,ox,oy)
    if kind=='south': put(sat(fit(HUT,.86),.8,.94),ox+112,oy+94)
    elif kind=='north': put(fit(LODGE,.80),ox+110,oy+84)
    elif kind=='med': put(sat(fit(HUT,.86),.62,.96),ox+112,oy+94)
    else: put(sat(fit(HUT,.86),.55,.84),ox+112,oy+94)
    put(front,ox,oy)
    s1,s2={'south':('south','boat'),'north':('north','north'),'east':('east','boat'),'med':('med','med')}[kind]
    put(fit(P[s1],.80),0,176); b=P[s2].transpose(Image.FLIP_LEFT_RIGHT); put(fit(b,.66),410,214 if s2=='boat' else 200)
    return o

def tight(im):
    b = im.getchannel('A').point(lambda v: 255 if v > 6 else 0).getbbox(); return im.crop(b)
def ruin():
    o = Image.new('RGBA', base.size, (0, 0, 0, 0)); o.alpha_composite(back); h = mask(fit(HUT, .82), lambda x, y: np.clip((y - 34 - 15 * np.sin(x / 9.) - 9 * np.sin(x / 3.7)) / 5, 0, 1)); o.alpha_composite(sat(h, .30, .42), (118, 96)); o.alpha_composite(front); return sat(o, .55, .74)
def wake():
    c = W.crop((890, 234, 890 + 420, 234 + 147)).resize((300, 74), Image.LANCZOS); a = np.asarray(c).astype(float).copy(); a[..., :3] = a[..., :3] * .35 + np.array([232, 244, 246]) * .65; a[..., 3] *= .9; return Image.fromarray(a.astype('uint8'), 'RGBA')
def puff():
    c = fit(W.crop((674, 6, 674 + 420, 6 + 191)), .55); a = np.asarray(c).astype(float).copy(); a[..., :3] = a[..., :3] * np.array([.44, .42, .42]); return Image.fromarray(a.astype('uint8'), 'RGBA')
S = {'ship%d' % i: cut(i) for i in range(5)}; S['ship3'] = mask(S['ship3'], lambda x, y: (x > 9) | (y > 150)); S.update(swift0=cut(5), swift1=cut(6)); S.update({'pir-' + k: P[k] for k in P}); S.update({'haven-' + k: fit(haven(k), .9) for k in ('east', 'south', 'med', 'north')}); S.update(ruin=fit(ruin(), .9), wake=wake(), puff=puff())
sheet = Image.new('RGBA', (2048, 840), (0, 0, 0, 0)); at = {}; x = y = 4; h = 0
for k, im in sorted(((k, tight(v)) for k, v in S.items()), key=lambda q: -q[1].size[1]):
    w1, h1 = im.size
    if x + w1 + 4 > 2048: x, y, h = 4, y + h + 6, 0
    assert y + h1 <= 840, k
    sheet.paste(im, (x, y)); at[k] = [x, y, w1, h1]; x += w1 + 6; h = max(h, h1)
b = io.BytesIO(); sheet.save(b, 'WEBP', quality=84, method=6, alpha_quality=88)
with open(ROOT + '/art/land/sea.js', 'w') as f: f.write("/* 三国志 · 海上的船、海寇与贼巢（tools/sea-art.py 用已有的画拼成） */\nSG.Land.put('sea-at'," + json.dumps(at, separators=(',', ':')) + ");\nSG.Land.put('sea','data:image/webp;base64," + base64.b64encode(b.getvalue()).decode() + "');\n")
print(len(b.getvalue()), 'bytes', at)
if os.environ.get('VIEW'): v = Image.new('RGBA', sheet.size, (52, 110, 150, 255)); v.alpha_composite(sheet); v.convert('RGB').save(os.environ['VIEW'])
