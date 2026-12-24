'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 画中的城（SG.PaintCity）—— 只管画，界面在 js/paint-city-view.js

   一座城三幅画（邑、县城、都会）× 四季，每幅带一张深浅图：画贴在它自己的起伏上，从画家站的地方看，与原画分毫不差。
   立体是另一座真搭起来的城（js/city3d.js），与画同一处布局、同在一片山川里：换的时候镜头先正对着画，画与模型对化，再绕开。
   前面的东西（墙、树、屋）与后面的街道分两层，后层在遮住的地方补了画，转开也不露白。
   城外是真的周遭：js/city-land.js 按这座城在天下图上的位置铺开山川、海港、林木与天。街上的人在 js/city-folk.js。

   SG.PaintCity.start() → Promise                     能不能画（不支持时拒绝）
     .show(幅 1–3, 季 0–3, [已长成下一幅的建筑], 哪一套, 在哪里) → Promise<bool>   十二套见 SETS；在哪里 = { region, x, y, key }
     .step(t, dt) .render(renderer) .size(w, h)
     .look / .home / .zoom / .pan / .parallax          镜头（1/倍率 与位置一起走：放缩时指着的那一点不动）
     .orbit(dx, dy) .solid(true|false) .is3d           立体：绕一整圈、走进街里；回到画里先由最近的一边转正
     .focus(建筑, 偏左 -1 | 偏右 1) .sign(建筑) → [x, y, 看得见]   两种看法都能用
     .pick(sx, sy) → 建筑 | null · .spot(x%, y%) → 屏幕 0–1 · .mark(key) · .hover(key)
     .grow(key, 秒, 完) · .rise(秒, 完) · .flash(v) · .still()（留住眼前这一帧，下一幅从墨里化出来）
     .dress({ night, mirror, grade, reveal })
   画稿：art/city/<套><幅>.js（深浅与归属）、<套><幅>-<季>.js（画与背后的补画）、people-<套>.js、env/*.js；用到才载入。
   ========================================================================== */
(function () {
  const SG = window.SG;
  if (!SG || typeof document === 'undefined' || typeof THREE === 'undefined') return;
  const store = {}, extra = {}, files = {};
  const bytes = b64 => { const s = atob(b64), a = new Uint8Array(s.length); for (let i = 0; i < a.length; i++) a[i] = s.charCodeAt(i); return a; };
  function file(name) {
    let p = 'art/city/' + name; p = (SG.BUNDLE && SG.BUNDLE[p]) || p;
    if (!files[p]) files[p] = new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = p + '.js'; s.async = true;
      s.onload = () => { s.remove(); ok(true); }; s.onerror = () => { s.remove(); delete files[p]; no(new Error(p)); };
      document.head.appendChild(s);
    });
    return files[p];
  }
  const bitmap = (d, pre) => createImageBitmap(new Blob([bytes(d.slice(d.indexOf(',') + 1))], { type: 'image/webp' }), { premultiplyAlpha: pre ? 'premultiply' : 'none', colorSpaceConversion: 'none' });
  async function texture(d, o) {
    o = o || {};
    const b = await bitmap(d, o.pre), t = new THREE.Texture(b);
    t.flipY = false; t.premultiplyAlpha = false; t.generateMipmaps = !!o.mip; t.magFilter = THREE.LinearFilter; t.minFilter = o.mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    t.wrapS = o.wrap || THREE.ClampToEdgeWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = Math.min(o.mip ? 4 : 1, SG.Gfx.renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true;
    SG.Gfx.renderer.initTexture(t); t.userData = { w: b.width, h: b.height }; if (b.close) b.close();
    return t;
  }
  const lean = () => SG.isTouch || (navigator.deviceMemory && navigator.deviceMemory <= 4);

  const KEY = ['farm', 'trade', 'recruit', 'train', 'appoint', 'search', 'attack', 'build', 'smith', 'houses'],
    N = 10;
  // 十处建筑在画上的轮廓（百分比）：邑、县城、都会三幅
  const POLY = {farm:[[[[0,44],[16,47],[30,52],[47,62],[48,67],[0,79]]],[[[0,42],[18,46],[26,52],[37,61],[24,67],[12,70],[0,62]]],[[[0,42],[18,46],[30,55],[37,60],[24,67],[10,68],[0,60]]]],trade:[[[[58,58],[75,59],[96,64],[97,74],[86,75],[68,71],[58,67]]],[[[64,60],[76,57],[90,62],[100,70],[100,82],[88,78],[74,70],[64,66]]],[[[62,62],[76,59],[92,62],[100,70],[100,82],[88,79],[72,70],[62,67]]]],recruit:[[[[43,80],[58,73],[66,78],[68,90],[58,96],[43,88]]],[[[38,76],[48,68],[52,66],[72,73],[91,80],[93,92],[76,92],[62,84],[39,80]]],[[[37,73],[46,70],[50,65],[70,70],[90,80],[91,94],[80,92],[40,83]]]],train:[[[[69,77],[97,80],[98,92],[80,95],[69,90]]],[[[9,73],[24,67],[38,68],[40,75],[30,83],[10,77]]],[[[9,71],[24,66],[37,70],[37,76],[30,83],[10,77]]]],appoint:[[[[54,17],[57,8],[67,7],[71,17],[66,19],[54,19]]],[[[50,20],[54,11],[58,7],[66,7],[70,12],[74,19],[66,21]]],[[[46,18],[52,8],[58,2],[70,3],[76,12],[79,17],[70,18],[56,18],[48,20]]]],search:[[[[21,31],[21,17],[28,17],[28,31]]],[[[20,26],[22,15],[25,12],[28,16],[30,26]]],[[[19,27],[21,17],[24,11],[27,17],[30,27]]]],attack:[[[[52,33],[56,28],[72,28],[76,38],[70,40],[69,54],[56,54],[54,40]]],[[[53,32],[57,25],[73,25],[78,37],[72,41],[71,57],[52,57],[52,40]]],[[[50,35],[52,25],[53,20],[70,17],[79,33],[79,41],[73,43],[72,58],[52,58],[50,42]]]],build:[[[[14,30],[26,30],[52,37],[54,51],[44,49],[30,43],[14,35]],[[70,41],[100,45],[100,60],[70,54]]],[[[13,29],[20,25],[52,36],[52,52],[36,47],[13,36]],[[72,41],[100,45],[100,57],[86,58],[72,54]]],[[[13,30],[17,22],[22,26],[35,26],[50,36],[50,53],[36,49],[13,37]],[[73,43],[80,41],[100,43],[100,63],[84,62],[73,58]]]],smith:[[[[29,49],[35,44],[36,42.5],[38.5,42.5],[39,45],[47,48],[53.5,51.5],[53,56],[48,58.5],[40,57],[30,54]]],[[[20,49],[25,46],[27,39],[29,39],[31,42],[41,42.5],[42,40],[43.6,40],[44,45],[48,48],[47.5,55],[44,59.5],[37,59.5],[28,55],[21,52]]],[[[20,49],[23,45],[29,40.5],[31,40.5],[36,43],[43,43.5],[45,43],[46,46],[52,48],[54.5,51.5],[54.5,61],[49,63.5],[43,62.5],[37,61.5],[27,57.5],[21,53]]]],houses:[[[[30,31],[30.5,27],[39,24],[48,26.5],[53,29.5],[53,33],[46,33.5],[38,32]],[[78,31],[79,27],[84,23],[92,23],[100,28],[100,37],[93,35.5],[84,33.5]]],[[[27,29],[28,22],[34,17.5],[47,18],[50,23],[50,31.5],[46,32],[40,30.5],[34,30]],[[74,36],[74,29],[79,20.5],[90,20],[100,26],[100,43],[90,41],[80,38.5]]],[[[27,29],[28,20],[34,16.5],[46,18],[49,24],[48,33],[41,32.5],[34,30]],[[78,37],[77,29],[81,20],[90,14],[100,17],[100,43],[92,42],[84,40]]]]};
  const MARK = {farm:[[17,60],[14,53],[14,53]],trade:[[81,64],[84,63],[85,64]],recruit:[[54,77],[62,71],[60,70]],train:[[91.5,80],[13,70],[13,69]],appoint:[[62.5,15],[62,15],[64,13]],search:[[24.5,24],[25,22],[24,22]],attack:[[62,34],[63,33],[62,33]],build:[[86,49],[88,49],[90,50]],smith:[[41,49],[34,46],[36,47]],houses:[[41,27.5],[41,25],[41,25]]};

  // ---------------------------------------------------------------- 画家站在哪里 --
  // 画高为 1：焦距 1.25，地平线在画高的 0.165 处，眼高 0.645。画上一点 (u, v) 加上深浅 z 就是场景里的一点
  const F = 1.25, VH = 0.165, AS = 1.5, CH = 0.645, TL = Math.atan((0.5 - VH) / F), cT = Math.cos(TL), sT = Math.sin(TL), KD = CH * F / cT;
  const WX = 0.18, WY = 0.10, WK = 0.64;                                 // 宽画（城外还有一圈）里原画的位置
  const V0 = 100 / 1024, VK = 1024 / 880, GW = 384, GH = 220, LO = Math.log(0.05);
  const far = z => z;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  const at = (u, v, z, o) => { const x = (u - 0.5) * AS / F, y = (0.5 - v) / F; o[0] = x * z; o[1] = CH + (y * cT - sT) * z; o[2] = -(cT + y * sT) * z; return o; };
  const plane = v => far(KD / Math.max(0.03, v - VH));                   // 平地在画上这一行有多远
  const RAYS = `
const vec3 cE = vec3( 0.0, ${CH}, 0.0 );
vec3 onRay( vec2 u, float z ) { float x = ( u.x - 0.5 ) * ${(AS / F).toFixed(6)}, y = ( 0.5 - u.y ) * ${(1 / F).toFixed(6)}; return cE + z * vec3( x, y * ${cT.toFixed(6)} - ${sT.toFixed(6)}, - ( ${cT.toFixed(6)} + y * ${sT.toFixed(6)} ) ); }
vec2 inPaint( vec3 p ) { p -= cE; float z = - p.y * ${sT.toFixed(6)} - p.z * ${cT.toFixed(6)}, y = p.y * ${cT.toFixed(6)} - p.z * ${sT.toFixed(6)}; return vec2( 0.5 + p.x / z * ${(F / AS).toFixed(6)}, 0.5 - y / z * ${F.toFixed(6)} ); }
vec2 inWide( vec2 u ) { return vec2( ${WX} + ${WK} * u.x, ( ${WY} + ${WK} * u.y - ${V0} ) * ${VK.toFixed(6)} ); }
`;

  // ---------------------------------------------------------------- 城的画法 --
  const TOWN_VS = RAYS + `
attribute vec2 uv0; attribute vec4 zA, zB; uniform float near; varying vec3 vL; varying float vK; uniform sampler2D G0, G1, G2; uniform vec4 g0, g1, g2; uniform float sweep; varying vec3 vW;
void main() {
  float k = 0.0;
  if ( sweep > 0.0 ) k = smoothstep( -0.05, 0.12, sweep * 1.75 - 0.1 - length( ( uv0 - vec2( 0.62, 0.42 ) ) * vec2( 1.5, 1.0 ) ) );
  vec4 q0 = smoothstep( 0.15, 0.7, g0 ), q1 = smoothstep( 0.15, 0.7, g1 ), q2 = smoothstep( 0.15, 0.7, g2 );
  if ( dot( q0, vec4( 1.0 ) ) + dot( q1, vec4( 1.0 ) ) + dot( q2, vec4( 1.0 ) ) > 0.0 ) k = max( k, clamp( dot( texture2D( G0, uv0 ), q0 ) + dot( texture2D( G1, uv0 ), q1 ) + dot( texture2D( G2, uv0 ), q2 ), 0.0, 1.0 ) );
  vec4 zz = mix( zA, zB, k ); float zd = near > 0.5 ? zz.x : zz.y; vW = onRay( uv0, zd ); vL = vec3( zz.zw * zd, zd ); vK = k;
  gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 );
}`;
  const TOWN_FS = RAYS + `
varying vec3 vW, vL; varying float vK; uniform sampler2D A, B, Ab, Bb, Am, Bm, H0, H1, H2, G0, G1, G2; uniform float near, sweep, lift, sway, duo; uniform vec4 g0, g1, g2, h0, h1, h2; uniform vec2 y0[10];
#define t pmT
  float hh(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}
  float L(vec2 u){return dot(texture2D(B,inWide(u)).rgb,vec3(.3,.59,.11));}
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

  // 底下一层是去了城门、城墙、屋舍之后的样子；上面两层合起来正好是原画
  vec4 part( sampler2D P, sampler2D Q, sampler2D M, vec2 w, vec2 o ) {
    vec4 c = texture2D( P, w + o ); if ( near > -0.5 ) return c;
    return vec4( texture2D( Q, w ).rgb, c.a * smoothstep( 0.35, 0.65, texture2D( M, w ).g ) );
  }
  void main() {
    vec2 v = inPaint( vW ), w = inWide( v ), sc = vec2( vW.x, - vW.z ); float side = 1.0 - smoothstep( 0.10, 0.20, max( - v.x, v.x - 1.0 ) );
    // 凡是前后错开的地方，每一点只归它自己的那一面：近的归近面，远的归远面，中间裁开
    if ( near > -0.5 ) { vec2 l = vL.xy / vL.z; float b = vK > 0.5 ? texture2D( Bm, w ).b : texture2D( Am, w ).b, g = l.x - l.y, e = ( b - l.y ) / max( g, 0.001 ); if ( g > 0.008 && ( near > 0.5 ? e < 0.5 || e > 10.5 : g > 0.055 && e >= 0.5 ) || g <= 0.008 && near < 0.5 ) discard; }
    vec4 a0 = texture2D( H0, v ) * side, a1 = texture2D( H1, v ) * side, a2 = texture2D( H2, v ) * side;
    vec2 o = vec2( a0.r * ( sin( v.x * 46.0 + v.y * 30.0 - t * 2.2 ) * 0.6 + sin( v.x * 120.0 - t * 3.4 ) * 0.4 ) * 0.0008 * sway, 0.0 );
    vec4 p = part( A, Ab, Am, w, o ); vec3 c = p.rgb; float al = p.a, hot = 0.0, sk = 0.0, rise = dot( a0, h0 ) + dot( a1, h1 ) + dot( a2, h2 );
    if ( duo > 0.5 ) {
      vec4 m0 = texture2D( G0, v ) * side, m1 = texture2D( G1, v ) * side, m2 = texture2D( G2, v ) * side; float r = n( v * vec2( 34., 24. ) ) * .6 + n( v * vec2( 110., 80. ) ) * .4; vec3 f = vec3( 0. );
      for ( int i = 0; i < 10; i ++ ) {
        float m = i > 7 ? ( i == 8 ? m2.r : m2.g ) : i < 4 ? ( i == 0 ? m0.r : i == 1 ? m0.g : i == 2 ? m0.b : m0.a ) : ( i == 4 ? m1.r : i == 5 ? m1.g : i == 6 ? m1.b : m1.a ), k = i > 7 ? ( i == 8 ? g2.r : g2.g ) : i < 4 ? ( i == 0 ? g0.r : i == 1 ? g0.g : i == 2 ? g0.b : g0.a ) : ( i == 4 ? g1.r : i == 5 ? g1.g : i == 6 ? g1.b : g1.a );
        if ( k > 0. && m > .004 ) { float d = ( y0[ i ].y - v.y ) / ( y0[ i ].y - y0[ i ].x ), z = k * 1.75 - .35 - d * .72 - r * .28; vec3 e = k >= 1. ? vec3( 1., 0., 0. ) : front( z ); if ( k < 1. && i != 0 && i != 3 ) sk = max( sk, .98 * smoothstep( -.36, -.26, z ) * ( 1. - smoothstep( .10, .24, z ) ) * smoothstep( .5, .8, m ) * smoothstep( 0., .08, k ) ); e.x *= smoothstep( .12, .62, m ); e.z *= smoothstep( .3, .7, m ); f = vec3( max( f.x, e.x ), max( f.y, e.y * step( .01, e.x ) ), max( f.z, e.z ) ); }
      }
      if ( sweep > 0. ) { float d = length( ( v - vec2( .62, .42 ) ) * vec2( 1.5, 1. ) ), z = sweep * 1.75 - .1 - d - r * .22, ms = max( max( max( m1.r, m1.g ), max( m1.b, m1.a ) ), max( m2.r, m2.g ) ); vec3 e = front( z ); sk = smoothstep( -.44, -.32, z ) * ( 1. - smoothstep( .10, .24, z ) ) * smoothstep( .66, .9, ms ) * smoothstep( 0., .07, sweep ); if ( e.x > f.x ) f.y = e.y; f = vec3( max( f.x, e.x ), min( f.y, max( e.y, 1. - e.x ) ), max( f.z, e.z ) ); }
      if ( f.x > 0. ) { vec4 q = part( B, Bb, Bm, w, o ); vec3 b = q.rgb; if ( f.y > 0. ) b = mix( b, sketch( v ), f.y ); c = mix( c, b, f.x ); al = mix( al, q.a, f.x ); }
      if ( sk > .01 ) c = frame( v, c, sk ); hot = f.z;
    }
    if ( al < 0.02 ) discard;
    float m = smoothstep( .42, .75, c.r - c.b ) * smoothstep( .10, .26, c.r - c.g ) * smoothstep( .72, .95, c.r ) * smoothstep( .30, .36, v.y ); c *= 1. + m * .6 * ( n( v * vec2( 90., 64. ) + t * vec2( 1.7, 2.3 ) ) - .35 );
    vec3 lamp = c;
    c = mix( c, pmDrift( c, sc * 11.0 ), 0.75 );
    float any = clamp( dot( h0, vec4( 1. ) ) + dot( h1, vec4( 1. ) ) + dot( h2, vec4( 1. ) ), 0., 1. ); rise = clamp( rise, 0., 1. ); float edge = smoothstep( .16, .42, rise ) * ( 1. - smoothstep( .45, .8, rise ) );
    c *= 1. - any * .10 * ( 1. - smoothstep( .2, .6, rise ) ); c *= 1. + .07 * smoothstep( .4, .8, rise ); c += edge * vec3( 1., .80, .36 ) * ( duo > .5 ? .26 : .46 );
    c += min( hot, 1. ) * vec3( 1., .72, .28 ) * .62; c *= 1. + lift;
    float g = smoothstep( .74, .95, lamp.r ) * smoothstep( .40, .60, lamp.g ) * smoothstep( .30, .55, lamp.r - lamp.b ) * smoothstep( .12, .2, v.y );
    c = pmFar( mix( c * pmTint, lamp * vec3( 1.08, .98, .86 ), pmNit * g ), vW );
    gl_FragColor = vec4( c * al, al );
  }`;

  // ---------------------------------------------------------------- 现在的样子 --
  const SETS = ['c', 'rome', 'persia', 'arab', 'silk', 'india', 'seasia', 'korea', 'wa', 'steppe', 'north', 'africa'];
  const BALMY = { arab: 1, india: 1, seasia: 1, africa: 1 }, MONSOON = { india: 1, seasia: 1, africa: 1 };      // 没有雪的地方冬天照常下田；热带的夏天是雨季
  const S = { st: 1, q: 0, set: 'c', G: new Float32Array(12), grow: [], sweep: 0, night: 0, town: null, next: null, folk: null, cam: null, right: [1, 0, 0], up: [0, cT, -sT], mir: 1 };
  let scene = null, cam = null, sheets = [], folkMesh = null, land = null, on = false, turn = 0, sweepT = null, hov = -1, lift = 0, rev = 1, grade = [1, 1, 1], asp = 1.78, rate = 4.2, par = [0, 0, 1], win = [0.5, 0.5, 1, 1];
  let view = { x: 0.5, y: 0.45, u: 1 }, goal = { x: 0.5, y: 0.45, u: 1 }, solid = false;
  const H = new Float32Array(12), G = S.G, own = {}, L4 = a => new THREE.Vector4(a, a, a, a);
  const feel = () => (S.q === 3 && BALMY[S.set] ? 0 : S.q);

  // ---------------------------------------------------------------- 一幅城：深浅、归属、画 --
  const relief = {}, paint = {};
  const cv2d = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); };
  function shape(k) {
    return relief[k] || (relief[k] = (async () => {
      await file(k);
      const [g, m] = store[k], bg = await bitmap(g), bm = await bitmap(m), n = GW * GH, L0 = new Float32Array(n), LF = new Float32Array(n), dist = new Uint8Array(n), cells = new Uint8Array(n), x = cv2d(GW * 2, GH), Z = l => far(KD * WK / Math.exp(LO - LO * l));
      x.drawImage(bg, 0, 0); const d = x.getImageData(0, 0, GW * 2, GH).data, lv = i => ((d[i] << 4) | (d[i + 1] >> 4)) / 4095;
      for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { const o = j * GW + i, a = (j * GW * 2 + i) * 4; L0[o] = lv(a); LF[o] = lv(a + GW * 4); dist[o] = d[a + 2]; }
      // 近面与远面：四周一格之内前后错开的，两面都留；格子记下要不要画第二面
      const zM = new Float32Array(n * 4), N = new Float32Array(n), Fa = new Float32Array(n), cut = new Uint8Array(n);
      for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
        const o = j * GW + i; let a = L0[o], b = a; for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const J = j + q, I = i + p; if (J < 0 || I < 0 || J >= GH || I >= GW) continue; const l = L0[J * GW + I]; if (l > a) a = l; if (l < b) b = l; }
        const row = 0.0039 / WK / Math.max(0.03, ((50 + j * 440 / (GH - 1)) / 512 - WY) / WK - VH); if (a - b > 0.022 + 1.6 * row / -LO) cut[o] = 1; else a = b = L0[o];
        N[o] = Z(L0[o]); Fa[o] = Z(LF[o]); zM.set([Z(a), Z(b), a, b], o * 4);
      }
      for (let j = 0; j < GH - 1; j++) for (let i = 0; i < GW - 1; i++) { const o = j * GW + i; if (Math.min(dist[o], dist[o + 1], dist[o + GW], dist[o + GW + 1]) < 40) { cells[o] |= 1; if (cut[o] | cut[o + 1] | cut[o + GW] | cut[o + GW + 1]) cells[o] |= 4; } }
      // 底下那层平滑，四格一点就够
      const zS = new Float32Array(SW * SH * 4); for (let j = 0; j < SH; j++) for (let i = 0; i < SW; i++) { const z = Fa[Math.min(GH - 1, j * 4) * GW + Math.min(GW - 1, i * 4)]; zS.set([z, z, 0, 0], (j * SW + i) * 4); }
      const mask = new THREE.Texture(bm); mask.flipY = false; mask.premultiplyAlpha = false; mask.generateMipmaps = false; mask.minFilter = mask.magFilter = THREE.LinearFilter; mask.needsUpdate = true; SG.Gfx.renderer.initTexture(mask); if (bm.close) bm.close(); if (bg.close) bg.close();
      const dt = new THREE.DataTexture(dist, GW, GH, THREE.RedFormat); dt.magFilter = dt.minFilter = THREE.LinearFilter; dt.needsUpdate = true;
      return { k, N, F: Fa, cells, mask, dist: dt, distA: dist, zM: new THREE.BufferAttribute(zM, 4), zS: new THREE.BufferAttribute(zS, 4) };
    })().catch(e => { delete relief[k]; throw e; }));
  }
  function picture(k) {
    return paint[k] || (paint[k] = file(k).then(() => Promise.all([texture(store[k][0], { mip: true }), texture(store[k][1])])).then(([a, b]) => ({ k, a, b })).catch(e => { delete paint[k]; throw e; }));
  }
  const load = async (s, q, w) => { const k = w + s; const [r, p] = await Promise.all([shape(k), picture(k + '-' + q)]); return { r, p, s, q, w }; };
  const SW = 97, SH = 56, uvs = (w, h, k) => { const a = new Float32Array(w * h * 2); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const I = Math.min(GW - 1, i * k), J = Math.min(GH - 1, j * k), U = (I * 767 / (GW - 1) + 0.5) / 768, V = (Math.min(511, 50 + J * 440 / (GH - 1)) + 0.5) / 512; a[(j * w + i) * 2] = (U - WX) / WK; a[(j * w + i) * 2 + 1] = (V - WY) / WK; } return new THREE.BufferAttribute(a, 2); };
  const uvA = uvs(GW, GH, 1), uvS = uvs(SW, SH, 4), idxS = (() => { const I = []; for (let j = 0; j + 1 < SH; j++) for (let i = 0; i + 1 < SW; i++) { const o = j * SW + i; I.push(o, o + SW, o + 1, o + 1, o + SW, o + SW + 1); } return new THREE.BufferAttribute(new Uint16Array(I), 1); })();
  const idx = {};
  // 两幅之间过渡时，两幅占的格子都要有
  function faces(a, b, bit) {
    const k = a.k + (b ? '+' + b.k : '') + bit; if (idx[k]) return idx[k];
    const I = [], st = lean() ? 2 : 1;
    for (let j = 0; j + st < GH; j += st) for (let i = 0; i + st < GW; i += st) {
      let hit = 0; for (let q = 0; q < st && !hit; q++) for (let p = 0; p < st; p++) { const o = (j + q) * GW + i + p; if ((a.cells[o] | (b ? b.cells[o] : 0)) & bit) { hit = 1; break; } } if (!hit) continue;
      const o = j * GW + i, r = o + st, d = o + st * GW, e = d + st; I.push(o, d, r, r, d, e);
    }
    return (idx[k] = new THREE.BufferAttribute(new Uint32Array(I), 1));
  }
  /** 画上这一点看得见的那一面有多远（前后两层取近的）。 */
  function depth(x, y, back) {
    const T = S.town; if (!T) return 3; const U = WX + WK * x / 100, V = WY + WK * y / 100, i = clamp(Math.round((U * 768 - 0.5) / 767 * (GW - 1)), 0, GW - 1), j = clamp(Math.round((V * 512 - 50.5) / 440 * (GH - 1)), 0, GH - 1), o = j * GW + i;
    return back ? T.r.F[o] : T.r.N[o];
  }
  // 轮廓做成带软边的遮罩，四处并成一张图
  const MW = 384, MH = 256;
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
    return out.map(o => { const t = new THREE.DataTexture(o, MW, MH); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; });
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
    if (!SG.Gfx || !SG.Gfx.renderer || !SG.Gfx.renderer.capabilities.isWebGL2 || !SG.Land) return Promise.reject(new Error('webgl2'));
    if (scene) return Promise.resolve(true);
    const Q = SG.Land; scene = new THREE.Scene(); cam = S.cam = new THREE.PerspectiveCamera(); cam.matrixAutoUpdate = false;
    const no = { value: null }, U = S.U = { A: { value: null }, B: { value: null }, Ab: { value: null }, Bb: { value: null }, Am: { value: null }, Bm: { value: null }, H0: { value: null }, H1: { value: null }, H2: { value: null }, G0: { value: null }, G1: { value: null }, G2: { value: null },
      sweep: { value: 0 }, lift: { value: 0 }, sway: { value: 1 }, duo: { value: 0 }, g0: { value: L4(0) }, g1: { value: L4(0) }, g2: { value: L4(0) }, h0: { value: L4(0) }, h1: { value: L4(0) }, h2: { value: L4(0) }, y0: { value: null } };
    const mk = near => { const m = new THREE.Mesh(new THREE.BufferGeometry(), Q.shader(TOWN_VS, TOWN_FS, Object.assign({}, Q.BLEND, { depthWrite: near >= 0 }), Object.assign({ near: { value: near } }, U))); m.geometry.setAttribute('uv0', near < 0 ? uvS : uvA); if (near < 0) m.geometry.setIndex(idxS); m.frustumCulled = false; m.renderOrder = near - 6; m.name = 'Town' + near; scene.add(m); return m; };
    sheets = [[mk(-1), 'zS', 0], [mk(0), 'zM', 4], [mk(1), 'zM', 1]];
    folkMesh = SG.CityFolk.mesh(S, api); scene.add(folkMesh);
    veil.init();
    return Promise.resolve(true);
  }
  function wear() {
    const A = S.town, B = S.next, U = S.U, b = B || A, m = outlines(S.st);
    U.A.value = A.p.a; U.Ab.value = A.p.b; U.Am.value = A.r.mask; U.B.value = b.p.a; U.Bb.value = b.p.b; U.Bm.value = b.r.mask; [0, 1, 2].forEach(i => { U['H' + i].value = m.H[i]; U['G' + i].value = m.G[i]; }); U.y0.value = Array.from({ length: N }, (_, i) => new THREE.Vector2(m.y[i * 2], m.y[i * 2 + 1]));
    for (const [M, z, bit] of sheets) { M.geometry.setAttribute('zA', A.r[z]); M.geometry.setAttribute('zB', b.r[z]); if (bit) M.geometry.setIndex(faces(A.r, B && B.r, bit)); }
    if (land) land.town(A);
  }
  async function show(stage, season, done, who, where) {
    const my = ++turn, w = SETS.includes(who) ? who : 'c'; await start();
    const [A, B, folk, La] = await Promise.all([load(stage, season, w), stage < 3 ? load(stage + 1, season, w).catch(() => null) : null, SG.CityFolk.dress(w), where && !(land && land.key === (where.key + season + w + S.mir)) ? SG.CityLand.make(where, { S, api, set: w, season, mirror: S.mir < 0 }).then(l => { l.key = where.key + season + w + S.mir; return l; }).catch(e => { console.warn('CityLand: ' + e.message); return null; }) : land]);
    if (my !== turn) { if (La && La !== land) La.dispose(); return false; }
    S.key = where ? where.key : who; const was3 = D3.want;
    S.folk = folk; S.st = stage; S.q = season; S.set = w; S.town = A; S.next = B;
    const moved = La !== land; if (moved) { if (land) { scene.remove(land.group); land.dispose(); } land = La; if (land) scene.add(land.group); }
    G.fill(0); for (const k of done || []) { G[KEY.indexOf(k)] = 1; if (stage === 1 && (k === 'recruit' || k === 'train')) G[2] = G[3] = 1; }
    S.grow = []; S.sweep = 0; sweepT = null; on = true; hov = -1; H.fill(0); wear(); if (moved) D3.key = ''; if (!was3 && !D3.show && D3.city && D3.key !== key3(lv3())) drop3(); if (was3 || D3.city) { await model().catch(() => {}); if (D3.show && land) land.round(true); }
    // 只留眼前用着的画
    const keep = [A.p.k, B && B.p.k]; for (const k in paint) if (!keep.includes(k)) { paint[k].then(p => { p.a.dispose(); p.b.dispose(); }, () => {}); delete paint[k]; }
    return true;
  }

  // ---------------------------------------------------------------- 镜头 --
  const FIT = () => { const w = Math.min(1.16, 1.1 * asp / AS); return [w, w * AS / asp]; }, OUT = () => { const [w, h] = FIT(); return Math.max(1, Math.min(1.9 / w, 1.56 / h)); };
  const EU = [-0.45, 1.45], EV = [-0.24, 1.34];
  function hold(g) {
    const [vw, vh] = FIT(), w = vw * g.u, h = vh * g.u, m = (a, b, v, s) => (b - a <= s ? (a + b) / 2 : clamp(v, a + s / 2, b - s / 2));
    // 平时不出原画太多，拉远了才看得到四周
    const k = smooth(0.85, OUT(), g.u), lo = (a, b) => a + (b - a) * k;
    g.x = m(lo(-0.12, EU[0]), lo(1.12, EU[1]), g.x, w); g.y = m(lo(-0.10, EV[0]), lo(1.08, EV[1]), g.y, h);
  }
  const _m = new THREE.Matrix4(), _e = new THREE.Euler(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _p = new THREE.Vector4();
  // ---------------------------------------------------------------- 立体的城：何时搭、何时化进化出 --
  // want 想看哪一种；show 眼前是不是模型；e 镜头离画家那里多远（0 就在那里，1 自由）；fade 前一种样子还剩多少
  const D3 = { city: null, key: '', job: null, want: false, show: false, e: 0, fade: 0, fog: 2.57, rig: null, off: 0, offG: 0, hold: 0, drift: 0 };
  const lv3 = () => Object.fromEntries(KEY.map((k, i) => [k, Math.min(3, S.st + (G[i] >= 1 ? 1 : 0))]));
  const key3 = lv => [S.set, S.q, S.key, S.mir, ...KEY.map(k => lv[k])].join();
  /** 眼前是模型时，升级就在模型里长：长好的正是画换新以后要的那一座，不必重搭。 */
  function raise3(zs, sec, at) { if (!D3.show || !D3.city) return; const lv = Object.assign({}, D3.city.levels); for (const k of zs) lv[k] = Math.min(3, S.st + 1); D3.key = key3(lv); D3.city.regrow(lv, zs, sec, null, at); }
  function model() {
    const lv = lv3(), key = key3(lv); if (!SG.City3D) return Promise.reject(new Error('no City3D')); if (D3.key === key && D3.job) return D3.job;
    D3.key = key; let seed = 11; for (const ch of String(S.key)) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483647;
    return (D3.job = SG.City3D.make({ set: S.set, feel: feel(), season: S.q, lv, seed, land, state: S, api }).then(c => { if (D3.key !== key || !on) { c.dispose(); return null; } if (D3.city) { scene.remove(D3.city.group); D3.city.dispose(); } D3.city = c; c.group.visible = false; scene.add(c.group); return c; }).catch(e => { console.warn('City3D: ' + e.message); D3.job = null; D3.key = ''; throw e; }));
  }
  function drop3() { D3.key = ''; D3.job = null; D3.show = D3.want = solid = false; D3.e = D3.fade = 0; if (D3.city) { scene.remove(D3.city.group); D3.city.dispose(); D3.city = null; } if (land) land.round(false); }
  /** 留住眼前这一帧，让它慢慢化开。 */
  function melt() { if (rev < 1) return; const R = SG.Gfx.renderer; render(R); veil.keep(); D3.fade = 1; }
  function step3(t, d) {
    if (D3.fade > 0) D3.fade = Math.max(0, D3.fade - d / 0.7);
    if (D3.want && !D3.show && D3.city && rev >= 0.98 && Math.abs(view.u - goal.u) + Math.abs(view.x - goal.x) + Math.abs(view.y - goal.y) < 0.02) { melt(); D3.show = true; D3.hold = 0.35; if (land) { land.round(true); } }
    if (D3.show) {
      if (D3.hold > 0) D3.hold -= d; else D3.e = clamp(D3.e + (D3.want ? d / 1.7 : -d / 1.5), 0, 1);
      if (!D3.want && D3.e <= 0) { aimCamera(); melt(); D3.show = false; if (land) { land.round(false); land.facing(0); } }
      if (D3.want) D3.rig.goal.yaw += D3.drift * d; D3.rig.step(d); D3.off += (D3.offG - D3.off) * (1 - Math.exp(-d * 4)); if (D3.city) D3.city.update(t, d, cam);
    }
  }
  function aimCamera() {
    const [vw, vh] = FIT(), sm = D3.e * D3.e * D3.e * (D3.e * (D3.e * 6 - 15) + 10), three = D3.show && D3.rig, L = (a, b) => a + (b - a) * sm; let w = vw * view.u, h = vh * view.u, X = view.x, Y = view.y, n = 0.12, f = 110;
    if (three) {
      // 画家的镜头也写成「看着哪里、多远、多斜」，两头直接过渡
      const a = D3.rig.HOME, b = D3.rig.view, yaw = L(0, b.yaw), pit = L(a.pit, b.pit), dd = a.d * Math.pow(b.d / a.d, sm), x = L(a.x, b.x), y = L(a.y, b.y), z = L(a.z, b.z), c = Math.cos(pit);
      cam.position.set(x + Math.sin(yaw) * c * dd, y + Math.sin(pit) * dd, z + Math.cos(yaw) * c * dd); const lo = D3.city.H(cam.position.x, cam.position.z) + 0.05; if (cam.position.y < lo) cam.position.y = lo;
      cam.quaternion.setFromEuler(_e.set(-pit, yaw, 0, 'YXZ')); w = L(w, vw); h = L(h, vh); X = L(X, 0.5 + D3.off * S.mir); Y = L(Y, 0.5); n = L(0.12, clamp(dd * 0.04, 0.015, 0.12)); D3.fog = L(2.57, Math.max(2.57, dd)); if (land) land.facing(yaw);
    } else { cam.position.set(0, CH, 0); cam.quaternion.setFromAxisAngle(_v.set(1, 0, 0), -TL); }
    win = [X, Y, w, h]; cam.updateMatrix(); cam.updateMatrixWorld(true);
    const l = (X - w / 2 - 0.5) * AS / F * n, r = (X + w / 2 - 0.5) * AS / F * n, tp = (0.5 - Y + h / 2) / F * n, b = (0.5 - Y - h / 2) / F * n;
    cam.projectionMatrix.makePerspective(l, r, tp, b, n, f); if (S.mir < 0) cam.projectionMatrix.premultiply(_m.makeScale(-1, 1, 1)); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.near = n; cam.far = f;
    const e = cam.matrixWorld.elements; S.right = [e[0], e[1], e[2]]; S.up = [e[4], e[5], e[6]];
  }
  const toScreen = (x, y, z) => { _p.set(x, y, z, 1).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix); return [_p.x / _p.w * 0.5 + 0.5, 0.5 - _p.y / _p.w * 0.5, _p.w > 0.02]; };
  /** 屏幕上一点的视线。 */
  const beam = (sx, sy) => { _w.set(sx * 2 - 1, 1 - sy * 2, 0.5).applyMatrix4(cam.projectionMatrixInverse).applyMatrix4(cam.matrixWorld).sub(cam.position).normalize(); return _w; };
  function hitGround(sx, sy) { const v = beam(sx, sy), p = cam.position, Hh = D3.city.H; for (let t = 0.05; t < 14; t += 0.05) { const y = p.y + v.y * t, x = p.x + v.x * t, z = p.z + v.z * t; if (y <= Hh(x, z)) return { x, y, z }; } return null; }
  const P3 = [0, 0, 0];
  function screen(x, y, z) { at(x / 100, y / 100, z, P3); return toScreen(P3[0], P3[1], P3[2]); }
  const spot = (x, y) => (cam ? screen(x, y, depth(x, y)) : [0.5, 0.5]);
  const inside = (x, y, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
  function pick(sx, sy) {
    if (!on) return null; if (D3.show) return D3.city.ray(cam.position, beam(sx, sy));
    for (const k of ['attack', 'appoint', 'search', 'smith', 'train', 'recruit', 'trade', 'farm', 'houses', 'build']) {
      const z = depth(...MARK[k][S.st - 1]);
      if (POLY[k][S.st - 1].some(p => { let mx = 0, my = 0; for (const a of p) { mx += a[0] / p.length; my += a[1] / p.length; } const zz = k === 'build' ? depth(mx, my) : z; return inside(sx, sy, p.map(a => screen(a[0], a[1], k === 'farm' || k === 'train' ? plane(a[1] / 100) : zz))); })) return k;
    }
    return null;
  }

  // ---------------------------------------------------------------- 墨色转场：留住前一帧，新的从里面化出来 --
  const veil = {
    tex: null, mesh: null, have: false,
    init() {
      this.mat = SG.Land.shader('varying vec2 s; void main() { s = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 0.0, 1.0 ); }', `
varying vec2 s; uniform sampler2D was; uniform float rv, has, xf;
void main() {
  if ( xf > 0.0 ) { gl_FragColor = vec4( texture2D( was, s ).rgb * xf, xf ); return; }
  float z = rv * 1.75 - .12 - length( ( s - .5 ) * vec2( 1.6, 1. ) ) - ( texture2D( lZ, s * vec2( .27, .18 ) ).r * .6 + texture2D( lZ, s * vec2( 1.2, .8 ) ).g * .4 ) * .42, a = 1. - smoothstep( .02, .26, z ); if ( a < .004 ) discard;
  vec3 ink = vec3( .05, .045, .04 ), c = mix( ink, texture2D( was, s ).rgb, has * ( 1. - smoothstep( -.10, .02, z ) ) ); gl_FragColor = vec4( c * a, a );
}`, Object.assign({}, SG.Land.BLEND, { depthTest: false }), { was: { value: null }, rv: { value: 0 }, has: { value: 0 }, xf: { value: 0 } });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 99; scene.add(this.mesh);
    },
    keep() {
      const R = SG.Gfx.renderer, z = R.getDrawingBufferSize(new THREE.Vector2()); if (this.tex) this.tex.dispose();
      this.tex = new THREE.FramebufferTexture(z.x, z.y); this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; R.setRenderTarget(null); R.copyFramebufferToTexture(new THREE.Vector2(0, 0), this.tex); this.have = true; this.mat.uniforms.was.value = this.tex; this.mat.uniforms.has.value = 1;
    },
    drop() { this.have = false; this.mat.uniforms.has.value = 0; if (this.tex) { this.tex.dispose(); this.tex = null; } this.mat.uniforms.was.value = null; },
  };
  /** 留住眼前这一帧（进城时是大地图，换季时是旧季的城）。 */
  function still() {
    if (!scene) return; const R = SG.Gfx.renderer;
    if (on) render(R); else R.render(SG.Gfx.scene, SG.Gfx.camera);
    veil.keep(); rev = 0; D3.fade = 0;
  }

  // ---------------------------------------------------------------- 每帧 --
  const NIGHT = [0.36, 0.44, 0.66], MIST = { fair: [0.72, 0.82, 0.88], gold: [0.88, 0.80, 0.66], rain: [0.62, 0.68, 0.72], winter: [0.80, 0.85, 0.91], autumn: [0.84, 0.80, 0.72], spring: [0.80, 0.84, 0.86] };
  let T = 0;
  function step(t, d) {
    if (!on) return false; T = t;
    const e = 1 - Math.exp(-d * rate); for (const k in goal) view[k] += (goal[k] - view[k]) * e;
    for (let i = 0; i < N; i++) H[i] += ((i === hov ? 1 : 0) - H[i]) * (1 - Math.exp(-d * 10));
    for (let i = S.grow.length - 1; i >= 0; i--) { const g = S.grow[i]; g.a += d / g.d; for (const z of g.z) G[z] = clamp(g.a, 0.001, 1); if (g.a >= 1) { S.grow.splice(i, 1); if (g.done) g.done(); } }
    if (sweepT) {
      sweepT.a += d / sweepT.d; S.sweep = clamp(sweepT.a, 0.001, 1);
      if (sweepT.a >= 1) {
        const f = sweepT.done; sweepT = null; S.town = S.next; S.next = null; S.sweep = 0; G.fill(0); S.st++; wear();
        if (S.st < 3) { const my = turn; load(S.st + 1, S.q, S.set).then(b => { if (my === turn && on) { S.next = b; wear(); } }).catch(() => {}); }
        if (f) f();
      }
    }
    lift *= Math.exp(-d * 2.6); step3(t, d); aimCamera(); if (land) land.update(t, d);
    folkMesh.visible = !sweepT && !!S.folk && !D3.show; if (folkMesh.visible) SG.CityFolk.update(t);
    return true;
  }
  let hour = 10;
  const U0 = ['pmK', 'pmT', 'pmWin', 'pmNit', 'pmWar'], U1 = ['pmTint', 'pmMist', 'pmEye', 'pmFog'], kept = {};
  function render(R) {
    if (!on || !scene) { if (SG.Gfx.scene) R.render(SG.Gfx.scene, SG.Gfx.camera); return; }
    const Q = SG.Land.U, U = S.U, n = S.night, mist = MIST[land ? land.sky : 'fair'], g4 = (v, a, o) => v.set(a[o], a[o + 1], a[o + 2], a[o + 3]);
    for (const k of U0) kept[k] = Q[k].value; for (const k of U1) { if (!own[k]) own[k] = Q[k].value.clone(); kept[k] = Q[k].value; Q[k].value = own[k]; }
    // 天光的颜色随时辰与季节
    const PM = SG.PaintMap, q = feel(), sk = PM && PM.sky ? PM.sky(hour, n, q, q, 0) : null, gd = sk ? sk.gold * 0.38 : 0, AMB = [1 + 0.09 * gd, 1 - 0.07 * gd, 1 - 0.25 * gd], E = sk ? sk.tint : [1, 1, 1];
    const tone = S.tone = grade.map((v, i) => v * E[i] * AMB[i] * (1 - n * (1 - NIGHT[i])));
    Q.pmWar.value = 0; Q.pmK.value = 0; Q.pmT.value = T; Q.pmWin.value = feel() === 3 ? 1 : 0; Q.pmNit.value = n; own.pmTint.set(...tone); own.pmMist.set(...mist.map((v, i) => v * (1 - n * (1 - NIGHT[i] * 0.55)))); own.pmEye.copy(cam.position); own.pmFog.set(D3.show ? D3.fog : 2.57, D3.show ? D3.fog + 46 : 46.9, 0.86);
    U.sweep.value = S.sweep; U.lift.value = lift; U.sway.value = feel() === 3 ? 0 : 1; U.duo.value = S.next && (S.sweep > 0 || G.some(x => x > 0)) ? 1 : 0; for (const i of [0, 1, 2]) { g4(U['g' + i].value, G, i * 4); g4(U['h' + i].value, H, i * 4); }
    const xf = D3.fade > 0 ? D3.fade * D3.fade * (3 - 2 * D3.fade) : 0; veil.mesh.visible = rev < 1 || xf > 0; veil.mat.uniforms.rv.value = rev; veil.mat.uniforms.xf.value = xf; if (rev >= 1 && xf <= 0 && veil.have) veil.drop();
    for (const [M] of sheets) M.visible = !D3.show; if (D3.city) { D3.city.group.visible = D3.show; if (D3.show) { D3.city.hover(H); D3.city.shade(R); } }
    try { R.render(scene, cam); } finally { for (const k of U0.concat(U1)) Q[k].value = kept[k]; }
  }

  // 看哪里：x、y 是画上的百分比 / 100，z 倍率（以整幅画为 1）
  function look(x, y, z, r) { goal = { x, y, u: 1 / z / 1.16 }; rate = r || 4.2; }
  function home(now) { goal = { x: 0.5, y: 0.47, u: 1 }; hold(goal); rate = 4.2; D3.offG = D3.drift = 0; if (now) { view = { ...goal }; if (D3.city || D3.job) drop3(); D3.want = solid = false; } else if (D3.rig && D3.want) D3.rig.go(D3.back || D3.rig.OPEN, 3, D3.city && D3.city.H); D3.back = null; }
  // 以屏幕上的一点为心放缩：那一点始终钉在指针下
  function zoom(f, sx, sy) {
    if (D3.show) { if (D3.want) D3.rig.zoom(f, f < 1 ? hitGround(sx, sy) : null, D3.city.H); return; }
    if (S.mir < 0) sx = 1 - sx; const [vw, vh] = FIT(), u = clamp(goal.u * f, 1 / 2, OUT()), X = goal.x + (sx - 0.5) * vw * goal.u, Y = goal.y + (sy - 0.5) * vh * goal.u;
    goal = { x: X - (sx - 0.5) * vw * u, y: Y - (sy - 0.5) * vh * u, u }; rate = 9; hold(goal);
  }
  function pan(dx, dy) { if (D3.show) { if (D3.want) D3.rig.pan(dx * S.mir, dy, D3.city.H); return; } const [vw, vh] = FIT(); goal.x -= dx * S.mir * vw * goal.u; goal.y -= dy * vh * goal.u; rate = 18; hold(goal); }
  /** 立体时拖动：绕着城转，想转几圈转几圈。 */
  function orbit(dx, dy) { if (!D3.want) return pan(-dx, dy); if (D3.show) D3.rig.orbit(-dx * S.mir, dy, D3.city.H); }
  function turn3d(v) {
    if (v === D3.want || v && !SG.City3D) return; D3.want = solid = v; if (!D3.rig) D3.rig = SG.City3D.rig();
    if (v) { home(); rate = 6; if (!D3.show) { D3.rig.start(); D3.rig.goal.yaw *= S.mir; Object.assign(D3.rig.view, D3.rig.goal); } model().catch(() => { D3.want = solid = false; }); }
    else { D3.offG = 0; D3.back = null; D3.rig.unwind(); goal = { x: 0.5, y: 0.47, u: 1 }; hold(goal); }
  }
  /** 走到一座建筑跟前；side：让到画面哪一边（签在另一边）。 */
  function focus(k, side) {
    const p = D3.city && D3.city.top(k); if (!p || !D3.show) return; const v = D3.rig.goal; D3.back = D3.back || { x: v.x, z: v.z, yaw: v.yaw, pit: v.pit, d: v.d };
    const near = { appoint: 1.9, build: 1.7, farm: 1.8, houses: 1.5, attack: 1.6, train: 1.4, recruit: 1.5 }[k] || 1.3; D3.offG = -(side || 0) * 0.17 * Math.min(1, asp / 1.5); D3.rig.go({ x: p[0], z: p[2], d: near, pit: 0.36 }, 3.2, D3.city.H);
  }
  /** 看全城（升格的时候）；turn：慢慢绕着看，每秒几弧度。 */
  function survey(turn) { if (!D3.show || !D3.city) return; const v = D3.rig.goal; D3.back = D3.back || { x: v.x, z: v.z, yaw: v.yaw, pit: v.pit, d: v.d }; D3.offG = 0; D3.drift = turn || 0; D3.rig.go({ x: D3.rig.OPEN.x, z: D3.rig.OPEN.z, d: 4.3, pit: 0.56 }, 2.2, D3.city.H); }
  /** 签立在哪里：画上是标好的点，立体时是那座建筑的顶。 */
  function sign(k) { const a = spot(...MARK[k][S.st - 1]); if (!D3.show || !D3.city) return [a[0], a[1], true]; const p = D3.city.top(k); if (!p) return [a[0], a[1], false]; const b = toScreen(...p), e = smooth(0, 0.35, D3.e); return D3.e <= 0 ? [a[0], a[1], true] : e < 1 && b[2] ? [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, true] : b; }

  const api = {
    KEY, MARK, POLY, N, SETS, BALMY, MONSOON, F, VH, AS, CH, KD, TL, WX, WY, WK, RAYS, at, far, plane, depth, smooth, clamp, feel, file, texture, store, extra, lean, tones: () => S.tone || [1, 1, 1],
    put(k, v, x) { store[k] = v; if (x) extra[k] = x; },
    start, show, step, render, still, pick, spot, sign, focus, survey, model, d3: D3, load: (s, q, w) => start().then(() => load(s, q, w)), look, home, zoom, pan, orbit, solid: turn3d,
    get is3d() { return D3.want; }, get turning() { return D3.want ? !(D3.show && D3.e >= 1) : D3.show; }, drift(v) { D3.drift = v; }, get ok() { return !!scene && !SG.Gfx.renderer.getContext().isContextLost(); }, get stage() { return S.st; }, get season() { return S.q; }, get on() { return on; }, get mirrored() { return S.mir < 0; }, get zoomed() { return goal.u < 0.9 || D3.want; }, get land() { return land; }, get state() { return S; }, get camera() { return cam; }, get scene() { return scene; },
    hide() { on = false; turn++; drop3(); if (land) { scene.remove(land.group); land.dispose(); land = null; } if (veil.have) veil.drop(); },
    size(w, h) { asp = w / h; hold(goal); hold(view); },
    parallax(x, y, k) { par = [S.mir * x, y, k]; },
    hover(k) { hov = k ? KEY.indexOf(k) : -1; },
    // 时辰（0 昼 … 1 夜）、左右反转、地方的底色
    dress(o) { if (o.night !== undefined) S.night = o.night; if (o.hour !== undefined) hour = o.hour; if (o.mirror !== undefined) S.mir = o.mirror ? -1 : 1; if (o.grade) grade = o.grade; if (o.reveal !== undefined) rev = o.reveal; },
    grow(k, d, done) { const i = KEY.indexOf(k), z = S.st === 1 && (i === 2 || i === 3) ? [2, 3] : k === 'attack' || k === 'build' ? [6, 7] : [i]; S.grow.push({ a: 0, d, z, done }); raise3(z.map(j => KEY[j]), d - 0.1); },
    rise(d, done) { sweepT = { a: 0, d, done }; if (D3.show && D3.city) { const c = D3.city.top('appoint') || [0, 0, 0], far = KEY.map(k => { const p = D3.city.top(k) || c; return Math.hypot(p[0] - c[0], p[2] - c[2]); }), m = Math.max(...far, 0.01); raise3(KEY, d - 0.1, far.map(v => v / m)); } },
    flash(v) { lift = v; }, mark(k) { return MARK[k][S.st - 1]; }, get window() { return win; }, get busy() { return S.grow.length > 0 || !!sweepT; }, grown(k) { return G[KEY.indexOf(k)] >= 1; },
  };
  SG.PaintCity = api;
})();
