'use strict';
/* ==========================================================================
   Strategists. They use the same skills in the same way as everybody (three work by themselves, the ultimate on R), nothing more to look after.
   What sets them apart is what the skills do: a warrior beats the enemy down, a strategist changes the battlefield.
     hidden fire   lies in the way of whoever comes; the enemy does not see it; whoever steps in burns
     confusion     soldiers lose their wits and fight their own side for some seconds (they count as the other side, nobody can order them)
     the wind      own arrows hit harder, those of the enemy weaker
     silence       a general forgets his skills for a while
     insight       now and then the wiser one sees through a stratagem of the enemy, and nothing comes of it
   RT.WIT = how clever a general is (0–100): decides who sees through whom, and how long tricks last on him and his men (hot heads are fooled longer).
   In a plain fight a strategist is weak: less strength, weaker blows. Rules only (pictures: wilesfx.js).
   ========================================================================== */
(function () {
  const RT = (typeof window !== 'undefined' ? window : globalThis).RT, { sin, cos, min, max, atan2 } = Math, hypot = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c), P = RT.Sim.prototype, K = RT.SKILLS, cl = (v, a, b) => (v < a ? a : v > b ? b : v), up = (a, b) => [0, 1, 2, 3, 4].map(i => a + (b - a) * i / 4);
  RT.WIT = { zhugeliang: 100, simayi: 96, caocao: 91, zhangliao: 78, zhaoyun: 76, guanyu: 75, liubei: 74, huangzhong: 60, xiahoudun: 58, machao: 44, captain: 42, dianwei: 35, zhangfei: 30, lubu: 26 };
  const wit = id => RT.WIT[id] || 45, Z = K.zhugeliang.s, Y = K.simayi.s, set = (o, q) => Object.assign(o, q);

  // ================================================================ their skills ==
  set(Z[0], { n: ['Hidden Fire', '伏火计'], cd: up(11, 8.5), v: { d: up(150, 300), b: up(25, 45), n: [2, 2, 3, 3, 4] }, wit: 1, t: ['Lays fire in the enemy\'s way, up to {n} at once; he does not see it. Whoever steps in: {d} damage, and he burns on for 3 s, {b} a second', '在敌军必经之路暗伏火种，至多 {n} 处，敌不能察；踏入者受 {d} 伤害，并续燃 3 秒，每秒 {b}'],
    aim(S, u, to) {
      const own = S.traps.filter(q => q.u === u.i), free = (x, z) => !S.wall(x, z, 0) && S.clear(u.x, u.z, x, z, 0, u.lay) && !own.some(q => hypot(q.x - x, q.z - z) < 1.7); if (u.lay) return S.aimed(u, Z[0], to); const a = S.aimed(u, Z[0], to); if (a && a.s >= 2) return a; if (own.length >= Z[0].v.n[max(0, S.gens[u.g].sk.r[0] - 1)]) return null;
      let b = null, bd = 12.5; for (const t of S.units) { if (!t.on || t.side === u.side || t.lay || t.cl || t.ride) continue; const d = hypot(t.x - u.x, t.z - u.z); if (d < bd) { bd = d; b = t; } } if (!b || bd < 2.6) return a; const yaw = atan2(b.x - u.x, b.z - u.z), l = min(5.6, bd * 0.55);
      for (const o of [0, 1.8, -1.8]) { const x = u.x + sin(yaw) * l + cos(yaw) * o, z = u.z + cos(yaw) * l - sin(yaw) * o; if (free(x, z)) return { x, z, yaw, L: [], s: 9 }; } return a;
    }, do: (S, u, v, a) => S.lay(u, a, v) });
  set(Z[1], { cd: up(14, 9.5), v: { n: [3, 4, 5, 6, 7], s: up(2.6, 4.6) }, wit: 1, t: ['{n} soldiers lose their wits and fight their own side for {s} s; the others can hardly walk', '{n} 名敌兵神志迷乱，倒戈相向 {s} 秒；其余敌军寸步难行'], do: (S, u, v, a) => { const L = a.L.filter(t => !t.gen).sort((p, q) => hypot(p.x - a.x, p.z - a.z) - hypot(q.x - a.x, q.z - a.z)); let n = 0; for (const t of L) if (n < v.n && S.confuse(t, S.dull(t, v.s))) n++; S.each(a.L, t => { if (!t.mad) S.buff(t, 'spd', 0.35, S.dull(t, v.s)); }); S.zone(u, a, { r: 1.9, T: v.s, d: 0, n: 1, kind: 'maze' }); } });
  set(Z[2], { v: { b: up(0.08, 0.24), s: up(30, 15) }, see: 10, t: ['Friendly generals near him are ready again {b} faster. Every {s} s he can see through a stratagem, and nothing comes of it', '附近友将技能恢复加快 {b}；每 {s} 秒可识破一次敌方计策，使其落空'] });
  set(Z[3], { v: { d: up(370, 750), b: up(0.20, 0.35) }, t: ['The wind turns for 10 s: own arrows {b} stronger, theirs {b} weaker. Then a storm of fire: {d} damage to all who stay in it', '东风骤起 10 秒，我军箭矢增强 {b}，敌军减弱 {b}；烈焰风暴对滞留者造成 {d} 伤害'], do: (S, u, v, a) => { S.gale(u, v.b, 10); S.zone(u, a, { r: 3, T: 5, d: v.d, n: 10, kind: 'storm', sky: 1 }); } });
  set(Y[0], { v: { d: up(100, 205), s: up(0.5, 1.2) }, wit: 1, t: ['Frost seizes a whole group: {d} damage, frozen stiff for {s} s, then half as fast for 3 s', '寒霜侵袭一片敌军，造成 {d} 伤害，冻结 {s} 秒，其后 3 秒行进减半'], do: (S, u, v, a) => { S.each(a.L, t => { S.smite(u, t, v.d, 0.2); S.daze(t, S.dull(t, v.s)); S.buff(t, 'spd', 0.5, 3 + v.s); }); S.zone(u, a, { r: 1.5, T: 1.2 + v.s, d: 0, n: 1, kind: 'frost' }); } });
  set(Y[1], { v: { d: up(230, 500), s: up(2, 4) }, wit: 1, t: ['Drains one enemy, generals first: {d} damage, half of it heals him. The general forgets his skills for {s} s', '吸取一名敌军生机，优先敌将，造成 {d} 伤害，半数化为自身体力；敌将 {s} 秒内无法施展技能'], do: (S, u, v, a) => S.each(a.L, t => { S.smite(u, t, v.d, 0.4); S.heal(u, u, v.d / 2); if (t.gen) S.seal(t, v.s); }) });
  set(Y[2], { v: { b: up(0.12, 0.32), s: up(32, 17) }, see: 10, t: ['His own skills are ready again {b} faster. Every {s} s he can see through a stratagem, and nothing comes of it', '自身技能恢复加快 {b}；每 {s} 秒可识破一次敌方计策，使其落空'] });
  for (const id in K) for (const s of K[id].s) if (s.wit) { const f = s.do; s.do = (S, u, v, a) => { if (u.foil > S.t) { u.foil = 0; S.ev.push({ k: 'wile', n: 'fizz', u: u.i, x: a.x, z: a.z }); return; } f(S, u, v, a); }; }

  // ================================================================ what they are made of ==
  P.mindOf = function (u) { return wit(this.gens[u.g].id); };
  // tricks last longer on hot heads and their men, shorter on clever ones
  P.dull = function (t, s) { return s * (1.3 - 0.55 * this.mindOf(t) / 100); };
  P.seal = function (t, s) { const q = this.gens[t.g].sk; if (!q || !t.gen) return; s = this.dull(t, s); for (let j = 0; j < 4; j++) { q.cd[j] = max(q.cd[j], this.t) + s; q.len[j] = max(q.len[j], q.cd[j] - this.t); } this.ev.push({ k: 'wile', n: 'seal', u: t.i, x: t.x, z: t.z, s }); };
  P.gale = function (u, b, T) { this.air2 = { src: this.src, side: u.side, b, T: this.t + T, t0: this.t, yaw: u.cy }; this.ev.push({ k: 'wile', n: 'gale', u: u.i, x: u.x, z: u.z, side: u.side }); };
  P.lay = function (u, a, v) { const own = this.traps.filter(q => q.u === u.i); if (own.length >= v.n) this.traps.splice(this.traps.indexOf(own[0]), 1); this.traps.push({ src: this.src, x: a.x, z: a.z, u: u.i, side: u.side, t0: this.t + (a.L.length ? 0.15 : 0.7), born: this.t, T: this.t + 50, d: v.d, b: v.b }); this.ev.push({ k: 'wile', n: 'trap', u: u.i, x: a.x, z: a.z, side: u.side }); };
  P.spring = function (q) { this.src = q.src; const u = this.units[q.u]; this.ev.push({ k: 'wile', n: 'spring', u: q.u, x: q.x, z: q.z, side: q.side }); const by = Object.assign(Object.create(u), { x: q.x, z: q.z, side: q.side }); for (const t of this.units) if (t.on && t.side !== q.side && !t.lay && !t.cl && !t.ride && hypot(t.x - q.x, t.z - q.z) < 1.75) { this.smite(by, t, q.d * 0.55, 1.4); this.burn(u, t, q.b, 3); } this.zone(u, q, { r: 1.6, T: 3, d: q.d * 0.45, n: 6, kind: 'fire', burn: [q.b, 3] }); this.src = null; };
  // ---- he fights for the others for a while. Never generals, crews, men on ladders; nobody at the palace; not the last few of an army
  P.confuse = function (t, s) {
    if (!t.on || t.gen || t.mad || t.cl || t.ride || t.lay || t.duel || t.ord.t === 'crew' || t.ord.t === 'board' || t.down > 0.6 || this.has(t, 'steady')) return false; const g = this.W.goal; if (g && hypot(t.x - g.x, t.z - g.z) < g.r + 1.5) return false; let n = 0; for (const q of this.units) if (q.on && !q.mad && q.side === t.side) n++; if (n < 10) return false;
    t.mad = { s: t.side, T: this.t + s, ord: t.ord, x: t.px0, z: t.pz0 }; this.turn2(t, 1 - t.side); t.ord = { t: 'idle' }; t.px0 = t.x; t.pz0 = t.z; return true;
  };
  P.turn2 = function (t, side) { t.side = side; t.tgt = -1; t.at = 0; t.atk = 0; t.sw = 0; t.cmb = 0; t.out = null; t.think = 0; for (const q of this.units) if (q.tgt === t.i) { q.tgt = -1; q.think = 0; } };
  P.calm = function (t) { const m = t.mad; t.mad = 0; this.turn2(t, m.s); if (t.ord.t === 'idle') { t.ord = m.ord && m.ord.t !== 'attack' ? m.ord : { t: 'idle' }; t.px0 = t.x; t.pz0 = t.z; } };
  // who looks through this one? the wiser one more likely; it costs him his insight for a while
  P.insight = function (u, a) {
    const A = this.gens[u.g]; for (const B of this.gens) { const b = this.units[B.lead], k = B.sk; if (B.side === A.side || !k || !k.r[2] || !b.on || this.t < (B.seeT || 0)) continue; const p = RT.kit(B).s[2]; if (!p.see || min(hypot(b.x - u.x, b.z - u.z), a ? hypot(b.x - a.x, b.z - a.z) : 99) > p.see) continue; const T = p.v.s[k.r[2] - 1]; if (this.rnd() < cl(0.55 + (wit(B.id) - wit(A.id)) * 0.04, 0.1, 0.9)) { B.seeT = this.t + T; return b; } B.seeT = this.t + T * 0.35; } return null;
  };

  // ================================================================ where the battle listens ==
  const target = P.target; P.aimed = target; P.target = function (u, s, to) { return s.aim ? s.aim(this, u, to) : target.call(this, u, s, to); };
  const cast = P.cast; P.cast = function (u, i, a) { const s = this.sort2(u, i); cast.call(this, u, i, a); if (!s.wit) return; const b = this.insight(u, a); if (b) { u.foil = this.t + 3; this.ev.push({ k: 'wile', n: 'seen', u: b.i, t: u.i, x: b.x, z: b.z }); } };
  const add = P.addGeneral; P.addGeneral = function (o) { if (!this.traps) this.traps = []; return add.call(this, o); };
  const spells = P.spells; P.spells = function () {
    if (this.traps.length && this.n % 3 === 0) { const L = this.traps; for (const q of L) { if (this.t > q.T) { q.gone = 1; continue; } if (this.t < q.t0) continue; let hit = 0; this.around(q.x, q.z, 0.95, t => { if (t.side !== q.side && !t.mad && !t.cl && !t.ride && hypot(t.x - q.x, t.z - q.z) < 0.9) hit = 1; }, 0); if (hit) { q.gone = 1; this.spring(q); } } if (L.some(q => q.gone)) this.traps = L.filter(q => !q.gone); }
    if (this.n % 3 === 1) for (const t of this.units) if (t.mad && t.on && t.mad.T < this.t) this.calm(t); spells.call(this);
  };
  const hurt = P.hurt; P.hurt = function (u, t, dmg, k, kick, block) { const w = this.air2; if (k === 'arrow' && w && w.T > this.t) dmg *= u.side === w.side ? 1 + w.b : 1 - w.b; hurt.call(this, u, t, dmg, k, kick, block); };
  const die = P.die; P.die = function (t, by, k, kick) { if (t.on && t.mad) { t.side = t.mad.s; t.mad = 0; } die.call(this, t, by, k, kick); };
  // won or lost: whoever is only confused still counts for his own army
  const judge = P.judge; P.judge = function () { const L = this.units.filter(u => u.mad && u.on); if (!L.length) return judge.call(this); for (const u of L) u.side = u.mad.s; judge.call(this); for (const u of L) if (u.mad) u.side = 1 - u.mad.s; };
  const order = P.order; P.order = function (ids, o) { if (ids.some(i => this.units[i].mad)) ids = ids.filter(i => !this.units[i].mad); return order.call(this, ids, o); };
  const grow = P.grow; P.grow = function (G) { grow.call(this, G); const u = this.units[G.lead]; if (u.role !== 'fan') return; const k = u.hp / u.hp0; u.hp0 *= 0.85; u.hp = u.hp0 * min(1, k); u.dmg *= 0.75; };
})();
