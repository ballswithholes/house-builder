'use strict';
/* 第七版盛极而衰（js/tension.js）：疆域过广、据城叛投、严冬行军；关掉时不起作用；电脑全局对照。
   node tests/tension.js [--seeds=16] [--years=15] */
const { load } = require('./v4-load.js');
const args = {};
for (const a of process.argv.slice(2)) { const m = a.match(/^--([^=]+)(?:=(.*))?$/); if (m) args[m[1]] = m[2] === undefined ? true : m[2]; }
const SG = load({ v4: true });
const { GameState, StrategyAI, Conquest } = SG;
const TN = SG.Tension, Mo = SG.Mods;
let bad = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { bad++; console.log('  FAIL ' + msg); } };
function newGame(scen, key, seed) {
  SG.ScenarioData = SG.Scenarios[scen]; SG.Random.seed(seed);
  return (SG.G = GameState.newGame(key, scen));
}

console.log('== 疆域与距离');
{
  const g = newGame('classic', 'cao', 4);
  const f = g.player;
  ok(TN.strain(f) === 0, 'a starting faction is not overextended');
  const cap = TN.capital(f);
  ok(cap && TN.hops(cap) === 0 && TN.far(cap) === 0, 'capital is 0 hops');
  for (const j of cap.links) { const c = g.cities[j]; if (c.owner === f) ok(TN.hops(c) === 1, 'a linked own city is 1 hop'); }
  // 把六成的城划给玩家：满负荷
  const want = Math.ceil(g.cities.length * 0.6);
  let k = 0; for (const c of g.cities) if (c.owner === f) k++;
  for (const c of g.cities) { if (k >= want) break; if (c.owner !== f && !g.officersIn(c).some(x => g.isRuler(x))) { c.owner = f; k++; } }
  ok(TN.strain(f) === 1, 'holding 60% of the map is full strain: ' + TN.strain(f));
  const far = g.cities.filter(c => c.owner === f).sort((a, b) => TN.hops(b) - TN.hops(a))[0];
  ok(TN.far(far) > 0 && TN.incomePct(far) < 0 && TN.incomePct(far) >= -TN.CFG.incomeMax, 'distant city pays less tax: hops ' + TN.hops(far) + ', ' + TN.incomePct(far).toFixed(3));
  ok(SG.Econ.cityGold(far).mods.strain === TN.incomePct(far), 'cityGold carries the strain term');
  ok(TN.incomePct(cap) === 0, 'the capital pays full tax');
  ok(TN.rewardBoost(far) > 0 && TN.rewardBoost(cap) === 0, 'AI reward threshold rises for distant cities');
  ok(/疆域辽阔/.test(TN.describe(f)), 'describe() explains the strain');
  // 关掉
  TN.enabled = false;
  ok(TN.strain(f) === 0 && TN.incomePct(far) === 0 && SG.Econ.cityGold(far).mods.strain === 0, 'switched off: no strain');
  TN.enabled = true;

  console.log('== 忠诚流失（确定，不耗随机数）');
  const offs = g.officersIn(far).filter(x => !g.isRuler(x));
  for (const x of offs) x.loyalty = 80;
  const before = offs.reduce((s, x) => s + x.loyalty, 0);
  SG.Random.seed(77); const r0 = SG.Random.value(); SG.Random.seed(77);
  // 只看流失：叛投的检查放在 (mi + f) % 3 === 0 的月份，挑一个不检查的月
  while ((g.monthIndex + f) % TN.CFG.everyN === 0) g.month = g.month % 12 + 1;
  const ctx = { news: [] };
  for (let m = 0; m < 4; m++) TN.monthly(ctx);
  const after = offs.reduce((s, x) => s + x.loyalty, 0);
  ok(!offs.length || after < before, 'distant officers lose loyalty: ' + before + ' → ' + after);
  ok(SG.Random.value() === r0, 'drift alone draws no random numbers');

  console.log('== 据城叛投');
  const gov = g.cities[far.governor] ? g.generals[far.governor] : null;
  const c2 = g.cities.filter(c => c.owner === f && c.governor >= 0 && !g.isRuler(g.generals[c.governor]) && c.links.some(j => g.cities[j].owner >= 0 && g.cities[j].owner !== f))
    .sort((a, b) => TN.hops(b) - TN.hops(a))[0];
  if (c2) {
    const gv = g.generals[c2.governor];
    const mates = g.officersIn(c2).filter(x => x !== gv);
    mates.forEach((x, i) => { x.loyalty = i % 2 ? 90 : 30; });
    gv.loyalty = 20;
    const nbs = [...new Set(c2.links.map(j => g.cities[j].owner).filter(o => o >= 0 && o !== f))];
    const count = o => g.cities.filter(c => c.owner === o).length;
    const expect = nbs.sort((a, b) => count(a) - count(b) || a - b)[0];
    const ctx2 = { news: [] };
    TN.revolt(c2, gv, ctx2);
    ok(c2.owner === expect && gv.faction === expect, 'the city goes to the smallest neighbour: ' + c2.owner + ' (want ' + expect + ')');
    ok(mates.filter(x => x.loyalty <= 55 || x.faction === expect).every(x => x.faction === expect || x.faction === f), 'followers joined');
    ok(mates.filter(x => x.faction === f).every(x => g.cities[x.city].owner === f), 'the loyal stay with their faction in its own cities');
    ok(ctx2.news.length === 1 && /叛/.test(ctx2.news[0]), 'news line: ' + ctx2.news[0]);
    ok(ctx2.revolts && ctx2.revolts.length === 1, 'ctx.revolts recorded');
  } else ok(true, 'no border city to test a revolt with');
  void gov;
}

console.log('== 严冬行军');
{
  const g = newGame('classic', 'cao', 5);
  const north = g.cities.filter(c => TN.cold(c)), south = g.cities.filter(c => !TN.cold(c));
  ok(north.length >= 3 && south.length >= 10, `cold cities ${north.length} (${north.slice(0, 6).map(c => c.name).join('、')}), warm ${south.length}`);
  g.month = 7;
  ok(!TN.winter() && TN.winterHit(north[0]) === 0, 'no winter in July');
  g.month = 1;
  ok(TN.winter() && TN.winterHit(north[0]) === TN.CFG.winterLoss && TN.winterHit(south[0]) === 0, 'January: cold targets only');
  ok(Mo.aiTargetK(0, north[0]) >= TN.CFG.winterAiK && Mo.aiTargetK(0, south[0]) < TN.CFG.winterAiK, 'AI avoids cold targets in winter');
  // Conquest.prepare 时冻伤
  const tgt = north.find(t => t.links.some(j => g.cities[j].owner >= 0 && g.cities[j].owner !== t.owner && g.officersIn(g.cities[j]).some(x => x.troops > 0)));
  if (tgt) {
    const src = tgt.links.map(j => g.cities[j]).find(c => c.owner >= 0 && c.owner !== tgt.owner && g.officersIn(c).some(x => x.troops > 0));
    const atk = g.officersIn(src).filter(x => x.troops > 0).slice(0, 2);
    const t0 = atk.reduce((s, x) => s + x.troops, 0);
    const s = Conquest.prepare(src.owner, src, tgt, atk, 0, 0);
    const t1 = atk.reduce((s2, x) => s2 + x.troops, 0);
    ok(s.winterLoss > 0 && t0 - t1 === s.winterLoss && Math.abs(s.winterLoss - t0 * TN.CFG.winterLoss) <= atk.length, 'winter attrition at prepare: ' + t0 + ' → ' + t1);
  } else ok(true, 'no cold target with an attacker next to it');
}

console.log('== 电脑全局对照（盛极而衰 开 / 关）');
{
  const seeds = +(args.seeds || 16), years = +(args.years || 15);
  const camp = (on, seed) => {
    TN.enabled = on;
    TN.stats.revolts = 0; TN.stats.winterLoss = 0;
    const g = newGame('classic', 'cao', seed); g.player = -1;
    let firstHalf = 99, top10 = 0;
    for (let m = 0; m < years * 12; m++) {
      StrategyAI.runAI([]); StrategyAI.endMonth();
      const cnt = {}; for (const c of g.cities) if (c.owner >= 0) cnt[c.owner] = (cnt[c.owner] || 0) + 1;
      const top = Math.max(0, ...Object.values(cnt)) / g.cities.length;
      if (top > 0.5 && firstHalf === 99) firstHalf = (m + 1) / 12;
      if (m === 10 * 12 - 1) top10 = top;
    }
    const alive = g.factions.filter(x => x.alive).length;
    return { firstHalf, top10, alive, revolts: TN.stats.revolts, winter: TN.stats.winterLoss };
  };
  const res = { on: [], off: [] };
  const t0 = Date.now();
  // 只量盛极而衰本身：城的武将上限也拖慢最大的势力（32 局对照：过半的中位数 10.6 → 14.8 年），两样叠在一起量，差别便淹没在种子的起伏里
  const CL = SG.CityLimit.enabled; SG.CityLimit.enabled = false;
  for (let s = 1; s <= seeds; s++) { res.off.push(camp(false, s)); res.on.push(camp(true, s)); }
  TN.enabled = true; SG.CityLimit.enabled = CL;
  const avg = (a, k) => a.reduce((x, r) => x + r[k], 0) / a.length;
  const med = (a, k) => { const v = a.map(r => r[k]).sort((x, y) => x - y); return v[v.length >> 1]; };
  for (const k of ['off', 'on']) console.log(`  ${k.padEnd(3)}: top faction share y10 ${(avg(res[k], 'top10') * 100).toFixed(1)}%; first > 50% median ${med(res[k], 'firstHalf')} y; alive y${years} ${avg(res[k], 'alive').toFixed(2)}; revolts/seed ${avg(res[k], 'revolts').toFixed(2)}; winter losses/seed ${Math.round(avg(res[k], 'winter'))}`);
  console.log(`  (${seeds} seeds × ${years} y × 2, ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  ok(avg(res.on, 'revolts') >= 0.3 && avg(res.on, 'revolts') <= 8, 'revolts happen but stay rare: ' + avg(res.on, 'revolts').toFixed(2) + ' per seed');
  ok(avg(res.off, 'revolts') === 0 && avg(res.off, 'winter') === 0, 'switched off: no revolts, no winter losses');
  ok(avg(res.on, 'top10') <= avg(res.off, 'top10') + 0.02, 'the leader does not run away faster: y10 top share on ≤ off + 2 pp');
  ok(med(res.on, 'firstHalf') >= med(res.off, 'firstHalf'), 'unification is not quicker with tension on');
}

console.log(`${n} checks`);
console.log(bad ? bad + ' FAILED' : 'ALL OK');
process.exit(bad ? 1 : 0);
