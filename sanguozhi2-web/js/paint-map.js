'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 画中的天下
     大地（js/land.js）上的城池、码头、旗、行旅、云鸟，以及平视的画与立体的山河之间的切换。
     两种视图是同一个场景：画是从固定的角度（俯角 52°、正北朝上、平行投影）看的；镜头退到极远、视角收到极窄就是画，
     走近、放开视角就是立体，中间没有任何跳变。

     SG.PaintMap.prepare(region, month) → Promise   下载、解码
     SG.PaintMap.attach(map) detach()   接到 MapView 上（map-view.js 调）
     SG.PaintMap.update(dt, game)       每帧，在 rig.update 之前；draw(dt)：之后（镜头已就位）
     SG.PaintMap.active                 地图显示着、画已就绪
     SG.PaintMap.m                      0 = 画，1 = 立体；go(to3d, instant)、toggle()、onMode(fn)
     SG.PaintMap.select(id) hover(id)   城的光晕    owners(state) 旗与归属    pics(ids) 城的小像
     SG.PaintMap.pose(rig)              → { pitch, yaw, inv }：镜头（camera.js）
   图：art/land/things.js（树、行旅）、towns0/1.js（各地城池，平日 / 雪）、ports0/1.js（码头）
   ========================================================================== */
(function () {
  const SG = window.SG, M = SG.M, { U, PARS, BLEND, shader, store, file, bytes, picture, SP, CP, CT } = SG.Land;
  // town = 城画得多大，min / max3 = 最近、立体时最远，many = 行旅云鸟的多少
  const REG = { china: { many: 1.7, town: 1.42, min: 33 }, world: { many: 8, town: 1.42, min: 36, big: true } };
  let SHEET = null;
  // 画面的范围取自控制图（四边留一条隐在雾里）
  function frame(R, L) { const e = 5; return Object.assign(R, { x0: L.x0 + e, x1: L.x1 - e, z0: L.z0 + e, z1: L.z1 - e, w: L.x1 - L.x0 - 2 * e, h: (L.z1 - L.z0 - 2 * e) * SP, cx: (L.x0 + L.x1) / 2, zc: (L.z0 + L.z1) / 2 }); }
  const LIFE = {"foot0":[6,6,204,220],"foot1":[218,6,204,220],"junk":[430,6,236,202],"cloud5":[674,6,420,191],"cloud2":[1102,6,420,187],"cloud1":[1530,6,420,182],"horse0":[6,234,236,168],"horse1":[250,234,236,168],"rider0":[494,234,190,155],"rider1":[692,234,190,155],"cloud4":[890,234,420,147],"boat":[1318,234,190,145],"cloud3":[1516,234,420,141],"flock0":[6,410,236,134],"flock1":[250,410,236,134],"ship":[494,410,190,127],"fisher":[692,410,190,114],"cloud0":[890,410,420,110],"van0":[1318,410,236,109],"van1":[1562,410,236,109],"cart0":[1806,410,190,104],"net":[6,552,190,97],"raft":[204,552,190,92],"plow0":[402,552,190,79],"plow1":[600,552,190,79]};
  const _eye = new THREE.Vector3(), _tp = new THREE.Vector3(), _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sp = new THREE.Sphere();
  const mix = (a, b, t) => a + (b - a) * t, clamp = M.clamp;
  const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  const ease = v => (v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, rr = (a, b) => a + rnd() * (b - a);

  const seasonOf = m => Math.floor(((m || 1) - 1) / 3) & 3;


  // ---------------------------------------------------------------- 城 --
  const CELL = 3.0, CX = 1.5, CY = 1.15;   // 一格画 = 3 × 3 个城的单位，城心在 (1.5, 1.15)（从左下）
  const townU = { tC: { value: null }, tC2: { value: null }, tD: { value: null }, hot: { value: new THREE.Vector4(-1, 0, -1, 0) } };
  // 码头与海港：8 个朝向 × 6 种样式，另一张图；画法与城相同（模型见 js/ports.js）
  const portU = { tC: { value: null }, tC2: { value: null }, tD: { value: null }, hot: townU.hot };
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
}`, Object.assign({ depthTest: false }, BLEND),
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
      Object.assign({}, BLEND), Object.assign({ fade: { value: 0 } }, townU)));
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
  vec4 c = get( -0.3 ); vec3 paint = c.rgb / max( c.a, 0.02 );
  // 画家看得见的面用画；看不见的（背面、被挡住的）用自己的颜色与明暗
  vec2 d2 = texture2D( tD, vUv ).rg; float d0 = d2.r + d2.g / 255.0, face = dot( N, vec3( 0.0, ${SP.toFixed(5)}, ${CP.toFixed(5)} ) );
  float see = smoothstep( 0.05, 0.28, face ) * smoothstep( -0.018, -0.006, vD - d0 ) * smoothstep( 0.35, 0.8, c.a );
  if ( pmK > 0.5 && c.a < 0.35 ) discard;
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
    for (const a of L) { let d = 1e9; for (const b of L) if (b !== a) d = Math.min(d, Math.hypot(a.mapX - b.mapX, (a.mapY - b.mapY) * 0.92) * a.size / (a.size + b.size)); out.set(a, clamp(d * 1.06, a.size, a.size * SHEET.town)); }
    return out;
  }

  // ---------------------------------------------------------------- 行旅、舟船、飞鸟、云 --
  const MAXS = 760, sbuf = new Float32Array(MAXS * 12);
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
  if ( op.x < 0.0 ) vW = at.xyz + at.w * vec3( position.x - 0.5, 0.0, ( 0.5 - position.y ) * rc.w / rc.z * 1.2 );
  gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 ); gl_Position.z -= op.w * gl_Position.w;
}`, 'uniform sampler2D tA; uniform float dim; varying vec2 vUv; varying float vA; varying vec3 vW; void main() { vec4 c = texture2D( tA, vUv ); if ( vA < 0.0 ) { gl_FragColor = vec4( 0.0, 0.0, 0.0, - vA * c.a * c.a * dim ); return; } c.rgb = pmDim( c.rgb * pmTint, pmG( vW ) ); gl_FragColor = c * vA * dim; }',
      Object.assign({}, BLEND), { tA: { value: tex }, dim: { value: 1 } });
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
      glyphs = { cv, t, at: new Map(), x: cv.getContext('2d') }; glyphs.x.noI18n = true;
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
    const m = new THREE.Mesh(g, shader(FLAG_VS, FLAG_FS, Object.assign({}, BLEND), { a: { value: 1 }, tG: { value: glyphs.t } }));
    m.frustumCulled = false; m.renderOrder = 7; m.name = 'PmFlags'; return m;
  }
  function dye(m, i, col, ch) { const g = m.geometry.attributes; g.tint.array.set(col ? [col.r, col.g, col.b, 1] : [0, 0, 0, 0], i * 4); g.cell.array[i] = col ? glyph(ch) : 63; g.tint.needsUpdate = g.cell.needsUpdate = true; }
  function bannerMesh(col, ch) { const m = flagMesh([{ x: 0, y: 0, z: 0, s: 1 }]); dye(m, 0, col, ch); m.material.uniforms.a.value = 0; return m; }
  // 拉到极远看整片天下时：城缩成一颗颗点，颜色是占着它的势力，自己的带金圈；大小按屏幕像素算
  function dotMesh(list) {
    const g = new THREE.InstancedBufferGeometry(), n = list.length; g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]); g.instanceCount = n;
    g.setAttribute('at', new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap(t => [t.x, t.y + 0.2, t.z])), 3)); g.setAttribute('tint', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
    const m = new THREE.Mesh(g, shader(`attribute vec3 at; attribute vec4 tint; uniform float px; varying vec2 q; varying vec4 c;
void main() { q = position.xy * 1.15; c = tint; vec4 v = viewMatrix * vec4( at, 1.0 ); v.xy += q * px * ( tint.a > 1.5 ? 7.5 : tint.a > 0.5 ? 5.2 : 3.6 ); gl_Position = projectionMatrix * v; }`, `
uniform float a; varying vec2 q; varying vec4 c;
void main() { float r = length( q ), w = fwidth( r ), o = 1.0 - smoothstep( 1.0 - w, 1.0 + w, r ); if ( o < 0.01 ) discard; float own = step( 1.5, c.a );
  vec3 k = c.rgb * ( 0.86 + 0.34 * smoothstep( 0.9, -0.6, q.y * -1.0 + q.x * 0.4 ) ); k = mix( k, own > 0.5 ? vec3( 1.0, 0.84, 0.42 ) : vec3( 0.05, 0.10, 0.10 ), smoothstep( 0.66 - w, 0.66 + w, r ) ); if ( own > 0.5 ) k = mix( k, vec3( 0.05, 0.10, 0.10 ), smoothstep( 0.86 - w, 0.86 + w, r ) );
  gl_FragColor = vec4( k * o * a, o * a ); }`, Object.assign({}, BLEND, { depthTest: false }), { a: { value: 0 }, px: { value: 1 } }));
    m.frustumCulled = false; m.renderOrder = 8; m.name = 'PmDots'; m.visible = false; return m;
  }
  // 日光：从日头那一边斜斜照下来的光柱（夜里是淡淡的月光）；军帐里还照出浮尘
  function raysMesh() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const m = new THREE.Mesh(g, shader('uniform float asp; varying vec2 p; void main() { p = position.xy * vec2( asp, 1.0 ); gl_Position = vec4( position.xy, 0.0, 1.0 ); }', `
uniform vec4 sr; varying vec2 p;
void main() {
  vec2 d = p - sr.xy; float L = length( d ), a = atan( d.x, - d.y );
  float n = texture2D( lZ, vec2( a * 0.78 + sr.w, pmT * 0.0040 ) ).r * 0.60 + texture2D( lZ, vec2( a * 1.90 - sr.w * 1.6 - pmT * 0.0012, 0.37 + pmT * 0.0026 ) ).r * 0.40;
  float b = smoothstep( 0.44, 0.70, n ) * ( 0.62 + 0.62 * texture2D( lZ, vec2( a * 0.36 + 0.5, L * 0.045 - pmT * 0.003 ) ).g ), f = exp( - max( 0.0, L - 1.0 ) * 0.34 ), side = dot( p, normalize( sr.xy ) );
  float r = sr.z * ( b * f * 0.95 + 0.34 * ( 1.0 - 0.8 * pmWar ) * pow( smoothstep( -1.6, 2.3, side ), 2.0 ) ), k = sr.z * 0.16 * smoothstep( 0.6, -1.8, side ) * ( 1.0 - 0.6 * b );
  if ( pmWar > 0.02 ) {
    vec2 q = p * 8.0 + vec2( pmT * 0.07, - pmT * 0.045 ), id = floor( q ); vec4 h = texture2D( lZ, id * 0.1373 + 0.031 ); q = fract( q ) - 0.5 - ( h.gb - 0.5 ) * 0.7;
    r = r * ( 1.0 + 0.35 * pmWar ) + pmWar * sr.z * b * f * smoothstep( 0.045 + 0.05 * h.a, 0.0, length( q ) ) * ( 0.5 + 0.5 * sin( pmT * ( 0.5 + h.r ) + h.g * 40.0 ) ) * 0.8;
  }
  gl_FragColor = vec4( pmSunC * r, k );
}`, Object.assign({}, BLEND, { depthTest: false }), { sr: { value: new THREE.Vector4(-1.5, 1.4, 0, 0) }, asp: { value: 1.78 } }));
    m.frustumCulled = false; m.renderOrder = 9.5; m.name = 'PmRays'; return m;
  }
  // 天下之外：一片云雾
  function beyond(over) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), shader('varying vec3 vW; void main() { vW = ( modelMatrix * vec4( position, 1.0 ) ).xyz; gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 ); }', `
varying vec3 vW;
float nb( vec2 p ) { return texture2D( lZ, p ).r; }
// 云海：几层起伏，向光的一面亮，低处微青
float sea( vec2 g ) { vec2 d = vec2( pmT * 0.0007, 0.0 ); mat2 r = mat2( 0.8, 0.6, -0.6, 0.8 ); return nb( g * 0.00037 + d ) * 0.34 + nb( r * g * 0.00081 - d ) * 0.28 + nb( r * r * g * 0.0017 + d.yx ) * 0.21 + nb( r * r * r * g * 0.0036 ) * 0.12 + nb( g * 0.0081 + d * 2.0 ) * 0.05; }
void main() {
  vec2 g = vW.xz; float n = sea( g ), l = clamp( 0.5 + ( n - sea( g + vec2( 9.0, 11.0 ) ) ) * 7.0, 0.0, 1.0 );
  float e = length( vec2( max( max( lR.x - g.x, g.x - lR.x - 1.0 / lR.z ), 0.0 ), max( max( - lR.y - g.y, g.y + lR.y - 1.0 / lR.w ), 0.0 ) ) );
  vec3 c = pmMist * mix( vec3( 0.80, 0.88, 0.94 ), vec3( 1.24, 1.17, 1.13 ), smoothstep( 0.36, 0.64, n ) * 0.55 + l * 0.45 );
  c = mix( pmMist, c, smoothstep( 0.0, 10.0, e ) ); c = min( c, vec3( 0.97 ) ) * mix( 1.0, 0.80, smoothstep( 80.0, 700.0, e ) );
#ifdef OVER
  float a = ( 1.0 - pmPart( pmG( vW ) ) ) * step( 0.0001, e ); if ( a < 0.004 ) discard; c *= mix( vec3( 1.0 ), vec3( 0.52, 0.40, 0.30 ), smoothstep( 0.12, 0.75, pmWar ) ); gl_FragColor = vec4( c * a, a );
#else
  if ( pmWar > 0.0 ) { if ( e > 3.0 ) discard; c = mix( c, pmSand( pmG( vW ) ), pmPart( pmG( vW ) ) ); } gl_FragColor = vec4( c, 1.0 );
#endif
}`, over ? Object.assign({}, BLEND, { depthTest: false, defines: { OVER: 1 } }) : { side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.y = -0.6; m.renderOrder = over ? 5.4 : -11; m.frustumCulled = false; m.name = over ? 'PmCloudCover' : 'PmBeyond'; return m;
  }
  function plan(map) {
    seed = 11;
    const roads = Object.values(map.land.roads);
    const inside = p => p[0] > SHEET.x0 + 4 && p[0] < SHEET.x1 - 4 && p[1] > SHEET.z0 + 4 && p[1] < SHEET.z1 - 4;
    const RL = roads.map(len), kinds = [['cart0', 0.78, 0.42], ['van', 1.25, 0.4], ['foot', 1.1, 0.36], ['horse', 1.2, 0.8], ['rider', 0.8, 1.3]];
    const road = [], K = SHEET.many, many = n => Math.round(n * K), X0 = SHEET.x0, X1 = SHEET.x1, big = !!SHEET.big;
    const N = Math.min(many(26), roads.length);
    for (let i = 0; i < N; i++) { const l = Math.floor(rnd() * roads.length), k = kinds[i % 5]; if (RL[l][RL[l].length - 1] < 5 || !inside(roads[l][0])) continue; road.push({ n: k[0], w: k[1], v: k[2] * rr(0.9, 1.1), L: roads[l], D: RL[l], s: rnd() * 60 }); }
    // 河：只取水面真正连着的一段
    const boats = [];
    for (const [, hw, a] of map.land.meta.rivers) {
      let run = []; const end = () => { if (run.length > 9) boats.push(run); run = []; };
      for (const p of SG.Land.curve(a, 0.8)) { if (hw > 0.45 && inside(p) && map.surfaceY(p[0], p[1]) < -0.06) run.push(p); else end(); }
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
    for (let i = 0; i < many(700) * (big ? 3 : 1) && farm.length < many(22); i++) { const x = rr(X0 + 23, X1 - 19), z = rr(SHEET.z0 + 15, SHEET.z1 - 15), t = map.terrainInfo(x, z); if ((t.farm || 0) > 0.6 && !t.water && map.cityDist(x, z) > 3.6 && !farm.some(f => Math.hypot(f[0] - x, f[1] - z) < 4)) farm.push([x, z]); }
    const cloud = Array.from({ length: many(12) }, (_, i) => [rnd() * (SHEET.w + 40), rr(SHEET.z0 + 4, SHEET.z1 - 4), rr(9, 13), rr(12, 22), rr(0.30, 0.7), [1, 3, 0, 2, 3, 1, 0, 3, 2, 1, 0, 3][i % 12]]);
    const flock = Array.from({ length: many(7) }, () => [rr(X0 + 19, X1 - 15), rr(SHEET.z0 + 20, SHEET.z1 - 18), rr(5, 9), rr(4, 6.5), rr(2.2, 3.1)]);
    const mist = [];
    for (let i = 0; i < many(500) && mist.length < many(10); i++) { const x = rr(X0 + 7, X1 - 11), z = rr(SHEET.z0 + 8, SHEET.z1 - 10); if (map.surfaceY(x, z) > 3.4 && !mist.some(m => Math.hypot(m[0] - x, m[1] - z) < 14)) mist.push([x, z, map.surfaceY(x, z) * 0.7 + 0.6, rr(8, 14)]); }
    const veil = []; for (const p of (SG.Isles ? SG.Isles.list : [])) for (let i = 0; i < 3; i++) veil.push([p, i / 3 * 6.28 + p.x, rr(4.6, 6.4), rr(6.5, 9.5), i & 1 ? 4 : 0]);
    const smoke = [];
    for (const c of map.cities.values()) smoke.push([c.mapX - 0.7 * c.size, c.pos.y + 0.9, c.mapY - 0.1, c.mapX % 7], [c.mapX + 0.6 * c.size, c.pos.y + 0.9, c.mapY - 0.35, c.mapY % 5]);
    // 三维时画的四边隐在云里
    const edge = Array.from({ length: big ? 230 : 100 }, (_, i, _n) => {
      const W = SHEET.w, H = SHEET.z1 - SHEET.z0, p = i / (big ? 230 : 100) * 2 * (W + H), o = rr(-4, 12) + Math.pow(rnd(), 1.6) * 62, q = p % (W + H), f = p >= W + H;
      const x = q < W ? (f ? X1 - q : X0 + q) : f ? X0 - o : X1 + o, z = q < W ? (f ? SHEET.z1 + o : SHEET.z0 - o) : f ? SHEET.z1 - (q - W) : SHEET.z0 + (q - W);
      return [x + rr(-6, 6), z + rr(-6, 6), rr(1, 5), rr(22, 46), i % 5];
    });
    return { road, river, ships, farm, cloud, flock, mist, smoke, edge, veil };
  }

  // ================================================================ 主体 ==
  const PM = {
    U, ready: false, m: 0, want: 0, _map: null, _turn: null, _h: 45, _sel: -1, _hov: -1, _glow: 0, _hg: 0, _cbs: [], REG,
    get active() { const r = this._map && this._map.root; return !!(this.ready && r && r.visible && r.parent); },
    get flat() { return this.m === 0; },
    async prepare(region, month) {
      this.ready = false;
      const q = seasonOf(month), T = this._tx || (this._tx = {});
      await Promise.all([SG.Land.materials(q), file('things'), SG.Isles && SG.Isles.load()].concat(T.towns ? [] : [file('towns0')], T.towns || !DOCKS ? [] : [file('ports0')]));
      SHEET = REG[region];
      if (!T.towns) {
        [T.life, T.trees, T.towns] = await Promise.all([picture('life', { alpha: true }), picture('wtrees', { alpha: true }), picture('towns0', { alpha: true })]); townU.tC.value = townU.tC2.value = T.towns;
        if (DOCKS) portU.tC.value = portU.tC2.value = T.ports = await picture('ports0', { alpha: true });
      }
      if (q === 3) await this._snow();
      this._q = q; return true;
    },
    async _snow() {
      const T = this._tx; if (T.snow) return;
      await Promise.all([file('towns1'), file('things-w')].concat(DOCKS ? [file('ports1')] : []));
      [T.snow, T.treesW] = await Promise.all([picture('towns1', { alpha: true }), picture('wtrees-w', { alpha: true })]); townU.tC2.value = T.snow;
      if (DOCKS) portU.tC2.value = await picture('ports1', { alpha: true });
      if (this.scene) this.scene.snow(T.treesW);
    },
    attach(map) {
      this.detach();
      const g = this.group = new THREE.Group(), L = map.land; g.name = 'Painting';
      this._map = map; frame(SHEET, L);
      this.scene = SG.Land.build(L, { trees: this._tx.trees, treesW: this._tx.treesW, clear: (x, y) => { let d = 9; for (const t of this._near(x, y)) d = Math.min(d, Math.hypot(t[0] - x, (t[1] - y) * 0.9) / t[2]); return d; } });
      g.add(this.scene.group);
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
      this.isles = SG.Isles && SG.Isles.ready() ? SG.Isles.mesh(L) : null; if (this.isles) g.add(this.isles);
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
      // 旗：立在城的右后角
      this.flags = flagMesh(this._order.map(id => { const t = this._towns.get(id); return { x: t.x + t.size * 0.78, y: t.y, z: t.z - t.size * 0.62, s: t.size * 0.62 }; })); g.add(this.flags);
      this.dots = dotMesh(this._order.map(id => this._towns.get(id))); g.add(this.dots); g.add(beyond()); this.rays = raysMesh(); g.add(this.rays); this._sun = null;
      // 拉到最远：云散开，露出摆着这座沙盘的军帐
      if (SG.WarRoom) { this.war = SG.WarRoom.build(L, SHEET.big ? 'world' : 'china'); this.cover = beyond(true); this.cover.visible = false; g.add(this.war.group, this.cover); this._warT = 0; }
      if (SG.G) this.owners(SG.G);
      map.root.add(g); this._cells = null;
      this.ready = true; this.m = this.want = this._pref3() ? 1 : 0; this._turn = null; this._tone(0); this._show();
    },
    detach() {
      if (!this._map) return;
      this.ready = false; this._map = null; this.flags = this.dots = this.rays = null; this.war = this.cover = null; this._warAsk = false; U.pmWar.value = 0; if (this.scene) { this.scene.dispose(); this.scene = null; }
      if (this._depth) { this._depth.dispose(); this._depth = null; } if (this._portDepth) { this._portDepth.dispose(); this._portDepth = null; }
      if (this.group) { if (this.group.parent) this.group.parent.remove(this.group); this.group.traverse(o => { if (o.isMesh) { o.geometry.dispose(); if (o.material.dispose) o.material.dispose(); } }); this.group = null; }
    },
    // 这一带的城与码头（种树时留出空地）：[x, y, 半径]
    _near(x, y) {
      if (!this._cells) {
        const C = this._cells = new Map(), add = (a, b, r) => { for (let j = Math.floor((b - 4) / 8); j <= Math.floor((b + 4) / 8); j++) for (let i = Math.floor((a - 4) / 8); i <= Math.floor((a + 4) / 8); i++) { const k = i + ',' + j; if (!C.has(k)) C.set(k, []); C.get(k).push([a, b, r]); } };
        for (const t of this._towns.values()) add(t.x, -t.z, t.size * 1.9); for (const d of this._docks) add(d.x, -d.z, 1.9);
        for (const L of Object.values(this._map.land.roads)) for (let i = 0; i < L.length; i += 2) { const k = Math.floor(L[i][0] / 8) + ',' + Math.floor(L[i][1] / 8); if (!C.has(k)) C.set(k, []); C.get(k).push([L[i][0], L[i][1], 0.85]); }
      }
      return this._cells.get(Math.floor(x / 8) + ',' + Math.floor(y / 8)) || [];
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
    // 画里能看多远、多近；最远能看全整片天下还有余
    limit(rig) {
      if (!this.active) return null;
      const cam = SG.Gfx.camera, k = 2 * Math.tan(17 * M.deg2rad), asp = cam.aspect || 1.78, s = ease(this.m);
      // 近看时哪座城、哪处仙山都能摆到正中；越拉远越往整片天下的中心收，拉到底时四周是云海
      const fit = Math.max(SHEET.h, SHEET.w / asp) / k, nd = this.war && this.war.need(), max = nd ? Math.max(fit * 1.5, nd[1] / k, nd[0] / asp / k) : fit * 1.42, min = mix(SHEET.min, 15, s), b = this._map.bounds, t = smooth(0.42, 1.12, rig.distance / fit);
      this._fit = [fit, max]; const zc = SHEET.zc + (nd ? this.war.lift * smooth(1.1, max / fit, rig.distance / fit) : 0);
      return { min, max, x0: mix(b.xMin, SHEET.cx, t), x1: mix(b.xMax, SHEET.cx, t), z0: mix(b.yMin, zc, t), z1: mix(b.yMax, zc, t) };
    },
    _rise: 0, _afar: 0,
    // 拉得很远：城化成点，旗隐去
    _distant(rig) {
      const k = smooth(150, 225, rig.distance), D = this.dots; D.visible = k > 0.01; D.material.uniforms.a.value = k; D.material.uniforms.px.value = 2 * Math.tan(17 * M.deg2rad) * rig.distance / innerHeight; if (this.flags) { this.flags.visible = k < 0.99; this.flags.material.uniforms.a.value = 1 - k; }
      if ((k < 0.99) !== (this._afar < 0.99)) { this._afar = k; this._show(); } this._afar = k;
    },
    // 军帐：近看时没有它；要拉远了才去取图
    _warT: 0,
    _room(dt, rig, s) {
      const W = this.war, f = this._fit; if (!W || !f) return; const r = rig.distance / f[0], R = f[1] / f[0];
      if (!this._warAsk && (r > 0.8 || (!SG.Land.lean() && (this._warT += dt) > 6))) { this._warAsk = true; SG.WarRoom.load(SHEET.big ? 'world' : 'china').catch(e => { this._warAsk = false; this._warT = 0; console.warn('war-room: ' + (e && e.message)); }); }
      const k = W.update(dt, rig, s, smooth(1.04, mix(1.04, R, 0.90), r)); this.cover.visible = k > 0.001 && k < 0.999;
    },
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
      const ia = a.city.id, ib = b.city.id;
      let L = null; const key = Math.min(ia, ib) + '-' + Math.max(ia, ib), lane = map.land.lanes[key], road = map.land.roads[key];
      if (lane || road) { L = (lane || road).slice(); if (ia > ib) L.reverse(); }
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
    _lod(e) {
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
        if (this.dots) { const f = c && c.owner >= 0 ? SG.Gfx.color(state.factions[c.owner].color) : { r: 0.80, g: 0.78, b: 0.70 }, A = this.dots.geometry.attributes.tint; A.array.set([f.r, f.g, f.b, v ? 2 : c && c.owner >= 0 ? 1 : 0], i * 4); A.needsUpdate = true; }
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
      const flat = this.m === 0; this.solid.visible = !flat && this._afar < 0.99;
      const f = 1 - smooth(0.0, 0.10, this.m); for (const o of [this.sprites, this.portSprites]) if (o) { o.visible = f > 0.002; o.material.uniforms.fade.value = f; }
      this.halo.visible = !flat && this._afar < 0.99; this.halo.material.uniforms.fade.value = 1 - f;
      U.pmK.value = 1 - smooth(0.05, 0.62, this.m);
    },
    season(month) {
      const q = seasonOf(month); if (q === this._q || this._busy || this.scene.k < 1) return;
      this._busy = true;
      Promise.all([SG.Land.materials(q), q === 3 ? this._snow() : null]).then(() => { this._q = q; if (this.scene) this.scene.turn(q); }, e => console.warn('paint-map: ' + (e && e.message))).then(() => { this._busy = false; });
    },
    _tone() {
      const S = this.scene, k = S.k, st = SG.Gfx.moodState && SG.Gfx.moodState(), n = st ? clamp(st.night || 0, 0, 1) : 0; U.pmNit.value = n;
      // 时辰：午后为本色，黄昏偏金，夜里转青蓝
      const h = this._map ? this._map.moodHour : 14, g = Math.max(0, 1 - Math.abs(h - 18) / 2.2, 1 - Math.abs(h - 6) / 1.6) * (1 - 0.6 * n), T = U.pmTint.value;
      // 四季的天光：春清、夏明、秋暖、冬冷
      const Q = this._sky(h, n, g), E = Q.tint; T.set(mix(mix(1, 1.09, g) * E[0], 0.40, n), mix(mix(1, 0.93, g) * E[1], 0.50, n), mix(mix(1, 0.75, g) * E[2], 0.76, n));
      const mi = [[0.66, 0.76, 0.70], [0.60, 0.75, 0.74], [0.78, 0.70, 0.58], [0.78, 0.84, 0.90]], A = mi[S.q0], B = mi[S.q];
      // 军帐里烛光为主，也还看得出时辰
      const w = U.pmWar.value * 0.72; if (w > 0) { U.pmNit.value = n * (1 - 0.8 * w); T.set(mix(T.x, 1.05, w), mix(T.y, 0.97, w), mix(T.z, 0.86, w)); }
      U.pmMist.value.set(mix(A[0], B[0], k) * T.x, mix(A[1], B[1], k) * T.y, mix(A[2], B[2], k) * T.z);
    },
    // 日头：早上在东、中午当顶、傍晚在西；四季的高低与颜色不同，下雨下雪时淡
    _sky(h, n, g) {
      const C = this._skyC || (this._skyC = { wet: 0, tint: [1, 1, 1], str: 0, low: 0 }), S = this.scene, k = S.k, q0 = S.q0, q1 = S.q, of = (L, i) => mix(L[q0][i], L[q1][i], k);
      const t = clamp((h - 6) / 13, 0, 1), th = Math.PI * t, el = Math.sin(th), slant = of([[1.0], [0.88], [1.04], [1.16]], 0), x = Math.cos(th); U.pmSun.value.set(x * (x > 0 ? 0.80 : 1.085) * slant, -0.585 * el * slant - 0.02, 1, (this._skyC.str || 0) * (1 - n));
      const TN = [[1.0, 1.01, 0.985], [1.02, 1.01, 0.965], [1.03, 0.99, 0.93], [0.97, 1.0, 1.045]], SC = [[1, 0.87, 0.62], [1, 0.91, 0.68], [1, 0.77, 0.44], [1, 0.92, 0.80]], low = Math.max(g, 1 - smooth(0.25, 0.75, el));
      for (let i = 0; i < 3; i++) C.tint[i] = of(TN, i); const day = 1 - n, c = [of(SC, 0), mix(of(SC, 1), 0.60, low * 0.6) * 0.95, mix(of(SC, 2), 0.24, low * 0.65) * 0.88]; U.pmSunC.value.set(mix(c[0], 0.46, n), mix(c[1], 0.63, n), mix(c[2], 1.0, n));
      const W = SG.SeasonFx ? SG.SeasonFx.current : null, wt = W && W.weather === 'rain' ? 0.72 : W && W.weather === 'snow' ? 0.42 : 0; C.wet += (wt - C.wet) * 0.03; C.low = low; C.el = el; C.str = (day * mix(1, 0.62, smooth(0.6, 1, el)) + n * 0.42) * (1 - C.wet); return C;
    },
    _rays(rig, s) {
      const R = this.rays, C = this._skyC; if (!R || !C) return; const u = R.material.uniforms, asp = SG.Gfx.camera.aspect || 1.78, y = rig.yaw * M.deg2rad * s, d = U.pmSun.value, l = Math.hypot(d.x, d.y) || 1, r = (d.x * Math.cos(y) + d.y * Math.sin(y)) / l, f = (d.x * Math.sin(y) - d.y * Math.cos(y)) / l;
      u.asp.value = asp; u.sr.value.set((asp * 0.9 + 0.75) * r, 1.62 + 0.40 * C.el, 0.46 * C.str * mix(0.6, 1, smooth(-0.8, 0.5, f)) * mix(0.8, 1.15, C.low), (rig.target.x * 0.7 - rig.target.z * 0.4) * 0.0022); u.sr.value.z *= 1 - 0.68 * U.pmWar.value; R.visible = u.sr.value.z > 0.004;
    },
    // 沙盘在画面上的四角（天气只落在盘上）：[[x, y] × 4]，像素
    tray() {
      const w = U.pmWar.value, W = this.war; if (!this.active || !W || w <= 0.02) return null; const c = SG.Gfx.camera, B = W.box, v = this._tv || (this._tv = new THREE.Vector3());
      return { w, q: [[B.x0, B.z0], [B.x1, B.z0], [B.x1, B.z1], [B.x0, B.z1]].map(p => { v.set(p[0], 0, p[1]).project(c); return [(v.x + 1) / 2, (1 - v.y) / 2]; }) };
    },
    // 镜头就位之后：挑出看得见的地块与树
    draw(dt) {
      if (!this.active) return;
      const cam = SG.Gfx.camera, e = SG.Gfx.eye || cam.position; U.pmEye.value.copy(e);
      this.scene.update(dt, e); if (this.m > 0) this._lod(e);
    },
    update(dt, game) {
      if (!this.active) return;
      const rig = game.rig;
      if (!(dt >= 0)) dt = 0;
      U.pmT.value += dt;
      // 换季
      const mo = SG.SeasonFx ? SG.SeasonFx.month() : SG.G && SG.G.month;
      if (mo) this.season(mo);
      if (this._turn) {
        const t = this._turn; t.t = Math.min(1, t.t + dt / t.d); const e = t.t * t.t * (3 - 2 * t.t);
        rig.yaw = rig.desiredYaw = t.y * (1 - e); rig.tilt = t.p * (1 - e);
        if (t.t >= 1) { this._turn = null; rig.tilt = 0; rig.yaw = rig.desiredYaw = 0; }
      } else if (this.m !== this.want) { const v = dt / 1.7; this.m = this.want > this.m ? Math.min(this.want, this.m + v) : Math.max(this.want, this.m - v); this._show(); }
      if (this.m === 0 && !this._turn) { rig.yaw = rig.desiredYaw = 0; rig.tilt = 0; }
      this._clear(rig, dt);
      this._tone();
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
      const s = ease(this.m);
      U.pmFog.value.set(rig.distance * 1.5 + 14, rig.distance * 3.2 + 90, 0.85 * smooth(0.25, 1, s));
{ const w = (this.snowAt(rig.target.x, -rig.target.z) + this.snowAt(rig.target.x, -rig.target.z + rig.distance * 0.2)) / 2; this.balmy = w < (this.balmy ? 0.4 : 0.2); }
      this._distant(rig); this._room(dt, rig, s); this._rays(rig, s);
      this._feet(rig, s);
      if (SG.Isles) { const p = this._ptr; SG.Isles.update(dt, rig, p && { x: p.x, y: p.y, on: p.on, move: true }, this._hov); }
      this._life(rig, s);
    },
    // 冬天这里下不下雪（0 … 1）
    snowAt(x, z) { return this._map ? smooth(0.25, 0.75, Math.min(1, this._map.land.at('c', 2, x, z) * 2)) : 1; },
    _life(rig, s) {
      const t = U.pmT.value, P = this._plan, map = this._map, near = smooth(30, 62, rig.distance), glow = this._glow, win = U.pmWin.value;
      const ry = rig.yaw * M.deg2rad * s, rx = Math.cos(ry), rz = -Math.sin(ry), dir = (x, z) => (x * rx + z * rz >= 0 ? 1 : -1);
      const HX = rig.distance * 0.62 * (SG.Gfx.camera.aspect || 1.7) * 0.5 + 8, HZ = rig.distance * 0.62 + 10, cx = rig.target.x, cz = -rig.target.z, on = (x, z, r) => s > 0.1 || (Math.abs(x - cx) < HX + (r || 0) && Math.abs(z - cz) < HZ + (r || 0));
      // 世界很大：三维时远处的行旅云鸟渐渐隐去，拉远时细小的也隐去
      const big = !!SHEET.big, D = rig.distance, FR = D * 2.4 + 60, fog = (x, z, w) => { if (!big || s <= 0.1) return 1; const r = w < 3 ? FR * 0.5 : FR; return mix(1, 1 - smooth(r * 0.72, r, Math.hypot(x - cx, z - cz)), smooth(0.1, 0.3, s)); }, sm = big ? 1 - smooth(95, 150, D) : 1, sm2 = big ? 1 - smooth(150, 230, D) : 1, wide = big ? 1 + 0.9 * smooth(110, 330, D) : 1;
      const war = U.pmWar.value, sun = U.pmSun.value, far = 1 + (big ? 0.5 : 1.1) * smooth(120, 420, D); list = [];
      const put1 = (x, y, z, w, n, al, f, an, bias) => { al *= fog(x, z, w); if (list.length < MAXS && al > 0.01 && on(x, z, w)) list.push([x, y, z, w, LIFE[n], al, f || 1, an === undefined ? 0.06 : an, bias === undefined ? 0.0006 : bias]); };
      const town = (x, z) => { const d = map.cityDist(x, z); return smooth(1.9, 2.9, d); };
      // 云、雾、鸟先占位，炊烟最后：位子不够时少的是烟，云不会一闪一闪
      P.flock.forEach(([x, z, r, h, w], i) => { const a = t * 0.16 * (i & 1 ? -1 : 1) + x, g = i & 1 ? -1 : 1, u = -Math.sin(a) * g, v = Math.cos(a) * g; put1(x + Math.cos(a) * r, h + Math.sin(t * 0.7 + i) * 0.3, z + Math.sin(a) * r, w, 'flock' + ((t * 2.1 + i * 0.3) % 1 < 0.5 ? 0 : 1), 0.96 * sm2, dir(u, v), 0.4, 0.004); });
      P.mist.forEach(([x, z, y, w], i) => put1(x + Math.sin(t * 0.05 + i) * 2, y, z, w, 'cloud' + (i & 1 ? 4 : 0), (0.26 + 0.14 * Math.sin(t * 0.21 + i * 2)) * (1 - 0.5 * glow), i & 1 ? 1 : -1, 0.35, 0.002));
      for (const [p, a, r, w, n] of P.veil) { const q = a + t * 0.035; put1(p.x + Math.cos(q) * r, 0.7 + p.y, -p.z + Math.sin(q) * r * 0.72, w * wide, 'cloud' + n, 0.50 + 0.12 * Math.sin(t * 0.3 + a), Math.cos(a) > 0 ? 1 : -1, 0.3, 0.004); }
      for (const [x, z, y, w, v, n] of P.cloud) { const X = (x + t * v) % (SHEET.w + 40) + SHEET.x0 - 20; const al = mix(0.20, 0.66, near) * (1 - glow * 0.7) * Math.min(1, (SHEET.x1 + 20 - X) / 18, (X - SHEET.x0 + 20) / 18) * (1 - war * (1 - smooth(-2, 16, Math.min(X - SHEET.x0, SHEET.x1 - X)))), W = w * wide * far; if (al <= 0) continue; put1(X, y, z, W, 'cloud' + n, al, n & 1 ? 1 : -1, 0.3, 0);
        // 云影随日头的方向落在地上
        if (this.m === 0 || near > 0.5) { const sx = X - sun.x * y * 0.8, sz = z + sun.y * y * 0.8 - y * 0.25; put1(sx, 0.6 + 0.9 * Math.max(0, map.surfaceY(sx, sz)), sz, W * 0.94, 'cloud' + n, al * 0.5, n & 1 ? 1 : -1, 0.3, 0.006); const q = list[list.length - 1]; if (q && q[0] === sx) { q[5] = -Math.max(0.01, q[5]); q.sh = 1; } } }
      // 军帐露出来时，四边的云往外散
      if (war < 0.98) for (const [x, z, y, w, n] of P.edge) put1(x + Math.sin(t * 0.1 + x) * 2 + (x - SHEET.cx) * war * 0.5, y, z + (z - SHEET.zc) * war * 0.5, w * (1 + war * 0.8), 'cloud' + n, mix(0.62 * (1 - 0.7 * smooth(260, 620, D)), 0.9, s) * (1 - smooth(0.1, 0.8, war)), x > SHEET.cx ? 1 : -1, 0.3, 0);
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
      for (const l of list) l.d = l.sh ? -1e9 : cam[2] * l[0] + cam[6] * l[1] - cam[10] * l[2];
      list.sort((a, b) => a.d - b.d);
      list.forEach((l, i) => { const o = i * 12, R = l[4]; sbuf[o] = l[0]; sbuf[o + 1] = l[1]; sbuf[o + 2] = -l[2]; sbuf[o + 3] = l[3]; sbuf[o + 4] = R[0]; sbuf[o + 5] = R[1]; sbuf[o + 6] = R[2]; sbuf[o + 7] = R[3]; sbuf[o + 8] = l[5]; sbuf[o + 9] = l[6]; sbuf[o + 10] = l[7]; sbuf[o + 11] = l[8]; });
      const L = this.life; L.geometry.instanceCount = list.length; L.userData.ib.needsUpdate = true; L.material.depthTest = this.m > 0;
    },
  };
  SG.PaintMap = PM;
})();
