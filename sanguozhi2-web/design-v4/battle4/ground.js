'use strict';
/* ==========================================================================
   Battle - what is solid. One list of blocks, exactly as they are drawn, for everybody who moves; no other place decides where one may stand.
     block   { b: [x0, x1, z0, z1] } a box · { c: [x, z, r] } a round thing · h: how high it is (arrows) · way: i = there only while way i is closed
     new RT.Solid(W)   W: { x0, z0, w, h, blocks }     .set(closed)  which ways are closed now     .at(x, z)  distance to the next solid thing, negative inside     .out(x, z, o)  direction away from it
   Bodies are circles: a man one, a horse three in a row, so that its head and its tail stay out of the wall too (RT.BODIES).
   ========================================================================== */
(function () {
  const RT = (typeof window !== 'undefined' ? window : globalThis).RT, { min, max, abs, floor, ceil } = Math, hypot = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c), CF = 0.125, FAR = 1.25;
  RT.BODIES = { foot: [[0, 0.17]], horse: [[0.48, 0.14], [0.20, 0.18], [-0.05, 0.20], [-0.32, 0.20]] };   // along the body, radius
  RT.ROOM = { foot: 0.13, horse: 0.23, stand: 0.27, park: 0.64 };                       // the least a way must be wide (half), and how far from a wall one comes to rest
  RT.Solid = class {
    constructor(W) { this.W = W; this.nx = ceil(W.w / CF) + 1; this.nz = ceil(W.h / CF) + 1; const D = this.D0 = new Float32Array(this.nx * this.nz); for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) D[j * this.nx + i] = min(FAR, i * CF - 0.25, (this.nx - 1 - i) * CF - 0.25, j * CF - 0.25, (this.nz - 1 - j) * CF - 0.25); for (const q of W.blocks) if (q.way === undefined) this.stamp(D, q); this.D = D.slice(); }
    stamp(D, q) {
      const { W, nx, nz } = this, [x0, x1, z0, z1] = q.b || [q.c[0] - q.c[2], q.c[0] + q.c[2], q.c[1] - q.c[2], q.c[1] + q.c[2]], a = max(0, floor((x0 - FAR - W.x0) / CF)), b = min(nx - 1, ceil((x1 + FAR - W.x0) / CF)), c = max(0, floor((z0 - FAR - W.z0) / CF)), d = min(nz - 1, ceil((z1 + FAR - W.z0) / CF)), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
      for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) { const x = W.x0 + i * CF, z = W.z0 + j * CF; let v; if (q.c) v = hypot(x - q.c[0], z - q.c[1]) - q.c[2]; else { const u = abs(x - mx) - hx, w = abs(z - mz) - hz; v = hypot(max(u, 0), max(w, 0)) + min(max(u, w), 0); } const k = j * nx + i; if (v < D[k]) D[k] = v; }
    }
    set(closed) { this.D.set(this.D0); for (const q of this.W.blocks) if (q.way !== undefined && closed(q.way)) this.stamp(this.D, q); }
    at(x, z) { const { W, nx, nz, D } = this, a = min(max((x - W.x0) / CF, 0), nx - 1.001), b = min(max((z - W.z0) / CF, 0), nz - 1.001), i = a | 0, j = b | 0, u = a - i, v = b - j, k = j * nx + i; return (D[k] * (1 - u) + D[k + 1] * u) * (1 - v) + (D[k + nx] * (1 - u) + D[k + nx + 1] * u) * v; }
    out(x, z, o) { const e = 0.07, a = this.at(x + e, z) - this.at(x - e, z), b = this.at(x, z + e) - this.at(x, z - e), l = hypot(a, b); if (l < 1e-5) { o[0] = o[1] = 0; return o; } o[0] = a / l; o[1] = b / l; return o; }
  };
})();
