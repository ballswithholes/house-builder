'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 码头与海港的模型
     临河的城有码头，临海的城有港。六种样式 = 河 / 海 × 东（木栈桥、乌篷、帆船）/ 西（石岸、方帆、灯塔）/ 南（石阶河坛、三角帆、椰棚）。
     本地坐标：1 = 地图一个单位；+Z 朝岸（城），−Z 朝水；y = 0 是水面；水下的部分由水面盖住。
     SG.Ports.model(kind) → { pos, nor, col } 平面着色的三角形（paint-map.js 用；画面取自 art/map/ports*.js）
     SG.Ports.KINDS       SG.Ports.kindOf(文化, 'sea' | 'river') → 0…5       SG.Ports.of(city) → { x, y, dir, sea, kind } | null
   ========================================================================== */
(function () {
  const SG = window.SG;
  if (!SG || SG.Ports) return;
  const PI = Math.PI, hex = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  const mul = (c, k) => c.map(v => Math.min(1, v * k)), lerp = (a, b, t) => a + (b - a) * t;
  const W = hex('#8A6240'), W2 = hex('#6B4A30'), DECK = hex('#BC9262'), DK2 = hex('#A67E52'), ST = hex('#D6C8A8'), ST2 = hex('#B9A98A'), SLATE = hex('#5C7A88'), RED = hex('#B85C40'), THATCH = hex('#C2A268'), PLASTER = hex('#EFE4CC'),
    SAIL = hex('#EFE0BC'), SAILR = hex('#C96A44'), GOLD = hex('#E2B24A'), LANT = hex('#E8553A'), GREEN = hex('#5F8F4C'), SACK = hex('#D9C08E'), CLAY = hex('#C4754C'), BLUE = hex('#4E86A0');

  function Mesh() {
    const pos = [], nor = [], col = [];
    let O = [0, 0, 0, 0, 1];                                   // 位移 x y z、转角、比例
    const T = p => { const c = Math.cos(O[3]), s = Math.sin(O[3]), x = p[0] * O[4], z = p[2] * O[4]; return [O[0] + x * c + z * s, O[1] + p[1] * O[4], O[2] - x * s + z * c]; };
    const M = {
      pos, nor, col,
      at(x, y, z, yaw, k, fn) { const o = O, q = T([x, y, z]); O = [q[0], q[1], q[2], o[3] + (yaw || 0), o[4] * (k || 1)]; fn(); O = o; },
      tri(a, b, c, k) {
        a = T(a); b = T(b); c = T(c);
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(n[0], n[1], n[2]);
        if (l < 1e-9) return;
        for (const p of [a, b, c]) { pos.push(p[0], p[1], p[2]); nor.push(n[0] / l, n[1] / l, n[2] / l); col.push(k[0], k[1], k[2]); }
      },
      quad(a, b, c, d, k) { M.tri(a, b, c, k); M.tri(a, c, d, k); },
      box(x, y, z, w, h, d, k, yaw) {
        M.at(x, y, z, yaw || 0, 1, () => {
          const a = w / 2, b = d / 2, s = mul(k, 0.86);
          M.quad([-a, h, b], [a, h, b], [a, h, -b], [-a, h, -b], mul(k, 1.06));
          M.quad([-a, 0, b], [a, 0, b], [a, h, b], [-a, h, b], k); M.quad([a, 0, -b], [-a, 0, -b], [-a, h, -b], [a, h, -b], s);
          M.quad([a, 0, b], [a, 0, -b], [a, h, -b], [a, h, b], s); M.quad([-a, 0, -b], [-a, 0, b], [-a, h, b], [-a, h, -b], k);
        });
      },
      beam(a, b, t, k) {
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]) || 1, u = Math.abs(d[1]) > 0.9 * l ? [1, 0, 0] : [0, 1, 0];
        let p = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]]; const q0 = Math.hypot(p[0], p[1], p[2]); p = p.map(v => v / q0 * t / 2);
        let q = [d[1] * p[2] - d[2] * p[1], d[2] * p[0] - d[0] * p[2], d[0] * p[1] - d[1] * p[0]]; const q1 = Math.hypot(q[0], q[1], q[2]); q = q.map(v => v / q1 * t / 2);
        const r = (o, i) => { const s = [[1, 1], [-1, 1], [-1, -1], [1, -1]][i & 3]; return [o[0] + p[0] * s[0] + q[0] * s[1], o[1] + p[1] * s[0] + q[1] * s[1], o[2] + p[2] * s[0] + q[2] * s[1]]; };
        for (let i = 0; i < 4; i++) M.quad(r(a, i + 1), r(a, i), r(b, i), r(b, i + 1), mul(k, 0.88 + 0.08 * (i & 1)));
        M.quad(r(b, 0), r(b, 1), r(b, 2), r(b, 3), k);
      },
      cyl(x, y, z, r0, r1, h, n, k, cap) {
        for (let i = 0; i < n; i++) { const a = i / n * 2 * PI, b = (i + 1) / n * 2 * PI, p = (r, t, yy) => [x + Math.cos(t) * r, yy, z + Math.sin(t) * r]; M.quad(p(r0, b, y), p(r0, a, y), p(r1, a, y + h), p(r1, b, y + h), k); if (cap !== false && r1 > 0.001) M.tri([x, y + h, z], p(r1, b, y + h), p(r1, a, y + h), mul(k, 1.08)); }
      },
      // 人字屋顶（脊沿 X）：瓦垄一道深一道浅，檐口挑出、檐角微翘
      gable(x, y, z, w, d, h, k, o) {
        o = o || {}; const e = o.eave || 0.05, a = w / 2 + e, b = d / 2 + e, n = o.n || 7, lift = o.lift || 0;
        for (const s of [1, -1]) for (let i = 0; i < n; i++) {
          const u0 = lerp(-a, a, i / n), u1 = lerp(-a, a, (i + 1) / n), l0 = lift * Math.pow(Math.abs(u0 / a), 3), l1 = lift * Math.pow(Math.abs(u1 / a), 3), c = mul(k, i & 1 ? 0.9 : 1.05), m = b * 0.5, hm = h * 0.40;
          const A = [x + u0, y + l0, z + s * b], B = [x + u1, y + l1, z + s * b], C = [x + u1, y + hm + l1 * 0.4, z + s * m], D = [x + u0, y + hm + l0 * 0.4, z + s * m], E = [x + u1, y + h, z], F = [x + u0, y + h, z];
          if (s > 0) { M.quad(A, B, C, D, c); M.quad(D, C, E, F, mul(c, 1.06)); } else { M.quad(B, A, D, C, c); M.quad(C, D, F, E, mul(c, 1.06)); }
        }
        M.box(x, y + h - 0.01, z, w + e, 0.03, 0.035, mul(k, 0.7));
        for (const s of [1, -1]) M.tri([x + s * (w / 2), y, z + s * d / 2], [x + s * (w / 2), y, z - s * d / 2], [x + s * (w / 2), y + h * 0.9, z], o.wall || PLASTER);
      },
      pyr(x, y, z, r, h, n, k, off) { for (let i = 0; i < n; i++) { const a = (i + (off || 0)) / n * 2 * PI, b = (i + 1 + (off || 0)) / n * 2 * PI; M.tri([x + Math.cos(b) * r, y, z + Math.sin(b) * r], [x + Math.cos(a) * r, y, z + Math.sin(a) * r], [x, y + h, z], mul(k, i & 1 ? 0.92 : 1.05)); } },
    };
    return M;
  }

  // ------------------------------------------------------------ 船：船头朝 −X … 沿 X 放样 --
  function hull(M, L, B, H, k, o) {
    o = o || {}; const n = 9, S = [], bow = o.bow === undefined ? 0.7 : o.bow, st = o.stern === undefined ? 0.7 : o.stern, full = o.full || 0.6;
    for (let i = 0; i <= n; i++) {
      const t = i / n, q = 2 * t - 1, w = B / 2 * Math.max(0.05, Math.pow(Math.max(0, 1 - Math.pow(Math.abs(q), 2.6)), full)) * (q > 0 && o.square ? 1 + 0.4 * q : 1), y = H * (1 + (q < 0 ? bow : st) * Math.pow(Math.abs(q), 2.2)), x = q * L / 2;
      S.push([[x, y, w], [x, y * 0.42, w * 0.92], [x * 0.94, -0.06, w * 0.5]]);
    }
    const f = p => [p[0], p[1], -p[2]];
    for (let i = 0; i < n; i++) { const a = S[i], b = S[i + 1];
      M.quad(a[1], b[1], b[0], a[0], k); M.quad(a[2], b[2], b[1], a[1], mul(k, 0.8)); M.quad(f(b[1]), f(a[1]), f(a[0]), f(b[0]), mul(k, 0.9)); M.quad(f(b[2]), f(a[2]), f(a[1]), f(b[1]), mul(k, 0.75));
      const d = 0.72, g = (p, s) => [p[0][0], p[0][1] * d, p[0][2] * s * 0.94]; M.quad(g(a, 1), g(b, 1), g(b, -1), g(a, -1), i & 1 ? DECK : DK2);
      M.beam([a[0][0], a[0][1], a[0][2]], [b[0][0], b[0][1], b[0][2]], 0.022, mul(k, 1.25)); M.beam([a[0][0], a[0][1], -a[0][2]], [b[0][0], b[0][1], -b[0][2]], 0.022, mul(k, 1.25)); }
    const e = S[n]; M.quad(e[1], f(e[1]), f(e[0]), e[0], mul(k, 0.95));
  }
  function sampan(M, x, z, yaw, L, cover) {
    M.at(x, 0, z, yaw, 1, () => { hull(M, L, L * 0.27, 0.055, W, { bow: 1.3, stern: 1.1 });
      if (cover) for (let i = 0; i < 6; i++) { const a = i / 6 * PI, b = (i + 1) / 6 * PI, r = L * 0.125, y = 0.05, p = (t, u) => [u, y + Math.sin(t) * r * 1.15, Math.cos(t) * r]; M.quad(p(a, L * 0.24), p(b, L * 0.24), p(b, -L * 0.14), p(a, -L * 0.14), mul(THATCH, 0.8 + 0.09 * i)); }
      M.beam([L * 0.3, 0.08, 0.02], [L * 0.62, 0.01, 0.12], 0.014, W2); });
  }
  // 帆：竹骨硬帆（一格一格）、方帆、三角帆；微微鼓起
  function battenSail(M, x, y, w, h, k, yaw) { M.at(x, y, 0, yaw, 1, () => { const n = 6; for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, c = mul(k, i & 1 ? 0.93 : 1.05), P = (v, u) => [u * w * (1 - 0.22 * v * v) - w * 0.36 + v * w * 0.12, v * h, 0.05 * Math.sin((u) * PI) * w]; for (const [u0, u1] of [[0, 0.5], [0.5, 1]]) { M.quad(P(a, u0), P(a, u1), P(b, u1), P(b, u0), c); M.quad(P(a, u1), P(a, u0), P(b, u0), P(b, u1), c); } M.beam(P(a, 0), P(a, 1), 0.014, W2); } M.beam([-w * 0.24, h, 0], [w * 0.54, h, 0], 0.016, W2); }); }
  function squareSail(M, x, y, w, h, k) { const n = 5; for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const P = (u, v) => [x - 0.16 * h * Math.sin(v * PI) * Math.sin(u * PI) - 0.012, y + v * h, (u - 0.5) * w], c = mul(i & 1 ? SAIL : k, 0.94 + j * 0.05), a = i / n, b = (i + 1) / n, c0 = j / 3, d = (j + 1) / 3; M.quad(P(a, c0), P(b, c0), P(b, d), P(a, d), c); M.quad(P(b, c0), P(a, c0), P(a, d), P(b, d), c); } M.beam([x, y + h, -w * 0.56], [x, y + h, w * 0.56], 0.022, W2); }
  function lateen(M, x, y, w, h, k) { const n = 5, A = [x - w * 0.62, y + h * 0.06, 0], B = [x + w * 0.42, y + h, 0], C = [x + w * 0.5, y + h * 0.06, 0]; for (let i = 0; i < n; i++) { const t = (a, b, u) => a.map((v, q) => lerp(v, b[q], u)), bul = (p, u) => [p[0], p[1], p[2] + 0.07 * w * Math.sin(u * PI)], a = i / n, b = (i + 1) / n, c = mul(k, i & 1 ? 0.95 : 1.05); const p0 = bul(t(A, C, a), a), p1 = bul(t(A, C, b), b), q0 = t(A, B, a), q1 = t(A, B, b); M.quad(p0, p1, q1, q0, c); M.quad(p1, p0, q0, q1, c); } M.beam(A, B, 0.02, W2); }
  function junk(M, x, z, yaw, L, k) {
    M.at(x, 0, z, yaw, 1, () => { hull(M, L, L * 0.28, 0.12, mul(W, 0.92), { bow: 0.9, stern: 1.5, full: 0.42, square: true });
      M.box(L * 0.31, 0.14, 0, L * 0.24, 0.10, L * 0.2, mul(W, 1.1)); M.gable(L * 0.31, 0.24, 0, L * 0.24, L * 0.2, 0.05, THATCH, { eave: 0.02, n: 4 });
      M.beam([-L * 0.02, 0.05, 0], [-L * 0.02, L * 0.92, 0], 0.028, W2); battenSail(M, -L * 0.02, 0.2, L * 0.44, L * 0.62, k, 0.42);
      M.beam([-L * 0.34, 0.05, 0], [-L * 0.37, L * 0.66, 0], 0.022, W2); battenSail(M, -L * 0.36, 0.2, L * 0.28, L * 0.42, k, 0.42);
      M.box(-L * 0.18, 0.09, 0.02, 0.08, 0.07, 0.08, SACK); M.box(L * 0.14, 0.09, -0.03, 0.09, 0.07, 0.07, DECK);
      M.beam([L * 0.46, 0.2, 0], [L * 0.46, 0.4, 0], 0.012, W2); M.quad([L * 0.46, 0.4, 0], [L * 0.6, 0.38, 0.03], [L * 0.6, 0.31, 0.03], [L * 0.46, 0.32, 0], LANT); M.quad([L * 0.6, 0.38, 0.03], [L * 0.46, 0.4, 0], [L * 0.46, 0.32, 0], [L * 0.6, 0.31, 0.03], LANT); });
  }
  function roundship(M, x, z, yaw, L) {
    M.at(x, 0, z, yaw, 1, () => { hull(M, L, L * 0.32, 0.12, mul(W, 1.05), { bow: 1.2, stern: 1.6, full: 0.5 });
      for (const s of [1, -1]) M.beam([-L * 0.3, 0.125, s * L * 0.15], [L * 0.3, 0.13, s * L * 0.15], 0.02, RED);
      M.box(L * 0.32, 0.13, 0, L * 0.14, 0.08, L * 0.16, PLASTER); M.gable(L * 0.32, 0.21, 0, L * 0.14, L * 0.16, 0.04, RED, { eave: 0.015, n: 4 });
      M.beam([L * 0.47, 0.26, 0], [L * 0.52, 0.42, 0], 0.03, GOLD); M.beam([L * 0.52, 0.42, 0], [L * 0.44, 0.46, 0], 0.024, GOLD);
      M.beam([-L * 0.04, 0.05, 0], [-L * 0.04, L * 0.86, 0], 0.03, W2); squareSail(M, -L * 0.05, 0.26, L * 0.62, L * 0.5, SAILR);
      M.beam([-L * 0.42, 0.16, 0], [-L * 0.66, 0.36, 0], 0.018, W2);
      for (let i = 0; i < 4; i++) M.cyl(L * (0.06 + 0.05 * i), 0.09, (i & 1 ? 1 : -1) * 0.04, 0.022, 0.012, 0.075, 6, CLAY); });
  }
  function galley(M, x, z, yaw, L) {
    M.at(x, 0, z, yaw, 1, () => { hull(M, L, L * 0.17, 0.09, mul(RED, 0.8), { bow: 0.8, stern: 2.4, full: 0.4 });
      M.beam([-L * 0.46, 0.03, 0], [-L * 0.6, 0.03, 0], 0.03, GOLD);
      for (let i = 0; i < 9; i++) for (const s of [1, -1]) M.beam([lerp(-L * 0.3, L * 0.26, i / 8), 0.10, s * L * 0.07], [lerp(-L * 0.3, L * 0.26, i / 8) + 0.04, 0.005, s * L * 0.19], 0.011, DECK);
      M.beam([0, 0.05, 0], [0, 0.44, 0], 0.02, W2); M.beam([0, 0.42, -0.17], [0, 0.42, 0.17], 0.035, SAIL); });
  }
  function dhow(M, x, z, yaw, L, k) {
    M.at(x, 0, z, yaw, 1, () => { hull(M, L, L * 0.25, 0.10, mul(W, 0.95), { bow: 1.9, stern: 1.2, full: 0.5 });
      for (const s of [1, -1]) M.beam([-L * 0.32, 0.11, s * L * 0.115], [L * 0.32, 0.12, s * L * 0.115], 0.018, BLUE);
      M.beam([-L * 0.08, 0.05, 0], [-L * 0.13, L * 0.62, 0], 0.024, W2); lateen(M, -L * 0.08, 0.16, L * 0.72, L * 0.74, k);
      M.beam([L * 0.27, 0.05, 0], [L * 0.25, L * 0.4, 0], 0.02, W2); lateen(M, L * 0.27, 0.15, L * 0.38, L * 0.42, k);
      M.box(L * 0.06, 0.08, 0.03, 0.09, 0.06, 0.08, SACK); });
  }
  // ------------------------------------------------------------ 岸上 --
  const goods = (M, x, z, s) => { const y = s.y || 0.1; M.box(x, y, z, 0.07, 0.07, 0.07, DECK, 0.3); M.box(x + 0.09, y, z + 0.02, 0.06, 0.055, 0.06, DK2, -0.2); M.box(x + 0.02, y + 0.07, z, 0.055, 0.05, 0.055, SACK, 0.7); M.cyl(x - 0.075, y, z + 0.03, 0.028, 0.028, 0.065, 7, W); M.cyl(x - 0.06, y, z - 0.045, 0.028, 0.028, 0.065, 7, mul(W, 1.15)); };
  const post = (M, x, z, y, h, k) => { M.beam([x, y, z], [x, y + h, z], 0.018, W2); M.box(x, y + h - 0.01, z, 0.045, 0.055, 0.045, k || LANT); M.pyr(x, y + h + 0.045, z, 0.04, 0.025, 4, W2, 0.5); };
  function pier(M, x, z0, z1, w, y, k, pile) { const n = Math.max(3, Math.round(Math.abs(z1 - z0) / 0.07)); for (let i = 0; i < n; i++) M.box(x, y - 0.025, lerp(z0, z1, (i + 0.5) / n), w, 0.025, Math.abs(z1 - z0) / n * 0.9, mul(k, i % 3 ? 1 : 0.88)); const m = Math.max(2, Math.round(Math.abs(z1 - z0) / 0.2)); for (let i = 0; i <= m; i++) for (const s of [1, -1]) M.cyl(x + s * w * 0.48, -0.12, lerp(z0, z1, i / m), 0.02, 0.018, 0.12 + y + 0.05, 6, pile || W2); }
  function crane(M, x, z, y, yaw) { M.at(x, y, z, yaw, 1, () => { M.beam([-0.05, 0, 0], [0, 0.34, 0], 0.024, W2); M.beam([0.05, 0, 0], [0, 0.34, 0], 0.024, W2); M.beam([0, 0.10, 0.1], [0, 0.42, -0.2], 0.026, W); M.beam([0, 0.42, -0.2], [0, 0.2, -0.2], 0.007, W2); M.box(0, 0.14, -0.2, 0.06, 0.055, 0.06, SACK); }); }
  function house(M, x, z, y, w, d, h, wall, roof, yaw, o) { M.at(x, y, z, yaw || 0, 1, () => { M.box(0, 0, 0, w, h, d, wall); for (const s of [1, -1]) { M.quad([-w * 0.13, 0, s * (d / 2 + 0.004)], [w * 0.13, 0, s * (d / 2 + 0.004)], [w * 0.13, h * 0.66, s * (d / 2 + 0.004)], [-w * 0.13, h * 0.66, s * (d / 2 + 0.004)], W2); for (const q of [-0.33, 0.33]) M.quad([w * q - 0.022, h * 0.38, s * (d / 2 + 0.004)], [w * q + 0.022, h * 0.38, s * (d / 2 + 0.004)], [w * q + 0.022, h * 0.66, s * (d / 2 + 0.004)], [w * q - 0.022, h * 0.66, s * (d / 2 + 0.004)], W2); } M.gable(0, h, 0, w, d, h * 0.62, roof, Object.assign({ wall }, o || {})); }); }
  function palm(M, x, z, y, h, lean) { let p = [x, y, z]; for (let i = 1; i <= 4; i++) { const t = i / 4, q = [x + lean * t * t, y + h * t, z]; M.beam(p, q, 0.03 - 0.012 * t, mul(W, 1.1)); p = q; } for (let i = 0; i < 9; i++) { const a = i / 9 * 2 * PI, c = Math.cos(a), s = Math.sin(a), r = 0.17, w = 0.035, m = [p[0] + c * r * 0.55, p[1] + 0.045, p[2] + s * r * 0.55], e = [p[0] + c * r, p[1] - 0.05, p[2] + s * r]; const g = mul(GREEN, 0.85 + 0.08 * (i % 4)); for (const o of [1, -1]) { M.tri(p, [m[0] - s * w * o, m[1] - 0.012, m[2] + c * w * o], m, g); M.tri(m, [m[0] - s * w * o, m[1] - 0.012, m[2] + c * w * o], e, g); M.tri(p, m, [m[0] - s * w * o, m[1] - 0.012, m[2] + c * w * o], g); M.tri(m, e, [m[0] - s * w * o, m[1] - 0.012, m[2] + c * w * o], g); } } }

  const BUILD = [
    // 0 江河·东：木栈桥、青瓦货栈、乌篷船
    M => {
      pier(M, 0, 0.30, -0.04, 1.5, 0.10, DECK); for (let i = 0; i < 6; i++) M.beam([-0.75 + i * 0.3, 0.1, 0.3], [-0.75 + i * 0.3, 0.21, 0.3], 0.016, W2); M.beam([-0.75, 0.2, 0.3], [-0.12, 0.2, 0.3], 0.014, W); M.beam([0.2, 0.2, 0.3], [0.75, 0.2, 0.3], 0.014, W);
      pier(M, -0.12, -0.02, -0.52, 0.16, 0.09, DK2); pier(M, 0.55, -0.02, -0.34, 0.13, 0.09, DK2);
      house(M, -0.5, 0.17, 0.1, 0.42, 0.24, 0.17, PLASTER, SLATE, 0, { lift: 0.04 }); house(M, 0.52, 0.19, 0.1, 0.26, 0.2, 0.13, mul(W, 1.2), SLATE, 0, { lift: 0.03, n: 5 });
      goods(M, 0.12, 0.17, {}); goods(M, -0.13, 0.05, {}); crane(M, 0.24, 0.02, 0.1, 0); post(M, -0.2, -0.48, 0.09, 0.2); post(M, 0.72, 0.03, 0.1, 0.22); post(M, -0.72, 0.03, 0.1, 0.22);
      sampan(M, -0.33, -0.28, PI / 2 + 0.08, 0.46, true); sampan(M, 0.12, -0.32, PI / 2 - 0.1, 0.42, false); sampan(M, 0.80, -0.16, PI / 2 + 0.3, 0.36, true);
    },
    // 1 江河·西：石砌河岸、红瓦仓、运货驳船
    M => {
      M.box(0, -0.15, 0.16, 1.5, 0.27, 0.34, ST); for (let i = 0; i < 10; i++) M.box(-0.675 + i * 0.15, 0.115, 0.012, 0.14, 0.018, 0.05, i & 1 ? ST2 : ST); for (let i = 0; i < 3; i++) M.box(0.1, -0.15, -0.04 - i * 0.05, 0.36, 0.22 - i * 0.055, 0.055, i & 1 ? ST2 : ST);
      M.box(-0.42, -0.15, -0.20, 0.2, 0.25, 0.42, ST2);
      house(M, -0.45, 0.19, 0.12, 0.5, 0.24, 0.17, PLASTER, RED, 0); for (let i = 0; i < 4; i++) M.cyl(0.28 + i * 0.13, 0.12, 0.10, 0.018, 0.016, 0.15, 7, ST); M.box(0.475, 0.12, 0.25, 0.48, 0.15, 0.06, PLASTER); M.gable(0.475, 0.27, 0.17, 0.48, 0.2, 0.08, RED, { eave: 0.03 });
      for (let i = 0; i < 5; i++) M.cyl(-0.10 + i * 0.05, 0.12, 0.2 + (i & 1) * 0.045, 0.022, 0.012, 0.08, 6, CLAY); goods(M, 0.08, 0.10, { y: 0.12 }); crane(M, -0.42, -0.16, 0.1, 0.6); for (const x of [-0.72, 0.36, 0.72]) M.cyl(x, 0.12, 0.03, 0.02, 0.026, 0.05, 7, ST2);
      M.at(0.42, 0, -0.24, 0.06, 1, () => { hull(M, 0.62, 0.2, 0.07, mul(W, 1.05), { bow: 0.6, stern: 0.8, full: 0.35 }); goods(M, -0.08, 0, { y: 0.06 }); for (let i = 0; i < 3; i++) M.cyl(0.1 + i * 0.05, 0.05, 0, 0.022, 0.012, 0.07, 6, CLAY); M.beam([-0.02, 0.05, 0], [-0.02, 0.5, 0], 0.02, W2); M.beam([-0.02, 0.44, -0.14], [-0.02, 0.44, 0.14], 0.032, SAIL); });
      sampan(M, -0.68, -0.24, PI / 2 - 0.12, 0.4, false); sampan(M, -0.18, -0.36, PI / 2 + 0.1, 0.34, false);
    },
    // 2 江河·南：入水的石阶、小亭、独木舟
    M => {
      for (let i = 0; i < 6; i++) M.box(0, -0.15, 0.27 - i * 0.075, 1.5 - (i > 3 ? 0.1 * (i - 3) : 0), 0.33 - i * 0.05, 0.08, i & 1 ? ST2 : mul(ST, 1.02)); M.box(0, -0.15, 0.36, 1.5, 0.35, 0.14, ST);
      for (const x of [-0.72, 0.72]) { M.box(x, -0.15, 0.06, 0.14, 0.35, 0.44, mul(ST, 0.95)); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) M.cyl(x + a * 0.045, 0.2, 0.02 + b * 0.045, 0.012, 0.012, 0.13, 6, RED); M.cyl(x, 0.33, 0.02, 0.085, 0.07, 0.02, 10, ST); for (let i = 0; i < 4; i++) M.cyl(x, 0.35 + i * 0.022, 0.02, 0.07 * Math.cos(i * 0.36), 0.07 * Math.cos((i + 1) * 0.36), 0.022, 10, PLASTER); M.beam([x, 0.43, 0.02], [x, 0.49, 0.02], 0.012, GOLD); }
      house(M, -0.32, 0.4, 0.2, 0.34, 0.16, 0.12, hex('#E0B27C'), THATCH, 0); palm(M, 0.36, 0.4, 0.18, 0.46, 0.09); palm(M, 0.52, 0.42, 0.18, 0.36, -0.05);
      goods(M, 0.05, 0.36, { y: 0.2 }); for (let i = 0; i < 5; i++) M.cyl(-0.3 + i * 0.16, 0.03, -0.055, 0.016, 0.022, 0.03, 6, [GOLD, LANT, SAIL][i % 3]);
      sampan(M, -0.42, -0.30, 0.12, 0.5, true); sampan(M, 0.25, -0.28, -0.1, 0.44, false); sampan(M, 0.62, -0.40, 0.25, 0.38, false);
    },
    // 3 海港·东：长木桥、望楼、两桅海船
    M => {
      pier(M, 0, 0.36, -0.06, 1.9, 0.12, DECK); pier(M, -0.35, -0.04, -1.05, 0.2, 0.11, DK2); pier(M, -0.35, -0.9, -1.08, 0.5, 0.11, DECK); pier(M, 0.62, -0.04, -0.62, 0.17, 0.11, DK2);
      house(M, -0.62, 0.18, 0.12, 0.5, 0.26, 0.19, PLASTER, SLATE, 0, { lift: 0.05 }); house(M, 0.25, 0.22, 0.12, 0.36, 0.22, 0.16, mul(W, 1.2), SLATE, 0, { lift: 0.04, n: 6 });
      M.at(0.78, 0.12, 0.2, 0, 1, () => { M.box(0, 0, 0, 0.24, 0.22, 0.24, ST); M.box(0, 0.22, 0, 0.18, 0.14, 0.18, RED); M.pyr(0, 0.35, 0, 0.21, 0.07, 4, SLATE, 0.5); M.box(0, 0.40, 0, 0.12, 0.12, 0.12, RED); M.pyr(0, 0.51, 0, 0.16, 0.11, 4, SLATE, 0.5); M.beam([0, 0.6, 0], [0, 0.68, 0], 0.014, GOLD); });
      goods(M, -0.18, 0.12, { y: 0.12 }); goods(M, 0.02, 0.05, { y: 0.12 }); goods(M, -0.47, -0.98, { y: 0.11 }); crane(M, 0.45, 0.0, 0.12, 0); post(M, -0.16, -1.02, 0.11, 0.22); post(M, -0.54, -1.02, 0.11, 0.22); post(M, 0.68, -0.58, 0.11, 0.2);
      junk(M, 0.10, -0.52, PI / 2 + 0.05, 0.86, SAIL); junk(M, -0.80, -0.55, PI / 2 - 0.06, 0.66, SAILR); sampan(M, 0.84, -0.32, PI / 2 + 0.15, 0.4, true); sampan(M, 0.45, -1.02, 0.5, 0.36, false);
    },
    // 4 海港·西：曲尺石堤、灯塔、方帆商船与长桨船
    M => {
      M.box(0, -0.15, 0.18, 1.9, 0.28, 0.4, ST); for (let i = 0; i < 12; i++) M.box(-0.87 + i * 0.158, 0.125, 0.0, 0.148, 0.018, 0.05, i & 1 ? ST2 : ST);
      M.box(-0.78, -0.15, -0.48, 0.24, 0.27, 0.96, ST2); M.box(-0.50, -0.15, -1.02, 0.8, 0.27, 0.24, ST2); for (let i = 0; i < 6; i++) M.box(-0.885, 0.12, -0.08 - i * 0.16, 0.03, 0.05, 0.1, ST);
      M.at(-0.22, 0.12, -1.02, 0, 1, () => { M.box(0, 0, 0, 0.26, 0.1, 0.26, ST); M.box(0, 0.1, 0, 0.19, 0.30, 0.19, PLASTER); M.box(0, 0.40, 0, 0.23, 0.025, 0.23, ST2); M.cyl(0, 0.425, 0, 0.075, 0.065, 0.22, 8, PLASTER); M.cyl(0, 0.645, 0, 0.09, 0.09, 0.02, 8, ST2); for (let i = 0; i < 4; i++) M.cyl(Math.cos(i * PI / 2 + 0.78) * 0.05, 0.665, Math.sin(i * PI / 2 + 0.78) * 0.05, 0.01, 0.01, 0.09, 5, ST); M.pyr(0, 0.67, 0, 0.032, 0.09, 6, GOLD); M.pyr(0, 0.755, 0, 0.085, 0.07, 8, RED); });
      house(M, -0.42, 0.24, 0.13, 0.56, 0.24, 0.2, PLASTER, RED, 0); for (let i = 0; i < 6; i++) M.cyl(0.18 + i * 0.13, 0.13, 0.12, 0.02, 0.017, 0.17, 7, ST); M.box(0.5, 0.13, 0.3, 0.72, 0.17, 0.05, PLASTER); M.gable(0.5, 0.3, 0.21, 0.72, 0.24, 0.09, RED, { eave: 0.03, n: 9 });
      goods(M, 0.02, 0.06, { y: 0.13 }); for (let i = 0; i < 6; i++) M.cyl(-0.12 + (i % 3) * 0.05, 0.13, 0.17 + (i > 2 ? 0.05 : 0), 0.022, 0.012, 0.08, 6, CLAY); crane(M, 0.28, 0.03, 0.13, 0); for (const x of [0.5, 0.75, 0.92]) M.cyl(x, 0.13, 0.03, 0.02, 0.026, 0.05, 7, ST2);
      roundship(M, -0.32, -0.46, PI / 2 + 0.04, 0.78); galley(M, 0.34, -0.50, PI / 2 - 0.05, 0.88); sampan(M, 0.80, -0.30, PI / 2 + 0.3, 0.4, false); sampan(M, 0.55, -1.12, 0.4, 0.34, false);
    },
    // 5 海港·南：木桩长桥、椰棚、三角帆船
    M => {
      M.box(0, -0.15, 0.24, 1.8, 0.25, 0.3, mul(ST, 1.02)); pier(M, 0, 0.1, -0.1, 1.7, 0.1, DECK); pier(M, 0.05, -0.08, -1.0, 0.2, 0.1, DK2); pier(M, 0.05, -0.86, -1.04, 0.62, 0.1, DECK);
      house(M, -0.55, 0.25, 0.1, 0.5, 0.24, 0.16, hex('#E4C493'), THATCH, 0, { eave: 0.07 }); house(M, 0.38, 0.26, 0.1, 0.34, 0.2, 0.13, PLASTER, THATCH, 0, { eave: 0.06, n: 5 });
      M.at(0.76, 0.1, 0.2, 0, 1, () => { M.box(0, 0, 0, 0.2, 0.34, 0.2, hex('#E4C493')); M.box(0, 0.34, 0, 0.25, 0.03, 0.25, ST2); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) M.box(a * 0.095, 0.37, b * 0.095, 0.05, 0.05, 0.05, ST); M.pyr(0, 0.37, 0, 0.05, 0.13, 6, GOLD); });
      palm(M, -0.88, 0.3, 0.1, 0.5, 0.08); palm(M, -0.18, 0.33, 0.1, 0.56, -0.08); palm(M, 0.58, 0.36, 0.1, 0.44, 0.06);
      goods(M, 0.14, 0.14, {}); goods(M, -0.18, 0.05, {}); goods(M, 0.22, -0.95, {}); for (let i = 0; i < 5; i++) M.cyl(-0.05 + i * 0.05, 0.1, 0.24, 0.022, 0.012, 0.08, 6, CLAY); post(M, -0.22, -1.0, 0.1, 0.2, GOLD); post(M, 0.32, -1.0, 0.1, 0.2, GOLD);
      dhow(M, -0.36, -0.50, PI / 2 + 0.05, 0.84, SAIL); dhow(M, 0.46, -0.48, PI / 2 - 0.08, 0.66, SAILR); sampan(M, -0.78, -0.30, PI / 2 - 0.25, 0.42, false); sampan(M, 0.85, -0.34, PI / 2 + 0.3, 0.36, true);
    },
  ];
  const cache = [];
  const STYLE = { han: 0, korea: 0, wa: 0, steppe: 0, village: 0, tarim: 0, india: 2, seasia: 2, nanhai: 2, kushan: 2, arab: 3, aksum: 3 };   // 3 = 河用石岸、海用三角帆；其余 = 西
  const Ports = {
    KINDS: ['river-east', 'river-west', 'river-south', 'sea-east', 'sea-west', 'sea-south'],
    CELL: 3, CX: 1.5, CY: 1.2, COLS: 8, ROWS: 6,
    model(k) { if (!cache[k]) { const M = Mesh(); BUILD[k](M); cache[k] = { pos: new Float32Array(M.pos), nor: new Float32Array(M.nor), col: new Float32Array(M.col) }; } return cache[k]; },
    kindOf(culture, sea) { const s = STYLE[String(culture || '').split(':')[0]]; return s === 0 ? (sea ? 3 : 0) : s === 2 ? (sea ? 5 : 2) : s === 3 ? (sea ? 5 : 1) : (sea ? 4 : 1); },
    of(c) {
      const d = SG.WorldGeo && SG.WorldGeo.ports && c && SG.WorldGeo.ports[c.key]; if (!d) return null;
      return { x: d[0], y: d[1], dir: d[2], sea: !!d[3], kind: Ports.kindOf(SG.CultureArt ? SG.CultureArt.cultureOfCity(c) : 'han', !!d[3]) };
    },
  };
  SG.Ports = Ports;
})();
