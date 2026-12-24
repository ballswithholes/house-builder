'use strict';
/* ==========================================================================
   Growth simulation 2 — the numbers behind DESIGN.md
   Node only, changes nothing in the game. It reads the game's own six starts (cities, roads, rulers, officers, pacts and the
   difficulty step of every ruler) through tests/v4-load.js, the constants from data/balance.json, the goods from data/cities.json.

   node sim.js                 all tables, about 70 minutes on two cores; writes results.json
   node sim.js quick           the ladder, the styles and the starts with few campaigns, under 2 minutes
   node sim.js ladder|tests|decisions|fixes|starts|world      one group (keeps the others in results.json)
   node sim.js one trader careful c190 liubiao 7           one campaign as a diary (style, player, start, ruler, seed)
   Options: --seeds 6   --from 2000 (other random numbers than those used while tuning)   --years 25   --jobs 2

   One step = one month. Every realm runs through the same rules. Five kinds of player:
     idle     does nothing            random   any allowed action, any goal          casual   always takes the ★ the game suggests
     careful  weighs what is visible  expert   also uses rumours, track records, pairs of techniques and prepares ahead
   They see the same screen information; only expert and careful think. What this can and cannot show: DESIGN.md, chapter "Results".
   ========================================================================== */
const path = require('path'), fs = require('fs');
const N = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/balance.json'), 'utf8'));
const CITY = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/cities.json'), 'utf8'));
const WATER = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/water.json'), 'utf8'));
const TECH = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/techniques.json'), 'utf8'));

const KINDS = ['cloth', 'food', 'metal', 'beast', 'spice', 'jewel', 'letters', 'ware'];
const CALL = ['granary', 'emporium', 'learning', 'forge', 'stronghold', 'harbour'];
const MAIN = ['farm', 'market', 'acad', 'smith', 'wall', 'port'], KIN = ['temple', 'port', 'temple', 'camp', 'smith', 'market'];
const FED = [[3, 4], [0, 5], [0, 1], [5, 2], [3, 0], [1, 3]];          // which callings next door feed this one
const GROUP = { farm: 0, market: 1, acad: 2, temple: 2, smith: 3, camp: 3, wall: 4, port: 5, house: -1 };
const BUILDS = Object.keys(GROUP);
const SCH = ['land', 'craft', 'trade', 'state', 'war', 'region'];
const TX = TECH.techniques.map((t, i) => ({ i, s: SCH.indexOf(t.school), region: t.region, needs: TECH.techniques.findIndex(x => x.id === t.needs) }));
const PAIR = {}; TECH.insights.forEach((p, n) => { const [a, b] = p.of.map(k => TECH.techniques.findIndex(t => t.id === k)); PAIR[a] = { o: b, n }; PAIR[b] = { o: a, n }; });
const TESTS = ['siege', 'roads', 'embargo', 'bribe', 'famine', 'spy', 'bid'];
const RIVER_PAIRS = WATER.river, SEA_PAIRS = WATER.sea;

// what each style thinks one unit is worth in gold, and how many officers it wants per post
const STYLES = {
  conqueror: { v: { food: .15, wood: 1.6, ore: 4, know: 2.4, cult: .4, def: .7, set: 11, order: 2.5, merch: .5 }, army: 1.0, merch: 1, schol: 1, envoy: 1, search: 1, houses: 1, school: [1.1, 1, .9, .7, 2.2], road: ['arms'] },
  trader: { v: { food: .10, wood: 1.6, ore: 2.6, know: 3, cult: 1, def: .9, set: 6, order: 3, merch: 1.15 }, army: .62, merch: 6, schol: 1, envoy: 1, search: 1, houses: 12, school: [.8, 1.2, 2, 1, .7], road: ['trade'] },
  scholar: { v: { food: .10, wood: 1.6, ore: 2.6, know: 8.5, cult: 7, def: .9, set: 6, order: 3, merch: .6 }, army: .62, merch: 2, schol: 5, envoy: 1, search: 1, houses: 3, school: [1.1, 1.2, 1, 1.5, .6], road: ['learn'] },
  diplomat: { v: { food: .14, wood: 1.6, ore: 2.6, know: 3, cult: 3, def: .9, set: 6, order: 8, merch: .7 }, army: .66, merch: 2, schol: 1, envoy: 4, search: 1, houses: 4, school: [1, .8, 1, 2, .7], road: ['bind'] },
  mixed: { v: { food: .13, wood: 1.6, ore: 3.4, know: 4, cult: 2.4, def: .9, set: 8, order: 3.5, merch: .85 }, army: .85, merch: 3, schol: 2, envoy: 2, search: 1, houses: 6, school: [1, 1.1, 1.3, 1.1, 1.4], road: ['both', 'trade', 'learn', 'bind', 'arms'] },
  idle: { v: { food: .1, wood: 1, ore: 2, know: 2, cult: 1, def: .5, set: 4, order: 1, merch: .3 }, army: .4, merch: 0, schol: 0, envoy: 0, search: 0, houses: 0, school: [1, 1, 1, 1, 1], road: [] },
};
const LEVEL = { idle: 0, random: 1, casual: 2, careful: 3, expert: 4 };

// ------------------------------------------------------------------ helpers --
function rng(seed) { let a = (seed * 2654435761) >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const sum = a => { let s = 0; for (const x of a) s += x; return s; };
const mean = a => a.length ? sum(a) / a.length : 0;
const median = a => { if (!a.length) return NaN; const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };
const lerp = (r, x) => r[0] + (r[1] - r[0]) * x;

// -------------------------------------------------------------- the six starts --
let SG = null; const STARTS = { c190: 'classic', c200: 'c200', c208: 'c208', c221: 'c221', c257: 'c257', world: 'world' }, PREP = {};
const NATURE = { dong: 'conqueror', yuanshao: 'conqueror', cao: 'mixed', liubei: 'diplomat', sunjian: 'conqueror', yuanshu: 'conqueror', gongsun: 'conqueror', liubiao: 'scholar', liuyan: 'trader', mateng: 'conqueror', taoqian: 'trader', kongrong: 'scholar', hanfu: 'idle', zhanglu: 'diplomat', zhangyang: 'idle', liuyao: 'trader', lukang: 'scholar', menghuo: 'conqueror',
  shixie: 'trader', roma: 'mixed', parthia: 'conqueror', kushan: 'trader', goguryeo: 'conqueror', yamatai: 'diplomat', aksum: 'trader', kush: 'scholar', satavahana: 'mixed', chola: 'trader', funan: 'trader', saba: 'trader', himyar: 'conqueror', osroene: 'scholar', hatra: 'trader', xianbei: 'conqueror', dongxianbei: 'conqueror', hansui: 'conqueror', zhangxian: 'idle', zhaowei: 'idle', hanxuan: 'idle', jinxuan: 'idle', zhaofan: 'idle', liudu: 'idle', gaoding: 'conqueror', zhiyuan: 'idle', zhugedan: 'mixed', sima: 'conqueror' };
function start(id) {
  if (PREP[id]) return PREP[id];
  if (!SG) SG = require('../../tests/v4-load.js').load({ files: ['core.js', 'registry.js', 'world-geo.js', 'data.js', 'world-data.js', 'people-data.js', 'periods-data.js', 'econ.js', 'model.js', 'difficulty.js'] });
  const sc = STARTS[id], S = SG.Scenarios[sc]; SG.Random.seed && SG.Random.seed(1); const g = SG.GameState.newGame(S.Factions[0].split('|')[0], sc);
  const key = S.Cities.map(l => l.split('|')[0]), at = Object.fromEntries(key.map((k, i) => [k, i])), info = id === 'world';
  const cities = g.cities.map((c, i) => { const d = CITY[key[i]]; return { key: key[i], land: c.land, ind: c.industry, town: c.town, owner: c.owner, gold: c.gold, food: c.food, reg: d.sub || d.region, kind: KINDS.indexOf(d.good.kind), val: d.good.value, wp: d.wood, op: d.ore, water: d.water ? 1 : 0, apt: CALL.map(k => d.apt[k]) }; });
  const road = (S.Links || []).map(l => l.split('-').map(k => at[k])), lane = (S.SeaLinks || []).map(l => l.split('-').map(k => at[k]));
  const water = [...RIVER_PAIRS.map(r => [at[r[0]], at[r[1]], Math.max(.4, r[2] / N.trade.river)]), ...SEA_PAIRS.map(r => [at[r[0]], at[r[1]], .3 + r[2] / N.trade.sea])].filter(r => r[0] >= 0 && r[1] >= 0);
  const factions = g.factions.map((f, i) => { const R = g.generals.filter(o => o.faction === i && !o.hidden), r = R.find(o => o.id === f.ruler) || R[0]; const war = r ? r.war : 60, pol = r ? r.pol : 60, int = r ? r.intel : 60, v = f.virtue ?? 55;
    return { key: f.key, virt: v, fame: f.fame ?? 50, step: SG.Difficulty.of(g, i).step, nature: NATURE[f.key] || (war >= 74 && v < 70 ? 'conqueror' : v >= 74 ? 'diplomat' : int >= 74 ? 'scholar' : pol >= 66 ? 'trader' : war >= 70 ? 'conqueror' : i % 2 ? 'trader' : 'idle'), off: R.map(o => [o.war, o.intel, o.pol]) }; });
  const free = g.generals.filter(o => o.faction < 0 && !o.hidden).map(o => [o.war, o.intel, o.pol]);
  const rel = (S.Relations || []).map(r => [g.factions.findIndex(f => f.key === r[0]), g.factions.findIndex(f => f.key === r[1]), r[2]]), pact = (S.Pacts || []).map(r => [g.factions.findIndex(f => f.key === r[0]), g.factions.findIndex(f => f.key === r[1]), r[2] || 24]);
  return PREP[id] = { id, info, cities, road, lane, water, factions, free, rel, pact };
}
// the world map is played on the ruler's KNOWN WORLD: the 48 cities nearest by road and lane. China maps are used whole.
const VIEW = {};
function view(id, player) {
  const k = id === 'world' ? id + player : id; if (VIEW[k]) return VIEW[k];
  const S = start(id), n = S.cities.length, nb = S.cities.map(() => new Set()); for (const [a, b] of [...S.road, ...S.lane]) { nb[a].add(b); nb[b].add(a); }
  let keep = S.cities.map((_, i) => i);
  if (id === 'world') { const pf = S.factions.findIndex(f => f.key === player), q = S.cities.map((c, i) => i).filter(i => S.cities[i].owner === pf), seen = new Set(q); for (let i = 0; i < q.length && seen.size < 48; i++) for (const y of nb[q[i]]) if (!seen.has(y) && seen.size < 48) { seen.add(y); q.push(y); } keep = [...seen]; }
  const to = new Map(keep.map((x, i) => [x, i])); const cities = keep.map(i => S.cities[i]);
  const fk = [...new Set(cities.map(c => c.owner).filter(o => o >= 0))].sort((a, b) => a - b), fto = new Map(fk.map((x, i) => [x, i]));
  const links = keep.map(i => [...nb[i]].filter(j => to.has(j)).map(j => to.get(j))), roads = keep.map(() => []), wat = keep.map(() => []);
  for (const [a, b] of S.road) if (to.has(a) && to.has(b)) { roads[to.get(a)].push(to.get(b)); roads[to.get(b)].push(to.get(a)); }
  for (const [a, b, m] of S.water) if (to.has(a) && to.has(b)) { wat[to.get(a)].push([to.get(b), m]); wat[to.get(b)].push([to.get(a), m]); }
  const hop = keep.map((_, s) => { const d = new Uint8Array(keep.length).fill(99); d[s] = 0; const q = [s]; for (let i = 0; i < q.length; i++) for (const y of links[q[i]]) if (d[y] === 99) { d[y] = d[q[i]] + 1; q.push(y); } return d; });
  const mp = l => l.filter(r => fto.has(r[0]) && fto.has(r[1])).map(r => [fto.get(r[0]), fto.get(r[1]), r[2]]);
  return VIEW[k] = { id, cities: cities.map(c => ({ ...c, owner: c.owner >= 0 ? fto.get(c.owner) : -1 })), links, roads, wat, hop, factions: fk.map(i => S.factions[i]), free: S.free, rel: mp(S.rel), pact: mp(S.pact), regions: new Set(cities.map(c => c.reg)).size };
}

// ================================================================= campaign ==
class Campaign {
  /** o: { sc, player, style, skill, seed, years, off: { fit, line, insight, star, hands, race, tests, tax } switches one idea off, opening, routes, noDefence, noEconomy, noBuild, trade: 'adviser', auto, log } */
  constructor(o) {
    this.o = o; this.off = o.off || {}; const V = this.V = view(o.sc, o.player); this.nC = V.cities.length;
    this.R = rng(o.seed * 7919 + 1000 * (V.factions.findIndex(f => f.key === o.player) + 1)); this.t = 0; this.diary = [];
    this.c = V.cities.map((c, id) => ({ ...c, id, order: 65, stock: N.trade.start, glut: new Float32Array(8), crave: null, lair: 0, build: null, posts: new Set(), gov: null, call: -1, noCall: 0, plan: -1, taken: -99, lines: 0, m: [1, 1, 1, 1, 1, 1],
      b: { farm: 1, market: 1, house: 1, smith: 1, acad: 1, temple: 1, wall: 1, port: c.water, camp: 1 } }));
    const src = [...N.rumour.sources]; for (let i = 4; i > 0; i--) { const j = Math.floor(this.R() * (i + 1)); [src[i], src[j]] = [src[j], src[i]]; } this.src = src; this.rum = []; this.track = src.map(() => [0, 0]);
    this.f = V.factions.map((x, id) => { const me = x.key === o.player, st = me ? o.style : x.nature, cs = this.c.filter(c => c.owner === id);
      return { id, key: x.key, me, style: st, S: STYLES[st], k: me ? LEVEL[o.skill] : st === 'idle' ? 0 : 3, noise: me ? (o.skill === 'expert' ? .12 : .35) : .8, virt: x.virt, step: x.step, alive: true,
        gold: Math.max(1000, sum(cs.map(c => c.gold))), food: Math.max(9000, sum(cs.map(c => c.food))), wood: 150 + 50 * cs.length, ore: 60 + 25 * cs.length, sets: 10, tre: 1, army: 0, elite: 0, garr: 0,
        off: x.off.map(a => ({ w: a[0], i: a[1], p: a[2], xp: 0, job: null })), know: 0, known: new Uint8Array(TX.length), gone: {}, kept: -1, nT: 0, tech: [0, 0, 0, 0, 0], ins: 0,
        rel: new Float32Array(V.factions.length), pact: new Int16Array(V.factions.length), tp: new Uint8Array(V.factions.length), fav: 0, favAll: 0, league: new Set(), wish: null, wronged: new Int16Array(V.factions.length).fill(-99), hoard: [], expect: me || x.step ? N.road.expect[x.step - 1] : 1,
        profit: 0, van: [], nPost: 0, cult: 0, pres: x.fame, inc: 0, tInc: 0, trial: null, won: null, lastWar: -99, lastBad: -99, wait: 0, stage: { arms: 0, trade: 0, learn: 0, bind: 0, both: 0 }, civ: 0, mar: 0, star: 0, boon: 0, nBoon: 0, trib: 1, exile: 0, reach: new Map(), st: { trips: 0, lost: 0, dec: 0, raids: 0, joined: 0, settled: 0, taken: 0, lostC: 0, rumT: 0, rumF: 0, tests: 0, fail: 0, calls: 0, call3: 0 } }; });
    this.own_ = null; this.freeOff = V.free.map(a => ({ w: a[0], i: a[1], p: a[2], xp: 0, job: null }));
    for (const f of this.f) for (const g of this.f) if (f.id < g.id) f.rel[g.id] = g.rel[f.id] = Math.round((this.R() - .5) * 30 + (f.virt + g.virt - 110) / 6);
    for (const [a, b, v] of V.rel) this.f[a].rel[b] = this.f[b].rel[a] = v; for (const [a, b, m] of V.pact) { this.f[a].pact[b] = this.f[b].pact[a] = m; this.f[a].rel[b] = this.f[b].rel[a] = Math.max(45, this.f[a].rel[b]); }
    this.P = this.f.find(f => f.key === o.player); for (const f of this.f) f.army = this.cap(f) * .75;
    if (this.P) { const p = this.P, s = p.step - 1; if (N.start.patron[s]) { const nb = this.neigh(p).sort((a, b) => (b.virt + p.rel[b.id]) - (a.virt + p.rel[a.id]))[0]; if (nb) { this.bond(p, nb, 40); p.pact[nb.id] = nb.pact[p.id] = 24; p.gold += N.start.gift[s]; p.patron = nb.id; } } }
    this.years = []; this.end = null; this.closed = new Set(); this.rivalWins = []; this.world = []; this.recalc(); if (this.P) for (const f of this.f) this.planCity(f);
  }
  say(s) { if (this.o.log) this.diary.push(`${this.t / 12 | 0}y${String(this.t % 12 + 1).padStart(2)}  ${s}`); }
  own(f) { if (!this.own_) { this.own_ = this.f.map(() => []); for (const c of this.c) if (c.owner >= 0) this.own_[c.owner].push(c); } return this.own_[f.id]; }
  give(c, f) { c.owner = f.id; c.build = null; c.plan = -1; this.own_ = null; }
  eff(o, k) { return o[k] * (1 + N.officer.level * Math.min(9, Math.floor(o.xp / 60))); }
  n(f, job) { return f.off.filter(o => o.job === job); }
  nPact(f) { let n = 0; for (let i = 0; i < this.f.length; i++) if (f.pact[i] > this.t && this.f[i].alive) n++; return n; }
  bond(a, b, d) { a.rel[b.id] = b.rel[a.id] = clamp(a.rel[b.id] + d, -100, 100); }
  neigh(f) { const s = new Set(); for (const c of this.own(f)) for (const j of this.V.links[c.id]) { const o = this.c[j].owner; if (o >= 0 && o !== f.id) s.add(o); } return [...s].map(i => this.f[i]); }
  steps(f) { return Math.min(N.hands.max[Math.max(f.stage.trade, f.stage.learn, f.stage.bind)], Math.floor(Math.min(f.civ, f.mar) / N.hands.step)); }
  // everything the realm yields: boons of good judgement, two hands, nothing else
  Y(f) { return 1 + f.boon + N.work.gain[3] * Math.min(N.work.gain[4], f.works || 0) + (this.off.hands ? 0 : N.hands.gain * this.steps(f)); }
  // milestones reached give more of what that road lives from; a realm devoted to one road gets more
  perk(f, r) { const s = f.stage[r]; if (!s) return 0; const other = Object.keys(f.stage).some(k => k !== r && k !== 'both' && f.stage[k] >= 2); return s * (N.road.perk + (other ? 0 : N.road.single)); }
  fit(c, g) { return this.off.fit ? 1.1 : N.fit.stars[c.apt[g]]; }
  recalc() { for (const c of this.c) { let l = 0; if (c.call >= 0 && c.owner >= 0 && !this.off.line) for (const j of this.V.links[c.id]) { const d = this.c[j]; if (d.call >= 0 && (d.owner === c.owner || d.owner >= 0 && this.f[c.owner].pact[d.owner] > this.t) && FED[c.call].includes(d.call)) l++; } l = Math.min(N.fit.lineMax, l);
    if (l > c.lines && c.owner >= 0 && c.lineBest !== l) { this.star(this.f[c.owner], N.star.line, 0); c.lineBest = l; } c.lines = l; for (let g = 0; g < 6; g++) c.m[g] = this.fit(c, g) * (c.call === g ? N.fit.calling * (1 + N.fit.line * l) : 1); } }
  star(f, n, hand) { if (!n || !f.k) return; if (hand) f.mar += n; else f.civ += n; if (this.off.star) return; f.star += n; while (f.star >= N.star.need && f.nBoon < N.star.boon[2]) { f.star -= N.star.need; f.nBoon++; const right = f.k >= 3 ? 1 : f.k === 2 ? this.R() < .6 : this.R() < .34; f.boon += N.star.boon[right ? 0 : 1]; if (f.me) this.say(`good judgement: boon ${f.nBoon}`); } }
  // --------------------------------------------------------------- numbers --
  cap(f) { let s = 0, i = 0; const cs = this.own(f), top = N.army.banners[0] + N.army.banners[1] * cs.length; for (const o of [...f.off].sort((a, b) => (a.job && a.job !== 'gen' ? 1 : 0) - (b.job && b.job !== 'gen' ? 1 : 0) || b.w - a.w)) { if (i++ >= top) break; s += (N.army.men[0] + N.army.men[1] * o.w) * (o.job && o.job !== 'gen' ? N.army.civil : 1); } for (const c of cs) s += N.army.guard[0] * (1 + N.army.guard[1] * (c.b.wall - 1)); return s; }
  quality(f) { const g = f.off.map(o => this.eff(o, 'w')).sort((a, b) => b - a).slice(0, 5); return (.45 + mean(g) / 160) * (1 + N.learn.school[4] * f.tech[4]) * (1 + N.army.elite[1] * f.elite) * (1 + N.work.gear[2] * Math.min(1, (f.gear || 0) / N.work.gear[1])); }
  over(f, n) { const r = N.tax.rule; return clamp((n - r[0]) * r[1] - .012 * f.tech[3], 0, r[2]); }
  pinned(f) { let p = 0, i = 0; for (const c of this.own(f)) { if (i++ >= 3) p += N.army.pin[0]; if (this.t - c.taken < N.army.pin[2]) p += N.army.pin[1]; } return Math.min(p, f.army * .7); }
  taxOf(f, c, n) { const k = this.off.tax ? 1.6 : 1; return k * (N.tax.industry * c.ind + N.tax.town * c.town) * Math.max(.2, 1 + N.build.market * (c.b.market - 1) * c.m[1] + N.build.house * (c.b.house - 1) + (c.gov ? N.tax.govPol * this.eff(c.gov, 'p') / 100 : N.tax.noGov) + N.learn.school[2] * f.tech[2] + (c.order - 60) / N.tax.order - this.over(f, n)) * this.Y(f); }
  bCost(f, c, L, b) { const k = (1 - N.build.smithCost * (c.b.smith - 1) - .02 * f.tech[1]) * (b === 'house' ? N.build.houseDear : 1); return N.build['cost' + L].map(x => x * k); }
  room(c) { return N.build.room[0] + N.build.room[1] * (c.b.house - 1) + (c.ind + c.land + c.town > 2100 ? N.build.room[2] : 0); }
  used(c) { let s = 0; for (const b of BUILDS) if (b !== 'house') s += Math.max(0, c.b[b] - 1); return s; }
  topLevel(c, b) { if (b === 'house') return 5; if (c.call < 0) return N.build.cap[0]; return b === MAIN[c.call] ? N.build.cap[2] : b === KIN[c.call] ? N.build.cap[1] : N.build.cap[0]; }
  slots(c) { const s = N.trade.slots; return s[0] + (c.b.market >= s[1] ? 1 : 0) + (c.b.port >= s[2] ? 1 : 0) + (c.call === 1 ? s[3] : 0); }
  load(c) { const l = N.trade.load; return l[0] + l[1] * (c.b.market - 1) + (c.b.port > 1 ? l[2] * (c.b.port - 1) : 0) + (c.call === 1 || c.call === 5 ? l[3] : 0); }

  // ----------------------------------------------------------------- month --
  month() {
    const R = this.R, m = this.t % 12, k38 = this.nC / 38; this.recalc();
    for (const c of this.c) { for (let k = 0; k < 8; k++) c.glut[k] *= N.trade.glut[1]; if (c.lair) c.lair--; if (c.noCall) c.noCall--;
      if (c.crave) { if (--c.crave.left <= 0) c.crave = null; else if (R() < .10) c.glut[c.crave.kind] = Math.min(N.trade.glut[2], c.glut[c.crave.kind] + .14); }
      else { const x = R(), g = N.trade.great; if (x < N.trade.craveP) c.crave = { kind: this.kind(c), mul: lerp(N.trade.crave, R()), left: N.trade.craveLen[0] + Math.floor(R() * (N.trade.craveLen[1] - N.trade.craveLen[0])), great: 0 }; else if (x < N.trade.craveP + g[4]) { c.crave = { kind: this.kind(c), mul: lerp(g, R()), left: g[2] + Math.floor(R() * (g[3] - g[2] + 1)), great: 1 }; } } }
    if (R() < N.trade.lairs[0] * k38) this.c[Math.floor(R() * this.nC)].lair = N.trade.lairs[1];
    this.rumours();
    for (const f of this.f) if (f.alive) { if (this.t % 3 === 0) { this.jobs(f); f.reach.clear(); if (this.t % 12 === 0) this.planCity(f); } this.income(f, m); }
    for (const f of this.f) if (f.alive && f.k) { this.vans(f); this.build(f); this.research(f); this.envoys(f); this.army(f); this.spend(f); this.works(f); this.settle(f); }
    const order = this.f.filter(f => f.alive && f.k); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; } for (const f of order) if (f.alive) this.war(f);
    for (const f of this.f) if (f.alive) { this.trouble(f); this.victory(f); }
    if (m === 11) this.yearEnd(); this.t++;
  }
  kind(c) { let k = Math.floor(this.R() * 8); return k === c.kind ? (k + 1 + Math.floor(this.R() * 6)) % 8 : k; }
  // rumours: a source of hidden reliability tells of a craving far away; true ones point at a real one (great ones first)
  rumours() {
    const P = this.P, R = this.R; if (!P || !P.alive) return; this.rum = this.rum.filter(r => --r.left > 0);
    let n = N.rumour.perMonth * this.nC / 38; while (n > 0 && R() < n) { n--; const s = Math.floor(R() * 5), yes = R() < this.src[s]; const far = this.c.filter(c => !this.sees(P, c)), mine = new Set(this.own(P).map(c => c.kind)); for (const h of P.hoard) mine.add(h.kind); const suit = R() < N.rumour.suits;
      if (yes) { const real = far.filter(c => c.crave && c.crave.left > 4).map(c => ({ c, w: c.crave.great + (suit && mine.has(c.crave.kind) ? 2 : 0) + R() * .5 })).sort((a, b) => b.w - a.w)[0]?.c; if (real) this.rum.push({ c: real, kind: real.crave.kind, mul: real.crave.mul, great: real.crave.great, src: s, left: Math.min(real.crave.left, lerp(N.rumour.life, R())), real: 1 }); }
      else { const c = far[Math.floor(R() * far.length)]; if (c) { const g = R() < .3 ? 1 : 0; let kind = this.kind(c); if (suit && mine.size) { const l = [...mine].filter(k => k !== c.kind); if (l.length) kind = l[Math.floor(R() * l.length)]; } this.rum.push({ c, kind, mul: lerp(g ? N.trade.great : N.trade.crave, R()), great: g, src: s, left: lerp(N.rumour.life, R()), real: 0 }); } } }
  }
  // an informant finds out whether a rumour is true (gold, one month); careful players check the best one, experts up to three with better sources first
  check(f) { if (f.k < 3 || this.o.trade === 'adviser' || this.o.noRumours || this.o.auto || f.gold < 500 || !f.S.merch) return; const kinds = new Set(this.own(f).map(c => c.kind)); for (const h of f.hoard) if (h.q >= 10) kinds.add(h.kind); const l = this.rum.filter(r => !r.sure && kinds.has(r.kind) && r.left > 2).sort((a, b) => b.mul * (f.k >= 4 ? this.trust(f, b) : 1) - a.mul * (f.k >= 4 ? this.trust(f, a) : 1)).slice(0, f.k >= 4 ? 3 : 1); for (const r of l) { f.gold -= N.rumour.check[0]; r.sure = 1; this.track[r.src][r.real ? 0 : 1]++; f.st[r.real ? 'chkT' : 'chkF'] = (f.st[r.real ? 'chkT' : 'chkF'] || 0) + 1; } this.rum = this.rum.filter(r => !(r.sure && !r.real)); }
  trust(f, r) { if (r.sure) return 1; return f.k >= 4 ? (this.track[r.src][0] + 1.5) / (this.track[r.src][0] + this.track[r.src][1] + 3) * .8 : .35; }

  // ---------------------------------------------------------------- officers --
  jobs(f) {
    const cs = this.own(f); for (const c of cs) c.gov = null; for (const o of f.off) o.job = null; if (!cs.length || !f.k) return; const S = f.S, R = this.R, rnd = f.k === 1;
    let left = [...f.off]; const take = (job, score) => { if (!left.length) return null; let b = 0; if (rnd) b = Math.floor(R() * left.length); else for (let i = 1; i < left.length; i++) if (score(left[i]) > score(left[b])) b = i; const o = left.splice(b, 1)[0]; o.job = job; return o; };
    const nGen = Math.round(f.off.length * (S.army >= 1 ? .45 : S.army >= .8 ? .36 : .26)); for (let i = 0; i < nGen; i++) take('gen', o => o.w - .3 * o.p);
    const rich = rnd ? [...cs].sort(() => R() - .5) : [...cs].sort((a, b) => (b.ind + b.town) - (a.ind + a.town)); for (const c of rich.slice(0, 10)) c.gov = take('gov', o => o.p);
    for (let i = 0; i < 1 + Math.floor(cs.length / 4); i++) take('eng', o => o.p + o.i * .5);
    const slots = sum(cs.map(c => this.slots(c))), w = [['merch', Math.min(S.merch, slots), o => o.i + o.p], ['schol', Math.min(S.schol, sum(cs.map(c => c.b.acad))), o => o.i], ['envoy', S.envoy, o => o.p + o.i * .6]].map(x => ({ j: x[0], n: x[1], s: x[2], got: 0 }));
    for (let i = 0; i < 20; i++) { const x = w.filter(y => y.got < y.n).sort((a, b) => a.got / a.n - b.got / b.n)[0]; if (!x || !take(x.j, x.s)) break; x.got++; }
    for (const o of left) o.job = 'search';
  }
  // ------------------------------------------------------------------ income --
  income(f, m) {
    const cs = this.own(f), n = cs.length, Y = this.Y(f), R = this.R; let tax = 0; const k0 = f.know, c0 = f.cult;
    for (const c of cs) { const B = N.build;
      tax += this.taxOf(f, c, n) + (c.b.port > 1 ? B.port * (c.b.port - 1) * c.m[5] : 0) + B.students * (c.b.acad - 1) * c.m[2] + (c.call === 4 ? B.pass * (c.b.wall - 1) * c.m[4] / 1.5 : 0);
      const cm = (1 + B.camp * (c.b.camp - 1) * c.m[3]) * (1 + .03 * f.tech[1]); f.wood += c.wp * B.wood * cm; f.ore += c.op * B.ore * cm;
      const s = N.trade.store; c.stock = Math.min(s[0] + s[1] * (c.b.market - 1), c.stock + B.crates[0] + c.ind / B.crates[1] + B.crates[2] * (c.b.market - 1) * c.m[1]);
      f.know += (c.b.acad - 1) * B.acad * c.m[2]; f.cult += (c.b.temple - 1) * B.temple * c.m[2];
      const mk = Math.min(f.wood, f.ore, (B.smithBase + B.smith * (c.b.smith - 1) * c.m[3]) * Y); if (f.sets < f.army / 100 * .25 + 25) { f.wood -= mk; f.ore -= mk; f.sets += mk; }
      if (c.gov && f.gold > N.officer.grow[2]) { f.gold -= N.officer.grow[2]; const v = (N.officer.grow[0] + this.eff(c.gov, 'p') / N.officer.grow[1]) * Y; let k = 'ind'; if (f.k === 1) k = ['ind', 'town', 'land'][Math.floor(R() * 3)]; else { const w = { ind: c.ind < 999 ? 1 + (c.plan === 1 ? .3 : 0) : 0, town: c.town < 999 ? .55 : 0, land: c.land < 999 ? 6.5 * f.S.v.food + (c.plan === 0 ? .4 : 0) : 0 }; k = Object.keys(w).sort((a, b) => w[b] - w[a])[0]; } c[k] = Math.min(999, c[k] + v); c.gov.xp += 1; }
      if (c.town < 999) c.town = Math.min(999, c.town + .5 * c.b.farm);
      c.order += ((64 + B.templeOrder * (c.b.temple - 1) + 1.3 * f.tech[3] + (f.virt - 55) / 8 - Math.max(0, n - 6) * .8 - (this.t - c.taken < 24 ? 8 : 0)) - c.order) * .06;
      if (m === 6) f.food += N.tax.land * c.land * (1 + B.farm * (c.b.farm - 1) * c.m[0] + N.learn.school[0] * f.tech[0]) * (.85 + R() * .3) * Y;
      for (const p of c.posts) if (p !== f.id) f.gold += N.trade.house[2] * .5; }
    for (const o of f.off) if (o.job === 'schol') { f.know += this.eff(o, 'i') / N.officer.know; f.cult += this.eff(o, 'i') / 60; o.xp += 1.2; }
    const np = this.nPact(f); f.know += N.learn.base + N.learn.pact * Math.min(4, np); f.know += (f.know - k0) * (Y - 1 + this.perk(f, 'learn')); f.cult += (f.cult - c0) * (Y - 1 + this.perk(f, 'learn'));
    let tp = 0; for (let i = 0; i < f.tp.length; i++) if (f.tp[i] && this.f[i].alive) tp++; tax += N.deal.tradeGold * tp;
    let lv = 0; for (const c of cs) lv += this.used(c); tax -= N.build.keep * lv; let post = 0; f.nPost = 0; for (const c of this.c) if (c.posts.has(f.id)) { if (c.owner === f.id || c.owner >= 0 && f.rel[c.owner] < -35) { c.posts.delete(f.id); continue; } f.nPost++; post += N.trade.house[2] * (1 + .06 * f.tech[2]) * (1 + this.perk(f, 'trade')); }
    const P = N.army.pay, pay = N.tax.salary * f.off.length + Math.max(0, f.army - P[0] - P[1] * n) / 1000 * P[2]; const g = tax + post - pay; f.gold = Math.max(0, f.gold + g); f.profit += post; f.inc = f.inc * .9 + g * .1; f.tInc = f.tInc * .92 + post * .08;
    { const T = N.tax, cap = sum(cs.map(c => T.chest[0] + T.chest[1] * c.b.market)) + (f.save || 0), x = f.gold - cap; if (x > 0) { f.gold = cap; f.pres += x * T.alms[0]; const d = x * T.alms[1] / n; for (const c of cs) if (c.order < 80) c.order += Math.min(1, d); f.st.alms = (f.st.alms || 0) + x; } }
    f.food -= f.army / N.army.food; if (f.food < 0) { f.food = 0; f.army *= .93; for (const c of cs) c.order -= 3; }
    const need = f.army / N.army.food * 12; if (f.food > need * 1.5 + 2000) { const s = (f.food - need * 1.5 - 2000) * .25; f.food -= s; f.gold += s * N.tax.foodSell; } else if (f.food < need * .25 && f.gold > 300 && f.k) { const b = Math.min(need * .3, f.gold * .4 / N.tax.foodBuy); f.food += b; f.gold -= b * N.tax.foodBuy; }
    const keep = f.gold > 0 ? 1 : 0; for (const o of f.off) if (o.job === 'search' && keep && f.gold > 60) { f.gold -= N.officer.search[0]; o.xp += 1; if (R() < .02 + this.eff(o, 'i') / 3000) f.tre++; if (f.off.length < N.officer.room[0] + N.officer.room[1] * n + f.pres / 260 && this.freeOff.length && R() < N.officer.search[1] + this.eff(o, 'i') / N.officer.search[2]) { const k = Math.floor(R() * this.freeOff.length); f.off.push(this.freeOff.splice(k, 1)[0]); } }
    if (f.off.length < 4 + N.officer.room[1] * n + f.pres / 260 && R() < .012 * sum(cs.map(c => c.b.house))) { const r = () => 35 + Math.floor(R() * 45); f.off.push({ w: r(), i: r(), p: r(), xp: 0, job: null }); }
    f.pres += .15 * f.tech[3] + .2 * sum(cs.map(c => (c.b.temple - 1) * c.m[2])) + (f.league.size ? .8 : 0);
  }
  // ------------------------------------------------------------------ trade --
  sees(f, c) { if (c.owner === f.id || c.posts.has(f.id) || c.owner >= 0 && (f.pact[c.owner] > this.t || f.tp[c.owner])) return true; for (const x of this.own(f)) if (this.V.hop[x.id][c.id] <= N.trade.info) return true; return false; }
  passes(f, c) { return c.owner === f.id || c.owner < 0 || f.tp[c.owner] || f.pact[c.owner] > this.t || f.rel[c.owner] > N.trade.block; }
  paths(f, a) { let r = f.reach.get(a.id); if (r) return r; const n = this.nC, mon = new Float32Array(n).fill(99), hop = new Uint8Array(n), toll = new Uint8Array(n), lair = new Uint8Array(n), done = new Uint8Array(n); mon[a.id] = 0; const ship = a.b.port >= 2, sp = 1 - .03 * f.tech[2];
    for (;;) { let u = -1; for (let i = 0; i < n; i++) if (!done[i] && mon[i] < 90 && (u < 0 || mon[i] < mon[u])) u = i; if (u < 0 || mon[u] > 5) break; done[u] = 1; if (!this.passes(f, this.c[u])) { continue; } const cu = this.c[u];
      const go = (v, w) => { if (mon[u] + w < mon[v]) { mon[v] = mon[u] + w; hop[v] = hop[u] + 1; toll[v] = toll[u] + (this.c[v].owner >= 0 && this.c[v].owner !== f.id && !f.tp[this.c[v].owner] && f.pact[this.c[v].owner] <= this.t ? 1 : 0); lair[v] = lair[u] + (this.c[v].lair ? 1 : 0); } };
      for (const v of this.V.roads[u]) go(v, N.trade.road * sp); if (ship) for (const [v, w] of this.V.wat[u]) go(v, w); void cu; }
    r = { mon, hop, toll, lair }; f.reach.set(a.id, r); return r; }
  price(o, c, kind, val, f, cr) { const d = N.trade.distance; const w = cr && cr.kind === kind ? cr.mul : c.kind === kind ? N.trade.home : N.trade.plain; return N.trade.value[val] * (1 + d[0] * Math.min(d[1], this.V.hop[o.id][c.id])) * w * (1 - c.glut[kind]) * (1 + N.learn.school[2] * f.tech[2] + N.learn.school[1] * f.tech[1]) * (c.posts.has(f.id) ? 1 + N.trade.house[3] : 1) * (1 + this.perk(f, 'trade')) * this.Y(f); }
  // what can be loaded at a: its own special (short crates are bought), the goods of own cities near by, foreign goods held back in the warehouse
  loads(f, a) { const q = this.load(a), own = Math.min(q, a.stock), out = [{ kind: a.kind, val: a.val, o: a, q, own, from: a }]; if (f.me || f.k >= 3 && f.S.merch >= 3) for (const c of this.own(f)) if (c !== a && c.kind !== a.kind && c.stock >= 12 && this.V.hop[c.id][a.id] <= N.trade.keep[2]) out.push({ kind: c.kind, val: c.val, o: c, q: Math.min(q, c.stock), own: Math.min(q, c.stock), from: c }); for (const h of f.hoard) if (h.q >= 10) out.push({ kind: h.kind, val: h.val, o: h.o, q: Math.min(q, h.q), own: Math.min(q, h.q), hoard: h }); return out; }
  // L = what is loaded; cr = the craving the planner believes in; p = how sure it is
  trip(f, a, b, L, cr, p, P) {
    const G = N.trade.glut[0], q = L.q, own = L.own, mon = Math.max(1, Math.ceil(P.mon[b.id])); const sell = x => { const y = this.price(L.o, b, L.kind, L.val, f, x); return q * y * (1 - q * G / 2); };
    const rev = p >= 1 || !cr ? sell(cr) : p * sell(cr) + (1 - p) * sell(null); const q2 = q * .75, y2 = this.price(b, a, b.kind, b.val, f, a.crave), back = Math.max(0, q2 * (y2 * (1 - q2 * G / 2) - N.trade.value[b.val] * 1.04));
    const risk = clamp((N.trade.risk[0] * P.hop[b.id] + N.trade.risk[1] * P.lair[b.id]) * 2 * (1 - .05 * f.tech[2]), 0, .6), toll = N.trade.toll * P.toll[b.id]; const cost = (q - own) * N.trade.value[L.val] * 1.04 + N.trade.wages;
    return { a, b, L, q, own, mon, risk, toll, cost, rev, back, net: (rev * (1 - toll) + back) * (1 - risk * N.trade.risk[2]) - cost - own * N.trade.value[L.val] * (L.hoard ? .8 : .3) };
  }
  // the trade adviser: best visible trips by today's prices. It names rumours but never counts on them, and does not know who else is on the road
  goals(f, a, how) {
    const P = this.paths(f, a), out = [], LL = this.loads(f, a); for (const L of LL) for (const b of this.c) { const mon = P.mon[b.id]; if (b === a || mon > 4.6 || P.hop[b.id] < 1 || !this.passes(f, b) || b.owner === f.id && P.hop[b.id] < 2) continue; const see = this.sees(f, b), last = b.crave && b.crave.left * (f.me ? 1 : 1 + (this.R() - .5) * .5); let cr = see && b.crave && last >= Math.ceil(mon) ? b.crave : null, p = 1, rum = null;
      if (!see && how >= 3 && f.me && !this.o.noRumours) { rum = this.rum.find(r => r.c === b && r.kind === L.kind); if (rum) { cr = { ...rum, mul: rum.mul * N.rumour.first }; p = this.trust(f, rum) * (rum.left >= mon ? 1 : rum.sure ? .2 : .6); } }
      const e = this.trip(f, a, b, L, cr, p, P); e.rum = rum; e.see = see; if (e.cost > f.gold * .6 || how > 1 && e.net < N.trade.minNet) continue; e.v = e.net / (2 * e.mon);
      if (how >= 3) { if (see && cr) e.v *= Math.pow(.96, e.mon); const w = b.owner >= 0 && b.owner !== f.id && this.f[b.owner].wish; if (w && w.kind === L.kind) e.v += 60 / e.mon; }
      if (how >= 4 && see) { let n = 0; for (const g of this.f) if (g !== f) for (const v of g.van) if (v.b === b && v.out && v.kind === L.kind) n++; e.v *= Math.pow(.86, n); }
      if (how >= 3 || !f.me) for (const v of f.van) if (v.b === b && v.out && v.kind === L.kind) e.v *= 1 - v.q * N.trade.glut[0] * .9;
      out.push(e); }
    return out;
  }
  // goods brought home: sell now, or hold them back until somebody longs for them. The ★ always sells.
  keep(f, a, b, q, now) { const T = N.trade, K = T.keep; if (!f.me || f.k < 3 && f.k !== 1 || this.o.trade === 'adviser' || this.o.auto || q < 6) return false; const have = sum(f.hoard.map(h => h.q)), most = K[0] + K[1] * sum(this.own(f).map(c => c.b.market - 1)); if (have + q > most) return false; let h = f.hoard.find(x => x.kind === b.kind && x.o === b);
    if (f.k === 1) { if (this.R() < .5) return false; } else { const same = sum(f.hoard.filter(x => x.kind === b.kind).map(x => x.q)); let p = clamp(.62 - same / 90, .1, .7), mul = 1.8; if (f.k >= 4) { for (const c of this.c) if (c !== a && c.crave && c.crave.kind === b.kind && c.crave.left > 3 && this.sees(f, c)) { p = Math.max(p, .85); mul = Math.max(mul, c.crave.mul); } for (const r of this.rum) if (r.kind === b.kind) p = Math.max(p, .25 + .6 * this.trust(f, r)); } const later = q * T.value[b.val] * (1 + T.distance[0] * 6) * (p * mul + (1 - p) * .8) * .85; if (f.gold < 600 || later < now * T.hold) return false; }
    if (!h) f.hoard.push(h = { kind: b.kind, val: b.val, o: b, q: 0 }); h.q += q; return true; }
  vans(f) {
    const T = N.trade, R = this.R;
    for (const v of f.van) { if (--v.left > 0) continue; const lost = R() < v.risk / 2 ? 1 - T.risk[2] : 1; if (lost < 1) f.st.lost++;
      if (v.out) { v.out = 0; v.left = v.mon; const b = v.b, a = v.a, cr = b.crave, hit = cr && cr.kind === v.kind; const y = this.price(v.from, b, v.kind, v.val, f, cr) * (v.rum && hit ? N.rumour.first : 1), rev = v.q * y * (1 - v.q * T.glut[0] / 2) * lost * v.skill * (1 - v.toll); f.gold += rev; v.got += rev; b.glut[v.kind] = Math.min(T.glut[2], b.glut[v.kind] + v.q * T.glut[0]);
        if (v.rum) { if (!v.rum.sure) { const t = this.track[v.rum.src]; t[v.rum.real ? 0 : 1]++; } if (hit) f.st.rumT++; else { f.st.rumF++; this.rum = this.rum.filter(r => r !== v.rum); } }
        if (hit) { this.star(f, cr.great ? N.star.great : N.star.crave, 0); f.pres += cr.great ? 8 : 3; cr.left -= 1; if (b.owner === f.id) b.order += 3; if (f.me && cr.great) this.say(`great craving served in ${b.key}: ${rev | 0} gold`); }
        if (b.owner >= 0 && b.owner !== f.id) { const h = this.f[b.owner]; h.gold += rev * .04; this.bond(f, h, hit ? 3 : 1.5); const w = h.wish; if (w && w.kind === v.kind && lost === 1) this.grant(f, h); }
        const q2 = v.q * .75 * lost; v.buy = q2 * T.value[b.val] * 1.04; v.q2 = q2; f.gold -= v.buy; if (f.k) f.goods = b.kind; }
      else { const a = v.a, b = v.b; const y = this.price(b, a, b.kind, b.val, f, a.crave); let rev = v.q2 * y * (1 - v.q2 * T.glut[0] / 2) * lost * v.skill; if (this.keep(f, a, b, v.q2 * lost, rev)) rev = 0; else { f.gold += rev; v.got += rev; a.glut[b.kind] = Math.min(T.glut[2], a.glut[b.kind] + v.q2 * T.glut[0]); } const p = v.got - v.buy - v.cost; f.profit += Math.max(0, p); f.tInc += p * .08; f.st.trips++; v.done = 1; v.o.xp += 2 + v.mon * 2; if (f.me) { this.tripSum = (this.tripSum || 0) + p; this.tripMon = (this.tripMon || 0) + 2 * v.mon; } } }
    if (f.van.length) f.van = f.van.filter(v => !v.done); if (f.me) this.check(f); if (!f.S.merch && !f.off.some(o => o.job === 'merch')) return;
    const cs = this.own(f), busy = new Set(f.van.map(v => v.o)), use = {}; for (const v of f.van) use[v.a.id] = (use[v.a.id] || 0) + 1;
    for (const o of f.off) { if (o.job !== 'merch' || busy.has(o) || !cs.length) continue; const from = cs.filter(c => (use[c.id] || 0) < this.slots(c)); if (!from.length) break; if (f.k === 1 && R() < .1 || f.k === 2 && R() < .15) continue;
      let e = null; const how = f.me && (this.o.trade === 'adviser' || this.o.auto) ? 2 : f.k;
      if (f.me && this.o.routes === 'repeat') { f.route = f.route || {}; const a = from[0], r = f.route[a.id]; if (r) { e = this.goals(f, a, 2).find(x => x.b === r); if (!e) continue; } else { e = this.goals(f, a, 3).sort((x, y) => y.v - x.v)[0]; if (e) f.route[a.id] = e.b; } }
      else if (how === 1) { const a = from[Math.floor(R() * from.length)], l = this.goals(f, a, 1); e = l[Math.floor(R() * l.length)]; }
      else { const list = from.sort((a, b) => b.stock * T.value[b.val] - a.stock * T.value[a.val]).slice(0, how >= 4 ? 4 : 2); for (const a of list) for (const x of this.goals(f, a, how)) { const v = x.v * (how >= 3 && (!f.me || x.rum) ? 1 + (R() - .5) * f.noise * .6 : 1); if (!e || v > e.w) { x.w = v; e = x; } } }
      if (!e) continue; let risk = e.risk; const esc = f.k === 1 ? R() < .3 : risk * T.risk[2] * (e.rev + e.back) * (1 - T.escort[1]) > T.escort[0]; f.gold -= e.cost; if (esc) { f.gold -= T.escort[0]; risk *= T.escort[1]; }
      if (e.L.hoard) e.L.hoard.q -= e.own; else e.L.from.stock -= e.own; f.van.push({ o, a: e.a, b: e.b, kind: e.L.kind, val: e.L.val, from: e.L.o, out: 1, left: e.mon, mon: e.mon, risk, toll: e.toll, q: e.q, cost: e.cost + (esc ? T.escort[0] : 0), got: 0, skill: 1 + (this.eff(o, 'i') + this.eff(o, 'p') - 120) / 600, rum: e.rum }); busy.add(o); use[e.a.id] = (use[e.a.id] || 0) + 1; f.st.dec++; }
    if (f.hoard.length) f.hoard = f.hoard.filter(h => h.q >= 3);
    // trading house
    if (f.nPost < Math.min(f.S.houses, T.house[5]) && f.gold > T.house[0] * 2 && f.wood > T.house[1] * 1.3 && R() < .4) { const opt = this.c.filter(c => c.owner >= 0 && c.owner !== f.id && !c.posts.has(f.id) && c.posts.size < T.house[4] && f.rel[c.owner] >= T.houseRel); if (opt.length) { const have = new Set(this.c.filter(c => c.posts.has(f.id) || c.owner === f.id).map(c => c.reg)); const s = c => (have.has(c.reg) ? 0 : 40) + c.town / 10 + f.rel[c.owner] / 4 + (f.k >= 4 ? this.V.links[c.id].length * 4 : 0); const x = f.k === 1 ? opt[Math.floor(R() * opt.length)] : opt.sort((a, b) => s(b) - s(a))[0]; f.gold -= T.house[0]; f.wood -= T.house[1]; x.posts.add(f.id); f.nPost++; f.st.dec++; } }
    // a trade pact opens closed roads and saves tolls
    if (R() < .3) { const g = this.f.filter(g => g.alive && g !== f && !f.tp[g.id] && f.rel[g.id] >= N.deal.trade)[0]; if (g && f.gold > 200) { f.gold -= 60; f.tp[g.id] = g.tp[f.id] = 1; f.reach.clear(); } }
    if (f.me && f.k >= 3 && !this.o.auto && this.t % 4 === 2 && f.gold > 500) { const g = this.neigh(f).filter(g => f.rel[g.id] < N.deal.trade && f.rel[g.id] > -40).sort((a, b) => f.rel[b.id] - f.rel[a.id])[0]; if (g && f.S.merch > 1) { f.gold -= N.deal.gift[0]; this.bond(f, g, 5); } }
  }
  // -------------------------------------------------------------- buildings --
  worth(f, c, b) { const V = f.S.v, B = N.build, val = N.trade.value[c.val], base = (N.tax.industry * c.ind + N.tax.town * c.town); switch (b) {
    case 'farm': return B.farm * N.tax.land * c.land / 12 * V.food + .6;
    case 'market': return B.market * base + V.merch * (B.crates[2] * val * .9 + N.trade.load[1] * val * .10 + 2);
    case 'acad': return B.acad * V.know + B.students; case 'temple': return B.temple * V.cult + B.templeOrder * V.order * .35;
    case 'smith': return B.smith * V.set * .30 + B.smithCost * 50; case 'camp': return B.camp * (c.wp * B.wood * V.wood + c.op * B.ore * V.ore) * .7;
    case 'wall': return V.def * 7 * (1 + this.fear(f)) + (c.call === 4 || c.plan === 4 ? B.pass / 1.5 : 0); case 'port': return B.port + V.merch * (N.trade.load[2] * val * .1 + (c.b.port === 1 ? 14 : 3)); default: return 0; } }
  fear(f) { if (f.fearT === this.t) return f.fear_; const mine = f.army * this.quality(f) + 1; let w = 0; for (const g of this.neigh(f)) if (f.rel[g.id] < 55 && f.pact[g.id] <= this.t) w = Math.max(w, g.army * this.quality(g) / mine); f.fearT = this.t; return f.fear_ = clamp(w - .6, 0, 2.2); }
  callWorth(f, c, g, plan) { if (g === 5 && !c.water) return -1; let l = 0; if (!this.off.line) for (const j of this.V.links[c.id]) { const d = this.c[j], k = d.owner === f.id ? (d.call >= 0 ? d.call : plan ? d.plan : -1) : d.owner >= 0 && f.pact[d.owner] > this.t ? d.call : -1; if (k >= 0 && FED[g].includes(k)) l++; } return (4 * this.worth(f, c, MAIN[g]) + (g === 4 ? 4 * N.build.pass / 1.5 : 0) + 2.5 * this.worth(f, c, KIN[g]) * (GROUP[KIN[g]] === g ? 1 : .4)) * this.fit(c, g) * N.fit.calling * (1 + N.fit.line * Math.min(2, l)); }
  // the plan of a thinking player: which calling each city should grow into, given its stars, the style and its neighbours
  planCity(f) { if (f.k < 3) return; const cs = this.own(f); for (let r = 0; r < 2; r++) for (const c of cs) { if (c.call >= 0) { c.plan = c.call; continue; } let best = -1, bv = -1; for (let g = 0; g < 6; g++) { const v = this.callWorth(f, c, g, f.k >= 3) * (1 + (this.R() - .5) * f.noise * .5); if (v > bv) { bv = v; best = g; } } c.plan = best; }
    if (f.S.road[0] === 'learn' && !cs.some(c => c.plan === 2)) { const c = cs.filter(c => c.call < 0).sort((a, b) => b.apt[2] - a.apt[2] || b.ind + b.town - a.ind - a.town)[0]; if (c) c.plan = 2; } }
  options(f) { const out = []; for (const c of this.own(f)) { if (c.build) continue; const free = this.room(c) - this.used(c); for (const b of BUILDS) { const L = c.b[b]; if (!L || L >= this.topLevel(c, b) || b !== 'house' && free <= 0) continue; out.push({ c, b, L: L + 1, k: this.bCost(f, c, L + 1, b), free }); } } return out; }
  judge(f, x) { const { c, b } = x, g = GROUP[b], cost = x.k[0] + x.k[1] * 1.6 + x.k[2] * 3; let v;
    if (b === 'house') v = N.build.house * (N.tax.industry * c.ind + N.tax.town * c.town) + 5 + (x.free < 2 ? 30 : x.free < 4 ? 8 : 0); else { v = this.worth(f, c, b) * (c.call === g ? c.m[g] : this.fit(c, g)); if (f.k >= 3 && c.plan >= 0) { const m = MAIN[c.plan], need = 5 - c.b[m]; if (b === m) v *= c.call < 0 ? 2 : 1.4; else if (x.free <= need) v *= .12; else if (b === KIN[c.plan]) v *= 1.15; } }
    return v / cost; }
  build(f) {
    const eng = this.n(f, 'eng'), work = sum(eng.map(o => N.build.workRate[0] + this.eff(o, 'p') / N.build.workRate[1])); eng.forEach(o => o.xp += 1.2); const cs = this.own(f), jobs = cs.filter(c => c.build), R = this.R;
    jobs.forEach((c, i) => { c.build.left -= (i <= eng.length ? work / Math.max(1, Math.min(jobs.length, eng.length + 1)) : 0) + (c.gov ? 4 + this.eff(c.gov, 'p') / 20 : 2); if (c.build.left <= 0) { const { b, L } = c.build; c.b[b] = L; c.build = null; f.pres += L * 2; if (L >= 3 && b !== 'house' && c.apt[GROUP[b]] >= 2) this.star(f, N.star.built, b === 'wall' || b === 'smith' ? 1 : 0); if (f.me && L >= 4) this.say(`${c.key}: ${b} ${L}`); } });
    if (f.k >= 3 && cs.some(c => c.plan < 0)) this.planCity(f);
    for (const c of cs) if (c.call < 0 && !c.noCall) { const can = [0, 1, 2, 3, 4, 5].filter(g => c.b[MAIN[g]] >= 3); if (!can.length) continue; let g; if (f.k === 1) g = can[Math.floor(R() * can.length)]; else if (f.k === 2) g = can.sort((a, b) => c.apt[b] - c.apt[a])[0]; else { g = can.sort((a, b) => this.callWorth(f, c, b, true) - this.callWorth(f, c, a, true))[0]; if (g !== c.plan && this.callWorth(f, c, c.plan, true) > 1.25 * this.callWorth(f, c, g, true)) continue; } c.call = g; f.st.calls++; if (c.apt[g] === 3) f.st.call3++; this.star(f, N.star.call[c.apt[g]], g === 4 || g === 3 ? 1 : 0); f.st.dec++; if (f.me) this.say(`${c.key} becomes a ${CALL[g]} (${c.apt[g]} stars)`); }
    // a thinking player takes down what stands in the way of the calling
    if (f.k >= 3 && !(f.me && this.o.auto) && this.t % 3 === 0) for (const c of cs) if (!c.build && c.call >= 0 && c.b[MAIN[c.call]] < 5 && this.room(c) - this.used(c) <= 0 && c.b.house >= 4) { let w = null, wv = 9e9; for (const b of BUILDS) if (b !== 'house' && b !== MAIN[c.call] && c.b[b] > 1) { const v = this.worth(f, c, b) * c.m[GROUP[b]]; if (v < wv) { wv = v; w = b; } } if (w) { const k = N.build['cost' + c.b[w]]; c.b[w]--; f.wood += k[1] * N.build.raze; f.ore += k[2] * N.build.raze; f.st.dec++; } }
    const keep = this.saving(f), most = 1 + Math.floor(cs.length / 3) + (f.gold > 6000 ? 1 : 0);
    for (let k = 0; k < most; k++) { if (f.k === 1 && R() < .25 || f.k === 2 && R() < .3) continue; let L = this.options(f).filter(x => f.gold - keep > x.k[0] * 1.1 && f.wood > x.k[1] && f.ore > x.k[2]); if (this.o.noDefence && f.me) L = L.filter(x => x.b !== 'wall'); if (this.o.noBuild && f.me) L = []; if (this.o.noEconomy && f.me) L = L.filter(x => ['wall', 'smith', 'camp'].includes(x.b)); if (!L.length) break;
      const open = this.o.opening && f.me && this.t < 60 ? this.o.opening : null; let x; if (f.k === 1) x = L[Math.floor(R() * L.length)]; else { const s = f.k === 2 || f.me && this.o.auto; for (const y of L) y.v = (s ? this.face(f, y) : this.judge(f, y) * (1 + (R() - .5) * f.noise)) * (open === y.b ? 5 : 1); x = L.sort((a, b) => b.v - a.v)[0]; }
      f.gold -= x.k[0]; f.wood -= x.k[1]; f.ore -= x.k[2]; x.c.build = { b: x.b, L: x.L, left: N.build.work[x.L] }; f.st.dec++; }
    if (f.wood > 900) { f.wood -= 200; f.gold += 220; } if (f.ore > 700) { f.ore -= 150; f.gold += 330; } if (f.wood < 80 && f.gold > 500) { f.wood += 80; f.gold -= 190; } if (f.ore < 50 && f.gold > 500) { f.ore += 50; f.gold -= 240; }
  }
  // the ★ of the building screen: what pays best in plain gold and food in this city, for a realm without a plan
  face(f, x) { const keep = f.S; f.S = FACE; const c = x.c, g = GROUP[x.b], cost = x.k[0] + x.k[1] * 1.6 + x.k[2] * 3; const v = x.b === 'house' ? N.build.house * (N.tax.industry * c.ind + N.tax.town * c.town) + 5 + (x.free < 2 ? 22 : 0) : this.worth(f, c, x.b) * (c.call === g ? c.m[g] : this.fit(c, g)); f.S = keep; return v / cost; }
  saving(f) { return f.save ? Math.min(f.save, f.gold * .8) : 100 + f.off.length * 5; }
  spend(f) { const rest = f.gold - this.saving(f) - 500; if (rest < 300) return; const s = this.n(f, 'schol').length, w = f.S.v.know * 1.5 >= N.learn.patron[0] * .7; if (s && (f.k === 1 ? this.R() < .3 : f.k === 2 ? this.R() < .5 && w : w)) { const k = Math.min(N.learn.patron[1] * s, rest * .3 / N.learn.patron[0]); f.know += k; f.gold -= k * N.learn.patron[0]; }
    const W = N.work, n = f.works || 0, g = W.cost[0] * Math.pow(W.cost[1], n), cs = this.own(f); if (!f.workLeft && f.gold - this.saving(f) > g * 1.15 && f.wood > W.cost[2] && f.ore > W.cost[3] && (f.k !== 1 || this.R() < .3)) { f.gold -= g; f.wood -= W.cost[2]; f.ore -= W.cost[3]; f.workLeft = W.months; f.st.dec++; }
    if (f.S.army >= .8 || this.fear(f) > .3) { const x = Math.max(0, f.gold - this.saving(f) - 400) * W.gear[0] * (f.S.army >= .8 ? 1 : .5); f.gold -= x; f.gear = (f.gear || 0) + x; } }
  works(f) { if (f.workLeft && --f.workLeft === 0) { const G = N.work.gain, cs = this.own(f), c = cs[Math.floor(this.R() * cs.length)]; f.works = (f.works || 0) + 1; f.cult += G[0]; f.pres += G[1]; if (c) c.order += G[2]; if (f.me) this.say(`great undertaking no. ${f.works}`); } }
  // --------------------------------------------------------------- research --
  research(f) {
    const L = N.learn, cost = (L.cost[0] + L.cost[1] * f.nT) * (1 + L.wide * Math.max(0, this.own(f).length - 3)); if (f.know < cost) return; const R = this.R; const pool = TX.filter(t => !f.known[t.i] && t.i !== f.kept && !(f.gone[t.i] > this.t) && t.s < 5 && (t.needs < 0 || f.known[t.needs])); if (!pool.length) return; f.know -= cost;
    // setting the question: a dearer draw from one school, to finish a pair
    let from = pool; if (f.k >= 3 && !this.off.insight && !(f.me && this.o.auto) && f.know > cost * (L.ask[0] - 1) && (f.k >= 4 || R() < L.ask[1])) { const w = pool.filter(t => PAIR[t.i] && f.known[PAIR[t.i].o]).sort((a, b) => f.S.school[b.s] - f.S.school[a.s])[0]; if (w) { const sc = pool.filter(t => t.s === w.s); if (sc.length >= 2) { from = sc; f.know -= cost * (L.ask[0] - 1); f.st.ask = (f.st.ask || 0) + 1; } } }
    const draw = () => { const w = from.map(t => 1 / (1 + .10 * f.tech[t.s])); let x = R() * sum(w); for (let i = 0; i < from.length; i++) { x -= w[i]; if (x <= 0) return from.splice(i, 1)[0]; } return from.pop(); };
    const hand = []; for (let i = 0; i < 3 && from.length; i++) hand.push(draw()); if (f.kept >= 0) hand.push(TX[f.kept]);
    const pr = t => { if (this.off.insight) return 0; const p = PAIR[t.i]; return !p ? 0 : f.known[p.o] ? 1.5 : hand.some(h => h.i === p.o) || f.kept === p.o ? .7 : f.gone[p.o] > this.t ? 0 : .22; };
    const val = t => f.S.school[t.s] * (f.k >= 3 ? 1 + pr(t) * (f.k >= 4 ? 1.1 : .8) + (R() - .5) * f.noise * .5 : 1); let pick; if (f.k === 1) pick = hand[Math.floor(R() * hand.length)]; else if (f.k === 2 || f.me && this.o.auto) pick = hand.sort((a, b) => FACE.school[b.s] - FACE.school[a.s])[0]; else { hand.forEach(t => t.v = val(t)); pick = hand.sort((a, b) => b.v - a.v)[0]; }
    const rest = hand.filter(t => t !== pick); const keep = f.k === 1 ? rest[Math.floor(R() * rest.length)] : rest[0]; f.kept = keep ? keep.i : -1; for (const t of rest) if (t !== keep) f.gone[t.i] = this.t + L.away;
    f.known[pick.i] = 1; f.nT++; f.tech[pick.s]++; f.pres += 4; f.st.dec++; const p = PAIR[pick.i]; if (p && f.known[p.o] && !this.off.insight) { f.ins++; const a = pick.s, b = TX[p.o].s; f.tech[a] += L.insight[0] - (a === b ? .4 : 0); if (b !== a) f.tech[b] += L.insight[0]; f.cult += L.insight[1]; this.star(f, N.star.insight, a === 4 || b === 4 ? 1 : 0); if (f.me) this.say(`insight: ${TECH.insights[p.n].en}`); }
  }
  // -------------------------------------------------------------- diplomacy --
  agrees(a, b) { if (a.S.army < 1) return true; if (a.me && a.k >= 3 && this.neigh(a).includes(b)) return b.army * this.quality(b) > 1.15 * a.army * this.quality(a) && this.neigh(a).filter(x => a.pact[x.id] > this.t).length < 2; const nb = this.neigh(a); if (!nb.includes(b)) return this.nPact(a) < 5; if (nb.filter(x => a.pact[x.id] > this.t).length >= 2) return false; const r = a.army * this.quality(a) / (b.army * this.quality(b) + 1); return this.R() < clamp(1.1 - .6 * r, .03, .8); }
  sign(f, g) { f.pact[g.id] = g.pact[f.id] = this.t + N.deal.pact[1]; f.pres += 8; g.pres += 8; }
  grant(f, h) { h.wish = null; f.fav++; f.favAll++; this.bond(f, h, N.deal.wish[0]); this.star(f, N.star.wish, 0); f.pres += 6; }
  envoys(f) {
    const D = N.deal, R = this.R, t = this.t; for (const g of this.f) if (g.id > f.id && g.alive) { let r = f.rel[g.id] * D.fade; if (f.pact[g.id] > t) r += .5; f.rel[g.id] = g.rel[f.id] = r; if (f.pact[g.id] === t && r > 35 && this.agrees(f, g) && this.agrees(g, f)) this.sign(f, g); if (r < -45) f.tp[g.id] = g.tp[f.id] = 0; }
    if (!f.wish && R() < D.wish[3]) f.wish = { kind: R() < .75 ? this.kind(this.own(f)[0] || { kind: 0 }) : 8 + Math.floor(R() * 2), left: 9 }; else if (f.wish && --f.wish.left <= 0) f.wish = null;
    const nb = new Set(this.neigh(f).map(g => g.id)), oth = this.f.filter(g => g.alive && g !== f); if (!oth.length) return; const bind = f.S.envoy >= 4;
    for (const o of f.off) { if (o.job !== 'envoy' || f.gold < 200) continue; let g; const val = g => (nb.has(g.id) ? 28 : 0) + (g.style === 'conqueror' && nb.has(g.id) ? 10 : 0) + (f.rel[g.id] > 15 && f.rel[g.id] < 75 ? 24 : 0) + this.own(g).length * 1.6 - (f.rel[g.id] > 82 ? 60 : 0) - (f.rel[g.id] < -40 ? 20 : 0) + (f.k >= 4 && g.wish ? 25 : 0) + (f.k >= 3 && f.pact[g.id] <= t && f.rel[g.id] > 30 ? 12 : 0) + R() * 20 * f.noise;
      if (f.k === 1) g = oth[Math.floor(R() * oth.length)]; else if (f.k === 2) g = oth.sort((a, b) => (nb.has(b.id) - nb.has(a.id)) || f.rel[a.id] - f.rel[b.id])[Math.floor(R() * Math.min(3, oth.length))]; else g = oth.sort((a, b) => { a.v_ = a.v_t === t && a.v_f === f.id ? a.v_ : val(a); a.v_t = t; a.v_f = f.id; b.v_ = b.v_t === t && b.v_f === f.id ? b.v_ : val(b); b.v_t = t; b.v_f = f.id; return b.v_ - a.v_; })[0];
      const lv = f.k === 1 ? Math.floor(R() * 3) : f.gold > 5000 && f.S.envoy > 1 ? 2 : f.gold > 1600 ? 1 : 0, gift = Math.min(D.gift[lv], f.gold * .4); f.gold -= gift; g.gold += gift * .6; o.xp += 1.4;
      this.bond(f, g, (D.envoy ? 0 : 0) + (N.officer.envoy[0] + this.eff(o, 'p') / N.officer.envoy[1]) * D.giftK[lv] * (1 + N.learn.school[3] * f.tech[3] + this.perk(f, 'bind')) * (1 - Math.max(0, f.rel[g.id]) / 130) * (.7 + f.virt / 200) * this.Y(f));
      const w = g.wish; if (w && f.gold > D.wish[2] * 1.5) { const p = f.k === 1 ? .12 : f.k === 2 ? .3 : f.k === 3 ? .55 : .85; const have = w.kind >= 8 || this.own(f).some(c => c.kind === w.kind) || f.goods === w.kind || f.nPost > 4; if (have && R() < p) { f.gold -= D.wish[2]; this.grant(f, g); } }
      if (f.rel[g.id] >= D.pact[0] && f.pact[g.id] <= t && R() < .35 && this.agrees(g, f) && this.agrees(f, g)) { this.sign(f, g); f.st.dec++; if (f.me) this.say(`pact with ${g.key}`); }
      if (f.S.road.includes('bind') && f.rel[g.id] >= D.league[0] && f.pact[g.id] > t && !f.league.has(g.id) && f.pres > D.league[1] && R() < .25) { f.league.add(g.id); f.pres += 12; if (f.me) this.say(`${g.key} joins the league (${f.league.size})`); } }
    if (f.S.army < 1 && !(this.o.noDefence && f.me) && t % 3 === 1) { const q = f.army * this.quality(f), g = this.neigh(f).filter(x => x.S.army >= .8 && f.pact[x.id] <= t && f.rel[x.id] > -55 && x.army * this.quality(x) > .9 * q).sort((a, b) => b.army - a.army)[0]; f.trib = Math.max(1, f.trib - .03);
      if (g) { const ratio = g.army * this.quality(g) / (q + 1), pay = (60 + Math.max(0, f.inc + f.tInc) * D.tribute[1] * D.tribute[0]) * f.trib, will = !f.me ? .3 : f.k === 1 ? .15 : f.k === 2 ? .4 : ratio > 1.25 ? .9 : .4; if (R() < will && f.gold > pay && R() < clamp(.95 - .2 * ratio, .15, .7) && !(g.me && g.S.army >= 1)) { f.gold -= pay; g.gold += pay; f.trib = Math.min(2, f.trib + D.tribute[2]); f.pact[g.id] = g.pact[f.id] = t + D.tribute[0]; this.bond(f, g, 6); f.pres -= 4; if (f.me) this.say(`tribute to ${g.key}`); } } }
    for (const id of [...f.league]) if (!this.f[id].alive || f.rel[id] < 40) f.league.delete(id);
    if (!f.me && R() < .02) { const g = oth[Math.floor(R() * oth.length)]; if (!g.me && f.rel[g.id] > 15 && this.agrees(g, f) && this.agrees(f, g)) { this.sign(f, g); this.bond(f, g, 12); } }
  }
  settle(f) { const cs = this.own(f), n = cs.length; if (f.gold < 520 || f.wood < 80 || f.food < 2200 || n > 2 && f.off.length < n * 1.6) return; if (this.R() > (f.me ? [0, .12, .3, .5, .6][f.k] : f.S.army >= 1 ? .10 : .035)) return; const opt = []; for (const c of cs) for (const j of this.V.links[c.id]) if (this.c[j].owner < 0 && !opt.includes(this.c[j])) opt.push(this.c[j]); if (!opt.length) return;
    const s = c => c.ind + c.town + c.land + (f.k >= 3 ? 150 * Math.max(...c.apt.map((a, g) => a * (g === c.plan ? 1 : .6))) : 0); const x = f.k === 1 ? opt[Math.floor(this.R() * opt.length)] : opt.sort((a, b) => s(b) - s(a))[0]; f.gold -= 400; f.wood -= 80; f.food -= 1500; this.give(x, f); x.order = 58; x.ind *= .8; x.town *= .8; x.land *= .85; f.pres += 12; f.st.settled++; f.st.dec++; this.planCity(f); if (f.me) this.say(`settled ${x.key}`); }
  // -------------------------------------------------------------------- army --
  army(f) {
    const A = N.army, cap = this.cap(f); let want = cap * clamp(f.S.army + (f.S.army < 1 ? this.fear(f) * .3 : 0), .3, 1); if (f.me && f.k === 1) want = cap * .55; if (f.me && f.k === 2) want = cap * clamp(f.S.army + (this.fear(f) > .8 ? .2 : 0), 0, 1); if (this.o.noDefence && f.me) want = cap * .3; if (f.army > cap * 1.1) f.army *= .97;
    want = Math.min(want, (f.food + this.own(f).length * 3500) / 12 * A.food); const room = Math.min(want - f.army, 1200 + 700 * this.own(f).length); if (room > 300) { const n = Math.min(room / 100, f.sets, Math.max(0, f.gold - 80) * .5 / A.set[2]); f.army += n * 100; f.sets -= n; f.gold -= n * A.set[2]; f.elite *= f.army > 0 ? 1 - n * 100 / f.army : 1; }
    else if (f.elite < 1 && f.sets > 15 && f.army > 0 && (f.k !== 1 || this.R() < .3)) { const n = Math.min(f.sets - 10, f.army / 100 * .06 * A.elite[0]); f.sets -= n; f.elite = Math.min(1, f.elite + n / A.elite[0] * 100 / f.army); }
    else if (f.sets > 60) { f.gold += 20 * 7; f.sets -= 20; }
    if (this.t % 4 === 0 && f.S.army >= .8 && f.k >= 2 && f.army > 4000) { const cs = this.own(f), x = this.c.find(c => c.lair && cs.some(d => this.V.hop[d.id][c.id] <= 1)); if (x && this.R() < (f.k >= 3 ? .8 : .4)) { x.lair = 0; f.army *= .985; f.pres += 6; f.gold += 80; this.star(f, N.star.lair, 1); if (x.owner >= 0 && x.owner !== f.id) this.bond(f, this.f[x.owner], 8); } }
  }
  tactics(f) { return f.me ? N.army.tactics[f.k] : 1; }
  strike(f) { const n = this.own(f).length, far = 1 - clamp((n - 6) * N.army.far[0], 0, N.army.far[1]); const led = sum(f.off.map(o => N.army.men[0] + N.army.men[1] * o.w).sort((a, b) => b - a).slice(0, 5)) * 1.15 * (1 + Math.min(1.4, n / 9)); return Math.min(led, (f.army - this.pinned(f)) * .8) * far; }
  aid(g, c, not) { const h = []; for (const x of this.f) if (x.alive && x !== g && x !== not && g.pact[x.id] > this.t && g.rel[x.id] > 45 && this.own(x).some(y => this.V.hop[y.id][c.id] <= 4)) h.push(x.army * this.quality(x) * (g.league.has(x.id) ? N.deal.aid[1] : N.deal.aid[0])); return sum(h.sort((a, b) => b - a).slice(0, g.league.size ? N.deal.aid[3] : N.deal.aid[2])); }
  hired(g) { if (g.style === 'idle' || this.o.noDefence && g.me || g.gold < 600) return 0; const H = N.deal.hire; return Math.min(H[1] + H[2] * g.nPost, (g.gold - 300) * .4 / H[0] * 100) * .8 * (g.k === 1 ? .4 : 1); }
  defence(g, c, a) { const cs = this.own(g), n = cs.length, front = Math.max(1, cs.filter(x => this.V.links[x.id].some(j => this.c[j].owner !== g.id)).length); const own = Math.min(N.army.home[2], g.army * (n === 1 ? .85 : n === 2 ? .7 : clamp(.68 / front + .08, .14, .62))) * this.quality(g) * (1 + this.tactics(g)) / 2 + N.build.militia * c.b.house * c.order / 70;
    let aid = this.aid(g, c, a); if (g.fav > 0 && g.k >= 3 && aid) aid *= 1 + N.deal.favourAid; aid = Math.min(aid, own * N.deal.aid[4]); return { own, aid, hired: this.hired(g), k: N.army.home[0] + N.build.wall * (c.b.wall - 1) * (.5 + c.m[4] / 2) + c.order / 1000 + .025 * g.tech[1] + (n <= 2 ? N.army.home[1] : 0) }; }
  just(f, g, c) { return this.t - f.wronged[g.id] < 24 || g.virt < 35 || c.order < 48 || [...Array(this.f.length).keys()].some(i => f.pact[i] > this.t && this.t - this.f[i].wronged[g.id] < 12); }
  war(f) {
    const W = N.army.war, conq = f.S.army >= 1, me = f.me, R = this.R; if (!me && this.t < 9 || me && !f.S.road.includes('arms')) return; this.submit(f); let p = me ? (conq ? W[2] : W[3]) : (conq ? W[0] : W[1]) * (1 + this.t / 200) * clamp(1.25 - 2 * this.own(f).length / this.nC, .12, 1); if (me && f.trial) p = 0; if (me && conq && f.k === 2) p *= .75; if (R() > p) return;
    const mine = this.own(f), strike0 = this.strike(f), strike = strike0 * this.quality(f) * this.tactics(f); const rent = conq && f.gold > 1200 ? Math.min(N.deal.hire[1] * (me ? 1.4 : 1), (f.gold - 800) * .4 / N.deal.hire[0] * 100) * .8 : 0, force = strike + rent; let best = null, lead = 0; for (const g of this.f) if (g.alive) lead = Math.max(lead, this.own(g).length); const seen = new Set(), all = [];
    for (const c of mine) for (const j of this.V.links[c.id]) { const x = this.c[j]; if (x.owner === f.id || x.owner < 0 || seen.has(j)) continue; seen.add(j); const g = this.f[x.owner], pact = f.pact[g.id] > this.t; if (pact && (!conq || me)) continue; if (g.me && this.t < N.start.grace[g.step - 1]) continue; const D = this.defence(g, x, f), r = force / ((D.own + D.aid + D.hired * .5) * D.k + 500), just = this.just(f, g, x); all.push({ x, g, D, r, just }); const f60 = f.rel[g.id] >= 60;
      let need; if (me) need = f.k === 1 ? 0 : f.k === 2 ? 1.0 : f.k === 3 ? 1.15 : 1.12; else need = 1.05 * (g.me ? N.start.fear[g.step - 1] : 1) + (this.t - g.lastWar > 24 ? clamp(g.pres / 1500, 0, 1.2) * .4 : 0);
      if (me && f.style === 'mixed' && f.k >= 3 && !just) continue; if (r < need || !me && f60 && r < 1.6 || !me && !just && f.S.army < 1 || pact && (r < 2.4 || R() > .25 * (1 - f.virt / 110))) continue;
      let w = r * (1 - f.rel[g.id] / 160) * (x.posts.has(f.id) ? .85 : 1) * (just ? 1.25 : 1); if (me && f.k >= 3) w = Math.min(r, 2) * (1 + (x.ind + x.town + x.land) / 2500) * (just ? 1.35 : 1) * (this.t - g.lastWar < 6 ? 1.2 : 1); if (this.own(g).length === lead && lead / this.nC > .3) w *= 1.5; if (g.trial) w *= 1.8; if (me && f.k === 1) w = R(); if (!best || w > best.w) best = { x, g, D, r, just, w }; }
    if (!best) return; if (me && f.k >= 3 && mean(mine.map(c => c.order)) < 50) return; const { x: c, g, D, just } = best; const march = strike0 / 1000 * N.army.march; if (f.gold < march * 1.1) return; f.gold -= march; f.st.dec++; f.lastWar = this.t; if (!just) { f.lastBad = this.t; for (const h of this.f) if (h.alive && h !== f) this.bond(f, h, -N.army.hate * (conq ? .5 : 1)); f.pres -= 6; } g.wronged[f.id] = this.t;
    if (f.pact[g.id] > this.t) { f.pact[g.id] = g.pact[f.id] = 0; f.pres -= 40; for (const h of this.f) if (h.alive && h !== f) this.bond(f, h, -12); } f.food = Math.max(0, f.food - f.army * .015); this.bond(f, g, -22); f.tp[g.id] = g.tp[f.id] = 0; if (rent) f.gold -= rent / .8 / 100 * N.deal.hire[0]; if (D.hired) g.gold -= D.hired / .8 / 100 * N.deal.hire[0]; if (D.aid && g.fav > 0 && g.k >= 3) g.fav--;
    const r = force * (.8 + R() * .4) / ((D.own + D.aid + D.hired) * D.k + 400), p5 = Math.pow(r, 5), win = R() < p5 / (1 + p5), used = this.strike(f); f.army -= used * N.army.wear[win ? 0 : 1]; g.army *= win ? .74 : .9; for (const o of f.off) if (o.job === 'gen') o.xp += win ? 4 : 2; if (g.me) this.say(`${f.key} attacks ${c.key}: ${win ? 'LOST' : 'held'} (${D.own | 0} + ${D.aid | 0} + ${D.hired | 0} against ${force | 0})`);
    if (!win) { f.pres -= 3; g.pres += 10; this.star(g, N.star.held, 1); return; } if (me) this.say(`took ${c.key} from ${g.key}${just ? ' (just)' : ''}`); if (just) { f.pres += 12; this.star(f, N.star.just, 1); } else this.star(f, .4, 1); this.take(f, g, c); }
  // small neighbours give in to a ruler who already holds a large part of the land
  submit(f) { const s = f.stage.arms; if (!s || f.S.army < .8 || this.t < 24) return; const q = f.army * this.quality(f); for (const g of this.neigh(f)) { if (this.own(g).length > (s >= 2 ? 4 : 2) || g.me || g.league.size || q < N.army.submit[1] * g.army * this.quality(g) || this.R() > (s >= 2 ? N.army.submit[0] : N.army.submit[2]) * (f.me ? 1 : .2) * (f.rel[g.id] < -60 ? .4 : 1)) continue; for (const c of [...this.own(g)]) { this.give(c, f); c.order = 58; c.taken = this.t; } g.alive = false; for (const o of g.off) { o.job = null; if (f.off.length < 6 + 2.6 * this.own(f).length) f.off.push(o); else this.freeOff.push(o); } g.off = []; for (const h of this.f) h.league.delete(g.id); f.pres += 15; f.st.sub = (f.st.sub || 0) + 1; if (f.me) this.say(`${g.key} submits`); return; } }
  take(f, g, c) {
    const R = this.R; this.give(c, f); c.order = 45; c.taken = this.t; c.land *= .92; c.ind *= .9; c.town *= .9; c.posts.delete(f.id); for (const b of BUILDS) if (c.b[b] > 1 && R() < .3) c.b[b]--; if (c.call >= 0 && c.b[MAIN[c.call]] < 3) { c.call = -1; } f.pres += 6; f.st.taken++; g.st.lostC++; f.gold += g.gold * .15; g.gold *= .85; const left = this.own(g).length;
    if (g.off.length > 2 && R() < .5) { const o = g.off.splice(1 + Math.floor(R() * (g.off.length - 1)), 1)[0]; o.job = null; if (f.off.length < 6 + 2.6 * this.own(f).length) f.off.push(o); else this.freeOff.push(o); }
    if (!left && g.exile < 2) { const host = this.f.filter(h => h.alive && h !== g && h !== f && g.rel[h.id] >= 40 && this.own(h).length >= 2).sort((a, b) => g.rel[b.id] - g.rel[a.id])[0], x = host && (this.c.find(y => y.owner < 0) || [...this.own(host)].sort((a, b) => a.ind + a.town - b.ind - b.town)[0]); if (x) { g.exile++; this.give(x, g); x.taken = this.t; g.off = g.off.filter((o, i) => !i || R() < .7); g.army = Math.min(g.army, 7000); g.gold *= .4; g.food = 4000; g.van = []; g.trial = null; if (g.me) this.say(`refuge with ${host.key} in ${x.key}`); return; } }
    if (!left) { g.alive = false; for (const o of g.off.slice(1)) { o.job = null; if (R() < .4 && f.off.length < 6 + 2.6 * this.own(f).length) f.off.push(o); else if (R() < .8) this.freeOff.push(o); } g.off = []; for (const x of this.c) x.posts.delete(g.id); for (const h of this.f) h.league.delete(g.id); if (g === this.P && !this.end) this.end = { how: 'destroyed', t: this.t }; }
  }
  // ----------------------------------------------------------- envy and luck --
  trouble(f) {
    if (this.t % 12 === 0 || !this.avg) { const al = this.f.filter(g => g.alive); this.avg = mean(al.map(g => (g.inc + g.tInc) / Math.max(1, this.own(g).length))) + 1; } const cs = this.own(f), R = this.R; if (!cs.length) return; const mine = (f.inc + f.tInc) / cs.length, guard = clamp(f.army * this.quality(f) / cs.length / 6500 + .12 * (mean(cs.map(c => c.b.wall)) - 1), 0, 1.2), E = N.danger;
    if (R() < (E.envy[0] + E.envy[1] * clamp(mine / this.avg - 1, 0, 2.5) * (1.25 - .75 * guard)) * (f.me ? N.start.envy[f.step - 1] : 1)) { f.st.raids++; f.gold *= 1 - clamp(E.hit[0] - E.hit[1] * guard, E.hit[2], E.hit[0]); const c = cs[Math.floor(R() * cs.length)]; c.stock *= .5; c.order -= 4; if (c.build) c.build.left += 20; }
    const J = N.road.join; if (f.k && f.pres > J[0] && mean(cs.map(c => c.order)) >= J[1]) out: for (const c of cs) for (const j of this.V.links[c.id]) { const x = this.c[j], g = this.f[x.owner]; if (!g || g === f || x.order > J[2] || f.pact[g.id] > this.t || this.own(g).length < 2) continue; if (R() < J[3] * (1 + Math.min(1, f.cult / 1500)) * (this.t - x.taken < 36 ? 2 : 1)) { this.give(x, f); x.order = 62; this.bond(f, g, -18); f.pres += 20; f.st.joined++; if (f.me) this.say(`${x.key} asks to join us`); break out; } }
    if (R() < E.luck) { const c = cs[Math.floor(R() * cs.length)]; if (R() < .45) { if (R() < .5) f.tre++; else f.gold += 120 + Math.max(0, f.inc) * .5; c.order += 3; } else { const s = clamp(1 - .06 * f.tech[0] - .08 * (c.b.temple - 1), .4, 1); c.order -= 8 * s; c.town *= 1 - .06 * s; f.food *= 1 - .1 * s; } }
  }
  // -------------------------------------------------------------- victories --
  stageOf(f, r) {
    const cs = this.own(f), Q = N.road; let s = 0;
    if (r === 'arms') { const x = cs.length / this.nC; for (let i = 0; i < 3; i++) if (x >= Q.arms[i]) s = i + 1; return s; }
    if (r === 'trade') { const reg = new Set(); for (const c of this.c) if (c.posts.has(f.id) || c.owner === f.id) reg.add(c.reg); for (let i = 0; i < 3; i++) if (f.profit >= Q.trade[i] * f.expect && f.nPost >= Q.tradeHouses[i] && reg.size >= Math.min(this.V.regions - 1, Q.tradeRegions[i])) s = i + 1; return s; }
    if (r === 'learn') { const a = Math.max(0, ...cs.map(c => c.b.acad)); for (let i = 0; i < 3; i++) if (f.nT >= Q.learn[i] && (f.ins >= Q.learnInsight[i] || this.off.insight) && f.cult >= Q.learnCulture[i] * f.expect && a >= i + 2) s = i + 1; return s; }
    const al = this.f.filter(g => g.alive).length - 1, np = this.nPact(f), ord = mean(cs.map(c => c.order)), votes = this.votes(f); for (let i = 0; i < 3; i++) if (np >= Math.min(Math.ceil(al * .7), Q.bind[i]) && f.favAll >= Q.bindFavour[i] * f.expect && votes >= Q.bindVotes[i] && ord >= Q.bindOrder[i] && f.pres >= Q.bindPrestige[i] * f.expect && s === i) s = i + 1; return s;
  }
  // how near the third milestone of a road is, 0–1
  near(f, r) { const Q = N.road; return r === 'trade' ? (Math.min(1, f.profit / (Q.trade[2] * f.expect)) + Math.min(1, f.nPost / Q.tradeHouses[2])) / 2 : r === 'learn' ? (Math.min(1, f.nT / Q.learn[2]) + Math.min(1, f.cult / (Q.learnCulture[2] * f.expect))) / 2 : (Math.min(1, this.nPact(f) / Q.bind[2]) + Math.min(1, f.favAll / (Q.bindFavour[2] * f.expect)) + Math.min(1, f.pres / (Q.bindPrestige[2] * f.expect))) / 3; }
  // share of the known world that follows a ruler: own cities, and half of those of treaty partners
  follow(f) { let v = this.own(f).length; for (let i = 0; i < this.f.length; i++) if (f.pact[i] > this.t && this.f[i].alive) v += N.road.both[2] * this.own(this.f[i]).length; return v / this.nC; }
  votes(f) { let v = this.own(f).length; for (const i of f.league) v += this.own(this.f[i]).length; let tot = 0; for (const c of this.c) if (c.owner >= 0) tot++; return v / tot + Math.min(.12, f.pres / 20000) + Math.min(.12, f.favAll * .01); }
  ready(f, k) { const cs = this.own(f), inc = Math.max(80, f.inc + f.tInc), ord = mean(cs.map(c => c.order)); switch (k) {
    case 'siege': { let T = 6000; for (const g of this.neigh(f)) if (f.pact[g.id] <= this.t) T = Math.max(T, this.strike(g) * this.quality(g)); const c = cs[0], D = this.defence(f, c, null); return .3 + .7 * Math.min(1.8, (D.own + D.aid + D.hired * .5) * D.k / T); }
    case 'roads': return .4 + f.army * this.quality(f) / (6000 + cs.length * 3500) * .6 + .03 * f.tech[2]; case 'embargo': return .35 + .15 * this.nPact(f) + .02 * f.nPost; case 'bribe': return .25 + .55 * ord / 72 + .2 * f.virt / 60;
    case 'famine': return .3 + .7 * Math.min(1.5, f.food / (f.army / N.army.food + 1) / 11); case 'spy': return .35 + .4 * ord / 72 + .12 * (mean(cs.map(c => c.b.wall)) - 1) + .02 * f.tech[3]; default: return .3 + .7 * Math.min(1.6, f.gold / (7 * inc)); } }
  victory(f) {
    if (f.me) { const w = this.when = this.when || {}, m = (k, v) => { if (v && w[k] === undefined) w[k] = +(this.t / 12).toFixed(1); }, Q = N.road, cs = this.own(f); m('profit3', f.profit >= Q.trade[2] * f.expect); m('houses3', f.nPost >= Q.tradeHouses[2]); m('tech3', f.nT >= Q.learn[2]); m('ins3', f.ins >= Q.learnInsight[2]); m('cult3', f.cult >= Q.learnCulture[2] * f.expect); m('bind3', f.stage.bind >= 3); m('fav3', f.favAll >= Q.bindFavour[2] * f.expect); m('votes3', this.votes(f) >= Q.bindVotes[2]); m('order3', mean(cs.map(c => c.order)) >= Q.bindOrder[2]); m('pres3', f.pres >= Q.bindPrestige[2] * f.expect); m('trade3', f.stage.trade >= 3); m('learn3', f.stage.learn >= 3); m('arms1', f.stage.arms >= 1); m('arms2', f.stage.arms >= 2); m('mar', f.mar >= Q.bothMerit[0]); m('civ', f.civ >= Q.bothMerit[1]); m('gold5k', f.gold >= 5000); }
    if (f.won) return; const Q = N.road, R = this.R, T = N.trial; const n = this.own(f).length; if (n / this.nC >= Q.arms[2]) return this.win(f, 'arms'); f.save = 0; if (!f.k) return;
    for (const r of ['arms', 'trade', 'learn', 'bind']) { if (this.t % 2 && !f.me) break; const s = this.stageOf(f, r); if (s > (f.top?.[r] || 0)) { f.top = f.top || {}; f.top[r] = s; f.gold = Math.max(0, f.gold - N.road.stake[s - 1] * f.expect); f.pres += 25 * s; if (f.me) this.say(`milestone: ${r} ${s}/3`); } f.stage[r] = r === 'arms' ? s : Math.max(s, f.stage[r] && s >= f.stage[r] - 1 ? f.stage[r] : s); }
    if (f.trial) { const X = f.trial, inc = Math.max(80, f.inc + f.tInc); X.left--; X.age++; const x = X.tests[0]; if (!this.holds(f)) { X.left += 2; if (++X.bad > 6) { f.trial = null; f.wait = this.t + T.again; return; } }
      if (x && X.age >= x.at - T.warn && !this.off.tests) { const need = x.need; const prep = T.prep[0] * (f.me ? T.prep[1 + f.k] : .5) * clamp((X.age - x.at + T.warn) / T.warn, 0, 1); let r = this.ready(f, x.k) + x.plus + prep; const pay = () => { if (r >= need * 1.02) return false; if (f.fav > 0 && f.k >= 3 && !x.f1) { f.fav--; x.f1 = 1; x.plus += T.favour; } else if (f.gold > T.gold[0] * inc && !x.g1) { f.gold -= T.gold[0] * inc; x.g1 = 1; x.plus += T.gold[1]; } else if (f.tre > 0 && !x.t1) { f.tre--; x.t1 = 1; x.plus += T.treasure; } else return false; r = this.ready(f, x.k) + x.plus + prep; return true; };
        const p = f.me ? [0, .25, .6, 1, 1][f.k] : .6; if (R() < p) { pay(); if (f.k >= 3) pay(); }
        if (X.age >= x.at) { X.tests.shift(); f.st.tests++; if (r < need) { f.st.fail++; X.left += T.delay; f.gold *= .9; if (f.me) this.say(`trial: ${x.k} failed (${r.toFixed(2)} of ${need.toFixed(2)})`); if (++X.fails >= T.fails) { f.st.lostTrial = (f.st.lostTrial || 0) + 1; f.trial = null; f.wait = this.t + T.again; if (f.me) this.say('the trial is lost'); return; } } else { if (f.me) this.say(`trial: ${x.k} met (${r.toFixed(2)} of ${need.toFixed(2)})`); this.star(f, .5, x.k === 'siege' || x.k === 'roads' ? 1 : 0); } } }
      if (!f.me && this.P && this.P.alive && this.P.k >= 2 && X.left % 3 === 0 && this.P.gold > 900 && !this.P.league.has(f.id) && !this.off.race && R() < N.rival.hinder[1] * N.rival.eager[this.P.k]) { this.P.gold -= N.rival.hinder[0]; X.left += N.rival.hinder[2]; }
      if (X.left <= 0) this.win(f, X.road); return; }
    if (f.me && f.k >= 2 && f.S.road.length === 1 && this.closed.has(f.S.road[0])) { f.shut = f.shut || this.t; if (this.t - f.shut >= (f.k === 2 ? 12 : 3)) { const o = ['trade', 'learn', 'bind'].filter(r => !this.closed.has(r)).sort((a, b) => f.stage[b] - f.stage[a] || this.near(f, b) - this.near(f, a))[0]; if (o) { f.S = STYLES[{ trade: 'trader', learn: 'scholar', bind: 'diplomat' }[o]]; f.shut = 0; f.st.pivot = (f.st.pivot || 0) + 1; this.say(`turns to the road ${o}`); } } }
    // an expert who is stuck turns to the road that is nearer
    if (f.me && f.k >= 4 && this.t >= N.rival.turn[0] && this.t % 12 === 0 && !f.S.road.includes('both')) { const r = f.S.road[0], open = ['trade', 'learn', 'bind'].filter(x => x !== r && !this.closed.has(x)).sort((a, b) => this.near(f, b) - this.near(f, a))[0], own = r === 'arms' ? n / this.nC / Q.arms[2] : this.near(f, r); if (r === 'arms' ? own < .45 && f.mar >= 5 && this.t >= 1.5 * N.rival.turn[0] : open && f.stage[r] < 3 && this.near(f, open) > own + N.rival.turn[1]) { f.S = r === 'arms' ? STYLES.mixed : STYLES[{ trade: 'trader', learn: 'scholar', bind: 'diplomat' }[open]]; if (r === 'arms') f.style = 'mixed'; f.st.pivot = (f.st.pivot || 0) + 1; this.say(`turns to the road ${r === 'arms' ? 'both' : open}`); } }
    if (f.style === 'conqueror' || this.t < f.wait) return; const quiet = this.t - f.lastBad >= Q.quiet[0] && this.t - f.lastWar >= Q.quiet[1];
    for (const r of f.S.road) { if (r === 'arms' || this.closed.has(r)) continue; if (r === 'both') { if (!(this.follow(f) >= Q.both[0] * Math.min(1, f.expect) && f.mar >= Q.bothMerit[0] * f.expect && f.civ >= Q.bothMerit[1] * f.expect && Math.max(f.stage.trade, f.stage.learn, f.stage.bind) >= Q.both[1])) continue; } else if (f.stage[r] < 3) continue; if (!f.me && (this.off.race || this.t < N.rival.first || R() > N.rival.dither)) continue;
      const g = r === 'trade' ? Q.tradeStake[0] : r === 'learn' ? Q.learnStake[0] : r === 'bind' ? Q.bindStake : Q.bothStake; f.save = g * 1.05; if (!quiet) continue; if (r === 'trade' && f.tre < Q.tradeStake[1]) { if (f.gold > 1500 && R() < .3) { f.tre++; f.gold -= 700; } continue; } if (r === 'learn') { if (f.wood < Q.learnStake[1] && f.gold > 400) { f.wood += 60; f.gold -= 140; } if (f.ore < Q.learnStake[2] && f.gold > 400) { f.ore += 40; f.gold -= 190; } if (f.wood < Q.learnStake[1] || f.ore < Q.learnStake[2]) continue; }
      if (f.gold < g) continue; if (f.me && N.trial.spokes[f.k] && this.t - (f.waitSince ??= this.t) < 18 && TESTS.filter(k => this.ready(f, k) >= N.trial.need[0]).length < N.trial.spokes[f.k]) { f.save = 0; continue; } f.waitSince = undefined; f.gold -= g; if (r === 'trade') f.tre -= Q.tradeStake[1]; if (r === 'learn') { f.wood -= Q.learnStake[1]; f.ore -= Q.learnStake[2]; } const L = Math.round(Q.hold[['trade', 'learn', 'bind', 'both'].indexOf(r)] * (f.me ? 1 : N.rival.hold)), pool = [...TESTS].sort(() => R() - .5);
      f.trial = { road: r, left: L, age: 0, bad: 0, fails: 0, tests: pool.slice(0, T.tests).map((k, i) => ({ k, at: Math.round((i + 1) * L / (T.tests + .3)), need: N.trial.need[0] + N.trial.need[1] * R(), plus: 0, n: 0 })) }; if (f.me) this.say(`proclaims: ${r}; tests ${f.trial.tests.map(x => x.k).join(', ')}`); for (const h of this.f) if (h.alive && h !== f && !f.league.has(h.id)) this.bond(f, h, -8); return; }
  }
  holds(f) { const r = f.trial.road; return r === 'trade' ? f.nPost >= N.road.tradeHouses[2] - 2 : r === 'learn' ? this.own(f).some(c => c.b.acad >= 4) : r === 'bind' ? this.nPact(f) >= 2 && f.league.size >= 1 : this.follow(f) >= N.road.both[0] * Math.min(1, f.expect) * .8; }
  win(f, how) { f.won = how; f.trial = null; if (f.me) { if (!this.end) this.end = { how, t: this.t }; this.say(`VICTORY: ${how}`); } else { this.rivalWins.push({ how, t: this.t, who: f.key }); if (how === 'arms') { if (!this.end && this.P) this.end = { how: 'lost', t: this.t }; } else if (this.t < 9999) this.closed.add(how); if (this.o.log) this.say(`rival ${f.key} completes ${how}`); } }
  snapshot(f) { const cs = this.own(f), q = this.quality(f), al = this.aid(f, cs[0] || this.c[0], null), pr = cs.map(c => BUILDS.map(b => Math.max(0, c.b[b] - 1))); let same = 0, n = 0; for (let i = 0; i < pr.length; i++) for (let j = i + 1; j < pr.length; j++) { const d = sum(pr[i].map((x, k) => x * pr[j][k])), a = Math.sqrt(sum(pr[i].map(x => x * x)) * sum(pr[j].map(x => x * x))); if (a) { same += d / a; n++; } }
    return { cities: cs.length, tax: f.inc, trade: f.tInc, inc: f.inc + f.tInc, gold: f.gold, pile: f.gold / Math.max(60, f.inc + f.tInc), men: f.army, army: f.army * q, reach: f.army * q + al + this.hired(f), field: this.strike(f) * q + al + this.hired(f), tech: f.nT, ins: f.ins, cult: f.cult, posts: f.nPost, pacts: this.nPact(f), pres: f.pres, boon: f.nBoon, hands: this.steps(f), same: n ? same / n : NaN, fav: f.favAll, lv: mean(cs.map(c => sum(BUILDS.map(b => Math.max(0, c.b[b] - 1))))) }; }
  yearEnd() { if (this.P) this.years.push(this.P.alive ? { ...this.snapshot(this.P), dec: this.P.st.dec, over: this.end ? 1 : 0 } : null); const al = this.f.filter(f => f.alive); this.world.push({ alive: al.length, top: Math.max(...al.map(f => this.own(f).length)) }); }
  run() { const T = (this.o.years || 25) * 12; while (this.t < T && !(this.end && !this.o.watch && (!this.o.full || !this.P.alive))) this.month(); return this; }
}
const FACE = { v: { food: .12, wood: 1.6, ore: 2.6, know: 3, cult: 1.5, def: .8, set: 6, order: 3, merch: .8 }, school: [1, 1.05, 1.2, 1.1, .9], army: .7, merch: 3, houses: 4 };
module.exports = { Campaign, N, start, view, STARTS, STYLES, LEVEL, mean, median, sum };
if (require.main === module) require('./sim-report.js').main(process.argv.slice(2));
