'use strict';
/* ==========================================================================
   What the numbers on gear mean. One table for the battle (gear.js), the game (as SG.RTK.SHEET, js/rt-skills.js) and the texts on every item. Definitions and limits: design-v4/items/STATS.md
     RT.SHEET.S[key] = { n: [en, zh], u: unit, cap: most all gear together may give, w: worth of one point (strength points, STATS.md; measured by check/gear.js), t: [en, zh] what it does }
     RT.SHEET.BASE     crit chance and crit damage of everybody, in per cent
     RT.SHEET.build(slot, tier 0-4, rank 1-3, [main, second ...])  the stats of one piece, exactly as strong as tier and rank say; power(st) = its strength
     RT.SHEET.worth(st) how much stronger a general is with these sums (1 = bare)
   No pictures and no rules here
   ========================================================================== */
(function () {
  const RT = (typeof window !== 'undefined' ? window : globalThis).RT = (typeof window !== 'undefined' ? window : globalThis).RT || {}, { min, max, exp } = Math;
  const S = {
    war: { n: ['War', '武力'], u: '+', cap: 30, w: 2.5, t: ['Own blows hit harder, and a little more health', '自身攻击更重，也更耐打一些'] },
    intel: { n: ['Intellect', '智力'], u: '+', cap: 30, w: 2.6, t: ['Skills and healing are stronger', '技能与治疗更强'] },
    atk: { n: ['Attack', '攻击'], u: '%', cap: 60, w: 3.0, t: ['More damage with blows and skills; the troops get half', '攻击与技能伤害提高，部下得一半'] },
    crit: { n: ['Critical chance', '会心率'], u: '%', cap: 35, w: 1.8, t: ['How often a blow, a skill or a healing is a critical one', '攻击、技能与治疗会心的几率'] },
    critDmg: { n: ['Critical damage', '会心伤害'], u: '%', cap: 100, w: 0.4, t: ['How much more a critical hit does', '会心时伤害更高'] },
    haste: { n: ['Attack speed', '攻速'], u: '%', cap: 60, w: 0.8, t: ['Strikes more often; the troops get half', '出手更快，部下得一半'] },
    tac: { n: ['Skill power', '技能强度'], u: '%', cap: 60, w: 1.7, t: ['Skills and ultimate: more damage and healing, effects last longer', '技能与必杀的伤害、治疗提高，效果更久'] },
    cool: { n: ['Cooldown', '冷却'], u: '%', less: 1, cap: 35, w: 2.0, t: ['Skills and ultimate are ready sooner', '技能与必杀更快就绪'] },
    pierce: { n: ['Piercing', '破甲'], u: '%', cap: 60, w: 1.7, t: ['More damage to generals and men with shields, less so to others', '对武将与持盾者伤害提高，对其他人稍减'] },
    charge: { n: ['Charge', '冲锋'], u: '%', cap: 100, w: 0.6, t: ['The first blow of a fight and every rush hit harder', '交战首击与冲锋更重'] },
    hp: { n: ['Health', '生命'], u: '%', cap: 90, w: 2.4, t: ['More health', '生命提高'] },
    def: { n: ['Defense', '防御'], u: '%', cap: 70, w: 3.0, t: ['Less damage from blows, arrows and skills; the troops get half', '受到的伤害降低，部下得一半'] },
    block: { n: ['Block', '招架'], u: '%', cap: 40, w: 1.5, t: ['Chance to catch a blow or an arrow', '挡下一击或一箭的几率'] },
    regen: { n: ['Recovery', '恢复'], u: '%', cap: 60, w: 1.3, t: ['Heals during the fight, twice as fast out of it; every healing received is stronger', '战斗中自行恢复，脱战加倍，受到的治疗提高'] },
    move: { n: ['Movement', '行速'], u: '%', cap: 40, w: 0.8, t: ['Moves faster; the troops get half', '行进更快，部下得一半'] },
    morale: { n: ['Morale', '士气'], u: '%', cap: 50, w: 2.1, t: ['The troops hit harder and stand longer', '部下攻击更重，更能坚持'] },
  };
  const K = Object.keys(S), UNIT = 0.0035;
  // what counts outside the battle
  const PEACE = {
    escape: { n: ['Escape', '脱身'], u: '%', cap: 100, w: 0.6, t: ['Harder to capture after a defeat', '战败后更难被俘'] },
    pol: { n: ['Politics', '政治'], u: '+', cap: 30, w: 3, t: ['Better at city work and as an envoy', '治理与出使更得力'] },
    renown: { n: ['Renown', '名望'], u: '+', cap: 30, w: 2, t: ['The good name of the realm, when a ruler wears it', '君主佩戴时，本国名望更高'] },
    talk: { n: ['Persuasion', '说服'], u: '%', cap: 40, w: 1.5, t: ['Alliances, winning officers over and finding them', '结盟、登用、访贤更易成功'] },
    works: { n: ['Works', '兴业'], u: '%', cap: 60, w: 1.2, t: ['Fields, workshops and the town grow faster', '农田、工坊与市镇增长更快'] },
    trade: { n: ['Trade', '交易'], u: '%', cap: 25, w: 1.5, t: ['Better prices in trade and in shops', '交易与购物价格更优'] },
    teach: { n: ['Teaching', '教习'], u: '%', cap: 60, w: 1.2, t: ['Learns faster and drills the troops better', '历练更快，练兵更精'] },
    loyal: { n: ['Loyalty', '人心'], u: '+', cap: 12, w: 6, t: ['Officers in the same city stay loyal', '同城武将更忠诚'] },
  };
  const ALL = Object.assign({}, S, PEACE);

  // ================================================================ how strong gear may be (STATS.md) ==
  const TIER = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
  const MIGHT = [[10, 11, 12], [18, 20, 22], [36, 40, 44], [62, 68, 75], [95, 105, 120]];                // strength by tier and rank; an average legendary weapon is 100 or so
  const SHARE = [[0.6, 0.4], [0.5, 0.3, 0.2], [0.5, 0.3, 0.2], [0.45, 0.25, 0.18, 0.12], [0.42, 0.22, 0.16, 0.12, 0.08]];   // the main stat first
  const SLOT = { weapon: 1, armour: 0.8, treasure: 0.7, offhand: 0.5, helmet: 0.5, mount: 0.5 };
  const might = (slot, tier, rank) => MIGHT[tier][rank - 1] * SLOT[slot];
  // the stats of one piece: main and further stats in order of weight. Attributes are whole numbers (one that would not come to 1 is passed over); what rounding leaves over goes to the second stat, so the strength is what tier and rank say and the main stat never leaves its band
  const build = (slot, tier, rank, list) => {
    const all = might(slot, tier, rank), sh = SHARE[tier], L = [], rnd = v => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v)), o = {}; let left = all;
    for (const k of list) { const q = ALL[k]; if (q && L.length < sh.length && !L.includes(k) && (!L.length || q.u !== '+' || all * sh[L.length] / q.w >= 0.75)) L.push(k); }
    L.forEach((k, i) => { const q = ALL[k], v = all * sh[i] / q.w; o[k] = q.u === '+' ? max(1, tier ? Math.round(v) : Math.floor(v)) : rnd(v); left -= o[k] * q.w; });
    const r = L.find((k, i) => i && ALL[k].u !== '+'); if (r) o[r] = max(0.1, rnd(o[r] + left / ALL[r].w)); return o;
  };
  const power = st => { let v = 0; for (const k in st) if (ALL[k] && typeof st[k] === 'number') v += st[k] * ALL[k].w; return v; };
  const clean = st => { const o = {}; let any = 0; if (st) for (const k of K) { const v = +st[k]; if (v > 0) { o[k] = min(S[k].cap, v); any = 1; } } return any ? o : null; };
  // what one point of the attributes does, in per cent (gear.js reads it too): own blows, health · skills and healing
  const PER = { war: 1.5, warHp: 0.3, intel: 1.25, men: 0.5 };
  // ================================================================ the health a general is born with, 0 - 100 (STATS.md) ==
  // from his war and his own nature (the same name always gets the same); the people of the stories as the stories tell them. No save carries it
  const BORN = '典韦99 周泰98 许褚97 吕布96 兀突骨98 张飞95 关羽94 赵云93 夏侯惇93 孙策90 马超91 庞德92 甘宁88 太史慈89 张辽89 黄忠84 魏延86 徐晃87 曹仁90 孟获93 祝融85 颜良90 文丑90 华雄89 董卓88 文鸯91 姜维82 孙坚90 夏侯渊85 张郃84 徐盛84 程普82 黄盖90 韩当82 凌统80 潘璋80 廖化86 周仓90 关平84 张苞86 关兴84 邓艾74 郝昭88 王双92 曹彰91 沙摩柯89 鄂焕88 纪灵82 高顺87 臧霸84 刘备80 曹操78 孙权74 袁绍62 袁术50 刘表48 刘璋42 刘禅44 献帝38 诸葛亮40 郭嘉22 周瑜58 荀彧42 荀攸44 庞统46 法正36 司马懿68 贾诩56 程昱60 鲁肃52 吕蒙62 陆逊64 徐庶66 陈宫52 田丰44 沮授48 张昭46 华佗70 左慈76 于吉64 貂蝉46 孙尚香72 甄姬40 蔡文姬36 黄月英50 马腾86 张角52 张宝56 张梁64 公孙瓒82'.split(' ').reduce((o, t) => { const m = /^(\D+)(\d+)$/.exec(t); o[m[1]] = +m[2]; return o; }, {});
  const seed = t => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822507); return ((h ^ h >>> 13) >>> 0) / 4294967296; };
  const vital = o => BORN[o.zh] || Math.round(max(12, min(96, 24 + 0.6 * (o.war || 0) + (seed((o.zh || '') + '#body') - 0.5) * 24)));
  const HP = 5200, frame = v => 0.60 + 0.52 * v / 100, health = (o, body) => Math.round(HP * frame(vital(o)) * (body || 1) / 10) * 10;   // of a general without gear; body = LV.body(level)

  // the battle sheet of a general for the player: st = sums of his gear, o = { hp: health without gear }. Rows: [key, value now, what the gear adds]
  const NAMES = { hp: ['Health', '生命'], ward: ['Damage taken', '承受伤害'], block: ['Block', '招架'], regen: ['Recovery', '恢复'], blow: ['Own blows', '自身攻击'], haste: ['Attack speed', '攻速'], crit: ['Critical hits', '会心'], critDmg: ['Critical damage', '会心伤害'], skill: ['Skills and healing', '技能与治疗'], cool: ['Skill waiting time', '技能等待'], pierce: ['Against generals', '对武将伤害'], charge: ['First blow, rush', '首击与冲锋'], move: ['Movement', '行速'], men: ['Troops\' blows', '部下伤害'], menWard: ['Troops\' losses', '部下承受'] };
  const view = (st, o) => {
    const c = clean(st) || {}, v = k => (c[k] || 0) / 100, p = x => Math.round(x * 100), hp = (1 + v('hp')) * (1 + v('war') * PER.warHp), h0 = o && o.hp || 0;
    return [['hp', h0 ? Math.round(h0 * hp) : p(hp), p(hp - 1), h0 ? '' : '%'], ['ward', p(1 / (1 + v('def'))), p(1 / (1 + v('def')) - 1), '%'], ['block', p(v('block')), p(v('block')), '%'], ['regen', h0 ? Math.round(h0 * hp * v('regen') * 0.01 * 10) / 10 : p(v('regen')), p(v('regen')), h0 ? '/s' : '%'],
      ['blow', p((1 + v('war') * PER.war) * (1 + v('atk'))), p((1 + v('war') * PER.war) * (1 + v('atk')) - 1), '%'], ['haste', p(1 + v('haste')), p(v('haste')), '%'], ['crit', p(0.05 + v('crit')), p(v('crit')), '%'], ['critDmg', p(1.6 + v('critDmg')), p(v('critDmg')), '%'],
      ['skill', p((1 + v('intel') * PER.intel) * (1 + v('atk')) * (1 + v('tac'))), p((1 + v('intel') * PER.intel) * (1 + v('atk')) * (1 + v('tac')) - 1), '%'], ['cool', p(1 - v('cool')), -p(v('cool')), '%'], ['pierce', p(1 + v('pierce')), p(v('pierce')), '%'], ['charge', p(1 + v('charge')), p(v('charge')), '%'], ['move', p(1 + v('move')), p(v('move')), '%'],
      ['men', p((1 + v('atk') * PER.men) * (1 + v('morale'))), p((1 + v('atk') * PER.men) * (1 + v('morale')) - 1), '%'], ['menWard', p(1 / (1 + v('def') * PER.men) / (1 + v('morale') * PER.men)), p(1 / (1 + v('def') * PER.men) / (1 + v('morale') * PER.men) - 1), '%']].map(q => ({ k: q[0], n: NAMES[q[0]], v: q[1], d: q[2], u: q[3] }));
  };
  RT.SHEET = { S, PER, view, vital, frame, health, K, PEACE, ALL, UNIT, TIER, MIGHT, SHARE, SLOT, might, build, power, BASE: { crit: 5, critDmg: 60 }, clean, points: st => { const o = clean(st); let v = 0; if (o) for (const k in o) v += o[k] * S[k].w; return v; }, worth: st => exp(UNIT * RT.SHEET.points(st)) };
})();
