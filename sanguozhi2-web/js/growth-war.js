'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世 · 用兵的缓急与名分（SG.GrowthAI.war；design-v4/growth2/IMPLEMENTATION.md §6.13、§6.17、§9）
   电脑各国不再月月打仗：
     兴兵之念  每月按性情掷一次（枭雄 7.5 %，其余 1.4 %，守成者无），年头越久越大，占地越广越小；头九个月谁也不动
     打得过吗  出击的兵力 ÷ 守方 ≥ 1.05 ×（玩家按开局难易 0.85–1.35）+ 敬畏（声望高而两年不动兵者，至多 +0.48）；交好 60 以上要 1.6
     师出有名  两年内打过我 · 一年内打过我的盟邦 · 君主德低于 35 · 城中民心低于 48；无名之师只有枭雄肯发
     打玩家前  必先集结，提前 3 / 2 / 1 个月（从容 / 寻常 / 争霸）有探马来报；到时打不过就散
   状态（随存档）
     F.wr { 势力: 月 }  谁在何时打过我     F.wt { c 城, s 出兵城, m 发兵的月, n 兵力 }  正在集结、要打玩家的一座城     F.lw 最近一次主动出兵的月（攻有主之城）     F.wu 兴兵之念到哪个月为止
   公开
     Gr.just(f, d, c) → 名分的缘由 | null     Gr.grace() 开局几个月内无人来攻     Gr.threats() → [{ f, c, from, months, men, def }]
     AI.war(f, news) → { go, mass, may(T, op), aim(T, op) }（在 StrategyAI.planFaction 里用）
   ========================================================================== */
(function () {
  const SG = window.SG, Gr = SG.Growth, AI = SG.GrowthAI;
  if (!AI || !Gr || !Gr.N) return;
  const N = Gr.N, W = N.army.war, G = () => SG.G, on = Gr.on, cl = (x, a, b) => (x < a ? a : x > b ? b : x);
  const start = () => { const D = SG.ScenarioData; return D.StartYear * 12 + D.StartMonth; }, turn = () => G().monthIndex - start();
  Gr.turn = turn;
  const diff = () => { const d = G().difficulty; return d === 'easy' || d === 'hard' ? d : 'normal'; }, pick = (e, n, h) => ({ easy: e, normal: n, hard: h }[diff()]);
  const rel = (a, b) => (SG.Engage && SG.Engage.rel ? SG.Engage.rel(a, b) : 0);
  // 所知的天下有几座城（一统、缓急都按它算；大地图是离首都最近的 48 座，第十一步补上）
  Gr.known = Gr.known || (() => Math.min(48, G().cities.length));

  // ---------------------------------------------------------------- 名分 --
  Gr.just = function (f, d, c) {
    const g = G(), F = Gr.fac(f), mi = g.monthIndex; if (!F || d < 0) return 'none';
    if (F.wr && F.wr[d] !== undefined && mi - F.wr[d] < 24) return 'struck';
    const D = g.factions[d]; if (D && D.virtue < 35) return 'cruel';
    if (c && c.order !== undefined && c.order < 48) return 'unrest';
    for (const x of g.factions) { if (!x.alive || x.id === f || x.id === d) continue; const w = Gr.fac(x.id); if (w && w.wr && w.wr[d] !== undefined && mi - w.wr[d] < 12 && (g.allied(x.id, f) || (SG.Mods && SG.Mods.noAttack(x.id, f)))) return 'friend'; }
    return null;
  };
  // 开局多久没人来打：按玩家的难易（坦途 3 … 绝境 30 个月）× 难度
  Gr.grace = function () { const g = G(), F = g.player >= 0 ? Gr.fac(g.player) : null; return Math.round(N.start.grace[cl((F ? F.step : 3) - 1, 0, 4)] * pick(1.5, 1, .6)); };
  Gr.warned = () => pick(3, 2, 1) + (Gr.knows(G().player, 'fengsui') ? 1 : 0);

  // ---------------------------------------------------------------- 兴兵之念 --
  AI.warChance = function (f) {
    const g = G(), F = Gr.fac(f), t = turn(); if (!F || F.nat === 'idle' || t < 9) return 0;
    return (Gr.styleOf(f).army >= 1 ? W[0] : W[1]) * (1 + t / 200) * cl(1.25 - 2 * g.cityCount(f) / Gr.known(), .12, 1);
  };
  AI.stats.wishes = 0; AI.stats.called = 0;
  AI.war = function (f, news) {
    const g = G(), F = Gr.fac(f), mi = g.monthIndex, conq = Gr.styleOf(f).army >= 1, name = () => g.factions[f].name;
    const plan = F.wt && g.cities[F.wt.c] && g.cities[F.wt.c].owner === g.player ? F.wt : null; if (F.wt && !plan) delete F.wt;
    const due = plan && mi >= plan.m, late = plan && mi > plan.m + 1;
    if (late) { news.push(`${name()}的大军散去了，${g.cities[plan.c].name}之危已解。`); delete F.wt; }
    if (F.wu !== undefined && F.wu < mi) delete F.wu; if (!plan && F.wu === undefined && Gr.rng('wish', f).chance(AI.warChance(f))) { F.wu = mi + 3; AI.stats.wishes++; } const wish = !plan && F.wu !== undefined;   // 动了念头，集结三个月之内总要找机会发兵
    const o = {
      go: !late && (due || wish), mass: plan && !late ? g.cities[plan.c] : null,
      // 这一仗打不打（op：StrategyAI.planTarget 的方案）
      may(T, op) {
        const d = T.owner; if (d < 0) return true; if (due) return T.id === plan.c; if (!wish) return false;
        const r = op.pf / Math.max(1, op.pd), D = Gr.fac(d), x = g.factions[d], me = d === g.player, quiet = mi - (D.lw === undefined ? -99 : D.lw) > 24;
        const need = N.army.war[4] === undefined ? 1.05 : N.army.war[4], ask = need * (me ? N.start.fear[cl(D.step - 1, 0, 4)] : 1) + (quiet ? cl((x.prestige || 0) / 1500, 0, 1.2) * .4 : 0);
        return r >= ask && !(rel(f, d) >= 60 && r < 1.6) && (conq || !!Gr.just(f, d, T));
      },
      // 要打玩家：先集结、放出风声；真正发兵在 Gr.warned() 个月之后
      aim(T, op) {
        if (T.owner !== g.player || due) return true; const S = op.waves[0].S;
        F.wt = { c: T.id, s: S.id, m: mi + Gr.warned(), n: Math.round(op.pt / 100) * 100 };
        news.push(`探马来报：${name()}在${S.name}集结兵马，意在${T.name}！`); o.mass = T; o.go = false; return false;
      },
    };
    return o;
  };
  // 案头与地图用：有谁正要来打
  Gr.threats = function () {
    const g = G(), out = []; if (!on() || g.player < 0) return out;
    for (const x of g.factions) { const F = x.alive && Gr.fac(x.id), p = F && F.wt; if (!p || g.cities[p.c].owner !== g.player) continue; out.push({ f: x.id, c: g.cities[p.c], from: g.cities[p.s], months: Math.max(0, p.m - g.monthIndex), men: p.n, def: g.troopsIn(g.cities[p.c]) }); }
    return out.sort((a, b) => a.months - b.months);
  };
  // 出兵的账：谁打了谁
  if (SG.Events) SG.Events.on('conquest.prepare', s => {
    if (!on() || !s || !s.target) return; const A = s.attacker, d = s.target.owner; if (A < 0 || d < 0) return; const mi = G().monthIndex, F = Gr.fac(A), D = Gr.fac(d);
    if (F) { F.lw = mi; if (F.wu !== undefined) F.wu = mi; if (F.wt && F.wt.c === s.target.id) delete F.wt; } if (D) (D.wr || (D.wr = {}))[A] = mi; AI.stats.called++;
  });
  // 两年以前的旧账不留（存档小些）
  Gr.parts.push({ install(A) { A.on('news', ctx => { const g = ctx.g, mi = g.monthIndex; if (mi % 6) return; for (const id in g.growth.f) { const F = g.growth.f[id]; if (F.wr) { for (const k in F.wr) if (mi - F.wr[k] > 24) delete F.wr[k]; if (!Object.keys(F.wr).length) delete F.wr; } } }, { owner: 'growth', when: on, order: 90 }); } });
  if (Gr.reinstall) Gr.reinstall();
})();
