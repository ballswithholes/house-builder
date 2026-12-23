'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 全屏水墨化（SG.InkPost）

   （玩家：喜欢单挑场地那种水墨 / 毛笔 / 书法的画风——整个游戏都要是这个风格。）
   三维画面（战略地图、战场、合战、城景、赛场）先照常画进一张离屏的图，再用一遍全屏着色器「画」到屏幕上：
     · 设色：青绿山水的调子——山坡石绿、峰顶石青、平野赭金，暗部偏黛、亮部偏金；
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
  // 第八版（青绿山水）：不再把画面罩成一层旧纸 + 满坡的竖墨纹（玩家：地图要好看、要更像游戏）。
  // 现在是「金彩青绿」的调子：石绿的山腰、石青的峰顶、赭金的平野，暗部偏黛、亮部偏金；墨线只勾轮廓，细而淡。
  const DEFAULTS = {
    amount: 1,          // 0 = 原画面，1 = 全部效果
    sat: 1.1,           // 彩度（1 = 原画面）
    contrast: 0.34,     // S 形反差
    gain: 1.03,         // 总亮度
    leaf: 0.6,          // 把偏黄的草地往青绿里拉
    toneS: 0.3,         // 暗部偏黛的程度
    toneH: 0.16,        // 亮部偏金的程度
    glow: 0.22,         // 亮处的柔光
    cun: 0,             // 陡坡上的竖向墨纹（旧画法，保留开关）
    slope: 0.1,         // 陡坡略沉
    line: 0.5,          // 墨线的浓度
    lineW: 1.05,        // 墨线的粗细（1080p 下的像素）
    edge0: 0.012, edge1: 0.05,    // 深度突变的门槛（相对深度）
    cline: 0.22,        // 色块边缘的积色
    wobble: 0.6,        // 墨线手绘的抖动（像素）
    stroke: 0.025,      // 色块里顺着一个方向的笔触
    mist: 0.62,         // 远处化入烟云的程度
    mist0: 0.4, mist1: 0.97,      // 烟云起止（相对远裁面的线性深度）
    sky: 1,             // 天：青金渐层 + 远山（0 = 保留原来的天）
    hills: 1,           // 远山剪影的浓度
    sun: 0.8,           // 朱日
    sunAz: -0.9, sunEl: 0.2,
    grain: 0.022,       // 绢纹
    blotch: 0.035,      // 浓淡
    vignette: 0.34,     // 四边略沉
    soften: 0.2,        // 色块化开
  };
  const params = Object.assign({}, DEFAULTS);
  // 主场景（没有压上别的画面时）：战略地图用缺省；战场共用主场景，四边少压一点。
  // （青绿的山色画在地形着色器里——js/art.js「青绿山水」；在这里按像素颜色挑山坡会把枯草、裸土切得斑斑驳驳）
  const MAP = {}, FIELD = { sat: 0.76, gain: 0.88, contrast: 0.42, leaf: 0.42, toneS: 0.5, toneH: 0.12, glow: 0.1, line: 0.7, stroke: 0.06, cline: 0.34, vignette: 0.36, soften: 0.28 };
  // 华夏之外还没有画：把三维的山河压成同一卷旧绢的调子——彩度收、笔触重，免得比画里的中原还鲜亮
  const FAR = { sat: 0.66, gain: 0.82, contrast: 0.42, leaf: 0.35, toneS: 0.55, toneH: 0.1, glow: 0.08, line: 0.8, lineW: 1.2, stroke: 0.07, cline: 0.4, grain: 0.035, blotch: 0.07, vignette: 0.4, soften: 0.35 };
  const sceneParams = () => { const g = SG.Game; return g && g.battleView ? FIELD : g && g.map && g.map.region === 'world' ? FAR : MAP; };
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
uniform float uAmount, uSat, uContrast, uGain, uLeaf, uToneS, uToneH, uGlow, uCun, uSlope, uLine, uLineW, uEdge0, uEdge1, uCline, uMist, uMist0, uMist1, uSky, uHills, uSun, uSunAz, uSunEl, uGrain, uBlotch, uVignette, uSoften, uWobble, uStroke;
const vec3 LUMA = vec3( 0.3, 0.59, 0.11 );
float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float vnoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash( i ), hash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hash( i + vec2( 0.0, 1.0 ) ), hash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
float fbm( vec2 p ) { float a = 0.5, s = 0.0; for ( int i = 0; i < 4; i ++ ) { s += a * vnoise( p ); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
vec3 viewPos( vec2 uv, float d ) { vec4 p = uProjInv * vec4( uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0 ); return p.xyz / p.w; }
float linZ( float d ) { return uOrtho > 0.5 ? mix( uNear, uFar, d ) : ( uNear * uFar ) / ( uFar - d * ( uFar - uNear ) ); }
// 设色：反差、彩度、草色往青绿里拉、暗部偏黛 / 亮部偏金
vec3 gradeOf( vec3 c ) {
  c = clamp( c * uGain, 0.0, 1.0 );
  float l = dot( c, LUMA );
  c = mix( vec3( l ), c, uSat );
  // 草色：红与绿接近、蓝少的（枯黄、橄榄黄）→ 减红加青；赭红的田、路（红明显多于绿）不动
  float yel = smoothstep( 0.02, 0.26, min( c.r, c.g ) - c.b ) * ( 1.0 - smoothstep( 0.0, 0.17, c.r - c.g ) );
  c = mix( c, c * vec3( 0.76, 0.97, 1.02 ) + vec3( 0.0, 0.0, 0.03 ), yel * uLeaf );
  c = clamp( c, 0.0, 1.0 );
  c = mix( c, c * c * ( 3.0 - 2.0 * c ), uContrast );
  l = dot( c, LUMA );
  c = mix( c, c * vec3( 0.7, 0.95, 1.16 ) + vec3( 0.0, 0.012, 0.03 ), ( 1.0 - smoothstep( 0.05, 0.5, l ) ) * uToneS );
  c = mix( c, c * vec3( 1.08, 1.02, 0.86 ), smoothstep( 0.5, 0.95, l ) * uToneH );
  return max( c, vec3( 0.0 ) );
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
  vec3 col = gradeOf( c );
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
    col = mix( col, col * vec3( 0.62, 0.72, 0.8 ), steep * uSlope );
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
  vec3 lineC = mix( vec3( 0.07, 0.11, 0.13 ), col * 0.32, 0.45 );                 // 线：黛墨里带一点本色
  col = mix( col, lineC, clamp( edge * dry, 0.0, 1.0 ) * uLine * nearK );
  // 柔光：亮处向外化一点
  if ( uGlow > 0.001 ) {
    vec3 gsum = vec3( 0.0 );
    for ( int i = 0; i < 8; i ++ ) { float a = float( i ) * 0.785398; float rr = ( mod( float( i ), 2.0 ) < 0.5 ? 7.0 : 13.0 ) * sc; gsum += max( texture2D( tColor, vUv + vec2( cos( a ), sin( a ) ) * px * rr ).rgb - 0.58, 0.0 ); }
    col += gsum / 8.0 * vec3( 1.1, 1.0, 0.8 ) * uGlow;
  }
  // ---- 天与烟云
  float mistK = smoothstep( uMist0, uMist1, z / uFar ) * uMist;
  vec3 paper = mix( vec3( 0.90, 0.91, 0.85 ), vec3( 0.80, 0.87, 0.86 ), 0.35 * fbm( vUv * 3.0 + 4.0 ) );   // 烟云：暖白里透一点青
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
    vec3 daySky = mix( vec3( 0.98, 0.90, 0.72 ), vec3( 0.50, 0.72, 0.76 ), smoothstep( 0.0, 0.62, t ) );   // 地平泛金 → 天青
    vec3 sky = mix( daySky, vec3( 0.10, 0.15, 0.25 ) + 0.10 * ( 1.0 - smoothstep( 0.0, 0.5, t ) ), nightK );
    // 朱日 / 素月（在最远的山后）
    vec3 sd = vec3( sin( uSunAz ) * cos( uSunEl ), sin( uSunEl ), cos( uSunAz ) * cos( uSunEl ) );
    float sa = acos( clamp( dot( dirW, sd ), - 1.0, 1.0 ) );
    vec3 orb = mix( mix( paper, vec3( 0.86, 0.27, 0.16 ), 0.86 ), vec3( 0.95, 0.94, 0.88 ), nightK );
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
      sky = mix( sky, mix( vec3( 0.10, 0.36, 0.44 ), vec3( 0.12, 0.34, 0.30 ), fi * 0.5 ) * mix( 1.0, 0.4, nightK ), under * tone * 1.5 * uHills * mix( 1.0, 1.5, nightK ) );   // 远山：石青在远、石绿在近
    }
    // 地平线上的一带烟云
    sky = mix( sky, mix( vec3( 0.97, 0.92, 0.80 ), vec3( 0.26, 0.31, 0.40 ), nightK ), ( 1.0 - smoothstep( 0.0, 0.07, abs( t ) ) ) * 0.6 );
    col = mix( col, sky, uSky );
  } else {
    col = mix( col, paper, mistK );
  }
  // ---- 纸：纤维 + 四边略沉（不水墨化的场景——单挑——也盖这一层）
  col = mix( c0, col, uAmount );
  float g = texture2D( tGrain, vUv * uRes / ( 256.0 * max( sc, 0.75 ) ) ).r;
  col *= 1.0 - uGrain * ( g - 0.5 ) * 2.0;
  vec2 vg = vUv - 0.5;
  col *= mix( vec3( 1.0 ), vec3( 0.42, 0.5, 0.56 ), smoothstep( 0.3, 1.05, dot( vg, vg ) * 2.2 ) * uVignette );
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
    PAPER, PAPER2, INK, ZHU, DEFAULTS, MAP, FIELD, params,
    enabled: true,
    get active() { return active; },
    begin(renderer, screen) {
      if (!this.enabled || dead || active || typeof THREE === 'undefined') return false;
      if (screen && screen.inkPost === false) return false;
      if (!screen && !wipeT0 && SG.PaintMap && SG.PaintMap.active) return false;   // 画中的天下本来就是画：只在墨色转场时经过这里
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
      const U = mat.uniforms, P = Object.assign({}, params, screen ? screen.inkParams : sceneParams());
      if (!screen && SG.PaintMap && SG.PaintMap.active) P.amount = 0;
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
