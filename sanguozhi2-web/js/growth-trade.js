'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 商路（SG.Trade；design-v4/growth2/IMPLEMENTATION.md §6.5–6.7）
     特产、缺货与大热、行情、路途（陆 / 河 / 海）、商队、匪寨、商号、商路顾问、传闻。治世（SG.Growth）关着时不生效。
   状态
     city.gr.st 特产箱数 · .gl { 类: 行情跌幅 } · .cr { k 类, m 倍, l 余月, g 大热 } · .la 匪寨余月 · .lw 匪寨吃过败仗弱了几级 · .po [商号的主人]
     G.growth.van  [{ id, f, o 商官, a 出发城, b 目的城, src 产地, k, v, out, left, mon, risk, toll, q, cost, got, esc, rum }]
     G.growth.rum  玩家听到的传闻 [{ id, c, k, m, g, s 来源, l, t 真假, sure, lead }]（t 只在规则里用：rumours() 给画面的副本没有它）
     海上的船也在 van 里（w: 1，见 js/growth-sea.js）；城的编号 ≥ 1000 是外洋港，一律用 at(id) 取
     G.growth.src / trk  五个来源的可靠度（种子定）/ 对错记录
     F.hoard [{ o 产地, q }] 仓中的外邦货 · G.growth.home 玩家刚到家的货，等一句话：卖还是存（一个月不答就卖）
   公开
     hops(a, b) · passes(f, c) · why(f, c) · sees(f, c) · reach(f, a, open) · path(f, a, b, open) · price(o, c, k, v, f, cr) · loads(f, a) · load(c)
     at(id) 城或外洋港 · trip(f, a, b, L, cr, p, r) · goals(f, a, { only, open, rum, way: 'land' | 'sea' }) · advise(f) → { best, open, free, slots } · ways(f, trip) · send(f, o) · sendAuto(f) · vans(f)
     houseWhy(f, c) · houseBill(f, c) · houses(f) · hunt(gen, c) · huntWhy · rumours() · check(id) · settle(id, keep)
   ========================================================================== */
(function () {
  const SG = window.SG, Gr = SG && SG.Growth;
  if (!Gr || !Gr.N || !SG.Cost) return;
  const D = SG.GrowthData, N = Gr.N, T = N.trade, Q = N.rumour, G = () => SG.G, on = Gr.on, E = () => SG.Engage;
  const cl = (x, a, b) => (x < a ? a : x > b ? b : x), r1 = x => Math.round(x * 10) / 10, r2 = x => Math.round(x * 100) / 100, sum = (a, f) => { let s = 0; for (const x of a) s += f(x); return s; };
  const lerp = (a, x) => a[0] + (a[1] - a[0]) * x;
  const Trade = {}, info = Gr.info, at = id => (id >= 1000 ? (Trade.sea ? Trade.sea.over(id) : undefined) : G().cities[id]);
  Trade.at = at; Trade.pays = t => !!t && t.net >= T.minNet;   // 值不值得走：预计的净利够不够；不够的从不推荐
  const good = c => { const i = info(c); return { k: i.kind, v: i.value, name: i.good }; };
  Trade.good = good; Trade.KIND = D.KIND;

  // ================================================================ 路 --
  // 隔海的两城，近的有渡船，商队照走；远的（SALT）只有船去得
  const FERRY = 27; let hopG = null, hop = [], WAT = null, SALT = null;
  function fresh() { const g = G(); if (hopG === g) return; hopG = g; hop = []; caches.clear(); WAT = g.cities.map(() => []); const put = l => { for (const [a, b, u] of l) { const x = g.cityByKey(a), y = g.cityByKey(b); if (!x || !y) continue; const w = u / T.river; WAT[x.id].push([y.id, w]); WAT[y.id].push([x.id, w]); } }; put(D.RIVER); SALT = new Set(); for (const c of g.cities) for (const j of c.links) if (SG.linkIsSea(c.id, j)) { const p = SG.mapPos(c), q = SG.mapPos(g.cities[j]); if (Math.hypot(p.x - q.x, p.y - q.y) > FERRY) SALT.add(c.id * 4096 + j); } }
  // 两城相隔几条路（不论归谁）
  Trade.hops = function (a, b) { fresh(); if (a >= 1000 || b >= 1000) return a === b ? 0 : 12; let h = hop[a]; if (!h) { const C = G().cities; h = hop[a] = new Uint8Array(C.length).fill(250); h[a] = 0; let q = [a]; while (q.length) { const n = []; for (const i of q) for (const j of C[i].links) if (h[j] === 250) { h[j] = h[i] + 1; n.push(j); } q = n; } } return h[b]; };
  const K = (f, id) => Gr.knows(f, id);   // 知不知某门技艺（js/growth-learn.js）
  const pact = (f, o) => !!(E() && E().isOn() && E().pactOf(f, o, 'trade'));
  const bound = (f, o) => { const e = E(); return G().allied(f, o) || !!(e && e.isOn() && e.pactOf(f, o)); };
  const rel = (f, o) => (E() && E().isOn() ? E().rel(f, o) : 0);
  const safe = (f, o) => { const s = Gr.fac(f).safe; return !!(s && s[o] > G().monthIndex); };
  // 关着的原因：null = 可过
  Trade.why = function (f, c) { const o = c.owner; if (o < 0 || o === f || bound(f, o) || safe(f, o)) return null; if (E() && E().isOn() && E().atWar(f, o)) return 'war'; return rel(f, o) > T.block ? null : 'shut'; };
  Trade.passes = (f, c) => !Trade.why(f, c);
  Trade.pact = pact; Trade.bound = bound;
  const caches = new Map(); let hold = null;   // hold：一次计算之中不必反复核对缓存是否过期
  const during = (f, fn) => { if (hold && hold.f === f) return fn(); const was = hold; hold = null; hold = { f, r: cache(f) }; try { return fn(); } finally { hold = was; } };
  function cache(f) {
    if (hold && hold.f === f) return hold.r;
    fresh(); const g = G(), st = Gr.st(); let k = g.monthIndex + '|' + (st.rv || 0) + '|'; for (const c of g.cities) k += c.owner + (c.gr.la ? 'x' : ',') + (c.owner === f ? Gr.level(c, 'port') + (c.gr.po ? '' : '') : ''); for (const fa of g.factions) if (fa.alive && fa.id !== f) k += Trade.passes(f, { owner: fa.id }) ? 1 : 0; k += Gr.tech(f, 2) + (((Gr.fac(f) || {}).kn && Object.keys(Gr.fac(f).kn).length) || '');
    let r = caches.get(f); if (!r || r.k !== k) { r = { k, reach: new Map(), sees: null }; caches.set(f, r); } return r;
  }
  // 从 a 出发到各城：月数、几程、几处要缴路税、几处匪寨、从哪来（prev）与走法（way 0 陆 1 河；海路是另一趟船，见 Trade.sea）；open：当作处处可过、有船可乘
  Trade.reach = function (f, a, open) {
    const R = cache(f), key = a.id + (open ? 'o' : ''); let r = R.reach.get(key); if (r) return r;
    const C = G().cities, n = C.length, mon = new Float32Array(n).fill(99), hp = new Uint8Array(n), toll = new Uint8Array(n), lair = new Uint8Array(n), prev = new Int16Array(n).fill(-1), way = new Uint8Array(n), done = new Uint8Array(n), wet = new Uint8Array(n);
    const ship0 = open || Gr.level(a, 'port') >= T.slots[2], m = G().monthIndex % 12, cold = (m === 11 || m < 2) && !K(f, 'ondol'), NORTH = cold ? new Set(['hebei', 'northeast', 'steppe', 'north', 'west']) : null, all = (1 - .03 * Gr.tech(f, 2)) * (K(f, 'zhinan') ? .9 : 1), sp = all * (K(f, 'yizhan') ? .8 : 1), rv = K(f, 'zhinan') ? .9 : 1, ship = ship0; mon[a.id] = 0; const front = [a.id];
    while (front.length) {
      let i = 0; for (let j = 1; j < front.length; j++) if (mon[front[j]] < mon[front[i]]) i = j; const u = front[i]; front[i] = front[front.length - 1]; front.pop(); if (done[u]) continue; if (mon[u] > 5) break; done[u] = 1; const cu = C[u];
      if (!open && u !== a.id && !Trade.passes(f, cu)) continue; const w0 = cold && NORTH.has(info(cu).region) ? 1.25 : 1;
      const go = (v, w, k) => { if (mon[u] + w < mon[v] - 1e-6) { mon[v] = mon[u] + w; hp[v] = hp[u] + 1; wet[v] = wet[u] + (k ? 1 : 0); prev[v] = u; way[v] = k; const o = C[v].owner; toll[v] = toll[u] + (o >= 0 && o !== f && !bound(f, o) ? 1 : 0); lair[v] = lair[u] + (C[v].gr.la ? 1 : 0); front.push(v); } };
      for (const v of cu.links) if (!SALT.has(u * 4096 + v)) go(v, T.road * sp * w0, 0); if (ship) for (const [v, w] of WAT[u]) go(v, w * w0 * rv, 1);
    }
    r = { mon, hop: hp, wet, toll, lair, prev, way }; R.reach.set(key, r); return r;
  };
  // 一程一程：[{ a, b, way, why: null | 'shut' | 'war' | 'lair' | 'port' }]
  Trade.path = function (f, a, b, open) { const r = Trade.reach(f, a, open), out = []; let u = b.id, port = Gr.level(a, 'port') >= T.slots[2]; for (let i = 0; i < 60 && u !== a.id && u >= 0; i++) { const p = r.prev[u]; if (p < 0) return []; const c = G().cities[u], w = Trade.why(f, c); out.unshift({ a: p, b: u, way: r.way[u], why: w || (r.way[u] && !port ? 'port' : c.gr.la ? 'lair' : null) }); u = p; } return out; };
  // 行情看得见的城：自己的、有商号的、有约之邦的、离自己三条路以内的
  Trade.sees = function (f, c) {
    if (c.id >= 1000) return !!Trade.sea && Trade.sea.sees(f);
    const R = cache(f); if (!R.sees) { const g = G(), s = R.sees = new Uint8Array(g.cities.length); let q = g.citiesOf(f).map(x => x.id); for (const i of q) s[i] = 1; const far = SG.Items && SG.Items.scout ? g.generalsOf(f).reduce((m, x) => Math.max(m, SG.Items.scout(x)), 0) : 0; for (let h = 0; h < T.info + (K(f, 'yiguan') ? 1 : 0) + far; h++) { const n = []; for (const i of q) for (const j of g.cities[i].links) if (!s[j]) { s[j] = 1; n.push(j); } q = n; } for (const x of g.cities) if (x.owner >= 0 && x.owner !== f && bound(f, x.owner)) s[x.id] = 1; }
    return !!R.sees[c.id] || !!(c.gr.po && c.gr.po.includes(f));
  };

  // ================================================================ 价 --
  Trade.glut = (c, k) => (c.gr.gl && c.gr.gl[k]) || 0;
  const addGlut = (c, k, v, f) => { v *= glutK(f); const o = c.gr.gl || (c.gr.gl = {}); o[k] = r2(Math.min(T.glut[2], (o[k] || 0) + v)); };
  // 一箱货的价，拆成四段：底价 × 远近 × 需求 × 近来卖过多少（画面照列）
  const own0 = f => { const h = hold && hold.f === f ? hold : null; if (h && h.own) return h.own; const x = (1 + N.learn.school[2] * Gr.tech(f, 2) + N.learn.school[1] * Gr.tech(f, 1)) * (1 + Gr.perk(f, 'trade')) * Gr.yieldOf(f); if (h) h.own = x; return x; };
  // 隔着几条路（价钱看它）：海上照航程折算，取大的一个
  const far = Trade.far = (o, c) => 1 + T.distance[0] * Math.min(T.distance[1], Math.max(o.id >= 1000 || c.id >= 1000 ? 0 : Trade.hops(o.id, c.id), Trade.sea ? Trade.sea.steps(o, c) : 0));
  // 技艺让哪些货更值钱
  const goodK = (f, k, o, c) => (k === 'cloth' ? (K(f, 'lingji') ? 1.12 : 1) : k === 'ware' ? (K(f, 'qingci') ? 1.12 : 1) * (K(f, 'nanci') && info(o).culture !== info(c).culture ? 1.2 : 1) : (k === 'food' || k === 'metal') && K(f, 'yantie') ? 1.08 : 1);
  Trade.priceParts = function (o, c, k, v, f, cr) {
    const base = T.value[v], way = far(o, c), hit = cr && cr.k === k, need = hit ? cr.m : info(c).kind === k ? T.home : T.plain, sold = 1 - Trade.glut(c, k);
    const own = own0(f) * goodK(f, k, o, c) * (c.gr.po && c.gr.po.includes(f) ? 1 + T.house[3] : 1);
    return { base, far: way, need, sold, own, hit: !!hit, price: base * way * need * sold * own };
  };
  Trade.price = (o, c, k, v, f, cr) => T.value[v] * far(o, c) * (cr && cr.k === k ? cr.m : info(c).kind === k ? T.home : T.plain) * (1 - Trade.glut(c, k)) * own0(f) * goodK(f, k, o, c) * (c.gr.po && c.gr.po.includes(f) ? 1 + T.house[3] : 1);
  const glutK = f => (K(f, 'liutong') ? .25 : K(f, 'quanqi') ? .5 : 1), escortGold = f => T.escort[0] * (K(f, 'hushang') ? .5 : 1);
  Trade.escortGold = escortGold; const wetK = f => (K(f, 'jianghai') ? 1 : K(f, 'louchuan') ? .5 : 0);
  const bulk = Trade.bulk = (q, y, f) => q * y * (1 - q * T.glut[0] * glutK(f) / 2);

  // ================================================================ 商队 --
  Trade.load = c => { const l = T.load, p = Gr.level(c, 'port'); return Math.round((K(c.owner, 'duliang') ? 1.1 : 1) * (l[0] + l[1] * (Gr.level(c, 'market') - 1) + (p > 1 ? l[2] * (p - 1) : 0) + (c.gr.call === 'emporium' || c.gr.call === 'harbour' ? l[3] : 0))); };
  Trade.vans = f => (Gr.st().van || []).filter(v => f === undefined || v.f === f);
  const usedBy = c => Trade.vans(c.owner).filter(v => v.a === c.id).length;
  Trade.free = c => Gr.slots(c) - usedBy(c);
  Trade.merchants = f => { const busy = new Set(Trade.vans(f).map(v => v.o)); return G().generalsOf(f).filter(x => !x.dead && Gr.job(x) === 'mer' && !busy.has(x.id)); };
  const skill = x => (x ? 1 + (Gr.civ(x, 'intel') + Gr.civ(x, 'pol') - 120) / 600 : 1); Trade.skill = skill;
  // 可装的货：本城特产；三条路以内己方城的特产（≥12 箱）；仓中外邦货
  Trade.loads = function (f, a) {
    const q = Trade.load(a), s = good(a), out = [{ k: s.k, v: s.v, src: a.id, from: a.id, q, own: Math.min(q, Math.floor(a.gr.st || 0)) }];
    for (const c of G().citiesOf(f)) if (c !== a && info(c).kind !== s.k && c.gr.st >= 12 && Trade.hops(c.id, a.id) <= T.keep[2]) { const x = good(c), n = Math.min(q, Math.floor(c.gr.st)); out.push({ k: x.k, v: x.v, src: c.id, from: c.id, q: n, own: n }); }
    for (const h of Gr.fac(f).hoard || []) if (h.q >= 10) { const o = at(h.o), x = good(o), n = Math.min(q, Math.floor(h.q)); out.push({ k: x.k, v: x.v, src: h.o, from: -1, q: n, own: n }); }
    return out;
  };
  // 一趟：cr = 相信那边缺什么；p = 有几分把握
  Trade.trip = function (f, a, b, L, cr, p, r) {
    const mon = Math.max(1, Math.ceil(r.mon[b.id] - 1e-6)), o = at(L.src), q = L.q, sell = x => bulk(q, Trade.price(o, b, L.k, L.v, f, x), f), rev = p >= 1 || !cr ? sell(cr) : p * sell(cr) + (1 - p) * sell(null);
    const s = good(b), q2 = q * .75, y2 = Trade.price(b, a, s.k, s.v, f, a.gr.cr), back = Math.max(0, bulk(q2, y2, f) - q2 * T.value[s.v] * 1.04);
    const risk = cl((T.risk[0] * (r.hop[b.id] - r.wet[b.id] * wetK(f)) + T.risk[1] * r.lair[b.id]) * 2 * (1 - .05 * Gr.tech(f, 2)), 0, .6), toll = K(f, 'zhubi') ? 0 : Math.min(.5, T.toll * r.toll[b.id]), cost = Math.round((q - L.own) * T.value[L.v] * 1.04 + T.wages);
    const net = (rev * (1 - toll) + back) * (1 - risk * T.risk[2]) - cost - L.own * T.value[L.v] * (L.from < 0 ? .8 : .3);
    return { a: a.id, b: b.id, L, q, mon, risk, toll, lair: r.lair[b.id], cost, rev: Math.round(rev), back: Math.round(back), net: Math.round(net), v: net / (2 * mon), cr: cr && cr.k === L.k ? cr : null };
  };
  Trade.escortWorth = t => (t.sea ? t.sea.g === 1 : t.risk * T.risk[2] * (t.rev + t.back) * (1 - T.escort[1]) > T.escort[0]);
  // 从 a 出发的每一趟；only：只看某个目的城；rum：把这条传闻当真（p = 把握）
  Trade.goals = (f, a, o) => during(f, () => goals(f, a, o || {}));
  function goals(f, a, o) {
    const r = Trade.reach(f, a, o.open), C = G().cities, out = [], gold = Gr.fac(f).gold;
    if (Trade.sea && o.way !== 'land') Trade.sea.goals(f, a, o, out); if (o.way === 'sea' || (o.only && o.only.id >= 1000)) return out;
    for (const L of o.loads || Trade.loads(f, a)) for (const b of o.only ? [o.only] : C) {
      const mon = r.mon[b.id]; if (b === a || mon > 4.6 || (!o.open && !Trade.passes(f, b)) || (b.owner === f && r.hop[b.id] < 2 && !o.only)) continue;
      const see = Trade.sees(f, b), cr = see && b.gr.cr && b.gr.cr.l >= Math.ceil(mon) ? b.gr.cr : null, t = Trade.trip(f, a, b, L, o.rum && o.rum.c === b.id ? { k: o.rum.k, m: o.rum.m * Q.first, l: o.rum.l, g: o.rum.g } : cr, o.p === undefined ? 1 : o.p, r);
      t.see = see; if (!o.only && (t.net < T.minNet || t.cost > gold * .6)) continue; out.push(t);
    }
    return out;
  }
  // ================================================================ 顾问 --
  // 只照今天看得见的价；传闻列出来、不算进去
  Trade.advise = f => during(f, () => advise(f));
  function advise(f) {
    const cs = G().citiesOf(f), start = cs.filter(c => Trade.free(c) > 0), all = [], away = {}; for (const v of Trade.vans(f)) if (v.out) away[v.b + ':' + v.k] = (away[v.b + ':' + v.k] || 0) + 1;
    for (const a of start) for (const t of Trade.goals(f, a)) { t.going = away[t.b + ':' + t.L.k] || 0; all.push(t); }
    all.sort((x, y) => y.v - x.v || x.b - y.b); const best = [], open = []; const nA = {}, seen = new Set();
    for (const t of all) { if (seen.has(t.b) || (nA[t.a] || 0) >= 2) continue; best.push(t); seen.add(t.b); nA[t.a] = (nA[t.a] || 0) + 1; if (best.length >= 3) break; }
    // 值得打通：当作处处可过再算一遍，强出两成半以上的
    const now = {}; for (const t of all) now[t.b] = Math.max(now[t.b] || 0, t.v); const l = []; for (const a of start.slice().sort((x, y) => Trade.load(y) - Trade.load(x)).slice(0, 4)) for (const t of Trade.goals(f, a, { open: 1 })) if (t.v > (now[t.b] || 0) * 1.25 && t.v > (best[0] ? best[0].v * .7 : 0)) l.push(t);
    l.sort((x, y) => y.v - x.v); const s2 = new Set(); for (const t of l) { if (s2.has(t.b)) continue; const legs = Trade.legs(f, t, 1); if (!legs.some(x => x.why)) continue; t.open = 1; t.legs = legs; s2.add(t.b); open.push(t); if (open.length >= 2) break; }
    return { best, open, free: Trade.merchants(f).length, slots: sum(cs, Gr.slots), used: Trade.vans(f).length, start: start.length };
  }
  // 一趟（陆路或海路）的一程一程
  Trade.legs = (f, t, open) => (t.sea ? Trade.sea.path(f, at(t.a), at(t.b), open ? t.sea : null) : Trade.path(f, at(t.a), at(t.b), open));
  // 一段不通的路，有哪些办法 → [{ k, f 对方, city, sub, why }]
  Trade.ways = function (f, t) {
    const leg = t.legs.find(x => x.why), out = []; if (!leg) return out; const c = at(leg.b), o = c.owner, e = E();
    if (leg.why === 'port') out.push({ k: 'port', city: t.a });
    if (leg.why === 'shut') { out.push({ k: 'gift', f: o, rel: rel(f, o), to: rel(f, o) + 12 }); out.push({ k: 'pact', f: o, why: rel(f, o) < T.houseRel ? '交情还不够' : null }); }
    if (leg.why === 'war') out.push({ k: 'truce', f: o });
    if (leg.why === 'lair') { out.push({ k: 'hunt', city: c.id, why: Trade.huntWhy(f, c) }); out.push({ k: 'escort' }); }
    const g = Trade.goals(f, at(t.a), { only: at(t.b), loads: [t.L] }).sort((x, y) => y.v - x.v)[0]; if (g) out.push({ k: 'around', trip: g }); void e; return out;
  };

  // ================================================================ 上路 --
  // o = { a, b, L, gen, escort, rum }（a b 是城的编号，L 出自 loads）；走海再加 sea: { k 船, g 护送, gen 随船的武将 }
  Trade.sendWhy = function (f, o) {
    const g = G(), a = g.cities[o.a], b = at(o.b); if (!a || a.owner !== f) return '不是自己的城'; if (Trade.free(a) <= 0) return `${a.name}的商队都在路上`;
    if (!(o.gen || Trade.merchants(f)[0])) return Trade.vans(f).length ? '商官都在路上' : '还没有商官'; if (o.sea) { const S = Trade.sea; if (!S.kinds(f, a).includes(o.sea.k)) return S.Z.ship[o.sea.k].port > 1 ? '需二级港口' : '此城没有水路'; if (!S.route(a.id, b.id) || !Trade.passes(f, b) || S.months(f, a.id, b.id, o.sea.k) > S.Z.max) return '海路不通'; if (o.sea.g === 2 && !S.mates(f, a).includes(o.sea.gen)) return '这位武将走不开'; const n = S.trip(f, a, b, o.L, null, 1, o.sea).cost; return Gr.fac(f).gold < n ? `金不足（需 ${n}）` : null; } const r = Trade.reach(f, a); if (r.mon[b.id] > 5 || !Trade.passes(f, b)) return '路途不通'; const t = Trade.goals(f, a, { only: b, loads: [o.L], way: 'land' })[0]; if (!t) return '路途不通'; if (Gr.fac(f).gold < t.cost + (o.escort ? escortGold(f) : 0)) return `金不足（需 ${t.cost + (o.escort ? escortGold(f) : 0)}）`; return null;
  };
  Trade.send = function (f, o) {
    const why = Trade.sendWhy(f, o); if (why) return { ok: false, why }; const g = G(), st = Gr.st(), F = Gr.fac(f), a = g.cities[o.a], b = at(o.b), L0 = Trade.loads(f, a).find(x => x.src === o.L.src && x.from === o.L.from) || o.L, cr0 = Trade.sees(f, b) ? b.gr.cr : null, t = o.sea ? Trade.sea.trip(f, a, b, L0, cr0, 1, o.sea) : Trade.trip(f, a, b, L0, cr0, 1, Trade.reach(f, a)), L = t.L;
    const gen = o.gen || Trade.merchants(f).sort((x, y) => skill(y) - skill(x) || x.id - y.id)[0], esc = o.escort && !o.sea ? 1 : 0; F.gold -= t.cost + (esc ? escortGold(f) : 0);
    if (L.from < 0) { const h = F.hoard.find(x => x.o === L.src); h.q = r1(h.q - L.own); if (h.q < 3) F.hoard = F.hoard.filter(x => x !== h); if (!F.hoard.length) delete F.hoard; } else { const c = g.cities[L.from]; c.gr.st = r1(c.gr.st - L.own); }
    const v = { id: st.vid = (st.vid || 0) + 1, f, o: gen.id, a: a.id, b: b.id, src: L.src, k: L.k, v: L.v, out: 1, left: t.mon, mon: t.mon, risk: r2(t.risk * (esc ? T.escort[1] : 1)), toll: r2(t.toll), q: L.q, cost: t.cost + (esc ? escortGold(f) : 0), got: 0, esc };
    if (o.rum) v.rum = o.rum; else if (f === g.player) { const u = (st.rum || []).find(x => x.c === b.id && x.k === L.k && !x.lead); if (u && !Trade.sees(f, b)) v.rum = u.id; }
    if (o.sea) Trade.sea.board(f, v, t, o.sea.gen); if (Trade.sees(f, b)) v.see = 1; (st.van || (st.van = [])).push(v); Gr.stat(f, 'sent'); if (SG.Events) SG.Events.emit('growth:van', v); return { ok: true, van: v, trip: t };
  };
  // 顾问替你派（电脑诸侯、以及玩家让商官自行上路时）；noise：电脑看走眼的程度
  Trade.sendAuto = function (f, noise) {
    const g = G(), me = f === g.player, k = Gr.rng('sendauto', f); let n = 0; const M = Trade.merchants(f); if (!M.length) return 0; const going = {}; for (const v of Trade.vans(f)) if (v.out) going[v.b + ':' + v.k] = (going[v.b + ':' + v.k] || 0) + v.q;
    for (const x of M.sort((p, q) => skill(q) - skill(p) || p.id - q.id)) {
      if (Gr.fac(f).gold < (me ? 80 : 120)) break; const from = g.citiesOf(f).filter(c => Trade.free(c) > 0).sort((p, q) => q.gr.st * T.value[info(q).value] - p.gr.st * T.value[info(p).value]).slice(0, 2); if (!from.length) break; let e = null, bw = 0;
      for (const a of from) for (const t of Trade.goals(f, a)) { const w = t.v * (1 - (going[t.b + ':' + t.L.k] || 0) * T.glut[0] * .9) * (noise ? 1 + (k.next() - .5) * noise : 1); if (!e || w > bw) { e = t; bw = w; } }
      if (!e) break; const r = Trade.send(f, { a: e.a, b: e.b, L: e.L, gen: x, escort: Trade.escortWorth(e), sea: e.sea ? { k: e.sea.k, g: e.sea.g } : null }); if (!r.ok) break; n++; going[e.b + ':' + e.L.k] = (going[e.b + ':' + e.L.k] || 0) + e.q;
    }
    return n;
  };
  // 仓：外邦货留着等人缺
  Trade.room = f => { const F = Gr.fac(f); return { used: Math.round(sum(F.hoard || [], h => h.q)), all: T.keep[0] + T.keep[1] * sum(G().citiesOf(f), c => Gr.level(c, 'market') - 1) }; };
  Trade.homeOffers = () => (Gr.st().home || []).map(h => Object.assign({ gold: Math.round(homeGold(h)) }, h));
  function homeGold(h) { const g = G(), a = g.cities[h.a], b = at(h.o), s = good(b); return bulk(h.q, Trade.price(b, a, s.k, s.v, h.f, a.gr.cr), h.f) * h.sk; }
  Trade.settle = function (id, keep) {
    const st = Gr.st(), h = (st.home || []).find(x => x.id === id); if (!h) return { ok: false, why: '这批货已经处置了' }; const F = Gr.fac(h.f), b = at(h.o), s = good(b); let n = 0;
    if (keep) { const r = Trade.room(h.f); if (r.used + h.q > r.all) return { ok: false, why: '仓里放不下了' }; const l = F.hoard || (F.hoard = []), x = l.find(y => y.o === h.o); if (x) x.q = r1(x.q + h.q); else l.push({ o: h.o, q: h.q }); }
    else { n = Math.round(homeGold(h)); F.gold += n; addGlut(G().cities[h.a], s.k, h.q * T.glut[0], h.f); gain(h.f, n); }
    st.home = st.home.filter(x => x !== h); if (!st.home.length) delete st.home; return { ok: true, gold: n };
  };
  Trade.hoardPrice = function (h) { const g = G(), f = g.player, b = at(h.o), s = good(b); let e = null; for (const c of g.citiesOf(f)) { const n = bulk(h.q, Trade.price(b, c, s.k, s.v, f, c.gr.cr), f); if (!e || n > e.gold) e = { gold: Math.round(n), city: c }; } return e; };
  Trade.sellHoard = function (o) { const F = Gr.fac(G().player), h = (F.hoard || []).find(x => x.o === o); if (!h) return { ok: false }; const v = Trade.hoardPrice(h); F.gold += v.gold; addGlut(v.city, good(at(o)).k, h.q * T.glut[0], G().player); gain(G().player, v.gold); F.hoard = F.hoard.filter(x => x !== h); if (!F.hoard.length) delete F.hoard; return { ok: true, gold: v.gold }; };
  // 商路所得（大业里「富甲天下」与统计都看它）
  function gain(f, n) { const F = Gr.fac(f); F.profit = Math.round((F.profit || 0) + n); F.ty = Math.round((F.ty || 0) + n); if (E() && E().cnt && E().isOn()) E().cnt(f, 'tradeProfit', Math.round(n)); }

  // ================================================================ 商号 --
  Trade.houses = f => G().cities.filter(c => c.gr.po && c.gr.po.includes(f));
  Trade.houseWhy = function (f, c) { if (c.owner < 0) return '空城，没有生意可做'; if (c.owner === f) return '自己的城不用设商号'; const p = c.gr.po || []; if (p.includes(f)) return '已有商号'; if (p.length >= T.house[4]) return '城里的铺面已满'; if (Trade.houses(f).length >= T.house[5]) return `至多 ${T.house[5]} 家`; if (rel(f, c.owner) < T.houseRel && !bound(f, c.owner)) return '交情还不够'; return null; };
  Trade.houseBill = function (f, c) { const g = G(), home = g.citiesOf(f).slice().sort((a, b) => Trade.hops(a.id, c.id) - Trade.hops(b.id, c.id))[0]; return SG.Cost.plain(home, { gold: T.house[0], wood: T.house[1] }, { title: '商号', blocked: Trade.houseWhy(f, c) || undefined, run: () => { (c.gr.po || (c.gr.po = [])).push(f); if (E() && E().isOn()) E().addRel(f, c.owner, 3); if (SG.Events) SG.Events.emit('growth:house', f, c); return { city: c.id }; } }); };
  const houseGold = f => T.house[2] * (1 + .06 * Gr.tech(f, 2)) * (1 + Gr.perk(f, 'trade')) * (K(f, 'hanghui') ? 1.25 : 1);
  Trade.houseGold = houseGold;
  Gr.tradeIncome = function (f) { let n = 0, guests = 0, p = 0; for (const c of G().cities) { const l = c.gr.po; if (!l) continue; if (l.includes(f)) n++; if (c.owner === f) guests += l.length; } for (const fa of G().factions) if (fa.alive && fa.id !== f && pact(f, fa.id)) p++; return { houses: Math.round(n * houseGold(f) + guests * T.house[2] * .5), pacts: p * N.deal.tradeGold }; };
  Gr.pact = (a, b) => bound(a, b); Gr.pactCount = f => { let n = 0; for (const fa of G().factions) if (fa.alive && fa.id !== f && bound(f, fa.id)) n++; return n; };

  // ================================================================ 匪寨 --
  const HUNT = 4000;
  Trade.huntWhy = function (f, c, gen) { if (!c.gr.la) return '这里没有匪寨'; const near = x => x.city === c.id && c.owner === f || c.links.includes(x.city), l = G().generalsOf(f).filter(x => !x.dead && !x.moved && near(x) && (!x.away || x.away.until <= G().monthIndex)); if (gen ? !l.includes(gen) : !l.length) return '近旁没有空闲的武将'; const w = gen ? [gen] : l; return w.some(x => x.troops >= HUNT) ? null : `需带兵 ${HUNT} 以上`; };
  Trade.hunters = (f, c) => G().generalsOf(f).filter(x => !Trade.huntWhy(f, c, x)).sort((a, b) => b.war - a.war);
  Trade.hunt = function (gen, c) {
    const f = gen.faction, w = Trade.huntWhy(f, c, gen); if (w) return { ok: false, why: w }; const lost = K(f, 'shuijun') ? 0 : Math.round(gen.troops * .015); gen.troops -= lost; gen.moved = true; Trade.broken(f, c, 80); if (Gr.exp) Gr.exp(gen, 'lair'); return { ok: true, lost, gold: 80 };
  };
  // 寨子破了之后的事（派人去剿与亲自上山 js/growth-lair.js 都走这里）
  Trade.broken = function (f, c, gold, fame) {
    delete c.gr.la; delete c.gr.lw; Gr.st().rv = (Gr.st().rv || 0) + 1; Gr.fac(f).gold += gold;
    if (E() && E().isOn()) { E().addPrestige(f, 6 + (fame || 0), 'lair'); if (c.owner >= 0 && c.owner !== f) E().addRel(f, c.owner, 8); } Gr.star(f, N.star.lair, 1, 'lair', c); Gr.stat(f, 'lairs');
  };

  // ================================================================ 传闻 --
  Trade.SOURCES = ['boat', 'tavern', 'monk', 'pedlar', 'soldier'];
  function rumMonth(g, st) {
    const f = g.player, cs = g.citiesOf(f); if (!cs.length) { delete st.rum; return; } const k = Gr.rng('rumour'); let l = (st.rum || []).filter(r => --r.l > 0);
    let n = Q.perMonth * Math.min(1.6, g.cities.length / 38); const far = g.cities.filter(c => !Trade.sees(f, c) && Trade.hops(cs[0].id, c.id) < 26), mine = new Set(cs.map(c => info(c).kind)); for (const h of Gr.fac(f).hoard || []) mine.add(info(at(h.o)).kind);
    while (n > 0 && k.next() < n) {
      n--; const s = k.int(5), yes = k.next() < st.src[s], suit = k.next() < Q.suits, id = st.rid = (st.rid || 0) + 1;
      if (k.next() < Q.lead) { const kind = k.next() < .5 ? 'tre' : 'gen', c = (kind === 'gen' ? g.cities.filter(x => cs.some(y => Trade.hops(y.id, x.id) <= 6)) : far)[0] && k.pick(kind === 'gen' ? g.cities.filter(x => cs.some(y => Trade.hops(y.id, x.id) <= 6)) : far); if (c) l.push({ id, c: c.id, lead: kind, s, l: Math.round(lerp(Q.life, k.next())), t: yes ? 1 : 0 }); continue; }
      if (yes) { const r = far.filter(c => c.gr.cr && c.gr.cr.l > 4 && !l.some(x => x.c === c.id)).map(c => ({ c, w: (c.gr.cr.g ? 1 : 0) + (suit && mine.has(c.gr.cr.k) ? 2 : 0) + k.next() * .5 })).sort((a, b) => b.w - a.w)[0]; if (r) { const cr = r.c.gr.cr; l.push({ id, c: r.c.id, k: cr.k, m: r1(cr.m), g: cr.g, s, l: Math.round(Math.min(cr.l, lerp(Q.life, k.next()))), t: 1 }); } }
      else { const c = far.length && k.pick(far); if (c && !l.some(x => x.c === c.id)) { const gr = k.next() < .3 ? 1 : 0; let kd = other(c, k); if (suit && mine.size) { const m = [...mine].filter(x => x !== info(c).kind); if (m.length) kd = k.pick(m); } l.push({ id, c: c.id, k: kd, m: r1(lerp(gr ? T.great : T.crave, k.next())), g: gr, s, l: Math.round(lerp(Q.life, k.next())), t: 0 }); } }
    }
    if (l.length > 9) l = l.slice(-9); if (l.length) st.rum = l; else delete st.rum;
  }
  const other = (c, k) => { const x = k.int(8); return x === info(c).kind ? (x + 1 + k.int(6)) % 8 : x; };
  // 画面用：没有 t
  Trade.rumours = () => (Gr.st().rum || []).map(r => { const o = Object.assign({}, r); delete o.t; if (!r.sure) delete o.sure; o.track = Gr.st().trk[r.s].slice(); return o; });
  const mark = (r, ok) => { Gr.st().trk[r.s][ok ? 0 : 1]++; };
  // 派人打听：四十金，答案一定准；线索查实便有所得
  Trade.check = function (id) {
    const st = Gr.st(), r = (st.rum || []).find(x => x.id === id), F = Gr.fac(G().player); if (!r) return { ok: false, why: '这条传闻已经过去了' }; if (r.sure) return { ok: false, why: '已经打听过了' }; if (F.gold < Q.check[0]) return { ok: false, why: `金不足（需 ${Q.check[0]}）` };
    F.gold -= Q.check[0]; mark(r, !!r.t); const res = { ok: true, real: !!r.t, left: r.t && !r.lead ? G().cities[r.c].gr.cr ? G().cities[r.c].gr.cr.l : 0 : 0 }; if (r.t && !r.lead) { if (res.left) { r.sure = 1; r.l = res.left; } else { res.real = false; } }
    if (r.lead && r.t) { if (r.lead === 'tre') { F.tre = (F.tre || 0) + 1; res.gift = 'tre'; } else { const g = G(), y = g.generals.filter(x => SG.isFree(x) && !x.dead && Trade.hops(x.city, r.c) <= 4).sort((a, b) => (b.war + b.intel + b.pol) - (a.war + a.intel + a.pol))[0], at = y && g.placeFor(g.player, g.ruler(g.player).city); if (y && at) { if (y.hidden) y.hidden = false; y.faction = g.player; y.city = at.id; y.loyalty = 72; y.training = 40; y.moved = true; res.gift = 'gen'; res.gen = y.id; } else { F.tre = (F.tre || 0) + 1; res.gift = 'tre'; } } }
    if (!r.sure) { st.rum = st.rum.filter(x => x !== r); if (!st.rum.length) delete st.rum; } return res;
  };

  // ================================================================ 月末 --
  function market(ctx) {
    const g = ctx.g, st = g.growth, k = Gr.rng('market'), k38 = g.cities.length / 38;
    for (const c of g.cities) {
      const q = c.gr; if (q.gl) { for (const x in q.gl) { q.gl[x] = r2(q.gl[x] * T.glut[1]); if (q.gl[x] < .02) delete q.gl[x]; } if (!Object.keys(q.gl).length) delete q.gl; }
      if (q.la && --q.la <= 0) { delete q.la; delete q.lw; }
      if (q.cr) { if (--q.cr.l <= 0) delete q.cr; else if (k.next() < .1) addGlut(c, q.cr.k, .14); }
      else { const x = k.next(), gr = T.great; if (x < T.craveP) q.cr = { k: other(c, k), m: r2(lerp(T.crave, k.next())), l: T.craveLen[0] + k.int(T.craveLen[1] - T.craveLen[0]), g: 0 }; else if (x < T.craveP + gr[4]) q.cr = { k: other(c, k), m: r2(lerp(gr, k.next())), l: gr[2] + k.int(gr[3] - gr[2] + 1), g: 1, r: k.int(4) }; }
      if (c.owner >= 0) { const top = T.store[0] + T.store[1] * (Gr.level(c, 'market') - 1) + (K(c.owner, 'dizhan') ? 12 : 0), cloth = info(c).kind === 'cloth'; q.st = r1(Math.min(top, (q.st || 0) + (cloth && K(c.owner, 'sangma') ? 1 : 0) + (cloth && K(c.owner, 'canfang') ? 2 : 1) * (N.build.crates[0] + c.industry / N.build.crates[1] + N.build.crates[2] * (Gr.level(c, 'market') - 1) * Gr.fit(c, 'emporium')))); }
      if (q.po) { q.po = q.po.filter(f => g.factions[f].alive && c.owner >= 0 && c.owner !== f && rel(f, c.owner) >= -35); if (!q.po.length) delete q.po; }
    }
    if (k.next() < T.lairs[0] * k38) { const c = k.pick(g.cities); if (!c.gr.la) { c.gr.la = T.lairs[1]; st.rv = (st.rv || 0) + 1; } }
    if (g.playerFaction && g.playerFaction.alive) rumMonth(g, st); else delete st.rum;
  }
  function vansMonth(ctx) {
    const g = ctx.g, st = g.growth, rep = ctx.growth ? (ctx.growth.trade = []) : null, me = g.player, S = Trade.sea;
    for (const h of (st.home || []).slice()) if (--h.w <= 0) { const n = Trade.settle(h.id, false); if (rep) rep.push(['sold', h.a, h.o, Math.round(n.gold)]); }
    for (const fa of g.factions) if (fa.alive && Gr.fac(fa.id)) { const p = Gr.tradeIncome(fa.id).houses; if (p) gain(fa.id, p); }
    if (!st.van) return;
    for (const v of st.van) {
      const f = v.f, F = Gr.fac(f); if (!g.factions[f].alive || !F || (v.w && !S)) { v.done = 1; continue; } if (--v.left > 0) continue;
      // 船：先看有没有遇上海寇。玩家的船停在那里等一句话（一个月不答，商官照最合算的办）
      if (v.w) { if (!v.hit) { const h = S.strike(v); if (h) v.hit = { h, n: Math.max(1, S.level(h)) }; } if (v.hit) { const ask = f === me && !v.hit.ask && !(E() && typeof E().autoAnswer === 'function'); if (ask) { v.hit.ask = 1; v.left = 0; if (rep) rep.push(['raid', v.b, v.hit.h, v.id]); continue; } const r = S.resolve(v); if (rep && f === me) rep.push(['raided', v.b, r.h, r.id, r.ok ? 1 : 0, r.lost]); } }
      Trade.arrive(v, rep);
    }
    Trade.sweepVans();
    // 玩家让商官自行上路
    if (g.playerFaction && g.playerFaction.alive && Gr.fac(me).au && Gr.fac(me).au.trade) Trade.sendAuto(me);
  }
  Trade.sweepVans = () => { const st = Gr.st(); if (st.van) { st.van = st.van.filter(v => !v.done); if (!st.van.length) delete st.van; } };
  // 到了：去程卖货、买回头货；回程到家
  Trade.arrive = function (v, rep) {
    const g = G(), st = g.growth, me = g.player, f = v.f, F = Gr.fac(f), a = at(v.a), b = at(v.b), x = g.generals[v.o];
    {
      const k = Gr.rng('van', v.id), lost = v.w ? (v.keep === undefined ? 1 : v.keep) : k.next() < v.risk / 2 ? 1 - T.risk[2] : 1, mine = rep && f === me, sk = x && !x.dead && x.faction === f ? skill(x) : 1; if (lost < 1 && !v.w) Gr.stat(f, 'lost'); delete v.keep;
      if (v.out) {
        v.out = 0; v.left = v.mon; const cr = b.gr.cr, hit = !!(cr && cr.k === v.k), p = Trade.price(at(v.src), b, v.k, v.v, f, cr) * (hit && !v.see ? Q.first : 1), n = Math.round(bulk(v.q, p, f) * lost * sk * (1 - v.toll)); F.gold += n; v.got = n; addGlut(b, v.k, v.q * T.glut[0], f);
        if (f === me && v.rum) { const r = (st.rum || []).find(y => y.id === v.rum); if (r) { if (!r.sure) mark(r, hit); st.rum = st.rum.filter(y => y !== r); if (!st.rum.length) delete st.rum; } delete v.rum; }
        if (hit) { Gr.star(f, cr.g ? N.star.great : N.star.crave, 0, 'crave', b.over ? null : b); if (E() && E().isOn()) E().addPrestige(f, cr.g ? 8 : 3, 'trade'); if (--cr.l <= 0) delete b.gr.cr; if (b.owner === f && b.order < 97) b.order += 3; if (cr.g && Gr.exp && x) Gr.exp(x, 'crave'); Gr.stat(f, 'crave'); }
        if (b.owner >= 0 && b.owner !== f) { const H = Gr.fac(b.owner); if (H) H.gold += Math.round(n * .04); if (E() && E().isOn()) E().addRel(f, b.owner, hit ? 3 : 1); if (Gr.wishLoad && lost === 1) Gr.wishLoad(f, b.owner, v.k); }
        const s = good(b), q2 = r1(v.q * .75 * lost); v.buy = Math.round(q2 * T.value[s.v] * 1.04); v.q2 = q2; F.gold = Math.max(0, F.gold - v.buy); F.goods = s.k; if (mine) rep.push(['out', v.b, v.k, n, hit ? cr.g ? 2 : 1 : 0, lost < 1 ? 1 : 0, v.o]);
      } else {
        v.done = 1; const s = good(b), q = r1(v.q2 * lost); gain(f, v.got - v.buy - v.cost); Gr.stat(f, 'trips'); if (E() && E().isOn()) { E().cnt(f, 'caravans'); if (info(b).culture !== info(a).culture) E().cnt(f, 'caravansForeign'); } if (x && Gr.exp) Gr.exp(x, 'trip', 2 * v.mon);
        const home = a.owner === f ? a : g.citiesOf(f)[0]; if (!home || q < 1) { if (mine && v.w) rep.push(['back', v.b, s.k, v.got - v.buy - v.cost, 0, 1, v.o]); return; }
        if (f === me && !(F.au && F.au.sell)) { (st.home || (st.home = [])).push({ id: v.id, f, a: home.id, o: b.id, q, sk: r2(sk), w: 2 }); rep && rep.push(['home', v.b, s.k, v.got - v.buy - v.cost, 0, lost < 1 ? 1 : 0, v.o, v.id]); }
        else { const n = Math.round(bulk(q, Trade.price(b, home, s.k, s.v, f, home.gr.cr), f) * sk); F.gold += n; gain(f, n); addGlut(home, s.k, q * T.glut[0], f); if (mine) rep.push(['back', v.b, s.k, v.got - v.buy - v.cost + n, 0, lost < 1 ? 1 : 0, v.o]); }
      }
    }
  };
  Trade.auto = function (f, v) { const F = Gr.fac(f); if (v !== undefined) { const o = F.au || (F.au = {}); if (v) o.trade = 1; else delete o.trade; if (!Object.keys(o).length) delete F.au; } return !!(F.au && F.au.trade); };

  // 电脑诸侯：闲着的商官上路；宽裕时开商号
  if (SG.GrowthAI) SG.GrowthAI.mods.push(function (f, o) {
    const g = G(), F = Gr.fac(f), S = o.S; Trade.sendAuto(f, .35); const k = Gr.rng('aitrade', f), max = Math.min(T.house[5], 1 + Math.round((S.mer || 1) * 1.2));
    if (F.gold > T.house[0] * 2 && k.next() < .3 && Trade.houses(f).length < max) { const reg = new Set(Trade.houses(f).map(c => info(c).region)), l = g.cities.filter(c => c.owner >= 0 && c.owner !== f && !Trade.houseWhy(f, c)); if (l.length) { const s = c => (reg.has(info(c).region) ? 0 : 40) + c.town / 10 + rel(f, c.owner) / 4 - Trade.hops(o.cs[0].id, c.id) * 2, c = l.sort((x, y) => s(y) - s(x) || x.id - y.id)[0], b = Trade.houseBill(f, c), al = { move: true, buy: true }, p = SG.Cost.solve(b, 1, al); if (p.state === 'ok') { SG.Cost.pay(b, p, al); return 0; } } }
    return 0;
  });

  Gr.parts.push({
    begin(g) { const st = g.growth, k = SG.SeededRandom(Gr.hash(st.seed + '|sources')), l = Q.sources.slice(); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(k.nextDouble() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } st.src = l; st.trk = [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]]; },
    load(g) { if (!g.growth.src) this.begin(g); },
    install(A) { A.on('income', market, { owner: 'growth', when: on, order: 4 }); A.on('income', vansMonth, { owner: 'growth', when: on, order: 11 }); },
  });
  Gr.reinstall();
  SG.Trade = Trade;
})();
