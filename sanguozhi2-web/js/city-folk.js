'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 城里的人（SG.CityFolk）

   街上的行人车马、田里的农人、打铁的匠、操练的兵、城上的巡哨、旗与炊烟：一张图、一次提交。
   每个人站在画里真正的深浅上：走在街心，前面的屋墙树木自然把他挡住。
   走哪里由 js/city-marks.js 标好（每座城各标各的：路、田、校场、铁铺、城墙）；穿什么看是哪一方的城（art/city/people-<套>.js）。
   ========================================================================== */
(function () {
  const SG = window.SG; if (!SG || typeof THREE === 'undefined') return;
  const MAX = 1200, P = new Float32Array(MAX * 12), Q = new Float32Array(MAX * 16), NEAR = 0.055;      // 每角：位置 3；取图 2 + 浓淡 1 + 比画面略靠前多少 1
  let S = null, A = null, geo = null, mat = null, n = 0, RC = null, W = 2048, Hh = 1024, M = null, R = [1, 0, 0], Up = [0, 1, 0];
  const cache = {}, B = [0, 0, 0]; let bx = 0, by = 0, bz = 1, gx = 0, gy = 0, fore = NEAR;
  const F = () => A.F, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  function mesh(state, api) {
    S = state; A = api; geo = new THREE.BufferGeometry();
    const I = new Uint16Array(MAX * 6); for (let i = 0; i < MAX; i++) I.set([0, 1, 2, 2, 1, 3].map(k => k + i * 4), i * 6);
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('q', new THREE.BufferAttribute(Q, 4).setUsage(THREE.DynamicDrawUsage)); geo.setIndex(new THREE.BufferAttribute(I, 1));
    mat = SG.Land.shader('attribute vec4 q; varying vec3 vQ, vW; void main() { vQ = q.xyz; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); vec4 n = projectionMatrix * viewMatrix * vec4( mix( position, cameraPosition, q.w ), 1.0 ); gl_Position.z = n.z / n.w * gl_Position.w; }', `
varying vec3 vQ, vW; uniform sampler2D tA; uniform vec3 tint;
void main() { vec4 c = texture2D( tA, vQ.xy ) * vQ.z; if ( c.a < 0.02 ) discard; gl_FragColor = vec4( pmFar( c.rgb / max( c.a, 0.01 ) * pmTint * tint, vW ) * c.a, c.a ); }`, Object.assign({}, SG.Land.BLEND), { tA: { value: null }, tint: { value: new THREE.Vector3(1, 1, 1) } });
    const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = 2; m.name = 'Folk'; return m;
  }
  /** 哪一套衣裳。 */
  function dress(w) {
    const k = 'people-' + w;
    return cache[k] || (cache[k] = A.file(k).then(() => A.texture(A.store[k], { pre: true, mip: true })).then(t => ({ t, at: A.extra[k].at, size: A.extra[k].size })).catch(e => { delete cache[k]; if (w !== 'c') return dress('c'); throw e; }));
  }

  // ---------------------------------------------------------------- 贴一个人 --
  const BODY = 0.053;                                                    // 身高（场景单位）
  const trueZ = z => (z > 4 ? 4 + (z - 4) / 0.35 : z), tall = z => 100 * BODY * F() / trueZ(z);      // 在这样远处身高占画高的百分之几
  const ground = (x, y) => { const p = A.plane(y / 100), s = A.depth(x, y); return (s < p && s > p * 0.84 ? s : p) * 0.985; };      // 脚下：平地，或略高出平地的台阶、田垄
  /** 站在画上 (x, y)（百分比），离画家 z。 */
  function foot(x, y, z) { bx = x; by = y; bz = z; A.at(x / 100, y / 100, z, B); gx = z / 100 * A.AS / F(); gy = z / 100 / F(); }
  function piece(x0, y0, x1, y1, a, c, b, e, al, k0 = 0) {
    if (n >= MAX || al < 0.01) return; const o = n * 12, X0 = (x0 - bx) * gx, X1 = (x1 - bx) * gx, Y0 = (by - y0) * gy, Y1 = (by - y1) * gy, K = k0 * gx; n++;
    const c4 = [[X0 + K, Y0, a, c], [X1 + K, Y0, b, c], [X0, Y1, a, e], [X1, Y1, b, e]];
    for (let i = 0; i < 4; i++) { const [x, y, u, v] = c4[i], q = o + i * 3, e4 = (o / 3 + i) * 4; P[q] = B[0] + R[0] * x + Up[0] * y; P[q + 1] = B[1] + R[1] * x + Up[1] * y; P[q + 2] = B[2] + R[2] * x + Up[2] * y; Q[e4] = u / W; Q[e4 + 1] = v / Hh; Q[e4 + 2] = al; Q[e4 + 3] = fore; }
  }
  /** 贴一张：脚在 (x, y)，h = 身高；f 朝向。 */
  function put(x, y, h, name, al = 1, f = 1, sk = 0) {
    const r = RC[name], k = r[5] / 1e4 * h, w = k / 1.5, L = x - (f < 0 ? r[2] - r[4] : r[4]) * w;
    piece(L, y - r[3] * k, L + r[2] * w, y, f < 0 ? r[0] + r[2] : r[0], r[1], f < 0 ? r[0] : r[0] + r[2], r[1] + r[3], al, sk);
  }
  const shade = (x, y, w, al) => { const r = RC.shade; piece(x - w * 0.36, y - w * 0.13, x + w * 0.62, y + w * 0.17, r[0], r[1], r[0] + r[2], r[1] + r[3], al * 0.62); };
  // 车马行人该有多高（以人为 1）；驼与车同名而异形，看宽窄分
  const TALL = { n0: 1.5, n1: 1.36, n2: 1.12, n4: 0.92, n5: 1.12, n6: 1.12, n7: 1.12, cart0: 1.15 };
  const grown = nm => { const r = RC[nm] || RC[nm + 'a'], w = r[2] / r[3], t = TALL[nm] || (nm === 'n3' ? (w > 1.2 ? 1.36 : 1.8) : w > 1.2 && w < 1.3 ? 1.2 : 1.5); return t / (r[3] * r[5] / 1e4); };
  /** 有姿势的人；top = 挡在前面的那道边（城垛）。 */
  function pose(x, y, h, name, f = 1, al = 1, top = null) {
    if (!top) { shade(x, y, h * 0.62, al); return put(x, y, h, name, al, f); }
    const r = RC[name], k = r[5] / 1e4 * h, w = k / 1.5, L = x - (f < 0 ? r[2] - r[4] : r[4]) * w, w1 = r[2] * w, Y0 = y - r[3] * k, N = Math.max(3, Math.ceil(w1 / 0.22));
    for (let i = 0; i < N; i++) { const a = i / N, b = (i + 1) / N, cut = Math.min(y, top(L + w1 * (a + b) / 2)); if (cut > Y0) piece(L + w1 * a, Y0, L + w1 * b, cut, f < 0 ? r[0] + r[2] * (1 - a) : r[0] + r[2] * a, r[1], f < 0 ? r[0] + r[2] * (1 - b) : r[0] + r[2] * b, r[1] + (cut - Y0) / k, al); }
  }
  const spark = (x, y, e, al) => { const r = RC.ember; piece(x - e / 1.5, y - e, x + e / 1.5, y + e, r[0], r[1], r[0] + 16, r[1] + 16, al); };
  const chip = (x0, y0, x1, y1, al) => { const r = RC.pole; piece(x0, y0, x1, y1, r[0] + 2, r[1] + 2, r[0] + 5, r[1] + 5, al); };

  // ---------------------------------------------------------------- 路：圆滑，按身高量长短，远近走得一样快 --
  function road(L) {
    const o = [], g = i => L[clamp(i, 0, L.length - 1)];
    for (let i = 0; i < L.length - 1; i++) for (let k = 0; k < 6; k++) { const t = k / 6, a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2), t2 = t * t, t3 = t2 * t; o.push([0, 1].map(j => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3))); }
    o.push(L[L.length - 1].slice(0, 2)); const D = [0]; let s = 0;
    for (let i = 1; i < o.length; i++) { const h = tall(A.plane((o[i][1] + o[i - 1][1]) / 200)); s += Math.hypot((o[i][0] - o[i - 1][0]) * 1.5, (o[i][1] - o[i - 1][1]) * 2.4) / h; D.push(s); }
    return { P: o, D, T: s };
  }
  function on(r, s) { s = clamp(s, 0, r.T); let a = 0, b = r.D.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (r.D[m] <= s) a = m; else b = m; } const f = (s - r.D[a]) / (r.D[b] - r.D[a] || 1), p = r.P[a], q = r.P[b]; return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]; }
  /** 来回走：[x, y, 朝向, 离两端多远]。 */
  function along(r, s) { const T = r.T; s = ((s % (2 * T)) + 2 * T) % (2 * T); const bk = s > T; if (bk) s = 2 * T - s; const p = on(r, s), q = on(r, s + 0.7), o = on(r, s - 0.7); return [p[0], p[1], (q[0] - o[0] < 0) !== bk ? -1 : 1, Math.min(s, T - s)]; }

  // 一条路分五道走，每一道先沿途量好脚下多远（抹平）。画里的深浅难免有毛刺，在街上不许把人吞掉；
  // 只有走到树后（TREES 标好的几段）才真的被挡住，再从另一头走出来
  const DS = 0.25;
  function lane(r, w, j) {
    const L = r.lane || (r.lane = {}); if (L[j]) return L[j];
    const N = Math.ceil(r.T / DS) + 1, F32 = () => new Float32Array(N), X = F32(), Y = F32(), z0 = F32(), Z = F32(), al = F32(), bias = F32(), o = (j - 2) / 2, tree = (r.trees || []).map(a => a.map(v => v / DS)), seen = i => { let k = 0; for (const [a, b] of tree) k = Math.max(k, Math.min(1, (i - a) / 3 + 1, (b - i) / 3 + 1)); return clamp(k, 0, 1); };
    for (let i = 0; i < N; i++) { const p = on(r, i * DS), k = tall(A.plane(p[1] / 100)); X[i] = p[0] + o * 0.22 * w * k; Y[i] = p[1] + o * 0.30 * w * k; z0[i] = seen(i) ? 0 : ground(X[i], Y[i]) / A.plane(Y[i] / 100); }
    const all = Array.from(z0).filter(v => v).sort((x, y) => x - y), md = all[all.length >> 1] || 0.985;
    for (let i = 0; i < N; i++) { let a = md * 4, b = 4; for (let q = -16; q <= 16; q++) { const v = z0[clamp(i + q, 0, N - 1)], g = 17 - Math.abs(q); if (v) { a += v * g; b += g; } } Z[i] = a / b * A.plane(Y[i] / 100); }
    for (let i = 0; i < N; i++) {
      const k = seen(i), h = tall(Z[i]), lim = Z[i] * (1 - (bias[i] = NEAR + (1 - k) * 0.2)); let c = 0; al[i] = 1; if (!k) continue;
      for (let a = -1; a <= 1; a++) for (let b = 0; b < 5; b++) if (A.depth(X[i] + a * h * 0.13, Y[i] - h * (0.12 + b * 0.19)) < lim) c++; al[i] = 1 - k * clamp((c / 15 - 0.75) / 0.2, 0, 1);
    }
    for (let g = 0; g < 2; g++) { const B0 = al.slice(); for (let i = 0; i < N; i++) al[i] = (B0[Math.max(0, i - 1)] + B0[i] * 2 + B0[Math.min(N - 1, i + 1)]) / 4; }
    return (L[j] = { X, Y, Z, al, bias, N });
  }
  const mix = (a, i, f) => a[i] + (a[i + 1] - a[i]) * f;
  /** 走在第 j 道、离起点 s 处的人。 */
  function walk(w, j, s, f) { const L = lane(w.r, w.w || 1, j), q = clamp(s / DS, 0, L.N - 1.001), i = q | 0, g = q - i, x = mix(L.X, i, g), y = mix(L.Y, i, g), z = mix(L.Z, i, g), a = mix(L.al, i, g), b = mix(L.bias, i, g); if (a > 0.01) add(z, () => { foot(x, y, z); fore = b; f(x, y, tall(z), a); fore = NEAR; }); }
  /** 各走各的一段路，到头歇一歇再回身，不会凭空不见：[离起点, 朝向, 在走吗]。 */
  function stroll(r, c, v, t) {
    const m = Math.min(7, r.T * 0.3) * (r.end ? 0.5 : 1), a = (c.p * 7.13 % 1) * m, T = Math.max(0.5, Math.min(r.T, r.end || 1e9) - a - (c.p * 3.71 % 1) * m), rest = (1.5 + (c.p * 5.3 % 1) * 3) * v, P2 = 2 * (T + rest), u = (((c.s + t * v) % P2) + P2) % P2, bk = u >= T + rest, q = bk ? u - T - rest : u, s = a + (bk ? T - Math.min(q, T) : Math.min(q, T)), p = on(r, s + 0.7), o = on(r, s - 0.7);
    return [s, (p[0] - o[0] < 0) !== bk ? -1 : 1, q < T];
  }

  // ---------------------------------------------------------------- 标好的地方 --
  const plans = {}, TREES = { 1: { 0: [[16.0, 20.2]], 3: [[0.4, 3.8], [4.4, 6.6], [7.4, 9.8], [11.2, 14.2]] }, 2: { 3: [[0.4, 3.9], [4.8, 6.9], [7.9, 10.0], [11.4, 14.6]] }, 3: { 3: [[0.4, 4.0], [4.7, 6.9], [7.8, 10.0], [11.4, 14.6]] } }, STOP = { 2: 11.4, 3: 10.8 };      // 十二种城同一布局：哪几段路在树后；县城、都会的西巷走到花丛前为止
  const weigh = L => { const T = L.reduce((a, w) => a + Math.min(w.r.T, w.r.end || 1e9) * w.k, 0); let c = 0; for (const w of L) { c += Math.min(w.r.T, w.r.end || 1e9) * w.k / T; w.c = c; } return L; };
  /** 眼下这座城的路与活计：哪一处先升了级，画上那一处已是下一幅的样子，路也跟着用下一幅的。 */
  function today() {
    const g = k => S.G[A.KEY.indexOf(k)] >= 1 && S.st < 3 ? 1 : 0, a = plan(S.set + S.st), b = plan(S.set + Math.min(3, S.st + 1)), on1 = ['farm', 'trade', 'recruit', 'train', 'build', 'smith'].map(g), id = S.set + S.st + on1.join(''); if (plans[id]) return plans[id]; if (!on1.includes(1) || !b.walls || !a.walls) return a;
    const [f, , r, t, w, z] = on1.map(v => (v ? b : a)), way = [t, z, on1[1] || on1[2] ? b : a, a].map((p, i) => p.ways[i]).filter(Boolean).map(w1 => Object.assign({}, w1));
    return (plans[id] = Object.assign({}, a, { ways: weigh(way), wide: way.filter(q => q.big), field: f.field, yard: r.yard, court: r.court, drill: t.drill, walls: w.walls, post: w.post, bell: z.bell, fire: z.fire, chim: z.chim, smith: z.smith }));
  }
  function plan(k) {
    if (plans[k]) return plans[k]; const m = (SG.CityMarks || {})[k] || (SG.CityMarks || {})['c' + k.slice(-1)]; if (!m) return (plans[k] = { ways: [] });
    const st = +k.slice(-1), up = (L, d) => L.map(([x, y]) => [x, y - d]), lane2 = i => st > 1 && i === 2, ways = m.way.map((w, i) => ({ r: Object.assign(road(lane2(i) ? up(w.l, 0.7) : w.l), { trees: (TREES[st] || {})[i], end: i ? 0 : STOP[st] }), w: (w.w || 1) * (lane2(i) ? 0.65 : 1), k: w.k || 1, big: !!w.big })); weigh(ways);
    return (plans[k] = Object.assign({}, m, { ways, wide: ways.filter(w => w.big), yard: m.yard && road(st > 1 ? up(m.yard, 0.5) : m.yard), court: m.court && road(up(st === 2 ? m.court.map((a, i, L) => (i && i === L.length - 1 ? [0, 1].map(j => L[i - 1][j] + (a[j] - L[i - 1][j]) * 0.7) : a)) : m.court, 1.2)), walls: (m.wall || []).map(l => ({ l, r: road(l) })) }));
  }
  const within = (q, s, t) => { const a = [0, 1].map(i => q[0][i] + (q[1][i] - q[0][i]) * s), b = [0, 1].map(i => q[3][i] + (q[2][i] - q[3][i]) * s); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };

  let sd = 3; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const CROWD = Array.from({ length: 74 }, (_, i) => ({ p: rnd(), s: rnd() * 400, v: 0.30 + rnd() * 0.20, k: i % 7 === 6 ? 3 : [0, 1, 2, 4, 5][i % 5], o: (rnd() - 0.5) * 2 }));
  const SPECIAL = [[0, 0.42], [2, 0.26], [3, 0.52], [5, 0.30], [7, 0.24], [6, 0.32], [4, 0.22], [1, 0.34], [0, 0.44], [6, 0.32], [3, 0.55], [5, 0.29], [2, 0.25], [7, 0.23], [1, 0.33], [4, 0.21], [0, 0.40]].map(([k, v]) => ({ k, v, p: rnd(), s: rnd() * 400 }));
  const level = k => { const g = S.G[A.KEY.indexOf(k)]; return g > 0 && g < 1 ? 0 : Math.min(3, S.st + (g >= 1 ? 1 : 0)); };
  const STEP = { i: [5, 2, 1, 0], g: [5, 3, 2, 0], r: [3, 0, 1, 2] };
  let O = []; const add = (z, f) => O.push([z, f]);
  const when = (t, L) => { let T = 0; for (const b of L) T += b[0]; t = ((t % T) + T) % T; for (let i = 0; i < L.length; i++) { if (t < L[i][0]) return [L[i], t / L[i][0], i]; t -= L[i][0]; } return [L[0], 0, 0]; };
  /** 站在平地上的一个人。 */
  function stand(x, y, f) { const z = ground(x, y), h = tall(z); add(z, () => { foot(x, y, z); fore = 0.16; f(h); fore = NEAR; }); }
  function step(who, d) { return who + STEP[who][((((d / 0.42) % 1) + 1) % 1 * 4) | 0]; }
  function column(who, r, rows, files, t, v, s0, lead) {
    const w = { r, w: r === M.court ? 0.5 : 0.8 }; for (let i = lead ? -1 : 0; i < rows; i++) for (let j = 0; j < (i < 0 ? 1 : files); j++) { const s = t * v + s0 - i * 0.95, a = along(r, s), q = ((s % (2 * r.T)) + 2 * r.T) % (2 * r.T); walk(w, i < 0 ? 2 : 1 + j * 2, q > r.T ? 2 * r.T - q : q, (x, y, h, al) => pose(x, y, h, i < 0 ? 'o0' : step(who, s), a[2], al)); }
  }
  const BOUT = [[.55,0,0,0,0],[.2,1,0,-.05,0],[.09,2,4,.1,.02],[.34,3,4,.14,.06,1],[.3,0,1,.04,.02],[.09,4,2,-.02,-.12],[.34,4,3,-.06,-.14,1],[.45,0,0,0,-.03],[.16,5,0,.1,.04],[.42,5,4,.2,.12],[.22,1,3,.08,.05],[.09,2,1,.1,.02],[.3,2,4,.12,.03,1],[.4,0,0,.02,0]];
  function spar(x, y, t, a = 's', b = 'b') {
    const [c, u] = when(t, BOUT), p = Math.min(1, u * 3), q = when(t - c[0] * u - 0.01, BOUT)[0], m = i => q[i] + (c[i] - q[i]) * p;
    stand(x, y, h => { const k = h / 1.5; pose(x + k * (0.62 + m(4)), y - 0.12, h, b + c[2], -1); pose(x - k * (0.62 - m(3)), y + 0.12, h, a + c[1], 1);
      if (c[5] && u < 0.55) for (let i = 0; i < 5; i++) { const g = i * 1.3 + x, r = u * k * 0.55; spark(x + k * 0.05 + Math.cos(g) * r, y - h * 0.62 + Math.sin(g) * r * 1.2 + u * u * h * 0.3, h * 0.1 * (1 - u), 1 - u * 1.6); } });
  }
  const CUTS = [[.6,0,0],[.28,1,-.03],[.09,2,.05],[.4,3,.07],[.35,0,.02],[.12,5,.14],[.4,5,.16],[.3,4,.04]];
  const solo = (x, y, t, a, f) => { const b = when(t, CUTS)[0]; stand(x, y, h => pose(x + f * b[2] * h / 1.5, y, h, a + b[1], f)); };
  const SPEAR = [[.75,0,0],[.16,2,-.04],[.5,1,.12],[.3,2,.02],[.7,0,0],[.5,3,0],[.45,4,.03],[.35,5,0]], BEAT = [[.75,1],[.16,0],[.5,2],[.3,0],[.7,1],[.5,0],[.45,2],[.35,0]], SHOT = [[.8,0],[.5,1],[.45,2],[.9,3],[.35,4],[.6,5]];
  function archer(x, y, t, f, tx, ty) {
    const [b, u, i] = when(t, SHOT), dart = (X, Y, h, al) => chip(X - h * 0.17, Y - h * 0.012, X + h * 0.17, Y + h * 0.012, al);
    stand(x, y, h => { pose(x, y, h, 'a' + b[1], f); const X = x + f * h * 0.42, Y = y - h * 0.66; if (i === 4) { const k = Math.min(1, u * 1.15); dart(X + (tx - X) * k, Y + (ty - Y) * k - Math.sin(k * 3.14) * 0.5, h, 1); } else if (i === 5 || i < 2) dart(tx - f * 0.4, ty, h * 0.8, i === 5 ? 1 : 1 - (i + u) / 2); });
  }
  const HOE = [[.5,0],[.38,1],[.1,2],[.34,3],[.3,4]], REST = [[7.6,0],[1.8,5]], REAP = [[.5,0],[.35,1],[.4,0],[.35,1],[.9,2]], HAMMER = [[.34,0],[.06,1],[.16,2],[.2,3],[.3,0],[.06,1],[.16,2],[.2,3],[.3,0],[.06,1],[.16,2],[.2,3],[.9,4],[.34,0],[.06,1],[.16,2],[.2,3],[.3,0],[.06,1],[.16,2],[.2,3],[1.5,5]];
  const WORK = [['h', 'h', 's', 'p', 'h', 's', 'p'], ['h', 'p', 'h', 'b', 'h', 'p', 'b'], ['c', 'w', 'c', 'h', 'c', 'w', 'w']], SPOT = [[.30, .22], [.62, .30], [.86, .52], [.16, .52], [.74, .82], [.42, .66], [.55, .92]];
  function farmer(q, s, t0, kind, i, t) {
    const n0 = Math.floor(t / 1.62 + i * 0.7), k = n0 % 14, go = k < 7 ? k : 14 - k, f = k < 7 ? 1 : -1; let [x, y] = within(q, s, t0), nm, F1 = f; const e = tall(A.plane(y / 100));
    if (kind === 'h' || kind === 'c') { x += (go - 3.5) * 0.10 * e; nm = kind === 'c' ? 'w' + when(t + i * 0.9, REAP)[0][1] : when(t + i * 3.1, REST)[2] ? 'h5' : 'h' + when(t + i * 0.7 * 1.62, HOE)[0][1]; }
    else if (kind === 'p') { nm = (t * 0.35 + i * 0.3) % 1 < 0.6 ? 'w4' : 'w0'; F1 = 1; }
    else if (kind === 's') { x += ((t * 0.16 + i * 0.2) % 1 - 0.5) * 0.8 * e; nm = 'w5'; F1 = 1; const u = (t * 1.3 + i) % 1; stand(x, y + 0.01, h => { for (let j = 0; j < 5; j++) { const a = x + h * (0.3 + u * (0.18 + j * 0.07)), b = y - h * (0.62 - u * u * 0.6 + j * 0.03); chip(a - 0.05, b - 0.08, a + 0.05, b + 0.08, 1 - u * 0.5); } }); }
    else { const g = (t * 0.16 + i * 0.37) % 2, w = g > 1 ? 2 - g : g, st = (t * 1.6 + i) % 1 < 0.5; [x, y] = within(q, clamp(s + (w - 0.5) * 0.4, 0.04, 0.96), t0); F1 = g > 1 ? -1 : 1; nm = kind === 'w' ? (st ? 'w3' : 'w2') : st ? 't0' : 't1'; }
    stand(x, y, h => pose(x, y, h * 0.97, nm, F1));
  }
  const smoke = (L, t, k, w0) => L.forEach(([x, y], i) => { const z = A.depth(x, y) * 0.97; add(z, () => { foot(x, y, z); for (let j = 0; j < 4; j++) { const f = (t * w0 + i * 0.31 + j / 4) % 1; put(x + f * 2.8 + Math.sin(t * 0.6 + j) * 0.2, y - f * 7.5, k * (1.0 + f * 3.6), 'cloud' + [1, 5, 2][(i + j) % 3], Math.sin(f * 3.14) * 0.46, j & 1 ? 1 : -1); } }); });
  function forge(m, l, t) {
    smoke((m.chim || []).slice(0, l + 1), t, 1, 0.13);
    (m.fire || []).forEach(([x, y], i) => { const z = A.depth(x, y) * 0.97, p = 0.5 + 0.5 * Math.sin(t * 2.5 + i); add(z, () => { foot(x, y, z); spark(x, y, 1.5 + l * 0.3 + p * 0.7, 0.22 + 0.16 * p); for (let j = 0; j < 5; j++) { const u = (t * 0.55 + j * 0.21 + i * 0.4) % 1; spark(x + Math.sin(j * 2.4 + t) * 0.5 * u, y - u * 5, 0.1 + 0.05 * (j & 1), 1 - u); } }); });
    if (m.bell) { const [x, y, f] = m.bell; stand(x, y, h => pose(x, y, h, Math.sin(t * 2.5) > 0 ? 'e0' : 'e1', f || 1)); }
    (m.smith || []).slice(0, l).forEach(([x, y, f], i) => { const [b, u] = when(t * 1.05 + i * 2.7, HAMMER), nm = b[1], d = f || 1;
      stand(x, y, h => { h *= 1.06; pose(x, y, h, 'k' + nm, d); if (nm === 2) for (let j = 0; j < 7; j++) { const a = -2.6 + j * 0.42, r = u * h * 0.5; spark(x + d * h * 0.05 + Math.cos(a) * r / 1.5, y - h * 0.42 + Math.sin(a) * r + u * u * h * 0.35, 0.16 * (1 - u * 0.7), 1 - u * 0.8); } if (nm === 5) for (let j = 0; j < 3; j++) { const v = (u * 1.6 + j / 3) % 1; put(x + d * h * 0.42 + v * 0.4, y - h * 0.5 - v * h * 0.7, h * (0.2 + v * 0.4), 'cloud1', Math.sin(v * 3.14) * 0.7 * Math.min(1, (1 - u) * 4)); } }); });
  }
  const lineY = (L, x) => { let i = 1; while (i < L.length - 1 && L[i][0] < x) i++; const a = L[i - 1], b = L[i]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); };
  const wallZ = (L, x) => {
    const x0 = L[0][0], x1 = L[L.length - 1][0], n = 40; if (!L.z) { const a = Array.from({ length: n + 1 }, (_, i) => { const q = x0 + (x1 - x0) * i / n, y = lineY(L, q); return Math.min(A.depth(q, y + 0.9), A.depth(q, y + 1.6)) * 0.992; }), m = a.map((_, i) => a.slice(Math.max(0, i - 3), i + 4).sort((p, q) => p - q)[Math.min(3, i, n - i) | 0]); L.z = m.map((_, i) => { let s = 0, c = 0; for (let q = -4; q <= 4; q++) { const v = m[clamp(i + q, 0, n)]; s += v; c++; } return s / c; }); }
    const f = clamp((x - x0) / (x1 - x0), 0, 0.9999) * n, i = f | 0; return L.z[i] + (L.z[i + 1] - L.z[i]) * (f - i);
  };
  // 城上的巡哨走在垛口后面，只露出上身
  function watch(walls, l, t) {
    const who = l === 3 ? 'g' : 'i';
    walls.forEach(({ l: L, r }, i) => {
      const T = r.T, top = x => lineY(L, x), n0 = T > 30 ? 2 : 1, x0 = L[0][0], x1 = L[L.length - 1][0];
      const one = (x, f, nm, up) => { const y0 = top(clamp(x, x0, x1)), z = wallZ(L, x), h = tall(z) * 1.04, y = y0 + h * 0.40; add(z, () => { foot(x, y, z); fore = 0.12; pose(x, y - up * h, h, nm, f, 1, top); fore = NEAR; }); };
      for (let g = 0; g < n0; g++) for (let j = 0; j < (l > 1 ? 2 : 1); j++) { const s = t * 0.34 + g * T * 0.95 + i * 9 - j * 0.95, a = along(r, s); one(a[0], a[2], step(who, s), Math.max(0, Math.sin(s / 0.42 * 6.28) * 0.012)); }
      if (l > 1) for (let g = 0; g < Math.min(3, Math.round(T / 14)); g++) one(x0 + (x1 - x0) * (0.2 + g * 0.3), g & 1 ? -1 : 1, who + (l === 3 ? 2 : 1), 0);
    });
  }
  function drill(m, t) {
    const a = level('train'), b = level('recruit'), f = level('farm'), w = level('build'), z = level('smith');
    if (w) watch(m.walls, w, t); if (z) forge(m, z, t);
    if (f && m.field) { const K = WORK[A.feel()]; if (K) for (let i = 0; i < 1 + f * 2; i++) farmer(m.field, SPOT[i][0], SPOT[i][1], K[i], i, t); }
    if (a && m.drill) {
      const q = m.drill, g = (s, k) => within(q, s, k), y0 = g(0.5, 0.5)[1], room = Math.hypot((q[1][0] - q[0][0]) * 1.5, 0) / tall(A.plane(y0 / 100));
      if (a === 1) { const e = g(0.13, 0.20), d = g(0.92, 0.10); archer(e[0], e[1], t, 1, d[0], d[1] - 1.5); spar(...g(0.40, 0.62), t); solo(...g(0.80, 0.80), t + 1.3, 'b', -1); }
      else {
        const c = when(t, SPEAR)[0]; for (let i = 0; i < 3; i++) { const [x, y] = g(0.36 + i * 0.15, 0.12); stand(x, y, h => pose(x + c[2] * h / 1.5, y, h, 'p' + c[1], 1)); }
        const [dx, dy] = g(0.90, 0.20), d = when(t, BEAT)[0][1]; stand(dx, dy, h => pose(dx, dy, h, 'd' + d, -1));
        spar(...g(0.30, 0.55), t + 1.1); if (room > 7) spar(...g(0.68, 0.52), t + 4.2, 'b', 's'); const e = g(0.20, 0.30), k = g(0.03, 0.16); archer(e[0], e[1], t + 0.8, -1, k[0], k[1] - 1.6);
        if (a > 2) { spar(...g(0.48, 0.86), t + 2.6); solo(...g(0.86, 0.72), t + 0.4, 's', -1); }
      }
    }
    if (b && m.yard) column(b === 1 ? 'r' : b > 2 ? 'g' : 'i', m.yard, b === 1 ? 2 : Math.min(b + 1, Math.floor(m.yard.T * 0.4)), 2, t, b === 1 ? 0.45 : 0.42, 3, b > 1);
    if (b > 1 && m.court) column(b > 2 ? 'g' : 'i', m.court, 3, 2, t, 0.40, 1, true);
    if (b > 1 && m.wide.length) {
      const w = m.wide[0], r = w.r, k = b > 2 ? 6 : 4, T = r.T + 26, s0 = (t * 0.52) % T;
      for (let i = -1; i < k; i++) for (let j = 0; j < (i < 0 ? 1 : 2); j++) { const s = s0 - i * 1.0 - 1; if (s < 0 || s > r.T) continue; const e = Math.min(1, s / 2.5, (r.T - s) / 2.5), p = on(r, s + 0.7), o = on(r, s - 0.7), f = p[0] < o[0] ? -1 : 1; walk(w, i < 0 ? 3 : 2 + j * 2, s, (x, y, h, al) => (i < 0 ? pose(x, y, h, 'o' + (Math.sin(t * 0.9) > 0.8 ? 1 : 0), f, e * al) : pose(x, y, h, step(b > 2 && i < 3 ? 'g' : 'i', s), f, e * al))); }
      for (let i = -1; i < k; i++) for (let j = 0; j < (i < 0 ? 1 : 2); j++) { const s = s0 - i * 1.0 - 1; if (s < 0 || s > r.T) continue; const p = along(r, s), e = Math.min(1, p[3] / 1.2), k0 = tall(A.plane(p[1] / 100)), y = p[1] + k0 * (0.42 + (i < 0 ? 0 : (j - 0.5) * 0.42)), x = p[0] - (j - 0.5) * k0 * 0.2; stand(x, y, h => (i < 0 ? pose(x, y, h, 'o' + (Math.sin(t * 0.9) > 0.8 ? 1 : 0), p[2], e) : pose(x, y, h, step(b > 2 && i < 3 ? 'g' : 'i', s), p[2], e))); }
    }
  }
  // 城上的旗，随风
  function banner(x, y, i, t) {
    const z = A.depth(x, y + 0.8) * 0.985, h0 = tall(z) * 2.1; add(z - 0.002, () => {
      foot(x, y, z); const r = RC.silk, H = h0 * 0.68, w = H * Math.max(0.3, r[2] / r[3]), g = 0.7 + 0.3 * Math.sin(t * 0.7 + i), f = k => (Math.sin(t * 2.3 + i * 1.9 - k * 5.2) * 0.07 * k + k * k * 0.12) * g * w, p = h0 * 0.012;
      chip(x - p, y - h0, x + p, y + 0.3, 1); chip(x, y - h0 + p * 2, x + w + p * 2, y - h0 + p * 5, 1);
      for (let j = 0; j < 8; j++) { const a = j / 8, b = (j + 1) / 8, x0 = x + p * 2 + f(b), k = f(a) - f(b); piece(x0, y - h0 + p * 4 + a * H, x0 + w, y - h0 + p * 4 + b * H, r[0], r[1] + r[3] * a, r[0] + r[2], r[1] + r[3] * b, 1, k); }
    });
  }
  // 起造时：脚下的工匠，沿着升起的那道线扬尘
  function building(t) {
    for (const g of S.grow) for (const z of g.z) {
      const p = A.POLY[A.KEY[z]][Math.min(2, S.st)].flat(), X = p.map(a => a[0]), Y = p.map(a => a[1]), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), fade = Math.min(1, g.a * 8, (1 - g.a) * 6), fy = y1 - (y1 - y0) * Math.min(1, g.a * 1.12), Z = A.depth((x0 + x1) / 2, y1 - 2) * 0.93;
      add(0.01, () => {
        for (let i = 0; i < 11; i++) { const u = (i * 0.618) % 1, q = Math.sin(t * (1.6 + u) + i * 2.4), x = x0 + (x1 - x0) * (0.08 + 0.84 * u) + q * 1.3, y = y1 - 1.2 - (i % 3) * 1.3; foot(x, y, Z); const h = tall(Z) * 0.95; if (i % 4 === 1) pose(x, y, h, (t * 1.4 + i * 0.3) % 1 < 0.5 ? 'c0' : 'c1', i & 2 ? 1 : -1, fade); else if (i % 4 === 3) pose(x, y, h, 'h' + when(t + i * 0.4, HOE)[0][1], i & 2 ? 1 : -1, fade); else put(x, y - Math.abs(Math.sin(t * 7 + i)) * h * 0.05, h, 'f' + ([0, 4, 5][i % 3] + ((t * 3 + i * 0.3) % 1 < 0.5 ? 0 : 6)), fade, q > 0 ? 1 : -1); }
        for (let i = 0; i < 16; i++) { const f = (t * 0.8 + i * 0.137) % 1, u = (i * 0.382 + Math.floor(t * 0.8 + i * 0.137) * 0.27) % 1, x = x0 + (x1 - x0) * u + (f - 0.5) * 3 * (u - 0.5), y = (i & 1 ? fy : y1) + 2.4 - f * 4.5; foot(x, y, Z); put(x, y, 2.2 + f * 5.5, 'cloud' + [1, 5, 3, 2][i % 4], Math.sin(f * 3.14) * 0.5 * fade, i & 1 ? 1 : -1); }
      });
    }
  }
  function update(t) {
    RC = S.folk.at; W = S.folk.size[0]; Hh = S.folk.size[1]; R = S.right; Up = S.up; n = 0; O = []; mat.uniforms.tA.value = S.folk.t;
    const s = S.st - 1, m = M = today(), many = SG.Motion && SG.Motion.level === 'low' ? 0.5 : 1, pickW = (L, p) => L.find(w => p <= w.c) || L[L.length - 1];
    if (m.ways.length) {
      CROWD.slice(0, [26, 46, 66][s] * many | 0).forEach((c, i) => { const w = pickW(m.ways, c.p), a = stroll(w.r, c, c.v, t), st = !a[2] || (a[0] * 1.15 + i * 0.37) % 1 < 0.5; walk(w, i % 5, a[0], (x, y, h, al) => { shade(x, y, h * 0.55, al); put(x, y - (st && a[2] ? h * 0.018 : 0), h, 'f' + (c.k + (st ? 0 : 6)), al, a[1]); }); });
      // 骑马的官、轿子、牛车、孩童、长者、卖货的……
      const wide = m.wide.length ? m.wide : m.ways;
      SPECIAL.slice(0, [6, 11, 16][s] * many | 0).forEach((c, i) => { const cart = c.k < 4, L = cart ? wide : m.ways, w = cart ? L[i % L.length] : pickW(L, c.p), a = stroll(w.r, c, c.v, t + i * 5.3), st = !a[2] || (a[0] + i * 0.4) % 1 < 0.5, z = grown('n' + c.k), nm = 'n' + c.k + (st ? 'a' : 'b'); walk(w, 1 + i % 3, a[0], (x, y, h, al) => { h *= z; const r = RC[nm]; shade(x, y, h * r[2] / r[3] * 0.66, al); put(x, y - (st && a[2] ? h * 0.012 : 0), h, nm, al, a[1]); }); });
      for (let i = 0; i < 2; i++) { const w = wide[i % wide.length], a = stroll(w.r, { p: 0.23 + i * 0.41, s: i * 13 + 5 }, 0.30, t), nm = i && s ? 'camel' : 'cart0'; walk(w, 1 + i * 2, a[0], (x, y, h, al) => { h *= grown(nm); shade(x, y, h * 1.05, al); put(x, y + (a[2] ? Math.sin(t * 7 + i) * 0.04 : 0), h, nm, al, a[1]); }); }
    }
    if (m.walls) { drill(m, t); if (m.hearth) smoke(m.hearth, t, 0.9, 0.10); (m.post || m.walls.flatMap(({ l }) => (l[l.length - 1][0] - l[0][0] > 12 ? [0.12, 0.88] : [0.5]).map(k => { const x = l[0][0] + (l[l.length - 1][0] - l[0][0]) * k; return [x, lineY(l, x)]; }))).forEach(([x, y], i) => banner(x, y, i, t)); }
    building(t);
    O.sort((a, b) => b[0] - a[0]); for (const o of O) o[1]();
    // 天上：飞鸟、风筝
    for (let i = 0; i < 7; i++) { const x = ((t * 1.15 + (i < 4 ? i * 4.5 + i * i : 62 + (i - 4) * 4.2)) % 150) - 26, y = (i < 4 ? 6 + i * 1.7 : 2 + (i - 4) * 1.5) + Math.sin(t * 0.7 + i) * 0.7; foot(x, y, 2.6); put(x, y, 2.4, (t * 2 + i * 0.3) % 1 < 0.5 ? 'crane0' : 'crane1'); }
    if (A.feel() < 3) { const x = 37 + Math.sin(t * 0.45) * 1.6, y = 10 + Math.sin(t * 0.8) * 1.1; foot(x, y, 2.6); put(x, y, 4.8, 'kite', 1, 1, Math.sin(t * 1.7) * 0.7); }
    geo.setDrawRange(0, n * 6); const a = geo.attributes; a.position.needsUpdate = a.q.needsUpdate = true; a.position.updateRange.count = n * 12; a.q.updateRange.count = n * 16;
  }
  SG.CityFolk = { mesh, dress, update, plan, today, lane, get count() { return n; } };
})();
