'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 立体的城（SG.City3D）

   与画同一处布局、同一套料，但每座屋、楼、墙、田、树都是单独的真模型：可以绕一整圈看，可以走进街里看。
   几何由 js/city3d-kit.js 搭；料与立牌各十六格在 art/city/mat-<套>.js；街上的人在 js/city3d-folk.js；城外与画共用 js/city-land.js。
   一座城合成一份几何、一张贴图阵、一张不动的日影：全城三四次绘制。

   SG.City3D.make({ set, season, lv: {建筑: 1–3}, seed, api }) → Promise<city>
     city = { group, H(x, z), update(t, dt, cam), shade(renderer), ray(o, d) → 建筑, top(建筑) → [x, y, z], hover(权重[]), regrow(级, [建筑], 秒, 完, 先后), dispose() }
   SG.City3D.rig()                看城的镜头：转、推、移、放缩（paint-city.js 用它，并在它与画家的镜头之间过渡）
   ========================================================================== */
(function () {
  const SG = window.SG; if (!SG || typeof THREE === 'undefined' || !SG.CityKit3 || !SG.PaintCity) return;
  const { Geo, M, C } = SG.CityKit3, A = SG.PaintCity, KEY = A.KEY, Z = Object.fromEntries(KEY.map((k, i) => [k, i])), NONE = 10;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t, smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); }, PI = Math.PI;

  // ---------------------------------------------------------------- 地势与方位 --
  // 城墙四角：前墙从 A（左后）到 B（右前），往里 2.6；城心的山在 K
  const FA = [-1.71, -4.04], FL = 3.866, FX = [0.794, 0.608], FN = [0.608, -0.794], DP = 2.7, YAW = -0.6535;
  const Q = (f, n) => [FA[0] + FX[0] * f + FN[0] * n, FA[1] + FX[1] * f + FN[1] * n], back = (x, z) => { x -= FA[0]; z -= FA[1]; return [x * FX[0] + z * FX[1], x * FN[0] + z * FN[1]]; };
  const HILL = Q(1.76, 1.52), GATE = 2.595;
  /** 画上的一点（百分比）落在平地上的哪里。 */
  const cT = Math.cos(A.TL), sT = Math.sin(A.TL);
  const W = (u, v) => { u /= 100; v /= 100; const z = A.KD / Math.max(0.05, v - A.VH); return [(u - 0.5) * A.AS / A.F * z, -(cT + (0.5 - v) / A.F * sT) * z]; };
  // 城的地界（墙外留一圈，前面到大路外）
  const EDGE = [W(-24, 50), W(-26, 66), W(-24, 86), W(-6, 104), W(22, 118), W(60, 124), W(98, 124), W(122, 112), W(128, 88), W(130, 68), Q(FL + 0.55, 0.9), Q(FL + 0.5, DP + 0.45), Q(1.8, DP + 0.55), Q(-0.28, DP + 0.32), Q(-0.32, 1.2), Q(-0.32, 0.0)];
  function edge(x, z) { let d = 1e9, c = false; for (let i = 0, j = EDGE.length - 1; i < EDGE.length; j = i++) { const a = EDGE[i], b = EDGE[j], ex = b[0] - a[0], ez = b[1] - a[1], t = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez), 0, 1); d = Math.min(d, Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t)); if (a[1] > z !== b[1] > z && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c ? d : -d; }

  const VSH = `
uniform float pmT, gr[11], gh[11]; varying vec3 vW, vN, vT; varying vec2 vUv; varying float vA, vG; flat varying vec3 vL;
`;
  const LIT = `
precision highp sampler2DArray; precision highp sampler2DShadow;
uniform sampler2DArray tM; uniform sampler2DShadow tS; uniform mat4 shM; uniform vec3 sun; uniform float hv[11], snow, shOn; uniform vec3 tint[16], leaf;
float lit( vec3 w, vec3 n ) {
  if ( shOn < 0.5 ) return 1.0; vec4 q = shM * vec4( w + n * 0.010, 1.0 ); vec3 p = q.xyz * 0.5 + 0.5; if ( p.x < 0.002 || p.y < 0.002 || p.x > 0.998 || p.y > 0.998 ) return 1.0; p.z -= 0.0008;
  float s = 0.0, e = 0.00055; for ( int i = 0; i < 4; i ++ ) s += texture( tS, vec3( p.xy + e * ( i == 0 ? vec2( -0.9, -0.3 ) : i == 1 ? vec2( 0.3, -0.9 ) : i == 2 ? vec2( 0.9, 0.3 ) : vec2( -0.3, 0.9 ) ), p.z ) ); return s * 0.25;
}
vec3 light( vec3 c, vec3 n, float ao, float s ) { vec3 a = mix( vec3( 0.46, 0.42, 0.42 ), vec3( 0.52, 0.56, 0.64 ), n.y * 0.5 + 0.5 ) * ( 0.42 + 0.58 * ao ); return c * ( a + vec3( 1.02, 0.90, 0.68 ) * max( dot( n, sun ), 0.0 ) * s ); }
`;
  const TOWN_VS = `
attribute vec4 lz, tone;` + VSH + `
void main() {
  int i = int( lz.y + 0.5 ); float g = gr[ i ], b = lz.w / 128.0 - 0.5; vec3 p = position; vG = 1.0;
  if ( g < 1.0 ) vG = g < 0.001 ? -9.0 : ( gh[ i ] + 0.05 ) * g - 0.03 + 0.012 * sin( p.x * 31.0 + p.z * 23.0 ) - max( p.y - b, 0.0 ); // still building: how far below the top course
  vec3 n0 = normal;
#ifdef USE_INSTANCING
  p = ( instanceMatrix * vec4( p, 1.0 ) ).xyz; n0 = normalize( mat3( instanceMatrix ) * n0 );
#endif
  if ( lz.z > 3.5 ) { float s = sin( pmT * 2.1 + p.x * 21.0 + p.y * 17.0 ) * 0.0035; p.x += s; p.z += s * 1.4 + 0.002; }
  vW = p; vN = n0; vUv = uv; vL = vec3( lz.x, lz.y, lz.z ); vT = tone.rgb * 2.0079; vA = tone.a; gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
}`, TOWN_FS = LIT + `
varying vec3 vW, vN, vT; varying vec2 vUv; varying float vA, vG; flat varying vec3 vL;
void main() {
  if ( vG < 0.0 ) discard;
  vec4 t = texture( tM, vec3( vUv, vL.x ) ); if ( vL.x > 15.5 ) { if ( t.a < 0.42 ) discard; }
  vec3 n = normalize( vN ); float fl = vL.z; bool flat2 = mod( floor( fl / 2.0 ), 2.0 ) > 0.5, lamp = mod( fl, 2.0 ) > 0.5; if ( flat2 ) n = normalize( vec3( n.x * 0.25, 0.6, n.z * 0.25 ) + sun * 0.5 );
  float l = dot( t.rgb, vec3( 0.36, 0.50, 0.14 ) ); vec3 c = t.rgb * vT;
  if ( vL.x < 15.5 ) c *= tint[ int( vL.x + 0.5 ) ]; else if ( vL.x < 24.5 ) c = mix( c, l * leaf * vT, 0.6 * smoothstep( -0.04, 0.10, t.g - t.r * 0.86 ) );
  float sn = snow * smoothstep( 0.35, 0.75, n.y ) * ( flat2 ? 0.55 : 1.0 ) * smoothstep( 0.16, 0.42, l * 0.55 + texture2D( lZ, vW.xz * 0.9 ).r * 0.75 ); c = mix( c, vec3( 0.90, 0.94, 1.0 ) * ( 0.70 + 0.36 * l ), sn * 0.9 );
  float s = lit( vW, n ), h = hv[ int( vL.y + 0.5 ) ]; vec3 k = light( pmDrift( c, vec2( vW.x, - vW.z ) * 11.0 ), n, vA, s );
  k *= 1.0 + 0.16 * h; k += h * vec3( 0.20, 0.135, 0.04 ) * ( 0.35 + pow( 1.0 - abs( dot( n, normalize( pmEye - vW ) ) ), 2.0 ) ); k += exp( - vG * 34.0 ) * vec3( 0.62, 0.43, 0.16 );
  k *= pmTint;
  if ( lamp && pmNit > 0.01 ) { float w = smoothstep( 0.62, 0.85, t.r ) * smoothstep( 0.05, 0.25, t.r - t.b ); if ( vL.x > 3.5 && vL.x < 6.5 ) w = step( 0.30, vUv.x ) * step( vUv.x, 0.73 ) * step( 0.27, vUv.y ) * step( vUv.y, 0.64 ) * smoothstep( 0.42, 0.62, l ) * ( vL.x > 4.5 && vL.x < 5.5 ? 0.0 : 1.0 ); k = mix( k, vec3( 1.25, 0.86, 0.42 ) * ( 0.35 + l ), w * pmNit ); }
  gl_FragColor = vec4( pmFar( k, vW ), 1.0 );
}`;
  // 立牌：绕竖轴朝着镜头，俯看时略往后仰
  const CARD_VS = `
attribute vec4 at, op; attribute vec3 ct;` + VSH + `uniform vec4 bx[16]; uniform vec3 sunR; uniform float toSun; varying vec2 vQ; varying float vH;
void main() {
  int k = int( op.x + 0.5 ), zi = int( op.y + 0.5 ); vec4 b = bx[ k ]; float w = at.w, h = w * ( b.w - b.y ) / ( b.z - b.x ), g = gr[ zi ]; vec3 R = toSun > 0.5 ? sunR : normalize( vec3( viewMatrix[0][0], 0.0, viewMatrix[2][0] ) );
  vec3 Fw = vec3( - viewMatrix[0][2], 0.0, - viewMatrix[2][2] ); float dn = clamp( - ( - viewMatrix[1][2] ), 0.0, 1.0 ), up = toSun > 0.5 ? 1.0 : 1.0 - dn * dn * 0.22; Fw = normalize( Fw + vec3( 1e-4, 0.0, 0.0 ) );
  vec2 q = position.xy; vQ = q; float sw = op.z * sin( pmT * 1.25 + at.x * 5.0 + at.z * 3.0 ) * 0.022 * q.y * h; h *= g < 1.0 ? smoothstep( 0.0, 1.0, g ) : 1.0;
  vW = at.xyz + R * ( q.x * w + sw ) + vec3( 0.0, q.y * h * up, 0.0 ) + ( toSun > 0.5 ? vec3( 0.0 ) : Fw * q.y * h * dn * 0.45 ); vN = vec3( 0.0, 1.0, 0.0 ); vT = ct; vH = h; vA = 1.0; vG = g;
  float u = op.w > 0.5 ? 0.5 - q.x : 0.5 + q.x; vUv = vec2( mix( b.x, b.z, u ), mix( b.w, b.y, q.y ) ); vL = vec3( op.x + 16.0, op.y, op.z ); gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 );
}`, CARD_FS = LIT + `
varying vec3 vW, vN, vT; varying vec2 vUv, vQ; varying float vA, vG, vH; flat varying vec3 vL;
void main() {
  vec4 t = texture( tM, vec3( vUv, vL.x ) ); float a = clamp( ( t.a - 0.45 ) / max( fwidth( t.a ), 0.02 ) + 0.5, 0.0, 1.0 ); if ( a < 0.05 ) discard;
  float l = dot( t.rgb, vec3( 0.36, 0.50, 0.14 ) ), lf = vL.x < 21.5 ? smoothstep( -0.04, 0.10, t.g - t.r * 0.86 ) : 0.0; vec3 c = mix( t.rgb, l * mix( leaf * vT * 1.06, vT * 1.55, step( 1.06, vT.r ) ), lf * mix( 0.72, 1.0, step( 1.06, vT.r ) ) );
  c = mix( c, vec3( 0.93, 0.96, 1.0 ) * ( 0.55 + 0.7 * l ), snow * smoothstep( 0.10, 0.62, vQ.y + l * 0.4 - 0.12 ) * 0.86 );
  float s = lit( vW + vec3( 0.0, 0.02, 0.0 ) + sun * vH * 0.30, vec3( 0.0, 1.0, 0.0 ) ), h = hv[ int( vL.y + 0.5 ) ]; vec3 k = pmDrift( c, vec2( vW.x, - vW.z ) * 11.0 ) * mix( vec3( 0.56, 0.60, 0.68 ), vec3( 1.12, 1.07, 0.97 ), s ) * mix( 0.80, 1.04, smoothstep( 0.0, 0.5, vQ.y ) );
  k *= 1.0 + 0.16 * h; k += h * vec3( 0.10, 0.07, 0.02 ); gl_FragColor = vec4( pmFar( k * pmTint, vW ), a );
}`;
  // 城里的地：草、土、石板、垄，由一张小图说明哪里是哪样
  const SOIL_VS = `
attribute float ed; varying float vE; varying vec3 vW, vN; void main() { vE = ed; vW = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); gl_Position.z -= 0.00025 * gl_Position.w; }`, SOIL_FS = LIT + `
varying float vE; varying vec3 vW, vN; uniform sampler2D tG; uniform vec4 gb; uniform float pad;
void main() {
  vec2 p = vW.xz; vec4 z = texture2D( lZ, p * 0.31 ), y = texture2D( lZ, p * 1.7 ); float a = smoothstep( 0.0, 0.16, vE + ( z.r - 0.5 ) * 0.34 + ( y.g - 0.5 ) * 0.10 ); if ( a < 0.01 ) discard;
  vec3 m = texture2D( tG, ( p - gb.xy ) * gb.zw ).rgb; float w = ( y.r - 0.5 ) * 0.55 + ( z.g - 0.5 ) * 0.35; m = smoothstep( vec3( 0.36 ), vec3( 0.62 ), m + w * step( 0.02, m ) );
  vec3 g = texture( tM, vec3( p * 7.4, 14.0 ) ).rgb * tint[ 14 ] * mix( vec3( 0.76, 0.82, 0.74 ), vec3( 1.16, 1.06, 0.92 ), z.b ), e = texture( tM, vec3( p * 4.6, 13.0 ) ).rgb * tint[ 13 ] * mix( 0.90, 1.08, z.r ), c = texture( tM, vec3( p * 6.6, 12.0 ) ).rgb * tint[ 12 ];
  vec3 k = mix( g, e, max( m.r, m.b * 0.85 ) ); k = mix( k, e * vec3( 0.62, 0.55, 0.50 ), m.b * 0.75 ); k = mix( k, c, m.g );
  vec3 n = normalize( vN ); k = mix( k, vec3( 0.90, 0.94, 1.0 ) * ( 0.80 + 0.2 * z.g ), snow * smoothstep( 0.30, 0.55, z.r * 0.6 + y.b * 0.5 - max( m.r, m.g ) * 0.22 ) * 0.92 );
  k = light( pmDrift( k, vec2( vW.x, - vW.z ) * 11.0 ), n, 1.0, lit( vW, n ) );
  if ( pad * m.b > 0.01 ) { vec3 v = normalize( vW - pmEye ); float f = pow( 1.0 - max( - v.y, 0.0 ), 3.0 ); k = mix( k, mix( vec3( 0.20, 0.27, 0.24 ), vec3( 0.66, 0.76, 0.82 ), 0.18 + 0.75 * f + 0.10 * ( texture2D( lZ, p * 3.1 + pmT * 0.015 ).r - 0.5 ) ), pad * m.b * 0.85 ); }
  k = pmFar( k * pmTint, vW ); gl_FragColor = vec4( k * a, a );
}`;
  const CAST_FS = `precision highp sampler2DArray; uniform sampler2DArray tM; varying vec2 vUv; varying float vG; flat varying vec3 vL; void main() { if ( vG < 0.0 || vL.x > 15.5 && texture( tM, vec3( vUv, vL.x ) ).a < 0.45 ) discard; gl_FragColor = vec4( 1.0 ); }`;

  // ---------------------------------------------------------------- 料 --
  const mats = {};
  function stuff(set) {
    return mats[set] || (mats[set] = (async () => {
      const k = 'mat-' + set; await A.file(k); const s = A.store[k], n = A.lean() ? 256 : 512, cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d', { willReadFrequently: true }), D = new Uint8Array(n * n * 4 * 32);
      for (let j = 0; j < 2; j++) {
        const b = await createImageBitmap(bytes(s[j]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), q = b.width / 4;
        for (let i = 0; i < 16; i++) { g.clearRect(0, 0, n, n); g.drawImage(b, i % 4 * q, (i >> 2) * q, q, q, 0, 0, n, n); D.set(g.getImageData(0, 0, n, n).data, (j * 16 + i) * n * n * 4); if (i % 8 === 7) await new Promise(r => setTimeout(r)); } b.close();
      }
      const t = new THREE.DataArrayTexture(D, n, n, 32); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(A.lean() ? 2 : 8, SG.Gfx.renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; SG.Gfx.renderer.initTexture(t); t.image.data = null; t.source.data.data = null;
      return { t, box: A.extra[k].box, tint: A.extra[k].tint };
    })().catch(e => { delete mats[set]; throw e; }));
  }
  const bytes = d => { const s = atob(d.slice(d.indexOf(',') + 1)), a = new Uint8Array(s.length); for (let i = 0; i < a.length; i++) a[i] = s.charCodeAt(i); return new Blob([a], { type: 'image/webp' }); };

  // ---------------------------------------------------------------- 各地的样子 --
  /** 每套：三级的墙料、屋顶、殿……（由 STYLE[套] 覆盖） */
  const BASE = {
    wall: [M.rubble, M.block, M.block], wallH: [0.20, 0.235, 0.265], merlon: [0, 1, 1],
    roof: [{ lay: M.thatch }, { lay: M.tile }, { lay: M.tile }], fine: [{ lay: M.thatch }, { lay: M.jade }, { lay: M.gold }], tower: [{ lay: M.thatch }, { lay: M.tile }, { lay: M.jade }], face: [M.plank, M.palace, M.palace], stone: [M.rubble, M.block, M.block],
    home: [[M.win, M.door], [M.win, M.door], [M.win, M.door]], street: [0, 1, 1], cloths: [[0.98, 0.94, 0.86], [0.50, 0.66, 0.82], [0.96, 0.90, 0.80], [0.86, 0.46, 0.38], [0.62, 0.78, 0.66]],
  };
  const STYLE = { c: {} };

  // ---------------------------------------------------------------- 搭一座城 --
  function town(st, lv, seed, o) {
    let sd = (seed % 2147483646) + 1; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, R = (a, b) => a + (b - a) * rnd(); for (let i = 0; i < 5; i++) rnd();
    const pal = lv.appoint, pr = [0.40, 0.52, 0.64][pal - 1], top = [0.60, 0.62, 0.62][pal - 1];
    // 山城：山顶府邸，往下两层石台，台上一圈街、一排人家；D = 离山心多远（挨着城墙的那一边按比例收窄）
    const PB = 0.66, YB = 0.34, YA = 0.14, B0 = 0.745, B1 = 0.885, B2 = 1.02, A1 = 1.165, A2 = 1.29, SF = 1.46, ang = (x, z) => Math.atan2(x - HILL[0], z - HILL[1]);
    const squeeze = a => { const f = Math.sin(a) * FX[0] + Math.cos(a) * FX[1], n = Math.sin(a) * FN[0] + Math.cos(a) * FN[1], w = Math.min(f > 0 ? (FL - 1.76) / f : -1.76 / (f || 1e-6), n > 0 ? (DP - 1.52) / n : -1.52 / (n || 1e-6)); return Math.max(1, (A2 - PB) / (w - 0.16 - PB)); };
    const pt = (a, D) => { const d = D <= PB ? D : PB + (D - PB) / squeeze(a); return [HILL[0] + Math.sin(a) * d, HILL[1] + Math.cos(a) * d]; }, toward = (f, n) => ang(...Q(f, n)), UP = toward(2.30, 0.54), stairs = [{ a: UP, w: 0.080, up: 1 }, { a: toward(3.36, 1.28), w: 0.058 }, { a: toward(0.34, 0.98), w: 0.058 }];
    // 阶：[下端 D, 高, 上端 D, 高]
    const flights = t => [[SF, 0, A2, YA], [A1, YA, B2, YB]].concat(t.up ? [[B1, YB, pr * 0.99, top]] : []);
    const onStair = (x, z, D, m) => { for (const t of stairs) { const dx = x - HILL[0], dz = z - HILL[1]; if (dx * Math.sin(t.a) + dz * Math.cos(t.a) > 0 && Math.abs(dx * Math.cos(t.a) - dz * Math.sin(t.a)) < t.w + (m || 0)) for (const [d0, y0, d1, y1] of flights(t)) if (D <= d0 && D >= d1) return mix(y0, y1, (d0 - D) / (d0 - d1)); } return null; };
    const lay3 = (D, c, k) => { const e = c ? 0.062 * k : 0, q = c ? 0.030 * k : 0.004, dn = (b, y0, y1) => (c ? mix(y0, y1, smooth(b - e, b - q, D)) : D < b ? y0 : y1); return D < pr ? top : D < B0 ? mix(top, YB, smooth(pr, B0, D)) : D < (B2 + A1) / 2 ? dn(B2, YB, YA) : dn(A2, YA, 0); };
    const radial = (x, z) => { const d = Math.hypot(x - HILL[0], z - HILL[1]); if (d > 1.7) return null; const a = ang(x, z), k = d > PB ? squeeze(a) : 1; return [d <= PB ? d : PB + (d - PB) * k, k]; };
    const H0 = (x, z) => { const q = radial(x, z); return q ? lay3(q[0], 0, 1) : 0; }, H = (x, z) => { const q = radial(x, z); if (!q) return 0; const s = onStair(x, z, q[0]); return s !== null ? s + 0.004 : lay3(q[0], 0, 1) + (q[0] > B1 && q[0] < B2 || q[0] > A1 && q[0] < A2 ? 0.005 : 0); };
    // 地面那张网：台边往里收一点，让石墙与街面盖住
    const HM = (x, z) => { const q = radial(x, z); if (!q) return 0; const y = lay3(q[0], 1, q[1]), s = q[0] < B1 ? onStair(x, z, q[0], 0.03) : null; return s !== null ? Math.min(y, s - 0.03) : y; };
    const g = new Geo(); g.rbox = o.box && o.box[C.hedge]; const hedge = st.relief ? C.bush : C.hedge, hits = [], tops = {}, F = { ways: [], stalls: [], chat: [], anvils: [], butts: [], posts: [], court: [], beats: [], drill: null, field: null };
    /** 摆一座：地上一点、朝向、占多大；底落在四角里最低处。 */
    const put = (k, x, z, yaw, w, d, h, fn, sink) => {
      const zi = k == null ? NONE : Z[k], c = Math.cos(yaw), s = Math.sin(yaw); let y = H(x, z), lo = y, hi = y; for (const a of [-1, 1]) for (const b of [-1, 1]) { const X = x + a * w / 2 * c + b * d / 2 * s, Y = z - a * w / 2 * s + b * d / 2 * c, q = H(X, Y); lo = Math.min(lo, q, H0(X, Y)); hi = Math.max(hi, q); } y = Math.max(mix(lo, y, 0.5), hi - 0.022);
      g.zone = zi; g.base = y; g.at(x, y, z, yaw, G => { if (y - lo > 0.012) G.box(w + 0.03, y - lo + 0.02, d + 0.03, sink === undefined ? M.rubble : sink, { y: lo - y - 0.01, ao: [0.6, 0.9] }); fn(G); }); g.base = 0;
      if (k != null) hits.push([zi, x, y, z, c, s, w / 2 + 0.02, d / 2 + 0.02, h]); g.zone = NONE; return y;
    };
    const mark = (k, x, y, z) => { tops[k] = [x, y, z]; };
    const slim = o.box ? o.box.map(b => (b[2] - b[0]) / (b[3] - b[1])) : null, tree = (x, z, w, k, t) => { if (edge(x, z) < 0.03) return; if (slim && slim[k] < 0.8) w *= 1.18 * slim[k]; g.card(x, H(x, z) - 0.004, z, w, k, { t, flip: rnd() < 0.5 }); };
    const cobble = [], earth = [], soil = [];
    const busy = (x, z, m) => { m = m === undefined ? 0.03 : m; for (const h of hits) { const dx = x - h[1], dz = z - h[3], u = Math.abs(dx * h[4] - dz * h[5]), v = Math.abs(dx * h[5] + dz * h[4]); if (u < h[6] + m && v < h[7] + m) return true; } return false; };

    // 平地上的街：门里的广场、直上山门的大街、右边的坊、左边的巷
    const GS = Q(2.60, 0.33), SQ = Q(3.36, 1.28), LQ = Q(3.40, 2.14), foot = pt(UP, SF + 0.02), main = [Q(GATE, 0.05), GS, foot];
    const lanes = [[GS, Q(2.98, 0.31), Q(3.34, 0.33), Q(3.36, 0.8), SQ, Q(3.36, 1.75), LQ, Q(3.12, 2.48), Q(2.72, 2.56)], [GS, Q(2.2, 0.135), Q(1.76, 0.125), Q(1.2, 0.14), Q(0.75, 0.27), Q(0.36, 0.40), Q(0.32, 1.0), Q(0.32, 1.8), Q(0.42, 2.3), Q(0.88, 2.52), Q(1.12, 2.58)]], LW = [0.12, 0.10];
    const squares = [[GS, 0.20], [SQ, 0.19], [LQ, 0.24]];
    // ---- 城墙与角楼 ----
    { const L = lv.build, lay = st.wall[L - 1], h = st.wallH[L - 1], w = [0.075, 0.10, 0.12][L - 1], gw = [0.26, 0.30, 0.37][lv.attack - 1], m = st.merlon[L - 1] ? 0.052 : 0, gy = (x, z) => H(x, z); g.zone = Z.build;
      const front = [[0, GATE - gw], [GATE + gw, FL]], line = (a, b) => [Q(...a), Q(...b)], wo = { merlon: m, gy, follow: 1, t: st.wallT, s: st.wallS && st.wallS[L - 1], top: lay === M.stake ? M.plank : undefined };
      g.cityWall(line([0, 0], [front[0][1], 0]), h, w, lay, wo); g.cityWall(line([front[1][0], 0], [FL, 0]), h, w, lay, wo); g.cityWall(line([FL, 0], [FL, DP]), h, w, lay, wo); g.cityWall(line([FL, DP], [0, DP]), h, w, lay, wo); g.cityWall(line([0, DP], [0, 0]), h, w, lay, wo);
      const seg = (f, n, yaw, l) => { const p = Q(f, n); hits.push([Z.build, p[0], 0, p[1], Math.cos(yaw), Math.sin(yaw), l / 2, 0.08, h + 0.03]); }; seg((GATE - gw) / 2, 0, YAW, GATE - gw); seg((GATE + gw + FL) / 2, 0, YAW, FL - GATE - gw); seg(FL, DP / 2, YAW + PI / 2, DP); seg(FL / 2, DP, YAW, FL); seg(0, DP / 2, YAW + PI / 2, DP);
      if (st.palis && st.palis[L - 1]) for (const [a, b] of [[[0, 0], [front[0][1] - 0.02, 0]], [[front[1][0] + 0.02, 0], [FL, 0]], [[FL, 0], [FL, DP]], [[FL, DP], [0, DP]], [[0, DP], [0, 0]]]) { const A0 = Q(...a), B0 = Q(...b), l = Math.hypot(B0[0] - A0[0], B0[1] - A0[1]), nx = -(B0[1] - A0[1]) / l * (w / 2 - 0.008), nz = (B0[0] - A0[0]) / l * (w / 2 - 0.008), m2 = Math.max(1, Math.round(l / 0.3)), P = []; for (let i = 0; i <= m2; i++) P.push([mix(A0[0], B0[0], i / m2) + nx, mix(A0[1], B0[1], i / m2) + nz]); g.fence(P, 0.055, M.stake, { gy: (x, z) => H(x, z) + h, step: 0.058, w: 0.004 }); }
      if (st.band !== undefined && L > 2) for (const [a, b] of [[[0, 0], [front[0][1], 0]], [[front[1][0], 0], [FL, 0]], [[FL, 0], [FL, DP]], [[FL, DP], [0, DP]], [[0, DP], [0, 0]]]) { const A0 = Q(...a), B0 = Q(...b), l = Math.hypot(B0[0] - A0[0], B0[1] - A0[1]), nx = -(B0[1] - A0[1]) / l, nz = (B0[0] - A0[0]) / l, m2 = Math.max(1, Math.round(l / 0.3)); for (let i = 0; i < m2; i++) { const P = (t, y, e) => { const x = mix(A0[0], B0[0], t), z = mix(A0[1], B0[1], t); return [x + nx * (w / 2 + e), H(x, z) + y, z + nz * (w / 2 + e)]; }, t0 = i / m2, t1 = (i + 1) / m2; g.quad(P(t0, h * 0.74, 0.0085), P(t1, h * 0.74, 0.0085), P(t1, h * 0.93, 0.0035), P(t0, h * 0.93, 0.0035), st.band, [t0 * l / 0.12, 0.45, t1 * l / 0.12, 0.05], null, 1); } }
      if (st.relief && L > 2) for (const [f, n, yaw, rw] of [[0.72, 0, YAW, 0.40], [1.82, 0, YAW, 0.34], [3.36, 0, YAW, 0.30], [FL, 0.72, YAW + PI / 2, 0.40], [FL, 1.95, YAW + PI / 2, 0.40]]) { const q = Q(f, n); g.at(q[0], H(...q), q[1], yaw, G => { const b = g.rbox, rh = rw * (b[3] - b[1]) / (b[2] - b[0]), k = Math.min(1, h * 0.70 / rh), W2 = rw * k / 2, H2 = rh * k / 2, z = w / 2 + 0.016, y = h * 0.50; G.quad([-W2, y - H2, z + 0.005], [W2, y - H2, z + 0.005], [W2, y + H2, z - 0.003], [-W2, y + H2, z - 0.003], 16 + C.hedge, [b[0], b[3], b[2], b[1]], [1.05, 1.05, 1.05], 1, 2); }); }
      const tw = (f, n, r, big) => { const p = Q(f, n), y = H(...p); put('build', p[0], p[1], YAW, r * 2, r * 2, h * 1.8, G => { st.turret ? st.turret(G, L, r, h, big) : turret(G, L, r, h, big, st); }); return y; };
      tw(FL, 0, [0.125, 0.15, 0.175][L - 1], 1); tw(0, 0, [0.09, 0.11, 0.13][L - 1], L > 1); tw(FL, DP, [0.09, 0.12, 0.14][L - 1], L > 1); tw(0, DP, [0.09, 0.12, 0.14][L - 1], L > 1);
      if (L > 1) for (const [f, n] of [[1.35, 0], [FL, 1.35], [2.6, DP], [1.2, DP], [0, 1.35]]) tw(f, n, 0.10, L > 2);
      for (const [f0, n0, f1, n1] of L > 1 ? [[0.17, 0, 1.20, 0], [1.50, 0, GATE - gw - 0.05, 0], [GATE + gw + 0.05, 0, FL - 0.21, 0], [FL, 0.21, FL, 1.20], [FL, 1.50, FL, DP - 0.17], [0, 0.17, 0, 1.20], [FL - 0.17, DP, 2.75, DP]] : [[0.13, 0, GATE - gw - 0.04, 0], [GATE + gw + 0.04, 0, FL - 0.17, 0], [FL, 0.17, FL, DP - 0.13], [0, 0.13, 0, DP - 0.13]]) F.beats.push({ l: [Q(f0, n0), Q((f0 + f1) / 2, (n0 + n1) / 2), Q(f1, n1)], w: 0, top: h + 0.004, hill: 1 });
      const b = Q(FL, 0); mark('build', b[0], h + [0.20, 0.27, 0.36][L - 1], b[1]);
    }
    // ---- 城门 ----
    { const L = lv.attack, p = Q(GATE, 0), h = [0.215, 0.265, 0.30][L - 1], w = [0.52, 0.60, 0.74][L - 1]; put('attack', p[0], p[1], YAW, w, 0.2, h + 0.25, G => (st.gate || gate)(G, L, w, h, st)); mark('attack', p[0], h + [0.27, 0.28, 0.42][L - 1], p[1]); const gw = [0.17, 0.19, 0.22][L - 1] / 2 + 0.032, gd = -[0.15, 0.20, 0.24][L - 1] / 2 - 0.05; for (const k of [-1, 1]) { const c = Q(GATE + k * gw, gd); F.posts.push([c[0], c[1], YAW]); } }
    // ---- 山上的府邸 ----
    { const L = pal, y = put('appoint', HILL[0], HILL[1], UP, pr * 1.5, pr * 1.2, [0.3, 0.4, 0.5][L - 1], G => (st.palace || palace)(G, L, st), st.stone[L - 1]); mark('appoint', HILL[0], y + [0.26, 0.42, 0.56][L - 1], HILL[1]); const a = UP, zc = [0.185, 0.245, 0.315][L - 1]; for (const k of L > 2 ? [-3, -1, 1, 3] : [-1, 1]) { const u = k * [0.075, 0.10, 0.12][L - 1]; F.court.push([HILL[0] + u * Math.cos(a) + zc * Math.sin(a), HILL[1] - u * Math.sin(a) + zc * Math.cos(a), a, L > 2 ? y + 0.056 : undefined]); } }
    // ---- 学宫、宝塔 ----
    { const L = lv.search, p = L === 1 ? Q(0.72, 0.09) : Q(0.62, 0.52); put('search', p[0], p[1], YAW, 0.24, 0.24, [0.55, 0.7, 0.85][L - 1], G => (st.academy || academy)(G, L, st)); mark('search', p[0], H(...p) + [0.56, 0.74, 0.94][L - 1], p[1]); }
    if (st.extra) st.extra(put, Math.min(lv.houses, lv.appoint), H, Q);
    // ---- 铁匠铺 ----
    { const L = lv.smith, a = W(33, 50.5), b = W(50, 56.5), x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]), w = [0.46, 0.56, 0.66][L - 1], h = [0.078, 0.088, 0.10][L - 1]; put('smith', x, z, yaw, w, 0.15, 0.2, G => (st.smithy ? st.smithy(G, L, w, h, st) : G.smithy(w, 0.13, h, { roof: st.roof[L - 1], stone: st.stone[L - 1], fires: L === 1 ? [-0.24] : L === 2 ? [-0.3, 0.05] : [-0.36, -0.12, 0.12] }))); mark('smith', x, h + 0.15, z); for (const k of [0.12, -0.12, 0.33]) { const u = w * k - 0.026, v = 0.107; F.anvils.push([x + u * Math.cos(yaw) + v * Math.sin(yaw), z - u * Math.sin(yaw) + v * Math.cos(yaw), yaw + PI / 2]); } earth.push(['l', [a, b], 0.26]); }
    // ---- 市集 ----
    { const L = lv.trade, V = [[62.5, 65.5], [71, 67.2], [80, 69.3], [89.5, 72]], n = [4, 5, 7][L - 1], a = W(60.5, 64.5), b = W(93, 73), l = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]);
      for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = mix(a[0], b[0], t), z = mix(a[1], b[1], t), w = l / n * 0.80; put('trade', x, z, yaw, w, 0.09, 0.12, G => G.stall(w, 0.072, 0.082, st.cloths[(i + (seed % 5)) % 5], { k: i })); F.stalls.push([x, z, yaw]); }
      if (L > 1) for (const t of L === 2 ? [0.34, 0.68] : [0.2, 0.5, 0.8]) { const x = mix(a[0], b[0], t) + 0.17 * Math.sin(yaw) * -1 - 0.02, z = mix(a[1], b[1], t) - 0.17 * Math.cos(yaw); put('trade', x, z, yaw, 0.26, 0.13, 0.22, G => (st.shop || shop)(G, L, st)); }
      const c = W(81, 66); mark('trade', c[0], 0.21, c[1]); earth.push(['l', [W(58, 62), W(70, 71), W(84, 75), W(99, 79)], 0.30]); F.ways.push({ l: [W(57, 60), W(64, 67.5), W(76, 73.2), W(90, 77), W(105, 82)], w: 0.15, k: 2.2 });
    }
    // ---- 营房与校场 ----
    { const a = lv.recruit, b = lv.train, one = a === 1 && b === 1, quad = one ? [[44.5, 84], [64, 73], [104, 80.5], [93, 99]] : [[39, 82.5], [47, 71.5], [97, 83.5], [86, 98.5]], q = quad.map(p => W(...p)), L4 = (s, t) => { const A0 = [mix(q[0][0], q[1][0], t), mix(q[0][1], q[1][1], t)], B0 = [mix(q[3][0], q[2][0], t), mix(q[3][1], q[2][1], t)]; return [mix(A0[0], B0[0], s), mix(A0[1], B0[1], s)]; };
      const yaw = -Math.atan2(q[3][1] - q[0][1], q[3][0] - q[0][0]); earth.push(['p', q]); g.zone = Z.recruit; g.base = 0; const rg = [q[0], q[3], q[2], q[1], q[0]];
      if (a === 1) g.fence(rg.slice(0, 2), 0.085, M.stake, { step: 0.10 }), g.fence(rg.slice(2, 5), 0.085, M.stake, { step: 0.10 }); else g.fence(rg.slice(0, 2), 0.10, st.yardWall === undefined ? M.block : st.yardWall, { s: 0.12, w: 0.012, cope: st.roof[a - 1].lay, step: 0.2 }), g.fence(rg.slice(2, 5), 0.10, st.yardWall === undefined ? M.block : st.yardWall, { s: 0.12, w: 0.012, cope: st.roof[a - 1].lay, step: 0.2 });
      (st.barracks || barracks)(put, g, a, b, L4, yaw, st, one); const c = L4(one ? 0.24 : 0.42, one ? 0.45 : 0.62); if (one) mark('recruit', c[0], 0.17, c[1]); else { const m = W(58, 78.5); mark('recruit', m[0], 0.21, m[1]); }
      if (one) { const t = L4(0.80, 0.5); mark('train', t[0], 0.13, t[1]); hits.push([Z.train, t[0], 0, t[1], Math.cos(yaw), Math.sin(yaw), 0.16, 0.14, 0.09]); F.drill = [L4(0.36, 0.16), L4(0.94, 0.16), L4(0.94, 0.70), L4(0.36, 0.70)]; for (const [s, t] of [[0.62, 0.80], [0.74, 0.80]]) F.butts.push([...L4(s, 0.36), ...L4(s, t)]); }
      else { const y = [[8, 73.5], [30, 66.5], [45, 71], [38, 79.5], [20, 81]].map(p => W(...p)); earth.push(['p', y]); g.zone = Z.train; g.fence(y.slice(0, 3), 0.05, 0, { card: C.rail, step: 0.095 }); g.fence([y[4], y[0]], 0.05, 0, { card: C.rail, step: 0.095 }); const c2 = W(26, 73.5); (st.drill || drill)(put, g, b, st); mark('train', c2[0], 0.14, c2[1]); hits.push([Z.train, c2[0], 0, c2[1], Math.cos(yaw), Math.sin(yaw), 0.30, 0.17, 0.05]); F.drill = [[13, 75], [30.5, 69.4], [40.5, 72.6], [24, 79.2]].map(p => W(...p)); for (const [u, v] of [[24.5, 68.8], [27.8, 68.2], [36, 70.2], [31, 67.8]]) F.butts.push([...W(u - 1.5, v + 4.6), ...W(u, v)]);
        F.squad = { l: [L4(0.12, 0.24), L4(0.88, 0.24), L4(0.90, 0.40), L4(0.78, 0.56), L4(0.16, 0.56), L4(0.10, 0.40)], w: 0.06, loop: 1 }; }
    }
    // ---- 田 ----
    { const L = lv.farm, big = L === 1 ? [[-17, 54], [2, 45], [47, 62], [2, 73.5]] : [[-17, 56], [3, 44.5], [33, 63], [3, 71]], q = big.map(p => W(...p)), n = [2, 3, 4][L - 1], m = [2, 3, 3][L - 1], at = (s, t) => { const a = [mix(q[0][0], q[1][0], s), mix(q[0][1], q[1][1], s)], b = [mix(q[3][0], q[2][0], s), mix(q[3][1], q[2][1], s)]; return [mix(a[0], b[0], t), mix(a[1], b[1], t)]; }; g.zone = Z.farm; g.base = 0;
      soil.push(['p', q]); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const e = 0.012, a = i / n + e, b = (i + 1) / n - e, c = j / m + e, d = (j + 1) / m - e, k = (i + j) % 2 && L > 1 ? C.veg : C.wheat; g.crops([at(a, d), at(b, d), at(b, c), at(a, c)], k, { h: k === C.veg ? 0.030 : 0.042, row: k === C.veg ? 0.055 : 0.042, t: o.crop }); }
      g.fence([q[0], q[3], q[2], q[1]], 0.045, 0, { card: C.rail, step: 0.085 });
      const h = W(L === 1 ? -5 : -10, L === 1 ? 48 : 49.5), w = [0.21, 0.24, 0.26][L - 1]; put('farm', h[0], h[1], 0.25, w, 0.13, 0.2, G => (st.farmhouse ? st.farmhouse(G, L, w, st) : (G.house(w, 0.12, 0.085, { win: st.home[0][0], door: st.home[0][1], roof: st.roof[0], wt: st.homeT }), G.box(0.03, 0.17, 0.03, M.rubble, { x: w * 0.32, z: -0.02, s: 0.12 }), g.smokes.push(G.w([w * 0.32, 0.18, -0.02]))))); const s = W(L === 1 ? -13 : -2.5, 49.2); put('farm', s[0], s[1], 0, 0.12, 0.12, 0.14, G => G.haystack(0.058, 0.13)); F.field = q; mark('farm', q[3][0] * 0.3 + q[1][0] * 0.7, 0.10, q[3][1] * 0.3 + q[1][1] * 0.7); hits.push([Z.farm, at(0.5, 0.5)[0], 0, at(0.5, 0.5)[1], 1, 0, 0.6, 0.35, 0.03]); earth.push(['l', [h, s], 0.16]);
    }
    // ---- 民居：石台上一圈一圈的街，平地上一条一条的巷，门都朝街 ----
    { const L = lv.houses, S = st.stone[L - 1], pave = st.street[L - 1] ? M.cobble : M.earth, keep = [0.70, 0.90, 0.93][L - 1]; let best = null; const goal = Q(3.15, 0.75);
      // 石台的挡墙、街面、女墙
      g.zone = NONE; g.base = 0; const N = 132; for (const [Di, Do, y, lo] of [[B1 - 0.004, B2, YB, YA], [A1 - 0.004, A2, YA, 0]]) for (let i = 0, u = 0; i < N; i++) {
        const a = i / N * 2 * PI, b = (i + 1) / N * 2 * PI, P = (t, D, h) => { const p = pt(t, D); return [p[0], h, p[1]]; }, p0 = pt(a, Do), p1 = pt(b, Do), l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / 0.15, h = (y - lo) / 0.15, uv = q => [q[0] / 0.13, q[2] / 0.13], q4 = [P(a, Do, y + 0.005), P(b, Do, y + 0.005), P(b, Di, y + 0.005), P(a, Di, y + 0.005)];
        g.quad(q4[0], q4[1], q4[2], q4[3], pave, [...uv(q4[0]), ...uv(q4[1]), ...uv(q4[2]), ...uv(q4[3])], [1.04, 1.0, 0.94], [1, 1]); g.quad(P(a, Do + 0.012, lo - 0.02), P(b, Do + 0.012, lo - 0.02), P(b, Do + 0.003, y + 0.006), P(a, Do + 0.003, y + 0.006), S, [u, h, u + l, 0], null, [0.62, 1]);
        const m = pt((a + b) / 2, Do + 0.01), gap = onStair(m[0], m[1], Do + 0.012, 0.012) !== null; if (!gap) { const c = [Do + 0.012, Do - 0.012], t = y + 0.026; g.quad(P(a, c[0], y - 0.004), P(b, c[0], y - 0.004), P(b, c[0], t), P(a, c[0], t), S, [u, 0.18, u + l, 0], [1.1, 1.08, 1.04], 1); g.quad(P(a, c[0], t), P(b, c[0], t), P(b, c[1], t), P(a, c[1], t), S, [u, 0.18, u + l, 0], [1.16, 1.14, 1.08], 1); g.quad(P(b, c[1], y), P(a, c[1], y), P(a, c[1], t), P(b, c[1], t), S, [u, 0.18, u + l, 0], [1.0, 0.98, 0.94], 0.9); } u += l;
      }
      const lamp = (x, z) => { if (busy(x, z, 0.012)) return; const y = H(x, z); g.post(x, z, y - 0.01, y + 0.094, 0.0032); g.at(x, y, z, YAW, G => { G.poly(4, 0.0085, 0.0095, 0.086, 0.108, M.win, { fl: 1, t: [1.25, 0.86, 0.56] }); G.poly(4, 0.015, 0.002, 0.108, 0.118, M.plank, {}); }); };
      const home = (x, z, yaw, w, dd, h, two) => {
        put('houses', x, z, yaw, w, dd, two ? 0.24 : 0.16, G => (st.house || house)(G, L, w, dd, h, two, st, rnd)); if (rnd() < 0.30) { const e = w * 0.5 + 0.012, X = x + Math.cos(yaw) * e + Math.sin(yaw) * dd * 0.45, Y = z - Math.sin(yaw) * e + Math.cos(yaw) * dd * 0.45; g.card(X, H(X, Y), Y, 0.042, rnd() < 0.5 ? C.sacks : C.crates); }
        const q = Math.hypot(x - goal[0], z - goal[1]); if (!best || q < best[0]) best = [q, x, z];
      };
      // 台上
      for (const [Dc, dm, yy] of [[(B0 + B1) / 2, 0.122, YB], [(B2 + A1) / 2 + 0.006, 0.130, YA]]) for (let a = UP + 0.05, end = UP + 2 * PI - 0.05; a < end;) {
        const k = squeeze(a), r0 = Dc, w = R(0.165, 0.215) * (L === 3 ? 1.08 : 1), step = (w + R(0.012, 0.045)) / r0, c = a + step / 2, p = pt(c, Dc), t = stairs.find(t => { let e = c - t.a; e -= Math.round(e / (2 * PI)) * 2 * PI; return Math.abs(e) * r0 < t.w + w / 2 + 0.012 && (t.up || Dc > 1); });
        if (t) { a += 0.05; continue; } a += step; if (squeeze(c) > 1.16) { if (rnd() < 0.7) tree(p[0], p[1], R(0.09, 0.15), rnd() < 0.6 ? C.tree : C.tall); continue; } if (busy(p[0], p[1], w * 0.45)) continue;
        if (rnd() > keep) { tree(p[0], p[1], R(0.12, 0.18), rnd() < 0.7 ? C.tree : C.tall); if (rnd() < 0.7) g.card(...((q) => [q[0], yy, q[1]])(pt(c + 0.08, Dc + 0.03)), 0.05, C.veg); continue; }
        const two = L === 3 && rnd() < 0.50 || L === 2 && rnd() < 0.18; home(p[0], p[1], c + R(-0.02, 0.02), w, Math.min(dm, R(0.105, 0.125) * (L === 3 ? 1.06 : 1)), R(0.064, 0.076) * (L === 3 ? 1.08 : 1), two);
      }
      for (const D of [(B0 + B1) / 2 + 0.02, (B2 + A1) / 2 + 0.02]) earth.push(['l', Array.from({ length: 49 }, (_, i) => pt(i / 48 * 2 * PI, D)), 0.14]);
      // 平地上：沿街两边
      const flat = (x, z) => { const [f, n] = back(x, z), q = radial(x, z); return f > 0.10 && f < FL - 0.10 && n > 0.085 && n < DP - 0.085 && (!q || q[0] > A2 + 0.018) && (!q || onStair(x, z, q[0], 0.03) === null); };
      const all = [main, ...lanes]; for (const [l, side, off] of [[lanes[0], 1, 0.142], [lanes[0], -1, 0.142], [lanes[1], -1, 0.135], [lanes[1], 1, 0.135], [lanes[0], -1, 0.315]]) for (let i = 0; i + 1 < l.length; i++) {
        const A0 = l[i], B = l[i + 1], len = Math.hypot(B[0] - A0[0], B[1] - A0[1]), dx = (B[0] - A0[0]) / len, dz = (B[1] - A0[1]) / len, nx = -dz * side, nz = dx * side, yaw = Math.atan2(-nx, -nz); for (let s = 0.02; s < len;) { const w = R(0.165, 0.215) * (L === 3 ? 1.06 : 1), dd = R(0.10, 0.122), x = A0[0] + dx * (s + w / 2) + nx * off, z = A0[1] + dz * (s + w / 2) + nz * off, c = Math.cos(yaw), q = Math.sin(yaw); let ok = !busy(x, z, 0.055);
          for (const a of [-1, 0, 1]) for (const b of [-1, 1]) { const X = x + a * w / 2 * c + b * dd / 2 * q, Y = z - a * w / 2 * q + b * dd / 2 * c; if (!ok) break; if (!flat(X, Y) || busy(X, Y, 0.016) || all.some((m, j) => near([X, Y], m) < 0.066) || squares.some(([S0, r]) => Math.hypot(X - S0[0], Y - S0[1]) < r)) ok = false; }
          if (!ok) { s += 0.03; continue; } s += w + R(0.014, 0.05); if (off > 0.2 && L < 2 || rnd() > keep) { if (rnd() < 0.8) tree(x, z, R(0.11, 0.17), rnd() < 0.7 ? C.tree : C.bush); continue; }
          earth.push(['l', [[x - c * w * 0.4, z + q * w * 0.4], [x + c * w * 0.4, z - q * w * 0.4]], dd + 0.07]); home(x, z, yaw + R(-0.02, 0.02), w, dd, R(0.064, 0.076) * (L === 3 ? 1.08 : 1), L === 3 && rnd() < 0.40 || L === 2 && rnd() < 0.12); } }
      if (best) mark('houses', best[1], H(best[1], best[2]) + 0.22, best[2]);
      // 广场：井、摊、树、楼
      const booth = (c0, a, r, i) => { const x = c0[0] + Math.sin(a) * r, z = c0[1] + Math.cos(a) * r; if (busy(x, z, 0.05) || !flat(x, z)) return; put('houses', x, z, a + PI, 0.10, 0.075, 0.11, G => G.stall(0.10, 0.060, 0.078, st.cloths[(i + seed % 5) % 5], { k: i })); F.stalls.push([x, z, a + PI]); };
      if (L > 1) { const p = Q(3.56, 1.28); put('houses', p[0], p[1], YAW - PI / 2, 0.16, 0.16, 0.5, G => (st.belfry || belfry)(G, L, st)); }
      const wl = Q(3.245, 1.115); if (!busy(...wl, 0.05)) put(null, wl[0], wl[1], 0.5, 0.075, 0.075, 0.12, G => G.well(0.032)); const fa = YAW;   // fa = 朝前墙外
      booth(SQ, fa + 1.05, 0.165, 0); booth(SQ, fa + PI - 0.75, 0.165, 1); if (L > 1) booth(SQ, fa + PI + 0.75, 0.17, 2); booth(GS, fa + PI + 0.55, 0.195, 3); if (L > 1) { booth(GS, fa + 0.95, 0.20, 4); booth(GS, fa - 0.95, 0.20, 1); }
      if (!busy(...LQ, 0.05)) { tree(LQ[0], LQ[1], 0.21, C.tree); g.at(LQ[0], 0, LQ[1], 0, G => G.poly(8, 0.050, 0.047, -0.01, 0.020, S, { s: 0.12, top: M.earth })); for (let i = 0; i < 3; i++) booth(LQ, fa + 0.6 + i * 2.1, 0.20, i + 2); }
      // 灯
      for (const D of [B2 - 0.018, A2 - 0.018]) for (let a = UP + 0.17; a < UP + 2 * PI - 0.1; a += 0.40 / D) if (squeeze(a) < 1.3) { const p = pt(a, D); if (stairs.every(t => { let e = a - t.a; e -= Math.round(e / (2 * PI)) * 2 * PI; return Math.abs(e) * D > t.w + 0.015; })) lamp(...p); }
      let sd2 = 1; for (const l of lanes) for (let i = 0; i + 1 < l.length; i++) { const A0 = l[i], B = l[i + 1], len = Math.hypot(B[0] - A0[0], B[1] - A0[1]); for (let s = 0.16; s < len; s += 0.36) { sd2 = -sd2; const x = A0[0] + (B[0] - A0[0]) * s / len - (B[1] - A0[1]) / len * 0.064 * sd2, z = A0[1] + (B[1] - A0[1]) * s / len + (B[0] - A0[0]) / len * 0.064 * sd2; if (!busy(x, z, 0.01) && flat(x, z)) lamp(x, z); } }
      for (const t of stairs) for (const e of [-1, 1]) { const p = pt(t.a, SF + 0.01); lamp(p[0] + Math.cos(t.a) * (t.w + 0.014) * e, p[1] - Math.sin(t.a) * (t.w + 0.014) * e); }
      // 街上横拉的彩旗与挂着的布
      const line = (a, b, h, n) => { const y0 = H(...a) + h, y1 = H(...b) + h, at = t => [mix(a[0], b[0], t), mix(y0, y1, t) - 0.030 * Math.sin(t * PI), mix(a[1], b[1], t)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l; for (const p of [a, b]) g.post(p[0], p[1], H(...p) - 0.01, H(...p) + h, 0.0032); for (let i = 0; i < n; i++) { const p = at(i / n), q = at((i + 1) / n), m = at((i + 0.5) / n), w = Math.min(0.016, l / n * 0.42), c = st.cloths[(i + (seed % 3)) % 5], dy = h > 0.13 ? 0.030 : 0.042; g.quad([p[0], p[1] - 0.0018, p[2]], [q[0], q[1] - 0.0018, q[2]], q, p, M.plank, [0, 0.4, 1, 0.3], [0.8, 0.7, 0.6], 1, 2); g.quad([m[0] - ux * w, m[1] - dy, m[2] - uz * w], [m[0] + ux * w, m[1] - dy, m[2] + uz * w], [m[0] + ux * w, m[1], m[2] + uz * w], [m[0] - ux * w, m[1], m[2] - uz * w], M.cloth, [0, 1, 1, 0], c, 1, 2 | 4); } };
      if (L > 1) for (const n of L > 2 ? [0.52, 0.76, 1.0, 1.56, 1.8] : [0.62, 1.56]) line(Q(3.285, n), Q(3.425, n), 0.15, 7); if (L > 1) line(Q(2.50, 0.17), Q(2.74, 0.21), 0.16, 10);
      for (const [c, D] of [[UP + 0.62, 1.09], [UP - 0.75, 1.09], [UP + 1.1, 0.83], [UP - 0.5, 0.83]]) { const a = pt(c, D), b = pt(c + 0.13, D); if (!busy(...a, 0) && !busy(...b, 0) && !busy((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0)) line(a, b, 0.085, 5); }
      // 台阶
      g.zone = NONE; for (const t of stairs) for (const [d0, y0, d1, y1] of flights(t)) { const n = Math.max(6, Math.round((y1 - y0) / 0.016)), dir = [Math.sin(t.a), Math.cos(t.a)], S2 = t.up ? st.stone[Math.max(pal, L) - 1] : S; for (let i = 0; i < n; i++) { const D = mix(d0, d1, (i + 0.5) / n), y = mix(y0, y1, (i + 1) / n), dp = (d0 - d1) / n, lo = Math.min(y - 0.03, D > A2 ? 0 : D > B2 ? YA : D > B0 ? YB : y - 0.05) - 0.02; g.at(HILL[0] + dir[0] * D, lo, HILL[1] + dir[1] * D, t.a, G => G.box(t.w * 2, y - lo, dp + 0.004, S2, { s: 0.15, tt: [1.18, 1.16, 1.10], ao: [0.6, 1] })); }
        for (const e of [-1, 1]) { const q = (D, y) => { const c = Math.cos(t.a) * (t.w + 0.006) * e, z = -Math.sin(t.a) * (t.w + 0.006) * e; return [HILL[0] + dir[0] * D + c, y, HILL[1] + dir[1] * D + z]; }; g.beam(q(d0 + 0.004, y0 + 0.022), q(d1, y1 + 0.020), 0.0075, S2, [1.12, 1.1, 1.05]); } }
    }
    { const c = st.street[lv.houses - 1] ? cobble : earth; lanes.forEach((l, i) => c.push(['l', l, LW[i]])); for (const [p, r] of squares) c.push(['p', Array.from({ length: 14 }, (_, i) => [p[0] + Math.sin(i / 7 * PI) * r * 0.86, p[1] + Math.cos(i / 7 * PI) * r * 0.86])]); (st.street[pal - 1] ? cobble : c).push(['l', main, 0.16]); c.push(['l', [SQ, pt(stairs[1].a, SF)], 0.12], ['l', [Q(0.33, 0.98), pt(stairs[2].a, SF)], 0.11]); }

    // ---- 路 ----
    const road = [W(-24, 78), W(-6, 80.5), W(10, 85), W(22, 88.5), W(38, 94), W(56, 100.5), W(80, 107), W(104, 113), W(124, 119)]; cobble.push(['l', road, 0.155]); (lv.trade > 1 ? cobble : earth).push(['l', [W(61, 50), W(58, 57), W(52, 64), W(47, 67.5), W(38, 73.5), W(26, 77), W(14, 82)].slice(0, lv.recruit + lv.train === 2 ? 7 : 4), 0.21]); (lv.trade > 1 ? cobble : earth).push(['l', [W(57, 59), W(64, 66), W(76, 72.5), W(90, 76.5), W(106, 82), W(112, 92), W(108, 106)], 0.19]);
    earth.push(['p', [W(56, 52), W(66, 53), W(70, 60), W(54, 66), W(48, 62)]]);

    // ---- 井、车、灯、旗 ----
    { const p = W(111, 88); put(null, p[0], p[1], 0.3, 0.1, 0.1, 0.15, G => G.well(0.042)); const c = W(98, 78); put(null, c[0], c[1], -0.5, 0.12, 0.06, 0.1, G => G.cart()); }

    // ---- 草木：墙脚、路边、坡上 ----
    const ways = [[road, 0.13], [main, 0.12], [lanes[0], 0.08], [lanes[1], 0.08], ...cobble.concat(earth).filter(a => a[0] === 'l').map(a => [a[1], a[2] * 0.5 + 0.03])], pens = earth.concat(soil).filter(a => a[0] === 'p').map(a => a[1]), clear = (x, z) => !busy(x, z) && ways.every(([l, w]) => near([x, z], l) > w) && pens.every(p => !within([x, z], p));
    for (const [u, v, w, k] of [[-14, 91, 0.17, 0], [5.5, 90, 0.16, 0], [16, 95, 0.12, 0], [26, 98, 0.13, 0], [40, 105, 0.15, 0], [62, 112, 0.12, 0], [-19, 73, 0.18, 1], [-21, 57, 0.19, 0], [109, 105, 0.13, 0], [116, 98, 0.13, 0], [120, 81, 0.17, 0], [42, 82, 0.13, 0], [-12, 44, 0.22, 1], [-2, 42, 0.22, 0], [98, 66, 0.20, 0]]) { const p = W(u, v); if (clear(...p)) tree(p[0], p[1], w, k); }
    for (let i = 0; i < 40; i++) { const f = rnd() * FL, p = Q(f, -R(0.09, 0.15)); if (Math.abs(f - GATE) < 0.42 || !clear(...p)) continue; tree(p[0], p[1], R(0.08, 0.15), [C.bush, hedge, C.tree, C.bush][i % 4]); }
    for (let i = 0; i < 90; i++) { const s = i % 3, p = s === 0 ? Q(FL + R(0.10, 0.5), R(-0.1, DP + 0.4)) : s === 1 ? Q(R(-0.4, FL + 0.4), DP + R(0.10, 0.62)) : Q(-R(0.10, 0.48), R(-0.1, DP + 0.4)); if (clear(...p)) tree(p[0], p[1], R(0.12, 0.23), rnd() < 0.55 ? C.tree : rnd() < 0.6 ? C.tall : C.bush); }
    for (let i = 0; i < 260; i++) { const a = rnd() * 2 * PI, s = i % 4, D = s < 3 ? R(pr + 0.05, B0 - 0.005) : R(A2 + 0.03, A2 + 0.10), p = pt(a, D); if (busy(...p, 0.012) || onStair(p[0], p[1], D, 0.04) !== null || D > A2 && !clear(...p)) continue; tree(p[0], p[1], s < 3 ? R(0.06, 0.13) : R(0.04, 0.075), [C.tree, C.bush, C.tall, C.bush, hedge, C.bush, i % 24 === 5 ? C.bloom : i % 24 === 11 ? C.rock : C.bush][i % 7]); }
    for (let i = 0; i < 130; i++) { const u = R(-22, 122), v = R(80, 122), p = W(u, v); if (edge(...p) > 0.05 && clear(...p)) tree(p[0], p[1], R(0.045, 0.085), [C.tuft, C.bush, C.tuft, hedge, C.tuft, C.rock][i % 6]); }
    for (let i = 0; i < 60; i++) { const p = [R(-2.3, 3.4), R(-6.6, -0.6)]; if (edge(...p) > 0.05 && clear(...p) && H(...p) < 0.01) { const [f, n] = back(...p); if (f > 0 && f < FL && n > 0 && n < DP) tree(p[0], p[1], R(0.08, 0.15), i % 9 === 0 ? C.bloom : C.tree); else tree(p[0], p[1], R(0.05, 0.10), i % 3 ? C.tuft : C.rock); } }
    // ---- 街上走人的路 ----
    { const circle = D => { const l = []; for (let i = 0; i < 44; i++) l.push(pt(UP + i / 44 * 2 * PI, D)); l.push(l[0]); return l; }, climb = (t, l) => { const n = [SF + 0.02, SF, 1.375, A2, (A1 + A2) / 2, A1, 1.09, B2, (B1 + B2) / 2]; if (t.up) n.push(B1, (B1 + pr) / 2, pr, pr * 0.8); return l.concat(n.map(D => pt(t.a, D))); };
      F.ways.push({ l: road.slice(1, -1), w: 0.13, k: 1.3, big: 1 }, { l: [W(39, 73), W(47, 67.5), W(53, 63), Q(GATE, -0.36), Q(GATE, -0.12), Q(GATE, 0.12), GS, Q(2.98, 0.31), Q(3.34, 0.33), Q(3.36, 0.8), SQ], w: 0.085, k: 2.6, big: 1 }, { l: climb(stairs[0], [Q(GATE, 0.10), GS]), w: 0.085, k: 4.5 }, { l: climb(stairs[1], [Q(3.40, 1.28)]), w: 0.05, k: 2.6 }, { l: climb(stairs[2], [Q(0.32, 0.98)]), w: 0.05, k: 1.6 }, { l: circle((A1 + A2) / 2 - 0.004), w: 0.066, k: 2.7, loop: 1 }, { l: circle((B1 + B2) / 2 - 0.004), w: 0.070, k: 3.0, loop: 1 }, { l: lanes[0], w: 0.075, k: 3.4 }, { l: lanes[1], w: 0.055, k: 1.4 }, { l: [W(105, 82), W(111, 92), W(107, 105)], w: 0.13, k: 1 });
      F.play = [[SQ, 0.075], [LQ, 0.115], [GS, 0.085]];
      const spots = [Q(2.72, 0.42), Q(3.43, 1.17), pt(UP + 0.55, 0.985), pt(UP - 0.35, 1.26), Q(3.30, 1.42), W(61, 60.5), pt(UP + 1.3, 1.26), W(100, 86), Q(2.50, 0.42), pt(UP - 0.9, 0.985), W(20, 91), Q(3.52, 2.24), pt(UP + 1.0, 0.985), W(76, 109), Q(0.36, 0.62), W(52, 66), pt(UP + 0.35, 1.26), Q(3.26, 2.24), pt(UP - 1.5, 1.26), W(4, 86)]; F.chat = spots.filter(p => !busy(...p)).slice(0, [9, 14, 20][Math.max(lv.houses, lv.trade) - 1]); }
    return Object.assign(F, { g, H, HM, hits, tops, cobble, earth, soil, road, main, lanes, busy, smokes: g.smokes, fires: g.fires });
  }
  function near(p, L) { let d = 1e9; for (let i = 0; i + 1 < L.length; i++) { const a = L[i], b = L[i + 1], x = b[0] - a[0], z = b[1] - a[1], t = clamp(((p[0] - a[0]) * x + (p[1] - a[1]) * z) / (x * x + z * z), 0, 1); d = Math.min(d, Math.hypot(p[0] - a[0] - x * t, p[1] - a[1] - z * t)); } return d; }
  function within(p, P) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > p[1] !== P[j][1] > p[1] && p[0] < (P[j][0] - P[i][0]) * (p[1] - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; }

  // ---------------------------------------------------------------- 中原的屋宇（别处没有自己的，就用它） --
  const RED = [1, 1, 1];
  function turret(G, L, r, h, big, st) {
    const lay = st.wall[L - 1], n = L === 1 || big ? 8 : 4, H1 = h + (big ? 0.05 : 0.03), s = lay === M.rubble ? 0.15 : 0.12, R = st.tower[L - 1];
    G.poly(n, r * 1.12, r, -0.05, H1, lay, { s, top: lay, tt: [1.08, 1.05, 1], t: st.wallT });
    if (L > 1) { for (let i = 0; i < n * 2; i++) { const a = (i + 0.5) / (n * 2) * 2 * PI, q = n === 4 ? r / Math.max(Math.abs(Math.sin(a)), Math.abs(Math.cos(a))) : r; G.at(Math.sin(a) * (q - 0.006), H1, Math.cos(a) * (q - 0.006), n === 4 ? Math.round(a / (PI / 2)) * PI / 2 : a, g => g.box(r * 0.36, 0.026, 0.012, lay, { s: 0.12, t: [1.08, 1.06, 1.02] })); } }
    if (!big && L > 1) { G.at(0, H1, 0, 0, g => { g.post(0, 0, 0, 0.17, 0.004); g.banner(0.032, 0.165, 0.002, 0.06, 0.10); }); return; }
    const k = r * 0.76, y = H1 + 0.002; G.poly(n, k, k, y, y + 0.075, L === 1 ? M.plank : M.palace, { fl: 1 });
    if (L === 3) { G.polyRoof(n, k + 0.055, y + 0.075, 0.045, Object.assign({ r1: k * 0.8 }, R)); G.poly(n, k * 0.78, k * 0.78, y + 0.11, y + 0.165, M.palace, { fl: 1 }); G.polyRoof(n, k * 0.78 + 0.05, y + 0.165, r * 0.75, R); } else G.polyRoof(n, k + 0.055, y + 0.075, r * (L === 1 ? 1.0 : 0.85), R);
    if (L > 1 && big) for (const a of n === 8 ? [0, PI / 4, -PI / 4] : [0]) G.at(Math.sin(a) * r * 1.09, 0, Math.cos(a) * r * 1.09, a, g => g.banner(0, h * 0.92, 0.004, 0.07, 0.17));
  }
  function gate(G, L, w, h, st) {
    const lay = st.wall[Math.min(2, L - 1)], d = [0.15, 0.20, 0.24][L - 1], gw = [0.17, 0.19, 0.22][L - 1], gh = [0.155, 0.185, 0.205][L - 1], F = st.fine[L - 1], R = Object.assign({ kind: 'xie', e: 0.05, lift: L > 1 ? 0.022 : 0.006 }, L === 1 ? st.roof[0] : L === 2 ? st.tower[1] : F);
    G.portal(w, h, d, gw, gh, L > 1, lay, { t: st.wallT }); if (L > 1) G.crown(w, d, h, lay, st.wallT);
    G.at(0, h, 0, 0, g => { if (L === 1) g.hall(w * 0.86, d * 0.82, 0.072, { plat: 0, face: M.plank, roof: R, rh: 0.10 }); else if (L === 2) g.hall(w * 0.74, d * 0.62, 0.082, { plat: 0.008, face: st.face[1], roof: R, cols: 1, rh: 0.095, stone: st.stone[1], pw: 0.02 }); else g.hall(w * 0.78, d * 0.66, 0.082, { plat: 0.010, face: st.face[2], roof: R, cols: 1, two: 0.80, stone: st.stone[2], pw: 0.02 }); });
    if (L > 1) for (const x of [-1, 1]) { g2(G, x * w * 0.335, h * 0.86, d / 2 + 0.018); }
    if (L > 1) { G.steps(gw * 1.35, 0.012, d / 2 + 0.03, st.stone[1]); for (const x of [-1, 1]) (st.beast || lion)(G, x * gw * 0.92, d / 2 + 0.10, st.stone[1]); }
  }
  const g2 = (G, x, y, z) => G.banner(x, y, z, 0.075, 0.15);
  /** 石狮：须弥座上蹲着的兽，几块石头。 */
  function lion(G, x, z, lay) { const t = [1.05, 1.03, 1.0]; G.at(x, 0, z, 0, g => { g.box(0.05, 0.035, 0.055, lay, { s: 0.14, t }); g.box(0.030, 0.030, 0.038, lay, { y: 0.035, z: -0.004, s: 0.14, batter: 0.004, t }); g.box(0.022, 0.030, 0.020, lay, { y: 0.050, z: 0.010, s: 0.14, t }); g.poly(8, 0.017, 0.015, 0.072, 0.098, lay, { s: 0.10, top: lay, t }); g.box(0.012, 0.010, 0.012, lay, { y: 0.076, z: 0.018, s: 0.1, t }); }); }
  function palace(G, L, st) {
    const F = Object.assign({ e: 0.05, lift: 0.026, kind: 'xie' }, st.fine[L - 1]);
    if (L === 1) { G.hall(0.42, 0.22, 0.09, { plat: 0.045, face: st.face[0], stone: st.stone[0], roof: Object.assign({}, F, { lift: 0.008 }), rh: 0.13, pw: 0.05 }); return; }
    if (L === 2) { G.hall(0.60, 0.26, 0.10, { plat: 0.05, face: st.face[1], stone: st.stone[1], roof: F, cols: 1, two: 0.74, rail: 1, pw: 0.07 }); for (const x of [-1, 1]) G.at(x * 0.46, 0, 0.10, x * -PI / 2, g => g.hall(0.24, 0.10, 0.07, { plat: 0.02, face: st.face[1], stone: st.stone[1], roof: Object.assign({}, st.tower[1], { kind: 'gable', e: 0.03 }), pw: 0.02 })); return; }
    G.box(1.12, 0.075, 0.72, st.stone[2], { y: -0.02, s: 0.14, ao: [0.65, 0.95], tt: [1.12, 1.10, 1.06] }); G.at(0, 0.055, 0, 0, g => { g.rail(1.10, 0.70, 0, st.stone[2], null, 0.18); g.at(0, 0, -0.06, 0, q => q.hall(0.74, 0.32, 0.115, { plat: 0.055, face: st.face[2], stone: st.stone[2], roof: F, cols: 1, two: 0.76, three: st.three === undefined ? 1 : st.three, rail: 1, pw: 0.06 })); for (const x of [-1, 1]) g.at(x * 0.47, 0, 0.16, x * -PI / 2, q => q.hall(0.24, 0.10, 0.075, { plat: 0.015, face: st.face[2], stone: st.stone[2], roof: Object.assign({}, st.tower[2], { kind: 'xie', e: 0.03 }), pw: 0.015 })); }); G.steps(0.18, 0.055, 0.36, st.stone[2]);
  }
  function academy(G, L, st) {
    const R = st.tower[L - 1]; if (L === 1) { G.box(0.20, 0.26, 0.17, st.wall[0], { y: -0.03, batter: 0.012, s: 0.15 }); G.pagoda(4, 0.058, 3, 0.066, { y: 0.23, face: M.plank, roof: Object.assign({}, st.roof[0], { T: 0.06 }), e: 0.026, k: 0.9 }); return; }
    G.poly(8, 0.135, 0.13, -0.04, 0.035, st.stone[L - 1], { s: 0.12, top: st.stone[L - 1] }); G.pagoda(8, L === 2 ? 0.088 : 0.096, L === 2 ? 5 : 6, 0.078, { y: 0.033, face: st.face[L - 1], roof: Object.assign({ T: 0.06, tip: 0.07, tt: [1.4, 1.1, 0.4] }, R), e: 0.030, k: 0.90 });
  }
  function shop(G, L, st) { G.hall(0.24, 0.10, 0.082, { plat: 0.012, face: L > 2 ? st.face[2] : M.shop, stone: st.stone[1], roof: Object.assign({ kind: 'xie', e: 0.032, lift: 0.014 }, st.tower[L - 1]), rh: 0.07, pw: 0.014 }); }
  function house(G, L, w, d, h, two, st) { const R = st.roof[L - 1], H = st.home[L - 1]; if (two) { G.house(w, d, h, { win: H[0], door: H[1], wt: st.homeT, plinth: st.stone[0], rh: 0.03, roof: Object.assign({}, R, { kind: 'gable' }) }); G.at(0, h + 0.012, 0, 0, g => g.house(w * 0.80, d * 0.80, h * 0.92, { base: 0.012, win: H[0], door: H[0], wt: st.homeT, plinth: M.plank, roof: Object.assign({}, R, L === 3 ? { kind: 'xie', lift: 0.012 } : {}) })); } else G.house(w, d, h, { win: H[0], door: H[1], wt: st.homeT, plinth: st.stone[0], roof: R }); }
  function belfry(G, L, st) { G.box(0.15, 0.10, 0.15, st.stone[L - 1], { y: -0.03, batter: 0.008, s: 0.12 }); if (L === 2) for (const a of [-1, 1]) for (const b of [-1, 1]) G.post(a * 0.05, b * 0.05, 0.07, 0.30, 0.006); G.pagoda(4, 0.060, L === 2 ? 1 : 3, 0.075, { y: L === 2 ? 0.26 : 0.07, face: L === 2 ? M.plank : st.face[2], roof: st.tower[L - 1], e: 0.034 }); }
  function barracks(put, g, a, b, at, yaw, st, one) {
    const p = (s, t) => at(s, t);
    if (a === 1) { let q = p(0.17, 0.30); put('recruit', q[0], q[1], yaw - 0.35, 0.17, 0.11, 0.1, G => camp(G, 0.16, st)); q = p(0.24, 0.72); put('recruit', q[0], q[1], yaw + 0.5, 0.13, 0.10, 0.1, G => camp(G, 0.125, st)); if (st.yurts || st.huts) { q = p(0.30, 0.34); put('recruit', q[0], q[1], yaw, 0.12, 0.12, 0.1, G => camp(G, 0.13, st)); } q = p(0.03, 0.10); put('recruit', q[0], q[1], yaw, 0.085, 0.075, 0.13, G => G.house(0.075, 0.065, 0.062, { win: M.plank, door: M.door, roof: st.roof[0] })); q = p(0.965, 0.07); put('recruit', q[0], q[1], yaw, 0.10, 0.10, 0.17, G => { G.poly(4, 0.044, 0.044, 0, 0.085, M.plank, {}); G.polyRoof(4, 0.066, 0.085, 0.052, st.roof[0]); });
      g.zone = Z.train; if (one) { for (const [s, t] of [[0.62, 0.80], [0.74, 0.80]]) { const q = p(s, t); g.card(q[0], 0, q[1], 0.052, C.target); } const r = p(0.90, 0.80); g.card(r[0], 0, r[1], 0.085, C.rack); const c = p(0.46, 0.93); g.card(c[0], 0, c[1], 0.07, C.sacks); } g.zone = NONE; return; }
    let q = W(58, 78.5); put('recruit', q[0], q[1], yaw - 0.02, 0.42, 0.17, 0.20, G => G.hall(0.40, 0.14, 0.072, { plat: 0.012, face: a === 3 ? st.face[2] : M.plank, stone: st.stone[1], roof: Object.assign({ kind: 'xie', e: 0.034, lift: 0.012 }, st.tower[a - 1]), rh: 0.070, pw: 0.015 })); q = W(81, 88.5); put('recruit', q[0], q[1], yaw + 0.06, 0.28, 0.13, 0.17, G => G.house(0.27, 0.12, 0.08, { win: M.plank, door: M.door, roof: st.tower[a - 1], plinth: st.stone[1] }));
    q = p(0.02, 0.04); put('recruit', q[0], q[1], yaw, 0.11, 0.11, 0.2, G => { G.box(0.10, 0.10, 0.10, st.stone[1], { y: -0.02, s: 0.12, batter: 0.004 }); G.poly(4, 0.040, 0.040, 0.08, 0.135, a === 3 ? st.face[2] : M.plank, { fl: 1 }); G.polyRoof(4, 0.066, 0.135, 0.050, st.tower[a - 1]); }); if (a === 3) { q = p(0.97, 0.05); put('recruit', q[0], q[1], yaw, 0.12, 0.12, 0.22, G => { G.box(0.11, 0.11, 0.11, st.stone[1], { y: -0.02, s: 0.12, batter: 0.004 }); G.poly(4, 0.045, 0.045, 0.09, 0.15, st.face[2], { fl: 1 }); G.polyRoof(4, 0.075, 0.15, 0.055, st.tower[2]); }); }
    g.zone = Z.recruit; for (const [s, t, k, w] of [[0.16, 0.50, C.rack, 0.09], [0.26, 0.46, C.rack, 0.09], [0.50, 0.36, C.sacks, 0.06], [0.60, 0.80, C.crates, 0.06]]) { const r = p(s, t); g.card(r[0], 0, r[1], w, k); } for (const t of [0.10, 0.42, 0.74]) { const r = p(t, -0.05); g.at(r[0], 0, r[1], yaw, G => { G.post(0, 0, 0, 0.165, 0.0035); G.banner(0, 0.16, 0.005, 0.05, 0.10); }); } g.zone = NONE;
  }
  /** 营里过夜的地方：帐篷、毡帐、草屋、草棚。 */
  function camp(G, w, st) { if (st.yurts) return G.yurt(w * 0.40, w * 0.52, { lay: M[st.yurts === 2 ? 'gold' : 'cloth'], wt: null }); if (st.huts) return G.yurt(w * 0.42, w * 0.9, { roof: st.roof[0] }); if (st.tentRoof) { for (const a of [-1, 1]) for (const b of [-1, 1]) G.post(a * w * 0.42, b * w * 0.24, 0, 0.05, 0.0045); return G.roof(w, w * 0.62, 0.048, 0.055, Object.assign({}, st.roof[0], { gable: M.plank })); } return G.tent(w, w * 0.64, w * 0.60, st.tentT); }
  function drill(put, g, b, st) { g.zone = Z.train; for (const [u, v, w, k] of [[24.5, 68.8, 0.055, C.target], [27.8, 68.2, 0.055, C.target], [31, 67.8, 0.055, C.target], [18, 76.3, 0.10, C.rack], [36, 70.2, 0.055, C.target], [11.5, 74, 0.055, C.target]].slice(0, b === 1 ? 4 : 6)) { const p = W(u, v); g.card(p[0], 0, p[1], w, k); } for (const [u, v] of [[12, 73], [40, 71]]) { const p = W(u, v); g.at(p[0], 0, p[1], 0, G => { G.post(0, 0, 0, 0.17, 0.0035); G.banner(0, 0.165, 0.005, 0.05, 0.10); }); } g.zone = NONE; }

  // ---------------------------------------------------------------- 港口 --
  // 帆的样子：0 硬帆（一格一格竹骨）、1 方帆、2 三角帆
  const RIGS = { c: 0, korea: 0, wa: 0, seasia: 0, rome: 1, north: 1, steppe: 1, africa: 2, persia: 2, arab: 2, silk: 2, india: 2 }, SAIL = { c: [1.02, 0.78, 0.50], korea: [1.04, 0.94, 0.78], wa: [1.05, 1.0, 0.90], seasia: [1.0, 0.70, 0.42], rome: [1.08, 1.0, 0.90], north: [1.05, 0.55, 0.45], steppe: [0.95, 0.88, 0.74], africa: [1.05, 0.98, 0.84], persia: [0.95, 0.72, 0.56], arab: [1.08, 1.02, 0.92], silk: [1.02, 0.86, 0.62], india: [1.08, 0.80, 0.42] };
  /** 一条船，船头朝 +x；len 船长。 */
  function ship(G, len, set, st, o) {
    o = o || {}; const B = len * (o.wide || 0.145), hu = len * 0.095, dk = hu * 0.62, n = 11, wood = o.wood || [0.82, 0.60, 0.46], half = t => B * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t < 0 ? t * 0.84 : t * 0.5 + 0.5 * t * t), 2.2)), 0.78), sheer = t => hu * (1 + 0.95 * Math.pow(Math.abs(t), 2.6) * (t < 0 ? 0.80 : 1.20)), keel = t => -0.022 + 0.052 * Math.pow(Math.max(0, t), 4), X = t => t * len / 2;
    for (let i = 0; i < n; i++) { const a = -1 + 2 * i / n, b = -1 + 2 * (i + 1) / n, ya = half(a), yb = half(b), u0 = i * 0.33, u1 = u0 + 0.33;
      for (const k of [1, -1]) { const q = (t, h, y) => [X(t), y, k * h], A = q(a, ya * 0.62, keel(a)), Bq = q(b, yb * 0.62, keel(b)), Cq = q(b, yb, sheer(b)), D = q(a, ya, sheer(a)); if (k > 0) G.quad(A, Bq, Cq, D, M.plank, [u0, 0.95, u1, 0.10], wood, [0.62, 0.95]); else G.quad(Bq, A, D, Cq, M.plank, [u0, 0.95, u1, 0.10], wood, [0.62, 0.95]);
        const e = 0.0045, E = q(a, ya + e, sheer(a) + 0.004), F = q(b, yb + e, sheer(b) + 0.004), g2 = q(b, yb - e, sheer(b) + 0.004), h2 = q(a, ya - e, sheer(a) + 0.004); G.quad(...(k > 0 ? [E, F, g2, h2] : [h2, g2, F, E]), M.plank, [u0, 0.3, u1, 0.2], o.trim || [0.92, 0.34, 0.24], 1); }
      G.quad([X(a), dk + (sheer(a) - hu) * 0.8, ya * 0.95], [X(b), dk + (sheer(b) - hu) * 0.8, yb * 0.95], [X(b), dk + (sheer(b) - hu) * 0.8, -yb * 0.95], [X(a), dk + (sheer(a) - hu) * 0.8, -ya * 0.95], M.plank, [u0, 0.8, u1, 0.2], [1.02, 0.86, 0.68], 0.82); }
    G.quad([X(-1), keel(-1), -half(-1) * 0.62], [X(-1), keel(-1), half(-1) * 0.62], [X(-1), sheer(-1), half(-1)], [X(-1), sheer(-1), -half(-1)], M.plank, [0, 0.9, 0.6, 0.1], wood, 0.85);
    if (o.cabin !== 0) G.at(X(-0.56), dk + hu * 0.10, 0, PI / 2, g => { const w = B * 1.30, d = len * 0.20, h = hu * 0.95; g.face(-w / 2, d / 2, w / 2, d / 2, 0, h, M.win, 2, null, 0, 1); g.face(w / 2, -d / 2, -w / 2, -d / 2, 0, h, M.win, 2, null, 0, 1); g.face(w / 2, d / 2, w / 2, -d / 2, 0, h, M.plank, 2); g.face(-w / 2, -d / 2, -w / 2, d / 2, 0, h, M.plank, 2); g.roof(w, d, h, d * 0.24, Object.assign({}, st.roof[len > 0.3 ? 1 : 0], { e: 0.010, lift: 0 })); });
    const kind = RIGS[set] || 0, tone = o.sail || SAIL[set] || SAIL.c, FC = 2 | 4;
    const mast = (x, h, w) => {
      G.post(X(x), 0, dk, dk + h, len * 0.011, [0.74, 0.54, 0.40]); const z = len * 0.016, y0 = dk + h * 0.20, y1 = dk + h * 0.97;
      if (o.furl) { G.at(X(x), y0 + h * 0.10, z, 0, g => g.box(w * 0.9, h * 0.07, len * 0.03, M.cloth, { t: mul3([tone[0] * 1.15, tone[1] * 1.02, tone[2] * 0.86], 1.25), s: 0.2 })); return; }
      if (kind === 0) { const m = 6; for (let i = 0; i < m; i++) { const a = i / m, b = (i + 1) / m, L = t => -w * (0.40 - 0.05 * t), R2 = t => w * (0.60 - 0.12 * t * t), ya = mix(y0, y1, a), yb = mix(y0, y1, b); G.quad([X(x) + L(a), ya, z], [X(x) + R2(a), ya - 0.05 * h * (1 - a), z], [X(x) + R2(b), yb - 0.05 * h * (1 - b), z], [X(x) + L(b), yb, z], M.cloth, [0, 1 - a, 1, 1 - b], mul3(tone, i & 1 ? 1 : 0.93), 1, FC); G.quad([X(x) + L(b), yb - 0.0022, z + 0.0015], [X(x) + R2(b), yb - 0.05 * h * (1 - b) - 0.0022, z + 0.0015], [X(x) + R2(b), yb - 0.05 * h * (1 - b) + 0.0022, z + 0.0015], [X(x) + L(b), yb + 0.0022, z + 0.0015], M.plank, [0, 0.4, 1, 0.3], [0.56, 0.38, 0.26], 1, FC); } }
      else if (kind === 1) { const m = 5; for (let i = 0; i < m; i++) { const a = i / m, b = (i + 1) / m, by = t => 0.018 * Math.sin(t * PI) * w / 0.2; G.quad([X(x) + by(0.5), y0, 0].map((v, j) => (j === 2 ? mix(-w / 2, w / 2, a) : v)), [X(x) + by(0.5), y0, mix(-w / 2, w / 2, b)], [X(x), y1, mix(-w / 2, w / 2, b)], [X(x), y1, mix(-w / 2, w / 2, a)], M.cloth, [a, 1, b, 0], i & 1 ? mul3(tone, 0.90) : [0.98, 0.50, 0.38], 1, FC); } G.beam([X(x), y1, -w * 0.54], [X(x), y1, w * 0.54], len * 0.008, M.plank); }
      else { const a = [X(x) + w * 0.55, y0, z], b = [X(x) - w * 0.62, y0 + h * 0.10, z], c = [X(x) - w * 0.10, y1 + h * 0.08, z]; G.quad(b, a, c, c, M.cloth, [0, 1, 1, 1, 0.5, 0, 0.5, 0], tone, 1, FC); }
    };
    mast(0.10, len * (kind === 1 ? 0.66 : 0.80), len * (kind === 1 ? 0.40 : 0.44)); if (len > 0.3 && kind !== 1) mast(0.62, len * 0.60, len * 0.30);
    if (o.flag !== 0) { G.post(X(-0.93), 0, dk, dk + len * 0.42, len * 0.008); G.quad([X(-0.93) - len * 0.16, dk + len * 0.30, 0], [X(-0.93), dk + len * 0.30, 0], [X(-0.93), dk + len * 0.41, 0], [X(-0.93) - len * 0.16, dk + len * 0.41, 0], M.cloth, [0, 1, 1, 0], [1.1, 0.30, 0.24], 1, FC); }
  }
  const mul3 = (t, k) => [t[0] * k, t[1] * k, t[2] * k];
  /** 码头：石岸、木栈桥、停着的船、货栈、吊杆与货堆；朝着水。 */
  function harbour(T, land, st, lv, set, seed) {
    const P = land && land.port; if (!P) return; const g = T.g, F = T, wet = land.wet, x0 = P.sx, z0 = -P.sy; let nx = 0, nz = 0; for (const e of [0.12, 0.25, 0.4]) { nx -= wet(x0 + e, z0) - wet(x0 - e, z0); nz -= wet(x0, z0 + e) - wet(x0, z0 - e); }
    const l = Math.hypot(nx, nz); if (l < 1e-5) return; nx /= l; nz /= l; let d = 0; while (d < 0.8 && wet(x0 + nx * d, z0 + nz * d) > -0.03) d += 0.02;
    const yaw = Math.atan2(nx, nz), X = x0 + nx * d, Z0 = z0 + nz * d, c = Math.cos(yaw), s = Math.sin(yaw), at = (a, b) => [X + a * c + b * s, Z0 - a * s + b * c], ok = (a, b) => { const p = at(a, b); return wet(p[0], p[1]) < -0.05; }, big = P.big || Math.max(lv.trade || 1, lv.houses || 1, lv.appoint || 1) > 1, w = big ? 1.36 : 0.62, L = Math.max(1, Math.min(3, Math.max(lv.trade || 1, lv.houses || 1))), qy = 0.036, stone = st.stone[L - 1];
    let sd = seed % 9973 + 3; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647; rnd();
    g.zone = NONE; g.base = 0; g.at(X, 0, Z0, yaw, G => {
      G.box(w, qy + 0.09, 0.36, stone, { y: -0.09, z: -0.13, batter: 0.004, s: 0.12, top: L > 1 ? M.cobble : M.earth, tt: [1.02, 0.96, 0.88] });
      G.steps(0.14, qy, -0.02, stone); for (let i = 0; i <= (big ? 7 : 3); i++) G.post(-w * 0.47 + w * 0.94 * i / (big ? 7 : 3), 0.030, qy - 0.01, qy + 0.024, 0.0065, [0.6, 0.44, 0.34]);
      const pier = (x, len) => { for (let e = len; e > 0.15; e -= 0.06) if (ok(x, e)) { len = e; break; } G.box(0.092, 0.010, len, M.plank, { x, y: qy - 0.010, z: len / 2 + 0.03, s: 0.10, tt: [1.02, 0.88, 0.72] }); for (let z = 0.08; z <= len + 0.02; z += 0.115) for (const k of [-1, 1]) G.post(x + k * 0.046, z, -0.07, qy + (z > len - 0.06 ? 0.036 : 0.012), 0.0060, [0.58, 0.44, 0.34]); G.card(x + 0.018, qy, len * 0.55, 0.048, C.crates); return len; };
      const berth = (x, z, len, turn, o) => { if (!ok(x, z) || !ok(x + Math.cos(turn) * len * 0.45, z - Math.sin(turn) * len * 0.45)) return; G.at(x, 0.004, z, turn, q => ship(q, len, set, st, o)); };
      if (big) {
        const a = pier(-0.34, 0.62), b = pier(0.30, 0.50);
        berth(-0.195, a * 0.62, 0.44, -PI / 2 + 0.04, { furl: 0 }); berth(0.455, b * 0.72, 0.36, -PI / 2 - 0.05, { furl: 1, trim: [0.36, 0.52, 0.66] }); berth(-0.50, a * 0.50, 0.24, -PI / 2, { cabin: 0, flag: 0, trim: [0.86, 0.72, 0.40] }); berth(0.17, b * 0.60, 0.19, PI / 2, { cabin: 0, flag: 0, furl: 1 });
        berth(-0.98, 0.34, 0.50, -0.5, { trim: [0.80, 0.62, 0.26] }); berth(0.98, 0.62, 0.30, 2.5, { cabin: 0 }); berth(0.20, 1.12, 0.40, 0.25, {});
        // 货栈与酒肆
        G.at(-0.40, qy, -0.215, 0, q => q.hall(0.32, 0.095, 0.075, { plat: 0.008, face: M.plank, stone, roof: Object.assign({ e: 0.026, lift: 0.010 }, st.tower[L - 1] || st.roof[L - 1]), rh: 0.060, pw: 0.008 })); G.at(0.44, qy, -0.215, 0, q => q.house(0.21, 0.090, 0.070, { win: st.home[L - 1][0], door: st.home[L - 1][1], wt: st.homeT, plinth: st.stone[0], roof: st.roof[L - 1] }));
        if (L > 1) G.at(0.665, 0, -0.14, 0, q => { q.box(0.12, 0.15, 0.12, stone, { y: -0.03, batter: 0.008, s: 0.12 }); q.poly(4, 0.044, 0.044, 0.12, 0.18, M.plank, { fl: 1 }); q.polyRoof(4, 0.074, 0.18, 0.055, st.tower[L - 1]); });
        // 吊杆
        G.post(0.05, -0.04, qy, qy + 0.20, 0.0062, [0.62, 0.46, 0.34]); G.beam([0.05, qy + 0.19, -0.08], [0.05, qy + 0.215, 0.13], 0.0055, M.plank); G.post(0.05, 0.122, qy + 0.085, qy + 0.21, 0.0014, [0.9, 0.8, 0.6]); G.box(0.036, 0.030, 0.036, M.plank, { x: 0.05, y: qy + 0.058, z: 0.122, s: 0.06 });
        for (const [x, z, k, v] of [[-0.10, -0.06, C.crates, 0.075], [-0.04, -0.12, C.sacks, 0.065], [0.16, -0.10, C.crates, 0.07], [0.23, -0.05, C.sacks, 0.055], [-0.60, -0.05, C.crates, 0.07], [-0.55, -0.12, C.sacks, 0.06], [0.58, -0.03, C.crates, 0.055]]) G.card(x, qy, z, v, k);
      } else {
        const a = pier(0.06, 0.40); berth(0.185, a * 0.62, 0.27, -PI / 2, { cabin: 1, flag: L > 1 ? 1 : 0 }); berth(-0.06, a * 0.55, 0.17, PI / 2, { cabin: 0, flag: 0, furl: 1 }); berth(-0.42, 0.24, 0.20, -0.4, { cabin: 0, flag: 0 });
        G.at(-0.17, qy, -0.21, 0, q => q.house(0.15, 0.08, 0.066, { win: st.home[L - 1][0], door: st.home[L - 1][1], wt: st.homeT, plinth: st.stone[0], roof: st.roof[L - 1] })); for (const [x, z, k, v] of [[0.16, -0.10, C.crates, 0.06], [0.22, -0.05, C.sacks, 0.055], [-0.02, -0.12, C.sacks, 0.05]]) G.card(x, qy, z, v, k);
      }
      // 灯与旗
      for (const x of big ? [-0.62, -0.18, 0.17, 0.60] : [-0.27, 0.27]) { G.post(x, 0.012, qy, qy + 0.105, 0.0034); G.box(0.015, 0.020, 0.015, M.win, { x, y: qy + 0.094, z: 0.012, s: 0.05, t: [1.3, 0.8, 0.5] }); }
      for (const x of big ? [-0.66, 0.0, 0.52] : [0.27]) { G.post(x, -0.27, 0, 0.21, 0.0036); G.banner(x, 0.20, -0.264, 0.055, 0.11); }
    });
    // 岸上的人来往搬货
    F.ways.push({ l: [at(-w * 0.44, -0.07), at(0, -0.09), at(w * 0.44, -0.07)], w: 0.055, k: big ? 3 : 2.4, lift: qy }); if (big) F.ways.push({ l: [at(-0.34, -0.05), at(-0.34, 0.22), at(-0.34, 0.44)], w: 0.02, k: 2.4, lift: qy });
    T.port = { x: X, z: Z0, yaw };
  }

  // ---------------------------------------------------------------- 造 --
  const GB = [-3.1, -7.3, 7.4, 7.2];                                      // 地面图盖住的范围 x0 z0 宽 深
  function groundMap(T) {
    const n = 1024, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, n, n); g.lineJoin = g.lineCap = 'round'; g.globalCompositeOperation = 'lighter'; const X = p => (p[0] - GB[0]) / GB[2] * n, Y = p => (p[1] - GB[1]) / GB[3] * n;
    g.filter = 'blur(3px)'; for (const [list, col] of [[T.earth, '#f00'], [T.cobble, '#0f0'], [T.soil, '#00f']]) for (const a of list) { g.beginPath(); if (a[0] === 'p') { a[1].forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](X(p), Y(p))); g.closePath(); g.fillStyle = col; g.fill(); } else { const L = a[1]; g.moveTo(X(L[0]), Y(L[0])); for (let i = 1; i < L.length - 1; i++) g.quadraticCurveTo(X(L[i]), Y(L[i]), (X(L[i]) + X(L[i + 1])) / 2, (Y(L[i]) + Y(L[i + 1])) / 2); const e = L[L.length - 1]; g.lineTo(X(e), Y(e)); g.strokeStyle = col; g.lineWidth = a[2] / GB[2] * n; g.stroke(); } }
    const t = new THREE.CanvasTexture(c); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.colorSpace = THREE.NoColorSpace; return t;
  }
  function groundMesh(H) {
    const line = (a, l, c) => { const L = []; for (let x = a; x < a + l - 0.02; x += Math.abs(x - c) < 1.45 ? (A.lean() ? 0.045 : 0.032) : 0.11) L.push(x); L.push(a + l); return L; }, xs = line(GB[0], GB[2], HILL[0]), zs = line(GB[1], GB[3], HILL[1]), nx = xs.length - 1, nz = zs.length - 1, P = [], N = [], E = [], I = []; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = xs[i], z = zs[j], y = H(x, z), e = 0.02, a = (H(x - e, z) - H(x + e, z)) / (2 * e), b = (H(x, z - e) - H(x, z + e)) / (2 * e), l = Math.hypot(a, 1, b); P.push(x, y, z); N.push(a / l, 1 / l, b / l); E.push(edge(x, z)); }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const o = j * (nx + 1) + i, d = o + nx + 1; if (Math.max(E[o], E[o + 1], E[d], E[d + 1]) < -0.12) continue; I.push(o, d, o + 1, o + 1, d, d + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('ed', new THREE.Float32BufferAttribute(E, 1)); g.setIndex(I); return g;
  }
  const SUN = new THREE.Vector3(-0.52, 0.70, 0.49).normalize();
  async function make(o) {
    const set = o.set, st = Object.assign({}, BASE, STYLE[set]), S = await stuff(set), Q0 = SG.Land, feel = o.feel, R = SG.Gfx.renderer, sz = A.lean() ? 1024 : 2048;
    const F11 = v => new Array(11).fill(v), U = { tM: { value: S.t }, tS: { value: null }, shM: { value: new THREE.Matrix4() }, sun: { value: SUN }, hv: { value: F11(0) }, gr: { value: F11(1) }, gh: { value: F11(0.5) }, snow: { value: feel === 3 ? 1 : 0 }, shOn: { value: 0 }, bx: { value: S.box.map(b => new THREE.Vector4(...b)) }, sunR: { value: new THREE.Vector3(-SUN.z, 0, SUN.x).normalize().negate() }, toSun: { value: 0 }, tG: { value: null }, pad: { value: st.paddy && feel !== 3 && feel !== 2 ? 1 : 0 }, gb: { value: new THREE.Vector4(GB[0], GB[1], 1 / GB[2], 1 / GB[3]) }, tint: { value: S.tint[feel].slice(0, 16).map(c => new THREE.Vector3(...c)) }, leaf: { value: new THREE.Vector3(...S.tint[feel][16]) } };
    const mt = (vs, fs, x) => Q0.shader(vs, fs, x || {}, U), group = new THREE.Group(), DS = { side: THREE.DoubleSide };
    const town3 = new THREE.Mesh(new THREE.BufferGeometry(), mt(TOWN_VS, TOWN_FS, DS)), cards = new THREE.Mesh(new THREE.BufferGeometry(), mt(CARD_VS, CARD_FS, { side: THREE.DoubleSide, alphaToCoverage: true })), soil = new THREE.Mesh(new THREE.BufferGeometry(), mt(SOIL_VS, SOIL_FS, Object.assign({}, Q0.BLEND)));
    town3.name = 'City3D'; cards.name = 'City3DCards'; soil.name = 'City3DGround'; soil.renderOrder = -12; town3.renderOrder = -8; cards.renderOrder = -7; for (const m of [town3, cards, soil]) { m.frustumCulled = false; m.matrixAutoUpdate = false; group.add(m); }
    // 日影：从太阳那边画一遍深浅，只在城变了的时候重画
    const rt = new THREE.WebGLRenderTarget(sz, sz, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); rt.depthTexture = new THREE.DepthTexture(sz, sz, THREE.UnsignedIntType); rt.depthTexture.compareFunction = THREE.LessEqualCompare; rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.LinearFilter; U.tS.value = rt.depthTexture;
    const sc = new THREE.OrthographicCamera(-3.9, 3.9, 3.3, -3.3, 0.1, 14); sc.position.set(0.55, 0, -3.5).addScaledVector(SUN, 7); sc.lookAt(0.55, 0.1, -3.5); sc.updateMatrixWorld(true); U.shM.value.multiplyMatrices(sc.projectionMatrix, sc.matrixWorldInverse);
    const cm = [mt(TOWN_VS, CAST_FS, DS), mt(CARD_VS, CAST_FS, DS)], cs = new THREE.Scene(), c1 = new THREE.Mesh(town3.geometry, cm[0]), c2 = new THREE.Mesh(cards.geometry, cm[1]); for (const m of [c1, c2]) { m.frustumCulled = false; cs.add(m); }
    // 投影时不能同时读那张影：换一份没有它的变量
    for (const m of cm) { m.uniforms = Object.assign({}, m.uniforms, { tS: { value: null }, toSun: { value: 1 } }); }
    let T = null, city = null, dirty = true, lvs = Object.assign({}, o.lv), growT = [], people = null;
    // 街上的人另外载入；城变了就换一批
    let gen = 0; const toolM = mt(TOWN_VS, TOWN_FS, DS);
    function folk() { const n = ++gen; if (!SG.City3DFolk) return Promise.resolve(); return (city.folk = SG.City3DFolk.make({ set, T, U, LIT, townMat: toolM, lv: lvs, seed: o.seed || 7 }).then(p => { if (n !== gen) { p.dispose(); return; } if (people) { group.remove(people.group); people.dispose(); } people = p; group.add(p.group); p.update(performance.now() / 1000, 0.016); }).catch(e => console.warn('City3DFolk: ' + (e && e.message)))); }
    /** 搭一座城分三步：屋墙、几何、地面。升级时一帧做一步，镜头不顿。 */
    function lay() {
      const T = town(st, lvs, o.seed || 7, { box: S.box, crop: feel === 2 ? [1.32, 1.05, 0.55] : feel === 3 ? [0.86, 0.84, 0.72] : null });
      if (o.land && o.land.port) { try { harbour(T, o.land, st, lvs, set, o.seed || 7); } catch (e) { console.warn('City3D harbour: ' + e.message); } }
      if (feel === 2) for (const c of T.g.K) if (c[4] < 2) c[7] = [[1.30, 0.86, 0.30], [1.35, 0.62, 0.26], [1.10, 0.98, 0.36]][Math.abs(Math.round(c[0] * 97)) % 3];
      if (feel !== 0) for (const c of T.g.K) if (c[4] === C.bloom) { c[4] = C.tree; if (feel === 2) c[7] = [1.38, 0.55, 0.26]; }
      return T;
    }
    function stand(t, m, sg, st) {
      T = t; const h = F11(0.05), P = t.g.P, L = t.g.L; for (let i = 0, n = P.length / 3; i < n; i++) { const z = L[i * 4 + 1], y = P[i * 3 + 1] - L[i * 4 + 3] / 128 + 0.5; if (y > h[z]) h[z] = y; } U.gh.value = h; town3.geometry = c1.geometry = m.solid; cards.geometry = c2.geometry = m.cards; soil.geometry.dispose(); soil.geometry = sg; if (U.tG.value) U.tG.value.dispose(); U.tG.value = st; dirty = true;
      T.g.P = T.g.N = T.g.U = T.g.L = T.g.C = T.g.I = null;
    }
    function build() { const t = lay(), a = town3.geometry, b = cards.geometry; stand(t, t.g.mesh(), groundMesh(t.HM), groundMap(t)); a.dispose(); b.dispose(); folk(); }
    // ---- 升级：旧屋沉下去，搭起架子，新屋长出来，架子撤走
    const work = []; let old = null, frame = null;
    const ghost = () => { const m = [mt(TOWN_VS, TOWN_FS, DS), mt(CARD_VS, CARD_FS, { side: THREE.DoubleSide, alphaToCoverage: true })], gr = { value: F11(0) }, gh = { value: U.gh.value }; m.forEach(q => { q.uniforms = Object.assign({}, q.uniforms, { gr, gh }); }); const M = m.map((q, i) => { const w = new THREE.Mesh(i ? cards.geometry : town3.geometry, q); w.frustumCulled = false; w.matrixAutoUpdate = false; w.renderOrder = i ? -7 : -8; w.name = 'City3DOld'; group.add(w); return w; }); return { gr: gr.value, drop() { for (const w of M) { group.remove(w); w.geometry.dispose(); w.material.dispose(); } } }; };
    /** 竹架：沿每座屋的四面立杆，再横着绑几道。杆 = [x, y, z, 长, 朝向或 null（竖）, 建筑, 几时起] */
    function scaffold(zs) {
      const L = [], G = 0.105; for (const [z, x, y, zz, c, s, w, d, h] of T.hits) {
        if (!zs.includes(z) || h < 0.10 || L.length > 1100) continue; const a = w + 0.018, b = d + 0.018, H1 = Math.min(h, 0.62) * 1.04 + 0.03, at = (u, v) => [x + u * c + v * s, zz - u * s + v * c], side = (u0, v0, u1, v1) => {
          const l = Math.hypot(u1 - u0, v1 - v0), n = Math.max(1, Math.round(l / G)), yaw = Math.atan2(at(u1, v1)[0] - at(u0, v0)[0], at(u1, v1)[1] - at(u0, v0)[1]); for (let i = 0; i < n; i++) { const e = i / n, p = at(mix(u0, u1, e), mix(v0, v1, e)), g = h > 5 * w ? y : Math.max(y, T.H(...p)); L.push([p[0], g - 0.02, p[1], H1 * (0.94 + 0.14 * ((i * 7 + L.length) % 5) / 5), null, z, 0.6 * e]); }
          const p = at(u0, v0), rows = Math.max(1, Math.min(5, Math.round(H1 / 0.085))); for (let r = 1; r <= rows; r++) L.push([p[0], y + H1 * r / (rows + 0.35), p[1], l, yaw, z, 0.35 + 0.5 * r / rows]);
        }; side(-a, b, a, b); side(a, b, a, -b); side(a, -b, -a, -b); side(-a, -b, -a, b);
      }
      if (!L.length) return null; const g = new Geo(); g.zone = NONE; g.post(0, 0, 0, 1, 0.0042, [1.25, 1.02, 0.62], undefined, 5); const m = new THREE.InstancedMesh(g.mesh().solid, toolM, L.length); m.name = 'City3DScaffold'; m.frustumCulled = false; m.renderOrder = -8; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(m);
      const X = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), P = new THREE.Vector3(), V = new THREE.Vector3();
      return { set(up, down) { for (let i = 0; i < L.length; i++) { const [x, y, z, l, yaw, k, w] = L[i], a = clamp(up[k] * 1.7 - w * 0.7, 0, 1), f = clamp(down[k] * 1.6 - (1 - w) * 0.6, 0, 1), r = 1 - (1 - a) * (1 - a), n = f > 0 ? 1 - f * f : 1; if (yaw === null) q.identity(); else q.setFromEuler(e.set(PI / 2, yaw, 0, 'YXZ')); m.setMatrixAt(i, X.compose(P.set(x, y - (yaw === null ? 0 : f * f * 0.3), z), q, V.set(n > 0.02 ? 1 : 0, Math.max(1e-4, l * r * n), n > 0.02 ? 1 : 0))); } m.instanceMatrix.needsUpdate = true; }, drop() { group.remove(m); m.geometry.dispose(); m.dispose(); }, count: L.length };
    }
    function settle() { work.length = 0; for (const g of growT) for (const z of g.z) U.gr.value[z] = 1; const f = growT.map(g => g.done); growT = []; if (old) old.drop(); if (frame) frame.drop(); old = frame = null; dirty = true; folk(); for (const d of f) if (d) d(); }
    function grow(d) {
      if (work.length) { work.shift()(); return; }
      const g = growT[0]; if (!g) return; g.a += d; if (!A.lean() || (g.f = (g.f || 0) + 1) % 4 === 0) dirty = true; const up = F11(0), down = F11(0), rise = Math.max(0.01, g.d - g.w * Math.max(...g.at) - g.s * 0.6 - g.e); let more = false;
      g.z.forEach((z, i) => { const u = g.a - g.w * g.at[i], v = clamp((u - g.s * 0.6) / rise, 0, 1); old.gr[z] = 1 - smooth(0, g.s, u); U.gr.value[z] = v; up[z] = clamp(u / (g.s * 1.5), 0, 1); down[z] = clamp((u - g.s * 0.6 - rise * 0.86) / (rise * 0.14 + g.e), 0, 1); if (v < 1 || down[z] < 1) more = true; });
      if (frame) frame.set(up, down); if (!more) settle();
    }
    if (o.land) { const g = S.tint[feel][14]; o.land.tone([0.39 * g[0] * 1.1, 0.53 * g[1] * 1.1, 0.10 * g[2] * 1.1]); }
    city = {
      group, rt, get T() { return T; }, get stats() { return { tris: town3.geometry.index.count / 3, cards: cards.geometry.instanceCount }; }, H: (x, z) => T.H(x, z), U, road: null,
      /** 太阳那一遍；城没变就什么也不做。 */
      shade(r) { if (!dirty) return; dirty = false; const old = r.getRenderTarget(), ac = r.autoClear; r.autoClear = true; r.setRenderTarget(rt); r.render(cs, sc); r.setRenderTarget(old); r.autoClear = ac; U.shOn.value = 1; },
      update(t, d) { if (growT.length) grow(d); if (people) people.update(t, d); },
      hover(h) { for (let i = 0; i < 10; i++) U.hv.value[i] = h[i]; },
      /** 几处建筑一起长到新的一级；at 给每处的先后（0–1），像一阵风从城心吹开。 */
      regrow(lv, zs, sec, done, at) {
        if (growT.length) settle(); lvs = Object.assign({}, lvs, lv); if (!zs.length) { build(); if (done) done(); return; }
        const z = zs.map(k => Z[k]), d = sec || 2, n = {}, s = Math.min(0.5, d * 0.14); growT.push({ a: 0, d, z, done, at: at || z.map(() => 0), w: at ? d * 0.42 : 0, s, e: Math.min(0.35, d * 0.1) });
        work.push(() => { n.t = lay(); }, () => { n.m = n.t.g.mesh(); }, () => { n.s = groundMesh(n.t.HM); }, () => { n.g = groundMap(n.t); }, () => { old = ghost(); for (const k of z) { old.gr[k] = 1; U.gr.value[k] = 0; } stand(n.t, n.m, n.s, n.g); frame = scaffold(z); if (frame) frame.set(F11(0), F11(0)); });
      },
      get growing() { return growT.length > 0; },
      get levels() { return lvs; }, top: k => T.tops[k],
      ray(p, v) { let best = 1e9, hit = null; for (const [z, x, y, zz, c, s, w, d, h] of T.hits) { const ox = p.x - x, oz = p.z - zz, a = [ox * c - oz * s, p.y - y, ox * s + oz * c], b = [v.x * c - v.z * s, v.y, v.x * s + v.z * c], lo = [-w, -0.02, -d], hi = [w, h, d]; let t0 = 0, t1 = best; for (let i = 0; i < 3 && t0 <= t1; i++) { if (Math.abs(b[i]) < 1e-7) { if (a[i] < lo[i] || a[i] > hi[i]) t0 = 1e9; continue; } let q = (lo[i] - a[i]) / b[i], r = (hi[i] - a[i]) / b[i]; if (q > r) { const e = q; q = r; r = e; } t0 = Math.max(t0, q); t1 = Math.min(t1, r); } if (t0 <= t1 && t0 < best) { best = t0; hit = z; } }
        // 山挡着的不算
        if (hit !== null) for (let t = 0.1; t < best - 0.05; t += 0.04) if (p.y + v.y * t < T.H(p.x + v.x * t, p.z + v.z * t) - 0.01) return null; return hit === null ? null : KEY[hit]; },
      get people() { return people; }, folk: null,
      dispose() { gen++; growT = []; work.length = 0; if (old) old.drop(); if (frame) frame.drop(); old = frame = null; toolM.dispose(); for (const m of [town3, cards, soil]) { m.geometry.dispose(); m.material.dispose(); } cm.forEach(m => m.dispose()); rt.dispose(); rt.depthTexture.dispose(); if (U.tG.value) U.tG.value.dispose(); if (people) people.dispose(); },
    };
    build(); return city;
  }

  // ---------------------------------------------------------------- 看城的镜头 --
  /** 目标点、绕、俯、远近；view 慢慢跟上 goal。 */
  function rig() {
    const D0 = A.CH / sT, HOME = { x: 0, y: 0, z: -cT * D0, yaw: 0, pit: A.TL, d: D0 }, OPEN = { x: 0.42, y: 0.10, z: -2.85, yaw: 0.42, pit: 0.52, d: 3.9 };
    const g = Object.assign({}, OPEN), v = Object.assign({}, HOME); let rate = 5;
    const fit = H => { const [f, n] = back(g.x, g.z); g.x = clamp(g.x, -2.2, 3.2); g.z = clamp(g.z, -6.4, -0.7); g.pit = clamp(g.pit, 0.04, 1.35); g.d = clamp(g.d, 0.42, 7.2); g.y = (H ? H(g.x, g.z) : 0) + 0.05 + 0.04 * clamp(g.d, 0, 2); };
    return {
      HOME, OPEN, goal: g, view: v, fit,
      orbit(dx, dy, H) { g.yaw -= dx * 3.4; g.pit += dy * 2.0; rate = 14; fit(H); },
      pan(dx, dy, H) { const k = g.d * 0.95, c = Math.cos(g.yaw), s = Math.sin(g.yaw), a = -dx * k * 1.5, b = -dy * k / Math.max(0.35, Math.sin(g.pit)); g.x += a * c + b * s; g.z += -a * s + b * c; rate = 16; fit(H); },
      /** 朝指针下那一点放缩 */
      zoom(f, p, H) { const d = clamp(g.d * f, 0.42, 7.2), k = 1 - d / g.d; if (p && k > 0) { g.x += (p.x - g.x) * k; g.z += (p.z - g.z) * k; } g.d = d; if (k > 0) g.pit = mix(g.pit, clamp(0.16 + 0.12 * d, 0.16, g.pit), k * 0.5); rate = 7; fit(H); },
      go(o, r, H) { Object.assign(g, o); if (o.yaw !== undefined) while (g.yaw - v.yaw > PI) g.yaw -= 2 * PI; while (v.yaw - g.yaw > PI) g.yaw += 2 * PI; rate = r || 3; const y = g.y; fit(H); if (o.y !== undefined) g.y = y; },
      /** 转了几圈的零头去掉，回画时才走最近的一边 */
      unwind() { const n = Math.round(v.yaw / (2 * PI)) * 2 * PI; v.yaw -= n; g.yaw -= n; },
      start() { Object.assign(v, HOME); Object.assign(g, OPEN); rate = 2.2; },
      step(d) { const e = 1 - Math.exp(-d * rate); for (const k in g) v[k] = k === 'd' ? v.d * Math.pow(g.d / v.d, e) : v[k] + (g[k] - v[k]) * e; },
    };
  }
  SG.City3D = { make, rig, stuff, STYLE, BASE, edge, EDGE, HILL, W, Q, back, near, within, kit: { turret, gate, palace, academy, shop, house, belfry, barracks, drill, lion }, FL, DP, YAW, GATE, SUN };
})();
