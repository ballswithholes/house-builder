'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 大地
     海岸、江河、山势、气候取自真实的地理资料，预先烘成几张控制图；画面由十几种手绘的地面（草地、田、林、岩、沙、雪、水……）
     按控制图现场拼成，所以拉到多近岸线都是圆滑的，换季只换几张画，平视与俯视是同一片地。

     SG.Land.put(key, value)          art/land/*.js 用它交数据（file:// 下 WebGL 只能用内嵌的图）
     SG.Land.load(region)             → Promise<L>   'china' | 'world'；L：控制图、道路、航线、桥、江河
     SG.Land.materials(q)             → Promise      手绘地面（q = 0…3 春夏秋冬）
     L.surfaceY(x, y) L.waterDist(x, y) L.at(图, 通道, x, y) L.info(x, y)
     SG.Land.build(L)                 → { group, update(dt), season(q, instant), dispose() }
     SG.Land.U / PARS / shader()      地图上各种画法共用的变量与函数（paint-map.js 也用）
   控制图（每格 0.4；b、c、h 每格 0.8）：a = 到水边的有号距离、城基、水深；b = 林、田、岩；c = 干湿、寒热（0 寒 … 1 热）、冬雪（> 0.5 终年）；
   n = 法线与山谷的明暗；h = 高度（16 位）
   ========================================================================== */
(function () {
  const SG = window.SG, M = SG.M;
  const P0 = 52 * Math.PI / 180, SP = Math.sin(P0), CP = Math.cos(P0), CT = CP / SP;   // 画家的角度
  const store = {}, files = {}, lands = {};
  const clamp = M.clamp, smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  const lean = () => SG.isTouch || (navigator.deviceMemory && navigator.deviceMemory <= 4) || SG.Gfx.renderer.capabilities.maxTextureSize < 8192;

  // ---------------------------------------------------------------- 取图 --
  function put(k, v) { store[k] = v; }
  function file(name, dir) {
    let p = (dir || 'art/land/') + name;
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
  function bitmap(key, alpha) {
    const d = store[key], i = d.indexOf(',');
    return createImageBitmap(new Blob([bytes(d.slice(i + 1))], { type: d.slice(5, d.indexOf(';')) }), { premultiplyAlpha: alpha ? 'premultiply' : 'none', colorSpaceConversion: 'none' });
  }
  async function picture(key, o) {
    o = o || {};
    const bm = await bitmap(key, o.alpha), t = new THREE.Texture(bm);
    t.flipY = false; t.premultiplyAlpha = false; t.generateMipmaps = o.mip !== false;
    t.minFilter = o.mip === false ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = Math.min(o.aniso || 1, SG.Gfx.renderer.capabilities.getMaxAnisotropy());
    t.needsUpdate = true;
    SG.Gfx.renderer.initTexture(t);
    if (bm.close) bm.close();
    return t;
  }

  // ---------------------------------------------------------------- 纹理噪声：着色器与摆放树木用同一张，林的边与树才对得上 --
  const NZ = 256, noiseA = new Uint8Array(NZ * NZ * 4);
  (function () {
    let s = 20011; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    [16, 8, 4, 2].forEach((c, k) => {
      const n = NZ / c, g = Float32Array.from({ length: n * n }, rnd);
      for (let j = 0; j < NZ; j++) for (let i = 0; i < NZ; i++) {
        const x = i / c, y = j / c, a = Math.floor(x), b = Math.floor(y); let u = x - a, v = y - b; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
        const p = (q, r) => g[(r % n) * n + q % n], top = p(a, b) * (1 - u) + p(a + 1, b) * u, bot = p(a, b + 1) * (1 - u) + p(a + 1, b + 1) * u;
        noiseA[(j * NZ + i) * 4 + k] = Math.round((top * (1 - v) + bot * v) * 255);
      }
    });
  })();
  const ZK = 1 / 36;                                                     // 噪声图铺满 36 个单位
  function nz(x, y, k) {
    let u = x * ZK * NZ - 0.5, v = y * ZK * NZ - 0.5; const a = Math.floor(u), b = Math.floor(v); u -= a; v -= b;
    const g = (i, j) => noiseA[((j & 255) * NZ + (i & 255)) * 4 + k];
    return ((g(a, b) * (1 - u) + g(a + 1, b) * u) * (1 - v) + (g(a, b + 1) * (1 - u) + g(a + 1, b + 1) * u) * v) / 255;
  }
  const nMix = (x, y) => nz(x, y, 0) * 0.45 + nz(x, y, 1) * 0.35 + nz(x, y, 2) * 0.2 - 0.5;

  // ---------------------------------------------------------------- 共用的变量与函数 --
  const dot1 = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); dot1.needsUpdate = true;
  const nTex = new THREE.DataTexture(noiseA, NZ, NZ); nTex.wrapS = nTex.wrapT = THREE.RepeatWrapping; nTex.magFilter = THREE.LinearFilter; nTex.minFilter = THREE.LinearMipmapLinearFilter; nTex.generateMipmaps = true; nTex.needsUpdate = true;
  const U = {
    pmK: { value: 1 }, pmT: { value: 0 }, pmWin: { value: 0 }, pmTint: { value: new THREE.Vector3(1, 1, 1) }, pmSel: { value: new THREE.Vector4(0, 0, 3, 0) },
    pmMist: { value: new THREE.Vector3(0.6, 0.7, 0.7) }, pmEye: { value: new THREE.Vector3() }, pmFog: { value: new THREE.Vector3(1e5, 2e5, 0) }, pmNit: { value: 0 }, pmWar: { value: 0 }, pmSun: { value: new THREE.Vector4(-0.857, -0.357, 1, 0) }, pmSunC: { value: new THREE.Vector3(1, 0.86, 0.6) },
    lZ: { value: nTex }, lC: { value: dot1 }, lR: { value: new THREE.Vector4(0, 0, 1, 1) },
  };
  const PARS = `
uniform sampler2D lZ, lC;
uniform vec4 lR, pmSel, pmSun;
uniform vec3 pmTint, pmMist, pmEye, pmFog, pmSunC;
uniform float pmK, pmT, pmWin, pmNit, pmWar;
// 一个点在画家眼里落在哪里（地图坐标，已抹平高度）
vec2 pmG( vec3 p ) { return vec2( p.x, - p.z + ( p.y - 1.0 ) * ${CT.toFixed(6)} ); }
vec2 lU( vec2 g ) { return vec2( ( g.x - lR.x ) * lR.z, ( lR.y - g.y ) * lR.w ); }
// 沙盘：天下之外离边多远、四周的云散开了多少、盘里的细沙（耙出浅浅的纹）
float pmOut( vec2 g ) { vec2 u = lU( g ); return length( max( max( - u, u - 1.0 ), 0.0 ) / lR.zw ); }
float pmPart( vec2 g ) { if ( pmWar <= 0.0 ) return 0.0; vec4 n = texture2D( lZ, g * 0.0021 + vec2( pmT * 0.002, 0.0 ) ); return smoothstep( 0.0, 0.62, pmWar * 2.25 - ( n.r * 0.6 + n.g * 0.4 ) * 0.62 - 1.0 * min( 1.0, pmOut( g ) * 0.0042 ) ); }
vec3 pmSand( vec2 g ) { vec4 n = texture2D( lZ, g * 0.031 ), f = texture2D( lZ, g * 0.21 ); vec2 u = lU( g ), q = min( u, 1.0 - u ) / lR.zw; float e = min( q.x, q.y ) + ( texture2D( lZ, g * 0.0063 ).r - 0.5 ) * 9.0; return vec3( 0.80, 0.63, 0.40 ) * ( 0.86 + 0.16 * n.r + 0.10 * ( f.r - 0.5 ) + 0.075 * sin( e * 1.55 ) * smoothstep( 26.0, 9.0, e ) ); }
float pmNs( vec2 p ) { return texture2D( lZ, p * 0.0625 ).r; }
// 冬天这里雪有多厚
float pmWn( vec2 g ) { return pmWin <= 0.0 ? 0.0 : pmWin * smoothstep( 0.25, 0.75, min( 1.0, texture2D( lC, lU( g ) ).b * 2.0 ) ); }
// 云影慢慢移过大地
vec3 pmDrift( vec3 c, vec2 g ) { vec4 n = texture2D( lZ, g * 0.0036 + vec2( pmT * 0.0019, pmT * 0.0008 ) ); return c * mix( 0.87, 1.04, smoothstep( 0.30, 0.60, n.r * 0.65 + n.g * 0.35 ) ); }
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
  const BLEND = { transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthWrite: false, side: THREE.DoubleSide };

  // ---------------------------------------------------------------- 控制图 --
  async function load(region) {
    if (lands[region]) return lands[region];
    const p = lands[region] = (async () => {
      await file(region);
      const meta = store[region], L = { region, meta, r: meta.r, x0: meta.x0, z1: meta.z1, nx: meta.nx, nz: meta.nz }, cv = document.createElement('canvas');
      L.x1 = L.x0 + L.nx * L.r; L.z0 = L.z1 - L.nz * L.r;
      for (const k of ['a', 'b', 'c', 'n', 'h']) {
        const bm = await bitmap(region + '-' + k); cv.width = bm.width; cv.height = bm.height;
        const x = cv.getContext('2d', { willReadFrequently: true }); x.globalCompositeOperation = 'copy'; x.drawImage(bm, 0, 0);
        const d = x.getImageData(0, 0, bm.width, bm.height).data; L[k] = { w: bm.width, h: bm.height, d };
        if (k === 'h') {
          const f = new Float32Array(bm.width * bm.height), hf = new Uint16Array(f.length); let top = 0;
          for (let i = 0; i < f.length; i++) { f[i] = ((d[i * 4] << 8) + d[i * 4 + 1]) / 65535 * 16 - 4; hf[i] = THREE.DataUtils.toHalfFloat(f[i]); if (f[i] > top) top = f[i]; }
          L.H = f; L.top = top; L.h.d = null;
          L.tH = new THREE.DataTexture(hf, bm.width, bm.height, THREE.RedFormat, THREE.HalfFloatType);
        } else L['t' + k] = new THREE.DataTexture(d, bm.width, bm.height);
        const t = k === 'h' ? L.tH : L['t' + k]; t.magFilter = THREE.LinearFilter; t.minFilter = k === 'h' ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter; t.generateMipmaps = k !== 'h'; t.needsUpdate = true;
        delete store[region + '-' + k]; if (bm.close) bm.close();
      }
      Object.assign(L, SAMPLE);
      return L;
    })().catch(e => { delete lands[region]; throw e; });
    return p;
  }
  const SAMPLE = {
    at(m, k, x, y) {
      const g = this[m]; let u = (x - this.x0) / (this.nx * this.r) * g.w - 0.5, v = (this.z1 - y) / (this.nz * this.r) * g.h - 0.5;
      u = clamp(u, 0, g.w - 1.001); v = clamp(v, 0, g.h - 1.001); const i = u | 0, j = v | 0, o = (j * g.w + i) * 4 + k, w = g.w * 4, d = g.d; u -= i; v -= j;
      return ((d[o] * (1 - u) + d[o + 4] * u) * (1 - v) + (d[o + w] * (1 - u) + d[o + w + 4] * u) * v) / 255;
    },
    surfaceY(x, y) {
      const W = this.h.w, N = this.h.h, H = this.H; let u = clamp((x - this.x0) / (this.r * 2) - 0.5, 0, W - 1.001), v = clamp((this.z1 - y) / (this.r * 2) - 0.5, 0, N - 1.001);
      const i = u | 0, j = v | 0, o = j * W + i; u -= i; v -= j;
      return (H[o] * (1 - u) + H[o + 1] * u) * (1 - v) + (H[o + W] * (1 - u) + H[o + W + 1] * u) * v;
    },
    waterDist(x, y) { return (this.at('a', 0, x, y) - 0.5) * 8; },
    // 离海岸多远：粗格上的距离变换，第一次问时才算
    coast(x, y) {
      if (!this._cd) {
        const q = 4, W = Math.ceil(this.nx / q), N = Math.ceil(this.nz / q), f = this._cd = new Float32Array(W * N), s = this.r * q; this._cw = W; this._cn = N; this._cs = s;
        for (let j = 0; j < N; j++) for (let i = 0; i < W; i++) { const X = this.x0 + (i + 0.5) * s, Y = this.z1 - (j + 0.5) * s; f[j * W + i] = this.at('a', 2, X, Y) > 0.12 && !this.inLake(X, Y) ? 0 : 1e4; }
        const D = s * Math.SQRT2, go = (o, p, c) => { if (f[p] + c < f[o]) f[o] = f[p] + c; };
        for (let j = 0; j < N; j++) for (let i = 0; i < W; i++) { const o = j * W + i; if (i) go(o, o - 1, s); if (j) { go(o, o - W, s); if (i) go(o, o - W - 1, D); if (i < W - 1) go(o, o - W + 1, D); } }
        for (let j = N - 1; j >= 0; j--) for (let i = W - 1; i >= 0; i--) { const o = j * W + i; if (i < W - 1) go(o, o + 1, s); if (j < N - 1) { go(o, o + W, s); if (i) go(o, o + W - 1, D); if (i < W - 1) go(o, o + W + 1, D); } }
      }
      const i = clamp(Math.floor((x - this.x0) / this._cs), 0, this._cw - 1), j = clamp(Math.floor((this.z1 - y) / this._cs), 0, this._cn - 1);
      return this._cd[j * this._cw + i];
    },
    inLake(x, y) { for (const l of this.meta.lakes) if (Math.hypot(x - l[0], y - l[1]) < l[2]) return true; return false; },
    // 一处的地形：{ h, slope, water, depth, forest, farm, sand, snow, rock, biome, river, coast }（战场取材用）
    info(x, y) {
      const h = this.surfaceY(x, y), e = 0.6, hx = (this.surfaceY(x + e, y) - this.surfaceY(x - e, y)) / (2 * e), hy = (this.surfaceY(x, y + e) - this.surfaceY(x, y - e)) / (2 * e);
      const slope = 1 - 1 / Math.sqrt(1 + hx * hx + hy * hy), w = this.waterDist(x, y), deep = Math.pow(this.at('a', 2, x, y), 1 / 0.6) * 16, lake = this.inLake(x, y), n = nMix(x, y);
      const dry = this.at('c', 0, x, y), typ = this.at('c', 1, x, y), sn = this.at('c', 2, x, y), rock = this.at('b', 2, x, y), coast = this.coast(x, y);
      const water = w < 0 ? (lake ? 'lake' : deep > 0.02 && coast < 3 ? 'sea' : 'river') : null;
      const biome = dry > 0.66 ? 'desert' : rock > 0.55 && h > 3 ? 'alpine' : typ > 0.68 ? 'tropical' : dry > 0.24 ? (typ > 0.55 ? (y < 45 ? 'savanna' : 'med') : 'steppe') : typ < 0.28 ? 'boreal' : 'temperate';
      return { h, slope, water, depth: w < 0 ? Math.max(0.1, deep) : 0, forest: smooth(0.34, 0.6, this.at('b', 0, x, y) + n * 0.7), farm: smooth(0.35, 0.62, this.at('b', 1, x, y) + n * 0.55), sand: smooth(0.6, 0.85, dry), snow: Math.max(0, sn * 2 - 1),
        rock: slope > 0.42 || h > 4.2, biome, river: water === 'sea' || lake || (coast < 3 && deep > 0) ? 99 : Math.max(0, (w + 0.55) / 0.75), coast: water === 'sea' ? -Math.max(0.2, deep) : coast };
    },
  };

  // ---------------------------------------------------------------- 手绘的地面：一叠图 --
  const FIX = ['meadow', 'steppe', 'scrub', 'loess', 'desert', 'rock', 'snow', 'earth', 'water', 'pine', 'jungle'], N0 = FIX.length;
  const SEAS = [['wood', 'wood-1', 'field', 'field-1'], ['wood-1', 'wood-1', 'field-1', 'field-1'], ['wood-2', 'wood-1', 'field-2', 'field'], ['wood-3', 'wood-1', 'field-3', 'field']];   // 寒处的林、暖处的林、寒处的田、暖处的田
  const need = q => [...new Set(SEAS[q].map(n => 'm' + (+(n.split('-')[1] || 0))))];
  const MT = { tex: null, px: 0, q: -1, side: 0, raw: null };
  U.lT = { value: null }; U.lS = { value: 0 }; U.lPx = { value: 1024 }; U.lQ = { value: 0 };
  const stub = new THREE.DataArrayTexture(new Uint8Array([120, 130, 90, 255]), 1, 1, 1); stub.needsUpdate = true; U.lT.value = stub;
  async function layer(name, i) {
    const bm = await bitmap('m-' + name), gl = SG.Gfx.renderer.getContext(), S = SG.Gfx.renderer.state;
    S.activeTexture(gl.TEXTURE0); S.bindTexture(gl.TEXTURE_2D_ARRAY, MT.raw);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, MT.px, MT.px, 1, gl.RGBA, gl.UNSIGNED_BYTE, bm);
    if (bm.close) bm.close();
  }
  const mips = () => { const gl = SG.Gfx.renderer.getContext(), S = SG.Gfx.renderer.state; S.activeTexture(gl.TEXTURE0); S.bindTexture(gl.TEXTURE_2D_ARRAY, MT.raw); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); };
  async function materials(q) {
    const dir = 'art/land/' + (lean() ? 'lo/' : 'hi/');
    if (!MT.tex) {
      await Promise.all([file('m', dir)].concat(need(q).map(n => file(n, dir))));
      const R = SG.Gfx.renderer, gl = R.getContext(), px = U.lPx.value = MT.px = lean() ? 512 : 1024, h = MT.raw = gl.createTexture(), t = MT.tex = new THREE.DataArrayTexture(null, 1, 1, 1);
      R.state.activeTexture(gl.TEXTURE0); R.state.bindTexture(gl.TEXTURE_2D_ARRAY, h);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(px) + 1, gl.RGBA8, px, px, N0 + 8);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
      const af = gl.getExtension('EXT_texture_filter_anisotropic'); if (af && !lean()) gl.texParameterf(gl.TEXTURE_2D_ARRAY, af.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      const p = R.properties.get(t); p.__webglTexture = h; p.__webglInit = true;      // 版本号保持 0：three 只绑定，不再上传
      U.lT.value = t;
      for (let i = 0; i < N0; i++) { await layer(FIX[i], i); delete store['m-' + FIX[i]]; }
      for (let i = 0; i < 4; i++) await layer(SEAS[q][i], N0 + i);
      mips(); MT.q = q; MT.side = 0; U.lS.value = 0;
      return true;
    }
    if (q === MT.q) return true;
    await Promise.all(need(q).map(n => file(n, dir)));
    // 新的一季画进空着的那一组，再由 U.lS 慢慢交叠过去
    const side = 1 - MT.side; for (let i = 0; i < 4; i++) await layer(SEAS[q][i], N0 + side * 4 + i);
    mips(); MT.side = side; MT.q = q;
    return true;
  }

  // ---------------------------------------------------------------- 地面的画法 --
  const GRID = 32;
  const GROUND_VS = `
attribute vec4 nd; uniform sampler2D lH; uniform vec4 lR; uniform vec3 pmEye; varying vec3 vW;
float hAt( vec2 g ) { return max( textureLod( lH, vec2( ( g.x - lR.x ) * lR.z, ( lR.y - g.y ) * lR.w ), 0.0 ).r, 0.0 ); }
void main() {
  vec2 p = position.xy, g = nd.xy + p / ${GRID}.0 * nd.z;
  float k = smoothstep( 0.68, 0.98, distance( vec3( g.x, hAt( g ), - g.y ), pmEye ) / nd.w );
  p -= fract( p * 0.5 ) * 2.0 * k; g = nd.xy + p / ${GRID}.0 * nd.z;     // 奇数的格点滑到偶数的上：细块与粗块之间没有缝、换块时不跳
  vW = vec3( g.x, hAt( g ), - g.y );
  gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 );
}`;
  // 一种地面的取样：同一张画错开两处，沿画里的暗纹接起来，看不出重复
  const TAKE = `
#ifndef LSC
#define LSC 1.0
#endif
uniform highp sampler2DArray lT; uniform float lS, lPx, lQ;
vec2 tP, tX, tY; float tV, tB = 99.0, tG = 0.0;
// 迎面看去（画里、近乎正对的地方）层级一次算好；只有斜得厉害的才按方向取样（慢几倍）；慢的机器一律从简
vec3 smp( vec2 q, float i, float l, float s ) { return tG < 0.5 ? textureLod( lT, vec3( q, i ), tB - l ).rgb : textureGrad( lT, vec3( q, i ), vec2( tX.x, - tX.y ) * 0.66 / s, vec2( tY.x, - tY.y ) * 0.66 / s ).rgb; }
vec3 take( float i, float s ) {
  s *= LSC; if ( tB > 98.0 ) { float a = dot( tX, tX ), b = dot( tY, tY ), h = max( a, b ), r = log2( h / max( min( a, b ), h / 64.0 ) ); tB = 0.5 * log2( max( h, 1e-12 ) ) + log2( 0.66 * lPx ) - 0.25 * r; tG = lQ > 0.5 || r < 1.4 ? 0.0 : 1.0; }
  vec2 q = vec2( tP.x, - tP.y ) / s; float l = log2( s ), k = tV * 7.0, f = fract( k ), n = floor( k );
  if ( f < 0.81 ) { vec3 c = smp( q + fract( sin( vec2( 3.1, 7.7 ) * n ) * 43.5 ), i, l, s ); if ( f < 0.33 ) return c; vec3 d = smp( q + fract( sin( vec2( 3.1, 7.7 ) * ( n + 1.0 ) ) * 43.5 ), i, l, s ); return mix( c, d, smoothstep( 0.52, 0.62, f + dot( d - c, vec3( 0.25 ) ) ) ); }
  return smp( q + fract( sin( vec2( 3.1, 7.7 ) * ( n + 1.0 ) ) * 43.5 ), i, l, s );
}
vec3 two( float i, float s ) { return lS <= 0.0 ? take( i, s ) : lS >= 1.0 ? take( i + 4.0, s ) : mix( take( i, s ), take( i + 4.0, s ), lS ); }
`;
  // 城里看出去的地（CITY：js/city-scene.js）用同一套画法：场景里的点先换算成地图坐标，纹理按城的大小缩小，再加细一层纹样
  const GROUND_FS = TAKE + `
#ifndef SHORE
#define SHORE 1.0
#endif
uniform sampler2D lA, lB, lN; uniform vec2 lP; varying vec3 vW;
#ifdef CITY
CITY_PARS
#endif
const vec3 Y3 = vec3( 0.30, 0.55, 0.15 );
// 圆滑地读岸线（三次样条，四次取样）
vec3 cub( vec2 u ) {
  vec2 p = u * lP - 0.5, f = fract( p ), i = floor( p ), f2 = f * f, f3 = f2 * f;
  vec2 w0 = ( 1.0 - f ) * ( 1.0 - f ) * ( 1.0 - f ) / 6.0, w1 = ( 4.0 - 6.0 * f2 + 3.0 * f3 ) / 6.0, w3 = f3 / 6.0, w2 = 1.0 - w0 - w1 - w3, g0 = w0 + w1, g1 = w2 + w3;
  vec2 a = ( i - 0.5 + w1 / g0 ) / lP, b = ( i + 1.5 + w3 / g1 ) / lP;
  return ( textureLod( lA, a, 0.0 ).rgb * g0.x + textureLod( lA, vec2( b.x, a.y ), 0.0 ).rgb * g1.x ) * g0.y + ( textureLod( lA, vec2( a.x, b.y ), 0.0 ).rgb * g0.x + textureLod( lA, b, 0.0 ).rgb * g1.x ) * g1.y;
}
void main() {
#ifdef CITY
  vec2 sc = vec2( vW.x, - vW.z ), g = toMap( sc ), u = lU( g );
#else
  vec2 g = vec2( vW.x, - vW.z ), u = lU( g );
#endif
  vec3 A = vec3( 0.0 ), B = texture2D( lB, u ).rgb, C = texture2D( lC, u ).rgb, E = texture2D( lN, u ).rgb;
  vec3 N = vec3( E.r * 2.0 - 1.0, 0.0, 1.0 - E.g * 2.0 ); N.y = sqrt( max( 0.05, 1.0 - dot( N, N ) ) );
  // 背着画家的山坡（朝北）用镜像的投影，纹理才不会拉长；两种投影在平地上重合，接缝落在山脊
  vec2 pA = vec2( vW.x, vW.y * ${CP.toFixed(5)} - vW.z * ${SP.toFixed(5)} ), pB = vec2( vW.x, - vW.y * ${CP.toFixed(5)} - vW.z * ${SP.toFixed(5)} ), aX = dFdx( pA ), aY = dFdy( pA ), bX = dFdx( pB ), bY = dFdy( pB );
  bool back = N.z < -0.16; tP = back ? pB : pA; tX = back ? bX : aX; tY = back ? bY : aY;
  float px = length( fwidth( g ) );
  if ( px < 0.75 ) A = cub( u ); if ( px > 0.4 ) A = mix( A, texture2D( lA, u ).rgb, smoothstep( 0.4, 0.75, px ) );
#ifdef CITY
  vec4 z = texture2D( lZ, sc * ${(ZK * 3).toFixed(6)} ), zz = texture2D( lZ, sc * 0.021 + 0.37 );
#else
  vec4 z = texture2D( lZ, g * ${ZK.toFixed(6)} ), zz = texture2D( lZ, g * 0.0061 + 0.37 );
#endif
  float afar = smoothstep( 0.28, 0.95, px ); zz = mix( zz, vec4( 0.5 ), 0.72 * afar );   // 拉得很远时斑驳淡去，不成一格一格
  float n = ( z.r * 0.45 + z.g * 0.35 + z.b * 0.2 - 0.5 ) * ( 1.0 - 0.7 * afar ); tV = zz.g * 0.6 + z.r * 0.4;
  float sd = ( A.r - 0.5 ) * 8.0; sd += ( ( z.b - 0.5 ) * 0.14 + ( z.a - 0.5 ) * 0.07 + ( z.g - 0.5 ) * 0.10 ) * SHORE;
  float deep = pow( A.b, 1.6667 ) * 16.0, wet = 1.0 - smoothstep( - max( px, 0.03 ), max( px, 0.03 ), sd );
  float cold = min( 1.0, C.b * 2.0 ), ever = max( 0.0, C.b * 2.0 - 1.0 ), d = C.r + n * 0.18, ty = C.g + n * 0.12;
  vec3 c = vec3( 0.0 ), w = vec3( 0.0 );
#ifdef CITY
  N = vec3( N.x * 0.35, 1.0, N.z * 0.35 ); N /= length( N ); E.b = mix( 0.5, E.b, 0.5 );
#endif
#ifdef CITY
  float lit = clamp( 0.40 + 0.60 * dot( N, vec3( -0.857, 1.0, -0.357 ) ), 0.42, 1.34 ) * ( 0.70 + 0.60 * E.b );
#else
  float lit = clamp( 0.40 + 0.60 * dot( N, vec3( pmSun.x, 1.0, pmSun.y ) ), 0.42, 1.34 ) * ( 0.70 + 0.60 * E.b );      // 日头走到哪边，山就亮哪边
#endif
  if ( wet < 0.999 ) {
    // 底：草地 → 草原 / 灌丛 → 旱塬 → 沙漠
    float a = smoothstep( 0.22, 0.36, d ), b = smoothstep( 0.48, 0.60, d ), e = smoothstep( 0.68, 0.80, d ), warm = smoothstep( 0.50, 0.62, ty );
    if ( a < 0.99 ) c += take( 0.0, 9.0 ) * ( 1.0 - a );
    float m = a * ( 1.0 - b ); if ( m > 0.01 ) { if ( warm < 0.99 ) c += take( 1.0, 10.0 ) * m * ( 1.0 - warm ); if ( warm > 0.01 ) c += take( 2.0, 11.0 ) * m * warm; }
    m = b * ( 1.0 - e ); if ( m > 0.01 ) c += take( 3.0, 10.0 ) * m;
    if ( e > 0.01 ) c += take( 4.0, 15.0 ) * e;
    c *= 0.90 + 0.20 * zz.b; c = mix( c, c * mix( vec3( 0.90, 1.0, 0.98 ), vec3( 1.10, 1.03, 0.86 ), zz.r ), 0.7 );
    // 秋草转黄
    c = mix( c, dot( c, Y3 ) * vec3( 1.22, 1.02, 0.52 ), lG.x * 0.62 * ( 1.0 - a ) * smoothstep( 0.2, 0.6, cold + n * 0.4 ) ); c *= mix( vec3( 1.0 ), vec3( 0.92, 1.02, 0.86 ), lG.y );
    // 田
    float far = smoothstep( 0.35, 0.62, B.g + n * 0.55 );
    if ( far > 0.01 ) { float k = smoothstep( 0.2, 0.5, cold + n * 0.3 ); vec3 f = vec3( 0.0 ); if ( k > 0.01 ) f += two( ${N0 + 2}.0, 7.5 ) * k; if ( k < 0.99 ) f += two( ${N0 + 3}.0, 7.5 ) * ( 1.0 - k ); c = mix( c, f, far ); }
    // 林：寒处松杉，热处雨林
    float wd = B.r + n * 0.7, wo = smoothstep( 0.42 - 0.16 * afar, 0.54 + 0.22 * afar, wd );
    c *= 1.0 - 0.30 * smoothstep( 0.26, 0.44, wd ) * ( 1.0 - wo );
    if ( wo > 0.01 ) {
      float p = smoothstep( 0.36, 0.26, ty ), j = smoothstep( 0.62, 0.74, ty ), r = 1.0 - p - j, k = smoothstep( 0.2, 0.5, cold + n * 0.3 ); vec3 f = vec3( 0.0 );
      if ( p > 0.01 ) f += take( 9.0, 11.0 ) * p; if ( j > 0.01 ) f += take( 10.0, 12.0 ) * j;
      if ( r > 0.01 ) { if ( k > 0.01 ) f += two( ${N0}.0, 12.0 ) * r * k; if ( k < 0.99 ) f += two( ${N0 + 1}.0, 12.0 ) * r * ( 1.0 - k ); }
      c = mix( c, f * ( 0.92 + 0.22 * zz.b ), wo );
    }
    // 岩
    float ro = smoothstep( 0.40, 0.62, B.b + n * 0.5 + ( 1.0 - N.y ) * 0.7 - 0.10 );
    if ( ro > 0.01 ) { vec3 f = take( 5.0, 9.0 ); f = mix( f, dot( f, Y3 ) * vec3( 1.42, 1.06, 0.70 ), smoothstep( 0.35, 0.62, d ) ); c = mix( c, f, ro ); }
    // 雪：高山终年，冬天由北往南
#ifdef CITY
    cold = mix( cold, 1.0, smoothstep( 0.42, 0.62, cold ) * 0.85 );
#endif
    float sn = max( smoothstep( 0.30, 0.62, ever + n * 0.5 ), smoothstep( 0.30, 0.70, cold * pmWin + n * 0.6 * pmWin ) * ( 0.88 - 0.62 * wo * ( 1.0 - ro ) - 0.42 * far ) );
    if ( sn > 0.01 ) c = mix( c, take( 6.0, 12.0 ), sn * ( 1.0 - 0.35 * ro * smoothstep( 0.9, 0.5, N.y ) ) );
    // 城基
    float pv = smoothstep( 0.34, 0.60, A.g + n * 0.35 ); if ( pv > 0.01 ) c = mix( c, mix( take( 7.0, 6.0 ), take( 6.0, 12.0 ), 0.6 * cold * pmWin ), pv * 0.92 );
    c *= lit;
    // 岸：海边一带沙滩，河边一线卵石与湿泥
    float sea = smoothstep( 0.02, 0.10, A.b ), bw = mix( 0.16 + 0.22 * z.g, 0.42 + 0.60 * z.r, sea ), be = 1.0 - smoothstep( bw * 0.45, bw, sd );
    if ( be > 0.01 ) c = mix( c, mix( take( 4.0, 9.0 ) * vec3( 1.02, 1.02, 1.0 ), vec3( 0.93, 0.95, 0.98 ), 0.6 * cold * pmWin ) * mix( 0.86, 1.04, sea ), be * 0.88 );
    c *= 1.0 - 0.34 * ( 1.0 - smoothstep( 0.0, 0.16, sd ) ) * smoothstep( 0.10, 0.03, px );
  }
  if ( wet > 0.001 ) {
    // 水：两层波纹相错流动，浅处透出沙色，岸边一道一道细浪
    float s = max( - sd, 0.0 ); vec2 kp = tP; tP = kp + vec2( pmT * 0.10, pmT * 0.05 ); vec3 a = take( 8.0, 10.0 ); tP = vec2( kp.y, - kp.x ) * 0.0 + kp * 1.27 - vec2( pmT * 0.09, - pmT * 0.07 ); vec3 b = take( 8.0, 10.0 ); tP = kp;
    w = mix( a, b, 0.5 ); w = mix( w, vec3( 0.30, 0.53, 0.64 ), 0.30 ); 
    w *= mix( vec3( 1.14, 1.08, 1.00 ), vec3( 0.70, 0.80, 0.90 ), smoothstep( 0.2, 7.0, deep + zz.r * 1.5 - 0.7 ) );
    w = mix( w, vec3( 0.66, 0.74, 0.62 ) * ( 0.7 + 0.5 * dot( a, Y3 ) ), 0.62 * exp( - s * 3.2 ) );
    float wa = sin( s * 7.0 - pmT * 0.9 + z.r * 9.0 + zz.g * 14.0 ), fo = smoothstep( 0.72, 1.0, wa ) * exp( - s * 1.5 ) * smoothstep( 0.03, 0.12, s ) * ( 0.35 + 0.65 * z.g ) * 0.55 + ( 1.0 - smoothstep( 0.02, 0.09, abs( s - 0.05 ) ) ) * 0.35;
    w = mix( w, vec3( 0.93, 0.96, 0.92 ), fo * smoothstep( 0.22, 0.08, px ) );
    vec3 v = normalize( pmEye - vW ); float fr = pow( 1.0 - max( v.y, 0.0 ), 3.0 ) * ( 1.0 - pmK ), gl = smoothstep( 0.60, 0.92, texture2D( lZ, g * 0.21 + pmT * vec2( 0.021, 0.014 ) ).g * 0.6 + texture2D( lZ, g * 0.33 - pmT * vec2( 0.017, 0.022 ) ).b * 0.4 );
    w = mix( w, pmMist * vec3( 0.92, 1.0, 1.06 ), fr * 0.5 ) + gl * ( 0.05 + 0.28 * fr );
    c = mix( c, w, wet );
  }
#ifdef CITY
  c = cityTone( c, sc ); c = pmFar( pmDrift( c, sc * 11.0 ) * pmTint, vW );
#else
  c = pmDim( pmFar( mix( pmDrift( c, pmG( vW ) ), c * 0.98, 0.85 * afar ) * pmTint, vW ), pmG( vW ) );
#endif
  // 图的尽头隐在雾里
  vec2 q = min( u, 1.0 - u ) / lR.zw; float ed = min( q.x, q.y );
#ifdef CITY
  ed = smoothstep( 0.0, 9.0, ed + n * 6.0 );
#else
  vec2 cr = max( 70.0 - q, 0.0 ); ed = min( ed, 70.0 - length( cr ) );
  if ( ed < 46.0 ) { vec4 y = texture2D( lZ, g * 0.0047 + 0.11 ); ed = smoothstep( 0.0, 24.0, ed - ( y.r * 0.5 + y.g * 0.3 + z.r * 0.2 ) * 21.0 ); } else ed = 1.0;
#endif
  if ( ed <= 0.0 ) discard; c = mix( pmWar > 0.0 ? mix( pmMist, pmSand( pmG( vW ) ), smoothstep( 0.0, 0.07, pmWar ) ) : pmMist, c, ed );
  gl_FragColor = vec4( c, 1.0 );
}`;

  const _pm = new THREE.Matrix4(), _fr = new THREE.Frustum(), _bx = new THREE.Box3();
  class Ground {
    constructor(L) {
      this.L = L; const n = GRID, P = [], I = [];
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) P.push(i, j, 0);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; if ((i + j) & 1) I.push(a, b, d, a, d, c); else I.push(a, b, c, b, d, c); }
      const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
      this.max = 420; this.nd = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); this.nd.setUsage(THREE.DynamicDrawUsage); g.setAttribute('nd', this.nd); g.instanceCount = 0;
      const mat = this.mat = shader(GROUND_VS, 'uniform vec2 lG;\n' + GROUND_FS, {}, { lH: { value: L.tH }, lA: { value: L.ta }, lB: { value: L.tb }, lN: { value: L.tn }, lP: { value: new THREE.Vector2(L.nx, L.nz) }, lG: { value: new THREE.Vector2() } });
      const m = this.mesh = new THREE.Mesh(g, mat); m.name = 'Ground'; m.frustumCulled = false; m.renderOrder = -10;
      this.leaf = GRID * L.r * 2; this.top = 0; while (this.leaf * (1 << this.top) < Math.max(L.nx, L.nz) * L.r) this.top++;
      this.key = '';
    }
    update(eye) {
      const L = this.L, cam = SG.Gfx.camera, out = this.nd.array; let n = 0;
      _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm);
      const K = 2.5, walk = (l, x, y) => {
        const s = this.leaf * (1 << l); if (x >= L.x1 || y >= L.z1 || x + s <= L.x0 || y + s <= L.z0) return;
        _bx.min.set(x, 0, -y - s); _bx.max.set(x + s, L.top, -y); if (!_fr.intersectsBox(_bx)) return;
        if (l > 0 && _bx.distanceToPoint(eye) < s * 0.5 * K) { const h = s / 2; walk(l - 1, x, y); walk(l - 1, x + h, y); walk(l - 1, x, y + h); walk(l - 1, x + h, y + h); return; }
        if (n < this.max) { const o = n++ * 4; out[o] = x; out[o + 1] = y; out[o + 2] = s; out[o + 3] = s * K; }
      };
      walk(this.top, L.x0, L.z0);
      this.geo.instanceCount = n; this.nd.needsUpdate = true;
    }
    dispose() { this.geo.dispose(); this.mat.dispose(); }
  }

  // ---------------------------------------------------------------- 树：林边、河边、田间一棵一棵立着的画 --
  const KIND = [   // 春夏秋冬的色调（四季的树共用一张图）：[r, g, b, 花 / 叶子去色]
    [[1, 1, 1, 0], [1.02, 1.16, 0.92, 0], [0.94, 0.94, 0.9, 0], [1, 1, 1, 0]],
    [[1.06, 1.12, 0.92, 0], [0.86, 1.08, 0.72, 0], [1.55, 0.86, 0.34, 0.75], [1, 1, 1, 0]],
    [[1.02, 1.08, 0.9, 0], [0.86, 1.06, 0.76, 0], [1.3, 1.04, 0.5, 0.5], [1, 1, 1, 0]],
    [[1, 1, 1, 0], [0.54, 0.80, 0.40, 1], [1.25, 0.56, 0.36, 1], [1, 1, 1, 0]],
    [[0.74, 0.92, 0.52, 0.95], [0.60, 0.86, 0.42, 1], [1, 1, 1, 0], [1, 1, 1, 0]],
    [[1, 1, 1, 0], [0.96, 1.1, 0.86, 0], [1.1, 1.0, 0.72, 0], [1, 1, 1, 0]],
    [[0.74, 0.92, 0.52, 0.95], [0.60, 0.86, 0.42, 1], [1, 1, 1, 0], [1, 1, 1, 0]],
    [[1, 1, 1, 0], [1, 1.12, 0.92, 0], [0.96, 0.96, 0.88, 0], [1, 1, 1, 0]],
    [[1, 1.05, 0.9, 0], [0.9, 1.08, 0.78, 0], [1.3, 0.92, 0.5, 0.5], [1, 1, 1, 0]],
    [[1, 1, 1, 0], [1, 1.1, 0.92, 0], [0.96, 0.96, 0.88, 0], [1, 1, 1, 0]],
    // 枣椰、椰子、金合欢、猴面包树、雨林大树、橄榄、伞松、白桦、北方冷杉、旱地灌木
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
  const TREE_AT = `
attribute vec4 at; attribute float kd; uniform vec4 lE;
float grow() { return 1.0 - smoothstep( lE.w * 0.72, lE.w, distance( at.xyz, lE.xyz ) ); }`;
  const TREE_VS = `uniform float pmK, pmT; uniform vec4 kt[20];` + TREE_AT + `
varying vec2 vUv; varying vec3 vW; varying float vS; varying vec4 vT;
void main() {
  float fx = fract( at.x * 7.31 ) < 0.5 ? position.x : 1.0 - position.x, k = at.w * grow();
  vUv = vec2( ( mod( kd, 5.0 ) + fx * 0.98 + 0.01 ) / 5.0, ( floor( kd / 5.0 ) + 1.0 - position.y * 0.985 ) / 4.0 );
  vec3 R = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ), V = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] ), up = normalize( mix( vec3( 0.0, 1.0, 0.0 ), V, 0.45 ) );
  float sw = sin( pmT * 1.3 + at.x + at.z ) * 0.035 * position.y;
  vW = at.xyz + k * ( ( position.x - 0.5 + sw ) * R + ( position.y - 0.03 ) * up );
  vS = 0.90 + 0.22 * fract( at.z * 5.17 ); vT = kt[ int( kd + 0.5 ) ];
  gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 );
}`, TREE_FS = `
uniform sampler2D tA, tB; varying vec2 vUv; varying vec3 vW; varying float vS; varying vec4 vT;
void main() {
  vec2 g = pmG( vW ); vec4 c = texture2D( tA, vUv ); if ( pmWin > 0.0 ) c = mix( c, texture2D( tB, vUv ), pmWn( g ) );
  if ( c.a < 0.42 ) discard;
  c.rgb /= max( c.a, 0.01 );
  float l = dot( c.rgb, vec3( 0.36, 0.50, 0.14 ) ), leaf = 1.0 - smoothstep( 0.80, 0.92, fract( vUv.y * 4.0 ) );
  vec3 t = mix( c.rgb, vec3( l ) * 1.05, vT.a * leaf ) * mix( vec3( 1.0 ), vT.rgb, leaf ) * vS;
  gl_FragColor = vec4( pmDim( pmFar( pmDrift( t, g ) * pmTint * 1.10, vW ), g ), 1.0 );
}`, SHADE_VS = TREE_AT + `
uniform vec4 pmSun; varying vec2 q;
void main() { q = position.xy * 2.0 - 1.0; vec3 w = at.xyz + vec3( q.x * 0.46 - 0.187 * pmSun.x, 0.05, q.y * 0.26 + 0.05 ) * at.w * grow(); gl_Position = projectionMatrix * viewMatrix * vec4( w, 1.0 ); vec4 d = projectionMatrix * viewMatrix * vec4( w + normalize( cameraPosition - w ) * 0.5, 1.0 ); gl_Position.z = d.z / d.w * gl_Position.w; }`,
    SHADE_FS = 'varying vec2 q; void main() { float a = 1.0 - smoothstep( 0.2, 1.0, length( q ) ); if ( a < 0.01 ) discard; gl_FragColor = vec4( 0.0, 0.0, 0.0, a * 0.34 ); }';
  // 一处长什么树：[多密 0…1, 哪一种, 多高]（k = 0…1 的随机数）
  function flora(L, x, y, k, sd) {
    const m = nMix(x, y), wd = L.at('b', 0, x, y) + m * 0.7, farm = L.at('b', 1, x, y) + m * 0.55, rock = L.at('b', 2, x, y), dry = L.at('c', 0, x, y), typ = L.at('c', 1, x, y);
    let p = wd > 0.62 ? 0.34 : wd > 0.40 ? 0.74 : wd > 0.28 ? 0.20 : 0.028;
    if (farm > 0.5) p = 0.035; if (rock > 0.5) p *= 0.4; if (dry > 0.6) p = sd < 1.6 ? 0.16 : 0.012; else if (dry > 0.3 && wd < 0.4) p = typ > 0.55 ? 0.07 : 0.02;
    const bank = sd < 1.5 && dry < 0.6; if (bank) p = Math.max(p, 0.13);
    let kd, sz = 1.15;
    if (dry > 0.6) { kd = sd < 1.8 ? 10 : 19; sz = kd === 10 ? 1.3 : 0.6; }
    else if (dry > 0.27 && typ > 0.52) { kd = y < 40 ? (k < 0.62 ? 12 : k < 0.74 ? 13 : 19) : (k < 0.36 ? 15 : k < 0.58 ? 16 : k < 0.8 ? 7 : 8); sz = kd === 13 ? 1.5 : kd === 8 || kd === 19 ? 0.7 : 1.15; }
    else if (dry > 0.27) { kd = k < 0.6 ? 19 : k < 0.8 ? 8 : 17; sz = kd === 17 ? 1.1 : 0.62; }
    else if (typ > 0.66) { kd = L.coast(x, y) < 5 && k < 0.7 ? 11 : k < 0.62 ? 14 : k < 0.78 ? 5 : 11; sz = 1.32; }
    else if (typ < 0.31) { kd = k < 0.45 ? 0 : k < 0.86 ? 18 : 17; sz = 1.25; }
    else if (bank && k < 0.5) { kd = 2; sz = 1.25; }
    else if (rock > 0.45) { kd = k < 0.6 ? 9 : 0; sz = 1.05; }
    else if (typ > 0.52 && k < 0.34) { kd = 5; sz = 1.15; }
    else { kd = k < 0.42 ? 1 : k < 0.54 ? 3 : k < 0.62 ? 6 : k < 0.68 ? 4 : k < 0.82 ? 14 : k < 0.92 ? 9 : 8; sz = kd === 14 ? 1.35 : kd === 8 ? 0.7 : 1.15; }
    return [p, kd, sz];
  }
  const CHUNK = 24, STEP = 1.05;
  class Trees {
    constructor(L, tA, tB, clear) {
      this.L = L; this.clear = clear; this.at = new Map(); this.group = new THREE.Group(); this.group.name = 'Trees';
      this.lE = { value: new THREE.Vector4(0, 0, 0, 150) };
      this.mat = shader(TREE_VS, TREE_FS, { side: THREE.DoubleSide }, { tA: { value: tA }, tB: { value: tB || tA }, kt: tintU, lE: this.lE });
      this.shade = shader(SHADE_VS, SHADE_FS, Object.assign({}, BLEND), { lE: this.lE });
      this.quad = new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3); this.idx = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 2, 1, 3]), 1);
    }
    // 一块地上的树（只取决于地图，每次都一样）
    make(ci, cj) {
      const L = this.L, X0 = ci * CHUNK, Y0 = cj * CHUNK, A = [], K = []; let s = ((ci * 73856093) ^ (cj * 19349663)) >>> 0 || 1;
      const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296), n = Math.round(CHUNK / STEP); let lo = 99, hi = 0;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = X0 + (i + 0.1 + rnd() * 0.8) * CHUNK / n, y = Y0 + (j + 0.1 + rnd() * 0.8) * CHUNK / n, r = rnd(), k = rnd(), z = rnd();
        if (x < L.x0 + 3 || x > L.x1 - 3 || y < L.z0 + 3 || y > L.z1 - 3) continue;
        const sd = L.waterDist(x, y); if (sd < 0.42) continue;
        const f = flora(L, x, y, k, sd); if (r > f[0] || this.clear(x, y) < 0.55) continue;
        const h = L.surfaceY(x, y); if (h > 6.2) continue;
        const kd = f[1], sz = f[2];
        A.push(x, h - 0.03, -y, sz * (0.78 + 0.44 * z)); K.push(kd); if (h < lo) lo = h; if (h > hi) hi = h;
      }
      if (!K.length) return { t: null };
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', this.quad); g.setIndex(this.idx);
      g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); g.setAttribute('kd', new THREE.InstancedBufferAttribute(new Float32Array(K), 1)); g.instanceCount = K.length;
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(X0 + CHUNK / 2, (lo + hi) / 2 + 0.6, -Y0 - CHUNK / 2), CHUNK * 0.75 + (hi - lo) / 2);
      const t = new THREE.Mesh(g, this.mat), sh = new THREE.Mesh(g, this.shade); t.renderOrder = -6; sh.renderOrder = -7; this.group.add(sh); this.group.add(t);
      return { t, sh, g, n: K.length };
    }
    update(eye, now) {
      const E = this.lE.value, F = _fr, L = this.L, far = E.w = lean() ? 125 : 165; E.set(eye.x, eye.y, eye.z, far); if (eye.y > far) { this.group.visible = false; return; } this.group.visible = true;
      // 由近及远：看得见的块没有就补，每帧至多几块
      const c0 = Math.floor((eye.x - far) / CHUNK), c1 = Math.floor((eye.x + far) / CHUNK), d0 = Math.floor((-eye.z - far) / CHUNK), d1 = Math.floor((-eye.z + far) / CHUNK), want = [];
      for (let j = d0; j <= d1; j++) for (let i = c0; i <= c1; i++) {
        const X = i * CHUNK, Y = j * CHUNK; if (X >= L.x1 || Y >= L.z1 || X + CHUNK <= L.x0 || Y + CHUNK <= L.z0) continue;
        _bx.min.set(X, 0, -Y - CHUNK); _bx.max.set(X + CHUNK, 7, -Y); const d = _bx.distanceToPoint(eye); if (d > far || !F.intersectsBox(_bx)) continue;
        const k = i + ',' + j, c = this.at.get(k); if (c) c.used = now; else want.push([d, i, j, k]);
      }
      if (want.length) { want.sort((a, b) => a[0] - b[0]); const t0 = performance.now(); for (const [, i, j, k] of want) { const c = this.make(i, j); c.used = now; this.at.set(k, c); if (!this.all && performance.now() - t0 > 3) break; } }
      if (this.at.size > 260) for (const [k, c] of this.at) if (now - c.used > 20) { if (c.g) { this.group.remove(c.t); this.group.remove(c.sh); c.g.dispose(); } this.at.delete(k); }
    }
    dispose() { for (const c of this.at.values()) if (c.g) c.g.dispose(); this.mat.dispose(); this.shade.dispose(); }
  }

  // ---------------------------------------------------------------- 路、航线、桥 --
  // 折线 → 圆滑的点列（Catmull-Rom，每 step 一点）
  function curve(a, step) {
    const n = a.length / 2, P = i => { i = clamp(i, 0, n - 1); return [a[i * 2], a[i * 2 + 1]]; }, out = [];
    for (let i = 0; i < n - 1; i++) {
      const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2), m = Math.max(1, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
      for (let k = 0; k < m; k++) { const t = k / m, t2 = t * t, t3 = t2 * t; out.push([0, 1].map(c => 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t3))); }
    }
    out.push(P(n - 1)); return out;
  }
  const RIBBON_VS = `
attribute vec2 rb; varying vec2 vR; varying vec3 vW;
void main() { vR = rb; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); vec4 d = projectionMatrix * viewMatrix * vec4( position + normalize( cameraPosition - position ) * 0.55, 1.0 ); gl_Position.z = d.z / d.w * gl_Position.w; }`;
  function ribbon(lines, half, y, mat) {
    const P = [], R = [], I = [];
    for (const L of lines) {
      let s = 0; const o = P.length / 3;
      L.forEach((p, i) => { const a = L[Math.max(0, i - 1)], b = L[Math.min(L.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l * half, ny = (b[0] - a[0]) / l * half; if (i) s += Math.hypot(p[0] - a[0], p[1] - a[1]);
        for (const k of [-1, 1]) { P.push(p[0] + nx * k, y(p[0], p[1]), -(p[1] + ny * k)); R.push(k, s); } if (i) { const q = o + i * 2; I.push(q - 2, q - 1, q, q, q - 1, q + 1); } });
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('rb', new THREE.Float32BufferAttribute(R, 2)); g.setIndex(I);
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; return m;
  }
  const roadMat = () => shader(RIBBON_VS, TAKE + `
varying vec2 vR; varying vec3 vW;
void main() {
  tP = vec2( vW.x, vW.y * ${CP.toFixed(5)} - vW.z * ${SP.toFixed(5)} ); tX = dFdx( tP ); tY = dFdy( tP ); vec2 g = vec2( vW.x, - vW.z ); vec4 z = texture2D( lZ, g * ${ZK.toFixed(6)} * 1.7 ); tV = z.r;
  float e = abs( vR.x ) + ( z.b - 0.5 ) * 0.42 + ( z.a - 0.5 ) * 0.22, a = 1.0 - smoothstep( 0.62, 0.86, e ); if ( a < 0.01 ) discard;
  vec3 c = take( 7.0, 6.0 ) * vec3( 1.02, 0.98, 0.90 ); c *= 1.0 - 0.20 * smoothstep( 0.34, 0.66, e ) + 0.07 * smoothstep( 0.4, 0.0, abs( abs( vR.x ) - 0.28 ) * 6.0 ) * -1.0; c = mix( c, vec3( 0.86, 0.88, 0.92 ), 0.55 * pmWn( g ) );
  c = pmDim( pmFar( pmDrift( c, pmG( vW ) ) * pmTint, vW ), pmG( vW ) ); a *= 0.94; gl_FragColor = vec4( c * a, a );
}`, Object.assign({}, BLEND));
  const laneMat = () => shader(RIBBON_VS, `
varying vec2 vR; varying vec3 vW;
void main() { float d = fract( vR.y * 0.62 - pmT * 0.10 ), a = smoothstep( 0.0, 0.08, d ) * smoothstep( 0.52, 0.44, d ) * ( 1.0 - smoothstep( 0.5, 1.0, abs( vR.x ) ) ) * 0.46; if ( a < 0.01 ) discard; gl_FragColor = vec4( pmDim( vec3( 0.96, 0.97, 0.90 ) * pmTint, pmG( vW ) ) * a, a ); }`, Object.assign({}, BLEND));
  function bridges(list) {
    const P = [], N = [], C = [], tri = (a, b, c, k) => { const u = [0, 1, 2].map(i => b[i] - a[i]), v = [0, 1, 2].map(i => c[i] - a[i]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1; for (const p of [a, b, c]) { P.push(...p); N.push(n[0] / l, n[1] / l, n[2] / l); C.push(...k); } }, quad = (a, b, c, d, k) => { tri(a, b, c, k); tri(a, c, d, k); };
    const W = 0.27, col = [[0.71, 0.53, 0.34], [0.63, 0.46, 0.29], [0.77, 0.59, 0.39]], rail = [0.47, 0.31, 0.19], post = [0.40, 0.26, 0.16];
    for (const [ax, ay, bx, by] of list) {
      let dx = bx - ax, dy = by - ay; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; const T = l + 0.7, n = Math.max(6, Math.round(T / 0.13)), arc = 0.16 + Math.min(0.26, l * 0.09), Y = t => 0.12 + arc * Math.sin(Math.PI * clamp(t, 0, 1));
      const at = (t, s, y) => { const d = -0.35 + t * T; return [ax + dx * d - dy * s, y, -(ay + dy * d + dx * s)]; };
      for (let i = 0; i < n; i++) {
        const a = (i + 0.06) / n, b = (i + 0.94) / n, k = col[i % 3], y0 = Y(a), y1 = Y(b);
        quad(at(a, -W, y0), at(b, -W, y1), at(b, W, y1), at(a, W, y0), k); for (const s of [-W, W]) quad(at(a, s, y0 - 0.07), at(b, s, y1 - 0.07), at(b, s, y1), at(a, s, y0), rail);
      }
      const m = Math.max(3, Math.round(T / 0.45));
      for (const s of [-W, W]) for (let i = 0; i <= m; i++) {
        const t = i / m, y = Y(t), r = 0.022; quad(at(t, s - r, -0.3), at(t, s + r, -0.3), at(t, s + r, y + 0.17), at(t, s - r, y + 0.17), post); quad(at(t - r / T, s, -0.3), at(t + r / T, s, -0.3), at(t + r / T, s, y + 0.17), at(t - r / T, s, y + 0.17), post);
        if (i < m) { const q = (i + 1) / m; for (const h of [0.10, 0.155]) quad(at(t, s, y + h - 0.018), at(q, s, Y(q) + h - 0.018), at(q, s, Y(q) + h + 0.012), at(t, s, y + h + 0.012), rail); }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('tone', new THREE.Float32BufferAttribute(C, 3));
    const m = new THREE.Mesh(g, shader('attribute vec3 tone; varying vec3 vC, vW, vN; void main() { vC = tone; vN = normal; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }', `
varying vec3 vC, vW, vN;
void main() { vec3 n = normalize( vN ); n *= n.y < 0.0 ? -1.0 : 1.0; vec2 g = pmG( vW ); vec3 c = vC * mix( vec3( 0.66, 0.68, 0.74 ), vec3( 1.22, 1.12, 0.96 ), max( 0.0, dot( n, normalize( vec3( -0.52, 0.72, 0.46 ) ) ) ) ); c = mix( c, vec3( 0.88, 0.91, 0.97 ), 0.7 * pmWn( g ) * smoothstep( 0.5, 0.9, n.y ) );
  gl_FragColor = vec4( pmDim( pmFar( pmDrift( c, g ) * pmTint, vW ), g ), 1.0 ); }`, { side: THREE.DoubleSide })); m.name = 'Bridges'; m.frustumCulled = false; m.renderOrder = -5; return m;
  }

  // ---------------------------------------------------------------- 一片天下 --
  function build(L, o) {
    U.lC.value = L.tc; U.lR.value.set(L.x0, L.z1, 1 / (L.nx * L.r), 1 / (L.nz * L.r));
    const group = new THREE.Group(); group.name = 'Land';
    const ground = new Ground(L), trees = new Trees(L, o.trees, o.treesW, o.clear || (() => 9)); group.add(ground.mesh); group.add(trees.group);
    const up = (x, y) => Math.max(0.02, L.surfaceY(x, y)) + 0.03, R = L.roads || (L.roads = Object.fromEntries(Object.entries(L.meta.roads).map(([k, a]) => [k, curve(a, 0.45)])));
    const road = ribbon(Object.values(R), 0.25, up, roadMat()); road.name = 'Roads'; road.renderOrder = -9; group.add(road);
    const lanes = L.lanes || (L.lanes = Object.fromEntries(Object.entries(L.meta.lanes).map(([k, a]) => [k, curve(a, 1.2)]))), ln = Object.values(lanes);
    if (ln.length) { const m = ribbon(ln, 0.07, () => 0.05, laneMat()); m.name = 'SeaLanes'; m.renderOrder = -8; group.add(m); }
    if (L.meta.bridges.length) group.add(bridges(L.meta.bridges));
    const G = ground.mat.uniforms.lG.value; let t = 0, q0 = MT.q, q1 = MT.q, mixT = 1;
    const tone = () => {
      const k = mixT, f = (q, i) => (i ? (q === 1 ? 1 : 0) : q === 2 ? 1 : q === 3 ? 0.55 : 0), lerp = (a, b) => a + (b - a) * k;
      G.set(lerp(f(q0, 0), f(q1, 0)), lerp(f(q0, 1), f(q1, 1))); U.pmWin.value = lerp(q0 === 3 ? 1 : 0, q1 === 3 ? 1 : 0); U.lS.value = MT.side ? k : 1 - k; if (k >= 1) U.lS.value = MT.side;
      tintU.value.forEach((v, i) => { const a = KIND[i][q0], b = KIND[i][q1]; v.set(lerp(a[0], b[0]), lerp(a[1], b[1]), lerp(a[2], b[2]), lerp(a[3], b[3])); });
    };
    tone();
    return {
      group, ground, trees, L, get q() { return q1; }, get q0() { return q0; }, get k() { return mixT; },
      // 换季：新的一季已在 materials(q) 里画好
      turn(q, instant) { if (q === q1) return; q0 = q1; q1 = q; mixT = instant ? 1 : 0; if (instant) q0 = q; tone(); },
      snow(tex) { trees.mat.uniforms.tB.value = tex; },
      update(dt, eye) { t += dt; if (mixT < 1) { mixT = Math.min(1, mixT + dt / 3); if (mixT >= 1) q0 = q1; tone(); } U.lQ.value = lean() || SG.Gfx.renderer.getPixelRatio() < 0.99 ? 1 : 0; ground.update(eye); trees.update(eye, t); },
      dispose() { ground.dispose(); trees.dispose(); group.traverse(m => { if (m.isMesh) { m.geometry.dispose(); if (m.material.dispose) m.material.dispose(); } }); },
    };
  }

  SG.Land = { TAKE, GROUND_FS, flora, nMix, tint: tintU, noise: nTex, put, store, file, bytes, bitmap, picture, load, materials, build, curve, U, PARS, BLEND, shader, lean, P0, SP, CP, CT, get season() { return MT.q; } };
})();
