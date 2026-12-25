#!/bin/bash
# check/field.sh <battles a process> [first]: four processes at once, prints the sum. PLAN=1,3 fixes the plans, TWIN=1 the same army on both sides
D=$(cd "$(dirname "$0")/.." && pwd); O=$(mktemp -d); for p in 0 1 2 3; do node $D/check/field.js $1 $(( ${2:-0} + p * $1 )) > $O/$p 2>&1 & done; wait
cat $O/* | grep -v "^first" | cut -c1-${W:-230}; cat $O/* | grep "^first" | awk '{a+=$3;b+=$6} END {print "TOTAL first army",a,"second army",b}'; cat $O/* | awk '/winner|OPEN/{n++; s+=$0~/winner/?1:0; if($0~/winner 0/)l++; for(i=1;i<=NF;i++) if($i ~ /^[0-9]+s$/) t+=$i} END {print n,"battles, ended",s,"left side won",l,"average",t/n,"s"}'; rm -rf $O
