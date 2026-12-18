'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 全屏水墨化（SG.InkPost）

   （玩家：喜欢单挑场地那种水墨 / 毛笔 / 书法的画风——整个游戏都要是这个风格。）
   三维画面（战略地图、战场、合战、城景、赛场）先照常画进一张离屏的图，再用一遍全屏着色器「画」到屏幕上：
     · 设色：颜色降到淡彩，当作颜料罩在宣纸上（亮处透出纸色，暗处沉成墨色）——浅绛山水的调子；
     · 勾线：按深度的突变（轮廓、转折）勾墨线，线的浓淡粗细带一点飞白；
     · 晕染：色块略微化开，远处化入纸色的烟云（留白）；
     · 天：不画蓝天——天是留白的宣纸，地平线上是三层远山的淡墨剪影（随镜头转动）与一轮朱日；
     · 纸：宣纸的纤维与水痕的浓淡盖在最上面。
   SG.Gfx.render() 在画一帧的前后调 begin / end；自己已经是水墨画法的场景（单挑：画屏 + 描线人物）与
   自己管视口的场景（人物页的立像）用 screen.inkPost = false 跳过，或自己调 SG.InkPost.render(renderer, scene, camera)。

   公开接口
     SG.InkPost.enabled            总开关（地址栏 ?ink=0 关掉，对照用）
     SG.InkPost.begin(renderer, screen) → 是否接管了这一帧（接管后渲染进离屏图）
     SG.InkPost.end(renderer, camera, screen)  把离屏图水墨化画到屏幕
     SG.InkPost.render(renderer, scene, camera, screen?)  begin + render + end
     SG.InkPost.wipe(sec = 0.7)    墨色转场：画面先被墨盖住，再化开露出场景（SG.Gfx.pushScreen / popScreen、进出战场时调用）
     SG.InkPost.params             各项参数（调试时可改；见 DEFAULTS）；screen.inkParams 可逐场景覆盖
     SG.InkPost.PAPER / INK / ZHU  宣纸色、墨色、朱色（'#hex'，界面与画面共用）
   注意：游戏是 Gamma 工作流——离屏图里存的就是编码后的颜色，这里直接在编码后的颜色上作画，输出也不再转换。
   ========================================================================== */
(function () {
  const SG = (window.SG = window.SG || {});
  const PAPER = '#EFE6D2', PAPER2 = '#E2D5B8', INK = '#1E1A19', ZHU = '#B8392A';
  const DEFAULTS = {
    amount: 1,          // 0 = 原画面，1 = 全水墨
    sat: 0.88,          // 设色：保留多少彩度（第七版由 0.5 提到 0.88：画面不再灰淡）
    wash: 0.92,         // 颜料罩在纸上的浓度（1 = 颜色 × 纸色）
    lift: 0.4,          // 调子提亮的程度（中间调留给纸；第七版减半，颜色更实）
    cun: 0.75,          // 陡坡上的山石的墨纹（山石的竖向墨纹；第八版 0.5 → 0.75）
    slope: 0.26,        // 陡坡整体罩一层淡墨（山是墨色的，平地是淡彩）
    inkDark: 0.33,      // 暗处沉成墨色的门槛（亮度）
    line: 1,            // 墨线的浓度
    lineW: 1.6,         // 墨线的粗细（1080p 下的像素；第八版 1.15 → 1.6，笔线更像毛笔勾的）
    edge0: 0.009, edge1: 0.04,    // 深度突变的门槛（相对深度）
    cline: 0.55,        // 色块边缘的积色（水色画的边）
    wobble: 1.3,        // 墨线手绘的抖动（像素）
    stroke: 0.08,       // 色块里顺着一个方向的笔触（刷痕）
    mist: 0.6,          // 远处化入纸色的程度
    mist0: 0.42, mist1: 0.97,     // 烟云起止（相对远裁面的线性深度）
    sky: 1,             // 天：留白 + 远山（0 = 保留原来的天）
    hills: 1,           // 远山剪影的浓度
    sun: 0.75,          // 朱日
    sunAz: -0.9, sunEl: 0.2,
    grain: 0.1,         // 纸纹
    blotch: 0.08,       // 水痕的浓淡
    vignette: 0.12,     // 四边略沉（旧纸）
    soften: 0.75,       // 色块化开
  };
  const params = Object.assign({}, DEFAULTS);
  let wipeT0 = 0, wipeMs = 700;
  let rt = null, mat = null, quadScene = null, quadCam = null, grainTex = null, W = 0, H = 0, dead = false, active = false, prevRT = null;
  const _sz = (typeof THREE !== 'undefined') ? new THREE.Vector2() : null;

  const VS = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;
  const FS = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tColor; uniform sampler2D tDepth; uniform sampler2D tGrain;
uniform vec2 uRes; uniform vec3 uPaper; uniform vec3 uPaper2; uniform vec3 uInk; uniform vec3 uZhu;
uniform float uNear; uniform float uFar; uniform float uOrtho;
uniform mat4 uProjInv; uniform mat4 uCamWorld;
uniform float uWipe;
uniform float uAmount, uSat, uWash, uLift, uCun, uSlope, uInkDark, uLine, uLineW, uEdge0, uEdge1, uCline, uMist, uMist0, uMist1, uSky, uHills, uSun, uSunAz, uSunEl, uGrain, uBlotch, uVignette, uSoften, uWobble, uStroke;
const vec3 LUMA = vec3( 0.3, 0.59, 0.11 );
float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float vnoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash( i ), hash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hash( i + vec2( 0.0, 1.0 ) ), hash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
float fbm( vec2 p ) { float a = 0.5, s = 0.0; for ( int i = 0; i < 4; i ++ ) { s += a * vnoise( p ); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
vec3 viewPos( vec2 uv, float d ) { vec4 p = uProjInv * vec4( uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0 ); return p.xyz / p.w; }
float linZ( float d ) { return uOrtho > 0.5 ? mix( uNear, uFar, d ) : ( uNear * uFar ) / ( uFar - d * ( uFar - uNear ) ); }
// 颜色 → 罩在纸上的淡彩
vec3 washOf( vec3 c ) {
  float l = dot( c, LUMA );
  // 点景的重彩（朱红、桃红的花、旗）保留得多些：水墨画里设色只落在少数几处
  float chroma = max( max( c.r, c.g ), c.b ) - min( min( c.r, c.g ), c.b );
  float warm = smoothstep( 0.05, 0.2, c.r - max( c.g, c.b ) ) * ( 1.0 - smoothstep( 0.04, 0.14, c.g - c.b ) );   // 只要朱红、桃红一路（不含土黄的路、沙）
  vec3 w = mix( vec3( l ), c, mix( uSat, 0.92, smoothstep( 0.22, 0.45, chroma ) * warm ) );
  // 调子提亮：中间调多半留给纸（留白），只有暗处才着色、着墨
  float l2 = pow( smoothstep( 0.03, 0.78, l ), 0.72 );
  w *= mix( 1.0, l2 / max( l, 1e-3 ), uLift );
  vec3 onPaper = uPaper * mix( vec3( 1.0 ), min( w, vec3( 1.0 ) ), uWash );
  // 暗处沉成墨色（墨里仍留一点本色）
  float k = 1.0 - smoothstep( 0.0, uInkDark, l );
  return mix( onPaper, mix( uInk, onPaper, 0.35 ), k * 0.85 );
}
// 远山：一层山脊（az 方位、t = 仰角的正切）；返回 (浓度, 这层是否盖住)
float ridge( vec2 dir, float freq, float seed ) {
  vec2 p = dir * freq + seed;
  float n = fbm( p );
  float r = 1.0 - abs( 2.0 * vnoise( p * 2.7 + 3.1 ) - 1.0 );      // 尖峰
  return n * 0.7 + r * r * 0.3;
}
void main() {
  vec2 px = 1.0 / uRes;
  vec4 src = texture2D( tColor, vUv );
  vec3 c0 = src.rgb;
  float d = texture2D( tDepth, vUv ).x;
  float z = linZ( d );
  float sc = uRes.y / 1080.0;
  // ---- 色块化开：与四个斜邻取平均（只动颜色，不动线）
  vec2 o = px * 1.6 * sc;
  vec3 cb = 0.25 * ( texture2D( tColor, vUv + o ).rgb + texture2D( tColor, vUv - o ).rgb + texture2D( tColor, vUv + vec2( o.x, - o.y ) ).rgb + texture2D( tColor, vUv + vec2( - o.x, o.y ) ).rgb );
  vec3 c = mix( c0, cb, uSoften * 0.6 );
  vec3 col = washOf( c );
  bool isSky = d >= 0.99999;
  // 世界坐标与法线（由深度还原）：山石的墨纹、水痕都画在世界里（镜头移动时不在画面上滑）
  vec3 P0 = viewPos( vUv, d );
  vec3 wp = ( uCamWorld * vec4( P0, 1.0 ) ).xyz;
  // 水痕的浓淡（低频）
  float bl = isSky ? fbm( vUv * uRes / ( 190.0 * sc ) ) : fbm( wp.xz * 0.11 + wp.y * 0.05 );
  col *= 1.0 + uBlotch * ( bl - 0.5 ) * 2.0;
  // 笔触：色块里大致顺着一个斜向的刷痕（方向只微微摆动，转得多了会成一圈圈的等高线；画在世界里，镜头移动时不滑）
  if ( ! isSky ) {
    float ang = 0.62 + ( vnoise( wp.xz * 0.03 + 3.7 ) - 0.5 ) * 0.5;
    vec2 sd2 = vec2( cos( ang ), sin( ang ) );
    float across = dot( wp.xz, vec2( - sd2.y, sd2.x ) );
    float sk = vnoise( vec2( dot( wp.xz, sd2 ) * 0.5, across * 4.0 + wp.y * 2.0 ) ) * 0.65 + vnoise( vec2( dot( wp.xz, sd2 ) * 1.3, across * 11.0 ) + 5.1 ) * 0.35;
    col *= 1.0 + uStroke * ( sk - 0.5 ) * 2.0;
  }
  // ---- 墨线：深度的二阶差（平面上为零，轮廓与转折处非零）× 线性深度 = 相对的深度突变
  vec2 e = px * uLineW * sc;
  // 手绘的抖动：勾线时取样的位置随一张低频噪声偏一点（线随之弯曲、粗细不匀）
  vec2 jq = ( vec2( vnoise( vUv * uRes / ( 9.0 * sc ) ), vnoise( vUv * uRes / ( 9.0 * sc ) + 11.3 ) ) - 0.5 ) * px * uWobble * 2.0 * sc;
  vec2 q = vUv + jq;
  float dq = texture2D( tDepth, q ).x;
  float dl = texture2D( tDepth, q - vec2( e.x, 0.0 ) ).x, dr = texture2D( tDepth, q + vec2( e.x, 0.0 ) ).x;
  float du = texture2D( tDepth, q + vec2( 0.0, e.y ) ).x, dd = texture2D( tDepth, q - vec2( 0.0, e.y ) ).x;
  float dmin = min( min( dl, dr ), min( du, dd ) );
  // 陡坡：罩淡墨 + 山石的墨纹（沿坡向下的断续墨纹）
  if ( ! isSky ) {
    vec3 Pq = viewPos( q, dq );                    // 法线用与墨线同一组（抖动后的）取样
    vec3 Px = viewPos( q + vec2( e.x, 0.0 ), dr ) - Pq, Py = viewPos( q + vec2( 0.0, e.y ), du ) - Pq;
    vec3 Qx = Pq - viewPos( q - vec2( e.x, 0.0 ), dl ), Qy = Pq - viewPos( q - vec2( 0.0, e.y ), dd );
    if ( abs( Qx.z ) < abs( Px.z ) ) Px = Qx;
    if ( abs( Qy.z ) < abs( Py.z ) ) Py = Qy;
    vec3 nW = normalize( mat3( uCamWorld ) * cross( Px, Py ) );
    float steep = 1.0 - smoothstep( 0.5, 0.92, abs( nW.y ) );
    float st1 = vnoise( vec2( ( wp.x * 0.83 + wp.z * 0.56 ) * 2.4, wp.y * 0.5 ) ), st2 = vnoise( vec2( ( wp.x * 0.5 - wp.z * 0.87 ) * 5.5, wp.y * 1.1 ) + 7.3 );
    float cun = smoothstep( 0.5, 0.8, st1 ) * 0.7 + smoothstep( 0.55, 0.85, st2 ) * 0.5;
    col = mix( col, mix( col, uInk, 0.55 ), steep * uSlope );
    col = mix( col, uInk, clamp( cun, 0.0, 1.0 ) * steep * uCun );
  }
  float zn = linZ( min( d, dmin ) );
  float lap = abs( dl + dr + du + dd - 4.0 * dq );
  float rel = uOrtho > 0.5 ? lap * ( uFar - uNear ) / max( zn, 1e-3 ) : lap * zn * ( uFar - uNear ) / ( uFar * uNear );
  float edge = smoothstep( uEdge0, uEdge1, rel );
  // 色块的边：亮度的差（淡淡的积色，不是硬线）
  float l0 = dot( c0, LUMA );
  float lc = abs( dot( texture2D( tColor, vUv + vec2( e.x, 0.0 ) ).rgb, LUMA ) - dot( texture2D( tColor, vUv - vec2( e.x, 0.0 ) ).rgb, LUMA ) )
           + abs( dot( texture2D( tColor, vUv + vec2( 0.0, e.y ) ).rgb, LUMA ) - dot( texture2D( tColor, vUv - vec2( 0.0, e.y ) ).rgb, LUMA ) );
  float cedge = smoothstep( 0.08, 0.3, lc ) * uCline;
  // 飞白：线的浓淡随纸纹断续
  float dry = 0.55 + 0.6 * vnoise( vUv * uRes / ( 2.6 * sc ) ) ;
  float nearK = 1.0 - smoothstep( uMist0, uMist1, zn / uFar ) * 0.75;          // 远处的线淡
  col = mix( col, col * 0.78, cedge * nearK );
  col = mix( col, uInk, clamp( edge * dry, 0.0, 1.0 ) * uLine * nearK );
  // ---- 天与烟云
  float mistK = smoothstep( uMist0, uMist1, z / uFar ) * uMist;
  vec3 paper = mix( uPaper, uPaper2, 0.25 * fbm( vUv * 3.0 + 4.0 ) );
  if ( isSky && uSky > 0.0 ) {
    vec2 ndc = vUv * 2.0 - 1.0;
    vec4 pv = uProjInv * vec4( ndc, 1.0, 1.0 );
    vec3 dirW = normalize( mat3( uCamWorld ) * ( pv.xyz / pv.w ) );
    float hl = max( length( dirW.xz ), 1e-4 );
    float t = dirW.y / hl;                         // 仰角的正切
    vec2 hd = dirW.xz / hl;
    // 夜：画面下半（地面）暗时，天也罩成一片淡墨，朱日换成一轮素月
    float gl = ( dot( texture2D( tColor, vec2( 0.15, 0.14 ) ).rgb, LUMA ) + dot( texture2D( tColor, vec2( 0.5, 0.14 ) ).rgb, LUMA ) + dot( texture2D( tColor, vec2( 0.85, 0.14 ) ).rgb, LUMA )
               + dot( texture2D( tColor, vec2( 0.3, 0.3 ) ).rgb, LUMA ) + dot( texture2D( tColor, vec2( 0.7, 0.3 ) ).rgb, LUMA ) ) / 5.0;
    float nightK = 1.0 - smoothstep( 0.1, 0.3, gl );
    vec3 sky = mix( paper, paper * vec3( 0.3, 0.32, 0.38 ), nightK );
    // 朱日 / 素月（在最远的山后）
    vec3 sd = vec3( sin( uSunAz ) * cos( uSunEl ), sin( uSunEl ), cos( uSunAz ) * cos( uSunEl ) );
    float sa = acos( clamp( dot( dirW, sd ), - 1.0, 1.0 ) );
    vec3 orb = mix( mix( paper, uZhu, 0.78 ), vec3( 0.95, 0.94, 0.88 ), nightK );
    sky = mix( sky, orb, ( 1.0 - smoothstep( 0.05, 0.058, sa ) ) * uSun );
    sky = mix( sky, mix( sky, orb, 0.6 ), ( 1.0 - smoothstep( 0.05, 0.16, sa ) ) * 0.14 * uSun );
    // 三层远山：远的淡而高，近的浓而低；每层自山脊向下化入烟云
    for ( int i = 0; i < 3; i ++ ) {
      float fi = float( i );
      float h = ( 0.30 - 0.085 * fi ) * ridge( hd, 2.2 + 1.7 * fi, 11.0 + 23.0 * fi ) + 0.035 - 0.02 * fi;
      float under = smoothstep( h + 0.004, h - 0.004, t );
      float body = smoothstep( h - ( 0.2 - 0.04 * fi ), h, t );          // 山脚化开
      float tone = ( 0.16 + 0.17 * fi ) * mix( 0.25, 1.0, body );
      // 山体上几笔竖向的淡墨纹
      tone *= 0.85 + 0.3 * vnoise( vec2( atan( hd.x, hd.y ) * ( 60.0 + 30.0 * fi ), t * 40.0 ) );
      sky = mix( sky, mix( paper, uInk, 0.82 ) * mix( 1.0, 0.45, nightK ), under * tone * uHills * mix( 1.0, 1.6, nightK ) );
    }
    // 地平线上的一带烟云
    sky = mix( sky, mix( paper, paper * vec3( 0.42, 0.44, 0.5 ), nightK ), ( 1.0 - smoothstep( 0.0, 0.07, abs( t ) ) ) * 0.6 );
    col = mix( col, sky, uSky );
  } else {
    col = mix( col, paper, mistK );
  }
  // ---- 纸：纤维 + 四边略沉（不水墨化的场景——单挑——也盖这一层）
  col = mix( c0, col, uAmount );
  float g = texture2D( tGrain, vUv * uRes / ( 256.0 * max( sc, 0.75 ) ) ).r;
  col *= 1.0 - uGrain * ( g - 0.5 ) * 2.0;
  vec2 vg = vUv - 0.5;
  col = mix( col, col * ( uPaper2 / uPaper ) * 0.9, smoothstep( 0.35, 0.95, dot( vg, vg ) * 2.2 ) * uVignette );
  // ---- 墨色转场：一片墨盖住画面，再自一侧化开（uWipe：1 全盖住 → 0 化尽）；边缘是化开的淡墨
  if ( uWipe > 0.001 ) {
    float n = fbm( vUv * vec2( 3.2, 2.2 ) + 9.0 ) * 0.58 + fbm( vUv * vec2( 15.0, 7.0 ) + 2.0 ) * 0.14 + ( 1.0 - vUv.x ) * 0.28;
    float th = 1.02 - uWipe * 1.3;
    float a = smoothstep( th - 0.03, th + 0.2, n );
    vec3 inkc = mix( mix( paper, uInk, 0.5 ), uInk * ( 0.9 + 0.5 * g ), smoothstep( 0.15, 0.85, a ) );
    col = mix( col, inkc, a );
  }
  gl_FragColor = vec4( col, 1.0 );
}`;

  function makeGrain() {
    // 宣纸：细颗粒 + 几百根短纤维（灰度，可平铺）
    const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
    const ctx = cv.getContext('2d'), img = ctx.createImageData(S, S);
    let seed = 20240601;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < S * S; i++) { const v = 128 + (rnd() - 0.5) * 60; img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
    ctx.putImageData(img, 0, 0);
    ctx.lineCap = 'round';
    for (let i = 0; i < 420; i++) {
      const x = rnd() * S, y = rnd() * S, a = rnd() * Math.PI, l = 5 + rnd() * 16, dark = rnd() < 0.5;
      ctx.strokeStyle = dark ? 'rgba(70,70,70,' + (0.18 + rnd() * 0.22) + ')' : 'rgba(215,215,215,' + (0.2 + rnd() * 0.25) + ')';
      ctx.lineWidth = 0.6 + rnd() * 0.9;
      for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) {       // 跨边的纤维在对边补上（可平铺）
        ctx.beginPath(); ctx.moveTo(x + ox, y + oy);
        ctx.quadraticCurveTo(x + ox + Math.cos(a) * l * 0.5 + (rnd() - 0.5) * 4, y + oy + Math.sin(a) * l * 0.5 + (rnd() - 0.5) * 4, x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l);
        ctx.stroke();
      }
    }
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true;
    return t;
  }
  const v3 = hex => { const c = new THREE.Color(hex); return new THREE.Vector3(c.r, c.g, c.b); };

  function ensure(renderer) {
    if (dead) return false;
    renderer.getDrawingBufferSize(_sz);
    const w = Math.max(2, Math.round(_sz.x)), h = Math.max(2, Math.round(_sz.y));
    try {
      if (!mat) {
        grainTex = makeGrain();
        const U = {
          tColor: { value: null }, tDepth: { value: null }, tGrain: { value: grainTex }, uRes: { value: new THREE.Vector2(w, h) },
          uPaper: { value: v3(PAPER) }, uPaper2: { value: v3(PAPER2) }, uInk: { value: v3(INK) }, uZhu: { value: v3(ZHU) },
          uWipe: { value: 0 }, uNear: { value: 0.5 }, uFar: { value: 700 }, uOrtho: { value: 0 }, uProjInv: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
        };
        for (const k in DEFAULTS) U['u' + k.charAt(0).toUpperCase() + k.slice(1)] = { value: DEFAULTS[k] };
        mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VS, fragmentShader: FS, depthTest: false, depthWrite: false, fog: false, toneMapped: false });
        mat.name = 'SG.InkPost';
        quadScene = new THREE.Scene();
        quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
        m.frustumCulled = false;
        quadScene.add(m);
      }
      if (!rt || w !== W || h !== H) {
        if (rt) { rt.depthTexture.dispose(); rt.dispose(); }
        W = w; H = h;
        const depth = new THREE.DepthTexture(W, H);
        depth.type = THREE.UnsignedIntType;
        rt = new THREE.WebGLRenderTarget(W, H, { samples: 4, depthBuffer: true, stencilBuffer: false, depthTexture: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
        rt.texture.name = 'SG.InkPost.color';
        mat.uniforms.uRes.value.set(W, H);
      }
    } catch (e) { console.warn('SG.InkPost', e); dead = true; return false; }
    return true;
  }

  const InkPost = {
    PAPER, PAPER2, INK, ZHU, DEFAULTS, params,
    enabled: true,
    get active() { return active; },
    begin(renderer, screen) {
      if (!this.enabled || dead || active || typeof THREE === 'undefined') return false;
      if (screen && screen.inkPost === false) return false;
      if (!ensure(renderer)) return false;
      prevRT = renderer.getRenderTarget();
      renderer.setRenderTarget(rt);
      active = true;
      return true;
    },
    end(renderer, camera, screen) {
      if (!active) return;
      active = false;
      renderer.setRenderTarget(prevRT);
      const U = mat.uniforms, P = screen && screen.inkParams ? Object.assign({}, params, screen.inkParams) : params;
      for (const k in DEFAULTS) U['u' + k.charAt(0).toUpperCase() + k.slice(1)].value = P[k];
      U.tColor.value = rt.texture; U.tDepth.value = rt.depthTexture;
      // 墨色转场的进度：先全盖住一小会儿，再缓缓化开
      if (wipeT0) {
        const t = (performance.now() - wipeT0) / wipeMs;
        if (t >= 1) { wipeT0 = 0; U.uWipe.value = 0; }
        else { const k = Math.max(0, (t - 0.12) / 0.88); U.uWipe.value = 1 - k * k * (3 - 2 * k); }
      } else U.uWipe.value = 0;
      if (camera) {
        U.uNear.value = camera.near; U.uFar.value = camera.far; U.uOrtho.value = camera.isOrthographicCamera ? 1 : 0;
        U.uProjInv.value.copy(camera.projectionMatrixInverse); U.uCamWorld.value.copy(camera.matrixWorld);
      }
      const keepAuto = renderer.autoClear, keepShadow = renderer.shadowMap.autoUpdate;
      renderer.autoClear = false; renderer.shadowMap.autoUpdate = false;
      try { renderer.render(quadScene, quadCam); }
      finally { renderer.autoClear = keepAuto; renderer.shadowMap.autoUpdate = keepShadow; }
    },
    /** 墨色转场：从现在起画面被墨盖住，sec 秒内化开（场景切换的那一刻调用）。减少动态时不做。 */
    wipe(sec) {
      try { if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (e) { /* 忽略 */ }
      if (!this.enabled || dead) return;
      wipeT0 = performance.now(); wipeMs = Math.max(120, (sec || 0.7) * 1000);
    },
    get wiping() { return !!wipeT0; },
    render(renderer, scene, camera, screen) {
      const on = this.begin(renderer, screen);
      try { renderer.render(scene, camera); }
      finally { if (on) this.end(renderer, camera, screen); }
    },
  };
  try { if (typeof location !== 'undefined' && /[?&]ink=0\b/.test(location.search)) InkPost.enabled = false; } catch (e) { /* 忽略 */ }
  SG.InkPost = InkPost;
})();
