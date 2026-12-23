'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 画中的天下
     战略地图平时是一幅画（四季各一幅），按一下「立体」，同一幅画原地立起来成为三维的山河；再按一下又躺回画里。
     做法：画是从固定的角度（俯角 52°、正北朝上、平行投影）画的。镜头退到极远、视角收到极窄时，三维场景与画逐点重合，
     地面、水、城、树都按「画家看它的位置」从画里取色，所以两种视图之间没有任何跳变。

     SG.PaintMap.put(key, value)        art/map/*.js 用它交图（file:// 下 WebGL 只能用内嵌的图）
     SG.PaintMap.prepare(region, month) → Promise<bool>   下载、解码（地图构建前后都可；false = 用不了，照旧显示三维地图）
     SG.PaintMap.attach(map)            接到构建好的 MapView 上
     SG.PaintMap.update(dt, game)       每帧（game.js，在 rig.update 之前）
     SG.PaintMap.active                 地图显示着、画已就绪
     SG.PaintMap.m                      0 = 画，1 = 三维；go(to3d, instant)、toggle()、onMode(fn)
     SG.PaintMap.select(id) hover(id)   城的光晕    owners(state) 自己的城沿轮廓有金光    pics(ids) 城的小像
     SG.PaintMap.pose(rig)              → { pitch, yaw, inv }：镜头（camera.js）
   画稿与摆放数据：art/map/cn0-3.js（春夏秋冬）、base.js（水与树的遮罩、每棵树的位置、行旅与树的图）、towns0/1.js（各地城池，平日 / 雪）；
   世界地图：art/world/w0-3.js（总图）、t季-块.js（12 × 5 块细画，走到哪里取到哪里）、base.js（遮罩的蓝色 = 冬天有雪的地方）
   ========================================================================== */
(function () {
  const SG = window.SG, M = SG.M;
  const P0 = 52 * Math.PI / 180, SP = Math.sin(P0), CP = Math.cos(P0), CT = CP / SP;
  // 每张地图的画：x0…x1 = 东西，zc / h = 画面的中线与高（画家眼里的单位），many = 行旅云鸟的多少，tree = 树的位置怎样还原；
  // 世界很大，近看的细节切成 12 × 5 张小画，走到哪里取到哪里（其余地方用总图）
  const REG = {
    china: { key: 'cn', dir: 'art/map/', x0: -19, x1: 131, zc: 50, w: 150, h: 100, px: 5120, ratio: 3413 / 5120, lean: 3072, many: 1, town: 1.42, min: 33, max3: 120, tree: [400, -20, -20], atlas: ['trees', 'trees-w', 2] },
    world: { key: 'w', dir: 'art/world/', x0: -300, x1: 216, zc: 35, w: 516, h: 215, px: 4096, ratio: 1707 / 4096, lean: 3072, many: 4.6, town: 1.3, min: 36, max3: 150, tree: [120, -305, -110], atlas: ['wtrees', 'wtrees-w', 4], tiles: [12, 5] },
  };
  for (const k in REG) { const e = REG[k]; e.z0 = e.zc - e.h / 2 / SP; e.z1 = e.zc + e.h / 2 / SP; e.cx = (e.x0 + e.x1) / 2; }
  let SHEET = REG.china;
  const LIFE = {"foot0":[6,6,204,220],"foot1":[218,6,204,220],"junk":[430,6,236,202],"cloud5":[674,6,420,191],"cloud2":[1102,6,420,187],"cloud1":[1530,6,420,182],"horse0":[6,234,236,168],"horse1":[250,234,236,168],"rider0":[494,234,190,155],"rider1":[692,234,190,155],"cloud4":[890,234,420,147],"boat":[1318,234,190,145],"cloud3":[1516,234,420,141],"flock0":[6,410,236,134],"flock1":[250,410,236,134],"ship":[494,410,190,127],"fisher":[692,410,190,114],"cloud0":[890,410,420,110],"van0":[1318,410,236,109],"van1":[1562,410,236,109],"cart0":[1806,410,190,104],"net":[6,552,190,97],"raft":[204,552,190,92],"plow0":[402,552,190,79],"plow1":[600,552,190,79]};
  const _tp = new THREE.Vector3(), _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sp = new THREE.Sphere();
  const mix = (a, b, t) => a + (b - a) * t, clamp = M.clamp;
  const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  const ease = v => (v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2);
  const store = {}, wait = {}, files = {};
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, rr = (a, b) => a + rnd() * (b - a);

  // ---------------------------------------------------------------- 取图 --
  function put(k, v) { store[k] = v; if (wait[k]) { for (const f of wait[k]) f(v); delete wait[k]; } }
  function file(name, dir) {
    let p = (dir || 'art/map/') + name;
    p = (SG.BUNDLE && SG.BUNDLE[p]) || p;                                // 有的发布方式限制文件数：几块并成一份（SG.BUNDLE = { 原路径: 合并后的路径 }）
    if (!files[p]) files[p] = new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = p + '.js'; s.async = true;
      s.onload = () => { s.remove(); ok(true); }; s.onerror = () => { s.remove(); delete files[p]; no(new Error(p)); };
      document.head.appendChild(s);
    });
    return files[p];
  }
  const bytes = b64 => { const s = atob(b64), a = new Uint8Array(s.length); for (let i = 0; i < a.length; i++) a[i] = s.charCodeAt(i); return a; };
  async function picture(key, o) {
    o = o || {};
    const d = store[key], i = d.indexOf(',');
    const blob = new Blob([bytes(d.slice(i + 1))], { type: d.slice(5, d.indexOf(';')) });
    const io = { premultiplyAlpha: o.alpha ? 'premultiply' : 'none', colorSpaceConversion: 'none' };
    if (o.width) { io.resizeWidth = o.width; io.resizeHeight = Math.round(o.width * o.ratio); io.resizeQuality = 'high'; }
    const bm = await createImageBitmap(blob, io);
    const t = new THREE.Texture(bm);
    t.flipY = false; t.premultiplyAlpha = false; t.generateMipmaps = o.mip !== false;
    t.minFilter = o.mip === false ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = Math.min(o.aniso || 1, SG.Gfx.renderer.capabilities.getMaxAnisotropy());
    t.needsUpdate = true;
    SG.Gfx.renderer.initTexture(t);
    if (o.mip !== false && bm.close) bm.close();
    return t;
  }
  const lean = () => SG.isTouch || (navigator.deviceMemory && navigator.deviceMemory <= 4) || SG.Gfx.renderer.capabilities.maxTextureSize < 5120;
  const sheets = {};
  function sheet(q, R) {
    R = R || SHEET; const k = R.key + q;
    return sheets[k] || (sheets[k] = file(k, R.dir).then(() => picture(k, { width: lean() ? R.lean : 0, ratio: R.ratio, aniso: 4 })).then(t => { delete store[k]; delete files[R.dir + k]; return t; }).catch(e => { delete sheets[k]; throw e; }));
  }
  const drop = keep => { for (const k of Object.keys(sheets)) if (!keep(k)) { sheets[k].then(t => t.dispose(), () => {}); delete sheets[k]; } };
  const seasonOf = m => Math.floor(((m || 1) - 1) / 3) & 3;

  // ---------------------------------------------------------------- 着色 --
  const blank = new THREE.DataTexture(new Uint8Array([90, 120, 70, 255]), 1, 1); blank.needsUpdate = true;
  const U = {
    pmQ: { value: blank }, pmQ2: { value: blank }, pmM: { value: blank }, pmMix: { value: 0 }, pmK: { value: 1 }, pmT: { value: 0 }, pmWin: { value: 0 },
    pmR: { value: new THREE.Vector4(SHEET.x0, SHEET.zc, 1 / SHEET.w, SP / SHEET.h) }, pmTint: { value: new THREE.Vector3(1, 1, 1) },
    pmSel: { value: new THREE.Vector4(0, 0, 3, 0) }, pmMist: { value: new THREE.Vector3(0.6, 0.7, 0.7) }, pmEye: { value: new THREE.Vector3() }, pmFog: { value: new THREE.Vector3(1e5, 2e5, 0) }, pmNit: { value: 0 },
    pmD: { value: null }, pmI: { value: blank }, pmO: { value: new THREE.Vector3(0, 12, 5) }, pmSw: { value: 0 },
  };
  const none = U.pmD.value = new THREE.DataArrayTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, 1); none.needsUpdate = true;
  const PARS = `
uniform sampler2D pmQ, pmQ2, pmM;
uniform vec4 pmR, pmSel;
uniform vec3 pmTint, pmMist, pmEye, pmFog;
uniform float pmMix, pmK, pmT, pmWin, pmNit, pmSw;
uniform sampler2DArray pmD; uniform sampler2D pmI; uniform vec3 pmO;
float pmH1( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float pmNs( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( pmH1( i ), pmH1( i + vec2( 1.0, 0.0 ) ), f.x ), mix( pmH1( i + vec2( 0.0, 1.0 ) ), pmH1( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
// 一个点在画家眼里落在哪里（地图坐标，已抹平高度）→ 画上的 uv
vec2 pmG( vec3 p ) { return vec2( p.x, - p.z + ( p.y - 1.0 ) * ${CT.toFixed(6)} ); }
vec2 pmU( vec2 g ) { return vec2( ( g.x - pmR.x ) * pmR.z, 0.5 - ( g.y - pmR.y ) * pmR.w ); }
vec3 pmAt( vec2 u, float b ) {
  vec3 c = texture2D( pmQ, u, b ).rgb, d = c; if ( pmMix > 0.0 ) d = texture2D( pmQ2, u, b ).rgb;
  if ( pmO.x > 0.0 && b < 0.5 ) {
    // 近看：总图上叠细画（每块小画四边各多两像素，接缝看不出来）
    vec2 t = clamp( u, 0.0, 0.99999 ) * pmO.yz, px = t * 1024.0; float k = 1.0 - smoothstep( 1.3, 2.4, sqrt( length( dFdx( px ) ) * length( dFdy( px ) ) ) );
    if ( k > 0.0 ) {
      vec4 ix = floor( texelFetch( pmI, ivec2( floor( t ) ), 0 ) * 255.0 + 0.5 ); vec2 q = ( fract( t ) * 1024.0 + 2.0 ) / 1028.0;
      if ( ix.x > 0.5 ) c = mix( c, textureLod( pmD, vec3( q, ix.x - 1.0 ), 0.0 ).rgb, k * ix.y / 255.0 );
      if ( pmMix > 0.0 && ix.z > 0.5 ) d = mix( d, textureLod( pmD, vec3( q, ix.z - 1.0 ), 0.0 ).rgb, k * ix.w / 255.0 );
    }
  }
  return pmMix > 0.0 ? mix( c, d, pmMix ) : c;
}
// 冬天这里有没有雪（世界地图只有北方下雪：遮罩的蓝色）
float pmWn( vec2 g ) { return pmWin <= 0.0 ? 0.0 : pmSw > 0.0 ? pmWin * texture2D( pmM, clamp( pmU( g ), 0.0, 1.0 ) ).b : pmWin; }
vec3 pmSea( vec3 c, vec2 g, float w ) {
  if ( w <= 0.01 ) return c;
  float a = pmNs( g * vec2( 1.6, 3.6 ) + pmT * vec2( 0.35, 0.12 ) ), b = pmNs( g * vec2( 2.7, 6.0 ) - pmT * vec2( 0.28, 0.2 ) );
  c *= 1.0 + w * ( a - 0.5 ) * 0.12;
  float e = pmNs( g * vec2( 4.7, 10.0 ) + pmT * vec2( 0.5, 0.35 ) + b * 2.0 ), f = pmNs( g * vec2( 8.0, 15.0 ) - pmT * vec2( 0.4, 0.6 ) + a * 2.0 );
  c *= 1.0 + w * ( e * f - 0.25 ) * 0.36;
  return c + w * ( smoothstep( 0.72, 1.0, a * 0.55 + b * 0.55 ) * 0.22 + smoothstep( 0.64, 0.88, e * 0.5 + f * 0.5 ) * 0.16 ) * vec3( 0.60, 0.62, 0.52 );
}
// 云影慢慢移过大地
vec3 pmDrift( vec3 c, vec2 g ) { float q = pmNs( g * 0.055 + vec2( pmT * 0.03, pmT * 0.012 ) ) * 0.65 + pmNs( g * 0.13 + vec2( pmT * 0.045, 0.0 ) ) * 0.35; return c * mix( 0.86, 1.04, smoothstep( 0.28, 0.6, q ) ); }
// 选中一座城时四周稍暗
vec3 pmDim( vec3 c, vec2 g ) { return c * ( 1.0 - 0.26 * pmSel.w * smoothstep( pmSel.z, pmSel.z + 13.0, distance( g, pmSel.xy ) ) ); }
// 夜里城中灯火：一团一团暖光
vec3 pmLamp( vec3 c, vec2 uv, vec3 t ) {
  if ( pmNit <= 0.01 ) return c * t;
  vec2 q = uv * vec2( 120.0, 96.0 ); float n = pmNs( q ), l = dot( c, vec3( 0.3, 0.55, 0.15 ) ), k = smoothstep( 0.52, 0.86, n ) * ( 0.9 + 0.1 * sin( pmT * 3.0 + floor( n * 9.0 ) ) );
  vec3 w = c * vec3( 1.22, 0.92, 0.58 ) + vec3( 0.34, 0.19, 0.06 ) * k * smoothstep( 0.18, 0.5, l );
  return mix( c * t, w, pmNit * ( 0.16 + 0.72 * k ) );
}
vec3 pmFar( vec3 c, vec3 w ) { return mix( c, pmMist, clamp( ( distance( w, pmEye ) - pmFog.x ) / ( pmFog.y - pmFog.x ), 0.0, 1.0 ) * pmFog.z ); }
`;
  const shader = (vs, fs, o, extra) => new THREE.ShaderMaterial(Object.assign({ uniforms: Object.assign({}, U, extra || {}), vertexShader: vs, fragmentShader: PARS + fs, fog: false, lights: false, toneMapped: false }, o));

  // 画面本身：一张平铺在 y = 1 的大画
  function flatMaterial() {
    const m = shader('varying vec2 vG; void main() { vG = vec2( position.x, - position.z ); gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }', `
varying vec2 vG;
void main() {
  vec2 u = pmU( vG ); vec3 c = pmAt( u, -0.35 );
  float fw = length( fwidth( vG ) ), near = 1.0 - smoothstep( 0.018, 0.034, fw );
  if ( near > 0.0 ) c *= 1.0 + near * ( ( pmNs( vG * 34.0 ) - 0.5 ) * 0.10 + ( pmNs( vG * 15.0 ) - 0.5 ) * 0.07 );
  c = pmSea( c, vG, texture2D( pmM, u ).r );
  gl_FragColor = vec4( pmDim( pmDrift( c, vG ), vG ) * pmTint, 1.0 );
}`, { depthTest: false, depthWrite: false });
    return m;
  }

  // 地面：平涂的四叉树地形改从画里取色；背对画家、看不见的坡用画的大色块 + 自己的明暗
  function patchTerrain(mat) {
    if (!mat || mat.userData.pm) return;
    let fs = mat.fragmentShader;
    const A = 'vec3 n = normalize( ( viewMatrix * vec4( sgN, 0.0 ) ).xyz );', B = 'gl_FragColor = vec4( lpEnc( col ), alpha );';
    if (fs.indexOf(A) < 0 || fs.indexOf(B) < 0) { console.warn('paint-map: terrain shader anchors not found'); return; }
    fs = fs.replace('void main() {', PARS + 'void main() {').replace(A, `
	vec2 pmg = pmG( vSgW ), pmu = pmU( pmg );
	vec2 pme = min( pmu, 1.0 - pmu );
	float pmIn = smoothstep( 0.0, 0.04, min( pme.x, pme.y ) );
	vec2 pmm = texture2D( pmM, pmu ).rg;
	float pmFace = smoothstep( 0.12, 0.62, dot( sgNs, vec3( 0.0, ${SP.toFixed(5)}, ${CP.toFixed(5)} ) ) );
	vec3 pmS = pmAt( pmu, 0.0 ), pmB = pmS;
	{
		// 林下的地用画的大色块；背对画家的坡按平面位置取色（不沿画的方向拉长），再加草与土的细纹
		float wood = pmm.g * ( 1.0 - pmK ), nb = pmNs( vSgW.xz * 5.3 ) * 0.6 + pmNs( vSgW.xz * 13.0 ) * 0.4;
		vec3 q3 = vSgW * 6.5, w3 = abs( sgNs ); w3 /= w3.x + w3.y + w3.z;
		float tri = pmNs( q3.zy ) * w3.x + pmNs( q3.xz ) * w3.y + pmNs( q3.xy ) * w3.z, tr2 = pmNs( q3.zy * 2.7 ) * w3.x + pmNs( q3.xz * 2.7 ) * w3.y + pmNs( q3.xy * 2.7 ) * w3.z;
		vec3 g = mix( pmS, pmAt( pmu, 4.2 ) * ( 0.80 + 0.34 * nb ), wood * 0.86 );
		vec2 pu = clamp( pmU( vec2( vSgW.x, - vSgW.z ) ), 0.02, 0.98 );
		vec3 bk = pmAt( pu, 4.6 ); float bl = dot( bk, vec3( 0.3, 0.55, 0.15 ) );
		bk = mix( bk, bl * vec3( 0.98, 1.10, 0.66 ), smoothstep( 0.02, 0.14, bk.b - bk.r ) * ( 1.0 - pmWn( pmg ) ) );   // 不把河的蓝带到山坡上
		bk = mix( bk, vec3( bl ), 0.12 ) * ( 0.62 + 0.44 * tri + 0.30 * tr2 );
		g = mix( g, bk, 1.0 - pmFace );
		// 岩坡：横的石层与竖的裂纹
		float st = smoothstep( 0.10, 0.34, 1.0 - sgNs.y ) * smoothstep( 1.4, 3.2, sgH );
		float cr = pmNs( vec2( vSgW.x * 1.3 + vSgW.z * 0.9, vSgW.y * 3.6 ) + pmNs( vSgW.xz * 1.7 ) * 1.6 );
		g *= mix( 1.0, 0.74 + 0.50 * cr, st * 0.8 );
		pmB = g; sgCol = mix( sgCol, g * 1.10, pmIn );
		sgN = normalize( mix( sgN, sgNs, pmIn ) );
	}
	` + A).replace(B, B + `
	{
		vec3 p = pmDrift( pmS, pmg ) * pmTint;
		// 只取光的明暗，颜色仍是画的颜色（两种视图的色调一致）
		const vec3 pmY = vec3( 0.30, 0.55, 0.15 );
		// （以平地此刻受的光为 1：坡向、阴影、灯火使它明暗，时辰的色调由 pmTint 统一给）
		vec3 upV = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ), sc = lpSunC.a > 0.5 ? lpSunC.rgb : vec3( 0.95, 0.88, 0.76 ), sk = lpSkyC.a > 0.5 ? lpSkyC.rgb : vec3( 0.3, 0.34, 0.45 );
		#if NUM_DIR_LIGHTS > 0
			sk += sc * lpSunRamp( upV, directionalLights[ 0 ].direction );
		#endif
		float rl = dot( sunC + amb + points, pmY ) / max( dot( sk, pmY ), 0.02 );
		vec3 own = pmB * pmTint * clamp( pow( rl, 0.62 ), 0.42, 1.28 );
		vec3 q = pmFar( mix( gl_FragColor.rgb, pmDrift( own, pmg ), pmIn ), vSgW );
		gl_FragColor.rgb = pmDim( mix( q, p, pmK * pmIn ), pmg );
	}`);
    // 多数显卡一次只许用 16 张图：旧地面的草叶、斑块、细纹这四张在画里看不见，换成常数（超过 16 张时整片地面会画不出来）
    for (const n of ['sgDetA', 'sgDetB', 'sgPaint', 'sgBlade']) fs = plain(fs, n);
    for (const k in U) mat.uniforms[k] = U[k];
    mat.fragmentShader = fs; mat.userData.pm = true; mat.needsUpdate = true;
  }
  // 着色程序里对某张图的取样一律换成中灰
  function plain(fs, name) {
    const re = new RegExp('(?:texture2D|SG_TEXL)\\(\\s*' + name + '\\s*,', 'g'); let out = '', at = 0, m;
    while ((m = re.exec(fs))) {
      let i = m.index + m[0].length, d = 1; while (i < fs.length && d) { const c = fs[i++]; if (c === '(') d++; else if (c === ')') d--; }
      out += fs.slice(at, m.index) + 'vec4( 0.5 )'; at = re.lastIndex = i;
    }
    return out + fs.slice(at);
  }
  function waterMaterial() {
    return shader('varying vec3 vW; void main() { vec4 w = modelMatrix * vec4( position, 1.0 ); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', `
varying vec3 vW;
void main() {
  vec2 g = pmG( vW ), u = pmU( g ), e = min( u, 1.0 - u );
  float edge = 1.0 - smoothstep( -0.02, 0.03, min( e.x, e.y ) ), md = texture2D( pmM, clamp( u, 0.0, 1.0 ) ).r;
  vec3 s = mix( pmAt( u, 0.0 ), pmAt( clamp( u, 0.02, 0.98 ), 5.5 ), edge );
  vec3 c = pmSea( s, g, max( md, 0.35 + 0.65 * edge ) );
  // 低角度看去水面映着天
  vec3 v = normalize( pmEye - vW ); float fr = pow( 1.0 - max( v.y, 0.0 ), 3.0 ) * ( 1.0 - pmK );
  float gl = smoothstep( 0.62, 0.92, pmNs( g * vec2( 5.0, 9.0 ) + pmT * vec2( 0.6, 0.4 ) ) * 0.6 + pmNs( g * vec2( 9.0, 17.0 ) - pmT * vec2( 0.5, 0.7 ) ) * 0.4 );
  c = mix( c, pmMist * vec3( 0.92, 1.0, 1.06 ), fr * 0.55 ) + gl * ( 0.05 + 0.28 * fr ) * ( 1.0 - pmK );
  gl_FragColor = vec4( pmDim( pmFar( pmDrift( c, g ) * pmTint, vW ), g ), 1.0 );
}`, { side: THREE.DoubleSide });
  }

  // 树：每棵一张立着的画，位置就是画里那棵树的位置；画着的时候它与画同色，看不出来
  const KIND = [   // 春夏秋冬的色调（四季的树共用一张图）：[r, g, b, 花 / 叶子去色]
    [[1, 1, 1, 0], [1.02, 1.16, 0.92, 0], [0.94, 0.94, 0.9, 0], [1, 1, 1, 0]],
    [[1.06, 1.12, 0.92, 0], [0.86, 1.08, 0.72, 0], [1.55, 0.86, 0.34, 0.75], [1, 1, 1, 0]],
    [[1.02, 1.08, 0.9, 0], [0.86, 1.06, 0.76, 0], [1.3, 1.04, 0.5, 0.5], [1, 1, 1, 0]],
    [[1, 1, 1, 0], [0.42, 0.82, 0.36, 1], [1.25, 0.56, 0.36, 1], [1, 1, 1, 0]],
    [[0.62, 1.02, 0.5, 0.95], [0.5, 0.9, 0.4, 1], [1, 1, 1, 0], [1, 1, 1, 0]],
    [[1, 1, 1, 0], [0.96, 1.1, 0.86, 0], [1.1, 1.0, 0.72, 0], [1, 1, 1, 0]],
    [[0.62, 1.02, 0.5, 0.95], [0.5, 0.9, 0.4, 1], [1, 1, 1, 0], [1, 1, 1, 0]],
    [[1, 1, 1, 0], [1, 1.12, 0.92, 0], [0.96, 0.96, 0.88, 0], [1, 1, 1, 0]],
    [[1, 1.05, 0.9, 0], [0.9, 1.08, 0.78, 0], [1.3, 0.92, 0.5, 0.5], [1, 1, 1, 0]],
    [[1, 1, 1, 0], [1, 1.1, 0.92, 0], [0.96, 0.96, 0.88, 0], [1, 1, 1, 0]],
    // 世界地图另有：枣椰、椰子、金合欢、猴面包树、雨林大树、橄榄、伞松、白桦、北方冷杉、旱地灌木
    [[1, 1, 1, 0], [0.95, 1.05, 0.86, 0], [1.08, 1, 0.82, 0], [1, 1, 0.92, 0]],
    [[1, 1, 1, 0], [0.95, 1.06, 0.88, 0], [1.04, 1, 0.86, 0], [1, 1, 0.94, 0]],
    [[1, 1.05, 0.9, 0], [0.94, 1.08, 0.8, 0], [1.2, 1, 0.6, 0.25], [1.14, 1, 0.68, 0.2]],
    [[1, 1.04, 0.92, 0], [0.94, 1.08, 0.82, 0], [1.16, 1, 0.66, 0.2], [1.1, 1, 0.74, 0.15]],
    [[1, 1, 1, 0], [0.92, 1.08, 0.86, 0], [1, 1.02, 0.86, 0], [0.95, 1, 0.9, 0]],
    [[1, 1, 1, 0], [0.98, 1.06, 0.9, 0], [1.05, 1, 0.84, 0], [0.95, 0.97, 0.92, 0]],
    [[1, 1, 1, 0], [1, 1.1, 0.92, 0], [1, 0.97, 0.86, 0], [0.96, 0.98, 0.94, 0]],
    [[1.05, 1.12, 0.9, 0], [0.86, 1.06, 0.74, 0], [1.5, 1.1, 0.42, 0.6], [1, 1, 1, 0]],
    [[1, 1, 1, 0], [1, 1.12, 0.92, 0], [0.94, 0.94, 0.9, 0], [1, 1, 1, 0]],
    [[1, 1.06, 0.88, 0], [1, 1, 0.82, 0], [1.2, 0.95, 0.62, 0.2], [1, 1, 1, 0]],
  ];
  const tintU = { value: KIND.map(() => new THREE.Vector4(1, 1, 1, 0)) };
  function treeMesh(texA, texB) {
    const a = bytes(store[SHEET.key + '-trees']), v = new DataView(a.buffer), n = a.length / 8, [sc, ox, oz] = SHEET.tree, cells = new Map(), group = new THREE.Group();
    // 按 48 × 48 的地块分开：画面外的整块不画
    for (let i = 0; i < n; i++) {
      const x = v.getUint16(i * 8, true) / sc + ox, z = v.getUint16(i * 8 + 2, true) / sc + oz, k = Math.floor(x / 48) + ',' + Math.floor(z / 48);
      if (!cells.has(k)) cells.set(k, { at: [], kd: [], y0: 99, y1: -99 }); const c = cells.get(k), y = v.getInt16(i * 8 + 4, true) / 500;
      c.at.push(x, y, -z, v.getUint8(i * 8 + 7) / 100); c.kd.push(v.getUint8(i * 8 + 6)); c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y);
    }
    const mat = shader(`
attribute vec4 at; attribute float kd; uniform float pmK, pmT, rw; uniform vec4 kt[20];
varying vec2 vUv; varying vec3 vW; varying float vS; flat varying vec4 vT;
void main() {
  float fx = fract( at.x * 7.31 ) < 0.5 ? position.x : 1.0 - position.x;
  vUv = vec2( ( mod( kd, 5.0 ) + fx * 0.98 + 0.01 ) / 5.0, ( floor( kd / 5.0 ) + 1.0 - position.y * 0.985 ) / rw );
  vec3 R = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ), V = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] );
  vec3 up = normalize( mix( vec3( 0.0, 1.0, 0.0 ), V, 0.45 ) );
  float sw = sin( pmT * 1.3 + at.x + at.z ) * 0.05 * position.y * ( 1.0 - pmK );
  vW = at.xyz + at.w * ( ( position.x - 0.5 + sw ) * R + ( position.y - 0.03 ) * up );
  vS = 0.86 + 0.24 * fract( at.z * 5.17 ); vT = kt[ int( kd + 0.5 ) ];
  gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 );
}`.replace(/flat varying/g, 'varying'), `
uniform sampler2D tA, tB; uniform float rw; varying vec2 vUv; varying vec3 vW; varying float vS; varying vec4 vT;
void main() {
  vec2 g = pmG( vW ); vec4 c = texture2D( tA, vUv ); if ( pmWin > 0.0 ) c = mix( c, texture2D( tB, vUv ), pmWn( g ) );
  if ( c.a < 0.42 ) discard;
  c.rgb /= max( c.a, 0.01 );
  float l = dot( c.rgb, vec3( 0.36, 0.50, 0.14 ) ), leaf = 1.0 - smoothstep( 0.80, 0.92, fract( vUv.y * rw ) );
  vec3 t = mix( c.rgb, vec3( l ) * 1.05, vT.a * leaf ) * mix( vec3( 1.0 ), vT.rgb, leaf ) * vS;
  vec3 p = pmAt( pmU( g ), 0.0 );
  vec3 o = pmFar( pmDrift( t, g ) * pmTint * 1.04, vW );
  gl_FragColor = vec4( pmDim( mix( o, pmDrift( p, g ) * pmTint, pmK ), g ), 1.0 );
}`, { side: THREE.DoubleSide }, { tA: { value: texA }, tB: { value: texB || texA }, kt: tintU, rw: { value: SHEET.atlas[2] } });
    for (const [k, c] of cells) {
      const g = new THREE.InstancedBufferGeometry(), [i, j] = k.split(',').map(Number);
      g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
      g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(c.at), 4)); g.setAttribute('kd', new THREE.InstancedBufferAttribute(new Float32Array(c.kd), 1)); g.instanceCount = c.kd.length;
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(i * 48 + 24, (c.y0 + c.y1) / 2 + 0.7, -(j * 48 + 24)), 36 + (c.y1 - c.y0) / 2);
      const m = new THREE.Mesh(g, mat); m.name = 'PmTrees'; m.renderOrder = -2; group.add(m);
    }
    group.userData.mat = mat;
    return group;
  }

  // 桥、关隘、旗：自己的顶点色加简单的明暗；paint = 画着的时候取画的颜色（看不出来），立起来才显出本色；'look'（桥）= 立起来后画家看得见的面仍用画
  function propMaterial(paint) {
    return shader(`
attribute vec4 color; varying vec3 vC, vW, vN;
void main() {
  vec4 p = vec4( position, 1.0 ); vec3 n = normal; vC = color.rgb;
  #ifdef USE_INSTANCING
    p = instanceMatrix * p; n = mat3( instanceMatrix ) * n;
  #endif
  #ifdef USE_INSTANCING_COLOR
    vC *= instanceColor;
  #endif
  p = modelMatrix * p; vW = p.xyz; vN = mat3( modelMatrix ) * n; gl_Position = projectionMatrix * viewMatrix * p;
}`, `
varying vec3 vC, vW, vN;
void main() {
  vec3 N = normalize( vN ); float sun = abs( dot( N, normalize( vec3( -0.52, 0.72, 0.46 ) ) ) ); vec2 g = pmG( vW );
  vec3 c = vC * mix( vec3( 0.58, 0.60, 0.66 ), vec3( 1.06, 1.0, 0.90 ), 0.25 + 0.75 * sun );
  ${paint ? 'c = mix( c, vec3( 0.86, 0.90, 0.97 ) * ( 0.74 + 0.3 * sun ), pmWn( g ) * 0.75 * smoothstep( 0.4, 0.85, N.y ) ); vec3 p = pmAt( pmU( g ), 0.0 ); ' + (paint === 'look' ? 'c = mix( c, p * ( 0.92 + 0.14 * sun ), 0.88 * smoothstep( 0.12, 0.5, dot( N, vec3( 0.0, ' + SP.toFixed(4) + ', ' + CP.toFixed(4) + ' ) ) ) ); ' : '') + 'c = mix( c, p, pmK );' : 'c = min( pow( vC, vec3( 0.72 ) ) * ( 0.98 + 0.24 * sun ), 1.0 );'}
  gl_FragColor = vec4( pmDim( pmFar( pmDrift( c, g ) * pmTint, vW ), g ), 1.0 );
}`, { side: THREE.DoubleSide });
  }
  const isInk = o => o.name === 'outline' || (o.material && o.material.userData && o.material.userData.lpKind === 'outline');

  // ---------------------------------------------------------------- 城 --
  const CELL = 3.0, CX = 1.5, CY = 1.15;   // 一格画 = 3 × 3 个城的单位，城心在 (1.5, 1.15)（从左下）
  const townU = { tC: { value: blank }, tC2: { value: blank }, tD: { value: blank }, hot: { value: new THREE.Vector4(-1, 0, -1, 0) } };
  // 码头与海港：8 个朝向 × 6 种样式，另一张图；画法与城相同（模型见 js/ports.js）
  const portU = { tC: { value: blank }, tC2: { value: blank }, tD: { value: blank }, hot: townU.hot };
  const TOWNS = { U: townU, nx: 10, ny: 8, cx: CX, cy: CY, px: 160 }, DOCKS = SG.Ports ? { U: portU, nx: SG.Ports.COLS, ny: SG.Ports.ROWS, cx: SG.Ports.CX, cy: SG.Ports.CY, px: 144 } : null;
  // 这座城用哪张画：先找同样档次的，没有就用本地样式里最近的一档（模型跟着画走，二维三维才对得上；不借别处的城）
  function lookOf(cu, cap, city, size) {
    const CA = SG.CultureArt, L = store.towns || [], t0 = CA.tierOf(size, cap, city), v0 = t0 === 2 ? 0 : CA.variantOf(city);
    for (const [t, v] of t0 === 2 ? [[2, 0]] : [[t0, v0], [t0, 1 - v0], [1 - t0, v0], [1 - t0, 1 - v0], [2, 0]]) {
      const key = CA.modelKey(cu, city, cap || t === 2) + '|' + t + '|' + v, i = L.indexOf(key);
      if (i >= 0) return { cell: i, cap: t === 2, opts: { size: t ? 1.3 : 1, variant: v } };
    }
    return { cell: Math.max(0, L.indexOf('han|0|0')), cap, opts: { size, variant: v0 } };
  }
  // 画着的城：每座一张朝着画家的画
  function townSprites(list, S) {
    S = S || TOWNS;
    const P = [], T = [], I = [], X = [], O = [], C = [];
    list.forEach((c, i) => {
      const s = c.size, cx = c.cell % S.nx, cy = Math.floor(c.cell / S.nx);
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const u = (a * CELL - S.cx) * s, v = (b * CELL - S.cy) * s;
        P.push(c.x + u, c.y + v * CP, c.z - v * SP); T.push((cx + a) / S.nx, (cy + 1 - b) / S.ny); X.push(c.id); O.push(0); C.push(u, v);
      }
      I.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setAttribute('cid', new THREE.Float32BufferAttribute(X, 1)); g.setIndex(I);
    g.setAttribute('own', new THREE.Float32BufferAttribute(O, 1)); g.setAttribute('cuv', new THREE.Float32BufferAttribute(C, 2));
    const mat = shader(`attribute float cid, own; attribute vec2 cuv; uniform vec4 hot; varying vec2 vUv; varying vec3 vW; varying float vId, vOwn;
void main() {
  vUv = uv; vId = cid; vOwn = own; vW = position; float up = abs( cid - hot.z ) < 0.5 ? hot.w : 0.0;   // 指着的城：微微浮起、略大一点
  vec3 p = position + ( cuv.x * vec3( 1.0, 0.0, 0.0 ) + ( cuv.y + 1.6 ) * vec3( 0.0, ${CP.toFixed(5)}, ${(-SP).toFixed(5)} ) ) * 0.055 * up;
  gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
}`, `
uniform sampler2D tC, tC2; uniform vec4 hot; uniform float fade; varying vec2 vUv; varying vec3 vW; varying float vId, vOwn;
vec4 get( float b ) { vec4 c = texture2D( tC, vUv, b ); if ( pmWin > 0.0 ) c = mix( c, texture2D( tC2, vUv, b ), pmWn( pmG( vW ) ) ); return c; }
void main() {
  vec4 c = get( -0.3 ); vec2 g = pmG( vW );
  float me = abs( vId - hot.x ) < 0.5 ? hot.y : abs( vId - hot.z ) < 0.5 ? hot.w : 0.0;
  float hv = abs( vId - hot.z ) < 0.5 ? hot.w : 0.0;
  c.rgb = pmLamp( pmDrift( c.rgb, g ), vUv, pmTint ) * ( 1.0 + 0.10 * me + 0.10 * hv );
  if ( pmNit > 0.01 ) { float h = smoothstep( 0.05, 0.9, get( 4.6 ).a ) * ( 1.0 - c.a ) * pmNit; c = vec4( c.rgb + vec3( 0.80, 0.46, 0.18 ) * h * 0.34, c.a + h * 0.12 ); }
  if ( me < 0.01 || abs( vId - hot.x ) > 0.5 ) c.rgb = pmDim( c.rgb, g );
  if ( vOwn > 0.0 ) {
    // 自己的城：沿轮廓一道金边，外面一层缓缓呼吸的金光
    float o = 1.0 - c.a, w = get( 2.4 ).a, rim = smoothstep( 0.10, 0.42, w ) * o, halo = smoothstep( 0.03, 0.8, get( 3.4 ).a * 0.55 + get( 4.6 ).a * 0.75 ) * o, br = 0.88 + 0.12 * sin( pmT * 1.1 + vId );
    c = vec4( c.rgb + ( vec3( 0.96, 0.78, 0.40 ) * rim * 0.62 + vec3( 0.98, 0.68, 0.28 ) * halo * 0.34 ) * br, c.a + rim * 0.42 + halo * 0.10 );
  }
  if ( hv > 0.0 ) {
    // 指着的城：沿轮廓一道亮边，外面一圈象牙色的光
    float o = 1.0 - c.a, rim = smoothstep( 0.06, 0.30, get( 2.6 ).a ) * o, gl = smoothstep( 0.02, 0.75, get( 3.6 ).a * 0.55 + get( 4.8 ).a * 0.8 ) * o;
    c = vec4( c.rgb + ( vec3( 1.0, 0.95, 0.78 ) * rim * 0.95 + vec3( 1.0, 0.86, 0.52 ) * gl * 0.75 ) * hv, c.a + ( rim * 0.6 + gl * 0.25 ) * hv );
  } else if ( me > 0.0 ) {
    // 沿着城墙的一圈柔光
    float w = get( 3.2 ).a * 0.6 + get( 4.4 ).a * 0.7, q = smoothstep( 0.06, 0.75, w ) * ( 1.0 - c.a ) * me * ( 0.86 + 0.14 * sin( pmT * 2.2 ) );
    c = vec4( c.rgb + vec3( 0.98, 0.84, 0.46 ) * q * 0.8, c.a + q * 0.42 );
  }
  gl_FragColor = c * fade;
}`, { transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, side: THREE.DoubleSide },
      Object.assign({ fade: { value: 1 } }, S.U));
    const m = new THREE.Mesh(g, mat); m.name = S === TOWNS ? 'PmTowns' : 'PmPorts'; m.frustumCulled = false; m.renderOrder = S === TOWNS ? 3 : 2.6;
    return m;
  }
  // 三维里自己的城背后的金光：同一张城画的外缘，朝着镜头
  function haloMesh(sprites) {
    const s = sprites.geometry, g = new THREE.BufferGeometry(), n = s.attributes.cid.count, C = s.attributes.cuv, P = s.attributes.position.array.slice();
    for (let i = 0; i < n; i++) { const u = C.array[i * 2], v = C.array[i * 2 + 1]; P[i * 3] -= u; P[i * 3 + 1] -= v * CP; P[i * 3 + 2] += v * SP; }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); for (const k of ['uv', 'cid', 'own', 'cuv']) g.setAttribute(k, s.attributes[k]); g.setIndex(s.index);
    const m = new THREE.Mesh(g, shader(`
attribute float cid, own; attribute vec2 cuv; uniform vec4 hot; varying vec2 vUv; varying float vId, vH, vO;
void main() {
  vUv = uv; vId = cid; vO = own; vH = abs( cid - hot.z ) < 0.5 ? hot.w : 0.0; vec3 R = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ), V = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] );
  if ( own < 0.5 && vH < 0.001 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
  // 光铺在城四周的地上：深浅按地面算，城挡得住它，地挡不住它
  vec3 B = vec3( viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2] ), p = position + ( cuv.x * R + cuv.y * V ) * ( 1.0 + 0.10 * vH );
  vec4 d = projectionMatrix * viewMatrix * vec4( p + B * ( ( 0.15 - ( p.y - position.y ) ) / max( B.y, 0.25 ) + 0.7 ), 1.0 );
  gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); gl_Position.z = d.z / d.w * gl_Position.w;
}`, `
uniform sampler2D tC; uniform float fade; varying vec2 vUv; varying float vId, vH, vO;
void main() {
  float a = texture2D( tC, vUv, 3.0 ).a * 0.5 + texture2D( tC, vUv, 4.6 ).a * 0.8, o = 1.0 - texture2D( tC, vUv, 1.6 ).a, br = 0.88 + 0.12 * sin( pmT * 1.1 + vId );
  vec3 c = vec3( 1.0, 0.72, 0.30 ) * smoothstep( 0.04, 0.9, a ) * o * 0.75 * br * step( 0.5, vO );
  c = mix( c, ( vec3( 1.0, 0.95, 0.78 ) * smoothstep( 0.06, 0.30, texture2D( tC, vUv, 2.6 ).a ) * 0.9 + vec3( 1.0, 0.86, 0.52 ) * smoothstep( 0.02, 0.75, a ) * 0.8 ) * o, vH );
  gl_FragColor = vec4( c * fade, max( c.r, 0.0 ) * 0.35 * fade * vH );
}`,
      { transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthWrite: false, side: THREE.DoubleSide }, Object.assign({ fade: { value: 0 } }, townU)));
    m.name = 'PmHalo'; m.frustumCulled = false; m.renderOrder = 2; m.visible = false;
    return m;
  }
  // 去掉模型的裙边（画里城外就是大地）
  function trimmed(p) {
    const a = p.attributes.position.array, k = [];
    for (let t = 0; t < a.length; t += 9) if (Math.min(a[t + 1], a[t + 4], a[t + 7]) >= 0.07) k.push(t / 9);
    return k;
  }
  function townGeometry(m) {
    const parts = [m.ink, m.plain].filter(Boolean).map(p => (p.index ? p.toNonIndexed() : p)), keep = parts.map(trimmed), n = keep.reduce((s, k) => s + k.length, 0);
    const P = new Float32Array(n * 9), N = new Float32Array(n * 9), C = new Float32Array(n * 9);
    let o = 0;
    const A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3();
    parts.forEach((p, q) => {
      const pa = p.attributes.position, ca = p.attributes.color, nk = ca.normalized ? 1 / (ca.array instanceof Uint8Array ? 255 : 65535) : 1;
      for (const t of keep[q]) {
        A.fromBufferAttribute(pa, t * 3); B.fromBufferAttribute(pa, t * 3 + 1).sub(A); D.fromBufferAttribute(pa, t * 3 + 2).sub(A); B.cross(D).normalize();
        for (let v = 0; v < 3; v++) {
          const s = t * 3 + v;
          P[o] = pa.getX(s); P[o + 1] = pa.getY(s); P[o + 2] = pa.getZ(s); N[o] = B.x; N[o + 1] = B.y; N[o + 2] = B.z;
          for (let c = 0; c < 3; c++) C[o + c] = ca.array[s * ca.itemSize + c] * nk;
          o += 3;
        }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('tone', new THREE.BufferAttribute(C, 3));
    return g;
  }
  const TOWN_VS = `
attribute vec3 tone; attribute float cid; uniform vec2 cell; uniform vec4 hot; varying vec2 vUv; varying vec3 vW, vN, vTone; varying float vD, vId;
void main() {
  vec3 q = position; vec4 w = modelMatrix * instanceMatrix * vec4( q, 1.0 );
  vUv = vec2( ( cell.x + ( q.x + ${CX.toFixed(2)} ) / ${CELL.toFixed(2)} ) / 10.0, ( cell.y + 1.0 - ( q.y * ${CP.toFixed(6)} - q.z * ${SP.toFixed(6)} + ${CY.toFixed(2)} ) / ${CELL.toFixed(2)} ) / 8.0 );
  vD = ( q.y * ${SP.toFixed(6)} + q.z * ${CP.toFixed(6)} ) * 0.2 + 0.4;
  vW = w.xyz; vN = normalize( mat3( modelMatrix ) * mat3( instanceMatrix ) * normal ); vTone = tone; vId = cid;
  if ( abs( cid - hot.z ) < 0.5 ) { w.xyz += ( w.xyz - instanceMatrix[3].xyz ) * 0.055 * hot.w; w.y += 0.12 * hot.w; }
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
  // 码头：样式相同的共用一个模型，朝向与画格随实例走
  const PORT_VS = DOCKS && `
attribute vec3 tone; attribute float cid; attribute vec4 icell; varying vec2 vUv; varying vec3 vW, vN, vTone; varying float vD, vId;
vec3 tn( vec3 p ) { return vec3( p.x * icell.z + p.z * icell.w, p.y, p.z * icell.z - p.x * icell.w ); }
void main() {
  vec3 q = tn( position ); vec4 w = modelMatrix * instanceMatrix * vec4( q, 1.0 );
  vUv = vec2( ( icell.x + ( q.x + ${DOCKS.cx.toFixed(2)} ) / ${CELL.toFixed(2)} ) / ${DOCKS.nx.toFixed(1)}, ( icell.y + 1.0 - ( q.y * ${CP.toFixed(6)} - q.z * ${SP.toFixed(6)} + ${DOCKS.cy.toFixed(2)} ) / ${CELL.toFixed(2)} ) / ${DOCKS.ny.toFixed(1)} );
  vD = ( q.y * ${SP.toFixed(6)} + q.z * ${CP.toFixed(6)} ) * 0.2 + 0.4;
  vW = w.xyz; vN = normalize( tn( normal ) ); vTone = tone; vId = cid;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
  function portGeometry(m, most) {
    let P = m.pos, N = m.nor, C = m.col;
    if (most && P.length / 9 > most) {
      // 远处：只留大块的面
      const n = P.length / 9, ar = Array.from({ length: n }, (_, t) => { const o = t * 9, a = P[o + 3] - P[o], b = P[o + 4] - P[o + 1], c = P[o + 5] - P[o + 2], d = P[o + 6] - P[o], e = P[o + 7] - P[o + 1], f = P[o + 8] - P[o + 2]; return [Math.hypot(b * f - c * e, c * d - a * f, a * e - b * d), t]; }).sort((x, y) => y[0] - x[0]).slice(0, most).map(x => x[1]);
      const pick = A => { const o = new Float32Array(ar.length * 9); ar.forEach((t, i) => o.set(A.subarray(t * 9, t * 9 + 9), i * 9)); return o; }; P = pick(P); N = pick(N); C = pick(C);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('tone', new THREE.BufferAttribute(C, 3));
    return g;
  }
  const TOWN_FS = `
uniform sampler2D tC, tC2, tD; uniform vec4 hot; varying vec2 vUv; varying vec3 vW, vN, vTone; varying float vD, vId;
vec4 get( float b ) { vec4 c = texture2D( tC, vUv, b ); if ( pmWin > 0.0 ) c = mix( c, texture2D( tC2, vUv, b ), pmWn( pmG( vW ) ) ); return c; }
void main() {
  vec3 N = normalize( vN ); vec2 g = pmG( vW );
  vec4 c = get( -0.3 ); vec3 paint = mix( pmAt( pmU( g ), 0.0 ), c.rgb / max( c.a, 0.02 ), smoothstep( 0.15, 0.75, c.a ) );
  // 画家看得见的面用画；看不见的（背面、被挡住的）用自己的颜色与明暗
  vec2 d2 = texture2D( tD, vUv ).rg; float d0 = d2.r + d2.g / 255.0, face = dot( N, vec3( 0.0, ${SP.toFixed(5)}, ${CP.toFixed(5)} ) );
  float see = smoothstep( 0.05, 0.28, face ) * smoothstep( -0.018, -0.006, vD - d0 ) * smoothstep( 0.35, 0.8, c.a );
  float sun = max( 0.0, dot( N, normalize( vec3( -0.52, 0.72, 0.46 ) ) ) ), sn = pmWn( g ) * smoothstep( 0.35, 0.8, N.y );
  vec3 own = vTone * mix( vec3( 0.50, 0.54, 0.62 ), vec3( 1.02, 0.96, 0.84 ), 0.25 + 0.75 * sun );
  own *= 0.90 + 0.2 * step( 0.5, fract( vW.y * 9.0 + pmNs( vW.xz * 6.0 ) * 0.5 ) ) * ( 1.0 - smoothstep( 0.5, 0.8, N.y ) );
  own = mix( own, vec3( 0.84, 0.89, 0.97 ) * ( 0.74 + 0.3 * sun ), sn * 0.75 );
  vec3 o = pmFar( mix( own, paint * mix( 1.0, 0.86 + 0.2 * sun, 0.6 * ( 1.0 - pmK ) ), max( see, pmK ) ), vW );
  o = pmLamp( o, vUv, pmTint );
  float me = abs( vId - hot.x ) < 0.5 ? hot.y : abs( vId - hot.z ) < 0.5 ? hot.w : 0.0;
  o = pmDrift( o, g ) * ( 1.0 + 0.10 * me + ( abs( vId - hot.z ) < 0.5 ? 0.12 * hot.w : 0.0 ) ); if ( abs( vId - hot.x ) > 0.5 ) o = pmDim( o, g );
  gl_FragColor = vec4( o, 1.0 );
}`;
  // 每种城的模型各画一遍「画家看到的最前面」：三维时判断哪一面画得到
  function depthAtlas(models, S) {
    S = S || TOWNS;
    const R = SG.Gfx.renderer, C = S.px, rt = new THREE.WebGLRenderTarget(C * S.nx, C * S.ny, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-S.cx, CELL - S.cx, CELL - S.cy, -S.cy, -50, 50);
    cam.position.set(0, SP * 10, CP * 10); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true);
    const mat = new THREE.ShaderMaterial({ vertexShader: `varying float vD; void main() { vec4 q = modelMatrix * vec4( position, 1.0 ); vD = ( q.y * ${SP.toFixed(6)} + q.z * ${CP.toFixed(6)} ) * 0.2 + 0.4; gl_Position = projectionMatrix * viewMatrix * q; }`,
      fragmentShader: 'varying float vD; void main() { float a = clamp( vD, 0.0, 0.9999 ) * 255.0; gl_FragColor = vec4( floor( a ) / 255.0, fract( a ), 0.0, 1.0 ); }', side: THREE.DoubleSide });
    const keepT = R.getRenderTarget(), auto = R.autoClear, col = new THREE.Color(), al = R.getClearAlpha(), sh = R.shadowMap.enabled; R.getClearColor(col);
    R.setRenderTarget(rt); R.setClearColor(0, 0); R.clear(); R.autoClear = false; R.shadowMap.enabled = false;
    for (const [cell, geo, ry] of models) {
      const me = new THREE.Mesh(geo, mat); me.rotation.y = ry || 0; sc.add(me);
      // 纹理从上往下数（flipY = false）：第 0 行在 v = 0
      rt.viewport.set((cell % S.nx) * C, Math.floor(cell / S.nx) * C, C, C); cam.top = -S.cy; cam.bottom = CELL - S.cy; cam.updateProjectionMatrix();
      R.setRenderTarget(rt); R.render(sc, cam); sc.remove(me);
    }
    R.setRenderTarget(keepT); R.autoClear = auto; R.setClearColor(col, al); R.shadowMap.enabled = sh; mat.dispose();
    return rt;
  }

  // 城比实景大一圈（画上一眼看得见，正好坐满城下的空地）；挨得近的小一些，彼此不压住
  function townScale(map) {
    const L = [...map.cities.values()], out = new Map();
    for (const a of L) { let d = 1e9; for (const b of L) if (b !== a) d = Math.min(d, Math.hypot(a.mapX - b.mapX, (a.mapY - b.mapY) * 0.92) * a.size / (a.size + b.size)); out.set(a, SHEET.tiles ? clamp(d * 1.06, a.size * 0.8, a.size * SHEET.town) : a.size * SHEET.town); }
    return out;
  }

  // ---------------------------------------------------------------- 细画：走到哪里取到哪里 --
  const TL = { n: 0, tex: null, lay: [], at: new Map(), busy: new Map(), ready: [], idx: null, dirty: true, now: 0 };
  function tileSetup() {
    if (TL.tex) return;
    const R = SG.Gfx.renderer, gl = R.getContext(), px = lean() ? 514 : 1028, n = lean() ? 14 : 20, h = gl.createTexture(), t = new THREE.DataArrayTexture(null, 1, 1, 1);
    R.state.activeTexture(gl.TEXTURE0); R.state.bindTexture(gl.TEXTURE_2D_ARRAY, h);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, px, px, n);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
    const p = R.properties.get(t); p.__webglTexture = h; p.__webglInit = true;      // 版本号保持 0：three 只绑定，不再上传
    TL.n = n; TL.px = px; TL.tex = t; TL.h = h; TL.lay = new Array(n).fill(null); TL.at.clear();
    TL.idx = new THREE.DataTexture(new Uint8Array(12 * 5 * 4), 12, 5); TL.idx.needsUpdate = true;
  }
  function tileFree() {
    if (TL.tex) { SG.Gfx.renderer.getContext().deleteTexture(TL.h); TL.idx.dispose(); }
    for (const r of TL.ready) if (r.bm.close) r.bm.close();
    TL.tex = TL.idx = null; TL.lay = []; TL.at.clear(); TL.ready = []; TL.gen = (TL.gen || 0) + 1; TL.busy.clear();
  }
  async function tileLoad(k) {
    const g = TL.gen; TL.busy.set(k, 1);
    try {
      const p = SHEET.dir + k, real = (SG.BUNDLE && SG.BUNDLE[p]) || p;
      await file(k, SHEET.dir); if (!store[k]) { delete files[real]; await file(k, SHEET.dir); }      // 几块同一份时，用过的那块要再取
      const d = store[k]; delete store[k]; if (real === p) delete files[p];
      const io = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }; if (TL.px < 1028) { io.resizeWidth = io.resizeHeight = TL.px; io.resizeQuality = 'high'; }
      const bm = await createImageBitmap(new Blob([bytes(d.slice(d.indexOf(',') + 1))], { type: 'image/webp' }), io);
      if (g !== TL.gen) { if (bm.close) bm.close(); return; }
      TL.ready.push({ k, bm });
    } catch (e) { if (g === TL.gen) { TL.busy.set(k, 2); setTimeout(() => { if (g === TL.gen) TL.busy.delete(k); }, 5000); } }
  }
  // 要哪些：看得见的，离画面中心近的先取；q / q2 = 此刻与正在换上的季节。返回看得见的是否都到了
  function tileStep(dt, view, q, q2) {
    const [nc, nr] = SHEET.tiles, want = []; TL.now++;
    if (view) {
      const c0 = Math.max(0, Math.floor(view.u0 * nc)), c1 = Math.min(nc - 1, Math.floor(view.u1 * nc)), r0 = Math.max(0, Math.floor(view.v0 * nr)), r1 = Math.min(nr - 1, Math.floor(view.v1 * nr));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) want.push([Math.hypot(c + 0.5 - view.u * nc, r + 0.5 - view.v * nr), r * nc + c]);
      want.sort((a, b) => a[0] - b[0]);
    }
    const S = q === q2 ? [q2] : [q2, q], cap = Math.floor(TL.n / S.length), use = new Set(); let miss = 0;
    for (const s of S) for (const [, i] of want.slice(0, cap)) { const k = 't' + s + '-' + i; use.add(k); const o = TL.at.get(k); if (o) o.last = TL.now; else { if (s === q2) miss++; if (!TL.busy.has(k) && TL.busy.size < 4 && (s === q2 || q === q2)) tileLoad(k); } }
    // 一帧最多上传一块
    const r = TL.ready.shift();
    if (r) {
      TL.busy.delete(r.k);
      let l = TL.lay.indexOf(null);
      if (l < 0) { let b = null; for (const o of TL.lay) if (!use.has(o.k) && (!b || o.last < b.last)) b = o; if (b) { TL.at.delete(b.k); l = b.l; } }
      if (l >= 0 && !TL.at.has(r.k)) {
        const R = SG.Gfx.renderer, gl = R.getContext();
        R.state.activeTexture(gl.TEXTURE0); R.state.bindTexture(gl.TEXTURE_2D_ARRAY, TL.h);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, l, TL.px, TL.px, 1, gl.RGBA, gl.UNSIGNED_BYTE, r.bm);
        const o = TL.lay[l] = { k: r.k, l, s: +r.k[1], i: +r.k.split('-')[1], last: TL.now, a: 0 }; TL.at.set(r.k, o); TL.dirty = true;
      }
      if (r.bm.close) r.bm.close();
    }
    for (const o of TL.lay) if (o && o.a < 1) { o.a = Math.min(1, o.a + dt / 0.35); TL.dirty = true; }
    if (TL.sq !== q + '|' + q2) { TL.sq = q + '|' + q2; TL.dirty = true; }
    if (TL.dirty) {
      const d = TL.idx.image.data; d.fill(0); TL.dirty = false;
      for (const o of TL.lay) if (o) { const a = Math.round(o.a * o.a * (3 - 2 * o.a) * 255); if (o.s === q) { d[o.i * 4] = o.l + 1; d[o.i * 4 + 1] = a; } if (o.s === q2) { d[o.i * 4 + 2] = o.l + 1; d[o.i * 4 + 3] = a; } }
      TL.idx.needsUpdate = true;
    }
    return miss === 0;
  }

  // ---------------------------------------------------------------- 行旅、舟船、飞鸟、云 --
  const MAXS = 560, sbuf = new Float32Array(MAXS * 12);
  let list = [];
  const len = L => { const o = [0]; for (let i = 1; i < L.length; i++) o.push(o[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1])); return o; };
  function along(L, D, s) {
    const T = D[D.length - 1]; s = ((s % (2 * T)) + 2 * T) % (2 * T);
    const bk = s > T; if (bk) s = 2 * T - s;
    let i = 1; while (i < D.length - 1 && D[i] < s) i++;
    const f = (s - D[i - 1]) / (D[i] - D[i - 1] || 1), a = L[i - 1], b = L[i], g = bk ? -1 : 1;
    return [mix(a[0], b[0], f), mix(a[1], b[1], f), (b[0] - a[0]) * g, (b[1] - a[1]) * g];
  }
  function lifeMesh(tex) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
    const ib = new THREE.InstancedInterleavedBuffer(sbuf, 12, 1); ib.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('at', new THREE.InterleavedBufferAttribute(ib, 4, 0)); g.setAttribute('rc', new THREE.InterleavedBufferAttribute(ib, 4, 4)); g.setAttribute('op', new THREE.InterleavedBufferAttribute(ib, 4, 8)); g.instanceCount = 0;
    const mat = shader(`
attribute vec4 at, rc, op; varying vec2 vUv; varying float vA; varying vec3 vW;
void main() {
  float fx = op.y > 0.0 ? position.x : 1.0 - position.x; vUv = ( rc.xy + vec2( fx, 1.0 - position.y ) * rc.zw ) / vec2( 2048.0, 1024.0 ); vA = op.x;
  vec3 R = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ), V = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] );
  vW = at.xyz + at.w * ( ( position.x - 0.5 ) * R + ( position.y - op.z ) * rc.w / rc.z * V );
  gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 ); gl_Position.z -= op.w * gl_Position.w;
}`, 'uniform sampler2D tA; uniform float dim; varying vec2 vUv; varying float vA; varying vec3 vW; void main() { vec4 c = texture2D( tA, vUv ); c.rgb = pmDim( c.rgb * pmTint, pmG( vW ) ); gl_FragColor = c * vA * dim; }',
      { transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthWrite: false, side: THREE.DoubleSide }, { tA: { value: tex }, dim: { value: 1 } });
    const m = new THREE.Mesh(g, mat); m.name = 'PmLife'; m.frustumCulled = false; m.renderOrder = 6; m.userData.ib = ib;
    return m;
  }
  // 旗：旗杆 + 随风的旗面（势力色）+ 一个汉字（主君的姓），朝着镜头，哪个角度都看得清。城上与行军的旗同一种画法
  // 姓取一个字：复姓取其中响亮的一字；外国之君用史书里的姓，没有就取国名里最有辨识的一字
  const LORD = { goguryeo: '高', buyeo: '夫', baekje: '百', silla: '昔', gaya: '金', yamatai: '弥', kuna: '弓', xianbei: '鲜', dongxianbei: '素', wuhuan: '乌', xiongnu: '栾', kroraina: '鄯', khotan: '阗', kashgar: '疏', jushi: '车', linyi: '区', funan: '扶',
    kushan: '贵', kshatrapa: '鲁', parthia: '安', persis: '波', iberia: '伊', hatra: '哈', osroene: '奥', saba: '萨', himyar: '希', hadramawt: '毛', aksum: '阿', roma: '罗', caledonia: '喀', marcomanni: '曼', iazyges: '雅', goths: '哥', bosporus: '博', baquates: '巴', vandals: '汪', eriu: '爱',
    adiabene: '迪', characene: '卡', elymais: '埃', kinda: '达', kush: '库', satavahana: '乘', chola: '注', pandya: '潘', chera: '哲', lanka: '师', paratarajas: '帕', tuoba: '拓' };
  const TWO = { 诸葛: '葛', 夏侯: '夏', 司马: '司', 太史: '史', 皇甫: '皇', 欧阳: '欧', 上官: '上', 令狐: '令', 淳于: '淳', 尉迟: '尉', 呼延: '呼', 慕容: '慕', 宇文: '宇', 东方: '东', 西门: '西', 独孤: '独' };
  function charOf(f, G) {
    if (!f) return ''; if (LORD[f.key]) return LORD[f.key];
    const r = G && G.generals && G.generals[f.ruler], n = String((r && r.name) || f.name || ''), two = n.slice(0, 2);
    return two === '公孙' ? n.charAt(2) || '公' : TWO[two] || n.charAt(0);
  }
  // 字帖：用到一个写一个（8 × 8 格）
  const GN = 8, GP = 96; let glyphs = null;
  function glyph(ch) {
    if (!glyphs) {
      const cv = document.createElement('canvas'); cv.width = cv.height = GN * GP;
      const t = new THREE.CanvasTexture(cv); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4;
      glyphs = { cv, t, at: new Map(), x: cv.getContext('2d') };
      const F = document.fonts; if (F && F.load) F.load('700 80px "SG Kai"', '刘曹孙').then(() => { const L = [...glyphs.at.entries()]; glyphs.x.clearRect(0, 0, cv.width, cv.height); for (const [c, i] of L) ink(c, i); }, () => {});
    }
    if (!ch) return 63;
    let i = glyphs.at.get(ch); if (i == null) { i = glyphs.at.size % 63; glyphs.at.set(ch, i); ink(ch, i); }
    return i;
  }
  function ink(ch, i) {
    const x = glyphs.x, u = (i % GN) * GP, v = Math.floor(i / GN) * GP;
    x.save(); x.beginPath(); x.rect(u, v, GP, GP); x.clip(); x.clearRect(u, v, GP, GP); x.font = '700 ' + (GP * 0.84) + 'px "SG Kai", "KaiTi", "STKaiti", serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = x.strokeStyle = '#fff'; x.lineWidth = GP * 0.035; x.lineJoin = 'round'; x.fillText(ch, u + GP / 2, v + GP * 0.53); x.strokeText(ch, u + GP / 2, v + GP * 0.53); x.restore();
    glyphs.t.needsUpdate = true;
  }
  const FLAG_VS = `
uniform float pmT; attribute vec4 at, tint; attribute float cell; varying vec2 q; varying vec4 vT; varying float vC, vP; varying vec3 vW;
void main() {
  q = uv; vT = tint; vC = cell; vP = at.x * 1.7 + at.z;
  vec3 R = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ), V = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] );
  vW = at.xyz + at.w * ( R * ( uv.x * 1.7 - 0.06 ) + V * ( uv.y * 3.0 + sin( uv.x * 6.0 - pmT * 5.0 + vP ) * 0.07 * uv.x ) );
  gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 ); gl_Position.z -= 0.004 * gl_Position.w;
}`, FLAG_FS = `
uniform float a; uniform sampler2D tG; varying vec2 q; varying vec4 vT; varying float vC, vP; varying vec3 vW;
void main() {
  if ( vT.a < 0.01 ) discard;
  vec2 p = vec2( q.x * 1.7 - 0.06, q.y * 3.0 ); float s = 0.0; vec3 c = vec3( 0.0 ); float sw = sin( q.x * 6.0 - pmT * 5.0 + vP );
  if ( abs( p.x ) < 0.045 ) { s = 1.0; c = vec3( 0.36, 0.22, 0.12 ) * ( 1.0 - p.x * 8.0 ); if ( p.y > 2.86 ) c = vec3( 0.95, 0.76, 0.32 ); }
  else if ( p.x > 0.0 && p.y > 1.40 && p.y < 2.76 && p.x < 1.58 - 0.26 * ( 1.0 - abs( ( p.y - 2.08 ) / 0.68 ) ) ) {
    s = 1.0; float e = min( min( p.y - 1.40, 2.76 - p.y ), p.x ), l = dot( vT.rgb, vec3( 0.3, 0.59, 0.11 ) );
    c = vT.rgb * ( 0.90 + 0.16 * sw ) * ( 0.94 + 0.10 * ( p.y - 1.4 ) );
    if ( e < 0.07 ) c = mix( c, l > 0.62 ? vec3( 0.42, 0.30, 0.16 ) : vec3( 0.96, 0.84, 0.52 ), 0.6 );
    vec2 g = ( p - vec2( 0.09, 1.47 ) ) / 1.22; g.y = 1.0 - g.y;
    if ( g.x > 0.0 && g.x < 1.0 && g.y > 0.0 && g.y < 1.0 ) {
      float m = texture2D( tG, ( vec2( mod( floor( vC + 0.5 ), 8.0 ), floor( floor( vC + 0.5 ) / 8.0 ) ) + g ) / 8.0 ).a;
      c = mix( c, l > 0.62 ? vec3( 0.13, 0.09, 0.07 ) : vec3( 1.0, 0.96, 0.86 ), m );
    }
  }
  if ( s < 0.5 ) discard;
  gl_FragColor = vec4( pmDim( c * mix( vec3( 1.0 ), pmTint, 0.7 ), pmG( vW ) ), 1.0 ) * a;
}`;
  // list：[{ x, y, z, s }]，每面旗一个实例
  function flagMesh(list) {
    const b = new THREE.PlaneGeometry(1, 1, 10, 1), g = new THREE.InstancedBufferGeometry(), n = list.length; g.index = b.index; g.attributes.position = b.attributes.position; g.attributes.uv = b.attributes.uv; g.instanceCount = n;
    const at = new Float32Array(n * 4); list.forEach((f, i) => at.set([f.x, f.y, f.z, f.s], i * 4));
    for (const [k, a] of [['at', at], ['tint', new Float32Array(n * 4)], ['cell', new Float32Array(n)]]) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, k === 'cell' ? 1 : 4));
    glyph('');
    const m = new THREE.Mesh(g, shader(FLAG_VS, FLAG_FS, { transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthWrite: false, side: THREE.DoubleSide }, { a: { value: 1 }, tG: { value: glyphs.t } }));
    m.frustumCulled = false; m.renderOrder = 7; m.name = 'PmFlags'; return m;
  }
  function dye(m, i, col, ch) { const g = m.geometry.attributes; g.tint.array.set(col ? [col.r, col.g, col.b, 1] : [0, 0, 0, 0], i * 4); g.cell.array[i] = col ? glyph(ch) : 63; g.tint.needsUpdate = g.cell.needsUpdate = true; }
  function bannerMesh(col, ch) { const m = flagMesh([{ x: 0, y: 0, z: 0, s: 1 }]); dye(m, 0, col, ch); m.material.uniforms.a.value = 0; return m; }
  function plan(map) {
    seed = 11;
    const roads = (map._roadLines || []).map(L => (Array.isArray(L) ? L : L.pts || L.xy || [])).map(L => (typeof L[0] === 'number' ? L.reduce((o, v, i) => (i & 1 ? o[o.length - 1].push(v) : o.push([v]), o), []) : L.map(p => [p[0] !== undefined ? p[0] : p.x, p[1] !== undefined ? p[1] : p.z]))).filter(L => L.length > 1);
    const inside = p => p[0] > SHEET.x0 + 4 && p[0] < SHEET.x1 - 4 && p[1] > SHEET.z0 + 4 && p[1] < SHEET.z1 - 4;
    const RL = roads.map(len), kinds = [['cart0', 0.78, 0.42], ['van', 1.25, 0.4], ['foot', 1.1, 0.36], ['horse', 1.2, 0.8], ['rider', 0.8, 1.3]];
    const road = [], K = SHEET.many, many = n => Math.round(n * K), X0 = SHEET.x0, X1 = SHEET.x1, big = !!SHEET.tiles;
    const N = Math.min(many(26), roads.length);
    for (let i = 0; i < N; i++) { const l = Math.floor(rnd() * roads.length), k = kinds[i % 5]; if (RL[l][RL[l].length - 1] < 5 || !inside(roads[l][0])) continue; road.push({ n: k[0], w: k[1], v: k[2] * rr(0.9, 1.1), L: roads[l], D: RL[l], s: rnd() * 60 }); }
    // 河：只取水面真正连着的一段
    const geo = SG.WorldGeo && SG.WorldGeo.projected ? SG.WorldGeo.projected() : null, boats = [];
    if (geo) for (const r of geo.rivers) {
      const xy = r.xy, P = []; let run = [];
      for (let i = 0; i + 3 < xy.length; i += 2) { const n = Math.max(1, Math.ceil(Math.hypot(xy[i + 2] - xy[i], xy[i + 3] - xy[i + 1]) / 0.8)); for (let q = 0; q < n; q++) P.push([mix(xy[i], xy[i + 2], q / n), mix(xy[i + 1], xy[i + 3], q / n)]); }
      const end = () => { if (run.length > 9) boats.push(run); run = []; };
      for (const p of P) { if (inside(p) && map.surfaceY(p[0], p[1]) < -0.06) run.push(p); else end(); }
      end();
    }
    const river = [];
    boats.sort((a, b) => b.length - a.length).slice(0, many(14)).forEach((L, i) => { const D = len(L); for (let k = 0; k < (L.length > 40 ? 2 : 1); k++) river.push({ L, D, s: rnd() * 50, v: rr(0.25, 0.5), n: ['boat', 'raft', 'fisher', 'boat', 'net'][(i + k) % 5], w: 0.95 }); });
    const ships = [], sea = (x, z) => map.surfaceY(x, z) < -1.2;
    for (let i = 0; i < many(400) && ships.length < many(11); i++) { const x = rr(SHEET.x0 + 6, SHEET.x1 - 6), z = rr(SHEET.z0 + 6, SHEET.z1 - 6), a = rr(2, 5), b = rr(1.5, 3.5); if (!sea(x, z) || !sea(x + a, z) || !sea(x - a, z) || !sea(x, z + b) || !sea(x, z - b) || ships.some(s => Math.hypot(s[0] - x, s[1] - z) < 9)) continue; const n = ['junk', 'ship', 'fisher', 'junk', 'boat'][ships.length % 5]; ships.push([x, z, a, b, rr(0.05, 0.09), n, n === 'junk' ? 2.1 : n === 'ship' ? 1.9 : 1.2]); }
    // 海港外：进进出出的船
    for (const d of (PM._docks || [])) if (d.sea) {
      const a = d.dir * Math.PI / 4, ux = -Math.sin(a), uz = Math.cos(a);
      for (const r of [3.6, 2.8]) { const x = d.x + ux * r, z = -d.z + uz * r; if (sea(x, z) && sea(x + 1.6, z) && sea(x - 1.6, z) && sea(x, z + 1) && sea(x, z - 1)) { ships.push([x, z, 1.5, 0.9, rr(0.05, 0.09) * (rnd() < 0.5 ? -1 : 1), d.kind === 3 ? 'junk' : 'ship', rr(1.0, 1.25)]); break; } }
    }
    const farm = [];
    for (let i = 0; i < many(700) * (big ? 3 : 1) && farm.length < many(22); i++) { const x = rr(X0 + 23, X1 - 19), z = big ? rr(-40, 130) : rr(6, 96), t = map.terrainInfo(x, z); if ((t.farm || 0) > 0.6 && !t.water && map._cityNearDist(x, z) > 3.6 && !farm.some(f => Math.hypot(f[0] - x, f[1] - z) < 4)) farm.push([x, z]); }
    const cloud = Array.from({ length: many(12) }, (_, i) => [rnd() * (SHEET.w + 40), rr(SHEET.z0 + 4, SHEET.z1 - 4), rr(9, 13), rr(12, 22), rr(0.30, 0.7), [1, 3, 0, 2, 3, 1, 0, 3, 2, 1, 0, 3][i % 12]]);
    const flock = Array.from({ length: many(7) }, () => [rr(X0 + 19, X1 - 15), rr(SHEET.z0 + 20, SHEET.z1 - 18), rr(5, 9), rr(4, 6.5), rr(2.2, 3.1)]);
    const mist = [];
    for (let i = 0; i < many(500) && mist.length < many(10); i++) { const x = rr(X0 + 7, X1 - 11), z = rr(SHEET.z0 + 8, SHEET.z1 - 10); if (map.surfaceY(x, z) > 3.4 && !mist.some(m => Math.hypot(m[0] - x, m[1] - z) < 14)) mist.push([x, z, map.surfaceY(x, z) * 0.7 + 0.6, rr(8, 14)]); }
    const smoke = [];
    for (const c of map.cities.values()) smoke.push([c.mapX - 0.7 * c.size, c.pos.y + 0.9, c.mapY - 0.1, c.mapX % 7], [c.mapX + 0.6 * c.size, c.pos.y + 0.9, c.mapY - 0.35, c.mapY % 5]);
    // 三维时画的四边隐在云里
    const edge = big ? Array.from({ length: 150 }, (_, i) => {
      const p = i / 150 * 2 * (SHEET.w + SHEET.z1 - SHEET.z0), W = SHEET.w, H = SHEET.z1 - SHEET.z0, o = rr(-4, 12), q = p % (W + H), f = p >= W + H;
      const x = q < W ? (f ? X1 - q : X0 + q) : f ? X0 - o : X1 + o, z = q < W ? (f ? SHEET.z1 + o : SHEET.z0 - o) : f ? SHEET.z1 - (q - W) : SHEET.z0 + (q - W);
      return [x, z, rr(1, 5), rr(26, 42), [0, 4, 3, 4][i % 4]];
    }) : Array.from({ length: 38 }, (_, i) => { const a = i / 38 * 6.283; return [56 + Math.cos(a) * rr(78, 90), 50 + Math.sin(a) * rr(66, 78), rr(1, 5), rr(26, 42), [0, 4, 3, 4][i % 4]]; });
    return { road, river, ships, farm, cloud, flock, mist, smoke, edge };
  }

  // ================================================================ 主体 ==
  const PM = {
    put, U, ready: false, m: 0, want: 0, _map: null, _turn: null, _h: 45, _sel: -1, _hov: -1, _glow: 0, _hg: 0, _cbs: [], REG,
    get active() { const r = this._map && this._map.root; return !!(this.ready && r && r.visible && r.parent); },
    get flat() { return this.m === 0; },
    supports(region) { return !!REG[region || 'china'] && typeof createImageBitmap === 'function' && !SG.noPaint && !/[?&]paint=0/.test(location.search) && SG.Gfx.renderer.capabilities.isWebGL2; },
    async prepare(region, month) {
      this.ready = false;
      if (!this.supports(region)) return false;
      const R = REG[region || 'china'];
      try {
        const q = seasonOf(month), jobs = [file('base'), file('towns0')].concat(DOCKS ? file('ports0') : []);
        if (R.tiles) jobs.push(file('base', R.dir));
        SHEET = R; drop(k => k.replace(/\d$/, '') === R.key);
        if (!R.tiles) tileFree(); else tileSetup();
        const [t] = await Promise.all([sheet(q, R)].concat(jobs));
        this._q = this._q2 = q; U.pmQ.value = U.pmQ2.value = t; U.pmMix.value = 0; U.pmWin.value = q === 3 ? 1 : 0;
        U.pmR.value.set(R.x0, R.zc, 1 / R.w, SP / R.h); U.pmSw.value = R.tiles ? 1 : 0; U.pmO.value.x = R.tiles ? 1 : 0; U.pmD.value = TL.tex || none; U.pmI.value = TL.idx || blank;
        if (!this._tx) { const [life, towns] = await Promise.all([picture('life', { alpha: true }), picture('towns0', { alpha: true })]); this._tx = { life, towns }; townU.tC.value = townU.tC2.value = towns; if (DOCKS) portU.tC.value = portU.tC2.value = this._tx.ports = await picture('ports0', { alpha: true }); }
        const X = this._rx = this._tx[R.key] || (this._tx[R.key] = {});
        if (!X.mask) [X.mask, X.trees] = await Promise.all([picture(R.key + '-mask', { mip: false }), picture(R.atlas[0], { alpha: true })]);
        U.pmM.value = X.mask;
        // 冬天哪里有雪（世界地图）：缩小一份给行旅与飘雪用
        this._snowMap = null; this.balmy = false;
        if (R.tiles) { const cv = document.createElement('canvas'); cv.width = 258; cv.height = 108; const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(X.mask.image, 0, 0, 258, 108); this._snowMap = x.getImageData(0, 0, 258, 108).data; }
        if (q === 3) await this._snow();
        this._art = true;
        return true;
      } catch (e) { console.warn('paint-map: ' + (e && e.message)); return false; }
    },
    async _snow() {
      const X = this._rx, key = SHEET.atlas[1];
      if (!this._tx.snow) { await file('towns1'); this._tx.snow = townU.tC2.value = await picture('towns1', { alpha: true }); if (DOCKS) { await file('ports1'); portU.tC2.value = await picture('ports1', { alpha: true }); } }
      if (!X.treesW) X.treesW = await picture(key, { alpha: true });
      if (this.trees) this.trees.userData.mat.uniforms.tB.value = this._rx.treesW;
    },
    attach(map) {
      this.detach();
      if (!this._art || !map || !map.root) return false;
      const root = map.root, g = this.group = new THREE.Group(); g.name = 'Painting';
      this._map = map; map._painted = true;
      const hid = this._hid = new THREE.Group(); hid.name = 'PmHidden'; hid.visible = false;
      const only3 = this._only3 = [];
      const wm = this._wm = waterMaterial(), pmB = propMaterial('look');
      for (const c of root.children.slice()) {
        if (/^(Trees|TreeSprites|Rocks|RocksFar|Shrubs|ShrubsFar|Villages|VillagesFar|Roads|Grass|Flowers|Cities|CitiesFar|SelectRing|Cloud|CityGlow|Passes)$|^LPProp/.test(c.name)) { hid.add(c); continue; }
        if (/^(Terrain|SeaBed|Water|WaterFar|Bridges)$/.test(c.name)) only3.push(c);
        if (c.name === 'SeaLanes') { c.material.uniforms.uOpacity.value = 0.34; c.material.uniforms.uW.value = 0.1; }      // 航线：淡淡的虚线
        if (/^Water/.test(c.name)) c.traverse(o => { if (o.isMesh) o.material = wm; });
        if (c.name === 'Bridges') c.traverse(o => { if (!o.isMesh) return; if (isInk(o)) o.visible = false; else if (o.geometry.attributes.color) o.material = pmB; });
      }
      root.add(hid);
      patchTerrain(map._lod && map._lod.mat);
      if (map._lod) map._lod.group.traverse(o => { if (o.isMesh) o.castShadow = false; });
      // 画
      const fg = new THREE.BufferGeometry(), y = 1, a = SHEET.x0, b = SHEET.x1, c = -SHEET.z0, d = -SHEET.z1;
      fg.setAttribute('position', new THREE.Float32BufferAttribute([a, y, c, b, y, c, a, y, d, b, y, d], 3)); fg.setIndex([0, 1, 2, 2, 1, 3]);
      const flat = this._flat = new THREE.Mesh(fg, flatMaterial()); flat.frustumCulled = false; flat.renderOrder = -1000; flat.name = 'PmSheet'; g.add(flat);
      this.trees = treeMesh(this._rx.trees, this._rx.treesW); g.add(this.trees);
      // 城
      const CA = SG.CultureArt, towns = [], kinds = new Map(), sizes = townScale(map);
      for (const cv of map.cities.values()) {
        const cu = CA.cultureOfCity(cv.city), cap = CA.isCapital(cv.city, cu), lk = lookOf(cu, cap, cv.city, cv.size), mo = CA.model(cu, lk.cap, cv.city, Object.assign({ lod: 'near' }, lk.opts)), cell = lk.cell;
        const t = { cv: { cu, cap: lk.cap, city: cv.city, opts: lk.opts }, id: cv.city.id, x: cv.mapX, y: cv.pos.y, z: -cv.mapY, size: sizes.get(cv), cell };
        towns.push(t);
        const k = mo.key; if (!kinds.has(k)) kinds.set(k, { mo, cell, list: [] }); kinds.get(k).list.push(t);
      }
      towns.sort((p, q) => p.z - q.z);
      this._towns = new Map(towns.map(t => [t.id, t]));
      this.sprites = townSprites(towns); g.add(this.sprites); this.halo = haloMesh(this.sprites); g.add(this.halo);
      this._tagAt = null;
      // 码头与海港
      this._docks = []; this._ports = []; this.portSprites = null; if (this._portDepth) { this._portDepth.dispose(); this._portDepth = null; }
      if (DOCKS) for (const cv of map.cities.values()) { const p = SG.Ports.of(cv.city); if (p) this._docks.push({ id: cv.city.id, x: p.x, y: 0.02, z: -p.y, size: p.sea ? 1.75 : 1.4, dir: p.dir, sea: p.sea, kind: p.kind, cell: p.kind * DOCKS.nx + p.dir }); }
      if (this._docks.length) { this._docks.sort((p, q) => p.z - q.z); this.portSprites = townSprites(this._docks, DOCKS); g.add(this.portSprites); }
      this._order = towns.map(t => t.id); if (SG.G) this.owners(SG.G);
      const solid = this.solid = new THREE.Group(); solid.name = 'PmSolid'; g.add(solid);
      const seen = [], mt = new THREE.Matrix4(), qt = new THREE.Quaternion();
      this._kinds = [];
      for (const k of kinds.values()) {
        const n = k.list.length, c0 = k.list[0].cv, geo = townGeometry(k.mo), far = townGeometry(CA.model(c0.cu, c0.cap, c0.city, Object.assign({}, c0.opts, { lod: 'far' })));
        const mat = shader(TOWN_VS, TOWN_FS, { side: THREE.DoubleSide }, Object.assign({ cell: { value: new THREE.Vector2(k.cell % 10, Math.floor(k.cell / 10)) } }, townU));
        const mk = g => { const im = new THREE.InstancedMesh(g, mat, n); g.setAttribute('cid', new THREE.InstancedBufferAttribute(new Float32Array(n), 1)); im.frustumCulled = false; im.receiveShadow = false; solid.add(im); return im; };
        const near = mk(geo), fm = mk(far);
        // 远处用简模；影子一律由简模投（主画面里只画排在前面的远城）
        fm.castShadow = true; fm.userData.far = 0;
        fm.onBeforeRender = function () { this.userData.all = this.count; this.count = this.userData.far; };
        fm.onAfterRender = function () { this.count = this.userData.all; };
        this._kinds.push({ near, far: fm, list: k.list.map(t => ({ t, m: mt.compose(new THREE.Vector3(t.x, t.y, t.z), qt, new THREE.Vector3(t.size, t.size, t.size)).clone(), far: false })), key: '' });
        seen.push([k.cell, geo]);
      }
      this._depth = depthAtlas(seen); townU.tD.value = this._depth.texture;
      if (this._docks.length) {
        const cells = new Map(), mat = shader(PORT_VS, TOWN_FS, { side: THREE.DoubleSide }, portU), byKind = new Map();
        for (const d of this._docks) { if (!byKind.has(d.kind)) byKind.set(d.kind, []); byKind.get(d.kind).push(d); }
        for (const [kind, L] of byKind) {
          const m = SG.Ports.model(kind), n = L.length, near = portGeometry(m), mk = geo => { const im = new THREE.InstancedMesh(geo, mat, n); geo.setAttribute('cid', new THREE.InstancedBufferAttribute(new Float32Array(n), 1)); geo.setAttribute('icell', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); im.frustumCulled = false; im.count = 0; solid.add(im); return im; };
          for (const d of L) if (!cells.has(d.cell)) cells.set(d.cell, [d.cell, near, d.dir * Math.PI / 4]);
          this._ports.push({ near: mk(near), far: mk(portGeometry(m, 460)), key: '', list: L.map(d => ({ d, far: false, m: new THREE.Matrix4().makeScale(d.size, d.size, d.size).setPosition(d.x, d.y, d.z), c: [d.cell % DOCKS.nx, Math.floor(d.cell / DOCKS.nx), Math.cos(d.dir * Math.PI / 4), Math.sin(d.dir * Math.PI / 4)] })) });
        }
        this._portDepth = depthAtlas([...cells.values()], DOCKS); portU.tD.value = this._portDepth.texture;
      }
      this._plan = plan(map); this.life = lifeMesh(this._tx.life); g.add(this.life);
      if (map._rings) {
        // 归属：城下一圈柔光（势力色），不画线
        const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'), gr = x.createRadialGradient(64, 64, 20, 64, 64, 63);
        gr.addColorStop(0, 'rgba(255,255,255,.1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.2)'); gr.addColorStop(0.72, 'rgba(255,255,255,.95)'); gr.addColorStop(0.84, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
        const rm = this._ringMat = map._rings.material = map._rings.material.clone(); rm.map = new THREE.CanvasTexture(cv);
      }
      // 旗：立在城的右后角
      this.flags = flagMesh(this._order.map(id => { const t = this._towns.get(id); return { x: t.x + t.size * 0.78, y: t.y, z: t.z - t.size * 0.62, s: t.size * 0.62 }; })); g.add(this.flags); if (map._flags) map._flags.visible = false;
      if (SG.G) this.owners(SG.G);
      root.add(g);
      this.ready = true; this.m = this.want = this._pref3() ? 1 : 0; this._turn = null; this._tone(0); this._show();
      return true;
    },
    detach() {
      if (!this._map) return;
      this.ready = false; this._map._painted = false; this._map = null;
      if (this._depth) { this._depth.dispose(); this._depth = null; } if (this._portDepth) { this._portDepth.dispose(); this._portDepth = null; }
      if (this.group) { if (this.group.parent) this.group.parent.remove(this.group); this.group.traverse(o => { if (o.isMesh) { o.geometry.dispose(); if (o.material.dispose) o.material.dispose(); } }); this.group = null; }
    },
    look: lookOf, charOf,
    _pref3() { try { return localStorage.getItem('sg2.map3d') === '1'; } catch (e) { return false; } },
    onMode(fn) { this._cbs.push(fn); },
    toggle() { this.go(!(this.want > 0.5)); },
    go(to3, instant) {
      if (!this.ready) return;
      const rig = SG.Game && SG.Game.rig;
      this.want = to3 ? 1 : 0;
      try { localStorage.setItem('sg2.map3d', to3 ? '1' : '0'); } catch (e) { /* 忽略 */ }
      if (rig && rig._endFly) rig._endFly();
      this._turn = null;
      if (!to3 && rig) {
        // 回到画里：先朝近的那一边转正、转平，再躺下
        const y = ((rig.yaw % 360) + 540) % 360 - 180; rig.yaw = y; rig.desiredYaw = 0;
        this._turn = { t: 0, d: Math.abs(y) > 0.5 || Math.abs(rig.tilt || 0) > 0.5 ? 0.35 + Math.abs(y) / 180 * 0.75 : 0.01, y, p: rig.tilt || 0 };
      }
      if (instant) { this.m = this.want; this._turn = null; if (rig) { rig.tilt = 0; if (!to3) rig.yaw = rig.desiredYaw = 0; } this._show(); }
      for (const f of this._cbs) { try { f(!!to3); } catch (e) { console.warn(e); } }
    },
    select(id) { this._sel = id; },
    hover(id) { this._hov = id == null ? -1 : id; },
    get moving() { return this.m !== this.want; },
    // 镜头：m = 0 时退到极远、视角极窄（与画的平行投影重合），m = 1 时是普通的三维镜头
    pose(rig) {
      if (!this.active) return null;
      const s = ease(this.m), D = rig.distance;
      const p3 = clamp(mix(27, 50, smooth(14, 105, D)) + (rig.tilt || 0) + this._rise, 18, 68);
      return { s, pitch: mix(52, p3, s), yaw: rig.yaw * s, inv: mix(1 / (D * 46), 1 / D, s) };
    },
    // 画里能看多远、多近；镜头中心不出画
    limit(rig) {
      if (!this.active) return null;
      const cam = SG.Gfx.camera, k = 2 * Math.tan(17 * M.deg2rad), asp = cam.aspect || 1.78, s = ease(this.m);
      const max = Math.min(SHEET.h * 0.985, SHEET.w * 0.985 / asp) / k, min = mix(SHEET.min, 15, s);
      const H = Math.min(rig.distance, max) * k, mx = Math.max(0, (SHEET.w - H * asp) / 2), mz = Math.max(0, (SHEET.h - H) / 2 / SP);
      return { min, max: mix(max, Math.min(max, SHEET.max3), s), x0: SHEET.cx - mx, x1: SHEET.cx + mx, z0: SHEET.zc - mz, z1: SHEET.zc + mz };
    },
    _rise: 0,
    _clear(rig, dt) {
      // 三维时镜头不钻进山里、山不挡住城：俯角抬到看得见为止
      let e = 0;
      if (this.m > 0.02) {
        const D = rig.distance, T = rig.target, y0 = rig.yaw * M.deg2rad, base = mix(27, 50, smooth(14, 105, D)) + (rig.tilt || 0);
        for (; e < 32; e += 2) {
          const p = clamp(base + e, 18, 68) * M.deg2rad, c = Math.cos(p), s = Math.sin(p); let ok = true;
          for (let i = 2; i <= 9 && ok; i++) { const d = D * i / 9, x = T.x - Math.sin(y0) * c * d, z = -(T.z + Math.cos(y0) * c * d); if (this._map.surfaceY(x, z) + (i > 6 ? 1.4 : 0.35) > 1 + s * d) ok = false; }
          if (ok) break;
        }
      }
      this._rise += (e - this._rise) * (1 - Math.exp(-dt * 4)); if (Math.abs(this._rise - e) < 0.02) this._rise = e;
    },
    // 出征：一支打着旗号的队伍沿路（或航线）走到目的地
    async march(map, a, b, color, sec) {
      const ia = a.city.id, ib = b.city.id, near = (p, c) => Math.hypot(p[0] - c.mapX, p[1] - c.mapY) < 3.2;
      let L = null; const lane = map._lanes && map._lanes.get(Math.min(ia, ib) + '-' + Math.max(ia, ib));
      if (lane) { L = []; for (let k = 0; k < lane.length; k += 2) L.push([lane[k], lane[k + 1]]); if (ia > ib) L.reverse(); }
      else for (const r of map._roadLines || []) {
        const q = r.xz, p0 = [q[0], q[1]], p1 = [q[q.length - 2], q[q.length - 1]], f = near(p0, a) && near(p1, b), g = near(p0, b) && near(p1, a);
        if (f || g) { L = []; for (let k = 0; k < q.length; k += 2) L.push([q[k], q[k + 1]]); if (g) L.reverse(); break; }
      }
      if (!L) L = [[a.mapX, a.mapY], [b.mapX, b.mapY]];
      const D = len(L), sea = !!lane, w = { L, D, sea, t: 0, a: 0, flag: bannerMesh(SG.Gfx.color(color), charOf(SG.G && (SG.G.factions[a.city.owner] && SG.G.factions[a.city.owner].color === color ? SG.G.factions[a.city.owner] : SG.G.factions.find(f => f.color === color)), SG.G)) };
      this.group.add(w.flag); this._armies.add(w);
      const token = { cancelled: false }; map._marchers.add(token);
      let last = performance.now(); sec = Math.max(sec, 1.6);
      while (w.t < 1 && !token.cancelled && this._map === map) { await SG.frame(); const n = performance.now(); w.t += Math.min(0.25, (n - last) / 1000) / sec; last = n; }
      map._marchers.delete(token); this._armies.delete(w);
      if (w.flag.parent) w.flag.parent.remove(w.flag); w.flag.geometry.dispose(); w.flag.material.dispose();
    },
    _armies: new Set(),
    // 指着哪座城：微微亮起
    _point(rig) {
      if (!this._ptr) {
        const el = SG.Gfx.renderer.domElement, p = this._ptr = { x: 0, y: 0, on: false, new: false };
        el.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; p.x = e.clientX; p.y = e.clientY; p.on = p.new = true; }, { passive: true });
        el.addEventListener('pointerleave', () => { p.on = false; p.new = true; });
      }
      const p = this._ptr;
      if (!p.new) return;
      p.new = false;
      const id = p.on && !rig._dragging && rig.inputEnabled ? this._map.pick(p.x, p.y) : -1;
      if (id !== this._hov) { this._hov = id; this._mouse = id; SG.Gfx.renderer.domElement.style.cursor = id >= 0 ? 'pointer' : ''; }
    },
    // 城的实体：画面外的不画，远的用简模
    _lod(rig) {
      const e = SG.Gfx.eye; if (!e) return;
      _pm.multiplyMatrices(SG.Gfx.camera.projectionMatrix, SG.Gfx.camera.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm);
      for (const k of this._kinds) {
        const a = [], b = [], c = [];
        for (const o of k.list) {
          const t = o.t; _sp.center.set(t.x, t.y + 0.8, t.z); _sp.radius = 1.9 * t.size;
          const d = _sp.center.distanceTo(e); o.far = d > (o.far ? 50 : 54);
          if (!_fr.intersectsSphere(_sp)) c.push(o); else (o.far ? b : a).push(o);
        }
        const key = a.map(o => o.t.id).join() + '|' + b.map(o => o.t.id).join();
        if (key === k.key) continue;
        k.key = key;
        const fill = (im, L) => { L.forEach((o, i) => { im.setMatrixAt(i, o.m); im.geometry.attributes.cid.array[i] = o.t.id; }); im.count = L.length; im.instanceMatrix.needsUpdate = true; im.geometry.attributes.cid.needsUpdate = true; im.visible = L.length > 0; };
        fill(k.near, a); fill(k.far, b.concat(a, c)); k.far.userData.far = b.length;
      }
      for (const k of this._ports) {
        const a = [], b = [];
        for (const o of k.list) { _sp.center.set(o.d.x, 0.4, o.d.z); _sp.radius = 1.6; if (!_fr.intersectsSphere(_sp)) continue; const d = _sp.center.distanceTo(e); o.far = d > (o.far ? 44 : 48); (o.far ? b : a).push(o); }
        const key = a.map(o => o.d.id).join() + '|' + b.map(o => o.d.id).join(); if (key === k.key) continue; k.key = key;
        for (const [im, L] of [[k.near, a], [k.far, b]]) { const A = im.geometry.attributes; L.forEach((o, i) => { im.setMatrixAt(i, o.m); A.cid.array[i] = o.d.id; A.icell.array.set(o.c, i * 4); }); im.count = L.length; im.visible = L.length > 0; im.instanceMatrix.needsUpdate = A.cid.needsUpdate = A.icell.needsUpdate = true; }
      }
    },
    // 哪些城是自己的（沿轮廓有金光）
    owners(state) {
      if (!this.sprites) return;
      const a = this.sprites.geometry.attributes.own;
      this._order.forEach((id, i) => { const c = state.cities[id], v = c && c.owner === state.player ? 1 : 0; for (let k = 0; k < 4; k++) a.array[i * 4 + k] = v;
        if (this.flags) { const f = c && c.owner >= 0 ? state.factions[c.owner] : null; dye(this.flags, i, f && SG.Gfx.color(f.color), charOf(f, state)); } });
      a.needsUpdate = true;
    },
    // 城脚下紧挨着别的城、上方却空着：城名改写在城的上方
    // 每座城的名牌写在哪一边：0 城脚下、1 城上方、2 左、3 右——不压着邻城，也不让人看错是谁的名字（大城先挑）
    _tags() {
      const en = !!(SG.I18n && SG.I18n.isEn && SG.I18n.isEn()), T = [...this._towns.values()], own = SG.G ? SG.G.player : -1, done = [], out = new Map();
      const hit = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
      const box = T.map(t => [t.x - t.size * 1.05, t.z * SP - t.size * 1.0, t.x + t.size * 1.05, t.z * SP + t.size * 0.86]);
      const dk = (this._docks || []).map(d => [d.x - 0.95, d.z * SP - 0.95, d.x + 0.95, d.z * SP + 0.75]);
      const at = (t, k) => {
        const n = String(t.cv.city.name), w = (en ? SG.I18n.t(n).length * 0.34 + 1.0 : n.length * 0.62 + 1.0) + (t.cv.city.owner === own ? 1.6 : 0), h = 1.0, y = t.z * SP, z = t.size;
        return k === 0 ? [t.x - w / 2, y + z * 0.86, t.x + w / 2, y + z * 0.86 + h] : k === 1 ? [t.x - w / 2, y - z - h, t.x + w / 2, y - z] : k === 2 ? [t.x - z * 1.02 - w, y - h / 2, t.x - z * 1.02, y + h / 2] : [t.x + z * 1.02, y - h / 2, t.x + z * 1.02 + w, y + h / 2];
      };
      const order = T.map((t, i) => i).sort((a, b) => T[b].cv.city.population - T[a].cv.city.population || a - b);
      for (let pass = 0; pass < 2; pass++) for (const i of order) {
        const t = T[i]; let best = 0, low = 1e9;
        for (let k = 0; k < 4; k++) {
          const b = at(t, k); let c = [0, 0.35, 0.55, 0.5][k];
          for (let j = 0; j < T.length; j++) if (j !== i) { if (Math.abs(T[j].x - t.x) > 14) continue; c += hit(b, box[j]) * 1.5; if (done[j]) c += hit(b, done[j]) * 2; }
          for (const q of dk) if (Math.abs(q[0] + 0.95 - t.x) < 14) c += hit(b, q) * 1.4;
          if (c < low) { low = c; best = k; }
        }
        done[i] = at(t, best); out.set(t.id, best);
      }
      return out;
    },
    // 名牌的落点（朝着镜头的那一边是「下」）
    _feet(rig, s) {
      const y = rig.yaw * M.deg2rad * s, a = -Math.sin(y), b = Math.cos(y), tags = this._tagAt || (this._tagAt = this._tags());
      for (const cv of this._map.cities.values()) {
        const t = this._towns.get(cv.city.id), k = cv.tagAt = tags.get(t.id) | 0;
        if (k > 1) { const r = t.size * (k === 2 ? -1.02 : 1.02); cv.labelPos.set(t.x + b * r, t.y + s * t.size * 0.3, t.z - a * r); continue; }
        const r = t.size * (k ? -mix(0.98 / SP, 1.0, s) : mix(0.86 / SP, 1.22, s)); cv.labelPos.set(t.x + a * r, t.y + (k ? s * t.size * 0.9 : 0), t.z + b * r);
      }
    },
    // 几座城的小像（城池列表用）：从城画里裁出来
    async pics(ids) {
      const P = this._pics || (this._pics = new Map()), out = new Map(), need = ids.filter(id => this._towns && this._towns.has(id) && !P.has(this._towns.get(id).cell));
      if (need.length && store.towns0) {
        const d = store.towns0, bm = await createImageBitmap(new Blob([bytes(d.slice(d.indexOf(',') + 1))], { type: 'image/webp' })), w = bm.width / 10, h = bm.height / 8;
        for (const id of need) { const c = this._towns.get(id).cell, cv = document.createElement('canvas'); cv.width = cv.height = 180; const x = cv.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bm, (c % 10 + 0.04) * w, (Math.floor(c / 10) + 0.04) * h, w * 0.92, h * 0.92, 0, 0, 180, 180); P.set(c, cv); }
        if (bm.close) bm.close();
      }
      for (const id of ids) { const t = this._towns && this._towns.get(id); if (t && P.has(t.cell)) out.set(id, P.get(t.cell)); }
      return out;
    },
    // 城在哪里、画出来有多宽（像素，半宽）
    townOf(id) {
      const t = this._towns && this._towns.get(id), rig = SG.Game && SG.Game.rig; if (!t || !rig) return null;
      return { pos: _tp.set(t.x, t.y + 0.5 * t.size, t.z), px: 1.15 * t.size * innerHeight / (2 * Math.tan(17 * M.deg2rad) * rig.distance) };
    },
    // 选中的城的下沿离城心多少像素（城名牌放在它下面）
    footPx(id) {
      const t = this._towns && this._towns.get(id), rig = SG.Game && SG.Game.rig;
      return t && rig ? 0.92 * t.size * innerHeight / (2 * Math.tan(17 * M.deg2rad) * rig.distance) : 0;
    },
    _show() {
      const flat = this.m === 0;
      this._flat.visible = flat;
      for (const o of this._only3) o.visible = !flat;
      this.trees.visible = this.solid.visible = !flat;
      const f = 1 - smooth(0.0, 0.10, this.m); this.sprites.visible = f > 0.002; this.sprites.material.uniforms.fade.value = f; if (this.portSprites) { this.portSprites.visible = f > 0.002; this.portSprites.material.uniforms.fade.value = f; }
      this.halo.visible = !flat; this.halo.material.uniforms.fade.value = 1 - f;
      U.pmK.value = 1 - smooth(0.05, 0.62, this.m);
    },
    season(month, instant) {
      const q = seasonOf(month);
      if (!this._art || q === this._q2 || this._busy) return;
      this._busy = true; this._late = 0;
      Promise.all([sheet(q), q === 3 ? this._snow() : null]).then(([t]) => { U.pmQ2.value = t; this._q2 = q; if (instant) { U.pmMix.value = 1; } }, () => {}).then(() => { this._busy = false; });
    },
    _tone(dt) {
      // 换季：两幅画交叠约三秒
      if (this._q2 !== this._q && (this._tilesIn !== false || (this._late += dt) > 4)) {
        U.pmMix.value = Math.min(1, U.pmMix.value + dt / 3);
        if (U.pmMix.value >= 1) {
          U.pmQ.value = U.pmQ2.value; this._q = this._q2; U.pmMix.value = 0;
          drop(k => +k.slice(-1) === this._q || +k.slice(-1) === ((this._q + 1) & 3));
        }
      }
      const k = U.pmMix.value; U.pmWin.value = mix(this._q === 3 ? 1 : 0, this._q2 === 3 ? 1 : 0, k);
      tintU.value.forEach((v, i) => { const a = KIND[i][this._q], b = KIND[i][this._q2]; v.set(mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k), mix(a[3], b[3], k)); });
      U.pmNit.value = SG.Gfx.moodState ? clamp((SG.Gfx.moodState() || {}).night || 0, 0, 1) : 0;
      // 时辰：午后为本色，黄昏偏金，夜里转青蓝
      const st = SG.Gfx.moodState && SG.Gfx.moodState(), n = st ? clamp(st.night || 0, 0, 1) : 0, h = this._map ? this._map.moodHour : 14, g = Math.max(0, 1 - Math.abs(h - 18) / 2.2, 1 - Math.abs(h - 6) / 1.6) * (1 - n);
      U.pmTint.value.set(mix(mix(1, 1.06, g), 0.40, n), mix(mix(1, 0.93, g), 0.50, n), mix(mix(1, 0.80, g), 0.76, n));
      const mi = [[0.66, 0.76, 0.70], [0.60, 0.75, 0.74], [0.78, 0.70, 0.58], [0.78, 0.84, 0.90]], A = mi[this._q], B = mi[this._q2], T = U.pmTint.value;
      if (this._ringMat) this._ringMat.color.setRGB(T.x, T.y, T.z);
      U.pmMist.value.set(mix(A[0], B[0], k) * T.x, mix(A[1], B[1], k) * T.y, mix(A[2], B[2], k) * T.z);
    },
    update(dt, game) {
      if (!this.active) return;
      const rig = game.rig, map = this._map;
      if (!(dt >= 0)) dt = 0;
      U.pmT.value += dt;
      // 换季
      const mo = SG.SeasonFx ? SG.SeasonFx.month() : SG.G && SG.G.month;
      if (mo) { this.season(mo); if (mo % 3 === 0 && this._ahead !== mo) { this._ahead = mo; const nx = (seasonOf(mo) + 1) & 3; setTimeout(() => { if (!sheets[SHEET.key + nx]) file(SHEET.key + nx, SHEET.dir).catch(() => {}); }, 4000); } }
      if (this._turn) {
        const t = this._turn; t.t = Math.min(1, t.t + dt / t.d); const e = t.t * t.t * (3 - 2 * t.t);
        rig.yaw = rig.desiredYaw = t.y * (1 - e); rig.tilt = t.p * (1 - e);
        if (t.t >= 1) { this._turn = null; rig.tilt = 0; rig.yaw = rig.desiredYaw = 0; }
      } else if (this.m !== this.want) { const v = dt / 1.7; this.m = this.want > this.m ? Math.min(this.want, this.m + v) : Math.max(this.want, this.m - v); this._show(); }
      if (this.m === 0 && !this._turn) { rig.yaw = rig.desiredYaw = 0; rig.tilt = 0; }
      this._clear(rig, dt);
      this._tilesIn = SHEET.tiles && TL.tex ? this._look(rig, dt) : undefined;
      this._tone(dt);
      this._point(rig);
      // 选中与指着的城
      const sel = this._towns.has(this._sel) ? this._sel : -1, hov = this._hov !== sel && this._towns.has(this._hov) ? this._hov : -1, H = townU.hot.value;
      if (sel >= 0 && H.x !== sel) { H.x = sel; this._glow = Math.min(this._glow, 0.25); }
      if (hov >= 0 && H.z !== hov) { H.z = hov; this._hg = 0; }
      this._glow += ((sel >= 0 ? 1 : 0) - this._glow) * (1 - Math.exp(-dt * 6)); this._hg += ((hov >= 0 ? 1 : 0) - this._hg) * (1 - Math.exp(-dt * 10));
      if (sel < 0 && this._glow < 0.004) { this._glow = 0; H.x = -1; } if (hov < 0 && this._hg < 0.004) { this._hg = 0; H.z = -1; }
      H.y = this._glow; H.w = this._hg;
      if (SG.CityCard) SG.CityCard.at(this._ptr && this._ptr.on && hov >= 0 && hov === this._mouse ? hov : -1, dt);
      const S = this._towns.get(H.x); if (S) U.pmSel.value.set(S.x, -S.z + (S.y - 1) * CT, 3.4 * S.size, this._glow); else U.pmSel.value.w = 0;
      // 雾：按镜头在三维视图里该在的位置算（画里镜头其实退到很远）
      const s = ease(this.m), eye = SG.Gfx.eye; if (eye) U.pmEye.value.copy(eye);
      U.pmFog.value.set(rig.distance * 1.5 + 14, rig.distance * 3.2 + 90, 0.85 * smooth(0.25, 1, s));
      if (this.m > 0) this._lod(rig);
      if (this._snowMap) { const w = (this.snowAt(rig.target.x, -rig.target.z) + this.snowAt(rig.target.x, -rig.target.z + rig.distance * 0.2)) / 2; this.balmy = w < (this.balmy ? 0.4 : 0.2); }
      this._feet(rig, s);
      this._life(rig, s);
      void map;
    },
    snowAt(x, z) {
      const d = this._snowMap; if (!d) return 1;
      const i = clamp(Math.floor((x - SHEET.x0) / SHEET.w * 258), 0, 257), j = clamp(Math.floor((0.5 - (z - SHEET.zc) * SP / SHEET.h) * 108), 0, 107);
      return d[(j * 258 + i) * 4 + 2] / 255;
    },
    // 细画：此刻看得见哪一片
    _look(rig, dt) {
      const k = 2 * Math.tan(17 * M.deg2rad), H = rig.distance * k, W = H * (SG.Gfx.camera.aspect || 1.7), s = ease(this.m), px = innerHeight * Math.min(2, SG.Gfx.renderer.getPixelRatio()) / H;
      if (SHEET.tiles[0] * 1024 / SHEET.w / px > 2.5) return tileStep(dt, null, this._q, this._q2);
      const y = rig.yaw * M.deg2rad * s, f = s * rig.distance * 0.22, cx = rig.target.x + Math.sin(y) * f, cz = -rig.target.z + Math.cos(y) * f, a = mix(W / 2, Math.max(W * 0.62, H), s) + 2, b = mix(H / 2 / SP, Math.max(W * 0.5, H), s) + 2;
      const u = x => (x - SHEET.x0) / SHEET.w, v = z => 0.5 - (z - SHEET.zc) * SP / SHEET.h;
      return tileStep(dt, { u0: u(cx - a), u1: u(cx + a), v0: v(cz + b), v1: v(cz - b), u: u(cx), v: v(cz) }, this._q, this._q2);
    },
    _life(rig, s) {
      const t = U.pmT.value, P = this._plan, map = this._map, near = smooth(30, 62, rig.distance), glow = this._glow, win = U.pmWin.value;
      const ry = rig.yaw * M.deg2rad * s, rx = Math.cos(ry), rz = -Math.sin(ry), dir = (x, z) => (x * rx + z * rz >= 0 ? 1 : -1);
      const HX = rig.distance * 0.62 * (SG.Gfx.camera.aspect || 1.7) * 0.5 + 8, HZ = rig.distance * 0.62 + 10, cx = rig.target.x, cz = -rig.target.z, on = (x, z, r) => s > 0.1 || (Math.abs(x - cx) < HX + (r || 0) && Math.abs(z - cz) < HZ + (r || 0));
      // 世界很大：三维时远处的行旅云鸟渐渐隐去，拉远时细小的也隐去
      const big = !!SHEET.tiles, D = rig.distance, FR = D * 2.4 + 60, fog = (x, z, w) => { if (!big || s <= 0.1) return 1; const r = w < 3 ? FR * 0.5 : FR; return mix(1, 1 - smooth(r * 0.72, r, Math.hypot(x - cx, z - cz)), smooth(0.1, 0.3, s)); }, sm = big ? 1 - smooth(95, 150, D) : 1, sm2 = big ? 1 - smooth(150, 230, D) : 1, wide = big ? 1 + 0.9 * smooth(110, 330, D) : 1;
      list = [];
      const put1 = (x, y, z, w, n, al, f, an, bias) => { al *= fog(x, z, w); if (list.length < MAXS && al > 0.01 && on(x, z, w)) list.push([x, y, z, w, LIFE[n], al, f || 1, an === undefined ? 0.06 : an, bias === undefined ? 0.0006 : bias]); };
      const town = (x, z) => { const d = map._cityNearDist(x, z); return smooth(1.9, 2.9, d); };
      // 云、雾、鸟先占位，炊烟最后：位子不够时少的是烟，云不会一闪一闪
      P.flock.forEach(([x, z, r, h, w], i) => { const a = t * 0.16 * (i & 1 ? -1 : 1) + x, g = i & 1 ? -1 : 1, u = -Math.sin(a) * g, v = Math.cos(a) * g; put1(x + Math.cos(a) * r, h + Math.sin(t * 0.7 + i) * 0.3, z + Math.sin(a) * r, w, 'flock' + ((t * 2.1 + i * 0.3) % 1 < 0.5 ? 0 : 1), 0.96 * sm2, dir(u, v), 0.4, 0.004); });
      P.mist.forEach(([x, z, y, w], i) => put1(x + Math.sin(t * 0.05 + i) * 2, y, z, w, 'cloud' + (i & 1 ? 4 : 0), (0.26 + 0.14 * Math.sin(t * 0.21 + i * 2)) * (1 - 0.5 * glow), i & 1 ? 1 : -1, 0.35, 0.002));
      for (const [x, z, y, w, v, n] of P.cloud) { const X = (x + t * v) % (SHEET.w + 40) + SHEET.x0 - 20; put1(X, y, z, w * wide, 'cloud' + n, mix(0.05, 0.62, near) * (1 - glow * 0.85) * Math.min(1, (SHEET.x1 + 20 - X) / 18, (X - SHEET.x0 + 20) / 18), n & 1 ? 1 : -1, 0.3, 0); }
      if (s > 0) for (const [x, z, y, w, n] of P.edge) put1(x + Math.sin(t * 0.1 + x) * 2, y, z, w, 'cloud' + n, s * 0.9, x > SHEET.cx ? 1 : -1, 0.3, 0);
      if (sm > 0) for (const c of P.road) { const [x, z, u, v] = along(c.L, c.D, c.s + t * c.v), fr = (t * (c.v > 0.7 ? 5.2 : 2.6) + c.s) % 2 < 1 ? 0 : 1, one = c.n === 'cart0'; put1(x, Math.max(0.2, map.surfaceY(x, z)) + 0.02 + (one && fr ? 0.015 : 0), z, c.w, one ? 'cart0' : c.n + fr, town(x, z) * sm, dir(u, v)); }
      for (const w of this._armies) {
        const T = w.D[w.D.length - 1], k = w.t * w.t * (3 - 2 * w.t), n = w.sea ? 3 : 4, gap = w.sea ? 1.5 : 1.15, vis = Math.min(1, w.t / 0.08, (1 - w.t) / 0.06);
        for (let i = 0; i < n; i++) {
          const d = clamp(k * (T + gap * (n - 1)) - i * gap, 0, T), [x, z, u, v] = along(w.L, w.D, Math.min(d, T - 0.01)), y = Math.max(w.sea ? 0 : 0.2, map.surfaceY(x, z)) + 0.03, fr = (t * 6 + i * 0.7) % 2 < 1 ? 0 : 1;
          put1(x, y, z, w.sea ? 2.3 : i ? 1.75 : 1.7, w.sea ? 'ship' : i ? 'foot' + fr : 'horse' + fr, vis, dir(u, v), 0.06, 0.002);
          if (!i) { w.flag.geometry.attributes.at.array.set([x, y, -z, 1]); w.flag.geometry.attributes.at.needsUpdate = true; w.flag.material.uniforms.a.value = vis; }
        }
      }
      if (sm > 0) for (const b of P.river) { const [x, z, u, v] = along(b.L, b.D, b.s + t * b.v); put1(x, 0.02 + Math.sin(t * 1.7 + b.s) * 0.02, z, b.w, b.n, town(x, z) * sm, dir(u, v)); }
      if (sm2 > 0) for (const [x, z, a, b, v, n, w] of P.ships) { const q = t * v + x; put1(x + Math.cos(q) * a, Math.sin(t * 1.4 + z) * 0.04, z + Math.sin(q) * b, w, n, sm2, dir(-Math.sin(q) * a, Math.cos(q) * b)); }
      if ((win < 1 || big) && sm > 0) P.farm.forEach(([x, z], i) => { const w1 = win * (big && win ? this.snowAt(x, z) : 1); if (w1 >= 1) return; const q = (t * 0.22 + i * 3.1) % 5, b = q > 2.5, p = x + (b ? 5 - q : q) - 1.25; put1(p, map.surfaceY(p, z), z, 0.85, 'plow' + ((t * 1.6 + i) % 2 < 1 ? 0 : 1), (1 - w1) * sm, dir(b ? -1 : 1, 0)); });
      if (near < 0.98) for (const [x, y, z, i] of P.smoke) for (let j = 0; j < 2; j++) { const f = (t * 0.09 + i * 0.37 + j * 0.5) % 1; put1(x + f * 0.9, y + f * 2.0, z, 0.3 + f * 1.5, 'cloud' + (j ? 2 : 5), Math.sin(f * 3.14) * 0.32 * (1 - near), j ? 1 : -1, 0.3, 0.003); }
      const cam = SG.Gfx.camera.matrixWorldInverse.elements;
      for (const l of list) l.d = cam[2] * l[0] + cam[6] * l[1] - cam[10] * l[2];
      list.sort((a, b) => a.d - b.d);
      list.forEach((l, i) => { const o = i * 12, R = l[4]; sbuf[o] = l[0]; sbuf[o + 1] = l[1]; sbuf[o + 2] = -l[2]; sbuf[o + 3] = l[3]; sbuf[o + 4] = R[0]; sbuf[o + 5] = R[1]; sbuf[o + 6] = R[2]; sbuf[o + 7] = R[3]; sbuf[o + 8] = l[5]; sbuf[o + 9] = l[6]; sbuf[o + 10] = l[7]; sbuf[o + 11] = l[8]; });
      const L = this.life; L.geometry.instanceCount = list.length; L.userData.ib.needsUpdate = true; L.material.depthTest = this.m > 0;
    },
  };
  SG.PaintMap = PM;
})();
