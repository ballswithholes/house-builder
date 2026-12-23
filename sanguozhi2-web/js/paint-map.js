'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 画中的天下
     战略地图平时是一幅画（四季各一幅），按一下「立体」，同一幅画原地立起来成为三维的山河；再按一下又躺回画里。
     诀窍：画是从固定的角度（俯角 52°、正北朝上、平行投影）画的。镜头退到极远、视角收到极窄时，三维场景与画逐点重合，
     地面、水、城、树都按「画家看它的位置」从画里取色，所以两种视图之间没有任何跳变。

     SG.PaintMap.put(key, value)        art/map/*.js 用它交图（file:// 下 WebGL 只能用内嵌的图）
     SG.PaintMap.prepare(region, month) → Promise<bool>   下载、解码（地图构建前后都可；false = 用不了，照旧显示三维地图）
     SG.PaintMap.attach(map)            接到构建好的 MapView 上
     SG.PaintMap.update(dt, game)       每帧（game.js，在 rig.update 之前）
     SG.PaintMap.active                 地图显示着、画已就绪
     SG.PaintMap.m                      0 = 画，1 = 三维；go(to3d, instant)、toggle()、onMode(fn)
     SG.PaintMap.select(id) hover(id)   城的光晕
     SG.PaintMap.pose(rig)              → { pitch, yaw, inv }：镜头（camera.js）
   画稿与摆放数据：art/map/cn0-3.js（春夏秋冬）、base.js（水与树的遮罩、每棵树的位置、行旅与树的图）、towns0/1.js（各地城池，平日 / 雪）
   ========================================================================== */
(function () {
  const SG = window.SG, M = SG.M;
  const P0 = 52 * Math.PI / 180, SP = Math.sin(P0), CP = Math.cos(P0), CT = CP / SP;
  const SHEET = { x0: -19, x1: 131, zc: 50, w: 150, h: 100, z0: 50 - 50 / SP, z1: 50 + 50 / SP };
  const LIFE = {"foot0":[6,6,204,220],"foot1":[218,6,204,220],"junk":[430,6,236,202],"cloud5":[674,6,420,191],"cloud2":[1102,6,420,187],"cloud1":[1530,6,420,182],"horse0":[6,234,236,168],"horse1":[250,234,236,168],"rider0":[494,234,190,155],"rider1":[692,234,190,155],"cloud4":[890,234,420,147],"boat":[1318,234,190,145],"cloud3":[1516,234,420,141],"flock0":[6,410,236,134],"flock1":[250,410,236,134],"ship":[494,410,190,127],"fisher":[692,410,190,114],"cloud0":[890,410,420,110],"van0":[1318,410,236,109],"van1":[1562,410,236,109],"cart0":[1806,410,190,104],"net":[6,552,190,97],"raft":[204,552,190,92],"plow0":[402,552,190,79],"plow1":[600,552,190,79]};
  const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sp = new THREE.Sphere();
  const mix = (a, b, t) => a + (b - a) * t, clamp = M.clamp;
  const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  const ease = v => (v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2);
  const store = {}, wait = {}, files = {};
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, rr = (a, b) => a + rnd() * (b - a);

  // ---------------------------------------------------------------- 取图 --
  function put(k, v) { store[k] = v; if (wait[k]) { for (const f of wait[k]) f(v); delete wait[k]; } }
  function file(name) {
    if (!files[name]) files[name] = new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = 'art/map/' + name + '.js'; s.async = true;
      s.onload = () => ok(true); s.onerror = () => { delete files[name]; no(new Error('art/map/' + name)); };
      document.head.appendChild(s);
    });
    return files[name];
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
  const sheet = q => sheets[q] || (sheets[q] = file('cn' + q).then(() => picture('cn' + q, { width: lean() ? 3072 : 0, ratio: 3413 / 5120, aniso: 4 })).then(t => { delete store['cn' + q]; delete files['cn' + q]; return t; }).catch(e => { delete sheets[q]; throw e; }));
  const seasonOf = m => Math.floor(((m || 1) - 1) / 3) & 3;

  // ---------------------------------------------------------------- 着色 --
  const blank = new THREE.DataTexture(new Uint8Array([90, 120, 70, 255]), 1, 1); blank.needsUpdate = true;
  const U = {
    pmQ: { value: blank }, pmQ2: { value: blank }, pmM: { value: blank }, pmMix: { value: 0 }, pmK: { value: 1 }, pmT: { value: 0 }, pmWin: { value: 0 },
    pmR: { value: new THREE.Vector4(SHEET.x0, SHEET.zc, 1 / SHEET.w, SP / SHEET.h) }, pmTint: { value: new THREE.Vector3(1, 1, 1) },
    pmSel: { value: new THREE.Vector4(0, 0, 3, 0) }, pmMist: { value: new THREE.Vector3(0.6, 0.7, 0.7) }, pmEye: { value: new THREE.Vector3() }, pmFog: { value: new THREE.Vector3(1e5, 2e5, 0) }, pmNit: { value: 0 },
  };
  const PARS = `
uniform sampler2D pmQ, pmQ2, pmM;
uniform vec4 pmR, pmSel;
uniform vec3 pmTint, pmMist, pmEye, pmFog;
uniform float pmMix, pmK, pmT, pmWin, pmNit;
float pmH1( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float pmNs( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( pmH1( i ), pmH1( i + vec2( 1.0, 0.0 ) ), f.x ), mix( pmH1( i + vec2( 0.0, 1.0 ) ), pmH1( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
// 一个点在画家眼里落在哪里（地图坐标，已抹平高度）→ 画上的 uv
vec2 pmG( vec3 p ) { return vec2( p.x, - p.z + ( p.y - 1.0 ) * ${CT.toFixed(6)} ); }
vec2 pmU( vec2 g ) { return vec2( ( g.x - pmR.x ) * pmR.z, 0.5 - ( g.y - pmR.y ) * pmR.w ); }
vec3 pmAt( vec2 u, float b ) { vec3 c = texture2D( pmQ, u, b ).rgb; if ( pmMix > 0.0 ) c = mix( c, texture2D( pmQ2, u, b ).rgb, pmMix ); return c; }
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
		bk = mix( bk, bl * vec3( 0.98, 1.10, 0.66 ), smoothstep( 0.02, 0.14, bk.b - bk.r ) * ( 1.0 - pmWin ) );   // 不把河的蓝带到山坡上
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
    for (const k in U) mat.uniforms[k] = U[k];
    mat.fragmentShader = fs; mat.userData.pm = true; mat.needsUpdate = true;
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
  ];
  const tintU = { value: Array.from({ length: 10 }, () => new THREE.Vector4(1, 1, 1, 0)) };
  function treeMesh(texA, texB) {
    const a = bytes(store['cn-trees']), v = new DataView(a.buffer), n = a.length / 8, at = new Float32Array(n * 4), kd = new Float32Array(n);
    for (let i = 0; i < n; i++) { at[i * 4] = v.getUint16(i * 8, true) / 400 - 20; at[i * 4 + 2] = -(v.getUint16(i * 8 + 2, true) / 400 - 20); at[i * 4 + 1] = v.getInt16(i * 8 + 4, true) / 500; kd[i] = v.getUint8(i * 8 + 6); at[i * 4 + 3] = v.getUint8(i * 8 + 7) / 100; }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
    g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('kd', new THREE.InstancedBufferAttribute(kd, 1)); g.instanceCount = n;
    const mat = shader(`
attribute vec4 at; attribute float kd; uniform float pmK, pmT; uniform vec4 kt[10];
varying vec2 vUv; varying vec3 vW; varying float vS; flat varying vec4 vT;
void main() {
  float fx = fract( at.x * 7.31 ) < 0.5 ? position.x : 1.0 - position.x;
  vUv = vec2( ( mod( kd, 5.0 ) + fx * 0.98 + 0.01 ) / 5.0, ( floor( kd / 5.0 ) + 1.0 - position.y * 0.985 ) / 2.0 );
  vec3 R = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ), V = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] );
  vec3 up = normalize( mix( vec3( 0.0, 1.0, 0.0 ), V, 0.45 ) );
  float sw = sin( pmT * 1.3 + at.x + at.z ) * 0.05 * position.y * ( 1.0 - pmK );
  vW = at.xyz + at.w * ( ( position.x - 0.5 + sw ) * R + ( position.y - 0.03 ) * up );
  vS = 0.86 + 0.24 * fract( at.z * 5.17 ); vT = kt[ int( kd + 0.5 ) ];
  gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 );
}`.replace(/flat varying/g, 'varying'), `
uniform sampler2D tA, tB; varying vec2 vUv; varying vec3 vW; varying float vS; varying vec4 vT;
void main() {
  vec4 c = texture2D( tA, vUv ); if ( pmWin > 0.0 ) c = mix( c, texture2D( tB, vUv ), pmWin );
  if ( c.a < 0.42 ) discard;
  c.rgb /= max( c.a, 0.01 );
  float l = dot( c.rgb, vec3( 0.36, 0.50, 0.14 ) ), leaf = 1.0 - smoothstep( 0.80, 0.92, vUv.y * 2.0 - floor( vUv.y * 2.0 ) );
  vec3 t = mix( c.rgb, vec3( l ) * 1.05, vT.a * leaf ) * mix( vec3( 1.0 ), vT.rgb, leaf ) * vS;
  vec2 g = pmG( vW ); vec3 p = pmAt( pmU( g ), 0.0 );
  vec3 o = pmFar( pmDrift( t, g ) * pmTint * 1.04, vW );
  gl_FragColor = vec4( pmDim( mix( o, pmDrift( p, g ) * pmTint, pmK ), g ), 1.0 );
}`, { side: THREE.DoubleSide }, { tA: { value: texA }, tB: { value: texB || texA }, kt: tintU });
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.name = 'PmTrees'; m.renderOrder = -2;
    return m;
  }

  // 桥、关隘、旗：自己的顶点色加简单的明暗；paint = 画着的时候取画的颜色（看不出来），立起来才显出本色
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
  ${paint ? 'c = mix( c, vec3( 0.86, 0.90, 0.97 ) * ( 0.74 + 0.3 * sun ), pmWin * 0.75 * smoothstep( 0.4, 0.85, N.y ) ); c = mix( c, pmAt( pmU( g ), 0.0 ), pmK );' : 'c = min( pow( vC, vec3( 0.72 ) ) * ( 0.98 + 0.24 * sun ), 1.0 );'}
  gl_FragColor = vec4( pmDim( pmFar( pmDrift( c, g ) * pmTint, vW ), g ), 1.0 );
}`, { side: THREE.DoubleSide });
  }
  const isInk = o => o.name === 'outline' || (o.material && o.material.userData && o.material.userData.lpKind === 'outline');

  // ---------------------------------------------------------------- 城 --
  const TOWN = 1.42;                        // 城比实景大一圈：在画上一眼看得见，正好坐满城下的那片空地
  const CELL = 3.0, CX = 1.5, CY = 1.15;   // 一格画 = 3 × 3 个城的单位，城心在 (1.5, 1.15)（从左下）
  const townU = { tC: { value: blank }, tC2: { value: blank }, tD: { value: blank }, hot: { value: new THREE.Vector4(-1, 0, -1, 0) } };
  function cellOf(key) { const L = store.towns || [], i = L.indexOf(key); return i < 0 ? L.indexOf('han|0|0') : i; }
  // 画着的城：每座一张朝着画家的画
  function townSprites(list) {
    const P = [], T = [], I = [], X = [];
    list.forEach((c, i) => {
      const s = c.size, cx = c.cell % 10, cy = Math.floor(c.cell / 10);
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const u = (a * CELL - CX) * s, v = (b * CELL - CY) * s;
        P.push(c.x + u, c.y + v * CP, c.z - v * SP); T.push((cx + a) / 10, (cy + 1 - b) / 8); X.push(c.id);
      }
      I.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setAttribute('cid', new THREE.Float32BufferAttribute(X, 1)); g.setIndex(I);
    const mat = shader('attribute float cid; varying vec2 vUv; varying vec3 vW; varying float vId; void main() { vUv = uv; vId = cid; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }', `
uniform sampler2D tC, tC2; uniform vec4 hot; uniform float fade; varying vec2 vUv; varying vec3 vW; varying float vId;
vec4 get( float b ) { vec4 c = texture2D( tC, vUv, b ); if ( pmWin > 0.0 ) c = mix( c, texture2D( tC2, vUv, b ), pmWin ); return c; }
void main() {
  vec4 c = get( -0.3 ); vec2 g = pmG( vW );
  float me = abs( vId - hot.x ) < 0.5 ? hot.y : abs( vId - hot.z ) < 0.5 ? hot.w : 0.0;
  c.rgb = pmLamp( pmDrift( c.rgb, g ), vUv, pmTint ) * ( 1.0 + 0.10 * me );
  if ( pmNit > 0.01 ) { float h = smoothstep( 0.05, 0.9, get( 4.6 ).a ) * ( 1.0 - c.a ) * pmNit; c = vec4( c.rgb + vec3( 0.80, 0.46, 0.18 ) * h * 0.34, c.a + h * 0.12 ); }
  if ( me < 0.01 || abs( vId - hot.x ) > 0.5 ) c.rgb = pmDim( c.rgb, g );
  if ( me > 0.0 ) {
    // 沿着城墙的一圈柔光
    float w = get( 3.2 ).a * 0.6 + get( 4.4 ).a * 0.7, q = smoothstep( 0.06, 0.75, w ) * ( 1.0 - c.a ) * me * ( 0.86 + 0.14 * sin( pmT * 2.2 ) );
    c = vec4( c.rgb + vec3( 0.98, 0.84, 0.46 ) * q * 0.8, c.a + q * 0.42 );
  }
  gl_FragColor = c * fade;
}`, { transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, side: THREE.DoubleSide },
      Object.assign({ fade: { value: 1 } }, townU));
    const m = new THREE.Mesh(g, mat); m.name = 'PmTowns'; m.frustumCulled = false; m.renderOrder = 3;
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
attribute vec3 tone; attribute float cid; uniform vec2 cell; varying vec2 vUv; varying vec3 vW, vN, vTone; varying float vD, vId;
void main() {
  vec3 q = position; vec4 w = modelMatrix * instanceMatrix * vec4( q, 1.0 );
  vUv = vec2( ( cell.x + ( q.x + ${CX.toFixed(2)} ) / ${CELL.toFixed(2)} ) / 10.0, ( cell.y + 1.0 - ( q.y * ${CP.toFixed(6)} - q.z * ${SP.toFixed(6)} + ${CY.toFixed(2)} ) / ${CELL.toFixed(2)} ) / 8.0 );
  vD = ( q.y * ${SP.toFixed(6)} + q.z * ${CP.toFixed(6)} ) * 0.2 + 0.4;
  vW = w.xyz; vN = normalize( mat3( modelMatrix ) * mat3( instanceMatrix ) * normal ); vTone = tone; vId = cid;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
  const TOWN_FS = `
uniform sampler2D tC, tC2, tD; uniform vec4 hot; varying vec2 vUv; varying vec3 vW, vN, vTone; varying float vD, vId;
vec4 get( float b ) { vec4 c = texture2D( tC, vUv, b ); if ( pmWin > 0.0 ) c = mix( c, texture2D( tC2, vUv, b ), pmWin ); return c; }
void main() {
  vec3 N = normalize( vN ); vec2 g = pmG( vW );
  vec4 c = get( -0.3 ); vec3 paint = mix( pmAt( pmU( g ), 0.0 ), c.rgb / max( c.a, 0.02 ), smoothstep( 0.15, 0.75, c.a ) );
  // 画家看得见的面用画；看不见的（背面、被挡住的）用自己的颜色与明暗
  vec2 d2 = texture2D( tD, vUv ).rg; float d0 = d2.r + d2.g / 255.0, face = dot( N, vec3( 0.0, ${SP.toFixed(5)}, ${CP.toFixed(5)} ) );
  float see = smoothstep( 0.05, 0.28, face ) * smoothstep( -0.018, -0.006, vD - d0 ) * smoothstep( 0.35, 0.8, c.a );
  float sun = max( 0.0, dot( N, normalize( vec3( -0.52, 0.72, 0.46 ) ) ) ), sn = pmWin * smoothstep( 0.35, 0.8, N.y );
  vec3 own = vTone * mix( vec3( 0.50, 0.54, 0.62 ), vec3( 1.02, 0.96, 0.84 ), 0.25 + 0.75 * sun );
  own *= 0.90 + 0.2 * step( 0.5, fract( vW.y * 9.0 + pmNs( vW.xz * 6.0 ) * 0.5 ) ) * ( 1.0 - smoothstep( 0.5, 0.8, N.y ) );
  own = mix( own, vec3( 0.84, 0.89, 0.97 ) * ( 0.74 + 0.3 * sun ), sn * 0.75 );
  vec3 o = pmFar( mix( own, paint * mix( 1.0, 0.86 + 0.2 * sun, 0.6 * ( 1.0 - pmK ) ), max( see, pmK ) ), vW );
  o = pmLamp( o, vUv, pmTint );
  float me = abs( vId - hot.x ) < 0.5 ? hot.y : abs( vId - hot.z ) < 0.5 ? hot.w : 0.0;
  o = pmDrift( o, g ) * ( 1.0 + 0.10 * me ); if ( abs( vId - hot.x ) > 0.5 ) o = pmDim( o, g );
  gl_FragColor = vec4( o, 1.0 );
}`;
  // 每种城的模型各画一遍「画家看到的最前面」：三维时判断哪一面画得到
  function depthAtlas(models) {
    const R = SG.Gfx.renderer, C = 160, rt = new THREE.WebGLRenderTarget(C * 10, C * 8, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-CX, CELL - CX, CELL - CY, -CY, -50, 50);
    cam.position.set(0, SP * 10, CP * 10); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true);
    const mat = new THREE.ShaderMaterial({ vertexShader: `varying float vD; void main() { vD = ( position.y * ${SP.toFixed(6)} + position.z * ${CP.toFixed(6)} ) * 0.2 + 0.4; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }`,
      fragmentShader: 'varying float vD; void main() { float a = clamp( vD, 0.0, 0.9999 ) * 255.0; gl_FragColor = vec4( floor( a ) / 255.0, fract( a ), 0.0, 1.0 ); }', side: THREE.DoubleSide });
    const keepT = R.getRenderTarget(), auto = R.autoClear, col = new THREE.Color(), al = R.getClearAlpha(), sh = R.shadowMap.enabled; R.getClearColor(col);
    R.setRenderTarget(rt); R.setClearColor(0, 0); R.clear(); R.autoClear = false; R.shadowMap.enabled = false;
    for (const [cell, geo] of models) {
      const me = new THREE.Mesh(geo, mat); sc.add(me);
      // 纹理从上往下数（flipY = false）：第 0 行在 v = 0
      rt.viewport.set((cell % 10) * C, Math.floor(cell / 10) * C, C, C); cam.top = -CY; cam.bottom = CELL - CY; cam.updateProjectionMatrix();
      R.setRenderTarget(rt); R.render(sc, cam); sc.remove(me);
    }
    R.setRenderTarget(keepT); R.autoClear = auto; R.setClearColor(col, al); R.shadowMap.enabled = sh; mat.dispose();
    return rt;
  }

  // ---------------------------------------------------------------- 行旅、舟船、飞鸟、云 --
  const MAXS = 220, sbuf = new Float32Array(MAXS * 12);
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
  // 军旗：旗杆 + 随风的旗面（势力色），朝着镜头
  function bannerMesh(col) {
    const g = new THREE.PlaneGeometry(1, 1, 10, 1);
    const m = new THREE.Mesh(g, shader(`
uniform float pmT; varying vec2 q;
void main() {
  q = uv; vec3 R = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ), V = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] );
  vec3 w = modelMatrix[3].xyz + R * ( uv.x * 1.7 - 0.06 ) + V * ( uv.y * 3.0 + sin( uv.x * 7.0 - pmT * 9.0 ) * 0.10 * uv.x );
  gl_Position = projectionMatrix * viewMatrix * vec4( w, 1.0 ); gl_Position.z -= 0.004 * gl_Position.w;
}`, `
uniform vec3 col; uniform float a; varying vec2 q;
void main() {
  vec2 p = vec2( q.x * 1.7 - 0.06, q.y * 3.0 ); float s = 0.0; vec3 c = vec3( 0.0 );
  float sw = sin( q.x * 7.0 - pmT * 9.0 );
  if ( abs( p.x ) < 0.045 ) { s = 1.0; c = vec3( 0.36, 0.22, 0.12 ) * ( 1.0 - p.x * 8.0 ); if ( p.y > 2.86 ) c = vec3( 0.95, 0.76, 0.32 ); }
  else if ( p.x > 0.0 && p.y > 1.55 + 0.30 * max( 0.0, 0.5 - abs( p.x - 1.62 ) ) && p.y < 2.75 && p.x < 1.58 - 0.38 * ( 1.0 - abs( ( p.y - 2.15 ) / 0.6 ) ) ) {
    s = 1.0; float e = min( min( p.y - 1.55, 2.75 - p.y ), p.x );
    c = col * ( 0.86 + 0.22 * sw ); if ( e < 0.09 ) c = mix( c, vec3( 0.96, 0.82, 0.46 ), 0.75 );
    float r = length( p - vec2( 0.62, 2.15 ) ); if ( r < 0.30 && r > 0.21 ) c = mix( c, vec3( 0.99, 0.92, 0.72 ), 0.8 );
  }
  if ( s < 0.5 ) discard;
  gl_FragColor = vec4( c * pmTint, 1.0 ) * a;
}`, { transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthWrite: false, side: THREE.DoubleSide }, { col: { value: new THREE.Vector3(col.r, col.g, col.b) }, a: { value: 0 } }));
    m.frustumCulled = false; m.renderOrder = 7;
    return m;
  }
  function plan(map) {
    seed = 11;
    const roads = (map._roadLines || []).map(L => (Array.isArray(L) ? L : L.pts || L.xy || [])).map(L => (typeof L[0] === 'number' ? L.reduce((o, v, i) => (i & 1 ? o[o.length - 1].push(v) : o.push([v]), o), []) : L.map(p => [p[0] !== undefined ? p[0] : p.x, p[1] !== undefined ? p[1] : p.z]))).filter(L => L.length > 1);
    const inside = p => p[0] > SHEET.x0 + 4 && p[0] < SHEET.x1 - 4 && p[1] > SHEET.z0 + 4 && p[1] < SHEET.z1 - 4;
    const RL = roads.map(len), kinds = [['cart0', 0.78, 0.42], ['van', 1.25, 0.4], ['foot', 1.1, 0.36], ['horse', 1.2, 0.8], ['rider', 0.8, 1.3]];
    const road = [];
    const N = Math.min(26, roads.length);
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
    boats.sort((a, b) => b.length - a.length).slice(0, 14).forEach((L, i) => { const D = len(L); for (let k = 0; k < (L.length > 40 ? 2 : 1); k++) river.push({ L, D, s: rnd() * 50, v: rr(0.25, 0.5), n: ['boat', 'raft', 'fisher', 'boat', 'net'][(i + k) % 5], w: 0.95 }); });
    const ships = [], sea = (x, z) => map.surfaceY(x, z) < -1.2;
    for (let i = 0; i < 400 && ships.length < 11; i++) { const x = rr(SHEET.x0 + 6, SHEET.x1 - 6), z = rr(SHEET.z0 + 6, SHEET.z1 - 6), a = rr(2, 5), b = rr(1.5, 3.5); if (!sea(x, z) || !sea(x + a, z) || !sea(x - a, z) || !sea(x, z + b) || !sea(x, z - b) || ships.some(s => Math.hypot(s[0] - x, s[1] - z) < 9)) continue; const n = ['junk', 'ship', 'fisher', 'junk', 'boat'][ships.length % 5]; ships.push([x, z, a, b, rr(0.05, 0.09), n, n === 'junk' ? 2.1 : n === 'ship' ? 1.9 : 1.2]); }
    const farm = [];
    for (let i = 0; i < 700 && farm.length < 22; i++) { const x = rr(4, 112), z = rr(6, 96), t = map.terrainInfo(x, z); if ((t.farm || 0) > 0.6 && !t.water && map._cityNearDist(x, z) > 3.6 && !farm.some(f => Math.hypot(f[0] - x, f[1] - z) < 4)) farm.push([x, z]); }
    const cloud = Array.from({ length: 12 }, (_, i) => [rnd() * 190, rr(SHEET.z0 + 4, SHEET.z1 - 4), rr(9, 13), rr(12, 22), rr(0.30, 0.7), [1, 3, 0, 2, 3, 1, 0, 3, 2, 1, 0, 3][i]]);
    const flock = Array.from({ length: 7 }, () => [rr(0, 116), rr(6, 96), rr(5, 9), rr(4, 6.5), rr(2.2, 3.1)]);
    const mist = [];
    for (let i = 0; i < 500 && mist.length < 10; i++) { const x = rr(-12, 120), z = rr(-6, 104); if (map.surfaceY(x, z) > 3.4 && !mist.some(m => Math.hypot(m[0] - x, m[1] - z) < 14)) mist.push([x, z, map.surfaceY(x, z) * 0.7 + 0.6, rr(8, 14)]); }
    const smoke = [];
    for (const c of map.cities.values()) smoke.push([c.mapX - 0.7 * c.size, c.pos.y + 0.9, c.mapY - 0.1, c.mapX % 7], [c.mapX + 0.6 * c.size, c.pos.y + 0.9, c.mapY - 0.35, c.mapY % 5]);
    const edge = Array.from({ length: 38 }, (_, i) => { const a = i / 38 * 6.283; return [56 + Math.cos(a) * rr(78, 90), 50 + Math.sin(a) * rr(66, 78), rr(1, 5), rr(26, 42), [0, 4, 3, 4][i % 4]]; });
    return { road, river, ships, farm, cloud, flock, mist, smoke, edge };
  }

  // ================================================================ 主体 ==
  const PM = {
    put, U, ready: false, m: 0, want: 0, _map: null, _turn: null, _h: 45, _sel: -1, _hov: -1, _glow: 0, _hg: 0, _cbs: [], SHEET,
    get active() { const r = this._map && this._map.root; return !!(this.ready && r && r.visible && r.parent); },
    get flat() { return this.m === 0; },
    supports(region) { return region !== 'world' && typeof createImageBitmap === 'function' && !SG.noPaint && !/[?&]paint=0/.test(location.search) && SG.Gfx.renderer.capabilities.isWebGL2; },
    async prepare(region, month) {
      this.ready = false;
      if (!this.supports(region)) return false;
      try {
        const q = seasonOf(month);
        const [, , t] = await Promise.all([file('base'), file('towns0'), sheet(q)]);
        this._q = this._q2 = q; U.pmQ.value = U.pmQ2.value = t; U.pmMix.value = 0; U.pmWin.value = q === 3 ? 1 : 0;
        if (!this._tx) {
          const [mask, trees, life, towns] = await Promise.all([picture('cn-mask', { mip: false }), picture('trees', { alpha: true }), picture('life', { alpha: true }), picture('towns0', { alpha: true })]);
          this._tx = { mask, trees, life, towns }; U.pmM.value = mask; townU.tC.value = townU.tC2.value = towns;
        }
        if (q === 3) await this._snow();
        this._art = true;
        return true;
      } catch (e) { console.warn('paint-map: ' + (e && e.message)); return false; }
    },
    async _snow() {
      if (this._tx.snow) return;
      await file('towns1');
      const [a, b] = await Promise.all([picture('towns1', { alpha: true }), picture('trees-w', { alpha: true })]);
      this._tx.snow = a; this._tx.treesW = b; townU.tC2.value = a;
      if (this.trees) this.trees.material.uniforms.tB.value = b;
    },
    attach(map) {
      this.detach();
      if (!this._art || !map || !map.root || map.region === 'world') return false;
      const root = map.root, g = this.group = new THREE.Group(); g.name = 'Painting';
      this._map = map; map._painted = true;
      const hid = this._hid = new THREE.Group(); hid.name = 'PmHidden'; hid.visible = false;
      const only3 = this._only3 = [];
      const wm = this._wm = waterMaterial(), pm3 = propMaterial(true), pmF = propMaterial(false); pmF.transparent = true;
      for (const c of root.children.slice()) {
        if (/^(Trees|TreeSprites|Rocks|RocksFar|Shrubs|ShrubsFar|Villages|VillagesFar|Roads|Grass|Flowers|Cities|CitiesFar|SelectRing|Cloud|CityGlow)$/.test(c.name)) { hid.add(c); continue; }
        if (/^(Terrain|SeaBed|Water|WaterFar|Bridges|Passes)$|^LPProp/.test(c.name)) only3.push(c);
        if (/^Water/.test(c.name)) c.traverse(o => { if (o.isMesh) o.material = wm; });
        if (/^(Bridges|Passes)$|^LPProp/.test(c.name)) c.traverse(o => { if (!o.isMesh) return; if (isInk(o)) o.visible = false; else if (o.geometry.attributes.color) o.material = pm3; });
      }
      root.add(hid);
      patchTerrain(map._lod && map._lod.mat);
      if (map._lod) map._lod.group.traverse(o => { if (o.isMesh) o.castShadow = false; });
      // 画
      const fg = new THREE.BufferGeometry(), y = 1, a = SHEET.x0, b = SHEET.x1, c = -SHEET.z0, d = -SHEET.z1;
      fg.setAttribute('position', new THREE.Float32BufferAttribute([a, y, c, b, y, c, a, y, d, b, y, d], 3)); fg.setIndex([0, 1, 2, 2, 1, 3]);
      const flat = this._flat = new THREE.Mesh(fg, flatMaterial()); flat.frustumCulled = false; flat.renderOrder = -1000; flat.name = 'PmSheet'; g.add(flat);
      this.trees = treeMesh(this._tx.trees, this._tx.treesW); g.add(this.trees);
      // 城
      const CA = SG.CultureArt, towns = [], kinds = new Map();
      for (const cv of map.cities.values()) {
        const cu = CA.cultureOfCity(cv.city), cap = CA.isCapital(cv.city, cu), mo = CA.model(cu, cap, cv.city, { size: cv.size, lod: 'near' }), cell = cellOf(mo.key.replace('|near', ''));
        const t = { cv: { cu, cap, city: cv.city, size: cv.size }, id: cv.city.id, x: cv.mapX, y: cv.pos.y, z: -cv.mapY, size: cv.size * TOWN, cell };
        towns.push(t);
        const k = mo.key; if (!kinds.has(k)) kinds.set(k, { mo, cell, list: [] }); kinds.get(k).list.push(t);
      }
      towns.sort((p, q) => p.z - q.z);
      this._towns = new Map(towns.map(t => [t.id, t]));
      this.sprites = townSprites(towns); g.add(this.sprites);
      const solid = this.solid = new THREE.Group(); solid.name = 'PmSolid'; g.add(solid);
      const seen = [], mt = new THREE.Matrix4(), qt = new THREE.Quaternion();
      this._kinds = [];
      for (const k of kinds.values()) {
        const n = k.list.length, c0 = k.list[0].cv, geo = townGeometry(k.mo), far = townGeometry(CA.model(c0.cu, c0.cap, c0.city, { size: c0.size, lod: 'far' }));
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
      this._plan = plan(map); this.life = lifeMesh(this._tx.life); g.add(this.life);
      if (map._rings) {
        // 归属：城下一圈柔光（势力色），不画线
        const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'), gr = x.createRadialGradient(64, 64, 20, 64, 64, 63);
        gr.addColorStop(0, 'rgba(255,255,255,.1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.2)'); gr.addColorStop(0.72, 'rgba(255,255,255,.95)'); gr.addColorStop(0.84, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
        const rm = this._ringMat = map._rings.material = map._rings.material.clone(); rm.map = new THREE.CanvasTexture(cv);
      }
      for (const ch of root.children) if (ch.name === 'Flags') ch.traverse(o => { if (!o.isMesh || !o.material) return; if (isInk(o)) o.visible = false; else { o.material = pmF; o.renderOrder = 4; o.castShadow = false; } });
      root.add(g);
      this.ready = true; this.m = this.want = this._pref3() ? 1 : 0; this._turn = null; this._tone(0); this._show();
      return true;
    },
    detach() {
      if (!this._map) return;
      this.ready = false; this._map._painted = false; this._map = null;
      if (this._depth) { this._depth.dispose(); this._depth = null; }
      if (this.group) { if (this.group.parent) this.group.parent.remove(this.group); this.group.traverse(o => { if (o.isMesh) { o.geometry.dispose(); if (o.material.dispose) o.material.dispose(); } }); this.group = null; }
    },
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
      if (instant) { this.m = this.want; this._turn = null; if (rig) { rig.tilt = 0; if (!to3) rig.yaw = rig.desiredYaw = 0; } }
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
      const max = Math.min(SHEET.h * 0.985, SHEET.w * 0.985 / asp) / k, min = mix(33, 15, s);
      const H = Math.min(rig.distance, max) * k, mx = Math.max(0, (SHEET.w - H * asp) / 2), mz = Math.max(0, (SHEET.h - H) / 2 / SP);
      return { min, max: mix(max, Math.min(max, 120), s), x0: 56 - mx, x1: 56 + mx, z0: 50 - mz, z1: 50 + mz };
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
      const D = len(L), sea = !!lane, w = { L, D, sea, t: 0, a: 0, flag: bannerMesh(SG.Gfx.color(color)) };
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
      if (id !== this._hov) { this._hov = id; SG.Gfx.renderer.domElement.style.cursor = id >= 0 ? 'pointer' : ''; }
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
      const f = 1 - smooth(0.0, 0.10, this.m); this.sprites.visible = f > 0.002; this.sprites.material.uniforms.fade.value = f;
      U.pmK.value = 1 - smooth(0.05, 0.62, this.m);
    },
    season(month, instant) {
      const q = seasonOf(month);
      if (!this._art || q === this._q2 || this._busy) return;
      this._busy = true;
      Promise.all([sheet(q), q === 3 ? this._snow() : null]).then(([t]) => { U.pmQ2.value = t; this._q2 = q; if (instant) { U.pmMix.value = 1; } }, () => {}).then(() => { this._busy = false; });
    },
    _tone(dt) {
      // 换季：两幅画交叠约三秒
      if (this._q2 !== this._q) {
        U.pmMix.value = Math.min(1, U.pmMix.value + dt / 3);
        if (U.pmMix.value >= 1) {
          U.pmQ.value = U.pmQ2.value; const old = this._q; this._q = this._q2; U.pmMix.value = 0;
          for (const k of Object.keys(sheets)) if (+k !== this._q && +k !== ((this._q + 1) & 3)) { sheets[k].then(t => t.dispose(), () => {}); delete sheets[k]; }
          void old;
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
      if (mo) { this.season(mo); if (mo % 3 === 0 && this._ahead !== mo) { this._ahead = mo; const nx = (seasonOf(mo) + 1) & 3; setTimeout(() => { if (!sheets[nx]) file('cn' + nx).catch(() => {}); }, 4000); } }
      if (this._turn) {
        const t = this._turn; t.t = Math.min(1, t.t + dt / t.d); const e = t.t * t.t * (3 - 2 * t.t);
        rig.yaw = rig.desiredYaw = t.y * (1 - e); rig.tilt = t.p * (1 - e);
        if (t.t >= 1) { this._turn = null; rig.tilt = 0; rig.yaw = rig.desiredYaw = 0; }
      } else if (this.m !== this.want) { const v = dt / 1.7; this.m = this.want > this.m ? Math.min(this.want, this.m + v) : Math.max(this.want, this.m - v); this._show(); }
      if (this.m === 0 && !this._turn) { rig.yaw = rig.desiredYaw = 0; rig.tilt = 0; }
      this._clear(rig, dt);
      this._tone(dt);
      this._point(rig);
      // 选中与指着的城
      const sel = this._towns.has(this._sel) ? this._sel : -1, hov = this._hov !== sel && this._towns.has(this._hov) ? this._hov : -1, H = townU.hot.value;
      if (sel >= 0 && H.x !== sel) { H.x = sel; this._glow = Math.min(this._glow, 0.25); }
      if (hov >= 0 && H.z !== hov) { H.z = hov; this._hg = 0; }
      this._glow += ((sel >= 0 ? 1 : 0) - this._glow) * (1 - Math.exp(-dt * 6)); this._hg += ((hov >= 0 ? 0.6 : 0) - this._hg) * (1 - Math.exp(-dt * 9));
      if (sel < 0 && this._glow < 0.004) { this._glow = 0; H.x = -1; } if (hov < 0 && this._hg < 0.004) { this._hg = 0; H.z = -1; }
      H.y = this._glow; H.w = this._hg;
      const S = this._towns.get(H.x); if (S) U.pmSel.value.set(S.x, -S.z + (S.y - 1) * CT, 3.4 * S.size, this._glow); else U.pmSel.value.w = 0;
      // 雾：按镜头在三维视图里该在的位置算（画里镜头其实退到很远）
      const s = ease(this.m), eye = SG.Gfx.eye; if (eye) U.pmEye.value.copy(eye);
      U.pmFog.value.set(rig.distance * 1.5 + 14, rig.distance * 3.2 + 90, 0.85 * smooth(0.25, 1, s));
      if (this.m > 0) this._lod(rig);
      this._life(rig, s);
      void map;
    },
    _life(rig, s) {
      const t = U.pmT.value, P = this._plan, map = this._map, near = smooth(30, 62, rig.distance), glow = this._glow, win = U.pmWin.value;
      const ry = rig.yaw * M.deg2rad * s, rx = Math.cos(ry), rz = -Math.sin(ry), dir = (x, z) => (x * rx + z * rz >= 0 ? 1 : -1);
      const HX = rig.distance * 0.62 * (SG.Gfx.camera.aspect || 1.7) * 0.5 + 8, HZ = rig.distance * 0.62 + 10, cx = rig.target.x, cz = -rig.target.z, on = (x, z, r) => s > 0.1 || (Math.abs(x - cx) < HX + (r || 0) && Math.abs(z - cz) < HZ + (r || 0));
      list = [];
      const put1 = (x, y, z, w, n, al, f, an, bias) => { if (list.length < MAXS && al > 0.01 && on(x, z, w)) list.push([x, y, z, w, LIFE[n], al, f || 1, an === undefined ? 0.06 : an, bias === undefined ? 0.0006 : bias]); };
      const town = (x, z) => { const d = map._cityNearDist(x, z); return smooth(1.9, 2.9, d); };
      for (const c of P.road) { const [x, z, u, v] = along(c.L, c.D, c.s + t * c.v), fr = (t * (c.v > 0.7 ? 5.2 : 2.6) + c.s) % 2 < 1 ? 0 : 1, one = c.n === 'cart0'; put1(x, Math.max(0.2, map.surfaceY(x, z)) + 0.02 + (one && fr ? 0.015 : 0), z, c.w, one ? 'cart0' : c.n + fr, town(x, z), dir(u, v)); }
      for (const w of this._armies) {
        const T = w.D[w.D.length - 1], k = w.t * w.t * (3 - 2 * w.t), n = w.sea ? 3 : 4, gap = w.sea ? 1.5 : 1.15, vis = Math.min(1, w.t / 0.08, (1 - w.t) / 0.06);
        for (let i = 0; i < n; i++) {
          const d = clamp(k * (T + gap * (n - 1)) - i * gap, 0, T), [x, z, u, v] = along(w.L, w.D, Math.min(d, T - 0.01)), y = Math.max(w.sea ? 0 : 0.2, map.surfaceY(x, z)) + 0.03, fr = (t * 6 + i * 0.7) % 2 < 1 ? 0 : 1;
          put1(x, y, z, w.sea ? 2.3 : i ? 1.75 : 1.7, w.sea ? 'ship' : i ? 'foot' + fr : 'horse' + fr, vis, dir(u, v), 0.06, 0.002);
          if (!i) { w.flag.position.set(x, y, -z); w.flag.material.uniforms.a.value = vis; }
        }
      }
      for (const b of P.river) { const [x, z, u, v] = along(b.L, b.D, b.s + t * b.v); put1(x, 0.02 + Math.sin(t * 1.7 + b.s) * 0.02, z, b.w, b.n, town(x, z), dir(u, v)); }
      for (const [x, z, a, b, v, n, w] of P.ships) { const q = t * v + x; put1(x + Math.cos(q) * a, Math.sin(t * 1.4 + z) * 0.04, z + Math.sin(q) * b, w, n, 1, dir(-Math.sin(q) * a, Math.cos(q) * b)); }
      if (win < 1) P.farm.forEach(([x, z], i) => { const q = (t * 0.22 + i * 3.1) % 5, b = q > 2.5, p = x + (b ? 5 - q : q) - 1.25; put1(p, map.surfaceY(p, z), z, 0.85, 'plow' + ((t * 1.6 + i) % 2 < 1 ? 0 : 1), 1 - win, dir(b ? -1 : 1, 0)); });
      for (const [x, y, z, i] of P.smoke) for (let j = 0; j < 2; j++) { const f = (t * 0.09 + i * 0.37 + j * 0.5) % 1; put1(x + f * 0.9, y + f * 2.0, z, 0.3 + f * 1.5, 'cloud' + (j ? 2 : 5), Math.sin(f * 3.14) * 0.32, j ? 1 : -1, 0.3, 0.003); }
      P.flock.forEach(([x, z, r, h, w], i) => { const a = t * 0.16 * (i & 1 ? -1 : 1) + x, g = i & 1 ? -1 : 1, u = -Math.sin(a) * g, v = Math.cos(a) * g; put1(x + Math.cos(a) * r, h + Math.sin(t * 0.7 + i) * 0.3, z + Math.sin(a) * r, w, 'flock' + ((t * 2.1 + i * 0.3) % 1 < 0.5 ? 0 : 1), 0.96, dir(u, v), 0.4, 0.004); });
      P.mist.forEach(([x, z, y, w], i) => put1(x + Math.sin(t * 0.05 + i) * 2, y, z, w, 'cloud' + (i & 1 ? 4 : 0), (0.26 + 0.14 * Math.sin(t * 0.21 + i * 2)) * (1 - 0.5 * glow), i & 1 ? 1 : -1, 0.35, 0.002));
      for (const [x, z, y, w, v, n] of P.cloud) { const X = (x + t * v) % 190 - 39; put1(X, y, z, w, 'cloud' + n, mix(0.05, 0.62, near) * (1 - glow * 0.85) * Math.min(1, (151 - X) / 18, (X + 39) / 18), n & 1 ? 1 : -1, 0.3, 0); }
      if (s > 0) for (const [x, z, y, w, n] of P.edge) put1(x + Math.sin(t * 0.1 + x) * 2, y, z, w, 'cloud' + n, s * 0.9, x > 56 ? 1 : -1, 0.3, 0);
      const cam = SG.Gfx.camera.matrixWorldInverse.elements;
      for (const l of list) l.d = cam[2] * l[0] + cam[6] * l[1] - cam[10] * l[2];
      list.sort((a, b) => a.d - b.d);
      list.forEach((l, i) => { const o = i * 12, R = l[4]; sbuf[o] = l[0]; sbuf[o + 1] = l[1]; sbuf[o + 2] = -l[2]; sbuf[o + 3] = l[3]; sbuf[o + 4] = R[0]; sbuf[o + 5] = R[1]; sbuf[o + 6] = R[2]; sbuf[o + 7] = R[3]; sbuf[o + 8] = l[5]; sbuf[o + 9] = l[6]; sbuf[o + 10] = l[7]; sbuf[o + 11] = l[8]; });
      const L = this.life; L.geometry.instanceCount = list.length; L.userData.ib.needsUpdate = true; L.material.depthTest = this.m > 0;
    },
  };
  SG.PaintMap = PM;
})();
