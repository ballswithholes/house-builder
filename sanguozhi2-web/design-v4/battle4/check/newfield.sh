#!/bin/bash
# check/newfield.sh <battles a process> "<plans>" [hard] [first]: four processes at once, every battle on either side; prints how often the newcomer wins
D=$(cd "$(dirname "$0")/.." && pwd); O=$(mktemp -d); for p in 0 1 2 3; do node $D/check/newfield.js "${2:-all some watch}" $1 $(( ${4:-0} + p * $1 )) ${3:-1} > $O/$p 2>&1 & done; wait
cat $O/* | awk '/won|lost|Error/{ if (ENVIRON["V"]) print } / won /{w[$1]++; ws[$1" "$3]++} / won | lost /{n[$1]++; ns[$1" "$3]++; for(i=1;i<=NF;i++) if($i ~ /^[0-9]+s$/) t[$1]+=$i} END {for(p in n) printf "%-6s won %d of %d (%d %%), left %d of %d, right %d of %d, average %d s\n", p, w[p], n[p], 100*w[p]/n[p], ws[p" left"], ns[p" left"], ws[p" right"], ns[p" right"], t[p]/n[p]}'
