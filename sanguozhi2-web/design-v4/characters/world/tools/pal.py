import json,re,base64,io
import numpy as np
from PIL import Image
D='/tmp/claude-0/s/060311907662/scratchpad/roster/';F=D+'design/roster.json';J=json.load(open(F))
for k,e in J.items():
    a=Image.open(io.BytesIO(base64.b64decode(re.search(r'base64,([^"]+)"',open(D+f'art/{k}.js').read()).group(1)))).convert('RGBA').resize((200,300),Image.LANCZOS);x=np.asarray(a).astype(float);p=x[...,:3][x[...,3]>235]
    p=p[p.max(1)>45];r=np.random.RandomState(2);c=p[r.choice(len(p),18,replace=False)]
    for _ in range(20):
        d=((p[:,None]-c[None])**2).sum(2).argmin(1);c=np.array([p[d==i].mean(0) if (d==i).any() else c[i] for i in range(18)])
    n=np.bincount(d,minlength=18);mx=c.max(1);ch=(mx-c.min(1))/np.maximum(mx,1);s=n*(.15+ch**1.5);out=[]
    def hue(v):
        import colorsys;h,l,t=colorsys.rgb_to_hls(*(v/255));return h,l,t
    for i in np.argsort(-s):
        if all(abs((c[i]-c[j])).sum()>70 and not(min(abs(hue(c[i])[0]-hue(c[j])[0]),1-abs(hue(c[i])[0]-hue(c[j])[0]))<.035 and abs(hue(c[i])[1]-hue(c[j])[1])<.2) for j in out):out.append(i)
        if len(out)==6:break
    e['colours']=['#%02x%02x%02x'%tuple(int(v) for v in c[i]) for i in out]
json.dump(J,open(F,'w'),ensure_ascii=False,indent=1);print(len(J))
