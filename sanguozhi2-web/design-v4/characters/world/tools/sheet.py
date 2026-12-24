import sys
from PIL import Image
out,cols,w,h,*fs=sys.argv[1:];cols,w,h=int(cols),int(w),int(h)
W=Image.new('RGB',(cols*w,-(-len(fs)//cols)*h),(235,228,212))
for i,f in enumerate(fs):
    try:a=Image.open(f).convert('RGBA')
    except Exception:continue
    a.thumbnail((w-4,h-4),Image.LANCZOS);W.paste(a,(i%cols*w+(w-a.width)//2,i//cols*h+(h-a.height)//2),a)
W.save(out,quality=88)
