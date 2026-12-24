'use strict';
/* ==========================================================================
   Battle, third version - draws all people and horses: one draw call a kind, every figure with its own pose.
     const C = RT.crowd(max)          the shared pose picture (one row a figure) and materials
     C.kind(key, geo, low)            a sort of figure, near and far version
     C.begin(); C.add(kind, row, x, y, z, yaw, scale, pal, o); C.end(cam)      once a frame
   ========================================================================== */
(function () {
  const RT = window.RT, NB = 26, W = NB * 3;
  const SKIN = `
precision highp sampler2DArray; uniform sampler2D tB; attribute vec3 bone; attribute vec4 mat; attribute vec4 iA, iB, iC; uniform sampler2D tP; uniform float tm;
vec3 pp, pn; void skin() { int row = int( iB.z + 0.5 ), a = int( bone.x + 0.5 ) * 3, b = int( bone.y + 0.5 ) * 3; float w = bone.z; vec4 p = vec4( position, 1.0 ); vec4 r0 = texelFetch( tB, ivec2( a, row ), 0 ), r1 = texelFetch( tB, ivec2( a + 1, row ), 0 ), r2 = texelFetch( tB, ivec2( a + 2, row ), 0 );
  pp = vec3( dot( r0, p ), dot( r1, p ), dot( r2, p ) ); pn = vec3( dot( r0.xyz, normal ), dot( r1.xyz, normal ), dot( r2.xyz, normal ) );
  if ( w > 0.001 ) { r0 = texelFetch( tB, ivec2( b, row ), 0 ); r1 = texelFetch( tB, ivec2( b + 1, row ), 0 ); r2 = texelFetch( tB, ivec2( b + 2, row ), 0 ); pp = mix( pp, vec3( dot( r0, p ), dot( r1, p ), dot( r2, p ) ), w ); pn = mix( pn, vec3( dot( r0.xyz, normal ), dot( r1.xyz, normal ), dot( r2.xyz, normal ) ), w ); }
  float fl = fract( bone.x ) * 2.2; if ( fl > 0.01 ) { float h1 = position.x * 9.0 + position.y * 7.0 - position.z * 6.0 + iA.x * 2.0 + tm * 5.2, h2 = position.x * 5.0 - position.y * 12.0 + tm * 3.7 + iA.z; pp += pn * ( sin( h1 ) * 0.034 + sin( h2 ) * 0.020 ) * fl; vec3 dy = vec3( r0.y, r1.y, r2.y ), dx = vec3( r0.x, r1.x, r2.x ); pn = normalize( pn - ( dy * ( cos( h1 ) * 0.24 - cos( h2 ) * 0.24 ) + dx * ( cos( h1 ) * 0.30 + cos( h2 ) * 0.10 ) ) * fl * 1.5 ); }
  float s = iB.x, c = iB.y; pp = vec3( pp.x * c + pp.z * s, pp.y, pp.z * c - pp.x * s ) * iA.w + iA.xyz; pn = vec3( pn.x * c + pn.z * s, pn.y, pn.z * c - pn.x * s ); }
`;
  const VS = SKIN + `
varying vec3 vN, vW; varying vec2 vU; varying vec4 vM; varying vec3 vC, vT; varying vec2 vF; varying float vH; flat varying float vI; flat varying vec4 vE;
void main() { skin(); vI = bone.y > 99.0 ? bone.y - 100.0 : -1.0; float e = floor( iC.w + 0.5 ); vE = vec4( mod( e, 16.0 ) / 15.0, mod( floor( e / 16.0 ), 16.0 ) / 15.0, mod( floor( e / 256.0 ), 16.0 ) / 7.0 - 1.0, floor( e / 4096.0 ) / 15.0 ); vN = pn; vW = pp; vU = uv; vM = mat; vC = texelFetch( tP, ivec2( int( mat.y + 0.5 ), int( iB.w + 0.5 ) ), 0 ).rgb; vT = texelFetch( tP, ivec2( 3, int( iB.w + 0.5 ) ), 0 ).rgb; vF = iC.xy; vH = position.y; gl_Position = projectionMatrix * viewMatrix * vec4( pp, 1.0 ); }`;
  const FS = `
precision highp sampler2DArray; uniform sampler2DArray tT, tF, tK; uniform vec3 key, sky, gnd, fogC; uniform vec2 fogR; uniform float dim; uniform vec3 sun; varying vec3 vN, vW; varying vec2 vU; varying vec4 vM; varying vec3 vC, vT; varying vec2 vF; varying float vH; flat varying float vI; flat varying vec4 vE; uniform vec4 uF[40];
float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
// a painted face that lives: the lids close, the eyes wander, the brows draw together, the mouth opens (vE: lids, mouth, glance, brows). Works in points of the head picture, 512 a side
vec2 face( vec2 u, out vec4 inn ) {
  inn = vec4( 0.0 ); vec2 q = fract( u * 2.0 ) * 512.0, o = u * 1024.0 - q, p = vec2( q.x - 256.0, q.y ); vec4 a = uF[ int( vI + 0.5 ) * 2 ], b = uF[ int( vI + 0.5 ) * 2 + 1 ];
  float dx = ( abs( p.x ) - a.x ) / a.y, w = 1.0 - smoothstep( 0.55, 1.45, abs( dx ) ), op = a.w - a.z, yb = a.w - op * 0.25 * dx * dx, l = mix( a.z, a.w + 1.0, vE.x * w );
  if ( w > 0.0 && p.y > b.x - 14.0 && p.y < a.w + 2.0 ) { float by = b.x - 7.0; if ( p.y > b.x && p.y < l ) q.y = b.x + ( p.y - b.x ) * ( a.z - b.x ) / max( l - b.x, 0.5 ); else if ( p.y >= l && p.y < yb ) { float e = max( 0.0, 1.0 - dx * dx ); q.x -= vE.z * 5.0 * e; } }
  { float e = exp( -pow( ( p.y - b.x + 8.0 ) / 11.0, 2.0 ) ) * ( 1.0 - smoothstep( 20.0, 62.0, abs( p.x ) ) ); q.y -= vE.w * 4.5 * e; }
  float m = p.x / b.z, g = vE.y * 21.0 * max( 0.0, 1.0 - m * m ), D = 52.0; if ( b.z > 0.0 && g > 0.4 && p.y > b.y && p.y < b.y + D ) { float y = p.y - b.y; if ( y < g ) { q.y = b.y; float t = y / g; if ( b.w < 0.5 ) { inn = vec4( mix( vec3( 0.16, 0.03, 0.03 ), vec3( 0.55, 0.20, 0.17 ), smoothstep( 0.62, 0.80, t ) ), 1.0 ); if ( y < min( g * 0.36, 5.0 ) ) inn.rgb = vec3( 0.86, 0.80, 0.70 ) * ( 0.75 + 0.25 * step( 0.12, abs( fract( p.x / 6.5 ) - 0.5 ) * 2.0 ) ); inn.a = smoothstep( 0.0, 1.2, y ) * smoothstep( 0.0, 1.2, g - y ); } } else q.y = b.y + ( y - g ) * D / ( D - g ); }
  return ( o + q ) / 1024.0; }
void main() {
  if ( vF.y > 0.0 && hash( floor( gl_FragCoord.xy / 2.0 ) ) < vF.y ) discard;
  float fa = 0.0, id = floor( vM.x + 0.5 ), g = vM.w; vec3 c = vC, n = normalize( vN ), v = normalize( cameraPosition - vW ); vec4 t;
  if ( id > 39.5 ) {                                                                            // a general: the painting itself, its light and dark also as relief
    float cut = step( 59.5, id ); vec4 f, mo = vec4( 0.0 ); if ( vI > -0.5 ) { fa = 1.0; f = textureGrad( tK, vec3( face( vU, mo ), id - 40.0 ), dFdx( vU ), dFdy( vU ) ); f.rgb = mix( f.rgb, mo.rgb, mo.a ); } else f = texture( tK, vec3( vU, id - 40.0 - 20.0 * cut ) ); if ( cut > 0.5 && f.a < 0.42 ) discard; c = mix( f.rgb, f.rgb * f.rgb, 0.72 - 0.16 * fa ) * 0.98; float hs = step( 0.35, vM.x - id ); vec3 lw = mix( vec3( 0.34 ), vec3( 1.0, 0.0, 0.0 ), hs ); if ( hs > 0.5 ) { float li = 0.10 + 1.55 * f.r; c = mix( mix( vC * li, vec3( 0.88, 0.85, 0.81 ) * ( 0.24 + 1.14 * f.r ), f.g ), vec3( 0.085, 0.070, 0.066 ) * ( 0.5 + 1.3 * f.r ), f.b ); }       // a horse: light, share of white hair, share of black hair
    else if ( vM.x - id > 0.12 ) c = mix( c, mix( vec3( dot( vC, vec3( 0.34 ) ) ), vC, 0.86 ) * ( 0.12 + 1.62 * f.g ), smoothstep( 0.96, 0.70, f.a ) * smoothstep( 0.20, 0.45, f.a ) * smoothstep( 0.15, 0.05, max( f.r, max( f.g, f.b ) ) - min( f.r, min( f.g, f.b ) ) ) ); float L = dot( f.rgb, lw ); t = vec4( 0.5, 0.06 + L * L * 0.80, 0.0, 1.0 );
    vec3 dx = dFdx( vW ), dy = dFdy( vW ), r1 = cross( dy, n ), r2 = cross( n, dx ); float e = dot( dx, r1 ), k = id - 40.0 - 20.0 * cut; vec2 tx = dFdx( vU ), ty = dFdy( vU ); float hx = dot( texture( tK, vec3( vU + tx, k ) ).rgb, lw ) - L, hy = dot( texture( tK, vec3( vU + ty, k ) ).rgb, lw ) - L; n = normalize( abs( e ) * n - sign( e ) * ( hx * r1 + hy * r2 ) * ( 0.0024 - 0.0012 * fa ) );
  } else if ( id > 19.5 ) { vec4 f = texture( tF, vec3( vU, id - 20.0 ) ); t = vec4( 0.5, 0.25, 0.0, 1.0 ); c = c * ( 1.0 - f.a ) + mix( f.rgb, f.rgb * 1.0, 1.0 ); } else t = texture( tT, vec3( vU, id ) );
  if ( id < 19.5 ) { c = mix( c, vT, t.b * step( 0.0, g ) ); c *= 0.42 + 1.16 * t.r; }
  float nv = dot( n, v ), inn = 1.0; if ( nv < -0.12 || g < -0.5 && nv < 0.0 ) { n = -n; nv = -nv; inn = g < -0.5 ? 0.86 : 0.55; } nv = max( nv, 0.0 );
  float l = dot( n, sun ), d = smoothstep( -0.25 - 0.30 * fa, 0.85, l ), ao = clamp( vM.z, 0.0, 1.3 ) * inn; float metal = step( 0.5, g ) * t.g;
  vec3 col = c * ( mix( gnd, sky, n.y * 0.5 + 0.5 ) * ao + key * d * min( ao, 1.0 ) );
  col += c * vec3( 0.16, 0.035, 0.015 ) * fa * smoothstep( 0.0, 0.35, d ) * smoothstep( 0.85, 0.35, d );                     // skin lets light through
  vec3 h = normalize( sun + v ), r = reflect( -v, n ); float s = max( dot( n, h ), 0.0 );
  col += key * ( pow( s, 48.0 ) * 0.95 * metal + pow( s, 14.0 ) * 0.16 * max( g, 0.0 ) * t.g ) * mix( vec3( 1.0 ), c + 0.35, 0.6 );
  col += c * metal * ( 0.34 * smoothstep( -0.10, 0.55, r.y ) + 0.30 * smoothstep( 0.60, 0.72, r.y ) ) * vec3( 0.95, 1.0, 1.08 );
  col += ( c * 0.75 + 0.20 ) * pow( 1.0 - nv, 3.2 ) * ( 0.25 + 0.75 * max( n.y * 0.5 + 0.5, d ) ) * 0.52 * inn;       // light from the sky round the edge
  float q = dot( col, vec3( 0.30, 0.56, 0.14 ) ); col = max( mix( vec3( q ), col, 1.12 ), 0.0 ); if ( vF.x >= 0.0 ) col = mix( col, vec3( 1.0, 0.93, 0.82 ), vF.x ); else { float hl = min( -vF.x, 1.0 ), dh = vW.y + vF.x + 1.0, on = step( vF.x, -1.0001 ); hl = mix( hl, 0.9 * smoothstep( -1.8, 0.0, dh ) * step( dh, 0.0 ), on ); col += vec3( 0.34, 0.95, 0.66 ) * hl * ( 0.13 + 1.05 * ( 1.0 - nv ) * ( 1.0 - nv ) ); col = mix( col, vec3( 0.86, 1.0, 0.80 ), on * exp( -dh * dh * 60.0 ) * 0.72 ); }
  col = mix( col, fogC, smoothstep( fogR.x, fogR.y, distance( vW, cameraPosition ) ) ); gl_FragColor = vec4( col * ( 1.0 - dim ), 1.0 );
}`;
  // the shadow: the figure pressed flat on the ground along the light
  const SV = SKIN + `uniform vec3 sun; uniform float lift; varying vec2 vF; varying float vK; %H% void main() { skin(); float y0 = iC.z, h = max( pp.y - y0, 0.0 ); vec2 q = pp.xz - sun.xz / sun.y * h; float y = %Y%; vF = iC.xy; vK = h; gl_Position = projectionMatrix * viewMatrix * vec4( q.x, y + lift, q.y, 1.0 ); }`;
  const SF = `varying vec2 vF; varying float vK; uniform float dark; float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); } void main() { if ( vF.y > 0.0 && hash( floor( gl_FragCoord.xy / 2.0 ) ) < vF.y ) discard; gl_FragColor = vec4( 0.07, 0.08, 0.16, dark ); }`;

  RT.light = { key: new THREE.Vector3(0.86, 0.78, 0.62), sky: new THREE.Vector3(0.66, 0.72, 0.84), gnd: new THREE.Vector3(0.42, 0.37, 0.34), sun: new THREE.Vector3(-0.46, 0.72, 0.52).normalize(), fogC: new THREE.Vector3(0.80, 0.86, 0.90), fogR: new THREE.Vector2(60, 140) };
  RT.crowd = (max, o) => {
    o = o || {}; const data = new Float32Array(W * 4 * max), tB = new THREE.DataTexture(data, W, max, THREE.RGBAFormat, THREE.FloatType); tB.minFilter = tB.magFilter = THREE.NearestFilter; const PR = 128, pd = new Uint8Array(16 * PR * 4), tP = new THREE.DataTexture(pd, 16, PR, THREE.RGBAFormat); tP.minFilter = tP.magFilter = THREE.NearestFilter; let pn = 0; const L = RT.light, U = { tB: { value: tB }, tP: { value: tP }, tT: { value: RT.tiles() }, tF: { value: RT.faces(RT.FACES) }, tK: { value: RT.skinTex || new THREE.DataArrayTexture(new Uint8Array(4), 1, 1, 1) }, key: { value: L.key }, sky: { value: L.sky }, gnd: { value: L.gnd }, sun: { value: L.sun }, fogC: { value: L.fogC }, fogR: { value: L.fogR }, dim: { value: 0 }, tm: { value: 0 }, uF: { value: RT.faceMarks ? RT.faceMarks() : Array.from({ length: 40 }, () => new THREE.Vector4()) } };
    const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: U, side: THREE.DoubleSide, transparent: true, blending: THREE.NoBlending }), sm = new THREE.ShaderMaterial({ vertexShader: SV.replace('%H%', o.head || '').replace('%Y%', o.height || 'y0'), fragmentShader: SF, uniforms: Object.assign({ dark: { value: o.dark || 0.34 }, lift: { value: o.lift || 0.012 } }, U, o.uni || {}), side: THREE.DoubleSide, transparent: true, depthWrite: false, stencilWrite: true, stencilFunc: THREE.EqualStencilFunc, stencilRef: 0, stencilZPass: THREE.IncrementStencilOp, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -6 });
    const group = new THREE.Group(), kinds = {}; let count = 0, tris = 0;
    const part = (geo, m, ord, cap) => { const g = new THREE.InstancedBufferGeometry(); for (const k of ['position', 'normal', 'uv', 'bone', 'mat']) g.setAttribute(k, geo.attributes[k]); g.setIndex(geo.index); const x = new THREE.Mesh(g, m); x.frustumCulled = false; x.matrixAutoUpdate = false; x.renderOrder = ord; x.visible = false; group.add(x); return x; };
    const C = { group, data, U, W, kinds, mat, shadow: sm,
      pal(list) { const r = pn++; if (r >= PR) throw new Error('palettes'); list.forEach((h, i) => { const k = (r * 16 + i) * 4; pd[k] = h >> 16; pd[k + 1] = h >> 8 & 255; pd[k + 2] = h & 255; pd[k + 3] = 255; }); tP.needsUpdate = true; return r; },
      kind(key, hi, lo, cap) { const K = kinds[key] = { key, cap: cap || 64, L: [hi, lo || hi].map((geo, i) => { const at = ['iA', 'iB', 'iC'].map(() => { const a = new THREE.InstancedBufferAttribute(new Float32Array((cap || 64) * 4), 4); a.setUsage(THREE.DynamicDrawUsage); return a; }), m = part(geo, mat, 6), s = i ? part(geo, sm, 4) : null; for (const x of [m, s]) if (x) ['iA', 'iB', 'iC'].forEach((n, j) => x.geometry.setAttribute(n, at[j])); return { m, s, at, n: 0, tris: geo.index.count / 3 }; }) }; const h = K.L[0]; h.s = part(lo || hi, sm, 4); ['iA', 'iB', 'iC'].forEach((n, j) => h.s.geometry.setAttribute(n, h.at[j])); return K; },
      begin() { for (const k in kinds) for (const l of kinds[k].L) l.n = 0; count = 0; tris = 0; },
      add(K, far, row, x, y, z, yaw, s, pal, flash, fade, y0, ex) { const l = K.L[far ? 1 : 0], i = l.n; if (i >= K.cap) return; l.n++; const a = l.at[0].array, b = l.at[1].array, c = l.at[2].array, q = i * 4; a[q] = x; a[q + 1] = y; a[q + 2] = z; a[q + 3] = s; b[q] = Math.sin(yaw); b[q + 1] = Math.cos(yaw); b[q + 2] = row; b[q + 3] = pal; c[q] = flash || 0; c[q + 1] = fade || 0; c[q + 2] = y0 === undefined ? y : y0; c[q + 3] = ex === undefined ? 1792 : ex; count++; tris += l.tris; },
      end(rows) { for (const k in kinds) for (const l of kinds[k].L) { const v = l.n > 0; l.m.visible = v; if (l.s) l.s.visible = v && !o.noShadow; if (!v) continue; for (const a of l.at) { a.updateRange.offset = 0; a.updateRange.count = l.n * 4; a.needsUpdate = true; } l.m.geometry.instanceCount = l.n; if (l.s) l.s.geometry.instanceCount = l.n; } tB.needsUpdate = true; C.stat = { count, tris }; } };
    return C;
  };
})();
