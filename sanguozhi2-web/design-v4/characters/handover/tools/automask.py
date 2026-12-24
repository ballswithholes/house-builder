# automask.py : which parts of a painted figure stay still (body, armour, weapon) and which move (hair, cloth, ribbons).
# Learned from the 59 figures whose masks were painted. learn: python3 automask.py learn <folders with id-hero.webp and id-mask.webp> ; use: still_map(rgb, alpha)
import os,sys,glob,numpy as np,cv2
from scipy import ndimage as nd
W,H=200,300;HERE=os.path.dirname(os.path.abspath(__file__))
def feats(rgb,al):
    """rgb, alpha: float 0..1, H x W (figure already fitted)"""
    fg=al>.35;L=rgb@np.array([.3,.59,.11],np.float32);mx,mn=rgb.max(2),rgb.min(2);S=(mx-mn)/np.maximum(mx,.02);ys,xs=np.where(fg)
    yy,xx=np.mgrid[0:H,0:W].astype(np.float32);cx=np.median(xs);F=[(xx-cx)/W,yy/H]
    top=ys.min();hx=np.median(xs[ys<top+H*.12]);F+=[(xx-hx)/W]
    # middle of the figure at each height, from the thick parts only
    d=nd.distance_transform_edt(fg);core=d>6;row=np.array([np.average(np.arange(W),weights=(d[y]**3+1e-6)) for y in range(H)]);row=nd.gaussian_filter1d(row,14);F+=[(xx-row[:,None])/W,d/20.]
    F+=[rgb[...,0],rgb[...,1],rgb[...,2],S,L]
    yel=np.clip((rgb[...,0]-rgb[...,2])*2,0,1);w=al+1e-3
    for s in (2,5,12):
        g=nd.gaussian_filter(w,s);F+=[g]
        for c in (L,S,yel):m=nd.gaussian_filter(c*w,s)/g;F+=[m]
        m=nd.gaussian_filter(L*w,s)/g;F+=[np.sqrt(np.maximum(nd.gaussian_filter(L*L*w,s)/g-m*m,0))]
    gx,gy=nd.sobel(L*al,1),nd.sobel(L*al,0)
    for s in (2,5,10):
        a,b,c=(nd.gaussian_filter(v,s) for v in (gx*gx,gy*gy,gx*gy));t=a+b+1e-4;F+=[(a-b)/t,2*c/t,np.sqrt((a-b)**2+4*c*c)/t,np.sqrt(t)]
    # long straight things (shafts, blades): strongest straight thin line through each point, over 24 directions
    thin=np.clip(al-cv2.morphologyEx(al.astype(np.float32),cv2.MORPH_OPEN,np.ones((9,9))),0,1);edge=np.hypot(gx,gy);edge/=edge.max()+1e-6;best=[np.zeros((H,W),np.float32)]*2
    for i in range(24):
        a=np.pi*i/24;n=61;k=np.zeros((n,n),np.float32);cv2.line(k,(round(30-30*np.cos(a)),round(30-30*np.sin(a))),(round(30+30*np.cos(a)),round(30+30*np.sin(a))),1,1);k/=k.sum()
        best=[np.maximum(best[0],cv2.filter2D(thin.astype(np.float32),-1,k)),np.maximum(best[1],cv2.filter2D(edge.astype(np.float32),-1,k))]
    F+=best
    return np.dstack(F).astype(np.float32),fg
def ctx(p,fg):
    w=fg+1e-3;return np.dstack([p]+[nd.gaussian_filter(p*w,s)/nd.gaussian_filter(w,s) for s in (3,8,18,36)]).astype(np.float32)
def forest(X,y):
    from sklearn.ensemble import HistGradientBoostingClassifier as G
    return G(max_iter=70,learning_rate=.14,max_leaf_nodes=24,min_samples_leaf=60,l2_regularization=2.,random_state=1).fit(X,y>.5)
def say(t,X):return t.predict_proba(X)[:,1].astype(np.float32)
def run(ms,F,fg):
    p=np.zeros((H,W),np.float32);p[fg]=say(ms[0],F[fg]);G=np.dstack([F,ctx(p,fg)]);q=np.zeros_like(p);q[fg]=say(ms[1],G[fg]);return q
def stiff(rgb,al):
    """what must never bend, at full size (800 wide): long straight things (shafts, blades) with what sits on them, and head and hat"""
    h,w=al.shape;fg=al>.3;g=((rgb@np.array([.3,.59,.11],np.float32))*al*255).astype(np.uint8);E=cv2.Canny(cv2.GaussianBlur(g,(0,0),1.2),40,110)|cv2.Canny((np.clip(al,0,1)*255).astype(np.uint8),60,140);o=np.zeros((h,w),np.uint8)
    L=cv2.HoughLinesP(E,1,np.pi/360,55,minLineLength=round(w*.125),maxLineGap=round(w*.012))
    if L is not None:
        L=L.reshape(-1,4).astype(float);a=np.arctan2(L[:,3]-L[:,1],L[:,2]-L[:,0])%np.pi;ln=np.hypot(L[:,2]-L[:,0],L[:,3]-L[:,1])
        for i,(x0,y0,x1,y1) in enumerate(L):
            # a shaft or blade has two straight edges side by side, or one very long one
            n=np.array([-np.sin(a[i]),np.cos(a[i])]);t=np.array([np.cos(a[i]),np.sin(a[i])]);m=(L[:,:2]+L[:,2:])/2-np.array([(x0+x1)/2,(y0+y1)/2]);da=np.abs((a-a[i]+np.pi/2)%np.pi-np.pi/2);off=np.abs(m@n);tw=(da<.07)&(off>w*.006)&(off<w*.075)&(np.abs(m@t)<ln[i]*.8)
            if tw.any() or ln[i]>w*.30:
                p=np.array([x0,y0]);q=np.array([x1,y1]);d=(q-p)/max(ln[i],1)
                def far(p,d):      # on to the point: spearhead, axe head, pommel
                    k=0
                    while k<w*.22:
                        z=p+d*(k+4)
                        if not(0<=z[0]<w-1 and 0<=z[1]<h-1) or not fg[max(0,int(z[1])-4):int(z[1])+5,max(0,int(z[0])-4):int(z[0])+5].any():break
                        k+=4
                    return p+d*k
                p,q=far(p,-d),far(q,d);cv2.line(o,(round(p[0]),round(p[1])),(round(q[0]),round(q[1])),1,round(w*.042))
    ys,xs=np.where(nd.binary_opening(fg,iterations=round(w*.012)));y0=ys.min();hx=np.median(xs[ys<y0+h*.10]);yy,xx=np.mgrid[0:h,0:w];thick=nd.binary_dilation(nd.binary_opening(fg&(yy<y0+h*.2),iterations=round(w*.014)),iterations=3)
    # the head is where the skin is; without it, the highest thick part
    skin=(rgb[...,0]>.45)&(rgb[...,0]-rgb[...,2]>.12)&(rgb[...,0]-rgb[...,2]<.45)&(yy<h*.42)&fg;lab,n=nd.label(nd.binary_opening(skin,iterations=3));best=None
    if n:
        c=np.array(nd.center_of_mass(skin,lab,range(1,n+1)));z=nd.sum(skin,lab,range(1,n+1));cx=np.median(np.where(fg)[1]);sc=z*np.exp(-((c[:,1]-cx)/(w*.16))**2)*np.exp(-(c[:,0]/(h*.30))**2);best=c[sc.argmax()]
    hy,hx=best if best is not None else (y0+h*.07,hx);head=((xx-hx)/(w*.085))**2+((yy-hy+h*.02)/(h*.085))**2<1
    return ((o>0)&fg)|(head&nd.binary_opening(fg,iterations=round(w*.008)))
def move(still,W0,fg,hard=None):
    """still: probability 0..1 -> movement map like the one from a painted mask (same steps as pack.py). hard: from stiff()"""
    r=nd.binary_opening((still>.5)&fg,iterations=max(1,round(5*W0/800)))
    if hard is not None:r=r|hard
    d=nd.distance_transform_edt(~r);v=np.clip(d/(W0*.20),0,1);return nd.gaussian_filter(v*v*(3-2*v),7*W0/800)
_m=None
def still_map(rgb,al):
    global _m
    if _m is None:import joblib;_m=joblib.load(HERE+'/automask.model')
    h,w=al.shape;F,fg=feats(cv2.resize(rgb,(W,H),interpolation=cv2.INTER_AREA),cv2.resize(al,(W,H),interpolation=cv2.INTER_AREA));return run(_m,F,fg)
if __name__=='__main__':
    from PIL import Image
    D=[]
    for m in sorted(m for f in sys.argv[2:] for m in glob.glob(f+'/*-mask.webp')):
        h=m.replace('-mask','-hero')
        if not os.path.exists(h):continue
        a=np.asarray(Image.open(h).convert('RGBA').resize((800,1200),Image.LANCZOS)).astype(np.float32)/255;al=a[...,3];ys,xs=np.where(al>.12);x0,x1,y0,y1=xs.min(),xs.max()+1,ys.min(),ys.max()+1
        s=min(W*.92/(x1-x0),H*.955/(y1-y0));w,hh=round((x1-x0)*s),round((y1-y0)*s);ox,oy=(W-w)//2,H-hh-6
        def fit(v):
            o=np.zeros((H,W)+v.shape[2:],np.float32);o[oy:oy+hh,ox:ox+w]=cv2.resize(v[y0:y1,x0:x1],(w,hh),interpolation=cv2.INTER_AREA);return o
        k=np.asarray(Image.open(m).convert('L').resize((800,1200),Image.LANCZOS)).astype(np.float32)/255;k=nd.grey_closing(k,size=(7,7));F,fg=feats(fit(a[...,:3]),fit(al));D.append((os.path.basename(h)[:-10],F,fg,(fit(k)<.45).astype(np.float32)))
    print(len(D),'figures',D[0][1].shape);rng=np.random.default_rng(1)
    def samp(L,ext=None,n=700):
        X,y=[],[]
        for i,(k,F,fg,t) in enumerate(L):
            G=F if ext is None else np.dstack([F,ctx(ext[k],fg)]);p=np.argwhere(fg);p=p[rng.permutation(len(p))[:n]];X.append(G[p[:,0],p[:,1]]);y.append(t[p[:,0],p[:,1]])
        return np.vstack(X),np.concatenate(y)
    folds=3;first={}
    for f in range(folds):
        T=[d for i,d in enumerate(D) if i%folds!=f];t=forest(*samp(T))
        for i,(k,F,fg,_) in enumerate(D):
            if i%folds==f:p=np.zeros((H,W),np.float32);p[fg]=say(t,F[fg]);first[k]=p
    res=[];sec={}
    for f in range(folds):
        T=[d for i,d in enumerate(D) if i%folds!=f];t=forest(*samp(T,first))
        for i,(k,F,fg,y) in enumerate(D):
            if i%folds==f:
                p=np.zeros((H,W),np.float32);p[fg]=say(t,np.dstack([F,ctx(first[k],fg)])[fg]);sec[k]=p;A,B=move(p,W,fg),move(y,W,fg);res.append((k,((p>.5)==(y>.5))[fg].mean(),np.abs(A-B)[fg].mean(),np.corrcoef(A[fg],B[fg])[0,1]))
    r=np.array([x[1:] for x in res]);print('unseen figures: right pixels %.3f, movement off by %.3f, agreement %.3f'%tuple(r.mean(0)));print('worst',[(x[0],round(x[1],2),round(x[2],2),round(x[3],2)) for x in sorted(res,key=lambda x:x[3])[:6]])
    import joblib;joblib.dump([forest(*samp(D)),forest(*samp(D,first))],HERE+'/automask.model',compress=5)
