'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世（和平玩法）的规则（design-v4/growth2/IMPLEMENTATION.md；数字在 js/growth-data.js 的 N）
   本文件：开关、状态与存档、一国一库（金粮归国库，物料在城里）、物料产出。官职、城、学问、明断见后文各节。
   开关 SG.Growth.enabled = false 时不建任何状态：其余部分与没有本模块时相同。
   状态（全部是普通 JSON）
     G.growth = { v, seed, f: { 势力: { step, nat, gold, food, tre, … } }, … }      顶层存档键 'growth'（SG.MigrateV4，engage 之后）
     city.gr  = { b: [九座建筑的等级 1–5，次序 = BUILDS], m: { 物料: 数量 }, st: 特产箱数, g / r: 无主之城自己的金 / 粮, … }
   一国一库：有主之城的 c.gold / c.food 读写的都是本国国库（SG.Growth.adopt 装的存取器）；全国之和一律用 SG.goldOf(f) / SG.foodOf(f)。
   随机数：不用 SG.Random 也不用 Math.random；每条规则用自己的种子流 rng(标签…)，读档后走同样的路。
   本文件不碰画面。
   ========================================================================== */
(function () {
  const SG = window.SG;
  const D = () => SG.GrowthData;
  const N = SG.GrowthData ? SG.GrowthData.N : null;
  const G = () => SG.G;
  const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
  const r1 = x => Math.round(x * 10) / 10;
  const sum = (a, f) => { let s = 0; for (const x of a) s += f ? f(x) : x; return s; };

  const BUILDS = Object.freeze(['farm', 'market', 'acad', 'temple', 'smith', 'camp', 'wall', 'port', 'house']);
  const BI = {}; BUILDS.forEach((b, i) => { BI[b] = i; });
  const CALLS = Object.freeze(['granary', 'emporium', 'learning', 'forge', 'stronghold', 'harbour']);
  const GROUP = {}; for (const b of BUILDS) GROUP[b] = SG.GrowthData ? SG.GrowthData.BUILDING[b].call : null;

  const Growth = { enabled: true, version: 1, saveKeys: ['growth'], BUILDS, BI, CALLS, GROUP, N, stats: {} };
  Growth.on = () => { const g = SG.G; return Growth.enabled !== false && !!(g && g.growth); };
  const on = Growth.on;
  Growth.st = () => (G() ? G().growth : null);
  Growth.fac = f => { const s = Growth.st(); return s ? s.f[f] || null : null; };

  // ---------------------------------------------------------------- 随机 --
  function hash32(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  Growth.hash = hash32;
  function rngOf(g, tag, more) {
    const k = SG.SeededRandom(hash32(((g.growth && g.growth.seed) || g.seed) + '|' + g.monthIndex + '|' + tag + '|' + more.join('|')));
    const next = () => k.nextDouble();
    return { next, int: n => Math.floor(next() * n), pick: a => a[Math.floor(next() * a.length)], span: (a, b) => a + next() * (b - a), chance: p => next() < p };
  }
  Growth.rng = (tag, ...more) => rngOf(G(), tag, more);

  // ---------------------------------------------------------------- 城的固定资料 --
  const infos = new Map();
  function info(c) {
    const key = typeof c === 'string' ? c : c.key;
    let i = infos.get(key);
    if (i) return i;
    const d = D(), row = d.CITY[key], F = d.CITY_FIELDS, o = {};
    if (row) F.forEach((k, n) => { o[k] = row[n]; });
    else {
      if (typeof console !== 'undefined') console.warn('SG.Growth: city without growth data: ' + key);
      Object.assign(o, { region: 'far', culture: 'han', good: '粮谷', kind: 1, value: 1, common: '麻布', wood: 1, ore: 1, stars: '111110', water: 0, gift: '', giftFx: '', giftV: 0, marks: '10000' });
    }
    o.key = key; o.apt = {}; CALLS.forEach((k, n) => { o.apt[k] = +o.stars[n]; });
    o.mark = { wood: o.wood, ore: o.ore }; d.MARKS.forEach((k, n) => { if (+o.marks[n]) o.mark[k] = +o.marks[n]; });
    o.kindId = d.KIND[o.kind];
    infos.set(key, Object.freeze(o));
    return o;
  }
  Growth.info = info;

  // ---------------------------------------------------------------- 一国一库 --
  // 有主之城：金粮在国库；无主之城：各有各的（gr.g / gr.r）
  function adopt(g, c) {
    const seat = (k, own) => Object.defineProperty(c, k, {
      enumerable: true, configurable: true,
      get() { const f = c.owner >= 0 ? g.growth.f[c.owner] : null; return f ? f[k] : c.gr[own] || 0; },
      set(v) { const f = c.owner >= 0 ? g.growth.f[c.owner] : null; if (f) f[k] = v; else c.gr[own] = Math.round(v); },
    });
    seat('gold', 'g'); seat('food', 'r');
  }
  // 无主之城归了某国：城里自己的金粮入国库
  function sweep(g) { for (const c of g.cities) if (c.owner >= 0 && c.gr && (c.gr.g || c.gr.r)) { const f = g.growth.f[c.owner]; f.gold += c.gr.g || 0; f.food += c.gr.r || 0; delete c.gr.g; delete c.gr.r; } }
  Growth.sweep = () => sweep(G());
  // 存档时每城记国库的一份：关掉本模块读这份存档时，全国之和仍是对的
  Growth.share = function (g, c, k) { const f = c.owner >= 0 && g.growth ? g.growth.f[c.owner] : null; return f ? Math.floor(f[k] / Math.max(1, g.cityCount(c.owner))) : c[k]; };
  // 攻下一城：败方失去国库的一份（城越少份越大，至少一成半；末城全部），胜方得其半数
  Growth.spoils = function (s, A, Df) {
    const g = G(), a = Growth.fac(A); if (!a) return { gold: 0, food: 0 };
    let gold = 0, food = 0;
    if (Df >= 0 && Growth.fac(Df)) { const d = Growth.fac(Df), n = g.cityCount(Df), k = n <= 0 ? 1 : Math.max(0.15, 1 / (n + 1)); gold = Math.floor(d.gold * k); food = Math.floor(d.food * k); d.gold -= gold; d.food -= food; gold = gold >> 1; food = food >> 1; }
    a.gold += gold + s.atkGold; a.food += food + s.atkFood; sweep(g);
    return { gold, food };
  };

  // ---------------------------------------------------------------- 建筑等级 --
  // 开局：由城的地力推出（SG.CityLayout 的五阶）；旧存档：不低于玩家看到的样子
  const STAGE = { farm: 'farms', market: 'market', acad: 'academy', temple: 'temple', smith: 'workshop', camp: 'workshop', wall: 'walls', port: 'harbour', house: 'houses' };
  function firstLevels(g, c, old) {
    const w = info(c).water, L = SG.CityLayout; let st = null;
    try { if (L) st = L.stages(L.ctxFor(g, c), null, true); } catch (e) { st = null; }
    const b = BUILDS.map(k => { if (k === 'port' && !w) return 0; const s = st ? Math.max(0, st[STAGE[k]]) : 1; return old ? (k === 'camp' ? 1 + (s >> 1) : s + 1) : 1 + (s >> 1); });
    if (!old) while (usedOf(b) > roomOf(c, b) - 1) { let low = -1, v = 9; BUILDS.forEach((k, i) => { if (k === 'house' || b[i] < 2) return; const q = b[i] * 10 + info(c).apt[GROUP[k]]; if (low < 0 || q < v) { low = i; v = q; } }); if (low < 0) break; b[low]--; }
    // 画面上的样子不因此变矮：z = 开局的阶 − （等级 − 1），画的阶 = 等级 − 1 + z
    b.z = BUILDS.map((k, i) => (old || k === 'camp' ? 0 : Math.max(0, (st ? Math.max(0, st[STAGE[k]]) : 0) - Math.max(0, b[i] - 1)))).join('');
    return b;
  }
  const usedOf = b => { let s = 0; for (let i = 0; i < 8; i++) s += Math.max(0, b[i] - 1); return s; };
  const roomOf = (c, b) => N.build.room[0] + N.build.room[1] * (b[BI.house] - 1) + (c.industry + c.land + c.town > 2100 ? N.build.room[2] : 0);
  Growth.level = (c, b) => (c.gr ? c.gr.b[BI[b]] : 1);
  Growth.room = c => ({ used: usedOf(c.gr.b), all: roomOf(c, c.gr.b) + (Growth.knows && Growth.knows(c.owner, 'yingzao') ? 1 : 0) });

  // ---------------------------------------------------------------- 物料 --
  const MAT = SG.GrowthData ? Object.keys(SG.GrowthData.MATERIAL) : [];
  Growth.MAT = MAT;
  Growth.storeRoom = c => 100 * Growth.level(c, 'market') + 100;
  Growth.stock = (c, m) => (c.gr && c.gr.m[m]) || 0;
  Growth.addStock = function (c, m, n) { const v = r1((c.gr.m[m] || 0) + n); if (v < -0.001) throw new Error('SG.Growth: store below zero ' + c.key + ' ' + m + ' ' + v); if (v > 0) c.gr.m[m] = v; else delete c.gr.m[m]; };
  // 每月产出（与月末同一段代码）
  function matOut(c) {
    const i = info(c), k = 1 + N.build.camp * (Growth.level(c, 'camp') - 1) * Growth.fit(c, 'forge'), o = {};
    for (const m in i.mark) if (i.mark[m]) o[m] = r1(i.mark[m] * D().MATERIAL[m].perMark * (m === 'wood' || m === 'ore' ? k * (1 + Growth.giftShare(c, m)) : m === 'horse' && Growth.knows && Growth.knows(c.owner, 'liangma') ? 1.3 : 1));
    return o;
  }
  Growth.matOut = matOut;
  Growth.giftShare = (c, fx) => { const i = info(c); return i.giftFx === fx ? i.giftV : 0; };
  Growth.stars = (c, call) => info(c).apt[call] || 0;
  Growth.fit = (c, call) => N.fit.stars[Growth.stars(c, call)];
  function matMonth(g, ctx) {
    for (const c of g.cities) {
      if (c.owner < 0 || !c.gr) continue;
      const o = matOut(c), top = Growth.storeRoom(c); let got = 0;
      for (const m in o) {
        Growth.addStock(c, m, o[m]);
        const over = r1(c.gr.m[m] - top);
        if (over > 0) { Growth.addStock(c, m, -over); got += over * D().MATERIAL[m].sell; }
      }
      if (got > 0) { got = Math.round(got); c.gold += got; if (c.owner === g.player) (ctx.surplus = ctx.surplus || []).push({ city: c.id, gold: got }); }
    }
  }

  // ---------------------------------------------------------------- 状态 --
  function natureOf(g, f, rnd) {
    const d = D(), fa = g.factions[f], row = d.RULER[fa.key], r = g.generals[fa.ruler];
    let nat = row ? (row.by && row.by[g.scenario]) || row.nature : null;
    if (!nat) { const w = r ? r.war : 60, i = r ? r.intel : 60, p = r ? r.pol : 60, v = fa.virtue; nat = w >= 74 && v < 70 ? 'conqueror' : v >= 74 ? 'diplomat' : i >= 74 ? 'scholar' : p >= 66 ? 'trader' : w >= 70 ? 'conqueror' : f % 2 ? 'trader' : 'idle'; }
    if (rnd && rnd.chance(1 / 6)) { const l = ['conqueror', 'trader', 'scholar', 'diplomat', 'mixed'].filter(x => x !== nat); nat = rnd.pick(l); }
    return nat;
  }
  function newFac() { return { step: 3, nat: 'mixed', gold: 0, food: 0, tre: 1 }; }
  function newCityState(g, c, old) {
    const b = firstLevels(g, c, old), gr = { b, z: b.z, m: {}, st: N.trade.start }; delete b.z;
    c.gr = gr;
    const o = matOut(c), k = old ? 12 : 6;
    for (const m in o) gr.m[m] = Math.round(Math.min(Growth.storeRoom(c), o[m] * k));
    if (!old) for (const m of ['wood', 'ore']) gr.m[m] = Math.max(10, gr.m[m] || 0);
    return gr;
  }
  function build(g, old) {
    g.growth = { v: Growth.version, seed: (hash32('growth|' + g.seed) % 999999) + 1, f: {} };
    for (const fa of g.factions) {
      const s = g.growth.f[fa.id] = newFac();
      const cs = g.citiesOf(fa.id);
      s.gold = Math.round(sum(cs, c => c.gold)); s.food = Math.round(sum(cs, c => c.food));
      if (!old && SG.Difficulty) { let q = null; try { q = SG.Difficulty.of(g, fa.id); } catch (e) { q = null; } if (q) s.step = q.step; }
      s.nat = natureOf(g, fa.id, old ? null : rngOf(g, 'nature', [fa.id]));
    }
    for (const c of g.cities) { const own = c.owner < 0 ? [c.gold, c.food] : null; newCityState(g, c, old); if (own) { c.gr.g = Math.round(own[0]); c.gr.r = Math.round(own[1]); } adopt(g, c); }
    Growth.parts.forEach(p => p.begin && p.begin(g, old));
  }
  // 后文各节（官职、城、学问……）登记自己的初始与补齐
  Growth.parts = [];
  Growth.init = g => build(g, false);
  Growth.migrate = (g, from) => { if (from === 0) return build(g, false); return build(g, true); };
  Growth.load = function (g) {
    if (!g.growth || !g.growth.f) return build(g, true);
    for (const fa of g.factions) if (!g.growth.f[fa.id]) g.growth.f[fa.id] = newFac();
    for (const c of g.cities) { if (!c.gr || !Array.isArray(c.gr.b)) { const own = c.owner < 0 ? [c.gold, c.food] : null; newCityState(g, c, true); if (own) { c.gr.g = own[0]; c.gr.r = own[1]; } } adopt(g, c); }
    Growth.parts.forEach(p => p.load && p.load(g));
  };

  SG.Growth = Growth;
  // ---------------------------------------------------------------- 接入 --
  Growth.install = function () {
    if (Growth.installed || !SG.StrategyAI || !SG.StrategyAI.on) return;
    Growth.installed = true;
    const A = SG.StrategyAI;
    A.on('snapshot', ctx => sweep(ctx.g), { owner: 'growth', when: on, order: 1 });
    A.on('income', ctx => matMonth(ctx.g, ctx), { owner: 'growth', when: on, order: 20 });
    Growth.reinstall();
  };
  Growth.reinstall = () => { if (Growth.installed) Growth.parts.forEach(p => { if (!p._in && p.install) { p._in = true; p.install(SG.StrategyAI); } }); };
  Growth.install();
})();
