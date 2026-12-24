'use strict';
/* Battle prototype - the painter: turns the finished picture into brush and ink on paper. Only runs while the painted view is (partly) shown.
   Three steps in one pass: brush strokes (each point takes the calmest of four small neighbourhoods), ink lines where light changes, paper grain with soft edges. */
(function () {
  const BP = window.BP; let rt = null, sc = null, cam = null, m = null;
  const FS = `
uniform sampler2D tC, tN; uniform vec2 px; uniform float k, uT; varying vec2 v; float L( vec3 c ) { return dot( c, vec3( 0.32, 0.55, 0.13 ) ); }
void main() {
  vec2 fc = gl_FragCoord.xy; vec3 o = texture2D( tC, v ).rgb; vec4 n = texture2D( tN, fc / 310.0 ), g = texture2D( tN, fc / 83.0 ); vec2 w = v + ( vec2( n.r, n.g ) - 0.5 ) * px * 3.0 * k;
  vec3 best = o; float bv = 1e9; for ( int q = 0; q < 4; q ++ ) { vec2 d = vec2( q == 0 || q == 2 ? -1.0 : 1.0, q < 2 ? -1.0 : 1.0 ); vec3 s = vec3( 0.0 ); float s2 = 0.0; for ( int i = 0; i < 3; i ++ ) for ( int j = 0; j < 3; j ++ ) { vec3 c = texture2D( tC, w + d * vec2( float( i ), float( j ) ) * px * R1 ).rgb; s += c; s2 += dot( c, c ); } s /= 9.0; float vr = s2 / 9.0 - dot( s, s ); if ( vr < bv ) { bv = vr; best = s; } }
  vec2 e = px * 1.25; float a = L( texture2D( tC, w + vec2( -e.x, -e.y ) ).rgb ), b = L( texture2D( tC, w + vec2( e.x, -e.y ) ).rgb ), c = L( texture2D( tC, w + vec2( -e.x, e.y ) ).rgb ), d = L( texture2D( tC, w + vec2( e.x, e.y ) ).rgb ); float ed = length( vec2( a - d, b - c ) );
  float line = smoothstep( 0.10, 0.34, ed ) * ( 0.45 + 0.75 * smoothstep( 0.25, 0.6, g.r ) ); vec3 p = best; float l = L( p ); p = max( mix( vec3( l ), p, 1.16 ), 0.0 ); p = mix( p, p * p * ( 3.0 - 2.0 * p ), 0.35 ); vec3 pa = vec3( 0.965, 0.93, 0.85 ); p = mix( p, pa * ( 0.20 + 0.90 * p ), 0.40 ); p *= 0.95 + 0.10 * g.b; p = mix( p, vec3( 0.13, 0.105, 0.085 ), clamp( line, 0.0, 1.0 ) * 0.72 );
  vec2 z = abs( v - 0.5 ) * 2.0; float ed2 = max( z.x, z.y * 0.98 ) + ( n.b - 0.5 ) * 0.16; p = mix( p, pa * ( 0.95 + 0.07 * g.b ), smoothstep( 0.90, 1.04, ed2 ) * 0.85 ); gl_FragColor = vec4( mix( o, p, k ), 1.0 );
}`;
  BP.post = (R, scene, camera, k) => {
    if (k < 0.004) { R.setRenderTarget(null); R.render(scene, camera); return; } const s = R.getDrawingBufferSize(new THREE.Vector2());
    if (!rt || rt.width !== s.x || rt.height !== s.y) { if (rt) rt.dispose(); rt = new THREE.WebGLRenderTarget(s.x, s.y, { samples: BP.lean ? 0 : 4, type: THREE.UnsignedByteType }); }
    if (!sc) { sc = new THREE.Scene(); cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); m = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }', fragmentShader: FS.replace('R1', '1.35'), uniforms: { tC: { value: null }, tN: BP.U.tN, px: { value: new THREE.Vector2() }, k: { value: 1 }, uT: BP.U.uT }, depthTest: false, depthWrite: false }); const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; sc.add(q); }
    R.setRenderTarget(rt); R.render(scene, camera); R.setRenderTarget(null); m.uniforms.tC.value = rt.texture; m.uniforms.px.value.set(1 / s.x, 1 / s.y); m.uniforms.k.value = k; R.render(sc, cam);
  };
})();
