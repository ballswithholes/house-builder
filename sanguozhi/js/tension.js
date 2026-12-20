'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 第七版 · 盛极而衰（后期张力）
   疆域越大越难治：
     疆域过广：势力占全图城池的两成多以后，离都城（君主所在城）越远的城税收越少（至多 −12%），
               远方武将的忠诚每月慢慢流失（不低于 35）。
     据城叛投：远方太守拥兵自重（忠诚不满 100、才干越高越危险；有官职护持减半）时可能带着城投向邻近势力（挑城最少的一家，强者不会因此更强）；
               忠诚不足 60 的同僚随他而去，其余回本势力最近的城。每个势力每三个月至多一次。
     严冬行军：十二月至二月攻打寒地（北方汉地、草原、高句丽、日耳曼、凯尔特、萨尔马提亚）的城，出征部队先冻伤 6%；
               电脑在严冬不爱打寒地（目标排序 +0.35）。
   不存档：全部由当前地图推出；疆域、距离只用确定的计算，叛投用随机数（仅本模块开着时）。
   电脑：同一套规则；远方太守的忠诚门槛更高（strategy-ai 的赏赐看 rewardBoost(c)）。

   SG.Tension.enabled（缺省 true）   CFG
   strain(f) → 0..1   capital(f) → 城   hops(c) → 离都城的程数   far(c) → 0..1   incomePct(c) → ≤ 0
   cold(c) · winter(month?) · winterHit(target) → 0 或冻伤比例   rewardBoost(c) → 赏赐门槛的加量
   monthly(ctx)（StrategyAI 'defections' 之后）   describe(f) → 界面用的一句话
   ========================================================================== */
(function () {
  const SG = window.SG;
  const Tension = { enabled: true };
  const on = () => Tension.enabled !== false && !!SG.G;
  const CFG = {
    shareLo: 0.22, shareHi: 0.55,      // 占全图城池的比例：从 22% 开始，到 55% 满
    farLo: 2, farSpan: 4,              // 离都城 ≤ 2 程不受影响，6 程以上满
    incomeMax: 0.12,                   // 远方城税收至多 −12%
    driftFloor: 35,                    // 忠诚流失不低于此
    revoltLoy: 100, revoltSpan: 50, followLoy: 60, revoltP: 0.05, revoltFar: 0.25, everyN: 3, shieldK: 0.5,   // 忠诚满 100 不反；有官职、羁绊护持的减半
    winterMonths: [12, 1, 2], winterLoss: 0.06, winterAiK: 0.35,
    coldCult: ['steppe', 'korea', 'german', 'celt', 'sarmatian'], coldLat: 37.5,
    rewardBoost: 15,
  };
  const G = () => SG.G;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ---- 疆域 ----
  function strain(f) {
    const g = G();
    if (!on() || !g || f < 0 || !g.factions[f] || !g.factions[f].alive) return 0;
    let n = 0; for (const c of g.cities) if (c.owner === f) n++;
    return clamp((n / g.cities.length - CFG.shareLo) / (CFG.shareHi - CFG.shareLo), 0, 1);
  }
  function capital(f) {
    const g = G();
    if (!g || f < 0) return null;
    const r = g.ruler ? g.ruler(f) : null;
    if (r && r.city >= 0 && g.cities[r.city] && g.cities[r.city].owner === f) return g.cities[r.city];
    return g.cities.find(c => c.owner === f) || null;
  }
  // 离都城的程数：按城与城的连线（海路算两程）；同一月、同一都城、同样城数时缓存
  let cache = { key: '', d: null };
  function distMap(f) {
    const g = G(), cap = capital(f);
    if (!cap) return null;
    let n = 0; for (const c of g.cities) if (c.owner === f) n++;
    const key = g.monthIndex + '/' + f + '/' + cap.id + '/' + n;
    if (cache.key === key) return cache.d;
    const d = new Array(g.cities.length).fill(Infinity);
    d[cap.id] = 0;
    // 0-1-2 权重的小图：用简单的 Dijkstra（城数一百多，足够快）
    const done = new Array(g.cities.length).fill(false);
    for (;;) {
      let u = -1;
      for (let i = 0; i < d.length; i++) if (!done[i] && d[i] < Infinity && (u < 0 || d[i] < d[u])) u = i;
      if (u < 0) break;
      done[u] = true;
      for (const v of g.cities[u].links) if (d[u] + 1 < d[v]) d[v] = d[u] + 1;
      if (g.seaLinks) for (const k of g.seaLinks) {
        const p = k.split('-'), a = +p[0], b = +p[1];
        const v = a === u ? b : b === u ? a : -1;
        if (v >= 0 && d[u] + 2 < d[v]) d[v] = d[u] + 2;
      }
    }
    cache = { key, d };
    return d;
  }
  function hops(c) {
    if (!c || c.owner < 0) return 0;
    const d = distMap(c.owner);
    return d && d[c.id] < Infinity ? d[c.id] : CFG.farLo + CFG.farSpan;
  }
  function far(c) { return clamp((hops(c) - CFG.farLo) / CFG.farSpan, 0, 1); }
  function incomePct(c) { if (!on() || !c || c.owner < 0) return 0; const s = strain(c.owner); return s > 0 ? -CFG.incomeMax * s * far(c) : 0; }
  function rewardBoost(c) { if (!on() || !c || c.owner < 0) return 0; return Math.round(CFG.rewardBoost * strain(c.owner) * far(c)); }

  // ---- 严冬 ----
  function winter(month) { const m = month || (G() ? G().month : 0); return CFG.winterMonths.indexOf(m) >= 0; }
  function cold(c) {
    if (!c) return false;
    const cu = c.culture || 'han';
    if (CFG.coldCult.indexOf(cu) >= 0) return true;
    return cu === 'han' && typeof c.lat === 'number' && c.lat >= CFG.coldLat;
  }
  function winterHit(target) { return on() && winter() && cold(target) ? CFG.winterLoss : 0; }

  // ---- 每月：忠诚流失、据城叛投、正月的提醒 ----
  function monthly(ctx) {
    const g = G();
    if (!on() || !g) return;
    const mi = g.monthIndex, news = ctx && ctx.news;
    for (const f of g.factions) {
      if (!f.alive) continue;
      const s = strain(f.id);
      if (!(s > 0)) continue;
      // 忠诚流失：远方城的武将，每四个月里有 round(4 × s × far) 个月 −1（按武将编号错开，不耗随机数）
      for (const c of g.cities) {
        if (c.owner !== f.id) continue;
        const fr = far(c);
        if (!(fr > 0)) continue;
        const k = Math.round(4 * s * fr);
        if (!k) continue;
        for (const x of g.officersIn(c)) if (!g.isRuler(x) && x.loyalty > CFG.driftFloor && ((mi + x.id) % 4) < k) x.loyalty -= 1;
      }
      // 据城叛投：每个势力每 everyN 个月查一次，一次至多一城
      if ((mi + f.id) % CFG.everyN !== 0) continue;
      const cand = [];
      for (const c of g.cities) {
        if (c.owner !== f.id || c.governor < 0) continue;
        const gov = g.generals[c.governor];
        if (!gov || gov.dead || g.isRuler(gov) || gov.faction !== f.id) continue;
        if (g.officersIn(c).some(x => g.isRuler(x))) continue;            // 君主在城中，压得住
        const fr = far(c);
        if (fr < CFG.revoltFar) continue;
        const p = risk(c, gov);
        if (p > 0) cand.push({ c, gov, p });
      }
      for (const x of cand) {
        if (SG.Random.value() >= x.p) continue;
        revolt(x.c, x.gov, ctx);
        break;
      }
    }
    if (news && g.month === 1 && g.player >= 0) {
      const s = strain(g.player);
      if (s > 0) {
        news.push(describe(g.player));
        const r = atRisk(g.player).slice(0, 3);
        if (r.length) news.push('远方太守拥兵自重：' + r.map(x => `${x.gov.name}（${x.c.name}，忠诚 ${x.gov.loyalty}）`).join('、') + '。');
      }
    }
  }
  // 叛投的可能（每次检查）：疆域 × 远近 × (100 − 忠诚) / 50 × 才干（最强一项 70 → ×0.5，100 → ×1）× revoltP；
  // 官职、羁绊的护持（effLoy 比忠诚高 10 以上）× shieldK
  function risk(c, gov) {
    if (!on() || !c || c.owner < 0 || !gov) return 0;
    const g = G(), Mo = SG.Mods;
    if (g.isRuler(gov) || gov.faction !== c.owner) return 0;
    const s = strain(c.owner), fr = far(c);
    if (!(s > 0) || fr < CFG.revoltFar) return 0;
    const L = gov.loyalty;
    if (L >= CFG.revoltLoy) return 0;
    const shield = Mo && Mo.effLoy ? Mo.effLoy(gov) - L >= 10 : false;
    const amb = clamp(0.5 + (Math.max(gov.war, gov.intel, gov.pol) - 70) / 60, 0.5, 1);
    return s * fr * (CFG.revoltLoy - L) / CFG.revoltSpan * amb * CFG.revoltP * (shield ? CFG.shieldK : 1);
  }
  // 玩家用：本势力里有叛投之虞的远方城（风险从高到低）
  function atRisk(f) {
    const g = G();
    if (!on() || !g) return [];
    const out = [];
    for (const c of g.cities) if (c.owner === f && c.governor >= 0) { const gv = g.generals[c.governor]; const p = risk(c, gv); if (p > 0 && !g.officersIn(c).some(x => g.isRuler(x))) out.push({ c, gov: gv, p }); }
    return out.sort((a, b) => b.p - a.p);
  }
  function revolt(c, gov, ctx) {
    const g = G(), oldF = c.owner, Mo = SG.Mods;
    const effLoy = x => (Mo && Mo.effLoy ? Mo.effLoy(x) : x.loyalty);
    // 投向：接壤的其他势力里城最少的一家（不让强者更强）；没有接壤的就自立为在野
    const nb = new Map();
    for (const j of c.links) { const o = g.cities[j].owner; if (o >= 0 && o !== oldF && g.factions[o].alive) nb.set(o, 0); }
    for (const o of nb.keys()) nb.set(o, g.cities.filter(x => x.owner === o).length);
    let to = -1;
    for (const [o, n] of nb) if (to < 0 || n < nb.get(to) || (n === nb.get(to) && o < to)) to = o;
    const here = g.officersIn(c).filter(x => x !== gov);
    const follow = here.filter(x => effLoy(x) < CFG.followLoy), stay = here.filter(x => effLoy(x) >= CFG.followLoy);
    // 外出 / 伤病、本月不在城中的本势力武将也要离开这座城
    const away = g.generals.filter(x => x.faction === oldF && x.city === c.id && !x.dead && x !== gov && here.indexOf(x) < 0);
    const go = [gov].concat(follow);
    if (to >= 0) {
      for (const x of go) { x.faction = to; x.loyalty = x === gov ? 60 : 55; }
      c.owner = to;
      g.autoGovernor(c);
    } else {
      for (const x of go) { x.faction = -1; x.loyalty = 0; }
      c.owner = -1; c.governor = -1;
    }
    g.rehomeStrays(stay.concat(away));
    g.checkFactionDeath(oldF);
    const fromN = g.factions[oldF].name, toN = to >= 0 ? g.factions[to].name : '';
    const line = to >= 0 ? `${gov.name}据${c.name}叛${fromN}，投${toN}！` : `${gov.name}据${c.name}自立，脱离${fromN}！`;
    g.addLog(line);
    if (ctx && ctx.news && (oldF === g.player || to === g.player)) ctx.news.push(line + (follow.length ? `（${follow.map(x => x.name).join('、')}随行）` : ''));
    else if (ctx && ctx.news) ctx.news.push(line);
    if (ctx) (ctx.revolts || (ctx.revolts = [])).push({ city: c.id, gen: gov.id, from: oldF, to, follow: follow.map(x => x.id) });
    Tension.stats.revolts++;
    if (SG.Events) SG.Events.emit('tension.revolt', { city: c.id, gen: gov.id, from: oldF, to });
  }

  function describe(f) {
    const s = strain(f);
    if (!(s > 0)) return '';
    const pct = Math.round(CFG.incomeMax * s * 100);
    return `疆域辽阔：离都城愈远的城税收愈少（至多 −${pct}%），远方武将人心浮动；忠诚不满的远方太守可能据城叛投（才干越高越危险）。赏赐、官职、仁政的太守可安其心，君主坐镇则无虞。`;
  }

  // ---- 接线 ----
  let off = null;
  function install() {
    if (!off && SG.Mods && typeof SG.Mods.provide === 'function') {
      off = SG.Mods.provide({
        strain: c => incomePct(c),
        aiTargetK: (f, t) => (on() && winter() && cold(t) ? CFG.winterAiK : 0),
      }, { owner: 'tension', when: () => Tension.enabled !== false });
    }
    const A = SG.StrategyAI;
    if (A && typeof A.on === 'function' && !install.hooked) {
      install.hooked = true;
      A.on('defections', ctx => monthly(ctx), { owner: 'tension', when: () => Tension.enabled !== false, order: 60 });
    }
    const E = SG.Events;
    if (E && !install.ev) {
      install.ev = true;
      // 严冬行军：出征时先冻伤（玩家、电脑、委任都走 Conquest.prepare）
      E.on('conquest.prepare', s => {
        if (!s || !s.target) return;
        const k = winterHit(s.target);
        if (!k) return;
        let lost = 0;
        for (const x of s.atk) { const d = Math.round(x.troops * k); x.troops -= d; lost += d; }
        s.winterLoss = lost;
        const g = G();
        if (g && lost > 0) g.addLog(`${g.factions[s.attacker] ? g.factions[s.attacker].name : ''}军冒雪进攻${s.target.name}，冻伤 ${lost} 人。`);
        Tension.stats.winterLoss += lost;
      });
    }
  }
  install();

  Object.assign(Tension, { CFG, strain, capital, hops, far, incomePct, rewardBoost, winter, cold, winterHit, monthly, risk, atRisk, revolt, describe, install, stats: { revolts: 0, winterLoss: 0 } });
  SG.Tension = Tension;
})();
