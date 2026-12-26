'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世 · 电脑君主与推荐（SG.GrowthAI；design-v4/growth2/IMPLEMENTATION.md §9）
   同一套估价既给电脑用，也给画面上的 ★ 与「代为安排」用：
     worth(f, c, b)  一级建筑每月值多少（按性情的看重）    judge → 值 / 价     star(c) → 本城最划算的一项（按均衡的眼光，不含伏笔）
     callWorth(c, k) 选某种所长值多少                      month(f)  电脑一国的一个月（在 planFaction 之前；至多六个决定）
   ========================================================================== */
(function () {
  const SG = window.SG, Gr = SG.Growth;
  if (!SG.GrowthData || !Gr || !Gr.assign) return;
  const D = SG.GrowthData, N = D.N, B = N.build, BUILDS = Gr.BUILDS, CALLS = Gr.CALLS, GROUP = Gr.GROUP;
  const G = () => SG.G, cl = (x, a, b) => (x < a ? a : x > b ? b : x);
  const AI = { stats: { built: 0, calls: 0, assigned: 0, ms: 0 }, mods: [] };
  const FACE = { v: { food: .12, know: 3, cult: 1.5, def: .8, set: 6, order: 3, merch: .8 }, school: [1, 1.05, 1.2, 1.1, .9] };
  AI.FACE = FACE;

  // 边上的压力 0–2.2
  AI.fear = function (f) {
    const g = G(); let mine = 1, w = 0; const foes = new Map();
    for (const c of g.citiesOf(f)) { mine += g.troopsIn(c); for (const j of c.links) { const o = g.cities[j].owner; if (o >= 0 && o !== f && !g.allied(o, f)) foes.set(o, 1); } }
    for (const o of foes.keys()) { let t = 0; for (const c of g.citiesOf(o)) t += g.troopsIn(c); w = Math.max(w, t / mine); }
    return cl(w - .6, 0, 2.2);
  };
  // 一级 b 每月的好处，折成金（未乘本地成效）
  AI.worth = function (c, b, V, fear) {
    const i = Gr.info(c), val = N.trade.value[i.value], base = Gr.taxBase(c);
    switch (b) {
      case 'farm': return B.farm * N.tax.land * c.land / 12 * V.food + .6;
      case 'market': return B.market * base + V.merch * (B.crates[2] * val * .9 + N.trade.load[1] * val * .1 + 2);
      case 'acad': return B.acad * V.know + B.students;
      case 'temple': return B.temple * V.cult + B.templeOrder * V.order * .35;
      case 'smith': return B.smith * V.set * .3 + B.smithCost * 50;
      case 'camp': return B.camp * (i.wood * B.wood * 1.6 + i.ore * B.ore * 3) * .7;
      case 'wall': return V.def * 7 * (1 + fear) + (c.gr.call === 'stronghold' ? B.pass / 1.5 : 0);
      case 'port': return B.port + V.merch * (N.trade.load[2] * val * .1 + (Gr.level(c, 'port') === 1 ? 14 : 3)) + (SG.Trade && SG.Trade.sea && SG.Trade.sea.port(c) ? V.merch * (Gr.level(c, 'port') === 1 ? 5 : 2) : 0);
      default: return 0;
    }
  };
  AI.callWorth = function (c, k, V, fear) {
    if (k === 'harbour' && !Gr.info(c).water) return -1;
    const m = Gr.MAIN[k], q = Gr.KIN[k];
    return (4 * AI.worth(c, m, V, fear) + (k === 'stronghold' ? 4 * B.pass / 1.5 : 0) + 2.5 * AI.worth(c, q, V, fear) * (GROUP[q] === k ? 1 : .4)) * N.fit.stars[Gr.stars(c, k)] * N.fit.calling * (1 + N.fit.line * Gr.lines(c, k));
  };
  AI.bestCall = function (c, V, fear, only) { let b = null, v = -1; for (const k of CALLS) { if (only && !Gr.canCall(c, k).ok) continue; const w = AI.callWorth(c, k, V, fear); if (w > v) { v = w; b = k; } } return b ? { k: b, v } : null; };
  // 城中可建的各项：[{ b, L, cost, v }]，v = 每金的好处
  AI.options = function (c, V, fear, plan) {
    const r = Gr.room(c), free = r.all - r.used, out = [];
    for (const b of BUILDS) {
      const can = Gr.canBuild(c, b); if (!can.ok) continue;
      const k = Gr.buildCost(c, b, can.L), price = k.gold + k.wood * 1.6 + k.ore * 3; let v;
      if (b === 'house') v = B.house * Gr.taxBase(c) + 5 + (free < 2 ? 28 : free < 4 ? 8 : 0);
      else { v = AI.worth(c, b, V, fear) * Gr.fitB(c, b); if (plan) { const m = Gr.MAIN[plan], need = 5 - Gr.level(c, m); if (b === m) v *= c.gr.call ? 1.4 : 2; else if (free <= need) v *= .12; else if (b === Gr.KIN[plan]) v *= 1.15; } }
      out.push({ b, L: can.L, cost: k, v: v / price });
    }
    return out.sort((x, y) => y.v - x.v);
  };
  // 画面上的 ★：老实而朴素——眼下每金最值的一项（玩家的打算计入看重）
  AI.star = function (c) { if (c.gr.site) return null; const S = Gr.fac(c.owner).goal ? Gr.styleOf(c.owner) : FACE, l = AI.options(c, S.v, AI.fear(c.owner), c.gr.call || null); return l[0] ? l[0].b : null; };

  // ---------------------------------------------------------------- 一国的一个月 --
  AI.reserve = f => 150 + 8 * G().generalsOf(f).length + ((Gr.fac(f) || {}).sv || 0);   // sv：要昭告天下的国家在攒钱
  AI.month = function (f) {
    const g = G(), F = Gr.fac(f), cs = g.citiesOf(f); if (!F || !cs.length || f === g.player) return;
    const t0 = SG.now ? SG.now() : 0, S = Gr.styleOf(f), V = S.v, k = Gr.rng('ai', f), fear = AI.fear(f);
    if ((g.monthIndex + f) % 3 === 0) { Gr.assign(f); AI.stats.assigned++; }
    let left = 6;
    // 选定所长
    for (const c of cs) { if (left <= 0) break; if (c.gr.call || c.gr.noCall > g.monthIndex) continue; const b = AI.bestCall(c, V, fear, true); if (!b) continue; const want = AI.bestCall(c, V, fear, false); if (want.k !== b.k && want.v > 1.35 * b.v) continue; Gr.setCall(c, b.k); AI.stats.calls++; left--; }
    // 营建：在余钱的一份之内；六成取第一，否则第二（可以被胜过）
    const share = S.army >= 1 ? .4 : .6; let purse = (F.gold - AI.reserve(f)) * share;
    const sites = cs.filter(c => !c.gr.site); if (sites.length > 5) { const a = k.int(sites.length); sites.push(...sites.splice(0, a)); sites.length = 5; }
    let n = Math.min(left, 1 + Math.floor(cs.length / 3));
    if (purse > 200) for (const c of sites) {
      if (n <= 0) break; const plan = c.gr.call || (AI.bestCall(c, V, fear, false) || {}).k, L = AI.options(c, V, fear, plan); if (!L.length) continue;
      const x = L[k.chance(.6) || L.length < 2 ? 0 : 1]; if (x.cost.gold > purse) continue;
      const b = Gr.buildBill(c, x.b), al = { move: true, buy: true }, p = SG.Cost.solve(b, 1, al); if (p.state !== 'ok' || p.gold > purse * 1.2) continue;
      if (SG.Cost.pay(b, p, al).ok) { purse -= p.gold; n--; left--; AI.stats.built++; Gr.stat(f, 'dec'); }
    }
    for (const m of AI.mods) { left -= m(f, { S, V, k, fear, F, cs }) || 0; }
    if (SG.now) AI.stats.ms += SG.now() - t0;
  };
  SG.GrowthAI = AI;
})();
