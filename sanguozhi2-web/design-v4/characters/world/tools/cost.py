import json,collections
# $8 / $5 / $30 per million picture-in / text-in / picture-out tokens
c=collections.defaultdict(lambda:[0,0.,0]);T=0;n=0
for l in open('usage.txt'):
    f,s,j=l.split(' ',2);j=json.loads(j);d=j['input_tokens_details'];x=(d['image_tokens']*8+d['text_tokens']*5+j['output_tokens']*30)/1e6;k=f.split('-')[1].split('.')[0];c[k][0]+=1;c[k][1]+=x;c[k][2]+=int(s[:-1]);T+=x;n+=1
for k,v in c.items():print(k,v[0],'$%.2f'%v[1],'each $%.3f'%(v[1]/v[0]),'%ds'%(v[2]/v[0]))
print('total',n,'$%.2f'%T)
