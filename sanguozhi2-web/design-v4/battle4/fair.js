'use strict';
/* ==========================================================================
   What a general's skills may do to soldiers. They open a gap, turn a fight, finish the wounded; they never wipe out healthy men (measured: node check/harm.js).
     RT.FAIR.skill   the most a soldier loses to the skills of one general within RT.FAIR.T seconds, as a share of his full strength
     RT.FAIR.ult     the most he loses to one cast of an ultimate, with everything that comes after it (fire, a second leap, a bursting shield); evo: of an evolved one
     RT.FAIR.tire    a wide ultimate in a packed crowd may do far more than one that hits few: that is what it is for. Only near the end it loses force: the closer it comes to so many strength points (1,000 = one whole soldier), the weaker its blows,
                     but never below the share RT.FAIR.least. Nobody in its way is spared: areas, lengths and widths are never made smaller to balance a skill, only the damage
   Whoever is so weak that a skill says it finishes him off (src.end) is finished off. Generals have no such limit: against each other skills count in full. Loaded last of the rules.
   Gear that strengthens skills (gear.js, C.lift) raises these limits a little, never beyond 93 of 100.
   Where a blow came from is S.src (skills.js, after); an arrow carries its own
   ========================================================================== */
(function () {
  const RT = (typeof window !== 'undefined' ? window : globalThis).RT, { min, max } = Math, P = RT.Sim.prototype, Q = RT.FAIR = { skill: 0.45, ult: 0.65, evo: 0.78, T: 4, tire: 16000, least: 0.6 };
  const cast = P.cast; P.cast = function (u, i, a) { const s = this.sort2(u, i), n = this.due.length; cast.call(this, u, i, a); if (i === 3 && s.evolved) for (let k = n; k < this.due.length; k++) if (this.due[k][2]) this.due[k][2].evo = 1; };
  const run = P.run; P.run = function (u) { const D = u.dash; this.src = D.src; run.call(this, u); this.src = null; };
  const hurt = P.hurt; P.hurt = function (u, t, dmg, k, kick, block) {
    const C = !t.on || t.gen ? null : k === 'arrow' ? u.src : k === 'smite' || k === 'fire' ? this.src : null; if (!C || C.end) return hurt.call(this, u, t, dmg, k, kick, block);
    const ult = C.i === 3, M = t.hm || (t.hm = {}), id = C.u * 2 + (ult ? 1 : 0); if (ult) dmg *= max(Q.least, 1 / (1 + (C.done / Q.tire / (C.lift || 1)) ** 2));
    let q = M[id]; if (!q || (ult ? q.c !== C : this.t > q.T)) q = M[id] = { T: this.t + Q.T, c: C, s: 0 };
    const h = t.hp; t.lim = max(1, min(0.93, (ult ? C.evo ? Q.evo : Q.ult : Q.skill) * (C.lift || 1)) * t.hp0 - q.s); hurt.call(this, u, t, dmg, k, kick, block); t.lim = undefined; const w = h - max(0, t.hp); q.s += w; C.done += w;
  };
})();
