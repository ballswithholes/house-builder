'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 立体城里的人（SG.City3DFolk）

   每套八个人（art/city/folk-<套>.js：百姓、妇人、农夫、老者、兵、卫士、铁匠、商人），都是有骨头的小模型，画稿贴在正、侧、背三面。
   动作在这里算（走、扛、推、锄、锤、刺、斗、射、说话），每人十一根骨头写进一张小贴图，八种人各画一次。
   走的路只取街、道、阶、城头，从不穿墙过屋。

   SG.City3DFolk.make({ set, T, U, LIT, townMat, lv, seed }) → Promise<{ group, update(t, dt), dispose() }>
   ========================================================================== */
(function () {
  const SG = window.SG; if (!SG || typeof THREE === 'undefined' || !SG.City3D) return;
  const A = SG.PaintCity, { Geo, M, C } = SG.CityKit3, PI = Math.PI, NB = 11, PAR = [-1, 0, 1, 1, 3, 1, 5, 0, 7, 0, 9];
  const HIP = 0, CH = 1, HD = 2, UL = 3, FL = 4, UR = 5, FR = 6, TL = 7, SL = 8, TR = 9, SR = 10;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t, ez = t => t * t * (3 - 2 * t), sin = Math.sin, cos = Math.cos;
  const MAN = 0, WOMAN = 1, FARMER = 2, ELDER = 3, SOLDIER = 4, GUARD = 5, SMITH = 6, TRADER = 7;

  // ---------------------------------------------------------------- 模型 --
  const sets = {};
  function load(set) {
    return sets[set] || (sets[set] = A.file('folk-' + set).then(async () => {
      const tex = await A.texture(A.store['folk-' + set], { mip: true }), F = A.extra['folk-' + set].map(d => {
        const s = atob(d.bin), a = new Uint8Array(s.length); for (let i = 0; i < a.length; i++) a[i] = s.charCodeAt(i); const b = a.buffer, n = d.n, g = new THREE.InstancedBufferGeometry(), p = new Int16Array(b, 0, n * 3), f = new Float32Array(n * 3); for (let i = 0; i < f.length; i++) f[i] = p[i] / 30000;
        g.setAttribute('position', new THREE.BufferAttribute(f, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b.slice(n * 6, n * 9)), 3, true)); const B = new Uint8Array(n * 4), q = n * 9; for (let i = 0; i < n; i++) { B[i * 4] = a[q + i * 2]; B[i * 4 + 1] = a[q + i * 2 + 1]; B[i * 4 + 2] = a[q + n * 2 + i]; B[i * 4 + 3] = a[q + n * 3 + i]; }
        g.setAttribute('bn', new THREE.BufferAttribute(B, 4)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b.slice(q + n * 4, q + n * 4 + d.t * 6)), 1)); d.g = g; d.bin = null; const j = d.j; d.piv = [[0, j.hip, 0], [0, j.waist, 0], [0, j.neck, 0], [j.sh[0], j.sh[1], 0], [j.el[0], j.el[1], 0], [-j.sh[0], j.sh[1], 0], [-j.el[0], j.el[1], 0], [0.05, j.hip - 0.02, 0], [0.05, j.knee, 0], [-0.05, j.hip - 0.02, 0], [-0.05, j.knee, 0]]; d.down = Math.atan2(j.ha[0] - j.sh[0], j.sh[1] - j.ha[1]) - 0.13; return d;
      }); A.store['folk-' + set] = null; return { tex, F };
    }).catch(e => { delete sets[set]; throw e; }));
  }
  const VS = `
attribute vec4 bn; attribute float pid; uniform highp sampler2D tB; varying vec3 vP, vN, vW, vR; varying float vU;
void main() {
  int y = int( pid + 0.5 ), a = int( bn.x + 0.5 ) * 3, b = int( bn.y + 0.5 ) * 3; float k = bn.z / 255.0; vec4 p = vec4( position, 1.0 );
  vec4 r0 = mix( texelFetch( tB, ivec2( b, y ), 0 ), texelFetch( tB, ivec2( a, y ), 0 ), k ), r1 = mix( texelFetch( tB, ivec2( b + 1, y ), 0 ), texelFetch( tB, ivec2( a + 1, y ), 0 ), k ), r2 = mix( texelFetch( tB, ivec2( b + 2, y ), 0 ), texelFetch( tB, ivec2( a + 2, y ), 0 ), k );
  vW = vec3( dot( r0, p ), dot( r1, p ), dot( r2, p ) ); vR = normalize( vec3( dot( r0.xyz, normal ), dot( r1.xyz, normal ), dot( r2.xyz, normal ) ) ); vP = position; vN = normal; vU = bn.w / 255.0; gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 );
}`, FS = `
varying vec3 vP, vN, vW, vR; varying float vU; uniform sampler2D tA; uniform vec2 uF, uS, uB, vK;
void main() {
  vec3 n = normalize( vN ), w = vec3( pow( abs( n.z ), 3.0 ), pow( abs( n.x ), 3.0 ) * vU, 0.0 ); w /= w.x + w.y + 1e-4; float v = vK.y - vP.y * vK.x;
  vec3 c = ( n.z > 0.0 ? texture2D( tA, vec2( uF.x * vP.x + uF.y, v ) ).rgb : texture2D( tA, vec2( uB.x * vP.x + uB.y, v ) ).rgb ) * w.x + texture2D( tA, vec2( uS.x * vP.z + uS.y, v ) ).rgb * w.y;
  vec3 N = normalize( vR ); float s = lit( vW + sun * 0.02, N ), l = smoothstep( -0.4, 0.9, dot( N, sun ) ); c *= mix( vec3( 0.60, 0.61, 0.68 ), vec3( 1.22, 1.13, 0.96 ), l * mix( 0.25, 1.0, s ) );
  gl_FragColor = vec4( pmFar( c * pmTint * ( 1.0 + 0.35 * pmNit ), vW ), 1.0 );
}`;

  // ---------------------------------------------------------------- 手里的东西（以人高为 1） --
  const TOOLS = {
    spear(G) { G.post(0, 0, -0.42, 0.88, 0.011, [0.62, 0.45, 0.32]); G.poly(4, 0.022, 0.001, 0.88, 1.02, M.block, { s: 0.4, t: [1.3, 1.35, 1.45] }); G.poly(5, 0.03, 0.012, 0.80, 0.88, M.palace, { s: 2, t: [1.5, 0.35, 0.25] }); },
    hoe(G) { G.post(0, 0, -0.20, 0.72, 0.012, [0.95, 0.72, 0.48]); G.box(0.13, 0.02, 0.13, M.block, { y: 0.69, z: 0.06, s: 0.4, t: [0.72, 0.74, 0.8] }); },
    hammer(G) { G.post(0, 0, -0.06, 0.26, 0.013, [0.95, 0.72, 0.48]); G.box(0.07, 0.07, 0.15, M.block, { y: 0.24, s: 0.4, t: [0.55, 0.56, 0.62] }); },
    sword(G) { G.box(0.10, 0.02, 0.035, M.gold, { y: 0.05, s: 0.4 }); G.post(0, 0, -0.06, 0.05, 0.013, [0.5, 0.3, 0.2]); G.box(0.034, 0.46, 0.010, M.block, { y: 0.07, s: 0.5, batter: 0.003, t: [1.35, 1.4, 1.5] }); },
    shield(G) { for (const k of [1, -1]) G.at(0, 0, 0.012 * k, k > 0 ? 0 : PI, g => g.quad([-0.16, -0.16, 0], [0.16, -0.16, 0], [0.16, 0.16, 0], [-0.16, 0.16, 0], 16 + C.rack, [0.665, 0.895, 0.86, 0.675], [1, 1, 1], 1, 2)); },
    bow(G) { let p = null; for (let i = 0; i <= 8; i++) { const a = (i / 8 - 0.5) * 2.1, q = [0, sin(a) * 0.36, 0.30 - cos(a) * 0.32 + 0.02]; if (p) { const d = 0.010; G.quad([-d, p[1], -p[2]], [d, p[1], -p[2]], [d, q[1], -q[2]], [-d, q[1], -q[2]], M.plank, [0.1, 0.5, 0.2, 0.4], [0.8, 0.5, 0.35], 1, 2); G.quad([0, p[1], -p[2] - d], [0, p[1], -p[2] + d], [0, q[1], -q[2] + d], [0, q[1], -q[2] - d], M.plank, [0.1, 0.5, 0.2, 0.4], [0.8, 0.5, 0.35], 1, 2); } p = q; } },
    yoke(G) { G.at(0, 0, 0, 0, g => { g.box(0.022, 0.022, 1.02, M.plank, { y: 0, s: 0.4, t: [0.9, 0.7, 0.5] }); for (const k of [1, -1]) { for (const e of [1, -1]) g.quad([-0.012 * e, -0.36, 0.49 * k], [0.012 * e, -0.36, 0.49 * k], [0.004 * e, 0, 0.49 * k], [-0.004 * e, 0, 0.49 * k], M.plank, [0.1, 0.5, 0.2, 0.3], [0.7, 0.6, 0.45], 1, 2); g.at(0, -0.50, 0.49 * k, 0, q => { q.poly(8, 0.075, 0.105, 0, 0.13, M.thatch, { s: 0.3, top: M.thatch, t: [0.86, 0.72, 0.52] }); for (const [x, z] of [[-0.04, 0.02], [0.04, -0.03], [0.0, 0.05], [0.01, -0.01]]) q.poly(5, 0.036, 0.022, 0.12, 0.17, M.jade, { s: 0.4, a0: x * 40, top: M.jade, t: [0.95, 1.25, 0.6] }); }); } }); },
    pack(G) { G.box(0.24, 0.26, 0.15, M.cloth, { s: 0.5, t: [0.72, 0.55, 0.38], batter: 0.02 }); G.poly(6, 0.05, 0.05, 0, 0.001, M.cloth, {}); G.at(-0.15, 0.25, -0.03, 0, g => g.box(0.30, 0.07, 0.08, M.cloth, { x: 0.15, s: 0.5, t: [0.55, 0.62, 0.72] })); },
    parasol(G) { G.post(0, 0, -0.1, 0.62, 0.009, [0.9, 0.7, 0.5]); G.polyRoof(8, 0.30, 0.52, 0.12, { lay: M.cloth, T: 0.5, lift: 0, t: [1.02, 0.80, 0.62], rt: [0.8, 0.5, 0.4], tip: 0.03 }); },
    basket(G) { G.poly(8, 0.09, 0.13, 0, 0.12, M.thatch, { s: 0.3, top: M.thatch, t: [0.86, 0.72, 0.52] }); for (const [x, z] of [[-0.05, 0.03], [0.05, -0.03], [0.0, 0.05], [0.0, -0.05]]) G.at(x, 0.10, z, 0, g => g.poly(6, 0.045, 0.02, 0, 0.07, M.palace, { s: 1.5, top: M.palace, t: [1.35, 0.55, 0.3] })); },
    flag(G) { G.post(0, 0, -0.42, 1.25, 0.011, [0.62, 0.45, 0.32]); G.banner(0.20, 1.22, 0, 0.36, 0.60); },
    cart(G) { G.at(0, 0, 0, 0, g => { g.box(0.62, 0.05, 0.95, M.plank, { y: 0.34, s: 0.7 }); for (const x of [-0.30, 0.30]) { g.box(0.03, 0.16, 0.95, M.plank, { x, y: 0.38, s: 0.7 }); g.box(0.035, 0.035, 0.75, M.plank, { x: x * 0.86, y: 0.42, z: -0.78, s: 0.7 }); for (const k of [1, -1]) g.quad([x * 1.16 + 0.012 * k, 0, 0.32 * k], [x * 1.16 + 0.012 * k, 0, -0.32 * k], [x * 1.16 + 0.012 * k, 0.64, -0.32 * k], [x * 1.16 + 0.012 * k, 0.64, 0.32 * k], 16 + C.target, [0.22, 0.72, 0.78, 0.20], [0.62, 0.48, 0.38], 1, 2); } g.box(0.5, 0.03, 0.03, M.plank, { y: 0.44, z: -1.12, s: 0.7 }); for (const [x, z, k] of [[-0.14, 0.24, 0], [0.13, 0.20, 1], [-0.12, -0.16, 1], [0.14, -0.20, 0], [0, 0.02, 0]]) g.at(x, 0.39, z, x * 9, q => (k ? q.box(0.24, 0.24, 0.24, M.plank, { s: 0.5, t: [1.05, 0.9, 0.7] }) : q.poly(7, 0.13, 0.10, 0, 0.30, M.cloth, { s: 0.5, top: M.cloth, t: [0.92, 0.76, 0.52] }))); }); },
  };

  // ---------------------------------------------------------------- 动作 --
  // P = 十一根骨头的欧拉角；O = 身子的起伏；K = 手里东西的姿势
  const P = new Float32Array(NB * 3), O = [0, 0, 0], K = { rx: 0, ry: 0, rz: 0, mode: 0 }; let DN = 0.45;
  const R = (b, x, y, z) => { P[b * 3] = x; P[b * 3 + 1] = y || 0; P[b * 3 + 2] = z || 0; }, rest = () => { P.fill(0); O[0] = O[1] = O[2] = 0; K.rx = K.ry = K.rz = K.mode = 0; R(UL, 0, 0, -DN); R(UR, 0, 0, DN); };
  function legs(ph, a) { const s = sin(ph), c = cos(ph); R(TL, -s * a); R(TR, s * a); R(SL, Math.max(0, c) * a * 1.3 + 0.05); R(SR, Math.max(0, -c) * a * 1.3 + 0.05); O[1] = Math.abs(c) * 0.012 * a * 2 - 0.012; P[HIP * 3 + 1] = s * 0.10; P[CH * 3 + 1] = -s * 0.17; }
  const POSE = {
    walk(t, ph) { rest(); legs(ph, 0.5); const s = sin(ph); R(UL, s * 0.45, 0, -DN); R(UR, -s * 0.45, 0, DN); R(FL, -0.25 - 0.15 * s); R(FR, -0.25 + 0.15 * s); P[CH * 3] = 0.05; },
    idle(t, ph) { rest(); const b = sin(t * 1.3 + ph); R(UL, 0.02 * b, 0, -DN); R(UR, -0.02 * b, 0, DN); R(FL, -0.35); R(FR, -0.3); P[HD * 3 + 1] = sin(t * 0.43 + ph * 3) * 0.5; P[CH * 3 + 1] = sin(t * 0.31 + ph) * 0.12; R(TL, -0.03, 0, 0.03); R(TR, 0.03, 0, -0.03); },
    talk(t, ph) { POSE.idle(t, ph); const g = Math.max(0, sin(t * 0.8 + ph * 2)); R(UR, -0.5 * g - 0.1, 0, DN * (1 - 0.4 * g)); R(FR, -1.1 * g - 0.3 + sin(t * 5 + ph) * 0.18 * g); P[HD * 3] = sin(t * 2.1 + ph) * 0.07; },
    guard(t, ph) { rest(); R(UR, -0.55, 0, DN * 0.55); R(FR, -0.95); R(FL, -0.12); P[HD * 3 + 1] = sin(t * 0.35 + ph) * 0.55; },
    march(t, ph) { rest(); legs(ph, 0.55); R(UR, -0.55, 0, DN * 0.55); R(FR, -0.95); R(UL, sin(ph) * 0.5, 0, -DN); R(FL, -0.2); },
    push(t, ph) { rest(); legs(ph, 0.45); P[CH * 3] = 0.22; R(UL, -0.55, 0, -DN * 1.05); R(UR, -0.55, 0, DN * 1.05); R(FL, -0.45); R(FR, -0.45); },
    yoke(t, ph) { rest(); legs(ph, 0.46); O[1] += 0.01 * sin(ph * 2); R(UR, -1.9, 0.2, DN); R(FR, -1.4); R(UL, sin(ph) * 0.35, 0, -DN); },
    pack(t, ph) { rest(); legs(ph, 0.42); P[CH * 3] = 0.24; P[HD * 3] = -0.2; R(UL, -0.7, 0, -DN * 1.1); R(UR, -0.7, 0, DN * 1.1); R(FL, -1.7); R(FR, -1.7); },
    shade(t, ph) { rest(); legs(ph, 0.36); R(UR, -0.7, 0, DN * 0.7); R(FR, -1.5); R(UL, sin(ph) * 0.25, 0, -DN); R(FL, -0.3); },
    head(t, ph) { rest(); legs(ph, 0.36); R(UR, -2.75, 0, -0.2); R(FR, -0.55); R(UL, sin(ph) * 0.3, 0, -DN); },
    hoe(t, ph) { rest(); const u = ((t * 0.62 + ph) % 1 + 1) % 1, k = u < 0.45 ? ez(u / 0.45) : u < 0.58 ? 1 - ez((u - 0.45) / 0.13) : 0; P[CH * 3] = mix(0.62, -0.02, k); P[HD * 3] = mix(-0.1, 0.1, k); const a = mix(-0.75, -2.35, k); R(UR, a, 0, DN * 1.25); R(UL, a - 0.12, 0, -DN * 1.25); R(FR, mix(-0.35, -0.7, k)); R(FL, mix(-0.2, -0.6, k)); R(TL, -0.35); R(TR, 0.28); R(SL, 0.3); R(SR, 0.1); O[1] = -0.03; K.rx = mix(2.35, 0.25, k); },
    hammer(t, ph) { rest(); const u = ((t * 0.95 + ph) % 1 + 1) % 1, k = u < 0.5 ? ez(u / 0.5) : u < 0.62 ? 1 - ez((u - 0.5) / 0.12) : 0; P[CH * 3] = mix(0.42, 0.06, k); P[CH * 3 + 1] = mix(0.15, -0.35, k); R(UR, mix(-0.75, -2.5, k), 0, DN * 0.9); R(FR, mix(-0.45, -1.1, k)); R(UL, -0.75, 0, -DN * 0.9); R(FL, -0.55); R(TL, -0.22); R(TR, 0.2); K.rx = mix(1.9, -0.2, k); },
    pick(t, ph) { rest(); const s = sin(t * 2.2 + ph * 6); P[CH * 3] = 0.95 + 0.06 * s; P[HD * 3] = -0.35; R(UR, -0.95 + 0.25 * s, 0, DN); R(UL, -0.95 - 0.25 * s, 0, -DN); R(FR, -0.3); R(FL, -0.3); R(TL, -0.45); R(TR, 0.1); R(SL, 0.7); R(SR, 0.45); O[1] = -0.07; },
    thrust(t, ph) { rest(); const u = ((t * 0.42 + ph) % 1 + 1) % 1, k = u < 0.12 ? ez(u / 0.12) : u < 0.5 ? 1 : u < 0.8 ? 1 - ez((u - 0.5) / 0.3) : 0; R(TL, mix(-0.25, -0.75, k)); R(TR, mix(0.25, 0.6, k)); R(SL, mix(0.2, 0.65, k)); R(SR, 0.05); O[1] = mix(-0.015, -0.07, k); O[2] = 0.10 * k; P[HIP * 3 + 1] = -0.45; P[CH * 3] = 0.14 * k; R(UR, mix(-0.25, -1.15, k), 0, DN * 0.7); R(FR, mix(-1.45, -0.5, k)); R(UL, mix(-0.95, -1.45, k), 0, -DN * 0.6); R(FL, mix(-0.9, -0.15, k)); K.rx = 1.52; },
    beat(t, ph) { rest(); for (const [u, f, q] of [[UL, FL, 0], [UR, FR, PI]]) { const s = Math.max(0, sin(t * 6.3 + ph + q)); R(u, -0.7 - s * 1.0, 0, (u === UL ? -1 : 1) * DN); R(f, -0.8); } P[CH * 3] = 0.12; },
    draw(t, ph) { rest(); const u = ((t * 0.26 + ph) % 1 + 1) % 1, k = u < 0.18 ? ez(u / 0.18) : u < 0.72 ? 1 : u < 0.76 ? 1 - (u - 0.72) / 0.04 : 0, up = u < 0.1 ? ez(u / 0.1) : u < 0.9 ? 1 : 1 - ez((u - 0.9) / 0.1); P[HIP * 3 + 1] = -1.2; P[CH * 3 + 1] = -0.2; P[HD * 3 + 1] = 1.25; R(UL, -0.25 * up, 0, mix(-DN, 0.95, up)); R(FL, 0, 0, 0.0); R(UR, -0.9 * up, 0, DN * 0.6 - 0.35 * up); R(FR, -1.0 * up - 0.9 * k); R(TL, 0, 0, 0.14); R(TR, 0, 0, -0.14); K.ry = -1.2; },
    spar(t, ph, me) {
      rest(); const u = ((t * 0.55 + ph) % 1 + 1) % 1, a = me ? (u + 0.5) % 1 : u, k = a < 0.16 ? ez(a / 0.16) : a < 0.24 ? 1 : a < 0.32 ? 1 - ez((a - 0.24) / 0.08) * 1 : 0, hit = a > 0.24 && a < 0.42, block = a > 0.72 && a < 0.92; legs(t * 3 + ph * 7, 0.12); R(TL, -0.35); R(TR, 0.3); R(SL, 0.35); O[1] = -0.03; O[2] = hit ? 0.12 : block ? -0.06 : 0;
      P[CH * 3] = hit ? 0.25 : 0.05; P[CH * 3 + 1] = -0.45 * k + (hit ? 0.35 : 0); R(UR, block ? -1.6 : mix(-0.9, -2.7, k), 0, block ? -0.2 : DN * 0.8); R(FR, block ? -0.9 : hit ? -0.15 : -0.7); R(UL, -0.8, 0, -DN); R(FL, -1.1); K.rx = block ? 0.2 : hit ? 1.5 : mix(0.5, -0.7, k); K.rz = block ? 1.3 : 0;
    },
  };

  // ---------------------------------------------------------------- 路 --
  function way(L, y) {
    const o = [], g = i => L[clamp(i, 0, L.length - 1)]; for (let i = 0; i < L.length - 1; i++) { const n = Math.max(1, Math.ceil(Math.hypot(L[i + 1][0] - L[i][0], L[i + 1][1] - L[i][1]) / 0.06)); for (let k = 0; k < n; k++) { const t = k / n, a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2), q = j => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t); o.push([q(0), q(1)]); } } o.push(L[L.length - 1].slice());
    const D = [0]; for (let i = 1; i < o.length; i++) D.push(D[i - 1] + Math.hypot(o[i][0] - o[i - 1][0], o[i][1] - o[i - 1][1])); return { P: o, D, T: D[D.length - 1], y };
  }
  function on(w, s) { s = w.loop ? ((s % w.T) + w.T) % w.T : clamp(s, 0, w.T); let a = 0, b = w.D.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (w.D[m] <= s) a = m; else b = m; } const f = (s - w.D[a]) / (w.D[b] - w.D[a] || 1), p = w.P[a], q = w.P[b]; return [mix(p[0], q[0], f), mix(p[1], q[1], f), q[0] - p[0], q[1] - p[1]]; }

  // ---------------------------------------------------------------- 谁在哪里做什么 --
  function cast(T, lv, seed, lean) {
    let sd = (seed % 2147483646) + 77; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, RR = (a, b) => a + (b - a) * rnd(), W = SG.City3D.W, L = [], H = T.H; for (let i = 0; i < 6; i++) rnd();
    const ways = T.ways.map(w => Object.assign(way(w.l, w.y), w)), tot = ways.reduce((a, w) => a + w.T * w.k, 0), big = Math.max(lv.houses, lv.trade), n = Math.round([48, 78, 108][big - 1] * (lean ? 0.5 : 1));
    const LOOK = [[MAN, 'walk'], [WOMAN, 'walk'], [TRADER, 'walk'], [FARMER, 'yoke', 'yoke'], [WOMAN, 'head', 'basket'], [ELDER, 'walk'], [MAN, 'pack', 'pack'], [WOMAN, 'shade', 'parasol'], [MAN, 'push', 'cart'], [FARMER, 'walk'], [TRADER, 'pack', 'pack'], [MAN, 'walk']];
    const walker = (w, look, o) => L.push(Object.assign({ c: look[0], pose: look[1], tool: look[2], w, s: rnd() * w.T, dir: rnd() < 0.5 ? 1 : -1, v: look[1] === 'push' ? 0.030 : look[0] === ELDER ? 0.026 : RR(0.034, 0.043), off: RR(0.25, 0.95) * w.w * 0.5, ph: rnd() * 6, h: RR(0.0485, 0.0535) * (look[0] === WOMAN ? 0.95 : 1) }, o));
    for (let i = 0; i < n; i++) { let r = rnd() * tot, w = ways[0]; for (const x of ways) { r -= x.T * x.k; if (r <= 0) { w = x; break; } } let k = LOOK[(i * 5 + (rnd() * 3 | 0)) % LOOK.length]; if (k[1] === 'push' && !w.big) k = LOOK[0]; walker(w, k); }
    const stand = (c, pose, x, z, yaw, o) => L.push(Object.assign({ c, pose, x, z, yaw, ph: rnd() * 6, h: RR(0.049, 0.053) }, o));
    // 市集：摊主与看货的人
    for (const [x, z, yaw] of T.stalls) { stand([TRADER, WOMAN, MAN][rnd() * 3 | 0], 'talk', x - sin(yaw) * 0.022, z - cos(yaw) * 0.022, yaw); if (rnd() < 0.8) { const e = RR(-0.05, 0.05), d = RR(0.075, 0.10); stand([WOMAN, MAN, ELDER, WOMAN][rnd() * 4 | 0], 'talk', x + sin(yaw) * d + cos(yaw) * e, z + cos(yaw) * d - sin(yaw) * e, yaw + PI + RR(-0.4, 0.4)); } }
    // 街角说话的
    for (const [x, z] of T.chat) { const a = rnd() * 6.28, m = rnd() < 0.4 ? 3 : 2; for (let i = 0; i < m; i++) { const b = a + i * 2 * PI / m; stand([MAN, WOMAN, ELDER, TRADER, FARMER][rnd() * 5 | 0], 'talk', x + sin(b) * 0.026, z + cos(b) * 0.026, b + PI); } }
    // 广场上追着跑的孩子
    for (const [c, r] of T.play || []) { const w = Object.assign(way(Array.from({ length: 13 }, (_, i) => [c[0] + sin(i / 6 * PI) * r, c[1] + cos(i / 6 * PI) * r * 0.8])), { w: 0.02, loop: 1 }), s0 = rnd() * w.T; for (let i = 0; i < (lean ? 2 : 3); i++) walker(w, [i & 1 ? WOMAN : MAN, 'walk'], { s: s0 - i * 0.055, dir: 1, v: 0.072, h: 0.032 + 0.003 * i, off: 0.004 * i }); }
    // 田里
    const f = T.field, at = (s, t) => { const a = [mix(f[0][0], f[1][0], s), mix(f[0][1], f[1][1], s)], b = [mix(f[3][0], f[2][0], s), mix(f[3][1], f[2][1], s)]; return [mix(a[0], b[0], t), mix(a[1], b[1], t)]; };
    for (let i = 0; i < 2 + lv.farm * 2; i++) { const p = at(RR(0.12, 0.9), [0.30, 0.62, 0.46, 0.78, 0.18, 0.55, 0.70, 0.36][i]); stand(i % 4 === 3 ? WOMAN : FARMER, i % 3 === 2 ? 'pick' : 'hoe', p[0], p[1], RR(-0.6, 0.6) + (i & 1 ? 1.3 : -1.2), i % 3 === 2 ? {} : { tool: 'hoe' }); }
    // 铁匠
    for (const [x, z, yaw] of T.anvils.slice(0, lv.smith)) stand(SMITH, 'hammer', x, z, yaw, { tool: 'hammer', h: 0.054 });
    // 校场
    const D = T.drill, foot = lv.recruit > 1 ? SOLDIER : MAN, two = (x, z, yaw, ph) => { const d = 0.030; stand(foot, 'spar', x + sin(yaw) * d, z + cos(yaw) * d, yaw + PI, { tool: 'sword', two: 'shield', ph, me: 0 }); stand(foot, 'spar', x - sin(yaw) * d, z - cos(yaw) * d, yaw, { tool: 'sword', two: 'shield', ph, me: 1 }); };
    if (D) {
      const g = (s, t) => { const a = [mix(D[0][0], D[1][0], s), mix(D[0][1], D[1][1], s)], b = [mix(D[3][0], D[2][0], s), mix(D[3][1], D[2][1], s)]; return [mix(a[0], b[0], t), mix(a[1], b[1], t)]; }, yw = Math.atan2(D[3][0] - D[0][0], D[3][1] - D[0][1]);
      const rows = [0, 2, 3][lv.train - 1], cols = [0, 3, 5][lv.train - 1]; for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const p = g(0.16 + j * 0.13, 0.22 + i * 0.24); stand(SOLDIER, 'thrust', p[0], p[1], yw, { tool: 'spear', ph: 0, h: 0.0515 }); }
      if (rows) { const p = g(0.05, 0.9); stand(GUARD, 'beat', p[0], p[1], yw + PI); }
      for (let i = 0; i < [2, 1, 2][lv.train - 1]; i++) { const p = g([0.34, 0.68][i] + (rows ? 0.30 : 0), rows ? 0.55 + i * 0.25 : 0.55); if (i === 0 || !rows) two(p[0], p[1], yw + 1.1 + i, i * 0.37); }
      for (const [x, z, tx, tz] of T.butts.slice(0, lv.train + 1)) stand(foot, 'draw', x, z, Math.atan2(tx - x, tz - z), { tool: 'bow', ph: rnd() });
    }
    // 门卒、殿前卫士
    const who = lv.attack === 3 ? GUARD : SOLDIER; for (const [x, z, yaw] of T.posts) stand(who, 'guard', x, z, yaw, { tool: 'spear', h: 0.0535 }); for (const [x, z, yaw, y] of T.court) stand(lv.appoint > 1 ? GUARD : SOLDIER, 'guard', x, z, yaw, { tool: 'spear', h: 0.0535, up: y });
    // 城头巡哨、街上的队伍
    for (const w0 of T.beats) { const w = Object.assign(way(w0.l), w0), m = Math.max(1, Math.round(w.T / 1.5)); for (let i = 0; i < m; i++) walker(w, [lv.build === 3 ? GUARD : SOLDIER, 'march', 'spear'], { s: w.T * (i + 0.5) / m, off: 0, v: 0.032, dir: i & 1 ? 1 : -1, h: 0.052 }); }
    for (const w0 of [ways.find(x => x.big) || ways[0], T.squad]) if (w0 && lv.recruit > 0) { const w = w0.T ? w0 : Object.assign(way(w0.l.concat([w0.l[0]])), w0), s0 = rnd() * w.T, nr = Math.max(2, [2, 3, 5][lv.recruit - 1] - (lean ? 1 : 0)), squad = { s: s0, dir: 1 }; for (let i = -1; i < nr; i++) for (let j = 0; j < (i < 0 ? 1 : 2); j++) walker(w, [i < 0 ? GUARD : SOLDIER, 'march', i < 0 ? 'flag' : 'spear'], { s: s0, sq: squad, lag: i * 0.052 + 0.06, off: i < 0 ? 0.01 : (j - 0.5) * 0.044 + 0.01, v: 0.040, ph: j * 0.1, dir: 1, h: 0.052 }); }
    return L;
  }

  // ---------------------------------------------------------------- 造 --
  const PUFF_VS = `attribute vec4 at; attribute vec2 op; varying vec2 vQ; varying float vA, vK, vS; varying vec3 vW;
uniform float pmT; void main() { float t = fract( pmT * mix( 0.16, 0.9, step( 0.5, op.x ) ) * ( op.x > 1.5 ? 0.0 : 1.0 ) + at.w ), fire = step( 0.5, op.x ), s; vec3 p = at.xyz; vQ = position.xy; vK = op.x; vS = at.w;
  if ( op.x < 0.5 ) { p += vec3( t * 0.10 + sin( pmT * 0.7 + at.w * 9.0 ) * 0.012 * t, t * 0.30, t * 0.03 ); s = ( 0.016 + t * 0.052 ) * op.y; vA = smoothstep( 0.0, 0.12, t ) * pow( 1.0 - t, 1.5 ) * 0.42; }
  else if ( op.x < 1.5 ) { p += vec3( sin( at.w * 40.0 + pmT ) * 0.012 * t, t * 0.10, cos( at.w * 31.0 ) * 0.014 * t ); s = 0.0026 * op.y; vA = 1.0 - t; }
  else { s = op.y * ( 0.92 + 0.08 * sin( pmT * 9.0 + at.w * 30.0 ) ); vA = 1.0; }
  vec4 v = viewMatrix * vec4( p, 1.0 ); v.xy += position.xy * s; v.z += op.x > 1.5 ? 0.02 : 0.0; vW = p; gl_Position = projectionMatrix * v; }`, PUFF_FS = `
varying vec2 vQ; varying float vA, vK, vS; varying vec3 vW; void main() { float r = length( vQ ); if ( r > 1.0 ) discard; if ( vK < 0.5 ) { float n = texture2D( lZ, vQ * 0.09 + vec2( vS * 3.0, vS * 7.0 - pmT * 0.02 ) ).r, a = vA * smoothstep( 1.0, 0.2, r + ( n - 0.5 ) * 0.9 ); vec3 c = mix( vec3( 0.80, 0.79, 0.78 ), vec3( 0.95 ), n ) * pmTint; gl_FragColor = vec4( pmFar( c, vW ) * a, a ); return; }
  float g = vK < 1.5 ? vA * smoothstep( 1.0, 0.0, r ) : exp( - r * r * 4.0 ) * ( 0.30 + 0.35 * pmNit ) * smoothstep( 1.0, 0.7, r ); gl_FragColor = vec4( vec3( 1.0, 0.62, 0.22 ) * g * ( vK < 1.5 ? 1.6 : 1.0 ), 0.0 ); }`;
  const BLOB_VS = `attribute vec4 at; varying vec2 vQ; varying vec3 vW; void main() { vQ = position.xy; vW = at.xyz + vec3( position.x * at.w, 0.0035, - position.y * at.w ); gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 ); gl_Position.z -= 0.0002 * gl_Position.w; }`, BLOB_FS = 'varying vec2 vQ; varying vec3 vW; void main() { float a = smoothstep( 1.0, 0.25, length( vQ ) ) * 0.38; if ( a < 0.01 ) discard; gl_FragColor = vec4( 0.0, 0.0, 0.0, a ); }';
  const quadG = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]); return g; };

  async function make(o) {
    const S = await load(o.set), SZ = 1.17, T = o.T, U = o.U, sh = SG.Land.shader, group = new THREE.Group(), L = cast(T, o.lv, o.seed, A.lean()), N = L.length, data = new Float32Array((NB * 3) * N * 4), tB = new THREE.DataTexture(data, NB * 3, N, THREE.RGBAFormat, THREE.FloatType); tB.magFilter = tB.minFilter = THREE.NearestFilter; tB.needsUpdate = true;
    const meshes = [], own = [];
    S.F.forEach((d, c) => {
      const who = L.map((p, i) => (p.c === c ? i : -1)).filter(i => i >= 0); if (!who.length) return; const g = new THREE.InstancedBufferGeometry(); for (const k of ['position', 'normal', 'bn']) g.setAttribute(k, d.g.attributes[k]); g.setIndex(d.g.index); g.instanceCount = who.length; g.setAttribute('pid', new THREE.InstancedBufferAttribute(Float32Array.from(who), 1));
      const V = a => new THREE.Vector2(...a), m = new THREE.Mesh(g, sh(VS, o.LIT + FS, { side: THREE.DoubleSide }, Object.assign({}, U, { tA: { value: S.tex }, tB: { value: tB }, uF: { value: V(d.uv[0]) }, uS: { value: V(d.uv[1]) }, uB: { value: V(d.uv[2]) }, vK: { value: V(d.v) } }))); m.name = 'Folk3D' + c; meshes.push(m);
    });
    // 东西
    const tools = {}; const need = {}; for (const p of L) for (const k of [p.tool, p.two]) if (k) need[k] = (need[k] || 0) + 1;
    for (const k in need) { const G = new Geo(); G.zone = 10; TOOLS[k](G); const m = new THREE.InstancedMesh(G.mesh().solid, o.townMat, need[k]); m.name = 'Tool ' + k; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); tools[k] = { m, n: 0 }; meshes.push(m); own.push(m); }
    // 影子、烟火
    const bg = quadG(), bA = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); bg.setAttribute('at', bA); bg.instanceCount = N; const blob = new THREE.Mesh(bg, sh(BLOB_VS, BLOB_FS, Object.assign({}, SG.Land.BLEND))); blob.renderOrder = -7.5; meshes.push(blob);
    const pf = []; T.smokes.forEach((p, i) => { for (let j = 0; j < 7; j++) pf.push([...p, j / 7 + i * 0.37, 0, i < 3 ? 1.2 : 0.8]); }); T.fires.forEach((p, i) => { for (let j = 0; j < 8; j++) pf.push([...p, j / 8 + i * 0.13, 1, 1]); pf.push([...p, i * 0.3, 2, 0.085]); });
    const pg = quadG(); pg.setAttribute('at', new THREE.InstancedBufferAttribute(Float32Array.from(pf.flatMap(p => p.slice(0, 4))), 4)); pg.setAttribute('op', new THREE.InstancedBufferAttribute(Float32Array.from(pf.flatMap(p => p.slice(4))), 2)); pg.instanceCount = pf.length; const puff = new THREE.Mesh(pg, sh(PUFF_VS, PUFF_FS, Object.assign({}, SG.Land.BLEND))); puff.renderOrder = -3; meshes.push(puff);
    for (const m of meshes) { m.frustumCulled = false; m.matrixAutoUpdate = false; group.add(m); if (!m.renderOrder) m.renderOrder = -6; }

    // 骨头：3×4 的矩阵，连父骨一起乘下来
    const BM = new Float32Array(NB * 12), RT = new Float32Array(12), tm = new Float32Array(12), m4 = new THREE.Matrix4();
    const mul = (o2, oi, a, ai, b, bi) => { for (let r = 0; r < 3; r++) { const x = a[ai + r * 4], y = a[ai + r * 4 + 1], z = a[ai + r * 4 + 2]; for (let c = 0; c < 4; c++) o2[oi + r * 4 + c] = x * b[bi + c] + y * b[bi + 4 + c] + z * b[bi + 8 + c] + (c === 3 ? a[ai + r * 4 + 3] : 0); } };
    const rot = (o2, x, y, z, px, py, pz, qx, qy, qz) => { const a = cos(x), b = sin(x), c = cos(y), d = sin(y), e = cos(z), f = sin(z), de = d * e, df = d * f, ce = c * e, cf = c * f; const m = [ce + df * b, de * b - cf, a * d, a * f, a * e, -b, cf * b - de, df + ce * b, a * c]; o2[0] = m[0]; o2[1] = m[1]; o2[2] = m[2]; o2[4] = m[3]; o2[5] = m[4]; o2[6] = m[5]; o2[8] = m[6]; o2[9] = m[7]; o2[10] = m[8]; o2[3] = qx - (m[0] * px + m[1] * py + m[2] * pz); o2[7] = qy - (m[3] * px + m[4] * py + m[5] * pz); o2[11] = qz - (m[6] * px + m[7] * py + m[8] * pz); };
    const tq = new Float32Array(12);
    function hold(k, p, d, left) {
      const tl = tools[k], b = (left ? FL : FR) * 12, j = d.j, hx = (left ? 1 : -1) * j.ha[0], hy = j.ha[1] - 0.01, h = p.h; let x = BM[b] * hx + BM[b + 1] * hy + BM[b + 3], y = BM[b + 4] * hx + BM[b + 5] * hy + BM[b + 7], z = BM[b + 8] * hx + BM[b + 9] * hy + BM[b + 11];
      let rx = K.rx, ry = K.ry, rz = K.rz; if (k === 'yoke') { x = -0.10; y = j.sh[1] + 0.055 + O[1]; z = 0; rx = 0; } else if (k === 'pack') { x = 0; y = 0.50; z = -0.13; rx = 0.2; } else if (k === 'basket') { x = 0; y = 0.99 + O[1]; z = 0; } else if (k === 'cart') { x = 0; y = 0; z = 1.28; rx = 0; } else if (k === 'shield') { rx = 0; ry = 0.25; rz = 0; z += 0.05; } else if (k === 'parasol') { rx = 0.12; } else if (k === 'bow') { ry = K.ry; }
      rot(tm, rx, ry, rz, 0, 0, 0, x, y, z); mul(tq, 0, RT, 0, tm, 0); const e = tl.m.instanceMatrix.array, i = tl.n++ * 16; e[i] = tq[0]; e[i + 1] = tq[4]; e[i + 2] = tq[8]; e[i + 3] = 0; e[i + 4] = tq[1]; e[i + 5] = tq[5]; e[i + 6] = tq[9]; e[i + 7] = 0; e[i + 8] = tq[2]; e[i + 9] = tq[6]; e[i + 10] = tq[10]; e[i + 11] = 0; e[i + 12] = tq[3]; e[i + 13] = tq[7]; e[i + 14] = tq[11]; e[i + 15] = 1;
    }
    let last = -1;
    function update(t, dt) {
      if (last === t) return; last = t; dt = Math.min(dt, 0.1); for (const k in tools) tools[k].n = 0; const moved = new Set();
      for (let i = 0; i < N; i++) {
        const p = L[i], d = S.F[p.c]; let x = p.x, z = p.z, y;
        if (p.w) {
          const w = p.w; if (p.sq) { const q = p.sq; if (!moved.has(q)) { moved.add(q); q.s += p.v * dt * q.dir; if (w.loop) { if (q.s > w.T) q.s -= w.T; } else if (q.s > w.T + 0.4) q.dir = -1; else if (q.s < -0.4) q.dir = 1; } p.dir = q.dir; p.s = w.loop ? q.s - p.lag : clamp(q.s - p.lag * q.dir, 0, w.T); } else { p.s += p.v * dt * p.dir; if (w.loop) { if (p.s > w.T) p.s -= w.T; else if (p.s < 0) p.s += w.T; } else if (p.s > w.T) { p.s = w.T; p.dir = -1; } else if (p.s < 0) { p.s = 0; p.dir = 1; } }
          const q = on(w, p.s), a = Math.atan2(q[2] * p.dir, q[3] * p.dir), g = p.off; x = q[0] - cos(a) * g; z = q[1] + sin(a) * g; if (p.yaw === undefined) { p.yaw = a; p.X = x; p.Z = z; } let e = a - p.yaw; e -= Math.round(e / (2 * PI)) * 2 * PI; p.yaw += e * (1 - Math.exp(-dt * 5)); const f = 1 - Math.exp(-dt * 6); x = p.X += (x - p.X) * f; z = p.Z += (z - p.Z) * f; y = w.top !== undefined ? w.top + (w.hill ? T.H(x, z) : 0) : T.H(x, z) + (w.lift || 0); p.ph += p.v / p.h * 5.9 * dt;
        } else y = p.up !== undefined ? p.up : T.H(x, z);
        DN = d.down; POSE[p.pose](t, p.ph, p.me); const yaw = p.yaw, h = p.h * SZ, c = cos(yaw), s = sin(yaw); RT[0] = c * h; RT[1] = 0; RT[2] = s * h; RT[3] = x; RT[4] = 0; RT[5] = h; RT[6] = 0; RT[7] = y; RT[8] = -s * h; RT[9] = 0; RT[10] = c * h; RT[11] = z;
        for (let b = 0; b < NB; b++) { const v = d.piv[b], q = b * 3; if (b) rot(tm, P[q], P[q + 1], P[q + 2], v[0], v[1], v[2], v[0], v[1], v[2]); else rot(tm, P[0], P[1], P[2], 0, v[1], 0, O[0], v[1] + O[1], O[2]); if (b) mul(BM, b * 12, BM, PAR[b] * 12, tm, 0); else BM.set(tm, 0); mul(data, (i * NB + b) * 12, RT, 0, BM, b * 12); }
        if (p.tool) hold(p.tool, p, d, p.tool === 'bow'); if (p.two) hold(p.two, p, d, true); bA.setXYZW(i, x, y, z, h * 0.34);
      }
      tB.needsUpdate = true; bA.needsUpdate = true; for (const k in tools) { tools[k].m.count = tools[k].n; tools[k].m.instanceMatrix.needsUpdate = true; }
    }
    return { group, update, count: N, list: L, dispose() { tB.dispose(); for (const m of meshes) { m.geometry.dispose(); if (m.material !== o.townMat) m.material.dispose(); if (m.isInstancedMesh) m.dispose(); } } };
  }
  SG.City3DFolk = { make, load, POSE, TOOLS };
})();
