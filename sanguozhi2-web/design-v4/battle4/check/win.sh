#!/bin/bash
# check/win.sh <1 equal | 0.78 weaker | 1.25 stronger> <battles a plan> "3 7 8 9" [first]  -> who wins; SEC = longest battle, 540 s
D=$(cd "$(dirname "$0")/.." && pwd); SN=$(mktemp -d); cp "$D"/*.js "$D"/blocks.json $SN/; cd $SN; export O=$SN/out; mkdir -p $O; export HARD=$1 LATE=${LATE:-40} SEC=${SEC:-540}
F=${4:-0}; for m in $3; do for ((s=F;s<F+$2;s++)); do echo "$m $s"; done; done | xargs -P 4 -L 1 bash -c 'OFF=$1 node test.js 1 $0 v > '$O'/$0_$1 2>&1'
python3 - <<'PY'
import os,re,collections
O=os.environ['O']+'/'; R=collections.defaultdict(list); K=collections.Counter()
for f in sorted(os.listdir(O),key=lambda x:[int(v) for v in x.split('_')]):
    t=open(O+f).read(); m=re.search(r'end (\S+)( \w+)? sec (\d+) left (\d+) (\d+)(.*?)\| ms/step (\S+).*in wall (\d+)',t)
    if not m: print(f,'FAILED',(re.search(r'\n(\w*Error.*)',t) or [0,'timeout?'])[1][:80]); continue
    e,a,d=m[1],int(m[4]),int(m[5]); tr=re.search(r'treb (.*?) doors',t)[1]; w=e if e!='open' else ('att' if a>d*1.6 else 'def')
    R[f.split('_')[0]].append((f,w,int(m[3]),a,d,tr,m[6][:150],m[8]))
    k=re.search(r'\{(.*)\}',t)
    if k:
        for p in k[1].split(','):
            q=p.rsplit(':',1); K[q[0]]+=int(q[1])
A=D=0
for m,L in R.items():
    n=sum(x[1].lower()=='att' for x in L); A+=n; D+=len(L)-n
    print('mode',m,'attacker',n,'of',len(L),'| avg sec',sum(x[2] for x in L)//len(L),'|',' '.join(f"{x[1]}@{x[2]}({x[3]}:{x[4]})" for x in L))
if os.environ.get('V'): 
    for L in R.values():
        for x in L: print('W'+x[7],x[0],x[1],x[2],x[3],x[4],'tr',x[5],'|',x[6])
print('TOTAL attacker',A,'defender',D,'= defender %d%%'%(100*D/max(1,A+D)),'inwall',sum(int(x[7]) for L in R.values() for x in L))
print('defenders lost to',{k[2:]:v for k,v in K.most_common() if k[0]=='D' and k[1]==':'}); print('attackers lost to',{k[2:]:v for k,v in K.most_common() if k[0]=='A' and k[1]==':'})
PY

rm -rf "$SN"
