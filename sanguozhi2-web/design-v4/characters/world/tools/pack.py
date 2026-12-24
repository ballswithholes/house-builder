# pack.py <keys|all> : pictures for the game. art/ch/<key>.js (figure 800x1200 + movement map), <key>-f.webp (512), <key>-s.webp (176)
import sys,io,base64,os,json
import numpy as np
from PIL import Image,ImageEnhance,ImageFilter
from scipy import ndimage as nd
from spec import C
OUT='/tmp/claude-0/s/060311907662/scratchpad/roster/art/';os.makedirs(OUT,exist_ok=True)
VIV=1.15
CROP=json.load(open('crop.json')) if os.path.exists('crop.json') else {}
PROTO=dict(liubei='h-liubei',guanyu='hero',zhangfei='h-zhang',zhaoyun='h-zhao',zhugeliang='h-zhuge')
def sat(im,al):
    r=np.asarray(im.resize((512,768))).astype(float)[al]/255;mx=r.max(1);v=(mx-r.min(1))/np.maximum(mx,.01);L=r@[.3,.59,.11];return v[(L>.12)&(L<.85)].mean()
_v={'liubei':1.4,'guanyu':1.187,'zhangfei':1.42,'zhaoyun':1.1,'zhugeliang':1.1}
HF={}
# things the mask left white although they must not move: thick lines (points, width) in parts of the hero picture
STILL={'nagarjuna':[([(.38,.08),(.38,.13)],.16),([(.10,.05),(.20,.97)],.03)],'fanshiman':[([(.06,.04),(.11,.14),(.18,.33)],.10)],'shairum':[([(.45,.01),(.05,.25)],.04)],'kartir':[([(.40,.07),(.42,.17)],.16),([(.19,.04),(.06,.23)],.09),([(.66,.17),(.71,.97)],.03)]}
def still(m,k):
    from PIL import ImageDraw
    d=ImageDraw.Draw(m);W,H=m.size
    for pts,w in STILL.get(k,[]):
        q=[(x*W,y*H) for x,y in pts];d.line(q,fill=0,width=round(w*W),joint='curve')
        for x,y in q:r=w*W/2;d.ellipse((x-r,y-r,x+r,y+r),fill=0)
    return m
if os.path.exists('hf.json'):HF=json.load(open('hf.json'))
HS=json.load(open('hs.json')) if os.path.exists('hs.json') else {}
def factor(k):
    if k in HS:return HS[k]
    # 15 % above the prototype picture; the others get the same step as those five on average
    if k in _v:return _v[k]
    if k not in PROTO or not os.path.exists(f'{k}-hero.webp'):return 1.15
    al=lambda a:np.asarray(a.split()[3].resize((512,768)))>200
    p=Image.open(f'../proto/raw/ink-{PROTO[k]}.webp').convert('RGBA');n=Image.open(f'{k}-hero.webp').convert('RGBA');t=sat(p.convert('RGB'),al(p))*1.15;m=al(n);im=n.convert('RGB');lo,hi=1.1,1.42
    for _ in range(12):
        c=(lo+hi)/2
        if sat(ImageEnhance.Color(im).enhance(c),m)<t:lo=c
        else:hi=c
    _v[k]=round(c,3);return _v[k]
def viv(im,k=None):return ImageEnhance.Color(im).enhance(factor(k))
def uri(im,q):
    b=io.BytesIO();im.save(b,'WEBP',quality=q,method=6,alpha_quality=80);return 'data:image/webp;base64,'+base64.b64encode(b.getvalue()).decode()
def fig(k):
    a=Image.open(f'{k}-hero.webp').convert('RGBA');A=np.asarray(a).astype(np.float32)/255
    al=np.clip((A[...,3]-.04)/.92,0,1)
    # fit: figure fills the picture, a little air on every side
    lab,n=nd.label(al>.3);
    if n>1:
        sz=nd.sum(al>.3,lab,range(1,n+1));keep=np.isin(lab,1+np.where(sz>120)[0])
        al=al*np.maximum(keep,nd.binary_dilation(keep,iterations=6))
    ys,xs=np.where(al>.12);x0,x1,y0,y1=xs.min(),xs.max()+1,ys.min(),ys.max()+1
    rgb=np.asarray(ImageEnhance.Color(a.convert('RGB')).enhance(HF.get(k,HF.get('*',1)))).astype(np.float32)/255
    W,H=800,1200;s=min(W*.92/(x1-x0),H*.955/(y1-y0));w,h=round((x1-x0)*s),round((y1-y0)*s)
    pm=np.dstack([rgb*al[...,None],al])[y0:y1,x0:x1]
    ch=[np.asarray(Image.fromarray(pm[...,i]).resize((w,h),Image.LANCZOS)) for i in range(4)]
    P=np.zeros((H,W,4),np.float32);ox=(W-w)//2;oy=H-h-round(H*.02)
    for i in range(4):P[oy:oy+h,ox:ox+w,i]=np.clip(ch[i],0,1)
    # movement map
    M=np.zeros((H,W),np.float32)
    if os.path.exists(f'{k}-mask.webp'):
        m=still(Image.open(f'{k}-mask.webp').convert('L').resize(a.size,Image.LANCZOS),k).crop((x0,y0,x1,y1)).resize((w,h),Image.LANCZOS)
        m=np.asarray(m).astype(np.float32)/255;m=nd.grey_closing(m,size=(7,7));fg=P[oy:oy+h,ox:ox+w,3]>.3
        rigid=nd.binary_opening((m<.45)&fg,iterations=5)
        d=nd.distance_transform_edt(~rigid);v=np.clip(d/(W*.20),0,1);M[oy:oy+h,ox:ox+w]=v*v*(3-2*v)
        M=nd.gaussian_filter(M,7)
    # warm paper glow baked in, so nothing is computed per frame
    q=np.clip(nd.gaussian_filter(nd.maximum_filter(P[...,3],size=7),3.2),0,1);ha=(1-P[...,3])*q*.5
    rgbp=P[...,:3]+np.array([1.,.93,.76],np.float32)*ha[...,None];A2=P[...,3]+ha
    un=np.where(A2[...,None]>.003,rgbp/np.maximum(A2[...,None],.003),0)
    im=Image.fromarray((np.clip(np.dstack([un,A2]),0,1)*255+.5).astype(np.uint8),'RGBA')
    mm=Image.fromarray((M*255).astype(np.uint8)).resize((100,150),Image.LANCZOS)
    js=f"SG.PaintChar.put({json.dumps(k)},{json.dumps(uri(im,80))},{json.dumps(uri(mm.convert('RGB'),70))});\n";open(OUT+k+'.js','w').write(js);return len(js)
def face(k):
    a=viv(Image.open(f'{k}-face.webp').convert('RGB'),k);a.resize((512,512),Image.LANCZOS).save(OUT+k+'-f.webp',quality=84,method=6)
    x,y,s=CROP.get(k,[.49,.38,.64]);n=a.width;h=s/2;x=min(max(x,h),1-h);y=min(max(y,h),1-h);b=a.crop([round(v*n) for v in (x-h,y-h,x+h,y+h)]).resize((176,176),Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.1,60,2));b.save(OUT+k+'-s.webp',quality=82,method=6)
    return os.path.getsize(OUT+k+'-f.webp'),os.path.getsize(OUT+k+'-s.webp')
for k in (list(C) if sys.argv[1]=='all' else sys.argv[1].split(',')):
    r=[k]
    if os.path.exists(f'{k}-hero.webp'):r.append(fig(k))
    if os.path.exists(f'{k}-face.webp'):r+=face(k)
    print(*r)
