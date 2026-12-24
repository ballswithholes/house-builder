'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 城外（SG.CityLand）

   从这座城在天下图上的位置向外看：江河海岸、道路、田、林、山势、气候都取自同一份地图（js/land.js），所以每座城望出去各不相同。
   城占住图上它那一小圈，外面照原样铺开；转一个角度，让水在左后方，港口码头就落在那里；没有水的城，山在背后。
   天按季节与气候换：晴、暮金、雨季、雪、秋、春。

   SG.CityLand.make({ region, x, y, key }, { S, api, set, season, mirror }) → Promise<land>
     land = { key, group, sky, port, town(幅), update(t, dt), dispose() }
   ========================================================================== */
(function () {
  const SG = window.SG; if (!SG || typeof THREE === 'undefined') return;
  const S0 = [0.2, 2.9], RT = 2.35, EX = 0.94, WD = 2.2;                 // 城心、城在场景里的半径、左右略宽、由城的比例过渡到图的比例要走多远
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  const STYLE = { c: 'hua', korea: 'hua', wa: 'hua', rome: 'med', persia: 'east', arab: 'east', silk: 'east', india: 'east', seasia: 'isle', africa: 'isle', steppe: 'north', north: 'north' };
  // 港口两幅（大港、小码头）、山十二种、船十种：图里的位置 [x, y, w, h]
  const PT = { hua: [[2, 1, 1532, 424], [2, 428, 1024, 205], [1536, 635]], med: [[2, 1, 1532, 428], [2, 432, 1024, 202], [1536, 636]], east: [[2, 1, 1532, 399], [2, 403, 1024, 204], [1536, 609]], isle: [[2, 1, 1532, 445], [2, 449, 1024, 248], [1536, 699]], north: [[2, 1, 1532, 413], [2, 417, 1024, 260], [1536, 679]] };
  const MT = [[6.7, 91, 669.3, 193.4], [689.4, 11.4, 669.3, 273.1], [1372, 12, 669.3, 272.4], [6.7, 301.2, 669.3, 271.1], [689.4, 373.5, 669.3, 198.8], [1372, 331.3, 669.3, 240.9], [6.7, 692, 669.3, 168], [689.4, 692, 669.3, 168], [1372, 675.3, 669.3, 184.7], [6.7, 947.7, 669.3, 200.1], [689.4, 975.1, 669.3, 172.7], [1372, 1001.9, 669.3, 145.9]], MS = [2048, 1151];
  const SH = [[4, 2, 179, 204], [208, 2, 178, 204], [412, 2, 173, 204], [616, 8, 196, 198], [820, 3, 179, 203], [4, 248, 196, 166], [208, 219, 196, 195], [412, 263, 196, 151], [616, 320, 196, 94], [820, 315, 196, 99]], SS = [1024, 420];
  const FLEET = { hua: [0, 5, 0, 5], med: [1, 6, 1, 6], east: [2, 7, 2, 6], isle: [3, 8, 3, 5], north: [4, 9, 4, 8] };

  // 天色给四野的调子：[r, g, b, 草木的浓淡]
  const WASH = { fair: [1, 1, 1, 0.92], gold: [1.06, 0.96, 0.82, 0.62], rain: [0.88, 0.93, 0.95, 0.85], winter: [0.80, 0.87, 1.10, 0.34], autumn: [1.05, 0.98, 0.88, 0.9], spring: [1.03, 1, 0.95, 0.9] };
  const texs = {}, tex = (A, k, o) => texs[k] || (texs[k] = A.file('env/' + k).then(() => A.texture(A.store[k], o)).catch(e => { delete texs[k]; throw e; }));
  let trees = null;
  async function leaves(winter) {
    const T = SG.PaintMap && SG.PaintMap._tx, Q = SG.Land; if (T && T.trees && (!winter || T.treesW)) return [T.trees, T.treesW || T.trees];
    return trees || (trees = Promise.all([Q.file('things'), Q.file('things-w')]).then(() => Promise.all([Q.picture('wtrees', { alpha: true }), Q.picture('wtrees-w', { alpha: true })])).catch(e => { trees = null; throw e; }));
  }

  // ---------------------------------------------------------------- 场景 ↔ 天下图 --
  function chart(L, X, Y, mirror, dock) {
    const wd = (x, y) => L.waterDist(x, y), fx = mirror ? -1 : 1; let best = null;
    // 最近的水；海与大湖优先
    const near = {}; for (let r = 0.3; r < 6.5; r += 0.15) for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2, x = X + Math.cos(a) * r, y = Y + Math.sin(a) * r; if (wd(x, y) > -0.03) continue; const k = L.at('a', 2, x, y) > 0.12 || L.inLake(x, y) ? 'sea' : 'river', o = near[k] || (near[k] = { r, x: 0, y: 0, n: 0 }); if (r < o.r + 0.7) { const g = Math.exp(-(r - o.r) * 3); o.x += Math.cos(a) * g; o.y += Math.sin(a) * g; o.n++; } }
    if (near.sea && (!near.river || near.sea.r < near.river.r + 1.3)) best = Object.assign({ kind: 'sea' }, near.sea); else if (near.river) best = Object.assign({ kind: 'river' }, near.river);
    // 图上标了码头的，就朝着码头
    if (dock) { const a = Math.atan2(dock.y - Y, dock.x - X); let r = 0.25; while (r < 6 && wd(X + Math.cos(a) * r, Y + Math.sin(a) * r) > -0.02) r += 0.03; best = { kind: dock.sea ? 'sea' : 'river', r: r < 6 ? r : Math.hypot(dock.x - X, dock.y - Y), x: Math.cos(a), y: Math.sin(a) }; }
    let rot; const pi = Math.PI, on = a => (fx > 0 ? a : pi - a);
    if (best && best.r < 5) rot = Math.atan2(best.y, best.x) - on(pi * 0.80);
    else { let mx = 0, my = 0; for (let r = 3; r < 26; r += 1.5) for (let i = 0; i < 36; i++) { const a = i / 36 * pi * 2, h = Math.max(0, L.surfaceY(X + Math.cos(a) * r, Y + Math.sin(a) * r) - 1.2) / r; mx += Math.cos(a) * h; my += Math.sin(a) * h; } rot = Math.hypot(mx, my) > 1.5 ? Math.atan2(my, mx) - on(pi * 0.46) : 0; }
    const r0 = clamp(best ? best.r - 0.14 : 1.1, 0.35, 1.1), k0 = r0 / RT, c = Math.cos(rot), s = Math.sin(rot);
    // 城的地界不是正圆：山背后、右后方多让出一些（画里看不见，立体时要站得下整座城）
    const RR = new Float32Array(256).fill(RT); if (SG.City3D) { const E = SG.City3D.EDGE; for (let i = 0; i < 256; i++) { const a = (i + 0.5) / 256 * 2 * pi - pi, dx = Math.cos(a) * EX, dy = Math.sin(a); let m = RT; for (let q = 0, j = E.length - 1; q < E.length; j = q++) { const x1 = E[q][0] - S0[0], y1 = -E[q][1] - S0[1], x2 = E[j][0] - S0[0], y2 = -E[j][1] - S0[1], ex = x2 - x1, ey = y2 - y1, den = dx * ey - dy * ex; if (Math.abs(den) < 1e-9) continue; const t = (x1 * ey - y1 * ex) / den, u = (x1 * dy - y1 * dx) / den; if (t > 0 && u >= 0 && u <= 1) m = Math.max(m, t + 0.05); } RR[i] = m; } const B = RR.slice(); for (let i = 0; i < 256; i++) { let s = 0; for (let k = -5; k <= 5; k++) s += B[(i + k + 256) % 256]; RR[i] = Math.max(s / 11, RT); } }
    const rim = (x, y) => { const a = (Math.atan2(y, x) / (2 * pi) + 0.5) * 256 - 0.5, i = Math.floor(a), f = a - i; return RR[(i + 256) % 256] * (1 - f) + RR[(i + 1) % 256] * f; };
    const tuck = (r, R) => (r < R ? r * RT / R : r - (R - RT) * Math.exp((R - r) / 2.2)), untuck = (q, R) => { if (q < RT) return q * R / RT; let r = q; for (let i = 0; i < 14; i++) r = q + (R - RT) * Math.exp((R - Math.max(r, R)) / 2.2); return r; };
    const rho = r => { const x = r - RT; return x < 0 ? r * k0 : r0 + k0 * x + (1 - k0) * (x < WD ? x * x / (2 * WD) : x - WD / 2); };
    const inv = q => { if (q <= r0) return q / k0; let a = RT, b = RT + q / Math.min(1, k0) + 8; for (let i = 0; i < 34; i++) { const m = (a + b) / 2; if (rho(m) < q) a = m; else b = m; } return (a + b) / 2; };
    return {
      best, rot, r0, k0, fx, c, s, rho, RR, rim,
      to(x, y) { let px = (x - S0[0]) / EX, py = y - S0[1]; const r = Math.hypot(px, py), k = r > 1e-4 ? rho(tuck(r, rim(px, py))) / r : k0; px *= k * fx; py *= k; return [X + px * c - py * s, Y + px * s + py * c]; },
      from(gx, gy) { gx -= X; gy -= Y; let px = (gx * c + gy * s) * fx, py = -gx * s + gy * c; const q = Math.hypot(px, py), k = q > 1e-4 ? untuck(inv(q), rim(px, py)) / q : 1; return [S0[0] + px * k * EX, S0[1] + py * k]; },
    };
  }

  const CARD_VS = `uniform float pmT;
attribute vec4 at, box; attribute vec2 size, opt; uniform vec2 ts; varying vec2 vUv, vQ; varying vec3 vW; varying vec2 vO;
void main() {
  vec3 Rr = normalize( vec3( viewMatrix[0][0], 0.0, viewMatrix[2][0] ) ); vQ = position.xy; vUv = ( box.xy + vec2( opt.x < 0.0 ? 1.0 - position.x : position.x, 1.0 - position.y ) * box.zw ) / ts;
  float bob = opt.y > 1.5 ? sin( pmT * 1.1 + at.x * 7.0 ) * 0.02 : 0.0; vW = at.xyz + size.x * ( position.x - 0.5 ) * Rr + vec3( 0.0, size.y * ( position.y - at.w + bob ), 0.0 ); vO = opt; gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 );
}`, CARD_FS = `
varying vec2 vUv, vQ; varying vec3 vW; varying vec2 vO; uniform sampler2D tA; uniform float snow, melt;
void main() { vec4 c = texture2D( tA, vUv ); if ( c.a < 0.02 ) discard; vec3 k = c.rgb / max( c.a, 0.01 ); float l = dot( k, vec3( 0.36, 0.50, 0.14 ) );
  k = mix( k, vec3( 0.93, 0.95, 0.99 ) * ( 0.42 + 0.75 * l ), snow * smoothstep( 0.05, 0.55, vQ.y + l * 0.4 ) * 0.8 ); float a = c.a * smoothstep( 0.0, melt, vQ.y );
  gl_FragColor = vec4( pmFar( pmDrift( k, vW.xy * 9.0 ) * pmTint, vW ) * a, a ); }`;
  /** 一批立着的画：list = [{ p:[x,y,z], w, h, box, flip, bob, foot }]，由远及近。 */
  function cards(list, t, ts, o) {
    const g = new THREE.InstancedBufferGeometry(), n = list.length, B = (a, k) => new THREE.InstancedBufferAttribute(new Float32Array(a), k);
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]); g.instanceCount = n;
    g.setAttribute('at', B(list.flatMap(c => [...c.p, c.foot || 0]), 4)); g.setAttribute('box', B(list.flatMap(c => c.box), 4)); g.setAttribute('size', B(list.flatMap(c => [c.w, c.h]), 2)); g.setAttribute('opt', B(list.flatMap(c => [c.flip ? -1 : 1, c.bob ? 2 : 1]), 2));
    const m = new THREE.Mesh(g, SG.Land.shader(CARD_VS, CARD_FS, Object.assign({}, SG.Land.BLEND), { tA: { value: t }, ts: { value: new THREE.Vector2(...ts) }, snow: { value: o.snow || 0 }, melt: { value: o.melt || 0.001 }, pmFog: { value: o.fog }, pmTint: o.tint })); m.frustumCulled = false; m.renderOrder = o.order; m.name = o.name; return m;
  }

  async function make(where, ctx) {
    const { S, api: A, set, season, mirror } = ctx, Q = SG.Land, L = await Q.load(where.region), warm = A.BALMY[set], C = chart(L, where.x, where.y, mirror, where.dock), style = STYLE[set] || 'hua';
    const dry = L.at('c', 0, where.x, where.y), typ = L.at('c', 1, where.x, where.y), cold = Math.min(1, L.at('c', 2, where.x, where.y) * 2), h0 = L.surfaceY(where.x, where.y);
    let seed = 7; for (const ch of String(where.key)) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483647; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; rnd();
    const sky = season === 3 ? (cold > 0.45 && !warm ? 'winter' : dry > 0.5 || warm ? 'gold' : 'autumn') : season === 1 ? (A.MONSOON[set] && dry < 0.6 ? 'rain' : dry > 0.55 ? 'gold' : 'fair') : season === 2 ? (warm || dry > 0.55 ? 'gold' : 'autumn') : dry > 0.55 ? 'gold' : warm ? 'fair' : 'spring';
    const wash = WASH[sky], tint = { value: new THREE.Vector3(1, 1, 1) }, fine = !A.lean(), fog = new THREE.Vector3(6.9, 164, 0.94), near = new THREE.Vector3(2.57, 46.9, 0.86);
    const [tS, tM, tT, tH] = await Promise.all([tex(A, 'sky-' + sky, { wrap: THREE.MirroredRepeatWrapping }), tex(A, 'mountains', { pre: true, mip: true }), leaves(season === 3), tex(A, 'ships', { pre: true, mip: true }), Q.materials(season)]);
    const group = new THREE.Group(), up = (x, y) => { const g = C.to(x, y), r = Math.hypot((x - S0[0]) / EX, y - S0[1]), f = smooth(RT * 0.98, RT * 2.0, r); return 2.3 * (1 - Math.exp(-Math.max(0, L.surfaceY(g[0], g[1]) - h0 * 0.95) * 0.30 * f / 2.3)); };
    // 与城一样，远处沿视线收拢；返回 [x, y, z, 缩了多少]
    const cT = Math.cos(A.TL), sT = Math.sin(A.TL), pz = (x, h, y) => -(h - A.CH) * sT + y * cT, warp = (x, h, y) => { const z = pz(x, h, y), k = z > 4 ? A.far(z) / z : 1; return [x * k, A.CH + (h - A.CH) * k, -y * k, k]; };
    const paintU = (x, y) => { const z = pz(x, 0, y); if (z < 0.1) return null; const u = 0.5 + x / z * A.F / A.AS, v = 0.5 - (-A.CH * cT + y * sT) / z * A.F; return [u, v]; };
    // 离城的画边多远（宽画 1536 宽的像素；城里 0）
    const dA = S.town && S.town.r, away = (x, y) => { const p = paintU(x, y), T = land._t; if (!p || !T) return 170; const i = Math.round((A.WX + A.WK * p[0]) * 383), j = Math.round(((A.WY + A.WK * p[1]) - 100 / 1024) * 1024 / 880 * 219); return i < 0 || j < 0 || i > 383 || j > 219 ? 170 : T.r.distA[j * 384 + i] / 1.5; };

    // ---- 天 ----
    const skyM = Q.shader(`uniform mat4 iP; varying vec3 vD; void main() { vec4 p = iP * vec4( position.xy, 1.0, 1.0 ); vD = mat3( transpose( viewMatrix ) ) * ( p.xyz / p.w ); gl_Position = vec4( position.xy, 0.99999, 1.0 ); }`, `
varying vec3 vD; uniform sampler2D tA; uniform vec4 sun;
void main() { vec3 d = normalize( vD ); float az = atan( d.x, - d.z ), el = atan( d.y, length( d.xz ) );
  vec3 c = texture2D( tA, vec2( 0.5 + az * 0.6366 + pmT * 0.0011, 1.0 - clamp( el / 0.56, 0.0, 1.0 ) ) ).rgb; c = mix( c, pmMist / max( pmTint, vec3( 0.2 ) ), 0.80 * exp( - max( el, 0.0 ) * 26.0 ) );
  vec2 q = vec2( az - sun.x, el - sun.y ); float r = length( q ); c += sun.w * vec3( 1.0, 0.86, 0.58 ) * ( 0.34 * exp( - r * 5.0 ) + 0.5 * exp( - r * r * 260.0 ) );
  c *= mix( vec3( 1.0 ), vec3( 0.20, 0.27, 0.46 ), pmNit ); if ( pmNit > 0.05 && el > 0.02 ) { vec2 g = vec2( az, el ) * 90.0, i = floor( g ), f = fract( g ) - 0.5; float h = fract( sin( dot( i, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); c += pmNit * step( 0.93, h ) * smoothstep( 0.16, 0.0, length( f + ( h - 0.96 ) * 6.0 ) ) * ( 0.6 + 0.4 * sin( pmT * 2.0 + h * 90.0 ) ) * smoothstep( 0.02, 0.2, el ); }
  gl_FragColor = vec4( c * mix( vec3( 1.0 ), pmTint, 1.0 - pmNit ), 1.0 ); }`, { depthTest: false, depthWrite: false }, { tA: { value: tS }, iP: { value: new THREE.Matrix4() }, sun: { value: new THREE.Vector4(0.42, 0.17, 0, sky === 'rain' ? 0 : sky === 'winter' ? 0.5 : 0.9) } });
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); const skyMesh = new THREE.Mesh(sg, skyM); skyMesh.frustumCulled = false; skyMesh.renderOrder = -30; group.add(skyMesh);

    // ---- 地 ----
    const pars = A.RAYS + `
uniform sampler2D cP, cD, cE2; uniform vec4 cM, cR; uniform vec3 cL;
vec2 toMap( vec2 s ) { vec2 p = ( s - vec2( ${S0[0]}, ${S0[1]} ) ) / vec2( ${EX}, 1.0 ); float r = length( p ), R = texture2D( cE2, vec2( atan( p.y, p.x ) * 0.1591549 + 0.5, 0.5 ) ).r, r1 = r < R ? r * ${RT} / R : r - ( R - ${RT} ) * exp( ( R - r ) / 2.2 ), x = r1 - ${RT}, q = x < 0.0 ? r1 * cR.y : cR.x + cR.y * x + ( 1.0 - cR.y ) * ( x < ${WD.toFixed(2)} ? x * x / ${(2 * WD).toFixed(2)} : x - ${(WD / 2).toFixed(2)} ); p *= q / max( r, 0.0001 ); p.x *= cR.z; return cM.xy + vec2( p.x * cM.z - p.y * cM.w, p.x * cM.w + p.y * cM.z ); }
// 城边的地染上画里城外的颜色，接得上
vec3 cityTone( vec3 c, vec2 s ) {
  if ( cR.w > 0.5 ) { vec2 p = ( s - vec2( ${S0[0]}, ${S0[1]} ) ) / vec2( ${EX}, 1.0 ); float r = length( p ), R = texture2D( cE2, vec2( atan( p.y, p.x ) * 0.1591549 + 0.5, 0.5 ) ).r; return mix( c, cL * ( 0.42 + 1.25 * dot( c, vec3( 0.36, 0.50, 0.14 ) ) ), 0.62 * exp( - max( r - R * 0.94, 0.0 ) / 1.1 ) ); }
  vec3 P = vec3( s.x, 0.0, - s.y ); float z = - ( P.y - ${A.CH} ) * ${sT.toFixed(6)} + s.y * ${cT.toFixed(6)}; if ( z < 0.12 ) return c; vec2 w = inWide( inPaint( P ) ); vec2 o = max( max( - w, w - 1.0 ), 0.0 ); w = clamp( w, 0.002, 0.998 );
  float d = texture2D( cD, w ).r * 170.0 + length( o ) * 900.0, k = exp( - d / 30.0 ); vec3 q = texture2D( cP, w ).rgb; return mix( c, q * ( 0.42 + 1.25 * dot( c, vec3( 0.36, 0.50, 0.14 ) ) ), k * 0.62 );
}`;
    const mat = Q.shader('attribute vec3 pw; varying vec3 vW; void main() { vW = pw; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }', '#define CITY\n#define LSC 0.115\n#define SHORE 0.55\nuniform vec2 lG;\n' + Q.GROUND_FS.replace('CITY_PARS', pars), { side: THREE.DoubleSide }, {
      lH: { value: L.tH }, lA: { value: L.ta }, lB: { value: L.tb }, lN: { value: L.tn }, lC: { value: L.tc }, lP: { value: new THREE.Vector2(L.nx, L.nz) }, lR: { value: new THREE.Vector4(L.x0, L.z1, 1 / (L.nx * L.r), 1 / (L.nz * L.r)) }, lG: { value: new THREE.Vector2(season === 2 ? 1 : season === 3 ? 0.55 : 0, season === 1 ? 1 : 0) }, pmFog: { value: fog }, pmTint: tint,
      cL: { value: new THREE.Vector3(0.4, 0.42, 0.16) }, cP: { value: null }, cD: { value: null }, cE2: { value: (() => { const t = new THREE.DataTexture(Uint16Array.from(C.RR, v => THREE.DataUtils.toHalfFloat(v)), 256, 1, THREE.RedFormat, THREE.HalfFloatType); t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; })() }, cM: { value: new THREE.Vector4(where.x, where.y, C.c, C.s) }, cR: { value: new THREE.Vector4(C.r0, C.k0, C.fx, 0) } });
    const gg = new THREE.BufferGeometry(), ground = new THREE.Mesh(gg, mat); ground.frustumCulled = false; ground.renderOrder = -15; ground.name = 'CityGround'; group.add(ground);
    const land = { key: '', group, sky, chart: C, where, _t: null };
    function lay() {
      const NR = fine ? 92 : 60, NA = fine ? 168 : 110, P = [], W = [], I = [];
      for (let i = 0; i <= NR; i++) { const r = 0.9 * Math.pow(52, i / NR); for (let j = 0; j <= NA; j++) { const a = j / NA * Math.PI * 2, x = S0[0] + Math.cos(a) * r * EX, y = S0[1] + Math.sin(a) * r; let h = up(x, y); const d = away(x, y); h -= 0.035 * (1 - smooth(6, 60, d)); const p = warp(x, h, y); P.push(p[0], p[1], p[2]); W.push(x, h, -y); if (i && j) { const o = i * (NA + 1) + j; I.push(o - NA - 2, o - NA - 1, o - 1, o - 1, o - NA - 1, o); } } }
      gg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); gg.setAttribute('pw', new THREE.Float32BufferAttribute(W, 3)); gg.setIndex(I);
    }

    // ---- 山 ----
    const peaks = []; {
      const st = 1.5, R = 58, V = new Map(), H = (i, j) => { const k = i * 1000 + j; let v = V.get(k); if (v === undefined) { const x = where.x + i * st, y = where.y + j * st; v = x < L.x0 + 4 || y < L.z0 + 4 || x > L.x1 - 4 || y > L.z1 - 4 ? -9 : L.surfaceY(x, y); V.set(k, v); } return v; }, n = Math.ceil(R / st);
      for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const d = Math.hypot(i, j) * st; if (d < 3.4 || d > R) continue; const h = H(i, j); if (h < Math.max(1.5, h0 + 0.9)) continue; let top = true; for (let q = -1; q <= 1 && top; q++) for (let p = -1; p <= 1; p++) if ((p || q) && H(i + p, j + q) > h) { top = false; break; } if (!top) continue; const gx = where.x + i * st, gy = where.y + j * st, [x, y] = C.from(gx, gy); if (y < 4.6 || Math.abs(x) > y * 1.35 + 1) continue; peaks.push({ x, y, h, gx, gy, d }); }
      peaks.sort((a, b) => (b.h - 0.6) / Math.pow(b.d, 0.8) - (a.h - 0.6) / Math.pow(a.d, 0.8));
    }
    const mt = p => { const d = L.at('c', 0, p.gx, p.gy), t = L.at('c', 1, p.gx, p.gy), ev = L.at('c', 2, p.gx, p.gy) * 2 - 1; if (ev > 0.25 || p.h > 5.4) return 3; if (d > 0.62 || style === 'east' && d > 0.30) return rnd() < 0.5 ? 6 : 7; if (d > 0.42) return style === 'med' ? 8 : t < 0.5 ? (style === 'hua' ? 4 : 11) : 7; if (t > 0.7) return style === 'isle' && rnd() < 0.5 ? 9 : 2; if (t > 0.52) return style === 'med' ? 8 : p.h > 2.6 ? 5 : rnd() < 0.4 ? 2 : 0; if (t < 0.32) return p.h > 3.2 ? 3 : 10; return p.h > 3 ? 1 : p.h > 2 ? 5 : style === 'north' ? 10 : 0; };
    const range = []; for (const p of peaks) { if (range.length > (fine ? 34 : 20)) break; const hh = clamp((p.h - 0.4) * 0.40, 0.42, 1.9) * (1 + p.d * 0.012); if (range.some(q => Math.abs(q.y - p.y) < 1.4 && Math.abs(q.x - p.x) < 0.9 * hh)) continue; const b = MT[mt(p)], y0 = up(p.x, p.y) * 0.62, w = warp(p.x, y0 - 0.02, p.y); range.push({ y: p.y, x: p.x, p: [w[0], w[1], w[2]], w: hh * b[2] / b[3] * w[3], h: hh * w[3], box: b, flip: rnd() < 0.5 }); }
    range.sort((a, b) => b.y - a.y); let peakM = null; if (range.length) group.add(peakM = cards(range, tM, MS, { order: -14, name: 'CityPeaks', tint, fog, melt: 0.22, snow: season === 3 && !warm ? cold : 0 }));

    // ---- 港口：水边最近的那一处 ----
    let port = null; const wet = (x, y) => { const g = C.to(x, y); return L.waterDist(g[0], g[1]); };
    if (where.dock && C.best) {
      const a = Math.PI * 0.80; let r = RT * 0.8; while (r < 7 && wet(S0[0] + Math.cos(a) * r * EX, S0[1] + Math.sin(a) * r) > -0.02) r += 0.04;
      if (r < 5) { const big = C.best.kind === 'sea', P = PT[style], b = P[big ? 0 : 1], w = big ? 2.5 : 1.5, h = w * b[3] / b[2], x = S0[0] + Math.cos(a) * r * EX - w * 0.20, y = S0[1] + Math.sin(a) * r + (big ? 0.35 : 0.12), q = warp(x, 0, y); port = { big, x, y, r, kind: C.best.kind, sx: S0[0] + Math.cos(a) * r * EX, sy: S0[1] + Math.sin(a) * r, real: !!SG.City3D }; const t = await tex(A, 'port-' + style, { pre: true, mip: true }); group.add(port.card = cards([{ p: [q[0], q[1] - 0.012, q[2]], w: w * q[3], h: h * q[3], box: b }], t, P[2], { order: -11, name: 'CityPort', tint, fog: near, melt: 0.05, snow: season === 3 && !warm ? cold * 0.5 : 0 })); }
    }
    land.port = port;

    // ---- 船：在水面上来回 ----
    const ships = []; {
      const W = []; for (let i = 0; i < 2600 && W.length < 240; i++) { const y = 1.0 + 13 * Math.pow(rnd(), 1.5), x = (rnd() - 0.62) * (y * 1.5 + 2.2); if (Math.hypot((x - S0[0]) / EX, y - S0[1]) < RT + 0.15) continue; if (wet(x, y) < -0.17) W.push([x, y]); }
      const N = Math.min(W.length > 60 ? 7 : W.length > 14 ? 4 : W.length > 5 ? 2 : 0, fine ? 9 : 5), F = FLEET[style]; let tries = 0;
      while (ships.length < N && tries++ < 260) { const a = W[(rnd() * W.length) | 0], b = W[(rnd() * W.length) | 0], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d < 0.7 || d > 6 || Math.abs(a[0] - b[0]) < 0.35) continue; let ok = true; for (let k = 1; k < 8 && ok; k++) if (wet(a[0] + (b[0] - a[0]) * k / 8, a[1] + (b[1] - a[1]) * k / 8) > -0.12) ok = false; if (!ok || ships.some(s => Math.hypot(s.a[0] - a[0], s.a[1] - a[1]) < 0.4)) continue; const i = ships.length, small = i % 2 === 1; ships.push({ a, b, d, s: rnd() * 40, v: small ? 0.035 : 0.05, box: SH[F[i % 4]], h: small ? 0.13 : (port && port.big) || W.length > 60 ? 0.34 : 0.22 }); }
    }
    const shipM = ships.length ? cards(ships.map(s => ({ p: [0, 0, 0], w: s.h * s.box[2] / s.box[3], h: s.h, box: s.box, bob: 1, foot: 0.05 })), tH, SS, { order: -10, name: 'CityShips', tint, fog: near }) : null; if (shipM) group.add(shipM);

    // ---- 路：图上通到这座城的几条 ----
    if (L.meta.roads || port) {
      const R = !L.meta.roads ? {} : L.roads || (L.roads = Object.fromEntries(Object.entries(L.meta.roads).map(([k, a]) => [k, Q.curve(a, 0.45)]))), P = [], W = [], E = [], I = [];
      for (const k in R) {
        const r = R[k], a = r[0], b = r[r.length - 1], da = Math.hypot(a[0] - where.x, a[1] - where.y), db = Math.hypot(b[0] - where.x, b[1] - where.y); if (Math.min(da, db) > 1.6) continue;
        const line = (da < db ? r : r.slice().reverse()).slice(0, 90).map(p => C.from(p[0], p[1])).filter(p => p[1] > -1.5 && Math.hypot((p[0] - S0[0]) / EX, p[1] - S0[1]) > RT * 0.86); strip(line);
      }
      // 城到码头也有一条路
      if (port) { const a = [S0[0] + (port.sx - S0[0]) * RT * 0.86 / port.r, S0[1] + (port.sy - S0[1]) * RT * 0.86 / port.r], b = [port.sx, port.sy], line = []; for (let i = 0; i <= 14; i++) { const t = i / 14, w = Math.sin(t * Math.PI) * 0.09 * Math.sin(t * 5 + 1); line.push([a[0] + (b[0] - a[0]) * t * 0.97 - (b[1] - a[1]) * w, a[1] + (b[1] - a[1]) * t * 0.97 + (b[0] - a[0]) * w]); } strip(line); }
      function strip(line) {
        const o = P.length / 3; let s = 0;
        const pts = []; for (let i = 0; i < line.length; i++) { const q = pts[pts.length - 1]; if (!q || Math.hypot(line[i][0] - q[0], line[i][1] - q[1]) > 0.10) { if (q) { const m = Math.min(8, Math.ceil(Math.hypot(line[i][0] - q[0], line[i][1] - q[1]) / 0.22)); for (let z = 1; z < m; z++) pts.push([q[0] + (line[i][0] - q[0]) * z / m, q[1] + (line[i][1] - q[1]) * z / m]); } pts.push(line[i]); } }
        pts.forEach((p, i) => { const u = pts[Math.max(0, i - 1)], v = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1, nx = -(v[1] - u[1]) / l * 0.062, ny = (v[0] - u[0]) / l * 0.062; if (i) s += Math.hypot(p[0] - u[0], p[1] - u[1]); for (const e of [-1, 1]) { const x = p[0] + nx * e, y = p[1] + ny * e, h = Math.max(0.004, up(x, y)) + 0.006, q = warp(x, h, y); P.push(q[0], q[1], q[2]); W.push(x, h, -y); E.push(e, s); } if (i) { const q = o + i * 2; I.push(q - 2, q - 1, q, q, q - 1, q + 1); } });
      }
      if (I.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('pw', new THREE.Float32BufferAttribute(W, 3)); g.setAttribute('rb', new THREE.Float32BufferAttribute(E, 2)); g.setIndex(I);
        const m = new THREE.Mesh(g, Q.shader('attribute vec3 pw; attribute vec2 rb; varying vec2 vR; varying vec3 vW; void main() { vR = rb; vW = pw; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); gl_Position.z -= 0.0012 * gl_Position.w; }', '#define LSC 0.115\n' + Q.TAKE + `
varying vec2 vR; varying vec3 vW; uniform float wn;
void main() { tP = vec2( vW.x, - vW.z ); tX = dFdx( tP ); tY = dFdy( tP ); vec4 z = texture2D( lZ, tP * 0.12 ); tV = z.r; float e = abs( vR.x ) + ( z.b - 0.5 ) * 0.42, a = ( 1.0 - smoothstep( 0.60, 0.94, e ) ) * 0.92; if ( a < 0.01 ) discard; vec3 c = take( 7.0, 6.0 ) * vec3( 1.02, 0.98, 0.90 ); c = mix( c, vec3( 0.86, 0.88, 0.92 ), 0.55 * wn ); gl_FragColor = vec4( pmFar( pmDrift( c, tP * 11.0 ) * pmTint, vW ) * a, a ); }`, Object.assign({}, Q.BLEND), { pmFog: { value: fog }, pmTint: tint, wn: { value: season === 3 && !warm ? cold : 0 } })); m.frustumCulled = false; m.renderOrder = -13.5; m.name = 'CityRoads'; group.add(m); }
    }

    // ---- 林木 ----
    const seen = (x, y) => { const p = paintU(x, y); return p && p[0] > -0.62 && p[0] < 1.62 && p[1] > 0.19 && p[1] < 1.37; };
    function plant(round) {
      const T = [], N = fine ? 15000 : 6000, cap = fine ? 5200 : 2000, X = port;
      // 画家看不见的那半圈：转到背后时才用得上
      if (round) for (let i = 0; i < N * 1.6 && T.length < cap; i++) {
        const a = rnd() * Math.PI * 2, q = 1 + 9 * Math.pow(rnd(), 1.7), R = C.rim(Math.cos(a), Math.sin(a)), r = R * 0.98 * q, x = S0[0] + Math.cos(a) * r * EX, y = S0[1] + Math.sin(a) * r, k = rnd(); if (seen(x, y)) continue; const g = C.to(x, y), sd = L.waterDist(g[0], g[1]); if (sd < 0.05) continue; if (X && (Math.abs(x - X.x) < (X.big ? 1.1 : 0.7) && Math.abs(y - X.y) < 0.5 || Math.hypot(x - X.sx, y - X.sy) < (X.big ? 0.95 : 0.6))) continue;
        const f = Q.flora(L, g[0], g[1], k, Math.max(sd, 0.43)), p = f[0] < 0.05 ? f[0] * 3.2 : Math.min(1, f[0] * 1.5); if (rnd() > p) continue; const s = f[2] * (0.085 + 0.015 * Math.max(0, r - 3)) * (0.75 + 0.5 * rnd()); T.push([x, up(x, y) - 0.004, -y, s, f[1], Math.min(1, L.at('c', 2, g[0], g[1]) * 2)]);
      }
      else for (let i = 0; i < N && T.length < cap; i++) {
        const v = 0.19 + 1.18 * Math.pow(rnd(), 1.25), z = A.KD / (v - A.VH), u = -0.62 + 2.24 * rnd(), k = rnd(), x = (u - 0.5) * A.AS / A.F * z, y = (z * cT - A.CH * 0 + (0.5 - v) / A.F * z * sT); if (z > 26) continue;
        const d = away(x, y); if (d < 14) continue; const g = C.to(x, y), sd = L.waterDist(g[0], g[1]); if (sd < 0.05) continue; if (X && (Math.abs(x - X.x) < (X.big ? 1.1 : 0.7) && Math.abs(y - X.y) < 0.5 || Math.hypot(x - X.sx, y - X.sy) < (X.big ? 0.95 : 0.6))) continue;
        const f = Q.flora(L, g[0], g[1], k, Math.max(sd, 0.43)), p = f[0] < 0.05 ? f[0] * 3.2 : Math.min(1, f[0] * 1.5); if (rnd() > p) continue;
        const h = up(x, y), s = f[2] * (0.078 + 0.016 * Math.max(0, z - 2)) * (0.75 + 0.5 * rnd()), w = warp(x, h - 0.004, y); T.push([w[0], w[1], w[2], s * w[3], f[1], Math.min(1, L.at('c', 2, g[0], g[1]) * 2)]);
      }
      T.sort((a, b) => a[2] - b[2]); if (!T.length) return null;
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]); g.instanceCount = T.length; g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(T.flatMap(a => a.slice(0, 4))), 4)); g.setAttribute('kd', new THREE.InstancedBufferAttribute(new Float32Array(T.flatMap(a => a.slice(4))), 2));
      const m = new THREE.Mesh(g, Q.shader(`uniform float pmT; uniform vec4 kt[20]; attribute vec4 at; attribute vec2 kd; varying vec2 vUv; varying vec3 vW; varying float vS, vC; varying vec4 vT;
void main() { float fx = fract( at.x * 7.31 ) < 0.5 ? position.x : 1.0 - position.x; vUv = vec2( ( mod( kd.x, 5.0 ) + fx * 0.98 + 0.01 ) / 5.0, ( floor( kd.x / 5.0 ) + 1.0 - position.y * 0.985 ) / 4.0 ); vec3 R = normalize( vec3( viewMatrix[0][0], 0.0, viewMatrix[2][0] ) );
  float sw = sin( pmT * 1.3 + at.x * 5.0 + at.z * 3.0 ) * 0.035 * position.y; vW = at.xyz + at.w * ( ( position.x - 0.5 + sw ) * R + vec3( 0.0, position.y - 0.03, 0.0 ) ); vS = 0.86 + 0.24 * fract( at.z * 5.17 ); vC = kd.y; vT = kt[ int( kd.x + 0.5 ) ]; gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 ); }`, `
uniform sampler2D tA, tB; uniform float sat; varying vec2 vUv; varying vec3 vW; varying float vS, vC; varying vec4 vT;
void main() { vec4 c = texture2D( tA, vUv ); if ( pmWin > 0.0 ) c = mix( c, texture2D( tB, vUv ), pmWin * smoothstep( 0.25, 0.75, vC ) ); if ( c.a < 0.36 ) discard; c.rgb /= max( c.a, 0.01 ); float l = dot( c.rgb, vec3( 0.36, 0.50, 0.14 ) ), leaf = 1.0 - smoothstep( 0.80, 0.92, fract( vUv.y * 4.0 ) );
  vec3 t = mix( c.rgb, vec3( l ) * 1.05, vT.a * leaf ) * mix( vec3( 1.0 ), vT.rgb, leaf ) * vS; t = mix( vec3( dot( t, vec3( 0.36, 0.50, 0.14 ) ) ), t, sat ); gl_FragColor = vec4( pmFar( pmDrift( t, vec2( vW.x, - vW.z ) * 11.0 ) * pmTint * 1.08, vW ), 1.0 ); }`, { side: THREE.DoubleSide }, { tA: { value: tT[0] }, tB: { value: tT[1] }, kt: Q.tint, pmFog: { value: near }, pmTint: tint, sat: { value: wash[3] } })); m.frustumCulled = false; m.renderOrder = -12; m.name = 'CityTrees'; return m;
    }

    // ---- 天气：雪、雨、花、叶、沙尘 ----
    const kind = sky === 'winter' ? 0 : sky === 'rain' ? 1 : season === 0 && !warm && dry < 0.4 ? 2 : season === 2 && !warm && dry < 0.45 ? 3 : 4, nW = Math.round((kind === 0 ? 420 : kind === 1 ? 520 : kind === 4 ? 70 : 90) * (fine ? 1 : 0.45));
    { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]); g.instanceCount = nW; g.setAttribute('sd', new THREE.InstancedBufferAttribute(Float32Array.from({ length: nW * 4 }, rnd), 4));
      const m = new THREE.Mesh(g, Q.shader(`uniform float pmT; attribute vec4 sd; uniform float kd; varying vec2 q; varying float vA, vK;
void main() { q = position.xy; float sp = kd < 0.5 ? 0.10 : kd < 1.5 ? 1.7 : kd < 3.5 ? 0.075 : -0.012; vec3 b = sd.xyz; b.y = fract( b.y - pmT * sp * ( 0.7 + 0.6 * sd.w ) ); b.x = fract( b.x + pmT * ( kd < 1.5 ? 0.006 : 0.014 ) * ( 0.5 + sd.w ) + sin( pmT * 0.7 + sd.w * 40.0 ) * ( kd < 1.5 && kd > 0.5 ? 0.0 : 0.012 ) );
  vec3 w = vec3( -2.9 + b.x * 6.2, -0.05 + b.y * 1.7, -0.7 - b.z * 4.4 ); vec4 v = viewMatrix * vec4( w, 1.0 ); float s = kd < 0.5 ? 0.0055 : kd < 1.5 ? 0.0022 : kd < 3.5 ? 0.0095 : 0.0042; float a = pmT * ( 1.0 + sd.w * 2.0 ) + sd.w * 30.0;
  vec2 e = kd < 0.5 || kd > 3.5 ? q * s : kd < 1.5 ? vec2( q.x * s, q.y * s * 22.0 ) : mat2( cos( a ), sin( a ), - sin( a ), cos( a ) ) * ( q * vec2( s, s * ( 0.35 + 0.4 * abs( sin( a * 1.7 ) ) ) ) ); v.xy += e * ( 0.7 + 0.6 * sd.w ); vK = sd.w; vA = smoothstep( 0.0, 0.10, b.y ) * smoothstep( 1.0, 0.88, b.y ) * smoothstep( 0.0, 0.06, b.x ) * smoothstep( 1.0, 0.94, b.x ); gl_Position = projectionMatrix * v; }`, `
uniform float kd; varying vec2 q; varying float vA, vK;
void main() { float r = length( q ), a = vA * ( kd < 1.5 && kd > 0.5 ? ( 1.0 - abs( q.x ) ) * ( 1.0 - abs( q.y ) ) * 0.34 : smoothstep( 1.0, kd < 0.5 ? 0.2 : kd < 3.5 ? 0.75 : 0.0, r ) ); vec3 c = kd < 0.5 ? vec3( 1.0 ) : kd < 1.5 ? vec3( 0.86, 0.92, 0.98 ) : kd < 2.5 ? mix( vec3( 1.0, 0.80, 0.86 ), vec3( 1.0, 0.92, 0.94 ), vK ) : kd < 3.5 ? mix( vec3( 0.86, 0.36, 0.14 ), vec3( 0.95, 0.70, 0.22 ), vK ) : vec3( 1.0, 0.93, 0.74 ); a *= kd > 3.5 ? 0.42 : 0.92; if ( a < 0.01 ) discard; gl_FragColor = vec4( c * pmTint * a, a ); }`, Object.assign({}, Q.BLEND), { kd: { value: kind } })); m.frustumCulled = false; m.renderOrder = 6; group.add(m); }

    let wood = null, ring = null, face3 = 9; const at = shipM && shipM.geometry.attributes, box = shipM && ships.map(s => s.box);
    Object.assign(land, {
      /** 换了一幅城（长大、升格）：城边的地跟着让开、染色。 */
      town(T) { const first = !this._t; this._t = T; mat.uniforms.cP.value = T.p.b; mat.uniforms.cD.value = T.r.dist; if (this._k === T.r.k) return; this._k = T.r.k; lay(); if (first || wood) { if (wood) { group.remove(wood); wood.geometry.dispose(); wood.material.dispose(); } wood = plant(); if (wood) group.add(wood); } },
      /** 立体：把背后那半圈也种上；码头换成真的。 */
      tone(c) { mat.uniforms.cL.value.set(...c); },
      round(on) { mat.uniforms.cR.value.w = on ? 1 : 0; if (on && !ring) { ring = plant(true); if (ring) group.add(ring); } if (ring) ring.visible = on; if (port && port.card) port.card.visible = !(on && port.real); },
      /** 转到另一边看时，山由远及近重排一遍。 */
      facing(yaw) { if (!peakM || Math.abs(yaw - face3) < 0.12) return; face3 = yaw; const s = Math.sin(yaw), c = Math.cos(yaw), L2 = range.slice().sort((a, b) => (a.p[0] * s + a.p[2] * c) - (b.p[0] * s + b.p[2] * c)), g = peakM.geometry.attributes; L2.forEach((q, i) => { g.at.setXYZW(i, ...q.p, 0); g.box.setXYZW(i, ...q.box); g.size.setXY(i, q.w, q.h); g.opt.setXY(i, q.flip ? -1 : 1, 1); }); for (const k of ['at', 'box', 'size', 'opt']) g[k].needsUpdate = true; },
      wet: (x, z) => { const g = C.to(x, -z); return L.waterDist(g[0], g[1]); }, up: (x, z) => up(x, -z), S0, RT, EX,
      update(t) {
        const tn = A.tones(); tint.value.set(tn[0] * wash[0], tn[1] * wash[1], tn[2] * wash[2]); skyM.uniforms.iP.value.copy(A.camera.projectionMatrixInverse);
        if (ships.length) { ships.forEach((s, i) => { const T = s.d / s.v, k = ((t + s.s * 9) % (2 * T)) / T, bk = k > 1, e = smooth(0, 1, bk ? 2 - k : k), x = s.a[0] + (s.b[0] - s.a[0]) * e, y = s.a[1] + (s.b[1] - s.a[1]) * e, w = warp(x, 0.002, y); at.at.setXYZW(i, w[0], w[1], w[2], 0.05); at.size.setXY(i, s.h * box[i][2] / box[i][3] * w[3], s.h * w[3]); at.opt.setX(i, (s.b[0] - s.a[0] < 0) !== bk ? -1 : 1); }); at.at.needsUpdate = at.size.needsUpdate = at.opt.needsUpdate = true; }
      },
      dispose() { group.traverse(m => { if (m.isMesh) { m.geometry.dispose(); m.material.dispose(); } }); },
      ships, peaks: range,
    });
    return land;
  }
  SG.CityLand = { make, chart };
})();
