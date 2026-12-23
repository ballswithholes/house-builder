'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 君主难度（选君主画面上的五级）

   难度只看开局的局面，不看玩家：同一局面每次算出的结果一样，不取随机数，不改动任何数据。
   七项（都折成「己方 ÷ 对手」的对数，正 = 有利；公式与校准见 design-v4/GENERALS.md）：
     army    全军战力（各将满编兵力 × 武力）        ÷ 邻敌的战力（按好恶折算，盟友只算一成半）
     staff   武将人数与最好的三、五名的本事
     lands   城数
     wealth  全部城的月收入与秋粮                   ÷ 最富的邻敌（时间拖得越久，差得越多）
     place   位置：接壤的敌家越多、后方的城越少越不利；没有接壤的敌家最有利
     room    邻近的无主之城：可以先取的地方
     loyal   忠诚不足 70 的武将占几成
   SG.Difficulty.of(g, f) → { step: 1–5, name, reason, score, parts } | null（势力不存在时）
   SG.Difficulty.NAMES     五级的名称
   ========================================================================== */
(function () {
  const SG = window.SG;
  const NAMES = ['坦途', '顺势', '均势', '艰难', '绝境'];
  // 权重与分界：对照全电脑推演定下（中国各时期 16 局、世界 20 局，各 15 年；结果存 tests/refs/difficulty-sim.json）
  const WEIGHT = { army: 0.5, staff: 0.75, lands: 0.75, wealth: 0.15, place: 0.25, room: 0.8, loyal: 0.5 };
  const CUT = [2.5, 0.8, -0.4, -1.5];   // ≥ 2.5 坦途，≥ 0.8 顺势，≥ −0.4 均势，≥ −1.5 艰难，以下绝境
  const FAR = 0.2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ln = Math.log;

  const force = x => SG.maxTroops(x) * (0.55 + x.war / 220);
  const best = x => Math.max(x.war, x.intel, x.pol);
  // 一座城的家底：月收入 × 12 + 秋粮折金（十斗粮 ≈ 一金）
  function worth(c) { const B = SG.Balance; return (c.industry * B.GoldPerIndustry + c.town * B.GoldPerTown) * 12 + c.land * B.FoodPerLand * 0.1; }
  // 好感 −100…100 → 威胁的折扣：世仇 1.4，不相干 1，友好 0.6；盟友 0.15
  function menace(g, f, h) {
    if (g.allied(f, h)) return 0.15;
    const r = (g.engage && g.engage.rel && g.engage.rel[Math.min(f, h) + '-' + Math.max(f, h)]) | 0;
    return clamp(1 - r / 250, 0.6, 1.4);
  }

  function survey(g) {
    const n = g.factions.length, S = [];
    for (let f = 0; f < n; f++) S.push({ f, army: 0, worth: 0, men: [], cities: [], near: new Map(), free: new Set(), front: 0 });
    const at = g.cities.map(() => 0), val = g.cities.map(worth);
    for (const x of g.generals) if (!x.dead && x.faction >= 0) { const v = force(x); S[x.faction].army += v; S[x.faction].men.push(x); if (g.cities[x.city] && g.cities[x.city].owner === x.faction) at[x.city] += v; }
    for (const c of g.cities) if (c.owner >= 0) { S[c.owner].worth += val[c.id]; S[c.owner].cities.push(c); }
    for (const s of S) for (const c of s.cities) {
      const hs = new Set(); let two = null;
      for (const j of c.links) { const o = g.cities[j].owner; if (o >= 0 && o !== s.f) hs.add(o); else if (o < 0) { (two = two || []).push(j); s.free.add(j); } }
      if (hs.size) s.front++;
      for (const h of hs) s.near.set(h, 1);
      // 隔着一座无主之城的也算邻敌，威胁减半
      for (const j of two || []) for (const k of g.cities[j].links) { const o = g.cities[k].owner; if (o >= 0 && o !== s.f && !s.near.has(o)) s.near.set(o, 0.5); }
    }
    // 邻敌能用在这一面的力量：两程以内的城全算，更远的只算两成（大国的兵守着各处边境）
    for (const s of S) {
      const seen = new Set(s.cities.map(c => c.id)); let ring = Array.from(seen);
      s.reach = new Map();
      for (let d = 0; d < 2; d++) {
        const next = [];
        for (const i of ring) for (const j of g.cities[i].links) if (!seen.has(j)) { seen.add(j); next.push(j); const o = g.cities[j].owner; if (o >= 0 && o !== s.f) { const r = s.reach.get(o) || [0, 0]; r[0] += at[j]; r[1] += val[j]; s.reach.set(o, r); } }
        ring = next;
      }
    }
    return S;
  }
  let memo = null;
  function table(g) {
    const key = g.scenario + '/' + g.monthIndex + '/' + g.generals.length;
    if (memo && memo.g === g && memo.key === key) return memo.S;
    memo = { g, key, S: survey(g) };
    return memo.S;
  }

  function parts(g, f) {
    const S = table(g), s = S[f];
    if (!s || !s.cities.length || !s.men.length) return null;
    const foes = Array.from(s.near, ([h, w]) => ({ h, w: w * menace(g, f, h), army: FAR * S[h].army + (1 - FAR) * (s.reach.get(h) || [0])[0], worth: FAR * S[h].worth + (1 - FAR) * (s.reach.get(h) || [0, 0])[1] })).filter(e => S[e.h].cities.length);
    const top = foes.slice().sort((a, b) => b.army * b.w - a.army * a.w)[0] || null;
    const against = foes.reduce((q, e) => q + e.army * e.w * (e === top ? 1 : 0.35), 0);
    const rich = foes.reduce((q, e) => Math.max(q, e.worth * Math.min(1, e.w)), 0);
    const five = s.men.map(best).sort((a, b) => b - a).slice(0, 5);
    // 前三名六成、前五名四成；不足的人数按零计：人少本身就是难处
    const skill = 0.2 * five.slice(0, 3).reduce((q, v) => q + v, 0) + 0.08 * five.reduce((q, v) => q + v, 0);
    const weak = s.men.filter(x => x.loyalty < 70 && x !== g.ruler(f)).length / s.men.length;
    const enemies = foes.filter(e => e.w > 0.3).length;
    return {
      army: clamp(against > 0 ? ln(s.army / against) : 1.2, -3, 1.6),
      staff: clamp((skill - 72) / 14 + ln(s.men.length / 8) / 2, -3, 2),
      lands: clamp(ln(s.cities.length / 2.5), -1, 1.8),
      wealth: clamp(rich > 0 ? ln(s.worth / rich) : 1, -2.5, 1.5),
      place: clamp(enemies ? 0.9 - 0.45 * enemies + 0.9 * (1 - s.front / s.cities.length) : 1.5, -1.6, 1.5),
      room: Math.min(1.2, 0.4 * s.free.size),
      loyal: -2 * weak,
      _: { foes: foes.length, enemies, top, men: s.men.length, cities: s.cities.length, skill, ally: Array.from(s.near.keys()).find(h => g.allied(f, h)) },
    };
  }
  function scoreOf(p) { let v = 0; for (const k in WEIGHT) v += WEIGHT[k] * p[k]; return v; }
  const stepOf = v => { let i = 0; while (i < CUT.length && v < CUT[i]) i++; return i + 1; };

  // 一句缘由：有利的局面说最大的长处，不利的说最大的难处，均势时说难处。
  // 各项先减去这一局各家的平均，说的是这位君主与众不同的地方
  let mean = null;
  function means(g) {
    const S = table(g);
    if (mean && mean.S === S) return mean.m;
    const all = g.factions.filter(f => f.alive).map(f => parts(g, f.id)).filter(Boolean), m = {};
    for (const k in WEIGHT) m[k] = all.reduce((q, p) => q + p[k], 0) / Math.max(1, all.length);
    mean = { S, m };
    return m;
  }
  function reason(g, p, step) {
    const m = means(g), x = p._, by = Object.keys(WEIGHT).map(k => [k, WEIGHT[k] * (p[k] - m[k])]).sort((a, b) => b[1] - a[1]);
    const foe = x.top ? g.factions[x.top.h].name : '';
    if (step <= 2) {
      for (const [k] of by) {
        if (k === 'place') return x.enemies ? '后方安稳，强敌不多' : '四邻无强敌，可以从容经营';
        if (k === 'staff') return x.men >= 10 ? '人才济济，文武兼备' : '部下虽不多，却多良将';
        if (k === 'army') return '兵力压过四邻';
        if (k === 'lands') return '城多地广，家底厚实';
        if (k === 'wealth') return '钱粮丰足，久战有利';
        if (k === 'room') return '四周多无主之城，可先取为根基';
      }
    }
    // 只有一城的君主太多，单说这一句分不出高下：连第二条难处一起说
    const one = x.cities === 1, head = one ? '只有一城，' : '';
    for (const [k] of by.reverse()) {
      if (k === 'army' && foe && p.army < 0) return one ? '孤城一座，强邻' + foe + '近在咫尺' : '强邻' + foe + '兵势更盛';
      if (k === 'staff' && p.staff < 0.6) return head + (x.men === 1 ? '麾下无将可用' : x.men <= 3 ? '只有' + x.men + '名武将可用' : '缺少能独当一面的人才');
      if (k === 'lands' && !one && p.lands < 0.5) return '地盘狭小';
      if (k === 'wealth' && p.wealth < 0) return head + '钱粮不如邻敌，拖久不利';
      if (k === 'place' && x.enemies > 2) return head + '四面受敌：与' + x.enemies + '家接壤';
      if (k === 'loyal' && p.loyal < 0) return head + '部下人心不稳';
    }
    if (one) return '只有一城立足';
    return '';
  }

  function of(g, f) {
    const p = g && parts(g, f);
    if (!p) return null;
    const score = scoreOf(p), step = stepOf(score);
    return { step, name: NAMES[step - 1], reason: reason(g, p, step), score, parts: p };
  }

  SG.Difficulty = { NAMES, WEIGHT, CUT, of, parts, scoreOf, stepOf };
})();
