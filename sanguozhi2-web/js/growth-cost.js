'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世 · 造价（SG.Cost；design-v4/growth2/IMPLEMENTATION.md §6.8–6.10）
   凡是要花东西的事都是一张「账单」（Bill），由同一个算法算出怎么凑齐、差什么、能做多少：
     旧装备回收 → 本城库存 → 本城铺子现打（缺的零件先打零件，直到木与矿）→ 从相连的己方城调来 → 市面上买 → 还差
   算（solve / most）从不改动状态；付（pay）先重算一遍，与先前一样或更便宜才一次付清。
   调货：相连己方城之间当月送到，按路程收脚钱（N 无此数：CART）——不设「在途」，玩家不必等一个月再回来点一次。
   不碰画面、不取随机数。
   ========================================================================== */
(function () {
  const SG = window.SG;
  const D = SG.GrowthData, Gr = SG.Growth;
  if (!D || !Gr) return;
  const N = D.N, G = () => SG.G;
  const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
  const r1 = x => Math.round(x * 10) / 10;
  const MAT = D.MATERIAL, REC = D.RECIPE, UNIT = D.UNIT, ANIMAL = { horse: 1, camel: 1, elephant: 1 };
  const CART = 0.15, HEAVY = 5;               // 脚钱：每单位每段路；牲口一群抵五件
  const wt = m => (ANIMAL[m] ? HEAVY : 1);
  const matName = m => (m === 'treasure' ? '宝材' : MAT[m].name);

  const rec = (c, m) => (Gr.recipe && c ? Gr.recipe(c.owner, m) : REC[m]);   // 各国所学不同，用料也不同（js/growth-learn.js）
  const cartK = c => (!Gr.knows || !c ? 1 : Gr.knows(c.owner, 'tongyi') ? 0 : Gr.knows(c.owner, 'muniu') ? .5 : 1);
  const Cost = { CART, stats: { solves: 0, pays: 0 } };
  Cost.name = matName;

  // ---- 铺子一月的工、市面一月的货 ----
  const mon = c => { const m = G().monthIndex; if (!c.gr.use || c.gr.use[0] !== m) return [m, 0, 0]; return c.gr.use; };   // [月, 已用的工, 已买卖的货]
  Cost.workOf = c => r1((N.build.smithBase + N.build.smith * (Gr.level(c, 'smith') - 1) * Gr.fit(c, 'forge')) * (1 + Gr.giftShare(c, 'smith')) * (Gr.yieldOf ? Gr.yieldOf(c.owner) : 1));
  Cost.workFree = c => r1(Math.max(0, Cost.workOf(c) - mon(c)[1]));
  Cost.marketOf = c => 40 + 40 * (Gr.level(c, 'market') - 1);
  Cost.marketFree = c => Math.max(0, Cost.marketOf(c) - mon(c)[2]);
  function use(c, work, goods) { const u = mon(c).slice(); u[1] = r1(u[1] + work); u[2] = r1(u[2] + goods); c.gr.use = u; }
  Cost.price = m => (m === 'treasure' ? 700 : MAT[m].buy);
  Cost.sellPrice = m => MAT[m].sell;
  Cost.stock = (c, m) => (c.gr && c.gr.m[m]) || 0;
  Cost.keepMin = (c, m) => (c.gr && c.gr.keep && c.gr.keep[m]) || 0;

  // 与 c 相连的己方城，近的在前（一张账单只算一次）
  function linked(c) {
    const g = G(), seen = new Set([c.id]), out = []; let q = [c.id], d = 0;
    while (q.length) { const nx = []; d++; for (const id of q) for (const j of g.cities[id].links) { if (seen.has(j)) continue; seen.add(j); const n = g.cities[j]; if (n.owner !== c.owner) continue; out.push({ c: n, d }); nx.push(j); } q = nx; }
    return out;
  }
  Cost.linked = linked;

  // ================================================================ 算 --
  /* solve(bill, q, allow) → { q, rows: [{ m, need, back, have, make, move, buy, short, uses, from }], gold, food, treasure, work, workFree, months, state, short: 总缺, dear: 买货钱 } */
  Cost.solve = function (b, q, allow) {
    allow = allow || {}; Cost.stats.solves++;
    const c = b.city, own = c && c.gr, L = {}, need = b.need ? b.need(q) : {}, back = b.back ? b.back(q) : {}, rows = [];
    let work = 0, buyN = 0, buyGold = 0, cart = 0, touched = false;
    const wf = own ? (b.work ? Math.max(0, Cost.workFree(c) - b.work(q)) : Cost.workFree(c)) : 0, mf = own ? Cost.marketFree(c) : 0, sm = own ? Gr.level(c, 'smith') : 0;
    const get = m => { if (L[m] === undefined) L[m] = own ? Math.max(0, Math.floor((c.gr.m[m] || 0) - (allow.keep ? 0 : Cost.keepMin(c, m)))) : 0; return L[m]; };
    const oth = allow.move && own ? b._oth || (b._oth = linked(c)) : [], O = {};
    const far = (o, m) => { const k = o.c.id + m; if (O[k] === undefined) O[k] = Math.max(0, Math.floor((o.c.gr.m[m] || 0) - Cost.keepMin(o.c, m))); return O[k]; };
    const moves = [];
    const bring = (m, n) => { let got = 0; for (const o of oth) { if (got >= n) break; const t = Math.min(n - got, far(o, m)); if (t <= 0) continue; O[o.c.id + m] -= t; got += t; cart += t * wt(m) * o.d * CART * cartK(c); const e = moves.find(x => x.from === o.c.id && x.m === m); if (e) e.n += t; else moves.push({ from: o.c.id, m, n: t }); } return got; };
    // 打一件 m（缺的零件先打）：成了就从 L 里扣料，不成一概不动
    const one = (m, uses, depth) => {
      const r = rec(c, m); if (!r || depth > 4 || sm < r.smithy || work + r.work > wf + 1e-9) return false;
      const sv = Object.assign({}, L), w0 = work, u0 = Object.assign({}, uses), mv = moves.map(x => Object.assign({}, x)), o0 = Object.assign({}, O), ct0 = cart;
      work += r.work;
      for (const p in r.from) for (let i = 0; i < r.from[p]; i++) {
        if (get(p) >= 1) { L[p]--; uses[p] = (uses[p] || 0) + 1; continue; }
        if (one(p, uses, depth + 1)) { L[p]--; continue; }
        if (allow.move && bring(p, 1)) { uses[p] = (uses[p] || 0) + 1; continue; }
        for (const k in L) delete L[k]; Object.assign(L, sv); work = w0; for (const k in uses) delete uses[k]; Object.assign(uses, u0); moves.length = 0; for (const x of mv) moves.push(x); for (const k in O) delete O[k]; Object.assign(O, o0); cart = ct0; return false;
      }
      get(m); L[m] += r.makes; return true;
    };
    for (const m in need) {
      const n = Math.ceil(need[m] - 1e-6); if (n <= 0 || m === 'treasure') continue;
      const r = { m, need: n, back: Math.min(n, Math.floor(back[m] || 0)), have: 0, make: 0, move: 0, buy: 0, short: 0, uses: {} }; let left = n - r.back;
      r.have = Math.min(left, get(m)); L[m] -= r.have; left -= r.have;
      while (left > 0 && !b.noMake && one(m, r.uses, 0)) { L[m]--; r.make++; left--; }
      if (left > 0 && allow.move) { const a = moves.length, t = bring(m, left); r.move = t; left -= t; void a; }
      if (left > 0 && allow.buy) { const t = Math.min(left, Math.floor((mf - buyN) / wt(m))); if (t > 0) { r.buy = t; buyN += t * wt(m); buyGold += t * MAT[m].buy; left -= t; } }
      r.short = left; rows.push(r);
    }
    for (const m in back) { const over = Math.floor(back[m]) - (rows.find(r => r.m === m) || { back: 0 }).back; if (over > 0) { get(m); L[m] += over; } }
    if (own && !allow.keep) for (const m in L) if ((c.gr.m[m] || 0) - L[m] > 0 && Cost.keepMin(c, m)) touched = true;
    const gold = Math.ceil((b.gold ? b.gold(q) : 0) + buyGold + cart), food = b.food ? Math.ceil(b.food(q)) : 0, tre = need.treasure || 0;
    const f = b.f !== undefined ? b.f : c ? c.owner : G().player, purse = SG.goldOf(f) - (b.reserve || 0), larder = SG.foodOf(f), F = Gr.fac(f), short = rows.reduce((s, r) => s + r.short, 0);
    const lim = (b.limits ? b.limits(q) : []).filter(x => !x.ok);
    const state = lim.length ? 'blocked' : short || tre > (F ? F.tre : 0) || (b.work && b.work(q) > Cost.workFree(c)) ? 'short' : gold > purse ? 'poor' : food > larder ? 'hungry' : 'ok';
    return { q, rows, gold, food, treasure: tre, buyGold: r1(buyGold), cart: r1(cart), work: r1(work + (b.work ? b.work(q) : 0)), workFree: own ? Cost.workFree(c) : 0, months: b.months ? b.months(q) : 0, state, short, blocked: lim[0] || null, touched, purse, moves, left: L, buyN };
  };
  const fine = s => s.state === 'ok';
  // 至多能做多少（单调，二分）
  Cost.most = function (b, allow) {
    const st = b.step || 1, top = Math.floor((b.max || 0) / st), lo0 = 0; let lo = lo0, hi = Math.max(0, top);
    if (b.max > top * st && fine(Cost.solve(b, b.max, allow))) return b.max;            // 不足一步的零头
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (fine(Cost.solve(b, m * st, allow))) lo = m; else hi = m - 1; }
    return lo * st;
  };
  Cost.payable = (b, q, allow) => fine(Cost.solve(b, q, allow));

  // ================================================================ 付 --
  /* pay(bill, plan, allow) → { ok, why, plan, res }：重算；贵了或缺了就什么也不拿 */
  Cost.pay = function (b, plan, allow) {
    const p = Cost.solve(b, plan.q, allow), g = G();
    if (!fine(p)) return { ok: false, why: Cost.why(b, p), plan: p };
    if (p.gold > plan.gold) return { ok: false, changed: true, why: '库中有变，请再看一眼。', plan: p };
    const c = b.city, f = b.f !== undefined ? b.f : c.owner, F = Gr.fac(f);
    if (c && c.gr) {
      for (const m in p.left) { const v = Cost.stock(c, m) - (Math.floor(Math.max(0, Cost.stock(c, m) - (allow && allow.keep ? 0 : Cost.keepMin(c, m)))) - p.left[m]); if (v > 0) c.gr.m[m] = r1(v); else delete c.gr.m[m]; }
      for (const x of p.moves) Gr.addStock(g.cities[x.from], x.m, -x.n);
      if (p.work || p.buyN) use(c, p.work, p.buyN);
    }
    F.gold -= p.gold; F.food -= p.food; if (p.treasure) F.tre -= p.treasure;
    Cost.stats.pays++;
    const res = b.run ? b.run(p) : undefined;
    if (SG.Events) SG.Events.emit('growth:stock', c);
    return { ok: true, why: '', plan: p, res };
  };
  // 一句话说明为什么不行
  Cost.why = function (b, p) {
    if (p.state === 'blocked') return p.blocked.text;
    if (p.state === 'poor') return `金不足（需 ${p.gold}，国库 ${Math.max(0, Math.floor(p.purse))}）`;
    if (p.state === 'hungry') return `粮不足（需 ${p.food}）`;
    if (p.treasure > (Gr.fac(b.f !== undefined ? b.f : b.city.owner) || { tre: 0 }).tre) return `宝材不足（需 ${p.treasure}）`;
    const s = p.rows.filter(r => r.short);
    if (s.length) return '缺' + s.map(r => matName(r.m) + ' ' + r.short).join('、');
    if (p.work > p.workFree) return '铺子这个月的工不够';
    return '';
  };

  // ================================================================ 出路 --
  /* ways(bill, q, allow) → [{ k, q?, gold?, months?, from?, on }]：每条都是一次点按能做到的事 */
  Cost.ways = function (b, q, allow) {
    allow = allow || {}; const p = Cost.solve(b, q, allow), out = [], c = b.city; if (fine(p) && !allow.move && !allow.buy && !allow.keep) return out;
    const t = (k, a) => { const s = Cost.solve(b, q, Object.assign({}, allow, a)); return s.short < p.short || fine(s) && !fine(p) ? { k, gold: s.gold - p.gold, left: s.short, from: s.moves.length } : null; };
    if (allow.move) out.push({ k: 'move', on: true }); else { const w = p.short ? t('move', { move: true }) : null; if (w) out.push(w); }
    if (allow.buy) out.push({ k: 'buy', on: true }); else { const w = p.short ? t('buy', { buy: true }) : null; if (w) out.push(w); }
    if (allow.keep) out.push({ k: 'keep', on: true }); else if (p.touched || p.short) { const w = t('keep', { keep: true }); if (w) out.push(w); }
    if (p.short && c && c.gr) {
      const s = p.rows.find(r => r.short && REC[r.m]); if (s && (Gr.level(c, 'smith') < rec(c, s.m).smithy || p.workFree - p.work < rec(c, s.m).work)) out.push({ k: 'smith', m: s.m });
      const o = Gr.matOut(c); let mo = 0; for (const r of p.rows) if (r.short) { const y = o[r.m]; mo = y ? Math.max(mo, Math.ceil(r.short / y)) : 99; } if (mo && mo <= 12) out.push({ k: 'wait', months: mo });
    }
    if (p.state === 'poor') { const inc = Gr.income ? Gr.income(c ? c.owner : G().player) : 0; if (inc > 0) { const mo = Math.ceil((p.gold - p.purse) / inc); if (mo <= 12) out.push({ k: 'wait', months: mo }); } }
    if (!fine(p) && b.max) { const n = Cost.most(b, allow); if (n > 0 && n < q) out.push({ k: 'fewer', q: n }); }
    return out;
  };

  // ================================================================ 各种账单 --
  const sets = n => Math.ceil(n / 100 - 1e-9);
  const times = (o, k) => { const r = {}; for (const m in o) r[m] = o[m] * k; return r; };
  const armOf = gen => (SG.Arms ? SG.Arms.of(gen) : gen.arm || 'inf');
  const unitOf = id => UNIT[id] || UNIT.inf;
  Cost.unit = unitOf;

  // 征兵（一位武将）
  Cost.recruit = function (c, gen, o) {
    o = o || {}; const u = unitOf(armOf(gen)), base = SG.Commands.recruitRoom(c, gen);
    return { kind: 'recruit', title: '征兵', icon: 'recruit', city: c, gen, step: 100, min: 100, max: base, reserve: o.reserve || 0,
      need: q => times(u.needs, sets(q)), gold: q => q / SG.Econ.troopsPerGold(c, gen),
      after: q => [{ icon: 'troops', from: gen.troops, to: gen.troops + q }], run: p => SG.Commands.enlist(c, gen, p.q, p.gold) };
  };
  // 补满全城：按武力先后分给城中诸将（一枚账单）
  Cost.refill = function (c, o) {
    o = o || {}; const g = G(), offs = g.officersIn(c).filter(x => x.troops < SG.maxTroops(x) && (!o.only || o.only(x))).sort((a, b) => b.war - a.war || a.id - b.id);
    const pop = Math.floor(c.population / 10), max = Math.min(pop, offs.reduce((s, x) => s + SG.maxTroops(x) - x.troops, 0));
    const split = q => { const l = []; for (const x of offs) { if (q <= 0) break; const n = Math.min(q, SG.maxTroops(x) - x.troops); if (n > 0) l.push({ gen: x, n }); q -= n; } return l; };
    return { kind: 'refill', title: '全城征兵', icon: 'recruit', city: c, step: 100, min: 100, max, reserve: o.reserve || 0, split, offs,
      need: q => { const r = {}, k = {}; for (const x of split(q)) k[armOf(x.gen)] = (k[armOf(x.gen)] || 0) + x.n; for (const a in k) for (const m in unitOf(a).needs) r[m] = (r[m] || 0) + unitOf(a).needs[m] * sets(k[a]); return r; },
      gold: q => split(q).reduce((s, x) => s + x.n / SG.Econ.troopsPerGold(c, x.gen), 0),
      after: q => [{ icon: 'troops', from: g.troopsIn(c), to: g.troopsIn(c) + q }],
      run: p => { const l = split(p.q); let left = p.gold; l.forEach((x, i) => { const k = i === l.length - 1 ? left : Math.round(p.gold * x.n / p.q); left -= k; SG.Commands.enlist(c, x.gen, x.n, k); }); return { gens: l.length, troops: p.q, cost: p.gold }; } };
  };
  // 改编
  Cost.convert = function (c, gen, id, o) {
    o = o || {}; const from = unitOf(armOf(gen)), to = unitOf(id), k = sets(gen.troops), A = SG.Arms;
    return { kind: 'convert', title: '改编', icon: 'troops', city: c, gen, arm: id, step: gen.troops || 1, min: gen.troops, max: gen.troops, reserve: o.reserve || 0,
      need: q => (q ? times(to.needs, k) : {}), back: q => { const r = {}; if (q) for (const m in from.needs) r[m] = from.needs[m] * k * (Gr.knows && Gr.knows(c.owner, 'guiju') ? 1 : ANIMAL[m] ? D.CONVERT.animalsBack : D.CONVERT.back); return r; }, gold: () => 0,
      limits: () => { const w = A.canChange(gen, id, c, true); return [{ ok: w.ok, text: w.why }]; },
      after: () => [{ icon: 'train', from: gen.training, to: Math.max(20, gen.training - D.CONVERT.trainLoss) }],
      run: () => { gen.eq = 0; return A.convert(gen, id); } };
  };
  // 精装：每百人三套，gen.eq 由 0 到 1
  Cost.elite = function (c, gen) {
    const u = unitOf(armOf(gen)), k = sets(gen.troops), full = N.army.elite[0] * k, have = Math.round((gen.eq || 0) * full);
    return { kind: 'elite', title: '精装', icon: 'gr.armour', city: c, gen, step: 1, min: 1, max: Math.max(0, full - have), need: q => times(u.fine, q), gold: () => 0,
      after: q => [{ icon: 'war', from: '+' + Math.round((gen.eq || 0) * N.army.elite[1] * 100) + '%', to: '+' + Math.round((have + q) / Math.max(1, full) * N.army.elite[1] * 100) + '%' }],
      run: p => { gen.eq = Math.min(1, Math.round((have + p.q) / Math.max(1, full) * 100) / 100); return gen.eq; } };
  };
  // 打造物料（长枪、铠甲……）：q 件
  Cost.craft = function (c, m) {
    const r = rec(c, m), per = r.makes;
    return { kind: 'craft', title: matName(m), icon: 'gr.' + m, city: c, m, step: per, min: per, max: 60 * per, need: q => times(r.from, Math.ceil(q / per)), gold: () => 0, work: q => r.work * Math.ceil(q / per),
      limits: () => [{ ok: Gr.level(c, 'smith') >= r.smithy, text: `铁匠铺需 ${r.smithy} 级`, way: 'smith' }],
      after: q => [{ icon: 'gr.' + m, from: Math.floor(Cost.stock(c, m)), to: Math.floor(Cost.stock(c, m)) + q }], run: p => { Gr.addStock(c, m, p.q); return p.q; } };
  };
  // 单纯花钱花料的事：{ gold, food, wood, ore, treasure }
  Cost.plain = function (c, cost, o) {
    const need = {}; for (const m in cost) if (MAT[m] || m === 'treasure') need[m] = cost[m];
    return Object.assign({ kind: 'plain', title: '', city: c, step: 1, min: 1, max: 1, noMake: true, need: q => times(need, q), gold: q => (cost.gold || 0) * q, food: q => (cost.food || 0) * q }, o || {});
  };

  // ================================================================ 电脑与老指令 --
  // 不经面板的征兵：玩家只用本城现有的（{}），电脑可以调、可以买
  Cost.allowFor = c => (c.owner === G().player ? {} : { move: true, buy: true });
  // 按预算把城里能征的都征了 → { gens, troops, cost }
  Cost.refillNow = function (c, o) {
    o = o || {}; const b = Cost.refill(c, o), al = o.allow || Cost.allowFor(c); if (o.max) b.max = Math.min(b.max, o.max);
    const q = Cost.most(b, al); if (!q) return { gens: 0, troops: 0, cost: 0 };
    const r = Cost.pay(b, Cost.solve(b, q, al), al); return r.ok ? r.res : { gens: 0, troops: 0, cost: 0 };
  };
  // 市场买卖
  Cost.buyNow = function (c, m, n) { n = Math.min(n, Math.floor(Cost.marketFree(c) / wt(m))); const F = Gr.fac(c.owner), g = Math.ceil(n * MAT[m].buy); if (n <= 0) return { ok: false, why: '市面上这个月的货已买空' }; if (F.gold < g) return { ok: false, why: `金不足（需 ${g}）` }; F.gold -= g; Gr.addStock(c, m, n); use(c, 0, n * wt(m)); if (SG.Events) SG.Events.emit('growth:stock', c); return { ok: true, n, gold: g }; };
  Cost.sellNow = function (c, m, n) { n = Math.min(n, Math.floor(Cost.stock(c, m))); if (n <= 0) return { ok: false, why: '没有可卖的' }; const g = Math.floor(n * MAT[m].sell); Gr.fac(c.owner).gold += g; Gr.addStock(c, m, -n); if (SG.Events) SG.Events.emit('growth:stock', c); return { ok: true, n, gold: g }; };
  // 己方相连两城之间调货（当月送到，付脚钱）
  Cost.sendGold = (a, b, m, n) => { const o = linked(a).find(x => x.c === b); return o ? Math.ceil(n * wt(m) * o.d * CART * cartK(a)) : -1; };
  Cost.sendNow = function (a, b, m, n) { n = Math.min(n, Math.floor(Cost.stock(a, m)), Math.floor(Gr.storeRoom(b) - Cost.stock(b, m))); if (n <= 0) return { ok: false, why: '没有可运的，或对方仓库已满' }; const g = Cost.sendGold(a, b, m, n); if (g < 0) return { ok: false, why: '两城不相连' }; const F = Gr.fac(a.owner); if (F.gold < g) return { ok: false, why: `金不足（需 ${g}）` }; F.gold -= g; Gr.addStock(a, m, -n); Gr.addStock(b, m, n); if (SG.Events) SG.Events.emit('growth:stock', a); return { ok: true, n, gold: g }; };
  SG.Cost = Cost;
})();
