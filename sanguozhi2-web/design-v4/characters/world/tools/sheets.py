# sheets.py : design sheets for the 3D / 2D models -> design-v4/characters/shu/ (webp + shu.json)
import os,json,sys
import numpy as np
from PIL import Image,ImageEnhance
from scipy import ndimage as nd
from spec import C
exec(open('pack.py').read().split('def uri')[0].split("OUT=")[0]);src=open('pack.py').read();exec(src[src.index('PROTO='):src.index('def uri')])
D='/tmp/claude-0/s/060311907662/scratchpad/roster/design/';os.makedirs(D,exist_ok=True)
HAZE=('lubu','kebineng','rudrabhuti')  # sheets whose clear ground came with a pale haze
def dehaze(a):
    """pale, colourless, half-clear dabs are taken away; gold and black strokes and everything solid stay"""
    x=np.asarray(a.convert('RGBA')).astype(np.float32);r=x[...,:3]/255;al=x[...,3]/255;mx=r.max(2);sa=(mx-r.min(2))/np.maximum(mx,.01)
    pale=np.clip((mx-.45)/.25,0,1)*np.clip((.42-sa)/.2,0,1);half=np.clip((.99-al)/.1,0,1)
    near=nd.gaussian_filter((al>.985).astype(np.float32),1.2)>.25   # soft edge of the figure itself
    x[...,3]*=1-pale*half*~near;v=x[...,3];x[...,3]=np.clip((v-20)*255/235,0,255);return Image.fromarray((x+.5).clip(0,255).astype(np.uint8),'RGBA')
def palette(k):
    import re,base64,io
    a=Image.open(io.BytesIO(base64.b64decode(re.search(r'base64,([^"]+)"',open(f'/tmp/claude-0/s/060311907662/scratchpad/roster/art/{k}.js').read()).group(1)))).convert('RGBA').resize((256,384));x=np.asarray(a).astype(float);rgb=x[...,:3][x[...,3]>230]
    r=np.random.RandomState(1);c=rgb[r.choice(len(rgb),9,replace=False)]
    for _ in range(25):
        d=((rgb[:,None]-c[None])**2).sum(2).argmin(1);c=np.array([rgb[d==i].mean(0) if (d==i).any() else c[i] for i in range(9)])
    n=np.bincount(d,minlength=9);s=c.max(1)-c.min(1);o=np.argsort(-(n*(1+s/40)));return ['#%02x%02x%02x'%tuple(int(v) for v in c[i]) for i in o[:7]]
def atlas(im):
    """eight figures of the pose sheet, each cut out along its own outline and set into one even cell with the feet on the same spot"""
    im=im.resize((1536*2,1024*2)) if im.width!=3072 else im
    A=np.asarray(im).astype(np.uint8);al=A[...,3];H,W=al.shape;q=al[::4,::4]>70;h,w=q.shape;lab,n=nd.label(q,np.ones((3,3)));sz=nd.sum(q,lab,range(1,n+1));cm=nd.center_of_mass(q,lab,range(1,n+1))
    main=np.zeros((h,w),np.int32);used={}
    for i in np.argsort(-sz)[:8]:
        c=(int(cm[i][0]*2//h))*4+int(cm[i][1]*4//w)
        if c not in used:used[c]=i+1
    joined=[c for c in range(8) if c not in used or sz[used[c]-1]<sz.max()*.12]
    for c,l in used.items():main[lab==l]=c+1
    if joined:
        # two figures touch: cut on the thinnest column between them
        main[:]=0;mid=int(h*.42)+int(np.argmin(q.sum(1)[int(h*.42):int(h*.58)]))
        for r,(y0,y1) in enumerate(((0,mid),(mid,h))):
            col=nd.uniform_filter1d(q[y0:y1].sum(0).astype(float),5);cut=[0]+[int(w*(i/4-.07))+int(np.argmin(col[int(w*(i/4-.07)):int(w*(i/4+.07))])) for i in(1,2,3)]+[w]
            for i in range(4):m=np.zeros((h,w),bool);m[y0:y1,cut[i]:cut[i+1]]=1;main[m&q]=r*4+i+1
    ix=nd.distance_transform_edt(main==0,return_distances=False,return_indices=True);own=main[ix[0],ix[1]];own=np.kron(own,np.ones((4,4),np.int32))
    fig=[]
    for c in range(1,9):
        m=(own==c)&(al>10);solid=(own==c)&(al>90);ys,xs=np.where(m);yy,xx=np.where(solid);f=yy>yy.max()-(yy.max()-yy.min())*.05;fig.append((xs.min(),ys.min(),xs.max()+1,ys.max()+1,xx[f].mean() if c!=8 else xx.mean(),yy.max(),c))
    L=max(f[4]-f[0] for f in fig);R=max(f[2]-f[4] for f in fig);U=max(f[5]-f[1] for f in fig);Dn=max(f[3]-f[5] for f in fig)+2;cw,ch=int(L+R)+16,int(U+Dn)+16;out=np.zeros((ch*2,cw*4,4),np.uint8)
    for i,f in enumerate(fig):
        x0,y0,x1,y1,fx,fy,c=f;ox=int(i%4*cw+8+L-(fx-x0));oy=int(i//4*ch+8+U-(fy-y0));p=A[y0:y1,x0:x1].copy();p[own[y0:y1,x0:x1]!=c]=0;out[oy:oy+y1-y0,ox:ox+x1-x0]=p
    return Image.fromarray(out,'RGBA'),{'w':cw,'h':ch,'foot':[round((8+L)/cw,4),round((8+U)/ch,4)],'tall':round(float((fig[0][5]-fig[0][1])/ch),4)},joined
if __name__=='__main__':
    ks=list(C) if len(sys.argv)<2 or sys.argv[1]=='all' else sys.argv[1].split(',');J={}
    for k in ks:
        c=C[k];e={'name':c[0],'en':c[1],'cm':c[2],'build':c[3],'age':c[4],'face':c[5],'hair':c[6],'outfit':c[7],'weapon':c[8],'pose':c[9],'colours':palette(k)}
        for kind,w in(('turn',1800),('parts',1800),('pose',2400)):
            p=f'{k}-{kind}.webp'
            if not os.path.exists(p):continue
            a=Image.open(p).convert('RGBA')
            if kind=='pose' and k in HAZE:a=dehaze(a)
            if kind=='pose':a,cell,jo=atlas(a);print(k,cell,jo)
            A=a.split()[3];b=ImageEnhance.Color(a.convert('RGB')).enhance(min(1,HF.get(k,1)+.04))
            
            if A.getextrema()[0]<250:b=b.convert('RGBA');b.putalpha(A)
            b=b.resize((w,round(w*a.height/a.width)),Image.LANCZOS);b.save(D+p,quality=74 if kind!='pose' else 80,method=5,alpha_quality=70)
            if kind=='pose':e['cell']=cell
        J[k]=e
    json.dump(J,open('tmpj/'+ks[0]+'.json','w'),ensure_ascii=False,indent=1);print(len(J),sum(os.path.getsize(D+f) for f in os.listdir(D))//1024,'KB')
