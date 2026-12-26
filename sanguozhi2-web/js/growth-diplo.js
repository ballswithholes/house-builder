'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世 · 四方（SG.Diplo；design-v4/growth2/IMPLEMENTATION.md §6.12、§6.13、§6.17）
   在 SG.Engage 的邦交（好感、盟约、送礼、求和……）之上加：
     使者   任了使者的武将每月替你与一国交好：(3.5 + 政/22) × 礼（不带 ×0.7 / 70 / 220 / 600 金每四个月 ×1 / 1.5 / 2）× (1 − 好感/130) × (0.7 + 德/200) × 政学
     淡忘   好感每月 × 0.975，有约者 +0.5
     所求   没有所求的君主每月 12 % 想要一样东西（货物、粮、良医、国宝、与邻国罢兵），8–14 个月；满足他：好感 +15、欠你一份人情、声望 +6、明断一星
     人情   F.fv { 势力: 几份 }：借道一年 · 替你美言（第三国 +12）· 居中说和（与第三国停战）；有人来攻时他多派一半的兵（用去一份）
     文约   学士之约（好感 30）：两国每月各 +1.5 学问
     相助   有婚盟、同盟而好感 45 以上、四条路以内的邦国，守城时派来一成兵力，至多两国，合计不过守军六成；打完各自回去
     雇兵   每百人 12 金，至多 7000 + 每家商号 1200，六个月后散去
     名分   无名之师：各国好感 −12（枭雄 −6）、声望 −6，记下 F.lb；师出有名而胜：声望 +12、明断一星半（武）
     流亡   末城失守而有好感 40 以上、两座城以上的邦国 → 让出一座空城或最小的城；一局两次
   状态：st.wi { 势力: { k, l, v?, t?, a? } } 所求   F.fv 人情  F.fa 历来所得人情  F.gl { 势力: 礼等 0–3 }  F.pr { 势力: 上次提议的月 }  F.hm { 武将: [n, 到哪月] }  F.lb 上次无名之师的月  F.ex 流亡过几次
   ========================================================================== */
(function () {
  const SG = window.SG, Gr = SG && SG.Growth, T = SG && SG.Trade;
  if (!Gr || !Gr.N || !T || !Gr.styleOf) return;
  const D = SG.GrowthData, N = Gr.N, W = N.deal, G = () => SG.G, E = () => SG.Engage, on = () => Gr.on() && E() && E().isOn(), cl = (x, a, b) => (x < a ? a : x > b ? b : x), sum = (a, f) => { let s = 0; for (const x of a) s += f(x); return s; };
  const F = f => Gr.fac(f), alive = f => { const x = G().factions[f]; return !!(x && x.alive); }, rel = (a, b) => E().rel(a, b);
  const Dp = { GIFT: [0, W.gift[0], W.gift[1], W.gift[2]], GK: [.7, W.giftK[0], W.giftK[1], W.giftK[2]], WISH: ['goods', 'food', 'doc', 'tre', 'peace'] };
  const bump = () => { const s = Gr.st(); s.rv = (s.rv || 0) + 1; };

  // ================================================================ 使者 --
  Dp.envoys = (f, t) => Gr.staff(f, 'env').filter(x => { const g = Dp.target(x); return t === undefined ? true : g === t; });
  Dp.target = x => { const j = Gr.st().job[x.id]; return j && j[0] === 'env' && j[2] !== undefined && alive(j[2]) && j[2] !== x.faction ? j[2] : -1; };
  Dp.aim = (x, t) => { const j = Gr.st().job[x.id]; if (j && j[0] === 'env') j[2] = t; };
  Dp.gift = (f, t) => { const l = F(f).gl; return l && l[t] !== undefined ? l[t] : 1; };
  Dp.setGift = (f, t, n) => { const x = F(f), l = x.gl || (x.gl = {}); if (n === 1) delete l[t]; else l[t] = n; if (!Object.keys(l).length) delete x.gl; };
  Dp.gain = function (x, t, lv) { const f = x.faction, r = rel(f, t), fa = G().factions[f]; return (N.officer.envoy[0] + Gr.civ(x, 'pol') / N.officer.envoy[1]) * Dp.GK[lv === undefined ? Dp.gift(f, t) : lv] * (1 + N.learn.school[3] * Gr.tech(f, 3)) * (Gr.knows(f, 'xingren') ? 1.25 : 1) * Math.max(0, 1 - r / 130) * (.7 + (fa.virtue === undefined ? 50 : fa.virtue) / 200) * Gr.yieldOf(f) * (1 + Gr.perk(f, 'bind')); };
  const near = f => new Set(E().neighbors(f));
  // 替使者挑一国：接壤的、已有几分交情而未成至交的、有所求的
  Dp.pick = function (f, x, k) {
    const g = G(), nb = near(f), busy = new Set(Gr.staff(f, 'env').filter(y => y !== x).map(Dp.target)), wi = Gr.st().wi || {}; let e = -1, bv = -1e9;
    for (const o of g.factions) { if (!o.alive || o.id === f || !g.cityCount(o.id)) continue; const r = rel(f, o.id); if (!nb.has(o.id) && r < 15 && nb.size) continue; const v = (nb.has(o.id) ? 28 : 0) + (nb.has(o.id) && F(o.id).nat === 'conqueror' ? 10 : 0) + (r > 15 && r < 75 ? 24 : 0) + g.cityCount(o.id) * 1.6 - (r > 82 ? 60 : 0) - (r < -40 ? 20 : 0) + (wi[o.id] ? 8 : 0) - (busy.has(o.id) ? 45 : 0) + (k ? k.next() * 14 : 0); if (v > bv) { bv = v; e = o.id; } }
    return e;
  };
  Gr.envoyGoal = (f, x) => (on() ? Dp.pick(f, x) : -1);
  Gr.canSend = f => !on() || G().factions.some(o => o.alive && o.id !== f);
  function envoysMonth(ctx) {
    const g = ctx.g, mi = g.monthIndex;
    for (const fa of g.factions) {
      if (!fa.alive || !F(fa.id)) continue; const f = fa.id, me = f === g.player, x0 = F(f), list = Gr.staff(f, 'env'); if (!list.length) continue; const k = Gr.rng('envoy', f), seen = {};
      for (const x of list) {
        if (x.moved && x.away) continue; let t = Dp.target(x); if (t < 0 || (!me && mi % 12 === f % 12 && k.next() < .6)) { t = Dp.pick(f, x, me ? null : k); if (t < 0) continue; Dp.aim(x, t); }
        let lv = me ? Dp.gift(f, t) : x0.gold > 2500 ? 2 : x0.gold > 300 ? 1 : 0; const due = Math.round(Dp.GIFT[lv] / 4); if (x0.gold < due + (me ? 0 : 120)) lv = 0; else x0.gold -= due;
        const n = Dp.gain(x, t, lv) * (seen[t] ? .5 : 1); seen[t] = 1; const d = Math.floor(n) + (k.next() < n % 1 ? 1 : 0); if (d) E().addRel(f, t, d); if (me && ctx.growth) (ctx.growth.env || (ctx.growth.env = [])).push([t, d, x.id]);
        const w = (Gr.st().wi || {})[t]; if (!me && w && x0.gold > 420 && k.next() < .4) { const c = Dp.wishWay(f, t); if (c.ok && w.k !== 'tre' && w.k !== 'peace') Dp.grant(f, t); }
      }
    }
  }
  // 淡忘（SG.Engage 的邦交月结里调用，代替原来的一进一退）
  Gr.relMonth = function () {
    const g = G(), R = g.engage.rel, k = Gr.rng('fade'), mi = g.monthIndex;
    for (const key of Object.keys(R)) { const v = R[key], a = +key.split('-')[0], b = +key.split('-')[1], d = Math.abs(v) * (1 - W.fade) - (v > 0 && Gr.pact && Gr.pact(a, b) ? .5 : 0); let n = Math.floor(Math.max(0, d)); if (k.next() < Math.max(0, d) % 1) n++; const z = v > 0 ? v - n : v + n; if (z === 0) delete R[key]; else R[key] = z; } void mi;
  };

  // ================================================================ 所求 --
  Dp.wish = t => (Gr.st().wi || {})[t] || null;
  // 看不看得见别国的所求：接壤、有约、有使者在那边、好感 30 以上，或通晓四夷馆
  Dp.known = (f, t) => Gr.knows(f, 'wanguo') || near(f).has(t) || !!Gr.pact(f, t) || rel(f, t) >= 30 || Dp.envoys(f, t).length > 0;
  Dp.foodNeed = t => 800 + 400 * G().cityCount(t); Dp.docGold = t => 170 + 20 * G().cityCount(t); Dp.crates = 12;
  const ownGoods = (f, kind) => { let e = null; for (const h of F(f).hoard || []) { const c = G().cities[h.o]; if (Gr.info(c).kind === kind && h.q >= Dp.crates && (!e || h.q > e.q)) e = { q: h.q, h }; } if (e) return e; for (const c of G().citiesOf(f)) if (Gr.info(c).kind === kind && c.gr.st >= Dp.crates && (!e || c.gr.st > e.q)) e = { q: c.gr.st, c }; return e; };
  // 现在能不能满足他：{ ok, why, gold, … }
  Dp.wishWay = function (f, t) {
    const w = Dp.wish(t), x = F(f); if (!w) return { ok: false, why: '他眼下别无所求' }; const o = { ok: true, w, gold: 40 };
    if (w.k === 'goods') { const s = ownGoods(f, D.KIND[w.v]); if (!s) return Object.assign(o, { ok: false, why: '手上没有这样的货（要十二箱）——商队运去卖也算', trade: true }); o.src = s; }
    else if (w.k === 'food') { o.food = Dp.foodNeed(t); if (x.food < o.food * 1.2) return Object.assign(o, { ok: false, why: '粮不够' }); }
    else if (w.k === 'doc') { o.gold = Dp.docGold(t); }
    else if (w.k === 'tre') { o.tre = 1; if (!(x.tre > 0)) return Object.assign(o, { ok: false, why: '手上没有宝物' }); }
    else if (w.k === 'peace') { if (w.t === f) return Object.assign(o, { ok: false, why: '他想与你罢兵——订停战之约即可', truce: true }); if (!alive(w.t)) return Object.assign(o, { ok: false, why: '那一国已经不在了' }); if (rel(f, w.t) < 20) return Object.assign(o, { ok: false, why: `要先与${G().factions[w.t].name}有些交情（好感 20）` }); o.gold = 120; }
    if (x.gold < o.gold) return Object.assign(o, { ok: false, why: '金不足' }); return o;
  };
  // 满足：付出东西，得人情
  Dp.grant = function (f, t) {
    const c = Dp.wishWay(f, t); if (!c.ok) return c; const x = F(f), H = F(t), w = c.w; x.gold -= c.gold;
    if (c.src) { if (c.src.h) { c.src.h.q = Math.round((c.src.h.q - Dp.crates) * 10) / 10; if (c.src.h.q < 3) x.hoard = x.hoard.filter(h => h !== c.src.h); if (!x.hoard.length) delete x.hoard; } else c.src.c.gr.st = Math.round((c.src.c.gr.st - Dp.crates) * 10) / 10; }
    if (c.food) { x.food -= c.food; if (H) H.food += c.food; } if (w.k === 'doc' && H) H.gold += Math.round(c.gold * .3); if (c.tre) { x.tre--; if (H) H.tre = (H.tre || 0) + 1; }
    if (w.k === 'peace') { E().addPact(t, w.t, 'truce', 12); if (E().addRel) E().addRel(t, w.t, 15); if (SG.Engage.addPrestige) E().addPrestige(f, 8, 'peace'); }
    thank(f, t); return { ok: true, w };
  };
  function thank(f, t) { const st = Gr.st(), x = F(f); if (st.wi) { delete st.wi[t]; if (!Object.keys(st.wi).length) delete st.wi; } const v = x.fv || (x.fv = {}); v[t] = (v[t] || 0) + 1; x.fa = (x.fa || 0) + 1; E().addRel(f, t, W.wish[0]); E().addPrestige(f, 6, 'wish'); Gr.star(f, N.star.wish, 0, 'wish'); Gr.stat(f, 'wishes'); if (SG.Events) SG.Events.emit('growth:wish', f, t); }
  // 商队把他要的货卖到他城里：同样算（js/growth-trade.js）
  Gr.wishLoad = function (f, t, k) { const w = on() && Dp.wish(t); if (w && w.k === 'goods' && D.KIND[w.v] === k) { thank(f, t); if (f === G().player && Gr._news) Gr._news.push(`${G().factions[t].name}得偿所愿，欠你一份人情。`); } };
  function wishMonth(ctx) {
    const g = ctx.g, st = Gr.st(), k = Gr.rng('wish'), wi = st.wi || {}; Gr._news = ctx.news;
    for (const o of g.factions) {
      const t = o.id, w = wi[t]; if (!o.alive || !g.cityCount(t) || t === g.player) { delete wi[t]; continue; } if (w) { if (--w.l <= 0 || (w.k === 'peace' && (!alive(w.t) || E().pactOf(t, w.t, 'truce')))) delete wi[t]; continue; }
      if (k.next() >= W.wish[3]) continue; const x = k.next(), l = 8 + k.int(7), war = g.factions.find(q => q.alive && q.id !== t && E().atWar(t, q.id) && !E().noAttack(t, q.id));
      if (war && x < .3) wi[t] = { k: 'peace', t: war.id, l }; else if (x < .72) { const own = new Set(g.citiesOf(t).map(c => Gr.info(c).kind)), c = D.KIND.map((q, i) => i).filter(i => !own.has(D.KIND[i])); wi[t] = { k: 'goods', v: c.length ? k.pick(c) : k.int(D.KIND.length), l }; }
      else if (x < .84) wi[t] = { k: 'food', l }; else if (x < .94) wi[t] = { k: 'doc', l }; else wi[t] = { k: 'tre', l };
    }
    if (Object.keys(wi).length) st.wi = wi; else delete st.wi;
    // 学士之约、雇兵到期
    for (const fa of g.factions) { const x = F(fa.id); if (!fa.alive || !x) continue; let n = 0; for (const o of g.factions) if (o.alive && o.id !== fa.id && E().pactOf(fa.id, o.id, 'study')) n++; if (n) { x.know = Math.round(((x.know || 0) + n * N.learn.pact) * 10) / 10; }
      if (x.hm) { for (const id in x.hm) if (x.hm[id][1] <= g.monthIndex || g.generals[id].faction !== fa.id || g.generals[id].dead) { const y = g.generals[id]; if (y.faction === fa.id && !y.dead) y.troops = Math.max(0, y.troops - Math.min(y.troops, x.hm[id][0])); delete x.hm[id]; if (fa.id === g.player) ctx.news.push(`${y.name}帐下的雇兵期满散去。`); } if (!Object.keys(x.hm).length) delete x.hm; } }
  }

  // ================================================================ 人情 --
  Dp.favour = (f, t) => ((F(f).fv || {})[t] || 0);
  const spend = (f, t) => { const v = F(f).fv; if (!v || !v[t]) return false; if (--v[t] <= 0) delete v[t]; if (!Object.keys(v).length) delete F(f).fv; return true; };
  Dp.spend = spend;
  Dp.uses = ['pass', 'word', 'peace'];
  // 用途：pass 借道（商队走他与他盟邦的地面，一年）；word 替你美言（o）；peace 居中说和（o）
  Dp.useWhy = function (f, t, u, o) {
    if (!Dp.favour(f, t)) return '他不欠你人情'; if (u === 'pass') return null; if (o === undefined || o < 0) return '先挑一国'; if (!alive(o) || o === f || o === t) return '先挑一国';
    if (u === 'word') return rel(t, o) < 0 ? '两国自己就不和' : null; if (u === 'peace') return !E().atWar(f, o) ? '你与那一国并未交战' : E().noAttack(f, o) ? '已有互不侵犯之约' : rel(t, o) < 0 ? '两国自己就不和' : null; return '无此用途';
  };
  Dp.use = function (f, t, u, o) {
    const why = Dp.useWhy(f, t, u, o); if (why) return { ok: false, why }; const g = G(), x = F(f), mi = g.monthIndex; spend(f, t);
    if (u === 'pass') { const s = x.safe || (x.safe = {}); for (const q of g.factions) if (q.alive && q.id !== f && (q.id === t || g.allied(q.id, t) || E().pactOf(q.id, t)) && !E().atWar(f, q.id)) s[q.id] = Math.max(s[q.id] || 0, mi + 12); bump(); }
    else if (u === 'word') E().addRel(f, o, 12); else { E().addPact(f, o, 'truce', 12); E().addRel(f, o, 12); bump(); }
    Gr.stat(f, 'fused'); return { ok: true };
  };

  // ================================================================ 文约：学士之约 --
  Dp.studyWhy = (f, t) => (E().pactOf(f, t, 'study') ? '已有学士之约' : rel(f, t) < 30 ? '好感须 ≥ 30' : E().atWar(f, t) ? '交战中' : null);
  // 他答不答应：成数与两条最重的理由
  Dp.chance = function (kind, f, t, o) { if (kind === 'study') return Dp.studyWhy(f, t) ? 0 : cl(.35 + rel(f, t) / 140 + (Gr.styleOf(t).school[3] - 1) * .15 + (o && o.envoy ? o.envoy.pol / 500 : .05), .1, .95); return E().chance(kind, f, t, o || {}); };
  Dp.why = function (kind, f, t, o) { const x = F(f), m = x.pr && x.pr[t]; if (m === G().monthIndex && kind !== 'gift' && !(SG.Items && SG.Items.freeUses && SG.Items.freeUses(f, 'diplomacy') > 0)) return '这个月已经提过一次了'; if (kind === 'study') return Dp.studyWhy(f, t); return E().canPropose(kind, f, t, o || {}); };
  Dp.propose = function (kind, f, t, o) {
    o = Object.assign({}, o); if (!o.envoy) o.envoy = Dp.speaker(f, t); const why = Dp.why(kind, f, t, o); if (why) return { ok: false, text: why, no: true }; const x = F(f), mi = G().monthIndex; let r;
    if (kind === 'study') { const p = Dp.chance(kind, f, t, o), ok = Gr.rng('study', f, t).next() < p; if (ok) { E().addPact(f, t, 'study', W.pact[1]); E().addRel(f, t, 5); E().addPrestige(f, 4, 'study'); } r = { ok, p, text: ok ? `${G().factions[t].name}愿与你互派学士。` : `${G().factions[t].name}无意互派学士。` }; }
    else r = E().propose(kind, f, t, o);
    if (kind !== 'gift' && r.p !== undefined) { const q = x.pr || (x.pr = {}); if (q[t] === mi && SG.Items && SG.Items.useFree) SG.Items.useFree(f, 'diplomacy'); for (const id in q) if (q[id] < mi) delete q[id]; q[t] = mi; } bump(); return r;
  };
  // 由谁去说：派在那边的使者，否则在城的人里政智最高的（君主除外）
  Dp.speaker = (f, t) => Dp.envoys(f, t)[0] || Gr.staff(f, 'env')[0] || G().generalsOf(f).filter(x => !x.dead && !G().isRuler(x) && !x.away).sort((a, b) => Math.max(b.pol, b.intel) - Math.max(a.pol, a.intel))[0] || null;

  // ================================================================ 守城相助与雇兵 --
  // 谁会来助守 c 城：[{ f, n, fav }]
  Dp.aid = function (d, c, not) {
    const g = G(); if (!on() || d < 0) return []; const own = g.troopsIn(c), out = [];
    for (const o of g.factions) { const t = o.id; const lg = !!SG.Roads && SG.Roads.league(d).includes(t); if (!o.alive || t === d || t === not || t === g.player || !(lg || g.allied(t, d) || E().pactOf(t, d, 'marriage') || E().pactOf(t, d, 'protect')) || rel(t, d) <= 45 || (not >= 0 && g.allied(t, not))) continue; if (!g.citiesOf(t).some(y => T.hops(y.id, c.id) <= 4)) continue; const fav = Dp.favour(d, t) > 0 ? 1 : 0, n = sum(g.generalsOf(t), x => x.troops) * W.aid[lg ? 1 : 0] * (1 + (fav ? W.favourAid : 0)); if (n >= 100) out.push({ f: t, n: Math.round(n), fav, lg }); }
    out.sort((a, b) => b.n - a.n).splice(W.aid[out.some(x => x.lg) ? 3 : 2]); const all = sum(out, x => x.n), top = own * W.aid[4]; if (all > top) for (const x of out) x.n = Math.round(x.n * top / all); return out.filter(x => x.n >= 50);
  };
  let aid = null;
  function join(s) {
    aid = null; const c = s.target, d = c.owner; if (d < 0 || !s.def || !s.def.length) return; const l = Dp.aid(d, c, s.attacker); if (!l.length) return; const men = s.def.filter(x => x.troops > 0); if (!men.length) return; const n = sum(l, x => x.n), own = sum(men, x => x.troops);
    aid = { s, d, k: own / (own + n), l, on: new Map() }; for (const x of men) { const add = Math.round(n * x.troops / own); aid.on.set(x, add); x.troops += add; }
    for (const h of l) { let left = h.n; for (const y of G().generalsOf(h.f).filter(y => y.troops > 0).sort((a, b) => b.troops - a.troops)) { const t = Math.min(left, Math.floor(y.troops * .35)); y.troops -= t; left -= t; if (left <= 0) break; } h.sent = h.n - Math.max(0, left); if (h.fav) spend(d, h.f); }
    s.aid = l; if (Gr._news && (d === G().player || s.attacker === G().player)) Gr._news.push(l.map(h => `${G().factions[h.f].name}遣兵 ${h.n} 助守${c.name}。`).join(''));
  }
  // 打完：援军余部各回各国
  Gr.stripAid = function (s) { const a = aid; if (!a || a.s !== s) return; aid = null; let back = 0; for (const [x, add] of a.on) { if (!add || x.troops <= 0) continue; const own = Math.round(x.troops * a.k); back += x.troops - own; x.troops = own; } const n = sum(a.l, h => h.n) || 1; for (const h of a.l) { if (!alive(h.f)) continue; const y = G().generalsOf(h.f).filter(q => !q.dead && !q.away).sort((p, q) => q.troops - p.troops)[0]; if (y) y.troops = Math.min(SG.maxTroops(y), y.troops + Math.round(back * h.n / n)); E().addRel(a.d, h.f, 4); } };
  Dp.hireMax = f => { const x = F(f), used = sum(Object.values(x.hm || {}), h => h[0]); return Math.max(0, W.hire[1] + W.hire[2] * T.houses(f).length - used); };
  Dp.hireRoom = x => Math.max(0, Math.min(SG.maxTroops(x) - x.troops, Dp.hireMax(x.faction), Math.floor(F(x.faction).gold / W.hire[0]) * 100));
  Dp.hire = function (x, n) { n = Math.min(Math.floor(n / 100) * 100, Dp.hireRoom(x)); if (n < 100) return { ok: false, why: '雇不到人' }; const f = F(x.faction), h = f.hm || (f.hm = {}), o = h[x.id] || [0, 0]; f.gold -= n / 100 * W.hire[0]; x.training = Math.round((x.training * x.troops + 55 * n) / (x.troops + n)); x.troops += n; h[x.id] = [o[0] + n, G().monthIndex + 6]; Gr.stat(x.faction, 'hired'); return { ok: true, n }; };

  Dp.hirePlan = function (c, max) { const l = G().officersIn(c).filter(x => x.faction === c.owner).sort((a, b) => b.war - a.war), room = sum(l, x => Math.floor(Dp.hireRoom(x) / 100) * 100), n = Math.floor(Math.min(max || 2000, room, Dp.hireMax(c.owner), Math.floor(Gr.fac(c.owner).gold / W.hire[0]) * 100) / 100) * 100; return { n: Math.max(0, n), gold: Math.max(0, n) / 100 * W.hire[0], l }; };
  Dp.hireCity = function (c, max) { const H = Dp.hirePlan(c, max); let left = H.n; for (const x of H.l) { if (left < 100) break; const r = Dp.hire(x, left); if (r.ok) left -= r.n; } return H.n - left; };

  // ================================================================ 名分的后果 --
  const JUST = { struck: '他先打过你', cruel: '他暴虐无道', unrest: '城中百姓离心', friend: '他打过你的盟邦' };
  Dp.JUST = JUST; let cause = null;
  // 出征前的一句话：{ ok, text }
  Dp.verdict = function (f, c) { if (!on() || c.owner < 0) return null; const j = Gr.just(f, c.owner, c); return j && j !== 'none' ? { ok: true, why: j, text: JUST[j] } : { ok: false, text: '师出无名：各国好感 −12，声望 −6' }; };
  // 出征目标一栏里的话：名分与会来助守的邦国
  Dp.attackLine = function (f, c) { const v = Dp.verdict(f, c); if (!v) return ''; const l = Dp.aid(c.owner, c, f), n = sum(l, x => x.n); return '<br><span class="' + (v.ok ? 'sg-good' : 'sg-bad') + '">' + (v.ok ? '师出有名：' + v.text : v.text) + '</span>' + (n ? '　<span class="sg-bad">' + l.map(x => SG.esc(G().factions[x.f].name)).join('、') + '或遣兵 ' + n + ' 来助</span>' : ''); };
  Dp.lastBad = f => { const x = F(f); return x && x.lb !== undefined ? G().monthIndex - x.lb : 999; };
  function march(s) {
    cause = null; const f = s.attacker, d = s.target ? s.target.owner : -1; if (f < 0 || d < 0) return; const j = Gr.just(f, d, s.target); cause = { s, j }; if (j && j !== 'none') return;
    const g = G(), x = F(f), k = x && x.nat === 'conqueror' && f !== g.player ? -6 : -12; for (const o of g.factions) if (o.alive && o.id !== f) E().addRel(f, o.id, k); E().addPrestige(f, -6, 'unjust'); if (x) x.lb = g.monthIndex;
  }
  function settled(s) { const c = cause; cause = null; if (!c || c.s !== s || !s.attackerWon) return; const f = s.attacker; if (c.j && c.j !== 'none') { E().addPrestige(f, 12, 'just'); Gr.star(f, N.star.just, 1, 'just', s.target); } else Gr.star(f, .4, 1, 'won', s.target); }

  // ================================================================ 流亡 --
  let fight = null;
  Gr.refuge = function (f) {
    const g = G(), x = F(f); if (!on() || !x || (x.ex || 0) >= 2) return false; const by = fight ? fight.attacker : -1; if (f !== g.player && by === g.player) return false;
    const r = g.generals[g.factions[f].ruler]; if (!r || r.dead || r.faction !== f) return false;
    const host = g.factions.filter(o => o.alive && o.id !== f && o.id !== by && rel(f, o.id) >= 40 && g.cityCount(o.id) >= 2).sort((a, b) => rel(f, b.id) - rel(f, a.id))[0]; if (!host) return false;
    const mine = new Set(g.citiesOf(host.id).map(c => c.id)), hot = c => (by >= 0 && c.links.some(j => g.cities[j].owner === by) ? 1 : 0), free = g.cities.filter(c => c.owner < 0 && c.links.some(j => mine.has(j))).sort((a, b) => hot(a) - hot(b))[0], own = g.citiesOf(host.id).filter(c => !g.officersIn(c).some(y => y.id === host.ruler)).sort((a, b) => hot(a) - hot(b) || a.industry + a.town - b.industry - b.town)[0], to = free || own; if (!to) return false;
    const k = Gr.rng('refuge', f), Cq = SG.Conquest, caught = s => { const i = s && s.captives ? s.captives.length : 0; return i ? s.captives : []; }, l = g.generalsOf(f);
    for (const y of g.officersIn(to).slice()) if (y.faction === host.id) y.city = g.homeFor(host.id, to.id) && g.homeFor(host.id, to.id).id !== to.id ? g.homeFor(host.id, to.id).id : (g.citiesOf(host.id).find(c => c !== to) || to).id;
    to.owner = f; to.governor = -1; let men = 7000; const cap = caught(fight), keep = [];
    for (const y of l) { if (y !== r && k.next() >= .7) { keep.push(y); continue; } const i = cap.indexOf(y); if (i >= 0) { cap.splice(i, 1); Cq.pendingCaptives.delete(y.id); } y.city = to.id; y.troops = Math.min(y.troops, men); men -= y.troops; if (y !== r) y.loyalty = Math.max(y.loyalty, 60); }
    for (const y of keep) if (cap.indexOf(y) < 0) { y.faction = -1; y.troops = 0; y.loyalty = 0; y.city = y.city >= 0 ? y.city : to.id; }   // 走散的
    const was = fight && fight.g0 && fight.target.owner >= 0 ? fight.g0 : [x.gold, x.food], need = Math.max(0, Math.round(was[0] * .4) - x.gold), B = by >= 0 ? F(by) : null; if (need && B) B.gold = Math.max(0, B.gold - need); x.gold = Math.max(Math.round(was[0] * .4), 300); x.food = Math.max(4000, Math.round(was[1] * .4)); const lead = l.filter(y => y.faction === f).sort((a, b) => b.war - a.war), have = 7000 - men; if (have < 3000 && lead.length) { let give = 3000 - have; for (const y of lead) { const n = Math.min(give, Math.max(0, SG.maxTroops(y) - y.troops)); y.troops += n; y.training = Math.max(y.training, 50); give -= n; if (give <= 0) break; } } x.ex = (x.ex || 0) + 1; delete x.tr; if (Gr.st().van) Gr.st().van = Gr.st().van.filter(v => v.f !== f);
    g.autoGovernor(to); g.addLog(`${g.factions[f].name}投奔${host.name}，得${to.name}栖身。`); E().addPact(f, host.id, 'truce', 24); if (by >= 0 && !E().noAttack(f, by)) E().addPact(f, by, 'truce', 12); bump(); Gr.st().rf = f === g.player ? { h: host.id, c: to.id, n: x.ex } : Gr.st().rf;
    if (SG.Events) SG.Events.emit('growth:refuge', f, host.id, to); return true;
  };

  // 流亡之后告诉玩家（君主对君主的一句话）
  Dp.tellRefuge = async function () { const st = on() && Gr.st(), r = st && st.rf; if (!r) return; delete st.rf; const g = G(), h = g.factions[r.h]; if (h && SG.UI && SG.UI.say) await SG.UI.say(`城破之日，故人未忘。${h.name}开门相迎，以${g.cities[r.c].name}相借。\n重整旗鼓，天下仍在。`, g.ruler(r.h)); };

  // 开局：困顿之主有一位长者照应
  function patron(g) {
    const f = g.player; if (f < 0) return; const x = F(f), s = cl((x.step || 3) - 1, 0, 4); if (!N.start.patron[s] || !E() || !E().isOn()) return; const nb = [...near(f)].map(i => g.factions[i]).filter(o => o && o.alive), l = (nb.length ? nb : g.factions.filter(o => o.alive && o.id !== f)).sort((a, b) => (b.virtue || 50) + rel(f, b.id) - (a.virtue || 50) - rel(f, a.id)), p = l[0]; if (!p) return;
    E().addRel(f, p.id, 40); E().addPact(f, p.id, 'truce', 24); x.gold += N.start.gift[s]; x.pa = p.id;
  }
  if (SG.Events) {
    SG.Events.on('conquest.prepare', s => { fight = s; if (!on() || !s) return; if (s.target && s.target.owner >= 0 && F(s.target.owner)) s.g0 = [F(s.target.owner).gold, F(s.target.owner).food]; try { march(s); join(s); } catch (e) { console.error(e); } });
    SG.Events.on('conquest.apply', s => { if (fight === s) fight = null; if (!on() || !s) return; try { Gr.stripAid(s); settled(s); } catch (e) { console.error(e); } });
  }
  Gr.parts.push({ begin(g, old) { if (!old) { const was = SG.G; SG.G = g; try { patron(g); } catch (e) { console.error(e); } finally { SG.G = was; } } }, install(A) { A.on('income', envoysMonth, { owner: 'growth', when: on, order: 32 }); A.on('news', wishMonth, { owner: 'growth', when: on, order: 40 }); } });
  if (Gr.reinstall) Gr.reinstall();
  // 月报：你办得到的所求
  if (SG.GrowthOrders) SG.GrowthOrders.needs.push(g => { const f = g.player, wi = Gr.st().wi; if (!wi || !on()) return []; const l = Object.keys(wi).map(Number).filter(t => t !== f && Dp.known(f, t) && Dp.wishWay(f, t).ok).sort((a, b) => rel(f, b) - rel(f, a)); return l.slice(0, 1).map(t => ({ id: 'wish' + t + wi[t].k + (wi[t].v || ''), w: 28, icon: 'gr.wish', face: g.ruler(t), title: `${g.factions[t].name}有所求`, line: Dp.wishText(t), n: l.length, months: wi[t].l, go: '去看', to: ['council', { realm: t }] })); });
  const KN = ['布帛', '酒食', '金铁', '牲畜', '香药', '珠玉', '文房', '器皿'];
  Dp.wishText = function (t) { const w = Dp.wish(t); if (!w) return ''; return w.k === 'goods' ? '想要' + KN[w.v] : w.k === 'food' ? '缺粮过冬' : w.k === 'doc' ? '求良医' : w.k === 'tre' ? '想得一件宝物' : `想与${w.t === G().player ? '你' : (G().factions[w.t] || {}).name}罢兵`; };
  SG.Diplo = Dp;
})();
