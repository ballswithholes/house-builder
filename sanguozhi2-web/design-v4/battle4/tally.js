'use strict';
/* ==========================================================================
   The book of the battle: who did what, with what. For the report (report.js, deeds.js) and for balancing.
   Every blow knows where it came from: the cast (S.src, arrow.src), the general's own arm, his men and what they held.
     G.tal   { sk: { '<kit> <0-3>': line }, own: { kind: line }, men: { kind: line }, took }
     line    n times used · d men struck down (one strength point = one man, never more than were left) · g of these from generals · k soldiers killed · kg generals killed
             h healed · u extra damage others and he himself did thanks to it · b damage it kept away (weaker blows, shields, "cannot fall") · c seconds enemies stood stunned, fled or fought for him · best: the most one cast did
     kinds   blow (a general's own weapon) spear blade charge brace arrow gust stone oil treb fall
     RT.account(S)   the whole battle, both sides, ready to be shown
   The books are exact: all d together = all strength lost on both sides (node check/tally.js). Loaded after fair.js
   ========================================================================== */
(function () {
  const RT = (typeof window !== 'undefined' ? window : globalThis).RT, { log, max } = Math, P = RT.Sim.prototype;
  const zero = () => ({ n: 0, d: 0, g: 0, k: 0, kg: 0, h: 0, u: 0, b: 0, c: 0, best: 0 }), book = G => G.tal || (G.tal = { sk: {}, own: {}, men: {}, took: 0 }), into = (o, k) => o[k] || (o[k] = zero());
  // blows that fell in a duel the player fought himself (challenge.js): u struck t for n, dead = it felled him
  P.struck = function (u, t, n, dead) { const q = into(book(this.gens[u.g]).own, 'blow'); if (n > 0) { q.d += n; q.g += n; book(this.gens[t.g]).took += n; } if (dead) q.kg++; };
  P.line = function (c) { return into(book(this.gens[this.units[c.u].g]).sk, c.id + ' ' + c.i); };
  // one entry for a skill: c = where it came from, w = which column, t = whom it was done to
  P.score = function (c, w, n, t) { if (!c || !(n > 0)) return; const q = this.line(c); q[w] += n; if (w !== 'd') return; if (t) { if (t.gen) q.g += n; book(this.gens[t.g]).took += n; } c.sum = (c.sum || 0) + n; if (!c.ever && c.sum > q.best) q.best = c.sum; };
  const live = (S, u, k) => { const q = u.bf && u.bf[k]; return q && q[1] > S.t ? q : null; }, BLOW = { cut: 1, stab: 1, brace: 1, charge: 1, arrow: 1, gust: 1 };
  const kind = (A, k) => (k === 'cut' || k === 'stab' ? (A.gen ? 'blow' : A.role === 'spear' ? 'spear' : 'blade') : k === 'boulder' ? 'treb' : k === 'fire' ? 'oil' : k === 'smite' ? 'blow' : k);
  // an extra (or a saving) that several had a hand in is shared among them
  const share = (S, L, w, n) => { let s = 0; for (const q of L) s += log(q[0]); if (s) for (const q of L) S.score(q[1], w, n * log(q[0]) / s); };

  const hurt = P.hurt; P.hurt = function (u, t, dmg, k, kick, block) {
    if (!t.on || !this.due) return hurt.call(this, u, t, dmg, k, kick, block);
    const A = u.i >= 0 ? this.units[u.i] : null, h0 = t.hp, S0 = live(this, t, 'shd'), s0 = S0 ? S0[0] : 0, sc = S0 && S0[4], nv = live(this, t, 'never'), ward = k === 'arrow' && live(this, t, 'aproof'), up = [], dn = [], add = (q, v) => { if (q && q[4]) (v > 1 ? up : dn).push([v > 1 ? v : 1 / v, q[4]]); }; let q, own = 1;
    if (A && A.bf) { if ((q = live(this, A, 'dmg'))) add(q, q[0]), own *= q[0]; if ((q = live(this, A, 'dmg-'))) add(q, q[0]), own *= q[0]; if (BLOW[k]) { if ((q = live(this, A, 'rate'))) add(q, q[0]); if ((q = live(this, A, 'rate-'))) add(q, q[0]); } }
    if ((q = live(this, t, 'def'))) add(q, q[0]); if ((q = live(this, t, 'vuln'))) add(q, q[0]); const w = this.air2; if (k === 'arrow' && w && w.T > this.t && w.src) { const v = u.side === w.side ? 1 + w.b : 1 - w.b; (v > 1 ? up : dn).push([v > 1 ? v : 1 / v, w.src]); }
    let c = k === 'arrow' ? u.src : k === 'smite' || k === 'fire' ? this.src : null; if (!c && k === 'smite' && A && (q = live(this, A, 'splash'))) c = q[4]; if (!c && A && A.mad) c = A.mad.src;
    t.kept = 0; hurt.call(this, u, t, dmg, k, kick, block); if (ward) { this.score(ward[4], 'b', dmg * 0.55 * own); return; }
    const S1 = t.on && live(this, t, 'shd'), sh = max(0, s0 - (S1 ? S1[0] : 0)), lost = h0 - max(0, t.hp), all = lost + sh + (t.kept || 0); if (!(all > 0)) return;
    if (c) this.score(c, 'd', lost, t); else { const T = A ? book(this.gens[A.g]) : null, L = T ? into(A.gen && k !== 'fall' ? T.own : T.men, kind(A, k)) : into((this.stray || (this.stray = [{}, {}]))[1 - t.side], k); L.d += lost; if (t.gen) L.g += lost; book(this.gens[t.g]).took += lost; if (!t.on) L[t.gen ? 'kg' : 'k']++; }
    if (c && !t.on) this.line(c)[t.gen ? 'kg' : 'k']++; if (sh) this.score(sc, 'b', sh); if (nv && t.kept) this.score(nv[4], 'b', t.kept);
    if (up.length) { let m = 1; for (const p of up) m *= p[0]; share(this, up, 'u', lost * (1 - 1 / m)); } if (dn.length) { let m = 1; for (const p of dn) m *= p[0]; share(this, dn, 'b', all * (m - 1)); }
  };
  const cast = P.cast; P.cast = function (u, i, a) { const G = this.gens[u.g]; cast.call(this, u, i, a); this.line({ u: u.i, i, id: G.sid || G.id }).n++; };
  // how long enemies were kept from fighting
  const daze = P.daze; P.daze = function (t, s) { const a = max(0, t.stun || 0); daze.call(this, t, s); if (this.src && t.on) this.score(this.src, 'c', t.stun - a); };
  const fear = P.fear; P.fear = function (t, u, s) { const a = live(this, t, 'fear'), x = a ? a[1] : this.t; fear.call(this, t, u, s); const b = live(this, t, 'fear'); if (this.src && b) this.score(this.src, 'c', b[1] - x); };
  const confuse = P.confuse; P.confuse = function (t, s) { const r = confuse.call(this, t, s); if (r) { t.mad.src = this.src; this.score(this.src, 'c', s); } return r; };

  // ================================================================ the whole battle ==
  const sum = (a, b) => { for (const k in b) a[k] = k === 'best' ? max(a[k], b[k]) : a[k] + b[k]; return a; };
  RT.account = S => [0, 1].map(side => {
    const O = { gens: [], arms: {}, wreck: { ram: 0, treb: 0, blade: 0 }, all: zero(), men: 0, lost: 0 };
    for (const G of S.gens) {
      if (G.side !== side) continue; const T = book(G), U = G.list.map(i => S.units[i]), M = U.filter(u => !u.gen), Q = { G, id: G.id, troop: G.troop, named: !!(G.sk || G.hero && G.hero.look), took: T.took, own: zero(), men: zero(), sk: [], tot: zero(), arms: T.men, hand: T.own }; for (const k in T.own) sum(Q.own, T.own[k]); for (const k in T.men) sum(Q.men, T.men[k]);
      const kits = RT.KITS && RT.KITS[G.id] || [G.id]; if (G.sk) for (const id of kits) for (let i = 0; i < 4; i++) { const l = T.sk[id + ' ' + i]; Q.sk.push(Object.assign({ id, i, r: G.sk.r[i] }, l || zero())); } for (const s of Q.sk) sum(Q.tot, { n: s.n, d: s.d, g: s.g, k: s.k, kg: s.kg, h: s.h, u: s.u, b: s.b, c: s.c, best: s.best }); Q.magic = Q.tot.d; sum(Q.tot, Q.own); sum(Q.tot, Q.men); sum(O.all, Q.tot);
      const a = O.arms[G.troop] || (O.arms[G.troop] = { men: 0, lost: 0, tot: zero(), by: {} }); const n = M.reduce((s, u) => s + 1000 * (1 + (u.back || 0)), 0), l = n - M.reduce((s, u) => s + max(0, u.on ? u.hp : 0), 0); a.men += n; a.lost += l; O.men += n;   // whoever fell and was replaced by a volunteer counts twice
      O.lost += l; for (const k in T.men) { sum(into(a.by, k), T.men[k]); sum(a.tot, T.men[k]); } O.wreck.blade += G.raz || 0; O.gens.push(Q);
    }
    for (const e of S.eng) if (e.side === side && e.wall) O.wreck[e.k === 'ram' ? 'ram' : 'treb'] += e.wall; O.gens.sort((a, b) => b.named - a.named || b.tot.d - a.tot.d); return O;
  });
})();
