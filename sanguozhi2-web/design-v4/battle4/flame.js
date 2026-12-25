'use strict';
/* ==========================================================================
   Fire round things of the page: thin tongues that lick upwards round a picture, with a soft glow outside. Drawn new for every frame, so it moves as smoothly as the page does.
     RT.Hearth(box, sel, o)   one small drawing surface inside a box, behind its children; .draw(dt) lights everything in the box that matches sel
     o: { r corner (part of the height, 0.5 = round), s length of the tongues in --u, k strength }  or a function of the element that returns it
   One rectangle a picture; nothing burning = nothing drawn. Without WebGL the plain glow of the style sheet stays.
   ========================================================================== */
(function () {
  const RT = window.RT, { min, max, ceil, abs } = Math;
  const VS = 'attribute vec2 a; uniform vec4 uQ; uniform vec2 uS; varying vec2 p; void main() { p = uQ.xy + a * uQ.zw; gl_Position = vec4( p.x / uS.x * 2.0 - 1.0, 1.0 - p.y / uS.y * 2.0, 0.0, 1.0 ); }';
  const FS = `precision mediump float; uniform vec4 uB; uniform vec4 uP; uniform float uT; varying vec2 p;
float h( vec2 v ) { v = fract( v * vec2( 0.1031, 0.1130 ) ); v += dot( v, v.yx + 33.33 ); return fract( ( v.x + v.y ) * v.x * 1.7 ); }
float n( vec2 v ) { vec2 i = floor( v ), f = fract( v ); f = f * f * f * ( f * ( f * 6.0 - 15.0 ) + 10.0 ); return mix( mix( h( i ), h( i + vec2( 1.0, 0.0 ) ), f.x ), mix( h( i + vec2( 0.0, 1.0 ) ), h( i + 1.0 ), f.x ), f.y ); }
float fb( vec2 v ) { return n( v ) * 0.58 + n( v * 2.03 + 7.1 ) * 0.28 + n( v * 4.1 + 3.7 ) * 0.14; }
void main() {
  vec2 q = p - uB.xy, b = uB.zw; q.y = - q.y; float s = uP.x, up = smoothstep( -1.0, 1.0, q.y / b.y );
  float t = uT * 1.15, sd = uP.w; vec2 w = q / s; // one tongue is one unit long
  float sway = ( n( vec2( w.y * 0.8 - t * 1.4, sd + w.x * 0.3 ) ) - 0.5 ) * 0.7 * up; q.x += sway * s * 0.5; w.x += sway;
  vec2 e = abs( q ) - b + uP.y; float d = ( length( max( e, 0.0 ) ) + min( max( e.x, e.y ), 0.0 ) - uP.y ) / s;
  float a1 = fb( vec2( w.x * 1.25 + sd, w.y * 0.62 - t * 1.35 ) ), a2 = fb( vec2( w.x * 2.5 + a1 * 1.6 - sd, w.y * 1.15 - t * 2.3 ) );
  float len = mix( 0.22, 1.25, up * up ) * ( 0.10 + 2.3 * a1 * a2 + 0.35 * a2 ), f = 1.0 - max( d, 0.0 ) / max( len, 0.02 );
  float body = smoothstep( 0.0, 0.42, f ) * smoothstep( 0.0, 0.25, f + 0.1 ), hot = smoothstep( 0.30, 0.95, f );
  float halo = exp( - max( d, 0.0 ) * mix( 3.4, 1.9, up ) ) * ( 0.36 + 0.20 * a1 );
  vec3 c = mix( vec3( 0.93, 0.17, 0.02 ), vec3( 1.0, 0.50, 0.09 ), smoothstep( 0.05, 0.50, f ) ); c = mix( c, vec3( 1.0, 0.86, 0.48 ), hot * 0.85 );
  vec3 o = c * body * 0.95 + vec3( 1.0, 0.33, 0.05 ) * halo; gl_FragColor = vec4( o, min( 1.0, body * 0.72 + halo * 0.30 ) ) * uP.z;
}`;
  RT.Hearth = function (box, sel, o) { this.box = box; this.sel = sel; this.o = typeof o === 'function' ? o : () => o; this.t = Math.random() * 40; this.at = 0; this.L = []; this.K = new WeakMap(); };
  Object.assign(RT.Hearth.prototype, {
    make() {
      const c = this.c = document.createElement('canvas'); c.className = 'hearth'; const g = this.g = c.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false }); if (!g) { this.off = 1; return; } const sh = (k, s) => { const q = g.createShader(k); g.shaderSource(q, s); g.compileShader(q); return q; }, P = g.createProgram(); g.attachShader(P, sh(g.VERTEX_SHADER, VS)); g.attachShader(P, sh(g.FRAGMENT_SHADER, FS)); g.linkProgram(P); if (!g.getProgramParameter(P, g.LINK_STATUS)) { this.off = 1; return; }
      g.useProgram(P); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), g.STATIC_DRAW); const a = g.getAttribLocation(P, 'a'); g.enableVertexAttribArray(a); g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); this.U = {}; for (const k of ['uQ', 'uS', 'uB', 'uP', 'uT']) this.U[k] = g.getUniformLocation(P, k); c.addEventListener('webglcontextlost', e => { e.preventDefault(); this.off = 1; c.remove(); });
    },
    // where everything is: looked up a few times a second, not every frame
    look() {
      const u = this.u = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--u')) || 0, B = this.box.getBoundingClientRect(); if (!this.u) { const p = document.createElement('i'); p.style.cssText = 'position:absolute;width:calc(var(--u)*10);visibility:hidden'; this.box.append(p); this.u = p.getBoundingClientRect().width / 10 || 10; p.remove(); }
      const m = this.m = ceil(this.u * 6.4), L = []; for (const e of this.box.querySelectorAll(this.sel)) { const r = e.getBoundingClientRect(); if (!r.width) continue; let q = this.K.get(e); if (!q) this.K.set(e, q = { k: 0, sd: Math.random() * 50 }); q.e = e; q.seen = 1; const o = this.o(e) || {}; q.x = r.left - B.left + m + r.width / 2; q.y = r.top - B.top + m + r.height / 2; q.w = r.width / 2; q.h = r.height / 2; q.r = (o.r || 0) * r.height; q.s = (o.s || 1.5) * this.u; q.f = o.k || 1; L.push(q); }
      for (const q of this.L) if (!L.includes(q)) { q.seen = 0; if (q.k > 0.02 && q.e.isConnected) L.push(q); } this.L = L; this.W = ceil(B.width) + m * 2; this.H = ceil(B.height) + m * 2;
    },
    draw(dt) {
      if (this.off) return; this.at -= dt; if (this.at <= 0) { this.at = 0.24; if ((this.L.length || this.box.querySelector(this.sel)) && this.box.offsetWidth) this.look(); else this.L = []; } const n = this.L.length; if (!n) { if (this.on) { this.on = 0; this.c.style.display = 'none'; } return; } if (!this.c) { this.make(); if (this.off) return; } const c = this.c, g = this.g, U = this.U; if (c.parentNode !== this.box) this.box.prepend(c);
      if (!this.on) { this.on = 1; c.style.display = ''; } const D = min(1.5, window.devicePixelRatio || 1), w = ceil(this.W * D), h = ceil(this.H * D); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; g.viewport(0, 0, w, h); } const st = this.W + ' ' + this.H + ' ' + this.m; if (this.st !== st) { this.st = st; c.style.cssText = `left:${-this.m}px;top:${-this.m}px;width:${this.W}px;height:${this.H}px`; }
      this.t += RT.STILL ? 0 : dt; g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); g.uniform2f(U.uS, this.W, this.H); g.uniform1f(U.uT, this.t);
      for (const q of this.L) { q.k += ((q.seen ? 1 : 0) - q.k) * min(1, dt * 5); const s = q.s; g.uniform4f(U.uQ, q.x - q.w - s * 1.8, q.y - q.h - s * 2.9, q.w * 2 + s * 3.6, q.h * 2 + s * 4.4); g.uniform4f(U.uB, q.x, q.y, q.w, q.h); g.uniform4f(U.uP, s, min(q.r, q.w, q.h), q.k * q.f, q.sd); g.drawArrays(g.TRIANGLE_STRIP, 0, 4); }
    }
  });
  RT.STILL = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
})();
