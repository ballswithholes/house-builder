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
      const w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]), o = this.w(a), u0 = (o[0] * 1.31 + o[2] * 1.77) % 1;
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
      const e = o.e === undefined ? 0.03 : o.e, kind = o.kind || 'gable', lay = o.lay === undefined ? M.tile : o.lay, T = o.T || 0.105, lift = o.lift === undefined ? 0.016 : o.lift, t0 = o.t || WHITE, sag = o.sag === undefined ? 0.42 : o.sag, th = o.th || (lay === M.thatch ? 0.016 : 0.009);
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
      const rt = o.rt || (lay === M.thatch ? [0.78, 0.70, 0.60] : [0.72, 0.72, 0.74]), rl = X(1), rh = o.rh || (lay === M.thatch ? 0.010 : 0.013);
      this.beam([-rl, Y(1), 0], [rl, Y(1), 0], rh, lay, rt);
      if (lay !== M.thatch && o.horn !== 0) {
        for (const k of [1, -1]) { const q = o.horn || 1; this.beam([rl * k, Y(1) + rh * 0.5, 0], [(rl + 0.006 * q) * k, Y(1) + rh * (1 + 1.3 * q), 0], rh * 1.05, lay, rt); this.beam([(rl + 0.006 * q) * k, Y(1) + rh * (1 + 1.3 * q), 0], [(rl - 0.008 * q) * k, Y(1) + rh * (1.2 + 2.2 * q), 0], rh * 0.7, lay, rt); }
        for (const a of [1, -1]) for (const b of [1, -1]) { let p = null; const n = 5; for (let i = 0; i <= n; i++) { const t = i / n * (kind === 'xie' ? tb : 1), q = kind === 'gable' ? [X(t) * a, Y(t) + 0.004, Z(t) * b] : [F(a, t, 1)[0], F(1, t, 1)[1] + 0.003 + (i ? 0 : 0.006), Z(t) * b]; if (p) this.beam(p, q, rh * 0.62, lay, rt); p = q; } if (kind === 'xie') this.beam([wg * a, Y(tb) + 0.004, Z(tb) * b], [wg * a, Y(1) + 0.004, 0], rh * 0.62, lay, rt); }
      }
      return this;
    }
    /** 一段脊（截面是帐篷形）。 */
    beam(a, b, r, lay, t) {
      const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, nx = -dz / l * r, nz = dx / l * r, q = (p, k, h) => [p[0] + nx * k, p[1] + h, p[2] + nz * k], L = Math.hypot(l, b[1] - a[1]) / 0.11, h = r * 1.5;
      this.quad(q(a, 1, -r * 0.5), q(b, 1, -r * 0.5), q(b, 0.45, h), q(a, 0.45, h), lay, [0, 0.62, L, 0.46], t, 0.95); this.quad(q(b, -1, -r * 0.5), q(a, -1, -r * 0.5), q(a, -0.45, h), q(b, -0.45, h), lay, [0, 0.62, L, 0.46], t, 0.95); this.quad(q(a, 0.45, h), q(b, 0.45, h), q(b, -0.45, h), q(a, -0.45, h), lay, [0, 0.50, L, 0.44], t, 1);
      return this.quad(q(b, 1, -r * 0.5), q(b, -1, -r * 0.5), q(b, -0.45, h), q(b, 0.45, h), lay, [0, 0.62, 0.15, 0.46], t, 0.85).quad(q(a, -1, -r * 0.5), q(a, 1, -r * 0.5), q(a, 0.45, h), q(a, -0.45, h), lay, [0, 0.62, 0.15, 0.46], t, 0.85);
    }
    /** n 边的墙。a0 = 转多少（0 = 有一面正对前方） */
    poly(n, r0, r1, y0, y1, lay, o) {
      o = o || {}; const p = (i, r) => { const a = (i - 0.5) / n * 2 * PI + (o.a0 || 0); return [Math.sin(a) * r, Math.cos(a) * r]; }, k = 1 / Math.cos(PI / n), s = o.s;
      for (let i = 0; i < n; i++) { const a = p(i, r0 * k), b = p(i + 1, r0 * k), c = p(i + 1, r1 * k), d = p(i, r1 * k), w = 2 * r0 * k * Math.sin(PI / n), L = Array.isArray(lay) ? lay[i % lay.length] : lay; this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [c[0], y1, c[1]], [d[0], y1, d[1]], L, s ? [i * w / s, (y1 - y0) / s, (i + 1) * w / s, 0] : [0, 1, 1, 0], o.t, o.ao || [0.75, 0.95], o.fl); }
      if (o.top !== undefined) for (let i = 0; i < n; i++) { const a = p(i, r1 * k), b = p(i + 1, r1 * k); this.quad([a[0], y1, a[1]], [b[0], y1, b[1]], [0, y1, 0], [0, y1, 0], o.top, [a[0] / 0.14, a[1] / 0.14, b[0] / 0.14, b[1] / 0.14, 0, 0, 0, 0], o.tt || o.t, 1); }
      return this;
    }
    /** n 边攒尖顶；r1 > 0 时只做一圈披檐。 */
    polyRoof(n, R, y, h, o) {
      o = o || {}; const r1 = o.r1 || 0, lay = o.lay === undefined ? M.tile : o.lay, T = o.T || 0.085, lift = o.lift === undefined ? 0.016 : o.lift, sag = 0.45, k = 1 / Math.cos(PI / n), th = lay === M.thatch ? 0.014 : 0.008, t0 = o.t || WHITE, a0 = o.a0 || 0;
      const rad = t => (R + (r1 - R) * t) * k, Y = t => y + h * (t * (1 - sag) + sag * t * t), len = Math.hypot(R - r1, h), rows = this.rows(len, T), cor = (i, r) => { const a = (i - 0.5) / n * 2 * PI + a0; return [Math.sin(a) * r, Math.cos(a) * r]; }, nS = n > 8 ? 1 : n > 5 ? 3 : 6;
      const pt = (i, s, t) => { const r = rad(t), a = cor(i, r), b = cor(i + 1, r), l = lift * Math.pow(Math.abs(2 * s - 1), 4) * (1 - t) * (1 - t), g = 1 + (n > 8 ? 0 : 0.10 * Math.pow(Math.abs(2 * s - 1), 4) * (1 - t)); return [(a[0] + (b[0] - a[0]) * s) * g, Y(t) + l, (a[1] + (b[1] - a[1]) * s) * g]; }, W = t => 2 * rad(t) * Math.sin(PI / n);
      const rt = o.rt || (lay === M.thatch ? [0.78, 0.70, 0.60] : [0.72, 0.72, 0.74]);
      for (let i = 0; i < n; i++) {
        for (const [a, b, va, vb] of rows) for (let j = 0; j < nS; j++) { const s0 = j / nS, s1 = (j + 1) / nS, u = (s, t) => (s - 0.5) * W(t) / T + (n > 8 ? i * 0.7 : 0); this.quad(pt(i, s0, a), pt(i, s1, a), pt(i, s1, b), pt(i, s0, b), lay, [u(s0, a), va, u(s1, a), va, u(s1, b), vb, u(s0, b), vb], t0, 0.84 + 0.16 * Math.min(1, b * 2)); }
        for (let j = 0; j < nS; j++) { const a = pt(i, j / nS, 0), b = pt(i, (j + 1) / nS, 0), dn = p => [p[0], p[1] - th, p[2]], inn = p => [p[0] * 0.62, y - th, p[2] * 0.62]; this.quad(dn(a), dn(b), b, a, lay, [j, 1, j + W(0) / T / nS, 0.86], mul(t0, 0.72), 0.75); this.quad(inn(a), inn(b), dn(b), dn(a), M.plank, [0.1, 0.5, 0.4, 0.3], [0.62, 0.52, 0.46], 0.42); }
        if (n <= 8 && lay !== M.thatch) { let p = null; for (let j = 0; j <= 4; j++) { const q = pt(i, 0, j / 4); q[1] += 0.003 + (j ? 0 : 0.005); if (p) this.beam(p, q, 0.0062, lay, rt); p = q; } }
      }
      if (!r1) this.at(0, Y(1) - 0.004, 0, 0, g => g.poly(6, 0.010, 0.002, 0, o.tip || 0.030, lay, { t: o.tt || rt, s: 0.1 }));
      return this;
    }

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
      if (o.two) { const q = o.two === true ? 0.72 : o.two, W = w * q, D = d * q, sk = (R.e + (w - W) / 2) * 0.55, y2 = p + h + sk * 0.82; this.skirt(w, d, W, D, p + h, sk, R); wall(W, D, y2 - 0.01, y2 + h * 0.62); this.roof(W, D, y2 + h * 0.62, o.rh || (D / 2 + R.e) * 0.95, Object.assign({}, R, { e: R.e * 0.95 })); if (o.three) this.at(0, y2 + h * 0.62 + (D / 2 + R.e) * 0.55, 0, 0, g => g.hall(W * 0.55, D * 0.62, h * 0.6, Object.assign({}, o, { plat: 0, two: 0, three: 0, cols: 0, rh: 0 }))); }
      else this.roof(w, d, p + h, o.rh || (b + R.e) * 0.82, R);
      return this;
    }
    /** 一圈披檐：从 w×d 的墙外檐，收到上层 W×D 的墙根。 */
    skirt(w, d, W, D, y, h, R) {
      const e = R.e, T = R.T || 0.105, lay = R.lay, A = [w / 2 + e, d / 2 + e], B = [W / 2, D / 2], len = Math.hypot(A[1] - B[1], h), rows = this.rows(len, T), n = 10, t0 = R.t || WHITE, rt = R.rt || [0.72, 0.72, 0.74];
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
      o = o || {}; const s = o.s || (lay === M.rubble ? 0.15 : 0.12), m = o.merlon, gy = o.gy || (() => 0); let u = 0;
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
      o = o || {}; const s = o.s || (lay === M.rubble ? 0.15 : 0.12), b = d / 2, n = 10, k = o.batter || 0.012, X = []; X.push(-w / 2, -w / 4 - gw / 4); for (let i = 0; i <= n; i++) X.push(-gw / 2 + gw * i / n); X.push(w / 4 + gw / 4, w / 2);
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
          const p = [a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n], q = [a[0] + (b[0] - a[0]) * (j + 1) / n, a[1] + (b[1] - a[1]) * (j + 1) / n], y0 = gy(...p), y1 = gy(...q), P = (r, k, y) => [r[0] + nx * k, y, r[1] + nz * k], uv = o.s ? [u / o.s, h / o.s, (u + l / n) / o.s, 0] : [0, 1, 1, 0.01]; u += l / n;
          if (o.card !== undefined) { this.quad(P(p, 0, y0 - 0.004), P(q, 0, y1 - 0.004), P(q, 0, y1 + h), P(p, 0, y0 + h), 16 + o.card, o.uv || [0.055, 0.83, 0.945, 0.28], o.t, [0.85, 1], F_FLAT); continue; }
          this.quad(P(p, w, y0 - 0.02), P(q, w, y1 - 0.02), P(q, w, y1 + h), P(p, w, y0 + h), lay, uv, o.t, [0.66, 1]); this.quad(P(q, -w, y1 - 0.02), P(p, -w, y0 - 0.02), P(p, -w, y0 + h), P(q, -w, y1 + h), lay, uv, o.t, [0.6, 0.95]);
          if (o.cope !== undefined) { const c = w + 0.010; this.quad(P(p, c, y0 + h - 0.004), P(q, c, y1 + h - 0.004), P(q, 0, y1 + h + 0.014), P(p, 0, y0 + h + 0.014), o.cope, [0, 1, l / n / 0.10, 0.80], o.ct, 1); this.quad(P(q, -c, y1 + h - 0.004), P(p, -c, y0 + h - 0.004), P(p, 0, y0 + h + 0.014), P(q, 0, y1 + h + 0.014), o.cope, [0, 1, l / n / 0.10, 0.80], o.ct, 1); } else this.quad(P(p, w, y0 + h), P(q, w, y1 + h), P(q, -w, y1 + h), P(p, -w, y0 + h), lay, [0, 0.12, 1, 0.06], o.t, 0.9);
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
