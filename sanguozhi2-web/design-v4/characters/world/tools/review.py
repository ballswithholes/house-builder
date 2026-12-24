import json
from PIL import Image,ImageDraw,ImageFont
from spec import C,PEO,REG
from dec import dec
P=(238,231,215);INK=(38,34,30);SUB=(112,96,74)
zh=lambda s:ImageFont.truetype('/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc',s)
en=lambda s,w='Regular':ImageFont.truetype(f'/usr/share/fonts/opentype/inter/Inter-{w}.otf',s)
def mid(d,x,y,parts):
    """pieces of (text,font,colour) in one centred line on a common base line"""
    w=sum(d.textlength(t,font=f) for t,f,_ in parts);x-=w/2
    for t,f,c in parts:d.text((x,y),t,font=f,fill=c,anchor='ls');x+=d.textlength(t,font=f)
    return w
K=list(C)
def figures():
    for n,ks in enumerate((K[:8],K[8:14],K[14:20],K[20:26])):
        c=4 if len(ks)>6 else 3;cw=2040//c;fh=int(cw*1.42);ch=fh+126;o=Image.new('RGB',(2040,2*ch+30),P);d=ImageDraw.Draw(o)
        for i,k in enumerate(ks):
            a=dec(f'art/{k}.js')[0].convert('RGBA');fw=round(fh/1.5);a=a.resize((fw,fh),Image.LANCZOS);x=i%c*cw;y=15+i//c*ch;o.paste(a,(x+(cw-fw)//2,y),a)
            r=REG[PEO[k][0]];w=[mid(d,x+cw/2,y+fh+44,[(C[k][0]+'  ',zh(34),INK),(C[k][1],en(28,'SemiBold'),INK)]),mid(d,x+cw/2,y+fh+84,[(r[0]+'  ',zh(23),SUB),(r[1],en(21),SUB)])]
            if max(w)>cw-16:print('wide',k,w,cw)
        o.save(f'review/{n+1}-figures.jpg',quality=90);print(o.size)
def faces():
    c=7;cw=290;ch=cw+82;R=-(-len(K)//c);o=Image.new('RGB',(c*cw+20,R*ch+20),P);d=ImageDraw.Draw(o)
    for i,k in enumerate(K):
        x=10+i%c*cw;y=10+i//c*ch;o.paste(Image.open(f'art/{k}-f.webp').convert('RGB').resize((cw-16,cw-16),Image.LANCZOS),(x+8,y+8))
        w=[mid(d,x+cw/2,y+cw+28,[(C[k][0],zh(27),INK)]),mid(d,x+cw/2,y+cw+58,[(C[k][1],en(20),SUB)])]
        if max(w)>cw-8:print('wide face',k,w)
    o.save('review/faces.jpg',quality=90);print(o.size)
def sheets(ks):
    W=2040;cw=W//3;rows=[]
    for k in ks:
        r=Image.new('RGB',(W,540),P);d=ImageDraw.Draw(r);g=REG[PEO[k][0]]
        d.text((24,44),C[k][0],font=zh(32),fill=INK,anchor='ls');x=24+d.textlength(C[k][0]+' ',font=zh(32))+8;d.text((x,44),C[k][1],font=en(27,'SemiBold'),fill=INK,anchor='ls');x+=d.textlength(C[k][1],font=en(27,'SemiBold'))+26;d.text((x,44),g[0],font=zh(23),fill=SUB,anchor='ls');d.text((x+d.textlength(g[0],font=zh(23))+12,44),g[1],font=en(21),fill=SUB,anchor='ls')
        for i,kind in enumerate(('turn','parts','pose')):
            a=Image.open(f'design/{k}-{kind}.webp').convert('RGBA');s=min((cw-16)/a.width,460/a.height);a=a.resize((round(a.width*s),round(a.height*s)),Image.LANCZOS);r.paste(a,(i*cw+(cw-a.width)//2,66+(460-a.height)//2),a)
        rows.append(r)
    o=Image.new('RGB',(W,540*len(rows)+10),P)
    for i,r in enumerate(rows):o.paste(r,(0,540*i))
    o.save('review/sheets.jpg',quality=90);print(o.size)
if __name__=='__main__':
    figures();faces();sheets(['kebineng','karikala','gadarat','zenobia'])
    json.dump([dict(key=k,name=C[k][0],en=C[k][1],region=PEO[k][0],regionName=REG[PEO[k][0]][0],regionEn=REG[PEO[k][0]][1],sex=PEO[k][1],cm=C[k][2],build=C[k][3],age=C[k][4],face=C[k][5],hair=C[k][6],outfit=C[k][7],weapon=C[k][8],pose=C[k][9]) for k in K],open('review/list.json','w'),ensure_ascii=False,indent=1)
