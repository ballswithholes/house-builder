'use strict';
/* 第七版兵种（js/arms.js）：相克、缺省兵种、地方兵种、改编、战场公式、电脑改编、开关、不耗随机数。node tests/arms.js */
const { load } = require('./v4-load.js');
const SG = load({ v4: true });
const { GameState, Conquest, BattleModel } = SG;
const A = SG.Arms, Mo = SG.Mods, T = SG.Terrain;
let bad = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { bad++; console.log('  FAIL ' + msg); } };
const near = (a, b, e) => Math.abs(a - b) <= (e || 1e-9);

console.log('== 兵种表与相克');
ok(A.IDS.length >= 12 && A.BASES.every(b => A.DEFS[b] && A.DEFS[b].base === b), 'three base arms and the regional ones: ' + A.IDS.length);
ok(A.match('inf', 'cav') === 1 && A.match('cav', 'arc') === 1 && A.match('arc', 'inf') === 1, 'triangle: 步克骑、骑克弓、弓克步');
let anti = true, all0 = true;
for (const a of A.IDS) for (const b of A.IDS) { if (A.match(a, b) !== -A.match(b, a)) anti = false; }
for (const a of A.IDS) if (A.match(a, a) !== 0) all0 = false;
ok(anti && all0, 'match is antisymmetric and zero against itself');
for (const id of A.IDS) {
  const d = A.DEFS[id];
  ok(A.BASES.indexOf(d.base) >= 0 && d.name && d.icon && d.desc, 'arm ' + id + ' is well formed');
  // 每个兵种都有克的、也有怕的（同类不算）
  if (A.BASES.indexOf(id) < 0) ok(A.IDS.some(t => A.match(id, t) > 0) && A.IDS.some(t => A.match(id, t) < 0), 'regional arm ' + id + ' both beats something and fears something');
}
const cults = new Set(); for (const id of A.IDS) for (const c of A.DEFS[id].cult || []) { ok(!cults.has(c), 'one regional arm per culture: ' + c); cults.add(c); }
ok(near(A.kAt('inf', 'cav', T.Plain, T.Plain), A.BEAT) && near(A.kAt('cav', 'inf', T.Plain, T.Plain), A.BEATEN), 'beat ×1.15, beaten ×0.88');
ok(near(A.kAt('cav', 'arc', T.Forest, T.Plain), A.BEAT * 0.9) && near(A.kAt('cav', 'arc', T.Plain, T.River), A.BEAT * 0.9), 'cavalry −10% when either side stands in forest / river');
ok(near(A.kAt('cav', 'cav', T.Plain, T.Castle), 1) && near(A.kAt('inf', 'inf', T.Plain, T.Castle), 1), 'no siege penalty: castles already favour the defender');
ok(near(A.ckAt('arc', 'inf', T.Plain, T.Plain), A.BEATEN * 0.6), 'archers take −40% counter (and the beaten infantry counters weaker)');
ok(near(A.kAt('arc', 'teng', T.Plain, T.Plain), 0.8) && A.kAt('nu', 'teng', T.Plain, T.Plain) < 0.8, 'rattan armour: arrows −20% and not beaten by bows');
ok(A.match('arc', 'xiang') === 1 && A.match('xiang', 'inf') === 1 && A.match('xiang', 'cav') === 1, 'elephants trample infantry and horses, fear arrows');
ok(A.match('nu', 'cav') === 1 && A.match('nu', 'inf') === -1 && A.match('arc', 'nu') === 0, 'crossbows: the archer triangle reversed (beat cavalry, fear infantry)');

console.log('== 缺省兵种');
const names = new Set(), cnt = {}, base = { inf: 0, cav: 0, arc: 0 };
for (const k of Object.keys(SG.Scenarios)) for (const l of SG.Scenarios[k].Generals) names.add(l.split('|')[0]);
for (const nm of names) { const id = A.defaultOf({ name: nm }); cnt[id] = (cnt[id] || 0) + 1; base[A.DEFS[id].base]++; }
for (const b of A.BASES) ok(base[b] >= names.size * 0.2 && base[b] <= names.size * 0.5, `base ${b}: ${base[b]} of ${names.size}`);
for (const id of A.IDS) if (A.DEFS[id].cult) ok((cnt[id] || 0) >= 3, `regional ${id} held by ${cnt[id] || 0} by default`);
console.log('  ' + A.IDS.map(id => id + ' ' + (cnt[id] || 0)).join('  '));
for (const nm of Object.keys(A.HAND)) ok(names.has(nm) && A.DEFS[A.HAND[nm]], 'hand-picked arm for a rostered general: ' + nm);
ok(A.defaultOf({ name: '吕布' }) === 'cav' && A.defaultOf({ name: '黄忠' }) === 'arc' && A.defaultOf({ name: '诸葛亮' }) === 'nu', 'hand-picked arms');
const un = A.defaultOf({ name: '测试骑将', war: 90, intel: 40 });
ok(A.DEFS[un] && A.DEFS[un].base, 'an unrostered general gets an arm: ' + un);
ok(A.of({ name: '吕布', arm: 'arc' }) === 'arc' && A.of({ name: '吕布', arm: 'nonsense' }) === 'cav', 'gen.arm overrides the default; junk is ignored');

console.log('== 不耗随机数，关掉时不起作用');
SG.Random.seed(9);
const r0 = SG.Random.value();
SG.Random.seed(9);
for (const nm of names) A.of({ name: nm });
A.chip({ name: '吕布' }); A.kAt('cav', 'arc', 0, 0);
ok(SG.Random.value() === r0, 'arms draw no random numbers');
A.enabled = false;
ok(A.of({ name: '吕布' }) === null && A.move({ name: '吕布' }) === 0 && A.chip({ name: '吕布' }) === '' && Mo.z('armAtk', { gen: { name: '测试象', arm: 'xiang' } }) === 0, 'switched off: no arm, no move, no chip, providers 0');
A.enabled = true;
ok(near(Mo.z('armAtk', { gen: { name: '测试象', arm: 'xiang' } }), 0.05), 'switched on: elephants +5% attack');

console.log('== 可招募的兵种与改编');
SG.Random.seed(3);
let g = SG.G = GameState.newGame('cao');
const chen = g.cityByKey('chenliu');
const gen = g.officersIn(chen).find(x => !g.isRuler(x));
const avail = A.available(gen, chen);
ok(avail.indexOf('nu') >= 0 && avail.indexOf('legion') < 0 && A.BASES.every(b => avail.indexOf(b) >= 0), 'a Han officer in a Han city: base arms + 弩兵: ' + avail);
ok(A.available({ name: '测试罗马', culture: 'roman' }, null).indexOf('legion') >= 0, 'a Roman officer can raise a legion anywhere');
ok(A.available(gen, { culture: 'india' }).indexOf('xiang') >= 0, 'any officer can raise elephants in an Indian city');
ok(A.available({ name: '测试', arm: 'camel' }, chen).indexOf('camel') >= 0, 'an arm already held is always kept');
gen.arm = 'inf'; gen.troops = 1000; gen.training = 80; chen.gold = 1000;
let cst = A.cost(gen, 'cav');
ok(cst.gold === 100 && cst.train === 20, 'to cavalry: 1 gold per 10 troops for horses, training −20: ' + JSON.stringify(cst));
cst = A.cost(gen, 'arc');
ok(cst.gold === 0 && cst.train === 20, 'to archers: retraining only');
gen.training = 30;
ok(A.cost(gen, 'arc').train === 10, 'training never drops below 20');
gen.training = 80;
const empty = { name: '测试空营', troops: 0, training: 50, arm: 'inf' };
ok(A.cost(empty, 'cav').gold === 0 && A.cost(empty, 'cav').train === 0, 'an empty unit changes arm for free');
chen.gold = 50;
ok(!A.canChange(gen, 'cav', chen).ok, 'not enough gold for horses: ' + A.canChange(gen, 'cav', chen).why);
ok(!A.canChange(gen, 'legion', chen).ok && !A.canChange(gen, 'inf', chen).ok, 'cannot change to an arm not raised here, or to the same arm');
chen.gold = 1000;
const msg = A.change(gen, 'cav', chen);
ok(gen.arm === 'cav' && gen.training === 60 && chen.gold === 900 && /骑兵/.test(msg), 'change applies: ' + msg);
ok(JSON.parse(JSON.stringify(gen)).arm === 'cav', 'the chosen arm is saved with the general');

console.log('== 战场');
const fight = () => {
  SG.Random.seed(5); SG.G = GameState.newGame('cao');
  const gg = SG.G, c0 = gg.cityByKey('chenliu');
  const s0 = Conquest.prepare(c0.owner, c0, gg.cityByKey('luoyang'), gg.officersIn(c0).filter(x => x.troops > 0).slice(0, 2), 0, 0);
  return new BattleModel(s0);
};
{
  const Md = fight(), a = Md.units[0], t = Md.units.find(u => u.side === 1);
  a.x = 5; a.y = 5; t.x = 6; t.y = 5;
  Md.map[5][5] = T.Plain; Md.map[6][5] = T.Plain;
  const pk = (ar, tr) => { a.gen.arm = ar; t.gen.arm = tr; return Md.posMods(a, t); };
  A.enabled = false; const k0 = pk('cav', 'arc').k; A.enabled = true;
  const k1 = pk('cav', 'arc');
  ok(near(k1.k / k0, A.BEAT, 1e-9) && k1.tags.some(x => x.name === '兵种相克'), 'posMods: cavalry on archers ×1.15 with a tag');
  const k2 = pk('arc', 'cav');
  ok(near(k2.k / k0, A.BEATEN, 1e-9) && k2.tags.some(x => x.name === '兵种被克'), 'posMods: archers on cavalry ×0.88');
  a.gen.arm = 'inf'; const mvI = a.mobility; a.gen.arm = 'cav'; const mvC = a.mobility; a.gen.arm = 'cata'; const mvK = a.mobility;
  ok(mvC === mvI + 1 && mvK === mvI, 'mobility: cavalry +1, cataphracts no bonus: ' + [mvI, mvC, mvK]);
  const fire = SG.Defs.tactics.find(x => x.kind === SG.TacticKind.Fire), rock = SG.Defs.tactics.find(x => x.kind === SG.TacticKind.Rockfall);
  t.gen.arm = 'inf'; const fI = Md.tac1Raw(a, fire, t), rI = Md.tac1Raw(a, rock, t);
  t.gen.arm = 'teng'; const fT = Md.tac1Raw(a, fire, t), rT = Md.tac1Raw(a, rock, t);
  ok(near(fT / fI, 1.5, 1e-9) && near(rT, rI), 'rattan armour burns: fire ×1.5, rockfall unchanged');
  // 特技火攻只加火计（第七版修正：落石不再吃火攻）
  const on = a.gen.name, rk = () => Md.tac1Raw(a, rock, t);
  const r1 = rk(); a.gen.name = '周瑜'; const r2 = rk(); a.gen.name = on;
  ok(near(r1, r2), '火攻 trait does not boost rockfall');
  a.gen.arm = 'inf'; const am0 = Mo.atkMul(a, Md); a.gen.arm = 'mengshi'; const am1 = Mo.atkMul(a, Md);
  ok(am1 > am0 * 1.08, 'warband +12% attack through SG.Mods: ×' + (am1 / am0).toFixed(3));
  a.gen.arm = 'inf'; const dm0 = Mo.defMul(a, Md); a.gen.arm = 'cata'; const dm1 = Mo.defMul(a, Md);
  ok(dm1 > dm0 * 1.06, 'cataphracts +10% defence through SG.Mods');
  // 同一随机数序列：伤害之比 = 相克倍数
  const hit = (ar, tr) => {
    const M2 = fight(), x = M2.units[0], y = M2.units.find(u => u.side === 1);
    x.x = 5; x.y = 5; y.x = 6; y.y = 5; M2.map[5][5] = T.Plain; M2.map[6][5] = T.Plain;
    x.gen.arm = ar; y.gen.arm = tr; x.formation = 0; y.formation = 0;
    SG.Random.seed(77);
    return M2.attack(x, y);
  };
  const hN = hit('inf', 'inf'), hB = hit('inf', 'cav');
  ok(hB.dmg > hN.dmg * 1.1 && hB.counter < hN.counter, 'attack(): infantry on cavalry hits harder and takes less counter: ' + hN.dmg + '/' + hN.counter + ' → ' + hB.dmg + '/' + hB.counter);
  const hA = hit('arc', 'cav'), hA0 = hit('arc', 'arc');
  ok(hA.counter > hA0.counter, 'attack(): archers on cavalry get punished on the counter');
}

console.log('== 战场电脑');
{
  // 两个一样的敌人只差兵种：电脑挑克得住的那个打
  const Md = fight();
  const me = Md.units.find(u => u.side === 1), foes = Md.units.filter(u => u.side === 0);
  if (foes.length >= 2) {
    for (let x = 0; x < Md.W; x++) for (let y = 0; y < Md.H; y++) Md.map[x][y] = T.Plain;
    for (const u of Md.units) { u.alive = false; }
    const [f1, f2] = foes;
    for (const u of [me, f1, f2]) { u.alive = true; u.formation = 0; u.morale = 80; u.gen.training = 60; u.gen.troops = 3000; u.troops0 = 3000; u.mods = []; }
    me.x = 8; me.y = 8; f1.x = 7; f1.y = 8; f2.x = 9; f2.y = 8;
    me.gen.arm = 'cav'; f1.gen.arm = 'inf'; f2.gen.arm = 'arc';
    const w1 = f1.gen.war, w2 = f2.gen.war, i1 = f1.gen.intel, i2 = f2.gen.intel;
    f2.gen.war = w1; f2.gen.intel = i1;
    const spOn = BattleModel.specialsEnabled; BattleModel.specialsEnabled = false;   // 只比普通攻击（特技、主将身份也拉平）
    const trOn = SG.Traits ? SG.Traits.enabled : null; if (SG.Traits) SG.Traits.enabled = false;
    f1.commander = false; f2.commander = false;
    Md.startSide(1);
    const p = Md.aiNext();
    BattleModel.specialsEnabled = spOn; if (SG.Traits) SG.Traits.enabled = trOn;
    ok(p && p.unit === me && p.target === f2, 'the defender attacks the archers it beats, not the spearmen: ' + (p ? p.kind + ' ' + (p.target ? p.target.gen.arm : '-') : 'no plan'));
    f2.gen.war = w2; f2.gen.intel = i2;
  } else ok(true, 'only one attacking unit');
}

console.log('== 电脑按玩家前线改编');
{
  SG.Random.seed(11);
  g = SG.G = GameState.newGame('liubei');
  const P = g.player;
  const front = g.cities.filter(c => c.owner === P);
  for (const c of front) for (const x of g.officersIn(c)) { x.arm = 'cav'; x.troops = Math.max(x.troops, 2000); }
  for (const c of g.cities) if (c.owner >= 0 && c.owner !== P) c.gold = 5000;
  const before = new Map(g.generals.map(x => [x.id, A.of(x)]));
  const ctx = { ended: { month: 1, year: g.year }, news: [] };
  SG.Random.seed(4); const rr = SG.Random.value(); SG.Random.seed(4);
  A.aiAdapt(ctx);
  ok(SG.Random.value() === rr, 'AI adaptation draws no random numbers');
  const changed = g.generals.filter(x => before.get(x.id) !== A.of(x));
  ok(changed.length > 0, 'neighbours re-arm against the player\'s cavalry: ' + changed.map(x => x.name + '→' + A.of(x)).join(' '));
  ok(changed.every(x => x.faction !== P && A.match(A.of(x), 'cav') > 0), 'every change counters cavalry');
  const byF = {}; for (const x of changed) byF[x.faction] = (byF[x.faction] || 0) + 1;
  ok(Object.values(byF).every(v => v <= 2), 'at most two units per faction a year');
  ok(ctx.news.length > 0, 'the player hears about it: ' + ctx.news[0]);
  const n2 = changed.length;
  A.aiAdapt({ ended: { month: 5 }, news: [] });
  ok(g.generals.filter(x => before.get(x.id) !== A.of(x)).length === n2, 'only in the first month of the year');
}

console.log(n + ' checks');
if (bad) { console.log(bad + ' FAILED'); process.exitCode = 1; } else console.log('ALL OK');
