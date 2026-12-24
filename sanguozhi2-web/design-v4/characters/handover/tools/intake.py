# intake.py <folder or zip> : finished pictures -> game files.
#   <id>-hero.png (figure, transparent or plain white) and <id>-face.png (portrait) become art/ch/<id>.js, -f.webp, -s.webp.
#   A painted <id>-mask.png is used when there is one; otherwise automask.py works out what moves.
#   Prints the lines for WHO in js/paint-char.js. Files are only read as pictures. Needs numpy, scipy, Pillow, opencv, scikit-learn, joblib.
import sys,os,io,re,csv,json,base64,zipfile,tempfile,shutil
import numpy as np
from PIL import Image,ImageEnhance,ImageFilter
from scipy import ndimage as nd
HERE=os.path.dirname(os.path.abspath(__file__));sys.path.insert(0,HERE);import automask
OUT=os.path.join(HERE,'../../../../art/ch');VIV=1.15;W,H=800,1200
IDS={r['id']:r for r in csv.DictReader(open(HERE+'/../ALL-CHARACTERS.csv',encoding='utf-8-sig'))}
# where the program misses a weapon: lines (from, to, width) in parts of the 800 x 1200 picture that must stay still
STILL={'dianwei':[((.62,.09),(.86,.35),.07),((.66,.15),(.86,.17),.05)],'xiahoudun':[((.05,.585),(.30,.595),.05)]}
def uri(im,q):
    b=io.BytesIO();im.save(b,'WEBP',quality=q,method=6,alpha_quality=80);return 'data:image/webp;base64,'+base64.b64encode(b.getvalue()).decode()
def cut(im):
    """RGBA 0..1. A plain light background is taken away from the edges inward; ink that fades out stays soft."""
    a=np.asarray(im.convert('RGBA')).astype(np.float32)/255
    if (a[...,3]<.1).mean()>.08:return a
    rgb=a[...,:3];bg=np.median(np.concatenate([rgb[:6].reshape(-1,3),rgb[-6:].reshape(-1,3),rgb[:,:6].reshape(-1,3),rgb[:,-6:].reshape(-1,3)]),0)
    if bg.min()<.8:raise SystemExit('background is neither transparent nor light')
    d=np.max(np.abs(rgb-bg),2);lab,n=nd.label(d<.05);edge=np.unique(np.concatenate([lab[0],lab[-1],lab[:,0],lab[:,-1]]));size=np.bincount(lab.ravel());out=np.isin(lab,edge[edge>0])|((size[lab]>400)&(lab>0)&(d<.02))
    near=nd.distance_transform_edt(~out);soft=np.clip((bg-rgb).max(2)/np.maximum(bg.max(),.01)/.55,0,1);al=np.where(out,0,np.where(near<14,np.maximum(soft,np.clip((near-5)/9,0,1)),1)).astype(np.float32)
    al=nd.gaussian_filter(al,.6);col=np.clip((rgb-bg*(1-al[...,None]))/np.maximum(al[...,None],.05),0,1);return np.dstack([col,al])
def fig(k,im,mask=None):
    A=cut(im);al=np.clip((A[...,3]-.04)/.92,0,1);lab,n=nd.label(al>.3)
    if n>1:
        sz=nd.sum(al>.3,lab,range(1,n+1));keep=np.isin(lab,1+np.where(sz>120*al.size/1.57e6)[0]);al=al*np.maximum(keep,nd.binary_dilation(keep,iterations=6))
    ys,xs=np.where(al>.12);x0,x1,y0,y1=xs.min(),xs.max()+1,ys.min(),ys.max()+1;note=[]
    if min(x0,y0,al.shape[1]-x1,al.shape[0]-y1)<2:note.append('touches the picture edge: may be cut off')
    s=min(W*.92/(x1-x0),H*.955/(y1-y0));w,h=round((x1-x0)*s),round((y1-y0)*s);pm=np.dstack([A[...,:3]*al[...,None],al])[y0:y1,x0:x1].astype(np.float32)
    P=np.zeros((H,W,4),np.float32);ox=(W-w)//2;oy=H-h-round(H*.02)
    for i in range(4):P[oy:oy+h,ox:ox+w,i]=np.clip(np.asarray(Image.fromarray(pm[...,i]).resize((w,h),Image.LANCZOS)),0,1)
    un=P[...,:3]/np.maximum(P[...,3:],.003);fg=P[...,3]>.3
    if mask is not None:
        m=np.zeros((H,W),np.float32);m[oy:oy+h,ox:ox+w]=np.asarray(mask.convert('L').resize((A.shape[1],A.shape[0]),Image.LANCZOS).crop((x0,y0,x1,y1)).resize((w,h),Image.LANCZOS)).astype(np.float32)/255;rigid=nd.binary_opening((nd.grey_closing(m,size=(7,7))<.45)&fg,iterations=5);d=nd.distance_transform_edt(~rigid);v=np.clip(d/(W*.20),0,1);M=nd.gaussian_filter(v*v*(3-2*v),7)
    else:
        c=np.clip(un,0,1).astype(np.float32);st=np.asarray(Image.fromarray(automask.still_map(c,P[...,3])).resize((W,H),Image.BICUBIC));hd=automask.stiff(c,P[...,3]).astype(np.uint8)
        for a,b,t in STILL.get(k,[]):automask.cv2.line(hd,(round(a[0]*W),round(a[1]*H)),(round(b[0]*W),round(b[1]*H)),1,round(t*W))
        M=automask.move(st,W,fg,hd>0)*.8
    q=np.clip(nd.gaussian_filter(nd.maximum_filter(P[...,3],size=7),3.2),0,1);ha=(1-P[...,3])*q*.5;rgbp=P[...,:3]+np.array([1.,.93,.76],np.float32)*ha[...,None];A2=P[...,3]+ha;un=np.where(A2[...,None]>.003,rgbp/np.maximum(A2[...,None],.003),0)
    im=Image.fromarray((np.clip(np.dstack([un,A2]),0,1)*255+.5).astype(np.uint8),'RGBA');mm=Image.fromarray((np.clip(M,0,1)*255).astype(np.uint8)).resize((100,150),Image.LANCZOS)
    js=f"SG.PaintChar.put({json.dumps(k)},{json.dumps(uri(im,80))},{json.dumps(uri(mm.convert('RGB'),70))});\n";open(f'{OUT}/{k}.js','w').write(js);return [f'{len(js)//1024} KB']+note
def face(k,im):
    a=ImageEnhance.Color(im.convert('RGB')).enhance(VIV);s=min(a.size);a=a.crop(((a.width-s)//2,0,(a.width-s)//2+s,s));a.resize((512,512),Image.LANCZOS).save(f'{OUT}/{k}-f.webp',quality=84,method=6)
    x,y,h=.49,.38,.32;y=max(y,h);a.crop([round(v*s) for v in (x-h,y-h,x+h,y+h)]).resize((176,176),Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.1,60,2)).save(f'{OUT}/{k}-s.webp',quality=82,method=6);return []
if __name__=='__main__':
    src=sys.argv[1];tmp=None
    if zipfile.is_zipfile(src):
        tmp=tempfile.mkdtemp()
        with zipfile.ZipFile(src) as z:
            for i in z.infolist():
                b=os.path.basename(i.filename)
                if re.fullmatch(r'[a-z0-9]+-(hero|face|mask)\.(png|webp|jpe?g)',b) and i.file_size<60e6:open(os.path.join(tmp,b),'wb').write(z.read(i))
        src=tmp
    F={}
    for r,_,fs in os.walk(src):
        for f in fs:
            m=re.fullmatch(r'([a-z0-9]+)-(hero|face|mask)\.(?:png|webp|jpe?g)',f)
            if m:F.setdefault(m[1],{})[m[2]]=os.path.join(r,f)
    who=[]
    for k in sorted(F):
        if k not in IDS:print(k,'? no such id in ALL-CHARACTERS.csv');continue
        p={a:Image.open(b) for a,b in F[k].items()};n=[]
        if 'hero' in p:n+=fig(k,p['hero'],p.get('mask'))
        if 'face' in p:n+=face(k,p['face'])
        if 'hero' in p and 'face' in p:who.append(f"{IDS[k]['name_zh']}: '{k}'")
        else:n.append('only '+', '.join(p)+': not entered')
        print(k,*n)
    print('WHO:',', '.join(who))
    if tmp:shutil.rmtree(tmp)
