'use strict';
/* ==========================================================================
   tests/march.js — 大地图上行军的人马（js/march-map.js）里不碰画面的部分
   1 队伍怎么排   2 路怎么接   3 骑谁的马、带什么兵   4 诸侯的行动记下来而不改一丝规则   5 城头的旗等人进城才换   6 照片齐不齐
   用法：node tests/march.js [节号 …]      几秒钟    退出码 = 失败数
   ========================================================================== */
const fs = require('fs'), path = require('path'), vm = require('vm'), { load } = require('./v4-load.js'), only = process.argv.slice(2).filter(x => /^\d+$/.test(x)).map(Number);
let fails = 0, checks = 0; const ok = (c, m) => { checks++; if (!c) { fails++; if (fails < 40) console.log('  FAIL ' + m); } return !!c; }, eq = (a, b, m) => ok(a === b, m + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')');
function section(n, name, fn) { if (only.length && !only.includes(n)) return; console.log('== ' + n + ' ' + name); try { fn(); } catch (e) { fails++; console.log('  FAIL (threw) ' + String(e.stack || e).slice(0, 700)); } }
const game = march => { const SG = load({ v4: true, growth: true, extra: march ? ['march-map.js'] : [] }); SG.Random.seed(11); SG.G = SG.GameState.newGame('liubei', 'classic'); return SG; };
const A = game(true), M = A.MarchMap, men = (n, war, name) => ({ name: name || '某' + n, war: war || 60, intel: 50, troops: n });

section(1, 'how a column is put together', () => {
  for (const gens of [[men(500)], [men(3000), men(2000, 80)], Array.from({ length: 12 }, (_, i) => men(4000 + i * 100, 50 + i * 4))]) {
    const c = M.column(gens, { ram: 1, carts: 2 }), big = c.U.filter(u => u.big), foot = c.U.filter(u => !u.big && !/ram|cart/.test(u.k)); ok(c.U[0].big && c.U[0].b === 0, 'the leader rides in front'); eq(big.length, Math.min(6, gens.length), 'the first six generals can be seen'); ok(foot.length >= 3 && foot.length <= 40, foot.length + ' men');
    ok(c.U.filter(u => u.k === 'ram')[0].b > Math.max(...foot.map(u => u.b)), 'the ram behind the men'); ok(c.long >= Math.max(...c.U.map(u => u.b)), 'the length covers everybody'); eq(c.men, gens.reduce((a, x) => a + x.troops, 0), 'men'); for (const r of new Set(foot.map(u => u.r))) { const g = big.find(u => u.r === r); if (g) ok(foot.filter(u => u.r === r).every(u => u.b > g.b), 'men follow their own general'); }
  }
  let last = 0; for (const n of [1000, 4000, 9000, 16000]) { const l = M.column([men(n)], {}).long; ok(l > last, 'more men, a longer column: ' + n); last = l; } eq(JSON.stringify(M.column([men(5000)], {})), JSON.stringify(M.column([men(5000)], {})), 'the same each time');
  const v = M.column([], { carts: 3, guard: 1 }); eq(v.U.filter(u => u.k === 'cart').length, 3, 'a supply train of carts'); ok(v.U.filter(u => u.k === 'spear').length >= 3, 'with guards');
});

section(2, 'roads joined end to end', () => {
  const P = [[0, 0], [10, 0], [10, 10], [30, 10]], land = { roads: { '0-1': [[0, 0], [5, .5], [10, 0]], '1-2': [[10, 10], [10, 5], [10, 0]] }, lanes: { '2-3': [[10, 10], [20, 12], [30, 10]] } }, R = M.route(land, [0, 1, 2, 3], i => P[i]);
  eq(R.P[0].join(), '0,0', 'from the first city'); eq(R.P[R.P.length - 1].join(), '30,10', 'to the last'); eq(R.S.length, R.P.length - 1, 'land or water for each piece'); ok(!R.S[0] && R.S[R.S.length - 1], 'a road, then a sea lane'); ok(R.D.every((d, i) => !i || d > R.D[i - 1]), 'no step back');
  const B = M.route(land, [2, 1], i => P[i]); eq(B.P[0].join(), '10,10', 'the other way round too'); const q = M.spot(R, 2); ok(q[2] > .9 && Math.abs(Math.hypot(q[2], q[3]) - 1) < 1e-6, 'facing along the road'); for (let s = -1; s < R.all + 1; s += .37) { const p = M.spot(R, s); ok(p.slice(0, 4).every(Number.isFinite), 'everywhere on the road ' + s); }
  const none = M.route({ roads: {}, lanes: {} }, [0, 3], i => P[i]); eq(none.P.length, 2, 'no road drawn: straight across');
});

section(3, 'bodies and troops', () => {
  for (const x of A.G.generals.slice(0, 400)) { ok(M.OWN.includes(M.bodyOf(x)), x.name + ' has a body'); ok(['horse', 'spear', 'shield', 'bow'].includes(M.kindOf(x)), x.name + ' leads troops we can draw'); } for (const k in M.AS) ok(M.OWN.includes(M.AS[k]), k);
});

section(4, 'the wars of the others are written down and nothing else changes', () => {
  const B = game(false), pic = S => { const g = S.G; return JSON.stringify([g.year, g.month, g.cities.map(c => [c.owner, c.gold, c.food, c.population]), g.generals.map(x => [x.city, x.faction, x.troops, x.dead ? 1 : 0, x.exp | 0])]); };
  A.Random.seed(5); B.Random.seed(5); let wars = 0, moves = 0, won = 0; for (let i = 0; i < 14; i++) { const n1 = [], n2 = []; A.StrategyAI.runAI(n1); const P = M.plan; for (const r of P) { ok(r.path && r.path.length > 1, 'a way to go'); if (r.k === 'war') { wars++; ok(r.col.U.length >= 3 && r.was.a > 0 && r.left.a <= r.was.a, 'an army with losses'); if (r.won) won++; } else moves++; } ok(P.length <= 15, 'never too many at once'); A.StrategyAI.endMonth(); B.StrategyAI.runAI(n2); B.StrategyAI.endMonth(); eq(n1.join(), n2.join(), 'the same news in month ' + i); if (!eq(pic(A), pic(B), 'the same world in month ' + i)) break; }
  ok(wars > 3 && moves > 3 && won > 0, wars + ' wars, ' + won + ' won, ' + moves + ' other marches'); ok(!/_was|_march/.test(JSON.stringify(A.G)), 'nothing of it in the saved game');
});

section(5, 'the flag waits for the army', () => {
  const S = game(true), m = S.MarchMap, g = S.G, c = g.cities.find(x => x.owner >= 0 && x.owner !== g.player && x.links.some(i => g.cities[i].owner >= 0 && g.cities[i].owner !== x.owner && g.cities[i].owner !== g.player)), t = g.cities[c.links.find(i => g.cities[i].owner >= 0 && g.cities[i].owner !== c.owner && g.cities[i].owner !== g.player)], was = t.owner;
  m.watch(() => { const s = S.Conquest.prepare(c.owner, c, t, g.officersIn(c).slice(0, 3), 100, 0); S.Conquest.autoResolve(s); s.attackerWon = true; S.Conquest.apply(s); }); eq(t.owner, c.owner, 'taken'); eq(m.ownerOf(t), was, 'the old flag still flies'); eq(m.ownerOf(c), c.owner, 'others as they are'); m.clear(); eq(m.ownerOf(t), c.owner, 'afterwards the new one');
  const s2 = S.Conquest.prepare(c.owner, c, t, [], 0, 0); eq(m.rec.length, 0, 'the player\'s own orders are not replayed'); ok(!!s2, '');
});

section(6, 'the photographs', () => {
  const st = {}, dir = path.join(__dirname, '../art/land'), ctx = { SG: { Land: { put: (k, v) => { st[k] = v; } } } }; for (const f of ['march.js', 'march-g.js']) vm.runInNewContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx);
  const a = st['march-at'], g = st['march-g-at']; eq(a.f, 8, 'eight steps'); eq(g.f, 6, 'six for the generals'); for (const k of ['spear', 'shield', 'bow', 'horse', 'ram', 'cart']) ok(a.at[k] && a.at[k].length === 40 && a.at[k].every(z => z && z[0] + z[2] <= 2048 && z[1] + z[3] <= a.h), k); for (const k of M.OWN) ok(g.at[k] && g.at[k].length === 30 && g.at[k].every(z => z && z[1] + z[3] <= g.h), k); for (const k of ['march', 'march-d', 'march-g', 'march-g-d']) ok(/^data:image\/webp/.test(st[k]), k); ok(a.h <= 4096 && g.h <= 4096, 'small enough for every graphics card');
});

console.log(checks + ' checks, ' + (fails ? fails + ' FAILED' : 'all right')); process.exit(Math.min(fails, 99));
