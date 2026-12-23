/* ============================================================================
   tourney.js —— 武林大会的规则（design-v4/TOURNAMENT.md §3–§7、§10.2、§10.4、§11）
   纯规则：不依赖 THREE / DOM，Node 测试可直接加载（tests/tourney.js）。

   每年正月办一届：十一月结束时发英雄帖（announce），正月由流程（js/tourney-flow.js）或月末管线（没有玩家可问时）
   开赛（start）→ 逐场 simMatch / recordGame → advance → apply 写回奖励、负伤、战绩与英雄榜。
   赛事状态 T 不进存档（一届在一个月内办完）；存档只有 G.tourney（§10.4）与武将身上的 injury / bonusSpecial。

   随机数约定（§5.5）：大会从不取用主随机流 SG.Random 的数。抽签、负伤、奖品各用
   SG.SeededRandom(hash32(G.seed, 年, 'tourney', 标签, …)) 自己的一条流；需要跑决斗模拟或调用别的模块（发奖、换装）时
   先 SG.Random.swap(自己的流) 再 restore，所以办不办大会，战役此后的随机序列完全一样。

   SG.Tourney：
     enabled · saveKeys · init(G) · migrate(G, from) · load(G, data) · state(G)
     firstYear(G) · due(G) · announce(G) → { year, host, city, news } | null · pickHost(G) → 势力 id · hostCity(G, f) → 城
     eligible(G, gen, forAI?) → { ok, why } · seedScore(G, gen) · aiPick(G, f) → [gen] · defaultPick(G, f) → [gen]
     start(G, playerEntries | null) → T · makeDraw(entrants, rng) · seedOrder(S) · meetRound(i, j) · collisionCost(slots)
     roundName(T, r) · pending(T) → [match] · sides(m) → [高位种子, 低位种子] · needsScreen(T, m) · playerSide(T, m)
     simGame(T, m) → 决斗结果 · simMatch(T, m) · recordGame(T, m, res) · advance(T) → bool · playOut(T)
     podium(T) · rewards(T) · claim(T, place, itemId) · predict(T, name) · sponsor(T, tier) · apply(T) · autoAll(G, opts) → T
     estimate(G, gen, draft) · winChance(a, b) · injuryChance(info, gen) · injuryWar(gen) · injured(gen)
     championships(name) · history(G) · truceCity(G) → 城 id | -1 · rng(G, tag, …) · hash32(…)
   ============================================================================ */
(function () {
  'use strict';
  const root = typeof window !== 'undefined' ? window : globalThis;
  const SG = root.SG = root.SG || {};
  const D = () => SG.TourneyData;
  const G = () => SG.G;
  const DEC = () => (SG.Balance && SG.Balance.Decisions) || {};

  const Tourney = { enabled: true, version: 1, saveKeys: ['tourney'], simMode: null, interactive: null, stats: { held: 0, duels: 0, ms: 0 } };
  const isOn = () => Tourney.enabled !== false && !!D();

  // ================================================================ 随机数 ==
  function hash32() {
    let h = 2166136261;
    for (let i = 0; i < arguments.length; i++) {
      const s = String(arguments[i]);
      for (let j = 0; j < s.length; j++) { h ^= s.charCodeAt(j); h = Math.imul(h, 16777619); }
      h ^= 0x7c; h = Math.imul(h, 16777619);
    }
    h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
    return h >>> 0;
  }
  function rngAt(g, year, tag, rest) { return SG.SeededRandom(hash32.apply(null, [g.seed | 0, year, 'tourney', tag].concat(rest || []))); }
  function rng(g, tag) { return rngAt(g, g.year, tag, Array.prototype.slice.call(arguments, 2)); }
  const stream = (T, tag, a, b) => rngAt(T.g, T.year, tag, [a === undefined ? '' : a, b === undefined ? '' : b]);
  // 借主随机流的名义跑一段别人的代码：换成自己的流，跑完换回
  function isolated(k, fn) {
    const R = SG.Random;
    if (!R || typeof R.swap !== 'function') return fn();
    const prev = R.swap(k.nextDouble);
    try { return fn(); } finally { R.restore(prev); }
  }

  // ================================================================ 存档 ==
  function blank(g, held) { return { next: null, held, hosts: [], count: 0, wins: {}, reigning: null, stats: {}, history: [], predictHits: 0 }; }
  function state(g) {
    g = g || G();
    if (!g) return null;
    if (!g.tourney) g.tourney = blank(g, g.year);
    return g.tourney;
  }
  // 新开一局：首届在起始年的下一年。读旧档（v3，或没有本模块状态的 v4 档）：当年不再补办，明年正月照常
  // （strategy-ai.js 在本文件之后载入，月末管线的钩子在 init / migrate / load 时补挂）
  Tourney.init = function (g) { installHooks(); g = g || G(); if (g && !g.tourney) g.tourney = blank(g, g.year); };
  Tourney.migrate = function (g, from) { installHooks(); g = g || G(); if (g && !g.tourney) g.tourney = blank(g, g.year); };
  Tourney.load = function (g, data) { installHooks(); /* 存档里的 G.tourney 原样使用（缺的字段读时按空处理，不改动存档内容） */ };
  Tourney.state = state;

  const scen = g => (g && g.scenario) || 'classic';
  const scenKind = g => (scen(g) === 'world' ? 'world' : 'classic');   // 中国的各时期与经典剧本同一套数值
  function firstYear(g) {
    const sc = SG.Scenarios && SG.Scenarios[scen(g)];
    const y0 = sc && sc.StartYear ? sc.StartYear : (SG.ScenarioData && SG.ScenarioData.StartYear) || 190;
    return y0 + D().FIRST_YEAR_OFFSET;
  }
  function due(g) {
    g = g || G();
    if (!isOn() || !g) return false;
    return g.month === D().MONTH && g.year >= firstYear(g) && ((state(g).held | 0) < g.year);
  }

  // ================================================================ 主办 ==
  function capitalOf(g, f) {
    const fac = g.factions[f];
    if (!fac || !fac.alive) return null;
    const r = g.ruler(f);
    if (r && !r.dead && g.cities[r.city] && g.cities[r.city].owner === f) return g.cities[r.city];
    return g.citiesOf(f)[0] || null;
  }
  const engageOn = () => !!(SG.Engage && SG.Engage.enabled !== false && (typeof SG.Engage.isOn !== 'function' || SG.Engage.isOn()));
  function prestigeOf(g, f) {
    if (engageOn() && typeof SG.Engage.prestige === 'function') { try { return +SG.Engage.prestige(f) || 0; } catch (e) { /* 落到下面 */ } }
    return (g.factions[f].fame | 0) * 10 + g.cityCount(f) * 5;
  }
  function cityLevel(c) { try { return SG.Econ && SG.Econ.cityLevel ? SG.Econ.cityLevel(c) | 0 : 2; } catch (e) { return 2; } }
  function pickHost(g) {
    g = g || G();
    const s = state(g), H = D().HOST;
    // 首届：洛阳（世界剧本：罗马）的主人
    if ((s.count | 0) === 0) {
      const key = D().FIRST_HOST_CITY[scenKind(g)];
      const c = key && g.cityByKey ? g.cityByKey(key) : null;
      if (c && c.owner >= 0 && g.factions[c.owner] && g.factions[c.owner].alive) return c.owner;
    }
    const alive = g.factions.filter(f => f.alive && capitalOf(g, f.id));
    if (!alive.length) return -1;
    let pool = alive.filter(f => cityLevel(capitalOf(g, f.id)) >= H.minCityLevel);
    if (!pool.length) pool = alive;
    const recent = (s.hosts || []).slice(-H.noRepeatYears);
    const fresh = pool.filter(f => recent.indexOf(f.id) < 0);
    if (pool.length >= 3 && fresh.length) pool = fresh;
    pool = pool.slice().sort((a, b) => prestigeOf(g, b.id) - prestigeOf(g, a.id) || g.cityCount(b.id) - g.cityCount(a.id) || (b.fame | 0) - (a.fame | 0) || a.id - b.id);
    return pool[0].id;
  }
  function hostCity(g, f) {
    const s = state(g);
    if ((s.count | 0) === 0) {
      const key = D().FIRST_HOST_CITY[scenKind(g)], c = key && g.cityByKey ? g.cityByKey(key) : null;
      if (c && c.owner === f) return c;
    }
    return capitalOf(g, f);
  }
  // 十一月结束时的英雄帖：定下明年正月的主办与会址
  function announce(g) {
    g = g || G();
    if (!isOn() || !g) return null;
    const s = state(g), year = g.month >= D().ANNOUNCE_MONTH ? g.year + 1 : g.year;
    if (year < firstYear(g) || (s.held | 0) >= year) return null;
    const host = pickHost(g);
    if (host < 0) return null;
    const c = hostCity(g, host);
    if (!c) return null;
    s.next = { year, host, city: c.id };
    const ru = g.ruler(host);
    return { year, host, city: c.id, news: `明年正月，天下英雄会于${c.name}。${ru ? ru.name : g.factions[host].name}主办第${(s.count | 0) + 1}届武林大会。` };
  }
  // 正月里受「大会休兵」保护的会址（没有则 −1）
  function truceCity(g) {
    g = g || G();
    if (!g || !g.tourney || g.month !== D().MONTH) return -1;
    const s = g.tourney;
    if (s.next && s.next.year === g.year) return s.next.city;
    const h = s.history && s.history[s.history.length - 1];
    return h && h.y === g.year && h.cid !== undefined ? h.cid : -1;
  }

  // ================================================================ 参赛资格 ==
  const duelWar = gen => (SG.Mods && SG.Mods.duelWar ? SG.Mods.duelWar(gen) : gen.war);
  function injured(gen, g) { g = g || G(); return !!(gen && gen.injury && g && gen.injury.until > g.monthIndex); }
  function injuryWar(gen) { return injured(gen) ? (gen.injury.war | 0) : 0; }
  function eligible(g, gen, forAI) {
    if (!gen || gen.dead) return { ok: false, why: '已故' };
    if (gen.hidden || gen.faction < 0 || !g.factions[gen.faction] || !g.factions[gen.faction].alive) return { ok: false, why: '在野' };
    if (gen.war < D().MIN_WAR) return { ok: false, why: '武力不足 ' + D().MIN_WAR };
    if (injured(gen, g)) return { ok: false, why: '负伤休养' };
    if ((g.absent && g.absent(gen)) || (SG.Mods && SG.Mods.isAway && SG.Mods.isAway(gen))) return { ok: false, why: '外出未归' };
    if (forAI && g.isRuler(gen) && !DEC().tourneyRulersFight && gen.war < D().AI_RULER_WAR && D().RULER_FIGHTERS.indexOf(gen.name) < 0) return { ok: false, why: '君主不亲自下场' };
    return { ok: true, why: '' };
  }
  function seedScore(g, gen) {
    if (gen === undefined) { gen = g; g = G(); }
    const S = D().SEED, s = g && g.tourney ? g.tourney : null;
    let v = duelWar(gen) + S.level * (gen.level || 1);
    if (s) {
      v += S.title * Math.min(S.titleCap, (s.wins && s.wins[gen.name]) | 0);
      if (s.reigning === gen.name) v += S.reigning;
    }
    if (engageOn() && SG.Engage.hasProject && g.cities[gen.city]) { try { if (SG.Engage.hasProject(g.cities[gen.city], 'drill')) v += S.drillHall; } catch (e) { /* 没有讲武堂 */ } }
    return v;
  }
  const byScore = g => (a, b) => seedScore(g, b) - seedScore(g, a) || b.war - a.war || a.id - b.id;
  function aiPick(g, f) {
    const all = g.generalsOf(f).filter(x => eligible(g, x, true).ok).sort(byScore(g));
    const min = D().AI_WAR[scenKind(g)] || 72, max = D().MAX_PER_FACTION;
    const out = [];
    // 求战心切（ENGAGEMENT 的君臣对话）者优先
    if (engageOn() && SG.Engage.tourneyPicks) { try { for (const id of SG.Engage.tourneyPicks(f)) { const x = g.generals[id]; if (x && all.indexOf(x) >= 0 && out.indexOf(x) < 0 && out.length < max) out.push(x); } } catch (e) { /* 忽略 */ } }
    for (const x of all) { if (out.length >= max) break; if (x.war >= min && out.indexOf(x) < 0) out.push(x); }
    // 礼节性参赛：一人都不够格时，派最强的一位（武力 ≥ 65）
    if (!out.length && all.length && all[0].war >= D().COURTESY_WAR) out.push(all[0]);
    return out.sort(byScore(g));
  }
  function defaultPick(g, f) {
    if (f === undefined) { f = g; g = G(); }
    const all = g.generalsOf(f).filter(x => eligible(g, x, true).ok).sort(byScore(g));
    const min = D().AI_WAR[scenKind(g)] || 72;
    const out = all.filter(x => x.war >= min).slice(0, D().MAX_PER_FACTION);
    if (!out.length && all.length) out.push(all[0]);
    return out;
  }

  // ================================================================ 抽签（§5.1；原型 tourney-proto.js 的算法）==
  function seedOrder(S) {
    let o = [1, 2];
    while (o.length < S) { const n2 = o.length * 2, p = []; for (const x of o) p.push(x, n2 + 1 - x); o = p; }
    return S < 2 ? [1] : o;
  }
  // 两个签位（0 起）最早相遇的轮次：1 + ⌊log2(i xor j)⌋
  function meetRound(i, j) { let x = i ^ j, r = 0; while (x) { r++; x >>= 1; } return r; }
  function collisionCost(slots) {
    const W = D().COLLISION_W;
    let c = 0;
    for (let i = 0; i < slots.length; i++) {
      const a = slots[i]; if (!a) continue;
      for (let j = i + 1; j < slots.length; j++) { const b = slots[j]; if (b && a.f === b.f) c += W[meetRound(i, j)] || 0; }
    }
    return c;
  }
  // entrants: [{ gen, f, score }]（任意顺序）→ { S, K, slots: [entry | null]（null = 轮空）, n, cost }；每个 entry 写上 rank
  function makeDraw(entrants, k) {
    const C = D(), N = entrants.length;
    let S = 8; while (S < N) S *= 2;
    S = Math.min(S, C.MAX_DRAW);
    const ranked = entrants.slice().sort((a, b) => b.score - a.score || a.gen.id - b.gen.id).slice(0, S);
    const n = ranked.length, K = Math.max(2, S / 4);
    const order = seedOrder(S), posOf = new Array(S + 1);
    order.forEach((r, slot) => { posOf[r] = slot; });
    const slots = new Array(S).fill(null);
    const place = (r, e) => { slots[posOf[r]] = e; };
    const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(k.nextDouble() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
    // 种子 1、2 固定；3–4、5–8、9–16、17–32 各成一档，档内随机（取同势力相遇代价最小者）
    place(1, ranked[0]); if (n > 1) place(2, ranked[1]);
    for (let lo = 3; lo <= Math.min(K, n); lo = lo * 2 - 1) {
      const hi = Math.min(lo * 2 - 2, K, n), band = [];
      for (let r = lo; r <= hi; r++) band.push(r);
      const members = band.map(r => ranked[r - 1]);
      let best = null, bestC = Infinity;
      for (let t = 0; t < C.DRAW_TRIES; t++) {
        const perm = shuffle(members.slice());
        band.forEach((r, i) => place(r, perm[i]));
        const c = collisionCost(slots);
        if (c < bestC) { bestC = c; best = perm; }
        if (c === 0) break;
      }
      band.forEach((r, i) => place(r, best[i]));
    }
    // 轮空 B = S − n 个，给名次 1..B：种子的轮空在他对面；B > K 时名次 K+1..B 随机占一个空的对阵格，对面轮空
    const B = S - n, bye = new Array(S).fill(false);
    for (let r = 1; r <= Math.min(B, K, n); r++) bye[slots.indexOf(ranked[r - 1]) ^ 1] = true;
    const rest = ranked.slice(K);
    const emptyPairs = [];
    for (let i = 0; i < S; i += 2) if (!slots[i] && !slots[i + 1] && !bye[i] && !bye[i + 1]) emptyPairs.push(i);
    shuffle(emptyPairs);
    let ri = 0;
    for (let r = K + 1; r <= B && ri < rest.length; r++, ri++) { const i = emptyPairs.pop(), q = k.nextDouble() < 0.5 ? 0 : 1; slots[i + q] = rest[ri]; bye[i + 1 - q] = true; }
    const open = [];
    for (let i = 0; i < S; i++) if (!slots[i] && !bye[i]) open.push(i);
    const others = shuffle(rest.slice(ri));
    open.forEach((slot, i) => { slots[slot] = others[i]; });
    // 同势力回避：没有轮空的非种子之间两两交换（爬山），只接受代价下降的交换
    const swappable = open.filter(i => !bye[i ^ 1]);
    let cost = collisionCost(slots);
    for (let it = 0; it < C.SWAPS && cost > 0 && swappable.length > 1; it++) {
      const a = swappable[Math.floor(k.nextDouble() * swappable.length)], b = swappable[Math.floor(k.nextDouble() * swappable.length)];
      if (a === b) continue;
      let t = slots[a]; slots[a] = slots[b]; slots[b] = t;
      const c = collisionCost(slots);
      if (c < cost) cost = c; else { t = slots[a]; slots[a] = slots[b]; slots[b] = t; }
    }
    ranked.forEach((e, i) => { e.rank = i + 1; });
    return { S, K, slots, n, cost };
  }

  // ================================================================ 开赛 ==
  function mkEntry(g, gen, mode) { return { gen, name: gen.name, f: gen.faction, war: duelWar(gen), score: seedScore(g, gen), seed: 0, rank: 0, mode: mode || 'auto', wins: 0, place: 0, out: 0 }; }
  // playerEntries：[{ gen, mode: 'play' | 'watch' | 'auto' }]（至多 5 人）；null = 我方不参加；
  // undefined = 我方也按电脑的办法自动选派（Node 测试与「只看结果」）
  function start(g, playerEntries) {
    g = g || G();
    const C = D(), s = state(g);
    let host = s.next && s.next.year === g.year ? s.next.host : -1, cityId = host >= 0 ? s.next.city : -1;
    // 主办在这一个月里亡了，或会址易手：改由此刻声望最高者主办
    if (host < 0 || !g.factions[host] || !g.factions[host].alive || !g.cities[cityId] || g.cities[cityId].owner !== host) {
      host = pickHost(g);
      const c = host >= 0 ? hostCity(g, host) : null;
      cityId = c ? c.id : -1;
      s.next = host >= 0 && c ? { year: g.year, host, city: cityId } : null;
    }
    const T = {
      g, year: g.year, edition: (s.count | 0) + 1, host, city: cityId, cityName: g.cities[cityId] ? g.cities[cityId].name : '',
      entrants: [], n: 0, S: 0, K: 0, slots: [], rounds: [], round: 0, third: null, log: [], prize: null,
      predict: null, sponsor: null, injuries: [], upset: null, duels: 0, done: false, cancelled: false, applied: false, news: [], aiKnow: new Map(),
    };
    for (const f of g.factions) {
      if (!f.alive) continue;
      if (f.id === g.player && playerEntries !== undefined) {
        const seen = new Set();
        for (const pe of (playerEntries || []).slice(0, C.MAX_PER_FACTION)) {
          const gen = pe && (pe.gen || pe);
          if (!gen || seen.has(gen.id) || gen.faction !== f.id || !eligible(g, gen).ok) continue;
          seen.add(gen.id);
          T.entrants.push(mkEntry(g, gen, pe.mode || 'auto'));
        }
      } else for (const x of aiPick(g, f.id)) T.entrants.push(mkEntry(g, x, 'auto'));
    }
    if (T.entrants.length < C.MIN_ENTRANTS) { T.cancelled = true; T.done = true; T.n = T.entrants.length; return T; }
    const dr = makeDraw(T.entrants, stream(T, 'draw'));
    T.S = dr.S; T.K = dr.K; T.slots = dr.slots; T.n = dr.n; T.cost = dr.cost;
    T.entrants = dr.slots.filter(Boolean).sort((a, b) => a.rank - b.rank);
    for (const e of T.entrants) e.seed = e.rank;
    // 全部轮次一次建好（以后的对阵先空着）；季军战不算一轮，记在 T.third
    const R = Math.round(Math.log2(T.S));
    for (let r = 0; r < R; r++) {
      const ms = [];
      for (let i = 0; i < (T.S >> (r + 1)); i++) ms.push({ id: 'r' + r + 'm' + i, round: r, slot: i, a: null, b: null, bo: r === R - 1 ? C.FINAL_BEST_OF : 1, games: [], winner: null, loser: null, how: '', kind: null });
      T.rounds.push({ matches: ms, players: ms.length * 2 });
    }
    T.rounds[0].matches.forEach((m, i) => {
      m.a = dr.slots[2 * i]; m.b = dr.slots[2 * i + 1];
      if (!m.a || !m.b) { m.winner = m.a || m.b; m.how = '轮空'; m.kind = 'bye'; promote(T, m); }
    });
    T.rounds.forEach((r, i) => { r.name = roundName(T, i); });
    return T;
  }
  function promote(T, m) {
    const nx = T.rounds[m.round + 1];
    if (!nx) return;
    const t = nx.matches[m.slot >> 1];
    if (m.slot & 1) t.b = m.winner; else t.a = m.winner;
  }
  function roundName(T, r) {
    const N = D().ROUND_NAMES;
    if (r === 'third' || (r && r.third)) return N.third;
    const rd = T.rounds[r];
    if (!rd) return '';
    const players = rd.matches.length * 2;
    if (players === 2) return N[2];
    if (r === 0 && T.S >= 16 && rd.matches.filter(m => m.a && m.b).length < T.S * D().PLAY_IN_FRACTION) return N.playIn;
    if (N[players] && players <= 32) return N[players];
    return N.first;
  }
  // 当前要打的场次（签位顺序）；决赛轮先打季军战
  function pending(T) {
    if (!T || T.done || T.cancelled) return [];
    const out = [];
    if (T.round === T.rounds.length - 1 && T.third && !T.third.winner) out.push(T.third);
    for (const m of T.rounds[T.round].matches) if (!m.winner && m.a && m.b) out.push(m);
    return out;
  }
  // 高位种子在 a 侧（屏幕左边），时间到打平也判他胜
  function sides(m) { return m.a.seed <= m.b.seed ? [m.a, m.b] : [m.b, m.a]; }
  const isMine = (T, e) => e && e.gen.faction === T.g.player && T.g.player >= 0;
  function needsScreen(T, m) {
    if (!m || !m.a || !m.b) return null;
    const mine = [m.a, m.b].filter(e => isMine(T, e));
    if (mine.some(e => e.mode === 'play')) return 'play';
    if (mine.some(e => e.mode === 'watch') || m.watch) return 'watch';
    return null;
  }
  // 玩家亲自操作哪一侧（0 = 高位种子一侧，1 = 另一侧；不操作为 null）
  function playerSide(T, m) {
    const sd = sides(m);
    for (let i = 0; i < 2; i++) if (isMine(T, sd[i]) && sd[i].mode === 'play') return i;
    return null;
  }

  // ================================================================ 一局的结算 ==
  function winChance(a, b) {
    const k = DEC().tourneyWinScale || D().WIN_SCALE;
    return 1 / (1 + Math.exp(-(duelWar(a) - duelWar(b)) / k));
  }
  const useDuelSim = () => (Tourney.simMode ? Tourney.simMode === 'duel' : true) && !!(SG.DuelGame && typeof SG.DuelGame.simulate === 'function');
  // 没有决斗模拟（Node 规则层）时的快速结算：胜率曲线 + 同样形状的结果
  function fastDuel(hi, lo, k) {
    const w = k.nextDouble() < winChance(hi.gen, lo.gen) ? 0 : 1;
    const time = k.nextDouble() < 0.06, r = k.nextDouble(), t = 12 + k.nextDouble() * 22;
    const left = Math.round(15 + k.nextDouble() * 60);
    const last = { who: w, move: r < 0.1 ? 'special' : 'str', step: r >= 0.1 && r < 0.3 ? 8 : 3, crit: k.nextDouble() < 0.18, guarded: false, t };
    return { winner: w, kind: time ? 'time' : 'ko', hpA: w === 0 ? left : (time ? Math.round(left / 3) : 0), hpB: w === 1 ? left : (time ? Math.round(left / 3) : 0), log: [last], stats: {}, time: time ? 60 : t, fast: true };
  }
  function simGame(T, m) {
    const sd = sides(m), k = stream(T, 'duel', m.id, m.games.length);
    const t0 = Date.now();
    let res;
    if (useDuelSim()) res = isolated(k, () => SG.DuelGame.simulate(sd[0].gen, sd[1].gen, { aiKnow: T.aiKnow }));
    else res = fastDuel(sd[0], sd[1], k);
    Tourney.stats.duels++; Tourney.stats.ms += Date.now() - t0;
    return res;
  }
  // 决斗结果里最后一击的性质（负伤概率用）
  function koInfo(res) {
    const loserHp = res.winner === 0 ? res.hpB : res.hpA;
    const ko = res.kind === 'ko' || (res.kind !== 'time' && loserHp <= 0);
    const o = { ko, crit: false, finisher: false, special: false };
    if (!ko) return o;
    if (res.koBy) { o.crit = res.koBy === 'crit' || !!res.koBy.crit; o.finisher = res.koBy === 'finisher' || !!res.koBy.finisher; o.special = res.koBy === 'special' || !!res.koBy.special; return o; }
    const log = res.log || [];
    for (let i = log.length - 1; i >= 0; i--) {
      const e = log[i];
      if (!e || e.who !== res.winner || !(e.dmg > 0 || e.move)) continue;
      o.crit = !!e.crit; o.finisher = (e.fin === true || e.step === 8) && !e.guarded; o.special = e.move === 'special';   // fin：五式的终结技；step 8：八式时代的记录
      break;
    }
    return o;
  }
  function hasMedicine(gen) { try { const it = SG.Gear && SG.Gear.item ? SG.Gear.item(gen, 'treasure') : null; return !!(it && it.type === 'medicine'); } catch (e) { return false; } }
  function injuryChance(info, gen) {
    const I = D().INJURY;
    if (!info || !info.ko) return 0;
    let p = I.base + (info.crit ? I.crit : 0) + (info.finisher || info.special ? I.finisher : 0);
    if (info.medicine || (gen && hasMedicine(gen))) p *= I.medicine;
    return Math.min(I.cap, p);
  }
  function hasHealer(g, f) { const hs = D().INJURY.healers; return g.generals.some(x => !x.dead && x.faction === f && hs.indexOf(x.name) >= 0); }
  // 把一局（模拟的或玩家打的）的结果记入这一场；一场打完则晋级
  function recordGame(T, m, res) {
    if (!m || m.winner || !res) return m;
    const sd = sides(m), wi = res.winner === 0 ? 0 : 1, w = sd[wi], l = sd[1 - wi];
    const info = koInfo(res);
    const game = { w: wi, kind: info.ko ? 'ko' : 'time', by: info.crit ? 'crit' : info.finisher ? 'finisher' : info.special ? 'special' : '', hp: [Math.max(0, Math.round(res.hpA || 0)), Math.max(0, Math.round(res.hpB || 0))], time: Math.round(res.time || 0), played: !!res.played };
    m.games.push(game);
    T.duels++;
    // 负伤（§6.3）：被击倒者；判定落败不受伤；一届只伤一次
    if (info.ko && !T.injuries.some(x => x.gen === l.gen)) {
      const p = injuryChance(info, l.gen);
      if (stream(T, 'injury', m.id, m.games.length).nextDouble() < p) {
        const I = D().INJURY;
        T.injuries.push({ gen: l.gen, months: hasHealer(T.g, l.gen.faction) ? I.healerMonths : I.months, war: I.war, by: w.gen.name, match: m.id });
        game.injury = true;
      }
    }
    const need = Math.ceil(m.bo / 2);
    const won = [0, 0];
    for (const x of m.games) won[x.w]++;
    if (won[0] < need && won[1] < need) return m;
    const mw = won[0] >= need ? sd[0] : sd[1], ml = mw === sd[0] ? sd[1] : sd[0];
    m.winner = mw; m.loser = ml; m.kind = game.kind;
    const HOW = { crit: '暴击击倒', finisher: '连招终结', special: '必杀击倒', '': '击倒' };
    m.how = m.bo > 1 ? Math.max(won[0], won[1]) + ':' + Math.min(won[0], won[1]) : (game.kind === 'ko' ? HOW[game.by] : '判定');
    mw.wins++;
    ml.out = m.third ? 4 : T.rounds[m.round].matches.length * 2;
    const gap = duelWar(ml.gen) - duelWar(mw.gen);
    if (gap > 0 && (!T.upset || gap > T.upset.gap)) T.upset = { w: mw.name, l: ml.name, gap };
    if (mw.seed <= 4 || ml.seed <= 4 || isMine(T, mw) || isMine(T, ml) || gap >= 8) { T.log.push(`${mw.name} 胜 ${ml.name}（${m.how}）`); if (T.log.length > 4) T.log.shift(); }
    if (!m.third) promote(T, m);
    return m;
  }
  function simMatch(T, m) {
    let guard = 0;
    while (!m.winner && guard++ < 5) recordGame(T, m, simGame(T, m));
    return m;
  }
  // 这一轮打完 → 下一轮（四强打完后排出季军战）；决赛与季军战都打完 → T.done
  function advance(T) {
    if (!T || T.done || T.cancelled) return false;
    const R = T.rounds.length, r = T.round;
    if (T.rounds[r].matches.some(m => !m.winner)) return false;
    if (r === R - 1) { if (T.third && !T.third.winner) return false; T.done = true; return true; }
    T.round = r + 1;
    if (T.round === R - 1 && !T.third) {
      const ls = T.rounds[R - 2].matches.map(m => m.loser).filter(Boolean);
      if (ls.length === 2) T.third = { id: 'third', round: R - 1, third: true, slot: 0, a: ls[0], b: ls[1], bo: 1, games: [], winner: null, loser: null, how: '', kind: null };
    }
    return true;
  }
  // 把剩下的全部场次自动打完（同步）
  function playOut(T) {
    let guard = 0;
    while (!T.done && guard++ < 40) { for (const m of pending(T)) simMatch(T, m); if (!advance(T)) break; }
    return T;
  }

  // ================================================================ 名次与奖励 ==
  function podium(T) {
    if (!T || !T.rounds || !T.rounds.length) return [];
    const fin = T.rounds[T.rounds.length - 1].matches[0];
    if (!fin || !fin.winner) return [];
    return [fin.winner, fin.loser, T.third ? T.third.winner : null].filter(Boolean);
  }
  const itemsOn = () => !!(SG.Items && SG.Items.enabled !== false && typeof SG.Items.tourneyPrize === 'function');
  function knownIds(gen) { try { return SG.Specials && SG.Specials.known ? SG.Specials.known(gen).map(s => s.id) : []; } catch (e) { return []; } }
  function skillPrize(gen, P, k) {
    if (!P.skillP || gen.bonusSpecial || !SG.Specials || typeof SG.Specials.pool !== 'function') { k.nextDouble(); return null; }
    if (k.nextDouble() >= P.skillP) return null;
    let r = k.nextDouble(), tier = P.skillTier[P.skillTier.length - 1][0];
    for (const [t, w] of P.skillTier) { r -= w; if (r < 0) { tier = t; break; } }
    let pool;
    try { pool = SG.Specials.pool(); } catch (e) { return null; }
    const have = knownIds(gen).concat(gen.specials || []);
    const cand = pool.filter(sp => sp.tier === tier && sp.kind !== 'assassinate' && have.indexOf(sp.id) < 0).sort((a, b) => (a.id < b.id ? -1 : 1));
    if (!cand.length) return null;
    const sp = cand[Math.floor(k.nextDouble() * cand.length)];
    return { kind: 'skill', id: sp.id, name: sp.name, tier: sp.tier };
  }
  function rewards(T) {
    if (!T || T.cancelled) return [];
    if (T._rewards) return T._rewards;
    const top = podium(T);
    if (!top.length) return [];
    const g = T.g, s = state(g), out = [];
    let epicGiven = false;
    top.forEach((e, i) => {
      const P = D().PRIZES[i], k = stream(T, 'prize', P.place), gen = e.gen;
      const rw = { place: P.place, gen, name: gen.name, f: e.f, gold: P.gold, prestige: P.prestige, fame: P.fame, exp: P.exp, loyalty: P.loyalty, prize: null };
      let prize = skillPrize(gen, P, k);
      if (!prize && itemsOn()) {
        try {
          const r = isolated(stream(T, 'prizeAux', P.place), () => SG.Items.tourneyPrize(gen, P.place, k, { count: s.count | 0, epicGiven }));
          if (r && r.offers) { if (r.offers.length) prize = { kind: 'offers', ids: r.offers.slice(), pick: null }; }
          else if (r && r.id) { prize = { kind: 'item', id: r.id, foreign: !!r.foreign, fallback: !!r.fallback }; rw.gold += r.gold | 0; }
          else if (r && r.gold) rw.gold += r.gold | 0;
        } catch (err) { /* 没有奖品也照常发金 */ }
      }
      rw.prize = prize;
      out.push(rw);
    });
    T._rewards = out;
    const p1 = out[0] && out[0].prize;
    if (p1 && p1.kind === 'item' && SG.Items && SG.Items.data) { /* 名称由界面按编号查 */ }
    T.prize = p1 ? { id: p1.id, kind: p1.kind, name: p1.name || '' } : null;
    return out;
  }
  // 亚军、季军在三件里挑一件（玩家在领奖台上选；电脑与没选的取评分最高者）
  function claim(T, place, itemId) {
    const rw = rewards(T).find(r => r.place === place);
    if (!rw || !rw.prize || rw.prize.kind !== 'offers' || rw.prize.ids.indexOf(itemId) < 0) return false;
    rw.prize.pick = itemId;
    return true;
  }
  function bestOffer(gen, ids) {
    let best = ids[0], bs = -Infinity;
    for (const id of ids) { let v = 0; try { v = SG.Items.score(gen, id); } catch (e) { v = 0; } if (v > bs) { bs = v; best = id; } }
    return best;
  }
  // 竞猜（§7.6）：十六强起可押一人夺魁
  function predict(T, name) {
    if (!T || T.done || T.cancelled) return false;
    const players = T.rounds[T.round].matches.length * 2;
    if (players > D().PREDICT.opensAt || !T.entrants.some(e => e.name === name && !e.out)) return false;
    T.predict = name;
    return true;
  }
  // 赞助（§7.6）：花金换声望；当场扣金
  function sponsor(T, tier) {
    const g = T.g, sp = D().SPONSOR.find(x => x.id === tier);
    if (!sp || T.sponsor || g.player < 0) return false;
    const cap = capitalOf(g, g.player);
    if (!cap || cap.gold < sp.gold) return false;
    cap.gold -= sp.gold;
    T.sponsor = sp.id;
    if (engageOn()) {
      try { SG.Engage.addPrestige(g.player, sp.prestige, 'tourney'); } catch (e) { /* 声望未开 */ }
      if (sp.relation && T.host >= 0 && T.host !== g.player && SG.Engage.addRel) { try { SG.Engage.addRel(g.player, T.host, sp.relation); } catch (e) { /* 忽略 */ } }
    }
    return true;
  }

  function addLoyalty(g, gen, v) { if (!g.isRuler(gen)) gen.loyalty = Math.min(100, (gen.loyalty | 0) + v); }
  function gainExp(gen, v) { try { if (SG.Progress && SG.Progress.gain) SG.Progress.gain(gen, v, 'tourney'); } catch (e) { /* 成长未开 */ } }
  function goldTo(g, gen, v) {
    let c = g.cities[gen.city];
    if (!c || c.owner !== gen.faction) c = capitalOf(g, gen.faction);
    if (c) c.gold += v;
    return c;
  }
  // 写回：奖品、金、声望（经 ENGAGEMENT 的事件）、名声、经验、忠诚、负伤、称号、战绩、英雄榜、史册
  function apply(T) {
    if (!T || T.applied) return T;
    T.applied = true;
    const g = T.g, s = state(g), C = D();
    if (!s.hosts) s.hosts = [];
    if (!s.history) s.history = [];
    if (!s.wins) s.wins = {};
    if (!s.stats) s.stats = {};
    s.held = T.year;
    if (T.cancelled) {
      s.next = null;
      T.news.push('应者寥寥，本届武林大会停办。');
      g.addLog('应者寥寥，武林大会停办。');
      return T;
    }
    if (!T.done) playOut(T);
    const top = podium(T), rws = rewards(T);
    isolated(stream(T, 'apply'), () => {
      // 每位参赛者：经验、忠诚、战绩
      for (const e of T.entrants) {
        const gen = e.gen;
        if (gen.dead) continue;
        gainExp(gen, C.ENTRY.exp + C.ENTRY.expPerWin * e.wins);
        addLoyalty(g, gen, C.ENTRY.loyalty);
        const idx = top.indexOf(e), best = idx >= 0 ? idx + 1 : (e.out || T.S);
        const st = s.stats[gen.name] || (s.stats[gen.name] = { e: 0, w: 0, best: 999, wins: 0 });
        st.e++; st.w += e.wins; st.best = Math.min(st.best, best);
        e.place = idx >= 0 ? idx + 1 : 0;
      }
      // 前三名
      for (const rw of rws) {
        const gen = rw.gen;
        goldTo(g, gen, rw.gold);
        gainExp(gen, rw.exp);
        addLoyalty(g, gen, rw.loyalty);
        if (rw.fame && g.factions[rw.f]) g.factions[rw.f].fame = Math.min(100, (g.factions[rw.f].fame | 0) + rw.fame);
        const p = rw.prize;
        if (p && p.kind === 'skill') { gen.bonusSpecial = p.id; rw.given = p.name; }
        else if (p && itemsOn()) {
          const id = p.kind === 'offers' ? (p.pick || bestOffer(gen, p.ids)) : p.id;
          if (p.kind === 'offers') p.pick = id;
          try {
            const uid = SG.Items.award(gen, id, { why: 'tourney' });
            rw.uid = uid; rw.given = id;
            // 玩家的武将：这一格空着、或奖品更好时直接换上（奖品是他挣来的）
            if (uid != null && gen.faction === g.player && SG.Gear && SG.Gear.equip && gen.gear) {
              const it = SG.Items.get ? SG.Items.get(id) : null, cur = it ? gen.gear[it.slot] : undefined;
              let better = cur == null;
              if (!better && it && SG.Items.score && SG.Items.inst) { try { better = SG.Items.score(gen, id) > SG.Items.score(gen, SG.Items.inst(cur).id); } catch (e2) { better = false; } }
              if (better) { try { SG.Gear.equip(gen, uid, { free: true }); rw.equipped = true; } catch (e2) { /* 留在武库 */ } }
            }
          } catch (err) { /* 奖品发不出：只有金 */ }
        }
      }
      // 冠军：称号、卫冕、三冠宝物
      const champ = top[0];
      s.wins[champ.name] = (s.wins[champ.name] | 0) + 1;
      s.reigning = champ.name;
      if (s.stats[champ.name]) s.stats[champ.name].wins = s.wins[champ.name];
      if (itemsOn() && SG.Items.titleRelic) { try { const uid = SG.Items.titleRelic(champ.gen); if (uid != null) { T.relic = C.RELICS.title3; T.news.push(`${champ.name}三度夺魁，获赐金刚杵。`); } } catch (e) { /* 没有宝物 */ } }
      // 负伤
      for (const inj of T.injuries) {
        const gen = inj.gen;
        if (gen.dead) continue;
        const until = g.monthIndex + inj.months;
        if (!gen.injury || gen.injury.until < until) gen.injury = { until, war: inj.war, away: false };
      }
      // 竞猜
      if (T.predict && g.player >= 0) {
        if (T.predict === champ.name) {
          const cap = capitalOf(g, g.player);
          if (cap) cap.gold += C.PREDICT.gold;
          if (engageOn()) { try { SG.Engage.addPrestige(g.player, C.PREDICT.prestige, 'tourney'); } catch (e) { /* 忽略 */ } }
          s.predictHits = (s.predictHits | 0) + 1;
          T.predictHit = true;
        } else T.predictHit = false;
      }
      // 声望、主办之利、决赛双方的羁绊：ENGAGEMENT 听这个事件
      if (SG.Events && SG.Events.emit) {
        try { SG.Events.emit('tourney.result', { placings: top.map((e, i) => ({ f: e.f, place: i + 1, gen: e.gen.id })), host: T.host, year: T.year, city: T.city }); } catch (e) { /* 监听者出错不影响结算 */ }
      }
    });
    // 英雄榜与史册
    const fin = T.rounds[T.rounds.length - 1].matches[0];
    const r1 = rws[0];
    s.count = (s.count | 0) + 1;
    s.hosts.push(T.host); while (s.hosts.length > C.HOST.noRepeatYears) s.hosts.shift();
    s.history.push({ y: T.year, host: T.host, city: T.cityName, cid: T.city, n: T.n, S: T.S, p: top.map(e => e.name), f: top.map(e => e.f), fin: fin.how, prize: r1 && r1.given ? r1.given : null, upset: T.upset });
    while (s.history.length > 40) s.history.shift();
    s.next = null;
    Tourney.stats.held++;
    const rest = top.slice(1).map(e => e.name);
    const line = `第${T.edition}届武林大会于${T.cityName}落幕，${top[0].name}夺魁${rest.length ? '，' + rest.join('、') + (rest.length > 1 ? '分列二三' : '居次') : ''}。`;
    g.addLog(line);
    T.news.unshift(line);
    if (g.player >= 0) for (const inj of T.injuries) if (inj.gen.faction === g.player) T.news.push(`${inj.gen.name}在擂台上负伤，须休养 ${inj.months} 个月。`);
    return T;
  }
  // 电脑自办一届（Node、玩家只看结果或不参加）：opts.player = 'auto'（缺省：我方照电脑的办法选派）| null（我方不参加）| [参赛名单]
  function autoAll(g, opts) {
    g = g || G();
    opts = opts || {};
    const T = start(g, opts.player === undefined || opts.player === 'auto' ? undefined : opts.player);
    if (!T.cancelled) playOut(T);
    return apply(T);
  }

  // ================================================================ 胜算估计（报名界面的星级）==
  let fieldCache = null;
  function aiField(g) {
    const key = g.seed + ':' + g.monthIndex + ':' + g.player;
    if (fieldCache && fieldCache.key === key) return fieldCache.list;
    const list = [];
    for (const f of g.factions) if (f.alive && f.id !== g.player) for (const x of aiPick(g, f.id)) list.push(x);
    fieldCache = { key, list };
    return list;
  }
  function estimate(g, gen, draft) {
    if (!gen) return { seed: 0, pQF: 0, pTitle: 0, stars: 1 };
    const mine = (draft || []).map(d => d.gen || d).filter(x => x && x !== gen);
    const field = aiField(g).concat(mine, [gen]).map(x => ({ gen: x, w: duelWar(x), s: seedScore(g, x) })).sort((a, b) => b.s - a.s || a.gen.id - b.gen.id);
    const n = field.length;
    let S = 8; while (S < n) S *= 2;
    const order = seedOrder(S), me = field.findIndex(e => e.gen === gen);
    const base = order.map(r => (r <= n ? r - 1 : -1));
    const scale = DEC().tourneyWinScale || D().WIN_SCALE;
    const k = rngAt(g, g.year, 'estimate', [gen.id, n]);
    const RUNS = 160;
    let qf = 0, title = 0;
    for (let run = 0; run < RUNS; run++) {
      let line = base, alive = true;
      while (line.length > 1 && alive) {
        const next = new Array(line.length >> 1);
        for (let i = 0; i < line.length; i += 2) {
          const a = line[i], b = line[i + 1];
          let w;
          if (a < 0 || b < 0) w = a < 0 ? b : a;
          else w = k.nextDouble() < 1 / (1 + Math.exp(-(field[a].w - field[b].w) / scale)) ? a : b;
          if ((a === me || b === me) && w !== me) alive = false;
          next[i >> 1] = w;
        }
        line = next;
        if (alive && line.length === 8) qf++;
      }
      if (alive) title++;
    }
    const pQF = qf / RUNS, pTitle = title / RUNS;
    const stars = pTitle >= 0.2 ? 5 : pTitle >= 0.07 ? 4 : pQF >= 0.35 ? 3 : pQF >= 0.12 ? 2 : 1;
    return { seed: me + 1, pQF, pTitle, stars };
  }

  // ================================================================ 管线与规则提供者 ==
  // 月末管线第 8 步（此时已是新的一月）：十二月初发英雄帖；正月若没有玩家可问（Node、全电脑、玩家已亡）就地办完
  function onPhase(ctx) {
    const g = (ctx && ctx.g) || G();
    if (!g) return;
    if (g.month === D().ANNOUNCE_MONTH) {
      const a = announce(g);
      if (a && ctx && ctx.news) ctx.news.push(a.news);
      return;
    }
    if (!due(g)) return;
    let wait = false;
    try { wait = typeof Tourney.interactive === 'function' && !!Tourney.interactive(g); } catch (e) { wait = false; }
    if (wait) return;                       // 流程（tourney-flow.js）在月初请玩家入场
    const T = autoAll(g);
    if (ctx && ctx.news) for (const line of T.news) ctx.news.push(line);
  }
  let hooksInstalled = false;
  function installHooks() {
    if (hooksInstalled) return true;
    const A = SG.StrategyAI;
    if (!A || typeof A.on !== 'function') return false;
    hooksInstalled = true;
    A.on('tourney', ctx => onPhase(ctx), { owner: 'tourney', when: isOn, order: 50 });
    return true;
  }
  const PROVIDERS = {
    // 大会休兵（Q12）：正月里会址不受攻击
    cityProtected(c, f) {
      if (!DEC().tourneyHostTruce || !c) return false;
      const g = G();
      return !!g && c.owner !== f && Tourney.truceCity(g) === c.id;
    },
  };
  let providersOff = null;
  function installProviders() {
    if (providersOff || !SG.Mods || typeof SG.Mods.provide !== 'function') return;
    providersOff = SG.Mods.provide(PROVIDERS, { owner: 'tourney', when: isOn });
  }
  installProviders();
  installHooks();   // strategy-ai.js 在本文件之后载入：这里通常装不上，init / migrate / load（新局与读档）时再装

  Object.assign(Tourney, {
    firstYear, due, announce, pickHost, hostCity, truceCity, eligible, seedScore, aiPick, defaultPick,
    start, makeDraw, seedOrder, meetRound, collisionCost, roundName, pending, sides, needsScreen, playerSide,
    simGame, simMatch, recordGame, advance, playOut, podium, rewards, claim, predict, sponsor, apply, autoAll,
    estimate, winChance, injuryChance, koInfo, injuryWar, injured, hash32, rng, installHooks, installProviders, providers: PROVIDERS,
    simMatchAsync(T, m) { return Promise.resolve(simMatch(T, m)); },
    championships(name) { const g = G(); return g && g.tourney && g.tourney.wins ? g.tourney.wins[name] | 0 : 0; },
    history(g) { g = g || G(); return g && g.tourney && g.tourney.history ? g.tourney.history : []; },
    resetStats() { Tourney.stats.held = 0; Tourney.stats.duels = 0; Tourney.stats.ms = 0; },
  });
  SG.Tourney = Tourney;
})();
