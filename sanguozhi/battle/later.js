/* ==== js/city3d-kit.js ==== */
'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 立体的城：营造（SG.CityKit3）

   只管把屋、楼、墙、田、树搭成几何；用哪十六种料由 js/city3d.js 的贴图数组给（同一格在各地换成当地的料）。
   尺寸与画里的一致：人高约 0.05，民居高约 0.13，城墙高约 0.21。

   new SG.CityKit3.Geo()        几何收集器；g.at(x, y, z, yaw, () => …) 换个地方搭（yaw 0 = 正面朝看画的人）
   Geo 的部件：box wall roof poly polyRoof house hall gate pagoda tower cityWall stall smithy fence crops card …
   Geo.mesh() → { solid, cards } 两份 BufferGeometry
   ========================================================================== */
(function () {
  const SG = window.SG; if (!SG || typeof THREE === 'undefined') return;
  // 料的次序（art/city/mat-<套>.js 的十六格）
  const M = { thatch: 0, tile: 1, jade: 2, gold: 3, win: 4, door: 5, plank: 6, palace: 7, rubble: 8, block: 9, stake: 10, cloth: 11, cobble: 12, earth: 13, grass: 14, shop: 15 };
  // 立牌的次序（art/city/prop-<套>.js 的十六格）
  const C = { tree: 0, tall: 1, bloom: 2, bush: 3, hedge: 4, tuft: 5, rock: 6, wheat: 7, veg: 8, rail: 9, sacks: 10, crates: 11, rack: 12, target: 13, anvil: 14, banner: 15 };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), PI = Math.PI, WHITE = [1, 1, 1];
  const mul = (t, k) => [t[0] * k, t[1] * k, t[2] * k];
  const F_LAMP = 1, F_FLAT = 2, F_CLOTH = 4;          // 夜里亮灯 / 两面一样亮 / 随风

  /** 石料的一格画得大：贴的时候缩一缩，石头才不比人高。 */
  const FINE = lay => (lay === M.rubble ? 0.70 : lay === M.block ? 0.74 : 1);
  class Geo {
    constructor() { this.P = []; this.N = []; this.U = []; this.L = []; this.C = []; this.I = []; this.K = []; this.zone = 0; this.base = 0; this.f = [1, 0, 0, 0, 0]; this.smokes = []; this.fires = []; }
    at(x, y, z, yaw, fn) {
      const f = this.f, c = f[0], s = f[1], X = f[2] + x * c + z * s, Z = f[4] - x * s + z * c, a = Math.cos(yaw || 0), b = Math.sin(yaw || 0);
      this.f = [c * a - s * b, s * a + c * b, X, f[3] + y, Z]; fn(this); this.f = f; return this;
    }
    w(p) { const f = this.f; return [f[2] + p[0] * f[0] + p[2] * f[1], f[3] + p[1], f[4] - p[0] * f[1] + p[2] * f[0]]; }
    /** 从外面看：a 左下、b 右下、c 右上、d 左上。uv = [u0, v下, u1, v上] 或四对。 */
    quad(a, b, c, d, lay, uv, t, ao, fl) {
      const A = this.w(a), B = this.w(b), D = this.w(d), E = this.w(c), o = this.P.length / 3;
      // 法线取两条对角线的叉积：退化成三角形也不坏
      const ux = E[0] - A[0], uy = E[1] - A[1], uz = E[2] - A[2], vx = D[0] - B[0], vy = D[1] - B[1], vz = D[2] - B[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      this.P.push(...A, ...B, ...E, ...D); for (let i = 0; i < 4; i++) this.N.push(nx, ny, nz);
      if (uv.length === 4) this.U.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]); else this.U.push(...uv);
      t = t || WHITE; ao = ao === undefined ? 1 : ao; const q = typeof ao === 'number' ? [ao, ao, ao, ao] : ao.length === 2 ? [ao[0], ao[0], ao[1], ao[1]] : ao;
      for (let i = 0; i < 4; i++) { this.L.push(lay, this.zone, fl || 0, clamp(Math.round((this.base + 0.5) * 128), 0, 255)); this.C.push(clamp(t[0] * 127, 0, 255), clamp(t[1] * 127, 0, 255), clamp(t[2] * 127, 0, 255), clamp(q[i] * 255, 0, 255)); }
      this.I.push(o, o + 1, o + 2, o, o + 2, o + 3); return this;
    }
    /** 一面竖墙：地上从 (x0,z0) 到 (x1,z1)（从外面看由左往右），n 间，每间一格。 */
    face(x0, z0, x1, z1, y0, y1, lay, n, t, ao, fl, vr) {
      const L = Array.isArray(lay) ? lay : null; n = Math.max(1, Math.round(n || 1)); const v = vr || [1, 0];
      for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n; this.quad([x0 + (x1 - x0) * a, y0, z0 + (z1 - z0) * a], [x0 + (x1 - x0) * b, y0, z0 + (z1 - z0) * b], [x0 + (x1 - x0) * b, y1, z0 + (z1 - z0) * b], [x0 + (x1 - x0) * a, y1, z0 + (z1 - z0) * a], L ? L[i % L.length] : lay, [0, v[0], 1, v[1]], t, ao || [0.72, 0.9], fl); }
      return this;
    }
    /** 铺满一种料的面：s = 一格多大。 */
    tiled(a, b, c, d, lay, s, t, ao, fl) {
      const w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]), o = this.w(a), u0 = (o[0] * 1.31 + o[2] * 1.77) % 1; s *= FINE(lay);
      return this.quad(a, b, c, d, lay, [u0, h / s, u0 + w / s, 0], t, ao, fl);
    }
    box(w, h, d, lay, o) {
      o = o || {}; const X = o.x || 0, Y = o.y || 0, Z = o.z || 0, a = w / 2, b = d / 2, k = o.batter || 0, s = o.s || 0.14, t = o.t, A = o.ao || [0.7, 1], A2 = A, p = (x, y, z) => [X + x, Y + y, Z + z], a1 = a - k, b1 = b - k;
      this.tiled(p(-a, 0, b), p(a, 0, b), p(a1, h, b1), p(-a1, h, b1), lay, s, t, A); this.tiled(p(a, 0, b), p(a, 0, -b), p(a1, h, -b1), p(a1, h, b1), lay, s, t, A2);
      this.tiled(p(a, 0, -b), p(-a, 0, -b), p(-a1, h, -b1), p(a1, h, -b1), lay, s, t, A); this.tiled(p(-a, 0, -b), p(-a, 0, b), p(-a1, h, b1), p(-a1, h, -b1), lay, s, t, A2);
      if (!o.open) this.tiled(p(-a1, h, b1), p(a1, h, b1), p(a1, h, -b1), p(-a1, h, -b1), o.top === undefined ? lay : o.top, s, o.tt || t, 1);
      return this;
    }
    /** 圆柱（六面） */
    post(x, z, y0, y1, r, t, lay, n) {
      n = n || 6; const uv = lay === undefined ? [0.45, 0.30, 0.50, 0.10] : lay === M.palace ? [0.05, 0.78, 0.13, 0.24] : [0, 1, 1, 0], L = lay === undefined ? M.plank : lay;
      for (let i = 0; i < n; i++) { const a = i / n * 2 * PI, b = (i + 1) / n * 2 * PI; this.quad([x + Math.sin(a) * r, y0, z + Math.cos(a) * r], [x + Math.sin(b) * r, y0, z + Math.cos(b) * r], [x + Math.sin(b) * r, y1, z + Math.cos(b) * r], [x + Math.sin(a) * r, y1, z + Math.cos(a) * r], L, uv, t, [0.75, 0.9]); }
      return this;
    }

    // ---------------------------------------------------------------- 屋顶 --
    /** 沿坡从檐口往上铺的行：檐口那一行带瓦当或草边，往上只重复中间的瓦。 */
    rows(len, T) { const o = [[0, Math.min(1, T / len), 1, Math.max(0, 1 - len / T)]]; let y = T; while (y < len - 1e-4) { const e = Math.min(len, y + T * 0.72); o.push([y / len, e / len, 0.76, 0.76 - (e - y) / T]); y = e; } return o; }
    /**
     * 四面坡 hip、两面坡 gable、歇山 xie。w × d = 墙的大小，y = 檐口高，h = 屋顶高，e = 出檐，lift = 翼角起翘，r = 正脊半长
     */
    roof(w, d, y, h, o) {
      if (o.kind === 'flat') return this.deck(w, d, y, o);
      if (o.kind === 'vault') return this.vault(w, d, y, h, o);
      const e = o.e === undefined ? 0.03 : o.e, kind = o.kind || 'gable', lay = o.lay === undefined ? M.tile : o.lay, T = o.T || (lay === M.thatch ? 0.095 : 0.066), lift = o.lift === undefined ? 0.016 : o.lift, t0 = o.t || WHITE, sag = o.sag === undefined ? 0.42 : o.sag, th = o.th || (lay === M.thatch ? 0.016 : 0.009);
      const W = w / 2 + (kind === 'gable' ? (o.eg === undefined ? e * 0.7 : o.eg) : e), D = d / 2 + e, R = o.r === undefined ? Math.max(W - D * 0.95, W * 0.10) : o.r, wg = w / 2 * 0.90, tb = clamp((W - wg) / D, 0.25, 0.62);
      const Y = t => y + h * (t * (1 - sag) + sag * t * t), X = t => (kind === 'gable' ? W : kind === 'hip' ? W - (W - R) * t : t < tb ? W - (W - wg) * t / tb : wg), Z = t => D * (1 - t), up = (s, t) => lift * Math.pow(Math.abs(s), 5) * (1 - t) * (1 - t);
      const len = Math.hypot(D, h) * 1.02, rows = this.rows(len, T), nS = clamp(Math.ceil(W * 2 / 0.055), 6, 16);
      const F = (s, t, k) => [s * X(t) * k, Y(t) + up(s, t), Z(t) * k], E = (s, t, k) => [X(t) * k, Y(t) + up(s, t), -s * Z(t) * k];
      const strip = (fn, half, tEnd, k) => {
        for (const [a, b, va, vb] of rows) {
          if (a >= tEnd - 1e-4) break; const b1 = Math.min(b, tEnd), sub = b1 - a > 0.3 ? 2 : 1;
          for (let q = 0; q < sub; q++) { const ta = a + (b1 - a) * q / sub, tc = a + (b1 - a) * (q + 1) / sub, m = t => va + (vb - va) * (t - a) / (b - a); const n = half(ta) > 0.02 ? nS : 2;
            for (let i = 0; i < n; i++) { const s0 = -1 + 2 * i / n, s1 = -1 + 2 * (i + 1) / n, sh = 0.80 + 0.2 * Math.min(1, tc * 2 + 0.25); this.quad(fn(s0, ta, k), fn(s1, ta, k), fn(s1, tc, k), fn(s0, tc, k), lay, [s0 * half(ta) / T, m(ta), s1 * half(ta) / T, m(ta), s1 * half(tc) / T, m(tc), s0 * half(tc) / T, m(tc)], t0, sh); } }
        }
        // 檐口的厚度与檐下
        for (let i = 0; i < nS; i++) { const s0 = -1 + 2 * i / nS, s1 = -1 + 2 * (i + 1) / nS, a = fn(s0, 0, k), b = fn(s1, 0, k), dn = p => [p[0], p[1] - th, p[2]], inn = p => [p[0] * 0.80, y - th - 0.002, p[2] * 0.72]; this.quad(dn(a), dn(b), b, a, lay, [s0 * half(0) / T, 1, s1 * half(0) / T, 0.86], mul(t0, 0.72), 0.75); this.quad(inn(a), inn(b), dn(b), dn(a), M.plank, [0.1, 0.5, 0.4, 0.3], [0.62, 0.52, 0.46], 0.42); }
      };
      strip(F, X, 1, 1); strip(F, X, 1, -1);
      if (kind !== 'gable') { const te = kind === 'hip' ? 1 : tb; strip(E, Z, te, 1); strip(E, Z, te, -1); }
      // 山花
      if (kind !== 'hip') for (const k of [1, -1]) { const x = (kind === 'gable' ? w / 2 : wg - 0.008) * k, a0 = kind === 'gable' ? 1 - (d / 2) / D : tb, n = 4; for (let i = 0; i < n; i++) { const a = a0 + (1 - a0) * i / n, b = a0 + (1 - a0) * (i + 1) / n, za = Z(a), zb = Z(b), g = o.gable === undefined ? M.plank : o.gable, v = i / n * 0.2; this.quad([x, Y(a) - 0.004, k * za], [x, Y(a) - 0.004, -k * za], [x, Y(b) - 0.004, -k * zb], [x, Y(b) - 0.004, k * zb], g, g === M.win ? [0.2, 0.92 - v, 0.8, 0.86 - v] : [0.1, 0.98 - v, 0.9, 0.93 - v], o.gt, 0.72); } }
      // 正脊、垂脊、翼角
      const rt = o.rt || (lay === M.thatch ? [0.78, 0.70, 0.60] : [0.72, 0.72, 0.74]), rl = X(1), rh = o.rb || (lay === M.thatch ? 0.010 : 0.0100);
      this.beam([-rl, Y(1), 0], [rl, Y(1), 0], rh, lay, rt);
      if (o.chigi) for (const k of [1, -1]) for (const q of [1, -1]) this.beam([(rl - 0.012) * k, Y(1) - 0.012, -0.012 * q], [(rl - 0.004) * k, Y(1) + 0.050, 0.030 * q], 0.0050, M.plank, o.ct || [0.9, 0.72, 0.5]);
      if (o.knobs) for (let i = 0; i < o.knobs; i++) { const x = rl * 0.8 * (o.knobs > 1 ? -1 + 2 * i / (o.knobs - 1) : 0); this.at(x, Y(1) + rh * 0.8, 0, PI / 2, g => g.poly(6, 0.0085, 0.0085, 0, 0.012, M.plank, { s: 0.1, top: M.plank, t: o.ct })); }
      if (lay !== M.thatch && o.ridge !== 0) {
        if (o.horn !== 0)
        // 鸱吻：正脊两头一弯往里卷的尖
        for (const k of [1, -1]) { const q = (o.horn || 1) * rh, P = [[0, 0.2, 1.25], [0.75, 1.5, 1.15], [0.95, 2.9, 0.85], [0.35, 4.1, 0.55], [-0.55, 4.6, 0.25]]; for (let i = 0; i < 4; i++) { const a = P[i], b = P[i + 1]; this.horn([(rl + a[0] * q) * k, Y(1) + a[1] * q, 0], [(rl + b[0] * q) * k, Y(1) + b[1] * q, 0], a[2] * q * 0.8, b[2] * q * 0.8, lay, rt); } }
        for (const a of [1, -1]) for (const b of [1, -1]) { let p = null; const n = 5; for (let i = 0; i <= n; i++) { const t = i / n * (kind === 'xie' ? tb : 1), q = kind === 'gable' ? [X(t) * a, Y(t) + 0.004, Z(t) * b] : [F(a, t, 1)[0], F(1, t, 1)[1] + 0.003 + (i ? 0 : 0.006), Z(t) * b]; if (p) this.beam(p, q, rh * 0.60, lay, rt); p = q; } if (kind === 'xie') this.beam([wg * a, Y(tb) + 0.004, Z(tb) * b], [wg * a, Y(1) + 0.004, 0], rh * 0.62, lay, rt); }
      }
      return this;
    }
    /** 一段弯角：立在正脊方向的平面里，两头粗细不同。 */
    horn(a, b, r0, r1, lay, t) {
      const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, q = (p, r, u, v) => [p[0] + nx * r * u, p[1] + ny * r * u, p[2] + r * v * 0.75], uv = [0.42, 0.62, 0.58, 0.46], C4 = [[1, 0.5], [1, -0.5], [-1, -0.5], [-1, 0.5]];
      for (let i = 0; i < 4; i++) { const c = C4[i], e = C4[(i + 1) % 4]; this.quad(q(a, r0, ...c), q(b, r1, ...c), q(b, r1, ...e), q(a, r0, ...e), lay, uv, t, 0.95, 2); } return this;
    }
    /** 一段脊（截面是帐篷形）。 */
    beam(a, b, r, lay, t) {
      const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, nx = -dz / l * r, nz = dx / l * r, q = (p, k, h) => [p[0] + nx * k, p[1] + h, p[2] + nz * k], L = Math.hypot(l, b[1] - a[1]) / 0.07, h = r * 1.5;
      this.quad(q(a, 1, -r * 0.5), q(b, 1, -r * 0.5), q(b, 0.45, h), q(a, 0.45, h), lay, [0, 0.62, L, 0.46], t, 0.95); this.quad(q(b, -1, -r * 0.5), q(a, -1, -r * 0.5), q(a, -0.45, h), q(b, -0.45, h), lay, [0, 0.62, L, 0.46], t, 0.95); this.quad(q(a, 0.45, h), q(b, 0.45, h), q(b, -0.45, h), q(a, -0.45, h), lay, [0, 0.50, L, 0.44], t, 1);
      return this.quad(q(b, 1, -r * 0.5), q(b, -1, -r * 0.5), q(b, -0.45, h), q(b, 0.45, h), lay, [0, 0.62, 0.15, 0.46], t, 0.85).quad(q(a, -1, -r * 0.5), q(a, 1, -r * 0.5), q(a, 0.45, h), q(a, -0.45, h), lay, [0, 0.62, 0.15, 0.46], t, 0.85);
    }
    /** n 边的墙。a0 = 转多少（0 = 有一面正对前方） */
    poly(n, r0, r1, y0, y1, lay, o) {
      o = o || {}; const p = (i, r) => { const a = (i - 0.5) / n * 2 * PI + (o.a0 || 0); return [Math.sin(a) * r, Math.cos(a) * r]; }, k = 1 / Math.cos(PI / n), s = o.s && o.s * FINE(lay);
      for (let i = 0; i < n; i++) { const a = p(i, r0 * k), b = p(i + 1, r0 * k), c = p(i + 1, r1 * k), d = p(i, r1 * k), w = 2 * r0 * k * Math.sin(PI / n), L = Array.isArray(lay) ? lay[i % lay.length] : lay; this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [c[0], y1, c[1]], [d[0], y1, d[1]], L, s ? [i * w / s, (y1 - y0) / s, (i + 1) * w / s, 0] : [0, 1, 1, 0], o.t, o.ao || [0.75, 0.95], o.fl); }
      if (o.top !== undefined) for (let i = 0; i < n; i++) { const a = p(i, r1 * k), b = p(i + 1, r1 * k); this.quad([a[0], y1, a[1]], [b[0], y1, b[1]], [0, y1, 0], [0, y1, 0], o.top, [a[0] / 0.14, a[1] / 0.14, b[0] / 0.14, b[1] / 0.14, 0, 0, 0, 0], o.tt || o.t, 1); }
      return this;
    }
    /** n 边攒尖顶；r1 > 0 时只做一圈披檐。 */
    polyRoof(n, R, y, h, o) {
      o = o || {}; const r1 = o.r1 || 0, lay = o.lay === undefined ? M.tile : o.lay, T = o.T || (lay === M.thatch ? 0.080 : 0.058), lift = o.lift === undefined ? 0.016 : o.lift, sag = o.sag === undefined ? 0.45 : o.sag, k = 1 / Math.cos(PI / n), th = lay === M.thatch ? 0.014 : 0.008, t0 = o.t || WHITE, a0 = o.a0 || 0;
      if (o.kind === 'flat' && !o.dome) { const w = R * 2 - 0.03; this.poly(n, w / 2 + 0.012, w / 2 + 0.012, y, y + 0.014, o.lay, { s: 0.1, top: o.lay, t: o.t, a0 }); if (!r1 && o.crown) this.ring(n, w / 2 + 0.008, y + 0.013, o.crown, o.t, a0); return this; }
      if (o.dome) { if (r1) return this.poly(n, R - 0.012, R - 0.012, y, y + 0.012, o.lay, { s: 0.1, top: o.lay, t: o.t, a0 }); return this.dome(R - 0.024, h * (o.dh || 1), y, o.dome, { tip: o.tip, on: o.on, t: o.dt, ribs: o.ribs }); }
      const rad = t => (R + (r1 - R) * t) * k, Y = t => y + h * (t * (1 - sag) + sag * t * t), len = Math.hypot(R - r1, h), rows = this.rows(len, T), cor = (i, r) => { const a = (i - 0.5) / n * 2 * PI + a0; return [Math.sin(a) * r, Math.cos(a) * r]; }, nS = n > 8 ? 1 : n > 5 ? 3 : 6;
      const pt = (i, s, t) => { const r = rad(t), a = cor(i, r), b = cor(i + 1, r), l = lift * Math.pow(Math.abs(2 * s - 1), 4) * (1 - t) * (1 - t), g = 1 + (n > 8 ? 0 : 0.10 * Math.pow(Math.abs(2 * s - 1), 4) * (1 - t)); return [(a[0] + (b[0] - a[0]) * s) * g, Y(t) + l, (a[1] + (b[1] - a[1]) * s) * g]; }, W = t => 2 * rad(t) * Math.sin(PI / n);
      const rt = o.rt || (lay === M.thatch ? [0.78, 0.70, 0.60] : [0.72, 0.72, 0.74]);
      for (let i = 0; i < n; i++) {
        for (const [a, b, va, vb] of rows) for (let j = 0; j < nS; j++) { const s0 = j / nS, s1 = (j + 1) / nS, u = (s, t) => (s - 0.5) * W(t) / T + (n > 8 ? i * 0.7 : 0); this.quad(pt(i, s0, a), pt(i, s1, a), pt(i, s1, b), pt(i, s0, b), lay, [u(s0, a), va, u(s1, a), va, u(s1, b), vb, u(s0, b), vb], t0, 0.84 + 0.16 * Math.min(1, b * 2)); }
        for (let j = 0; j < nS; j++) { const a = pt(i, j / nS, 0), b = pt(i, (j + 1) / nS, 0), dn = p => [p[0], p[1] - th, p[2]], inn = p => [p[0] * 0.62, y - th, p[2] * 0.62]; this.quad(dn(a), dn(b), b, a, lay, [j, 1, j + W(0) / T / nS, 0.86], mul(t0, 0.72), 0.75); this.quad(inn(a), inn(b), dn(b), dn(a), M.plank, [0.1, 0.5, 0.4, 0.3], [0.62, 0.52, 0.46], 0.42); }
        if (n <= 8 && lay !== M.thatch) { let p = null; for (let j = 0; j <= 4; j++) { const q = pt(i, 0, j / 4); q[1] += 0.003 + (j ? 0 : 0.005); if (p) this.beam(p, q, 0.0052, lay, rt); p = q; } }
      }
      if (!r1) this.at(0, Y(1) - 0.004, 0, 0, g => g.poly(6, 0.010, 0.002, 0, o.tip || 0.030, lay, { t: o.tt || rt, s: 0.1 }));
      return this;
    }

    // ---------------------------------------------------------------- 圆的东西 --
    /** 车削：P = [[半径, 高], …] 由下往上，n 边；o.s 一格多大，o.lays 每段换料，o.flat 不磨圆。 */
    lathe(P, n, lay, o) {
      o = o || {}; const s = o.s || 0.12, a0 = o.a0 || 0, rm = Math.max(...P.map(p => p[0])), per = o.rep || Math.max(1, Math.round(2 * PI * rm / (s * FINE(lay)))), f = this.f; let v = 0;
      for (let j = 0; j + 1 < P.length; j++) {
        const [r0, y0] = P[j], [r1, y1] = P[j + 1], l = Math.hypot(r1 - r0, y1 - y0); if (l < 1e-6) continue; const L = o.lays ? o.lays[j] : lay, T = o.ts ? o.ts[j] : o.t, v1 = v + l / (s * FINE(L)), ny = (r0 - r1) / l, nr = (y1 - y0) / l;
        for (let i = 0; i < n; i++) {
          const a = (i - 0.5) / n * 2 * PI + a0, b = (i + 0.5) / n * 2 * PI + a0, k = i / n * per, m = (i + 1) / n * per, sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b);
          this.quad([sa * r0, y0, ca * r0], [sb * r0, y0, cb * r0], [sb * r1, y1, cb * r1], [sa * r1, y1, ca * r1], L, o.fit ? [i % 1, 1 - y0 / o.fit, 1, 1 - y1 / o.fit] : [k, -v, m, -v1], T, j === 0 ? [0.72, 0.95] : 0.96, o.fl);
          if (!o.flat) { const q = this.N.length - 12; for (const [e, x, z] of [[0, sa, ca], [3, sb, cb], [6, sb, cb], [9, sa, ca]]) { this.N[q + e] = (x * f[0] + z * f[1]) * nr; this.N[q + e + 1] = ny; this.N[q + e + 2] = (-x * f[1] + z * f[0]) * nr; } }
        }
        v = v1;
      }
      return this;
    }
    /** 穹顶：on > 0 时腰里鼓出来、顶上尖。 */
    dome(r, h, y, lay, o) {
      o = o || {}; const P = [], n = 7, on = o.on || 0; for (let i = 0; i <= n; i++) { const t = i / n, a = t * PI / 2; P.push([Math.max(0.0008, r * (Math.cos(a) * (1 - on * 0.35 * Math.sin(a * 2)) + on * 0.30 * Math.sin(a * 2) * (1 - t))), y + h * (Math.sin(a) * (1 - on * 0.25) + on * 0.25 * t * t)]); }
      this.lathe(P, o.n || 14, lay, { s: o.s || 0.085, t: o.t }); if (o.ribs) for (let i = 0; i < o.ribs; i++) { const a = i / o.ribs * 2 * PI; let p = null; for (const q of P.filter((_, j) => j % 2 === 0)) { const e = [Math.sin(a) * q[0], q[1], Math.cos(a) * q[0]]; if (p) this.beam(p, e, 0.0028, M.gold, [1.1, 1, 0.8]); p = e; } }
      if (o.tip !== 0) { const q = o.tip || r * 0.5; this.lathe([[r * 0.09 + 0.002, y + h * 0.985], [r * 0.10 + 0.003, y + h + q * 0.18], [0.0022, y + h + q * 0.34], [0.0055, y + h + q * 0.50], [0.0008, y + h + q]], 6, M.gold, { s: 0.2, t: o.tt || [1.25, 1.1, 0.8] }); }
      return this;
    }
    /** 平顶：薄檐、女墙，也可以立几座小穹顶。 */
    deck(w, d, y, o) {
      const g = o.e === undefined ? 0.008 : Math.min(o.e, 0.014), p = o.par === undefined ? 0.014 : o.par, W = w + 2 * g, D = d + 2 * g, t = o.t; this.box(W, 0.010, D, o.lay, { y, s: 0.10, t, top: o.top === undefined ? o.lay : o.top, tt: o.tt });
      if (p) for (const [x, z, a, b] of [[0, D / 2 - 0.004, W, 0.008], [0, -D / 2 + 0.004, W, 0.008], [W / 2 - 0.004, 0, 0.008, D - 0.016], [-W / 2 + 0.004, 0, 0.008, D - 0.016]]) this.box(a, p, b, o.lay, { x, z, y: y + 0.010, s: 0.10, t });
      if (o.crown !== undefined) this.crown(W, D, y + 0.009, o.crown, t); const n = o.domes || 0; for (let i = 0; i < n; i++) { const x = W * ((i + 0.5) / n - 0.5), r = Math.min(D * 0.40, W / n * 0.42) * (o.dr || 1); this.at(x, 0, 0, 0, q => q.dome(r, r * (o.dk || 0.72), y + 0.010, o.dome === undefined ? o.lay : o.dome, { tip: o.tip === undefined ? 0 : o.tip, t: o.dt, on: o.on })); }
      return this;
    }
    /** 筒拱顶（西域、天竺的车棚顶）。 */
    vault(w, d, y, h, o) {
      const e = o.e === undefined ? 0.03 : o.e, W = w / 2 + e * 0.8, D = d / 2 + e, n = 9, lay = o.lay, T = o.T || (lay === M.thatch ? 0.095 : 0.066), t0 = o.t || WHITE, p = i => { const a = (i / n) * PI; return [Math.cos(a) * D, y - 0.004 + Math.pow(Math.sin(a), 0.8) * h]; }, len = PI * D * 0.9;
      for (let i = 0; i < n; i++) { const a = p(i), b = p(i + 1), up = i < n / 2, va = up ? (i ? 0.9 : 1) : 0.1, m = 8; const v0 = i * len / n / T, v1 = (i + 1) * len / n / T, vv = v => (up ? 1 - (v % 0.72) * 1 : 0.28 + (v % 0.72)); for (let j = 0; j < m; j++) { const x0 = -W + 2 * W * j / m, x1 = -W + 2 * W * (j + 1) / m; this.quad([x0, a[1], a[0]], [x1, a[1], a[0]], [x1, b[1], b[0]], [x0, b[1], b[0]], lay, [x0 / T, up ? (i ? 0.86 : 1) : 0.55, x1 / T, up ? (i ? 0.86 : 1) : 0.55, x1 / T, up ? 0.50 : 0.92, x0 / T, up ? 0.50 : 0.92], t0, 0.84 + 0.16 * Math.sin((i + 0.5) / n * PI)); } }
      for (const k of [1, -1]) for (let i = 0; i < n; i++) { const a = p(i), b = p(i + 1), x = (w / 2 + 0.002) * k, q = 0.86; this.quad([x, y - 0.004, a[0] * q * k], [x, y - 0.004, b[0] * q * k], [x, y + (b[1] - y) * q, b[0] * q * k], [x, y + (a[1] - y) * q, a[0] * q * k], o.gable === undefined ? M.plank : o.gable, [0.5 - a[0] / D * 0.4, 0.95, 0.5 - b[0] / D * 0.4, 0.95, 0.5 - b[0] / D * 0.4, 0.75, 0.5 - a[0] / D * 0.4, 0.75], o.gt, 0.75); }
      const top = p(n / 2)[1]; this.beam([-W, top - 0.002, 0], [W, top - 0.002, 0], 0.008, lay, o.rt || [0.75, 0.72, 0.68]); if (o.knobs) for (let i = 0; i < o.knobs; i++) { const x = W * 0.85 * (-1 + 2 * i / (o.knobs - 1)); this.lathe([[0.0045, top + 0.004], [0.007, top + 0.012], [0.002, top + 0.020], [0.0006, top + 0.034]].map(q => [q[0], q[1]]), 5, M.gold, { s: 0.2 }); if (i === 0) break; } return this;
    }
    /** 一圈垛口（n 边）。 */
    ring(n, r, y, lay, t, a0) { const m = Math.max(n, Math.round(2 * PI * r / 0.05)); for (let i = 0; i < m; i++) { const a = (i + 0.5) / m * 2 * PI, b = a - (a0 || 0), q = n > 8 ? r : r * Math.cos(PI / n) / Math.cos(((b + PI / n) % (2 * PI / n) + 2 * PI / n) % (2 * PI / n) - PI / n) / Math.cos(PI / n), yaw = n > 8 ? a : Math.round(b / (2 * PI / n)) * (2 * PI / n) + (a0 || 0); this.at(Math.sin(a) * (q - 0.005), y, Math.cos(a) * (q - 0.005), yaw, g => g.box(0.028, 0.024, 0.011, lay, { s: 0.12, t: mul(t || WHITE, 1.08) })); } return this; }
    /** 一排柱子绕一个矩形。 */
    columns(w, d, y0, y1, nx, nz, r, o) { o = o || {}; const lay = o.lay === undefined ? M.palace : o.lay, put = (x, z) => { this.post(x, z, y0, y1, r, o.t, lay, 7); if (o.cap !== 0) { this.box(r * 2.9, r * 0.8, r * 2.9, M.block, { x, z, y: y1 - r * 0.8, s: 0.2, t: o.ct || o.t }); this.box(r * 2.7, r * 0.7, r * 2.7, M.block, { x, z, y: y0, s: 0.2, t: o.ct || o.t }); } }; for (let i = 0; i <= nx; i++) { const x = -w / 2 + w * i / nx; put(x, d / 2); if (o.back !== 0) put(x, -d / 2); } if (nz) for (let i = 1; i < nz; i++) { const z = -d / 2 + d * i / nz; put(-w / 2, z); put(w / 2, z); } return this; }
    /** 列柱神庙：三级台基、内殿、一圈柱、檐部、两坡顶和山花（或平顶）。 */
    temple(w, d, h, o) {
      o = o || {}; const lay = o.stone === undefined ? M.block : o.stone, t = o.t, p = o.plat || 0.036, n = o.nx || 6, m = o.nz || 4, r = o.r || 0.0095; for (let i = 0; i < 3; i++) this.box(w + 0.075 - i * 0.022, p / 3 + 0.002 + (i ? 0 : 0.05), d + 0.075 - i * 0.022, lay, { y: i * p / 3 - (i ? 0 : 0.05), s: 0.14, t, tt: mul(t || WHITE, 1.1) }); if (o.steps !== 0) this.steps(w * 0.34, p, d / 2 + 0.034, lay, t);
      const W = w * 0.76, D = d * 0.70, f = Math.max(1, Math.round(W / h / 0.9)), g = Math.max(1, Math.round(D / h / 0.9)), face = o.face === undefined ? M.palace : o.face; this.face(-W / 2, D / 2, W / 2, D / 2, p, p + h, face, f, t, 0, F_LAMP); this.face(W / 2, D / 2, W / 2, -D / 2, p, p + h, lay, g, t, 0.8); this.face(W / 2, -D / 2, -W / 2, -D / 2, p, p + h, face, f, t, 0, F_LAMP); this.face(-W / 2, -D / 2, -W / 2, D / 2, p, p + h, lay, g, t, 0.8);
      this.columns(w - 0.02, d - 0.02, p, p + h, n, m, r, { t: o.ct || t, lay: o.col }); this.box(w + 0.006, h * 0.17, d + 0.006, o.frieze === undefined ? lay : o.frieze, { y: p + h, s: 0.12, t: mul(t || WHITE, 1.05) }); const y = p + h * 1.17;
      if (o.flat) { this.box(w + 0.026, 0.010, d + 0.026, lay, { y, s: 0.14, t: mul(t || WHITE, 1.08) }); if (o.crown !== undefined) this.crown(w + 0.01, d + 0.01, y + 0.009, o.crown, t); return this; } return this.roof(w, d, y, o.rh || d * 0.30, Object.assign({ kind: 'gable', lift: 0, sag: 0, horn: 0, ridge: 0, e: 0.012, eg: 0.010, lay: M.tile, gable: o.ped === undefined ? lay : o.ped, gt: t }, o.roof));
    }
    /** 毡帐、圆屋：一圈墙，圆锥顶。o.roof 给出时用草顶。 */
    yurt(r, h, o) {
      o = o || {}; const n = 10, y = h * 0.46, dr = 0; for (let i = 0; i < n; i++) { const a = (i - 0.5) / n * 2 * PI, b = (i + 0.5) / n * 2 * PI; this.quad([Math.sin(a) * r, -0.01, Math.cos(a) * r], [Math.sin(b) * r, -0.01, Math.cos(b) * r], [Math.sin(b) * r, y, Math.cos(b) * r], [Math.sin(a) * r, y, Math.cos(a) * r], i === dr ? M.door : M.win, i === dr ? [0.18, 1, 0.82, 0] : o.roof ? [0, 1, 1, 0] : [0.05, 1, 0.45, 0], o.wt, [0.7, 0.96], F_LAMP); }
      if (o.roof) return this.polyRoof(12, r * 1.32, y - 0.006, h * 0.66, Object.assign({ lift: 0, sag: 0.18, tip: 0.02 }, o.roof));
      const lay = o.lay === undefined ? M.gold : o.lay; this.lathe([[r * 1.05, y - 0.006], [r * 1.04, y + 0.006], [r * 0.72, y + h * 0.27], [r * 0.24, y + h * 0.47]], 14, lay, { s: r * 1.1, rep: 6, t: o.t }); this.lathe([[r * 0.25, y + h * 0.46], [r * 0.23, y + h * 0.52], [0.001, y + h * 0.54]], 8, M.plank, { s: 0.1 }); if (o.tip) this.lathe([[0.004, y + h * 0.53], [0.010, y + h * 0.53 + o.tip * 0.4], [0.001, y + h * 0.53 + o.tip]], 6, M.gold, { s: 0.2, t: [1.3, 1.1, 0.6] }); return this;
    }
    /** 圆塔：下大上小，顶上垛口或屋顶。 */
    tube(r0, r1, h, lay, o) { o = o || {}; this.lathe([[r0, -0.05], [r1, h], [r1 + 0.008, h + 0.004], [r1 + 0.008, h + 0.016], [0.001, h + 0.017]], o.n || 12, lay, { s: o.s || 0.12, t: o.t }); if (o.crown) this.ring(12, r1 + 0.006, h + 0.015, lay, o.t); return this; }

    // ---------------------------------------------------------------- 房子 --
    /** 民居：正面中间开门，其余开窗；檐下有台基。 */
    house(w, d, h, o) {
      o = o || {}; const n = Math.max(1, Math.round(w / h / 0.95)), m = Math.max(1, Math.round(d / h / 0.95)), W = o.win === undefined ? M.win : o.win, Dr = o.door === undefined ? M.door : o.door, F = Array.from({ length: n }, (_, i) => (i === (n >> 1) ? Dr : W)), a = w / 2, b = d / 2, y = o.base === undefined ? 0.008 : o.base;
      this.box(w + 0.02, y + 0.03, d + 0.02, o.plinth === undefined ? M.rubble : o.plinth, { y: -0.03, ao: [0.6, 0.85] });
      this.face(-a, b, a, b, y, y + h, F, n, o.wt, 0, F_LAMP); this.face(a, b, a, -b, y, y + h, W, m, o.wt, 0, F_LAMP); this.face(a, -b, -a, -b, y, y + h, W, n, o.wt, 0, F_LAMP); this.face(-a, -b, -a, b, y, y + h, W, m, o.wt, 0, F_LAMP);
      if (o.flat) { this.box(w + 0.012, 0.012, d + 0.012, o.lay, { y: y + h, t: o.rt, top: o.top }); return this; }
      return this.roof(w, d, y + h, o.rh || (d / 2 + 0.03) * 0.80, Object.assign({ gable: W === M.plank ? M.plank : M.win, gt: o.wt }, o.roof));
    }
    /** 殿堂：台基、台阶、檐柱、一层或两层屋顶。 */
    hall(w, d, h, o) {
      o = o || {}; const p = o.plat === undefined ? 0.03 : o.plat, a = w / 2, b = d / 2, L = o.face === undefined ? M.palace : o.face, n = Math.max(1, Math.round(w / h / 0.9)), m = Math.max(1, Math.round(d / h / 0.9)), R = Object.assign({ kind: 'xie', lay: M.jade, e: 0.045, lift: 0.024 }, o.roof), st = o.stone === undefined ? M.block : o.stone, pw = o.pw === undefined ? 0.05 : o.pw;
      if (p) { this.box(w + pw * 2, p + 0.05, d + pw * 2, st, { y: -0.05, ao: [0.65, 0.95], tt: [1.12, 1.10, 1.06], t: o.pt }); this.steps(Math.min(0.12, w * 0.3), p, b + pw, st, o.pt); if (o.rail) this.rail(w + pw * 2 - 0.01, d + pw * 2 - 0.01, p, st, o.pt); }
      const wall = (W, D, y0, y1) => { const x = W / 2, z = D / 2; this.face(-x, z, x, z, y0, y1, L, n, o.wt, 0, F_LAMP); this.face(x, z, x, -z, y0, y1, L, m, o.wt, 0, F_LAMP); this.face(x, -z, -x, -z, y0, y1, L, n, o.wt, 0, F_LAMP); this.face(-x, -z, -x, z, y0, y1, L, m, o.wt, 0, F_LAMP); };
      wall(w, d, p, p + h);
      if (o.cols) { const q = 0.022; for (let i = 0; i <= n; i++) for (const k of [1, -1]) this.post(-a + w * i / n, k * (b + q), p, p + h, 0.0062, o.ct, o.cl === undefined ? M.palace : o.cl); }
      if (o.two) { const q = o.two === true ? 0.72 : o.two, W = w * q, D = d * q, sk = R.kind === 'flat' ? 0.017 : (R.e + (w - W) / 2) * 0.55, y2 = p + h + sk * 0.82; this.skirt(w, d, W, D, p + h, sk, R); wall(W, D, y2 - 0.01, y2 + h * 0.62); this.roof(W, D, y2 + h * 0.62, o.rh || (D / 2 + R.e) * 0.95, Object.assign({}, R, { e: R.e * 0.95 })); if (o.three) this.at(0, y2 + h * 0.62 + (D / 2 + R.e) * 0.55, 0, 0, g => g.hall(W * 0.55, D * 0.62, h * 0.6, Object.assign({}, o, { plat: 0, two: 0, three: 0, cols: 0, rh: 0 }))); }
      else this.roof(w, d, p + h, o.rh || (b + R.e) * 0.82, R);
      return this;
    }
    /** 一圈披檐：从 w×d 的墙外檐，收到上层 W×D 的墙根。 */
    skirt(w, d, W, D, y, h, R) {
      if (R.kind === 'flat') { const g = 0.008; this.box(w + 2 * g, 0.014, d + 2 * g, R.lay, { y, s: 0.10, t: R.t }); if (R.crown) this.crown(w + 2 * g, d + 2 * g, y + 0.013, R.crown, R.t); return this; }
      const e = R.e, T = R.T || (R.lay === M.thatch ? 0.095 : 0.066), lay = R.lay, A = [w / 2 + e, d / 2 + e], B = [W / 2, D / 2], len = Math.hypot(A[1] - B[1], h), rows = this.rows(len, T), n = 10, t0 = R.t || WHITE, rt = R.rt || [0.72, 0.72, 0.74];
      const side = (hx, hz, HX, HZ, map) => {
        const pt = (s, t) => map(s * (hx + (HX - hx) * t), y + h * (t * 0.6 + 0.4 * t * t) + R.lift * Math.pow(Math.abs(s), 5) * (1 - t) * (1 - t), hz + (HZ - hz) * t);
        for (const [a, b, va, vb] of rows) for (let i = 0; i < n; i++) { const s0 = -1 + 2 * i / n, s1 = -1 + 2 * (i + 1) / n, x = t => (hx + (HX - hx) * t) / T; this.quad(pt(s0, a), pt(s1, a), pt(s1, b), pt(s0, b), lay, [s0 * x(a), va, s1 * x(a), va, s1 * x(b), vb, s0 * x(b), vb], t0, 0.86); }
        for (let i = 0; i < n; i++) { const s0 = -1 + 2 * i / n, s1 = -1 + 2 * (i + 1) / n, a = pt(s0, 0), b = pt(s1, 0), dn = p => [p[0], p[1] - 0.009, p[2]], q = s => map(s * hx * 0.82, y - 0.011, hz - e * 0.95); this.quad(dn(a), dn(b), b, a, lay, [s0 * hx / T, 1, s1 * hx / T, 0.86], mul(t0, 0.72), 0.75); this.quad(q(s0), q(s1), dn(b), dn(a), M.plank, [0.1, 0.5, 0.4, 0.3], [0.62, 0.52, 0.46], 0.42); }
        let p = null; for (let i = 0; i <= 4; i++) { const q = pt(1, i / 4); q[1] += 0.003 + (i ? 0 : 0.006); if (p) this.beam(p, q, 0.0078, lay, rt); p = q; }
      };
      side(A[0], A[1], B[0], B[1], (x, Y, z) => [x, Y, z]); side(A[0], A[1], B[0], B[1], (x, Y, z) => [-x, Y, -z]); side(A[1], A[0], B[1], B[0], (x, Y, z) => [z, Y, -x]); side(A[1], A[0], B[1], B[0], (x, Y, z) => [-z, Y, x]); return this;
    }
    steps(w, h, z, lay, t) { const n = Math.max(2, Math.round(h / 0.010)); for (let i = 0; i < n; i++) this.box(w, h * (1 - i / n) + 0.004, 0.012, lay, { z: z + 0.006 + i * 0.012, y: -0.004, t, tt: [1.15, 1.12, 1.08], ao: [0.7, 0.8] }); return this; }
    /** 石栏杆 */
    rail(w, d, y, lay, t, gap) {
      const go = (x0, z0, x1, z1) => { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(2, Math.round(l / 0.045)); for (let i = 0; i <= n; i++) { const k = i / n, x = x0 + (x1 - x0) * k, z = z0 + (z1 - z0) * k; if (gap && Math.abs(x) < gap / 2 && z > 0) continue; this.box(0.008, 0.028, 0.008, lay, { x, z, y, t: mul(t || WHITE, 1.15), s: 0.2 }); if (i < n) { const X = (x + x0 + (x1 - x0) * (i + 1) / n) / 2, Z = (z + z0 + (z1 - z0) * (i + 1) / n) / 2; if (gap && Math.abs(X) < gap / 2 && Z > 0) continue; this.box(Math.abs(x1 - x0) / n || 0.005, 0.006, Math.abs(z1 - z0) / n || 0.005, lay, { x: X, z: Z, y: y + 0.016, t: mul(t || WHITE, 1.15), s: 0.2 }); } } };
      go(-w / 2, d / 2, w / 2, d / 2); go(-w / 2, -d / 2, w / 2, -d / 2); go(-w / 2, -d / 2, -w / 2, d / 2); go(w / 2, -d / 2, w / 2, d / 2); return this;
    }
    /** 楼阁、宝塔：n 边，一层一层收上去。 */
    pagoda(n, r, lv, h, o) {
      o = o || {}; let y = o.y || 0, R = r; const L = o.face === undefined ? M.palace : o.face;
      for (let i = 0; i < lv; i++) { const last = i === lv - 1, R2 = R * (o.k || 0.88); this.poly(n, R, R * 0.98, y, y + h, L, { fl: F_LAMP, a0: o.a0, t: o.wt }); y += h; const rh = last ? R * 1.05 : h * 0.42; this.polyRoof(n, R + (o.e || 0.032), y, rh, Object.assign({ r1: last ? 0 : R2 * 0.98, a0: o.a0, lift: 0.014 }, o.roof)); y += last ? 0 : rh * 0.86; R = R2; }
      return this;
    }

    // ---------------------------------------------------------------- 城 --
    /** 城墙：一串点（世界坐标 [x, z]，城外在左手边 = 从外面看由左往右），h 高，w 厚。 */
    cityWall(L, h, w, lay, o) {
      o = o || {}; const s = (o.s || (lay === M.rubble ? 0.15 : 0.12)) * FINE(lay), m = o.merlon, gy = o.gy || (() => 0); let u = 0;
      for (let i = 0; i + 1 < L.length; i++) {
        const a = L[i], b = L[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, nx = -dz, nz = dx, N = Math.max(1, Math.round(l / 0.3)), pt = (t, k, y) => { const x = a[0] + dx * l * t + nx * k, z = a[1] + dz * l * t + nz * k; return [x, y, z]; };
        for (let j = 0; j < N; j++) {
          const t0 = j / N, t1 = (j + 1) / N, u0 = (u + l * t0) / s, u1 = (u + l * t1) / s, H = h, y0 = Math.min(gy(...pt(t0, 0, 0).filter((_, q) => q !== 1)), gy(...pt(t1, 0, 0).filter((_, q) => q !== 1))) - 0.05, yt = H + (o.follow ? y0 + 0.05 : 0);
          const v = y => (yt - y) / s; this.quad(pt(t0, w / 2 + 0.018, y0), pt(t1, w / 2 + 0.018, y0), pt(t1, w / 2, yt), pt(t0, w / 2, yt), lay, [u0, v(y0), u1, 0], o.t, [0.66, 1]); this.quad(pt(t1, -w / 2 - 0.01, y0), pt(t0, -w / 2 - 0.01, y0), pt(t0, -w / 2, yt), pt(t1, -w / 2, yt), lay, [u0, v(y0), u1, 0], o.t, [0.66, 1]); this.quad(pt(t0, w / 2, yt), pt(t1, w / 2, yt), pt(t1, -w / 2, yt), pt(t0, -w / 2, yt), o.top === undefined ? lay : o.top, [u0, 0, u1, w / s], [1.08, 1.05, 1], 0.96);
          // 垛口 / 压顶
          const M0 = Math.max(1, Math.round(l / N / (m || 0.05)));
          for (let q = 0; q < M0; q++) {
            const c0 = t0 + (t1 - t0) * (q + (m ? 0.22 : 0.04)) / M0, c1 = t0 + (t1 - t0) * (q + (m ? 0.78 : 0.96)) / M0, hh = m ? 0.026 : 0.010, z1 = w / 2 + 0.004, z2 = w / 2 - 0.012, A = pt(c0, z1, yt), B = pt(c1, z1, yt), Cc = pt(c1, z2, yt), D = pt(c0, z2, yt), Y = p => [p[0], p[1] + hh, p[2]], x0 = c0 * l / s, x1 = c1 * l / s, V = hh / s, t = mul(o.t || WHITE, 1.10);
            this.quad(A, B, Y(B), Y(A), lay, [x0, V + 0.1, x1, 0.1], t, 0.95); this.quad(Cc, D, Y(D), Y(Cc), lay, [x0, V + 0.1, x1, 0.1], t, 0.85); this.quad(Y(A), Y(B), Y(Cc), Y(D), lay, [x0, 0.3, x1, 0.2], mul(t, 1.08), 1); if (m) { this.quad(B, Cc, Y(Cc), Y(B), lay, [0, V, 0.1, 0], t, 0.8); this.quad(D, A, Y(A), Y(D), lay, [0, V, 0.1, 0], t, 0.8); }
          }
        }
        u += l;
      }
      return this;
    }
    /** 有门洞的一堵厚墙：w 宽、h 高、d 厚，门洞宽 gw 高 gh，arch = 拱形。 */
    portal(w, h, d, gw, gh, arch, lay, o) {
      o = o || {}; const s = (o.s || (lay === M.rubble ? 0.15 : 0.12)) * FINE(lay), b = d / 2, n = 10, k = o.batter || 0.012, X = []; X.push(-w / 2, -w / 4 - gw / 4); for (let i = 0; i <= n; i++) X.push(-gw / 2 + gw * i / n); X.push(w / 4 + gw / 4, w / 2);
      const top = x => { if (Math.abs(x) >= gw / 2 - 1e-6) return 0; return arch ? gh - gw / 2 + Math.sqrt(Math.max(0, gw * gw / 4 - x * x)) : gh; };
      for (const f of [1, -1]) for (let i = 0; i + 1 < X.length; i++) {
        const x0 = X[i] * f, x1 = X[i + 1] * f, m = (X[i] + X[i + 1]) / 2, hole = Math.abs(m) < gw / 2, y0 = hole ? top(X[i] + 1e-4 * Math.sign(m - X[i])) : 0, y1 = hole ? top(X[i + 1] - 1e-4) : 0, z = y => f * (b + k * (1 - y / h));
        this.quad([x0, y0, z(y0)], [x1, y1, z(y1)], [x1, h, z(h)], [x0, h, z(h)], lay, [X[i] / s, (h - y0) / s, X[i + 1] / s, (h - y1) / s, X[i + 1] / s, 0, X[i] / s, 0], o.t, hole ? 0.86 : [0.68, 1]);
        if (hole && f > 0) this.quad([X[i], y0, -b], [X[i + 1], y1, -b], [X[i + 1], y1, b], [X[i], y0, b], arch ? lay : M.plank, [i / 4, 0, (i + 1) / 4, d / s], o.t, 0.5);
      }
      for (const f of [1, -1]) { this.tiled([gw / 2 * f, 0, -b * f], [gw / 2 * f, 0, b * f], [gw / 2 * f, arch ? gh - gw / 2 : gh, b * f], [gw / 2 * f, arch ? gh - gw / 2 : gh, -b * f], lay, s, o.t, 0.55); this.tiled([w / 2 * f, 0, (b + k) * f], [w / 2 * f, 0, -(b + k) * f], [w / 2 * f, h, -b * f], [w / 2 * f, h, b * f], lay, s, o.t, [0.68, 1]); }
      this.tiled([-w / 2, h, b], [w / 2, h, b], [w / 2, h, -b], [-w / 2, h, -b], lay, s, [1.08, 1.05, 1], 1);
      // 开着的门扇
      if (o.doors !== 0) for (const f of [1, -1]) this.at(gw / 2 * f * 0.96, 0, b * 0.15, f * -1.18, g => { g.quad([f > 0 ? -gw / 2 : 0, 0.002, 0], [f > 0 ? 0 : gw / 2, 0.002, 0], [f > 0 ? 0 : gw / 2, gh * (arch ? 0.80 : 0.97), 0], [f > 0 ? -gw / 2 : 0, gh * (arch ? 0.80 : 0.97), 0], M.door, [f > 0 ? 0.27 : 0.5, 0.98, f > 0 ? 0.5 : 0.8, 0.24], [0.92, 0.88, 0.84], 0.8, F_FLAT); });
      return this;
    }
    /** 垛墙一圈（矩形台顶） */
    crown(w, d, y, lay, t) { const go = (x0, z0, x1, z1) => { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.round(l / 0.052); for (let i = 0; i < n; i++) { const k = (i + 0.5) / n, a = Math.abs(x1 - x0) > 0.001; this.box(a ? 0.030 : 0.012, 0.026, a ? 0.012 : 0.030, lay, { x: x0 + (x1 - x0) * k, z: z0 + (z1 - z0) * k, y, t: mul(t || WHITE, 1.1), s: 0.12 }); } }; go(-w / 2, d / 2, w / 2, d / 2); go(-w / 2, -d / 2, w / 2, -d / 2); go(-w / 2, -d / 2, -w / 2, d / 2); go(w / 2, -d / 2, w / 2, d / 2); return this; }
    banner(x, y, z, w, h, o) { o = o || {}; const t = o.t || [1, 1, 1]; return this.quad([x - w / 2, y - h, z], [x + w / 2, y - h, z], [x + w / 2, y, z], [x - w / 2, y, z], 16 + C.banner, [0.355, 0.785, 0.645, 0.150], t, 1, F_FLAT | F_CLOTH); }

    // ---------------------------------------------------------------- 市、铺、营、田 --
    stall(w, d, h, cloth, o) {
      o = o || {}; const a = w / 2, b = d / 2; for (const x of [-a, a]) { this.post(x, b, 0, h * 0.88, 0.0036); this.post(x, -b, 0, h * 1.06, 0.0036); }
      const n = 5, sag = t => -0.010 * Math.sin(t * PI); for (let i = 0; i < n; i++) { const x0 = -a * 1.1 + w * 1.1 * i / n, x1 = -a * 1.1 + w * 1.1 * (i + 1) / n, s0 = sag(i / n), s1 = sag((i + 1) / n); this.quad([x0, h * 0.86 + s0, b * 1.25], [x1, h * 0.86 + s1, b * 1.25], [x1, h * 1.08 + s1, -b * 1.1], [x0, h * 1.08 + s0, -b * 1.1], M.cloth, [i / n, 0.9, (i + 1) / n, 0.05], cloth, [0.95, 1], F_FLAT); this.quad([x0, h * 0.86 + s0 - 0.012, b * 1.27], [x1, h * 0.86 + s1 - 0.012, b * 1.27], [x1, h * 0.86 + s1, b * 1.25], [x0, h * 0.86 + s0, b * 1.25], M.cloth, [i / n, 0.9, (i + 1) / n, 0.8], mul(cloth, 0.88), 1, F_FLAT); }
      this.box(w * 0.92, h * 0.34, d * 0.5, M.plank, { z: b * 0.35, s: 0.12, ao: [0.5, 0.85] }); this.card(-w * 0.22, h * 0.32, b * 0.30, w * 0.46, C.crates); this.card(w * 0.22, h * 0.32, b * 0.30, w * 0.46, (o.k || 0) & 1 ? C.sacks : C.crates); this.card(w * 0.40, 0, b * 1.15, w * 0.32, C.sacks); return this;
    }
    /** 铁匠铺：敞着的长棚，炉火、烟囱、铁砧。 */
    smithy(w, d, h, o) {
      o = o || {}; const n = Math.max(2, Math.round(w / h / 1.0)), a = w / 2, b = d / 2, R = Object.assign({ kind: 'gable', lay: M.thatch }, o.roof); this.box(w + 0.02, 0.036, d + 0.02, o.stone === undefined ? M.rubble : o.stone, { y: -0.03 });
      const y = 0.006, z = b * 0.25; this.face(-a, z, a, z, y, y + h, M.shop, n, o.wt, 0, F_LAMP); this.face(a, b, a, -b, y, y + h, M.plank, 1); this.face(a, -b, -a, -b, y, y + h, M.plank, n); this.face(-a, -b, -a, b, y, y + h, M.plank, 1); for (let i = 0; i <= n; i++) this.post(-a + w * i / n, b, y, y + h, 0.0052);
      this.roof(w, d, y + h, (b + 0.03) * 0.85, R);
      for (const f of o.fires || [-0.24]) { const x = w * f; this.box(0.052, h * 0.62, 0.05, M.rubble, { x, z: b * 0.5, s: 0.12 }); this.quad([x - 0.016, h * 0.12, b * 0.5 + 0.0265], [x + 0.016, h * 0.12, b * 0.5 + 0.0265], [x + 0.014, h * 0.46, b * 0.5 + 0.0265], [x - 0.014, h * 0.46, b * 0.5 + 0.0265], M.palace, [0.24, 0.50, 0.44, 0.36], [2, 1.1, 0.5], 1, F_FLAT | F_LAMP); this.fires.push(this.w([x, h * 0.28, b * 0.5 + 0.03])); this.box(0.040, h + (b + 0.03) * 0.85 + 0.03, 0.040, M.rubble, { x, z: -b * 0.25, s: 0.12 }); this.smokes.push(this.w([x, h * 1.2 + b * 0.85 + 0.06, -b * 0.25])); }
      this.card(w * 0.12, 0, b + 0.03, 0.075, C.anvil); this.card(w * 0.42, 0, b + 0.02, 0.07, C.sacks); return this;
    }
    tent(w, d, h, t) {
      const a = w / 2, b = d / 2, T = t || WHITE, R = [[-a, 0, b], [-a, 0, -b], [a, 0, -b], [a, 0, b]], y = h; this.quad(R[0], R[3], [a * 0.9, y, 0], [-a * 0.9, y, 0], M.cloth, [0, 1, w / 0.14, 0], T, [0.8, 1], F_FLAT); this.quad(R[2], R[1], [-a * 0.9, y, 0], [a * 0.9, y, 0], M.cloth, [0, 1, w / 0.14, 0], T, [0.8, 1], F_FLAT);
      this.quad(R[3], [a, 0, b * 0.12], [a * 0.9, y, 0], [a * 0.9, y, 0], M.cloth, [0, 1, 0.5, 0], mul(T, 0.92), [0.8, 1], F_FLAT); this.quad([a, 0, -b * 0.12], R[2], [a * 0.9, y, 0], [a * 0.9, y, 0], M.cloth, [0.5, 1, 1, 0], mul(T, 0.92), [0.8, 1], F_FLAT); this.quad([a * 0.98, 0, b * 0.14], [a * 0.98, 0, -b * 0.14], [a * 0.9, y * 0.96, 0], [a * 0.9, y * 0.96, 0], M.plank, [0.1, 0.4, 0.4, 0.1], [0.4, 0.32, 0.28], 0.4); this.quad(R[1], R[0], [-a * 0.9, y, 0], [-a * 0.9, y, 0], M.cloth, [0, 1, 1, 0], mul(T, 0.9), [0.8, 1], F_FLAT);
      this.post(a * 0.98, 0, 0, y + 0.008, 0.003); this.post(-a * 0.98, 0, 0, y + 0.008, 0.003); return this;
    }
    haystack(r, h) { this.poly(10, r, r * 1.08, 0, h * 0.42, M.thatch, { s: 0.16, ao: [0.65, 0.95] }); return this.polyRoof(10, r * 1.10, h * 0.42, h * 0.58, { lay: M.thatch, T: 0.16, lift: 0 }); }
    well(r) { this.poly(10, r, r * 0.96, -0.02, r * 1.0, M.rubble, { s: 0.10 }); this.poly(10, r * 0.70, r * 0.70, r * 0.55, r * 0.56, M.plank, { t: [0.3, 0.42, 0.5], top: M.plank, tt: [0.16, 0.30, 0.36] }); this.post(-r * 0.9, 0, 0, r * 2.6, 0.004); this.post(r * 0.9, 0, 0, r * 2.6, 0.004); return this.roof(r * 1.9, r * 1.2, r * 2.4, r * 0.9, { kind: 'gable', lay: M.plank, e: 0.014, horn: 0, T: 0.08 }); }
    cart(o) { o = o || {}; const wh = (x, z, r) => { for (const k of [1, -1]) this.quad([x - r, 0, z + 0.002 * k], [x + r, 0, z + 0.002 * k], [x + r, 2 * r, z + 0.002 * k], [x - r, 2 * r, z + 0.002 * k], 16 + C.target, [0.22, 0.72, 0.78, 0.20], [0.55, 0.42, 0.32], 1, F_FLAT); }; this.box(0.095, 0.018, 0.045, M.plank, { y: 0.026, s: 0.12 }); wh(-0.022, 0.026, 0.021); wh(-0.022, -0.026, 0.021); wh(0.03, 0.026, 0.017); wh(0.03, -0.026, 0.017); this.card(-0.01, 0.042, 0, 0.07, C.sacks); return this; }

    /** 一道竖着的薄墙（木栅、夯土、砖墙）：L 世界坐标 [x, z]，墙脚随地。 */
    fence(L, h, lay, o) {
      o = o || {}; const gy = o.gy || (() => 0), st = o.step || h, w = o.w || 0.008; let u = 0;
      for (let i = 0; i + 1 < L.length; i++) {
        const a = L[i], b = L[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / st)), nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
        for (let j = 0; j < n; j++) {
          const p = [a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n], q = [a[0] + (b[0] - a[0]) * (j + 1) / n, a[1] + (b[1] - a[1]) * (j + 1) / n], y0 = gy(...p), y1 = gy(...q), P = (r, k, y) => [r[0] + nx * k, y, r[1] + nz * k], uv = o.s ? [u / o.s / FINE(lay), h / o.s / FINE(lay), (u + l / n) / o.s / FINE(lay), 0] : [0, 1, 1, 0.01]; u += l / n;
          if (o.card !== undefined) { this.quad(P(p, 0, y0 - 0.004), P(q, 0, y1 - 0.004), P(q, 0, y1 + h), P(p, 0, y0 + h), 16 + o.card, o.uv || [0.055, 0.83, 0.945, 0.28], o.t, [0.85, 1], F_FLAT); continue; }
          this.quad(P(p, w, y0 - 0.02), P(q, w, y1 - 0.02), P(q, w, y1 + h), P(p, w, y0 + h), lay, uv, o.t, [0.66, 1]); this.quad(P(q, -w, y1 - 0.02), P(p, -w, y0 - 0.02), P(p, -w, y0 + h), P(q, -w, y1 + h), lay, uv, o.t, [0.6, 0.95]);
          if (o.cope !== undefined) { const c = w + 0.010; this.quad(P(p, c, y0 + h - 0.004), P(q, c, y1 + h - 0.004), P(q, 0, y1 + h + 0.014), P(p, 0, y0 + h + 0.014), o.cope, [0, 1, l / n / 0.066, 0.86], o.ct, 1); this.quad(P(q, -c, y1 + h - 0.004), P(p, -c, y0 + h - 0.004), P(p, 0, y0 + h + 0.014), P(q, 0, y1 + h + 0.014), o.cope, [0, 1, l / n / 0.066, 0.86], o.ct, 1); } else this.quad(P(p, w, y0 + h), P(q, w, y1 + h), P(q, -w, y1 + h), P(p, -w, y0 + h), lay, [0, 0.12, 1, 0.06], o.t, 0.9);
        }
      }
      return this;
    }
    /** 一块田：四角（世界 [x, z]），一行一行种上去。 */
    crops(q, k, o) {
      o = o || {}; const gy = o.gy || (() => 0), L = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], d = Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]), n = Math.max(2, Math.round(d / (o.row || 0.050))), h = o.h || 0.045;
      for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, a = L(q[0], q[3], t), b = L(q[1], q[2], t), l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.round(l / (h * 2.1))); for (let j = 0; j < m; j++) { const p = L(a, b, (j + 0.04) / m), r = L(a, b, (j + 0.96) / m), y = gy(...p) - 0.003, y1 = gy(...r) - 0.003, v = k === C.wheat ? [0.02, 0.86, 0.96, 0.44] : [0.02, 0.80, 0.98, 0.40], g = 0.90 + 0.2 * (((i * 7 + j * 13) % 10) / 10); const nx = -(b[1] - a[1]) / l * h * 0.52, nz = (b[0] - a[0]) / l * h * 0.52, T = mul(o.t || WHITE, g);
        // 一行两片，靠在一起：平看是一排苗，俯看也盖得住地
        for (const e of [1, -1]) this.quad([p[0] + nx * e, y, p[1] + nz * e], [r[0] + nx * e, y1, r[1] + nz * e], [r[0] - nx * e * 0.25, y1 + h, r[1] - nz * e * 0.25], [p[0] - nx * e * 0.25, y + h, p[1] - nz * e * 0.25], 16 + k, v, T, [0.62, 1.0], F_FLAT); } }
      return this;
    }
    /** 永远朝着镜头的立牌（树、石、杂物）。w = 宽（格子是方的）。 */
    card(x, y, z, w, k, o) { o = o || {}; const p = this.w([x, y, z]); this.K.push([p[0], p[1], p[2], w, k, this.zone, o.sway === undefined ? (k < 6 ? 1 : 0) : o.sway, o.t || WHITE, o.flip ? 1 : 0]); return this; }

    append(g) { const o = this.P.length / 3; for (const k of ['P', 'N', 'U', 'L', 'C', 'K', 'smokes', 'fires']) for (const v of g[k]) this[k].push(v); for (const i of g.I) this.I.push(i + o); return this; }
    get tris() { return this.I.length / 3; }
    /** 交给显卡。 */
    mesh() {
      const g = new THREE.BufferGeometry(), n = this.P.length / 3; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.N, v => Math.round(v * 127)), 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.U), 2)); g.setAttribute('lz', new THREE.BufferAttribute(new Uint8Array(this.L), 4)); g.setAttribute('tone', new THREE.BufferAttribute(new Uint8Array(this.C), 4, true)); g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(this.I) : new Uint16Array(this.I), 1));
      const K = this.K, c = new THREE.InstancedBufferGeometry(); c.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3)); c.setIndex([0, 1, 2, 2, 1, 3]); c.instanceCount = K.length;
      const B = (f, s) => new THREE.InstancedBufferAttribute(new Float32Array(K.flatMap(f)), s); c.setAttribute('at', B(k => k.slice(0, 4), 4)); c.setAttribute('op', B(k => [k[4], k[5], k[6], k[8]], 4)); c.setAttribute('ct', B(k => k[7], 3));
      return { solid: g, cards: c };
    }
  }
  SG.CityKit3 = { Geo, M, C, F_LAMP, F_FLAT, F_CLOTH };
})();

;
/* ==== js/city3d.js ==== */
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

;
/* ==== js/city3d-lands.js ==== */
'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 立体的城：各地的样子

   城的布局各处一样（js/city3d.js），这里只说每一套（罗马、波斯、阿拉伯、西域、天竺、南海、三韩、倭、草原、北地、阿非利加）
   墙用什么料、屋顶是什么形、殿、塔、门、民居长什么样。没写的就用中原的做法。
   料的十六格每套各画一张，次序相同而内容不同（见各套开头的注）。
   ========================================================================== */
(function () {
  const SG = window.SG; if (!SG || !SG.City3D) return;
  const { M, C } = SG.CityKit3, S = SG.City3D.STYLE, K = SG.City3D.kit, PI = Math.PI, W1 = [1, 1, 1], LT = [1.14, 1.12, 1.08];
  const all = (a, b, c) => [a, b === undefined ? a : b, c === undefined ? (b === undefined ? a : b) : c];
  /** 平直的坡顶：不翘角、不凹、没有鸱吻。 */
  const flatR = (lay, o) => Object.assign({ lay, lift: 0, sag: 0.06, horn: 0, e: 0.028 }, o);
  const deck = (lay, o) => Object.assign({ kind: 'flat', lay, e: 0.01, par: 0.014 }, o);
  const four = (fn) => { for (const a of [-1, 1]) for (const b of [-1, 1]) fn(a, b); };
  /** 木架望楼：四条斜腿，上面一间小屋。 */
  function watch(G, h, w, roof, face, legs) { four((a, b) => G.beam([a * w * 1.25, -0.04, b * w * 1.25], [a * w * 0.9, h, b * w * 0.9], 0.0075, M.plank, W1)); if (legs !== 0) for (const y of [0.34, 0.68]) { const q = w * (1.25 - 0.35 * y); for (const k of [1, -1]) { G.beam([-q, h * y, q * k], [q, h * y, q * k], 0.0045, M.plank, W1); G.beam([q * k, h * y, -q], [q * k, h * y, q], 0.0045, M.plank, W1); } } G.box(w * 2.5, 0.012, w * 2.5, M.plank, { y: h, s: 0.1 }); G.poly(4, w * 0.98, w * 0.98, h + 0.01, h + 0.085, face === undefined ? M.plank : face, { fl: 1 }); G.polyRoof(4, w * 1.5, h + 0.085, w * 1.25, roof); }
  /** 方塔：实心墙身，顶上垛口。 */
  function keep(G, w, h, lay, o) { o = o || {}; G.box(w, h, w, lay, { y: -0.04, batter: o.batter || 0.008, s: 0.13, t: o.t }); if (o.crown !== 0) G.crown(w - (o.batter || 0.008) * 2 + 0.014, w - (o.batter || 0.008) * 2 + 0.014, h - 0.04, lay, o.t); for (const y of o.wins || []) for (let i = 0; i < 4; i++) G.at(0, 0, 0, i * PI / 2, g => g.quad([-0.012, y, w / 2 + 0.001], [0.012, y, w / 2 + 0.001], [0.010, y + 0.034, w / 2 - 0.002], [-0.010, y + 0.034, w / 2 - 0.002], M.win, [0.36, 0.60, 0.64, 0.30], [0.8, 0.75, 0.7], 0.8, 3)); }
  /** 门洞两边各立一座塔。 */
  function towers(G, x, z, fn) { for (const k of [-1, 1]) G.at(k * x, 0, z, 0, g => fn(g, k)); }
  /** 墙上贴一块金色浮雕。 */
  const relief = (G, x, y, z, w, o) => { const b = G.rbox || [0.05, 0.2, 0.95, 0.8], h = w * (b[3] - b[1]) / (b[2] - b[0]); G.quad([x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z], 16 + C.hedge, [b[0], b[3], b[2], b[1]], (o && o.t) || W1, 1, 2); };
  const flags = (G, L, w, h, z) => { if (L > 1) for (const x of [-1, 1]) G.banner(x * w, h, z, 0.075, 0.15); };
  const beasts = (G, x, z, lay, st) => { for (const k of [-1, 1]) (st.beast || K.lion)(G, k * x, z, lay); };
  const stairs = (G, w, z, lay) => G.steps(w, 0.012, z, lay);

  // ---------------------------------------------------------------- 罗马 --  瓦、橙瓦、红瓦、白石镀金；柱是白大理石
  { const MA = [1.52, 1.50, 1.45], TC = [0.80, 0.90, 0.98];
    S.rome = {
      roof: [flatR(0, { T: 0.066, kind: 'hip', th: 0.009, t: TC }), flatR(1, { kind: 'hip', t: TC }), flatR(1, { kind: 'hip', t: TC })], fine: all(flatR(1, { t: TC })), tower: [flatR(0, { T: 0.066, t: TC }), flatR(1, { kind: 'hip', T: 0.055, t: TC }), flatR(1, { kind: 'hip', T: 0.055, t: TC })], face: [M.plank, M.palace, M.palace], stone: [M.rubble, M.block, M.block], relief: 1, cloths: [[1.0, 0.96, 0.88], [0.96, 0.90, 0.78], [0.86, 0.44, 0.36], [1.0, 0.96, 0.88], [0.90, 0.80, 0.62]], tentT: [0.92, 0.46, 0.32],
      // 罗马的墙塔：石砌圆塔，雉堞里一圈拱窗，低低的瓦顶
      turret(G, L, r, h, big) { const lay = [M.rubble, M.block, M.block][L - 1], y = h + (big ? 0.075 : 0.045); G.tube(r * 1.08, r, y, lay, { crown: 1 }); if (big) { G.poly(12, r * 0.70, r * 0.70, y - 0.02, y + 0.075, L === 1 ? M.plank : M.win, { fl: 1 }); G.poly(12, r * 0.74, r * 0.74, y + 0.070, y + 0.084, M.block, { t: MA }); G.polyRoof(12, r * 0.90, y + 0.084, r * 0.42, flatR(1, { t: TC, lift: 0, horn: 0, T: 0.05 })); } if (L > 1) for (const a of big ? [0, PI / 2] : [0]) G.at(Math.sin(a) * r * 1.08, 0, Math.cos(a) * r * 1.08, a, g => g.banner(0, h * 0.94, 0.004, 0.065, 0.15)); },
      gate(G, L, w, h, st) {
        if (L === 1) return K.gate(G, L, w, h, st);
        if (L === 2) { const H = h * 1.22; for (const k of [-1, 1]) G.at(k * 0.105, 0, 0, 0, g => g.portal(0.212, H, 0.22, 0.12, 0.17, true, M.block, {})); G.crown(0.43, 0.22, H, M.block); towers(G, 0.285, 0, (g, k) => { g.box(0.15, H + 0.05, 0.26, M.block, { y: -0.03, batter: 0.006 }); g.at(0, H + 0.02, 0, 0, q => q.house(0.15, 0.22, 0.072, { base: 0.004, plinth: M.block, roof: st.tower[1], rh: 0.05 })); }); flags(G, L, 0.205, H * 0.9, 0.135); stairs(G, 0.34, 0.14, M.block); beasts(G, 0.25, 0.22, M.block, st); return; }
        const H = h * 1.42; G.portal(0.46, H, 0.26, 0.20, 0.27, true, M.block, { t: MA, doors: 0 }); for (const k of [-1, 1]) { G.box(0.15, H, 0.29, M.block, { x: k * 0.295, y: -0.02, t: MA, batter: 0.004 }); for (const x of [0.13, 0.355]) { G.post(k * x, 0.158, 0.03, H * 0.86, 0.013, MA, M.palace, 8); G.box(0.036, 0.034, 0.036, M.block, { x: k * x, z: 0.158, y: 0, t: MA }); } relief(G, k * 0.245, H * 0.52, 0.148, 0.12); G.banner(k * 0.245, H * 0.42, 0.150, 0.07, 0.14); }
        G.box(0.79, 0.022, 0.36, M.block, { y: H * 0.86, t: [1.62, 1.60, 1.54] }); G.box(0.76, 0.025, 0.31, M.block, { y: H - 0.02, t: [1.62, 1.60, 1.54] }); G.box(0.72, 0.13, 0.27, M.block, { y: H, t: MA }); G.box(0.76, 0.018, 0.31, M.block, { y: H + 0.13, t: [1.62, 1.60, 1.54] }); relief(G, 0, H + 0.068, 0.138, 0.26); for (const x of [-0.33, 0.33, -0.11, 0.11]) G.lathe([[0.010, H + 0.146], [0.013, H + 0.165], [0.008, H + 0.185], [0.0105, H + 0.197], [0.001, H + 0.208]].map(p => p), 6, M.gold, { s: 0.2, t: [1.3, 1.1, 0.6] }) && 0; stairs(G, 0.30, 0.16, M.block); beasts(G, 0.19, 0.24, M.block, st);
      },
      palace(G, L, st) {
        if (L === 1) { G.hall(0.40, 0.18, 0.085, { plat: 0.035, face: M.win, stone: M.rubble, roof: flatR(1, { kind: 'hip', t: TC }), cols: 1, ct: MA, rh: 0.075, pw: 0.045 }); return; }
        if (L === 2) { G.temple(0.62, 0.34, 0.135, { t: MA, nx: 7, nz: 4, roof: { lay: 1, t: TC }, rh: 0.10 }); return; }
        G.box(1.10, 0.07, 0.66, M.block, { y: -0.02, t: MA }); G.at(-0.04, 0.045, -0.03, 0, g => g.temple(0.66, 0.40, 0.16, { t: MA, nx: 8, nz: 5, roof: { lay: 1, t: TC }, rh: 0.12, r: 0.011 })); for (const k of [-1, 1]) G.at(-0.04 + k * 0.42, 0.045, 0.12, 0, g => g.temple(0.16, 0.22, 0.085, { t: MA, nx: 2, nz: 3, roof: { lay: 1, t: TC }, rh: 0.045, r: 0.007, steps: 0, plat: 0.02 })); relief(G, -0.04, 0.045 + 0.036 + 0.19 + 0.038, 0.216, 0.13);
      },
      // 大竞技场：三层拱廊的圆场（只在最高一级，立在山腰）
      extra(put, L, H, Q) { if (L < 3) return; const p = Q(3.44, 2.20); put('houses', p[0], p[1], SG.City3D.YAW, 0.52, 0.42, 0.3, G => { for (let i = 0; i < 3; i++) { const r = 0.215 - i * 0.004, y = i * 0.075; for (let j = 0; j < 20; j++) { const a = (j - 0.5) / 20 * 2 * PI, b = (j + 0.5) / 20 * 2 * PI, P = q => [Math.sin(q) * r * 1.15, Math.cos(q) * r * 0.92]; const u = P(a), v = P(b); G.quad([u[0], y, u[1]], [v[0], y, v[1]], [v[0], y + 0.068, v[1]], [u[0], y + 0.068, u[1]], M.shop, [0.02, 1, 0.98, 0.02], [1.35, 1.35, 1.35], 0.92, 1); G.quad([u[0] * 1.03, y + 0.066, u[1] * 1.03], [v[0] * 1.03, y + 0.066, v[1] * 1.03], [v[0] * 1.03, y + 0.076, v[1] * 1.03], [u[0] * 1.03, y + 0.076, u[1] * 1.03], M.block, [0, 0.2, 0.3, 0.12], MA, 1); G.quad([v[0] * 0.98, y + 0.076, v[1] * 0.98], [u[0] * 0.98, y + 0.076, u[1] * 0.98], [u[0] * 1.03, y + 0.076, u[1] * 1.03], [v[0] * 1.03, y + 0.076, v[1] * 1.03], M.block, [0, 0.2, 0.3, 0.12], MA, 1); if (i === 2) { const e = 0.45; G.quad([v[0], y + 0.076, v[1]], [u[0], y + 0.076, u[1]], [u[0] * e, 0.03, u[1] * e], [v[0] * e, 0.03, v[1] * e], M.block, [0, 0, 0.35, 0, 0.2, 1.4, 0, 1.4], MA, [1, 0.7]); G.quad([u[0] * e, 0.031, u[1] * e], [v[0] * e, 0.031, v[1] * e], [0, 0.031, 0], [0, 0.031, 0], M.earth, [0, 0, 0.3, 0, 0.2, 0.2, 0, 0.2], W1, 0.8); } } } }, M.block); },
      academy(G, L) { if (L === 1) return watch(G, 0.30, 0.052, flatR(0, { T: 0.06 })); G.box(0.20, 0.17, 0.20, M.block, { y: -0.03, batter: 0.006, t: MA }); G.crown(0.20, 0.20, 0.14, M.block, MA); G.lathe([[0.070, 0.14], [0.062, 0.40], [0.074, 0.405], [0.074, 0.418], [0.050, 0.42], [0.046, L > 2 ? 0.52 : 0.47], [0.056, L > 2 ? 0.525 : 0.475], [0.056, L > 2 ? 0.535 : 0.485]], 12, M.block, { t: MA }); const y = L > 2 ? 0.535 : 0.485; G.columns(0.056, 0.056, y, y + 0.05, 2, 2, 0.004, { t: MA, cap: 0 }); G.dome(0.046, 0.034, y + 0.05, L > 2 ? M.gold : M.tile, { t: L > 2 ? [1.3, 1.1, 0.6] : W1 }); G.fires.push(G.w([0, y + 0.02, 0])); },
      belfry(G, L) { G.temple(0.17, 0.13, 0.072, { t: MA, nx: 4, nz: 3, roof: { lay: 1, t: TC }, rh: 0.045, r: 0.0062, plat: 0.022 }); },
    }; }

  // ---------------------------------------------------------------- 波斯 --  泥平顶、砖、绿松石琉璃、金穹
  { const dm = [M.thatch, M.block, M.jade], cr = (L) => (L > 2 ? M.jade : M.block);
    S.persia = {
      wall: [M.rubble, M.block, M.block], band: M.jade, merlon: [0, 1, 1], roof: [deck(0, { par: 0.016 }), deck(0, { par: 0.016 }), deck(0, { par: 0.016, tt: [0.9, 0.95, 1] })], fine: all(deck(M.block)), tower: [deck(0, { dome: 0, dh: 0.9, tip: 0 }), deck(M.block, { dome: M.block, domes: 3, dh: 0.8, tip: 0.02 }), deck(M.block, { dome: M.jade, domes: 3, dh: 0.9, tip: 0.05, on: 0.4 })], face: [M.plank, M.plank, M.palace], stone: [M.rubble, M.block, M.block], home: all([M.win, M.door]), relief: 1, cloths: [[0.80, 0.36, 0.28], [0.98, 0.92, 0.80], [0.36, 0.52, 0.74], [0.92, 0.66, 0.30], [0.80, 0.36, 0.28]], tentT: [1.0, 0.86, 0.78],
      house(G, L, w, d, h, two, st, rnd) { const q = rnd(); G.house(w, d, h, { win: M.win, door: M.door, plinth: M.rubble, roof: deck(0, { par: 0.012, domes: q < 0.45 ? (w > 0.2 ? 2 : 1) : 0, dome: L > 2 && q < 0.2 ? M.jade : 0 }) }); if (two || q > 0.8) G.at(w * 0.22, h + 0.016, -d * 0.08, 0, g => g.house(w * 0.5, d * 0.7, h * (two ? 0.85 : 1.1), { base: 0.002, win: M.win, door: M.win, plinth: 0, roof: deck(0, { par: 0.010, domes: two ? 1 : 0, dome: L > 2 ? M.jade : 0 }) })); },
      gate(G, L, w, h, st) {
        const lay = st.wall[L - 1]; if (L === 1) { G.portal(0.50, h * 1.28, 0.17, 0.17, 0.165, true, lay, { batter: 0.016 }); G.crown(0.50, 0.17, h * 1.28, lay); return; }
        if (L === 2) { const H = h * 1.12; G.portal(0.42, H, 0.18, 0.18, 0.20, true, lay, {}); G.crown(0.42, 0.18, H, lay); towers(G, 0.27, 0.03, g => g.tube(0.105, 0.092, H * 1.10, lay, { crown: 1 })); stairs(G, 0.26, 0.12, M.block); beasts(G, 0.18, 0.20, M.block, st); return; }
        const H = h * 1.34; G.portal(0.44, H, 0.24, 0.21, 0.25, true, M.jade, { s: 0.16 }); G.box(0.50, 0.05, 0.28, M.jade, { y: H, s: 0.16 }); G.crown(0.50, 0.28, H + 0.05, M.jade); G.quad([-0.215, H * 0.86, 0.126], [0.215, H * 0.86, 0.126], [0.215, H * 0.97, 0.124], [-0.215, H * 0.97, 0.124], M.gold, [0, 0.6, 3, 0.2], [1.2, 1.05, 0.8], 1); towers(G, 0.30, 0, (g, k) => { g.box(0.15, H * 0.88, 0.27, M.block, { y: -0.03, batter: 0.004 }); g.box(0.154, H * 0.14, 0.274, M.jade, { y: H * 0.68, s: 0.16 }); g.crown(0.15, 0.27, H * 0.88 - 0.03, M.jade); relief(g, 0, H * 0.45, 0.138, 0.13); g.dome(0.05, 0.05, H * 0.88 - 0.03, M.gold, { on: 0.5, tip: 0.04, t: [1.2, 1.05, 0.8] }); }); stairs(G, 0.30, 0.15, M.block); beasts(G, 0.20, 0.23, M.gold, st);
      },
      palace(G, L) {
        if (L === 1) { G.box(0.44, 0.08, 0.34, M.rubble, { y: -0.04 }); G.at(0, 0.035, 0, 0, g => { g.hall(0.34, 0.24, 0.09, { plat: 0, face: M.plank, roof: deck(0), pw: 0 }); g.dome(0.108, 0.080, 0.105, 0, { tip: 0.02 }); }); return; }
        if (L === 2) { G.box(0.86, 0.08, 0.46, M.block, { y: -0.03 }); G.at(0, 0.045, 0, 0, g => { g.steps(0.16, 0.045, 0.23, M.block); g.hall(0.78, 0.22, 0.10, { plat: 0, face: M.plank, roof: deck(M.block, { domes: 0, crown: M.block }) }); g.at(0, 0, 0.02, 0, q => { q.box(0.24, 0.20, 0.27, M.block, { y: 0 }); q.quad([-0.075, 0.0, 0.1365], [0.075, 0, 0.1365], [0.075, 0.165, 0.1365], [-0.075, 0.165, 0.1365], M.palace, [0.18, 0.98, 0.82, 0.22], [1.05, 0.9, 0.75], 0.9, 1); q.crown(0.24, 0.27, 0.20, M.block); q.dome(0.085, 0.065, 0.20, M.block, { tip: 0.03 }); }); for (const k of [-1, 1]) g.at(k * 0.27, 0.115, 0, 0, q => q.dome(0.068, 0.046, 0, M.block, { tip: 0.015 })); }); return; }
        G.box(1.12, 0.085, 0.72, M.block, { y: -0.03 }); G.at(0, 0.055, 0, 0, g => { g.steps(0.22, 0.055, 0.36, M.block); g.rail(1.10, 0.70, 0, M.block, [1.2, 1.1, 0.9], 0.24); g.hall(0.98, 0.30, 0.12, { plat: 0, face: M.palace, roof: deck(M.jade, { crown: M.jade }) }); for (const k of [-1, 1]) for (const x of [0.22, 0.40]) g.at(k * x, 0.135, 0, 0, q => q.dome(0.070, 0.070, 0, M.jade, { on: 0.5, tip: 0.05 })); g.box(0.36, 0.30, 0.38, M.jade, { y: 0, s: 0.16 }); g.quad([-0.13, 0, 0.1915], [0.13, 0, 0.1915], [0.13, 0.27, 0.1915], [-0.13, 0.27, 0.1915], M.palace, [0.0, 1, 1, 0.0], W1, 0.95, 1); g.box(0.40, 0.022, 0.42, M.gold, { y: 0.30, s: 0.1 }); g.lathe([[0.135, 0.32], [0.130, 0.385]], 14, M.jade, { s: 0.1 }); g.dome(0.142, 0.155, 0.385, M.gold, { on: 0.6, tip: 0.10, t: [1.15, 1.02, 0.8] }); for (const k of [-1, 1]) g.at(k * 0.52, 0, 0.16, 0, q => { q.lathe([[0.034, 0], [0.028, 0.34], [0.040, 0.345], [0.040, 0.360], [0.022, 0.362], [0.022, 0.40]], 10, M.jade, { s: 0.1 }); q.dome(0.027, 0.035, 0.40, M.gold, { on: 0.5, tip: 0.035 }); }); });
      },
      academy(G, L) { if (L === 1) return keep(G, 0.13, 0.46, M.rubble, { batter: 0.018, wins: [0.36] }); if (L === 2) { G.tube(0.10, 0.085, 0.34, M.block, { crown: 1 }); G.lathe([[0.064, 0.35], [0.060, 0.44]], 10, M.plank, { rep: 5, s: 0.1 }); G.dome(0.066, 0.055, 0.44, M.block, { tip: 0.02 }); return; } G.box(0.26, 0.10, 0.26, M.block, { y: -0.04 }); const P = []; for (let i = 0; i < 7; i++) { const r = 0.115 - i * 0.0145; P.push([r, 0.06 + i * 0.082], [r - 0.006, 0.06 + i * 0.082 + 0.070], [r - 0.012, 0.06 + (i + 1) * 0.082]); } G.lathe(P, 14, M.block, { s: 0.10 }); G.dome(0.022, 0.030, 0.63, M.gold, { on: 0.5, tip: 0.05 }); },
      turret(G, L, r, h, big) { const lay = [M.rubble, M.block, M.block][L - 1]; G.tube(r * 1.10, r, h + (big ? 0.07 : 0.03), lay, { crown: 1 }); if (L > 2) G.lathe([[r * 1.04, h * 0.72], [r * 1.03, h * 0.86]], 12, M.jade, { s: 0.1 }); if (big) { const y = h + 0.085; G.lathe([[r * 0.72, y], [r * 0.70, y + 0.07]], 10, M.plank, { rep: 6, s: 0.1, fl: 1 }); G.dome(r * 0.76, r * 0.62, y + 0.07, dm[L - 1], { tip: L > 1 ? 0.03 : 0, on: L > 2 ? 0.4 : 0 }); if (L > 1) for (const a of [0, 0.8, -0.8]) G.at(Math.sin(a) * r * 1.08, 0, Math.cos(a) * r * 1.08, a, g => g.banner(0, h * 0.92, 0.004, 0.07, 0.17)); } else if (L > 2) G.dome(r * 0.6, r * 0.55, h + 0.045, M.gold, { on: 0.4, tip: 0.03 }); },
      belfry(G, L) { G.box(0.15, 0.13, 0.15, M.block, { y: -0.03 }); G.crown(0.15, 0.15, 0.10, M.block); G.dome(0.062, 0.055, 0.10, L > 2 ? M.jade : M.block, { tip: 0.03, on: L > 2 ? 0.4 : 0 }); },
    }; }

  // ---------------------------------------------------------------- 阿拉伯 --  棕叶平顶、砂岩板、雕花砂岩、鎏金砂岩
  S.arab = {
    wall: [M.rubble, M.block, M.block], merlon: [1, 1, 1], roof: [deck(0, { par: 0, e: 0.014 }), deck(1, { par: 0.014 }), deck(1, { crown: M.block, par: 0.006 })], fine: [deck(0), deck(M.jade, { crown: M.block }), deck(M.gold, { crown: M.block })], tower: [deck(0, { par: 0 }), deck(1, { crown: M.block }), deck(M.jade, { crown: M.block })], face: [M.plank, M.palace, M.palace], stone: [M.rubble, M.block, M.block], relief: 1, cloths: [[0.38, 0.32, 0.30], [0.96, 0.90, 0.78], [0.80, 0.34, 0.28], [0.36, 0.48, 0.66], [0.92, 0.72, 0.42]], tentT: [0.36, 0.32, 0.30],
    house(G, L, w, d, h, two, st, rnd) { const q = rnd(), k = L > 1 && q < 0.5; G.house(w, d, h, { win: M.win, door: M.door, plinth: M.rubble, roof: deck(L > 1 ? 1 : 0, { par: 0.012 }) }); if (two || k) G.at(w * (q < 0.25 ? 0.2 : -0.2), h + 0.014, 0, 0, g => { const H = h * (two ? 1.7 : 0.95); g.house(w * 0.55, d * 0.9, H / (two ? 2 : 1), { base: 0.002, win: M.win, door: M.win, plinth: 1, roof: deck(1, { par: two ? 0 : 0.012, crown: two ? undefined : M.block }) }); if (two) g.at(0, H / 2 + 0.006, 0, 0, z => z.house(w * 0.52, d * 0.86, H / 2, { base: 0.002, win: M.win, door: M.win, plinth: 1, roof: deck(1, { par: 0.004, crown: M.block }) })); }); },
    gate(G, L, w, h, st) {
      const lay = st.wall[L - 1]; if (L === 1) { towers(G, 0.175, 0, g => { g.box(0.15, h * 1.12, 0.19, lay, { y: -0.03, batter: 0.014 }); g.crown(0.125, 0.165, h * 1.12 - 0.03, lay); }); for (const y of [0.72, 0.92]) G.box(0.24, 0.018, 0.20, M.plank, { y: h * y, s: 0.1 }); for (const x of [-0.09, 0.09]) G.post(x, 0.085, 0, h * 0.95, 0.009); return; }
      if (L === 2) { const H = h * 1.2; G.portal(0.50, H, 0.22, 0.19, 0.21, true, lay, { batter: 0.014 }); G.box(0.53, 0.014, 0.25, M.jade, { y: H * 0.88, s: 0.12 }); G.crown(0.50, 0.22, H, lay); flags(G, L, 0.17, H * 0.80, 0.128); stairs(G, 0.28, 0.14, lay); beasts(G, 0.19, 0.22, lay, st); return; }
      const H = h * 1.22; for (const k of [-1, 1]) G.at(k * 0.125, 0, 0, 0, g => g.portal(0.252, H, 0.24, 0.15, 0.22, true, M.block, {})); towers(G, 0.33, 0, g => { g.box(0.16, H + 0.05, 0.28, M.block, { y: -0.02, batter: 0.006 }); g.post(0, 0.146, 0.02, H * 0.86, 0.013, W1, M.palace, 6); g.crown(0.16, 0.28, H + 0.03, M.block); }); G.box(0.52, 0.026, 0.27, M.gold, { y: H * 0.90, s: 0.12 }); G.box(0.50, 0.055, 0.25, M.jade, { y: H, s: 0.12 }); G.crown(0.50, 0.25, H + 0.055, M.block); flags(G, L, 0.33, H * 0.86, 0.152); stairs(G, 0.40, 0.15, M.block); beasts(G, 0.27, 0.24, M.block, st);
    },
    palace(G, L) {
      if (L === 1) { G.temple(0.36, 0.24, 0.10, { stone: M.rubble, nx: 4, nz: 3, flat: 1, r: 0.0085, frieze: M.plank }); return; }
      if (L === 2) { for (let i = 0; i < 2; i++) G.box(0.80 - i * 0.12, 0.05, 0.50 - i * 0.10, M.block, { y: -0.03 + i * 0.045 }); G.at(0, 0.065, 0, 0, g => g.temple(0.58, 0.32, 0.13, { nx: 7, nz: 4, flat: 1, crown: M.block, frieze: M.jade })); return; }
      for (let i = 0; i < 3; i++) G.box(1.12 - i * 0.12, 0.045, 0.74 - i * 0.10, M.block, { y: -0.03 + i * 0.040 }); G.steps(0.24, 0.09, 0.27, M.block); G.at(0, 0.093, 0, 0, g => { g.temple(0.74, 0.42, 0.17, { nx: 9, nz: 5, flat: 1, crown: M.gold, frieze: M.gold, r: 0.0115, t: [1.12, 1.08, 0.98] }); g.at(0, 0.255, 0, 0, q => q.hall(0.40, 0.18, 0.06, { plat: 0, face: M.palace, roof: deck(M.gold, { crown: M.block }) })); });
    },
    academy(G, L) { if (L === 1) return keep(G, 0.13, 0.46, M.rubble, { batter: 0.020, wins: [0.34] }); if (L === 2) return keep(G, 0.16, 0.56, M.block, { batter: 0.010, wins: [0.14, 0.24, 0.34, 0.44] }); let y = -0.03; for (let i = 0; i < 4; i++) { const w = 0.27 - i * 0.052, h = 0.13; G.at(0, y, 0, 0, g => { g.box(w, h, w, M.block, { batter: 0.008 }); g.crown(w - 0.004, w - 0.004, h, M.block); }); y += h; } G.at(0, y, 0, 0, g => { g.box(0.07, 0.07, 0.07, M.gold, { s: 0.1 }); g.dome(0.034, 0.032, 0.07, M.gold, { tip: 0.04 }); }); },
    turret(G, L, r, h, big) { const lay = [M.rubble, M.block, M.block][L - 1]; G.box(r * 2.05, h + (big ? 0.11 : 0.05), r * 2.05, lay, { y: -0.04, batter: 0.012 }); G.crown(r * 2 - 0.005, r * 2 - 0.005, h + (big ? 0.07 : 0.01), lay); if (big && L > 1) { G.at(0, h + 0.07, 0, 0, g => g.hall(r * 1.1, r * 1.1, 0.07, { plat: 0, face: M.win, roof: deck(L > 2 ? M.gold : 1, { crown: M.block }) })); G.banner(0, h * 0.92, r * 1.03, 0.08, 0.17); } },
    belfry(G, L) { keep(G, 0.12, 0.36, M.block, { wins: [0.12, 0.22] }); },
  };

  // ---------------------------------------------------------------- 西域 --  苇泥平顶、泥平顶、绿琉璃瓦、金穹
  S.silk = {
    wall: [M.rubble, M.block, M.block], merlon: [0, 1, 1], roof: [deck(0, { par: 0, e: 0.014 }), deck(1, { par: 0.013 }), deck(1, { par: 0.013 })], fine: [deck(0), deck(1), { lay: M.jade }], tower: [deck(0, { par: 0 }), deck(1, { par: 0.012 }), { lay: M.jade, dome: M.gold, dh: 0.8, on: 0.4, tip: 0.04 }], face: [M.plank, M.plank, M.palace], stone: [M.rubble, M.block, M.block], relief: 1, cloths: [[0.80, 0.30, 0.26], [0.36, 0.50, 0.74], [0.96, 0.90, 0.80], [0.90, 0.62, 0.30], [0.80, 0.30, 0.26]], yurts: 1,
    house(G, L, w, d, h, two, st, rnd) { const q = rnd(); G.house(w, d, h, { win: M.win, door: M.door, plinth: M.rubble, roof: deck(L > 1 ? 1 : 0, { par: L > 1 ? 0.012 : 0, e: 0.014 }) }); if (two || q < 0.35 && L > 1) G.at(-w * 0.2, h + 0.014, -d * 0.06, 0, g => g.house(w * 0.55, d * 0.8, h * 0.9, { base: 0.002, win: M.win, door: M.win, plinth: 1, roof: L > 2 && q < 0.4 ? { lay: M.jade, kind: 'xie', lift: 0.012, e: 0.02 } : deck(1, { par: 0.012, domes: L > 2 && q < 0.7 ? 1 : 0, dome: M.gold }) })); else if (q > 0.6) { G.at(w * 0.62, 0, 0.02, 0, g => { four((a, b) => g.post(a * 0.03, b * 0.03, 0, h * 0.8, 0.003)); g.box(0.075, 0.010, 0.075, 0, { y: h * 0.8, s: 0.1, t: [0.7, 0.9, 0.55] }); }); } },
    gate(G, L, w, h, st) {
      const lay = st.wall[L - 1]; if (L === 1) { towers(G, 0.19, 0, g => g.box(0.17, h * 1.06, 0.19, lay, { y: -0.03, batter: 0.012 })); G.at(0, h * 0.90, 0, 0, g => { g.box(0.60, 0.020, 0.25, M.plank, { s: 0.1 }); g.box(0.56, 0.055, 0.20, M.plank, { y: 0.02, s: 0.1 }); g.deck(0.58, 0.24, 0.075, deck(0, { par: 0 })); }); for (const x of [-0.10, 0.10]) G.post(x, 0.09, 0, h * 0.9, 0.010); return; }
      if (L === 2) { const H = h * 1.08; G.portal(0.46, H, 0.20, 0.19, 0.20, true, lay, {}); G.quad([-0.23, H * 0.86, 0.113], [0.23, H * 0.86, 0.113], [0.23, H * 0.95, 0.111], [-0.23, H * 0.95, 0.111], M.jade, [0, 0.6, 3, 0.4], W1, 1); G.crown(0.46, 0.20, H, lay); towers(G, 0.29, 0, g => { g.box(0.13, H * 1.12, 0.25, lay, { y: -0.03, batter: 0.008 }); g.crown(0.12, 0.24, H * 1.12 - 0.03, lay); }); stairs(G, 0.28, 0.13, M.block); beasts(G, 0.19, 0.21, M.block, st); return; }
      const H = h * 1.02; G.portal(0.72, H, 0.24, 0.22, 0.22, true, M.block, {}); for (const x of [-0.33, -0.17, 0.17, 0.33]) G.post(x, 0.142, 0, H * 0.95, 0.013, W1, M.palace, 8); G.box(0.76, 0.02, 0.30, M.palace, { y: H * 0.93, s: 0.2, t: [1, 0.95, 0.85] }); G.at(0, H, 0, 0, g => g.hall(0.60, 0.17, 0.085, { plat: 0.01, face: M.palace, roof: { lay: M.jade, kind: 'xie', lift: 0.022, e: 0.05 }, cols: 1, two: 0.62, pw: 0.02 })); towers(G, 0.40, 0, g => { g.box(0.08, H + 0.03, 0.27, M.block, { y: -0.02 }); g.dome(0.035, 0.035, H + 0.01, M.gold, { on: 0.5, tip: 0.035 }); }); stairs(G, 0.34, 0.16, M.block); beasts(G, 0.23, 0.24, M.block, st);
    },
    palace(G, L) {
      if (L === 1) { G.temple(0.34, 0.22, 0.095, { stone: M.rubble, nx: 4, nz: 3, flat: 1, frieze: M.plank, col: undefined, r: 0.008 }); return; }
      if (L === 2) { G.box(0.86, 0.08, 0.46, M.block, { y: -0.03 }); G.at(0, 0.045, 0, 0, g => { g.steps(0.16, 0.045, 0.23, M.block); g.hall(0.72, 0.24, 0.095, { plat: 0, face: M.palace, roof: deck(1), cols: 1 }); g.at(0, 0.11, 0, 0, q => { q.lathe([[0.10, 0], [0.098, 0.055]], 12, M.palace, { rep: 6, s: 0.1 }); q.dome(0.108, 0.085, 0.055, M.gold, { on: 0.3, tip: 0.06 }); }); for (const k of [-1, 1]) g.at(k * 0.30, 0.11, 0, 0, q => q.dome(0.05, 0.036, 0, M.gold, { tip: 0.02 })); }); return; }
      G.box(1.12, 0.085, 0.72, M.block, { y: -0.03 }); G.at(0, 0.055, 0, 0, g => { g.steps(0.22, 0.055, 0.36, M.block); g.rail(1.10, 0.70, 0, M.block, LT, 0.24); let w = 0.86, d = 0.42, y = 0; for (let i = 0; i < 3; i++) { g.at(0, y, -0.02, 0, q => { q.hall(w, d, 0.082, { plat: 0, face: M.palace, roof: { lay: M.jade, kind: 'xie', lift: 0.02, e: 0.036, horn: 0 }, cols: 1, rh: 0.05 }); for (const k of [-1, 1]) q.at(k * w * 0.42, 0.10, d * 0.30, 0, z => z.dome(0.038, 0.034, 0, M.gold, { on: 0.4, tip: 0.03 })); }); y += 0.105; w *= 0.68; d *= 0.70; } g.at(0, y + 0.015, -0.02, 0, q => { q.lathe([[0.090, 0], [0.086, 0.05]], 12, M.palace, { rep: 6, s: 0.1 }); q.dome(0.098, 0.095, 0.05, M.gold, { on: 0.5, tip: 0.09 }); }); });
    },
    academy(G, L) { if (L === 1) return keep(G, 0.13, 0.42, M.rubble, { batter: 0.016, crown: 0, wins: [0.32] }), G.at(0, 0.38, 0, 0, g => g.deck(0.10, 0.10, 0, deck(0, { par: 0, e: 0.014 }))); stupa(G, L > 2 ? M.gold : 1, L > 2 ? 1.12 : 1, L > 2 ? W1 : [1.5, 1.5, 1.5]); },
    turret(G, L, r, h, big) { const lay = [M.rubble, M.block, M.block][L - 1]; G.box(r * 2, h + 0.06, r * 2, lay, { y: -0.04, batter: 0.012 }); if (L < 3 || !big) G.crown(r * 2 - 0.01, r * 2 - 0.01, h + 0.02, lay); if (L > 2) { G.at(0, h + 0.02, 0, 0, g => { g.poly(8, r * 0.72, r * 0.72, 0, 0.07, M.palace, { fl: 1 }); g.polyRoof(8, r * 0.72 + 0.04, 0.07, r * 0.5, { lay: M.jade, r1: r * 0.55 }); g.dome(r * 0.60, r * 0.55, 0.07 + r * 0.42, M.gold, { on: 0.4, tip: 0.04 }); }); } if (L > 1 && big) G.banner(0, h * 0.92, r * 1.02, 0.08, 0.17); },
    belfry(G, L) { stupa(G, L > 2 ? M.gold : 1, 0.6, L > 2 ? W1 : [1.5, 1.5, 1.5]); },
  };
  /** 佛塔：方座、覆钵、相轮。 */
  function stupa(G, lay, k, t) { G.at(0, 0, 0, 0, g => { g.box(0.26 * k, 0.09 * k + 0.04, 0.26 * k, M.block, { y: -0.04 }); g.box(0.20 * k, 0.05 * k, 0.20 * k, M.block, { y: 0.085 * k }); g.lathe([[0.090, 0.135], [0.100, 0.16], [0.104, 0.21], [0.092, 0.26], [0.058, 0.30], [0.030, 0.315]].map(p => [p[0] * k, p[1] * k]), 16, lay, { s: 0.10, t }); g.box(0.055 * k, 0.035 * k, 0.055 * k, M.block, { y: 0.31 * k, s: 0.1 }); const P = []; for (let i = 0; i < 7; i++) { const r = 0.034 - i * 0.0042; P.push([r * k, (0.345 + i * 0.022) * k], [r * 0.72 * k, (0.345 + i * 0.022 + 0.014) * k]); } P.push([0.0008, 0.54 * k]); g.lathe(P, 10, M.gold, { s: 0.15 }); }); }

  // ---------------------------------------------------------------- 天竺 --  棕茅、褐瓦、白石雕、白穹
  { const el = (G, x, z, lay) => G.at(x, 0, z, 0, g => { const t = LT; g.box(0.055, 0.030, 0.085, lay, { s: 0.14 }); four((a, b) => g.box(0.013, 0.026, 0.014, lay, { x: a * 0.013, z: b * 0.022 - 0.004, y: 0.029, s: 0.1, t })); g.lathe([[0.012, 0.050], [0.024, 0.056], [0.026, 0.070], [0.020, 0.084], [0.001, 0.090]], 8, lay, { s: 0.1, t }); g.lathe([[0.010, 0.066], [0.016, 0.073], [0.013, 0.088], [0.001, 0.094]].map(p => p), 7, lay, { s: 0.1, t }); g.box(0.026, 0.030, 0.022, lay, { z: 0.030, y: 0.062, s: 0.1, t, batter: 0.003 }); g.box(0.009, 0.036, 0.009, lay, { z: 0.044, y: 0.032, s: 0.1, t }); for (const k of [-1, 1]) g.box(0.004, 0.024, 0.016, lay, { x: k * 0.016, z: 0.026, y: 0.064, s: 0.1, t }); });
    const TB = [flatR(0, { kind: 'gable' }), flatR(1, { kind: 'vault' }), { lay: 1, lift: 0.010, kind: 'xie', e: 0.03, horn: 0 }];
    S.india = {
      wall: [M.rubble, M.block, M.block], merlon: [0, 1, 1], roof: [flatR(0), flatR(1), flatR(1)], fine: [flatR(0, { kind: 'vault' }), flatR(1, { kind: 'vault' }), { lay: M.jade, dome: M.gold }], tower: TB, face: [M.plank, M.plank, M.palace], stone: [M.rubble, M.block, M.rubble], relief: 1, paddy: 1, beast: el, cloths: [[0.96, 0.52, 0.22], [0.96, 0.74, 0.26], [0.86, 0.28, 0.40], [0.96, 0.52, 0.22], [0.40, 0.58, 0.70]],
      gate(G, L, w, h, st) {
        const lay = [M.plank, M.rubble, M.rubble][L - 1], H = [h * 1.05, h * 1.15, h * 1.18][L - 1], x = [0.15, 0.17, 0.19][L - 1], pw = [0.075, 0.095, 0.125][L - 1]; for (const k of [-1, 1]) { G.box(pw, H, pw * (L > 1 ? 1.6 : 1.1), lay, { x: k * x, y: -0.02, batter: 0.006, s: 0.10, t: L > 1 ? LT : W1 }); G.box(0.12, st.wallH[L - 1] + 0.05, 0.14, st.wall[L - 1], { x: k * (x + pw / 2 + 0.055), y: -0.03 }); } const n = [2, 3, 4][L - 1]; for (let i = 0; i < n; i++) { const y = H - 0.03 + i * 0.052, q = x * 2 + pw + 0.10 - i * 0.045; G.box(q, 0.024, pw * 1.1, lay, { y, s: 0.10, t: L > 1 ? LT : W1 }); for (const k of [-1, 1]) G.at(k * q / 2, y + 0.013, 0, 0, g => g.lathe([[0.001, -0.022], [0.020, -0.012], [0.022, 0.006], [0.012, 0.020], [0.001, 0.024]], 8, lay, { s: 0.1, t: L > 1 ? LT : W1 })); if (i < n - 1) for (let j = -2; j <= 2; j++) G.box(0.013, 0.030, pw * 0.8, lay, { x: j * x * 0.46, y: y + 0.023, s: 0.10, t: L > 1 ? LT : W1 }); }
        const yt = H - 0.03 + (n - 1) * 0.052 + 0.024; for (const k of [-1, 0, 1]) G.lathe([[0.013, yt], [0.018, yt + 0.014], [0.006, yt + 0.030], [0.001, yt + 0.052]].map(p => p), 6, L > 2 ? M.gold : lay, { s: 0.15 }) && k; if (L > 1) { G.portal(x * 2 - pw + 0.01, H * 0.98, 0.07, 0.17, 0.20, true, lay, { t: LT }); stairs(G, 0.28, pw * 0.8 + 0.03, lay); beasts(G, x + 0.01, pw * 0.8 + 0.12, lay, st); flags(G, L, x + pw / 2 + 0.055, st.wallH[L - 1], 0.075); } else for (const k of [-1, 1]) G.at(k * 0.075, 0, 0.02, k * -1.1, g => g.quad([k > 0 ? -0.075 : 0, 0, 0], [k > 0 ? 0 : 0.075, 0, 0], [k > 0 ? 0 : 0.075, 0.15, 0], [k > 0 ? -0.075 : 0, 0.15, 0], M.door, [0.3, 0.98, 0.7, 0.24], W1, 0.8, 2));
      },
      palace(G, L) {
        if (L === 1) { G.box(0.46, 0.09, 0.28, M.rubble, { y: -0.05 }); G.at(0, 0.038, 0, 0, g => g.hall(0.36, 0.17, 0.075, { plat: 0, face: M.plank, roof: { kind: 'vault', lay: 0, e: 0.03 }, rh: 0.075, cols: 1, cl: M.plank })); return; }
        if (L === 2) { G.box(0.92, 0.09, 0.46, M.rubble, { y: -0.04, t: LT }); G.at(0, 0.048, 0, 0, g => { g.steps(0.16, 0.048, 0.23, M.rubble, LT); g.rail(0.90, 0.44, 0, M.plank, W1, 0.2); g.hall(0.78, 0.26, 0.085, { plat: 0.012, face: M.plank, roof: { kind: 'vault', lay: 1, e: 0.034 }, rh: 0.055, cols: 1, cl: M.plank, pw: 0.02 }); g.at(0, 0.115, 0, 0, q => q.hall(0.44, 0.17, 0.062, { plat: 0, face: M.palace, roof: { kind: 'vault', lay: 1, e: 0.028, knobs: 4 }, rh: 0.075 })); }); return; }
        const WH = [1.42, 1.40, 1.34]; G.box(1.12, 0.085, 0.72, M.jade, { y: -0.03, t: WH }); G.at(0, 0.055, 0, 0, g => { g.steps(0.24, 0.055, 0.36, M.jade, WH); g.rail(1.10, 0.70, 0, M.jade, WH, 0.26); let w = 0.92, d = 0.44, y = 0; for (let i = 0; i < 3; i++) { const h = [0.105, 0.085, 0.07][i]; g.at(0, y, -0.03, 0, q => { q.hall(w, d, h, { plat: 0, face: M.palace, wt: [1.2, 1.18, 1.14], roof: deck(M.jade, { t: WH, e: 0.014 }), cols: 1 }); four((a, b) => q.at(a * w * 0.44, h + 0.024, b * d * 0.40, 0, z => chhatri(z, 0.036, WH))); }); y += h + 0.018; w *= 0.66; d *= 0.70; } g.at(0, y, -0.03, 0, q => { q.lathe([[0.090, 0], [0.086, 0.040]], 14, M.palace, { rep: 7, s: 0.1 }); q.dome(0.096, 0.080, 0.040, M.gold, { tip: 0.07, on: 0.3 }); }); });
      },
      academy(G, L) { if (L === 1) return watch(G, 0.30, 0.050, { lay: 0, lift: 0, sag: 0.2 }); shikhara(G, L > 2 ? M.jade : M.rubble, L > 2 ? 1.12 : 1, L > 2 ? [1.28, 1.22, 1.12] : [1.15, 0.78, 0.58]); },
      extra(put, L, H, Q) { if (L < 3) return; for (const [f, n, k] of [[3.44, 2.17, 1.0], [0.62, 2.40, 0.72]]) { const p = Q(f, n); put('houses', p[0], p[1], SG.City3D.YAW, 0.30 * k, 0.30 * k, 0.4, G => { G.box(0.30 * k, 0.09, 0.30 * k, M.jade, { y: -0.04 }); G.lathe([[0.125, 0.05], [0.120, 0.10], [0.128, 0.105], [0.115, 0.115]].map(q => [q[0] * k, q[1]]), 16, M.jade, { s: 0.1 }); G.dome(0.112 * k, 0.095 * k, 0.112, M.gold, { tip: 0.075, on: 0.2 }); }, M.jade); } },
      turret(G, L, r, h, big, st) { const lay = [M.rubble, M.block, M.block][L - 1]; if (L === 1) { G.tube(r * 1.1, r, h + 0.05, lay, {}); if (big) { G.poly(8, r * 0.8, r * 0.8, h + 0.065, h + 0.135, M.plank, { fl: 1 }); G.polyRoof(8, r * 1.1, h + 0.135, r * 1.0, { lay: 0, lift: 0, sag: 0.2 }); } return; } G.box(r * 2, h + 0.06, r * 2, lay, { y: -0.04, batter: 0.008 }); G.crown(r * 2 - 0.01, r * 2 - 0.01, h + 0.02, lay); if (big) { G.at(0, h + 0.02, 0, 0, g => (L > 2 ? chhatri(g, r * 0.62, [1.35, 1.33, 1.28]) : (g.poly(4, r * 0.62, r * 0.62, 0, 0.07, M.plank, { fl: 1 }), g.polyRoof(4, r * 0.95, 0.07, r * 0.8, { lay: 1, lift: 0.006 })))); G.banner(0, h * 0.92, r * 1.02, 0.08, 0.17); } },
      belfry(G, L) { shikhara(G, L > 2 ? M.jade : M.rubble, 0.62, L > 2 ? [1.28, 1.22, 1.12] : [1.15, 0.78, 0.58]); },
    };
    /** 小亭：四柱一穹。 */
    function chhatri(g, r, t) { g.box(r * 2.2, 0.008, r * 2.2, M.jade, { s: 0.1, t }); four((a, b) => g.post(a * r * 0.82, b * r * 0.82, 0.008, 0.008 + r * 1.3, r * 0.10, t, M.palace, 5)); g.box(r * 2.3, 0.008, r * 2.3, M.jade, { y: 0.008 + r * 1.3, s: 0.1, t }); g.dome(r * 0.92, r * 0.72, 0.016 + r * 1.3, M.gold, { tip: r * 0.8, on: 0.2, n: 10 }); }
    /** 希诃罗：弧形收分的塔庙。 */
    function shikhara(G, lay, k, t) { G.at(0, 0, 0, 0, g => { g.box(0.26 * k, 0.10, 0.26 * k, lay, { y: -0.04, t }); g.box(0.19 * k, 0.10 * k, 0.19 * k, lay, { y: 0.055, s: 0.10, t }); g.quad([-0.035 * k, 0.058, 0.0962 * k], [0.035 * k, 0.058, 0.0962 * k], [0.035 * k, 0.058 + 0.075 * k, 0.0962 * k], [-0.035 * k, 0.058 + 0.075 * k, 0.0962 * k], M.door, [0.28, 0.98, 0.72, 0.24], W1, 0.8, 3); const P = [], n = 9; for (let i = 0; i <= n; i++) { const u = i / n, r = 0.150 * k * Math.sqrt(1 - Math.pow(u * 0.93, 2.1)); P.push([r, 0.055 + (0.10 + u * 0.38) * k], [r * 0.93, 0.055 + (0.10 + (u + 0.028) * 0.38) * k]); } g.lathe(P, 4, lay, { s: 0.085, t, flat: 1, a0: 0 }); g.lathe([[0.030, 0.545], [0.046, 0.56], [0.030, 0.58], [0.014, 0.595], [0.020, 0.612], [0.001, 0.655]].map(p => [p[0] * k, 0.055 + (p[1] - 0.055) * k]), 10, M.gold, { s: 0.12 }); for (let i = 0; i < 4; i++) g.at(0, 0, 0, i * PI / 2, q => { q.box(0.07 * k, 0.17 * k, 0.03 * k, lay, { z: 0.098 * k, y: 0.055 + 0.10 * k, s: 0.09, t, batter: 0.008 * k }); }); }); }
  }

  // ---------------------------------------------------------------- 南海 --  棕叶、木瓦、青琉璃、金瓦
  { const UP = (lay, o) => Object.assign({ lay, lift: 0.020, sag: 0.5, kind: 'xie', e: 0.036, horn: 1.2 }, o), tiers = (g, w, d, h, n, lay, face, k) => { let y = 0; for (let i = 0; i < n; i++) { const last = i === n - 1; g.at(0, y, 0, 0, q => q.hall(w, d, h, { plat: 0, face, roof: UP(lay, { e: 0.034 }), cols: i ? 0 : 1, rh: last ? d * 0.62 : h * 0.75 })); y += h + h * 0.55; w *= k || 0.74; d *= k || 0.74; h *= 0.88; } return y; };
    S.seasia = {
      wall: [M.stake, M.block, M.block], wallS: [0.20], merlon: [0, 1, 1], roof: [flatR(0, { e: 0.036, lift: 0.004 }), UP(1, { kind: 'gable', horn: 0 }), UP(1, { kind: 'xie' })], fine: [flatR(0), UP(1), UP(M.gold)], tower: [flatR(0), UP(1), UP(M.jade)], face: [M.plank, M.palace, M.palace], stone: [M.rubble, M.rubble, M.rubble], relief: 1, paddy: 1, cloths: [[0.52, 0.60, 0.40], [0.96, 0.60, 0.26], [0.34, 0.58, 0.62], [0.84, 0.32, 0.28], [0.92, 0.86, 0.70]],
      house(G, L, w, d, h, two, st) { const s = 0.030; for (let i = 0; i < 4; i++) for (const b of [-1, 1]) G.post(-w * 0.45 + w * 0.9 * i / 3, b * d * 0.42, -0.04, s, 0.0045); G.at(0, s, 0, 0, g => { g.box(w + 0.05, 0.008, d + 0.05, M.plank, { y: 0, s: 0.12 }); g.house(w, d, h * 0.92, { base: 0.009, win: M.win, door: M.door, plinth: M.plank, roof: Object.assign({}, st.roof[L - 1], { gable: M.win }), rh: d * 0.62 }); if (two) g.at(0, h * 0.92 + d * 0.30, 0, 0, q => q.roof(w * 0.6, d * 0.55, 0, d * 0.42, Object.assign({}, st.roof[L - 1], { gable: M.win }))); }); G.box(0.024, s + 0.004, 0.030, M.plank, { z: d / 2 + 0.035, s: 0.1, batter: 0.004 }); },
      gate(G, L, w, h, st) { if (L < 3) { K.gate(G, L, w, L > 1 ? h * 1.04 : h, st); return; } const H = h * 1.0; G.portal(0.50, H, 0.24, 0.20, 0.215, true, M.block, {}); G.box(0.54, 0.020, 0.28, M.gold, { y: H * 0.94, s: 0.12 }); G.at(0, H, 0, 0, g => { tiers(g, 0.42, 0.17, 0.065, 3, M.gold, M.palace, 0.72); }); towers(G, 0.31, 0, g => { g.box(0.12, H * 1.02, 0.26, M.block, { y: -0.02, batter: 0.006 }); chedi(g, 0.30, H * 1.0, M.gold); }); stairs(G, 0.30, 0.15, M.rubble); beasts(G, 0.21, 0.23, M.gold, st); },
      palace(G, L) {
        if (L === 1) { for (let i = 0; i < 4; i++) for (const b of [-1, 1]) G.post(-0.15 + 0.10 * i, b * 0.09, -0.05, 0.05, 0.007); G.at(0, 0.05, 0, 0, g => { g.box(0.42, 0.010, 0.28, M.plank, { s: 0.12 }); g.hall(0.32, 0.18, 0.075, { plat: 0.008, face: M.win, stone: M.plank, roof: flatR(0, { kind: 'xie', e: 0.045, lift: 0.006 }), rh: 0.17, pw: 0 }); }); G.box(0.05, 0.05, 0.07, M.plank, { z: 0.17, batter: 0.005 }); return; }
        if (L === 2) { G.box(0.86, 0.09, 0.50, M.rubble, { y: -0.04 }); G.at(0, 0.048, 0, 0, g => { g.steps(0.16, 0.048, 0.25, M.rubble); g.rail(0.84, 0.48, 0, M.plank, W1, 0.2); tiers(g, 0.58, 0.28, 0.085, 3, 1, M.palace, 0.70); }); return; }
        G.box(1.12, 0.085, 0.72, M.block, { y: -0.03 }); G.at(0, 0.055, 0, 0, g => { g.steps(0.24, 0.055, 0.36, M.rubble); g.rail(1.10, 0.70, 0, M.block, [1.25, 1.05, 0.7], 0.26); const y = tiers(g, 0.80, 0.38, 0.095, 4, M.gold, M.palace, 0.70); g.at(0, y - 0.03, 0, 0, q => q.lathe([[0.022, 0], [0.030, 0.02], [0.014, 0.05], [0.018, 0.065], [0.006, 0.10], [0.008, 0.112], [0.001, 0.19]], 8, M.gold, { s: 0.15, t: [1.2, 1.05, 0.7] })); for (const k of [-1, 1]) g.at(k * 0.47, 0, 0.18, 0, q => chedi(q, 0.62, 0, M.gold)); });
      },
      academy(G, L) { if (L === 1) return watch(G, 0.28, 0.050, { lay: 0, lift: 0.004, sag: 0.3 }); if (L === 2) return prang(G, 1); chedi(G, 1.5, 0, M.gold); },
      extra(put, L, H, Q) { if (L < 3) return; for (const [f, n, k, g] of [[3.42, 2.14, 1.0, 1], [0.60, 2.36, 0.85, 0], [3.16, 2.38, 0.62, 0], [3.62, 1.86, 0.62, 1]]) { const p = Q(f, n); put('houses', p[0], p[1], SG.City3D.YAW, 0.24 * k, 0.24 * k, 0.5 * k, G => (g ? prang(G, k * 0.85) : chedi(G, k * 1.05, 0, M.gold)), M.block); } },
      belfry(G, L) { L > 2 ? chedi(G, 0.9, 0, M.gold) : prang(G, 0.62); },
    };
    /** 金塔：层层圆台收成长尖。 */
    function chedi(G, k, y, lay) { G.box(0.21 * k, 0.06 * k + 0.04, 0.21 * k, M.block, { y: y - 0.04 }); G.lathe([[0.100, 0.055], [0.098, 0.085], [0.086, 0.088], [0.084, 0.115], [0.070, 0.118], [0.074, 0.14], [0.064, 0.19], [0.036, 0.235], [0.040, 0.245], [0.026, 0.27], [0.028, 0.28], [0.017, 0.31], [0.019, 0.32], [0.008, 0.37], [0.011, 0.38], [0.0008, 0.47]].map(p => [p[0] * k, y + p[1] * k]), 14, lay, { s: 0.10, t: [1.08, 1.0, 0.85] }); }
    /** 砖塔：玉米形。 */
    function prang(G, k) { G.box(0.25 * k, 0.09 * k + 0.04, 0.25 * k, M.block, { y: -0.04 }); G.box(0.19 * k, 0.11 * k, 0.19 * k, M.block, { y: 0.085 * k, s: 0.1 }); G.quad([-0.032 * k, 0.09 * k, 0.0965 * k], [0.032 * k, 0.09 * k, 0.0965 * k], [0.032 * k, 0.165 * k, 0.0965 * k], [-0.032 * k, 0.165 * k, 0.0965 * k], M.door, [0.28, 0.98, 0.72, 0.24], W1, 0.8, 3); const P = []; for (let i = 0; i < 7; i++) { const u = i / 7, r = 0.118 * Math.pow(1 - u, 0.62), y = 0.195 + i * 0.048; P.push([(r + 0.012) * k, y * k], [(r + 0.012) * k, (y + 0.010) * k], [r * k, (y + 0.012) * k], [r * 0.95 * k, (y + 0.046) * k]); } P.push([0.001, 0.56 * k]); G.lathe(P, 8, M.block, { s: 0.09, flat: 1 }); G.lathe([[0.012, 0.545], [0.016, 0.56], [0.001, 0.62]].map(p => [p[0] * k, p[1] * k]), 6, M.gold, { s: 0.15 }); }
  }

  // ---------------------------------------------------------------- 三韩 --  稻草、黑瓦、青黑瓦、墨绿琉璃
  { const T = (lay, o) => Object.assign({ lay, lift: 0.020 }, o);
    S.korea = { palis: [1, 0, 0], roof: [{ lay: 0, kind: 'hip', sag: -0.12, e: 0.034 }, { lay: 0, kind: 'hip', sag: -0.12, e: 0.034 }, T(1, { kind: 'gable', lift: 0.012 })], fine: [{ lay: 0, kind: 'hip', sag: -0.1 }, T(1), T(M.gold)], tower: [{ lay: 0, sag: 0.1 }, T(1), T(M.jade)], stone: [M.rubble, M.block, M.block], relief: 1, cloths: [[0.98, 0.95, 0.88], [0.98, 0.95, 0.88], [0.84, 0.40, 0.34], [0.94, 0.88, 0.72], [0.48, 0.60, 0.76]],
      academy(G, L, st) { if (L === 1) return watch(G, 0.28, 0.050, { lay: 0, lift: 0, sag: 0.2 }); K.academy(G, L, st); } }; }

  // ---------------------------------------------------------------- 倭 --  茅、厚茅、树皮、金茅
  { const TH = (lay, o) => Object.assign({ lay, lift: 0.004, sag: 0.10, T: 0.095, e: 0.042, ridge: 0, horn: 0, th: 0.018, rt: [0.78, 0.66, 0.5] }, o), RD = [1.0, 0.98, 0.95];
    S.wa = { wall: [M.rubble, M.block, M.block], merlon: [0, 0, 0], palis: [1, 1, 0], roof: [TH(0), TH(1), TH(2, { T: 0.066, lift: 0.010, sag: 0.3 })], fine: [TH(0, { chigi: 1 }), TH(1, { chigi: 1, knobs: 6 }), TH(3, { chigi: 1, knobs: 7, ct: [1.5, 1.1, 0.5], kind: 'xie' })], tower: [TH(0), TH(1), TH(2, { T: 0.066, lift: 0.014, sag: 0.4 })], face: [M.plank, M.plank, M.palace], stone: [M.rubble, M.block, M.block], relief: 1, paddy: 1, cloths: [[0.80, 0.70, 0.52], [0.92, 0.84, 0.66], [0.84, 0.40, 0.32], [0.80, 0.70, 0.52], [0.92, 0.84, 0.66]], tentRoof: 1,
      house(G, L, w, d, h, two, st) { if (L === 1) { G.polyRoof(12, w * 0.52, 0.012, h * 1.35, { lay: 0, lift: 0, sag: 0.05, tip: 0.02 }); G.at(0, 0, w * 0.40, 0, g => { g.quad([-0.022, 0, 0.012], [0.022, 0, 0.012], [0.022, 0.045, 0.004], [-0.022, 0.045, 0.004], M.door, [0.28, 0.98, 0.72, 0.24], W1, 0.8, 3); g.roof(0.045, 0.05, 0.045, 0.025, TH(0, { e: 0.012 })); }); return; } K.house(G, L, w, d, h, two, st); },
      gate(G, L, w, h, st) { if (L === 1) return K.gate(G, L, w, h, st); const H = h * 0.94, red = L > 2, c = red ? M.palace : M.plank, ct = red ? RD : W1; for (const k of [-1, 1]) { G.box(0.13, H * 0.82, 0.24, M.block, { x: k * 0.245, y: -0.03, batter: 0.012 }); for (const z of [-0.10, 0.10]) G.post(k * 0.115, z, -0.02, H, 0.014, ct, c === M.plank ? undefined : c, 8); } G.box(0.62, 0.022, 0.27, M.plank, { y: H * 0.80, s: 0.10, t: red ? [1.2, 0.42, 0.28] : W1 }); G.at(0, H * 0.86, 0, 0, g => { g.hall(0.52, 0.17, 0.085, { plat: 0.010, face: red ? M.palace : M.plank, stone: M.plank, roof: TH(red ? 3 : 1, { kind: 'xie', e: 0.06, chigi: red ? 1 : 0, knobs: red ? 5 : 0, ct: red ? [1.5, 1.1, 0.5] : W1 }), cols: 1, cl: red ? M.palace : undefined, rh: 0.14, pw: 0.04 }); g.rail(0.60, 0.25, 0.010, M.plank, red ? [1.3, 0.45, 0.3] : W1); }); for (const k of [-1, 1]) G.at(k * 0.095, 0, 0.03, k * -1.15, g => g.quad([k > 0 ? -0.09 : 0, 0, 0], [k > 0 ? 0 : 0.09, 0, 0], [k > 0 ? 0 : 0.09, 0.185, 0], [k > 0 ? -0.09 : 0, 0.185, 0], M.door, [0.3, 0.98, 0.7, 0.24], red ? [1.2, 0.6, 0.45] : W1, 0.8, 2)); stairs(G, 0.24, 0.14, M.block); beasts(G, 0.17, 0.22, M.block, st); },
      palace(G, L, st) { const s = [0.045, 0.06, 0.07][L - 1], w = [0.34, 0.54, 0.70][L - 1], d = [0.18, 0.24, 0.30][L - 1], h = [0.075, 0.09, 0.105][L - 1], red = L > 2; if (red) G.box(1.12, 0.07, 0.72, M.block, { y: -0.03 }); G.at(0, red ? 0.038 : 0, red ? -0.04 : 0, 0, g => { for (let i = 0; i < 5; i++) for (const b of [-1, 1]) g.post(-w * 0.46 + w * 0.92 * i / 4, b * d * 0.42, -0.04, s, 0.008, red ? RD : W1, red ? M.palace : undefined); g.at(0, s, 0, 0, q => { q.box(w + 0.13, 0.010, d + 0.13, M.plank, { s: 0.12, t: red ? [1.2, 0.45, 0.3] : W1 }); q.rail(w + 0.12, d + 0.12, 0.009, M.plank, red ? [1.3, 0.45, 0.3] : W1, 0.12); q.hall(w, d, h, { plat: 0.008, face: red ? M.palace : M.plank, stone: M.plank, roof: Object.assign({}, st.fine[L - 1], { e: 0.055 }), rh: d * 0.80, cols: L > 1 ? 1 : 0, cl: red ? M.palace : undefined, pw: 0.005 }); }); g.steps(0.09, s, d / 2 + 0.065, M.plank); }); if (L > 1) for (const k of [-1, 1]) G.at(k * (red ? 0.44 : 0.42), red ? 0.038 : 0, 0.13, 0, g => g.house(0.15, 0.10, 0.065, { win: M.win, door: M.door, plinth: M.block, roof: st.roof[L - 1] })); if (red) G.rail(1.10, 0.70, 0.038, M.plank, [1.3, 0.45, 0.3], 0.22); },
      academy(G, L, st) { if (L < 3) { watch(G, [0.28, 0.32][L - 1], 0.052, { lay: L - 1, lift: 0, sag: 0.1 }); if (L === 2) G.at(0, 0.40, 0, 0, g => { g.poly(4, 0.036, 0.036, 0.02, 0.08, M.plank, {}); g.polyRoof(4, 0.062, 0.08, 0.06, { lay: 1, lift: 0, sag: 0.1 }); }); return; } G.box(0.24, 0.07, 0.24, M.block, { y: -0.03 }); G.pagoda(4, 0.066, 5, 0.066, { y: 0.036, face: M.palace, roof: { lay: 2, lift: 0.012, T: 0.05, tip: 0.11, tt: [1.4, 1.1, 0.5] }, e: 0.036, k: 0.90 }); },
      belfry(G, L) { watch(G, 0.20, 0.045, { lay: L > 2 ? 2 : 1, lift: 0.004, sag: 0.1 }, L > 2 ? M.palace : M.plank); } }; }

  // ---------------------------------------------------------------- 草原 --  木瓦、草皮、绣毡、白毡
  { const Y = (g, r, o) => g.yurt(r, r * 1.05, o), LOG = [1.0, 0.98, 0.95];
    S.steppe = { yurts: 2, wall: [M.rubble, M.block, M.block], merlon: [0, 0, 0], palis: [0, 1, 1], roof: [flatR(0, { T: 0.095 }), flatR(1, { T: 0.080 }), flatR(0, { T: 0.095, lift: 0.010 })], fine: all(flatR(2)), tower: [flatR(0), flatR(1, { T: 0.080 }), flatR(2, { T: 0.10, lift: 0.014, sag: 0.3 })], face: [M.plank, M.plank, M.plank], stone: [M.rubble, M.block, M.block], relief: 1, cloths: [[0.96, 0.88, 0.74], [0.84, 0.34, 0.28], [0.36, 0.52, 0.76], [0.96, 0.88, 0.74], [0.92, 0.70, 0.34]],
      house(G, L, w, d, h, two, st, rnd) { if (L === 2 && rnd() < 0.4) return G.house(w, d, h * 0.95, { win: M.plank, door: M.door, plinth: M.rubble, roof: flatR(1, { T: 0.08, gable: M.plank }) }); Y(G, w * (two ? 0.54 : 0.46), { lay: L > 2 && rnd() < 0.35 ? 2 : M.gold, tip: two ? 0.04 : 0 }); },
      gate(G, L, w, h, st) { if (L === 1) return K.gate(G, L, w, h, st); const H = h * 1.06; for (const k of [-1, 1]) { G.box(0.16, H, 0.22, M.plank, { x: k * 0.185, y: -0.02, s: 0.13 }); for (const x of [0.11, 0.26]) for (const z of [-0.115, 0.115]) G.post(k * x, z, 0, H + 0.02, 0.012, LOG, L > 2 ? M.palace : undefined, 7); } G.box(0.60, 0.040, 0.27, M.plank, { y: H * 0.80, s: 0.12 }); G.at(0, H, 0, 0, g => { g.hall(0.50, 0.17, 0.080, { plat: 0.012, face: L > 2 ? M.palace : M.plank, stone: M.plank, roof: Object.assign({}, st.tower[L - 1], { kind: L > 2 ? 'xie' : 'gable', e: 0.055 }), rh: 0.085, cols: 1, cl: L > 2 ? M.palace : undefined, pw: 0.035, two: L > 2 ? 0.55 : 0 }); }); for (const k of [-1, 1]) G.at(k * 0.10, 0, 0.03, k * -1.15, g => g.quad([k > 0 ? -0.095 : 0, 0, 0], [k > 0 ? 0 : 0.095, 0, 0], [k > 0 ? 0 : 0.095, 0.19, 0], [k > 0 ? -0.095 : 0, 0.19, 0], M.plank, [0.02, 0.98, 0.2, 0.05], W1, 0.8, 2)); flags(G, L, 0.215, H * 0.80, 0.132); stairs(G, 0.26, 0.13, M.block); beasts(G, 0.19, 0.22, M.gold, st); },
      palace(G, L) { G.rail([0.62, 0.92, 1.16][L - 1], [0.46, 0.62, 0.78][L - 1], 0, M.plank, W1, 0.16); if (L === 1) { G.box(0.44, 0.06, 0.40, M.plank, { y: -0.04 }); G.at(0, 0.02, 0, 0, g => Y(g, 0.17, { tip: 0.04 })); return; } if (L === 2) { G.lathe([[0.30, -0.04], [0.29, 0.035], [0.001, 0.036]], 16, M.plank, { s: 0.13 }); G.steps(0.10, 0.034, 0.28, M.plank); G.at(0, 0.034, 0, 0, g => { Y(g, 0.23, { tip: 0.08 }); }); for (const k of [-1, 1]) G.at(k * 0.38, 0, 0.06, 0, g => { Y(g, 0.085, {}); }); return; } G.lathe([[0.37, -0.04], [0.36, 0.045], [0.001, 0.046]], 18, M.plank, { s: 0.13 }); G.steps(0.14, 0.044, 0.35, M.plank); G.at(0, 0.044, 0, 0, g => { const n = 12; const ring = (r, y, h) => { for (let i = 0; i < n; i++) { const a = (i - 0.5) / n * 2 * PI, b = (i + 0.5) / n * 2 * PI; g.quad([Math.sin(a) * r, y, Math.cos(a) * r], [Math.sin(b) * r, y, Math.cos(b) * r], [Math.sin(b) * r, y + h, Math.cos(b) * r], [Math.sin(a) * r, y + h, Math.cos(a) * r], y === 0 && i === 0 ? M.door : i % 3 === 0 ? M.palace : M.win, y === 0 && i === 0 ? [0.18, 1, 0.82, 0] : i % 3 === 0 ? [0.1, 1, 0.9, 0] : [0.05, 1, 0.45, 0], W1, [0.75, 0.96], 1); } }; ring(0.30, 0, 0.11); g.lathe([[0.32, 0.105], [0.315, 0.118], [0.205, 0.185]], 18, M.gold, { s: 0.3, rep: 8 }); ring(0.20, 0.182, 0.055); g.lathe([[0.215, 0.232], [0.212, 0.243], [0.125, 0.295]], 16, 2, { s: 0.2, rep: 7 }); ring(0.12, 0.292, 0.045); g.lathe([[0.132, 0.333], [0.130, 0.342], [0.07, 0.385], [0.016, 0.405]], 14, M.gold, { s: 0.2, rep: 6 }); g.lathe([[0.010, 0.40], [0.020, 0.43], [0.006, 0.45], [0.010, 0.47], [0.001, 0.53]], 8, M.jade === 2 ? M.palace : M.gold, { s: 0.2, t: [1.4, 1.15, 0.5] }); }); for (const k of [-1, 1]) for (const z of [0.20, -0.16]) G.at(k * 0.47, 0, z, 0, g => Y(g, 0.085, { lay: z > 0 ? 2 : M.gold })); },
      academy(G, L, st) { watch(G, [0.28, 0.34, 0.38][L - 1], [0.050, 0.056, 0.060][L - 1], Object.assign({}, st.tower[L - 1], { lift: L > 2 ? 0.012 : 0 }), L > 2 ? M.palace : M.plank); if (L === 2) for (let i = 0; i < 4; i++) { const a = i * PI / 2 + 0.4, c = Math.cos(a), s = Math.sin(a), y = 0.40; G.beam([0, y, 0.085], [c * 0.15, y + s * 0.15, 0.085], 0.0035, M.plank, W1); G.quad([c * 0.04 - s * 0.004, y + s * 0.04 + c * 0.004, 0.087], [c * 0.15 - s * 0.004, y + s * 0.15 + c * 0.004, 0.087], [c * 0.15 - s * 0.040, y + s * 0.15 + c * 0.040, 0.083], [c * 0.04 - s * 0.040, y + s * 0.04 + c * 0.040, 0.083], M.cloth, [0, 1, 1, 0], [0.95, 0.9, 0.8], 1, 2); } },
      belfry(G, L, st) { watch(G, 0.20, 0.044, st.tower[L - 1], L > 2 ? M.palace : M.plank); } }; }

  // ---------------------------------------------------------------- 北地 --  草、厚苇、木瓦、雕花木瓦
  { const X = (lay, o) => Object.assign({ lay, lift: 0.004, sag: 0.10, e: 0.034, horn: 0, T: lay < 2 ? 0.095 : 0.066, ridge: lay < 2 ? 0 : 1 }, o), chief = { chigi: 1 };
    S.north = { wall: [M.stake, M.rubble, M.block], wallS: [0.20], merlon: [0, 1, 1], palis: [0, 0, 0], roof: [X(0), X(1), X(2)], fine: [X(0, chief), X(1, chief), X(3, chief)], tower: [X(0), X(1), X(2)], face: [M.plank, M.plank, M.palace], stone: [M.rubble, M.rubble, M.block], relief: 1, cloths: [[0.94, 0.86, 0.70], [0.76, 0.46, 0.32], [0.96, 0.92, 0.82], [0.46, 0.56, 0.62], [0.94, 0.86, 0.70]], tentT: [0.92, 0.78, 0.62],
      house(G, L, w, d, h, two, st, rnd) { if (L < 3 && rnd() < (L === 1 ? 0.75 : 0.4)) return G.yurt(w * 0.42, h * 2.1, { roof: { lay: L > 1 && rnd() < 0.5 ? 1 : 0, T: 0.095 } }); K.house(G, L, w, d, h, two, st); },
      gate(G, L, w, h, st) { if (L === 1) return K.gate(G, L, w, h, st); const H = h * 1.05, lay = st.wall[L - 1]; G.portal(0.52, H * 0.86, 0.24, 0.19, 0.20, true, lay, {}); for (const x of [-0.24, -0.13, 0.13, 0.24]) G.post(x, 0.142, 0, H * 0.95, 0.012, W1, L > 2 ? M.palace : undefined, 7); G.box(0.58, 0.022, 0.31, M.plank, { y: H * 0.84, s: 0.12 }); G.at(0, H * 0.88, 0, PI / 2, g => { g.hall(0.24, 0.44, 0.085, { plat: 0.006, face: L > 2 ? M.palace : M.plank, stone: M.plank, roof: Object.assign({}, st.fine[L - 1], { kind: 'gable', e: 0.05, eg: 0.05, gable: M.plank }), rh: 0.16, pw: 0.02 }); }); towers(G, 0.33, 0, g => { g.box(0.13, H * 0.98, 0.22, lay, { y: -0.03, batter: 0.008 }); g.crown(0.12, 0.21, H * 0.98 - 0.03, lay); }); flags(G, L, 0.185, H * 0.80, 0.155); stairs(G, 0.28, 0.16, lay); beasts(G, 0.20, 0.25, M.block, st); },
      palace(G, L, st) { const F = Object.assign({ kind: 'gable', gable: M.plank }, st.fine[L - 1]); if (L === 1) { G.hall(0.44, 0.17, 0.070, { plat: 0.02, face: M.plank, stone: M.rubble, roof: F, rh: 0.125, pw: 0.03 }); return; } if (L === 2) { G.box(0.84, 0.07, 0.42, M.rubble, { y: -0.04 }); G.at(0, 0.028, 0, 0, g => { g.hall(0.62, 0.21, 0.080, { plat: 0.01, face: M.plank, stone: M.plank, roof: Object.assign({}, F, { e: 0.05 }), rh: 0.175, pw: 0.02, cols: 1, cl: undefined }); g.at(0, 0, 0.12, PI / 2, q => q.hall(0.10, 0.15, 0.080, { plat: 0.01, face: M.plank, stone: M.plank, roof: Object.assign({}, F, { e: 0.03 }), rh: 0.10, pw: 0 })); }); return; } G.box(1.10, 0.08, 0.70, M.block, { y: -0.03 }); G.at(0, 0.048, 0, 0, g => { g.steps(0.20, 0.048, 0.35, M.block); g.rail(1.08, 0.68, 0, M.plank, W1, 0.22); g.hall(0.84, 0.32, 0.085, { plat: 0.012, face: M.palace, stone: M.plank, roof: Object.assign({}, F, { kind: 'xie', e: 0.045 }), rh: 0.15, cols: 1, pw: 0.02 }); g.at(0, 0.145, 0, 0, q => { q.hall(0.50, 0.17, 0.070, { plat: 0, face: M.palace, roof: Object.assign({}, F, { e: 0.04 }), rh: 0.15 }); q.at(0, 0.115, 0, 0, z => { z.poly(4, 0.040, 0.040, 0.06, 0.15, M.palace, {}); z.polyRoof(4, 0.066, 0.15, 0.15, { lay: 3, lift: 0.004, sag: 0.3, tip: 0.07 }); }); }); for (const k of [-1, 1]) g.at(k * 0.24, 0, 0.19, PI / 2, q => q.hall(0.13, 0.17, 0.080, { plat: 0.01, face: M.palace, stone: M.plank, roof: Object.assign({}, F, { e: 0.03 }), rh: 0.12, pw: 0 })); }); },
      academy(G, L, st) { if (L === 1) return watch(G, 0.29, 0.052, { lay: 0, lift: 0, sag: 0.15 }); if (L === 2) { G.tube(0.115, 0.105, 0.26, M.rubble, {}); G.polyRoof(12, 0.145, 0.27, 0.13, { lay: 1, lift: 0, sag: 0.1 }); return; } G.lathe([[0.105, -0.05], [0.088, 0.40], [0.10, 0.41], [0.10, 0.425], [0.001, 0.426]], 12, M.block, { s: 0.12 }); G.ring(12, 0.098, 0.425, M.block); G.poly(8, 0.062, 0.062, 0.425, 0.50, M.palace, { fl: 1 }); G.polyRoof(8, 0.095, 0.50, 0.12, { lay: 2, lift: 0.004, sag: 0.3, tip: 0.05 }); },
      belfry(G, L, st) { watch(G, 0.20, 0.046, st.tower[L - 1], L > 2 ? M.palace : M.plank); } }; }

  // ---------------------------------------------------------------- 阿非利加 --  草、石板、层石白带、金
  { const grass = { lay: 0, lift: 0, sag: 0.18, e: 0.034 }, LY = M.jade;
    S.africa = { wall: [M.rubble, M.block, M.block], merlon: [0, 1, 1], roof: [grass, deck(1, { par: 0.012 }), deck(1, { par: 0.012 })], fine: [grass, deck(LY), deck(LY, { crown: LY })], tower: [grass, { lay: 0, lift: 0, sag: 0.15 }, { lay: 0, lift: 0, sag: 0.15 }], face: [M.plank, M.win, M.palace], stone: [M.rubble, M.block, M.block], relief: 1, paddy: 1, huts: 1, cloths: [[0.80, 0.70, 0.50], [0.92, 0.84, 0.66], [0.84, 0.34, 0.26], [0.92, 0.66, 0.26], [0.36, 0.52, 0.56]],
      house(G, L, w, d, h, two, st, rnd) { if (L === 1) return G.yurt(w * 0.42, h * 2.0, { roof: { lay: 0 }, wt: [1.1, 0.98, 0.84] }); const q = rnd(); G.house(w, d, h, { win: M.win, door: M.door, plinth: M.block, roof: q < 0.4 ? { lay: 0, kind: 'hip', lift: 0, sag: 0.1, e: 0.03 } : deck(1, { par: 0.012 }) }); if ((two || q > 0.75) && q >= 0.4) G.at(0, h + 0.014, 0, 0, g => g.house(w * 0.62, d * 0.72, h * 0.9, { base: 0.002, win: M.win, door: M.win, plinth: 1, roof: L > 2 ? { lay: 0, kind: 'hip', lift: 0, sag: 0.1, e: 0.026 } : deck(1, { par: 0.012 }) })); },
      gate(G, L, w, h, st) {
        if (L === 1) return K.gate(G, L, w, h, Object.assign({}, st, { roof: [{ lay: 0, kind: 'hip', lift: 0, sag: 0.12, e: 0.06 }] })); const H = h * (L > 2 ? 1.42 : 1.18), lay = M.block;
        if (L === 2) { G.portal(0.50, H, 0.22, 0.19, 0.21, true, lay, { batter: 0.018 }); G.box(0.53, 0.020, 0.25, LY, { y: H * 0.80, s: 0.12 }); G.crown(0.50, 0.22, H, lay); for (const x of [-0.10, 0.10]) G.post(x, 0.135, 0, H * 0.74, 0.012, W1, M.palace, 4); flags(G, L, 0.175, H * 0.76, 0.133); stairs(G, 0.28, 0.14, lay); beasts(G, 0.19, 0.22, lay, st); return; }
        G.portal(0.30, H * 0.82, 0.20, 0.17, 0.23, false, lay, {}); G.box(0.32, 0.024, 0.23, M.gold, { y: H * 0.80, s: 0.12 }); towers(G, 0.27, 0, g => { g.box(0.26, H, 0.30, lay, { y: -0.03, batter: 0.026 }); for (const y of [0.42, 0.72]) g.box(0.245 - y * 0.05, 0.016, 0.285 - y * 0.05, LY, { y: H * y, s: 0.12, t: [1.3, 1.3, 1.3] }); g.box(0.215, 0.018, 0.255, LY, { y: H - 0.035, s: 0.12, t: [1.25, 1.25, 1.25] }); g.crown(0.21, 0.25, H - 0.018, lay); relief(g, 0, H * 0.58, 0.142, 0.13); g.banner(0, H * 0.50, 0.148, 0.075, 0.15); }); stairs(G, 0.28, 0.14, lay); beasts(G, 0.18, 0.24, M.block, st);
      },
      palace(G, L) {
        if (L === 1) { G.box(0.42, 0.08, 0.36, M.rubble, { y: -0.05 }); G.at(0, 0.028, 0, 0, g => { g.lathe([[0.148, 0], [0.142, 0.095]], 14, M.rubble, { s: 0.13 }); for (let i = 0; i < 7; i++) { const a = i / 7 * 2 * PI; g.at(Math.sin(a) * 0.1465, 0, Math.cos(a) * 0.1465, a, q => q.quad([-0.026, i ? 0.03 : 0.002, 0.001], [0.026, i ? 0.03 : 0.002, 0.001], [0.026, 0.078, -0.001], [-0.026, 0.078, -0.001], i ? M.win : M.door, i ? [0.30, 0.65, 0.70, 0.27] : [0.28, 0.98, 0.72, 0.24], W1, 0.9, 1)); } g.polyRoof(12, 0.195, 0.092, 0.135, Object.assign({ tip: 0.03 }, grass)); }); return; }
        const n = L === 2 ? 3 : 4, W0 = L === 2 ? 0.86 : 1.10, D0 = L === 2 ? 0.48 : 0.68; let y = -0.03, w = W0, d = D0; const hs = L === 2 ? [0.075, 0.095, 0.085] : [0.085, 0.105, 0.095, 0.085]; for (let i = 0; i < n; i++) { const h = hs[i], face = i === 0 ? null : i === n - 1 ? M.palace : LY; G.at(0, y, i ? -0.02 : 0, 0, g => { if (!face) g.box(w, h, d, M.block, { batter: 0.010 }); else { g.box(w, h, d, face, { batter: 0.004, s: 0.12, t: [1.12, 1.12, 1.12] }); const m = Math.max(3, Math.round(w / 0.09)); for (let j = 0; j < m; j++) { const x = w * ((j + 0.5) / m - 0.5); g.quad([x - 0.018, h * 0.18, d / 2 + 0.001], [x + 0.018, h * 0.18, d / 2 + 0.001], [x + 0.018, h * 0.74, d / 2 + 0.001], [x - 0.018, h * 0.74, d / 2 + 0.001], M.win, [0.34, 0.65, 0.66, 0.28], W1, 0.9, 1); } } g.box(w + 0.012, 0.014, d + 0.012, i === n - 1 && L > 2 ? M.gold : M.block, { y: h, s: 0.12, t: LT }); if (i) four((a, b) => g.box(0.07, 0.05, 0.07, LY, { x: a * (w / 2 - 0.04), z: b * (d / 2 - 0.04), y: h + 0.012, s: 0.1, t: [1.15, 1.15, 1.15] })); g.crown(w + 0.004, d + 0.004, h + 0.013, M.block); }); y += h + 0.012; w *= i ? 0.66 : 0.80; d *= i ? 0.68 : 0.72; } G.steps(0.18, hs[0] - 0.02, D0 / 2, M.block, LT); if (L > 2) G.at(0, y, -0.02, 0, g => { g.lathe([[0.030, 0], [0.036, 0.02], [0.014, 0.05], [0.020, 0.07], [0.001, 0.14]], 8, M.gold, { s: 0.15, t: [1.2, 1.05, 0.7] }); });
      },
      academy(G, L) { if (L === 1) return keep(G, 0.13, 0.44, M.rubble, { batter: 0.018, wins: [0.32] }); const g = L > 2, H = g ? 0.74 : 0.64; G.box(0.24, 0.08, 0.24, M.block, { y: -0.04 }); G.box(0.14, 0.05, 0.14, M.block, { y: 0.038, t: LT }); G.box(0.074, H, 0.074, g ? M.gold : LY, { y: 0.085, batter: 0.013, s: 0.11, t: g ? W1 : [1.2, 1.2, 1.2] }); G.lathe([[0.034, 0.085 + H], [0.026, 0.085 + H + 0.02], [0.001, 0.085 + H + 0.05]], 4, M.gold, { flat: 1, s: 0.15, a0: 0 }); },
      extra(put, L, H, Q) { if (L < 3) return; for (const [f, n, k] of [[3.42, 2.14, 0.85], [3.60, 1.98, 0.62], [0.56, 2.34, 0.7]]) { const p = Q(f, n); put('houses', p[0], p[1], SG.City3D.YAW, 0.10, 0.10, 0.5, G => { G.box(0.10, 0.06, 0.10, M.block, { y: -0.03 }); G.box(0.055 * k, 0.62 * k, 0.055 * k, LY, { y: 0.028, batter: 0.010, s: 0.1, t: [1.2, 1.2, 1.2] }); G.lathe([[0.024 * k, 0.028 + 0.62 * k], [0.001, 0.07 + 0.62 * k]], 4, M.gold, { flat: 1, s: 0.15 }); }, M.block); } },
      turret(G, L, r, h, big, st) { if (L === 1) { G.tube(r * 1.12, r, h + 0.05, M.rubble, {}); if (big) { G.lathe([[r * 0.8, h + 0.06], [r * 0.8, h + 0.13]], 10, M.win, { rep: 5, s: 0.1, fl: 1 }); G.polyRoof(12, r * 1.2, h + 0.13, r * 0.9, grass); } return; } if (big) { G.tube(r * 1.12, r, h + 0.09, M.block, { crown: 1 }); G.lathe([[r * 1.06, h * 0.75], [r * 1.05, h * 0.82]], 12, LY, { s: 0.1, t: [1.4, 1.4, 1.4] }); for (const a of [0, 0.8, -0.8]) G.at(Math.sin(a) * r * 1.10, 0, Math.cos(a) * r * 1.10, a, g => g.banner(0, h * 0.92, 0.004, 0.07, 0.17)); if (L > 2) G.at(0, h + 0.10, 0, 0, g => { g.lathe([[r * 0.6, 0], [r * 0.6, 0.07]], 10, M.palace, { rep: 5, s: 0.1, fl: 1 }); g.polyRoof(12, r * 0.95, 0.07, r * 0.8, grass); }); } else { G.box(r * 2, h + 0.06, r * 2, M.block, { y: -0.04, batter: 0.010 }); G.at(0, h + 0.02, 0, 0, g => { g.box(r * 1.5, 0.06, r * 1.5, M.win, { s: 0.10 }); g.polyRoof(4, r * 1.05, 0.06, r * 0.7, { lay: 0, lift: 0, sag: 0.15 }); }); } },
      belfry(G, L) { keep(G, 0.12, 0.26, LY, { wins: [0.10], t: [1.15, 1.15, 1.15], crown: 0 }); G.polyRoof(4, 0.09, 0.22, 0.07, { lay: 0, lift: 0, sag: 0.15 }); } }; }
})();

;
/* ==== js/music-world.js ==== */
'use strict';
/* ==========================================================================
   背景音乐 · 各地域变奏（全新创作；记谱法见 js/music.js 文件头）
   SG.Sfx.setCulture(culture) 之后，map / battle 换成 key = 'map@<地域>' / 'battle@<地域>'。
   未覆盖的文化按 SG.Music.cultureFallback 回退（german → celt，tarim → kushan，sarmatian → steppe，
   yi → seasia，nanman → han；第三版 india → kushan（拉格曲），africa / moor → arab）。

   地域    曲目（map / battle）          调式 · 乐器
   wa      邪马台 / 倭国大乱            都节音阶（In，E / A）· 尺八 筝 筱笛 太鼓
   korea   三韩 / 高句丽                界面调（la 调式）12/8 长短 · 大笒 奚琴 伽倻琴 觱篥 太平箫 杖鼓 小金 钲 北
   steppe  漠北 / 控弦之士              五声（长调）12/8 马步 · 马头琴 呼麦 喉音 托布秀尔 萨满鼓 马蹄
   seasia  扶南 / 象兵                  斯连德罗（slendro）/ 佩洛格（pelog）音律 · 甘美兰 苏林笛 肯当鼓
   kushan  犍陀罗 / 贵霜铁骑            拉格 Yaman / Bhairav · 西塔尔 坦布拉 班苏里 塔布拉（三拍子 teental）
   persia  泰西封 / 安息箭雨            Shur / Chahargah 调式（含 1/4 音）· 奈伊 桑图尔 卡曼恰 通巴克 达夫 号角
   arab    帕尔米拉 / 沙漠铁骑          Maqam Rast（中立音）/ Hijaz · 乌德 卡龙 奈伊 达布卡（Maqsum / Saidi）
   roman   罗马和平 / 军团              多利亚 / 爱奥利亚 · 阿夫洛斯管 里拉琴 罗马号角 框鼓 战鼓
   celt    迷雾高地 / 战笛              多利亚慢歌 3/4 / 混合利底亚风笛进行曲 12/8 · 哨笛 竖琴 风笛 宝思兰 小军鼓
   ========================================================================== */
(function () {
  const MU = window.SG && window.SG.Music;
  if (!MU) return;

  // ---------------------------------------------------------------- 工具 --
  const J = a => a.join(' | ') + ' |';                       // 小节数组 → 谱
  const rep = (bar, n) => J(Array(n).fill(bar));
  const gal = c => `${c}:2 ${c} ${c}:2 ${c} ${c}:2 ${c} ${c}:2 ${c}`;   // 12/8 马步（长-短 ×4）
  const up = n => n.endsWith(',') ? n.slice(0, -1) : n + "'";
  // 甘美兰：由一个“锣段”（gongan，4 小节 × 4 拍的骨干旋律 balungan）派生各声部
  //   sr 骨干  pk 加花（每音两次，peking）  bn 博南 mipil（ab ab cd cd）  gd 金德尔八度
  //   kn 克农（每小节末拍）  kp 肯普尔（2–4 小节第 2 拍）  gg 大锣（段末）
  function gongan(bal) {
    const bars = bal.split('|').map(s => s.trim()).filter(Boolean).map(b => b.split(/\s+/));
    return {
      sr: J(bars.map(b => b.join(' '))),
      pk: J(bars.map(b => b.map(n => `${n}_ ${n}_`).join(' '))),
      bn: J(bars.map(b => `${b[0]}_ ${b[1]}_ ${b[0]}_ ${b[1]}_ ${b[2]}_ ${b[3]}_ ${b[2]}_ ${b[3]}_`)),
      gd: J(bars.map(b => b.map(n => `${n}_ ${up(n)}_`).join(' '))),
      kn: J(bars.map(b => `0:3 ${b[3]}`)),
      kp: J(bars.map((b, i) => i ? `0 ${b[1]} 0:2` : '0:4')),
      gg: J(bars.map((b, i) => i === bars.length - 1 ? `0:3 ${b[3]}` : '0:4')),
    };
  }
  function cat() {   // 把多个锣段首尾相接
    const o = {};
    for (const g of arguments) for (const k in g) o[k] = (o[k] ? o[k] + ' ' : '') + g[k];
    return o;
  }

  // ======================================================================
  // 倭 · 战略地图「邪马台」 1=C 都节音阶（E F A B C，主音 E） ♩=66
  // 尺八独吟，筝的分解和弦如水波；B 段筝奏新旋律、尺八应答；A' 尺八登上高音 E 后以 F→E 收束
  // 曲式：引子(2) ‖: A(8) B(8) A'(8) 尾(2) :‖  ≈ 7 + 95 秒
  // ======================================================================
  {
    const kE = `3,_ 7,_ 3_ 4_ 7:2`, kAm = `6,_ 3_ 6_ 7_ 1':2`, kF = `4,_ 1_ 4_ 6_ 1':2`;
    const KE = `3,_ 7,_ 3_ 4_ 7_ 4_ 3_ 7,_`, KAm = `6,_ 3_ 6_ 7_ 1'_ 7_ 6_ 3_`, KF = `4,_ 1_ 4_ 6_ 1'_ 6_ 4_ 1_`;
    const E = `3+7+3':4`, Am = `3+6+1':4`, F = `4+1'+3':4`;
    MU.add('map@wa', {
      title: '邪马台', key: 'C', bpm: 66, meter: 4, scale: "3 4 6 7 1'", gain: 1.15,
      voices: {
        sk: { inst: 'shakuhachi', oct: 0, pan: -0.06 },
        ko: { inst: 'koto', oct: 0, pan: 0.24 },
        kl: { inst: 'koto', oct: 0, pan: -0.3, gain: 0.8 },
        pad: { inst: 'strings', oct: -1, gain: 0.5 },
        cho: { inst: 'choirOo', oct: -1, gain: 0.45 },
        bs: { inst: 'lowstr', oct: -2, gain: 0.75 },
      },
      kit: { D: { inst: 'taiko', art: 0 }, k: { inst: 'taiko', art: 1, pan: 0.2 }, s: { inst: 'taiko', art: 2, pan: -0.2 } },
      pats: {
        don: { D: 'o...............' },
        ka: { k: '............o.o.' },
        shime: { s: 'o.......o...o...', k: '....o.......o...' },
        shimeE: { s: 'o.......o.o.oooo', k: '....o...........' },
        walk: { D: 'o.......o.......', s: '....o.......o...', k: '..........o...o.' },
      },
      sections: {
        intro: {
          ko: `!mp 0:2 3'&:2 | 0:4 |`,
          kl: `!p ${kE} | ${kE} |`,
          pad: `!pp ${E} | ${E} |`,
          bs: `!p 3:4 | 3:4 |`,
          dr: 'don _',
        },
        A: {
          sk: `!mp 3:2 4 6 | 7:3 1'_ 7_ | 6 4 6. 4_ | 3~:4 ; | 6/:2 7 1' | 7. 6_ 4 6 | 7 1' 7 6 | 7~:3 0 |`,
          kl: `!p ${kE} | ${kE} | ${kAm} | ${kE} | ${kAm} | ${kF} | ${kAm} | ${kE} |`,
          pad: `!pp ${E} | ${E} | ${Am} | ${E} | ${Am} | ${F} | ${Am} | ${E} |`,
          bs: `!p 3:4 | 3:4 | 6:4 | 3:4 | 6:4 | 4:4 | 6:4 | 3:4 |`,
          dr: 'don _ _ ka don _ _ ka',
        },
        B: {
          ko: `!mf 6:2 3' 4'_ 3'_ | 1':2 7 6 | 4 6 1' 7_ 6_ | 7:4* | 6:2 3' 6' | 4':2 3' 1'_ 7_ | 6 4 6 7 | 3':4* |`,
          sk: `0:4 | 0:4 | 0:4 | 0:2 !mp 6_ 7_ 1'/ | 0:4 | 0:4 | 0:4 | 0:2 1'_ 7_ 6 |`,
          kl: `!mp ${KAm} | ${KAm} | ${KF} | ${KE} | ${KAm} | ${KF} | ${KF} | ${KE} |`,
          pad: `!p ${Am} | ${Am} | ${F} | ${E} | ${Am} | ${F} | ${F} | ${E} |`,
          cho: `!pp ${Am} | ${Am} | ${F} | ${E} | !< ${Am} | ${F} | ${F} | ${E} !p |`,
          bs: `!mp 6:4 | 6:4 | 4:4 | 3:4 | 6:4 | 4:4 | 4:4 | 3:4 |`,
          dr: 'shime*7 shimeE',
        },
        A2: {
          sk: `!mf 3:2 4 6 | 7:3 1'_ 7_ | 6 4 6. 4_ | 3~:4 ; | 6/:2 7 1' | 3':3~ 1'_ 7_ | 1' 7 6 4 | 3~:4 |`,
          ko: `!mp 0:4 | 0:2 3'_ 1'_ 7 | 0:4 | 0 3_ 4_ 6 7 | 6:2 7 1' | 3':3* 1'_ 7_ | 1' 7 6 4 | 3:4* |`,
          kl: `!mp ${KE} | ${KE} | ${KAm} | ${KE} | ${KAm} | ${KAm} | ${KF} | ${KE} |`,
          pad: `!p ${E} | ${E} | ${Am} | ${E} | !< ${Am} | ${Am} | ${F} | ${E} !mp |`,
          cho: `0:4 | 0:4 | 0:4 | 0:4 | !p ${Am} | 3+6+3':4 | ${F} | ${E} |`,
          bs: `!mp 3:4 | 3:4 | 6:4 | 3:4 | 6:4 | 6:4 | 4:4 | 3:4 |`,
          dr: 'walk*7 shimeE',
        },
      },
      form: ['intro', 'A', 'B', 'A2', 'intro'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 倭 · 战场「倭国大乱」 1=F 都节音阶（A Bb D E F，主音 A） ♩=132
  // 太鼓群（大太鼓、长胴、締太鼓、当り鉦）驱动；尺八吹主题，筝轮指与十六分音符快弹，
  // C 段筱笛长鸣、圆号与合唱渐强，A' 全奏（筱笛高八度重奏主题）
  // 曲式：引子(4) ‖: A(8) B(8) C(8) A'(8) 太鼓独奏(4) :‖  ≈ 7 + 65 秒
  // ======================================================================
  {
    const OA = `3,_ 3,_ 3_ 3,_ 4_ 3,_ 7,_ 6,_`, OBb = `4,_ 4,_ 4_ 4,_ 6_ 4,_ 1_ 6,_`, OF = `1,_ 1,_ 1_ 1,_ 3_ 1,_ 7,_ 6,_`,
      OD = `6,_ 6,_ 6_ 6,_ 1'_ 6,_ 3_ 7,_`, OE = `7,,_ 7,,_ 7,_ 7,,_ 1_ 7,,_ 4,_ 3,_`, OBbE = `4,_ 4,_ 4_ 4,_ 7,,_ 7,,_ 7,_ 7,,_`;
    const hA = `3+7+3'`, hBb = `4+6+1'`, hF = `1+3+7`, hD = `6,+1+3`, hE = `7,+3+7`;
    const THEME = `3 - 4 6 | 7:2 6 4 | 3 4 6 1' | 7~:3 0 | 6 - 7 1' | 3':2 1' 7 | 6 4 7. 6_ | 3~:3 0 |`;
    const RA = `3__ 4__ 6__ 7__ 1'__ 7__ 6__ 4__ 3__ 4__ 6__ 7__ 1'__ 3'__ 1'__ 7__`,
      RF = `1__ 3__ 4__ 6__ 7__ 6__ 4__ 3__ 1__ 3__ 4__ 6__ 1'__ 7__ 6__ 4__`,
      RD = `6,__ 7,__ 1__ 3__ 4__ 3__ 1__ 7,__ 6,__ 7,__ 1__ 3__ 6__ 4__ 3__ 1__`,
      RE = `7,__ 1__ 3__ 4__ 6__ 4__ 3__ 1__ 7,__ 1__ 3__ 4__ 7__ 6__ 4__ 3__`;
    MU.add('battle@wa', {
      title: '倭国大乱', key: 'F', bpm: 132, meter: 4, scale: "3 4 6 7 1'", gain: 0.95,
      voices: {
        sk: { inst: 'shakuhachi', oct: 0, pan: -0.08 },
        sb: { inst: 'shinobue', oct: 0, pan: 0.15, gain: 0.8 },
        ko: { inst: 'koto', oct: 0, pan: 0.3 },
        os: { inst: 'stab', oct: -1, pan: 0.05 },
        ls: { inst: 'lowstr', oct: -2 },
        hns: { inst: 'horns', oct: -1, pan: -0.25, gain: 0.85 },
        cho: { inst: 'choir', oct: -1, gain: 0.7 },
        tp: { inst: 'timpani', oct: -2 },
      },
      kit: {
        O: { inst: 'wardrum', art: 0 },             // 大太鼓
        D: { inst: 'taiko', art: 0, pan: -0.08 },   // 长胴太鼓
        k: { inst: 'taiko', art: 1, pan: 0.2 },     // 鼓边（ka）
        s: { inst: 'taiko', art: 2, pan: -0.22 },   // 締太鼓
        x: { inst: 'kkwaeng', art: 1, pan: 0.35 },  // 当り鉦
      },
      pats: {
        i1: { O: 'X...............', s: '........o.o.o.o.' },
        i2: { O: 'X.......X.......', s: 'o.o.o.o.o.o.o.o.', k: '....x.......x...' },
        i3: { O: 'X.......X.......', D: '....x.x.....x.x.', s: 'o.o.o.o.o.o.o.o.' },
        i4: { O: 'X...X...X...X...', D: 'X.x.X.x.XxxxXXXX', s: 'rrrrrrrrrrrrrrrr' },
        dA: { D: 'X.....x.X.......', k: '....x.......x...', s: 'o.o.o.o.o.o.o.o.' },
        dA2: { O: 'X...............', D: 'X.....x.X...x.x.', k: '....x.........x.', s: 'o.o.o.o.o.o.x.x.' },
        dB: { O: 'X.......X.......', D: '....x.x.....x.xx', k: '..x.......x.....', x: 'x...x...x...x...' },
        dB2: { O: 'X.......X.......', D: '....x.x...x.x.xx', k: '..x.......x.....', x: 'x...x...x...x...' },
        dBr: { O: 'X...X...X...X...', D: 'X.x.X.x.XxxxXXXX', s: '........rrrrrrrr' },
        dC: { D: 'X...x...X...x...', s: 'o.o.o.o.o.o.o.o.', x: 'x.x.x.x.x.x.x.x.', k: '..x...x...x...x.' },
        dC2: { D: 'X...x...X.x.x.x.', s: 'o.o.o.o.x.x.xxxx', x: 'x.x.x.x.x.x.x.x.' },
        dT: { O: 'X.......X.......', D: 'X..x..x.X..x.xx.', k: '....x.......x...', s: 'o.o.o.o.o.o.o.o.', x: 'x...x...x...x...' },
        dT2: { O: 'X.......X...X...', D: 'X..x..x.X.x.xxxx', k: '....x...........', s: 'o.o.o.o.o.o.rrrr' },
        so1: { O: 'X.......X.......', D: '....X.X.....X.X.', k: 'x.x.....x.x.....' },
        so2: { O: 'X...............', D: 'X.X.X.X.X.xxX.X.', s: 'o.o.o.o.o.o.o.o.' },
        so3: { O: 'X.......X...X...', D: 'X.X.X.X.XxXxXXXX', s: 'rrrrrrrrrrrrrrrr', x: 'X...............' },
      },
      sections: {
        intro: {
          os: `0:4 | 0:4 | !mf ${OA} | !< ${OA} !f |`,
          ls: `!mf 3:4 | 3:4 | 3:4 | 3:4 |`,
          tp: `!mf 3:4 | 0:4 | 3:4 | !< 3* 3* 3* 3* !f |`,
          ko: `0:4 | !mf 0:2 3'&:2 | 0:4 | 0:2 !f 3'&:2 |`,
          dr: 'i1 i2 i3 i4',
        },
        A: {
          sk: `!f ${THEME}`,
          os: `!f ${OA} | ${OBb} | ${OF} | ${OE} | ${OD} | ${OF} | ${OBbE} | ${OA} |`,
          ls: `!f 3:4 | 4:4 | 1:4 | 7,:4 | 6,:4 | 1:4 | 4:2 7,:2 | 3:4 |`,
          tp: `!f 3:4 | 0:4 | 0:4 | 7,:2 7,_ 7,_ 7, | 6,:4 | 0:4 | 0:4 | 3_ 3_ 3 3 0 |`,
          dr: 'dA dA dA dA2 dA dA dA dA2',
        },
        B: {
          sk: `!mf 6, - 7, 1 | 3 1 7, 6, | 4,:3 6,_ 7,_ | 6,~:3 0 | 6, - 7, 1 | 3 4 6 4 | 3 1 7, 1 | 7,~:3 0 |`,
          ko: `!mf 6,+3+6:2* 0:2 | 0 6_ 7_ 1' 3' | 4,+1+4:2* 0:2 | 0 6_ 7_ 1' 6 | 6,+3+6:2* 0:2 | 0 3_ 4_ 6 7 | 1+3+1':2* 7,+3+7:2* | 7:4* |`,
          os: `!mf ${OD} | ${OD} | ${OBb} | ${OD} | ${OD} | ${OBb} | ${OF} | ${OE} |`,
          ls: `!f 6,:4 | 6,:4 | 4:4 | 6,:4 | 6,:4 | 4:4 | 1:4 | 7,:4 |`,
          hns: `!mp ${hD}:4 | ${hD}:4 | ${hBb}:4 | ${hD}:4 | !< ${hD}:4 | ${hBb}:4 | ${hF}:4 | ${hE}:4 !f |`,
          tp: `!f 6,:4 | 0:4 | 4:4 | 0:4 | 6,:4 | 0:4 | 1:2 1 1 | 7,* 7,* 7,* 7,* |`,
          dr: 'dB dB dB dB2 dB dB dB dBr',
        },
        C: {
          ko: `!mf ${RA} | ${RA} | ${RF} | ${RE} | !< ${RD} | ${RF} | ${RA} | ${RE} !f |`,
          sb: `!f 3':4~ | 0:4 | 1':3 7 | 7:4~ | 6':4~ | 0:2 4' 3' | 1':2 3':2 | 7':4~ |`,
          os: `!f ${OA} | ${OA} | ${OF} | ${OE} | ${OD} | ${OF} | ${OA} | ${OE} |`,
          ls: `!f 3:4 | 3:4 | 1:4 | 7,:4 | 6,:4 | 1:4 | 3:4 | 7,:4 |`,
          hns: `!mf ${hA}:4 | ${hA}:4 | ${hF}:4 | ${hE}:4 | !< ${hD}:4 | ${hF}:4 | ${hA}:4 | ${hE}:4 !ff |`,
          cho: `0:4 | 0:4 | 0:4 | 0:4 | !mp !< ${hD}:4 | ${hF}:4 | ${hA}:4 | ${hE}:4 !f |`,
          tp: `!f 3:4 | 0:4 | 1:4 | 7,:4 | 6,:4 | 1:4 | 3:4 | !< 7,* 7,* 7,* 7,* !ff |`,
          dr: 'dC dC dC dC2 dC dC dC2 dBr',
        },
        A2: {
          from: 'A',
          sb: `!f ${THEME}`,
          oct: { sb: 1 },
          hns: `!f ${hA}:4 | ${hBb}:4 | ${hF}:4 | ${hE}:4 | ${hD}:4 | ${hF}:4 | ${hBb}:2 ${hE}:2 | ${hA}:4 |`,
          cho: `!f ${hA}:4 | ${hBb}:4 | ${hF}:4 | ${hE}:4 | ${hD}:4 | ${hF}:4 | ${hBb}:2 ${hE}:2 | ${hA}:4 |`,
          ko: `!f ${hA}:2* 0:2 | ${hBb}:2* 0:2 | ${hF}:2* 0:2 | ${hE}:2* 0:2 | ${hD}:2* 0:2 | ${hF}:2* 0:2 | ${hBb}:2* ${hE}:2* | 3'&:4 |`,
          dr: 'dT dT dT dT2 dT dT dT dT2',
        },
        brk: {
          os: `0:4 | 0:4 | !mf ${OA} | !< ${OA} !f |`,
          ls: `!mf 3:4 | 0:4 | 3:4 | 3:4 |`,
          dr: 'so1 so2 so1 so3',
        },
      },
      form: ['intro', 'A', 'B', 'C', 'A2', 'brk'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 高句丽·百济·新罗 · 战略地图「三韩」 1=Eb 界面调（la 调式，主音 C） 12/8 古格里长短 ♪=186
  // 大笒吹奏 la 上的深揉（弄弦）、re→do 的折音；伽倻琴以散调的拨弦与滑按应答；B 段奚琴登高
  // 曲式：引子·伽倻琴(2) ‖: A 大笒(8) B 奚琴(8) A' 大笒 + 奚琴(8) :‖  ≈ 8 + 93 秒
  // ======================================================================
  {
    const C5 = `6,+3+6:12`, F4 = `2+5+1':12`, Eb = `1+3+5:12`, Fs = `2+5+6:12`;
    const DG_A = `6,:6~ 1:3 2:3 | 3:6~ 2:3 1:3\\ | 2:3 3:3 5:3 3:3 | 6:9~ 0:3 | 5:3 3:3 2:3 3:2 5 | 3:6~ 2:3 1:3 | 6,:3 1:3 2:3 1:2 6, | 6,:9~ 0:3 |`;
    MU.add('map@korea', {
      title: '三韩', key: 'Eb', bpm: 186, meter: 12, scale: '6, 1 2 3 5', gain: 1.05,
      accents: [1.1, 0.86, 0.9, 1.0, 0.86, 0.9, 1.05, 0.86, 0.9, 1.0, 0.86, 0.9],
      voices: {
        dg: { inst: 'daegeum', oct: 0, pan: -0.08 },
        hg: { inst: 'haegeum', oct: 0, pan: 0.22 },
        gy: { inst: 'gayageum', oct: 0, pan: -0.25 },
        gl: { inst: 'gayageum', oct: -1, pan: 0.3, gain: 0.85 },
        pad: { inst: 'strings', oct: -1, gain: 0.45 },
        bs: { inst: 'lowstr', oct: -2, gain: 0.7 },
      },
      kit: { J: { inst: 'janggu', art: 2 }, d: { inst: 'janggu', art: 1, pan: 0.2 }, j: { inst: 'janggu', art: 0, pan: -0.15 }, B: { inst: 'buk', art: 0, pan: -0.1 }, G: { inst: 'jing', pan: 0.1 } },
      pats: {
        gG: { _step: 1, G: 'o...........' },
        gut: { _step: 1, J: 'x.....o.....', d: '...o.o...o.o' },
        gutB: { _step: 1, J: 'x.....x.....', d: '...x.o...x.o', j: '.........o..' },
        gutE: { _step: 1, J: 'x.....x.....', d: '...x.o.x.xxx', B: 'x.....x.....' },
        gutG: { _step: 1, G: 'o...........', J: 'x.....x.....', d: '...x.o...x.o' },
      },
      sections: {
        intro: {
          gy: `!mf 6,:3~ 3:3 2:2 1 6,:3~ | 1:3\\ 2 1 6, 6,:6~ |`,
          gl: `!mp 6,:6 0:6 | 3,:6 6,:6 |`,
          pad: `!pp ${C5} | ${C5} |`,
          dr: 'gG _',
        },
        A: {
          dg: `!mp ${DG_A}`,
          gy: `!p 6,:6 3:6 | 3:6 1:6 | 2:6 5:6 | 0:3 !mp 6 5 3 2:3 1:3\\ | !p 5:6 3:6 | 3:6 1:6 | 6,:6 2:6 | 0:3 !mp 3 2 1 6,:6~ |`,
          gl: `!p 6,:6 3,:6 | 6,:6 3,:6 | 2,:6 6,:6 | 6,:6 3,:6 | 3,:6 6,:6 | 6,:6 3,:6 | 2,:6 6,:6 | 6,:12 |`,
          pad: `!pp ${C5} | ${C5} | ${F4} | ${C5} | ${Eb} | ${C5} | ${Fs} | ${C5} |`,
          bs: `!p 6,:12 | 6,:12 | 2:12 | 6,:12 | 1:12 | 6,:12 | 2:12 | 6,:12 |`,
          dr: 'gutG gut*7',
        },
        B: {
          hg: `!mf 3:6~ 5:3 6:3 | 1':6~ 6:3 5:3 | 6:3 5:3 3:3 2:3 | 3:9~ 0:3 | 5:3 6:3 1':3 2':3 | 3':6~ 2':3 1':3\\ | 6:3 5:3 3:3 5:2 6 | 6:9~ 0:3 |`,
          dg: `0:12 | 0:12 | 0:12 | 0:6 !p 6:3 5:3 | 0:12 | 0:12 | 0:12 | 0:6 3:3 2:3 |`,
          gy: `!mp 6,:3 3:3 6:3 3:3 | 1:3 5:3 1':3 5:3 | 2:3 6:3 2':3 6:3 | 3:3 6:3 3':3~ 0:3 | 1:3 5:3 1':3 5:3 | 3:3 6:3 3':3 6:3 | 2:3 5:3 6:3 5:3 | 6,:3 3:3 6:6~ |`,
          gl: `!mp 6,:6 3,:6 | 1:6 5,:6 | 2,:6 6,:6 | 3,:6 6,:6 | 1:6 5,:6 | 3,:6 6,:6 | 2,:6 6,:6 | 6,:12 |`,
          pad: `!p ${C5} | ${Eb} | ${F4} | ${C5} | ${Eb} | ${C5} | ${Fs} | ${C5} |`,
          bs: `!p 6,:12 | 1:12 | 2:12 | 6,:12 | 1:12 | 6,:12 | 2:12 | 6,:12 |`,
          dr: 'gutB*7 gutE',
        },
        A2: {
          from: 'A',
          dg: `!mf ${DG_A}`,
          hg: `!mp 6,:12~ | 3:12~ | 2:6 5:6 | 6:12~ | 5:6 2:6 | 3:12~ | 6,:6 2:6 | 6,:12~ |`,
          pad: `!p ${C5} | ${C5} | ${F4} | ${C5} | ${Eb} | ${C5} | ${Fs} | ${C5} |`,
          dr: 'gutG gutB*6 gutE',
        },
      },
      form: ['intro', 'A', 'B', 'A2'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 高句丽 · 战场「高句丽」 1=F 界面调（主音 D） 12/8 紧中中长短 ♪=330（附点四分 = 110）
  // 农乐的小金领奏、杖鼓与北、钲标示大拍；太平箫吹主题，觱篥与奚琴对答，伽倻琴疾奏
  // 曲式：引子(2) ‖: A 太平箫(8) B 觱篥 + 奚琴(8) C 农乐鼓段(8) A' 全奏(8) 收(4) :‖  ≈ 4 + 79 秒
  // ======================================================================
  {
    const OSD = `6,:2 6, 6,:2 3, 6,:2 6, 1:2 6,`, OSF = `1:2 1 1:2 5, 1:2 1 3:2 1`, OSG = `2:2 2 2:2 6, 2:2 2 5:2 2`, OSC = `5,:2 5, 5,:2 2, 5,:2 5, 1:2 5,`;
    const R1 = `6, 1 2 3 5 3 2 1 6, 1 2 3`, R2 = `5 6 1' 6 5 3 2 3 5 6 5 3`, R3 = `1 2 3 5 6 5 3 2 1 2 3 5`, R4 = `6 5 3 2 1 6, 1 2 3 2 1 6,`;
    const Dm = `6,+1+3`, F = `1+3+5`, Gs = `2+5+6`, C = `5,+2+5`;
    const THEME = `6,:3 1:3 2:3 3:3 | 5:3 3:2 2 1:3 6,:3 | 1:3 2:3 3:2 5 6:3 | 6:9~ 0:3 | 6:3 5:2 3 5:3 3:3 | 2:3 3:2 2 1:3 2:3 | 3:3 1:3 6,:2 5, 6,:3 | 6,:9~ 0:3 |`;
    MU.add('battle@korea', {
      title: '高句丽', key: 'F', bpm: 330, meter: 12, scale: '6, 1 2 3 5', gain: 0.95,
      accents: [1.15, 0.84, 0.9, 1.05, 0.84, 0.9, 1.1, 0.84, 0.9, 1.05, 0.84, 0.9],
      voices: {
        tp: { inst: 'suona', oct: 0, pan: 0.1 },          // 太平箫
        pr: { inst: 'piri', oct: 0, pan: -0.12 },
        hg: { inst: 'haegeum', oct: 0, pan: 0.25 },
        gy: { inst: 'gayageum', oct: 0, pan: -0.3, gain: 0.9 },
        os: { inst: 'stab', oct: -1 },
        ls: { inst: 'lowstr', oct: -2 },
        hns: { inst: 'horns', oct: -1, pan: -0.2, gain: 0.85 },
        ti: { inst: 'timpani', oct: -2 },
      },
      kit: {
        K: { inst: 'kkwaeng', art: 0, pan: 0.3 }, k: { inst: 'kkwaeng', art: 1, pan: 0.3 },
        J: { inst: 'janggu', art: 2 }, d: { inst: 'janggu', art: 1, pan: 0.15 }, j: { inst: 'janggu', art: 0, pan: -0.15 },
        B: { inst: 'buk', art: 0, pan: -0.2 }, b: { inst: 'buk', art: 1, pan: -0.2 }, G: { inst: 'jing', pan: 0.05 },
      },
      pats: {
        i1: { _step: 1, G: 'X...........', K: 'X.....X.....', B: 'X.....X.....' },
        i2: { _step: 1, K: 'X.xX.xX.xXxx', J: 'X..X..X..XXX', B: 'X..X..X..X..' },
        pA: { _step: 1, K: 'X.xX.xX.xX.x', J: 'X.....X.....', d: '...x.....x..', B: 'X...........' },
        pA2: { _step: 1, K: 'X.xX.xX.xXxx', J: 'X.....X..x..', d: '..x..x..x..x', B: 'X.....X.....' },
        pE: { _step: 1, G: 'X...........', K: 'X.xX.xXxxXxx', J: 'X..X..X..XXX', B: 'X..X..X..X..' },
        pB: { _step: 1, k: 'x.xx.xx.xx.x', J: 'X.....X.....', d: '...x.x...x.x', j: '......o.....', B: 'X...........' },
        pBE: { _step: 1, G: 'X...........', k: 'x.xx.xx.xx.x', J: 'X.....X..XXX', d: '...x.x......', B: 'X.....X.....' },
        pC1: { _step: 1, K: 'X.xX.xX.xX.x', J: 'X..x..X..x..', d: '.x..x..x..x.', B: 'X.....X.....', b: '...x.....x..' },
        pC2: { _step: 1, K: 'XxxXxxXxxXxx', J: 'X.xX.xX.xX.x', B: 'X..X..X..X..' },
        pC3: { _step: 1, G: 'X...........', K: 'X..X..X..X..', J: 'X.....X.....', B: 'X.....X.....', b: '..x..x..x..x' },
        pT: { _step: 1, K: 'X.xX.xX.xX.x', J: 'X..x..X..x..', d: '.x..x..x..x.', B: 'X.....X..X..' },
        pTE: { _step: 1, G: 'X...........', K: 'XxxXxxXxxXXX', J: 'X..X..X..XXX', B: 'X..X..X..XXX' },
        pK1: { _step: 1, G: 'X...........', K: 'X.xX.xX.xX.x', B: 'X.....X.....' },
        pK2: { _step: 1, K: 'X.xx.xX.xxXX', J: 'X..X..X..X..', B: 'X..X..X..XXX' },
      },
      sections: {
        intro: {
          os: `0:12 | !mf !< ${OSD} !f |`,
          ti: `!mf 6,:12 | !< 6,:3* 6,:3* 6,:3* 6,:3* !f |`,
          dr: 'i1 i2',
        },
        A: {
          tp: `!f ${THEME}`,
          os: `!f ${OSD} | ${OSF} | ${OSF} | ${OSD} | ${OSD} | ${OSG} | ${OSF} | ${OSD} |`,
          ls: `!f 6,:12 | 1:12 | 1:12 | 6,:12 | 6,:12 | 2:12 | 1:12 | 6,:12 |`,
          gy: `0:12 | 0:12 | 0:12 | 0:6 !mf 6 5 3 2 1 6, | 0:12 | 0:12 | 0:12 | 0:6 3 2 1 6, 5, 6, |`,
          ti: `!f 6,:12 | 0:12 | 1:12 | 6,:6 6,:3 6,:3 | 6,:12 | 0:12 | 1:12 | 6,:3 6,:3 6,:6 |`,
          dr: 'pA pA pA pA2 pA pA pA pE',
        },
        B: {
          pr: `!mf 3:6 2:3 1:3 | 6,:3 1:3 2:6 | 3:3 5:3 3:3 2:3 | 1:9~ 0:3 | 2:6 3:3 5:3 | 6:3 5:3 3:6 | 2:3 1:3 6,:3 1:3 | 2:9~ 0:3 |`,
          hg: `0:12 | 0:6 !mp 6:3 5:3 | 0:12 | 0:6 3:3 5:3 | 0:12 | 0:6 1':3 6:3 | 0:12 | 0:6 6:3 1':3 |`,
          gy: `!mp ${R1} | ${R1} | ${R3} | ${R4} | ${R3} | ${R2} | ${R4} | ${R1} |`,
          os: `!mf ${OSF} | ${OSD} | ${OSF} | ${OSF} | ${OSG} | ${OSD} | ${OSD} | ${OSG} |`,
          ls: `!mf 1:12 | 6,:12 | 1:12 | 1:12 | 2:12 | 6,:12 | 6,:12 | 2:12 |`,
          hns: `!mp ${F}:12 | ${Dm}:12 | ${F}:12 | ${F}:12 | ${Gs}:12 | ${Dm}:12 | ${Dm}:12 | !< ${Gs}:12 !f |`,
          dr: 'pB*7 pBE',
        },
        C: {
          hg: `!f 6:12~ | 5:6 3:6 | 6:12~ | 1':6 6:6 | 2':12~ | 1':6 6:6 | 5:6 3:6 | 6:12~ |`,
          gy: `!mf ${R1} | ${R3} | ${R1} | ${R2} | ${R3} | ${R2} | ${R4} | ${R1} |`,
          os: `!f ${OSD} | ${OSD} | ${OSD} | ${OSF} | ${OSG} | ${OSF} | ${OSC} | ${OSD} |`,
          ls: `!f 6,:12 | 6,:12 | 6,:12 | 1:12 | 2:12 | 1:12 | 5,:12 | 6,:12 |`,
          ti: `!f 6,:3 0:9 | 6,:3 0:9 | 6,:3 0:9 | 1:3 0:9 | 2:3 0:9 | 1:3 0:9 | !< 5,:3* 5,:3* 5,:3* 5,:3* | 6,:3* 6,:3* 6,:3* 6,:3* !ff |`,
          dr: 'pC1 pC1 pC2 pC3 pC1 pC1 pC2 pTE',
        },
        A2: {
          from: 'A',
          tp: `!ff ${THEME}`,
          pr: `!mf ${THEME}`,
          hns: `!f ${Dm}:12 | ${F}:12 | ${F}:12 | ${Dm}:12 | ${Dm}:12 | ${Gs}:12 | ${F}:12 | ${Dm}:12 |`,
          gy: `!mf ${R1} | ${R3} | ${R3} | ${R4} | ${R1} | ${R2} | ${R3} | ${R4} |`,
          dr: 'pT pT pT pA2 pT pT pT pTE',
        },
        brk: {
          os: `0:12 | 0:12 | !mf ${OSD} | !< ${OSD} !f |`,
          ti: `!f 6,:12 | 0:12 | 6,:12 | !< 6,:3* 6,:3* 6,:3* 6,:3* !ff |`,
          dr: 'pK1 pK2 pK1 pTE',
        },
      },
      form: ['intro', 'A', 'B', 'C', 'A2', 'brk'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 草原 · 战略地图「漠北」 1=A 五声（宫调，长调） 12/8 马步 ♪=204
  // 马头琴唱长调（urtyn duu：长音、八度跳进、拖腔），托布秀尔以马步节奏拨奏，喉音低吟作持续音；
  // B 段呼麦在 A 的泛音列上吹出口哨般的旋律，马头琴低声应答
  // 曲式：引子(2) ‖: A 马头琴(8) B 呼麦(8) A' 马头琴高八度(8) :‖  ≈ 7 + 85 秒
  // ======================================================================
  {
    const dA = '1+5', dE = '5,+2', dF = '6,+3';
    const pA = `1+5+3':12`, pE = `5,+2+5:12`, pF = `6,+3+6:12`;
    const MK_A = `1:3 5:6~ 6 5 3 | 5:9~ 3 2 1 | 2:3 3:3 5:3 6 1' 6 | 5:12~ | 1':6~ 6:2 5 6:3 | 5:3 3:3 2 3 2 1:3 | 6,:3 1:3 2:3 3 2 1 | 1:12~ |`;
    MU.add('map@steppe', {
      title: '漠北', key: 'A', bpm: 204, meter: 12, scale: '1 2 3 5 6', gain: 0.82,   // 各地图曲响度对齐到约 −21 dB
      accents: [1.08, 0.84, 0.92, 1.0, 0.84, 0.92, 1.04, 0.84, 0.92, 1.0, 0.84, 0.92],
      voices: {
        mk: { inst: 'morin', oct: -1, pan: -0.05 },
        ot: { inst: 'overtone', oct: 1, pan: 0.12, drone: '1,,' },
        kg: { inst: 'kargyraa', oct: -2, gain: 0.7 },
        db: { inst: 'dombra', oct: -1, pan: 0.3, gain: 0.85 },
        pad: { inst: 'strings', oct: -1, gain: 0.45 },
        bs: { inst: 'lowstr', oct: -2, gain: 0.7 },
      },
      kit: { S: { inst: 'shamandrum', art: 0 }, s: { inst: 'shamandrum', art: 1, pan: 0.2 }, H: { inst: 'hoof', pan: 0.25 } },
      pats: {
        walk: { _step: 1, H: 'o..o..o..o..' },
        walkS: { _step: 1, S: 'o...........', H: 'o..o..o..o..' },
        trot: { _step: 1, S: 'o.....o.....', H: 'x.ox.ox.ox.o' },
        trotC: { _step: 1, S: 'x.....o.....', s: '.........o..', H: 'x.ox.ox.ox.o' },
        trotE: { _step: 1, S: 'x.....x..x.x', s: '...o.....o..', H: 'x.ox.ox.ox.o' },
      },
      sections: {
        intro: {
          db: `!mp ${gal(dA)} | ${gal(dA)} |`,
          kg: `!pp 1+5:12 | 1+5:12 |`,
          dr: 'walkS walk',
        },
        A: {
          mk: `!mp ${MK_A}`,
          db: `!p ${gal(dA)} | ${gal(dA)} | ${gal(dE)} | ${gal(dE)} | ${gal(dF)} | ${gal(dA)} | ${gal(dF)} | ${gal(dA)} |`,
          kg: `!pp ${rep('1+5:12', 8)}`,
          pad: `!pp ${pA} | ${pA} | ${pE} | ${pE} | ${pF} | ${pA} | ${pF} | ${pA} |`,
          bs: `!p 1:12 | 1:12 | 5,:12 | 5,:12 | 6,:12 | 1:12 | 6,:12 | 1:12 |`,
          dr: 'walkS walk walk walk walkS walk walk walk',
        },
        B: {
          ot: `!mp 5,:6 1:6 | 2:3 3:3 2:3 1:3 | 5,:12 | 0:12 | 1:6 2:3 3:3 | 5:6 3:3 2:3 | 1:3 2:3 1:3 5,:3 | 1:12 |`,
          mk: `0:12 | 0:12 | 0:12 | 0:3 !mp 5:3 3 2 1:4 | 0:12 | 0:12 | 0:12 | 0:3 6,:3 5, 6, 1:4 |`,
          db: `!p ${gal(dA)} | ${gal(dA)} | ${gal(dE)} | ${gal(dA)} | ${gal(dA)} | ${gal(dF)} | ${gal(dE)} | ${gal(dA)} |`,
          kg: `!p ${rep('1+5:12', 8)}`,
          pad: `!pp ${pA} | 1+5+2':12 | ${pE} | ${pA} | ${pA} | ${pF} | ${pE} | ${pA} |`,
          bs: `!p 1:12 | 1:12 | 5,:12 | 1:12 | 1:12 | 6,:12 | 5,:12 | 1:12 |`,
          dr: 'trot*8',
        },
        A2: {
          from: 'A',
          mk: `!mf ${MK_A}`,
          oct: { mk: 1 },
          ot: `0:12 | !p 5,:12 | 0:12 | 5,:12 | 1:12 | 0:12 | 0:12 | 1:12 |`,
          db: `!mp ${gal(dA)} | ${gal(dA)} | ${gal(dE)} | ${gal(dE)} | ${gal(dF)} | ${gal(dA)} | ${gal(dF)} | ${gal(dA)} |`,
          pad: `!p ${pA} | ${pA} | ${pE} | ${pE} | !< ${pF} | ${pA} | ${pF} | ${pA} !mp |`,
          dr: 'trotC*7 trotE',
        },
      },
      form: ['intro', 'A', 'B', 'A2'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 草原 · 战场「控弦之士」 1=G 羽调五声（主音 E） 12/8 疾驰 ♪=384（附点四分 = 128）
  // 马蹄与萨满鼓的奔腾节奏，托布秀尔扫弦，马头琴奏主题，喉音低吟；B 段呼麦尖啸 + 圆号，
  // C 段托布秀尔快弹独奏，A' 全奏（马头琴高八度、合唱）
  // 曲式：引子(2) ‖: A(8) B(8) C(8) A'(8) 收(4) :‖  ≈ 4 + 68 秒
  // ======================================================================
  {
    const Em = '6,+3', G = '1+5', Am = '2+6', D = '5,+2';
    const OS = r => `${r} ${r} ${r} ${r}:3 ${r} ${r} ${r} ${r}:3`;
    const hEm = `6,+3+6`, hG = `1+5+1'`, hAm = `2+6+2'`, hD = `5,+2+5`, hC = `4,+1+4`;
    const MK_A = `6,:3 1:3 2:3 3:3 | 5:3 3:2 2 3:6 | 6:3 5:2 3 2:3 1:3 | 2:9~ 0:3 | 6,:3 1:3 2:3 3:3 | 5:3 6:2 1' 6:6 | 5:3 3:2 2 1:3 2:3 | 6,:9~ 0:3 |`;
    const DR1 = `6, 1 2 3 2 1 6, 1 2 3 5 3`, DR2 = `6 5 3 2 3 5 6 5 3 2 1 2`, DR3 = `3 5 6 1' 6 5 3 5 6 5 3 2`, DR4 = `1 2 3 2 1 6, 5, 6, 1 2 1 6,`;
    MU.add('battle@steppe', {
      title: '控弦之士', key: 'G', bpm: 384, meter: 12, scale: '6, 1 2 3 5', gain: 0.95,
      accents: [1.15, 0.82, 0.92, 1.05, 0.82, 0.92, 1.1, 0.82, 0.92, 1.05, 0.82, 0.92],
      voices: {
        mk: { inst: 'morin', oct: -1, pan: -0.08 },
        ot: { inst: 'overtone', oct: 1, pan: 0.15, drone: "6,,," },
        kg: { inst: 'kargyraa', oct: -2, gain: 0.8 },
        db: { inst: 'dombra', oct: -1, pan: 0.3 },
        os: { inst: 'stab', oct: -1 },
        ls: { inst: 'lowstr', oct: -2 },
        hns: { inst: 'horns', oct: -1, pan: -0.25, gain: 0.85 },
        ch: { inst: 'choir', oct: -1, gain: 0.6 },
        ti: { inst: 'timpani', oct: -2 },
      },
      kit: {
        W: { inst: 'wardrum', art: 0 }, w: { inst: 'wardrum', art: 1, pan: 0.2 },
        S: { inst: 'shamandrum', art: 0, pan: -0.1 }, s: { inst: 'shamandrum', art: 1, pan: 0.25 },
        H: { inst: 'hoof', pan: 0.3 }, C: { inst: 'bo', pan: -0.3 },
      },
      pats: {
        gl1: { _step: 1, H: 'x.ox.ox.ox.o', W: 'X...........' },
        gl2: { _step: 1, H: 'x.ox.ox.ox.o', W: 'X.....X.....', S: 'o..o..o..oxx' },
        gA: { _step: 1, W: 'X.....X.....', S: '...x.....x..', s: '.o..o..o..o.', H: 'x.ox.ox.ox.o' },
        gA2: { _step: 1, W: 'X.....X..X..', S: '...x.....xxx', s: '.o..o..o....', H: 'x.ox.ox.ox.o' },
        gB1: { _step: 1, W: 'X.....X.....', S: 'x..x..x..x..', H: 'x.ox.ox.ox.o', C: 'x...........' },
        gB: { _step: 1, W: 'X.....X.....', S: 'x..x..x..x..', H: 'x.ox.ox.ox.o' },
        gC: { _step: 1, W: 'X..X..X..X..', S: '.x..x..x..x.', H: 'xxoxxoxxoxxo' },
        gCE: { _step: 1, W: 'X..X..X..XXX', S: '.x..x..xxxxx', C: 'X...........' },
        gT: { _step: 1, W: 'X.....X..X..', S: 'x..x..x..x..', s: '.o..o..o..o.', H: 'x.ox.ox.ox.o' },
        gTE: { _step: 1, W: 'X..X..X..XXX', S: 'x..x..xxxxxx', C: 'X...........' },
        gK1: { _step: 1, W: 'X.....X.....', S: '...X.....X..', H: 'x.ox.ox.ox.o' },
        gK2: { _step: 1, W: 'X..X..X..X..', S: 'xxxxxxxxxxxx', C: '...........X' },
      },
      sections: {
        intro: {
          db: `!mf ${gal(Em)} | ${gal(Em)} |`,
          kg: `!mf 6,+3:12 | 6,+3:12 |`,
          ti: `!mf 6,:12 | !< 6,:3* 6,:3* 6,:3* 6,:3* !f |`,
          dr: 'gl1 gl2',
        },
        A: {
          mk: `!f ${MK_A}`,
          db: `!mf ${gal(Em)} | ${gal(Em)} | ${gal('4,+1')} | ${gal(Am)} | ${gal(Em)} | ${gal(G)} | ${gal(D)} | ${gal(Em)} |`,
          os: `!f ${OS('6,,')} | ${OS('6,,')} | ${OS('4,,')} | ${OS('2,')} | ${OS('6,,')} | ${OS('1,')} | ${OS('5,,')} | ${OS('6,,')} |`,
          ls: `!f 6,:12 | 6,:12 | 4,:12 | 2:12 | 6,:12 | 1:12 | 5,:12 | 6,:12 |`,
          kg: `!mp ${rep('6,+3:12', 8)}`,
          ti: `!f 6,:12 | 0:12 | 4,:6 4,:6 | 2:12 | 6,:12 | 0:12 | 5,:6 5,:3 5,:3 | 6,:12 |`,
          dr: 'gA gA gA gA2 gA gA gA gA2',
        },
        B: {
          ot: `!f 6:6 3:6 | 6:12 | 5:6 6:6 | 3:12 | 6:6 3:6 | 5:6 6:6 | 3:6 6,:6 | 6:12 |`,
          mk: `!mf 6,:6 5,:6 | 6,:12 | 1:6 2:6 | 6,:12 | 6,:6 5,:6 | 1:6 2:6 | 3:6 5,:6 | 6,:12 |`,
          db: `!mf ${gal(Em)} | ${gal(Em)} | ${gal(D)} | ${gal(Em)} | ${gal(Em)} | ${gal(D)} | ${gal(G)} | ${gal(Em)} |`,
          hns: `!mf ${hEm}:12 | ${hEm}:12 | ${hD}:12 | ${hEm}:12 | !< ${hEm}:12 | ${hD}:12 | ${hG}:12 | ${hEm}:12 !f |`,
          os: `!f ${OS('6,,')} | ${OS('6,,')} | ${OS('5,,')} | ${OS('6,,')} | ${OS('6,,')} | ${OS('5,,')} | ${OS('1,')} | ${OS('6,,')} |`,
          ls: `!f 6,:12 | 6,:12 | 5,:12 | 6,:12 | 6,:12 | 5,:12 | 1:12 | 6,:12 |`,
          kg: `!mf ${rep('6,+3:12', 8)}`,
          dr: 'gB1 gB gB gB gB1 gB gB gA2',
        },
        C: {
          db: `!f ${DR1} | ${DR2} | ${DR3} | ${DR4} | ${DR1} | ${DR2} | ${DR3} | 6,+3:3 6,+3:3 6,+3:6 |`,
          mk: `!mf 6:12~ | 5:12 | 1':12~ | 2:12 | 6:12~ | 5:12 | 3:12 | 6,:12 |`,
          os: `!mf ${OS('6,,')} | ${OS('5,,')} | ${OS('1,')} | ${OS('2,')} | ${OS('6,,')} | ${OS('5,,')} | ${OS('1,')} | ${OS('6,,')} |`,
          ls: `!mf 6,:12 | 5,:12 | 1:12 | 2:12 | 6,:12 | 5,:12 | 1:12 | 6,:12 |`,
          kg: `!mp 6,+3:12 | 5,+2:12 | 1+5:12 | 2+6:12 | 6,+3:12 | 5,+2:12 | 1+5:12 | 6,+3:12 |`,
          ti: `!mf 6,:3 0:9 | 5,:3 0:9 | 1:3 0:9 | 2:3 0:9 | 6,:3 0:9 | 5,:3 0:9 | !< 1:3* 1:3* 1:3* 1:3* | 6,:3* 6,:3* 6,:3* 6,:3* !ff |`,
          dr: 'gC gC gC gC gC gC gC gCE',
        },
        A2: {
          from: 'A',
          mk: `!ff ${MK_A}`,
          oct: { mk: 1 },
          ch: `!f ${hEm}:12 | ${hEm}:12 | ${hC}:12 | ${hAm}:12 | ${hEm}:12 | ${hG}:12 | ${hD}:12 | ${hEm}:12 |`,
          hns: `!f ${hEm}:12 | ${hEm}:12 | ${hC}:12 | ${hAm}:12 | ${hEm}:12 | ${hG}:12 | ${hD}:12 | ${hEm}:12 |`,
          ot: `0:12 | 0:12 | 0:12 | !mf 6:12 | 0:12 | 0:12 | 0:12 | 6:12 |`,
          dr: 'gT gT gT gA2 gT gT gT gTE',
        },
        brk: {
          kg: `!f 6,+3:3 0:9 | 6,+3:3 0:9 | 6,+3:3 0:3 6,+3:3 0:3 | 6,+3:12 |`,
          os: `0:12 | 0:12 | !mf ${OS('6,,')} | !< ${OS('6,,')} !f |`,
          dr: 'gK1 gK1 gK1 gK2',
        },
      },
      form: ['intro', 'A', 'B', 'C', 'A2', 'brk'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 林邑·扶南 · 战略地图「扶南」 1=D 斯连德罗音律（五音近于等分：0 240 480 720 960 音分） ♩=84
  // 甘美兰：萨隆奏骨干旋律，博南 mipil 加花，peking 双音，克农 / 肯普尔 / 大锣标示锣段结构；
  // B 段苏林笛与金德尔加入，C 段进入高音区（ngelik），D 段换“伊拉玛”：速度放慢到 ♩=64、
  // 博南与 peking 退出，金德尔与苏林笛围绕骨干音（seleh）加花，鼓手再把速度带回 ♩=82
  // 曲式：开头（buka，2） ‖: A(8) B(8) C(8) D(8) :‖  ≈ 6 + 95 秒
  // ======================================================================
  {
    const GA = cat(gongan(`3 2 3 1 | 3 2 1 6, | 2 1 2 6, | 3 5 3 2`), gongan(`6 5 3 2 | 5 3 2 1 | 3 2 1 6, | 1 2 1 6,`));
    const GC = cat(gongan(`5 6 1' 6 | 5 3 5 6 | 1' 6 5 3 | 2 3 5 6`), gongan(`1' 2' 1' 6 | 5 3 2 3 | 5 6 5 3 | 2 1 2 6,`));
    MU.add('map@seasia', {
      title: '扶南', key: 'D', bpm: 84, meter: 4, scale: '1 2 3 5 6', cents: { 2: 40, 3: 80, 5: 20, 6: 60 }, gain: 1.1,
      voices: {
        sr: { inst: 'saron', oct: 0, pan: -0.1 },
        pk: { inst: 'saron', oct: 1, pan: 0.3, gain: 0.45 },
        bn: { inst: 'bonang', oct: 1, pan: -0.3, gain: 0.6 },
        gd: { inst: 'gender', oct: 0, pan: 0.2, gain: 0.7 },
        kn: { inst: 'kenong', oct: 0, pan: 0.12 },
        kp: { inst: 'kempul', oct: -1, pan: -0.12 },
        gg: { inst: 'gongageng', oct: -2 },
        sl: { inst: 'suling', oct: 1, pan: 0.05 },
      },
      kit: { K: { inst: 'kendang', art: 0, pan: 0.05 }, t: { inst: 'kendang', art: 1, pan: 0.1 }, T: { inst: 'kendang', art: 2, pan: 0.05 } },
      pats: {
        kb1: { K: 'x.......x...x.x.', t: '....o.......o...' },
        kb2: { K: 'X...........X...', T: '........o.o.....' },
        kA: { K: 'o.......o.......', t: '....o.......o.o.' },
        kB: { K: 'o.....o.o.......', t: '..o.....o...o...', T: '....o.......o...' },
        kE: { K: 'o.......X...o...', t: '....o.o.....o.o.', T: '..o.......o.....' },
      },
      sections: {
        intro: {
          bn: `!mf 2_ 1_ 2_ 3_ 5_ 3_ 2_ 1_ | 2_ 1_ 2_ 6,_ 6,:2 |`,
          kn: `0:4 | !mf 0:3 6, |`,
          gg: `0:4 | !mf 0:3 6, |`,
          dr: 'kb1 kb2',
        },
        A: {
          sr: `!mf ${GA.sr}`, pk: `!mp ${GA.pk}`, bn: `!mp ${GA.bn}`,
          kn: `!mf ${GA.kn}`, kp: `!mf ${GA.kp}`, gg: `!f ${GA.gg}`,
          dr: 'kA kA kA kE kA kA kA kE',
        },
        B: {
          sr: `!mp ${GA.sr}`, bn: `!p ${GA.bn}`, gd: `!mp ${GA.gd}`,
          kn: `!mp ${GA.kn}`, kp: `!mp ${GA.kp}`, gg: `!f ${GA.gg}`,
          sl: `!mp 0:2 3 5 | 6:3 5 | 3 2 3:2 | 2~:4 ; | 6, 1 2:2 | 3:2 2 1 | 6,:2 1 2 | 6,~:4 |`,
          dr: 'kB kB kB kE kB kB kB kE',
        },
        C: {
          sr: `!mf ${GC.sr}`, pk: `!mp ${GC.pk}`, bn: `!mp ${GC.bn}`, gd: `!p ${GC.gd}`,
          kn: `!mf ${GC.kn}`, kp: `!mf ${GC.kp}`, gg: `!f ${GC.gg}`,
          sl: `!mf 6:2 1' 2' | 1':3 6 | 5 3 5 6 | 6~:4 ; | 2':2 1' 6 | 5:3 3 | 5 6 1' 6 | 6,~:4 |`,
          dr: 'kB kB kB kE kB kB kB kE',
        },
        D: {
          from: 'A', mute: ['pk', 'bn'], bpm: 64, bpmTo: 82, dyn: 0.85,
          gd: `!mp ${GA.gd}`,
          sl: `!p 0:2 3 1 | 2 1 2 6, | 1:2 2 6, | 5:2 3 2 | !mp 0 5 3 2 | 3:2 2 1 | 2 3 1 6, | 6,~:4 |`,
          dr: 'kA kA kA kE kB kB kB kE',
        },
      },
      form: ['intro', 'A', 'B', 'C', 'D'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 林邑·扶南 · 战场「象兵」 1=F 佩洛格音律（pelog bem：A Bb C E F，0 120 270 670 800 音分，主音 A） ♩=138
  // 快速的兰卡兰（lancaran）锣段，肯当鼓与战鼓驱动，弦乐顿弓与圆号的现代层；B 段苏林笛吹主题，
  // C 段进入高音区，A' 全奏，最后肯当鼓独奏后大锣收于主音
  // 曲式：引子(2) ‖: A(8) B(8) C(8) A'(8) 鼓(4) :‖  ≈ 3 + 63 秒
  // ======================================================================
  {
    const GA = cat(gongan(`3 4 3 5 | 4 3 7, 3 | 5 4 5 7 | 1' 7 5 3`), gongan(`7 1' 7 5 | 4 5 4 3 | 7, 3 4 5 | 4 3 7, 3`));
    const GC = cat(gongan(`1' 7 1' 3' | 1' 7 5 7 | 4' 3' 1' 7 | 5 4 5 3`), gongan(`5 7 1' 7 | 5 4 3 4 | 5 7 5 4 | 3 4 7, 3`));
    const OA = `3,_ 3,_ 3_ 3,_ 4_ 3,_ 5_ 4_`, OE = `7,,_ 7,,_ 7,_ 7,,_ 1_ 7,,_ 3_ 1_`, OC = `5,_ 5,_ 5_ 5,_ 7_ 5,_ 1'_ 7_`, OF = `1,_ 1,_ 1_ 1,_ 3_ 1,_ 4_ 3_`;
    const OSA = `${OA} | ${OA} | ${OC} | ${OA} | ${OE} | ${OA} | ${OE} | ${OA} |`, OSC = `${OF} | ${OF} | ${OA} | ${OC} | ${OC} | ${OA} | ${OC} | ${OA} |`;
    const LSA = `3:4 | 3:4 | 5,:4 | 3:4 | 7,:4 | 3:4 | 7,:4 | 3:4 |`, LSC = `1:4 | 1:4 | 3:4 | 5,:4 | 5,:4 | 3:4 | 5,:4 | 3:4 |`;
    const hA = `3+7`, hF = `1+5`, hC = `5,+3`, hE = `7,+3`;
    MU.add('battle@seasia', {
      title: '象兵', key: 'F', bpm: 138, meter: 4, scale: "3 4 5 7 1'", cents: { 4: 20, 5: -30, 7: -30 }, gain: 0.95,
      voices: {
        sr: { inst: 'saron', oct: 0, pan: -0.12 },
        dm: { inst: 'saron', oct: -1, pan: 0.1, gain: 0.8 },
        pk: { inst: 'saron', oct: 1, pan: 0.3, gain: 0.45 },
        bn: { inst: 'bonang', oct: 1, pan: -0.3, gain: 0.6 },
        kn: { inst: 'kenong', oct: 0, pan: 0.12 },
        kp: { inst: 'kempul', oct: -1, pan: -0.12 },
        gg: { inst: 'gongageng', oct: -3 },
        sl: { inst: 'suling', oct: 0, pan: 0.05 },
        os: { inst: 'stab', oct: -1, gain: 0.8 },
        ls: { inst: 'lowstr', oct: -2 },
        hns: { inst: 'horns', oct: -1, pan: -0.25, gain: 0.8 },
        tp: { inst: 'timpani', oct: -2 },
      },
      kit: {
        K: { inst: 'kendang', art: 0, pan: 0.05 }, t: { inst: 'kendang', art: 1, pan: 0.12 }, T: { inst: 'kendang', art: 2, pan: 0.05 },
        W: { inst: 'wardrum', art: 0 }, w: { inst: 'wardrum', art: 1, pan: 0.2 }, C: { inst: 'bo', art: 1, pan: -0.3 },
      },
      pats: {
        ki1: { K: 'X...X...X...X...', W: 'X...............', t: '..x...x...x...x.' },
        ki2: { K: 'X.X.X.X.XxxxXXXX', W: 'X.......X...X...', t: '.x.x.x.x........' },
        kA: { K: 'X.....x.X.x.....', t: '..x.x.....x.x.x.', T: '....o.......o...', W: 'X.......X.......' },
        kA2: { K: 'X.....x.X.x.x.x.', t: '..x.x.....x.....', W: 'X.......X...X...', C: '............x.x.' },
        kB: { K: 'X..x..x.X..x....', t: '..x...x...x.x.x.', W: 'X.......X.......', C: '....x.......x...' },
        kC: { K: 'X.x.x.x.X.x.x.x.', t: '.x.x.x.x.x.x.x.x', W: 'X...X...X...X...', C: '....x.......x...' },
        kCE: { K: 'X.x.x.x.XxxxXXXX', t: '.x.x.x.x........', W: 'X...X...X.X.XXXX', C: 'x...............' },
        kS1: { K: 'X..x..x.X..x..x.', t: '..x...x...x...x.', W: 'X...............' },
        kS2: { K: 'X.xxX.xxX.x.rrrr', W: 'X.......X...X...', C: 'x...x...x...x...' },
      },
      sections: {
        intro: {
          os: `0:4 | !mf !< ${OA} !f |`,
          tp: `!mf 3:4 | !< 3* 3* 3* 3* !f |`,
          gg: `0:4 | !f 0:3 3 |`,
          dr: 'ki1 ki2',
        },
        A: {
          sr: `!f ${GA.sr}`, dm: `!mf ${GA.sr}`, bn: `!mf ${GA.bn}`,
          kn: `!f ${GA.kn}`, kp: `!f ${GA.kp}`, gg: `!f ${GA.gg}`,
          os: `!f ${OSA}`, ls: `!f ${LSA}`,
          tp: `!f 3:4 | 0:4 | 5,:4 | 3:4 | 7,:4 | 0:4 | 7,:4 | 3_ 3_ 3 3 0 |`,
          dr: 'kA kA kA kA2 kA kA kA kA2',
        },
        B: {
          sl: `!f 3:2 5 7 | 1':3 7 | 5 4 5 7 | 3':4~ ; | 1':2 7 5 | 4:3 5 | 7, 3 4 5 | 3:4~ |`,
          sr: `!mf ${GA.sr}`, pk: `!mp ${GA.pk}`,
          kn: `!mf ${GA.kn}`, kp: `!mf ${GA.kp}`, gg: `!f ${GA.gg}`,
          hns: `!mp ${hA}:4 | ${hA}:4 | ${hC}:4 | ${hA}:4 | !< ${hE}:4 | ${hA}:4 | ${hE}:4 | ${hA}:4 !f |`,
          os: `!mf ${OSA}`, ls: `!mf ${LSA}`,
          dr: 'kB kB kB kA2 kB kB kB kA2',
        },
        C: {
          sr: `!f ${GC.sr}`, dm: `!mf ${GC.sr}`, pk: `!mf ${GC.pk}`, bn: `!mf ${GC.bn}`,
          oct: { pk: -1, bn: -1 },
          kn: `!f ${GC.kn}`, kp: `!f ${GC.kp}`, gg: `!f ${GC.gg}`,
          hns: `!mf ${hF}:4 | ${hF}:4 | ${hA}:4 | ${hC}:4 | !< ${hC}:4 | ${hA}:4 | ${hC}:4 | ${hA}:4 !ff |`,
          os: `!f ${OSC}`, ls: `!f ${LSC}`,
          tp: `!f 1:4 | 0:4 | 3:4 | 5,:4 | 5,:4 | 0:4 | !< 5,* 5,* 5,* 5,* | 3* 3* 3* 3* !ff |`,
          dr: 'kC kC kC kC kC kC kC kCE',
        },
        A2: {
          from: 'A',
          sl: `!ff 3:2 5 7 | 1':3 7 | 5 4 5 7 | 3':4~ ; | 1':2 7 5 | 4:3 5 | 7, 3 4 5 | 3:4~ |`,
          pk: `!mf ${GA.pk}`,
          hns: `!f ${hA}:4 | ${hA}:4 | ${hC}:4 | ${hA}:4 | ${hE}:4 | ${hA}:4 | ${hE}:4 | ${hA}:4 |`,
          dr: 'kC kC kC kA2 kC kC kC kCE',
        },
        brk: {
          gg: `0:4 | 0:4 | 0:4 | !ff 0:3 3 |`,
          kn: `0:4 | 0:4 | 0:4 | !f 0:3 3 |`,
          os: `0:4 | 0:4 | !mf ${OA} | !< ${OA} !f |`,
          dr: 'kS1 kS2 kS1 kS2',
        },
      },
      form: ['intro', 'A', 'B', 'C', 'A2', 'brk'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 贵霜 · 战略地图「犍陀罗」 1=D 拉格 Yaman（1 2 3 #4 5 6 7，傍晚的拉格） ♩=80 三拍子（teental，16 拍）
  // 坦布拉 Pa-Sa-Sa-Sa 持续音；西塔尔先作无节拍的 alap，然后奏 gat（sthayi），班苏里吹 antara（高音区），
  // C 段西塔尔快速 taan，A' 回到 sthayi。塔布拉奏 teental 的 theka（dha dhin dhin dha …）
  // 曲式：alap(4) ‖: A sthayi(8) B antara(8) C taan(8) A'(8) :‖  ≈ 12 + 96 秒
  // ======================================================================
  {
    const TN = `5, 1 1 1,`;
    const GAT = `7,_ 2_ 3 #4. 5_ | 5:2 #4_ 3_ 2 | 3_ #4_ 6 5 #4_ 3_ | 2_ 3_ 2 1:2 | 5_ 6_ 7 1' 2'_ 1'_ | 2'. 1'_ 7 6 | 5_ #4_ 3 2_ 3_ 2 | 1:3 0 |`;
    const T1 = `7,__ 2__ 3__ #4__ 5__ 6__ 7__ 1'__ 2'__ 1'__ 7__ 6__ 5__ #4__ 3__ 2__`,
      T2 = `3__ #4__ 5__ 6__ 5__ #4__ 3__ 2__ 3__ #4__ 6__ 5__ #4__ 3__ 2__ 1__`,
      T3 = `5__ 6__ 7__ 1'__ 2'__ 3'__ 2'__ 1'__ 7__ 6__ 5__ #4__ 3__ #4__ 5__ 6__`;
    const SA = `1+5+1':4`;
    MU.add('map@kushan', {
      title: '犍陀罗', key: 'D', bpm: 80, meter: 4, scale: '1 2 3 #4 5 6 7', gain: 1.25,
      voices: {
        si: { inst: 'sitar', oct: 0, pan: 0.15 },
        bn: { inst: 'bansuri', oct: 0, pan: -0.15 },
        tn: { inst: 'tanpura', oct: -1, pan: -0.05, gain: 0.8 },
        pad: { inst: 'strings', oct: -1, gain: 0.35 },
        bs: { inst: 'lowstr', oct: -2, gain: 0.5 },
      },
      kit: { T: { inst: 'dayan', note: '1', pan: 0.1 }, B: { inst: 'bayan', art: 0, pan: -0.1 }, b: { inst: 'bayan', art: 1, pan: -0.1 } },
      pats: {
        // dha dhin dhin dha | dha dhin dhin dha | dha tin tin ta | ta dhin dhin dha
        theka: { _step: 1, T: 'XxxXXxxXXooooxxX', B: 'XxxXXxxXX....xxX' },
        theka2: { _step: 0.5, T: 'X.xxx.X.X.xxx.X.X.o.o.o.o.xxx.X.', B: 'X.x.x.X.X.x.x.X.X.........x.x.X.', b: '..................o...o.........' },
      },
      sections: {
        alap: {
          si: `!mp 0 1/:3~ | 7,:2 2 3 | #4 3:2 2\\ | 1:3~ 0 |`,
          tn: `!mp ${TN} | ${TN} | ${TN} | ${TN} |`,
          pad: `!pp ${rep(SA, 4)}`,
          bs: `!pp ${rep('1:4', 4)}`,
        },
        A: {
          si: `!mf ${GAT}`,
          tn: `!mp ${rep(TN, 8)}`,
          pad: `!pp ${rep(SA, 8)}`,
          bs: `!p ${rep('1:4', 8)}`,
          dr: 'theka theka',
        },
        B: {
          bn: `!mf 3 5 7 1' | 1':2 2' 3' | 2' 1' 7 6 | 5:3 0 | 5 6 7 1' | 2' 3'_ 2'_ 1' 7 | 6 5 #4 3 | 2:2 1:2 |`,
          si: `0:4 | 0:4 | 0:4 | 0 !mp 5_ 6_ 7 1' | 0:4 | 0:4 | 0:4 | 0:4 |`,
          tn: `!mp ${rep(TN, 8)}`,
          pad: `!pp ${SA} | ${SA} | 1+5+3':4 | ${SA} | ${SA} | 1+5+3':4 | ${SA} | ${SA} |`,
          bs: `!p ${rep('1:4', 8)}`,
          dr: 'theka theka',
        },
        C: {
          si: `!mf ${T1} | ${T2} | ${T3} | 1':2 0:2 | ${T1} | ${T2} | ${T3} | 1':4~ |`,
          bn: `!mp 3:4~ | 2:4 ; | 7,:4~ | 1:4 ; | 3:4~ | 5:4 ; | 6:2 7:2 | 1':4~ |`,
          tn: `!mp ${rep(TN, 8)}`,
          pad: `!pp ${rep(SA, 8)}`,
          bs: `!p ${rep('1:4', 8)}`,
          dr: 'theka2 theka2',
        },
        A2: {
          from: 'A',
          bn: `!mp 7,:2 3 #4 | 5:2 3 2 | 3 #4 6 5 | 2:2 1:2 ; | 5 6 7 1' | 2':2 7 6 | 5 3 2 3 | 1:3 0 |`,
          dr: 'theka theka2',
        },
      },
      form: ['alap', 'A', 'B', 'C', 'A2'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 贵霜 · 战场「贵霜铁骑」 1=E 拉格 Bhairav（1 b2 3 4 5 b6 7，清晨的威严拉格） ♩=140 快速 teental
  // 西塔尔 jhala（主音与共鸣弦急拨）铺底，唢呐（代 shehnai）奏主题，弦乐顿弓与战鼓的现代层；
  // C 段西塔尔与塔布拉“问答”（sawal-jawab），最后以三次重复的 tihai 收束
  // 曲式：引子(4) ‖: A(8) B(8) C 问答(8) A'(8) tihai(4) :‖  ≈ 7 + 62 秒
  // ======================================================================
  {
    const OS1 = `1,_ 1,_ 1_ 1,_ b2_ 1,_ 5,_ 1,_`, OSF = `b2,_ b2,_ b2_ b2,_ 3_ b2,_ b6,_ b2,_`, OSA = `4,_ 4,_ 4_ 4,_ 5_ 4,_ 1_ 4,_`, OS5 = `5,_ 5,_ 5_ 5,_ b6_ 5,_ 3_ 5,_`;
    const JH = `1_ 1'_ 1'_ 1'_ 1_ 1'_ 5_ 1'_`;
    const THEME = `1_ 1_ b2 3 4 | 5:2 b6_ 5_ 4 | 3 4 b6 5 | 4_ 3_ b2 1:2 ; | 5_ 5_ b6 7 1' | b2':2 1'_ 7_ b6 | 5 4_ 3_ b2 3 | 1:3 0 |`;
    const hE = `1+3+5`, hF = `b2+4+b6`, hAm = `4+b6+1'`, hB = `5,+1+5`;
    const OSTH = `${OS1} | ${OS1} | ${OSA} | ${OSF} | ${OS1} | ${OSF} | ${OS1} | ${OS1} |`;
    const LSTH = `1:4 | 1:4 | 4:4 | b2:4 | 1:4 | b2:4 | 1:4 | 1:4 |`;
    const HTH = `${hE}:4 | ${hE}:4 | ${hAm}:4 | ${hF}:4 | ${hE}:4 | ${hF}:4 | ${hE}:4 | ${hE}:4 |`;
    const TIHAI = `5_ 4_ 3_ b2_ 1:2 | 0:2 5_ 4_ 3_ b2_ | 1:2 0:2 | 5_ 4_ 3_ b2_ 1:2 |`;
    MU.add('battle@kushan', {
      title: '贵霜铁骑', key: 'E', bpm: 140, meter: 4, scale: '1 b2 3 4 5 b6 7', gain: 0.95,
      voices: {
        sh: { inst: 'suona', oct: 0, pan: 0.08, gain: 0.85 },
        si: { inst: 'sitar', oct: 0, pan: -0.2 },
        tn: { inst: 'tanpura', oct: -1, pan: 0.1, gain: 0.7 },
        os: { inst: 'stab', oct: -1 },
        ls: { inst: 'lowstr', oct: -2 },
        hns: { inst: 'horns', oct: -1, pan: -0.25, gain: 0.85 },
        ch: { inst: 'choir', oct: -1, gain: 0.6 },
        tp: { inst: 'timpani', oct: -2 },
      },
      kit: {
        T: { inst: 'dayan', note: '1', pan: 0.12 }, B: { inst: 'bayan', art: 0, pan: -0.08 }, b: { inst: 'bayan', art: 1, pan: -0.08 },
        W: { inst: 'wardrum', art: 0 }, w: { inst: 'wardrum', art: 1, pan: 0.2 }, c: { inst: 'crotala', pan: 0.35 }, C: { inst: 'bo', pan: -0.3 },
      },
      pats: {
        ti1: { _step: 0.5, T: 'X...x...', B: 'X.......' },
        ti2: { _step: 0.5, T: 'X.x.X.x.', B: 'X...X...', W: 'X.......' },
        ti3: { _step: 0.5, T: 'XxxxXXXX', B: 'X...XXXX', W: 'X...X.X.', C: '.......X' },
        tA: { _step: 0.5, T: 'X.x.x.X.X.x.x.X.X.o.o.o.x.x.x.X.', B: 'X.x.x.X.X.x.x.X.X.........x.x.X.',
          W: 'X.......X.......X.......X.......', c: '....x.......x.......x.......x...' },
        tAE: { _step: 0.5, T: 'X.x.x.X.X.x.x.X.X.o.o.o.xxxxXXXX', B: 'X.x.x.X.X.x.x.X.X.........x.xXXX',
          W: 'X.......X.......X.......X...X.XX', C: '...............................X' },
        tH: { _step: 0.5, T: 'X.x.x.X.X.x.x.X.', B: 'X.x.x.X.X.x.x.X.', W: 'X.......X.......' },
        tS1: { _step: 0.5, T: 'X.xxX.xxXxXxX.x.', B: 'X...X...X...X...', b: '..o...o.........' },
        tS3: { _step: 0.5, T: 'X.xxX.xxXxXxXXXX', B: 'X...X...X.X.XXXX', W: 'X.......X...X.X.', C: '...............X' },
      },
      sections: {
        intro: {
          si: `!mp ${JH} | ${JH} | !< ${JH} | ${JH} !f |`,
          tn: `!mp ${rep('5,:2 1:2', 4)}`,
          ls: `!mp ${rep('1:4', 4)}`,
          tp: `0:4 | 0:4 | !mf 1:4 | !< 1* 1* 1* 1* !f |`,
          dr: 'ti1 ti1 ti2 ti3',
        },
        A: {
          sh: `!f ${THEME}`,
          si: `!mp ${rep(JH, 8)}`,
          os: `!f ${OSTH}`, ls: `!f ${LSTH}`,
          tn: `!mp ${rep('5,:2 1:2', 8)}`,
          tp: `!f 1:4 | 0:4 | 4:4 | b2:4 | 1:4 | b2:4 | 1:2 1_ 1_ 1 | 1:4 |`,
          dr: 'tA tAE',
        },
        B: {
          si: `!f 1_ 1_ b2 3 4 | 5_ b6_ 5_ 4_ 3 b2 | 1_ 3_ 4_ 5_ b6_ 7_ 1'_ b2'_ | 1':3 0 | 1'_ 7_ b6_ 5_ 4_ 3_ b2_ 1_ | 3_ 4_ 5_ b6_ 5_ 4_ 3_ b2_ | 1_ b2_ 3_ 4_ 5:2 | 5:3 0 |`,
          hns: `!mf ${hE}:4 | ${hE}:4 | ${hE}:4 | ${hE}:4 | !< ${hF}:4 | ${hE}:4 | ${hE}:4 | ${hB}:4 !f |`,
          os: `!f ${OS1} | ${OS1} | ${OS1} | ${OS1} | ${OSF} | ${OS1} | ${OS1} | ${OS5} |`,
          ls: `!f 1:4 | 1:4 | 1:4 | 1:4 | b2:4 | 1:4 | 1:4 | 5,:4 |`,
          tn: `!mp ${rep('5,:2 1:2', 8)}`,
          dr: 'tA tAE',
        },
        C: {
          si: `!f 5_ b6_ 7_ 1'_ b2'_ 1'_ 7_ b6_ | 5_ 4_ 3_ b2_ 1:2 | 0:4 | 0:4 | 1'_ b2'_ 3'_ 4'_ 3'_ b2'_ 1'_ 7_ | b6_ 5_ 4_ 3_ b2 1 | 0:4 | 0:4 |`,
          os: `!mf ${OS1} | ${OS1} | 1,:4 | 1,:4 | ${OS1} | ${OS1} | 1,:4 | !< 1,:4 !f |`,
          ls: `!mf ${rep('1:4', 8)}`,
          tn: `!mp ${rep('5,:2 1:2', 8)}`,
          dr: 'tH tS1 tH tS3',
        },
        A2: {
          from: 'A',
          sh: `!ff ${THEME}`,
          si: `!f ${THEME}`,
          hns: `!f ${HTH}`,
          ch: `!mf ${HTH}`,
          dr: 'tA tAE',
        },
        brk: {
          si: `!f ${TIHAI}`,
          sh: `!f ${TIHAI}`,
          os: `!f ${rep(OS1, 4)}`,
          ls: `!f ${rep('1:4', 4)}`,
          tp: `!f 1:2 0:2 | 0:4 | 1:2 0:2 | !< 1* 1* 1* 1* !ff |`,
          dr: 'tS1 tS3',
        },
      },
      form: ['intro', 'A', 'B', 'C', 'A2', 'brk'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 安息 · 战略地图「泰西封」 1=F 达斯特加 Shur（主音 D：D E-koron F G A Bb C，E 低 1/4 音） 6/8 ♪=168
  // 奈伊笛吹出 Shur 的哀愁旋律（经由 E-koron 回落到 D），桑图尔分解和弦与轮音，B 段卡曼恰登高收于 G，
  // C 段桑图尔“四槌”（chahar-mezrab）快奏，D 段无鼓：卡曼恰在高音区（Shahnaz）自由吟唱后经 E-koron 回落，
  // 奈伊以四小节低声应答（12 小节 = 8 + 4），A' 奈伊与卡曼恰齐奏
  // 曲式：引子(2) ‖: A(8) B(8) C(8) D(12) A'(8) :‖  ≈ 4 + 94 秒
  // ======================================================================
  {
    const NY_A = `6,:3 7, 1 2 | 3:2 2 1:2 7, | 1:2 2 3:2 4 | 3:6~ ; | 4:2 3 2:2 1 | 2:3 1 7, 1 | 7,:2 1 7,:2 6, | 6,:6~ |`;
    const sDm = `6, 3 6 1' 6 3`, sF = `1 3 5 1' 5 3`, sGm = `2 4 6 2' 6 4`, sC = `5, 2 5 1' 5 2`;
    const Dm = `6,+3+6:6`, F = `1+3+1':6`, Gm = `2+4+6:6`, C = `5,+2+5:6`;
    const S1 = `6,_ 3_ 6_ 3_ 7_ 3_ 1'_ 3_ 7_ 3_ 6_ 3_`, S2 = `1'_ 3_ 2'_ 3_ 1'_ 3_ 7_ 3_ 6_ 3_ 5_ 3_`,
      S3 = `4_ 3_ 2_ 1_ 2_ 3_ 4_ 5_ 6_ 5_ 4_ 3_`, S4 = `2_ 1_ 7,_ 1_ 2_ 3_ 2_ 1_ 7,_ 6,_ 7,_ 1_`;
    MU.add('map@persia', {
      title: '泰西封', key: 'F', bpm: 168, meter: 6, scale: '1 2 3 4 5 6 7', cents: { 7: -50 }, gain: 1.05,
      accents: [1.08, 0.9, 0.95, 1.0, 0.9, 0.95],
      voices: {
        ny: { inst: 'ney', oct: 0, pan: -0.08 },
        km: { inst: 'kamancheh', oct: 0, pan: 0.2 },
        st: { inst: 'santur', oct: 0, pan: -0.25 },
        pad: { inst: 'strings', oct: -1, gain: 0.4 },
        bs: { inst: 'lowstr', oct: -2, gain: 0.6 },
      },
      kit: {
        Z: { inst: 'darbuka', art: 0, pan: 0.1 }, z: { inst: 'darbuka', art: 1, pan: 0.15 }, k: { inst: 'darbuka', art: 2, pan: 0.15 },
        F: { inst: 'daf', art: 0, pan: -0.15 }, f: { inst: 'daf', art: 1, pan: -0.15 },
      },
      pats: {
        tmbI: { _step: 0.5, F: 'o...........', z: '......o.o.oo' },
        tmb: { _step: 0.5, Z: 'X.....x.....', z: '....x.....x.', k: '..o.......o.' },
        tmbE: { _step: 0.5, Z: 'X.....x.x...', z: '....x.....xx', F: 'o...........' },
        tmbC: { _step: 0.5, Z: 'X.....x.....', z: '..x.x...x.x.', F: 'o.....o.....', f: '...o.....o..' },
      },
      sections: {
        intro: {
          st: `!mp 6,+3:6* | 6,+3:6* |`,
          pad: `!pp ${Dm} | ${Dm} |`,
          bs: `!pp 6,:6 | 6,:6 |`,
          dr: '_ tmbI',
        },
        A: {
          ny: `!mp ${NY_A}`,
          st: `!p ${sDm} | ${sDm} | ${sF} | ${sF} | ${sGm} | ${sGm} | ${sDm} | 6,:6* |`,
          pad: `!pp ${Dm} | ${Dm} | ${F} | ${F} | ${Gm} | ${Gm} | ${Dm} | ${Dm} |`,
          bs: `!p 6,:6 | 6,:6 | 1:6 | 1:6 | 2:6 | 2:6 | 6,:6 | 6,:6 |`,
          dr: 'tmb*7 tmbE',
        },
        B: {
          km: `!mf 3:3 4 5 6 | 6:2 5 4:2 3 | 4:2 5 6:2 7 | 6:6~ | 5:2 4 3:2 2 | 3:3 2 1 2 | 2:2 1 7,:2 1 | 2:6~ |`,
          st: `!p ${sDm} | ${sGm} | ${sGm} | ${sDm} | ${sC} | ${sF} | ${sC} | 2+6:6* |`,
          pad: `!p ${Dm} | ${Gm} | ${Gm} | ${Dm} | ${C} | ${F} | ${C} | ${Gm} |`,
          bs: `!p 6,:6 | 2:6 | 2:6 | 6,:6 | 5,:6 | 1:6 | 5,:6 | 2:6 |`,
          dr: 'tmb*7 tmbE',
        },
        C: {
          st: `!mf ${S1} | ${S1} | ${S2} | ${S3} | ${S1} | ${S2} | ${S4} | 6,+3:6* |`,
          ny: `!p 0:6 | 6:6~ | 0:6 | 3:6~ | 0:6 | 4:3 3:3 | 2:3 1:3 | 6,:6~ |`,
          pad: `!pp ${Dm} | ${Dm} | ${Dm} | ${F} | ${Dm} | ${Dm} | ${Gm} | ${Dm} |`,
          bs: `!p 6,:6 | 6,:6 | 6,:6 | 1:6 | 6,:6 | 6,:6 | 2:6 | 6,:6 |`,
          dr: 'tmbC*7 tmbE',
        },
        D: {
          km: `!mp 6:6~ | 5:2 6 5:2 4 | 3:3 4 3 2 | 3:6~ | !< 2:2 3 2:2 1 | 2:3 1 7, 1 !mf | !> 7,:2 1 7,:2 6, | 6,:6~ !p |
               0:6 | 0:6 | 0:6 | 0:6 |`,
          ny: `0:6 | 0:6 | 0:6 | 0:6 | 0:6 | 0:6 | 0:6 | 0:6 |
               !mp 3:3 2 1 7, | 1:2 2 1:2 7, | 7,:3 1 7, 6, | 6,:6~ |`,
          st: `!p 6,+3:6* | 5,+2:6* | 6,+3:6* | 6,+3:6* | 2+6:6* | 2+6:6* | 6,+3:6* | 6,+3:6* | !pp 6,+3:6* | 2+6:6* | 6,+3:6* | 6,+3:6* |`,
          pad: `!pp ${Dm} | ${C} | ${Dm} | ${Dm} | ${Gm} | ${Gm} | ${Dm} | ${Dm} | ${Dm} | ${Gm} | ${Dm} | ${Dm} |`,
          bs: `!pp 6,:6 | 5,:6 | 6,:6 | 6,:6 | 2:6 | 2:6 | 6,:6 | 6,:6 | 6,:6 | 2:6 | 6,:6 | 6,:6 |`,
        },
        A2: {
          from: 'A',
          ny: `!mf ${NY_A}`,
          km: `!mp 6,:6 | 3:6 | 1:6 | 3:6 | 4:6 | 2:6 | 7,:3 6,:3 | 6,:6 |`,
          st: `!mp ${sDm} | ${sDm} | ${sF} | ${sF} | ${sGm} | ${sGm} | ${sDm} | 6,:6* |`,
          pad: `!p ${Dm} | ${Dm} | ${F} | ${F} | ${Gm} | ${Gm} | ${Dm} | ${Dm} |`,
          dr: 'tmbC*7 tmbE',
        },
      },
      form: ['intro', 'A', 'B', 'C', 'D', 'A2'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 安息 · 战场「安息箭雨」 1=C 达斯特加 Chahargah（C D-koron E F G A-koron B：两个增二度式的音程） ♩=132
  // 号角（karnay）长鸣、祖尔纳（sorna）吹主题，鼓（dohol）、达布卡与达夫；B 段卡曼恰与桑图尔轮音，
  // C 段号角、合唱与桑图尔急奏，A' 全奏
  // 曲式：引子(4) ‖: A(8) B(8) C(8) A'(8) 鼓(4) :‖  ≈ 7 + 65 秒
  // ======================================================================
  {
    const OC = `1,_ 1,_ 1_ 1,_ b2_ 1,_ 7,,_ 1,_`, ODb = `b2,_ b2,_ b2_ b2,_ 3_ b2,_ 1_ b2,_`, OF = `4,_ 4,_ 4_ 4,_ b6_ 4,_ 3_ 4,_`, OG = `5,,_ 5,,_ 5,_ 5,,_ b6,_ 5,,_ 7,,_ 5,,_`;
    const THEME = `5, b6, 7, 1 | b2 3:2 b2 | 1 7, b6, 7, | 1~:3 0 | 3 4 5 b6 | 7 1':2 7 | b6 5 4 3 | b2:2 1:2 |`;
    const hC = `1+3+5`, hDb = `b2+4+b6`, hFm = `4+b6+1'`, hG = `5,+7,+b2`;
    const SR1 = `1__ b2__ 3__ 4__ 5__ 4__ 3__ b2__ 1__ b2__ 3__ 4__ 5__ b6__ 7__ 1'__`,
      SR2 = `1'__ 7__ b6__ 5__ 4__ 3__ b2__ 1__ 7,__ 1__ b2__ 3__ 4__ 3__ b2__ 1__`,
      SR3 = `5__ b6__ 7__ 1'__ b2'__ 1'__ 7__ b6__ 5__ 4__ 3__ 4__ 5__ b6__ 5__ 4__`;
    MU.add('battle@persia', {
      title: '安息箭雨', key: 'C', bpm: 132, meter: 4, scale: '1 b2 3 4 5 b6 7', cents: { b2: 50, b6: 50, 3: -15, 7: -15 }, gain: 0.95,
      voices: {
        zn: { inst: 'zurna', oct: 1, pan: 0.08, gain: 0.85 },
        km: { inst: 'kamancheh', oct: 0, pan: -0.15 },
        st: { inst: 'santur', oct: 0, pan: 0.28 },
        kr: { inst: 'cornu', oct: -1, pan: -0.1, gain: 0.8 },
        os: { inst: 'stab', oct: -1 },
        ls: { inst: 'lowstr', oct: -2 },
        hns: { inst: 'horns', oct: -1, pan: -0.25, gain: 0.85 },
        ch: { inst: 'choir', oct: -1, gain: 0.6 },
        tp: { inst: 'timpani', oct: -2 },
      },
      kit: {
        N: { inst: 'wardrum', art: 0 }, n: { inst: 'wardrum', art: 1, pan: 0.2 },
        Z: { inst: 'darbuka', art: 0, pan: 0.12 }, z: { inst: 'darbuka', art: 1, pan: 0.15 },
        F: { inst: 'daf', art: 0, pan: -0.15 }, f: { inst: 'daf', art: 1, pan: -0.15 }, C: { inst: 'bo', pan: -0.3 },
      },
      pats: {
        ni1: { N: 'X.......X.......', F: 'x...............' },
        ni2: { N: 'X.......X...X...', Z: '....x.......x...', F: 'x.......x.......' },
        ni3: { N: 'X...X...X.X.XXXX', Z: 'x.x.x.x.xxxxxxxx', C: 'X...............' },
        nA: { N: 'X.....X.X.......', n: '....x.......x...', Z: 'X.x...x.X.x...x.', z: '..x.x.....x.x...', F: 'x.......x.......' },
        nAE: { N: 'X.....X.X...X.X.', n: '....x...........', Z: 'X.x...x.X.xxxxxx', F: 'x.......x.......', C: '..............x.' },
        nB: { N: 'X.......X.......', Z: 'X..x..x.X..x..x.', z: '..x...x...x...x.', F: 'x...x...x...x...' },
        nC1: { N: 'X..X..X.X..X..X.', n: '....x.......x...', F: 'x.x.x.x.x.x.x.x.', C: 'x...............' },
        nC: { N: 'X..X..X.X..X..X.', n: '....x.......x...', F: 'x.x.x.x.x.x.x.x.' },
        nCE: { N: 'X..X..X.X.X.XXXX', F: 'x.x.x.x.xxxxxxxx', C: '...............X' },
      },
      sections: {
        intro: {
          kr: `!f 1:4~ | 0:4 | 1:4~ | 0:4 |`,
          os: `0:4 | 0:4 | !mf ${OC} | !< ${OC} !f |`,
          tp: `!f 1:4 | 0:4 | 1:4 | !< 1* 1* 1* 1* !ff |`,
          dr: 'ni1 ni1 ni2 ni3',
        },
        A: {
          zn: `!f ${THEME}`,
          os: `!f ${OC} | ${OC} | ${OF} | ${OC} | ${OC} | ${OG} | ${OF} | ${OC} |`,
          ls: `!f 1:4 | 1:4 | 4:4 | 1:4 | 1:4 | 5:4 | 4:4 | 1:4 |`,
          tp: `!f 1:4 | 0:4 | 4:4 | 1:2 1_ 1_ 1 | 1:4 | 5:4 | 4:4 | 1_ 1_ 1 1 0 |`,
          dr: 'nA nA nA nAE nA nA nA nAE',
        },
        B: {
          km: `!f 5 b6 7 1' | b2' 1' 7 b6 | 5:2 4 3 | 4:3 0 | 5 b6 7 1' | 3' b2':2 1' | 7 b6 5 4 | 5:3 0 |`,
          st: `!mf 1+5:4* | 4+1':4* | 1+5:4* | 4+1':4* | 1+5:4* | 1+5:4* | 4+1':4* | 5,+7,:4* |`,
          hns: `!mp ${hC}:4 | ${hFm}:4 | ${hC}:4 | ${hFm}:4 | !< ${hC}:4 | ${hC}:4 | ${hFm}:4 | ${hG}:4 !f |`,
          os: `!f ${OC} | ${OF} | ${OC} | ${OF} | ${OC} | ${OC} | ${OF} | ${OG} |`,
          ls: `!f 1:4 | 4:4 | 1:4 | 4:4 | 1:4 | 1:4 | 4:4 | 5:4 |`,
          dr: 'nB nB nB nAE nB nB nB nAE',
        },
        C: {
          st: `!f ${SR1} | ${SR2} | ${SR3} | ${SR2} | ${SR1} | ${SR3} | ${SR1} | 1+5:4* |`,
          kr: `!f 1:4~ | 0:4 | 5,:4~ | 0:4 | 1:4~ | 0:4 | 5,:2 1:2 | 1:4 |`,
          ch: `!mf ${hC}:4 | ${hDb}:4 | ${hC}:4 | ${hG}:4 | !< ${hC}:4 | ${hFm}:4 | ${hG}:4 | ${hC}:4 !f |`,
          os: `!f ${OC} | ${ODb} | ${OC} | ${OG} | ${OC} | ${OF} | ${OG} | ${OC} |`,
          ls: `!f 1:4 | b2:4 | 1:4 | 5:4 | 1:4 | 4:4 | 5:4 | 1:4 |`,
          tp: `!f 1:4 | b2:4 | 1:4 | 5:4 | 1:4 | 4:4 | !< 5* 5* 5* 5* | 1* 1* 1* 1* !ff |`,
          dr: 'nC1 nC nC nC nC1 nC nC nCE',
        },
        A2: {
          from: 'A',
          zn: `!ff ${THEME}`,
          km: `!f ${THEME}`,
          hns: `!f ${hC}:4 | ${hC}:4 | ${hFm}:4 | ${hC}:4 | ${hC}:4 | ${hG}:4 | ${hFm}:4 | ${hDb}:2 ${hC}:2 |`,
          ch: `!f ${hC}:4 | ${hC}:4 | ${hFm}:4 | ${hC}:4 | ${hC}:4 | ${hG}:4 | ${hFm}:4 | ${hDb}:2 ${hC}:2 |`,
          dr: 'nC1 nA nA nAE nC1 nA nA nAE',
        },
        brk: {
          kr: `!f 1:4~ | 0:4 | 5,:2 1:2 | 1:3 0 |`,
          os: `0:4 | 0:4 | !mf ${OC} | !< ${OC} !f |`,
          dr: 'nC1 nC nC nCE',
        },
      },
      form: ['intro', 'A', 'B', 'C', 'A2', 'brk'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 阿拉伯 · 战略地图「帕尔米拉」 1=C 木卡姆 Rast（C D E-半降 F G A B-半降，中立三度 / 七度） ♩=96 Maqsum 节奏
  // 乌德琴即兴（taqsim）开场；A 奈伊与乌德异音齐奏 Rast 主题，B 段转到 D 上的 Bayati（卡曼恰），
  // C 段卡龙琴快奏，A' 全体
  // 曲式：taqsim(4) ‖: A(8) B(8) C(8) A'(8) :‖  ≈ 10 + 80 秒
  // ======================================================================
  {
    const NY_A = `1:2 2 3 | 4 5 4_ 3_ 2 | 3 4 5 6 | 5:3 0 | 6 7 1' 2' | 1'. 7_ 6 5 | 4 3 2. 3_ | 1:3 0 |`;
    const P15 = `1+5:4`, P26 = `2+6:4`, P41 = `4,+1:4`, P52 = `5,+2:4`;
    const Q1 = `1_ 2_ 3_ 4_ 5_ 4_ 3_ 2_`, Q2 = `3_ 4_ 5_ 6_ 7_ 6_ 5_ 4_`, Q3 = `5_ 6_ 7_ 1'_ 2'_ 1'_ 7_ 6_`, Q4 = `5_ 4_ 3_ 2_ 1:2`;
    MU.add('map@arab', {
      title: '帕尔米拉', key: 'C', bpm: 96, meter: 4, scale: '1 2 3 4 5 6 7', cents: { 3: -50, 7: -50 }, gain: 1.05,
      voices: {
        ud: { inst: 'oud', oct: -1, pan: -0.2 },
        ny: { inst: 'ney', oct: 0, pan: 0.05 },
        qn: { inst: 'qanun', oct: 0, pan: 0.28 },
        km: { inst: 'kamancheh', oct: 0, pan: 0.15 },
        pad: { inst: 'strings', oct: -1, gain: 0.35 },
        bs: { inst: 'lowstr', oct: -2, gain: 0.6 },
      },
      kit: {
        d: { inst: 'darbuka', art: 0, pan: 0.1 }, t: { inst: 'darbuka', art: 1, pan: 0.15 }, k: { inst: 'darbuka', art: 2, pan: 0.15 },
        R: { inst: 'daf', art: 1, pan: -0.2 }, F: { inst: 'frame', art: 0, pan: -0.1 },
      },
      pats: {
        // Maqsum：DUM tek . tek DUM . tek .
        mq: { d: 'X.......X.......', t: '..x...x.....x...', k: '.....o.......o..' },
        mqE: { d: 'X.......X...X.X.', t: '..x...x.....x.xx', k: '.....o..........' },
        mq2: { d: 'X.......X.......', t: '..x...x.....x...', k: '.o.o.o...o.o.o.o', R: 'x...x...x...x...' },
        mqC: { d: 'X..X..X.X.......', t: '..x...x.x.xx.x..', R: 'x.x.x.x.x.x.x.x.' },
        mqT: { d: 'X.......X.......', t: '..x...x.....x...', k: '.o.o.o...o.o.o.o', R: 'x.x.x.x.x.x.x.x.', F: 'x...............' },
      },
      sections: {
        taqsim: {
          ud: `!mf 1:2~ 0 5,/ | 1 2 3. 2_ | 3* 4 5 4_ 3_ | 2:2 1:2~ |`,
          pad: `!pp ${rep(P15, 4)}`,
          bs: `!pp ${rep('1:4', 4)}`,
        },
        A: {
          ny: `!mp ${NY_A}`,
          ud: `!mp ${NY_A}`,
          qn: `0:4 | 0:4 | 0:4 | 0 !mp 5_ 6_ 7_ 1'_ 2' | 0:4 | 0:4 | 0:4 | 0 3_ 2_ 1 0 |`,
          pad: `!pp ${P15} | ${P15} | ${P15} | ${P52} | ${P41} | ${P15} | ${P52} | ${P15} |`,
          bs: `!p 1:4 | 1:4 | 1:4 | 5:4 | 4:4 | 1:4 | 5:4 | 1:4 |`,
          dr: 'mq*7 mqE',
        },
        B: {
          km: `!mf 2:2 3 4 | 5 4 3 2 | 3 4_ 3_ 2 1 | 2:3 0 | 5 6 b7 6 | 5:2 4 3 | 2 3 4 3_ 2_ | 2:3 0 |`,
          qn: `0:4 | 0:4 | 0:4 | !mp 2':2* 0:2 | 0:4 | 0:4 | 0:4 | 2':2* 0:2 |`,
          ud: `!mp 2:2 2 6, | 2:2 2 5, | 1:2 1 5, | 2:2 2 6, | 5,:2 5, 2 | 2:2 2 6, | 1:2 1 5, | 2:2 2 0 |`,
          pad: `!pp ${P26} | ${P26} | ${P26} | ${P26} | ${P52} | ${P26} | ${P26} | ${P26} |`,
          bs: `!p 2:4 | 2:4 | 2:4 | 2:4 | 5:4 | 2:4 | 2:4 | 2:4 |`,
          dr: 'mq2*7 mqE',
        },
        C: {
          qn: `!mf ${Q1} | ${Q2} | ${Q3} | 1':2* 0:2 | ${Q3} | ${Q2} | ${Q1} | ${Q4} |`,
          ny: `!mp 5:4~ | 0:4 | 1':4~ | 0:4 | 2':4~ | 0:4 | 5:4 | 1:3 0 |`,
          ud: `!mp 1:2 1 5, | 1:2 1 5, | 1:2 1 5, | 1:2 1 5, | 5,:2 5, 2 | 1:2 1 5, | 1:2 1 5, | 1:2 0:2 |`,
          pad: `!pp ${P15} | ${P15} | ${P15} | ${P15} | ${P52} | ${P15} | ${P15} | ${P15} |`,
          bs: `!p 1:4 | 1:4 | 1:4 | 1:4 | 5:4 | 1:4 | 1:4 | 1:4 |`,
          dr: 'mqC*7 mqE',
        },
        A2: {
          from: 'A',
          ny: `!mf ${NY_A}`,
          km: `!mp ${NY_A}`,
          qn: `!mp 1+5:2* 0:2 | 0:4 | 1+5:2* 0:2 | 0 5_ 6_ 7_ 1'_ 2' | 4+1':2* 0:2 | 1+5:2* 0:2 | 0:4 | 0 3_ 2_ 1 0 |`,
          dr: 'mqT*7 mqE',
        },
      },
      form: ['taqsim', 'A', 'B', 'C', 'A2'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 阿拉伯 · 战场「沙漠铁骑」 1=D 木卡姆 Hijaz（1 b2 3 4 5 b6 b7：Eb–F# 增二度） ♩=138 Saidi 节奏
  // 卡曼恰（代拉巴卜 / 小提琴组）奏主题，乌德与卡龙琴齐奏刚劲的 riff，A' 祖尔纳（mizmar）领奏，
  // C 段达布卡鼓段、圆号与合唱
  // 曲式：引子(4) ‖: A(8) B riff(8) A'(8) C 鼓段(8) 收(4) :‖  ≈ 7 + 63 秒
  // ======================================================================
  {
    const THEME = `1 b2 3:2 | 4 3 b2 1 | b2 3 4 5 | 5~:3 0 | b6 5 4 3 | 4. 3_ b2 3 | b2 1 b7, b2 | 1~:3 0 |`;
    const UD_B = `5 b6 5 4 | 3 4 b2 1 | 5 b6 b7 1' | b6:3 0 | 1' b7 b6 5 | 4 3 4 5 | 3 b2 1 b2 | 1:3 0 |`;
    const OD = `1_ 1,_ 1,_ b2_ 1,_ 1,_ 3_ 1,_`, OG = `4_ 4,_ 4,_ 5_ 4,_ 4,_ b6_ 4,_`, OC = `b7,_ b7,,_ b7,,_ 1_ b7,,_ b7,,_ b2_ b7,,_`, OEb = `b2_ b2,_ b2,_ 3_ b2,_ b2,_ 4_ b2,_`;
    const hD = `1+3+5`, hGm = `4+b6+1'`, hCm = `b7,+b2+4`, hEb = `b2+4+b6`;
    MU.add('battle@arab', {
      title: '沙漠铁骑', key: 'D', bpm: 138, meter: 4, scale: '1 b2 3 4 5 b6 b7', gain: 0.95,
      voices: {
        km: { inst: 'kamancheh', oct: 0, pan: -0.1 },
        mz: { inst: 'zurna', oct: 1, pan: 0.1, gain: 0.8 },
        ud: { inst: 'oud', oct: -1, pan: -0.25 },
        qn: { inst: 'qanun', oct: 0, pan: 0.3 },
        os: { inst: 'stab', oct: -1 },
        ls: { inst: 'lowstr', oct: -2 },
        hns: { inst: 'horns', oct: -1, pan: -0.2, gain: 0.85 },
        ch: { inst: 'choir', oct: -1, gain: 0.6 },
        tp: { inst: 'timpani', oct: -2 },
      },
      kit: {
        d: { inst: 'darbuka', art: 0, pan: 0.1 }, t: { inst: 'darbuka', art: 1, pan: 0.15 }, k: { inst: 'darbuka', art: 2, pan: 0.15 },
        F: { inst: 'daf', art: 0, pan: -0.2 }, f: { inst: 'daf', art: 1, pan: -0.2 }, W: { inst: 'wardrum', art: 0 }, C: { inst: 'bo', pan: -0.3 },
      },
      pats: {
        // Saidi：DUM tek . DUM DUM . tek .
        sI1: { W: 'X.......X.......', F: 'x...............' },
        sI2: { W: 'X.......X...X...', d: 'X.....X.X...X.X.', F: 'x.......x.......' },
        sI3: { W: 'X...X...X.X.XXXX', d: 'X.x.X.x.XxxxXXXX', C: 'X...............' },
        sd: { d: 'X.....X.X.......', t: '..x.........x...', k: '....o.o.....o.o.', W: 'X.......X.......' },
        sdE: { d: 'X.....X.X...X.X.', t: '..x.........x.xx', W: 'X.......X...X...', C: '..............X.' },
        sdB: { d: 'X.....X.X.......', t: '..x...x.....x...', k: '.o..o.o...o..o.o', F: 'x...x...x...x...' },
        sdC1: { d: 'X..X..X.X..X..X.', t: '.x..x..x.x..x..x', W: 'X.......X.......', F: 'x.x.x.x.x.x.x.x.' },
        sdC2: { d: 'X.xxX.xxX.x.rrrr', W: 'X...X...X...X...', C: 'x...............' },
        sdT: { d: 'X.....X.X.......', t: '..x.........x...', k: '....o.o.....o.o.', W: 'X.......X.......', f: 'x.x.x.x.x.x.x.x.' },
      },
      sections: {
        intro: {
          ud: `!mf 1:4* | 1:4* | !< 1:4* | 1:2* 0:2 !f |`,
          os: `0:4 | 0:4 | !mf ${OD} | !< ${OD} !f |`,
          tp: `!mf 1:4 | 0:4 | 1:4 | !< 1* 1* 1* 1* !f |`,
          dr: 'sI1 sI1 sI2 sI3',
        },
        A: {
          km: `!f ${THEME}`,
          os: `!f ${OD} | ${OG} | ${OD} | ${OD} | ${OG} | ${OD} | ${OC} | ${OD} |`,
          ls: `!f 1:4 | 4:4 | 1:4 | 1:4 | 4:4 | 1:4 | b7,:4 | 1:4 |`,
          tp: `!f 1:4 | 4:4 | 0:4 | 1:2 1_ 1_ 1 | 4:4 | 0:4 | b7,:4 | 1_ 1_ 1 1 0 |`,
          dr: 'sd sd sd sdE sd sd sd sdE',
        },
        B: {
          ud: `!f ${UD_B}`,
          qn: `!mf ${UD_B}`,
          os: `!f ${OD} | ${OD} | ${OG} | ${OG} | ${OC} | ${OD} | ${OD} | ${OD} |`,
          ls: `!f 1:4 | 1:4 | 4:4 | 4:4 | b7,:4 | 1:4 | 1:4 | 1:4 |`,
          hns: `!mp ${hD}:4 | ${hD}:4 | ${hGm}:4 | ${hGm}:4 | !< ${hCm}:4 | ${hD}:4 | ${hD}:4 | ${hD}:4 !f |`,
          dr: 'sdB sdB sdB sdE sdB sdB sdB sdE',
        },
        A2: {
          from: 'A',
          mz: `!ff ${THEME}`,
          km: `!f ${THEME}`,
          hns: `!f ${hD}:4 | ${hGm}:4 | ${hD}:4 | ${hD}:4 | ${hGm}:4 | ${hD}:4 | ${hCm}:4 | ${hD}:4 |`,
          ch: `!mf ${hD}:4 | ${hGm}:4 | ${hD}:4 | ${hD}:4 | ${hGm}:4 | ${hD}:4 | ${hCm}:4 | ${hD}:4 |`,
          dr: 'sdT sdT sdT sdE sdT sdT sdT sdE',
        },
        C: {
          hns: `!mf ${hD}:4 | ${hD}:4 | ${hEb}:4 | ${hD}:4 | !< ${hD}:4 | ${hGm}:4 | ${hEb}:4 | ${hD}:4 !f |`,
          ch: `!p ${hD}:4 | ${hD}:4 | ${hEb}:4 | ${hD}:4 | !< ${hD}:4 | ${hGm}:4 | ${hEb}:4 | ${hD}:4 !f |`,
          qn: `!mf 5+1':4* | 5+1':4* | b6+b2':4* | 5+1':4* | 5+1':4* | 4+b6:4* | b6+b2':4* | 5+1':4* |`,
          os: `!f ${OD} | ${OD} | ${OEb} | ${OD} | ${OD} | ${OG} | ${OEb} | ${OD} |`,
          ls: `!f 1:4 | 1:4 | b2:4 | 1:4 | 1:4 | 4:4 | b2:4 | 1:4 |`,
          dr: 'sdC1 sdC1 sdC1 sdC2 sdC1 sdC1 sdC1 sdC2',
        },
        brk: {
          os: `!f ${OD} | ${OD} | ${OD} | !< ${OD} !ff |`,
          tp: `!f 1:4 | 0:4 | 1:4 | !< 1* 1* 1* 1* !ff |`,
          dr: 'sdC1 sdC2 sdC1 sI3',
        },
      },
      form: ['intro', 'A', 'B', 'A2', 'C', 'brk'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 罗马 · 战略地图「罗马和平」 1=C 多利亚调式（主音 D） ♩=84
  // 里拉琴分解和弦，阿夫洛斯管（双管）吹主题；B 段圆号唱出温暖的第二主题，阿夫洛斯在上方对位；
  // 引子有远处的罗马号角；C 段里拉琴独奏（阿夫洛斯休止、只有框鼓轻击），10 小节（4 + 6）
  // 曲式：引子(2) ‖: A(8) B(8) C 里拉琴(10) A'(8) :‖  ≈ 6 + 97 秒
  // ======================================================================
  {
    const AU_A = `2:2 4 5 | 6:2 5_ 4_ 3 | 4 5 6 1' | 6~:3 0 | 2' 1' 6 7 | 1':2 6 5 | 4 3 4. 3_ | 2~:3 0 |`;
    const lDm = `2,_ 6,_ 2_ 4_ 6_ 4_ 2_ 6,_`, lAm = `3,_ 6,_ 1_ 3_ 6_ 3_ 1_ 6,_`, lF = `4,_ 1_ 4_ 6_ 1'_ 6_ 4_ 1_`,
      lG = `5,_ 2_ 5_ 7_ 2'_ 7_ 5_ 2_`, lC = `5,_ 1_ 3_ 5_ 1'_ 5_ 3_ 1_`;
    const Dm = `2+4+6:4`, Am = `1+3+6:4`, F = `1+4+6:4`, G = `2+5+7:4`, C = `1+3+5:4`;
    MU.add('map@roman', {
      title: '罗马和平', key: 'C', bpm: 84, meter: 4, scale: '1 2 3 4 5 6 7', gain: 1.05,
      voices: {
        au: { inst: 'aulos', oct: 0, pan: 0.1 },
        ly: { inst: 'harp', oct: 0, pan: -0.25 },
        lm: { inst: 'harp', oct: 0, pan: 0.15 },
        hn: { inst: 'horn', oct: -1, pan: -0.12 },
        cr: { inst: 'cornu', oct: -1, pan: 0.35, gain: 0.5, rev: 0.6 },
        pad: { inst: 'strings', oct: -1, gain: 0.5 },
        bs: { inst: 'lowstr', oct: -2, gain: 0.7 },
      },
      kit: { F: { inst: 'frame', art: 0, pan: -0.1 }, f: { inst: 'frame', art: 1, pan: 0.1 }, c: { inst: 'crotala', pan: 0.3 } },
      pats: {
        cr1: { c: 'o...............' },
        fS: { F: 'o...............', f: '........o.......' },
        fB: { F: 'o.......o.......', f: '....o.......o...' },
        fBE: { F: 'o.......o.......', f: '....o.......o.oo' },
        fT: { F: 'x.......o.......', f: '....o.....o.o...', c: 'o...............' },
        fTE: { F: 'x.......o...o.o.', f: '....o...........', c: 'o...........o...' },
      },
      sections: {
        intro: {
          ly: `!mp ${lDm} | ${lDm} |`,
          cr: `!mp 2:2 6:2 | 2':3 0 |`,
          pad: `!pp ${Dm} | ${Dm} |`,
          bs: `!pp 2:4 | 2:4 |`,
        },
        A: {
          au: `!mp ${AU_A}`,
          ly: `!p ${lDm} | ${lAm} | ${lF} | ${lAm} | ${lG} | ${lC} | ${lDm} | ${lDm} |`,
          pad: `!pp ${Dm} | ${Am} | ${F} | ${Am} | ${G} | ${C} | ${Dm} | ${Dm} |`,
          bs: `!p 2:4 | 6:4 | 4:4 | 6:4 | 5:4 | 1:4 | 2:4 | 2:4 |`,
          dr: 'cr1 _*3 cr1 _*3',
        },
        B: {
          hn: `!mf 4:2 5 6 | 1':2 7 6 | 5:2 6 5 | 3:3 0 | 4 5 6 1' | 2':2 1' 7 | 6 5 4 3 | 2:3 0 |`,
          au: `!p 6:4 | 3':4 | 1':2 2':2 | 3':4 ; | 6:4 | 7:2 2':2 | 1':2 6:2 | 6:3 0 |`,
          ly: `!p ${lF} | ${lAm} | ${lC} | ${lAm} | ${lF} | ${lG} | ${lDm} | ${lDm} |`,
          pad: `!pp ${F} | ${Am} | ${C} | ${Am} | ${F} | ${G} | ${Dm} | ${Dm} |`,
          bs: `!p 4:4 | 6:4 | 1:4 | 6:4 | 4:4 | 5:4 | 2:4 | 2:4 |`,
          dr: 'fB*7 fBE',
        },
        C: {
          lm: `!mf 6 1' 3'. 2'_ | 1'. 6_ 4:2 | 5 7 2' 1'_ 7_ | 1':2 ; 5 6_ 7_ |
               1':2 6 4 | 5 3 5 1' | 2'. 1'_ 6 4 | 3 6 1' 3' | 2':2 7 5 | !mp 6:2 5 3 |`,
          ly: `!p ${lAm} | ${lDm} | ${lG} | ${lC} | ${lF} | ${lC} | ${lDm} | ${lAm} | ${lG} | ${lAm} |`,
          oct: { ly: -1 },
          bs: `!pp 6:4 | 2:4 | 5:4 | 1:4 | 4:4 | 1:4 | 2:4 | 6:4 | 5:4 | 6:4 |`,
          dr: 'fS*9 fBE',
        },
        A2: {
          from: 'A',
          au: `!mf ${AU_A}`,
          hn: `!mp 2:4 | 3:4 | 4:2 6:2 | 3:4 | 5:4 | 1:4 | 2:2 1:2 | 2:3 0 |`,
          ly: `!mp ${lDm} | ${lAm} | ${lF} | ${lAm} | ${lG} | ${lC} | ${lDm} | ${lDm} |`,
          pad: `!p ${Dm} | ${Am} | ${F} | ${Am} | ${G} | ${C} | ${Dm} | ${Dm} |`,
          dr: 'fT*7 fTE',
        },
      },
      form: ['intro', 'A', 'B', 'C', 'A2'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 罗马 · 战场「军团」 1=F 爱奥利亚调式（主音 D） ♩=120 进行曲
  // 罗马号角（cornu）在战鼓上吹出集结号，圆号奏军团主题（i–VI–III–VII），弦乐顿弓；
  // B 段阿夫洛斯与里拉琴、神秘的行军，C 段合唱有节奏地呐喊，A' 全奏
  // 曲式：引子(4) ‖: A(8) B(8) C(8) A'(8) :‖  ≈ 8 + 64 秒
  // ======================================================================
  {
    const THEME = `6, 3 3. 2_ | 3 4 3:2 | 1 2 3 1 | 7,:3 0 | 6, 3 6. 5_ | 4 3 2 3 | 1 7, 6, 7, | 6,:3 0 |`;
    const O = (lo, hi) => `${lo}_ ${lo}_ ${hi}_ ${lo}_ ${lo}__ ${lo}__ ${lo}_ ${hi}_ ${lo}_`;
    const oD = O('6,,', '6,'), oBb = O('4,', '4'), oF = O('1,', '1'), oC = O('5,', '5'), oGm = O('2,', '2');
    const hDm = `6,+1+3`, hBb = `4,+6,+1`, hF = `1+3+5`, hC = `5,+7,+2`, hGm = `2+4+6`;
    const lDm = `6,_ 3_ 6_ 1'_ 3'_ 1'_ 6_ 3_`, lBb = `4,_ 1_ 4_ 6_ 1'_ 6_ 4_ 1_`, lF = `1_ 5_ 1'_ 3'_ 5'_ 3'_ 1'_ 5_`, lC = `5,_ 2_ 5_ 7_ 2'_ 7_ 5_ 2_`;
    MU.add('battle@roman', {
      title: '军团', key: 'F', bpm: 120, meter: 4, scale: '1 2 3 4 5 6 7', tonic: '6,', gain: 0.95,
      voices: {
        hn: { inst: 'horn', oct: -1, pan: -0.12 },
        cr: { inst: 'cornu', oct: -1, pan: 0.2, gain: 0.85 },
        au: { inst: 'aulos', oct: 0, pan: 0.12 },
        ly: { inst: 'harp', oct: 0, pan: -0.3 },
        hns: { inst: 'horns', oct: -1, pan: -0.25, gain: 0.85 },
        ch: { inst: 'choir', oct: -1, gain: 0.7 },
        pad: { inst: 'strings', oct: -1, gain: 0.6 },
        os: { inst: 'stab', oct: -1 },
        ls: { inst: 'lowstr', oct: -2 },
        tp: { inst: 'timpani', oct: -2 },
      },
      kit: {
        W: { inst: 'wardrum', art: 0 }, w: { inst: 'wardrum', art: 1, pan: 0.2 },
        F: { inst: 'frame', art: 0, pan: -0.15 }, f: { inst: 'frame', art: 1, pan: 0.15 },
        C: { inst: 'bo', pan: -0.3 }, T: { inst: 'tamtam', pan: 0.2 },
      },
      pats: {
        mi1: { W: 'X.......X.......', f: '....x.......x...' },
        mi2: { W: 'X...X...X...X...', f: '..x...x...x...x.', F: 'o.o.o.o.o.o.o.o.' },
        mi3: { W: 'X...X...X.X.XXXX', f: 'x.x.x.x.xxxxxxxx', C: 'X...............' },
        mA: { W: 'X...X...X...X...', w: '..x.......x.x...', F: 'o.o.o.o.o.o.o.o.' },
        mAE: { W: 'X...X...X.X.X.X.', w: '..x.......x.xxxx', F: 'o.o.o.o.o.o.o.o.', C: '..............x.' },
        mB: { W: 'X.......X.......', F: '....o.......o...' },
        mBE: { W: 'X.......X...X.X.', F: '....o.......oooo' },
        mC1: { W: 'X..XX...X..XX...', w: '....x.......x...', F: 'o.o.o.o.o.o.o.o.', C: 'x...............', T: 'x...............' },
        mC: { W: 'X..XX...X..XX...', w: '....x.......x...', F: 'o.o.o.o.o.o.o.o.' },
        mCE: { W: 'X..XX...X.XXXXXX', w: '....x...xxxxxxxx', C: '...............X' },
        mT: { W: 'X...X...X...X...', w: '..x.......x.x...', F: 'o.o.o.o.o.o.o.o.', C: 'x...............' },
      },
      sections: {
        intro: {
          cr: `!f 6,:2 3:2 | 6:4 | 6,:2 3:2 | 6:3 0 |`,
          ls: `!mf ${rep('6,:4', 4)}`,
          tp: `!mf 6,:4 | 0:4 | 6,:4 | !< 6,* 6,* 6,* 6,* !f |`,
          dr: 'mi1 mi1 mi2 mi3',
        },
        A: {
          hn: `!f ${THEME}`,
          cr: `!mf 6,:2 3:2 | 0:4 | 0:4 | 0:4 | 6,:2 3:2 | 0:4 | 0:4 | 0:4 |`,
          os: `!f ${oD} | ${oBb} | ${oF} | ${oC} | ${oD} | ${oBb} | ${oF} | ${oD} |`,
          ls: `!f 6,:4 | 4:4 | 1:4 | 5,:4 | 6,:4 | 4:4 | 1:2 5,:2 | 6,:4 |`,
          hns: `!mp ${hDm}:4 | ${hBb}:4 | ${hF}:4 | ${hC}:4 | ${hDm}:4 | ${hBb}:4 | ${hF}:2 ${hC}:2 | ${hDm}:4 |`,
          tp: `!f 6,:4 | 4:4 | 1:4 | 5,:2 5,_ 5,_ 5, | 6,:4 | 4:4 | 1:2 5,:2 | 6,_ 6,_ 6, 6, 0 |`,
          dr: 'mA mA mA mAE mA mA mA mAE',
        },
        B: {
          au: `!mp 6, 7, 1 2 | 3:2 2 1 | 7, 1 2 3 | 4:3 0 | 3 4 5 4 | 3:2 2 1 | 7,:2 1 7, | 6,:3 0 |`,
          ly: `!mp ${lDm} | ${lF} | ${lC} | ${lBb} | ${lF} | ${lDm} | ${lC} | ${lDm} |`,
          pad: `!p ${hDm}:4* | ${hF}:4* | ${hC}:4* | ${hBb}:4* | ${hF}:4* | ${hDm}:4* | ${hC}:4* | ${hDm}:4* |`,
          ls: `!mp 6,:4 | 1:4 | 5,:4 | 4:4 | 1:4 | 6,:4 | 5,:4 | 6,:4 |`,
          tp: `!mp 6,:4 | 0:4 | 0:4 | 0:4 | 6,:4 | 0:4 | 0:4 | !< 6,* 6,* 6,* 6,* !f |`,
          dr: 'mB*7 mBE',
        },
        C: {
          ch: `!f ${hDm}:2 ${hDm}:2 | ${hBb}:2 ${hBb}:2 | ${hF}:2 ${hF}:2 | ${hC}:4 | ${hDm}:2 ${hDm}:2 | ${hGm}:2 ${hGm}:2 | ${hBb}:2 ${hC}:2 | ${hDm}:4 |`,
          cr: `!f 6,:4 | 0:4 | 6,:2 3:2 | 6:4 | 6,:4 | 0:4 | 6,:2 3:2 | 6:4 |`,
          os: `!f ${oD} | ${oBb} | ${oF} | ${oC} | ${oD} | ${oGm} | ${oBb} | ${oD} |`,
          ls: `!f 6,:4 | 4:4 | 1:4 | 5,:4 | 6,:4 | 2:4 | 4:2 5,:2 | 6,:4 |`,
          tp: `!f 6,:2 6,:2 | 4:2 4:2 | 1:2 1:2 | 5,:4 | 6,:2 6,:2 | 2:2 2:2 | !< 4* 4* 5,* 5,* | 6,:4 !ff |`,
          dr: 'mC1 mC mC mC mC1 mC mC mCE',
        },
        A2: {
          from: 'A',
          hn: `!ff ${THEME}`,
          au: `!f ${THEME}`,
          oct: { au: 1 },
          cr: `!f 6,:2 3:2 | 0:4 | 0:4 | 5,:2 2:2 | 6,:2 3:2 | 0:4 | 0:4 | 6,:4 |`,
          ch: `!f ${hDm}:4 | ${hBb}:4 | ${hF}:4 | ${hC}:4 | ${hDm}:4 | ${hBb}:4 | ${hF}:2 ${hC}:2 | ${hDm}:4 |`,
          hns: `!f ${hDm}:4 | ${hBb}:4 | ${hF}:4 | ${hC}:4 | ${hDm}:4 | ${hBb}:4 | ${hF}:2 ${hC}:2 | ${hDm}:4 |`,
          dr: 'mT mA mA mAE mT mA mA mCE',
        },
      },
      form: ['intro', 'A', 'B', 'C', 'A2'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 凯尔特 / 日耳曼 · 战略地图「迷雾高地」 1=D 多利亚调式（主音 E） 3/4 慢歌 ♩=78
  // 竖琴分解和弦，哨笛吹慢歌（slow air），风笛式持续音轻轻垫底；B 段大提琴唱第二乐句，
  // D 段哨笛的新曲调（12 小节 = 6 + 6，升到高音区再回落），C 段竖琴变奏
  // 曲式：引子(2) ‖: A 哨笛(8) B 大提琴(8) D 哨笛(12) C 竖琴(8) A'(8) :‖  ≈ 5 + 101 秒
  // ======================================================================
  {
    const WH_A = `2:2 3 | 5 3 2 | 1 2 5 | 6:3~ ; | 1' 6 5 | 3:2 5 | 3 2 1 | 2:3~ |`;   // 哨笛最低 D5
    const hEm = `2,_ 6,_ 2_ 4_ 6_ 4_`, hD = `1,_ 5,_ 1_ 3_ 5_ 3_`, hA = `5,_ 2_ 5_ 7_ 2'_ 7_`, hG = `4,_ 1_ 4_ 6_ 1'_ 6_`, hBm = `6,_ 3_ 6_ 1'_ 3'_ 1'_`;
    const Em = `2+4+6:3`, D = `1+3+5:3`, A = `5,+7,+2:3`, G = `4+6+1':3`, Bm = `6,+1+3:3`;
    const HA = `${hEm} | ${hD} | ${hA} | ${hG} | ${hBm} | ${hD} | ${hEm} | ${hEm} |`, PA = `${Em} | ${D} | ${A} | ${G} | ${Bm} | ${D} | ${Em} | ${Em} |`, BA = `2:3 | 1:3 | 5:3 | 4:3 | 6:3 | 1:3 | 2:3 | 2:3 |`;
    MU.add('map@celt', {
      title: '迷雾高地', key: 'D', bpm: 78, meter: 3, scale: '1 2 3 4 5 6 7', gain: 1.05,
      voices: {
        wh: { inst: 'whistle', oct: 1, pan: 0.08 },
        hp: { inst: 'harp', oct: 0, pan: -0.25 },
        hl: { inst: 'harp', oct: -1, pan: 0.25, gain: 0.75 },
        vc: { inst: 'cello', oct: -1, pan: 0.15 },
        dn: { inst: 'drones', oct: -1, gain: 0.55 },
        pad: { inst: 'strings', oct: -1, gain: 0.4 },
        bs: { inst: 'lowstr', oct: -2, gain: 0.55 },
      },
      kit: { B: { inst: 'bodhran', art: 0 }, b: { inst: 'bodhran', art: 1, pan: 0.1 }, r: { inst: 'bodhran', art: 2, pan: 0.2 } },
      pats: {
        bA: { B: 'o...........', b: '....o...o...' },
        bC: { B: 'o.....o.....', r: '...o.....o..' },
        bT: { B: 'x...o...o...', b: '..o...o...o.' },
        bE: { B: 'x...o.o.o.o.', b: '..o.........' },
      },
      sections: {
        intro: {
          hp: `!mp ${hEm} | ${hEm} |`,
          dn: `!pp 2,+6,:3 | 2,+6,:3 |`,
          bs: `!pp 2:3 | 2:3 |`,
        },
        A: {
          wh: `!mp ${WH_A}`,
          hp: `!p ${HA}`,
          dn: `!pp ${rep('2,+6,:3', 8)}`,
          pad: `!pp ${PA}`,
          bs: `!p ${BA}`,
          dr: 'bA _ _ _ bA _ _ _',
        },
        B: {
          vc: `!mf 5:2 6 | 1' 2' 1' | 6 5 6 | 3':3~ | 2' 1' 6 | 5:2 3 | 2 1 2 | 6,:3 |`,
          hp: `!p ${hD} | ${hD} | ${hG} | ${hD} | ${hEm} | ${hA} | ${hEm} | ${hBm} |`,
          pad: `!pp ${D} | ${D} | ${G} | ${D} | ${Em} | ${A} | ${Em} | ${Bm} |`,
          bs: `!p 1:3 | 1:3 | 4:3 | 1:3 | 2:3 | 5:3 | 2:3 | 6:3 |`,
          dr: 'bA*8',
        },
        D: {
          wh: `!p 6:2 1' | 6 5 4 | 3:2 5 | 5:2 2 | !< 2:3~ | 0 1 2 !mp | 4:2 6 | 5 3 1 | 6:2 3 | 2 5 7 | !> 6 5 3 | 2:3~ !p |`,
          hp: `!p ${hEm} | ${hG} | ${hD} | ${hA} | ${hEm} | ${hEm} | ${hG} | ${hD} | ${hBm} | ${hA} | ${hEm} | ${hEm} |`,
          dn: `!pp ${rep('2,+6,:3', 12)}`,
          vc: `!p 2:3 | 4,:3 | 1:3 | 5,:3 | 2:3 | 2:3 | 4,:3 | 1:3 | 6,:3 | 5,:3 | 2:3 | 2:3 |`,
          bs: `!pp 2:3 | 4:3 | 1:3 | 5:3 | 2:3 | 2:3 | 4:3 | 1:3 | 6:3 | 5:3 | 2:3 | 2:3 |`,
          dr: 'bA _ _ _ _ _ bA _ _ _ _ _',
        },
        C: {
          hp: `!mf 2:2 3_ 4_ | 5_ 6_ 3 2 | 1_ 2_ 3 5 | 6:3* | 1'_ 7_ 6 5 | 3_ 4_ 3 5 | 2_ 3_ 1 6, | 2:3* |`,
          hl: `!mp ${HA}`,
          vc: `!p 2:3~ | 1:3 | 5,:3 | 4,:3 | 6,:3 | 1:3 | 2:3 | 2:3 |`,
          dn: `!p ${rep('2,+6,:3', 8)}`,
          bs: `!p ${BA}`,
          dr: 'bC*7 bE',
        },
        A2: {
          from: 'A',
          wh: `!mf ${WH_A}`,
          vc: `!mp 2:3 | 1:3 | 7,:2 1 | 2:3 | 3:3 | 3:2 1 | 2:3 | 2:3 |`,
          hp: `!mp ${HA}`,
          pad: `!p ${PA}`,
          dr: 'bT*7 bE',
        },
      },
      form: ['intro', 'A', 'B', 'D', 'C', 'A2'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 凯尔特 / 日耳曼 · 战场「战笛」 1=D 风笛音阶（A 混合利底亚：低 G 到高 A，主音 A） 12/8（两个 6/8）♪=330
  // 风笛主管（每个音前自动加高音 G 装饰）+ A 持续音，小军鼓与大鼓的鼓队；B 段圆号与合唱和声，
  // C 段只有鼓队、弦乐与圆号（对比），A' 全奏
  // 曲式：引子·鼓队(2) ‖: A(8) B(8) C(8) A'(8) :‖  ≈ 4 + 70 秒
  // ======================================================================
  {
    const P1 = `5. 6_ 7 1':3 2'. 1'_ 7 6:3 | 5. 6_ 5 3':3 2'. 1'_ 7 1':3 | 5. 6_ 7 1':3 2' 3' 2' 1':2 7 | 6 7 6 5:3 5:6 |`;
    const P2 = `2':3 3' 2' 1' 7:2 1' 2':3 | 5':3 3'. 2'_ 1' 2':3 7:3 | 2':2 1' 7 6 5 6. 7_ 1' 2':3 | 1' 7 6 5:3 5:6 |`;
    const os = c => `${c}:2 ${c} ${c}:3 ${c}:2 ${c} ${c}:3`;
    const cA = `5,+2+5`, cD = `1+3+5`, cG = `4+6+1'`, cE = `2+6+2'`;
    const OSP = `${os('5,,')} | ${os('1,')} | ${os('5,,')} | ${os('5,,')} | ${os('5,,')} | ${os('1,')} | ${os('4,,')} | ${os('5,,')} |`;
    const LSP = `5:12 | 1:12 | 5:12 | 5:12 | 5:12 | 1:12 | 4:12 | 5:12 |`;
    const HP = `${cA}:12 | ${cD}:12 | ${cA}:12 | ${cA}:12 | ${cA}:12 | ${cD}:12 | ${cG}:12 | ${cA}:12 |`;
    MU.add('battle@celt', {
      title: '战笛', key: 'D', bpm: 330, meter: 12, scale: '4 5 6 7 1 2 3', tonic: '5,', gain: 0.95,
      accents: [1.12, 0.86, 0.92, 1.04, 0.86, 0.92, 1.08, 0.86, 0.92, 1.04, 0.86, 0.92],
      voices: {
        ch: { inst: 'chanter', oct: 0, pan: 0.05, grace: 17 },
        dn: { inst: 'drones', oct: -1, gain: 0.9 },
        hn: { inst: 'horn', oct: -1, pan: -0.15 },
        hns: { inst: 'horns', oct: -1, pan: -0.25, gain: 0.8 },
        cho: { inst: 'choir', oct: -1, gain: 0.6 },
        hp: { inst: 'harp', oct: 0, pan: 0.3, gain: 0.8 },
        os: { inst: 'stab', oct: -1 },
        ls: { inst: 'lowstr', oct: -2 },
        tp: { inst: 'timpani', oct: -2 },
      },
      kit: {
        S: { inst: 'snare', art: 0, pan: 0.1 }, s: { inst: 'snare', art: 1, pan: 0.1 },
        W: { inst: 'wardrum', art: 0 }, B: { inst: 'bodhran', art: 0, pan: -0.15 }, C: { inst: 'bo', pan: -0.3 },
      },
      pats: {
        ro1: { _step: 0.5, S: 'rrrrrrrrrrrrrrrrrrrrrrrr', W: 'X.......................' },
        ro2: { _step: 0.5, S: 'X.....X.....rrrrrrrrrrrr', W: 'X.....X.....X.....X.....' },
        mar: { _step: 0.5, S: 'X.....x.x...X.....x.x.x.', s: '..o.o.....o...o.o.....o.', W: 'X...........X...........', B: '......o...........o.....' },
        marE: { _step: 0.5, S: 'X.....x.x...rrrrrrX.....', s: '..o.o.....o.............', W: 'X...........X.....X.....', B: '......o.................' },
        marB: { _step: 0.5, S: 'X.....x.x.x.X.....x.x.x.', s: '..o.o.......o.o.........', W: 'X.....X.....X.....X.....', B: '...o.....o.....o.....o..' },
        cor1: { _step: 0.5, S: 'X.x.x.X.x.x.X.x.x.X.x.x.', W: 'X.....X.....X.....X.....', B: '..o.....o.....o.....o...' },
        cor2: { _step: 0.5, S: 'rrrrrrX.....rrrrrrX.x.x.', W: 'X...........X.....X.....', C: 'X.......................' },
        marT: { _step: 0.5, S: 'X.....x.x...X.....x.x.x.', s: '..o.o.....o...o.o.....o.', W: 'X.....X.....X.....X.....', B: '...o.....o.....o.....o..', C: 'x.......................' },
      },
      sections: {
        intro: {
          dn: `0:12 | !mf 5,+5:12 |`,
          tp: `!mf 5:12 | !< 5:3* 5:3* 5:3* 5:3* !f |`,
          dr: 'ro1 ro2',
        },
        A: {
          ch: `!f ${P1} ${P2}`,
          dn: `!mf ${rep('5,+5:12', 8)}`,
          os: `!mf ${OSP}`,
          ls: `!mf ${LSP}`,
          dr: 'mar mar mar marE mar mar mar marE',
        },
        B: {
          ch: `!f ${P1} ${P2}`,
          dn: `!mf ${rep('5,+5:12', 8)}`,
          hns: `!mf ${HP}`,
          cho: `!mp ${HP}`,
          hp: `!mp ${J([cA, cD, cA, cA, cA, cD, cG].map(c => `${c}:6 ${c}:6`).concat([`${cA}:12`]))}`,
          os: `!f ${OSP}`,
          ls: `!f ${LSP}`,
          tp: `!f 5:12 | 1:12 | 5:12 | 5:6 5:3 5:3 | 5:12 | 1:12 | 4:12 | 5:12 |`,
          dr: 'marB marB marB marE marB marB marB marE',
        },
        C: {
          hn: `!mf 5:6 1':3 7:3 | 6:6 5:6 | 5:6 3':3 2':3 | 2':12 | 1':6 7:3 6:3 | 5:6 3:6 | 4:6 6:3 1':3 | 5:12 |`,
          hns: `!mp ${cA}:12 | ${cD}:12 | ${cA}:12 | ${cE}:12 | !< ${cD}:12 | ${cA}:12 | ${cG}:12 | ${cA}:12 !f |`,
          os: `!mf ${OSP}`,
          ls: `!mf ${LSP}`,
          tp: `!mf 5:12 | 1:12 | 5:12 | 2:12 | 1:12 | 5:12 | !< 4:3* 4:3* 4:3* 4:3* | 5:3* 5:3* 5:3* 5:3* !ff |`,
          dr: 'cor1 cor1 cor1 cor2 cor1 cor1 cor1 cor2',
        },
        A2: {
          ch: `!ff ${P1} ${P2}`,
          dn: `!f ${rep('5,+5:12', 8)}`,
          hns: `!f ${HP}`,
          cho: `!f ${HP}`,
          os: `!f ${OSP}`,
          ls: `!f ${LSP}`,
          tp: `!f 5:12 | 1:12 | 5:12 | 5:6 5:3 5:3 | 5:12 | 1:12 | 4:12 | 5:3 5:3 5:6 |`,
          dr: 'marT marB marB marE marT marB marB marE',
        },
      },
      form: ['intro', 'A', 'B', 'C', 'A2'],
      loopFrom: 'A',
    });
  }

  // 各地战场曲：约 160 Hz 以下收 5 dB（大鼓 / 低音弦乐在 60–120 Hz 比 250–500 Hz 的主体高出 8 dB 左右，
  // 手机扬声器放不出，却会推动压缩器与限幅器）
  for (const k of MU.keys()) if (/^battle@/.test(k) && MU.get(k).lowShelf === undefined) MU.get(k).lowShelf = -5;
  // 高频很少的地图曲：6 kHz 以上提 4 dB
  for (const k of ['map@roman', 'map@celt', 'map@seasia']) if (MU.get(k) && MU.get(k).air === undefined) MU.get(k).air = 4;
})();

;
/* ==== js/music-suites-gen.js ==== */
'use strict';
/* ==========================================================================
   生成的君主乐章（冻结）· SG.MusicSuites.GEN —— 由 tools/build-suites.js 写入，切勿手改（AUDIO-V4 §A6.8）
   1239 名武将（两个剧本名单顺序；手写的 42 套在 js/music-suites.js 的 HAND）。
   字段：family 文化家族 · motif 动机（2 小节 4/4 简谱）· lead / answer 乐器角色 · tempo 速度系数 · tr 移调 · temper 气质 · attempt 重掷次数
   ========================================================================== */
(function () {
  const SG = (typeof window !== 'undefined' ? window : globalThis).SG = (typeof window !== 'undefined' ? window : globalThis).SG || {};
  const MS = SG.MusicSuites = SG.MusicSuites || {};
  MS.GEN = {
  "吕布": {"family":"hua","motif":"5:1.5> 6:0.5 5:1 2:1 | 6,:1 2:1 2:2 |","lead":"brass1","answer":"pluck","tempo":1.025,"tr":-1,"temper":"martial","attempt":0},
  "李儒": {"family":"hua","motif":"6:1.5 1':0.5 2':1 3':1 | 6:0.5 5:0.5 1':1 6:2~ |","lead":"flute","answer":"pluck","tempo":0.958,"tr":0,"temper":"scholar","attempt":0},
  "华雄": {"family":"hua","motif":"6,:0.75> 6,:0.25 6,:1 3:2 | 5:1 2':1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.058,"tr":1,"temper":"martial","attempt":0},
  "李傕": {"family":"hua","motif":"6:1> 2':0.5 6:0.5 1':1 6:1 | 1':0.5 5:0.5 2:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.049,"tr":0,"temper":"martial","attempt":0},
  "郭汜": {"family":"hua","motif":"2':1.5> 5:0.5 1':1 3':1 | 6:1.5 5:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.029,"tr":-1,"temper":"martial","attempt":0},
  "张济": {"family":"hua","motif":"5:1> 6:0.5 2':0.5 5:1 2':1 | 6:0.5 5:0.5 1:1 2:2 |","lead":"brass1","answer":"pluck","tempo":1.041,"tr":1,"temper":"martial","attempt":0},
  "樊稠": {"family":"hua","motif":"5:0.5> 6:0.5 1':1 2':1.5 1':0.5 | 6:1 2':3 |","lead":"brass1","answer":"pluck","tempo":1.044,"tr":2,"temper":"martial","attempt":0},
  "徐荣": {"family":"hua","motif":"2':1.5> 6:0.5 1':1 2':1 | 6:1 3':1 6:2 |","lead":"bow","answer":"pluck","tempo":1.044,"tr":2,"temper":"martial","attempt":0},
  "张辽": {"family":"hua","motif":"6:1> 2':1 1':0.5 2':0.5 3':1 | 1':1.5 6:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.037,"tr":-1,"temper":"martial","attempt":0},
  "高顺": {"family":"hua","motif":"2:1> 5,:0.5 3:0.5 1':1 6:1 | 1':1 5:1 2:2 |","lead":"bow","answer":"pluck","tempo":1.051,"tr":2,"temper":"martial","attempt":1},
  "贾诩": {"family":"hua","motif":"5:1 1':1 6:1 1':0.5 2':0.5 | 1':2~ 2':2 |","lead":"flute2","answer":"pluck","tempo":0.976,"tr":2,"temper":"scholar","attempt":0},
  "胡轸": {"family":"hua","motif":"6:1> 3':0.5 2':0.5 5:1 1:1 | 6,:0.5 6,:0.5 6,:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.031,"tr":2,"temper":"martial","attempt":0},
  "牛辅": {"family":"hua","motif":"6:1> 5:1 3:0.5 2:0.5 3:1 | 2:1 3:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.033,"tr":-2,"temper":"martial","attempt":0},
  "颜良": {"family":"hua","motif":"3:1> 5:1 1:0.5 6,:0.5 5,:1 | 1:1 3:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.04,"tr":1,"temper":"martial","attempt":0},
  "文丑": {"family":"hua","motif":"3:0.75> 5:0.25 2:1 5:2 | 1':0.5 3':0.5 1':1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.058,"tr":2,"temper":"martial","attempt":0},
  "田丰": {"family":"hua","motif":"1':2~ 3':1 2':1 | 3':0.5 2':0.5 3':1 5:2 |","lead":"flute","answer":"pluck","tempo":0.943,"tr":2,"temper":"scholar","attempt":1},
  "沮授": {"family":"hua","motif":"1':2~ 6:1 1':1 | 2':1 1':1 5:2 |","lead":"flute2","answer":"pluck","tempo":0.953,"tr":1,"temper":"scholar","attempt":0},
  "审配": {"family":"hua","motif":"2:1 3:1 2:1 3:0.5 5:0.5 | 6:2~ 1':2 |","lead":"flute2","answer":"pluck","tempo":0.964,"tr":0,"temper":"scholar","attempt":0},
  "张郃": {"family":"hua","motif":"2':0.75> 3':0.25 5:1 3:2 | 1:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.04,"tr":-1,"temper":"martial","attempt":0},
  "高览": {"family":"hua","motif":"3:0.5> 2:0.5 5,:1 6,:1.5 1:0.5 | 6,:1.5 5,:0.5 1:2 |","lead":"brass1","answer":"pluck","tempo":1.056,"tr":1,"temper":"martial","attempt":0},
  "逢纪": {"family":"hua","motif":"1':2 2':1 1':1 | 2':1 5:3~ |","lead":"flute","answer":"pluck","tempo":0.971,"tr":-2,"temper":"scholar","attempt":0},
  "郭图": {"family":"hua","motif":"6:1 5:1 3:1 5:0.5 3:0.5 | 5:1 6:1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.965,"tr":-2,"temper":"scholar","attempt":0},
  "许攸": {"family":"hua","motif":"1':1.5 2':0.5 3':1 2':1 | 1':0.5 6:0.5 1':1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.968,"tr":-2,"temper":"scholar","attempt":0},
  "麴义": {"family":"hua","motif":"5,:1> 6,:1 1:0.5 6,:0.5 1:1 | 5,:1 5,:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.031,"tr":0,"temper":"martial","attempt":0},
  "夏侯惇": {"family":"hua","motif":"5:1> 2':1 5:0.5 1:0.5 6,:1 | 2:1 1:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.041,"tr":2,"temper":"martial","attempt":0},
  "夏侯渊": {"family":"hua","motif":"5:1> 6:0.5 5:0.5 6:1 5:1 | 1':1 2':1 5:2 |","lead":"reed","answer":"pluck","tempo":1.024,"tr":0,"temper":"martial","attempt":0},
  "曹仁": {"family":"hua","motif":"6,:0.5 3:0.5 6:1 5:1 5:1 | 2':1 6:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.025,"tr":-1,"temper":"martial","attempt":0,"house":"曹操"},
  "曹洪": {"family":"hua","motif":"6,:0.5 3:0.5 6:1 5:1 6:1 | 1':0.5 3':0.5 3':1 1':2 |","lead":"reed","answer":"pluck","tempo":1.025,"tr":2,"temper":"martial","attempt":0,"house":"曹操"},
  "乐进": {"family":"hua","motif":"1:1.5> 2:0.5 5:1 3:1 | 6:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.058,"tr":-2,"temper":"martial","attempt":0},
  "李典": {"family":"hua","motif":"1:1> 5:1 2':0.5 1':0.5 3':1 | 1':1 1':3 |","lead":"brass1","answer":"pluck","tempo":1.025,"tr":1,"temper":"martial","attempt":0},
  "关羽": {"family":"hua","motif":"5,:0.5> 6,:0.5 1:1 5,:1.5 1:0.5 | 3:1.5 2:0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.031,"tr":2,"temper":"martial","attempt":0},
  "张飞": {"family":"hua","motif":"5,:1> 2:0.5 1:0.5 5,:1 5,:1 | 5,:1.5 6,:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.03,"tr":0,"temper":"martial","attempt":0},
  "简雍": {"family":"hua","motif":"2:1 3:1 1':1 6:1 | 5:1 6:1 3:1 1:1 |","lead":"bow","answer":"pluck","tempo":1.014,"tr":-1,"temper":"statesman","attempt":0},
  "程普": {"family":"hua","motif":"1':1> 5:0.5 6:0.5 5:1 6:1 | 5:0.5 1:0.5 5:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.058,"tr":1,"temper":"martial","attempt":1},
  "黄盖": {"family":"hua","motif":"3:1.5> 5:0.5 6:1 5:1 | 3:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.036,"tr":0,"temper":"martial","attempt":0},
  "韩当": {"family":"hua","motif":"1':1.5> 5:0.5 6:1 1':1 | 3:0.5 6,:0.5 5,:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.022,"tr":0,"temper":"martial","attempt":0},
  "祖茂": {"family":"hua","motif":"1:1.5> 6,:0.5 2:1 5:1 | 2':1.5 5:0.5 1:2 |","lead":"reed","answer":"pluck","tempo":1.035,"tr":0,"temper":"martial","attempt":0},
  "朱治": {"family":"hua","motif":"2:1 1:1 6,:2 | 1:2 1:2 |","lead":"flute","answer":"pluck","tempo":0.983,"tr":1,"temper":"statesman","attempt":0},
  "纪灵": {"family":"hua","motif":"6,:0.5> 6,:0.5 2:1 6,:1.5 6,:0.5 | 6,:1.5 6,:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.035,"tr":0,"temper":"martial","attempt":1},
  "张勋": {"family":"hua","motif":"6:1.5> 2':0.5 6:1 1':1 | 2':1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.056,"tr":1,"temper":"martial","attempt":0},
  "桥蕤": {"family":"hua","motif":"6:1> 2:1 3:0.5 2:0.5 1:1 | 6,:1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.03,"tr":-1,"temper":"martial","attempt":0},
  "雷薄": {"family":"hua","motif":"2:0.75> 5,:0.25 2:1 5:2 | 6:1 5:1 2:2 |","lead":"reed","answer":"pluck","tempo":1.033,"tr":-1,"temper":"martial","attempt":0},
  "阎象": {"family":"hua","motif":"3:1 5:1 3:1 2:0.5 6:0.5 | 1':2~ 2:2 |","lead":"flute","answer":"pluck","tempo":0.944,"tr":-1,"temper":"scholar","attempt":0},
  "杨弘": {"family":"hua","motif":"2:2~ 1:1 3:1 | 5:1 3:1 2:2 |","lead":"flute2","answer":"pluck","tempo":0.977,"tr":0,"temper":"scholar","attempt":0},
  "赵云": {"family":"hua","motif":"5:1> 1:1 2:0.5 3:0.5 1:1 | 6,:1 1:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.054,"tr":1,"temper":"martial","attempt":0},
  "严纲": {"family":"hua","motif":"6:0.5> 5:0.5 6:1 3':1.5 5:0.5 | 2':1.5 1':0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.037,"tr":-1,"temper":"martial","attempt":0},
  "田楷": {"family":"hua","motif":"2':1.5> 1':0.5 3':1 1':1 | 6:1 1':1 6:2 |","lead":"bow","answer":"pluck","tempo":1.025,"tr":1,"temper":"martial","attempt":0},
  "公孙越": {"family":"hua","motif":"3:1.5> 1:0.5 2:1 3:1 | 1:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.059,"tr":2,"temper":"martial","attempt":0},
  "蔡瑁": {"family":"hua","motif":"1:2~ 2:1 3:1 | 2:2 1:2 |","lead":"flute","answer":"pluck","tempo":0.964,"tr":-2,"temper":"scholar","attempt":0},
  "张允": {"family":"hua","motif":"1:1.5> 2:0.5 6:1 2:1 | 3:1 1':3 |","lead":"bow","answer":"pluck","tempo":1.023,"tr":1,"temper":"martial","attempt":0},
  "蒯良": {"family":"hua","motif":"6:1 5:1 6:1 3':0.5 5:0.5 | 6:1 5:1 5:2~ |","lead":"flute","answer":"pluck","tempo":0.971,"tr":-2,"temper":"scholar","attempt":0},
  "蒯越": {"family":"hua","motif":"2:1 3:1 2:1 3:0.5 5:0.5 | 3:1 1:3~ |","lead":"pluck4","answer":"flute","tempo":0.951,"tr":0,"temper":"scholar","attempt":0},
  "文聘": {"family":"hua","motif":"5,:1.5> 5,:0.5 5,:1 6,:1 | 1:1.5 6,:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.032,"tr":-2,"temper":"martial","attempt":0},
  "黄祖": {"family":"hua","motif":"3:1> 1':1 3':0.5 6:0.5 2':1 | 6:0.5 1':0.5 6:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.025,"tr":-1,"temper":"martial","attempt":0},
  "王威": {"family":"hua","motif":"1:1> 5,:0.5 3:0.5 2:1 6,:1 | 5,:1 1:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.046,"tr":0,"temper":"martial","attempt":0},
  "张任": {"family":"hua","motif":"6,:0.75> 6,:0.25 6,:1 6,:2 | 6,:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.045,"tr":-2,"temper":"martial","attempt":0},
  "严颜": {"family":"hua","motif":"1:1> 2:1 3:0.5 6:0.5 1':1 | 3':1.5 3':0.5 1':2 |","lead":"brass1","answer":"pluck","tempo":1.034,"tr":-1,"temper":"martial","attempt":0},
  "黄权": {"family":"hua","motif":"2:1.5 6:0.5 1':1 6:1 | 5:1 1:3~ |","lead":"flute","answer":"pluck","tempo":0.945,"tr":2,"temper":"scholar","attempt":1},
  "张松": {"family":"hua","motif":"5:1.5 6:0.5 1':1 2':1 | 3':0.5 6:0.5 1':1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.961,"tr":-1,"temper":"scholar","attempt":0},
  "吴懿": {"family":"hua","motif":"1':1> 5:1 2':0.5 5:0.5 2':1 | 1':0.5 6:0.5 1':1 5:2 |","lead":"bow","answer":"pluck","tempo":1.047,"tr":-1,"temper":"martial","attempt":0},
  "冷苞": {"family":"hua","motif":"1':1.5> 6:0.5 5:1 2':1 | 3':1.5 2':0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.024,"tr":0,"temper":"martial","attempt":2},
  "韩遂": {"family":"hua","motif":"5:2~ 1:1 2:1 | 3:1 5:1 5:2 |","lead":"pluck4","answer":"flute","tempo":0.97,"tr":1,"temper":"scholar","attempt":1},
  "庞德": {"family":"hua","motif":"3:1.5> 6:0.5 2:1 3:1 | 2:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.035,"tr":1,"temper":"martial","attempt":1},
  "马岱": {"family":"hua","motif":"6,:1 3:0.5 3:0.5 6:1 6:0.5 1':0.5 | 2':1.5 6:0.5 1':2 |","lead":"bow","answer":"pluck","tempo":1.051,"tr":1,"temper":"martial","attempt":0,"house":"马腾"},
  "成宜": {"family":"hua","motif":"1:0.5> 6,:0.5 5,:1 2:1.5 6,:0.5 | 1:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.055,"tr":-1,"temper":"martial","attempt":0},
  "糜竺": {"family":"hua","motif":"3:1 1':1 3':2 | 3':1 3':1 2':1 1':1 |","lead":"pluck","answer":"flute","tempo":1.005,"tr":0,"temper":"statesman","attempt":0},
  "糜芳": {"family":"hua","motif":"3:0.75> 1:0.25 3:1 5:2 | 1':0.5 6:0.5 5:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.043,"tr":2,"temper":"martial","attempt":0},
  "曹豹": {"family":"hua","motif":"1:1> 5:1 2':0.5 3':0.5 2':1 | 3':0.5 3':0.5 3':1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.047,"tr":-2,"temper":"martial","attempt":0},
  "陈登": {"family":"hua","motif":"5:1 3:1 5:1 3:0.5 5:0.5 | 3:2~ 5:2 |","lead":"pluck4","answer":"flute","tempo":0.963,"tr":0,"temper":"scholar","attempt":0},
  "臧霸": {"family":"hua","motif":"3:1.5> 2:0.5 5:1 2':1 | 3':1 1':3 |","lead":"brass1","answer":"pluck","tempo":1.021,"tr":-2,"temper":"martial","attempt":0},
  "武安国": {"family":"hua","motif":"5,:0.5> 6,:0.5 2:1 5:1.5 2':0.5 | 3':0.5 2':0.5 1':1 5:2 |","lead":"reed","answer":"pluck","tempo":1.033,"tr":0,"temper":"martial","attempt":0},
  "王修": {"family":"hua","motif":"6:1.5 3':0.5 5:1 6:1 | 1':2 5:2 |","lead":"bow","answer":"pluck","tempo":1.008,"tr":0,"temper":"statesman","attempt":0},
  "潘凤": {"family":"hua","motif":"3:1> 2:1 5:0.5 2':0.5 3':1 | 1':1 3':1 1':2 |","lead":"bow","answer":"pluck","tempo":1.029,"tr":1,"temper":"martial","attempt":0},
  "耿武": {"family":"hua","motif":"3:1> 2:1 6:0.5 5:0.5 2':1 | 6:0.5 5:0.5 6:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.026,"tr":2,"temper":"martial","attempt":0},
  "沮鹄": {"family":"hua","motif":"1:1 5,:1 6,:1 1:0.5 5:0.5 | 6:0.5 2:0.5 3:1 1:2~ |","lead":"pluck4","answer":"flute","tempo":0.962,"tr":-1,"temper":"scholar","attempt":0},
  "阎圃": {"family":"hua","motif":"5:1 1:0.5 6,:0.5 1:2~ | 6,:1 5,:1 5:2 |","lead":"pluck4","answer":"flute","tempo":0.961,"tr":2,"temper":"scholar","attempt":0},
  "杨任": {"family":"hua","motif":"5,:1> 6,:0.5 5,:0.5 6,:1 1:1 | 5,:1 5:3 |","lead":"brass1","answer":"pluck","tempo":1.032,"tr":-2,"temper":"martial","attempt":0},
  "杨昂": {"family":"hua","motif":"1:1.5> 6,:0.5 3:1 5:1 | 6:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.057,"tr":0,"temper":"martial","attempt":0},
  "张卫": {"family":"hua","motif":"3:2 6:1 6,:1 | 2:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.025,"tr":2,"temper":"martial","attempt":0,"house":"张鲁"},
  "眭固": {"family":"hua","motif":"1:0.5> 3:0.5 6,:1 1:1.5 2:0.5 | 3:0.5 6,:0.5 1:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.033,"tr":0,"temper":"martial","attempt":0},
  "杨丑": {"family":"hua","motif":"1:1> 2:0.5 1:0.5 3:1 6:1 | 1':0.5 3':0.5 3':1 1':2 |","lead":"reed","answer":"pluck","tempo":1.035,"tr":-2,"temper":"martial","attempt":1},
  "张英": {"family":"hua","motif":"3:0.75> 6:0.25 2:1 5:2 | 3:0.5 5:0.5 2:1 1':2 |","lead":"reed","answer":"pluck","tempo":1.034,"tr":0,"temper":"martial","attempt":1},
  "笮融": {"family":"hua","motif":"6:1> 3':0.5 5:0.5 2':1 3':1 | 5:0.5 2:0.5 6:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.036,"tr":0,"temper":"martial","attempt":0},
  "樊能": {"family":"hua","motif":"2':0.75> 5:0.25 2:1 3:2 | 5:1 2:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.054,"tr":1,"temper":"martial","attempt":0},
  "薛礼": {"family":"hua","motif":"6,:1> 3:0.5 1':0.5 2':1 6:1 | 1':1.5 5:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.044,"tr":-1,"temper":"martial","attempt":0},
  "陆绩": {"family":"hua","motif":"6,:1 1:1 3:1 3:0.5 2:0.5 | 6:0.5 5:0.5 1':1 1':2~ |","lead":"pluck4","answer":"flute","tempo":0.946,"tr":-1,"temper":"scholar","attempt":0,"house":"陆康"},
  "祝融": {"family":"hua","motif":"1':1.5> 6:0.5 5:1 6:1 | 1':1 2':1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.026,"tr":1,"temper":"martial","attempt":0},
  "孟优": {"family":"hua","motif":"1':1.5> 3:0.5 2:1 3:1 | 6,:1.5 5,:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.037,"tr":-2,"temper":"martial","attempt":0},
  "兀突骨": {"family":"hua","motif":"6:1> 5:1 3:0.5 1':0.5 5:1 | 3:1.5 5:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.04,"tr":-2,"temper":"martial","attempt":0},
  "带来洞主": {"family":"hua","motif":"3:1.5> 2:0.5 1:1 3:1 | 5:1 3:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.04,"tr":1,"temper":"martial","attempt":0},
  "诸葛亮": {"family":"hua","motif":"1':1 2':0.5 3':0.5 2':2 | 5:1 6:3~ |","lead":"flute","answer":"pluck","tempo":0.971,"tr":2,"temper":"scholar","attempt":0},
  "庞统": {"family":"hua","motif":"3:1.5 2:0.5 1:1 2:1 | 1:0.5 2:0.5 3:1 1:2~ |","lead":"flute2","answer":"pluck","tempo":0.949,"tr":-1,"temper":"scholar","attempt":0},
  "徐庶": {"family":"hua","motif":"5:1 6:1 1':1 6:0.5 3':0.5 | 2':1 5:3~ |","lead":"flute","answer":"pluck","tempo":0.943,"tr":2,"temper":"scholar","attempt":0},
  "荀彧": {"family":"hua","motif":"5:1 3:1 5:1 3:1 | 6,:1 5:3 |","lead":"bow","answer":"pluck","tempo":1,"tr":-2,"temper":"statesman","attempt":0},
  "郭嘉": {"family":"hua","motif":"1':1 5:1 6:1 2':0.5 5:0.5 | 3:2~ 6:2 |","lead":"flute2","answer":"pluck","tempo":0.949,"tr":2,"temper":"scholar","attempt":0},
  "荀攸": {"family":"hua","motif":"2:1 1:0.5 2:0.5 3:2~ | 2:1 3:1 1:2 |","lead":"flute2","answer":"pluck","tempo":0.972,"tr":2,"temper":"scholar","attempt":0},
  "程昱": {"family":"hua","motif":"5:1 3:1 2:1 1:0.5 3:0.5 | 2:0.5 3:0.5 2:1 5:2~ |","lead":"flute","answer":"pluck","tempo":0.956,"tr":0,"temper":"scholar","attempt":0},
  "典韦": {"family":"hua","motif":"1':0.5> 6:0.5 1':1 5:1.5 1':0.5 | 5:1 3:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.025,"tr":0,"temper":"martial","attempt":0},
  "许褚": {"family":"hua","motif":"1:0.5> 6,:0.5 2:1 5,:1.5 6,:0.5 | 1:0.5 2:0.5 3:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.043,"tr":1,"temper":"martial","attempt":0},
  "于禁": {"family":"hua","motif":"1:0.75> 5,:0.25 1:1 5:2 | 3:1.5 5:0.5 1:2 |","lead":"bow","answer":"pluck","tempo":1.051,"tr":1,"temper":"martial","attempt":0},
  "满宠": {"family":"hua","motif":"1':1.5 2':0.5 1':1 6:1 | 1':2~ 5:2 |","lead":"flute","answer":"pluck","tempo":0.97,"tr":-1,"temper":"scholar","attempt":1},
  "徐晃": {"family":"hua","motif":"5:1.5> 6:0.5 5:1 3:1 | 6:1 3:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.038,"tr":-2,"temper":"martial","attempt":0},
  "司马懿": {"family":"hua","motif":"5:1 6:1 1':1 6:0.5 3:0.5 | 2:0.5 1:0.5 6,:1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.95,"tr":1,"temper":"scholar","attempt":0},
  "钟繇": {"family":"hua","motif":"1':1.5 6:0.5 5:1 2':1 | 3':1 1':1 5:2 |","lead":"bow","answer":"pluck","tempo":1.006,"tr":0,"temper":"statesman","attempt":1},
  "姜维": {"family":"hua","motif":"2:1 1:0.5 2:0.5 3:2 | 2:1 1:3~ |","lead":"flute","answer":"pluck","tempo":0.975,"tr":-1,"temper":"scholar","attempt":0},
  "周瑜": {"family":"hua","motif":"6:1 1':1 3':1 2':0.5 3':0.5 | 2':1 5:1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.96,"tr":1,"temper":"scholar","attempt":0},
  "鲁肃": {"family":"hua","motif":"5:1 6:1 1':1 5:0.5 6:0.5 | 1':2~ 5:2 |","lead":"flute2","answer":"pluck","tempo":0.96,"tr":0,"temper":"scholar","attempt":1},
  "张昭": {"family":"hua","motif":"1:1 2:1 1:1 3:1 | 5:2 1:2 |","lead":"bow","answer":"pluck","tempo":0.994,"tr":0,"temper":"statesman","attempt":0},
  "吕蒙": {"family":"hua","motif":"1:1.5 2:0.5 3:1 2:1 | 3:0.5 5:0.5 2':1 1':2~ |","lead":"flute","answer":"pluck","tempo":0.965,"tr":-1,"temper":"scholar","attempt":1},
  "周泰": {"family":"hua","motif":"2':1> 6:0.5 1':0.5 6:1 3':1 | 6:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.041,"tr":0,"temper":"martial","attempt":0},
  "蒋钦": {"family":"hua","motif":"1:0.5> 2:0.5 3:1 5:1.5 3:0.5 | 2:1.5 5,:0.5 1:2 |","lead":"reed","answer":"pluck","tempo":1.058,"tr":-2,"temper":"martial","attempt":0},
  "甘宁": {"family":"hua","motif":"6:0.5> 3:0.5 5:1 6:1.5 3':0.5 | 5:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.047,"tr":2,"temper":"martial","attempt":0},
  "太史慈": {"family":"hua","motif":"5:1> 1':1 2':0.5 5:0.5 3:1 | 6:0.5 1':0.5 5:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.037,"tr":-1,"temper":"martial","attempt":0},
  "陆逊": {"family":"hua","motif":"2:1.5 3:0.5 5:1 6:1 | 1':2~ 1':2 |","lead":"flute2","answer":"pluck","tempo":0.947,"tr":1,"temper":"scholar","attempt":0},
  "凌统": {"family":"hua","motif":"5:1> 2:1 6,:0.5 5,:0.5 5,:1 | 5,:0.5 2:0.5 1:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.057,"tr":1,"temper":"martial","attempt":0},
  "黄忠": {"family":"hua","motif":"5,:1.5> 6,:0.5 5,:1 5,:1 | 6,:1 1:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.049,"tr":-2,"temper":"martial","attempt":0},
  "魏延": {"family":"hua","motif":"3:0.75> 2:0.25 5,:1 6,:2 | 5,:0.5 2:0.5 5:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.025,"tr":-2,"temper":"martial","attempt":0},
  "马良": {"family":"hua","motif":"6:1 1':0.5 6:0.5 1':2~ | 2':1 3':1 5:2 |","lead":"pluck4","answer":"flute","tempo":0.961,"tr":-1,"temper":"scholar","attempt":2},
  "马谡": {"family":"hua","motif":"1':1.5 2':0.5 3':1 5:1 | 3:2~ 5:2 |","lead":"pluck4","answer":"flute","tempo":0.957,"tr":1,"temper":"scholar","attempt":0},
  "法正": {"family":"hua","motif":"1':1.5 5:0.5 6:1 5:1 | 3:1 2:1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.963,"tr":0,"temper":"scholar","attempt":0},
  "孟达": {"family":"hua","motif":"2':0.5> 1':0.5 3':1 5:1.5 2':0.5 | 1':0.5 6:0.5 3:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.04,"tr":0,"temper":"martial","attempt":0},
  "王平": {"family":"hua","motif":"2':0.5> 6:0.5 2':1 6:1.5 3:0.5 | 6,:0.5 6,:0.5 6,:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.054,"tr":-1,"temper":"martial","attempt":1},
  "邓艾": {"family":"hua","motif":"6:1.5 2':0.5 3':1 5:1 | 1':0.5 6:0.5 1':1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.949,"tr":2,"temper":"scholar","attempt":0},
  "孙乾": {"family":"hua","motif":"3:1 6:1 1':1 3':1 | 3':1 1':1 1':2 |","lead":"flute","answer":"pluck","tempo":1.005,"tr":0,"temper":"statesman","attempt":0},
  "关平": {"family":"hua","motif":"1:1> 2:1 3:0.5 5:0.5 6:1 | 2:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.034,"tr":2,"temper":"martial","attempt":0},
  "周仓": {"family":"hua","motif":"6,:0.5> 6,:0.5 6,:1 6,:1.5 6,:0.5 | 6,:1 6,:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.053,"tr":0,"temper":"martial","attempt":0},
  "张绣": {"family":"hua","motif":"6,:0.5> 2:0.5 3:1 6,:1.5 6,:0.5 | 6,:1 1:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.021,"tr":-2,"temper":"martial","attempt":0},
  "华佗": {"family":"hua","motif":"1:2~ 2:1 3:1 | 2:1 3:1 1:2 |","lead":"flute","answer":"pluck","tempo":0.968,"tr":2,"temper":"scholar","attempt":0},
  "鲁宗": {"family":"hua","motif":"5:1> 3:1 5:0.5 2':0.5 3':1 | 5:1.5 3:0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.023,"tr":0,"temper":"martial","attempt":0},
  "蒋琬": {"family":"hua","motif":"5:1.5 2':0.5 5:1 6:1 | 2':1 3':1 1':1 5:1 |","lead":"pluck","answer":"flute","tempo":1.018,"tr":0,"temper":"statesman","attempt":0},
  "刘巴": {"family":"hua","motif":"2':1 3':1 5:2 | 3:1 1':1 6:2 |","lead":"flute","answer":"pluck","tempo":0.983,"tr":1,"temper":"statesman","attempt":0},
  "霍峻": {"family":"hua","motif":"3:1.5> 6,:0.5 2:1 5,:1 | 3:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.022,"tr":2,"temper":"martial","attempt":0},
  "赵范": {"family":"hua","motif":"6:1.5 3':0.5 5:1 6:1 | 5:1 3:1 5:1 5:1 |","lead":"pluck","answer":"flute","tempo":1.002,"tr":0,"temper":"statesman","attempt":0},
  "金旋": {"family":"hua","motif":"6:1> 2':1 1':0.5 2':0.5 5:1 | 3:1.5 1':0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.054,"tr":-1,"temper":"martial","attempt":0},
  "刘度": {"family":"hua","motif":"1':1 2':1 3':1 6:1 | 1':1 5:3 |","lead":"bow","answer":"pluck","tempo":0.981,"tr":-2,"temper":"statesman","attempt":0},
  "华歆": {"family":"hua","motif":"1:2 2:1 1:1 | 3:2 1:2 |","lead":"flute","answer":"pluck","tempo":1.02,"tr":-1,"temper":"statesman","attempt":0},
  "王朗": {"family":"hua","motif":"6:2 3:1 5:1 | 6:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.01,"tr":1,"temper":"statesman","attempt":0},
  "虞翻": {"family":"hua","motif":"3:1 5:1 1':1 2':0.5 1':0.5 | 3':0.5 3':0.5 2':1 1':2~ |","lead":"flute2","answer":"pluck","tempo":0.965,"tr":-1,"temper":"scholar","attempt":0},
  "严白虎": {"family":"hua","motif":"6,:1.5> 6,:0.5 2:1 3:1 | 2:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.037,"tr":1,"temper":"martial","attempt":0},
  "张燕": {"family":"hua","motif":"3:0.5> 5:0.5 1:1 6,:1.5 3:0.5 | 2:1.5 1:0.5 1:2 |","lead":"reed","answer":"pluck","tempo":1.034,"tr":2,"temper":"martial","attempt":0},
  "沙摩柯": {"family":"hua","motif":"1:0.75> 5,:0.25 6,:1 3:2 | 6:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.051,"tr":1,"temper":"martial","attempt":0},
  "公孙恭": {"family":"hua","motif":"2:1 5:1 2':1 2':1 | 3':1 1':1 5:1 6:1 |","lead":"bow","answer":"pluck","tempo":1.008,"tr":2,"temper":"statesman","attempt":0,"house":"公孙度"},
  "柳毅": {"family":"hua","motif":"2:0.5> 6:0.5 3':1 5:1.5 6:0.5 | 1':0.5 5:0.5 6:1 2:2 |","lead":"brass1","answer":"pluck","tempo":1.027,"tr":2,"temper":"martial","attempt":0},
  "阳仪": {"family":"hua","motif":"6:1 1':1 2':1 3':0.5 5:0.5 | 6:2~ 6:2 |","lead":"pluck4","answer":"flute","tempo":0.959,"tr":-2,"temper":"scholar","attempt":0},
  "公孙模": {"family":"hua","motif":"6:1> 2:0.5 6:0.5 1':1 5:1 | 1':1 6:3 |","lead":"bow","answer":"pluck","tempo":1.023,"tr":0,"temper":"martial","attempt":0},
  "张敞": {"family":"hua","motif":"6:1> 5:1 2':0.5 1':0.5 3':1 | 2':1 6:3 |","lead":"reed","answer":"pluck","tempo":1.04,"tr":2,"temper":"martial","attempt":0},
  "王烈": {"family":"hua","motif":"6:1 1':1 3:2 | 2:1 5:3 |","lead":"bow","answer":"pluck","tempo":0.99,"tr":1,"temper":"statesman","attempt":0},
  "管宁": {"family":"hua","motif":"6:1.5 1':0.5 2':1 3':1 | 2':2~ 6:2 |","lead":"flute2","answer":"pluck","tempo":0.95,"tr":-1,"temper":"scholar","attempt":1},
  "邴原": {"family":"hua","motif":"1':1 2':1 5:2 | 6:2 6:2 |","lead":"flute","answer":"pluck","tempo":0.981,"tr":-1,"temper":"statesman","attempt":0},
  "国渊": {"family":"hua","motif":"3:1 5:1 6:1 1':1 | 6:2 1':2 |","lead":"bow","answer":"pluck","tempo":0.995,"tr":-1,"temper":"statesman","attempt":0},
  "凉茂": {"family":"hua","motif":"6:1 1':1 2':2 | 3':1 5:3 |","lead":"flute","answer":"pluck","tempo":0.986,"tr":-1,"temper":"statesman","attempt":0},
  "延优": {"family":"han3","motif":"1:1 6,:0.5 5,:0.5 3:2 | 5:1 1:3~ |","lead":"flute2","answer":"pluck","tempo":0.969,"tr":1,"temper":"scholar","attempt":0},
  "发歧": {"family":"han3","motif":"3:0.75> 5:0.25 3:1 5:2 | 6:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.025,"tr":-1,"temper":"martial","attempt":0},
  "罽须": {"family":"han3","motif":"1:1> 2:1 3:0.5 2:0.5 1:1 | 5:0.5 2:0.5 6,:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.024,"tr":2,"temper":"martial","attempt":0},
  "於畀留": {"family":"han3","motif":"6:1.5 5:0.5 6:1 2':1 | 1':1 5:3~ |","lead":"flute","answer":"pluck","tempo":0.971,"tr":2,"temper":"scholar","attempt":0},
  "左可虑": {"family":"han3","motif":"1:1> 6,:1 5,:0.5 3:0.5 5:1 | 1':1 6:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.043,"tr":0,"temper":"martial","attempt":0},
  "优居": {"family":"han3","motif":"1:0.75> 6,:0.25 3:1 5:2 | 6:1 2':1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.049,"tr":2,"temper":"martial","attempt":0},
  "然人": {"family":"han3","motif":"5:1 2':1 1':1 2':0.5 3':0.5 | 2':2~ 5:2 |","lead":"flute","answer":"pluck","tempo":0.947,"tr":-2,"temper":"scholar","attempt":0},
  "乙巴素": {"family":"han3","motif":"1':1 6:1 2:1 3:1 | 5:1 3:1 5:1 5:1 |","lead":"flute","answer":"pluck","tempo":0.985,"tr":0,"temper":"statesman","attempt":0},
  "晏留": {"family":"han3","motif":"2:1 6:1 1':1 2':1 | 3':1 1':3 |","lead":"pluck","answer":"flute","tempo":1.01,"tr":1,"temper":"statesman","attempt":1},
  "高优娄": {"family":"han3","motif":"1:2 5,:1 1:1 | 2:1 3:1 5:1 1:1 |","lead":"flute","answer":"pluck","tempo":1.014,"tr":-2,"temper":"statesman","attempt":0},
  "尉仇台": {"family":"han3","motif":"1:1 5,:1 1:2 | 6,:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.009,"tr":0,"temper":"statesman","attempt":0},
  "简位居": {"family":"han3","motif":"5:1 2:1 5:1 6:1 | 5:1 5:3 |","lead":"pluck","answer":"flute","tempo":1.015,"tr":-1,"temper":"statesman","attempt":1},
  "肖古王": {"family":"han3","motif":"1:1.5> 3:0.5 5:1 2':1 | 3':1 3':1 1':2 |","lead":"reed","answer":"pluck","tempo":1.035,"tr":2,"temper":"martial","attempt":0},
  "仇首": {"family":"han3","motif":"5,:0.75> 6,:0.25 1:1 2:2 | 5,:1 5,:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.051,"tr":-2,"temper":"martial","attempt":0},
  "真果": {"family":"han3","motif":"5,:0.75> 5,:0.25 5,:1 2:2 | 5,:1 1:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.03,"tr":0,"temper":"martial","attempt":0},
  "古尔": {"family":"han3","motif":"2:1.5 1:0.5 6,:1 1:1 | 6,:2 1:2 |","lead":"bow","answer":"pluck","tempo":1.014,"tr":-1,"temper":"statesman","attempt":0},
  "伐休": {"family":"han3","motif":"3:2~ 2:1 1:1 | 2:2 1:2 |","lead":"flute","answer":"pluck","tempo":0.968,"tr":1,"temper":"scholar","attempt":0},
  "仇道": {"family":"han3","motif":"1:0.75> 6,:0.25 2:1 3:2 | 2:1.5 1:0.5 1:2 |","lead":"brass1","answer":"pluck","tempo":1.046,"tr":-1,"temper":"martial","attempt":0},
  "仇须兮": {"family":"han3","motif":"3:0.75> 2:0.25 5:1 1:2 | 6,:1.5 2:0.5 1':2 |","lead":"bow","answer":"pluck","tempo":1.035,"tr":-1,"temper":"martial","attempt":0},
  "薛支": {"family":"han3","motif":"1:0.75> 5:0.25 2':1 3':2 | 2':1.5 3':0.5 1':2 |","lead":"brass1","answer":"pluck","tempo":1.039,"tr":2,"temper":"martial","attempt":0},
  "奈解": {"family":"han3","motif":"1:1.5 6,:0.5 2:1 3:1 | 1':1 2':1 1':2 |","lead":"bow","answer":"pluck","tempo":0.991,"tr":2,"temper":"statesman","attempt":0},
  "昔于老": {"family":"han3","motif":"1:0.5> 5:0.5 1':1 3:1.5 6:0.5 | 5:1 3:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.047,"tr":1,"temper":"martial","attempt":0},
  "利音": {"family":"han3","motif":"6,:0.5> 1:0.5 5,:1 1:1.5 2:0.5 | 1:1 5:1 6,:2 |","lead":"reed","answer":"pluck","tempo":1.046,"tr":-2,"temper":"martial","attempt":0},
  "助贲": {"family":"han3","motif":"6:2 5:1 3:1 | 2:1 5,:1 5,:1 5:1 |","lead":"bow","answer":"pluck","tempo":0.991,"tr":2,"temper":"statesman","attempt":3},
  "居登": {"family":"han3","motif":"3:1.5 6:0.5 3':1 6:1 | 1':1 1':3 |","lead":"pluck","answer":"flute","tempo":0.999,"tr":1,"temper":"statesman","attempt":0},
  "难升米": {"family":"wa","motif":"4:1 3:0.5 4:0.5 6:2~ | 7:0.5 1':0.5 3':1 1':2 |","lead":"flute","answer":"pluck","tempo":0.941,"tr":1,"temper":"scholar","attempt":0},
  "伊声耆": {"family":"wa","motif":"3':1.5 4:0.5 6:1 7:1 | 1':0.5 3':0.5 1':1 1':2~ |","lead":"flute2","answer":"pluck","tempo":0.941,"tr":-2,"temper":"scholar","attempt":0},
  "都市牛利": {"family":"wa","motif":"4:1.5 3:0.5 4:1 3:1 | 1:0.5 3:0.5 4:1 1':2~ |","lead":"flute2","answer":"pluck","tempo":0.951,"tr":-1,"temper":"scholar","attempt":0},
  "掖邪狗": {"family":"wa","motif":"3':1 1':1 3':1 1':0.5 3':0.5 | 4:0.5 6:0.5 7:1 1':2~ |","lead":"pluck4","answer":"flute","tempo":0.979,"tr":1,"temper":"scholar","attempt":0},
  "载斯乌越": {"family":"wa","motif":"1':1 7:0.5 6:0.5 7:2 | 6:1 1':3~ |","lead":"flute","answer":"pluck","tempo":0.94,"tr":-2,"temper":"scholar","attempt":0},
  "狗古智卑狗": {"family":"wa","motif":"1':1> 7:1 3':0.5 6:0.5 1:1 | 4:1.5 1':0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.06,"tr":-2,"temper":"martial","attempt":0},
  "骞曼": {"family":"steppe","motif":"6:1.5> 5:0.5 1':1 5:1 | 3:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.041,"tr":0,"temper":"martial","attempt":0},
  "步度根": {"family":"steppe","motif":"6,:0.75> 6,:0.25 1:1 3:2 | 6:1.5 3':0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.035,"tr":1,"temper":"martial","attempt":0},
  "扶罗韩": {"family":"steppe","motif":"1:1> 2:1 5,:0.5 1:0.5 5:1 | 1':1 6:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.033,"tr":0,"temper":"martial","attempt":0},
  "轲比能": {"family":"steppe","motif":"5:0.5> 1':0.5 2':1 6:1.5 1':0.5 | 6:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.025,"tr":-2,"temper":"martial","attempt":0},
  "泄归泥": {"family":"steppe","motif":"6,:0.75> 6,:0.25 3:1 6,:2 | 1:1 6,:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.045,"tr":1,"temper":"martial","attempt":0},
  "素利": {"family":"steppe","motif":"3:1> 6,:1 3:0.5 5:0.5 3:1 | 2:0.5 1:0.5 6,:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.057,"tr":0,"temper":"martial","attempt":0},
  "弥加": {"family":"steppe","motif":"3:1> 6:1 3':0.5 2':0.5 3':1 | 2':1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.048,"tr":0,"temper":"martial","attempt":0},
  "阙机": {"family":"steppe","motif":"6,:1> 6,:1 6,:0.5 2:0.5 1:1 | 6,:1 2:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.055,"tr":-2,"temper":"martial","attempt":0},
  "沙末汗": {"family":"steppe","motif":"2':0.5> 1':0.5 2':1 3':1.5 2':0.5 | 6:1 1':1 6:2 |","lead":"reed","answer":"pluck","tempo":1.032,"tr":0,"temper":"martial","attempt":0},
  "成律归": {"family":"steppe","motif":"1:0.5> 6,:0.5 1:1 6,:1.5 3:0.5 | 6,:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.023,"tr":2,"temper":"martial","attempt":0},
  "莫护跋": {"family":"steppe","motif":"5:1> 6:0.5 1':0.5 2':1 3':1 | 2':0.5 1':0.5 2':1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.028,"tr":-2,"temper":"martial","attempt":2},
  "丘力居": {"family":"steppe","motif":"6,:0.5> 2:0.5 5:1 3:1.5 6:0.5 | 1':1.5 3:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.04,"tr":1,"temper":"martial","attempt":1},
  "蹋顿": {"family":"steppe","motif":"5,:0.5> 6,:0.5 1:1 3:1.5 6:0.5 | 5:1 5:3 |","lead":"brass1","answer":"pluck","tempo":1.05,"tr":1,"temper":"martial","attempt":0},
  "苏仆延": {"family":"steppe","motif":"3:0.5> 1':0.5 6:1 3:1.5 5:0.5 | 3:1 5:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.026,"tr":0,"temper":"martial","attempt":0},
  "乌延": {"family":"steppe","motif":"2':0.5> 3':0.5 5:1 3:1.5 5:0.5 | 3:1 2:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.046,"tr":0,"temper":"martial","attempt":0},
  "难楼": {"family":"steppe","motif":"5:1> 1':0.5 3':0.5 2':1 5:1 | 6:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.036,"tr":0,"temper":"martial","attempt":0},
  "楼班": {"family":"steppe","motif":"2':1> 6:1 3':0.5 5:0.5 6:1 | 1':1 3:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.039,"tr":-2,"temper":"martial","attempt":0},
  "寇娄敦": {"family":"steppe","motif":"1:1> 5:0.5 1:0.5 3:1 1':1 | 3':1 1':3 |","lead":"bow","answer":"pluck","tempo":1.026,"tr":0,"temper":"martial","attempt":0},
  "阎柔": {"family":"hua","motif":"1':2 2':1 6:1 | 5:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.001,"tr":-2,"temper":"statesman","attempt":1},
  "普富卢": {"family":"steppe","motif":"3:1> 2:1 6,:0.5 2:0.5 1:1 | 6,:1.5 3:0.5 1:2 |","lead":"brass1","answer":"pluck","tempo":1.03,"tr":0,"temper":"martial","attempt":0},
  "能臣氐": {"family":"steppe","motif":"1':1.5> 2':0.5 6:1 5:1 | 3:1 6,:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.026,"tr":2,"temper":"martial","attempt":0},
  "呼厨泉": {"family":"steppe","motif":"2':1> 3':0.5 6:0.5 1':1 2':1 | 5:1 3:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.047,"tr":1,"temper":"martial","attempt":0},
  "去卑": {"family":"steppe","motif":"6:1.5> 1':0.5 6:1 1':1 | 2':1 5:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.046,"tr":-2,"temper":"martial","attempt":0},
  "刘豹": {"family":"steppe","motif":"2':1.5> 3':0.5 2':1 1':1 | 6:1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.023,"tr":-2,"temper":"martial","attempt":0},
  "拓跋力微": {"family":"steppe","motif":"6:0.75> 3:0.25 2:1 3:2 | 5:1 6:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.047,"tr":-2,"temper":"martial","attempt":0},
  "童格罗伽": {"family":"oasis","motif":"5:1 #4:1 5:2 | 6:1 #4:1 1:1 5:1 |","lead":"flute","answer":"pluck","tempo":0.998,"tr":1,"temper":"statesman","attempt":2},
  "陀阇迦": {"family":"oasis","motif":"2:1 1:1 7,:2 | 6,:1 #4,:1 2:1 1:1 |","lead":"pluck","answer":"flute","tempo":1.012,"tr":-1,"temper":"statesman","attempt":0},
  "贝比耶": {"family":"oasis","motif":"7:1 #4:1 5:2 | #4:1 5:3 |","lead":"pluck","answer":"flute","tempo":0.991,"tr":2,"temper":"statesman","attempt":0},
  "安国": {"family":"oasis","motif":"6,:1> 6,:1 6,:0.5 7,:0.5 2:1 | #4:0.5 5:0.5 #4:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.033,"tr":1,"temper":"martial","attempt":0},
  "和得": {"family":"oasis","motif":"6:1> 2':0.5 #4:0.5 3:1 #4:1 | 5:0.5 2:0.5 5:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.058,"tr":-2,"temper":"martial","attempt":0},
  "阿罗多": {"family":"oasis","motif":"1:1> 5,:0.5 6,:0.5 1:1 6,:1 | #4,:1 3:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.047,"tr":0,"temper":"martial","attempt":0},
  "壹多杂": {"family":"oasis","motif":"7:1 6:1 7:1 1':1 | 3':1 1':1 6:1 6:1 |","lead":"pluck","answer":"flute","tempo":1.012,"tr":2,"temper":"statesman","attempt":0},
  "张恭": {"family":"hua","motif":"1':1.5 6:0.5 3':1 5:1 | 1':1 5:3 |","lead":"pluck","answer":"flute","tempo":1.016,"tr":1,"temper":"statesman","attempt":0},
  "士壹": {"family":"hua","motif":"3:0.5 5:0.5 6:1 1':1 6:1 | 2':1 1':1 2':1 1':1 |","lead":"pluck","answer":"flute","tempo":0.988,"tr":-2,"temper":"statesman","attempt":2,"house":"士燮"},
  "士䵋": {"family":"hua","motif":"3:0.5 5:0.5 6:1 1':1 3:1 | 1':1 2':1 3':1 1':1 |","lead":"flute","answer":"pluck","tempo":1.005,"tr":-2,"temper":"statesman","attempt":0,"house":"士燮"},
  "士武": {"family":"hua","motif":"3:0.5 5:0.5 6:1 1':1 1:1 | 2:1.5 6,:0.5 1:2 |","lead":"brass1","answer":"pluck","tempo":1.051,"tr":0,"temper":"martial","attempt":0,"house":"士燮"},
  "儋萌": {"family":"hua","motif":"1':1> 5:0.5 6:0.5 2':1 3':1 | 1':1 3:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.037,"tr":-1,"temper":"martial","attempt":1},
  "士徽": {"family":"hua","motif":"1:0.75> 2:0.25 5:1 1':2 | 2':0.5 6:0.5 5:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.035,"tr":1,"temper":"martial","attempt":1},
  "士匡": {"family":"hua","motif":"2:1 3:0.5 2:0.5 1:2~ | 6,:2 1:2 |","lead":"flute2","answer":"pluck","tempo":0.975,"tr":-1,"temper":"scholar","attempt":0},
  "程秉": {"family":"hua","motif":"6:1.5 1':0.5 2':1 3':1 | 5:1 1:1 6:2~ |","lead":"flute","answer":"pluck","tempo":0.979,"tr":0,"temper":"scholar","attempt":0},
  "薛综": {"family":"hua","motif":"2':1 3':1 5:1 6:1 | 1':2 6:2 |","lead":"bow","answer":"pluck","tempo":1.013,"tr":2,"temper":"statesman","attempt":0},
  "许靖": {"family":"hua","motif":"2:1 3:1 5:1 6:1 | 5:1 1':3 |","lead":"bow","answer":"pluck","tempo":1.003,"tr":-2,"temper":"statesman","attempt":0},
  "袁徽": {"family":"hua","motif":"5:1.5 6:0.5 1':1 3':1 | 2':2~ 5:2 |","lead":"flute","answer":"pluck","tempo":0.941,"tr":2,"temper":"scholar","attempt":3},
  "番苗": {"family":"hua","motif":"2':0.75> 3':0.25 6:1 3:2 | 1:1.5 6,:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.057,"tr":1,"temper":"martial","attempt":0},
  "李进": {"family":"hua","motif":"1':2 3:1 5:1 | 3:1 6:3 |","lead":"pluck","answer":"flute","tempo":0.994,"tr":0,"temper":"statesman","attempt":0},
  "桓晔": {"family":"hua","motif":"5:2 3:1 2:1 | 1:1 5:3~ |","lead":"flute","answer":"pluck","tempo":0.972,"tr":2,"temper":"scholar","attempt":1},
  "朱符": {"family":"hua","motif":"3:1.5 5:0.5 6:1 5:1 | 6:1 1':1 2':2~ |","lead":"pluck4","answer":"flute","tempo":0.98,"tr":1,"temper":"scholar","attempt":1},
  "史璜": {"family":"hua","motif":"1':1.5 5:0.5 6:1 2':1 | 1':1 6:1 6:2 |","lead":"flute","answer":"pluck","tempo":1.003,"tr":0,"temper":"statesman","attempt":0},
  "刘彦": {"family":"hua","motif":"2:1> 1:1 3:0.5 2:0.5 1:1 | 3:1 2:3 |","lead":"brass1","answer":"pluck","tempo":1.029,"tr":-1,"temper":"martial","attempt":0},
  "虞褒": {"family":"hua","motif":"6,:0.75> 2:0.25 3:1 5:2 | 1:0.5 6,:0.5 3:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.034,"tr":0,"temper":"martial","attempt":2},
  "张津": {"family":"hua","motif":"2':1.5> 5:0.5 6:1 1':1 | 5:0.5 3:0.5 2:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.047,"tr":1,"temper":"martial","attempt":0},
  "区景": {"family":"hua","motif":"1:0.75> 5:0.25 1:1 2:2 | 6:1.5 5:0.5 1:2 |","lead":"reed","answer":"pluck","tempo":1.049,"tr":0,"temper":"martial","attempt":0},
  "吴巨": {"family":"hua","motif":"6,:1.5> 3:0.5 2:1 6,:1 | 2:0.5 5:0.5 1:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.053,"tr":-1,"temper":"martial","attempt":0},
  "赖恭": {"family":"hua","motif":"6:1 1':1 5:1 6:1 | 5:2 5:2 |","lead":"flute","answer":"pluck","tempo":1.003,"tr":0,"temper":"statesman","attempt":0},
  "牟子": {"family":"hua","motif":"2:2~ 3:1 5:1 | 6:0.5 1':0.5 2':1 1':2 |","lead":"pluck4","answer":"flute","tempo":0.945,"tr":2,"temper":"scholar","attempt":1},
  "刘熙": {"family":"hua","motif":"2':1.5 3':0.5 5:1 6:1 | 5:2~ 6:2 |","lead":"flute","answer":"pluck","tempo":0.959,"tr":0,"temper":"scholar","attempt":0},
  "许慈": {"family":"hua","motif":"2':1.5 3':0.5 5:1 1':1 | 3':0.5 2':0.5 3':1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.971,"tr":0,"temper":"scholar","attempt":1},
  "步骘": {"family":"hua","motif":"2':1 5:0.5 3:0.5 5:2~ | 3:0.5 5:0.5 2:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.941,"tr":-1,"temper":"scholar","attempt":1},
  "吕岱": {"family":"hua","motif":"3:1.5 2:0.5 5:1 6:1 | 5:2 1:2 |","lead":"flute","answer":"pluck","tempo":1.003,"tr":-1,"temper":"statesman","attempt":0},
  "混盘况": {"family":"nanhai","motif":"1':1 2':1 1':1 6:0.5 5:0.5 | 6:2~ 5:2 |","lead":"pluck4","answer":"flute","tempo":0.967,"tr":1,"temper":"scholar","attempt":1},
  "盘盘": {"family":"nanhai","motif":"6:2 2:1 5:1 | 2':2 6:2 |","lead":"bow","answer":"pluck","tempo":1.001,"tr":1,"temper":"statesman","attempt":0},
  "范师蔓": {"family":"nanhai","motif":"1:1.5> 5,:0.5 3:1 2:1 | 3:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.022,"tr":-1,"temper":"martial","attempt":0},
  "范金生": {"family":"nanhai","motif":"2':1.5> 6:0.5 2:1 3:1 | 5:1.5 3:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.035,"tr":-2,"temper":"martial","attempt":0},
  "范旃": {"family":"nanhai","motif":"5,:1> 6,:0.5 2:0.5 5,:1 5,:1 | 5,:0.5 5,:0.5 5,:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.035,"tr":-1,"temper":"martial","attempt":1},
  "苏物": {"family":"nanhai","motif":"1':2~ 2':1 3':1 | 5:0.5 3:0.5 2:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.976,"tr":-2,"temper":"scholar","attempt":1},
  "波调": {"family":"indic","motif":"3:1.5 #4:0.5 3:1 5:1 | 3:2 1:2 |","lead":"flute","answer":"pluck","tempo":1.018,"tr":1,"temper":"statesman","attempt":0},
  "迦腻色伽": {"family":"indic","motif":"6:1.5 5:0.5 6:1 5:1 | 1':1 3':1 5:2 |","lead":"pluck","answer":"flute","tempo":0.998,"tr":-1,"temper":"statesman","attempt":0},
  "鲁德拉辛哈": {"family":"indic","motif":"1':1 2':1 3':1 #4:1 | 3:2 6:2 |","lead":"pluck","answer":"flute","tempo":1.019,"tr":0,"temper":"statesman","attempt":1},
  "吉瓦达曼": {"family":"indic","motif":"1:1.5> 6,:0.5 #4,:1 3:1 | 2:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.035,"tr":-1,"temper":"martial","attempt":0},
  "鲁德拉塞纳": {"family":"indic","motif":"6:1 5:1 6:2 | 5:1 6:3 |","lead":"flute","answer":"pluck","tempo":0.989,"tr":-2,"temper":"statesman","attempt":1},
  "奥斯罗埃斯": {"family":"persia","motif":"1:0.75> 6,:0.25 7,:1 1:2 | 7,:1.5 2:0.5 1:2 |","lead":"bow","answer":"pluck","tempo":1.057,"tr":-2,"temper":"martial","attempt":0},
  "瓦加尔什": {"family":"persia","motif":"6:1> 3:1 6:0.5 4:0.5 5:1 | 1':0.5 7:0.5 6:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.023,"tr":2,"temper":"martial","attempt":1},
  "霍斯罗夫": {"family":"persia","motif":"6,:1> 6,:0.5 7,:0.5 6,:1 7,:1 | 1:1 7,:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.021,"tr":-2,"temper":"martial","attempt":0},
  "帕佩克": {"family":"persia","motif":"5:1 6:0.5 2':0.5 3':2~ | 4:1 1:1 5:2 |","lead":"pluck4","answer":"flute","tempo":0.973,"tr":-2,"temper":"scholar","attempt":1},
  "提里": {"family":"persia","motif":"6,:1.5> 6,:0.5 7,:1 2:1 | 1:1.5 2:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.039,"tr":0,"temper":"martial","attempt":0},
  "巴拉什": {"family":"persia","motif":"7:1 1':1 4:2 | 5:1 6:3 |","lead":"pluck","answer":"flute","tempo":0.99,"tr":1,"temper":"statesman","attempt":0},
  "阿尔达班": {"family":"persia","motif":"1':0.75> 2':0.25 4:1 5:2 | 1':1.5 3':0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.022,"tr":-1,"temper":"martial","attempt":0},
  "霍瓦萨克": {"family":"persia","motif":"1:1 2:1 1:1 6,:1 | 7,:2 1:2 |","lead":"flute","answer":"pluck","tempo":1.007,"tr":1,"temper":"statesman","attempt":1},
  "梯里达底": {"family":"persia","motif":"6,:1> 6,:1 7,:0.5 6,:0.5 6,:1 | 6,:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.045,"tr":-2,"temper":"martial","attempt":0},
  "阿尔达希尔": {"family":"persia","motif":"1:1 7,:0.5 6,:0.5 5,:2~ | 6,:1 5,:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.942,"tr":-1,"temper":"scholar","attempt":0},
  "沙普尔": {"family":"persia","motif":"1:0.5> 2:0.5 3:1 6:1.5 7:0.5 | 5:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.021,"tr":-1,"temper":"martial","attempt":0},
  "萨珊": {"family":"persia","motif":"6:1.5 5:0.5 6:1 7:1 | 6:0.5 5:0.5 4:1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.966,"tr":0,"temper":"scholar","attempt":4},
  "阿布萨米亚": {"family":"arabia","motif":"1:1> 2:0.5 3:0.5 7,:1 2:1 | 1:1.5 2:0.5 1:2 |","lead":"reed","answer":"pluck","tempo":1.029,"tr":-2,"temper":"martial","attempt":1},
  "萨纳特鲁克": {"family":"arabia","motif":"7:0.75> 1':0.25 7:1 3':2 | 4:1.5 6:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.04,"tr":-2,"temper":"martial","attempt":0},
  "巴戴桑": {"family":"arabia","motif":"2:1 3:1 4:1 5:0.5 6:0.5 | 5:1 1':3~ |","lead":"flute","answer":"pluck","tempo":0.954,"tr":2,"temper":"scholar","attempt":0},
  "哈莫尼乌斯": {"family":"arabia","motif":"3:1 4:1 1:1 2:0.5 3:0.5 | 2:1 1:3~ |","lead":"pluck4","answer":"flute","tempo":0.949,"tr":-1,"temper":"scholar","attempt":0},
  "列夫": {"family":"persia","motif":"6:1.5 5:0.5 6:1 7:1 | 1':1 2':1 1':1 5:1 |","lead":"pluck","answer":"flute","tempo":0.99,"tr":-1,"temper":"statesman","attempt":0},
  "瓦切": {"family":"persia","motif":"6,:0.5> 6,:0.5 6,:1 1:1.5 2:0.5 | 5:0.5 7:0.5 6:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.057,"tr":0,"temper":"martial","attempt":0},
  "阿勒汗": {"family":"arabia","motif":"2:1 1:0.5 7,:0.5 1:2~ | 7,:2 1:2 |","lead":"flute","answer":"pluck","tempo":0.954,"tr":0,"temper":"scholar","attempt":2},
  "沙伊鲁姆": {"family":"arabia","motif":"3:1.5> 4:0.5 5:1 6:1 | 4:1.5 2:0.5 1:2 |","lead":"bow","answer":"pluck","tempo":1.053,"tr":0,"temper":"martial","attempt":0},
  "塔兰": {"family":"arabia","motif":"7:0.75> 1':0.25 2':1 4:2 | 5:1 3:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.05,"tr":-1,"temper":"martial","attempt":0},
  "伊勒阿兹": {"family":"arabia","motif":"5:1.5> 4:0.5 5:1 7:1 | 4:0.5 3:0.5 2:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.026,"tr":-1,"temper":"martial","attempt":1},
  "贝加特": {"family":"nile","motif":"1:1> 3:1 4:0.5 6:0.5 7:1 | 1':0.5 5:0.5 6:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.034,"tr":0,"temper":"martial","attempt":0},
  "克里安德": {"family":"roman","motif":"7:1.5 1':0.5 2':1 1':1 | 7:2~ 6:2 |","lead":"pluck4","answer":"flute","tempo":0.973,"tr":2,"temper":"scholar","attempt":0},
  "佩蒂纳克斯": {"family":"roman","motif":"4:1 5:1 4:1 5:1 | 6:1 3:1 2:1 2:1 |","lead":"bow","answer":"pluck","tempo":0.968,"tr":1,"temper":"statesman","attempt":1},
  "莱图斯": {"family":"roman","motif":"3:2~ 2:1 1:1 | 7,:1 1:1 2:2 |","lead":"flute2","answer":"pluck","tempo":0.973,"tr":0,"temper":"scholar","attempt":0},
  "埃克莱图斯": {"family":"roman","motif":"6:2~ 5:1 1':1 | 3':1 2':1 6:2 |","lead":"flute2","answer":"pluck","tempo":0.968,"tr":-1,"temper":"scholar","attempt":0},
  "玛琪亚": {"family":"roman","motif":"2:1 3:0.5^ 4:0.5 5:2~ | 6:0.5 5:0.5 2:1 2:2 |","lead":"pluck4","answer":"flute","tempo":0.968,"tr":1,"temper":"scholar","attempt":0},
  "塞维鲁": {"family":"roman","motif":"6:1 1':1 6:1 7:0.5 1':0.5 | 4:0.5 3:0.5 4:1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.944,"tr":2,"temper":"scholar","attempt":0},
  "多姆娜": {"family":"roman","motif":"4:2~ 2:1^ 7,:1 | 6,:0.5 7,:0.5 3:1 2:2 |","lead":"pluck4","answer":"flute","tempo":0.961,"tr":1,"temper":"scholar","attempt":0},
  "尤·莱图斯": {"family":"roman","motif":"6:0.5> 7:0.5 2':1 6:1.5 3:0.5 | 1:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.041,"tr":1,"temper":"martial","attempt":0},
  "尼格尔": {"family":"roman","motif":"6,:1> 7,:1 6,:0.5 6,:0.5 7,:1 | 1:0.5 7,:0.5 6,:1 6:2 |","lead":"bow","answer":"pluck","tempo":0.993,"tr":1,"temper":"martial","attempt":1},
  "阿塞利乌斯": {"family":"roman","motif":"3:1.5 2:0.5 3:1 4:1 | 3:1 4:1 2:2 |","lead":"flute","answer":"pluck","tempo":0.995,"tr":1,"temper":"statesman","attempt":0},
  "阿尔拜努斯": {"family":"roman","motif":"6,:0.5> 7,:0.5 1:1 2:1.5 4:0.5 | 3:1.5 4:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.056,"tr":0,"temper":"martial","attempt":0},
  "尤利安努斯": {"family":"roman","motif":"2:1 5:1 4:1 3:1 | 1:2 2:2 |","lead":"flute","answer":"pluck","tempo":0.959,"tr":2,"temper":"statesman","attempt":0},
  "阿努利努斯": {"family":"roman","motif":"4:1> 7:0.5 6:0.5 5:1 3:1 | 7,:1 2:3 |","lead":"bow","answer":"pluck","tempo":1.04,"tr":-1,"temper":"martial","attempt":0},
  "坎迪杜斯": {"family":"roman","motif":"2:1> 6,:1 1:0.5 3:0.5 2:1 | 1:0.5 6,:0.5 7,:1 2:2 |","lead":"reed","answer":"pluck","tempo":1.037,"tr":1,"temper":"martial","attempt":0},
  "卢普斯": {"family":"roman","motif":"6:1.5 7:0.5 1':1 2':1 | 1':1 6:3 |","lead":"bow","answer":"pluck","tempo":0.998,"tr":2,"temper":"statesman","attempt":0},
  "普登斯": {"family":"roman","motif":"7:1 6:1 5:1 7:1 | 1':1 7:1 1':1 6:1 |","lead":"bow","answer":"pluck","tempo":1.02,"tr":2,"temper":"statesman","attempt":0},
  "马克西穆斯": {"family":"roman","motif":"6:1 7:0.5 1':0.5 2':2~ | 5:2 6:2 |","lead":"flute","answer":"pluck","tempo":0.973,"tr":-1,"temper":"scholar","attempt":0},
  "奇洛": {"family":"roman","motif":"7:1 1':1 7:1 6:1 | 7:1 6:1 6:2 |","lead":"bow","answer":"pluck","tempo":0.996,"tr":-1,"temper":"statesman","attempt":2},
  "卡斯图斯": {"family":"roman","motif":"6:1.5> 2':0.5 1':1 7:1 | 6:0.5 1':0.5 7:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.021,"tr":2,"temper":"martial","attempt":0},
  "提尼乌斯": {"family":"roman","motif":"1':1 2':1 3':1 6:1 | 5:1 6:1 6:2 |","lead":"pluck","answer":"flute","tempo":1.009,"tr":-1,"temper":"statesman","attempt":1},
  "鲁弗斯": {"family":"roman","motif":"6:1 7:1 4:2 | 7:1 1':1 7:1 6:1 |","lead":"pluck","answer":"flute","tempo":1.002,"tr":-1,"temper":"statesman","attempt":0},
  "奥盖卢": {"family":"arabia","motif":"6:0.5> 7:0.5 5:1 2:1.5 1:0.5 | 6,:0.5 7,:0.5 1:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.051,"tr":0,"temper":"martial","attempt":0},
  "卡拉卡拉": {"family":"roman","motif":"1':1.5> 2':0.5 1':1 7:1 | 1':1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.03,"tr":0,"temper":"martial","attempt":0},
  "盖塔": {"family":"roman","motif":"3:2 7,:1 6,:1 | 7,:1 6,:1 1:2 |","lead":"pluck","answer":"flute","tempo":1.014,"tr":1,"temper":"statesman","attempt":1},
  "马克里努斯": {"family":"roman","motif":"6:1 5:1 7:2 | 6:1 3:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.004,"tr":2,"temper":"statesman","attempt":1},
  "普劳提安": {"family":"roman","motif":"6:1 7:0.5 4:0.5 5:2~ | 6:2 6:2 |","lead":"flute","answer":"pluck","tempo":0.956,"tr":0,"temper":"scholar","attempt":0},
  "盖伦": {"family":"roman","motif":"3:2 2:1 1:1 | 6,:1 1:3~ |","lead":"flute2","answer":"pluck","tempo":0.912,"tr":0,"temper":"scholar","attempt":0},
  "帕比尼安": {"family":"roman","motif":"7:1 1':1 6:2 | 7:1 1':1 6:2 |","lead":"pluck","answer":"flute","tempo":1.018,"tr":-1,"temper":"statesman","attempt":0},
  "乌尔比安": {"family":"roman","motif":"3:1 2:1 3:2 | 4:1 5:1 1:2 |","lead":"flute","answer":"pluck","tempo":0.987,"tr":-1,"temper":"statesman","attempt":0},
  "狄奥": {"family":"roman","motif":"2:1.5 3:0.5 4:1 3:1 | 2:2~ 1:2 |","lead":"pluck4","answer":"flute","tempo":0.949,"tr":-2,"temper":"scholar","attempt":0},
  "马克西明": {"family":"roman","motif":"1':0.75> 7:0.25 4:1 7:2 | 1':0.5 7:0.5 6:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.043,"tr":0,"temper":"martial","attempt":0},
  "戈尔迪安": {"family":"roman","motif":"6:1 7:1 6:1 7:1 | 2':1 1':1 5:2 |","lead":"flute","answer":"pluck","tempo":1.019,"tr":-2,"temper":"statesman","attempt":0},
  "德西乌斯": {"family":"roman","motif":"6,:0.5> 6,:0.5 2:1 1:1.5 7,:0.5 | 6,:1 6,:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.038,"tr":1,"temper":"martial","attempt":0},
  "菲利普": {"family":"arabia","motif":"6:1 7:1 4:1 5:0.5 1':0.5 | 5:0.5 4:0.5 3:1 5:2~ |","lead":"flute","answer":"pluck","tempo":0.961,"tr":2,"temper":"scholar","attempt":4},
  "瓦勒良": {"family":"roman","motif":"3:2 7,:1 1:1 | 5,:2 1:2 |","lead":"flute","answer":"pluck","tempo":1.011,"tr":-2,"temper":"statesman","attempt":1},
  "玛伊莎": {"family":"roman","motif":"1:2~ 7,:1^ 3:1 | 4:0.5 5:0.5 4:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.978,"tr":-2,"temper":"scholar","attempt":0},
  "庞培亚努斯": {"family":"roman","motif":"1':1 7:1 4:2 | 1:1 7,:1 6:2 |","lead":"bow","answer":"pluck","tempo":0.981,"tr":-2,"temper":"statesman","attempt":0},
  "纳尔奇苏斯": {"family":"roman","motif":"1':1> 2':1 6:0.5 5:0.5 4:1 | 3:0.5 2:0.5 1:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.056,"tr":-1,"temper":"martial","attempt":0},
  "富尔提乌斯": {"family":"north","motif":"1':0.75> 2':0.25 3':1 4:2 | 1:1 2:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.031,"tr":1,"temper":"martial","attempt":0},
  "伽约博马尔": {"family":"north","motif":"5:1> 4:1 2:0.5 4:0.5 2:1 | 3:1.5 7,:0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.033,"tr":0,"temper":"martial","attempt":0},
  "阿里奥盖斯": {"family":"north","motif":"1:1.5> 3:0.5 4:1 7:1 | 1':1 1':3 |","lead":"bow","answer":"pluck","tempo":1.048,"tr":1,"temper":"martial","attempt":0},
  "赞提库斯": {"family":"steppe","motif":"6,:1> 6,:1 6,:0.5 6,:0.5 3:1 | 5:1 3:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.028,"tr":-1,"temper":"martial","attempt":0},
  "巴纳达斯普": {"family":"steppe","motif":"6,:0.75> 6,:0.25 6,:1 6,:2 | 1:1 2:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.057,"tr":2,"temper":"martial","attempt":0},
  "撒罗玛提斯": {"family":"steppe","motif":"1:1.5> 3:0.5 5:1 3:1 | 2:1.5 1:0.5 1:2 |","lead":"reed","answer":"pluck","tempo":1.032,"tr":0,"temper":"martial","attempt":1},
  "雷斯库波": {"family":"steppe","motif":"5,:1.5> 6,:0.5 2:1 3:1 | 5:1 3:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.051,"tr":-1,"temper":"martial","attempt":0},
  "皮耶波鲁斯": {"family":"north","motif":"6:1.5> 2':0.5 3':1 1':1 | 7:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.02,"tr":0,"temper":"martial","attempt":0},
  "老盖塔": {"family":"roman","motif":"6:1 7:1 6:1 2':1 | 6:2 6:2 |","lead":"pluck","answer":"flute","tempo":0.994,"tr":1,"temper":"statesman","attempt":0},
  "阿塔卢斯": {"family":"roman","motif":"4:2~ 3:1 4:1 | 5:0.5 4:0.5 3:1 2:2 |","lead":"flute","answer":"pluck","tempo":0.977,"tr":-2,"temper":"scholar","attempt":0},
  "提·戈尔迪": {"family":"roman","motif":"6:0.75> 1':0.25 2':1 4:2 | 7:1 6:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.032,"tr":1,"temper":"martial","attempt":0},
  "拉尔基安": {"family":"roman","motif":"1':1 4:1 5:1 7:1 | 5:1 6:3 |","lead":"flute","answer":"pluck","tempo":1.019,"tr":2,"temper":"statesman","attempt":1},
  "特伦提安": {"family":"roman","motif":"1':2 4:1 7:1 | 6:1 2':1 6:2 |","lead":"flute","answer":"pluck","tempo":1.015,"tr":2,"temper":"statesman","attempt":0},
  "巴西安": {"family":"arabia","motif":"7:1 1':1 5:1 4:0.5 3:0.5 | 2:2~ 6:2 |","lead":"flute2","answer":"pluck","tempo":0.958,"tr":0,"temper":"scholar","attempt":0},
  "格拉图斯": {"family":"roman","motif":"2:1.5> 4:0.5 5:1 3:1 | 5:0.5 1':0.5 2':1 2':2 |","lead":"bow","answer":"pluck","tempo":1.04,"tr":0,"temper":"martial","attempt":1},
  "苏尔皮基安": {"family":"roman","motif":"5:1 6:1 4:1 5:1 | 7:2 5:2 |","lead":"pluck","answer":"flute","tempo":1.017,"tr":2,"temper":"statesman","attempt":1},
  "尤维纳利斯": {"family":"roman","motif":"1:1.5 7,:0.5 1:1 2:1 | 3:1 1:3~ |","lead":"pluck4","answer":"flute","tempo":0.943,"tr":0,"temper":"scholar","attempt":1},
  "维图里乌斯": {"family":"roman","motif":"1:1.5 7,:0.5 1:1 2:1 | 5:1 4:1 3:1 1:1 |","lead":"pluck","answer":"flute","tempo":0.985,"tr":2,"temper":"statesman","attempt":0},
  "拉特兰": {"family":"roman","motif":"3:0.75> 6:0.25 4:1 5:2 | 4:0.5 3:0.5 2:1 1':2 |","lead":"reed","answer":"pluck","tempo":1.029,"tr":-2,"temper":"martial","attempt":0},
  "普里斯克": {"family":"roman","motif":"5:1 6:1 5:1 6:0.5 5:0.5 | 4:2~ 5:2 |","lead":"flute2","answer":"pluck","tempo":0.974,"tr":2,"temper":"scholar","attempt":1},
  "努梅里安": {"family":"roman","motif":"7:1.5 1':0.5 7:1 1':1 | 4:1 3:1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.965,"tr":1,"temper":"scholar","attempt":1},
  "布拉": {"family":"roman","motif":"2:1 1:1 3:1 5:0.5 2:0.5 | 3:1 5:1 1:2~ |","lead":"pluck4","answer":"flute","tempo":0.959,"tr":1,"temper":"scholar","attempt":1},
  "保罗": {"family":"roman","motif":"3:1 4:1 5:1 6:0.5 7:0.5 | 6:0.5 1':0.5 7:1 1':2~ |","lead":"flute2","answer":"pluck","tempo":0.942,"tr":-2,"temper":"scholar","attempt":1},
  "阿维图斯": {"family":"roman","motif":"6:1.5 5:0.5 7:1 1':1 | 7:1 5:3 |","lead":"flute","answer":"pluck","tempo":0.991,"tr":0,"temper":"statesman","attempt":0},
  "索埃米亚斯": {"family":"roman","motif":"7:2~ 1':1^ 7:1 | 1':1 2':1 6:2 |","lead":"flute2","answer":"pluck","tempo":0.97,"tr":1,"temper":"scholar","attempt":0},
  "马梅亚": {"family":"roman","motif":"3:1 4:0.5^ 3:0.5 4:2~ | 6:1 5:1 1':2 |","lead":"flute2","answer":"pluck","tempo":0.959,"tr":-1,"temper":"scholar","attempt":0},
  "瓦里乌斯": {"family":"roman","motif":"1:1.5 7,:0.5 6,:1 1:1 | 7,:1 1:3 |","lead":"pluck","answer":"flute","tempo":1.019,"tr":-1,"temper":"statesman","attempt":0},
  "普皮恩努斯": {"family":"roman","motif":"1':1 3':1 4:2 | 5:1 6:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.018,"tr":2,"temper":"statesman","attempt":3},
  "巴尔比努斯": {"family":"roman","motif":"7:1.5 6:0.5 5:1 1':1 | 2':1 3':1 5:2 |","lead":"pluck","answer":"flute","tempo":1.003,"tr":-2,"temper":"statesman","attempt":2},
  "提梅西修": {"family":"roman","motif":"1':2 7:1 1':1 | 7:1 6:3~ |","lead":"pluck4","answer":"flute","tempo":0.962,"tr":0,"temper":"scholar","attempt":0},
  "阿德文图斯": {"family":"roman","motif":"1:0.75> 2:0.25 5:1 1':2 | 6:1 7:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.022,"tr":0,"temper":"martial","attempt":0},
  "塞内西奥": {"family":"roman","motif":"6:1 3:1 2:2 | 1:2 6:2 |","lead":"pluck","answer":"flute","tempo":0.995,"tr":0,"temper":"statesman","attempt":0},
  "阿尼修斯": {"family":"roman","motif":"6:1.5 2':0.5 3':1 2':1 | 1':1 3':1 2':1 5:1 |","lead":"bow","answer":"pluck","tempo":0.98,"tr":-2,"temper":"statesman","attempt":0},
  "马克西米安": {"family":"roman","motif":"1':1> 3':1 5:0.5 6:0.5 3:1 | 1:1 3:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.049,"tr":2,"temper":"martial","attempt":0},
  "科马宗": {"family":"roman","motif":"1':1 2':1 1':1 3':0.5 7:0.5 | 1':2~ 6:2 |","lead":"flute2","answer":"pluck","tempo":0.956,"tr":1,"temper":"scholar","attempt":1},
  "爱任纽": {"family":"roman","motif":"6:1 5:0.5 6:0.5 5:2~ | 6:0.5 7:0.5 6:1 5:2 |","lead":"flute2","answer":"pluck","tempo":0.935,"tr":2,"temper":"scholar","attempt":0},
  "德尔图良": {"family":"roman","motif":"7:1 6:1 5:1 4:0.5 3:0.5 | 2:1 1:1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.941,"tr":0,"temper":"scholar","attempt":1},
  "革利免": {"family":"roman","motif":"1:1 2:0.5 1:0.5 3:2~ | 4:0.5 3:0.5 4:1 1:2 |","lead":"flute2","answer":"pluck","tempo":0.949,"tr":1,"temper":"scholar","attempt":0},
  "奥利金": {"family":"roman","motif":"6:1 7:1 1':1 7:0.5 1':0.5 | 7:0.5 1':0.5 7:1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.946,"tr":-2,"temper":"scholar","attempt":1},
  "犹大亲王": {"family":"arabia","motif":"5:1.5 6:0.5 7:1 1':1 | 7:2~ 5:2 |","lead":"pluck4","answer":"flute","tempo":0.95,"tr":-1,"temper":"scholar","attempt":1},
  "卡纳尔塔": {"family":"arabia","motif":"5,:1> 7,:1 6,:0.5 5,:0.5 5,:1 | 7,:1 5:3 |","lead":"reed","answer":"pluck","tempo":1.055,"tr":2,"temper":"martial","attempt":0},
  "乌克梅特": {"family":"arabia","motif":"1':1> 4:1 7:0.5 1':0.5 7:1 | 4:1 6:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.035,"tr":1,"temper":"martial","attempt":0},
  "劳斯": {"family":"north","motif":"6:0.75> 2':0.25 1':1 6:2 | 2':1.5 7:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.037,"tr":1,"temper":"martial","attempt":1},
  "拉普图斯": {"family":"north","motif":"1:1.5> 2:0.5 1:1 4:1 | 3:1 4:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.043,"tr":1,"temper":"martial","attempt":0},
  "阿尔特": {"family":"north","motif":"5,:1> 5,:1 1:0.5 2:0.5 7,:1 | 2:0.5 7,:0.5 1:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.037,"tr":1,"temper":"martial","attempt":0},
  "欧甘": {"family":"north","motif":"1:0.5> 5,:0.5 6,:1 7,:1.5 1:0.5 | 2:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.029,"tr":-2,"temper":"martial","attempt":0},
  "麦克康": {"family":"north","motif":"7:1.5> 6:0.5 7:1 3':1 | 5:1.5 4:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.052,"tr":0,"temper":"martial","attempt":0},
  "科马克": {"family":"north","motif":"7:1 6:0.5 7:0.5 3':2~ | 4:0.5 1:0.5 2:1 5:2 |","lead":"flute2","answer":"pluck","tempo":0.972,"tr":-1,"temper":"scholar","attempt":0},
  "芬恩": {"family":"north","motif":"1:1.5> 2:0.5 1:1 4:1 | 3:0.5 1:0.5 5,:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.047,"tr":2,"temper":"martial","attempt":0},
  "纳尔塞": {"family":"persia","motif":"6,:0.5> 6,:0.5 7,:1 2:1.5 5:0.5 | 2:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.027,"tr":0,"temper":"martial","attempt":0},
  "奥罗德斯": {"family":"persia","motif":"1':0.75> 2':0.25 3':1 5:2 | 1':1.5 2':0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.046,"tr":2,"temper":"martial","attempt":0},
  "阿坦贝洛斯": {"family":"arabia","motif":"7:1.5 6:0.5 5:1 4:1 | 1:2 5:2 |","lead":"pluck","answer":"flute","tempo":0.987,"tr":1,"temper":"statesman","attempt":0},
  "马加": {"family":"arabia","motif":"5,:0.5> 6,:0.5 7,:1 6,:1.5 5,:0.5 | 6,:1 5:3 |","lead":"brass1","answer":"pluck","tempo":1.032,"tr":2,"temper":"martial","attempt":0},
  "帕辛": {"family":"persia","motif":"1':1> 4:0.5 5:0.5 7:1 6:1 | 3:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.043,"tr":-1,"temper":"martial","attempt":0},
  "马努切赫尔": {"family":"persia","motif":"5:1> 6:1 1':0.5 7:0.5 1':1 | 2':1 5:3 |","lead":"reed","answer":"pluck","tempo":1.043,"tr":2,"temper":"martial","attempt":1},
  "达拉": {"family":"persia","motif":"7:0.75> 1':0.25 7:1 1':2 | 2':0.5 1':0.5 2':1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.055,"tr":2,"temper":"martial","attempt":0},
  "罗达格": {"family":"persia","motif":"1':2~ 2':1^ 3':1 | 7:0.5 6:0.5 7:1 6:2 |","lead":"flute2","answer":"pluck","tempo":0.96,"tr":-2,"temper":"scholar","attempt":1},
  "拉比阿": {"family":"arabia","motif":"5:0.5> 6:0.5 7:1 4:1.5 1:0.5 | 3:1 5:3 |","lead":"reed","answer":"pluck","tempo":1.026,"tr":-1,"temper":"martial","attempt":0},
  "耶斯博赫": {"family":"nile","motif":"1:1 7,:1 6,:1 5,:1 | 4,:1 3:1 1:2 |","lead":"flute","answer":"pluck","tempo":1.014,"tr":0,"temper":"statesman","attempt":0},
  "阿曼哈利卡": {"family":"nile","motif":"5:2 2:1^ 3:1 | 4:1 5:3~ |","lead":"flute","answer":"pluck","tempo":0.963,"tr":1,"temper":"scholar","attempt":0},
  "马洛顿": {"family":"nile","motif":"6:1 2':1 5:1 6:1 | 4:1 3:1 5:2 |","lead":"bow","answer":"pluck","tempo":0.992,"tr":1,"temper":"statesman","attempt":2},
  "米赫拉克": {"family":"persia","motif":"1:1> 2:0.5 3:0.5 4:1 1:1 | 6,:1.5 1:0.5 1:2 |","lead":"brass1","answer":"pluck","tempo":1.055,"tr":2,"temper":"martial","attempt":0},
  "沙德沙普尔": {"family":"persia","motif":"6,:1> 6,:1 2:0.5 3:0.5 2:1 | 1:0.5 7,:0.5 1:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.028,"tr":-2,"temper":"martial","attempt":0},
  "瓦拉赫什": {"family":"persia","motif":"1:1> 7,:1 1:0.5 2:0.5 3:1 | 6:1 3:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.044,"tr":2,"temper":"martial","attempt":0},
  "达德温达德": {"family":"persia","motif":"5:2 6:1 2':1 | 1':1 2':1 3':1 5:1 |","lead":"flute","answer":"pluck","tempo":1.005,"tr":1,"temper":"statesman","attempt":1},
  "阿巴尔萨姆": {"family":"persia","motif":"6:1 5:1 1':1 7:1 | 4:2 5:2 |","lead":"bow","answer":"pluck","tempo":0.982,"tr":1,"temper":"statesman","attempt":0},
  "坦萨尔": {"family":"persia","motif":"7:1 6:1 5:1 4:0.5 5:0.5 | 4:2~ 5:2 |","lead":"pluck4","answer":"flute","tempo":0.979,"tr":0,"temper":"scholar","attempt":0},
  "法恩萨珊": {"family":"persia","motif":"6,:1> 6,:0.5 6,:0.5 7,:1 1:1 | 7,:0.5 6,:0.5 7,:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.027,"tr":-2,"temper":"martial","attempt":0},
  "巴库尔": {"family":"persia","motif":"1:1.5> 2:0.5 3:1 5:1 | 6:0.5 7:0.5 3':1 1':2 |","lead":"bow","answer":"pluck","tempo":1.024,"tr":1,"temper":"martial","attempt":0},
  "小阿布加尔": {"family":"arabia","motif":"5,:0.5> 6,:0.5 7,:1 3:1.5 4:0.5 | 6:0.5 3:0.5 1:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.02,"tr":0,"temper":"martial","attempt":0},
  "帕鲁特": {"family":"arabia","motif":"1:1 2:0.5 6,:0.5 7,:2 | 4,:1 1:3~ |","lead":"flute2","answer":"pluck","tempo":0.956,"tr":1,"temper":"scholar","attempt":1},
  "伊勒沙拉": {"family":"arabia","motif":"7:1> 2':1 4:0.5 5:0.5 6:1 | 7:1.5 4:0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.026,"tr":-2,"temper":"martial","attempt":0},
  "亚兹勒": {"family":"arabia","motif":"7:1.5> 4:0.5 7:1 6:1 | 2':1 5:3 |","lead":"reed","answer":"pluck","tempo":1.059,"tr":1,"temper":"martial","attempt":0},
  "沙米尔": {"family":"arabia","motif":"1':2~ 2':1 6:1 | 2':0.5 7:0.5 6:1 6:2 |","lead":"pluck4","answer":"flute","tempo":0.967,"tr":1,"temper":"scholar","attempt":1},
  "阿兹巴": {"family":"nile","motif":"6,:1> 7,:1 1:0.5 7,:0.5 1:1 | 4:1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.043,"tr":1,"temper":"martial","attempt":1},
  "加尔马特": {"family":"nile","motif":"6,:0.5> 6,:0.5 7,:1 6,:1.5 2:0.5 | 1:0.5 6,:0.5 1:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.036,"tr":-2,"temper":"martial","attempt":0},
  "塔基达马尼": {"family":"nile","motif":"5:1.5> 6:0.5 5:1 3:1 | 7,:1.5 6,:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.021,"tr":-2,"temper":"martial","attempt":0},
  "马沙达赫尔": {"family":"nile","motif":"3:0.5> 5:0.5 6:1 3:1.5 2:0.5 | 5:0.5 4:0.5 3:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.031,"tr":0,"temper":"martial","attempt":0},
  "瓦加马雷加": {"family":"indic","motif":"3:1 7,:1 6,:2 | 7,:1 2:1 #4:1 1:1 |","lead":"flute","answer":"pluck","tempo":1.016,"tr":1,"temper":"statesman","attempt":0},
  "婆湿色伽": {"family":"indic","motif":"6,:0.75> 6,:0.25 7,:1 1:2 | 2:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.04,"tr":2,"temper":"martial","attempt":0},
  "童受": {"family":"indic","motif":"6:2~ 7:1 3':1 | #4:0.5 3:0.5 #4:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.968,"tr":-1,"temper":"scholar","attempt":0},
  "萨蒂亚达曼": {"family":"indic","motif":"3:0.5> 5:0.5 6:1 7:1.5 6:0.5 | 7:1 #4:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.03,"tr":-1,"temper":"martial","attempt":0},
  "鲁德拉布提": {"family":"indic","motif":"3:1.5> 2:0.5 6,:1 5,:1 | #4,:0.5 3:0.5 5:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.057,"tr":1,"temper":"martial","attempt":1},
  "桑伽达曼": {"family":"indic","motif":"3:0.5> 2:0.5 1:1 7,:1.5 2:0.5 | 3:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.043,"tr":-1,"temper":"martial","attempt":0},
  "达摩塞纳": {"family":"indic","motif":"1:1.5> 3:0.5 #4:1 7:1 | 1':1.5 6:0.5 1':2 |","lead":"reed","answer":"pluck","tempo":1.047,"tr":0,"temper":"martial","attempt":0},
  "跋婆瞿波": {"family":"indic","motif":"5:0.5> 6:0.5 2':1 3':1.5 #4:0.5 | 5:1 1':1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.044,"tr":-1,"temper":"martial","attempt":0},
  "婆薮": {"family":"indic","motif":"1:1.5 7,:0.5^ 6,:1 5,:1 | 6,:2 1:2 |","lead":"pluck","answer":"flute","tempo":0.981,"tr":-2,"temper":"statesman","attempt":0},
  "毗阇耶": {"family":"indic","motif":"1:0.75> 7,:0.25 6,:1 5,:2 | 3:0.5 6:0.5 2':1 1':2 |","lead":"reed","answer":"pluck","tempo":1.022,"tr":0,"temper":"martial","attempt":0},
  "旃陀室利": {"family":"indic","motif":"6:1 5:1 6:1 5:1 | 7:1 6:1 6:2 |","lead":"flute","answer":"pluck","tempo":1.013,"tr":-1,"temper":"statesman","attempt":0},
  "普卢马维": {"family":"indic","motif":"5,:1> 6,:0.5 5,:0.5 5,:1 5,:1 | 6,:0.5 7,:0.5 1:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.029,"tr":-1,"temper":"martial","attempt":0},
  "沙迦塞纳": {"family":"indic","motif":"3:1.5> #4:0.5 3:1 #4:1 | 2:1.5 6,:0.5 1:2 |","lead":"reed","answer":"pluck","tempo":1.049,"tr":-1,"temper":"martial","attempt":0},
  "龙树": {"family":"indic","motif":"1:2~ 2:1 1:1 | #4:1 3:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.943,"tr":2,"temper":"scholar","attempt":0},
  "昌塔穆拉": {"family":"indic","motif":"5:0.5> 2:0.5 1:1 2:1.5 3:0.5 | #4:1.5 5:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.056,"tr":0,"temper":"martial","attempt":1},
  "昌提室利": {"family":"indic","motif":"6:1 5:1^ 6:2 | 7:1 1':1 5:2 |","lead":"flute","answer":"pluck","tempo":1.002,"tr":0,"temper":"statesman","attempt":0},
  "通代曼": {"family":"indic","motif":"5:1> 6:1 7:0.5 #4:0.5 5:1 | 6:1 #4:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.024,"tr":1,"temper":"martial","attempt":0},
  "卡南纳尔": {"family":"indic","motif":"7:1 3':0.5 2':0.5 1':2 | 7:1 5:3~ |","lead":"flute","answer":"pluck","tempo":0.968,"tr":0,"temper":"scholar","attempt":2},
  "内敦切利扬": {"family":"indic","motif":"5:1> 6:0.5 3:0.5 5:1 2:1 | 5:1 6:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.036,"tr":-1,"temper":"martial","attempt":0},
  "曼古迪": {"family":"indic","motif":"6:1 5:0.5 #4:0.5 6:2~ | 5:1 6:1 5:2 |","lead":"flute2","answer":"pluck","tempo":0.98,"tr":2,"temper":"scholar","attempt":2},
  "纳基拉尔": {"family":"indic","motif":"7:1 3':0.5 6:0.5 7:2~ | 3':1 2':1 5:2 |","lead":"flute","answer":"pluck","tempo":0.94,"tr":-2,"temper":"scholar","attempt":1},
  "森古图万": {"family":"indic","motif":"5:1.5> #4:0.5 1:1 7,:1 | 1:1 5:3 |","lead":"reed","answer":"pluck","tempo":1.049,"tr":2,"temper":"martial","attempt":0},
  "曼塔兰": {"family":"indic","motif":"1:0.5> 2:0.5 #4:1 6:1.5 1':0.5 | 2':1 1':3 |","lead":"brass1","answer":"pluck","tempo":1.058,"tr":0,"temper":"martial","attempt":0},
  "伊兰戈": {"family":"indic","motif":"3:1 2:1 3:1 1:0.5 2:0.5 | 1:1 2:1 1:2~ |","lead":"pluck4","answer":"flute","tempo":0.972,"tr":-1,"temper":"scholar","attempt":0},
  "室利那伽": {"family":"indic","motif":"1:0.75> 7,:0.25 6,:1 7,:2 | #4,:1 2:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.034,"tr":-1,"temper":"martial","attempt":0},
  "执法帝须": {"family":"indic","motif":"2:1 3:1 #4:1 7:1 | 1':1 3':1 2':1 1':1 |","lead":"bow","answer":"pluck","tempo":1.005,"tr":1,"temper":"statesman","attempt":0},
  "无畏那伽": {"family":"indic","motif":"7:1> #4:1 6:0.5 #4:0.5 7:1 | 6:1 5:3 |","lead":"reed","answer":"pluck","tempo":1.025,"tr":-1,"temper":"martial","attempt":0},
  "迦毗罗": {"family":"indic","motif":"1:1 7,:1 3:1 7,:1 | 6,:2 1:2 |","lead":"pluck","answer":"flute","tempo":1.012,"tr":-2,"temper":"statesman","attempt":1},
  "提婆": {"family":"indic","motif":"7:2~ 1':1 7:1 | 6:0.5 5:0.5 6:1 6:2 |","lead":"flute2","answer":"pluck","tempo":0.968,"tr":0,"temper":"scholar","attempt":1},
  "米拉塔赫马": {"family":"persia","motif":"1':0.75> 2':0.25 3':1 5:2 | 4:1.5 1:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.026,"tr":-1,"temper":"martial","attempt":1},
  "科扎纳": {"family":"persia","motif":"6:1> 3:1 4:0.5 7:0.5 6:1 | 4:1 3:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.02,"tr":-1,"temper":"martial","attempt":0},
  "于氏": {"family":"han3","motif":"3:2~ 6,:1^ 1:1 | 2:0.5 3:0.5 2:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.947,"tr":-2,"temper":"scholar","attempt":5},
  "明临於漱": {"family":"han3","motif":"2:1 6:1 1':1 6:1 | 3:1 2:1 1:1 1:1 |","lead":"flute","answer":"pluck","tempo":1.006,"tr":1,"temper":"statesman","attempt":3},
  "密友": {"family":"han3","motif":"1:0.75> 2:0.25 6:1 2':2 | 1':1.5 2':0.5 1':2 |","lead":"bow","answer":"pluck","tempo":1.058,"tr":1,"temper":"martial","attempt":0},
  "纽由": {"family":"han3","motif":"1':1> 5:0.5 6:0.5 1':1 2':1 | 1':1 5:3 |","lead":"reed","answer":"pluck","tempo":1.027,"tr":1,"temper":"martial","attempt":0},
  "刘屋句": {"family":"han3","motif":"5,:1.5> 6,:0.5 3:1 5:1 | 6:1 1':1 5:2 |","lead":"reed","answer":"pluck","tempo":1.053,"tr":-1,"temper":"martial","attempt":0},
  "驳位居": {"family":"han3","motif":"1':0.75> 2':0.25 6:1 5:2 | 6:0.5 1':0.5 3:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.032,"tr":1,"temper":"martial","attempt":2},
  "位居": {"family":"han3","motif":"1':1 6:1 3:1 2:1 | 1:1 6,:1 5,:1 5:1 |","lead":"flute","answer":"pluck","tempo":1.01,"tr":-2,"temper":"statesman","attempt":0},
  "沾解": {"family":"han3","motif":"1:1 5:1 6:1 1':1 | 3':1 3':1 1':2 |","lead":"flute","answer":"pluck","tempo":0.995,"tr":2,"temper":"statesman","attempt":0},
  "味邹": {"family":"han3","motif":"3:1.5 6,:0.5 3:1 5:1 | 2':2 1':2 |","lead":"bow","answer":"pluck","tempo":1.016,"tr":-1,"temper":"statesman","attempt":0},
  "忠萱": {"family":"han3","motif":"1':1.5> 3':0.5 2':1 3':1 | 1':1 5:3 |","lead":"brass1","answer":"pluck","tempo":1.037,"tr":0,"temper":"martial","attempt":0},
  "连珍": {"family":"han3","motif":"6,:1> 5,:0.5 6,:0.5 1:1 5,:1 | 2:1.5 3:0.5 6,:2 |","lead":"bow","answer":"pluck","tempo":1.038,"tr":-1,"temper":"martial","attempt":0},
  "真忠": {"family":"han3","motif":"6,:1> 1:0.5 3:0.5 1':1 2':1 | 2':0.5 1':0.5 6:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.048,"tr":-2,"temper":"martial","attempt":0},
  "真勿": {"family":"han3","motif":"5:1> 6:0.5 1':0.5 3:1 1':1 | 3':1.5 1':0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.04,"tr":-2,"temper":"martial","attempt":0},
  "麻品": {"family":"han3","motif":"6:1 1':1 6:2 | 1':1 6:1 5:2 |","lead":"bow","answer":"pluck","tempo":1,"tr":-1,"temper":"statesman","attempt":2},
  "神功皇后": {"family":"wa","motif":"4:1.5> 6:0.5 7:1 3:1 | 4:1 3:1 1':2 |","lead":"reed","answer":"pluck","tempo":1.046,"tr":2,"temper":"martial","attempt":0},
  "仲哀天皇": {"family":"wa","motif":"4,:0.75> 6,:0.25 7,:1 1:2 | 7,:1 4:3 |","lead":"bow","answer":"pluck","tempo":1.044,"tr":2,"temper":"martial","attempt":0},
  "武内宿祢": {"family":"wa","motif":"6:1 4:0.5 6:0.5 7:2~ | 6:0.5 7:0.5 6:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.953,"tr":0,"temper":"scholar","attempt":0},
  "忍熊王": {"family":"wa","motif":"4:1> 1':1 3':0.5 7:0.5 4:1 | 3:1 1:1 4:2 |","lead":"bow","answer":"pluck","tempo":1.035,"tr":-2,"temper":"martial","attempt":0},
  "田油津媛": {"family":"wa","motif":"4:1> 1:1 7,:0.5 1:0.5 3:1 | 7,:0.5 4,:0.5 4,:1 4:2 |","lead":"bow","answer":"pluck","tempo":1.057,"tr":-1,"temper":"martial","attempt":0},
  "琐奴": {"family":"steppe","motif":"1':1> 6:0.5 2:0.5 1:1 3:1 | 6:1.5 3':0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.022,"tr":1,"temper":"martial","attempt":0},
  "郁筑鞬": {"family":"steppe","motif":"5:0.75> 3:0.25 2:1 5:2 | 3:1 5:3 |","lead":"reed","answer":"pluck","tempo":1.029,"tr":-1,"temper":"martial","attempt":0},
  "蒲头": {"family":"steppe","motif":"5,:1> 2:0.5 1:0.5 6,:1 5,:1 | 5,:1 5,:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.036,"tr":-2,"temper":"martial","attempt":0},
  "修武卢": {"family":"steppe","motif":"1:1.5> 2:0.5 3:1 5:1 | 3:1 2:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.047,"tr":0,"temper":"martial","attempt":0},
  "骨进": {"family":"steppe","motif":"5,:1> 5,:0.5 5,:0.5 5,:1 1:1 | 6,:1 5:3 |","lead":"brass1","answer":"pluck","tempo":1.052,"tr":0,"temper":"martial","attempt":0},
  "护留": {"family":"steppe","motif":"1:1> 5:0.5 2':0.5 3':1 2':1 | 1':1 1':3 |","lead":"reed","answer":"pluck","tempo":1.025,"tr":-2,"temper":"martial","attempt":0},
  "阿罗槃": {"family":"steppe","motif":"6:1> 5:0.5 1':0.5 6:1 1':1 | 6:1.5 2:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.059,"tr":2,"temper":"martial","attempt":0},
  "诘汾": {"family":"steppe","motif":"6:0.5> 5:0.5 3:1 1':1.5 3':0.5 | 2':1 6:3 |","lead":"bow","answer":"pluck","tempo":1.028,"tr":-1,"temper":"martial","attempt":0},
  "窦宾": {"family":"steppe","motif":"6,:0.5> 6,:0.5 1:1 6,:1.5 6,:0.5 | 1:1.5 6,:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.059,"tr":-2,"temper":"martial","attempt":1},
  "蔡琰": {"family":"hua","motif":"1':1 5:1^ 6:1 5:0.5 3:0.5 | 2:0.5 3:0.5 2:1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.951,"tr":1,"temper":"scholar","attempt":8},
  "仓慈": {"family":"hua","motif":"5:1 6:1 1':1 3':1 | 5:2 5:2 |","lead":"flute","answer":"pluck","tempo":1.009,"tr":2,"temper":"statesman","attempt":1},
  "张就": {"family":"hua","motif":"3:1 5:1 2':2 | 1':2 1':2 |","lead":"pluck","answer":"flute","tempo":0.998,"tr":1,"temper":"statesman","attempt":4},
  "钱博": {"family":"hua","motif":"3:1> 2:1 5:0.5 1:0.5 6,:1 | 1:0.5 3:0.5 2:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.03,"tr":-1,"temper":"martial","attempt":0},
  "戴良": {"family":"hua","motif":"2:1 6:1 5:1 3:1 | 6,:1 1:3 |","lead":"flute","answer":"pluck","tempo":0.989,"tr":1,"temper":"statesman","attempt":0},
  "陈时": {"family":"hua","motif":"6:2 5:1 6:1 | 1':2 6:2 |","lead":"flute","answer":"pluck","tempo":0.998,"tr":-2,"temper":"statesman","attempt":0},
  "陆凯": {"family":"hua","motif":"6:1 1':1 5:2 | 2':1 3':1 5:2 |","lead":"pluck","answer":"flute","tempo":1,"tr":-2,"temper":"statesman","attempt":0},
  "帕皮里乌斯": {"family":"roman","motif":"7:1 5:1 6:2 | 1':1 2':1 6:2 |","lead":"bow","answer":"pluck","tempo":1.015,"tr":0,"temper":"statesman","attempt":0},
  "法尔科": {"family":"roman","motif":"6:1.5 5:0.5 6:1 3:1 | 2:1 1:1 7,:1 6:1 |","lead":"pluck","answer":"flute","tempo":0.995,"tr":2,"temper":"statesman","attempt":0},
  "卡斯蒂努斯": {"family":"roman","motif":"2:1.5> 6,:0.5 7,:1 1:1 | 7,:0.5 1:0.5 4:1 2:2 |","lead":"brass1","answer":"pluck","tempo":1.036,"tr":2,"temper":"martial","attempt":0},
  "马塞卢斯": {"family":"roman","motif":"1':0.75> 3':0.25 1':1 5:2 | 4:0.5 3:0.5 1:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.032,"tr":-2,"temper":"martial","attempt":0},
  "萨图尼努斯": {"family":"roman","motif":"1':2 6:1 7:1 | 1':1 2':1 1':1 6:1 |","lead":"bow","answer":"pluck","tempo":1.002,"tr":0,"temper":"statesman","attempt":0},
  "克劳迪安": {"family":"roman","motif":"2:1> 5:0.5 6:0.5 7:1 6:1 | 3:1 2:3 |","lead":"brass1","answer":"pluck","tempo":1.043,"tr":2,"temper":"martial","attempt":0},
  "安提帕特": {"family":"roman","motif":"2:1 1:0.5 2:0.5 3:2~ | 4:0.5 7:0.5 1':1 1':2 |","lead":"pluck4","answer":"flute","tempo":0.941,"tr":-1,"temper":"scholar","attempt":1},
  "斐洛斯特拉": {"family":"roman","motif":"7:1 6:1 7:1 6:0.5 2':0.5 | 3':2~ 6:2 |","lead":"flute","answer":"pluck","tempo":0.962,"tr":2,"temper":"scholar","attempt":0},
  "赫罗狄安": {"family":"roman","motif":"2:1 3:1 4:1 5:0.5 4:0.5 | 3:1 1:3~ |","lead":"pluck4","answer":"flute","tempo":0.966,"tr":0,"temper":"scholar","attempt":3},
  "克莱门斯": {"family":"roman","motif":"2:1 4:1 3:1 6:0.5 5:0.5 | 7:1 2':3~ |","lead":"flute2","answer":"pluck","tempo":0.948,"tr":-1,"temper":"scholar","attempt":0},
  "普罗提诺": {"family":"roman","motif":"3:2~ 2:1 3:1 | 4:0.5 3:0.5 2:1 1:2 |","lead":"flute2","answer":"pluck","tempo":0.94,"tr":-1,"temper":"scholar","attempt":3},
  "梅基乌斯": {"family":"roman","motif":"6:2 2':1 4:1 | 2:1 3:1 4:1 6:1 |","lead":"pluck","answer":"flute","tempo":1.007,"tr":1,"temper":"statesman","attempt":1},
  "阿摩尼阿斯": {"family":"roman","motif":"5:1.5 6:0.5 7:1 1':1 | 6:1 5:3~ |","lead":"flute2","answer":"pluck","tempo":0.963,"tr":2,"temper":"scholar","attempt":0},
  "小戈尔迪安": {"family":"roman","motif":"7:1 1':0.5 7:0.5 4:2~ | 5:2 5:2 |","lead":"flute2","answer":"pluck","tempo":0.962,"tr":-1,"temper":"scholar","attempt":0},
  "西普里安": {"family":"roman","motif":"6:1 1':0.5 4:0.5 5:2~ | 6:0.5 5:0.5 4:1 6:2 |","lead":"flute2","answer":"pluck","tempo":0.944,"tr":2,"temper":"scholar","attempt":2},
  "普劳蒂拉": {"family":"roman","motif":"7:1.5 1':0.5^ 7:1 4:1 | 3:1 5:3 |","lead":"pluck","answer":"flute","tempo":0.983,"tr":-1,"temper":"statesman","attempt":0},
  "科尔尼菲恰": {"family":"roman","motif":"2:1 3:1^ 4:1 3:0.5 2:0.5 | 1:0.5 2:0.5 1:1 1:2~ |","lead":"flute2","answer":"pluck","tempo":0.975,"tr":0,"temper":"scholar","attempt":0},
  "埃利安": {"family":"roman","motif":"3:1 2:0.5 3:0.5 6:2 | 7:1 1':3~ |","lead":"flute2","answer":"pluck","tempo":0.973,"tr":-1,"temper":"scholar","attempt":1},
  "希波吕托斯": {"family":"roman","motif":"6:1.5 7:0.5 1':1 2':1 | 3':1 2':1 5:2~ |","lead":"flute","answer":"pluck","tempo":0.962,"tr":-2,"temper":"scholar","attempt":0},
  "阿非利加努": {"family":"roman","motif":"7:1 3':0.5 2':0.5 3':2~ | 4:0.5 3:0.5 4:1 6:2 |","lead":"flute2","answer":"pluck","tempo":0.959,"tr":2,"temper":"scholar","attempt":1},
  "克劳狄乌斯": {"family":"roman","motif":"7:0.5> 1':0.5 2':1 3':1.5 6:0.5 | 2':1 3':1 5:2 |","lead":"bow","answer":"pluck","tempo":1.053,"tr":-1,"temper":"martial","attempt":1},
  "奥庇安": {"family":"roman","motif":"1':1 3':1 2':1 3':0.5 4:0.5 | 5:0.5 6:0.5 4:1 6:2~ |","lead":"flute","answer":"pluck","tempo":0.972,"tr":-2,"temper":"scholar","attempt":1},
  "塔西佗": {"family":"roman","motif":"2:1.5 6,:0.5 4,:1 1:1 | 3:1 2:1 7,:1 1:1 |","lead":"bow","answer":"pluck","tempo":1.001,"tr":0,"temper":"statesman","attempt":1},
  "萨比努斯": {"family":"roman","motif":"5:0.75> 7:0.25 1':1 7:2 | 2':0.5 6:0.5 3:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.046,"tr":1,"temper":"martial","attempt":1},
  "梅诺菲卢斯": {"family":"roman","motif":"6,:1> 6,:0.5 2:0.5 3:1 6:1 | 2':1 3':1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.027,"tr":2,"temper":"martial","attempt":0},
  "克里斯皮努": {"family":"roman","motif":"6:0.75> 4:0.25 2:1 5:2 | 4:1.5 2:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.021,"tr":-2,"temper":"martial","attempt":0},
  "卡佩利安": {"family":"roman","motif":"5:0.5> 3:0.5 4:1 6:1.5 7:0.5 | 1':0.5 2':0.5 7:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.043,"tr":-1,"temper":"martial","attempt":0},
  "凯列阿利斯": {"family":"roman","motif":"1':1 4:1 5:1 6:1 | 7:1 6:3 |","lead":"pluck","answer":"flute","tempo":0.996,"tr":-1,"temper":"statesman","attempt":0},
  "甘尼斯": {"family":"roman","motif":"2:1 1:1 7,:1 4,:0.5 5,:0.5 | 4,:0.5 1:0.5 2:1 1:2~ |","lead":"flute2","answer":"pluck","tempo":0.963,"tr":2,"temper":"scholar","attempt":1},
  "安提奥库": {"family":"roman","motif":"6:1.5 7:0.5 2':1 6:1 | 7:1 5:3~ |","lead":"flute2","answer":"pluck","tempo":0.949,"tr":0,"temper":"scholar","attempt":0},
  "根提安": {"family":"roman","motif":"4:1 5:1 6:1 1':1 | 7:1 2':3 |","lead":"pluck","answer":"flute","tempo":0.984,"tr":-2,"temper":"statesman","attempt":1},
  "瓦勒里安": {"family":"roman","motif":"2:1.5> 7,:0.5 3:1 6:1 | 7:1 2':3 |","lead":"reed","answer":"pluck","tempo":1.055,"tr":1,"temper":"martial","attempt":1},
  "特里基安": {"family":"roman","motif":"4:1.5> 5:0.5 7:1 1':1 | 2':0.5 7:0.5 6:1 2:2 |","lead":"bow","answer":"pluck","tempo":1.039,"tr":-1,"temper":"martial","attempt":0},
  "佩尔佩图斯": {"family":"roman","motif":"6:1 7:1 1':2 | 2':1 1':1 7:1 6:1 |","lead":"pluck","answer":"flute","tempo":0.99,"tr":-2,"temper":"statesman","attempt":2},
  "苏巴提安": {"family":"roman","motif":"3:1 6:1 7:2 | 1':2 2':2 |","lead":"pluck","answer":"flute","tempo":0.987,"tr":-2,"temper":"statesman","attempt":4},
  "米努基乌斯": {"family":"roman","motif":"5:1 6:0.5 7:0.5 1':2 | 2':1 5:3~ |","lead":"flute","answer":"pluck","tempo":0.976,"tr":-1,"temper":"scholar","attempt":0},
  "阿特纳奥斯": {"family":"roman","motif":"1':1 2':0.5 1':0.5 3':2~ | 2':2 6:2 |","lead":"flute2","answer":"pluck","tempo":0.967,"tr":-2,"temper":"scholar","attempt":3},
  "亚历山德": {"family":"roman","motif":"7:2~ 6:1 5:1 | 4:0.5 7:0.5 6:1 6:2 |","lead":"pluck4","answer":"flute","tempo":0.969,"tr":0,"temper":"scholar","attempt":0},
  "帕卡提安": {"family":"roman","motif":"2:1> 1:1 2:0.5 1:0.5 5,:1 | 6,:1.5 5,:0.5 2:2 |","lead":"brass1","answer":"pluck","tempo":1.042,"tr":1,"temper":"martial","attempt":0},
  "瓦利乌斯": {"family":"roman","motif":"6:1> 4:1 1:0.5 2:0.5 1:1 | 2:1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.034,"tr":0,"temper":"martial","attempt":1},
  "曼特尼乌斯": {"family":"roman","motif":"3:1 4:1 5:2 | 6:2 2':2 |","lead":"pluck","answer":"flute","tempo":0.992,"tr":0,"temper":"statesman","attempt":2},
  "普里米安": {"family":"roman","motif":"4:2 6:1 7:1 | 6:1 5:1 2:2 |","lead":"pluck","answer":"flute","tempo":1.001,"tr":-2,"temper":"statesman","attempt":1},
  "保利努斯": {"family":"roman","motif":"6:1.5 7:0.5 6:1 5:1 | 1':1 7:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.989,"tr":0,"temper":"statesman","attempt":2},
  "巴尔巴鲁斯": {"family":"roman","motif":"1':2 2':1 7:1 | 6:1 5:1 6:1 6:1 |","lead":"flute","answer":"pluck","tempo":1.002,"tr":1,"temper":"statesman","attempt":2},
  "特尔图卢斯": {"family":"roman","motif":"1':1 2':1 5:2 | 1':1 6:3 |","lead":"bow","answer":"pluck","tempo":1.01,"tr":2,"temper":"statesman","attempt":1},
  "图利乌斯": {"family":"roman","motif":"6,:1.5> 1:0.5 7,:1 3:1 | 4:1 5:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.025,"tr":-2,"temper":"martial","attempt":0},
  "希罗尼米安": {"family":"roman","motif":"7:2~ 1':1 2':1 | 1':0.5 4:0.5 5:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.973,"tr":1,"temper":"scholar","attempt":1},
  "德克斯特": {"family":"roman","motif":"6:1 7:1 1':2 | 6:1 2':1 1':1 6:1 |","lead":"bow","answer":"pluck","tempo":1.013,"tr":2,"temper":"statesman","attempt":1},
  "胡纳": {"family":"arabia","motif":"3:1 1:1 4:2 | 5:2 1:2 |","lead":"flute","answer":"pluck","tempo":1.015,"tr":2,"temper":"statesman","attempt":0},
  "阿纳克": {"family":"persia","motif":"1:1> 7,:1 1:0.5 5,:0.5 7,:1 | 4,:1.5 3:0.5 1:2 |","lead":"reed","answer":"pluck","tempo":1.058,"tr":2,"temper":"martial","attempt":1},
  "迪娜格": {"family":"persia","motif":"7:1 6:1^ 7:1 4:1 | 5:2 5:2 |","lead":"bow","answer":"pluck","tempo":0.995,"tr":2,"temper":"statesman","attempt":1},
  "塞菲利亚": {"family":"persia","motif":"3:1 4:1^ 3:2 | 2:1 1:3 |","lead":"pluck","answer":"flute","tempo":1.005,"tr":-2,"temper":"statesman","attempt":2},
  "米赫尔达特": {"family":"persia","motif":"1:0.5> 2:0.5 3:1 4:1.5 6:0.5 | 2':1 6:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.048,"tr":2,"temper":"martial","attempt":0},
  "尼罗法尔": {"family":"persia","motif":"7:1.5> 1':0.5 2':1 7:1 | 2':1 6:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.042,"tr":0,"temper":"martial","attempt":0},
  "拉克巴克特": {"family":"persia","motif":"6:1> 2':1 3':0.5 5:0.5 2:1 | 1:1 7,:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.051,"tr":2,"temper":"martial","attempt":0},
  "毗摩阿周那": {"family":"persia","motif":"6:1.5> 2':0.5 5:1 1':1 | 2':1.5 7:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.059,"tr":-2,"temper":"martial","attempt":0},
  "阿塔瓦斯德": {"family":"persia","motif":"6:1.5> 1':0.5 2':1 4:1 | 7:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.03,"tr":0,"temper":"martial","attempt":0},
  "帕提格": {"family":"persia","motif":"7:1.5 6:0.5 2':1 3':1 | 4:1 6:3~ |","lead":"pluck4","answer":"flute","tempo":0.978,"tr":1,"temper":"scholar","attempt":0},
  "撒母耳": {"family":"arabia","motif":"2:1.5 7,:0.5 1:1 2:1 | 5:1 6:1 1':2~ |","lead":"flute","answer":"pluck","tempo":0.971,"tr":2,"temper":"scholar","attempt":0},
  "拉夫": {"family":"arabia","motif":"1:1 7,:1 6,:1 5,:0.5 6,:0.5 | 7,:2~ 1:2 |","lead":"pluck4","answer":"flute","tempo":0.942,"tr":-2,"temper":"scholar","attempt":2},
  "哈夫特瓦德": {"family":"persia","motif":"5:1> 1':1 2':0.5 1':0.5 6:1 | 4:1 5:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.031,"tr":-2,"temper":"martial","attempt":0},
  "沙胡伊": {"family":"persia","motif":"1:1> 4:1 5:0.5 6:0.5 7:1 | 6:0.5 3:0.5 4:1 1':2 |","lead":"reed","answer":"pluck","tempo":1.03,"tr":0,"temper":"martial","attempt":0},
  "古尔纳尔": {"family":"persia","motif":"1:1 2:1^ 3:1 4:0.5 5:0.5 | 7:0.5 6:0.5 5:1 1:2~ |","lead":"flute","answer":"pluck","tempo":0.962,"tr":1,"temper":"scholar","attempt":0},
  "古什纳斯普": {"family":"persia","motif":"3:1.5> 2:0.5 6,:1 1:1 | 2:1 1:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.044,"tr":2,"temper":"martial","attempt":0},
  "安玄": {"family":"persia","motif":"6:1 7:0.5 1':0.5 7:2 | 4:1 6:3~ |","lead":"flute","answer":"pluck","tempo":0.973,"tr":0,"temper":"scholar","attempt":0},
  "弗拉阿特斯": {"family":"persia","motif":"5,:0.5> 7,:0.5 2:1 3:1.5 1:0.5 | 6,:1.5 7,:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.038,"tr":0,"temper":"martial","attempt":1},
  "科齐亚": {"family":"persia","motif":"5,:0.5> 6,:0.5 5,:1 1:1.5 2:0.5 | 3:1 4:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.021,"tr":0,"temper":"martial","attempt":0},
  "达塔瓦尔纳": {"family":"persia","motif":"1:0.5> 2:0.5 3:1 2:1.5 4:0.5 | 3:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.021,"tr":2,"temper":"martial","attempt":0},
  "沙赫卢法": {"family":"persia","motif":"5:1.5 4:0.5 5:1 6:1 | 7:2~ 5:2 |","lead":"pluck4","answer":"flute","tempo":0.949,"tr":2,"temper":"scholar","attempt":0},
  "戈塔尔兹": {"family":"persia","motif":"1:1> 5,:0.5 7,:0.5 1:1 4:1 | 5:1 6:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.025,"tr":0,"temper":"martial","attempt":3},
  "米赫兰": {"family":"persia","motif":"3:0.75> 4:0.25 5:1 4:2 | 5:1 1':1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.024,"tr":-2,"temper":"martial","attempt":0},
  "苏伦": {"family":"persia","motif":"3:0.75> 7,:0.25 6,:1 1:2 | 2:1 4:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.057,"tr":-2,"temper":"martial","attempt":0},
  "卡伦": {"family":"persia","motif":"5,:0.5> 6,:0.5 1:1 7,:1.5 5,:0.5 | 5,:0.5 5,:0.5 5,:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.038,"tr":0,"temper":"martial","attempt":1},
  "弗拉哈特": {"family":"persia","motif":"6:0.5> 5:0.5 3:1 2:1.5 1:0.5 | 7,:1 6,:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.054,"tr":-2,"temper":"martial","attempt":0},
  "扎尔梅尔": {"family":"persia","motif":"7:1> 6:1 3:0.5 4:0.5 5:1 | 4:1 3:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.043,"tr":-2,"temper":"martial","attempt":0},
  "阿斯帕班": {"family":"persia","motif":"6:1.5> 7:0.5 1':1 2':1 | 6:0.5 5:0.5 6:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.027,"tr":0,"temper":"martial","attempt":0},
  "阿卜弥施诃": {"family":"persia","motif":"5:1 1':0.5 2':0.5 3':2~ | 2':2 5:2 |","lead":"flute2","answer":"pluck","tempo":0.976,"tr":-1,"temper":"scholar","attempt":0},
  "巴伽瓦尔那": {"family":"persia","motif":"7:1 2':1 3':2 | 2':1 1':1 6:2 |","lead":"pluck","answer":"flute","tempo":0.99,"tr":2,"temper":"statesman","attempt":0},
  "米拉赫瓦拉": {"family":"persia","motif":"1:1.5> 4:0.5 6:1 2':1 | 1':0.5 7:0.5 2':1 1':2 |","lead":"bow","answer":"pluck","tempo":1.036,"tr":2,"temper":"martial","attempt":0},
  "安世高": {"family":"persia","motif":"1':1 7:1 1':1 7:0.5 1':0.5 | 6:1 7:1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.976,"tr":2,"temper":"scholar","attempt":3},
  "伊扎特": {"family":"persia","motif":"6,:0.5> 7,:0.5 3:1 5:1.5 2:0.5 | 1:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.025,"tr":-1,"temper":"martial","attempt":0},
  "巴巴伊": {"family":"persia","motif":"6:0.75> 5:0.25 7:1 3':2 | 6:1.5 3:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.049,"tr":0,"temper":"martial","attempt":0},
  "卡姆纳斯": {"family":"persia","motif":"1:0.75> 3:0.25 5:1 1':2 | 5:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.032,"tr":0,"temper":"martial","attempt":0},
  "卡尔塔姆": {"family":"persia","motif":"5:1> 6:0.5 4:0.5 1:1 5,:1 | 5,:0.5 5,:0.5 5,:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.024,"tr":0,"temper":"martial","attempt":0},
  "班杜": {"family":"arabia","motif":"1:0.75> 3:0.25 4:1 2:2 | 6,:1 3:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.049,"tr":0,"temper":"martial","attempt":0},
  "穆阿维叶": {"family":"arabia","motif":"1':1> 7:1 4:0.5 6:0.5 1':1 | 7:0.5 1':0.5 4:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.023,"tr":-2,"temper":"martial","attempt":0},
  "马利克": {"family":"arabia","motif":"7:1.5> 3':0.5 5:1 1':1 | 2':1 5:3 |","lead":"brass1","answer":"pluck","tempo":1.049,"tr":2,"temper":"martial","attempt":0},
  "达马尔阿莱": {"family":"arabia","motif":"1':1> 7:0.5 2':0.5 3':1 5:1 | 4:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.054,"tr":-2,"temper":"martial","attempt":0},
  "拉卜沙姆斯": {"family":"arabia","motif":"6,:1> 6,:1 7,:0.5 1:0.5 2:1 | 1:1.5 7,:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.033,"tr":0,"temper":"martial","attempt":0},
  "马努": {"family":"arabia","motif":"5:1> 1':0.5 7:0.5 1':1 3':1 | 7:1.5 6:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.054,"tr":1,"temper":"martial","attempt":0},
  "沙尔贝勒": {"family":"arabia","motif":"1:1.5> 7,:0.5 3:1 2:1 | 7,:1 6,:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.056,"tr":-1,"temper":"martial","attempt":0},
  "贾德希玛": {"family":"arabia","motif":"7:1> 1':0.5 2':0.5 1':1 6:1 | 5:0.5 2:0.5 3:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.032,"tr":2,"temper":"martial","attempt":0},
  "阿姆鲁": {"family":"arabia","motif":"6:0.75> 1':0.25 7:1 1':2 | 2':1.5 3':0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.042,"tr":0,"temper":"martial","attempt":0},
  "阿比内尔加": {"family":"arabia","motif":"3:1.5> 6:0.5 7:1 4:1 | 6:1.5 1':0.5 1':2 |","lead":"brass1","answer":"pluck","tempo":1.055,"tr":1,"temper":"martial","attempt":0},
  "亚里姆": {"family":"arabia","motif":"6:1> 5:0.5 2:0.5 3:1 4:1 | 5:0.5 4:0.5 5:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.054,"tr":2,"temper":"martial","attempt":0},
  "纳沙卡里布": {"family":"arabia","motif":"1:1> 5,:0.5 6,:0.5 4,:1 2:1 | 3:0.5 5:0.5 6:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.029,"tr":1,"temper":"martial","attempt":0},
  "萨迈": {"family":"arabia","motif":"1:1 6,:1^ 5,:2 | 7,:1 1:3 |","lead":"flute","answer":"pluck","tempo":0.999,"tr":-1,"temper":"statesman","attempt":1},
  "亚希尔": {"family":"arabia","motif":"3:0.5> 2:0.5 4:1 5:1.5 7:0.5 | 4:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.033,"tr":0,"temper":"martial","attempt":0},
  "奥斯拉特": {"family":"arabia","motif":"7:0.5> 5:0.5 6:1 7:1.5 1':0.5 | 7:1.5 3':0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.025,"tr":-2,"temper":"martial","attempt":0},
  "普里斯库斯": {"family":"arabia","motif":"7:1 1':1 6:1 7:1 | 1':1 7:1 5:1 6:1 |","lead":"bow","answer":"pluck","tempo":0.996,"tr":-2,"temper":"statesman","attempt":2},
  "马里努斯": {"family":"arabia","motif":"7:1.5 1':0.5 3':1 4:1 | 1:1 7,:1 6,:1 6:1 |","lead":"pluck","answer":"flute","tempo":1.013,"tr":-2,"temper":"statesman","attempt":1},
  "哈伊兰": {"family":"arabia","motif":"1':1.5> 2':0.5 5:1 1':1 | 7:1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.028,"tr":-2,"temper":"martial","attempt":0},
  "瓦埃勒": {"family":"arabia","motif":"1:1> 2:0.5 4:0.5 7:1 1':1 | 2':1 1':1 1':2 |","lead":"bow","answer":"pluck","tempo":1.051,"tr":0,"temper":"martial","attempt":0},
  "阿维达": {"family":"arabia","motif":"6:1 7:0.5 3':0.5 4:2~ | 7:0.5 4:0.5 5:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.978,"tr":0,"temper":"scholar","attempt":3},
  "乌克巴": {"family":"arabia","motif":"3:0.75> 6:0.25 3:1 7,:2 | 1:0.5 7,:0.5 1:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.035,"tr":0,"temper":"martial","attempt":0},
  "卡里布伊勒": {"family":"arabia","motif":"1:0.75> 6,:0.25 3:1 7,:2 | 6,:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.048,"tr":1,"temper":"martial","attempt":0},
  "马迪卡里布": {"family":"arabia","motif":"1:0.5> 2:0.5 5:1 6:1.5 7:0.5 | 1':0.5 6:0.5 5:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.046,"tr":0,"temper":"martial","attempt":0},
  "萨德伊勒": {"family":"arabia","motif":"5:1> 6:1 7:0.5 1':0.5 7:1 | 1':1.5 2':0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.058,"tr":1,"temper":"martial","attempt":0},
  "沙赫尔": {"family":"arabia","motif":"7:1> 1':1 3':0.5 4:0.5 1:1 | 3:1 5:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.038,"tr":0,"temper":"martial","attempt":0},
  "哈尔斯": {"family":"arabia","motif":"1:1.5> 5,:0.5 6,:1 4,:1 | 5,:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.042,"tr":2,"temper":"martial","attempt":0},
  "祖海尔": {"family":"arabia","motif":"1:0.5> 6,:0.5 2:1 3:1.5 4:0.5 | 1:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.043,"tr":-2,"temper":"martial","attempt":0},
  "纳兰吉利": {"family":"indic","motif":"1:1> 3:1 2:0.5 1:0.5 2:1 | 5:1 6:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.045,"tr":-1,"temper":"martial","attempt":1},
  "布塔潘迪扬": {"family":"indic","motif":"1:0.75> 3:0.25 2:1 7,:2 | 6,:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.049,"tr":1,"temper":"martial","attempt":0},
  "佩伦戈彭杜": {"family":"indic","motif":"1:1 2:1^ 3:1 2:0.5 3:0.5 | 2:1 1:3~ |","lead":"pluck4","answer":"flute","tempo":0.968,"tr":1,"temper":"scholar","attempt":1},
  "纳尔穆迪": {"family":"indic","motif":"1:1.5> 2:0.5 1:1 #4:1 | 6:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.048,"tr":2,"temper":"martial","attempt":0},
  "佩伦切拉尔": {"family":"indic","motif":"1:1> 2:0.5 3:0.5 2:1 3:1 | 6:0.5 5:0.5 #4:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.035,"tr":2,"temper":"martial","attempt":1},
  "朱拉那伽": {"family":"indic","motif":"7:1> 3':1 6:0.5 7:0.5 6:1 | 7:1 5:3 |","lead":"brass1","answer":"pluck","tempo":1.035,"tr":-2,"temper":"martial","attempt":0},
  "库达那伽": {"family":"indic","motif":"1:1> 3:1 5:0.5 6:0.5 5:1 | 2:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.034,"tr":-2,"temper":"martial","attempt":0},
  "内敦吉利": {"family":"indic","motif":"6:1> 7:1 6:0.5 5:0.5 7:1 | 6:1.5 #4:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.055,"tr":0,"temper":"martial","attempt":0},
  "森甘南": {"family":"indic","motif":"1':0.75> 3':0.25 5:1 6:2 | 3:1.5 2:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.037,"tr":-2,"temper":"martial","attempt":1},
  "卡奈卡尔": {"family":"indic","motif":"6:1> 7:0.5 6:0.5 7:1 1':1 | #4:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.059,"tr":1,"temper":"martial","attempt":0},
  "阿提亚曼": {"family":"indic","motif":"7:1> 1':1 2':0.5 3':0.5 6:1 | #4:1.5 5:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.029,"tr":0,"temper":"martial","attempt":2},
  "阿维雅尔": {"family":"indic","motif":"1':2~ 2':1^ 3':1 | 2':0.5 3':0.5 #4:1 6:2 |","lead":"pluck4","answer":"flute","tempo":0.947,"tr":-1,"temper":"scholar","attempt":0},
  "帕里": {"family":"indic","motif":"6,:0.5> 6,:0.5 6,:1 7,:1.5 3:0.5 | 2:1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.03,"tr":2,"temper":"martial","attempt":0},
  "卡皮拉尔": {"family":"indic","motif":"2:1.5 1:0.5 #4:1 5:1 | #4:0.5 2:0.5 1:1 1:2~ |","lead":"flute","answer":"pluck","tempo":0.945,"tr":0,"temper":"scholar","attempt":0},
  "帕兰纳尔": {"family":"indic","motif":"7:1 1':0.5 2':0.5 1':2~ | 7:0.5 #4:0.5 5:1 6:2 |","lead":"pluck4","answer":"flute","tempo":0.951,"tr":-1,"temper":"scholar","attempt":0},
  "奥里": {"family":"indic","motif":"1:1> 5,:1 1:0.5 2:0.5 3:1 | 1:1 7,:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.054,"tr":-1,"temper":"martial","attempt":0},
  "坎纳吉": {"family":"indic","motif":"6:1.5 7:0.5^ 6:1 7:1 | 1':1 2':1 6:2~ |","lead":"flute","answer":"pluck","tempo":0.941,"tr":-1,"temper":"scholar","attempt":0},
  "跋陀罗摩伽": {"family":"indic","motif":"5:0.5> 6:0.5 7:1 2':1.5 5:0.5 | 2:1.5 3:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.05,"tr":0,"temper":"martial","attempt":0},
  "湿婆摩伽": {"family":"indic","motif":"3:0.75> 1:0.25 2:1 3:2 | 6:0.5 #4:0.5 7:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.053,"tr":-1,"temper":"martial","attempt":0},
  "室利笈多": {"family":"indic","motif":"5:2 6:1 7:1 | #4:1 3:1 2:1 5:1 |","lead":"pluck","answer":"flute","tempo":1.007,"tr":2,"temper":"statesman","attempt":0},
  "筏蹉衍那": {"family":"indic","motif":"2:1 3:0.5 #4:0.5 5:2~ | 6:0.5 5:0.5 #4:1 1:2 |","lead":"flute","answer":"pluck","tempo":0.978,"tr":1,"temper":"scholar","attempt":0},
  "维拉普鲁沙": {"family":"indic","motif":"1:0.5> 2:0.5 1:1 3:1.5 5:0.5 | 2:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.037,"tr":2,"temper":"martial","attempt":1},
  "伊湿伐罗": {"family":"indic","motif":"6,:0.5> 7,:0.5 6,:1 6,:1.5 6,:0.5 | 6,:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.039,"tr":-1,"temper":"martial","attempt":0},
  "僧伽菩提": {"family":"indic","motif":"5:1 2:1 1:2 | 3:1 7,:1 5:2 |","lead":"pluck","answer":"flute","tempo":0.991,"tr":-2,"temper":"statesman","attempt":0},
  "哥达巴耶": {"family":"indic","motif":"7:0.75> 2':0.25 #4:1 2:2 | 3:1 5:3 |","lead":"brass1","answer":"pluck","tempo":1.056,"tr":2,"temper":"martial","attempt":0},
  "达那菩提": {"family":"indic","motif":"3:1 #4:1 5:1 6:1 | 7:1 1':3 |","lead":"bow","answer":"pluck","tempo":1.012,"tr":2,"temper":"statesman","attempt":2},
  "佩鲁瓦卢提": {"family":"indic","motif":"5:1> 7:0.5 1':0.5 7:1 3':1 | #4:1 7:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.038,"tr":-2,"temper":"martial","attempt":0},
  "伊湿伐达多": {"family":"indic","motif":"7:1> #4:1 1:0.5 3:0.5 7,:1 | 6,:1.5 1:0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.046,"tr":1,"temper":"martial","attempt":0},
  "科武尔": {"family":"indic","motif":"7:2~ 3':1 #4:1 | 5:1 6:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.941,"tr":-1,"temper":"scholar","attempt":2},
  "毗摩跋摩": {"family":"indic","motif":"1':1> 5:0.5 7:0.5 1':1 #4:1 | 5:0.5 #4:0.5 6:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.034,"tr":2,"temper":"martial","attempt":1},
  "维祇难": {"family":"indic","motif":"7:1.5 1':0.5 2':1 1':1 | 2':0.5 1':0.5 2':1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.973,"tr":-1,"temper":"scholar","attempt":2},
  "遮罗迦": {"family":"indic","motif":"7:1 1':1 7:1 1':0.5 2':0.5 | 3':1 7:1 5:2~ |","lead":"flute","answer":"pluck","tempo":0.95,"tr":1,"temper":"scholar","attempt":6},
  "摩吒罗": {"family":"indic","motif":"1:1 #4:1 3:1 6:0.5 5:0.5 | 7:0.5 6:0.5 5:1 1':2~ |","lead":"flute2","answer":"pluck","tempo":0.976,"tr":0,"temper":"scholar","attempt":10},
  "米罗扎多": {"family":"indic","motif":"5,:1> 5,:1 7,:0.5 6,:0.5 2:1 | 3:1.5 2:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.058,"tr":1,"temper":"martial","attempt":0},
  "奥拉格诺": {"family":"indic","motif":"1:1.5> 2:0.5 1:1 2:1 | 7,:0.5 1:0.5 6,:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.041,"tr":-2,"temper":"martial","attempt":0},
  "诺孔佐克": {"family":"indic","motif":"5:1 #4:1 3:2 | #4:1 5:1 2:1 5:1 |","lead":"pluck","answer":"flute","tempo":0.98,"tr":1,"temper":"statesman","attempt":5},
  "世友": {"family":"indic","motif":"1':1 7:0.5 1':0.5 7:2~ | 1':0.5 6:0.5 5:1 6:2 |","lead":"flute2","answer":"pluck","tempo":0.976,"tr":1,"temper":"scholar","attempt":1},
  "胁尊者": {"family":"indic","motif":"6:1.5 7:0.5 6:1 1':1 | 7:1 2':1 5:2~ |","lead":"flute","answer":"pluck","tempo":0.941,"tr":1,"temper":"scholar","attempt":0},
  "妙音": {"family":"indic","motif":"6:1 5:0.5 1':0.5 3':2~ | 2':1 3':1 6:2 |","lead":"flute","answer":"pluck","tempo":0.973,"tr":0,"temper":"scholar","attempt":0},
  "法救": {"family":"indic","motif":"7:1 6:1 7:1 1':0.5 2':0.5 | 3':1 5:3~ |","lead":"flute","answer":"pluck","tempo":0.945,"tr":0,"temper":"scholar","attempt":1},
  "僧伽罗刹": {"family":"indic","motif":"5:1 6:1 1':1 7:0.5 1':0.5 | 7:1 5:3~ |","lead":"pluck4","answer":"flute","tempo":0.977,"tr":-2,"temper":"scholar","attempt":0},
  "支娄迦谶": {"family":"indic","motif":"7:1 6:0.5 7:0.5 6:2~ | 7:1 1':1 6:2 |","lead":"flute2","answer":"pluck","tempo":0.95,"tr":1,"temper":"scholar","attempt":0},
  "支曜": {"family":"indic","motif":"7:1 1':1 7:1 1':0.5 7:0.5 | 2':0.5 1':0.5 2':1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.965,"tr":-2,"temper":"scholar","attempt":0},
  "康巨": {"family":"indic","motif":"1:2~ 2:1 #4:1 | 3:0.5 #4:0.5 5:1 1':2 |","lead":"flute2","answer":"pluck","tempo":0.964,"tr":2,"temper":"scholar","attempt":0},
  "毗罗达曼": {"family":"indic","motif":"1:1> 7,:0.5 3:0.5 #4:1 5:1 | 6:0.5 7:0.5 6:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.06,"tr":1,"temper":"martial","attempt":0},
  "耶输达曼": {"family":"indic","motif":"6:0.75> 2':0.25 3':1 6:2 | 7:0.5 1':0.5 2':1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.054,"tr":0,"temper":"martial","attempt":0},
  "法恩万达": {"family":"indic","motif":"6:1 2':1 5:1 #4:1 | 5:1 6:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.014,"tr":0,"temper":"statesman","attempt":0},
  "瓦赫苏": {"family":"indic","motif":"1:1> 6,:0.5 7,:0.5 5,:1 7,:1 | 1:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.057,"tr":-2,"temper":"martial","attempt":0},
  "皮萨克": {"family":"indic","motif":"1':1> 7:1 1':0.5 #4:0.5 3:1 | 2:1 7,:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.039,"tr":-1,"temper":"martial","attempt":0},
  "康孟详": {"family":"indic","motif":"3:2~ 2:1 1:1 | 2:0.5 1:0.5 6,:1 1:2 |","lead":"flute2","answer":"pluck","tempo":0.958,"tr":2,"temper":"scholar","attempt":1},
  "卡马古利亚": {"family":"indic","motif":"6:1 3:1 #4:2 | 7:2 5:2 |","lead":"bow","answer":"pluck","tempo":1.001,"tr":-1,"temper":"statesman","attempt":1},
  "支亮": {"family":"indic","motif":"7:2~ 1':1 3':1 | 2':0.5 6:0.5 5:1 6:2 |","lead":"flute2","answer":"pluck","tempo":0.952,"tr":-1,"temper":"scholar","attempt":0},
  "支法度": {"family":"indic","motif":"3:1 #4:0.5 5:0.5 3:2 | 2:1 1:3~ |","lead":"flute2","answer":"pluck","tempo":0.971,"tr":1,"temper":"scholar","attempt":0},
  "安归伽": {"family":"oasis","motif":"2:1 #4:1 6:1 7:1 | 1':1 6:1 1':2 |","lead":"flute","answer":"pluck","tempo":0.998,"tr":-1,"temper":"statesman","attempt":0},
  "黎贝耶": {"family":"oasis","motif":"5:1.5 2:0.5 3:1 #4:1 | 2:2 5:2 |","lead":"flute","answer":"pluck","tempo":1.005,"tr":0,"temper":"statesman","attempt":0},
  "毗舍那": {"family":"oasis","motif":"5:1.5> #4:0.5 7:1 1':1 | 2':1 5:3 |","lead":"reed","answer":"pluck","tempo":1.024,"tr":2,"temper":"martial","attempt":0},
  "布里耶沙": {"family":"oasis","motif":"6:1 3:1 #4:1 5:1 | 3:1 5:3 |","lead":"pluck","answer":"flute","tempo":0.999,"tr":1,"temper":"statesman","attempt":1},
  "萨迦罗": {"family":"oasis","motif":"#4:0.75> 3:0.25 #4:1 2:2 | #4:1.5 3:0.5 2':2 |","lead":"brass1","answer":"pluck","tempo":1.025,"tr":-1,"temper":"martial","attempt":0},
  "毗利耶": {"family":"oasis","motif":"#4:1.5 3:0.5 #4:1 3:1 | 5:1 #4:1 2:2~ |","lead":"flute2","answer":"pluck","tempo":0.952,"tr":1,"temper":"scholar","attempt":0},
  "多罗伽": {"family":"oasis","motif":"7:0.5> 1':0.5 2':1 5:1.5 1':0.5 | 3':1 5:3 |","lead":"reed","answer":"pluck","tempo":1.047,"tr":0,"temper":"martial","attempt":0},
  "鸠尸": {"family":"oasis","motif":"7:1> 3':1 #4:0.5 3:0.5 2:1 | 1:0.5 7,:0.5 1:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.029,"tr":-1,"temper":"martial","attempt":0},
  "索阇伽": {"family":"oasis","motif":"7:1 6:1 7:2 | 3':1 #4:1 3:1 6:1 |","lead":"pluck","answer":"flute","tempo":1.009,"tr":1,"temper":"statesman","attempt":0},
  "摩希利": {"family":"oasis","motif":"5:1 #4:1 5:1 7:1 | 6:1 5:1 2:1 5:1 |","lead":"pluck","answer":"flute","tempo":1.017,"tr":-2,"temper":"statesman","attempt":0},
  "尉迟僧诃": {"family":"oasis","motif":"7:1> #4:0.5 5:0.5 6:1 7:1 | 1':1.5 6:0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.039,"tr":-2,"temper":"martial","attempt":1},
  "古尔伽达摩": {"family":"oasis","motif":"5,:1> 7,:0.5 1:0.5 7,:1 3:1 | 7,:1.5 6,:0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.031,"tr":-1,"temper":"martial","attempt":0},
  "卑君": {"family":"oasis","motif":"3:1> 2:1 7,:0.5 3:0.5 #4:1 | 5:1 1':3 |","lead":"reed","answer":"pluck","tempo":1.031,"tr":-1,"temper":"martial","attempt":0},
  "帛延": {"family":"oasis","motif":"6:2~ 7:1 1':1 | 7:1 5:1 5:2 |","lead":"flute2","answer":"pluck","tempo":0.941,"tr":0,"temper":"scholar","attempt":1},
  "白提婆": {"family":"oasis","motif":"6,:0.75> 7,:0.25 6,:1 1:2 | 2:1.5 1:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.044,"tr":-1,"temper":"martial","attempt":0},
  "龙尸毗": {"family":"oasis","motif":"1:1> 2:0.5 6,:0.5 5,:1 #4,:1 | 5,:0.5 #4,:0.5 6,:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.033,"tr":2,"temper":"martial","attempt":0},
  "龙阿罗": {"family":"oasis","motif":"7:1.5 1':0.5 2':1 #4:1 | 5:2~ 5:2 |","lead":"flute","answer":"pluck","tempo":0.965,"tr":-1,"temper":"scholar","attempt":2},
  "苏吉陀": {"family":"oasis","motif":"5,:0.75> 6,:0.25 7,:1 1:2 | #4:1 7:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.051,"tr":1,"temper":"martial","attempt":0},
  "科利沙": {"family":"oasis","motif":"6:1> 7:0.5 1':0.5 7:1 2':1 | #4:0.5 1:0.5 #4:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.037,"tr":-1,"temper":"martial","attempt":0},
  "阿伽罗": {"family":"oasis","motif":"6,:0.75> 6,:0.25 6,:1 7,:2 | 6,:0.5 6,:0.5 7,:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.027,"tr":-1,"temper":"martial","attempt":0},
  "阿须摩": {"family":"oasis","motif":"1:1.5> 7,:0.5 #4,:1 6,:1 | 5,:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.024,"tr":-1,"temper":"martial","attempt":0},
  "达摩迦": {"family":"oasis","motif":"6:1 7:1 1':1 7:0.5 #4:0.5 | 3:1 5:3~ |","lead":"flute","answer":"pluck","tempo":0.943,"tr":-2,"temper":"scholar","attempt":0},
  "库维那": {"family":"oasis","motif":"1':1 7:1 3':2 | #4:2 6:2 |","lead":"pluck","answer":"flute","tempo":1.009,"tr":1,"temper":"statesman","attempt":0},
  "塔马斯帕": {"family":"oasis","motif":"5:0.75> 2:0.25 3:1 5:2 | #4:1 5:3 |","lead":"brass1","answer":"pluck","tempo":1.036,"tr":0,"temper":"martial","attempt":1},
  "苏达罗": {"family":"oasis","motif":"7:0.5> 6:0.5 2':1 3':1.5 1':0.5 | 7:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.058,"tr":-2,"temper":"martial","attempt":0},
  "尸罗": {"family":"oasis","motif":"1':1> 3':1 #4:0.5 3:0.5 5:1 | 2:1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.053,"tr":-1,"temper":"martial","attempt":0},
  "伐罗": {"family":"oasis","motif":"2:1> 6,:1 7,:0.5 1:0.5 5,:1 | 2:0.5 #4:0.5 1:1 2:2 |","lead":"bow","answer":"pluck","tempo":1.033,"tr":1,"temper":"martial","attempt":0},
  "毗摩犀那": {"family":"oasis","motif":"3:1 #4:1 1:1 3:1 | 7,:2 1:2 |","lead":"flute","answer":"pluck","tempo":0.997,"tr":0,"temper":"statesman","attempt":0},
  "克拉纳耶": {"family":"oasis","motif":"5:1.5 3:0.5 #4:1 1:1 | 6,:1 7,:1 6,:1 5:1 |","lead":"pluck","answer":"flute","tempo":0.994,"tr":-1,"temper":"statesman","attempt":0},
  "范熊": {"family":"nanhai","motif":"5,:0.5> 2:0.5 1:1 3:1.5 6:0.5 | 1':1 5:3 |","lead":"reed","answer":"pluck","tempo":1.035,"tr":-1,"temper":"martial","attempt":0},
  "区达": {"family":"nanhai","motif":"5:1.5> 1':0.5 2':1 5:1 | 3:0.5 2:0.5 5,:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.036,"tr":-1,"temper":"martial","attempt":0},
  "区宿": {"family":"nanhai","motif":"3:0.5> 5:0.5 2':1 3':1.5 6:0.5 | 1':1.5 3':0.5 1':2 |","lead":"bow","answer":"pluck","tempo":1.04,"tr":-2,"temper":"martial","attempt":1},
  "范寻": {"family":"nanhai","motif":"1:1> 5,:0.5 3:0.5 5:1 2':1 | 1':1 6:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.058,"tr":-2,"temper":"martial","attempt":0},
  "混达摩": {"family":"nanhai","motif":"1:0.5> 2:0.5 6:1 1':1.5 2':0.5 | 6:1 3:1 1':2 |","lead":"reed","answer":"pluck","tempo":1.06,"tr":1,"temper":"martial","attempt":0},
  "范长": {"family":"nanhai","motif":"2':1.5> 6:0.5 1':1 6:1 | 1':0.5 3':0.5 6:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.044,"tr":2,"temper":"martial","attempt":0},
  "家翔梨": {"family":"nanhai","motif":"2':1 3':1 5:1 3:0.5 5:0.5 | 1':1 6:3~ |","lead":"pluck4","answer":"flute","tempo":0.948,"tr":2,"temper":"scholar","attempt":0},
  "潘杜娃": {"family":"nanhai","motif":"1':2~ 6:1^ 1':1 | 5:2 6:2 |","lead":"flute2","answer":"pluck","tempo":0.962,"tr":1,"temper":"scholar","attempt":0},
  "杜达般": {"family":"nanhai","motif":"6,:0.75> 6,:0.25 1:1 2:2 | 3:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.026,"tr":0,"temper":"martial","attempt":0},
  "梅隆": {"family":"nanhai","motif":"2':0.5> 6:0.5 3:1 1:1.5 2:0.5 | 1:1 6,:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.021,"tr":-1,"temper":"martial","attempt":1},
  "骠苏蒂": {"family":"nanhai","motif":"5,:1.5> 6,:0.5 1:1 5,:1 | 5,:0.5 5,:0.5 5,:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.022,"tr":-1,"temper":"martial","attempt":0},
  "毗那耶": {"family":"nanhai","motif":"1:1.5> 5:0.5 6:1 2:1 | 1:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.057,"tr":-1,"temper":"martial","attempt":0},
  "苏伐那": {"family":"nanhai","motif":"2':1> 6:1 5:0.5 2':0.5 1':1 | 6:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.02,"tr":-2,"temper":"martial","attempt":2},
  "苏摩那": {"family":"nanhai","motif":"3:1.5> 1':0.5 6:1 3:1 | 5:1.5 6:0.5 1':2 |","lead":"bow","answer":"pluck","tempo":1.02,"tr":1,"temper":"martial","attempt":0},
  "那罗": {"family":"nanhai","motif":"1:1 5:0.5 3:0.5 5:2~ | 2:0.5 1:0.5 6,:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.968,"tr":1,"temper":"scholar","attempt":5},
  "阇耶": {"family":"nanhai","motif":"3:1 5:1 3:1 6:0.5 5:0.5 | 3:0.5 2:0.5 1:1 1:2~ |","lead":"pluck4","answer":"flute","tempo":0.945,"tr":2,"temper":"scholar","attempt":0},
  "提舍": {"family":"nanhai","motif":"2:1 3:1 5:2 | 1':1 6:1 1:2 |","lead":"pluck","answer":"flute","tempo":1.011,"tr":0,"temper":"statesman","attempt":3},
  "区栗": {"family":"nanhai","motif":"1:0.75> 3:0.25 5:1 3:2 | 1:1 3:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.047,"tr":-2,"temper":"martial","attempt":0},
  "范毗罗": {"family":"nanhai","motif":"5,:0.75> 1:0.25 2:1 6:2 | 5:1 3:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.025,"tr":-2,"temper":"martial","attempt":0},
  "摩诃那": {"family":"nanhai","motif":"6:1 5:1 3:1 5:1 | 6:1 5:1 3:1 6:1 |","lead":"pluck","answer":"flute","tempo":0.988,"tr":2,"temper":"statesman","attempt":0},
  "补多罗": {"family":"nanhai","motif":"6:1.5> 5:0.5 3:1 5:1 | 6:1.5 3':0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.024,"tr":-1,"temper":"martial","attempt":0},
  "难陀": {"family":"nanhai","motif":"1:2 2:1 5,:1 | 3:1 1:3~ |","lead":"flute","answer":"pluck","tempo":0.959,"tr":2,"temper":"scholar","attempt":0},
  "苏利耶": {"family":"nanhai","motif":"3:0.5> 6,:0.5 5,:1 6,:1.5 1:0.5 | 2:1 6:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.025,"tr":-1,"temper":"martial","attempt":0},
  "拘那罗": {"family":"nanhai","motif":"1':2 6:1 1':1 | 3:1 5:3~ |","lead":"flute2","answer":"pluck","tempo":0.97,"tr":0,"temper":"scholar","attempt":0},
  "麻余": {"family":"han3","motif":"1:0.75> 3:0.25 1:1 5,:2 | 3:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.027,"tr":1,"temper":"martial","attempt":1},
  "公孙氏": {"family":"hua","motif":"5:1 6:1^ 2:2 | 6:1 3':1 2':1 5:1 |","lead":"flute","answer":"pluck","tempo":0.99,"tr":1,"temper":"statesman","attempt":1},
  "优寿": {"family":"han3","motif":"6,:2 1:1 2:1 | 5:1 1:1 6,:2 |","lead":"bow","answer":"pluck","tempo":0.996,"tr":-2,"temper":"statesman","attempt":0},
  "申辅": {"family":"han3","motif":"3:1 5:1 3:2 | 1':1 3':1 1':2 |","lead":"bow","answer":"pluck","tempo":0.992,"tr":0,"temper":"statesman","attempt":0},
  "赵匡": {"family":"han3","motif":"6:1 3':1 5:1 1':1 | 6:1 1':1 3:1 5:1 |","lead":"flute","answer":"pluck","tempo":1.005,"tr":2,"temper":"statesman","attempt":0},
  "骨正": {"family":"han3","motif":"1:0.5> 3:0.5 6:1 3:1.5 6,:0.5 | 2:1 5:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.034,"tr":0,"temper":"martial","attempt":0},
  "勿稽子": {"family":"han3","motif":"5,:0.75> 6,:0.25 5,:1 5,:2 | 2:0.5 1:0.5 2:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.041,"tr":2,"temper":"martial","attempt":0},
  "后女": {"family":"han3","motif":"1:1 2:1^ 1:1 2:0.5 1:0.5 | 6,:0.5 5,:0.5 1:1 1:2~ |","lead":"flute","answer":"pluck","tempo":0.961,"tr":-2,"temper":"scholar","attempt":0},
  "得来": {"family":"han3","motif":"1':1.5 5:0.5 6:1 1':1 | 2':2~ 5:2 |","lead":"flute","answer":"pluck","tempo":0.962,"tr":2,"temper":"scholar","attempt":1},
  "解宾": {"family":"han3","motif":"5:1.5> 2':0.5 5:1 1:1 | 6,:1.5 5,:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.039,"tr":0,"temper":"martial","attempt":0},
  "川上枭帅": {"family":"wa","motif":"4,:1.5> 7,:0.5 3:1 7,:1 | 4,:0.5 4,:0.5 1:1 4:2 |","lead":"reed","answer":"pluck","tempo":1.046,"tr":0,"temper":"martial","attempt":0},
  "厚鹿文": {"family":"wa","motif":"1':1.5> 4:0.5 1':1 4:1 | 7:0.5 6:0.5 1:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.029,"tr":1,"temper":"martial","attempt":0},
  "伊支马": {"family":"wa","motif":"3':1.5 4:0.5 3:1 1:1 | 3:1 1:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.006,"tr":-2,"temper":"statesman","attempt":0},
  "市乾鹿文": {"family":"wa","motif":"7:1 4:0.5^ 6:0.5 7:2~ | 1':2 6:2 |","lead":"pluck4","answer":"flute","tempo":0.957,"tr":-2,"temper":"scholar","attempt":0},
  "壹与": {"family":"wa","motif":"4:1 6:1^ 7:1 6:1 | 4:2 1':2 |","lead":"flute","answer":"pluck","tempo":1.013,"tr":1,"temper":"statesman","attempt":0},
  "日本武尊": {"family":"wa","motif":"1':0.5> 6:0.5 4:1 3:1.5 4:0.5 | 6:1 1':1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.025,"tr":-2,"temper":"martial","attempt":0},
  "宫簀媛": {"family":"wa","motif":"3':1.5 1':0.5^ 3':1 6:1 | 4:2~ 1':2 |","lead":"flute","answer":"pluck","tempo":0.956,"tr":1,"temper":"scholar","attempt":0},
  "天日枪": {"family":"han3","motif":"2:0.5> 5:0.5 2':1 2':1.5 1':0.5 | 2':1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.038,"tr":0,"temper":"martial","attempt":0},
  "柯最": {"family":"steppe","motif":"1:1> 2:1 1:0.5 6,:0.5 2:1 | 1:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.055,"tr":1,"temper":"martial","attempt":0},
  "宴荔游": {"family":"steppe","motif":"6,:1> 1:0.5 3:0.5 6:1 1':1 | 2':0.5 3':0.5 2':1 6:2 |","lead":"reed","answer":"pluck","tempo":1.046,"tr":1,"temper":"martial","attempt":0},
  "慕容": {"family":"steppe","motif":"1':1> 2':0.5 3':0.5 6:1 5:1 | 2:1 5,:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.029,"tr":1,"temper":"martial","attempt":1},
  "阙居": {"family":"steppe","motif":"3:0.5> 5:0.5 3:1 5:1.5 2:0.5 | 5:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.056,"tr":-1,"temper":"martial","attempt":0},
  "拓跋邻": {"family":"steppe","motif":"3:1.5 2:0.5 1:1 2:1 | 6,:1 1:1 3:1 1':1 |","lead":"bow","answer":"pluck","tempo":0.99,"tr":1,"temper":"statesman","attempt":4},
  "置鞬落罗": {"family":"steppe","motif":"3:0.5> 6:0.5 3':1 3':1.5 1':0.5 | 6:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.039,"tr":-2,"temper":"martial","attempt":0},
  "木延": {"family":"steppe","motif":"2':1> 3':0.5 5:0.5 1':1 5:1 | 2:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.055,"tr":2,"temper":"martial","attempt":1},
  "速侯": {"family":"steppe","motif":"5:1> 1':0.5 3':0.5 2':1 1':1 | 6:1.5 5:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.033,"tr":2,"temper":"martial","attempt":0},
  "翟鹿": {"family":"steppe","motif":"6,:1.5> 1:0.5 3:1 2:1 | 1:0.5 5:0.5 1:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.044,"tr":2,"temper":"martial","attempt":0},
  "阿热勒": {"family":"steppe","motif":"2':1.5> 3':0.5 6:1 3':1 | 6:1 2:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.049,"tr":1,"temper":"martial","attempt":1},
  "昆屠": {"family":"steppe","motif":"3:1> 1':0.5 2':0.5 3':1 2':1 | 5:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.024,"tr":-1,"temper":"martial","attempt":0},
  "森布鲁特斯": {"family":"nile","motif":"6,:1.5> 7,:0.5 2:1 5:1 | 1':1.5 4:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.046,"tr":2,"temper":"martial","attempt":0},
  "达图尼斯": {"family":"nile","motif":"5:0.5> 3:0.5 5:1 6:1.5 2':0.5 | 4:1 7:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.042,"tr":1,"temper":"martial","attempt":0},
  "阿布拉托耶": {"family":"nile","motif":"1:1 2:1 1:2 | 3:1 4:1 1:2 |","lead":"pluck","answer":"flute","tempo":1.014,"tr":2,"temper":"statesman","attempt":2},
  "扎克尔纳斯": {"family":"nile","motif":"1:1.5> 7,:0.5 1:1 7,:1 | 4,:0.5 2:0.5 3:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.025,"tr":-1,"temper":"martial","attempt":0},
  "哈斯巴": {"family":"nile","motif":"1':1 7:1 1':2 | 2':1 7:1 6:2 |","lead":"bow","answer":"pluck","tempo":0.995,"tr":2,"temper":"statesman","attempt":0},
  "特科里德": {"family":"nile","motif":"1:1> 2:0.5 1:0.5 3:1 1:1 | 4:0.5 2:0.5 1:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.024,"tr":2,"temper":"martial","attempt":1},
  "瓦耶基耶": {"family":"nile","motif":"6:1.5 3:0.5 5:1 6:1 | 5:0.5 6:0.5 5:1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.964,"tr":1,"temper":"scholar","attempt":2},
  "阿曼尼耶": {"family":"nile","motif":"3:1 2:0.5 3:0.5 6:2~ | 5:2 1':2 |","lead":"flute2","answer":"pluck","tempo":0.941,"tr":-2,"temper":"scholar","attempt":0},
  "马蒂夫": {"family":"arabia","motif":"1:1> 2:0.5 4:0.5 3:1 7,:1 | 3:0.5 2:0.5 3:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.029,"tr":-1,"temper":"martial","attempt":0},
  "马西卡": {"family":"arabia","motif":"6,:1> 7,:1 6,:0.5 7,:0.5 6,:1 | 6,:0.5 6,:0.5 7,:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.047,"tr":0,"temper":"martial","attempt":0},
  "塞佩马津": {"family":"arabia","motif":"5:1.5> 4:0.5 6:1 2':1 | 3':1 5:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.043,"tr":2,"temper":"martial","attempt":0},
  "德雷斯特": {"family":"north","motif":"1:1> 3:0.5 1:0.5 7,:1 2:1 | 1:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.044,"tr":-2,"temper":"martial","attempt":1},
  "塔洛克": {"family":"north","motif":"1:0.75> 5,:0.25 2:1 3:2 | 7,:1.5 6,:0.5 1:2 |","lead":"bow","answer":"pluck","tempo":1.024,"tr":2,"temper":"martial","attempt":0},
  "艾利尔": {"family":"north","motif":"3:1.5> 4:0.5 5:1 2:1 | 7,:1.5 5,:0.5 1:2 |","lead":"brass1","answer":"pluck","tempo":1.042,"tr":2,"temper":"martial","attempt":2},
  "梅芙": {"family":"north","motif":"1:1.5 7,:0.5^ 6,:1 7,:1 | 3:2~ 1:2 |","lead":"flute2","answer":"pluck","tempo":0.965,"tr":2,"temper":"scholar","attempt":6},
  "卢格德": {"family":"north","motif":"3:0.5> 5:0.5 3:1 5:1.5 7:0.5 | 6:0.5 5:0.5 6:1 1':2 |","lead":"reed","answer":"pluck","tempo":1.031,"tr":1,"temper":"martial","attempt":1},
  "戈尔": {"family":"north","motif":"6,:0.75> 7,:0.25 2:1 5:2 | 1':0.5 5:0.5 1':1 6:2 |","lead":"bow","answer":"pluck","tempo":1.049,"tr":-1,"temper":"martial","attempt":0},
  "贝内": {"family":"north","motif":"6,:1> 6,:1 7,:0.5 1:0.5 6,:1 | 7,:1 1:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.046,"tr":2,"temper":"martial","attempt":0},
  "齐亚": {"family":"north","motif":"2:1 5:1^ 1':2 | 5:1 2:1 1:2 |","lead":"flute","answer":"pluck","tempo":0.996,"tr":1,"temper":"statesman","attempt":1},
  "纳托波鲁斯": {"family":"north","motif":"5:1.5> 6:0.5 4:1 7:1 | 1':0.5 2':0.5 4:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.056,"tr":-1,"temper":"martial","attempt":1},
  "德里尔吉萨": {"family":"north","motif":"1':0.5> 2':0.5 5:1 6:1.5 7:0.5 | 5:1.5 4:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.049,"tr":-1,"temper":"martial","attempt":0},
  "克尼瓦": {"family":"north","motif":"1:1.5> 7,:0.5 3:1 7,:1 | 5,:0.5 4,:0.5 3:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.057,"tr":1,"temper":"martial","attempt":0},
  "阿尔盖特": {"family":"north","motif":"6:1.5> 2':0.5 3':1 1':1 | 4:1 6:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.056,"tr":1,"temper":"martial","attempt":0},
  "贡特里克": {"family":"north","motif":"1:0.5> 5,:0.5 3:1 4:1.5 3:0.5 | 2:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.05,"tr":2,"temper":"martial","attempt":2},
  "加达里克": {"family":"north","motif":"5:1> 1':1 7:0.5 3':0.5 5:1 | 4:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.056,"tr":2,"temper":"martial","attempt":0},
  "巴塔里乌斯": {"family":"north","motif":"1:0.75> 7,:0.25 2:1 1:2 | 4:1 3:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.053,"tr":0,"temper":"martial","attempt":0},
  "塔尔布斯": {"family":"north","motif":"5,:1.5> 5,:0.5 5,:1 7,:1 | 5,:1.5 5,:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.048,"tr":2,"temper":"martial","attempt":0},
  "维尔德里克": {"family":"north","motif":"3:1> 2:0.5 5:0.5 6:1 2':1 | 3':1 3':1 1':2 |","lead":"reed","answer":"pluck","tempo":1.048,"tr":-1,"temper":"martial","attempt":0},
  "希尔迪蒙德": {"family":"north","motif":"1:0.5> 6,:0.5 7,:1 1:1.5 7,:0.5 | 1:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.052,"tr":-1,"temper":"martial","attempt":0},
  "克罗库斯": {"family":"north","motif":"3:0.75> 4:0.25 5:1 6:2 | 2':1 3':1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.028,"tr":0,"temper":"martial","attempt":0},
  "科提斯": {"family":"steppe","motif":"1':1.5> 3':0.5 1':1 5:1 | 2:0.5 6,:0.5 2:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.04,"tr":1,"temper":"martial","attempt":0},
  "法尔达诺": {"family":"steppe","motif":"5,:0.75> 5,:0.25 6,:1 3:2 | 5:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.023,"tr":-1,"temper":"martial","attempt":0},
  "佐尔提内": {"family":"steppe","motif":"6,:1> 6,:0.5 1:0.5 3:1 5:1 | 6:0.5 1':0.5 3:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.029,"tr":-1,"temper":"martial","attempt":0},
  "阿达拉克": {"family":"steppe","motif":"2':1.5> 5:0.5 6:1 1':1 | 2':1.5 3':0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.043,"tr":2,"temper":"martial","attempt":1},
  "伊宁提迈": {"family":"steppe","motif":"5:0.5> 1':0.5 3:1 1:1.5 5,:0.5 | 1:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.059,"tr":1,"temper":"martial","attempt":1},
  "巴达格": {"family":"steppe","motif":"1':0.75> 3':0.25 2':1 1':2 | 5:1 3:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.053,"tr":1,"temper":"martial","attempt":0},
  "绍阿斯普": {"family":"steppe","motif":"6,:0.75> 1:0.25 3:1 5:2 | 2':1.5 3':0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.06,"tr":-2,"temper":"martial","attempt":0},
  "内克坦": {"family":"north","motif":"1:0.75> 7,:0.25 1:1 3:2 | 2:1 1:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.029,"tr":2,"temper":"martial","attempt":1},
  "阿德加": {"family":"north","motif":"3:0.75> 2:0.25 7,:1 4,:2 | 2:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.058,"tr":-2,"temper":"martial","attempt":1},
  "皮帕": {"family":"north","motif":"1':1.5 7:0.5^ 6:1 7:1 | 1':0.5 7:0.5 6:1 6:2~ |","lead":"flute","answer":"pluck","tempo":0.972,"tr":-1,"temper":"scholar","attempt":1},
  "维杜阿留": {"family":"north","motif":"6,:0.75> 6,:0.25 2:1 6,:2 | 7,:1 6,:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.049,"tr":1,"temper":"martial","attempt":0},
  "斯帕迪奈": {"family":"steppe","motif":"1':1.5> 2':0.5 3':1 5:1 | 6:0.5 3':0.5 1':1 5:2 |","lead":"bow","answer":"pluck","tempo":1.035,"tr":2,"temper":"martial","attempt":0},
  "瓦旦": {"family":"nanhai","motif":"5,:1> 5,:0.5 5,:0.5 5,:1 5,:1 | 2:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.06,"tr":2,"temper":"martial","attempt":0},
  "尤干": {"family":"nanhai","motif":"5,:0.5> 6,:0.5 1:1 5:1.5 2':0.5 | 5:1.5 6:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.035,"tr":-2,"temper":"martial","attempt":0},
  "巴奈": {"family":"nanhai","motif":"1':1 6:1^ 1':1 2':0.5 3':0.5 | 5:1 6:3~ |","lead":"flute2","answer":"pluck","tempo":0.954,"tr":2,"temper":"scholar","attempt":0},
  "达利": {"family":"nanhai","motif":"1:1.5> 2:0.5 6:1 5:1 | 1':1 6:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.033,"tr":-2,"temper":"martial","attempt":0},
  "高定": {"family":"hua","motif":"6,:1.5> 6,:0.5 1:1 5:1 | 2':1 5:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.03,"tr":2,"temper":"martial","attempt":2},
  "冬逢": {"family":"hua","motif":"2':1.5> 1':0.5 5:1 6:1 | 3:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.03,"tr":0,"temper":"martial","attempt":2},
  "狼路": {"family":"hua","motif":"5,:0.5> 5,:0.5 6,:1 5,:1.5 2:0.5 | 5,:1.5 2:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.031,"tr":0,"temper":"martial","attempt":0},
  "弥马升": {"family":"wa","motif":"4:1 6:1 4:1 1':1 | 4:1 3:1 1':2 |","lead":"bow","answer":"pluck","tempo":0.987,"tr":2,"temper":"statesman","attempt":0},
  "武振熊": {"family":"wa","motif":"4,:1> 4,:1 4,:0.5 4,:0.5 7,:1 | 6,:1 4:3 |","lead":"reed","answer":"pluck","tempo":1.02,"tr":2,"temper":"martial","attempt":0},
  "吉备鸭别": {"family":"wa","motif":"4:0.5> 6:0.5 7:1 3':1.5 4:0.5 | 7,:1.5 3:0.5 4:2 |","lead":"reed","answer":"pluck","tempo":1.023,"tr":2,"temper":"martial","attempt":1},
  "羽白熊鹫": {"family":"wa","motif":"1':0.5> 3':0.5 6:1 1':1.5 7:0.5 | 4:1 7,:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.045,"tr":-2,"temper":"martial","attempt":0},
  "夏羽": {"family":"wa","motif":"7:0.5> 6:0.5 7:1 6:1.5 7:0.5 | 3:1 4:1 4:2 |","lead":"bow","answer":"pluck","tempo":1.049,"tr":-1,"temper":"martial","attempt":0},
  "荒田别": {"family":"wa","motif":"1':0.5> 3':0.5 6:1 1':1.5 4:0.5 | 1':1.5 7:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.057,"tr":2,"temper":"martial","attempt":0},
  "弟橘媛": {"family":"wa","motif":"1':1 3':0.5^ 4:0.5 6:2~ | 7:1 1':1 1':2 |","lead":"flute","answer":"pluck","tempo":0.97,"tr":-2,"temper":"scholar","attempt":0},
  "大中姬": {"family":"wa","motif":"1':2 3':1^ 4:1 | 3:1 7:1 4:1 6:1 |","lead":"flute","answer":"pluck","tempo":1.008,"tr":0,"temper":"statesman","attempt":0},
  "恩迪比斯": {"family":"nile","motif":"5:1> 4:1 5:0.5 3:0.5 4:1 | 6:0.5 4:0.5 5:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.024,"tr":-1,"temper":"martial","attempt":2},
  "法拉克森": {"family":"arabia","motif":"1:1> 2:1 4:0.5 7:0.5 1':1 | 5:0.5 4:0.5 3:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.06,"tr":0,"temper":"martial","attempt":0},
  "阿玛尼塔萨": {"family":"nile","motif":"1:1 7,:1^ 1:1 7,:0.5 1:0.5 | 5,:2~ 1:2 |","lead":"pluck4","answer":"flute","tempo":0.942,"tr":2,"temper":"scholar","attempt":4},
  "阿玛塔斯塔": {"family":"nile","motif":"1:1 2:1^ 3:1 2:1 | 1:1 7,:1 1:2 |","lead":"bow","answer":"pluck","tempo":0.983,"tr":2,"temper":"statesman","attempt":0},
  "朱士行": {"family":"hua","motif":"6:1 5:1 3:1 2:0.5 6,:0.5 | 1:0.5 6,:0.5 6,:1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.952,"tr":0,"temper":"scholar","attempt":1},
  "东国公主": {"family":"hua","motif":"1:1 3:0.5^ 1:0.5 6,:2~ | 1:1 6,:1 1:2 |","lead":"flute2","answer":"pluck","tempo":0.948,"tr":1,"temper":"scholar","attempt":0},
  "苏普丽雅": {"family":"oasis","motif":"1:2~ 7,:1^ 6,:1 | 7,:1 5,:1 1:2 |","lead":"flute2","answer":"pluck","tempo":0.957,"tr":0,"temper":"scholar","attempt":0},
  "定兴": {"family":"oasis","motif":"5:1 6:1 #4:1 5:1 | #4:1 5:1 #4:1 5:1 |","lead":"pluck","answer":"flute","tempo":0.999,"tr":-1,"temper":"statesman","attempt":4},
  "无叉罗": {"family":"oasis","motif":"2:1 3:0.5 #4:0.5 5:2~ | 1':0.5 6:0.5 3:1 1:2 |","lead":"flute2","answer":"pluck","tempo":0.944,"tr":-1,"temper":"scholar","attempt":3},
  "普拉布达玛": {"family":"indic","motif":"5:1 3:1^ 1:2 | 6,:1 7,:1 1:1 5:1 |","lead":"pluck","answer":"flute","tempo":1.008,"tr":0,"temper":"statesman","attempt":0},
  "罗珊娜": {"family":"indic","motif":"2:1.5 1:0.5^ 6,:1 1:1 | 2:1 3:1 1:2~ |","lead":"pluck4","answer":"flute","tempo":0.957,"tr":-2,"temper":"scholar","attempt":2},
  "巴戈法恩": {"family":"indic","motif":"3:0.75> 5:0.25 7:1 1':2 | 5:1.5 3:0.5 1':2 |","lead":"brass1","answer":"pluck","tempo":1.047,"tr":-2,"temper":"martial","attempt":0},
  "昙柯迦罗": {"family":"indic","motif":"7:1.5 1':0.5 2':1 7:1 | 6:1 5:3~ |","lead":"flute2","answer":"pluck","tempo":0.959,"tr":0,"temper":"scholar","attempt":0},
  "刘猛": {"family":"steppe","motif":"6:1> 1':1 2':0.5 3':0.5 1':1 | 2':0.5 1':0.5 5:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.045,"tr":-1,"temper":"martial","attempt":0},
  "沙漠汗": {"family":"steppe","motif":"3:1 6:0.5 1':0.5 2':2~ | 3':0.5 2':0.5 3':1 1':2 |","lead":"pluck4","answer":"flute","tempo":0.952,"tr":-1,"temper":"scholar","attempt":0},
  "窦氏": {"family":"steppe","motif":"2:1 1:1^ 2:1 5,:1 | 6,:1 2:1 1:2 |","lead":"flute","answer":"pluck","tempo":0.985,"tr":-1,"temper":"statesman","attempt":3},
  "天女": {"family":"steppe","motif":"6:2~ 5:1^ 3:1 | 5:0.5 1':0.5 2':1 5:2 |","lead":"flute2","answer":"pluck","tempo":0.963,"tr":-1,"temper":"scholar","attempt":1},
  "段日陆眷": {"family":"steppe","motif":"3:1.5> 5:0.5 3:1 5:1 | 1':1.5 6:0.5 1':2 |","lead":"bow","answer":"pluck","tempo":1.037,"tr":0,"temper":"martial","attempt":0},
  "慕容涉归": {"family":"steppe","motif":"6,:1> 6,:0.5 3:0.5 2:1 1:1 | 2:1 6,:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.046,"tr":1,"temper":"martial","attempt":0},
  "杜什法丽": {"family":"arabia","motif":"1:1 2:1^ 5:1 1':1 | 2':1 3':1 1':2 |","lead":"pluck","answer":"flute","tempo":1.012,"tr":0,"temper":"statesman","attempt":0},
  "沙尔玛特": {"family":"arabia","motif":"6:1 5:1^ 6:2 | 4:1 5:1 3:1 5:1 |","lead":"pluck","answer":"flute","tempo":1.014,"tr":-2,"temper":"statesman","attempt":6},
  "扎芭": {"family":"arabia","motif":"6:2~ 5:1^ 4:1 | 3:0.5 2:0.5 1:1 6:2 |","lead":"pluck4","answer":"flute","tempo":0.963,"tr":-1,"temper":"scholar","attempt":2},
  "拉卡什": {"family":"arabia","motif":"7:1 1':1^ 7:1 5:0.5 6:0.5 | 3:2~ 5:2 |","lead":"pluck4","answer":"flute","tempo":0.968,"tr":0,"temper":"scholar","attempt":2},
  "卡西尔": {"family":"arabia","motif":"7:1 1':0.5 7:0.5 2':2~ | 3':1 2':1 6:2 |","lead":"flute","answer":"pluck","tempo":0.948,"tr":0,"temper":"scholar","attempt":0},
  "奥塔西利娅": {"family":"roman","motif":"6:1.5 7:0.5^ 1':1 4:1 | 3:1 6:3 |","lead":"flute","answer":"pluck","tempo":1.014,"tr":-2,"temper":"statesman","attempt":0},
  "迪尔米德": {"family":"north","motif":"1:0.75> 4:0.25 7:1 1':2 | 3':1.5 3':0.5 1':2 |","lead":"reed","answer":"pluck","tempo":1.042,"tr":1,"temper":"martial","attempt":0},
  "格拉妮娅": {"family":"north","motif":"1:2~ 7,:1^ 1:1 | 2:0.5 3:0.5 1:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.961,"tr":-2,"temper":"scholar","attempt":1},
  "奥辛": {"family":"north","motif":"3:1 4:1 5:1 6:0.5 5:0.5 | 6:1 7:1 1':2~ |","lead":"pluck4","answer":"flute","tempo":0.963,"tr":-2,"temper":"scholar","attempt":2},
  "奥斯特哥塔": {"family":"north","motif":"7:1.5> 6:0.5 7:1 2':1 | 4:1 3:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.022,"tr":-2,"temper":"martial","attempt":0},
  "瓦卢布尔格": {"family":"north","motif":"5:2~ 6:1^ 5:1 | 6:0.5 4:0.5 5:1 5:2 |","lead":"flute","answer":"pluck","tempo":0.979,"tr":-1,"temper":"scholar","attempt":7},
  "扎林娜": {"family":"steppe","motif":"5:0.5> 1':0.5 5:1 3:1.5 5:0.5 | 3:1.5 2:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.056,"tr":-1,"temper":"martial","attempt":0},
  "赵氏贞": {"family":"nanhai","motif":"1:0.75> 2:0.25 6:1 1':2 | 2':0.5 1':0.5 3':1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.041,"tr":1,"temper":"martial","attempt":0},
  "赵国达": {"family":"nanhai","motif":"2':0.75> 6:0.25 3:1 1:2 | 2:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.024,"tr":0,"temper":"martial","attempt":0},
  "柳叶": {"family":"nanhai","motif":"5:1 6:0.5^ 3':0.5 5:2~ | 1':1 6:1 5:2 |","lead":"pluck4","answer":"flute","tempo":0.968,"tr":1,"temper":"scholar","attempt":0},
  "康泰": {"family":"hua","motif":"1':2~ 2':1 1':1 | 3':0.5 5:0.5 2:1 5:2 |","lead":"flute","answer":"pluck","tempo":0.951,"tr":-2,"temper":"scholar","attempt":1},
  "康僧会": {"family":"indic","motif":"6:1 5:1 #4:1 3:0.5 #4:0.5 | 5:1 6:1 5:2~ |","lead":"flute","answer":"pluck","tempo":0.97,"tr":0,"temper":"scholar","attempt":2},
  "玛尼梅加莱": {"family":"indic","motif":"2:2~ #4:1^ 3:1 | #4:0.5 5:0.5 #4:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.967,"tr":0,"temper":"scholar","attempt":2},
  "玛达维": {"family":"indic","motif":"1':1.5 #4:0.5^ 5:1 3:1 | #4:0.5 3:0.5 2:1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.947,"tr":2,"temper":"scholar","attempt":1},
  "科瓦兰": {"family":"indic","motif":"3:1> 6:0.5 7:0.5 2':1 3':1 | 3':1.5 7:0.5 1':2 |","lead":"reed","answer":"pluck","tempo":1.047,"tr":2,"temper":"martial","attempt":1},
  "鲁德拉达拉": {"family":"indic","motif":"5:1 7:1^ 1':2 | 7:2 5:2 |","lead":"bow","answer":"pluck","tempo":1.007,"tr":0,"temper":"statesman","attempt":2},
  "霍兰泽姆": {"family":"persia","motif":"7:1.5 2':0.5^ 6:1 1':1 | 7:2 5:2 |","lead":"bow","answer":"pluck","tempo":1.008,"tr":-2,"temper":"statesman","attempt":1},
  "阿杜娜希德": {"family":"persia","motif":"1:1 2:0.5^ 1:0.5 7,:2~ | 6,:0.5 5,:0.5 4,:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.975,"tr":2,"temper":"scholar","attempt":0},
  "卡尔提尔": {"family":"persia","motif":"6:2~ 1':1 7:1 | 2':0.5 3':0.5 5:1 5:2 |","lead":"pluck4","answer":"flute","tempo":0.948,"tr":2,"temper":"scholar","attempt":6},
  "霍尔米兹德": {"family":"persia","motif":"1:0.75> 7,:0.25 1:1 5,:2 | 4,:1.5 1:0.5 1:2 |","lead":"bow","answer":"pluck","tempo":1.034,"tr":-2,"temper":"martial","attempt":0},
  "公孙渊": {"family":"hua","motif":"2':1 5:1 6:1 1':0.5 2':0.5 | 1':2~ 6:2 |","lead":"flute","answer":"pluck","tempo":0.973,"tr":1,"temper":"scholar","attempt":3},
  "卑衍": {"family":"hua","motif":"6,:0.5> 1:0.5 6,:1 6,:1.5 2:0.5 | 1:1.5 6,:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.021,"tr":2,"temper":"martial","attempt":0},
  "慕贞": {"family":"han3","motif":"1:1.5 3:0.5^ 5:1 3:1 | 1':1 6:1 2:1 1:1 |","lead":"pluck","answer":"flute","tempo":0.985,"tr":-1,"temper":"statesman","attempt":0},
  "好仇": {"family":"han3","motif":"1:2 2:1^ 3:1 | 5:1 6:1 2':1 1':1 |","lead":"pluck","answer":"flute","tempo":1.003,"tr":-2,"temper":"statesman","attempt":0},
  "依虑": {"family":"han3","motif":"2:1 6,:1 1:1 6,:1 | 1:2 1:2 |","lead":"pluck","answer":"flute","tempo":0.993,"tr":-2,"temper":"statesman","attempt":0},
  "佩尔佩图阿": {"family":"roman","motif":"1':1 4:1^ 3:1 4:0.5 5:0.5 | 6:0.5 5:0.5 4:1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.972,"tr":-1,"temper":"scholar","attempt":0},
  "波鲁克斯": {"family":"roman","motif":"7:1 1':1 5:1 1':0.5 7:0.5 | 6:1 6:3~ |","lead":"pluck4","answer":"flute","tempo":0.962,"tr":-2,"temper":"scholar","attempt":1},
  "巴拉特斯": {"family":"arabia","motif":"1:2~ 2:1 1:1 | 7,:0.5 3:0.5 2:1 1:2 |","lead":"flute","answer":"pluck","tempo":0.979,"tr":0,"temper":"scholar","attempt":2},
  "蕾吉娜": {"family":"north","motif":"3:1.5 1:0.5^ 2:1 1:1 | 7,:1 4,:1 3:1 1:1 |","lead":"bow","answer":"pluck","tempo":1.009,"tr":-2,"temper":"statesman","attempt":1},
  "伊利拉森": {"family":"arabia","motif":"1':0.75> 2':0.25 3':1 1':2 | 2':1 3':1 6:2 |","lead":"reed","answer":"pluck","tempo":1.059,"tr":0,"temper":"martial","attempt":0},
  "瓦格尼约": {"family":"north","motif":"1:0.75> 2:0.25 4:1 5:2 | 6:1.5 2':0.5 1':2 |","lead":"bow","answer":"pluck","tempo":1.022,"tr":2,"temper":"martial","attempt":0},
  "尼提约": {"family":"north","motif":"1:0.75> 5,:0.25 4,:1 5,:2 | 7,:1 4,:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.057,"tr":1,"temper":"martial","attempt":0},
  "拉古泽瓦": {"family":"north","motif":"5,:1> 6,:1 2:0.5 1:0.5 3:1 | 5:1 2:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.057,"tr":-1,"temper":"martial","attempt":0},
  "五十迹手": {"family":"wa","motif":"1':1 3':1 6:1 4:1 | 1:1 1:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.013,"tr":2,"temper":"statesman","attempt":2},
  "熊鳄": {"family":"wa","motif":"1':1> 4:0.5 6:0.5 3':1 4:1 | 1:1 1:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.023,"tr":2,"temper":"martial","attempt":0},
  "曹丕": {"family":"hua","motif":"6:1.5 1':0.5 6:1 1':1 | 6:1 1':1 6:2 |","lead":"pluck","answer":"flute","tempo":0.995,"tr":1,"temper":"statesman","attempt":0},
  "曹彰": {"family":"hua","motif":"1:1> 6,:1 1:0.5 3:0.5 1':1 | 3':0.5 2':0.5 6:1 1':2 |","lead":"reed","answer":"pluck","tempo":1.023,"tr":-2,"temper":"martial","attempt":0},
  "曹植": {"family":"hua","motif":"2':1 3':1 5:1 6:0.5 2:0.5 | 3:1 6:3~ |","lead":"flute","answer":"pluck","tempo":0.953,"tr":0,"temper":"scholar","attempt":1},
  "曹昂": {"family":"hua","motif":"3:1> 5:0.5 3:0.5 5:1 6:1 | 3':1 1':3 |","lead":"brass1","answer":"pluck","tempo":1.024,"tr":-1,"temper":"martial","attempt":1},
  "曹纯": {"family":"hua","motif":"3:0.5> 2:0.5 3:1 1':1.5 2':0.5 | 3':1 6:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.038,"tr":0,"temper":"martial","attempt":0},
  "曹休": {"family":"hua","motif":"1':1> 3':1 2':0.5 3':0.5 6:1 | 3':1 5:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.023,"tr":-2,"temper":"martial","attempt":0},
  "曹真": {"family":"hua","motif":"1:1.5> 5:0.5 3:1 1':1 | 3':1 3':1 1':2 |","lead":"bow","answer":"pluck","tempo":1.052,"tr":2,"temper":"martial","attempt":0},
  "曹爽": {"family":"hua","motif":"5:1.5 6:0.5 3:1 5:1 | 1':1 6:1 5:1 5:1 |","lead":"bow","answer":"pluck","tempo":0.996,"tr":2,"temper":"statesman","attempt":0},
  "曹叡": {"family":"hua","motif":"2:1.5 5:0.5 2:1 1:1 | 6,:1 1:3~ |","lead":"flute","answer":"pluck","tempo":0.955,"tr":-1,"temper":"scholar","attempt":0},
  "曹髦": {"family":"hua","motif":"3:1 1':1 2':1 3':0.5 3':0.5 | 2':1 3':1 1':2~ |","lead":"flute2","answer":"pluck","tempo":0.977,"tr":-2,"temper":"scholar","attempt":2},
  "夏侯尚": {"family":"hua","motif":"1':0.75> 3':0.25 2':1 3':2 | 1':1 2':1 5:2 |","lead":"reed","answer":"pluck","tempo":1.039,"tr":2,"temper":"martial","attempt":0},
  "夏侯玄": {"family":"hua","motif":"1:1 2:1 3:1 2:0.5 6,:0.5 | 1:1 1:3~ |","lead":"pluck4","answer":"flute","tempo":0.957,"tr":1,"temper":"scholar","attempt":0},
  "夏侯霸": {"family":"hua","motif":"6:1> 2':0.5 3':0.5 1':1 5:1 | 3:1.5 6:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.056,"tr":-1,"temper":"martial","attempt":1},
  "夏侯楙": {"family":"hua","motif":"5:2 2':1 1':1 | 2':1 6:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.009,"tr":1,"temper":"statesman","attempt":3},
  "卞夫人": {"family":"hua","motif":"1':1 3':1^ 2':1 3':1 | 6:1 5:3 |","lead":"flute","answer":"pluck","tempo":1.019,"tr":-1,"temper":"statesman","attempt":1},
  "甄氏": {"family":"hua","motif":"2':1.5 3':0.5^ 5:1 6:1 | 1':0.5 6:0.5 3:1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.968,"tr":2,"temper":"scholar","attempt":5},
  "郭女王": {"family":"hua","motif":"3:1 5:1^ 1':1 2':0.5 5:0.5 | 6:1 5:1 1':2~ |","lead":"flute2","answer":"pluck","tempo":0.948,"tr":2,"temper":"scholar","attempt":9},
  "伏寿": {"family":"hua","motif":"1:1 2:1^ 6,:2 | 5,:1 3:1 1:2 |","lead":"flute","answer":"pluck","tempo":1.019,"tr":2,"temper":"statesman","attempt":0},
  "陈群": {"family":"hua","motif":"2:2 3:1 5:1 | 2':1 6:1 1:2 |","lead":"pluck","answer":"flute","tempo":1.013,"tr":2,"temper":"statesman","attempt":1},
  "刘晔": {"family":"hua","motif":"1':1 2':0.5 6:0.5 1':2~ | 6:0.5 5:0.5 3:1 6:2 |","lead":"pluck4","answer":"flute","tempo":0.961,"tr":0,"temper":"scholar","attempt":2},
  "蒋济": {"family":"hua","motif":"1':1 3':0.5 2':0.5 3':2~ | 5:1 3:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.974,"tr":2,"temper":"scholar","attempt":0},
  "董昭": {"family":"hua","motif":"1':1 2':0.5 1':0.5 6:2~ | 1':1 3':1 6:2 |","lead":"flute","answer":"pluck","tempo":0.956,"tr":0,"temper":"scholar","attempt":1},
  "毛玠": {"family":"hua","motif":"2:1 6,:1 1:1 2:1 | 6,:1 1:3 |","lead":"pluck","answer":"flute","tempo":1.015,"tr":-1,"temper":"statesman","attempt":5},
  "任峻": {"family":"hua","motif":"6:1.5 1':0.5 3':1 2':1 | 1':1 5:1 6:1 5:1 |","lead":"bow","answer":"pluck","tempo":1.016,"tr":1,"temper":"statesman","attempt":0},
  "枣祗": {"family":"hua","motif":"2':1 5:1 6:2 | 5:1 3:1 6:2 |","lead":"pluck","answer":"flute","tempo":1.007,"tr":-1,"temper":"statesman","attempt":3},
  "韩浩": {"family":"hua","motif":"5:0.75> 2:0.25 1:1 3:2 | 2:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.044,"tr":1,"temper":"martial","attempt":1},
  "史涣": {"family":"hua","motif":"3:0.5> 1:0.5 3:1 5:1.5 6:0.5 | 1':1.5 6:0.5 1:2 |","lead":"bow","answer":"pluck","tempo":1.022,"tr":2,"temper":"martial","attempt":3},
  "吕虔": {"family":"hua","motif":"3:0.75> 1:0.25 6,:1 2:2 | 5,:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.041,"tr":1,"temper":"martial","attempt":1},
  "朱灵": {"family":"hua","motif":"1:1.5> 6,:0.5 2:1 6,:1 | 1:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.056,"tr":2,"temper":"martial","attempt":0},
  "刘延": {"family":"hua","motif":"3:1> 5:1 1':0.5 3:0.5 5:1 | 3:0.5 2:0.5 3:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.021,"tr":0,"temper":"martial","attempt":0},
  "刘馥": {"family":"hua","motif":"6:2 3:1 5:1 | 3:1 1':1 2':1 6:1 |","lead":"bow","answer":"pluck","tempo":1.019,"tr":0,"temper":"statesman","attempt":1},
  "温恢": {"family":"hua","motif":"6:2 5:1 3:1 | 1:2 5:2 |","lead":"pluck","answer":"flute","tempo":0.989,"tr":0,"temper":"statesman","attempt":1},
  "梁习": {"family":"hua","motif":"6:1.5 1':0.5 6:1 3:1 | 1':1 5:1 2:1 6:1 |","lead":"pluck","answer":"flute","tempo":0.996,"tr":0,"temper":"statesman","attempt":0},
  "张既": {"family":"hua","motif":"2':1 3':1 2':2 | 6:1 5:1 6:2 |","lead":"flute","answer":"pluck","tempo":1.006,"tr":-2,"temper":"statesman","attempt":0},
  "贾逵": {"family":"hua","motif":"6:1 3':1 5:2 | 3:2 6:2 |","lead":"flute","answer":"pluck","tempo":1.002,"tr":0,"temper":"statesman","attempt":0},
  "杜畿": {"family":"hua","motif":"2':1 3':1 2':1 1':1 | 3':1 2':1 1':1 6:1 |","lead":"pluck","answer":"flute","tempo":0.992,"tr":2,"temper":"statesman","attempt":1},
  "郑浑": {"family":"hua","motif":"2:1 1:1 5:2 | 2:1 1:3 |","lead":"pluck","answer":"flute","tempo":0.985,"tr":-2,"temper":"statesman","attempt":6},
  "赵俨": {"family":"hua","motif":"3:1.5 2:0.5 1:1 3:1 | 2:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.014,"tr":-1,"temper":"statesman","attempt":1},
  "裴潜": {"family":"hua","motif":"1':1 6:1 3':1 5:1 | 2:1 6:3 |","lead":"bow","answer":"pluck","tempo":0.996,"tr":-1,"temper":"statesman","attempt":1},
  "杜袭": {"family":"hua","motif":"6:2 2':1 3':1 | 5:1 3:1 1:1 6:1 |","lead":"bow","answer":"pluck","tempo":1.007,"tr":-2,"temper":"statesman","attempt":0},
  "李通": {"family":"hua","motif":"5,:0.5> 5,:0.5 5,:1 5,:1.5 2:0.5 | 5,:1.5 5,:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.026,"tr":-1,"temper":"martial","attempt":1},
  "严象": {"family":"hua","motif":"2':2 3':1 2':1 | 5:1 6:1 5:1 6:1 |","lead":"bow","answer":"pluck","tempo":1.015,"tr":0,"temper":"statesman","attempt":1},
  "田畴": {"family":"hua","motif":"1':1 6:1 2':1 6:0.5 3:0.5 | 5:0.5 3:0.5 2:1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.972,"tr":0,"temper":"scholar","attempt":0},
  "鲜于辅": {"family":"hua","motif":"6:0.75> 2':0.25 1':1 5:2 | 2':1.5 1':0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.045,"tr":-2,"temper":"martial","attempt":0},
  "崔琰": {"family":"hua","motif":"1':1 6:1 5:2 | 1:1 6,:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.006,"tr":-1,"temper":"statesman","attempt":0},
  "王粲": {"family":"hua","motif":"6:1 5:1 2:1 3:0.5 5:0.5 | 3:1 2:1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.941,"tr":-1,"temper":"scholar","attempt":5},
  "陈琳": {"family":"hua","motif":"1':2~ 2':1 6:1 | 1':1 2':1 5:2 |","lead":"flute","answer":"pluck","tempo":0.946,"tr":2,"temper":"scholar","attempt":1},
  "阮瑀": {"family":"hua","motif":"5:1 3:1 5:1 3:0.5 5:0.5 | 1:0.5 6,:0.5 5,:1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.951,"tr":1,"temper":"scholar","attempt":7},
  "刘桢": {"family":"hua","motif":"1:1 6,:1 1:1 2:0.5 1:0.5 | 5:0.5 3:0.5 5:1 1:2~ |","lead":"flute2","answer":"pluck","tempo":0.946,"tr":1,"temper":"scholar","attempt":1},
  "杨修": {"family":"hua","motif":"5:1 3:1 2:1 1:0.5 2:0.5 | 6,:1 1:1 5:2~ |","lead":"flute2","answer":"pluck","tempo":0.943,"tr":1,"temper":"scholar","attempt":3},
  "祢衡": {"family":"hua","motif":"6:1.5 1':0.5 3':1 1':1 | 2':2~ 6:2 |","lead":"flute2","answer":"pluck","tempo":0.94,"tr":0,"temper":"scholar","attempt":4},
  "桓阶": {"family":"hua","motif":"2:1 3:0.5 5:0.5 6:2~ | 1':0.5 6:0.5 5:1 1:2 |","lead":"flute","answer":"pluck","tempo":0.971,"tr":-2,"temper":"scholar","attempt":0},
  "郭淮": {"family":"hua","motif":"2':1 3':0.5 2':0.5 3':2~ | 5:1 6:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.971,"tr":-1,"temper":"scholar","attempt":3},
  "郝昭": {"family":"hua","motif":"6:1 1':0.5 2':0.5 1':2~ | 6:0.5 1':0.5 2':1 6:2 |","lead":"pluck4","answer":"flute","tempo":0.941,"tr":0,"temper":"scholar","attempt":0},
  "王双": {"family":"hua","motif":"2':0.75> 6:0.25 1':1 6:2 | 2:1 6,:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.048,"tr":-2,"temper":"martial","attempt":2},
  "费曜": {"family":"hua","motif":"2':1> 3':1 1':0.5 5:0.5 6:1 | 3:1.5 2:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.055,"tr":1,"temper":"martial","attempt":0},
  "孙礼": {"family":"hua","motif":"3:1> 6,:1 1:0.5 6,:0.5 3:1 | 6:1 3:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.045,"tr":2,"temper":"martial","attempt":0},
  "田豫": {"family":"hua","motif":"1':1.5 2':0.5 5:1 3:1 | 6:0.5 2:0.5 1:1 5:2~ |","lead":"flute2","answer":"pluck","tempo":0.952,"tr":1,"temper":"scholar","attempt":4},
  "牵招": {"family":"hua","motif":"1':1 2':1 1':1 5:0.5 6:0.5 | 5:1 5:3~ |","lead":"pluck4","answer":"flute","tempo":0.961,"tr":-2,"temper":"scholar","attempt":4},
  "苏则": {"family":"hua","motif":"1:1.5 2:0.5 3:1 1':1 | 2':1 3':1 1':2 |","lead":"flute","answer":"pluck","tempo":0.999,"tr":-1,"temper":"statesman","attempt":0},
  "辛毗": {"family":"hua","motif":"2:2~ 3:1 5:1 | 3:0.5 5:0.5 3:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.947,"tr":2,"temper":"scholar","attempt":1},
  "高堂隆": {"family":"hua","motif":"2':1.5 1':0.5 5:1 3:1 | 6:1 5:1 1:1 6:1 |","lead":"pluck","answer":"flute","tempo":1.004,"tr":1,"temper":"statesman","attempt":1},
  "高柔": {"family":"hua","motif":"2:2 1:1 2:1 | 3:1 1:3 |","lead":"pluck","answer":"flute","tempo":1.019,"tr":-2,"temper":"statesman","attempt":1},
  "司马朗": {"family":"hua","motif":"1':1.5 3':0.5 5:1 3:1 | 2:1 5:3 |","lead":"flute","answer":"pluck","tempo":1.02,"tr":-2,"temper":"statesman","attempt":0},
  "孙资": {"family":"hua","motif":"2':1.5 3':0.5 5:1 6:1 | 2':1 1':1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.948,"tr":1,"temper":"scholar","attempt":1},
  "马钧": {"family":"hua","motif":"1':1 2':1 3':1 6:0.5 5:0.5 | 3:2~ 5:2 |","lead":"flute2","answer":"pluck","tempo":0.951,"tr":0,"temper":"scholar","attempt":0},
  "张机": {"family":"hua","motif":"1':1 3':1 6:1 1':0.5 6:0.5 | 5:0.5 3:0.5 2:1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.953,"tr":2,"temper":"scholar","attempt":5},
  "王叔和": {"family":"hua","motif":"1':1 2':1 3':1 5:0.5 3:0.5 | 5:1 1:1 5:2~ |","lead":"flute","answer":"pluck","tempo":0.967,"tr":0,"temper":"scholar","attempt":0},
  "管辂": {"family":"hua","motif":"1':1.5 6:0.5 5:1 2:1 | 3:0.5 1:0.5 6,:1 6:2~ |","lead":"flute","answer":"pluck","tempo":0.968,"tr":-2,"temper":"scholar","attempt":1},
  "杜夔": {"family":"hua","motif":"1:1.5 2:0.5 1:1 2:1 | 5,:2~ 1:2 |","lead":"flute","answer":"pluck","tempo":0.962,"tr":1,"temper":"scholar","attempt":0},
  "刘劭": {"family":"hua","motif":"5:2~ 2':1 3':1 | 1':0.5 2':0.5 3':1 5:2 |","lead":"flute","answer":"pluck","tempo":0.978,"tr":-2,"temper":"scholar","attempt":2},
  "杨阜": {"family":"hua","motif":"2':1 1':0.5 6:0.5 1':2~ | 2':2 6:2 |","lead":"pluck4","answer":"flute","tempo":0.964,"tr":1,"temper":"scholar","attempt":0},
  "赵昂": {"family":"hua","motif":"3:1 5:0.5 3:0.5 2:2~ | 3:1 2:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.966,"tr":1,"temper":"scholar","attempt":1},
  "王异": {"family":"hua","motif":"1':1.5 3:0.5^ 5:1 3:1 | 5:1 5:3~ |","lead":"flute2","answer":"pluck","tempo":0.955,"tr":-2,"temper":"scholar","attempt":6},
  "庞淯": {"family":"hua","motif":"5:1.5 6:0.5 1':1 2':1 | 6:1 5:3 |","lead":"flute","answer":"pluck","tempo":0.981,"tr":1,"temper":"statesman","attempt":0},
  "庞娥亲": {"family":"hua","motif":"2':1> 3':0.5 5:0.5 1':1 3:1 | 6:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.026,"tr":1,"temper":"martial","attempt":0},
  "姜叙": {"family":"hua","motif":"5,:1> 6,:1 5,:0.5 2:0.5 6:1 | 2:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.035,"tr":-2,"temper":"martial","attempt":0},
  "韦康": {"family":"hua","motif":"1':2 3:1 5:1 | 6:1 1':1 2':1 6:1 |","lead":"pluck","answer":"flute","tempo":1.007,"tr":2,"temper":"statesman","attempt":0},
  "王凌": {"family":"hua","motif":"5:2~ 6:1 1':1 | 2':0.5 3':0.5 1':1 5:2 |","lead":"flute","answer":"pluck","tempo":0.946,"tr":0,"temper":"scholar","attempt":0},
  "毌丘俭": {"family":"hua","motif":"2:1.5 3:0.5 1':1 6:1 | 3:2~ 1:2 |","lead":"pluck4","answer":"flute","tempo":0.956,"tr":1,"temper":"scholar","attempt":3},
  "诸葛诞": {"family":"hua","motif":"3:1.5 1':0.5 2':1 1':1 | 3':1 6:1 1:2~ |","lead":"flute2","answer":"pluck","tempo":0.967,"tr":0,"temper":"scholar","attempt":3},
  "文钦": {"family":"hua","motif":"3:0.75> 5:0.25 2':1 1':2 | 3':1 3':1 1':2 |","lead":"bow","answer":"pluck","tempo":1.03,"tr":2,"temper":"martial","attempt":0},
  "文鸯": {"family":"hua","motif":"3:1> 5:0.5 3:0.5 5:1 1':1 | 6:0.5 3:0.5 2:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.033,"tr":1,"temper":"martial","attempt":2},
  "令狐愚": {"family":"hua","motif":"5:1 2:0.5 6,:0.5 5,:2 | 5,:1 5:3~ |","lead":"pluck4","answer":"flute","tempo":0.956,"tr":1,"temper":"scholar","attempt":0},
  "司马师": {"family":"hua","motif":"1':2~ 6:1 5:1 | 3:0.5 2:0.5 3:1 5:2 |","lead":"flute","answer":"pluck","tempo":0.976,"tr":-1,"temper":"scholar","attempt":1},
  "司马昭": {"family":"hua","motif":"2':1 3':1 6:1 1':0.5 6:0.5 | 5:1 6:3~ |","lead":"flute","answer":"pluck","tempo":0.967,"tr":-2,"temper":"scholar","attempt":2},
  "司马孚": {"family":"hua","motif":"2:1.5 3:0.5 2:1 1:1 | 5:1 3:1 1:2 |","lead":"bow","answer":"pluck","tempo":0.992,"tr":2,"temper":"statesman","attempt":1},
  "司马望": {"family":"hua","motif":"1':1 3':1 2':1 6:0.5 1':0.5 | 6:1 1':1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.966,"tr":1,"temper":"scholar","attempt":0},
  "司马伷": {"family":"hua","motif":"1:2 3:1 2:1 | 6:1 5:1 1:2 |","lead":"flute","answer":"pluck","tempo":1.007,"tr":2,"temper":"statesman","attempt":3},
  "司马炎": {"family":"hua","motif":"1':1 6:1 1':2 | 6:1 2':1 6:2 |","lead":"pluck","answer":"flute","tempo":0.986,"tr":0,"temper":"statesman","attempt":7},
  "张春华": {"family":"hua","motif":"6:1.5 3:0.5^ 6:1 5:1 | 6:0.5 1':0.5 6:1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.975,"tr":1,"temper":"scholar","attempt":5},
  "王元姬": {"family":"hua","motif":"6:1 5:1^ 6:1 1':0.5 2':0.5 | 5:1 5:3~ |","lead":"flute2","answer":"pluck","tempo":0.97,"tr":-1,"temper":"scholar","attempt":1},
  "辛宪英": {"family":"hua","motif":"1':1.5 3':0.5^ 5:1 1':1 | 2':1 1':1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.979,"tr":-1,"temper":"scholar","attempt":1},
  "陈泰": {"family":"hua","motif":"3:1 5:0.5 3:0.5 2:2~ | 3:2 1':2 |","lead":"flute2","answer":"pluck","tempo":0.967,"tr":2,"temper":"scholar","attempt":1},
  "王昶": {"family":"hua","motif":"2':1 3':1 6:1 1':0.5 2':0.5 | 3':1 6:1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.945,"tr":0,"temper":"scholar","attempt":2},
  "王基": {"family":"hua","motif":"1:2~ 6,:1 1:1 | 3:1 5:1 1':2 |","lead":"pluck4","answer":"flute","tempo":0.976,"tr":0,"temper":"scholar","attempt":1},
  "胡质": {"family":"hua","motif":"6:1 3':1 1':2 | 6:1 5:3 |","lead":"flute","answer":"pluck","tempo":1.006,"tr":1,"temper":"statesman","attempt":0},
  "徐邈": {"family":"hua","motif":"5:1.5 6:0.5 5:1 1:1 | 3:1 5:3 |","lead":"pluck","answer":"flute","tempo":0.982,"tr":-1,"temper":"statesman","attempt":1},
  "州泰": {"family":"hua","motif":"6:2~ 5:1 3:1 | 5:0.5 6:0.5 1':1 5:2 |","lead":"pluck4","answer":"flute","tempo":0.941,"tr":-1,"temper":"scholar","attempt":4},
  "石苞": {"family":"hua","motif":"1':2 5:1 1:1 | 6,:1 1:1 2:1 5:1 |","lead":"flute","answer":"pluck","tempo":1.015,"tr":-1,"temper":"statesman","attempt":0},
  "陈骞": {"family":"hua","motif":"2':1 3':0.5 5:0.5 6:2~ | 1':0.5 3:0.5 1':1 6:2 |","lead":"pluck4","answer":"flute","tempo":0.961,"tr":0,"temper":"scholar","attempt":1},
  "胡奋": {"family":"hua","motif":"6:1> 3':0.5 5:0.5 2':1 1':1 | 6:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.036,"tr":-1,"temper":"martial","attempt":0},
  "胡烈": {"family":"hua","motif":"1:1.5> 5:0.5 3:1 1':1 | 2':1.5 1':0.5 1':2 |","lead":"brass1","answer":"pluck","tempo":1.031,"tr":-2,"temper":"martial","attempt":0},
  "王濬": {"family":"hua","motif":"6:2~ 1':1 2':1 | 6:1 1':1 5:2 |","lead":"flute","answer":"pluck","tempo":0.947,"tr":2,"temper":"scholar","attempt":0},
  "王浑": {"family":"hua","motif":"3:1.5 2:0.5 5,:1 2:1 | 6,:2 1:2 |","lead":"bow","answer":"pluck","tempo":0.99,"tr":2,"temper":"statesman","attempt":1},
  "羊祜": {"family":"hua","motif":"1':1 3:1 5:1 2:1 | 3:1 5:1 5:2 |","lead":"bow","answer":"pluck","tempo":0.987,"tr":0,"temper":"statesman","attempt":0},
  "杜预": {"family":"hua","motif":"6:1 1':0.5 2':0.5 6:2~ | 5:2 5:2 |","lead":"flute","answer":"pluck","tempo":0.966,"tr":-2,"temper":"scholar","attempt":1},
  "贾充": {"family":"hua","motif":"6:1 1':1 3':2 | 6:1 2:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.013,"tr":1,"temper":"statesman","attempt":1},
  "裴秀": {"family":"hua","motif":"1':1 6:1 1':1 2':0.5 3':0.5 | 2':2~ 6:2 |","lead":"flute","answer":"pluck","tempo":0.972,"tr":2,"temper":"scholar","attempt":0},
  "荀勖": {"family":"hua","motif":"1:1 6,:1 3:1 5:0.5 6:0.5 | 5:1 1':3~ |","lead":"flute","answer":"pluck","tempo":0.978,"tr":-2,"temper":"scholar","attempt":1},
  "卫瓘": {"family":"hua","motif":"1':1 6:1 5:1 3:0.5 6,:0.5 | 1:0.5 3:0.5 2:1 5:2~ |","lead":"flute2","answer":"pluck","tempo":0.943,"tr":-1,"temper":"scholar","attempt":3},
  "张华": {"family":"hua","motif":"2':2~ 6:1 1':1 | 2':0.5 1':0.5 6:1 6:2 |","lead":"pluck4","answer":"flute","tempo":0.945,"tr":1,"temper":"scholar","attempt":0},
  "马隆": {"family":"hua","motif":"1':1 2':0.5 1':0.5 5:2 | 3:1 6:3~ |","lead":"flute2","answer":"pluck","tempo":0.978,"tr":-1,"temper":"scholar","attempt":1},
  "师纂": {"family":"hua","motif":"1:0.75> 2:0.25 3:1 5:2 | 1:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.036,"tr":-1,"temper":"martial","attempt":0},
  "庞会": {"family":"hua","motif":"1:1> 2:1 6:0.5 1':0.5 6:1 | 3':1.5 3':0.5 1':2 |","lead":"reed","answer":"pluck","tempo":1.036,"tr":2,"temper":"martial","attempt":0},
  "牵弘": {"family":"hua","motif":"2':0.5> 5:0.5 6:1 1':1.5 5:0.5 | 3:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.036,"tr":-2,"temper":"martial","attempt":0},
  "钟会": {"family":"hua","motif":"2':1 3':0.5 5:0.5 3:2~ | 2:1 1:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.961,"tr":0,"temper":"scholar","attempt":0},
  "钟毓": {"family":"hua","motif":"2:1 5,:1 6,:1 3:1 | 5:1 3:1 1:2 |","lead":"pluck","answer":"flute","tempo":1.01,"tr":2,"temper":"statesman","attempt":3},
  "傅嘏": {"family":"hua","motif":"2:1 1:1 3:1 2:0.5 3:0.5 | 2:0.5 1:0.5 6,:1 1:2~ |","lead":"flute2","answer":"pluck","tempo":0.971,"tr":1,"temper":"scholar","attempt":3},
  "卢毓": {"family":"hua","motif":"3:1.5 2:0.5 3:1 5:1 | 3:1 1':1 1':2 |","lead":"pluck","answer":"flute","tempo":1.004,"tr":-1,"temper":"statesman","attempt":0},
  "何晏": {"family":"hua","motif":"3:1 6,:0.5 1:0.5 6,:2 | 5,:1 1:3~ |","lead":"flute2","answer":"pluck","tempo":0.974,"tr":0,"temper":"scholar","attempt":1},
  "桓范": {"family":"hua","motif":"3:2~ 5:1 2':1 | 3':2 1':2 |","lead":"flute2","answer":"pluck","tempo":0.95,"tr":0,"temper":"scholar","attempt":0},
  "阮籍": {"family":"hua","motif":"3:1 5:0.5 2':0.5 3':2~ | 3':0.5 3':0.5 3':1 1':2 |","lead":"pluck4","answer":"flute","tempo":0.94,"tr":-2,"temper":"scholar","attempt":0},
  "嵇康": {"family":"hua","motif":"6:1 1':1 3':1 5:0.5 3:0.5 | 2:0.5 3:0.5 1:1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.959,"tr":1,"temper":"scholar","attempt":0},
  "山涛": {"family":"hua","motif":"1':1.5 5:0.5 3:1 1':1 | 5:1 5:3 |","lead":"pluck","answer":"flute","tempo":1.013,"tr":1,"temper":"statesman","attempt":0},
  "刘徽": {"family":"hua","motif":"2':1 3':0.5 1':0.5 6:2~ | 5:2 6:2 |","lead":"flute2","answer":"pluck","tempo":0.977,"tr":-1,"temper":"scholar","attempt":2},
  "皇甫谧": {"family":"hua","motif":"3:2 1':1 3':1 | 3':1 1':3~ |","lead":"flute","answer":"pluck","tempo":0.942,"tr":1,"temper":"scholar","attempt":1},
  "诸葛绪": {"family":"hua","motif":"6:1> 1':1 3':0.5 1':0.5 3:1 | 1':1.5 6:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.043,"tr":0,"temper":"martial","attempt":1},
  "王颀": {"family":"hua","motif":"3:0.5> 1':0.5 5:1 1':1.5 2':0.5 | 3':1 3':1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.041,"tr":2,"temper":"martial","attempt":0},
  "张政": {"family":"hua","motif":"6:1 1':1 2':1 3':1 | 5:1 6:1 1':1 6:1 |","lead":"bow","answer":"pluck","tempo":1.018,"tr":1,"temper":"statesman","attempt":0},
  "许仪": {"family":"hua","motif":"1':1> 3':0.5 1':0.5 3:1 6:1 | 2':1 3':1 5:2 |","lead":"bow","answer":"pluck","tempo":1.021,"tr":-2,"temper":"martial","attempt":1},
  "张虎": {"family":"hua","motif":"5,:1> 6,:1 1:0.5 6,:0.5 2:1 | 5:1 6:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.037,"tr":-2,"temper":"martial","attempt":0},
  "乐綝": {"family":"hua","motif":"3:1.5> 6,:0.5 2:1 1:1 | 2:1.5 5,:0.5 1:2 |","lead":"reed","answer":"pluck","tempo":1.059,"tr":-2,"temper":"martial","attempt":1},
  "司马骏": {"family":"hua","motif":"1:1 2:1 3:1 5:1 | 6:1 1':1 1':2 |","lead":"flute","answer":"pluck","tempo":1.005,"tr":1,"temper":"statesman","attempt":1},
  "唐彬": {"family":"hua","motif":"6,:0.5> 6,:0.5 1:1 6,:1.5 3:0.5 | 2:1.5 6,:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.053,"tr":-2,"temper":"martial","attempt":0},
  "王祥": {"family":"hua","motif":"5:2 6:1 2:1 | 5:1 2':1 1':1 5:1 |","lead":"bow","answer":"pluck","tempo":1,"tr":0,"temper":"statesman","attempt":3},
  "蒋班": {"family":"hua","motif":"1':1 5:0.5 6:0.5 2:2~ | 3:1 2:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.979,"tr":0,"temper":"scholar","attempt":0},
  "袁涣": {"family":"hua","motif":"1':2 6:1 1':1 | 3':1 6:1 5:1 5:1 |","lead":"bow","answer":"pluck","tempo":1.017,"tr":1,"temper":"statesman","attempt":0},
  "牛金": {"family":"hua","motif":"6,:0.5> 1:0.5 2:1 3:1.5 5:0.5 | 1:1 3:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.056,"tr":1,"temper":"martial","attempt":2},
  "刘禅": {"family":"hua","motif":"1':1 6:1 3':2 | 5:1 6:1 6:2 |","lead":"pluck","answer":"flute","tempo":0.999,"tr":2,"temper":"statesman","attempt":0},
  "刘封": {"family":"hua","motif":"2':1> 6:1 5:0.5 3:0.5 5:1 | 6:1 3:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.06,"tr":-2,"temper":"martial","attempt":0},
  "刘谌": {"family":"hua","motif":"1:1 6,:1 3:2 | 1':1 1':3 |","lead":"bow","answer":"pluck","tempo":0.99,"tr":0,"temper":"statesman","attempt":1},
  "诸葛瞻": {"family":"hua","motif":"1:1.5 6,:0.5 1:1 6,:1 | 2:2 1:2 |","lead":"pluck","answer":"flute","tempo":1.006,"tr":-2,"temper":"statesman","attempt":0},
  "诸葛尚": {"family":"hua","motif":"5,:0.5> 6,:0.5 1:1 2:1.5 1:0.5 | 3:0.5 1:0.5 5,:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.038,"tr":2,"temper":"martial","attempt":0},
  "诸葛乔": {"family":"hua","motif":"6:1.5 1':0.5 2':1 5:1 | 3:1 6,:1 6,:1 6:1 |","lead":"bow","answer":"pluck","tempo":0.987,"tr":-2,"temper":"statesman","attempt":1},
  "黄夫人": {"family":"hua","motif":"1':1 6:1^ 1':1 3':0.5 2':0.5 | 1':1 5:3~ |","lead":"flute2","answer":"pluck","tempo":0.971,"tr":1,"temper":"scholar","attempt":0},
  "伊籍": {"family":"hua","motif":"2':1.5 3':0.5 1':1 5:1 | 3:2 6:2 |","lead":"pluck","answer":"flute","tempo":0.984,"tr":0,"temper":"statesman","attempt":1},
  "陈到": {"family":"hua","motif":"6,:0.75> 6,:0.25 2:1 5:2 | 6:1.5 1':0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.042,"tr":-1,"temper":"martial","attempt":0},
  "廖化": {"family":"hua","motif":"3:1> 5:0.5 6:0.5 5:1 3:1 | 1:1.5 3:0.5 1:2 |","lead":"brass1","answer":"pluck","tempo":1.021,"tr":2,"temper":"martial","attempt":1},
  "向朗": {"family":"hua","motif":"6:1 1':1 3:1 5:1 | 6:1 6:3 |","lead":"flute","answer":"pluck","tempo":1.01,"tr":1,"temper":"statesman","attempt":0},
  "向宠": {"family":"hua","motif":"1':1 6:1 1':1 6:0.5 2:0.5 | 1:2~ 6:2 |","lead":"flute2","answer":"pluck","tempo":0.962,"tr":-1,"temper":"scholar","attempt":0},
  "费祎": {"family":"hua","motif":"1':1 6:1 2':1 3':1 | 5:1 6:3 |","lead":"pluck","answer":"flute","tempo":0.98,"tr":1,"temper":"statesman","attempt":0},
  "董允": {"family":"hua","motif":"2':1.5 6:0.5 1':1 2':1 | 3':1 1':1 6:2 |","lead":"flute","answer":"pluck","tempo":0.993,"tr":-1,"temper":"statesman","attempt":1},
  "董和": {"family":"hua","motif":"5:1 3:1 1':1 6:1 | 5:1 5:3 |","lead":"bow","answer":"pluck","tempo":0.986,"tr":1,"temper":"statesman","attempt":0},
  "李严": {"family":"hua","motif":"3:1.5 6,:0.5 5,:1 6,:1 | 5,:1 1:3~ |","lead":"flute","answer":"pluck","tempo":0.941,"tr":-2,"temper":"scholar","attempt":0},
  "杨仪": {"family":"hua","motif":"2':1.5 1':0.5 6:1 3:1 | 5:0.5 6:0.5 5:1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.956,"tr":1,"temper":"scholar","attempt":2},
  "邓芝": {"family":"hua","motif":"6:2 1':1 3:1 | 2:1 6,:1 6:2 |","lead":"flute","answer":"pluck","tempo":1.005,"tr":2,"temper":"statesman","attempt":0},
  "张翼": {"family":"hua","motif":"5:1.5> 1:0.5 5,:1 2:1 | 3:1.5 5:0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.055,"tr":0,"temper":"martial","attempt":0},
  "张嶷": {"family":"hua","motif":"1:0.75> 6,:0.25 2:1 5,:2 | 6,:0.5 1:0.5 3:1 1':2 |","lead":"reed","answer":"pluck","tempo":1.033,"tr":-2,"temper":"martial","attempt":0},
  "马忠": {"family":"hua","motif":"6:1.5 1':0.5 2':1 3':1 | 1':1 2':1 5:2 |","lead":"flute","answer":"pluck","tempo":0.982,"tr":1,"temper":"statesman","attempt":1},
  "李恢": {"family":"hua","motif":"5:1 1:0.5 2:0.5 1:2~ | 2:1 6:1 5:2 |","lead":"flute","answer":"pluck","tempo":0.941,"tr":1,"temper":"scholar","attempt":2},
  "吕凯": {"family":"hua","motif":"5:1 6:1 3':2 | 1':1 2':1 5:2 |","lead":"flute","answer":"pluck","tempo":0.994,"tr":2,"temper":"statesman","attempt":1},
  "张裔": {"family":"hua","motif":"5:1 6:1 3':2 | 5:1 6:1 3:1 5:1 |","lead":"bow","answer":"pluck","tempo":0.982,"tr":-1,"temper":"statesman","attempt":1},
  "吴班": {"family":"hua","motif":"1':1> 3:1 5:0.5 6:0.5 2':1 | 5:0.5 3:0.5 5:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.027,"tr":-1,"temper":"martial","attempt":0},
  "冯习": {"family":"hua","motif":"1:1> 6,:1 5,:0.5 2:0.5 5:1 | 3:0.5 1:0.5 5,:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.039,"tr":1,"temper":"martial","attempt":0},
  "陈式": {"family":"hua","motif":"1:1> 6,:0.5 3:0.5 5:1 3:1 | 5:1.5 1':0.5 1:2 |","lead":"reed","answer":"pluck","tempo":1.036,"tr":0,"temper":"martial","attempt":0},
  "傅肜": {"family":"hua","motif":"1:1> 3:1 6:0.5 1':0.5 3':1 | 3':1.5 3':0.5 1':2 |","lead":"bow","answer":"pluck","tempo":1.056,"tr":1,"temper":"martial","attempt":1},
  "傅佥": {"family":"hua","motif":"5:1.5> 1':0.5 5:1 2':1 | 3':0.5 2':0.5 1':1 5:2 |","lead":"reed","answer":"pluck","tempo":1.037,"tr":1,"temper":"martial","attempt":1},
  "关兴": {"family":"hua","motif":"6:1.5> 1':0.5 6:1 1':1 | 3':1.5 2':0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.046,"tr":0,"temper":"martial","attempt":1},
  "张苞": {"family":"hua","motif":"1:0.75> 5,:0.25 1:1 3:2 | 2:0.5 3:0.5 6,:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.055,"tr":1,"temper":"martial","attempt":0},
  "赵统": {"family":"hua","motif":"5,:0.75> 1:0.25 6,:1 5,:2 | 2:1 5,:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.055,"tr":2,"temper":"martial","attempt":0},
  "赵广": {"family":"hua","motif":"6,:1> 6,:1 1:0.5 6,:0.5 1:1 | 6,:1.5 6,:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.052,"tr":0,"temper":"martial","attempt":0},
  "句扶": {"family":"hua","motif":"1:1.5> 6,:0.5 1:1 3:1 | 5:0.5 6:0.5 5:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.05,"tr":-1,"temper":"martial","attempt":1},
  "宗预": {"family":"hua","motif":"6:1 5:1 6:1 3':1 | 2':1 1':1 6:2 |","lead":"pluck","answer":"flute","tempo":0.994,"tr":2,"temper":"statesman","attempt":0},
  "秦宓": {"family":"hua","motif":"6:1 5:1 1':1 6:0.5 3':0.5 | 5:0.5 3:0.5 1':1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.965,"tr":-1,"temper":"scholar","attempt":7},
  "谯周": {"family":"hua","motif":"1:1 2:1 3:1 5:0.5 6:0.5 | 1':0.5 6:0.5 5:1 1:2~ |","lead":"flute2","answer":"pluck","tempo":0.959,"tr":-1,"temper":"scholar","attempt":1},
  "郤正": {"family":"hua","motif":"5:2~ 1:1 6,:1 | 5,:0.5 6,:0.5 1:1 5:2 |","lead":"flute","answer":"pluck","tempo":0.967,"tr":2,"temper":"scholar","attempt":6},
  "陈震": {"family":"hua","motif":"6:2 2':1 3':1 | 6:1 3':1 6:2 |","lead":"pluck","answer":"flute","tempo":0.99,"tr":0,"temper":"statesman","attempt":0},
  "陈祗": {"family":"hua","motif":"1:1 2:1 3:2 | 5:1 3:1 1':2 |","lead":"pluck","answer":"flute","tempo":0.988,"tr":2,"temper":"statesman","attempt":2},
  "黄皓": {"family":"hua","motif":"3:2 1':1 6:1 | 2:1 1:3~ |","lead":"pluck4","answer":"flute","tempo":0.966,"tr":1,"temper":"scholar","attempt":0},
  "霍弋": {"family":"hua","motif":"1':1 6:1 5:1 6:0.5 1':0.5 | 6:2~ 6:2 |","lead":"pluck4","answer":"flute","tempo":0.943,"tr":2,"temper":"scholar","attempt":1},
  "罗宪": {"family":"hua","motif":"3:1.5 5:0.5 6:1 3':1 | 3':0.5 2':0.5 1':1 1':2~ |","lead":"pluck4","answer":"flute","tempo":0.95,"tr":0,"temper":"scholar","attempt":7},
  "柳隐": {"family":"hua","motif":"1:1.5> 6,:0.5 2:1 6:1 | 2':0.5 3':0.5 1':1 1':2 |","lead":"reed","answer":"pluck","tempo":1.038,"tr":2,"temper":"martial","attempt":0},
  "胡济": {"family":"hua","motif":"6:2 1':1 6:1 | 1':1 5:3 |","lead":"pluck","answer":"flute","tempo":0.995,"tr":-1,"temper":"statesman","attempt":5},
  "蒋斌": {"family":"hua","motif":"5:0.75> 3:0.25 5:1 6:2 | 3':0.5 2':0.5 1':1 5:2 |","lead":"bow","answer":"pluck","tempo":1.038,"tr":-1,"temper":"martial","attempt":1},
  "蒋舒": {"family":"hua","motif":"6:0.75> 5:0.25 3:1 5:2 | 3:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.034,"tr":-2,"temper":"martial","attempt":0},
  "董厥": {"family":"hua","motif":"1':1 6:1 5:2 | 3:1 5:1 3:1 6:1 |","lead":"bow","answer":"pluck","tempo":1.002,"tr":0,"temper":"statesman","attempt":1},
  "黄崇": {"family":"hua","motif":"6:1 1':0.5 6:0.5 3:2 | 5:1 5:3~ |","lead":"flute2","answer":"pluck","tempo":0.949,"tr":2,"temper":"scholar","attempt":0},
  "高翔": {"family":"hua","motif":"1:0.5> 3:0.5 2:1 5:1.5 6:0.5 | 5:1 3:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.039,"tr":2,"temper":"martial","attempt":0},
  "王连": {"family":"hua","motif":"6:2 1':1 5:1 | 2':1 6:1 5:1 5:1 |","lead":"pluck","answer":"flute","tempo":1.012,"tr":0,"temper":"statesman","attempt":1},
  "杨洪": {"family":"hua","motif":"1:2 5,:1 6,:1 | 1:1 2:1 3:1 1:1 |","lead":"bow","answer":"pluck","tempo":1.018,"tr":1,"temper":"statesman","attempt":0},
  "彭羕": {"family":"hua","motif":"6:1.5 3':0.5 2':1 3':1 | 5:1 6:3~ |","lead":"flute","answer":"pluck","tempo":0.953,"tr":-2,"temper":"scholar","attempt":3},
  "费诗": {"family":"hua","motif":"1:1 6,:1 5,:1 6,:1 | 2:2 1:2 |","lead":"flute","answer":"pluck","tempo":0.994,"tr":0,"temper":"statesman","attempt":0},
  "郭攸之": {"family":"hua","motif":"2':2 1':1 3:1 | 2:1 3:1 5:1 6:1 |","lead":"flute","answer":"pluck","tempo":1.017,"tr":2,"temper":"statesman","attempt":0},
  "蒲元": {"family":"hua","motif":"3:1 5:1 3:1 2:0.5 5,:0.5 | 3:2~ 1:2 |","lead":"pluck4","answer":"flute","tempo":0.974,"tr":2,"temper":"scholar","attempt":0},
  "陈寿": {"family":"hua","motif":"2':1 3':1 1':1 2':0.5 5:0.5 | 3:2~ 6:2 |","lead":"flute","answer":"pluck","tempo":0.97,"tr":1,"temper":"scholar","attempt":3},
  "李密": {"family":"hua","motif":"2:2 5:1 6:1 | 1':1 1':3~ |","lead":"pluck4","answer":"flute","tempo":0.974,"tr":-2,"temper":"scholar","attempt":3},
  "孟琰": {"family":"hua","motif":"2':0.5> 6:0.5 1':1 2':1.5 6:0.5 | 2':0.5 5:0.5 3:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.048,"tr":1,"temper":"martial","attempt":0},
  "爨习": {"family":"hua","motif":"6:1 3:1 6:1 5:1 | 2':2 5:2 |","lead":"bow","answer":"pluck","tempo":1.008,"tr":-2,"temper":"statesman","attempt":0},
  "雍闿": {"family":"hua","motif":"6:2~ 1':1 3:1 | 1':0.5 3':0.5 2':1 5:2 |","lead":"flute2","answer":"pluck","tempo":0.945,"tr":1,"temper":"scholar","attempt":0},
  "朱褒": {"family":"hua","motif":"1:1.5> 5:0.5 2:1 3:1 | 2:1 5,:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.029,"tr":-2,"temper":"martial","attempt":0},
  "孙权": {"family":"hua","motif":"6:1 2':1 1':1 6:1 | 3':1 6:1 6:2 |","lead":"pluck","answer":"flute","tempo":1,"tr":1,"temper":"statesman","attempt":8},
  "孙翊": {"family":"hua","motif":"2':1> 3':0.5 5:0.5 2':1 6:1 | 1':1.5 6:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.034,"tr":0,"temper":"martial","attempt":0},
  "孙瑜": {"family":"hua","motif":"6,:1> 3:1 5:0.5 2:0.5 3:1 | 6,:0.5 1:0.5 6,:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.045,"tr":2,"temper":"martial","attempt":0},
  "孙皎": {"family":"hua","motif":"1':1> 3':0.5 6:0.5 5:1 2':1 | 3':1 5:3 |","lead":"bow","answer":"pluck","tempo":1.057,"tr":1,"temper":"martial","attempt":1},
  "孙奂": {"family":"hua","motif":"6,:0.5> 2:0.5 5:1 6:1.5 1':0.5 | 3:1.5 1:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.057,"tr":1,"temper":"martial","attempt":0},
  "孙韶": {"family":"hua","motif":"3:1.5> 5:0.5 1':1 3':1 | 2':1 5:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.055,"tr":-2,"temper":"martial","attempt":0},
  "孙桓": {"family":"hua","motif":"3:1> 1:0.5 5:0.5 1:1 3:1 | 6:0.5 5:0.5 3:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.028,"tr":2,"temper":"martial","attempt":0},
  "孙登": {"family":"hua","motif":"6:1 2:1 5:1 3:1 | 5:1 6:1 5:2 |","lead":"bow","answer":"pluck","tempo":0.994,"tr":2,"temper":"statesman","attempt":0},
  "孙和": {"family":"hua","motif":"5:1.5 3:0.5 5:1 2':1 | 5:1 2:1 5:2 |","lead":"flute","answer":"pluck","tempo":0.98,"tr":2,"temper":"statesman","attempt":3},
  "孙亮": {"family":"hua","motif":"2:2~ 1:1 6,:1 | 5,:1 3:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.944,"tr":-2,"temper":"scholar","attempt":0},
  "孙休": {"family":"hua","motif":"6:2~ 5:1 1':1 | 2':0.5 3':0.5 2':1 5:2 |","lead":"pluck4","answer":"flute","tempo":0.952,"tr":-2,"temper":"scholar","attempt":5},
  "孙皓": {"family":"hua","motif":"2:1 1:1 2:1 3:0.5 5:0.5 | 6:0.5 5:0.5 6:1 1:2~ |","lead":"flute","answer":"pluck","tempo":0.958,"tr":1,"temper":"scholar","attempt":0},
  "孙峻": {"family":"hua","motif":"1:1> 2:0.5 1:0.5 6,:1 1:1 | 6,:1 1:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.029,"tr":-2,"temper":"martial","attempt":0},
  "孙綝": {"family":"hua","motif":"1':1.5 5:0.5 3:1 1':1 | 6:1 1':1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.946,"tr":0,"temper":"scholar","attempt":0},
  "孙静": {"family":"hua","motif":"1':1 5:0.5 6:0.5 5:2~ | 6:2 6:2 |","lead":"pluck4","answer":"flute","tempo":0.966,"tr":1,"temper":"scholar","attempt":6},
  "孙贲": {"family":"hua","motif":"3:1.5> 1:0.5 3:1 5:1 | 3:0.5 2:0.5 6,:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.048,"tr":-2,"temper":"martial","attempt":0},
  "吴景": {"family":"hua","motif":"3:1.5> 1:0.5 2:1 6:1 | 5:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.032,"tr":-1,"temper":"martial","attempt":0},
  "吴夫人": {"family":"hua","motif":"1':1 6:0.5^ 1':0.5 2':2~ | 1':2 6:2 |","lead":"flute","answer":"pluck","tempo":0.97,"tr":1,"temper":"scholar","attempt":11},
  "孙夫人": {"family":"hua","motif":"3:1> 6,:0.5 3:0.5 1:1 3:1 | 1:1 6,:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.054,"tr":-2,"temper":"martial","attempt":0},
  "大乔": {"family":"hua","motif":"3:1 2:1^ 1:1 6,:0.5 1:0.5 | 6,:0.5 1:0.5 6,:1 1:2~ |","lead":"flute2","answer":"pluck","tempo":0.968,"tr":2,"temper":"scholar","attempt":0},
  "小乔": {"family":"hua","motif":"6:1 1':1^ 6:1 5:0.5 1:0.5 | 2:1 3:1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.971,"tr":0,"temper":"scholar","attempt":0},
  "步练师": {"family":"hua","motif":"3:2 6:1^ 1':1 | 6:2 1:2 |","lead":"flute","answer":"pluck","tempo":0.987,"tr":0,"temper":"statesman","attempt":2},
  "孙鲁班": {"family":"hua","motif":"1':1 2':0.5^ 3':0.5 5:2~ | 3:1 5:1 5:2 |","lead":"flute","answer":"pluck","tempo":0.945,"tr":-2,"temper":"scholar","attempt":3},
  "徐氏": {"family":"hua","motif":"3:1 5:1^ 3:1 5:0.5 3:0.5 | 1:0.5 6,:0.5 1:1 1:2~ |","lead":"flute2","answer":"pluck","tempo":0.946,"tr":2,"temper":"scholar","attempt":0},
  "张纮": {"family":"hua","motif":"6:1.5 5:0.5 3:1 5:1 | 1':1 5:3 |","lead":"bow","answer":"pluck","tempo":1.017,"tr":1,"temper":"statesman","attempt":3},
  "诸葛瑾": {"family":"hua","motif":"1':1 5:1 3:2 | 5:1 6:1 6:2 |","lead":"bow","answer":"pluck","tempo":0.999,"tr":2,"temper":"statesman","attempt":0},
  "诸葛恪": {"family":"hua","motif":"5:1.5 6:0.5 1':1 3':1 | 5:0.5 2':0.5 5:1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.969,"tr":2,"temper":"scholar","attempt":3},
  "顾雍": {"family":"hua","motif":"5:1 1:1 6,:2 | 2:1 3:1 1':1 5:1 |","lead":"flute","answer":"pluck","tempo":1.011,"tr":0,"temper":"statesman","attempt":3},
  "顾谭": {"family":"hua","motif":"2':1.5 5:0.5 6:1 2':1 | 6:1 1':1 2':1 6:1 |","lead":"pluck","answer":"flute","tempo":1.004,"tr":-1,"temper":"statesman","attempt":1},
  "阚泽": {"family":"hua","motif":"3:1 5:0.5 6:0.5 1':2~ | 3':1 2':1 1':2 |","lead":"pluck4","answer":"flute","tempo":0.976,"tr":0,"temper":"scholar","attempt":2},
  "张温": {"family":"hua","motif":"6:1 5:0.5 2':0.5 6:2~ | 5:0.5 3:0.5 5:1 5:2 |","lead":"flute","answer":"pluck","tempo":0.963,"tr":1,"temper":"scholar","attempt":0},
  "张承": {"family":"hua","motif":"1:2 3:1 5:1 | 6:1 2':1 1':1 1':1 |","lead":"bow","answer":"pluck","tempo":1.007,"tr":-2,"temper":"statesman","attempt":3},
  "董袭": {"family":"hua","motif":"5,:1> 5,:0.5 2:0.5 1:1 3:1 | 6,:1 5,:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.028,"tr":2,"temper":"martial","attempt":0},
  "陈武": {"family":"hua","motif":"5,:1.5> 5,:0.5 6,:1 1:1 | 6,:0.5 5,:0.5 5,:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.03,"tr":1,"temper":"martial","attempt":0},
  "陈表": {"family":"hua","motif":"3:1 5:0.5 6:0.5 1':2~ | 3:0.5 5:0.5 3:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.943,"tr":-2,"temper":"scholar","attempt":0},
  "凌操": {"family":"hua","motif":"1:1.5> 2:0.5 6,:1 1:1 | 3:1 2:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.025,"tr":-1,"temper":"martial","attempt":0},
  "贺齐": {"family":"hua","motif":"6:1.5> 5:0.5 6:1 2':1 | 6:1.5 2':0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.058,"tr":1,"temper":"martial","attempt":0},
  "吕范": {"family":"hua","motif":"2':1 1':1 3':1 5:1 | 6:1 6:3 |","lead":"pluck","answer":"flute","tempo":1.016,"tr":-1,"temper":"statesman","attempt":1},
  "全琮": {"family":"hua","motif":"1:1> 6,:1 3:0.5 6:0.5 1':1 | 2':1.5 1':0.5 1':2 |","lead":"brass1","answer":"pluck","tempo":1.047,"tr":2,"temper":"martial","attempt":1},
  "全怿": {"family":"hua","motif":"1:1> 2:0.5 3:0.5 5:1 1':1 | 2':1 6:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.037,"tr":0,"temper":"martial","attempt":0},
  "徐盛": {"family":"hua","motif":"1:0.75> 3:0.25 1':1 2':2 | 3':1 3':1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.04,"tr":1,"temper":"martial","attempt":0},
  "潘璋": {"family":"hua","motif":"6:0.75> 2':0.25 5:1 2':2 | 3':0.5 5:0.5 1:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.047,"tr":2,"temper":"martial","attempt":0},
  "丁奉": {"family":"hua","motif":"5,:0.5> 5,:0.5 1:1 3:1.5 5:0.5 | 3:0.5 1':0.5 6:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.059,"tr":-1,"temper":"martial","attempt":0},
  "朱然": {"family":"hua","motif":"6:1 3':1 5:1 3:0.5 2:0.5 | 1:0.5 6,:0.5 5,:1 5:2~ |","lead":"flute","answer":"pluck","tempo":0.977,"tr":2,"temper":"scholar","attempt":0},
  "朱桓": {"family":"hua","motif":"3:0.75> 2:0.25 5,:1 6,:2 | 2:0.5 1:0.5 5,:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.055,"tr":-2,"temper":"martial","attempt":0},
  "朱异": {"family":"hua","motif":"5:0.75> 3:0.25 2:1 5:2 | 1':0.5 3:0.5 2:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.045,"tr":-1,"temper":"martial","attempt":1},
  "朱绩": {"family":"hua","motif":"1:0.5> 6,:0.5 5,:1 2:1.5 1:0.5 | 2:1 5:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.051,"tr":1,"temper":"martial","attempt":0},
  "吕据": {"family":"hua","motif":"1:1> 3:1 5:0.5 1':0.5 3':1 | 6:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.027,"tr":1,"temper":"martial","attempt":0},
  "骆统": {"family":"hua","motif":"6:1 1':1 3':1 5:1 | 2':1 1':1 6:1 6:1 |","lead":"bow","answer":"pluck","tempo":0.996,"tr":-2,"temper":"statesman","attempt":2},
  "朱据": {"family":"hua","motif":"2':2 3':1 1':1 | 2':1 3':1 2':1 6:1 |","lead":"flute","answer":"pluck","tempo":0.985,"tr":0,"temper":"statesman","attempt":0},
  "潘濬": {"family":"hua","motif":"3:1 1:1 5:1 6:1 | 5:2 1:2 |","lead":"flute","answer":"pluck","tempo":1.008,"tr":0,"temper":"statesman","attempt":2},
  "钟离牧": {"family":"hua","motif":"2':1 5:0.5 6:0.5 1':2 | 2':1 6:3~ |","lead":"pluck4","answer":"flute","tempo":0.979,"tr":-2,"temper":"scholar","attempt":1},
  "陆抗": {"family":"hua","motif":"6:1 5:1 2':1 5:0.5 1':0.5 | 6:1 5:1 6:2~ |","lead":"flute","answer":"pluck","tempo":0.95,"tr":-1,"temper":"scholar","attempt":7},
  "是仪": {"family":"hua","motif":"1:2 2:1 1:1 | 3:1 1':1 6:1 1:1 |","lead":"pluck","answer":"flute","tempo":1.019,"tr":-2,"temper":"statesman","attempt":3},
  "胡综": {"family":"hua","motif":"5:1 6:1 3':1 2':0.5 3':0.5 | 5:0.5 3:0.5 5:1 5:2~ |","lead":"flute2","answer":"pluck","tempo":0.969,"tr":-1,"temper":"scholar","attempt":0},
  "留赞": {"family":"hua","motif":"5:1.5> 1':0.5 3':1 5:1 | 1':1.5 5:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.044,"tr":-2,"temper":"martial","attempt":0},
  "唐咨": {"family":"hua","motif":"1':1.5> 2':0.5 3':1 5:1 | 2':1.5 1':0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.048,"tr":2,"temper":"martial","attempt":0},
  "卫温": {"family":"hua","motif":"2':0.75> 3':0.25 6:1 3':2 | 5:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.026,"tr":0,"temper":"martial","attempt":0},
  "周鲂": {"family":"hua","motif":"1':2~ 3:1 2:1 | 6,:0.5 6,:0.5 3:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.95,"tr":1,"temper":"scholar","attempt":2},
  "周处": {"family":"hua","motif":"5:1> 2':1 1':0.5 3':0.5 5:1 | 1':1.5 2':0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.039,"tr":0,"temper":"martial","attempt":0},
  "韦昭": {"family":"hua","motif":"1':1.5 2':0.5 6:1 5:1 | 6:2 6:2 |","lead":"pluck","answer":"flute","tempo":0.99,"tr":1,"temper":"statesman","attempt":9},
  "张悌": {"family":"hua","motif":"6:1 3':1 5:1 6:0.5 5:0.5 | 3:2~ 6:2 |","lead":"flute2","answer":"pluck","tempo":0.948,"tr":-1,"temper":"scholar","attempt":3},
  "步阐": {"family":"hua","motif":"3:0.5> 2:0.5 3:1 1:1.5 3:0.5 | 1':0.5 5:0.5 2':1 1':2 |","lead":"reed","answer":"pluck","tempo":1.022,"tr":1,"temper":"martial","attempt":0},
  "陶璜": {"family":"hua","motif":"6:1.5 1':0.5 6:1 3:1 | 2:2~ 5:2 |","lead":"pluck4","answer":"flute","tempo":0.955,"tr":-1,"temper":"scholar","attempt":3},
  "赵达": {"family":"hua","motif":"2:2 1:1 6,:1 | 5,:1 1:3~ |","lead":"flute2","answer":"pluck","tempo":0.958,"tr":2,"temper":"scholar","attempt":0},
  "葛玄": {"family":"hua","motif":"5:1 6:1 3':1 6:0.5 1':0.5 | 3':0.5 2':0.5 1':1 5:2~ |","lead":"flute","answer":"pluck","tempo":0.942,"tr":-1,"temper":"scholar","attempt":6},
  "祖郎": {"family":"hua","motif":"6,:0.5> 6,:0.5 6,:1 1:1.5 6,:0.5 | 6,:1.5 2:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.02,"tr":1,"temper":"martial","attempt":0},
  "费栈": {"family":"hua","motif":"6:0.75> 1':0.25 6:1 5:2 | 2':0.5 1':0.5 6:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.026,"tr":1,"temper":"martial","attempt":0},
  "诸葛靓": {"family":"hua","motif":"5:0.75> 6:0.25 3:1 2:2 | 1:1 5,:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.03,"tr":1,"temper":"martial","attempt":3},
  "濮阳兴": {"family":"hua","motif":"2:1 6:1 2':2 | 3':1 3':1 3':1 1':1 |","lead":"flute","answer":"pluck","tempo":0.99,"tr":-2,"temper":"statesman","attempt":0},
  "张布": {"family":"hua","motif":"2':0.75> 6:0.25 5:1 6:2 | 3:0.5 6,:0.5 6,:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.035,"tr":1,"temper":"martial","attempt":0},
  "华覈": {"family":"hua","motif":"1':1 3':1 1':1 6:1 | 2:2 6:2 |","lead":"flute","answer":"pluck","tempo":1.013,"tr":-2,"temper":"statesman","attempt":5},
  "沈莹": {"family":"hua","motif":"1:1.5> 6,:0.5 3:1 5:1 | 1:0.5 2:0.5 1:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.051,"tr":-1,"temper":"martial","attempt":0},
  "吾彦": {"family":"hua","motif":"5:1.5> 2:0.5 1:1 5:1 | 6:1 2:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.039,"tr":1,"temper":"martial","attempt":0},
  "孙邵": {"family":"hua","motif":"6:2 2':1 1':1 | 2':1 1':1 2':1 6:1 |","lead":"bow","answer":"pluck","tempo":0.987,"tr":-1,"temper":"statesman","attempt":1},
  "薛莹": {"family":"hua","motif":"2:1 3:1 2:1 1:0.5 6,:0.5 | 2:1 1:1 1:2~ |","lead":"pluck4","answer":"flute","tempo":0.957,"tr":-1,"temper":"scholar","attempt":4},
  "全端": {"family":"hua","motif":"3:1> 6,:0.5 1:0.5 3:1 1':1 | 3':0.5 6:0.5 5:1 1':2 |","lead":"reed","answer":"pluck","tempo":1.035,"tr":1,"temper":"martial","attempt":0},
  "陈宫": {"family":"hua","motif":"1:1 6,:0.5 1:0.5 2:2~ | 1:1 2:1 1:2 |","lead":"flute2","answer":"pluck","tempo":0.97,"tr":2,"temper":"scholar","attempt":11},
  "王允": {"family":"hua","motif":"3:1 2:1 1:1 2:0.5 3:0.5 | 5:1 3:1 1:2~ |","lead":"flute2","answer":"pluck","tempo":0.976,"tr":-2,"temper":"scholar","attempt":2},
  "蔡邕": {"family":"hua","motif":"6:1.5 2':0.5 1':1 2':1 | 1':2~ 6:2 |","lead":"pluck4","answer":"flute","tempo":0.933,"tr":2,"temper":"scholar","attempt":1},
  "皇甫嵩": {"family":"hua","motif":"2':1 1':1 6:1 2':0.5 3':0.5 | 2':1 6:3~ |","lead":"pluck4","answer":"flute","tempo":0.965,"tr":-1,"temper":"scholar","attempt":5},
  "朱儁": {"family":"hua","motif":"3:1> 5:0.5 6:0.5 3':1 3':1 | 3':0.5 1':0.5 5:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.056,"tr":2,"temper":"martial","attempt":0},
  "卢植": {"family":"hua","motif":"6:1.5 5:0.5 6:1 5:1 | 6:1 3:1 1':1 6:1 |","lead":"flute","answer":"pluck","tempo":0.984,"tr":0,"temper":"statesman","attempt":0},
  "鲍信": {"family":"hua","motif":"2:1 3:0.5 6:0.5 5:2~ | 6:0.5 2:0.5 5,:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.977,"tr":-2,"temper":"scholar","attempt":16},
  "张邈": {"family":"hua","motif":"2':1 5:1 2':1 6:1 | 5:2 6:2 |","lead":"flute","answer":"pluck","tempo":1.009,"tr":2,"temper":"statesman","attempt":1},
  "臧洪": {"family":"hua","motif":"1:1 6,:1 1:2 | 2:1 5,:1 3:1 1:1 |","lead":"flute","answer":"pluck","tempo":0.989,"tr":-1,"temper":"statesman","attempt":4},
  "刘虞": {"family":"hua","motif":"6:1 1':1 5:1 6:1 | 5:1 3:1 5:1 6:1 |","lead":"pluck","answer":"flute","tempo":1.013,"tr":2,"temper":"statesman","attempt":1},
  "宋宪": {"family":"hua","motif":"6,:0.75> 1:0.25 3:1 6:2 | 5:0.5 2':0.5 1':1 6:2 |","lead":"reed","answer":"pluck","tempo":1.027,"tr":2,"temper":"martial","attempt":0},
  "魏续": {"family":"hua","motif":"5,:0.75> 6,:0.25 5,:1 5,:2 | 5,:1 6,:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.06,"tr":-2,"temper":"martial","attempt":0},
  "侯成": {"family":"hua","motif":"6,:1> 1:1 6,:0.5 1:0.5 3:1 | 1':0.5 2':0.5 5:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.055,"tr":1,"temper":"martial","attempt":1},
  "杨奉": {"family":"hua","motif":"1':0.75> 2':0.25 3':1 5:2 | 6:1.5 5:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.046,"tr":0,"temper":"martial","attempt":0},
  "段煨": {"family":"hua","motif":"6:1 3:1 1:1 2:1 | 6,:1 1:1 6:2 |","lead":"bow","answer":"pluck","tempo":0.997,"tr":-1,"temper":"statesman","attempt":2},
  "董承": {"family":"hua","motif":"1':1> 2':0.5 1':0.5 3':1 5:1 | 6:1.5 5:0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.043,"tr":2,"temper":"martial","attempt":0},
  "袁谭": {"family":"hua","motif":"1':1> 6:0.5 5:0.5 3:1 5:1 | 1:0.5 5,:0.5 5,:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.035,"tr":-1,"temper":"martial","attempt":0},
  "袁熙": {"family":"hua","motif":"1':0.5> 6:0.5 5:1 3:1.5 1':0.5 | 6:1.5 5:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.048,"tr":0,"temper":"martial","attempt":2},
  "袁尚": {"family":"hua","motif":"1':0.5> 2':0.5 1':1 2':1.5 1':0.5 | 5:0.5 3:0.5 2:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.039,"tr":0,"temper":"martial","attempt":0},
  "高干": {"family":"hua","motif":"1':1> 2':1 5:0.5 6:0.5 5:1 | 1':1.5 2':0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.046,"tr":0,"temper":"martial","attempt":1},
  "淳于琼": {"family":"hua","motif":"2':0.75> 5:0.25 6:1 5:2 | 3:0.5 6,:0.5 2:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.037,"tr":-2,"temper":"martial","attempt":0},
  "韩猛": {"family":"hua","motif":"1:1.5> 5:0.5 3:1 1':1 | 3:1 1:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.05,"tr":1,"temper":"martial","attempt":1},
  "马延": {"family":"hua","motif":"2':1> 5:0.5 2':0.5 6:1 5:1 | 1':1.5 5:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.05,"tr":0,"temper":"martial","attempt":1},
  "焦触": {"family":"hua","motif":"3:1.5> 5:0.5 2':1 1':1 | 3':0.5 2':0.5 1':1 1':2 |","lead":"reed","answer":"pluck","tempo":1.038,"tr":0,"temper":"martial","attempt":0},
  "辛评": {"family":"hua","motif":"2':1 1':1 6:1 5:0.5 2:0.5 | 1:1 6:3~ |","lead":"flute","answer":"pluck","tempo":0.95,"tr":-2,"temper":"scholar","attempt":0},
  "刘琦": {"family":"hua","motif":"1':1 3:1 5:2 | 3:1 2:1 5,:1 5:1 |","lead":"bow","answer":"pluck","tempo":0.998,"tr":-1,"temper":"statesman","attempt":0},
  "刘琮": {"family":"hua","motif":"2':1 1':1 2':1 3':1 | 1':1 6:1 5:1 6:1 |","lead":"flute","answer":"pluck","tempo":1.01,"tr":-2,"temper":"statesman","attempt":7},
  "张羡": {"family":"hua","motif":"2':1 3':1 5:1 2:1 | 1:1 6:3 |","lead":"pluck","answer":"flute","tempo":1.006,"tr":2,"temper":"statesman","attempt":6},
  "韩玄": {"family":"hua","motif":"3:0.75> 5:0.25 1':1 6:2 | 3':1.5 2':0.5 1':2 |","lead":"reed","answer":"pluck","tempo":1.027,"tr":-1,"temper":"martial","attempt":1},
  "刘磐": {"family":"hua","motif":"6,:1> 3:1 5:0.5 3:0.5 5:1 | 3:1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.03,"tr":-1,"temper":"martial","attempt":0},
  "苏飞": {"family":"hua","motif":"1:1> 3:0.5 6:0.5 1':1 6:1 | 5:1.5 3:0.5 1:2 |","lead":"reed","answer":"pluck","tempo":1.059,"tr":-1,"temper":"martial","attempt":0},
  "韩嵩": {"family":"hua","motif":"6:2~ 5:1 3:1 | 6,:0.5 1:0.5 6,:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.976,"tr":0,"temper":"scholar","attempt":1},
  "宋忠": {"family":"hua","motif":"1':1.5 6:0.5 1':1 2':1 | 3':1 6:1 5:2~ |","lead":"flute2","answer":"pluck","tempo":0.953,"tr":-1,"temper":"scholar","attempt":0},
  "司马徽": {"family":"hua","motif":"2':1.5 1':0.5 3:1 5:1 | 6:0.5 1':0.5 6:1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.976,"tr":-2,"temper":"scholar","attempt":2},
  "庞德公": {"family":"hua","motif":"3:1 5:1 3:1 5:0.5 3:0.5 | 2:2~ 1:2 |","lead":"flute2","answer":"pluck","tempo":0.962,"tr":0,"temper":"scholar","attempt":2},
  "黄承彦": {"family":"hua","motif":"6:1 5:0.5 6:0.5 1':2~ | 6:0.5 3':0.5 2':1 5:2 |","lead":"flute2","answer":"pluck","tempo":0.969,"tr":-2,"temper":"scholar","attempt":4},
  "石韬": {"family":"hua","motif":"1':1 6:1 5:1 6:1 | 1':1 5:3 |","lead":"bow","answer":"pluck","tempo":1.004,"tr":1,"temper":"statesman","attempt":6},
  "孟建": {"family":"hua","motif":"6:1 1':1 3:1 2:1 | 3:1 6:1 5:2 |","lead":"pluck","answer":"flute","tempo":0.992,"tr":2,"temper":"statesman","attempt":0},
  "庞羲": {"family":"hua","motif":"1:2 5:1 6:1 | 1':1 6:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.011,"tr":0,"temper":"statesman","attempt":0},
  "赵韪": {"family":"hua","motif":"5:0.5> 3:0.5 6:1 1':1.5 6:0.5 | 2:1.5 1:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.037,"tr":2,"temper":"martial","attempt":0},
  "李异": {"family":"hua","motif":"6:1> 2:1 5:0.5 2':0.5 3':1 | 2':1.5 1':0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.022,"tr":1,"temper":"martial","attempt":2},
  "王累": {"family":"hua","motif":"2:1 1:0.5 2:0.5 3:2~ | 1':0.5 3':0.5 3':1 1':2 |","lead":"pluck4","answer":"flute","tempo":0.963,"tr":-1,"temper":"scholar","attempt":7},
  "郑度": {"family":"hua","motif":"1':1 5:1 3:1 2:0.5 1:0.5 | 6,:1 6:3~ |","lead":"flute2","answer":"pluck","tempo":0.953,"tr":0,"temper":"scholar","attempt":1},
  "刘璝": {"family":"hua","motif":"1':1.5> 3':0.5 5:1 1':1 | 6:1.5 5:0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.044,"tr":0,"temper":"martial","attempt":1},
  "吴兰": {"family":"hua","motif":"1:0.75> 5,:0.25 2:1 3:2 | 2:1 6,:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.044,"tr":-1,"temper":"martial","attempt":0},
  "费观": {"family":"hua","motif":"6:1 5:1 1:1 6,:1 | 6,:2 6:2 |","lead":"flute","answer":"pluck","tempo":0.995,"tr":1,"temper":"statesman","attempt":0},
  "刘循": {"family":"hua","motif":"1:0.75> 5,:0.25 6,:1 5,:2 | 6,:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.037,"tr":-1,"temper":"martial","attempt":1},
  "阎行": {"family":"hua","motif":"1:1> 3:0.5 6:0.5 5:1 1:1 | 3:1 6,:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.052,"tr":0,"temper":"martial","attempt":1},
  "杨秋": {"family":"hua","motif":"2':1> 5:0.5 2':0.5 1':1 3':1 | 5:0.5 3:0.5 6,:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.055,"tr":1,"temper":"martial","attempt":0},
  "梁兴": {"family":"hua","motif":"2':0.75> 3':0.25 1':1 2':2 | 1':1 2':1 6:2 |","lead":"bow","answer":"pluck","tempo":1.054,"tr":-2,"temper":"martial","attempt":0},
  "程银": {"family":"hua","motif":"1:0.75> 2:0.25 1:1 3:2 | 1':0.5 6:0.5 1':1 1:2 |","lead":"bow","answer":"pluck","tempo":1.053,"tr":-1,"temper":"martial","attempt":1},
  "昌豨": {"family":"hua","motif":"6,:1.5> 6,:0.5 1:1 6,:1 | 1:0.5 6,:0.5 1:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.048,"tr":2,"temper":"martial","attempt":1},
  "孙观": {"family":"hua","motif":"1':1> 3:0.5 6:0.5 2:1 3:1 | 6,:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.026,"tr":1,"temper":"martial","attempt":0},
  "尹礼": {"family":"hua","motif":"5:1.5> 2':0.5 1':1 2':1 | 3':1.5 6:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.022,"tr":-2,"temper":"martial","attempt":0},
  "管亥": {"family":"hua","motif":"5:0.75> 2:0.25 6,:1 3:2 | 5:0.5 6:0.5 3:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.057,"tr":-2,"temper":"martial","attempt":0},
  "左慈": {"family":"hua","motif":"1:2~ 2:1 3:1 | 5:0.5 3:0.5 5:1 1':2 |","lead":"pluck4","answer":"flute","tempo":0.944,"tr":-2,"temper":"scholar","attempt":7},
  "于吉": {"family":"hua","motif":"3:1 2:0.5 3:0.5 5:2~ | 6:0.5 5:0.5 6:1 1':2 |","lead":"flute","answer":"pluck","tempo":0.959,"tr":-1,"temper":"scholar","attempt":1},
  "胡昭": {"family":"hua","motif":"3:1 5:1 6:1 1':0.5 2':0.5 | 3':1 1':3~ |","lead":"flute2","answer":"pluck","tempo":0.968,"tr":1,"temper":"scholar","attempt":0},
  "治元多": {"family":"steppe","motif":"6:1> 3:1 2:0.5 1:0.5 5:1 | 2':1.5 1':0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.026,"tr":-1,"temper":"martial","attempt":0},
  "伊健妓妾": {"family":"steppe","motif":"6:0.75> 5:0.25 1':1 5:2 | 6:1 2':1 6:2 |","lead":"bow","answer":"pluck","tempo":1.042,"tr":-1,"temper":"martial","attempt":0},
  "杨千万": {"family":"steppe","motif":"6:1> 1':1 5:0.5 3:0.5 5:1 | 2':0.5 5:0.5 3:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.055,"tr":-1,"temper":"martial","attempt":0},
  "迷当": {"family":"steppe","motif":"6:1> 3':1 2':0.5 3':0.5 1':1 | 3:1.5 6,:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.028,"tr":2,"temper":"martial","attempt":0},
  "治无戴": {"family":"steppe","motif":"5:1.5> 1:0.5 3:1 1:1 | 5,:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.027,"tr":1,"temper":"martial","attempt":0},
  "秃发树机能": {"family":"steppe","motif":"2':1.5> 5:0.5 6:1 2:1 | 6,:1.5 2:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.031,"tr":-2,"temper":"martial","attempt":0},
  "鲁昔": {"family":"steppe","motif":"1:0.5> 5:0.5 2':1 6:1.5 1':0.5 | 6:0.5 3:0.5 5:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.048,"tr":-2,"temper":"martial","attempt":0},
  "埃拉加巴": {"family":"roman","motif":"2:1 3:1 4:1 6:1 | 2':1 3':1 1':2 |","lead":"bow","answer":"pluck","tempo":1.016,"tr":-2,"temper":"statesman","attempt":4},
  "塞·亚历山": {"family":"roman","motif":"7:1 3':1 1':1 7:1 | 4:1 5:3 |","lead":"flute","answer":"pluck","tempo":0.995,"tr":2,"temper":"statesman","attempt":3},
  "戈尔迪三世": {"family":"roman","motif":"6:1 1':1 7:1 1':1 | 7:2 5:2 |","lead":"bow","answer":"pluck","tempo":0.993,"tr":-1,"temper":"statesman","attempt":2},
  "加里恩努斯": {"family":"roman","motif":"7:1 1':0.5 2':0.5 3':2~ | 6:0.5 3:0.5 2:1 5:2 |","lead":"flute2","answer":"pluck","tempo":0.962,"tr":-2,"temper":"scholar","attempt":8},
  "加卢斯": {"family":"roman","motif":"1:1.5 4:0.5 6:1 5:1 | 4:1 1':3 |","lead":"bow","answer":"pluck","tempo":1.006,"tr":-1,"temper":"statesman","attempt":0},
  "埃米利安": {"family":"roman","motif":"5:1.5> 4:0.5 2:1 3:1 | 1:0.5 2:0.5 6,:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.06,"tr":2,"temper":"martial","attempt":0},
  "波斯图穆斯": {"family":"roman","motif":"3:1> 4:0.5 5:0.5 7:1 1':1 | 7:1 1':3 |","lead":"bow","answer":"pluck","tempo":1.037,"tr":2,"temper":"martial","attempt":1},
  "克劳狄二世": {"family":"roman","motif":"1':1> 4:0.5 3:0.5 4:1 7:1 | 4:1 3:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.056,"tr":1,"temper":"martial","attempt":0},
  "奥勒良": {"family":"roman","motif":"6,:1> 7,:1 1:0.5 7,:0.5 2:1 | 7,:1 1:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.056,"tr":-2,"temper":"martial","attempt":0},
  "普罗布斯": {"family":"roman","motif":"1':0.5> 3':0.5 1':1 2':1.5 3':0.5 | 6:1.5 3:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.02,"tr":2,"temper":"martial","attempt":1},
  "戴克里先": {"family":"roman","motif":"3:1 4:1 1:2 | 7,:1 3:1 2:1 1:1 |","lead":"pluck","answer":"flute","tempo":0.995,"tr":1,"temper":"statesman","attempt":1},
  "奥雷奥卢斯": {"family":"roman","motif":"5,:1> 6,:0.5 2:0.5 4:1 5:1 | 6:0.5 3:0.5 6:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.023,"tr":-2,"temper":"martial","attempt":0},
  "德克西普斯": {"family":"roman","motif":"7:1 4:0.5 7:0.5 3':2~ | 4:0.5 5:0.5 6:1 6:2 |","lead":"pluck4","answer":"flute","tempo":0.95,"tr":-2,"temper":"scholar","attempt":6},
  "朗基努斯": {"family":"roman","motif":"7:1.5 1':0.5 2':1 3':1 | 4:0.5 3:0.5 4:1 5:2~ |","lead":"flute","answer":"pluck","tempo":0.98,"tr":1,"temper":"scholar","attempt":0},
  "波菲利": {"family":"roman","motif":"7:1 6:1 7:1 6:0.5 5:0.5 | 4:1 6:3~ |","lead":"flute2","answer":"pluck","tempo":0.976,"tr":-2,"temper":"scholar","attempt":2},
  "丢番图": {"family":"roman","motif":"7:1 1':1 7:1 1':0.5 3':0.5 | 4:2~ 5:2 |","lead":"flute2","answer":"pluck","tempo":0.968,"tr":-2,"temper":"scholar","attempt":1},
  "格列高利": {"family":"roman","motif":"1':1.5 2':0.5 3':1 4:1 | 3:1 2:1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.953,"tr":0,"temper":"scholar","attempt":6},
  "狄奥尼修斯": {"family":"roman","motif":"6:1.5 5:0.5 4:1 5:1 | 6:1 5:1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.95,"tr":-1,"temper":"scholar","attempt":0},
  "加尔吉利": {"family":"roman","motif":"7:1> 1':0.5 2':0.5 1':1 7:1 | 6:1 1':1 5:2 |","lead":"bow","answer":"pluck","tempo":1.048,"tr":2,"temper":"martial","attempt":0},
  "维克托里努": {"family":"roman","motif":"6:1> 7:1 6:0.5 4:0.5 7:1 | 1':0.5 2':0.5 6:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.044,"tr":-1,"temper":"martial","attempt":1},
  "维多利亚": {"family":"roman","motif":"7:1 2':1^ 3':1 2':0.5 1':0.5 | 7:0.5 6:0.5 7:1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.979,"tr":-2,"temper":"scholar","attempt":5},
  "泰特里库斯": {"family":"roman","motif":"1:2 4:1 3:1 | 4:1 1:3 |","lead":"flute","answer":"pluck","tempo":0.98,"tr":-1,"temper":"statesman","attempt":1},
  "苏克西安": {"family":"roman","motif":"5,:1> 5,:1 7,:0.5 2:0.5 4:1 | 7:1 4:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.051,"tr":1,"temper":"martial","attempt":0},
  "塞尼乌斯": {"family":"roman","motif":"6:1 5:1 6:1 4:1 | 3:1 2:1 1:1 5:1 |","lead":"pluck","answer":"flute","tempo":1.017,"tr":-2,"temper":"statesman","attempt":0},
  "萨洛尼娜": {"family":"roman","motif":"2:1 3:0.5^ 6:0.5 7:2~ | 2':0.5 6:0.5 4:1 1:2 |","lead":"flute2","answer":"pluck","tempo":0.947,"tr":-1,"temper":"scholar","attempt":1},
  "卡利尼库斯": {"family":"arabia","motif":"7:1.5 4:0.5 5:1 7:1 | 6:0.5 7:0.5 6:1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.961,"tr":1,"temper":"scholar","attempt":0},
  "尤·特伦提": {"family":"roman","motif":"1:1> 4:0.5 1:0.5 6,:1 7,:1 | 1:0.5 7,:0.5 6,:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.043,"tr":0,"temper":"martial","attempt":2},
  "莫基摩斯": {"family":"arabia","motif":"6,:1.5> 7,:0.5 6,:1 2:1 | 3:1.5 4:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.045,"tr":-2,"temper":"martial","attempt":0},
  "卡利斯提尼": {"family":"roman","motif":"3:1 4:1 7:1 1':1 | 6:2 1':2 |","lead":"pluck","answer":"flute","tempo":0.98,"tr":2,"temper":"statesman","attempt":0},
  "奥登纳图斯": {"family":"arabia","motif":"3:1> 6:0.5 3:0.5 5:1 2:1 | 3:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.057,"tr":0,"temper":"martial","attempt":0},
  "芝诺比娅": {"family":"arabia","motif":"2:1.5 1:0.5^ 3:1 2:1 | 1:2~ 1:2 |","lead":"flute2","answer":"pluck","tempo":0.954,"tr":1,"temper":"scholar","attempt":0},
  "扎布达斯": {"family":"arabia","motif":"3:0.5> 4:0.5 3:1 7,:1.5 6,:0.5 | 4,:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.033,"tr":-1,"temper":"martial","attempt":0},
  "扎拜": {"family":"arabia","motif":"6:0.75> 3:0.25 4:1 5:2 | 6:1.5 5:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.022,"tr":-1,"temper":"martial","attempt":1},
  "沃罗德": {"family":"arabia","motif":"7:1.5 4:0.5 3:1 1:1 | 2:1 1:1 2:1 5:1 |","lead":"flute","answer":"pluck","tempo":1.009,"tr":1,"temper":"statesman","attempt":4},
  "哈杜丹": {"family":"arabia","motif":"7:1 5:1 1':1 2':0.5 3':0.5 | 2':0.5 1':0.5 7:1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.958,"tr":-1,"temper":"scholar","attempt":7},
  "沙普尔一世": {"family":"persia","motif":"3:1.5> 7,:0.5 3:1 2:1 | 3:1 4:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.056,"tr":2,"temper":"martial","attempt":0},
  "摩尼": {"family":"persia","motif":"5:1 2:1 1:1 3:0.5 4:0.5 | 5:2~ 5:2 |","lead":"flute","answer":"pluck","tempo":0.976,"tr":1,"temper":"scholar","attempt":6},
  "巴赫拉姆": {"family":"persia","motif":"1:1.5> 4:0.5 6:1 1':1 | 7:1 1':1 1':2 |","lead":"bow","answer":"pluck","tempo":1.032,"tr":0,"temper":"martial","attempt":0},
  "哈马扎斯普": {"family":"persia","motif":"1:0.5> 3:0.5 4:1 5:1.5 1':0.5 | 7:0.5 6:0.5 7:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.04,"tr":-1,"temper":"martial","attempt":2},
  "梯里达三世": {"family":"persia","motif":"1':1> 5:1 6:0.5 7:0.5 6:1 | 7:0.5 1':0.5 7:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.045,"tr":1,"temper":"martial","attempt":1},
  "帕桑": {"family":"nile","motif":"2:2 5:1 6:1 | 7:1 2':1 1':1 1':1 |","lead":"bow","answer":"pluck","tempo":0.984,"tr":-1,"temper":"statesman","attempt":4},
  "塔米": {"family":"nile","motif":"6:1 7:1 6:1 7:1 | 4:1 6:3 |","lead":"bow","answer":"pluck","tempo":0.995,"tr":-2,"temper":"statesman","attempt":1},
  "霍尔纳克": {"family":"nile","motif":"6:1 7:1 1':1 3':0.5 2':0.5 | 3':0.5 2':0.5 1':1 6:2~ |","lead":"flute","answer":"pluck","tempo":0.963,"tr":1,"temper":"scholar","attempt":0},
  "努富齐": {"family":"arabia","motif":"6:1.5> 5:0.5 4:1 7:1 | 2':0.5 7:0.5 1':1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.031,"tr":2,"temper":"martial","attempt":0},
  "米尔齐": {"family":"arabia","motif":"7:1.5> 2':0.5 3':1 6:1 | 5:1.5 3:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.025,"tr":1,"temper":"martial","attempt":1},
  "瑙洛巴图斯": {"family":"north","motif":"6:1.5> 7:0.5 4:1 5:1 | 6:1.5 2':0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.027,"tr":2,"temper":"martial","attempt":0},
  "雷斯帕": {"family":"north","motif":"1:1.5> 7,:0.5 5,:1 1:1 | 7,:1.5 5,:0.5 1:2 |","lead":"bow","answer":"pluck","tempo":1.029,"tr":2,"temper":"martial","attempt":0},
  "韦杜科": {"family":"north","motif":"7:1.5> 4:0.5 5:1 6:1 | 4:0.5 5:0.5 3:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.048,"tr":-1,"temper":"martial","attempt":0},
  "图鲁阿尔": {"family":"north","motif":"1':0.75> 7:0.25 3':1 5:2 | 4:1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.033,"tr":2,"temper":"martial","attempt":0},
  "法斯提达": {"family":"north","motif":"7:0.75> 1':0.25 4:1 5:2 | 6:1.5 2':0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.057,"tr":0,"temper":"martial","attempt":0},
  "坎纳鲍德斯": {"family":"north","motif":"6,:1.5> 2:0.5 1:1 2:1 | 5:1.5 3:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.056,"tr":2,"temper":"martial","attempt":0},
  "塞姆农": {"family":"north","motif":"1':1> 2':0.5 5:0.5 1':1 2':1 | 1':1 3':1 6:2 |","lead":"bow","answer":"pluck","tempo":1.029,"tr":2,"temper":"martial","attempt":0},
  "伊吉洛": {"family":"north","motif":"5:0.5> 7:0.5 1':1 4:1.5 6:0.5 | 4:1 5:3 |","lead":"reed","answer":"pluck","tempo":1.052,"tr":-2,"temper":"martial","attempt":0},
  "雷斯库五世": {"family":"steppe","motif":"3:1 2:1 3:1 2:0.5 1:0.5 | 6,:0.5 1:0.5 2:1 1:2~ |","lead":"flute","answer":"pluck","tempo":0.968,"tr":2,"temper":"scholar","attempt":12},
  "法尔桑泽斯": {"family":"steppe","motif":"1:0.75> 2:0.25 3:1 2:2 | 5:0.5 1:0.5 3:1 1':2 |","lead":"reed","answer":"pluck","tempo":1.047,"tr":-1,"temper":"martial","attempt":0},
  "泰拉涅斯": {"family":"steppe","motif":"1:0.5> 3:0.5 2:1 3:1.5 1':0.5 | 2':1 1':3 |","lead":"reed","answer":"pluck","tempo":1.059,"tr":-2,"temper":"martial","attempt":3},
  "洛西奥": {"family":"north","motif":"5:1.5> 1':0.5 2':1 1':1 | 2':1.5 7:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.026,"tr":-2,"temper":"martial","attempt":0},
  "凯布雷": {"family":"north","motif":"6:1> 5:1 1':0.5 6:0.5 7:1 | 2':1 1':1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.038,"tr":-1,"temper":"martial","attempt":1},
  "弗格斯": {"family":"north","motif":"7:1> 3':0.5 7:0.5 3':1 5:1 | 1':0.5 7:0.5 4:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.032,"tr":-2,"temper":"martial","attempt":0},
  "菲亚哈": {"family":"north","motif":"5:0.75> 7:0.25 2':1 5:2 | 4:0.5 2:0.5 6,:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.022,"tr":-1,"temper":"martial","attempt":0},
  "奥斯卡": {"family":"north","motif":"5:0.5> 3:0.5 4:1 5:1.5 4:0.5 | 5:1.5 4:0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.023,"tr":-1,"temper":"martial","attempt":1},
  "卡伊尔特": {"family":"north","motif":"7:1> 1':1 7:0.5 3':0.5 7:1 | 3':1.5 7:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.039,"tr":2,"temper":"martial","attempt":1},
  "誉田别": {"family":"wa","motif":"4:2 6:1 1:1 | 3:1 4:3 |","lead":"flute","answer":"pluck","tempo":1.017,"tr":-2,"temper":"statesman","attempt":0},
  "香坂王": {"family":"wa","motif":"6:1> 7:1 6:0.5 1:0.5 3:1 | 1:1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.034,"tr":1,"temper":"martial","attempt":0},
  "千熊长彦": {"family":"wa","motif":"7:1 3':1 1':1 3':1 | 1':1 4:3 |","lead":"pluck","answer":"flute","tempo":0.989,"tr":-2,"temper":"statesman","attempt":1},
  "葛城袭津彦": {"family":"wa","motif":"1:1> 4:0.5 1':0.5 3':1 4:1 | 1:1.5 1:0.5 1':2 |","lead":"brass1","answer":"pluck","tempo":1.027,"tr":1,"temper":"martial","attempt":1},
  "然弗": {"family":"han3","motif":"5:1.5 1':0.5 6:1 1':1 | 3':1 5:3 |","lead":"bow","answer":"pluck","tempo":0.987,"tr":2,"temper":"statesman","attempt":0},
  "药卢": {"family":"han3","motif":"5:1 3:1 2:1 5:1 | 6:1 5:3 |","lead":"flute","answer":"pluck","tempo":0.991,"tr":-1,"temper":"statesman","attempt":0},
  "达贾": {"family":"han3","motif":"6,:0.5> 1:0.5 3:1 5:1.5 3:0.5 | 2:1.5 6,:0.5 6,:2 |","lead":"brass1","answer":"pluck","tempo":1.046,"tr":2,"temper":"martial","attempt":0},
  "阴友": {"family":"han3","motif":"6:1 1':1 5:2 | 3:2 5:2 |","lead":"bow","answer":"pluck","tempo":0.984,"tr":-1,"temper":"statesman","attempt":6},
  "刘渊": {"family":"steppe","motif":"1:1 6,:1 5,:1 6,:0.5 5,:0.5 | 1:0.5 2:0.5 6:1 1:2~ |","lead":"flute","answer":"pluck","tempo":0.952,"tr":0,"temper":"scholar","attempt":9},
  "刘宣": {"family":"steppe","motif":"6:1 1':1 6:1 1':0.5 2':0.5 | 5:1 2':1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.953,"tr":-2,"temper":"scholar","attempt":2},
  "库贤": {"family":"steppe","motif":"1':1 2':1 3':1 5:0.5 2:0.5 | 3:0.5 2:0.5 3:1 5:2~ |","lead":"flute2","answer":"pluck","tempo":0.963,"tr":0,"temper":"scholar","attempt":2},
  "悉鹿": {"family":"steppe","motif":"1:1> 3:0.5 1:0.5 5,:1 6,:1 | 1:0.5 5,:0.5 2:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.047,"tr":2,"temper":"martial","attempt":0},
  "龙安": {"family":"oasis","motif":"6:1.5> 1':0.5 5:1 #4:1 | 5:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.02,"tr":1,"temper":"martial","attempt":1},
  "埃胡瓦拉": {"family":"indic","motif":"6:2 7:1 #4:1 | 5:2 6:2 |","lead":"bow","answer":"pluck","tempo":1.012,"tr":-2,"temper":"statesman","attempt":4},
  "摩诃犀那": {"family":"indic","motif":"3:1 7,:1 1:1 7,:1 | 6,:1 3:1 6:1 1':1 |","lead":"pluck","answer":"flute","tempo":1.002,"tr":-1,"temper":"statesman","attempt":0},
  };
})();

;
/* ==== js/voice-data.js ==== */
'use strict';
/* ==========================================================================
   人声数据 · SG.VoiceData（AUDIO-V4 乙部 §B2–§B10）—— 由 tools/voice-build/gen-voice-data.js 从
   design-v4/audio/voice-lines.js 生成，切勿手改（改台词改那里，再运行生成器与 tools/voice-build/ 的配音流程）。
     CONFIG        玩家可改的默认值（DESIGN-V4 §20 Q13：语音频率默认「精简」、雇来的外族武将保留自己的语言……）——唯一的一处
     RULES         混音与限流的数字（§B10.2 闪避 0.5 / 60 ms / 400 ms，§B10.3 同时人声上限、冷却……）
     LINGUA        26 种语言：置信度 A / B / C、注音路线、声库（m / f / mBattle / saka）、字幕文字 script、回退链 fb、语音包 packs
     FACTION_LINGUA / CULTURE_LINGUA / SAKA_VOICE   谁说什么语言（§B3）
     CUES          123 条台词编号：说话人 who（gen / ruler / target / herald / merchant）、优先级 pri、中文 zh、释义 en、
                   回退 fb（'~x' = 程序化喊叫）、读法 del（command / shout / sigh，§B4.3）、scene、court（大殿混响）、cd（冷却秒）
     LINES         lingua → cue → [变体]（'~kind' = 程序化喊叫，§B5）
     PROFILES      传令官 / 商人（非武将的说话人）   RULER_TAG   君主的尊号插入语   SIGNATURE   42 位手写乐章君主的名句
   ========================================================================== */
(function () {
  const SG = (typeof window !== 'undefined' ? window : globalThis).SG = (typeof window !== 'undefined' ? window : globalThis).SG || {};
  SG.VoiceData = {
  version: 1,
  CONFIG: {"frequency":"essential","essentialKeepsCommands":false,"language":"native","hiredKeepLanguage":true,"subtitles":"both","musicStyle":"suite","readAloud":false,"volumes":{"master":100,"music":100,"sfx":100,"voice":100}},
  RULES: {"maxVoices":{"strategy":1,"battle":2,"duel":2},"pri1Gap":1.2,"pri2QueueMax":0.6,"preemptFade":0.08,"shellGap":6,"duckLevel":0.5,"duckAttack":0.06,"duckRelease":0.4,"voiceBus":0.9,"hallSend":0.18,"decodeWaitMs":120,"cacheBytes":6291456,"cryCacheBytes":524288,"bubbleExtra":0.8,"fanfareGap":3,"monthStartEvery":3,"sessionBytes":1572864,"sessionForeignPacks":4,"foreignPackBytes":335544.32,"foreignPackSoftBytes":153600},
  LINGUA: {
    "zh": {"name":"汉语","conf":"A","route":"pinyin","voices":{"m":"kokoro-multi-lang-v1_0#zm_yunjian","m2":"kokoro-multi-lang-v1_0#zm_yunxi","y":"vits-piper-zh_CN-chaowen-medium","f":"kokoro-multi-lang-v1_0#zf_xiaoyi"},"script":"cjk","fb":[],"packs":["zh-m","zh-f"]},
    "ja": {"name":"倭语","conf":"A","route":"openjtalk","voices":{"m":"kokoro-multi-lang-v1_0#jm_kumo","f":"kokoro-multi-lang-v1_0#jf_alpha"},"script":"cjk","fb":["zh"],"packs":["ja-m","ja-f"]},
    "ko": {"name":"韩语","conf":"A","route":"espeak:ko","voices":{"f":"vits-mimic3-ko_KO-kss_low","m":null},"script":"kore","fb":["zh"],"packs":["ko-f"],"gap":"无可用男声；KSS 数据为 CC BY-NC-SA"},
    "vi": {"name":"扶南语（越语代）","conf":"A","route":"espeak:vi","voices":{"f":"vits-piper-vi_VN-vais1000-medium","m":null},"script":"latn","fb":["zh"],"packs":["vi-f"],"gap":"无男声"},
    "ms": {"name":"占语（马来语代）","conf":"A","route":"espeak:id","voices":{"f":"vits-piper-id_ID-news_tts-medium","m":null},"script":"latn","fb":["zh"],"packs":["ms-f"],"gap":"无男声"},
    "mn": {"name":"鲜卑语（蒙古语代）","conf":"A","route":"espeak:mn","voices":{"m":"vits-piper-kk_KZ-issai-high"},"script":"cyrl","fb":["kk","zh"],"packs":["mn-m"],"gap":"借哈萨克语声库读蒙古语音素，可懂度未验证"},
    "kk": {"name":"匈奴语（突厥语代）","conf":"A","route":"espeak:kk","voices":{"m":"vits-piper-kk_KZ-issai-high","m2":"vits-piper-kk_KZ-iseke-x_low"},"script":"cyrl","fb":["mn","zh"],"packs":["kk-m"]},
    "pra": {"name":"犍陀罗俗语","conf":"B","route":"espeak:hi","voices":{"m":"vits-piper-ur_PK-fasih-medium","saka":"vits-piper-fa_IR-amir-medium","f":null},"script":"deva","fb":["sa"],"packs":["pra-m","pra-saka"],"gap":"女声只有 NC 许可（hi priyamvada）"},
    "sa": {"name":"梵语","conf":"B","route":"espeak:hi","voices":{"m":"vits-piper-ur_PK-fasih-medium","f":null},"script":"deva","fb":["pra"],"packs":["sa-m"]},
    "txb": {"name":"吐火罗语","conf":"C","route":"ipa","voices":{"m":"vits-piper-kk_KZ-issai-high"},"script":"latn","fb":["pra"],"packs":["txb-m"]},
    "xbc": {"name":"大夏语","conf":"C","route":"ipa","voices":{"m":"vits-piper-fa_IR-reza_ibrahim-medium"},"script":"latn","fb":["pra"],"packs":["xbc-m"]},
    "ta": {"name":"泰米尔语","conf":"A","route":"espeak:ta","voices":{"m":"vits-piper-ml_IN-arjun-medium","f":"vits-piper-ml_IN-meera-medium"},"script":"taml","fb":["si"],"packs":["ta-m","ta-f"]},
    "si": {"name":"僧伽罗语","conf":"A","route":"espeak:si","voices":{"m":"vits-piper-ml_IN-arjun-medium"},"script":"sinh","fb":["ta"],"packs":["si-m"]},
    "fa": {"name":"波斯语","conf":"A","route":"espeak:fa","voices":{"m":"vits-piper-fa_IR-amir-medium","m2":"vits-piper-fa_IR-reza_ibrahim-medium"},"script":"arab","fb":["ar"],"packs":["fa-m"]},
    "syc": {"name":"阿拉米语","conf":"B","route":"ipa","voices":{"m":"vits-piper-ar_JO-kareem-medium"},"script":"latn","fb":["ar"],"packs":["syc-m"]},
    "ka": {"name":"格鲁吉亚语","conf":"A","route":"espeak:ka","voices":{"f":"vits-piper-ka_GE-natia-medium","m":null},"script":"geor","fb":["fa"],"packs":["ka-f"],"gap":"无男声"},
    "ar": {"name":"阿拉伯语","conf":"A","route":"espeak:ar","voices":{"m":"vits-piper-ar_JO-kareem-medium"},"script":"arab","fb":["syc"],"packs":["ar-m"]},
    "gez": {"name":"吉兹语","conf":"B","route":"espeak:am","voices":{"m":"vits-piper-ar_JO-kareem-medium"},"script":"ethi","fb":["ar"],"packs":["gez-m"]},
    "xmr": {"name":"麦罗埃语","conf":"C","route":"ipa","voices":{"m":"vits-piper-sw_CD-lanfrica-medium"},"script":"latn","fb":["gez"],"packs":["xmr-m"]},
    "ber": {"name":"柏柏尔语","conf":"C","route":"ipa","voices":{"m":"vits-piper-ar_JO-kareem-medium"},"script":"latn","fb":["ar"],"packs":["ber-m"]},
    "la": {"name":"拉丁语","conf":"B","route":"espeak:la","voices":{"m":"vits-piper-it_IT-riccardo-x_low","f":"vits-piper-it_IT-paola-medium"},"script":"latn","fb":["grc"],"packs":["la-m","la-f"]},
    "grc": {"name":"希腊语","conf":"B","route":"espeak:grc","voices":{"m":"vits-piper-it_IT-riccardo-x_low","f":"vits-piper-it_IT-paola-medium"},"script":"grek","fb":["la"],"packs":["grc-m","grc-f"]},
    "os": {"name":"萨尔马提亚语（奥塞梯语代）","conf":"C","route":"ipa","voices":{"m":"vits-piper-kk_KZ-issai-high"},"script":"cyrl","fb":["kk"],"packs":["os-m"]},
    "got": {"name":"哥特语","conf":"B","route":"espeak:is","voices":{"m":"vits-piper-de_DE-thorsten_emotional-medium#neutral","mBattle":"vits-piper-de_DE-thorsten_emotional-medium#angry"},"script":"latn","fb":["la"],"packs":["got-m","got-mBattle"]},
    "cy": {"name":"布立吞语（威尔士语代）","conf":"A","route":"espeak:cy","voices":{"m":"vits-piper-cy_GB-bu_tts-medium#4","f":"vits-piper-cy_GB-bu_tts-medium#0"},"script":"latn","fb":["ga"],"packs":["cy-m","cy-f"]},
    "ga": {"name":"盖尔语（爱尔兰语代）","conf":"A","route":"espeak:ga","voices":{"m":"vits-piper-cy_GB-bu_tts-medium#4","f":"vits-piper-cy_GB-bu_tts-medium#0"},"script":"latn","fb":["cy"],"packs":["ga-m","ga-f"]},
  },
  FACTION_LINGUA: {"dong":"zh","yuanshao":"zh","cao":"zh","liubei":"zh","sunjian":"zh","yuanshu":"zh","gongsun":"zh","liubiao":"zh","liuyan":"zh","mateng":"zh","taoqian":"zh","kongrong":"zh","hanfu":"zh","zhanglu":"zh","zhangyang":"zh","liuyao":"zh","lukang":"zh","menghuo":"zh","gongsundu":"zh","shixie":"zh","zhufu":"zh","goguryeo":"ko","buyeo":"ko","baekje":"ko","silla":"ko","gaya":"ko","yamatai":"ja","kuna":"ja","xianbei":"mn","dongxianbei":"mn","wuhuan":"mn","tuoba":"mn","xiongnu":"kk","kroraina":"pra","khotan":"pra","kashgar":"pra","jushi":"txb","linyi":"ms","funan":"vi","kushan":"xbc","kshatrapa":"sa","paratarajas":"pra","satavahana":"pra","chola":"ta","pandya":"ta","chera":"ta","lanka":"si","parthia":"fa","persis":"fa","iberia":"ka","adiabene":"syc","elymais":"syc","hatra":"syc","osroene":"syc","characene":"syc","saba":"ar","himyar":"ar","hadramawt":"ar","kinda":"ar","aksum":"gez","kush":"xmr","baquates":"ber","roma":"la","bosporus":"grc","iazyges":"os","caledonia":"cy","eriu":"ga","marcomanni":"got","goths":"got","vandals":"got"},
  CULTURE_LINGUA: {"han":"zh","nanman":"zh","korea":"ko","wa":"ja","steppe":"mn","sarmatian":"os","tarim":"pra","kushan":"xbc","india":"pra","persia":"fa","arab":"ar","moor":"ber","africa":"gez","roman":"la","celt":"cy","german":"got","seasia":"ms","yi":"ms"},
  SAKA_VOICE: {"khotan":1,"kashgar":1},
  CORE: ["ack","work","recruit","train","search","move","attack","great","miss","charge","retreat","crit","special","victory","defeat","duel","allyYes","allyNo","grant","thanks"],
  EXT_IDS: ["cmd.develop.start","cmd.develop.great","cmd.industry.start","cmd.industry.great","cmd.town.start","cmd.town.great","cmd.recruit.great","cmd.train.great","cmd.search.start","cmd.move.start","cmd.transport.start","cmd.attack.start","cmd.build.start","build.done","cmd.caravan.start","caravan.return","cmd.explore.start","exped.find","cmd.gift.start","cmd.marriage.start","cmd.truce.start","cmd.tradepact.start","mission.done","tourney.open","tourney.award","tourney.win"],
  CUES: {
    "ack": {"who":"gen","pri":1,"zh":["遵命！","末将领命！","交给我吧！"],"en":"As you command!","del":"command","core":1,"cd":1.5},
    "work": {"who":"gen","pri":1,"zh":["这就去办！","即刻动身！"],"en":"On it at once!","del":"command","core":1},
    "recruit": {"who":"gen","pri":1,"zh":["招募义勇！"],"en":"Raise volunteers!","del":"command","core":1},
    "train": {"who":"gen","pri":1,"zh":["操练！","列阵！"],"en":"Drill!","del":"command","core":1},
    "search": {"who":"gen","pri":1,"zh":["出城寻访。"],"en":"I'll go and seek them out.","del":"command","core":1},
    "move": {"who":"gen","pri":1,"zh":["出发！","开拔！"],"en":"Move out!","del":"command","core":1},
    "attack": {"who":"ruler","pri":2,"zh":["全军出击！","出征！"],"en":"All forces, attack!","del":"shout","core":1,"scene":"battle","court":1},
    "great": {"who":"gen","pri":2,"zh":["大功告成！","幸不辱命！"],"en":"Splendidly done!","del":"command","core":1},
    "miss": {"who":"gen","pri":1,"zh":["惭愧……"],"en":"Forgive me…","del":"sigh","core":1},
    "charge": {"who":"gen","pri":2,"zh":["冲啊！","杀！","随我冲锋！"],"en":"Charge!","del":"shout","core":1,"scene":"battle"},
    "retreat": {"who":"gen","pri":2,"zh":["撤退！"],"en":"Fall back!","del":"shout","core":1,"scene":"battle"},
    "crit": {"who":"gen","pri":2,"zh":["看招！","着！"],"en":"Take this!","del":"shout","core":1,"scene":"battle"},
    "special": {"who":"gen","pri":3,"zh":["接我绝技！"],"en":"Behold my art!","del":"shout","core":1,"scene":"battle"},
    "victory": {"who":"gen","pri":3,"zh":["我军大胜！","胜了！"],"en":"Victory is ours!","del":"shout","core":1,"scene":"battle"},
    "defeat": {"who":"gen","pri":3,"zh":["可恶……"],"en":"Curses…","del":"sigh","core":1},
    "duel": {"who":"gen","pri":3,"zh":["谁敢与我一战！"],"en":"Who dares face me?","del":"shout","core":1,"scene":"battle"},
    "allyYes": {"who":"ruler","pri":2,"zh":["愿结盟好。"],"en":"Let us be allies.","del":"command","core":1,"court":1},
    "allyNo": {"who":"ruler","pri":2,"zh":["休想！"],"en":"Never!","del":"command","core":1,"court":1},
    "grant": {"who":"ruler","pri":2,"zh":["封赏于你！"],"en":"I reward you with rank!","del":"command","core":1,"court":1},
    "thanks": {"who":"gen","pri":2,"zh":["谢主公隆恩！"],"en":"Thank you, my lord!","del":"command","core":1},
    "cmd.develop.start": {"who":"gen","pri":1,"zh":["开垦良田！"],"en":"Break new fields!","del":"command","fb":"work"},
    "cmd.develop.great": {"who":"gen","pri":2,"zh":["五谷丰登！"],"en":"A bumper harvest!","del":"command","fb":"great"},
    "cmd.industry.start": {"who":"gen","pri":1,"zh":["起炉鼓铸！"],"en":"Fire the furnaces!","del":"command","fb":"work"},
    "cmd.industry.great": {"who":"gen","pri":2,"zh":["百炼成钢！"],"en":"Steel of a hundred foldings!","del":"command","fb":"great"},
    "cmd.town.start": {"who":"gen","pri":1,"zh":["修缮闾里！"],"en":"Mend the wards!","del":"command","fb":"work"},
    "cmd.town.great": {"who":"gen","pri":2,"zh":["市井繁华！"],"en":"The markets are thriving!","del":"command","fb":"great"},
    "cmd.recruit.start": {"who":"gen","pri":1,"zh":["招募义勇！"],"en":"Raise volunteers!","del":"command","fb":"recruit"},
    "cmd.recruit.great": {"who":"gen","pri":2,"zh":["万众归心！"],"en":"Thousands flock to us!","del":"command","fb":"great"},
    "cmd.train.start": {"who":"gen","pri":1,"zh":["操练！"],"en":"Drill!","del":"command","fb":"train"},
    "cmd.train.great": {"who":"gen","pri":2,"zh":["百战之师！"],"en":"An army of a hundred battles!","del":"command","fb":"great"},
    "cmd.search.start": {"who":"gen","pri":1,"zh":["出城寻访。"],"en":"Off to seek talent.","del":"command","fb":"search"},
    "cmd.search.none": {"who":"gen","pri":1,"zh":["一无所获……"],"en":"Nothing found…","del":"sigh","fb":"miss"},
    "cmd.search.talent": {"who":"target","pri":2,"zh":["何人扰我清梦？"],"en":"Who disturbs my dreams?","del":"command","fb":"ack"},
    "cmd.hire.ask": {"who":"gen","pri":1,"zh":["先生可愿助我一臂之力？"],"en":"Will you lend us your strength?","del":"command","fb":"ack"},
    "cmd.hire.yes": {"who":"target","pri":2,"zh":["愿效犬马之劳！"],"en":"I will serve you with all I have!","del":"command","fb":"thanks"},
    "cmd.hire.no": {"who":"target","pri":1,"zh":["恕难从命。"],"en":"I must decline.","del":"sigh","fb":"allyNo"},
    "cmd.move.start": {"who":"gen","pri":1,"zh":["移驻！"],"en":"Redeploy!","del":"command","fb":"move"},
    "cmd.transport.start": {"who":"gen","pri":1,"zh":["押运粮草！"],"en":"Escort the supplies!","del":"command","fb":"work"},
    "cmd.ally.yes": {"who":"target","pri":2,"zh":["愿结盟好。"],"en":"Let us be allies.","del":"command","fb":"allyYes","court":1},
    "cmd.ally.no": {"who":"target","pri":2,"zh":["休想！"],"en":"Never!","del":"command","fb":"allyNo","court":1},
    "cmd.discord.ok": {"who":"gen","pri":2,"zh":["离间之计已成。"],"en":"The seeds of discord are sown.","del":"command","fb":"great"},
    "cmd.persuade.yes": {"who":"target","pri":2,"zh":["愿效犬马之劳！"],"en":"I will serve you!","del":"command","fb":"thanks"},
    "cmd.attack.start": {"who":"ruler","pri":2,"zh":["出征！"],"en":"To war!","del":"shout","fb":"attack","scene":"battle","court":1},
    "cmd.reward.thanks": {"who":"gen","pri":1,"zh":["谢主公赏赐！"],"en":"Thank you for the gift, my lord!","del":"command","fb":"thanks"},
    "cmd.trade.start": {"who":"gen","pri":1,"zh":["买卖公道！"],"en":"A fair price!","del":"command","fb":"work"},
    "cmd.appoint.yes": {"who":"gen","pri":2,"zh":["定不负所托！"],"en":"I will not fail your trust!","del":"command","fb":"thanks"},
    "cmd.market.buy": {"who":"gen","pri":1,"zh":["好兵器！"],"en":"A fine weapon!","del":"command","fb":"great"},
    "cmd.endMonth": {"who":"ruler","pri":1,"zh":["今月之事已毕。","传令各城，依计行事。"],"en":"This month's work is done.","del":"command","fb":"ack","court":1,"cd":20},
    "ui.generalOpen": {"who":"gen","pri":1,"zh":["主公有何吩咐？","末将在！"],"en":"What are your orders, my lord?","del":"command","fb":"ack","cd":20,"shell":1},
    "news.succession": {"who":"ruler","pri":3,"zh":["先主之志，吾当继之！"],"en":"I shall carry on my predecessor's cause!","del":"command","fb":"victory","court":1},
    "title.grant": {"who":"ruler","pri":2,"zh":["封赏于你！","加官进爵！"],"en":"I raise you in rank!","del":"command","fb":"grant","court":1},
    "title.accept": {"who":"gen","pri":2,"zh":["谢主公隆恩！"],"en":"Thank you for your grace!","del":"command","fb":"thanks"},
    "title.promote": {"who":"gen","pri":2,"zh":["更上一层楼！"],"en":"Higher still!","del":"command","fb":"great"},
    "title.revoke": {"who":"gen","pri":2,"zh":["臣……遵命。"],"en":"I… obey.","del":"sigh","fb":"miss"},
    "title.passedOver": {"who":"gen","pri":1,"zh":["哼……"],"en":"Hmph…","del":"command","fb":"~grumble"},
    "title.rankUp": {"who":"ruler","pri":3,"zh":["威加四海！"],"en":"Our might spans the four seas!","del":"command","fb":"victory","court":1},
    "item.epic": {"who":"gen","pri":2,"zh":["好一件宝物！"],"en":"What a treasure!","del":"command","fb":"great"},
    "item.legendary": {"who":"gen","pri":3,"zh":["神兵在手，天下无敌！"],"en":"With this divine weapon, none can stand against me!","del":"command","fb":"special"},
    "tourney.enter": {"who":"gen","pri":2,"zh":["天下英雄，尽在此地！"],"en":"All the heroes under heaven are here!","del":"command","fb":"duel"},
    "tourney.win": {"who":"gen","pri":3,"zh":["天下第一！"],"en":"First under heaven!","del":"shout","fb":"victory","scene":"battle"},
    "bat.select": {"who":"gen","pri":1,"zh":["在！","何事？","请下令！"],"en":"Here!","del":"command","fb":"ack","scene":"battle","cd":2.5},
    "bat.move": {"who":"gen","pri":1,"zh":["前进！","跟上！"],"en":"Advance!","del":"command","fb":"move","scene":"battle","cd":3},
    "bat.attack": {"who":"gen","pri":1,"zh":["攻击！","杀过去！"],"en":"Attack!","del":"command","fb":"charge","scene":"battle","cd":3},
    "bat.tactic": {"who":"gen","pri":2,"zh":["看我妙计！","中我计了！"],"en":"Fall to my stratagem!","del":"shout","fb":"special","scene":"battle"},
    "bat.tacticFail": {"who":"gen","pri":1,"zh":["计策被识破了……"],"en":"They saw through it…","del":"sigh","fb":"miss","scene":"battle"},
    "bat.fire": {"who":"gen","pri":2,"zh":["火攻！"],"en":"Fire attack!","del":"shout","fb":"bat.tactic","scene":"battle"},
    "bat.enemyRuler": {"who":"gen","pri":2,"zh":["敌军主将在此！"],"en":"The enemy's lord is here!","del":"shout","fb":"charge","scene":"battle"},
    "bat.reinforce": {"who":"gen","pri":2,"zh":["援军到了！"],"en":"Reinforcements!","del":"shout","fb":"great","scene":"battle"},
    "bat.lowMorale": {"who":"gen","pri":1,"zh":["士气低落……"],"en":"Morale is failing…","del":"sigh","fb":"miss","scene":"battle"},
    "bat.rout": {"who":"gen","pri":2,"zh":["我军败了……"],"en":"We are routed…","del":"sigh","fb":"defeat","scene":"battle"},
    "bat.captured": {"who":"gen","pri":3,"zh":["我……被俘了。"],"en":"I am… taken.","del":"sigh","fb":"defeat","scene":"battle"},
    "bat.cityTaken": {"who":"gen","pri":3,"zh":["城池已破！"],"en":"The city has fallen!","del":"shout","fb":"victory","scene":"battle"},
    "bat.hurt": {"who":"gen","pri":1,"zh":["呃！"],"en":"(pain)","del":"command","fb":"~hurt","scene":"battle"},
    "clash.crit": {"who":"gen","pri":2,"zh":["看招！"],"en":"Take this!","del":"shout","fb":"crit","scene":"battle"},
    "duel.accept": {"who":"target","pri":3,"zh":["来得好！"],"en":"Come on, then!","del":"shout","fb":"duel","scene":"battle"},
    "duel.refuse": {"who":"target","pri":2,"zh":["不与匹夫斗！"],"en":"I do not fight common brutes!","del":"shout","fb":"allyNo","scene":"battle"},
    "duel.win": {"who":"gen","pri":3,"zh":["胜负已分！"],"en":"It is decided!","del":"shout","fb":"victory","scene":"battle"},
    "duel.lose": {"who":"gen","pri":3,"zh":["我输了……"],"en":"I am beaten…","del":"sigh","fb":"defeat","scene":"battle"},
    "duel.parry": {"who":"gen","pri":2,"zh":["看破！"],"en":"Seen through!","del":"shout","fb":"crit","scene":"battle"},
    "duel.guardcrush": {"who":"gen","pri":2,"zh":["破！"],"en":"Break!","del":"shout","fb":"crit","scene":"battle"},
    "duel.finisher": {"who":"gen","pri":3,"zh":["到此为止！"],"en":"This ends now!","del":"shout","fb":"special","scene":"battle"},
    "duel.crit": {"who":"gen","pri":2,"zh":["着！"],"en":"Hit!","del":"shout","fb":"crit","scene":"battle"},
    "tourney.open": {"who":"ruler","pri":3,"zh":["群雄毕至，比武开始！"],"en":"The heroes are gathered: let the contest begin!","del":"command","fb":"attack","court":1},
    "tourney.award": {"who":"ruler","pri":3,"zh":["天下第一，实至名归！"],"en":"First under heaven, and well deserved!","del":"command","fb":"grant","court":1},
    "tourney.lose": {"who":"gen","pri":1,"zh":["技不如人……"],"en":"Outmatched…","del":"sigh","fb":"miss"},
    "ui.generalsOpen": {"who":"ruler","pri":1,"zh":["众将何在？","诸君听令！"],"en":"Where are my generals?","del":"command","fb":"ack","court":1,"cd":20,"shell":1},
    "ui.titleBoard": {"who":"ruler","pri":1,"zh":["论功行赏！"],"en":"Reward by merit!","del":"command","fb":"grant","court":1,"cd":20,"shell":1},
    "ui.shopOpen": {"who":"merchant","pri":1,"zh":["客官里面请！","新到的好货！"],"en":"Come in, come in! Fresh goods!","del":"command","fb":"ack","cd":20,"shell":1},
    "ui.save": {"who":"gen","pri":1,"zh":["已记录在案。"],"en":"It is recorded.","del":"command","fb":"ack","cd":20,"shell":1},
    "ui.tourneyAnnounce": {"who":"herald","pri":2,"zh":["天下英雄，会于平乐！"],"en":"Heroes of the realm, gather at Pingle!","del":"command","fb":"tourney.open","tpl":{"city":"天下英雄，会于{city}！"},"shell":1},
    "ui.monthStart": {"who":"ruler","pri":1,"zh":["新的一月，诸事待理。"],"en":"A new month; much to do.","del":"command","fb":"ack","court":1,"cd":20,"shell":1},
    "evt.card.nature": {"who":"gen","pri":1,"zh":["天有异象，请主公定夺。"],"en":"Heaven sends a sign. Your decision, my lord.","del":"command","fb":"ack"},
    "evt.card.society": {"who":"gen","pri":1,"zh":["城中有事，请主公定夺。"],"en":"Trouble in the city. What are your orders?","del":"command","fb":"ack"},
    "evt.card.court": {"who":"gen","pri":1,"zh":["朝中有议，请主公裁决。"],"en":"The court awaits your ruling.","del":"command","fb":"ack"},
    "evt.card.people": {"who":"gen","pri":1,"zh":["有人求见主公。"],"en":"Someone seeks an audience, my lord.","del":"command","fb":"ack"},
    "evt.card.global": {"who":"gen","pri":2,"zh":["天下大势有变！"],"en":"The tide of the realm is turning!","del":"command","fb":"ack"},
    "evt.choice.good": {"who":"gen","pri":1,"zh":["此事办妥了！"],"en":"It is settled well!","del":"command","fb":"great"},
    "evt.choice.bad": {"who":"gen","pri":1,"zh":["事与愿违……"],"en":"It did not go as hoped…","del":"sigh","fb":"miss"},
    "fest.open": {"who":"ruler","pri":2,"zh":["佳节同庆！","与民同乐！"],"en":"Let us celebrate together!","del":"command","fb":"victory","court":1},
    "wenhui.win": {"who":"gen","pri":2,"zh":["文章千古事！"],"en":"Writing endures a thousand ages!","del":"command","fb":"great"},
    "debate.stance.yinjing": {"who":"gen","pri":1,"zh":["子曰——"],"en":"The Master said—","del":"command","fb":"ack"},
    "debate.stance.sheyu": {"who":"gen","pri":1,"zh":["譬如——"],"en":"It is like—","del":"command","fb":"ack"},
    "debate.stance.bonan": {"who":"gen","pri":1,"zh":["此言差矣！"],"en":"You are mistaken!","del":"command","fb":"ack"},
    "oath.swear": {"who":"gen","pri":3,"zh":["不求同年同月同日生，但愿同年同月同日死！"],"en":"Not born on the same day, but let us die on the same day!","del":"command","fb":"thanks"},
    "marriage.accept": {"who":"target","pri":2,"zh":["结秦晋之好！"],"en":"Let our houses be joined!","del":"command","fb":"allyYes"},
    "submit.offer": {"who":"target","pri":3,"zh":["愿举州相让。"],"en":"I offer you my province.","del":"command","fb":"thanks"},
    "victory.wangdao": {"who":"ruler","pri":3,"zh":["王道荡荡，天下归心！"],"en":"The Kingly Way prevails; all hearts turn to us!","del":"command","fb":"victory","court":1},
    "cmd.build.start": {"who":"gen","pri":1,"zh":["动工！"],"en":"Break ground!","del":"command","fb":"work"},
    "build.done": {"who":"gen","pri":2,"zh":["大功落成！"],"en":"The work is complete!","del":"command","fb":"great"},
    "cmd.caravan.start": {"who":"gen","pri":1,"zh":["商队出发！"],"en":"The caravan sets out!","del":"command","fb":"move"},
    "caravan.return": {"who":"gen","pri":2,"zh":["满载而归！"],"en":"Back with full loads!","del":"command","fb":"great"},
    "cmd.explore.start": {"who":"gen","pri":1,"zh":["探访名胜去！"],"en":"Off to explore!","del":"command","fb":"move"},
    "exped.find": {"who":"gen","pri":2,"zh":["有所发现！"],"en":"A discovery!","del":"command","fb":"great"},
    "cmd.gift.start": {"who":"gen","pri":1,"zh":["奉上薄礼。"],"en":"We present a humble gift.","del":"command","fb":"work"},
    "cmd.marriage.start": {"who":"ruler","pri":2,"zh":["愿结姻亲。"],"en":"Let us be joined by marriage.","del":"command","fb":"allyYes","court":1},
    "cmd.tribute.start": {"who":"gen","pri":1,"zh":["岁贡已备。"],"en":"The tribute is ready.","del":"command","fb":"work"},
    "tribute.accept": {"who":"target","pri":2,"zh":["贡礼收下了。"],"en":"Your tribute is accepted.","del":"command","fb":"allyYes"},
    "hostage.depart": {"who":"gen","pri":2,"zh":["臣此去，必不辱命。"],"en":"I go, and will not disgrace you.","del":"command","fb":"move"},
    "hostage.return": {"who":"gen","pri":2,"zh":["臣回来了！"],"en":"I have returned!","del":"command","fb":"thanks"},
    "cmd.truce.start": {"who":"gen","pri":1,"zh":["愿息干戈。"],"en":"Let the weapons rest.","del":"command","fb":"ack"},
    "truce.accept": {"who":"target","pri":2,"zh":["暂且罢兵。"],"en":"We lay down arms for now.","del":"command","fb":"allyYes"},
    "cmd.tradepact.start": {"who":"gen","pri":1,"zh":["互通有无。"],"en":"Let us trade freely.","del":"command","fb":"work"},
    "mission.done": {"who":"ruler","pri":2,"zh":["国策已成！"],"en":"Our policy is achieved!","del":"command","fb":"great","court":1},
  },
  LINES: {
    "zh": {"ack":["遵命！","末将领命！","交给我吧！"],"work":["这就去办！","即刻动身！"],"recruit":["招募义勇！"],"train":["操练！","列阵！"],"search":["出城寻访。"],"move":["出发！","开拔！"],"attack":["全军出击！","出征！"],"great":["大功告成！","幸不辱命！"],"miss":["惭愧……"],"charge":["冲啊！","杀！","随我冲锋！"],"retreat":["撤退！"],"crit":["看招！","着！"],"special":["接我绝技！"],"victory":["我军大胜！","胜了！"],"defeat":["可恶……"],"duel":["谁敢与我一战！"],"allyYes":["愿结盟好。"],"allyNo":["休想！"],"grant":["封赏于你！"],"thanks":["谢主公隆恩！"],"cmd.develop.start":["开垦良田！"],"cmd.develop.great":["五谷丰登！"],"cmd.industry.start":["起炉鼓铸！"],"cmd.industry.great":["百炼成钢！"],"cmd.town.start":["修缮闾里！"],"cmd.town.great":["市井繁华！"],"cmd.recruit.start":["招募义勇！"],"cmd.recruit.great":["万众归心！"],"cmd.train.start":["操练！"],"cmd.train.great":["百战之师！"],"cmd.search.start":["出城寻访。"],"cmd.search.none":["一无所获……"],"cmd.search.talent":["何人扰我清梦？"],"cmd.hire.ask":["先生可愿助我一臂之力？"],"cmd.hire.yes":["愿效犬马之劳！"],"cmd.hire.no":["恕难从命。"],"cmd.move.start":["移驻！"],"cmd.transport.start":["押运粮草！"],"cmd.ally.yes":["愿结盟好。"],"cmd.ally.no":["休想！"],"cmd.discord.ok":["离间之计已成。"],"cmd.persuade.yes":["愿效犬马之劳！"],"cmd.attack.start":["出征！"],"cmd.reward.thanks":["谢主公赏赐！"],"cmd.trade.start":["买卖公道！"],"cmd.appoint.yes":["定不负所托！"],"cmd.market.buy":["好兵器！"],"cmd.endMonth":["今月之事已毕。","传令各城，依计行事。"],"ui.generalOpen":["主公有何吩咐？","末将在！"],"news.succession":["先主之志，吾当继之！"],"title.grant":["封赏于你！","加官进爵！"],"title.accept":["谢主公隆恩！"],"title.promote":["更上一层楼！"],"title.revoke":["臣……遵命。"],"title.passedOver":["哼……"],"title.rankUp":["威加四海！"],"item.epic":["好一件宝物！"],"item.legendary":["神兵在手，天下无敌！"],"tourney.enter":["天下英雄，尽在此地！"],"tourney.win":["天下第一！"],"bat.select":["在！","何事？","请下令！"],"bat.move":["前进！","跟上！"],"bat.attack":["攻击！","杀过去！"],"bat.tactic":["看我妙计！","中我计了！"],"bat.tacticFail":["计策被识破了……"],"bat.fire":["火攻！"],"bat.enemyRuler":["敌军主将在此！"],"bat.reinforce":["援军到了！"],"bat.lowMorale":["士气低落……"],"bat.rout":["我军败了……"],"bat.captured":["我……被俘了。"],"bat.cityTaken":["城池已破！"],"bat.hurt":["呃！"],"clash.crit":["看招！"],"duel.accept":["来得好！"],"duel.refuse":["不与匹夫斗！"],"duel.win":["胜负已分！"],"duel.lose":["我输了……"],"duel.parry":["看破！"],"duel.guardcrush":["破！"],"duel.finisher":["到此为止！"],"duel.crit":["着！"],"tourney.open":["群雄毕至，比武开始！"],"tourney.award":["天下第一，实至名归！"],"tourney.lose":["技不如人……"],"ui.generalsOpen":["众将何在？","诸君听令！"],"ui.titleBoard":["论功行赏！"],"ui.shopOpen":["客官里面请！","新到的好货！"],"ui.save":["已记录在案。"],"ui.tourneyAnnounce":["天下英雄，会于平乐！"],"ui.monthStart":["新的一月，诸事待理。"],"evt.card.nature":["天有异象，请主公定夺。"],"evt.card.society":["城中有事，请主公定夺。"],"evt.card.court":["朝中有议，请主公裁决。"],"evt.card.people":["有人求见主公。"],"evt.card.global":["天下大势有变！"],"evt.choice.good":["此事办妥了！"],"evt.choice.bad":["事与愿违……"],"fest.open":["佳节同庆！","与民同乐！"],"wenhui.win":["文章千古事！"],"debate.stance.yinjing":["子曰——"],"debate.stance.sheyu":["譬如——"],"debate.stance.bonan":["此言差矣！"],"oath.swear":["不求同年同月同日生，但愿同年同月同日死！"],"marriage.accept":["结秦晋之好！"],"submit.offer":["愿举州相让。"],"victory.wangdao":["王道荡荡，天下归心！"],"cmd.build.start":["动工！"],"build.done":["大功落成！"],"cmd.caravan.start":["商队出发！"],"caravan.return":["满载而归！"],"cmd.explore.start":["探访名胜去！"],"exped.find":["有所发现！"],"cmd.gift.start":["奉上薄礼。"],"cmd.marriage.start":["愿结姻亲。"],"cmd.tribute.start":["岁贡已备。"],"tribute.accept":["贡礼收下了。"],"hostage.depart":["臣此去，必不辱命。"],"hostage.return":["臣回来了！"],"cmd.truce.start":["愿息干戈。"],"truce.accept":["暂且罢兵。"],"cmd.tradepact.start":["互通有无。"],"mission.done":["国策已成！"]},
    "ja": {"ack":["ははっ！","かしこまりました！"],"work":["ただちに取りかかります！"],"recruit":["兵を募れ！"],"train":["鍛えよ！"],"search":["人材を探してまいります。"],"move":["出立！"],"attack":["全軍、進め！"],"great":["見事、成し遂げました！"],"miss":["面目ない……"],"charge":["かかれ！","者ども、かかれ！"],"retreat":["退け！"],"crit":["くらえ！"],"special":["我が秘技を見よ！"],"victory":["勝ったぞ！"],"defeat":["無念……"],"duel":["我と勝負せよ！"],"allyYes":["盟を結ぼう。"],"allyNo":["断る！"],"grant":["そなたに位を授ける！"],"thanks":["ありがたき幸せ！"],"cmd.develop.start":["新田を拓け！"],"cmd.develop.great":["五穀豊穣！"],"cmd.industry.start":["炉に火を入れよ！"],"cmd.industry.great":["百錬の鋼なり！"],"cmd.town.start":["町を整えよ！"],"cmd.town.great":["町が賑わっております！"],"cmd.recruit.great":["万民が集いました！"],"cmd.train.great":["百戦錬磨の軍なり！"],"cmd.search.start":["人材を探してまいります。"],"cmd.move.start":["移駐せよ！"],"cmd.transport.start":["兵糧を運べ！"],"cmd.attack.start":["出陣！"],"cmd.build.start":["普請を始めよ！"],"build.done":["見事に落成いたしました！"],"cmd.caravan.start":["隊商、出立！"],"caravan.return":["満載で戻りました！"],"cmd.explore.start":["名所を訪ねてまいります！"],"exped.find":["何か見つけましたぞ！"],"cmd.gift.start":["粗品を献上いたします。"],"cmd.marriage.start":["縁組を結びましょう。"],"cmd.truce.start":["矛を収めましょう。"],"cmd.tradepact.start":["互いに交易いたしましょう。"],"mission.done":["国策、成就いたしました！"],"tourney.open":["群雄集えり、試合を始めよ！"],"tourney.award":["天下一、まことに見事！"],"tourney.win":["天下一なり！"]},
    "ko": {"ack":["분부대로 하겠습니다!"],"work":["즉시 시행하겠습니다!"],"recruit":["병사를 모아라!"],"train":["훈련하라!"],"search":["인재를 찾아 나서겠습니다."],"move":["출발하라!"],"attack":["전군, 진격하라!"],"great":["큰 공을 세웠습니다!"],"miss":["면목이 없습니다……"],"charge":["돌격하라!"],"retreat":["후퇴하라!"],"crit":["받아라!"],"special":["나의 비기를 보아라!"],"victory":["우리가 이겼다!"],"defeat":["분하다……"],"duel":["누가 나와 겨루겠느냐!"],"allyYes":["동맹을 맺읍시다."],"allyNo":["어림없다!"],"grant":["그대에게 벼슬을 내리노라!"],"thanks":["성은이 망극하옵니다!"],"cmd.develop.start":["새 밭을 일구어라!"],"cmd.develop.great":["오곡이 풍성하옵니다!"],"cmd.industry.start":["화로에 불을 지펴라!"],"cmd.industry.great":["백 번 단련한 강철이다!"],"cmd.town.start":["마을을 정비하라!"],"cmd.town.great":["저잣거리가 번성하옵니다!"],"cmd.recruit.great":["만백성이 모여들었습니다!"],"cmd.train.great":["백전의 군대로다!"],"cmd.search.start":["인재를 찾아 나서겠습니다."],"cmd.move.start":["이동하라!"],"cmd.transport.start":["군량을 호송하라!"],"cmd.attack.start":["출정하라!"],"cmd.build.start":["공사를 시작하라!"],"build.done":["공사가 완공되었습니다!"],"cmd.caravan.start":["상단, 출발하라!"],"caravan.return":["가득 싣고 돌아왔습니다!"],"cmd.explore.start":["명승지를 탐방하러 가겠습니다!"],"exped.find":["무언가를 찾아냈습니다!"],"cmd.gift.start":["약소한 예물을 바칩니다."],"cmd.marriage.start":["혼인으로 맺어집시다."],"cmd.truce.start":["창을 거둡시다."],"cmd.tradepact.start":["서로 교역합시다."],"mission.done":["국책을 이루었습니다!"],"tourney.open":["영웅들이 모였다, 시합을 시작하라!"],"tourney.award":["천하제일, 그 이름에 걸맞도다!"],"tourney.win":["천하제일이다!"]},
    "vi": {"ack":["Tuân lệnh!"],"work":["Thần đi làm ngay!"],"recruit":["Chiêu mộ nghĩa binh!"],"train":["Luyện binh!"],"search":["Thần đi tìm hiền tài."],"move":["Xuất phát!"],"attack":["Toàn quân xuất kích!"],"great":["Đại công cáo thành!"],"miss":["Thần hổ thẹn…"],"charge":["Xung phong!"],"retreat":["Rút lui!"],"crit":["Đỡ này!"],"special":["Hãy xem tuyệt kỹ của ta!"],"victory":["Ta thắng rồi!"],"defeat":["Đáng hận…"],"duel":["Ai dám đấu với ta!"],"allyYes":["Xin kết đồng minh."],"allyNo":["Đừng hòng!"],"grant":["Ta phong tước cho ngươi!"],"thanks":["Đội ơn chúa công!"],"cmd.develop.start":["Khai khẩn ruộng mới!"],"cmd.develop.great":["Ngũ cốc được mùa!"],"cmd.industry.start":["Đốt lò lên!"],"cmd.industry.great":["Thép trăm lần tôi luyện!"],"cmd.town.start":["Sửa sang phố phường!"],"cmd.town.great":["Phố chợ phồn thịnh!"],"cmd.recruit.great":["Muôn dân quy phục!"],"cmd.train.great":["Đạo quân trăm trận!"],"cmd.search.start":["Thần đi tìm hiền tài."],"cmd.move.start":["Chuyển quân!"],"cmd.transport.start":["Áp tải lương thảo!"],"cmd.attack.start":["Xuất chinh!"],"cmd.build.start":["Khởi công!"],"build.done":["Công trình đã hoàn thành!"],"cmd.caravan.start":["Đoàn buôn lên đường!"],"caravan.return":["Trở về đầy ắp hàng!"],"cmd.explore.start":["Đi thám hiểm danh thắng!"],"exped.find":["Có phát hiện rồi!"],"cmd.gift.start":["Xin dâng lễ mọn."],"cmd.marriage.start":["Xin kết thông gia."],"cmd.truce.start":["Xin tạm ngưng binh đao."],"cmd.tradepact.start":["Cùng nhau giao thương."],"mission.done":["Quốc sách đã thành!"],"tourney.open":["Anh hùng hội tụ, tỉ võ bắt đầu!"],"tourney.award":["Thiên hạ đệ nhất, thật xứng danh!"],"tourney.win":["Thiên hạ đệ nhất!"]},
    "ms": {"ack":["Siap, Tuanku!"],"work":["Segera dilaksanakan!"],"recruit":["Kumpulkan pasukan!"],"train":["Berlatih!"],"search":["Hamba pergi mencari orang berbakat."],"move":["Berangkat!"],"attack":["Seluruh pasukan, serbu!"],"great":["Berhasil gemilang!"],"miss":["Ampun, Tuanku…"],"charge":["Serbu!"],"retreat":["Mundur!"],"crit":["Rasakan ini!"],"special":["Lihatlah jurus hamba!"],"victory":["Kita menang!"],"defeat":["Celaka…"],"duel":["Siapa berani melawanku!"],"allyYes":["Mari bersekutu."],"allyNo":["Tidak sudi!"],"grant":["Kuberi engkau gelar!"],"thanks":["Terima kasih, Tuanku!"],"cmd.develop.start":["Buka sawah baru!"],"cmd.develop.great":["Panen melimpah!"],"cmd.industry.start":["Nyalakan tungku!"],"cmd.industry.great":["Baja seratus tempaan!"],"cmd.town.start":["Perbaiki kampung!"],"cmd.town.great":["Pasar ramai sekali!"],"cmd.recruit.great":["Rakyat berbondong-bondong datang!"],"cmd.train.great":["Pasukan seratus pertempuran!"],"cmd.search.start":["Hamba pergi mencari orang berbakat."],"cmd.move.start":["Pindahkan pasukan!"],"cmd.transport.start":["Kawal perbekalan!"],"cmd.attack.start":["Berangkat perang!"],"cmd.build.start":["Mulai membangun!"],"build.done":["Bangunan telah selesai!"],"cmd.caravan.start":["Kafilah berangkat!"],"caravan.return":["Pulang dengan muatan penuh!"],"cmd.explore.start":["Pergi menjelajah!"],"exped.find":["Ada penemuan!"],"cmd.gift.start":["Terimalah hadiah kecil ini."],"cmd.marriage.start":["Mari bersatu lewat pernikahan."],"cmd.truce.start":["Mari letakkan senjata."],"cmd.tradepact.start":["Mari berdagang bersama."],"mission.done":["Kebijakan negara tercapai!"],"tourney.open":["Para pahlawan berkumpul, mulai bertanding!"],"tourney.award":["Nomor satu di bawah langit, sungguh layak!"],"tourney.win":["Nomor satu di bawah langit!"]},
    "mn": {"ack":["Зарлигаар!"],"work":["Одоо хийнэ!"],"recruit":["Цэрэг дайчил!"],"train":["Бэлтгэл хий!"],"search":["Хүн олохоор явъя."],"move":["Мордъё!"],"attack":["Бүх цэрэг, довтол!"],"great":["Амжилттай!"],"miss":["Уучлаарай…"],"charge":["Хурай!","Довтол!"],"retreat":["Ухар!"],"crit":["Энийг ав!"],"special":["Миний ур чадварыг хар!"],"victory":["Бид яллаа!"],"defeat":["Харамсалтай…"],"duel":["Хэн надтай тулалдана!"],"allyYes":["Холбоотон болъё."],"allyNo":["Үгүй!"],"grant":["Чамд цол олгоё!"],"thanks":["Баярлалаа, хаан минь!"],"cmd.develop.start":["Шинэ тариалан эхлүүл!"],"cmd.develop.great":["Таван тариа арвин!"],"cmd.industry.start":["Зуухаа асаа!"],"cmd.industry.great":["Зуун удаа хатуужсан ган!"],"cmd.town.start":["Хотоо засварла!"],"cmd.town.great":["Зах худалдаа цэцэглэж байна!"],"cmd.recruit.great":["Түмэн олон нэгдэв!"],"cmd.train.great":["Зуун тулааны цэрэг!"],"cmd.search.start":["Хүн олохоор явъя."],"cmd.move.start":["Нүүлгэ!"],"cmd.transport.start":["Хүнс тээвэрлэ!"],"cmd.attack.start":["Аян дайнд мордъё!"],"cmd.build.start":["Барилга эхлүүл!"],"build.done":["Барилга дууслаа!"],"cmd.caravan.start":["Жингийн цуваа мордлоо!"],"caravan.return":["Дүүрэн ачаатай ирлээ!"],"cmd.explore.start":["Газар судлахаар явъя!"],"exped.find":["Нэг юм оллоо!"],"cmd.gift.start":["Өчүүхэн бэлэг өргөе."],"cmd.marriage.start":["Ураг барилдъя."],"cmd.truce.start":["Зэвсгээ хураая."],"cmd.tradepact.start":["Харилцан худалдаа хийе."],"mission.done":["Төрийн бодлого биеллээ!"],"tourney.open":["Баатрууд цугларлаа, тэмцээн эхэлье!"],"tourney.award":["Тэнгэр доорх нэгдүгээр, үнэхээр зохистой!"],"tourney.win":["Тэнгэр доорх нэгдүгээр!"]},
    "kk": {"ack":["Құп болады!"],"work":["Қазір орындаймын!"],"recruit":["Әскер жина!"],"train":["Жаттық!"],"search":["Дарын іздеп барамын."],"move":["Аттан!"],"attack":["Барша әскер, шабуыл!"],"great":["Ұлы жеңіс!"],"miss":["Кешіріңіз…"],"charge":["Алға!","Шабуыл!"],"retreat":["Шегін!"],"crit":["Мә, ал!"],"special":["Менің өнерімді көр!"],"victory":["Жеңдік!"],"defeat":["Қап…"],"duel":["Кім менімен жекпе-жекке шығады!"],"allyYes":["Одақ құрайық."],"allyNo":["Жоқ!"],"grant":["Саған атақ беремін!"],"thanks":["Рақмет, тақсыр!"],"cmd.develop.start":["Жаңа егістік ашыңдар!"],"cmd.develop.great":["Мол астық!"],"cmd.industry.start":["Пешті жағыңдар!"],"cmd.industry.great":["Жүз рет шыңдалған болат!"],"cmd.town.start":["Қаланы жөндеңдер!"],"cmd.town.great":["Базар гүлденді!"],"cmd.recruit.great":["Мың сан халық жиналды!"],"cmd.train.great":["Жүз шайқастың әскері!"],"cmd.search.start":["Дарын іздеп барамын."],"cmd.move.start":["Көшіріңдер!"],"cmd.transport.start":["Азықты жеткізіңдер!"],"cmd.attack.start":["Жорыққа аттан!"],"cmd.build.start":["Құрылысты бастаңдар!"],"build.done":["Құрылыс аяқталды!"],"cmd.caravan.start":["Керуен жолға шықты!"],"caravan.return":["Толы жүкпен оралдық!"],"cmd.explore.start":["Жер шолуға барамыз!"],"exped.find":["Бір нәрсе таптық!"],"cmd.gift.start":["Шағын сыйлық ұсынамыз."],"cmd.marriage.start":["Құда болайық."],"cmd.truce.start":["Қаруды тастайық."],"cmd.tradepact.start":["Өзара сауда жасайық."],"mission.done":["Мемлекеттік саясат орындалды!"],"tourney.open":["Батырлар жиналды, сайыс басталсын!"],"tourney.award":["Аспан астындағы бірінші, лайықты!"],"tourney.win":["Аспан астындағы бірінші!"]},
    "pra": {"ack":["जं देवो आणवेदि!"],"work":["दाणिं करेमि!"],"recruit":["सेण्णं संगेण्हध!"],"train":["अब्भसह!"],"search":["गुणिं अण्णेसामि।"],"move":["गच्छामो!"],"attack":["सव्वे, पहरह!"],"great":["सिद्धं!"],"miss":["खमीअदु…"],"charge":["जअदु!","पहरह!"],"retreat":["ओसरह!"],"crit":["गेण्ह!"],"special":["पेक्ख मे कोसल्लं!"],"victory":["विजओ अम्हाणं!"],"defeat":["हद्धी…"],"duel":["को मए सह जुज्झिस्सदि!"],"allyYes":["संधिं करेम्ह।"],"allyNo":["ण कदा वि!"],"grant":["पदं दे देमि!"],"thanks":["अणुग्गहीदो म्हि!"]},
    "sa": {"ack":["यथाज्ञापयति देवः!"],"work":["इदानीमेव करोमि!"],"recruit":["सैन्यं संगृह्णीत!"],"train":["अभ्यसत!"],"search":["गुणिनमन्विष्यामि।"],"move":["प्रस्थीयताम्!"],"attack":["सर्वसेने, आक्रमत!"],"great":["सिद्धम्!"],"miss":["क्षम्यताम्…"],"charge":["जय!","आक्रमत!"],"retreat":["अपसरत!"],"crit":["गृहाण!"],"special":["पश्य मे कौशलम्!"],"victory":["विजयोऽस्माकम्!"],"defeat":["हा धिक्…"],"duel":["को मया सह योत्स्यते!"],"allyYes":["सन्धिं कुर्मः।"],"allyNo":["न कदापि!"],"grant":["पदं ते ददामि!"],"thanks":["अनुगृहीतोऽस्मि!"]},
    "ta": {"ack":["உத்தரவு, அரசே!"],"work":["உடனே செய்கிறேன்!"],"recruit":["படை திரட்டு!"],"train":["பயிற்சி செய்!"],"search":["அறிஞரைத் தேடிச் செல்கிறேன்."],"move":["புறப்படு!"],"attack":["படையே, தாக்கு!"],"great":["பெருவெற்றி!"],"miss":["மன்னியுங்கள்…"],"charge":["முன்னேறு!","தாக்கு!"],"retreat":["பின்வாங்கு!"],"crit":["வாங்கிக்கொள்!"],"special":["என் கலையைப் பார்!"],"victory":["நாம் வென்றோம்!"],"defeat":["ஐயோ…"],"duel":["என்னுடன் போரிட யார் துணிவார்!"],"allyYes":["நட்புக் கொள்வோம்."],"allyNo":["ஒருபோதும் இல்லை!"],"grant":["உனக்குப் பட்டம் தருகிறேன்!"],"thanks":["நன்றி, அரசே!"],"cmd.develop.start":["புதிய நிலத்தை உழுங்கள்!"],"cmd.develop.great":["அமோக விளைச்சல்!"],"cmd.industry.start":["உலையை மூட்டுங்கள்!"],"cmd.industry.great":["நூறு முறை வடித்த எஃகு!"],"cmd.town.start":["ஊரைச் சீரமையுங்கள்!"],"cmd.town.great":["சந்தை செழிக்கிறது!"],"cmd.recruit.great":["மக்கள் திரண்டு வந்தனர்!"],"cmd.train.great":["நூறு போர் கண்ட படை!"],"cmd.search.start":["அறிஞரைத் தேடிச் செல்கிறேன்."],"cmd.move.start":["இடம் மாறுங்கள்!"],"cmd.transport.start":["உணவைக் காவலுடன் கொண்டு செல்லுங்கள்!"],"cmd.attack.start":["போருக்குப் புறப்படு!"],"cmd.build.start":["கட்டத் தொடங்குங்கள்!"],"build.done":["கட்டடம் நிறைவுற்றது!"],"cmd.caravan.start":["வணிகக் குழு புறப்பட்டது!"],"caravan.return":["நிறைந்த சுமையுடன் திரும்பினோம்!"],"cmd.explore.start":["ஆராயச் செல்கிறோம்!"],"exped.find":["ஒன்று கண்டுபிடித்தோம்!"],"cmd.gift.start":["சிறு காணிக்கை அளிக்கிறோம்."],"cmd.marriage.start":["மண உறவால் இணைவோம்."],"cmd.truce.start":["ஆயுதங்களை வைப்போம்."],"cmd.tradepact.start":["ஒருவருக்கொருவர் வணிகம் செய்வோம்."],"mission.done":["அரசுத் திட்டம் நிறைவேறியது!"],"tourney.open":["வீரர்கள் கூடினர், போட்டி தொடங்கட்டும்!"],"tourney.award":["உலகில் முதல்வன், தகுதியானவன்!"],"tourney.win":["உலகில் முதல்வன்!"]},
    "si": {"ack":["එසේය, දේවයන් වහන්ස!"],"work":["දැන්ම කරනවා!"],"recruit":["හමුදාව රැස් කරනු!"],"train":["පුහුණු වෙනු!"],"search":["දක්ෂයන් සොයා යමි."],"move":["පිටත් වෙමු!"],"attack":["මුළු හමුදාවම, පහර දෙනු!"],"great":["ජයග්‍රහණයයි!"],"miss":["සමාවෙන්න…"],"charge":["ඉදිරියට!"],"retreat":["පසු බසිනු!"],"crit":["මෙන්න!"],"special":["මගේ හැකියාව බලනු!"],"victory":["අපි දිනුවා!"],"defeat":["අහෝ…"],"duel":["මා සමඟ සටනට කවුද එන්නේ!"],"allyYes":["මිත්‍ර වෙමු."],"allyNo":["කිසිදා නැත!"],"grant":["ඔබට පදවියක් දෙමි!"],"thanks":["ජය වේවා!"],"cmd.develop.start":["අලුත් කුඹුරු සාරනු!"],"cmd.develop.great":["අස්වැන්න සරුයි!"],"cmd.industry.start":["උදුන දල්වනු!"],"cmd.industry.great":["සිය වරක් තැළූ වානේ!"],"cmd.town.start":["නගරය අලුත්වැඩියා කරනු!"],"cmd.town.great":["වෙළඳපොළ සමෘද්ධයි!"],"cmd.recruit.great":["දහස් ගණන් ජනයා එක්වූහ!"],"cmd.train.great":["සිය සටන් ජයගත් හමුදාව!"],"cmd.search.start":["දක්ෂයන් සොයා යමි."],"cmd.move.start":["ස්ථාන මාරු කරනු!"],"cmd.transport.start":["ආහාර ආරක්ෂාවෙන් ගෙනයනු!"],"cmd.attack.start":["යුද්ධයට පිටත් වෙමු!"],"cmd.build.start":["ඉදිකිරීම අරඹනු!"],"build.done":["ඉදිකිරීම නිම විය!"],"cmd.caravan.start":["වෙළඳ කණ්ඩායම පිටත් විය!"],"caravan.return":["පිරුණු බඩු සමඟ ආපසු ආවෙමු!"],"cmd.explore.start":["ගවේෂණයට යමු!"],"exped.find":["යමක් සොයාගත්තා!"],"cmd.gift.start":["කුඩා තෑග්ගක් පිළිගන්වමු."],"cmd.marriage.start":["විවාහයෙන් එක්වෙමු."],"cmd.truce.start":["ආයුධ බිම තබමු."],"cmd.tradepact.start":["එකිනෙකා සමඟ වෙළඳාම් කරමු."],"mission.done":["රාජ්‍ය ප්‍රතිපත්තිය සාර්ථකයි!"],"tourney.open":["වීරයෝ රැස් වූහ, තරඟය අරඹමු!"],"tourney.award":["ලොව පළමුවැන්නා, සුදුසුමයි!"],"tourney.win":["ලොව පළමුවැන්නා!"]},
    "fa": {"ack":["فرمان شماست!"],"work":["هم‌اکنون!"],"recruit":["سپاه گرد آورید!"],"train":["تمرین کنید!"],"search":["به جستجوی کاردانان می‌روم."],"move":["برویم!"],"attack":["همه، یورش!"],"great":["آفرین!"],"miss":["ببخشید…"],"charge":["به پیش!","یورش!"],"retreat":["عقب‌نشینی!"],"crit":["بگیر!"],"special":["هنر مرا ببین!"],"victory":["پیروز شدیم!"],"defeat":["دریغا…"],"duel":["کیست که با من نبرد کند؟"],"allyYes":["پیمان ببندیم."],"allyNo":["هرگز!"],"grant":["تو را لقب می‌دهم!"],"thanks":["سپاس، شاهنشاه!"],"cmd.develop.start":["زمین تازه را شخم بزنید!"],"cmd.develop.great":["خرمن پربار!"],"cmd.industry.start":["کوره‌ها را بیفروزید!"],"cmd.industry.great":["پولادِ صدبار آبدیده!"],"cmd.town.start":["کوی‌ها را آباد کنید!"],"cmd.town.great":["بازار پررونق است!"],"cmd.recruit.great":["هزاران تن به ما پیوستند!"],"cmd.train.great":["سپاهِ صد نبرد!"],"cmd.search.start":["به جستجوی کاردانان می‌روم."],"cmd.move.start":["جابه‌جا شوید!"],"cmd.transport.start":["آذوقه را بدرقه کنید!"],"cmd.attack.start":["به جنگ!"],"cmd.build.start":["ساختن را آغاز کنید!"],"build.done":["بنا به پایان رسید!"],"cmd.caravan.start":["کاروان به راه افتاد!"],"caravan.return":["با بار پر بازگشتیم!"],"cmd.explore.start":["به کاوش می‌رویم!"],"exped.find":["چیزی یافتیم!"],"cmd.gift.start":["پیشکشی ناچیز تقدیم می‌کنیم."],"cmd.marriage.start":["با پیوند زناشویی یکی شویم."],"cmd.truce.start":["جنگ‌افزار فرو نهیم."],"cmd.tradepact.start":["با هم داد و ستد کنیم."],"mission.done":["سیاست کشور به انجام رسید!"],"tourney.open":["پهلوانان گرد آمدند، نبرد آغاز شود!"],"tourney.award":["نخستینِ جهان، به‌راستی سزاوار!"],"tourney.win":["نخستینِ جهان!"]},
    "syc": {"ack":["ʔēn, māry!"],"work":["hāšā ʕābed nā!"],"recruit":["kannešw ḥaylā!"],"train":["ʔetdarrašw!"],"search":["ʔāzel nā wa-bāʕē nā."],"move":["nēzal!"],"attack":["kulkon, qrubw!"],"great":["šappīr!"],"miss":["šbuq lī…"],"charge":["lqrābā!"],"retreat":["hpukw!"],"crit":["sab!"],"special":["ḥzaw ʔummānūtī!"],"victory":["zkayn!"],"defeat":["way lī…"],"duel":["mannū neqrob ʕammī?"],"allyYes":["nqīm qyāmā."],"allyNo":["lā lʕālam!"],"grant":["yāheb nā lāk ʔīqārā!"],"thanks":["ṭaybūtāk, māry!"]},
    "ka": {"ack":["დიახ, ბატონო!"],"work":["ახლავე!"],"recruit":["შეკრიბეთ ლაშქარი!"],"train":["ივარჯიშეთ!"],"search":["წავალ და მოვძებნი."],"move":["წავედით!"],"attack":["ყველამ, შეუტიეთ!"],"great":["საუცხოოა!"],"miss":["მაპატიეთ…"],"charge":["წინ!","გაუმარჯოს!"],"retreat":["უკან დაიხიეთ!"],"crit":["აჰა!"],"special":["იხილეთ ჩემი ხელოვნება!"],"victory":["გავიმარჯვეთ!"],"defeat":["ვაიმე…"],"duel":["ვინ შემებრძოლება?"],"allyYes":["მოკავშირეები ვიყოთ."],"allyNo":["არასოდეს!"],"grant":["წოდებას გიბოძებ!"],"thanks":["მადლობა, ბატონო!"],"cmd.develop.start":["ახალი ყანა მოხნეთ!"],"cmd.develop.great":["უხვი მოსავალი!"],"cmd.industry.start":["ქურა აანთეთ!"],"cmd.industry.great":["ასჯერ წრთობილი ფოლადი!"],"cmd.town.start":["ქალაქი მოაწესრიგეთ!"],"cmd.town.great":["ბაზარი ჰყვავის!"],"cmd.recruit.great":["ათასობით ხალხი შემოგვიერთდა!"],"cmd.train.great":["ასი ბრძოლის ლაშქარი!"],"cmd.search.start":["წავალ და ნიჭიერებს მოვძებნი."],"cmd.move.start":["გადაადგილდით!"],"cmd.transport.start":["სურსათი გააცილეთ!"],"cmd.attack.start":["ლაშქრობაში!"],"cmd.build.start":["მშენებლობა დაიწყეთ!"],"build.done":["მშენებლობა დასრულდა!"],"cmd.caravan.start":["ქარავანი გაემგზავრა!"],"caravan.return":["სავსე ტვირთით დავბრუნდით!"],"cmd.explore.start":["დასაზვერად მივდივართ!"],"exped.find":["რაღაც ვიპოვეთ!"],"cmd.gift.start":["მცირე ძღვენს მოგართმევთ."],"cmd.marriage.start":["ქორწინებით დავუკავშირდეთ."],"cmd.truce.start":["იარაღი დავყაროთ."],"cmd.tradepact.start":["ერთმანეთთან ვივაჭროთ."],"mission.done":["სახელმწიფო საქმე აღსრულდა!"],"tourney.open":["გმირები შეიკრიბნენ, დაიწყოს შეჯიბრი!"],"tourney.award":["ქვეყნად პირველი, ღირსეულად!"],"tourney.win":["ქვეყნად პირველი!"]},
    "ar": {"ack":["سمعاً وطاعة!"],"work":["حالاً!"],"recruit":["اجمعوا الجند!"],"train":["تدرّبوا!"],"search":["سأبحث عن الأكفاء."],"move":["هيا بنا!"],"attack":["يا قوم، احملوا!"],"great":["تمّ الأمر!"],"miss":["عفواً…"],"charge":["إلى الأمام!","احملوا!"],"retreat":["تراجعوا!"],"crit":["خذها!"],"special":["انظر إلى مهارتي!"],"victory":["انتصرنا!"],"defeat":["يا للخسارة…"],"duel":["من يبارزني؟"],"allyYes":["فلنتحالف."],"allyNo":["أبداً!"],"grant":["أمنحك لقباً!"],"thanks":["شكراً يا مولاي!"],"cmd.develop.start":["احرثوا أرضاً جديدة!"],"cmd.develop.great":["حصاد وفير!"],"cmd.industry.start":["أوقدوا الأفران!"],"cmd.industry.great":["فولاذ سُقي مئة مرة!"],"cmd.town.start":["أصلحوا الأحياء!"],"cmd.town.great":["الأسواق مزدهرة!"],"cmd.recruit.great":["أقبل الناس بالآلاف!"],"cmd.train.great":["جيش المئة معركة!"],"cmd.search.start":["سأبحث عن الأكفاء."],"cmd.move.start":["انتقلوا!"],"cmd.transport.start":["احرسوا المؤن!"],"cmd.attack.start":["إلى الحرب!"],"cmd.build.start":["ابدؤوا البناء!"],"build.done":["اكتمل البناء!"],"cmd.caravan.start":["انطلقت القافلة!"],"caravan.return":["عدنا بأحمال وافرة!"],"cmd.explore.start":["نمضي للاستكشاف!"],"exped.find":["وجدنا شيئاً!"],"cmd.gift.start":["نقدّم هدية متواضعة."],"cmd.marriage.start":["فلنتصاهر."],"cmd.truce.start":["فلنضع السلاح."],"cmd.tradepact.start":["فلنتبادل التجارة."],"mission.done":["تحققت سياسة الدولة!"],"tourney.open":["اجتمع الأبطال، فليبدأ النزال!"],"tourney.award":["الأول تحت السماء، وعن جدارة!"],"tourney.win":["الأول تحت السماء!"]},
    "gez": {"ack":["እወ፡ እግዚእየ!"],"work":["ይእዜ እገብር!"],"recruit":["አስተጋብኡ ሐራ!"],"train":["ተመሀሩ!"],"search":["አሐውር ወአኀሥሥ።"],"move":["ንሑር!"],"attack":["ኵልክሙ፡ ተቃተሉ!"],"great":["ሠናይ!"],"miss":["ስረይ ሊተ…"],"charge":["ሞዐ!"],"retreat":["ተመየጡ!"],"crit":["ንሣእ!"],"special":["ርኢ ጥበብየ!"],"victory":["ሞዕነ!"],"defeat":["አሌ ሊተ…"],"duel":["መኑ ይትቃተለኒ?"],"allyYes":["ንግበር ኪዳነ።"],"allyNo":["አልቦ!"],"grant":["እሁበከ ክብረ!"],"thanks":["ብሩክ፡ ንጉሥ!"]},
    "la": {"ack":["Ita, domine!","Fiat!"],"work":["Statim faciam!"],"recruit":["Milites conscribite!"],"train":["Exercemini!"],"search":["Viros idoneos quaeram."],"move":["Proficiscimur!"],"attack":["Omnes, impetum facite!"],"great":["Optime factum!"],"miss":["Ignosce mihi…"],"charge":["Ad arma!","Feri!"],"retreat":["Receptui canite!"],"crit":["Hoc habe!"],"special":["Ecce artem meam!"],"victory":["Vicimus!"],"defeat":["Vae mihi…"],"duel":["Quis mecum pugnabit?"],"allyYes":["Foedus faciamus."],"allyNo":["Numquam!"],"grant":["Te honore orno!"],"thanks":["Gratias tibi ago, domine!"]},
    "grc": {"ack":["Ναί, δέσποτα!"],"work":["Εὐθέως ποιήσω!"],"recruit":["Στρατολογεῖτε!"],"train":["Γυμνάζεσθε!"],"search":["Ζητήσω ἄνδρας ἀγαθούς."],"move":["Ἄγωμεν!"],"attack":["Πάντες, ὁρμᾶτε!"],"great":["Κάλλιστα!"],"miss":["Συγγνώμην…"],"charge":["Ἀλαλαί!","Ὁρμᾶτε!"],"retreat":["Ἀναχωρεῖτε!"],"crit":["Λαβέ!"],"special":["Ἰδοὺ ἡ τέχνη μου!"],"victory":["Νενικήκαμεν!"],"defeat":["Οἴμοι…"],"duel":["Τίς μοι μαχεῖται;"],"allyYes":["Σπονδὰς ποιησώμεθα."],"allyNo":["Οὐδέποτε!"],"grant":["Τιμῶ σε ἀξιώματι!"],"thanks":["Χάρις σοι, δέσποτα!"]},
    "got": {"ack":["Ja, frauja!"],"work":["Suns taujau!"],"recruit":["Galaþoþ hari!"],"train":["Arbaidjiþ!"],"search":["Sokja mannans godans."],"move":["Gaggam!"],"attack":["Gaggiþ du waihjon!"],"great":["Waila!"],"miss":["Wai…"],"charge":["~roar","Gaggiþ!"],"retreat":["Gawandeiþ!"],"crit":["Nim!"],"special":["Saiƕ!"],"victory":["Sigis!"],"defeat":["Wai mis…"],"duel":["Ƕas weihiþ miþ mis?"],"allyYes":["Gawairþi!"],"allyNo":["Ni!"],"grant":["Giba þus mizdon!"],"thanks":["Awiliuþ, frauja!"]},
    "cy": {"ack":["Ie, arglwydd!"],"work":["Ar unwaith!"],"recruit":["Casglwch y llu!"],"train":["Ymarferwch!"],"search":["Af i chwilio."],"move":["Ymaith!"],"attack":["Pawb, ymosodwch!"],"great":["Campus!"],"miss":["Mae'n ddrwg gen i…"],"charge":["I'r gad!"],"retreat":["Encilio!"],"crit":["Cymer hwn!"],"special":["Gwelwch fy nawn!"],"victory":["Buddugoliaeth!"],"defeat":["Gwae fi…"],"duel":["Pwy a ymladd â mi?"],"allyYes":["Byddwn gyfeillion."],"allyNo":["Byth!"],"grant":["Rhoddaf it urddas!"],"thanks":["Diolch, arglwydd!"],"cmd.develop.start":["Arddwch dir newydd!"],"cmd.develop.great":["Cynhaeaf toreithiog!"],"cmd.industry.start":["Cyneuwch y ffwrneisi!"],"cmd.industry.great":["Dur a dymherwyd ganwaith!"],"cmd.town.start":["Trwsiwch y strydoedd!"],"cmd.town.great":["Mae'r farchnad yn ffynnu!"],"cmd.recruit.great":["Daeth miloedd atom!"],"cmd.train.great":["Byddin can brwydr!"],"cmd.search.start":["Af i chwilio am ddoniau."],"cmd.move.start":["Symudwch!"],"cmd.transport.start":["Hebryngwch y cyflenwadau!"],"cmd.attack.start":["I ryfel!"],"cmd.build.start":["Dechreuwch adeiladu!"],"build.done":["Mae'r gwaith wedi'i orffen!"],"cmd.caravan.start":["Mae'r fintai fasnach ar ei ffordd!"],"caravan.return":["Yn ôl â llwythi llawn!"],"cmd.explore.start":["Awn i archwilio!"],"exped.find":["Darganfyddiad!"],"cmd.gift.start":["Cyflwynwn rodd fechan."],"cmd.marriage.start":["Unwn trwy briodas."],"cmd.truce.start":["Rhown yr arfau i lawr."],"cmd.tradepact.start":["Masnachwn â'n gilydd."],"mission.done":["Cyflawnwyd polisi'r deyrnas!"],"tourney.open":["Daeth yr arwyr ynghyd, dechreued yr ornest!"],"tourney.award":["Cyntaf dan y nef, a haeddiannol!"],"tourney.win":["Cyntaf dan y nef!"]},
    "ga": {"ack":["Sea, a thiarna!"],"work":["Láithreach!"],"recruit":["Bailígí an slua!"],"train":["Cleachtaigí!"],"search":["Rachaidh mé ar lorg."],"move":["Ar aghaidh linn!"],"attack":["Ionsaígí go léir!"],"great":["Ar fheabhas!"],"miss":["Is oth liom…"],"charge":["Abú!"],"retreat":["Cúlaígí!"],"crit":["Seo duit!"],"special":["Féach ar mo chumas!"],"victory":["Bua!"],"defeat":["Mo léan…"],"duel":["Cé a throidfidh liom?"],"allyYes":["Bímis inár gcairde."],"allyNo":["Choíche!"],"grant":["Bronnaim céim ort!"],"thanks":["Go raibh maith agat, a thiarna!"],"cmd.develop.start":["Treabhaigí talamh nua!"],"cmd.develop.great":["Fómhar flúirseach!"],"cmd.industry.start":["Lasaigí na foirnéisí!"],"cmd.industry.great":["Cruach a cruadhaíodh céad uair!"],"cmd.town.start":["Deisígí na sráideanna!"],"cmd.town.great":["Tá an margadh faoi bhláth!"],"cmd.recruit.great":["Tháinig na mílte chugainn!"],"cmd.train.great":["Arm céad cath!"],"cmd.search.start":["Rachaidh mé ar lorg daoine cumasacha."],"cmd.move.start":["Bogaigí!"],"cmd.transport.start":["Tionlacaigí na soláthairtí!"],"cmd.attack.start":["Chun cogaidh!"],"cmd.build.start":["Tosaígí ag tógáil!"],"build.done":["Tá an obair críochnaithe!"],"cmd.caravan.start":["Tá an carbhán ar a bhealach!"],"caravan.return":["Ar ais le hualaí lána!"],"cmd.explore.start":["Ar aghaidh linn ag taiscéaladh!"],"exped.find":["Fuaireamar rud éigin!"],"cmd.gift.start":["Bronnaimid bronntanas beag."],"cmd.marriage.start":["Bímis aontaithe trí phósadh."],"cmd.truce.start":["Leagaimis na hairm."],"cmd.tradepact.start":["Déanaimis trádáil le chéile."],"mission.done":["Tá polasaí na ríochta curtha i gcrích!"],"tourney.open":["Tá na laochra bailithe, tosaíodh an comórtas!"],"tourney.award":["An chéad duine faoin spéir, go tuillte!"],"tourney.win":["An chéad duine faoin spéir!"]},
    "txb": {"ack":["Walo!"],"work":["Kartse!"],"recruit":["~shout"],"train":["~shout"],"search":["~hm"],"move":["~shout"],"attack":["Walo! ~roar"],"great":["Kartse!"],"miss":["~sigh"],"charge":["~roar"],"retreat":["~shout"],"crit":["~shout"],"special":["Ñakte!"],"victory":["Kartse! Kartse!"],"defeat":["~sigh"],"duel":["~roar"],"allyYes":["Kartse."],"allyNo":["~no"],"grant":["Walo!"],"thanks":["Walo!"]},
    "xbc": {"ack":["Bago šao!"],"work":["~hm"],"recruit":["~shout"],"train":["~shout"],"search":["~hm"],"move":["~shout"],"attack":["Šaonanošao!"],"great":["~cheer"],"miss":["~sigh"],"charge":["Šaonanošao!"],"retreat":["~shout"],"crit":["~shout"],"special":["Bago!"],"victory":["Šaonanošao!"],"defeat":["~sigh"],"duel":["~roar"],"allyYes":["~hm"],"allyNo":["~no"],"grant":["Bago šao!"],"thanks":["Bago šao!"]},
    "xmr": {"ack":["Qore!"],"work":["~hm"],"recruit":["~shout"],"train":["~shout"],"search":["~hm"],"move":["~shout"],"attack":["Apedemak!"],"great":["Amani!"],"miss":["~sigh"],"charge":["Apedemak!"],"retreat":["~shout"],"crit":["~shout"],"special":["Apedemak!"],"victory":["Amani! Amani!"],"defeat":["~sigh"],"duel":["Apedemak!"],"allyYes":["Qore."],"allyNo":["~no"],"grant":["Qore!"],"thanks":["Qore! Qore!"]},
    "ber": {"ack":["Ih, agellid!"],"work":["Ih!"],"recruit":["~shout"],"train":["~shout"],"search":["~hm"],"move":["Ɣer zdat!"],"attack":["Ɣer zdat!"],"great":["Agellid!"],"miss":["~sigh"],"charge":["Ɣer zdat!"],"retreat":["~shout"],"crit":["~shout"],"special":["~roar"],"victory":["Agellid! Agellid!"],"defeat":["~sigh"],"duel":["~roar"],"allyYes":["Azul."],"allyNo":["Ala!"],"grant":["Agellid!"],"thanks":["Tanemmirt, agellid!"]},
    "os": {"ack":["Хорз, æлдар!"],"work":["Хорз!"],"recruit":["~shout"],"train":["~shout"],"search":["~hm"],"move":["Размæ!"],"attack":["Размæ!"],"great":["Хорз!"],"miss":["~sigh"],"charge":["Размæ!"],"retreat":["~shout"],"crit":["~shout"],"special":["~roar"],"victory":["Уæлахиз!"],"defeat":["~sigh"],"duel":["~roar"],"allyYes":["Хорз."],"allyNo":["Нæ!"],"grant":["Æлдар!"],"thanks":["Бузныг, æлдар!"]},
  },
  PROFILES: {"herald":{"voice":["m","m2","f"],"rate":0.92,"pitch":-1.5,"gain":1,"note":"the tournament herald, ui.tourneyAnnounce"},"merchant":{"voice":["m2","m","f"],"rate":1.06,"pitch":1,"gain":0.95,"note":"the 胡商 / 海商 and the shopkeeper, ui.shopOpen"}},
  RULER_TAG: {"fa":{"attack":"شاهنشاه! به پیش!","victory":"پیروز!"},"ar":{"attack":"المقه! احملوا!","victory":"حمد المقه!"},"pra":{"ack":"महाणुभाव महाराय!"}},
  SIGNATURE: {"董卓":{"lingua":"zh","text":"顺我者昌，逆我者亡！"},"袁绍":{"lingua":"zh","text":"四世三公，谁敢不从！"},"曹操":{"lingua":"zh","text":"周公吐哺，天下归心！"},"刘备":{"lingua":"zh","text":"汉室可兴！"},"孙坚":{"lingua":"zh","text":"江东子弟，随我来！"},"袁术":{"lingua":"zh","text":"天命在我！"},"公孙瓒":{"lingua":"zh","text":"白马义从，随我冲锋！"},"刘表":{"lingua":"zh","text":"保境安民，荆州无忧。"},"刘焉":{"lingua":"zh","text":"益州，天府之国。"},"马腾":{"lingua":"zh","text":"西凉铁骑，所向披靡！"},"陶谦":{"lingua":"zh","text":"徐州百姓，托付于君。"},"孔融":{"lingua":"zh","text":"座上客常满，樽中酒不空。"},"韩馥":{"lingua":"zh","text":"冀州……容我三思。"},"张鲁":{"lingua":"zh","text":"五斗米道，济世安民。"},"张杨":{"lingua":"zh","text":"并州儿郎，随我来！"},"刘繇":{"lingua":"zh","text":"扬州之地，岂容外人！"},"陆康":{"lingua":"zh","text":"庐江城在人在！"},"孟获":{"lingua":"zh","text":"南中男儿，谁敢来犯！"},"孙策":{"lingua":"zh","text":"小霸王在此！"},"刘璋":{"lingua":"zh","text":"益州之民，休养生息。"},"马超":{"lingua":"zh","text":"锦马超在此！"},"公孙康":{"lingua":"zh","text":"辽东自守，静观其变。"},"公孙度":{"lingua":"zh","text":"辽东之王，岂受汉制！"},"士燮":{"lingua":"zh","text":"交趾四十年太平。"},"卑弥呼":{"lingua":"ja","text":"鬼道をもって国を治めん。","zh":"以鬼道治国。"},"卑弥弓呼":{"lingua":"ja","text":"女王など認めぬ！","zh":"我不认什么女王！"},"故国川王":{"lingua":"ko","text":"백성이 나라의 근본이다!","zh":"百姓乃国之根本！"},"首露王":{"lingua":"ko","text":"구지봉에 하늘의 뜻이 내렸노라!","zh":"龟旨峰上，天意降临！"},"魁头":{"lingua":"mn","text":"Мордъё!","zh":"出发！"},"於夫罗":{"lingua":"kk","text":"Тәңірі жар болсын!","zh":"愿长生天护佑！"},"胡维色迦":{"lingua":"xbc","text":"Šaonanošao!","zh":"王中之王！"},"耶若室利":{"lingua":"pra","text":"जअदु महाराओ!","zh":"大王万胜！"},"迦梨迦罗":{"lingua":"ta","text":"காவிரி எம் உயிர்!","zh":"高韦里河是我们的命！"},"沃洛吉斯":{"lingua":"fa","text":"شاهنشاه منم!","zh":"我乃万王之王！"},"戈契赫尔":{"lingua":"fa","text":"پارس از آن ماست!","zh":"波斯是我们的！"},"阿布加尔":{"lingua":"syc","text":"Māry ʔAbgar malkā!","zh":"我主阿布加尔王！"},"加达拉特":{"lingua":"gez","text":"ንጉሠ አክሱም!","zh":"阿克苏姆之王！"},"康茂德":{"lingua":"la","text":"Hercules Romanus sum!","zh":"我乃罗马的赫拉克勒斯！"},"阿根托科克斯":{"lingua":"cy","text":"Ni ddaw Rhufain i'r mynyddoedd!","zh":"罗马休想踏进群山！"},"巴洛马尔":{"lingua":"got","text":"Hails, þiudan!","zh":"万岁，国王！"},"菲利默":{"lingua":"got","text":"Gaggam!","zh":"我们走！"},"区连":{"lingua":"ms","text":"Kami bebas!","zh":"我们自由了！"}},
  };
})();

;
/* ==== js/voice.js ==== */
'use strict';
/* ==========================================================================
   人声 · SG.Voice（AUDIO-V4 乙部 §B3–§B10；第四版要求 12：每个主菜单动作与战斗里都有人声，按君主与他说的语言）
   每个人说自己的语言（SG.VoiceData.LINGUA，26 种），声音按性别 / 年龄 / 气质（profile），台词编号走登记表
   （SG.VoiceData.CUES → SG.Reg.voiceCues，123 条，缺的沿 fb 回退到核心台词或程序化喊叫），字幕给原文与中文。
   语音包是离线神经 TTS 生成的 Opus（voice/<lingua>-<voice>.js，tools/voice-build/），按语言懒加载；
   Opus 解码失败（较旧的 Safari）时改用 voice/mp3/ 下的同名包；包未到或未解码完时 ≤ 120 ms 内改放程序化喊叫 + 字幕。

   接口（§B7.3）
     SG.Voice.init()                         设置、清单、编解码探测、钩子；不会抛错（audio.js 的 SG.Sfx.init 会调用）
     SG.Voice.say(gen, cue, opts) → Promise<{ dur, text, zh, lingua } | null>
         gen：武将对象 / 姓名 / 'herald' / 'merchant'；opts：{ pri, pan, side, scene: 'strategy'|'battle'|'duel', force, subtitle = true,
               auto（委任 / 快速 / 电脑回合：只放 pri ≥ 2 且只放玩家一方或敌方主将）, player（说话人属于玩家一方）, commander,
               vars: { city }（模板台词）, onStart(dur), waitMs（等片段的上限，缺省 120 ms）, noCry（片段不到时只出字幕，不用喊叫顶替）,
               alive()（片段载入后再问一次：假 = 调用方已换了人，不说） }；片段结束时兑现；被丢弃 / 关闭时为 null
     SG.Voice.cry(gen, kind, opts)            程序化用力声（§B5：light heavy charge hurt knockout shout roar …）
     SG.Voice.crowd(kind, n, opts)           军队群呼（charge cheer dismay）
     SG.Voice.profile(gen | 'herald' | 'merchant', lingua?) → { lingua, voice, pack, sex, age, band, temper, ruler, pitchK, rate,
         presence: { f, q, gain }, body, grit, tremolo, pan, space }   纯函数（测试用）
     SG.Voice.linguaOf(gen) / pickLine(gen, cue, opts) → { lingua, cue, variant, text, zh, cry, pack, clipId }（纯函数）
     SG.Voice.preload(speakers | linguas[, { battle }]) → Promise（说话人 → 只载他用的那个包；语言编号 → 该语言的全部包）
     SG.Voice.prime(gen, cue = 'sig') → Promise<bool>  先载入并解码这句的片段（选君主试听：号令响时就开始，名句一到就能放）
     SG.Voice.settings（§B10.4）  SG.Voice.busy  SG.Voice.log（最近 200 条决定）
     SG.Voice.hooks                          把人声接到现有的指令与战斗事件上（SG.Events 'command' / 'month.phase' /
                                             'faction.succession'，BattleController / BattleView / Clash / DuelGame 的公开方法外包一层；
                                             选君主画面 Game._focusCapital / selectRuler → 试听（rulerPick；退回标题时标题曲回来），
                                             ShopScreen.reveal → item.*（卡片先关则不说），外交 / 任命 / 官制 → 庙堂曲（council），
                                             月末消息 → 他国君主的号令（news），离间被识破 → 对方君主的号令）；
                                             各拥有者直接调用 SG.Voice.say 之后可用 SG.Voice.hooks.off(name) 关掉对应的一层
   SG.VoicePacks.add(meta, base64)           语音包脚本调用（包可先于本文件载入：先排队）
   ========================================================================== */
(function () {
  const W = typeof window !== 'undefined' ? window : globalThis;
  const SG = W.SG = W.SG || {};
  const D = () => SG.VoiceData;
  const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) / 1000;

  // ---------------------------------------------------------------- small helpers --
  function fnv(s) { let h = 2166136261 >>> 0; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  function G() { return SG.G || null; }
  function genOf(x) {
    if (!x) return null;
    if (typeof x === 'object') return x;
    const g = G();
    if (g && g.generals) { const o = g.generals.find(y => y.name === x); if (o) return o; }
    return scenGen(x) || { name: String(x) };
  }
  // scenario rows: name → { war, intel, pol, factionKey, city, culture, born }
  let scenIdx = null;
  function scenIndex() {
    if (scenIdx) return scenIdx;
    scenIdx = { byScen: {}, cityFac: {}, facCult: {}, facKeys: new Set() };
    const S = SG.Scenarios || {};
    for (const k of Object.keys(S)) {
      const sc = S[k]; if (!sc || !sc.Generals) continue;
      const m = scenIdx.byScen[k] = {};
      const cf = scenIdx.cityFac[k] = {};
      for (const l of sc.Factions || []) { const p = l.split('|'); scenIdx.facCult[p[0]] = p[6] || (SG.WorldData ? SG.WorldData.cultureOfFaction(p[0]) : 'han'); scenIdx.facKeys.add(p[0]); }
      for (const l of sc.Generals) {
        const p = l.split('|');
        m[p[0]] = { name: p[0], war: +p[1], intel: +p[2], pol: +p[3], factionKey: p[4] === '-' ? null : p[4], city: p[5], culture: p[9] || null, born: p[10] ? +p[10] : null };
        if (p[4] && p[4] !== '-') (cf[p[5]] = cf[p[5]] || new Set()).add(p[4]);
      }
    }
    return scenIdx;
  }
  function scenName() { const g = G(); return (g && g.scenario) || 'world'; }
  function scenGen(name) {
    const I = scenIndex();
    return (I.byScen[scenName()] || {})[name] || (I.byScen.world || {})[name] || (I.byScen.classic || {})[name] || null;
  }
  function cultureOf(gen) {
    if (gen.culture) return gen.culture;
    const s = scenGen(gen.name); if (s && s.culture) return s.culture;
    try { if (SG.WorldData) return SG.WorldData.cultureOfGeneral(gen.name) || 'han'; } catch (e) { /* 忽略 */ }
    return 'han';
  }
  function facCulture(key) {
    const I = scenIndex();
    if (I.facCult[key]) return I.facCult[key];
    try { if (SG.WorldData) return SG.WorldData.cultureOfFaction(key); } catch (e) { /* 忽略 */ }
    return 'han';
  }
  function sexOf(gen) {
    if (gen.sex) return gen.sex === 'f' ? 'f' : 'm';
    if (gen.female) return 'f';
    try { if (SG.WorldData) return SG.WorldData.sexOf(gen.name) === 'f' ? 'f' : 'm'; } catch (e) { /* 忽略 */ }
    return 'm';
  }
  function bornOf(gen) {
    if (gen.born) return gen.born;
    const s = scenGen(gen.name); if (s && s.born) return s.born;
    try { if (SG.WorldData) return SG.WorldData.bornOf(gen.name); } catch (e) { /* 忽略 */ }
    return null;
  }
  function isRuler(gen) {
    const g = G();
    try { if (g && gen && gen.faction >= 0 && g.factions[gen.faction] && g.factions[gen.faction].ruler === gen.id) return true; } catch (e) { /* 忽略 */ }
    if (gen && gen._ruler) return true;
    // outside a game: the starting rulers of both scenarios
    const S = SG.Scenarios || {};
    for (const k of Object.keys(S)) for (const l of (S[k] && S[k].Factions) || []) if (l.split('|')[2] === gen.name) return true;
    return false;
  }
  function temperOf(gen) {
    const s = (gen.war === undefined && scenGen(gen.name)) || gen;
    const w = s.war | 0, i = s.intel | 0, p = s.pol | 0;
    const m = Math.max(w, i, p);
    if (w === m && w >= i + 6) return 'martial';
    if (i === m && i >= p) return 'scholar';
    if (p === m) return 'statesman';
    return 'martial';
  }

  // ---------------------------------------------------------------- settings (§B10.4; defaults in SG.VoiceData.CONFIG) --
  const SET_IDS = { language: 'audio.voiceLang', frequency: 'audio.voiceFreq', subtitles: 'audio.subtitles', voice: 'audio.voice', readAloud: 'audio.readAloud' };
  const settings = {
    get language() { return getSet('language', 'native'); },
    get frequency() { return getSet('frequency', 'essential'); },
    get subtitles() { return getSet('subtitles', 'both'); },
    get volume() { const v = getSet('voice', 100); return clamp(+v / 100, 0, 1.5); },
    get readAloud() { return !!getSet('readAloud', false); },
    set(k, v) { const id = SET_IDS[k]; if (SG.Settings && SG.Settings.has && SG.Settings.has(id)) return SG.Settings.set(id, v); mem[k] = v; return true; },
  };
  const mem = {};
  function getSet(k, dflt) {
    const id = SET_IDS[k];
    try { if (SG.Settings && SG.Settings.has && SG.Settings.has(id)) { const v = SG.Settings.get(id); if (v !== undefined) return v; } } catch (e) { /* 忽略 */ }
    if (mem[k] !== undefined) return mem[k];
    const C = (D() && D().CONFIG) || {};
    if (k === 'voice') return C.volumes ? C.volumes.voice : 100;
    return C[k] !== undefined ? C[k] : dflt;
  }

  // ---------------------------------------------------------------- lingua (§B3) --
  function linguaRaw(gen) {
    const VD = D();
    if (!VD) return 'zh';
    if (gen === 'herald' || gen === 'merchant') return null;
    const cul = cultureOf(gen);
    const s = scenGen(gen.name);
    const g = G();
    // (1) the starting faction's lingua when the general's culture is that faction's culture
    let fk = s && s.factionKey;
    const C = VD.CONFIG || {};
    if (!C.hiredKeepLanguage && g && gen.faction >= 0 && g.factions[gen.faction]) fk = g.factions[gen.faction].key;
    if (fk && VD.FACTION_LINGUA[fk] && facCulture(fk) === cul) return VD.FACTION_LINGUA[fk];
    // (3) unaffiliated: refined by the starting city (a faction of his culture starting there speaks his city's tongue)
    if (s && !s.factionKey && s.city) {
      const I = scenIndex();
      for (const sc of [scenName(), 'world', 'classic']) {
        const fs = (I.cityFac[sc] || {})[s.city];
        if (fs) for (const f of fs) if (VD.FACTION_LINGUA[f] && facCulture(f) === cul) return VD.FACTION_LINGUA[f];
      }
    }
    // (2) the culture's lingua (a Han officer serving 鲜卑 speaks Chinese; a Xianbei serving 曹操 speaks Mongolic)
    return VD.CULTURE_LINGUA[cul] || VD.CULTURE_LINGUA[SG.cultureBase ? SG.cultureBase(cul) : cul] || 'zh';
  }
  function linguaOf(gen, opts) {
    gen = genOf(gen);
    if (settings.language === 'zh' && !(opts && opts.native)) return 'zh';
    return linguaRaw(gen) || 'zh';
  }
  // the lingua whose pack exists (QA-failed or missing packs walk LINGUA.fb; [] / '~' ends in procedural cries)
  function usableLingua(lg) {
    const VD = D(), M = SG.VoiceManifest;
    const seen = new Set();
    let cur = lg;
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      const L = VD.LINGUA[cur];
      if (L && (!M || ((M.failed || []).indexOf(cur) < 0 && L.packs.some(p => M.packs[p])))) return cur;
      cur = L && L.fb && L.fb.find(x => !seen.has(x));
    }
    return null;
  }

  // ---------------------------------------------------------------- profile (§B4) --
  const BAND_K = { young: 1.05, prime: 1.0, old: 0.95, elder: 0.91 };
  const BODY = { young: -2, prime: 0, old: 1.5, elder: 2.5 };
  function profile(x, lingua) {
    const VD = D();
    if (x === 'herald' || x === 'merchant') {
      const P = VD.PROFILES[x];
      const lg = lingua || (G() && G().playerFaction ? linguaOf(G().ruler(G().player)) : 'zh');
      const L = VD.LINGUA[lg] || VD.LINGUA.zh;
      const vk = P.voice.find(k => L.voices[k] && packOf(lg, k)) || P.voice.find(k => L.voices[k]) || 'm';
      const pk = Math.pow(2, P.pitch / 12) * P.rate;
      return { lingua: lg, voice: vk, pack: packOf(lg, vk) || packOf(lg, 'm') || packOf(lg, 'f'), sex: vk === 'f' ? 'f' : 'm', age: 40, band: 'prime', temper: 'statesman', ruler: false,
        pitchK: clamp(pk, 0.86, 1.12), rate: P.rate, pitchSt: P.pitch, presence: { f: 2000, q: 1.2, gain: 0 }, body: 0, grit: 0, tremolo: 0, pan: 0, space: 0, gain: P.gain, who: x };
    }
    const gen = genOf(x);
    const g = G();
    const ruler = isRuler(gen);
    const year = (g && g.year) || 190;
    const born = bornOf(gen);
    const age = born ? year - born : (ruler ? 45 : 35);
    const band = age < 25 ? 'young' : age < 55 ? 'prime' : age < 70 ? 'old' : 'elder';
    const T = temperOf(gen);
    const h = fnv(gen.name);
    const pitchK = clamp(BAND_K[band] * (1 + ((h & 255) / 255 - 0.5) * 0.08), 0.86, 1.12);
    const lg = lingua || linguaOf(gen);
    const L = VD.LINGUA[lg] || VD.LINGUA.zh;
    const sex = sexOf(gen);
    // base voice: the speaker's sex where the lingua has it; else the other with a mild shift only (§B4.1)
    let voice = sex, shift = 1, presenceAdd = 0, shelfAdd = 0;
    if (!L.voices[voice]) {
      voice = sex === 'f' ? 'm' : 'f';
      if (sex === 'f') { shift = 1.12; presenceAdd = 2; } else { shift = 0.88; shelfAdd = 3; }
    }
    // Saka-accented Prakrit for Khotan and Kashgar (§B3)
    const s = scenGen(gen.name);
    if (lg === 'pra' && s && s.factionKey && VD.SAKA_VOICE[s.factionKey] && L.voices.saka) voice = 'saka';
    const grit = Math.min(0.6, (T === 'martial' ? 0.25 : 0) + (band === 'old' || band === 'elder' ? 0.10 : 0));
    return {
      lingua: lg, voice, pack: packOf(lg, voice), sex, age, band, temper: T, ruler, name: gen.name,
      pitchK, rate: +(pitchK * shift).toFixed(4),
      presence: { f: Math.round(1400 + ((h >>> 8) & 255) / 255 * 1400), q: 1.2, gain: +(-3 + ((h >>> 16) & 255) / 255 * 6 + presenceAdd).toFixed(2) },
      body: BODY[band] + (T === 'martial' ? 1.5 : 0) + shelfAdd, grit, tremolo: band === 'elder' ? 0.025 : 0, pan: 0, space: 0,
    };
  }
  // §B4.2 uniqueness: two speakers with the same base voice in one scene (duel pair, diplomacy, adjacent units within 3 s)
  // and |ΔpitchK| < 0.05 → the second gets × 1.07 (or × 0.93 if that would exceed 1.12). Pure; returns the adjusted rate.
  // (direction-aware: the second moves AWAY from the first — up by 7 % if it is already the higher one, else down — and the
  // other way only when that would leave 0.86 … 1.12; so the two always end ≥ 0.05 apart)
  function distinctRate(prof, others) {
    let rate = prof.rate;
    for (const o of others || []) {
      if (!o || o === prof || o.pack !== prof.pack) continue;
      const ro = o.rateEff || o.rate;
      if (Math.abs(ro - rate) >= 0.05) continue;
      const k = rate / (prof.pitchK || 1);           // the sex-shift factor (1 for most voices)
      const upOk = prof.pitchK * 1.07 <= 1.12, downOk = prof.pitchK * 0.93 >= 0.86;
      const up = rate >= ro ? upOk || !downOk : !downOk;
      rate = +(rate * (up ? 1.07 : 0.93)).toFixed(4);
      if (Math.abs(ro - rate) < 0.05) rate = +((ro + (up ? 0.05 : -0.05) * k)).toFixed(4);
    }
    return rate;
  }
  const recent = [];        // { name, pack, rateEff, t } of the speakers of the last 3 s
  function packOf(lg, voice) { const id = lg + '-' + voice; const L = D().LINGUA[lg]; return L && L.packs.indexOf(id) >= 0 ? id : null; }
  const nameOf = x => (x && typeof x === 'object' ? x.name : x) || '';
  // the base pack a speaker uses for this cue (the §B4.2 comparison); cries compare by the rendered voice (sex) and pitchK
  function packFor(prof, cue) { const lg = usableLingua(prof.lingua); return lg ? voicePack(lg, prof, cue) : null; }
  const cryVoiceKey = prof => 'cry:' + (prof.sex === 'f' ? 'f' : 'm');
  // §B4.2 in one scene: opts.pair = [first, second] (duel: challenger / defender; diplomacy: the player's ruler / the partner).
  // The second of the pair moves away from the first whatever the time between their lines; the first keeps his voice.
  // null = not one of a pair (battle units: the 3 s window of adjacent speakers).  cue null = a cry.
  function sceneOthers(prof, cue, opts) {
    const pr = opts && opts.pair;
    if (!pr || pr.length !== 2 || !pr[0] || !pr[1]) return null;
    const n0 = nameOf(pr[0]), n1 = nameOf(pr[1]);
    if (!n0 || !n1 || n0 === n1) return null;
    if (prof.name === n0) return [];
    if (prof.name !== n1) return null;
    const p0 = profile(genOf(pr[0]));
    return cue === null ? [{ name: n0, pack: cryVoiceKey(p0), rateEff: p0.pitchK }] : [{ name: n0, pack: packFor(p0, cue), rateEff: p0.rate }];
  }

  // ---------------------------------------------------------------- line choice --
  const lastVar = new Map();        // speaker|cue → last variant index (never the same twice in a row)
  const varCount = new Map();
  function resolveCue(lg, cue) {
    const VD = D();
    const lines = VD.LINES[lg] || {};
    let c = cue, guard = 0;
    while (c && guard++ < 8) {
      if (c[0] === '~') return { cue: c, cry: c.slice(1), lines: null };
      if (lines[c] && lines[c].length) return { cue: c, lines: lines[c] };
      const def = VD.CUES[c];
      c = def && def.fb;
    }
    return null;
  }
  function zhOf(cue, variant) { const c = D().CUES[cue]; if (!c) return ''; return c.zh[variant] || c.zh[0] || ''; }
  // pure: which line would this speaker say?  opts: { vars, sig, lingua, variant }
  function pickLine(x, cue, opts) {
    opts = opts || {};
    const VD = D();
    const who = x === 'herald' || x === 'merchant' ? x : genOf(x);
    const prof = profile(who, opts.lingua);
    let lg = usableLingua(prof.lingua) || null;
    // signature line (§B9): the ruler's own lingua and text
    if (cue === 'sig') {
      const s = VD.SIGNATURE[typeof who === 'object' ? who.name : who];
      if (!s) return pickLine(x, 'victory', opts);
      const sl = settings.language === 'zh' ? 'zh' : s.lingua;
      const text = settings.language === 'zh' && s.lingua !== 'zh' ? VD.CUES.victory.zh[0] : s.text;
      return { lingua: sl, cue: 'sig', variant: who.name, text, zh: s.lingua === 'zh' || sl === 'zh' ? '' : (s.zh || ''), cry: null, pack: usableLingua(sl) === sl ? (packOf(sl, prof.sex === 'f' ? 'f' : 'm') || packOf(sl, 'm') || packOf(sl, 'f')) : null, clipId: 'sig#' + who.name, prof, sig: true };
    }
    if (!lg) {   // no usable lingua: the cue's category cry with the Chinese subtitle
      const def = VD.CUES[cue] || {};
      return { lingua: prof.lingua, cue, variant: 0, text: '', zh: zhOf(cue, 0), cry: def.del === 'shout' ? 'shout' : def.del === 'sigh' ? 'sigh' : 'hm', pack: null, clipId: null, prof };
    }
    // ruler interjection (RULER_TAG) for the court languages (Parthian / Persian kings, Sabaean rulers, Kroraina)
    if (prof.ruler && VD.RULER_TAG[lg] && VD.RULER_TAG[lg][cue] && rulerTagApplies(lg, who)) {
      return { lingua: lg, cue: 'rtag.' + cue, variant: 0, text: VD.RULER_TAG[lg][cue], zh: zhOf(cue, 0), cry: null, pack: voicePack(lg, prof, cue), clipId: 'rtag.' + cue + '#0', prof };
    }
    const r = resolveCue(lg, cue);
    if (!r) return null;
    if (r.cry) return { lingua: lg, cue: r.cue, variant: 0, text: '', zh: zhOf(cue, 0), cry: r.cry, pack: null, clipId: null, prof };
    const key = (typeof who === 'object' ? who.name : who) + '|' + r.cue;
    let v = opts.variant;
    if (v === undefined) {
      const n = r.lines.length;
      const k = (varCount.get(key) || 0); varCount.set(key, k + 1);
      v = n > 1 ? (fnv(key + '#' + k) % n) : 0;
      if (n > 1 && lastVar.get(key) === v) v = (v + 1) % n;
      lastVar.set(key, v);
    }
    let text = r.lines[v];
    let cry = null;
    const m = /~([a-z.]+)/.exec(text);
    if (m) { cry = m[1]; text = text.replace(/~[a-z.]+/g, '').trim(); }
    if (opts.vars && VD.CUES[r.cue] && VD.CUES[r.cue].tpl && lg === 'zh') {
      for (const [k, tpl] of Object.entries(VD.CUES[r.cue].tpl)) if (opts.vars[k] !== undefined) text = tpl.replace('{' + k + '}', opts.vars[k]);
    }
    const zh = lg === 'zh' ? '' : zhOf(r.cue, v);
    return { lingua: lg, cue: r.cue, variant: v, text, zh, cry: text ? cry : (cry || 'hm'), cryAfter: !!(text && cry), pack: text ? voicePack(lg, prof, r.cue) : null, clipId: text ? r.cue + '#' + v : null, prof };
  }
  function rulerTagApplies(lg, gen) {
    const s = scenGen(gen.name);
    const fk = s && s.factionKey;
    if (lg === 'ar') return fk === 'saba' || fk === 'himyar' || fk === 'hadramawt';
    if (lg === 'pra') return fk === 'kroraina';
    if (lg === 'fa') return fk === 'parthia' || fk === 'persis';
    return true;
  }
  function voicePack(lg, prof, cue) {
    const def = D().CUES[cue] || {};
    // Gothic battle lines use the angry Thorsten speaker (§B4.3)
    if (lg === 'got' && (def.del === 'shout' || def.scene === 'battle') && packOf('got', 'mBattle')) return 'got-mBattle';
    return packOf(lg, prof.voice) || packOf(lg, 'm') || packOf(lg, 'f');
  }

  // ---------------------------------------------------------------- packs (§B7.1) --
  const Packs = SG.VoicePacks && SG.VoicePacks._q ? SG.VoicePacks : { _q: [] };
  const packs = {};               // id → { meta, b64, bytes (Uint8Array, lazily) }
  const loading = {};             // id → Promise
  Packs.add = function (meta, b64) { packs[meta.id] = { meta, b64, bytes: null }; if (loading[meta.id] && loading[meta.id]._res) loading[meta.id]._res(true); };
  Packs.get = id => packs[id] || null;
  Packs.loaded = id => !!packs[id];
  Packs.ids = () => Object.keys(packs);
  for (const [m, d] of Packs._q.splice(0)) Packs.add(m, d);
  SG.VoicePacks = Packs;
  const base = (function () {
    try { const s = typeof document !== 'undefined' && document.currentScript && document.currentScript.src; if (s) return s.replace(/(js\/voice|battle\/later)\.js(\?.*)?$/, ''); } catch (e) { /* 忽略 */ }
    return '';
  })();
  let useMp3 = false;
  function loadScript(src) {
    return new Promise(res => {
      if (typeof document === 'undefined') { res(false); return; }
      const el = document.createElement('script');
      const b = SG.BUNDLE && SG.BUNDLE[src.slice(base.length)];          // SG.BUNDLE 见 paint-map.js 的 file()
      el.src = b ? base + b : src; el.async = true;
      el.onload = () => res(true); el.onerror = () => res(false);
      (document.head || document.documentElement).appendChild(el);
    });
  }
  function loadPack(id) {
    if (!id) return Promise.resolve(false);
    if (packs[id] && (packs[id].meta.codec === 'mp3') === useMp3) return Promise.resolve(true);
    const lk = id + (useMp3 ? '|mp3' : '|opus');
    if (loading[lk]) return loading[lk];
    const M = SG.VoiceManifest;
    const e = M && M.packs[id];
    if (!e || (useMp3 && !e.mp3)) return Promise.resolve(false);
    let res;
    const p = new Promise(r => { res = r; });
    loading[lk] = p;
    loading[id] = { _res: v => res(v) };          // Packs.add resolves the request of the pack's id
    loadScript(base + (useMp3 ? e.mp3 : e.file)).then(ok => { if (!ok) { delete loading[lk]; res(false); } else if (packs[id]) res(true); });
    return p;
  }
  // preload(list): a speaker (general / name) → only the pack his voice uses (his base voice; the Gothic battle voice too in a
  // battle), so a session downloads the m or f pack of a lingua only when someone speaks with it (§B10.6); a lingua id → all its
  // packs (the old behaviour, kept for callers that name languages)
  function packsFor(x, battle) {
    const M = SG.VoiceManifest, out = [];
    const has = p => !!(p && M && M.packs[p]);
    if (typeof x === 'string' && D().LINGUA[x]) {
      const u = usableLingua(x); const L = u && D().LINGUA[u];
      if (L) for (const p of L.packs) if (has(p)) out.push(p);
      return out;
    }
    const prof = profile(x);
    if (!prof) return out;
    const u = usableLingua(prof.lingua);
    const lg = u || prof.lingua;
    const main = (u === prof.lingua && has(prof.pack)) ? prof.pack : voicePack(lg, prof, 'ack');
    if (has(main)) out.push(main);
    if (battle) { const b = voicePack(lg, prof, 'charge'); if (has(b) && b !== main) out.push(b); }
    return out;
  }
  function preload(list, opts) {
    const ids = new Set();
    const battle = !!(opts && opts.battle);
    for (const x of list || []) { try { for (const p of packsFor(x, battle)) ids.add(p); } catch (e) { /* 忽略 */ } }
    return Promise.all([...ids].map(loadPack));
  }
  function b64ToBytes(b64) {
    if (typeof atob === 'function') { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  function clipEntry(packId, clipId) {
    const P = packs[packId]; if (!P) return null;
    const i = clipId.lastIndexOf('#');
    const cue = clipId.slice(0, i), v = clipId.slice(i + 1);
    if (cue === 'sig') return P.meta.sig ? P.meta.sig[v] || null : null;
    const arr = P.meta.clips[cue];
    return arr ? arr[+v] || null : null;
  }

  // ---------------------------------------------------------------- decode cache (LRU ≤ 6 MB) --
  const decoded = new Map();     // packId|clipId → AudioBuffer
  const decoding = new Map();    // → Promise<AudioBuffer|null>
  let cacheBytes = 0;
  function ctxOf() { try { return SG.Sfx && SG.Sfx.context; } catch (e) { return null; } }
  function decodeClip(packId, clipId) {
    const key = packId + '|' + clipId;
    if (decoded.has(key)) { const b = decoded.get(key); decoded.delete(key); decoded.set(key, b); return Promise.resolve(b); }
    if (decoding.has(key)) return decoding.get(key);
    const ctx = ctxOf();
    const P = packs[packId];
    const ent = clipEntry(packId, clipId);
    if (!ctx || !P || !ent) return Promise.resolve(null);
    if (!P.bytes) P.bytes = b64ToBytes(P.b64);
    const ab = P.bytes.slice(ent[0], ent[0] + ent[1]).buffer;
    const pr = new Promise(res => {
      let done = false;
      const fin = b => { if (done) return; done = true; decoding.delete(key); if (b) { try { b = trimMp3(ctx, b, ent, P.meta, key); } catch (e) { /* 原样 */ } store(key, b); } res(b || null); };
      try {
        const r = ctx.decodeAudioData(ab, b => fin(b), () => fin(null));
        if (r && r.then) r.then(fin, () => fin(null));
      } catch (e) { fin(null); }
    });
    decoding.set(key, pr);
    return pr;
  }
  // MP3 fallback (§B7.1): the packs keep the Xing / LAME gapless header and each clip entry carries [.., lead, pad] (samples at
  // 22.05 kHz). A decoder that read the header returns the clip at its length; one that did not returns the encoder + decoder
  // delay (and, if it decoded the Xing frame as audio, 576 samples more) before the voice and the padding after it: cut those
  // so the voice starts on time and the clip has its header length (±20 ms, §3.2)
  const mp3Trim = new Map();     // key → { raw, off } (tests/voice.html)
  function trimMp3(ctx, b, ent, meta, key) {
    const G = meta && meta.codec === 'mp3' && meta.gapless;
    if (!G || !ent || ent[G.lead] === undefined) return b;
    // the header length (ms) is the source's and may differ from the encoded sample count by a few ms (resampling), so the
    // three cases are told apart by thresholds far from that error: trimmed (extra ≈ 0), lead + pad, lead + Xing frame + pad
    const sr0 = meta.sr || 22050, lead = ent[G.lead] / sr0, pad = (ent[G.pad] || 0) / sr0, xf = (G.xingFrame || 576) / sr0;
    const extra = b.duration - ent[2] / 1000;
    if (extra < (lead + pad) / 2) { mp3Trim.set(key, { raw: +b.duration.toFixed(4), off: 0 }); return b; }
    const off = extra < lead + pad + xf / 2 ? lead : lead + xf;
    const R = b.sampleRate, s0 = Math.round(off * R), n = Math.max(1, Math.min(b.length - s0, b.length - s0 - Math.round(pad * R)));
    mp3Trim.set(key, { raw: +b.duration.toFixed(4), off: +off.toFixed(4) });
    const t = ctx.createBuffer(b.numberOfChannels, n, R);
    for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c).subarray(s0, s0 + n); if (t.copyToChannel) t.copyToChannel(d, c); else t.getChannelData(c).set(d); }
    return t;
  }
  function store(key, b) {
    const limit = (D() && D().RULES.cacheBytes) || 6 * 1024 * 1024;
    decoded.set(key, b); cacheBytes += b.length * b.numberOfChannels * 4;
    while (cacheBytes > limit && decoded.size > 1) {
      const [k, v] = decoded.entries().next().value;
      decoded.delete(k); cacheBytes -= v.length * v.numberOfChannels * 4;
    }
  }
  // ---------------------------------------------------------------- procedural cries: own LRU ≤ RULES.cryCacheBytes (0.5 MB, §B10.6) --
  // One rendering per (speaker, kind); the variety between repeats is a small per-play detune (CRY_DETUNE), not more buffers.
  // Rendered ahead in idle slices for the participants (warm*, §B11); a cry missing at play time is rendered then (≤ 6 ms warm).
  const cries = new Map();       // 'cry|<speaker>|<kind>' / 'crowd|<n>:<kind>:<variant>' → AudioBuffer
  let cryBytes = 0, cryRenders = 0;
  const CRY_DETUNE = [1, 1.03, 0.97];
  const bufBytes = b => b.length * b.numberOfChannels * 4;
  function cryGet(key) { const b = cries.get(key); if (b) { cries.delete(key); cries.set(key, b); } return b || null; }
  function cryStore(key, b) {
    const limit = (D() && D().RULES.cryCacheBytes) || 512 * 1024;
    if (cries.has(key)) cryBytes -= bufBytes(cries.get(key));
    cries.delete(key); cries.set(key, b); cryBytes += bufBytes(b);
    while (cryBytes > limit && cries.size > 1) {
      const [k, v] = cries.entries().next().value;
      cries.delete(k); cryBytes -= bufBytes(v);
    }
  }
  const cryKeyOf = (prof, kind) => 'cry|' + (prof.name || prof.who || '') + '|' + kind;
  function cryBuffer(prof, kind) {
    const ctx = ctxOf(); const C = SG.VoiceCry;
    if (!ctx || !C) return null;
    const key = cryKeyOf(prof, kind);
    const hit = cryGet(key);
    if (hit) return hit;
    const d = C.render(kind, C.voiceOf(prof), fnv(key));
    cryRenders++;
    try {
      const b = ctx.createBuffer(1, d.length, C.SR);
      if (b.copyToChannel) b.copyToChannel(d, 0); else b.getChannelData(0).set(d);
      cryStore(key, b); return b;
    } catch (e) { return null; }
  }
  const crowdKey = (kind, n, variant) => 'crowd|' + (n | 0) + ':' + kind + ':' + ((variant | 0) % 2);
  function crowdBuffer(d) {
    const ctx = ctxOf(), C = SG.VoiceCry;
    const b = ctx.createBuffer(2, d.L.length, C.SR);
    b.getChannelData(0).set(d.L); b.getChannelData(1).set(d.R);
    return b;
  }

  // ---------------------------------------------------------------- idle-slice warm-up (§B11: cries ahead of the duel / battle) --
  // A queue of small jobs (one cry, or one voice of a crowd) run in requestIdleCallback slices (timeout 400 ms; setTimeout without
  // it), several per slice while the slice has ≥ 6 ms left; nothing here touches the game state or SG.Random.
  const warmQ = [];
  let warmBusy = false, warmJobs = 0;
  function idle(fn) {
    if (typeof W.requestIdleCallback === 'function') W.requestIdleCallback(fn, { timeout: 400 });
    else setTimeout(() => fn(null), 16);
  }
  function pump() {
    if (!warmQ.length) { warmBusy = false; return; }
    warmBusy = true;
    idle(dl => {
      const t0 = now();
      do {
        const job = warmQ.shift();
        try { job(); warmJobs++; } catch (e) { /* 忽略 */ }
      } while (warmQ.length && dl && typeof dl.timeRemaining === 'function' && dl.timeRemaining() > 6 && now() - t0 < 0.012);
      pump();
    });
  }
  function enqueue(jobs) { for (const j of jobs) warmQ.push(j); if (!warmBusy) pump(); }
  function warmCrowd(kind, n, variant) {
    const C = SG.VoiceCry;
    if (!ctxOf() || !C || !C.crowdJob) return;
    const key = crowdKey(kind, n, variant);
    if (cries.has(key)) { cryGet(key); return; }
    let job = null;
    const jobs = [];
    const steps = Math.max(6, Math.min(10, n | 0 || 8)) + 1;
    for (let i = 0; i < steps; i++) jobs.push(() => {
      if (cries.has(key)) return;                    // played (and built) in the meantime
      if (!job) job = C.crowdJob(kind, n || 8, fnv(crowdKey(kind, n, variant).slice(6)));
      if (job.step() || !job.done) return;
      try { cryStore(key, crowdBuffer(job.result())); cryRenders++; } catch (e) { /* 忽略 */ }
    });
    enqueue(jobs);
  }
  function warmCries(who, kinds) {
    if (!who || !ctxOf() || !SG.VoiceCry) return;
    let prof;
    try { prof = profile(who === 'herald' || who === 'merchant' ? who : genOf(who)); } catch (e) { return; }
    enqueue(kinds.map(k => () => { if (!cries.has(cryKeyOf(prof, k))) cryBuffer(prof, k); }));
  }
  const DUEL_CRIES = ['heavy', 'hurt', 'light', 'charge', 'knockout'];
  // the battle: both crowd variants of the clash (one per attacking side) and each side's lead officer's battle cry
  function warmBattle(s) {
    warmCrowd('charge', 8, 0); warmCrowd('charge', 8, 1);
    if (s) for (const g of [s.atk && s.atk[0], s.def && s.def[0]]) if (g) warmCries(g, ['shout']);
  }
  // the duel: the five effort sounds of both fighters (≈ 2 × 245 KB, inside the 0.5 MB cache)
  function warmDuel(a, b) { for (const g of [a, b]) if (g) warmCries(g, DUEL_CRIES); }

  // ---------------------------------------------------------------- scheduler (§B10.3) --
  const active = [];           // { pri, side, scene, src, nodes, end, cue, stop() }
  const lastCue = new Map();   // cue → time
  let lastPri1 = -1e9, lastShell = -1e9;
  const log = [];
  function note(o) { o.t = +now().toFixed(3); log.push(o); if (log.length > 200) log.shift(); }
  function freqAllows(def, cue, opts) {
    const f = settings.frequency;
    const pri = opts.pri || def.pri || 1;
    if (opts.force) return true;
    if (f === 'critical' || f === 'crit') return pri >= 3;
    if (f === 'essential') {
      if (pri >= 2) return true;
      const C = D().CONFIG || {};
      // 精简（仅重要）= priority ≥ 2 (§B10.4); CONFIG.essentialKeepsCommands (false by default) would also keep the player's
      // routine pri-1 command lines (one per command) and still drop the chatter
      return !!(C.essentialKeepsCommands && opts.command && !def.shell);
    }
    return true;
  }
  function maxVoices(scene) { const R = D().RULES.maxVoices; return R[scene] || 1; }
  function admit(def, cue, opts) {
    const t = now();
    const pri = opts.pri || def.pri || 1;
    const scene = opts.scene || def.scene || 'strategy';
    const R = D().RULES;
    for (let i = active.length - 1; i >= 0; i--) if (active[i].end <= t) active.splice(i, 1);
    if (opts.auto && !opts.force && pri < 2) return { action: 'drop', why: 'auto' };
    if (opts.auto && !opts.force && !(opts.player || opts.commander)) return { action: 'drop', why: 'auto-side' };
    // strategy: one voice; battle / duel: two, one per side
    const cap = maxVoices(scene);
    const rivals = scene === 'strategy' ? active.slice() : active.filter(a => a.side === undefined || opts.side === undefined || a.side === opts.side);
    const full = active.length >= cap || rivals.length >= 1;
    const waitAll = () => Math.max(0, ...rivals.map(a => a.end - t));
    if (pri >= 3) {
      if (!full) return { action: 'play', preempt: [] };
      const lower = rivals.filter(a => a.pri < 3);
      if (lower.length === rivals.length && rivals.length) return { action: 'play', preempt: lower };
      if (opts._queued) return { action: 'play', preempt: rivals };          // a pri 3 never waits twice: it always plays
      return { action: 'queue', wait: Math.min(2.0, waitAll()) };
    }
    if (pri === 2) {
      if (!full) return { action: 'play', preempt: [] };
      if (rivals.length && rivals.every(a => a.pri < 2)) return { action: 'play', preempt: rivals };
      const wait = waitAll();
      return !opts._queued && wait <= R.pri2QueueMax ? { action: 'queue', wait } : { action: 'drop', why: 'busy' };
    }
    // pri 1: only when nothing plays, its cooldown passed, all pri 1 ≥ 1.2 s apart; shell cues ≥ 20 s and ≤ 1 per 6 s
    if (active.length) return { action: 'drop', why: 'busy' };
    if (t - lastPri1 < R.pri1Gap) return { action: 'drop', why: 'gap' };
    const cd = def.cd || 0;
    if (cd && t - (lastCue.get(cue) || -1e9) < cd) return { action: 'drop', why: 'cooldown' };
    if (def.shell && t - lastShell < R.shellGap) return { action: 'drop', why: 'shell' };
    return { action: 'play', preempt: [] };
  }

  // ---------------------------------------------------------------- the voice chain (§B7.3) --
  let hallIR = null;
  function graph(ctx, buf, prof, opts, def) {
    const bus = SG.Sfx && SG.Sfx.voiceBus ? SG.Sfx.voiceBus() : null;
    const dest = bus ? bus.input : ctx.destination;
    const src = ctx.createBufferSource(); src.buffer = buf;
    try { src.playbackRate.value = opts.cryRate ? (opts.cryRateK || 1) : prof.rate; } catch (e) { /* 忽略 */ }
    const nodes = [src];
    let last = src;
    const link = n => { last.connect(n); last = n; nodes.push(n); return n; };
    try {
      const sh = ctx.createBiquadFilter(); sh.type = 'lowshelf'; sh.frequency.value = 200; sh.gain.value = prof.body || 0; link(sh);
      const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = prof.presence.f; pk.Q.value = prof.presence.q; pk.gain.value = prof.presence.gain; link(pk);
      const shout = def && def.del === 'shout' && (def.pri || 1) >= 2 ? 0.35 : 0;
      const grit = Math.min(0.6, (prof.grit || 0) + shout);
      if (grit > 0.01) {
        const ws = ctx.createWaveShaper(); const n = 1024, c = new Float32Array(n), k = 1 + grit * 4;
        for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(k * x) / Math.tanh(k); }
        ws.curve = c; try { ws.oversample = '2x'; } catch (e) { /* 忽略 */ }
        link(ws);
      }
      const gn = ctx.createGain(); gn.gain.value = (prof.gain || 1) * (opts.gain || 1); link(gn);
      if (prof.tremolo > 0) {
        const lfo = ctx.createOscillator(), lg = ctx.createGain();
        lfo.frequency.value = 5.5; lg.gain.value = prof.tremolo; lfo.connect(lg); lg.connect(gn.gain); lfo.start(); nodes.push(lfo, lg);
      }
      const pan = opts.pan !== undefined ? opts.pan : prof.pan || 0;
      if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); link(p); }
      last.connect(dest);
      // ruler court lines: send 0.18 to the shared 1.2 s hall
      if ((opts.space || (prof.ruler && def && def.court)) && bus && bus.hall) { const s = ctx.createGain(); s.gain.value = D().RULES.hallSend; last.connect(s); s.connect(bus.hall); nodes.push(s); }
    } catch (e) { try { src.connect(dest); } catch (e2) { /* 忽略 */ } }
    return { src, nodes };
  }
  function stopVoice(a, fade) {
    const ctx = ctxOf(); if (!ctx || !a) return;
    try {
      const t = ctx.currentTime, g = a.nodes.find(n => n.gain && n !== a.src && n.gain.value !== undefined && !n.frequency);
      if (g) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + fade); }
      a.src.stop(t + fade + 0.01);
    } catch (e) { /* 忽略 */ }
    a.end = now();
    const i = active.indexOf(a); if (i >= 0) active.splice(i, 1);
  }
  function playBuffer(buf, prof, opts, def, meta) {
    const ctx = ctxOf();
    if (!ctx || ctx.state !== 'running' || !buf) return null;
    const { src, nodes } = graph(ctx, buf, prof, opts, def);
    const dur = buf.duration / (opts.cryRate ? (opts.cryRateK || 1) : prof.rate || 1);
    const a = { pri: opts.pri || def.pri || 1, side: opts.side, scene: opts.scene || def.scene || 'strategy', src, nodes, end: now() + dur, cue: meta.cue, start: now() };
    active.push(a);
    src.onended = () => { const i = active.indexOf(a); if (i >= 0) active.splice(i, 1); setTimeout(() => { for (const n of nodes) { try { n.disconnect(); } catch (e) { /* 忽略 */ } } }, 50); };
    try { src.start(); } catch (e) { return null; }
    try { if (SG.Sfx && SG.Sfx.duckForVoice) SG.Sfx.duckForVoice(dur); } catch (e) { /* 忽略 */ }
    return { a, dur };
  }

  // ---------------------------------------------------------------- subtitles (§B10.5) --
  const FONT = {
    cjk: '"SG Latin","SG Kai","PingFang SC","Hiragino Sans","Noto Sans CJK SC","Microsoft YaHei",sans-serif',
    kore: '"Apple SD Gothic Neo","Noto Sans CJK KR","Noto Sans KR","Malgun Gothic",sans-serif',
    deva: '"Kohinoor Devanagari","Noto Sans Devanagari","Nirmala UI",Mangal,sans-serif',
    taml: '"Tamil Sangam MN","Noto Sans Tamil","Nirmala UI",Latha,sans-serif',
    sinh: '"Sinhala Sangam MN","Noto Sans Sinhala","Nirmala UI","Iskoola Pota",sans-serif',
    geor: '"Noto Sans Georgian",Sylfaen,sans-serif',
    ethi: 'Kefa,"Noto Sans Ethiopic",Nyala,Ebrima,sans-serif',
    arab: '"Geeza Pro","Noto Naskh Arabic","Segoe UI",Tahoma,sans-serif',
    grek: 'system-ui,"Segoe UI","Noto Sans",sans-serif', cyrl: 'system-ui,"Segoe UI","Noto Sans",sans-serif', latn: '"SG Latin",system-ui,"Segoe UI","Noto Sans",sans-serif',
  };
  let subEl = null, styled = false;
  function injectStyle() {
    if (styled || typeof document === 'undefined') return;
    styled = true;
    const s = document.createElement('style');
    s.textContent = `
.sgv-subs{position:fixed;left:max(16px,env(safe-area-inset-left));bottom:max(18px,env(safe-area-inset-bottom));z-index:60;display:flex;flex-direction:column;gap:6px;pointer-events:none;max-width:min(440px,calc(100vw - 424px))}
@media (max-width:900px){.sgv-subs{max-width:min(420px,calc(100vw - 32px))}}
@media (max-height:500px){.sgv-subs{bottom:auto;top:calc(60px + env(safe-area-inset-top));left:max(56px,env(safe-area-inset-left));max-width:min(380px,calc(100vw - 112px))}}
.sgv-sub{display:flex;gap:8px;align-items:flex-start;background:var(--jd-2);color:var(--ink,#f6ecd6);border:1.5px solid var(--ink-line,#0c2927);border-left:4px solid #b0362a;border-radius:6px;padding:7px 11px 7px 8px;box-shadow:0 3px 10px rgba(3, 11, 11, .28);opacity:.96;overflow:hidden;animation:sgv-in .16s ease-out both}
.sgv-sub.off{animation:sgv-out .2s ease-in both}
@keyframes sgv-in{from{opacity:0;transform:translateY(6px)}to{opacity:.96;transform:none}}
@keyframes sgv-out{from{opacity:.96}to{opacity:0;transform:translateY(-4px)}}
@media (prefers-reduced-motion:reduce){.sgv-sub,.sgv-sub.off{animation:none}}
.sgv-sub .sgv-face{flex:0 0 auto;width:30px;height:30px;border-radius:50%;overflow:hidden}
.sgv-sub .sgv-face img,.sgv-sub .sgv-face canvas{width:30px;height:30px}
.sgv-sub .sgv-who{font-size:11px;line-height:14px;color:var(--ink-soft,#b8ae92);white-space:nowrap}
.sgv-sub .sgv-orig{font-size:15px;line-height:20px;word-break:break-word;overflow-wrap:anywhere}
.sgv-sub .sgv-zh{font-size:12px;line-height:16px;color:var(--ink-soft,#ded2b6);overflow-wrap:anywhere}
.sgv-sub[data-side="1"]{border-color:#8a3a2c}
.sgv-sub.sgv-at{position:fixed}`;
    document.head.appendChild(s);
  }
  // ---- where the subtitle stack goes (§B10.5: never over the command grid; here also never over the HUD, the agenda slips or the
  // units' name labels when a free slot exists). Candidate slots in order of preference (desktop: bottom-left first; phone:
  // top-left first); the first that overlaps nothing wins, else the one that overlaps least (HUD weighs 3, unit labels 2).
  const AVOID_HUD = '.sg-battle-card,.sg-battle-actions,.sg-battle-top,.sg-agenda .sg-slip,.sg-citypanel,.sg-endseal,.sg-beam,.sg-topbar,.sg-toast,.sg-dialog,.sg-cmdgrid,.sg-dock';
  const AVOID_LABEL = '.sg-uinfo';
  function isShort() {
    try { return (W.innerHeight || 720) <= 500 || document.documentElement.classList.contains('sg-short'); } catch (e) { return false; }
  }
  function boxesOf(sel, weight, out) {
    for (const el of document.querySelectorAll(sel)) {
      if (el.closest && el.closest('.sgv-subs')) continue;
      const r = el.getBoundingClientRect();
      if (!(r.width > 1 && r.height > 1)) continue;
      out.push({ x0: r.left, y0: r.top, x1: r.right, y1: r.bottom, w: weight });
    }
    return out;
  }
  let subSlot = null;
  function placeSubs(short) {
    if (!subEl || !subEl.isConnected || typeof document === 'undefined') return;
    const vw = W.innerWidth || 1280, vh = W.innerHeight || 720;
    const st = subEl.style;
    // measure at the top-left corner (the full width available: a stack near the right edge would measure shrunk), then place;
    // both happen before the next paint
    st.right = 'auto'; st.bottom = 'auto'; st.left = '0px'; st.top = '0px';
    const r0 = subEl.getBoundingClientRect();
    const w = r0.width, h = r0.height;
    if (!(w > 0 && h > 0)) return;
    const side = short ? 56 : 16, top = short ? 60 : 72, bot = 18;
    const slots = [
      ['bl', side, vh - bot - h], ['tl', side, top], ['tc', (vw - w) / 2, top], ['tr', vw - 16 - w, top],
      ['ml', side, (vh - h) / 2], ['mr', vw - 16 - w, (vh - h) / 2], ['bc', (vw - w) / 2, vh - bot - h], ['br', vw - 16 - w, vh - 84 - h],
    ];
    if (short) { const tl = slots.splice(1, 1)[0]; slots.unshift(tl); }
    const boxes = boxesOf(AVOID_LABEL, 2, boxesOf(AVOID_HUD, 3, []));
    const cost = (x, y) => {
      let c = 0;
      for (const b of boxes) { const ox = Math.min(x + w, b.x1) - Math.max(x, b.x0), oy = Math.min(y + h, b.y1) - Math.max(y, b.y0); if (ox > 0 && oy > 0) c += ox * oy * b.w; }
      return c;
    };
    const cands = slots.map(([id, x0, y0]) => { const x = clamp(x0, 8, Math.max(8, vw - w - 8)), y = clamp(y0, 8, Math.max(8, vh - h - 8)); return { id, x, y, c: cost(x, y) }; });
    // keep the current slot while it is free (no jumping cards), else the first free slot, else the least covering one
    const best = cands.find(c => c.id === subSlot && c.c === 0) || cands.find(c => c.c === 0) || cands.reduce((a, b) => (b.c < a.c ? b : a));
    subSlot = best.id;
    st.left = Math.round(best.x) + 'px'; st.top = Math.round(best.y) + 'px';
    subEl.dataset.slot = best.id;
  }
  function subtitle(prof, line, dur, opts) {
    if (opts.subtitle === false || typeof document === 'undefined') return;
    const mode = settings.subtitles;
    if (mode === 'off') return;
    injectStyle();
    if (!subEl || !subEl.isConnected) { subEl = document.createElement('div'); subEl.className = 'sgv-subs'; (document.getElementById('ui') || document.body).appendChild(subEl); }
    const VD = D();
    const L = VD.LINGUA[line.lingua] || VD.LINGUA.zh;
    const card = document.createElement('div');
    card.className = 'sgv-sub';
    if (opts.side !== undefined) card.dataset.side = opts.side;
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    let face = '';
    try { if (prof.name && SG.UI && SG.UI.face) face = SG.UI.face(genOf(prof.name)) || ''; } catch (e) { face = ''; }
    const name = prof.name || (prof.who === 'herald' ? '传令官' : prof.who === 'merchant' ? '商人' : '');
    const orig = line.text, zh = line.zh || (line.lingua === 'zh' ? '' : zhOf(line.cue, line.variant));
    let html = (face ? `<div class="sgv-face">${face}</div>` : '') + '<div class="sgv-body">' + (name ? `<div class="sgv-who">${esc(name)}</div>` : '');
    if (!orig) html += `<div class="sgv-zh">（${esc(zh || zhOf(line.cue, 0))}）</div>`;         // C-language cries: only the Chinese, in parentheses
    else if (mode === 'zh' && line.lingua !== 'zh') html += `<div class="sgv-orig" style="font-family:${FONT.cjk}">${esc(zh || orig)}</div>`;
    else {
      html += `<div class="sgv-orig" lang="${esc(line.lingua)}" style="font-family:${FONT[L.script] || FONT.latn}"${L.script === 'arab' ? ' dir="rtl"' : ''}>${esc(orig)}</div>`;
      if (zh && line.lingua !== 'zh') html += `<div class="sgv-zh">${esc(zh)}</div>`;
    }
    card.innerHTML = html + '</div>';
    if (opts.at && isFinite(opts.at.x) && isFinite(opts.at.y)) {      // battle bubbles above the unit
      card.classList.add('sgv-at');
      card.style.left = Math.round(clamp(opts.at.x - 120, 8, (W.innerWidth || 1280) - 260)) + 'px';
      card.style.top = Math.round(clamp(opts.at.y - 86, 60, (W.innerHeight || 720) - 80)) + 'px';
      (document.getElementById('ui') || document.body).appendChild(card);
    } else {
      subEl.appendChild(card);
      // a phone in battle keeps one card (the board is small); otherwise two
      const short = isShort();
      const keep = short && (opts.scene === 'battle' || opts.scene === 'duel') ? 1 : 2;
      while (subEl.children.length > keep) subEl.removeChild(subEl.firstChild);
      try { placeSubs(short); } catch (e) { /* CSS 的默认位置 */ }
    }
    const life = (dur + D().RULES.bubbleExtra) * 1000;
    setTimeout(() => { card.classList.add('off'); setTimeout(() => card.remove(), 220); }, life);
    return card;
  }

  // ---------------------------------------------------------------- say --
  function say(x, cue, opts) {
    opts = opts || {};
    return new Promise(resolve => {
      try { sayImpl(x, cue, opts, resolve); } catch (e) { if (typeof console !== 'undefined') console.warn('SG.Voice.say', e); resolve(null); }
    });
  }
  function sayImpl(x, cue, opts, resolve) {
    const VD = D();
    if (!VD || !x) { resolve(null); return; }
    init();
    if (settings.language === 'off' || settings.volume <= 0) { note({ cue, action: 'drop', why: 'off' }); resolve(null); return; }
    const def = cue === 'sig' ? { who: 'ruler', pri: 3, del: 'shout', court: 1 } : VD.CUES[cue];
    if (!def) { note({ cue, action: 'drop', why: 'unknown cue' }); resolve(null); return; }
    if (!freqAllows(def, cue, opts)) { note({ cue, action: 'drop', why: 'frequency' }); resolve(null); return; }
    const adm = admit(def, cue, opts);
    const speaker = typeof x === 'object' ? x.name : x;
    if (adm.action === 'drop') { note({ cue, speaker, pri: opts.pri || def.pri, action: 'drop', why: adm.why }); resolve(null); return; }
    if (adm.action === 'queue') {
      note({ cue, speaker, pri: opts.pri || def.pri, action: 'queue', wait: +adm.wait.toFixed(2) });
      setTimeout(() => sayImpl(x, cue, Object.assign({}, opts, { _queued: true }), resolve), Math.max(0, adm.wait * 1000 + 30));
      return;
    }
    for (const a of adm.preempt || []) { note({ cue: a.cue, action: 'preempt', by: cue }); stopVoice(a, VD.RULES.preemptFade); }
    const line = pickLine(x, cue, opts);
    if (!line) { note({ cue, speaker, action: 'drop', why: 'no line' }); resolve(null); return; }
    const prof = line.prof;
    const t = now();
    // the second of two similar voices in one scene sounds a little different (§B4.2): a duel / diplomacy pair (opts.pair)
    // at any distance in time, otherwise the speakers of the last 3 s (adjacent battle units)
    for (let i = recent.length - 1; i >= 0; i--) if (t - recent[i].t > 3) recent.splice(i, 1);
    const others = sceneOthers(prof, line.cue, opts) || recent.filter(r => r.name !== prof.name);
    const rateEff = distinctRate(Object.assign({}, prof, { pack: line.pack }), others);
    if (rateEff !== prof.rate) line.prof = Object.assign({}, prof, { rate: rateEff });
    recent.push({ name: prof.name, pack: line.pack, rateEff, t });
    lastCue.set(cue, t);
    if ((opts.pri || def.pri) < 2) lastPri1 = t;
    if (def.shell) lastShell = t;
    const finish = (buf, isCry) => {
      const r = playBuffer(buf, line.prof, Object.assign({}, opts, isCry ? { cryRate: true, cryRateK: rateEff / (prof.rate || 1) } : {}), def, line);
      if (!r) { note({ cue, speaker, action: 'drop', why: 'no audio', rate: rateEff }); subtitle(prof, line, 1.2, opts); resolve(null); return; }
      note({ cue: line.cue, speaker, pri: opts.pri || def.pri, action: isCry ? 'cry' : 'play', lingua: line.lingua, text: line.text, pack: line.pack, dur: +r.dur.toFixed(2), rate: rateEff });
      subtitle(prof, line, r.dur, opts);
      if (opts.onStart) { try { opts.onStart(r.dur); } catch (e) { /* 忽略 */ } }
      // a line with a trailing '~kind' (Tocharian 'Walo! ~roar', Gothic '~roar'): the cry follows the words
      if (line.cryAfter && line.cry) setTimeout(() => { const b = cryBuffer(prof, line.cry, 0); if (b) playBuffer(b, prof, Object.assign({}, opts, { cryRate: true }), def, { cue: '~' + line.cry }); }, Math.max(0, r.dur * 1000 - 60));
      setTimeout(() => resolve({ dur: r.dur, text: line.text, zh: line.zh, lingua: line.lingua, cue: line.cue, variant: line.variant }), r.dur * 1000);
    };
    // opts.noCry (the ruler preview): a spoken line whose clip is not there is shown as a subtitle only, never replaced by a
    // procedural cry (a shout standing in for a sentence sounds like noise)
    const quiet = why => { note({ cue, speaker, action: 'drop', why, pack: line.pack }); if (line.text) subtitle(prof, line, clamp(String(line.text).length * 0.09, 1.6, 4), opts); resolve(null); };
    // procedural cry lines, or no pack: the category cry right away
    if (!line.clipId || !line.pack) { if (opts.noCry && !line.cry) { quiet('no clip'); return; } finish(cryBuffer(prof, line.cry || 'hm', line.variant), true); return; }
    const key = line.pack + '|' + line.clipId;
    if (decoded.has(key)) { finish(decoded.get(key), false); return; }
    // not decoded yet: wait ≤ 120 ms (pack load + decode; opts.waitMs overrides), else the cry plays and the subtitle shows (§B7.3)
    let settled = false;
    const late = () => { if (opts.noCry) quiet('late'); else { note({ cue, action: 'late', pack: line.pack }); finish(cryBuffer(prof, line.cry || catCry(def), line.variant), true); } };
    const timer = setTimeout(() => { if (settled) return; settled = true; late(); }, opts.waitMs != null ? opts.waitMs : VD.RULES.decodeWaitMs);
    loadPack(line.pack).then(ok => { if (!ok) return null; fixClip(line); return line.clipId ? decodeClip(line.pack, line.clipId) : null; }).then(buf => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      // opts.alive(): the caller has moved on while the clip loaded (another ruler hovered) → say nothing
      if (opts.alive && !opts.alive()) { note({ cue, speaker, action: 'drop', why: 'stale' }); resolve(null); return; }
      if (buf) finish(buf, false); else if (opts.noCry) quiet('no clip'); else finish(cryBuffer(prof, line.cry || catCry(def), line.variant), true);
    });
  }
  // prime(gen, cue = 'sig'): load the speaker's pack and decode the clip the line will use, so a later say() starts at once.
  // → Promise<boolean> (true = decoded). Only for cues whose clip does not rotate (the signature line), so it moves no counters.
  function prime(x, cue) {
    try {
      cue = cue || 'sig';
      init();
      if (!probed) probe();
      if (settings.language === 'off' || settings.volume <= 0 || !x) return Promise.resolve(false);
      const line = pickLine(x, cue, { variant: 0 });
      if (!line || !line.pack || !line.clipId) return Promise.resolve(false);
      if (decoded.has(line.pack + '|' + line.clipId)) return Promise.resolve(true);
      return loadPack(line.pack).then(ok => { if (!ok) return null; fixClip(line); return line.clipId ? decodeClip(line.pack, line.clipId) : null; })
        .then(b => !!b, () => false);
    } catch (e) { return Promise.resolve(false); }
  }
  // warm(speakers, { sig = true }): fetch the packs these speakers use before anyone hovers them (the title screen calls it for the
  // scenario's rulers while the player reads the menu), then, once the browser allows audio, decode their signature lines one
  // by one so the ruler-select preview speaks the moment its fanfare ends. Never throws; resolves when done.
  function warm(list, opts) {
    try {
      init();
      if (settings.language === 'off' || settings.volume <= 0) return Promise.resolve(false);
      const gens = (list || []).filter(Boolean);
      if (!gens.length) return Promise.resolve(false);
      const sig = !(opts && opts.sig === false);
      return Promise.resolve(SG.VoiceManifest ? true : manifestP).then(() => preload(gens)).then(() => {
        if (!sig || !ctxOf()) return true;
        let i = 0;
        return new Promise(done => {
          const step = () => { if (i >= gens.length) { done(true); return; } prime(gens[i++], 'sig').then(() => setTimeout(step, 20), () => setTimeout(step, 20)); };
          step();
        });
      }, () => false);
    } catch (e) { return Promise.resolve(false); }
  }
  // a clip the QA gate dropped (tools/voice-build/qa.py): another variant of the cue, else the cue's fallback chain in the same pack
  function fixClip(line) {
    if (!line.clipId || clipEntry(line.pack, line.clipId)) return;
    const VD = D(), P = packs[line.pack];
    let c = line.cue, guard = 0;
    while (c && c[0] !== '~' && guard++ < 8) {
      const arr = P && P.meta.clips[c];
      if (arr) { const i = arr.findIndex(e => e); if (i >= 0) { line.cue = c; line.variant = i; line.clipId = c + '#' + i; line.text = String((VD.LINES[line.lingua][c] || [])[i] || line.text).replace(/~[a-z.]+/g, '').trim(); if (line.lingua !== 'zh') line.zh = zhOf(c, i); return; } }
      c = VD.CUES[c] && VD.CUES[c].fb;
    }
    line.clipId = null;
    if (c && c[0] === '~') line.cry = c.slice(1);
  }
  function catCry(def) { return def.del === 'shout' ? 'shout' : def.del === 'sigh' ? 'sigh' : 'hm'; }
  function cry(x, kind, opts) {
    opts = opts || {};
    try {
      init();
      if (settings.language === 'off' || settings.volume <= 0) return null;
      const prof = profile(x === 'herald' || x === 'merchant' ? x : genOf(x));
      const n = (varCount.get('cry|' + prof.name + '|' + kind) || 0) + 1; varCount.set('cry|' + prof.name + '|' + kind, n);
      // §B4.2: the second of a duel pair whose rendered voice (sex, pitchK) is within 0.05 of the first's moves ×1.07 / ×0.93
      let k = 1;
      const so = sceneOthers(prof, null, opts);
      if (so && so.length) k = distinctRate({ rate: prof.pitchK, pitchK: prof.pitchK, pack: cryVoiceKey(prof) }, so) / prof.pitchK;
      const uk = +k.toFixed(4);
      k = +(k * CRY_DETUNE[n % 3]).toFixed(4);
      const ctx = ctxOf(); if (!ctx || ctx.state !== 'running') { note({ cue: '~' + kind, speaker: prof.name, action: 'drop', why: 'no audio', rate: k, uk }); return null; }
      const b = cryBuffer(prof, kind);
      if (!b) return null;
      const { src, nodes } = graph(ctx, b, prof, Object.assign({ cryRate: true, cryRateK: k }, opts), { del: kind === 'heavy' || kind === 'shout' || kind === 'roar' ? 'shout' : 'command', pri: 1 });
      src.onended = () => setTimeout(() => { for (const nd of nodes) { try { nd.disconnect(); } catch (e) { /* 忽略 */ } } }, 50);
      src.start();
      note({ cue: '~' + kind, speaker: prof.name, action: 'cry', rate: k, uk });
      return b.duration / k;
    } catch (e) { return null; }
  }
  let lastCrowd = -1e9;
  function crowd(kind, n, opts) {
    opts = opts || {};
    try {
      init();
      if (settings.language === 'off' || settings.volume <= 0) return null;
      const ctx = ctxOf(); const C = SG.VoiceCry;
      if (!ctx || ctx.state !== 'running' || !C) return null;
      if (now() - lastCrowd < 0.8) return null;              // at most 1 crowd layer
      lastCrowd = now();
      const key = crowdKey(kind, n, opts.variant);
      let b = cryGet(key);
      if (!b) { b = crowdBuffer(C.crowd(kind, n || 8, fnv(key.slice(6)))); cryStore(key, b); cryRenders++; }
      const bus = SG.Sfx && SG.Sfx.voiceBus ? SG.Sfx.voiceBus() : null;
      const src = ctx.createBufferSource(); src.buffer = b;
      const g = ctx.createGain(); g.gain.value = (opts.gain || 0.55);
      src.connect(g); g.connect(bus ? bus.input : ctx.destination);
      src.onended = () => { try { src.disconnect(); g.disconnect(); } catch (e) { /* 忽略 */ } };
      src.start();
      note({ cue: 'crowd.' + kind, action: 'crowd' });
      return b.duration;
    } catch (e) { return null; }
  }

  // ---------------------------------------------------------------- init: manifest, codec probe, cue registry, hooks --
  let inited = false, probed = false, manifestP = null;
  function init() {
    if (inited) return;
    inited = true;
    try {
      const VD = D();
      if (VD && SG.Reg && SG.Reg.voiceCues) for (const [id, c] of Object.entries(VD.CUES)) if (!SG.Reg.voiceCues.has(id)) SG.Reg.voiceCues.def(id, c);
      if (!SG.VoiceManifest && typeof document !== 'undefined') manifestP = loadScript(base + 'voice/manifest.js').then(ok => { probe(); return ok; });
      else probe();
      setTimeout(() => { try { Hooks.install(); } catch (e) { if (typeof console !== 'undefined') console.warn('SG.Voice hooks', e); } }, 0);
    } catch (e) { /* 忽略 */ }
  }
  // decode the embedded 0.12 s Opus clip; on failure use the MP3 packs (§B7.1)
  function probe() {
    if (probed) return;
    const M = SG.VoiceManifest, ctx = ctxOf();
    if (!M || !M.probe) return;
    if (!ctx) { if (typeof document !== 'undefined' && (probe.tries = (probe.tries || 0) + 1) < 400) setTimeout(probe, 1500); return; }   // browser: wait for the first gesture (≤ 10 min)
    probed = true;
    try {
      const u = b64ToBytes(M.probe.opus);
      const ok = b => { Voice.codec = 'opus'; warmCore(); };
      const bad = () => { Voice._forceMp3(true); warmCore(); };
      const r = ctx.decodeAudioData(u.buffer.slice(0), b => (b && b.duration > 0.05 ? ok(b) : bad()), bad);
      if (r && r.then) r.catch(() => {});
    } catch (e) { useMp3 = true; Voice.codec = 'mp3'; }
  }
  // on idle after load the 20 core cues of the player's lingua are pre-decoded
  function warmCore() {
    try {
      const g = G();
      const ruler = g && g.player >= 0 ? g.ruler(g.player) : null;
      const lg = usableLingua(ruler ? linguaOf(ruler) : 'zh');
      if (!lg) return;
      const prof = ruler ? profile(ruler) : { voice: 'm' };
      const pid = packOf(lg, prof.voice) || packOf(lg, 'm') || packOf(lg, 'f');
      loadPack(pid).then(ok => {
        if (!ok) return;
        const ids = [];
        for (const c of D().CORE) { const arr = packs[pid] && packs[pid].meta.clips[c]; if (arr) arr.forEach((e, i) => { if (e) ids.push(c + '#' + i); }); }
        let i = 0;
        const step = () => { if (i >= ids.length) return; decodeClip(pid, ids[i++]).then(() => setTimeout(step, 30)); };
        step();
      });
    } catch (e) { /* 忽略 */ }
  }

  // ---------------------------------------------------------------- hooks: voices on the existing commands and battles --
  // These wrap PUBLIC methods (never change arguments, return values or timing; every voice call is fire-and-forget).
  // Each owner can replace a layer by calling SG.Voice.say at the exact beat and then SG.Voice.hooks.off('<name>').
  const Hooks = {
    on: { commands: true, month: true, succession: true, battle: true, clash: true, duel: true, ui: true, ending: true, rulerPick: true, items: true, council: true, news: true },
    installed: {},
    off(name) { Hooks.on[name] = false; },
    install() {
      const E = SG.Events;
      if (E && !Hooks.installed.events) {
        Hooks.installed.events = true;
        E.on('command', (cmd, res) => { if (Hooks.on.commands) onCommand(cmd, res); });
        E.on('month.phase', (name) => { if (Hooks.on.month) onMonthPhase(name); });
        E.on('faction.succession', (fid, heir) => { if (Hooks.on.succession) onSuccession(fid, heir); });
        E.on('captive.taken', (s, gen) => { if (Hooks.on.battle) onCaptive(s, gen); });
        E.on('conquest.prepare', (s) => { try { onPrepare(s); } catch (e) { /* 忽略 */ } });
        E.on('conquest.apply', (s, r) => { if (Hooks.on.battle) onConquest(s, r); });
      }
      wrapAll();
      if (!Hooks.installed.retry && typeof document !== 'undefined') { Hooks.installed.retry = true; setTimeout(wrapAll, 1500); }
    },
  };
  function wrapAll() { wrapBattle(); wrapClash(); wrapDuel(); wrapEnding(); wrapRulerPick(); wrapReveal(); wrapCouncil(); wrapNews(); }
  function playerF() { const g = G(); return g ? g.player : -1; }
  function byId(id) { const g = G(); return g && id !== null && id !== undefined && id >= 0 ? g.generals[id] : null; }
  function rulerOfF(f) { const g = G(); try { return g && f >= 0 ? g.ruler(f) : null; } catch (e) { return null; } }
  // another ruler's calling card (§A3): his fanfare as an overlay, ducking the music to 0.35; the time is kept so the month-end
  // news does not play a second fanfare right after a succession's
  const FANFARE_LEAD = 0.9;       // seconds from a fanfare to the line it announces
  let lastFanfareAt = -1e9;
  function fanfareOf(r) {
    try {
      if (!r || !r.name || !SG.Sfx || !SG.Sfx.fanfare) return false;
      lastFanfareAt = now();
      return SG.Sfx.fanfare(r.name, { duck: 0.35 }) !== 0;
    } catch (e) { return false; }
  }
  const CMD_CUE = { recruit: 'cmd.recruit', train: 'cmd.train', move: 'cmd.move', transport: 'cmd.transport', trade: 'cmd.trade' };
  // ---- §B9 signature lines: ruler selection (audio.js previewRuler), a won decisive battle, unification, the first diplomatic meeting ----
  const hasSig = x => { const VD = D(); const n = nameOf(x); return !!(VD && n && VD.SIGNATURE[n]); };
  const SIG_GAP = 0.25;            // seconds between the line before and the signature
  function sayAfter(p, x, cue, opts) { return Promise.resolve(p).then(() => new Promise(r => setTimeout(() => r(say(x, cue, opts)), SIG_GAP * 1000))); }
  const metRulers = new WeakMap();  // game → Set of rulers the player has met in diplomacy (this session)
  function firstMeeting(r) {
    const g = G(); if (!g || !r) return false;
    let set = metRulers.get(g); if (!set) { set = new Set(); metRulers.set(g, set); }
    if (set.has(r.name)) return false;
    set.add(r.name); return true;
  }
  function onCommand(cmd, res) {
    if (!res || res.f !== playerF() || res.f < 0) return;
    const g = G();
    const gen = byId(res.gen) || (g && g.ruler(res.f));
    const tier = res.tier && typeof res.tier === 'object' ? res.tier.tier : res.tier;
    const great = tier === 'great', miss = tier === 'miss' || res.ok === false;
    const o = { command: true, scene: 'strategy', player: true };
    switch (cmd) {
      case 'develop': {
        const base = res.kind === 'industry' ? 'cmd.industry' : res.kind === 'town' ? 'cmd.town' : 'cmd.develop';
        if (res.ok === false) return;
        say(gen, great ? base + '.great' : tier === 'miss' ? 'miss' : base + '.start', o); return;
      }
      case 'search':
        if (res.outcome === 'talent') { const t = byId(res.found); say(t || gen, t ? 'cmd.search.talent' : 'great', o); return; }
        say(gen, res.outcome === 'none' ? 'cmd.search.none' : great ? 'great' : 'cmd.search.start', o); return;
      case 'hire': { const t = byId(res.target); say(t || gen, res.ok ? 'cmd.hire.yes' : 'cmd.hire.no', o); return; }
      case 'ally': {
        const tr = rulerOfF(res.target !== undefined ? res.target : res.to);
        const who = tr || gen;
        const me = g && g.ruler(res.f);
        const op = Object.assign({}, o, { pair: me && tr ? [me, tr] : undefined });
        if (tr) fanfareOf(tr);
        // the first time the player meets a hand-suite ruler in diplomacy he introduces himself with his signature line (§B9)
        const first = tr && hasSig(tr) && firstMeeting(tr);
        setTimeout(() => {
          const intro = first ? say(tr, 'sig', Object.assign({}, op, { pri: 3 })) : null;
          if (intro) sayAfter(intro, who, res.ok ? 'cmd.ally.yes' : 'cmd.ally.no', op); else say(who, res.ok ? 'cmd.ally.yes' : 'cmd.ally.no', op);
        }, 900);
        return;
      }
      case 'discord': {
        if (res.ok) { say(gen, 'cmd.discord.ok', o); return; }
        // §A3: 离间 caught → the target's ruler announces himself (his fanfare as an overlay, duck 0.35) before the line
        const t = byId(res.target);
        const tr = t && res.reason !== 'ruler' ? rulerOfF(t.faction) : null;
        if (tr && tr.faction !== res.f && fanfareOf(tr)) { setTimeout(() => say(gen, 'miss', o), FANFARE_LEAD * 1000); return; }
        say(gen, 'miss', o); return;
      }
      case 'persuade': { const t = byId(res.target); if (res.ok) say(t || gen, 'cmd.persuade.yes', o); else say(gen, 'miss', o); return; }
      case 'reward': if (res.ok) say(gen, 'cmd.reward.thanks', o); return;
      case 'appoint': if (res.ok) say(gen, 'cmd.appoint.yes', o); return;
      case 'attack': say(rulerOfF(res.f) || gen, 'cmd.attack.start', o); return;
      default: {
        const c = CMD_CUE[cmd];
        if (!c || res.ok === false) { if (miss && gen) say(gen, 'miss', o); return; }
        say(gen, great ? c + '.great' : tier === 'miss' ? 'miss' : c + '.start', o);
      }
    }
  }
  let monthSaid = -1;
  function onMonthPhase() {
    const g = G(); if (!g || g.player < 0) return;
    if (monthSaid === g.monthIndex) return;
    monthSaid = g.monthIndex;
    say(g.ruler(g.player), 'cmd.endMonth', { scene: 'strategy', command: true, player: true });
  }
  function onSuccession(fid, heir) {
    const g = G();
    if (!g || !heir) return;
    if (fid === g.player) {
      // the map switches to the heir's suite by itself (audio.js follows the player's current ruler); his fanfare and line now
      try { if (SG.Sfx && SG.Sfx.suite && SG.Sfx.setSuite) SG.Sfx.setSuite(null); } catch (e) { /* 忽略 */ }
      fanfareOf(heir);
      setTimeout(() => say(heir, 'news.succession', { scene: 'strategy', player: true }), 1200);
    }
  }
  // conquest results (also for 委任 / auto-resolved battles, which have no battle screen): the city taken, a captive
  function onCaptive(s, gen) {
    const p = playerF();
    if (!s || !gen || p < 0 || (s.attacker !== p && s.defender !== p)) return;
    say(gen, 'bat.captured', { scene: 'strategy', pri: 3, player: true });
  }
  // who ruled each side when the army set out (succession may already have run when conquest.apply fires)
  const prepRulers = new WeakMap();
  function onPrepare(s) {
    const g = G(); if (!g || !s) return;
    const rid = f => (f >= 0 && g.factions[f] ? g.factions[f].ruler : -1);
    prepRulers.set(s, { a: rid(s.attacker), d: rid(s.defender) });
  }
  // §B9 "a won decisive battle": the player won, and the foe's faction fell, or the foe's ruler fought in it (led the attack /
  // defended the city)
  function decisiveWin(s, r, p) {
    const g = G(); if (!g) return false;
    const won = (r.won && r.attacker === p) || (!r.won && r.defender === p && r.attacker >= 0);
    if (!won) return false;
    const foe = r.attacker === p ? r.defender : r.attacker;
    if (foe < 0) return false;
    if (g.cities && g.cities.every(c => c.owner === p)) return false;    // the last city: unification says it (wrapEnding)
    if (g.factions[foe] && g.factions[foe].alive === false) return true;
    const pr = prepRulers.get(s);
    const rid = pr ? (r.attacker === p ? pr.d : pr.a) : (g.factions[foe] ? g.factions[foe].ruler : -1);
    const list = r.attacker === p ? s.def : s.atk;
    return rid >= 0 && !!(list && list.some(x => x && x.id === rid));
  }
  const sigSaid = new WeakSet();
  function sigAfterWin(s, before) {
    const g = G(), p = playerF();
    if (!g || p < 0 || sigSaid.has(s)) return;
    sigSaid.add(s);
    const ru = g.ruler(p);
    if (ru && hasSig(ru)) sayAfter(before, ru, 'sig', { scene: 'strategy', pri: 3, player: true });
  }
  function onConquest(s, r) {
    const p = playerF();
    if (!s || !r || p < 0 || (r.attacker !== p && r.defender !== p)) return;
    const decisive = decisiveWin(s, r, p);
    if (battle.resultSaid) {
      battle.resultSaid = false;
      if (!(r.won && r.attacker === p)) { if (decisive) sigAfterWin(s, battle.resultP); return; }
    }
    const lead = (s.atk && s.atk[0]) || rulerOfF(r.attacker);
    if (r.won && r.attacker === p) { const q = lead ? say(lead, 'bat.cityTaken', { scene: 'strategy', pri: 3, player: true }) : null; if (decisive) sigAfterWin(s, q); return; }
    const mine = r.attacker === p ? lead : rulerOfF(p);
    const q = mine ? say(mine, r.attacker === p ? 'defeat' : 'victory', { scene: 'strategy', pri: 3, player: true }) : null;
    if (decisive) sigAfterWin(s, q);
  }
  // ---- unification (strategy-screen gameOver(true)): the unifier's ending suite (§A3) and his signature line (§B9) ----
  function wrapEnding() {
    const SS = SG.StrategyScreen;
    if (!SS || !SS.prototype || Hooks.installed.ending) return;
    Hooks.installed.ending = true;
    wrap(SS.prototype, 'gameOver', function (a) {
      if (!Hooks.on.ending || !a[0]) return;
      const g = G(); const ru = g && g.player >= 0 ? g.ruler(g.player) : null;
      try { if (SG.Sfx && SG.Sfx.music) SG.Sfx.music('ending'); } catch (e) { /* 忽略 */ }
      if (ru) setTimeout(() => say(ru, 'sig', { scene: 'strategy', pri: 3, player: true, force: true }), 2600);
    });
  }
  // ---- the ruler-selection screen (§A3 / §B9 preview): game.js focuses the camera on a ruler's capital when a row is hovered
  // (world list) or chosen (both lists, before the confirm card) → his fanfare after a 0.3 s dwell, then his map suite and his
  // signature line (SG.Sfx.previewRuler); leaving the screen stops a pending preview. game.js (W8) may call SG.Sfx.previewRuler
  // itself and switch this layer off with SG.Voice.hooks.off('rulerPick').
  function wrapRulerPick() {
    const GM = SG.Game;
    if (!GM || Hooks.installed.rulerPick || typeof GM._focusCapital !== 'function') return;
    Hooks.installed.rulerPick = true;
    wrap(GM, '_focusCapital', function (a) {
      if (!Hooks.on.rulerPick) return;
      const g = a[0], f = a[1];
      const ru = g && f && typeof g.ruler === 'function' ? g.ruler(f.id) : null;
      if (ru && SG.Sfx && SG.Sfx.previewRuler) SG.Sfx.previewRuler(ru);
    });
    // false = the player backed out to the title: the title music comes back (stopPreview(true)); true = the game starts and the
    // strategy screen plays the chosen ruler's map suite itself
    wrapAfter(GM, 'selectRuler', function (a, started) { if (Hooks.on.rulerPick && SG.Sfx && SG.Sfx.stopPreview) SG.Sfx.stopPreview(started === false); });
  }
  // ---- ITEMS reveal (§2; UI-V4 §8: the holder's cry as his portrait slides in): a 神品 → item.epic, a 天宝 → item.legendary,
  // said by the general who now holds it (else the receiving faction's ruler). The shop task may call SG.Voice.say at its own
  // beat and switch this layer off with SG.Voice.hooks.off('items').
  const REVEAL_CUE = { epic: 'item.epic', legendary: 'item.legendary' };
  const REVEAL_DELAY = 0.9;      // seconds after the card opens (the placeholder card has no portrait beat yet)
  function wrapReveal() {
    const SH = SG.ShopScreen;
    if (!SH || Hooks.installed.reveal || typeof SH.reveal !== 'function' || SH.reveal.__sgVoice) return;
    Hooks.installed.reveal = true;
    // the line waits for the card's beat; a card dismissed before that (the reveal's promise settled) cancels it
    const orig = SH.reveal;
    const w = function (rv) {
      let timer = 0;
      try { timer = revealLine(rv); } catch (e) { timer = 0; }
      const r = orig.apply(this, arguments);
      if (timer && r && typeof r.then === 'function') { const cancel = () => clearTimeout(timer); r.then(cancel, cancel); }
      return r;
    };
    w.__sgVoice = true; w.__orig = orig;
    SH.reveal = w;
  }
  function revealLine(rv) {
    if (!Hooks.on.items || !rv) return 0;
    const I = SG.Items;
    const it = I && I.get ? I.get(rv.id) : null;
    const cue = REVEAL_CUE[(it && it.rarity) || rv.rarity];
    if (!cue) return 0;
    const g = G();
    const who = (rv.uid != null && I && I.genOf ? I.genOf(rv.uid) : null) || (g && rv.to >= 0 ? rulerOfF(rv.to) : null);
    if (!who) return 0;
    return setTimeout(() => say(who, cue, { scene: 'strategy', player: true, pri: cue === 'item.legendary' ? 3 : 2 }), REVEAL_DELAY * 1000);
  }
  // ---- §A3 council music: 外交, 任命 and the TITLES board / edicts / ceremonies play council@<player ruler> over the map; the map
  // suite comes back when the last of them closes. Only with the ruler suites (the v3 「地域」 style keeps its map piece). The
  // owners of those screens may call SG.Sfx.music('council' / 'map') themselves and switch this layer off with
  // SG.Voice.hooks.off('council').
  const COUNCIL_DWELL = 0.6;      // seconds a council menu must stay open before the music changes (a quick cancel keeps the map)
  const COUNCIL_RELEASE = 1.5;    // seconds the council piece holds after the last screen closes (a ceremony or the next menu
                                  // right after keeps it: no map ↔ council flutter)
  const council = { depth: 0, timer: 0, dwell: 0, on: false, release: 0 };
  function councilEnter(dwell) {
    council.depth++;
    if (council.release) { clearTimeout(council.release); council.release = 0; }
    if (council.on || !Hooks.on.council) return;
    if (council.timer && dwell >= council.dwell) return;
    if (council.timer) clearTimeout(council.timer);
    council.dwell = dwell;
    council.timer = setTimeout(() => {
      council.timer = 0;
      const S = SG.Sfx;
      if (council.depth <= 0 || !S || S.musicKind !== 'map') return;
      const k = S.resolveMusic ? S.resolveMusic('council') : null;
      if (!k || !/^suite:/.test(k)) return;
      council.on = true;
      S.music('council');
    }, dwell * 1000);
  }
  function councilLeave() {
    if (council.depth <= 0 || --council.depth > 0) return;
    if (council.timer) { clearTimeout(council.timer); council.timer = 0; }
    if (!council.on) return;
    council.release = setTimeout(() => {
      council.release = 0;
      if (council.depth > 0 || !council.on) return;
      council.on = false;
      const S = SG.Sfx;
      if (S && S.musicKind === 'council') S.music('map');
    }, COUNCIL_RELEASE * 1000);
  }
  // wraps a screen that returns (a promise of) its close: entering counts one council scope, settling (or throwing) leaves it
  function wrapScope(obj, name, dwell) {
    if (!obj || typeof obj[name] !== 'function' || obj[name].__sgVoice) return false;
    const orig = obj[name];
    const leave = () => { try { councilLeave(); } catch (e) { /* 忽略 */ } };
    const w = function () {
      try { councilEnter(dwell === undefined ? COUNCIL_DWELL : dwell); } catch (e) { /* 忽略 */ }
      let r;
      try { r = orig.apply(this, arguments); } catch (e) { leave(); throw e; }
      if (r && typeof r.then === 'function') r.then(leave, leave); else leave();
      return r;
    };
    w.__sgVoice = true; w.__orig = orig;
    obj[name] = w;
    return true;
  }
  function wrapCouncil() {
    const SS = SG.StrategyScreen, TU = SG.TitleUI;
    if (SS && SS.prototype && !Hooks.installed.councilSS) {
      Hooks.installed.councilSS = true;
      wrapScope(SS.prototype, 'cmdDiplomacy'); wrapScope(SS.prototype, 'cmdAppoint');
    }
    if (TU && !Hooks.installed.councilTU) {
      Hooks.installed.councilTU = true;
      for (const n of ['open', 'grant', 'manage']) wrapScope(TU, n);
      for (const n of ['ceremony', 'rankUp', 'flush']) wrapScope(TU, n, 0);    // a ceremony is no menu to cancel: at once
    }
  }
  // ---- §A3 month-end news: an enemy / ally ruler the shown news names announces himself with his fanfare as the batch opens —
  // at most one per batch (the ruler named first), none right after another fanfare (a succession's)
  const NEWS_GAP = 6;             // seconds
  function newsRuler(text) {
    const g = G(); if (!g || !text) return null;
    let best = null, at = Infinity;
    for (const f of g.factions || []) {
      if (!f || f.id === g.player || f.alive === false) continue;
      let ru = null;
      try { ru = g.ruler(f.id); } catch (e) { ru = null; }
      if (!ru || !ru.name) continue;
      for (const n of [ru.name, f.name]) {
        if (!n || n.length < 2) continue;
        const i = text.indexOf(n);
        if (i >= 0 && i < at) { at = i; best = ru; }
      }
    }
    return best;
  }
  function wrapNews() {
    const SS = SG.StrategyScreen;
    if (!SS || !SS.prototype || Hooks.installed.news) return;
    Hooks.installed.news = true;
    wrap(SS.prototype, 'sayNews', function (a) {
      const news = a[0];
      if (!Hooks.on.news || !news || !news.length || now() - lastFanfareAt < NEWS_GAP) return;
      let text;
      try { text = typeof this.pickNews === 'function' ? this.pickNews(news) : news.slice(0, 6).join('\n'); } catch (e) { text = news.join('\n'); }
      const ru = newsRuler(String(text).replace(/<[^>]*>/g, ''));
      if (ru) fanfareOf(ru);
    });
  }
  // ---- battle (BattleController / BattleView) ----
  function autoOf(bc) { return !!(bc && (bc.autoPlayer || bc.playerSide < 0 || (bc.M && bc.M.side !== bc.playerSide) || (typeof bc.watching === 'function' && bc.watching()))); }
  function unitOpts(bc, u, extra) {
    const watching = autoOf(bc);
    const player = bc && u && u.side === bc.playerSide;
    let at = null;
    try { if (bc && bc.V && bc.V.screenPos) at = bc.V.screenPos(u); } catch (e) { at = null; }
    const panX = at && W.innerWidth ? clamp((at.x / W.innerWidth) * 1.2 - 0.6, -0.6, 0.6) : (u && u.side === 0 ? -0.3 : 0.3);
    return Object.assign({ scene: 'battle', side: u ? u.side : undefined, auto: watching || !!(bc && bc.autoPlayer), player, commander: !!(u && u.commander), pan: panX, at: at || undefined }, extra || {});
  }
  function wrap(obj, name, fn) {
    if (!obj || typeof obj[name] !== 'function' || obj[name].__sgVoice) return false;
    const orig = obj[name];
    const w = function () { try { fn.call(this, arguments); } catch (e) { /* 人声出错不影响游戏 */ } return orig.apply(this, arguments); };
    w.__sgVoice = true; w.__orig = orig;
    obj[name] = w;
    return true;
  }
  function wrapBoth(obj, name, before, after) {
    if (!obj || typeof obj[name] !== 'function' || obj[name].__sgVoice) return false;
    const orig = obj[name];
    const w = function () {
      try { before.call(this, arguments); } catch (e) { /* 忽略 */ }
      const r = orig.apply(this, arguments);
      const args = arguments, self = this;
      if (r && typeof r.then === 'function') r.then(v => { try { after.call(self, args, v); } catch (e) { /* 忽略 */ } }, () => {});
      else { try { after.call(self, args, r); } catch (e) { /* 忽略 */ } }
      return r;
    };
    w.__sgVoice = true; w.__orig = orig;
    obj[name] = w;
    return true;
  }
  function wrapAfter(obj, name, fn) {
    if (!obj || typeof obj[name] !== 'function' || obj[name].__sgVoice) return false;
    const orig = obj[name];
    const w = function () {
      const r = orig.apply(this, arguments);
      const args = arguments, self = this;
      if (r && typeof r.then === 'function') r.then(v => { try { fn.call(self, args, v); } catch (e) { /* 忽略 */ } }, () => {});
      else { try { fn.call(self, args, r); } catch (e) { /* 忽略 */ } }
      return r;
    };
    w.__sgVoice = true; w.__orig = orig;
    obj[name] = w;
    return true;
  }
  const battle = { enemyPhases: 0, bc: null, lastSel: null, tacRes: new WeakMap() };   // tacRes: model → its last useTactic result (no property on the model)
  function wrapBattle() {
    const BC = SG.BattleController;
    if (!BC || !BC.prototype || Hooks.installed.battle) return;
    Hooks.installed.battle = true;
    const P = BC.prototype;
    wrapBoth(P, 'main', function (a) {
      if (!Hooks.on.battle) return;
      const s = a[0]; battle.bc = this; battle.enemyPhases = 0; battle.lastSel = null;
      const g = G();
      try {
        const ra = g && g.ruler(s.attacker), rd = s.defender >= 0 && g ? g.ruler(s.defender) : null;
        if (SG.MusicSuites) { if (ra) SG.MusicSuites.ensure(ra.name); if (rd) SG.MusicSuites.ensure(rd.name); }
        // the packs of the voices that can speak in this battle (both rulers, every officer on both sides), not whole linguas
        preload([ra, rd].concat(s.atk || [], s.def || []).filter(Boolean), { battle: true });
        warmBattle(s);                // §B11: the clash crowd and the lead officers' cries in idle slices before the first clash
      } catch (e) { /* 忽略 */ }
    }, function (a) {
      // result: the player's commander says victory / defeat (pri 3)
      if (!Hooks.on.battle) return;
      const s = a[0];
      if (this.playerSide < 0 || !s || !this.M) return;
      const cu = typeof this.M.commander === 'function' ? this.M.commander(this.playerSide) : null;
      const gen = (cu && cu.gen) || (G() && G().ruler(this.playerSide === 0 ? s.attacker : s.defender));
      const won = (s.attackerWon === true) === (this.playerSide === 0);
      battle.resultSaid = true;
      // a won attack ends in 城池已破 (conquest.apply), so the victory line is left to it
      battle.resultP = gen && !(won && this.playerSide === 0) ? say(gen, won ? 'victory' : 'defeat', { scene: 'strategy', pri: 3, player: true }) : null;
      if (battle.bc === this) battle.bc = null;
    });
    wrap(P, 'aiPhase', function () {
      if (!Hooks.on.battle) return;
      if (this.playerSide < 0) return;
      const g = G(); const s = this.M && this.M.setup;
      if (!g || !s) return;
      // enemy phase start → the enemy ruler's fanfare, at most once every 3 enemy phases (§A3)
      if (battle.enemyPhases++ % (D().RULES.fanfareGap || 3) === 0) {
        const foe = this.playerSide === 0 ? s.defender : s.attacker;
        const r = foe >= 0 ? g.ruler(foe) : null;
        try { if (r && SG.Sfx && SG.Sfx.fanfare) SG.Sfx.fanfare(r.name, { duck: 0.35 }); } catch (e) { /* 忽略 */ }
      }
    });
    wrap(P, 'showCard', function (a) {
      if (!Hooks.on.battle) return;
      const u = a[0];
      if (!u || !u.gen || this.watching && this.watching() || u.side !== this.playerSide || !this.awaitingInput) return;
      if (battle.lastSel === u) return;
      battle.lastSel = u;
      say(u.gen, 'bat.select', unitOpts(this, u));
    });
    wrap(P, 'doAttack', function (a) {
      if (!Hooks.on.battle) return;
      const u = a[0];
      if (u && u.gen && !(SG.Clash && SG.Clash.enabled)) say(u.gen, 'bat.attack', unitOpts(this, u));
    });
    // the model's tactic result (success false = 识破) is kept on the model so the doTactic wrapper can say bat.tacticFail
    const BM = SG.BattleModel;
    if (BM && BM.prototype) wrapAfter(BM.prototype, 'useTactic', function (a, r) { battle.tacRes.set(this, r || null); });
    wrapBoth(P, 'doTactic', function (a) {
      if (this.M) battle.tacRes.delete(this.M);
      if (!Hooks.on.battle) return;
      const u = a[0], tac = a[1];
      if (!u || !u.gen) return;
      const fire = tac && (tac.kind === (SG.TacticKind && SG.TacticKind.Fire) || /火/.test(tac.name || ''));
      say(u.gen, fire ? 'bat.fire' : 'bat.tactic', unitOpts(this, u));
    }, function (a, v) {
      if (!Hooks.on.battle) return;
      const u = a[0];
      const r = v && typeof v === 'object' && 'success' in v ? v : (this.M && battle.tacRes.get(this.M));
      if (u && u.gen && r && r.success === false) setTimeout(() => say(u.gen, 'bat.tacticFail', unitOpts(this, u)), 300);
    });
    wrap(P, 'specialCutIn', function (a) {
      if (!Hooks.on.battle) return;
      const u = a[0];
      if (u && u.gen) say(u.gen, 'special', unitOpts(this, u, { pri: 3 }));
    });
    // (wrapBoth: after the duel — DuelGame.perform calls its own play(), not the wrapped SG.DuelGame.play — the battle's crowd is
    // re-warmed in case the duel's effort sounds pushed it out of the 0.5 MB cry cache)
    wrapBoth(P, 'doDuel', function (a) {
      if (!Hooks.on.battle) return;
      const x = a[0], y = a[1];
      if (!x || !x.gen) return;
      const pair = y && y.gen ? [x.gen, y.gen] : undefined;
      if (pair && SG.DuelGame && SG.DuelGame.enabled !== false) warmDuel(x.gen, y.gen);
      say(x.gen, 'duel', unitOpts(this, x, { pri: 3, pair }));
      this.__duelSaidAt = Date.now();
    }, function () { if (Hooks.on.battle && battle.bc) warmBattle(null); });
    // 应战 / 拒绝的台词：doDuel 判定之后回调（第五版）。此前在上面的钩子里另调一次 M.duelAccepts——那是带随机数与副作用的规则，
    // 等于每次挑战掷两遍：拒绝时士气扣两次，台词也可能与真正的结果不符。
    P.onDuelAnswer = function (x, y, acc) {
      if (!Hooks.on.battle || !x || !x.gen || !y || !y.gen) return;
      const pair = [x.gen, y.gen], self = this;
      const wait = Math.max(0, 1500 - (Date.now() - (this.__duelSaidAt || 0)));   // 挑战台词出口 1.5 秒后再答话（玩家考虑过的时间算在内）
      setTimeout(() => { try { say(y.gen, acc ? 'duel.accept' : 'duel.refuse', unitOpts(self, y, { pri: acc ? 3 : 2, pair })); } catch (e) { /* 忽略 */ } }, wait);
    };
    const BV = SG.BattleView;
    if (BV && BV.prototype) {
      wrap(BV.prototype, 'moveUnit', function (a) {
        if (!Hooks.on.battle) return;
        const u = a[0], bc = battle.bc;
        if (!u || !u.gen || !bc || u.side !== bc.playerSide || (bc.watching && bc.watching())) return;
        say(u.gen, 'bat.move', unitOpts(bc, u));
      });
      wrap(BV.prototype, 'rout', function (a) {
        if (!Hooks.on.battle) return;
        const u = a[0], bc = battle.bc;
        if (!u || !u.gen || !bc) return;
        say(u.gen, 'bat.rout', unitOpts(bc, u));
      });
    }
  }
  // ---- clash: the attacker's charge and the crowd at contact (audio.js stinger reads SG.Voice.clashCtx) ----
  function wrapClash() {
    const C = SG.Clash;
    if (!C || Hooks.installed.clash || typeof C.play !== 'function') return;
    Hooks.installed.clash = true;
    const orig = C.play;
    C.play = function (opts) {
      Voice.clashCtx = opts || null;
      let r;
      try { r = orig.apply(this, arguments); } catch (e) { Voice.clashCtx = null; throw e; }
      if (r && r.then) r.then(() => { if (Voice.clashCtx === opts) Voice.clashCtx = null; }, () => { if (Voice.clashCtx === opts) Voice.clashCtx = null; });
      else Voice.clashCtx = null;
      return r;
    };
    C.play.__sgVoice = true;
  }
  // called by audio.js at clash contact (the stinger beat)
  function onClashContact(ctx) {
    if (!Hooks.on.clash || !ctx || !ctx.attacker) return;
    const bc = battle.bc;
    // the same rule as unitOpts: 委任, a watched battle and the enemy's phase are automatic (§B10.3: only pri ≥ 2, only the
    // player's side or the enemy commander)
    const a = ctx.attacker, auto = autoOf(bc);
    const side = a.side;
    const player = bc ? side === bc.playerSide : ctx.playerSide === side;
    let commander = false;
    try { const u = bc && bc.M && bc.M.units.find(x => x.gen === a.gen); commander = !!(u && u.commander); } catch (e) { commander = false; }
    crowd('charge', 8, { variant: side });
    if (a.gen) say(a.gen, ctx.crit ? 'clash.crit' : 'charge', { scene: 'battle', side, auto, player, commander, pan: side === 0 ? -0.35 : 0.35 });
  }
  // ---- duel (the displayed DuelGame screen's Sim events) ----
  function wrapDuel() {
    const DG = SG.DuelGame;
    const Sim = DG && DG._Sim;
    if (!Sim || !Sim.prototype || Hooks.installed.duel) return;
    Hooks.installed.duel = true;
    // DuelGame.play (battle duels and the tournament): warm both fighters' cries; afterwards re-warm the battle's crowd
    // (the 0.5 MB cry cache may have dropped it for the duel's effort sounds)
    if (typeof DG.play === 'function' && !DG.play.__sgVoice) {
      const orig = DG.play;
      const w = function (opts) {
        try { if (Hooks.on.duel && opts) warmDuel(opts.a && opts.a.gen, opts.b && opts.b.gen); } catch (e) { /* 忽略 */ }
        const r = orig.apply(this, arguments);
        const again = () => { try { if (battle.bc) warmBattle(null); } catch (e) { /* 忽略 */ } };
        if (r && typeof r.then === 'function') r.then(again, again);
        return r;
      };
      w.__sgVoice = true; w.__orig = orig;
      DG.play = w;
    }
    wrapAfter(Sim.prototype, 'emit', function (a) {
      if (!Hooks.on.duel) return;
      const act = DG.active;
      if (!act || act.sim !== this) return;     // only the duel on screen, never the off-screen simulations
      onDuelEvent(this, a[0]);
    });
  }
  function onDuelEvent(sim, e) {
    if (!e || !sim.f) return;
    const fg = i => sim.f[i] && sim.f[i].gen;
    const pair = [fg(0), fg(1)];        // §B4.2: the defender's voice moves away from the challenger's if they are too close
    const o = i => ({ scene: 'duel', side: i, pan: i === 0 ? -0.35 : 0.35, player: true, commander: true, pair });
    switch (e.type) {
      case 'swing': if (e.move === 'heavy' || e.kind === 'H') cry(fg(e.who), 'heavy', o(e.who)); else if (Math.random() < 0.35) cry(fg(e.who), 'light', o(e.who)); break;
      case 'chargeFull': cry(fg(e.who), 'charge', o(e.who)); break;
      case 'hit':
        if (e.crit) say(fg(e.att), 'duel.crit', o(e.att));
        if (!e.guarded) cry(fg(e.def), 'hurt', o(e.def));
        break;
      case 'parry': say(fg(e.def), 'duel.parry', o(e.def)); break;
      case 'guardcrush': say(fg(e.att), 'duel.guardcrush', o(e.att)); break;
      case 'finisher': say(fg(e.who), 'duel.finisher', o(e.who)); break;
      case 'ko':
        cry(fg(e.who), 'knockout', o(e.who));
        setTimeout(() => say(fg(e.winner), 'duel.win', Object.assign(o(e.winner), { pri: 3 })), 700);
        if (e.who !== e.winner && fg(e.who)) setTimeout(() => say(fg(e.who), 'duel.lose', Object.assign(o(e.who), { pri: 2 })), 2300);
        break;
      case 'special': say(fg(e.who), 'special', o(e.who)); break;
      default: break;
    }
  }

  // ---------------------------------------------------------------- 朗读（辅助，§B6.2）: Web Speech, local zh voices only, off by default --
  function readAloud(text) {
    try {
      if (!settings.readAloud || !text || typeof W.speechSynthesis === 'undefined') return false;
      const synth = W.speechSynthesis;
      const vs = (synth.getVoices() || []).filter(v => v.localService && /^zh/i.test(v.lang));
      if (!vs.length) return false;
      const u = new W.SpeechSynthesisUtterance(String(text).replace(/<[^>]+>/g, ''));
      u.voice = vs[0]; u.lang = vs[0].lang; u.rate = 1;
      try { if (SG.Sfx && SG.Sfx.duckForVoice) SG.Sfx.duckForVoice(Math.min(20, String(text).length / 4.5)); } catch (e) { /* 忽略 */ }
      synth.cancel(); synth.speak(u);
      return true;
    } catch (e) { return false; }
  }

  // ---------------------------------------------------------------- export --
  const Voice = {
    init, say, cry, crowd, readAloud, profile, linguaOf, linguaRaw, usableLingua, pickLine, preload, prime, warm, settings, log, hooks: Hooks, distinctRate,
    loadPack, decodeClip, onClashContact, codec: null, clashCtx: null, warmBattle, warmDuel, warmCrowd, warmCries,
    get busy() { const t = now(); return active.some(a => a.end > t); },
    get active() { const t = now(); return active.filter(a => a.end > t).map(a => ({ cue: a.cue, pri: a.pri, side: a.side, scene: a.scene, left: +(a.end - t).toFixed(2) })); },
    _mp3Trim: mp3Trim, _trimMp3: trimMp3,
    _stats() { return { decoded: decoded.size, cacheBytes, packs: Object.keys(packs), useMp3, cries: cries.size, cryBytes, cryRenders, warmJobs, warmQueued: warmQ.length, cryKeys: Array.from(cries.keys()) }; },
    _forceMp3(on) { useMp3 = !!on; Voice.codec = on ? 'mp3' : 'opus'; for (const k of Object.keys(packs)) if ((packs[k].meta.codec === 'mp3') !== useMp3) delete packs[k]; for (const k of Object.keys(loading)) delete loading[k]; decoded.clear(); decoding.clear(); cacheBytes = 0; },
    _reset() { active.splice(0); lastCue.clear(); lastPri1 = -1e9; lastShell = -1e9; log.splice(0); recent.splice(0); },
    _clearCries() { cries.clear(); cryBytes = 0; cryRenders = 0; warmJobs = 0; warmQ.splice(0); },
    _fnv: fnv,
    _packsFor: packsFor,
    _subtitle(x, line, dur, opts) { const prof = x === 'herald' || x === 'merchant' ? profile(x) : profile(genOf(x)); return subtitle(prof, line, dur || 1, opts || {}); },
  };
  SG.Voice = Voice;
})();

;
/* ==== js/voice-cry.js ==== */
'use strict';
/* ==========================================================================
   程序化的喊叫 · SG.VoiceCry（AUDIO-V4 §B5；移植自 design-v4/audio/tts-lab/formant-bark.js）
   声门脉冲（Rosenberg）+ 送气噪声 → 4 个级联 Klatt 共振器在元音目标之间滑动（约 25 ms 平滑），辅音用带通噪声与爆破，
   喊叫型音高轮廓（起 → 峰 → 落）、抖动与老年颤音、tanh 饱和。纯计算、确定（装饰性种子，不取 SG.Random），Node 可测。
   像人声而不是词：用力声（单挑的轻 / 重击、蓄力、受击、倒地）、军队的群呼、C 级语言里没有可考的词的地方、语音包尚未载入时的即时替代。

   SG.VoiceCry.render(kind, voice, seed) → Float32Array（SR = 22050 Hz，单声道）
       kind：light heavy charge hurt knockout shout roar cheer hm sigh no grumble laugh breath
       voice：{ sex: 'm'|'f', pitchK: 0.86–1.12, age, rough: 0–1, shout: 0–1 覆盖, martial: bool }
   SG.VoiceCry.crowd(kind, n, seed) → { L, R }（Float32Array 立体声；kind：charge cheer dismay；6–10 声，失谐 ±8 %，错开 0–120 ms）
   SG.VoiceCry.crowdJob(kind, n, seed) → { steps, step() → 还有下一步, done, result() }   同一群呼分成 n + 1 步（空闲时段预先渲染用）
   SG.VoiceCry.KINDS, SG.VoiceCry.SR, SG.VoiceCry.voiceOf(profile)（SG.Voice.profile 的记录 → voice 参数）
   ========================================================================== */
(function () {
  const SG = (typeof window !== 'undefined' ? window : globalThis).SG = (typeof window !== 'undefined' ? window : globalThis).SG || {};
  const SR = 22050, TAU = 2 * Math.PI;
  // 元音共振峰 F1..F4（Hz，成年男性）；浊辅音（鼻音 / 边音 / 近音）的近似
  const V = {
    a: [730, 1090, 2440, 3400], e: [530, 1840, 2480, 3500], i: [270, 2290, 3010, 3700],
    o: [570, 840, 2410, 3400], u: [300, 870, 2240, 3400], 'ə': [500, 1500, 2500, 3500], 'ɯ': [340, 1250, 2400, 3400],
    m: [250, 1100, 2200, 3300], n: [250, 1700, 2600, 3500], 'ŋ': [250, 2000, 2700, 3500], l: [360, 1300, 2700, 3500], r: [420, 1300, 1600, 3300], w: [300, 610, 2200, 3300], j: [260, 2200, 3000, 3700],
  };
  const BW = [80, 90, 120, 180];
  // 清辅音：噪声带通中心、带宽、是否爆破
  const C = { s: [6000, 3000, 0], 'ʃ': [3000, 2000, 0], h: [1500, 3000, 0], f: [7000, 4000, 0], x: [1800, 1500, 0],
    p: [900, 1200, 1], t: [3500, 2500, 1], k: [1800, 1500, 1], 'ʈʂ': [2600, 1800, 1], ts: [5500, 3000, 1], b: [700, 1000, 1], d: [3000, 2500, 1], g: [1500, 1500, 1], 'ʔ': [800, 600, 1] };
  // §B5 表：音段（元音 / 辅音，秒）与喊叫量；rise / fall = 音高整体上扬 / 下落
  const KINDS = {
    light:    { segs: [['h', 0.04], ['a', 0.14]], shout: 0.45 },
    heavy:    { segs: [['h', 0.05], ['ə', 0.08], ['a', 0.30]], shout: 0.8 },
    charge:   { segs: [['h', 0.30], ['a', 0.20]], shout: 0.55, rise: true },
    hurt:     { segs: [['ʔ', 0.03], ['ə', 0.12]], shout: 0.35, fall: true },
    knockout: { segs: [['a', 0.6], ['ə', 0.4]], shout: 0.6, fall: true, fade: true },
    shout:    { segs: [['h', 0.03], ['a', 0.45]], shout: 1 },
    roar:     { segs: [['o', 0.15], ['a', 0.4]], shout: 1, rough: 0.55 },
    cheer:    { segs: [['h', 0.04], ['e', 0.1], ['i', 0.25]], shout: 0.7 },
    hm:       { segs: [['h', 0.06], ['ə', 0.08], ['m', 0.25]], shout: 0 },
    sigh:     { segs: [['h', 0.22], ['a', 0.16]], shout: 0, fall: true, breathy: 0.6 },
    no:       { segs: [['n', 0.06], ['o', 0.25]], shout: 0.3, fall: true },
    grumble:  { segs: [['h', 0.05], ['ə', 0.1], ['m', 0.3]], shout: 0.05, rough: 0.45, low: 0.85 },
    laugh:    { segs: [['h', 0.05], ['a', 0.1], ['h', 0.05], ['a', 0.1], ['h', 0.05], ['a', 0.14]], shout: 0.3, fall: true },
    breath:   { segs: [['h', 0.3]], shout: 0, breathy: 1 },
  };
  function rng(seed) { let a = seed | 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function reso() { return { a: 0, b: 0, c: 0, y1: 0, y2: 0 }; }
  function setReso(r, f, bw) { const c = -Math.exp(-TAU * bw / SR), b = 2 * Math.exp(-Math.PI * bw / SR) * Math.cos(TAU * f / SR); r.c = c; r.b = b; r.a = 1 - b - c; }
  function runReso(r, x) { const y = r.a * x + r.b * r.y1 + r.c * r.y2; r.y2 = r.y1; r.y1 = y; return y; }

  // segs：[[音, 秒], …]；voice：见文件头
  function bark(segs, voice, seed, opt) {
    voice = voice || {}; opt = opt || {};
    // 每样本循环只读局部常量：KINDS 的各条记录形状不同（rise / fall / fade / rough …），在循环里读 opt.x 会退化成多态查找
    // （实测同一进程渲染全部 14 种时单条喊叫慢 5–20 倍）；表达式的运算次序不变，输出与之前逐位相同
    const female = voice.sex === 'f';
    const fs = female ? 1.17 : 1, age = voice.age || 35;
    const old = age > 55;
    const pk = voice.pitchK || 1;
    const f0 = (female ? 210 : 120) * pk * (old ? 0.92 : 1) * (opt.low || 1);
    const shout = voice.shout !== undefined ? voice.shout : (opt.shout || 0);
    const rough = Math.min(1, (voice.rough !== undefined ? voice.rough : (old ? 0.35 : 0.1)) + (opt.rough || 0) + (voice.martial ? 0.1 : 0));
    const breathy = opt.breathy || 0;
    const rise = !!opt.rise, fall = !!opt.fall, fadeLast = !!opt.fade;
    const tremK = old ? 2 : 0.5;
    const R = rng(seed || 1);
    const total = segs.reduce((s, x) => s + x[1], 0), n = Math.ceil((total + 0.12) * SR);
    const out = new Float32Array(n);
    const rs = [reso(), reso(), reso(), reso()], nz = reso();
    let phase = 0, i = 0;
    const cur = V['ə'].map(f => f * fs);
    const op = 0.6 - shout * 0.15;
    for (let si = 0; si < segs.length; si++) {
      const p = segs[si][0], len = Math.round(segs[si][1] * SR);
      const tgt = (V[p] || cur).map((f, k) => (V[p] ? f * fs : f) * (k < 2 ? 1 + shout * 0.12 : 1));
      const cons = C[p];
      const isCons = !!cons, plosive = !!(cons && cons[2]), isH = p === 'h';
      const fadeSeg = fadeLast && si === segs.length - 1;
      if (cons) setReso(nz, cons[0], cons[1]);          // once per segment (exp / cos per sample was the hot spot)
      for (let j = 0; j < len && i < n; j++, i++) {
        const u = (i / SR) / total;
        let contour = 1 + shout * 0.35 * Math.sin(Math.PI * Math.min(1, u * 1.4)) - 0.18 * Math.max(0, u - 0.7);
        if (rise) contour *= 0.85 + 0.35 * u;
        if (fall) contour *= 1.08 - 0.3 * u;
        const jit = 1 + (R() - 0.5) * 0.02 * (1 + rough * 3) + 0.012 * Math.sin(TAU * 5.5 * i / SR) * tremK;
        const f = f0 * (1 + shout * 0.5) * contour * jit;
        for (let k = 0; k < 4; k++) cur[k] += (tgt[k] - cur[k]) * 0.004;
        if ((i & 31) === 0) for (let k = 0; k < 4; k++) setReso(rs[k], cur[k], BW[k] * (1 + shout * 0.5));
        phase += f / SR; if (phase >= 1) phase -= 1;
        let g = phase < op ? 0.5 * (1 - Math.cos(Math.PI * phase / op)) : Math.max(0, Math.cos(Math.PI * (phase - op) / (2 * (1 - op))));
        g -= 0.5;
        let voiced = isCons ? 0 : 1 - breathy * 0.85;
        if (plosive && j < len * 0.35) voiced = 0;
        const asp = (R() * 2 - 1) * (0.06 + rough * 0.2 + shout * 0.1 + breathy * 0.5);
        let x = g * voiced + asp * (voiced ? 0.5 : (isH ? 0.9 : 0));
        for (let k = 0; k < 4; k++) x = runReso(rs[k], x);
        let y = x * 0.06;
        if (isCons) {
          const burst = plosive && j < SR * 0.01 ? 3 : 1;
          y += runReso(nz, (R() * 2 - 1)) * (isH ? 0.12 : 0.25) * burst * Math.min(1, j / (SR * 0.004));
        }
        let e = Math.min(1, j / (SR * 0.01), (len - j) / (SR * 0.012) + 0.3);
        if (fadeSeg) e *= 1 - j / len;
        out[i] = y * e;
      }
    }
    let peak = 0; for (let k = 0; k < n; k++) peak = Math.max(peak, Math.abs(out[k]));
    if (peak > 0) for (let k = 0; k < n; k++) out[k] = Math.tanh(out[k] / peak * (1.2 + shout)) * 0.85;
    // 末尾 10 ms 淡出，避免喀哒声
    const tail = Math.round(0.01 * SR);
    for (let k = 0; k < tail && k < n; k++) out[n - 1 - k] *= k / tail;
    return out;
  }
  function render(kind, voice, seed) {
    const K = KINDS[kind] || KINDS.shout;
    return bark(K.segs, voice, seed, K);
  }
  // 群呼：n 个声音（6–10），失谐 ±8 %，错开 0–120 ms，左右分开
  const CROWD = { charge: [['u', 0.15], ['o', 0.5]], cheer: [['h', 0.03], ['e', 0.12], ['i', 0.35]], dismay: [['o', 0.2], ['ə', 0.35]] };
  // 分步渲染（§B11：在战斗 / 单挑开始前的空闲时段里做，每步一个声音，最后一步混成立体声）；随机数的取用次序与一次做完相同，结果逐位相同
  function crowdJob(kind, n, seed) {
    n = Math.max(6, Math.min(10, n | 0 || 8));
    const segs = CROWD[kind] || CROWD.charge;
    const R = rng((seed | 0) ^ 0x51ed);
    const parts = [];
    let len = 0, k = 0, out = null;
    const job = {
      steps: n + 1,
      get done() { return !!out; },
      step() {
        if (out) return false;
        if (k < n) {
          const voice = { sex: R() < 0.12 ? 'f' : 'm', pitchK: 0.92 + R() * 0.16, age: 20 + R() * 40, shout: kind === 'dismay' ? 0.3 : 0.85 + R() * 0.15 };
          const d = bark(segs.map(s => [s[0], s[1] * (0.85 + R() * 0.3)]), voice, (seed | 0) + k * 7919, { fall: kind === 'dismay' });
          const off = Math.round(R() * 0.12 * SR), pan = (k / Math.max(1, n - 1)) * 1.2 - 0.6;
          parts.push({ d, off, pan });
          len = Math.max(len, off + d.length);
          k++;
          return true;
        }
        const L = new Float32Array(len), Rr = new Float32Array(len);
        const g = 1 / Math.sqrt(n);
        for (const p of parts) {
          const gl = Math.cos((p.pan + 1) * Math.PI / 4) * g, gr = Math.sin((p.pan + 1) * Math.PI / 4) * g;
          for (let i = 0; i < p.d.length; i++) { L[p.off + i] += p.d[i] * gl; Rr[p.off + i] += p.d[i] * gr; }
        }
        out = { L, R: Rr };
        parts.length = 0;
        return false;
      },
      result() { while (!out) job.step(); return out; },
    };
    return job;
  }
  function crowd(kind, n, seed) { return crowdJob(kind, n, seed).result(); }
  // SG.Voice.profile 的记录 → bark 的 voice 参数
  function voiceOf(p) {
    p = p || {};
    return { sex: p.sex || 'm', pitchK: p.pitchK || 1, age: p.age || 35, martial: p.temper === 'martial', rough: p.band === 'old' || p.band === 'elder' ? 0.35 : undefined };
  }
  SG.VoiceCry = { SR, KINDS, render, crowd, crowdJob, bark, voiceOf };
})();

;
/* ==== design-v4/battle4/skin/flags.js ==== */
/* the flags of the open field, made by tools/flags.py: nobody, own, enemy */
window.RT_FLAGS = "data:image/webp;base64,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";
