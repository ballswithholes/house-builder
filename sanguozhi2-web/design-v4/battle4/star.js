'use strict';
/* ==========================================================================
   The mark of a chosen general: a golden star that glows on the ground, always sharp, a glint running along its edge. Soldiers keep the plain green circle.
     G.star(v, kind)   this frame: 'on' chosen · 'own' / 'foe' the mouse is over him.   One draw call for all of them; it lies on the slope of the ground.
   The mouse over a soldier shows nothing: only generals, engines and walls answer (hud.js, serve.js). He can still be clicked.
   ========================================================================== */
(function () {
  const RT = window.RT, BP = window.BP, G = RT.Game.prototype, { min, max, sin } = Math, N = 24;
  const VS = 'attribute vec4 a0, a1; attribute vec3 a2; varying vec2 vQ; varying float vS; varying vec4 vC; void main() { vQ = position.xy * 1.75; vS = a1.w; vC = vec4( a2, a1.z ); vec2 q = vQ * a0.w; vec3 p = a0.xyz + vec3( q.x, q.x * a1.x + q.y * a1.y, q.y ); gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); }';
  const FS = `varying vec2 vQ; varying float vS; varying vec4 vC; uniform float tS;
float star( vec2 p, float r, float rf ) { const vec2 k1 = vec2( 0.809016994, -0.587785252 ), k2 = vec2( -0.809016994, -0.587785252 ); p.x = abs( p.x ); p -= 2.0 * max( dot( k1, p ), 0.0 ) * k1; p -= 2.0 * max( dot( k2, p ), 0.0 ) * k2; p.x = abs( p.x ); p.y -= r; vec2 ba = rf * vec2( - k1.y, k1.x ) - vec2( 0.0, 1.0 ); float h = clamp( dot( p, ba ) / dot( ba, ba ), 0.0, r ); return length( p - ba * h ) * sign( p.y * ba.x - p.x * ba.y ); }
void main() {
  float a = tS * 0.22 + vS, c = cos( a ), s = sin( a ); vec2 q = vec2( c * vQ.x - s * vQ.y, s * vQ.x + c * vQ.y ); float d = star( q, 1.0, 0.46 ) - 0.03, w = fwidth( d ), an = atan( q.x, q.y ), r = length( q );
  float line = 1.0 - smoothstep( 0.034, 0.034 + w * 1.6, abs( d ) ), thin = 0.55 * ( 1.0 - smoothstep( 0.012, 0.012 + w * 1.6, abs( d + 0.13 ) ) );
  float glow = exp( - abs( d ) * 7.5 ) * ( d > 0.0 ? 0.95 : 0.80 ) * smoothstep( 1.72, 1.15, r ), fill = d < 0.0 ? 0.14 + 0.16 * smoothstep( 0.1, 0.9, r ) : 0.0;
  float run = pow( 0.5 + 0.5 * cos( an - tS * 1.9 ), 10.0 ) + 0.6 * pow( 0.5 + 0.5 * cos( an - tS * 1.9 + 3.1416 ), 14.0 ), tip = smoothstep( 0.72, 1.02, r ) * step( d, 0.09 );
  vec3 k = vC.rgb * ( glow * 0.95 + fill ) + mix( vC.rgb * vec3( 1.05, 1.22, 1.6 ), vec3( 1.0, 0.95, 0.78 ), 0.10 + 0.85 * run ) * ( line + thin ) + vec3( 1.0, 0.94, 0.74 ) * ( run * glow * 0.55 + tip * glow * 0.35 );
  float al = min( 1.0, line + thin + glow * 0.50 + fill * 0.8 ); gl_FragColor = vec4( k * vC.a, al * vC.a * 0.92 );
}`;
  const COL = { on: [1.0, 0.58, 0.07], own: [1.0, 0.80, 0.42], foe: [1.0, 0.24, 0.12] };
  G.star = function (v, kind) { (this.strs = this.strs || []).push([v, kind]); };
  G.stars = function (dt) {
    let M = this.strM; const L = this.strs || []; this.strs = []; if (!M) { if (!L.length) return; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const at = [4, 4, 3].map((n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('a' + k, a); return a; }); const tS = { value: 0 }; M = this.strM = new THREE.Mesh(g, BP.mat(VS, FS, { tS }, Object.assign({}, BP.BLEND, { depthTest: true, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -26, side: THREE.DoubleSide }))); Object.assign(M, { frustumCulled: false, renderOrder: 7, at, tS }); this.fx.group.add(M); }
    M.tS.value = this.t; const La = this.L, [A, B, C] = M.at.map(a => a.array); let n = 0;
    // it opens like a flower when he is chosen and closes when he is let go
    for (const v of this.fig) { const u = v.u; if (!u.gen) continue; const q = L.find(q => q[0] === v), want = q ? q[1] === 'on' ? 1 : 0.45 : 0; if (q) v.stC = COL[q[1]]; v.stK = (v.stK || 0) + (want - (v.stK || 0)) * min(1, dt * 11); if (v.stK < 0.03 || !v.vis || !u.on || n >= N) continue;
      const R = (u.mount ? 0.94 : 0.70) * (0.6 + 0.4 * min(1, v.stK * 1.02)) * (1 + 0.02 * sin(this.t * 3 + u.i)), h = 0.7 * R, flat = u.wall > 0.1 || u.ride, sx = flat ? 0 : max(-0.8, min(0.8, (La.h(v.x + h, v.z) - La.h(v.x - h, v.z)) / (2 * h))), sz = flat ? 0 : max(-0.8, min(0.8, (La.h(v.x, v.z + h) - La.h(v.x, v.z - h)) / (2 * h)));
      A.set([v.x, v.y + 0.04, v.z, R], n * 4); B.set([sx, sz, v.stK, u.i * 1.3], n * 4); C.set(v.stC, n * 3); n++; }
    M.geometry.instanceCount = n; M.visible = n > 0; for (const a of M.at) a.needsUpdate = true;
  };
})();
