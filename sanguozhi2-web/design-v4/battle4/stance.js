'use strict';
/* ==========================================================================
   Two ways to fight for one general: Huang Zhong shoots, or he draws the great blade. Rules only (pictures: stancefx.js).
     S.order(ids, { t: 'stance' })  changes over whoever of them can (one key, V). It takes half a second, then he is quick on his feet for a moment
     A stance is a second page in the skill book: RT.KITS[general] = [page one, page two]. RT.kit(G) is the page that counts now, G.sid its name.
     The points belong to the general: a rank bought for skill 1 holds on both pages. What has been used rests by itself on each page; the ultimate is one for both.
     The computer, and a general on his own judgement: the blade when they are upon him, the bow when he has air again.
   ========================================================================== */
(function () {
  const RT = (typeof window !== 'undefined' ? window : globalThis).RT, { sin, cos, min, max, atan2 } = Math, hypot = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c), P = RT.Sim.prototype, DT = RT.STEP, K = RT.SKILLS, up = (a, b) => [0, 1, 2, 3, 4].map(i => a + (b - a) * i / 4);
  RT.KITS = { huangzhong: ['huangzhong', 'huangdao'] }; RT.ARMS = { huangzhong: 'bow', huangdao: 'glaive' };
  K.huangdao = { col: [1, 0.56, 0.24], pref: [0, 2, 1], of: 'huangzhong', s: [
    { n: ['Dingjun Cleave', '定军斩'], k: 'a', cd: up(14, 9.5), v: { d: up(115, 225) }, shape: { k: 'cone', r: 2.25, a: 1.25 }, min: 2, t: ['The great blade cuts through all before him: {d} damage, they reel', '大刀横斩身前敌军，造成 {d} 伤害并使其踉跄'], do: (S, u, v, a) => S.each(a.L, t => { S.smite(u, t, v.d, 2.2); S.daze(t, 0.5); }) },
    { n: ['Down the Slope', '居高临下'], k: 'a', cd: up(13, 9), v: { d: up(110, 220) }, shape: { k: 'dash', l: 4.4 }, min: 1.5, t: ['Storms straight through them: {d} damage to all in the way, they reel', '直冲敌阵，对沿途敌军造成 {d} 伤害并使其踉跄'], do: (S, u, v, a) => S.dash(u, a, { d: v.d, daze: 0.7 }) },
    { n: ['Old but Strong', '老当益壮'], k: 'p', v: { b: up(0.08, 0.24) }, aura: { r: 6, who: 'own', key: 'def', val: v => 1 - v.b, me: 1 }, t: ['He and his men near him take {b} less damage', '自身与身边本部所受伤害减少 {b}'] },
    { n: ['Mount Dingjun', '定军山'], k: 'u', cd: up(40, 34), v: { d: up(300, 620) }, shape: { k: 'spot', r: 2.3, far: 5.6 }, wind: 0.35, t: ['He leaps high and brings the blade down: {d} damage to all around, generals half as much again', '纵身跃起，大刀劈落，对周围敌军造成 {d} 伤害，敌将再加五成'], do: (S, u, v, a) => S.leap(u, a, v.d) }] };
  RT.kit = G => K[G.sid || G.id];

  P.stance = function (G, n) {
    const kits = RT.KITS[G.id], u = this.units[G.lead], k = G.sk; if (!kits || !k || !u.on || u.mount || u.ride || u.cl || this.t < (G.swT || 0)) return false; const now = max(0, kits.indexOf(G.sid || G.id)), to = n === undefined ? 1 - now : n; if (to === now) return false;
    const box = G.box || (G.box = {}), a = kits[now], b = kits[to], role = RT.ARMS[b]; box[a] = [k.cd.slice(), k.len.slice()]; const o = box[b] || [[0, 0, 0, 0], [1, 1, 1, 1]]; o[0][3] = k.cd[3]; o[1][3] = k.len[3]; k.cd = o[0]; k.len = o[1];
    G.sid = b; u.role = role; u.R = RT.ROLE[role]; this.grow(G); u.at = 0; u.atk = 0; u.sw = 0; u.cmb = 0; u.chg = 0; u.fin = 0; u.nos = null; u.cd = 0.45; u.cast = max(u.cast || 0, 0.45); u.think = 0; if (!u.duel) u.tgt = -1; if (u.duel && u.R.far) this.part(u.duel); G.swT = this.t + 1.2; G.swN = this.t; this.buff(u, 'spd', 1.35, 2.2); this.ev.push({ k: 'stance', x: u.x, z: u.z, u: u.i, g: G.i, id: b, to }); return true;
  };
  // over their heads and down among them
  P.leap = function (u, a, d) { const l = hypot(a.x - u.x, a.z - u.z), yaw = l > 0.05 ? atan2(a.x - u.x, a.z - u.z) : u.yaw; if (u.duel) this.part(u.duel); const go = min(l, max(0.2, this.reach(u, yaw, l))); u.dash = { src: this.src, fly: 1, yaw, l: go, p: 0, T: 0.34 + go * 0.045, h: 0.75 + go * 0.16, d }; u.at = 0; u.atk = 0; u.chg = 0; u.out = null; u.cast = 0; u.tgt = -1; };
  const run = P.run; P.run = function (u) {
    const D = u.dash; if (!D.fly) return run.call(this, u); const s = sin(D.yaw), c = cos(D.yaw), v = D.l / D.T; D.p = min(1, D.p + DT / D.T); u.yaw = D.yaw; u.tw = 0; u.om = 0; u.stun = 0; u.down = 0; u.kx = u.kz = 0; u.vx = s * v; u.vz = c * v; u.v = v; this.slide(u, s * v * DT, c * v * DT); u.vh = 0; u.hy = D.p < 1 ? 4 * D.h * D.p * (1 - D.p) : 0; if (D.p < 1) return;
    u.dash = null; u.v = 0; u.vx = u.vz = 0; u.think = 0; u.cd = 0.25; u.px0 = u.x; u.pz0 = u.z; this.ev.push({ k: 'slam', x: u.x, z: u.z, u: u.i, r: 2.3 }); for (const t of this.foes(u, u.x, u.z, 2.3, 0)) this.smite(u, t, D.d * (t.gen ? 1.5 : 1), 2.8, 2.0);
  };
  const order = P.order; P.order = function (ids, o) { if (o.t !== 'stance') return order.call(this, ids, o); const L = []; for (const g of new Set(ids.map(i => this.units[i].g))) if (this.stance(this.gens[g], o.n)) L.push(this.gens[g]); return L; };
  const casts = P.casts; P.casts = function () {
    if (this.n % 8 === 0 && !this.over) for (const G of this.gens) { if (!RT.KITS[G.id] || !G.sk || !(this.aiSide > 1 || this.led(G))) continue; const u = this.units[G.lead]; if (!u.on || this.t < (G.swN || -9) + 5) continue; let near = 0; this.around(u.x, u.z, 2.6, t => { if (t.side !== u.side && !t.cl && this.same(u, t) && hypot(t.x - u.x, t.z - u.z) < (G.sid === 'huangdao' ? 2.6 : 1.7)) near++; }, u.lay); if (G.sid !== 'huangdao') { G.swH = near ? (G.swH || 0) + 1 : 0; if (G.swH > 2 && u.hp > u.hp0 * 0.3) this.stance(G, 1); } else { G.swH = near ? 0 : (G.swH || 0) - 1; if (G.swH < -5) this.stance(G, 0); } }
    casts.call(this);
  };
})();
