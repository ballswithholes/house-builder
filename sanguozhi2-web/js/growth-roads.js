'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世 · 明断与大业（SG.Roads；design-v4/growth2/IMPLEMENTATION.md §6.14–§6.17）
     明断   合乎时势的决断得星（大热、所求、落成、所长、融会、守城、义战……），七星换一份天助（三选一，一局至多六份）
     文武   星分文武两边；两边都有时每四分得一步（以和平大业的里程碑为上限），每步各项所得 +7 %
     伟业   大工（SG.Engage 的营建）落成：各算半件，奇观算一件；每件各项所得 +1.2 %（至多八件），另有文化与声望
     大业   五条路：一统 arms · 富甲天下 trade · 文治之世 learn · 王道 bind · 中兴 both，各三座里程碑，到了要庆贺（花钱）才算数、才有好处
            另有两条老路：天命 heaven（中原）· 万国来朝 tribute（大地图），条件齐备即可昭告
     大考   第三座里程碑之后昭告天下（付出代价），九至十五个月，七样考验里抽四样，各提前三个月有信；两次不过就散
     列国   电脑也走、也昭告（九十个月以后）；谁先走完，那条路就关上；玩家可以阻挠
     觊觎   收入远高于四邻而兵少城低 → 有人来劫；归附：声望高、民心稳，邻国失了民心的城自己来投
   状态（随存档）
     g.growth.kw  所知的天下：城的编号（大地图：离首都最近的 48 座，开局定下）   g.growth.shut { 路: [势力, 月] }
     F.mh { 路: 庆贺过的里程碑 }  F.ms { 路: 眼下算数的里程碑 }  F.wn { 路: 月 } 走完的
     F.sr 星  F.nb 天助几份  F.yb 天助所得  F.pb 待选的天助（玩家）[[…三样]]  F.cv / F.mr 文功 / 武功  F.sl 近来得的星 [[为何, 几星, 月]]
     F.gw 伟业几件  F.lg [势力] 会盟  F.tl 大考 { r, left, age, bad, fails, t: [{ k, at, need, plus, by?, f?, g?, w?, res? }] }  F.tw 到哪个月不能再昭告  F.hi 下次能阻挠的月
     F.jo { c, u } 来投的城（玩家） F.ju 之后才再有来投的  F.rd 上次被劫的月
   ========================================================================== */
(function () {
  const SG = window.SG, Gr = SG && SG.Growth, T = SG && SG.Trade, Dp = SG && SG.Diplo, L = Gr && Gr.Learn || SG && SG.Learn;
  if (!Gr || !Gr.N || !T || !Dp) return;
  const N = Gr.N, Q = N.road, X = N.trial, G = () => SG.G, E = () => SG.Engage, live = () => !!(E() && E().isOn()), on = () => Gr.on() && live();
  const cl = (x, a, b) => (x < a ? a : x > b ? b : x), sum = (a, f) => { let s = 0; for (const x of a) s += f(x); return s; }, mean = (a, f) => (a.length ? sum(a, f) / a.length : 0), F = f => Gr.fac(f);
  const PEACE = ['trade', 'learn', 'bind'], MAIN = ['arms', 'trade', 'learn', 'bind'], TESTS = ['siege', 'roads', 'embargo', 'bribe', 'famine', 'spy', 'bid'];
  const Rd = { on, MAIN, PEACE, TESTS, stats: { boons: 0, miles: 0, trials: 0, passed: 0, failed: 0, lost: 0, won: 0, raids: 0, joined: 0 } };
  const pick = (e, n, h) => ({ easy: e, hard: h }[G().difficulty] || n), diffK = pick;
  const news = (ctx, s) => { if (ctx && ctx.news) ctx.news.push(s); };
  const name = f => G().factions[f].name, pres = f => (E().prestige ? E().prestige(f) : 0) || 0, order = f => mean(G().citiesOf(f), c => c.order), step = f => cl(((F(f) || {}).step || 3) - 1, 0, 4);

  // ================================================================ 所知的天下 --
  // 大地图：离首都最近的 48 座（路与航线都算）；中原各图：全部
  function known(g) {
    if (g.cities.length <= 60) return null; const S = g.growth; if (S.kw) return S.kw; const f = g.player >= 0 ? g.player : 0, r = g.generals[g.factions[f].ruler], a = r && g.cities[r.city] && g.cities[r.city].owner === f ? r.city : (g.citiesOf(f)[0] || g.cities[0]).id;
    const seen = new Set([a]), l = [a]; for (let i = 0; i < l.length && l.length < 48; i++) for (const j of g.cities[l[i]].links) if (!seen.has(j) && l.length < 48) { seen.add(j); l.push(j); } return (S.kw = l.sort((x, y) => x - y));
  }
  let memo = null;
  Rd.world = function () { const g = G(), k = known(g); if (memo && memo.g === g && memo.k === k) return memo; const cs = k ? k.map(i => g.cities[i]) : g.cities, set = new Set(cs.map(c => c.id)); return (memo = { g, k, cs, set, n: cs.length, regions: new Set(cs.map(c => Gr.info(c).region)).size, all: !k }); };
  Gr.known = () => Rd.world().n;
  Rd.inWorld = c => Rd.world().set.has(c.id === undefined ? c : c.id);
  Rd.cities = f => sum(Rd.world().cs, c => (c.owner === f ? 1 : 0));
  // 天下对他的期望：好开局多、苦开局少
  Rd.expect = f => (F(f) ? Q.expect[step(f)] : 1);

  // ================================================================ 五条路 --
  Rd.houses = f => T.houses(f).length;
  Rd.votes = function (f) { const l = new Set((F(f).lg || []).concat(f)); let v = 0, t = 0; for (const c of Rd.world().cs) { if (c.owner < 0) continue; t++; if (l.has(c.owner)) v++; } return (t ? v / t : 0) + Math.min(.12, pres(f) / 20000) + Math.min(.12, (F(f).fa || 0) * .01); };
  Rd.follow = function (f) { let v = 0; for (const c of Rd.world().cs) if (c.owner === f) v++; else if (c.owner >= 0 && Gr.pact(f, c.owner)) v += Q.both[2]; return v / Rd.world().n; };
  const round = (v, s) => Math.max(s, Math.round(v / s) * s);
  // 第 s 座里程碑要什么：[{ id 图标, t 说法, v 眼下, n 要多少, pc 百分数 }]
  Rd.goals = function (f, r, s) {
    const x = F(f), e = Rd.expect(f), big = e * Math.max(1, e / Q.large), i = s - 1, W = Rd.world(), g = G(), row = (id, t, v, n, o) => Object.assign({ id, t, v, n, ok: v >= n - 1e-9 }, o || {});
    if (r === 'arms') return [row('city', '城池', Rd.cities(f), Math.ceil(Q.arms[i] * W.n - 1e-9))];
    if (r === 'trade') { const reg = new Set(); for (const c of g.cities) if (c.owner === f || (c.gr.po && c.gr.po.includes(f))) reg.add(Gr.info(c).region); return [row('gold', '通商所得', x.profit || 0, round(Q.trade[i] * (i ? big : e), 100)), row('gr.house', '商号', Rd.houses(f), Q.tradeHouses[i]), row('map', '到过的地方', reg.size, Math.max(1, Math.min(W.regions - 1, Q.tradeRegions[i])))]; }
    if (r === 'learn') { const Le = SG.Learn || Gr.Learn; return [row('gr.know', '技艺', Le ? Le.count(f) : 0, Q.learn[i]), row('gr.acad', '融会', Le ? Le.insCount(f) : 0, Q.learnInsight[i]), row('gr.cult', '文化', Math.floor(x.cult || 0), round(Q.learnCulture[i] * e, 10)), row('gr.learning', '最高的学宫', Math.max(0, ...g.citiesOf(f).map(c => Gr.level(c, 'acad'))), i + 2)]; }
    if (r === 'bind') { const al = g.factions.filter(o => o.alive && o.id !== f && g.cityCount(o.id)).length, l = [row('diplomacy', '盟约', Gr.pactCount(f), Math.max(1, Math.min(Math.ceil(al * .7), Q.bind[i]))), row('gr.favour', '得过的人情', x.fa || 0, Math.max(1, Math.round(Q.bindFavour[i] * e)))]; if (Q.bindVotes[i]) l.push(row('ruler', '天下公论', Math.round(Rd.votes(f) * 100), Math.round(Q.bindVotes[i] * 100), { pc: 1 }), row('loyalty', '民心', Math.floor(order(f)), Q.bindOrder[i]), row('prestige', '声望', Math.floor(pres(f)), round(Q.bindPrestige[i] * e, 10))); return l; }
    if (r === 'both') { const best = PEACE.reduce((a, b) => (((x.ms || {})[b] || 0) > ((x.ms || {})[a] || 0) ? b : a), 'trade'); return [row('city', '归心之城', Math.floor(Rd.follow(f) * 100), Math.round(Math.min(Math.max(Q.both[0], Q.bothWide[1]), Q.both[0] * (e < 1 ? e : 1 + Q.bothWide[0] * (e - 1))) * 100), { pc: 1 }), row('war', '武功', Math.floor(x.mr || 0), Math.round(Q.bothMerit[0] * big)), row('gr.cult', '文功', Math.floor(x.cv || 0), Math.round(Q.bothMerit[1] * big)), row('gr.star', '一条和平大业的里程碑', (x.ms || {})[best] || 0, Q.both[1])]; }
    const V = live() && E().victory ? E().victory(f) : null, k = V && (r === 'heaven' ? V.tianming : V.wanguo); return k ? Object.keys(k.conds).filter(c => c !== 'scenario').map(c => ({ id: c, ok: !!k.conds[c], v: k.conds[c] ? 1 : 0, n: 1, flag: 1 })) : null;
  };
  Rd.stageOf = function (f, r) { let s = 0; for (let i = 1; i <= 3; i++) if (Rd.goals(f, r, i).every(g => g.ok)) s = i; else break; return s; };
  // 有几成了（0–1，到第三座里程碑）
  Rd.near = (f, r) => { const l = Rd.goals(f, r, 3); return mean(l, g => Math.min(1, g.v / Math.max(1e-9, g.n))); };
  Rd.roads = () => { const g = G(), l = ['arms', 'trade', 'learn', 'bind', 'both']; if (live() && E().victory) { const v = E().victory(g.player < 0 ? 0 : g.player); if (v.tianming) l.push('heaven'); if (v.wanguo) l.push('tribute'); } return l; };
  Rd.stage = (f, r) => ((F(f) || {}).ms || {})[r] || 0;
  Rd.cost = (f, s) => round(Q.stake[s - 1] * Rd.expect(f), 50) * (Q.stake[s - 1] ? 1 : 0);
  // 眼下算数的里程碑：掉下去一座以内的还留着（一统除外）
  function settle(f) { const x = F(f), mh = x.mh; if (!mh) return; const ms = {}; for (const r of MAIN) { const h = mh[r] || 0; if (!h) continue; const s = Rd.stageOf(f, r), was = (x.ms || {})[r] || 0, v = Math.min(h, r === 'arms' ? s : s >= h - 1 ? Math.max(s, Math.min(h, was)) : s); if (v) ms[r] = v; } x.ms = ms; }
  Rd.settle = settle;
  // 眼下为大业要攒的金：快到或已到的里程碑、昭告的本钱（库里总放得下它，js/growth-city.js 的 chest）
  Gr.saving = function (f) { if (!on() || !F(f)) return 0; let v = 0; for (const r of MAIN) { if (Rd.shut(r)) continue; const s = Math.max(Rd.stage(f, r), (F(f).mh || {})[r] || 0); if (s < 3) { if (Rd.cost(f, s + 1) > v && (Rd.stageOf(f, r) > s || mean(Rd.goals(f, r, s + 1), g => Math.min(1, g.v / Math.max(1e-9, g.n))) > .75)) v = Rd.cost(f, s + 1); } else v = Math.max(v, Rd.stake(r).gold || 0); } return v; };
  // 到了而还没庆贺的：[{ r, s, gold }]
  Rd.ripe = f => MAIN.filter(r => !(Rd.shut(r) && Rd.shut(r)[0] !== f)).map(r => { const h = (F(f).mh || {})[r] || 0; return h < 3 && Rd.stageOf(f, r) > h ? { r, s: h + 1, gold: Rd.cost(f, h + 1) } : null; }).filter(Boolean);
  Rd.celebrate = function (f, r) {
    const p = Rd.ripe(f).find(x => x.r === r), x = F(f); if (!p) return { ok: false, why: '还没到' }; if (x.gold < p.gold) return { ok: false, why: '金不足' };
    x.gold -= p.gold; done(f, r, p.s); return { ok: true, s: p.s };
  };
  function done(f, r, s) { const x = F(f); (x.mh || (x.mh = {}))[r] = s; (x.ms || (x.ms = {}))[r] = s; if ((x.kn || {}).xiushi) x.cult = (x.cult || 0) + 60; E().addPrestige(f, 25 * s, 'road'); settle(f); Rd.stats.miles++; Gr.stat(f, 'miles'); if (SG.Events) SG.Events.emit('growth:mile', f, r, s); }
  Rd.shut = r => (Gr.st().shut || {})[r] || null;

  // ================================================================ 所得：天助、伟业、文武相济 --
  Rd.steps = function (f) { const x = F(f), ms = x.ms || {}, best = Math.max(0, ...PEACE.map(r => ms[r] || 0)); return Math.min(N.hands.max[best], Math.floor(Math.min(x.cv || 0, x.mr || 0) / N.hands.step)); };
  Gr.yieldOf = function (f) { const x = f >= 0 && on() ? F(f) : null; return x ? 1 + (x.yb || 0) + N.work.gain[3] * Math.min(N.work.gain[4], x.gw || 0) + N.hands.gain * Rd.steps(f) : 1; };
  // 走得越远，那条路所倚仗的越多；专走一条的更多
  Gr.perk = function (f, r) { const x = f >= 0 ? F(f) : null, ms = x && x.ms, s = ms ? ms[r] || 0 : 0; if (!s) return 0; const other = MAIN.some(k => k !== r && (ms[k] || 0) >= 2); return s * (Q.perk + (other ? 0 : Q.single)); };

  // ================================================================ 明断 --
  const lively = f => F(f) && F(f).nat !== 'idle';
  Gr.star = function (f, n, hand, why, city) {
    if (!n || f < 0 || !on() || !F(f) || (f !== G().player && !lively(f))) return; const x = F(f), r1 = v => Math.round(v * 100) / 100; if (hand) x.mr = r1((x.mr || 0) + n); else x.cv = r1((x.cv || 0) + n); x.sr = r1((x.sr || 0) + n);
    if (f === G().player) { const l = x.sl || (x.sl = []); l.unshift([why, n, G().monthIndex, city && city.id !== undefined ? city.id : -1]); l.length = Math.min(l.length, 8); if (SG.Events) SG.Events.emit('growth:star', f, n, why, city); }
    while (x.sr >= N.star.need && (x.nb || 0) < N.star.boon[2]) { x.sr = r1(x.sr - N.star.need); x.nb = (x.nb || 0) + 1; Rd.stats.boons++; if (f === G().player) (x.pb || (x.pb = [])).push(offer(f, x.nb)); else x.yb = r1((x.yb || 0) + N.star.boon[0]); }
    if ((x.nb || 0) >= N.star.boon[2]) x.sr = Math.min(x.sr, N.star.need);
  };
  // 天助的三样：长久的一份 · 眼下的一份（最缺什么给什么）· 一位贤才
  function offer(f, i) {
    const x = F(f), k = Gr.rng('boon', f, i), inc = Math.max(120, Gr.income(f)), now = [['gold', round(cl(inc * 6, 600, 9000), 50)], ['know', round(cl((x.kr || 4) * 6, 40, 700), 5)]]; if ((x.tre || 0) < 3) now.push(['treasure', 2]);
    const y = talent(f, k); return [['all', N.star.boon[0]], now[k.int(now.length)], y ? ['hero', y.id] : ['treasure', 3]];
  }
  // 眼下最缺的一种人：武、智、政里自己最好的那一位最弱的一项
  function talent(f, k) { const g = G(), l = g.generalsOf(f), top = s => Math.max(0, ...l.map(y => y[s])), K = ['war', 'intel', 'pol'].sort((a, b) => top(a) - top(b)), taken = new Set(); for (const p of F(f).pb || []) for (const o of p) if (o[0] === 'hero') taken.add(o[1]); for (const s of K) { const c = g.generals.filter(y => SG.isFree(y) && !y.dead && !taken.has(y.id) && y[s] >= 76).sort((a, b) => b[s] - a[s] || a.id - b.id).slice(0, 6); if (c.length) return c[k.int(c.length)]; } return null; }
  Rd.boonOk = o => o[0] !== 'hero' || (() => { const y = G().generals[o[1]]; return !!(y && !y.dead && SG.isFree(y)); })();
  Rd.takeBoon = function (f, i) {
    const x = F(f), p = (x.pb || [])[0]; if (!p || !p[i] || !Rd.boonOk(p[i])) return { ok: false }; const [k, v] = p[i], g = G(); x.pb.shift(); if (!x.pb.length) delete x.pb;
    if (k !== 'all') x.yb = Math.round(((x.yb || 0) + N.star.boon[1]) * 100) / 100;
    if (k === 'all') x.yb = Math.round(((x.yb || 0) + v) * 100) / 100; else if (k === 'gold') x.gold += v; else if (k === 'know') x.know = (x.know || 0) + v; else if (k === 'treasure') x.tre = (x.tre || 0) + v;
    else { const y = g.generals[v], at = g.placeFor(f, (E().capitalOf(f) || g.citiesOf(f)[0]).id) || g.citiesOf(f)[0]; y.hidden = false; y.faction = f; y.city = at.id; y.loyalty = 90; y.training = Math.max(60, y.training || 0); y.moved = false; }
    Gr.stat(f, 'boons'); return { ok: true, k, v };
  };
  // 伟业：大工落成
  if (SG.Events) SG.Events.on('engage.project', (c, id) => { if (!on() || !c || c.owner < 0 || !F(c.owner)) return; const x = F(c.owner), w = id === 'wonder' ? 1 : .5; x.gw = (x.gw || 0) + w; x.cult = Math.round(((x.cult || 0) + N.work.gain[0] * w) * 10) / 10; if (w < 1) E().addPrestige(c.owner, 12, 'work'); });

  // ================================================================ 会盟（王道所用）--
  Rd.league = f => (F(f) && F(f).lg) || [];
  Rd.leagueWhy = function (f, t) { const g = G(), l = Rd.league(f); if (l.includes(t)) return '已在盟中'; if (l.length >= 4) return '盟中已有四家'; if (!Gr.pact(f, t)) return '须先有盟约在手'; if (E().rel(f, t) < N.deal.league[0]) return `好感须 ≥ ${N.deal.league[0]}`; if (pres(f) < N.deal.league[1]) return `声望须 ≥ ${N.deal.league[1]}`; for (const o of g.factions) if (o.alive && o.id !== f && Rd.league(o.id).includes(t)) return '他已入了别家的盟'; return null; };
  Rd.leagueChance = (f, t) => (Rd.leagueWhy(f, t) ? 0 : cl(.3 + (E().rel(f, t) - 60) / 70 + Math.min(.25, pres(f) / 4000) + (F(t).nat === 'diplomat' ? .15 : F(t).nat === 'conqueror' ? -.15 : 0), .15, .95));
  Rd.joinLeague = function (f, t) { const x = F(f); (x.lg || (x.lg = [])).push(t); E().addPrestige(f, 12, 'league'); E().addRel(f, t, 5); Gr.stat(f, 'league'); };
  // 去请一国入盟：一国一月只谈一次（与立约共用一格）
  Rd.askLeague = function (f, t) { const why = Rd.leagueWhy(f, t), x = F(f), mi = G().monthIndex, n = G().factions[t].name; if (why) return { ok: false, text: why }; const q = x.pr || (x.pr = {}); if (q[t] === mi) return { ok: false, text: '这个月已经与他谈过了' }; for (const id in q) if (q[id] < mi) delete q[id]; q[t] = mi; const p = Rd.leagueChance(f, t), ok = Gr.rng('league', f, t).next() < p; if (ok) Rd.joinLeague(f, t); if (Gr.bump) Gr.bump(); return { ok, p, text: ok ? `${n}入盟，从此守望相助。` : `${n}还想再看一看。` }; };
  function leagueMonth(ctx) { const g = ctx.g; for (const id in g.growth.f) { const x = g.growth.f[id], f = +id; if (!x.lg) continue; const was = x.lg; x.lg = was.filter(t => g.factions[t].alive && g.cityCount(t) && E().rel(f, t) >= 40 && !E().atWar(f, t)); if (f === g.player) for (const t of was) if (!x.lg.includes(t) && g.factions[t].alive) news(ctx, `${name(t)}退出了会盟。`); if (!x.lg.length) delete x.lg; } }
  // 盟中互不相攻
  if (SG.Mods && SG.Mods.provide) SG.Mods.provide({ noAttack: (a, b) => a >= 0 && b >= 0 && (Rd.league(a).includes(b) || Rd.league(b).includes(a)), bondAtk: u => { const y = u && (u.gen || u.general || u), f = y && y.faction; return f >= 0 ? Gr.perk(f, 'arms') * .5 : 0; } }, { owner: 'growth-league', when: on });

  // ================================================================ 天下大考 --
  Rd.stake = r => (r === 'trade' ? { gold: Q.tradeStake[0], tre: Q.tradeStake[1] } : r === 'learn' ? { gold: Q.learnStake[0], wood: Q.learnStake[1], ore: Q.learnStake[2] } : r === 'bind' ? { gold: Q.bindStake } : r === 'both' ? { gold: Q.bothStake } : r === 'heaven' ? { gold: 0 } : { gold: 0 });
  const total = (f, m) => Math.floor(sum(G().citiesOf(f), c => Gr.stock(c, m)));
  Rd.hold = r => Q.hold[['trade', 'learn', 'bind', 'both'].indexOf(r)] || 12;
  Rd.quiet = function (f) { const x = F(f), mi = G().monthIndex, bad = mi - (x.lb === undefined ? -999 : x.lb), war = mi - (x.lw === undefined ? -999 : x.lw); return { bad: Math.max(0, Q.quiet[0] - bad), war: Math.max(0, Q.quiet[1] - war) }; };
  // 昭告要什么：[{ id, t, ok, v, n }]
  Rd.asks = function (f, r) {
    const x = F(f), q = Rd.quiet(f), s = Rd.stake(r), l = []; if (PEACE.includes(r)) l.push({ id: 'gr.star', t: '第三座里程碑', ok: Rd.stage(f, r) >= 3, v: Rd.stage(f, r), n: 3 }); else for (const g of Rd.goals(f, r, 3) || []) l.push(g);
    l.push({ id: 'peace', t: q.bad ? '两年之内没有无名之师' : '半年之内没有出征', ok: !q.bad && !q.war, left: Math.max(q.bad, q.war), v: 0, n: 0, quiet: 1 });
    if (s.gold) l.push({ id: 'gold', t: '金', v: Math.floor(x.gold), n: s.gold, ok: x.gold >= s.gold, pay: 1 }); if (s.tre) l.push({ id: 'gr.treasure', t: '宝材', v: x.tre || 0, n: s.tre, ok: (x.tre || 0) >= s.tre, pay: 1 }); for (const m of ['wood', 'ore']) if (s[m]) l.push({ id: 'gr.' + m, t: m === 'wood' ? '木材' : '矿石', v: total(f, m), n: s[m], ok: total(f, m) >= s[m], pay: 1 }); return l;
  };
  Rd.trialWhy = function (f, r) { const x = F(f); if (x.tl) return '大考正在进行'; if (x.wn && x.wn[r] !== undefined) return '已经走完'; if (Rd.shut(r)) return `此路已被${name(Rd.shut(r)[0])}走完`; if (x.tw > G().monthIndex) return `${x.tw - G().monthIndex} 个月后可再来`; const a = Rd.asks(f, r).find(y => !y.ok); return a ? '条件还不齐' : null; };
  Rd.proclaim = function (f, r) {
    const why = Rd.trialWhy(f, r); if (why) return { ok: false, why }; const g = G(), x = F(f), s = Rd.stake(r); x.gold -= s.gold || 0; if (s.tre) x.tre -= s.tre; for (const m of ['wood', 'ore']) if (s[m]) { let n = s[m]; for (const c of g.citiesOf(f).sort((a, b) => Gr.stock(b, m) - Gr.stock(a, m))) { const k = Math.min(n, Math.floor(Gr.stock(c, m))); if (k > 0) { Gr.addStock(c, m, -k); n -= k; } if (n <= 0) break; } }
    begin(f, r); return { ok: true };
  };
  function begin(f, r) {
    const g = G(), x = F(f), me = f === g.player, k = Gr.rng('trial', f, r), len = Math.round(Rd.hold(r) * (me ? 1 : N.rival.hold * diffK(4 / 3, 1, 2 / 3))), pool = TESTS.slice(); for (let i = pool.length - 1; i > 0; i--) { const j = k.int(i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    x.tl = { r, left: len, age: 0, bad: 0, fails: 0, t: pool.slice(0, X.tests).map((q, i) => ({ k: q, at: Math.round((i + 1) * len / (X.tests + .3)), need: Math.round((X.need[0] + X.need[1] * k.next()) * 100) / 100, plus: 0 })) };
    const lg = Rd.league(f); for (const o of g.factions) if (o.alive && o.id !== f && !lg.includes(o.id)) E().addRel(f, o.id, -8); Rd.stats.trials++; Gr.stat(f, 'trials'); if (SG.Events) SG.Events.emit('growth:trial', f, r);
  }
  // 平时要守住的一样
  Rd.holds = function (f, r) {
    const g = G(), n = Rd.houses(f); if (r === 'trade') return { id: 'gr.house', t: '商号', v: n, n: Q.tradeHouses[2] - 2, ok: n >= Q.tradeHouses[2] - 2 }; if (r === 'learn') { const v = Math.max(0, ...g.citiesOf(f).map(c => Gr.level(c, 'acad'))); return { id: 'gr.acad', t: '最高的学宫', v, n: 4, ok: v >= 4 }; }
    if (r === 'bind') { const p = Gr.pactCount(f), l = Rd.league(f).length; return { id: 'diplomacy', t: '两份盟约与一家盟友', v: Math.min(2, p) + Math.min(1, l), n: 3, ok: p >= 2 && l >= 1 }; } if (r === 'both') { const v = Math.floor(Rd.follow(f) * 100), m = Math.round(Q.both[0] * Math.min(1, Rd.expect(f)) * 80); return { id: 'city', t: '归心之城', v, n: m, ok: v >= m, pc: 1 }; }
    const l = Rd.goals(f, r, 3) || []; return { id: 'prestige', t: '条件', v: l.filter(q => q.ok).length, n: l.length, ok: l.every(q => q.ok) };
  };
  // ---------------------------------------------------------------- 备考 --
  const quality = f => { const l = G().generalsOf(f).map(y => y.war).sort((a, b) => b - a).slice(0, 5); return (.45 + mean(l, v => v) / 160) * (1 + N.learn.school[4] * Gr.tech(f, 4)); };
  Rd.quality = quality;
  const men = f => sum(G().generalsOf(f), y => y.troops || 0);
  // 首都守得住多少：城里的兵、一路之内的援军半数、盟邦、雇兵，乘以将与墙
  function home(f) { const g = G(), c = E().capitalOf(f) || g.citiesOf(f)[0]; if (!c) return 0; const own = g.troopsIn(c) + sum(c.links, j => (g.cities[j].owner === f ? g.troopsIn(g.cities[j]) * .5 : 0)), aid = sum(Dp.aid(f, c, -1), h => h.n), hire = Math.min(Dp.hireMax(f), Math.max(0, F(f).gold - 300) * .4 / N.deal.hire[0] * 100) * .5; return (own + aid + hire) * quality(f) * (N.army.home[0] + N.build.wall * (Gr.level(c, 'wall') - 1) + c.order / 1000); }
  const strike = f => { const l = G().generalsOf(f).map(y => y.troops || 0).sort((a, b) => b - a).slice(0, 6); return sum(l, v => v) * quality(f); };
  // 某样考验眼下的底气：{ v, parts: [[图标, 说法, 分量], …] }
  Rd.ready = function (f, k) {
    const g = G(), x = F(f), cs = g.citiesOf(f), ord = order(f), P = (v, ...parts) => ({ v: Math.round((v + sum(parts, p => p[2])) * 100) / 100, parts, base: v }), nb = [...new Set(E().neighbors(f))].filter(t => !Gr.pact(f, t));
    switch (k) {
      case 'siege': { const t = Math.max(6000, ...nb.map(strike)); return P(.3, ['shield', '首都的守备', .7 * Math.min(1.8, home(f) / t)]); }
      case 'roads': return P(.4, ['troops', '巡路的兵', .6 * men(f) * quality(f) / (6000 + 3500 * cs.length)], ['gr.emporium', '商学', .03 * Gr.tech(f, 2)]);
      case 'embargo': return P(.35, ['diplomacy', '盟约', .15 * Gr.pactCount(f)], ['gr.house', '商号', .02 * Rd.houses(f)]);
      case 'bribe': return P(.25, ['loyalty', '民心', .55 * ord / 72], ['ruler', '君主之德', .2 * (g.factions[f].virtue === undefined ? 50 : g.factions[f].virtue) / 60]);
      case 'famine': return P(.3, ['food', '存粮', .7 * Math.min(1.5, Gr.foodMonths(f) / 11)]);
      case 'spy': return P(.35, ['loyalty', '民心', .4 * ord / 72], ['gr.wall', '城墙', .12 * (mean(cs, c => Gr.level(c, 'wall')) - 1)], ['gr.know', '政学', .02 * Gr.tech(f, 3)]);
      default: return P(.3, ['gold', '国库', .7 * Math.min(1.6, x.gold / (7 * Math.max(80, Gr.income(f))))]);
    }
  };
  Rd.SKILL = { siege: 'war', roads: 'war', embargo: 'pol', bribe: 'pol', famine: 'pol', spy: 'intel', bid: 'intel' };
  const warned = (tl, t) => t.res === undefined && tl.age >= t.at - X.warn;
  Rd.warned = warned;
  Rd.prep = function (f, tl, t) { if (f !== G().player) return X.prep[0] * .5 * cl((tl.age - t.at + X.warn) / X.warn, 0, 1); const y = t.by !== undefined ? G().generals[t.by] : null; if (!y || y.dead || y.faction !== f) return 0; return X.prep[0] * Math.min(1, Gr.civ(y, Rd.SKILL[t.k]) / 90) * cl((tl.age - (t.from === undefined ? t.at - X.warn : t.from)) / X.warn, 0, 1); };
  // 到那时能有多少：备考的人练满
  Rd.score = (f, tl, t, full) => { let p = Rd.prep(f, tl, t); if (full && t.by !== undefined && f === G().player) { const y = G().generals[t.by]; if (y) p = X.prep[0] * Math.min(1, Gr.civ(y, Rd.SKILL[t.k]) / 90) * cl((t.at - (t.from === undefined ? t.at - X.warn : t.from)) / X.warn, 0, 1); } return Math.round((Rd.ready(f, t.k).v + t.plus + p) * 100) / 100; };
  Rd.setPrep = function (f, t, id) { const tl = F(f).tl; if (!tl || t.res !== undefined) return { ok: false, why: '考期已过' }; if (id === undefined || id < 0) { delete t.by; delete t.from; return { ok: true }; } const y = G().generals[id]; if (!y || y.dead || y.faction !== f || G().isRuler(y)) return { ok: false, why: '此人去不得' }; for (const o of tl.t) if (o !== t && o.by === id && o.res === undefined) return { ok: false, why: '他在准备另一样' }; t.by = id; t.from = Math.max(tl.age, t.at - X.warn); y.moved = true; return { ok: true }; };
  Rd.helpCost = f => round(Math.max(300, X.gold[0] * Math.max(80, Gr.income(f))), 50);
  // 临时相助：人情 favour、金 gold、宝材 tre，各样一次
  Rd.helpWhy = function (f, t, k) { const x = F(f); if (t.res !== undefined) return '考期已过'; if (k === 'favour') return t.f ? '已经用过' : Object.keys(x.fv || {}).some(o => G().factions[+o].alive) ? null : '没有人欠你人情'; if (k === 'gold') return t.g ? '已经用过' : x.gold < Rd.helpCost(f) ? '金不足' : null; return t.w ? '已经用过' : !(x.tre > 0) ? '手上没有宝材' : null; };
  Rd.help = function (f, t, k) { const why = Rd.helpWhy(f, t, k), x = F(f); if (why) return { ok: false, why }; if (k === 'favour') { const o = Object.keys(x.fv).map(Number).filter(i => G().factions[i].alive).sort((a, b) => x.fv[b] - x.fv[a])[0]; Dp.spend(f, o); t.f = 1; t.plus += X.favour; } else if (k === 'gold') { x.gold -= Rd.helpCost(f); t.g = 1; t.plus += X.gold[1]; } else { x.tre--; t.w = 1; t.plus += X.treasure; } t.plus = Math.round(t.plus * 100) / 100; return { ok: true }; };
  function trialMonth(ctx, f) {
    const g = ctx.g, x = F(f), tl = x.tl, me = f === g.player, k = Gr.rng('tl', f); tl.left--; tl.age++;
    const lost = why => { delete x.tl; x.tw = g.monthIndex + X.again; Rd.stats.lost++; if (me) { news(ctx, `天下大考半途而废：${why}。${X.again} 个月后可再昭告。`); if (SG.Events) SG.Events.emit('growth:trialEnd', f, false, tl.r); } else news(ctx, `${name(f)}的大考散了，天下仍无定论。`); };
    if (!Rd.holds(f, tl.r).ok) { tl.left += 2; if (++tl.bad > 6) { lost('根基已失'); return; } if (me) news(ctx, '大业的根基不稳：大考延长两个月。'); }
    for (const t of tl.t) {
      if (t.res !== undefined) continue; if (!warned(tl, t)) break; if (me && tl.age === Math.max(1, t.at - X.warn)) news(ctx, `大考将至：${Rd.TEST[t.k]}，${Math.max(0, t.at - tl.age)} 个月之后。`);
      if (!me && k.next() < .6) for (const w of ['favour', 'gold', 'tre']) { if (Rd.score(f, tl, t) >= t.need * 1.02) break; if (!Rd.helpWhy(f, t, w)) { Rd.help(f, t, w); break; } }
      if (tl.age < t.at) continue; const s = Rd.score(f, tl, t), ok = s >= t.need; t.res = ok ? 1 : 0; t.got = s; if (t.by !== undefined && Gr.exp && g.generals[t.by]) Gr.exp(g.generals[t.by], 'test', ok ? 1 : .5);
      if (ok) { Rd.stats.passed++; Gr.star(f, .5, t.k === 'siege' || t.k === 'roads' ? 1 : 0, 'test'); if (me) news(ctx, `大考过了一关：${Rd.TEST[t.k]}。`); }
      else { Rd.stats.failed++; const lose = Math.round(x.gold * .1); x.gold -= lose; tl.left += X.delay; if (me) news(ctx, `大考未过：${Rd.TEST[t.k]}。延长 ${X.delay} 个月，损失 ${lose} 金。`); if (++tl.fails >= X.fails) { lost('两次未过'); return; } }
      if (me) (tl.nw || (tl.nw = [])).push(t.k);
    }
    if (tl.left <= 0 && tl.t.every(t => t.res !== undefined)) win(ctx, f, tl.r);
  }
  Rd.TEST = { siege: '兵临城下', roads: '商路尽断', embargo: '诸侯绝市', bribe: '重金挖人', famine: '大旱', spy: '奸细', bid: '借名争位' };
  Rd.NAME = { arms: '一统', trade: '富甲天下', learn: '文治之世', bind: '王道', both: '中兴', heaven: '天命', tribute: '万国来朝' };
  function win(ctx, f, r) {
    const g = G(), x = F(f), st = Gr.st(), me = f === g.player; if (x.wn && x.wn[r] !== undefined) return; delete x.tl; (x.wn || (x.wn = {}))[r] = g.monthIndex; if (r !== 'arms') (st.shut || (st.shut = {}))[r] = [f, g.monthIndex]; Rd.stats.won++;
    if (me) { news(ctx, `大业告成：${Rd.NAME[r]}！`); if (SG.Events) SG.Events.emit('engage.victory', 'road.' + r); } else { news(ctx, `${name(f)}走完了「${Rd.NAME[r]}」之路，天下传颂。`); if (g.player >= 0) F(g.player).sw = [r, f]; }
    if (g.addLog) g.addLog(`${name(f)}成就「${Rd.NAME[r]}」。`);
  }
  // 阻挠别国的大考：一季一次，花金或人情，五成五拖他三个月
  Rd.hinderWhy = function (f, t) { const x = F(f), y = F(t); if (!y || !y.tl) return '他没有昭告天下'; if (x.hi > G().monthIndex) return `${x.hi - G().monthIndex} 个月后才能再来`; if (x.gold < N.rival.hinder[0]) return '金不足'; return null; };
  Rd.hinder = function (f, t) { const why = Rd.hinderWhy(f, t); if (why) return { ok: false, why }; const x = F(f); x.gold -= N.rival.hinder[0]; x.hi = G().monthIndex + 3; const ok = Gr.rng('hinder', f, t).chance(N.rival.hinder[1]); if (ok) F(t).tl.left += N.rival.hinder[2]; else E().addRel(f, t, -6); return { ok: true, hit: ok }; };
  Rd.rivals = () => { const g = G(); return g.factions.filter(o => o.alive && o.id !== g.player && F(o.id) && F(o.id).tl).map(o => ({ f: o.id, r: F(o.id).tl.r, left: F(o.id).tl.left, fails: F(o.id).tl.fails, done: F(o.id).tl.t.filter(t => t.res === 1).length })); };

  // ================================================================ 每月 --
  function rivalMonth(ctx, f) {
    const g = ctx.g, x = F(f), S = Gr.styleOf(f), t = Gr.turn(); if ((g.monthIndex + f) % 2 === 0) for (const p of Rd.ripe(f)) { x.gold = Math.max(0, x.gold - p.gold); done(f, p.r, p.s); } settle(f);
    if (x.tl || t < N.rival.first || x.tw > g.monthIndex || x.nat === 'conqueror' && f !== g.player) { delete x.sv; return; }
    const k = Gr.rng('rival', f); delete x.sv;
    for (const r of S.road || []) {
      if (r === 'arms' || Rd.shut(r) || (x.wn && x.wn[r] !== undefined)) continue; if (r === 'both' ? !Rd.goals(f, 'both', 3).every(q => q.ok) : Rd.stage(f, r) < 3) continue; const s = Rd.stake(r); x.sv = Math.round(s.gold * 1.05); if (k.next() >= diffK(.02, N.rival.dither, .06) * 1) continue; const q = Rd.quiet(f); if (q.bad || q.war) continue;
      let pay = s.gold + Math.max(0, (s.tre || 0) - (x.tre || 0)) * 700; for (const m of ['wood', 'ore']) if (s[m]) pay += Math.max(0, s[m] - total(f, m)) * (m === 'wood' ? 2.3 : 4.7); if (x.gold < pay) continue; x.gold -= Math.round(pay); if (s.tre) x.tre = Math.max(0, (x.tre || 0) - s.tre); delete x.sv; begin(f, r); if (g.player >= 0) news(ctx, `${name(f)}昭告天下，要成「${Rd.NAME[r]}」之业。`); return;
    }
  }
  function leagueAI(ctx, f) { const x = F(f), S = Gr.styleOf(f); if (!(S.road || []).includes('bind') || Rd.league(f).length >= 4 || Gr.rng('lg', f).next() > .25) return; for (const o of ctx.g.factions) if (o.alive && o.id !== f && o.id !== ctx.g.player && !Rd.leagueWhy(f, o.id)) { Rd.joinLeague(f, o.id); return; } void x; }
  // 觊觎：收入远在众人之上而守备单薄
  Rd.guard = function (f) { const cs = G().citiesOf(f); return cl(men(f) * quality(f) / Math.max(1, cs.length) / 6500 + .12 * (mean(cs, c => Gr.level(c, 'wall')) - 1), 0, 1.2); };
  let avg = null;
  Rd.envy = function (f) { const g = G(), mi = g.monthIndex; if (!avg || avg.g !== g || avg.m !== mi) { const l = g.factions.filter(o => o.alive && g.cityCount(o.id) && F(o.id)); avg = { g, m: mi, v: Math.max(60, mean(l, o => Math.max(0, Gr.income(o.id)) / g.cityCount(o.id))) }; } const mine = Math.max(0, Gr.income(f)) / Math.max(1, g.cityCount(f)), over = cl(mine / avg.v - 1, 0, 2.5), gd = Rd.guard(f), V = N.danger; return { p: (V.envy[0] + V.envy[1] * over * (1.25 - .75 * gd)) * (f === g.player ? N.start.envy[step(f)] * diffK(.6, 1, 1.4) : 1), over, guard: gd }; };
  function raid(ctx, f) {
    const g = ctx.g, x = F(f), k = Gr.rng('raid', f); if (Gr.turn() < 6 || !g.cityCount(f) || g.monthIndex - (x.rd === undefined ? -99 : x.rd) < 6 || k.next() >= Rd.envy(f).p) return; const H = N.danger.hit, gd = Rd.guard(f), cs = g.citiesOf(f), c = cs[k.int(cs.length)], gold = Math.round(x.gold * cl(H[0] - H[1] * gd, H[2], H[0]));
    x.rd = g.monthIndex; x.gold -= gold; c.gr.st = Math.round(c.gr.st * 5) / 10; c.order = Math.max(0, c.order - 4); Rd.stats.raids++; if (f === g.player) { news(ctx, `有人觊觎你的富庶：盗匪夜劫${c.name}，掠去 ${gold} 金。`); x.rr = [c.id, gold, g.monthIndex]; }
  }
  // 归附：声望过两百、民心六十二以上 → 邻国失了民心的城
  function joins(ctx, f) {
    const g = ctx.g, J = Q.join, x = F(f), k = Gr.rng('join', f); if (x.jo && (x.jo.u <= g.monthIndex || g.cities[x.jo.c].owner === f || g.cities[x.jo.c].owner < 0)) { delete x.jo; x.ju = g.monthIndex + 9; } if (x.jo || x.ju > g.monthIndex || pres(f) <= J[0] || order(f) < J[1]) return;
    for (const c of g.citiesOf(f)) for (const j of c.links) { const t = g.cities[j], o = t.owner; if (o < 0 || o === f || o === g.player || t.order > J[2] || Gr.pact(f, o) || g.cityCount(o) < 2 || g.allied(f, o)) continue; const since = t.gr.tk === undefined ? 99 : g.monthIndex - t.gr.tk; if (k.next() >= J[3] * (1 + Math.min(1, (x.cult || 0) / 1500)) * (since < 36 ? 2 : 1)) continue; if (f === g.player) { x.jo = { c: j, u: g.monthIndex + 3 }; news(ctx, `${t.name}的父老遣人来说：愿归附于你。`); } else accept(ctx, f, t); return; }
  }
  function accept(ctx, f, t) {
    const g = G(), o = t.owner; for (const y of g.officersIn(t).slice()) if (y.faction === o) { const h = g.homeFor(o, t.id), to = h && h.id !== t.id ? h : g.citiesOf(o).find(c => c !== t); if (to) y.city = to.id; } t.owner = f; t.governor = -1; t.order = 62; if (g.autoGovernor) g.autoGovernor(t); Gr.sweep(); if (Gr.sweepJobs) Gr.sweepJobs(); E().addRel(f, o, -18); E().addPrestige(f, 20, 'join'); Rd.stats.joined++; Gr.stat(f, 'joined'); if (f === g.player || o === g.player || ctx) news(ctx, `${t.name}归附${name(f)}。`); if (SG.Events) SG.Events.emit('growth:join', f, t);
  }
  Rd.accept = function (f, yes) { const x = F(f), j = x.jo; if (!j) return { ok: false }; delete x.jo; if (!yes) x.ju = G().monthIndex + 9; const t = G().cities[j.c]; if (yes) accept(null, f, t); return { ok: true, c: t }; };
  Rd.stats.ms = 0;
  function month(ctx) {
    const g = ctx.g, me = g.player, t0 = SG.now ? SG.now() : 0; leagueMonth(ctx);
    for (const o of g.factions) {
      const f = o.id, x = F(f); if (!o.alive || !x || !g.cityCount(f) || (f !== me && x.nat === 'idle')) continue; raid(ctx, f); joins(ctx, f);
      if (Rd.cities(f) / Rd.world().n >= Q.arms[2]) win(ctx, f, 'arms');
      if (f !== me) { leagueAI(ctx, f); rivalMonth(ctx, f); } else settle(f);
      if (x.tl) { if (f === me) for (const y of x.tl.t) if (y.by !== undefined && y.res === undefined) { const q = g.generals[y.by]; if (!q || q.dead || q.faction !== f) { delete y.by; delete y.from; } } trialMonth(ctx, f); }
    }
    if (SG.now) Rd.stats.ms += SG.now() - t0;
  }
  // 备考的人这个月不能另派差事（月初，动过的标记清掉之后）
  Rd.busy = f => { const tl = (F(f) || {}).tl; return tl ? tl.t.filter(t => t.by !== undefined && t.res === undefined).map(t => t.by) : []; };
  if (SG.Events) SG.Events.on('conquest.apply', s => { if (!on() || !s || s.attackerWon || !s.target || s.target.owner < 0 || s.target.owner === s.attacker) return; Gr.star(s.target.owner, N.star.held, 1, 'held', s.target); });

  Gr.parts.push({ begin(g, old) { delete g.growth.kw; const was = SG.G; SG.G = g; try { known(g); } catch (e) { console.error(e); } finally { SG.G = was; } void old; }, install(A) { A.on('news', month, { owner: 'growth', when: on, order: 50 }); A.on('news', ctx => { for (const id of Rd.busy(ctx.g.player)) ctx.g.generals[id].moved = true; }, { owner: 'growth', when: () => on() && G().player >= 0, order: 99 }); } });
  if (Gr.reinstall) Gr.reinstall();

  // ================================================================ 月报里要定夺的 --
  if (SG.GrowthOrders) SG.GrowthOrders.needs.push(g => {
    if (!on()) return []; const f = g.player, x = F(f), out = [], roads = o => ['roads', o || {}];
    if (x.pb && x.pb.length) out.push({ id: 'boon' + x.nb, w: 66, icon: 'gr.star', title: '天助你一事', line: '七次明断，任选其一', go: '去选', to: roads({ boon: 1 }) });
    if (x.tl) for (const t of x.tl.t) if (warned(x.tl, t)) { const s = Rd.score(f, x.tl, t, true); out.push({ id: 'test' + t.k + x.tl.r, w: s >= t.need ? 42 : 78, hot: s < t.need, icon: Rd.TICON[t.k], title: `大考：${Rd.TEST[t.k]}`, line: s >= t.need ? '已有把握' : t.by === undefined ? '还没有人准备' : '还差一些', months: Math.max(0, t.at - x.tl.age), go: '备考', to: roads({ test: t.k }) }); }
    if (x.jo) out.push({ id: 'join' + x.jo.c, w: 58, icon: 'city', title: `${g.cities[x.jo.c].name}愿归附`, line: `原主${name(g.cities[x.jo.c].owner)}会记恨`, months: Math.max(0, x.jo.u - g.monthIndex), go: '答复', to: roads({ join: 1 }) });
    const ripe = Rd.ripe(f); if (ripe.length) out.push({ id: 'mile' + ripe[0].r + ripe[0].s, w: 46, icon: Rd.ICON[ripe[0].r], title: `到了里程碑：${Rd.NAME[ripe[0].r]}`, line: ripe[0].gold ? '摆一场庆典，才算数' : '昭示众人，便算数', go: '庆贺', n: ripe.length, to: roads({ road: ripe[0].r }) });
    if (!x.tl) for (const r of Rd.roads()) if (r !== 'arms' && !Rd.trialWhy(f, r)) { out.push({ id: 'call' + r, w: 50, icon: Rd.ICON[r], title: `可以昭告天下：${Rd.NAME[r]}`, line: '天下大考，过了便是大业', go: '去看', to: roads({ road: r }) }); break; }
    for (const v of Rd.rivals().sort((a, b) => a.left - b.left).slice(0, 1)) out.push({ id: 'rival' + v.f + v.r, w: 44, hot: v.left <= 4, face: g.ruler(v.f), title: `${name(v.f)}将成「${Rd.NAME[v.r]}」`, line: '他若走完，这条路就关上了', months: v.left, go: '去看', to: roads({ road: v.r }) });
    if (x.sw) out.push({ id: 'shut' + x.sw[0], w: 45, icon: Rd.ICON[x.sw[0]], title: `「${Rd.NAME[x.sw[0]]}」之路已关`, line: `${name(x.sw[1])}先走完了；另有几条路可走`, go: '去看', to: roads({ road: x.sw[0] }) });
    if (x.rr && g.monthIndex - x.rr[2] <= 1) out.push({ id: 'raid' + x.rr[2], w: 40, icon: 'ev-masked-blade', title: `${g.cities[x.rr[0]].name}遭劫`, line: '富而无备，招人觊觎：多驻兵、修城墙', gold: 0, go: '修城墙', to: ['city', { city: g.cities[x.rr[0]].owner === f ? x.rr[0] : undefined, build: 'wall' }] });
    return out;
  });
  Rd.ICON = { arms: 'war', trade: 'gr.emporium', learn: 'gr.learning', bind: 'diplomacy', both: 'ruler', heaven: 'gr.treasure', tribute: 'caravan' };
  Rd.TICON = { siege: 'attack', roads: 'ev-masked-blade', embargo: 'lock', bribe: 'gold', famine: 'ev-cracked-sun', spy: 'ev-whisper', bid: 'ev-yellow-edict' };
  SG.Roads = Rd;
})();
