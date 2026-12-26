'use strict';
/* ==========================================================================
   The powers of famous gear (relics) in the real-time battles. Rules only, no pictures (those are in relicfx.js).
     G.relics = [{ id, n: [en, zh], fx: [effects], say: [en, zh], col, pic }]      what the general carries, from the letter of the game (js/battle-rt.js); numbers and texts: design-v4/items/relic-rt.js
   Nothing here needs a button. What always works is put into every blow; a relic power (t: 'act') works by itself as soon as it is ready and there is something to do, the first time some seconds into the fight.
   Gear counts on top of skills, not instead of them: it has its own lasting effects (u.rx: dmg weak def vuln spd slow rate), of the same kind the stronger one counts.
   The books stay exact: everything a piece does is written on its own line, 'relic <place>' (tally.js); RT.account gives them as Q.rel.
     effects of the general himself   dmg charge first grow low siege gen crit · melee armour ward fire home calm dodge · spd rate · power haste · thorn splash · guard
     with a chance at every blow      sunder sap burn daze spark
     round him                        aura (pals | foe, dmg def spd) regen body fell rout · start last captain (the whole army)
     relic powers                     strike pierce dash bolts whirl fire snipe rain sand venom roar rally toss
   ========================================================================== */
(function () {
  const RT = (typeof window !== 'undefined' ? window : globalThis).RT, { min, max, log, hypot, floor } = Math, P = RT.Sim.prototype, HIT = 0.62, BLOW = { cut: 1, stab: 1, brace: 1, charge: 1, arrow: 1 }, NEAR = { cut: 1, stab: 1, brace: 1, charge: 1 };
  const R = RT.RELIC = { rest: 5, first: [9, 8], wait: 9, warm: 14 };   // rest: a pause that long makes the next blow a "first" one · first: seconds from the first clash until a relic power may work · wait: so long it waits for a general to strike

  // ================================================================ who carries what ==
  P.arm = function (G, L) {
    L = (L || []).filter(q => q && q.fx && q.fx.length).slice(0, 6); if (!L.length) return; const u = this.units[G.lead], F = {}; G.relics = L.map((q, i) => ({ q, i: 4 + i, src: { u: G.lead, i: 4 + i, id: 'relic', ever: 1, done: 0 }, fx: q.fx })); this.rel = 1; u.bf = u.bf || {};
    for (const r of G.relics) for (const f of r.fx) if (f.t === 'act') { r.act = f; r.cd = -1; r.len = f.cd; r.n = 0; } else (F[f.t] || (F[f.t] = [])).push([f, r.src]);
    G.rf = F; G.felled = 0; const self = (k, t) => { if (F[t]) { let v = 1; for (const [f] of F[t]) v += f.b; (u.rx || (u.rx = {}))['me' + k] = [v, 1e9, F[t][0][1]]; } }; self('spd', 'spd'); self('rate', 'rate');
  };
  // lasting effects of gear: the stronger one counts
  P.rbuff = function (u, k, v, T, src) { if (!u.on) return; const B = u.rx || (u.rx = {}), q = B[k]; u.bf = u.bf || {}; if (q && q[1] > this.t && (k === 'weak' || k === 'def' || k === 'slow' ? v > q[0] : v < q[0])) return; B[k] = q && q[1] > this.t && v === q[0] ? [v, max(q[1], this.t + T), q[2]] : [v, this.t + T, src]; };
  const rx = (S, u, k) => { const q = u.rx && u.rx[k]; return q && q[1] > S.t ? q : null; }, val = (S, u, k) => { const q = rx(S, u, k); return q ? q[0] : 1; };
  const pow = P.pow; P.pow = function (u, k) { const v = pow.call(this, u, k); return !u.rx || k === 'dmg' ? v : k === 'spd' ? v * val(this, u, 'mespd') * val(this, u, 'spd') * val(this, u, 'slow') : v * val(this, u, 'merate') * val(this, u, 'rate'); };
  const sum = L => { let v = 0; for (const [f] of L) v += f.b; return v; };

  // ================================================================ every blow ==
  const share = (S, L, w, n) => { let s = 0; for (const q of L) s += log(q[0]); if (s > 0) for (const q of L) S.score(q[1], w, n * log(q[0]) / s); };
  const hurt = P.hurt; P.hurt = function (u, t, dmg, k, kick, block) {
    if (!this.rel || !t.on) return hurt.call(this, u, t, dmg, k, kick, block);
    const A = u.i >= 0 ? this.units[u.i] : null, g = this.W.goal, blow = BLOW[k], cast = k === 'arrow' ? u.src : this.src, own = blow && !cast || blow && cast && cast.ever, F = A && A.gen ? this.gens[A.g].rf : null, D = t.gen ? this.gens[t.g].rf : null, up = [], dn = []; if (NEAR[k] && this.rt0 === undefined) this.rt0 = this.t;
    if (cast && cast.dodged && cast.dodged.has(t.i)) return;
    const more = L => { for (const [f, s] of L) up.push([1 + f.b, s]); }, less = L => { for (const [f, s] of L) dn.push([1 / (1 - f.b), s]); };
    if (F) {
      if (blow && !(cast && !cast.ever)) {
        if (F.dmg) more(F.dmg); if (F.charge && k === 'charge') more(F.charge); if (F.low && A.hp < A.hp0 * F.low[0][0].at) more(F.low); if (F.siege && g && g.own !== A.side) more(F.siege); if (F.gen && t.gen) more(F.gen); if (F.grow) for (const [f, s] of F.grow) { const v = min(f.max, floor(this.gens[A.g].felled / 5) * f.b); if (v) up.push([1 + v, s]); }
        if (F.first) { if (this.t - (A.rlast === undefined ? -99 : A.rlast) > R.rest) more(F.first); A.rlast = this.t; } if (F.crit) for (const [f, s] of F.crit) if (this.rnd() < f.p) { up.push([1.8, s]); this.ev.push({ k: 'relic', n: 'crit', u: t.i, x: t.x, z: t.z, by: A.i }); }
      } else if (F.power && cast && cast.id !== 'relic') more(F.power);
    }
    if (A) { let q = rx(this, A, 'dmg'); if (q) up.push([q[0], q[2]]); q = rx(this, A, 'weak'); if (q) dn.push([1 / q[0], q[2]]); }
    if (D) {
      if (NEAR[k] && D.melee) less(D.melee); if (blow && D.armour) less(D.armour); if (D.home && g && g.own === t.side) less(D.home); const fire = k === 'fire' || cast && cast.fire; if (fire && D.fire) for (const [f, s] of D.fire) { if (f.b > 0) dmg *= 1 + f.b; else dn.push([1 / (1 + f.b), s]); } else if (!blow || cast && !cast.ever) { if (D.ward) less(D.ward); }
      if (D.dodge && cast && !cast.ever && cast.id !== 'relic' && this.units[cast.u].side !== t.side) { const M = cast.dodged || (cast.dodged = new Set()), N = cast.seen2 || (cast.seen2 = new Set()); if (!N.has(t.i)) { N.add(t.i); if (this.rnd() < D.dodge[0][0].p) { M.add(t.i); this.score(D.dodge[0][1], 'b', dmg * HIT); this.ev.push({ k: 'evo', n: 'ward', u: t.i, x: t.x, z: t.z }); return; } } }
    }
    { let q = rx(this, t, 'def'); if (q) dn.push([1 / q[0], q[2]]); q = rx(this, t, 'vuln'); if (q) up.push([q[0], q[2]]); }
    for (const q of up) dmg *= q[0]; for (const q of dn) dmg /= q[0]; const h0 = t.hp; hurt.call(this, u, t, dmg, k, kick, block); const lost = h0 - max(0, t.hp); if (!(lost > 0)) return;
    if (up.length) { let m = 1; for (const q of up) m *= q[0]; share(this, up, 'u', lost * (1 - 1 / m)); } if (dn.length) { let m = 1; for (const q of dn) m *= q[0]; share(this, dn, 'b', lost * (m - 1)); }
    if (D && t.on && D.guard && !t.guarded && t.hp < t.hp0 * D.guard[0][0].at) { t.guarded = 1; const was = this.src; this.src = D.guard[0][1]; this.buff(t, 'shd', D.guard[0][0].h, 12); this.src = was; this.ev.push({ k: 'relic', n: 'guard', u: t.i, x: t.x, z: t.z }); }
    if (this.rz || !blow || cast && !cast.ever) return; this.rz = 1; const was = this.src;
    if (D && D.thorn && NEAR[k] && A && A.on && hypot(A.x - t.x, A.z - t.z) < 2.4) { this.src = D.thorn[0][1]; this.smite(t, A, lost * sum(D.thorn), 0); }
    if (F && A.on) {
      if (F.splash) { const L = this.foes(A, t.x, t.z, 1.5).filter(q => q !== t); this.src = F.splash[0][1]; for (const q of L.slice(0, 5)) this.smite(A, q, lost * sum(F.splash), 0.5); if (L.length) this.ev.push({ k: 'relic', n: 'splash', u: A.i, x: A.x, z: A.z }); }
      if (t.on) {
        if (F.sunder) for (const [f, s] of F.sunder) if (this.rnd() < f.p) { this.rbuff(t, 'vuln', 1 + f.b, 4, s); this.ev.push({ k: 'relic', n: 'sunder', u: t.i, x: t.x, z: t.z }); } if (F.sap) for (const [f, s] of F.sap) if (this.rnd() < f.p) this.rbuff(t, 'weak', 1 - f.b, 4, s);
        if (F.daze) for (const [f, s] of F.daze) if (this.rnd() < f.p) { this.src = s; this.daze(t, f.s); } if (F.burn) for (const [f, s] of F.burn) if (this.rnd() < f.p) (this.rdot || (this.rdot = new Map())).set(t.i, { u: A.i, d: f.d / 3, n: 3, at: this.t + 1, s, k: f.k, side: A.side });
      }
      if (F.spark) for (const [f, s] of F.spark) if (this.rnd() < f.p) { const q = f.same ? t.on && t : this.foes(A, t.x, t.z, 3).filter(q => q !== t)[0]; if (!q) continue; this.src = s; if (!f.same) this.ev.push({ k: 'evo', n: 'arc', u: A.i, x: t.x, z: t.z, y: t.wall, x1: q.x, z1: q.z, y1: q.wall, j: 0 }); else this.ev.push({ k: 'relic', n: 'cut', u: A.i, x: t.x, z: t.z }); this.smite(A, q, f.d, 0.4); }
    }
    this.src = was; this.rz = 0;
  };
  const daze = P.daze; P.daze = function (t, s) { const F = t.gen && this.gens[t.g].rf; if (F && F.calm) s *= 1 - min(0.8, sum(F.calm)); daze.call(this, t, s); };
  const zone = P.zone; P.zone = function (u, a, o) { if (this.src && (o.kind === 'fire' || o.kind === 'storm')) this.src.fire = 1; zone.call(this, u, a, o); };
  const cast = P.cast; P.cast = function (u, i, a) { cast.call(this, u, i, a); const G = this.gens[u.g], k = G.sk, F = G.rf; if (F && F.haste) { const c = 1 - min(0.5, sum(F.haste)); k.len[i] *= c; k.cd[i] = this.t + (k.cd[i] - this.t) * c; } };
  const die = P.die; P.die = function (t, by, k, kick) {
    if (!t.on) return; die.call(this, t, by, k, kick); if (!this.rel || t.on) return; const B = by && by.i >= 0 ? this.units[by.i] : null, G = B && B.gen && B.side !== t.side ? this.gens[B.g] : null, F = G && G.rf;
    if (F) { G.felled += t.gen ? 5 : 1; if (F.rout && G.felled % 5 === 0) for (const [f, s] of F.rout) for (const q of this.pals(B, f.r)) this.rbuff(q, 'dmg', 1 + f.b, f.s, s); if (F.captain && t.gen && this.gens[t.g].boss) for (const [f, s] of F.captain) for (const q of this.units) if (q.on && q.side === t.side) this.rbuff(q, 'weak', 1 - f.b, f.s, s); }
    for (const H of this.gens) if (H.side === t.side && H.rf && H.rf.fell) { const u = this.units[H.lead]; if (u.on) for (const [f, s] of H.rf.fell) if (hypot(u.x - t.x, u.z - t.z) < f.r) for (const q of this.pals(u, f.r)) this.rbuff(q, 'dmg', 1 + f.b, f.s, s); }
  };

  // ================================================================ round him, twice a second ==
  const always = P.always; P.always = function () {
    always.call(this); if (!this.rel || this.over) return; const g = this.W.goal, T = this.rt0 === undefined ? -1 : this.t - this.rt0;
    for (const G of this.gens) {
      const F = G.rf, u = this.units[G.lead]; if (!F || !u.on) continue;
      if (F.aura) for (const [f, s] of F.aura) { const L = f.who === 'foe' ? this.foes(u, u.x, u.z, f.r) : this.pals(u, f.r); for (const t of L) if (t !== u && (!f.horse || t.mount)) this.rbuff(t, f.key === 'dmg' ? f.v < 1 ? 'weak' : 'dmg' : f.key === 'spd' && f.v < 1 ? 'slow' : f.key, f.v, 0.8, s); }
      if (F.regen) for (const [f, s] of F.regen) for (const t of f.r ? this.pals(u, f.r) : [u]) if (t.hp < t.hp0) { const h = min(t.hp0 - t.hp, f.h * 0.5); t.hp += h; this.score(s, 'h', h); }
      if (F.body) for (const [f, s] of F.body) for (const H of this.gens) { const t = this.units[H.lead]; if (H !== G && H.side === G.side && H.boss && t.on && hypot(t.x - u.x, t.z - u.z) < f.r) this.rbuff(t, 'def', 1 - f.b, 0.8, s); }
      if (F.start && T >= 0) for (const [f, s] of F.start) { if (T > f.s || f.home && !(g && g.own === G.side)) continue; const foe = f.key !== 'spd' && f.b < 0; for (const t of this.units) if (t.on && (t.side === G.side) !== foe && (!f.r || hypot(t.x - u.x, t.z - u.z) < f.r) && (!f.horse || t.mount)) this.rbuff(t, f.key === 'spd' ? 'spd' : foe ? 'weak' : 'dmg', 1 + f.b, 0.8, s); }
      if (F.last && !(this.rlast2 || (this.rlast2 = {}))[G.side]) { let on = 0, n = 0; for (const t of this.units) if (t.side === G.side) { n++; if (t.on) on++; } if (on * 2 < n) { this.rlast2[G.side] = 1; for (const [f, s] of F.last) for (const t of this.units) if (t.on && t.side === G.side) this.rbuff(t, 'dmg', 1 + f.b, f.s, s); this.ev.push({ k: 'relic', n: 'last', u: u.i, x: u.x, z: u.z }); } }
    }
  };
  const step = P.siegeStep; P.siegeStep = function () { step.call(this); if (!this.rel || this.over) return; if (this.rdot && this.rdot.size) for (const [i, q] of this.rdot) { const t = this.units[i]; if (!t.on) { this.rdot.delete(i); continue; } if (this.t < q.at) continue; q.at += 1; const was = this.src; this.src = q.s; if (q.k === 'fire') q.s.fire = 1; this.rz = 1; this.smite(Object.assign(Object.create(this.units[q.u]), { x: t.x + 0.01, z: t.z + 1 }), t, q.d, 0); this.rz = 0; q.s.fire = 0; this.src = was; this.ev.push({ k: 'relic', n: q.k === 'fire' ? 'burn' : 'venom', u: i, x: t.x, z: t.z }); if (--q.n <= 0) this.rdot.delete(i); } if (this.n % 6 === 3) this.powers(); };

  // ================================================================ relic powers ==
  // shape: where it works; min: so much must be there; vis: whose skill lends the movement and the light (relicfx.js)
  const each = (S, L, f) => { for (const t of L) if (t.on) f(t); }, wave = (S, u, a, o) => { S.waves.push(Object.assign({ src: S.src, x: u.x, z: u.z, s: Math.sin(a.yaw), c: Math.cos(a.yaw), yaw: a.yaw, p: 0, u: u.i, hit: new Set(), t0: S.t }, o)); };
  const DO = RT.RDO = {
    strike: { shape: f => ({ k: 'one', r: 2.5, any: 1, big: 1, gen: f.gen }), keen: 1, do: (S, u, f, a) => { const t = a.L[0]; if (!t) return; const L = f.gen ? [] : S.foes(u, t.x, t.z, 1.6).filter(q => q !== t); if (t.on) { S.smite(u, t, f.d, 2.4); if (f.x === 'bind') S.buff(t, 'spd', 0.35, 3); else S.daze(t, 0.9); } each(S, L, q => S.smite(u, q, f.d * 0.4, 1.4)); } },
    pierce: { shape: f => ({ k: 'line', l: f.l, w: 0.7 }), min: 2, do: (S, u, f, a) => wave(S, u, a, { sp: 13, d: f.d, l: f.l, w: 0.7 }) },
    dash: { shape: f => ({ k: 'dash', l: f.l }), min: 2, do: (S, u, f, a) => S.dash(u, a, { d: f.d }) },
    bolts: { shape: f => ({ k: 'spot', r: f.r, far: 7, sky: 1 }), min: 3, do: (S, u, f, a) => { for (let i = 0; i < f.n; i++) S.after(0.1 + i * 0.24, () => S.bolt(u, a, f.d)); S.zone(u, a, { r: f.r, T: 0.4 + f.n * 0.24, d: 0, n: 1, kind: 'thunder', sky: 1 }); } },
    whirl: { shape: () => ({ k: 'ring', r: 2.1 }), min: 3, do: (S, u, f) => { for (let i = 0; i < f.n; i++) S.after(i * 0.24, () => { if (!u.on) return; S.ev.push({ k: 'relic', n: 'splash', u: u.i, x: u.x, z: u.z, j: i }); each(S, S.foes(u, u.x, u.z, 2.1), t => S.smite(u, t, f.d, 0.7)); }); } },
    fire: { shape: f => ({ k: 'spot', r: f.r, far: 5 }), min: 3, do: (S, u, f, a) => S.zone(u, a, { r: f.r, T: 4, d: f.d, n: 8, kind: 'fire' }) },
    snipe: { shape: f => ({ k: 'one', r: f.far, any: 1, big: 1 }), keen: 1, do: (S, u, f, a) => S.loose(u, f.far, f.d, 1, a.L[0]) },
    rain: { shape: f => ({ k: 'spot', r: f.r, far: f.far, sky: 1 }), min: 3, do: (S, u, f, a) => S.zone(u, a, { r: f.r, T: 3, d: f.d, n: 6, kind: 'rain', sky: 1 }) },
    sand: { shape: f => ({ k: 'spot', r: f.r, far: 6 }), min: 3, do: (S, u, f, a) => { each(S, S.foes(u, a.x, a.z, f.r), t => { S.smite(u, t, f.d, 0.6); S.buff(t, 'spd', 0.5, 4); }); S.zone(u, a, { r: f.r, T: 2.6, d: 0, n: 1, kind: 'sand' }); } },
    venom: { shape: f => ({ k: 'spot', r: f.r, far: 5 }), min: 3, do: (S, u, f, a) => S.zone(u, a, { r: f.r, T: 5, d: f.d, n: 5, kind: 'venom' }) },
    roar: { shape: () => ({ k: 'ring', r: 3.4 }), min: 4, do: (S, u, f, a) => each(S, a.L, t => { S.smite(u, t, f.d, 0.8); S.fear(t, u, f.s); }) },
    rally: { shape: f => ({ k: 'pals', r: f.all ? 99 : 4.6 }), help: 1, do: (S, u, f, a) => each(S, a.L, t => { if (f.b) S.rbuff(t, 'dmg', 1 + f.b, f.s, S.src); if (f.c) S.rbuff(t, 'def', 1 - f.c, f.s, S.src); if (f.h) S.heal(u, t, f.h); }) },
    toss: { shape: f => ({ k: 'one', r: 5.5, any: 1, big: 1, most: f.n }), do: (S, u, f, a) => each(S, a.L, t => S.after(max(0.12, hypot(t.x - u.x, t.z - u.z) / 13), () => { if (t.on) S.smite(u, t, f.d, 0.8); })) },
  };
  // is there something to do? A single blow waits a little for a general, help waits for a fight, or for wounds when it heals
  const useful = (S, u, r, q, a) => { const f = r.act; if (!a) return false; if (q.help) { const near = a.L.filter(t => hypot(t.x - u.x, t.z - u.z) < 6), n = S.fray(near); if (f.h && !f.b && !f.c) return near.filter(t => t.hp < t.hp0 * 0.75).length >= 2; return n >= min(3, max(1, near.length)); } if (u.duel && f.k === 'dash') return false; if (q.keen && !a.L.some(t => t.gen) && S.t < r.cd + R.wait) return false; return a.s >= (q.min || 1) || S.t > r.cd + 14 && a.s >= 1 || a.L.some(t => t.gen && t.hp < t.hp0 * 0.5); };
  P.powers = function () {
    if (this.rt0 === undefined) return; for (const G of this.gens) {
      if (!G.relics) continue; const u = this.units[G.lead]; if (!u.on) continue; for (const r of G.relics) {
        if (!r.act) continue; if (r.cd < 0) { r.cd = this.rt0 + (r.act.cd < 20 ? 3 : R.first[0]) + this.rnd() * R.first[1]; r.len = max(1, r.cd - this.t); } if (this.t < r.cd || !this.able(u) || G.sk && this.t < (G.sk.hush || 0) || u.ord.t === 'move' && !this.crowd(u, 1.9)) continue;
        const q = DO[r.act.k], s = { shape: q.shape(r.act), same: 0 }; if (u.wall > 0.8 && (s.shape.k === 'dash' || s.shape.k === 'line')) continue; const a = this.target(u, s); if (useful(this, u, r, q, a)) { this.invoke(u, r, q, s, a); break; }
      }
    }
  };
  P.invoke = function (u, r, q, s, a) {
    const G = this.gens[u.g], f = r.act, w = f.cd < 20 ? 0.24 : 0.34, src = { u: u.i, i: r.i, id: 'relic', t: this.t, done: 0 }; u.cy = s.shape.k === 'ring' || s.shape.k === 'pals' ? u.yaw : a.yaw; u.cast = w + 0.24; u.at = 0; u.atk = 0; u.sw = 0; u.cmb = 0; u.chg = 0; u.pass = 0; u.out = null; r.len = f.cd; r.cd = this.t + f.cd; r.n++; if (G.sk) G.sk.hush = this.t + w + 1; this.line(src).n++;
    const e = n => ({ k: 'power', n, x: u.x, z: u.z, u: u.i, r: r.i - 4, p: f.k, w, yaw: u.cy, tx: a.x, tz: a.z, L: a.L.map(t => t.i), side: u.side }), was = this.src; this.ev.push(e('wind')); this.src = src;
    this.after(w, () => { if (!u.on) return; if (s.shape.k === 'ring' || s.shape.k === 'pals') { const n = this.target(u, s); if (n) a = n; } this.ev.push(e('go')); q.do(this, u, f, a); }); this.src = was;
  };

  // ================================================================ in the books ==
  const account = RT.account; if (account) RT.account = S => { const A = account(S); for (const O of A) { let add = 0; for (const Q of O.gens) { Q.rel = (Q.G.relics || []).map(r => Object.assign({ id: 'relic', i: r.i, r: 1, q: r.q, act: r.act }, (Q.G.tal && Q.G.tal.sk['relic ' + r.i]) || { n: 0, d: 0, g: 0, k: 0, kg: 0, h: 0, u: 0, b: 0, c: 0, best: 0 })); for (const s of Q.rel) for (const T of [Q.tot, O.all]) for (const k of 'n d g k kg h u b c best'.split(' ')) T[k] = k === 'best' ? max(T[k], s[k]) : T[k] + s[k]; add += Q.rel.length; } if (add) O.gens.sort((a, b) => b.named - a.named || b.tot.d - a.tot.d); } return A; };
})();
