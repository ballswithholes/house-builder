'use strict';
/* ==========================================================================
   Levels, points and callings: what the battle and the rest of the game must agree on. No page, no soldiers, only numbers and names.
     RT.LV            levels 1 to 20, experience, which rank opens when, the advice where to put a point
     RT.skVal(s, r)   the numbers of a skill at a rank
     RT.calling(o)    { zh, war, intel, sex, old, troop, bow: the weapon he was born for if the troops are others now } -> the body, the colours and the four skills of an officer who has no page of his own: { body, hue, tone, m: [whose skill 1..4], ult, evo }.
                      The same name always gets the same.
   The battle loads this file as it is; the game has it inside js/rt-skills.js (tools/battle-page.js puts it there together with the table of the skills).
   ========================================================================== */
(function () {
  const RT = (typeof window !== 'undefined' ? window : globalThis).RT, { max, floor, round, imul } = Math, cl = (v, a, b) => (v < a ? a : v > b ? b : v);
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
  RT.skVal = (s, r) => { const o = {}; for (const k in s.v) o[k] = s.v[k][max(0, r - 1)]; return o; };

  // ================================================================ a body and four skills for everybody ==
  const hash = (s, n) => { let h = 2166136261 ^ n; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = imul(h, 16777619); } h ^= h >>> 13; h = imul(h, 0x5bd1e995); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
  const FIGHT = ['guanyu', 'zhangfei', 'zhaoyun', 'machao', 'huangdao', 'xiahoudun', 'zhangliao', 'dianwei', 'lubu'], THINK = ['zhugeliang', 'simayi', 'caocao', 'liubei'], LEAD = ['liubei', 'caocao', 'guanyu', 'dianwei', 'machao', 'xiahoudun'];
  const BODY = { fight: ['zhangliao', 'xiahoudun', 'machao', 'zhaoyun', 'dianwei', 'zhangfei', 'lubu'], think: ['simayi', 'liubei', 'caocao', 'zhugeliang'], both: ['caocao', 'liubei', 'zhangliao', 'xiahoudun'], old: ['huangzhong'], she: ['zhaoyun', 'machao'] };
  // what an ultimate is called in the hands of somebody who has no story of his own yet: [as it is, evolved]
  const ULT = { guanyu: [['Great Flood', '决堤'], ['Flood without Shore', '洪水连天']], zhangfei: [['War Cry', '震天吼'], ['The Earth Shakes', '地动山摇']], zhaoyun: [['Break Through', '破阵'], ['Alone against All', '单骑破万军']], machao: [['Riders, Forward', '铁骑突进'], ['Thunder of Hooves', '万蹄奔雷']], huangzhong: [['Rain of Arrows', '箭雨'], ['Burning Sky', '火箭蔽空']], huangdao: [['Leaping Blade', '跃斩'], ['The Tiger Leaps', '猛虎下山']],
    xiahoudun: [['Battle Fury', '狂战'], ['Red with Fury', '血战']], zhangliao: [['Night Raid', '夜袭'], ['Terror', '闻风丧胆']], dianwei: [['Nobody Passes Here', '死守'], ['Will not Fall', '不死之身']], lubu: [['Whirl of Blades', '横扫千军'], ['Matchless', '无敌']], zhugeliang: [['Fire on the Wind', '火计'], ['Sea of Fire', '火海连天']], simayi: [['Thunderbolts', '落雷'], ['Storm of Heaven', '天雷滚滚']], caocao: [['Lord\'s Command', '军令如山'], ['All as One', '万众一心']], liubei: [['Stand Together', '同心'], ['Brothers in Arms', '生死相托']] };
  RT.calling = o => {
    const h = n => hash(o.zh, n), of = (L, n) => L[floor(h(n) * L.length)], w = o.war, i = o.intel, wise = i > w + 8, both = !wise && i >= 72 && w >= 66;
    const body = of(o.sex === 'f' ? BODY.she : o.old ? BODY.old : wise ? BODY.think : both ? BODY.both : BODY.fight, 1), hue = round((0.04 + 0.92 * h(2)) * 100) / 100, tone = floor(h(3) * 4), A = wise ? THINK : (o.bow || o.troop) === 'bow' ? FIGHT.concat('huangzhong', 'huangzhong', 'huangzhong') : FIGHT;
    // the first skill from his calling, the second from his other side if he has one, the third is what he is for his men, the last the big one
    const m = [of(A, 4), of(wise ? (w >= 62 ? FIGHT : THINK) : i >= 68 ? THINK.concat(FIGHT) : FIGHT, 5), of(wise ? THINK.concat('guanyu') : LEAD, 6), of(A, 7)]; for (let n = 8; m[1] === m[0] && n < 14; n++) m[1] = of(wise ? THINK : FIGHT, n); for (let n = 14; m[3] === m[0] && n < 20; n++) m[3] = of(A, n);
    return { body, hue, tone, m, ult: ULT[m[3]][0], evo: ULT[m[3]][1] };
  };
})();
