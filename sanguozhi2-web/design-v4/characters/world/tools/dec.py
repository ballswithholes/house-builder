import re,base64,io,os,sys,glob
import numpy as np
from PIL import Image
from spec import C
def dec(p):
    u=re.findall(r'base64,([^"]+)"',open(p).read());return [Image.open(io.BytesIO(base64.b64decode(x))) for x in u]
def sat(a):
    x=np.asarray(a.convert('RGBA').resize((200,300))).astype(float);r=x[...,:3][x[...,3]>230]/255;mx=r.max(1);mn=r.min(1);L=r@[.3,.59,.11];v=(mx-mn)/np.maximum(mx,.01);s=v[(L>.12)&(L<.85)];return s.mean(),(v>.75).mean(),L.mean()
if __name__=='__main__':
    o=Image.new('RGB',(13*190,4*285),(235,228,212));S={}
    for i,k in enumerate(C):
        a,m=dec(f'art/{k}.js');S[k]=sat(a);assert a.size==(800,1200),a.size
        b=a.resize((190,285));o.paste(b,(i%13*190,i//13*570),b);o.paste(m.convert('RGB').resize((190,285)),(i%13*190,i//13*570+285))
    o.save('w3.jpg')
    sh=[sat(dec(p)[0]) for p in glob.glob('/home/user/house-builder/sanguozhi2-web/art/ch/*.js')]
    f=lambda L:[round(float(v),3) for v in np.mean(L,0)]+[round(float(v),3) for v in np.max(L,0)]
    print('shu',len(sh),f(sh));print('new',f(list(S.values())))
    for k,v in sorted(S.items(),key=lambda z:-z[1][0])[:6]:print(k,[round(float(q),2) for q in v])
    fs=lambda ps:np.mean([sat(Image.open(p)) for p in ps],0).round(3)
    print('faces shu',fs([p for p in glob.glob('/home/user/house-builder/sanguozhi2-web/art/ch/*-f.webp')]),'new',fs(glob.glob('art/*-f.webp')))
