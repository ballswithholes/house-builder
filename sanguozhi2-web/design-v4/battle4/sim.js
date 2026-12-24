'use strict';
/* ==========================================================================
   Battle, third version - the rules of the field, soldier by soldier. No pictures in here: also runs in node (test.js).
   Unit of length = 1 (2.5 metres; a man is 0.72 high). 30 steps a second.
     const S = new RT.Sim(world)       world: { x0, z0, w, h, solid(x, z), cost(x, z), y(x, z), ways: [{ x, z, r, hp, k }], goal: { x, z, r }, posts }
     S.addGeneral({ id, side, x, z, yaw, troop, n, wall })      a general and up to ten soldiers of 1000 men each
     S.order(ids, { t: move | amove | attack | stop | hold | gather, x, z, face, tgt })     S.step()     S.ev = what happened (for sparks and sounds)
   ========================================================================== */
(function () {
  const RT = (typeof window !== 'undefined' ? window : globalThis).RT = (typeof window !== 'undefined' ? window : globalThis).RT || {}, { sin, cos, abs, min, max, hypot, atan2, sqrt, floor, PI, round, exp } = Math;
  const cl = (v, a, b) => (v < a ? a : v > b ? b : v), wrap = a => { a = (a + PI) % (2 * PI); return a < 0 ? a + PI : a - PI; }, DT = 1 / 30, CS = 0.25, FAST = 1.15, GR = 7.2 * FAST * FAST;
  // where a flying thing is t seconds after it left
  const flight = RT.flight = (s, t, o) => { o[0] = s.p0[0] + s.v[0] * t; o[1] = s.p0[1] + s.v[1] * t - s.g * t * t / 2; o[2] = s.p0[2] + s.v[2] * t; return o; };
  RT.FS = 0.40;                                                 // metres -> units
  const FOOT = { r: 0.17, walk: 0.62, run: 1.75, acc: 4.6, dec: 6.0, turn: 8.5, mass: 1 }, HORSE = { r: 0.26, len: 0.32, walk: 0.85, run: 3.30, acc: 1.9, dec: 3.0, turn: 2.7, mass: 3.4 };
  // what a weapon does: reach from middle to middle beyond both bodies, damage, pause between blows (seconds)
  const ROLE = { spear: { reach: 0.62, dmg: 150, cd: 0.95 }, glaive: { reach: 0.66, dmg: 165, cd: 0.95 }, sword: { reach: 0.40, dmg: 150, cd: 0.75, block: 0.38 }, dual: { reach: 0.40, dmg: 115, cd: 0.80 }, bow: { reach: 0.34, dmg: 70, cd: 1.0, far: 7.6, shot: 120 }, fan: { reach: 0.34, dmg: 60, cd: 1.8, far: 6.0, shot: 150 } };
  const GEN = { hp: 5200, dmg: 2.3, cd: 0.72 }; RT.FORMS = ['line', 'column', 'wedge', 'square', 'ring'];
  // places round a leader at (0, 0), looking to +z; x to the left. n places in the order in which they are filled
  RT.slots = (form, n, sx, sz, lead) => { const P = []; if (form === 'line') { for (let r = 0; P.length < n; r++) { const k = r ? min(4, 99) : 6, odd = r % 2; for (let i = 0; i < (odd ? k + 1 : k) && P.length < n; i++) { const j = odd ? (i % 2 ? 1 : -1) * ceilHalf(i) : (i % 2 ? -1 : 1) * (floor(i / 2) + 1); P.push([j * sx, -r * sz]); } } } else if (form === 'column') for (let i = 0; P.length < n; i++) P.push([(i % 2 ? -0.5 : 0.5) * sx, -(floor(i / 2) + 1) * sz]); else if (form === 'wedge') for (let r = 1; P.length < n; r++) for (let i = 0; i <= r && P.length < n; i++) P.push([(i % 2 ? -1 : 1) * (r / 2 - floor(i / 2)) * sx * 1.05, -r * sz * 0.82]); else if (form === 'square') { const c = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [-2, 0], [2, 1], [-2, 1], [2, -1], [-2, -1], [0, -2], [1, -2], [-1, -2], [0, 2]]; for (let i = 0; i < n; i++) P.push([c[i % 18][0] * sx, c[i % 18][1] * sz * 0.95 - floor(i / 18) * 4 * sz]); } else { let k = 0; for (let r = 1; k < n; r++) { const m = min(n - k, 10 * r), R = max(1.0, m * max(sx, sz * 0.75) / (2 * PI)) * (r > 1 ? r * 0.8 : 1); for (let i = 0; i < m; i++, k++) { const a = i / m * 2 * PI; P.push([sin(a) * R, cos(a) * R]); } } } return P; };
  const ceilHalf = i => (i + 1) >> 1;

  class Heap { constructor() { this.k = []; this.v = []; } push(k, v) { const K = this.k, V = this.v; let i = K.length; K.push(k); V.push(v); while (i) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; } pop() { const K = this.k, V = this.v, r = V[0], k = K.pop(), v = V.pop(), n = K.length; this.top = K[0]; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c; } K[i] = k; V[i] = v; } return r; } }

  class Sim {
    constructor(W, o) {
      o = o || {}; this.W = W; this.t = 0; this.n = 0; this.units = []; this.gens = []; this.ev = []; this.shots = []; this.eng = []; this.duels = []; this.drops = []; this.fires = []; this.over = null; this.seed = o.seed || 1; this.hard = o.hard || 0.66; this.aiSide = o.ai === undefined ? 1 : o.ai; this.ways = W.ways.map(w => Object.assign({ hp0: w.hp, open: 0 }, w));
      const nx = this.nx = Math.ceil(W.w / CS), nz = this.nz = Math.ceil(W.h / CS), N = nx * nz; this.sol = new Uint8Array(N); this.cost = new Uint8Array(N); this.base = new Uint8Array(N); this.near = new Uint8Array(N);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = W.x0 + (i + 0.5) * CS, z = W.z0 + (j + 0.5) * CS, k = j * nx + i; this.base[k] = i < 1 || j < 1 || i >= nx - 1 || j >= nz - 1 || W.solid(x, z) ? 1 : 0; this.cost[k] = cl(round(10 * (W.cost ? W.cost(x, z) : 1)), 6, 60); } this.regrid();
    }
    rnd() { this.seed = (this.seed + 0x6D2B79F5) | 0; let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
    // walls and closed ways; "near" = steps to the next wall, so that people keep a little away from it
    regrid() { const { nx, nz, W } = this; this.sol.set(this.base); for (const w of this.ways) { const a = floor((w.x - 0.55 - W.x0) / CS), b = floor((w.x + 0.55 - W.x0) / CS), c = floor((w.z - w.r - W.z0) / CS), d = floor((w.z + w.r - W.z0) / CS); for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) this.sol[j * nx + i] = w.open ? 0 : 1; } const D = this.near; for (let k = 0; k < D.length; k++) D[k] = this.sol[k] ? 0 : 9; for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) { const k = j * nx + i; D[k] = min(D[k], D[k - 1] + 1, D[k - nx] + 1, D[k - nx - 1] + 1, D[k - nx + 1] + 1); } for (let j = nz - 2; j > 0; j--) for (let i = nx - 2; i > 0; i--) { const k = j * nx + i; D[k] = min(D[k], D[k + 1] + 1, D[k + nx] + 1, D[k + nx + 1] + 1, D[k + nx - 1] + 1); } this.fields = new Map(); this.ver = (this.ver || 0) + 1; }
    cell(x, z) { return cl(floor((z - this.W.z0) / CS), 0, this.nz - 1) * this.nx + cl(floor((x - this.W.x0) / CS), 0, this.nx - 1); }
    wall(x, z) { return this.sol[this.cell(x, z)]; }
    // can one walk straight from a to b?
    clear(ax, az, bx, bz, fat) { const d = hypot(bx - ax, bz - az), n = Math.ceil(d / 0.16); if (!n) return true; for (let i = 1; i <= n; i++) { const t = i / n, k = this.cell(ax + (bx - ax) * t, az + (bz - az) * t); if (this.sol[k] || fat && i < n && this.near[k] < fat) return false; } return true; }
    free(x, z) { let k = this.cell(x, z); if (!this.sol[k] && this.near[k] > 1) return [x, z]; for (let r = 1; r < 16; r++) { let b = null, bd = 1e9; for (let a = 0; a < 20; a++) { const X = x + cos(a / 20 * 2 * PI) * r * CS, Z = z + sin(a / 20 * 2 * PI) * r * CS, c = this.cell(X, Z); if (!this.sol[c] && this.near[c] > 1) { const d = hypot(X - x, Z - z); if (d < bd) { bd = d; b = [X, Z]; } } } if (b) return b; } return [x, z]; }
    // way to a goal from everywhere: distances from the goal, kept as long as somebody uses them
    field(x, z) {
      const [fx, fz] = this.free(x, z), g = this.cell(fx, fz), have = this.fields.get(g); if (have) { have.used = this.t; return have; } if (this.budget <= 0) return null; this.budget--; const { nx, sol, cost, near } = this, D = new Float32Array(sol.length).fill(1e9), H = new Heap(); D[g] = 0; H.push(0, g); const N = [1, -1, nx, -nx, nx + 1, nx - 1, -nx + 1, -nx - 1], L = [1, 1, 1, 1, 1.4142, 1.4142, 1.4142, 1.4142];
      while (H.k.length) { const d = H.k[0], k = H.pop(); if (d > D[k]) continue; for (let i = 0; i < 8; i++) { const q = k + N[i]; if (sol[q]) continue; if (i > 3 && (sol[k + (i & 1 ? -1 : 1)] || sol[k + (i < 6 ? nx : -nx)])) continue; const m = near[q], e = Math.fround(d + L[i] * cost[q] * 0.1 * (m < 2 ? 3.2 : m < 3 ? 1.6 : 1)); if (e < D[q]) { D[q] = e; H.push(e, q); } } }
      const f = { D, x: fx, z: fz, g, used: this.t }; this.fields.set(g, f); if (this.fields.size > 40) { let o = null; for (const [k, v] of this.fields) if (!o || v.used < o[1].used) o = [k, v]; this.fields.delete(o[0]); } return f;
    }
    // steps to the goal from here; more than 1e8 = no way at all
    dist(u, f) { let k = this.cell(u.x, u.z), d = f.D[k]; if (d > 1e8) for (const q of [1, -1, this.nx, -this.nx]) d = min(d, f.D[k + q]); return d; }
    // next point to walk to: as far along the way as one can see
    aim(u, f) { const { nx, sol, W } = this, N = [1, -1, nx, -nx, nx + 1, nx - 1, -nx + 1, -nx - 1], D = f.D; let k = this.cell(u.x, u.z), bx = f.x, bz = f.z, ok = 0; if (D[k] > 1e8) { const q = this.free(u.x, u.z); return q; } for (let s = 0; s < 26; s++) { let b = k, bd = D[k]; for (const d of N) if (!sol[k + d] && D[k + d] < bd) { bd = D[k + d]; b = k + d; } if (b === k) break; k = b; if (s % 3 === 2 || D[k] === 0) { const x = W.x0 + (k % nx + 0.5) * CS, z = W.z0 + (floor(k / nx) + 0.5) * CS; if (s < 3 || this.clear(u.x, u.z, x, z, 2)) { bx = x; bz = z; ok = 1; } else break; } if (D[k] === 0) break; } if (!ok) { bx = W.x0 + (k % nx + 0.5) * CS; bz = W.z0 + (floor(k / nx) + 0.5) * CS; } return [bx, bz]; }

    // ================================================================ who takes part ==
    addGeneral(o) {
      const H = o.hero || (RT.HEROES && RT.HEROES[o.id]) || { role: 'sword' }, T = (RT.TROOPS && RT.TROOPS[o.troop]) || { role: 'sword' }, g = this.gens.length, G = { id: o.id, i: g, side: o.side, troop: o.troop, form: o.form || 'line', list: [], hero: H, wall: !!o.wall, post: [o.x, o.z], yaw: o.yaw }; this.gens.push(G);
      const mk = (gen, role, mount, x, z, i) => { const B = mount ? HORSE : FOOT, R = ROLE[role], u = { i: this.units.length, side: o.side, g, gen: gen ? 1 : 0, k: i, role, mount: mount ? 1 : 0, B, R, x, z, px: x, pz: z, y: 0, yaw: o.yaw, pyaw: o.yaw, v: 0, vx: 0, vz: 0, om: 0, r: B.r * (gen ? 1.12 : 1), hp: gen ? GEN.hp : 1000, hp0: gen ? GEN.hp : 1000, dmg: R.dmg * (gen ? GEN.dmg : 1), cd: this.rnd() * 0.8, on: 1, ord: { t: 'idle' }, px0: x, pz0: z, face: o.yaw, tgt: -1, at: 0, atk: 0, think: this.rnd() * 0.3, seed: this.rnd(), ax: x, az: z, stun: 0, down: 0, chg: 0, foes: 0, wall: 0, run: B.run * (gen ? 1.06 : 0.95 + this.rnd() * 0.10) }; this.units.push(u); G.list.push(u.i); return u; };
      G.lead = mk(1, H.role, H.horse && !o.wall, o.x, o.z, 0).i; const n = o.n === undefined ? 10 : o.n, sp = this.space(G); RT.slots(G.form, n, sp[0], sp[1]).forEach((p, i) => { const s = sin(o.yaw), c = cos(o.yaw); let x = o.x + p[0] * c + p[1] * s, z = o.z - p[0] * s + p[1] * c; if (!o.wall) [x, z] = this.free(x, z); mk(0, T.role, T.mount, x, z, i + 1); });
      if (o.wall) G.list.forEach((id, i) => { const q = o.wall[i % o.wall.length], u = this.units[id]; u.x = u.px = u.px0 = q[0]; u.z = u.pz = u.pz0 = q[2]; u.wall = q[1]; u.ord = { t: 'hold' }; }); return G;
    }
    space(G) { return G.list.some(i => this.units[i].mount) || RT.TROOPS && RT.TROOPS[G.troop] && RT.TROOPS[G.troop].mount ? [0.84, 1.34] : [0.56, 0.60]; }
    alive(G) { return G.list.filter(i => this.units[i].on); }

    // ================================================================ orders ==
    // where everybody stands: a block for each general, blocks side by side, near ones first so that nobody crosses
    plan(ids, x, z, face, o) {
      o = o || {}; const U = this.units, by = new Map(), out = []; for (const i of ids) { const u = U[i]; if (!u.on || u.wall) continue; let b = by.get(u.g); if (!b) by.set(u.g, b = []); b.push(u); } if (!by.size) return out; const s = sin(face), c = cos(face), lat = u => (u.x - x) * c - (u.z - z) * s, B = [];
      for (const [g, list] of by) { const G = this.gens[g], lead = list.find(u => u.gen), men = list.filter(u => !u.gen), m = list.some(u => u.mount), sx = (m ? 0.84 : 0.56) * (o.loose || 1), sz = (m ? 1.34 : 0.60) * (o.loose || 1); let P = RT.slots(o.form || G.form, lead ? men.length : men.length - 1, sx, sz); P = P.slice(); if (!lead) P.unshift([0, 0]); let lo = 0, hi = 0, bk = 0, fr = 0; for (const p of P) { lo = min(lo, p[0]); hi = max(hi, p[0]); bk = min(bk, p[1]); fr = max(fr, p[1]); } B.push({ G, lead, men, P, lo, hi, bk, fr, w: hi - lo + (m ? 1.1 : 0.9), m: list.reduce((a, u) => a + lat(u), 0) / list.length, bow: men.length && men[0].R.far ? 1 : 0 }); }
      B.sort((a, b) => a.m - b.m); const row = B.length > 2 && o.rows !== 1 ? [B.filter(b => !b.bow), B.filter(b => b.bow)].filter(r => r.length) : [B], lines = []; for (const r of row) { let l = [], w = 0; for (const b of r) { if (l.length && w + b.w > (o.width || 15)) { lines.push(l); l = []; w = 0; } l.push(b); w += b.w; } lines.push(l); } let zz = 0;
      for (const l of lines) { const tot = l.reduce((a, b) => a + b.w, 0); let xx = -tot / 2, dep = 0; for (const b of l) { const mx = xx + b.w / 2 - (b.lo + b.hi) / 2; xx += b.w; dep = max(dep, b.fr - b.bk + 0.9); const wp = p => { const a = mx + p[0], d = zz + p[1] - (lines.length > 1 ? b.fr : 0); return this.free(x + a * c + d * s, z - a * s + d * c); }, pl = []; if (b.lead) pl.push([b.lead, wp([0, 0])]); const sl = b.P.map(wp), men = b.men, as = men.map((_, i) => i); // give each man a place, then swap while that shortens the ways
            men.sort((p, q) => lat(p) - lat(q)); const so = sl.map((q, i) => [i, (q[0] - x) * c - (q[1] - z) * s]).sort((p, q) => p[1] - q[1]).map(q => q[0]); men.forEach((_, i) => (as[i] = so[i])); const D = (u, q) => (u.x - q[0]) ** 2 + (u.z - q[1]) ** 2; for (let r = 0; r < 4; r++) for (let i = 0; i < men.length; i++) for (let j = i + 1; j < men.length; j++) if (D(men[i], sl[as[j]]) + D(men[j], sl[as[i]]) < D(men[i], sl[as[i]]) + D(men[j], sl[as[j]]) - 1e-6) { const q = as[i]; as[i] = as[j]; as[j] = q; } men.forEach((u, i) => pl.push([u, sl[as[i]]])); for (const [u, q] of pl) out.push([u, q[0], q[1]]); } zz -= dep; }
      return out;
    }
    order(ids, o) {
      const U = this.units; ids = ids.filter(i => U[i] && U[i].on); if (!ids.length) return []; if (o.t === 'stop' || o.t === 'hold') { for (const i of ids) { const u = U[i]; if (u.duel) this.part(u.duel); u.out = null; u.chg = 0; u.pass = 0; u.ord = { t: o.t === 'stop' ? 'idle' : 'hold' }; u.px0 = u.x; u.pz0 = u.z; u.face = u.yaw; u.tgt = -1; u.f = null; } return []; }
      if (o.t === 'attack') { const t = o.way === undefined ? U[o.tgt] : null; for (const i of ids) { const u = U[i]; if (u.wall && !u.R.far) continue; if (u.duel && u.tgt !== o.tgt) this.part(u.duel); u.ord = o.way === undefined ? { t: 'attack', tgt: o.tgt } : { t: 'break', way: o.way }; u.bd = 1e9; u.bt = 0; u.wait = 0; u.out = null; u.tgt = o.way === undefined ? o.tgt : -1; u.f = null; u.think = 0; } if (o.way !== undefined) this.manRam(o.way, U[ids[0]].side, ids); return []; }
      if (o.t === 'gather') { const done = []; for (const g of new Set(ids.map(i => U[i].g))) { const G = this.gens[g], L = U[G.lead], a = this.alive(G).filter(i => !U[i].duel); if (!L.on || G.wall || !a.length) continue; const near = L.v > 0.3 ? [L.x + sin(L.yaw) * L.v * 0.6, L.z + cos(L.yaw) * L.v * 0.6] : [L.x, L.z]; done.push(...this.order(a, { t: 'move', x: near[0], z: near[1], face: L.yaw, form: o.form, keep: 1 })); } return done; }
      let cx = 0, cz = 0; for (const i of ids) { cx += U[i].x; cz += U[i].z; } cx /= ids.length; cz /= ids.length; const face = o.face === undefined ? atan2(o.x - cx, o.z - cz) : o.face, P = this.plan(ids, o.x, o.z, face, o); let far = 0; for (const p of P) { p[3] = hypot(p[1] - p[0].x, p[2] - p[0].z); far += p[3] / P.length; }
      const slow = P.length > 1 ? P.reduce((a, p) => min(a, p[0].run), 9) : 9; for (const [u, x, z, d] of P) { if (u.duel) this.part(u.duel); u.bd = 1e9; u.bt = 0; u.wait = 0; u.out = null; u.pass = 0; u.ord = { t: o.t === 'amove' ? 'amove' : 'move' }; u.gx = x; u.gz = z; u.px0 = x; u.pz0 = z; u.face = face; u.tgt = -1; u.pace = min(u.run, max(slow * 1.12, u.gen ? slow : 0)) * cl(d / max(0.6, far), 0.72, 1.12); if (u.pace > u.run) u.pace = u.run; if (o.keep) u.pace = u.run; u.f = null; u.goal = [o.x, o.z]; u.think = 0; u.chg = 0; }
      return P;
    }

    // ================================================================ one step ==
    step() {
      this.t += DT; this.n++; this.budget = 3; const U = this.units; if (this.n % 6 === 0) this.count(); this.hash();
      for (const u of U) { u.px = u.x; u.pz = u.z; u.pyaw = u.yaw; if (u.on) this.act(u); else if (u.dead < 30) { u.dead += DT; if (u.dead < 1.6 && (u.kx || u.kz || u.hy > 0)) this.tumble(u); } }
      this.push(); this.fightStep(); for (const s of this.shots) if (!s.done) { s.t += DT; if (!s.cast) this.fly(s); else if (s.t >= s.T) this.land(s); } if (this.n % 30 === 0) this.shots = this.shots.filter(s => !s.done);
      if (this.n % 45 === 0) this.brain(); if (this.n % 15 === 0) this.judge(); return this.ev;
    }
    hash() { const M = this.map = new Map(); for (const u of this.units) if (u.on && !u.wall) { const k = floor(u.x) * 1024 + floor(u.z); let l = M.get(k); if (!l) M.set(k, l = []); l.push(u); } }
    around(x, z, r, fn) { const a = floor(x - r), b = floor(x + r), c = floor(z - r), d = floor(z + r); for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const l = this.map.get(i * 1024 + j); if (l) for (const u of l) fn(u); } }
    count() { for (const u of this.units) u.foes = 0; for (const u of this.units) if (u.on && u.tgt >= 0 && !u.R.far) this.units[u.tgt].foes++; }
    // the nearest enemy who is not surrounded yet
    seek(u, r, x, z) { let b = null, bs = 1e9; x = x === undefined ? u.x : x; z = z === undefined ? u.z : z; if (u.R.far) { for (const t of this.units) if (t.on && t.side !== u.side && !t.duel) { const d = hypot(t.x - u.x, t.z - u.z); if (d > r) continue; const s = d + (t.wall ? 2.5 : 0) + (t.gen ? 0.6 : 0) + (t.i * 7 % 5) * 0.22; if (s < bs) { bs = s; b = t; } } return b; }
      this.around(u.x, u.z, r, t => { if (t.side === u.side || t.duel && t.duel !== u.duel) return; const d = hypot(t.x - u.x, t.z - u.z); if (d > r) return; const lim = t.mount ? 6 : 4, s = d + (t.i === u.tgt ? -0.9 : 0) + max(0, t.foes - (t.i === u.tgt ? 1 : 0) - (t.gen ? 3 : 1)) * 0.75 + (t.foes >= lim ? 2 : 0) + (t.down > 0 ? 0.5 : 0) + (u.mount && t.role === 'spear' && !t.mount ? 1.2 : 0); if (s < bs && (d < 0.7 || this.clear(u.x, u.z, t.x, t.z))) { bs = s; b = t; } }); return b; }
    think1(u) {
      const o = u.ord, R = u.R, far = R.far ? R.far * (u.wall ? 1.3 : 1) : 0, t = u.tgt >= 0 ? this.units[u.tgt] : null; if (t && !t.on) { u.tgt = -1; u.chg = 0; if (o.t === 'attack') { u.ord = { t: 'idle' }; u.px0 = u.x; u.pz0 = u.z; u.face = u.yaw; } }
      if (u.duel) { const D = u.duel; u.tgt = D.a === u.i ? D.b : D.a; return; } if (u.ord.t === 'attack') { u.tgt = o.tgt; return; } if (u.ord.t === 'move') { u.tgt = -1; return; }
      if (u.ord.t === 'crew') { const e = this.seek(u, 1.2); u.tgt = e && e.tgt === u.i ? e.i : -1; return; } const rv = this.rival(u); if (rv) { u.tgt = rv.i; return; }
      if (u.ord.t === 'break') { const w = this.ways[o.way]; if (w.open) { this.inside(u, w); return; } const e = this.seek(u, far || (u.mount ? 3.4 : 2.4)); u.tgt = e && !(e.wall && !far) ? e.i : -1; return; }
      if (far) { const e = this.seek(u, u.ord.t === 'amove' ? far * 0.92 : far); u.tgt = e ? e.i : -1; return; }
      const see = u.ord.t === 'hold' ? 1.35 : u.ord.t === 'amove' ? 4.2 : 3.4, e = this.seek(u, see + (u.mount ? 1.2 : 0)), home = hypot(u.x - u.px0, u.z - u.pz0); u.tgt = e && (u.ord.t !== 'idle' || home < 7) ? e.i : -1;
    }
    act(u) {
      if (u.fz > 0) { u.fz -= DT; return; } if (u.vh || u.hy > 0) this.air(u);
      u.think -= DT; if (u.think <= 0) { u.think = 0.22 + this.rnd() * 0.16; this.think1(u); } if (u.cd > 0) u.cd -= DT; if (u.prep > 0) u.prep -= DT; if (u.wait > 0) u.wait -= DT;
      if (u.down > 0) { u.down -= DT; this.move(u, 0, 0, 0, u.yaw); return; } if (u.stun > 0) { u.stun -= DT; this.move(u, 0, 0, 0, u.yaw); return; }
      if (u.at > 0 || u.atk) { if (u.sw) this.swing(u); else { this.blow(u); return; } }
      const o = u.ord, t = u.tgt >= 0 ? this.units[u.tgt] : null; if (t && t.on) { this.fight(u, t); return; } if (u.tw) u.tw *= 0.86; u.chg = 0; u.pass = 0;
      if (o.t === 'crew') { this.crew(u, this.eng[o.e], o.k); return; } if (o.t === 'break') { this.hack(u, this.ways[o.way]); return; } if (u.wall) { this.move(u, 0, 0, 0, u.face); return; }
      if (u.out) { if (!this.away(u)) u.out = null; return; }
      this.post(u);
    }
    // walk to the own place in the formation, and then really stand there
    post(u) {
      const o = u.ord, mv = o.t === 'move' || o.t === 'amove', gx = mv ? u.gx : u.px0, gz = mv ? u.gz : u.pz0, d = hypot(gx - u.x, gz - u.z), rest = () => { u.ord = { t: o.t === 'hold' || o.keep ? 'hold' : 'idle' }; u.px0 = u.x; u.pz0 = u.z; u.ret = 0; u.bt = 0; u.bd = 1e9; };
      if (o.t === 'hold') { this.move(u, 0, 0, 0, u.face); return; }
      if (mv) { if (d < (u.mount ? 0.34 : 0.10) || d < 0.8 && u.bt > 0.45 || d < 2.6 && u.bt > 1.3 || u.bt > 6) { const far = d > 0.34; rest(); if (!far) { u.px0 = gx; u.pz0 = gz; } this.move(u, 0, 0, 0, u.face); return; } }
      else { if (!u.ret && d > (u.mount ? 1.1 : 0.55)) { u.ret = 1; u.bd = 1e9; u.bt = 0; } if (!u.ret || d < (u.mount ? 0.40 : 0.14) || u.bt > 0.9) { if (u.ret && u.bt > 0.9) rest(); u.ret = 0; this.move(u, 0, 0, 0, u.face); return; } }
      this.go(u, gx, gz, d, mv ? u.pace : u.B.walk * 1.5, u.face); this.gain(u, u.dir || !u.f ? d : u.fd);
    }
    // does he get any nearer? bt = seconds without a step forward
    gain(u, m, who) { who = who === undefined ? -1 : who; if (u.bo !== who) { u.bo = who; u.bd = 1e9; u.bt = 0; } if (m < (u.bd === undefined ? 1e9 : u.bd) - 0.05) { u.bd = m; u.bt = 0; } else u.bt = (u.bt || 0) + DT; }
    // go somewhere: straight if one can see it, else along the way round the walls
    go(u, x, z, d, sp, face) {
      u.look = (u.look || 0) - DT; if (u.look <= 0) { u.look = 0.16 + this.rnd() * 0.10; if (d < 7 && this.clear(u.x, u.z, x, z, d > 1 ? 2 : 0)) { u.ax = x; u.az = z; u.dir = 1; u.lost = 0; } else { const g = u.goal && hypot(u.goal[0] - x, u.goal[1] - z) < 9 && (u.ord.t === 'amove' || u.ord.t === 'move') && u.tgt < 0 && d > 4 ? u.goal : [round(x * 1.0), round(z * 1.0)], f = this.field(g[0], g[1]); if (f) { u.fd = this.dist(u, f); u.f = f; if (u.fd > 1e8) { u.lost = 1; u.look = 0.6; this.move(u, 0, 0, 0, face === undefined ? atan2(x - u.x, z - u.z) : face); return; } u.lost = 0; const q = this.aim(u, f); u.ax = q[0]; u.az = q[1]; u.dir = 0; } else if (this.clear(u.x, u.z, x, z)) { u.ax = x; u.az = z; } } }
      if (u.lost) { this.move(u, 0, 0, 0, face === undefined ? atan2(x - u.x, z - u.z) : face); return; }
      const ax = u.dir ? x : u.ax, az = u.dir ? z : u.az, dx = ax - u.x, dz = az - u.z, l = hypot(dx, dz) || 1, stop = sqrt(2 * u.B.dec * 0.75 * max(0, d - 0.04)) * (u.mount && d < 1.6 ? cl(1.2 - abs(wrap(atan2(dx, dz) - u.yaw)), 0.12, 1) : 1); this.move(u, dx / l, dz / l, min(sp, u.dir ? stop : sp), d < 0.55 && !u.mount ? face : undefined);
    }
    // turn, speed up, slow down: a horse only goes where its nose points, a man may side-step when he is slow
    move(u, dx, dz, sp, face) {
      const B = u.B, yaw0 = u.yaw; let want = sp > 0 ? atan2(dx, dz) : face === undefined ? u.yaw : face; if (sp > 0 && face !== undefined && !u.mount && sp < 1.1) want = face; let e = wrap(want - u.yaw); const w = B.turn * (u.mount ? cl(1.15 - u.v / B.run * 0.62, 0.45, 1) : 1), om = cl(e * (u.mount ? 5 : 9), -w, w); u.om += cl(om - u.om, -(u.mount ? 14 : 60) * DT, (u.mount ? 14 : 60) * DT); if (abs(u.om * DT) > abs(e) && u.om * e > 0) u.om = e / DT; u.yaw = wrap(u.yaw + u.om * DT);
      const tight = sp > 0 ? cl(1.25 - abs(wrap(want - u.yaw)) * (u.mount ? 0.95 : 0.75), u.mount ? 0.20 : 0.10, 1) : 1, vt = sp * tight, up = vt > u.v; u.v += cl(vt - u.v, -B.dec * DT, B.acc * DT); if (u.v < 0.01 && !sp) u.v = 0; let vx, vz; if (u.mount || sp <= 0 || face === undefined) { vx = sin(u.yaw) * u.v; vz = cos(u.yaw) * u.v; if (sp <= 0 && !u.mount) { const k = exp(-DT * 9); vx = u.vx * k; vz = u.vz * k; u.v = hypot(vx, vz); } } else { const k = 1 - exp(-DT * 9); vx = u.vx + (dx * sp - u.vx) * k; vz = u.vz + (dz * sp - u.vz) * k; u.v = hypot(vx, vz); }
      u.vx = vx; u.vz = vz; if (u.kx || u.kz) { vx += u.kx; vz += u.kz; const k = exp(-DT * (u.hy > 0 ? 0.4 : 6)); u.kx *= k; u.kz *= k; if (abs(u.kx) + abs(u.kz) < 0.02) u.kx = u.kz = 0; } this.slide(u, vx * DT, vz * DT);
    }
    slide(u, x, z) { if (u.wall) return; const X = u.x + x, Z = u.z + z; if (!this.wall(X, Z)) { u.x = X; u.z = Z; } else if (!this.wall(X, u.z)) u.x = X; else if (!this.wall(u.x, Z)) u.z = Z; else { u.v *= 0.5; if (this.wall(u.x, u.z)) { const q = this.free(u.x, u.z); u.x += (q[0] - u.x) * 0.3; u.z += (q[1] - u.z) * 0.3; } } }
    // nobody stands inside another one: light ones give way to heavy ones, resting friends to walking ones; walkers look ahead and step aside
    push() {
      const U = this.units; for (const u of U) { if (!u.on || u.wall || u.down > 0) continue; let sx = 0, sz = 0; const mu = u.B.mass * (u.at > 0 || u.atk || u.ord.t === 'crew' ? 2.5 : 1) * (u.v > 0.3 ? 1.5 : 1); this.around(u.x, u.z, u.v > 0.4 ? 1.6 : u.mount ? 1.1 : 0.85, t => { if (t === u || t.down > 0) return; let ux = u.x, uz = u.z, tx = t.x, tz = t.z; const ul = u.B.len, tl = t.B.len; if (ul || tl) { const us = sin(u.yaw), uc = cos(u.yaw), ts = sin(t.yaw), tc = cos(t.yaw); for (let q = 0; q < 2; q++) { if (tl) { const k = cl((ux - t.x) * ts + (uz - t.z) * tc, -tl, tl); tx = t.x + ts * k; tz = t.z + tc * k; } if (ul) { const k = cl((tx - u.x) * us + (tz - u.z) * uc, -ul, ul); ux = u.x + us * k; uz = u.z + uc * k; } } } const dx = ux - tx, dz = uz - tz, d = hypot(dx, dz) || 0.001, R = u.r + t.r + (u.side === t.side ? 0.06 : 0.02); if (d < R) { const mt = t.B.mass * (t.at > 0 || t.atk ? 2.5 : 1) * (t.v > 0.3 ? 1.5 : 1), k = (R - d) * mt / (mu + mt) * 0.55; sx += dx / d * k; sz += dz / d * k; } else if (u.v > 0.4 && t.side === u.side) { const f = (-dx * u.vx - dz * u.vz) / u.v; if (f > 0 && f < 1.3 && !(t.v > 0.3 && t.vx * u.vx + t.vz * u.vz > 0)) { const s = (-dx * u.vz + dz * u.vx) / u.v; if (abs(s) < R + 0.05) { const q = (s > 0 ? -1 : 1) * (R + 0.05 - abs(s)) * (1.4 - f) * 0.10; sx += u.vz / u.v * -q * -1 * -1; sz += -u.vx / u.v * -q * -1 * -1; } } } }); const l = hypot(sx, sz), m = 0.05; if (l > m) { sx *= m / l; sz *= m / l; } u.qx = (u.qx || 0) * 0.6 + sx * 0.4; u.qz = (u.qz || 0) * 0.6 + sz * 0.4; if (abs(u.qx) + abs(u.qz) < 2e-4) u.qx = u.qz = 0; }
      for (const e of this.eng) { const s = sin(e.yaw), c = cos(e.yaw); this.around(e.x, e.z, 1.5, u => { if (u.wall) return; const k = cl((u.x - e.x) * s + (u.z - e.z) * c, -0.82, 0.86), dx = u.x - e.x - s * k, dz = u.z - e.z - c * k, d = hypot(dx, dz) || 0.001, R = u.r + 0.26; if (d < R) this.slide(u, dx / d * (R - d) * 0.5, dz / d * (R - d) * 0.5); }); }
      for (const u of U) if (u.on && (u.qx || u.qz)) { this.slide(u, u.qx, u.qz); if (u.ord.t === 'idle' && u.tgt < 0 && hypot(u.x - u.px0, u.z - u.pz0) > 1.2) { u.px0 = u.x; u.pz0 = u.z; } }
    }

    // fighting, duels, the ram and the enemy's plans: combat.js
    // the curve of an arrow: flat if the way is free, high over a wall or a roof if not. T = time in the air
    arc(u, t, d, side) {
      const W = this.W, s = sin(u.yaw), c = cos(u.yaw), y0 = (u.wall || W.y(u.x, u.z)) + (u.mount ? 1.02 : 0.62), x0 = u.x + s * 0.28 + c * 0.05, z0 = u.z + c * 0.28 - s * 0.05; let q = null;
      for (const k of [1, 1.4, 1.9, 2.5]) { const T = (0.36 + d * 0.080) / FAST * k * (u.wall ? 1.25 : 1), x = t.x + t.vx * T * 0.85 + c * (side || 0), z = t.z + t.vz * T * 0.85 - s * (side || 0), y = (t.wall || W.y(x, z)) + (t.mount ? 0.70 : 0.40); q = { p0: [x0, y0, z0], v: [(x - x0) / T, (y - y0) / T + GR * T / 2, (z - z0) / T], g: GR, T }; let ok = 1; const p = [0, 0, 0]; for (let i = 2; i < 19 && ok; i++) { flight(q, T * i / 20, p); if (p[1] < this.top(p[0], p[2]) + 0.05) ok = 0; } if (ok) break; } return q; }
    // how high something stands here: wall, gate, house. 0 = open air
    top(x, z) { const W = this.W; if (!W.top) return 0; for (const w of this.ways) if (w.open && abs(x - w.x) < 0.75 && abs(z - w.z) < w.r) return 0; return W.top(x, z); }
    shoot(u, t, d, cast) {
      if (cast) { const T = 0.18 + d / 13, e = 0.05 + d * 0.013, a = this.rnd() * 6.28, q = sqrt(this.rnd()) * e, s = { x0: u.x, z0: u.z, x: t.x + t.vx * T * 0.9 + cos(a) * q, z: t.z + t.vz * T * 0.9 + sin(a) * q, T, t: 0, u: u.i, dmg: u.R.shot * 2.4, cast }; this.shots.push(s); this.ev.push({ k: 'cast', s, u: u.i, x: u.x, z: u.z }); return; }
      const e = (0.012 + 0.026 * (u.gen ? 0.35 : 1)); for (const o of u.gen ? [0, -0.5, 0.5] : [0]) { const s = this.arc(u, t, d, o), r = () => this.rnd() + this.rnd() - 1; s.v[0] += r() * e * d / s.T; s.v[1] += r() * e * d * 0.5 / s.T; s.v[2] += r() * e * d / s.T; s.t = 0; s.t0 = this.t; s.u = u.i; s.tgt = t.i; s.on = -1; s.dmg = u.R.shot * (u.gen ? (o ? 1.3 : 2.4) : 1); this.shots.push(s); this.ev.push({ k: 'shot', s, u: u.i, x: u.x, z: u.z }); }
    }
    // an arrow in the air: does it meet a man, a roof, a wall, the ground?
    fly(s) {
      const by = this.units[s.u], W = this.W, p = [0, 0, 0]; for (const h of [0.5, 1]) {
        const t = s.t - DT * (1 - h); if (t < 0.02) continue; flight(s, t, p); const [x, y, z] = p, g = W.y(x, z); let b = null, bd = 1e9; const near = (u, gy, r) => { const up = y - gy; if (up < 0 || up > (u.down > 0 ? 0.18 : u.mount ? 1.12 : 0.74)) return; let dx = x - u.x, dz = z - u.z; if (u.mount && up < 0.75) { const a = sin(u.yaw), c = cos(u.yaw), k = cl(dx * a + dz * c, -u.B.len - 0.1, u.B.len + 0.1); dx -= a * k; dz -= c * k; } const d = hypot(dx, dz); if (d < r && d < bd) { bd = d; b = u; } };
        if (y - g < 1.3) this.around(x, z, 0.6, u => { if (u.side !== by.side) near(u, g, u.r + 0.02); }); if (!b && y > 1.6) for (const u of this.units) if (u.wall && u.on && u.side !== by.side) near(u, u.wall, 0.22);
        const end = on => { s.done = 1; s.te = s.t0 + t; s.on = on; }; if (b) { end(b.i); const vy = s.v[1] - s.g * t, l = hypot(s.v[0], vy, s.v[2]) || 1; s.dir = [s.v[0] / l, vy / l, s.v[2] / l]; s.yaw0 = b.yaw; s.off = [cl(x - b.x, -0.05, 0.05) + s.dir[0] * 0.02, cl(y - (b.wall || g), 0.22, b.mount ? 0.98 : 0.60), cl(z - b.z, -0.05, 0.05) + s.dir[2] * 0.02]; this.hurt({ x: b.x - s.dir[0], z: b.z - s.dir[2], yaw: atan2(s.v[0], s.v[2]), i: s.u, side: by.side, R: by.R, wall: 1, gen: by.gen }, b, s.dmg, 'arrow', 0.35); return; }
        if (y < g) { end(-1); this.ev.push({ k: 'stick', x, y: g, z }); return; } if (t > 0.12 && y < this.top(x, z)) { end(-1); this.ev.push({ k: 'stick', x, y, z, wall: 1 }); return; } if (t > 6) end(-1); }
    }
    land(s) { s.done = 1; const by = this.units[s.u]; this.around(s.x, s.z, 1.1, t => { if (t.side !== by.side && hypot(t.x - s.x, t.z - s.z) < 1.0) this.hurt(by, t, s.dmg * 0.7, 'gust', 1.8); }); this.ev.push({ k: 'burst', x: s.x, z: s.z }); }
    break(i) { const w = this.ways[i]; w.open = 1; w.hp = 0; this.regrid(); for (const u of this.units) { u.f = null; u.look = 0; u.bt = 0; u.bd = 1e9; } this.ev.push({ k: 'break', x: w.x, z: w.z, w: i }); this.enter(i); }

    // ================================================================ who has won ==
    judge() { if (this.over) return; const n = [0, 0], g = [0, 0]; for (const u of this.units) if (u.on) { n[u.side]++; if (u.gen) g[u.side]++; } const lost = s => !n[s] || !g[s] && n[s] < 5; if (lost(0) || lost(1)) { this.over = { win: lost(1) ? 0 : 1, why: 'field' }; this.ev.push({ k: 'over', win: this.over.win }); return; } const q = this.W.goal; if (!q) return; let a = 0, b = 0; this.around(q.x, q.z, q.r, u => { if (hypot(u.x - q.x, u.z - q.z) < q.r) { if (u.side === q.own) b++; else a++; } }); this.cap = cl((this.cap || 0) + (a && !b ? 0.5 / 12 : a > b * 2 ? 0.25 / 12 : b || !a ? -0.5 / 8 : 0), 0, 1); if (this.cap >= 1) { this.over = { win: 1 - q.own, why: 'palace' }; this.ev.push({ k: 'over', win: 1 - q.own }); } }
  }
  RT.Sim = Sim; RT.STEP = DT; RT.wrap = wrap; if (typeof module !== 'undefined') module.exports = RT;
})();
