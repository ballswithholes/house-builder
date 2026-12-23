'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 画中的城（SG.PaintCity）—— 只管画，界面在 js/paint-city-view.js

   一座城三幅画（邑、县城、都会）× 四季；十处建筑各有轮廓：指着就从边上亮起来，升阶时先搭竹架，再由墨线长出、染上颜色；
   整城升格时墨与火从城中向外换成下一幅。街上的行人车马、操练的兵、田里的农人、打铁的匠、城上的巡哨都是贴在画上的小人，
   一次画完（一张图、一次提交），画布以外不耗三维。

   SG.PaintCity.start() → Promise      建画布（整局只建一次）、载入小人；不支持 WebGL 时拒绝
     .show(stage 1–3, season 0–3, [已长成下一幅的建筑], 哪一套画) → Promise<bool>；画有十二套（SETS）：华夏 c、rome、persia、arab、silk、india、seasia、korea、wa、steppe、north、africa
     .draw(t, dt) · .size(w, h) · .canvas
     .look / .home / .zoom / .pan / .parallax    镜头（1/倍率 与位置一起走：放缩时指着的那一点不动）
     .pick(sx, sy) → 建筑 | null · .spot(x%, y%) → 屏幕 0–1 · .mark(key) · .hover(key)
     .grow(key, 秒, 完) · .rise(秒, 完) · .flash(v)
     .dress({ night, mirror, grade, reveal })
   画稿：art/city/<套><幅>-<季>.js 与 people.js（内嵌的图：file:// 下 WebGL 只能这样取），用到才载入。
   ========================================================================== */
(function () {
  const SG = window.SG;
  if (!SG || typeof document === 'undefined') return;
  const store = {}, files = {};
  const bytes = b64 => { const s = atob(b64), a = new Uint8Array(s.length); for (let i = 0; i < a.length; i++) a[i] = s.charCodeAt(i); return a; };
  function file(name) {
    if (!files[name]) files[name] = new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = 'art/city/' + name + '.js'; s.async = true;
      s.onload = () => ok(true); s.onerror = () => { delete files[name]; no(new Error('art/city/' + name)); };
      document.head.appendChild(s);
    });
    return files[name];
  }

  const KEY = ['farm', 'trade', 'recruit', 'train', 'appoint', 'search', 'attack', 'build', 'smith', 'houses'],
    N = 10;
  // 十处建筑在画上的轮廓（百分比）：邑、县城、都会三幅
  const POLY = {farm:[[[[0,44],[16,47],[30,52],[47,62],[48,67],[0,79]]],[[[0,42],[18,46],[26,52],[37,61],[24,67],[12,70],[0,62]]],[[[0,42],[18,46],[30,55],[37,60],[24,67],[10,68],[0,60]]]],trade:[[[[58,58],[75,59],[96,64],[97,74],[86,75],[68,71],[58,67]]],[[[64,60],[76,57],[90,62],[100,70],[100,82],[88,78],[74,70],[64,66]]],[[[62,62],[76,59],[92,62],[100,70],[100,82],[88,79],[72,70],[62,67]]]],recruit:[[[[43,80],[58,73],[66,78],[68,90],[58,96],[43,88]]],[[[38,76],[48,68],[52,66],[72,73],[91,80],[93,92],[76,92],[62,84],[39,80]]],[[[37,73],[46,70],[50,65],[70,70],[90,80],[91,94],[80,92],[40,83]]]],train:[[[[69,77],[97,80],[98,92],[80,95],[69,90]]],[[[9,73],[24,67],[38,68],[40,75],[30,83],[10,77]]],[[[9,71],[24,66],[37,70],[37,76],[30,83],[10,77]]]],appoint:[[[[54,17],[57,8],[67,7],[71,17],[66,19],[54,19]]],[[[50,20],[54,11],[58,7],[66,7],[70,12],[74,19],[66,21]]],[[[46,18],[52,8],[58,2],[70,3],[76,12],[79,17],[70,18],[56,18],[48,20]]]],search:[[[[21,31],[21,17],[28,17],[28,31]]],[[[20,26],[22,15],[25,12],[28,16],[30,26]]],[[[19,27],[21,17],[24,11],[27,17],[30,27]]]],attack:[[[[52,33],[56,28],[72,28],[76,38],[70,40],[69,54],[56,54],[54,40]]],[[[53,32],[57,25],[73,25],[78,37],[72,41],[71,57],[52,57],[52,40]]],[[[50,35],[52,25],[53,20],[70,17],[79,33],[79,41],[73,43],[72,58],[52,58],[50,42]]]],build:[[[[14,30],[26,30],[52,37],[54,51],[44,49],[30,43],[14,35]],[[70,41],[100,45],[100,60],[70,54]]],[[[13,29],[20,25],[52,36],[52,52],[36,47],[13,36]],[[72,41],[100,45],[100,57],[86,58],[72,54]]],[[[13,30],[17,22],[22,26],[35,26],[50,36],[50,53],[36,49],[13,37]],[[73,43],[80,41],[100,43],[100,63],[84,62],[73,58]]]],smith:[[[[29,49],[35,44],[36,42.5],[38.5,42.5],[39,45],[47,48],[53.5,51.5],[53,56],[48,58.5],[40,57],[30,54]]],[[[20,49],[25,46],[27,39],[29,39],[31,42],[41,42.5],[42,40],[43.6,40],[44,45],[48,48],[47.5,55],[44,59.5],[37,59.5],[28,55],[21,52]]],[[[20,49],[23,45],[29,40.5],[31,40.5],[36,43],[43,43.5],[45,43],[46,46],[52,48],[54.5,51.5],[54.5,61],[49,63.5],[43,62.5],[37,61.5],[27,57.5],[21,53]]]],houses:[[[[30,31],[30.5,27],[39,24],[48,26.5],[53,29.5],[53,33],[46,33.5],[38,32]],[[78,31],[79,27],[84,23],[92,23],[100,28],[100,37],[93,35.5],[84,33.5]]],[[[27,29],[28,22],[34,17.5],[47,18],[50,23],[50,31.5],[46,32],[40,30.5],[34,30]],[[74,36],[74,29],[79,20.5],[90,20],[100,26],[100,43],[90,41],[80,38.5]]],[[[27,29],[28,20],[34,16.5],[46,18],[49,24],[48,33],[41,32.5],[34,30]],[[78,37],[77,29],[81,20],[90,14],[100,17],[100,43],[92,42],[84,40]]]]};
  const MARK = {farm:[[17,60],[14,53],[14,53]],trade:[[81,64],[84,63],[85,64]],recruit:[[54,77],[62,71],[60,70]],train:[[91.5,80],[13,70],[13,69]],appoint:[[62.5,15],[62,15],[64,13]],search:[[24.5,24],[25,22],[24,22]],attack:[[62,34],[63,33],[62,33]],build:[[86,49],[88,49],[90,50]],smith:[[41,49],[34,46],[36,47]],houses:[[41,27.5],[41,25],[41,25]]};
  const S1 = [[[61,54],[60,58],[54,62],[50,67],[45,71]],[[45,60.4],[52,60],[57,58],[62,55]],[[56,60],[58,69],[70,73],[84,77],[96,78]],[[2,81],[18,84.5],[34,89.5],[44,93]],[[30,69],[40,70],[52,69]]],
    S2 = [[[61,55],[59,60],[53,62],[45,65],[42,66]],[[46,62.4],[51,62.6],[55,61.6],[59,60.4]],[[54,61],[63,64.5],[72,71],[80,76],[95,86]],[[2,79.5],[18,84],[34,88.5],[50,93.5],[64,98.5]],[[70,61],[74,69],[82,74],[97,81]]],
    PATH = [S1, S2, S2];
  const HEARTH = [[[82,25],[92,37],[50,29]],[[78,26],[91,35],[72,68]],[[88,30],[80,33],[70,69]]];
  const TREE = [[4,83,6,8.5],[15.3,89,3.9,6],[25.8,91,4.6,7],[40,95,6,8],[41.5,64.5,5.4,6.8]];
  const V = `attribute vec2 p;uniform vec4 w;uniform float mir;varying vec2 v,s;
  void main(){s=vec2(p.x*.5+.5,.5-p.y*.5);v=w.xy+(s-.5)*w.zw;gl_Position=vec4(p.x*mir,p.y,0.,1.);}`;
  const F = `precision highp float;varying vec2 v,s;uniform sampler2D A,B,H0,H1,H2,G0,G1,G2;uniform float t,sweep,lift,q,duo,nit,rev;uniform vec3 grade;uniform vec4 g0,g1,g2,h0,h1,h2;uniform vec2 y0[10];
  float hh(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}
  float L(vec2 u){return dot(texture2D(B,u).rgb,vec3(.3,.59,.11));}
  vec3 sketch(vec2 u){vec2 e=vec2(.0011,.0016);float gx=L(u+vec2(e.x,0.))-L(u-vec2(e.x,0.)),gy=L(u+vec2(0.,e.y))-L(u-vec2(0.,e.y)),k=smoothstep(.05,.30,length(vec2(gx,gy))*1.7);float w=smoothstep(.55,.2,L(u))*.35;return mix(vec3(.95,.90,.78)*(.93+.07*n(u*vec2(90.,60.))),vec3(.10,.08,.07),clamp(k+w*n(u*vec2(60.,40.)),0.,1.));}
  // x = how much of the new picture shows, y = how much of it is still an ink drawing, z = the burning edge
  vec3 front(float z){return vec3(smoothstep(-.02,.03,z),1.-smoothstep(.16,.30,z),exp(-pow((z-.22)*15.,2.))+.8*exp(-pow(z*24.,2.)));}
  // bamboo scaffolding, put up piece by piece: poles, rails, planks and braces. x = how solid, y = light on the wood, z = plank
  float bar(float a,float w){return 1.-smoothstep(w,w+.0011,abs(a));}float on(float r,float k){return smoothstep(r*.8,r*.8+.14,k);}
  vec3 wood(vec2 u,float k){vec2 g=vec2(.030,.058),q=u*vec2(1.5,1.)/g;q+=vec2(sin(q.x*1.7)*.22+sin(q.y*1.1+q.x*.4)*.05,sin(q.x*.8+1.)*.10+sin(q.y*2.3)*.1);vec2 I=floor(q),f=q-I,N=floor(q+.5),e=(q-N)*g;vec3 o=vec3(0.);
   float a=hh(vec2(N.x,floor(q.y*.5)+3.)),b=hh(vec2(I.x+11.,N.y)),d=hh(I+vec2(5.,29.)),w=b>.72?.0042:.0013;
   float x=bar(e.x,.0015)*step(.16,a)*on(a,k),y=bar(e.y,w)*step(.26,b)*on(b,k),r=d>.5?f.x-f.y:f.x+f.y-1.,z=bar(r*g.x*.88,.0008)*step(.34,abs(d-.5))*on(abs(d-.5)*2.,k);
   o.x=max(max(x,y),z);o.y=x>y?.55+.45*(1.-abs(e.x)/.0026):y>0.?.6+.4*smoothstep(w,-w,e.y):.6;o.z=y*step(.72,b)*(1.-x);return o;}
  vec3 frame(vec2 u,vec3 c,float k){float sh=wood(u-vec2(.0026,.0052),k).x;vec3 m=wood(u,k);c*=1.-.5*sh;return mix(c,mix(vec3(.74,.55,.27),vec3(.62,.44,.26),m.z)*m.y*(.82+.36*n(u*vec2(420.,160.))),m.x*.97);}
  void main(){vec3 c=texture2D(A,v).rgb;
   float w=smoothstep(.10,.30,min(c.b,c.g)-c.r)*smoothstep(.30,.50,c.g)*smoothstep(.30,.34,v.y)*(1.-smoothstep(.30,.34,v.x));vec2 o=vec2(sin(v.y*170.+t*1.9)+sin(v.x*90.+t*1.2),cos(v.x*150.+t*1.6))*.0011*w;
   vec4 a0=texture2D(H0,v),a1=texture2D(H1,v),a2=texture2D(H2,v);
   o.x+=a0.r*(sin(v.x*46.+v.y*30.-t*2.2)*.6+sin(v.x*120.-t*3.4)*.4)*.0011*(q>2.5?0.:1.);c=texture2D(A,v+o).rgb;
   float hot=0.,sc=0.,rise=dot(a0,h0)+dot(a1,h1)+dot(a2,h2);
   if(duo>.5){vec4 m0=texture2D(G0,v),m1=texture2D(G1,v),m2=texture2D(G2,v);float r=n(v*vec2(34.,24.))*.6+n(v*vec2(110.,80.))*.4;vec3 f=vec3(0.);
    for(int i=0;i<10;i++){float m=i>7?(i==8?m2.r:m2.g):i<4?(i==0?m0.r:i==1?m0.g:i==2?m0.b:m0.a):(i==4?m1.r:i==5?m1.g:i==6?m1.b:m1.a),k=i>7?(i==8?g2.r:g2.g):i<4?(i==0?g0.r:i==1?g0.g:i==2?g0.b:g0.a):(i==4?g1.r:i==5?g1.g:i==6?g1.b:g1.a);
     if(k>0.&&m>.004){float d=(y0[i].y-v.y)/(y0[i].y-y0[i].x);float z=k*1.75-.35-d*.72-r*.28;vec3 e=k>=1.?vec3(1.,0.,0.):front(z);if(k<1.&&i!=0&&i!=3)sc=max(sc,.98*smoothstep(-.36,-.26,z)*(1.-smoothstep(.10,.24,z))*smoothstep(.5,.8,m)*smoothstep(0.,.08,k));e.x*=smoothstep(.12,.62,m);e.z*=smoothstep(.3,.7,m);f=vec3(max(f.x,e.x),max(f.y,e.y*step(.01,e.x)),max(f.z,e.z));}}
    if(sweep>0.){float d=length((v-vec2(.62,.42))*vec2(1.5,1.));float z=sweep*1.75-.1-d-r*.22,ms=max(max(max(m1.r,m1.g),max(m1.b,m1.a)),max(m2.r,m2.g));vec3 e=front(z);sc=smoothstep(-.44,-.32,z)*(1.-smoothstep(.10,.24,z))*smoothstep(.66,.9,ms)*smoothstep(0.,.07,sweep);if(e.x>f.x)f.y=e.y;f=vec3(max(f.x,e.x),min(f.y,max(e.y,1.-e.x)),max(f.z,e.z));}
    if(f.x>0.){vec3 b=texture2D(B,v+o).rgb;if(f.y>0.)b=mix(b,sketch(v),f.y);c=mix(c,b,f.x);}if(sc>.01)c=frame(v,c,sc);hot=f.z;}
   float sp=n(vec2(v.x*230.,v.y*300.)+t*vec2(.9,.3))*n(vec2(v.x*170.,v.y*240.)-t*vec2(.5,.7));c+=w*smoothstep(.5,.74,sp)*vec3(1.,.95,.8)*.5;
   float m=smoothstep(.42,.75,c.r-c.b)*smoothstep(.10,.26,c.r-c.g)*smoothstep(.72,.95,c.r)*smoothstep(.30,.36,v.y);c*=1.+m*.6*(n(v*vec2(90.,64.)+t*vec2(1.7,2.3))-.35);
   float cl=n(v*vec2(3.,4.)+vec2(t*.045,t*.012))*.65+n(v*7.+vec2(t*.07,0.))*.35;c*=mix(1.,mix(.90,1.07,smoothstep(.3,.62,cl)),smoothstep(.18,.32,v.y));
   float any=clamp(dot(h0,vec4(1.))+dot(h1,vec4(1.))+dot(h2,vec4(1.)),0.,1.);rise=clamp(rise,0.,1.);float edge=smoothstep(.16,.42,rise)*(1.-smoothstep(.45,.8,rise));
   c*=1.-any*.10*(1.-smoothstep(.2,.6,rise));c*=1.+.07*smoothstep(.4,.8,rise);c+=edge*vec3(1.,.80,.36)*(duo>.5?.26:.46);
   c+=min(hot,1.)*vec3(1.,.72,.28)*.62;c*=1.+lift;c*=grade;
   if(nit>0.){float g=smoothstep(.74,.95,c.r)*smoothstep(.40,.60,c.g)*smoothstep(.30,.55,c.r-c.b)*smoothstep(.12,.2,v.y);vec3 k=c*vec3(.36,.44,.66)+vec3(.004,.008,.02);c=mix(c,mix(k,c*vec3(1.08,.98,.86),g),nit);}
   float al=1.;if(rev<1.){float z=rev*1.75-.12-length((s-.5)*vec2(1.6,1.))-(n(s*vec2(9.,6.))*.6+n(s*vec2(40.,26.))*.4)*.42;al=smoothstep(0.,.03,z);c=mix(vec3(.05,.045,.04),c,smoothstep(.02,.26,z));}
   gl_FragColor=vec4(c*al,al);}`;
  const SV = `attribute vec4 p;attribute vec2 a;uniform vec4 w;uniform float mir;varying vec2 u,v,f;
  void main(){v=p.xy;u=p.zw/vec2(2048.,1024.);f=a;vec2 s=(p.xy-w.xy)/w.zw;gl_Position=vec4(s.x*2.*mir,-s.y*2.,0.,1.);}`;
  const SF = `precision mediump float;varying vec2 u,v,f;uniform sampler2D A;uniform vec4 oc[5];uniform vec3 tone;uniform float al;
  void main(){vec4 c=texture2D(A,u)*f.x;for(int i=0;i<5;i++){vec2 d=(v-oc[i].xy)/oc[i].zw;if(f.y<oc[i].y+oc[i].w*.75)c*=smoothstep(.86,1.02,length(d));}if(c.a<.01)discard;gl_FragColor=vec4(c.rgb*tone,c.a)*al;}`;
  const RC = {"n0a":[6,6,122,170],"n1a":[136,6,154,170],"n4a":[298,6,167,170],"n5a":[473,6,157,170],"n6a":[638,6,90,170],"n7a":[736,6,182,170],"n0b":[926,6,122,170],"n1b":[1056,6,154,170],"n4b":[1218,6,167,170],"n5b":[1393,6,157,170],"n6b":[1558,6,90,170],"n7b":[1656,6,182,170],"camel":[6,184,226,170],"boat":[240,184,224,170],"kite":[472,184,240,170],"crane0":[720,184,215,170],"cloud5":[943,184,330,150],"n2a":[1281,184,240,147],"n2b":[1529,184,240,147],"cloud2":[6,362,330,147],"fisher":[344,362,240,144],"cloud1":[592,362,330,143],"cart0":[930,362,240,131],"crane1":[1178,362,240,129],"f0":[1426,362,69,128],"f1":[1503,362,63,128],"f2":[1574,362,66,128],"f3":[1648,362,67,128],"f5":[1723,362,62,128],"f6":[1793,362,69,128],"f7":[1870,362,63,128],"f8":[1941,362,66,128],"f9":[6,517,67,128],"f11":[81,517,62,128],"f4":[151,517,90,124],"f10":[249,517,90,124],"n3a":[347,517,240,120],"n3b":[595,517,240,120],"cloud4":[843,517,330,116],"cloud3":[1181,517,330,111],"cloud0":[1519,517,330,86],"silk":[6,650,34,119],"p3":[46,650,53,118,46.0],"k0":[105,650,59,111,27.0],"o0":[170,650,90,108,40.5],"d0":[266,650,70,107,44.0],"i0":[342,650,42,104,17.5],"i1":[390,650,43,104,18.0],"h1":[439,650,69,104,26.0],"i2":[514,650,44,103,19.0],"i4":[564,650,42,103,16.5],"i5":[612,650,49,103,21.5],"r0":[667,650,63,103,31.5],"r3":[736,650,62,103,19.0],"i3":[804,650,44,102,22.0],"g0":[854,650,51,102,20.5],"g1":[911,650,49,102,21.5],"g4":[966,650,49,101,19.5],"g2":[1021,650,51,100,24.0],"g3":[1078,650,52,100,23.5],"g5":[1136,650,50,100,19.5],"b1":[1192,650,81,99,30.0],"a3":[1279,650,81,99,26.0],"d1":[1366,650,70,99,44.5],"d2":[1442,650,70,99,44.0],"w3":[1518,650,66,99,27.0],"k3":[1590,650,59,99,25.0],"s1":[1655,650,81,98,30.0],"h5":[1742,650,59,98,24.5],"w2":[1807,650,59,98,21.5],"k1":[1872,650,59,98,26.5],"o1":[1937,650,104,97,40.5],"w4":[6,775,71,97,35.5],"w5":[83,775,77,97,25.0],"k4":[166,775,61,97,28.0],"k5":[233,775,85,97,41.5],"a0":[324,775,60,96,25.5],"a4":[390,775,79,96,25.5],"k2":[475,775,60,96,25.0],"t0":[541,775,91,96,41.5],"t1":[638,775,92,96,43.5],"a1":[736,775,58,95,27.5],"a5":[800,775,59,95,27.5],"h0":[865,775,82,95,40.0],"c1":[953,775,90,94,44.5],"a2":[1049,775,64,93,25.5],"r2":[1119,775,62,93,30.5],"c0":[1187,775,94,93,46.5],"b0":[1287,775,89,92,28.5],"r1":[1382,775,62,92,26.5],"r4":[1450,775,63,92,30.5],"r5":[1519,775,61,92,27.5],"o2":[1586,775,112,92,55.0],"e1":[1704,775,91,92,44.0],"s0":[1801,775,90,91,29.0],"w0":[1897,775,76,91,26.5],"e0":[6,878,88,91,42.5],"s4":[100,878,82,90,32.0],"b4":[188,878,82,90,32.0],"s2":[276,878,82,87,31.5],"b2":[364,878,81,87,31.0],"p0":[451,878,100,87,35.5],"h2":[557,878,83,87,40.0],"b3":[646,878,96,84,31.0],"p2":[748,878,103,81,46.0],"p4":[857,878,102,79,50.5],"h4":[965,878,70,79,23.5],"w1":[1041,878,75,79,37.0],"b5":[1122,878,107,78,39.5],"p1":[1235,878,134,77,36.0],"s3":[1375,878,97,76,31.0],"s5":[1478,878,107,76,39.0],"h3":[1591,878,80,72,39.5],"p5":[1677,878,93,66,46.0],"pole":[1776,878,8,8],"ember":[1790,878,16,16],"shade":[1812,878,64,24]};
  let gl = null,
    cv = null,
    ready = null,
    nit = 0,
    mir = 1,
    rev = 1,
    grade = [1, 1, 1],
    rate = 4.2,
    P = {},
    tex = {},
    buf,
    sbuf,
    cache = {},
    st = 1,
    q = 0,
    on = false,
    asp = 1.78,
    view = { x: 0.5, y: 0.4, u: 1 },
    goal = { x: 0.5, y: 0.4, u: 1 },
    hov = -1,
    H = new Float32Array(12),
    G = new Float32Array(12),
    grow = [],
    sweep = 0,
    sweepT = null,
    lift = 0,
    win = [0.5, 0.5, 1, 1],
    par = [0, 0, 1];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function prog(a, b) {
    const p = gl.createProgram();
    for (const [t, s] of [
      [gl.VERTEX_SHADER, a],
      [gl.FRAGMENT_SHADER, b]
    ]) {
      const x = gl.createShader(t);
      gl.shaderSource(x, s);
      gl.compileShader(x);
      if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x));
      gl.attachShader(p, x);
    }
    gl.linkProgram(p);
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const n = gl.getActiveUniform(p, i).name;
      u[n.replace('[0]', '')] = gl.getUniformLocation(p, n);
    }
    return { p, u };
  }
  function texture(src, pre, w, h) {
    const x = gl.createTexture();
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, x);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!pre);
    if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    for (const a of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, a, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, pre ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (pre) gl.generateMipmap(gl.TEXTURE_2D);
    return x;
  }
  const bmp = async (n, o) => {
    await file(n);
    const d = store[n],
      b = new Blob([bytes(d.slice(d.indexOf(',') + 1))], { type: 'image/webp' });
    return createImageBitmap(b, o);
  };
  // 哪一套画；没有雪的地方（沙漠、热带）冬天照常下田，热带的夏天是雨季
  let set = 'c';
  const BALMY = { arab: 1, india: 1, seasia: 1, africa: 1 }, MONSOON = { india: 1, seasia: 1, africa: 1 };
  const SETS = ['c', 'rome', 'persia', 'arab', 'silk', 'india', 'seasia', 'korea', 'wa', 'steppe', 'north', 'africa'];
  // 城里的人也换各地的打扮（华夏、三韩、倭用原来的一套）
  const FOLK = { rome: 'rome', persia: 'east', arab: 'east', silk: 'east', india: 'south', seasia: 'south', steppe: 'north', north: 'north', africa: 'africa' }, folk = {};
  const dressed = w => {
    const k = FOLK[w];
    if (!k) return Promise.resolve(tex.S0);
    return folk[k] || (folk[k] = bmp('people-' + k, { premultiplyAlpha: 'premultiply' }).then(b => { const x = texture(b, true); if (b.close) b.close(); return x; }).catch(() => { delete folk[k]; return tex.S0; }));
  };
  const feel = () => (q === 3 && BALMY[set] ? 0 : q);
  const name = (s, q, w) => `${w || set}${s}-${q}`;
  const load = (s, q, w) => {
    const k = name(s, q, w);
    return (
      cache[k] ||
      (cache[k] = bmp(k, { colorSpaceConversion: 'none' })
        .then(b => {
          const x = texture(b);
          b.close();
          return x;
        })
        .catch(e => {
          delete cache[k];
          throw e;
        }))
    );
  };
  // 轮廓做成带软边的遮罩，四处并成一张图
  const MW = 384,
    MH = 256;
  function mask(list) {
    const c = document.createElement('canvas');
    c.width = MW;
    c.height = MH;
    const g = c.getContext('2d', { willReadFrequently: true }),
      out = [0, 0, 0].map(() => new Uint8Array(MW * MH * 4));
    list.forEach((polys, i) => {
      g.fillStyle = '#000';
      g.fillRect(0, 0, MW, MH);
      g.fillStyle = '#fff';
      for (const p of polys) {
        g.beginPath();
        p.forEach(([x, y], j) => g[j ? 'lineTo' : 'moveTo']((x / 100) * MW, (y / 100) * MH));
        g.fill();
      }
      const d = g.getImageData(0, 0, MW, MH).data;
      let a = new Float32Array(MW * MH);
      for (let k = 0; k < a.length; k++) a[k] = d[k * 4];
      for (const r of [4, 3]) {
        const b = new Float32Array(a.length);
        for (let y = 0; y < MH; y++) {
          let s = 0;
          for (let x = -r; x <= r; x++) s += a[y * MW + clamp(x, 0, MW - 1)];
          for (let x = 0; x < MW; x++) {
            b[y * MW + x] = s / (2 * r + 1);
            s += a[y * MW + Math.min(MW - 1, x + r + 1)] - a[y * MW + Math.max(0, x - r)];
          }
        }
        for (let x = 0; x < MW; x++) {
          let s = 0;
          for (let y = -r; y <= r; y++) s += b[clamp(y, 0, MH - 1) * MW + x];
          for (let y = 0; y < MH; y++) {
            a[y * MW + x] = s / (2 * r + 1);
            s += b[Math.min(MH - 1, y + r + 1) * MW + x] - b[Math.max(0, y - r) * MW + x];
          }
        }
      }
      const o = out[i >> 2];
      for (let k = 0; k < a.length; k++) o[k * 4 + (i & 3)] = a[k];
    });
    return out.map(o => texture(o, false, MW, MH));
  }
  const masks = {};
  function outlines(s) {
    if (masks[s]) return masks[s];
    const now = KEY.map(k => POLY[k][s - 1]),
      nx = KEY.map(k => POLY[k][Math.min(2, s)]),
      un = now.map((p, i) => [...p, ...nx[i]]);
    if (s === 1)
      un[2] = un[3] = [
        ...un[2],
        ...un[3],
        [
          [38, 66],
          [98, 74],
          [98, 96],
          [60, 98],
          [38, 86]
        ]
      ];
    if (s === 1)
      un[8] = [
        ...un[8],
        [
          [47, 43],
          [53.8, 43.5],
          [54.4, 58],
          [47, 59]
        ]
      ];
    const y = new Float32Array(N * 2);
    un.forEach((p, i) => {
      const v = p.flat().map(a => a[1] / 100);
      y[i * 2] = Math.min(...v) - 0.03;
      y[i * 2 + 1] = Math.max(...v) + 0.02;
    });
    return (masks[s] = { H: mask(now), G: mask(un), y });
  }
  function start() {
    if (ready) return ready;
    cv = document.createElement('canvas');
    cv.className = 'sg-pc-gl';
    cv.addEventListener('webglcontextlost', e => {
      e.preventDefault();
      gl = null;
      ready = null;
      tex = {};
      for (const k in cache) delete cache[k];
      for (const k in masks) delete masks[k];
    });
    try {
      gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
    } catch (e) {
      gl = null;
    }
    if (!gl) return (ready = Promise.reject(new Error('webgl')));
    try {
      P.a = prog(V, F);
      P.s = prog(SV, SF);
    } catch (e) {
      gl = null;
      return (ready = Promise.reject(e));
    }
    buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    sbuf = gl.createBuffer();
    return (ready = bmp('people', { premultiplyAlpha: 'premultiply' }).then(b => {
      tex.S = tex.S0 = texture(b, true);
      if (b.close) b.close();
      return true;
    }));
  }
  let turn = 0;
  async function show(stage, season, done, who) {
    const my = ++turn, w = who && SETS.includes(who) ? who : 'c';
    await start();
    const a = await load(stage, season, w);
    let b = null;
    if (stage < 3) b = await load(stage + 1, season, w).catch(() => null);
    const who1 = await dressed(w);
    if (my !== turn) return false;
    tex.S = who1;
    st = stage;
    q = season;
    set = w;
    tex.A = a;
    tex.B = b;
    tex.m = outlines(stage);
    G.fill(0);
    for (const k of done || []) {
      G[KEY.indexOf(k)] = 1;
      if (stage === 1 && (k === 'recruit' || k === 'train')) G[2] = G[3] = 1;
    }
    grow = [];
    sweep = 0;
    sweepT = null;
    on = true;
    hov = -1;
    H.fill(0);
    for (const k in cache)
      if (k !== name(stage, season) && k !== name(stage + 1, season)) {
        cache[k].then(
          x => gl.deleteTexture(x),
          () => {}
        );
        delete cache[k];
      }
    return true;
  }
  const FIT = () => {
    const k = Math.min(1, asp / 1.5) * 0.97;
    return [k, (k * 1.5) / asp];
  };
  function frame() {
    const [vw, vh] = FIT(),
      w = vw * view.u,
      h = vh * view.u,
      k = par[2] * 0.012;
    win = [clamp(view.x + par[0] * k, w / 2, 1 - w / 2), clamp(view.y + par[1] * k, h / 2, 1 - h / 2), w, h];
  }
  const spot = (x, y) => {
    const X = (x / 100 - win[0]) / win[2] + 0.5;
    return [mir < 0 ? 1 - X : X, (y / 100 - win[1]) / win[3] + 0.5];
  };
  const inside = (x, y, p) => {
    let c = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
    return c;
  };
  function pick(sx, sy) {
    if (mir < 0) sx = 1 - sx;
    const x = (win[0] + (sx - 0.5) * win[2]) * 100,
      y = (win[1] + (sy - 0.5) * win[3]) * 100;
    for (const k of ['attack', 'appoint', 'search', 'smith', 'train', 'recruit', 'trade', 'farm', 'houses', 'build']) if (POLY[k][st - 1].some(p => inside(x, y, p))) return k;
    return null;
  }
  const smooth = (a, b, v) => {
    v = clamp((v - a) / (b - a), 0, 1);
    return v * v * (3 - 2 * v);
  };
  const MAX = 1100;
  let V6 = new Float32Array(MAX * 36),
    vn = 0;
  // 画一个人：脚在 (x, y)（百分比），h = 身高（画高的百分比）
  function put(x, y, h, n, al = 1, f = 1, sk = 0, foot = y) {
    if (vn >= MAX) return;
    const r = RC[n],
      w = (h * r[2]) / r[3] / 1.5,
      X0 = (x - w / 2) / 100,
      X1 = (x + w / 2) / 100,
      Y1 = y / 100,
      Y0 = (y - h) / 100,
      a = f < 0 ? r[0] + r[2] : r[0],
      b = f < 0 ? r[0] : r[0] + r[2],
      k = sk / 100;
    V6.set(
      [
        X0 + k,
        Y0,
        a,
        r[1],
        al,
        foot / 100,
        X1 + k,
        Y0,
        b,
        r[1],
        al,
        foot / 100,
        X0,
        Y1,
        a,
        r[1] + r[3],
        al,
        foot / 100,
        X0,
        Y1,
        a,
        r[1] + r[3],
        al,
        foot / 100,
        X1 + k,
        Y0,
        b,
        r[1],
        al,
        foot / 100,
        X1,
        Y1,
        b,
        r[1] + r[3],
        al,
        foot / 100
      ],
      vn * 36
    );
    vn++;
  }
  // 小图里的任意一块
  function piece(x0, y0, x1, y1, a, c, b, e, al, foot) {
    if (vn >= MAX) return;
    x0 /= 100;
    x1 /= 100;
    y0 /= 100;
    y1 /= 100;
    foot /= 100;
    V6.set([x0, y0, a, c, al, foot, x1, y0, b, c, al, foot, x0, y1, a, e, al, foot, x0, y1, a, e, al, foot, x1, y0, b, c, al, foot, x1, y1, b, e, al, foot], vn * 36);
    vn++;
  }
  const shade = (x, y, w, al, foot) => {
    const r = RC.shade;
    piece(x - w * 0.36, y - w * 0.13, x + w * 0.62, y + w * 0.17, r[0], r[1], r[0] + r[2], r[1] + r[3], al * 0.62, foot);
  };
  // 有姿势的人：(x, y) 站处，h 身高；top = 挡在前面的那道边（城垛）
  function pose(x, y, h, n, f = 1, al = 1, top = null, foot = y) {
    const r = RC[n],
      k = h / 90,
      w = k / 1.5,
      L = x - (f < 0 ? r[2] - r[4] : r[4]) * w,
      W = r[2] * w,
      Y0 = y - r[3] * k;
    if (!top) {
      if (foot < 200) shade(x, y, h * 0.62, al, foot);
      return piece(L, Y0, L + W, y, f < 0 ? r[0] + r[2] : r[0], r[1], f < 0 ? r[0] : r[0] + r[2], r[1] + r[3], al, foot);
    }
    const S = Math.ceil(W / 0.17);
    for (let i = 0; i < S; i++) {
      const a = i / S,
        b = (i + 1) / S,
        cut = Math.min(y, top(L + (W * (a + b)) / 2));
      if (cut > Y0)
        piece(L + W * a, Y0, L + W * b, cut, f < 0 ? r[0] + r[2] * (1 - a) : r[0] + r[2] * a, r[1], f < 0 ? r[0] + r[2] * (1 - b) : r[0] + r[2] * b, r[1] + (cut - Y0) / k, al, foot);
    }
  }
  const lens = PATH.map(s =>
    s.map(L => {
      let d = 0;
      const o = [0];
      for (let i = 1; i < L.length; i++) o.push((d += Math.hypot((L[i][0] - L[i - 1][0]) * 1.5, (L[i][1] - L[i - 1][1]) * 1.7)));
      return o;
    })
  );
  function along(L, D, s) {
    const T = D[D.length - 1];
    s = ((s % (2 * T)) + 2 * T) % (2 * T);
    const bk = s > T;
    if (bk) s = 2 * T - s;
    let i = 1;
    while (i < D.length - 1 && D[i] < s) i++;
    const f = (s - D[i - 1]) / (D[i] - D[i - 1] || 1),
      a = L[i - 1],
      b = L[i];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, b[0] - a[0] < 0 !== bk ? -1 : 1, Math.min(s, T - s)];
  }
  const SPECIAL = [[0,0,1.9,1.45],[2,3,1.0,1.35],[3,1,1.6,.82],[5,2,1.1,1.05],[7,4,.9,1.1],[6,2,1.2,1.12],[4,0,.7,1.02],[1,3,1.3,1.25],[0,3,2.3,1.45],[6,1,1.2,1.12],[3,4,1.7,.82],[5,0,1.0,1.05],[2,2,.9,1.35],[7,1,.8,1.1],[1,4,1.2,1.25],[4,2,.7,1.02],[0,4,2.0,1.45]];
  let sd = 3;
  const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647,
    CROWD = Array.from({ length: 66 }, (_, i) => ({
      p: i % 5 === 3 ? 3 : [0, 1, 2, 4, 0, 2][i % 6],
      s: rnd() * 150,
      v: 0.9 + rnd() * 0.7,
      k: i % 7 === 6 ? 3 : [0, 1, 2, 4, 5][i % 5],
      o: (rnd() - 0.5) * 2.2
    })),
    tall = y => 1.6 + Math.max(0, y - 40) * 0.093;
  // ---------------------------------------------------------------- 兵、农、匠：都跟着自己那座建筑的规模走 --
  const level = k => {
    const g = G[KEY.indexOf(k)];
    return g > 0 && g < 1 ? 0 : Math.min(3, st + (g >= 1 ? 1 : 0));
  };
  const STEP = { i: [5, 2, 1, 0], g: [5, 3, 2, 0], r: [3, 0, 1, 2] },
    DIST = L => {
      let d = 0;
      const o = [0];
      for (let i = 1; i < L.length; i++) o.push((d += Math.hypot((L[i][0] - L[i - 1][0]) * 1.5, (L[i][1] - L[i - 1][1]) * 1.7)));
      return o;
    };
  const LANE = {wall:[[[[29,32.1],[33,33],[40,34.6],[45,35.7],[52.6,37]],[[75.5,41.7],[80,42.8],[85,43.4],[90,44.2],[100,45.5]]],[[[21.6,31.45],[32,32.85]],[[38.2,34.15],[53,35.55]],[[73,41.15],[99.4,45.4]]],[[[21.6,31.35],[32,32.75]],[[38.2,35],[47.6,35.85]],[[77,41.8],[99.4,45.9]]]],yard:[[[66,89.4],[76,91.7],[85,93.3]],[[45.6,81.2],[52,82.9],[60,85.5],[65.6,87.5]]],road:[[2,79.5],[18,84],[34,88.5],[50,93.5],[64,98.5]]};
  for (const k in LANE) {
    const f = L => (typeof L[0][0] === 'number' ? { L, D: DIST(L) } : L.map(f));
    LANE[k] = f(LANE[k]);
  }
  // 县城城墙的垛口（照画描的）
  const TEETH = [[37.6,39.05],[39.35,40.25],[40.25,41.4],[41.65,42.7],[43,44.1],[44.5,45.4],[45.45,46.2],[46.7,47.8],[48.35,49.75],[50.1,50.85],[50.9,51.6],[52.2,53.6],[71.9,73.95],[74.75,76.6],[77.25,79.05],[79.6,81],[81.7,83.65],[84.1,86.5],[87.35,89.05],[90.05,92.1],[93.4,95.15],[96.25,98],[99.1,101]];
  const lineY = (L, x) => {
    let i = 1;
    while (i < L.length - 1 && L[i][0] < x) i++;
    const a = L[i - 1],
      b = L[i];
    return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
  };
  // 行军的一个兵：步子与走过的路相合
  function march(o, who, x, y, h, f, dist, al, top) {
    const c = STEP[who],
      u = (((dist / h / 0.42) % 1) + 1) % 1,
      n = who + c[(u * 4) | 0],
      up = Math.sin((u + 0.12) * Math.PI * 2) * -0.012 * h;
    o.push([y, 0, 0, 0, 0, 0, 0, 0, () => pose(x, y - Math.max(0, up), h, n, f, al, top, y)]);
  }
  // 一队兵沿路来回，逐个转身
  function column(o, who, lane, rows, files, t, sp, at, size, lead) {
    const { L, D } = lane,
      T = D[D.length - 1];
    for (let r = lead ? -1 : 0; r < rows; r++)
      for (let j = 0; j < (r < 0 ? 1 : files); j++) {
        const s = t * sp + at - r * size * 0.92,
          a = along(L, D, s),
          f = a[2],
          off = r < 0 ? 0 : (j - (files - 1) / 2) * size * 0.4,
          y = a[1] + off * f * 0.62,
          h = size * (1 + (a[1] - L[0][1]) * 0.012);
        if (r < 0) o.push([y, 0, 0, 0, 0, 0, 0, 0, () => pose(a[0] + f * h * 0.2, y, h, 'o0', f, 1, null, y)]);
        else march(o, who, a[0] + off * 0.5, y, h, f, s + j * 0.0, 1);
      }
  }
  const when = (t, B) => {
    let T = 0;
    for (const b of B) T += b[0];
    t = ((t % T) + T) % T;
    for (let i = 0; i < B.length; i++) {
      if (t < B[i][0]) return [B[i], t / B[i][0], i];
      t -= B[i][0];
    }
    return [B[0], 0, 0];
  };
  // 对练：秒数、左右姿势、左右进退、是否相击
  const BOUT = [[.55,0,0,0,0],[.2,1,0,-.05,0],[.09,2,4,.1,.02],[.34,3,4,.14,.06,1],[.3,0,1,.04,.02],[.09,4,2,-.02,-.12],[.34,4,3,-.06,-.14,1],[.45,0,0,0,-.03],[.16,5,0,.1,.04],[.42,5,4,.2,.12],[.22,1,3,.08,.05],[.09,2,1,.1,.02],[.3,2,4,.12,.03,1],[.4,0,0,.02,0]];
  function spar(o, x, y, h, t, A = 's', B = 'b') {
    const [b, u] = when(t, BOUT),
      k = h / 1.5,
      p = Math.min(1, u * 3),
      q = when(t - b[0] * u - 0.01, BOUT)[0],
      m = i => q[i] + (b[i] - q[i]) * p;
    o.push([
      y,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      () => {
        pose(x + k * (0.62 + m(4)), y - 0.12, h, B + b[2], -1);
        pose(x - k * (0.62 - m(3)), y + 0.12, h, A + b[1], 1);
        if (b[5] && u < 0.55)
          for (let i = 0; i < 5; i++) {
            const a = i * 1.3 + x,
              r = u * k * 0.55,
              e = h * 0.1 * (1 - u);
            const X = x + k * 0.05 + Math.cos(a) * r,
              Y = y - h * 0.62 + Math.sin(a) * r * 1.2 + u * u * h * 0.3;
            piece(X - e / 1.5, Y - e, X + e / 1.5, Y + e, ...EMB, 1 - u * 1.6, y);
          }
      }
    ]);
  }
  const EMB = [RC.ember[0], RC.ember[1], RC.ember[0] + 16, RC.ember[1] + 16];
  const CUTS = [[.6,0,0,0],[.28,1,0,-.03],[.09,2,0,.05],[.4,3,0,.07],[.35,0,0,.02],[.12,5,0,.14],[.4,5,0,.16],[.3,4,0,.04]];
  function solo(o, x, y, h, t, A = 's', f = 1) {
    const b = when(t, CUTS)[0];
    o.push([y, 0, 0, 0, 0, 0, 0, 0, () => pose(x + (f * b[3] * h) / 1.5, y, h, A + b[1], f)]);
  }
  const SPEAR = [[.75,0,0],[.16,2,-.04],[.5,1,.12],[.3,2,.02],[.7,0,0],[.5,3,0],[.45,4,.03],[.35,5,0]],
    BEAT = [[.75,1],[.16,0],[.5,2],[.3,0],[.7,1],[.5,0],[.45,2],[.35,0]];
  function spears(o, L, h, t, f = 1) {
    const b = when(t, SPEAR)[0];
    for (const [x, y] of L) o.push([y, 0, 0, 0, 0, 0, 0, 0, () => pose(x + (f * b[2] * h) / 1.5, y, h, 'p' + b[1], f)]);
  }
  const SHOT = [[.8,0],[.5,1],[.45,2],[.9,3],[.35,4],[.6,5]];
  function archer(o, x, y, h, t, f, tx, ty) {
    const [b, u, i] = when(t, SHOT);
    o.push([
      y,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      () => {
        pose(x, y, h, 'a' + b[1], f);
        const X = x + f * h * 0.42,
          Y = y - h * 0.66;
        if (i === 4) {
          const k = Math.min(1, u * 1.15),
            ax = X + (tx - X) * k,
            ay = Y + (ty - Y) * k - Math.sin(k * 3.14) * 0.5;
          dart(ax, ay, h, f);
        } else if (i === 5 || i < 2) dart(tx - f * 0.4, ty, h * 0.8, f, i === 5 ? 1 : 1 - (i + u) / 2);
      }
    ]);
  }
  function dart(x, y, h, f, al = 1) {
    const r = RC.pole,
      w = h * 0.17,
      e = h * 0.012;
    piece(x - w, y - e, x + w, y + e, r[0] + 2, r[1] + 2, r[0] + 5, r[1] + 5, al, 200);
  }
  const HOE = [[.5,0],[.38,1],[.1,2],[.34,3],[.3,4]],
    REST = [[7.6,0],[1.8,5]],
    REAP = [[.5,0],[.35,1],[.4,0],[.35,1],[.9,2]],
    HAMMER = [[.34,0],[.06,1],[.16,2],[.2,3],[.3,0],[.06,1],[.16,2],[.2,3],[.3,0],[.06,1],[.16,2],[.2,3],[.9,4],[.34,0],[.06,1],[.16,2],[.2,3],[.3,0],[.06,1],[.16,2],[.2,3],[1.5,5]];
  const FIELD = [[[13,56.5],[25,61],[34,58.8],[7,63],[40,63.6],[17,68],[29,66.4]],[[9,51.5],[16.5,55.5],[25,59],[3.5,56.5],[28.6,64.4],[13.5,61.5],[21.5,64]]],
    WORK = [['h','h','s','p','h','s','p'],['h','p','h','b','h','p','b'],['c','w','c','h','c','w','w']];
  function farmer(o, x, y, kind, i, t) {
    const h = tall(y) * 0.95,
      step = Math.floor(t / 1.62 + i * 0.7),
      k = step % 14,
      go = k < 7 ? k : 14 - k,
      f = k < 7 ? 1 : -1;
    let n,
      X = x;
    if (kind === 'h') {
      X = x + go * 0.42;
      n = when(t + i * 3.1, REST)[2] ? 'h5' : 'h' + when(t + i * 0.7 * 1.62, HOE)[0][1];
    } else if (kind === 'c') {
      X = x + go * 0.42;
      n = 'w' + when(t + i * 0.9, REAP)[0][1];
    } else if (kind === 'p') n = (t * 0.35 + i * 0.3) % 1 < 0.6 ? 'w4' : 'w0';
    else if (kind === 's') {
      X = x + ((t * 0.16 + i * 0.2) % 1) * 3.2;
      n = 'w5';
      const u = (t * 1.3 + i) % 1;
      o.push([
        y + 0.01,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        () => {
          const r = RC.pole;
          for (let j = 0; j < 5; j++) {
            const a = X + h * (0.3 + u * (0.18 + j * 0.07)),
              b = y - h * (0.62 - u * u * 0.6 + j * 0.03);
            piece(a - 0.05, b - 0.08, a + 0.05, b + 0.08, r[0] + 2, r[1] + 2, r[0] + 5, r[1] + 5, 1 - u * 0.5, y);
          }
        }
      ]);
    } else {
      const L = [
          [x - 3, y - 0.8],
          [x + 4, y + 1]
        ],
        a = along(L, [0, 11], t * 1.1 + i * 5),
        s2 = (t * 1.6 + i) % 1 < 0.5;
      o.push([a[1], 0, 0, 0, 0, 0, 0, 0, () => pose(a[0], a[1] - (s2 ? h * 0.015 : 0), h, kind === 'w' ? (s2 ? 'w3' : 'w2') : s2 ? 't0' : 't1', a[2], 1)]);
      return;
    }
    o.push([y, 0, 0, 0, 0, 0, 0, 0, () => pose(X, y, h, n, kind === 'p' || kind === 's' ? 1 : f)]);
  }
  // 铁砧、风箱、炉火、烟囱在哪里（每阶每季）
  const FORGE = [[{s:[[42.6,57]],e:[[38.6,55.9,-1]],f:[[36.3,52.4]],c:[[37,43.2]]},{s:[[42.4,56.7]],e:[[37.9,55.8,-1]],f:[[35.5,52.5]],c:[[35.5,43.8]]},{s:[[39.3,56.9]],e:[[45.3,57.4,-1]],f:[[42.5,54.3]],c:[[47.2,45.6]]},{s:[[42,56.8]],e:[[34,55,1]],f:[[36.7,52.4]],c:[[36.8,45.6]]}],
  [{s:[[38.2,57.8],[42.6,58.8],[33.2,56]],e:[[35.6,55.6,1]],f:[[37.7,51.6],[41.4,53]],c:[[28,38.5],[42.6,40]]},{s:[[41,57],[33.6,56.3],[44.9,57.6]],e:[[35.6,54.9,1]],f:[[37.3,50.9],[42.5,51.4]],c:[[38.7,40]]},{s:[[40.4,56.9],[44.7,58],[34.5,56.2]],e:[[42.8,55,-1]],f:[[40.2,51.3],[46.6,52.9]],c:[[40.7,40]]},{s:[[36,56.6],[41.6,57.8],[31.4,55.1]],e:[[34.2,54,-1]],f:[[32.1,50.6],[38,51.6]],c:[[32.6,41.9]]}],
  [{s:[[28.4,57.2],[36.2,60],[40.4,61.2]],e:[[32.9,58.2,-1]],f:[[30.3,53],[37.6,55.4]],c:[[30,40],[44.3,42.6]]},{s:[[32.4,57.2],[38.7,59.4],[27.4,55]],e:[[36,56.5,-1]],f:[[26.4,50.6],[34.2,52.5]],c:[[28.8,41.5],[35.8,42.8],[44.6,43.8]]},{s:[[28.4,56.4],[33.2,58.6],[43.4,61]],e:[[38.9,57.3,-1]],f:[[36.5,53.3],[46.2,55.5]],c:[[48.5,42.2],[29,39.4]]},{s:[[32.9,56.4],[41.6,58.7],[37.2,57.6]],e:[[30,54,-1]],f:[[27.2,50.1],[33.9,51.6],[42.7,54]],c:[[39.8,40.8],[48.7,44.6]]}]];
  function forge(o, l, t) {
    const F = FORGE[l - 1][set === 'c' ? q : 0];
    F.c.forEach(([x, y], i) =>
      o.push([
        200,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        () => {
          for (let j = 0; j < 4; j++) {
            const f = (t * 0.13 + i * 0.31 + j / 4) % 1;
            put(x + f * 3 + Math.sin(t * 0.6 + j) * 0.2, y - f * 8, 1.1 + f * 3.8, 'cloud' + [1, 5, 2][(i + j) % 3], Math.sin(f * 3.14) * 0.5, j & 1 ? 1 : -1, 0, 200);
          }
        }
      ])
    );
    F.f.forEach(([x, y], i) => {
      const p = 0.5 + 0.5 * Math.sin(t * 2.5 + i),
        e = 1.5 + l * 0.35 + p * 0.7;
      o.push([
        y - 3,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        () => {
          piece(x - e / 1.5, y - e, x + e / 1.5, y + e, ...EMB, 0.22 + 0.16 * p, 200);
          for (let j = 0; j < 5; j++) {
            const u = (t * 0.55 + j * 0.21 + i * 0.4) % 1,
              q = 0.1 + 0.05 * (j & 1);
            piece(x + Math.sin(j * 2.4 + t) * 0.5 * u - q / 1.5, y - u * 5 - q, x + Math.sin(j * 2.4 + t) * 0.5 * u + q / 1.5, y - u * 5 + q, ...EMB, 1 - u, 200);
          }
        }
      ]);
    });
    F.e.forEach(([x, y, f], i) => {
      const h = tall(y) * 1.0;
      o.push([y, 0, 0, 0, 0, 0, 0, 0, () => pose(x, y, h, Math.sin(t * 2.5 + i) > 0 ? 'e0' : 'e1', f)]);
    });
    F.s.slice(0, l).forEach(([x, y], i) => {
      const h = tall(y) * 1.08,
        [b, u] = when(t * 1.05 + i * 2.7, HAMMER),
        n = b[1];
      o.push([
        y,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        () => {
          pose(x, y, h, 'k' + n);
          if (n === 2)
            for (let j = 0; j < 7; j++) {
              const a = -2.6 + j * 0.42,
                r = u * h * 0.5,
                e = 0.16 * (1 - u * 0.7);
              const X = x + h * 0.05 + (Math.cos(a) * r) / 1.5,
                Y = y - h * 0.42 + Math.sin(a) * r + u * u * h * 0.35;
              piece(X - e / 1.5, Y - e, X + e / 1.5, Y + e, ...EMB, 1 - u * 0.8, y);
            }
          if (n === 5)
            for (let j = 0; j < 3; j++) {
              const v = (u * 1.6 + j / 3) % 1;
              put(x + h * 0.42 + v * 0.4, y - h * 0.5 - v * h * 0.7, h * (0.2 + v * 0.4), 'cloud1', Math.sin(v * 3.14) * 0.7 * Math.min(1, (1 - u) * 4), 1, 0, 200);
            }
        }
      ]);
    });
  }
  // 城上的巡哨走在垛口后面
  function watch(o, l, t) {
    LANE.wall[l - 1].forEach((ln, i) => {
      const { L, D } = ln,
        T = D[D.length - 1],
        far = L[0][0] < 30 && l > 1,
        h = far ? 1.95 : l === 1 ? 2.3 : 2.75,
        dn = l === 1 ? 0.45 : far ? 0.7 : 0.95,
        top = l === 1 ? null : l === 2 && !far ? x => lineY(L, x) + (TEETH.some(q => x > q[0] && x < q[1]) ? -0.12 : 0.72) : x => lineY(L, x) + (far ? 0.12 : -0.12),
        who = l === 3 ? 'g' : 'i',
        n = T > 25 ? 2 : 1;
      for (let g = 0; g < n; g++)
        for (let j = 0; j < (l > 1 ? 2 : 1); j++) {
          const s = t * h * 0.34 + g * T * 0.95 + i * 9 - j * h * 0.95,
            a = along(L, D, s);
          march(o, who, a[0], a[1] + dn, h, a[2], s, 1, top);
        }
      if (l > 1 && T > 25)
        for (let g = 0; g < 3; g++) {
          const x = L[0][0] + (L[L.length - 1][0] - L[0][0]) * (0.2 + g * 0.3),
            y = lineY(L, x) + dn;
          o.push([y - 0.02, 0, 0, 0, 0, 0, 0, 0, () => pose(x, y, h, who + (l === 3 ? 2 : 1), g & 1 ? -1 : 1, 1, top)]);
        }
    });
  }
  function drill(t, o) {
    const a = level('train'),
      b = level('recruit'),
      f = level('farm'),
      w = level('build'),
      z = level('smith');
    if (w) watch(o, w, t);
    if (z) forge(o, z, t);
    if (f) {
      const W = WORK[feel()];
      if (W) for (let i = 0; i < 1 + f * 2; i++) farmer(o, ...FIELD[f > 1 ? 1 : 0][i], W[i], i, t);
    }
    if (a === 1) {
      const h = 5.6;
      archer(o, 68.4, 84.6, h * 0.93, t, 1, 79.9, 82.4);
      spar(o, 74.6, 88.2, h, t);
      solo(o, 83.6, 90.6, h * 1.03, t + 1.3, 'b', -1);
    } else if (a > 1) {
      const h = 4.35;
      spears(
        o,
        [
          [24.2, 72.2],
          [27.4, 72.2],
          [30.6, 72.2]
        ],
        h,
        t
      );
      const d = when(t, BEAT)[0][1];
      o.push([72.6, 0, 0, 0, 0, 0, 0, 0, () => pose(35, 72.8, h, 'd' + d, -1)]);
      spar(o, 24.6, 75.6, h, t + 1.1);
      spar(o, 31.4, 75.3, h, t + 4.2, 'b', 's');
      archer(o, 21.4, 73.4, h * 0.95, t + 0.8, -1, 18.3, 71.4);
      if (a > 2) {
        spar(o, 28, 78.2, h * 1.04, t + 2.6);
        solo(o, 35.6, 76.2, h, t + 0.4, 's', -1);
      }
    }
    if (b === 1) column(o, 'r', LANE.yard[0], 2, 2, t, 2.6, 12, 5.9);
    else if (b > 1) {
      column(o, b > 2 ? 'g' : 'i', LANE.yard[1], b + 1, 2, t, 1.9, 14, 4.4);
      const { L, D } = LANE.road,
        T = D[D.length - 1] + 34,
        h = 5.5,
        n = b > 2 ? 6 : 4,
        s0 = (t * 2.7) % T;
      for (let r = -1; r < n; r++)
        for (let j = 0; j < (r < 0 ? 1 : 2); j++) {
          const s = s0 - r * h * 0.95 - 6;
          if (s < 0 || s > D[D.length - 1]) continue;
          const p = along(L, D, s),
            e = Math.min(1, p[3] / 2.5),
            k = h * (0.92 + (p[1] - 79) * 0.012),
            y = p[1] + 3.3 + (r < 0 ? 0 : (j - 0.5) * k * 0.5);
          if (r < 0) o.push([y, 0, 0, 0, 0, 0, 0, 0, () => pose(p[0] + k * 0.1, y - Math.abs(Math.sin((s / k) * 7.5)) * k * 0.02, k, 'o' + (Math.sin(t * 0.9) > 0.8 ? 1 : 0), 1, e)]);
          else march(o, b > 2 && r < 3 ? 'g' : 'i', p[0] - (j - 0.5) * k * 0.2, y, k, 1, s, e);
        }
    }
  }
  function people(t) {
    vn = 0;
    const s = st - 1,
      PP = PATH[s],
      LL = lens[s],
      many = [24, 42, 60][s];
    const walk = [];
    for (let i = 0; i < 3; i++) {
      const L = [
          [0, 35.5],
          [6, 38.5],
          [13, 44],
          [22, 47.5]
        ],
        a = along(L, [0, 7, 16, 28], i * 18 + t * (0.55 + i * 0.12));
      walk.push([a[1], a[0], a[1] + Math.sin(t * 1.5 + i) * 0.12, 2.6 + (a[1] - 35) * 0.14, i === 1 ? 'fisher' : 'boat', Math.min(1, a[3] / 2), a[2], 0]);
    }
    CROWD.slice(0, many).forEach((c, i) => {
      const a = along(PP[c.p], LL[c.p], c.s + t * c.v),
        y = a[1] + c.o * 0.5,
        h = tall(y);
      walk.push([y, a[0] + c.o * 0.3, y - Math.abs(Math.sin(t * c.v * 4.2 + i)) * h * 0.03, h, 'f' + (c.k + ((t * c.v * 1.7 + i) % 1 < 0.5 ? 0 : 6)), Math.min(1, a[3] / 1.5), a[2], 0]);
    });
    for (let i = 0; i < 2; i++) {
      const a = along(PP[3], LL[3], i * 52 + 20 + t * 1.15);
      walk.push([a[1] + 1, a[0], a[1] + 1 + Math.sin(t * 7 + i) * 0.05, tall(a[1]) * 1.2, i && s ? 'camel' : 'cart0', Math.min(1, a[3] / 3), a[2], 0]);
    }
    // 骑马的官、轿子、牛车、孩童、书生、卖灯的……
    SPECIAL.slice(0, [7, 12, 17][s]).forEach(([k, p, v, z], i) => {
      const a = along(PP[p], LL[p], i * 31.7 + t * v),
        y = a[1] + (((i * 37) % 10) / 10 - 0.5) * 1.2,
        h = tall(y) * z,
        st2 = (t * v * 1.5 + i * 0.4) % 1 < 0.5;
      walk.push([y, a[0], y - (st2 ? h * 0.02 : 0), h, 'n' + k + (st2 ? 'a' : 'b'), Math.min(1, a[3] / 2), a[2], 0]);
    });
    drill(t, walk);
    walk.sort((a, b) => a[0] - b[0]);
    for (const w of walk)
      if (w.length > 8) w[8]();
      else {
        const c = w[4][0];
        if (c === 'n' || (c === 'f' && w[4] !== 'fisher') || c === 'c')
          shade(
            w[1] - (c === 'c' ? 0.3 : 0),
            w[0] > w[2] ? w[0] : w[2],
            w[3] * (w[4] === 'camel' || w[4] === 'cart0' ? 1.25 : w[4][0] === 'n' ? (RC[w[4]][2] / RC[w[4]][3]) * 0.66 : 0.55),
            w[5],
            w[2]
          );
        put(w[1], w[2], w[3], w[4], w[5], w[6], w[7], w[2]);
      }
    HEARTH[s].forEach(([x, y], i) => {
      for (let j = 0; j < 3; j++) {
        const f = (t * 0.1 + i * 0.31 + j / 3) % 1;
        put(x + f * 2.4 + Math.sin(t * 0.6 + j) * 0.2, y - f * 7, 1.0 + f * 3.4, 'cloud' + [1, 5, 2][(i + j) % 3], Math.sin(f * 3.14) * 0.42, j & 1 ? 1 : -1, 0, 200);
      }
    });
    banners(t, s);
    building(t);
    for (let i = 0; i < 7; i++) {
      const x = ((t * 1.15 + (i < 4 ? i * 4.5 + i * i : 62 + (i - 4) * 4.2)) % 128) - 14,
        y = (i < 4 ? 9 + i * 1.7 : 5 + (i - 4) * 1.5) + Math.sin(t * 0.7 + i) * 0.7;
      put(x, y, 2.5, (t * 2 + i * 0.3) % 1 < 0.5 ? 'crane0' : 'crane1', 1, 1, 0, 200);
    }
    if (feel() < 3) {
      const x = 37 + Math.sin(t * 0.45) * 1.6,
        y = 13 + Math.sin(t * 0.8) * 1.1;
      put(x, y, 5.2, 'kite', 1, 1, Math.sin(t * 1.7) * 0.7, 200);
    }
  }
  // 城上的旗，随风
  const POST = [[[74,42.0],[96,45.4],[30,33.4],[48,37]],[[76,41.4],[97,45.0],[27,33.2],[47,36.8]],[[83,41.4],[97,43.2],[28,33],[47,36.6]]];
  function strip(x0, y0, x1, y1, w, n, al, k, k2) {
    if (vn >= MAX) return;
    const r = RC[n],
      a = r[0] + 1,
      b = r[0] + r[2] - 1,
      c = r[1] + r[3] * k,
      e = r[1] + r[3] * k2,
      q = [
        x0 / 100,
        y0 / 100,
        a,
        c,
        al,
        2,
        (x0 + w) / 100,
        y0 / 100,
        b,
        c,
        al,
        2,
        x1 / 100,
        y1 / 100,
        a,
        e,
        al,
        2,
        x1 / 100,
        y1 / 100,
        a,
        e,
        al,
        2,
        (x0 + w) / 100,
        y0 / 100,
        b,
        c,
        al,
        2,
        (x1 + w) / 100,
        y1 / 100,
        b,
        e,
        al,
        2
      ];
    V6.set(q, vn * 36);
    vn++;
  }
  function banners(t, s) {
    POST[s].forEach(([x, y], i) => {
      const h = 8.2,
        w = 1.05,
        H = 5.4,
        g = 0.7 + 0.3 * Math.sin(t * 0.7 + i),
        f = k => Math.sin(t * 2.3 + i * 1.9 - k * 5.2) * 0.1 * k * g + k * k * 0.16 * g;
      strip(x, y - h, x, y, 0.16, 'pole', 1, 0.3, 0.7);
      strip(x, y - h + 0.22, x, y - h + 0.44, 1.3, 'pole', 1, 0.3, 0.7);
      for (let j = 0; j < 8; j++) {
        const a = j / 8,
          b = (j + 1) / 8;
        strip(x + 0.2 + f(a), y - h + 0.4 + a * H, x + 0.2 + f(b), y - h + 0.4 + b * H, w, 'silk', 1, a, b);
      }
    });
  }
  // 起造时：脚下的工匠，沿着升起的那道线扬尘
  function building(t) {
    for (const g of grow)
      for (const z of g.z) {
        const p = POLY[KEY[z]][Math.min(2, st)].flat(),
          X = p.map(a => a[0]),
          Yy = p.map(a => a[1]),
          x0 = Math.min(...X),
          x1 = Math.max(...X),
          y0 = Math.min(...Yy),
          y1 = Math.max(...Yy),
          fade = Math.min(1, g.a * 8, (1 - g.a) * 6),
          fy = y1 - (y1 - y0) * Math.min(1, g.a * 1.12);
        for (let i = 0; i < 11; i++) {
          const u = (i * 0.618) % 1,
            q = Math.sin(t * (1.6 + u) + i * 2.4),
            x = x0 + (x1 - x0) * (0.08 + 0.84 * u) + q * 1.3,
            y = y1 - 1.2 - (i % 3) * 1.3,
            h = tall(y) * 1.05;
          if (i % 4 === 1) pose(x, y, h * 0.95, (t * 1.4 + i * 0.3) % 1 < 0.5 ? 'c0' : 'c1', i & 2 ? 1 : -1, fade, null, 200);
          else if (i % 4 === 3) pose(x, y, h * 0.95, 'h' + when(t + i * 0.4, HOE)[0][1], i & 2 ? 1 : -1, fade, null, 200);
          else put(x, y - Math.abs(Math.sin(t * 7 + i)) * h * 0.05, h, 'f' + ([0, 3, 5][i % 3] + ((t * 3 + i * 0.3) % 1 < 0.5 ? 0 : 6)), fade, q > 0 ? 1 : -1, 0, 200);
        }
        for (let i = 0; i < 16; i++) {
          const f = (t * 0.8 + i * 0.137) % 1,
            u = (i * 0.382 + Math.floor(t * 0.8 + i * 0.137) * 0.27) % 1;
          put(
            x0 + (x1 - x0) * u + (f - 0.5) * 3 * (u - 0.5),
            (i & 1 ? fy : y1) + 2.4 - f * 4.5,
            2.2 + f * 5.5,
            'cloud' + [1, 5, 3, 2][i % 4],
            Math.sin(f * 3.14) * 0.5 * fade,
            i & 1 ? 1 : -1,
            0,
            200
          );
        }
      }
  }
  const NIGHT = [0.36, 0.44, 0.66],
    TONE = [[1.02,.94,.86],[1,1,.97],[1.02,.9,.76],[.86,.9,1.02]];
  function draw(t, d) {
    if (!on || !gl) return false;
    const e = 1 - Math.exp(-d * rate);
    for (const k in goal) view[k] += (goal[k] - view[k]) * e;
    frame();
    for (let i = 0; i < N; i++) H[i] += ((i === hov ? 1 : 0) - H[i]) * (1 - Math.exp(-d * 10));
    for (let i = grow.length - 1; i >= 0; i--) {
      const g = grow[i];
      g.a += d / g.d;
      for (const z of g.z) G[z] = Math.min(1, Math.max(0.001, g.a));
      if (g.a >= 1) {
        grow.splice(i, 1);
        g.done && g.done();
      }
    }
    if (sweepT) {
      sweepT.a += d / sweepT.d;
      sweep = clamp(sweepT.a, 0.001, 1);
      if (sweepT.a >= 1) {
        const f = sweepT.done;
        sweepT = null;
        tex.A = tex.B;
        tex.B = null;
        sweep = 0;
        G.fill(0);
        st++;
        if (gl) tex.m = outlines(st);
        if (gl && st < 3)
          load(st + 1, q)
            .then(b => {
              tex.B = b;
            })
            .catch(() => {});
        f && f();
      }
    }
    lift *= Math.exp(-d * 2.6);
    if (!gl || gl.isContextLost()) return false;
    gl.viewport(0, 0, cv.width, cv.height);
    gl.disable(gl.BLEND);
    const { p, u } = P.a;
    gl.useProgram(p);
    const T = (k, i, x) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, x);
      gl.uniform1i(u[k], i);
    };
    T('A', 0, tex.A);
    T('B', 1, tex.B || tex.A);
    T('H0', 2, tex.m.H[0]);
    T('H1', 3, tex.m.H[1]);
    T('G0', 4, tex.m.G[0]);
    T('G1', 5, tex.m.G[1]);
    T('H2', 6, tex.m.H[2]);
    T('G2', 7, tex.m.G[2]);
    gl.uniform1f(u.t, t);
    gl.uniform1f(u.q, feel());
    gl.uniform1f(u.nit, nit);
    gl.uniform1f(u.mir, mir);
    gl.uniform1f(u.rev, rev);
    gl.uniform3fv(u.grade, grade);
    gl.uniform1f(u.sweep, sweep);
    gl.uniform1f(u.lift, lift);
    gl.uniform1f(u.duo, tex.B && (sweep > 0 || G.some(x => x > 0)) ? 1 : 0);
    gl.uniform4fv(u.g0, G.subarray(0, 4));
    gl.uniform4fv(u.g1, G.subarray(4, 8));
    gl.uniform4fv(u.g2, G.subarray(8));
    gl.uniform4fv(u.h0, H.subarray(0, 4));
    gl.uniform4fv(u.h1, H.subarray(4, 8));
    gl.uniform4fv(u.h2, H.subarray(8));
    gl.uniform2fv(u.y0, tex.m.y);
    gl.uniform4fv(u.w, win);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    const a = gl.getAttribLocation(p, 'p');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (tex.S && !sweepT && rev > 0.7) {
      people(t);
      const r = P.s;
      gl.useProgram(r.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex.S);
      gl.uniform1i(r.u.A, 0);
      gl.uniform4fv(r.u.w, win);
      gl.uniform4fv(
        r.u.oc,
        TREE.flatMap(o => o.map(x => x / 100))
      );
      gl.uniform3fv(
        r.u.tone,
        (q === 1 && MONSOON[set] ? [0.86, 0.92, 0.9] : TONE[feel()]).map((v, i) => v * grade[i] * (1 - nit * (1 - NIGHT[i])))
      );
      gl.uniform1f(r.u.mir, mir);
      gl.uniform1f(r.u.al, smooth(0.7, 1, rev));
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindBuffer(gl.ARRAY_BUFFER, sbuf);
      gl.bufferData(gl.ARRAY_BUFFER, V6.subarray(0, vn * 36), gl.DYNAMIC_DRAW);
      const x = gl.getAttribLocation(r.p, 'p'),
        y = gl.getAttribLocation(r.p, 'a');
      gl.enableVertexAttribArray(x);
      gl.enableVertexAttribArray(y);
      gl.vertexAttribPointer(x, 4, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(y, 2, gl.FLOAT, false, 24, 16);
      gl.drawArrays(gl.TRIANGLES, 0, vn * 6);
      if (y !== a) gl.disableVertexAttribArray(y);
      if (x !== a) gl.disableVertexAttribArray(x);
    }
    return true;
  }

  // 看哪里：x、y 是画上的百分比 / 100，z 倍率
  function look(x, y, z, r) {
    goal = { x, y, u: 1 / z };
    rate = r || 4.2;
  }
  function home(now) {
    const [, vh] = FIT();
    goal = { x: 0.5, y: vh / 2 + (1 - vh) * 0.44, u: 1 };
    rate = 4.2;
    if (now) view = { ...goal };
  }
  // 目标不出画
  function hold() {
    const [vw, vh] = FIT(),
      w = vw * goal.u,
      h = vh * goal.u;
    goal.x = clamp(goal.x, w / 2, 1 - w / 2);
    goal.y = clamp(goal.y, h / 2, 1 - h / 2);
  }
  // 以屏幕上的一点为心放缩：那一点始终钉在指针下
  function zoom(f, sx, sy) {
    if (mir < 0) sx = 1 - sx;
    const [vw, vh] = FIT(),
      u = clamp(goal.u * f, 1 / 2.6, 1),
      X = goal.x + (sx - 0.5) * vw * goal.u,
      Y = goal.y + (sy - 0.5) * vh * goal.u;
    goal = { x: X - (sx - 0.5) * vw * u, y: Y - (sy - 0.5) * vh * u, u };
    rate = 9;
    hold();
  }
  function pan(dx, dy) {
    const [vw, vh] = FIT();
    goal.x -= dx * mir * vw * goal.u;
    goal.y -= dy * vh * goal.u;
    rate = 18;
    hold();
  }
  SG.PaintCity = {
    KEY,
    MARK,
    N,
    put(k, v) {
      store[k] = v;
    },
    start,
    show,
    draw,
    pick,
    spot,
    load,
    look,
    home,
    zoom,
    pan,
    get canvas() {
      return cv;
    },
    get ok() {
      return !!gl && !gl.isContextLost();
    },
    get stage() {
      return st;
    },
    get season() {
      return q;
    },
    get on() {
      return on;
    },
    get mirrored() {
      return mir < 0;
    },
    get zoomed() {
      return goal.u < 0.98;
    },
    hide() {
      on = false;
    },
    size(w, h) {
      asp = w / h;
    },
    parallax(x, y, k) {
      par = [mir * x, y, k];
    },
    hover(k) {
      hov = k ? KEY.indexOf(k) : -1;
    },
    // 时辰（0 昼 … 1 夜）、左右反转、地方的底色
    dress(o) {
      if (o.night !== undefined) nit = o.night;
      if (o.mirror !== undefined) mir = o.mirror ? -1 : 1;
      if (o.grade) grade = o.grade;
      if (o.reveal !== undefined) rev = o.reveal;
    },
    grow(k, d, done) {
      const i = KEY.indexOf(k),
        z = st === 1 && (i === 2 || i === 3) ? [2, 3] : k === 'attack' || k === 'build' ? [6, 7] : [i];
      grow.push({ a: 0, d, z, done });
    },
    rise(d, done) {
      sweepT = { a: 0, d, done };
    },
    flash(v) {
      lift = v;
    },
    mark(k) {
      return MARK[k][st - 1];
    },
    get window() {
      return win;
    },
    get busy() {
      return grow.length > 0 || !!sweepT;
    },
    grown(k) {
      return G[KEY.indexOf(k)] >= 1;
    }
  };
})();
