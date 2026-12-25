'use strict';
/* ==========================================================================
   The story of the battle, for the timeline of the report (review.js): how many men stood on each side, second by second, and what turned the day.
     S.story.s   [t, strength of side 0, strength of side 1] once a second (strength points, soldiers only: 1000 = one figure)
     S.story.e   { k, t, side, g, ... }  fall { by, duel } · ult { i, id, d0 → d: what this one cast did } · gate wall relief militia sally ambush camp reserve last
   It only watches: no draw from the dice, nothing changed. Loaded after tally.js
   ========================================================================== */
(function () {
  const RT = (typeof window !== 'undefined' ? window : globalThis).RT, P = RT.Sim.prototype, sum = q => q.d + q.h + q.u + q.b, book = S => S.story || (S.story = { s: [], e: [], n: 0 });
  const count = S => { const m = [0, 0]; for (const u of S.units) if (u.on && !u.gen && !S.gens[u.g].eng) m[u.side] += u.hp; return m; };
  const note = (S, o) => { const L = book(S).e, last = L[L.length - 1]; o.t = S.t; if (o.k === 'sally' && L.some(q => q.k === 'sally' && S.t - q.t < 25) || o.k === 'sally' && last && last.k === 'sally') return; L.push(o); return o; };
  const home = S => (S.W.goal ? S.W.goal.own : 1), KEEP = { relief: 1, militia: 1, sally: 1, ambush: 1, campfire: 1, reserve: 1, last: 1, 'break': 1 };
  const step = P.step; P.step = function () {
    const B = book(this); if (!B.s.length) B.s.push([this.t, ...count(this)]); let n = this.ev.length; const r = step.apply(this, arguments); if (this.ev.length < n) n = 0;
    for (; n < this.ev.length; n++) { const e = this.ev[n]; if (!KEEP[e.k]) continue; if (e.k === 'break') note(this, { k: this.ways[e.w].k === 'wall' ? 'wall' : 'gate', side: home(this) }); else note(this, { k: e.k === 'campfire' ? 'camp' : e.k, side: e.side === undefined ? home(this) : e.side, g: typeof e.g === 'number' ? e.g : undefined }); }
    if (this.t >= B.s[B.s.length - 1][0] + 1 || this.over && !B.end) { B.s.push([this.t, ...count(this)]); if (this.over) B.end = 1; } return r;
  };
  const die = P.die; P.die = function (t, by) { const on = t.on, D = t.duel, B = by && by.i >= 0 ? this.units[by.i] : null; die.apply(this, arguments); const hero = u => this.gens[u.g].troop !== 'crew' && !!this.gens[u.g].hero.zh; if (on && !t.on && t.gen && this.gens[t.g].troop !== 'crew') note(this, { k: 'fall', side: t.side, g: t.g, by: B && B.side !== t.side ? B.g : undefined, duel: !!(D && B && B.gen && hero(B) && hero(t) && (D.a === B.i || D.b === B.i)) }); };
  // what one cast of an ultimate did = what its line in the book grew by until the next one
  const cast = P.cast; P.cast = function (u, i) { if (i !== 3) return cast.apply(this, arguments); const G = this.gens[u.g], id = G.sid || G.id, q = this.line({ u: u.i, i, id }), d0 = sum(q), B = book(this), key = u.g + ' ' + id, was = (B.u || (B.u = {}))[key]; if (was) was.d = d0 - was.d0; B.u[key] = note(this, { k: 'ult', side: u.side, g: u.g, id, i, evo: G.sk && G.sk.r[3] > 4 ? 1 : 0, d0 }); return cast.apply(this, arguments); };
  RT.story = S => { const B = book(S); for (const e of B.e) if (e.k === 'ult' && e.d === undefined) { const G = S.gens[e.g]; e.d = sum(S.line({ u: G.lead, i: 3, id: e.id })) - e.d0; } return B; };
})();
