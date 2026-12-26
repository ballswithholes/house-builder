'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 海路与海寇（SG.Sea = SG.Trade.sea；design-v4/growth2/IMPLEMENTATION.md「海路」）
     船是商队的另一种走法：同一批商官、同一份名额、同一本账（js/growth-trade.js），只是走海、装得多、去得远，路上有海寇。
     航线与贼巢的位置由 tools/sea-routes.py 从地图的水面量出（js/growth-sea-data.js）：只走水面，绕着真实的海岸走。
   规矩
     港 1 级可发快船，2 级可发大舶；港越大装得越多、领航越好。目的地肯接纳就行，中途别国的港不拦、不收税。
     贼巢 { s 声势 1–5 }：放着不管就慢慢坐大。航线经过它的猎场（半径 Z.reach）才会遇上；机会在出发前就算好、照样去掷（v.by）。
     对付海寇与陆上的匪寨同一套说法：护送、剿匪、买路钱；或者走别的路。
     遇袭：玩家自己拿主意（迎战 / 弃货脱身 / 交买路钱），成算与代价都写在选项上；电脑诸侯照最合算的办。
   状态（G.growth.sea；旧存档没有就补上）
     { h: { 巢: { s, l 抢来的财货, q 平定到哪个月, p: { 势力: 买路钱管到哪个月 } } }, o: { 外洋港: { cr, gl } }, n: 要说的消息 }
     商船就是 G.growth.van 里的一条，多几样：w 1 · sk 船 · gd 护送 0/1/2 · gn 随船的武将 · by [[巢, 单程遇袭的机会]] · hit { h 巢, n 声势 } 正被围着 · keep 保住的几成
   外洋港：图上看得见而本局没有的城（番禺、交趾、夷洲、乐浪、伊都），编号 1000 起，只做买卖。
   公开
     port(c) · route(a, b) → { len, ex, line() } · odds(f, a, b, 船, 护送) → { p, P, by } · trip(f, a, b, L, cr, p, o) · best(…) · goals(f, a, o, out) · path(f, a, b)
     havens() · haven(k) · level(k) · party(f, k) · clearWhy / clear · payWhy / pay · choices(v) · answer(id, 选项) · waiting() · over(id) · overs()
   ========================================================================== */
(function () {
  const SG = window.SG, Gr = SG && SG.Growth, T = SG && SG.Trade; if (!Gr || !Gr.N || !T || !SG.SeaData) return;
  const D = SG.GrowthData, N = Gr.N, NT = N.trade, G = () => SG.G, E = () => SG.Engage, on = Gr.on, info = Gr.info, K = (f, id) => Gr.knows(f, id);
  const cl = (x, a, b) => (x < a ? a : x > b ? b : x), r1 = x => Math.round(x * 10) / 10, r2 = x => Math.round(x * 100) / 100, r3 = x => Math.round(x * 1000) / 1000, lerp = (a, x) => a[0] + (a[1] - a[0]) * x;
  const Z = {
    // 船：装几倍 · 一月走多远 · 置办的金 · 遇上海寇的机会 × · 弃货脱身丢几成 · 迎战时人手多几成 · 要几级港
    ship: [{ id: 'swift', name: '快船', load: 1.1, speed: 135, cost: 50, shy: .5, drop: .35, crew: 0, port: 1 }, { id: 'great', name: '大舶', load: 2, speed: 100, cost: 110, shy: 1, drop: .55, crew: .08, port: 2 }],
    ready: .3, step: 15, reach: 17, pass: 20, near: 85, max: 4.6,       // 装卸的月数 · 多远算一条路（价） · 猎场半径 · 穿过多长算满 · 出兵能到多远 · 单程至多几个月
    hunt: [.05, .055], cap: .55, guard: [1, .55, .45], pilot: .06,        // 遇袭的机会 = (a + b × 声势) × 船 × 护送 × 领航
    fight: [.3, .55, .36, 150, .06], prize: [60, 40], pay: [.2, .05],      // 迎战的成算：无护送 / 护兵 / 武将底数 + (武 − 60) / 150；每级声势 −；缴获 = a + b × 声势；买路 = 货价的 a + b × 声势
    start: [1.1, 2.7], grow: .035, fed: [.18, .3, .3], top: 5, calm: 30, // 开局的声势 · 每月坐大（越大越慢）· 弃货、交钱、战败各添多少 · 平定后几个月不起
    men: [2000, 2000], loss: .025, lossMe: .10, loot: [60, 50], toll: [40, 30, 12],     // 剿：要多少兵、折多少、起出多少金；买路钱（一年）
  };
  // 贼巢。人名只写史书上有的，till 之后的年份不再提他
  const HAVEN = {
    donglai: { name: '东莱外岛', chief: '管承', till: 206, say: '206 年，曹操遣乐进、李典击破海贼管承，管承逃入海岛。' },
    yuzhou: { name: '郁洲', r: 24, chief: '薛州', till: 199, say: '广陵的海贼薛州聚众万户，后来归服太守陈登。' },
    yongdong: { name: '甬东', say: '132 年，海贼曾旌劫掠会稽沿海，连杀三县的长官。' },
    zhanghai: { name: '涨海诸屿', say: '《汉书》说，南海航路上的船家也做买卖，也劫财杀人。' },
    haixia: { name: '海峡诸岛', say: '《三国史记》说，倭人屡次渡海侵扰新罗，208 年又犯边境。' },
    yilou: { name: '挹娄海岸', say: '挹娄人乘船抄掠，沃沮人每到夏天便躲进山洞，冰封之后才下山。' },
    lestai: { name: '列斯泰海岸', say: '托勒密的地理书在大海湾边上标着「海盗之地」。' },
    malacca: { name: '海峡南口', say: '法显渡海归国时记道：海中多有劫贼，遇上便无人幸免。' },
    nitrias: { name: '尼特里亚', say: '普林尼劝商人别停穆齐里斯附近：尼特里亚的海盗就在左近。' },
    hormuz: { name: '霍尔木兹诸岛', say: '海湾两岸水浅岛多；四世纪初，对岸的部落曾渡海劫掠波斯沿岸。' },
    arabia: { name: '坎莱特海岸', say: '希腊人的航海记说，红海东岸的人劫掠遇险的船，宜走海中央。' },
    coracesium: { name: '科拉凯西翁', say: '西里西亚海盗的老巢，前 67 年被庞培攻破。' },
    crete: { name: '克里特西岸', say: '斯特拉波说，克里特人曾以海盗闻名，后来被西里西亚人盖过。' },
    kamara: { name: '赫尼奥基海岸', say: '这一带的部族驾轻舟劫海，回来便把船扛进树林。' },
    rif: { name: '里夫海岸', say: '171 年前后，摩尔人渡海劫掠西班牙南部。' },
    chauci: { name: '考肯海岸', say: '47 年，甘纳斯库斯率考肯人驾轻舟劫掠高卢海岸。' },
  };
  const Sea = { Z, HAVEN, SHIP: Z.ship, stats: { sent: 0, hits: 0, kept: 0, clears: 0 } };

  // ================================================================ 海图 --
  let netG = null, net = null;
  const key = id => net.key.get(id);
  function build() {
    const g = G(); if (netG === g && net) return net; netG = g; const d = SG.SeaData[g.scenario === 'world' ? 'world' : 'classic'], n = net = { d, id: {}, key: new Map(), adj: {}, from: new Map(), road: new Map(), lead: {}, over: [], list: [], base: {}, far: new Map() };
    for (const k in d.ports) { const c = g.cityByKey(k), o = d.overseas.indexOf(k), id = c ? c.id : o >= 0 ? 1000 + o : -1; n.adj[k] = []; n.lead[k] = pairs(d.ports[k]); if (id >= 0) { n.id[k] = id; n.key.set(id, k); } }
    for (const [a, b, len, p] of d.legs) { const l = pairs(p), x = exposure(l, d.havens); n.adj[a].push({ to: b, len, l, x, fwd: true }); n.adj[b].push({ to: a, len, l, x, fwd: false }); }
    n.list = [...n.key.keys()].filter(id => n.adj[key(id)].length); return n;
  }
  function pairs(a) { const o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i], a[i + 1]]); return o; }
  // 一段航线有多长在各处贼巢的猎场里
  function exposure(l, H) { const x = {}; for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.ceil(d)); for (let j = 0; j < m; j++) { const u = (j + .5) / m, X = a[0] + (b[0] - a[0]) * u, Y = a[1] + (b[1] - a[1]) * u; for (const h in H) if (Math.hypot(H[h][0] - X, H[h][1] - Y) < (HAVEN[h].r || Z.reach)) x[h] = (x[h] || 0) + d / m; } } return x; }
  function from(k) {
    const n = net; let r = n.from.get(k); if (r) return r; const len = { [k]: 0 }, prev = {}, done = new Set(), front = [k];
    while (front.length) { let i = 0; for (let j = 1; j < front.length; j++) if (len[front[j]] < len[front[i]]) i = j; const u = front.splice(i, 1)[0]; if (done.has(u)) continue; done.add(u); for (const e of n.adj[u]) { const w = len[u] + e.len; if (len[e.to] === undefined || w < len[e.to] - 1e-6) { len[e.to] = w; prev[e.to] = [u, e]; front.push(e.to); } } }
    n.from.set(k, r = { len, prev }); return r;
  }
  Sea.port = c => { build(); return !!c && net.key.has(c.id) && net.adj[key(c.id)].length > 0; };
  Sea.any = () => { build(); return net.list.length > 1; };
  // 两港之间：{ len 单程, ex: [[巢, 猎场里走多长]], line() 折线（从 a 的码头到 b 的码头） }；没有水路 → null
  Sea.route = function (a, b) {
    build(); const ka = key(a), kb = key(b); if (!ka || !kb || ka === kb) return null; const id = ka + '>' + kb; let r = net.road.get(id); if (r !== undefined) return r; const s = from(ka); if (s.len[kb] === undefined) { net.road.set(id, null); return null; }
    const legs = [], x = {}; for (let u = kb; u !== ka; u = s.prev[u][0]) { const e = s.prev[u][1]; legs.unshift(e); for (const h in e.x) x[h] = (x[h] || 0) + e.x[h]; } let line = null;
    r = { len: s.len[kb], ex: order(ka, legs, Object.keys(x)).map(h => [h, x[h]]), line: () => line || (line = join(ka, kb, legs)) }; net.road.set(id, r); return r;
  };
  // 先遇上谁
  function order(ka, legs, hs) { const at = {}; let i = 0; for (const e of legs) for (const p of e.fwd ? e.l : e.l.slice().reverse()) { i++; for (const h of hs) { const q = net.d.havens[h], d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (!at[h] || d < at[h][0]) at[h] = [d, i]; } } return hs.sort((a, b) => at[a][1] - at[b][1]); }
  function join(ka, kb, legs) { const l = net.lead[ka].slice(); for (const e of legs) l.push(...(e.fwd ? e.l : e.l.slice().reverse()).slice(1)); l.push(...net.lead[kb].slice().reverse().slice(1)); return l; }
  // 外洋港：和城长得一样的一个东西，没有主人、没有建筑
  Sea.over = function (id) {
    build(); const i = id - 1000, k = net.d.overseas[i]; if (!k || net.id[k] !== id) return undefined; let c = net.over[i];
    if (!c) { const p = SG.Places.pos[k]; c = net.over[i] = { id, key: k, name: OVER[k], owner: -1, over: true, links: [], land: 0, town: 0, industry: 0, order: 100, culture: info(k).culture, x: p[0], y: p[1] }; Object.defineProperty(c, 'gr', { get() { const o = st().o; return o[k] || (o[k] = {}); } }); }
    return c;
  };
  const OVER = { panyu: '番禺', jiaozhi: '交趾', taiwan: '夷洲', lelang: '乐浪', ito: '伊都' };
  Sea.overs = () => { build(); return net.d.overseas.map((k, i) => Sea.over(1000 + i)).filter(Boolean); };
  // 船长们说得出那边的行情：自己有海港就行
  Sea.sees = f => { build(); return G().citiesOf(f).some(Sea.port); };
  // 两地之间按海路算是几条路那么远（价钱看它）；内地的货先走到最近的海港
  Sea.steps = function (o, c) {
    build(); if (o === c || o.id === c.id) return 0; const a = net.key.has(o.id), b = net.key.has(c.id), oo = o.id >= 1000, co = c.id >= 1000; if (a && b) { const r = Sea.route(o.id, c.id); return r ? r.len / Z.step : oo || co ? 12 : 0; } if (!oo && !co) return 0;
    const id = o.id * 4096 + c.id; let v = net.far.get(id); if (v !== undefined) return v; const [far, land] = oo ? [o, c] : [c, o]; v = 12; for (const h of net.list) if (h < 1000) { const r = Sea.route(h, far.id); if (r) v = Math.min(v, r.len / Z.step + T.hops(h, land.id)); } net.far.set(id, v); return v;
  };

  // ================================================================ 海寇 --
  const st = () => Gr.st().sea || fresh(G()), mi = () => G().monthIndex;
  function fresh(g) { const s = g.growth.sea = { h: {}, o: {} }, was = SG.G; SG.G = g; try { build(); const k = SG.SeededRandom(Gr.hash(g.growth.seed + '|haven')); for (const h in net.d.havens) s.h[h] = { s: r2(lerp(Z.start, k.nextDouble())), l: 0 }; } finally { SG.G = was; } return s; }
  Sea.havens = () => { build(); return Object.keys(net.d.havens); };
  Sea.haven = function (k) {
    build(); const p = net.d.havens[k], h = st().h[k], v = HAVEN[k]; if (!p || !h || !v) return null; const quiet = (h.q || 0) > mi();
    return { k, x: p[0], y: p[1], r: v.r || Z.reach, name: v.name, say: v.say, chief: v.chief && G().year <= v.till ? v.chief : null, s: h.s, n: quiet ? 0 : Math.ceil(cl(h.s, .01, Z.top)), loot: h.l || 0, quiet: quiet ? h.q - mi() : 0 };
  };
  const live = (k, f) => { const h = st().h[k]; return !!h && !((h.q || 0) > mi()) && !(f !== undefined && h.p && h.p[f] > mi()); };
  Sea.level = k => { const h = st().h[k]; return h && live(k) ? Math.ceil(cl(h.s, .01, Z.top)) : 0; };
  Sea.paid = (f, k) => { const h = st().h[k]; return h && h.p && h.p[f] > mi() ? h.p[f] - mi() : 0; };
  // 出发前就算好的机会：by = 各处贼巢单程的机会，p = 单程，P = 一来一回
  Sea.odds = function (f, a, b, ship, guard) {
    const r = Sea.route(a, b), by = []; let miss = 1; if (!r) return { by, p: 0, P: 0 }; const c = G().cities[a], pilot = 1 - Z.pilot * (Math.max(1, c ? Gr.level(c, 'port') : 1) - 1), k = Z.ship[ship].shy * Z.guard[guard] * pilot * (K(f, 'shuijun') ? .85 : 1);
    for (const [h, x] of r.ex) { if (!live(h, f)) continue; const p = r3(Math.min(Z.cap, (Z.hunt[0] + Z.hunt[1] * st().h[h].s) * Math.min(1, x / Z.pass) * k)); if (p < .004) continue; by.push([h, p]); miss *= 1 - p; }
    return { by, p: 1 - miss, P: 1 - miss * miss };
  };
  // 迎战的成算
  Sea.fight = (guard, gen, n, ship) => r2(cl((ship ? Z.ship[ship].crew : 0) + (guard === 2 && gen ? Z.fight[2] + (gen.war - 60) / Z.fight[3] + (gen.troops >= 2000 ? .1 : 0) : Z.fight[guard === 1 ? 1 : 0]) - Z.fight[4] * (n - 2), .05, .95));
  // 买路钱要货价的几成：小股的海寇好打发，大股的贪
  const share = n => r2(Z.pay[0] + Z.pay[1] * n), slow = s => cl(1.3 - s / 5, .3, 1.1); Sea.share = share;
  const worst = (ship, guard, gen, n) => Math.min(Z.ship[ship].drop, share(n), 1 - Sea.fight(guard, gen, n, ship));

  // ================================================================ 一趟 --
  Sea.kinds = (f, a) => Z.ship.map((s, i) => i).filter(i => Gr.level(a, 'port') >= Z.ship[i].port);
  const speedK = f => (1 - .03 * Gr.tech(f, 2)) * (K(f, 'zhinan') ? .9 : 1) * (K(f, 'guanxing') ? .8 : 1) * (K(f, 'monsoon') ? .5 : 1);
  Sea.months = (f, a, b, ship) => { const r = Sea.route(a, b); return r ? Math.max(1, Math.ceil(Z.ready + r.len / Z.ship[ship].speed * speedK(f) - 1e-6)) : 99; };
  Sea.load = (a, ship) => Math.round(T.load(a) * Z.ship[ship].load);
  // 港口升一级，最大的船能装多少：[现在, 升到 L 级]
  Sea.holds = (a, L) => { const l = Gr.level(a, 'port'), big = n => Z.ship.reduce((m, s) => (n >= s.port ? Math.max(m, s.load) : m), 0), step = NT.load[2] * (Math.max(1, L) - Math.max(1, l)); return [Math.round(T.load(a) * big(l)), Math.round((T.load(a) + step) * big(L))]; };
  // L 是 Trade.loads 里的一样货；船大，照船的舱重新装
  function hold(f, a, L, ship) { const q = Sea.load(a, ship), F = Gr.fac(f), has = Math.floor(L.from < 0 ? ((F.hoard || []).find(h => h.o === L.src) || { q: 0 }).q : G().cities[L.from].gr.st || 0), own = Math.min(q, has); return Object.assign({}, L, { q: L.src === a.id && L.from === a.id ? q : own, own }); }
  const guardGold = (f, g) => (g === 1 ? T.escortGold(f) : 0);
  Sea.trip = function (f, a, b, L0, cr, p, o) {
    const ship = o.k, guard = o.g || 0, L = hold(f, a, L0, ship), C = T.at(L.src), q = L.q, y = o.y || T.price(C, b, L.k, L.v, f, cr), y0 = p >= 1 || !cr ? y : o.y0 || T.price(C, b, L.k, L.v, f, null), rev = T.bulk(q, p >= 1 || !cr ? y : p * y + (1 - p) * y0, f);
    const s = T.good(b), q2 = q * .75, back = Math.max(0, T.bulk(q2, o.yb || T.price(b, a, s.k, s.v, f, a.gr.cr), f) - q2 * NT.value[s.v] * 1.04), od = Sea.odds(f, a.id, b.id, ship, guard), mon = Sea.months(f, a.id, b.id, ship), n = od.by.reduce((m, x) => Math.max(m, Sea.level(x[0])), 1);
    const bo = b.owner, toll = K(f, 'zhubi') || bo < 0 || bo === f || T.bound(f, bo) ? 0 : NT.toll, cost = Math.round((q - L.own) * NT.value[L.v] * 1.04 + Z.ship[ship].cost + guardGold(f, guard)), hurt = od.p * worst(ship, guard, o.gen, n);
    const net = (rev * (1 - toll) + back) * (1 - hurt) - cost - L.own * NT.value[L.v] * (L.from < 0 ? .8 : .3);
    return { a: a.id, b: b.id, L, q, mon, risk: od.P, toll, lair: 0, cost, rev: Math.round(rev), back: Math.round(back), net: Math.round(net), v: net / (2 * mon), cr: cr && cr.k === L.k ? cr : null, sea: { k: ship, g: guard, P: od.P, by: od.by, lose: Math.round(rev * (1 - toll) * Math.min(Z.ship[ship].drop, share(n))) } };
  };
  // 哪种船、带不带护兵最合算
  Sea.best = function (f, a, b, L, cr, p, purse, o) {
    const kinds = o && o.kinds || Sea.kinds(f, a), y = T.price(T.at(L.src), b, L.k, L.v, f, cr), s = T.good(b), yb = T.price(b, a, s.k, s.v, f, a.gr.cr); let e = null;
    for (const k of kinds) { if (Sea.months(f, a.id, b.id, k) > Z.max) continue; for (const g of [0, 1]) { const t = Sea.trip(f, a, b, L, cr, p, { k, g, y, yb }); if (g && !t.sea.by.length) break; if (purse !== undefined && t.cost > purse) continue; if (!e || t.v > e.v) e = t; if (!t.sea.by.length) break; } } return e;
  };
  // 加进顾问的单子（Trade.goals 来叫）；o.only / o.open / o.rum / o.p / o.loads 与陆路同义
  Sea.goals = function (f, a, o, out) {
    if (!Sea.port(a) || !(o.open || Sea.kinds(f, a).length)) return; const r = from(key(a.id)), purse = o.only || o.open ? undefined : Gr.fac(f).gold * .6, kinds = o.open ? [0, 1] : o.ship === undefined ? undefined : [o.ship], far = Z.max * Z.ship[0].speed / speedK(f), Q = N.rumour;
    for (const L of o.loads || T.loads(f, a)) for (const id of net.list) {
      if (id === a.id || (o.only && o.only.id !== id)) continue; const len = r.len[key(id)]; if (len === undefined || len > far) continue; const b = T.at(id); if ((!o.open && !T.passes(f, b)) || (b.owner === f && !o.only && T.hops(a.id, id) < 2)) continue;
      const see = T.sees(f, b), mon = Sea.months(f, a.id, id, 1), cr = see && b.gr.cr && b.gr.cr.l >= mon ? b.gr.cr : null, t = Sea.best(f, a, b, L, o.rum && o.rum.c === id ? { k: o.rum.k, m: o.rum.m * Q.first, l: o.rum.l, g: o.rum.g } : cr, o.p === undefined ? 1 : o.p, purse, { kinds }); if (!t) continue;
      t.see = see; if (!o.only && t.net < NT.minNet) continue; out.push(t);
    }
  };
  // 与 Trade.path 同样的一程一程；海上只有一程
  Sea.path = function (f, a, b, o) { const r = Sea.route(a.id, b.id); if (!r) return []; const w = T.why(f, b), port = Gr.level(a, 'port'); return [{ a: a.id, b: b.id, way: 2, sea: true, line: r.line(), ex: r.ex.filter(x => live(x[0], f)).map(x => x[0]), why: w || (o && o.k !== undefined && port < Z.ship[o.k].port ? 'port' : null) }]; };

  // 船出发（Trade.send 已经付了账、装了货）
  Sea.board = function (f, v, t, gen) { Object.assign(v, { w: 1, sk: t.sea.k, gd: t.sea.g, by: t.sea.by.map(x => x.slice()), risk: 0, esc: t.sea.g === 1 ? 1 : 0 }); if (t.sea.g === 2 && gen) { v.gn = gen.id; gen.away = { kind: 'voyage', until: mi() + 2 * t.mon, home: gen.city, ref: v.id }; gen.moved = true; } Sea.stats.sent++; };
  // 能随船的武将：同一座城里闲着、带兵的
  Sea.mates = (f, a) => G().generalsOf(f).filter(x => !x.dead && !x.moved && x.city === a.id && !G().isRuler(x) && !(x.away && x.away.until > mi()) && !(x.injury && x.injury.away && x.injury.until > mi()) && !/^(mer|gov)$/.test(Gr.job(x)) && x.war >= 55).sort((p, q) => q.war - p.war || p.id - q.id);

  // ================================================================ 遇袭 --
  const cargo = v => { const b = T.at(v.b), a = T.at(v.a); if (v.out) return { k: v.k, q: v.q, gold: Math.round(T.bulk(v.q, T.price(T.at(v.src), b, v.k, v.v, v.f, b.gr.cr), v.f)) }; const s = T.good(b); return { k: s.k, q: v.q2 || 0, gold: Math.round(T.bulk(v.q2 || 0, T.price(b, a, s.k, s.v, v.f, a.gr.cr), v.f)) }; };
  Sea.cargo = cargo;
  const mate = v => { const x = v.gn !== undefined ? G().generals[v.gn] : null; return x && !x.dead && x.faction === v.f ? x : null; };
  // 出发时算好的机会，一处一处掷；已平定或已打点过的不再来
  Sea.strike = function (v) { if (!full(v)) return null; const k = Gr.rng('pirate', v.id, v.out); for (const [h, p] of v.by || []) { const y = k.next(); if (live(h, v.f) && y < p) return h; } return null; };
  // 这条船剩下的路上还有几成机会；空船没人抢
  const full = v => (v.out ? v.q : v.q2 || 0) > 0;
  Sea.danger = v => { if (!full(v)) return 0; const m = (v.by || []).reduce((s, [h, p]) => (live(h, v.f) ? s * (1 - p) : s), 1); return 1 - (v.out ? m * m : m); };
  Sea.threat = (f, k) => T.vans(f).filter(v => v.w && full(v) && live(k, f) && v.by.some(b => b[0] === k));
  Sea.choices = function (v) {
    const c = cargo(v), S = Z.ship[v.sk], x = mate(v), n = v.hit.n, guard = v.gd === 2 && !x ? 0 : v.gd, w = Sea.fight(guard, x, n, v.sk), prize = Z.prize[0] + Z.prize[1] * n, F = Gr.fac(v.f), gold = Math.max(10, Math.round(c.gold * share(n) / 5) * 5), l = [
      { id: 'fight', p: w, keep: 1, lose: 0, gold: prize, ev: w + prize * w / Math.max(60, c.gold), ok: true },
      { id: 'drop', p: 1, keep: 1 - S.drop, ev: 1 - S.drop, ok: true },
      { id: 'pay', p: 1, keep: 1, pay: gold, ev: 1 - gold / Math.max(1, c.gold) - .02, ok: F.gold >= gold }];
    const e = l.filter(o => o.ok).sort((p, q) => q.ev - p.ev)[0]; e.rec = true; return l;
  };
  // 了结一次遇袭 → { id, ok, keep, gold }；保住的几成记在 v.keep，由 Trade.arrive 去算账
  Sea.resolve = function (v, id) {
    const l = Sea.choices(v), o = l.find(y => y.id === id && y.ok) || l.find(y => y.rec), h = st().h[v.hit.h], F = Gr.fac(v.f), c = cargo(v), res = { id: o.id, ok: true, keep: o.keep, gold: 0, h: v.hit.h, n: v.hit.n, lost: 0 }; Sea.stats.hits++; const x = mate(v);
    if (o.id === 'fight') {
      res.ok = Gr.rng('boarding', v.id, v.out).next() < o.p; res.p = o.p;
      if (res.ok) { res.gold = o.gold; F.gold += o.gold; h.s = r2(Math.max(.5, h.s - .6)); h.l = Math.max(0, (h.l || 0) - o.gold); if (E() && E().isOn()) E().addPrestige(v.f, 3, 'lair'); if (x && Gr.exp) Gr.exp(x, 'lair'); if (x) x.troops = Math.round(x.troops * .97); }
      else { res.keep = 0; h.s = Math.min(Z.top, h.s + Z.fed[2] * slow(h.s)); h.l = (h.l || 0) + Math.round(c.gold * .5); if (x) { const d = Math.round(x.troops * .1); x.troops -= d; res.men = d; } }
    } else if (o.id === 'drop') { h.s = Math.min(Z.top, h.s + Z.fed[0] * slow(h.s)); h.l = (h.l || 0) + Math.round(c.gold * (1 - o.keep) * .5); }
    else { F.gold = Math.max(0, F.gold - o.pay); res.gold = -o.pay; h.s = Math.min(Z.top, h.s + Z.fed[1] * slow(h.s)); h.l = (h.l || 0) + o.pay; }
    h.s = r2(h.s); res.lost = Math.round(c.gold * (1 - res.keep)); if (res.keep < 1) Gr.stat(v.f, 'lost'); else Sea.stats.kept++; v.keep = res.keep; delete v.hit; return res;
  };
  // 要玩家拿主意的：被围住的船
  Sea.waiting = () => T.vans(G().player).filter(v => v.hit);
  Sea.answer = function (vid, id) { const v = Sea.waiting().find(x => x.id === vid); if (!v) return { ok: false, why: '此事已了结。' }; const r = Sea.resolve(v, id), F = Gr.fac(v.f), rep = F.rp && (F.rp.trade || (F.rp.trade = [])); T.arrive(v, rep || null); T.sweepVans(); Gr.st().rv = (Gr.st().rv || 0) + 1; if (SG.Events) SG.Events.emit('growth:sea', 'answer', r); return r; };

  // ================================================================ 剿与买路 --
  Sea.need = n => Z.men[0] + Z.men[1] * n;
  Sea.reach = function (a, k) { build(); const ka = key(a), p = net.d.havens[k]; if (!ka || !p) return 1e9; const s = from(ka); let e = 1e9; for (const u in s.len) { const q = net.lead[u][0], d = s.len[u] + Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < e && Math.hypot(q[0] - p[0], q[1] - p[1]) < 60) e = d; } return e; };
  // 从哪座港、派哪几位：人越少越好 → { a, gens, men, need } 或 null
  // 港中闲着、有兵、能上船的人：兵多的在前
  Sea.idle = (f, a) => { const g = G(); return g.generalsOf(f).filter(x => !x.dead && !x.moved && x.city === a.id && x.troops >= 800 && !(x.away && x.away.until > g.monthIndex) && !(x.injury && x.injury.away && x.injury.until > g.monthIndex)).sort((x, y) => y.troops - x.troops || y.war - x.war); };
  Sea.party = function (f, k) {
    const n = Sea.level(k), need = Sea.need(n), g = G(); let e = null; if (!n) return null;
    for (const a of g.citiesOf(f)) { if (!Sea.port(a) || Gr.level(a, 'port') < 2 || Sea.reach(a.id, k) > Z.near) continue; const l = Sea.idle(f, a), w = []; let men = 0; for (const x of l) { if (men >= need || w.length >= 4) break; w.push(x); men += x.troops; } const q = { a, gens: w, men, need, ok: men >= need }; if (!e || (q.ok && !e.ok) || (q.ok === e.ok && (q.ok ? w.length < e.gens.length : men > e.men))) e = q; }
    return e;
  };
  Sea.clearWhy = function (f, k) { if (!Sea.level(k)) return '这里没有海寇'; const g = G(), cs = g.citiesOf(f).filter(c => Sea.port(c) && Sea.reach(c.id, k) <= Z.near); if (!cs.length) return '离我方海港太远'; if (!cs.some(c => Gr.level(c, 'port') >= 2)) return '需二级港口'; const p = Sea.party(f, k); if (!p || !p.gens.length) return '港中没有空闲的武将'; return p.ok ? null : `港中需有兵 ${p.need}`; };
  Sea.clear = function (f, k) {
    const why = Sea.clearWhy(f, k); if (why) return { ok: false, why }; const p = Sea.party(f, k), n = Sea.level(k), loss = f === G().player ? Z.lossMe : Z.loss; let lost = 0;
    for (const x of p.gens) { const d = Math.round(x.troops * loss * (K(f, 'shuijun') ? .4 : 1) * (.6 + .2 * n)); x.troops -= d; lost += d; x.moved = true; if (Gr.exp) Gr.exp(x, 'lair'); }
    return Object.assign(Sea.razed(f, k, p.a), { lost, gens: p.gens });
  };
  // 交给众将大约折损多少
  Sea.clearLoss = (f, k) => { const p = Sea.party(f, k), n = Sea.level(k); return p ? p.gens.reduce((m, x) => m + Math.round(x.troops * (f === G().player ? Z.lossMe : Z.loss) * (K(f, 'shuijun') ? .4 : 1) * (.6 + .2 * n)), 0) : 0; };
  Sea.spoils = (k, more) => { const h = st().h[k]; return Math.round((Z.loot[0] + Z.loot[1] * Sea.level(k) + Math.round((h.l || 0) * .8)) * (more || 1)); };
  // 贼巢已破：财货、声望、邻近各港的好感，太平若干月。more：亲自打下来的多得几成财货；fame：另加的声望
  Sea.razed = function (f, k, a, more, fame) {
    const n = Sea.level(k), h = st().h[k], F = Gr.fac(f), v = Sea.haven(k), gold = Sea.spoils(k, more); F.gold += gold; h.s = 1; h.l = 0; h.q = mi() + Z.calm; delete h.p; Gr.stat(f, 'lairs'); Gr.stat(f, 'havens'); Sea.stats.clears++;
    if (E() && E().isOn()) { E().addPrestige(f, 4 + 2 * n + (fame || 0), 'lair'); const seen = new Set(); for (const id of net.list) { const c = T.at(id), o = c.owner; if (o < 0 || o === f || seen.has(o) || Math.hypot(net.lead[key(id)][0][0] - v.x, net.lead[key(id)][0][1] - v.y) > 45) continue; seen.add(o); E().addRel(f, o, 6); } }
    Gr.star(f, N.star.lair, 1, 'lair', a); Gr.st().rv = (Gr.st().rv || 0) + 1; if (SG.Events) SG.Events.emit('growth:sea', 'clear', { h: k, f, a: a.id }); return { ok: true, gold, a, n };
  };
  Sea.tollGold = k => Z.toll[0] + Z.toll[1] * Sea.level(k);
  Sea.payWhy = function (f, k) { if (!Sea.level(k)) return '这里没有海寇'; if (Sea.paid(f, k)) return '已经打点过了'; if (!G().citiesOf(f).some(Sea.port)) return '我方没有海港'; const n = Sea.tollGold(k); return Gr.fac(f).gold < n ? `金不足（需 ${n}）` : null; };
  Sea.pay = function (f, k) { const why = Sea.payWhy(f, k); if (why) return { ok: false, why }; const n = Sea.tollGold(k), h = st().h[k]; Gr.fac(f).gold -= n; (h.p || (h.p = {}))[f] = mi() + Z.toll[2]; h.s = r2(Math.min(Z.top, h.s + Z.fed[1] * slow(h.s))); h.l = (h.l || 0) + n; Gr.st().rv = (Gr.st().rv || 0) + 1; return { ok: true, gold: n, months: Z.toll[2] }; };

  // ================================================================ 每月 --
  const say = t => { const s = st(); (s.n || (s.n = [])).push(t); };
  function month(ctx) {
    const g = ctx.g, s = st(), k = Gr.rng('sea'), me = g.player, near = h => me >= 0 && g.citiesOf(me).some(c => Sea.port(c) && Sea.reach(c.id, h) <= Z.near * 1.6);
    for (const h in s.h) { const x = s.h[h]; if (x.q) { if (x.q <= g.monthIndex) { delete x.q; x.s = 1; if (near(h)) say(`${HAVEN[h].name}又聚起了海寇。`); } } else if (x.s < Z.top) { const was = Math.ceil(x.s); x.s = r3(Math.min(Z.top, x.s + Z.grow * slow(x.s) * (.6 + .8 * k.next()))); if (Math.ceil(x.s) > was && was >= 3 && near(h)) say(`${HAVEN[h].name}的海寇声势更大了。`); } if (x.p) { for (const f in x.p) if (x.p[f] <= g.monthIndex) delete x.p[f]; if (!Object.keys(x.p).length) delete x.p; } }
    // 外洋港的行情，与城里同一套
    const kr = Gr.rng('seamarket'); for (const c of Sea.overs()) { const q = c.gr, x = kr.next(); if (q.gl) { for (const i in q.gl) { q.gl[i] = r2(q.gl[i] * NT.glut[1]); if (q.gl[i] < .02) delete q.gl[i]; } if (!Object.keys(q.gl).length) delete q.gl; } if (q.cr) { if (--q.cr.l <= 0) delete q.cr; } else if (x < NT.craveP * 1.5) { let kd = kr.int(8); if (kd === info(c).kind) kd = (kd + 3) % 8; q.cr = { k: kd, m: r2(lerp(NT.crave, kr.next())), l: NT.craveLen[0] + kr.int(NT.craveLen[1] - NT.craveLen[0]), g: 0 }; } }
  }
  // 电脑诸侯：自家的船常过的海面上，海寇坐大了就去剿
  if (SG.GrowthAI) SG.GrowthAI.mods.push(function (f, o) {
    if (!Sea.any()) return 0; const cs = o.cs.filter(c => Sea.port(c) && Gr.level(c, 'port') >= 2); if (!cs.length) return 0; const k = Gr.rng('aisea', f);
    for (const h of Sea.havens()) { const n = Sea.level(h); if (n < 2 || !k.chance(.02 + .018 * n) || !cs.some(c => Sea.reach(c.id, h) <= Z.near) || o.fear > 1.2) continue; const p = Sea.party(f, h); if (!p || !p.ok) continue; const r = Sea.clear(f, h); if (r.ok) { say(`${G().factions[f].name}扫平了${HAVEN[h].name}的海寇。`); return 1; } }
    return 0;
  });
  function tell(ctx) { const s = st(); if (s.n) { for (const t of s.n.slice(0, 4)) ctx.news.push(t); delete s.n; } }

  Gr.parts.push({
    begin(g) { delete g.growth.sea; netG = null; fresh(g); },
    load(g) { netG = null; const s = g.growth.sea; if (!s || !s.h || !s.o) { delete g.growth.sea; fresh(g); return; } const d = SG.SeaData[g.scenario === 'world' ? 'world' : 'classic']; for (const h in d.havens) if (!s.h[h] || !(s.h[h].s >= 0)) s.h[h] = { s: 1.5, l: 0 }; for (const h in s.h) if (!d.havens[h]) delete s.h[h]; },
    install(A) { A.on('income', month, { owner: 'growth-sea', when: on, order: 5 }); A.on('news', tell, { owner: 'growth-sea', when: on, order: 42 }); },
  });
  T.sea = SG.Sea = Sea; Gr.reinstall();
})();
