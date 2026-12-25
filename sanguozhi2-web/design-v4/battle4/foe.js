'use strict';
/* ==========================================================================
   The computer as besieger. Four plans, for whatever army it leads:
     1 rush   ram and ladders at once                      3 rush with the siege tower as well
     7 breach stones on the weak wall, then ram, ladders and breach at the same moment
     8 tower  archers in the tower, ram and ladders when it arrives
     9 camp   everybody round the trebuchets until gate and wall are thin
   S.scheme = which one. The same mind plays the attacker in the balance runs (node test.js) and against a player who holds the city.
   Also here: the relief that comes for a city that has held out long enough.
   ========================================================================== */
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis, RT = G.RT, P = RT.Sim.prototype, PI = Math.PI, { max, min, abs, floor, sin } = Math, hypot = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c);
  RT.PLANS = [[3, 3, 1, 7], [3, 7, 8, 9], [7, 8, 9, 9]];                                  // which ones the weaker, the equal, the stronger attackers choose from
  const M = {
    // who does what: the first foot soldiers push the ram, the second climb, horsemen guard, archers shoot, engineers serve the trebuchets
    host(s) {
      const U = this.units, A = { gate: [], climb: [], ride: [], bow: [], eng: [], all: [] }; for (const q of this.gens) { if (q.side !== s) continue; if (this.follow && !q.auto) { q.briefed = 0; continue; } const L = this.alive(q); if (!L.length) continue; const u = U[q.list[q.list.length - 1]]; if (q.eng) { A.eng.push(q); continue; } A.all.push(q); (u.mount ? A.ride : u.R.far ? A.bow : A.gate.length > A.climb.length ? A.climb : A.gate).push(q); }
      if (!A.climb.length && A.gate.length) A.climb = A.gate; return A;
    },
    foe(s) {
      const U = this.units, st = this.fo || (this.fo = { log: [] }); if (!this.scheme) { const L = RT.PLANS[this.hard > 1.05 ? 2 : this.hard > 0.9 ? 1 : 0]; this.scheme = L[floor(this.rnd() * L.length)]; } if (this.scheme < 0) return;
      const mode = this.scheme, X = this.W.wallX, A = this.host(s), ids = L => L.flatMap(q => this.alive(q)), idle = L => L.filter(i => U[i].ord.t === 'idle' && U[i].tgt < 0), go = (L, x, z) => { if (L.length) this.order(L, { t: 'amove', x, z, face: PI / 2 }); }, goal = this.W.goal, k = floor(this.n / 45);
      const out = U.filter(u => u.on && u.side !== s && !u.lay && u.x < X + 0.1), op = this.ways.find(w => w.open), up = U.filter(u => u.on && u.side === s && u.lay && !u.cl && !u.ride).length, E = ids(A.eng), foot = A.gate.concat(A.climb !== A.gate ? A.climb : []), C = { s, st, A, ids, idle, go, out, op, up, E, foot, goal, log: st.log, each: (L, f) => { for (const q of L) f(this.alive(q), q); } };
      if (!A.all.length) return;
      // who joins when the storm is already on (given back to the plan, or just arrived) goes straight to where the others are
      for (const q of A.all) { if (q.briefed) continue; q.briefed = 1; if (!st.b) continue; const a = this.alive(q), w = this.ways.find(v => v.broke); if (w) go(a, 4.5, w.z * 0.6); else if (A.bow.includes(q)) go(a, -7.2, 2); else if (A.ride.includes(q)) go(a, -13.5, -3); else this.order(a, { t: 'attack', way: 0 }); }
      // nobody stands about for long: a plan that got stuck goes on with the ram and the stones at the gate, or straight in
      if (this.t > (mode === 9 ? 330 : 170) && k % 10 === 0) {
        const w = this.ways.find(q => q.broke), far = ids(A.bow).filter(i => !U[i].ride), men = ids(foot).filter(i => !U[i].ride && !U[i].lay && ['idle', 'scale'].includes(U[i].ord.t) && U[i].tgt < 0);
        if (w) { C.each(A.all, a => { const L = a.filter(i => U[i].tgt < 0 && !U[i].ride && !U[i].lay && ['idle', 'scale', 'break'].includes(U[i].ord.t)); go(L, max(...L.map(i => U[i].x), 0) > 6 || (st.push = (st.push || 0) + 1) > 12 ? goal.x : 5, w.z * 0.5); }); const R = ids(A.bow).filter(i => U[i].ride); if (R.length && this.t > 230) this.order(R, { t: 'out' }); }
        else { if (men.length) this.order(men, { t: 'attack', way: 0 }); if (E.length) this.order(E, { t: 'aim', way: 0 }); go(idle(far), -6, 2); }
      }
      (mode === 9 ? this.foeCamp : mode === 8 ? this.foeTower : mode === 7 ? this.foeBreach : this.foeRush).call(this, C); this.press(C);
    },
    // it has gone quiet: nobody fell for a while, though the storm is on. Then everybody who stands about goes in where it is open, or lays hands on the gate
    press({ s, st, A, idle, E, each, goal }) {
      const U = this.units; let n = 0; for (const u of U) if (u.on) n++; if (n !== st.n0) { st.n0 = n; st.nT = this.t; } if (!st.b) return; st.b0 = st.b0 || this.t; const w = this.ways.find(q => q.broke) || this.ways.find(q => q.open); if (!w && !st.g && this.t > st.b0 + 25) { st.g = 1; if (E.length) this.order(E, { t: 'aim', way: this.ways[2].hp < this.ways[0].hp ? 2 : 0 }); } if (this.t - st.nT < (RT.big ? 7 : 14) || this.t < (st.pT || 0)) return; st.pT = this.t + 5; st.log.length < 40 && st.log.push('press ' + Math.round(this.t));
      const end = w && U.filter(u => u.on && u.side !== s && u.x > this.W.wallX - 1 && u.x < 9).length < 14;
      each(A.all, (a, q) => { const L = idle(a).filter(i => !U[i].ride && !U[i].cl).concat(a.filter(i => U[i].ord.t === 'scale' && !U[i].lay && !U[i].cl && U[i].tgt < 0)); if (!L.length) return; if (w) this.order(L, { t: 'amove', x: end ? goal.x : 4.5, z: end ? goal.z : w.z * 0.6, face: PI / 2 }); else if (!A.bow.includes(q)) this.order(L, { t: 'attack', way: 0 }); else if (!U.some(u => u.on && u.side !== s && u.lay)) this.order(L, { t: 'scale', z: 4.6 }); });
      if (!w) { const L = E.filter(i => U[i].ord.t === 'idle'); if (L.length > 3) this.order(L, { t: 'attack', way: 0 }); }     // engineers whose machines are gone push the ram
    },
    // all their people outside the walls: the one farthest out
    front(out) { return out.reduce((a, u) => (u.x < a.x ? u : a)); },
    foeRush({ s, st, A, ids, idle, go, out, op, up, E, foot, goal, log, each }) {
      const U = this.units; if (!st.a) { st.a = 1; each(A.all, (a, q) => go(a, -11, q.post[1])); if (E.length) this.order(E, { t: 'aim', men: 1 }); const t = this.scheme & 2 ? this.eng.find(e => e.k === 'tower' && e.side === s && e.st !== 'dead') : null; if (t && A.climb !== A.gate && A.climb.length) this.order(this.alive(A.climb[0]), { t: 'man', e: t.i, z: -4.2 }); return; }
      if (out.length > 2 && !st.b) { const c = this.front(out); each(A.all, a => go(idle(a), c.x, c.z)); if (this.t < 70) return; }
      if (this.t < (RT.big ? 40 : 26)) return; if (!st.b) { st.b = 1; log.push('storm ' + Math.round(this.t)); this.order(ids(A.gate), { t: 'attack', way: 0 }); if (A.climb !== A.gate && this.scheme & 1) this.order(ids(A.climb).filter(i => U[i].ord.t !== 'crew' && !U[i].ride), { t: 'scale', z: 4.6 }); each(A.bow, a => go(a, -7.2, 2)); A.ride.forEach((q, i) => go(this.alive(q), -13.5, i % 2 ? 5 : -3)); return; }
      if (out.length) { const c = this.front(out); each(A.ride, a => go(idle(a), c.x, c.z)); }
      if (op && !st.c && this.ways.some(w => w.broke)) { st.c = 1; log.push('open ' + Math.round(this.t)); } if (up && !st.d) { st.d = 1; log.push('wall ' + Math.round(this.t)); }
      if (op && op.broke || up > 3) { const f = U.find(u => u.on && u.side !== s && u.lay); each(A.all, a => { const L = idle(a); if (!L.length) return; const w = L.filter(i => U[i].lay), d = L.filter(i => !U[i].lay); if (w.length) { if (f) this.order(w, { t: 'scale', z: f.z, fight: 1 }); else go(w, goal.x, goal.z); } if (d.length && op && op.broke) go(d, goal.x, goal.z); }); }
    },
    // trebuchets on the weak wall, archers sweep the battlements, everybody else out of range; then ram, ladders and the breach at the same moment
    foeBreach({ s, st, A, ids, idle, go, out, E, foot, goal, log, each }) {
      const U = this.units, w = this.ways[2]; if (!st.a) { st.a = 1; each(A.all, (a, q) => go(a, -15, q.post[1])); return; }
      if (!st.w && this.t > (RT.big ? 70 : 95)) { st.w = 1; if (E.length) this.order(E, { t: 'aim', way: 2 }); } if (out.length) { const c = this.front(out); if (c.x < -3.5 || out.length < 6) each(A.all, a => go(idle(a), c.x, c.z)); }
      if (!st.b && (w.hp < w.hp0 * 0.45 || this.t > (RT.big ? 80 : 105) || !E.length && this.t > 60)) { st.b = 1; log.push('storm ' + Math.round(this.t)); this.order(ids(A.gate), { t: 'attack', way: 0 }); if (A.climb !== A.gate) this.order(ids(A.climb), { t: 'scale', z: 4.6 }); each(A.bow, a => go(a, -6.2, 4.5)); A.ride.forEach((q, i) => go(this.alive(q), i % 2 ? -9.5 : -9, i % 2 ? 6.5 : 8.5)); return; }
      if (w.broke && !st.c) { st.c = 1; st.cT = this.t; log.push('breach ' + Math.round(this.t)); if (E.length) this.order(E, { t: 'aim', way: 0 }); }
      if (st.c && this.t > st.cT + 14) { each(A.all, (a, q) => { const L = idle(a).filter(i => !U[i].lay); if (L.length && (!A.bow.includes(q) || this.t > st.cT + 40)) go(L, st.d ? goal.x : 4.5, st.d ? goal.z : 6.5); }); if (this.t > st.cT + 45) st.d = 1; const f = U.find(u => u.on && u.side !== s && u.lay), up = U.filter(u => u.on && u.side === s && u.lay && !u.cl && u.tgt < 0 && u.ord.t === 'idle').map(u => u.i); if (up.length && f) this.order(up, { t: 'scale', z: f.z, fight: 1 }); }
    },
    // the whole gear: stones on the men on the wall, six men with archers in the tower, ram and ladders when it arrives, riders against whoever comes out
    foeTower({ s, st, A, ids, idle, go, out, E, foot, goal, log, each }) {
      const U = this.units, tow = this.eng.find(e => e.k === 'tower' && e.side === s) || { st: 'dead' }, R = k => { const v = sin((this.seed0 + 1) * 12.9898 + k * 78.233) * 43758.5453; return v - floor(v); }, z0 = st.z0 === undefined ? (st.z0 = this.spot([-4.4, 5.4, -11, 6.6, -3.6][floor(R(1) * 5)], 'tower')) : st.z0, bow = ids(A.bow);
      if (!st.a) { st.a = 1; each(A.all, (a, q) => { if (!A.bow.includes(q)) go(a, -14, q.post[1]); }); if (tow.st !== 'dead') this.order(bow.slice(0, 5).concat(ids(A.climb).slice(-2)), { t: 'man', e: tow.i }); if (R(2) < 0.3 && E.length) this.order(E, { t: 'aim', way: 2 }); return; }
      if (!st.t && this.t > (this.eng.some(e => e.k === 'treb' && e.side === s && e.st !== 'dead') ? 26 : 14) + R(3) * 25) { st.t = 1; if (tow.st !== 'dead') this.steer(tow, { land: z0 }); go(idle(bow), -8.5, z0 + 1); log.push('roll ' + Math.round(this.t)); }
      if (out.length) { const c = this.front(out); each(st.b ? A.ride : A.all, a => { if (c.x < (st.b ? -3 : -6.5)) go(idle(a), c.x, c.z); }); }
      const near = tow.st === 'dead' || tow.st === 'up' || tow.st === 'dock' || tow.x > -9 && st.t;
      if (!st.b && near && (out.filter(u => u.x < this.W.wallX - 4.5).length < 5 || this.t > 120)) { st.b = 1; st.bT = this.t; log.push('storm ' + Math.round(this.t)); const Z = tow.st === 'dead' ? 4.6 : z0, both = R(4) < 0.25; this.order(ids(A.gate), both ? { t: 'scale', z: Z } : { t: 'attack', way: 0 }); if (A.climb !== A.gate) this.order(ids(A.climb).filter(i => !U[i].ride), { t: 'scale', z: Z }); if (R(2) < 0.3 && E.length) this.order(E, { t: 'aim', way: this.ways[2].hp < this.ways[0].hp ? 2 : 0 }); go(idle(bow), -7.6, z0); A.ride.forEach((q, i) => go(this.alive(q), -13, i % 2 ? 4 : -3)); return; }
      if (!st.b) return; const f = U.find(u => u.on && u.side !== s && u.lay), w = this.ways.find(q => q.broke); if (w && !st.c) { st.c = this.t; log.push('open ' + Math.round(this.t)); if (E.length) this.order(E, { t: 'aim', way: this.ways[0].broke ? 2 : 0 }); }
      each(A.all, (a, q) => { const L = idle(a).filter(i => !U[i].ride), hi = L.filter(i => U[i].lay), lo = L.filter(i => !U[i].lay); if (hi.length) { if (f) this.order(hi, { t: 'scale', z: f.z, fight: 1 }); else go(hi, 4.5, 0.5); } if (lo.length && w && this.t > st.c + 6) go(lo, this.t > st.c + 50 || U.filter(u => u.on && u.side !== s).length < 12 ? goal.x : 4.5, w.z * 0.6); else if (lo.length && A.climb.includes(q) && !w && this.t > st.bT + 40) this.order(lo, { t: 'scale', z: z0 }); });
      if (this.t > st.bT + 70 && !st.d) { st.d = 1; const L = bow.filter(i => U[i].on && U[i].ride); if (tow.st === 'up' && !f && L.length) this.order(L, { t: 'scale', z: z0 }); }
    },
    // patience: everybody round the trebuchets, on guard, until the gate is down and the wall is thin; then in
    foeCamp({ s, st, A, ids, idle, go, out, E, foot, goal, log, each }) {
      const U = this.units, T = this.eng.filter(e => e.k === 'treb' && e.side === s && e.st !== 'dead'), spot = q => { const g = A.gate.indexOf(q), c = A.climb.indexOf(q), r = A.ride.indexOf(q), b = A.bow.indexOf(q); return g >= 0 ? [-16.2 - floor(g / 2) * 1.6, 5.6 + g % 2 * 2] : c >= 0 ? [-16.4 - floor(c / 2) * 1.6, 9.8 - c % 2 * 2] : r >= 0 ? (r % 2 ? [-19.6, 12.2 + (r >> 1)] : [-17.6, 2.0 - (r >> 1) * 1.5]) : this.t > (RT.big ? 50 : 75) && out.filter(u => u.x < this.W.wallX - 4.5).length < 5 && T.length ? [-7.2, 3.4 + (b - (A.bow.length - 1) / 2) * 2.3] : [-21.0, 4.4 + b * 1.5]; }, w = this.ways[0]; if (!st.a) { st.a = 1; each(A.all, (a, q) => go(a, ...spot(q))); if (E.length) this.order(E, { t: 'aim', way: 0 }); return; }
      if (!st.b) { each(A.all, (a, q) => { const L = idle(a), l = U[q.lead], p = spot(q); if (this.t > (q.shy || 0) && L.length && hypot(l.x - p[0], l.z - p[1]) > 2.5 && floor(this.n / 45) % 3 === 0) go(L, ...p); }); if (w.broke && !st.c) { st.c = this.t; log.push('open ' + Math.round(this.t)); if (E.length) this.order(E, { t: 'aim', men: 1 }); } const wall = U.filter(u => u.on && u.side !== s && u.lay).length; if (st.c && (wall < 10 || this.t > st.c + (RT.big ? 14 : 22)) || !T.length && this.t > 40 && out.length < 4 || !st.c && this.t > (RT.big ? 110 : 230) && this.t - (st.nT || 0) > 20 && out.length < 4) { st.b = 1; st.bT = this.t; log.push('storm ' + Math.round(this.t)); if (w.broke && A.climb !== A.gate) this.order(ids(A.climb), { t: 'scale', z: 4.6 }); if (!w.broke) { this.order(ids(A.gate), { t: 'attack', way: 0 }); if (A.climb !== A.gate) this.order(ids(A.climb), { t: 'scale', z: 4.6 }); each(A.bow, a => go(a, -6.4, 2)); A.ride.forEach((q, i) => go(this.alive(q), -13.5, i % 2 ? 5 : -3)); } } if (!st.b) return; }
      if (out.length) { const c = this.front(out); each(A.ride, a => go(idle(a), c.x, c.z)); } const f = U.find(u => u.on && u.side !== s && u.lay); if (w.broke) each(A.all, a => { const L = idle(a), lo = L.filter(i => !U[i].lay), hi = L.filter(i => U[i].lay); if (lo.length) go(lo, this.t > st.bT + 40 ? goal.x : 4.5, goal.z); if (hi.length) { if (f) this.order(hi, { t: 'scale', z: f.z, fight: 1 }); else go(hi, 4.5, 0.5); } });
    },

    // ================================================================ the relief ==
    // S.reliefT: from then on riders come from behind the besiegers, once, and look for the enemy by themselves until they get an order
    relieve() {
      const s = this.W.goal.own; if (!this.rel) { this.rel = []; const used = new Set(this.gens.map(q => q.id)); for (let [id, z] of RT.RELIEF) { if (used.has(id)) id = 'captain'; const p = this.free(-31.5, z, 0, 1), q = this.addGeneral({ id, side: s, x: p[0], z: p[1], yaw: PI / 2, troop: 'horse', form: 'wedge' }); q.mode = 'relief'; q.auto = 1; q.p0 = this.power(this.alive(q).map(i => this.units[i])); this.rel.push(q); } this.ev.push({ k: 'relief', x: -30, z: 0.5, g: this.rel.map(q => q.i) }); return; }
      if (this.n % 45) return; const U = this.units; for (const q of this.rel) { if (!q.auto) { if (q.mode === 'relief') q.mode = ''; continue; } const L = this.alive(q).filter(i => U[i].tgt < 0 && !U[i].duel); if (!L.length || L.length < this.alive(q).length * 0.6) continue; let b = null, bd = 1e9; const l = U[L[0]]; for (const u of U) if (u.on && u.side !== s && !u.lay && u.x < this.W.wallX) { const d = hypot(u.x - l.x, u.z - l.z) - (u.R.far || u.ord.t === 'crew' ? 5 : 0); if (d < bd) { bd = d; b = u; } } if (b) this.order(L, { t: 'amove', x: b.x, z: b.z }); }
    }
  };
  for (const k in M) P[k] = M[k];
  // what a plan is good for. A storm surprises: for the first ninety seconds arrows and stones from the wall hit the besiegers less. A long bombardment wears the garrison down: once the gate has fallen to the stones, its blows are weaker. A tower is seen coming from far away: the garrison is ready for it
  RT.EDGE = { rush: [0.50, 1], till: 90, worn: [0.88, 1], seen: [1.12, 1] };   // [small, great battles]
  const hurt = P.hurt; P.hurt = function (u, t, d, k, ...a) { const g = this.W.goal; if (g && d > 0 && t && this.scheme) { if (this.scheme === 3 && t.side !== g.own && this.t < RT.EDGE.till && (k === 'arrow' || k === 'stone')) d *= RT.EDGE.rush[+!!RT.big]; else if (this.scheme === 9 && t.side !== g.own && this.ways[0].broke) d *= RT.EDGE.worn[+!!RT.big]; else if (this.scheme === 8 && t.side !== g.own) d *= RT.EDGE.seen[+!!RT.big]; } return hurt.call(this, u, t, d, k, ...a); };
  const step = P.siegeStep; P.siegeStep = function () { step.call(this); if (this.reliefT && this.t >= this.reliefT && !this.over) this.relieve(); };
})();
