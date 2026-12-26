'use strict';
/* ==========================================================================
   tests/sea.js — 海路与海寇（js/growth-sea.js；design-v4/growth2/IMPLEMENTATION.md「海路」）
   1 航线只走水面   2 贼巢都在水边   3 说的机会就是掷的机会   4 钱与货一笔不差   5 遇袭的三条路   6 剿、买路、坐大
   7 电脑诸侯也用船   8 旧存档与没有海港的人家
   用法：node tests/sea.js [节号 …]       约半分钟    退出码 = 失败数
   ========================================================================== */
const fs = require('fs'), path = require('path'), { load } = require('./v4-load.js'), only = process.argv.slice(2).filter(x => /^\d+$/.test(x)).map(Number);
let fails = 0, checks = 0; const ok = (c, m) => { checks++; if (!c) { fails++; if (fails < 40) console.log('  FAIL ' + m); } return !!c; }, eq = (a, b, m) => ok(a === b, m + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')'), near = (a, b, d, m) => ok(Math.abs(a - b) <= d, m + ' (got ' + a + ', want ' + b + ' ± ' + d + ')');
function section(n, name, fn) { if (only.length && !only.includes(n)) return; const t = Date.now(); console.log('== ' + n + ' ' + name); try { fn(); } catch (e) { fails++; console.log('  FAIL (threw) ' + String(e.stack || e).slice(0, 700)); } console.log('   ' + ((Date.now() - t) / 1000).toFixed(1) + ' s'); }
const SG = load({ v4: true, growth: true }), Gr = SG.Growth, T = SG.Trade, Sea = SG.Sea, Z = Sea.Z;
const neu = (who, sc, seed) => { SG.Random.seed(seed || 7); return (SG.G = SG.GameState.newGame(who, sc || 'classic')); }, month = () => { SG.StrategyAI.runAI([]); SG.StrategyAI.endMonth(); };
const MASK = JSON.parse(fs.readFileSync(path.join(__dirname, 'sea-mask.json'), 'utf8')), STRAITS = JSON.parse(fs.readFileSync(path.join(__dirname, '../design-v4/growth2/data/sea.json'), 'utf8')).straits;
const rowOf = new Map(); function wet(sc, x, y) { const m = MASK[sc], j = Math.floor((m.y1 - y) / m.r), i = Math.floor((x - m.x0) / m.r), id = sc + j; let r = rowOf.get(id); if (!r) { if (!m.rows[j]) return false; let s = 0; r = m.rows[j].split(' ').map(v => (s += parseInt(v, 36))); rowOf.set(id, r); } let k = 0; while (k < r.length && r[k] <= i) k++; return k % 2 === 1; }
const strait = (x, y) => STRAITS.some(s => Math.hypot(s[0] - x, s[1] - y) < 4.5);
// 一座有海港的家：两名商官、够用的金与货
function harbour(who, lv, seed, sc) { const g = neu(who || 'liuyao', sc, seed), f = g.player, F = Gr.fac(f); F.gold = 9000; const a = g.citiesOf(f).filter(Sea.port).sort((p, q) => Gr.level(q, 'port') - Gr.level(p, 'port'))[0]; if (lv) a.gr.b[Gr.BI.port] = lv; a.gr.st = 200; const l = g.generalsOf(f).filter(x => !g.isRuler(x)); for (const x of l.slice(0, 2)) { x.city = a.id; Gr.setJob(x, 'mer'); } return { g, f, F, a, gens: l }; }

section(1, 'routes only over water', () => {
  for (const [who, sc] of [['cao', 'classic'], ['cao', 'world']]) {
    const g = neu(who, sc), d = SG.SeaData[sc]; let n = 0, dry = 0, legs = 0; for (const [a, b, len, p] of d.legs) { legs++; let far = 0, was = 0; for (let i = 2; i < p.length; i += 2) { const L = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]), m = Math.max(1, Math.ceil(L / .4)); far += L; for (let j = 0; j <= m; j++) { const u = j / m, x = p[i - 2] + (p[i] - p[i - 2]) * u, y = p[i - 1] + (p[i + 1] - p[i - 1]) * u; n++; if (!wet(sc, x, y) && !strait(x, y)) { dry++; if (!was) { was = 1; ok(false, sc + ': ' + a + '–' + b + ' runs over land at ' + x.toFixed(1) + ',' + y.toFixed(1)); } } } } near(far, len, .6, sc + ': length of ' + a + '–' + b); }
    ok(dry === 0, sc + ': dry points ' + dry + ' of ' + n); ok(legs >= (sc === 'world' ? 150 : 15), sc + ': legs ' + legs); const ports = g.cities.filter(Sea.port); ok(ports.length >= (sc === 'world' ? 60 : 4), sc + ': harbour cities ' + ports.length);
    for (const a of ports) for (const b of ports) { const r = Sea.route(a.id, b.id); if (!r) continue; const q = Sea.route(b.id, a.id); if (Math.abs(q.len - r.len) > .01) { ok(false, sc + ': there and back differ ' + a.key + ' ' + b.key); break; } }
    const inland = g.cities.find(c => !Sea.port(c)); eq(Sea.route(inland.id, ports[0].id), null, sc + ': no route from inland ' + inland.key);
    for (const a of ports.slice(0, 12)) for (const b of ports.slice(0, 12)) { const r = Sea.route(a.id, b.id); if (r) { const l = r.line(), p = SG.mapPos(a), q = SG.mapPos(b); ok(Math.hypot(l[0][0] - p.x, l[0][1] - p.y) < 14 && Math.hypot(l[l.length - 1][0] - q.x, l[l.length - 1][1] - q.y) < 14, sc + ': the line joins ' + a.key + ' and ' + b.key); } }
  }
});

section(2, 'havens lie on the water, near a coast', () => {
  for (const sc of ['classic', 'world']) { neu('cao', sc); for (const k of Sea.havens()) { const h = Sea.haven(k); if (!ok(!!h && !!h.name && !!h.say, sc + ': haven ' + k + ' has a name and a story')) continue; ok(wet(sc, h.x, h.y), sc + ': ' + k + ' lies inland'); let land = false; for (let r = 1; r < 9 && !land; r++) for (let i = 0; i < 16; i++) if (!wet(sc, h.x + r * Math.cos(i * .393), h.y + r * Math.sin(i * .393))) land = true; ok(land, sc + ': ' + k + ' is far out at sea'); ok(SG.SeaData[sc].legs.length && [...Array(1)].every(() => true) && G2(sc, k), sc + ': no route passes ' + k); } eq(Sea.havens().every(k => !!Sea.HAVEN[k]), true, sc + ': every haven is described'); }
  function G2(sc, k) { const h = Sea.haven(k); return SG.SeaData[sc].legs.some(([, , , p]) => { for (let i = 0; i < p.length; i += 2) if (Math.hypot(p[i] - h.x, p[i + 1] - h.y) < h.r) return true; return false; }); }
});

section(3, 'the chance shown is the chance rolled', () => {
  for (const [ship, guard] of [[0, 0], [1, 0], [1, 1]]) {
    const { g, f, F, a, gens } = harbour('liuyao', 3); for (const k of Sea.havens()) g.growth.sea.h[k].s = 4; const t = T.goals(f, a, { way: 'sea' }).filter(x => x.sea.by.length).sort((p, q) => q.sea.P - p.sea.P)[0]; if (!ok(!!t, 'a sea trip past pirates')) return; const L = t.L, b = T.at(t.b), shown = Sea.trip(f, a, b, L, null, 1, { k: ship, g: guard }); let hit = 0; const n = 6000;
    for (let i = 0; i < n; i++) { const v = { id: 1000 + i, f, out: 1, q: 10, by: shown.sea.by }; let h = Sea.strike(v); if (!h) { v.out = 0; v.q2 = 10; h = Sea.strike(v); } if (h) hit++; }
    near(hit / n, shown.sea.P, .02, 'round trip ship ' + ship + ' guard ' + guard); const r = T.send(f, { a: a.id, b: b.id, L, gen: gens[0], sea: { k: ship, g: guard } }); if (ok(r.ok, 'sent ' + r.why)) { eq(JSON.stringify(r.van.by), JSON.stringify(shown.sea.by), 'the ship carries the shown chances'); near(Sea.danger(r.van), shown.sea.P, .001, 'the map shows the same chance'); }
  }
  // 迎战的胜算
  const { g, f, F, a, gens } = harbour('liuyao', 3); for (const guard of [0, 1]) { const w = { p: 0, n: 0 }; let p; for (let i = 0; i < 3000; i++) { const v = { id: 5000 + i, f, a: a.id, b: a.id === 0 ? 1 : T.goals(f, a, { way: 'sea' })[0].b, src: a.id, k: 0, v: 3, out: 1, q: 20, sk: 0, gd: guard, by: [], hit: { h: 'yongdong', n: 2 } }; g.growth.sea.h.yongdong.s = 2; p = Sea.choices(v)[0].p; w.n++; if (Sea.resolve(v, 'fight').ok) w.p++; if (i > 1500 && !guard) break; } near(w.p / w.n, p, .035, 'fight with guard ' + guard); } void F; void gens;
});

section(4, 'goods and gold add up', () => {
  for (const k of [0, 1]) for (const guard of [0, 1, 2]) {
    const { g, f, F, a, gens } = harbour('liuyao', 3); const x = gens[2]; if (guard === 2) { x.city = a.id; x.moved = false; x.war = 80; Gr.setJob(x, null); } for (const h of Sea.havens()) g.growth.sea.h[h].q = 99999; const L = T.loads(f, a)[0], t = T.goals(f, a, { way: 'sea', loads: [L] })[0], st0 = g.cities[L.from].gr.st, g0 = F.gold, b = T.at(t.b);
    const r = T.send(f, { a: a.id, b: t.b, L, gen: gens[0], sea: { k, g: guard, gen: guard === 2 ? x : null } }); if (!ok(r.ok, 'sent: ' + r.why)) continue; const v = r.van; near(g0 - F.gold, r.trip.cost, .01, 'the price shown is the price paid (ship ' + k + ', guard ' + guard + ')'); near(st0 - g.cities[L.from].gr.st, r.trip.L.own, .06, 'the goods leave the store'); ok(v.q === Sea.load(a, k) || v.q === r.trip.L.own, 'the hold is as large as shown');
    if (guard === 2) { ok(x.away && x.away.until === g.monthIndex + 2 * v.mon, 'the officer is away for the voyage'); ok(!Sea.mates(f, a).includes(x), 'and cannot sail twice'); }
    let g1 = F.gold; T.arrive(v, null); near(F.gold - g1, v.got - v.buy, 1.01, 'sale and purchase abroad'); ok(v.got > 0 && !v.out, 'sold abroad for ' + v.got); if (guard === 0) near(v.got, r.trip.rev, r.trip.rev * .35, 'the sale is near the forecast'); g1 = F.gold; T.arrive(v, null); ok(v.done === 1, 'home again'); const home = (g.growth.home || []).filter(h => h.f === f); ok(home.length === 1 || F.gold > g1, 'the return cargo is at home'); if (home[0]) { const o = T.homeOffers()[0], g2 = F.gold, n = T.settle(home[0].id, false); ok(n.ok !== false, 'the return cargo is sold'); near(F.gold - g2, o.gold, 1.01, 'at the price offered'); eq(n.gold, o.gold, 'and the report says so'); } T.sweepVans(); ok(!T.vans(f).includes(v), 'the voyage is over'); void b;
  }
  const { f, a } = harbour('liuyao', 3); ok(Sea.load(a, 1) >= T.load(a) * 1.9, 'a great ship carries clearly more than a caravan: ' + Sea.load(a, 1) + ' / ' + T.load(a)); void f;
});

section(5, 'three ways out of an attack', () => {
  for (const id of ['fight', 'drop', 'pay']) for (let seed = 1; seed < 9; seed++) {
    const { g, f, F, a, gens } = harbour('liuyao', 2, seed), t = T.goals(f, a, { way: 'sea' }).find(x => x.sea.by.length), r = T.send(f, { a: a.id, b: t.b, L: t.L, gen: gens[0], sea: { k: 0, g: seed % 2 } }), v = r.van, hk = v.by[0][0]; v.by = [[hk, 1]]; v.left = 1; g.growth.sea.h[hk].s = 2.5; const rep0 = [];
    const ctx = { g, growth: {} }; void ctx; void rep0; month(); if (!v.hit) { ok(false, 'pirates struck'); continue; } eq(Sea.waiting().length, 1, 'the ship waits for a decision'); ok(v.out === 1 && !v.done, 'nothing is lost before the decision'); const c = Sea.cargo(v), l = Sea.choices(v), o = l.find(y => y.id === id), g0 = F.gold, s0 = g.growth.sea.h[hk].s; eq(l.filter(y => y.rec).length, 1, 'one choice is advised'); const res = Sea.answer(v.id, id); eq(res.id, id, 'the choice is carried out'); eq(Sea.waiting().length, 0, 'the matter is settled');
    if (id === 'pay') { near(res.gold, -o.pay, .01, 'tribute as shown'); ok(v.got > 0, 'the cargo arrives'); near(F.gold, g0 - o.pay + v.got - v.buy, 1.01, 'gold after paying'); ok(g.growth.sea.h[hk].s > s0, 'pirates grow on tribute'); }
    if (id === 'drop') { near(o.keep, 1 - Z.ship[0].drop, .001, 'share kept as shown'); near(res.lost, c.gold * Z.ship[0].drop, 1, 'loss as shown'); near(F.gold, g0 + v.got - v.buy, 1.01, 'gold after dropping cargo'); }
    if (id === 'fight') { if (res.ok) { near(res.gold, o.gold, .01, 'prize as shown'); ok(g.growth.sea.h[hk].s < s0, 'beaten pirates are weaker'); ok(v.got > 0, 'cargo saved'); } else { eq(v.got, 0, 'all is lost'); near(F.gold, g0, 1.01, 'no other loss'); } }
    ok(!v.out, 'the ship turns home');
  }
  // 不答：下个月商官照最合算的办
  const { g, f, a, gens } = harbour('liuyao', 2, 3), t = T.goals(f, a, { way: 'sea' }).find(x => x.sea.by.length), v = T.send(f, { a: a.id, b: t.b, L: t.L, gen: gens[0], sea: { k: 0, g: 0 } }).van; v.by = [[v.by[0][0], 1]]; v.left = 1; month(); ok(!!v.hit, 'attacked'); month(); ok(!v.hit && !v.out, 'an unanswered attack settles itself after a month'); void g;
});

section(6, 'clear, pay, grow', () => {
  const { g, f, F, a } = harbour('liuyao', 2), k = 'yongdong', h = g.growth.sea.h[k]; h.s = 2.4; h.l = 100; delete h.q; eq(Sea.level(k), 3, 'level'); const gens = g.generalsOf(f); for (const x of gens) x.troops = 100; ok(!!Sea.clearWhy(f, k), 'too few men: refused'); eq(Sea.clear(f, k).ok, false, 'and nothing happens'); for (const x of gens) { x.city = a.id; x.troops = 5000; x.moved = false; }
  const p = Sea.party(f, k); ok(p.ok && p.men >= Sea.need(3), 'party of ' + p.men); const g0 = F.gold, m0 = p.gens.reduce((s, x) => s + x.troops, 0), r = Sea.clear(f, k); ok(r.ok, 'cleared'); eq(F.gold - g0, r.gold, 'loot'); eq(r.gold, Z.loot[0] + Z.loot[1] * 3 + 80, 'loot as shown'); eq(m0 - p.gens.reduce((s, x) => s + x.troops, 0), r.lost, 'losses'); eq(Sea.level(k), 0, 'quiet'); ok(p.gens.every(x => x.moved), 'the officers are spent'); ok(!Sea.route(a.id, T.goals(f, a, { way: 'sea' })[0].b) || !Sea.odds(f, a.id, T.goals(f, a, { way: 'sea' })[0].b, 0, 0).by.some(b => b[0] === k), 'no danger from a cleared haven');
  eq(g.growth.sea.h[k].q, g.monthIndex + Z.calm, 'calm for as long as shown'); g.growth.sea.h[k].q = g.monthIndex + 1; month(); ok(Sea.level(k) === 1, 'pirates gather again after ' + Z.calm + ' months: ' + Sea.level(k)); g.growth.sea.h[k].s = 2.4; const g1 = F.gold, n = Sea.tollGold(k), q = Sea.pay(f, k); ok(q.ok, 'paid ' + q.why); near(g1 - F.gold, n, .01, 'tribute as shown'); eq(Sea.paid(f, k), Z.toll[2], 'for a year'); eq(Sea.strike({ id: 5, f, out: 1, q: 9, by: [[k, 1]] }), null, 'paid pirates leave our ships alone'); eq(Sea.strike({ id: 5, f: f + 1, out: 1, q: 9, by: [[k, 1]] }), k, 'but not those of others'); eq(Sea.pay(f, k).ok, false, 'no paying twice');
  const s0 = g.growth.sea.h.haixia.s = 1; delete g.growth.sea.h.haixia.q; for (let i = 0; i < 36; i++) month(); const s1 = g.growth.sea.h.haixia; ok(s1.q || s1.s > s0 + .5, 'ignored pirates grow: ' + s1.s);
});

section(7, 'computer rulers use ships', () => {
  for (const [who, sc, y] of [['liubei', 'classic', 8], ['cao', 'world', 2]]) { const g = neu(who, sc, 5), s0 = Object.assign({}, Sea.stats), by = new Set(); let least = 0; for (let i = 0; i < y * 12; i++) { month(); for (const v of g.growth.van || []) if (v.w && v.f !== g.player) by.add(v.f); for (const f of g.factions) { const F = f.alive && Gr.fac(f.id); if (F && F.gold < least) least = F.gold; } } const d = {}; for (const k in s0) d[k] = Sea.stats[k] - s0[k]; ok(d.sent >= 8, sc + ': ships sent ' + d.sent); ok(by.size >= 2, sc + ': rulers with ships ' + by.size); ok(d.hits >= 1, sc + ': attacks ' + d.hits); ok(least >= 0, sc + ': no purse below zero ' + least); ok(!(g.growth.van || []).some(v => v.hit && v.f !== g.player), sc + ': rivals never wait for a decision'); if (sc === 'classic') ok(d.clears >= 1, 'rivals clear havens: ' + d.clears); }
});

section(8, 'old saves, and realms without a harbour', () => {
  for (const [who, sc] of [['liuyao', 'classic'], ['cao', 'world']]) { const g = neu(who, sc); for (let i = 0; i < 8; i++) month(); const o = JSON.parse(JSON.stringify(g.toJSON())); delete (o.growth || o.g || {}).sea; const n = (SG.G = SG.GameState.fromJSON(o)); ok(n.growth.sea && Object.keys(n.growth.sea.h).length === Object.keys(SG.SeaData[sc].havens).length, sc + ': an old save gets its havens'); for (let i = 0; i < 4; i++) month(); const a = JSON.stringify(n.toJSON()); ok(!/NaN|Infinity/.test(a), sc + ': plays on'); SG.G = SG.GameState.fromJSON(JSON.parse(a)); eq(JSON.stringify(SG.G.toJSON()), a, sc + ': saves the same twice'); }
  const { g, f, a, gens } = harbour('liuyao', 2), t = T.goals(f, a, { way: 'sea' })[0]; T.send(f, { a: a.id, b: t.b, L: t.L, gen: gens[0], sea: { k: 0, g: 0 } }); const h = (SG.G = SG.GameState.fromJSON(JSON.parse(JSON.stringify(g.toJSON())))); eq(T.vans(f).length, 1, 'a ship at sea survives saving'); for (let i = 0; i < 6; i++) { month(); for (const v of Sea.waiting()) Sea.answer(v.id, 'drop'); } eq(T.vans(f).filter(v => v.w).length, 0, 'and comes home'); void h;
  const m = neu('mateng', 'classic'), F = m.player; ok(!m.citiesOf(F).some(Sea.port), 'Ma Teng has no harbour'); const A = T.advise(F); ok(!A.best.concat(A.open).some(x => x.sea || x.b >= 1000), 'no sea in the advice of an inland realm'); eq(Sea.waiting().length, 0, 'nothing to decide'); ok(m.citiesOf(F).every(c => !Sea.kinds || T.goals(F, c, { way: 'sea' }).length === 0), 'no sea goals inland');
});

console.log(fails ? fails + ' FAILED of ' + checks + ' checks' : 'ALL OK — ' + checks + ' checks'); process.exit(Math.min(fails, 99));
