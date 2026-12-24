import json
J=json.load(open('world.json'));F=J['factions'];FR={}
for r in J['regions']:
    for f in r['factions']:FR[f]=r['id']
P=[]
for g in J['gens']:
    p=g.split('|');i=J['info'].get(p[0],{})
    P.append(dict(n=p[0],w=int(p[1]),i=int(p[2]),p=int(p[3]),fac=p[4],city=p[5],cult=p[9] if len(p)>9 else '',born=p[10] if len(p)>10 else '',reg=FR.get(p[4]) ,info=i,hid=p[8]))
for q in J['people']:
    i=J['info'].get(q['name'],{});P.append(dict(n=q['name'],w=q['war'],i=q['intel'],p=q['pol'],fac='',city=q['city'],cult=q['culture'],born=q['born'],reg=None,info=i,hid=''))
from collections import Counter,defaultdict
CT={c.split('|')[0]:c.split('|') for c in json.load(open('cities.json'))}
own=defaultdict(Counter)
for x in P:
    if x['reg']:own[x['city']][x['reg']]+=1
CR={c:o.most_common(1)[0][0] for c,o in own.items()}
def near(c,cult=None):
    if c in CR:return CR[c]
    a=CT.get(c)
    if not a:return None
    b=min((k for k in CR if k in CT),key=lambda k:(float(CT[k][2])-float(a[2]))**2+1.5*(float(CT[k][3])-float(a[3]))**2+(0 if CT[k][10]==a[10] else 60));return CR[b]
CUL=dict(han='zhongyuan',nanman='zhongyuan',yi='zhongyuan')
for x in P:
    r=x['reg'] or near(x['city'])
    x['region']=r
