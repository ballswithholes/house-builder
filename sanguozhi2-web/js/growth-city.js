'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世 · 官职与城（design-v4/growth2/IMPLEMENTATION.md §6.2–6.4）
   官职：武将任一职，每月自己做事，不必点击。没有任职、本月未行动的武将 = 空闲的人手（取代令牌：GameState.tokens 在治世中即空闲人数）。
     gov 太守（一城一人：城 .governor）  eng 工官  mer 商官  sch 学士  env 使者（对一国）  sea 访贤   其余 = 将军
     状态 G.growth.job = { 武将: [职, 势力, 对象] }；太守不在此表，读 city.governor。
   城：九座建筑（等级 city.gr.b）· 定位 city.gr.call（六种，选定后主建筑可到 5 级）· 供应线（相邻的己方或盟邦之城）· 工地 city.gr.site
   月末（income 相，order 10）：太守理政、税外收入、营建、学问与文化、访贤、民心、国库上限与赈施
   偏离设计之处（记在 IMPLEMENTATION.md 末）：任文职者只是补不满兵（带兵上限 × N.army.civil），已有的兵不散。
   ========================================================================== */
(function () {
  const SG = window.SG, Gr = SG.Growth;
  if (!SG.GrowthData || !Gr) return;
  const D = SG.GrowthData, N = D.N, B = N.build, BI = Gr.BI, BUILDS = Gr.BUILDS, CALLS = Gr.CALLS, GROUP = Gr.GROUP;
  const G = () => SG.G, on = Gr.on;
  const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
  const sum = (a, f) => { let s = 0; for (const x of a) s += f ? f(x) : x; return s; };
  const r1 = x => Math.round(x * 10) / 10;

  // ================================================================ 人 --
  const JOBS = ['gov', 'eng', 'mer', 'sch', 'env', 'sea', 'dri'];
  Gr.JOBS = Object.freeze(JOBS);
  Gr.civLevel = gen => Math.min(9, (gen.level || 1) >> 1);
  // 文职的本领：属性（含装备、伤病）× (1 + 每两级 2 %)
  Gr.civ = (gen, k) => (SG.Mods && SG.Mods.eff ? SG.Mods.eff(gen, k) : gen[k]) * (1 + N.officer.level * Gr.civLevel(gen));
  const present = x => !x.dead && !(x.away && x.away.until > G().monthIndex) && !(x.injury && x.injury.away && x.injury.until > G().monthIndex);
  function job(gen) {
    const s = Gr.st(); if (!s || gen.faction < 0 || gen.dead) return 'gen';
    const c = G().cities[gen.city]; if (c && c.governor === gen.id && c.owner === gen.faction) return 'gov';
    const j = s.job && s.job[gen.id]; return j && j[1] === gen.faction ? j[0] : 'gen';
  }
  Gr.job = job;
  Gr.jobTo = gen => { const j = Gr.st().job[gen.id]; return j && j[1] === gen.faction && j[2] !== undefined ? j[2] : -1; };
  Gr.staff = (f, j) => G().generalsOf(f).filter(x => !x.dead && job(x) === j);
  // 学士的席位：各城书院等级之和；商官：各城商队数之和
  Gr.seats = function (f, j) { const cs = G().citiesOf(f); return j === 'sch' ? sum(cs, c => Gr.level(c, 'acad')) : j === 'mer' ? sum(cs, slots) : j === 'gov' || j === 'dri' ? cs.length : 99; };
  Gr.canJob = function (gen, j) {
    if (gen.faction < 0 || gen.dead) return { ok: false, why: '不在麾下' };
    if (j === 'gen' || j === job(gen)) return { ok: true };
    if (j === 'sch' || j === 'mer') { const n = Gr.staff(gen.faction, j).length, m = Gr.seats(gen.faction, j); if (n >= m) return { ok: false, why: j === 'sch' ? `书院只有 ${m} 席——扩建书院` : `只有 ${m} 支商队——扩建市场或港口` }; }
    if (j === 'dri') { const o = Gr.staff(gen.faction, 'dri').find(x => x.city === gen.city); if (o) return { ok: false, why: `城中已有教头${o.name}` }; }
    return { ok: true };
  };
  // 任命（to：使者的对象势力）。太守另占一城之职：原太守退为将军
  Gr.setJob = function (gen, j, to) {
    const s = Gr.st(), can = Gr.canJob(gen, j); if (!can.ok) return can;
    const c = G().cities[gen.city];
    if (j !== 'gov' && c && c.governor === gen.id) c.governor = -1;
    delete s.job[gen.id];
    if (j === 'gov') c.governor = gen.id;
    else if (j !== 'gen') { s.job[gen.id] = [j, gen.faction]; if (j === 'env' && to !== undefined && to >= 0) s.job[gen.id].push(to); }
    if (SG.Events) SG.Events.emit('growth:job', gen, j);
    return { ok: true };
  };
  // 空闲：无职、本月未行动、在城中
  Gr.idle = f => G().generalsOf(f).filter(x => !x.moved && present(x) && job(x) === 'gen');
  Gr.hands = f => G().generalsOf(f).filter(x => !x.moved && present(x));
  function hookTokens(g) {
    Object.defineProperty(g, 'tokens', { configurable: true, enumerable: true, get() { return g.growth && Gr.enabled !== false && SG.G === g ? Gr.idle(g.player).length : 0; }, set() {} });
  }
  // 做了一件差事：这位武将本月不能再行动；有职者本月的职务没有产出
  Gr.busy = gen => { if (on() && gen) gen.moved = true; };

  const STYLE = {   // 按性情：各职的多寡、兵、所看重
    conqueror: { gen: .45, mer: 1, sch: 1, env: 1, army: 1, v: { food: .15, know: 2.4, cult: .4, def: .7, set: 11, order: 2.5, merch: .5 }, school: [1.1, 1, .9, .7, 2.2] },
    trader: { gen: .26, mer: 6, sch: 1, env: 1, army: .55, v: { food: .10, know: 3, cult: 1, def: .9, set: 6, order: 3, merch: 1.15 }, school: [.8, 1.2, 2, 1, .7] },
    scholar: { gen: .26, mer: 2, sch: 5, env: 1, army: .5, v: { food: .10, know: 8.5, cult: 7, def: .9, set: 6, order: 3, merch: .6 }, school: [1.1, 1.2, 1, 1.5, .6] },
    diplomat: { gen: .26, mer: 2, sch: 1, env: 4, army: .55, v: { food: .14, know: 3, cult: 3, def: .9, set: 6, order: 8, merch: .7 }, school: [1, .8, 1, 2, .7] },
    mixed: { gen: .36, mer: 3, sch: 2, env: 2, army: .8, v: { food: .13, know: 4, cult: 2.4, def: .9, set: 8, order: 3.5, merch: .85 }, school: [1, 1.1, 1.3, 1.1, 1.4] },
    idle: { gen: .4, mer: 1, sch: 1, env: 0, army: .55, v: { food: .1, know: 2, cult: 1, def: .9, set: 4, order: 1, merch: .3 }, school: [1, 1, 1, 1, 1] },
  };
  Gr.STYLE = STYLE;
  // 玩家的打算（国中「用心」）→ 样式；缺省均衡
  Gr.styleOf = f => STYLE[f === G().player ? { trade: 'trader', learn: 'scholar', bind: 'diplomat', arms: 'conqueror' }[Gr.fac(f).goal] || 'mixed' : Gr.fac(f).nat] || STYLE.mixed;

  // 代为安排：太守先给最富的城，再工官（每四城一人），其余按性情分配；keep = true 只安排没有职务的人
  Gr.assign = function (f, o) {
    o = o || {}; const g = G(), cs = g.citiesOf(f); if (!cs.length) return 0;
    const S = o.style ? STYLE[o.style] : Gr.styleOf(f), st = Gr.st(), all = g.generalsOf(f).filter(x => !x.dead), was = {}; for (const x of all) was[x.id] = job(x);
    let left = all.slice();
    if (o.keep) left = left.filter(x => was[x.id] === 'gen'); else { for (const x of all) delete st.job[x.id]; for (const c of cs) c.governor = -1; }
    const civ = (x, k) => Gr.civ(x, k), take = (fn, score) => { let b = -1, v = -1e9; for (let i = 0; i < left.length; i++) { if (!fn(left[i])) continue; const s = score(left[i]); if (s > v) { v = s; b = i; } } return b < 0 ? null : left.splice(b, 1)[0]; };
    // 将军：武高而政低者；前线多留
    const front = new Set(cs.filter(c => c.links.some(j => { const w = g.cities[j].owner; return w >= 0 && w !== f && !g.allied(w, f); })).map(c => c.id));
    const nGen = Math.max(1, Math.round(all.length * S.gen)) - (o.keep ? all.filter(x => was[x.id] === 'gen').length - left.length : 0);
    const gens = []; for (let i = 0; i < nGen && left.length > cs.length; i++) { const x = take(() => true, y => y.war - .3 * y.pol + (front.has(y.city) ? 14 : 0)); if (x) gens.push(x); }
    if (f === g.player) for (const x of left.slice().sort((a, b) => b.war - a.war)) if (x.war >= 80 && x.war > Math.max(x.intel, x.pol) + 8 && left.length > cs.length) { left.splice(left.indexOf(x), 1); gens.push(x); }   // 玩家的猛将不去算账
    const rich = cs.slice().sort((a, b) => b.industry + b.town - a.industry - a.town);
    for (const c of rich) { if (o.keep && c.governor >= 0 && g.generals[c.governor].faction === f && g.generals[c.governor].city === c.id) continue; const x = take(y => y.city === c.id, y => civ(y, 'pol')); if (x) c.governor = x.id; }
    const put = (x, j, to) => { st.job[x.id] = to >= 0 ? [j, f, to] : [j, f]; };
    const have = j => all.reduce((n, x) => n + (st.job[x.id] && st.job[x.id][0] === j ? 1 : 0), 0);
    for (let i = have('eng'); i < 1 + Math.floor(cs.length / 4); i++) { const x = take(() => true, y => civ(y, 'pol') + civ(y, 'intel') * .5); if (x) put(x, 'eng'); }
    const w = [['mer', Math.min(S.mer, Gr.seats(f, 'mer')), y => civ(y, 'intel') + civ(y, 'pol')], ['sch', Math.min(S.sch, Gr.seats(f, 'sch')), y => civ(y, 'intel')], ['env', Gr.canSend && !Gr.canSend(f) ? 0 : S.env, y => civ(y, 'pol') + civ(y, 'intel') * .6]].map(x => ({ j: x[0], n: x[1], s: x[2], got: have(x[0]) }));
    for (let i = 0; i < 20; i++) { const x = w.filter(y => y.got < y.n).sort((a, b) => a.got / a.n - b.got / b.n)[0]; if (!x) break; const y = take(() => true, x.s); if (!y) break; put(y, x.j, x.j === 'env' && Gr.envoyGoal ? Gr.envoyGoal(f, y) : -1); x.got++; }
    // 其余：一半访贤，一半留作人手（玩家）；电脑全部访贤（至多每城一人）
    const cap = f === g.player ? Math.ceil(left.length / 2) : cs.length; for (let i = have('sea'); i < cap && left.length; i++) { const x = take(() => true, y => civ(y, 'intel')); if (x) put(x, 'sea'); }
    // 教头：每城一位，挑武高的将军；好战的国只在将多的城里设
    const seat = new Set(all.filter(x => st.job[x.id] && st.job[x.id][0] === 'dri').map(x => x.city)), pool = gens.concat(o.keep ? left.filter(x => x.war > 60 && x.war > Math.max(x.intel, x.pol)) : []), need = S === STYLE.conqueror ? 3 : 2;
    for (const c of cs) { if (seat.has(c.id)) continue; const l = pool.filter(x => x.city === c.id && !st.job[x.id] && c.governor !== x.id && !g.isRuler(x)); if (l.length < (f === g.player ? 1 : need)) continue; l.sort((a, b) => b.war - a.war); put(l[0], 'dri', -1); }
    let n = 0; for (const x of all) if (job(x) !== was[x.id]) n++;
    if (SG.Events) SG.Events.emit('growth:job', null, null);
    return n;
  };

  // ================================================================ 城 --
  const MAIN = {}, KIN = {}, FED = {}; for (const k of CALLS) { MAIN[k] = D.CALLING[k].main; KIN[k] = D.CALLING[k].kin; FED[k] = D.CALLING[k].fedBy; }
  Object.assign(Gr, { MAIN, KIN, FED });
  // 供应线：直接相连、己方或有盟约之邦、其定位在 fedBy 之中；至多两条
  const friend = (a, b) => a >= 0 && b >= 0 && (a === b || G().allied(a, b) || (Gr.pact && Gr.pact(a, b)));
  Gr.linesOf = function (c, call) { const k = call || c.gr.call; if (!k) return []; const out = []; for (const j of Gr.knows(c.owner, 'shuiqu') ? new Set(c.links.concat(Gr.riverNext(c))) : c.links) { const n = G().cities[j]; if (n.gr && n.gr.call && FED[k].includes(n.gr.call) && friend(c.owner, n.owner)) out.push(n); } return out; };
  Gr.lines = (c, call) => Math.min(N.fit.lineMax, Gr.linesOf(c, call).length);
  // 某组建筑在此城的成效：星 ×（属于本城定位：1.5 × (1 + 每条供应线 1/4)）
  const bare = v => { const s = N.fit.stars, i = Math.min(3, Math.floor(v)), u = Math.min(3, v) - i; return u ? s[i] + (s[i + 1] - s[i]) * u : s[i]; };
  Gr.starPlus = Gr.starPlus || (() => 0);
  Gr.fit = function (c, group) { const s = bare(Gr.stars(c, group) + Gr.starPlus(c, group)); return c.gr && c.gr.call === group ? s * N.fit.calling * (1 + N.fit.line * (c.gr.ln || 0)) : s; };
  const fitB = (c, b) => (GROUP[b] ? Gr.fit(c, GROUP[b]) : 1);
  Gr.fitB = fitB;
  function relines(g) { for (const c of g.cities) if (c.gr && c.gr.call) { const n = Gr.lines(c); if (n > (c.gr.ln || 0) && n > (c.gr.lb || 0) && c.owner >= 0) { c.gr.lb = n; Gr.star(c.owner, N.star.line, 0, 'line', c); } c.gr.ln = n; } }
  Gr.relines = () => relines(G());
  Gr.star = Gr.star || function () {};
  Gr.yieldOf = Gr.yieldOf || (() => 1);
  Gr.perk = Gr.perk || (() => 0);
  Gr.knows = Gr.knows || (() => false);    // 知不知某门技艺（js/growth-learn.js）
  Gr.eatOf = Gr.eatOf || (c => G().troopsIn(c) / N.army.food);
  Gr.tech = Gr.tech || (() => 0);          // 某一派所得技艺的分量

  const slots = c => N.trade.slots[0] + (Gr.level(c, 'market') >= N.trade.slots[1] ? 1 : 0) + (Gr.level(c, 'port') >= N.trade.slots[2] ? 1 : 0) + (c.gr && c.gr.call === 'emporium' ? N.trade.slots[3] : 0) + (Gr.info(c).giftFx === 'caravan' ? Gr.info(c).giftV : 0);
  Gr.slots = slots;

  // ---------------------------------------------------------------- 营建 --
  Gr.topLevel = function (c, b) { if (b === 'house') return 5; const k = c.gr.call; return !k ? B.cap[0] : b === MAIN[k] ? B.cap[2] : b === KIN[k] ? B.cap[1] : B.cap[0]; };
  Gr.buildCost = function (c, b, L) { const k = Math.max(.5, 1 - B.smithCost * (Gr.level(c, 'smith') - 1) - .02 * Gr.tech(c.owner, 1)) * (b === 'house' ? B.houseDear : 1), x = B['cost' + L], f = c.owner, h = (b === 'farm' && Gr.knows(f, 'marib')) || (b === 'port' && Gr.knows(f, 'clinker')) ? .5 : 1; return { gold: Math.round(x[0] * k * h), wood: (b === 'house' || b === 'wall') && Gr.knows(f, 'concrete') ? 0 : Math.round(x[1] * k * h), ore: Math.round(x[2] * k * h) }; };
  Gr.siteWork = function (c, b) {   // 本月落在此城工地上的工
    const f = c.owner, eng = Gr.staff(f, 'eng').filter(x => !x.moved), sites = G().citiesOf(f).filter(x => x.gr.site).length + (c.gr.site ? 0 : 1), w = sum(eng, x => B.workRate[0] + Gr.civ(x, 'pol') / B.workRate[1]), gov = governor(c);
    return (w * Gr.yieldOf(f) / Math.max(1, Math.min(sites, eng.length + 1)) + (gov ? 4 + Gr.civ(gov, 'pol') / 20 : 2)) * ((b || (c.gr.site && c.gr.site.b)) === 'wall' && Gr.knows(f, 'gongcheng') ? 2 : 1);
  };
  Gr.siteMonths = (c, left, b) => Math.max(1, Math.ceil(left / Math.max(1, Gr.siteWork(c, b))));
  Gr.canBuild = function (c, b) {
    const L = Gr.level(c, b) + 1, r = Gr.room(c), top = Gr.topLevel(c, b);
    const no = why => ({ ok: false, why, L, max: L > top });
    if (b === 'port' && !Gr.level(c, 'port')) return no('此城没有水路');
    if (c.gr.site) return no('工地上正在施工');
    if (L > 5) return no('已是最高');
    if (L > top) return no(c.gr.call ? `${D.CALLING[c.gr.call].name}之城，此处至多 ${top} 级` : `先为此城选定所长，方可高过 ${top} 级`);
    if (b !== 'house' && r.used >= r.all) return no('城中已无余地——扩建民居');
    return { ok: true, L };
  };
  Gr.buildBill = function (c, b) {
    const can = Gr.canBuild(c, b), L = Gr.level(c, b) + 1, cost = L <= 5 ? Gr.buildCost(c, b, L) : {};
    return SG.Cost.plain(c, cost, { kind: 'build', b, L, title: D.BUILDING[b].name, icon: 'gr.' + b, limits: () => [{ ok: can.ok, text: can.why }], months: () => Gr.siteMonths(c, B.work[L], b), after: () => Gr.gains(c, b, L),
      run: () => { c.gr.site = { b, L, left: B.work[L], all: B.work[L], paid: cost }; if (SG.Events) SG.Events.emit('growth:site', c); return L; } });
  };
  // 停工：还没动工的全数退还，否则退六成
  Gr.stopSite = function (c) { const s = c.gr.site; if (!s) return false; const k = s.left >= s.all ? 1 : .6 * s.left / s.all; c.gold += Math.round((s.paid.gold || 0) * k); for (const m of ['wood', 'ore']) if (s.paid[m]) Gr.addStock(c, m, Math.round(s.paid[m] * k)); delete c.gr.site; if (SG.Events) SG.Events.emit('growth:site', c); return true; };
  Gr.raze = function (c, b) { const L = Gr.level(c, b); if (L < 2 || c.gr.site) return false; const x = B['cost' + L]; c.gr.b[BI[b]]--; Gr.addStock(c, 'wood', Math.round(x[1] * B.raze)); Gr.addStock(c, 'ore', Math.round(x[2] * B.raze)); Gr.stat(c.owner, 'dec'); if (SG.Events) SG.Events.emit('growth:site', c); return true; };
  Gr.stat = (f, k, n) => { const F = Gr.fac(f); if (F) { F.st = F.st || {}; F.st[k] = (F.st[k] || 0) + (n || 1); } };

  // 每级的好处（治世的城页、账单、★ 都用它）：[{ icon, text, from, to }]
  Gr.gains = function (c, b, L) {
    const l0 = Gr.level(c, b), k = fitB(c, b), base = taxBase(c), d = n => (n - 1), o = [], add = (icon, f, u) => { const a = f(l0), z = f(L); if (Math.abs(z - a) > .01) o.push({ icon, from: a, to: z, u: u || '' }); };
    const Y = Gr.yieldOf(c.owner);
    switch (b) {
      case 'farm': add('food', n => Math.round(N.tax.land * c.land * B.farm * d(n) * k * Y), '七月'); break;
      case 'market': add('gold', n => Math.round(base * B.market * d(n) * k * Y), '月'); add('gr.g.ware', n => r1(B.crates[0] + c.industry / B.crates[1] + B.crates[2] * d(n) * k), '月'); if (L === N.trade.slots[1]) o.push({ icon: 'gr.emporium', from: slots(c), to: slots(c) + 1, u: '商队' }); break;
      case 'acad': add('gr.know', n => r1(B.acad * d(n) * k * Y), '月'); add('gold', n => Math.round(B.students * d(n) * k), '月'); add('gr.sch', n => n, '席'); break;
      case 'temple': add('gr.cult', n => r1(B.temple * d(n) * k * Y), '月'); add('loyalty', n => Math.round(B.templeOrder * d(n) * 10) / 10, '民心'); break;
      case 'smith': add('gr.forge', n => r1((B.smithBase + B.smith * d(n) * k) * Y), '工'); break;
      case 'camp': { const i = Gr.info(c); add('gr.wood', n => r1(i.wood * B.wood * (1 + B.camp * d(n) * k)), '月'); add('gr.ore', n => r1(i.ore * B.ore * (1 + B.camp * d(n) * k)), '月'); break; }
      case 'wall': add('shield', n => Math.round(baseDef(c) * (1 + B.wall * d(n) * (.5 + k / 2))), '城防'); if (c.gr.call === 'stronghold') add('gold', n => Math.round(B.pass * d(n) * k / N.fit.calling), '月'); break;
      case 'port': add('gold', n => Math.round(B.port * d(n) * k), '月'); if (L === N.trade.slots[2]) o.push({ icon: 'gr.ship', from: slots(c), to: slots(c) + 1, u: '商队' }); { const S = SG.Trade && SG.Trade.sea; if (S && S.port(c)) { const h = S.holds(c, L); if (h[1] > h[0]) o.push({ icon: 'gr.g.ware', from: h[0], to: h[1], u: '一船' }); } } break;
      case 'house': add('gr.house', n => B.room[0] + B.room[1] * d(n), '余地'); add('gold', n => Math.round(base * B.house * d(n) * Y), '月'); break;
    }
    return o;
  };
  const baseDef = c => 20 + Math.trunc(c.town / 12);
  Gr.wallK = c => (c.gr ? 1 + B.wall * (Gr.level(c, 'wall') - 1) * (.5 + Gr.fit(c, 'stronghold') / 2) + (Gr.info(c).giftFx === 'defence' ? Gr.info(c).giftV : 0) : 1);
  // 画面上的建筑阶（SG.CityLayout.stageOf）
  const DRAWN = { farms: 'farm', granary: 'farm', market: 'market', academy: 'acad', temple: 'temple', workshop: 'smith', walls: 'wall', harbour: 'port', houses: 'house' };
  Gr.drawnStage = (id, c) => { const b = DRAWN[id]; return c.gr && b ? cl(Gr.level(c, b) - 1 + +((c.gr.z || '')[BI[b]] || 0), 0, 4) : undefined; };

  // ---------------------------------------------------------------- 定位 --
  Gr.canCall = function (c, k) {
    if (k === 'harbour' && !Gr.info(c).water) return { ok: false, why: '此城没有水路' };
    if (c.gr.call === k) return { ok: false, why: '正是此城所长' };
    if (c.gr.call) return { ok: false, why: '已有所长', change: true };
    if (c.gr.noCall > G().monthIndex) return { ok: false, why: `还要 ${c.gr.noCall - G().monthIndex} 个月才能另选` };
    if (Gr.level(c, MAIN[k]) < 3) return { ok: false, why: `${D.BUILDING[MAIN[k]].name}需 3 级`, need: MAIN[k] };
    return { ok: true };
  };
  Gr.setCall = function (c, k) { const w = Gr.canCall(c, k); if (!w.ok) return w; c.gr.call = k; c.gr.ln = 0; relines(G()); const s = Gr.stars(c, k); Gr.stat(c.owner, 'calls'); Gr.star(c.owner, N.star.call[s], k === 'stronghold' || k === 'forge' ? 1 : 0, 'call', c); if (SG.Events) SG.Events.emit('growth:call', c, k); return { ok: true }; };
  Gr.dropCall = function (c) { const k = c.gr.call; if (!k) return false; const b = BI[MAIN[k]], q = BI[KIN[k]]; c.gr.b[b] = Math.max(1, Math.min(B.cap[0], c.gr.b[b] - 2)); c.gr.b[q] = Math.min(B.cap[0], c.gr.b[q]); delete c.gr.call; delete c.gr.ln; c.gr.noCall = G().monthIndex + N.fit.change; relines(G()); if (SG.Events) SG.Events.emit('growth:call', c, null); return true; };
  // 试看：选了 k 之后本城与邻城每月多得什么（不改状态）
  Gr.tryCall = function (c, k) {
    const near = c.links.map(j => G().cities[j]).filter(n => n.gr && n.gr.call && friend(c.owner, n.owner)), keep = [c.gr.call, c.gr.ln], all = near.map(n => n.gr.ln), read = () => { const o = {}; for (const b of BUILDS) if (b !== 'house') for (const x of Gr.yieldsOf(c, b)) o[x.k] = (o[x.k] || 0) + x.v; o.lines = c.gr.ln || 0; return o; };
    const a = read(), an = near.map(n => n.gr.ln || 0); c.gr.call = k; c.gr.ln = Gr.lines(c, k); const z = read(), feeds = near.filter((n, i) => { const v = Gr.lines(n); return v > an[i]; });
    if (keep[0]) c.gr.call = keep[0]; else delete c.gr.call; if (keep[1] === undefined) delete c.gr.ln; else c.gr.ln = keep[1]; near.forEach((n, i) => { n.gr.ln = all[i]; });
    return { before: a, after: z, lines: Gr.linesOf(c, k), feeds, stars: Gr.stars(c, k) };
  };
  // 某建筑眼下每月给什么：[{ k: 'gold'|'food'|'know'|'cult'|'work'|'wood'|'ore'|'crates'|'def'|'order', v }]
  Gr.yieldsOf = function (c, b) {
    const n = Gr.level(c, b) - 1, k = fitB(c, b), i = Gr.info(c), base = taxBase(c); if (n < 0) return [];
    switch (b) {
      case 'farm': return [{ k: 'food', v: N.tax.land * c.land * B.farm * n * k / 12 }];
      case 'market': return [{ k: 'gold', v: base * B.market * n * k }, { k: 'crates', v: B.crates[2] * n * k }];
      case 'acad': return [{ k: 'know', v: B.acad * n * k }, { k: 'gold', v: B.students * n * k }];
      case 'temple': return [{ k: 'cult', v: B.temple * n * k }, { k: 'order', v: B.templeOrder * n }];
      case 'smith': return [{ k: 'work', v: B.smithBase + B.smith * n * k }];
      case 'camp': return [{ k: 'wood', v: i.wood * B.wood * (1 + B.camp * n * k) }, { k: 'ore', v: i.ore * B.ore * (1 + B.camp * n * k) }];
      case 'wall': return [{ k: 'def', v: baseDef(c) * B.wall * n * (.5 + k / 2) }].concat(c.gr.call === 'stronghold' ? [{ k: 'gold', v: B.pass * n * k / N.fit.calling }] : []);
      case 'port': return [{ k: 'gold', v: B.port * n * k }];
      default: return [];
    }
  };

  // ================================================================ 钱粮 --
  const taxBase = c => N.tax.industry * c.industry + N.tax.town * c.town;
  Gr.taxBase = taxBase;
  const governor = c => { const x = c.governor >= 0 ? G().generals[c.governor] : null; return x && x.faction === c.owner && x.city === c.id && present(x) ? x : null; };
  Gr.governor = governor;
  const over = f => { const r = N.tax.rule; return cl((G().cityCount(f) - r[0] - (Gr.knows(f, 'zhiji') ? 1 : 0)) * r[1] - .012 * Gr.tech(f, 3), 0, r[2]) * (Gr.knows(f, 'lingdian') ? .5 : 1); };
  Gr.over = over;
  // 各项加成（治世的部分；装备、官爵、营建工程等旧有的加成由 SG.Econ 另加）
  Gr.taxParts = function (c) {
    const gov = governor(c);
    return { market: B.market * (Gr.level(c, 'market') - 1) * Gr.fit(c, 'emporium'), house: B.house * (Gr.level(c, 'house') - 1), gov: gov ? N.tax.govPol * Gr.civ(gov, 'pol') / 100 : N.tax.noGov, tech: N.learn.school[2] * Gr.tech(c.owner, 2) + (Gr.knows(c.owner, 'qianfa') ? .1 : 0), order: ((c.order === undefined ? 60 : c.order) - 60) / N.tax.order, over: -over(c.owner) };
  };
  // SG.Econ.cityGold 在治世中：b 底税，extra 旧有加成（已截到 ±），ev 事件
  Gr.cityGold = function (c, extra, ev) { const p = Gr.taxParts(c), b = taxBase(c), pct = Math.max(.2, 1 + p.market + p.house + p.gov + p.tech + p.order + p.over + extra) * Gr.yieldOf(c.owner) - 1; return { b, pct, parts: p, gold: Math.round(b * (1 + pct) * (1 + ev)) }; };
  Gr.harvestK = c => (1 + B.farm * (Gr.knows(c.owner, 'niugeng') ? 1.1 : 1) * (Gr.level(c, 'farm') - 1) * Gr.fit(c, 'granary') + N.learn.school[0] * Gr.tech(c.owner, 0) + (Gr.info(c).giftFx === 'harvest' ? Gr.info(c).giftV : 0)) * Gr.yieldOf(c.owner);
  // 全国：税外的收支 { port, students, pass, pacts, houses, keep, pay, total }
  Gr.realm = function (f) {
    const g = G(), cs = g.citiesOf(f), o = { port: 0, students: 0, pass: 0, gift: 0, pacts: 0, houses: 0, keep: 0, pay: 0 }; let men = 0;
    for (const c of cs) {
      const pl = Gr.level(c, 'port'); if (pl > 1) o.port += B.port * (pl - 1) * Gr.fit(c, 'harbour');
      o.students += B.students * (Gr.level(c, 'acad') - 1) * Gr.fit(c, 'learning');
      if (c.gr.call === 'stronghold') o.pass += B.pass * (Gr.level(c, 'wall') - 1) * Gr.fit(c, 'stronghold') / N.fit.calling;
      if (Gr.info(c).giftFx === 'toll') o.gift += Gr.info(c).giftV;
      o.keep -= B.keep * Gr.room(c).used; men += g.troopsIn(c);
    }
    if (Gr.tradeIncome) Object.assign(o, Gr.tradeIncome(f));
    const P = N.army.pay; o.men = men; o.pay = -Math.max(0, men - P[0] - P[1] * cs.length) / 1000 * P[2] * (Gr.knows(f, 'zizhong') ? 2 / 3 : 1);
    o.total = Math.round(o.port + o.students + o.pass + o.gift + o.pacts + o.houses + o.keep + o.pay); return o;
  };
  // 预计每月净收入（税 + 税外 − 俸禄）
  Gr.income = function (f) { const g = G(), cs = g.citiesOf(f); return Math.round(sum(cs, c => SG.Econ.cityGold(c).gold) + Gr.realm(f).total - N.tax.salary * g.generalsOf(f).length - 15 * cs.filter(governor).length); };
  Gr.chest = f => { const cs = G().citiesOf(f); return Math.max(Math.round(sum(cs, c => N.tax.chest[0] + N.tax.chest[1] * Gr.level(c, 'market')) * Math.pow(Math.max(1, cs.length), N.tax.chest[2] - 1) / 100) * 100, Gr.saving ? Math.round(Gr.saving(f) * 1.25 / 100) * 100 : 0); };   // 大国的库只慢慢变大；为大业攒的本钱总放得下

  // ================================================================ 民心 --
  Gr.orderTarget = function (c) {
    const f = c.owner, v = SG.Mods && SG.Mods.virtue ? SG.Mods.virtue(f) : G().factions[f].virtue, n = G().cityCount(f), i = Gr.info(c);
    return 64 + B.templeOrder * (Gr.level(c, 'temple') - 1) + 1.3 * Gr.tech(f, 3) + (Gr.knows(f, 'changping') ? 2 : 0) + (v - 55) / 8 - Math.max(0, n - 6) * .8 - (c.gr.tk !== undefined && G().monthIndex - c.gr.tk < 24 ? 8 : 0) + (i.giftFx === 'order' ? i.giftV : 0);
  };
  Gr.orderStep = (c, target) => { const d = target - c.order; if (Math.abs(d) < 1) return c.order; return cl(c.order + Math.sign(d) * Math.max(1, Math.round(Math.abs(d) * .06)) * (d > 0 && Gr.knows(c.owner, 'liyue') ? 2 : 1), 0, d > 0 ? target : 100); };

  // ================================================================ 月末 --
  // 太守所办：城的用心（focus），否则最有用的一项；粮紧时先垦田
  Gr.wants = function (c, foodMonths) {
    const k = c.gr.focus; if (k && c[k] < 999) return k;
    const w = { industry: c.industry < 999 ? 1 : 0, town: c.town < 999 ? .55 : 0, land: c.land < 999 ? (foodMonths < 10 ? 2 : .55) : 0 };
    let b = null; for (const x of ['industry', 'town', 'land']) if (w[x] > 0 && (!b || w[x] > w[b])) b = x; return b;
  };
  Gr.foodMonths = function (f) { const eat = sum(G().citiesOf(f), Gr.eatOf); return SG.foodOf(f) / Math.max(1, eat); };
  const grow = (c, k, v) => { const F = c.gr.fr || (c.gr.fr = {}), x = (F[k] || 0) + v, n = Math.floor(x); F[k] = Math.round((x - n) * 100) / 100; const b = c[k]; c[k] = Math.min(999, c[k] + n); return c[k] - b; };
  function month(ctx) {
    const g = ctx.g, st = g.growth; relines(g); sweepJobs(g);
    for (const fa of g.factions) {
      const f = fa.id, F = st.f[f]; if (!fa.alive || !F) continue; const cs = g.citiesOf(f); if (!cs.length) continue;
      const me = f === g.player, Y = Gr.yieldOf(f), rep = me ? (ctx.growth = ctx.growth || { grew: [], built: [], found: [], realm: null, know: 0, cult: 0, alms: 0, food: null }) : null;
      const r = Gr.realm(f); if (F.gold + r.total < 0) { r.short = -(F.gold + r.total); F.gold = 0; for (const c of cs) for (const x of g.officersIn(c)) if (x.troops > 500) x.troops = Math.round(x.troops * .96); if (me) ctx.news.push('军饷不足，有兵士离营。'); } else F.gold += r.total;
      if (rep) rep.realm = r;
      const fm = Gr.foodMonths(f); let know = N.learn.base + N.learn.pact * Math.min(4, Gr.pactCount ? Gr.pactCount(f) : 0), cult = 0;
      for (const c of cs) {
        const gov = governor(c), i = Gr.info(c);
        if (gov && !gov.moved && F.gold >= N.officer.grow[2]) { const k = Gr.wants(c, fm); if (k) { F.gold -= N.officer.grow[2]; const d = grow(c, k, (N.officer.grow[0] + Gr.civ(gov, 'pol') / N.officer.grow[1]) * Y); if (rep && d) rep.grew.push([c.id, k, d]); } }
        if (c.town < 999) grow(c, 'town', .25 * Gr.level(c, 'farm'));
        know += (Gr.level(c, 'acad') > 1 && Gr.knows(f, 'junxue') ? 1 : 0) + B.acad * (Gr.level(c, 'acad') - 1) * Gr.fit(c, 'learning') + (i.giftFx === 'scholar' ? 2 * i.giftV : 0);
        cult += B.temple * (Gr.level(c, 'temple') - 1) * Gr.fit(c, 'learning') * (i.giftFx === 'culture' ? i.giftV : 1);
        if (c.gr.site) { const s = c.gr.site; s.left = r1(s.left - Gr.siteWork(c)); if (s.left <= 0) done(g, c, s, ctx, rep); }
      }
      for (const x of g.generalsOf(f)) {
        if (x.moved || !present(x)) continue; const j = job(x);
        if (j === 'sch') { know += Gr.civ(x, 'intel') / N.officer.know; cult += Gr.civ(x, 'intel') / 60; }
        else if (j === 'sea') seek(g, f, x, F, rep, ctx);
      }
      const k = Y + Gr.perk(f, 'learn'); know *= k; F.kr = r1(know); cult *= k * (Gr.knows(f, 'wenzhi') ? 1.2 : 1); F.know = r1((F.know || 0) + know); F.cult = r1((F.cult || 0) + cult); if (rep) { rep.know = r1(know); rep.cult = r1(cult); }
      // 粮：存足十八个月以上的自行出售；不足三个月时买入
      const eat = sum(cs, Gr.eatOf), sell = N.tax.foodSell * (Gr.knows(f, 'shuidui') ? 1.5 : 1), buy = N.tax.foodBuy * (Gr.knows(f, 'changping') ? .7 : 1), keep = eat * 18 + 3000;
      if (F.food > keep) { const n = Math.floor((F.food - keep) * .25); F.food -= n; F.gold += Math.round(n * sell); if (rep) rep.food = [-n, Math.round(n * sell)]; }
      else if (F.food < eat * 3 && F.gold > 300) { const n = Math.floor(Math.min(eat * 3, F.gold * .4 / buy)); F.food += n; F.gold -= Math.round(n * buy); if (rep) rep.food = [n, -Math.round(n * buy)]; }
      // 国库装不下的：赈施
      const cap = Gr.chest(f), x = F.gold - cap; if (x > 0) { F.gold = cap; if (SG.Engage && SG.Engage.addPrestige) SG.Engage.addPrestige(f, x * N.tax.alms[0], 'alms'); const d = Math.min(1, x * N.tax.alms[1] / cs.length); for (const c of cs) if (c.order < 80 && d >= .5) c.order++; Gr.stat(f, 'alms', Math.round(x)); if (rep) { rep.alms = Math.round(x); ctx.news.push(`国库已满，${Math.round(x)} 金散作赈施。`); } }
    }
  }
  function done(g, c, s, ctx, rep) {
    c.gr.b[BI[s.b]] = s.L; delete c.gr.site; const f = c.owner;
    if (SG.Engage && SG.Engage.addPrestige) SG.Engage.addPrestige(f, s.L * 2, 'build');
    if (s.L >= 3 && s.b !== 'house' && Gr.stars(c, GROUP[s.b]) >= 2) Gr.star(f, N.star.built, s.b === 'wall' || s.b === 'smith' ? 1 : 0, 'built', c);
    if (rep) { rep.built.push([c.id, s.b, s.L]); ctx.news.push(`${c.name}的${D.BUILDING[s.b].name}扩建至 ${s.L} 级。`); }
    const nx = c.gr.next && c.gr.next[0]; if (nx) { c.gr.next.shift(); if (!c.gr.next.length) delete c.gr.next; const b = Gr.buildBill(c, nx), al = f === g.player ? { move: true } : { move: true, buy: true }, p = SG.Cost.solve(b, 1, al); if (p.state === 'ok') SG.Cost.pay(b, p, al); }
    if (SG.Events) SG.Events.emit('growth:built', c, s.b, s.L);
  }
  // 访贤：十五金，找人或找宝材
  function seek(g, f, x, F, rep, ctx) {
    const O = N.officer.search; if (F.gold < O[0] + 45) return; F.gold -= O[0]; const k = Gr.rng('seek', x.id), I = Gr.civ(x, 'intel');
    if (k.chance(.02 + I / 3000)) { F.tre = (F.tre || 0) + 1; if (Gr.exp) Gr.exp(x, 'find'); if (rep) { rep.found.push(['tre', x.id]); ctx.news.push(`${x.name}访得一件宝材。`); } }
    const it = Gr.finds && g.cities[x.city] ? Gr.finds.seek(g.cities[x.city], x) : null; if (it && rep) { rep.found.push(['item', x.id, it.id, it.item]); ctx.news.push(`${x.name}在${g.cities[x.city].name}寻得「${it.name}」。`); }
    const cap = N.officer.room[0] + N.officer.room[1] * g.cityCount(f) + ((SG.Engage && SG.Engage.prestige ? SG.Engage.prestige(f) : 0) || 0) / 260, n = g.generalsOf(f).length;
    if (!k.chance(O[1] + I / O[2])) return;
    const here = g.generals.filter(y => SG.isFree(y) && !y.dead && (y.city === x.city || g.cities[y.city] && g.cities[y.city].owner === f)); if (!here.length) return;
    const y = here.sort((a, b) => (a.hidden ? 1 : 0) - (b.hidden ? 1 : 0) || a.id - b.id)[k.int(here.length)], at = g.placeFor(f, x.city);
    if (y.hidden) y.hidden = false; if (Gr.exp) Gr.exp(x, 'find');
    if (at && (n < cap || f === g.player && k.chance(.6))) { y.faction = f; y.city = at.id; y.loyalty = cl(66 + k.int(14), 40, 95); y.training = 40; y.moved = true; if (rep) { rep.found.push(['gen', x.id, y.id]); ctx.news.push(`${x.name}请来了${y.name}。`); } }
    else if (rep) { rep.found.push(['seen', x.id, y.id]); ctx.news.push(`${x.name}访得在野的${y.name}，可去登用。`); }
  }
  // 换了主人的城：记下取城的月份，工地作废，不合用的职务清掉
  function sweepJobs(g) {
    const s = g.growth; for (const id in s.job) { const x = g.generals[id]; if (!x || x.dead || x.faction !== s.job[id][1]) delete s.job[id]; }
    for (const c of g.cities) { if (!c.gr) continue; if (c.gr.ow !== c.owner) { if (c.owner >= 0 && c.gr.ow !== undefined) { c.gr.tk = g.monthIndex; delete c.gr.site; delete c.gr.next; delete c.gr.focus; } c.gr.ow = c.owner; } }
  }
  Gr.sweepJobs = () => sweepJobs(G());

  // ================================================================ 状态 --
  Gr.parts.push({
    begin(g, old) { g.growth.job = {}; for (const c of g.cities) c.gr.ow = c.owner; for (const id in g.growth.f) Object.assign(g.growth.f[id], { know: 0, cult: 0 }); hookTokens(g); const was = SG.G; SG.G = g; try { for (const fa of g.factions) if (fa.alive !== false && g.cityCount(fa.id)) Gr.assign(fa.id, old ? { keep: true } : {}); } finally { SG.G = was; } },
    load(g) { g.growth.job = g.growth.job || {}; for (const c of g.cities) if (c.gr.ow === undefined) c.gr.ow = c.owner; hookTokens(g); },
    install(A) { A.on('snapshot', ctx => sweepJobs(ctx.g), { owner: 'growth', when: on, order: 2 }); A.on('income', month, { owner: 'growth', when: on, order: 10 }); },
  });
  Gr.reinstall();
})();
