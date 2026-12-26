'use strict';
/* ==========================================================================
   What the numbers on gear do in a battle (rules; the table is sheet.js, famous powers are relics.js). Comes with the letter of the game: gens[].st = { atk: 12, crit: 4 … } sums of all he wears, in points of the sheet.
     G.fit   the same as shares (0.12), or nothing when he wears nothing     u.fmv walks faster     u.fhs strikes faster
     blows of the general    war · atk · crit · pierce · charge · haste            skills, powers and healing   intel · atk · tac · crit · pierce · cool, effects last longer
     blows of his men        half of atk and haste, morale                                   what he stands               hp · def · block · regen; his men half of def, morale
   Skills stay fair to soldiers: what they may lose at most (fair.js) grows a little with the gear, a healthy man still survives every cast.
   The books: one line for all of it, 'gear 0' → Q.gear in RT.account: u struck harder, b kept away, h healed, n critical hits. Loaded after relics.js
   ========================================================================== */
(function () {
  const RT = (typeof window !== 'undefined' ? window : globalThis).RT, { min, max, hypot } = Math, P = RT.Sim.prototype, SH = RT.SHEET, HIT = 0.62, BLOW = { cut: 1, stab: 1, brace: 1, charge: 1, arrow: 1 };
  const R = RT.GEAR = { men: SH.PER.men, soft: 0.4, rest: 5, heal: 0.0001, long: 0.5, calm: 5 };   // men: share of attack, attack speed, defence and movement his soldiers get · soft: piercing against people without a shield · rest: a pause so long makes the next blow a first one · heal: of his health a second for each point of recovery · long: how far skill power makes effects last longer · calm: seconds without a blow until he recovers twice as fast

  P.fitOut = function (G, st, pic) {
    const o = SH.clean(st); if (!o) return; const F = G.fit = {}; G.kit = { n: ['All gear', '全身装备'], say: ['Everything the numbers on the gear added in this battle', '一身装备的属性在这一战里多出来的'], col: [0.86, 0.78, 0.56], rar: 'rare', st: o, hp: this.units[G.lead].hp0, pic: pic || '' }; for (const k of SH.K) F[k] = (o[k] || 0) / 100; F.src = { u: G.lead, i: 0, id: 'gear', ever: 1, done: 0 }; F.own = (1 + F.war * SH.PER.war) * (1 + F.atk); F.wit = (1 + F.intel * SH.PER.intel) * (1 + F.tac); F.mag = F.wit * (1 + F.atk); F.men = (1 + F.atk * R.men) * (1 + F.morale); F.wide = 1 + (F.tac + F.intel) * R.long; F.last = -99; this.fitted = 1;
    const L = this.units[G.lead]; L.hp0 *= (1 + F.hp) * (1 + F.war * SH.PER.warHp); L.hp = L.hp0; L.fmv = 1 + F.move; L.fhs = F.haste; for (const i of G.list) if (i !== G.lead) { const q = this.units[i]; q.fmv = 1 + F.move * R.men; q.fhs = F.haste * R.men; }
  };
  const fit = (S, u) => u && S.gens[u.g].fit, stars = (S, F, t, by, d, h) => { S.ev.push({ k: 'relic', n: h ? 'mend' : 'crit', u: t.i, x: t.x, z: t.z, by, d }); S.score(F.src, 'n', 1); };
  const lucky = (S, F) => S.rnd() < SH.BASE.crit / 100 + F.crit, crit = F => 1 + SH.BASE.critDmg / 100 + F.critDmg;

  // ================================================================ every blow ==
  const hurt = P.hurt; P.hurt = function (u, t, dmg, k, kick, block) {
    if (!this.fitted || !t.on || this.rz) return hurt.call(this, u, t, dmg, k, kick, block);
    const A = u.i >= 0 ? this.units[u.i] : null, cast = k === 'arrow' ? u.src : k === 'smite' || k === 'fire' ? this.src : null, D = this.gens[t.g].fit; let F = null, m = 1, w = 1, hit = 0, now = this.t;
    if (cast) { F = fit(this, this.units[cast.u]); if (F) { m = F.mag; if (!cast.ever && this.units[cast.u].dash) m *= 1 + F.charge; cast.lift = F.wide; } }
    else if (A && (F = fit(this, A))) { if (!A.gen) m = k === 'smite' || !BLOW[k] ? 1 : F.men * (k === 'charge' ? 1 + F.charge * R.men : 1); else if (BLOW[k] || k === 'smite') { m = F.own; if (k === 'charge' || now - F.last > R.rest) m *= 1 + F.charge; F.last = now; } }
    if (F && (cast || A && A.gen)) { m *= 1 + F.pierce * (t.gen || t.R && t.R.block ? 1 : R.soft); if (m > 0 && lucky(this, F)) { m *= crit(F); hit = 1; } }
    if (D) { if (t.gen) { w = 1 + D.def; D.hurt = now; if (!block && BLOW[k] && !cast && t.down <= 0 && this.rnd() < D.block) { block = 1; this.score(D.src, 'b', dmg * m / w * HIT * 0.78); } } else w = (1 + D.def * R.men) * (1 + D.morale * R.men); }
    if (m === 1 && w === 1) return hurt.call(this, u, t, dmg, k, kick, block); const h0 = t.hp; hurt.call(this, u, t, dmg * m / w, k, kick, block); const lost = h0 - max(0, t.hp); if (hit && A && lost > 0) stars(this, F, t, A.i, lost); if (!(lost > 0)) return; if (F && m > 1) this.score(F.src, 'u', lost * (1 - 1 / m)); if (D && w > 1) this.score(D.src, 'b', lost * (w - 1));
  };

  // ================================================================ skills ==
  const mine = S => { const c = S.src; return c && c.u >= 0 ? S.gens[S.units[c.u].g].fit : null; };
  const heal = P.heal; P.heal = function (u, t, h) { if (this.fitted && t.on && t.hp < t.hp0) { const F = fit(this, u), D = t.gen ? this.gens[t.g].fit : null, h0 = h; if (F) { h *= F.wit; if (lucky(this, F)) { h *= crit(F); stars(this, F, t, u.i, min(t.hp0 - t.hp, h), 1); } } if (D) h *= 1 + D.regen; if (F && h > h0) this.score(F.src, 'u', min(t.hp0 - t.hp, h) * (1 - h0 / h)); } heal.call(this, u, t, h); };
  const buff = P.buff; P.buff = function (u, k, v, T) {
    const F = this.fitted && mine(this); if (F && F.wide > 1) { if (k === 'shd') v *= F.wit; else if (T > 1) T *= F.wide; else if ((k === 'dmg' || k === 'spd' || k === 'rate' || k === 'def' || k === 'vuln') && v > 0) v = v > 1 ? 1 + (v - 1) * F.wide : max(0.3, 1 - (1 - v) * F.wide); } buff.call(this, u, k, v, T);
  };
  const daze = P.daze; P.daze = function (t, s) { const F = this.fitted && mine(this); daze.call(this, t, F ? s * F.wide : s); };
  const fear = P.fear; P.fear = function (t, u, s) { const F = this.fitted && mine(this); fear.call(this, t, u, F ? s * F.wide : s); };
  const taunt = P.taunt; P.taunt = function (t, u, s) { const F = this.fitted && mine(this); taunt.call(this, t, u, F ? s * F.wide : s); };
  if (P.confuse) { const confuse = P.confuse; P.confuse = function (t, s) { const F = this.fitted && mine(this); return confuse.call(this, t, F ? s * F.wide : s); }; }
  // sooner ready, but together with famous gear never sooner than after 45 of 100 parts of the time
  const cast = P.cast; P.cast = function (u, i, a) { cast.call(this, u, i, a); const G = this.gens[u.g], F = G.fit, k = G.sk; if (!F || !F.cool || !k) return; const r = this.sort2(u, i).cd[k.r[i] - 1] || k.len[i], c = max(1 - F.cool, min(1, 0.45 * r / k.len[i])); k.len[i] *= c; k.cd[i] = this.t + (k.cd[i] - this.t) * c; };
  const invoke = P.invoke; if (invoke) P.invoke = function (u, r, q, s, a) { invoke.call(this, u, r, q, s, a); const F = this.gens[u.g].fit; if (F && F.cool) { r.len *= 1 - F.cool; r.cd = this.t + r.len; } };

  // ================================================================ how fast, and how he heals ==
  const move = P.move; P.move = function (u, x, z, sp, face) { move.call(this, u, x, z, u.fmv && sp > 0 ? sp * u.fmv : sp, face); };
  const start = P.start; P.start = function (u, t, fin) { start.call(this, u, t, fin); if (u.fhs) u.fast *= 1 + u.fhs; };
  const act = P.act; P.act = function (u) { if (u.fhs && u.cd > 0 && !(u.cast > 0) && !u.dash) u.cd -= u.fhs / 30; act.call(this, u); };
  const always = P.always; P.always = function () { always.call(this); if (!this.fitted || this.over) return; for (const G of this.gens) { const F = G.fit, u = F && F.regen ? this.units[G.lead] : null; if (!u || !u.on || u.hp >= u.hp0) continue; const h = min(u.hp0 - u.hp, u.hp0 * F.regen * 100 * R.heal * 0.5 * (this.t - (F.hurt || -99) > R.calm && this.t - F.last > R.calm ? 2 : 1)); u.hp += h; this.score(F.src, 'h', h); } };

  // ================================================================ in the books ==
  const account = RT.account; if (account) RT.account = S => {
    const A = account(S); if (S.fitted) for (const O of A) for (const Q of O.gens) {
      if (!Q.G.fit) continue; const l = Q.gear = Object.assign({ n: 0, d: 0, g: 0, k: 0, kg: 0, h: 0, u: 0, b: 0, c: 0, best: 0 }, Q.G.tal && Q.G.tal.sk['gear 0'], { id: 'gear', i: 0, r: 1 }); l.crits = l.n; l.n = 0; l.q = Q.G.kit; for (const T of [Q.tot, O.all]) for (const k of ['h', 'u', 'b']) T[k] += l[k]; if (l.q) Q.rel = [l].concat(Q.rel || []);
    } return A;
  };
})();
