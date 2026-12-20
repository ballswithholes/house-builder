'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 战场事件（第六版）：守方方略、山贼（第三方）、奇遇
   规则层（Node 可载入，不碰 THREE / document）。BattleModel 在构造的最后调用 init；没有本文件或
   BattleModel.events = false 时战斗与第五版完全相同（不取随机数）。

   开战时只取一个 SG.Random（之后的事件决定都用 SG.SeededRandom(该数)，电脑估值不取 SG.Random）：
     m.ev = { rng, seed, geo, posture, options, pick, band, enc, depot, raided, news, arrived, loot, approach }

   守方方略（m.ev.posture = { id, name, state, place, units }，见 POSTURES）：按兵力对比（攻击力 × 兵力的几何平均）、
   双方军粮、主将的武 / 智、攻方来路上的地形（河、桥、山口、山丘、林地）挑一个：
     hold 据城死守 · sally 出城迎击 · pass 扼守要隘 · ford 半渡而击 · hill 依山布阵 · ambush 设伏 · pincer 内外夹击 · raid 劫粮
   守方主将一律坐镇本城；出城的部队记 u.role / u.post（据守的格子）/ u.postK（离开一格的代价，折兵力）/ u.aggrMin（出击意愿下限），
   电脑在 aiPlan 里按这些行事。设伏的部队 u.hidden = true：敌军看不见、不挡路，敌军走到相邻格时中伏（移动中止、伏兵先打一轮）。
   每次守方行动开始时 phase(m, 1) 随战况调整：前军失利收兵回城、伏兵久候不至撤回、夹击之军在敌军攻城时杀出、劫粮得手后回师。
   玩家守城时由玩家挑方略（options / setPosture），玩家亲自指挥的部队不由电脑调动。
   攻方电脑（approach）：看得见的守军都缩在城里时分兵绕攻侧门；守军据守要隘 / 河岸时分兵另寻渡口（u.wp 路标）。

   山贼（约 16–32%，城池治安越差、地处偏远越多）：第三方 side 2，与攻守双方都敌对。开战时已在场上或第 2–6 日从南北边缘杀到。
   按地形 / 地域分山贼、马贼、海寇、沙盗、流寇。每日守方之后有「贼寇行动」：欺软怕硬，只扑附近兵力不比自己多太多或已残破的部队，不攻城；
   折损三成半或士气低落时向边缘逃散，在场六日后劫掠已足也自行离去。电脑把打贼寇的兵力只算一半（另加战利品），不会为贼寇耽误攻城。击溃一支贼寇：军粮、金钱（入出征城 / 守城的府库）、附近部队士气，马贼另得战马（机动 +1），
   偶得良品（SG.Items.grant）。不影响胜负判定（只看攻守双方）。

   奇遇（约 4%）：hermit 隐世豪杰（击败或单挑胜之）· caravan 商队（击溃即夺其货）· cache 秘藏（先踏上那一格者得）· herd 野马群（同上，
   另得机动 +1）。奖励是现有宝物（SG.Items.award；珍品 = 世上没有实例的商店珍品，史诗按唯一性规则，秘藏优先给本城的隐藏宝物）。

   接口（BattleModel 调用）：init(m) · phase(m, side) · hasPhase(m) · onMove(m, u, to) · onRout(m, u) · banditPlan(m, only) ·
     actionPoints(m) · valueAt(m, u, j) · report(m, side) · setPosture(m, id) · postureOptions(m)
   ========================================================================== */
(function () {
  const SG = window.SG;
  const M = SG.M, Defs = SG.Defs, Terrain = SG.Terrain;
  const WATER = 8;
  const BAND = 2;
  const P = (x, y) => ({ x, y });
  const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

  const CFG = {
    // 山贼出没的概率：base +（50 − 治安）/ 50 × order + 偏远地形 wild，封顶 max；其中 late 的比例在第 lateDay 日才杀到
    bandP: 0.16, bandOrder: 0.10, bandWild: 0.05, bandMax: 0.32, late: 0.5, lateDay: [2, 6],
    bandSize: [2, 3], bandK: [0.3, 0.5], bandMin: 300, bandMax: 1800, bandWar: [52, 76], bandLead: [70, 86],
    aggro: 6, aggroLair: 4, preyK: 1.4, fleeLoss: 0.65, fleeMorale: 30, fleeUnit: 0.45,
    stay: 6,              // 贼寇到场这么多天后劫掠已足、呼啸而去（不让战斗拖到期限）
    // 击溃一支贼寇：军粮 = 其出阵兵力 × food，金 gold，附近（3 格内）友军士气 + morale，良品 itemP
    loot: { food: 0.12, gold: [60, 160], morale: 6, itemP: 0.12 },
    encP: 0.04, encW: { hermit: 1, caravan: 1, cache: 1.2, herd: 1 },
    // 电脑的估值（折兵力）：踏上秘藏 / 马群那一格、打掉隐士 / 商队
    claimV: { cache: 900, herd: 700 }, lootV: { hermit: 1200, caravan: 900, band: 250 },
    pull: 40, pullR: 6,
    holdK: 150,           // 扼守要隘 / 半渡而击 / 依山布阵的部队离开阵地一格的代价（折兵力）：大到只在阵地上出手，保住据险
    postFar: 9,           // 扼守要隘 / 半渡而击 / 依山布阵的阵地离攻方出发处至少这么远（移动力），攻方得走上两天
    ambushReveal: 9,      // 设伏的部队到第 9 日仍未出手：现身撤回
    fallback: 0.6,        // 出城的部队兵力折损四成：收兵回城
    pincerN: 1,           // 内外夹击：城外屯几军（部将不足四员时一军；测下来两军时城门太空，守方反而吃亏）
    raidFood: 0.5, raidMorale: 6, raidK: 90,   // 劫粮：攻方军粮 × (1 − raidFood)、士气 − raidMorale；劫粮之军奔向粮草的劲头（每步折兵力）
  };

  const POSTURES = {
    hold: { name: '据城死守', tip: '诸将把守城门，主将坐镇本城，以逸待劳，拖到敌军粮尽或期限。' },
    sally: { name: '出城迎击', tip: '兵强将勇：主将坐镇，诸将出城列阵，与敌野战。' },
    pass: { name: '扼守要隘', tip: '分兵把守来路上的险要（桥头、渡口、山口），敌军只能逐一来攻。' },
    ford: { name: '半渡而击', tip: '沿河列阵，待敌渡至中流迎头痛击（攻击河中之敌伤害 +15%）。' },
    hill: { name: '依山布阵', tip: '占据来路旁的山丘，居高临下（由山丘攻击低处 +10%）。' },
    ambush: { name: '设伏', tip: '伏兵藏于林中山间，敌军走近时突然杀出（伏击伤害 +35%，敌反击减半）。' },
    pincer: { name: '内外夹击', tip: '主力守城，另遣一军屯于城外侧翼，待敌攻城时击其侧后。' },
    raid: { name: '劫粮', tip: '遣一军绕道敌后劫其粮草（攻方军粮减半、士气下挫）。' },
  };
  const ORDER = ['hold', 'sally', 'pass', 'ford', 'hill', 'ambush', 'pincer', 'raid'];

  const BANDS = {
    shan: { name: '山贼', lead: ['独眼龙', '过山风', '黑面虎', '山大王', '赤眉狼', '铁背熊', '穿山甲', '坐山雕'] },
    ma: { name: '马贼', lead: ['沙里飞', '苍狼', '黑鹞子', '旋风', '秃鹫', '白毛驼', '追风客', '响马'] },
    hai: { name: '海寇', lead: ['浪里蛟', '鬼鲨', '赤须', '分水犀', '海阎罗', '翻江蜃', '黑帆', '铁锚'] },
    sha: { name: '沙盗', lead: ['沙蝎', '黄风怪', '驼铃鬼', '烈日', '枯井', '赤沙狼', '蜃楼', '铁蹄'] },
    liu: { name: '流寇', lead: ['饿虎', '乱世狼', '一阵风', '扫地王', '草上飞', '破落户', '没羽箭', '鬼见愁'] },
  };
  const ENC = {
    hermit: { name: '隐世豪杰', lead: ['青崖子', '白发刀翁', '铁笛先生', '无名剑客', '石樵', '雪庐居士'] },
    caravan: { name: '商队', lead: ['胡商驼队', '行商车队', '海商货队', '西域商队'] },
    cache: { name: '秘藏' },
    herd: { name: '野马群' },
  };

  const E = { CFG, POSTURES, ORDER, BANDS, ENC };
  let genId = -1000;

  // ================================================================ 工具 --
  function on(m) { return !!(m && m.ev); }
  function pick(rng, list) { return list.length ? list[Math.floor(rng.nextDouble() * list.length)] : null; }
  function wpick(rng, ws) {
    let tot = 0;
    for (const k in ws) if (ws[k] > 0) tot += ws[k];
    if (tot <= 0) return null;
    let r = rng.nextDouble() * tot;
    let last = null;
    for (const k in ws) { if (!(ws[k] > 0)) continue; last = k; r -= ws[k]; if (r <= 0) return k; }
    return last;
  }
  function news(m, text, o) { m.ev.news.push(Object.assign({ text, day: m.day }, o || {})); }
  function power(m, u) { return m.atkPower(u) * SG.Balance.DamageK; }
  function strength(us, m) { let a = 0, t = 0; for (const u of us) { a += power(m, u); t += u.troops; } return { a, t }; }
  function advOf(m, mine, foes) { const x = strength(mine, m), y = strength(foes, m); return Math.sqrt(x.a * x.t / Math.max(1, y.a * y.t)); }
  function foodDays(m, s) { const t = m.units.reduce((n, u) => n + (u.alive && u.side === s ? u.troops : 0), 0); return m.food[s] / Math.max(1, M.idiv(t, SG.Balance.BattleFoodPerTroops)); }
  function isHumanSide(m, s) { const g = SG.G; return !!(g && g.player >= 0 && m.setup && (s === 0 ? m.setup.attacker : m.setup.defender) === g.player); }

  // ================================================================ 地形分析 --
  // 只看 m.map（Node 的随机地形与浏览器的真实地形一样适用）
  function flood(m, srcs, block) {
    const W = m.W, H = m.H, map = m.map, d = new Int16Array(W * H).fill(999);
    const q = [];
    for (const s of srcs) { d[s.x * H + s.y] = 0; q.push(s.x * H + s.y); }
    // 花费 1–3 的小图：简单的 Dijkstra（每次取最小，图只有 234 格）
    const done = new Uint8Array(W * H);
    for (;;) {
      let bi = -1, bv = 999;
      for (let k = 0; k < q.length; k++) { const i = q[k]; if (!done[i] && d[i] < bv) { bv = d[i]; bi = k; } }
      if (bi < 0) break;
      const i = q[bi]; q.splice(bi, 1); done[i] = 1;
      const x = (i / H) | 0, y = i - x * H;
      for (const dd of SG.BattleModel.Dirs) {
        const nx = x + dd.x, ny = y + dd.y;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const t = map[nx][ny], c = Defs.terrainCost(t);
        if (c >= 99 || (block && block(nx, ny, t))) continue;
        const j = nx * H + ny, nd = d[i] + c;
        if (nd < d[j]) { d[j] = nd; q.push(j); }
      }
    }
    return d;
  }
  function analyze(m) {
    const W = m.W, H = m.H, map = m.map, c = m.castle;
    const pass = (x, y) => x >= 0 && y >= 0 && x < W && y < H && Defs.terrainCost(map[x][y]) < 99;
    const T = m.terrain || null;
    const bridge = new Set(((T && T.bridges) || []).map(b => b.x * H + b.y));
    // 城：城墙、城门、本城与城内（从本城出发不经城门走得到的格子）
    const fort = new Uint8Array(W * H);
    const gates = [];
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
      const t = map[x][y];
      if (t === Terrain.Wall || t === Terrain.Gate || t === Terrain.Castle) fort[x * H + y] = 1;
      if (t === Terrain.Gate) gates.push(P(x, y));
    }
    const inner = flood(m, [c], (x, y, t) => t === Terrain.Gate);
    let nIn = 0;
    for (let i = 0; i < W * H; i++) if (inner[i] <= 12) nIn++;
    if (nIn <= 24) for (let i = 0; i < W * H; i++) if (inner[i] <= 12) fort[i] = 1;
    const atkSrc = [];
    for (const u of m.units) if (u.side === 0) atkSrc.push(P(u.x, u.y));
    if (!atkSrc.length) for (let y = 0; y < H; y++) if (pass(0, y)) atkSrc.push(P(0, y));
    const dA = flood(m, atkSrc);
    // 正门：攻方走得最近的城门
    let front = null;
    for (const g of gates) if (!front || dA[g.x * H + g.y] < dA[front.x * H + front.y]) front = g;
    if (!front) front = P(c.x, c.y);
    const dG = flood(m, [front]);
    const best = dA[front.x * H + front.y];
    const costAt = i => Defs.terrainCost(map[(i / H) | 0][i % H]);
    const path = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) if (dA[i] < 999 && dG[i] < 999 && dA[i] + dG[i] - costAt(i) + 1 <= best + 2 && !fort[i]) path[i] = 1;
    // 到来路（corridor）的格数（不看地形）
    const pd = new Int16Array(W * H).fill(99);
    for (let i = 0; i < W * H; i++) if (path[i]) pd[i] = 0;
    for (let r = 0; r < 12; r++) for (let i = 0; i < W * H; i++) {
      if (pd[i] !== r) continue;
      const x = (i / H) | 0, y = i - x * H;
      for (const dd of SG.BattleModel.Dirs) { const nx = x + dd.x, ny = y + dd.y; if (nx >= 0 && ny >= 0 && nx < W && ny < H && pd[nx * H + ny] > r + 1) pd[nx * H + ny] = r + 1; }
    }
    const mid = (x) => x >= 3 && x <= W - 7;
    const ok = (x, y) => pass(x, y) && !fort[x * H + y];
    const tiles = [];
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) if (ok(x, y)) tiles.push(P(x, y));
    const I = p => p.x * H + p.y;
    // ---- 河：来路上的河川（涉渡）与桥；对岸（离城门更近一侧）的格子是半渡而击的阵地 ----
    const river = [], bank = [];
    for (const p of tiles) {
      const i = I(p);
      if (!mid(p.x) || pd[i] > 1 || dA[i] < CFG.postFar - 1) continue;
      if (map[p.x][p.y] === Terrain.River || bridge.has(i)) river.push(p);
    }
    // 河是否把战场隔断（不涉水只能走桥）：渡口 / 桥头是要隘
    const noFord = flood(m, atkSrc, (x, y, t) => t === Terrain.River);
    const barrier = noFord[I(front)] >= 999;
    // 对岸：攻方不过河就到不了（或要多绕 ≥ 4 步）的一侧；只看离城门远近会把阵地摆到河这边（涉水费步数），一开战就被围
    const farSide = i => noFord[i] >= 999 || noFord[i] - dA[i] >= 4;
    for (const r of river) for (const dd of SG.BattleModel.Dirs) {
      const n = P(r.x + dd.x, r.y + dd.y);
      if (!ok(n.x, n.y) || map[n.x][n.y] === Terrain.River || bridge.has(I(n))) continue;
      if (dG[I(n)] >= dG[I(r)] || !farSide(I(n))) continue;
      if (!bank.some(b => b.x === n.x && b.y === n.y)) bank.push(n);
    }
    bank.sort((a, b) => pd[I(a)] - pd[I(b)] || dG[I(a)] - dG[I(b)] || a.y - b.y);
    // ---- 要隘：来路穿过的一段窄口（同一列里连着的好走格子 ≤ 3 格，两侧是山、水、河或城墙），堵上它绕路要多走 ≥ 4 步 ----
    let choke = null;
    for (let x = 3; x <= W - 7; x++) {
      const good = y => ok(x, y) && Defs.terrainCost(map[x][y]) <= 2;
      for (let y = 0; y < H; y++) {
        if (!path[x * H + y] || !good(y) || (y > 0 && good(y - 1) && path[x * H + y - 1])) continue;
        let y0 = y, y1 = y;
        while (y0 > 0 && good(y0 - 1)) y0--;
        while (y1 < H - 1 && good(y1 + 1)) y1++;
        if (y1 - y0 + 1 > 3 || dA[x * H + y] < CFG.postFar) continue;
        const run = [];
        for (let k = y0; k <= y1; k++) run.push(P(x, k));
        const d2 = flood(m, atkSrc, (bx, by) => bx === x && by >= y0 && by <= y1);
        const gain = Math.min(99, d2[I(front)] - best);
        if (gain < 4) continue;
        const sc = gain * 2 - run.length * 3 + Math.min(dA[x * H + y], 14) * 0.6;   // 越窄、绕路越远、离攻方越远越好
        if (!choke || sc > choke.sc) choke = { x, tiles: run, kind: run.some(p => bridge.has(I(p))) ? 'bridge' : 'pass', sc, gain };
      }
    }
    // ---- 山丘：来路旁（2 格内）、战场后半的山丘 ----
    // 依山布阵：来路旁（不堵在来路上、也不挤在城门前）的山丘，离城门 3–7 步
    const hills = tiles.filter(p => map[p.x][p.y] === Terrain.Hill && p.x >= M.idiv(W, 2) - 3 && p.x <= W - 6 && pd[I(p)] <= 2 && dA[I(p)] >= CFG.postFar && dG[I(p)] >= 3 && dG[I(p)] <= 8)
      .sort((a, b) => (pd[I(a)] === 1 ? 0 : 1) - (pd[I(b)] === 1 ? 0 : 1) || Math.abs(dG[I(a)] - 5) - Math.abs(dG[I(b)] - 5) || a.y - b.y);
    // ---- 林地 / 山丘的掩蔽：来路旁 1–2 格（不在来路上）、战场中段 ----
    // 伏兵的藏身处：来路旁一两格的林地 / 山丘，离攻方出发处 ≥ 7、离城门 ≤ 8（杀出之后还退得回城里），林地、贴近来路、近城的优先
    const cover = tiles.filter(p => (map[p.x][p.y] === Terrain.Forest || map[p.x][p.y] === Terrain.Hill) && p.x >= 4 && p.x <= W - 4 && pd[I(p)] >= 1 && pd[I(p)] <= 2 && dA[I(p)] >= 7 && dG[I(p)] <= 8)
      .sort((a, b) => (map[b.x][b.y] === Terrain.Forest) - (map[a.x][a.y] === Terrain.Forest) || pd[I(a)] - pd[I(b)] || dG[I(a)] - dG[I(b)]);
    // ---- 城前列阵：城门外 3–4 格、离来路近的格子 ----
    const field = tiles.filter(p => p.x >= front.x - 4 && p.x <= front.x - 2 && Math.abs(p.y - front.y) <= 3 && map[p.x][p.y] !== Terrain.River)
      .sort((a, b) => Math.abs(a.x - (front.x - 3)) - Math.abs(b.x - (front.x - 3)) || Math.abs(a.y - front.y) - Math.abs(b.y - front.y));
    // ---- 侧翼（夹击）：城门外 2–4 格、来路南北 3–6 格，林地 / 山丘优先 ----
    const flankN = [], flankS = [];
    for (const p of tiles) {
      if (p.x < front.x - 5 || p.x > front.x + 1 || pd[I(p)] < 2 || map[p.x][p.y] === Terrain.River) continue;
      const dy = p.y - c.y;
      if (dy >= 3 && dy <= 6) flankN.push(p); else if (dy <= -3 && dy >= -6) flankS.push(p);
    }
    const cov = p => (map[p.x][p.y] === Terrain.Forest || map[p.x][p.y] === Terrain.Hill ? 0 : 1);
    for (const L of [flankN, flankS]) L.sort((a, b) => cov(a) - cov(b) || Math.abs(Math.abs(a.y - c.y) - 4) - Math.abs(Math.abs(b.y - c.y) - 4) || b.x - a.x);
    // ---- 攻方的粮草（劫粮的目标）：出发一侧靠南或靠北的边角 ----
    let ay = 0;
    for (const s of atkSrc) ay += s.y;
    ay = atkSrc.length ? ay / atkSrc.length : H / 2;
    let depot = null;
    for (const y of (ay >= H / 2 ? [1, 2, 0, 3] : [H - 2, H - 3, H - 1, H - 4])) {
      for (const x of [0, 1]) if (ok(x, y) && dA[x * H + y] < 999 && !atkSrc.some(s => s.x === x && s.y === y)) { depot = P(x, y); break; }
      if (depot) break;
    }
    // ---- 侧门：正门以外、城外一侧有路的城门 ----
    const sideGates = [];
    for (const g of gates) {
      if (g === front || (g.x === front.x && g.y === front.y)) continue;
      for (const dd of SG.BattleModel.Dirs) {
        const n = P(g.x + dd.x, g.y + dd.y);
        if (ok(n.x, n.y) && dA[I(n)] < 999) { sideGates.push({ gate: g, out: n }); break; }
      }
    }
    // ---- 奇遇的格子：战场中段、离双方差不多远、不在来路上；不在南北最边上一行（顶栏 / 底栏下面看不见）----
    const fair = p => p.y >= 1 && p.y <= H - 2 && Math.abs(dA[I(p)] - dG[I(p)]) <= 4 && dA[I(p)] >= 4 && dG[I(p)] >= 4 && pd[I(p)] >= 2;
    const mtnNb = p => SG.BattleModel.Dirs.some(d => p.x + d.x >= 0 && p.y + d.y >= 0 && p.x + d.x < W && p.y + d.y < H && map[p.x + d.x][p.y + d.y] === Terrain.Mountain);
    const encTiles = {
      cache: tiles.filter(p => fair(p) && (map[p.x][p.y] === Terrain.Hill || map[p.x][p.y] === Terrain.Forest)).sort((a, b) => mtnNb(b) - mtnNb(a) || pd[I(b)] - pd[I(a)]),
      herd: tiles.filter(p => fair(p) && map[p.x][p.y] === Terrain.Plain).sort((a, b) => pd[I(b)] - pd[I(a)]),
      hermit: tiles.filter(p => fair(p) && (map[p.x][p.y] === Terrain.Forest || map[p.x][p.y] === Terrain.Hill)).sort((a, b) => mtnNb(b) - mtnNb(a) || pd[I(b)] - pd[I(a)]),
    };
    // 地貌：山地多 / 林地多 / 水多
    let nM = 0, nF = 0, nW = 0;
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) { const t = map[x][y]; if (t === Terrain.Mountain || t === Terrain.Hill) nM++; else if (t === Terrain.Forest) nF++; else if (t === WATER) nW++; }
    return {
      fort, gates, front, sideGates, dA, dG, path, pd, river, bank, barrier, choke, hills, cover, field, flankN, flankS, depot, encTiles,
      mountainous: nM / (W * H), forested: nF / (W * H), watery: nW / (W * H),
      biome: T ? T.biome : null, culture: T ? T.culture : null, notes: T && T.notes ? T.notes.slice() : [],
      isFort: (x, y) => x >= 0 && y >= 0 && x < W && y < H && fort[x * H + y] === 1,
    };
  }

  // ================================================================ 方略 --
  function place(m, kind) {
    const g = m.ev.geo;
    if (kind === 'pass') return g.choke ? (g.choke.kind === 'bridge' ? '桥头' : '山口') : '要隘';
    if (kind === 'ford') return g.river.some(p => (m.terrain && m.terrain.bridges || []).some(b => b.x === p.x && b.y === p.y)) ? '桥头与渡口' : '渡口';
    return '';
  }
  // 各方略能否用、电脑的倾向（权重）。不取随机数
  function postureOptions(m) {
    const ev = m.ev, g = ev.geo;
    const defs = m.units.filter(u => u.side === 1 && u.alive), atks = m.units.filter(u => u.side === 0 && u.alive);
    const cmd = m.commander(1);
    const out = defs.filter(u => u !== cmd);
    const n = out.length;
    const adv = defs.length && atks.length ? advOf(m, defs, atks) : 1;
    const fA = foodDays(m, 0), fD = foodDays(m, 1);
    const left = SG.Balance.BattleDays;
    const ci = cmd ? cmd.gen.intel : 50, cw = cmd ? cmd.gen.war : 50;
    const maxIntel = Math.max(ci, ...out.map(u => u.gen.intel), 0);
    const o = {};
    // geo：地形上摆得开（玩家可选、测试可指定）；ok：电脑会考虑（兵力、粮草也合适；分兵出城的方略要城里还留得下两员部将）；w：电脑的倾向
    const add = (id, geo, ok, w, why) => { o[id] = { id, name: POSTURES[id].name, geo: !!geo, ok: !!(geo && ok), w: geo && ok ? Math.max(0, w) : 0, why: geo && ok ? '' : why }; };
    add('hold', true, true, 1.0 + (adv < 0.8 ? 1.6 : adv < 1 ? 0.6 : 0) + (fA < left * 0.7 ? 0.8 : 0) - (adv > 1.6 ? 0.5 : 0), '');
    add('sally', n >= 1, adv >= 0.85 || (adv >= 0.7 && cw >= 88), (adv >= 1.15 ? 1.0 + 2.2 * (adv - 1.15) : adv >= 0.95 ? 0.5 : 0.25) + (fD < left * 0.8 ? 0.8 : 0) + (cw >= 85 ? 0.3 : 0), n < 1 ? '无将可遣' : '兵力不足以野战');
    add('pass', n >= 1 && !!g.choke, adv >= 0.5 && n >= 2, 1.6 + (adv >= 0.8 ? 0.4 : 0), n < 1 ? '无将可遣' : !g.choke ? '来路上没有险要' : n < 2 ? '城中无人可守' : '兵力过弱');
    add('ford', n >= 1 && g.bank.length >= 1, adv >= 0.8 && g.barrier && n >= 3 && g.bank.length >= 2, 1.8, n < 1 ? '无将可遣' : !g.bank.length ? '来路上没有河' : n < 3 ? '城中无人可守' : !g.barrier ? '河可绕过，不成天险' : g.bank.length < 2 ? '对岸摆不开阵势' : '兵力过弱');
    add('hill', n >= 1 && g.hills.length >= 1, adv >= 0.65 && n >= 3, 0.6 + 0.3 * Math.min(3, g.hills.length), n < 1 ? '无将可遣' : !g.hills.length ? '来路旁没有山丘' : n < 3 ? '城中无人可守' : '兵力过弱');
    add('ambush', n >= 1 && g.cover.length >= 1, n >= 3, 0.7 + (maxIntel >= 75 ? 0.7 : 0) + (adv < 1 ? 0.3 : 0), n < 1 ? '无将可遣' : !g.cover.length ? '来路旁没有林木山丘可藏兵' : '城中无人可守');
    add('pincer', n >= 2 && (g.flankN.length + g.flankS.length) >= 1, adv >= 0.6 && n >= 3, 0.7 + (n >= 3 ? 0.3 : 0), n < 2 ? '至少需要两员部将' : n < 3 ? '城中无人可守' : '兵力过弱');
    add('raid', n >= 1 && !!g.depot, fA < left * 0.9 && n >= 3, 0.5 + (maxIntel >= 70 ? 0.4 : 0) + (fA < left * 0.8 ? 0.6 : 0), n < 1 ? '无将可遣' : n < 3 ? '城中无人可守' : '敌军粮草充足');
    return { list: ORDER.map(k => o[k]), adv, fA, fD };
  }
  // 部队强弱（选派出城的部将）
  const str = u => u.troops * (0.5 + u.gen.war / 200);
  function freeTile(m, p, u) { const o = m.unitAt(p.x, p.y); return m.passable(p.x, p.y) && (!o || o === u); }
  function setPost(u, role, p, k, aggr) { u.role = role; u.post = p ? P(p.x, p.y) : null; u.postK = k || 0; u.aggrMin = aggr || 0; }
  function station(m, us, tiles, role, k, aggr, spread) {
    const used = [];
    for (const u of us) {
      let t = null;
      for (const p of tiles) {
        if (used.some(q => q.x === p.x && q.y === p.y)) continue;
        if (spread && used.some(q => dist(q, p) < 2)) continue;
        if (freeTile(m, p, u)) { t = p; break; }
      }
      if (!t && spread) for (const p of tiles) if (!used.some(q => q.x === p.x && q.y === p.y) && freeTile(m, p, u)) { t = p; break; }
      if (!t) continue;
      u.x = t.x; u.y = t.y; used.push(t);
      setPost(u, role, t, k, aggr);
    }
    return used;
  }
  // 按方略布阵（先回到第五版的默认布阵，再把选派的部将移到阵地上）
  function applyPosture(m, id, by) {
    const ev = m.ev, g = ev.geo;
    const defs = m.units.filter(u => u.side === 1 && u.alive);
    for (const u of defs) { setPost(u, 'garrison', null, 0, 0); u.hidden = false; u.stealth = false; u.x = -1; u.y = -1; }
    const atkPos = m.units.filter(u => u.side !== 1).map(u => P(u.x, u.y));
    m.deploy();
    m.units.filter(u => u.side !== 1).forEach((u, i) => { u.x = atkPos[i].x; u.y = atkPos[i].y; });
    const cmd = m.commander(1);
    const out = defs.filter(u => u !== cmd).sort((a, b) => str(b) - str(a));
    const n = out.length;
    const front = g.front;
    let sent = [], k = 0;
    switch (id) {
      case 'sally':
        sent = out.slice(0, n >= 4 ? n - 1 : n);
        station(m, sent, g.field, 'field', 14, 0.6, true);
        break;
      case 'pass':
        sent = out.slice(0, Math.min(n >= 3 ? 3 : n, g.choke.tiles.length + 1));
        station(m, sent, g.choke.tiles.concat(neighborsBehind(m, g.choke.tiles)), 'pass', CFG.holdK, 0, false);
        break;
      case 'ford':
        sent = out.slice(0, Math.min(3, n >= 3 ? 3 : n));
        station(m, sent, g.bank, 'ford', CFG.holdK, 0, true);
        break;
      case 'hill':
        sent = out.slice(0, Math.min(3, n));
        station(m, sent, g.hills, 'hill', CFG.holdK, 0, false);
        break;
      case 'ambush':
        k = n >= 4 ? 2 : 1;
        sent = out.slice().sort((a, b) => (b.gen.war + b.gen.intel * 0.5) - (a.gen.war + a.gen.intel * 0.5)).slice(0, k);
        station(m, sent, g.cover, 'ambush', 30, 0, false);
        for (const u of sent) if (u.role === 'ambush') u.hidden = true;
        break;
      case 'pincer': {
        k = n >= 4 ? CFG.pincerN : 1;
        sent = out.slice(0, k);
        const side = g.flankN.length >= g.flankS.length ? g.flankN : g.flankS;
        station(m, sent, side.length ? side : g.flankN.concat(g.flankS), 'flank', 40, 0, false);
        // 屯在林中 / 山间的侧翼之军藏着，待敌军攻城时杀出（defPhase）
        for (const u of sent) if (u.role === 'flank' && (m.map[u.x][u.y] === Terrain.Forest || m.map[u.x][u.y] === Terrain.Hill)) u.hidden = true;
        break;
      }
      case 'raid': {
        sent = out.slice().sort((a, b) => (b.mobility - a.mobility) || (b.gen.war - a.gen.war)).slice(0, 1);
        // 出城门后沿南北边缘绕行：初始阵地在城外靠粮草一侧
        const toward = g.depot && g.depot.y < m.castle.y ? -1 : 1;
        const start = [];
        for (const p of g.field.concat(toward < 0 ? g.flankS : g.flankN)) start.push(p);
        start.sort((a, b) => (toward < 0 ? a.y - b.y : b.y - a.y));
        station(m, sent, start, 'raid', CFG.raidK, 0, false);
        // 劫粮之军趁夜潜行（u.stealth：两格内有敌军才现身），敌军不知其去向
        for (const u of sent) if (u.role === 'raid') { u.post = P(g.depot.x, g.depot.y); u.hidden = true; u.stealth = true; }
        break;
      }
      default: break;
    }
    // 留守的部将补满城门：第五版的默认布阵次序（本城、正门、正门外……）里被调走的空位由后面的人补上
    const left = defs.filter(u => u.role === 'garrison' && u !== cmd);
    if (left.length) {
      const spots = [P(m.castle.x, m.castle.y)].concat(g.gates.slice().sort((a, b) => dist(a, front) - dist(b, front)));
      for (const u of left) {
        if (g.isFort(u.x, u.y)) continue;
        for (const p of spots) if (freeTile(m, p, u)) { u.x = p.x; u.y = p.y; break; }
      }
    }
    ev.posture = { id, name: POSTURES[id].name, state: 'set', place: place(m, id), units: defs.filter(u => u.role !== 'garrison'), by: by || 'ai', day: m.day, msg: {} };
    m._aiS = m._aiS;   // 地图未变：电脑的静态缓存照用
    return ev.posture;
  }
  // 要隘后方（离城门更近一侧）的格子：要隘只有一两格时其余部将站在后面
  function neighborsBehind(m, tiles) {
    const g = m.ev.geo, H = m.H, out = [];
    for (const t of tiles) for (const dd of SG.BattleModel.Dirs) {
      const n = P(t.x + dd.x, t.y + dd.y);
      if (!m.passable(n.x, n.y) || g.isFort(n.x, n.y) || tiles.some(q => q.x === n.x && q.y === n.y)) continue;
      if (g.dG[n.x * H + n.y] >= g.dG[t.x * H + t.y]) continue;
      if (!out.some(q => q.x === n.x && q.y === n.y)) out.push(n);
    }
    return out;
  }
  function choosePosture(m, forced) {
    const ev = m.ev;
    const opt = ev.options = postureOptions(m);
    const ws = {};
    for (const o of opt.list) ws[o.id] = o.w;
    const drawn = wpick(ev.rng, ws) || 'hold';   // 指定了方略也照取一个随机数：之后的山贼 / 奇遇与不指定时相同
    let id = forced && opt.list.some(o => o.id === forced && o.geo) ? forced : drawn;
    // 电脑的推荐（玩家守城时菜单上标出）：权重最高的一项
    let best = 'hold', bw = -1;
    for (const o of opt.list) if (o.ok && o.w > bw) { bw = o.w; best = o.id; }
    ev.pick = best;
    if (forced === 'pick') id = best;
    return applyPosture(m, id, 'ai');
  }

  // ================================================================ 攻方的打法 --
  function chooseApproach(m) {
    const ev = m.ev, g = ev.geo, rng = ev.rng;
    const atks = m.units.filter(u => u.side === 0 && u.alive && !u.commander).sort((a, b) => b.mobility - a.mobility || str(b) - str(a));
    ev.approach = { id: 'direct', units: [] };
    if (atks.length < 2) return;
    const visibleOut = m.units.filter(u => u.side === 1 && u.alive && !u.hidden && !g.isFort(u.x, u.y));
    const r = rng.nextDouble();
    if (!visibleOut.length && g.sideGates.length && r < 0.45) {
      // 守军都在城里：分兵绕攻侧门
      const sg = pick(rng, g.sideGates);
      const k = atks.length >= 4 ? 2 : 1;
      for (const u of atks.slice(0, k)) { u.wp = P(sg.out.x, sg.out.y); u.wpK = 45; ev.approach.units.push(u); }
      ev.approach.id = 'flank';
    } else if (visibleOut.length && (ev.posture.id === 'pass' || ev.posture.id === 'ford' || ev.posture.id === 'hill') && r < 0.55) {
      // 守军据守险要：另寻一处渡口 / 山路绕过去
      const held = visibleOut.map(u => P(u.x, u.y));
      const H = m.H;
      let alt = null, bs = -1;
      const cands = g.river.length ? g.river : [];
      for (const p of cands.concat(g.cover)) {
        const d = Math.min(...held.map(h => dist(h, p)));
        if (d < 3 || g.dA[p.x * H + p.y] >= 999) continue;
        const s = d - g.pd[p.x * H + p.y];
        if (s > bs) { bs = s; alt = p; }
      }
      if (alt) {
        for (const u of atks.slice(0, 1)) { u.wp = P(alt.x, alt.y); u.wpK = 40; ev.approach.units.push(u); }
        ev.approach.id = 'around';
      }
    }
  }

  // ================================================================ 山贼 --
  function bandRoll(m, forced) {
    const ev = m.ev, s = m.setup;
    if (forced === false) return null;
    const g = ev.geo;
    const c = s.target || {};
    const order = typeof c.order === 'number' ? c.order : 50;
    let p = CFG.bandP + Math.max(0, (50 - order) / 50) * CFG.bandOrder;
    const wild = g.mountainous > 0.3 || g.forested > 0.3 || g.watery > 0.15 || g.biome === 'steppe' || g.biome === 'desert' || g.biome === 'alpine' || g.biome === 'savanna';
    if (wild) p += CFG.bandWild;
    if (c.owner < 0) p += 0.04;
    p = Math.min(CFG.bandMax, p);
    const r = ev.rng.nextDouble();
    if (!forced && r >= p) return null;
    // 种类：草原 / 荒漠的马贼与沙盗，近水的海寇，山地的山贼，其余流寇
    let type = typeof forced === 'string' && BANDS[forced] ? forced : null;
    if (!type) {
      const cult = SG.cultureBase ? SG.cultureBase(g.culture || 'han') : 'han';
      if (g.biome === 'desert' || cult === 'arab') type = 'sha';
      else if (g.biome === 'steppe' || g.biome === 'savanna' || cult === 'steppe' || cult === 'sarmatian') type = 'ma';
      else if (g.watery > 0.12 || (s.src && SG.linkIsSea && SG.linkIsSea(s.src.id, c.id))) type = 'hai';
      else if (g.mountainous > 0.22 || g.forested > 0.3) type = 'shan';
      else type = 'liu';
    }
    return type;
  }
  function mkGen(m, name, war, intel, troops, culture, o) {
    return Object.assign({
      id: genId--, name, war, intel, pol: 20 + (intel >> 2), faction: -1, city: -1, loyalty: 0, troops, training: 55,
      hidden: false, dead: false, formation: 0, moved: false, exp: 0, level: 1, specials: [], tactics: [], record: null,
      culture: culture || 'han', synthetic: true,
    }, o || {});
  }
  function spawnBand(m, type, forcedLate) {
    const ev = m.ev, rng = ev.rng, g = ev.geo;
    const B = BANDS[type];
    const fighters = m.units.filter(u => u.side < 2 && u.alive);
    const avg = fighters.reduce((n, u) => n + u.troops, 0) / Math.max(1, fighters.length);
    const n = CFG.bandSize[0] + Math.floor(rng.nextDouble() * (CFG.bandSize[1] - CFG.bandSize[0] + 1));
    const culture = g.culture || cultureOfCity(m.setup.target) || 'han';
    const names = B.lead.slice();
    const late = forcedLate === true || (forcedLate !== false && rng.nextDouble() < CFG.late);
    const band = ev.band = { type, name: B.name, units: [], late, arrive: late ? CFG.lateDay[0] + Math.floor(rng.nextDouble() * (CFG.lateDay[1] - CFG.lateDay[0] + 1)) : 1, edge: rng.nextDouble() < 0.5 ? 0 : m.H - 1, fled: false, troops0: 0, culture };
    for (let i = 0; i < n; i++) {
      const lead = i === 0;
      const nm = names.splice(Math.floor(rng.nextDouble() * names.length), 1)[0] || B.name;
      const war = lead ? CFG.bandLead[0] + Math.floor(rng.nextDouble() * (CFG.bandLead[1] - CFG.bandLead[0] + 1)) : CFG.bandWar[0] + Math.floor(rng.nextDouble() * (CFG.bandWar[1] - CFG.bandWar[0] + 1));
      const k = CFG.bandK[0] + rng.nextDouble() * (CFG.bandK[1] - CFG.bandK[0]);
      const troops = M.clamp(Math.round(avg * k * (lead ? 1.15 : 1) / 10) * 10, CFG.bandMin, CFG.bandMax);   // 一股合计约为一支普通部队的 0.6–1.7 倍
      const gen = mkGen(m, nm, war, 20 + Math.floor(rng.nextDouble() * 30), troops, culture, { training: 45 + Math.floor(rng.nextDouble() * 25), band: type });
      const u = new SG.BUnit({ gen, side: BAND, x: -1, y: -1 });
      u.troops0 = troops;
      u.band = type; u.bandLead = lead;
      u.morale = 60 + (lead ? 8 : 0);
      u.formation = 0;
      band.units.push(u);
      band.troops0 += troops;
    }
    if (!late) placeBand(m, band, true);
    else for (const u of band.units) { u.alive = false; u.pending = true; }
    for (const u of band.units) { m.units.push(u); u.formation = m.aiFormation(u); }
    return band;
  }
  function cultureOfCity(c) {
    try { if (c && SG.CultureArt && SG.CultureArt.cultureOfCity) return SG.CultureArt.cultureOfCity(c); } catch (e) { /* 无文化数据 */ }
    return null;
  }
  // 摆上战场：开战时在中段南北边缘的林地 / 山丘；迟到的从南北边缘杀入
  function placeBand(m, band, atStart) {
    const g = m.ev.geo, H = m.H, W = m.W;
    const edge = band.edge;
    const cands = [];
    for (let x = 4; x <= W - 7; x++) for (let y = 0; y < H; y++) {
      if (!m.passable(x, y) || g.isFort(x, y) || m.unitAt(x, y)) continue;
      if (m.map[x][y] === Terrain.River) continue;
      const de = Math.abs(y - edge);
      if (de > (atStart ? 3 : 1)) continue;
      const near = m.units.some(o => o.alive && o.side < 2 && dist(o, P(x, y)) <= 3);
      if (near) continue;
      const t = m.map[x][y];
      // 开战即在的山寨离边缘一行（贴边会被顶栏 / 底栏挡住）；迟到的从边上杀入
      cands.push({ p: P(x, y), s: (atStart ? Math.abs(de - 1) : de) * 2 + (t === Terrain.Forest || t === Terrain.Hill ? 0 : 1.5) + Math.abs(x - W / 2) * 0.3 });
    }
    cands.sort((a, b) => a.s - b.s || a.p.x - b.p.x || a.p.y - b.p.y);
    const used = [];
    for (const u of band.units) {
      let t = null;
      for (const c of cands) {
        if (used.some(q => q.x === c.p.x && q.y === c.p.y)) continue;
        if (used.length && Math.min(...used.map(q => dist(q, c.p))) > 2) continue;
        t = c.p; break;
      }
      if (!t) for (const c of cands) if (!used.some(q => q.x === c.p.x && q.y === c.p.y)) { t = c.p; break; }
      if (!t) return false;
      used.push(t);
    }
    band.units.forEach((u, i) => { u.x = used[i].x; u.y = used[i].y; u.alive = true; u.pending = false; u.home = P(used[i].x, edge); });
    return true;
  }

  // ================================================================ 奇遇 --
  function encRoll(m, forced) {
    if (forced === false) return null;
    const ev = m.ev;
    const r = ev.rng.nextDouble();
    if (!forced && r >= CFG.encP) return null;
    const g = ev.geo;
    const ws = {};
    for (const k in CFG.encW) ws[k] = CFG.encW[k];
    if (!g.encTiles.cache.length) ws.cache = 0;
    if (!g.encTiles.herd.length) ws.herd = 0;
    if (!g.encTiles.hermit.length) ws.hermit = 0;
    if (g.biome === 'steppe' || g.biome === 'savanna') ws.herd *= 2;
    if (g.mountainous > 0.25) { ws.cache *= 1.5; ws.hermit *= 1.4; }
    const kind = typeof forced === 'string' && ENC[forced] ? forced : wpick(ev.rng, ws);
    return kind;
  }
  function placeEnc(m, kind) {
    const ev = m.ev, g = ev.geo, rng = ev.rng, W = m.W, H = m.H;
    const enc = ev.enc = { kind, name: ENC[kind].name, tile: null, unit: null, claimed: -1, done: false, item: null, culture: g.culture || 'han' };
    if (kind === 'cache' || kind === 'herd') {
      const list = g.encTiles[kind].filter(p => !m.unitAt(p.x, p.y));
      const p = list.length ? list[Math.floor(rng.nextDouble() * Math.min(4, list.length))] : null;
      if (!p) { ev.enc = null; return null; }
      enc.tile = P(p.x, p.y);
      // 秘藏：本城的隐藏宝物（线索文字）
      if (kind === 'cache') { const h = hiddenHere(m); if (h) enc.clue = h.clue || null; }
      return enc;
    }
    let tile = null;
    if (kind === 'hermit') {
      const list = g.encTiles.hermit.filter(p => !m.unitAt(p.x, p.y));
      tile = list.length ? list[Math.floor(rng.nextDouble() * Math.min(4, list.length))] : null;
    } else {
      // 商队：从南或北边缘的中段进场，向另一边走
      const ys = rng.nextDouble() < 0.5 ? 0 : H - 1;
      enc.exitY = ys === 0 ? H - 1 : 0;
      for (const dx of [0, 1, -1, 2, -2, 3, -3]) {
        const x = M.idiv(W, 2) - 1 + dx;
        if (m.passable(x, ys) && !m.unitAt(x, ys) && !g.isFort(x, ys)) { tile = P(x, ys); break; }
      }
    }
    if (!tile) { ev.enc = null; return null; }
    const L = ENC[kind].lead;
    const nm = L[Math.floor(rng.nextDouble() * L.length)];
    const gen = kind === 'hermit'
      ? mkGen(m, nm, 92 + Math.floor(rng.nextDouble() * 7), 60 + Math.floor(rng.nextDouble() * 25), 700 + 10 * Math.floor(rng.nextDouble() * 30), enc.culture, { training: 90, enc: 'hermit' })
      : mkGen(m, nm, 30 + Math.floor(rng.nextDouble() * 15), 45, 500 + 10 * Math.floor(rng.nextDouble() * 30), enc.culture, { training: 40, enc: 'caravan' });
    const u = new SG.BUnit({ gen, side: BAND, x: tile.x, y: tile.y });
    u.troops0 = gen.troops; u.enc = kind; u.morale = kind === 'hermit' ? 90 : 55;
    m.units.push(u);
    u.formation = m.aiFormation(u);
    enc.unit = u;
    return enc;
  }
  function hiddenHere(m) {
    const I = SG.Items, c = m.setup && m.setup.target;
    if (!I || I.enabled === false || !SG.G || !SG.G.items || typeof I.hiddenIn !== 'function' || !c || !c.key) return null;
    try { return I.hiddenIn(c)[0] || null; } catch (e) { return null; }
  }
  // 奖励的宝物：秘藏先给本城的隐藏宝物；否则一定概率给世上没有实例的史诗（商店 / 武林大会的异域奇珍，唯一性照 items.js），再否则商店珍品
  const HORSES = ['horse', 'warhorse', 'pony'];   // 野马群只出马（不出战象、骆驼、战车）
  function pickItem(m, kind) {
    const I = SG.Items, g = SG.G, D = SG.ItemsData;
    if (!I || I.enabled === false || !g || !g.items || !D || !D.items) return null;
    const sid = g.scenario === 'world' ? 'world' : 'classic';
    const rng = m.ev.rng;
    if (kind === 'cache') { const h = hiddenHere(m); if (h) return { id: h.item, hidden: true }; }
    const kindOf = it => (it.availability && it.availability[sid] ? it.availability[sid].kind : null);
    const relics = new Set([].concat((D[sid] && D[sid].tournament && D[sid].tournament.title3) || [], (D[sid] && D[sid].tournament && D[sid].tournament.title5) || []));
    const typeOk = it => kind === 'hermit' ? it.cat === 'weapon' : kind === 'herd' ? it.slot === 'mount' && HORSES.indexOf(it.type) >= 0 : kind === 'caravan' ? (it.slot === 'treasure' || it.slot === 'mount' || it.cat === 'weapon') : true;
    const epics = D.items.filter(it => it.rarity === 'epic' && typeOk(it) && !relics.has(it.id) && (kindOf(it) === 'shop' || kindOf(it) === 'tournament') && I.count(it.id) === 0);
    const pE = kind === 'herd' ? 0.4 : kind === 'cache' ? 0.3 : 0.25;
    if (epics.length && rng.nextDouble() < pE) return { id: epics[Math.floor(rng.nextDouble() * epics.length)].id };
    const types = kind === 'herd' ? HORSES : null;
    let pool = [];
    try { pool = I.pool({ rarity: 'rare', types }).filter(id => { const it = I.get(id); return it && typeOk(it); }); } catch (e) { pool = []; }
    if (!pool.length) try { pool = I.pool({ rarity: 'rare' }); } catch (e) { pool = []; }
    if (pool.length) return { id: pool[Math.floor(rng.nextDouble() * pool.length)] };
    let unc = [];
    try { unc = I.pool({ rarity: 'uncommon', types }); } catch (e) { unc = []; }
    return unc.length ? { id: unc[Math.floor(rng.nextDouble() * unc.length)] } : null;
  }
  function factionOf(m, side) { const s = m.setup; return side === 0 ? s.attacker : s.defender; }
  function cityOf(m, side) { const s = m.setup; return side === 0 ? (s.src || null) : (s.target || null); }
  function giveItem(m, side, pickd, why) {
    if (!pickd) return null;
    const I = SG.Items, f = factionOf(m, side);
    if (!I || f == null || f < 0) return null;
    let uid = null;
    try { uid = I.award(f, pickd.id, { why: why || 'battle' }); } catch (e) { uid = null; }
    if (uid == null) return null;
    if (pickd.hidden) { try { const st = SG.G.items; if (st && Array.isArray(st.hiddenFound) && st.hiddenFound.indexOf(pickd.id) < 0) st.hiddenFound.push(pickd.id); } catch (e) { /* 忽略 */ } }
    const it = I.get(pickd.id);
    return { id: pickd.id, uid, name: it ? (I.displayName ? I.displayName(it) : it.name) : pickd.id, rarity: it ? it.rarity : 'rare' };
  }
  function addGold(m, side, n) {
    const c = cityOf(m, side);
    if (c && typeof c.gold === 'number') { c.gold += n; return n; }
    return 0;
  }
  function lootOf(m, side) { const L = m.ev.loot; return L[side] || (L[side] = { gold: 0, food: 0, items: [], horses: 0, bands: 0 }); }
  // 夺得奇遇：side 方的 by 部（可为 null）
  function claimEnc(m, side, by) {
    const ev = m.ev, enc = ev.enc;
    if (!enc || enc.done) return null;
    enc.done = true; enc.claimed = side;
    const L = lootOf(m, side);
    const it = giveItem(m, side, pickItem(m, enc.kind), 'battle');
    if (it) { enc.item = it; L.items.push(it); }
    let gold = 0;
    if (enc.kind === 'caravan') gold = addGold(m, side, 300 + 10 * Math.floor(ev.rng.nextDouble() * 50));
    if (enc.kind === 'cache') gold = addGold(m, side, 100 + 10 * Math.floor(ev.rng.nextDouble() * 20));
    L.gold += gold;
    if (enc.kind === 'herd' && by && by.alive) { m.addMod(by, { src: 'herd', move: 1, days: 99 }); L.horses++; }
    const who = by ? by.gen.name : (side === 0 ? '攻方' : '守方');
    const what = enc.kind === 'hermit' ? '击败了' + (enc.unit ? enc.unit.gen.name : '隐士') : enc.kind === 'caravan' ? '截下了' + (enc.unit ? enc.unit.gen.name : '商队') : enc.kind === 'cache' ? '寻得秘藏' : '收服了野马群';
    news(m, who + what + (it ? '，得到「' + it.name + '」！' : '！'), { kind: 'enc', side, item: it, gold, at: enc.tile || (enc.unit ? P(enc.unit.x, enc.unit.y) : null), enc: enc.kind, by });
    return it;
  }

  // ================================================================ 初始化 --
  E.init = function (m) {
    const s = m.setup || {}, o = s.events === undefined ? {} : s.events;
    if (o === false || !SG.BattleModel || SG.BattleModel.events === false) return null;
    const seed = Math.floor(SG.Random.value() * 2147483647);
    const ev = m.ev = {
      rng: SG.SeededRandom(seed), seed, geo: null, posture: null, options: null, pick: 'hold', approach: null,
      band: null, enc: null, depot: null, raided: false, news: [], arrived: [], loot: [null, null], msg: {},
    };
    Object.defineProperty(m, 'ev', { value: ev, writable: true, enumerable: false, configurable: true });
    ev.geo = analyze(m);
    ev.depot = ev.geo.depot;
    choosePosture(m, o.posture);
    const bt = bandRoll(m, o.bandits);
    if (bt) spawnBand(m, bt, o.late);
    const ek = encRoll(m, o.encounter);
    if (ek) placeEnc(m, ek);
    chooseApproach(m);
    return ev;
  };
  // 玩家守城时改选方略（开战前）
  E.setPosture = function (m, id) {
    if (!on(m) || !POSTURES[id]) return null;
    const o = m.ev.options && m.ev.options.list.find(x => x.id === id);
    if (o && !o.geo) return null;
    const p = applyPosture(m, id, 'player');
    for (const u of m.units) if (u.side === 0) { u.wp = null; u.wpK = 0; }
    chooseApproach(m);
    return p;
  };
  E.postureOptions = function (m) { return on(m) ? (m.ev.options || postureOptions(m)) : null; };

  // ================================================================ 每方行动开始 --
  // 有贼寇（在场，或今日该到）时守方之后多一个「贼寇行动」
  E.hasPhase = function (m) {
    if (!on(m)) return false;
    for (const u of m.units) if (u.side === BAND && (u.alive || (u.pending && m.ev.band && m.day >= m.ev.band.arrive))) return true;
    return false;
  };
  E.actionPoints = function (m) { let n = 0; for (const u of m.units) if (u.side === BAND && u.alive) n++; return Math.max(1, n); };
  E.phase = function (m, side) {
    if (!on(m) || m.result !== 0) return;
    if (side === 1) defPhase(m);
    else if (side === 0) atkPhase(m);
    else bandPhase(m);
  };
  function defPhase(m) {
    const ev = m.ev, P0 = ev.posture;
    if (!P0) return;
    const defs = m.units.filter(u => u.side === 1 && u.alive), atks = m.units.filter(u => u.side === 0 && u.alive);
    if (!atks.length) return;
    const human = isHumanSide(m, 1);
    const posted = defs.filter(u => u.role && u.role !== 'garrison');
    const g = ev.geo, H = m.H;
    // 伏兵久候不至：现身撤回
    for (const u of posted) if (u.hidden && u.role === 'ambush' && m.day >= CFG.ambushReveal) {
      u.hidden = false; setPost(u, 'garrison', null, 0, 0);
      if (!P0.msg.ambushOut) { P0.msg.ambushOut = 1; news(m, '伏兵久候不至，' + u.gen.name + '部现身撤回城中。', { kind: 'posture', side: 1, at: P(u.x, u.y) }); }
    }
    // 伏兵已现身（杀出过、或被识破）：不再死守藏身处，交回电脑的寻常打法（能打就打、不利就退回城边）
    for (const u of posted) if ((u.role === 'ambush' || u.role === 'rear') && !u.hidden) setPost(u, 'garrison', null, 0, 0);
    // 敌军越过伏兵直扑城下：伏兵从背后杀出（仍藏着，走出来现身时头一击算伏击）
    if (!P0.msg.rear && atks.some(a => g.dG[a.x * H + a.y] <= 3)) {
      const lurk = posted.filter(u => u.hidden && u.role === 'ambush');
      if (lurk.length) { P0.msg.rear = 1; for (const u of lurk) setPost(u, 'rear', P(u.x, u.y), 4, 0.9); }
    }
    // 出城的部队折损过半，或敌军已绕过阵地逼近城下：收兵回城
    const field = posted.filter(u => u.role === 'field' || u.role === 'pass' || u.role === 'ford' || u.role === 'hill');
    if (field.length && P0.state !== 'fallback') {
      let t = 0, t0 = 0;
      for (const u of P0.units) { t0 += u.troops0 || 0; if (u.alive) t += u.troops; }
      const past = atks.filter(a => g.dG[a.x * H + a.y] <= 3).length;
      const lineLost = (P0.id === 'pass' || P0.id === 'ford' || P0.id === 'hill') && past >= Math.max(1, Math.ceil(atks.length / 2));
      if (t < t0 * CFG.fallback || lineLost) {
        P0.state = 'fallback';
        for (const u of field) setPost(u, 'garrison', null, 0, 0);
        if (!human) news(m, lineLost ? '敌军绕过阵地直逼城下，守军收兵回城！' : '前军失利，守军收兵回城！', { kind: 'posture', side: 1 });
      }
    }
    // 内外夹击：敌军逼近城门时，城外之军杀出
    const flank = posted.filter(u => u.role === 'flank');
    if (flank.length && !P0.msg.pincer) {
      const near = atks.some(a => g.dG[a.x * H + a.y] <= 3);
      if (near) {
        P0.msg.pincer = 1;
        for (const u of flank) { u.postK = 4; u.aggrMin = 0.9; if (!u.hidden) u.strike = true; }   // 藏着的等走出来再现身（头一击算伏击）
        if (!human) news(m, flank.map(u => u.gen.name).join('、') + '部自城外杀出，夹击攻城之敌！', { kind: 'posture', side: 1, at: P(flank[0].x, flank[0].y) });
      }
    }
    // 劫粮的部队折损过半：回师；出城的单支部队折损四成以上：自行退回城中
    for (const u of posted) if (u.role === 'raid' && u.troops < (u.troops0 || u.troops) * 0.5) { setPost(u, 'garrison', null, 0, 0); u.hidden = false; u.stealth = false; }
    for (const u of posted) if (u.role !== 'garrison' && u.role !== 'raid' && u.role !== 'ambush' && u.troops < (u.troops0 || u.troops) * CFG.fallback) setPost(u, 'garrison', null, 0, 0);
    // 据城死守转出击（电脑 aiPlan 的 aggr 在实力占优时自动出城；这里只是告诉玩家）
    if (!human && !P0.msg.sally && (P0.id === 'hold' || P0.state === 'fallback') && m.day >= 3) {
      const adv = advOf(m, defs, atks);
      if (adv >= (SG.BattleModel.AI.sallyAdv + 0.1)) { P0.msg.sally = 1; news(m, '攻方疲敝，守军开城出击！', { kind: 'posture', side: 1 }); }
    }
  }
  function atkPhase(m) {
    const ev = m.ev, g = ev.geo, H = m.H;
    const atks = m.units.filter(u => u.side === 0 && u.alive);
    // 路标：走到了、或已与敌接战就撤掉
    for (const u of atks) if (u.wp) {
      if (dist(u, u.wp) <= 1 || m.adjacentEnemies(u).length || m.day >= 14) { u.wp = null; u.wpK = 0; }
    }
    // 守方的劫粮部队逼近粮草：离得最近的部将回防
    if (ev.depot && !ev.raided) {
      const raiders = m.units.filter(u => u.side === 1 && u.alive && !u.hidden && dist(u, ev.depot) <= 8);
      const guard = atks.some(a => dist(a, ev.depot) <= 2);
      if (raiders.length && !guard) {
        const cands = atks.filter(a => !a.commander && !a.wp).sort((a, b) => dist(a, ev.depot) - dist(b, ev.depot));
        if (cands.length) { cands[0].wp = P(ev.depot.x, ev.depot.y); cands[0].wpK = 40; }
        if (!ev.msg.depot && !isHumanSide(m, 0)) { ev.msg.depot = 1; news(m, '攻方分兵回防粮草。', { kind: 'posture', side: 0 }); }
      }
    }
    void g; void H;
  }
  function bandPhase(m) {
    const ev = m.ev, band = ev.band;
    // 迟到的贼寇杀到
    if (band && band.late && !band.in && m.day >= band.arrive) {
      if (placeBand(m, band, false)) {
        band.in = true;
        for (const u of band.units) { ev.arrived.push(u); }
        news(m, band.name + '自' + (band.edge === 0 ? '南' : '北') + '面杀入战场，见人便抢！', { kind: 'band', side: BAND, at: P(band.units[0].x, band.units[0].y) });
      } else band.arrive = m.day + 1;
    }
    // 逃散：整股折损过半或士气低落；单支兵力不足三成
    if (band && !band.fled) {
      const al = band.units.filter(u => u.alive);
      const t = al.reduce((n, u) => n + u.troops, 0), mo = al.length ? al.reduce((n, u) => n + u.morale, 0) / al.length : 0;
      if (al.length && (t < band.troops0 * CFG.fleeLoss || mo < CFG.fleeMorale)) {
        band.fled = true;
        for (const u of al) u.flee = true;
        news(m, band.name + '抵挡不住，四散奔逃！', { kind: 'band', side: BAND, at: P(al[0].x, al[0].y) });
      }
      for (const u of al) if (!u.flee && u.troops < (u.troops0 || u.troops) * CFG.fleeUnit) u.flee = true;
      // 劫掠已足：到场 stay 天后整股撤走
      if (!band.fled && al.length && (!band.late || band.in) && m.day >= band.arrive + CFG.stay) {
        band.fled = true;
        for (const u of al) u.flee = true;
        news(m, band.name + '劫掠已足，呼啸而去。', { kind: 'band', side: BAND, at: P(al[0].x, al[0].y) });
      }
    }
    // 逃到边缘的贼寇、走出战场的商队离场
    for (const u of m.units) {
      if (u.side !== BAND || !u.alive) continue;
      const atEdge = u.y === 0 || u.y === m.H - 1;
      if (u.flee && atEdge) { u.alive = false; u.left = true; news(m, u.gen.name + '逃出了战场。', { kind: 'leave', side: BAND, unit: u }); }
      else if (u.enc === 'caravan' && ev.enc && u.y === ev.enc.exitY) {
        u.alive = false; u.left = true; ev.enc.done = true;
        news(m, u.gen.name + '已经远去。', { kind: 'leave', side: BAND, unit: u });
      }
    }
  }

  // ================================================================ 移动 --
  // 伏兵对 side 方不可见
  function hiddenFoes(m, u) { return m.units.filter(o => o.alive && o.hidden && o.side !== u.side); }
  E.hiddenFrom = function (o, side) { return !!(o && o.hidden && o.side !== side); };
  // 沿路径走：走到伏兵身边时中止并中伏；智力 ≥ 85 的部队在两格内识破伏兵（伏兵现身，不中伏）。
  // 返回 { to, path, ambush: [{ unit, res }], spotted: [BUnit], claim, raid }
  E.onMove = function (m, u, to) {
    const ev = m.ev;
    const out = { from: P(u.x, u.y), to: P(to.x, to.y), path: null, ambush: [], spotted: [], claim: null, raid: null, stopped: false };
    const hid = hiddenFoes(m, u);
    if (hid.length) {
      const path = m.pathTo(u, to);
      let stop = path.length ? path[path.length - 1] : P(to.x, to.y);
      for (let k = 1; k < path.length; k++) {
        const p = path[k];
        // 识破的伏兵就站在路上（或终点）：停在它跟前
        const o = m.unitAt(p.x, p.y);
        if (o && o.side !== u.side && !o.hidden) { stop = path[k - 1]; out.stopped = true; break; }
        for (const h of hid) if (h.hidden && u.gen.intel >= 85 && dist(h, p) === 2) { h.hidden = false; out.spotted.push(h); }
        if (hid.some(h => h.hidden && dist(h, p) === 1)) { stop = p; out.stopped = k < path.length - 1; break; }
      }
      const cut = path.findIndex(p => p.x === stop.x && p.y === stop.y);
      out.path = cut >= 0 ? path.slice(0, cut + 1) : path;
      out.to = P(stop.x, stop.y);
    }
    u.movedThisAct = (u.movedThisAct | 0) + dist(u, out.to);
    u.x = out.to.x; u.y = out.to.y;
    // 伏兵移动：落在林地 / 山丘且两格内没有敌军时仍然藏着，否则现身
    // 潜行的劫粮之军：两格内有敌军时现身（不看地形）
    // 伏兵（非潜行）自己走出来现身：这一轮的头一击算伏击（u.strike，见 BattleModel.posMods）
    if (u.hidden) {
      const t = m.map[u.x][u.y];
      if ((!u.stealth && !(t === Terrain.Forest || t === Terrain.Hill)) || m.units.some(o => o.alive && o.side !== u.side && dist(o, u) <= 2)) {
        if (!u.stealth && u.side < 2) { u.strike = true; news(m, u.gen.name + '部伏兵杀出！', { kind: 'reveal', side: u.side, at: P(u.x, u.y), unit: u }); }
        u.hidden = false; u.stealth = false;
      }
    }
    for (const h of out.spotted) news(m, u.gen.name + '识破了' + h.gen.name + '部的埋伏！', { kind: 'spot', side: u.side, at: P(h.x, h.y), unit: h });
    // 中伏：相邻的伏兵（至多两支）先打一轮；两格内的伏兵一同现身；中伏的部队失去本次行动
    const adj = hid.filter(h => h.hidden && h.alive && dist(h, u) === 1);
    if (adj.length) {
      for (const h of hid) if (h.hidden && dist(h, u) <= 2) h.hidden = false;
      news(m, '伏兵四起！' + adj.map(h => h.gen.name).join('、') + '部杀出！', { kind: 'ambush', side: adj[0].side, at: P(u.x, u.y), unit: u });
      for (const h of adj.slice(0, 2)) {
        if (!u.alive || m.result !== 0) break;
        const beforeA = h.troops, beforeT = u.troops;
        const res = m.attack(h, u, { ambush: true });
        out.ambush.push({ unit: h, res, beforeA, beforeT });
      }
      if (u.alive && m.side === u.side) m.spend(u);
      for (const h of adj) if (h.role === 'ambush') setPost(h, 'field', P(h.x, h.y), 10, 0.5);
    }
    if (!u.alive) return out;
    // 奇遇：踏上秘藏 / 野马群
    const enc = ev.enc;
    if (enc && !enc.done && enc.tile && u.side < 2 && u.x === enc.tile.x && u.y === enc.tile.y) out.claim = claimEnc(m, u.side, u) || true;
    // 劫粮：守方部队到了攻方粮草旁（一格内）且攻方无人看守
    const d = ev.depot;
    if (d && !ev.raided && u.side === 1 && dist(u, d) <= 1 && !m.units.some(a => a.alive && a.side === 0 && dist(a, d) <= 1)) {
      ev.raided = true;
      const lost = Math.floor(m.food[0] * CFG.raidFood);
      m.food[0] -= lost;
      for (const a of m.units) if (a.alive && a.side === 0) a.morale = Math.max(0, a.morale - CFG.raidMorale);
      out.raid = { lost };
      lootOf(m, 1).food += lost;
      news(m, u.gen.name + '部劫了攻方的粮草！攻方军粮 −' + lost + '，士气下挫。', { kind: 'raid', side: 1, at: P(d.x, d.y) });
      if (u.role === 'raid') setPost(u, 'garrison', null, 0, 0);
      u.hidden = false; u.stealth = false;
    }
    return out;
  };

  // ================================================================ 溃散 --
  // 贼寇 / 奇遇的部队被击溃：战利品归出手的一方（m._actor）
  E.onRout = function (m, u) {
    if (!on(m) || u.side !== BAND || u._evDone) return;
    u._evDone = true;
    const by = m._actor && m._actor.side < 2 ? m._actor : null;
    if (u.enc) {
      if (by && (u.enc === 'hermit' || u.enc === 'caravan')) claimEnc(m, by.side, by);
      else if (m.ev.enc && !by) m.ev.enc.done = true;
      return;
    }
    if (!by) return;
    const ev = m.ev, side = by.side, L = lootOf(m, side), C = CFG.loot;
    const food = Math.round((u.troops0 || 500) * C.food);
    m.food[side] += food;
    const gold = addGold(m, side, C.gold[0] + 10 * Math.floor(ev.rng.nextDouble() * ((C.gold[1] - C.gold[0]) / 10 + 1)));
    for (const o of m.units) if (o.alive && o.side === side && dist(o, u) <= 3) o.morale = Math.min(100, o.morale + C.morale);
    L.food += food; L.gold += gold; L.bands++;
    let horse = false, it = null;
    if (u.band === 'ma' && by.alive) { m.addMod(by, { src: 'horses', move: 1, days: 99 }); L.horses++; horse = true; }
    if (ev.rng.nextDouble() < C.itemP) {
      const I = SG.Items, f = factionOf(m, side);
      if (I && I.enabled !== false && SG.G && SG.G.items && f >= 0 && typeof I.grant === 'function') {
        let id = null;
        try { id = I.grant(f, 'uncommon', 'bandit', ev.band ? ev.band.culture : null, ev.rng); } catch (e) { id = null; }
        if (id) { const x = I.get(id); it = { id, name: x ? (I.displayName ? I.displayName(x) : x.name) : id, rarity: x ? x.rarity : 'uncommon' }; L.items.push(it); }
      }
    }
    news(m, by.gen.name + '击溃' + u.gen.name + '：缴获军粮 ' + food + (gold ? '、金 ' + gold : '') + (horse ? '、战马（机动 +1）' : '') + (it ? '、「' + it.name + '」' : '') + '。', { kind: 'loot', side, at: P(u.x, u.y), item: it, food, gold, by });
  };

  // ================================================================ 贼寇的电脑 --
  // 一次只出一手（与 aiPlan 同一格式）；不取 SG.Random
  E.banditPlan = function (m, only, noMove) {
    if (!on(m) || m.side !== BAND) return null;
    for (const u of m.units) {
      if (u.side !== BAND || !u.alive || (only && u !== only)) continue;
      if (!m.canAct(u)) continue;
      const p = planOne(m, u, noMove);
      if (p) return p;
    }
    return null;
  };
  function planOne(m, u, noMove) {
    const g = m.ev.geo;
    const okTile = p => !g.isFort(p.x, p.y) && m.map[p.x][p.y] !== Terrain.Gate;
    const mk = (move, kind, target) => ({ unit: u, at: P(u.x, u.y), move: move && (move.x !== u.x || move.y !== u.y) ? P(move.x, move.y) : null, kind, target: target || null, tactic: null, special: null, formation: -1, value: 1 });
    if (u.enc === 'hermit') return null;
    if (noMove) {
      if (u.flee || u.enc) return null;
      const adj = m.units.filter(o => o.alive && o.side < 2 && !o.hidden && dist(o, u) === 1 && okTile(o));
      if (!adj.length) return null;
      adj.sort((a, b) => a.troops - b.troops);
      return mk(null, 'attack', adj[0]);
    }
    if (u.enc === 'caravan') {
      const ex = m.ev.enc ? m.ev.enc.exitY : (u.y < m.H / 2 ? m.H - 1 : 0);
      const tg = m.moveTargets(u).filter(okTile);
      let best = null, bs = Math.abs(u.y - ex) * 10 + Math.abs(u.x - M.idiv(m.W, 2)), cost = 0;
      for (const p of tg) {
        const s = Math.abs(p.y - ex) * 10 + Math.abs(p.x - M.idiv(m.W, 2));
        const c = dist(p, u);
        if (c > 2) continue;   // 商队走得慢
        if (s < bs || (s === bs && c < cost)) { bs = s; best = p; cost = c; }
      }
      return best ? mk(best, 'none', null) : null;
    }
    const foes = m.units.filter(o => o.alive && o.side < 2 && !o.hidden && okTile(o));
    if (u.flee) {
      const home = u.home || P(u.x, u.y < m.H / 2 ? 0 : m.H - 1);
      const tg = m.moveTargets(u).filter(okTile);
      let best = null, bs = Math.min(u.y, m.H - 1 - u.y) * 3 + dist(u, home) * 0.2;
      for (const p of tg) { const s = Math.min(p.y, m.H - 1 - p.y) * 3 + dist(p, home) * 0.2 + (foes.some(f => dist(f, p) === 1) ? 4 : 0); if (s < bs) { bs = s; best = p; } }
      return best ? mk(best, 'none', null) : null;
    }
    // 先打相邻的：最弱者
    const weak = e => e.troops * m.defFactor(e) / Math.max(1, m.atkPower(u));
    const adj = foes.filter(e => dist(e, u) === 1);
    if (adj.length) { adj.sort((a, b) => weak(a) - weak(b) || a.troops - b.troops); return mk(null, 'attack', adj[0]); }
    // 贼寇欺软怕硬：只扑向兵力不比自己多太多、或已经残破的部队；盘踞的山寨（开战时就在场的）只管附近，杀到的流寇看得远些
    const band = m.ev.band, range = band && band.late ? CFG.aggro : CFG.aggroLair;
    const near = foes.filter(e => dist(e, u) <= range && (e.troops <= u.troops * CFG.preyK || e.troops < (e.troops0 || e.troops) * 0.6));
    if (!near.length) return null;
    near.sort((a, b) => (dist(a, u) + a.troops / 1500) - (dist(b, u) + b.troops / 1500) || a.troops - b.troops);
    const tg = m.moveTargets(u).filter(okTile);
    for (const e of near) {
      let best = null, bs = Infinity;
      for (const p of tg) {
        if (dist(p, e) !== 1) continue;
        const s = (m.map[p.x][p.y] === Terrain.River ? 2 : 0) - Defs.terrainDef(m.map[p.x][p.y]) + dist(p, u) * 0.01;
        if (s < bs) { bs = s; best = p; }
      }
      if (best) return mk(best, 'attack', e);
    }
    // 够不着：向最近的目标靠拢（不进河）
    const e = near[0];
    let best = null, bs = dist(u, e);
    for (const p of tg) { const s = dist(p, e) + (m.map[p.x][p.y] === Terrain.River ? 1.5 : 0); if (s < bs) { bs = s; best = p; } }
    return best ? mk(best, 'none', null) : null;
  }

  // ================================================================ 电脑的附加估值 --
  // u（攻守双方）站在 j（= x × H + y）的附加位置分：秘藏 / 马群那一格、走近它们
  E.valueAt = function (m, u, j, i0) {
    const enc = m.ev && m.ev.enc;
    if (!enc || enc.done || !enc.tile || u.commander) return 0;
    const H = m.H, jx = (j / H) | 0, jy = j - jx * H, ix = (i0 / H) | 0, iy = i0 - ix * H;
    const t = enc.tile, dj = Math.abs(jx - t.x) + Math.abs(jy - t.y), di = Math.abs(ix - t.x) + Math.abs(iy - t.y);
    if (di > CFG.pullR && dj > CFG.pullR) return 0;
    let v = CFG.pull * (di - dj);
    if (dj === 0) v += CFG.claimV[enc.kind] || 0;
    return v;
  };
  // 打掉贼寇 / 奇遇部队的附加价值（折兵力）
  E.lootValue = function (u) { return u.enc ? (CFG.lootV[u.enc] || 0) : u.band ? CFG.lootV.band : 0; };

  // ================================================================ 斥候回报 --
  // side 方（玩家）开战时看到的情报：[{ text, kind }]。准确程度看本方最高的智力；伏兵从不点破，只有智力 ≥ 85 时有个预感
  E.report = function (m, side) {
    if (!on(m)) return [];
    const ev = m.ev, out = [];
    const mine = m.units.filter(u => u.side === side && u.alive);
    const foes = m.units.filter(u => u.side === 1 - side && u.alive);
    const iq = Math.max(0, ...mine.map(u => u.gen.intel));
    const clear = iq >= 75, rough = iq >= 55;
    const round = n => clear ? Math.round(n / 100) * 100 : Math.round(n / 1000) * 1000;
    const tFoe = foes.filter(u => !u.hidden || side === 1).reduce((n, u) => n + u.troops, 0);
    const fc = m.commander(1 - side);
    if (side === 0) {
      const P0 = ev.posture;
      const id = P0 ? P0.id : 'hold';
      const pl = P0 && P0.place ? P0.place : '';
      const T = {
        hold: '斥候回报：敌军紧闭城门，据城死守。',
        sally: '斥候回报：敌军开城而出，列阵于城前！',
        pass: '斥候回报：敌军分兵扼守' + (pl || '要隘') + '。',
        ford: '斥候回报：敌军沿河列阵，似欲待我半渡而击。',
        hill: '斥候回报：敌军依山布阵，占据了高处。',
        ambush: '斥候回报：敌军据城而守。',
        pincer: clear ? '斥候回报：敌军据城而守，城外侧翼另屯一军。' : '斥候回报：敌军据城而守，城外似有人马调动。',
        raid: clear ? '斥候回报：敌军据城而守，另有一军出城，去向不明。' : '斥候回报：敌军据城而守。',
      };
      out.push({ text: rough || id === 'hold' || id === 'ambush' ? T[id] : '斥候所知有限：敌军动向不明。', kind: 'posture' });
      if (id === 'ambush' && iq >= 85) out.push({ text: '（来路旁的林中鸟雀惊飞，恐有伏兵）', kind: 'hint' });
      out.push({ text: '守军约 ' + round(tFoe) + ' 人' + (fc ? '，主将' + fc.gen.name + '。' : '。'), kind: 'force' });
      if (ev.approach && ev.approach.id !== 'direct' && clear) void 0;
    } else {
      out.push({ text: '斥候回报：敌军约 ' + round(tFoe) + ' 人' + (fc ? '，主将' + fc.gen.name : '') + '，自西面来攻。', kind: 'force' });
      const fA = foodDays(m, 0);
      if (rough) out.push({ text: fA < SG.Balance.BattleDays ? '敌军粮草不继，约可支撑 ' + Math.max(1, Math.floor(fA)) + ' 日。' : '敌军粮草充足。', kind: 'food' });
    }
    const band = ev.band;
    if (band) {
      const t = band.units.reduce((n, u) => n + u.troops, 0);
      if (!band.late) out.push({ text: '附近有' + band.name + '出没（约 ' + round(t) + ' 人），敌我皆可攻之，击溃可得战利品。', kind: 'band' });
      else if (iq >= 65) out.push({ text: '当地百姓说，近来常有' + band.name + '出没。', kind: 'band' });
    }
    const enc = ev.enc;
    if (enc) {
      const T = {
        hermit: '山林中住着一位隐士，据说武艺超群（击败或单挑胜之，或有所得）。',
        caravan: '一支商队正从战场边经过（截下即得其货）。',
        cache: enc.clue ? '斥候带回一则传闻：' + enc.clue : '斥候在山间发现一处古洞，似藏有宝物（先到者得）。',
        herd: '一群野马在原野上奔驰（先到者可收服）。',
      };
      out.push({ text: T[enc.kind], kind: 'enc' });
    }
    return out;
  };
  // 方略的说明（玩家守城的菜单）
  E.postureTip = function (m, id) {
    const p = POSTURES[id];
    if (!p) return '';
    if (id === 'pass' && on(m)) return '分兵把守' + (place(m, 'pass') || '要隘') + '，以逸待劳，敌军只能逐一来攻。';
    return p.tip;
  };

  SG.BattleEvents = E;
})();
