# soft.py : colour strength per person, so the set matches the Shu pictures. hf.json (figure), hs.json (face + sheets)
import json,glob,numpy as np
from PIL import Image,ImageEnhance
from dec import sat
from spec import C
T=.30
def solve(im,al=None):
    a=im.convert('RGBA') if al else im.convert('RGB');s=sat(a)[0];t=s if s<T else T+(s-T)*.8
    lo,hi=.6,1.2
    for _ in range(10):
        c=(lo+hi)/2;b=ImageEnhance.Color(im.convert('RGB')).enhance(c)
        if al:b=b.convert('RGBA');b.putalpha(im.convert('RGBA').split()[3])
        if sat(b)[0]<t:lo=c
        else:hi=c
    return round(c,3),s,t
F,S={},{}
for k in C:
    h=Image.open(k+'-hero.webp').resize((400,600));F[k],s,t=solve(h,1)
    f=Image.open(k+'-face.webp').resize((400,400));S[k],s2,t2=solve(f)
    print(k,F[k],round(s,2),round(t,2),'|',S[k],round(s2,2),round(t2,2))
F['*']=1.0;json.dump(F,open('hf.json','w'));json.dump(S,open('hs.json','w'))
