'use strict';
/* ==========================================================================
   SG.DuelGear —— 武将带进格斗的家底：武力、智力、等级、体力、怒气，加上身上每一件装备。只算，不画（画在 js/duel-cut.js，生效在格斗游戏里）。
     SG.DuelGear.of(side) → { war, intel, lv, hp, rage, items: [{ id, name, rar, pic, half, rows }], sum: { atk: 12 … } }      side = 名帖的 me / foe
       rows = [[属性, 数]]：这一件在格斗里给的；为空 = 只在格斗之外有用
       sum  = 全身合计，按总表的上限截断（design-v4/battle4/sheet.js）
     SG.DuelGear.edge(k) → 交给格斗游戏的数：武力智力已含装备，其余是百分点
     SG.DuelGear.KEYS    → 格斗里有用的属性 { key: [en, zh] }，次序即显示次序
   数值与战场同一张表：攻击 +12% 在格斗里也是伤害 +12%。名器一直生效的本事折成同样的属性；要隔一阵子才发动的宝具、只对军队有用的（士气、脱身……）不进格斗
   ========================================================================== */
(function (SG) {
  const KEYS = {
    war: ['War', '武力'], intel: ['Intellect', '智力'], hp: ['Health', '生命'], atk: ['Attack', '攻击'], def: ['Defense', '防御'], crit: ['Critical chance', '会心率'], critDmg: ['Critical damage', '会心伤害'],
    pierce: ['Piercing', '破甲'], charge: ['First strike', '首击'], haste: ['Attack speed', '攻速'], tac: ['Skill power', '技能强度'], cool: ['Ultimate charge', '怒气积攒'], block: ['Block', '招架'], regen: ['Recovery', '恢复'], move: ['Movement', '行速'],
    drain: ['Life steal', '吸血'], ward: ['Skill defense', '技能抗性'], low: ['Last stand', '背水'], thorn: ['Thorns', '反伤'], start: ['Opening charge', '开场怒气'], endure: ['Survives one fatal blow', '免死一次']
  };
  const CAP = { drain: 30, ward: 50, low: 60, thorn: 30, start: 50, endure: 1 }, pc = v => Math.round(v * 1000) / 10, less = b => pc(1 / (1 - Math.min(0.8, b)) - 1);
  const num = v => (typeof v === 'number' && isFinite(v) ? v : 0);
  // 名器一直生效的本事：战场上的（ability.rt.fx）与单挑的（ability.effects 里 d 开头的）
  const FX = {
    dmg: f => ['atk', pc(f.b)], gen: f => ['atk', pc(f.b)], charge: f => ['charge', pc(f.b)], first: f => ['charge', pc(f.b)], crit: f => ['crit', pc(f.p)], melee: f => ['def', less(f.b)], armour: f => ['def', less(f.b)], ward: f => ['ward', less(f.b)],
    spd: f => ['move', pc(f.b)], rate: f => ['haste', pc(f.b)], power: f => ['tac', pc(f.b)], haste: f => ['cool', pc(f.b)], low: f => ['low', pc(f.b)], thorn: f => ['thorn', pc(f.b)]
  };
  const DUEL = {
    dCrit: e => [['crit', num(e.crit)], ['critDmg', num(e.critDmg)]], dHpAdd: e => [['hp', num(e.n)]], dDmgK: e => [['atk', pc(num(e.k))]], dGuard: e => [['block', num(e.k)]], dSpd: e => [['move', num(e.k)]], dLifesteal: e => [['drain', pc(num(e.k))]],
    dLowHp: e => [['low', pc(num(e.dmgK) - 1)]], dRage: e => [['start', pc(num(e.start))], ['cool', e.gainK ? pc(e.gainK - 1) : 0]], dEndure: () => [['endure', 1]], dRegen: e => [['regen', num(e.hpPerSec) * (e.cond === 'always' ? 100 : 50)]]
  };
  const art = (id, slot) => { try { return SG.JadeArt && SG.JadeArt.itemUrl ? SG.JadeArt.itemUrl(id, slot) : SG.ItemArt && SG.ItemArt.url ? SG.ItemArt.url(id) : ''; } catch (e) { return ''; } };
  function rows(q) {
    const it = q.item, k = q.req === 'none' || q.req === 'polOnly' ? 0 : q.req === 'half' ? 0.5 : 1, o = {}, add = (key, v) => { if (v > 0 && KEYS[key]) o[key] = (o[key] || 0) + v; }; if (!k) return [];
    for (const s in it.stats || {}) add(s, num(it.stats[s]) * k);
    const A = it.ability; if (A) { const seen = {}; for (const f of (A.rt && A.rt.fx) || []) if (FX[f.t]) { const [s, v] = FX[f.t](f); add(s, v * k); seen[s] = 1; } for (const e of A.effects || []) if (DUEL[e.t]) for (const [s, v] of DUEL[e.t](e)) if (!seen[s]) add(s, s === 'endure' ? v : v * k); }      // 同一样本事两处都写着的只算一次
    return Object.keys(KEYS).filter(s => o[s] > 0).map(s => [s, Math.round(o[s] * 10) / 10]);
  }
  function of(side) {
    const o = { war: side.gen && side.gen.war | 0 || side.war | 0, intel: side.gen && side.gen.intel | 0 || side.intel | 0, lv: side.lv | 0 || 1, hp: side.hp, rage: side.rage, items: [], sum: {} }; let L = []; try { L = SG.Gear && SG.Gear.equipped ? SG.Gear.equipped(side.gen) : []; } catch (e) { /* 没有装备模块也能打 */ }
    for (const q of L) if (q && q.item) o.items.push({ id: q.item.id, name: SG.Items && SG.Items.displayName ? SG.Items.displayName(q.item) : q.item.name, rar: q.item.rarity || 'common', pic: art(q.item.id, q.item.slot), half: q.req === 'half', rows: rows(q) });
    o.sum = total(o.items); return o;
  }
  const cap = k => { const q = SG.ItemsData && SG.ItemsData.statKeys && SG.ItemsData.statKeys[k]; return CAP[k] || q && q.cap || 100; };
  function total(items) { const s = {}; for (const it of items) for (const [k, v] of it.rows) s[k] = (s[k] || 0) + v; for (const k in s) s[k] = Math.min(cap(k), Math.round(s[k] * 10) / 10); return s; }
  function edge(k) { const s = Object.assign({}, k.sum), o = { war: k.war + (s.war || 0), intel: k.intel + (s.intel || 0), lv: k.lv, hp: +k.hp.toFixed(3), rage: +Math.min(1, k.rage + (s.start || 0) / 100).toFixed(2) }; for (const q of ['war', 'intel', 'start']) delete s[q]; return Object.assign(o, { gear: s }); }
  const text = (k, v) => (k === 'endure' ? '' : '+' + (Math.round(v * 10) / 10) + (k === 'war' || k === 'intel' ? '' : '%'));
  SG.DuelGear = { KEYS, LIFE: 1500, of, total, edge, text, rows };
})(typeof window !== 'undefined' ? (window.SG = window.SG || {}) : (globalThis.SG = globalThis.SG || {}));
