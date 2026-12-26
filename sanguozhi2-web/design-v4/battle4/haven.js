'use strict';
/* ==========================================================================
   The pirate haven - rules only, also runs in node. Loaded after real.js. A battle in the open (scene field) on an island: land { k: 'haven', n: 1..5 how strong they are, seed, trees, dry, snow }.
   The left lands from its ships, the right are pirates at home. What is different from the other grounds:
     the lookout (the drum)   theirs from the start. While they hold it their signal burns; at HV.signal their ships at sea turn round and land at the jetty. Take it before that and nobody comes
     the captives (village)   guarded by pirates, for whom nobody fights there. Whoever sets them free gets them into his own ranks
     the landing, the den     the two camps: the wounded recover, and if it burns that side loses heart
     the pirates wait         each at his post (RT.POST: look, pen, wood, den) until somebody comes or the time is up
   RT.haven(gens) is called by RT.enter for the right side: where everybody stands. Letters: gens with late: 1 on the right are on the ships at sea.
   ========================================================================== */
(function () {
  const G0 = typeof window !== 'undefined' ? window : globalThis, RT = G0.RT, F = RT.FLD, P = RT.Sim.prototype, { min, max, abs, sin, cos, round, PI } = Math, hypot = (a, b) => Math.sqrt(a * a + b * b), cl = (v, a, b) => (v < a ? a : v > b ? b : v), sm = t => (t = cl(t, 0, 1), t * t * (3 - 2 * t));
  const HV = RT.HV = { signal: 55, sail: 9, folk: 6, every: 7, rest: 80 };      // seconds until the signal is seen, until the ship is at the jetty; how many companies of captives, seconds between two of them; how long the men in the den keep still if nobody comes

  RT.LANDS.haven = { name: ['Pirate haven', '海寇巢穴'], tell: [['drum', ['Lookout', '望楼'], ['take it before their ships are called', '抢在招来援船之前夺下']], ['village', ['Captives', '俘虏'], ['set them free, they fight for you', '救出后即投入我军']], ['wood', ['Thicket', '树丛'], ['pirates lie in wait here', '海寇埋伏其中']]] };
  RT.SPOTS.haven = [['the lookout', '望楼'], ['the captives', '俘虏营']]; RT.KINDS.haven = 8;

  // ================================================================ the island ==
  // The sea on every side: a beach on the left, a cove with the jetty in front, rocks behind the den and out in the water. Three ways lead inland: over the hill with the lookout, between two thickets, past the captives
  RT.stackTop = b => -0.17 + b[4] * 0.97;       // how high the turf on a rock in the sea lies [x, z, rx, rz, height]
  RT.MAKE.haven = (q, r, B) => {
    const p = [r(0, 6), r(0, 6), r(0, 6)], xl = r(-1.4, 1.6), zl = r(-7.8, -6.8), xv = r(-2.6, -0.6), zv = r(7.6, 8.4), jx = r(13.2, 14.6), n = q.n || 2, bump = (x, a, b, w) => sm((x - a) / w) * sm((b - x) / w);
    const west = z => -25.3 + 0.5 * sin(z * 0.42 + p[0]) + 0.28 * sin(z * 0.95 + p[1]) + 4.6 * sm((abs(z + 0.6) - 9.5) / 8), south = x => 13.0 + 0.45 * sin(x * 0.4 + p[1]) + 0.25 * sin(x * 0.9 + p[2]) - 3.0 * bump(x, 6.2, 21.5, 3.2), north = x => 15.6 + 0.6 * sin(x * 0.33 + p[2]) + 0.3 * sin(x * 0.8 + p[0]), east = z => 29.5 + 1.2 * sin(z * 0.3 + p[1]);
    const inland = (x, z) => min(x - west(z), south(x) - z, z + north(x), east(z) - x); B.water = (x, z) => { const d = -inland(x, z); return d <= 0 ? 0 : 0.32 * sm(d / 1.0) + 0.95 * sm((d - 1.3) / 1.5); }; B.deep = 1; B.isle = inland;
    B.places = [[xl, zl, 2.1], [xv, zv, 2.0]]; B.hills.push([xl, zl - 0.6, r(4.4, 5.2), r(1.15, 1.45), 0.34], [r(9.5, 11), r(3.4, 4.4), 2.8, r(0.35, 0.55), 0.3], [-r(9.5, 11.5), r(4.6, 6), 3.0, r(0.3, 0.5), 0.3]);
    // ---- rock: two outcrops that part the three ways, the cliff behind the den, needles in the sea (tall ones only where they stand behind the battle)
    const rid = v => 1 - abs(sin(v)), out = [[-6.4, -4.0, 1.5, 1.0, 1.3], [r(-6.6, -5.8), r(3.4, 4.0), 1.35, 1.0, 1.0], [r(6.2, 6.8), -5.6, 1.25, 1.1, 1.5], [r(6.6, 7.4), r(5.2, 5.8), 1.2, 0.9, 1.0]], sea = []; for (const s of [-1, 1]) for (let i = 0; i < (s < 0 ? 9 : 4); i++) { const x = r(-31, 31), z = s * r(21.5, s < 0 ? 31 : 27), far = z * B.s < 0; sea.push([x, z, r(0.9, 1.9), r(0.8, 1.5), far ? r(2.2, 6.2) : r(0.6, 1.0)]); } for (let i = 0; i < 3; i++) sea.push([-r(31, 34), r(-15, 13), r(0.8, 1.3), r(0.8, 1.2), r(1.2, 2.6)]);
    const needle = (x, z, L, k) => { let h = 0; for (const b of L) { const u = hypot((x - b[0]) / b[2], (z - b[1]) / b[3]) + 0.13 * sin(x * 2.3 + z * 3.1 + p[1]); if (u < 1) h = max(h, b[4] * sm((1 - u) / k) * (0.72 + 0.28 * rid(x * 1.1 + z * 0.7 + p[2]))); } return h; };
    // under each rock in the sea a shoal just below the water, so that waves break round it; the rock itself is a body of its own (RT.stacks in havenfx.js)
    const shoal = (x, z) => { let h = 0; for (const b of sea) { const X = (x - b[0]) / b[2], Z = (z - b[1]) / b[3], l = hypot(X, Z); if (l > 2.2) continue; const a = Math.atan2(Z, X), f = b[0] * 1.7 + b[1] * 2.9; h = max(h, 1.02 * sm((1.75 + 0.3 * sin(2 * a + f) + 0.2 * sin(5 * a + f * 2) - l) / 0.7)); } return h; };
    const cliff = (x, z) => { const u = (x - 26.3 - 0.5 * sin(z * 0.8 + p[0])) / 1.7; if (u <= 0 || x > east(z) - 0.2) return 0; const e = sm((13.0 - abs(z + 1.4)) / 3); return sm(u) * e * (z * B.s > 3 ? 1.7 : 3.5) * (0.62 + 0.30 * rid(z * 0.7 + p[1]) + 0.16 * rid(x * 1.3 + z * 0.9)); };
    B.rock = (x, z) => max(needle(x, z, out, 0.55), shoal(x, z), cliff(x, z)); B.cliff = 1; B.rimK = 0; for (const o of sea) if (o[4] > 3 && r() < 0.7) B.tops.push([o[0], o[1], r(0.8, 1.2)]); for (const o of out) for (let i = 0; i < 5; i++) { const a = r(0, 6.28), l = r(1.05, 1.5); B.stone(o[0] + cos(a) * o[2] * l, o[1] + sin(a) * o[3] * l, r(0.14, 0.3)); }
    B.scree = (x, z) => { let g = 0; for (const o of out) g = max(g, 1.2 - hypot(x - o[0], z - o[1]) / 2.6); return max(g, (x - 24.6) / 2.4); };
    B.woods.push([r(4.6, 5.4), r(2.2, 2.8), 2.0], [r(5.4, 6.2), r(-2.9, -2.4), 1.8], [-r(9.6, 10.6), r(-10.8, -9.8), 2.2], [r(9.6, 10.8), r(-11.4, -10.4), 2.3], [-r(9.4, 10.4), r(9.4, 10.2), 1.8]);
    B.roads.push([[-21, -0.6], [-12, -0.9], [-4, 0.2], [2, -0.2], [9, 0.2], [17, -0.6], [21, -0.6]], [[-18, -2.4], [-10, zl + 1.2], [xl - 3, zl + 0.8], [xl, zl + 0.2]], [[xl + 1, zl + 0.4], [9, -7.6], [13.5, -5.6], [17, -2.6]], [[-18, 1.4], [-11, zv - 1.6], [xv - 1.4, zv]], [[xv + 1.4, zv], [6, 8.4], [11, 7.4], [15, 4.6], [17.5, 1.4]], [[jx, 9.4], [jx - 0.4, 6.2]]);
    // ---- the jetty and what lies at it; the ships of the landing
    const js = south(jx), l = 0.92; B.decks.push([jx, js + 1.9, 1, 2.6, 0.72]); B.ships = [[jx + 2.35, js + 2.5, l, PI / 2 + 0.05, 1], [jx - 2.35, js + 3.1, l * 0.86, PI / 2 - 0.08, 1], [jx + 7.4, js + 5.4, l * 0.96, 0.25, 1], [jx - 8.6, js + 5.6, l * 0.8, -0.3, 1]].slice(0, max(2, min(4, n))); B.jetty = [jx, js]; B.own = [[-27.6, -0.4, 0.80, 0.02], [-27.2, -8.0, 0.66, 0.12], [-26.6, 7.6, 0.70, -0.14], [-31.4, 3.6, 0.90, 0.2]];
    B.pen = [xv, zv + 3.1, 2.02, 0.92];       // the captives' bars are solid: nobody walks through them
    B.house(xv - 3.5, zv - 1.7, 0, 0); B.house(xv + 3.6, zv - 1.5, 0, 0); B.house(xv - 4.2, zv + 1.5, 1, 0); B.thing(xv + 2.3, zv - 2.2, 'crates', 0.05); B.thing(xv + 4.6, zv + 0.6, 'sacks', 0.06); B.thing(jx - 1.6, js - 1.4, 'crates', 0.055); B.thing(jx + 1.7, js - 1.7, 'sacks', 0.06); B.thing(jx + 2.5, js - 1.2, 'crates', 0.045); B.boats.push([jx - 5.2, js - 0.5, 0.32, 0.5, 0]);
    // the two camps: on the beach tents and a ship with its bow on the sand, on the other side the hall of the chief with its loot, behind a palisade that leaves three gaps
    B.camp = (e, c0, c, b) => { if (!e) { for (const [x, z, a] of RT.HV.beach) c(c0.x + x, c0.z + z, a); c(-24.5, -0.4, 0.62); c(-25.4, -0.4, 0.8); return; } b(c0.x + 3.0, c0.z - 0.2, 1.30, 0.92, 1.6); for (const [x, z, a] of RT.HV.den) c(c0.x + x, c0.z + z, a); for (const [x0, z0, x1, z1] of RT.HV.pale) if (abs(x0 - x1) < 0.2) b(c0.x + x0, c0.z + (z0 + z1) / 2, 0.14, abs(z1 - z0) / 2 + 0.1, 0.8); else b(c0.x + (x0 + x1) / 2, c0.z + z0, abs(x1 - x0) / 2 + 0.1, 0.14, 0.8); };
    B.ways = { wings: [zl, zv], row: [-5.0, 4.0], line: 7, guard: () => zv - 1.2 }; B.look = { drum: [xl, zl - 2.4, 8], village: [xv, zv, 10], wood: [5.4, 1.4, 9] }; B.rim = () => 0; B.sands = (x, z) => max(sm((west(z) + 7.4 - x) / 3.4), sm((3.0 - inland(x, z)) / 1.8)); B.coast = null; B.loose = [6, 9, 70]; B.lush = q.dry < 0.3 ? 1 : 0;
    B.end = P1 => {
      const [D, V] = P1.places, s = P1.flip; Object.assign(D, { held: 1 }); Object.assign(V, { held: 1, only: 0, folk: HV.folk, every: HV.every, door: [V.x, V.z + 1.75 * s] }); P1.den = { jetty: [jx, js * s], n, out: s }; P1.ships = B.ships.map(b => [b[0], b[1] * s, b[2], b[3] * s, b[4]]); P1.own = B.own.map(b => [b[0], b[1] * s, b[2], b[3] * s]); P1.isle = (x, z) => inland(x, z * s); P1.stacks = sea.map(b => [b[0], b[1] * s, b[2], b[3], b[4]]); P1.stony = [out[0][0], out[0][1] * s]; P1.grassy = [-10, 0]; for (const t of P1.tops) { const b = P1.stacks.find(b => b[0] === t[0] && b[1] === t[1]); if (b) t[5] = RT.stackTop(b) - 0.04; }
      const tuft = P1.tufts; for (let i = 0; i < 60; i++) { const a = r(-24, 27), e = r() < 0.5 ? south(a) - r(0.2, 1.2) : -north(a) + r(0.2, 1.2); if (abs(a - jx) > 2 && inland(a, e) > 0) tuft.push([a, e * s, r(0.4, 0.7), q.dry > 0.35 ? 19 : 8]); }
    };
  };
  // round the middle of the camps [dx, dz, how wide]: tents and gear on the beach; tents, tables and loot round the hall; the pieces of the palisade
  HV.beach = [[-2.3, -3.0, 0.70], [-2.7, 2.9, 0.70], [0.1, -4.0, 0.67], [0.4, 3.3, 0.67], [-1.3, -1.9, 0.22], [-1.3, 2.1, 0.22], [-3.5, 1.7, 0.16], [1.1, 3.0, 0.14], [-1.2, -0.9, 0.05]]; HV.den = [[0.4, -4.4, 0.74], [2.8, -4.3, 0.74], [0.6, 4.0, 0.74], [3.0, 3.9, 0.70], [1.3, -1.7, 0.20], [1.3, 1.7, 0.20], [2.2, 2.3, 0.18], [1.2, -0.9, 0.05]]; HV.pale = [[-3.6, -7.0, -3.6, -3.4], [-3.6, 2.6, -3.6, 5.8]];

  // ================================================================ who stands where ==
  const DUTY = ['den', 'look', 'wood', 'pen', 'den', 'wood', 'look', 'pen'];
  RT.haven = gens => {
    const L = gens.slice().sort((a, b) => (b.lead ? 1 : 0) - (a.lead ? 1 : 0)), [D, V] = F.places, C = F.places[3], W = F.traps.filter(w => w[0] > 2 && abs(w[1]) < 6).sort((a, b) => a[0] - b[0]), n = {}; RT.POST = {};
    for (const g of Object.values(RT.byId || {})) if (g.side === 1 && RT.HEROES[g.id]) RT.HEROES[g.id] = Object.assign({}, RT.HEROES[g.id], { horse: 0 });   // seafarers fight on foot, their captains too
    return L.map((g, i) => { const k = DUTY[i % DUTY.length], j = n[k] = (n[k] || 0) + 1, w = W[(j - 1) % max(1, W.length)] || [6, 0]; RT.POST[g.id] = k === 'wood' && g.troop === 'horse' ? 'den' : k; const at = RT.POST[g.id] === 'look' ? [D.x + 0.4, D.z + (j - 1) * 1.6] : k === 'pen' ? [V.x + 0.5, V.z + (j - 1) * 1.4] : RT.POST[g.id] === 'wood' ? [w[0] + 0.3, w[1]] : [C.x - 2.2, C.z + [0, 3.0, -3.0, 5.2][(j - 1) % 4]]; return [g, at]; });
  };
  const roles = P.roles; P.roles = function (A, s, mine) {
    if (!F.den || s !== 1) return roles.call(this, A, s, mine); const [D, V, , C] = this.F.places, t = this.t, R = A.role = {}; A.plan = 5; A.trap = []; A.hv = 1; const W = F.traps.filter(w => w[0] > 2 && abs(w[1]) < 6).sort((a, b) => a[0] - b[0]); let w = 0;
    for (const q of mine) { const k = (RT.POST || {})[q.G.id] || 'den'; if (k === 'wood' && W.length) { A.trap.push({ g: q.G.i, w: W[w++ % W.length], o: 0 }); continue; } const way = k === 'look' ? [D.x + 0.4, D.z] : k === 'pen' ? [V.x + 0.5, V.z] : [q.x, q.z]; R[q.G.i] = { k: 0, way: [way], near: k === 'den' ? 7.5 : 6, stay: k === 'den' ? 0 : 1, till: t + (k === 'den' ? HV.rest : 150), over: k === 'look' ? () => D.own === 0 : k === 'pen' ? () => V.own === 0 : () => D.own !== 1 && V.own !== 1 }; }
  };
  // what the game wants to know besides who won
  const more = RT.more; RT.more = S => { const o = more ? more(S) : {}; if (F.den && S.F) { o.freed = S.F.places[1].own === 0 ? 1 : 0; o.burnt = S.F.burnt[1] ? 1 : 0; o.sail = S.F.sail > 0 ? 1 : 0; } return o; };
  // the ships at sea: called by the signal of the lookout, at the jetty a little later
  const reserve = P.reserve; P.reserve = function () {
    if (!F.den) return reserve.call(this); const M = this.F, L = RT.FRES[1], D = M.places[0]; if (M.res[1] >= L.length || M.burnt[1]) return; if (M.sail === undefined) { if (D.own === 0) { M.res[1] = L.length; M.sail = -1; this.ev.push({ k: 'nosail', x: D.x, z: D.z }); return; } if (this.t < HV.signal || D.own !== 1) return; M.sail = this.t; this.ev.push({ k: 'sail', x: D.x, z: D.z }); return; } if (this.t < M.sail + HV.sail) return;
    const [x, z] = F.den.jetty, s = F.den.out; for (const q of L.slice(M.res[1])) { const p = this.free(x + (M.res[1] - (L.length - 1) / 2) * 2.4, z - s * 1.4, 0, q[2] === 'horse'), G = this.addGeneral({ id: q[1], side: 1, x: p[0], z: p[1], yaw: -PI / 2, troop: q[2], form: q[3] }); if (this.gens.every(g => g === G || g.side !== 1 || g.auto)) G.auto = 1; this.order(G.list, { t: 'amove', x: x - 1.5, z: z - s * 4.4, face: -PI / 2 }); M.res[1]++; this.ev.push({ k: 'reserve', g: G.i, side: 1, x: p[0], z: p[1], ship: 1 }); }
  };
})();
