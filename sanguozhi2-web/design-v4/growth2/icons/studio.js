/* Sculpts the material and goods pictures as distance fields and photographs them (node studio.js <out folder> [only,these]).
   Every object is a GLSL function  vec2 map(vec3 p)  →  distance, material. paint.py then paints them for art/goods.webp. */
const fs = require('fs'), path = require('path');
const LIB = `
precision highp float; varying vec2 v; uniform vec2 jit; uniform float res; uniform vec4 cam; uniform vec3 look; uniform float bgw;
#define PI 3.14159265
float h1(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p, p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float ns(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fb(vec3 p){ return .5*ns(p)+.25*ns(p*2.03+7.)+.125*ns(p*4.1+3.)+.0625*ns(p*8.3+1.); }
mat2 R(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
float sm(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
float sx(float a,float b,float k){ return -sm(-a,-b,k); }
float el(vec3 p, vec3 r){ float a=length(p/r), b=length(p/(r*r)); return a*(a-1.)/b; }
float sp(vec3 p,float r){ return length(p)-r; }
float bx(vec3 p, vec3 b, float r){ vec3 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r; }
float cy(vec3 p, float h, float r, float e){ vec2 d=abs(vec2(length(p.xy),p.z))-vec2(r,h)+e; return min(max(d.x,d.y),0.)+length(max(d,0.))-e; }
float cyy(vec3 p, float h, float r, float e){ return cy(p.xzy,h,r,e); }
float cap(vec3 p, vec3 a, vec3 b, float r){ vec3 q=p-a, c=b-a; float h=clamp(dot(q,c)/dot(c,c),0.,1.); return length(q-c*h)-r; }
float cone(vec3 p, vec3 a, vec3 b, float r1, float r2){ vec3 q=p-a, c=b-a; float h=clamp(dot(q,c)/dot(c,c),0.,1.); return length(q-c*h)-mix(r1,r2,h); }
float tor(vec3 p, float a, float b){ return length(vec2(length(p.xz)-a,p.y))-b; }
vec2 U(vec2 a, vec2 b){ return a.x<b.x?a:b; }
vec2 U(vec2 a, float d, float m){ return a.x<d?a:vec2(d,m); }
float bez(vec3 p, vec3 a, vec3 b, vec3 c, float r1, float r2){ float d=9.; vec3 q=a; for(int i=1;i<=14;i++){ float t=float(i)/14.; vec3 n=mix(mix(a,b,t),mix(b,c,t),t); d=min(d,cone(p,q,n,mix(r1,r2,t-1./14.),mix(r1,r2,t))); q=n; } return d; }
// a cut leaf blade in the plane xy pointing up, with a ridge
float blade(vec3 p, float l, float w, float t){ float y=clamp(p.y/l,0.,1.), e=w*sin(PI*pow(y,.62))*(1.-.18*y)+.004; float d=max(abs(p.x)-e, max(-p.y,p.y-l)); float th=t*(1.-clamp(abs(p.x)/max(e,.01),0.,1.)); return max(d*.8, abs(p.z)-th-.004)*.7; }
`;
/* materials: 1 bark 2 end grain 3 red cord 4 gold/bronze 5 iron 6 dark rock 7 jade vein 8 leather 9 fur 10 rattan 11 pale pole 12 steel blade 13 red tassel 14 dark lacquer wood 15 red silk 16 blue silk 17 cream silk
   18 grey hide of the elephant 19 ivory 20 celadon 21 clay jar 22 orange fruit 23 sack 24 red spice 25 yellow spice 26 brown spice 27 sail 28 sea 29 woven rattan 30 red lacquer 31 green leaf 32 black */
const SHADE = `
vec3 nor(vec3 p){ vec2 e=vec2(.0012,0.); float d=map(p).x; return normalize(vec3(map(p+e.xyy).x-map(p-e.xyy).x,map(p+e.yxy).x-map(p-e.yxy).x,map(p+e.yyx).x-map(p-e.yyx).x)); }
float occ(vec3 p, vec3 n){ float o=0., s=1.; for(int i=1;i<=6;i++){ float h=.035*float(i); o+=(h-map(p+n*h).x)*s; s*=.78; } return clamp(1.-1.7*o,0.,1.); }
float shd(vec3 p, vec3 l){ float r=1., t=.02; for(int i=0;i<40;i++){ float d=map(p+l*t).x; r=min(r,9.*d/t); t+=clamp(d,.02,.12); if(r<.02||t>2.5) break; } return clamp(r,0.,1.); }
void surf(float m, vec3 p, inout vec3 n, out vec3 c, out float g, out float k, out float mt){ // colour, gloss, strength of the light spot, metal
  float a=fb(p*6.), b=fb(p*22.); vec3 bump=vec3(fb(p*30.+1.)-.47,fb(p*30.+9.)-.47,fb(p*30.+17.)-.47); g=20.; k=.18; mt=0.; c=vec3(.5);
  if(m<1.5){ float s=fb(vec3(P1(p)*vec2(26.,26.),P1z(p)*2.2)); c=mix(vec3(.17,.095,.05),vec3(.50,.31,.17),smoothstep(.3,.62,s)); c=mix(c,vec3(.30,.33,.16),smoothstep(.55,.72,a)*.45); n=normalize(n+bump*.9); k=.05; }
  else if(m<2.5){ float r=length(P1(p)); float w=sin((r+a*.02)*170.)*.5+.5; c=mix(vec3(.86,.62,.34),vec3(.62,.37,.17),w*.65); c=mix(c,vec3(.42,.22,.10),smoothstep(.75,1.,r/RR)); c*=.92+.2*b; k=.1; }
  else if(m<3.5){ float w=sin(dot(p,vec3(90.,60.,75.)))*.5+.5; c=mix(vec3(.46,.03,.03),vec3(.86,.12,.08),w); k=.25; }
  else if(m<4.5){ c=mix(vec3(.72,.44,.13),vec3(1.,.77,.34),a+.1); c=mix(c,vec3(.20,.42,.36),smoothstep(.58,.7,b)*.35); n=normalize(n+bump*.25); g=46.; k=1.1; mt=.75; }
  else if(m<5.5){ c=mix(vec3(.15,.18,.21),vec3(.40,.44,.48),a+.1); c=mix(c,vec3(.45,.25,.13),smoothstep(.52,.70,b)*.45); n=normalize(n+bump*.5); g=30.; k=.75; mt=.6; }
  else if(m<6.5){ float s=smoothstep(.40,.60,fb(p*9.)); c=mix(vec3(.15,.17,.20),vec3(.45,.46,.47),s); n=normalize(n+bump*.9); k=.28; float ve=abs(fb(p*4.3+4.)-.46); c=mix(c,vec3(.95,.66,.22),smoothstep(.026,.006,ve)); if(ve<.02){ k=1.2; mt=.7; } float v2=abs(fb(p*5.1+14.)-.45); c=mix(c,vec3(.72,.36,.16),smoothstep(.03,.0,v2)*.8); }
  else if(m<7.5){ c=vec3(.25,.72,.52); g=60.; k=.9; }
  else if(m<8.5){ c=mix(vec3(.42,.21,.09),vec3(.76,.46,.23),smoothstep(.25,.7,a)); c*=.8+.45*b; n=normalize(n+bump*.55); g=18.; k=.34; }
  else if(m<9.5){ float f=ns(p*vec3(60.,18.,60.)); c=mix(vec3(.33,.20,.11),vec3(.93,.80,.60),f*.6+a*.5); n=normalize(n+(vec3(f)-.5)*.9); k=.05; }
  else if(m<10.5){ float w=sin(TW(p)*1.)*.5+.5; c=mix(vec3(.50,.30,.10),vec3(.93,.72,.38),a*.7+.3*w); c*=.72+.4*w; k=.5; g=40.; }
  else if(m<11.5){ c=mix(vec3(.55,.33,.15),vec3(.90,.68,.41),fb(vec3(P1(p)*60.,P1z(p)*4.))+.08); k=.3; g=30.; }
  else if(m<12.5){ c=mix(vec3(.55,.62,.66),vec3(.90,.95,.97),a+.2); n=normalize(n+bump*.12); g=70.; k=1.5; mt=.85; }
  else if(m<13.5){ float f=ns(vec3(p.x*90.,p.y*9.,p.z*90.)); c=mix(vec3(.38,.02,.02),vec3(.95,.16,.10),f); n=normalize(n+(vec3(f)-.5)*.8); k=.2; }
  else if(m<14.5){ c=mix(vec3(.16,.07,.04),vec3(.40,.19,.10),fb(vec3(p.x*30.,p.y*30.,p.z*5.))+.05); k=.5; g=40.; }
  else if(m<17.5){ vec3 b0=m<15.5?vec3(.74,.08,.08):m<16.5?vec3(.10,.27,.52):vec3(.93,.80,.52), b1=m<15.5?vec3(1.,.70,.30):m<16.5?vec3(.62,.84,.86):vec3(.72,.42,.16); vec2 u=UVC(p)*7.; vec2 q=fract(u)-.5, i=floor(u); float r=length(q), f=smoothstep(.05,.0,abs(r-.30))+smoothstep(.04,.0,abs(abs(q.x)+abs(q.y)-.14)); f=max(f,smoothstep(.05,.0,abs(abs(q.x)+abs(q.y)-.5))*.6); c=mix(b0,b1,clamp(f,0.,1.)*.75); c*=.86+.3*a; g=22.; k=.55; }
  else if(m<18.5){ c=mix(vec3(.30,.29,.31),vec3(.56,.53,.52),a+.18); c=mix(c,vec3(.62,.42,.38),smoothstep(.55,.75,b)*.2); n=normalize(n+bump*.55); k=.12; }
  else if(m<19.5){ c=mix(vec3(.86,.74,.52),vec3(1.,.96,.86),a+.25); k=.6; g=40.; }
  else if(m<20.5){ c=mix(vec3(.30,.52,.44),vec3(.66,.85,.72),a+.15); float cr=smoothstep(.02,.0,abs(fb(p*13.)-.47)); c=mix(c,vec3(.24,.42,.36),cr*.35); g=70.; k=1.1; }
  else if(m<21.5){ c=mix(vec3(.24,.13,.08),vec3(.52,.28,.14),a+.1); g=45.; k=.8; }
  else if(m<22.5){ c=mix(vec3(.86,.32,.05),vec3(1.,.63,.14),a+.15); n=normalize(n+bump*.35); g=30.; k=.5; }
  else if(m<23.5){ float w=sin(p.y*150.)*sin(atan(p.x,p.z)*60.); c=mix(vec3(.60,.45,.27),vec3(.86,.72,.49),a+.1+w*.06); n=normalize(n+bump*.4); k=.06; }
  else if(m<24.5){ c=mix(vec3(.60,.07,.03),vec3(.95,.26,.08),b+a*.4); n=normalize(n+bump*1.6); k=.05; }
  else if(m<25.5){ c=mix(vec3(.80,.48,.05),vec3(1.,.82,.22),b+a*.4); n=normalize(n+bump*1.6); k=.05; }
  else if(m<26.5){ c=mix(vec3(.25,.13,.06),vec3(.56,.33,.16),b+a*.3); n=normalize(n+bump*1.6); k=.05; }
  else if(m<27.5){ c=mix(vec3(.72,.52,.30),vec3(.98,.86,.62),a+.15); c*=.86+.16*sin(p.y*34.); k=.08; }
  else if(m<28.5){ c=mix(vec3(.03,.22,.30),vec3(.22,.62,.68),smoothstep(.35,.65,fb(p*vec3(5.,9.,5.)))); c=mix(c,vec3(.92,.98,.96),smoothstep(.62,.72,fb(p*7.+3.))); g=60.; k=1.; }
  else if(m<29.5){ vec2 u=UVC(p)*vec2(24.,24.); float ch=mod(floor(u.x)+floor(u.y),2.); vec2 q=fract(u)-.5; float w=ch<.5?1.-abs(q.x)*1.7:1.-abs(q.y)*1.7; c=mix(vec3(.34,.19,.06),vec3(.92,.69,.33),clamp(w,0.,1.)*(.75+.4*a)); n=normalize(n+(ch<.5?vec3(q.x,0.,0.):vec3(0.,q.y,0.))*.9); k=.4; g=30.; }
  else if(m<30.5){ c=mix(vec3(.45,.03,.03),vec3(.78,.12,.07),a+.1); g=60.; k=.9; }
  else if(m<31.5){ c=mix(vec3(.10,.28,.09),vec3(.42,.66,.22),a+.1); k=.3; }
  else { c=vec3(.05,.045,.045)+a*.05; g=50.; k=.7; }
}
vec3 env(vec3 r){ float t=r.y*.5+.5; vec3 c=mix(vec3(.16,.10,.06),vec3(.72,.70,.66),smoothstep(.2,1.,t)); c+=vec3(1.5,1.15,.75)*smoothstep(.80,.97,dot(r,normalize(vec3(-.55,.65,.52)))); c+=vec3(.30,.75,.72)*smoothstep(.62,.95,dot(r,normalize(vec3(.9,.15,-.25)))); return c; }
void main(){
  vec2 u=(v*res+jit)/res*2.-1.; float ya=cam.x, pi=cam.y, di=cam.z, fo=cam.w;
  vec3 f=normalize(vec3(-sin(ya)*cos(pi),-sin(pi),-cos(ya)*cos(pi))), rt=normalize(cross(f,vec3(0,1,0))), up=cross(rt,f), ro=look-f*di, rd=normalize(f*fo+rt*u.x+up*u.y);
  float t=di-2.2; vec2 h=vec2(1.,0.); bool hit=false; for(int i=0;i<170;i++){ h=map(ro+rd*t); if(h.x<.0009){ hit=true; break; } t+=h.x*.72; if(t>di+2.6) break; }
  if(!hit){ gl_FragColor=vec4(0.); return; }
  vec3 p=ro+rd*t, n=nor(p), c; float g,k,mt; surf(h.y,p,n,c,g,k,mt); c=c*c;
  vec3 kl=normalize(vec3(-.55,.85,.62)), rl=normalize(vec3(.95,.25,-.45)); float ao=occ(p,n), s=shd(p+n*.006,kl), d=max(dot(n,kl),0.), wrap=max(dot(n,kl)*.6+.4,0.);
  vec3 q=reflect(rd,n), li=vec3(3.0,2.45,1.75)*(d*s*.85+wrap*.16)+vec3(.46,.50,.62)*(.5+.5*n.y)*ao*.75+vec3(.62,.36,.20)*(.5-.5*n.y)*ao*.45+vec3(.35,1.05,1.0)*pow(max(dot(n,rl),0.),1.5)*.65*ao;
  vec3 o=c*li*(1.-mt*.72)*mix(.45,1.,ao); vec3 hv=normalize(kl-rd); float fr=pow(1.-max(dot(n,-rd),0.),4.);
  o+=vec3(1.,.90,.72)*pow(max(dot(n,hv),0.),g)*k*s*1.5; o+=env(q)*mix(vec3(.05),c*1.6+.02,mt)*(mt*1.05+.12*k+fr*.35)*mix(.35,1.,ao);
  o=o*1.02; o=(o*(2.51*o+.03))/(o*(2.43*o+.59)+.14); o=pow(clamp(o,0.,1.),vec3(1./2.2)); gl_FragColor=vec4(o,1.);
}`;
const DEF = { P1: 'vec2 P1(vec3 p){ return p.xy; }', P1z: 'float P1z(vec3 p){ return p.z; }', TW: 'float TW(vec3 p){ return p.x*60.+p.y*60.; }', UVC: 'vec2 UVC(vec3 p){ return vec2(atan(p.x,p.z)*.6,p.y); }', RR: '#define RR .2' };
const O = {};
// logs: axis z; the end faces show the rings
O.wood = { cam: [0.62, 0.36, 6, 4.6], look: [0, -0.02, 0], P1: 'vec2 lc(int i){ return i==0?vec2(-.47,-.42):i==1?vec2(0.,-.42):i==2?vec2(.47,-.42):i==3?vec2(-.235,-.01):i==4?vec2(.235,-.01):vec2(0.,.40); } vec2 P1(vec3 p){ vec2 b=vec2(9.); for(int i=0;i<6;i++){ vec2 q=p.xy-lc(i); if(length(q)<length(b)) b=q; } return b; }', RR: '#define RR .235',
  map: `vec2 map(vec3 p){ vec2 r=vec2(9.,0.); for(int i=0;i<6;i++){ vec3 q=p-vec3(lc(i),float(i)*.045-.1); float w=.012*sin(atan(q.y,q.x)*11.+q.z*3.)+.018*(ns(q*7.+float(i)*5.)-.5); float d=cy(q,.86-.05*mod(float(i),2.),.232+w,.015); float m=abs(q.z)>.83-.05*mod(float(i),2.)&&length(q.xy)<.205?2.:1.; r=U(r,d*.8,m); }
   for(int j=0;j<2;j++){ vec3 q=p; q.z-=(j==0?-.42:.42); float ax=abs(q.x); vec2 a=vec2(.48,-.42), b=vec2(0.,.42); vec2 e=b-a, w=vec2(ax,q.y)-a; float o=length(w-e*clamp(dot(w,e)/dot(e,e),0.,1.)); float base=max(abs(q.y+.42),ax-.48); base=length(vec2(max(ax-.48,0.),q.y+.42)); float tr=abs(min(o,base)-.245); r=U(r,length(vec2(tr,q.z))-.034,3.); } return r; }` };
O.ore = { cam: [0.5, 0.42, 6, 4.4], look: [0, -0.06, 0],
  map: `float rock(vec3 p, float r, float s){ float d=length(p)-r*1.06; for(int i=0;i<13;i++){ float a=float(i)*2.399+s, y=1.-2.*(float(i)+.5)/13.; vec3 n=normalize(vec3(cos(a)*sqrt(1.-y*y),y,sin(a)*sqrt(1.-y*y))); d=max(d,dot(p,n)-r*(.80+.16*fract(sin(float(i)*7.3+s)*43.7))); } return d+.02*(fb(p*9.)-.5); }
  vec2 map(vec3 p){ vec2 r=vec2(rock(p-vec3(-.12,.06,-.10),.62,1.),6.); r=U(r,rock(p-vec3(.56,-.26,.20),.36,3.),6.); r=U(r,rock(p-vec3(-.55,-.33,.42),.30,5.),6.); r=U(r,rock(p-vec3(.10,-.42,.62),.22,8.),6.); r=U(r,rock(p-vec3(.24,.50,-.02),.25,11.),6.); return vec2(r.x*.8,r.y); }` };
O.hide = { cam: [0.22, 0.16, 6, 4.2], look: [0, 0.0, 0],
  map: `float pelt(vec2 p){ p.x=abs(p.x); float d=length(p/vec2(.50,.66))-1.; d*=.50; d=sm(d,length(p-vec2(0.,.70))-.17,.16); vec2 a=vec2(.36,.40),b=vec2(.76,.70); vec2 q=p-a,e=b-a; float h=clamp(dot(q,e)/dot(e,e),0.,1.); d=sm(d,length(q-e*h)-mix(.16,.085,h),.10); a=vec2(.34,-.44);b=vec2(.70,-.86); q=p-a;e=b-a; h=clamp(dot(q,e)/dot(e,e),0.,1.); d=sm(d,length(q-e*h)-mix(.18,.080,h),.10); d=sm(d,length(p-vec2(0.,-.80))-.055,.12); return d; }
  vec2 map(vec3 p){ vec2 r=vec2(9.,0.); for(int i=0;i<2;i++){ vec3 q=p; if(i==1){ q-=vec3(.10,-.04,-.20); q.xy*=R(-.22); } float e=pelt(q.xy)+.012*sin(atan(q.y,q.x)*31.)+.014*(ns(q*22.)-.5); float z=q.z+.10*q.x*q.x-.05*sin(q.x*7.+q.y*3.)-.03*sin(q.y*8.); float d=length(max(vec2(e,abs(z)-.022),0.))+min(max(e,abs(z)-.022),0.)-.022; float in1=smoothstep(-.055,-.085,e); r=U(r,d*.62,in1>.5&&z>0.?8.:9.); }
   vec3 k=p-vec3(.30,-.62,.33); k.xz*=R(.95); k.yz*=R(.06); r=U(r,cy(k,.52,.215+.010*sin(atan(k.y,k.x)*5.),.03),8.); vec3 e=k; e.z=abs(e.z); float l=length(k.xy), a=atan(k.y,k.x); r=U(r,max(max(abs(mod(l-a*.0085,.0534)-.0267)-.012,l-.20),e.z-.535)*.7,9.); r=U(r,length(vec2(l-.228,e.z-.26))-.024,3.); return r; }` };
O.rattan = { cam: [0.35, 0.62, 6, 4.5], look: [0, -0.02, 0], TW: 'float TW(vec3 p){ return atan(p.x,p.z)*70.; }',
  map: `vec2 map(vec3 p){ p.yz*=R(-.25); vec2 r=vec2(9.,0.); float a=atan(p.x,p.z), l=length(p.xz); for(int i=0;i<9;i++){ float f=float(i), an=a*2.+f*.698; float rr=.60+.135*cos(an), y=.135*sin(an)+.012*sin(a*9.+f*2.); r=U(r,length(vec2(l-rr,p.y-y))-.052,10.); }
   for(int j=0;j<3;j++){ float b=float(j)*2.094+.5; vec3 q=p; q.xz*=R(b); q.z-=.60; float t=abs(length(q.zy)-.205)-.016; r=U(r,max(t,abs(q.x)-.075)*.8,3.); }
   r=U(r,bez(p,vec3(.52,.10,.38),vec3(.95,.22,.72),vec3(.98,.55,.30),.042,.030),10.); r=U(r,bez(p,vec3(-.60,.10,.10),vec3(-1.02,.28,.30),vec3(-.90,.62,.45),.040,.028),10.); return vec2(r.x*.62,r.y); }` };
O.bar = { cam: [0.60, 0.44, 6, 4.5], look: [0, -0.06, 0],
  map: `float ing(vec3 p){ float t=(p.y+.17)/.34; vec3 b=vec3(.225-.055*t,.17,.62-.07*t); float d=bx(p,b,.035); float e=bx(p-vec3(0.,.185,0.),vec3(.10,.045,.40),.03); d=max(d,-e); return d*.9+.006*(fb(p*14.)-.5); }
  vec2 map(vec3 p){ vec2 r=vec2(9.,0.); r=U(r,ing(p-vec3(-.50,-.46,0.)),5.); r=U(r,ing(p-vec3(0.,-.46,.04)),5.); r=U(r,ing(p-vec3(.50,-.46,-.02)),5.); r=U(r,ing(p-vec3(-.25,-.115,.02)),5.); r=U(r,ing(p-vec3(.25,-.115,-.03)),5.); vec3 q=p-vec3(.0,.235,.02); q.xz*=R(.30); r=U(r,ing(q),5.); float ss=length(max(abs(vec2(q.x,q.z))-vec2(.05,.05),0.))-.02; r=U(r,max(ss,abs(q.y-.145)-.014),4.); return r; }` };
O.shaft = { cam: [0.0, 0.10, 6, 4.3], look: [0, 0, 0], P1: 'vec2 P1(vec3 p){ p.xy*=R(.85); return p.xz; }', P1z: 'float P1z(vec3 p){ p.xy*=R(.85); return p.y; }',
  map: `vec2 map(vec3 p){ p.xy*=R(.85); p.xz*=R(.3); vec2 r=vec2(9.,0.); for(int i=0;i<12;i++){ float f=float(i), a=f*2.399, l=.062*sqrt(f+.3)*1.25; vec3 q=p-vec3(cos(a)*l,.05*sin(f*4.1),sin(a)*l); q.xy*=R(.02*sin(f*3.)); float d=cyy(q,1.08,.052,.010); r=U(r,d,abs(q.y)>1.06?2.:11.); }
   for(int j=0;j<2;j++){ float y=j==0?-.42:.46; for(int k=0;k<4;k++){ float a=atan(p.x,p.z); r=U(r,length(vec2(length(p.xz)-.292,p.y-y-(float(k)-1.5)*.052-.01*sin(a+float(k))))-.030,3.); } }
   vec3 q=p-vec3(.02,.46,.33); r=U(r,sp(q,.07),3.); r=U(r,cone(p,vec3(.02,.44,.35),vec3(.20,.02,.42),.030,.075),13.); r=U(r,cone(p,vec3(.0,.44,.35),vec3(-.16,.06,.44),.030,.070),13.); return r; }` };
O.tip = { cam: [0.0, 0.05, 6, 4.3], look: [0, 0.02, 0],
  map: `vec2 head(vec3 p){ vec2 r=vec2(blade(p-vec3(0.,-.02,0.),1.12,.205,.060),12.); r=U(r,cone(p,vec3(0.,.22,0.),vec3(0.,-.46,0.),.030,.074),4.); r=U(r,cyy(p-vec3(0.,-.02,0.),.035,.080,.02),4.); r=U(r,cyy(p-vec3(0.,-.42,0.),.045,.092,.02),4.); r=U(r,cyy(p-vec3(0.,-.20,0.),.02,.078,.015),4.); return r; }
  vec2 map(vec3 p){ vec3 o=vec3(0.,-.72,0.); vec2 r=vec2(9.,0.); vec3 q=p-o; q.z-=.12; q.y-=.38; r=U(r,head(q)); q=p-o; q.xy*=R(.62); q.z+=.10; q.y-=.38; r=U(r,head(q)); q=p-o; q.xy*=R(-.62); q.z+=.10; q.y-=.38; r=U(r,head(q));
   for(int k=0;k<3;k++) r=U(r,length(vec2(length((p-o).xz*vec2(.62,1.))-.17,p.y+.70-float(k)*.055))-.030,3.); return vec2(r.x*.8,r.y); }` };
O.spear = { cam: [0.0, 0.05, 6, 4.1], look: [0, 0, 0], P1: 'vec2 P1(vec3 p){ vec3 a=p, b=p; a.xy*=R(.78); b.xy*=R(-.78); a.z-=.07; b.z+=.07; return abs(a.x)<abs(b.x)?a.xz:b.xz; }', P1z: 'float P1z(vec3 p){ return p.y; }',
  map: `vec2 one(vec3 p){ vec2 r=vec2(cyy(p-vec3(0.,-.30,0.),1.02,.050,.01),14.); r=U(r,blade(p-vec3(0.,.78,0.),.66,.155,.055),12.); r=U(r,cone(p,vec3(0.,.94,0.),vec3(0.,.66,0.),.028,.054),4.); r=U(r,cyy(p-vec3(0.,.66,0.),.03,.066,.02),4.); float a=atan(p.x,p.z); vec3 q=p-vec3(0.,.52,0.); float t=clamp((.10-q.y)/.42,0.,1.); r=U(r,max(length(q.xz)-(.055+.115*sin(t*2.3)+.012*sin(a*9.)),abs(q.y+.11)-.21)*.6,13.); r=U(r,cyy(p-vec3(0.,-.02,0.),.05,.050,.01),3.); r=U(r,cyy(p-vec3(0.,-.42,0.),.05,.050,.01),3.); r=U(r,cone(p,vec3(0.,-1.26,0.),vec3(0.,-1.44,0.),.052,.012),4.); return r; }
  vec2 map(vec3 p){ vec3 a=p, b=p; a.xy*=R(.78); b.xy*=R(-.78); a.z-=.07; b.z+=.07; vec2 r=U(one(a),one(b)); return vec2(r.x*.85,r.y); }` };
O.xbow = { cam: [0.0, 0.28, 6, 4.2], look: [0, 0, 0],
  map: `vec2 map(vec3 p){ p.xy*=R(.70); p.xz*=R(.42); vec2 r=vec2(9.,0.); vec3 q=p-vec3(0.,-.10,0.); float w=.075+.03*smoothstep(-.3,-.8,q.y); float st=bx(q,vec3(w,.98,.085),.03); st=max(st,-bx(q-vec3(0.,.35,.10),vec3(.022,.62,.05),.01)); r=U(r,st,14.); r=U(r,bx(p-vec3(0.,.80,0.),vec3(.095,.075,.105),.02),4.); r=U(r,bx(p-vec3(0.,-1.05,0.),vec3(.115,.045,.10),.02),4.); r=U(r,bx(p-vec3(0.,-.18,.02),vec3(.10,.12,.10),.02),4.); r=U(r,bx(p-vec3(0.,-.16,.15),vec3(.022,.085,.05),.01),4.); r=U(r,bez(p,vec3(0.,-.20,-.08),vec3(0.,-.24,-.26),vec3(0.,-.40,-.24),.024,.020),4.);
   vec3 b=p; b.x=abs(b.x); float d=bez(b,vec3(0.,.80,.04),vec3(.62,.84,.04),vec3(.98,.34,.04),.070,.030); r=U(r,d,b.x>.55&&b.x<.62?4.:b.x<.20?3.:30.); r=U(r,sp(b-vec3(.98,.34,.04),.046),4.); r=U(r,cap(b,vec3(.98,.34,.04),vec3(0.,-.10,.12),.012),17.);
   r=U(r,cyy(p-vec3(0.,.42,.125),.56,.018,.005),11.); r=U(r,blade(p-vec3(0.,.96,.125),.22,.05,.03),12.); return vec2(r.x*.85,r.y); }` };
O.rarmour = { cam: [0.30, 0.10, 6, 4.2], look: [0, 0, 0], UVC: 'vec2 UVC(vec3 p){ vec3 h=p-vec3(.55,-.42,.52); return h.z>-.12&&length(h.xy)<.56?vec2(atan(h.x,h.y)*.40,length(h.xy)*1.25):vec2(atan(p.x+.12,p.z)*.42,p.y); }',
  map: `vec2 map(vec3 p){ vec2 r=vec2(9.,0.); vec3 q=p-vec3(-.12,.10,0.); float t=clamp((q.y+.8)/1.5,0.,1.); vec2 w=vec2(.44+.13*smoothstep(.15,.85,t)+.10*smoothstep(.3,.0,t),.30+.05*sin(t*3.)); w*=1.-.42*smoothstep(.70,1.10,t); float d=(length(q.xz/w)-1.)*w.y; float so=d; d=max(abs(d)-.034,max(q.y-.66,-(q.y+.78))); vec3 a=q; a.x=abs(a.x); float arm=el(a-vec3(.62,.34,0.),vec3(.26,.30,.34)); float neck=el(q-vec3(0.,.72,.10),vec3(.25,.30,.42)); r=U(r,max(max(d,-arm),-neck)*.6,29.); r=U(r,max(length(vec2(so,arm))-.030,q.y-.66)*.7,3.); r=U(r,max(length(vec2(so,neck))-.030,q.y-.68)*.7,3.);
   r=U(r,bx(a-vec3(.33,.62,0.),vec3(.11,.05,.20),.04),8.); for(int i=0;i<3;i++){ vec3 e=a-vec3(.50+.05*float(i),.50-.135*float(i),0.); e.xy*=R(.80); r=U(r,bx(e,vec3(.155,.030,.23),.028),29.); r=U(r,length(vec2(e.x-.15,e.y))-.022+step(.23,abs(e.z))*.3,3.); }
   r=U(r,length(vec2(so*.9,q.y+.76))-.040,3.); r=U(r,length(vec2(so*.9,(q.y+.24)*.6))-.040,8.); r=U(r,cy(q-vec3(0.,-.24,w.y+.03),.035,.085,.02),4.);
   vec3 h=p-vec3(.55,-.42,.52); h.yz*=R(-.12); h.xz*=R(-.18); float l=length(h.xy); float cz=.17*(1.-l*l*4.); float sh=max(abs(h.z-cz)-.024,l-.50); r=U(r,sh*.6,29.); r=U(r,length(vec2(l-.49,h.z))-.036,3.); r=U(r,el(h-vec3(0.,0.,.19),vec3(.12,.12,.07)),4.); return vec2(r.x*.72,r.y); }` };
O.harness = { cam: [1.05, 0.06, 6, 3.9], look: [0.0, 0.05, 0.02],
  map: `float plates(vec3 p, float d, vec2 u){ vec2 g=u*vec2(8.5,7.); g.x+=.5*mod(floor(g.y),2.); vec2 q=fract(g)-.5; return d-.020*smoothstep(.5,.30,length(q*vec2(1.,.8)+vec2(0.,.12))); }
  vec2 map(vec3 p){ vec3 q=p; q.x=abs(q.x); vec2 r=vec2(9.,0.); // the horse looks to +z
   float hd=cone(q,vec3(0.,.46,.06),vec3(0.,.02,.72),.245,.150); hd=sm(hd,el(q-vec3(0.,-.03,.76),vec3(.150,.140,.150)),.10); hd=sm(hd,el(q-vec3(.07,.26,.20),vec3(.15,.23,.26)),.10);
   float nk=cone(q,vec3(0.,.36,-.10),vec3(0.,-.72,-.56),.260,.420); nk=max(nk,-(p.y+.86)); float sk=sm(hd,nk,.12);
   r=U(r,sk,8.); // skin
   float pl=max(hd-.030,-(q.y-.075+q.z*-.02)); pl=max(pl,q.z-.70); pl=max(pl,-(length((q-vec3(.215,.40,.285)).yz)-.070)); r=U(r,pl,12.); r=U(r,length(vec2(hd-.036,length((q-vec3(.215,.40,.285)).yz)-.075))-.016,4.); r=U(r,sp(q-vec3(.165,.40,.285),.062),32.);
   r=U(r,max(length(vec2(hd-.036,q.z-.69))-.022,-(q.y-.05)),4.); r=U(r,max(hd-.052,max(q.x-.035,-(q.y-.18-q.z*.0))),4.); r=U(r,sp(q-vec3(0.,.66,.32),.060),30.);
   float cr=max(plates(p,nk-.045,vec2(atan(p.x,-(p.z+.28))*.62,p.y+p.z*.35)),p.y-.34+p.z*.55); r=U(r,cr,5.); r=U(r,max(length(vec2(nk-.052,p.y+.80))-.030,-1.),3.); r=U(r,length(vec2(nk-.050,p.y-.34+p.z*.55))-.026,4.);
   r=U(r,max(cone(q,vec3(.13,.66,-.06),vec3(.19,.95,-.10),.075,.010),-sp(q-vec3(.17,.80,.03),.06)),8.);
   float a=atan(p.x,p.z+.05); r=U(r,cone(p,vec3(0.,.70,.05),vec3(0.,.86,.02),.045,.030),4.); r=U(r,max(cone(p,vec3(0.,.84,.02),vec3(0.,1.14,-.26),.05,.13),-1.)-.010*sin(p.x*90.),13.); r=U(r,cone(p,vec3(0.,1.10,-.22),vec3(0.,.92,-.46),.125,.03),13.);
   r=U(r,el(q-vec3(.075,.01,.875),vec3(.035,.045,.03)),32.); return vec2(r.x*.66,r.y); }` };
O.elephant = { cam: [0.72, 0.12, 6, 3.95], look: [0.02, -0.02, 0.1], UVC: 'vec2 UVC(vec3 p){ return vec2(p.z,p.y+.3*abs(p.x))*1.15; }',
  map: `vec2 map(vec3 p){ vec3 q=p; q.x=abs(q.x); vec2 r=vec2(9.,0.); // looks to +z
   float b=el(p-vec3(0.,.08,-.22),vec3(.40,.44,.62)); b=sm(b,el(p-vec3(0.,.13,.16),vec3(.33,.38,.36)),.18); float hd=el(p-vec3(0.,.36,.56),vec3(.235,.275,.25)); hd=sm(hd,el(q-vec3(.085,.56,.52),vec3(.13,.10,.14)),.10); b=sm(b,hd,.10);
   b=sm(b,bez(p,vec3(0.,.28,.74),vec3(0.,-.10,.98),vec3(0.,-.40,.86),.125,.070),.10); b=sm(b,bez(p,vec3(0.,-.40,.86),vec3(0.,-.62,.80),vec3(0.,-.54,1.06),.070,.042),.05);
   float lf=cone(q,vec3(.20,-.10,.20),vec3(.20,-.74,.24+.10*sign(p.x)),.150,.112), lb=cone(q,vec3(.21,-.10,-.56),vec3(.21,-.74,-.60-.08*sign(p.x)),.175,.112); b=sm(b,min(lf,lb),.09); b=max(b,-(p.y+.80));
   r=U(r,b,18.); for(int i=0;i<3;i++){ float x=.13+.055*float(i); r=U(r,sp(q-vec3(x,-.775,.335+.10*sign(p.x)-.03*abs(float(i)-1.)),.026),19.); }
   vec3 e=q-vec3(.30,.33,.44); e.xz*=R(-.60); e.x-=.17; float ear=max(el(e,vec3(.27,.31,.060))+.010*sin(e.y*24.),-1.); r=U(r,ear*.8,18.);
   r=U(r,bez(q,vec3(.105,.12,.70),vec3(.17,-.16,.90),vec3(.15,-.06,1.16),.050,.012),19.); r=U(r,length(vec2(length(q-vec3(.125,.0,.78))-.055,dot(q-vec3(.125,.0,.78),normalize(vec3(.2,-.6,.6)))))-.016,4.); r=U(r,sp(q-vec3(.195,.42,.70),.030),32.);
   float bb=el(p-vec3(0.,.08,-.22),vec3(.40,.44,.62)); float cl=max(bb-.035,max(abs(p.z+.20)-.33,-(p.y+.12))); r=U(r,cl,15.); r=U(r,max(length(vec2(bb-.042,min(abs(abs(p.z+.20)-.33),abs(p.y+.12)+step(.34,abs(p.z+.20))*9.)))-.024,-(p.y+.14)),4.);
   for(int i=0;i<5;i++) r=U(r,cone(q,vec3(.415,-.13,-.48+.14*float(i)),vec3(.42,-.24,-.48+.14*float(i)),.014,.030),4.);
   r=U(r,max(hd-.026,max(q.x-.13,-(p.y-.42+abs(p.x)*.9))),15.); r=U(r,sp(p-vec3(0.,.44,.815),.040),4.);
   vec3 h=p-vec3(0.,.68,-.22); float bs=bx(h,vec3(.27,.13,.27),.03); bs=max(bs,-bx(h-vec3(0.,.10,0.),vec3(.235,.14,.235),.02)); r=U(r,bs,30.); r=U(r,length(vec2(bx(h,vec3(.27,.13,.27),.03),abs(h.y)-.11))-.022,4.);
   vec3 pq=vec3(abs(h.x)-.24,h.y-.30,abs(h.z)-.24); r=U(r,cyy(pq,.22,.022,.005),4.); float ro=max(abs(h.x),abs(h.z)); float rf=max(ro-.36+(h.y-.52)*1.35,abs(h.y-.60)-.09); r=U(r,rf*.6,15.); r=U(r,length(vec2(ro-.35,h.y-.51))-.022,4.); r=U(r,sp(h-vec3(0.,.73,0.),.050),4.); return vec2(r.x*.66,r.y); }` };
O.cloth = { cam: [0.62, 0.34, 6, 4.3], look: [0, -0.02, 0], UVC: 'vec2 UVC(vec3 p){ vec2 c=p.y>.02?vec2(0.,.17):p.x<0.?vec2(-.33,-.36):vec2(.33,-.36); vec2 q=p.xy-c; return vec2(atan(q.y,q.x)*.34,p.z); }',
  map: `vec2 map(vec3 p){ vec2 r=vec2(9.,0.); for(int i=0;i<3;i++){ vec3 o=i==0?vec3(-.33,-.36,.02):i==1?vec3(.33,-.36,-.03):vec3(0.,.17,0.); vec3 q=p-o; float a=atan(q.y,q.x); float d=cy(q,.80,.30+.008*sin(a*2.+q.z*3.),.05); r=U(r,d,i==0?16.:i==1?17.:15.); r=U(r,cy(q,.90,.060,.015),14.); vec3 e=q; e.z=abs(e.z)-.92; r=U(r,cy(e,.045,.085,.03),4.); float z=abs(abs(q.z)-.70); r=U(r,length(vec2(length(q.xy)-.302,z))-.016,4.); float sl=abs(mod(length(q.xy)-a*.0085,.052)-.026)-.010; r=U(r,max(max(sl,abs(q.z)-.815),length(q.xy)-.275)*.7,i==0?16.:i==1?17.:15.); }
   vec3 q=p; float sx1=.345+.05*sin(p.y*5.+.6)+.10*smoothstep(-.2,-.62,p.y); float d=max(abs(q.x-sx1)-.016,max(abs(q.z+.02)-.56,max(q.y-.17,-(q.y+.66)))); r=U(r,d*.65,15.); r=U(r,max(length(vec2(q.x-sx1,q.y+.62))-.026,abs(q.z+.02)-.56)*.65,4.); return vec2(r.x*.8,r.y); }` };
O.food = { cam: [0.25, 0.26, 6, 4.2], look: [0.02, -0.06, 0],
  map: `vec2 map(vec3 p){ vec2 r=vec2(9.,0.); vec3 q=p-vec3(-.22,-.02,-.12); float y=q.y; float w=.17+.36*pow(max(sin(clamp((y+.80)/1.24,0.,1.)*PI),0.),.62)*(1.+.25*y); float l=length(q.xz); float d=max(l-w,max(-(y+.72),y-.46))*.62; r=U(r,d-.012,21.); r=U(r,(length(vec2(l-.215,y-.46))-.045),21.); r=U(r,el(q-vec3(0.,.53,0.),vec3(.27,.13,.27))+.012*sin(atan(q.x,q.z)*14.),15.); r=U(r,length(vec2(l-.235,y-.44))-.028,4.); r=U(r,max(cy(q-vec3(0.,-.04,w-.02),.05,.21,.02),-1.),17.); r=U(r,length(vec2(length(q.xy-vec2(0.,-.04))-.21,q.z-w-.012))-.018,3.);
   vec3 g=q-vec3(0.,-.04,w+.03); float ch=min(bx(g,vec3(.10,.016,.012),.005),min(bx(g-vec3(0.,.075,0.),vec3(.075,.014,.012),.005),min(bx(g+vec3(0.,.075,0.),vec3(.12,.016,.012),.005),bx(g,vec3(.016,.10,.012),.005)))); r=U(r,ch,32.);
   vec3 b=p-vec3(.42,-.58,.34); float bl=length(b.xz); float bw=max(abs(length(vec3(b.x,b.y-.20,b.z))-.40)-.022,b.y-.08); bw=max(bw,-(b.y+.17)); r=U(r,bw,30.); r=U(r,length(vec2(bl-.385,b.y-.08))-.026,4.);
   r=U(r,sp(b-vec3(-.15,.09,.12),.155),22.); r=U(r,sp(b-vec3(.17,.09,.10),.150),22.); r=U(r,sp(b-vec3(.02,.10,-.17),.155),22.); r=U(r,sp(b-vec3(.02,.30,.03),.150),22.); vec3 lf=b-vec3(.07,.47,.05); lf.xy*=R(-.7); r=U(r,el(lf,vec3(.13,.014,.055)),31.); r=U(r,cap(b,vec3(.02,.43,.03),vec3(.0,.50,.03),.012),14.); return vec2(r.x*.8,r.y); }` };
O.metal = { cam: [0.35, 0.22, 6, 4.3], look: [0, 0.0, 0],
  map: `vec2 map(vec3 p){ vec2 r=vec2(9.,0.); float l=length(p.xz), a=atan(p.x,p.z); vec3 q=p-vec3(0.,.02,0.); float o=length(q*vec3(1.,1.08,1.))-.60; float d=max(max(o,-(o+.05)),q.y-.22); vec2 g=vec2(mod(a*1.909+.5,1.)-.5,(q.y+.02)*4.2); float be=smoothstep(.06,.0,abs(max(abs(g.x)*1.1,abs(g.y))-.36))+smoothstep(.05,.0,abs(max(abs(g.x-.10)*1.4,abs(g.y))-.20))+smoothstep(.09,.04,length(vec2(abs(g.x)-.17,g.y))); d-=.020*clamp(be,0.,1.)*step(abs(q.y+.02),.11); r=U(r,d*.75,4.); r=U(r,length(vec2(l-.60,p.y-.26))-.050,4.); r=U(r,length(vec2(l-.60,p.y+.13))-.020,4.);
   for(int i=0;i<3;i++){ vec3 e=p; e.xz*=R(float(i)*2.0944+.35); float dl=cone(e,vec3(0.,-.30,.36),vec3(0.,-.86,.46),.135,.078); dl=min(dl,el(e-vec3(0.,-.36,.44),vec3(.15,.13,.12))); dl=min(dl,cyy(e-vec3(0.,-.86,.46),.035,.105,.02)); r=U(r,dl,4.); r=U(r,sp(vec3(abs(e.x)-.06,e.y+.34,e.z-.555),.026),7.); }
   vec3 h=p; h.xz*=R(.35); h.x=abs(h.x)-.57; float hh=max(abs(length(max(abs(vec2(h.z,h.y-.46))-vec2(.09,.13),0.))-.05)-.034,abs(h.x)-.045); r=U(r,hh*.8,4.); return vec2(r.x*.75,r.y); }` };
O.spice = { cam: [0.15, 0.52, 6, 4.1], look: [0, -0.10, 0],
  map: `vec2 sack(vec3 p, float s, float m){ p/=s; float a=atan(p.x,p.z), l=length(p.xz); float w=.42+.018*sin(a*7.)+.02*sin(a*3.+p.y*8.); float d=max(l-w*(1.-.55*pow(abs(p.y+.05)/.5,3.5)*step(p.y,-.05)),max(-(p.y+.44),p.y-.24))*.8; d=max(d,-(length(vec3(p.x,(p.y-.30)*1.2,p.z))-.36)); vec2 r=vec2(d-.01,23.); r=U(r,length(vec2(l-.40,p.y-.24-.02*sin(a*5.)))-.068-.010*sin(a*17.),23.); float h=.50-l*.80; r=U(r,max(max((p.y-h)*.62,l-.37),-(p.y-.02))+.012*(ns(p*40.)-.5),m); return vec2(r.x*s,r.y); }
  vec2 map(vec3 p){ vec2 r=vec2(9.,0.); r=U(r,sack(p-vec3(-.42,-.22,.12),1.,24.)); r=U(r,sack(p-vec3(.44,-.22,.10),1.,25.)); r=U(r,sack(p-vec3(.0,.02,-.52),1.12,26.)); for(int i=0;i<6;i++){ float f=float(i); vec3 q=p-vec3(-.02+.045*sin(f*2.),-.60+.055*mod(f,2.)+.045*step(3.5,f),.66+.075*(mod(f,3.)-1.)); q.xz*=R(1.35+.10*sin(f*5.)); float t=length(q.xy); r=U(r,max(cy(q,.36,.042,.01),-cy(q,.5,.020,.005)),26.); } vec3 k=p-vec3(-.01,-.47,.67); k.xz*=R(1.4); r=U(r,length(vec2(length(k.xy*vec2(1.,.75))-.115,k.z))-.022,3.);
   vec3 s=p-vec3(.50,-.56,.66); for(int i=0;i<8;i++){ vec3 e=s; e.xz*=R(float(i)*.7854); r=U(r,el(e-vec3(0.,0.,.11),vec3(.036,.032,.10)),14.); } r=U(r,sp(s,.045),26.); return vec2(r.x*.75,r.y); }` };
O.ware = { cam: [0.2, 0.22, 6, 4.2], look: [0, -0.02, 0],
  map: `vec2 map(vec3 p){ vec2 r=vec2(9.,0.); vec3 q=p-vec3(-.18,.02,-.08); float y=q.y, l=length(q.xz), a=atan(q.x,q.z); float w=y<.18?.155+.285*sqrt(max(sin(clamp((y+.84)/1.12,0.,1.)*PI*.86+.18),0.)):.0; w=mix(.20+.25*sin(clamp((y+.80)/1.10,0.,1.)*2.75+.10),.135+.09*smoothstep(.46,.82,y),smoothstep(.10,.38,y)); float d=max(l-w,max(-(y+.78),y-.80))*.62-.010; d+=.008*smoothstep(.02,.0,abs(y+.02+.05*sin(a*8.)))-.010*smoothstep(.03,.0,abs(y-.12))-.010*smoothstep(.03,.0,abs(y+.22)); r=U(r,max(d,-(max(l-w+.035,-(y-.60)))),20.); r=U(r,length(vec2(l-.235,y-.80))-.026,20.); r=U(r,length(vec2(l-.235,y-.815))-.012,4.); vec3 h=q; h.x=abs(h.x); r=U(r,bez(h,vec3(.17,.62,0.),vec3(.44,.64,0.),vec3(.33,.20,0.),.030,.034),20.); r=U(r,length(vec2(l-.215,y+.77))-.030,4.);
   vec3 b=p-vec3(.46,-.60,.34); float bl=length(b.xz); r=U(r,cyy(b,.17,.33,.05),32.); r=U(r,length(vec2(bl-.335,b.y-.02))-.018,4.); r=U(r,el(b-vec3(0.,.17,0.),vec3(.31,.10,.31)),30.); r=U(r,length(vec2(bl-.20,b.y-.245))-.012,4.); r=U(r,sp(b-vec3(0.,.30,0.),.055),4.); r=U(r,length(vec2(bl-.33,b.y+.15))-.022,30.); return vec2(r.x*.8,r.y); }` };
O.camp = { cam: [0.45, 0.24, 6, 4.1], look: [0, -0.02, 0], P1: 'vec2 P1(vec3 p){ return p.xz-vec2(0.,0.); }', P1z: 'float P1z(vec3 p){ return p.y; }', RR: '#define RR .47',
  map: `float rock(vec3 p, float r, float s){ float d=length(p)-r*1.06; for(int i=0;i<13;i++){ float a=float(i)*2.399+s, y=1.-2.*(float(i)+.5)/13.; vec3 n=normalize(vec3(cos(a)*sqrt(1.-y*y),y,sin(a)*sqrt(1.-y*y))); d=max(d,dot(p,n)-r*(.80+.16*fract(sin(float(i)*7.3+s)*43.7))); } return d; }
  vec2 map(vec3 p){ vec2 r=vec2(9.,0.); float a=atan(p.x,p.z), l=length(p.xz); float w=.47+.022*sin(a*9.)+.05*smoothstep(-.35,-.75,p.y)*(1.+.8*sin(a*5.)); float st=max(l-w,max(-(p.y+.74),p.y+.22))*.8; r=U(r,st,p.y>-.235&&l<.43?2.:1.);
   vec3 q=p-vec3(-.06,-.26,.02); q.xy*=R(.62); r=U(r,cone(q,vec3(0.,.0,0.),vec3(0.,1.20,0.),.036,.044),14.); vec3 x=q-vec3(-.02,.06,0.); float bl=max(max(abs(x.z)-.055*(1.-smoothstep(.0,.34,-x.x)*.85),abs(x.y-.0)-(.115+.14*smoothstep(.0,-.34,x.x))),max(x.x-.10,-x.x-.34)); r=U(r,bl*.75,x.x<-.20?12.:5.); r=U(r,bx(q-vec3(0.,.34,0.),vec3(.05,.03,.05),.02),3.);
   vec3 k=p-vec3(.40,-.02,.42); k.xy*=R(-.42); k.xz*=R(.15); r=U(r,cone(k,vec3(0.,-.70,0.),vec3(0.,.62,0.),.040,.034),14.); vec3 c=k-vec3(0.,.56,0.); float pk=min(bez(c,vec3(0.,.02,0.),vec3(.30,.05,0.),vec3(.54,-.15,0.),.060,.010),bez(c,vec3(0.,.02,0.),vec3(-.30,.05,0.),vec3(-.54,-.15,0.),.060,.010)); r=U(r,pk,12.); r=U(r,bx(c-vec3(0.,.02,0.),vec3(.075,.075,.065),.02),4.);
   r=U(r,rock(p-vec3(-.55,-.58,.34),.24,2.),6.); r=U(r,rock(p-vec3(-.22,-.64,.58),.17,6.),6.); r=U(r,rock(p-vec3(.66,-.62,.10),.18,9.),6.); return vec2(r.x*.75,r.y); }` };
O.ship = { cam: [0.62, 0.16, 6, 4.0], look: [0, 0.04, 0],
  map: `vec2 sail(vec3 p, float w, float h){ float b=.10*cos(p.y/h*1.5)*(1.-p.z*p.z/(w*w)*.6); vec3 q=p-vec3(b,0.,0.); float e=w*(1.-.20*(p.y/h*.5+.5))-.03*cos(p.y*13.); float d=max(abs(q.x)-.012,max(abs(q.z)-e,abs(p.y)-h)); vec2 r=vec2(d*.7,27.); float y=mod(p.y+h,h*.40)-h*.20; r=U(r,max(max(length(vec2(q.x-.014,y))-.017,abs(q.z)-e-.03),abs(p.y)-h)*.6,14.); return r; }
  vec2 map(vec3 p){ vec2 r=vec2(9.,0.); vec3 q=p-vec3(0.,-.42,0.); float z=q.z, sh=.10*z*z*1.2+.05; float hw=.30*sqrt(max(1.-pow(abs(z)/1.02,3.),0.01)); float y=q.y-sh; float d=max(max(abs(q.x)-hw*(.60+.40*smoothstep(-.32,.10,y)),y-.12),-(y+.34)); d=max(d,abs(z)-.98)*.62; r=U(r,d+.004*sin(y*70.),14.); r=U(r,max(length(vec2(abs(q.x)-hw,y-.12))-.030,abs(z)-.98)*.7,4.); r=U(r,max(length(vec2(abs(q.x)-hw*.96,y+.02))-.018,abs(z)-.98)*.7,30.);
   r=U(r,bx(q-vec3(0.,.30,-.66),vec3(.20,.12,.22),.02),30.); float ro=max(abs(q.x),abs(q.z+.66)-.03); r=U(r,max(ro-.33+(q.y-.42)*1.3,abs(q.y-.48)-.07)*.6,15.); r=U(r,length(vec2(ro-.31,q.y-.42))-.018,4.);
   r=U(r,cyy(p-vec3(0.,.30,.06),.74,.026,.01),14.); r=U(r,cyy(p-vec3(0.,.12,.66),.54,.022,.01),14.); vec3 s=p-vec3(.03,.42,.06); s.xz*=R(1.05); r=U(r,sail(s,.52,.46)); s=p-vec3(.03,.20,.68); s.xz*=R(1.05); r=U(r,sail(s,.33,.34)); vec3 f=p-vec3(0.,.98,-.04); r=U(r,max(abs(f.x-.02*sin(f.z*16.))-.010,max(abs(f.z)-.13,abs(f.y)-.055))*.7,13.); r=U(r,sp(p-vec3(0.,1.06,.06),.038),4.);
   float wv=.030*sin(p.x*9.+p.z*4.)+.024*sin(p.z*11.-p.x*3.)+.03*fb(p*6.); float se=max(p.y+.62-wv,-(p.y+.78)); se=max(se,length(p.xz/vec2(.82,1.16))-1.+.08*sin(atan(p.x,p.z)*7.)); r=U(r,se*.6,28.); return vec2(r.x*.75,r.y); }` };
module.exports = Object.keys(O);
if (require.main === module) (async () => {
  const out = process.argv[2], only = process.argv[3] ? process.argv[3].split(',') : Object.keys(O), RES = +process.env.RES || 512, AA = +process.env.AA || 3; fs.mkdirSync(out, { recursive: true });
  const { chromium } = require('playwright'), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), pg = await b.newPage();
  for (const k of only) {
    const o = O[k], fsrc = LIB + ['RR', 'P1', 'P1z', 'TW', 'UVC'].map(n => o[n] || DEF[n]).join('\n') + '\n' + o.map + '\n' + SHADE, t0 = Date.now();
    const r = await pg.evaluate(([fsrc, cam, look, RES, AA]) => {
      const c = document.createElement('canvas'); c.width = c.height = RES; const g = c.getContext('webgl', { preserveDrawingBuffer: true, alpha: true, premultipliedAlpha: true, antialias: false }), sh = (t, s) => { const q = g.createShader(t); g.shaderSource(q, s); g.compileShader(q); if (!g.getShaderParameter(q, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(q)); return q; };
      const p = g.createProgram(); g.attachShader(p, sh(g.VERTEX_SHADER, 'attribute vec2 a; varying vec2 v; void main(){ v=a*.5+.5; gl_Position=vec4(a,0.,1.); }')); g.attachShader(p, sh(g.FRAGMENT_SHADER, fsrc)); g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p)); g.useProgram(p);
      g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
      const u = n => g.getUniformLocation(p, n), acc = new Float32Array(RES * RES * 4), buf = new Uint8Array(RES * RES * 4); g.uniform1f(u('res'), RES); g.uniform4f(u('cam'), ...cam); g.uniform3f(u('look'), ...look); g.viewport(0, 0, RES, RES); g.enable(g.SCISSOR_TEST);
      for (let j = 0; j < AA; j++) { g.uniform2f(u('jit'), ((j * 0.618) % 1) - 0.5, (j + 0.5) / AA - 0.5); for (let y = 0; y < RES; y += 64) { g.scissor(0, y, RES, 64); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); g.drawArrays(g.TRIANGLES, 0, 3); g.finish(); } g.readPixels(0, 0, RES, RES, g.RGBA, g.UNSIGNED_BYTE, buf); for (let i = 0; i < buf.length; i++) acc[i] += buf[i]; }
      const c2 = document.createElement('canvas'); c2.width = c2.height = RES; const x = c2.getContext('2d'), im = x.createImageData(RES, RES); for (let y = 0; y < RES; y++) for (let i = 0; i < RES; i++) { const s = ((RES - 1 - y) * RES + i) * 4, d = (y * RES + i) * 4, a = acc[s + 3]; if (a > 0) for (let q = 0; q < 3; q++) im.data[d + q] = acc[s + q] * 255 / a; im.data[d + 3] = a / AA; } x.putImageData(im, 0, 0); return c2.toDataURL();
    }, [fsrc, o.cam, o.look, RES, AA]).catch(e => { console.log(k, 'FAILED', String(e.message).slice(0, 500)); return null; });
    if (r) { fs.writeFileSync(path.join(out, k + '.png'), Buffer.from(r.split(',')[1], 'base64')); console.log(k, Date.now() - t0, 'ms'); }
  }
  await b.close();
})();
