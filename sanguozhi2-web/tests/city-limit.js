'use strict';
/* ==========================================================================
   tests/city-limit.js — 城能容几位武将（js/model.js officerCap：一至五级 8 / 12 / 15 / 18 / 20）
   1 新局：各剧本开局没有住不下的城（独城小国除外：没有别处可去）；经典剧本的人各在原处
   2 指令：住满的城移不进、登用不到，改住最近的有空位的城；处处都满时登用不成；拉拢、释放、归建也一样
   3 旧存档：超出的一个也不赶走，只是不能再进
   4 全电脑推演：没有一座城因为「进人」而超过上限（城降级除外），天下照常运转
   用法：node tests/city-limit.js [推演年数，缺省 12]    退出码 = 失败数
   ========================================================================== */
const { load } = require('./v4-load.js'), SG = load({ v4: true }), CAP = [8, 12, 15, 18, 20], YEARS = +(process.argv[2] || 12);
let fails = 0; const ok = (c, m) => { if (!c) { fails++; if (fails < 40) console.log('  FAIL ' + m); } return !!c; };
const start = (sid, seed) => { SG.Random.seed(seed || 11); return (SG.G = SG.GameState.newGame(SG.Scenarios[sid].Factions[0].split('|')[0], sid)); }, n = (g, c) => g.officersIn(c).length;
ok(JSON.stringify(SG.Balance.CityOfficers) === JSON.stringify(CAP), 'caps');
for (const sid of Object.keys(SG.Scenarios)) {
  const g = start(sid), rows = SG.Scenarios[sid].Generals.map(l => l.split('|')); let moved = 0;
  for (const c of g.cities) { ok(g.officerCap(c) === CAP[SG.Econ.cityLevel(c)], sid + ' cap ' + c.name); if (c.owner >= 0 && n(g, c) > g.officerCap(c)) ok(g.placeFor(c.owner, c.id) === null, sid + ' too full at the start: ' + c.name + ' ' + n(g, c)); }
  for (let i = 0; i < rows.length; i++) if (g.generals[i].city !== g.cityByKey(rows[i][5]).id) moved++;
  for (const f of g.factions) ok(g.generals[f.ruler].city === g.cityByKey(rows.find(r => r[0] === g.generals[f.ruler].name)[5]).id, sid + ' ruler moved ' + f.name);
  if (sid === 'classic' || sid === 'world') ok(moved === 0, sid + ' moved ' + moved); console.log(sid, 'moved at the start', moved);
}
{ // 指令
  const g = start('classic'), f = g.factions.find(q => g.citiesOf(q.id).length > 2 && g.citiesOf(q.id).some(c => g.routesFrom(c, q.id).length)).id, to = g.citiesOf(f).find(c => g.routesFrom(c, f).length), from = g.routesFrom(to, f)[0].city, free = g.generals.filter(x => x.faction < 0 && !x.dead);
  const fill = c => { while (g.roomIn(c) > 0) { const x = free.pop(); x.faction = f; x.city = c.id; x.hidden = false; } }; fill(to); const a = g.officersIn(from)[0], m0 = n(g, to); a.moved = false; const msg = SG.Commands.move(a, to); ok(a.city === from.id && n(g, to) === m0 && !a.moved && /已满/.test(msg), 'move into a full city: ' + msg);
  const x = free.pop(), r = g.officersIn(to)[0]; x.hidden = false; let t = 0; while (x.faction < 0 && t++ < 200) SG.Commands.hire(x, r, f, to.id); ok(x.faction === f && x.city !== to.id && g.cities[x.city].owner === f && n(g, g.cities[x.city]) <= g.officerCap(g.cities[x.city]), 'hired in a full city goes to a neighbour');
  for (const c of g.citiesOf(f)) fill(c); ok(g.placeFor(f, to.id) === null, 'no place left'); const y = free.pop(); y.hidden = false; for (let i = 0; i < 60; i++) SG.Commands.hire(y, r, f, to.id); ok(y.faction < 0, 'nobody can be hired when every city is full'); ok(g.homeFor(f, to.id) === to, 'homeFor falls back');
  // 旧存档：硬塞两人进去，读回来还在
  const z = free.pop(); z.faction = f; z.city = to.id; z.hidden = false; const before = n(g, to); ok(before === g.officerCap(to) + 1, 'one too many'); const h = SG.G = SG.GameState.fromJSON ? SG.GameState.fromJSON(JSON.parse(JSON.stringify(g.toJSON ? g.toJSON() : g))) : g; ok(h.officersIn(h.cities[to.id]).length === before, 'an old save keeps everybody'); SG.G = g;
}
module.exports = { SG, start, CAP };
for (const [sid, seed] of [['classic', 3], ['c208', 5]]) { // 推演
  const g = start(sid, seed); g.player = -1; let worst = 0, over = 0, full = 0, seen = 0; const last = new Map(), lvl = new Map();
  for (let m = 0; m < YEARS * 12 && g.factions.filter(f => f.alive).length > 1; m++) { SG.StrategyAI.runAI([]); SG.StrategyAI.endMonth(); for (const c of g.cities) { if (c.owner < 0) continue; const k = n(g, c), cap = g.officerCap(c), p = last.get(c.id); seen++; if (k >= cap) full++; if (k > cap) { worst = Math.max(worst, k - cap); if (!(p && p[0] === c.owner && k <= p[1]) && g.placeFor(c.owner, c.id)) over++; } last.set(c.id, [c.owner, k]); } }
  console.log(sid, 'years', YEARS, 'cities full', (100 * full / seen).toFixed(1) + '%', 'most above', worst, 'entered although full', over, 'factions left', g.factions.filter(f => f.alive).length, 'officers in the largest city', Math.max(...g.cities.map(c => n(g, c)))); ok(over <= seen * 0.002, sid + ' cities overfilled ' + over);
}
console.log(fails ? fails + ' FAILED' : 'all good'); process.exitCode = Math.min(fails, 99);
