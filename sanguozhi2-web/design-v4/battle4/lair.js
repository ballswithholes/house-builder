'use strict';
/* ==========================================================================
   The bandit stronghold - rules only, also runs in node. Loaded after haven.js. A battle in the open (scene field) in the hills: land { k: 'lair', n: 1..5 how strong they are, seed, trees, dry, snow }.
   The left comes up the valley road, the right are bandits at home: a stockade on a terrace of rock, three ways up to it. What is different from the other grounds:
     the log pile (the drum)      theirs from the start, on a spur over the road. As long as somebody stands by it, logs roll down the road whenever one of ours is on it: run through between two volleys, go round, or take the pile and it is over
     the stolen goods (village)   a yard at the lower way. Whoever takes it brings the bandits down from their stockade: greedy as they are, they come to win it back, their chief as well
     the thicket                  some lie in wait there; startled birds over the trees give them away
     the chief                    when he falls the rest throw down their arms: the battle is won, and whoever still lives can be taken into the own army. So it pays to go for him and to spare the others
   RT.lair(gens) is called by RT.enter for the right side: where everybody stands.
   ========================================================================== */
(function () {
  const G0 = typeof window !== 'undefined' ? window : globalThis, RT = G0.RT, F = RT.FLD, P = RT.Sim.prototype, { min, max, abs, sin, cos, round, PI } = Math, hypot = (a, b) => Math.sqrt(a * a + b * b), cl = (v, a, b) => (v < a ? a : v > b ? b : v), sm = t => (t = cl(t, 0, 1), t * t * (3 - 2 * t)), mix = (a, b, t) => a + (b - a) * t;
  // seconds between two volleys, logs in one, seconds between two of them; how fast they start and get; half as wide as the road; what a blow takes from a company and from a general (shares of their full strength); the man with the axe needs so long after somebody has come onto the road; how long the men in the stockade keep still if nobody comes
  const LR = RT.LAIR = { every: 11, n: 3, gap: 0.42, v0: 2.2, v1: 7.2, wide: 1.2, hit: 0.17, gen: 0.05, first: 4.5, rest: 120 };

  RT.LANDS.lair = { name: ['Bandit stronghold', '山寨'], tell: [['drum', ['Log pile', '滚木'], ['their logs roll down the road until you take it', '贼人由此放滚木，夺下即止']], ['village', ['Stolen goods', '赃物'], ['take them, and the bandits come down for them', '夺了赃物，贼人必下山来抢']], ['wood', ['Thicket', '密林'], ['birds in the air: somebody lies in wait', '鸟起者，伏也']]] };
  RT.SPOTS.lair = [['the log pile', '滚木'], ['the stolen goods', '赃物']]; RT.KINDS.lair = 9;

  // ================================================================ the hills ==
  // The valley rises gently from the left to a wall of rock with a terrace behind it. Three ramps lead up: straight on along the road under the spur with the logs, round behind the spur past a thicket, below past the yard with the loot
  RT.MAKE.lair = (q, r, B) => {
    const p = [r(0, 6), r(0, 6), r(0, 6)], xh = r(2.2, 3.4), zh = r(-7.4, -6.8), xv = r(-1.6, 0.4), zv = r(8.4, 9.0), z0 = -0.6, zn = r(-12.2, -11.6), zs = r(8.6, 9.4), HT = r(1.65, 1.85), rid = v => 1 - abs(sin(v));
    B.places = [[xh, zh, 2.0], [xv, zv, 2.0]]; B.hills.push([xh - 0.2, zh - 0.5, r(4.5, 5.0), r(1.35, 1.6), 0.36], [r(-10.5, -9), r(3.6, 4.6), 2.8, r(0.3, 0.45), 0.3], [r(6.6, 7.6), r(13.6, 14.6), 2.6, r(0.5, 0.8), 0.3]);
    // ---- the terrace: M = 1 where the rock stands, 0 on the ramps
    const RAMP = [[z0, 1.95], [zn, 1.5], [zs, 1.7]], M = z => RAMP.reduce((m, [c, h]) => m * sm((abs(z - c) - h) / 0.85), 1), X = z => 13.1 + 0.45 * sin(z * 0.7 + p[0]) + 0.25 * sin(z * 1.7 + p[1]);
    B.high = (x, z) => { const v = 0.42 * sm((x + 11) / 21); if (x < 7.5) return v; const m = M(z), a = sm((x - 8.2) / 5.4), b = sm((x - X(z)) / 0.9); return v + (HT - 0.42) * mix(a, b, m); }; B.slope = (x, z) => x > 8.6 && x < 13.4 && M(z) < 0.3;
    const wall = (x, z) => { const m = M(z); if (m <= 0) return 0; const u = (x - X(z)) / (x < X(z) ? 1.5 : 0.95) + 0.12 * sin(z * 2.6 + x * 1.4 + p[2]) + 0.07 * sin(z * 5.3 - x * 2.2); return abs(u) >= 1 ? 0 : m * sm((1 - abs(u)) / 0.55) * (HT + 0.36) * (0.80 + 0.26 * rid(z * 0.62 + p[1]) + 0.12 * rid(z * 1.6 + x * 0.8 + p[0])); };
    const back = (x, z) => { const u = (x - 25.5 - 0.5 * sin(z * 0.8 + p[0])) / 1.8; return u <= 0 ? 0 : sm(u) * (z * B.s > 6 ? 2.6 : 5.0) * (0.62 + 0.30 * rid(z * 0.55 + p[1]) + 0.16 * rid(x * 1.1 + z * 0.8)); };
    // ---- rock beside the road: the steep side of the spur, an outcrop opposite, so that the road runs through a throat
    const out = [[xh + 4.4, zh + 1.6, 1.5, 1.1, 1.8], [r(-0.8, 0.2), r(3.4, 3.9), 1.5, 0.95, 1.2], [r(-9.4, -8.4), r(-6.6, -5.8), 1.2, 1.0, 1.0], [r(4.6, 5.4), r(13.2, 14.0), 1.5, 1.0, 1.3]], needle = (x, z) => { let h = 0; for (const b of out) { const u = hypot((x - b[0]) / b[2], (z - b[1]) / b[3]) + 0.13 * sin(x * 2.3 + z * 3.1 + p[1]); if (u < 1) h = max(h, (b[4] + 0.42 * sm((x + 11) / 21)) * sm((1 - u) / 0.55) * (0.72 + 0.28 * rid(x * 1.1 + z * 0.7 + p[2]))); } return h; };
    B.rock = (x, z) => max(wall(x, z), back(x, z), needle(x, z)); B.cliff = 1; B.rimK = 1; B.rim = (x, z) => (x > 20 ? 1.9 : z * B.s < 0 ? mix(1.1, 2.4, sm((x + 14) / 24)) : 0.35);
    for (const o of out) for (let i = 0; i < 5; i++) { const a = r(0, 6.28), l = r(1.05, 1.5); B.stone(o[0] + cos(a) * o[2] * l, o[1] + sin(a) * o[3] * l, r(0.14, 0.32)); } for (let i = 0; i < 46; i++) { const z = r(-17, 17); if (M(z) > 0.8) B.stone(X(z) - r(1.7, 2.9), z, r(0.12, 0.34)); }
    B.scree = (x, z) => { let g = M(z) * (1.3 - abs(x - X(z) + 1.0) / 1.9); for (const o of out) g = max(g, 1.2 - hypot(x - o[0], z - o[1]) / 2.6); return max(g, (x - 24.4) / 2.2); };
    B.woods.push([r(5.9, 6.7), r(3.4, 4.2), 2.0], [r(5.6, 6.6), r(-13.6, -13.0), 2.0], [-r(8.6, 9.8), -r(13.0, 13.8), 2.6], [-r(13.4, 14.4), -r(8.6, 9.6), 1.9], [-r(8.6, 9.8), r(13.2, 14), 2.3], [-r(13.0, 14), r(7.8, 8.8), 1.7], [r(-4.6, -3.6), r(-14.8, -14.2), 1.7], [r(9.4, 10.2), r(5.0, 5.8), 1.5]);
    for (let i = 0; i < 9; i++) B.tops.push([r(23.4, 25.0) * 1, (i % 2 ? 1 : -1) * r(9.5, 16), r(1.0, 1.6)]);
    // ---- bodies of rock [x, z, rx, rz, how high]: the edge of the terrace, the outcrops, the wall behind the hall (RT.stacks, haven.js)
    const crags = []; for (let z = -16.4; z < 16.8; z += r(1.35, 1.75)) if (RAMP.every(([c, h]) => abs(z - c) > h + 1.55)) crags.push([X(z) - r(0.25, 0.6), z, r(0.75, 1.05), r(0.85, 1.15), HT + r(-0.05, 0.75)]); for (const o of out) crags.push([o[0], o[1], o[2] * 0.72, o[3] * 0.80, o[4] + r(0.5, 0.9)]); for (let z = -16; z < 16.5; z += r(2.6, 3.4)) crags.push([r(26.6, 27.4), z, r(1.5, 2.0), r(1.6, 2.1), z * B.s > 5 ? r(3.0, 3.8) : r(5.2, 7.4)]);
    // ---- the way of the logs: off the spur and down along the road to the mouth of the valley; bare earth, scraped by all that has come down here
    const lane = [[xh - 0.5, zh + 2.6], [xh - 1.2, zh + 4.0], [xh - 3.0, -1.9], [xh - 5.4, -0.9], [-7.5, -0.8], [-13.2, -0.7]];
    B.roads.push([[-21, -0.6], [-13, -0.7], [-7.5, -0.8], [-1, -0.7], [5, -0.4], [9.5, z0], [14, z0], [19, -0.6]], lane.map(v => v.slice()), [[-18, -2.4], [-10, -8.4], [-4.6, -11.4], [1.5, -13.6], [6.4, zn + 0.6], [9.6, zn], [14, zn], [17.4, -5.4]], [[-18, 1.4], [-10, 6.4], [xv - 2, zv - 0.2], [xv + 2, zv], [6, zs + 0.6], [9.6, zs], [14, zs], [17.6, 4.4]]);
    // ---- the yard: a shed, carts, sacks and chests
    B.house(xv - 3.4, zv + 1.7, 1, 0); for (const [x, z, k, w] of [[1.6, 1.6, 'crates', 0.065], [-1.5, 1.9, 'sacks', 0.065], [2.4, -0.7, 'sacks', 0.05], [-2.3, -0.9, 'crates', 0.05], [0.4, 2.3, 'crates', 0.05]]) B.thing(xv + x, zv + z, k, w); B.hay = [[xv + 3.6, zv + 1.5]];
    // ---- the two camps: tents of ours on the road, up there the hall of the chief behind a palisade on the edge of the rock
    const Z = v => v * B.s, gap = ([c, h]) => [c - h - 0.35, c + h + 0.35], G = RAMP.map(gap).sort((a, b) => a[0] - b[0]), pale = [[-17.4, G[0][0]], [G[0][1], G[1][0]], [G[1][1], G[2][0]], [G[2][1], 17.4]].map(([a, b]) => (B.s > 0 ? [a, b] : [-b, -a])), XP = 14.55;
    B.camp = (e, c0, c, b) => { if (!e) { for (const [x, z, a] of LR.tents) c(c0.x + x, c0.z + z, a); return; } b(c0.x + 2.6, c0.z - 0.2, 0.92, 1.30, 1.6); for (const [x, z, a] of LR.den) c(c0.x + x, c0.z + z, a); for (const [a, d] of pale) b(XP, (a + d) / 2, 0.13, (d - a) / 2, 0.8); };
    B.ways = { wings: [zn, zs], row: [-5.0, 4.0], line: 9, guard: () => zv - 1.4 }; B.look = { drum: [xh, zh - 1.6, 8], village: [xv, zv, 10], wood: [6.2, 3.8, 9] }; B.loose = [9, 12, 110]; B.lush = q.dry < 0.3 ? 1 : 0;
    B.mark = [-0.5, 2.05, 1.15, 0.40, 0.8];      // the pile lies at the edge of the ring, towards the road
    B.end = P1 => { const [D, V] = P1.places; Object.assign(D, { held: 1 }); Object.assign(V, { held: 1, every: 1e9 }); P1.lair = { n: q.n || 2, lane: lane.map(v => [v[0], Z(v[1])]), pale, x: XP, ramps: RAMP.map(([c, h]) => [Z(c), h]), top: HT }; let l = 0; P1.lair.run = P1.lair.lane.map((v, i, L) => (l += i ? hypot(v[0] - L[i - 1][0], v[1] - L[i - 1][1]) : 0)); P1.traps = P1.traps.concat([]).sort((a, b) => abs(a[1]) - abs(b[1])); { const W = P1.traps.filter(w => w[0] > 3), a = W[0], b = W.find(w => w[1] * a[1] < 0) || W[1]; P1.lair.wood = [a, b]; P1.stacks = crags.map(b => [b[0], Z(b[1]), b[2], b[3], b[4]]); P1.stony = [out[0][0], Z(out[0][1])]; P1.grassy = [-5.5, Z(3.6)]; for (const b of P1.stacks) if (b[0] < 22) P1.blocks.push({ c: [b[0], b[1], min(b[2], b[3]) * 0.95] }); } P1.lair.carts = [[xv - 0.4, Z(zv + 2.5), 0.25], [xv + 2.9, Z(zv + 0.5), 1.9]]; for (const c of P1.lair.carts) P1.blocks.push({ c: [c[0], c[1], 0.5] }); };
  };
  // round the middle of the camps [dx, dz, how wide]: tents and gear on the road; tents, tables and stores round the hall
  LR.tents = [[-2.3, -3.0, 0.70], [-2.7, 2.9, 0.70], [0.1, -4.0, 0.67], [0.4, 3.3, 0.67], [-1.3, -1.9, 0.22], [-1.3, 2.1, 0.22], [-3.5, 1.7, 0.16], [1.1, 3.0, 0.14], [-1.2, -0.9, 0.05]]; LR.den = [[0.2, -4.6, 0.74], [2.6, -4.9, 0.74], [0.4, 4.4, 0.74], [2.8, 4.6, 0.70], [1.2, -2.3, 0.20], [1.2, 2.2, 0.20], [2.0, 2.9, 0.18], [1.2, -0.9, 0.05]];

  // a point of the logs' way: l along it -> [x, z, dx, dz]
  RT.laneAt = l => { const { lane: L, run: R } = F.lair; let i = 1; while (i < L.length - 1 && R[i] < l) i++; const [a, b] = [L[i - 1], L[i]], d = R[i] - R[i - 1] || 1, t = cl((l - R[i - 1]) / d, 0, 1.4); return [mix(a[0], b[0], t), mix(a[1], b[1], t), (b[0] - a[0]) / d, (b[1] - a[1]) / d]; };

  // ================================================================ who stands where ==
  const DUTY = ['den', 'heap', 'wood', 'loot', 'den', 'wood', 'heap', 'loot'];
  const woods = () => F.lair.wood;
  RT.lair = gens => {
    const L = gens.slice().sort((a, b) => (b.lead ? 1 : 0) - (a.lead ? 1 : 0)), [D, V] = F.places, C = F.places[3], W = woods(), n = {}; RT.POST = {}; F.lair.boss = L.length ? L[0].id : null;
    for (const g of L) if (RT.HEROES[g.id]) RT.HEROES[g.id] = Object.assign({}, RT.HEROES[g.id], { horse: 0 });       // hillmen fight on foot, their captains too
    return L.map((g, i) => { let k = DUTY[i % DUTY.length]; if (k === 'wood' && (g.troop === 'horse' || !W.length)) k = 'den'; const j = n[k] = (n[k] || 0) + 1, w = W[(j - 1) % max(1, W.length)]; RT.POST[g.id] = k; return [g, k === 'heap' ? [D.x + 0.3, D.z + (j - 1) * 1.5] : k === 'loot' ? [V.x + 0.5, V.z - 0.4 + (j - 1) * 1.4] : k === 'wood' ? [w[0] + 0.3, w[1]] : [C.x - 2.4, C.z + [0, 3.0, -3.0, 5.2][(j - 1) % 4]]]; });
  };
  const roles = P.roles; P.roles = function (A, s, mine) {
    if (!F.lair || s !== 1) return roles.call(this, A, s, mine); const [D, V] = this.F.places, t = this.t, R = A.role = {}, W = woods(); A.plan = 5; A.trap = []; A.sit = 170;      // they lie still, however many come by, until somebody is near or the goods are lost
     let w = 0;
    for (const q of mine) { const k = (RT.POST || {})[q.G.id] || 'den'; if (k === 'wood' && W.length) { A.trap.push({ g: q.G.i, w: W[w++ % W.length], o: 0 }); continue; } const way = k === 'heap' ? [D.x + 0.3, D.z] : k === 'loot' ? [V.x + 0.5, V.z] : [q.x, q.z]; R[q.G.i] = { k: 0, way: [way], near: k === 'den' ? 8 : 6, stay: k === 'den' ? 0 : 1, till: t + (k === 'den' ? LR.rest : 160), over: k === 'heap' ? () => D.own === 0 : k === 'loot' ? () => V.own === 0 : null }; }
  };
  // the goods are gone: down they come, all who sit in the stockade
  const reserve = P.reserve; P.reserve = function () {
    if (!F.lair) return reserve.call(this); const M = this.F, V = M.places[1], A = M.mind[1]; if (V.own === 1) M.lure = 0; if (V.own !== 0 || M.lure) return; M.lure = this.t; let n = 0;
    for (const G of this.gens) if (G.side === 1 && this.alive(G).length && (RT.POST || {})[G.id] === 'den') { n++; if (A && A.role) A.role[G.i] = { k: 0, way: [[V.x + 1.2, V.z - 0.2 * F.flip]], near: 5, stay: 0, till: this.t + 40, over: () => V.own === 1 }; G.wait = 0; G.job = null; }
    if (n) this.ev.push({ k: 'lure', x: F.places[3].x, z: F.places[3].z });
  };

  // ================================================================ the logs ==
  // off = how far a point lies beside the way, and how far along it
  const beside = (x, z) => { const { lane: L, run: R } = F.lair; let b = [99, 0]; for (let i = 1; i < L.length; i++) { const [ax, az] = L[i - 1], dx = L[i][0] - ax, dz = L[i][1] - az, t = cl(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1), d = hypot(x - ax - dx * t, z - az - dz * t); if (d < b[0]) b = [d, R[i - 1] + (R[i] - R[i - 1]) * t]; } return b; };
  P.logs = function () {
    const M = this.F, D = M.places[0], L = M.logs || (M.logs = []), U = this.units, foe = 1 - D.own;
    if (this.n % 15 === 4 && !this.over) {
      const guard = D.own === 1 ? U.find(u => u.on && u.side === 1 && hypot(u.x - D.x, u.z - D.z) < D.r + 1.2) : null; let on = 0; if (guard) for (const u of U) if (u.on && u.side === foe && u.x > -14 && beside(u.x, u.z)[0] < 1.9) { on = 1; break; }
      if (!on) M.logT = max(M.logT || 0, this.t + LR.first * 0.5); else if (this.t >= (M.logT || 0)) { M.logT = this.t + LR.every; M.logBy = guard.i; for (let i = 0; i < LR.n; i++) L.push({ t: this.t + 0.9 + i * LR.gap, l: 0, v: LR.v0, o: (i % 2 ? 0.28 : -0.22), hit: [] }); this.ev.push({ k: 'logs', x: D.x, z: D.z, n: LR.n }); }
    }
    if (!L.length) return; const dt = this.dt || 1 / 30, end = F.lair.run[F.lair.run.length - 1]; for (const g of L) {
      if (this.t < g.t) continue; g.v = min(LR.v1, g.v + 3.4 * dt); g.l += g.v * dt; const [x, z, dx, dz] = RT.laneAt(g.l), px = -dz, pz = dx, X = g.x = x + px * g.o, Z = g.z = z + pz * g.o; g.dx = dx; g.dz = dz; const by = Object.assign(Object.create(U[M.logBy]), { x: X, z: Z });
      this.around(X, Z, 1.9, u => { if (!u.on || u.side === 1 || u.duel || g.hit.includes(u.i) || (u.logT || -9) > this.t - 1.2) return; const a = (u.x - X) * dx + (u.z - Z) * dz, b = (u.x - X) * px + (u.z - Z) * pz; if (abs(a) > 0.30 + u.r || abs(b) > LR.wide + u.r * 0.6) return; g.hit.push(u.i); u.logT = this.t; const h0 = u.hp; this.src = null; this.hurt(by, u, u.hp0 * (u.gen ? LR.gen : LR.hit) * (u.role === 'sword' && !u.gen ? 0.75 : 1) / RT.FBAL.soft, 'stone', 1.4); if (u.on && !u.gen && !u.down && this.fell && this.rnd() < 0.6) this.fell(u, by); M.logged = (M.logged || 0) + max(0, h0 - max(0, u.hp)); }, 0);
    }
    if (L.some(g => g.l > end)) { for (const g of L) if (g.l > end) this.ev.push({ k: 'logend', x: g.x, z: g.z }); M.logs = L.filter(g => g.l <= end); }
  };
  const step = P.step; P.step = function () { const e = step.call(this); if (this.F && F.lair) this.logs(); return e; };

  // ================================================================ the end ==
  // when the chief falls the others throw down their arms; what lives then is counted (RT.more: what the game wants to know besides who won)
  const judge = P.judge; P.judge = function () {
    if (F.lair && this.F && !this.over) { const G = this.gens.find(g => g.side === 1 && g.id === F.lair.boss); if (G && !this.units[G.lead].on && this.units.some(u => u.on && !u.side)) { judge.call(this); if (!this.over || this.over.win === 0) { const first = !this.over; this.over = { win: 0, why: 'yield' }; if (first) this.ev.push({ k: 'over', win: 0 }); } return; } }
    return judge.call(this);
  };
  const more = RT.more; RT.more = S => { const o = more ? more(S) : {}; if (F.lair && S.F) { o.goods = S.F.places[1].own === 0 ? 1 : 0; o.pile = S.F.places[0].own === 0 ? 1 : 0; o.yield = S.over && S.over.win === 0 ? 1 : 0; } return o; };
})();
