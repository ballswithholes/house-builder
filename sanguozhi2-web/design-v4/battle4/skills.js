'use strict';
/* ==========================================================================
   Storm the City - generals: levels 1 to 20, four skills each, five ranks a skill. Rules only, no pictures (those are in skillfx.js).
     Levels stay as they are while the battle lasts; experience is paid afterwards (RT.spoils), and then the player chooses what to learn (report.js).
     One point a level. The ultimate can be raised at levels 5, 9, 13, 17 and 20, the others at 1, 3, 5, 7 and 9: at level 20 everything is full, the way there is free.
     k: 'a' works by itself in a fight as soon as it is ready · 'p' always works · 'u' the ultimate, only when it is called: S.order(ids, { t: 'ult', x, z })
     shape = where it works: cone, ring (round him), line, spot (a place), one (a single enemy), dash (he rides or runs through), pals (friends round him), self
     v = the numbers of the five ranks, {name} in the text shows them.   Adds to RT.Sim.
   ========================================================================== */
(function () {
  const RT = (typeof window !== 'undefined' ? window : globalThis).RT, { sin, cos, abs, min, max, atan2, floor, PI } = Math, hypot = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c), P = RT.Sim.prototype, DT = RT.STEP, wrap = RT.wrap, cl = (v, a, b) => (v < a ? a : v > b ? b : v), up = (a, b) => [0, 1, 2, 3, 4].map(i => a + (b - a) * i / 4), HIT = 0.62;
  // ================================================================ levels and points ==
  const LV = RT.LV = {
    max: 20, ult: [5, 9, 13, 17, 20], base: [1, 3, 5, 7, 9], need: l => 200 + 40 * l, start: 5,
    // experience that stands for a level, and back
    xp: l => { let s = 0; for (let i = 1; i < l; i++) s += LV.need(i); return s; }, of: xp => { let l = 1; while (l < LV.max && xp >= LV.need(l)) { xp -= LV.need(l); l++; } return l; }, part: xp => { let l = 1; while (l < LV.max && xp >= LV.need(l)) { xp -= LV.need(l); l++; } return l >= LV.max ? 1 : xp / LV.need(l); },
    left: k => k.lv - k.r[0] - k.r[1] - k.r[2] - k.r[3], from: (i, r) => (i === 3 ? LV.ult : LV.base)[r], can: (k, i) => LV.left(k) > 0 && k.r[i] < 5 && k.lv >= LV.from(i, k.r[i]),
    // the advice: the ultimate whenever it is possible, one point in each of the others, then in the general's own order
    advise: (k, id) => { if (LV.can(k, 3)) return 3; const o = (RT.SKILLS[id] || {}).pref || [0, 1, 2]; for (const i of o) if (!k.r[i] && LV.can(k, i)) return i; for (const i of o) if (LV.can(k, i)) return i; return -1; },
    // what a battle is worth: half of it for being there, more for a victory, then the deeds of the general and his troops; a general beaten man to man counts most.
    // At equal strength a victory is about one level at 5 and half a level at 19: some 25 battles from level 5 to 20. Against stronger enemies one learns more, against weaker ones less
    pay: { won: 320, lost: 160, man: 12, gen: 60, duel: 150 }, odds: (own, foe) => cl(1 + 0.06 * (foe - own), 0.4, 1.6),
    spend: (k, id) => { let i; while ((i = LV.advise(k, id)) >= 0) k.r[i]++; return k; }, body: l => 1 + 0.02 * (l - 5)
  };
  RT.spoils = (S, G, own) => { const m = G.merit || { gens: 0, duels: 0 }, won = S.over && S.over.win === G.side, W = LV.pay, men = max(0, G.list.reduce((a, i) => a + (S.units[i].kills || 0), 0) - m.gens), L = S.gens.filter(q => q.side !== G.side && q.sk), foe = L.length ? L.reduce((a, q) => a + q.sk.lv, 0) / L.length : own, f = LV.odds(own, foe), one = v => Math.round(v * f), o = { won, men, gens: m.gens, duels: m.duels, f, was: one(won ? W.won : W.lost), forMen: one(men * W.man), forGens: one(m.gens * W.gen), forDuels: one(m.duels * W.duel) }; o.xp = o.was + o.forMen + o.forGens + o.forDuels; return o; };
  RT.kit = G => RT.SKILLS[G.id];   // the page of the skill book that counts now (stance.js knows generals with two)
  const val = RT.skVal = (s, r) => { const o = {}; for (const k in s.v) o[k] = s.v[k][max(0, r - 1)]; return o; };

  // ================================================================ the skills ==
  const pc = a => a;   // numbers below 3 are shares, the text shows them as per cent
  const K = RT.SKILLS = {
    guanyu: { col: [0.36, 0.96, 0.62], pref: [0, 2, 1], s: [
      { n: ['Crescent Sweep', '青龙偃月'], k: 'a', cd: up(11.5, 8.5), v: { d: up(110, 185) }, shape: { k: 'cone', r: 2.3, a: 1.3 }, min: 2, t: ['The Green Dragon blade sweeps a wide half circle: {d} damage', '青龙刀横扫身前半圆，造成 {d} 伤害'], do: (S, u, v, a) => S.each(a.L, t => S.smite(u, t, v.d, 2.4)) },
      { n: ['Before the Wine Cools', '温酒斩将'], k: 'a', cd: up(14, 11), v: { d: up(360, 760) }, shape: { k: 'one', r: 2.4, gen: 1 }, t: ['One mighty blow against an enemy general: {d} damage, he reels', '对敌将施以重斩，造成 {d} 伤害并使其踉跄'], do: (S, u, v, a) => S.each(a.L, t => { S.smite(u, t, v.d, 2.6); S.daze(t, 1.2); }) },
      { n: ['Honour', '义薄云天'], k: 'p', v: { b: up(0.06, 0.18) }, aura: { r: 5, who: 'own', key: 'def', val: v => 1 - v.b }, t: ['His own men near him take {b} less damage', '身边本部所受伤害减少 {b}'] },
      { n: ['Drown the Seven Armies', '水淹七军'], k: 'u', cd: up(41, 34), v: { d: up(240, 500) }, shape: { k: 'line', l: 9.5, w: 1.6 }, wind: 0.45, t: ['A flood rolls forward and sweeps the enemy away: {d} damage, survivors wade slowly', '洪水奔涌向前，冲走敌军，造成 {d} 伤害并使其步履维艰'], do: (S, u, v, a) => S.wave(u, a, { sp: 7.5, d: v.d, kind: 'flood', push: 4.2, slow: 0.5 }) }] },
    zhangfei: { col: [1, 0.46, 0.30], pref: [1, 0, 2], s: [
      { n: ['Thunder Roar', '当阳怒喝'], k: 'a', cd: up(11.5, 8), v: { s: up(0.9, 1.7), d: up(40, 80) }, shape: { k: 'ring', r: 2.5 }, min: 3, t: ['His roar stuns everybody round him for {s} s and does {d} damage', '一声怒喝，震慑周围敌军 {s} 秒，并造成 {d} 伤害'], do: (S, u, v, a) => S.each(a.L, t => { S.smite(u, t, v.d, 1.2); S.daze(t, v.s); }) },
      { n: ['Serpent Lance', '丈八蛇矛'], k: 'a', cd: up(11, 8), v: { d: up(130, 235) }, shape: { k: 'line', l: 3.6, w: 0.42 }, min: 1, t: ['A thrust through the whole row: {d} damage to all in line', '长矛贯穿一线敌军，造成 {d} 伤害'], do: (S, u, v, a) => S.each(a.L, t => S.smite(u, t, v.d, 2)) },
      { n: ['Drunken Rage', '醉怒'], k: 'p', v: { b: up(0.25, 0.60) }, self: (S, u, v) => S.buff(u, 'dmg', 1 + v.b * (1 - u.hp / u.hp0), 0.8), t: ['The worse he is wounded, the harder he strikes: up to {b} more', '伤势越重出手越狠，至多提高 {b}'] },
      { n: ['Hold the Bridge', '据水断桥'], k: 'u', cd: up(41, 34), v: { d: up(190, 420), b: up(0.25, 0.45) }, shape: { k: 'ring', r: 4 }, wind: 0.5, t: ['The ground bursts, everybody round him is thrown down: {d} damage. He and his men then take {b} less for 6 s', '大地崩裂，周围敌军尽数倒地，造成 {d} 伤害；其后 6 秒本部所受伤害减少 {b}'], do: (S, u, v, a) => { S.each(a.L, t => { S.smite(u, t, v.d, 2.2, 1.6); S.daze(t, 1.4); }); S.each(S.own(u, 6), t => S.buff(t, 'def', 1 - v.b, 6)); } }] },
    liubei: { col: [1, 0.70, 0.78], pref: [0, 2, 1], s: [
      { n: ['Benevolence', '仁德'], k: 'a', cd: up(17, 12.5), v: { h: up(140, 260) }, shape: { k: 'pals', r: 5 }, hurt: 500, t: ['Tends the five who are wounded worst: {h} men return to each', '救治伤势最重的五队，各恢复 {h} 人'], do: (S, u, v, a) => S.each(a.L.slice().sort((p, q) => (q.hp0 - q.hp) - (p.hp0 - p.hp)).slice(0, 5), t => S.heal(u, t, v.h)) },
      { n: ['Twin Swords', '双股剑'], k: 'a', cd: up(11, 8), v: { d: up(90, 165) }, shape: { k: 'ring', r: 1.6 }, min: 2, t: ['Both swords whirl: {d} damage to everybody round him', '双剑齐舞，对周围敌军造成 {d} 伤害'], do: (S, u, v, a) => S.each(a.L, t => S.smite(u, t, v.d, 1.4)) },
      { n: ['Love of the People', '携民渡江'], k: 'p', v: { h: up(6, 16), b: up(0.04, 0.12) }, aura: { r: 5, who: 'own', key: 'spd', val: v => 1 + v.b, heal: v => v.h }, t: ['His own men near him walk {b} faster, and {h} wounded a second return', '身边本部行进加快 {b}，每秒恢复 {h} 人'] },
      { n: ['Oath of the Peach Garden', '桃园结义'], k: 'u', cd: up(53, 45), v: { h: up(220, 440), b: up(0.20, 0.40) }, shape: { k: 'pals', r: 6.5 }, wind: 0.5, t: ['All friends round him recover {h} men and strike {b} harder for 8 s', '周围友军各恢复 {h} 人，8 秒内伤害提高 {b}'], do: (S, u, v, a) => S.each(a.L, t => { S.heal(u, t, v.h); S.buff(t, 'dmg', 1 + v.b, 8); S.buff(t, 'oath', 1, 8); }) }] },
    zhaoyun: { col: [0.70, 0.90, 1], pref: [0, 2, 1], s: [
      { n: ['Dragon Lunge', '龙胆'], k: 'a', cd: up(13, 9.5), v: { d: up(120, 210) }, shape: { k: 'dash', l: 4 }, min: 1.5, t: ['Bursts through the enemy line: {d} damage to all in his way', '挺枪突入敌阵，对沿途敌军造成 {d} 伤害'], do: (S, u, v, a) => S.dash(u, a, { d: v.d }) },
      { n: ['Silver Dragon', '银龙护体'], k: 'a', cd: up(14.5, 11.5), v: { h: up(500, 1300) }, shape: { k: 'self' }, when: (S, u) => u.hp < u.hp0 * 0.65 && S.crowd(u, 2.4) >= 1 || S.crowd(u, 2) >= 4, t: ['In danger a shield of silver light takes {h} damage for him, 6 s', '身陷险境时银光护体，抵挡 {h} 伤害，持续 6 秒'], do: (S, u, v) => S.buff(u, 'shd', v.h, 6) },
      { n: ['Alone Among Thousands', '单骑救主'], k: 'p', v: { b: up(0.03, 0.07) }, self: (S, u, v) => S.buff(u, 'def', 1 - v.b * min(6, S.crowd(u, 2.2)), 0.8), t: ['Every enemy near him makes him tougher: {b} less damage for each, up to six', '身边每有一队敌军，所受伤害减少 {b}，至多六队'] },
      { n: ['Seven Times In and Out', '七进七出'], k: 'u', cd: up(51, 43), v: { n: [5, 6, 7, 8, 9], d: up(140, 230) }, shape: { k: 'spot', r: 3.6, far: 5 }, wind: 0.35, same: 1, t: ['Rides {n} times through the enemy, {d} damage each time. Nothing can touch him meanwhile', '在敌阵中来回冲杀 {n} 次，每次造成 {d} 伤害，期间不受伤害'], do: (S, u, v, a) => S.dash(u, a, { d: v.d, n: v.n, x: a.x, z: a.z, r: 4.2, l: 4.6 }) }] },
    huangzhong: { col: [1, 0.80, 0.38], pref: [0, 2, 1], s: [
      { n: ['Rapid Shot', '连珠箭'], k: 'a', cd: up(12, 9), v: { n: [4, 5, 6, 7, 8], d: up(70, 108) }, shape: { k: 'one', r: 7.4, any: 1 }, t: ['{n} arrows one after the other, {d} damage each', '连发 {n} 箭，每箭 {d} 伤害'], do: (S, u, v, a) => { for (let i = 0; i < v.n; i++) S.after(i * 0.11, () => S.loose(u, 7.6, v.d, 0)); u.cast = 0.2 + v.n * 0.11; } },
      { n: ['A Hundred Paces', '百步穿杨'], k: 'a', cd: up(11.5, 9), v: { d: up(380, 810) }, shape: { k: 'one', r: 9, any: 1, big: 1 }, wind: 0.5, t: ['One heavy arrow at the best target far away, generals first: {d} damage', '远射一箭，优先敌将，造成 {d} 伤害'], do: (S, u, v, a) => S.loose(u, 9.5, v.d, 1, a.L[0]) },
      { n: ['Old but Strong', '老当益壮'], k: 'p', v: { b: up(0.06, 0.18) }, aura: { r: 6, who: 'own', key: 'dmg', val: v => 1 + v.b, me: 1 }, t: ['He and his archers near him shoot {b} harder', '自身与身边弓兵伤害提高 {b}'] },
      { n: ['Rain of Arrows', '箭如雨下'], k: 'u', cd: up(50, 44), v: { d: up(270, 560) }, shape: { k: 'spot', r: 2.7, far: 10, sky: 1 }, wind: 0.45, t: ['Arrows pour down on a place for 4 s, over any wall: {d} damage to all who stay', '箭雨倾泻一处 4 秒，可越过城墙，对滞留者造成 {d} 伤害'], do: (S, u, v, a) => S.zone(u, a, { r: 2.7, T: 4, d: v.d, n: 8, kind: 'rain', sky: 1 }) }] },
    machao: { col: [0.96, 0.96, 0.82], pref: [0, 2, 1], s: [
      { n: ['Iron Charge', '铁骑突击'], k: 'a', cd: up(12, 8.5), v: { d: up(110, 190) }, shape: { k: 'dash', l: 5 }, min: 1.5, t: ['Rides men down in a straight line: {d} damage, they reel', '纵马直冲，造成 {d} 伤害并使敌军踉跄'], do: (S, u, v, a) => S.dash(u, a, { d: v.d, daze: 0.8 }) },
      { n: ['Storm of Thrusts', '暴雨枪'], k: 'a', cd: up(10, 8), v: { d: up(50, 80) }, shape: { k: 'cone', r: 2.1, a: 0.85 }, min: 1, t: ['Three thrusts in the blink of an eye, {d} damage each', '瞬息三刺，每刺 {d} 伤害'], do: (S, u, v, a) => { for (let i = 0; i < 3; i++) S.after(i * 0.13, () => S.each(a.L, t => S.smite(u, t, v.d, 0.7))); u.cast = 0.5; } },
      { n: ['Splendid Riders', '锦马超'], k: 'p', v: { a: up(0.05, 0.13), b: up(0.04, 0.12) }, aura: { r: 6, who: 'own', key: 'spd', val: v => 1 + v.a, me: 1, key2: 'dmg', val2: v => 1 + v.b }, t: ['He and his men ride {a} faster and strike {b} harder', '自身与身边本部行进加快 {a}，伤害提高 {b}'] },
      { n: ['Horsemen of the West', '西凉铁骑'], k: 'u', cd: up(42, 35), v: { d: up(240, 500) }, shape: { k: 'line', l: 11, w: 1.7 }, wind: 0.5, t: ['A storm of ghostly riders gallops forward: {d} damage, men are flung aside', '西凉铁骑的英魂奔腾向前，造成 {d} 伤害并撞飞敌军'], do: (S, u, v, a) => S.wave(u, a, { sp: 9.5, d: v.d, kind: 'riders', fling: 1.7 }) }] },
    zhugeliang: { col: [0.50, 1, 0.90], pref: [0, 1, 2], s: [
      { n: ['Fire Attack', '火计'], k: 'a', cd: up(11, 8), v: { d: up(120, 210) }, shape: { k: 'spot', r: 1.4, far: 6.5 }, min: 2, t: ['Sets a place on fire for 3 s: {d} damage to all who stay in it', '引火焚烧一处 3 秒，对滞留者造成 {d} 伤害'], do: (S, u, v, a) => S.zone(u, a, { r: 1.4, T: 3, d: v.d, n: 6, kind: 'fire' }) },
      { n: ['Maze of Stones', '八阵图'], k: 'a', cd: up(13, 9.5), v: { s: up(3, 5), d: up(40, 80) }, shape: { k: 'spot', r: 1.9, far: 6.5 }, min: 3, t: ['Enemies lose their way: they can hardly walk for {s} s, {d} damage', '敌军误入迷阵，{s} 秒内寸步难行，并受 {d} 伤害'], do: (S, u, v, a) => { S.each(a.L, t => { S.smite(u, t, v.d, 0.2); S.buff(t, 'spd', 0.3, v.s); }); S.zone(u, a, { r: 1.9, T: v.s, d: 0, n: 1, kind: 'maze' }); } },
      { n: ['Foresight', '神机妙算'], k: 'p', v: { b: up(0.08, 0.24) }, haste: 7, t: ['Skills of all friendly generals near him are ready again {b} faster', '附近友军武将技能恢复加快 {b}'] },
      { n: ['Borrow the East Wind', '借东风'], k: 'u', cd: up(47, 40), v: { d: up(370, 750) }, shape: { k: 'spot', r: 3, far: 10, sky: 1 }, wind: 0.6, t: ['The wind turns and a storm of fire rages for 5 s: {d} damage to all who stay in it', '东风骤起，烈焰风暴肆虐 5 秒，对滞留者造成 {d} 伤害'], do: (S, u, v, a) => S.zone(u, a, { r: 3, T: 5, d: v.d, n: 10, kind: 'storm', sky: 1 }) }] },
    caocao: { col: [0.68, 0.66, 1], pref: [0, 1, 2], s: [
      { n: ['Strict Command', '军令如山'], k: 'a', cd: up(15, 10.5), v: { b: up(0.25, 0.45) }, shape: { k: 'pals', r: 5 }, busy: 3, t: ['Friends round him strike {b} faster for 5 s', '周围友军 5 秒内攻击加快 {b}'], do: (S, u, v, a) => S.each(a.L, t => S.buff(t, 'rate', 1 + v.b, 5)) },
      { n: ['Plums to Quench the Thirst', '望梅止渴'], k: 'a', cd: up(24, 17), v: { h: up(150, 300) }, shape: { k: 'pals', r: 5.5 }, hurt: 700, t: ['Friends round him recover {h} men and walk faster for 4 s', '周围友军各恢复 {h} 人，4 秒内行进加快'], do: (S, u, v, a) => S.each(a.L, t => { S.heal(u, t, v.h); S.buff(t, 'spd', 1.2, 4); }) },
      { n: ['Ambition', '奸雄'], k: 'p', v: { h: up(60, 180), b: up(0.05, 0.13) }, fall: (S, u, v) => S.heal(u, u, v.h), near: 5, aura: { r: 6, who: 'pals', key: 'dmg', val: v => 1 + v.b, me: 1 }, t: ['Friends near him strike {b} harder. Whenever an enemy falls near him he gains {h} life', '附近友军伤害提高 {b}；附近每有敌军倒下，自身恢复 {h} 体力'] },
      { n: ['In the Emperor\'s Name', '挟天子令诸侯'], k: 'u', cd: up(59, 51), v: { h: up(380, 780), b: up(0.20, 0.35) }, shape: { k: 'pals', r: 7 }, wind: 0.5, t: ['A shield against {h} damage for all friends round him, 8 s; enemies near him strike {b} weaker', '周围友军获得可抵挡 {h} 伤害的护盾 8 秒，附近敌军伤害降低 {b}'], do: (S, u, v, a) => { S.each(a.L, t => S.buff(t, 'shd', v.h, 8)); S.each(S.foes(u, u.x, u.z, 5.5), t => S.buff(t, 'dmg', 1 - v.b, 6)); } }] },
    xiahoudun: { col: [1, 0.42, 0.24], pref: [0, 2, 1], s: [
      { n: ['Fierce Charge', '猛虎突'], k: 'a', cd: up(13, 9.5), v: { d: up(120, 210) }, shape: { k: 'dash', l: 4.5 }, min: 1.5, t: ['Crashes through the enemy: {d} damage to all in his way', '猛冲敌阵，对沿途敌军造成 {d} 伤害'], do: (S, u, v, a) => S.dash(u, a, { d: v.d }) },
      { n: ['Come and Get Me', '刚烈'], k: 'a', cd: up(20, 15), v: { d: up(60, 120), s: up(2, 3), b: up(0.30, 0.50) }, shape: { k: 'ring', r: 2.7 }, min: 3, t: ['A furious blow round him: {d} damage. Enemies must attack him for {s} s, he takes {b} less damage', '怒击周围敌军，造成 {d} 伤害，并迫使其攻击自己 {s} 秒，所受伤害减少 {b}'], do: (S, u, v, a) => { S.each(a.L, t => { S.smite(u, t, v.d, 1); S.taunt(t, u, v.s); }); S.buff(u, 'def', 1 - v.b, v.s + 0.5); } },
      { n: ['Swallow the Eye', '拔矢啖睛'], k: 'p', v: { b: up(0.16, 0.36) }, self: (S, u, v) => S.buff(u, 'thorn', v.b, 0.8), t: ['Who strikes him suffers {b} of the damage himself', '近身攻击者反受 {b} 伤害'] },
      { n: ['One-Eyed Fury', '独眼狂怒'], k: 'u', cd: up(39, 33), v: { a: up(0.50, 0.85), b: up(0.40, 0.70), c: up(0.20, 0.36), e: up(0.25, 0.45) }, shape: { k: 'self', near: 4 }, wind: 0.45, t: ['For 8 s he strikes {a} faster and {b} harder, {c} of it becomes life, and every blow tears {e} into all beside', '8 秒内攻击加快 {a}，伤害提高 {b}，其中 {c} 化为体力，每击以 {e} 波及周围敌军'], do: (S, u, v) => { S.buff(u, 'splash', v.e, 8); S.buff(u, 'rate', 1 + v.a, 8); S.buff(u, 'dmg', 1 + v.b, 8); S.buff(u, 'leech', v.c, 8); S.buff(u, 'fury', 1, 8); } }] },
    dianwei: { col: [1, 0.66, 0.34], pref: [0, 2, 1], s: [
      { n: ['Whirlwind', '双戟旋风'], k: 'a', cd: up(15, 11), v: { d: up(150, 255) }, shape: { k: 'ring', r: 1.9 }, min: 2, t: ['Both halberds whirl: {d} damage to everybody round him', '双戟旋舞，对周围敌军造成 {d} 伤害'], do: (S, u, v, a) => S.each(a.L, t => S.smite(u, t, v.d, 1.8)) },
      { n: ['Flying Halberds', '飞戟'], k: 'a', cd: up(14, 10), v: { d: up(135, 260) }, shape: { k: 'one', r: 5, any: 1, most: 3 }, t: ['Throws small halberds at three enemies: {d} damage each', '向三队敌军掷出小戟，各造成 {d} 伤害'], do: (S, u, v, a) => S.each(a.L, (t, i) => S.after(0.12 * i + hypot(t.x - u.x, t.z - u.z) / 14, () => S.smite(u, t, v.d, 1))) },
      { n: ['Bodyguard', '古之恶来'], k: 'p', v: { b: up(0.07, 0.20) }, self: (S, u, v) => S.each(S.own(u, 4), t => S.buff(t, 'def', 1 - v.b * (t === u && u.hp < u.hp0 * 0.4 ? 2 : 1), 0.8)), t: ['He and his own men near him take {b} less damage, he himself twice that when badly wounded', '自身与身边本部所受伤害减少 {b}，自身重伤时翻倍'] },
      { n: ['Nobody Passes', '死守辕门'], k: 'u', cd: up(39, 33), v: { d: up(170, 330), s: up(6, 9), b: up(0.30, 0.50) }, shape: { k: 'self', near: 4 }, wind: 0.45, t: ['He stamps the ground: {d} damage, all round him reel. For {s} s he cannot fall; enemies must fight him and suffer {b} of their own blows', '踏地震敌，造成 {d} 伤害；{s} 秒内不会倒下，迫使周围敌军与其交战，并反弹 {b} 伤害'], do: (S, u, v) => { S.each(S.foes(u, u.x, u.z, 3.4), t => { S.smite(u, t, v.d, 1.6); S.daze(t, 0.8); }); S.buff(u, 'never', 1, v.s); S.buff(u, 'thorn', v.b, v.s); S.each(S.foes(u, u.x, u.z, 4.2), t => S.taunt(t, u, v.s)); } }] },
    zhangliao: { col: [0.44, 0.70, 1], pref: [0, 2, 1], s: [
      { n: ['Raid', '突袭'], k: 'a', cd: up(12.5, 9), v: { d: up(125, 220) }, shape: { k: 'dash', l: 4.8 }, min: 1.5, t: ['Dashes through the enemy: {d} damage, those he hits can hardly follow', '突入敌阵，造成 {d} 伤害并使其行动迟缓'], do: (S, u, v, a) => S.dash(u, a, { d: v.d, slow: 0.5 }) },
      { n: ['Swift as the Wind', '疾如风'], k: 'a', cd: up(9, 7), v: { a: up(0.25, 0.45), b: up(0.16, 0.30) }, shape: { k: 'pals', r: 5, own: 1 }, busy: 3, t: ['For 5 s his own men move {a} and strike {b} faster', '5 秒内本部行进加快 {a}，攻击加快 {b}'], do: (S, u, v, a) => S.each(a.L, t => { S.buff(t, 'spd', 1 + v.a, 5); S.buff(t, 'rate', 1 + v.b, 5); }) },
      { n: ['Dread', '威名远扬'], k: 'p', v: { b: up(0.10, 0.24) }, aura: { r: 3.6, who: 'foe', key: 'dmg', val: v => 1 - v.b }, t: ['Enemies close to him strike {b} weaker', '近处敌军伤害降低 {b}'] },
      { n: ['Terror of Xiaoyao Ford', '威震逍遥津'], k: 'u', cd: up(64, 56), v: { s: up(2.2, 3.6), d: up(140, 310) }, shape: { k: 'ring', r: 5 }, wind: 0.5, t: ['Soldiers round him flee in terror for {s} s: {d} damage. Generals strike weaker', '周围敌兵惊惧溃逃 {s} 秒，受 {d} 伤害；敌将伤害降低'], do: (S, u, v, a) => S.each(a.L, t => { S.smite(u, t, v.d, 1); S.fear(t, u, v.s); S.buff(t, 'dmg', 0.75, 6); }) }] },
    simayi: { col: [0.78, 0.52, 1], pref: [0, 1, 2], s: [
      { n: ['Bitter Frost', '寒霜计'], k: 'a', cd: up(13, 9.5), v: { d: up(100, 180) }, shape: { k: 'spot', r: 1.5, far: 6.2 }, min: 2, t: ['Frost bites a whole group: {d} damage, they walk half as fast for 3 s', '寒霜侵袭一片敌军，造成 {d} 伤害，3 秒内行进减半'], do: (S, u, v, a) => { S.each(a.L, t => { S.smite(u, t, v.d, 0.3); S.buff(t, 'spd', 0.5, 3); }); S.zone(u, a, { r: 1.5, T: 1.2, d: 0, n: 1, kind: 'frost' }); } },
      { n: ['Wolf\'s Glance', '狼顾'], k: 'a', cd: up(14, 10), v: { d: up(250, 540) }, shape: { k: 'one', r: 6, any: 1, big: 1 }, wind: 0.4, t: ['Drains one enemy, generals first: {d} damage, half of it heals him', '吸取一名敌军生机，优先敌将，造成 {d} 伤害，其半数化为自身体力'], do: (S, u, v, a) => S.each(a.L, t => { S.smite(u, t, v.d, 0.4); S.heal(u, u, v.d / 2); }) },
      { n: ['Patience', '隐忍'], k: 'p', v: { b: up(0.12, 0.32) }, haste: 0.1, t: ['His own skills are ready again {b} faster', '自身技能恢复加快 {b}'] },
      { n: ['Wrath of Heaven', '天雷'], k: 'u', cd: up(54, 46), v: { n: [7, 7, 8, 8, 9], d: up(168, 195) }, shape: { k: 'spot', r: 3.2, far: 10, sky: 1 }, wind: 0.5, t: ['{n} bolts of lightning strike among the enemy, {d} damage each, over any wall', '{n} 道天雷劈向敌阵，可越过城墙，每道 {d} 伤害'], do: (S, u, v, a) => { for (let i = 0; i < v.n; i++) S.after(0.15 + i * 0.24, () => S.bolt(u, a, v.d)); S.zone(u, a, { r: 3.2, T: 0.4 + v.n * 0.24, d: 0, n: 1, kind: 'thunder', sky: 1 }); } }] },
    lubu: { col: [1, 0.26, 0.36], pref: [0, 2, 1], s: [
      { n: ['Sky Piercer', '方天画戟'], k: 'a', cd: up(17, 12), v: { d: up(120, 210) }, shape: { k: 'cone', r: 2.4, a: 1.5 }, min: 2, t: ['The great halberd mows down all before him: {d} damage', '画戟横扫身前，造成 {d} 伤害'], do: (S, u, v, a) => S.each(a.L, t => S.smite(u, t, v.d, 2.8)) },
      { n: ['Red Hare', '赤兔'], k: 'a', cd: up(12, 8.5), v: { d: up(110, 190) }, shape: { k: 'dash', l: 5.4 }, min: 1.5, t: ['His horse leaps through the enemy: {d} damage to all in the way', '赤兔飞驰，对沿途敌军造成 {d} 伤害'], do: (S, u, v, a) => S.dash(u, a, { d: v.d }) },
      { n: ['Flying General', '飞将'], k: 'p', v: { b: up(0.08, 0.24) }, self: (S, u, v) => S.buff(u, 'leech', v.b, 0.8), t: ['{b} of the damage he deals comes back as life', '所造成伤害的 {b} 化为自身体力'] },
      { n: ['Demon of War', '鬼神无双'], k: 'u', cd: up(49, 41), v: { d: up(290, 590), b: up(0.20, 0.40) }, shape: { k: 'ring', r: 3.6 }, wind: 0.55, t: ['A blow that shakes the earth and hurls everybody up: {d} damage. Then he strikes {b} harder for 6 s', '一击撼地，将周围敌军掀飞，造成 {d} 伤害；其后 6 秒伤害提高 {b}'], do: (S, u, v, a) => { S.each(a.L, t => S.smite(u, t, v.d, 3, 2.6)); S.buff(u, 'dmg', 1 + v.b, 6); S.buff(u, 'fury', 1, 6); } }] }
  };

  // ================================================================ building blocks ==
  const M = {
    each(L, f) { let i = 0; for (const t of L) if (t.on) f(t, i++); },
    // ---- lasting effects: dmg, def (what he takes), spd, rate (speed of blows), leech, thorn, shd (a shield of so many men), never (cannot fall), and marks for the eye
    has(u, k) { const q = u.bf && u.bf[k]; return q && q[1] > this.t ? q[0] : 0; },
    mul(u, k) { const q = u.bf && u.bf[k]; return q && q[1] > this.t ? q[0] : 1; },
    // the stronger one counts; good and bad ones of the same kind are kept apart (dmg and dmg-)
    buff(u, k, v, T) { if (!u.on) return; const B = u.bf || (u.bf = {}), n = (k === 'dmg' || k === 'spd' || k === 'rate') && v < 1 ? k + '-' : k, q = B[n]; if (u.gen && n === 'spd-') T *= 0.6; if (q && q[1] > this.t) { const more = n === 'def' || n.endsWith('-') ? v < q[0] : v > q[0]; if (!more) { if (v === q[0]) q[1] = max(q[1], this.t + T); return; } } B[n] = [v, this.t + T, T, v, this.src]; },
    pow(u, k) { return u.bf ? this.mul(u, k) * this.mul(u, k + '-') : 1; },
    smite(u, t, d, kick, fl) { if (!t.on) return; this.hurt(u, t, d / HIT, 'smite', kick || 0); if (t.on && fl) { if (t.gen) { if (!t.mount) this.fell(t, u); else t.stun = max(t.stun, 0.6); } else this.fling(t, u, fl); } },
    daze(t, s) { if (!t.on || t.cl || t.ride) return; t.stun = max(t.stun || 0, t.gen ? s * 0.5 : s); t.at = 0; t.atk = 0; t.sw = 0; t.cmb = 0; if (t.down > 0) t.stun = min(t.stun, 0.4); },
    heal(u, t, h) { if (!t.on || t.hp >= t.hp0) return; this.score(this.src, 'h', min(t.hp0, t.hp + h) - t.hp); t.hp = min(t.hp0, t.hp + h); this.ev.push({ k: 'heal', x: t.x, z: t.z, t: t.i, u: u.i, h }); },
    taunt(t, u, s) { if (t.gen || t.duel || t.cl || t.ride || t.ord.t === 'crew' || !this.same(u, t)) return; t.bf = t.bf || {}; t.bf.taunt = [u.i, this.t + s]; t.tgt = u.i; },
    fear(t, u, s) { if (t.gen || t.cl || t.ride || t.lay || t.ord.t === 'crew') return; t.bf = t.bf || {}; t.bf.fear = [atan2(t.x - u.x, t.z - u.z) + (this.rnd() - 0.5) * 0.9, this.t + s * (0.8 + this.rnd() * 0.3)]; t.at = 0; t.atk = 0; t.sw = 0; t.tgt = -1; },
    // S.src = the cast that is at work now ({ u, i, id, done }): whatever it leaves behind (waves, zones, rides, arrows, fires, things that come later) remembers it, so that every blow knows where it came from
    after(s, f) { this.due.push([this.t + s, f, this.src]); },
    // what always works is a source as well: one for every skill of every general
    ever(G, i) { const id = G.sid || G.id, L = G.src || (G.src = {}), k = id + i; return L[k] || (L[k] = { u: G.lead, i, id, ever: 1, done: 0 }); },
    crowd(u, r) { let n = 0; this.around(u.x, u.z, r, q => { if (q.side !== u.side && hypot(q.x - u.x, q.z - u.z) < r) n++; }, u.lay); return n; },
    own(u, r) { return this.gens[u.g].list.map(i => this.units[i]).filter(q => q.on && hypot(q.x - u.x, q.z - u.z) < r); },
    pals(u, r, own) { return this.units.filter(q => q.on && q.side === u.side && (!own || q.g === u.g) && hypot(q.x - u.x, q.z - u.z) < r); },
    // enemies round a place. sky: it comes from above and reaches everybody; else only those he could walk or look to
    foes(u, x, z, r, sky) { return this.units.filter(t => t.on && t.side !== u.side && !(t.hy > 1) && hypot(t.x - x, t.z - z) < r + t.r * 0.5 && (sky || this.open(u, t))); },
    open(u, t) { return this.same(u, t) && !this.across(u, t) && !t.cl && !t.ride && this.clear(u.x, u.z, t.x, t.z, 0, u.lay); },
    worth(L) { let s = 0; for (const t of L) s += t.gen ? 2.5 : 1; return s; },

    // where would it work best? to = the place the player points at. Returns { x, z, yaw, L, s } or null
    target(u, s, to) {
      const q = s.shape, D = (x, z) => atan2(x - u.x, z - u.z), all = (r, sky) => this.units.filter(t => t.on && t.side !== u.side && hypot(t.x - u.x, t.z - u.z) < r && (sky || this.open(u, t)));
      if (q.k === 'self') { const n = q.near ? this.foes(u, u.x, u.z, q.near) : []; return { x: u.x, z: u.z, yaw: u.yaw, L: n, s: q.near ? this.worth(n) : 1 }; }
      if (q.k === 'ring') { const L = this.foes(u, u.x, u.z, q.r); return L.length ? { x: u.x, z: u.z, yaw: u.yaw, L, s: this.worth(L) } : null; }
      if (q.k === 'pals') { const L = this.pals(u, q.r, q.own); return { x: u.x, z: u.z, yaw: u.yaw, L, s: L.length }; }
      if (q.k === 'one') { let L = all(q.r, q.any && u.R.far && 0); if (u.R.far && q.any) L = this.units.filter(t => t.on && t.side !== u.side && hypot(t.x - u.x, t.z - u.z) < q.r && !this.across(u, t) && !t.duel); if (q.gen) L = L.filter(t => t.gen); if (!L.length) return null; const d = t => hypot(t.x - u.x, t.z - u.z) + (t.i === u.tgt ? -1 : 0) - (q.big && t.gen ? 20 : 0) + (u.duel && t.duel !== u.duel ? 5 : 0); L.sort((a, b) => d(a) - d(b)); L = L.slice(0, q.most || 1); return { x: L[0].x, z: L[0].z, yaw: D(L[0].x, L[0].z), L, s: this.worth(L) }; }
      if (q.k === 'spot') {
        const N = all(q.far + q.r, q.sky || !s.same && u.R.far && 0), at = (x, z) => { const l = hypot(x - u.x, z - u.z); if (l > q.far) { x = u.x + (x - u.x) / l * q.far; z = u.z + (z - u.z) / l * q.far; } const L = N.filter(t => hypot(t.x - x, t.z - z) < q.r); return { x, z, yaw: D(x, z), L, s: this.worth(L) }; };
        if (!N.length) return null; if (to) { const a = at(to.x, to.z); if (a.L.length) return a; let b = null; for (const t of N) if (hypot(t.x - to.x, t.z - to.z) < 3.5) { const c = at(t.x, t.z); if (!b || c.s > b.s) b = c; } if (b && b.L.length) return b; }
        let b = null; for (const t of N) { const c = at(t.x, t.z); if (c.L.length && (!b || c.s > b.s)) b = c; } if (b) { let x = 0, z = 0; for (const t of b.L) { x += t.x / b.L.length; z += t.z / b.L.length; } const c = at(x, z); if (c.s >= b.s) b = c; } return b;
      }
      // cone, line, dash: a direction
      const R = q.k === 'cone' ? q.r : q.l, N = all(R + 0.3), w = q.w || 0.62, by = a => { const sn = sin(a), cs = cos(a), L = N.filter(t => { const x = t.x - u.x, z = t.z - u.z, f = x * sn + z * cs, l = abs(x * cs - z * sn); return q.k === 'cone' ? hypot(x, z) < R + t.r && abs(wrap(atan2(x, z) - a)) < q.a : f > -0.1 && f < R + 0.2 && l < w + t.r; }); return { x: u.x + sn * R, z: u.z + cs * R, yaw: a, L, s: this.worth(L) }; };
      if (!N.length) return null; if (to && hypot(to.x - u.x, to.z - u.z) > 0.6) { const a = by(D(to.x, to.z)); if (a.L.length) return a; } let b = null; for (const t of N) { const c = by(D(t.x, t.z)); if (t.i === u.tgt) c.s += 0.3; if (q.k === 'dash') { const l = this.reach(u, c.yaw, R); if (l < 1.6) continue; c.l = l; } if (!b || c.s > b.s) b = c; } return b;
    },
    // how far one can run in a straight line
    reach(u, a, l) { const s = sin(a), c = cos(a); let k = 0.4; for (; k <= l; k += 0.2) if (!this.clear(u.x + s * (k - 0.4), u.z + c * (k - 0.4), u.x + s * k, u.z + c * k, u.mount ? 2 : 1, u.lay)) break; return k - 0.4; },

    // ---- things that take time
    wave(u, a, o) { const s = sin(a.yaw), c = cos(a.yaw), X = this.W.wallX; let l = o.l || 0; const q = this.sort2(u, 3).shape; l = q.l; for (let k = 0.3; k < q.l; k += 0.2) { const x0 = u.x + s * (k - 0.2), x = u.x + s * k, z = u.z + c * k; if ((x0 > X - 0.5) !== (x > X - 0.5) && !this.ways.some(w => w.open && abs(z - w.z) < w.r + 0.3)) { l = k; break; } } this.waves.push(Object.assign({ src: this.src, x: u.x, z: u.z, s, c, yaw: a.yaw, p: 0, l, w: q.w, u: u.i, hit: new Set(), t0: this.t }, o)); },
    zone(u, a, o) { this.zones.push(Object.assign({ src: this.src, x: a.x, z: a.z, u: u.i, t: 0, done: 0, t0: this.t }, o)); },
    dash(u, a, o) { const l = o.l || a.l || 4; if (u.duel) this.part(u.duel); u.dash = Object.assign({ src: this.src, yaw: a.yaw, left: min(l, max(1.2, this.reach(u, a.yaw, l))), hit: new Set(), n: 1 }, o); u.at = 0; u.atk = 0; u.chg = 0; u.pass = 0; u.out = null; u.cast = 0; u.tgt = -1; if (o.n) this.leg(u); },
    // the next ride of the seven: through the nearest crowd not hit just now
    leg(u) { const D = u.dash; let b = null, bs = -9; for (const t of this.units) { if (!t.on || t.side === u.side || hypot(t.x - D.x, t.z - D.z) > D.r || !this.open(u, t)) continue; const d = hypot(t.x - u.x, t.z - u.z); if (d < 0.5) continue; const a = atan2(t.x - u.x, t.z - u.z), l = this.reach(u, a, D.l), v = (D.hit.has(t.i) ? 0 : 1.5) + (t.gen ? 1 : 0) - abs(d - 1.6) * 0.3 - abs(wrap(a - u.yaw)) * 0.15 + this.rnd(); if (l > d * 0.8 && v > bs) { bs = v; b = [a, min(l, d + 1.5)]; } } if (!b) return false; D.yaw = b[0]; D.left = b[1]; D.hit.clear(); this.ev.push({ k: 'leg', x: u.x, z: u.z, u: u.i, yaw: b[0], l: b[1] }); return true; },
    run(u) {
      const D = u.dash, sp = 10.5, s = sin(D.yaw), c = cos(D.yaw), x0 = u.x, z0 = u.z; u.yaw = D.yaw; u.tw = 0; u.om = 0; u.vx = s * sp; u.vz = c * sp; u.v = sp; u.stun = 0; u.down = 0; u.kx = u.kz = 0; this.slide(u, s * sp * DT, c * sp * DT); const went = hypot(u.x - x0, u.z - z0); D.left -= went;
      this.around(u.x + s * 0.3, u.z + c * 0.3, 1.1, t => { if (t.side === u.side || D.hit.has(t.i)) return; const x = t.x - u.x, z = t.z - u.z; if (abs(x * c - z * s) > u.r + t.r + 0.28 || abs(x * s + z * c) > 0.75) return; D.hit.add(t.i); this.smite(u, t, D.d, 1.6, t.gen || D.slow || D.daze ? 0 : 0.8); if (D.daze) this.daze(t, D.daze); if (D.slow) this.buff(t, 'spd', D.slow, 3); }, u.lay);
      if (D.left <= 0.05 || went < sp * DT * 0.35) { if (--D.n > 0 && this.leg(u)) return; u.dash = null; const k = min(1, u.run / sp); u.vx *= k; u.vz *= k; u.v = u.run * 0.8; u.think = 0; u.cd = min(u.cd, 0.15); u.px0 = u.x; u.pz0 = u.z; u.hush = this.t + 0.5; if (u.ord.t === 'idle') u.pl = u.lay; }
    },
    bolt(u, a, d) { const L = this.foes(u, a.x, a.z, 3.2, 1); let x, z; if (L.length) { const t = L[floor(this.rnd() * L.length)]; x = t.x + (this.rnd() - 0.5) * 0.3; z = t.z + (this.rnd() - 0.5) * 0.3; } else { const w = this.rnd() * 7, r = Math.sqrt(this.rnd()) * 2.8; x = a.x + cos(w) * r; z = a.z + sin(w) * r; } let y = 0; for (const t of this.foes(u, x, z, 0.85, 1)) { this.smite(u, t, d, 1.2); this.daze(t, 0.5); y = max(y, t.wall); } this.ev.push({ k: 'bolt', x, z, y }); },
    // an arrow of the master
    loose(u, far, d, big, to) { if (!u.on) return; let t = to && to.on ? to : null; if (!t) { const L = this.units.filter(q => q.on && q.side !== u.side && !q.duel && hypot(q.x - u.x, q.z - u.z) < far && !this.across(u, q)); if (!L.length) return; L.sort((a, b) => hypot(a.x - u.x, a.z - u.z) - hypot(b.x - u.x, b.z - u.z)); t = L[floor(this.rnd() * min(L.length, 6))]; } const D = hypot(t.x - u.x, t.z - u.z), y = u.yaw; u.cy = u.yaw = atan2(t.x - u.x, t.z - u.z); const s = this.arc(u, t, D, 0); u.yaw = y; Object.assign(s, { t: 0, t0: this.t, hi: u.wall > 0.5 || t.wall > 0.5, sx: u.x > this.W.wallX, u: u.i, tgt: t.i, on: -1, dmg: d / 0.55, big, src: this.src }); this.shots.push(s); this.ev.push({ k: 'shot', s, u: u.i, x: u.x, z: u.z, big }); },
    sort2(u, i) { return RT.kit(this.gens[u.g]).s[i]; },

    // ================================================================ casting ==
    able(u) { return u.on && !u.cl && !u.ride && !(u.down > 0) && !(u.stun > 0) && !(u.hy > 0.02) && !u.dash && !(u.cast > 0) && u.ord.t !== 'crew' && u.ord.t !== 'board'; },
    cool(k, i) { return max(0, k.cd[i] - this.t); },
    cast(u, i, a) {
      const G = this.gens[u.g], k = G.sk, s = RT.kit(G).s[i], r = k.r[i], v = val(s, r), w = s.wind || 0.30; if (s.shape.k !== 'ring' && s.shape.k !== 'pals' && s.shape.k !== 'self') u.cy = a.yaw; else u.cy = u.yaw; u.cast = w + 0.24; u.at = 0; u.atk = 0; u.sw = 0; u.cmb = 0; u.chg = 0; u.pass = 0; u.out = null; k.len[i] = s.cd[r - 1]; k.cd[i] = this.t + s.cd[r - 1]; k.hush = this.t + w + (i === 3 ? 1.6 : 1.1); k.n[i]++;
      const e = { k: 'spell', x: u.x, z: u.z, u: u.i, id: RT.fx ? RT.fx(G, i) : G.sid || G.id, i, r, w, yaw: u.cy, tx: a.x, tz: a.z, L: a.L.map(t => t.i), side: u.side }; this.ev.push(e); const was = this.src; this.src = { u: u.i, i, id: G.sid || G.id, t: this.t, done: 0 };
      this.after(w, () => { if (!u.on) return; const b = Object.assign({}, a); if (s.shape.k === 'ring' || s.shape.k === 'cone' || s.shape.k === 'pals' || s.shape.k === 'line' && !s.wind) { const n = this.target(u, s, a); if (n) { b.L = n.L; b.x = n.x; b.z = n.z; } } else if (s.shape.k === 'spot' && s.shape.r < 3) b.L = this.foes(u, b.x, b.z, s.shape.r, s.shape.sky); this.ev.push({ k: 'strike', x: u.x, z: u.z, u: u.i, id: RT.fx ? RT.fx(G, i) : G.sid || G.id, i, r, yaw: u.cy, tx: b.x, tz: b.z, L: b.L.map(t => t.i), side: u.side }); s.do(this, u, v, b); }); this.src = was;
    },
    // is it worth it now? (the skills that work by themselves)
    useful(u, s, a) {
      if (s.when) return s.when(this, u); if (!a) return false; if (s.hurt) { let h = 0; for (const t of a.L) h += t.hp0 - t.hp; return h > s.hurt && a.L.some(t => t.tgt >= 0 || t.hp < t.hp0 * 0.6); } if (s.busy) { let n = 0; for (const t of a.L) if (t.tgt >= 0 && !t.R.far && hypot(this.units[t.tgt].x - t.x, this.units[t.tgt].z - t.z) < 2.2 || t.at > 0) n++; return n >= s.busy; }
      if (u.duel && s.shape.k === 'dash') return false; return a.s >= (s.min || 1) || u.duel && a.L.some(t => t.duel === u.duel);
    },
    armed(G) { const u = this.units[G.lead], k = G.sk; return !!(k && k.r[3] && u.on && this.t >= k.cd[3]); },
    // the ultimate of everybody among these: { go: [generals], no: [[general, why]] }
    ult(ids, o) {
      const go = [], no = []; for (const g of new Set(ids.map(i => this.units[i].g))) { const G = this.gens[g], u = this.units[G.lead], k = G.sk; if (!k) continue; const s = RT.kit(G).s[3], why = !u.on ? 'dead' : !k.r[3] ? 'rank' : this.t < k.cd[3] ? 'cd' : u.cl || u.ride || u.ord.t === 'crew' ? 'busy' : 0; if (why) { no.push([G, why]); continue; } const a = this.target(u, s, o && o.x !== undefined ? o : null); if (!a || !this.good(u, s, a)) { no.push([G, 'none']); continue; } G.want = { x: o && o.x, z: o && o.z, T: this.t + 1.5 }; go.push(G); } return { go, no };
    },
    // the ultimate is not thrown away: somebody must be there for it to work on
    good(u, s, a) { if (s.shape.k === 'pals') { let n = 0; for (const t of a.L) if (t.hp < t.hp0 * 0.85 || t.tgt >= 0) n++; return n >= 2; } return a.s > 0; },
    casts() {
      if (this.over) return; for (const G of this.gens) {
        const k = G.sk; if (!k) continue; const u = this.units[G.lead]; if (!u.on) { G.want = null; continue; }
        if (G.want) { if (this.t > G.want.T) G.want = null; else if (this.able(u)) { const o = G.want; G.want = null; const a = this.target(u, RT.kit(G).s[3], o.x !== undefined ? o : null); if (a && k.r[3] && this.t >= k.cd[3]) { this.cast(u, 3, a); continue; } } }
        if ((this.n + G.i) % 6 || !this.able(u) || this.t < (k.hush || 0) || (u.ord.t === 'move' ? !this.crowd(u, 1.9) : u.tgt < 0 && !u.duel && !this.crowd(u, 2.2) && !u.R.far)) continue; const mv = u.ord.t === 'move';
        if (this.auto[u.side] && k.r[3] && this.t >= k.cd[3]) { if (!k.eye) k.eye = this.t + 0.6 + this.rnd() * 1.6; if (this.t > k.eye) { const s = RT.kit(G).s[3], a = this.target(u, s), n = s.shape.k === 'pals' ? this.fray(a.L) : a ? a.s : 0; if (a && (n >= 5.5 + max(0, 3.5 - (this.t - k.cd[3]) * 0.3) || n >= 3 && u.hp < u.hp0 * 0.45 || u.duel && n >= 2.5 && u.hp < u.hp0 * 0.6)) { this.cast(u, 3, a); k.eye = 0; continue; } k.eye = this.t + 0.5; } }
        for (let i = 0; i < 3; i++) { const s = RT.kit(G).s[i]; if (s.k !== 'a' || !k.r[i] || this.t < k.cd[i] || mv && s.shape.k === 'dash') continue; const a = this.target(u, s); if (this.useful(u, s, a)) { this.cast(u, i, a || { x: u.x, z: u.z, yaw: u.yaw, L: [], s: 0 }); break; } }
      }
    },
    fray(L) { let n = 0; for (const t of L) if (t.tgt >= 0 && hypot(this.units[t.tgt].x - t.x, this.units[t.tgt].z - t.z) < 2.4) n++; return n; },
    // what always works
    always() {
      for (const G of this.gens) { const k = G.sk, u = this.units[G.lead]; if (!k || !u.on) continue; RT.kit(G).s.forEach((s, i) => { if (s.k !== 'p' || !k.r[i]) return; this.src = this.ever(G, i); const v = val(s, k.r[i]); if (s.self) s.self(this, u, v); const A = s.aura; if (A) { const L = A.who === 'foe' ? this.foes(u, u.x, u.z, A.r) : A.who === 'pals' ? this.pals(u, A.r) : this.own(u, A.r); for (const t of L) { if (t === u && !A.me) continue; this.buff(t, A.key, A.val(v), 0.8); if (A.key2) this.buff(t, A.key2, A.val2(v), 0.8); if (A.heal && t.hp < t.hp0) { const h = min(t.hp0 - t.hp, A.heal(v) * 0.5); t.hp += h; this.score(this.src, 'h', h); } } }
        if (s.haste) for (const H of this.gens) { const w = this.units[H.lead]; if (!H.sk || H.side !== G.side || !w.on || hypot(w.x - u.x, w.z - u.z) > s.haste) continue; for (let j = 0; j < 4; j++) if (H.sk.cd[j] > this.t) H.sk.cd[j] -= v.b * 0.5; } }); }
      this.src = null;
    },
    spells() {
      if (this.due.length) { const L = this.due.filter(q => q[0] <= this.t); if (L.length) { this.due = this.due.filter(q => q[0] > this.t); for (const q of L) { this.src = q[2]; q[1](); } this.src = null; } }
      for (const w of this.waves) { this.src = w.src; const u = this.units[w.u]; w.p += w.sp * DT; for (const t of this.units) { if (!t.on || t.side === u.side || w.hit.has(t.i) || t.cl || t.ride || t.lay !== 0) continue; const x = t.x - w.x, z = t.z - w.z, f = x * w.s + z * w.c, l = abs(x * w.c - z * w.s); if (f < w.p - 0.9 || f > w.p + 0.15 || f > w.l + 0.3 || l > w.w + t.r) continue; if (this.across({ x: w.x, z: w.z, wall: 0 }, t)) { w.hit.add(t.i); continue; } w.hit.add(t.i); const from = { x: t.x - w.s, z: t.z - w.c }; this.smite(Object.assign(Object.create(u), from), t, w.d, 0, w.fling && !t.mount ? w.fling : 0); if (!t.on) continue; if (w.push && !t.duel) { const k = w.push * (t.mount ? 0.45 : t.gen ? 0.5 : 1); t.kx = w.s * k; t.kz = w.c * k; if (!t.gen && !t.mount) { this.fell(t, null); t.kx = w.s * k; t.kz = w.c * k; } } if (w.slow) this.buff(t, 'spd', w.slow, 4); } }
      if (this.waves.length && this.waves[0].p > this.waves[0].l + 0.6) this.waves.shift();
      for (const q of this.zones) { this.src = q.src; q.t += DT; if (!q.d) continue; const n = floor(q.t / q.T * q.n); if (n > q.done && q.done < q.n) { q.done++; const u = this.units[q.u]; for (const t of this.foes(u, q.x, q.z, q.r, 1)) if (q.sky || t.wall < 0.8 && !t.cl) { this.smite(Object.assign(Object.create(u), { x: t.x + 0.01, z: t.z + 1 }), t, q.d / q.n, 0); } } }
      this.src = null; if (this.zones.length && this.n % 10 === 0) this.zones = this.zones.filter(q => q.t < q.T);
    },
    // ---- nobody learns in the middle of a fight: what he does is counted, RT.spoils pays for it when the battle is over
    feat(G, k) { const m = G.merit || (G.merit = { gens: 0, duels: 0 }); m[k]++; },
    grow(G) { const k = G.sk, u = this.units[G.lead], b = LV.body(k.lv), h = GEN0.hp * b, d = u.R.dmg * GEN0.dmg * b; u.hp = min(h, u.hp + max(0, h - u.hp0)); u.hp0 = h; u.dmg = d; },
  };
  for (const k in M) { if (k in P) throw new Error('skills.js: the battle has a ' + k + ' already'); P[k] = M[k]; }
  const GEN0 = { hp: 5200, dmg: 2.3 };

  // ================================================================ where the battle listens ==
  const add = P.addGeneral; P.addGeneral = function (o) {
    if (!this.due) { this.due = []; this.waves = []; this.zones = []; this.auto = [1, 1]; } const G = add.call(this, o); if (!K[o.id]) return G; const b = o.side === RT.me && RT.book && RT.book[o.id]; let lv = RT.level || LV.start; if (this.t > 1) { const L = this.gens.filter(q => q.side === o.side && q.sk && q !== G); if (L.length) lv = max(lv, Math.round(L.reduce((a, q) => a + q.sk.lv, 0) / L.length)); }
    const k = G.sk = { xp: LV.xp(lv), lv, r: [0, 0, 0, 0], cd: [0, 0, 0, 0], len: [1, 1, 1, 1], n: [0, 0, 0, 0], auto: 1 }; if (b) { k.xp = b.xp; k.lv = LV.of(b.xp); k.r = b.r.slice(); } else LV.spend(k, o.id); this.grow(G); const u = this.units[G.lead]; u.hp = u.hp0; k.on = 1; return G;
  };
  const siege = P.siegeStep; P.siegeStep = function () { siege.call(this); if (!this.due) return; this.spells(); this.casts(); if (this.n % 15 === 7) this.always(); };
  const act = P.act; P.act = function (u) {
    const B = u.bf; if (u.dash) { if (u.think > 0) u.think -= DT; this.run(u); return; }
    if (u.cast > 0) { u.cast -= DT; u.down = 0; u.stun = 0; if (u.cd > 0) u.cd -= DT; if (u.vh || u.hy > 0) this.air(u); if (u.mount && u.v > 0.6 && u.cast > 0.3) this.move(u, sin(u.yaw), cos(u.yaw), u.v * 0.8, undefined); else this.move(u, 0, 0, 0, u.mount && abs(wrap(u.cy - u.yaw)) < 1.2 ? u.yaw : u.cy); if (u.mount) this.twist(u, u.cy); return; }
    if (B) { if (B.fear && B.fear[1] > this.t && !(u.down > 0) && !u.cl && !u.ride && !(u.hy > 0)) { u.at = 0; u.atk = 0; u.sw = 0; u.tgt = -1; const a = B.fear[0], s = sin(a), c = cos(a); if (this.n % 8 === u.i % 8 && !this.clear(u.x, u.z, u.x + s, u.z + c, 1, u.lay)) B.fear[0] += this.rnd() < 0.5 ? 1.1 : -1.1; this.move(u, s, c, u.run, undefined); return; } const r = this.pow(u, 'rate'); if (r > 1 && u.cd > 0) u.cd -= DT * (r - 1); }
    act.call(this, u);
  };
  const think = P.think1; P.think1 = function (u) { const q = u.bf && u.bf.taunt; if (q && q[1] > this.t && !u.duel && !u.ride && !u.cl) { const t = this.units[q[0]]; if (t.on && this.same(u, t) && !this.across(u, t)) { u.tgt = q[0]; return; } } think.call(this, u); };
  const move = P.move; P.move = function (u, x, z, sp, face) { move.call(this, u, x, z, sp > 0 && u.bf ? sp * this.pow(u, 'spd') : sp, face); };
  const start = P.start; P.start = function (u, t, fin) { start.call(this, u, t, fin); if (u.bf) u.fast *= this.pow(u, 'rate'); };
  const hurt = P.hurt; P.hurt = function (u, t, dmg, k, kick, block) {
    if (!t.on) return; if (t.dash && t.dash.n > 0 && t.dash.x !== undefined) return; const A = u.i >= 0 ? this.units[u.i] : null; if (A && A.bf) dmg *= this.pow(A, 'dmg'); const B = t.bf; if (B) dmg *= this.mul(t, 'def'); if (t.cast > 0) kick *= 0.3; const h0 = t.hp, never = B && this.has(t, 'never'), sh = B ? this.has(t, 'shd') : 0, bon = never ? 1e7 : sh; if (bon) t.hp += bon; hurt.call(this, u, t, dmg, k, kick, block); if (!t.on) return; const lost = h0 + bon - t.hp;
    if (never) { t.hp = max(1, h0 - lost); t.kept = max(0, lost - (h0 - t.hp)); } else if (sh) { if (lost < sh) { B.shd[0] = sh - lost; t.hp = h0; } else { B.shd[1] = 0; } }
    if (A && A !== t && A.on && lost > 0) { const l = A.bf && this.has(A, 'leech'); if (l && A.hp < A.hp0) { const h = min(A.hp0 - A.hp, lost * l); A.hp += h; this.score(A.bf.leech[4], 'h', h); } const th = B && k !== 'arrow' && k !== 'smite' && k !== 'fire' && this.has(t, 'thorn'); if (th && hypot(A.x - t.x, A.z - t.z) < 2.2) { const p = min(A.hp, lost * th), c = B.thorn[4]; A.hp -= lost * th; this.score(c, 'd', p, A); if (A.hp <= 0) { this.score(c, A.gen ? 'kg' : 'k', 1); this.die(A, t, 'cut', 0.5); } } }
  };
  const die = P.die; P.die = function (t, by, k, kick) {
    if (!t.on) return; const D = t.duel; t.dash = null; t.cast = 0; die.call(this, t, by, k, kick); if (!this.due) return; const s = 1 - t.side, B = by && by.i >= 0 ? this.units[by.i] : null; if (t.gen && B && B.side === s) { const A = this.gens[B.g]; this.feat(A, 'gens'); if (D && B.gen && (D.a === B.i || D.b === B.i)) this.feat(A, 'duels'); } for (const G of this.gens) if (G.side === s && G.sk) { const u = this.units[G.lead]; if (u.on) RT.kit(G).s.forEach((q, i) => { if (q.fall && G.sk.r[i] && hypot(u.x - t.x, u.z - t.z) < q.near) { const was = this.src; this.src = this.ever(G, i); q.fall(this, u, val(q, G.sk.r[i])); this.src = was; } }); }
  };
  const order = P.order; P.order = function (ids, o) { if (o.t === 'ult') return this.ult(ids, o); return order.call(this, ids, o); };
})();
