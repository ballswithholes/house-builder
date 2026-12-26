'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世 · 百家之学（SG.Learn；design-v4/growth2/IMPLEMENTATION.md §6.11）
   学问攒够 → 抽三张技艺 → 学一张、留一张，其余两年内不再出现。两门相合的技艺凑齐 = 一项「融会」。
     每门技艺：同派都一样的小好处（学派）＋ 一条自己的规矩（TECH[].rule）。规矩写在各处，用 Gr.knows(f, id) 问。
     学派：农 收成 · 工 营建省钱、货价 · 商 税与货价、路险 · 政 民心、治理 · 兵 兵力   （数值 N.learn.school）；方技（各地）只有规矩
   状态（随存档）
     F.kn { id: 1 } 已知（融会也在内） F.sk [5] 各派分量 F.hd { h: [id], n: 花费 } 待选的三张（玩家） F.kp 留着的一张 F.gn { id: 到哪个月为止不再出现 } F.ask 命题的学派（0–4）
   公开：cost(f) · pool(f) · hand(f) · take(f, id, keep) · known(f) · pairOf(id) · ask(f, i) · patron(f, n)
         Gr.knows · Gr.tech · Gr.warK(gen, o) 兵力系数 · Gr.eatOf(c) 一城一月的口粮 · Gr.recipe(f, m) 用料
   ========================================================================== */
(function () {
  const SG = window.SG, Gr = SG && SG.Growth;
  if (!Gr || !Gr.N || !SG.GrowthData || !Gr.job) return;
  const D = SG.GrowthData, N = Gr.N, L = N.learn, G = () => SG.G, on = Gr.on, sum = (a, f) => { let s = 0; for (const x of a) s += f(x); return s; };
  const TECH = D.TECH, INS = D.INSIGHT, BY = new Map(TECH.map(t => [t.id, t])), INBY = new Map(INS.map(t => [t.id, t])), SCH = ['land', 'craft', 'trade', 'state', 'war', 'region'];
  for (const t of TECH) t.s = SCH.indexOf(t.school);
  const PAIR = {}; for (const p of INS) { const [a, b] = p.of; PAIR[a] = { o: b, id: p.id }; PAIR[b] = { o: a, id: p.id }; }
  const Learn = { SCH, tech: id => BY.get(id), insight: id => INBY.get(id), pairOf: id => PAIR[id] || null, all: TECH, insights: INS };
  const F = f => Gr.fac(f);
  Gr.knows = (f, id) => { const x = f >= 0 ? F(f) : null; return !!(x && x.kn && x.kn[id]); };
  const K = Gr.knows;
  Gr.tech = (f, s) => { const x = f >= 0 ? F(f) : null; return x && x.sk ? x.sk[s] || 0 : 0; };
  Learn.count = f => { const k = (F(f) || {}).kn; if (!k) return 0; let n = 0; for (const id in k) if (BY.has(id)) n++; return n; };
  Learn.insights = INS; Learn.insCount = f => { const k = (F(f) || {}).kn; if (!k) return 0; let n = 0; for (const id in k) if (INBY.has(id)) n++; return n; };
  Learn.known = f => { const k = (F(f) || {}).kn || {}; return TECH.filter(t => k[t.id]); };
  function regrade(f) { const x = F(f), s = [0, 0, 0, 0, 0]; for (const id in x.kn || {}) { const t = BY.get(id), p = INBY.get(id); if (t && t.s < 5) s[t.s]++; else if (p) { const a = BY.get(p.of[0]).s, b = BY.get(p.of[1]).s; if (a < 5) s[a] += L.insight[0] - (a === b ? .4 : 0); if (b !== a && b < 5) s[b] += L.insight[0]; } } if (s.some(v => v)) x.sk = s.map(v => Math.round(v * 10) / 10); else delete x.sk; }
  Learn.regrade = regrade;

  // ================================================================ 学 --
  // 与我有约、已知此艺的国：两国以上则便宜三分之一
  const taught = (f, id) => { let n = 0; for (const x of G().factions) if (x.alive && x.id !== f && SG.Trade && SG.Trade.pact && SG.Trade.pact(f, x.id) && K(x.id, id)) n++; return n >= 2; };
  Learn.cost = f => Math.round((L.cost[0] + L.cost[1] * Learn.count(f)) * (1 + L.wide * Math.max(0, G().cityCount(f) - 3)) * (F(f).ask === undefined ? 1 : L.ask[0]));
  const near = (f, t) => { if (t.s < 5) return true; const g = G(), r = [].concat(t.region || []); return g.citiesOf(f).some(c => r.includes(Gr.info(c).region)) || g.cities.some(c => c.owner >= 0 && c.owner !== f && r.includes(Gr.info(c).region) && SG.Trade && SG.Trade.pact && SG.Trade.pact(f, c.owner)); };
  Learn.pool = function (f) { const x = F(f), k = x.kn || {}, gone = x.gn || {}, mi = G().monthIndex; const can = TECH.filter(t => !k[t.id] && (!t.needs || k[t.needs]) && near(f, t)), l = can.filter(t => !(gone[t.id] > mi)); return l.length >= 3 ? l : can; };
  Learn.hand = f => ((F(f).hd || {}).h || []).map(id => BY.get(id)).filter(Boolean);
  function draw(f, k) {
    const x = F(f), all = Learn.pool(f), kept = x.kp && all.find(t => t.id === x.kp), n = 3 + (K(f, 'shiren') ? 1 : 0) - (kept ? 0 : 0); let from = all.filter(t => t !== kept); if (!all.length) return null;
    if (x.ask !== undefined) { const s = from.filter(t => t.s === x.ask); if (s.length) from = s.length >= 2 ? s : s.concat(from.filter(t => t.s !== x.ask)); }
    const out = []; while (out.length < n && from.length) { const w = from.map(t => (t.s === 5 ? 1.6 : 1 / (1 + .1 * Gr.tech(f, t.s)))), q = sum(w, v => v); let r = k.next() * q, i = 0; while (i < from.length - 1 && (r -= w[i]) > 0) i++; out.push(from.splice(i, 1)[0]); }
    if (kept && !out.includes(kept)) out.push(kept); return out;
  }
  // 学一门；keep = 留到下回的一张
  function learn(f, id, rep) {
    const x = F(f), t = BY.get(id); (x.kn || (x.kn = {}))[id] = 1; if (x.kp === id) delete x.kp; const p = PAIR[id]; let ins = null;
    if (p && x.kn[p.o] && !x.kn[p.id]) { x.kn[p.id] = 1; ins = INBY.get(p.id); x.cult = Math.round(((x.cult || 0) + L.insight[1]) * 10) / 10; Gr.star(f, N.star.insight, t.s === 4 || BY.get(p.o).s === 4 ? 1 : 0, 'insight'); }
    regrade(f); if (SG.Engage && SG.Engage.addPrestige) SG.Engage.addPrestige(f, 4, 'learn'); Gr.stat(f, 'techs'); if (id === 'zhinan' || t.s === 2 || t.s === 5 || t.s === 1) Gr.st().rv = (Gr.st().rv || 0) + 1; Gr.relines && Gr.relines();
    if (SG.Events) SG.Events.emit('growth:tech', f, id, ins && ins.id); return ins;
  }
  Learn.take = function (f, id, keep) {
    const x = F(f), h = Learn.hand(f), t = h.find(y => y.id === id); if (!t) return { ok: false, why: '这张不在手上' };
    const mi = G().monthIndex, gone = x.gn || {}; for (const k in gone) if (gone[k] <= mi) delete gone[k]; delete x.kp;
    for (const y of h) if (y !== t) { if (y.id === keep) x.kp = keep; else gone[y.id] = mi + L.away; } if (Object.keys(gone).length) x.gn = gone; else delete x.gn;
    delete x.hd; const ins = learn(f, id); return { ok: true, tech: t, insight: ins };
  };
  // 眼下最合用的一张：学派合不合国策 × 能不能凑成融会
  Learn.worth = function (f, t, hand) { const S = Gr.styleOf(f).school, x = F(f).kn || {}, p = PAIR[t.id]; return (t.s === 5 ? 1.5 : S[t.s]) + (!p ? 0 : x[p.o] ? 1.5 : (hand || []).some(h => h.id === p.o) || F(f).kp === p.o ? .6 : .15); };
  Learn.best = f => { const h = Learn.hand(f); return h.slice().sort((a, b) => Learn.worth(f, b, h) - Learn.worth(f, a, h))[0] || null; };
  Learn.ask = (f, i) => { const x = F(f); if (i === undefined || i === null || x.ask === i) delete x.ask; else x.ask = i; };
  // 供养学士：九金换一点学问，每位学士每月至多六点
  Learn.patronMax = f => { const F0 = F(f), m = G().monthIndex, u = F0.pt && F0.pt[0] === m ? F0.pt[1] : 0; return Math.max(0, L.patron[1] * Gr.staff(f, 'sch').length - u); };
  Learn.patron = function (f, n) { const x = F(f); n = Math.min(Math.floor(n), Learn.patronMax(f), Math.floor(x.gold / L.patron[0])); if (n <= 0) return { ok: false, why: Gr.staff(f, 'sch').length ? '这个月供养已足' : '还没有学士' }; const m = G().monthIndex; x.pt = [m, (x.pt && x.pt[0] === m ? x.pt[1] : 0) + n]; x.gold -= n * L.patron[0]; x.know = Math.round(((x.know || 0) + n) * 10) / 10; return { ok: true, n, gold: n * L.patron[0] }; };

  // ---------------------------------------------------------------- 每月 --
  function month(ctx) {
    const g = ctx.g, jan = g.month === 1;
    for (const fa of g.factions) {
      const f = fa.id, x = F(f); if (!fa.alive || !x || !g.cityCount(f)) continue; const me = f === g.player, k = Gr.rng('learn', f);
      if (!me && x.gold > 1500 && Gr.styleOf(f).v.know > 5) Learn.patron(f, 12);
      if (!x.hd && (x.know || 0) >= Learn.cost(f)) {
        const h = draw(f, k); if (h && h.length) {
          x.know = Math.round((x.know - Learn.cost(f)) * 10) / 10; x.hd = { h: h.map(t => t.id) };
          if (!me) { const s = h.map(t => [Learn.worth(f, t, h) + k.next() * .9, t]).sort((a, b) => b[0] - a[0]); const p = Learn.take(f, s[0][1].id, s[1] && s[1][1].id); if (p.insight) ctx.news.push(`${fa.name}融会贯通，得「${p.insight.name}」。`); }
        }
      }
      if (K(f, 'xushi') && jan && SG.Trade) { const near = new Set(); for (const c of g.citiesOf(f)) { near.add(c); for (const j of c.links) near.add(g.cities[j]); } const c = [...near].find(y => y.gr && y.gr.la); if (c) { delete c.gr.la; delete c.gr.lw; g.growth.rv = (g.growth.rv || 0) + 1; if (me) ctx.news.push(`护商队清了${c.name}附近的匪巢。`); } }
      if (K(f, 'chaju') && jan) { const free = g.generals.filter(y => SG.isFree(y) && !y.dead && y.city >= 0); if (free.length) { const l = free.map(y => [y.war + y.intel + y.pol + k.int(60), y]).sort((a, b) => b[0] - a[0]), y = l[0][1], at = g.placeFor(f, g.citiesOf(f)[0].id); if (at) { y.hidden = false; y.faction = f; y.city = at.id; y.loyalty = 70 + k.int(12); y.training = 40; y.moved = true; if (me) ctx.news.push(`贤才${y.name}应荐而来。`); } } }
    }
  }

  // ================================================================ 各条规矩的公式 --
  const CAV = { cav: 1 }, sort = x => { const A = SG.Arms, d = A && A.def ? A.def(x) : null; return d ? d.base : 'inf'; }, armOf = x => { const A = SG.Arms; return A && A.of ? A.of(x) : 'inf'; };
  // 兵力系数：兵学每门 2.2 % · 精装 · 三兵种 · 攻城（o.siege）· 弩阵
  Gr.warK = function (x, o) {
    const f = x.faction; let k = 1 + L.school[4] * Gr.tech(f, 4); if (x.eq) k *= 1 + N.army.elite[1] * x.eq * (K(f, 'wootz') ? 1.5 : 1);
    const kn = (F(f) || {}).kn; if (!kn) return k; const b = sort(x), a = armOf(x);
    if (b === 'cav') { if (kn.mashi) k *= 1.06; } else if (b === 'arc') { if (kn.qiangnu) k *= 1.06; if (kn.nuzhen && a === 'nu') k *= 1.12; } else if (kn.bazhen) k *= 1.06;
    if (o && o.siege && kn.chongche) k *= 1.1; return k;
  };
  Gr.eatOf = function (c) {
    const g = G(), f = c.owner; let n = 0; if (K(f, 'zhushuicao')) for (const x of g.officersIn(c)) n += x.troops * (CAV[sort(x)] ? .5 : 1); else n = g.troopsIn(c);
    return n / N.army.food * (K(f, 'tuntian') ? .7 : 1);
  };
  // 用料：同一方子，各国所学不同
  const RC = new Map(), IDS = ['shuipai', 'bailian', 'qizuo', 'liannu', 'jiafang', 'cataphract', 'qibing'];
  Gr.recipe = function (f, m) {
    const R = D.RECIPE[m]; if (!R || f < 0) return R; const kn = (F(f) || {}).kn; if (!kn) return R; let bits = ''; for (const id of IDS) bits += kn[id] ? 1 : 0; if (bits === '0000000') return R;
    const key = m + bits; let r = RC.get(key); if (r) return r; r = { makes: R.makes, work: R.work, smithy: R.smithy, from: Object.assign({}, R.from) };
    if (m === 'bar' && kn.shuipai) r.from.ore = 1; if ((m === 'armour' || m === 'rarmour') && kn.qizuo) r.work = m === 'armour' ? 2 : 1.35; if (m === 'xbow' && kn.liannu) { r.work = 1; r.smithy = 1; }
    if (m === 'armour' && kn.jiafang) r.from.bar = 1; if (m === 'harness') { if (kn.qibing) delete r.from.bar; else if (kn.cataphract) r.from.bar = 1; } if (kn.bailian) r.smithy = Math.max(1, r.smithy - 1);
    RC.set(key, r); return r;
  };
  // 江河边：半星、一星的加成（农田、铁匠铺）
  Gr.starPlus = function (c, group) { const f = c.owner; if (f < 0 || (group !== 'granary' && group !== 'forge') || !Gr.riverNext(c).length) return 0; return (group === 'granary' && K(f, 'fanche') ? 1 : 0) + (K(f, 'shuili') ? .5 : 0); };
  // 同一条河上的城（水渠）
  let RIV = null, rivG = null;
  Gr.riverNext = function (c) { const g = G(); if (rivG !== g) { rivG = g; RIV = {}; for (const [a, b] of D.RIVER) { const x = g.cityByKey(a), y = g.cityByKey(b); if (!x || !y) continue; (RIV[x.id] || (RIV[x.id] = [])).push(y.id); (RIV[y.id] || (RIV[y.id] = [])).push(x.id); } } return RIV[c.id] || []; };
  // 战后一成半的伤兵归队（严军）；新得之城民心至少六十（新律）
  const before = new Map();
  if (SG.Events) {
    SG.Events.on('conquest.prepare', s => { before.clear(); if (!on() || !s) return; for (const x of (s.atk || []).concat(s.def || [])) if (K(x.faction, 'yanjun')) before.set(x, x.troops); });
    SG.Events.on('conquest.apply', s => { if (!on() || !s) return; if (Gr.stripAid) Gr.stripAid(s); for (const [x, n] of before) if (!x.dead && x.troops > 0 && n > x.troops) x.troops = Math.min(SG.maxTroops(x), Math.round(x.troops + (n - x.troops) * .15)); before.clear(); if (s.attackerWon && s.target && K(s.attacker, 'xinlv') && s.target.order < 60) s.target.order = 60; });
  }
  // 灾害：天灾只损一半（赈济）、不伤民心（济民）、疫病不夺命（伤寒论）
  Gr.disasterK = function (c, k, d, id) { const f = c.owner; if (d >= 0 || f < 0) return d; if (k === 'order') return K(f, 'jimin') ? 0 : K(f, 'zhenji') ? d / 2 : d; if (id === 'plague' && (k === 'population' || k === 'troops') && K(f, 'shanghan')) return 0; return K(f, 'zhenji') ? d / 2 : d; };

  Gr.parts.push({ install(A) { A.on('income', month, { owner: 'growth', when: on, order: 30 }); }, load(g) { const was = SG.G; SG.G = g; try { for (const id in g.growth.f) if (g.growth.f[id].kn) regrade(+id); } finally { SG.G = was; } } });
  if (Gr.reinstall) Gr.reinstall();
  // 月报：等着挑的技艺
  if (SG.GrowthOrders) SG.GrowthOrders.needs.push(g => { const h = Learn.hand(g.player); return h.length ? [{ id: 'tech' + h.map(t => t.id).join(), w: 48, icon: 'gr.know', title: '学成一门技艺', line: h.map(t => t.name).join(' · '), go: '挑选', to: ['learn', {}] }] : []; });
  SG.Learn = Learn;
})();
