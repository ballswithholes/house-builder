import json,sys,os,collections
D=collections.defaultdict(lambda:collections.Counter());L=collections.defaultdict(lambda:[0,0,0])
for f in os.listdir(sys.argv[1]):
    d,l=json.load(open(sys.argv[1]+'/'+f))
    for g in d:
        for k in d[g]: D[g][k]+=d[g][k]
    for g in l:
        for i in range(3): L[g][i]+=l[g][i]
for g in sorted(D,key=lambda g:-sum(D[g].values())):
    n=max(1,L[g][0]); print(f"{g:11} {sum(D[g].values())/n:6.1f}",{k:round(v/n,1) for k,v in D[g].most_common()},'men left',round(L[g][1]/n,1),'alive',round(L[g][2]/n,2))
