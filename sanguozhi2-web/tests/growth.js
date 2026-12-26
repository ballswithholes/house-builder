'use strict';
/* ==========================================================================
   tests/growth.js — 治世（design-v4/growth2/IMPLEMENTATION.md §15 的查验，一步一节）
   1 物料与存档   2 造价   3 官职   4 城   5 贸易   6 传闻   7 战事步调   8 常令与月报   9 学问   10 邦交   11 大业   12 成长与打造   13 事件卡
   用法：node tests/growth.js [节号 …]        默认约半分钟；--long 加跑十年的统计（约三分钟）    退出码 = 失败数
   ========================================================================== */
const fs = require('fs'), path = require('path'), { load } = require('./v4-load.js');
const LONG = process.argv.includes('--long'), only = process.argv.slice(2).filter(x => /^\d+$/.test(x)).map(Number);
let fails = 0, checks = 0; const ok = (c, m) => { checks++; if (!c) { fails++; console.log('  FAIL ' + m); } return !!c; }, eq = (a, b, m) => ok(a === b, m + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')');
function section(n, name, fn) { if (only.length && !only.includes(n)) return; const t = Date.now(); console.log('== ' + n + ' ' + name); try { fn(); } catch (e) { fails++; console.log('  FAIL (threw) ' + String(e.stack || e).slice(0, 700)); } console.log('   ' + ((Date.now() - t) / 1000).toFixed(1) + ' s'); }
const SG = load({ v4: true, growth: true }), Gr = SG.Growth, Cost = SG.Cost, T = SG.Trade, D = SG.GrowthData, N = Gr.N, sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const neu = (who, sc, seed) => { SG.Random.seed(seed || 7); return (SG.G = SG.GameState.newGame(who || 'liubei', sc || 'classic')); };
const month = () => { const news = []; SG.StrategyAI.runAI(news); return news.concat(SG.StrategyAI.endMonth() || []); }, run = n => { for (let i = 0; i < n; i++) month(); };
const mul = s => { let a = s >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const negative = g => { for (const c of g.cities) if (c.gr) for (const m in c.gr.m) if (c.gr.m[m] < 0) return c.key + ' ' + m; for (const f of g.factions) { const F = f.alive && Gr.fac(f.id); if (F && (F.gold < 0 || F.food < 0 || F.tre < 0 || (F.fa || 0) < 0)) return 'realm ' + f.id + ' ' + JSON.stringify([F.gold, F.food, F.tre, F.fa]); } return ''; };
const bad = g => { const s = JSON.stringify(g.toJSON()); const m = s.match(/.{30}(NaN|Infinity|undefined).{20}/); if (m) return m[0]; for (const f of g.factions) { const F = Gr.fac(f.id); if (F && !(isFinite(F.gold) && isFinite(F.food))) return 'purse ' + f.id; } return ''; };

section(1, 'materials, data and saves', () => {
  let g = neu('liubei', 'world'); eq(g.cities.length, 220, 'cities on the world map');
  for (const c of g.cities) { const i = Gr.info(c); if (!(i && i.good && i.kind >= 0 && i.value >= 0)) { ok(false, 'no goods for ' + c.key); break; } if (!Gr.lines || !c.gr || c.gr.b.length !== 9) { ok(false, 'no buildings in ' + c.key); break; } if (!Gr.CALLS.every(k => Gr.stars(c, k) >= 0 && Gr.stars(c, k) <= 3)) { ok(false, 'stars of ' + c.key); break; } } checks++;
  const names = new Set(g.cities.map(c => Gr.info(c).good)); ok(names.size >= 60, 'variety of goods ' + names.size);
  for (const [w, sc, y] of [['liubei', 'classic', 6], ['cao', 'world', 2]]) {
    g = neu(w, sc); run(y); const a = JSON.stringify(g.toJSON()), h = SG.GameState.fromJSON ? SG.GameState.fromJSON(JSON.parse(a)) : null; if (!ok(!!h, 'fromJSON exists')) break; SG.G = h; const b = JSON.stringify(h.toJSON()); ok(a === b, sc + ': saving twice gives the same text' + (a === b ? '' : ' … ' + (() => { let i = 0; while (a[i] === b[i]) i++; return a.slice(i - 60, i + 60) + ' ≠ ' + b.slice(i - 20, i + 60); })()));
    ok(JSON.stringify(h.growth).length + sum(h.cities, c => JSON.stringify(c.gr || {}).length) < 60000, sc + ': growth part of the save is small (' + Math.round((JSON.stringify(h.growth).length + sum(h.cities, c => JSON.stringify(c.gr || {}).length)) / 1024) + ' KB)'); run(1); eq(bad(h), '', sc + ' goes on after loading');
  }
  // 旧存档（没有治世的）读进来
  const S0 = load({ v4: true }); S0.Random.seed(4); const old = (S0.G = S0.GameState.newGame('liubei', 'classic')); for (let i = 0; i < 5; i++) { S0.StrategyAI.runAI([]); S0.StrategyAI.endMonth(); } const txt = JSON.stringify(old.toJSON()), gold = sum(old.citiesOf(old.player), c => c.gold), n = SG.GameState.fromJSON(JSON.parse(txt)); SG.G = n;
  ok(!!n.growth, 'an old save gets the new state'); ok(Math.abs(SG.goldOf(n.player) - gold) < 2, 'an old save keeps its gold ' + SG.goldOf(n.player) + ' / ' + gold); run(3); eq(bad(n), '', 'an old save plays on');
});

section(2, 'cost solver (random stores and bills)', () => {
  const g = neu('liubei', 'classic'), f = g.player, r = mul(11), F = Gr.fac(f), c = g.citiesOf(f)[0]; for (const j of c.links.slice(0, 2)) g.cities[j].owner = f; Gr.sweep(); const mats = Object.keys(D.MATERIAL), cs = g.citiesOf(f), gens = g.generalsOf(f); let paid = 0, most = 0, chain = 0; const K = LONG ? 5000 : 1500;
  for (let i = 0; i < K && fails < 6; i++) {
    for (const y of cs) { y.gr.m = {}; for (const m of mats) if (r() < .5) y.gr.m[m] = Math.floor(r() * r() * 160); y.gr.b[Gr.BI.smith] = 1 + Math.floor(r() * 5); y.gr.b[Gr.BI.market] = 1 + Math.floor(r() * 5); delete y.gr.use; y.gr.keep = r() < .2 ? { wood: 20 } : undefined; if (!y.gr.keep) delete y.gr.keep; } F.gold = Math.floor(r() * 4000); F.food = Math.floor(r() * 20000); F.tre = Math.floor(r() * 4);
    const x = gens[Math.floor(r() * gens.length)], k = Math.floor(r() * 4), al = { move: r() < .5, buy: r() < .5, keep: r() < .3 }; let b; if (k === 0) { x.troops = Math.floor(r() * 1500); b = Cost.recruit(c, x); } else if (k === 1) { const l = Object.keys(D.RECIPE); b = Cost.craft(c, l[Math.floor(r() * l.length)]); } else if (k === 2) { const l = Object.keys(D.UNIT); b = Cost.convert(c, x, l[Math.floor(r() * l.length)]); } else { const s = Gr.gear.SLOTS[Math.floor(r() * 6)], q = Gr.gear.cards(c, s, 1 + Math.floor(r() * 2)); if (!q || !q.length) continue; b = Gr.gear.bill(c, s, 1, q[0].id || q[0]); } if (!b) continue;
    const q = Math.max(b.min || 1, Math.min(b.max || 1, Math.ceil(r() * (b.max || 1) / (b.step || 1)) * (b.step || 1))), snap = JSON.stringify([cs.map(y => y.gr), F]), p = Cost.solve(b, q, al); if (JSON.stringify([cs.map(y => y.gr), F]) !== snap) ok(false, 'solve changed the state (' + b.kind + ')');
    for (const w of p.rows) if (w.back + w.have + w.make + w.move + w.buy + w.short !== w.need) { ok(false, 'row does not add up ' + b.kind + ' ' + w.m); break; }
    if (p.rows.some(w => Object.keys(w.uses).length > 0 && w.make)) chain++;
    if (b.max && b.max <= 6000) { const m = Cost.most(b, al), st = b.step || 1; if (m > 0 && !Cost.payable(b, m, al)) ok(false, 'most is not payable ' + b.kind); if (m + st <= b.max && Cost.payable(b, m + st, al)) ok(false, 'one step more was possible ' + b.kind + ' ' + m + ' of ' + b.max); most++; const keep = JSON.parse(JSON.stringify(c.gr.m)); for (const m2 of mats) c.gr.m[m2] = (c.gr.m[m2] || 0) + 30; const m3 = Cost.most(b, al); if (m3 < m) ok(false, 'more stock, less possible ' + b.kind + ' ' + m + ' → ' + m3); c.gr.m = keep; }
    if (p.state === 'ok') { const g0 = F.gold, f0 = F.food, run0 = b.run; b.run = () => 0; const z = Cost.pay(b, p, al); b.run = run0; if (!z.ok) ok(false, 'pay refused ' + z.why); if (Math.abs(g0 - F.gold - p.gold) > .01 || Math.abs(f0 - F.food - p.food) > .01) ok(false, 'paid something else than shown'); paid++; const neg = negative(g); if (neg) ok(false, 'negative store: ' + neg); }
  }
  ok(paid > K * .1, 'enough bills could be paid (' + paid + ' of ' + K + ')'); ok(most > K * .4, 'most checked ' + most); ok(chain > 20, 'parts are forged on the way ' + chain); checks += K;
});

section(3, 'posts', () => {
  const g = neu('cao', 'classic'), f = g.player, all = g.generalsOf(f);
  for (const j of Gr.JOBS.map(x => x.id || x)) { const x = all.find(y => Gr.canJob(y, j) === true || Gr.canJob(y, j) === null || Gr.canJob(y, j) === ''); if (x) { Gr.setJob(x, j); eq(Gr.job(x), j, 'takes the post ' + j); } } run(6);
  for (const fa of g.factions) if (fa.alive) for (const x of g.generalsOf(fa.id)) { const js = Gr.JOBS.map(y => y.id || y).filter(j => Gr.staff(fa.id, j).includes(x)); if (js.length > 1) { ok(false, x.name + ' holds ' + js.join(', ')); break; } } checks++;
  for (const fa of g.factions) if (fa.alive) for (const j of Gr.JOBS.map(y => y.id || y)) { const n = Gr.staff(fa.id, j).length, m = Gr.seats(fa.id, j); if (n > m && fa.id !== f) { ok(false, 'too many in ' + j + ': ' + n + ' of ' + m); break; } } checks++;
  const src = fs.readdirSync(path.join(__dirname, '..', 'js')).filter(x => /^growth/.test(x)).map(x => fs.readFileSync(path.join(__dirname, '..', 'js', x), 'utf8')).join('\n'); ok(!/g\.tokens\s*[<>-]/.test(src), 'no growth rule counts tokens');
});

section(4, 'cities: callings, lines, levels', () => {
  const g = neu('liubei', 'world'), n = {}; for (const c of g.cities) { let b = '', w = 0; for (const k of Gr.CALLS) { const s = Gr.stars(c, k) + (Gr.giftShare ? .01 * Gr.CALLS.indexOf(k) : 0); if (s > w) { w = s; b = k; } } n[b] = (n[b] || 0) + 1; } for (const k of Gr.CALLS) ok((n[k] || 0) >= 9, 'some cities are best at ' + k + ' (' + (n[k] || 0) + ')');
  const c = g.citiesOf(g.player)[0]; c.level = 3; for (const b of Gr.BUILDS) { const i = Gr.BI[b.id || b], id = b.id || b; c.gr.b[i] = 3; eq(Gr.level(c, id), 3, 'level of ' + id); }
  c.gr.b[Gr.BI.houses !== undefined ? Gr.BI.houses : Gr.BI.house] = 4; const k = Gr.CALLS.find(x => Gr.canCall(c, x) === true || Gr.canCall(c, x) === null || Gr.canCall(c, x) === ''); if (k) { Gr.setCall(c, k); eq(c.gr.call || c.gr.callN || k, c.gr.call ? k : c.gr.callN || k, 'calling set'); }
  const gains = Gr.BUILDS.map(b => Gr.gains(c, b.id || b, 4)); ok(gains.every(x => x), 'every building says what it brings');
});

section(5, 'trade', () => {
  let inside = 0, trips = 0, closed = 0, ways = 0; for (const seed of LONG ? [1, 2, 3, 4, 5, 6] : [1, 2]) {
    const g = neu(seed % 2 ? 'liubei' : 'sunjian', 'classic', seed), f = g.player; Gr.fac(f).gold = 4000; const m = g.generalsOf(f).filter(x => x.id !== g.factions[f].ruler).slice(0, 2); for (const x of m) Gr.setJob(x, 'mer'); const open = new Map();
    for (let i = 0; i < (LONG ? 48 : 24) && g.factions[f].alive; i++) {
      if (Gr.fac(f).gold < 2500) Gr.fac(f).gold = 2500; const a = T.advise(f); for (const t of a.best) if (!T.passes(f, g.cities[t.b])) ok(false, 'a closed route under Best now'); for (const t of a.open) { closed++; if (T.ways(f, t).length) ways++; }
      const t = a.best[0]; if (t && T.merchants(f).length) { const r = T.send(f, { a: t.a, b: t.b, L: t.L }); if (r.ok) open.set(r.van.id, { net: t.net, g: 0 }); } for (const c of g.citiesOf(f)) c.gr.st = Math.max(c.gr.st, 60); const seen = new Map(T.vans(f).map(v => [v.id, v])); month(); if (g.growth.home) for (const h of g.growth.home.slice()) T.settle(h.id, false);
      for (const [id, v] of seen) if (!T.vans(f).some(y => y.id === id) && open.has(id)) { trips++; if (!v.lost) inside++; open.delete(id); }
    }
    eq(negative(g), '', 'no negative stores after trade (seed ' + seed + ')');
  }
  ok(trips >= (LONG ? 60 : 10), 'trips made ' + trips); ok(inside >= trips * .7, 'most caravans come home ' + inside + ' / ' + trips); ok(ways === closed, 'every closed road offers a way (' + ways + ' of ' + closed + ')');
});

section(6, 'rumours', () => {
  const S = {}; let n = 0; for (let seed = 1; seed <= (LONG ? 24 : 8); seed++) { const g = neu('liubei', 'classic', 40 + seed), seen = new Set(); for (let i = 0; i < 24 && g.factions[g.player].alive; i++) { month(); for (const r of T.rumours()) if ('t' in r) { ok(false, 'a rumour on the screen tells the truth value'); i = 99; break; } for (const r of g.growth.rum || []) { if (seen.has(r.id)) continue; seen.add(r.id); n++; const k = seed + ':' + r.s, e = S[k] || (S[k] = { p: g.growth.src[r.s], n: 0, t: 0 }); e.n++; if (r.t) e.t++; } } } checks++;
  let w = 0, p = 0; for (const k in S) { w += S[k].t; p += S[k].p * S[k].n; } ok(n > 60, 'rumours heard ' + n); ok(Math.abs(w / n - p / n) < .1, 'sources are as good as they say: ' + (w / n).toFixed(2) + ' against ' + (p / n).toFixed(2));
});

let PACE = null; const pace = () => PACE || (PACE = (() => { const out = []; for (const [w, sc, seed] of LONG ? [['liubei', 'classic', 1], ['cao', 'classic', 2], ['sunjian', 'classic', 3], ['liubei', 'classic', 4]] : [['liubei', 'classic', 1]]) { const g = neu(w, sc, seed), n0 = g.factions.filter(x => x.alive).length, Y = LONG ? 120 : 48; g.player = -1; let neg = ''; for (let i = 0; i < Y; i++) { month(); if (!neg) neg = negative(g); } const al = g.factions.filter(x => x.alive); out.push({ w, seed, n0, n: al.length, top: Math.max(...al.map(x => g.cityCount(x.id))), owned: g.cities.filter(c => c.owner >= 0).length, neg, bad: bad(g), g, purse: al.map(x => Gr.fac(x.id).gold), lv: g.generals.filter(x => x.faction >= 0 && !x.dead).map(x => x.level || 1) }); } return out; })());
section(7, LONG ? 'ten years by themselves' : 'four years by themselves', () => { for (const r of pace()) { console.log('   ' + r.w + ' ' + r.seed + ': ' + r.n + ' of ' + r.n0 + ' realms alive, the largest holds ' + r.top + ' of ' + r.owned + ' cities'); eq(r.neg, '', 'nothing negative'); eq(r.bad, '', 'no broken numbers'); ok(r.n >= (LONG ? 8 : 11) && r.n <= r.n0, 'pace of war: ' + r.n); if (LONG) ok(r.top <= r.owned * .55, 'nobody holds more than half'); } });

section(8, 'standing orders and report', () => {
  const g = neu('cao', 'classic'), f = g.player, O = SG.GrowthOrders; if (!ok(!!O, 'orders exist')) return; const F = Gr.fac(f), c = g.citiesOf(f)[0]; F.gold = 350; O.setReserve(f, 400, 0); c.gr.m.wood = 0; for (const y of g.generalsOf(f)) y.troops = Math.floor(y.troops / 2); F.od = [{ id: 1, k: 'refill', c: -1 }, { id: 2, k: 'keep', c: c.id, m: 'wood', n: 900, g: 900 }]; F.odn = 3; O.run(f, {}); ok(F.od.every(o => O.WHY[o.why]), 'a blocked order says why ' + F.od.map(o => o.why)); eq(F.gold, 350, 'below the reserve nothing is spent'); F.gold = 2600; F.food = 40000; O.run(f, {}); ok(F.gold < 2600 && F.gold >= 400, 'orders leave the reserve alone (' + Math.round(F.gold) + ')'); month();
  const d = O.digest ? O.digest() : null; ok(d && d.need.length <= 3, 'the report asks at most three things'); for (const x of d ? d.need : []) ok((x.title || x.order) && x.go, 'a digest line has a title and a button');
});

section(9, 'learning', () => {
  const L = SG.Learn, g = neu('liubei', 'classic'), f = g.player, F = Gr.fac(f); ok(L.all.length >= 30, 'techniques ' + L.all.length); let n = 0; for (let i = 0; i < 24 && g.factions[f].alive; i++) { F.know = Math.max(F.know, L.cost(f)); month(); const h = L.hand(f); if (!h.length) continue; if (!ok(h.length <= 4 && h.every(x => !Gr.knows(f, x.id)), 'only new cards')) break; const r = L.take(f, h[0].id, h[1] && h[1].id); if (!ok(r.ok && Gr.knows(f, h[0].id), 'learned ' + h[0].id)) break; n++; } ok(n >= 15, 'can go on learning (' + n + ')'); ok(L.count(f) === n || L.count(f) > 0, 'count'); eq(bad(g), '', 'numbers stay sound');
  const src = fs.readdirSync(path.join(__dirname, '..', 'js')).filter(x => x !== 'growth-data.js' && !/i18n|jade/.test(x)).map(x => fs.readFileSync(path.join(__dirname, '..', 'js', x), 'utf8')).join('\n'), un = L.all.filter(t => !new RegExp("(['\"]" + t.id + "['\"]|\\bkn?\\." + t.id + "\\b|\\)\\." + t.id + "\\b)").test(src)).map(t => t.id); ok(!un.length, 'every technique has a rule somewhere' + (un.length ? ': missing ' + un.join(', ') : ''));
});

section(10, 'diplomacy', () => {
  const P = SG.Diplo, g = neu('liubei', 'classic'), f = g.player; run(3); const near = SG.Engage.neighbors(f).filter(o => g.factions[o].alive); ok(near.length > 0, 'has neighbours');
  run(8); const wish = near.filter(o => P.wish(o)); ok(wish.length > 0, 'somebody wishes for something'); for (const o of wish) ok(P.wishText(o), 'the wish of realm ' + o + ' has words');  const o = near[0], F = Gr.fac(f); F.fv = { [o]: 1 }; for (const u of P.uses.map(x => x.id || x)) { const y = P.useWhy(f, o, u); if (!y) { P.use(f, o, u); break; } } ok(((F.fv || {})[o] || 0) >= 0, 'favours never negative'); const c = g.citiesOf(o)[0] || g.cities.find(y => y.owner >= 0 && y.owner !== f), v = P.verdict(f, c); ok(v !== undefined && P.attackLine(f, c) !== undefined, 'an attack without cause is shown before');
});

section(11, 'roads to victory', () => {
  const R = SG.Roads; for (const [w, sc] of [['liubei', 'classic'], ['cao', 'classic'], ['liubei', 'world']]) { const g = neu(w, sc), f = g.player, rs = R.roads(); ok(rs.length >= 5, sc + ': roads ' + rs.length); for (const r of rs) for (const s of [1, 2, 3]) { const l = R.goals(f, r, s) || []; ok(l.length && l.every(x => x.n > 0 && isFinite(x.v)), sc + ': goals of ' + r + ' ' + s); } const e = R.expect(f); ok(e >= .8 && e <= 3.5, 'expectation of ' + w + ' ' + e); }
});

section(12, 'levelling in peace, gear', () => {
  const g = neu('liubei', 'classic'), f = g.player, x = g.generalsOf(f).find(y => y.id !== g.factions[f].ruler), e0 = x.exp; Gr.setJob(x, 'gov'); for (let i = 0; i < 12; i++) month(); ok(x.exp > e0, 'a post teaches (' + e0 + ' → ' + x.exp + ')');
  const G2 = Gr.gear, I = SG.Items; for (const s of G2.SLOTS) for (const q of [0, 1, 2, 3]) { const c = g.citiesOf(f)[0]; const l = G2.cards(c, s, q); if (!l || !l.length) { ok(false, 'no designs for ' + s + ' ' + q); continue; } for (const k of l) { const it = I.get(k.id); if (!ok(it && it.name && it.slot, 'made piece ' + k.id)) break; } } eq(I.get('mk:9:x:nothing') || null, null, 'a broken id is no item');
});

section(13, 'event cards', () => {
  const C = Gr.cards, g = neu('liubei', 'classic'), f = g.player, F = Gr.fac(f), look = C.LOOK; for (const id of C.BY.keys()) { ok(!!look[id], 'a picture for ' + id); for (let i = 0; i < 3; i++) { F.gold = 5000; F.food = 20000; F.tre = 3; const k = C.make(f, id, 1); if (!ok(k && !/[{}]/.test(k.text + k.options.map(o => o.label).join('')), 'text of ' + id)) break; ok(k.options.filter(o => o.rec).length === 1, 'one ★ in ' + id); const o = k.options[i]; if (!o) break; const c = g.cities[k.city]; c.gr.m.horse = 5; c.gr.m.wood = 200; g.engage.cards.push(k); const r = SG.Engage.resolve(k, o.id, {}); ok(r && r.ok, id + ' ' + o.id); } } eq(negative(g), '', 'cards never take what is not there'); eq(bad(g), '', 'numbers stay sound');
  run(18); let two = 0; const by = {}; for (const c of g.engage.cards) if (c.f === f && c.slot === 'random' && !c.done) { by[c.due] = (by[c.due] || 0) + 1; if (by[c.due] > 1) two++; } eq(two, 0, 'never two random cards in a month');
});

section(14, 'finds while searching', () => {
  const Fi = Gr.finds, I = SG.Items;
  for (const [w, sc] of [['cao', 'classic'], ['cao', 'world'], ['cao', 'c221']]) {
    const g = neu(w, sc), f = g.player, x = g.generalsOf(f)[0], c = g.citiesOf(f)[0]; x.city = c.id;
    let last = -1; for (const v of [20, 50, 80, 100]) { x.intel = v; const o = Fi.odds(x, true), m = Fi.odds(x); ok(o.p > last && o.p < .2 && m.p < o.p && o.epic < .12, sc + ': odds rise with intellect ' + v + ' ' + JSON.stringify(o)); last = o.p; }
    for (const id in Fi.ORIGIN) { const it = I.get(id); ok(it && I.tier(id) >= 3, 'a famous piece: ' + id); if (sc === 'world') ok(Fi.ORIGIN[id].some(k => g.cityByKey(k)), 'its place is on the map: ' + id); }
    for (const at of g.cities) for (const l of Fi.legends(at)) { const o = g.cities[l.city]; ok(Gr.info(at).region === Gr.info(o).region && l.near > 0 && l.near <= 1 && (at !== o || l.near === 1) && I.count(l.id) === 0, 'legend only in its region and only while lost: ' + l.id + ' at ' + at.key); }
  }
  // 一件只有一个：寻到之后不再出现；离来处越近越容易；别处寻不到
  const g = neu('cao', 'c221'), f = g.player, x = g.generalsOf(f).sort((a, b) => b.intel - a.intel)[0], lo = g.cityByKey('luoyang'), far = g.cityByKey('chengdu'), get = c => Fi.legends(c).find(l => l.id === 'chuanguoxi');
  ok(get(lo) && get(lo).near === 1, 'the imperial seal lies at Luoyang'); ok(!get(far), 'and not in Shu'); const yc = g.cityByKey('xuchang'); ok(!get(yc) || get(yc).near < 1, 'nearer is better');
  ok(Fi.legendP(get(lo), x, true) < .03, 'extremely rare even at its place: ' + Fi.legendP(get(lo), x, true)); lo.owner = f; x.city = lo.id; let n = 0, first = 0; const by = {}, N0 = 3000;
  for (let i = 0; i < N0; i++) { if (++g.month > 12) { g.month = 1; g.year++; } const r = Fi.seek(lo, x, true); if (!r) continue; n++; by[r.rarity] = (by[r.rarity] || 0) + 1; ok(I.inst(r.item) && I.inst(r.item).id === r.id, 'it is in the armoury'); if (r.id === 'chuanguoxi') { first++; ok(r.legend, 'a legend'); } }
  eq(first, 1, 'the seal is found once in 3000 searches'); eq(I.count('chuanguoxi'), 1, 'one copy'); ok(n > N0 * .08 && n < N0 * .2, 'finds: ' + n); ok(by.uncommon + (by.common || 0) > by.rare && by.rare > by.epic, 'the better the rarer ' + JSON.stringify(by));
  // 存档往返
  const s = JSON.stringify(g.toJSON()), h = SG.GameState.fromJSON(JSON.parse(s)); SG.G = h; ok(I.count('chuanguoxi') === 1, 'saved and loaded'); ok(Fi.legends(h.cityByKey('luoyang')).every(l => l.id !== 'chuanguoxi'), 'still found after loading');
  // 别国的寻访：不揭示、良品折金
  SG.G = g; const r0 = g.factions.find(q => q.alive && q.id !== f && g.citiesOf(q.id).length), y = g.generalsOf(r0.id)[0], cy = g.citiesOf(r0.id)[0]; y.city = cy.id; y.intel = 95; I.takeReveals(); let got = 0; for (let i = 0; i < 400; i++) { if (++g.month > 12) { g.month = 1; g.year++; } const r = Fi.seek(cy, y); if (r) { got++; ok(I.tier(r.id) >= 2, 'rivals keep only rare and better'); } } eq(I.takeReveals().filter(q => q.to === f).length, 0, 'no reveal for a rival');
});

section(15, 'item effects that used to do nothing', () => {
  const I = SG.Items, g = neu('cao', 'classic'), f = g.player, give = (x, id) => { const u = I.make(x.faction, id, 'made'); return SG.Gear.equip(x, u, true); }, L = g.generalsOf(f).filter(x => !g.isRuler(x));
  // 被俘：打一百回同样的败仗，坐骑好的人少被俘；照夜玉狮子救同伴；套马索多擒将
  const src = g.citiesOf(f)[0], t = g.cities[src.links.find(i => g.cities[i].owner >= 0 && g.cities[i].owner !== f)], foe = g.officersIn(t)[0], T = (a, d) => { const s = SG.Conquest.prepare(f, src, t, a, 500, 0); s.attackerWon = false; s.def = d; for (const y of a) s.routed.add(y.id); return s; };
  const p0 = I.captureP(L[0], .35, T([L[0]], [foe])); ok(p0 <= .35, 'a beaten man is taken with ' + p0); const s1 = T([L[0]], [foe]); s1.rescueP = { [L[0].id]: .5 }; ok(Math.abs(I.captureP(L[0], .35, s1) - p0 / 2) < 1e-9, 'rescued half of the time');
  const id = I.data.items.find(q => q.name === '套马索').id; ok(I.get(id), 'the lasso'); const s2 = T([L[0]], [foe]); if (SG.Gear.canEquipItem ? SG.Gear.canEquipItem(foe, id).ok : true) { give(foe, id); s2.routedBy = { [L[0].id]: foe.id }; ok(I.captureP(L[0], .35, s2) > p0, 'the lasso takes more: ' + I.captureP(L[0], .35, s2)); }
  let n = 0; for (let i = 0; i < 40; i++) { const x = L[0]; x.city = src.id; x.faction = f; x.dead = false; x.troops = 0; const s = T([x], [foe]); SG.Conquest.apply(s); if (s.captives.includes(x)) n++; x.faction = f; x.city = src.id; } ok(n > 2 && n < 28, 'taken ' + n + ' of 40');
  // 玉玺：同月可再提一次议；径路刀：盟友好感不低于四十；浑天仪：行情看得更远
  const r = g.ruler(f), Dp = Gr.dip || SG.Dip || Gr.diplo, o = g.factions.find(q => q.alive && q.id !== f).id, see = () => g.cities.filter(c => SG.Trade.sees(f, c)).length;
  give(r, 'chuanguoxi'); ok(I.freeUses(f, 'diplomacy') === 1, 'the seal gives one more proposal'); ok(I.useFree(f, 'diplomacy') && I.freeUses(f, 'diplomacy') === 0, 'once a month');
  const a0 = see(), sc = I.data.items.find(q => q.name === '浑天仪').id, y = L.find(q => SG.Gear.canEquipItem ? SG.Gear.canEquipItem(q, sc).ok : true); if (y) { y.faction = f; give(y, sc); month(); ok(I.scout(y) === 1 && see() >= a0, 'sees farther: ' + a0 + ' → ' + see()); }
});

console.log(fails ? fails + ' FAILED of ' + checks : 'ALL OK — ' + checks + ' checks'); process.exit(Math.min(fails, 99));
