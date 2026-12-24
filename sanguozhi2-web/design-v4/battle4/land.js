'use strict';
/* ==========================================================================
   Battle, third version (copied from battle3/proto/land.js, with more open ground before the city) - the ground the battle stands on: heights, grass and rock, river and bridges, trees, landmarks, sky; for a siege also the city.
   The map is the one of the rules (core.js, 22 x 16 or 26 x 16 tiles), one tile = 1 unit. World x = column - (W-1)/2, z = row - (H-1)/2.
     const L = await BP.land(S, { set, season })   L.group · L.h(x, z) height · L.wx(col) L.wz(row) · L.tread(x, z, k) · L.update(S, dt) · L.dispose()
   ========================================================================== */
(function () {
  const BP = window.BP, { clamp, mix, ease, sm } = BP, PI = Math.PI, T = { Plain: 0, Forest: 1, Hill: 2, Mountain: 3, River: 4, Wall: 5, Gate: 6, Castle: 7, Water: 8, House: 9 };
  const MX = 17, MZ = 13, ST = 0.4, SP = 6;                    // land around the field, mesh step, picture points a tile
  const HEAD = `
uniform sampler2D tH; uniform vec4 hB;                     // height picture and where it lies
float high( vec2 p ) { return texture2D( tH, ( p - hB.xy ) * hB.zw ).r; }
`;
  BP.HEAD = HEAD;
  const PAPER = 'vec3 paper( vec2 fc ) { return vec3( 0.955, 0.918, 0.832 ) * ( 0.975 + 0.05 * texture2D( tN, fc / 47.0 ).b * texture2D( tN, fc / 113.0 ).g ) * ( 0.965 + 0.06 * texture2D( tN, fc / 900.0 ).r ); }';
  BP.PAPER = PAPER;

  const GV = 'attribute vec2 sp; varying vec2 vS; varying vec3 vW, vN; void main() { vS = sp; vW = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }';
  const GF = PAPER + `
varying vec2 vS; varying vec3 vW, vN; uniform sampler2D g0, g1, g2, g3, tS, tT; uniform vec4 tB; uniform vec3 tone, dry; uniform float snow, near;
void main() {
  vec2 p = vW.xz; vec4 a = texture2D( tN, p * 0.041 ), b = texture2D( tN, p * 0.27 ); vec4 m = texture2D( tS, vS + ( b.rg - 0.5 ) * 0.012 );
  float w = ( b.r - 0.5 ) * 0.5 + ( a.g - 0.5 ) * 0.4; m = smoothstep( vec4( 0.32 ), vec4( 0.66 ), m + w * smoothstep( 0.02, 0.2, m ) );
  vec3 g = mix( texture2D( g0, p * 0.36 ).rgb, texture2D( g0, p.yx * 0.105 + 0.3 ).rgb, 0.36 ); g = mix( vec3( dot( g, vec3( 0.33, 0.55, 0.12 ) ) ), g, 0.70 ) * tone * mix( vec3( 0.80, 0.86, 0.78 ), vec3( 1.18, 1.08, 0.92 ), a.b );
  vec3 d = texture2D( g1, p * 0.33 ).rgb * dry * mix( 0.90, 1.08, a.r ), f = texture2D( g2, p * 0.34 ).rgb * 1.05, r = texture2D( g3, p * 0.30 ).rgb;
  float tr = texture2D( tT, ( p - tB.xy ) * tB.zw ).r; tr = smoothstep( 0.16, 0.80, tr + ( b.g - 0.5 ) * 0.4 );
  vec3 n = normalize( vN ); float steep = smoothstep( 0.80, 0.62, n.y + ( b.b - 0.5 ) * 0.14 );
  vec3 k = mix( g, f, m.r * 0.85 ); k = mix( k, d, max( m.b, tr * 0.80 ) ); k = mix( k, r, max( m.g, steep ) ); k = mix( k, d * vec3( 0.52, 0.46, 0.38 ), m.a * 0.8 ); k = mix( k, d * 0.62, tr * tr * 0.35 );
  if ( snow > 0.0 ) k = mix( k, vec3( 0.75, 0.79, 0.87 ), snow * smoothstep( 0.28, 0.62, a.r * 0.6 + b.b * 0.5 + n.y * 0.2 - tr * 0.35 - m.a * 0.3 ) );
  float sh = 1.0 - 0.17 * smoothstep( 0.50, 0.72, texture2D( tN, p * 0.017 + vec2( uT * 0.0045, uT * 0.002 ) ).g );      // shadows of clouds
  vec3 c = lite( k, n, 1.0, sh ) * 0.90;
  if ( uPm > 0.001 ) {                                       // the same land as a watercolour: paper shows through, pigment gathers at the edges, hills in brush strokes
    vec2 fc = gl_FragCoord.xy; vec3 pa = paper( fc ); float l = dot( k, vec3( 0.32, 0.55, 0.13 ) ), pool = smoothstep( 0.18, 0.80, texture2D( tN, p * 0.083 ).r * 0.65 + b.r * 0.35 );
    vec3 pig = k / max( l, 0.05 ); pig = mix( vec3( 1.0 ), pig, 0.80 ); vec3 q = pa * mix( vec3( 1.0 ), pig * ( 0.50 + 0.52 * l ), 0.62 + 0.34 * pool );
    vec4 e = texture2D( tS, vS + ( b.rg - 0.5 ) * 0.03 ); float edge = 0.0; for ( int i = 0; i < 1; i ++ ) edge += smoothstep( 0.10, 0.0, abs( e.r - 0.42 ) ) * 0.55 + smoothstep( 0.10, 0.0, abs( e.a - 0.45 ) ) * 0.8 + smoothstep( 0.09, 0.0, abs( e.b - 0.45 ) ) * 0.30;
    q *= 1.0 - 0.26 * edge * smoothstep( 0.25, 0.65, b.b ); float st = smoothstep( 0.985, 0.72, n.y ) * smoothstep( 0.30, 0.62, texture2D( tN, vec2( p.x * 0.9 + p.y * 0.25, p.y * 0.22 + vW.y * 0.8 ) ).b + 0.25 * ( dot( n, uSun ) < 0.55 ? 1.0 : 0.0 ) ); q = mix( q, vec3( 0.23, 0.20, 0.165 ), st * 0.62 );
    q = mix( q, q * vec3( 0.93, 0.80, 0.62 ), tr * 0.5 ); vec2 z = abs( p - uPap.xy ) - uPap.zw; float far = max( z.x, z.y ) + ( a.r - 0.5 ) * 4.4 + ( b.g - 0.5 ) * 1.5; q = mix( q, pa, smoothstep( -0.4, 2.6, far ) ); c = mix( c, q, uPm );
  }
  gl_FragColor = vec4( haze( c, vW ), 1.0 );
}`;
  const WV = 'varying vec3 vW; void main() { vW = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }', WF = HEAD + PAPER + `
varying vec3 vW; uniform vec3 deep; void main() {
  vec2 p = vW.xz; float d = vW.y - high( p ); if ( d < -0.02 ) discard; vec4 a = texture2D( tN, p * vec2( 0.34, 0.12 ) + vec2( 0.01, - uT * 0.050 ) ), b = texture2D( tN, p * vec2( 0.62, 0.30 ) + vec2( - uT * 0.012, - uT * 0.085 ) ); vec3 v = normalize( cameraPosition - vW );
  vec3 n = normalize( vec3( ( a.r + b.g - 1.0 ) * 0.34, 1.0, ( a.b + b.r - 1.0 ) * 0.34 ) ); float f = pow( 1.0 - max( dot( n, v ), 0.0 ), 3.0 ), dp = smoothstep( 0.0, 0.34, d );
  vec3 c = mix( deep * 1.9, deep, dp ); c = mix( c, vec3( 0.72, 0.84, 0.92 ), 0.16 + 0.62 * f ); c += vec3( 1.0, 0.95, 0.82 ) * pow( max( dot( n, normalize( v + uSun ) ), 0.0 ), 90.0 ) * 0.8; float foam = smoothstep( 0.13, 0.0, d + ( b.r - 0.5 ) * 0.16 ) + smoothstep( 0.74, 0.84, a.g * 0.6 + b.b * 0.45 ) * 0.30; c = mix( c, vec3( 0.94, 0.97, 0.98 ), clamp( foam, 0.0, 1.0 ) * 0.75 );
  if ( uPm > 0.001 ) { vec3 q = paper( gl_FragCoord.xy ) * mix( vec3( 0.80, 0.90, 0.92 ), vec3( 0.42, 0.62, 0.70 ), dp * ( 0.5 + 0.5 * a.r ) ); float l = smoothstep( 0.030, 0.0, abs( fract( p.x * 0.9 + sin( p.y * 0.8 + uT * 0.35 ) * 0.22 + a.r * 0.4 ) - 0.5 ) ) * smoothstep( 0.42, 0.66, b.g ); q = mix( q, vec3( 0.22, 0.33, 0.38 ), l * 0.5 ); vec2 z = abs( p - uPap.xy ) - uPap.zw; q = mix( q, paper( gl_FragCoord.xy ), smoothstep( -0.4, 2.6, max( z.x, z.y ) + ( texture2D( tN, p * 0.041 ).r - 0.5 ) * 4.4 ) ); c = mix( c, q, uPm ); }
  float al = smoothstep( -0.02, 0.05, d ) * mix( 0.52, 1.0, smoothstep( 0.10, 0.28, d ) ); gl_FragColor = vec4( haze( c, vW ) * al, al );
}`;
  const SV = 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4( mat3( viewMatrix ) ) * vec4( position * 50.0, 1.0 ); gl_Position = p.xyww; }', SF = PAPER + `
varying vec3 vD; uniform vec3 top; void main() { vec3 d = normalize( vD ); float h = max( d.y, 0.0 ); vec2 q = d.xz / ( h + 0.16 ); float n = texture2D( tN, q * 0.045 + uT * 0.0008 ).r * 0.62 + texture2D( tN, q * 0.15 - uT * 0.0012 ).g * 0.30 + texture2D( tN, q * 0.42 ).b * 0.10, cl = smoothstep( 0.50, 0.80, n ) * smoothstep( 0.0, 0.10, h );
  vec3 c = mix( uFog, top, pow( smoothstep( 0.0, 0.75, h ), 0.62 ) ); vec3 w = mix( vec3( 0.86, 0.88, 0.92 ), vec3( 1.03, 1.0, 0.95 ), smoothstep( 0.55, 0.95, n + d.x * 0.1 ) ); c = mix( c, w, cl * 0.85 ); c = mix( c, paper( gl_FragCoord.xy ), uPm ); gl_FragColor = vec4( c * ( 1.0 - uDim * 0.72 ), 1.0 ); }`;
  // standing cards: trees, rocks, landmarks. They turn round their upright axis only
  const CV = `
attribute vec4 at, op; uniform vec4 bx[8]; uniform vec4 uUn[14]; uniform float asp, sway, sunS; varying vec2 vU, vQ; varying vec3 vW; varying float vK, vF;
void main() { int k = int( op.x + 0.5 ); vec4 b = bx[ k ]; float w = at.w, h = w * ( b.w - b.y ) / ( b.z - b.x ) * asp; vec2 q = position.xy; vec3 R = normalize( vec3( viewMatrix[0][0], 0.0, viewMatrix[2][0] ) ), Fw = normalize( vec3( - viewMatrix[0][2], 0.0, - viewMatrix[2][2] ) + vec3( 1e-4, 0.0, 0.0 ) ); float dn = clamp( viewMatrix[1][2], 0.0, 1.0 );
  if ( sunS > 0.5 ) { R = normalize( vec3( uSun.z, 0.0, - uSun.x ) ); vW = at.xyz + R * q.x * w * 0.92 + vec3( - uSun.x / uSun.y, 0.0, - uSun.z / uSun.y ) * q.y * h * 0.62; vW.y = at.y + 0.035; }
  else vW = at.xyz + R * ( q.x * w + sway * op.z * sin( uT * 1.3 + at.x * 2.1 + at.z ) * 0.03 * q.y * h ) + vec3( 0.0, q.y * h * ( 1.0 - dn * dn * 0.25 ), 0.0 ) + Fw * q.y * h * dn * 0.42;
  float u = op.y > 0.5 ? 0.5 - q.x : 0.5 + q.x; vU = vec2( mix( b.x, b.z, u ), mix( b.w, b.y, q.y ) ); vU = vec2( ( float( k % 4 ) + vU.x ) * 0.25, ( float( k / 4 ) + vU.y ) * 0.5 ); vQ = q; vK = op.w; vF = 1.0; for ( int i = 0; i < 14; i++ ) { vec2 z = at.xz - uUn[i].xy + Fw.xz * 0.55; vF = min( vF, mix( 1.0, 0.26 + 0.74 * smoothstep( 0.8, 1.9, length( z ) - w * 0.22 ), uUn[i].z ) ); } gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 ); }`, CF = PAPER + `
varying vec2 vU, vQ; varying vec3 vW; varying float vK, vF; uniform sampler2D tA; uniform vec3 leaf; uniform float snow;
void main() { vec4 t = texture2D( tA, vU ); float a = clamp( ( t.a - 0.45 ) / max( fwidth( t.a ), 0.02 ) + 0.5, 0.0, 1.0 ); if ( a < 0.1 ) discard; float l = dot( t.rgb, vec3( 0.33, 0.55, 0.12 ) ), g = smoothstep( 0.0, 0.10, t.g - t.r * 0.90 );
  vec3 c = mix( t.rgb, t.rgb * leaf, g ) * vK; if ( snow > 0.0 ) c = mix( c, vec3( 0.80, 0.85, 0.93 ) * ( 0.55 + 0.6 * l ), snow * smoothstep( 0.15, 0.7, vQ.y + l * 0.4 - 0.1 ) * 0.8 ); c *= mix( 0.80, 1.06, smoothstep( 0.0, 0.5, vQ.y ) ) * vec3( 1.06, 1.02, 0.96 ); c = wash( c, gl_FragCoord.xy, 0.8 );
  if ( uPm > 0.0 ) { vec2 z = abs( vW.xz - uPap.xy ) - uPap.zw; c = mix( c, paper( gl_FragCoord.xy ), uPm * smoothstep( 0.6, 3.6, max( z.x, z.y ) ) ); }
  gl_FragColor = vec4( haze( c, vW ), a * vF ); }`, CS = 'varying vec2 vU, vQ; varying vec3 vW; varying float vK, vF; uniform sampler2D tA; void main() { if ( texture2D( tA, vU ).a < 0.5 ) discard; gl_FragColor = vec4( 0.0, 0.0, 0.02, 0.24 * ( 1.0 - uPm * 0.6 ) ); }';
  BP.cards = (list, sheet, o) => {                              // list of [x, y, z, width, kind, flip, sway, shade]
    o = o || {}; const S = BP.sheets[sheet], g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('at', new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap(c => [c[0], c[1], c[2], c[3]])), 4)); g.setAttribute('op', new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap(c => [c[4], c[5] || 0, c[6] === undefined ? 1 : c[6], c[7] || 1])), 4)); g.instanceCount = list.length;
    const u = { bx: { value: S.box.map(b => new THREE.Vector4(...b)) }, asp: { value: S.ch / S.cw }, tA: { value: BP.tex(S.tex) }, leaf: { value: o.leaf || new THREE.Color(1, 1, 1) }, snow: { value: o.snow || 0 }, sway: { value: o.sway === undefined ? 1 : o.sway }, sunS: { value: 0 } }, grp = new THREE.Group();
    const m = new THREE.Mesh(g, BP.mat(CV, CF, u, { side: THREE.DoubleSide, blending: THREE.NormalBlending })), s = new THREE.Mesh(g, BP.mat(CV, CS, Object.assign({}, u, { sunS: { value: 1 } }), { side: THREE.DoubleSide, blending: THREE.NormalBlending, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }));
    m.renderOrder = 14; s.renderOrder = 4; for (const x of [m, s]) { x.frustumCulled = false; x.matrixAutoUpdate = false; grp.add(x); } if (o.noShadow) grp.remove(s); grp.dispose = () => { g.dispose(); m.material.dispose(); s.material.dispose(); }; return grp;
  };

  const SEASON = [                                             // spring, summer, autumn, winter: grass, dry earth, leaves, trees that grow
    { tone: [0.90, 1.00, 0.92], dry: [0.98, 0.94, 0.88], leaf: [0.98, 1.0, 0.92], tree: [0, 1, 2, 4, 0, 6] }, { tone: [0.84, 0.93, 0.82], dry: [1.04, 0.97, 0.86], leaf: [0.92, 0.98, 0.84], tree: [0, 1, 2, 3, 1, 6] },
    { tone: [1.14, 0.96, 0.70], dry: [1.04, 0.92, 0.78], leaf: [1.30, 1.02, 0.62], tree: [5, 0, 5, 3, 1, 6] }, { tone: [0.98, 0.98, 0.96], dry: [0.94, 0.94, 0.96], leaf: [0.86, 0.92, 0.94], tree: [3, 1, 3, 2, 3, 6], snow: 0.85 }];

  BP.land = async (S, o) => {
    o = o || {}; const W = S.W, H = S.H, cx = (W - 1) / 2, cz = (H - 1) / 2, siege = S.kind === 'siege', WX = 12, R = BP.rng(S.seed * 31 + 5), se = SEASON[o.season || 0], group = new THREE.Group(), kill = [];
    const wx = c => c - cx, wz = r => r - cz, map = S.map, at = (c, r) => map[clamp(r, 0, H - 1) * W + clamp(c, 0, W - 1)];
    // ---- what lies where, also outside the field
    const far = (c, r) => { const v = Math.sin(c * 0.37 + S.seed) + Math.sin(r * 0.43 + c * 0.21 + S.seed * 2) + Math.sin((c + r) * 0.17); return c < 0 && c > -11 && r > -4 && r < H + 3 ? T.Plain : v > 0.9 ? T.Forest : v < -1.5 ? T.Hill : T.Plain; };
    const kindAt = (c, r) => { if (c >= 0 && r >= 0 && c < W && r < H) return map[r * W + c]; if (c >= 0 && c < W) { const e = at(c, r < 0 ? 0 : H - 1); if (e === T.River) return T.River; const e2 = at(c, r < 0 ? 1 : H - 2); if (e2 === T.River) return T.River; } return far(c, r); };
    const plan = o.plan || null, isWet = (c, r) => { if (plan) { const q = plan.at(c, r) || plan.at(c, clamp(r, 0, H - 1)); return q === '~' ? 1 : q === '=' ? 2 : q === 'o' ? 3 : 0; } const t = kindAt(c, r); if (t === T.River || t === T.Water) return 1; if (c > 0 && c < W - 1 && r >= 0 && r < H && t !== T.River) { const up = kindAt(c, r - 1) === T.River || kindAt(c - 1, r - 1) === T.River && kindAt(c, r + 1) === T.River, dn = kindAt(c, r + 1) === T.River || kindAt(c, r - 1) === T.River && (kindAt(c - 1, r + 1) === T.River || kindAt(c + 1, r + 1) === T.River); if (up && dn) return 2; } return 0; };
    const bridges = []; for (let r = 0; r < H; r++) { const q = []; for (let c = 1; c < W - 1; c++) if (isWet(c, r) === 2) q.push(c); if (q.length) bridges.push([(q[0] + q[q.length - 1]) / 2, r]); }
    const HT = [0, 0.04, 0.72, 1.55, -0.52, 0, 0, 0.62, -0.5, 0]; const x0 = -cx - MX, z0 = -cz - MZ, wd = W - 1 + 2 * MX, dp = H - 1 + 2 * MZ, nx = Math.round(wd * SP / 2) + 1, nz = Math.round(dp * SP / 2) + 1, sx = wd / (nx - 1), sz = dp / (nz - 1);
    // blurred pictures: height and four kinds of ground
    const raw = Array.from({ length: 5 }, () => new Float32Array(nx * nz)); const nse = (x, z) => Math.sin(x * 0.9 + 1.3 * Math.sin(z * 0.7)) * 0.5 + Math.sin(z * 1.1 + x * 0.6 + S.seed) * 0.5;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + i * sx, z = z0 + j * sz, c = Math.round(x + cx + nse(x, z) * 0.16), r = Math.round(z + cz + nse(z, x) * 0.16), t = kindAt(c, r), w = isWet(c, r), k = j * nx + i, out = Math.max(Math.max(-x - cx - 11, x - cx - 1), Math.max(-z - cz - 4.5, z - cz - 4.5) * 1.1, 0), wet = t === T.River || w;
      let h = w === 3 ? -0.31 : wet ? -0.52 : HT[t]; if (!wet && out > 0) h += Math.pow(Math.max(0, out - 1.5) / 8, 1.5) * (1.7 + 1.5 * Math.sin(x * 0.31 + S.seed) * Math.sin(z * 0.27 + 1.7)); if (siege && c > WX && t !== T.Castle && t !== T.Hill) h = 0; if (siege && t === T.Hill && c >= 21) h = 0.62; if (siege && c > WX - 2 && t !== T.River && (z < -cz - 1 || z > cz + 1)) h = Math.max(0, h * 0.4);
      raw[0][k] = h; raw[1][k] = t === T.Forest ? 1 : 0; raw[2][k] = t === T.Mountain ? 1 : 0; raw[3][k] = siege && c > WX && c < W + 1 && r >= 0 && r < H ? 1 : 0; raw[4][k] = w === 3 ? 0.6 : wet ? 1 : 0;
    }
    const mark = (x, z, rad, v, ch) => { for (let j = Math.max(0, Math.floor((z - rad - z0) / sz)); j <= Math.min(nz - 1, (z + rad - z0) / sz); j++) for (let i = Math.max(0, Math.floor((x - rad - x0) / sx)); i <= Math.min(nx - 1, (x + rad - x0) / sx); i++) { const d = Math.hypot(x0 + i * sx - x, z0 + j * sz - z) / rad; if (d < 1) raw[ch][j * nx + i] = Math.max(raw[ch][j * nx + i], v * (1 - d * d * 0.5)); } };
    const path = L => { for (let i = 0; i + 1 < L.length; i++) { const l = Math.hypot(L[i + 1][0] - L[i][0], L[i + 1][1] - L[i][1]), n = Math.ceil(l / 0.3); for (let k = 0; k <= n; k++) mark(mix(L[i][0], L[i + 1][0], k / n) + Math.sin(k * 0.6) * 0.12, mix(L[i][1], L[i + 1][1], k / n), 0.55, 0.85, 3); } };
    for (const p of S.points) mark(wx(p.x), wz(p.y), p.r * 0.85, 0.8, 3);
    if (siege) { path([[-cx - 14, 1.5], [wx(1), wz(8)], [wx(8), wz(8)], [wx(12), wz(8)]]); path([[wx(5), wz(8)], [wx(8), wz(4)]]); path([[wx(5), wz(8)], [wx(8), wz(12)]]); } else { const m = bridges.length ? bridges : [[W >> 1, H >> 1]]; for (const b of m) path([[-cx - 12, 0], [wx(1), wz(8)], [wx(b[0]), wz(b[1])], [wx(W - 2), wz(8)], [cx + 12, 0]]); }
    const blur = (a, n) => { const t = new Float32Array(a.length); for (let q = 0; q < n; q++) { for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; t[k] = (a[k - (i > 0 ? 1 : 0)] + 2 * a[k] + a[k + (i < nx - 1 ? 1 : 0)]) / 4; } for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; a[k] = (t[k - (j > 0 ? nx : 0)] + 2 * t[k] + t[k + (j < nz - 1 ? nx : 0)]) / 4; } } return a; };
    blur(raw[0], 7); for (let i = 1; i < 5; i++) blur(raw[i], i === 3 ? 3 : 5);
    const HG = raw[0], hAt = (x, z) => { const u = clamp((x - x0) / sx, 0, nx - 1.001), v = clamp((z - z0) / sz, 0, nz - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * nx + i; return mix(mix(HG[k], HG[k + 1], a), mix(HG[k + nx], HG[k + nx + 1], a), b); };
    const decks = bridges.map(([c, r]) => [wx(c), wz(r)]), h = (x, z) => { for (const d of decks) if (Math.abs(x - d[0]) < 1.55 && Math.abs(z - d[1]) < 0.62) return Math.max(hAt(x, z), 0.075 + 0.05 * (1 - Math.pow(x - d[0], 2) / 2.4)); return hAt(x, z); };
    const hd = new Uint16Array(nx * nz); for (let i = 0; i < hd.length; i++) hd[i] = THREE.DataUtils.toHalfFloat(HG[i]); for (const d of decks) for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 + i * sx, z = z0 + j * sz; if (Math.abs(x - d[0]) < 1.6 && Math.abs(z - d[1]) < 0.65) hd[j * nx + i] = THREE.DataUtils.toHalfFloat(h(x, z)); }
    const dt = (d, w, hh, f, t) => { const x = new THREE.DataTexture(d, w, hh, f, t); x.magFilter = x.minFilter = THREE.LinearFilter; x.needsUpdate = true; kill.push(x); return x; };
    const hW = new Uint16Array(nx * nz); for (let i = 0; i < hW.length; i++) hW[i] = THREE.DataUtils.toHalfFloat(HG[i]);
    const tH = dt(hd, nx, nz, THREE.RedFormat, THREE.HalfFloatType), tHw = dt(hW, nx, nz, THREE.RedFormat, THREE.HalfFloatType), hB = new THREE.Vector4(x0 - sx / 2, z0 - sz / 2, 1 / (nx * sx), 1 / (nz * sz)); const sd = new Uint8Array(nx * nz * 4); for (let i = 0; i < nx * nz; i++) for (let c = 0; c < 4; c++) sd[i * 4 + c] = clamp(raw[c + 1][i], 0, 1) * 255; const tS = dt(sd, nx, nz, THREE.RGBAFormat, THREE.UnsignedByteType);
    // trodden ground: a small picture that the soldiers draw themselves
    const TP = 8, tw = W * TP, th = H * TP, td = new Uint8Array(tw * th), tT = dt(td, tw, th, THREE.RedFormat, THREE.UnsignedByteType); let dirty = false; const tread = (x, z, k) => { const i = ((x + cx + 0.5) * TP) | 0, j = ((z + cz + 0.5) * TP) | 0; if (i < 1 || j < 1 || i >= tw - 1 || j >= th - 1) return; for (const [a, b, q] of [[0, 0, 1], [1, 0, 0.6], [-1, 0, 0.6], [0, 1, 0.6], [0, -1, 0.6]]) { const p = (j + b) * tw + i + a; td[p] = Math.min(255, td[p] + k * q); } dirty = true; };
    // ---- the mesh
    { const gx = Math.round(wd / ST), gz = Math.round(dp / ST), P = [], N = [], U = [], I = [], e = 0.22; for (let j = 0; j <= gz; j++) for (let i = 0; i <= gx; i++) { const x = x0 + wd * i / gx, z = z0 + dp * j / gz, y = hAt(x, z), dx = hAt(x + e, z) - hAt(x - e, z), dz = hAt(x, z + e) - hAt(x, z - e), l = Math.hypot(dx, dz, 2 * e); P.push(x, y, z); N.push(-dx / l, 2 * e / l, -dz / l); U.push((x - hB.x) * hB.z, (z - hB.y) * hB.w); }
      for (let j = 0; j < gz; j++) for (let i = 0; i < gx; i++) { const a = j * (gx + 1) + i, b = a + gx + 1; I.push(a, b, a + 1, a + 1, b, b + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('sp', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); kill.push(g);
      const u = { tS: { value: tS }, tT: { value: tT }, tB: { value: new THREE.Vector4(-cx - 0.5, -cz - 0.5, 1 / W, 1 / H) }, tone: { value: new THREE.Color(...se.tone) }, dry: { value: new THREE.Color(...se.dry) }, snow: { value: se.snow || 0 }, near: { value: 1 } }; BP.ground.forEach((d, i) => { u['g' + i] = { value: BP.tex(d, { repeat: 1 }) }; });
      const m = new THREE.Mesh(g, BP.mat(GV, GF, u)); m.renderOrder = 0; m.frustumCulled = false; group.add(m); }
    if (bridges.length || map.indexOf(T.River) >= 0) { const g = new THREE.PlaneGeometry(wd, dp, 1, 1); g.rotateX(-PI / 2); g.translate(x0 + wd / 2, -0.17, z0 + dp / 2); kill.push(g); const m = new THREE.Mesh(g, BP.mat(WV, WF, { tH: { value: tHw }, hB: { value: hB }, deep: { value: new THREE.Color(0.10, 0.30, 0.36) } }, BP.BLEND)); m.renderOrder = 1; m.frustumCulled = false; group.add(m); }
    { const g = new THREE.SphereGeometry(1, 24, 12); kill.push(g); const m = new THREE.Mesh(g, BP.mat(SV, SF, { top: { value: new THREE.Color(0.36, 0.60, 0.84) } }, { side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth })); m.renderOrder = 20; m.frustumCulled = false; group.add(m); }
    // ---- bridges of planks
    if (decks.length) { const P = [], C = [], I = [], box = (x, y, z, w, hh, d, t) => { const o2 = P.length / 3; for (const [a, b, c] of [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, -1, -1], [-1, -1, -1]]) { P.push(x + a * w / 2, y + b * hh / 2, z + c * d / 2); const s = b > 0 ? 1 : 0.5; C.push(t[0] * s, t[1] * s, t[2] * s); } for (const f of [[0, 1, 2, 3], [4, 5, 1, 0], [5, 6, 2, 1], [6, 7, 3, 2], [7, 4, 0, 3]]) I.push(o2 + f[0], o2 + f[1], o2 + f[2], o2 + f[0], o2 + f[2], o2 + f[3]); };
      for (const d of decks) { for (let i = 0; i < 13; i++) { const x = d[0] - 1.5 + i * 0.25, t = 0.52 + 0.12 * ((i * 7) % 5) / 5; box(x, h(x, d[1]) - 0.05, d[1], 0.225, 0.07, 1.22, [t * 1.15, t * 0.84, t * 0.56]); } for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) { const x = d[0] - 1.4 + i * 0.93; box(x, 0.10, d[1] + s * 0.62, 0.07, 0.52, 0.07, [0.50, 0.33, 0.21]); } box(d[0], 0.30, d[1] + s * 0.62, 2.9, 0.055, 0.055, [0.60, 0.40, 0.25]); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('col', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); kill.push(g); const m = new THREE.Mesh(g, BP.mat('attribute vec3 col; varying vec3 vC, vW; void main() { vC = col; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }', 'varying vec3 vC, vW; void main() { float n = texture2D( tN, vec2( vW.z * 0.9, vW.x * 5.0 ) ).b; vec3 c = vC * ( 0.80 + 0.42 * n ) * vec3( 1.25, 1.15, 0.98 ); gl_FragColor = vec4( haze( wash( c, gl_FragCoord.xy, 0.8 ), vW ), 1.0 ); }')); m.renderOrder = 2; m.frustumCulled = false; group.add(m); }
    // ---- trees and rocks
    const trees = [], props = [], leaf = new THREE.Color(...se.leaf), tree = (x, z, w, k, q) => trees.push([x, h(x, z) - 0.03, z, w * (k === 2 ? 0.55 : k === 6 ? 0.75 : 1), k, R() < 0.5 ? 1 : 0, 1, q || 0.92 + R() * 0.16]);
    const clear = (x, z) => S.points.every(p => Math.hypot(wx(p.x) - x, wz(p.y) - z) > p.r + 0.35) && !(siege && x > wx(9.6) && x < wx(27) && Math.abs(z) < cz + 1.6);
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { const t = map[r * W + c], x = wx(c), z = wz(r); if (t === T.Forest) { const n = BP.lean ? 2 : 3; for (let i = 0; i < n; i++) { const a = R() * 2 * PI, d = 0.42 + R() * 0.16, X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d; if (clear(X, Z)) tree(X, Z, 1.05 + R() * 0.45, se.tree[(R() * 5) | 0]); } } else if (t === T.Mountain) { props.push([x + (R() - 0.5) * 0.3, h(x, z) - 0.12, z, 1.5 + R() * 0.7, R() < 0.55 ? 5 : 4, R() < 0.5 ? 1 : 0, 0, 1]); } else if (t === T.Hill && R() < 0.16 && clear(x, z)) tree(x + 0.42, z - 0.4, 0.9 + R() * 0.3, se.tree[3]); else if (t === T.Plain && R() < (siege && c > WX ? 0 : 0.055) && clear(x, z)) tree(x + (R() - 0.5), z + (R() - 0.5), 0.42 + R() * 0.25, 6); else if (t === T.River && R() < 0.35) { const s = R() < 0.5 ? -1 : 1; if (kindAt(c + s, r) !== T.River && isWet(c, r) === 1) tree(x + s * 0.55, z + (R() - 0.5) * 0.8, 0.4 + R() * 0.3, 7); } }
    const nOut = BP.lean ? 150 : 330; for (let i = 0; i < nOut; i++) { const x = x0 + 1 + R() * (wd - 2), z = z0 + 1 + R() * (dp - 2); if (x > -cx - 0.7 && x < cx + 0.7 && z > -cz - 0.7 && z < cz + 0.7) continue; const c = Math.round(x + cx), r = Math.round(z + cz); if (isWet(c, r) || isWet(c + 1, r) || isWet(c - 1, r)) continue; if (siege && x > wx(9) && Math.abs(z) < cz + 2.2 && x < cx + 3) continue; if (x < 0 && x > -cx - 10.5 && Math.abs(z) < cz + 5 && R() < 0.90) continue; if (Math.abs(z) < 1.4 && x < 0) continue; if (z > cz && Math.abs(x) < cx + 10 && R() < 0.72) continue; if (R() < 0.10) props.push([x, h(x, z) - 0.1, z, 1.2 + R() * 1.8, R() < 0.5 ? 5 : 4, R() < 0.5 ? 1 : 0, 0, 1]); else tree(x, z, 1.1 + R() * 0.9, se.tree[(R() * 6) | 0]); }
    // ---- landmarks: what stands at a place, and the two camps
    const LOOK = { drum: [0, 1.75], hill: [1, 1.65], depot: [2, 1.55], granary: [2, 1.7] }; for (const p of S.points) { const q = LOOK[p.k]; if (q && !(siege && p.k === 'drum')) { const x = wx(p.x), z = wz(p.y) - 0.95; props.push([x, h(x, z) - 0.05, z, q[1], q[0], 0, 0, 1]); } }
    const camp = (x, z, s) => { for (const [a, b, w, k] of [[0, 0, 1.9, 3], [-1.7, 1.9, 1.5, 3], [-1.5, -2.0, 1.6, 3], [0.7, 2.9, 1.1, 6], [0.7, -2.9, 1.1, 6], [-0.4, 3.9, 1.3, 7]]) { const X = x + a * s, Z = z + b; props.push([X, h(X, Z) - 0.04, Z, w, k, s < 0 ? 1 : 0, 0, 1]); } }; camp(-cx - 10.2, 0, 1); if (!siege) camp(cx + 1.7, 0, -1);
    const L = { group, h, wx, wz, tH, hB, tread, W, H, cx, cz, S, season: se, props, trees, siege, set: o.set || 'c' };
    if (siege) { L.city = await BP.city(L, o); group.add(L.city.group); }
    const tg = BP.cards(trees, 'trees', { leaf, snow: se.snow }), pg = BP.cards(props, 'props', { sway: 0, snow: se.snow }); group.add(tg, pg); kill.push(tg, pg);
    let last = 0; L.update = (t, dtm) => { if (dirty && t - last > 0.35) { last = t; dirty = false; tT.needsUpdate = true; } if (L.city) L.city.update(t, dtm); };
    L.dispose = () => { for (const k of kill) k.dispose(); if (L.city) L.city.dispose(); group.traverse(m => { if (m.material) m.material.dispose(); }); };
    BP.U.uPap.value.set(0, 0, cx + 0.4, cz + 0.2); return L;
  };
})();
