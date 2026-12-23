#!/usr/bin/env node
/* 武林大会的规则测试（design-v4/TOURNAMENT.md §14.1）。node tests/tourney.js [--quick]；退出码 = 失败数。
   --quick：抽签 150 局、负伤每种 10 000 次、平衡 8 个种子 × 5 年（约半分钟）；不带参数：抽签 400 局、平衡 24 × 12。
   大部分用规则层的快速结算（胜率曲线）；第 4、13 节另载入 js/duel-game.js 跑真实的决斗模拟。 */
'use strict';
const path = require('path');
const { load } = require(path.join(__dirname, 'v4-load.js'));
const QUICK = process.argv.indexOf('--quick') >= 0;
const t00 = Date.now();
const SG = load({ v4: true, extra: ['duel-game.js'] });
const { GameState, StrategyAI, Tourney: TY, TourneyData: TD } = SG;

let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log('  FAIL ' + m); } };
const eq = (a, b, m) => ok(a === b, m + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')');
const near = (v, want, tol, m) => ok(Math.abs(v - want) <= tol, m + ' (got ' + (+v).toFixed(4) + ', want ' + want + ' ± ' + tol + ')');
const info = m => console.log('  ' + m);
const section = (name, fn) => { const t0 = Date.now(); console.log('== ' + name); try { fn(); } catch (e) { fails++; console.log('  FAIL threw: ' + (e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : e)); } console.log('   (' + (Date.now() - t0) + ' ms)'); };
const median = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const avg = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);

const WORLD_KEY = SG.Scenarios.world.Factions[0].split('|')[0];
function game(sc, seed, key) {
  SG.ScenarioData = SG.Scenarios[sc];
  SG.Random.seed(seed);
  const g = SG.G = GameState.newGame(key || (sc === 'classic' ? 'liubei' : WORLD_KEY), sc);
  return g;
}
function january(g, year) { g.year = year || TY.firstYear(g); g.month = 1; TY.state(g).held = g.year - 1; return g; }
const by = (g, n) => g.generals.find(x => x.name === n);
const month = g => { SG.G = g; StrategyAI.runAI([]); return StrategyAI.endMonth(); };
const sig = T => JSON.stringify({ slots: T.slots.map(e => (e ? e.gen.id : -1)), res: T.rounds.map(r => r.matches.map(m => (m.winner ? m.winner.gen.id : -1) + ':' + m.how)), third: T.third ? T.third.winner.gen.id : -1,
  inj: T.injuries.map(i => i.gen.id + ':' + i.months), prize: TY.rewards(T).map(r => r.gold + ':' + JSON.stringify(r.prize)) });
TY.simMode = 'fast';

// ------------------------------------------------------------------------------------------------- 1 --
section('1 draw: seeds, byes, determinism (port of tourney-proto.js bracket)', () => {
  eq(TY.seedOrder(8).join(), '1,8,4,5,2,7,3,6', 'seedOrder(8)');
  eq(TY.seedOrder(16).join(), '1,16,8,9,4,13,5,12,2,15,7,10,3,14,6,11', 'seedOrder(16)');
  const N = QUICK ? 150 : 400;
  let bad = { det: 0, size: 0, byebye: 0, byeTop: 0, s12: 0, quarters: 0, placed: 0, band: 0 };
  for (let t = 0; t < N; t++) {
    const k = SG.SeededRandom(t), n = 5 + Math.floor(k.nextDouble() * 124), es = [];
    for (let i = 0; i < n; i++) es.push({ gen: { id: i, name: 'g' + i }, f: Math.floor(k.nextDouble() * Math.max(2, n / 4)), score: Math.floor(k.nextDouble() * 60) + 40 });
    const d1 = TY.makeDraw(es, SG.SeededRandom(99 + t)), d2 = TY.makeDraw(es.map(e => Object.assign({}, e)), SG.SeededRandom(99 + t));
    if (d1.slots.map(e => (e ? e.gen.id : -1)).join() !== d2.slots.map(e => (e ? e.gen.id : -1)).join()) bad.det++;
    let S = 8; while (S < n) S *= 2;
    if (d1.S !== Math.min(S, TD.MAX_DRAW)) bad.size++;
    for (let i = 0; i < d1.S; i += 2) { const a = d1.slots[i], b = d1.slots[i + 1]; if (!a && !b) bad.byebye++; if ((!a || !b) && (a || b) && (a || b).rank > d1.S - d1.n) bad.byeTop++; }
    const pos = r => d1.slots.findIndex(e => e && e.rank === r);
    if (TY.meetRound(pos(1), pos(2)) !== Math.log2(d1.S)) bad.s12++;
    const nq = Math.min(4, d1.K, d1.n), q = new Set();
    for (let r = 1; r <= nq; r++) q.add(Math.floor(pos(r) / (d1.S / 4)));
    if (q.size !== nq) bad.quarters++;
    if (d1.slots.filter(Boolean).length !== d1.n) bad.placed++;
    // 档位：名次 r（≤ K）只能在完美种子表里同一档（3–4、5–8、9–16、17–32）的签位上
    const order = TY.seedOrder(d1.S), band = r => (r <= 2 ? r : Math.ceil(Math.log2(r)) + 10);
    for (let r = 1; r <= Math.min(d1.K, d1.n); r++) if (band(order[pos(r)]) !== band(r)) bad.band++;
  }
  for (const k of Object.keys(bad)) eq(bad[k], 0, N + ' random fields: ' + k);
});

// ------------------------------------------------------------------------------------------------- 2 --
section('2 separation: five factions of five', () => {
  const N = 200;
  let r1 = 0, cost = 0, rnd = 0;
  for (let t = 0; t < N; t++) {
    const k = SG.SeededRandom(700 + t), es = [];
    for (let i = 0; i < 25; i++) es.push({ gen: { id: i, name: 'g' + i }, f: i % 5, score: 60 + Math.floor(k.nextDouble() * 45) });
    const d = TY.makeDraw(es, SG.SeededRandom(1700 + t));
    for (let i = 0; i < d.S; i += 2) if (d.slots[i] && d.slots[i + 1] && d.slots[i].f === d.slots[i + 1].f) r1++;
    cost += d.cost;
    const sh = d.slots.slice(); for (let i = sh.length - 1; i > 0; i--) { const j = Math.floor(k.nextDouble() * (i + 1)); const x = sh[i]; sh[i] = sh[j]; sh[j] = x; }
    rnd += TY.collisionCost(sh);
  }
  ok(r1 / N <= 0.01, 'same-faction first-round pairs in ≤ 1 % of draws (' + r1 + ' / ' + N + ')');
  ok(cost <= rnd, 'collision cost not worse than a random draw (' + (cost / N).toFixed(1) + ' vs ' + (rnd / N).toFixed(1) + ')');
});

// ------------------------------------------------------------------------------------------------- 3 --
section('3 eligibility and AI entry', () => {
  for (const sc of ['classic', 'world']) {
    const g = january(game(sc, 3));
    SG.Random.seed(11); const before = SG.Random.value(); SG.Random.seed(11);
    let total = 0, facs = 0, bad = 0, rulers = 0;
    for (const f of g.factions) {
      if (!f.alive) continue;
      const p = TY.aiPick(g, f.id);
      if (p.length) facs++;
      total += p.length;
      if (p.length > TD.MAX_PER_FACTION) bad++;
      for (const x of p) { if (x.war < TD.MIN_WAR || x.dead || x.faction !== f.id) bad++; if (g.isRuler(x) && x.war < TD.AI_RULER_WAR && TD.RULER_FIGHTERS.indexOf(x.name) < 0) rulers++; }
      const strong = g.generalsOf(f.id).filter(x => TY.eligible(g, x, true).ok && x.war >= TD.AI_WAR[sc]);
      if (!strong.length) { const all = g.generalsOf(f.id).filter(x => TY.eligible(g, x, true).ok).sort((a, b) => b.war - a.war); if (p.length > 1 || (p.length === 1 && p[0].war < TD.COURTESY_WAR) || (p.length === 0 && all.length && all[0].war >= TD.COURTESY_WAR && TY.seedScore(g, all[0]) >= TY.seedScore(g, all[all.length - 1]) && all.every(x => TY.seedScore(g, x) <= TY.seedScore(g, all[0])))) bad++; }
      else if (p.length !== Math.min(TD.MAX_PER_FACTION, strong.length)) bad++;
    }
    eq(SG.Random.value(), before, sc + ': picking entrants draws nothing from SG.Random');
    eq(bad, 0, sc + ': ≤ 5 per faction, all eligible, threshold / courtesy rule'); eq(rulers, 0, sc + ': no AI ruler under ' + TD.AI_RULER_WAR);
    info(sc + ' field at ' + g.year + ': ' + total + ' entrants from ' + facs + ' / ' + g.factions.filter(f => f.alive).length + ' factions');
    if (sc === 'classic') ok(total >= 35 && total <= 60 && facs >= 15, 'classic field 35–60 from ≥ 15 factions (' + total + ', ' + facs + ')');
    else ok(total >= 55 && total <= 120 && facs >= 35, 'world field 55–120 (the bracket holds 128) from ≥ 35 factions (' + total + ', ' + facs + ')');
  }
  const g = january(game('classic', 3));
  const x = by(g, '关羽');
  ok(TY.eligible(g, x).ok, '关羽 eligible');
  x.injury = { until: g.monthIndex + 2, war: 5, away: false };
  eq(TY.eligible(g, x).why, '负伤休养', 'injured: not eligible'); delete x.injury;
  x.away = { until: g.monthIndex + 3, kind: 'caravan' };
  ok(!TY.eligible(g, x).ok, 'away: not eligible'); delete x.away;
  const weak = g.generals.find(y => !y.dead && y.faction >= 0 && y.war < TD.MIN_WAR);
  ok(weak && /武力不足/.test(TY.eligible(g, weak).why), 'war under ' + TD.MIN_WAR + ': not eligible');
  const lb = by(g, '刘备');
  ok(TY.eligible(g, lb).ok && !TY.eligible(g, lb, true).ok, 'a ruler under 85 may be sent by the player, never by the AI');
  const free = g.generals.find(y => !y.dead && y.faction < 0);
  if (free) eq(TY.eligible(g, free).why, '在野', 'unaffiliated: not eligible');
  // 玩家名单：至多五人、重复与别家的人不收
  const T = TY.start(g, [x, x, by(g, '张飞'), by(g, '吕布'), lb].map(gen => ({ gen, mode: 'play' })));
  eq(T.entrants.filter(e => e.f === g.player).map(e => e.name).sort().join(), ['关羽', '张飞', '刘备'].sort().join(), 'player entries: duplicates and other factions\' officers dropped');
});

// ------------------------------------------------------------------------------------------------- 4 --
section('4 RNG contract and determinism (fast and real duel simulation)', () => {
  for (const mode of ['fast', 'duel']) {
    TY.simMode = mode;
    const run = () => { const g = january(game('classic', 5)); SG.Random.seed(321); const T = TY.autoAll(g); return { T, g, next: SG.Random.value() }; };
    SG.Random.seed(321); const want = SG.Random.value();
    const t0 = Date.now(), a = run(), ms = Date.now() - t0, b = run();
    eq(a.next, want, mode + ': the main SG.Random stream is untouched by a whole tournament');
    eq(sig(a.T), sig(b.T), mode + ': same seed and year → identical bracket, results, injuries, prizes');
    eq(JSON.stringify(a.g.tourney), JSON.stringify(b.g.tourney), mode + ': identical G.tourney');
    const g2 = january(game('classic', 6)); const c = TY.autoAll(g2);
    ok(sig(c) !== sig(a.T), mode + ': another seed gives another tournament');
    if (mode === 'duel') {
      info('real duel simulation: ' + a.T.duels + ' duels in ' + ms + ' ms (' + (ms / a.T.duels).toFixed(1) + ' ms per duel, first run incl. JIT warm-up)');
      const g = january(game('classic', 5)), T = TY.start(g), m = TY.pending(T)[0];
      T.aiKnow = new Map(); const r1 = TY.simGame(T, m); T.aiKnow = new Map(); const r2 = TY.simGame(T, m);   // 电脑的见识（aiKnow）在一届之内累积：两次都从白纸开始
      eq(JSON.stringify(r1.log), JSON.stringify(r2.log), 'a match simulated twice → identical log (' + r1.log.length + ' events)');
    }
  }
  TY.simMode = 'fast';
});

// ------------------------------------------------------------------------------------------------- 5 --
section('5 formats: best-of-three final, third place, round names, too few entrants', () => {
  const g = january(game('classic', 7)), T = TY.autoAll(g);
  const R = T.rounds.length, fin = T.rounds[R - 1].matches[0];
  ok(fin.games.length >= 2 && fin.games.length <= 3 && /^2:[01]$/.test(fin.how), 'final is best of three (' + fin.games.length + ' games, ' + fin.how + ')');
  ok(T.third && T.third.winner && T.third.games.length === 1, 'third-place match played, best of one');
  const semiLosers = T.rounds[R - 2].matches.map(m => m.loser.name).sort().join();
  eq([T.third.a.name, T.third.b.name].sort().join(), semiLosers, 'third-place match = the two semifinal losers');
  eq(T.rounds.map(r => r.name).join(), '首轮,三十二强,十六强,八强,四强,决赛', 'classic 64 draw round names');
  eq(TY.roundName(T, 'third'), '季军战', 'third-place name');
  eq(TY.podium(T).length, 3, 'podium of three');
  ok(T.rounds.every(r => r.matches.every(m => m.kind === 'bye' || m.games.length >= 1)), 'every non-bye match has its games recorded');
  const gw = january(game('world', 7)), Tw = TY.autoAll(gw);
  // 世界剧本的人数随武将表变化（第六版加了外域武将）：按首轮的真实对局数推出该叫「预赛」还是「首轮」
  const w0 = Tw.rounds[0].matches.filter(m => m.a && m.b).length, playIn = Tw.S >= 16 && w0 < Tw.S * SG.TourneyData.PLAY_IN_FRACTION;
  info('world field: S = ' + Tw.S + ', ' + w0 + ' real matches in round 1 → ' + (playIn ? 'play-in' : 'first round'));
  if (playIn) { eq(Tw.rounds[0].name, '预赛', 'world: a first round with fewer than S/8 matches is the play-in'); eq(Tw.rounds[1].name, '首轮', 'world: then the first round'); }
  else eq(Tw.rounds[0].name, '首轮', 'world: a full first round is named the first round');
  // 人数不足四人：停办
  const g3 = january(game('classic', 7));
  for (const x of g3.generals) if (x.faction >= 0 && x.name !== '关羽' && x.name !== '张飞' && x.name !== '吕布') x.war = Math.min(x.war, 50);
  const T3 = TY.autoAll(g3);
  ok(T3.cancelled && g3.tourney.held === g3.year && g3.tourney.count === 0, 'fewer than 4 entrants → cancelled, not counted, not due again');
  ok(/停办/.test(T3.news.join()), 'cancel news line');
  ok(!TY.due(g3), 'not due after the cancelled one');
});

// ------------------------------------------------------------------------------------------------- 6 --
section('6 injuries', () => {
  const I = TD.INJURY;
  near(TY.injuryChance({ ko: true }), 0.06, 1e-9, 'plain KO 6 %'); near(TY.injuryChance({ ko: true, crit: true }), 0.16, 1e-9, 'crit KO 16 %');
  near(TY.injuryChance({ ko: true, finisher: true }), 0.12, 1e-9, 'finisher KO 12 %'); near(TY.injuryChance({ ko: true, crit: true, special: true }), 0.22, 1e-9, 'crit + special 22 % (cap)');
  near(TY.injuryChance({ ko: true, crit: true, medicine: true }), 0.08, 1e-9, 'medicine halves'); eq(TY.injuryChance({ ko: false, crit: true }), 0, 'time-out loss never injures');
  const g = january(game('classic', 9));
  const A = { gen: by(g, '关羽'), name: '关羽', f: 3, seed: 1, wins: 0 }, Bn = { gen: by(g, '张辽'), name: '张辽', f: 0, seed: 2, wins: 0 };
  const N = 10000;
  const mc = (last, kind) => {
    let n = 0;
    const T = { g, year: g.year, injuries: [], rounds: [{ matches: [1, 2] }], log: [], duels: 0 };
    for (let i = 0; i < N; i++) {
      T.injuries.length = 0;
      const m = { id: 'mc' + kind + i, round: 0, slot: 0, a: A, b: Bn, bo: 1, games: [] };
      TY.recordGame(T, m, { winner: 0, kind: kind || 'ko', hpA: 50, hpB: kind === 'time' ? 20 : 0, log: [Object.assign({ who: 0, dmg: 9 }, last)] });
      if (T.injuries.length) n++;
    }
    return n / N;
  };
  near(mc({ move: 'str', step: 3 }, 'ko'), 0.06, 0.01, N + ' plain KOs'); near(mc({ move: 'str', step: 3, crit: true }, 'ko'), 0.16, 0.01, N + ' crit KOs');
  near(mc({ move: 'str', step: 8 }, 'ko'), 0.12, 0.01, N + ' finisher KOs'); near(mc({ move: 'special', step: 0, crit: true }, 'ko'), 0.22, 0.01, N + ' crit special KOs');
  eq(mc({ move: 'str', step: 8, crit: true }, 'time'), 0, 'time-out losses: no injuries');
  // 写回：两个月、武力 −5；华佗在本势力则只一个月；到期由月末管线清除
  const T = { g, year: g.year, edition: 1, host: 0, city: 0, cityName: 'x', entrants: [], rounds: [], injuries: [{ gen: Bn.gen, months: I.months, war: I.war }], news: [], cancelled: true, done: true };
  const x = Bn.gen, w0 = SG.Mods.duelWar(x), e0 = SG.Mods.eff(x, 'war');
  x.injury = { until: g.monthIndex + I.months, war: I.war, away: false };
  eq(SG.Mods.duelWar(x), w0 - 5, 'duelWar −5 while injured'); eq(SG.Mods.eff(x, 'war'), e0 - 5, 'eff(war) −5 while injured'); eq(TY.injuryWar(x), 5, 'Tourney.injuryWar'); ok(TY.injured(x), 'Tourney.injured');
  g.player = -1; month(g); ok(!!x.injury, 'still injured after one month'); month(g); ok(!x.injury && SG.Mods.duelWar(x) === w0, 'healed after two months (the month pipeline clears it)');
  const g2 = january(game('classic', 9)); let healerSeen = 0, months = [];
  for (let s = 0; s < 6; s++) { const gg = january(game('classic', 40 + s)); const hz = by(gg, '华佗'); const TT = TY.autoAll(gg); for (const inj of TT.injuries) { const has = hz && !hz.dead && hz.faction === inj.gen.faction; if (has) healerSeen++; months.push(inj.months); if (inj.months !== (has ? I.healerMonths : I.months)) fails++; if (!inj.gen.injury || inj.gen.injury.until !== gg.monthIndex + inj.months || inj.gen.injury.war !== I.war || inj.gen.injury.away !== false) { fails++; console.log('  FAIL injury record of ' + inj.gen.name); } } }
  checks++; info('injuries over 6 classic tournaments: ' + months.length + ' (' + (months.length / 6).toFixed(1) + ' per tournament; healer cases ' + healerSeen + ')');
  ok(months.length / 6 >= 1 && months.length / 6 <= 8, 'injuries per classic tournament in a sane band');
  void g2; void T;
});

// ------------------------------------------------------------------------------------------------- 7 --
section('7 prizes: items, offers, skill, relic', () => {
  const N = QUICK ? 60 : 200;
  let skill1 = 0, item1 = 0, bad = 0, offers = 0, tiers = {}, foreign = 0;
  for (let s = 0; s < N; s++) {
    const g = january(game('classic', 100 + s)); g.player = -1;
    const T = TY.autoAll(g), rw = TY.rewards(T);
    const p1 = rw[0].prize;
    if (p1 && p1.kind === 'skill') { skill1++; tiers[p1.tier] = (tiers[p1.tier] || 0) + 1; const sp = SG.Specials.byId(p1.id); if (!sp || sp.kind === 'assassinate' || [3, 4].indexOf(sp.tier) < 0 || rw[0].gen.bonusSpecial !== p1.id || SG.Specials.known(rw[0].gen).indexOf(sp) < 0) bad++; }
    else if (p1 && p1.kind === 'item') { item1++; if (p1.foreign) foreign++; const it = SG.Items.get(p1.id); if (!it || rw[0].uid == null) bad++; }
    else bad++;
    for (const r of rw.slice(1)) {
      if (!r.prize) { bad++; continue; }
      if (r.prize.kind === 'offers') { offers++; if (r.prize.ids.length !== 3 || new Set(r.prize.ids).size !== 3 || r.prize.ids.indexOf(r.prize.pick) < 0 || r.prize.ids.some(id => !SG.Items.get(id) || SG.Items.get(id).rarity !== (r.place === 2 ? 'uncommon' : 'common'))) bad++; }
      else if (r.prize.kind === 'skill') { if (r.place !== 2 || SG.Specials.byId(r.prize.id).tier !== 2) bad++; }
    }
    if (rw[0].gold < 400 || rw[1].gold !== 200 || rw[2].gold !== 100) bad++;
  }
  eq(bad, 0, N + ' tournaments: every prize valid (item exists and was awarded; offers three distinct of the right rarity; skill tier and kind)');
  near(skill1 / N, TD.PRIZES[0].skillP, QUICK ? 0.14 : 0.08, 'champion skill prize share ≈ 25 %');
  info('champion prizes: item ' + item1 + ', skill ' + skill1 + ' ' + JSON.stringify(tiers) + ', foreign ' + foreign + '; offers ' + offers);
  // 奖品绝技只有一个：已有 bonusSpecial 的人不再得
  const g = january(game('classic', 100)); g.player = -1;
  for (const x of g.generals) x.bonusSpecial = 'lp:fenglin';
  const T = TY.autoAll(g);
  ok(TY.rewards(T).every(r => !r.prize || r.prize.kind !== 'skill'), 'a general who already has a bonus skill gets an item instead');
  // 专属奖品每件只发一次；连办 12 届
  const g2 = game('classic', 31); g2.player = -1; const got = [];
  for (let y = 0; y < 12; y++) { january(g2, 191 + y); const TT = TY.autoAll(g2); const r = TY.rewards(TT)[0]; if (r.prize && r.prize.kind === 'item') got.push(r.prize.id); }
  const pool = SG.ItemsData.classic.tournament.champion;
  const dupes = got.filter((id, i) => pool.indexOf(id) >= 0 && got.indexOf(id) !== i);
  eq(dupes.length, 0, 'tournament-only rares awarded at most once each over 12 tournaments (' + got.length + ' items)');
  eq(g2.tourney.count, 12, '12 tournaments counted'); ok(g2.tourney.history.length === 12 && g2.tourney.hosts.length === 2, 'history rows and the last two hosts kept');
  // 三冠：金刚杵（两个剧本），只发一次。让一个人稳赢：他的武力拉满，别人压到电脑的派遣门槛
  for (const sc of ['classic', 'world']) {
    const g3 = january(game(sc, 5)); g3.player = -1;
    const champ = TY.start(g3, undefined).entrants[0].gen;
    const keep = g3.generals.map(x => x.war);
    for (const x of g3.generals) x.war = x === champ ? 140 : Math.min(x.war, TD.AI_WAR[sc]);
    let relics = 0;
    for (let y = 0; y < 4; y++) {
      january(g3, TY.firstYear(g3) + y);
      const T4 = TY.autoAll(g3);
      if (T4.relic) relics++;
      if (y === 1) ok(!T4.relic && TY.championships(champ.name) === 2, sc + ': no relic at two titles');
      if (y === 2) ok(T4.relic === 'vajra' && TY.championships(champ.name) === 3, sc + ': 金刚杵 on the third title (' + champ.name + ')');
    }
    g3.generals.forEach((x, i) => { x.war = keep[i]; });
    eq(relics, 1, sc + ': the relic is awarded once');
  }
  ok(!TD.RELICS.title5, 'no five-title relic');
});

// ------------------------------------------------------------------------------------------------- 8 --
section('8 rewards: gold, prestige, fame, exp, loyalty, host, records', () => {
  const g = january(game('classic', 12)); g.player = -1;
  const T = TY.start(g, undefined); TY.playOut(T);
  const top = TY.podium(T), rw = TY.rewards(T);
  const cityOf = x => (g.cities[x.city] && g.cities[x.city].owner === x.faction ? g.cities[x.city] : null);
  const gold0 = g.cities.map(c => c.gold), pres0 = g.factions.map(f => SG.Engage.prestige(f.id)), fame0 = g.factions.map(f => f.fame);
  const exp0 = new Map(T.entrants.map(e => [e.gen, (e.gen.exp | 0) + (e.gen.dexp | 0)])), loy0 = new Map(T.entrants.map(e => [e.gen, e.gen.loyalty]));
  const capOrder0 = SG.Engage.capitalOf(T.host).order;
  TY.apply(T);
  const goldBy = {}; rw.forEach(r => { const c = cityOf(r.gen); if (c) goldBy[c.id] = (goldBy[c.id] || 0) + r.gold; });
  ok(Object.keys(goldBy).length > 0 && Object.keys(goldBy).every(id => g.cities[id].gold - gold0[id] === goldBy[id]), 'prize gold lands in each winner\'s own city (' + rw.map(r => r.gold).join(' / ') + ')');
  eq(g.cities.reduce((s, c, i) => s + c.gold - gold0[i], 0), rw.reduce((s, r) => s + r.gold, 0), 'no other gold created');
  const dp = g.factions.map((f, i) => SG.Engage.prestige(f.id) - pres0[i]);
  const wantP = g.factions.map(() => 0); top.forEach((e, i) => { wantP[e.f] += TD.PRIZES[i].prestige; }); wantP[T.host] += TD.HOST.prestige;
  eq(dp.join(), wantP.join(), 'prestige through ENGAGEMENT: 50 / 25 / 12 and host +20');
  eq(g.factions[top[0].f].fame - fame0[top[0].f], Math.min(1, 100 - fame0[top[0].f]), 'champion\'s faction fame +1');
  eq(SG.Engage.capitalOf(T.host).order, Math.min(100, capOrder0 + TD.HOST.order), 'host capital order +5');
  let expBad = 0, loyBad = 0;
  for (const e of T.entrants) {
    const pi = top.indexOf(e), wantE = TD.ENTRY.exp + TD.ENTRY.expPerWin * e.wins + (pi >= 0 ? TD.PRIZES[pi].exp : 0);
    const gotE = (e.gen.exp | 0) + (e.gen.dexp | 0) - exp0.get(e.gen);
    if (gotE < wantE) expBad++;
    const wantL = g.isRuler(e.gen) ? loy0.get(e.gen) : Math.min(100, loy0.get(e.gen) + TD.ENTRY.loyalty + (pi >= 0 ? TD.PRIZES[pi].loyalty : 0));
    if (e.gen.loyalty !== wantL) loyBad++;
  }
  eq(expBad, 0, 'exp: 20 + 12 per match won (+ 80 / 50 / 35), through Progress.gain'); eq(loyBad, 0, 'loyalty +2 (+6 / 4 / 3), capped at 100, rulers unchanged');
  const s = g.tourney, h = s.history[0];
  ok(s.held === g.year && s.count === 1 && s.reigning === top[0].name && s.wins[top[0].name] === 1 && s.next === null, 'G.tourney: held, count, reigning, wins');
  ok(h.y === g.year && h.host === T.host && h.p.join() === top.map(e => e.name).join() && h.n === T.n && h.S === T.S && /^2:[01]$/.test(h.fin), 'history row');
  ok(top.every((e, i) => s.stats[e.name].best === i + 1) && s.stats[top[0].name].wins === 1 && T.entrants.every(e => s.stats[e.name].e === 1 && s.stats[e.name].w === e.wins), 'stats: entries, match wins, best place');
  ok(new RegExp('第1届武林大会于' + T.cityName + '落幕，' + top[0].name + '夺魁').test(g.log[g.log.length - 1]) || g.log.some(l => l.indexOf('第1届武林大会于') >= 0), 'log line');
  ok(TY.seedScore(g, top[0].gen) >= SG.Mods.duelWar(top[0].gen) + TD.SEED.reigning, 'the reigning champion\'s seed score +10 (and +1.5 per title)');
  // 竞猜与赞助
  const g2 = january(game('classic', 12));
  const cap = SG.Engage.capitalOf(g2.player); cap.gold = 2000;
  const T2 = TY.start(g2, [{ gen: by(g2, '关羽'), mode: 'auto' }]);
  ok(!TY.predict(T2, T2.entrants[0].name), 'prediction closed before the round of 16');
  const p0 = SG.Engage.prestige(g2.player);
  ok(TY.sponsor(T2, 'mid') && cap.gold === 1700 && SG.Engage.prestige(g2.player) === p0 + 9 && !TY.sponsor(T2, 'small'), 'sponsor: 300 gold → prestige +9, once');
  while (T2.rounds[T2.round].matches.length * 2 > 16) { for (const m of TY.pending(T2)) TY.simMatch(T2, m); TY.advance(T2); }
  const alive = T2.entrants.filter(e => !e.out);
  ok(TY.predict(T2, alive[0].name), 'prediction open at the round of 16');
  TY.playOut(T2);
  const champ = TY.podium(T2)[0].name; T2.predict = champ;
  const gc = cap.gold, hits = g2.tourney.predictHits | 0; TY.apply(T2);
  ok(g2.tourney.predictHits === hits + 1 && cap.gold - gc >= TD.PREDICT.gold, 'a correct prediction pays 60 gold and counts');
});

// ------------------------------------------------------------------------------------------------- 9 --
section('9 save / load / migration', () => {
  const g = january(game('classic', 14)); g.player = -1;
  TY.autoAll(g);
  const inj = g.generals.find(x => x.injury), sk = by(g, '关羽'); sk.bonusSpecial = 'lp:fenglin';
  const t = JSON.stringify(g), back = GameState.fromJSON(t);
  eq(JSON.stringify(back), t, 'round trip byte-identical with G.tourney, injuries and bonusSpecial');
  ok(back.tourney.count === 1 && back.tourney.history.length === 1 && by(back, '关羽').bonusSpecial === 'lp:fenglin' && (!inj || back.generals[inj.id].injury.until === inj.injury.until), 'G.tourney, injury, bonusSpecial restored');
  SG.G = back; ok(SG.Specials.known(by(back, '关羽')).some(s => s.id === 'lp:fenglin'), 'the bonus skill is known after load');
  // v3 存档与没有本模块状态的 v4 存档：当年不补办
  const MODS = ['Items', 'Titles', 'Engage', 'Tourney', 'Combos'].filter(n => SG[n] && typeof SG[n].enabled === 'boolean');
  for (const n of MODS) SG[n].enabled = false;
  const g3 = game('classic', 15); g3.year = 196; g3.month = 1;
  const d = JSON.parse(JSON.stringify(g3));
  for (const n of MODS) SG[n].enabled = true;
  ok(d.tourney === undefined, 'a save written with the module off has no G.tourney');
  const late = GameState.fromJSON(JSON.stringify(d));
  ok(late.tourney && late.tourney.held === 196 && late.tourney.count === 0 && !TY.due(late), 'v4 save without the state: created, no tournament this year');
  d.version = 3; const m3 = GameState.fromJSON(JSON.stringify(d));
  ok(m3.tourney && m3.tourney.held === 196 && m3.systemsAdded.indexOf('tourney') >= 0, 'v3 save migrates (held = this year)');
  late.month = 11; late.player = -1; SG.G = late; const news = month(late);
  ok(late.month === 12 && late.tourney.next && late.tourney.next.year === 197 && news.some(n => /明年正月，天下英雄会于/.test(n)), 'announced in the news of month 12');
  // 正月办大会之前的存档：读出来再办，结果一样
  const g4 = january(game('classic', 16)); g4.player = -1;
  const t4 = JSON.stringify(g4), b4 = GameState.fromJSON(t4);
  SG.G = g4; const Ta = TY.autoAll(g4); SG.G = b4; const Tb = TY.autoAll(b4);
  eq(sig(Ta), sig(Tb), 'a save made in month 1 before the tournament replays the same results');
  eq(JSON.stringify(g4), JSON.stringify(b4), 'and the same game state');
});

// ------------------------------------------------------------------------------------------------ 10 --
section('10 off switch, month pipeline, truce', () => {
  const run = (on, months) => { TY.enabled = on; const g = game('classic', 21); g.player = -1; SG.Random.seed(5); for (let m = 0; m < months; m++) month(g); TY.enabled = true; return g; };
  const off = run(false, 14);
  ok(off.tourney === undefined && !off.generals.some(x => x.injury || x.bonusSpecial), 'off: no G.tourney, no injuries, no bonus skills after 14 months');
  TY.enabled = false; SG.G = off; ok(!TY.due(off) && TY.announce(off) === null && SG.Mods.cityProtected(off.cities[0], 1) === false, 'off: nothing due, no truce'); TY.enabled = true;
  const on = run(true, 14);
  ok(on.tourney && on.tourney.count === 1 && on.tourney.held === 191 && on.tourney.history[0].y === 191, 'on: the pipeline announced and held the first tournament in 191-01');
  ok(on.log.some(l => /191年1月 第1届武林大会于/.test(l)), 'on: log line dated 191年1月');
  // 休兵：正月里会址不受攻击（公告之后、办完之后都是）
  const g = game('classic', 22); g.player = -1; g.month = 11; month(g);
  const nx = g.tourney.next; ok(nx && nx.year === 191 && g.cities[nx.city].owner === nx.host, 'next = { year, host, city } after month 11');
  eq(g.cityByKey('luoyang').id, nx.city, 'the first tournament is at 洛阳');
  const other = g.factions.find(f => f.alive && f.id !== nx.host).id;
  SG.G = g; ok(!SG.Mods.cityProtected(g.cities[nx.city], other), 'no truce in month 12');
  g.month = 1; g.year = 191;
  ok(SG.Mods.cityProtected(g.cities[nx.city], other) && !SG.Mods.cityProtected(g.cities[nx.city], nx.host), 'truce in month 1 before the tournament');
  TY.autoAll(g); ok(SG.Mods.cityProtected(g.cities[nx.city], other), 'truce in month 1 after it');
  g.month = 2; ok(!SG.Mods.cityProtected(g.cities[nx.city], other), 'no truce in month 2');
  ok(SG.Balance.Decisions.tourneyHostTruce === true, 'Decisions.tourneyHostTruce is on (Q12)');
});

// ------------------------------------------------------------------------------------------------ 11 --
section('11 balance (' + (QUICK ? 'quick' : 'full') + ')', () => {
  // 开局阵容各办一届：冠军分布
  const N = QUICK ? 120 : 400, champs = {}, wars = []; let top1 = 0, top4 = 0, lower = 0, duels = 0, injuries = 0;
  for (let s = 0; s < N; s++) {
    const g = january(game('classic', 1000 + s)); g.player = -1;
    const T = TY.start(g, undefined); TY.playOut(T);
    const c = TY.podium(T)[0];
    champs[c.name] = (champs[c.name] || 0) + 1; wars.push(c.war);
    if (c.seed === 1) top1++; if (c.seed <= 4) top4++;
    for (const r of T.rounds) for (const m of r.matches) if (m.kind !== 'bye') { duels++; if (m.winner.war < m.loser.war) lower++; }
    injuries += T.injuries.length;
  }
  const list = Object.entries(champs).sort((a, b) => b[1] - a[1]);
  info('classic opening rosters × ' + N + ': ' + list.slice(0, 6).map(([k, v]) => k + ' ' + (100 * v / N).toFixed(1) + '%').join(', ') + '; distinct ' + list.length);
  info('top seed wins ' + (100 * top1 / N).toFixed(1) + '%, a top-4 seed ' + (100 * top4 / N).toFixed(1) + '%; matches won by the lower duelWar ' + (100 * lower / duels).toFixed(1) + '%; champion duelWar median ' + median(wars) + ', min ' + Math.min.apply(null, wars) + '; injuries per tournament ' + (injuries / N).toFixed(2));
  ok(list[0][1] / N >= 0.15 && list[0][1] / N <= 0.40, 'the most frequent champion wins 15–40 % (' + list[0][0] + ' ' + (100 * list[0][1] / N).toFixed(1) + '%)');
  ok(list.length >= (QUICK ? 8 : 10), 'at least ' + (QUICK ? 8 : 10) + ' different champions'); ok(top4 / N >= 0.5 && top4 / N <= 0.9, 'a top-4 seed wins 50–90 % (fast win curve; the real duel is flatter)');
  ok(lower / duels >= 0.15 && lower / duels <= 0.32, 'upsets 15–32 % of matches'); ok(median(wars) >= 95, 'champion duelWar median ≥ 95');
  ok(injuries / N >= 1.5 && injuries / N <= 6.5, 'injuries per classic tournament 1.5–6.5');
  // 全电脑战役，配对比较办与不办
  const SEEDS = QUICK ? 8 : 24, YEARS = QUICK ? 5 : 12, res = { on: [], off: [] }; let distinct = [], most = [], goldShare = [];
  for (const mode of ['off', 'on']) for (let s = 0; s < SEEDS; s++) {
    TY.enabled = mode === 'on';
    const g = game('classic', 500 + s); g.player = -1;
    let gross = 0;
    for (let m = 0; m < YEARS * 12; m++) { for (const c of g.cities) if (c.owner >= 0) gross += c.industry * SG.Balance.GoldPerIndustry + c.town * SG.Balance.GoldPerTown; month(g); }
    res[mode].push({ alive: g.factions.filter(f => f.alive).length, share: Math.max.apply(null, g.factions.map(f => g.cityCount(f.id))) / g.cities.length });
    if (mode === 'on') { const w = g.tourney.wins; distinct.push(Object.keys(w).length); most.push(Math.max.apply(null, Object.values(w).concat([0]))); goldShare.push(g.tourney.count * 700 / Math.max(1, gross)); if (g.tourney.count !== YEARS) { fails++; console.log('  FAIL seed ' + s + ': ' + g.tourney.count + ' tournaments in ' + YEARS + ' years'); } }
  }
  TY.enabled = true;
  const A = k => avg(res.on.map(x => x[k])), B = k => avg(res.off.map(x => x[k]));
  info('campaign classic ' + SEEDS + ' seeds × ' + YEARS + ' y: factions alive off ' + B('alive').toFixed(2) + ' / on ' + A('alive').toFixed(2) + '; largest city share off ' + (100 * B('share')).toFixed(1) + '% / on ' + (100 * A('share')).toFixed(1) + '%');
  info('distinct champions per run median ' + median(distinct) + ' (min ' + Math.min.apply(null, distinct) + '); most titles by one general median ' + median(most) + '; prize gold ' + (100 * avg(goldShare)).toFixed(2) + '% of gross income');
  ok(Math.abs(A('alive') - B('alive')) <= Math.max(1, 0.2 * B('alive')), 'factions alive with / without within the paired tolerance');
  ok(Math.abs(A('share') - B('share')) <= 0.08, 'largest faction\'s city share within 8 pp');
  ok(avg(goldShare) <= 0.025, 'prize gold ≤ 2.5 % of gross income');
  ok(median(distinct) >= Math.min(3, YEARS - 2), 'several different champions per run');
});

// ------------------------------------------------------------------------------------------------ 12 --
section('12 calendar and numbering', () => {
  const g = game('classic', 33); g.player = -1;
  eq(TY.firstYear(g), 191, 'first tournament year = start + 1'); ok(!TY.due(g), 'not due in the start year');
  const lines = [];
  for (let m = 0; m < 38; m++) { const news = month(g); for (const n of news) if (/武林大会/.test(n)) lines.push(g.year + '/' + g.month + ' ' + n); }
  eq(g.tourney.count, 3, 'three tournaments by 193-03 (191, 192, 193)');
  ok(lines.some(l => /^192\/12 .*主办第3届武林大会/.test(l)) && lines.some(l => /^193\/1 第3届武林大会于/.test(l)), '第{count + 1}届: 193 is the third (' + lines.length + ' news lines)');
  ok(lines.filter(l => /\/12 明年正月/.test(l)).length === 3, 'one announcement each December');
  const hosts = g.tourney.history.map(h => h.host);
  ok(hosts.length === 3 && (new Set(hosts).size === 3 || g.factions.filter(f => f.alive).length < 3), 'hosts rotate: no repeat within two years (' + hosts.join(',') + ')');
  ok(g.tourney.history.every(h => typeof h.city === 'string' && h.city.length > 0 && h.cid >= 0), 'history rows name the city');
});

// ------------------------------------------------------------------------------------------------ 13 --
section('13 CPU: the January resolution', () => {
  for (const mode of ['fast', 'duel']) for (const sc of ['classic', 'world']) {
    TY.simMode = mode;
    const g = january(game(sc, 77)); g.player = -1;
    TY.resetStats();
    const t0 = Date.now(), T = TY.autoAll(g), ms = Date.now() - t0;
    let ko = 0, games = 0, low = 0, mt = 0; for (const r of T.rounds.concat([{ matches: [T.third] }])) for (const m of r.matches) if (m.kind !== 'bye') { mt++; if (m.winner.war < m.loser.war) low++; for (const x of m.games) { games++; if (x.kind === 'ko') ko++; } }
    info(sc + ' / ' + mode + ': ' + T.n + ' entrants, ' + T.duels + ' duels, ' + ms + ' ms (' + (TY.stats.ms / Math.max(1, T.duels)).toFixed(2) + ' ms per duel); KO ' + ko + ' / ' + games + ', won by the lower duelWar ' + low + ' / ' + mt + ', injuries ' + T.injuries.length + ', champion ' + TY.podium(T)[0].name);
    if (mode === 'fast') ok(ms <= 400, sc + ': the pipeline\'s fast resolution ≤ 400 ms (' + ms + ')');
    else ok(ms <= 6000, sc + ': real duel simulation of a whole tournament ≤ 6 s in Node (' + ms + '; spec target 700 / 1100 ms)');
  }
  TY.simMode = 'fast';
});

console.log(checks + ' checks' + '  (' + Math.round((Date.now() - t00) / 1000) + ' s)');
console.log(fails ? 'FAILURES: ' + fails : 'ALL OK');
process.exitCode = fails;
