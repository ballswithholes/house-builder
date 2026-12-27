/* ==== js/ink-post.js ==== */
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

;
/* ==== js/art.js ==== */
'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 渲染基础
   ← View/Art.cs（材质、程序化纹理、低多边形网格工具、常用模型）
   ← Resources/Shaders/*.shader（LowPoly 半兰伯特、Water、Sky、Unlit、Additive）
   ← Core/Game.cs SetupWorld()（太阳、三色环境光、雾、天空盒、阴影）

   第三版（DESIGN-V3 §1：平滑、细致）新增 / 改进：
     MeshBuilder.triN(a, b, c, na, nb, nc, ca, cb?, cc?)   逐顶点法线与颜色的三角形（正反面按法线自动确定）
     MeshBuilder.sphere(center, radius(数或 Vector3), col, detail = 1, { seed, rough, top, flat, bottomShade })   平滑（可起伏的）椭球
     MeshBuilder.lathe(base, [[r, y, col?, sharp?], …], seg, col, { capTop, capBottom })   平滑旋转体（穹顶、塔、帐、树冠层）
     MeshBuilder.smoothCylinder(bottom, r0, r1, h, seg, col, cap)   MeshBuilder.tube(points, radii, seg, col, capEnd)
     MeshBuilder.chineseRoof(...)   参数不变；改为凹曲屋面、翼角起翘、平滑法线并加鸱吻（所有用到它的场景一起变得细致）
     Models.tree(...)               参数不变；平滑树干与圆润树冠
     Gfx.terrainDetail() / terrainDetailGen()   程序化地形细节纹理（草、土、沙纹、岩石、农田地块、犁沟）
     Gfx.masonryMaterial(near?, far?)   城池砖石材质（墙面错缝砖、坡面筒瓦、平顶方砖，按世界坐标程序化，随距离淡出）
     Gfx.terrainMaterial(opts)      地形着色器（LowPoly 光照之上按坡度 / 高度 / 群落混合草地、泥土、农田、沙、
                                    三平面投影岩石、雪、海床，再乘凹凸遮蔽）。opts.maps → 战略地图的数据纹理版；
                                    缺省为顶点版：顶点色 = 群落底色，attribute vec4 aMat = (沙, 岩石倾向, 雪, 1 − 农田)
   原有接口（Gfx.lowPoly / newLowPoly / water / unlit / additive、MeshBuilder 的平面着色方法、Models.soldier / commander / city）不变。

   颜色约定：关闭 three.js 的颜色管理，按 Unity「Gamma 空间」工作——
   C# 里的颜色数字（new Color(r,g,b)、'#rrggbb'）原样作为顶点色 / 材质色使用，
   输出不做 sRGB 编码。因此 new THREE.Color(r,g,b)、SG.Gfx.color(...)、
   十六进制字符串三者含义一致，各模块无需关心色彩空间。
   ========================================================================== */
(function () {
  const SG = window.SG;
  const M = SG.M;

  if (THREE.ColorManagement) THREE.ColorManagement.enabled = false;

  // ------------------------------------------------------------- 颜色工具 --
  // color(r, g, b) | color('#hex' | 'rgb()/rgba()' | 名称) | color([r,g,b(,a)]) | color({r,g,b}) | color(THREE.Color)
  function color(a, g, b) {
    if (typeof a === 'number' && typeof g === 'number') return new THREE.Color(a, g, b);
    if (typeof a === 'number') return new THREE.Color(a); // 0xrrggbb
    if (a && a.isColor) return a.clone();
    if (Array.isArray(a)) return new THREE.Color(a[0], a[1], a[2]);
    if (typeof a === 'string') {
      const m = /^\s*rgba?\(([^)]+)\)\s*$/i.exec(a);
      if (m) {
        const p = m[1].split(/[\s,\/]+/).filter(s => s.length).map(parseFloat);
        return new THREE.Color(p[0] / 255, p[1] / 255, p[2] / 255);
      }
      return new THREE.Color(a);
    }
    if (a && typeof a.r === 'number') return new THREE.Color(a.r, a.g, a.b);
    return new THREE.Color(1, 1, 1);
  }
  // 解析颜色并取出透明度（Unity Color 的 a 分量）
  function colorAlpha(a, g, b, alpha) {
    if (typeof a === 'number' && typeof g === 'number') return { color: new THREE.Color(a, g, b), a: alpha === undefined ? 1 : alpha };
    if (Array.isArray(a)) return { color: new THREE.Color(a[0], a[1], a[2]), a: a.length > 3 ? a[3] : 1 };
    if (typeof a === 'string') {
      const m = /^\s*rgba?\(([^)]+)\)\s*$/i.exec(a);
      if (m) {
        const p = m[1].split(/[\s,\/]+/).filter(s => s.length).map(parseFloat);
        return { color: new THREE.Color(p[0] / 255, p[1] / 255, p[2] / 255), a: p.length > 3 ? p[3] : 1 };
      }
      if (/^#[0-9a-f]{8}$/i.test(a)) return { color: new THREE.Color(a.slice(0, 7)), a: parseInt(a.slice(7, 9), 16) / 255 };
      return { color: new THREE.Color(a), a: 1 };
    }
    if (a && typeof a.r === 'number') return { color: new THREE.Color(a.r, a.g, a.b), a: typeof a.a === 'number' ? a.a : 1 };
    return { color: new THREE.Color(1, 1, 1), a: 1 };
  }
  // Art.Shade：k>0 向白色插值，k<0 向黑色插值
  function shade(c, k) {
    const s = (c && c.isColor) ? c : color(c);
    if (k >= 0) return new THREE.Color(s.r + (1 - s.r) * Math.min(1, k), s.g + (1 - s.g) * Math.min(1, k), s.b + (1 - s.b) * Math.min(1, k));
    const t = 1 - Math.min(1, -k);
    return new THREE.Color(s.r * t, s.g * t, s.b * t);
  }
  // Color.Lerp
  function lerpColor(a, b, t) {
    t = M.clamp01(t);
    return new THREE.Color(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t);
  }

  // ------------------------------------------------------------- 程序化纹理 --
  function alphaTexture(n, alphaAt) {
    const data = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const i = (y * n + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = 255;
        data[i + 3] = Math.round(M.clamp01(alphaAt(x, y, n)) * 255);
      }
    const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  }
  let softDot = null, ring = null;
  function softDotTexture() {
    if (softDot) return softDot;
    softDot = alphaTexture(64, (x, y, n) => {
      const d = Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (n / 2);
      const a = M.clamp01(1 - d);
      return a * a;
    });
    return softDot;
  }
  // 圆环纹理（选择光圈）
  function ringTexture() {
    if (ring) return ring;
    ring = alphaTexture(128, (x, y, n) => {
      const d = Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (n / 2);
      let a = M.clamp01(1 - Math.abs(d - 0.82) / 0.12);
      a = a * a + M.clamp01(0.8 - d) * 0.18;
      return a;
    });
    return ring;
  }

  // 可平铺的涟漪法线贴图（RG = 斜率），供水面高光使用；mipmap 让远处自然变平
  let ripple = null;
  function rippleTexture() {
    if (ripple) return ripple;
    const N = 128, rnd = SG.SeededRandom(1234);
    const hgt = new Float32Array(N * N);
    for (const [period, amp] of [[8, 1], [16, 0.5], [32, 0.25]]) {
      const lat = new Float32Array(period * period);
      for (let i = 0; i < lat.length; i++) lat[i] = rnd.nextDouble();
      const cell = N / period;
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const gx = x / cell, gy = y / cell, ix = Math.floor(gx), iy = Math.floor(gy);
          let fx = gx - ix, fy = gy - iy;
          fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
          const x0 = ix % period, x1 = (ix + 1) % period, y0 = iy % period, y1 = (iy + 1) % period;
          const a = lat[y0 * period + x0], b = lat[y0 * period + x1], c = lat[y1 * period + x0], d = lat[y1 * period + x1];
          hgt[y * N + x] += amp * ((a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy);
        }
    }
    const sl = new Float32Array(N * N * 2);
    let mx = 1e-6;
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const sx = hgt[y * N + (x + 1) % N] - hgt[y * N + (x + N - 1) % N];
        const sy = hgt[((y + 1) % N) * N + x] - hgt[((y + N - 1) % N) * N + x];
        sl[(y * N + x) * 2] = sx; sl[(y * N + x) * 2 + 1] = sy;
        mx = Math.max(mx, Math.abs(sx), Math.abs(sy));
      }
    const data = new Uint8Array(N * N * 4);
    for (let i = 0; i < N * N; i++) {
      data[i * 4] = Math.round((sl[i * 2] / mx * 0.5 + 0.5) * 255);
      data[i * 4 + 1] = Math.round((sl[i * 2 + 1] / mx * 0.5 + 0.5) * 255);
      data[i * 4 + 2] = 128; data[i * 4 + 3] = 255;
    }
    ripple = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    ripple.wrapS = ripple.wrapT = THREE.RepeatWrapping;
    ripple.magFilter = THREE.LinearFilter;
    ripple.minFilter = THREE.LinearMipmapLinearFilter;
    ripple.generateMipmaps = true;
    ripple.needsUpdate = true;
    return ripple;
  }

  // ------------------------------------------------------------- 共享 uniform --
  const shared = {
    time: { value: 0 },
    equator: { value: new THREE.Color() },      // 三色环境光的「地平线」色（已乘强度）
    shadowStrength: { value: 0.55 },            // Unity sun.shadowStrength
  };

  // ------------------------------------------------------------- LowPoly 材质 --
  // Lambert + 半兰伯特（ndl = (n·l·0.5+0.5)²·1.15）+ 三色环境光 + 阴影强度 + 自发光 / 闪白
  const CH = THREE.ShaderChunk;
  const LP_LIGHTS_PARS = CH.lights_pars_begin.replace(
    'vec3 irradiance = mix( hemiLight.groundColor, hemiLight.skyColor, hemiDiffuseWeight );',
    'vec3 irradiance = dotNL >= 0.0 ? mix( sgEquator, hemiLight.skyColor, dotNL ) : mix( sgEquator, hemiLight.groundColor, - dotNL );');
  const LP_LAMBERT_PARS = CH.lights_lambert_pars_fragment.replace(
    'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );',
    'float sgHL = dot( geometryNormal, directLight.direction ) * 0.5 + 0.5;\n\tfloat dotNL = sgHL * sgHL * 1.15;');
  const LP_SHADOW_PARS = CH.shadowmap_pars_fragment.split('return shadow;').join('return mix( 1.0, shadow, sgShadowStrength );');
  const LP_HEADER = 'uniform float sgEmission;\nuniform float sgFlash;\nuniform vec3 sgFlashColor;\nuniform vec3 sgEquator;\nuniform float sgShadowStrength;\n';

  function lowPolyCompile(shader) {
    const u = this.sg;
    shader.uniforms.sgEmission = u.emission;
    shader.uniforms.sgFlash = u.flash;
    shader.uniforms.sgFlashColor = u.flashColor;
    shader.uniforms.sgEquator = shared.equator;
    shader.uniforms.sgShadowStrength = shared.shadowStrength;
    shader.fragmentShader = LP_HEADER + shader.fragmentShader
      .replace('#include <lights_pars_begin>', LP_LIGHTS_PARS)
      .replace('#include <lights_lambert_pars_fragment>', LP_LAMBERT_PARS)
      .replace('#include <shadowmap_pars_fragment>', LP_SHADOW_PARS)
      .replace('#include <color_fragment>', '#include <color_fragment>\n\tvec3 sgBase = diffuseColor.rgb;\n\tdiffuseColor.rgb = mix( diffuseColor.rgb, sgFlashColor, sgFlash );')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += sgBase * sgEmission + sgFlashColor * ( sgFlash * 0.6 );');
  }

  class LowPolyMaterial extends THREE.MeshLambertMaterial {
    constructor(params) {
      super(Object.assign({ vertexColors: true }, params || {}));
      this.sg = { emission: { value: 0 }, flash: { value: 0 }, flashColor: { value: new THREE.Color(1, 1, 1) } };
      this.onBeforeCompile = lowPolyCompile;
    }
    // _Emission：顶点色 × emission 叠加为自发光
    get emission() { return this.sg.emission.value; }
    set emission(v) { this.sg.emission.value = v; }
    // _Flash / _FlashColor：受击闪白
    get flash() { return this.sg.flash.value; }
    set flash(v) { this.sg.flash.value = v; }
    get flashColor() { return this.sg.flashColor.value; }
    set flashColor(c) { this.sg.flashColor.value = color(c); }
    copy(src) {
      super.copy(src);
      this.sg = {
        emission: { value: src.sg ? src.sg.emission.value : 0 },
        flash: { value: src.sg ? src.sg.flash.value : 0 },
        flashColor: { value: src.sg ? src.sg.flashColor.value.clone() : new THREE.Color(1, 1, 1) },
      };
      this.onBeforeCompile = lowPolyCompile;
      return this;
    }
  }

  // ------------------------------------------------------------- 水面材质 --
  const WATER_VS = `
uniform float uTime;
uniform float uAmp;
varying vec3 vWorld;
varying float vShore;
#include <fog_pars_vertex>
void main() {
  vec4 w = modelMatrix * vec4( position, 1.0 );
  float ux = w.x;
  float uz = - w.z;   // Unity 坐标
  float h = sin( uTime * 1.3 + ux * 0.55 + uz * 0.35 ) * 0.6 + sin( uTime * 0.9 - ux * 0.27 + uz * 0.71 ) * 0.4;
#ifdef USE_COLOR
  vShore = color.r;
  float waveK = 1.0 - color.g;   // 顶点色 g = 1：远海不做顶点起伏（避免与细网格拼接处出现裂缝）
#else
  vShore = 0.0;
  float waveK = 1.0;
#endif
  w.y += h * uAmp * waveK;
  vWorld = w.xyz;
  vec4 mvPosition = viewMatrix * w;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
  const WATER_FS = `
uniform float uTime;
uniform float uAmp;
uniform float uAlpha;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform vec3 uSheenDir;
uniform vec3 uSheenColor;
uniform vec3 uSkyColor;
uniform sampler2D uRipple;
varying vec3 vWorld;
varying float vShore;
#include <common>
#include <fog_pars_fragment>
void main() {
  float ux = vWorld.x;
  float uz = - vWorld.z;
  float t = uTime;
  float a1 = t * 1.3 + ux * 0.55 + uz * 0.35;
  float a2 = t * 0.9 - ux * 0.27 + uz * 0.71;
  float dx = cos( a1 ) * 0.33 - cos( a2 ) * 0.11;
  float dz = cos( a1 ) * 0.21 + cos( a2 ) * 0.28;
  // Unity 法线 (-dx·A·4, 1, -dz·A·4)，转换到 three（z 取反）
  vec3 n = normalize( vec3( - dx * uAmp * 4.0, 1.0, dz * uAmp * 4.0 ) );
  float shore = saturate( vShore );
  // 闪光点；远处一个周期不足几个像素时淡出，避免摩尔纹
  float fw = max( fwidth( ux * 3.1 ), fwidth( uz * 2.7 ) );
  float sparkle = sin( ux * 3.1 + t * 2.0 ) * sin( uz * 2.7 - t * 1.7 );
  vec3 albedo = mix( uDeep, uShallow, shore ) + saturate( sparkle - 0.85 ) * 0.6 * ( 1.0 - smoothstep( 0.3, 0.9, fw ) );
  vec3 V = normalize( cameraPosition - vWorld );
  // 高光用的法线：正弦波 + 两层滚动的涟漪贴图（不规则，远处 mip 自动变平）
  vec2 r1 = texture2D( uRipple, vec2( ux, uz ) * 0.045 + vec2( t * 0.012, t * 0.008 ) ).rg * 2.0 - 1.0;
  vec2 r2 = texture2D( uRipple, vec2( ux, uz ) * 0.093 + vec2( - t * 0.010, t * 0.015 ) ).rg * 2.0 - 1.0;
  vec2 rip = ( r1 + r2 * 0.7 ) * 0.17;
  vec3 ns = normalize( vec3( - dx * uAmp * 2.0 + rip.x, 1.0, dz * uAmp * 2.0 - rip.y ) );
  // BlinnPhong（Specular 0.35 → 指数 44.8，Gloss 0.8，_SpecColor 0.5）
  vec3 L = normalize( uSunDir );
  float ndl = max( dot( n, L ), 0.0 );
  float spec = pow( max( dot( ns, normalize( L + V ) ), 0.0 ), 44.8 ) * 0.8;
  vec3 col = albedo * ( uSunColor * ndl + uAmbient ) + uSunColor * 0.5 * spec;
  // 风格化：掠射角天空反射 + 朝天空盒太阳方向的柔和光带与碎光
  vec3 up = vec3( 0.0, 1.0, 0.0 );
  float fres = pow( 1.0 - max( dot( up, V ), 0.0 ), 5.0 );
  vec3 S = normalize( uSheenDir );
  float glow = pow( max( dot( reflect( - V, up ), S ), 0.0 ), 10.0 );
  float glint = pow( max( dot( ns, normalize( S + V ) ), 0.0 ), 60.0 );
  col = mix( col, uSkyColor, fres * 0.45 ) + uSheenColor * ( glow * 0.16 + glint * 0.26 );
  // 岸边浪花
  float foam = smoothstep( 0.86, 0.99, shore ) * ( 0.55 + 0.45 * sin( t * 1.6 + ( ux + uz ) * 0.9 + shore * 18.0 ) );
  col = mix( col, vec3( 0.93, 0.95, 0.92 ), foam * 0.22 );
  float alpha = mix( uAlpha, uAlpha * 0.75, shore );
  gl_FragColor = vec4( col, alpha );
  #include <fog_fragment>
}`;

  // ------------------------------------------------------------- 天空 --
  const SKY_VS = `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
  gl_Position = p.xyww;
}`;
  const SKY_FS = `
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uBottom;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
varying vec3 vDir;
void main() {
  vec3 d = normalize( vDir );
  float y = d.y;
  vec3 c = y > 0.0 ? mix( uHorizon, uTop, pow( clamp( y, 0.0, 1.0 ), 0.55 ) ) : mix( uHorizon, uBottom, clamp( - y * 3.0, 0.0, 1.0 ) );
  float s = clamp( dot( d, normalize( uSunDir ) ), 0.0, 1.0 );
  c += uSunColor * ( pow( s, 64.0 ) * 0.9 + pow( s, 6.0 ) * 0.18 );
  gl_FragColor = vec4( c, 1.0 );
}`;

  // ------------------------------------------------------------- Gfx --
  // 光照参数（Game.SetupWorld）。three 的物理光强需乘 π；EXPOSURE 把 Unity 的数值映射到合适的亮度。
  const SUN_COLOR = [1, 0.94, 0.84];
  const SUN_INTENSITY = 1.15;
  const AMB_SKY = [0.62, 0.68, 0.8], AMB_EQUATOR = [0.58, 0.56, 0.5], AMB_GROUND = [0.32, 0.3, 0.26];
  const EXPOSURE_SUN = 0.75, EXPOSURE_AMB = 0.56;
  const FOG_COLOR = [0.86, 0.84, 0.78];

  // Unity Quaternion.Euler(48, -35, 0) * forward = 光线方向；指向太阳的方向取反后转换到 three（z 取反）
  function unityEulerForward(pitchDeg, yawDeg) {
    const p = pitchDeg * M.deg2rad, y = yawDeg * M.deg2rad;
    return { x: Math.sin(y) * Math.cos(p), y: -Math.sin(p), z: Math.cos(y) * Math.cos(p) };
  }
  const sunFwd = unityEulerForward(48, -35);
  const SUN_DIR = new THREE.Vector3(-sunFwd.x, -sunFwd.y, sunFwd.z).normalize(); // three：指向太阳

  const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _ndc = new THREE.Vector2();
  const _ray = new THREE.Raycaster();
  const _basis = new THREE.Matrix4(), _bx = new THREE.Vector3(), _by = new THREE.Vector3(), _bz = new THREE.Vector3();
  const _origin = new THREE.Vector3(0, 0, 0), _up = new THREE.Vector3(0, 1, 0);

  const Gfx = {
    // 四季（SG.SeasonFx 每帧写入）：x 秋 y 冬 z 春 w 夏，0–1；box = 地图内框（sgP 坐标：x, -z），树冠按纬度积雪
    season: { u: { value: new THREE.Vector4(0, 0, 0, 0) }, box: { value: new THREE.Vector4(-100, -100, 100, 100) } },
    renderer: null, scene: null, camera: null, sun: null, hemi: null, sky: null,
    container: null, time: 0, sunDir: SUN_DIR.clone(),
    width: 1, height: 1, rect: { left: 0, top: 0, width: 1, height: 1 },
    // 自适应画质：持续掉帧（平均 > 28ms）时依次降低像素比、阴影贴图尺寸。设为 false 关闭
    autoQuality: true, maxPixelRatio: 2,
    _lowPoly: null, _water: null, _t0: 0, _perf: { last: 0, acc: 0, n: 0 },
    _screens: [],

    // ---- 全屏场景栈（攻击画面、单挑等）----
    // screen = { scene, camera, update?(dt), render?(renderer), resize?(w, h) }
    // 栈顶有场景时只渲染栈顶场景（主场景暂停绘制），并隐藏世界标签层（城名、部队名牌）。
    pushScreen(screen) {
      this._screens.push(screen);
      this._fitScreen(screen);
      this._syncScreenClass();
      // 场景切换：墨色转场（人物页的立像只是叠在地图上的一块，不算换场景）
      if (SG.InkPost && SG.InkPost.wipe && !(screen && screen.isCharStage)) SG.InkPost.wipe(0.7);
      return screen;
    },
    popScreen(screen) {
      const i = this._screens.indexOf(screen);
      if (i >= 0) this._screens.splice(i, 1);
      this._syncScreenClass();
      if (i >= 0 && SG.InkPost && SG.InkPost.wipe && !(screen && screen.isCharStage)) SG.InkPost.wipe(0.6);
    },
    topScreen() { return this._screens.length ? this._screens[this._screens.length - 1] : null; },
    _fitScreen(s) {
      const cam = s && s.camera;
      if (cam && cam.isPerspectiveCamera) { cam.aspect = this.width / this.height; cam.updateProjectionMatrix(); }
      if (s && typeof s.resize === 'function') s.resize(this.width, this.height);
    },
    _syncScreenClass() {
      try { document.documentElement.classList.toggle('sg-screen-active', this._screens.length > 0); } catch (e) { /* 无 DOM */ }
    },

    init(container) {
      container = container || document.body;
      this.container = container;
      const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.maxPixelRatio));
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // Gamma 工作流：颜色原样输出
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      const cv = renderer.domElement;
      cv.style.display = 'block';
      cv.style.width = '100%';
      cv.style.height = '100%';
      cv.style.touchAction = 'none';
      cv.style.outline = 'none';
      cv.style.userSelect = 'none';
      cv.style.webkitUserSelect = 'none';
      cv.style.webkitTouchCallout = 'none';
      cv.style.webkitTapHighlightColor = 'rgba(0,0,0,0)';
      cv.setAttribute('tabindex', '-1');
      container.appendChild(cv);
      this.renderer = renderer;

      const scene = new THREE.Scene();
      scene.background = color(FOG_COLOR);
      scene.fog = new THREE.Fog(color(FOG_COLOR), 90, 320);
      this.scene = scene;

      this.camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.5, 700);
      this.camera.position.set(60, 80, 40);
      this.camera.lookAt(60, 0, -50);
      scene.add(this.camera);

      // 太阳
      const sun = new THREE.DirectionalLight(color(SUN_COLOR), SUN_INTENSITY * Math.PI * EXPOSURE_SUN);
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.bias = -0.0006;
      sun.shadow.normalBias = 0.035;
      const sc = sun.shadow.camera;
      sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60; sc.near = 1; sc.far = 420;
      scene.add(sun);
      scene.add(sun.target);
      this.sun = sun;

      // 三色环境光（天空 / 地平线 / 地面），地平线色由着色器补丁实现
      const hemi = new THREE.HemisphereLight(color(AMB_SKY), color(AMB_GROUND), Math.PI * EXPOSURE_AMB);
      hemi.position.set(0, 1, 0);
      scene.add(hemi);
      this.hemi = hemi;
      this.equatorColor = color(AMB_EQUATOR);

      // 天空穹顶（Sky.shader；_SunDir 使用材质默认值 (0.3,0.4,0.85)）
      const skyMat = new THREE.ShaderMaterial({
        uniforms: {
          uTop: { value: color(0.32, 0.55, 0.86) },
          uHorizon: { value: color(0.93, 0.88, 0.78) },
          uBottom: { value: color(0.55, 0.62, 0.66) },
          uSunDir: { value: new THREE.Vector3(0.3, 0.4, -0.85).normalize() },
          uSunColor: { value: color(1, 0.9, 0.7) },
        },
        vertexShader: SKY_VS, fragmentShader: SKY_FS,
        side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
      });
      const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), skyMat);
      sky.frustumCulled = false;
      sky.renderOrder = -100000;
      sky.matrixAutoUpdate = true;
      scene.add(sky);
      this.sky = sky;
      this._skyBase = { top: skyMat.uniforms.uTop.value.clone(), horizon: skyMat.uniforms.uHorizon.value.clone(), bottom: skyMat.uniforms.uBottom.value.clone(), sun: skyMat.uniforms.uSunColor.value.clone() };

      // 低多边形工具包（js/lowpoly.js，SG.LP）接入：LP 着色器自行编码 sRGB（本渲染器线性输出 = Gamma 工作流）；
      // 主场景的氛围（SG.Gfx.mood）用同一套 DayNight 关键帧同时驱动 LP 材质与原有的 Lambert / 地形 / 水面材质（正午 = 原样）。
      this._initMood();

      this._t0 = performance.now();
      this.resize();
      const onResize = () => this.resize();
      window.addEventListener('resize', onResize);
      window.addEventListener('orientationchange', () => setTimeout(onResize, 120));
      if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);
      if (window.ResizeObserver) new ResizeObserver(onResize).observe(container);
      this.setShadowFocus(new THREE.Vector3(60, 0, -50), 80);
      return renderer;
    },

    resize() {
      if (!this.renderer) return;
      const c = this.container;
      const w = Math.max(1, (c && c.clientWidth) || window.innerWidth);
      const h = Math.max(1, (c && c.clientHeight) || window.innerHeight);
      const pr = Math.min(window.devicePixelRatio || 1, this.maxPixelRatio);
      if (this.renderer.getPixelRatio() !== pr) this.renderer.setPixelRatio(pr);
      if (w !== this.width || h !== this.height || this.renderer.domElement.width !== Math.round(w * pr)) {
        this.renderer.setSize(w, h, false);
        this.width = w; this.height = h;
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        for (const s of this._screens) this._fitScreen(s);
      }
      if (SG.LP) SG.LP.setViewport(Math.round(w * pr), Math.round(h * pr), 1080, 1.0);
      this._updateRect();
    },
    _updateRect() {
      const r = this.renderer.domElement.getBoundingClientRect();
      this.rect = { left: r.left, top: r.top, width: r.width || this.width, height: r.height || this.height };
    },

    // 让阴影相机始终覆盖可见区域；按阴影贴图像素对齐以避免平移时闪烁
    setShadowFocus(center, radius) {
      if (!this.sun) return;
      if (!(radius > 0)) radius = this.camera.position.distanceTo(center) * 0.95;
      radius = Math.ceil(M.clamp(radius, 16, 170) / 4) * 4;
      const sun = this.sun, size = sun.shadow.mapSize.x;
      const texel = (2 * radius) / size;
      const sunDir = this.sunDir || SUN_DIR;
      _basis.lookAt(sunDir, _origin, _up);
      _basis.extractBasis(_bx, _by, _bz);
      const px = center.dot(_bx), py = center.dot(_by);
      const sx = Math.round(px / texel) * texel - px, sy = Math.round(py / texel) * texel - py;
      _v.copy(center).addScaledVector(_bx, sx).addScaledVector(_by, sy);
      const D = 220;
      sun.target.position.copy(_v);
      sun.position.copy(_v).addScaledVector(sunDir, D);
      sun.target.updateMatrixWorld();
      sun.updateMatrixWorld();
      const sc = sun.shadow.camera;
      if (sc.right !== radius || sc.far !== D + radius * 2) {
        sc.left = -radius; sc.right = radius; sc.top = radius; sc.bottom = -radius;
        sc.near = 1; sc.far = D + radius * 2;
        sc.updateProjectionMatrix();
      }
    },

    // 世界坐标 → 视口 CSS 像素
    worldToScreen(p) {
      const cam = this.camera;
      _v.copy(p).applyMatrix4(cam.matrixWorldInverse);
      const inFront = _v.z < -cam.near;
      _v2.copy(p).project(cam);
      const r = this.rect;
      return {
        x: r.left + (_v2.x * 0.5 + 0.5) * r.width,
        y: r.top + (-_v2.y * 0.5 + 0.5) * r.height,
        visible: inFront && _v.z > -cam.far,
        dist: (this.eye || cam.position).distanceTo(p),
      };
    },
    // 视口 CSS 像素 → 世界射线
    screenRay(x, y) {
      this._updateRect();
      const r = this.rect;
      _ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
      this.camera.updateMatrixWorld();
      _ray.setFromCamera(_ndc, this.camera);
      return _ray.ray.clone();
    },

    render() {
      if (!this.renderer) return;
      if (this._worse) { this._worse = false; this.degrade(); }   // 改画布大小会清空画面：只在画之前改，否则闪一帧空白
      this.time = (performance.now() - this._t0) / 1000;
      shared.time.value = this.time;
      if (SG.LP) SG.LP.setTime(this.time);
      shared.equator.value.copy(this.equatorColor).multiplyScalar(this.hemi.intensity);
      const top = this.topScreen();
      // 全屏水墨化（js/ink-post.js）：这一帧先画进离屏图，画完再水墨化到屏幕；自己是水墨画法 / 自己管视口的场景（inkPost = false）不接管
      const ink = SG.InkPost && SG.InkPost.begin(this.renderer, top) ? SG.InkPost : null;
      try {
        if (top) {
          if (typeof top.render === 'function') top.render(this.renderer);
          else this.renderer.render(top.scene, top.camera);
        } else {
          // 地图自己画影子：阴影图不重画
          const pm = SG.PaintMap && SG.PaintMap.active ? SG.PaintMap : null, sm = this.renderer.shadowMap;
          if (pm) { this.sky.visible = false; sm.autoUpdate = false; } else this.sky.visible = true;
          this.sky.position.copy(this.camera.position);
          this.renderer.render(this.scene, this.camera);
          sm.autoUpdate = true;
        }
      } finally {
        if (ink) ink.end(this.renderer, top && top.camera ? top.camera : this.camera, top);
      }
      this._trackPerf();
    },
    _trackPerf() {
      const now = performance.now(), p = this._perf;
      if (this.autoQuality && p.last && now - this._t0 > 4000) {
        const dt = now - p.last;
        // 长帧也计入（截到 1 秒）；最近 8 帧有 5 帧超过 150 毫秒则立刻降一档
        p.acc += Math.min(dt, 1000); p.n++;
        p.slow = ((p.slow || 0) << 1 | (dt > 150 ? 1 : 0)) & 0xff;
        let k = 0; for (let b = p.slow; b; b >>= 1) k += b & 1;
        if (k >= 5) { this._worse = true; p.slow = 0; p.acc = 0; p.n = 0; }
        else if (p.n >= 120) { if (p.acc / p.n > 28) this._worse = true; p.acc = 0; p.n = 0; }
      }
      p.last = now;
    },
    // 降一档画质；已是最低时返回 false
    degrade() {
      if (this.maxPixelRatio > 1 && (window.devicePixelRatio || 1) > 1 && this.renderer.getPixelRatio() > 1) {
        this.maxPixelRatio = Math.max(1, Math.min(this.maxPixelRatio, window.devicePixelRatio || 1) - 0.25);
        this.resize();
        return true;
      }
      const sh = this.sun.shadow;
      if (sh.mapSize.x > 1024) {
        sh.mapSize.set(1024, 1024);
        if (sh.map) { sh.map.dispose(); sh.map = null; }
        return true;
      }
      return false;
    },

    // ----------------------------------------------------------- 氛围 --
    // 主场景的时间氛围（SG.LP.Mood，见 js/lowpoly.js）。各场景调用：
    //   SG.Gfx.setMood('dawn' | 'morning' | 'noon' | 'afternoon' | 'golden' | 'dusk' | 'night' | 小时数) → mood.state
    //   SG.Gfx.addLamp([x,y,z], { color, intensity, range, nightOnly, halo, haloSize, flicker }) → lamp；removeLamp(lamp)；setLampLit(lamp, on)
    //   SG.Gfx.newMood(scene, opts) → 全屏场景（单挑、攻城等 pushScreen 的独立 scene）自己的 LP.Mood（自带太阳与天光）
    //   SG.Gfx.mood（LP.Mood）/ SG.Gfx.moodState()
    // 正午即原有画面（太阳、三色环境光、雾、天空、水面原值）；其他时刻按 Lanternvale 关键帧的比例缩放原有材质的光照，
    // LP 材质则直接得到 Lanternvale 的光照（金色时刻提亮、夜色调、暖色灯池）。阴影方向随太阳移动（setShadowFocus）。
    _initMood() {
      if (!SG.LP || !SG.LP.Mood) { this.mood = null; return; }
      const LP = SG.LP;
      LP.setOutputEncoded(true);
      this.mood = new LP.Mood(this.scene, {
        sun: this.sun, hemi: this.hemi, positionSun: false, baseDir: [SUN_DIR.x, SUN_DIR.y, SUN_DIR.z],
        legacy: {
          sunColor: SUN_COLOR, sunIntensity: SUN_INTENSITY * Math.PI * EXPOSURE_SUN, skyColor: AMB_SKY, groundColor: AMB_GROUND,
          hemiIntensity: Math.PI * EXPOSURE_AMB, equator: this.equatorColor, equatorBase: AMB_EQUATOR, shadowUniform: shared.shadowStrength, shadowBase: 0.55,
        },
        fog: { base: FOG_COLOR, background: true }, fogMax: 0.85, shadowStrength: 0.7, maxLamps: 6,
      });
      this.mood.set('noon');
      this.sunDir = SUN_DIR.clone();
    },
    setMood(what) {
      if (!this.mood) return null;
      this.mood.set(what);
      const d = this.mood.state.dir;
      this.sunDir = new THREE.Vector3(d[0], d[1], d[2]).normalize();
      this._moodExtras();
      return this.mood.state;
    },
    moodState() { return this.mood ? this.mood.state : null; },
    // 天空穹顶与水面跟随氛围（正午 = 原值）
    _moodExtras() {
      const st = this.mood && this.mood.state;
      if (!st) return;
      const noon = SG.LP.moodAt(12.5);
      const ratio = (a, b) => [0, 1, 2].map(k => (b[k] > 1e-4 ? a[k] / b[k] : 0));
      const rs = ratio(st.sunCol, noon.sunCol).map(v => v * st.sunI / noon.sunI), rk = ratio(st.sky, noon.sky).map(v => v * st.ambI / noon.ambI);
      const deep = st.deepK || 0, golden = st.golden || 0;
      if (this.sky && this._skyBase) {
        const u = this.sky.material.uniforms, b = this._skyBase, fog = st.fog || [b.horizon.r, b.horizon.g, b.horizon.b];
        u.uTop.value.setRGB(b.top.r * rk[0], b.top.g * rk[1], b.top.b * rk[2]).lerp(color(0.05, 0.07, 0.17), deep);
        u.uHorizon.value.setRGB(fog[0], fog[1], fog[2]);
        u.uBottom.value.setRGB(b.bottom.r * rk[0], b.bottom.g * rk[1], b.bottom.b * rk[2]);
        u.uSunColor.value.setRGB(b.sun.r * rs[0], b.sun.g * rs[1], b.sun.b * rs[2]).lerp(color(1, 0.72, 0.42), golden * 0.6).multiplyScalar(1 - 0.85 * deep);
        u.uSunDir.value.copy(this.sunDir || SUN_DIR);
      }
      if (this._water && this._waterBase) {
        const u = this._water.uniforms, b = this._waterBase;
        u.uSunColor.value.setRGB(b.sun.r * rs[0], b.sun.g * rs[1], b.sun.b * rs[2]);
        u.uAmbient.value.setRGB(b.amb.r * rk[0], b.amb.g * rk[1], b.amb.b * rk[2]);
        u.uSheenColor.value.setRGB(b.sheen.r * rs[0], b.sheen.g * rs[1], b.sheen.b * rs[2]).lerp(color(1, 0.78, 0.5), golden * 0.5);
        u.uSkyColor.value.copy(b.sky).lerp(color(...(st.fog || [b.sky.r, b.sky.g, b.sky.b])), 0.5 * Math.max(golden, deep));
        u.uDeep.value.copy(b.deep).multiplyScalar(1 - 0.55 * deep);
        u.uShallow.value.copy(b.shallow).multiplyScalar(1 - 0.55 * deep);
        u.uSunDir.value.copy(this.sunDir || SUN_DIR);
      }
    },
    addLamp(pos, opts) { return this.mood ? this.mood.addLamp(Array.isArray(pos) ? pos : [pos.x, pos.y, pos.z], opts) : null; },
    removeLamp(lamp) { if (this.mood && lamp) this.mood.removeLamp(lamp); },
    setLampLit(lamp, on) { if (this.mood && lamp) this.mood.setLampLit(lamp, on); },
    newMood(scene, opts) { return SG.LP && SG.LP.Mood ? new SG.LP.Mood(scene, opts) : null; },

    // ----------------------------------------------------------- 材质 --
    lowPoly() {
      if (!this._lowPoly) this._lowPoly = new LowPolyMaterial();
      return this._lowPoly;
    },
    newLowPoly() { return new LowPolyMaterial(); },
    water() {
      if (this._water) return this._water;
      const sunC = color(SUN_COLOR).multiplyScalar(SUN_INTENSITY * EXPOSURE_SUN);
      const amb = color(AMB_SKY).multiplyScalar(EXPOSURE_AMB);
      this._water = new THREE.ShaderMaterial({
        uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
          uAmp: { value: 0.08 },
          uAlpha: { value: 0.86 },
          uDeep: { value: color(0.07, 0.27, 0.48) },
          uShallow: { value: color(0.25, 0.7, 0.75) },
          uSunDir: { value: SUN_DIR.clone() },
          uSunColor: { value: sunC },
          uAmbient: { value: amb },
          uSheenDir: { value: new THREE.Vector3(0.3, 0.4, -0.85).normalize() },
          uSheenColor: { value: color(1, 0.93, 0.78) },
          uSkyColor: { value: color(0.8, 0.84, 0.86) },
          uRipple: { value: null },
        }]),
        vertexShader: WATER_VS, fragmentShader: WATER_FS,
        transparent: true, depthWrite: false, fog: true, vertexColors: true,
        extensions: { derivatives: true },
      });
      this._water.uniforms.uTime = shared.time;
      this._water.uniforms.uRipple.value = rippleTexture();
      this._waterBase = { sun: this._water.uniforms.uSunColor.value.clone(), amb: this._water.uniforms.uAmbient.value.clone(), sky: this._water.uniforms.uSkyColor.value.clone(), sheen: this._water.uniforms.uSheenColor.value.clone(), deep: this._water.uniforms.uDeep.value.clone(), shallow: this._water.uniforms.uShallow.value.clone() };
      if (this.mood && this.mood.state && this.mood.state.hour !== 12.5) this._moodExtras();
      return this._water;
    },
    // Unlit.shader：顶点无关，颜色 × 贴图，半透明，不写深度，双面，深度偏移 -1,-1
    unlit(c, texture, opacity) {
      const ca = colorAlpha(c);
      return new THREE.MeshBasicMaterial({
        color: ca.color, map: texture || null, transparent: true,
        opacity: opacity === undefined ? ca.a : opacity,
        depthWrite: false, side: THREE.DoubleSide, fog: false,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      });
    },
    // Additive.shader：柔光点 × 颜色，叠加混合。kind: 'mesh'（默认）| 'points' | 'sprite'
    additive(c, kind, size) {
      const ca = colorAlpha(c);
      const common = {
        color: ca.color, map: softDotTexture(), transparent: true, opacity: ca.a,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      };
      if (kind === 'points') return new THREE.PointsMaterial(Object.assign(common, { size: size || 1, sizeAttenuation: true }));
      if (kind === 'sprite') return new THREE.SpriteMaterial(common);
      return new THREE.MeshBasicMaterial(Object.assign(common, { side: THREE.DoubleSide }));
    },
    get ringTexture() { return ringTexture(); },
    get softDotTexture() { return softDotTexture(); },
    shade, color, lerpColor,

    mesh(geometry, material, opts) {
      const o = opts || {};
      const m = new THREE.Mesh(geometry, material);
      m.castShadow = o.castShadow !== undefined ? o.castShadow : true;
      m.receiveShadow = o.receiveShadow !== undefined ? o.receiveShadow : true;
      return m;
    },
    // 释放一个对象树的几何体（共享材质不释放）
    disposeTree(obj) {
      if (!obj) return;
      obj.traverse(o => { if (o.geometry && !o.userData.sharedGeometry) o.geometry.dispose(); });
      if (obj.parent) obj.parent.remove(obj);
    },
  };

  // ------------------------------------------------------------- MeshBuilder --
  // 平面着色网格构建器：每个三角形独立顶点 + 面法线 + 顶点色。
  // 输入为 Unity 坐标（左手系，z 向北），内部转换为 three 坐标 (x, y, -z)。
  // 镜像会使环绕方向反转，因此逐三角形按 (a, c, b) 输出，使 C# 中的正面在 three 中仍为正面。
  class MeshBuilder {
    constructor() {
      this.pos = []; this.nor = []; this.col = []; this.uvs = [];
      this.M = null;          // 可选 THREE.Matrix4（Unity 坐标系下先变换再转换）
      this.hasUV = false;
    }
    get count() { return this.pos.length / 3; }
    clear() { this.pos.length = 0; this.nor.length = 0; this.col.length = 0; this.uvs.length = 0; }

    _p(p) {
      if (this.M) { _v.set(p.x, p.y, p.z).applyMatrix4(this.M); return { x: _v.x, y: _v.y, z: -_v.z }; }
      return { x: p.x, y: p.y, z: -p.z };
    }
    static _rgb(c) {
      if (c && typeof c.r === 'number') return c;
      return color(c);
    }
    _emit(A, B, C, c, uA, uB, uC) {
      // 法线 = (B-A)×(C-A)（此处 A,B,C 已是 three 坐标且为输出顺序）
      const ux = B.x - A.x, uy = B.y - A.y, uz = B.z - A.z;
      const vx = C.x - A.x, vy = C.y - A.y, vz = C.z - A.z;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (l > 1e-12) { nx /= l; ny /= l; nz /= l; } else { nx = 0; ny = 1; nz = 0; }
      const P = this.pos, N = this.nor, K = this.col, U = this.uvs;
      P.push(A.x, A.y, A.z, B.x, B.y, B.z, C.x, C.y, C.z);
      N.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
      K.push(c.r, c.g, c.b, c.r, c.g, c.b, c.r, c.g, c.b);
      U.push(uA[0], uA[1], uB[0], uB[1], uC[0], uC[1]);
    }
    tri(a, b, c, col) {
      const A = this._p(a), B = this._p(b), C = this._p(c);
      this._emit(A, C, B, MeshBuilder._rgb(col), UV00, UV01, UV10);
    }
    quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col); }
    // 带 UV 的平面四边形（用于透明贴图面片）：a(0,0) b(0,1) c(1,1) d(1,0)
    flatQuad(a, b, c, d, col) {
      this.hasUV = true;
      const k = MeshBuilder._rgb(col);
      const A = this._p(a), B = this._p(b), C = this._p(c), D = this._p(d);
      this._emit(A, C, B, k, UV00, UV11, UV01);
      this._emit(A, D, C, k, UV00, UV10, UV11);
    }
    box(center, size, col, topShade) {
      if (topShade === undefined) topShade = 0.08;
      col = MeshBuilder._rgb(col);
      const hx = size.x * 0.5, hy = size.y * 0.5, hz = size.z * 0.5, cx = center.x, cy = center.y, cz = center.z;
      const p0 = v3(cx - hx, cy - hy, cz - hz), p1 = v3(cx + hx, cy - hy, cz - hz), p2 = v3(cx + hx, cy - hy, cz + hz), p3 = v3(cx - hx, cy - hy, cz + hz);
      const q0 = v3(cx - hx, cy + hy, cz - hz), q1 = v3(cx + hx, cy + hy, cz - hz), q2 = v3(cx + hx, cy + hy, cz + hz), q3 = v3(cx - hx, cy + hy, cz + hz);
      this.quad(q0, q3, q2, q1, shade(col, topShade));
      this.quad(p0, q0, q1, p1, col);
      this.quad(p1, q1, q2, p2, col);
      this.quad(p2, q2, q3, p3, col);
      this.quad(p3, q3, q0, p0, col);
      this.quad(p0, p1, p2, p3, shade(col, -0.3));
    }
    // 棱柱 / 圆柱（低段数）
    cylinder(bottom, r0, r1, h, seg, col, cap) {
      if (cap === undefined) cap = true;
      col = MeshBuilder._rgb(col);
      const capCol = shade(col, 0.08);
      const top = v3(bottom.x, bottom.y + h, bottom.z);
      for (let i = 0; i < seg; i++) {
        const a0 = i * Math.PI * 2 / seg, a1 = (i + 1) * Math.PI * 2 / seg;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        const b0 = v3(bottom.x + c0 * r0, bottom.y, bottom.z + s0 * r0), b1 = v3(bottom.x + c1 * r0, bottom.y, bottom.z + s1 * r0);
        const t0 = v3(bottom.x + c0 * r1, bottom.y + h, bottom.z + s0 * r1), t1 = v3(bottom.x + c1 * r1, bottom.y + h, bottom.z + s1 * r1);
        if (r1 > 0.0001) this.quad(b0, t0, t1, b1, col); else this.tri(b0, t0, b1, col);
        if (cap && r1 > 0.0001) this.tri(top, t1, t0, capCol);
      }
    }
    cone(bottom, r, h, seg, col) { this.cylinder(bottom, r, 0, h, seg, col, false); }
    // 低多边形球（八面体细分一次）
    blob(center, radius, col, seed) {
      col = MeshBuilder._rgb(col);
      const rnd = SG.SeededRandom(seed || 0);
      for (let f = 0; f < 8; f++) {
        const a = BLOB_PTS[BLOB_FACES[f][0]], b = BLOB_PTS[BLOB_FACES[f][1]], c = BLOB_PTS[BLOB_FACES[f][2]];
        const ab = nrm(a.x + b.x, a.y + b.y, a.z + b.z), bc = nrm(b.x + c.x, b.y + c.y, b.z + c.z), ca = nrm(c.x + a.x, c.y + a.y, c.z + a.z);
        const tris = [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]];
        for (const tr of tris) {
          const k = 0.95 + rnd.nextDouble() * 0.1;
          const P = tr.map(p => v3(center.x + p.x * radius.x * k, center.y + p.y * radius.y * k, center.z + p.z * radius.z * k));
          this.tri(P[0], P[1], P[2], shade(col, (tr[0].y + tr[1].y + tr[2].y) * 0.04));
        }
      }
    }
    // 中式屋顶（第三版：凹曲屋面、檐口两端起翘、平滑法线，正脊两端加鸱吻）。bc 为檐口中心（Unity），w × d 为檐口外缘，h 为脊高
    chineseRoof(bc, w, d, h, col) {
      col = MeshBuilder._rgb(col);
      const rw = w * 0.22, ew = w * 0.5, ed = d * 0.5, NS = w > 0.7 ? 4 : w > 0.45 ? 3 : 2;
      // 四圈（檐口 → 两道中圈 → 正脊）：x 半宽、z 半深、高度、翼角起翘
      const R = [[ew, ed, h * 0.08, h * 0.16], [rw + (ew - rw) * 0.64, ed * 0.62, h * 0.27, h * 0.06], [rw + (ew - rw) * 0.3, ed * 0.3, h * 0.6, h * 0.015], [rw, 0, h, 0]];
      const ringPt = (k, side, t) => {
        // side 0 南（−z）1 东（+x）2 北（+z）3 西（−x）；t 沿边 0→1
        const r = R[k], lift = r[3] * Math.pow(Math.abs(2 * t - 1), 2.4), out = 1 + 0.06 * Math.pow(Math.abs(2 * t - 1), 3) * (k === 0 ? 1 : 0);
        let x, z;
        if (side === 0) { x = (-r[0] + 2 * r[0] * t) * out; z = -r[1] * out; }
        else if (side === 1) { x = r[0] * out; z = (-r[1] + 2 * r[1] * t) * out; }
        else if (side === 2) { x = (r[0] - 2 * r[0] * t) * out; z = r[1] * out; }
        else { x = -r[0] * out; z = (r[1] - 2 * r[1] * t) * out; }
        return v3(bc.x + x, bc.y + r[2] + lift, bc.z + z);
      };
      const dark = shade(col, -0.18), mid = shade(col, -0.06);
      for (let side = 0; side < 4; side++) {
        // 网格点 P[k][i]，各点法线为相邻面法线之和（同一坡面内平滑，戗脊处分开）
        const P = [], N = [];
        for (let k = 0; k < 4; k++) { P.push([]); N.push([]); for (let i = 0; i <= NS; i++) { P[k].push(ringPt(k, side, i / NS)); N[k].push(v3(0, 0, 0)); } }
        const outward = side === 0 ? v3(0, 0, -1) : side === 1 ? v3(1, 0, 0) : side === 2 ? v3(0, 0, 1) : v3(-1, 0, 0);
        const fn = (a, b, c) => { const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)); if (n.y < 0) n.negate(); return n; };
        for (let k = 0; k < 3; k++) for (let i = 0; i < NS; i++) {
          const n = fn(P[k][i], P[k][i + 1], P[k + 1][i]).add(outward.clone().multiplyScalar(0.02));
          N[k][i].add(n); N[k][i + 1].add(n); N[k + 1][i].add(n); N[k + 1][i + 1].add(n);
        }
        for (let k = 0; k < 3; k++) for (let i = 0; i < NS; i++) {
          const c0 = k === 0 ? dark : k === 1 ? mid : col, c1 = k === 0 ? mid : col;
          const a = P[k][i], b = P[k][i + 1], c = P[k + 1][i + 1], dd = P[k + 1][i];
          const na = N[k][i].clone().normalize(), nb = N[k][i + 1].clone().normalize(), nc = N[k + 1][i + 1].clone().normalize(), nd = N[k + 1][i].clone().normalize();
          this.triN(a, b, c, na, nb, nc, c0, c0, c1);
          if (dd.distanceToSquared(c) > 1e-12) this.triN(a, c, dd, na, nc, nd, c0, c1, c1);
        }
        // 檐下（深色，略厚）
        const e0 = P[0][0], e1 = P[0][NS], down = v3(0, -1, 0), th = h * 0.05;
        const u0 = v3(e0.x, e0.y - th, e0.z), u1 = v3(e1.x, e1.y - th, e1.z);
        this.triN(e0, u1, e1, outward, outward, outward, shade(col, -0.45));
        this.triN(e0, u0, u1, outward, outward, outward, shade(col, -0.45));
        void down;
      }
      // 正脊 + 鸱吻（小屋顶只有正脊）
      const ridgeC = shade(col, -0.32);
      this.box(v3(bc.x, bc.y + h + h * 0.04, bc.z), v3(rw * 2 + h * 0.12, h * 0.1, Math.max(0.01, h * 0.09)), ridgeC);
      if (w > 0.5) for (const sx of [-1, 1]) {
        this.box(v3(bc.x + sx * (rw + h * 0.04), bc.y + h + h * 0.14, bc.z), v3(h * 0.08, h * 0.22, h * 0.08), ridgeC);
        this.box(v3(bc.x + sx * (rw + h * 0.0), bc.y + h + h * 0.26, bc.z), v3(h * 0.1, h * 0.06, h * 0.06), ridgeC);
      }
    }
    flag(pole, h, fw, fh, col) {
      col = MeshBuilder._rgb(col);
      this.box(v3(pole.x, pole.y + h * 0.5, pole.z), v3(0.04, h, 0.04), new THREE.Color(0.3, 0.22, 0.12));
      const tx = pole.x, ty = pole.y + h, tz = pole.z;
      const a = v3(tx + 0.02, ty, tz), b = v3(tx + fw, ty - fh * 0.1, tz);
      const c = v3(tx + fw, ty - fh * 1.1, tz), d = v3(tx + 0.02, ty - fh, tz);
      this.quad(a, b, c, d, col); this.quad(a, d, c, b, col);
    }

    // ---- 第三版：平滑网格（逐顶点法线，DESIGN-V3 §1）----
    // 法线向量（Unity 坐标）→ three 坐标（按 this.M 的旋转部分变换，z 取反）
    _n(n) {
      let x = n.x, y = n.y, z = n.z;
      if (this.M) {
        const e = this.M.elements;
        const tx = e[0] * x + e[4] * y + e[8] * z, ty = e[1] * x + e[5] * y + e[9] * z, tz = e[2] * x + e[6] * y + e[10] * z;
        x = tx; y = ty; z = tz;
      }
      const l = Math.sqrt(x * x + y * y + z * z) || 1;
      return { x: x / l, y: y / l, z: -z / l };
    }
    // 三角形 + 各顶点法线与颜色（Unity 坐标）。正反面按给定法线自动确定（几何法线与三个法线之和同向）
    triN(a, b, c, na, nb, nc, ca, cb, cc) {
      let A = this._p(a), B = this._p(b), C = this._p(c);
      let NA = this._n(na), NB = this._n(nb), NC = this._n(nc);
      ca = MeshBuilder._rgb(ca); cb = cb ? MeshBuilder._rgb(cb) : ca; cc = cc ? MeshBuilder._rgb(cc) : ca;
      const ux = B.x - A.x, uy = B.y - A.y, uz = B.z - A.z, vx = C.x - A.x, vy = C.y - A.y, vz = C.z - A.z;
      const gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx;
      if (gx * (NA.x + NB.x + NC.x) + gy * (NA.y + NB.y + NC.y) + gz * (NA.z + NB.z + NC.z) < 0) {
        let t = B; B = C; C = t;
        t = NB; NB = NC; NC = t;
        t = cb; cb = cc; cc = t;
      }
      this.pos.push(A.x, A.y, A.z, B.x, B.y, B.z, C.x, C.y, C.z);
      this.nor.push(NA.x, NA.y, NA.z, NB.x, NB.y, NB.z, NC.x, NC.y, NC.z);
      this.col.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
      this.uvs.push(0, 0, 0, 1, 1, 0);
    }
    // 平滑椭球（二十面体细分 detail 次：0 = 20、1 = 80、2 = 320 个三角形）。
    // opts：seed、rough（起伏幅度，0–0.3）、top（顶面提亮，默认 0.06）、flat（y 低于该值处压平，用于石块、树冠底）、
    //       bottomShade（底部压暗，默认 0）
    sphere(center, radius, col, detail, opts) {
      const o = opts || {};
      const r = typeof radius === 'number' ? { x: radius, y: radius, z: radius } : radius;
      const ico = icosphere(detail === undefined ? 1 : detail);
      col = MeshBuilder._rgb(col);
      const n = ico.v.length / 3, P = new Float64Array(n * 3);
      const rough = o.rough || 0, s = (o.seed || 0) * 0.618;
      const flat = o.flat === undefined ? -2 : o.flat;
      for (let i = 0; i < n; i++) {
        const dx = ico.v[i * 3], dy = ico.v[i * 3 + 1], dz = ico.v[i * 3 + 2];
        let k = 1;
        if (rough) k += rough * (Math.sin(dx * 3.1 + s * 5.3) * Math.sin(dy * 2.7 + s * 2.1 + 1) * Math.sin(dz * 3.3 + s * 3.7 + 2) * 1.6 +
          Math.sin(dx * 6.7 + dz * 5.1 + s * 9.1) * 0.35);
        const y = dy < flat ? flat + (dy - flat) * 0.12 : dy;
        P[i * 3] = center.x + dx * r.x * k; P[i * 3 + 1] = center.y + y * r.y * k; P[i * 3 + 2] = center.z + dz * r.z * k;
      }
      const N = smoothNormals(P, ico.f, center);
      // smoothN（0–1）：法线向未起伏的椭球法线混合——轮廓仍有起伏，明暗却圆润（不再显出一块块小面）
      if (o.smoothN > 0) {
        const k = Math.min(1, o.smoothN);
        for (let i = 0; i < n; i++) {
          let ex = ico.v[i * 3] / r.x, ey = ico.v[i * 3 + 1] / r.y, ez = ico.v[i * 3 + 2] / r.z;
          const el = Math.hypot(ex, ey, ez) || 1;
          ex = N[i * 3] * (1 - k) + ex / el * k; ey = N[i * 3 + 1] * (1 - k) + ey / el * k; ez = N[i * 3 + 2] * (1 - k) + ez / el * k;
          const l = Math.hypot(ex, ey, ez) || 1;
          N[i * 3] = ex / l; N[i * 3 + 1] = ey / l; N[i * 3 + 2] = ez / l;
        }
      }
      const top = o.top === undefined ? 0.06 : o.top, bot = o.bottomShade || 0;
      const K = [];
      for (let i = 0; i < n; i++) {
        const dy = ico.v[i * 3 + 1];
        K.push(shade(col, dy * top - (dy < 0 ? -dy * bot : 0)));
      }
      const f = ico.f, pv = i => v3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), nv = i => v3(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
      for (let q = 0; q < f.length; q += 3) this.triN(pv(f[q]), pv(f[q + 1]), pv(f[q + 2]), nv(f[q]), nv(f[q + 1]), nv(f[q + 2]), K[f[q]], K[f[q + 1]], K[f[q + 2]]);
    }
    // 旋转体（平滑）：profile = [[r, y, col?, sharp?], …]（由下而上，相对 base），seg 段。
    // sharp 的轮廓点两侧法线不平均（折角）。opts：capTop、capBottom、y0Shade（自下而上的明暗 [下, 上]）
    lathe(base, profile, seg, col, opts) {
      const o = opts || {};
      col = MeshBuilder._rgb(col);
      const np = profile.length;
      const ring = (k, a) => { const p = profile[k]; return v3(base.x + Math.cos(a) * p[0], base.y + p[1], base.z + Math.sin(a) * p[0]); };
      const tan = (i, j) => { const dr = profile[j][0] - profile[i][0], dy = profile[j][1] - profile[i][1]; const l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; };
      const nAt = (k, segIdx) => {
        // segIdx：所在的段（k 与 k+1 或 k−1 与 k）；sharp 点只取本段方向
        const own = segIdx === k ? tan(k, k + 1) : tan(k - 1, k);
        if (profile[k][3] || k === 0 || k === np - 1) return own;
        const a = tan(k - 1, k), b = tan(k, k + 1), x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1;
        return [x / l, y / l];
      };
      const colAt = k => profile[k][2] ? MeshBuilder._rgb(profile[k][2]) : col;
      for (let k = 0; k + 1 < np; k++) {
        const n0 = nAt(k, k), n1 = nAt(k + 1, k), c0 = colAt(k), c1 = colAt(k + 1);
        if (profile[k][0] < 1e-5 && profile[k + 1][0] < 1e-5) continue;
        for (let i = 0; i < seg; i++) {
          const a0 = i * Math.PI * 2 / seg, a1 = (i + 1) * Math.PI * 2 / seg;
          const N = (n, a) => v3(Math.cos(a) * n[0], n[1], Math.sin(a) * n[0]);
          const p00 = ring(k, a0), p01 = ring(k, a1), p10 = ring(k + 1, a0), p11 = ring(k + 1, a1);
          if (profile[k][0] > 1e-5) this.triN(p00, p10, p01, N(n0, a0), N(n1, a0), N(n0, a1), c0, c1, c0);
          if (profile[k + 1][0] > 1e-5) this.triN(p01, p10, p11, N(n0, a1), N(n1, a0), N(n1, a1), c0, c1, c1);
        }
      }
      const cap = (k, up) => {
        const p = profile[k];
        if (!(p[0] > 1e-5)) return;
        const c = shade(colAt(k), up ? 0.06 : -0.2), ctr = v3(base.x, base.y + p[1], base.z), n = v3(0, up ? 1 : -1, 0);
        for (let i = 0; i < seg; i++) this.triN(ctr, ring(k, i * Math.PI * 2 / seg), ring(k, (i + 1) * Math.PI * 2 / seg), n, n, n, c);
      };
      if (o.capTop) cap(np - 1, true);
      if (o.capBottom) cap(0, false);
    }
    // 平滑圆柱 / 圆台（可带顶盖）
    smoothCylinder(bottom, r0, r1, h, seg, col, cap) {
      this.lathe(bottom, [[r0, 0], [r1, h]], seg, col, { capTop: cap !== false && r1 > 1e-5 });
    }
    // 沿折线的平滑管（树干、绳索）：pts 为 Unity 坐标点，radii 为各点半径
    tube(pts, radii, seg, col, capEnd) {
      col = MeshBuilder._rgb(col);
      const n = pts.length;
      if (n < 2) return;
      const rings = [];
      let ref = v3(1, 0, 0);
      for (let i = 0; i < n; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
        const t = v3(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
        if (Math.abs(t.dot(ref)) > 0.9) ref = v3(0, 0, 1);
        const u = new THREE.Vector3().crossVectors(t, ref).normalize(), w = new THREE.Vector3().crossVectors(t, u).normalize();
        const R = [], Nn = [];
        for (let j = 0; j < seg; j++) {
          const ang = j * Math.PI * 2 / seg, ca = Math.cos(ang), sa = Math.sin(ang);
          const nx = u.x * ca + w.x * sa, ny = u.y * ca + w.y * sa, nz = u.z * ca + w.z * sa;
          Nn.push(v3(nx, ny, nz));
          R.push(v3(pts[i].x + nx * radii[i], pts[i].y + ny * radii[i], pts[i].z + nz * radii[i]));
        }
        rings.push({ R, N: Nn });
      }
      for (let i = 0; i + 1 < n; i++)
        for (let j = 0; j < seg; j++) {
          const j1 = (j + 1) % seg, A = rings[i], B = rings[i + 1];
          this.triN(A.R[j], B.R[j], A.R[j1], A.N[j], B.N[j], A.N[j1], col);
          this.triN(A.R[j1], B.R[j], B.R[j1], A.N[j1], B.N[j], B.N[j1], col);
        }
      if (capEnd) {
        const L = rings[n - 1], c = pts[n - 1], tn = v3(c.x - pts[n - 2].x, c.y - pts[n - 2].y, c.z - pts[n - 2].z).normalize();
        for (let j = 0; j < seg; j++) this.triN(c, L.R[j], L.R[(j + 1) % seg], tn, tn, tn, shade(col, 0.05));
      }
    }

    toGeometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
      if (this.hasUV) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
      g.computeBoundingBox();
      g.computeBoundingSphere();
      return g;
    }
  }
  const UV00 = [0, 0], UV10 = [1, 0], UV01 = [0, 1], UV11 = [1, 1];
  function v3(x, y, z) { return new THREE.Vector3(x, y, z); }
  // 单位二十面体细分（缓存）：v = 顶点（单位向量），f = 三角形顶点下标
  const _ico = [];
  function icosphere(detail) {
    detail = Math.max(0, Math.min(3, detail | 0));
    if (_ico[detail]) return _ico[detail];
    const t = (1 + Math.sqrt(5)) / 2;
    let V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
      .map(p => { const l = Math.hypot(p[0], p[1], p[2]); return [p[0] / l, p[1] / l, p[2] / l]; });
    let F = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
      3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
    for (let d = 0; d < detail; d++) {
      const mid = new Map(), F2 = [];
      const m = (a, b) => {
        const k = a < b ? a * 4096 + b : b * 4096 + a;
        let i = mid.get(k);
        if (i === undefined) {
          const p = V[a], q = V[b], x = p[0] + q[0], y = p[1] + q[1], z = p[2] + q[2], l = Math.hypot(x, y, z);
          i = V.length; V.push([x / l, y / l, z / l]); mid.set(k, i);
        }
        return i;
      };
      for (let q = 0; q < F.length; q += 3) {
        const a = F[q], b = F[q + 1], c = F[q + 2], ab = m(a, b), bc = m(b, c), ca = m(c, a);
        F2.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
      }
      F = F2;
    }
    const v = new Float32Array(V.length * 3);
    V.forEach((p, i) => { v[i * 3] = p[0]; v[i * 3 + 1] = p[1]; v[i * 3 + 2] = p[2]; });
    _ico[detail] = { v, f: Uint16Array.from(F) };
    return _ico[detail];
  }
  // 索引网格的平滑法线（面法线按面积累加），朝离开 center 的方向
  function smoothNormals(P, F, center) {
    const N = new Float64Array(P.length);
    for (let q = 0; q < F.length; q += 3) {
      const a = F[q] * 3, b = F[q + 1] * 3, c = F[q + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const ox = (P[a] + P[b] + P[c]) / 3 - center.x, oy = (P[a + 1] + P[b + 1] + P[c + 1]) / 3 - center.y, oz = (P[a + 2] + P[b + 2] + P[c + 2]) / 3 - center.z;
      if (nx * ox + ny * oy + nz * oz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      for (const i of [a, b, c]) { N[i] += nx; N[i + 1] += ny; N[i + 2] += nz; }
    }
    for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
    return N;
  }
  function nrm(x, y, z) { const l = Math.sqrt(x * x + y * y + z * z) || 1; return { x: x / l, y: y / l, z: z / l }; }
  // up, down, left, right, forward, back（Unity）
  const BLOB_PTS = [{ x: 0, y: 1, z: 0 }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: -1 }];
  const BLOB_FACES = [[0, 4, 3], [0, 3, 5], [0, 5, 2], [0, 2, 4], [1, 3, 4], [1, 5, 3], [1, 2, 5], [1, 4, 2]];

  // ------------------------------------------------------------- 常用模型 --
  const C = (r, g, b) => new THREE.Color(r, g, b);
  const addv = (p, x, y, z) => v3(p.x + x, p.y + y, p.z + z);
  const Models = {
    // 第三版：平滑树干与圆润树冠（阔叶约 92、针叶约 72 个三角形）
    tree(mb, p, s, leaf, pine, seed) {
      leaf = MeshBuilder._rgb(leaf);
      mb.lathe(p, [[0.065 * s, 0], [0.045 * s, 0.4 * s]], 6, C(0.38, 0.27, 0.16));
      if (pine) {
        mb.lathe(addv(p, 0, 0.22 * s, 0), [[0, 0.06 * s], [0.44 * s, 0, null, true], [0.2 * s, 0.36 * s], [0, 0.66 * s]], 10, shade(leaf, -0.04));
        mb.lathe(addv(p, 0, 0.6 * s, 0), [[0, 0.05 * s], [0.32 * s, 0, null, true], [0.13 * s, 0.32 * s], [0, 0.58 * s]], 10, shade(leaf, 0.08));
      } else mb.sphere(addv(p, 0, 0.66 * s, 0), v3(0.43 * s, 0.41 * s, 0.43 * s), leaf, 1, { seed: seed || 0, rough: 0.07, bottomShade: 0.25 });
    },

    // 城池：城墙、角楼、主殿、旗帜。size 约为占地半径。返回 BufferGeometry
    city(size, banner, capital) {
      const mb = new MeshBuilder();
      Models.cityInto(mb, size, banner, capital);
      return mb.toGeometry();
    },
    // 同上，但写入已有的 MeshBuilder（用于合并网格）
    cityInto(mb, size, banner, capital) {
      const stone = C(0.72, 0.69, 0.62);
      const wallH = 0.5 * size;
      const r = size;
      mb.box(v3(0, 0.05, 0), v3(r * 2.3, 0.1, r * 2.3), C(0.62, 0.58, 0.48));
      // 城墙
      const t = 0.22 * size;
      mb.box(v3(0, wallH / 2, -r), v3(r * 2, wallH, t), stone);
      mb.box(v3(0, wallH / 2, r), v3(r * 2, wallH, t), stone);
      mb.box(v3(-r, wallH / 2, 0), v3(t, wallH, r * 2), stone);
      mb.box(v3(r, wallH / 2, 0), v3(t, wallH, r * 2), stone);
      // 垛口
      for (let i = -3; i <= 3; i++) {
        const x = i * r / 3.5;
        mb.box(v3(x, wallH + 0.06 * size, -r), v3(0.14 * size, 0.12 * size, t * 1.05), shade(stone, 0.06));
        mb.box(v3(x, wallH + 0.06 * size, r), v3(0.14 * size, 0.12 * size, t * 1.05), shade(stone, 0.06));
      }
      // 城门楼
      mb.box(v3(0, wallH + 0.22 * size, -r), v3(0.7 * size, 0.36 * size, 0.36 * size), C(0.62, 0.2, 0.16));
      mb.chineseRoof(v3(0, wallH + 0.4 * size, -r), 1.0 * size, 0.6 * size, 0.32 * size, C(0.22, 0.26, 0.34));
      mb.box(v3(0, 0.2 * size, -r - 0.01), v3(0.3 * size, 0.4 * size, t * 1.1), C(0.18, 0.12, 0.08));
      // 角楼
      for (const cx of [-1, 1])
        for (const cz of [-1, 1]) {
          const p = v3(cx * r, 0, cz * r);
          mb.box(addv(p, 0, wallH * 0.65, 0), v3(t * 1.8, wallH * 1.3, t * 1.8), shade(stone, -0.05));
          mb.chineseRoof(addv(p, 0, wallH * 1.3, 0), t * 2.6, t * 2.6, 0.22 * size, C(0.24, 0.28, 0.36));
        }
      // 城内建筑
      const hall = C(0.66, 0.22, 0.18);
      mb.box(v3(0, 0.25 * size, 0.15 * size), v3(0.9 * size, 0.5 * size, 0.6 * size), hall);
      mb.chineseRoof(v3(0, 0.5 * size, 0.15 * size), 1.3 * size, 0.95 * size, 0.42 * size, capital ? C(0.85, 0.65, 0.2) : C(0.25, 0.3, 0.38));
      if (capital) {
        mb.box(v3(0, 0.82 * size, 0.15 * size), v3(0.6 * size, 0.3 * size, 0.4 * size), hall);
        mb.chineseRoof(v3(0, 0.97 * size, 0.15 * size), 0.9 * size, 0.65 * size, 0.34 * size, C(0.85, 0.65, 0.2));
      }
      for (let i = 0; i < 4; i++) {
        const p = v3((i % 2 === 0 ? -0.55 : 0.55) * size, 0, (i < 2 ? -0.4 : 0.6) * size);
        mb.box(addv(p, 0, 0.14 * size, 0), v3(0.36 * size, 0.28 * size, 0.3 * size), C(0.86, 0.8, 0.68));
        mb.chineseRoof(addv(p, 0, 0.28 * size, 0), 0.5 * size, 0.42 * size, 0.18 * size, C(0.3, 0.32, 0.36));
      }
      return mb;
    },

    // 一名士兵（约 0.5 高）
    soldier(mb, p, team, spear, s) {
      if (s === undefined) s = 1;
      team = MeshBuilder._rgb(team);
      const at = (x, y, z) => v3(p.x + x * s, p.y + y * s, p.z + z * s);
      const sz = (x, y, z) => v3(x * s, y * s, z * s);
      const skin = C(0.95, 0.8, 0.62);
      mb.box(at(-0.045, 0.09, 0), sz(0.06, 0.18, 0.07), C(0.25, 0.2, 0.18));
      mb.box(at(0.045, 0.09, 0), sz(0.06, 0.18, 0.07), C(0.25, 0.2, 0.18));
      mb.box(at(0, 0.27, 0), sz(0.18, 0.2, 0.11), team);
      mb.box(at(0, 0.3, 0.002), sz(0.19, 0.05, 0.115), shade(team, -0.35));
      mb.box(at(0, 0.43, 0), sz(0.11, 0.11, 0.11), skin);
      mb.cone(at(0, 0.48, 0), 0.09 * s, 0.07 * s, 6, C(0.45, 0.45, 0.5));
      if (spear) {
        mb.box(at(0.12, 0.38, 0), sz(0.02, 0.62, 0.02), C(0.4, 0.3, 0.18));
        mb.cone(at(0.12, 0.69, 0), 0.025 * s, 0.08 * s, 4, C(0.85, 0.85, 0.9));
      }
    },

    // 武将：骑马、披风、军旗
    commander(mb, p, team, s) {
      if (s === undefined) s = 1;
      team = MeshBuilder._rgb(team);
      const at = (x, y, z) => v3(p.x + x * s, p.y + y * s, p.z + z * s);
      const sz = (x, y, z) => v3(x * s, y * s, z * s);
      const horse = C(0.45, 0.3, 0.2);
      mb.box(at(0, 0.3, 0), sz(0.18, 0.18, 0.46), horse);
      mb.box(at(0, 0.44, 0.24), sz(0.1, 0.2, 0.12), horse);
      mb.box(at(0, 0.5, 0.3), sz(0.08, 0.08, 0.14), shade(horse, -0.1));
      for (const lx of [-0.06, 0.06]) for (const lz of [-0.17, 0.17])
        mb.box(at(lx, 0.11, lz), sz(0.05, 0.22, 0.05), shade(horse, -0.2));
      mb.box(at(0, 0.55, 0), sz(0.2, 0.22, 0.13), team);
      mb.box(at(0, 0.55, -0.08), sz(0.22, 0.26, 0.03), shade(team, -0.35));
      mb.box(at(0, 0.72, 0), sz(0.12, 0.12, 0.12), C(0.95, 0.8, 0.62));
      mb.cone(at(0, 0.77, 0), 0.1 * s, 0.1 * s, 6, C(0.85, 0.7, 0.25));
      mb.box(at(0, 0.88, 0), sz(0.02, 0.08, 0.02), C(0.85, 0.2, 0.15));
      mb.flag(at(-0.16, 0.4, -0.1), 0.9 * s, 0.36 * s, 0.28 * s, team);
    },
  };

  // ======================================================== 第三版：地形材质 --
  // 程序化细节纹理（可平铺，256²，RGBA，带 mipmap）——全部在代码中生成，不载入素材：
  //   A.r 草地明暗（簇状噪声）  A.g 泥土 / 碎石  A.b 沙纹  A.a 柔和噪声（雪面、过渡边缘）
  //   B.r 岩石明暗（层理 + 裂隙 + 脊状噪声）  B.g 大尺度变化  B.b 农田地块编号（0 = 田埂小路）  B.a 犁沟
  const TEX_N = 256;
  function periodicNoise(N, P, rnd) {
    const lat = new Float32Array(P * P);
    for (let i = 0; i < lat.length; i++) lat[i] = rnd.nextDouble();
    const out = new Float32Array(N * N), cell = N / P;
    for (let y = 0; y < N; y++) {
      const gy = y / cell, iy = Math.floor(gy);
      let fy = gy - iy; fy = fy * fy * (3 - 2 * fy);
      const y0 = (iy % P) * P, y1 = ((iy + 1) % P) * P;
      for (let x = 0; x < N; x++) {
        const gx = x / cell, ix = Math.floor(gx);
        let fx = gx - ix; fx = fx * fx * (3 - 2 * fx);
        const x0 = ix % P, x1 = (ix + 1) % P;
        const a = lat[y0 + x0], b = lat[y0 + x1], c = lat[y1 + x0], d = lat[y1 + x1];
        out[y * N + x] = (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
      }
    }
    return out;
  }
  function* fbmTex(N, periods, amps, seed, out) {
    const rnd = SG.SeededRandom(seed), acc = new Float32Array(N * N);
    for (let o = 0; o < periods.length; o++) {
      const n = periodicNoise(N, periods[o], rnd);
      for (let i = 0; i < acc.length; i++) acc[i] += n[i] * amps[o];
      yield;
    }
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < acc.length; i++) { lo = Math.min(lo, acc[i]); hi = Math.max(hi, acc[i]); }
    for (let i = 0; i < acc.length; i++) acc[i] = (acc[i] - lo) / Math.max(1e-6, hi - lo);
    out.v = acc;
  }
  // 可平铺的 Worley 噪声：f1 = 到最近特征点的距离，f2 − f1（裂隙 / 卵石边缘）
  function* worleyTex(N, P, seed, out) {
    const rnd = SG.SeededRandom(seed), cell = N / P;
    const fx = new Float32Array(P * P), fy = new Float32Array(P * P);
    for (let i = 0; i < P * P; i++) { fx[i] = rnd.nextDouble(); fy[i] = rnd.nextDouble(); }
    const f1 = new Float32Array(N * N), f21 = new Float32Array(N * N);
    for (let y = 0; y < N; y++) {
      const cy = Math.floor(y / cell);
      for (let x = 0; x < N; x++) {
        const cx = Math.floor(x / cell);
        let d1 = 1e9, d2 = 1e9;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
          const gx = cx + i, gy = cy + j, k = ((gy + P) % P) * P + ((gx + P) % P);
          const px = (gx + fx[k]) * cell, py = (gy + fy[k]) * cell;
          const d = Math.hypot(px - x, py - y);
          if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
        }
        f1[y * N + x] = d1 / cell; f21[y * N + x] = (d2 - d1) / cell;
      }
      if ((y & 31) === 31) yield;
    }
    out.f1 = f1; out.f21 = f21;
  }
  function makeDataTex(data, N) {
    const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    if (Gfx.renderer) t.anisotropy = Math.min(4, Gfx.renderer.capabilities.getMaxAnisotropy());
    t.needsUpdate = true;
    return t;
  }
  let _detail = null;
  // 生成器（可分片）；完成后 Gfx.terrainDetail() 直接返回
  function* terrainDetailGen() {
    if (_detail) return _detail;
    const N = TEX_N, NN = N * N;
    const g = {}, m = {}, s = {}, r = {}, w = {}, w2 = {}, lo = {};
    yield* fbmTex(N, [4, 8, 16, 32, 64, 128], [0.1, 0.16, 0.2, 0.2, 0.18, 0.16], 101, g);
    yield* fbmTex(N, [2, 4, 8, 16], [0.4, 0.3, 0.2, 0.1], 202, lo);
    yield* fbmTex(N, [8, 16, 32], [0.5, 0.3, 0.2], 303, m);
    yield* worleyTex(N, 22, 404, w);
    yield* fbmTex(N, [4, 8, 16, 32, 64], [0.32, 0.26, 0.2, 0.14, 0.08], 505, r);
    yield* worleyTex(N, 16, 606, w2);
    yield* fbmTex(N, [4, 8], [0.6, 0.4], 707, s);
    const A = new Uint8Array(NN * 4), B = new Uint8Array(NN * 4);
    const b8 = v => Math.max(0, Math.min(255, Math.round(v * 255)));
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = y * N + x, o = i * 4;
        // 草地：细噪声 + 簇（向两极拉开）
        let gr = g.v[i];
        gr = 0.5 + (gr - 0.5) * 1.6;
        A[o] = b8(gr);
        // 泥土（第三版修订）：以 fBm 为主，卵石只是很淡的、经噪声扭曲的斑点，不再有 Worley 的多边形轮廓线（远看像铺石路）
        const px = (x + Math.round((s.v[i] - 0.5) * 24) + N) % N, py = (y + Math.round((lo.v[i] - 0.5) * 24) + N) % N;
        const peb = Math.min(1, w.f1[py * N + px] * 1.3);
        A[o + 1] = b8(0.22 + 0.34 * m.v[i] + 0.3 * g.v[i] + 0.12 * (1 - peb * peb));
        // 沙纹（第三版修订）：三个方向的整数周期波纹（可平铺），按低频噪声混合——各处波纹方向不同，并用噪声扭曲
        const wa = s.v[i], wb = lo.v[((y + 97) % N) * N + (x + 141) % N];
        const k1 = Math.max(0, 1 - Math.abs(wa - 0.25) * 3), k2 = Math.max(0, 1 - Math.abs(wa - 0.6) * 3), k3 = Math.max(0, 1 - Math.abs(wb - 0.55) * 2.6);
        const kw = k1 + k2 + k3 + 1e-3, warp = (m.v[i] - 0.5) * 2.4;
        const r1 = Math.sin(((x + y) / N * 14 + warp) * Math.PI * 2), r2 = Math.sin(((x - 2 * y) / N * 9 + warp) * Math.PI * 2), r3 = Math.sin(((3 * x + y) / N * 6 + warp) * Math.PI * 2);
        const rip = 0.5 + 0.5 * (r1 * k1 + r2 * k2 + r3 * k3) / kw;
        A[o + 2] = b8(0.25 + 0.45 * rip * rip + 0.3 * g.v[i]);
        A[o + 3] = b8(lo.v[i]);
        // 岩石：脊状噪声 + 层理 + 颗粒 + 细裂隙（裂隙网按噪声扭曲，不成规则多边形）
        const ridge = 1 - Math.abs(r.v[i] * 2 - 1);
        const strata = 0.5 + 0.5 * Math.sin((y / N * 9 + r.v[i] * 1.6) * Math.PI * 2);
        let rock = 0.22 + 0.4 * ridge * ridge + 0.14 * strata + 0.2 * g.v[i] + 0.1 * m.v[i];
        const wx = (x + Math.round((m.v[i] - 0.5) * 40) + N) % N, wy = (y + Math.round((lo.v[i] - 0.5) * 40) + N) % N;
        const cr = w2.f21[wy * N + wx];
        if (cr < 0.04) rock *= 0.78 + 0.22 * cr / 0.04;
        B[o] = b8(rock);
        B[o + 1] = b8(lo.v[(i * 7) % NN] * 0.5 + m.v[i] * 0.5);
      }
      if ((y & 63) === 63) yield;
    }
    // 农田：按行切成田块（行高、田宽随机，可平铺），田埂编号 0；犁沟方向逐块随机（周期 8 像素，整除 256）
    const rnd = SG.SeededRandom(808);
    const cut = (total, min, max) => { const a = []; let t = 0; while (t < total) { const v = min + rnd.nextDouble() * (max - min); a.push(v); t += v; } const k = total / t; let c = 0; return a.map(v => (c += v * k)); };
    const rows = cut(N, 34, 84);
    let r0 = 0;
    for (let ri = 0; ri < rows.length; ri++) {
      const r1 = rows[ri], shift = Math.floor(rnd.nextDouble() * N);
      const cols = cut(N, 30, 96);
      const ids = cols.map(() => 0.06 + rnd.nextDouble() * 0.94), dirs = cols.map(() => rnd.nextDouble() < 0.5);
      for (let y = Math.floor(r0); y < Math.floor(r1); y++) {
        for (let xx = 0; xx < N; xx++) {
          const x = (xx + shift) % N;
          let c0 = 0, k = 0;
          while (k < cols.length - 1 && cols[k] <= xx) { c0 = cols[k]; k++; }
          const edge = Math.min(xx - c0, cols[k] - xx, y - r0, r1 - y);
          const o = (y * N + x) * 4;
          const furrow = 0.5 + 0.5 * Math.sin(((dirs[k] ? x : y) / 8) * Math.PI * 2);
          B[o + 2] = edge < 1.6 ? 0 : b8(ids[k]);
          B[o + 3] = b8(0.55 + 0.45 * furrow * (0.7 + 0.3 * g.v[y * N + x]));
        }
      }
      r0 = r1;
      yield;
    }
    _detail = { a: makeDataTex(A, N), b: makeDataTex(B, N) };
    return _detail;
  }

  // 地形着色器（在 LowPoly 光照之上）：按坡度 / 高度 / 群落混合草地、干草、泥土、农田、沙、岩石（三平面投影）、雪与海床，
  // 再乘以凹凸遮蔽。两种取数方式：
  //   maps 版（战略地图）：法线 / 高度、群落色、材质权重来自地图数据纹理（js/map-view.js 生成），几何体只需位置与法线；
  //   顶点版（其他场景可用）：顶点色 = 群落底色，attribute vec4 aMat = (沙, 岩石倾向, 雪, 1 − 农田)（缺省 (0,0,0,1) = 纯草地）。
  const TERRAIN_VS_PARS = 'varying vec3 vSgW;\nvarying vec3 vSgNW;\n#ifndef SG_TERRAIN_MAPS\nattribute vec4 aMat;\nvarying vec4 vSgMat;\n#endif\n';
  const TERRAIN_VS_MAIN = '#include <project_vertex>\n\tvSgW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;\n\tvSgNW = normalize( mat3( modelMatrix ) * objectNormal );\n#ifndef SG_TERRAIN_MAPS\n\tvSgMat = aMat;\n#endif\n';
  const TERRAIN_FS_PARS = `
uniform sampler2D sgDetA;
uniform sampler2D sgDetB;
varying vec3 vSgW;
varying vec3 vSgNW;
#ifdef SG_TERRAIN_MAPS
uniform sampler2D sgMapN;
uniform sampler2D sgMapC;
uniform sampler2D sgMapM;
uniform sampler2D sgOutC;
uniform sampler2D sgOutM;
uniform vec4 sgXfN;
uniform vec4 sgXfC;
uniform vec4 sgXfO;
uniform vec4 sgInner;
#else
varying vec4 vSgMat;
#endif
vec3 sgCrop( float id ) {
  vec3 c = vec3( 0.42, 0.57, 0.23 );
  c = mix( c, vec3( 0.75, 0.66, 0.31 ), step( 0.24, id ) );
  c = mix( c, vec3( 0.53, 0.41, 0.28 ), step( 0.42, id ) );
  c = mix( c, vec3( 0.33, 0.49, 0.2 ), step( 0.56, id ) );
  c = mix( c, vec3( 0.64, 0.62, 0.3 ), step( 0.72, id ) );
  c = mix( c, vec3( 0.47, 0.6, 0.26 ), step( 0.87, id ) );
  return c;
}
`;
  const TERRAIN_FS_ALBEDO = `
	vec2 sgP = vec2( vSgW.x, - vSgW.z );
	float sgH = vSgW.y;
	vec3 sgTint;
	vec4 sgMat;
	float sgForest = 0.0;
	float sgAO = 0.5;
	vec3 sgN = normalize( vSgNW );
	float sgNearW = 1.0;   // 第三版修订：低地是否靠近水面（海滩 / 河岸沙只在离水约 1 单位内出现；低平的岛屿内陆仍是草地）
#ifdef SG_TERRAIN_MAPS
	{
		vec2 e = min( sgP - sgInner.xy, sgInner.zw - sgP );
		float wI = clamp( min( e.x, e.y ) * 0.2, 0.0, 1.0 );
		sgTint = vec3( 0.0 ); sgMat = vec4( 0.0 );
		if ( wI < 1.0 ) {
			vec2 uvO = sgP * sgXfO.zw + sgXfO.xy;
			sgTint = texture2D( sgOutC, uvO ).rgb * ( 1.0 - wI );
			sgMat = texture2D( sgOutM, uvO ) * ( 1.0 - wI );
		}
		if ( wI > 0.0 ) {
			vec2 uvC = sgP * sgXfC.zw + sgXfC.xy;
			vec4 ic = texture2D( sgMapC, uvC );
			vec4 tn = texture2D( sgMapN, sgP * sgXfN.zw + sgXfN.xy );
			vec3 n2 = vec3( tn.r * 2.0 - 1.0, 0.0, tn.g * 2.0 - 1.0 );
			n2.y = sqrt( max( 0.0, 1.0 - dot( n2.xz, n2.xz ) ) );
			sgTint += ic.rgb * wI;
			sgMat += texture2D( sgMapM, uvC ) * wI;
			sgForest = ic.a * wI;
			sgAO = mix( 0.5, tn.b, wI );
			sgN = normalize( mix( sgN, n2, wI ) );
			if ( sgH < 0.6 ) {
				// 高度贴图（A = (h + 4) / 8）在四个方向、两个距离上取最低处：附近有水（h < 0.02）才允许沙滩
				vec2 uvN = sgP * sgXfN.zw + sgXfN.xy, d1 = vec2( 1.1, 0.0 ) * sgXfN.zw, d2 = vec2( 0.0, 1.1 ) * sgXfN.zw;
				float a1 = min( min( texture2D( sgMapN, uvN + d1 ).a, texture2D( sgMapN, uvN - d1 ).a ), min( texture2D( sgMapN, uvN + d2 ).a, texture2D( sgMapN, uvN - d2 ).a ) );
				float a2 = min( min( texture2D( sgMapN, uvN + d1 * 0.5 ).a, texture2D( sgMapN, uvN - d1 * 0.5 ).a ), min( texture2D( sgMapN, uvN + d2 * 0.5 ).a, texture2D( sgMapN, uvN - d2 * 0.5 ).a ) );
				float hmin = min( a1, a2 ) * 8.0 - 4.0;
				sgNearW = mix( 1.0, 1.0 - smoothstep( 0.03, 0.2, hmin ), wI );
			}
		}
	}
#else
	sgTint = diffuseColor.rgb;
	sgMat = vSgMat;
#endif
	vec4 sgDA = texture2D( sgDetA, sgP * 0.23 );
	vec4 sgDM = texture2D( sgDetA, sgP * 0.047 + vec2( 0.31, 0.67 ) );
	vec4 sgDF = texture2D( sgDetA, sgP * 0.93 + vec2( 0.53, 0.19 ) );
	float sgSlope = 1.0 - sgN.y;
	// 第三版修订：近景（镜头 18 单位内满、40 单位外无）多一级细节（土粒、草簇）、田里的垄行
	float sgNear = 1.0 - smoothstep( 18.0, 40.0, distance( cameraPosition, vSgW ) );
	// 草地：三级细节明暗（近处可见草簇纹理）+ 大尺度的干湿斑块 + 林下压暗
	vec3 sgCol = sgTint * ( 0.76 + 0.5 * ( sgDA.r * 0.36 + sgDF.r * 0.28 + sgDM.r * 0.36 ) );
	if ( sgNear > 0.01 ) { vec4 sgDN = texture2D( sgDetA, sgP * 3.1 + vec2( 0.7, 0.2 ) ); sgCol *= 1.0 + ( sgDN.r - 0.5 ) * 0.24 * sgNear; }
	// 草色略降饱和，并按大尺度噪声做冷暖斑块（不再是一整片饱和的黄绿）
	sgCol = mix( vec3( dot( sgCol, vec3( 0.3, 0.59, 0.11 ) ) ), sgCol, 0.9 ) * mix( vec3( 1.035, 1.0, 0.93 ), vec3( 0.96, 1.0, 1.04 ), sgDM.b );
	sgCol = mix( sgCol, sgCol * vec3( 1.1, 1.03, 0.8 ), smoothstep( 0.5, 0.78, sgDM.g ) * 0.55 );
	sgCol = mix( sgCol, sgCol * vec3( 0.78, 0.86, 0.74 ), smoothstep( 0.55, 0.85, sgDM.a ) * 0.6 );
	sgCol *= 1.0 - 0.3 * sgForest;
	// 裸土：陡坡、干旱区的斑块
	float sgDry = clamp( ( sgTint.r - sgTint.g * 0.85 ) * 4.0 + 0.3, 0.0, 1.0 );
	float sgDirtW = smoothstep( 0.66, 0.9, sgDM.a * 0.62 + sgSlope * 0.95 + sgDry * 0.2 + ( sgDA.g - 0.5 ) * 0.2 );
	vec3 sgDirt = mix( vec3( 0.48, 0.39, 0.28 ), sgTint * vec3( 0.95, 0.85, 0.7 ), 0.35 ) * ( 0.78 + 0.44 * sgDA.g );
	sgCol = mix( sgCol, sgDirt, sgDirtW * 0.85 );
	// 农田：地块、犁沟、田埂
	float sgFarm = 1.0 - sgMat.a;
	float sgFw = 0.0;
	if ( sgFarm > 0.02 ) {
		vec4 sgDB = texture2D( sgDetB, sgP * 0.11 + vec2( 0.13, 0.71 ) );
		vec3 sgCrop3 = sgCrop( sgDB.b ) * ( 0.8 + 0.34 * sgDB.a );
		sgCrop3 = mix( sgCrop3, vec3( 0.58, 0.5, 0.36 ), step( sgDB.b, 0.03 ) );
		sgCrop3 = mix( sgCrop3, sgTint, 0.15 );
		if ( sgNear > 0.01 ) {
			// 垄行：每块田一个方向（按田块编号），近处才画
			vec2 sgRD = vec2( cos( sgDB.b * 6.2832 ), sin( sgDB.b * 6.2832 ) );
			sgCrop3 *= mix( 1.0, 0.86 + 0.14 * sin( dot( sgP, sgRD ) * 38.0 ), sgNear * step( 0.03, sgDB.b ) );
		}
		sgFw = smoothstep( 0.3, 0.52, sgFarm + ( sgDM.r - 0.5 ) * 0.55 ) * ( 1.0 - smoothstep( 0.1, 0.26, sgSlope ) );
		sgCol = mix( sgCol, sgCrop3, sgFw );
	}
	// 沙：海滩与河岸（按高度）、沙漠（按群落）
	float sgBeach = ( 1.0 - smoothstep( 0.2, 0.48, sgH + ( sgDA.b - 0.5 ) * 0.14 ) ) * max( sgNearW, 1.0 - smoothstep( -0.02, 0.05, sgH ) );
	// 波纹只在沙漠里明显，海滩、河岸以细噪声为主
	float sgRip = mix( 0.08, 0.26, smoothstep( 0.3, 0.8, sgMat.r ) );
	vec3 sgSand = mix( vec3( 0.87, 0.8, 0.62 ), sgTint * 1.05, clamp( sgMat.r * 0.7, 0.0, 0.6 ) ) * ( 1.0 - sgRip * 0.55 + sgRip * sgDA.b + ( sgDF.r - 0.5 ) * 0.08 );
	sgSand *= mix( 0.8, 1.0, smoothstep( 0.0, 0.22, sgH ) );
	sgCol = mix( sgCol, sgSand, max( sgBeach, smoothstep( 0.2, 0.7, sgMat.r + ( sgDM.a - 0.5 ) * 0.25 ) * ( 1.0 - sgFw ) ) );
	// 岩石：陡坡与高山（三平面投影，避免峭壁上的纹理拉伸）
	float sgRockW = smoothstep( 0.4, 0.62, sgSlope + ( sgDM.a - 0.5 ) * 0.22 - sgMat.g * 0.12 );
	sgRockW = max( sgRockW, smoothstep( 4.4, 6.6, sgH + ( sgDM.r - 0.5 ) * 1.6 + sgMat.g * 1.0 ) );
	if ( sgRockW > 0.004 ) {
		vec3 sgBw = sgN * sgN; sgBw *= sgBw; sgBw /= ( sgBw.x + sgBw.y + sgBw.z );
		float sgR = texture2D( sgDetB, vSgW.zy * 0.19 ).r * sgBw.x + texture2D( sgDetB, vSgW.xz * 0.19 ).r * sgBw.y + texture2D( sgDetB, vSgW.xy * 0.19 ).r * sgBw.z;
		vec3 sgRockC = mix( vec3( 0.46, 0.44, 0.41 ), vec3( 0.56, 0.47, 0.37 ), clamp( sgMat.g, 0.0, 1.0 ) ) * ( 0.55 + 0.75 * sgR );
		sgCol = mix( sgCol, sgRockC, sgRockW );
		sgAO += ( sgR - 0.5 ) * 0.25 * sgRockW;
	}
	// 雪：雪线以上、坡度不太陡处，边缘带噪声
	float sgSnowW = smoothstep( 0.3, 0.62, sgMat.b + ( sgDA.a - 0.5 ) * 0.5 + ( sgDM.a - 0.5 ) * 0.3 - sgSlope * 0.7 );
	sgCol = mix( sgCol, vec3( 0.8, 0.83, 0.88 ) * ( 0.88 + 0.16 * sgDA.a ), sgSnowW );
	// 水下的海床
	sgCol = mix( sgCol, vec3( 0.6, 0.57, 0.45 ) * ( 0.85 + 0.2 * sgDA.b ), smoothstep( -0.05, -0.7, sgH ) * 0.75 );
	sgCol *= 0.74 + 0.52 * clamp( sgAO, 0.0, 1.0 );
	diffuseColor.rgb = sgCol;
`;
  const TERRAIN_FS_NORMAL = '#include <normal_fragment_maps>\n\tnormal = normalize( ( viewMatrix * vec4( sgN, 0.0 ) ).xyz );';
  // 高光肩部：与旧版地形材质相同（向阳的亮面不截断成纯白）
  const SHOULDER_KNEE = '0.8';
  const SHOULDER =
    '\tfloat sgPeak = max( max( outgoingLight.r, outgoingLight.g ), outgoingLight.b );\n' +
    '\tif ( sgPeak > ' + SHOULDER_KNEE + ' ) outgoingLight *= ( ' + SHOULDER_KNEE + ' + ( 1.0 - ' + SHOULDER_KNEE + ' ) * ( 1.0 - exp( ( ' + SHOULDER_KNEE +
    ' - sgPeak ) / ( 1.0 - ' + SHOULDER_KNEE + ' ) ) ) ) / sgPeak;\n' +
    '\t#include <opaque_fragment>';

  // 城池 / 关隘 / 桥的砖石材质（第三版修订）：在 LowPoly 光照之上按世界坐标程序化生成——
  // 竖直墙面为错缝砖石层（每块明暗略异、灰缝压暗；只作用于低饱和度的墙色，旗帜、门窗等彩色部分基本不变），
  // 坡面为筒瓦（沿檐方向的瓦垄 + 逐行的瓦缝），平顶为方砖。随镜头距离淡出（远处不出现摩尔纹）
  const MASONRY_VS_PARS = 'varying vec3 vSgMW;\nvarying vec3 vSgMN;\nvarying float vSgMD;\n';
  const MASONRY_VS_MAIN = '#include <project_vertex>\n\tvSgMW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;\n\tvSgMN = normalize( mat3( modelMatrix ) * objectNormal );\n\tvSgMD = - mvPosition.z;\n';
  const MASONRY_FS_PARS = `varying vec3 vSgMW;
varying vec3 vSgMN;
varying float vSgMD;
uniform vec2 sgMFade;
float sgMHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
`;
  const MASONRY_FS = `#include <color_fragment>
	{
		float sgFd = 1.0 - smoothstep( sgMFade.x, sgMFade.y, vSgMD );
		if ( sgFd > 0.0 ) {
			vec3 n = normalize( vSgMN );
			vec3 p = vSgMW;
			vec3 c = diffuseColor.rgb;
			float mx = max( max( c.r, c.g ), c.b ), mn = min( min( c.r, c.g ), c.b );
			float sat = ( mx - mn ) / max( mx, 0.001 );
			float ay = abs( n.y );
			float k = 1.0;
			// 墙面：错缝砖石
			float wW = ( 1.0 - smoothstep( 0.25, 0.4, ay ) ) * clamp( 1.0 - ( sat - 0.25 ) * 2.2, 0.0, 1.0 );
			if ( wW > 0.0 ) {
				float u = abs( n.x ) > abs( n.z ) ? p.z : p.x;
				float row = floor( p.y / 0.052 );
				float uu = u / 0.12 + mod( row, 2.0 ) * 0.5;
				float fy = fract( p.y / 0.052 ), fu = fract( uu );
				float mort = 1.0 - smoothstep( 0.05, 0.16, min( fy, 1.0 - fy ) ) * smoothstep( 0.03, 0.08, min( fu, 1.0 - fu ) );
				float h = sgMHash( vec2( floor( uu ), row ) );
				k *= mix( 1.0, ( 0.9 + 0.16 * h ) * ( 1.0 - 0.24 * mort ), wW );
			}
			// 坡面：筒瓦
			float rW = smoothstep( 0.25, 0.4, ay ) * ( 1.0 - smoothstep( 0.9, 0.97, ay ) );
			if ( rW > 0.0 ) {
				vec2 t = normalize( vec2( - n.z, n.x ) + vec2( 1e-4, 0.0 ) );
				float u = dot( p.xz, t );
				float roll = 0.5 + 0.5 * sin( u / 0.04 * 6.2832 );
				float fy = fract( p.y / 0.03 );
				k *= mix( 1.0, ( 0.84 + 0.22 * roll * roll ) * ( 1.0 - 0.18 * ( 1.0 - smoothstep( 0.0, 0.22, fy ) ) ), rW );
			}
			// 平顶：方砖
			float fW = smoothstep( 0.9, 0.97, ay ) * clamp( 1.0 - ( sat - 0.25 ) * 2.2, 0.0, 1.0 );
			if ( fW > 0.0 ) {
				vec2 g = p.xz / 0.14;
				vec2 f = abs( fract( g ) - 0.5 );
				float j = 1.0 - smoothstep( 0.42, 0.48, max( f.x, f.y ) );
				k *= mix( 1.0, ( 0.93 + 0.1 * sgMHash( floor( g ) ) ) * ( 0.86 + 0.14 * j ), fW * 0.8 );
			}
			diffuseColor.rgb *= mix( 1.0, k, sgFd );
		}
	}
`;
  const _masonry = {};
  function masonryMaterial(near, far) {
    near = near || 16; far = far || 30;
    const key = near + ':' + far;
    if (_masonry[key]) return _masonry[key];
    const mat = new LowPolyMaterial();
    const u = { sgMFade: { value: new THREE.Vector2(near, far) } };
    mat.onBeforeCompile = function masonryCompile(shader, renderer) {
      lowPolyCompile.call(this, shader, renderer);
      Object.assign(shader.uniforms, u);
      shader.vertexShader = MASONRY_VS_PARS + shader.vertexShader.replace('#include <project_vertex>', MASONRY_VS_MAIN);
      shader.fragmentShader = MASONRY_FS_PARS + shader.fragmentShader.replace('#include <color_fragment>', MASONRY_FS);
    };
    mat.customProgramCacheKey = () => 'sgMasonry';
    mat.name = 'Masonry';
    _masonry[key] = mat;
    return mat;
  }

  // ================================================= 第四版：Lanternvale 风格的地形 --
  // 战略地图的地面改用 SG.LP 的光照（与试点的地面、道具、城池同一套：包裹式太阳漫反射、半球天光、黄金时刻提亮、夜色调、
  // 琥珀色灯池、雾），着色是 Lanternvale 式的「绘制地面」：暖鼠尾草绿的草地上有水彩斑块、笔触、近处的草叶笔画与野花点，
  // 柔和的泥土、拼布般的田块（南方为水田）、奶油色的沙滩；山体按固定的三角格（1.25 单位，交替对角线，与网格的 LOD 无关）
  // 平面着色并逐面抖动亮度——低多边形的「手切」山坡（Lanternvale 的 MapTerrain 同样交替对角线），岩石按面取石色，雪落在朝上的面上。
  // 地形不描墨线。着色器取自 SG.LP.material 的着色器文本（只替换反照率与法线两处），光照与 LP 材质完全一致；LP 不可用时返回 null
  // （调用方退回 terrainMaterial）。
  //   绘制细节纹理（paintDetail，512²，可平铺）：R 水彩斑块（0.5 = 不变）、G 笔触（0.5 = 不变）、B 野花点、A 三叶草 / 草丛暗点。
  let _paint = null;
  function* paintDetailGen() {
    if (_paint) return _paint;
    const N = 512, cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const g = cv.getContext('2d', { willReadFrequently: true });
    const rnd = SG.SeededRandom(4242), r = () => rnd.nextDouble();
    const out = new Uint8Array(N * N * 4);
    const grab = ch => { const d = g.getImageData(0, 0, N, N).data; for (let i = 0; i < N * N; i++) out[i * 4 + ch] = d[i * 4]; };
    const tiled = fn => { for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) fn(ox, oy); };
    const blob = (x, y, rad, k, v, a, wob) => {
      // 不规则的水彩团：多边形半径按两级正弦扰动，从外到内叠几层（边缘柔、中间实）
      const n = 22, ph1 = r() * 6.28, ph2 = r() * 6.28;
      for (let layer = 0; layer < 6; layer++) {
        const s = 1.06 - layer * 0.09;
        g.fillStyle = `rgba(${v},${v},${v},${a})`;
        tiled((ox, oy) => {
          g.beginPath();
          for (let i = 0; i <= n; i++) {
            const t = i / n * Math.PI * 2, rr = rad * s * (1 + wob * (0.6 * Math.sin(t * 3 + ph1) + 0.4 * Math.sin(t * 5 + ph2)));
            const px = x + ox + Math.cos(t) * rr * k, py = y + oy + Math.sin(t) * rr;
            if (i) g.lineTo(px, py); else g.moveTo(px, py);
          }
          g.fill();
        });
      }
    };
    // R：水彩斑块（亮暖 / 暗冷两种）
    g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, N, N);
    for (let i = 0; i < 64; i++) {
      const light = r() < 0.5;
      blob(r() * N, r() * N, 26 + r() * 64, 0.7 + r() * 0.6, light ? 196 : 66, 0.12, 0.22);
      if ((i & 15) === 15) yield;
    }
    grab(0);
    yield;
    // G：笔触（短而略弯的刷痕，亮暖 / 暗冷）
    g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, N, N);
    g.lineCap = 'round';
    for (let i = 0; i < 900; i++) {
      const x = r() * N, y = r() * N, len = 12 + r() * 30, a = (r() - 0.5) * 1.3 - Math.PI / 2, light = r() < 0.55;
      const v = light ? 172 + (r() * 24 | 0) : 78 + (r() * 22 | 0);
      g.strokeStyle = `rgba(${v},${v},${v},0.5)`;
      g.lineWidth = 2.5 + r() * 4.5;
      const bx = Math.cos(a + 0.5) * len * 0.18, by = Math.sin(a + 0.5) * len * 0.18;
      tiled((ox, oy) => {
        g.beginPath(); g.moveTo(x + ox, y + oy);
        g.quadraticCurveTo(x + ox + Math.cos(a) * len * 0.5 + bx, y + oy + Math.sin(a) * len * 0.5 + by, x + ox + Math.cos(a) * len, y + oy + Math.sin(a) * len);
        g.stroke();
      });
      if ((i & 127) === 127) yield;
    }
    grab(1);
    yield;
    // B：野花点（成簇）
    g.fillStyle = 'rgb(0,0,0)'; g.fillRect(0, 0, N, N);
    g.fillStyle = 'rgb(255,255,255)';
    for (let c = 0; c < 46; c++) {
      const cx = r() * N, cy = r() * N, m = 4 + (r() * 9 | 0), sp = 10 + r() * 18;
      for (let k = 0; k < m; k++) {
        const a = r() * 6.28, d = Math.sqrt(r()) * sp, rad = 2.6 + r() * 2.2;
        tiled((ox, oy) => { g.beginPath(); g.arc(cx + ox + Math.cos(a) * d, cy + oy + Math.sin(a) * d, rad, 0, Math.PI * 2); g.fill(); });
      }
    }
    grab(2);
    yield;
    // A：三叶草 / 草丛暗点（三瓣的小团）
    g.fillStyle = 'rgb(0,0,0)'; g.fillRect(0, 0, N, N);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    for (let c = 0; c < 70; c++) {
      const cx = r() * N, cy = r() * N, m = 3 + (r() * 6 | 0), sp = 8 + r() * 16;
      for (let k = 0; k < m; k++) {
        const a = r() * 6.28, d = Math.sqrt(r()) * sp, rad = 2.4 + r() * 2.2, x0 = cx + Math.cos(a) * d, y0 = cy + Math.sin(a) * d, rot = r() * 6.28;
        tiled((ox, oy) => {
          for (let q = 0; q < 3; q++) { g.beginPath(); g.arc(x0 + ox + Math.cos(rot + q * 2.09) * rad * 0.8, y0 + oy + Math.sin(rot + q * 2.09) * rad * 0.8, rad, 0, Math.PI * 2); g.fill(); }
        });
      }
      if ((c & 31) === 31) yield;
    }
    grab(3);
    const t = new THREE.DataTexture(out, N, N, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    if (Gfx.renderer) t.anisotropy = Math.min(4, Gfx.renderer.capabilities.getMaxAnisotropy());
    t.needsUpdate = true;
    _paint = t;
    return t;
  }

  const LPT_VS_PARS = 'varying vec3 vSgW;\n';
  const LPT_FS_PARS = `
uniform sampler2D sgDetA;
uniform sampler2D sgDetB;
uniform sampler2D sgPaint;
uniform sampler2D sgBlade;
uniform sampler2D sgMapN;
uniform sampler2D sgMapC;
uniform sampler2D sgMapM;
uniform sampler2D sgMapX;
uniform sampler2D sgOutC;
uniform sampler2D sgOutM;
uniform sampler2D sgFacet;
uniform vec4 sgXfN;
uniform vec4 sgXfC;
uniform vec4 sgXfO;
uniform vec4 sgInner;
uniform vec4 sgFacetXf;    // 面纹理原点 x, z（地图坐标）, 三角格边长, 0
uniform vec4 sgFacetSz;    // 1 / 宽, 1 / 高, 面化强度, 逐面抖动
uniform vec4 sgPaintK;     // x 草叶笔画近景距离, y 远, z 野花密度, w 斑块强度
uniform vec4 sgSeason;     // 四季：x 秋 y 冬 z 春 w 夏
varying vec3 vSgW;
#define SG_SNOW_FACET 0.65
// 分支里的取样（隐式导数在非一致的控制流里无定义）：显式 LOD
#if __VERSION__ >= 300
#define SG_TEX0( t, uv ) textureLod( t, uv, 0.0 )
#define SG_TEXL( t, uv, l ) textureLod( t, uv, l )
#else
#define SG_TEX0( t, uv ) texture2D( t, uv )
#define SG_TEXL( t, uv, l ) texture2D( t, uv )
#endif
float sgHash( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }
vec3 sgCropLV( float id ) {
  vec3 c = vec3( 0.60, 0.71, 0.36 );                          // 青苗
  c = mix( c, vec3( 0.85, 0.73, 0.38 ), step( 0.2, id ) );    // 熟麦
  c = mix( c, vec3( 0.64, 0.49, 0.34 ), step( 0.36, id ) );   // 翻耕的土
  c = mix( c, vec3( 0.53, 0.66, 0.32 ), step( 0.5, id ) );    // 菜畦
  c = mix( c, vec3( 0.80, 0.70, 0.42 ), step( 0.64, id ) );   // 粟
  c = mix( c, vec3( 0.70, 0.75, 0.40 ), step( 0.78, id ) );   // 嫩黄绿
  c = mix( c, vec3( 0.86, 0.79, 0.40 ), step( 0.9, id ) );    // 油菜花
  return c;
}
`;
  const LPT_FS_MAIN = `
	// ---- 绘制地面（第四版）----
	vec2 sgP = vec2( vSgW.x, - vSgW.z );
	float sgH = vSgW.y;
	float sgCamD = length( vViewPosition );
	vec3 sgTint = vec3( 0.0 );
	vec4 sgMat = vec4( 0.0 );
	vec4 sgX = vec4( 0.0 );
	float sgForest = 0.0, sgAO = 0.5, sgWI = 0.0;
	vec3 sgNs = normalize( ( vec4( vNormalV, 0.0 ) * viewMatrix ).xyz );
	float sgNearW = 1.0;
	{
		vec2 e = min( sgP - sgInner.xy, sgInner.zw - sgP );
		sgWI = clamp( min( e.x, e.y ) * 0.2, 0.0, 1.0 );
		if ( sgWI < 1.0 ) {
			vec2 uvO = sgP * sgXfO.zw + sgXfO.xy;
			sgTint = texture2D( sgOutC, uvO ).rgb * ( 1.0 - sgWI );
			sgMat = texture2D( sgOutM, uvO ) * ( 1.0 - sgWI );
		}
		if ( sgWI > 0.0 ) {
			vec2 uvC = sgP * sgXfC.zw + sgXfC.xy;
			vec4 ic = texture2D( sgMapC, uvC );
			vec2 uvN = sgP * sgXfN.zw + sgXfN.xy;
			vec4 tn = texture2D( sgMapN, uvN );
			vec3 n2 = vec3( tn.r * 2.0 - 1.0, 0.0, tn.g * 2.0 - 1.0 );
			n2.y = sqrt( max( 0.0, 1.0 - dot( n2.xz, n2.xz ) ) );
			sgTint += ic.rgb * sgWI;
			sgMat += texture2D( sgMapM, uvC ) * sgWI;
			sgX = texture2D( sgMapX, uvC ) * sgWI;
			sgForest = ic.a * sgWI;
			sgAO = mix( 0.5, tn.b, sgWI );
			sgNs = normalize( mix( sgNs, n2, sgWI ) );
			// 附近有水（四邻最低处的高度 < 0.03–0.2）才有沙滩：构建时预先算好在 sgMapX.b（原来每像素四次取样）
			sgNearW = 1.0 - sgWI + sgX.b;
		}
	}
	// 固定三角格上的面法线（与 LOD 网格无关）与面编号。
	// 第四轮：等边三角格，边长 sgFacetXf.z，两条基向量与地图 x 轴成 15° / 75°：三组格线（15°、75°、135°）都不与
	// 屏幕的横竖方向平行（原来的方格与 x / z 轴对齐，镜头不转时陡坡上是竖直 / 水平的硬边方块与竖条纹）。
	// sgFp = 格坐标（原点在面纹理的第一格；构建见 map-view.js terrain.facets）；每格沿 (1,0)–(0,1) 对角线分成两个三角形。
	// sgFk：一格在屏幕上小于约 3 像素时淡出面化（远看的三角格只剩条纹状的闪烁）；导数在分支外求
	vec2 sgFp = mat2( 1.11536, -0.29886, -0.29886, 1.11536 ) * ( sgP - sgFacetXf.xy ) / sgFacetXf.z;
	float sgFpW = length( fwidth( sgFp ) );
	float sgFk = 1.0 - smoothstep( 0.12, 0.34, sgFpW );
	vec3 sgNf = sgNs;
	float sgFid = 0.5;
	// 平地（平滑坡度很小、不在高山）不取面法线：面化只落在岩坡与高山上
	if ( sgWI > 0.0 && sgFk > 0.001 && ( 1.0 - sgNs.y > 0.025 || sgH > 3.6 ) ) {
		vec2 fp = sgFp;
		vec2 cell = floor( fp ), f = fp - cell;
		vec4 fn = texture2D( sgFacet, ( cell + 0.5 ) * sgFacetSz.xy );
		float triB = step( 1.0, f.x + f.y );
		vec2 nxz = mix( fn.rg, fn.ba, triB ) * 2.0 - 1.0;
		vec3 nf = vec3( nxz.x, sqrt( max( 0.0, 1.0 - dot( nxz, nxz ) ) ), nxz.y );
		sgNf = normalize( mix( sgNs, nf, sgWI * sgFk ) );
		sgFid = mix( 0.5, sgHash( cell * 2.0 + vec2( triB * 0.5, 0.25 ) ), sgFk );
	}
	float sgSlopeS = 1.0 - sgNs.y, sgSlopeF = 1.0 - sgNf.y;
	// 陡坡：绘制纹理是从正上方投下来的，陡坡上会拉成竖直的条纹——陡处收掉斑块与笔触，泥土 / 岩石取平涂色
	float sgSteep = smoothstep( 0.24, 0.5, sgSlopeS );
	// 绘制：大 / 中两级水彩斑块 + 笔触
	vec4 sgPL = texture2D( sgPaint, sgP * 0.031 + vec2( 0.17, 0.53 ) );
	vec4 sgPM = texture2D( sgPaint, sgP * 0.113 + vec2( 0.61, 0.29 ) );
	// 雪：雪线以上朝上的面（先算权重：雪地上不用岩坡的细三角格，改用下面的大三角面）
	// （第三轮：雪的边界按平滑坡度，不再沿三角格切出白 / 灰相间的面；第四轮：边界收紧，半雪处不透出草的黄绿）
	float sgSnowW = smoothstep( 0.3, 0.5, sgMat.b + ( sgPM.r - 0.5 ) * 0.4 + ( sgPL.g - 0.5 ) * 0.25 - sgSlopeS * 0.55 );
	// 第四轮：雪的面——两倍大的三角格，每个三角形取重心处的平滑法线：几块干净的大平面（试点与 Lanternvale 的低多边形面），
	// 不是没有起伏的一团白雾；不按面抖动亮度（不回到白 / 淡紫交替的皱纸）
	vec3 sgNc = sgNs;
	float sgFkC = 1.0 - smoothstep( 0.12, 0.34, sgFpW * 0.5 );
	if ( sgSnowW > 0.01 && sgWI > 0.0 && sgFkC > 0.001 ) {
		vec2 cp = sgFp * 0.5, cc = floor( cp ), cf = cp - cc;
		vec2 cen = cc + mix( vec2( 0.33333 ), vec2( 0.66667 ), step( 1.0, cf.x + cf.y ) );
		vec2 wp = sgFacetXf.xy + sgFacetXf.z * 2.0 * ( mat2( 0.96593, 0.25882, 0.25882, 0.96593 ) * cen );
		vec4 tc = SG_TEX0( sgMapN, wp * sgXfN.zw + sgXfN.xy );
		vec3 nc = vec3( tc.r * 2.0 - 1.0, 0.0, tc.g * 2.0 - 1.0 );
		nc.y = sqrt( max( 0.0, 1.0 - dot( nc.xz, nc.xz ) ) );
		sgNc = normalize( mix( sgNs, nc, sgWI * sgFkC ) );
	}
	// 岩石：陡坡与高山（按面取石色：低多边形的手切岩面）
	// （岩区的边界按平滑坡度与面坡度各半：不切成三角形的斑块）
	// 平滑坡度已近岩坡、或已到高山时才让面坡度参与（草坡上全用平滑坡度：泥土 / 岩石的边界不显出格线）
	float sgSlopeR = mix( sgSlopeS, sgSlopeF, 0.4 * max( smoothstep( 0.24, 0.42, sgSlopeS ), smoothstep( 4.2, 5.4, sgH ) ) );
	float sgRockW = smoothstep( 0.36, 0.54, sgSlopeR + ( sgPL.g - 0.5 ) * 0.2 - sgMat.g * 0.1 ) * ( 1.0 - sgX.a );
	sgRockW = max( sgRockW, smoothstep( 4.4, 6.4, sgH + ( sgPL.r - 0.5 ) * 1.4 + sgMat.g * 1.0 ) * ( 1.0 - sgX.a ) );
	// 面化只在岩坡、高山（Lanternvale 的地面是平滑的绘制草地；草坡上的三角格会把人工削出的坡折显成长直线）；
	// 河岸、水下与海边的低地不面化
	// （只在岩色已明显的地方：草色的山顶上若隐若现的格线很难看）
	// （第四轮：雪上改用大三角格的面，强度 SG_SNOW_FACET）
	float sgFacetW = sgFacetSz.z * smoothstep( 0.05, 0.55, sgH ) * ( 1.0 - sgX.a ) * mix( smoothstep( 0.2, 0.6, sgRockW ), SG_SNOW_FACET, sgSnowW );
	vec3 sgN = normalize( mix( sgNs, normalize( mix( sgNf, sgNc, sgSnowW ) ), sgFacetW ) );
	float sgNear = 1.0 - smoothstep( sgPaintK.x, sgPaintK.y, sgCamD );
	float sgBl = ( ( sgPL.r - 0.5 ) * 1.0 + ( sgPM.r - 0.5 ) * 0.55 ) * sgPaintK.w * ( 1.0 - sgSteep );
	vec3 sgCol = sgTint * ( 1.0 + sgBl * 0.3 );
	sgCol = mix( sgCol, sgCol * vec3( 1.07, 1.04, 0.86 ), smoothstep( 0.06, 0.3, sgBl ) * 0.75 );
	sgCol = mix( sgCol, sgCol * vec3( 0.88, 0.97, 1.03 ), smoothstep( -0.06, -0.3, sgBl ) * 0.75 );
	sgCol *= 1.0 + ( sgPM.g - 0.5 ) * 0.2 * ( 1.0 - sgSteep );
	// 林下：更暗、更冷的苔绿
	sgCol = mix( sgCol, sgCol * vec3( 0.8, 0.88, 0.84 ), sgForest * 0.6 );
	// 泥土：陡坡、荒地、城郊与村落踩出的地面
	float sgDirtW = smoothstep( 0.62, 0.88, ( ( sgPL.g - 0.5 ) * 0.5 + 0.5 * sgPM.r - 0.25 ) * ( 1.0 - 0.75 * sgSteep ) + 0.25 + sgSlopeR * ( 1.1 - sgX.a ) + sgMat.g * 0.3 - 0.02 ) * ( 1.0 - sgMat.b );
	sgDirtW = max( sgDirtW, smoothstep( 0.15, 0.75, sgX.g + ( sgPM.r - 0.5 ) * 0.5 ) );
	vec3 sgDirtC = mix( vec3( 0.66, 0.5, 0.34 ), vec3( 0.75, 0.6, 0.41 ), sgPM.r );
	sgDirtC = mix( sgDirtC, vec3( 0.56, 0.41, 0.27 ), smoothstep( 0.55, 0.85, sgPM.g ) * 0.5 );
	sgDirtC = mix( sgDirtC, sgTint * vec3( 1.1, 0.92, 0.72 ), 0.2 );
	sgDirtC = mix( sgDirtC, vec3( 0.64, 0.52, 0.39 ), sgSteep * 0.8 );
	sgCol = mix( sgCol, sgDirtC, sgDirtW * 0.85 );
	// 田块：拼布般的作物色、田埂；南方水田（青绿带水光）
	float sgFarm = 1.0 - sgMat.a;
	float sgFw = 0.0;
	if ( sgFarm > 0.02 ) {
		vec4 sgDB = texture2D( sgDetB, sgP * 0.11 + vec2( 0.13, 0.71 ) );
		float id = sgDB.b;
		vec3 crop = sgCropLV( id ) * ( 0.9 + 0.16 * sgDB.a );
		vec2 rd = vec2( cos( id * 6.2832 ), sin( id * 6.2832 ) );
		float row = 0.5 + 0.5 * sin( dot( sgP, rd ) * 24.0 );
		float rowK = ( 1.0 - smoothstep( 24.0, 60.0, sgCamD ) ) * step( 0.03, id );
		crop *= mix( 1.0, 0.93 + 0.09 * row, rowK );
		// 水田：青绿的秧苗，少数田块灌水（带天光的浅青），田埂是草绿
		vec3 pad = mix( vec3( 0.45, 0.63, 0.31 ), vec3( 0.56, 0.68, 0.33 ), step( 0.5, fract( id * 5.0 ) ) ) * ( 0.93 + 0.1 * sgPM.r );
		pad = mix( pad, vec3( 0.74, 0.7, 0.38 ), step( 0.82, fract( id * 3.0 ) ) * 0.8 );
		pad = mix( pad, vec3( 0.5, 0.66, 0.6 ), step( 0.78, fract( id * 7.0 ) ) * 0.75 );
		crop = mix( crop, pad, clamp( sgX.r, 0.0, 1.0 ) );
		crop = mix( crop, mix( vec3( 0.66, 0.6, 0.42 ), vec3( 0.52, 0.64, 0.38 ), clamp( sgX.r, 0.0, 1.0 ) ), step( id, 0.03 ) );
		crop = mix( crop, sgTint, 0.1 );
		sgFw = smoothstep( 0.3, 0.52, sgFarm + ( sgPM.r - 0.5 ) * 0.5 ) * ( 1.0 - smoothstep( 0.1, 0.26, sgSlopeS ) );
		// 村落、城郊踩实的泥地上没有庄稼（村舍不落在田块上）
		sgFw *= 1.0 - smoothstep( 0.2, 0.42, sgX.g );
		sgCol = mix( sgCol, crop, sgFw );
	}
	// 沙：海滩、河滩（按高度，附近要有水）与沙漠（按群落）
	float sgBeach = ( 1.0 - smoothstep( 0.18, 0.46, sgH + ( sgPM.g - 0.5 ) * 0.14 ) ) * max( sgNearW, 1.0 - smoothstep( -0.02, 0.05, sgH ) );
	float sgSandW = max( sgBeach, smoothstep( 0.2, 0.7, sgMat.r + ( sgPL.r - 0.5 ) * 0.3 ) * ( 1.0 - sgFw ) );
	if ( sgSandW > 0.003 ) {
		vec4 sgDA = texture2D( sgDetA, sgP * 0.23 );
		float sgRip = mix( 0.06, 0.22, smoothstep( 0.3, 0.8, sgMat.r ) );
		vec3 sgSand = mix( vec3( 0.91, 0.84, 0.64 ), sgTint * 1.04, clamp( sgMat.r * 0.7, 0.0, 0.6 ) );
		sgSand *= 1.0 - sgRip * 0.5 + sgRip * sgDA.b + ( sgPM.r - 0.5 ) * 0.1;
		sgSand *= mix( 0.86, 1.0, smoothstep( 0.0, 0.22, sgH ) );
		sgCol = mix( sgCol, sgSand, sgSandW );
	}
	if ( sgRockW > 0.004 ) {
		vec3 sgStone = mix( vec3( 0.66, 0.62, 0.57 ), vec3( 0.72, 0.63, 0.53 ), clamp( sgMat.g * 0.6 + sgMat.r, 0.0, 1.0 ) );
		sgStone = mix( sgStone, vec3( 0.53, 0.49, 0.46 ), sgFid * 0.5 );
		sgStone *= 0.9 + 0.2 * mix( texture2D( sgDetB, vSgW.xz * 0.19 ).r, 0.5, sgSteep * 0.7 );
		sgCol = mix( sgCol, sgStone, sgRockW );
	}
	// 雪（权重见上）：平滑的冷白，坡上偏淡青灰（不按面抖动：不再是白 / 淡紫交替的皱纸）；
	// 底色略冷，午后的暖光下仍是白里带青（Lanternvale skyreach 的雪地），不是桃色
	// （第四轮：坡上的淡青灰按大三角面的坡度取——每个面一个颜色，不再是柔边的青灰大斑）
	float sgSlopeSn = mix( sgSlopeS, 1.0 - sgNc.y, 0.8 );
	vec3 sgSnow = mix( vec3( 0.92, 0.94, 0.98 ), vec3( 0.79, 0.84, 0.93 ), clamp( smoothstep( 0.04, 0.32, sgSlopeSn ) * 0.75 + ( sgPM.g - 0.5 ) * 0.12, 0.0, 1.0 ) );
	// 第四轮：雪上稀疏的深色石点（风吹露出的岩石，坡上、脊上多些；Lanternvale skyreach 雪地上的小石子）
	// （绘制纹理的野花点层：只在有雪处取样，LOD 按屏幕上的格距显式给出。两级：策略视角用约 14 单位一张（点半径 0.07–0.13），
	// 近景换成三倍细的一级（点在屏幕上大致同样大小：近看是小石子，不是一块块牛斑）；远到点不足两像素时淡出）
	if ( sgSnowW > 0.01 ) {
		float upx = sgFpW * sgFacetXf.z * 0.85;                   // 每像素约多少世界单位
		float kNear = smoothstep( 0.02, 0.013, upx ), kFar = smoothstep( 0.16, 0.1, upx );
		float sgSpk = 0.0;
		if ( kNear < 0.999 && kFar > 0.001 ) {
			vec4 sp = SG_TEXL( sgPaint, sgP * 0.07 + vec2( 0.31, 0.77 ), log2( max( upx * 0.07 * 512.0, 1.0 ) ) );
			sgSpk += smoothstep( 0.55, 0.8, sp.b ) * ( 1.0 - kNear ) * kFar;
		}
		if ( kNear > 0.001 ) {
			vec4 sp = SG_TEXL( sgPaint, sgP * 0.21 + vec2( 0.67, 0.23 ), log2( max( upx * 0.21 * 512.0, 1.0 ) ) );
			sgSpk += smoothstep( 0.55, 0.8, sp.b ) * kNear;
		}
		sgSpk *= ( 0.3 + 0.7 * smoothstep( 0.06, 0.28, sgSlopeS ) ) * step( 0.45, sgPL.r );
		sgSnow = mix( sgSnow, vec3( 0.50, 0.53, 0.60 ), 0.5 * sgSpk );
	}
	// 四季：草地与田随月份变色（春嫩绿、夏浓绿、秋赭黄赤褐与金黄稻田、冬枯黄）；冬天北方与高处积雪（斑块状）
	if ( sgSeason.x + sgSeason.y + sgSeason.z + sgSeason.w > 0.001 ) {
		float sgVeg = ( 1.0 - sgSandW ) * ( 1.0 - sgRockW ) * ( 1.0 - sgDirtW * 0.6 ) * smoothstep( -0.02, 0.12, sgH );
		float sgGrn = clamp( ( sgCol.g - max( sgCol.r, sgCol.b ) ) * 7.0 + 0.15, 0.0, 1.0 ) * sgVeg;
		float sgFv = max( sgGrn, sgFw * sgVeg );
		float sgLu = dot( sgCol, vec3( 0.3, 0.55, 0.15 ) );
		sgCol = mix( sgCol, sgCol * vec3( 1.05, 1.1, 0.86 ) + vec3( 0.02, 0.03, 0.0 ), sgSeason.z * sgGrn * 0.8 );
		sgCol = mix( sgCol, sgCol * vec3( 0.8, 0.94, 0.78 ), sgSeason.w * sgGrn * 0.7 );
		vec3 sgAut = mix( vec3( 0.78, 0.63, 0.33 ), vec3( 0.72, 0.42, 0.23 ), smoothstep( 0.35, 0.75, sgPL.b ) ) * ( 0.72 + sgLu * 1.25 );
		sgAut = mix( sgAut, vec3( 0.88, 0.74, 0.38 ), sgFw * 0.7 );
		sgCol = mix( sgCol, sgAut, sgSeason.x * sgFv * 0.62 );
		sgCol = mix( sgCol, vec3( sgLu ) * vec3( 1.1, 1.0, 0.84 ) * 1.04, sgSeason.y * sgFv * 0.75 );
		float sgLat = clamp( ( sgP.y - sgInner.y ) / max( sgInner.w - sgInner.y, 1.0 ), 0.0, 1.0 );
		float sgWs = sgSeason.y * ( 0.3 + sgLat * 0.88 + sgH * 0.07 ) + ( sgPL.g - 0.5 ) * 0.45 + ( sgPM.r - 0.5 ) * 0.25 - sgSlopeS * 0.6;
		sgSnowW = max( sgSnowW, smoothstep( 0.68, 0.9, sgWs ) * smoothstep( 0.02, 0.15, sgH ) * ( 1.0 - sgBeach ) * step( 0.001, sgSeason.y ) );
	}
	// 青绿山水（第五版）：山脚赭金 → 山腰石绿 → 山顶石青。只按坡度与高度罩色（不看像素颜色），明暗仍由光照给；
	// 干旱、荒芜的地方（安息、西域）少罩：那里的山是赭石色
	{
		float jn = ( sgPL.r - 0.5 ) * 1.2 + ( sgPM.r - 0.5 ) * 0.4;
		float jw = smoothstep( 0.012, 0.13, sgSlopeS ) * smoothstep( 0.55, 1.7, sgH + jn * 0.4 ) * 0.8;
		jw = max( jw, smoothstep( 1.5, 3.4, sgH + jn * 0.5 ) * 0.9 );
		jw *= ( 1.0 - sgFw ) * ( 1.0 - sgX.a ) * ( 1.0 - smoothstep( 0.15, 0.6, sgX.g ) );
		float jd = clamp( sgMat.r * 1.2 + sgMat.g * 0.7, 0.0, 1.0 );
		vec3 jc = mix( vec3( 0.47, 0.69, 0.40 ), vec3( 0.27, 0.63, 0.50 ), smoothstep( 1.0, 3.0, sgH + jn ) );
		jc = mix( jc, vec3( 0.30, 0.53, 0.66 ), smoothstep( 2.8, 6.6, sgH + jn ) );
		vec3 jo = mix( vec3( 0.80, 0.62, 0.40 ), vec3( 0.66, 0.50, 0.44 ), smoothstep( 2.0, 6.0, sgH + jn ) );   // 赭石
		jc = mix( jc, jo, smoothstep( 0.25, 0.8, jd ) );
		sgCol = mix( sgCol, jc * ( 0.6 + 0.75 * dot( sgCol, vec3( 0.3, 0.55, 0.15 ) ) ), jw * 0.78 );
	}
	sgCol = mix( sgCol, sgSnow, sgSnowW );
	// 水下的沙底
	sgCol = mix( sgCol, vec3( 0.8, 0.76, 0.58 ) * ( 0.88 + 0.16 * sgPM.r ), smoothstep( -0.05, -0.7, sgH ) * 0.8 );
	// 近景：草叶笔画、野花点、三叶草暗点（只在草地上）
	float sgMeadow = ( 1.0 - sgFw ) * ( 1.0 - sgSandW ) * ( 1.0 - sgSnowW ) * ( 1.0 - sgRockW ) * ( 1.0 - sgDirtW * 0.7 );
	if ( sgNear * sgMeadow > 0.01 ) {
		vec3 bl = texture2D( sgBlade, sgP * 0.55 ).rgb * 2.0;
		sgCol *= mix( vec3( 1.0 ), bl, 0.7 * sgNear * sgMeadow );
		vec4 pf = texture2D( sgPaint, sgP * 0.43 + vec2( 0.05, 0.71 ) );
		float fh = sgHash( floor( sgP * 2.2 ) );
		vec3 fc = fh < 0.3 ? vec3( 0.98, 0.96, 0.9 ) : fh < 0.55 ? vec3( 0.98, 0.84, 0.36 ) : fh < 0.8 ? vec3( 0.93, 0.62, 0.72 ) : vec3( 0.7, 0.6, 0.92 );
		float fw = smoothstep( 0.45, 0.8, pf.b ) * sgNear * sgMeadow * ( 1.0 - sgForest ) * sgPaintK.z;
		sgCol *= 1.0 - smoothstep( 0.4, 0.9, pf.a ) * 0.22 * sgNear * sgMeadow;
		sgCol = mix( sgCol, fc, fw );
	}
	// 面的亮度抖动（坡地才有：平地上看不出三角拼块）、向阳的脊亮 / 沟里暗
	sgCol *= 1.0 + ( sgFid - 0.5 ) * sgFacetSz.w * smoothstep( 0.02, 0.18, sgSlopeF ) * smoothstep( 0.2, 0.6, sgRockW ) * smoothstep( 0.05, 0.55, sgH ) * ( 1.0 - sgSnowW );
	sgCol *= 0.86 + 0.28 * clamp( sgAO, 0.0, 1.0 );
	vec3 n = normalize( ( viewMatrix * vec4( sgN, 0.0 ) ).xyz );
`;
  // LP 的 LowPoly 着色器 → 地形着色器（锚点不在时返回 null）
  let _lptSrc;
  function lpTerrainSource() {
    if (_lptSrc !== undefined) return _lptSrc;
    _lptSrc = null;
    const LP = SG.LP;
    if (!LP || !LP.material || !LP.globals || !LP.grassDetail) return null;
    const base = LP.material({});
    let vs = base.vertexShader, fs = base.fragmentShader;
    const rep = (s, a, b) => (s.indexOf(a) >= 0 ? s.replace(a, b) : null);
    vs = rep(vs, 'vColor = color;', 'vColor = vec4( 1.0, 1.0, 1.0, 0.0 );');
    vs = vs && rep(vs, 'worldPosition.xyz = lpWindSway( worldPosition.xyz, lpWind * uWindScale );', 'vSgW = worldPosition.xyz;');
    fs = rep(fs, 'vec3 n = normalize( vNormalV );', LPT_FS_MAIN);
    fs = fs && rep(fs, 'vec3 albedo = lpLin( vColor.rgb ) * uTint;', 'vec3 albedo = lpLin( clamp( sgCol, 0.0, 1.0 ) ) * uTint;');
    fs = fs && rep(fs, 'void main() {', LPT_FS_PARS + 'void main() {');
    if (!vs || !fs) { console.warn('lpTerrainMaterial: LP shader anchors not found; using the classic terrain material'); return null; }
    vs = rep(vs, 'void main() {', LPT_VS_PARS + 'void main() {');
    // 地形不加边缘光（Lanternvale/Terrain 的 rim = 0）
    const rimLine = fs.match(/float rim = pow\([^;]*;/);
    if (rimLine) fs = fs.replace(rimLine[0], 'float rim = 0.0;');
    // 第三轮：夜色调下的雪原（全图最亮的面）不要变成鲜艳的长春花蓝——按夜色强度把雪的饱和度收掉大半
    // （Lanternvale 夜里的浅色面是灰青）。第四轮：雪与其他很亮的地面（沙滩、盐碱）都收、改偏灰青；
    // 放在雾之后（远景的夜雾是深蓝）；夜色调强度 lpGrade.x 在深夜只有约 0.38，按 ×2.6 归一（原来直接乘它，最多只收掉三成）。锚点不在时照旧
    fs = rep(fs, 'col = mix( col, lpLin( uFlash.rgb ), clamp( uFlash.a, 0.0, 1.0 ) );', 'col = mix( col, lpLin( uFlash.rgb ), clamp( uFlash.a, 0.0, 1.0 ) );\n  if ( lpGrade.x > 0.0 ) col = mix( col, vec3( dot( col, LV_LUMA ) * 1.2 ) * vec3( 0.88, 0.96, 1.04 ), clamp( lpGrade.x * 2.6, 0.0, 1.0 ) * 0.78 * max( sgSnowW, smoothstep( 0.55, 0.75, dot( albedo, LV_LUMA ) ) ) );') || fs;
    _lptSrc = { vs, fs };
    return _lptSrc;
  }
  // opts.maps = terrainMaterial 的 maps 外加 { x: DataTexture（R 水田、G 踩出的泥地）, facet: DataTexture, facetXf: Vector4(x0, z0, 格距, 0),
  //   facetSz: Vector4(1/宽, 1/高, 面化强度, 逐面抖动) }；opts.paint：近景距离等（sgPaintK）
  function lpTerrainMaterial(opts) {
    const o = opts || {}, m = o.maps;
    const src = lpTerrainSource();
    if (!src || !m) return null;
    const LP = SG.LP;
    const det = Gfx.terrainDetail();
    if (!_paint) { const it = paintDetailGen(); while (!it.next().done) { /* 同步跑完 */ } }
    const u = THREE.UniformsUtils.merge([THREE.UniformsLib.lights, THREE.UniformsLib.fog, {
      uTint: { value: new THREE.Vector3(1, 1, 1) }, uFlash: { value: new THREE.Vector4(1, 1, 1, 0) }, uRimBoost: { value: 0 }, uFogScale: { value: 1 },
      uWindScale: { value: 0 }, uFade: { value: 1 }, uLit: { value: -1 },
    }]);
    for (const k in LP.globals) u[k] = LP.globals[k];
    const tu = {
      sgDetA: { value: det.a }, sgDetB: { value: det.b }, sgPaint: { value: _paint }, sgBlade: { value: LP.grassDetail() },
      sgMapN: { value: m.n }, sgMapC: { value: m.c }, sgMapM: { value: m.m }, sgMapX: { value: m.x }, sgOutC: { value: m.oc }, sgOutM: { value: m.om },
      sgFacet: { value: m.facet },
      sgXfN: { value: m.xfN }, sgXfC: { value: m.xfC }, sgXfO: { value: m.xfO }, sgInner: { value: m.inner },
      sgFacetXf: { value: m.facetXf }, sgFacetSz: { value: m.facetSz },
      sgPaintK: { value: o.paint || new THREE.Vector4(20, 52, 1, 1) },
      sgSeason: Gfx.season.u,
    };
    if (m.inner && m.inner.isVector4) Gfx.season.box.value.copy(m.inner);
    Object.assign(u, tu);
    let fs = src.fs;
    // 调试：opts.debug = GLSL 语句（在法线换算之前执行，如 'sgCol = vec3( sgDirtW, sgRockW, sgX.g );'）
    if (o.debug) fs = fs.replace('vec3 n = normalize( ( viewMatrix * vec4( sgN, 0.0 ) ).xyz );', o.debug + '\n\tvec3 n = normalize( ( viewMatrix * vec4( sgN, 0.0 ) ).xyz );');
    const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: src.vs, fragmentShader: fs, lights: true, fog: true, vertexColors: false });
    mat.extensions = { derivatives: true };   // fwidth（WebGL1 要扩展；WebGL2 内置）
    mat.name = 'TerrainLP';
    mat.userData.terrainUniforms = tu;
    mat.userData.lpKind = 'terrain';
    return mat;
  }

  Object.assign(Gfx, {
    // 砖石材质（城池、关隘、桥；共享实例，勿 dispose）：near / far 为淡出的镜头距离（缺省 16 / 30）
    masonryMaterial,
    // 地形细节纹理 { a, b }（同步生成，约 40ms；地图构建时用 terrainDetailGen 分片生成）
    terrainDetail() { if (!_detail) { const it = terrainDetailGen(); while (!it.next().done) { /* 同步跑完 */ } } return _detail; },
    terrainDetailGen,
    // 第四版：Lanternvale 风格的绘制地面（LP 光照、固定三角格的面化山坡）；LP 不可用时返回 null。paintDetailGen：绘制细节纹理（可分片）
    lpTerrainMaterial,
    paintDetailGen,
    paintDetail() { if (!_paint) { const it = paintDetailGen(); while (!it.next().done) { /* 同步跑完 */ } } return _paint; },
    // 新建地形材质。opts.maps = { n, c, m, oc, om: DataTexture；xfN, xfC, xfO: Vector4（uv = 地图坐标 × zw + xy）；inner: Vector4(x0, z0, x1, z1)}
    terrainMaterial(opts) {
      const o = opts || {};
      const det = Gfx.terrainDetail();
      const mat = new LowPolyMaterial();
      const u = { sgDetA: { value: det.a }, sgDetB: { value: det.b } };
      if (o.maps) {
        const m = o.maps;
        mat.vertexColors = false;
        mat.defines = { SG_TERRAIN_MAPS: '' };
        Object.assign(u, {
          sgMapN: { value: m.n }, sgMapC: { value: m.c }, sgMapM: { value: m.m }, sgOutC: { value: m.oc }, sgOutM: { value: m.om },
          sgXfN: { value: m.xfN }, sgXfC: { value: m.xfC }, sgXfO: { value: m.xfO }, sgInner: { value: m.inner },
        });
      }
      mat.userData.terrainUniforms = u;
      mat.onBeforeCompile = function terrainCompile(shader, renderer) {
        lowPolyCompile.call(this, shader, renderer);
        Object.assign(shader.uniforms, u);
        shader.vertexShader = TERRAIN_VS_PARS + shader.vertexShader.replace('#include <project_vertex>', TERRAIN_VS_MAIN);
        shader.fragmentShader = TERRAIN_FS_PARS + shader.fragmentShader
          .replace('#include <color_fragment>', '#include <color_fragment>\n' + TERRAIN_FS_ALBEDO)
          .replace('#include <normal_fragment_maps>', TERRAIN_FS_NORMAL)
          .replace('#include <opaque_fragment>', SHOULDER);
      };
      mat.name = o.maps ? 'TerrainMaps' : 'TerrainVerts';
      return mat;
    },
  });

  SG.Gfx = Gfx;
  SG.MeshBuilder = MeshBuilder;
  SG.Models = Models;
  SG.LowPolyMaterial = LowPolyMaterial;
})();

;
/* ==== js/region-models.js ==== */
'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 各地的城池与村舍（第五版：青绿山水）

   第五版换掉了第四版「四面高墙围着一个空院子」的城：城墙压低，城里是一片片屋顶，中间一座一眼认得出的主体建筑；
   不描粗墨线（线条由画面着色器淡淡地勾），树冠是叶簇（SG.LP 的 leafCard）。每种文化、每个地区有自己的墙、屋顶、街巷与树：

     汉    han:cp 中原 / 河北（黄土夯墙、青灰瓦、宫殿）  han:jn 江南（粉墙黛瓦、水巷小桥）  han:shu 巴蜀（木楼、绿瓦、台地）
           han:ln 岭南 / 交趾（赤墙、绿瓦、椰树）      han:xl 凉州（高厚土堡、烽燧、平顶屋）han:ne 幽州 / 辽东（石脚灰瓦、松）
           都城（洛阳、长安……）为金瓦重檐大殿与双阙
     罗马  roman 地中海（红瓦、神庙、广场）  roman:castrum 边境军城（营房、木塔）  roman:egypt 埃及（塔门、方尖碑）
           罗马 = 大竞技场；亚历山大 = 法罗斯灯塔；拜占庭 = 海港与大殿
     波斯  persia（土坯墙、绿松石穹顶、伊万）  persia:caucasus 高加索（石塔、锥顶）  persia:fars 法尔斯（百柱殿）
           persia:ctesiphon 泰西封大拱
     阿拉伯 arab 哈特拉式石城  arab:yemen 也门土楼  arab:palmyra 帕尔米拉列柱大道
     贵霜  kushan 大窣堵波  kushan:sogd 粟特城堡          印度  india 北方砖城与窣堵波  india:south 南方塔庙与水池
           india:lanka 大白塔                                南海  seasia 高脚屋与砖塔庙  seasia:pyu 骠国砖塔
     其余  korea 山城　wa 环壕与高床大殿　steppe 毡帐王庭　tarim 绿洲土城　village:yi / village:nanman 竹木寨
           hillfort:celt / hillfort:german 山丘堡垒　camp 车营　greek 博斯普鲁斯希腊城　aksum 石碑与宫殿　kush 金字塔与塔门　moor 石堡

   这里只管画：js/culture-art.js 的 build() 发现 SG.RegionModels.city[模型键] 时用它（近 / 中 / 远三档同一份函数，K.lv = 0 / 1 / 2）。
   坐标沿用 culture-art 的约定：米，1 个 size 单位 = 20 米，+Z = 南 = 城门；旗帜画在东北角 (18, −18)，那里留空。
   村舍：SG.RegionModels.house(style, variant, far) → 几何体（宽约 1 单位），map-view 的村落用；houseStyle(culture, city?) 选屋型。
   ========================================================================== */
(function () {
  const SG = window.SG;
  if (!SG || SG.RegionModels) return;
  const D2R = Math.PI / 180, TAU = Math.PI * 2;
  const lerp = (a, b, t) => a + (b - a) * t;
  let LP = null, P = null, H = null, PALS = null;
  const cx = c => (Array.isArray(c) ? c : H(c));
  const sh = (c, k) => P.shade(cx(c), k);
  const mix = (a, b, t) => P.mix(cx(a), cx(b), t);

  // ------------------------------------------------------------ 调色 --
  // 屋顶：t = 瓦面，e = 檐口（受光亮一级），r = 脊，f = 檐板
  function pals() {
    if (PALS) return PALS;
    const R = (t, e, r, f) => ({ t: H(t), e: H(e), r: H(r), f: H(f) });
    PALS = {
      slate: R('#54707E', '#8DA8B2', '#2C3C46', '#B5432F'), black: R('#474F58', '#838D95', '#25292F', '#F0E8D6'),
      green: R('#3C7C64', '#7DBB92', '#234A3C', '#B5432F'), gold: R('#D29A34', '#F2CE6C', '#8E5A1E', '#BE3A28'),
      grey: R('#6E7A80', '#A4AEB2', '#3E474C', '#8A4A36'), red: R('#B65A3E', '#D98C68', '#833B26', '#F0E4CC'),
      redDark: R('#994E33', '#C07A58', '#682F1D', '#D8C8A8'), wood: R('#8A6844', '#B9915F', '#5A3F28', '#6E4A30'),
      thatch: R('#BC9C62', '#DCC48E', '#86693E', '#96784A'), thatchDark: R('#97794E', '#BC9E70', '#64503A', '#7C6240'),
      palm: R('#9C8248', '#C8AE6C', '#665230', '#7C6238'), teal: R('#2F9A96', '#7CD6C6', '#1C5F60', '#F0E0B8'),
      felt: R('#F2E8D2', '#FFFAEC', '#C8B48C', '#B5432F'), brick: R('#B9613F', '#DB8B62', '#7E3D26', '#E8D4AC'),
    };
    return PALS;
  }
  const WALL = {
    loess: ['#D2B482', '#C2A270', '#9A8666', '#E2C896'], brick: ['#A9ABA4', '#999C96', '#74776F', '#C0C2BA'], stone: ['#D8CCB2', '#C8BB9E', '#9E927C', '#E8DDC6'],
    grey: ['#B4B0A2', '#A29E90', '#7E7A6E', '#C8C4B6'], white: ['#F0E9DA', '#E2D9C6', '#B8AD98', '#FBF6EA'], mud: ['#E0BE8C', '#D0AC7A', '#A88A62', '#EED09E'],
    red: ['#C67E58', '#B66F4C', '#86543C', '#D8926A'], redbrick: ['#C46E4C', '#B26040', '#8A7460', '#D88A66'], sand: ['#E2C894', '#D2B682', '#AC9068', '#F0DAAC'],
    dry: ['#BEB29A', '#ACA088', '#8A7F6A', '#CEC2AA'], dark: ['#8E8A7E', '#7E7A6E', '#5E5A50', '#A29E90'], wood: ['#9A7048', '#86603C', '#5C4028', '#B4885A'],
  };

  // ------------------------------------------------------------ 构件 --
  // K = { M（投影）, Mp（贴地，不投影）, lamps, r, lv（0 近 / 1 中 / 2 远）}
  function at(K, x, y, z, yaw, fn) {
    K.M.push().translate(x, y, z); if (yaw) K.M.rotate(0, yaw, 0);
    K.Mp.push().translate(x, y, z); if (yaw) K.Mp.rotate(0, yaw, 0);
    try { fn(); } finally { K.M.pop(); K.Mp.pop(); }
  }
  const box = (K, x, y, z, w, h, d, c, top, faces) => { K.M.color = cx(c); K.M.box([x, y + h / 2, z], [w, h, d], top ? cx(top) : sh(c, 1.08), faces || 'tfkrl'); };
  function lamp(K, x, y, z, o) {
    if (K.lv) return;
    const e = K.M.m.elements;
    K.lamps.push(Object.assign({ color: '#FFB866', intensity: 1.4, range: 9, nightOnly: true, haloSize: 1.1, flicker: 0 }, o || {},
      { pos: [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]] }));
  }
  /** 夜里亮的窗 / 门（白天是深色格窗） */
  function glow(K, a, b, c, d, n, col, e) { const M = K.M; M.nightEmission = e == null ? 0.75 : e; M.quad(a, b, c, d, n, cx(col || '#6A4A34')); M.nightEmission = 0; }
  /**
   * 大屋顶：四坡（hip）、攒尖（pyr）、悬山 / 硬山（gable）、腰檐（inner: [w, d]）。凹曲的坡面、起翘的檐角、浅色檐口、深色屋脊。
   * (x, y, z) = 檐口中心，w × d = 屋身尺寸；o：{ pal, rise, over, lift, kind, inner, rib, horn（脊兽色）, fascia }
   */
  function roof(K, x, y, z, w, d, o) {
    const M = K.M, p = typeof o.pal === 'string' ? pals()[o.pal] : o.pal, lv = K.lv;
    const over = o.over != null ? o.over : 0.9, W = w / 2 + over, D = d / 2 + over, kind = o.kind || 'hip';
    const rise = o.rise != null ? o.rise : Math.min(W, D) * 0.95, lift = lv > 1 ? 0 : o.lift || 0;
    let w1 = 0, d1 = 0;
    if (o.inner) { w1 = o.inner[0] / 2; d1 = o.inner[1] / 2; } else if (kind === 'hip') w1 = Math.max(0.3, W - D * 0.86); else if (kind === 'gable') w1 = W;
    const ts = lv > 1 || o.flat ? [0, 1] : [0, 0.42, 1], us = lv > 1 ? [-1, 1] : lift ? (o.rib && !lv ? [-1, -0.72, -0.44, -0.16, 0.16, 0.44, 0.72, 1] : [-1, -0.62, 0.62, 1]) : [-1, 1];
    const cv = t => (o.flat ? t : t * (0.62 + 0.38 * t)), ck = t => (t === 0 ? p.e : t === 1 ? P.shade(p.t, o.inner ? 0.86 : 1.06) : p.t);
    const pt = (side, u, t) => {
      const hw = lerp(W, w1, t), hd = lerp(D, d1, t), c4 = Math.pow(Math.abs(u), 5) * (1 - t) * (1 - t), yy = y + rise * cv(t) + lift * c4, ex = 1 + 0.05 * c4;
      return side < 2 ? [x + u * hw * ex, yy, z + (side ? -1 : 1) * hd * ex] : [x + (side === 2 ? 1 : -1) * hw * ex, yy, z + u * hd * ex];
    };
    const N = [[0, 0.8, 1], [0, 0.8, -1], [1, 0.8, 0], [-1, 0.8, 0]], sides = kind === 'gable' && !o.inner ? 2 : 4;
    for (let s = 0; s < sides; s++) {
      for (let j = 0; j < ts.length - 1; j++) for (let i = 0; i < us.length - 1; i++) {
        const k = o.rib && us.length > 4 ? (i % 2 ? 0.93 : 1.05) : 1, a = P.shade(ck(ts[j]), k), b = P.shade(ck(ts[j + 1]), k);
        M.quadColors(pt(s, us[i], ts[j]), pt(s, us[i + 1], ts[j]), pt(s, us[i + 1], ts[j + 1]), pt(s, us[i], ts[j + 1]), N[s], [a, a, b, b]);
      }
      if (lv < 1 && o.fascia !== false) for (let i = 0; i < us.length - 1; i++) {
        const a = pt(s, us[i], 0), b = pt(s, us[i + 1], 0), hF = o.fh || 0.34;
        M.quad([a[0], a[1] - hF, a[2]], [b[0], b[1] - hF, b[2]], b, a, [N[s][0], 0, N[s][2]], o.fascia ? cx(o.fascia) : p.f);
      }
    }
    if (sides === 2) for (const s of [-1, 1]) M.triangleFacing([x + s * (W - 0.12), y, z - D * 0.96], [x + s * (W - 0.12), y + rise * 0.97, z], [x + s * (W - 0.12), y, z + D * 0.96], [s, 0, 0], cx(o.gable || '#EFE4CC'));
    if (lv > 1) return y + rise;
    // 正脊、戗脊、脊兽
    const rh = o.ridge != null ? o.ridge : 0.4;
    if (!o.inner && rh > 0) {
      if (w1 > 0.31) { M.color = p.r; M.box([x, y + rise + rh * 0.35, z], [w1 * 2 + 0.3, rh, rh * 1.1], P.shade(p.r, 1.5), 'tfkrl'); }
      if (o.horn && !lv) for (const s of [-1, 1]) {
        const hx = x + s * (w1 + 0.1), hy = y + rise + rh * 0.4, c = cx(o.horn);
        M.triangleFacing([hx - s * 0.6, hy, z + 0.2], [hx + s * 0.25, hy, z + 0.2], [hx + s * 0.35, hy + 1.15, z], [0, 0, 1], c);
        M.triangleFacing([hx - s * 0.6, hy, z - 0.2], [hx + s * 0.25, hy, z - 0.2], [hx + s * 0.35, hy + 1.15, z], [0, 0, -1], c);
      }
      if (kind === 'pyr' && o.finial) { M.color = cx(o.finial); M.sphere([x, y + rise + 0.35, z], [0.42, 0.55, 0.42], 6, 4, false); }
    }
    if (sides === 4 && lv < 1 && lift && o.hips !== false) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const q = t => { const a = pt(sz > 0 ? 0 : 1, sx, t); return [a[0], a[1] + 0.2, a[2]]; }, wd = 0.2;
      for (let j = 0; j < ts.length - 1; j++) {
        const a = q(ts[j]), b = q(ts[j + 1]);
        M.quad([a[0] - wd * sz, a[1], a[2] + wd * sx], [a[0] + wd * sz, a[1], a[2] - wd * sx], [b[0] + wd * sz, b[1], b[2] - wd * sx], [b[0] - wd * sz, b[1], b[2] + wd * sx], [sx * 0.2, 1, sz * 0.2], P.shade(p.r, 1.3));
      }
    }
    return y + rise;
  }
  /** 屋身：四面墙（可带前檐柱、窗格）；o：{ wall, post, win, base, bays, sides } → 墙顶 y */
  function body(K, x, y, z, w, d, h, o) {
    const M = K.M, wall = cx(o.wall || '#EFE4CC');
    if (o.base && K.lv < 2) box(K, x, y, z, w + 0.7, 0.5, d + 0.7, o.base);
    M.color = wall; M.box([x, y + h / 2, z], [w, h, d], sh(wall, 0.9), 'fkrl');
    if (K.lv > 1) return y + h;
    const post = o.post ? cx(o.post) : null, n = o.bays || Math.max(1, Math.round(w / 2.6)), zf = z + d / 2;
    if (post && !K.lv) for (let i = 0; i <= n; i++) { const px = x - w / 2 + 0.14 + (w - 0.28) * i / n; M.quad([px - 0.2, y, zf + 0.1], [px + 0.2, y, zf + 0.1], [px + 0.2, y + h, zf + 0.1], [px - 0.2, y + h, zf + 0.1], [0, 0, 1], post); }
    if (o.win !== false) {
      const wc = o.win || '#5E4636', m = K.lv ? 1 : n;
      for (let i = 0; i < m; i++) {
        const xc = x - w / 2 + w * (i + 0.5) / m, ww = w / m * (K.lv ? 0.7 : 0.27), door = !K.lv && n % 2 && i === (n - 1) / 2;
        glow(K, [xc - ww, y + (door ? 0 : h * 0.3), zf + 0.05], [xc + ww, y + (door ? 0 : h * 0.3), zf + 0.05], [xc + ww, y + h * 0.78, zf + 0.05], [xc - ww, y + h * 0.78, zf + 0.05], [0, 0, 1], wc);
      }
      if (o.sides && !K.lv) for (const s of [-1, 1]) { const xs = x + s * (w / 2 + 0.05), dd = d * 0.27; glow(K, [xs, y + h * 0.3, z - dd], [xs, y + h * 0.3, z + dd], [xs, y + h * 0.78, z + dd], [xs, y + h * 0.78, z - dd], [s, 0, 0], wc); }
    }
    return y + h;
  }
  /** 楼阁：若干层，每层屋身 + 腰檐，顶层大屋顶。o：{ pal, wall, post, sx（逐层收分）, h（层高）, kind, rib, finial, horn } → 顶 y */
  function lou(K, x, y, z, w, d, n, o) {
    let yy = y, ww = w, dd = d;
    const h = o.h || 2.8, k = o.sx || 0.78, over = o.over != null ? o.over : 1.2, lift = o.lift != null ? o.lift : 0.7;
    for (let i = 0; i < n; i++) {
      const last = i === n - 1, hh = h * (i ? 0.82 : 1);
      body(K, x, yy, z, ww, dd, hh, { wall: i % 2 && o.wall2 ? o.wall2 : o.wall, post: o.post, win: o.win, sides: true, bays: Math.max(3, Math.round(ww / 2.4)) });
      yy += hh;
      if (last) yy = roof(K, x, yy, z, ww, dd, { pal: o.pal, over: over * 1.05, lift, kind: o.kind || 'hip', rise: o.rise, rib: o.rib, horn: o.horn, finial: o.finial, ridge: o.ridge });
      else { const w2 = ww * k, d2 = dd * k; roof(K, x, yy, z, ww, dd, { pal: o.pal, over, lift: lift * 0.8, rise: o.skirt || 1.15, inner: [w2, d2], rib: o.rib }); yy += (o.skirt || 1.15) * 0.72; ww = w2; dd = d2; }
    }
    return yy;
  }
  /** 双坡 / 四坡小屋（汉、朝、罗马的民居）：每间约 30 个三角形 */
  function hut(K, x, z, w, d, h, o) {
    at(K, x, o.y || 0, z, o.yaw || 0, () => {
      const wall = cx(o.wall || '#EFE4CC'), M = K.M;
      M.color = sh(wall, 0.95 + 0.1 * K.r()); M.box([0, h / 2, 0], [w, h, d], null, 'fkrl');
      if (!K.lv) {
        const zf = d / 2 + 0.04, dw = 0.5;
        glow(K, [-dw, 0, zf], [dw, 0, zf], [dw, h * 0.78, zf], [-dw, h * 0.78, zf], [0, 0, 1], o.door || '#6A4430', 0.6);
        if (w > 4) for (const s of [-1, 1]) glow(K, [s * w * 0.32 - 0.45, h * 0.4, zf], [s * w * 0.32 + 0.45, h * 0.4, zf], [s * w * 0.32 + 0.45, h * 0.76, zf], [s * w * 0.32 - 0.45, h * 0.76, zf], [0, 0, 1], '#5E4636', 0.7);
      }
      roof(K, 0, h, 0, w, d, { pal: o.pal || 'slate', kind: o.kind || 'gable', over: o.over != null ? o.over : 0.7, rise: o.rise || d * 0.52, gable: wall, ridge: o.ridge != null ? o.ridge : 0.32, fascia: false, flat: o.flat, lift: o.lift || 0 });
      // 马头墙：两山高出屋面的粉墙（江南）
      if (o.horse && K.lv < 2) for (const s of [-1, 1]) { box(K, s * (w / 2 + 0.35), 0, 0, 0.36, h + d * 0.52 + 0.7, d * 0.42, wall, '#4A525A', 'tfkrl'); box(K, s * (w / 2 + 0.35), 0, 0, 0.36, h + d * 0.26, d + 0.5, wall, '#4A525A', 'tfkrl'); }
    });
  }
  const RUG = ['#C24A32', '#2F7E8A', '#E0A83C', '#F4ECDC'];
  /** 平顶土屋 / 石屋：矮女墙、阶梯状的二层、彩色棚布 */
  function flat(K, x, z, w, d, h, o) {
    at(K, x, o.y || 0, z, o.yaw || 0, () => {
      const c = sh(o.wall || '#E0BE8C', 0.94 + 0.12 * K.r()), top = o.top ? cx(o.top) : sh(c, 1.1), M = K.M;
      M.color = c; M.box([0, h / 2, 0], [w, h, d], K.lv ? top : sh(c, 0.92), 'tfkrl');
      if (!K.lv) {
        const t = 0.32, ph = 0.42;
        for (const [px, pz, pw, pd] of [[0, d / 2 - t / 2, w, t], [0, -d / 2 + t / 2, w, t], [w / 2 - t / 2, 0, t, d], [-w / 2 + t / 2, 0, t, d]]) M.box([px, h + ph / 2, pz], [pw, ph, pd], top, pw > pd ? 'tfk' : 'trl');
        const zf = d / 2 + 0.04;
        glow(K, [-0.45, 0, zf], [0.45, 0, zf], [0.45, h * 0.66, zf], [-0.45, h * 0.66, zf], [0, 0, 1], o.door || '#5A3E2C', 0.6);
        if (w > 3.4) glow(K, [w * 0.24, h * 0.42, zf], [w * 0.24 + 0.7, h * 0.42, zf], [w * 0.24 + 0.7, h * 0.72, zf], [w * 0.24, h * 0.72, zf], [0, 0, 1], '#4E3A2C', 0.7);
      }
      // 屋顶上铺的毯子、凉棚：几点鲜艳的颜色
      const rg = o.rug === false ? 1 : K.r();
      if (rg < 0.4 && K.lv < 2 && !o.dome) { const q = cx(RUG[Math.floor(rg * 9.99)]), sx = o.up ? w * 0.26 : 0, ry = h + (o.up || rg < 0.2 ? 0.62 : 0.06), hw = o.up ? w * 0.16 : w * 0.3; M.quad([sx - hw, ry, -d * 0.24], [sx + hw, ry, -d * 0.24], [sx + hw, ry, d * 0.28], [sx - hw, ry, d * 0.28], [0, 1, 0], q); }
      if (o.up && K.lv < 2) { M.color = sh(c, 1.05); M.box([-w * 0.18, h + h * 0.32, -d * 0.14], [w * 0.52, h * 0.64, d * 0.6], top, 'tfkrl'); }
      if (o.dome && K.lv < 2) dome(K, 0, h, 0, Math.min(w, d) * 0.4, { col: o.dome, k: 0.95 });
      if (o.awn && !K.lv) { const zf = d / 2, a = cx(o.awn); M.quad([-w * 0.42, h * 0.72, zf + 0.05], [w * 0.42, h * 0.72, zf + 0.05], [w * 0.42, h * 0.5, zf + 1.4], [-w * 0.42, h * 0.5, zf + 1.4], [0, 1, 0.6], a); }
    });
  }
  function dome(K, x, y, z, r, o) {
    const M = K.M, c = cx(o.col || '#2F9A96'), n = K.lv > 1 ? 6 : K.lv ? 8 : 12, k = o.k || 1, prof = [], cols = [], m = K.lv > 1 ? 2 : 4;
    if (o.drum) { M.color = cx(o.drumCol || '#E8D2A4'); M.push().translate(x, y, z); M.lathe([[r * 1.02, 0], [r * 1.02, o.drum]], n, false, false, false, [sh(M.color, 0.92), M.color]); M.pop(); y += o.drum; }
    for (let i = 0; i <= m; i++) { const a = i / m * Math.PI / 2; prof.push([Math.cos(a) * r * (o.bulb && i === 1 ? 1.08 : 1), Math.sin(a) * r * k]); cols.push(sh(c, 0.86 + 0.09 * i)); }
    prof[m][0] = 0;
    M.push().translate(x, y, z); M.lathe(prof, n, n > 8, false, false, cols); M.pop();
    if (o.spire && K.lv < 2) { M.color = cx('#E9B949'); M.cone([x, y + r * k - 0.05, z], 0.2 + r * 0.04, o.spire, 5); }
    return y + r * k;
  }
  function cyl(K, x, y, z, r0, r1, h, n, c0, c1, cap) { K.M.push().translate(x, y, z); K.M.lathe([[r0, 0], [r1, h]], n, false, false, !!cap, [cx(c0), cx(c1 || c0)]); K.M.pop(); }
  function cone(K, x, y, z, r, h, n, c, c1) { K.M.push().translate(x, y, z); K.M.lathe([[r, 0], [r * 0.56, h * 0.42], [0, h]], n, false, false, false, [cx(c1 || sh(c, 1.15)), cx(c), sh(c, 1.08)]); K.M.pop(); }

  // -------- 城墙 --------
  /** 城墙一圈：pts = 顺序的角点；o：{ h, t, kind, gates: [{ i: 边序, u: 0–1, w }], merlon: 'sq' | 'step' | 'round' | false, bands } */
  function ring(K, pts, o) {
    const M = K.M, W = (Array.isArray(o.kind) ? o.kind : WALL[o.kind || 'loess']).map(H), h = o.h || 4.4, t = o.t || 2.2, n = pts.length, lv = K.lv, ph = lv ? 0.8 : 0.45;
    let gx = 0, gz = 0; for (const p of pts) { gx += p[0] / n; gz += p[1] / n; }
    for (let i = 0; i < (o.open ? n - 1 : n); i++) {
      const a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (o.skip && o.skip.includes(i)) continue;
      let ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, nx = uz, nz = -ux;
      if (nx * ((a[0] + b[0]) / 2 - gx) + nz * ((a[1] + b[1]) / 2 - gz) < 0) { nx = -nx; nz = -nz; }
      const parts = [], gs = (o.gates || []).filter(g => g.i === i).map(g => [L * g.u - g.w / 2, L * g.u + g.w / 2]).sort((p, q) => p[0] - q[0]);
      let s0 = 0; for (const g of gs) { parts.push([s0, g[0]]); s0 = g[1]; } parts.push([s0, L]);
      const Q = (s, off, y) => [a[0] + ux * s + nx * off, y, a[1] + uz * s + nz * off], out = [nx, 0.1, nz];
      for (const [p0, p1] of parts) {
        if (p1 - p0 < 0.3) continue;
        const bt = o.bat != null ? o.bat : 0.35, T = y => t / 2 + bt * (1 - y / h), y1 = Math.min(1.1, h * 0.24);
        const cols = lv > 1 ? 1 : Math.max(1, Math.round((p1 - p0) / 5.5));
        for (let c = 0; c < cols; c++) {
          const sA = lerp(p0, p1, c / cols), sB = lerp(p0, p1, (c + 1) / cols), k = 0.96 + 0.08 * K.r();
          if (lv > 1) { M.quadColors(Q(sA, T(0), 0), Q(sB, T(0), 0), Q(sB, T(h), h + 0.6), Q(sA, T(h), h + 0.6), out, [sh(W[1], 0.86), sh(W[1], 0.86), W[0], W[0]]); continue; }
          M.quad(Q(sA, T(0) + 0.15, 0), Q(sB, T(0) + 0.15, 0), Q(sB, T(y1) + 0.1, y1), Q(sA, T(y1) + 0.1, y1), out, P.shade(W[2], k));
          const ym = lerp(y1, h, 0.5);
          M.quadColors(Q(sA, T(y1), y1), Q(sB, T(y1), y1), Q(sB, T(ym), ym), Q(sA, T(ym), ym), out, [P.shade(W[1], k * 0.92), P.shade(W[1], k * 0.92), P.shade(W[1], k), P.shade(W[1], k)]);
          M.quadColors(Q(sA, T(ym), ym), Q(sB, T(ym), ym), Q(sB, T(h), h), Q(sA, T(h), h), out, [P.shade(W[0], k * 0.95), P.shade(W[0], k * 0.95), P.shade(W[0], k * 1.05), P.shade(W[0], k * 1.05)]);
        }
        M.quad(Q(p0, -t / 2, h), Q(p1, -t / 2, h), Q(p1, t / 2, h), Q(p0, t / 2, h), [0, 1, 0], sh(W[3], 0.92));
        M.quad(Q(p0, -t / 2, 0), Q(p1, -t / 2, 0), Q(p1, -t / 2, h), Q(p0, -t / 2, h), [-nx, 0, -nz], sh(W[1], 0.88));
        if (lv > 1 || o.merlon === false) continue;
        // 女墙与垛口
        const pt = 0.5, A = Q(p0, t / 2 - pt / 2, h), yaw = Math.atan2(-uz, ux) / D2R;
        M.push().translate(A[0], h, A[2]).rotate(0, yaw, 0);
        const len = p1 - p0;
        M.color = W[3]; M.box([len / 2, ph / 2, 0], [len, ph, pt], sh(W[3], 1.06), 'tfk');
        if (!lv) {
          const step = o.mstep || 2.3, m = Math.max(1, Math.round(len / step)), mw = len / m * 0.54, mh = o.mh || 0.75;
          for (let q = 0; q < m; q++) {
            const xq = len * (q + 0.5) / m;
            if (o.merlon === 'step') { M.box([xq, ph + mh * 0.3, 0], [mw, mh * 0.6, pt], null, 'tfkrl'); M.box([xq, ph + mh * 0.85, 0], [mw * 0.45, mh * 0.5, pt], null, 'tfk'); }
            else if (o.merlon === 'round') { M.box([xq, ph + mh * 0.35, 0], [mw, mh * 0.7, pt], null, 'fkrl'); M.quad([xq - mw / 2, ph + mh * 0.7, pt / 2], [xq, ph + mh * 1.15, pt / 2], [xq, ph + mh * 1.15, -pt / 2], [xq - mw / 2, ph + mh * 0.7, -pt / 2], [-1, 1, 0], sh(W[3], 1.05)); M.quad([xq + mw / 2, ph + mh * 0.7, pt / 2], [xq, ph + mh * 1.15, pt / 2], [xq, ph + mh * 1.15, -pt / 2], [xq + mw / 2, ph + mh * 0.7, -pt / 2], [1, 1, 0], sh(W[3], 1.05)); }
            else M.box([xq, ph + mh / 2, 0], [mw, mh, pt], sh(W[3], 1.08), 'tfkrl');
          }
        }
        M.pop();
      }
    }
  }
  /** 方墩（城台、角台）：收分、石脚、顶上一圈女墙；→ 顶 y */
  function pier(K, x, z, w, d, h, kind, o) {
    o = o || {};
    const M = K.M, W = WALL[kind].map(H), b = o.bat != null ? o.bat : 0.4, y0 = o.y || 0, y1 = Math.min(1.2, h * 0.22);
    const ringQ = (ya, yb, ea, eb, ca, cb) => {
      const A = [w / 2 + ea, d / 2 + ea], B = [w / 2 + eb, d / 2 + eb];
      for (const [s, n] of [[0, [0, 0.1, 1]], [1, [1, 0.1, 0]], [2, [0, 0.1, -1]], [3, [-1, 0.1, 0]]]) {
        const c = [[-1, 1], [1, 1], [1, -1], [-1, -1]], p = c[s], q = c[(s + 1) % 4], k = 0.97 + 0.06 * K.r();
        M.quadColors([x + p[0] * A[0], ya, z + p[1] * A[1]], [x + q[0] * A[0], ya, z + q[1] * A[1]], [x + q[0] * B[0], yb, z + q[1] * B[1]], [x + p[0] * B[0], yb, z + p[1] * B[1]], n, [P.shade(ca, k), P.shade(ca, k), P.shade(cb, k), P.shade(cb, k)]);
      }
    };
    if (K.lv > 1) ringQ(y0, y0 + h, b, 0, sh(W[1], 0.88), W[0]);
    else { ringQ(y0, y0 + y1, b + 0.2, b * 0.8 + 0.12, sh(W[2], 0.95), W[2]); ringQ(y0 + y1, y0 + lerp(y1, h, 0.5), b * 0.8, b * 0.4, sh(W[1], 0.93), W[1]); ringQ(y0 + lerp(y1, h, 0.5), y0 + h, b * 0.4, 0, sh(W[0], 0.95), sh(W[0], 1.04)); }
    M.quad([x - w / 2, y0 + h, z - d / 2], [x + w / 2, y0 + h, z - d / 2], [x + w / 2, y0 + h, z + d / 2], [x - w / 2, y0 + h, z + d / 2], [0, 1, 0], sh(W[3], 0.95));
    if (K.lv < 1 && o.crown !== false) {
      const t = 0.42, ph = 0.8;
      M.color = W[3];
      for (const [px, pz, pw, pd, m] of [[0, d / 2 - t / 2, w, t, 1], [0, -d / 2 + t / 2, w, t, 1], [w / 2 - t / 2, 0, t, d, 0], [-w / 2 + t / 2, 0, t, d, 0]]) {
        M.box([x + px, y0 + h + 0.2, z + pz], [pw, 0.4, pd], sh(W[3], 1.05), 'tfkrl');
        const len = m ? pw : pd, q = Math.max(2, Math.round(len / 1.9));
        for (let i = 0; i < q; i++) { const s = len * ((i + 0.5) / q - 0.5); M.box([x + px + (m ? s : 0), y0 + h + 0.4 + ph * 0.42, z + pz + (m ? 0 : s)], [m ? len / q * 0.55 : t, ph * 0.84, m ? t : len / q * 0.55], sh(W[3], 1.08), 'tfkrl'); }
      }
    }
    return y0 + h;
  }
  /** 门洞（贴在 z 面上）：石券、深色门道、门扇（夜里透光） */
  function arch(K, x, y, z, w, h, o) {
    o = o || {};
    if (K.lv > 1) { glow(K, [x - w / 2, y, z + 0.06], [x + w / 2, y, z + 0.06], [x + w / 2, y + h, z + 0.06], [x - w / 2, y + h, z + 0.06], [0, 0, 1], o.door || '#5A2A20'); return; }
    const M = K.M, n = 6, pts = [[-1, 0], [-1, 1 - w / 2 / h]], pointed = o.kind === 'point';
    for (let i = 1; i < n; i++) { const a = Math.PI * (1 - i / n); pts.push([Math.cos(a) * (pointed ? 0.9 : 1), 1 - w / 2 / h + Math.sin(a) * w / 2 / h * (pointed && i === n / 2 ? 1.35 : 1)]); }
    pts.push([1, 1 - w / 2 / h], [1, 0]);
    const f = 1.28, F = o.frame ? cx(o.frame) : sh('#E2D6BC', 1), q = (p, k, dz) => [x + p[0] * w / 2 * k, y + p[1] * h * (p[1] > 0 ? 1 + (k - 1) * 0.55 : 1), z + dz];
    for (let i = 0; i + 1 < pts.length; i++) M.quad(q(pts[i], f, 0.05), q(pts[i + 1], f, 0.05), q(pts[i + 1], 1, 0.05), q(pts[i], 1, 0.05), [0, 0, 1], P.shade(F, i % 2 ? 0.94 : 1.03));
    M.nightEmission = 0.6;
    for (let i = 1; i + 1 < pts.length; i++) M.triangleFacing(q(pts[0], 1, 0.08), q(pts[i], 1, 0.08), q(pts[i + 1], 1, 0.08), [0, 0, 1], cx(o.door || '#8E2F22'));
    M.nightEmission = 0;
    if (!K.lv && o.leaf !== false) M.quad([x - 0.08, y, z + 0.1], [x + 0.08, y, z + 0.1], [x + 0.08, y + h * 0.95, z + 0.1], [x - 0.08, y + h * 0.95, z + 0.1], [0, 0, 1], cx('#3E1A14'));
  }
  /** 圆塔：瓦锥顶 / 垛口 / 平顶 */
  function tower(K, x, z, r, h, kind, o) {
    o = o || {};
    const W = (WALL[kind] || kind).map(H), n = K.lv > 1 ? 6 : o.n || 10, y = o.y || 0, M = K.M;
    M.push().translate(x, y, z);
    M.lathe([[r * 1.12, 0], [r * 1.08, h * 0.16], [r * 1.0, h * 0.18], [r * 0.95, h]], n, false, false, true, [sh(W[2], 0.9), W[2], W[1], sh(W[0], 1.04)]);
    if (o.cone) { const p = pals()[o.cone]; if (K.lv < 2) M.lathe([[r * 0.86, h], [r * 0.86, h + 0.9]], n, false, false, false, [cx('#5E4636'), cx('#5E4636')]); M.lathe([[r * 1.24, h + (K.lv < 2 ? 0.8 : 0)], [r * 0.66, h + 0.8 + r * 0.72], [0, h + 0.8 + r * (o.ch || 1.7)]], n, false, true, false, [p.e, p.t, P.shade(p.t, 1.1)]); }
    else if (K.lv < 1) { M.color = W[3]; const m = Math.max(5, Math.round(r * 3.2)); for (let i = 0; i < m; i++) { const a = i / m * TAU; M.push().translate(Math.cos(a) * r * 0.86, h, Math.sin(a) * r * 0.86).rotate(0, -a / D2R, 0); M.box([0, 0.45, 0], [0.45, 0.9, r * 3.2 / m], sh(W[3], 1.08), 'tfkrl'); M.pop(); } }
    M.pop();
    return y + h;
  }

  // -------- 地面、水、树、旗 --------
  /**
   * 城下的地：不规则的圆形土台，中间铺地、外圈渐变成草 / 沙，边缘缓缓沉进地形。col = [铺地, 外圈, 裙边]
   */
  function ground(K, R, col, o) {
    o = o || {};
    const M = K.Mp, n = K.lv > 1 ? 10 : 22, wob = i => 1 + (o.wob != null ? o.wob : 0.05) * Math.sin(i * 2.4 + K.seed) + 0.025 * Math.sin(i * 5.1), p = (i, r, y) => { const a = (i + 0.5) / n * TAU, k = wob(i % n); return [Math.cos(a) * r * k, y, Math.sin(a) * r * k]; };
    const c0 = cx(col[0]), c1 = cx(col[1]), c2 = cx(col[2] || col[1]), ri = o.ri || 0.8;
    for (let i = 0; i < n; i++) {
      const k = 0.97 + 0.06 * K.r();
      M.triangleFacing([0, 0, 0], p(i, R * ri, 0), p(i + 1, R * ri, 0), [0, 1, 0], P.shade(c0, k));
      M.quadColors(p(i, R * ri, 0), p(i + 1, R * ri, 0), p(i + 1, R, -0.25), p(i, R, -0.25), [0, 1, 0], [c0, c0, c1, c1]);
      M.quadColors(p(i, R, -0.25), p(i + 1, R, -0.25), p(i + 1, R * 1.17, -2.6), p(i, R * 1.17, -2.6), [0, 1, 0], [c1, c1, c2, c2]);
    }
  }
  /** 夜里街上的一片灯光（白天与地面同色） */
  function streetGlow(K, x, z, r, col, y) {
    const M = K.Mp, c = mix(col, '#F0A050', 0.1), n = 8, yy = y == null ? 0.07 : y;
    M.nightEmission = 0.8; const i0 = M.addVertex([x, yy, z], [0, 1, 0], c); M.nightEmission = 0.004;
    const rim = []; for (let i = 0; i < n; i++) { const a = i / n * TAU; rim.push(M.addVertex([x + Math.cos(a) * r, yy, z + Math.sin(a) * r], [0, 1, 0], c)); }
    for (let i = 0; i < n; i++) M.addTri(i0, rim[(i + 1) % n], rim[i]);
    M.nightEmission = 0;
  }
  const road = (K, x0, z0, x1, z1, w, c, y) => { const M = K.Mp, dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1, nx = -dz / l * w / 2, nz = dx / l * w / 2, yy = y == null ? 0.05 : y; M.quad([x0 + nx, yy, z0 + nz], [x1 + nx, yy, z1 + nz], [x1 - nx, yy, z1 - nz], [x0 - nx, yy, z0 - nz], [0, 1, 0], cx(c)); };
  const disc = (K, x, z, rx, rz, c, y, n) => { const M = K.Mp, m = n || 12, yy = y == null ? 0.05 : y; for (let i = 0; i < m; i++) { const a = i / m * TAU, b = (i + 1) / m * TAU; M.triangleFacing([x, yy, z], [x + Math.cos(a) * rx, yy, z + Math.sin(a) * rz], [x + Math.cos(b) * rx, yy, z + Math.sin(b) * rz], [0, 1, 0], cx(c)); } };
  /** 水面（长条 / 方池），带浅色岸 */
  function pool(K, x, z, w, d, o) {
    o = o || {};
    const M = K.Mp, y = o.y || 0.09;
    if (K.lv < 2) { const b = cx(o.bank || '#D8CCB0'), e = o.edge || 0.5; M.quad([x - w / 2 - e, y - 0.02, z - d / 2 - e], [x + w / 2 + e, y - 0.02, z - d / 2 - e], [x + w / 2 + e, y - 0.02, z + d / 2 + e], [x - w / 2 - e, y - 0.02, z + d / 2 + e], [0, 1, 0], b); }
    const c = cx(o.col || '#4FA6A6'), c2 = sh(c, 1.2); M.quadColors([x - w / 2, y, z - d / 2], [x + w / 2, y, z - d / 2], [x + w / 2, y, z + d / 2], [x - w / 2, y, z + d / 2], [0, 1, 0], [c, c2, c, c2]);
  }
  function moat(K, r0, r1, c, bank) {
    const M = K.Mp, n = K.lv > 1 ? 10 : 24, p = (i, r, y) => { const a = (i + 0.5) / n * TAU; return [Math.cos(a) * r, y, Math.sin(a) * r]; }, w = cx(c || '#4C9EA2'), w2 = sh(w, 1.18), b = cx(bank || '#A09A6A');
    for (let i = 0; i < n; i++) {
      M.quadColors(p(i, r0, 0.05), p(i + 1, r0, 0.05), p(i + 1, r1, 0.05), p(i, r1, 0.05), [0, 1, 0], i % 2 ? [w, w2, w, w2] : [w2, w, w2, w]);
      if (K.lv < 2) { M.quad(p(i, r1, 0.07), p(i + 1, r1, 0.07), p(i + 1, r1 + 0.9, 0.1), p(i, r1 + 0.9, 0.1), [0, 1, 0], b); M.quad(p(i, r0 - 0.7, 0.1), p(i + 1, r0 - 0.7, 0.1), p(i + 1, r0, 0.07), p(i, r0, 0.07), [0, 1, 0], sh(b, 1.06)); }
    }
  }
  /** 拱桥（跨壕沟 / 水巷），朝 Z */
  function bridge(K, x, z, w, len, c, yaw) {
    at(K, x, 0, z, yaw || 0, () => {
      const M = K.M, n = K.lv ? 2 : 4, y = t => 0.15 + 0.85 * Math.sin(t * Math.PI), col = cx(c || '#D8CCB2');
      for (let i = 0; i < n; i++) {
        const a = i / n, b = (i + 1) / n, za = (a - 0.5) * len, zb = (b - 0.5) * len;
        M.quad([-w / 2, y(a), za], [w / 2, y(a), za], [w / 2, y(b), zb], [-w / 2, y(b), zb], [0, 1, 0], col);
        for (const s of [-1, 1]) M.quad([s * w / 2, 0, za], [s * w / 2, 0, zb], [s * w / 2, y(b) + 0.45, zb], [s * w / 2, y(a) + 0.45, za], [s, 0, 0], sh(col, 0.9));
      }
    });
  }
  const LEAF = { huai: '#4E8038', oak: '#5E8E40', willow: '#7FA548', bodhi: '#467C3A', olive: '#8A9C66', pine: '#37684A', cedar: '#3A665A', cypress: '#345E3C', poplar: '#6C9A42', fig: '#5A8A42', autumn: null, plum: null, cherry: null, huyang: null, peach: null };
  const SHOW = { autumn: ['#F6B454', '#DC6E30', '#8E3E26'], cherry: ['#FFE4EE', '#F6B6CA', '#C27C96'], plum: ['#F9C8D0', '#E08098', '#96506A'], peach: ['#FFD9E0', '#F2A2B6', '#B66C84'], huyang: ['#F6D25E', '#E0A636', '#9C7028'] };
  const _fol = {};
  function tree(K, x, z, s, kind, y0) {
    if (K.lv > 1 && K.r() < 0.45) return;
    const M = K.M, y = y0 || 0, sw = SHOW[kind], f = _fol[kind] || (_fol[kind] = sw ? { top: H(sw[0]), side: H(sw[1]), bottom: H(sw[2]) } : LP.foliage(1, H(LEAF[kind] || LEAF.huai), 6, { topVal: 1.02, coolMix: 0.4 }));
    if (kind === 'palm' || kind === 'coconut') return palm(K, x, z, s, y);
    const slim = kind === 'poplar' || kind === 'cypress', needle = kind === 'pine' || kind === 'cedar' || kind === 'cypress', keep = [M.leafy, M.leafMax, M.leafKind];
    const h = slim ? 1.0 * s : (needle ? 1.6 : 2.2) * s, cr = slim ? 1.15 * s : 2.0 * s, top = slim ? h + 7.4 * s : needle ? h + 6.4 * s : h + cr * 2.1;
    if (K.lv < 2) cyl(K, x, y, z, 0.3 * s, 0.2 * s, h + 0.6 * s, 4, '#6E4E38', '#8A6448');
    const ramp = LP.canopyRamp(f.top, f.side, f.bottom, y + h, y + top, { coolMix: sw ? 0.1 : 0.35 });
    M.leafy = K.lv > 1 ? 0 : K.lv ? 0.55 : 0.85; M.leafMax = K.lv ? 7 : 13; M.leafKind = needle ? 1 : 0.5;
    M.wind = 0.22; M.windGradient = true; M.windY0 = y + h; M.windY1 = y + top;
    const yw = (x * 31 + z * 17) % 360;
    if (slim) { M.softLump([x, y + h + 2.0 * s, z], [cr, 2.3 * s, cr], 0, yw, ramp, 0.1); M.softLump([x, y + h + 5.0 * s, z], [cr * 0.78, 2.5 * s, cr * 0.78], 0, yw + 40, ramp, 0.1); }
    else if (needle) { for (let i = 0; i < 3; i++) M.softLump([x, y + h + (0.6 + i * 1.75) * s, z], [cr * (1.0 - i * 0.29), 1.15 * s, cr * (1.0 - i * 0.29)], 0, yw + i * 40, ramp, 0.1); }
    else {
      M.softLump([x, y + h + cr * 0.75, z], [cr, cr * 0.82, cr], 0, yw, ramp, 0.12);
      if (K.lv < 2) { M.softLump([x + cr * 0.72, y + h + cr * 0.5, z + cr * 0.25], [cr * 0.62, cr * 0.5, cr * 0.6], 0, yw + 50, ramp, 0.12); M.softLump([x - cr * 0.62, y + h + cr * 0.6, z - cr * 0.2], [cr * 0.62, cr * 0.52, cr * 0.6], 0, yw + 110, ramp, 0.12); }
    }
    M.wind = 0; M.windGradient = false;
    [M.leafy, M.leafMax, M.leafKind] = keep;
  }
  function palm(K, x, z, s, y) {
    const M = K.M, h = (6.0 + K.r() * 1.6) * s, lean = (K.r() - 0.5) * 1.6 * s, tx = x + lean, ty = (y || 0) + h, tz = z + lean * 0.4, g = H('#5C9A3E'), gd = H('#3C7236');
    M.color = H('#9E7E56'); M.segment([x, y || 0, z], [tx, ty, tz], 0.3 * s, 0.18 * s, K.lv ? 3 : 5, false, false);
    const n = K.lv > 1 ? 3 : K.lv ? 5 : 7, R = 2.7 * s;
    M.wind = 0.3;
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + x, c = Math.cos(a), q = Math.sin(a), out = LP.V.norm([c, -0.42, q]), side = [-q, 0, c];
      M.leafCard([tx + c * R * 0.5, ty - 0.1 * s, tz + q * R * 0.5], out, side, [c * 0.4, 0.9, q * 0.4], R * 0.72, i % 2 ? g : gd, 1, a * 5, true, R * 0.42);
    }
    M.leafCard([tx, ty + 0.35 * s, tz], [1, 0, 0], [0, 0, 1], [0, 1, 0], R * 0.8, P.shade(g, 1.15), 1, x, false);
    M.wind = 0;
  }
  function flag(K, x, y, z, h, c, w) {
    if (K.lv > 1) return;
    const M = K.M, col = cx(c), L = w || 1.7;
    M.color = H('#5A4026'); M.segment([x, y, z], [x, y + h, z], 0.12, 0.08, 4, false, true);
    M.wind = 0.4;
    const a = [x + 0.1, y + h - 0.1, z], b = [x + L, y + h - 0.35, z + 0.25], d = [x + L, y + h - 1.4, z + 0.25], e = [x + 0.1, y + h - 1.35, z];
    M.quad(a, b, d, e, [0, 0, 1], col); M.quad(a, b, d, e, [0, 0, -1], P.shade(col, 0.85));
    M.wind = 0;
  }
  /** 在街格里摆房子：gx / gz = 格心坐标表，keep(x, z) = 可放；draw(x, z, i, r) */
  function lots(K, xs, zs, keep, draw) {
    let i = 0;
    for (const z of zs) for (const x of xs) {
      const jx = (K.r() - 0.5) * 0.7, jz = (K.r() - 0.5) * 0.7, r = K.r();
      if (!keep(x, z)) continue;
      i++;
      if (K.lv > 1 && i % 2) continue;
      draw(x + jx, z + jz, i, r);
    }
  }
  const square = r => [[-r, r], [r, r], [r, -r], [-r, -r]];        // 0 南、1 东、2 北、3 西
  const ngon = (n, r, off, rz) => { const p = []; for (let i = 0; i < n; i++) { const a = (off || 0) + i / n * TAU; p.push([Math.cos(a) * r, Math.sin(a) * (rz || r)]); } return p; };

  // ============================================================== 汉 --
  const HAN = {
    cp: { wall: 'loess', pal: 'slate', house: ['slate', 'slate', 'grey', 'thatch'], plaster: ['#F0E4CA', '#E4D2AE'], ground: ['#CDB88E', '#A9A464', '#8C9452'], trees: ['huai', 'poplar', 'peach'], timber: '#A83A2A' },
    jn: { wall: 'brick', pal: 'black', house: ['black', 'black', 'black', 'grey'], plaster: ['#FAF5EA', '#F2ECDE'], ground: ['#C6C2A6', '#8CA45E', '#6E944E'], trees: ['willow', 'plum', 'willow'], timber: '#7A3426', water: true, horse: true },
    shu: { wall: 'grey', pal: 'green', house: ['green', 'wood', 'slate', 'green'], plaster: ['#EAD8B4', '#C99A66'], ground: ['#B8AE82', '#7E9C54', '#5E8646'], trees: ['pine', 'huai', 'bodhi'], timber: '#8A3E28', hill: true },
    ln: { wall: 'red', pal: 'green', house: ['green', 'palm', 'red', 'green'], plaster: ['#F0D8A8', '#E2B884'], ground: ['#D2AC7A', '#84A252', '#5E8E46'], trees: ['palm', 'bodhi', 'palm'], timber: '#A8402C' },
    xl: { wall: 'mud', pal: 'grey', house: ['flat', 'flat', 'grey', 'flat'], plaster: ['#E2C08C', '#D6B07A'], ground: ['#DAC08E', '#C4B07A', '#A89C68'], trees: ['poplar', 'huyang', 'poplar'], timber: '#8E4630', tall: true },
    ne: { wall: 'grey', pal: 'grey', house: ['grey', 'thatchDark', 'grey', 'slate'], plaster: ['#E6DCC6', '#D8C6A2'], ground: ['#C0B48E', '#94A062', '#748C52'], trees: ['pine', 'pine', 'autumn'], timber: '#8E3A2A' },
  };
  function han(K, o) {
    const S = HAN[o.region] || HAN.cp, cap = o.cap, big = o.tier >= 1, R = 17.6, h = S.tall ? 6.2 : 4.6, roofPal = cap ? 'gold' : S.pal;
    ground(K, S.water ? 25.2 : 23.8, S.ground, { ri: 0.84 });
    if (S.water) { moat(K, 20.2, 22.8, '#4FA2A4', '#9AA468'); bridge(K, 0, 21.6, 4.4, 5.6, '#D8D2C2'); }
    road(K, 0, S.water ? 19 : 26, 0, -2, 4.2, sh(S.ground[0], 1.12)); road(K, -R, 4.5, R, 4.5, 2.6, sh(S.ground[0], 1.08));
    streetGlow(K, 0, 9, 7.5, sh(S.ground[0], 1.1), 0.08);
    ring(K, square(R), { h, t: 2.4, kind: S.wall, gates: [{ i: 0, u: 0.5, w: 10 }] });
    // 角楼（东北角为旗台）
    for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1]]) {
      const y = pier(K, sx * R, sz * R, 5.4, 5.4, h + 0.9, S.wall, { crown: false });
      if (S.tall) { pier(K, sx * R, sz * R, 3.6, 3.6, 3.4, S.wall, { y }); } else lou(K, sx * R, y, sz * R, 3.9, 3.9, big ? 2 : 1, { pal: S.pal, wall: S.plaster[0], post: S.timber, kind: 'pyr', h: 2.1, over: 1.0, lift: 0.7, rise: 2.4, finial: '#D8A03C' });
    }
    pier(K, R, -R, 4.6, 4.6, h + 0.6, S.wall);
    // 南门城楼
    const gy = pier(K, 0, R + 0.5, 13, 5.6, h + 1.9, S.wall);
    arch(K, 0, 0, R + 0.5 + 2.8 + 0.34, 3.4, 4.6, { door: '#9E3324', frame: '#E6DAC0' });
    lou(K, 0, gy, R + 0.4, 10.4, 4.2, 2, { pal: S.pal, wall: '#F2E6CC', post: S.timber, h: 2.5, over: 1.35, lift: 1.0, rise: 2.6, rib: true, horn: '#D8A03C' });
    lamp(K, -5.2, h + 3.4, R + 4.4, { color: '#FF9A50', range: 11, intensity: 1.5 }); lamp(K, 5.2, h + 3.4, R + 4.4, { color: '#FF9A50', range: 11 });
    for (const s of [-1, 1]) flag(K, s * 6.1, gy + 0.6, R + 2.6, 3.6, S === HAN.xl ? '#C8492E' : '#BE3A28', 1.6);
    // 主殿
    const hz = -7.4, tw = cap ? 17 : big ? 14.6 : 13, td = cap ? 11.6 : 10;
    let y = 0;
    for (const k of cap ? [1, 0.88, 0.77] : [1, 0.86]) { box(K, 0, y, hz, tw * k, 0.95, td * k, '#D9CFB8', '#F2EAD8'); y += 0.95; }
    if (K.lv < 2) for (let i = 0; i < 3; i++) box(K, 0, 0, hz + td / 2 + 0.35 + 0.6 * i, 3.4, y * (3 - i) / 3.4, 0.7, '#E6DCC6', '#F4ECDC', 'tfrl');
    const hw = tw * 0.66, hd = td * 0.6;
    lou(K, 0, y, hz, hw, hd, cap ? 3 : 2, { pal: roofPal, wall: '#F4E8CE', post: S.timber, h: 3.2, sx: 0.74, over: 1.7, lift: 1.2, rise: cap ? 3.4 : 3.6, skirt: 1.5, rib: true, horn: '#E9B949' });
    lamp(K, 0, y + 1.6, hz + td * 0.42, { range: 12, intensity: 1.5 });
    if (cap) for (const s of [-1, 1]) { const q = pier(K, s * 5.6, 5.0, 2.8, 2.8, 5.4, 'stone', { crown: false }); lou(K, s * 5.6, q, 5.0, 2.2, 2.2, 2, { pal: 'gold', wall: '#F4E8CE', post: S.timber, kind: 'pyr', h: 1.7, over: 0.9, lift: 0.6, rise: 1.8, skirt: 0.8, finial: '#E9B949' }); }
    // 望楼：大城一座五层楼阁
    if (big || o.variant) { const n = big ? 4 : 3; pier(K, -11.8, -11.6, 5.2, 5.2, 1.4, S.wall, { crown: false }); lou(K, -11.8, 1.4, -11.6, 4.4, 4.4, n, { pal: roofPal, wall: S.plaster[0], post: S.timber, kind: 'pyr', h: 2.3, sx: 0.84, over: 1.0, lift: 0.7, rise: 2.2, skirt: 0.85, finial: '#E9B949' }); }
    if (S.tall) { const q = pier(K, 11.6, -10.6, 5, 5, 9.5, 'mud', { bat: 0.9 }); if (K.lv < 2) { hut(K, 11.6, -10.6, 2.8, 2.8, 1.8, { y: q, pal: 'wood', kind: 'hip', wall: '#B88A58' }); } lamp(K, 11.6, q + 2.5, -10.6, { color: '#FF8A40', range: 12, intensity: 1.8, flicker: 0.5 }); }
    // 坊屋
    const xs = [-13.9, -9.6, -5.4, 5.4, 9.6, 13.9], zs = [-14, -10.4, -6.8, -3.2, 0.4, 7.4, 10.6, 13.6];
    lots(K, xs, zs, (x, z) => !(Math.abs(x) < tw / 2 + 1.4 && z < 1.4) && !((big || o.variant) && x < -8 && z < -7) && !(S.tall && x > 8 && z < -6) && !(x > 10 && z < -12) && !(cap && Math.abs(x) < 6 && z > 4 && z < 9), (x, z, i, r) => {
      const pal = S.house[Math.floor(r * 3.99)], wall = S.plaster[i % 2], side = r > 0.62 ? 90 : 0, w = 3.2 + r * 0.5, d = 2.35;
      if (pal === 'flat') flat(K, x, z, 3.9, 3.4, 2.4, { wall, up: r > 0.5, awn: r < 0.25 ? '#B5432F' : null });
      else hut(K, x, z, w, d, 2.2 + (i % 3) * 0.25, { pal, wall, yaw: side, horse: S.horse && r < 0.62, rise: pal[0] === 't' ? 1.75 : 1.45, over: 0.42 });
    });
    if (S.water) { pool(K, 8.6, 3.2, 1.7, 21, { col: '#4FA2A4', edge: 0.35, bank: '#D6D0BE' }); bridge(K, 8.6, 4.6, 2.2, 3.2, '#D8D2C2', 90); }
    // 树
    const T = S.trees;
    for (const [x, z, s, k] of [[-3.4, 14.2, 0.8, 0], [3.4, 14.2, 0.8, 0], [-6.6, 2.6, 0.8, 2], [6.4, 1.8, 0.75, 2], [-7.6, -15.2, 0.9, 1], [7.4, -15.3, 0.95, 1], [15, 2, 0.75, 0], [-21.6, 7, 1.0, 1], [21.6, 10, 1.1, 0], [-20.8, -9, 1.0, 0]]) if (!(S.water && Math.abs(x) > 18)) tree(K, x, z, s, T[k]);
    if (S.hill && K.lv < 2) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) hut(K, s * 21.4, -4 + i * 5.4, 3.4, 2.7, 1.9, { pal: S.house[i], wall: S.plaster[1], yaw: 90 });
  }

  // ============================================================== 高句丽 / 三韩 --
  function korea(K, o) {
    const cap = o.cap, pal = cap ? 'teal' : 'grey';
    ground(K, 23.6, ['#C6B88E', '#8EA05E', '#6E8C50'], { wob: 0.08 });
    // 山城：不规则的石墙，沿北边的山脊升高
    const pts = [[-9, 18], [9, 18], [17, 10], [18.6, -5], [10, -15.6], [-7, -18], [-17.6, -9], [-18, 8]];
    disc(K, -1, -8, 15, 9.5, '#8EA05E', 0.06, 14);
    ring(K, pts, { h: 4.4, t: 2.2, kind: 'grey', gates: [{ i: 0, u: 0.5, w: 8 }], bat: 0.7 });
    for (const i of [2, 5, 6, 7]) { const p = pts[i], y = pier(K, p[0], p[1], 4.4, 4.4, 5.4, 'grey', { crown: false, bat: 0.7 }); lou(K, p[0], y, p[1], 3.2, 3.2, 1, { pal, wall: '#E9DEC8', post: '#A8402C', kind: 'pyr', h: 1.9, over: 1.0, lift: 0.8, rise: 2.0, finial: '#D8A03C' }); }
    const g = pier(K, 0, 18.4, 10, 5, 5.4, 'grey', { bat: 0.6 }); arch(K, 0, 0, 21.4, 3, 3.9, { door: '#7E2E22', frame: '#D8D2C2' });
    lou(K, 0, g, 18.4, 8, 3.8, 1, { pal, wall: '#3E8A74', post: '#A8402C', h: 2.4, over: 1.5, lift: 1.1, rise: 2.5, rib: true, horn: '#D8A03C' });
    lamp(K, 0, 6.4, 22, { range: 10, color: '#FF9A50' });
    // 山上的王宫：石台 + 青绿丹青的殿
    box(K, -1, 0, -8, 18, 2.0, 11, '#A29E90', '#BDB48E'); box(K, -1, 2, -8.6, 13.6, 1.0, 8, '#C8C4B6', '#E2DAC8');
    lou(K, -1, 3, -8.8, 9.4, 5, 2, { pal, wall: '#F0E6D0', wall2: '#3E8A74', post: '#A8402C', h: 3, sx: 0.72, over: 1.6, lift: 1.3, rise: 3, skirt: 1.3, rib: true, horn: '#E9B949' });
    if (cap || o.tier) for (const s of [-1, 1]) hut(K, -1 + s * 8.4, -6.4, 3.2, 6, 2.6, { y: 2, pal, wall: '#F0E6D0', kind: 'hip', lift: 0.5 });
    streetGlow(K, 0, 8, 7, '#C6B88E');
    lots(K, [-13, -8.6, -4.4, 4.4, 8.6, 13], [1.4, 5.8, 10.2, 13.8], (x, z) => Math.abs(x) + z * 0.55 < 18.4, (x, z, i, r) => hut(K, x, z, 3.4, 2.5, 2.1, { over: 0.5, pal: ['thatch', 'grey', 'thatchDark', 'grey'][Math.floor(r * 3.99)], wall: i % 2 ? '#EDE0C4' : '#DCC49A', yaw: r > 0.5 ? 90 : 0, kind: r > 0.4 ? 'hip' : 'gable', rise: 1.8 }));
    for (const [x, z, s, k] of [[-13.6, -10.6, 1.2, 'pine'], [-10.6, -13.6, 1.1, 'pine'], [9.4, -11.6, 1.2, 'pine'], [13.4, -6.6, 1.1, 'pine'], [12.8, -10.4, 0.9, 'autumn'], [-15, -3, 0.9, 'autumn'], [2.6, 14.6, 0.75, 'huai'], [-21, 1, 1.2, 'pine'], [21.4, 5, 1.2, 'pine']]) tree(K, x, z, s, k, z < -9 ? 0.5 : 0);
  }

  // ============================================================== 倭 --
  function wa(K, o) {
    ground(K, 23.4, ['#C4B484', '#8AA45C', '#66904C']);
    moat(K, 18.2, 20.6, '#4C9AA0', '#9AA060'); bridge(K, 0, 19.4, 3, 4.6, '#A07A50');
    palisade(K, ngon(20, 17, 0.157), 2.8, '#8E6A44', [4]);
    const cap = o.cap, k = cap || o.tier ? 1.25 : 1;
    // 高床的大殿：柱列、台、千木坚鱼木的草顶
    stilt(K, 0, -6, 9.6 * k, 5.6 * k, 3.6, 3.0, { pal: 'thatch', wall: '#B98A58', post: '#7E5A3A', chigi: '#C0402E', rise: 4.8 * k });
    torii(K, 0, 7.4, 3.2);
    for (const [x, z] of [[-11, -9.4], [11, -4.6]]) watch(K, x, z, 7.4, 'thatch');
    streetGlow(K, 0, 3.4, 6.5, '#C4B484');
    for (const [x, z, w] of [[-10.4, -1.6, 4.2], [-6.4, -12.6, 4], [6.4, -12.8, 4]]) stilt(K, x, z, w, 3, 1.6, 1.9, { pal: 'thatch', wall: '#A87C4E', post: '#7E5A3A' });
    for (const [x, z, r] of [[-11.8, 5.2, 2.5], [-7, 9, 2.4], [-2.8, 12.6, 2.2], [4.6, 11.8, 2.4], [9.2, 7.6, 2.5], [12.4, 2.6, 2.3], [11.4, -10, 2.2]]) roundH(K, x, z, r, 1.0, { pal: 'thatch', h2: 2.9, wall: '#9A7448' });
    for (const [x, z, s, q] of [[-13.6, -5.6, 0.85, 'cherry'], [6.8, 0.6, 0.85, 'cherry'], [-5.4, 3.8, 0.75, 'cherry'], [13.6, -2, 0.8, 'pine'], [-21.6, -6, 1.2, 'pine'], [-20.6, 9, 1.0, 'cherry'], [21.6, 8, 1.2, 'pine']]) tree(K, x, z, s, q);
  }
  function palisade(K, pts, h, c, skip) {
    const M = K.M, n = pts.length, col = cx(c);
    for (let i = 0; i < n; i++) {
      if (skip && skip.includes(i)) continue;
      const a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L, m = K.lv ? 1 : Math.max(2, Math.round(L / 0.95));
      for (let q = 0; q < m; q++) {
        const p = lerp(0, 1, q / m), p1 = (q + (K.lv ? 1 : 0.86)) / m, A = [lerp(a[0], b[0], p), lerp(a[1], b[1], p)], B = [lerp(a[0], b[0], p1), lerp(a[1], b[1], p1)], hh = h * (0.92 + 0.16 * K.r()), k = 0.9 + 0.2 * K.r(), mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
        for (const s of [1, -1]) {
          M.quadColors([A[0], 0, A[1]], [B[0], 0, B[1]], [B[0], hh, B[1]], [A[0], hh, A[1]], [nx * s, 0.1, nz * s], [P.shade(col, k * 0.7), P.shade(col, k * 0.7), P.shade(col, k), P.shade(col, k)]);
          if (!K.lv) M.triangleFacing([A[0], hh, A[1]], [B[0], hh, B[1]], [mid[0], hh + 0.6, mid[1]], [nx * s, 0.2, nz * s], P.shade(col, k * 1.2));
        }
      }
    }
  }
  /** 高脚屋 / 高床殿：柱、台、墙、陡坡顶（可带交叉的千木、翘脊） */
  function stilt(K, x, z, w, d, hp, h, o) {
    at(K, x, o.y || 0, z, o.yaw || 0, () => {
      const M = K.M, post = o.post || '#7E5A3A';
      if (K.lv < 2) { M.color = cx(post); const nx = Math.max(2, Math.round(w / 2.6)); for (let i = 0; i <= nx; i++) for (const s of [-1, 1]) M.box([-w / 2 + w * i / nx, hp / 2, s * (d / 2)], [0.34, hp, 0.34], null, 'fkrl'); }
      box(K, 0, hp, 0, w + 1.2, 0.35, d + 1.2, sh(post, 1.15), sh(post, 1.5));
      M.color = cx(o.wall); M.box([0, hp + 0.35 + h / 2, 0], [w * 0.9, h, d * 0.86], null, 'fkrl');
      if (K.lv < 2) { const zf = d * 0.43 + 0.04; glow(K, [-0.7, hp + 0.35, zf], [0.7, hp + 0.35, zf], [0.7, hp + 0.35 + h * 0.8, zf], [-0.7, hp + 0.35 + h * 0.8, zf], [0, 0, 1], '#5A3A26'); if (hp > 2) { M.color = cx(post); for (let i = 0; i < 3; i++) M.box([0, hp * (3 - i) / 6, d / 2 + 0.9 + i * 0.7], [1.6, hp * (3 - i) / 3, 0.7], sh(post, 1.5), 'tfrl'); } }
      const rise = o.rise || d * 0.9, y = hp + 0.35 + h, p = typeof o.pal === 'string' ? pals()[o.pal] : o.pal, W = w / 2 + 0.7, D = d / 2 + 0.9, ext = o.ext != null ? o.ext : 0.9;
      const up = o.saddle || 0;   // 脊两端上翘（南海的鞍形顶）
      for (const s of [1, -1]) {
        const seg = up && K.lv < 2 ? [-1, 0, 1] : [-1, 1];
        for (let i = 0; i + 1 < seg.length; i++) {
          const u0 = seg[i], u1 = seg[i + 1], E = (u, t) => [u * lerp(W, W + ext, t), y - 0.5 + (rise + 0.5) * t + up * t * u * u, s * D * (1 - t)];
          M.quadColors(E(u0, 0), E(u1, 0), E(u1, 0.5), E(u0, 0.5), [0, 0.8, s], [p.e, p.e, p.t, p.t]);
          M.quadColors(E(u0, 0.5), E(u1, 0.5), E(u1, 1), E(u0, 1), [0, 0.8, s], [p.t, p.t, P.shade(p.t, 1.1), P.shade(p.t, 1.1)]);
        }
      }
      for (const s of [-1, 1]) M.triangleFacing([s * W * 0.94, y - 0.4, -D * 0.9], [s * (W * 0.94 + ext * 0.8), y + rise * 0.94 + up, 0], [s * W * 0.94, y - 0.4, D * 0.9], [s, 0, 0], sh(o.wall, 0.86));
      if (K.lv < 2) {
        M.color = p.r;
        if (up) for (const s of [-1, 1]) M.beam([0, y + rise + 0.15, 0], [s * (W + ext), y + rise + up + 0.15, 0], 0.3, 0.3); else M.box([0, y + rise + 0.12, 0], [(W + ext) * 2, 0.36, 0.5], P.shade(p.r, 1.4), 'tfkrl');
        if (o.chigi) { M.color = cx(o.chigi); for (const s of [-1, 1]) for (const f of [-1, 1]) M.beam([s * (W + ext * 0.8), y + rise - 1.2, -f * 1.1], [s * (W + ext * 0.8), y + rise + 1.9, f * 1.0], 0.24, 0.24, [1, 0, 0]); if (!K.lv) for (let i = -2; i <= 2; i++) M.box([i * w * 0.2, y + rise + 0.5, 0], [0.36, 0.36, 1.9], cx('#E9B949'), 'tfkrl'); }
      }
    });
    lamp(K, x, (o.y || 0) + hp + 1.4, z + d / 2 + 1, { range: 9, intensity: 1.2 });
  }
  function torii(K, x, z, h) { const M = K.M, c = cx('#C0402E'); if (K.lv > 1) return; M.color = c; for (const s of [-1, 1]) M.box([x + s * h * 0.45, h / 2, z], [0.34, h, 0.34], null, 'fkrl'); M.box([x, h + 0.1, z], [h * 1.35, 0.36, 0.5], cx('#3E3A3A'), 'tfkrl'); M.box([x, h * 0.76, z], [h * 1.05, 0.26, 0.3], null, 'tfkrl'); }
  /** 望楼：四根斜柱、平台、小屋顶 */
  function watch(K, x, z, h, pal, o) {
    const M = K.M; o = o || {};
    M.color = cx(o.post || '#7E5A3A');
    if (K.lv < 2) for (const sx of [-1, 1]) for (const sz of [-1, 1]) M.beam([x + sx * 1.35, 0, z + sz * 1.35], [x + sx * 0.95, h, z + sz * 0.95], 0.3, 0.3); else M.box([x, h / 2, z], [1.6, h, 1.6], null, 'fkrl');
    box(K, x, h, z, 2.9, 0.9, 2.9, sh(o.post || '#7E5A3A', 1.2));
    if (K.lv < 2) { M.color = cx(o.post || '#7E5A3A'); for (const sx of [-1, 1]) for (const sz of [-1, 1]) M.box([x + sx * 1.2, h + 1.6, z + sz * 1.2], [0.2, 1.4, 0.2], null, 'fkrl'); }
    roof(K, x, h + 2.2, z, 2.4, 2.4, { pal, kind: 'pyr', over: 0.8, rise: 1.9, fascia: false });
    lamp(K, x, h + 1.6, z, { color: '#FF9A50', range: 9, flicker: 0.3 });
  }
  /** 圆屋：矮墙 + 厚草锥顶 */
  function roundH(K, x, z, r, h, o) {
    const p = pals()[o.pal || 'thatch'], n = K.lv > 1 ? 6 : 10, y = o.y || 0, M = K.M, h2 = o.h2 || r * 1.15;
    M.push().translate(x, y, z);
    M.color = cx(o.wall || '#B08A5A'); M.lathe([[r * 0.86, 0], [r * 0.86, h]], n, false, false, false, [sh(M.color, 0.85), M.color]);
    M.lathe([[r * 1.12, h - 0.45], [r * 1.1, h], [r * 0.62, h + h2 * 0.5], [r * 0.14, h + h2 * 0.94], [0, h + h2]], n, false, true, false, [p.r, p.e, p.t, P.shade(p.t, 1.12), p.r], (x * 13) % 40);
    if (K.lv < 1) { M.nightEmission = 0.7; M.quad([-0.5, 0, r * 0.9], [0.5, 0, r * 0.9], [0.5, h * 1.15, r * 0.9], [-0.5, h * 1.15, r * 0.9], [0, 0, 1], cx('#5A3A26')); M.nightEmission = 0; }
    M.pop();
  }

  // ============================================================== 草原 --
  function yurt(K, x, z, r, o) {
    o = o || {};
    const M = K.M, n = K.lv > 1 ? 6 : 12, h = r * 0.62, f = cx(o.felt || '#F4ECD8'), band = cx(o.band || '#B5432F'), top = cx(o.top || o.felt || '#FFF8E8');
    M.push().translate(x, o.y || 0, z);
    M.lathe([[r, 0], [r, h * 0.52], [r, h * 0.52], [r, h * 0.8], [r, h * 0.8], [r, h]], n, false, false, false, [sh(f, 0.86), f, band, band, f, f]);
    M.lathe([[r * 1.05, h - 0.06], [r * 0.84, h + r * 0.24], [r * 0.42, h + r * 0.44], [r * 0.16, h + r * 0.5]], n, n > 8, false, true, [sh(top, 0.9), top, sh(top, 1.04), cx('#B08A5C')]);
    if (K.lv < 1) { M.nightEmission = 0.75; M.quad([-0.7, 0, r + 0.03], [0.7, 0, r + 0.03], [0.7, h * 0.95, r + 0.03], [-0.7, h * 0.95, r + 0.03], [0, 0, 1], cx(o.door || '#D8763A')); M.nightEmission = 0; if (o.trim) for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, c = Math.cos(a), s = Math.sin(a); M.quad([c * r * 1.0, h + r * 0.06, s * r * 1.0], [c * r * 0.42 - s * 0.22, h + r * 0.47, s * r * 0.42 + c * 0.22], [c * r * 0.42 + s * 0.22, h + r * 0.47, s * r * 0.42 - c * 0.22], [c * r * 1.0 + s * 0.3, h + r * 0.06, s * r * 1.0 - c * 0.3], [c * 0.4, 1, s * 0.4], cx(o.trim)); } }
    if (o.finial) { M.color = cx('#E9B949'); M.cone([0, h + r * 0.46, 0], r * 0.16, r * 0.5, 6); }
    M.pop();
    lamp(K, x, (o.y || 0) + 1, z + r + 0.6, { range: 7, intensity: 1.0 });
  }
  function wagon(K, x, z, yaw, cover) {
    if (K.lv > 1) return;
    at(K, x, 0, z, yaw, () => {
      const M = K.M; box(K, 0, 0.8, 0, 3.6, 0.4, 1.8, '#8A6644');
      M.color = H('#5E442E'); for (const s of [-1, 1]) for (const f of K.lv ? [0] : [-1, 1]) { M.push().translate(f * 1.1, 0.75, s * 1.0).rotate(90 * s, 0, 0); M.cylinder([0, 0, 0], 0.75, 0.75, 0.16, 7, false, false, true); M.pop(); }
      const c = cx(cover || '#EFE2C4'), n = 4; for (let i = 0; i < n; i++) { const a = i / n * Math.PI, b = (i + 1) / n * Math.PI; M.quad([-1.7, 1.2 + Math.sin(a) * 1.35, Math.cos(a) * 0.95], [1.7, 1.2 + Math.sin(a) * 1.35, Math.cos(a) * 0.95], [1.7, 1.2 + Math.sin(b) * 1.35, Math.cos(b) * 0.95], [-1.7, 1.2 + Math.sin(b) * 1.35, Math.cos(b) * 0.95], [0, Math.sin((a + b) / 2), Math.cos((a + b) / 2)], i % 2 ? c : sh(c, 0.93)); }
    });
  }
  function fire(K, x, z, s, y) {
    const M = K.M; if (K.lv > 1) return;
    M.color = H('#6A5A4C'); M.cylinder([x, y || 0, z], 0.9 * s, 0.7 * s, 0.3, 6, false, false, true);
    M.emission = 0.9; M.color = H('#FF9A3C'); M.cone([x, (y || 0) + 0.3, z], 0.5 * s, 1.3 * s, 5); M.emission = 0;
    lamp(K, x, (y || 0) + 1.2, z, { color: '#FF9A48', range: 13 * s, intensity: 2, flicker: 0.5, haloSize: 1.6 });
  }
  function horse(K, x, z, yaw, c) {
    if (K.lv) return;
    at(K, x, 0, z, yaw, () => { const M = K.M; M.color = cx(c); M.box([0, 1.15, 0], [1.7, 0.7, 0.6], sh(c, 1.15), 'tfkrl'); M.beam([0.7, 1.3, 0], [1.15, 2.0, 0], 0.34, 0.36); M.box([1.4, 1.95, 0], [0.6, 0.3, 0.3], null, 'tfkrl'); for (const [a, b] of [[0.65, 0.18], [0.65, -0.18], [-0.65, 0.18], [-0.65, -0.18]]) M.box([a, 0.45, b], [0.18, 0.9, 0.18], null, 'fkrl'); });
  }
  function steppe(K, o) {
    const cap = o.cap, big = o.tier >= 1;
    ground(K, 22.6, ['#C2B47C', '#AEB068', '#94A458'], { wob: 0.07 });
    road(K, 0, 24, 0, 2, 3.4, '#D0C08C'); disc(K, 0, 3, 7, 6, '#CFC08E', 0.05, 14); streetGlow(K, 0, 5, 7, '#CFC08E', 0.08);
    // 王庭：大帐立在土台上
    const R = cap ? 6.6 : big ? 5.8 : 5.0;
    K.M.push().translate(0, 0, -5); K.M.lathe([[R + 3.4, 0], [R + 2.6, 1.0]], K.lv > 1 ? 8 : 14, false, false, true, [cx('#A8986A'), cx('#CDBC88')]); K.M.pop();
    yurt(K, 0, -5, R, { y: 1.0, felt: '#FBF4E2', band: cap ? '#2E6AA0' : '#B5432F', top: cap ? '#F0C04A' : '#FFFAEC', trim: cap ? '#B5432F' : '#C8963A', finial: true, door: '#E08A3A' });
    if (cap) for (const s of [-1, 1]) { yurt(K, s * 9.6, -6.4, 3.4, { felt: '#FBF4E2', band: '#2E6AA0', trim: '#C8963A', finial: true }); }
    const n = big ? 13 : 10, B = ['#B5432F', '#2E6AA0', '#C8963A', '#4E7E52'];
    for (let i = 0; i < n; i++) { const a = -0.62 * Math.PI + i / (n - 1) * 2.24 * Math.PI - Math.PI * 0.5 + 0.12, rr = 14.8 + (i % 2) * 1.6, x = Math.cos(a) * rr, z = Math.sin(a) * rr; if (z > 12 && Math.abs(x) < 4) continue; if (x > 11 && z < -11) continue; yurt(K, x, z, 2.3 + (i % 3) * 0.3, { band: B[i % 4], felt: i % 4 === 3 ? '#E2D2AC' : '#F4ECD8' }); }
    for (const [x, z] of [[-6.4, 4.4], [6.6, 4.6]]) yurt(K, x, z, 2.2, { band: B[1] });
    fire(K, 0, 5.2, 1.2);
    for (const s of [-1, 1]) { flag(K, s * 3.4, 0, 9.4, 6.6, s < 0 ? '#B5432F' : '#2E6AA0', 2.0); flag(K, s * 6.6, 1, -0.4, 6, '#E9B949', 1.7); }
    wagon(K, -10.4, 9.6, 30); wagon(K, 10.6, 9.4, -30); wagon(K, -18.4, -4, 80, '#D8C49A');
    horse(K, 5.6, 12.4, 20, '#7A5236'); horse(K, 8.2, 13.4, -30, '#4E3A2C'); horse(K, -6.4, 12.8, 160, '#C8A880'); horse(K, 18.4, 3, 70, '#8E6444');
  }

  // ============================================================== 西域绿洲 --
  function tarim(K, o) {
    const cap = o.cap, big = o.tier >= 1;
    ground(K, 23.8, ['#E0C894', '#D0BA84', '#BCA874']);
    disc(K, 11.4, 9.6, 6.6, 5.4, '#8FAA58', 0.05, 12); disc(K, -11.6, 9.4, 5.6, 5, '#8FAA58', 0.05, 12);
    ring(K, [[-17, 17], [17, 17], [18, 0], [16.6, -17], [-16.6, -17], [-18, 0]], { h: 5, t: 2.6, kind: 'mud', gates: [{ i: 0, u: 0.5, w: 9 }], bat: 1.0, merlon: 'round', mstep: 2.8 });
    for (const [x, z] of [[-17, 17], [17, 17], [-18, 0], [18, 0], [-16.6, -17]]) tower(K, x, z, 2.7, 6.4, 'mud', { n: 9 });
    const g = pier(K, 0, 17.4, 9, 5, 7, 'mud', { bat: 0.7 }); arch(K, 0, 0, 20.4, 3, 4.6, { door: '#7E4A2E', frame: '#F0DCB4', kind: 'point' }); flat(K, 0, 17.4, 4.6, 3, 2, { y: g, wall: '#E8CC9C', dome: cap ? '#2F9A96' : null }); lamp(K, 0, 5.4, 21, { range: 10 });
    streetGlow(K, 0, 6, 7, '#E0C894');
    // 佛塔：方台 + 白塔身 + 金刹
    const bx = -1, bz = -7.4, k = cap ? 1.2 : big ? 1.05 : 0.9;
    pier(K, bx, bz, 13 * k, 11 * k, 2.2, 'mud', { crown: false, bat: 0.6 }); pier(K, bx, bz, 9.4 * k, 8.4 * k, 1.6, 'mud', { y: 2.2, crown: false, bat: 0.3 });
    stupa(K, bx, 3.8, bz, 3.4 * k, { white: '#FBF3E0', gold: true });
    if (K.lv < 2) for (let i = 0; i < 4; i++) box(K, bx, 0, bz + 5.5 * k + 0.4 + i * 0.7, 2.6, 2.2 * (4 - i) / 4.4, 0.8, '#E8D0A0', '#F4E2BA', 'tfrl');
    lots(K, [-13.4, -9.2, 7.8, 12.2], [-13.4, -9.2, -5, -0.6, 3.8], (x, z) => !(x > 10 && z < -11), (x, z, i, r) => flat(K, x, z, 3.7, 3.5, 2.3 + r * 0.9, { wall: ['#E8CA98', '#DDBB86', '#F0DAB0'][i % 3], up: r > 0.45, awn: r < 0.3 ? ['#B5432F', '#2F7E8A', '#D8A03C'][i % 3] : null, yaw: i % 2 ? 0 : 90 }));
    for (const [x, z] of [[-4.6, 9.4], [4.8, 6.4]]) flat(K, x, z, 3.6, 3.2, 2.4, { wall: '#EBD0A0', awn: '#2F7E8A' });
    pool(K, 9.4, 9.6, 4.6, 3.2, { bank: '#E8D8B0' });
    for (const [x, z, s, q] of [[13.4, 7.4, 0.85, 'poplar'], [13.6, 11.4, 0.9, 'poplar'], [11.6, 13.2, 0.85, 'poplar'], [6.4, 12.6, 0.7, 'fig'], [-13.4, 7.2, 0.9, 'poplar'], [-13.4, 11, 0.85, 'poplar'], [-10.4, 12.8, 0.7, 'huyang'], [-9, 8, 0.6, 'fig'], [21.6, 7, 1.0, 'huyang'], [-21.4, 9.6, 1.1, 'poplar'], [-22, 5.4, 1.0, 'poplar']]) tree(K, x, z, s, q);
  }
  /** 窣堵波：鼓座、栏楯、覆钵、平头、伞盖；r = 覆钵半径 */
  function stupa(K, x, y, z, r, o) {
    o = o || {};
    const M = K.M, w = cx(o.white || '#F8F2E4'), n = K.lv > 1 ? 8 : 16, g = cx('#E9B949'), sm = n > 8;
    M.push().translate(x, y, z);
    M.lathe([[r * 1.24, 0], [r * 1.24, r * 0.2], [r * 1.1, r * 0.2], [r * 1.1, r * 0.42]], n, false, false, false, [sh(w, 0.86), sh(w, 0.94), w, w]);
    const m = K.lv > 1 ? 3 : 5, prof = [], cols = []; for (let i = 0; i <= m; i++) { const a = i / m * Math.PI / 2 * 0.94; prof.push([Math.cos(a) * r * (o.bell ? 1 - 0.18 * Math.sin(a * 2) : 1), r * 0.42 + Math.sin(a) * r * (o.bell ? 1.3 : 0.98)]); cols.push(sh(w, 0.88 + 0.12 * i / m)); }
    M.lathe(prof, n, sm, false, true, cols);
    const t = r * 0.42 + r * (o.bell ? 1.3 : 0.98) - 0.05;
    if (o.band && K.lv < 2) M.lathe([[r * 1.12, r * 0.42], [r * 1.12, r * 0.54]], n, false, false, true, [g, g]);
    M.color = o.gold ? g : sh(w, 0.96); M.box([0, t + r * 0.12, 0], [r * 0.52, r * 0.26, r * 0.52], null, 'tfkrl');
    M.color = g;
    if (K.lv > 1) M.cone([0, t + r * 0.24, 0], r * 0.2, r * 1.0, 5);
    else { M.segment([0, t + r * 0.2, 0], [0, t + r * 1.4, 0], r * 0.035 + 0.05, 0.05, 4, false, true); for (let i = 0; i < 4; i++) M.cone([0, t + r * (0.34 + i * 0.22), 0], r * (0.36 - i * 0.075), r * 0.13, 8); }
    M.pop();
    lamp(K, x, y + r * 0.7, z + r * 1.6, { range: 10, intensity: 1.3 });
    return y + t + r * 1.4;
  }

  // ============================================================== 波斯 / 阿拉伯 / 贵霜 --
  /** 伊万殿：高门脸、尖拱、釉砖框、后面的穹顶；朝 +Z */
  function iwan(K, x, y, z, w, d, h, o) {
    o = o || {};
    const kind = o.kind || 'sand', W = WALL[kind];
    box(K, x, y, z - d * 0.12, w, h * 0.72, d * 0.76, W[0], W[3]);
    box(K, x, y, z + d * 0.3, w * 0.62, h, d * 0.34, W[0], W[3]);
    const zf = z + d * 0.47, g = cx(o.glaze || '#2F8E9A'), M = K.M;
    if (K.lv < 2) {
      const a = w * 0.31, tb = 0.5;
      for (const [x0, x1, y0, y1] of [[-a + 0.15, a - 0.15, h - 1.05, h - 0.35], [-a + 0.15, -a + 0.15 + tb, 0.3, h - 1.05], [a - 0.15 - tb, a - 0.15, 0.3, h - 1.05]]) M.quad([x + x0, y + y0, zf + 0.04], [x + x1, y + y0, zf + 0.04], [x + x1, y + y1, zf + 0.04], [x + x0, y + y1, zf + 0.04], [0, 0, 1], g);
      for (const s of [-1, 1]) arch(K, x + s * w * 0.405, y, z + d * 0.26, w * 0.1, h * 0.46, { kind: 'point', door: '#5E4030', frame: W[3], leaf: false });
    }
    arch(K, x, y, zf, w * 0.32, h * 0.74, { kind: 'point', door: '#7A4E30', frame: o.glaze || '#2F8E9A', leaf: false });
    if (o.dome) dome(K, x, y + h * 0.72, z - d * 0.16, Math.min(w, d) * 0.32, { col: o.dome, drum: h * 0.14, drumCol: W[3], k: 1.08, bulb: true, spire: 1.6 });
    lamp(K, x, y + 1.6, zf + 0.8, { range: 11, intensity: 1.4 });
  }
  function persia(K, o) {
    const cap = o.cap, big = o.tier >= 1, R = 17.4, reg = o.region;
    if (reg === 'caucasus') return caucasus(K, o);
    ground(K, 23.8, ['#DEC698', '#C4B47A', '#A8A266']);
    ring(K, square(R), { h: 5, t: 2.4, kind: 'mud', gates: [{ i: 0, u: 0.5, w: 11 }], merlon: 'step', mstep: 2.6, mh: 1.0 });
    for (const [x, z] of [[-R, R], [R, R], [-R, -R], [-R, 0], [R, 0], [0, -R]]) tower(K, x, z, 2.5, 6.2, 'mud', { n: 10 });
    // 釉砖门楼：两座圆塔夹高拱门
    const g = pier(K, 0, R + 0.4, 9, 5, 7.6, 'sand', { bat: 0.2 }); arch(K, 0, 0, R + 0.4 + 2.62, 3.6, 5.8, { kind: 'point', door: '#6A3E28', frame: '#2F8E9A' });
    for (const s of [-1, 1]) { tower(K, s * 5.6, R + 0.8, 2.1, 7.8, 'mud', { n: 10 }); dome(K, s * 5.6, 7.8, R + 0.8, 1.9, { col: '#2F9A96', k: 1.1, spire: 1.0 }); }
    lamp(K, 0, 4, R + 4.6, { range: 12, intensity: 1.5 });
    road(K, 0, 25, 0, 0, 4, '#EAD8AE'); streetGlow(K, 0, 9, 7, '#EAD8AE', 0.08);
    // 内城
    if (o.landmark) taq(K, 0, -8.4);
    else if (reg === 'fars') apadana(K, 0, -7.6);
    else {
      const w = cap ? 15.6 : 13.4; pier(K, 0, -8, w + 2, 11.4, 2.0, 'sand', { crown: false });
      iwan(K, 0, 2, -8, w * 0.92, 9.6, cap ? 8.4 : 7.2, { dome: '#2F9A96' });
      if (cap || big) for (const s of [-1, 1]) dome(K, s * w * 0.36, 2 + (cap ? 6.05 : 5.2), -10.4, 1.7, { col: '#E9B949', k: 1.05, drum: 0.5, spire: 0.9 });
      if (K.lv < 2) for (let i = 0; i < 3; i++) box(K, 0, 0, -8 + 5.9 + i * 0.7, 3.6, 2 * (3 - i) / 3.4, 0.75, '#EAD4A4', '#F6E6C0', 'tfrl');
    }
    // 四分园：水渠与柏树
    pool(K, 0, 4.6, 1.3, 9, { bank: '#F0E2BC' }); if (K.lv < 2) pool(K, 0, 4.6, 6, 1.3, { bank: '#F0E2BC', y: 0.1 });
    for (const [x, z] of [[-2.8, 1.6], [2.8, 1.6], [-2.8, 7.6], [2.8, 7.6]]) tree(K, x, z, 0.62, 'cypress');
    lots(K, [-13.4, -9.4, 9.4, 13.4], [-13, -8.8, -4.6, -0.4, 3.8, 8, 12.4], (x, z) => !(x > 10 && z < -11), (x, z, i, r) => flat(K, x, z, 3.6, 3.5, 2.3 + r * 0.8, { wall: ['#E6C896', '#DAB984', '#F0D8AC'][i % 3], dome: r > 0.62 ? (r > 0.86 ? '#3FA6A0' : '#EED6A6') : null, up: r > 0.3 && r < 0.6, awn: r < 0.2 ? '#B5432F' : null }));
    for (const x of [-5.4, 5.4]) flat(K, x, 12.6, 3.6, 3.2, 2.3, { wall: '#E6C896', awn: x < 0 ? '#2F7E8A' : '#B5432F' });
    for (const [x, z, s, q] of [[-15.2, 5.8, 0.75, 'palm'], [15.2, 6, 0.75, 'palm'], [-6.6, 3.4, 0.7, 'palm'], [6.6, 3.2, 0.7, 'palm'], [-21.6, -6, 1, 'palm'], [21.8, 8, 1.05, 'palm'], [-21.4, 11, 0.9, 'fig']]) tree(K, x, z, s, q);
  }
  /** 泰西封大拱 */
  function taq(K, x, z) {
    const M = K.M, W = WALL.sand;
    pier(K, x, z, 19, 11, 1.4, 'sand', { crown: false });
    for (const s of [-1, 1]) {
      box(K, x + s * 6.6, 1.4, z + 2.2, 5.4, 9.6, 3.4, W[0], W[3]);
      if (K.lv < 2) for (let r = 0; r < 3; r++) for (let i = 0; i < 3; i++) arch(K, x + s * 6.6 + (i - 1) * 1.6, 1.8 + r * 3.05, z + 3.92, 0.9, 2.3, { door: '#8A6440', frame: W[3], leaf: false });
    }
    const n = K.lv > 1 ? 6 : 12, r = 3.9, hh = 1.4 + 6.4, d0 = z + 3.9, d1 = z - 4.6, c = cx(W[1]);
    const p = i => { const a = Math.PI * (1 - i / n); return [x + Math.cos(a) * r, hh + Math.sin(a) * r * 1.12]; };
    for (let i = 0; i < n; i++) { const a = p(i), b = p(i + 1), k = 1.18; M.quad([a[0], a[1], d0], [b[0], b[1], d0], [b[0], b[1], d1], [a[0], a[1], d1], [x - (a[0] + b[0]) / 2, hh - (a[1] + b[1]) / 2, 0], sh(c, 0.72)); const o = q => [x + (q[0] - x) * k, hh + (q[1] - hh) * k]; const A = o(a), B = o(b); M.quad([A[0], A[1], d0], [B[0], B[1], d0], [B[0], B[1], d1], [A[0], A[1], d1], [(a[0] + b[0]) / 2 - x, (a[1] + b[1]) / 2 - hh, 0], sh(W[0], 1.02)); M.quad([a[0], a[1], d0], [b[0], b[1], d0], [B[0], B[1], d0], [A[0], A[1], d0], [0, 0, 1], sh('#2F8E9A', i % 2 ? 1.1 : 0.95)); }
    for (const s of [-1, 1]) M.quad([x + s * r, 1.4, d0], [x + s * r, 1.4, d1], [x + s * r, hh, d1], [x + s * r, hh, d0], [-s, 0, 0], sh(c, 0.8));
    glow(K, [x - r, 1.4, d1], [x + r, 1.4, d1], [x + r, hh + r * 0.7, d1], [x - r, hh + r * 0.7, d1], [0, 0, 1], '#7A5436', 0.5);
    lamp(K, x, 3, z, { range: 13, intensity: 2 });
  }
  /** 百柱殿（法尔斯）：高台、列柱、平顶 */
  function apadana(K, x, z) {
    const M = K.M; pier(K, x, z, 17, 12.6, 2.4, 'stone', { crown: false, bat: 0.15 });
    if (K.lv < 2) for (const s of [-1, 1]) for (let i = 0; i < 5; i++) box(K, x + s * (2.2 + i * 0.9), 0, z + 6.9, 0.9, 2.4 * (5 - i) / 5.2, 1.4, '#E8DDC6', '#F4ECDA', 'tfrl');
    box(K, x, 2.4, z - 1, 10, 6.2, 7, '#E2C894', '#F0DAAC');
    M.color = H('#F2EAD8'); const c = K.lv > 1 ? [-6.8, 6.8] : [-7, -4.2, -1.4, 1.4, 4.2, 7]; for (const px of c) for (const pz of K.lv ? [4.4] : [4.4, 2.6]) M.cylinder([x + px, 2.4, z + pz], 0.36, 0.3, 6.4, 6, false, false, false);
    if (K.lv < 2) for (const s of [-1, 1]) for (const pz of [-4.4, -1.4, 1.6]) M.cylinder([x + s * 7, 2.4, z + pz], 0.36, 0.3, 6.4, 6, false, false, false);
    box(K, x, 8.8, z - 0.2, 16, 1.0, 11, '#8A5A38', '#C49A66'); box(K, x, 9.8, z - 0.2, 16.4, 0.4, 11.4, '#2F8E9A', '#E2C894');
    arch(K, x, 2.4, z + 2.54, 2.4, 4.8, { door: '#7A4E30', frame: '#2F8E9A', leaf: false }); lamp(K, x, 4, z + 6, { range: 12, intensity: 1.5 });
  }
  function caucasus(K, o) {
    ground(K, 23.4, ['#C2B692', '#8EA25E', '#6E9050'], { wob: 0.08 });
    const pts = ngon(7, 17.8, 1.122);
    ring(K, pts, { h: 5, t: 2.2, kind: 'dry', gates: [{ i: 0, u: 0.5, w: 8 }], merlon: 'sq', bat: 0.5 });
    pts.forEach((p, i) => { if (!(p[0] > 8 && p[1] < -8)) tower(K, p[0], p[1], 2.4, i % 2 ? 9 : 7.4, 'dry', { cone: 'redDark', n: 9, ch: 2.1 }); });
    for (const s of [-1, 1]) tower(K, s * 3.2, 16.4, 1.8, 7, 'dry', { cone: 'redDark', n: 8 }); box(K, 0, 3.8, 16.2, 4, 1.4, 2, '#BEB29A', '#D8CCB2'); arch(K, 0, 0, 17.24, 2.8, 4, { frame: '#E2D8C2', door: '#6A3E28' });
    // 山上的石堡与石塔
    box(K, 0, 0, -6, 16, 2.4, 11, '#9C927C', '#A8AA72'); box(K, 0, 2.4, -7, 11, 4.4, 7, '#CEC2AA', '#DCD2BC');
    roof(K, 0, 6.8, -7, 11, 7, { pal: 'redDark', rise: 3, over: 0.6, flat: true, ridge: 0.3 });
    tower(K, -6.8, -9, 2.6, 13, 'dry', { cone: 'redDark', n: 9, ch: 2.2 }); tower(K, 6.8, -5, 2.3, 11, 'dry', { cone: 'redDark', n: 9, ch: 2.2 });
    arch(K, 0, 2.4, -3.46, 2, 3, { frame: '#E8DEC8', door: '#6A3E28' }); lamp(K, 0, 4, -2.4, { range: 11 });
    streetGlow(K, 0, 7, 6.5, '#C2B692');
    lots(K, [-12.4, -8, -3.6, 5.4, 9.8], [3, 7.4, 11.8], (x, z) => Math.hypot(x, z) < 14.6, (x, z, i, r) => hut(K, x, z, 3.7, 2.9, 2.3, { pal: r > 0.3 ? 'redDark' : 'thatchDark', wall: i % 2 ? '#D8CCB4' : '#C6B89C', yaw: r > 0.5 ? 90 : 0, flat: true }));
    for (const [x, z, s, q] of [[12.4, -1, 0.8, 'pine'], [-12.8, -4, 0.9, 'pine'], [2.6, 3.6, 0.7, 'oak'], [21, -3, 1.2, 'pine'], [-21, 4, 1.2, 'pine'], [-19.4, 11, 1, 'oak']]) tree(K, x, z, s, q);
  }
  function arab(K, o) {
    if (o.region === 'yemen') return yemen(K, o);
    const cap = o.cap, pal = o.region === 'palmyra';
    ground(K, 23.8, ['#E6D0A0', '#D8C08E', '#C2AC7C']);
    const n = 14, pts = ngon(n, 17.6, TAU / 4 + TAU / n / 2);
    ring(K, pts, { h: 4.8, t: 2.2, kind: 'sand', gates: [{ i: n - 1, u: 0.5, w: 7.8 }], mstep: 2.4 });
    pts.forEach((p, i) => { if (i % 2 === 0 && i > 0 && !(p[0] > 9 && p[1] < -9)) tower(K, p[0], p[1], 2.1, 6.4, 'sand', { n: 8 }); });
    for (const s of [-1, 1]) tower(K, s * 4.1, 17.4, 2.1, 7.6, 'sand', { n: 10 }); box(K, 0, 4.4, 17.4, 6.4, 1.6, 2.6, '#E2C894', '#F0DAAC'); arch(K, 0, 0, 18.76, 3.2, 4.2, { door: '#7A4A2C', frame: '#F6E8C6' }); lamp(K, 0, 4, 20.4, { range: 11 });
    road(K, 0, 25, 0, -2, 3.8, '#F2E2BA'); streetGlow(K, 0, 7.4, 7, '#F2E2BA', 0.08);
    // 太阳神庙：围廊大院、台基、列柱大殿
    const tz = -7.8, w = cap ? 13 : 11.4;
    box(K, 0, 0, tz, w + 3, 1.5, 11.6, '#D2B682', '#EEDCB2'); temple(K, 0, 1.5, tz - 0.4, w * 0.72, 8.6, { col: 5.2, stone: '#F2E2BC', roof: 'sand', cols: 6 });
    // 列柱大道
    const M = K.M; M.color = H('#F4E6C4'); const cz = pal ? [12.6, 10.4, 8.2, 6, 3.8, 1.6] : [9, 5.4, 1.8];
    if (K.lv < 2) for (const s of [-1, 1]) { for (const z of cz) M.cylinder([s * 2.7, 0, z], 0.32, 0.27, 3.9, 6, false, false, false); const z0 = cz[0], z1 = cz[cz.length - 1]; box(K, s * 2.7, 3.9, (z0 + z1) / 2, 0.9, 0.55, z0 - z1 + 1, '#F4E6C4'); }
    if (pal && K.lv < 2) { box(K, 0, 0, 13.6, 1.1, 0, 0, '#F4E6C4'); for (const s of [-1, 1]) box(K, s * 2.2, 0, 13.8, 1.4, 5.2, 1.6, '#F4E6C4'); box(K, 0, 4.4, 13.8, 5.8, 1.5, 1.7, '#F4E6C4'); }
    lots(K, [-13, -9, -5.4, 5.4, 9, 13], [-12, -7.8, -3.6, 0.6, 4.8, 9, 12.8], (x, z) => Math.hypot(x, z) < 14.9 && !(Math.abs(x) < w / 2 + 3.4 && z < 0), (x, z, i, r) => flat(K, x, z, 3.4, 3.3, 2.2 + r, { wall: ['#EED6A4', '#E2C48E', '#F6E4BC'][i % 3], up: r > 0.5, dome: r < 0.12 ? '#F6E8C6' : null, awn: r > 0.12 && r < 0.32 ? ['#B5432F', '#2F7E8A', '#D8A03C'][i % 3] : null }));
    for (const [x, z, s] of [[-4.4, 1.2, 0.72], [4.6, 0.4, 0.72], [-12.6, 9.2, 0.8], [12.6, 8.8, 0.8], [-21.6, 4, 1.1], [-20.4, 9, 1.0], [21.4, 6, 1.1], [20.2, 11, 0.9], [-19.4, -11, 1]]) tree(K, x, z, s, 'palm');
  }
  /** 也门：一座座五六层的土楼，白色窗边与女墙 */
  function yemen(K, o) {
    ground(K, 23.4, ['#DCC090', '#B8AC70', '#96A05C']);
    ring(K, ngon(10, 17.6, 1.2566), { h: 4.4, t: 2.0, kind: 'mud', gates: [{ i: 0, u: 0.5, w: 7 }], merlon: 'step' });
    for (const s of [-1, 1]) tower(K, s * 3.6, 17, 1.9, 7, 'mud', { n: 8 }); box(K, 0, 4.2, 17, 5.4, 1.8, 2.4, '#E0BE8C', '#FBF3E0'); arch(K, 0, 0, 18.24, 2.8, 4, { frame: '#FBF3E0', door: '#6A3E28' }); lamp(K, 0, 4, 20, { range: 10 });
    streetGlow(K, 0, 6.6, 7, '#DCC090');
    const T = (x, z, w, h, k) => {
      const c = ['#CE9C68', '#C28E5C', '#D8AA78'][k % 3], M = K.M; pier(K, x, z, w, w * 0.92, h, 'mud', { crown: false, bat: 0.25 });
      M.color = H('#FBF3E0'); M.box([x, h + 0.35, z], [w + 0.1, 0.7, w * 0.92 + 0.1], H('#F4E6C8'), 'tfkrl');
      if (K.lv < 2) { const zf = z + w * 0.46, n = Math.floor(h / 2.3); for (let f = 1; f <= n; f++) { const yy = f * 2.3 - 0.5, e = 0.25 * (1 - yy / h) + 0.06; M.quad([x - w / 2, yy - 0.7, zf + e], [x + w / 2, yy - 0.7, zf + e], [x + w / 2, yy - 0.5, zf + e], [x - w / 2, yy - 0.5, zf + e], [0, 0, 1], H('#FBF3E0')); if (!K.lv) for (const s of [-1, 1]) { glow(K, [x + s * w * 0.24 - 0.35, yy, zf + e + 0.02], [x + s * w * 0.24 + 0.35, yy, zf + e + 0.02], [x + s * w * 0.24 + 0.35, yy + 1.0, zf + e + 0.02], [x + s * w * 0.24 - 0.35, yy + 1.0, zf + e + 0.02], [0, 0, 1], '#5A3A26', 0.85); } } }
      void c;
    };
    T(0, -6.4, 6.6, o.cap ? 15 : 13, 0);
    const L = [[-6.4, -8, 4.4, 10], [6.2, -7.4, 4.6, 11], [-11, -4.4, 3.8, 7.6], [11, -3.6, 3.8, 8], [-5.6, -1.6, 3.8, 7.4], [5.4, -0.8, 3.8, 8.4], [-10.6, 2, 3.8, 6.4], [10.6, 2.4, 3.6, 6.4], [-6.6, 6.6, 3.6, 5.4], [6.6, 6.8, 3.6, 5.8], [-3.6, -12.4, 3.8, 8], [3.4, -12.6, 3.6, 7], [-10.4, 8.6, 3.4, 4.6], [10.4, 9, 3.4, 4.4]];
    L.forEach((q, i) => { if (!(K.lv > 1 && i % 2)) T(q[0], q[1], q[2], q[3], i); });
    for (const [x, z, s] of [[-2.8, 11, 0.7], [3, 11.4, 0.7], [-20.8, 5, 1.05], [-21.4, -3, 1], [21, 6, 1.1], [20.6, -4, 0.95], [18.4, 12, 0.9]]) tree(K, x, z, s, 'palm');
  }
  /** 神庙：台基、列柱、山花瓦顶（脊沿 Z）；w × d，正面 +Z */
  function temple(K, x, y, z, w, d, o) {
    o = o || {};
    const M = K.M, st = cx(o.stone || '#F6F0E2'), h = o.col || 5.4, n = o.cols || 6, p = pals()[o.roof === 'sand' ? 'thatch' : o.roof || 'red'], ph = 1.1;
    box(K, x, y, z, w + 1.4, ph * 0.55, d + 1.4, sh(st, 0.92), st); box(K, x, y + ph * 0.55, z, w + 0.5, ph * 0.45, d + 0.5, sh(st, 0.95), sh(st, 1.03));
    const yb = y + ph, cw = w * 0.62, cd = d * 0.66; M.color = sh(st, 0.86); M.box([x, yb + h / 2, z - d * 0.08], [cw, h, cd], null, 'fkrl');
    if (K.lv < 2) glow(K, [x - 1, yb, z - d * 0.08 + cd / 2 + 0.04], [x + 1, yb, z - d * 0.08 + cd / 2 + 0.04], [x + 1, yb + h * 0.7, z - d * 0.08 + cd / 2 + 0.04], [x - 1, yb + h * 0.7, z - d * 0.08 + cd / 2 + 0.04], [0, 0, 1], '#8A5A38');
    M.color = st;
    const cs = K.lv > 1 ? 3 : K.lv ? 4 : 7, pts = []; const nn = K.lv > 1 ? 3 : n; for (let i = 0; i < nn; i++) pts.push([-w / 2 + 0.45 + (w - 0.9) * i / (nn - 1), d / 2 - 0.45]);
    if (K.lv < 2) for (const s of [-1, 1]) for (let i = 1; i < 5; i++) pts.push([s * (w / 2 - 0.45), d / 2 - 0.45 - (d - 0.9) * i / 4]);
    for (const q of pts) M.cylinder([x + q[0], yb, z + q[1]], 0.4, 0.33, h, cs, false, false, false);
    box(K, x, yb + h, z, w + 0.4, 0.95, d + 0.4, st, sh(st, 0.95));
    const W = w / 2 + 0.55, D = d / 2 + 0.6, yr = yb + h + 0.95, r = w * 0.24;
    for (const s of [-1, 1]) M.quadColors([x + s * W, yr, z + D], [x + s * W, yr, z - D], [x, yr + r, z - D], [x, yr + r, z + D], [s, 1, 0], [p.e, p.e, p.t, p.t]);
    for (const s of [-1, 1]) { M.triangleFacing([x - W, yr, z + s * D], [x + W, yr, z + s * D], [x, yr + r, z + s * D], [0, 0, s], sh(st, 1.02)); if (s > 0 && K.lv < 2) M.triangleFacing([x - W * 0.66, yr + 0.22, z + D + 0.05], [x + W * 0.66, yr + 0.22, z + D + 0.05], [x, yr + r * 0.8, z + D + 0.05], [0, 0, 1], cx(o.ped || '#3F6E9A')); }
    if (K.lv < 2) { M.color = cx('#E9B949'); for (const q of [-W, 0, W]) M.cone([x + q, yr + (q ? 0 : r), z + D - 0.1], 0.24, 0.9, 4); }
    lamp(K, x, yb + 1.4, z + d / 2 + 1, { range: 11, intensity: 1.4 });
  }
  function kushan(K, o) {
    const cap = o.cap, sogd = o.region === 'sogd', R = 17.4;
    ground(K, 23.8, ['#DCC496', '#BAB074', '#9AA260']);
    ring(K, square(R), { h: 4.8, t: 2.4, kind: sogd ? 'sand' : 'mud', gates: [{ i: 0, u: 0.5, w: 9 }], merlon: sogd ? 'step' : 'round', mstep: 2.6 });
    for (const [x, z] of [[-R, R], [R, R], [-R, -R], [-R, 0], [R, 0], [0, -R]]) if (sogd) pier(K, x, z, 4.4, 4.4, 6.4, 'sand'); else tower(K, x, z, 2.5, 6, 'mud', { n: 10 });
    pier(K, 0, R + 0.4, 9.6, 5, 6.6, sogd ? 'sand' : 'mud', { bat: 0.3 }); arch(K, 0, 0, R + 0.4 + 2.72, 3.2, 4.8, { kind: 'point', door: '#6E3E28', frame: '#F4E4BE' }); lamp(K, 0, 4, R + 4.4, { range: 11 });
    road(K, 0, 25, 0, 0, 3.8, '#EAD8AC'); streetGlow(K, 0, 8, 7, '#EAD8AC', 0.08);
    if (sogd) {
      // 粟特城堡：收分的高台、波纹墙、敞廊、彩色横饰
      pier(K, 0, -8, 16, 11.6, 3.2, 'sand', { crown: false, bat: 0.9 }); const y = pier(K, 0, -8.4, 11, 8, 6, 'sand', { y: 3.2, bat: 0.5 }); const M = K.M;
      if (K.lv < 2) { M.quad([-5.4, 7.4, -4.22], [5.4, 7.4, -4.22], [5.4, 8.1, -4.3], [-5.4, 8.1, -4.3], [0, 0, 1], H('#2F7E9A')); for (let i = -2; i <= 2; i++) arch(K, i * 2.0, 3.6, -4.1, 1.1, 3, { frame: '#B5432F', door: '#6E4630', leaf: false, kind: 'point' }); }
      dome(K, 0, y, -8.4, 3, { col: '#2F8E9A', drum: 1.2, drumCol: '#F0DAAC', spire: 1.4 }); if (cap) for (const s of [-1, 1]) dome(K, s * 4.2, y, -8.4, 1.3, { col: '#E9B949', spire: 0.8 });
    } else {
      // 大窣堵波（雀离浮图的意思）：方台、白覆钵、金伞盖，四角小塔
      const k = cap ? 1.2 : 1.02; pier(K, 0, -7.6, 14 * k, 12 * k, 1.8, 'stone', { crown: false, bat: 0.2 }); pier(K, 0, -7.6, 10.6 * k, 10 * k, 1.4, 'stone', { y: 1.8, crown: false, bat: 0.1 });
      stupa(K, 0, 3.2, -7.6, 4.1 * k, { band: true, gold: true }); if (K.lv < 2) { for (const sx of [-1, 1]) for (const sz of [-1, 1]) stupa(K, sx * 5.8 * k, 1.8, -7.6 + sz * 4.9 * k, 0.95, { gold: true }); for (let i = 0; i < 4; i++) box(K, 0, 0, -7.6 + 6.1 * k + i * 0.7, 3, 1.8 * (4 - i) / 4.4, 0.75, '#E8DCC2', '#F6EEDC', 'tfrl'); }
    }
    lots(K, [-13.4, -9.4, 9.4, 13.4], [-13, -8.8, -4.6, -0.4, 3.8, 8, 12.4], (x, z) => !(x > 10 && z < -11), (x, z, i, r) => flat(K, x, z, 3.6, 3.4, 2.3 + r * 0.8, { wall: ['#E6CA98', '#D8B684', '#F0DAAE'][i % 3], up: r > 0.5, dome: r > 0.3 && r < 0.45 ? '#F4E8CA' : null, awn: r < 0.2 ? ['#D8772F', '#2F7E8A', '#B5432F'][i % 3] : null }));
    for (const x of [-5.2, 5.2]) for (const z of [4.6, 9.4]) flat(K, x, z, 3.4, 3.2, 2.3, { wall: '#E6CA98', awn: z > 6 ? '#D8772F' : null });
    for (const [x, z, s, q] of [[-7.2, 0.8, 0.75, 'bodhi'], [7.2, 0.6, 0.75, 'bodhi'], [-2.8, 12.6, 0.6, 'poplar'], [2.8, 12.6, 0.6, 'poplar'], [-21.6, 4, 1.0, 'poplar'], [-21.8, 9, 1.05, 'poplar'], [21.4, 7, 1.0, 'fig'], [-20.8, -8, 1, 'fig']]) tree(K, x, z, s, q);
  }

  // ============================================================== 印度 / 南海 --
  /** 层层收分的塔庙（砖 / 石）：n 层台 + 顶瓣；朝 +Z 有门 */
  function shikhara(K, x, y, z, w, n, h, o) {
    o = o || {};
    const M = K.M, c = cx(o.col || '#C46E4C'), c2 = cx(o.trim || '#F0DCB4'); let yy = y, ww = w;
    for (let i = 0; i < n; i++) {
      const hh = h * (i ? 0.62 : 1.15); M.color = sh(c, 1 + 0.03 * i); M.box([x, yy + hh / 2, z], [ww, hh, ww], null, 'fkrl');
      box(K, x, yy + hh, z, ww + 0.55, 0.4, ww + 0.55, c2, sh(c2, 1.05)); yy += hh + 0.4;
      if (!K.lv) for (const s of [-1, 1]) for (const t of [-1, 1]) { M.color = c2; M.cone([x + s * ww * 0.44, yy, z + t * ww * 0.44], 0.34, 0.8, 4); }
      if (K.lv < 2 && i) glow(K, [x - ww * 0.12, yy - hh * 0.95, z + ww / 2 + 0.03], [x + ww * 0.12, yy - hh * 0.95, z + ww / 2 + 0.03], [x + ww * 0.12, yy - 0.55, z + ww / 2 + 0.03], [x - ww * 0.12, yy - 0.55, z + ww / 2 + 0.03], [0, 0, 1], '#7A3E2A');
      ww *= o.k || 0.8;
    }
    if (o.barrel) { const L = ww * 1.3; for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI, b = (i + 1) / 4 * Math.PI, r = ww * 0.42, q = (t, s) => [x + s * L / 2, yy + Math.sin(t) * r * 1.2, z + Math.cos(t) * r]; M.quad(q(a, -1), q(a, 1), q(b, 1), q(b, -1), [0, Math.sin((a + b) / 2), Math.cos((a + b) / 2)], sh('#E9B949', i % 2 ? 1 : 0.92)); } yy += ww * 0.5; }
    else { dome(K, x, yy, z, ww * 0.5, { col: o.top || '#E9B949', k: 0.9, spire: 1.6 }); yy += ww * 0.45 + 1.4; }
    arch(K, x, y, z + w / 2 + 0.02, w * 0.26, h * 0.92, { frame: sh(c2, 1), door: '#6E3422', leaf: false });
    lamp(K, x, y + 1.4, z + w / 2 + 1, { range: 11, intensity: 1.4 });
    return yy;
  }
  /** 筒拱顶长屋（支提 / 印度民居） */
  function vault(K, x, z, w, d, h, o) {
    at(K, x, o.y || 0, z, o.yaw || 0, () => {
      const M = K.M, p = pals()[o.pal || 'thatch'], n = K.lv > 1 ? 3 : 5, r = d / 2 + 0.45, W = w / 2 + 0.45; M.color = cx(o.wall || '#D88A66'); M.box([0, h / 2, 0], [w, h, d], null, 'fkrl');
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI, b = (i + 1) / n * Math.PI, q = (t, s) => [s * W, h + Math.sin(t) * r * 0.95, Math.cos(t) * r]; M.quad(q(a, -1), q(a, 1), q(b, 1), q(b, -1), [0, Math.sin((a + b) / 2) + 0.05, Math.cos((a + b) / 2)], i === 0 || i === n - 1 ? p.e : p.t); for (const s of [-1, 1]) M.triangleFacing([s * (W - 0.1), h, 0], q(a, s * 0.98), q(b, s * 0.98), [s, 0, 0], sh(o.wall || '#D88A66', 0.9)); }
      if (K.lv < 1) { const zf = d / 2 + 0.04; glow(K, [-0.5, 0, zf], [0.5, 0, zf], [0.5, h * 0.8, zf], [-0.5, h * 0.8, zf], [0, 0, 1], '#5A3626', 0.65); }
    });
  }
  function india(K, o) {
    const cap = o.cap, reg = o.region, south = reg === 'south', lanka = reg === 'lanka';
    ground(K, 24.6, [south ? '#D2A67A' : '#D6B486', '#92A85A', '#6E964A']);
    moat(K, 20.2, 22.4, '#4C9E96', '#A0A060'); bridge(K, 0, 21.2, 4, 4.8, '#D8C09A');
    const R = 16.8; ring(K, square(R), { h: 4.6, t: 2.2, kind: 'redbrick', gates: [{ i: 0, u: 0.5, w: 9 }], merlon: 'round', mstep: 2.3 });
    for (const [x, z] of [[-R, R], [R, R], [-R, -R], [-R, 0], [R, 0]]) { tower(K, x, z, 2.2, 5.6, 'redbrick', { n: 9 }); if (K.lv < 2) dome(K, x, 5.6, z, 1.6, { col: '#F0DCB4', k: 0.8, spire: 0.8 }); }
    const g = pier(K, 0, R + 0.2, 9.4, 4.6, 6, 'redbrick', { crown: false, bat: 0.2 }); arch(K, 0, 0, R + 2.7, 3, 4.4, { frame: '#F4E2BC', door: '#6E3422' }); vault(K, 0, R + 0.2, 7.4, 3, 1.4, { y: g, wall: '#F0DCB4', pal: 'thatch' }); lamp(K, 0, 4, R + 4, { range: 11 });
    road(K, 0, 19, 0, 0, 3.8, '#E8CCA0'); streetGlow(K, 0, 7.6, 7, '#E8CCA0', 0.08);
    if (lanka) { pier(K, 0, -6.6, 15.6, 14, 1.6, 'white', { crown: false, bat: 0.15 }); stupa(K, 0, 1.6, -6.6, 5.6, { band: true }); }
    else if (south) { box(K, 0, 0, -7, 14.6, 1.2, 12.6, '#D8B088', '#EED4AA'); shikhara(K, 0, 1.2, -8.6, 7.6, cap ? 5 : 4, 3.4, { col: '#D08A62', trim: '#F6E4BE', barrel: true, k: 0.79 }); if (cap || o.tier) shikhara(K, 0, 1.2, -1.2, 3.8, 3, 1.9, { col: '#D08A62', trim: '#F6E4BE', barrel: true }); pool(K, -10.6, 7.4, 5.4, 5, { bank: '#E8CCA0' }); }
    else { pier(K, 0, -7.4, 13, 11.4, 1.6, 'redbrick', { crown: false, bat: 0.1 }); if (cap) { shikhara(K, 0, 1.6, -7.8, 7.4, 4, 3.4, { col: '#C8704E', k: 0.76 }); for (const s of [-1, 1]) stupa(K, s * 4.9, 1.6, -4, 1.3, { gold: true }); } else stupa(K, 0, 1.6, -7.4, 4.5, { band: true, gold: true }); torana(K, 0, -0.6, 1); }
    lots(K, [-12.8, -8.8, 8.8, 12.8], [-12.4, -8.2, -4, 0.2, 4.4, 8.6, 12.2], (x, z) => !(x > 10 && z < -11) && !(south && x < -7 && z > 3 && z < 10.4), (x, z, i, r) => (r > 0.45 ? vault(K, x, z, 3.8, 2.9, 2.1, { wall: ['#DC9268', '#EBCB98', '#C97C56'][i % 3], pal: r > 0.75 ? 'thatch' : 'brick', yaw: i % 2 ? 90 : 0 }) : flat(K, x, z, 3.5, 3.3, 2.4, { wall: ['#EBCB98', '#DC9268'][i % 2], up: r > 0.2, awn: r < 0.14 ? '#D8772F' : null })));
    for (const [x, z, s, q] of [[-5, 4.6, 0.7, 'bodhi'], [5, 4.8, 0.7, 'bodhi'], [-4.8, 10.8, 0.65, south ? 'palm' : 'bodhi'], [4.8, 10.8, 0.65, 'palm'], [14.4, -8, 0.7, 'palm'], [-14.6, -5.4, 0.75, 'palm'], [7.4, -13.8, 0.8, 'palm'], [-7.2, -13.8, 0.8, 'palm']]) tree(K, x, z, s, q);
  }
  function torana(K, x, z, s) { const M = K.M, c = H('#E8CCA0'); if (K.lv > 1) return; M.color = c; for (const q of [-1, 1]) M.box([x + q * 1.5 * s, 1.9 * s, z], [0.44, 3.8 * s, 0.44], null, 'tfkrl'); for (let i = 0; i < 3; i++) M.box([x, (2.7 + i * 0.7) * s, z], [(4.2 + i * 0.3) * s, 0.28, 0.4], sh(c, 1.1), 'tfkrl'); }
  function seasia(K, o) {
    const pyu = o.region === 'pyu', cap = o.cap;
    ground(K, 24.4, ['#C8B07C', '#7E9E50', '#5A8A44']);
    moat(K, 19.4, 22, '#3F968E', '#8A9A56'); bridge(K, 0, 20.8, 3, 5, '#A07A50');
    if (pyu) { ring(K, ngon(14, 17.4, 1.3464), { h: 3.6, t: 1.8, kind: 'redbrick', gates: [{ i: 0, u: 0.5, w: 5.4 }], merlon: 'round' }); for (const s of [-1, 1]) stupa(K, s * 3.5, 0, 17, 1.1, { white: '#F4E2BC', bell: true, gold: true }); } else palisade(K, ngon(20, 17.2, 0.157), 2.6, '#8A6A44', [4]);
    streetGlow(K, 0, 5, 7, '#C8B07C');
    if (pyu) { K.M.push().translate(0, 0, -6.4); K.M.lathe([[7.4, 0], [7.2, 0.8], [6.2, 0.8], [6, 1.6], [5, 1.6]], K.lv > 1 ? 8 : 16, false, false, true, [cx('#B26040'), cx('#D88A66'), cx('#C46E4C'), cx('#D88A66'), cx('#E09A74')]); K.M.pop(); stupa(K, 0, 1.6, -6.4, 3.6, { white: '#E9B949', bell: true, gold: true }); for (const s of [-1, 1]) stupa(K, s * 9, 0, -7.4, 1.5, { white: '#F4E2BC', bell: true, gold: true }); }
    else { box(K, 0, 0, -7, 13.4, 1.2, 11.6, '#A85C3E', '#C88A62'); box(K, 0, 1.2, -7, 10.4, 1.1, 9, '#B8684A', '#D89A70'); shikhara(K, 0, 2.3, -7.4, 6, cap ? 5 : 4, 3, { col: '#BE6A48', trim: '#E8C08C', k: 0.8, top: '#E9B949' }); if (cap || o.tier) for (const s of [-1, 1]) shikhara(K, s * 5.8, 1.2, -4.2, 2.6, 3, 1.7, { col: '#BE6A48', trim: '#E8C08C' }); }
    const S = [[-12.4, -8, 90], [-13, -1.6, 90], [-10.6, 4.8, 60], [-5.8, 9.2, 20], [5.8, 9.4, -20], [10.8, 4.8, -60], [13, -1.8, 90], [11.4, -9, 90], [-4.4, 14, 0], [-7.8, 0.6, 0], [7.8, 0.8, 0]];
    S.forEach((q, i) => { if (!(K.lv > 1 && i % 2)) stilt(K, q[0], q[1], 4.4, 2.9, 1.5, 1.8, { yaw: q[2], pal: i % 3 ? 'palm' : 'thatch', wall: i % 2 ? '#B98A58' : '#A87848', post: '#6E4E34', rise: 3.0, saddle: 1.1, ext: 1.1 }); });
    pool(K, 0, 2.6, 5.4, 3, { bank: '#D8BC8A' });
    for (const [x, z, s] of [[-9, -12.4, 0.95], [8.4, -13, 0.95], [-14.6, -5, 0.85], [14.4, 2.6, 0.85], [3, 12.8, 0.8], [-8.6, 8, 0.75], [-14, 9, 0.8], [13.6, 8.6, 0.8]]) tree(K, x, z, s, 'palm'); tree(K, -3.6, -13.8, 0.9, 'bodhi'); tree(K, 4, -14, 0.9, 'bodhi');
  }
  function village(K, o) {
    const nan = o.region === 'nanman';
    ground(K, 22.4, ['#BCA878', '#7C9C50', '#588846'], { wob: 0.08 });
    palisade(K, ngon(18, 16.4, 0.174), 2.8, nan ? '#7E6A40' : '#A89050', [4]);
    disc(K, 0, 2, 7, 6, '#CDB684', 0.05, 14); streetGlow(K, 0, 3, 6.5, '#CDB684', 0.08);
    stilt(K, 0, -7.4, 11, 6, 2.2, 2.8, { pal: nan ? 'thatchDark' : 'palm', wall: nan ? '#8E5E3A' : '#C09A60', post: '#5E4630', rise: 5.4, saddle: 1.8, ext: 1.8, chigi: nan ? '#C8963A' : null });
    if (nan) { K.M.color = H('#3E8A74'); for (const s of [-1, 1]) { K.M.cylinder([s * 2.6, 0, 1], 0.95, 0.8, 1.2, 10, false, false, true); } }
    fire(K, 0, 3.6, 1.1);
    [[-11.6, -5, 70], [-12, 1.8, 90], [-9.4, 8, 40], [-3.8, 11.8, 10], [4, 11.6, -10], [9.6, 7.8, -40], [12, 1.6, 90], [11, -5.6, 70], [-6, 5, 30], [6.4, 4.6, -30]].forEach((q, i) => { if (!(K.lv > 1 && i % 2)) stilt(K, q[0], q[1], 4, 2.8, 1.5, 1.7, { yaw: q[2], pal: i % 3 === 0 ? 'thatch' : nan ? 'thatchDark' : 'palm', wall: i % 2 ? '#B08450' : '#9A6E42', post: '#5E4630', rise: 2.7, saddle: 0.8 }); });
    watch(K, -7.6, -12.6, 6.4, 'palm'); for (const [x, z, s, q] of [[7.6, -12.8, 1, 'bodhi'], [11.4, -9.6, 0.85, 'palm'], [-13.4, -9, 0.85, 'palm'], [-20, 4, 1.1, 'bodhi'], [-19, -7, 1.1, 'palm'], [19.6, 6, 1.1, 'palm'], [17.8, 11, 1, 'bodhi'], [0.6, 7.6, 0.6, 'palm']]) tree(K, x, z, s, nan && q === 'palm' ? 'huai' : q);
  }

  // ============================================================== 罗马 --
  function medLots(K, xs, zs, keep, pal) { lots(K, xs, zs, keep, (x, z, i, r) => { const w = ['#FBF1DC', '#F2DDB8', '#EFC9A0', '#F8E8CC'][i % 4], h = 2.4 + (r > 0.6 ? 1.6 : r * 0.6); hut(K, x, z, 3.3, 2.7, h, { pal: pal || (r > 0.25 ? 'red' : 'redDark'), wall: w, yaw: i % 2 ? 90 : 0, kind: r > 0.5 ? 'hip' : 'gable', rise: 1.1, flat: true, ridge: 0.22, over: 0.4 }); }); }
  function colosseum(K, x, z, rx, rz, h) {
    const M = K.M, n = K.lv > 1 ? 10 : 22, st = cx('#EBDDBE'), E = (i, k, y) => { const a = i / n * TAU; return [x + Math.cos(a) * rx * k, y, z + Math.sin(a) * rz * k]; }, tiers = K.lv > 1 ? 1 : 3;
    for (let i = 0; i < n; i++) {
      const a = (i + 0.5) / n * TAU, out = [Math.cos(a) / rx, 0, Math.sin(a) / rz], cut = i > n * 0.62 && i < n * 0.86 ? 0.7 : 1, H1 = h * cut;
      for (let t = 0; t < tiers; t++) { const y0 = H1 * t / tiers, y1 = H1 * (t + 1) / tiers; M.quadColors(E(i, 1, y0), E(i + 1, 1, y0), E(i + 1, 1, y1), E(i, 1, y1), out, [sh(st, 0.88 + t * 0.04), sh(st, 0.88 + t * 0.04), sh(st, 0.97 + t * 0.03), sh(st, 0.97 + t * 0.03)]); if (!K.lv) glow(K, E(i + 0.28, 1.006, y0 + 0.3), E(i + 0.72, 1.006, y0 + 0.3), E(i + 0.72, 1.006, y1 - 0.45), E(i + 0.28, 1.006, y1 - 0.45), out, '#7A5C44', 0.55); }
      M.quad(E(i, 1, H1), E(i + 1, 1, H1), E(i + 1, 0.9, H1), E(i, 0.9, H1), [0, 1, 0], sh(st, 1.08));
      M.quadColors(E(i, 0.9, H1), E(i + 1, 0.9, H1), E(i + 1, 0.5, h * 0.2), E(i, 0.5, h * 0.2), [-out[0], 0.004, -out[2]], [sh(st, 1), sh(st, 1), sh(st, i % 2 ? 0.86 : 0.78), sh(st, i % 2 ? 0.86 : 0.78)]);
    }
    M.push().translate(x, h * 0.2, z); M.scale(1, 1, rz / rx); M.lathe([[rx * 0.5, 0], [0, 0.01]], n, false, false, false, [cx('#E8CC92'), cx('#F2DCA8')]); M.pop();
    lamp(K, x, h * 0.6, z, { range: 13, intensity: 1.8 });
  }
  function pharos(K, x, z) {
    const M = K.M; pier(K, x, z, 6.4, 6.4, 2, 'white', { crown: false }); pier(K, x, z, 4.4, 4.4, 9, 'white', { y: 2, bat: 0.3 }); M.push().translate(x, 11, z); M.lathe([[1.7, 0], [1.5, 5]], 8, false, false, true, [cx('#EFE6D2'), cx('#FBF6EA')]); M.pop(); cyl(K, x, 16, z, 1.0, 0.9, 2.4, 10, '#EFE6D2', '#FBF6EA', true);
    M.emission = 0.85; M.color = H('#FFB040'); M.cone([x, 18.4, z], 0.8, 1.9, 6); M.emission = 0; lamp(K, x, 19.4, z, { color: '#FFB050', range: 20, intensity: 3, haloSize: 3, nightOnly: false });
  }
  function roman(K, o) {
    const reg = o.region, cap = o.cap, big = o.tier >= 1, key = o.city && o.city.key, R = 17.4;
    if (reg === 'castrum') return castrum(K, o);
    if (reg === 'egypt') return egypt(K, o);
    ground(K, 23.8, ['#DCCFAE', '#A4A866', '#829650']);
    ring(K, square(R), { h: 4.8, t: 2.2, kind: 'stone', gates: [{ i: 0, u: 0.5, w: 9 }] });
    for (const [x, z] of [[-R, R], [R, R], [-R, -R], [-R, 0], [R, 0], [0, -R]]) tower(K, x, z, 2.3, 6.2, 'stone', { cone: 'red', n: 10, ch: 1.4 });
    for (const s of [-1, 1]) tower(K, s * 4.2, R + 0.4, 2.2, 7.4, 'stone', { cone: 'red', n: 10, ch: 1.4 }); box(K, 0, 0, R + 0.4, 6.4, 6.4, 3, '#E2D6BC', '#F0E6D0'); for (const s of [-1, 1]) arch(K, s * 1.35, 0, R + 1.94, 1.9, 3.7, { frame: '#FBF6EA', door: '#7E3424' }); lamp(K, 0, 4, R + 4, { range: 11 });
    road(K, 0, 25, 0, -1, 3.8, '#EFE4C8'); road(K, -R, 2, R, 2, 2.6, '#EAdEC0'.toUpperCase()); streetGlow(K, 0, 8, 7, '#EFE4C8', 0.08);
    const roma = key === 'roma', alex = key === 'alexandria', byz = key === 'byzantium';
    if (roma || (cap && !alex && !byz)) { colosseum(K, -5.4, -7.4, 7.6, 6.2, 6.6); temple(K, 8.6, 0.4, -8, 6.6, 8.8, { col: 4.6, cols: 6 }); }
    else if (byz) { box(K, 0, 0, -7.4, 15, 1.4, 12, '#E2D6BC', '#F2EAD6'); body(K, 0, 1.4, -7.4, 11, 9, 4.6, { wall: '#F0C8A0', win: '#6A4A3A', sides: true, bays: 5 }); for (const s of [-1, 1]) dome(K, s * 4.2, 6, -7.4, 2.4, { col: '#8FA6A8', k: 0.7 }); dome(K, 0, 6, -7.4, 4.2, { col: '#A8BCBA', drum: 1.4, drumCol: '#F6E0C0', k: 0.78, spire: 1.6 }); }
    else { box(K, 0, 0, -7.4, 14, 0.8, 13, '#E2D6BC', '#F6F0E2'); temple(K, 0, 0.8, -7.8, 8.4, 10.4, { col: 5.2, cols: 6 }); if (big && K.lv < 2) for (const s of [-1, 1]) { K.M.color = H('#FBF6EA'); for (let i = 0; i < 5; i++) K.M.cylinder([s * 6.4, 0.8, -12.6 + i * 2.6], 0.28, 0.24, 3, 6, false, false, false); box(K, s * 6.4, 3.8, -7.4, 1.1, 0.5, 12, '#FBF6EA', '#EC9468'); } }
    if (alex) pharos(K, 12.6, -9.4);
    medLots(K, [-13.4, -9.3, -5.2, 5.2, 9.3, 13.4], [-13.4, -9.4, -5.4, -1.2, 5.4, 9.4, 13.2], (x, z) => !(Math.abs(x) < 9.4 && z < 0) && !(roma || cap ? z < -1 && x > -14.6 && !(x > 12) : false) && !(alex && x > 8 && z < -5) && !(x > 10 && z < -12) && !(roma && x > 4 && z < -2));
    for (const [x, z, s, q] of [[-2.9, 11.6, 0.62, 'cypress'], [2.9, 11.6, 0.62, 'cypress'], [-2.9, 6, 0.62, 'cypress'], [2.9, 6, 0.62, 'cypress'], [-7.4, -14.6, 0.7, 'cypress'], [7.4, -14.6, 0.7, 'cypress'], [-21.6, 5, 1, 'olive'], [-21.2, 9.6, 0.95, 'olive'], [21.6, 8, 1.1, 'cypress'], [22, 3.6, 1, 'cypress'], [-21.6, -8, 1.05, 'cypress']]) tree(K, x, z, s, q);
  }
  /** 边境军城：四方的营垒，营房成排，司令部居中，木望楼 */
  function castrum(K, o) {
    const R = 16.8; ground(K, 23.6, ['#C8BA94', '#8CA058', '#6A8E4C']);
    ring(K, square(R), { h: 4.4, t: 2, kind: 'grey', gates: [{ i: 0, u: 0.5, w: 9 }, { i: 1, u: 0.5, w: 5 }, { i: 3, u: 0.5, w: 5 }] });
    for (const [x, z] of [[-R, R], [R, R], [-R, -R]]) { const y = pier(K, x, z, 4.4, 4.4, 6.4, 'grey', { crown: false }); roof(K, x, y, z, 4.4, 4.4, { pal: 'redDark', kind: 'pyr', rise: 2.4, over: 0.6, flat: true }); }
    for (const s of [-1, 1]) { const y = pier(K, s * 4.2, R + 0.4, 3.8, 4, 6.8, 'grey', { crown: false }); roof(K, s * 4.2, y, R + 0.4, 3.8, 4, { pal: 'redDark', kind: 'pyr', rise: 2.2, over: 0.5, flat: true }); } box(K, 0, 0, R + 0.4, 5, 5.8, 3, '#B4B0A2', '#C8C4B6'); arch(K, 0, 0, R + 1.94, 2.8, 4, { frame: '#E2DCCA', door: '#6A3224' }); lamp(K, 0, 4, R + 4, { range: 11 });
    road(K, 0, 25, 0, -3, 3.4, '#DCD0AE'); road(K, -R, 0, R, 0, 3, '#DCD0AE'); streetGlow(K, 0, 5, 7, '#DCD0AE', 0.08);
    // 司令部：四合院 + 中庭
    for (const [x, z, w, d] of [[0, -11.4, 9.6, 3.4], [-4.6, -7, 2.8, 6.4], [4.6, -7, 2.8, 6.4]]) hut(K, x, z, Math.max(w, d), Math.min(w, d), 3, { pal: 'red', wall: '#F2E2C2', yaw: w > d ? 0 : 90, rise: 1.6, flat: true }); flag(K, 0, 0, -6, 6, '#B5322A', 2); lamp(K, 0, 3, -5, { range: 10 });
    // 营房
    for (const x of [-13, -9, 9, 13]) for (const z of [-11.4, -5.6, 5.4, 11.4]) { if (x > 10 && z < 0) continue; hut(K, x, z, 4.5, 2.3, 2.1, { pal: x < -10 || x > 10 ? 'redDark' : 'red', wall: '#EAD8B4', yaw: 90, rise: 1.2, flat: true, over: 0.45 }); }
    for (const x of [-4.4, 4.4]) hut(K, x, 11.4, 3.8, 2.4, 2.3, { pal: 'red', wall: '#F2E2C2', yaw: 90, rise: 1.4, flat: true });
    watch(K, 12.6, -5, 7.4, 'wood'); for (const s of [-1, 1]) flag(K, s * 4.2, 9, R + 0.6, 2.6, '#B5322A', 1.5);
    // 城外的市镇与林子
    for (const [x, z, y] of [[-8, 21.4, 0], [8.4, 21.2, 0], [-20.8, 4, 90], [-20.8, -3, 90]]) hut(K, x, z, 3.8, 2.8, 2.1, { pal: 'thatchDark', wall: '#E2CFA6', yaw: y });
    for (const [x, z, s, q] of [[21, 7, 1.15, 'pine'], [22, 1, 1.2, 'pine'], [-20.6, -11, 1.2, 'oak'], [-20.6, 11.4, 1.1, 'oak'], [20, 12, 1, 'oak']]) tree(K, x, z, s, q);
  }
  /** 塔门（pylon）：两座收分的高墙夹门，彩色浮雕带与旗杆 */
  function pylon(K, x, y, z, w, h, c) {
    const M = K.M, col = cx(c || '#E2C48E'); for (const s of [-1, 1]) { const a = w * 0.42, X = x + s * w * 0.3; for (const [n, q] of [[[0, 0.1, 1], 1], [[0, 0.1, -1], -1]]) M.quadColors([X - a / 2 - 0.3, y, z + q * 1.5], [X + a / 2 + 0.3, y, z + q * 1.5], [X + a / 2, y + h, z + q * 0.95], [X - a / 2, y + h, z + q * 0.95], n, [sh(col, 0.86), sh(col, 0.86), sh(col, 1.05), sh(col, 1.05)]); for (const q of [-1, 1]) M.quad([X + q * (a / 2 + 0.3), y, z + 1.5], [X + q * (a / 2 + 0.3), y, z - 1.5], [X + q * a / 2, y + h, z - 0.95], [X + q * a / 2, y + h, z + 0.95], [q, 0.1, 0], sh(col, 0.92)); box(K, X, y + h, z, a + 0.7, 0.6, 2.6, sh(col, 1.05), sh(col, 1.12));
      if (K.lv < 2) for (let i = 0; i < 3; i++) { const yy = y + h * (0.24 + i * 0.24), e = lerp(1.5, 0.95, (yy - y) / h) + 0.05; M.quad([X - a * 0.4, yy, z + e], [X + a * 0.4, yy, z + e], [X + a * 0.4, yy + h * 0.13, z + e - 0.05], [X - a * 0.4, yy + h * 0.13, z + e - 0.05], [0, 0, 1], cx(['#B5532F', '#2F7E8A', '#C8963A'][i])); } flag(K, X, y + h * 0.5, z + 1.6, h * 0.75, s < 0 ? '#B5432F' : '#2F6E9A', 1.4); }
    box(K, x, y + h * 0.56, z, w * 0.22, h * 0.12, 1.8, sh(col, 1.08)); glow(K, [x - w * 0.09, y, z + 0.4], [x + w * 0.09, y, z + 0.4], [x + w * 0.09, y + h * 0.56, z + 0.4], [x - w * 0.09, y + h * 0.56, z + 0.4], [0, 0, 1], '#5A3A28', 0.6); lamp(K, x, y + 2, z + 2.4, { range: 11, intensity: 1.4 });
  }
  function obelisk(K, x, y, z, h) { const M = K.M; box(K, x, y, z, 1.7, 0.7, 1.7, '#D8BC8E'); M.push().translate(x, y + 0.7, z).rotate(0, 45, 0); M.lathe([[0.75, 0], [0.5, h]], 4, false, false, false, [cx('#D09A74'), cx('#E2B088')]); M.color = H('#E9B949'); M.cone([0, h, 0], 0.52, 0.9, 4); M.pop(); }
  function egypt(K, o) {
    ground(K, 23.8, ['#E8CE98', '#C8B67A', '#9CA860']);
    disc(K, -15, 9, 6, 7, '#7FA24E', -0.02, 12);
    ring(K, square(17), { h: 4.6, t: 2.4, kind: 'sand', gates: [{ i: 0, u: 0.5, w: 10 }], merlon: 'round', mstep: 2.6 });
    pylon(K, 0, 0, 17.4, 15, 8.4, '#EACB90'); for (const [x, z] of [[-17, 17], [17, 17], [-17, -17]]) pier(K, x, z, 4.6, 4.6, 6, 'sand');
    road(K, 0, 25, 0, -2, 3.6, '#F4E2B6'); streetGlow(K, 0, 8.6, 7, '#F4E2B6', 0.08);
    for (const s of [-1, 1]) { obelisk(K, s * 3.4, 0, 9.2, 6.6); if (!K.lv) for (let i = 0; i < 3; i++) { box(K, s * 2.6, 0, 1.2 + i * 2.2, 0.9, 0.8, 1.5, '#D8B27C', '#EACB90'); box(K, s * 2.6, 0.7, 1.9 + i * 2.2, 0.55, 0.8, 0.55, '#D8B27C'); } }
    pylon(K, 0, 0, -2.6, 12.4, 6.8, '#EACB90'); box(K, 0, 0, -9.4, 10.6, 5, 11, '#E2C48E', '#F2DCAC');
    if (K.lv < 2) { K.M.color = H('#F0DCAE'); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) K.M.cylinder([s * 6.4, 0, -5.4 - i * 2.8], 0.5, 0.44, 4.4, 7, false, false, false); for (const s of [-1, 1]) box(K, s * 6.4, 4.4, -9.6, 1.5, 0.6, 10.4, '#EACB90', '#C8603C'); }
    box(K, 0, 5, -10.8, 6, 1.6, 7, '#EACB90', '#F6E4BC');
    lots(K, [-13, -9.4, 9.4, 13], [-12.6, -8.4, -4.2, 0.2, 4.4, 8.6, 12.4], (x, z) => !(x > 10 && z < -11), (x, z, i, r) => flat(K, x, z, 3.3, 3.4, 2.2 + r, { wall: ['#F2D8A4', '#E6C48C', '#FBEAC8'][i % 3], up: r > 0.5, awn: r < 0.3 ? ['#2F7E8A', '#B5432F'][i % 2] : null }));
    for (const x of [-5.6, 5.6]) flat(K, x, 12, 3.2, 3.2, 2.2, { wall: '#F2D8A4', awn: '#2F7E8A' });
    for (const [x, z, s] of [[-6.2, 5, 0.7], [6.2, 5, 0.7], [-21, 6, 1], [-20.4, 11, 1.05], [-22, 1, 0.95], [21.4, 9, 1], [21, -3, 1], [7, -14.8, 0.8], [-7, -14.8, 0.8]]) tree(K, x, z, s, 'palm');
  }
  function greek(K, o) {
    ground(K, 23.6, ['#DCD4BC', '#A6AC6E', '#869A58'], { wob: 0.07 });
    ring(K, [[-17, 17], [17, 17], [18, -4], [9, -16.6], [-12, -16.6], [-18.4, -4]], { h: 4.6, t: 2, kind: 'white', gates: [{ i: 0, u: 0.5, w: 8 }] });
    for (const [x, z] of [[-17, 17], [17, 17], [18, -4], [-12, -16.6], [-18.4, -4]]) pier(K, x, z, 4, 4, 6.4, 'white'); for (const s of [-1, 1]) pier(K, s * 3.6, 17.4, 3.4, 3.8, 6.8, 'white'); arch(K, 0, 0, 18.1, 3, 4, { frame: '#FFFBF0', door: '#3F6E9A' }); box(K, 0, 4.2, 17.2, 4, 1.4, 2, '#F0E9DA', '#FBF6EA'); lamp(K, 0, 4, 20, { range: 10 });
    pier(K, 0, -8, 17, 12, 3.4, 'white', { crown: false, bat: 0.7 }); temple(K, 0, 3.4, -8.4, 8, 9, { col: 4.8, cols: 6, ped: '#B5432F' }); if (K.lv < 2) for (let i = 0; i < 4; i++) box(K, 0, 0, -8 + 6.5 + i * 0.75, 4, 3.4 * (4 - i) / 4.6, 0.8, '#F0E9DA', '#FBF6EA', 'tfrl');
    streetGlow(K, 0, 6, 7, '#DCD4BC'); medLots(K, [-13, -9, -5, 5, 9, 13], [1.8, 6, 10.2, 13.6], () => true); hut(K, -13, -4, 3.7, 3, 2.6, { pal: 'red', wall: '#FBF6EA', flat: true }); hut(K, 12.6, -3.6, 3.7, 3, 2.6, { pal: 'red', wall: '#FBF6EA', flat: true });
    for (const [x, z, s, q] of [[-10.8, -12.8, 0.8, 'cypress'], [9.6, -11, 0.8, 'cypress'], [-2.6, 12, 0.6, 'olive'], [2.6, 8, 0.6, 'olive'], [-21.4, 6, 1, 'olive'], [21.6, 6, 1.1, 'cypress'], [21.6, 11, 1, 'cypress']]) tree(K, x, z, s, q);
  }

  // ============================================================== 北方与非洲 --
  function hillfort(K, o) {
    const ger = o.region === 'german', cap = o.cap;
    ground(K, 23.6, ['#A8AA68', '#7E9C50', '#5E8846'], { wob: 0.07 });
    // 两圈土垒 + 木栅
    const M = K.M, n = K.lv > 1 ? 10 : 22; const bank = (r, h, w) => { for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU; if (Math.abs((a + b) / 2 - TAU / 4) < 0.24) continue; const p = (t, q, y) => [Math.cos(t) * q, y, Math.sin(t) * q]; const g1 = cx('#7E9C50'), g2 = cx('#A2B262'); M.quadColors(p(a, r + w, 0), p(b, r + w, 0), p(b, r, h), p(a, r, h), [Math.cos(a), 0.8, Math.sin(a)], [g1, g1, g2, g2]); M.quadColors(p(a, r, h), p(b, r, h), p(b, r - w, 0), p(a, r - w, 0), [-Math.cos(a), 0.8, -Math.sin(a)], [g2, g2, g1, g1]); } };
    bank(20, 1.5, 2.2); bank(16, 2.0, 2.4);
    K.M.push().translate(0, 1.8, 0); palisade(K, ngon(20, 16, 0.157), 2.3, '#8A6A44', [4]); K.M.pop();
    for (const s of [-1, 1]) watch(K, s * 3.8, 16, 6, ger ? 'thatchDark' : 'thatch'); road(K, 0, 25, 0, 2, 3.2, '#C2AE7E'); streetGlow(K, 0, 4.4, 6, '#C2AE7E', 0.08);
    if (ger) { longHall(K, 0, -6.4, cap ? 16 : 14, 6.4, 3, '#8E6A42', 'thatchDark', true); for (const [x, z, y, l] of [[-10.4, 1.6, 90, 8], [10.4, 1.4, 90, 8], [-5.4, 9.4, 20, 7], [6, 9.6, -20, 7], [0, -12.8, 0, 7]]) longHall(K, x, z, l, 3.6, 1.9, '#A07C50', 'thatchDark', false, y); }
    else { roundH(K, 0, -5.6, cap ? 6.4 : 5.6, 2.4, { h2: 6.6, wall: '#C2A87C' }); K.M.color = H('#B5432F'); for (const [x, z, r] of [[-10, -7, 2.8], [10, -5.4, 2.8], [-11.4, 0.6, 2.5], [11.2, 1.8, 2.6], [-8.8, 7, 2.6], [8.6, 7.8, 2.6], [-3.8, 10.6, 2.2], [4, 11, 2.2], [-4.4, -12.4, 2.3], [4.6, -12.4, 2.2]]) roundH(K, x, z, r, 1.5, { wall: '#D8C49A' }); if (!K.lv) for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.4; box(K, Math.cos(a) * 3.2, 0, 4.4 + Math.sin(a) * 2.8, 0.7, 2.1, 0.5, '#A8A498', '#C8C4B6'); } }
    fire(K, 0, 4.4, 1); for (const s of [-1, 1]) flag(K, s * 2.4, 0, 12.6, 5, s < 0 ? '#2F6E4A' : '#B5432F', 1.7);
    for (const [x, z, s, q] of [[-12.4, -11, 1, ger ? 'pine' : 'oak'], [-21.6, 4, 1.25, 'oak'], [-20.6, -9, 1.3, ger ? 'pine' : 'oak'], [21.6, 6, 1.3, ger ? 'pine' : 'oak'], [20, 12, 1.1, 'pine'], [-18.4, 13, 1.1, 'pine']]) tree(K, x, z, s, q);
  }
  function longHall(K, x, z, w, d, h, wall, pal, horns, yaw) {
    at(K, x, 0, z, yaw || 0, () => {
      const M = K.M, p = pals()[pal]; M.color = cx(wall); M.box([0, h / 2, 0], [w, h, d], null, 'fkrl'); if (!K.lv) { M.color = sh(wall, 0.7); for (let i = 0; i <= 5; i++) M.box([-w / 2 + w * i / 5, h / 2, d / 2 + 0.08], [0.3, h, 0.2], null, 'fkrl'); } if (K.lv < 2) glow(K, [-0.9, 0, d / 2 + 0.2], [0.9, 0, d / 2 + 0.2], [0.9, h * 0.85, d / 2 + 0.2], [-0.9, h * 0.85, d / 2 + 0.2], [0, 0, 1], '#5A3626');
      roof(K, 0, h - 0.4, 0, w, d, { pal: p, kind: 'gable', rise: d * 0.82, over: 1.1, gable: sh(wall, 0.9), ridge: 0.5, fascia: false }); if (horns && K.lv < 2) { M.color = H('#C8963A'); for (const s of [-1, 1]) for (const f of [-1, 1]) M.beam([s * (w / 2 + 1), h + d * 0.6, -f * 0.9], [s * (w / 2 + 1.1), h + d * 0.82 + 1.8, f * 1.0], 0.28, 0.28, [1, 0, 0]); }
    }); lamp(K, x, 2, z + d / 2 + 1.4, { range: 10 });
  }
  function camp(K, o) {
    ground(K, 22.6, ['#C0B27C', '#A6AC64', '#88A054'], { wob: 0.07 });
    const B = ['#B5432F', '#2E6AA0', '#4E7E52', '#C8963A'], tent = (x, z, r, h, c, s) => { K.M.push().translate(x, 0, z); const n = K.lv > 1 ? 6 : 12, cols = [cx(c), cx(s)]; if (K.lv > 1) K.M.lathe([[r, 0], [0, h]], n, false, false, false, [cx(c), cx(s)]); else for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU, C0 = cols[i % 2], p = (t, q, y) => [Math.cos(t) * q, y, Math.sin(t) * q]; K.M.quad(p(a, r, 0), p(b, r, 0), p(b, r * 0.42, h * 0.52), p(a, r * 0.42, h * 0.52), [Math.cos((a + b) / 2), 0.7, Math.sin((a + b) / 2)], C0); K.M.triangleFacing(p(a, r * 0.42, h * 0.52), p(b, r * 0.42, h * 0.52), [0, h, 0], [Math.cos((a + b) / 2), 0.5, Math.sin((a + b) / 2)], P.shade(C0, 1.08)); } K.M.pop(); if (K.lv < 1) flag(K, x, h - 0.4, z, 1.9, s, 1.1); lamp(K, x, 1.4, z + r + 0.4, { range: 8 }); };
    disc(K, 0, 2, 7, 6, '#D0C08E', 0.05, 14); streetGlow(K, 0, 3.4, 6.5, '#D0C08E', 0.08);
    tent(0, -5.4, 5.6, 7.6, '#F4E8CC', '#B5432F'); [[-9, -6.4], [9, -4.6], [-9.6, 1.6], [9.8, 2.6], [-6.6, 8.4], [6.4, 8.6]].forEach((q, i) => tent(q[0], q[1], 2.9, 4, '#EFE2C4', B[i % 4]));
    const m = K.lv > 1 ? 0 : 16; for (let i = 0; i < m; i++) { const a = i / m * TAU + 0.2; if (Math.abs(a - TAU / 4) < 0.3) continue; const x = Math.cos(a) * 16.6, z = Math.sin(a) * 16.6; if (x > 10 && z < -10) continue; wagon(K, x, z, 90 - a / D2R, i % 3 ? '#EFE2C4' : '#D8B88A'); }
    fire(K, 0, 4, 1.1); horse(K, 3.6, 12.4, 30, '#7A5236'); horse(K, -4, 13, 150, '#C8A880'); horse(K, 12.4, 8.6, 80, '#4E3A2C');
  }
  function aksum(K, o) {
    ground(K, 23.2, ['#C8B48A', '#98A25E', '#76904E'], { wob: 0.07 });
    ring(K, ngon(12, 17.6, 1.309), { h: 3, t: 1.8, kind: 'dry', gates: [{ i: 0, u: 0.5, w: 6 }], merlon: false }); for (const s of [-1, 1]) pier(K, s * 3.2, 17, 2.6, 3, 4.6, 'dry', { crown: false }); box(K, 0, 3.6, 17, 4.4, 0.8, 1.6, '#7A5236', '#9A7048'); lamp(K, 0, 3, 19.4, { range: 10 }); streetGlow(K, 0, 6.4, 7, '#C8B48A');
    // 石砌宫殿：退台、角塔、木梁端（“猴头”）
    box(K, 1, 0, -6.4, 15, 1.4, 11, '#9A8E78', '#C8BA9E'); box(K, 1, 1.4, -6.4, 11.6, 4.4, 7.8, '#BEB29A', '#D8CCB2'); for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(K, 1 + sx * 5.6, 1.4, -6.4 + sz * 3.7, 2.8, 6, 2.8, '#C8BCA2', '#E2D6BC'); box(K, 1, 5.8, -6.4, 7, 3.2, 5, '#C8BCA2', '#E2D6BC');
    if (!K.lv) { K.M.color = H('#7A5236'); for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) K.M.box([1 - 3.4 + i * 1.36, 2.4 + r * 1.3, -2.4], [0.34, 0.34, 0.4], null, 'tfkrl'); } arch(K, 1, 1.4, -2.46, 1.8, 3.2, { frame: '#7A5236', door: '#5A3626' }); lamp(K, 1, 3, -1, { range: 11 });
    // 巨型石碑
    const st = (x, z, h) => { const M = K.M; box(K, x, 0, z, 2.6, 0.6, 2.2, '#8E887C'); M.push().translate(x, 0.6, z); M.scale(1, 1, 0.62); M.rotate(0, 45, 0); M.lathe([[1.15, 0], [0.8, h]], 4, false, false, false, [cx('#A29C90'), cx('#C2BCAE')]); M.lathe([[0.8, h], [0.62, h + 0.7], [0, h + 1.1]], 4, false, false, false, [cx('#C2BCAE'), cx('#D2CCBE'), cx('#D2CCBE')]); M.pop(); if (!K.lv) for (let i = 1; i < h / 2; i++) { const e = lerp(1.15, 0.8, i * 2 / h) * 0.7071 * 0.62; glow(K, [x - 0.3, 0.6 + i * 2, z + e + 0.05], [x + 0.3, 0.6 + i * 2, z + e + 0.05], [x + 0.3, 1.5 + i * 2, z + e + 0.04], [x - 0.3, 1.5 + i * 2, z + e + 0.04], [0, 0, 1], '#6E685C', 0.3); } };
    st(-11, -7.6, 15); st(-8, -11.4, 11); st(-12.6, -2.4, 8.4); if (o.cap) st(-7.8, -4, 6.4);
    [[-9.4, 4, 2.4], [-5, 9.4, 2.3], [0.6, 11.6, 2.2], [5.8, 9.6, 2.4], [10.6, 5, 2.4], [12.6, -1, 2.2], [5.4, 3.4, 2.1], [-11.6, 9, 2.1]].forEach((q, i) => { if (!(K.lv > 1 && i % 2)) roundH(K, q[0], q[1], q[2], 1.6, { wall: '#C2B498', pal: i % 3 ? 'thatch' : 'thatchDark' }); });
    for (const [x, z, s, q] of [[-3.4, 3.6, 0.8, 'olive'], [9.6, -11.8, 0.9, 'bodhi'], [-21, 5, 1.1, 'olive'], [21, 7, 1.1, 'bodhi'], [20.6, -5, 1, 'olive']]) tree(K, x, z, s, q);
  }
  function kush(K, o) {
    ground(K, 23.8, ['#E2B67C', '#CCA46C', '#B0985E']);
    ring(K, square(17), { h: 4.2, t: 2.2, kind: 'red', gates: [{ i: 0, u: 0.5, w: 9 }], merlon: 'round', mstep: 2.6 }); for (const [x, z] of [[-17, 17], [17, 17], [-17, -17]]) tower(K, x, z, 2.4, 5.6, 'red', { n: 9 });
    pylon(K, 0, 0, 17.2, 13, 7.2, '#D8A06A'); road(K, 0, 25, 0, -2, 3.4, '#EFCB92'); streetGlow(K, 0, 7, 7, '#EFCB92', 0.08);
    // 陡峭的金字塔，前有小塔门
    const pyr = (x, z, w, h) => { const M = K.M, c = cx('#C88454'); M.push().translate(x, 0, z).rotate(0, 45, 0); const r = w * 0.7071, m = K.lv > 1 ? 1 : 5; for (let i = 0; i < m; i++) M.lathe([[r * (1 - i / m), h * i / m], [r * (1 - (i + 0.86) / m), h * (i + 1) / m]], 4, false, false, false, [sh(c, 0.92 + 0.03 * i), sh(c, 1.02 + 0.03 * i)]); M.pop(); if (K.lv < 2) { M.color = H('#F6E4BC'); M.push().translate(x, h * 0.82, z).rotate(0, 45, 0); M.lathe([[r * 0.24, 0], [0, h * 0.26]], 4, false, false, false, [cx('#F6E4BC'), cx('#FFF6DC')]); M.pop(); box(K, x, 0, z + w * 0.62, w * 0.36, w * 0.4, w * 0.3, '#D8A06A', '#EFC48E'); } };
    pyr(-6.4, -8.6, 7, 11.6); pyr(1.6, -9.6, 6, 10); pyr(8, -8, 5, 8.2); pyr(-11.8, -3.4, 4.2, 6.6); pyr(3.6, -4, 3.8, 6); if (o.cap) pyr(-2.2, -3, 3.6, 5.6);
    lots(K, [-13, -9, -5, 5, 9, 13], [2, 6.2, 10.4, 13.4], () => true, (x, z, i, r) => (r > 0.35 ? flat(K, x, z, 3.4, 3.2, 2.2 + r * 0.6, { wall: ['#DCA270', '#CC8E5E', '#EBBE8A'][i % 3], up: r > 0.7, awn: r < 0.45 ? '#2F7E8A' : null }) : roundH(K, x, z, 2.0, 1.5, { wall: '#D49A68' })));
    for (const [x, z, s] of [[-2.6, 5, 0.7], [2.8, 5, 0.7], [-21.4, 7, 1.05], [-20.6, 12, 1], [21.4, 4, 1.05], [21, 10, 1], [12.6, -4, 0.8]]) tree(K, x, z, s, 'palm');
  }
  function moor(K, o) {
    ground(K, 23.4, ['#D8B88A', '#A8A868', '#84964E'], { wob: 0.08 });
    ring(K, ngon(9, 17, 1.2217), { h: 4.4, t: 2, kind: 'red', gates: [{ i: 0, u: 0.5, w: 7 }], merlon: 'step' }); for (const s of [-1, 1]) pier(K, s * 3.5, 16.2, 3, 3.6, 6.6, 'red'); box(K, 0, 4.2, 16.2, 4.2, 1.7, 2.4, '#CE8A5C', '#E2A878'); arch(K, 0, 0, 17.44, 2.8, 4, { frame: '#F4DCB0', door: '#6A3A24', kind: 'point' }); lamp(K, 0, 4, 19.4, { range: 10 }); streetGlow(K, 0, 6, 7, '#D8B88A');
    // 卡斯巴：四座收分的角塔、几何纹
    const kas = (x, z, w, h) => { box(K, x, 0, z, w, h * 0.72, w, '#CE8A5C', '#E2A878'); for (const sx of [-1, 1]) for (const sz of [-1, 1]) { pier(K, x + sx * w * 0.46, z + sz * w * 0.46, w * 0.24, w * 0.24, h, 'red', { crown: false, bat: 0.35 }); if (!K.lv) for (const a of [-1, 1]) box(K, x + sx * w * 0.46 + a * w * 0.09, h, z + sz * w * 0.46, 0.5, 0.8, w * 0.22, '#D8926A'); } if (K.lv < 2) { const M = K.M, zf = z + w / 2 + 0.05; for (let i = 0; i < 5; i++) M.quad([x - w * 0.28 + i * w * 0.14 - 0.3, h * 0.5, zf], [x - w * 0.28 + i * w * 0.14, h * 0.5 + 0.55, zf], [x - w * 0.28 + i * w * 0.14 + 0.3, h * 0.5, zf], [x - w * 0.28 + i * w * 0.14, h * 0.5 - 0.55, zf], [0, 0, 1], H('#F4DCB0')); } arch(K, x, 0, z + w / 2 + 0.02, w * 0.2, h * 0.36, { frame: '#F4DCB0', door: '#6A3A24', kind: 'point' }); lamp(K, x, 2, z + w / 2 + 1.4, { range: 11 }); };
    kas(0, -6.8, 10.4, o.cap ? 11 : 9.6); kas(-10.6, -3, 5.2, 6.8);
    lots(K, [-11.4, -7.2, -3, 4.4, 8.6, 12.4], [-8.4, 1.6, 5.8, 10, 13.4], (x, z) => Math.hypot(x, z) < 14.4 && !(z < 0 && x < 7), (x, z, i, r) => flat(K, x, z, 3.5, 3.3, 2.3 + r * 0.9, { wall: ['#D8986A', '#CC8A5C', '#E8B486'][i % 3], up: r > 0.5, awn: r < 0.25 ? '#2F7E8A' : null }));
    for (const [x, z, s, q] of [[2.4, 2.6, 0.7, 'palm'], [-13.4, 5, 0.75, 'palm'], [-21, 5, 1, 'olive'], [-20.6, -6, 1.1, 'cedar'], [21, 6, 1.1, 'palm'], [20.4, -5, 1.1, 'cedar'], [19, 11, 1, 'olive']]) tree(K, x, z, s, q);
  }

  // ============================================================== 选型 --
  const REG = { han: {}, roman: {}, persia: {}, arab: {}, kushan: {}, india: {}, seasia: {} };
  const put = (c, r, s) => s.split(' ').forEach(k => { REG[c][k] = r; });
  put('han', 'jn', 'shouchun guangling lujiang jianye wu kuaiji jiangxia changsha yuzhang wuling jiangling'); put('han', 'shu', 'hanzhong zitong chengdu jiangzhou yongan jianning'); put('han', 'ln', 'lingling guiyang panyu cangwu hepu jiaozhi jiuzhen rinan'); put('han', 'xl', 'tianshui wuwei dunhuang'); put('han', 'ne', 'beiping xiangping xuantu lelang ningcheng');
  put('roman', 'castrum', 'colonia londinium eboracum carnuntum sirmium mogontiacum aquincum viminacium apulum novae lugdunum'); put('roman', 'egypt', 'thebes berenice');
  put('persia', 'caucasus', 'artaxata mtskheta kabalaka derbent'); put('persia', 'fars', 'istakhr darabgerd susa'); put('arab', 'yemen', 'marib zafar shabwa'); put('arab', 'palmyra', 'palmyra bostra emesa damascus petra dura hegra');
  put('kushan', 'sogd', 'kangju dayuan samarkand bactra'); put('india', 'south', 'amaravati uraiyur puhar kanchi madurai muziris'); put('india', 'lanka', 'anuradhapura mahagama'); put('seasia', 'pyu', 'halin beikthano srikshetra');
  const UNIQUE = new Set(['alexandria', 'byzantium', 'roma']);
  /** 模型键后面接地区（culture-art 的 modelKey 调用）：'han' + 建业 → 'han:jn'；独一份的城带城名 */
  function regionKey(m, city) {
    const k = city && city.key; if (!k || m.indexOf(':') >= 0 || !REG[m]) return m;
    if (UNIQUE.has(k)) return m + ':@' + k;
    return REG[m][k] ? m + ':' + REG[m][k] : m;
  }
  const city = { han, korea, wa, steppe, tarim, persia, arab, kushan, india, seasia, village, roman, greek, hillfort, camp, aksum, kush, moor };

  // ============================================================== 村舍 --
  const STYLE = { han: 'han', korea: 'korea', wa: 'wa', yi: 'stilt', nanman: 'stiltd', seasia: 'stilt', steppe: 'yurt', tarim: 'flat', kushan: 'flat', persia: 'domed', arab: 'flats', roman: 'med', sarmatian: 'tent', celt: 'round', german: 'long', india: 'vault', africa: 'tukul', moor: 'flatr' };
  function houseStyle(culture, key) { const r = REG[culture] && key && REG[culture][key]; if (culture === 'han' && r) return 'han' + r; if (r === 'castrum') return 'castrum'; if (r === 'egypt') return 'flats'; if (r === 'yemen') return 'towerh'; if (r === 'caucasus') return 'castrum'; return STYLE[culture] || STYLE[SG.cultureBase ? SG.cultureBase(culture) : 'han'] || 'han'; }
  // 每种屋型两个变体（主屋、配屋）；单位：米（宽约 5–6），map-view 按 HOUSE_K 缩放
  const HOUSES = {
    han: [K => { hut(K, 0, 0, 5.4, 3.6, 2.6, { pal: 'slate', rise: 2.2, lift: 0.5 }); hut(K, 3.6, 2.6, 2.6, 2.2, 1.9, { pal: 'thatch', wall: '#E2CC9E', yaw: 90 }); }, K => hut(K, 0, 0, 4.8, 3.4, 2.2, { pal: 'thatch', wall: '#E6D2A8', rise: 2.4, over: 0.9 })],
    hanjn: [K => { hut(K, 0, 0, 5.2, 3.6, 3, { pal: 'black', wall: '#FBF7EE', horse: true }); hut(K, 0.4, 3.6, 3.6, 2.4, 2, { pal: 'black', wall: '#F6F0E2' }); }, K => hut(K, 0, 0, 4.6, 3.2, 2.4, { pal: 'black', wall: '#FBF7EE' })],
    hanshu: [K => { stilt(K, 0, 0, 5.6, 3.4, 1.0, 2.2, { pal: 'green', wall: '#C99A66', post: '#6E4A30', rise: 2.4, ext: 0.4 }); }, K => hut(K, 0, 0, 4.8, 3.4, 2.4, { pal: 'wood', wall: '#D8B482', rise: 2.0 })],
    hanln: [K => hut(K, 0, 0, 5.4, 3.6, 2.4, { pal: 'green', wall: '#F0D8A8', rise: 2.2, lift: 0.6 }), K => hut(K, 0, 0, 4.6, 3.4, 2.1, { pal: 'palm', wall: '#D8B07A', rise: 2.6, over: 1.0 })],
    hanxl: [K => { flat(K, 0, 0, 5, 4, 2.6, { wall: '#E2C08C', up: true }); flat(K, 3.8, 1.2, 2.6, 2.6, 1.9, { wall: '#D6B07A' }); }, K => hut(K, 0, 0, 4.8, 3.4, 2.3, { pal: 'grey', wall: '#E2C08C', rise: 1.6 })],
    hanne: [K => hut(K, 0, 0, 5.4, 3.6, 2.4, { pal: 'grey', rise: 2.3 }), K => hut(K, 0, 0, 4.8, 3.4, 2.1, { pal: 'thatchDark', wall: '#D8C6A2', rise: 2.5, over: 0.9 })],
    korea: [K => { hut(K, 0, 0, 5.6, 3.4, 2.1, { pal: 'thatch', wall: '#EADCBC', kind: 'hip', rise: 2.0, over: 1.0 }); hut(K, -3, 3, 3.2, 2.4, 1.8, { pal: 'thatchDark', wall: '#E0CCA0', kind: 'hip', yaw: 90 }); }, K => hut(K, 0, 0, 5, 3.4, 2.4, { pal: 'grey', kind: 'hip', rise: 2.0, lift: 0.6 })],
    wa: [K => roundH(K, 0, 0, 2.7, 1.1, { h2: 3.3, wall: '#9A7448' }), K => stilt(K, 0, 0, 4.4, 3, 1.6, 1.8, { pal: 'thatch', wall: '#A87C4E', rise: 2.9 })],
    stilt: [K => stilt(K, 0, 0, 5, 3.2, 1.7, 1.9, { pal: 'palm', wall: '#B98A58', rise: 3.2, saddle: 1.2, ext: 1.2 }), K => stilt(K, 0, 0, 4, 2.8, 1.3, 1.6, { pal: 'thatch', wall: '#A87848', rise: 2.6, saddle: 0.8 })],
    stiltd: [K => stilt(K, 0, 0, 5, 3.2, 1.7, 1.9, { pal: 'thatchDark', wall: '#8E5E3A', rise: 3.2, saddle: 1.0 }), K => stilt(K, 0, 0, 4, 2.8, 1.3, 1.6, { pal: 'thatchDark', wall: '#A07040', rise: 2.6 })],
    yurt: [K => yurt(K, 0, 0, 2.7, { band: '#B5432F' }), K => yurt(K, 0, 0, 2.3, { band: '#2E6AA0', felt: '#EADDBE' })],
    tent: [K => yurt(K, 0, 0, 2.5, { band: '#C8963A' }), K => wagon(K, 0, 0, 0)],
    flat: [K => { flat(K, 0, 0, 5, 4, 2.6, { wall: '#E8CA98', up: true, awn: '#B5432F' }); flat(K, 3.7, 1.4, 2.5, 2.5, 1.9, { wall: '#DDBB86' }); }, K => flat(K, 0, 0, 4.4, 3.8, 2.3, { wall: '#F0DAB0', awn: '#2F7E8A' })],
    flats: [K => { flat(K, 0, 0, 4.8, 4, 2.8, { wall: '#F2DCAE', up: true }); flat(K, -3.6, 1.2, 2.5, 2.6, 1.9, { wall: '#E6C896', awn: '#2F7E8A' }); }, K => flat(K, 0, 0, 4.2, 3.8, 2.4, { wall: '#FBEAC8', dome: '#FBF3DE' })],
    flatr: [K => { flat(K, 0, 0, 5, 4, 2.7, { wall: '#D8986A', up: true }); }, K => flat(K, 0, 0, 4.2, 3.6, 2.2, { wall: '#E8B486', awn: '#2F7E8A' })],
    domed: [K => { flat(K, 0, 0, 4.4, 4.2, 2.6, { wall: '#E6C896', dome: '#EED6A6' }); flat(K, 3.7, 0.8, 2.8, 2.8, 2, { wall: '#DAB984' }); }, K => flat(K, 0, 0, 4, 4, 2.4, { wall: '#F0D8AC', dome: '#3FA6A0' })],
    towerh: [K => { pier(K, 0, 0, 3.4, 3.2, 6.6, 'mud', { crown: false, bat: 0.2 }); box(K, 0, 6.6, 0, 3.6, 0.6, 3.4, '#FBF3E0'); if (K.lv < 2) for (const y of [2, 4.2]) glow(K, [-0.9, y, 1.72], [-0.2, y, 1.72], [-0.2, y + 1, 1.72], [-0.9, y + 1, 1.72], [0, 0, 1], '#5A3A26'); }, K => flat(K, 0, 0, 4, 3.6, 2.4, { wall: '#E0BE8C' })],
    med: [K => { hut(K, 0, 0, 5.2, 3.8, 2.9, { pal: 'red', wall: '#FBF1DC', rise: 1.5, flat: true, over: 0.5 }); hut(K, 3.4, 1.4, 2.6, 2.4, 2, { pal: 'redDark', wall: '#F2DDB8', yaw: 90, rise: 1.0, flat: true, over: 0.4 }); }, K => hut(K, 0, 0, 4.4, 3.4, 2.4, { pal: 'red', wall: '#F2D2A8', rise: 1.3, flat: true, kind: 'hip' })],
    castrum: [K => hut(K, 0, 0, 5.2, 3.6, 2.4, { pal: 'redDark', wall: '#EADBBA', rise: 2.2, flat: true }), K => hut(K, 0, 0, 4.6, 3.2, 2, { pal: 'thatchDark', wall: '#DCC89C', rise: 2.3 })],
    round: [K => roundH(K, 0, 0, 2.8, 1.6, { wall: '#D8C49A', h2: 3.4 }), K => roundH(K, 0, 0, 2.2, 1.4, { wall: '#C8B284', h2: 2.8, pal: 'thatchDark' })],
    tukul: [K => roundH(K, 0, 0, 2.6, 1.9, { wall: '#D09A68', h2: 2.8 }), K => flat(K, 0, 0, 4, 3.6, 2.3, { wall: '#DCA270' })],
    long: [K => longHall(K, 0, 0, 7, 3.6, 1.9, '#A07C50', 'thatchDark', false), K => longHall(K, 0, 0, 5, 3.2, 1.8, '#8E6A42', 'thatch', false)],
    vault: [K => vault(K, 0, 0, 5, 3.4, 2.2, { wall: '#DC9268', pal: 'thatch' }), K => flat(K, 0, 0, 4.2, 3.6, 2.3, { wall: '#EBCB98', awn: '#D8772F' })],
  };
  const HOUSE_K = 0.078, _house = new Map();   // 米 → 地图单位
  function ready() { if (LP) return true; if (!SG.LP || !SG.LP.MeshBuilder || !SG.LP.MeshBuilder.prototype.leafCard) return false; LP = SG.LP; P = LP.Paint; H = P.hex; return true; }
  function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return (s & 0xffffff) / 16777216; }; }
  /** 村舍几何体（地图单位，缓存共用，勿释放）：style = HOUSES 的键，variant 0 / 1，far = 远景 */
  function house(style, variant, far) {
    if (!ready()) return null;
    const list = HOUSES[style] || HOUSES.han, v = (variant | 0) % list.length, key = style + '|' + v + '|' + (far ? 1 : 0);
    let g = _house.get(key);
    if (g) return g;
    const M = new LP.MeshBuilder(31 + v), Mp = new LP.MeshBuilder(5);
    M.jitter = 0.05; M.jitterAll = true; M.aoStrength = 0.28; M.aoHeight = 2.2; M.scale(HOUSE_K); Mp.scale(HOUSE_K);
    M.aoHeight = 2.2 * HOUSE_K;
    list[v]({ M, Mp, lamps: [], r: rng(77 + v * 13), lv: far ? 2 : 0, seed: 1 });
    g = M.toGeometry(); g.userData.sharedGeometry = true;
    _house.set(key, g);
    return g;
  }

  SG.RegionModels = { ready, city, regionKey, house, houseStyle, houseStyles: Object.keys(HOUSES), HOUSE_K, regions: REG };
})();
