/* ==========================================================================
   三国志 · 霸王的大陆 —— js/war-room.js  沙盘与军帐
   天下拉到最远：四边的云慢慢散开，原来这片天下是一座沙盘，摆在烛光下的漆案上，
   几位英雄围着案子俯身看图，各怀心思。再拉近，云又合上，还是原来的山河。
   画里与三维用的是同一套东西：案子是真的立体，人物与器物是立在原处的画，
   对面的画正面，两旁的画侧面，近处的画背面；都朝着案子，不跟着镜头转。
   镜头左右各能走三十度，也能压低到几乎与案面平齐；从背后拉远过来时，各人换上那一面的画，随镜头转回正面。
     SG.WarRoom.load(region)        取图（地图好了以后，闲下来再取）
     SG.WarRoom.build(L, region)    → { group, need(asp), update(dt, rig, m, k) }
   图：art/war/war-c.js（中原八人）、war-w.js（天下八人）、war-room.js（案、毯、器物）
   ========================================================================== */
(function () {
  const SG = window.SG, M = SG.M, { U, BLEND, shader, store, file, picture, SP } = SG.Land;
  const mix = (a, b, t) => a + (b - a) * t, clamp = M.clamp, smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  const tex = {}, dot = () => { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); t.needsUpdate = true; return t; };
  // 谁坐在哪一边：[边, 沿边的位置 -0.5 … 0.5, 图里第几人, 大小]
  const SEAT = {
    china: { art: 'c', who: [['n', -0.29, 1, 1.06], ['n', 0.01, 0, 1.0], ['n', 0.32, 7, 1.26], ['w', -0.27, 3, 1.06], ['w', 0.20, 2, 1.0], ['e', -0.27, 5, 1.0], ['e', 0.16, 4, 1.02], ['s', -0.25, 6, 1.06]] },
    world: { art: 'w', who: [['n', -0.33, 3, 1.06], ['n', -0.01, 7, 1.04], ['n', 0.31, 0, 1.02], ['w', -0.27, 1, 1.12], ['w', 0.20, 2, 1.04], ['e', -0.27, 6, 1.0], ['e', 0.16, 4, 1.12], ['s', -0.25, 5, 1.12]] },
  };
  // 案上案边的器物：[边, 位置, 哪一件, 大小, 往里外挪]。哪一件 = 图里第几格（一行六格）：
  //   0 鹤烛台 1 莲灯 2 群烛 3 博山炉 4 竹简 5 笔墨 6 虎符玉玺 7 军阵盘 8 蓝骑 9 绿骑 10 楼船 11 步卒 12 云梯 13 投石车
  //   14 盔 15 剑 16 酒 17 地图 18 令箭 19 图筒 20 棋 21 匕首书信 22 兵器架 23 甲 24 鼓 25 灯树 26 赤旗 27 青旗 28 编钟 29 屏风
  // 烛火只有案上这几盏，帐里别处都暗
  const THINGS = [['n', -0.145, 0, 1.8, 0], ['n', 0.165, 0, 1.8, 0], ['w', -0.035, 1, 1.35, 0], ['e', -0.035, 1, 1.35, 0], ['s', 0.405, 2, 1.35, 0],
    ['n', -0.385, 21, 1.35, -0.30], ['n', 0.40, 15, 1.75, -0.30], ['n', -0.055, 16, 1.35, -0.35], ['n', 0.495, 6, 1.45, 0], ['n', -0.495, 19, 1.7, 0.05], ['w', 0.44, 14, 1.75, 0], ['e', 0.43, 3, 1.45, 0],
    ['s', -0.455, 16, 1.5, 0], ['s', -0.055, 4, 1.7, 0.05], ['s', 0.065, 5, 1.55, 0], ['s', 0.185, 18, 1.75, 0], ['s', 0.300, 7, 1.75, 0],
    ['e', 0.30, 10, 1.15, -1.1], ['e', -0.38, 8, 0.95, -1.0], ['w', -0.38, 9, 0.95, -1.0], ['s', 0.20, 11, 0.95, -1.1], ['s', -0.37, 12, 1.0, -1.0], ['w', 0.32, 13, 0.95, -1.0], ['s', 0.415, 17, 1.8, -1.35], ['n', -0.235, 20, 1.35, -1.35]];
  // 帐里四周立着的：[边, 位置, 哪一件, 大小（× F）, 离案多远（× F）]
  const STANDS = [['w', -0.66, 22, 2.0, 0.95], ['w', -0.34, 26, 2.7, 1.72], ['w', 0.08, 23, 1.9, 1.62], ['w', 0.42, 24, 1.7, 1.78], ['w', -0.05, 29, 2.0, 2.6], ['e', -0.66, 23, 2.0, 0.95], ['e', -0.34, 27, 2.7, 1.72], ['e', 0.08, 22, 1.95, 1.66], ['e', 0.42, 28, 1.8, 1.95], ['e', -0.05, 29, 2.0, 2.6],
    ['n', -0.16, 26, 2.6, 1.75], ['n', 0.17, 27, 2.6, 1.75], ['s', -0.40, 24, 1.7, 1.5], ['s', 0.0, 29, 2.2, 1.7], ['s', 0.40, 23, 2.0, 1.5]];
  const FLAME = [[[0.50, 0.07, 1], [0.28, 0.17, 0.8], [0.715, 0.20, 0.8]], [[0.515, 0.22, 1.5]], [[0.53, 0.11, 1.1], [0.24, 0.37, 0.8], [0.765, 0.45, 0.8], [0.42, 0.60, 0.7], [0.695, 0.70, 0.6]]];
  const BIG = [1.30, 1.80, 1.42];                                        // 正、侧、背三面各画多大：两旁空处大，就画得大

  let loading = null;
  /** 军帐的图：只在要用时取一次。 */
  function load(region) {
    const a = (SEAT[region] || SEAT.china).art;
    return (loading = (loading || Promise.resolve()).catch(() => 0).then(async () => {
      if (tex[a] && tex.rim) return;
      await Promise.all([file('war-' + a, 'art/war/'), file('war-room', 'art/war/')]);
      const wait = () => new Promise(r => setTimeout(r, 30));
      if (!tex.rim) { const rep = t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = false; return t; }; tex.rim = await repeat('war-rim'); await wait(); tex.floor = await repeat('war-floor'); await wait(); tex.prop = await picture('war-prop', { alpha: true }); await wait(); }
      if (!tex[a]) tex[a] = await picture('war-fig-' + a, { alpha: true });
      for (const k of ['war-rim', 'war-floor', 'war-prop', 'war-fig-' + a]) store[k] = null;
    }));
  }
  async function repeat(k) { const d = store[k], bm = await SG.Land.bitmap(k), t = new THREE.Texture(bm); t.flipY = false; t.premultiplyAlpha = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = Math.min(4, SG.Gfx.renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; SG.Gfx.renderer.initTexture(t); if (bm.close) bm.close(); return t; }

  // ---------------------------------------------------------------- 案：一圈漆木边框，往下是案身 --
  const RIM_VS = `attribute vec3 q; varying vec3 vq; varying vec3 vW; void main() { vq = q; vW = ( modelMatrix * vec4( position, 1.0 ) ).xyz; gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 ); }`;
  const RIM_FS = `
uniform sampler2D tR; uniform vec4 box; uniform float rw; varying vec3 vq; varying vec3 vW;
void main() {
  vec3 k = texture2D( tR, vq.xy ).rgb * vec3( 1.10, 0.98, 0.92 ); vec2 a = abs( vW.xz - box.xy ) - box.zw;
  if ( vq.z < 1.5 && a.x > 0.0 && a.y > 0.0 ) {                         // 四角包铜
    float m = max( a.x, a.y ) / rw, n = min( a.x, a.y ) / rw, w = fwidth( m ) + 0.004; vec4 z = texture2D( lZ, vW.xz * 0.021 );
    vec3 b = mix( vec3( 0.30, 0.19, 0.08 ), vec3( 0.62, 0.43, 0.17 ), z.r * 0.8 + 0.25 * m ); float r = length( a / rw - 0.5 );
    float l = min( min( abs( m - 0.93 ), abs( n - 0.07 ) ), min( abs( r - 0.30 ), abs( r - 0.24 ) ) ); b *= mix( 0.45, 1.0, smoothstep( 0.010, 0.010 + w, l ) ); b += vec3( 0.42, 0.28, 0.10 ) * smoothstep( 0.012 + w, 0.0, abs( l - 0.022 ) ) * 0.7;
    b *= 0.92 + 0.45 * smoothstep( 0.20, 0.0, r ) ; k = mix( k, b, smoothstep( 0.0, 0.02, n ) );
  }
  gl_FragColor = vec4( k * vq.z / max( 1.0, floor( vq.z ) ), 1.0 );
}`;
  function frameMesh(B, rw, H, deep) {
    // 剖面：[往外多远, 高, 图里的位置, 明暗]
    const P = [[0, -1.2, 0.00, 0.30], [0, H * 0.80, 0.00, 0.55], [0.02, H * 0.94, 0.03, 0.85], [0.10, H, 0.115, 1.0], [0.79, H, 0.795, 1.0], [0.84, H * 0.97, 0.83, 1.05], [0.97, H * 0.88, 0.94, 0.95], [1.0, H * 0.70, 0.99, 0.75], [1.0, H * 0.70, 0.12, 0.62], [1.0, -H * 1.9, 0.78, 0.50], [0.975, -H * 2.1, 0.80, 0.30], [0.975, -H * 5, 0.95, 0.10], [0.975, -deep, 0.95, 0.02]];
    const pos = [], q = [], I = [], per = rw * 3.0; let o = 0;
    for (let s = 0; s < 4; s++) for (let i = 0; i < P.length; i++) {
      const p = P[i], d = p[0] * rw + 0.8, x0 = B.x0 - d, x1 = B.x1 + d, z0 = B.z0 - d, z1 = B.z1 + d, A = [[x1, z0, x0, z0], [x0, z1, x1, z1], [x0, z0, x0, z1], [x1, z1, x1, z0]][s], l = Math.hypot(A[2] - A[0], A[3] - A[1]);
      pos.push(A[0], p[1], A[1], A[2], p[1], A[3]); q.push(-l / 2 / per, p[2], p[3], l / 2 / per, p[2], p[3]);
      if (i) I.push(o - 2, o, o - 1, o - 1, o, o + 1); o += 2;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('q', new THREE.Float32BufferAttribute(q, 3)); g.setIndex(I);
    const m = new THREE.Mesh(g, shader(RIM_VS, RIM_FS, { side: THREE.DoubleSide }, { tR: { value: tex.rim }, rw: { value: rw }, box: { value: new THREE.Vector4((B.x0 + B.x1) / 2, (B.z0 + B.z1) / 2, (B.x1 - B.x0) / 2, (B.z1 - B.z0) / 2) } })); m.renderOrder = -12; m.name = 'WarTable'; return m;
  }

  // ---------------------------------------------------------------- 人与器物：立着的画，一次画完 --
  // kind：0 人，1 器物，2 地上的影，3 光晕，4 火苗，5 香烟
  const CAST_VS = `
attribute vec4 at, size, uvr, fx; varying vec2 vUv, vq; varying vec4 vf; varying float vk;
attribute float an; uniform float pmT;
void main() {
  vk = at.w; vq = position.xy; vf = fx; vec2 q = vec2( position.x - 0.5, position.y ); vUv = vec2( mix( uvr.x, uvr.z, fx.w > 0.5 ? 1.0 - position.x : position.x ), mix( uvr.w, uvr.y, position.y ) );
  // 人与器物都定在原处，朝着案子（an：这张画立着的方向）；镜头绕过去时画不跟着转，只跟着俯仰；光与火苗朝着镜头
  float up = viewMatrix[1][1], wd = pow( max( 0.5, cos( atan( viewMatrix[2][0], viewMatrix[0][0] ) - an ) ), - 0.5 );
  vec3 cr = normalize( vec3( viewMatrix[0][0], 0.0, viewMatrix[2][0] ) ), fw = vec3( cr.z, 0.0, - cr.x ), r = vec3( cos( an ), 0.0, sin( an ) ) * wd, u = vec3( 0.0, up, 0.0 ) + fw * sqrt( max( 0.0, 1.0 - up * up ) ), w = at.xyz;
  if ( vk < 0.5 ) { float t = pmT + fx.z * 7.0; q.x += q.y * q.y * ( 0.010 * sin( t * 0.43 ) + 0.004 * sin( t * 1.1 + 1.0 ) ); q.y *= 1.0 + 0.0055 * sin( t * 1.5 ) + 0.010 * sin( t * 0.31 + 2.0 ); }
  if ( vk > 2.5 && vk < 3.5 ) q.y -= 0.5;
  if ( vk > 3.5 && vk < 4.5 ) { float t = pmT * 6.0 + fx.z * 40.0; q.x += q.y * q.y * 0.35 * sin( t * 0.9 ) * sin( t * 0.37 ); q.y *= 1.0 + 0.16 * sin( t ) * sin( t * 0.61 + 1.0 ); }
  if ( vk > 1.5 && vk < 2.5 ) w += cr * q.x * size.x + fw * ( position.y - 0.5 ) * size.y; else w += ( vk > 2.5 ? cr : r ) * q.x * size.x + r * size.z + u * ( q.y * size.y + size.w );
  gl_Position = projectionMatrix * viewMatrix * vec4( w, 1.0 );
}`;
  const CAST_FS = `
uniform sampler2D tF, tP; varying vec2 vUv, vq; varying vec4 vf; varying float vk;
float fl( float s ) { float t = pmT * 1.7 + s * 31.0; return 0.94 + 0.05 * sin( t * 3.1 ) * sin( t * 1.3 ) + 0.05 * texture2D( lZ, vec2( t * 0.031, s ) ).r; }
void main() {
  float a = vf.x; vec4 c = vec4( 0.0 );
  if ( vk < 0.5 ) { c = texture2D( tF, vUv ); float fw = step( 0.5, vf.w ); vec2 o = vk < 0.1 ? vec2( 0.5, 0.20 ) : vk < 0.25 ? vec2( fw > 0.5 ? 0.02 : 0.98, 0.34 ) : vec2( 0.5, 1.05 ), e = ( vq - o ) * vec2( 0.80, 1.0 );
    float g = exp( - dot( e, e ) * ( vk < 0.1 ? 1.05 : vk < 0.25 ? 1.55 : 4.2 ) ), li = mix( 0.13, 1.22, g ) * ( vk > 0.25 ? 0.62 : 1.0 ) * fl( vf.z ); c.rgb *= mix( 0.07, li, vf.y ) * mix( vec3( 0.72, 0.78, 1.0 ), vec3( 1.14, 0.97, 0.80 ), vf.y * smoothstep( 0.0, 0.6, g ) ); float b = fract( vf.w ) * 2.0; if ( b > 0.01 ) { float e = smoothstep( 0.0, b, vq.y ); c.rgb *= mix( 0.12, 1.0, e ); c *= smoothstep( 0.0, b * 0.55, vq.y ); } }
  else if ( vk < 1.5 ) { c = texture2D( tP, vUv ); c.rgb *= vf.y < 0.35 ? vf.y * mix( vec3( 1.0, 0.62, 0.42 ), vec3( 0.72, 0.62, 0.70 ), vq.y ) : vec3( mix( 0.15, fl( vf.z ), vf.y ) ); }
  else if ( vk < 2.5 ) { vec2 q = vq * 2.0 - 1.0; c = vec4( 0.0, 0.0, 0.0, 0.62 * pow( max( 0.0, 1.0 - dot( q, q ) ), 1.4 ) ); }
  else if ( vk < 3.5 ) { vec2 q = vq * 2.0 - 1.0; float d = length( q ), g = exp( - d * d * 5.0 ) * 0.30 + exp( - d * d * 60.0 ) * 0.42; c = vec4( vec3( 1.0, 0.56, 0.20 ) * g * smoothstep( 1.0, 0.75, d ) * fl( vf.z ) * vf.y, 0.0 ); }
  else if ( vk < 4.5 ) { vec2 q = vec2( vq.x * 2.0 - 1.0, vq.y ); float w = 0.62 * sqrt( max( 0.0, q.y ) ) * ( 1.0 - q.y ) * 1.7, d = 1.0 - smoothstep( w * 0.35, w + 0.02, abs( q.x ) ); c = vec4( mix( vec3( 1.0, 0.93, 0.66 ), vec3( 1.0, 0.52, 0.12 ), smoothstep( 0.15, 0.9, q.y ) ) * d, d * 0.35 ) * ( 0.75 * vf.y ); }
  else { float y = vq.y, x = vq.x * 2.0 - 1.0, t = pmT * 0.12 + vf.z; x += ( texture2D( lZ, vec2( y * 0.21 - t, vf.z ) ).r - 0.5 ) * 2.2 * y + 0.25 * sin( y * 7.0 - pmT * 0.6 ) * y; float w = mix( 0.05, 0.42, y ), d = exp( - x * x / ( w * w ) ) * smoothstep( 0.0, 0.05, y ) * pow( 1.0 - y, 1.3 ) * ( 0.55 + 0.6 * texture2D( lZ, vec2( x * 0.08, y * 0.35 - t * 1.6 ) ).g ); c = vec4( vec3( 0.80, 0.72, 0.62 ), 1.0 ) * d * 0.34; }
  c *= a; if ( c.a < 0.003 && c.r < 0.003 ) discard; gl_FragColor = c;
}`;
  const N = 256;
  function castMesh(T) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]); g.instanceCount = 0;
    for (const k of ['at', 'size', 'uvr', 'fx']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    { const a = new THREE.InstancedBufferAttribute(new Float32Array(N), 1); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('an', a); }
    const m = new THREE.Mesh(g, shader(CAST_VS, CAST_FS, Object.assign({}, BLEND, { depthTest: false }), { tF: { value: T.fig }, tP: { value: T.prop } })); m.frustumCulled = false; m.renderOrder = 9; m.name = 'WarCast'; return m;
  }

  // ---------------------------------------------------------------- 整座军帐 --
  function build(L, region) {
    const S = SEAT[region] || SEAT.china, x0 = L.x0, x1 = L.x0 + L.nx * L.r, zt = -L.z1, zb = -L.z1 + L.nz * L.r, W = x1 - x0, D = zb - zt, h = D * SP, B = { x0, x1, z0: zt, z1: zb };
    const F = 0.42 * Math.min(h, W / 1.45), rw = 0.235 * F, H = F * 0.055, pr = rw * 1.06, deep = F * 0.62;
    const group = new THREE.Group(); group.name = 'WarRoom'; group.visible = false; let cast = null, table = null, built = false, ready = false, k = 0, on = 0; const seats = [], fixed = [];
    // 一边上的一点：沿边 t，往外 o
    const side = { n: [0, 1], s: [0, -1], w: [1, 0], e: [-1, 0] }, spot = (e, t, o) => e === 'n' ? [(x0 + x1) / 2 + t * W, zt - o] : e === 's' ? [(x0 + x1) / 2 + t * W, zb + o] : e === 'w' ? [x0 - o, (zt + zb) / 2 + t * D] : [x1 + o, (zt + zb) / 2 + t * D];
    for (const [e, t, i, s] of S.who) seats.push({ e, t, i, s, ph: (i * 0.37 + 0.13) % 1 });
    const light = [], cand = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 1, 0));
    THINGS.concat(STANDS).forEach(([e, t, c, s, o], n) => {
      const floor = n >= THINGS.length, [x, z] = spot(e, t, floor ? rw + F * o : rw * (0.50 + o)), on = o > -0.55, y = floor ? 0 : on ? H : 0.4, w = floor ? F * s : pr * s, ph = (n * 0.317) % 1, f = floor ? side[e] : null;
      fixed.push({ kind: 2, x, y: y + 0.1, z: z + w * 0.02, w: w * 1.15, h: w * 0.55, ph, f }); fixed.push({ kind: 1, x, y, z, w, h: w, c, ph, f, far: floor });
      if (FLAME[c]) { for (const [u, v, q] of FLAME[c]) { fixed.push({ kind: 3, x, y, z, w: w * 1.7 * q, h: w * 1.7 * q, ox: (u - 0.5) * w, oy: (1 - v) * w, ph: ph + u }); fixed.push({ kind: 4, x, y, z, w: w * 0.085 * q, h: w * 0.21 * q, ox: (u - 0.5) * w, oy: (1 - v - 0.075 * q) * w, ph: ph + u }); } const r = FLAME[c][0]; fixed.push({ kind: 3, x, y, z, w: pr * 9, h: pr * 9, ox: 0, oy: (1 - r[1]) * w, ph, dim: 0.46 }); light.push([x, z, F * 0.80, ph]); }
      if (c === 3) fixed.push({ kind: 5, x, y, z, w: w * 1.1, h: w * 3.6, oy: w * 0.82, ph });
    });
    light.forEach((l, i) => { if (i < 8) cand[i].set(...l); });
    // 烛光：案上近处亮，四周沉进黑暗（乘在底下的画上）
    const veil = new THREE.Mesh(new THREE.PlaneGeometry(W * 9, D * 9), shader('varying vec3 vW; void main() { vW = ( modelMatrix * vec4( position, 1.0 ) ).xyz; gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 ); }', `
uniform vec4 cand[8]; uniform vec4 box; uniform float rf; varying vec3 vW;
void main() {
  vec2 g = vW.xz, a = max( abs( g - box.xy ) - box.zw, 0.0 ); float e = length( a ), L = 0.07 + 0.04 * pmSun.w, s = 0.0;
  for ( int i = 0; i < 8; i++ ) { vec4 c = cand[i]; vec2 d = ( g - c.xy ) / c.z; float t = pmT * 5.0 + c.w * 40.0, f = 1.0 + 0.07 * sin( t ) * sin( t * 0.43 + 1.0 ), q = f / ( 1.0 + dot( d, d ) * 3.2 ); s += q * q * step( 0.001, c.z - 1.0 ); }
  L += 0.62 * s; vec2 m = ( g - box.xy ) / box.zw; float mid = 0.84 - 0.20 * smoothstep( 0.2, 1.4, dot( m, m ) ); L = mix( max( L, mid ), L * 0.92, smoothstep( 0.0, rf * 0.16, e ) ); L *= mix( 1.0, 0.22, smoothstep( rf * 0.25, rf * 1.4, e ) );
  gl_FragColor = vec4( vec3( 1.0, 0.52, 0.18 ) * 0.055 * min( s, 1.4 ) * pmWar, mix( 1.0, clamp( L, 0.03, 1.04 ), pmWar ) );
}`, { transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }, { cand: { value: cand }, rf: { value: F }, box: { value: new THREE.Vector4((x0 + x1) / 2, (zt + zb) / 2, W / 2, D / 2) } }));
    veil.rotation.x = -Math.PI / 2; veil.position.set((x0 + x1) / 2, 0, (zt + zb) / 2); veil.renderOrder = 5.2; veil.frustumCulled = false; veil.name = 'WarLight'; group.add(veil);
    function furnish() {
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(W * 9, D * 9), shader('varying vec3 vW; void main() { vW = ( modelMatrix * vec4( position, 1.0 ) ).xyz; gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 ); }', `uniform sampler2D tL; uniform vec4 q; varying vec3 vW; void main() { vec2 p = ( vW.xz - q.xy ) * q.z; gl_FragColor = vec4( texture2D( tL, p + 0.5 ).rgb * vec3( 2.2, 1.7, 1.5 ) * mix( 0.14, 1.0, pmWar * pmWar ), 1.0 ); }`, { side: THREE.DoubleSide }, { tL: { value: tex.floor }, q: { value: new THREE.Vector4((x0 + x1) / 2, (zt + zb) / 2, 1 / (F * 1.55), 0) } }));
      fl.rotation.x = -Math.PI / 2; fl.position.set((x0 + x1) / 2, -deep, (zt + zb) / 2); fl.renderOrder = -14; fl.frustumCulled = false; fl.name = 'WarFloor'; group.add(fl);
      // 镜头压得很低时，地面尽头以外也是黑的
      const bk = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shader('void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }', 'void main() { gl_FragColor = vec4( 0.010, 0.006, 0.007, 1.0 ); }', { depthTest: false, depthWrite: false })); bk.renderOrder = -14.5; bk.frustumCulled = false; bk.name = 'WarDark'; group.add(bk);
      const fr = frameMesh(B, rw, H, deep); fr.frustumCulled = false; group.add(fr); table = fr; cast = castMesh({ fig: tex[S.art], prop: tex.prop }); group.add(cast);
    }
    // 镜头绕着案子走：每走过四分之一圈，人就换一张画（正、侧、背），总朝着案子。换画各有先后，新画先盖上，旧画再褪去
    const RING = ['n', 'e', 's', 'w'], quad = (o, deg, dt) => {
      const n = Math.round(deg / 90) & 3; if (o.q === undefined || k < 0.05) { o.q = n; o.fd = 1; }
      const off = Math.abs(((deg - o.q * 90) % 360 + 540) % 360 - 180); if (off > 47 + o.ph % 1 * 7) { o.old = o.q; o.q = n; o.fd = 0; } else if (o.fd < 1) o.fd = Math.min(1, o.fd + dt / 0.32);
      return o.fd < 1 ? [[o.old, 1 - smooth(0.45, 1, o.fd)], [o.q, smooth(0, 0.55, o.fd)]] : [[o.q, 1]];
    }, lean = (q, deg) => (q * 90 + (((deg - q * 90) % 360 + 540) % 360 - 180) * 0.30) * M.deg2rad;
    function stage(dt, rig, m) {
      const A = cast.geometry.attributes, deg = ((rig.yaw * m) % 360 + 360) % 360, yaw = deg * M.deg2rad, list = [], c = Math.sin(yaw), d = -Math.cos(yaw), dim = Math.min(1, k * 1.1), low = 0.16 * smooth(-8, -30, (rig.tilt || 0) * m);      // 镜头越低，近处的人越往下让，不挡图
      for (const s of seats) for (const [q, vis] of quad(s, deg, dt)) {
        const far = (RING.indexOf(s.e) - q + 4) & 3, v = far === 0 ? 0 : far === 2 ? 2 : 1, flip = far === 1;      // 这一边眼下在对面、右手、近处还是左手
        const a = vis * smooth(0.40 + s.ph * 0.14, 0.58 + s.ph * 0.14, k), lit = smooth(0.50 + s.ph * 0.16, 0.98, k); if (a <= 0) continue;
        const sz = F * s.s * BIG[v], sh = spot(s.e, s.t, rw + sz * 0.25); list.push({ d: 1e6, an: 0, at: [sh[0], -deep * 0.35, sh[1], 2], size: [sz * 1.5, sz * 1.25, 0, 0], uvr: [0, 0, 1, 1], fx: [a, 1, s.ph, 0] });
        const o = v === 0 ? rw * 0.78 : v === 1 ? rw * 0.34 + sz * 0.31 : rw * 1.05, [x, z] = spot(s.e, s.t, o), cell = s.i * 3 + v, cx = cell % 6, cy = Math.floor(cell / 6), e = 0.0012;
        list.push({ d: x * c + z * d - (v === 2 ? F * 2 : 0), an: lean(q, deg), at: [x, v === 0 ? H : 0, z, v * 0.15], size: [sz * 0.8, sz, 0, v === 0 ? -sz * 0.055 : v === 1 ? -sz * 0.12 : -sz * (0.60 + low)], uvr: [cx / 6 + e, cy / 4 + e, (cx + 1) / 6 - e, (cy + 1) / 4 - e], fx: [a, lit, s.ph, (flip ? 1 : 0) + (v === 0 ? 0.012 : v === 1 ? 0.13 : 0.10)] });
      }
      const up = smooth(0.15, 0.6, k);
      for (const p of fixed) {
        // 立在近处这一边的大件挡着案子，隐去
        const v = p.f ? 1 - smooth(-0.10, 0.45, p.f[0] * c + p.f[1] * d) : 1, qs = quad(p, deg, dt); if (v < 0.01) continue; const cc = p.c | 0, cx = cc % 6, cy = Math.floor(cc / 6);
        for (const [q, vis] of qs) list.push({ d: p.x * c + p.z * d + (p.far ? F * 3 : 0) - (p.kind > 2 ? 0.02 : p.kind === 2 ? -0.02 : 0), an: lean(q, deg), at: [p.x, p.y, p.z, p.kind], size: [p.w, p.h, p.ox || 0, p.oy || 0], uvr: [cx / 6, cy / 5, (cx + 1) / 6, (cy + 1) / 5], fx: [v * vis * (p.kind === 3 ? (p.dim || 1) : 1) * up, p.kind > 2 ? smooth(0.3, 1, k) : p.far ? dim * 0.30 : dim, p.ph % 1, 0] });
      }
      list.sort((a, b) => b.d - a.d); const n = Math.min(N, list.length);
      for (let i = 0; i < n; i++) { const l = list[i]; A.at.array.set(l.at, i * 4); A.size.array.set(l.size, i * 4); A.uvr.array.set(l.uvr, i * 4); A.fx.array.set(l.fx, i * 4); A.an.array[i] = l.an; }
      cast.geometry.instanceCount = n; for (const q of ['at', 'size', 'uvr', 'fx', 'an']) A[q].needsUpdate = true;
    }
    return {
      group, F, rw, warm: [], get ready() { return ready; }, get k() { return k; },
      /** 要把整座军帐收进画面，镜头横竖各要看多宽（地图单位，画里的高） */
      need: (deg = 0) => { const c = Math.abs(Math.cos(deg * M.deg2rad)), n = Math.abs(Math.sin(deg * M.deg2rad)); return [W * c + D * n + 2 * (rw + F * 0.85), (D * c + W * n) * SP + F * 2.22 + rw * 2 * SP]; }, lift: F * 0.61, box: B,
      /** v：拉远的程度 0 … 1；图没取到时留在云里 */
      update(dt, rig, m, v) {
        if (!built && tex.rim && tex[S.art] && tex.prop) { built = true; furnish(); const go = () => { ready = true; }, R = SG.Gfx.renderer; try { Promise.all([group].concat(this.warm).map(o => R.compileAsync(o, SG.Gfx.camera))).then(go, go); } catch (e) { go(); } }      // 着色器在后台编好了，才许露面
        on = ready ? Math.min(1, on + dt / 1.2) : 0; k = v * smooth(0, 1, on); group.visible = k > 0 && ready; U.pmWar.value = k; if (group.visible) { table.scale.y = Math.max(0.001, smooth(0.10, 0.60, k)); stage(dt, rig, m); } return k;
      },
      dispose() { U.pmWar.value = 0; group.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); },
    };
  }
  SG.WarRoom = { load, build, SEAT, THINGS, STANDS };
})();
