import json,csv,os,shutil,re,sys
from gen import *
from PIL import Image,ImageDraw,ImageFont
O='GPT-HANDOVER';shutil.rmtree(O,ignore_errors=True)
D1,D2,D3,D4=[O+'/'+x for x in('1-put-in-project','2-character-batches','3-more-references','4-finished')]
for d in(D1,D2,D3+'/shu-approved',D3+'/samples-to-redo',D4):os.makedirs(d)
YR={'classic':190,'world':190,'c200':200,'c208':208,'c221':221,'c257':257}
def year(n):
    q=PP[n]
    try:
        y=int(q.get('born') or 0)+E[n]['age']
        if q.get('born'):return min(y,int(q.get('died') or 999))
    except ValueError:pass
    return YR[q['periods'][0]['k']] if q['periods'] else q.get('year') or 200
def entry(n,no,e):
    q=PP[n];star=' ★' if e['best'] else ''
    L=[f"### {e['en']} {n} · `{e['id']}`{star}","",f"- **People:** {CN[e['cult']]}, {e['sex']}, about {e['age']} years old in the picture, year about {year(n)}. Lived: {e['dates']}."]
    if e['full'] and re.sub(r'\W','',e['full']).lower()!=re.sub(r'\W','',e['en']).lower():L.append(f"- **Full or other name:** {e['full']}")
    if e['role']:L.append(f"- **Who:** {e['role']}"+(" (legendary or partly invented, so you are free to imagine)" if e['att']!='yes' else ''))
    L.append(f"- **Background{' (new text)' if e['new'] else ''}:** {e['bio']}"+(f" {e['skilld']}" if e['skilld'] and not e['new'] else ''))
    if e['per']:L.append(f"- **Character:** {e['per']}")
    L.append(f"- **In the game:** {e['life']}")
    L.append(f"- **Stats (0–100):** war {e['w']}, intellect {e['i']}, politics {e['p']}. **Traits:** {e['traits'] or 'none'}")
    L.append(f"- **Special skill:** {e['skill']}"+(f" – {e['skilld']}" if e['new'] and e['skilld'] else '')+(f" (colour {e['skillc']})" if e['skillc'] else ''))
    L.append(f"- **Build, face, hair, headwear:** {e['body']}")
    if e.get('expr'):L.append(f"- **Expression:** {e['expr']}")
    L.append(f"- **Clothes and colours:** {e['cloth']}")
    L.append(f"- **{'Weapon' if e['cls'] not in('mind','holy','ruler') else 'Held thing'}:** {e['weap']}")
    L.append(f"- **Size:** {SIZE[e['cls']]}")
    if e.get('hook'):L.append(f"- **Idea from the story:** {e['hook']}. Use it instead of the held thing, or as a second object, if it tells more about this person.")
    L.append(f"- **Pose:** {e['pose']}")
    L.append(f"- **Figure faces:** {FT[e['fig']]}")
    L.append(f"- **Portrait faces:** {e['face']}")
    return '\n'.join(L)+'\n'
# redo
RE=[]
for l in open('redo.txt'):
    k,fg,fc,wp,ps=l.rstrip('\n').split('|');C=SAM.get(k) or SHU[k];n=C[0]
    make(n);e=E[n];e.update(id=k,body=f"{C[3]}; {C[5]}; {C[6]}",cloth=C[7],weap=wp,pose=ps,fig=fg,face=fc,age=C[4],expr='',per=e['per'],redo=1);e.pop('hook',None);KEY[n]=k
    if k=='lubu':e.update(bio='The strongest fighter of his age. He killed two masters who had adopted him, Ding Yuan and Dong Zhuo, held off the whole coalition at Hulao Pass, rode the horse Red Hare, and was captured and put to death at Xiapi.',per='proud, fierce, quick to betray, tender only to Diao Chan and his horse',new=1,role='General under Dong Zhuo, later a warlord',skilld='')
    e['cls']={'sunquan':'sword','severus':'sword','bardaisan':'bow'}.get(k) or (cls(wp) if (e['war'] or k in('zenobia','trieu','caocao','ardashir','huvishka')) else 'mind') or 'mind';RE.append(n)
BA=[('00','redo-31-samples',RE)]
i=1;bst=[n for n in ORD if E[n]['best']];oth=[n for n in ORD if not E[n]['best']]
def cut(L,m):
    k=max(1,-(-len(L)//m));s=len(L)/k;return [L[round(a*s):round((a+1)*s)] for a in range(k)]
def slug(r):return RN[r].lower().replace(' and ','-').replace(' ','-')
ch=[n for n in bst if (REG[n] or 'zhongyuan')=='zhongyuan'];ot=[n for n in bst if n not in set(ch)]
for t,L in(('best-known-china',ch),('best-known-world',ot)):
    c=cut(L,40)
    for j,x in enumerate(c):BA.append((f'{i:02d}',t+(f'-{j+1}' if len(c)>1 else ''),x));i+=1
for r in RN:
    L=[n for n in oth if (REG[n] or 'zhongyuan')==r]
    if not L:continue
    c=cut(L,40)
    for j,x in enumerate(c):BA.append((f'{i:02d}',slug(r)+(f'-{j+1}' if len(c)>1 else ''),x));i+=1
rows=[];tot=0
for no,name,L in BA:
    head=f"# Batch {no}: {name.replace('-',' ')} ({len(L)} people)\n\n"
    if no=='00':head+="These 31 people are already painted, and the user likes them. 26 are in the game for now; the last five are early test pictures. **Keep the person: same face, costume and colours.** Change what the review asked for: a bigger, more dangerous weapon, the new pose, the new directions, and more of Guan Yu's weight and black. Input pictures: `samples-to-redo/<id>-figure.jpg`, then REF-01. Use prompt 1b in PROMPTS.md.\n\n"
    else:head+="Paint picture 1 (figure) and picture 2 (portrait) for each person, in this order. ★ marks the best-known people, who also get pictures 3 to 5. Use RULES.md and PROMPTS.md.\n\n"
    body=[]
    lr=None
    for n in L:
        r=REG[n] or 'zhongyuan'
        if r!=lr:body.append(f"## {RN[r]}\n");lr=r
        body.append(entry(n,no,E[n]));e=E[n]
        rows.append([no,e['id'],n,e['en'],e['full'],RN[r],CN[e['cult']],e['sex'],e['age'],e['dates'],year(n),'yes' if e['best'] else '','redo' if e.get('redo') else 'new',e['role'],e['bio'],e['per'],e['life'],e['w'],e['i'],e['p'],e['traits'],e['skill'],e['skilld'],e['skillc'],e['body'],e['expr'],e['cloth'],e['weap'],SIZE[e['cls']],e.get('hook',''),e['pose'],FT[e['fig']],e['face']])
    s=head+'\n'.join(body);open(f'{D2}/batch-{no}-{name}.md','w').write(s);tot+=len(L)
H='batch,id,name_zh,name_en,full_name,region,people,sex,age_in_picture,lived,year,best_known,status,who,background,character,in_the_game,war,intellect,politics,traits,special_skill,skill_text,skill_colour,build_face_hair,expression,clothes_colours,weapon_or_held,size,story_idea,pose,figure_faces,portrait_faces'.split(',')
with open(D1+'/ALL-CHARACTERS.csv','w',newline='',encoding='utf-8-sig') as f:w=csv.writer(f);w.writerow(H);w.writerows(rows)
with open(D4+'/PROGRESS.csv','w',newline='',encoding='utf-8-sig') as f:
    w=csv.writer(f);w.writerow(['batch','id','name_en','name_zh','hero','face','turn','parts','pose','mask','notes']);w.writerows([[r[0],r[1],r[3],r[2],'','','','','','',''] for r in rows])
print(tot,len(BA),[ (b[0],b[1],len(b[2])) for b in BA])
# docs
ex=E['张任'];z=PP['张任']
st="exactly the bold expressive Chinese ink-wash painting of the reference picture: strong clear colour accents, bold wet black brush contours that swell and taper, deep black and grey ink washes pooling in the folds and at the lower hems, lower hems that fade into ink splashes and flying drops, visible brush energy, clear readable face, touches of gold leaf on heavy sculpted metal. Contour lines stay unbroken, never dashed, dotted or stitched. All edges smooth and continuous."
P1=open('docs/PROMPTS.md').read()
body=P1[P1.index('> Paint a completely new full-length'):];body=body[:body.index('\n')]
for a,b in {'[NAME]':'Zhang Ren','[MAN/WOMAN]':'man','[AGE]':str(ex['age']),'[PEOPLE]':'a Han Chinese general from Shu','[YEAR]':'211','[BUILD, FACE, HAIR AND HEADWEAR]':ex['body'][0].upper()+ex['body'][1:],'[EXPRESSION]':'proud lifted chin, cold steady eyes','[CLOTHES AND COLOURS]':ex['cloth'],'[WEAPON]':ex['weap'],'[WEAPON SIZE]':'the bow as tall as he is with limbs as thick as his wrist, the spearhead longer than his forearm and wider than his palm','[DETAIL]':'one black phoenix feather tied to the spear, for the ambush at Fallen Phoenix Slope','[POSE]':ex['pose'],'[FIGURE FACES]':FT[ex['fig']],'[STYLE]':'Style: '+st}.items():body=body.replace(a,b)
P1=P1.replace('EXAMPLE_HERE',body)
redo='''### 1b. Repaint of a sample (batch 00)

**Input pictures:** the sample figure from `3-more-references/samples-to-redo`, then REF-01.

> Paint a new full-length figure of the person in the first picture: exactly the same person, same face, skin tone, age, headwear, clothes and colours. The second picture only shows the weight, the deep black ink and the strength to match, not the person. New weapon size: [WEAPON], deliberately oversized and threatening: [WEAPON SIZE]. New pose, completely different from the first picture: [POSE]. The body and face are [FIGURE FACES]; cloth and hair blow the other way. One single figure, the whole body and the whole weapon inside the picture with clear empty margin on all four sides, both hands correct, isolated on a fully transparent background, no ground, no shadow, no text, no seal. [STYLE]

'''
P1=P1.replace('## 2. Portrait\n',redo+'## 2. Portrait\n',1)
open(D1+'/PROMPTS.md','w').write(P1);shutil.copy('docs/RULES.md',D1+'/RULES.md');shutil.copy('docs/PROJECT-INSTRUCTIONS.txt',O+'/PROJECT-INSTRUCTIONS.txt');shutil.copy('docs/README-FIRST.md',O+'/README-FIRST.md')
# pictures
PAPER=(240,233,218)
def on(p,h=None,bg=PAPER):
    i=Image.open(p).convert('RGBA');b=Image.new('RGBA',i.size,bg+(255,));b.alpha_composite(i);b=b.convert('RGB')
    if h:b=b.resize((round(b.width*h/b.height),h),Image.LANCZOS)
    return b
S_='../shu/';R_='../roster/'
g=Image.open(S_+'guanyu-hero.webp').convert('RGBA').resize((1024,1536),Image.LANCZOS);g.save(D1+'/REF-01-guanyu-figure.png',optimize=True)
on(S_+'guanyu-face.webp').save(D1+'/REF-02-guanyu-portrait.jpg',quality=93)
on(S_+'guanyu-turn.webp',1200).save(D1+'/REF-03-guanyu-four-views.jpg',quality=90)
on(S_+'guanyu-parts.webp',1200).save(D1+'/REF-04-guanyu-parts.jpg',quality=90)
on(S_+'guanyu-pose.webp',1200,(255,255,255)).save(D1+'/REF-05-guanyu-battle-poses.jpg',quality=90)
on(S_+'guanyu-mask.webp',1200,(0,0,0)).save(D1+'/REF-06-guanyu-mask.jpg',quality=85)
FN=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',20)
shu=sorted(who.items(),key=lambda x:0);shu=[(n,k) for n,k in who.items() if n not in SAMP]
def sheet(items,src,kind,cols,w,h,out,lab):
    rw=-(-len(items)//cols);o=Image.new('RGB',(cols*w,rw*(h+30)),PAPER);d=ImageDraw.Draw(o)
    for a,(n,k) in enumerate(items):
        x,y=a%cols*w,a//cols*(h+30);i=on(src(k)+f'{k}-{kind}.webp').resize((w,h),Image.LANCZOS);o.paste(i,(x,y));d.text((x+8,y+h+3),lab(n),fill=(60,20,20),font=FN)
    o.save(out,quality=88);print(out,o.size)
en=lambda n:PP[n]['en']
sheet(shu,lambda k:S_,'hero',9,320,480,D1+'/REF-07-shu-figures.jpg',en);sheet(shu,lambda k:S_,'face',7,320,320,D1+'/REF-08-shu-portraits.jpg',en)
sm=[(n,KEY[n]) for n in RE];src=lambda k:R_ if os.path.exists(f'{R_}{k}-hero.webp') else S_
sheet(sm,src,'hero',8,320,480,D1+'/REF-09-samples-to-improve.jpg',en)
for n,k in shu:
    on(S_+k+'-hero.webp',1344).save(f'{D3}/shu-approved/{k}-figure.jpg',quality=86);on(S_+k+'-face.webp',800).save(f'{D3}/shu-approved/{k}-portrait.jpg',quality=86)
for n,k in sm:
    on(src(k)+k+'-hero.webp',1344).save(f'{D3}/samples-to-redo/{k}-figure.jpg',quality=86);on(src(k)+k+'-face.webp',800).save(f'{D3}/samples-to-redo/{k}-portrait.jpg',quality=86)
