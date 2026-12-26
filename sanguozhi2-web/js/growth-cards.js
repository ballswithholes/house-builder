'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世 · 二十二张事件卡（IMPLEMENTATION §10；文字与数字在 GrowthData.CARDS）
     与合纵连横原有的事件卡同一个窗口、同一条队伍（SG.Engage.queueCard，kind 'event'，grow = 卡名）：
       每月至多一张随机卡 —— 这个月已有别的随机卡时不再加；同一张三年内不重来；大考那一年不出卡
     cards.make(f, id, force) → 卡      cards.resolve(card, 选项, opts) → 结果（js/engage.js 的 resolve 转到这里）
     cards.chips(card, op) → HTML：一项的花费与所得，全部用图（js/engage-screen.js 画选项时来取）
   数目随国势放大：× √城数，至多 4 倍（人情、民心、学派之类不放大）。电脑诸侯不抽这些卡。
   状态：G.growth.cd = { 卡名: 月 }
   ========================================================================== */
(function () {
  const SG = window.SG, Gr = SG.Growth, D = SG.GrowthData, T = SG.Trade, Dp = SG.Diplo; if (!Gr || !D || !D.CARDS || !T || !Dp) return;
  const N = Gr.N.card, G = () => SG.G, E = () => SG.Engage, F = f => Gr.fac(f), on = () => Gr.on() && E() && E().isOn(), cl = (x, a, b) => (x < a ? a : x > b ? b : x);
  const BY = new Map(D.CARDS.map(c => [c.id, c])), SEASON = m => (m <= 3 ? 1 : m <= 6 ? 2 : m <= 9 ? 3 : 4);
  const C = Gr.cards = { BY, stats: { made: 0, by: {} } };
  // 画在哪里、用哪张图、归哪一类
  C.LOOK = { share_route: ['tradepact', 'caravan', 'gr.mer', 'society'], burnt_library: ['wenhui', 'scholars', 'gr.book', 'court'], runaway_smith: ['develop.industry', 'forge', 'gr.smith', 'people'], paper_price: ['market', 'street', 'gr.g.letters', 'society'], herbs: ['hire', 'welcome', 'gr.g.spice', 'society'],
    sea_envoys: ['tribute', 'gifts', 'gr.ship', 'offer'], timber_raft: ['transport', 'supply', 'gr.wood', 'nature'], new_vein: ['develop.industry', 'forge', 'gr.ore', 'society'], bridge: ['move', 'caravan', 'gr.eng', 'society'], granary_fire: ['harvest', 'reap', 'gr.granary', 'nature'], guild_quarrel: ['develop.town', 'street', 'gr.market', 'society'],
    star_reader: ['wenhui', 'scholars', 'gr.t.guanxing', 'global'], orphans: ['submit', 'welcome', 'gr.house', 'society'], wager: ['move', 'riders', 'gr.horse', 'people'], copied_seal: ['market', 'street', 'gr.league', 'court'], snowed_in: ['submit', 'welcome', 'gr.stronghold', 'nature'], apprentices: ['develop.industry', 'forge', 'gr.forge', 'society'],
    lost_treaty: ['ally', 'envoy', 'gr.favour', 'court'], master_builder: ['build', 'build', 'gr.eng', 'people'], festival_rival: ['festival', 'festival', 'lantern', 'festival'], spy_caught: ['discord', 'spy', 'gr.know', 'court'], great_harvest: ['harvest', 'reap', 'gr.farm', 'nature'] };

  const near = f => E().neighbors(f).filter(o => G().factions[o] && G().factions[o].alive && G().ruler(o)), rel = (a, b) => E().rel(a, b), top = (f, b) => G().citiesOf(f).filter(c => c.gr).sort((x, y) => Gr.level(y, b) - Gr.level(x, b))[0];
  // 条件：→ 事发的城（或 null）；ctx 里填上对方 t 与那边的城 q
  function where(f, need, k, x) {
    const g = G(), cs = g.citiesOf(f).filter(c => c.gr), any = () => k.pick(cs), at = (b, n) => { const c = top(f, b); return c && Gr.level(c, b) >= n ? c : null; };
    switch (need) {
      case undefined: return any();
      case 'van': { const v = T.vans(f).filter(y => y.out && !y.w && g.cities[y.b].owner >= 0 && g.cities[y.b].owner !== f && g.ruler(g.cities[y.b].owner))[0]; if (!v) return null; x.van = v.id; x.q = g.cities[v.b]; x.t = x.q.owner; return g.cities[v.a].owner === f ? g.cities[v.a] : any(); }
      case 'acad2': return at('acad', 2); case 'smith2': return at('smith', 2); case 'smith3': return at('smith', 3); case 'port2': return at('port', 2); case 'camp2': return at('camp', 2); case 'market2': return at('market', 2); case 'house3': return at('house', 3);
      case 'plagueNear': { const l = []; for (const o of near(f)) for (const c of g.citiesOf(o)) if (c.eng && c.eng.cd && c.eng.cd.plague !== undefined && g.monthIndex - c.eng.cd.plague < 6) l.push(c); if (!l.length) return null; x.q = k.pick(l); x.t = x.q.owner; return any(); }
      case 'river': { const l = cs.filter(c => Gr.riverNext && Gr.riverNext(c).length); return l.length ? k.pick(l) : null; }
      case 'road': return near(f).length ? any() : null;
      case 'food5k': return SG.foodOf(f) >= 5000 ? any() : null; case 'food8k': return SG.foodOf(f) >= 8000 ? any() : null;
      case 'warNear': return near(f).some(o => g.factions.some(y => y.alive && y.id !== f && y.id !== o && E().atWar(o, y.id))) ? any() : null;
      case 'horses': { const c = cs.filter(y => Gr.stock ? Gr.stock(y, 'horse') >= 1 : (y.gr.m.horse || 0) >= 1).sort((a, b) => (b.gr.m.horse || 0) - (a.gr.m.horse || 0))[0]; return c || null; }
      case 'stronghold': { const c = cs.find(y => y.gr.call === 'stronghold'); return c || null; }
      case 'relLow': { const l = near(f).filter(o => rel(f, o) < 0 && !E().pactOf(f, o, 'trade')); if (!l.length) return null; x.t = k.pick(l); return any(); }
      case 'building': return cs.find(c => c.gr.site) || null;
      case 'tech8': return Object.keys(F(f).kn || {}).length >= 8 ? at('acad', 1) : null;
      default: return any();
    }
  }
  // 填上文字里要的人与城；没有合适的就不出这张
  function cast(f, c, k, x) {
    const g = G(), txt = JSON.stringify(c); if (x.t === undefined && /\{ruler\}|"rel"|"fav"/.test(txt)) { const l = near(f).filter(o => !E().atWar(f, o)); if (!l.length) return /\{ruler\}/.test(txt) ? false : true; x.t = k.pick(l); }
    if (x.q === undefined && /\{city\}/.test(c.text)) { const l = x.t !== undefined ? g.citiesOf(x.t) : [], s = (l.length ? l : g.cities.filter(y => y.owner >= 0 && y.owner !== f && T.sees(f, y))); if (!s.length) return false; x.q = k.pick(s); } return true;
  }
  const fill = (s, x) => s.replace('{ruler}', x.t !== undefined && G().ruler(x.t) ? G().ruler(x.t).name : '').replace('{city}', x.q ? x.q.name : '');
  C.size = f => Math.min(4, Math.sqrt(Math.max(1, G().cityCount(f)))); const BIG = new Set(['gold', 'food', 'wood', 'ore', 'land', 'town', 'ind', 'sets', 'goods', 'know']), r10 = v => (Math.abs(v) >= 40 ? Math.round(v / 10) * 10 : Math.round(v));
  const amt = (k, v, z) => (BIG.has(k) && typeof v === 'number' ? r10(v * z) : v);

  C.make = function (f, id, force) {
    const c = BY.get(id), g = G(), k = Gr.rng('card', id), x = {}; if (!c) return null; let at = where(f, c.when.need, k, x); if (!at) { if (!force) return null; at = g.citiesOf(f)[0]; } if (!cast(f, c, k, x) && !force) return null;
    const z = C.size(f), L = C.LOOK[id], s = g.engage, opts = c.answers.map((a, i) => { const cost = {}, gain = {}; for (const m in a.cost) cost[m] = amt(m, a.cost[m], m === 'horse' || m === 'officer' ? 1 : z); for (const m in a.gain) gain[m] = amt(m, a.gain[m], z); const ch = gain.chance; delete gain.chance; return { id: 'a' + i, label: fill(a.name, x), cost, gain, chance: ch === undefined ? null : ch, forecast: '', fx: [], rec: !!a.star, safe: i === c.answers.length - 1 && !Object.keys(a.cost).length, ok: true }; });
    const card = { uid: s.seq++, kind: 'event', grow: id, slot: 'random', ev: 'gr:' + id, cat: L[3] === 'offer' || L[3] === 'festival' ? 'society' : L[3], icon: L[2], scene: L.slice(0, 2), f, city: at.id, due: g.monthIndex + 1, made: g.monthIndex, name: c.name, text: fill(c.text, x), hist: null, foot: null,
      who: { a: x.t !== undefined && g.ruler(x.t) ? g.ruler(x.t).id : -1, gov: Gr.governor(at) ? Gr.governor(at).id : g.factions[f].ruler, b: -1, subject: -1, ruler: g.factions[f].ruler }, x: { t: x.t === undefined ? -1 : x.t, q: x.q ? x.q.id : -1, van: x.van || 0 }, options: opts, minor: false };
    for (const o of opts) o.ok = C.can(card, o); if (!opts.some(o => o.rec && o.ok)) { for (const o of opts) o.rec = false; const w = opts.find(o => o.ok); if (w) w.rec = true; } return card;
  };
  const stock = (c, m) => (SG.Cost ? SG.Cost.stock(c, m) : c.gr.m[m] || 0);
  C.can = function (card, o) { const c = G().cities[card.city], x = F(card.f); if (!c || c.owner !== card.f || !x) return !Object.keys(o.cost).length; for (const m in o.cost) { const n = o.cost[m]; if (m === 'gold' ? x.gold < n : m === 'food' ? SG.foodOf(card.f) < n : m === 'treasure' ? (x.tre || 0) < n : m === 'officer' ? Gr.hands(card.f).length < n : stock(c, m) < n) return false; } return true; };
  // 付与得。得的东西一项一项记进 out（画面用同一套小签）
  function give(card, gain, out) {
    const g = G(), f = card.f, x = F(f), c = g.cities[card.city], t = card.x.t, q = card.x.q >= 0 ? g.cities[card.x.q] : null, k = Gr.rng('cardgive', card.uid), ok = t >= 0 && g.factions[t] && g.factions[t].alive, cap = v => cl(v, 0, 999);
    for (const m in gain) {
      const v = gain[m]; let r = v;
      switch (m) {
        case 'gold': x.gold = Math.max(0, x.gold + v); break; case 'food': case 'foodKeep': r = m === 'food' ? v : r10(N.keep * C.size(f)); x.food = Math.max(0, x.food + r); break;
        case 'wood': case 'ore': Gr.addStock(c, m, v); break; case 'sets': Gr.addStock(c, 'spear', v); break; case 'craft': r = r10(N.craft * C.size(f)); Gr.addStock(c, 'bar', r); Gr.addStock(c, 'shaft', r); break; case 'treasure': x.tre = (x.tre || 0) + v; break;
        case 'rel': if (ok) E().addRel(f, t, v); else r = 0; break; case 'relAll': for (const o of near(f)) E().addRel(f, o, v); break; case 'fav': if (ok && k.next() < v) { const w = x.fv || (x.fv = {}); w[t] = (w[t] || 0) + 1; x.fa = (x.fa || 0) + 1; r = 1; } else r = 0; break;
        case 'pres': E().addPrestige(f, v, 'card'); break; case 'price': r = N.price; E().addPrestige(f, r, 'card'); break; case 'know': x.know = (x.know || 0) + v; break; case 'cult': x.cult = Math.round(((x.cult || 0) + v) * 10) / 10; break; case 'star': Gr.star(f, v, 0, 'card', c); break;
        case 'order': c.order = cl(c.order + v, 0, 100); break; case 'town': case 'land': c[m] = cap(c[m] + v); break; case 'ind': c.industry = cap(c.industry + v); break;
        case 'officer': { const l = k.next() < v ? g.generals.filter(y => !y.dead && y.city === c.id && SG.isFree(y)) : []; if (l.length) { const y = l.sort((a, b) => b.war + b.intel + b.pol - a.war - a.intel - a.pol)[0]; y.hidden = false; r = y.name; } else r = 0; break; }
        case 'exp': { const y = Gr.staff(f, 'eng').find(z => z.city === c.id) || Gr.governor(c); r = y && Gr.exp ? Gr.exp(y, 'card', 1, v) : 0; break; }
        case 'crave': { const a = q || c; a.gr.cr = { k: D.KIND.indexOf(v), m: N.crave[0], l: N.crave[1], g: 0 }; if (a.owner !== f) { const st = Gr.st(), l = st.rum || (st.rum = []); l.push({ id: 900000 + card.uid, s: 0, c: a.id, k: D.KIND.indexOf(v), m: N.crave[0], g: 0, t: 1, sure: 1, l: N.crave[1] }); } break; }
        case 'goods': { const l = g.cities.filter(y => y.owner >= 0 && y.owner !== f).sort((a, b) => T.hops(b.id, c.id) - T.hops(a.id, c.id)).slice(0, 5), o = k.pick(l); if (!o) { r = 0; break; } const h = x.hoard || (x.hoard = []), e = h.find(y => y.o === o.id); if (e) e.q += v; else h.push({ o: o.id, q: v }); break; }
        case 'risk': case 'profit': { const w = T.vans(f).find(y => y.id === card.x.van); if (w) { if (m === 'risk') w.risk = Math.round(w.risk * (1 + v) * 100) / 100; else w.toll = Math.min(.5, Math.round((w.toll - v) * 100) / 100); } break; }
        case 'roadOpen': { const s = x.safe || (x.safe = {}); for (const o of near(f)) if (!E().atWar(f, o)) s[o] = Math.max(s[o] || 0, g.monthIndex + N.road); break; }
        case 'sea': { let n = 0; for (const w of T.vans(f)) if (w.left > 1) { w.left--; n++; } r = r10(N.sea * C.size(f)); x.gold += r; void n; break; }
        case 'build': if (c.gr.site) c.gr.site.left = Math.round(c.gr.site.left * (1 - v) * 10) / 10; else r = 0; break;
        case 'tradePact': if (ok && !E().pactOf(f, t, 'trade')) E().addPact(f, t, 'trade', 24); else r = 0; break;
        default: r = 0;
      }
      if (r) out[m] = r;
    }
    return out;
  }
  C.resolve = function (card, oid, opts) {
    const g = G(), f = card.f, x = F(f), c = g.cities[card.city]; let o = card.options.find(y => y.id === oid) || card.options[0]; if (!C.can(card, o)) o = card.options.find(y => C.can(card, y) && y.safe) || card.options.find(y => C.can(card, y)) || o;
    if (!x || !c || c.owner !== f) return { ok: false, why: '此事已了结。', tier: 'normal', effects: [], option: o.id }; const out = {};
    for (const m in o.cost) { const n = o.cost[m]; if (m === 'gold') x.gold = Math.max(0, x.gold - n); else if (m === 'food') x.food = Math.max(0, x.food - n); else if (m === 'treasure') x.tre = Math.max(0, (x.tre || 0) - n); else if (m === 'officer') { for (const y of Gr.hands(f).sort((a, b) => b.intel - a.intel).slice(0, n)) Gr.busy(y); } else Gr.addStock(c, m, -n); }
    const p = o.chance, win = p === null || p === undefined || Gr.rng('cardroll', card.uid).next() < p; if (win) give(card, o.gain, out); else if (o.gain.sea) give(card, { gold: -r10(N.lose * C.size(f)) }, out); else if (o.gain.rel) give(card, { rel: o.gain.rel }, out);
    if (SG.Events) { SG.Events.emit('growth:card', f, card.grow, o.id); SG.Events.emit('growth:stock', c); } void opts;
    return { ok: true, tier: p !== null && p !== undefined ? (win ? 'great' : 'miss') : o.rec ? 'good' : 'normal', roll: p === null || p === undefined ? null : { p, ok: win }, effects: [], got: out, option: o.id };
  };

  // ================================================================ 每月 --
  function month(ctx) {
    const g = ctx.g, f = g.player, st = g.growth; if (f < 0 || !g.factions[f] || !g.factions[f].alive || !F(f) || F(f).tl) return; const s = g.engage, due = g.monthIndex + 1; if (!s || g.monthIndex < N.first) return;
    if (s.cards.some(c => !c.done && c.f === f && c.slot === 'random' && c.due <= due)) return; const k = Gr.rng('cards'); if (k.next() >= Math.min(N.p[2], N.p[0] + N.p[1] * g.cityCount(f))) return;
    const cd = st.cd || (st.cd = {}), se = SEASON(g.month % 12 + 1); for (const i in cd) if (g.monthIndex - cd[i] >= N.gap) delete cd[i];
    let l = D.CARDS.filter(c => cd[c.id] === undefined && (!c.when.s || c.when.s === se)).map(c => ({ c, w: c.when.w })); for (let i = 0; i < 6 && l.length; i++) { let r = k.next() * l.reduce((a, y) => a + y.w, 0), j = 0; while (j < l.length - 1 && (r -= l[j].w) > 0) j++; const card = C.make(f, l[j].c.id); if (card) { cd[card.grow] = g.monthIndex; C.stats.made++; C.stats.by[card.grow] = (C.stats.by[card.grow] || 0) + 1; E().queueCard(card); return; } l.splice(j, 1); }
  }
  Gr.parts.push({ install(A) { A.on('engage', month, { owner: 'growth-cards', when: on, order: 70 }); } }); Gr.reinstall();
})();
