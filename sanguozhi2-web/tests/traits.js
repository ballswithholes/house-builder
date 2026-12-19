'use strict';
/* 第七版特技（js/traits.js）：分配、开关、各项效果接进公式、不耗随机数。node tests/traits.js */
const { load } = require('./v4-load.js');
const SG = load({ v4: true });
const { GameState, Conquest, BattleModel } = SG;
if (SG.Arms) SG.Arms.enabled = false;   // 兵种另测（tests/arms.js）：这里只看特技（改名时缺省兵种也会变）
const T = SG.Traits, Mo = SG.Mods;
let bad = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { bad++; console.log('  FAIL ' + msg); } };
const near = (a, b, e) => Math.abs(a - b) <= (e || 1e-9);

console.log('== 分配');
const names = new Set();
for (const k of Object.keys(SG.Scenarios)) for (const l of SG.Scenarios[k].Generals) names.add(l.split('|')[0]);
const st = T.stats([...names]);
ok(st.one + st.two === names.size, 'every rostered general has one or two traits: ' + (st.one + st.two) + ' / ' + names.size);
for (const nm of names) { const r = T.of(nm); if (!(r.length >= 1 && r.length <= 2 && r.every(id => T.DEFS[id]) && new Set(r).size === r.length)) { ok(false, 'bad traits for ' + nm + ': ' + r); break; } }
for (const nm of Object.keys(T.HAND)) ok(names.has(nm), 'hand-picked general is in a roster: ' + nm);
for (const id of T.IDS) {
  const c = st.count[id] || 0;
  ok(c >= 5 && c <= T.QUOTA[id] * 1.6 + 10, `trait ${id} held by ${c} (quota ${T.QUOTA[id]})`);
}
console.log('  ' + T.IDS.map(id => id + ' ' + (st.count[id] || 0)).join('  ') + ` · one ${st.one}, two ${st.two}`);
ok(T.of('吕布').join() === '勇猛,斗将' && T.of('诸葛亮').join() === '鬼谋,火攻' && T.of('刘备').join() === '仁政,鼓舞', 'hand-picked traits');
// 稳定：全表分配只看原始能力，冻结一份摘要（改分配规则时有意更新）
let h = 0; for (const nm of [...names].sort()) for (const ch of nm + T.of(nm).join('')) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
console.log('  assignment digest ' + (h >>> 0).toString(16));
// 表外武将（模组 / 后来生成的）按自己的能力推，至少一项
const mod = T.of({ name: '测试无名', war: 30, intel: 30, pol: 30 });
ok(mod.length === 1 && T.DEFS[mod[0]], 'an unrostered weak general still gets one trait: ' + mod);
const mod2 = T.of({ name: '测试猛将', war: 97, intel: 40, pol: 30 });
ok(mod2.length === 2 && mod2.some(id => T.DEFS[id].cat === 'mil'), 'an unrostered strong warrior gets two traits with a military one: ' + mod2);

console.log('== 不耗随机数，关掉时全部为 0');
SG.Random.seed(9);
const r0 = SG.Random.value();
SG.Random.seed(9);
T.stats(); T.val({ name: '吕布' }, 'atk'); T.chips({ name: '诸葛亮' });
ok(SG.Random.value() === r0, 'traits draw no random numbers');
T.enabled = false;
ok(Mo.z('trait', { name: '吕布' }, 'atk') === 0 && T.chips({ name: '吕布' }) === '' && !T.has({ name: '吕布' }, '勇猛'), 'switched off: providers 0, no chips');
T.enabled = true;
ok(near(Mo.z('trait', { name: '吕布' }, 'atk'), 0.10) && T.has({ name: '吕布' }, '斗将'), 'switched on: 勇猛 +10%');

console.log('== 内政公式');
SG.Random.seed(3);
const g = SG.G = GameState.newGame('cao');
const c = g.cityByKey('chenliu');
const gen = g.officersIn(c)[0];
const as = (x, nm, fn) => { const o = x.name; x.name = nm; try { return fn(); } finally { x.name = o; } };
const plain = '测试平庸';
T.of({ name: plain, war: 40, intel: 40, pol: 40 });
const dev = nm => as(gen, nm, () => SG.Econ.develop(c, gen, 'land', 2).gain);
ok(dev('曹操') > dev(plain), '屯田 develops land faster: ' + dev('曹操') + ' vs ' + dev(plain));
const tpg = nm => as(gen, nm, () => SG.Econ.troopsPerGold(c, gen));
ok(tpg('公孙瓒') > tpg(plain), '征募 more troops per gold');
const tr = nm => as(gen, nm, () => SG.Econ.trainGain(gen, 0, c));
ok(tr('高顺') === tr(plain) + 4 || tr('高顺') > tr(plain), '练兵 trains more: ' + tr('高顺') + ' vs ' + tr(plain));
const sp = nm => as(gen, nm, () => SG.Econ.searchP(c, gen, c.owner));
ok(sp('张松') > sp(plain), '寻访 searches better');
const tgt = g.generals.find(x => x.faction < 0 && !x.dead) || g.generals[g.generals.length - 1];
const hp = nm => as(gen, nm, () => SG.Econ.hireP(tgt, gen, c.owner));
ok(hp('鲁肃') >= hp(plain), '辩才 hires at least as well');
// 太守：仁政的忠诚光环、人口；筑城的城防
const gov = g.generals[c.governor];
ok(gov && gov.city === c.id, 'city has a governor');
const la = nm => as(gov, nm, () => Mo.loyAura(c));
ok(la('刘备') >= 1 && la(plain) === Math.max(0, Mo.z('titleLoyAura', c), Mo.z('itemLoyAura', c)), '仁政 governor gives a loyalty aura');
const pk = nm => as(gov, nm, () => Mo.popK(c));
ok(pk('刘备') > pk(plain), '仁政 governor grows population faster');
// 城防取在城武将的最大值（这座城可能已有别人会筑城）：程昱当太守时，开 / 关特技相差 8
const cdOn = as(gov, '程昱', () => SG.cityDefense(c));
T.enabled = false; const cdOff = as(gov, '程昱', () => SG.cityDefense(c)); T.enabled = true;
ok(cdOn === cdOff + 8, '筑城 adds city defence: ' + cdOn + ' vs ' + cdOff);

console.log('== 战场');
const fight = () => {
  SG.Random.seed(5); SG.G = GameState.newGame('cao');
  const gg = SG.G, c0 = gg.cityByKey('chenliu');
  const s0 = Conquest.prepare(c0.owner, c0, gg.cityByKey('luoyang'), gg.officersIn(c0).filter(x => x.troops > 0).slice(0, 2), 0, 0);
  return new BattleModel(s0);
};
{
  const Md = fight(), a = Md.units[0], t = Md.units.find(u => u.side === 1);
  const am = nm => as(a.gen, nm, () => Mo.atkMul(a, Md));
  ok(am('吕布') > am(plain) * 1.05, '勇猛 raises attack: ×' + am('吕布').toFixed(3) + ' vs ×' + am(plain).toFixed(3));
  const dm = nm => as(a.gen, nm, () => Mo.defMul(a, Md));
  ok(dm('许褚') > dm(plain) * 1.08, '铁壁 raises defence');
  const mv = nm => as(a.gen, nm, () => a.mobility);
  ok(mv('马超') === mv(plain) + 1, '神速 +1 move');
  const tk = nm => as(a.gen, nm, () => Md.tacK(a, t));
  ok(near(tk('诸葛亮') / tk(plain), 1.15, 1e-6), '鬼谋 +15% tactic damage');
  const fire = SG.Defs.tactics.find(x => x.kind === 0 || x.name === '火计');
  const fr = nm => as(a.gen, nm, () => Md.tac1Raw(a, fire, t));
  ok(near(fr('周瑜') / fr(plain), 1.30, 1e-6), '火攻 +30% fire damage');
  const mo = () => Mo.startMorale({ gen: { name: '刘备' } }, 60);
  const moOn = mo(); T.enabled = false; const moOff = mo(); T.enabled = true;
  ok(moOn === moOff + 12, '鼓舞 raises starting morale: ' + moOn + ' vs ' + moOff);
  // 不屈：兵力跌到出阵三成半以下防御 +25%
  const lastDef = () => as(a.gen, '赵云', () => T.def(a, Md));
  const t0 = a.troops0; a.troops0 = Math.max(1000, a.troops); const full = lastDef(); const keep = a.troops; a.troops = Math.floor(a.troops0 * 0.3); const low = lastDef(); a.troops = keep; a.troops0 = t0;
  ok(near(low - full, 0.25, 1e-9), '不屈 +25% defence when low');
  // 统率：两格内友军（不含自己）
  const b = Md.units.find(u => u !== a && u.side === a.side);
  if (b) {
    const ox = b.x, oy = b.y; b.x = a.x; b.y = a.y + 1;
    const withAura = as(b.gen, '曹操', () => T.atk(a, Md)), without = as(b.gen, plain, () => T.atk(a, Md));
    ok(near(withAura - without, 0.05, 1e-9), '统率 aura +5% to an ally within two tiles');
    ok(near(as(a.gen, '曹操', () => as(b.gen, plain, () => T.atk(a, Md))), 0), 'aura not on self');
    b.x = ox; b.y = oy;
  } else ok(true, 'no second unit for the aura check');
  // 威名：相邻敌军攻击 −8%
  { const ox = t.x, oy = t.y; t.x = a.x + 1; t.y = a.y; const w = as(t.gen, '张飞', () => T.atk(a, Md)), wo = as(t.gen, plain, () => T.atk(a, Md)); t.x = ox; t.y = oy; ok(near(wo - w, 0.08, 1e-9), '威名 −8% to adjacent enemies'); }
  // 水战 / 山战：看脚下与四邻的地形
  { const ox = a.x, oy = a.y, keep = Md.map[a.x][a.y]; Md.map[a.x][a.y] = SG.Terrain ? SG.Terrain.River : 4; const wv = as(a.gen, '甘宁', () => T.atk(a, Md)); Md.map[a.x][a.y] = SG.Terrain ? SG.Terrain.Hill : 2; const hv = as(a.gen, '张任', () => T.def(a, Md)); Md.map[a.x][a.y] = keep; a.x = ox; a.y = oy; ok(wv >= 0.20 && hv >= 0.15, '水战 / 山战 terrain bonuses: ' + wv + ' / ' + hv); }
  // 斗将：速算单挑武力 +6
  ok(Mo.z('trait', { name: '典韦' }, 'duel') === 6, '斗将 duel war +6');
  // 自动结算：特技的战力加成
  ok(Mo.z('trait', { name: '吕布' }, 'auto') > 0 && Mo.z('trait', { name: plain }, 'auto') >= 0, 'auto-resolve power bonus');
}

console.log(`${n} checks`);
console.log(bad ? bad + ' FAILED' : 'ALL OK');
process.exit(bad ? 1 : 0);
