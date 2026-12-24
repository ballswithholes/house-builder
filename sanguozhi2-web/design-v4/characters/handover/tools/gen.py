import json,re,random,csv,os,sys,unicodedata,shutil
from collections import Counter,defaultdict,deque
sys.path.insert(0,'.');from poses import *;from pools import *
R=json.load(open('../ppl2.json'));PP=R['people'];who=json.load(open('../who.json'))
sh={};exec(open('../shu/spec.py').read().split('\nif __name__')[0],sh);SHU=sh['C']
RO={};sys.path.insert(0,'../roster');import importlib.util
sp=importlib.util.spec_from_file_location('rspec','../roster/spec.py');rs=importlib.util.module_from_spec(sp);sp.loader.exec_module(rs);SAM=rs.C
rg={};os.chdir('../roster');src=open('roster.py').read().split("for x in P:\n    r=x['reg']")[0]+"\nREG={x['n']:(x['reg'] or near(x['city'])) for x in P}\n";exec(src,rg);REG=rg['REG'];os.chdir('../ho')
hand={}
for l in open('classic.txt'):
    p=l.rstrip('\n').split('|');hand[p[0]]=dict(age=p[1],bio=p[2],per=p[3],body=p[4],cloth=p[5],weap=p[6],pose=p[7],new=1)
for l in open('best.txt'):
    p=l.rstrip('\n').split('|');hand[p[0]]=dict(age=p[1],look=p[2],weap=p[3],pose=p[4])
RN={'zhongyuan':'China','liaodong':'Liaodong and Korea','wa':'Japan','saibei':'Northern steppe','xiyu':'Tarim basin','jiaozhou':'Jiaozhou and Southeast Asia','tianzhu':'Northern India and Kushan','nantianzhu':'Southern India and Lanka','bosi':'Persia and the Caucasus','arab':'Arabia and Mesopotamia','africa':'Africa','roma':'Rome','barbar':'Northern Europe'}
CN={'han':'Han Chinese','nanman':'southern tribes (Nanman)','yi':'Yi, southwest China','korea':'Korean kingdoms','wa':'Japanese (Yayoi/Kofun)','steppe':'steppe rider peoples','tarim':'Tarim oasis people','seasia':'Southeast Asian','kushan':'Kushan / Central Asian','india':'Indian','persia':'Persian / Parthian / Caucasian','arab':'Arabian / Syrian / Mesopotamian','africa':'Aksumite / Kushite','moor':'Berber (Mauri)','roman':'Roman world','celt':'Celtic','german':'Germanic','sarmatian':'Sarmatian / Iazyges'}
PER={'classic':'190 (China map)','world':'190 (World map)','c200':'200','c208':'208','c221':'221','c257':'257'}
rnd=random.Random(1907)
# ---- keys
used=set(who.values());KEY={}
def key(n,en):
    s=unicodedata.normalize('NFKD',re.sub(r"\(.*?\)",'',en)).encode('ascii','ignore').decode().lower();s=re.sub('[^a-z]','',s)[:22] or 'x'
    b=s;i=2
    while b in used:b=s+str(i);i+=1
    used.add(b);return b
FIVE={'曹操':'caocao','典韦':'dianwei','张辽':'zhangliao','夏侯惇':'xiahoudun','司马懿':'simayi'}
used|=set(FIVE.values())
SAMP={v[0]:k for k,v in SAM.items()}
for n,q in PP.items():KEY[n]=who.get(n) or FIVE.get(n) or key(n,q['en'])
todo=[n for n in PP if n not in who and n not in FIVE]
redo=list(SAMP)+list(FIVE)
# ---- balanced draws
class Bag:
    def __init__(s):s.c=Counter();s.last=deque(maxlen=6)
    def draw(s,L):
        L=[x for x in L];rnd.shuffle(L);m=min(L,key=lambda x:(s.c[x]+(5 if x in s.last else 0)));s.c[m]+=1;s.last.append(m);return m
B=defaultdict(Bag)
def deck(items):
    q=[]
    def nxt():
        if not q:
            L=list(items);rnd.shuffle(L);q.extend(L)
        return q.pop()
    return nxt
FIGL=['left']*9+['right']*7+['front']*3
FACL=['three-quarter view to the left']*6+['three-quarter view to the right']*6+['straight front view']*3+['side view, nose to the left']*2+['side view, nose to the right']+['looking back over the shoulder, to the left']+['looking back over the shoulder, to the right']
dfig=defaultdict(lambda:deck(FIGL));dfac=defaultdict(lambda:deck(FACL))
FT={'left':'turned toward the LEFT edge of the picture','right':'turned toward the RIGHT edge of the picture','front':'FRONT view, facing the viewer','back':'seen from BEHIND at an angle, face visible over the shoulder'}
def facefix(t):
    if re.search(r'front (view|pose)|toward the viewer|at the viewer|four-square|from the front',t):return 'front'
    if re.search(r'away from the viewer|seen from behind|back (three-quarter )?view|facing away',t):return 'back'
    if re.search(r'(facing|looking|to the|toward the|at the|arrow|smiling to the|exactly) left\b',t):return 'left'
    if re.search(r'(facing|looking|to the|toward the|at the) right\b',t):return 'right'
SIDE=re.compile(r'profile|side view|side-on|sideways|edge of the picture|running|sprinting|lunge|walking away|charging|thrust|looking back|over the shoulder')
def cls(w):
    w=w.split(', blade')[0]
    if re.search(r'pair of|two (broad|short|long|curved|big|huge|enormous|spiked)|\btwin\b',w):return 'dual'
    if re.search(r'pole|glaive|halberd|spear|lance|trident|javelin|pike|goad|on a long shaft|long-hafted|long-handled',w) and not re.search('shield|compass',w):return 'polearm'
    for c,r in CLASS:
        if re.search(r'\b(%s)'%r,w):return c
WNAME=dict(polearm='pole weapon',sword='sword or sabre',heavy='heavy weapon',bow='bow or crossbow',shield='shield and weapon',dual='two weapons',mind='held object',holy='held object',ruler='sign of rank')
def txt(n):
    q=PP[n];I=q.get('info') or {};return ((I.get('roleEn') or '')+'. '+(I.get('noteEn') or '')).lower()
def ageof(n):
    q=PP[n];a=(q.get('look') or {}).get('age')
    try:b=int(q.get('born') or 0) or None
    except:b=None
    try:d=int(q.get('died') or 0) or None
    except:d=None
    rul=re.search(r'\bking\b|emperor|queen|chanyu|\bruler\b|founder',(PP[n].get('info') or {}).get('roleEn','').lower())
    if a and int(a)>=18 and not (rul and int(a)<32):return int(a)
    x=B['age'].draw([24,27,31,35,38,41,44,47,50,54,58,62,67]) if q['w']<70 else B['agew'].draw([23,26,29,32,34,37,39,42,45,48,52,57])
    t=txt(n)
    if re.search(r'\bold (envoy|general|man|king|minister|chief|soldier)|\baged\b|veteran|past ninety|at eighty|elder statesman',t):x=max(x,B['old'].draw([60,64,68,72]))
    elif re.search(r'\byoung\b|\bboy\b|youth|teenage|child emperor',t):x=B['yo'].draw([20,21,22,24])
    if re.search(r'\bking\b|emperor|queen|chanyu|\bruler\b|founder',(PP[n].get('info') or {}).get('roleEn','').lower()) and x<34:x=B['rul'].draw([34,37,40,43,46,49,52,56])
    if b and d and d>b:x=min(x,max(18,d-b-3))
    return x
HOLYW=re.compile(r"monk|priest|shaman|bishop|alms|sutra|shaven|seer|shrine|sacred twigs|Daoist|fire holder|incense stand|god-post|mistletoe",re.I)
def flt(L,holy,age):
    A=[x for x in L if bool(HOLYW.search(x))==holy] or L
    return [x for x in A if age>=48 or not re.search(r'cane|grey|white hair|bald|fringe|stoop|frail',x)] or A
def cult(n):
    c=PP[n].get('cult') or 'han';return c if c in P else 'han'
def pt(L):return L[0].upper()+L[1:]
RUL={'han':(S('flat black ceremonial crown with strings of beads; tall gold crown with a jade pin'),S("ceremonial ruler's robe with very wide sleeves, long jade pendants; gold-edged court robe over light armour, heavy cloak")),
'korea':(S('tall openwork gold crown with bird-wing ornaments; white silk royal cap with gold flowers'),S('long royal coat with broad dark borders, gold plaque belt; wide purple royal robe over full trousers')),
'wa':(S('crown of bronze leaves with green beads; white band with a tall gilt ornament'),S('white royal robe, crimson sash, strings of green curved beads')),
'steppe':(S('gold diadem with a deer or eagle; high fur-edged crown cap with gold plates'),S("chief's long coat with gold plaques and a great fur cape")),
'tarim':(S('small gold leaf crown over a tall brocade cap'),S('royal caftan woven with gold, turquoise sash')),
'seasia':(S('high gold headband with a flower; tall gold-edged soft cap'),S('royal wrapped silk with a wide gold belt and shawl')),
'kushan':(S('tall jewelled round crown cap'),S('long heavy royal coat with pearl borders, strapped boots')),
'india':(S('gold crown band with a tall jewel; palm-flower wreath over a gold band'),S('royal silk dhoti, long shawl, gold arm rings and pearls')),
'persia':(S('own crown: diadem with long ribbons and a tall emblem; pearl-studded domed royal hat'),S('royal riding coat with pearl circles, cloak with two round clasps')),
'arab':(S('tall pointed tiara; curled hair with a gold crescent band'),S('long embroidered royal tunic, brooched cloak, sceptre belt')),
'africa':(S('spiked tiara with a disc and crescent; skull-cap crown with two small cobras'),S('royal white linen with a red shoulder sash, broad collar')),
'roman':(S('gold laurel wreath; crown with sun rays'),S("emperor's muscled bronze armour with a purple cloak; purple toga embroidered with gold")),
'celt':(S('gold brow band, heavy gold neck ring'),S("king's many-coloured cloak with a great brooch")),
'german':(S('gold band over loose hair, heavy gold neck ring'),S("chieftain's fur-edged cloak over fine mail"))}
for a,b in(('nanman','han'),('yi','han'),('moor','africa'),('sarmatian','steppe')):RUL[a]=RUL[b]
def faccol(n,col):
    q=PP[n];f=q['periods'][-1]['f'] if q['periods'] else ''
    j=q.get('join') or [];F_=''
    for x in q['periods']:
        z=R['fac'].get(x['k']+':'+x['f']);F_=z['ruler'] if z else F_
    r=F_ or (j[0] if j else '')
    if re.match('曹|司马',r):return S('slate blue; steel blue; plum purple; black; iron grey; deep violet; ash white')
    if r.startswith('孙'):return S('orange-red; rust orange; teal; black; vermilion; deep red-brown; sea green')
    if r in('刘备','刘禅'):return S('moss green; jade green; deep forest green; gold ochre; olive; bronze brown; cream')
    return col
E={}
def make(n):
    q=PP[n];I=q.get('info') or {};c=cult(n);f=q.get('sex')=='f';T=txt(n);h=hand.get(n);reg=REG.get(n) or 'zhongyuan'
    w,i,p=q['w'],q['i'],q['p'];m=max(i,p);war=w>=70 and w>=m-8 or w>=m+4
    holy=bool(re.search(r'monk|bishop|priest|abbot|nun\b|patriarch|saint|theolog|rabbi|buddhis|shaman|seer|druid',T)) and w<70
    ruler=bool(re.search(r'\bking\b|emperor|queen|chanyu|\bruler\b|satrap|khan\b',(I.get('roleEn') or '').lower().split(',')[0])) and not re.search('brother|son of|wife|general|minister|envoy',(I.get('roleEn') or '').lower().split(',')[0])
    D=dict(id=KEY[n],zh=n,en=q['en'],sex='woman' if f else 'man',reg=reg,cult=c,w=w,i=i,p=p,war=war,new=0)
    D['bio']=(h or {}).get('bio') or I.get('noteEn') or '';D['per']=(h or {}).get('per') or ''
    D['new']=1 if h and h.get('new') else 0
    D['role']=I.get('roleEn') or '';D['att']=I.get('att','yes')
    fc=facefix((h or {}).get('pose','')) if h else None
    D['fig']=fc or dfig[reg]()
    if h and D['fig']=='front' and SIDE.search(h['pose']):D['fig']=B['lr'].draw(['left','right'])
    fa=dfac[reg]();
    D['face']=fa
    if h:
        D['age']=int(h['age']);D['weap']=h['weap'];D['pose']=h['pose']
        if 'look' in h:
            a,_,b=h['look'].partition(';');D['body'],D['cloth']=a.strip(),b.strip()
        else:D['body'],D['cloth']=h['body'],h['cloth']
        D['cls']=cls(h['weap']) if (war or n in FIVE or w>=60) else ('mind')
        if D['cls'] is None:D['cls']='heavy' if war else 'mind'
    else:
        X=P[c];r=reg+c
        D['age']=ageof(n)
        if f and war:D['age']=B['fw'].draw([22,24,26,28,30,33,36,40])
        look=q.get('look') or {}
        for a in ('weapon',):pass
        CO=faccol(n,X['col']) if c=='han' else X['col'];col=B[r+'col'].draw(CO);c2=B[r+'col2'].draw([x for x in X['col'] if x!=col and x not in CO[:2]]);pat=B[r+'pat'].draw(X['pat'])
        if f:
            Z=F[c];D['body']=B['bo'].draw(['slender','strong and tall','small and quick','stately','middling height, straight-backed'])+'; '+B['ff'].draw(FACE_F)+'; '+B[r+'fh'].draw(Z['h'])
            D['cloth']=B[r+'fc'].draw(Z['c'])
        else:
            fa_=B[r+'f'].draw(FACE_M);bd=B[r+'b'].draw([x for x in (BEARD_E if X['fb']=='e' else BEARD_W) if D['age']>=45 or 'grey' not in x])
            if D['age']<24:bd='clean shaven'
            hat=B[r+'rh'].draw(RUL[c][0]) if ruler else B[r+('hw' if war else 'ho')].draw([x for x in flt(X['hw' if war else 'ho'],holy,D['age']) if not re.search('crown(?! and)|tiara|diadem',x) or 'lotus' in x or 'bald crown' in x])
            if holy and re.search('monk|buddhis|nun',T):hat='shaven head';bd='no beard'
            D['body']=B[r+'bu'].draw(flt(BUILD_W if war else BUILD_O,False,D['age']))+'; '+fa_+', '+bd+'; '+hat
            D['cloth']=B[r+('cw' if war else 'co')].draw(flt(X['cw' if war else 'co'],holy,D['age']))
            if ruler:D['cloth']=B[r+'rc'].draw(RUL[c][1])
            if holy and re.search('monk|buddhis',T):D['cloth']='plain monk\'s robe with one shoulder cloth'
        if holy and re.search('monk|buddhis',T):col=B['mon'].draw(['ochre','rust','brown-red','saffron','grey-brown']);c2='undyed cloth';pat='none'
        D['cloth']+=f'; mostly {col}, second colour {c2}'+('' if pat=='none' else f', pattern: {pat}')
        hook=None
        for rx,t in HOOK:
            if re.search(rx,T):hook=t;break
        if war:
            wl=FW['war'] if f else X['ww']
            if ruler and not f:wl=[x for x in wl if not re.search('catapult|club|pick|crossbow|chain|lasso|sling',x)]
            D['weap']=B[r+'w'].draw(wl);D['cls']=cls(D['weap']) or 'heavy'
        else:
            wl=FW['mind'] if f else flt(X['wo'],holy,D['age']);D['weap']=B[r+'o'].draw(wl);D['cls']='holy' if holy else ('ruler' if ruler and rnd.random()<.6 else 'mind')
        if not war and D['cls']=='ruler':D['weap']=B[r+'rw'].draw(S('tall richly made sceptre of '+('her' if f else 'his')+' people; great royal seal in an open box; sheathed royal great sword with a jewelled hilt'+('; royal ring with long ribbons' if c=='persia' else '')))
        if hook:D['hook']=hook
        D['pose']=B[('all'+D['cls'])].draw(POSE['ruler'] if war and ruler and rnd.random()<.25 else POSE[D['cls']])
        fc=facefix(D['pose'])
        if fc:D['fig']=fc
        elif D['fig']=='front' and SIDE.search(D['pose']):D['fig']=B['lr'].draw(['left','right'])
    if D['age']<20 and not h:D['pose']='calm standing pose without a weapon, looking ahead with hope';D['cls']='mind';D['weap']='no weapon: an object from the background'
    # not both the same direction all the time
    if D['fig'] in('left','right') and D['fig'] in D['face'] and rnd.random()<.45:
        o='right' if D['fig']=='left' else 'left';D['face']=D['face'].replace(D['fig'],o)
    D['expr']=B['ex'+('w' if war else 'm')].draw(EXPR['war' if war else 'mind']) if not h or 'look' in h else ''
    # life in the game
    L=[];seen=set()
    for x in q['periods']:
        F_=R['fac'].get(x['k']+':'+x['f']);ct=R['cities'].get(x['c'],{}).get('en',x['c']);t=(F_['en']+(' (ruler '+F_['rulerEn']+')' if F_['ruler']!=F_['zh'] and F_['rulerEn']!=q['en'] else (' (the ruler)' if F_['ruler']==n else ''))) if F_ else ('free, serves no one' if not int(x.get('hid') or 0) or 1 else '')
        L.append(f"{PER[x['k']]}: {t}, {ct}")
        seen.add(t)
    if not L and q.get('home'):L.append(f"appears in {q.get('year')}, home {R['cities'].get(q['home'],{}).get('en',q['home'])}"+(', joins '+PP[q['join'][0]]['en'] if q.get('join') and q['join'][0] in PP else ''))
    D['life']='; '.join(L)
    b,d=q.get('born'),q.get('died');D['dates']=f"{b or '?'}–{d or '?'}" if (b or d) else 'dates unknown'
    s=q.get('spec') or {};D['skill']=s.get('nameEn','');D['skilld']=s.get('descEn','') if s.get('descEn','')!=D['bio'] else ''
    D['skillc']=s.get('color','')
    D['traits']=', '.join(R['traits'][t]['en'] for t in q.get('traits',[]) if t in R['traits'])
    D['full']=I.get('orig','')
    D['best']=max(w,i,p)>=85
    E[n]=D;return D
order=sorted(todo,key=lambda n:(list(RN).index(REG.get(n) or 'zhongyuan')))
def seq(L):
    by=defaultdict(list)
    for n in L:by[REG.get(n) or 'zhongyuan'].append(n)
    return by
ORD=[]
A=seq([n for n in todo if max(PP[n]['w'],PP[n]['i'],PP[n]['p'])>=85]);Z=seq([n for n in todo if max(PP[n]['w'],PP[n]['i'],PP[n]['p'])<85])
for by in(A,Z):
    for r in RN:
        L=by.get(r,[]);L.sort(key=lambda n:-max(PP[n]['w'],PP[n]['i'],PP[n]['p']) if by is A else 0)
        for n in L:make(n);ORD.append(n)
assert len(ORD)==1217,len(ORD)
if __name__=='__main__':
    json.dump([E[n] for n in ORD],open('entries.json','w'),ensure_ascii=False,indent=0)
    print(len(ORD),Counter(E[n]['fig'] for n in ORD),Counter(E[n]['face'].split(',')[0] for n in ORD));print(Counter(E[n]['cls'] for n in ORD),len(set(KEY.values()))==len(KEY))
    print(Counter(E[n]['pose'] for n in ORD).most_common(6));print('best',sum(E[n]['best'] for n in ORD))
    for n in rnd.sample(ORD,9):print(json.dumps(E[n],ensure_ascii=False))
