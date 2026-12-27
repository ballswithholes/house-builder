/* ==== js/battle-model.js ==== */
'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 战术战斗规则
   移植自 Battle/BattleModel.cs。网格坐标为普通对象 {x, y}（按字段比较）。

   第二版新增（DESIGN-V2 §4D 必杀技，招式数据见 js/specials.js / js/specials-data.js）：
     specialUsable(u) → { ok, why }      该部队现在能否施展必杀技（每战一次：u.specialUsed）
     specialTargets(u) → [BUnit]         可选目标（自身为中心的招式返回 [u]）
     useSpecial(u, target) → res         结算；与 attack() 一样不调用 spend(u)，由调用方随后 spend
       res = { success, name, kind, dmg, hits: [{ unit, dmg, primary }], healed: [{ unit, amount }], heal,
               confused: [BUnit], buffed: [BUnit], refreshed: [BUnit], burned: [{x,y}], doused: [{x,y}],
               moved: { from, to } | null, pushed: [{ unit, from, to }], blocked: BUnit | null,
               killed: BUnit | null, gained, routed: [BUnit], affected: [BUnit], area: [{x,y}], center: {x,y} }
     specialPlan(u, target) / specialValue(u, plan) / aiSpecial(u)   纯计算：效果清单、期望价值、电脑决策
     planAction(u) 可返回 kind 'special'（plan.target 为目标）
     限时加成 u.mods = [{ src, atk, def, counter, move, dot, days }]：atkPower / defFactor / 反击 / 机动力 /
       计策伤害都会乘上；dot（每日按兵力比例损兵，即中毒）在每日结束时发作并 days − 1，其余加成在该部队
       本方行动开始时 days − 1（攻守双方施展的持续时间对称）。混乱同理按 confuseCount 补正，见 confusedPhases
     duelAccepts(a, b[, answer]) → bool（玩家的武将未亲自作答时按 duelCautious 代答）、duelFinish(a, b, winnerIsA, rounds) → 结果：duel() 拆成的两步（随机数顺序不变）
     BattleModel.specialsEnabled（默认 true）：false 时规则与电脑完全回到第一版（tests/sim.js 对比平衡用）

   第三版（DESIGN-V3 §4 成长；成长规则见 js/model.js 的 SG.Progress，计策目录见 js/tactics-data.js）：
     必杀：一支部队可会多招（专属必杀 + 习得的可习得必杀），每招每战一次。
       knownSpecials(u) → [sp]（专属在前）· specialOf(u, id?) · specialUsable(u, id?) · specialTargets(u, id?) ·
       specialPlan(u, target, id?) · useSpecial(u, target, id?)
       id 缺省时：u.spPick（选招菜单或电脑记下的那一招）→ 否则第一招可施展的。specialUsable(u) 不带 id 且未选招时
       回答「是否还有任何一招可用」（「必杀」菜单项用）。已施展的招式记在 u.spUsed（编号数组）；专属必杀施展后
       u.specialUsed 仍为 true（与第二版相同）。aiSpecial(u) → { target, value, special } —— 电脑在全部已会的招式中
       挑最划算的；planAction 的 'special' 计划带 plan.special，并记入 u.spPick（旧控制器不传编号也能用对招）。
     计策：knownTactics(u) → 该部队会的计策（原四计按智力 + 习得的新计策，见 SG.Tactics.known）。
       原四计（kind 为数字）的 tacticUsable / tacticRange / tacticTargets / useTactic 与第一版完全相同；
       新计策（kind 为字符串）：tacticUsable 另查是否习得、冷却（u.tacReady[id] = 可再用的日子）、军粮、地形需求；
       tacticChance(u, t, target) 成功率；tacticPlan(u, t, target) 效果清单（与 specialPlan 同结构）；
       useTactic(u, t, target) → 与 useSpecial 相同结构的 res（另有 res.tactic；失败时 success = false、resisted = [目标]）；
       tacticValue(u, t, target) / aiTactic(u)：电脑按期望价值使用新计策（不耗随机数；原四计的随机判定照旧）。
     经验：每支部队累计 u.xp = { dmg, heal, routs, cmdRouts, duelWin, duelLoss, specials, tactics, tacFail }；
       分出胜负时（checkEnd / 期限）自动结算 SG.Progress.battleExp → SG.Progress.gain，结果在
       Mdl.progress = setup.progress = [{ gen, side, won, exp, from, to, learned, xp }]（电脑武将已自动习得 learned；
       玩家武将见 SG.Progress.pending(G.player)）。setup.progressDone = true，防止同一场再被自动结算计一次。
     载入时包装 SG.Conquest.autoResolve（SG.Progress.hookConquest）：电脑之间自动结算的攻城战也给经验。

   第四版（COMBAT-V4 §2 军队会心；INTEGRATION §3.2 战斗乘数，公式在 js/battle-math.js 的 SG.Mods）：
     attack(a, t)：最先取恰好一个 SG.Random.value() 判定会心（SG.Mods.rollCrit；会心关闭时照取，随机数流不变），
       会心 → 伤害 × critK（1.5，装备至多 1.8）、目标士气再 −5、a.xp.crits++；返回 r.crit / r.critK / r.critP。
       反击、计策、必杀、自动结算永不会心。没有 js/econ.js（如旧的 Node 测试）时不取这个随机数，与第三版完全相同。
     atkPower × SG.Mods.atkMul、defFactor × SG.Mods.defMul（装备 × 官职 × 羁绊 × 光环，各自 ≤ ×1.60）；出阵士气 + 装备 + 官职（≤ 25）；
     行动点 = SG.Mods.actionPoints（人望封顶）。critChance(u) · BattleModel.critChanceOf(gen, formationIdx)（人物菜单）·
     BattleModel.critEnabled（测试开关）· atkExpectCrit（电脑的普通攻击估值含会心期望）· 电脑选阵型时攻方另加 FORM_CRIT × 0.5 × 攻。
   ========================================================================== */
(function () {
  const SG = window.SG;
  const M = SG.M;
  const Balance = SG.Balance;
  const Defs = SG.Defs;
  const Terrain = SG.Terrain;
  const TacticKind = SG.TacticKind;
  const Seq = SG.Seq;

  function G() { return SG.G; }
  // 第七版兵种：火伤倍数（藤甲 1.5、象兵 1.3；没有兵种时为 1）
  function armFire(u) { return u && u.gen && SG.Arms ? SG.Arms.fireK(u.gen) : 1; }
  function P(x, y) { return { x, y }; }
  // 必杀技所用的能力值与武勇系数
  function statOf(gen, s) { return s === 'intel' ? gen.intel : s === 'pol' ? gen.pol : gen.war; }
  function statScale(v) { return 0.8 + M.clamp(v, 0, 120) / 500; }

  // ================================================================== BUnit --
  class BUnit {
    constructor(o) {
      this.gen = null;
      this.side = 0;          // 0 攻方 1 守方
      this.x = 0; this.y = 0;
      this.morale = 70;
      this.formation = 0;
      this.acted = false;
      this.confused = 0;
      this.commander = false;
      this.alive = true;
      this.specialUsed = false;   // 本战已施展专属必杀
      this.spUsed = [];           // 本战已施展的全部必杀（编号）
      this.spPick = null;         // 选招菜单 / 电脑选定、尚未施展的必杀编号
      this.tacReady = {};         // 新计策的冷却：编号 → 可再用的日子
      this.mods = [];             // 限时加成（见 BattleModel.addMod）
      this.xp = { dmg: 0, heal: 0, routs: 0, cmdRouts: 0, duelWin: 0, duelLoss: 0, specials: 0, tactics: 0, tacFail: 0, crits: 0 };   // 本战经验来源（第四版 + crits）
      this.movedThisAct = 0;      // 第四版 ITEMS §3.2：本次行动移动的格数（冲锋、赤兔 / 两刃矛的不能反击）
      this.attacks = 0;           // 第四版 ITEMS §3.2：本战已攻击的次数（先登）
      if (o) Object.assign(this, o);
    }
    get troops() { return this.gen.troops; }
    set troops(v) { this.gen.troops = Math.max(0, v); }
    get form() { return Defs.formations[this.formation]; }
    get mobility() {
      let mv = 0;
      if (this.mods && this.mods.length) for (const m of this.mods) if (typeof m.move === 'number') mv += m.move;
      const GB = gearBattle();   // 第四版 ITEMS §3.2：装备的机动 clamp(Σ mob, −1, 2)
      if (GB && this.gen) mv += GB.mobility(this.gen);
      if (this.gen) mv += v4z('trait', this.gen, 'move');   // 第七版特技：神速
      if (this.gen && SG.Arms) mv += SG.Arms.move(this.gen);   // 第七版兵种：骑兵 +1、弩兵 −1
      return Math.max(1, 3 + this.form.move + mv);   // 疑兵等削弱机动力时至少 1
    }
  }

  function grid(w, h, v) {
    const a = new Array(w);
    for (let x = 0; x < w; x++) { a[x] = new Array(h); for (let y = 0; y < h; y++) a[x][y] = v; }
    return a;
  }

  // ============================================================ BattleModel --
  class BattleModel {
    constructor(s) {
      this.setup = s;
      this.W = Balance.BattleW; this.H = Balance.BattleH;
      this.map = null; this.burning = null; this.height = null;
      this.units = [];
      this.day = 1; this.side = 0; this.ap = 0;
      this.food = [0, 0];
      this.castle = P(0, 0);
      this.result = 0; // 0 进行中 1 攻方胜 2 守方胜
      this.resultReason = '';
      this.dayLog = [];
      this.progress = null;        // 第三版：战后经验结算（settleProgress）
      this.progressDone = false;

      const g = G();
      // 第三版 §2：战场取自城池真实周边并按来向旋转（SG.BattleTerrain）；不可用时（如 Node 测试）退回旧的随机生成
      if (!(SG.BattleTerrain && SG.BattleTerrain.applyTo(this, s))) this.generate(s.target.id * 31 + g.year);
      this.food[0] = s.atkFood; this.food[1] = s.target.food;
      for (let i = 0; i < s.atk.length; i++) {
        const u = new BUnit({ gen: s.atk[i], side: 0, x: 0, y: 0 });
        u.troops0 = s.atk[i].troops;   // 出阵兵力：回复类必杀不得超过此数（非免费征兵）
        u.commander = i === 0 || g.isRuler(s.atk[i]);
        u.morale = startMorale(u, 60 + M.idiv(s.atk[i].training, 5));   // 第四版：+ 装备 + 官职（≤ 25，INTEGRATION §3.2）
        this.units.push(u);
      }
      if (this.units.filter(u => u.side === 0 && u.commander).length > 1) {
        for (const u of this.units) if (u.side === 0 && !g.isRuler(u.gen)) u.commander = false;
      }
      for (let i = 0; i < s.def.length; i++) {
        const u = new BUnit({ gen: s.def[i], side: 1 });
        u.troops0 = s.def[i].troops;
        u.commander = i === 0;
        u.morale = startMorale(u, 65 + M.idiv(s.def[i].training, 5));
        this.units.push(u);
      }
      this.deploy();
      // 第四版 ITEMS §3.2 / §7.2：开战时的威（敌方士气 − 我方最大的威，开场 opening.awe 另加）与开场士气；不取随机数
      const GB = gearBattle();
      if (GB) GB.applyOpening(this);
      for (const u of this.units) u.formation = this.aiFormation(u);
      // 第六版：守方方略、山贼（第三方 side 2）、奇遇（js/battle-events.js）。只在此取一个随机数；没有该文件或 BattleModel.events = false 时与第五版相同
      if (BattleModel.events && SG.BattleEvents) SG.BattleEvents.init(this);
      this.startSide(0);
    }

    // ---------------------------------------------------------- 地形 --
    generate(seed) {
      const W = this.W, H = this.H;
      const rnd = SG.SeededRandom(seed);
      const map = this.map = grid(W, H, Terrain.Plain);
      this.burning = grid(W, H, 0);
      const height = this.height = grid(W, H, 0);
      const ox = rnd.nextDouble() * 100, oy = rnd.nextDouble() * 100;
      for (let x = 0; x < W; x++) {
        for (let y = 0; y < H; y++) {
          const n = M.perlinNoise(ox + x * 0.28, oy + y * 0.28);
          const m = M.perlinNoise(ox + 50 + x * 0.22, oy + 50 + y * 0.22);
          let t = Terrain.Plain;
          if (n > 0.72) t = Terrain.Mountain;
          else if (n > 0.6) t = Terrain.Hill;
          else if (m > 0.62) t = Terrain.Forest;
          map[x][y] = t;
          height[x][y] = t === Terrain.Mountain ? 1.1 : t === Terrain.Hill ? 0.45 : n * 0.12;
        }
      }
      // 河流（棋盘加宽后河随之东移：与城的距离同 18 列时一样——加出来的地方都在进军的一侧）
      const rsh = Math.max(0, W - 18);
      let rx = 4 + rsh + rnd.next(3);
      for (let y = 0; y < H; y++) {
        map[rx][y] = Terrain.River; height[rx][y] = -0.15;
        if (rnd.nextDouble() < 0.3) rx = M.clamp(rx + (rnd.nextDouble() < 0.5 ? -1 : 1), 3 + rsh, 7 + rsh);
        if (y < H - 1 && map[rx][y] !== Terrain.River) { map[rx][y] = Terrain.River; height[rx][y] = -0.15; }
      }
      // 城池
      const castle = this.castle = P(W - 3, M.idiv(H, 2));
      for (let x = W - 5; x < W; x++) {
        for (let y = castle.y - 2; y <= castle.y + 2; y++) {
          const edge = x === W - 5 || y === castle.y - 2 || y === castle.y + 2 || x === W - 1;
          map[x][y] = edge ? Terrain.Wall : Terrain.Plain;
          height[x][y] = 0.05;
        }
      }
      map[W - 5][castle.y] = Terrain.Gate;
      map[W - 3][castle.y - 2] = Terrain.Gate;
      map[W - 3][castle.y + 2] = Terrain.Gate;
      map[castle.x][castle.y] = Terrain.Castle;
      // 出生区域与城门前清理
      for (let y = 0; y < H; y++) for (let x = 0; x < 2; x++) if (map[x][y] === Terrain.Mountain) map[x][y] = Terrain.Plain;
      for (let x = W - 8; x < W - 5; x++) if (map[x][castle.y] === Terrain.Mountain) map[x][castle.y] = Terrain.Plain;
      this.ensurePath();
    }

    // 保证攻方能抵达城门
    ensurePath() {
      const W = this.W, H = this.H, map = this.map, castle = this.castle;
      const gate = P(W - 5, castle.y);
      for (let guard = 0; guard < 30; guard++) {
        const d = this.distances(P(0, M.idiv(H, 2)), null, 999, -1);
        if (d[gate.x][gate.y] < 999) return;
        // 拆除一座最近的山
        for (let x = 0; x < W - 5; x++) {
          for (let y = 0; y < H; y++) {
            if (map[x][y] === Terrain.Mountain && Math.abs(y - castle.y) <= M.idiv(guard, 3) + 1) { map[x][y] = Terrain.Hill; this.height[x][y] = 0.45; }
          }
        }
      }
    }

    deploy() {
      const W = this.W, H = this.H, castle = this.castle;
      const atk = this.units.filter(u => u.side === 0);
      const spots0 = [];
      for (let i = 0; i < H; i++) {
        const y = M.idiv(H, 2) + ((i % 2 === 0) ? M.idiv(i, 2) : -M.idiv(i + 1, 2));
        if (y >= 0 && y < H) { spots0.push(P(1, y)); spots0.push(P(0, y)); }
      }
      let k = 0;
      for (const u of atk) {
        while (k < spots0.length && !this.passable(spots0[k].x, spots0[k].y)) k++;
        const p = k < spots0.length ? spots0[k] : P(0, M.idiv(H, 2));
        u.x = p.x; u.y = p.y; k++;
      }
      const def = this.units.filter(u => u.side === 1);
      const spots1 = [P(castle.x, castle.y), P(W - 4, castle.y), P(W - 6, castle.y), P(W - 4, castle.y - 1), P(W - 4, castle.y + 1), P(W - 2, castle.y - 1), P(W - 2, castle.y + 1)];
      // 每方至多 20 将：再多的守军依次布在城池周围（由近及远）
      if (def.length > 5) {
        const more = [];
        for (let x = M.idiv(W, 2) + 2; x < W; x++) for (let y = 0; y < H; y++) if (!spots1.some(q => q.x === x && q.y === y)) more.push(P(x, y));
        more.sort((a, b) => (Math.abs(a.x - castle.x) + Math.abs(a.y - castle.y)) - (Math.abs(b.x - castle.x) + Math.abs(b.y - castle.y)) || a.x - b.x || a.y - b.y);
        spots1.push(...more);
      }
      k = 0;
      for (const u of def) {
        while (k < spots1.length && (!this.passable(spots1[k].x, spots1[k].y) || this.unitAt(spots1[k].x, spots1[k].y) != null)) k++;
        const p = k < spots1.length ? spots1[k] : castle;
        u.x = p.x; u.y = p.y; k++;
      }
    }

    // ---------------------------------------------------------- 查询 --
    inBounds(x, y) { return x >= 0 && y >= 0 && x < this.W && y < this.H; }
    passable(x, y) { return this.inBounds(x, y) && Defs.terrainCost(this.map[x][y]) < 99; }
    unitAt(x, y) {
      for (const u of this.units) if (u.alive && u.x === x && u.y === y) return u;
      return null;
    }
    alive(s) { return this.units.filter(u => u.alive && u.side === s); }
    commander(s) {
      for (const u of this.units) if (u.side === s && u.commander) return u;
      return null;
    }
    // 电脑的应战规则：武力不低于对方 8 以上必应战；否则凭血气，普通武将 25%、主将 12%（第五版：主将落败即全军告负，此前为 25% + 40% ≈ 55%）。
    // 只在不必应战时取一个随机数
    static duelRule(a, b) {
      const R = BattleModel.DUEL_ACCEPT;
      return b.gen.war >= a.gen.war - R.margin || SG.Random.value() < (b.commander ? R.cmd : R.plain);
    }
    static dist(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }

    // 可移动范围（机动力 BFS）。敌军阻挡，友军可穿越但不可停留。
    distances(from, mover, limit, moverSide) {
      const W = this.W, H = this.H;
      const d = grid(W, H, 999);
      d[from.x][from.y] = 0;
      const open = [P(from.x, from.y)];
      const dirs = BattleModel.Dirs;
      while (open.length > 0) {
        let bi = 0;
        for (let i = 1; i < open.length; i++) if (d[open[i].x][open[i].y] < d[open[bi].x][open[bi].y]) bi = i;
        const c = open[bi]; open.splice(bi, 1);
        for (const dir of dirs) {
          const nx = c.x + dir.x, ny = c.y + dir.y;
          if (!this.inBounds(nx, ny)) continue;
          const cost = Defs.terrainCost(this.map[nx][ny]);
          if (cost >= 99) continue;
          if (moverSide >= 0) { const o = this.unitAt(nx, ny); if (o != null && o.side !== moverSide && !o.hidden) continue; }   // 第六版：看不见的伏兵不挡路（走到身边时中伏）
          const nd = d[c.x][c.y] + cost;
          if (nd > limit || nd >= d[nx][ny]) continue;
          d[nx][ny] = nd; open.push(P(nx, ny));
        }
      }
      return d;
    }
    moveTargets(u) {
      const d = this.distances(P(u.x, u.y), u, u.mobility, u.side);
      const list = [];
      for (let x = 0; x < this.W; x++) {
        for (let y = 0; y < this.H; y++) {
          if (d[x][y] <= u.mobility) { const o = this.unitAt(x, y); if (o == null || o === u || (o.hidden && o.side !== u.side)) list.push(P(x, y)); }
        }
      }
      return list;
    }
    // 移动路径（含起点与终点），用于画面动画
    pathTo(u, to) {
      const d = this.distances(P(u.x, u.y), u, 999, u.side);
      const path = [P(to.x, to.y)];
      let cur = P(to.x, to.y);
      for (let guard = 0; guard < 64 && (cur.x !== u.x || cur.y !== u.y); guard++) {
        let best = cur; let bd = 9999;
        for (const dir of BattleModel.Dirs) {
          const n = P(cur.x + dir.x, cur.y + dir.y);
          if (!this.inBounds(n.x, n.y)) continue;
          if (d[n.x][n.y] < bd && d[n.x][n.y] + Defs.terrainCost(this.map[cur.x][cur.y]) === d[cur.x][cur.y]) { bd = d[n.x][n.y]; best = n; }
        }
        if (best === cur) break;
        cur = best; path.push(cur);
      }
      path.reverse();
      return path;
    }

    adjacentEnemies(u) { return this.units.filter(o => o.alive && o.side !== u.side && !o.hidden && BattleModel.dist(o, u) === 1); }
    // 第六版：u 的敌军（另一方与第三方 side 2 的贼寇；看不见的伏兵不算）。main：只算攻守双方
    foesOf(u, main) { return this.units.filter(o => o.alive && o.side !== u.side && !o.hidden && (!main || o.side < 2)); }

    // ---------------------------------------------------------- 回合 --
    actionPoints(s) {
      if (s > 1) return SG.BattleEvents ? SG.BattleEvents.actionPoints(this) : 0;   // 第六版：贼寇每支各动一次
      const f = s === 0 ? this.setup.attacker : this.setup.defender;
      if (SG.Mods && SG.Mods.actionPoints) return SG.Mods.actionPoints(f);   // 第四版：人望 = SG.Mods.fame（声望 + 事件 + 装备 ≤ +10，INTEGRATION §3.4）
      const fame = f >= 0 ? G().factions[f].fame : 40;
      return M.clamp(Balance.ActionPointsBase + M.idiv(fame, Balance.ActionPointsFameDiv), 2, Balance.ActionPointsMax);
    }
    startSide(s) {
      this.side = s;
      for (const u of this.units) if (u.side === s && u.strike) u.strike = false;   // 第六版：伏兵杀出的头一击只在现身的那一轮有效
      if (this.ev && SG.BattleEvents) SG.BattleEvents.phase(this, s);   // 第六版：方略随战况调整、贼寇到场 / 逃散（在计行动点之前）
      this.ap = this.actionPoints(s);
      for (const u of this.units) if (u.side === s) { u.acted = u.confused > 0; u.spPick = null; }
      for (const u of this.units) if (u.side === s && u.mods && u.mods.length) this.expireMods(u);   // 必杀技加成按本方行动计时
    }
    canAct(u) { return u.alive && u.side === this.side && !u.acted && this.ap > 0 && u.confused <= 0 && this.result === 0; }
    spend(u) { if (!u.acted) { u.acted = true; this.ap--; } u.movedThisAct = 0; }

    // 结束本方行动，返回 true 表示新的一天开始
    endSide() {
      if (this.side === 0) { this.startSide(1); return false; }
      // 第六版：守方之后，场上有贼寇（或今日杀到）时多一个「贼寇行动」
      if (this.side === 1 && this.ev && SG.BattleEvents && SG.BattleEvents.hasPhase(this)) { this.startSide(2); return false; }
      this.endDay();
      this.startSide(0);
      return true;
    }

    endDay() {
      this.dayLog.length = 0;
      this._actor = null;   // 火烧致溃不算谁的战功（贼寇的战利品无人领取）
      for (let s = 0; s < 2; s++) {
        const troops = Seq.sum(this.alive(s), u => u.troops);
        this.food[s] -= Math.max(1, M.idiv(troops, Balance.BattleFoodPerTroops));
        if (this.food[s] <= 0) {
          this.food[s] = 0;
          for (const u of this.alive(s)) u.morale = Math.max(0, u.morale - 15);
          this.dayLog.push((s === 0 ? '攻方' : '守方') + '粮草断绝，士气大跌！');
        }
      }
      for (const u of this.units.filter(x => x.alive)) {
        if (this.burning[u.x][u.y] > 0) { const d = Math.max(30, M.roundToInt(M.idiv(u.troops, 12) * armFire(u))); u.troops -= d; this.dayLog.push(u.gen.name + '被火焰灼伤，损兵 ' + d); this.checkRout(u); }
        if (u.confused > 0) u.confused--;
      }
      // 必杀技的限时效果（中毒损兵、加成到期）
      for (const u of this.units) if (u.alive && u.mods && u.mods.length) this.tickMods(u);
      for (let x = 0; x < this.W; x++) for (let y = 0; y < this.H; y++) if (this.burning[x][y] > 0) this.burning[x][y]--;
      this.day++;
      this.checkEnd();
      if (this.result === 0 && this.day > Balance.BattleDays) { this.result = 2; this.resultReason = '攻城期限已过，攻方撤退。'; this.settleProgress(); }
    }

    // ---------------------------------------------------------- 行动 --
    // 第六版：有战场事件时经 SG.BattleEvents.onMove（伏兵：走到身边时中止并中伏；踏上奇遇的格子；劫粮）。
    // 返回 null 或 { to（实际落点）, path, ambush: [{ unit, res }], spotted, claim, raid }，也记在 this.lastMove；中伏的部队已 spend
    move(u, to) {
      if (u.hidden || (this.ev && SG.BattleEvents)) {
        const r = this.ev && SG.BattleEvents ? SG.BattleEvents.onMove(this, u, to) : null;
        this.lastMove = r;
        if (r) { this.checkEnd(); return r; }
      }
      this.lastMove = null;
      u.movedThisAct = (u.movedThisAct | 0) + BattleModel.dist(u, to); u.x = to.x; u.y = to.y; this.checkEnd();
      return null;
    }
    // 第六版：移动的落点（伏兵会让部队停在半路）：画面先按这条路播放，再调用 move
    movePath(u, to) {
      const path = this.pathTo(u, to);
      if (!this.ev) return path;
      const hid = this.units.filter(o => o.alive && o.hidden && o.side !== u.side);
      if (!hid.length) return path;
      for (let k = 1; k < path.length; k++) if (hid.some(h => BattleModel.dist(h, path[k]) === 1)) return path.slice(0, k + 1);
      return path;
    }
    // 第六版：攻击的地利（夹击、居高临下、半渡而击、伏击）。返回 { k（伤害倍数）, ck（反击倍数）, tags: [{ name, k }], ambush }。不取随机数
    posMods(a, t, ambush) {
      const PO = BattleModel.POS, tags = [];
      let k = 1, ck = 1;
      ambush = !!(ambush || (a.hidden && !a.stealth) || a.strike);   // 潜行的劫粮之军撞上敌军不算伏击；a.strike：伏兵这一轮自己走出来现身
      // 第七版：阵型相克与展开的阵型在险地难展（BattleModel.formMods；formEnabled = false 时为 1）
      const fm = this.formMods(a, t);
      if (fm.k !== 1 || fm.ck !== 1) { k *= fm.k; ck *= fm.ck; for (const g of fm.tags) tags.push(g); }
      // 第七版：兵种相克、骑兵难驰 / 攻城、据城（SG.Arms.mods；兵种关掉时为 1）
      const am = SG.Arms ? SG.Arms.mods(this, a, t) : null;
      if (am && (am.k !== 1 || am.ck !== 1)) { k *= am.k; ck *= am.ck; for (const g of am.tags) tags.push(g); }
      if (!BattleModel.posEnabled) return { k, ck, tags, ambush: false };
      if (ambush) { k *= PO.ambush; ck *= PO.ambushCounter; tags.push({ name: '伏击', k: PO.ambush }); }
      const ox = 2 * t.x - a.x, oy = 2 * t.y - a.y;
      let opp = false, near = false;
      for (const o of this.units) {
        if (!o.alive || o === a || o.side !== a.side || Math.abs(o.x - t.x) + Math.abs(o.y - t.y) !== 1) continue;
        if (o.x === ox && o.y === oy) opp = true; else near = true;
      }
      const dug = BattleModel.dug(t);   // 据险的部队不会被夹击
      if (dug) { opp = false; near = false; }
      if (opp) { k *= PO.flank; tags.push({ name: '夹击', k: PO.flank }); }
      else if (near) { k *= PO.side; tags.push({ name: '合击', k: PO.side }); }
      const ta = this.map[a.x][a.y], tt = this.map[t.x][t.y];
      if (ta === Terrain.Hill && tt !== Terrain.Hill) { k *= PO.high; tags.push({ name: '居高临下', k: PO.high }); }
      if (tt === Terrain.River && ta !== Terrain.River) { k *= PO.ford; tags.push({ name: '半渡而击', k: PO.ford }); }
      if (dug) { k *= PO.dug; ck *= PO.dugCounter; tags.push({ name: '据险', k: PO.dug }); }
      return { k, ck, tags, ambush };
    }
    // 第七版：阵型相克（a 攻击 t）。返回 { k（a 的伤害倍数）, ck（t 反击的倍数）, tags }。不取随机数
    formMods(a, t) {
      const F = BattleModel.FORM, tags = [];
      let k = 1, ck = 1;
      if (!BattleModel.formEnabled || !a || !t) return { k, ck, tags };
      const r = BattleModel.formMatch(a.formation, t.formation);
      if (r > 0) { k *= F.beat; ck *= F.beaten; tags.push({ name: '阵型相克', k: F.beat }); }
      else if (r < 0) { k *= F.beaten; ck *= F.beat; tags.push({ name: '阵型被克', k: F.beaten }); }
      if (BattleModel.formOpen(a.formation) && BattleModel.roughTile(this.map[a.x][a.y]) && !BattleModel.hillWise(a)) { k *= F.rough; tags.push({ name: '阵形难展', k: F.rough }); }
      if (BattleModel.formOpen(t.formation) && BattleModel.roughTile(this.map[t.x][t.y]) && !BattleModel.hillWise(t)) ck *= F.rough;
      return { k, ck, tags };
    }
    // 第六版：各格走到 (x, y) 的移动力（只看地形，不计部队；电脑的据守 / 路标用，按地图缓存）
    tileDist(x, y) {
      const S = aiStatic(this), k = x * S.H + y;
      if (!S.td) { S.td = new Map(); S.zero = new Uint8Array(S.N); }
      let d = S.td.get(k);
      if (!d) { d = new Int16Array(S.N); S.src[0] = k; aiFloodRev(S, d, S.src, 1, 999, S.zero, 255); S.td.set(k, d); }
      return d;
    }

    // extra（可缺省）：这一击的条件项（attack() 的装备条件乘数、破甲、受伤加减），与装备 / 官职 / 羁绊 / 光环一起进 SG.Mods 的上限
    atkPower(u, extra) {
      return u.troops * (0.5 + u.gen.war / 200) * u.form.atk * (0.6 + u.gen.training / 250) * (0.6 + u.morale / 250) * this.modK(u, 'atk') * this.vetK(u) * this.v4Atk(u, extra);
    }
    defFactor(u, extra) { return u.form.def * Defs.terrainDef(this.map[u.x][u.y]) * (0.8 + u.gen.training / 500) * this.modK(u, 'def') * this.vetK(u) * this.v4Def(u, extra); }
    // 第四版：装备 × 官职 / 主将 × 羁绊 × 光环的乘积（SG.Mods.atkMul / defMul，js/battle-math.js；各自 ≤ ×1.60、负向 ≥ ×0.5；
    // 没有 js/econ.js 或没有提供者时为 1）。clash.js 与人物菜单读同样的数字（SG.BattleMath.unitPreview）。
    // 条件项（ITEMS §7.2 terrain / castle / sea / lastStand / mount；守方的坐镇守城 defendCity）由 SG.Gear.battle.condTerms 给出
    v4Atk(u, extra) { const Mo = SG.Mods, GB = gearBattle(); return Mo && Mo.atkMul ? Mo.atkMul(u, this, condWith(GB ? GB.condTerms(this, u, 'atk') : undefined, extra)) : 1; }
    v4Def(u, extra) { const Mo = SG.Mods, GB = gearBattle(); return Mo && Mo.defMul ? Mo.defMul(u, this, condWith(GB ? GB.condTerms(this, u, 'def') : undefined, extra)) : 1; }
    // 第四版：军队会心率（COMBAT-V4 §2.1；人物菜单用 BattleModel.critChanceOf）
    critChance(u) { const Mo = SG.Mods; return Mo && Mo.critChance ? Mo.critChance(u) : 0; }
    // 第三版：老练加成（SG.Progress.vetK：每高 1 级攻、防、计策威力 +4%；1 级与成长关闭时为 1，与第一版相同）
    vetK(u) { const P = SG.Progress; return P && P.vetK && u.gen ? P.vetK(u.gen) : 1; }
    // 计策 / 智力系必杀的威力：施计者老练 ÷ 目标老练；第四版 × (1 + 官职计策威力)（TITLES §7.1 tac；没有官爵时为 1）
    tacK(u, e) { return this.vetK(u) / this.vetK(e) * (1 + v4z('titleTac', u.gen) + v4z('trait', u.gen, 'tac')); }
    // 第四版：计策成功率的加项 = 施计者官职的计策成功 − 目标一方的识破（TITLES §7.1 tacHit / tacRes；没有官爵时为 0）
    tacHitAdj(u, t) { return t && t.side !== u.side ? v4z('titleTacHit', u.gen) + v4z('trait', u.gen, 'tacHit') - v4z('tacRes', this, t.side) : 0; }

    // opt（可缺省，第六版）：{ ambush: true } 伏兵出击（中伏时的一轮）。藏着的部队出手即现身
    attack(a, t, opt) {
      const r = { dmg: 0, counter: 0, targetRouted: false, selfRouted: false, crit: false, critK: 1, critP: 0, pos: null };
      this._actor = a;
      // 第六版：地利（夹击 / 居高临下 / 半渡而击 / 伏击）在出手前、按出手时的站位算；不取随机数
      const pm = this.posMods(a, t, opt && opt.ambush);
      a.strike = false;
      if (a.hidden) a.hidden = false;
      if (pm.tags.length) r.pos = pm;
      // 第四版：会心判定最先取恰好一个随机数（COMBAT-V4 §2.2；关掉会心时照取，开 / 关的对局一一配对）
      // 第四版 ITEMS §3.2：装备的攻击上下文（不取随机数）；会心另传目标与条件（battle-math.patch：条件会心、抗会心、护身）
      const GB = gearBattle(), gc = GB ? GB.attackCtx(this, a, t) : null;
      const cr = SG.Mods && SG.Mods.rollCrit ? SG.Mods.rollCrit(a, undefined, t, gc ? gc.crit : undefined) : null;
      if (cr) { r.crit = cr.crit; r.critK = cr.k; r.critP = cr.p; }
      // 条件乘数（冲锋、先登、斩将、攻城、以寡击众、对骑、自身攻 × 拒马）作攻方 atkMul 的一个条件项；破甲、受伤加减作目标 defMul 的条件项——
      // 都在 SG.Mods 的 ×1.60 上限与 ×0.5 下限之内（INTEGRATION §3.2：条件项由调用者传入，别处不再乘战斗数字）。上限不起作用时与 ITEMS §3.2 的连乘相同
      let aC, tC;
      if (GB) {
        aC = [GB.attackK(a.gen, gc) * GB.antiHorseAt(this, a) - 1];
        tC = [-GB.armorBreak(a.gen), takenTerm(GB.dmgTaken(t.gen, 'attack'))];
      }
      a.attacks = (a.attacks | 0) + 1;
      r.dmg = Math.max(10, M.roundToInt(this.atkPower(a, aC) * Balance.DamageK / this.defFactor(t, tC) * SG.Random.rangeFloat(0.85, 1.15) * r.critK * pm.k));
      r.dmg = Math.min(r.dmg, t.troops);
      t.troops -= r.dmg;
      t.morale = Math.max(0, t.morale - M.roundToInt(r.dmg * 40 / Math.max(200, t.troops + r.dmg)) - (r.crit ? Balance.CritMorale : 0) - (pm.ambush ? BattleModel.POS.ambushMorale : 0));
      if (r.crit && a.xp) a.xp.crits++;
      if (r.crit && a.gen) a.gen.crits = (a.gen.crits | 0) + 1;   // 存档：武将的军队会心次数（INTEGRATION §6.1 gen.crits；人物菜单显示）
      r.targetRouted = this.checkRout(t);
      if (r.targetRouted && GB && t.side < 2) this.gearRouted(t, a);
      // 第四版 ITEMS §8.2 阵斩：会心击溃君主的部队时 25 %（SG.Items.rollSlay：只在阵斩概率 > 0 时取一个随机数——缺省只限君主；
      // 装备系统关掉时不取，随机数流与第三版相同）
      if (r.targetRouted && r.crit && slayOn() && t.side < 2) r.slain = !!SG.Items.rollSlay(t.gen, 'critRout', a.gen.faction);
      // 不能反击（ITEMS §7.2）：noCounter 能力；赤兔 / 两刃矛只在移动 ≥ 2 格后（两刃矛还要骑乘）
      if (!r.targetRouted && !(GB && GB.noCounter(a.gen, gc))) {
        // 第四版 ITEMS §3.2 反击加减：反击者的 counter 作其 atkMul 条件项；被反击者的 counterGuard 与受伤加减作其 defMul 条件项（同上，都在上限之内）
        const cA = GB ? [GB.counter(t.gen)] : undefined;
        const cD = GB ? [takenTerm(-GB.counterGuard(a.gen)), takenTerm(GB.dmgTaken(a.gen, 'counter'))] : undefined;
        r.counter = Math.max(5, M.roundToInt(this.atkPower(t, cA) * Balance.DamageK * Balance.CounterRatio * this.modK(t, 'counter') / this.defFactor(a, cD) * SG.Random.rangeFloat(0.85, 1.15) * pm.ck));
        r.counter = Math.min(r.counter, a.troops);
        a.troops -= r.counter;
        a.morale = Math.max(0, a.morale - M.roundToInt(r.counter * 30 / Math.max(200, a.troops + r.counter)));
        r.selfRouted = this.checkRout(a);
      }
      a.morale = Math.min(100, a.morale + (r.dmg > r.counter ? 3 : 0));
      this.xpHit(a, t, r.dmg);
      if (r.counter > 0) this.xpHit(t, a, r.counter);
      this.checkEnd();
      return r;
    }

    // 经验来源：u 对 victim 造成 dmg（victim 因此溃散时记一次击溃，每支部队只记一次）
    xpHit(u, victim, dmg) {
      if (!u || !u.xp) return;
      u.xp.dmg += Math.max(0, dmg | 0);
      if (victim && !victim.alive && !victim._xpRouted && victim.side !== u.side) {
        victim._xpRouted = true;
        u.xp.routs++;
        if (victim.commander) u.xp.cmdRouts++;
      }
    }

    // 第四版 ITEMS §3.2：被击溃者的俘虏条件记进 setup（击溃者的 capture、周围友军的救主 rescue），Conquest.apply 经 SG.Items.captureP 读
    gearRouted(t, by) {
      const s = this.setup, I = SG.Items;
      if (!t || !t.gen || !I) return;
      if (by && by.gen) (s.routedBy = s.routedBy || {})[t.gen.id] = by.gen.id;
      const p = I.rescueAt ? I.rescueAt(this, t) : 0;
      if (p > 0) (s.rescueP = s.rescueP || {})[t.gen.id] = p;
    }

    checkRout(u) {
      if (!u.alive) return true;
      if (u.troops < 50 || u.morale <= 0) {
        u.troops = 0; u.alive = false;
        this.setup.routed.add(u.gen.id);
        this.routCascade(u);
        if (u.side > 1 && this.ev && SG.BattleEvents) SG.BattleEvents.onRout(this, u);
        return true;
      }
      return false;
    }
    // 第六版：兵败如山倒——一支部队溃散，两格内的友军士气 −BattleModel.CASCADE（不取随机数；0 = 关）
    routCascade(u) {
      const k = BattleModel.CASCADE | 0;
      if (k <= 0) return;
      for (const o of this.units) if (o.alive && o !== u && o.side === u.side && Math.abs(o.x - u.x) + Math.abs(o.y - u.y) <= 2) o.morale = Math.max(1, o.morale - k);
    }

    tacticUsable(u, t) {
      if (typeof t.kind === 'string') return this.newTacticUsable(u, t);
      if (u.gen.intel < t.reqInt) return { ok: false, why: '智力不足（需 ' + t.reqInt + '）' };
      if (t.kind === TacticKind.Rockfall && this.map[u.x][u.y] !== Terrain.Hill) return { ok: false, why: '须立于山丘' };
      return { ok: true, why: '' };
    }
    tacticRange(t) { if (typeof t.kind === 'string') return t.range | 0; return t.kind === TacticKind.Inspire ? 0 : t.kind === TacticKind.Confuse ? 3 : 2; }
    tacticTargets(u, t) {
      if (typeof t.kind === 'string') return this.newTacticTargets(u, t);
      if (t.kind === TacticKind.Inspire) return [u];
      const r = this.tacticRange(t);
      return this.units.filter(o => o.alive && o.side !== u.side && !o.hidden && BattleModel.dist(o, u) <= r && (t.kind !== TacticKind.Fire || this.map[o.x][o.y] !== Terrain.River));
    }

    // 返回 {success, dmg}（新计策返回与 useSpecial 同结构的 res，见 useNewTactic）
    useTactic(u, t, target) {
      this._actor = u;
      if (u.hidden) u.hidden = false;   // 第六版：伏兵出手即现身
      if (typeof t.kind === 'string') return this.useNewTactic(u, t, target);
      const r = this.useTactic1(u, t, target);
      if (u.xp) {
        if (r.success) { u.xp.tactics++; if (r.dmg > 0) this.xpHit(u, target, r.dmg); }
        else u.xp.tacFail++;
      }
      // 胜负判定放在记经验之后：火计 / 落石击溃最后一支敌军或敌主将时，施计者的经验也计入战后结算
      this.checkEnd();
      return r;
    }
    // 原四计（第一版规则；第五版起火计 / 落石的伤害见 tac1Raw，成功率与随机数序列不变；第一版末尾的 checkEnd 移到 useTactic 记经验之后）
    useTactic1(u, t, target) {
      if (t.kind === TacticKind.Inspire) {
        for (const o of this.units) {
          if (o.alive && o.side === u.side && BattleModel.dist(o, u) <= 1) o.morale = Math.min(100, o.morale + 12 + M.idiv(u.gen.intel, 10));
        }
        return { success: true, dmg: 0 };
      }
      const p = M.clamp(0.5 + (u.gen.intel - target.gen.intel) / 110 + this.tacHitAdj(u, target), 0.12, 0.92);
      if (SG.Random.value() > p) return { success: false, dmg: 0 };
      let dmg = 0;
      if (t.kind === TacticKind.Confuse) { target.confused = 2; target.acted = true; }
      else {
        let baseD = this.tac1Raw(u, t, target);
        const tt = this.map[target.x][target.y];
        if (t.kind === TacticKind.Fire) {
          if (tt === Terrain.Forest) baseD *= 1.8;
          if (tt === Terrain.Castle || tt === Terrain.Gate) baseD *= 0.6;
          this.burning[target.x][target.y] = 2;
        }
        baseD /= this.modK(target, 'def');            // 坚守等防御加成（无加成时为 1）
        baseD *= this.tacK(u, target);                 // 老练（1 级对 1 级为 1）
        dmg = Math.min(target.troops, M.roundToInt(baseD * SG.Random.rangeFloat(0.85, 1.15)));
        target.troops -= dmg;
        target.morale = Math.max(0, target.morale - 10);
        this.checkRout(target);
      }
      return { success: true, dmg };
    }

    // 火计 / 落石的基础伤害（第五版）：(基数 + 系数 × 智力) × Tactic1K × 施计者兵力系数 × 目标兵力系数。
    // 第一版只看目标兵力、不看施计者兵力，三百残兵也能一把火烧掉上千人，命中一次约为普通攻击的四倍；
    // 现在施计者兵力 ÷ Tactic1CasterDiv（夹在 [Tactic1CasterMin, 1]），整体 × Tactic1K，满编时约为普通攻击的 1.3–1.5 倍（不吃反击、可能失败）
    tac1Raw(u, t, target) {
      const fire = t.kind === TacticKind.Fire;
      const casterK = M.clamp(u.troops / (Balance.Tactic1CasterDiv || 4000), Balance.Tactic1CasterMin || 0.25, 1);
      return ((fire ? 260 : 340) + u.gen.intel * (fire ? 11 : 13)) * (Balance.Tactic1K || 1) * casterK * M.clamp(target.troops / 2500, 0.4, 1.4) * (fire ? (1 + v4z('trait', u.gen, 'fire')) * armFire(target) : 1);   // 第七版特技：火攻（只加火计）；兵种：藤甲、象兵怕火
    }

    // ======================================================== 新计策（第三版） --
    // 计策目录与规则字段见 js/tactics-data.js。原四计（kind 为数字）不经过这里。
    knownTactics(u) {
      const T = SG.Tactics;
      if (T && typeof T.known === 'function') return T.known(u.gen);
      return Defs.tactics.filter(t => u.gen.intel >= t.reqInt);
    }
    knowsTactic(u, t) {
      if (typeof t.kind !== 'string') return u.gen.intel >= t.reqInt;
      const P = SG.Progress;
      if (P && P.enabled === false) return false;
      return Array.isArray(u.gen.tactics) && u.gen.tactics.indexOf(t.id) >= 0;
    }
    // 地形需求：river 目标在河上或临河；cover 目标在林地 / 山丘上或紧邻之
    tacNeedOk(t, e) {
      if (t.need === 'river') return this.nearRiver(e.x, e.y);
      if (t.need === 'cover') {
        const cov = (x, y) => this.inBounds(x, y) && (this.map[x][y] === Terrain.Forest || this.map[x][y] === Terrain.Hill);
        if (cov(e.x, e.y)) return true;
        for (const d of BattleModel.Dirs) if (cov(e.x + d.x, e.y + d.y)) return true;
        return false;
      }
      return true;
    }
    newTacticTargets(u, t) {
      if (!u.alive) return [];
      const dist = BattleModel.dist;
      if (t.target === 'enemy') return this.foesOf(u).filter(e => dist(e, u) <= t.range && this.tacNeedOk(t, e));
      if (t.target === 'ally') {
        return this.alive(u.side).filter(a => dist(a, u) <= t.range &&
          (t.heal ? (t.cure ? this.needsHeal(a) : a.troops < this.healCapOf(a) * 0.95) : true));
      }
      return [u];
    }
    newTacticUsable(u, t) {
      if (!this.knowsTactic(u, t)) return { ok: false, why: '尚未习得' };
      if (u.gen.intel < (t.reqInt | 0)) return { ok: false, why: '智力不足（需 ' + t.reqInt + '）' };
      const r = u.tacReady && u.tacReady[t.id];
      if (r && this.day < r) return { ok: false, why: '冷却中（第 ' + r + ' 日起可用）' };
      if (t.food && this.food[u.side] < 50) return { ok: false, why: '军粮不足' };
      if (t.need && this.newTacticTargets(u, t).length === 0) return { ok: false, why: t.need === 'river' ? '射程内无临河的敌军' : '射程内无靠近林地 / 山丘的敌军' };
      return { ok: true, why: '' };
    }
    // 成功率（原四计：火计 / 落石 / 混乱同第一版公式，激励必定成功）
    tacticChance(u, t, target) {
      if (typeof t.kind !== 'string') {
        if (t.kind === TacticKind.Inspire || !target) return 1;
        return M.clamp(0.5 + (u.gen.intel - target.gen.intel) / 110 + this.tacHitAdj(u, target), 0.12, 0.92);
      }
      const r = t.roll;
      if (!r || !target || target.side === u.side) return 1;
      let p = r.base + (u.gen.intel - target.gen.intel) / r.div + this.tacHitAdj(u, target);
      if (r.forest && this.map[target.x][target.y] === Terrain.Forest) p += r.forest;
      if (r.lowMorale && target.morale < 50) p += r.lowMorale;
      return M.clamp(p, r.min, r.max);
    }
    // 计策伤害（期望值，不含随机浮动）：(base + per × 智力) × 敌兵力系数 ÷ 敌防御加成；林地、城防修正；溅射
    tacDmg(u, e, t, primary) {
      const D = t.dmg;
      let d = (D.base + D.per * u.gen.intel) * M.clamp(e.troops / 2500, 0.4, 1.4) / this.modK(e, 'def') * this.tacK(u, e);
      const tt = this.map[e.x][e.y];
      if (D.forest && tt === Terrain.Forest) d *= D.forest;
      if (!D.pierce && (tt === Terrain.Castle || tt === Terrain.Gate)) d *= 0.6;
      if (!primary) d *= D.splash || 0;
      return d;
    }
    // 效果清单（与 spPlan 同结构，由 applyPlan 结算；纯计算）
    tacticPlan(u, t, target) {
      const dist = BattleModel.dist;
      const I = u.gen.intel;
      const foes = this.foesOf(u), friends = this.alive(u.side);
      const tg = target || u;
      const sp = { id: 'tac:' + t.id, name: t.name, kind: t.id, fx: t.fx, color: t.color, power: 0, tactic: true };
      const pl = {
        sp, kind: t.id, tactic: t, unit: u, target: tg, center: P(tg.x, tg.y), area: [], dmg: [], foe: [], ally: [],
        burn: [], douse: [], refresh: [], ap: 0, move: null, push: null, blocked: null, kill: null, drain: 0, pool: null, seq: false,
      };
      const morale = Math.round((t.morale || 0) + (t.moraleI || 0) * I);
      const src = 'tac:' + t.id;
      if (t.target === 'enemy') {
        const R = t.radius || 0;
        const list = [tg].concat(R > 0 ? foes.filter(e => e !== tg && dist(e, tg) <= R) : []);
        pl.area = this.areaTiles(tg, R);
        for (const e of list) {
          if (t.dmg) { const a = this.tacDmg(u, e, t, e === tg); if (a > 0) pl.dmg.push({ unit: e, amt: a, primary: e === tg, onFail: false }); }
          const f = { unit: e, morale: morale < 0 ? morale : 0, p: 0, turns: 0, mod: null };
          if (t.confuse) { const c = t.confuse; f.p = c.base >= 1 ? 1 : M.clamp(c.base + (I - e.gen.intel) / c.div, c.min, c.max); f.turns = c.turns; }
          // 削弱持续 N 日 = 敌军之后 N 次本方行动（加成在受影响部队本方行动开始时计时，故 +1；中毒按日发作，不加）
          if (t.mod) f.mod = Object.assign({ src }, t.mod, { days: t.mod.days + (t.mod.dot > 0 ? 0 : 1) });
          if (f.morale || f.p > 0 || f.mod) pl.foe.push(f);
        }
        if (t.douse) for (const p of pl.area) if (this.burning[p.x][p.y] > 0) pl.douse.push(P(p.x, p.y));
        // 范围封顶（同必杀技）：次要目标合计不超过 AREA_TOTAL × 主目标 − 主目标
        if (pl.dmg.length > 1) {
          const b = pl.dmg[0].primary ? pl.dmg[0].amt : Math.max(...pl.dmg.map(h => h.amt));
          let S0 = 0;
          for (const h of pl.dmg) if (!h.primary) S0 += Math.min(h.amt, h.unit.troops);
          const P0 = pl.dmg[0].primary ? Math.min(b, tg.troops) : 0;
          const cap = Math.max(((SG.Specials && SG.Specials.AREA_TOTAL) || 2.5) * b - P0, 0.4 * b);
          if (S0 > cap) { const k = cap / S0; for (const h of pl.dmg) if (!h.primary) h.amt *= k; pl.areaK = k; }
        }
      } else {
        const c = t.target === 'self' ? u : tg;
        const R = t.radius || 0;
        pl.center = P(c.x, c.y);
        pl.area = this.areaTiles(c, R);
        for (const a of friends) if (dist(a, c) <= R) {
          const heal = t.heal ? Math.max(0, Math.min(this.healCapOf(a) - a.troops, M.roundToInt((t.heal + (t.healI || 0) * I) * this.maxTroopsOf(a)))) : 0;
          const mod = t.mod ? Object.assign({ src }, t.mod) : null;
          if (heal > 0 || morale > 0 || mod || t.cure) pl.ally.push({ unit: a, morale: morale > 0 ? morale : 0, heal, cure: !!t.cure, mod });
        }
        if (t.foeConfuse) {
          const fc = t.foeConfuse;
          for (const e of foes) if (dist(e, u) <= R) pl.foe.push({ unit: e, morale: 0, p: M.clamp(fc.base + (I - e.gen.intel) / fc.div, fc.min, fc.max), turns: fc.turns, mod: null });
        }
      }
      return pl;
    }
    // 电脑用：期望价值 = 成功率 × (specialValue + 削弱的价值)
    tacticValue(u, t, target) {
      const dist = BattleModel.dist;
      const pl = this.tacticPlan(u, t, target);
      let v = this.specialValue(u, pl);
      const friends = this.alive(u.side);
      for (const f of pl.foe) {
        const m = f.mod;
        if (!m || m.dot > 0) continue;
        const e = f.unit;
        let near = null, bd = 1e9;
        for (const a of friends) { const d = dist(a, e); if (d < bd) { bd = d; near = a; } }
        if (!near) continue;
        // 敌方的削弱在其本方行动开始时 −1 日：除之后 days − 1 次己方行动外，本次行动中尚未出手的友军也受益（计半日）
        const days = m.days - 1 + BattleModel.aiTactic.nowDays;
        if (m.atk && m.atk < 1) v += (1 - m.atk) * this.threat(e, near) * days * 0.8;
        if (m.def && m.def < 1) {
          let inc = 0;
          for (const a of friends.filter(x => dist(x, e) <= 3).slice(0, 2)) inc += Math.min(e.troops, this.atkExpect(a, e));
          v += (1 / m.def - 1) * inc * days * 0.6;
        }
        if (m.counter && m.counter < 1) v += (1 - m.counter) * this.atkExpect(e, near) * Balance.CounterRatio * days * 0.5;
        if (m.move && m.move < 0) v += (bd > 2 ? 25 : 10) * days;
      }
      return v * this.tacticChance(u, t, target);
    }
    // 电脑：划算时使用习得的新计策 → { tactic, target, value } | null（不耗随机数）
    aiTactic(u) {
      const P = SG.Progress;
      if ((P && P.enabled === false) || !u.gen || !Array.isArray(u.gen.tactics)) return null;
      let best = null;
      for (const t of this.knownTactics(u)) {
        if (typeof t.kind !== 'string' || !this.tacticUsable(u, t).ok) continue;
        for (const tg of this.newTacticTargets(u, t)) {
          const v = this.tacticValue(u, t, tg);
          if (!best || v > best.value) best = { tactic: t, target: tg, value: v };
        }
      }
      if (!best) return null;
      // 与本手最好的普通攻击 / 火计期望比较。不与敌相邻时别无他事可做（移动已在前），门槛更低——
      // 否则伪报、挑拨这类削弱计的期望价值很少过线，委任与电脑几乎从不施展（第三版修订）
      const A = BattleModel.aiTactic, adj = this.adjacentEnemies(u).length > 0;
      return best.value >= Math.max(this.aiNormalValue(u) * (adj ? A.kAdj : A.kFree), adj ? A.floorAdj : A.floorFree) ? best : null;
    }
    useNewTactic(u, t, target) {
      const res = this.newRes();
      res.tactic = t; res.kind = t.id; res.name = t.name;
      const us = this.newTacticUsable(u, t);
      if (!us.ok || !u.alive || this.result !== 0) { res.why = us.why || '无法施展'; return res; }
      const cands = this.newTacticTargets(u, t);
      if (!cands.length) { res.why = '范围内无目标'; return res; }
      if (!target || cands.indexOf(target) < 0) target = cands[0];
      res.target = target; res.center = P(target.x, target.y);
      if (t.cd > 0) { if (!u.tacReady) u.tacReady = {}; u.tacReady[t.id] = this.day + t.cd + 1; }   // 「冷却 N 日」：之后 N 日不能用
      const p = this.tacticChance(u, t, target);
      if (p < 1 && SG.Random.value() > p) {
        res.resisted.push(target);
        if (u.xp) u.xp.tacFail++;
        return res;
      }
      const pl = this.tacticPlan(u, t, target);
      res.success = true; res.center = pl.center; res.area = pl.area;
      this.applyPlan(u, pl, res);
      if (t.food && res.heal > 0) this.food[u.side] = Math.max(0, this.food[u.side] - Math.ceil(res.heal / t.food));
      if (u.xp) u.xp.tactics++;
      this.checkEnd();
      return res;
    }

    // ======================================================== 战后经验 --
    // 分出胜负时调用一次（checkEnd / 期限）：按 u.xp 结算经验与战绩（SG.Progress），结果在 this.progress
    settleProgress() {
      if (this.progressDone || this.result === 0) return;
      this.progressDone = true;
      if (this.setup) this.setup.progressDone = true;
      this.progress = [];
      if (this.setup) this.setup.progress = this.progress;     // 与自动结算相同：界面战后读 setup.progress
      const Pg = SG.Progress;
      if (!Pg || !Pg.enabled) return;
      const win = this.result === 1 ? 0 : 1;
      for (const u of this.units) {
        if (!u.gen || !(u.troops0 > 0) || u.side > 1) continue;     // 无兵上阵的武将不计（与自动结算 autoBattle 相同）；第六版：贼寇 / 奇遇的部队不计
        const won = u.side === win;
        const x = u.xp || {};
        const e = Pg.battleExp(Object.assign({}, x, { won, commander: !!u.commander }));
        Pg.note(u.gen, won, x.routs | 0, x.duelWin | 0);
        const r = Pg.gain(u.gen, e, 'battle');
        this.progress.push({ gen: u.gen, side: u.side, won, exp: e, from: r ? r.from : u.gen.level, to: r ? r.to : u.gen.level, learned: r ? r.learned : [], xp: Object.assign({}, x) });
      }
    }

    // 单挑：是否应战（拒绝时双方士气变化）。随机数调用与第一版 duel() 完全相同
    // 第五版：answer（可缺省）= true / false —— 被挑战的是玩家亲自指挥的部队时由玩家决定（不取随机数）；电脑与委任照旧按规则。
    // 一次挑战只调用一次（有副作用：拒绝时改士气）；控制器把结果传给格斗画面、duel() 与配音。
    // 第七版：屡次拒战，士气一次次下降；士气降到 0 时无颜再拒，必须应战
    duelMustAccept(a, b) { return !!(b && b.morale <= 0) || !!(gearBattle() && SG.Items.duelLure && SG.Items.duelLure(a.gen)); }   // 第四版 ITEMS §7.2 小霸王兜鍪：持有者的挑战必定应战
    // 第五版：被挑战的是玩家的武将、而玩家没有亲自作答（委任、自动结算）时，按稳妥的规则代答，不掷骰：
    // 君主须武力高出对方 5 以上、主将须高出 2 以上才应战，其余武将不低于对方 3 以上即应战（此前照电脑的规则，弱者也有约四成机会应战，君主因此丧命）
    duelCautious(a, b) {
      const g = G();
      const margin = g && g.isRuler(b.gen) ? 5 : b.commander ? 2 : -3;
      return b.gen.war >= a.gen.war + margin;
    }
    isHumanUnit(u) { const g = G(); return !!g && g.player >= 0 && !!u.gen && u.gen.faction === g.player; }
    duelAccepts(a, b, answer) {
      if (a.hidden) a.hidden = false;
      if (b.gen && b.gen.enc === 'hermit') return true;   // 第六版：隐世豪杰来者不拒（不取随机数）
      if (b.morale <= 0) { b.duelForced = true; return true; }   // 第七版：士气已尽，不得不应战（不取随机数）
      if (gearBattle() && SG.Items.duelLure && SG.Items.duelLure(a.gen)) return true;   // 必定应战（不取随机数）
      if (answer !== true && answer !== false && this.isHumanUnit(b)) answer = this.duelCautious(a, b);
      const ok = answer === true || answer === false ? answer : BattleModel.duelRule(a, b);
      if (!ok) { b.morale = Math.max(0, b.morale - 12); a.morale = Math.min(100, a.morale + 8); }
      return ok;
    }
    // 单挑：结算胜负后果（败者溃散、其军士气 −8、胜者士气 +15）。供格斗单挑画面（js/duel-game.js）结束后调用
    // info（可缺省）= { kind: 'ko' | 'time' | 'skip', big, … }：格斗画面（DuelGame.perform）与速算单挑传入；big = 击倒的一击是会心、绝技或终结技
    duelFinish(a, b, winnerIsA, rounds, info) {
      const winner = winnerIsA ? a : b, loser = winnerIsA ? b : a;
      loser.troops = 0; loser.alive = false; this.setup.routed.add(loser.gen.id);
      this._actor = winner;   // 单挑败者全军士气 −8 已在下面，不再叠加兵败如山倒
      if (loser.side > 1 && this.ev && SG.BattleEvents) SG.BattleEvents.onRout(this, loser);
      if (gearBattle() && loser.side < 2) this.gearRouted(loser, winner);
      if (winner.xp) { winner.xp.duelWin++; this.xpHit(winner, loser, 0); }
      if (loser.xp) loser.xp.duelLoss++;
      for (const o of this.alive(loser.side)) o.morale = Math.max(0, o.morale - 8);
      winner.morale = Math.min(100, winner.morale + 15);
      // 第四版 ITEMS §8.2 阵斩：君主单挑被击倒——会心 / 绝技 / 终结技一击 35 %，其他击倒 15 %，时间到 0（只在概率 > 0 时取一个随机数）
      let slain = false;
      if (info && info.kind === 'ko' && slayOn() && loser.side < 2 && winner.side < 2) slain = !!SG.Items.rollSlay(loser.gen, 'duelKO', winner.gen.faction, { big: !!info.big });
      this.checkEnd();
      return { accepted: true, rounds: rounds || [], winner: winnerIsA ? 0 : 1, slain };
    }
    duel(a, b, accepted) {   // accepted（可缺省）：控制器已经判定过应战与否时传入，不再判定第二次
      const r = { accepted: false, rounds: [], winner: 0 };
      r.accepted = typeof accepted === 'boolean' ? accepted : this.duelAccepts(a, b);
      if (!r.accepted) return r;
      let hpA = 100, hpB = 100;
      for (let i = 0; i < 30 && hpA > 0 && hpB > 0; i++) {
        const wa = a.gen.war + v4z('trait', a.gen, 'duel'), wb = b.gen.war + v4z('trait', b.gen, 'duel');   // 第七版特技：斗将
        const who = SG.Random.value() < wa / (wa + wb) ? 0 : 1;
        const striker = who === 0 ? a : b;
        const dmg = M.roundToInt(SG.Random.rangeInt(6, 16) * (0.6 + (who === 0 ? wa : wb) / 120));
        if (who === 0) hpB = Math.max(0, hpB - dmg); else hpA = Math.max(0, hpA - dmg);
        r.rounds.push({ who, dmg, hpA, hpB });
      }
      r.winner = hpA >= hpB ? 0 : 1;
      // 速算单挑没有会心 / 绝技 / 终结技：体力归零 = 「其他击倒」，时间到 = 不斩（ITEMS §8.2）
      const fin = this.duelFinish(a, b, r.winner === 0, r.rounds, { kind: (r.winner === 0 ? hpB : hpA) <= 0 ? 'ko' : 'time', big: false });
      if (fin.slain) r.slain = true;
      return r;
    }

    changeFormation(u, f) { u.formation = f; }
    formationAllowed(u, f) { const d = Defs.formations[f]; return u.gen.intel >= d.reqInt && u.gen.war >= d.reqWar; }

    // ======================================================== 必杀技 --
    // 招式数据由 SG.Specials.of(gen) 提供（js/specials.js，已按机制补全默认参数）。
    // 未载入 specials.js 或 BattleModel.specialsEnabled = false 时，必杀技一律不可用，电脑也不会考虑。
    // 该部队会的全部必杀（专属在前；第三版起含习得的可习得必杀，见 SG.Specials.known）
    knownSpecials(u) {
      if (!BattleModel.specialsEnabled || !u || !u.gen || !SG.Specials || typeof SG.Specials.of !== 'function') return [];
      if (typeof SG.Specials.known === 'function') return SG.Specials.known(u.gen);
      const sp = SG.Specials.of(u.gen);
      return sp ? [sp] : [];
    }
    spWasUsed(u, sp) { return (Array.isArray(u.spUsed) && u.spUsed.indexOf(sp.id) >= 0) || (!sp.pool && !!u.specialUsed); }
    // id（编号或招式对象）缺省时：u.spPick → 第一招尚可施展且有目标的 → 第一招未施展的 → 专属必杀
    specialOf(u, id) {
      const list = this.knownSpecials(u);
      if (!list.length) return null;
      if (id && typeof id === 'object') id = id.id;
      if (id) return list.find(s => s.id === id) || null;
      if (u.spPick) { const p = list.find(s => s.id === u.spPick); if (p) return p; }
      if (list.length === 1) return list[0];
      for (const s of list) if (!this.spWasUsed(u, s) && this.targetsOf(u, s).length > 0) return s;
      return list.find(s => !this.spWasUsed(u, s)) || list[0];
    }

    // ---- 限时加成 ----
    // mod = { src: 来源（招式 id，同来源不叠加、刷新）, atk, def, counter（乘数）, move（加值）, dot（每日损兵比例）, days }
    modK(u, key) {
      const ms = u.mods;
      if (!ms || ms.length === 0) return 1;
      let k = 1;
      for (const m of ms) if (typeof m[key] === 'number') k *= m[key];
      return k;
    }
    addMod(u, mod) {
      if (!u.mods) u.mods = [];
      const i = u.mods.findIndex(m => m.src === mod.src);
      if (i >= 0) u.mods[i] = mod; else u.mods.push(mod);
    }
    // 计时规则（攻守双方对称）：
    //   中毒（dot > 0）：每日结束时（endDay）损兵一次、days −1——无论谁施毒，都恰好发作 days 次。
    //   其余加成（攻 / 防 / 反击 / 机动）：在该部队本方下一次行动开始时（startSide）days −1、到 0 移除。
    //     于是「持续 N 日」= 本方剩余的这次行动 + 敌方 N 次行动 + 本方之后 N−1 次行动，攻方施展与守方施展一样长。
    //     （若也按 endDay 计时，守方最后行动、施展后立刻过日，1 日的加成在敌方行动前就会失效。）
    tickMods(u) {
      for (const m of u.mods) {
        if (!(m.dot > 0)) continue;
        if (u.alive) {
          const d = Math.max(20, M.roundToInt(u.troops * m.dot));
          u.troops -= d;
          this.dayLog.push(u.gen.name + '中毒，损兵 ' + d);
          this.checkRout(u);
        }
        m.days--;
      }
      u.mods = u.mods.filter(m => m.days > 0);
    }
    expireMods(u) {
      for (const m of u.mods) if (!(m.dot > 0)) m.days--;
      u.mods = u.mods.filter(m => m.days > 0);
    }
    // 混乱的计数在每日结束时（守方行动之后）统一 −1。必杀技造成的「混乱 N 日」要让目标恰好失去 N 次本方行动：
    //   攻方行动中混乱守军 → 守军当日即失去行动，计数 N；守方行动中混乱攻军 → 过日先 −1，计数须为 N + 1。
    confuseCount(e, turns) { return turns + (e.side === 1 && this.side === 0 ? 0 : 1); }
    // 部队 x 今后还会因混乱失去的本方行动次数（不含正在进行的本方行动）
    confusedPhases(x) {
      const c = x.confused | 0;
      if (c <= 0) return 0;
      return x.side === 1 && this.side === 0 ? c : c - 1;
    }

    // ---- 计算基准 ----
    // 一次普通攻击的期望伤害（不含随机浮动）
    atkExpect(a, t) { return this.atkPower(a) * Balance.DamageK / this.defFactor(t); }
    // 第四版：含会心期望的普通攻击（COMBAT-V4 §2.4；只用于 aiNormalValue，其余 atkExpect 不含会心，必杀 / 计策的设计比例不变）
    atkExpectCrit(a, t) {
      const Mo = SG.Mods;
      if (!Mo || !Mo.critChance || !Mo.critEnabled || !Mo.critEnabled()) return this.atkExpect(a, t);
      return this.atkExpect(a, t) * (1 + Mo.critChance(a) * (Mo.critK(a) - 1));
    }
    routBonus(t) { return t.commander ? 6000 : 300; }
    // 必杀技伤害基准（期望值）。
    //   武力系（stat 'war'）：一次普通攻击的期望伤害 × 武勇系数（0.8 + 武力/500），随己方兵力、阵型、训练、士气与敌方防御变化；
    //     pierce 时无视地形防御。
    //   智力 / 政治系：与计策同量级 (200 + 能力×9) × 敌兵力系数，不随己方兵力变化；城门 / 本城内 ×0.7。
    spBase(u, t, sp) {
      const stat = sp.stat || 'war';
      const v = statOf(u.gen, stat);
      if (stat === 'intel' || stat === 'pol') {
        let d = (200 + v * 9) * M.clamp(t.troops / 2500, 0.4, 1.4) / this.modK(t, 'def') * this.tacK(u, t);
        const tt = this.map[t.x][t.y];
        if (tt === Terrain.Castle || tt === Terrain.Gate) d *= 0.7;
        return d;
      }
      let def = this.defFactor(t);
      if (sp.pierce) def /= Defs.terrainDef(this.map[t.x][t.y]);
      return Math.max(30, this.atkPower(u) * Balance.DamageK / def * statScale(v));
    }
    // 火攻的地形修正
    fireMod(x, y) {
      const tt = this.map[x][y];
      return tt === Terrain.Forest ? 1.5 : tt === Terrain.River ? 0.5 : 1;
    }
    nearRiver(x, y) {
      // 河川与水域（8，湖海，SG.BattleTerrain.Water）都算临水：水计与水淹类必杀可用
      const wet = t => t === Terrain.River || t === 8;
      if (this.inBounds(x, y) && wet(this.map[x][y])) return true;
      for (const d of BattleModel.Dirs) { const nx = x + d.x, ny = y + d.y; if (this.inBounds(nx, ny) && wet(this.map[nx][ny])) return true; }
      return false;
    }
    // 以 c 为中心、曼哈顿半径 r 内的格子
    areaTiles(c, r) {
      const out = [];
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
        const x = c.x + dx, y = c.y + dy;
        if (Math.abs(dx) + Math.abs(dy) <= r && this.inBounds(x, y)) out.push(P(x, y));
      }
      return out;
    }
    maxTroopsOf(u) { return SG.maxTroops ? SG.maxTroops(u.gen) : Balance.GeneralTroopBase + u.gen.war * Balance.GeneralTroopPerWar; }
    // 回复上限：出阵时的兵力（且不超过统率上限）——必杀只能补回战损，不能凭空增兵
    healCapOf(u) { return Math.min(this.maxTroopsOf(u), u.troops0 != null ? u.troops0 : u.troops); }
    needsHeal(b) { return b.alive && (b.troops < this.healCapOf(b) * 0.95 || this.confusedPhases(b) > 0); }
    // 直线突击：t 须与 u 同行 / 同列、距离 1..range，中间各格可通行且无部队。返回落点（敌军前一格；相邻时为原地）
    chargeLanding(u, t, range) {
      if (u.x !== t.x && u.y !== t.y) return null;
      const d = BattleModel.dist(u, t);
      if (d < 1 || d > range) return null;
      const dx = Math.sign(t.x - u.x), dy = Math.sign(t.y - u.y);
      let x = u.x, y = u.y;
      const path = [P(x, y)];
      for (let i = 1; i < d; i++) {
        x += dx; y += dy;
        if (!this.passable(x, y) || this.unitAt(x, y) != null) return null;
        path.push(P(x, y));
      }
      return { x, y, dx, dy, dash: d - 1, path };
    }
    // 疾行：可再行动的友军（已行动、未混乱），相邻敌军者优先，其次兵多者
    hasteCands(u, sp) {
      const dist = BattleModel.dist;
      const list = this.alive(u.side).filter(a => a !== u && a.acted && a.confused <= 0 && dist(a, u) <= sp.radius);
      return Seq.orderByDesc(list, a => (this.adjacentEnemies(a).length > 0 ? 100000 : 0) + a.troops).slice(0, Math.max(1, sp.count));
    }

    // ---- 目标与可用性 ----
    specialTargets(u, id) { const sp = this.specialOf(u, id); return sp ? this.targetsOf(u, sp) : []; }
    targetsOf(u, sp) {
      if (!sp || !u.alive) return [];
      const dist = BattleModel.dist;
      const foes = this.foesOf(u), friends = this.alive(u.side);
      switch (sp.kind) {
        case 'cleave': return foes.filter(e => dist(e, u) === 1);
        case 'charge': return foes.filter(e => this.chargeLanding(u, e, sp.range) != null);
        case 'blaze': return foes.filter(e => dist(e, u) <= sp.range && this.map[e.x][e.y] !== Terrain.River);
        case 'roar': return foes.some(e => dist(e, u) <= sp.radius) ? [u] : [];
        case 'rally': case 'command': case 'fortify': return [u];
        case 'haste': return this.hasteCands(u, sp).length > 0 ? [u] : [];
        case 'heal': return friends.filter(a => dist(a, u) <= sp.range && friends.some(b => dist(a, b) <= sp.radius && this.needsHeal(b)));
        default: return foes.filter(e => dist(e, u) <= sp.range);
      }
    }
    // id 缺省且未选招时：是否还有任何一招可用（why 为第一招不可用的原因；全部施展过为「本战已施展」）
    specialUsable(u, id) {
      const list = this.knownSpecials(u);
      if (!list.length) return { ok: false, why: BattleModel.specialsEnabled && SG.Specials ? '无必杀技' : '必杀技未开放' };
      if (id == null && !(u.spPick && list.some(s => s.id === u.spPick))) {
        let first = null;
        for (const s of list) {
          const r = this.spUsable1(u, s);
          if (r.ok) return r;
          if (!first && r.why !== '本战已施展') first = r;
        }
        return first || { ok: false, why: '本战已施展' };
      }
      const sp = this.specialOf(u, id);
      if (!sp) return { ok: false, why: '未习得此招' };
      return this.spUsable1(u, sp);
    }
    spUsable1(u, sp) {
      if (this.result !== 0) return { ok: false, why: '战斗已结束' };
      if (!u.alive) return { ok: false, why: '已溃散' };
      if (this.spWasUsed(u, sp)) return { ok: false, why: '本战已施展' };
      if (u.confused > 0) return { ok: false, why: '混乱中' };
      if (this.targetsOf(u, sp).length === 0) {
        switch (sp.kind) {
          case 'cleave': case 'roar': return { ok: false, why: '附近无敌军' };
          case 'charge': return { ok: false, why: '直线上无可突击的敌军' };
          case 'heal': return { ok: false, why: '附近无受伤友军' };
          case 'haste': return { ok: false, why: '附近无已行动的友军' };
          default: return { ok: false, why: '射程内无敌军（射程 ' + sp.range + '）' };
        }
      }
      return { ok: true, why: '' };
    }

    // ---- 效果清单（纯计算：不改状态、不耗随机数） ----
    // 返回 plan = { sp, kind, unit, target, center, area, dmg: [{unit, amt, primary, onFail}], foe: [{unit, morale, p, turns, mod}],
    //               ally: [{unit, morale, heal, cure, mod}], burn, douse, refresh, ap, move, push, blocked, kill, drain, pool, seq }
    specialPlan(u, target, id) {
      const sp = this.specialOf(u, id);
      return sp ? this.spPlan(u, sp, target) : null;
    }
    spPlan(u, sp, target) {
      const dist = BattleModel.dist;
      const t = target || u;
      const foes = this.foesOf(u), friends = this.alive(u.side);
      const pl = {
        sp, kind: sp.kind, unit: u, target: t, center: P(t.x, t.y), area: [], dmg: [], foe: [], ally: [],
        burn: [], douse: [], refresh: [], ap: 0, move: null, push: null, blocked: null, kill: null, drain: 0, pool: null, seq: false,
      };
      const W = u.gen.war, I = u.gen.intel;
      const sv = statOf(u.gen, sp.stat || 'war');
      const kS = 0.75 + sv / 400;                     // 辅助类招式的能力系数（能力 100 → 1.0）
      const base = e => this.spBase(u, e, sp);
      const hit = (e, amt, primary, onFail) => pl.dmg.push({ unit: e, amt: Math.max(0, amt), primary: !!primary, onFail: !!onFail });
      const foeFx = (e, o) => {
        let f = pl.foe.find(q => q.unit === e);
        if (!f) { f = { unit: e, morale: 0, p: 0, turns: 0, mod: null }; pl.foe.push(f); }
        if (o.morale) f.morale += o.morale;
        if (o.p > 0) { f.p = 1 - (1 - f.p) * (1 - M.clamp01(o.p)); f.turns = Math.max(f.turns, o.turns || 1); }
        if (o.mod) f.mod = o.mod;
      };
      const allyFx = (a, o) => {
        let f = pl.ally.find(q => q.unit === a);
        if (!f) { f = { unit: a, morale: 0, heal: 0, cure: false, mod: null }; pl.ally.push(f); }
        if (o.morale) f.morale += o.morale;
        if (o.heal) f.heal += o.heal;
        if (o.cure) f.cure = true;
        if (o.mod) f.mod = o.mod;
      };
      // 命中敌军的通用附加：士气、混乱（概率按所用能力之差修正）
      const extras = e => {
        if (sp.morale) foeFx(e, { morale: sp.morale });
        if (sp.confuse > 0) {
          const diff = (sp.stat === 'intel' || sp.stat === 'pol') ? I - e.gen.intel : W - e.gen.war;
          foeFx(e, { p: M.clamp(sp.confuse * (1 + diff / 120), 0, 0.9), turns: sp.turns });
        }
      };
      const healAmt = a => Math.max(0, Math.min(this.healCapOf(a) - a.troops, M.roundToInt(sp.heal * this.maxTroopsOf(a) * kS)));
      const burnable = (x, y) => this.passable(x, y) && this.map[x][y] !== Terrain.River && !friends.some(a => a.x === x && a.y === y);
      const src = sp.id || sp.name;
      switch (sp.kind) {
        case 'smite': case 'drain':
          hit(t, sp.power * base(t), true); extras(t);
          pl.area = [P(t.x, t.y)];
          if (sp.kind === 'drain') pl.drain = sp.drain * (0.7 + u.gen.pol / 333);
          break;
        case 'cleave':
          hit(t, sp.power * base(t), true); extras(t);
          for (const e of foes) if (e !== t && dist(e, u) === 1) { hit(e, sp.power * sp.splash * base(e), false); extras(e); }
          pl.center = P(u.x, u.y); pl.area = this.areaTiles(u, 1);
          break;
        case 'charge': {
          const L = this.chargeLanding(u, t, sp.range);
          if (!L) break;
          if (L.x !== u.x || L.y !== u.y) pl.move = { from: P(u.x, u.y), to: P(L.x, L.y) };
          let k = 1 + sp.dash * L.dash;
          if (sp.push) {
            // 本城、城门上的部队据守不退（否则一记突击就能把守将撞出本城，随后踏入即破城）
            const tt = this.map[t.x][t.y], held = tt === Terrain.Castle || tt === Terrain.Gate;
            const bx = t.x + L.dx, by = t.y + L.dy;
            if (!held && this.passable(bx, by) && this.unitAt(bx, by) == null && this.map[bx][by] !== Terrain.Castle) pl.push = { unit: t, from: P(t.x, t.y), to: P(bx, by) };
            else { k += 0.25; pl.blocked = t; }                  // 退无可退：撞击伤害 +25%
          }
          // 冲刺与撞击加成合计封顶（SG.Specials.CHARGE_CAP），单体伤害不超出平衡目标太多
          hit(t, sp.power * base(t) * Math.min(k, SG.Specials.CHARGE_CAP || 1.3), true); extras(t);
          pl.area = L.path.concat([P(t.x, t.y)]);
          break;
        }
        case 'rampage': {
          const others = Seq.orderBy(foes.filter(e => e !== t && dist(e, u) <= sp.range), e => dist(e, u) * 100000 - e.troops);
          const pool = pl.pool = [t].concat(others);
          pl.seq = true;
          for (let i = 0; i < sp.strikes; i++) { const e = pool[i % pool.length]; hit(e, sp.power * base(e), i === 0); }
          for (const e of pool.slice(0, Math.min(pool.length, sp.strikes))) extras(e);
          pl.area = pool.slice(0, Math.min(pool.length, sp.strikes)).map(e => P(e.x, e.y));
          break;
        }
        case 'volley':
          hit(t, sp.power * base(t), true); extras(t);
          for (const e of foes) if (e !== t && sp.radius > 0 && dist(e, t) <= sp.radius) { hit(e, sp.power * sp.splash * base(e), false); extras(e); }
          pl.area = this.areaTiles(t, sp.radius);
          break;
        case 'blaze':
          pl.area = this.areaTiles(t, sp.radius);
          for (const e of foes) if (dist(e, t) <= sp.radius) { hit(e, sp.power * (e === t ? 1 : sp.splash) * base(e) * this.fireMod(e.x, e.y), e === t); extras(e); }
          if (sp.burn > 0) for (const p of pl.area) if (burnable(p.x, p.y)) pl.burn.push({ x: p.x, y: p.y, days: sp.burn });
          break;
        case 'storm':
          pl.area = this.areaTiles(t, sp.radius);
          for (const e of foes) if (dist(e, t) <= sp.radius) {
            hit(e, sp.power * base(e) * (sp.burn > 0 ? this.fireMod(e.x, e.y) : 1), e === t); extras(e);
            if (sp.burn > 0 && burnable(e.x, e.y)) pl.burn.push({ x: e.x, y: e.y, days: sp.burn });
          }
          break;
        case 'flood':
          pl.area = this.areaTiles(t, sp.radius);
          for (const e of foes) if (dist(e, t) <= sp.radius) { hit(e, sp.power * base(e) * (this.nearRiver(e.x, e.y) ? (SG.Specials.FLOOD_RIVER || 1.4) : (SG.Specials.FLOOD_DRY || 0.85)), e === t); extras(e); }
          for (const p of pl.area) if (this.burning[p.x][p.y] > 0) pl.douse.push(P(p.x, p.y));
          break;
        case 'roar':
          pl.center = P(u.x, u.y); pl.area = this.areaTiles(u, sp.radius);
          for (const e of foes) if (dist(e, u) <= sp.radius) {
            if (sp.power > 0) hit(e, sp.power * base(e), false);
            foeFx(e, { morale: M.roundToInt(sp.morale * (0.75 + W / 400)) });
            if (sp.confuse > 0) foeFx(e, { p: M.clamp(sp.confuse * (1 + (W - e.gen.war) / 100), 0, 0.9), turns: sp.turns });
          }
          break;
        case 'rally':
          pl.center = P(u.x, u.y); pl.area = this.areaTiles(u, sp.radius);
          for (const a of friends) if (dist(a, u) <= sp.radius) {
            allyFx(a, { morale: M.roundToInt(sp.morale * kS), heal: healAmt(a), cure: sp.cure > 0 });
            if (sp.atk > 1) allyFx(a, { mod: { src, atk: 1 + (sp.atk - 1) * kS, days: sp.turns } });
          }
          break;
        case 'command':
          pl.center = P(u.x, u.y); pl.area = this.areaTiles(u, sp.radius);
          for (const a of friends) if (dist(a, u) <= sp.radius)
            allyFx(a, { morale: M.roundToInt(sp.morale * kS), mod: { src, atk: 1 + (sp.atk - 1) * kS, def: 1 + (sp.def - 1) * kS, days: sp.turns } });
          break;
        case 'fortify':
          pl.center = P(u.x, u.y); pl.area = this.areaTiles(u, sp.radius);
          for (const a of friends) if (dist(a, u) <= sp.radius)
            allyFx(a, { morale: M.roundToInt(sp.morale * kS), mod: { src, def: 1 + (sp.def - 1) * kS, counter: 1 + (sp.counter - 1) * kS, days: sp.turns } });
          break;
        case 'haste':
          pl.center = P(u.x, u.y); pl.area = this.areaTiles(u, sp.radius);
          pl.refresh = this.hasteCands(u, sp);
          pl.ap = pl.refresh.length;
          for (const a of friends) if (a !== u && dist(a, u) <= sp.radius)
            allyFx(a, { morale: M.roundToInt(sp.morale * kS), mod: sp.move > 0 ? { src, move: sp.move, days: 1 } : null });
          break;
        case 'scheme':
          pl.area = this.areaTiles(t, sp.radius);
          for (const e of foes) if (dist(e, t) <= sp.radius) {
            if (sp.power > 0) hit(e, sp.power * base(e), e === t);
            foeFx(e, { morale: sp.morale, p: M.clamp(sp.chance + (I - e.gen.intel) / 110, 0.08, 0.95), turns: sp.turns });
          }
          break;
        case 'heal':
          pl.area = this.areaTiles(t, sp.radius);
          for (const a of friends) if (dist(a, t) <= sp.radius) allyFx(a, { heal: healAmt(a), morale: M.roundToInt(sp.morale * kS), cure: sp.cure > 0 });
          break;
        case 'assassinate': {
          // 武将行刺看武力差，谋士鸩杀看智力差
          let p = sp.stat === 'intel'
            ? M.clamp(sp.chance + (I - t.gen.intel) / 200 + (W - t.gen.war) / 500, 0.05, 0.6)
            : M.clamp(sp.chance + (W - t.gen.war) / 250 + (I - t.gen.intel) / 300, 0.05, 0.6);
          if (t.commander) p *= 0.5;
          // 学来的暗杀（招式池，带 tier）成功率减半：第三版战场放大后电脑更易挑出弱将下手，实测倍率偏高
          if (sp.tier) p *= 0.5;
          pl.kill = { unit: t, p };
          if (sp.power > 0) hit(t, sp.power * base(t), true, true);   // 失手时造成的伤害
          if (sp.morale) foeFx(t, { morale: sp.morale });
          pl.area = [P(t.x, t.y)];
          break;
        }
        case 'poison':
          pl.area = this.areaTiles(t, sp.radius);
          for (const e of foes) if (dist(e, t) <= sp.radius) {
            if (sp.power > 0) hit(e, sp.power * base(e) * (e === t ? 1 : 0.8), e === t);
            foeFx(e, { morale: sp.morale, mod: { src, dot: sp.dot * (0.8 + I / 500), days: sp.turns } });
          }
          break;
        default:
          break;
      }
      // 范围伤害封顶：命中多支敌军时，次要目标的伤害按比例缩减，使总伤害 ≤ AREA_TOTAL × 基准（主目标的一次 1 倍伤害）；
      // 主目标的伤害不缩减。连斩以斩数计量（strikes × power 已有上限），不在此列。
      if (sp.kind !== 'rampage' && pl.dmg.length > 1) {
        const b = t.side !== u.side ? base(t) : Math.max(...pl.dmg.map(h => base(h.unit)));
        const eff = h => Math.min(h.amt, h.unit.troops);
        let P0 = 0, S0 = 0;
        for (const h of pl.dmg) if (h.primary) P0 += eff(h); else S0 += eff(h);
        const cap = Math.max((SG.Specials.AREA_TOTAL || 2.8) * b - P0, 0.4 * b);
        if (S0 > cap) { const k = cap / S0; for (const h of pl.dmg) if (!h.primary) h.amt *= k; pl.areaK = k; }
      }
      return pl;
    }

    // 电脑用：一份效果清单的期望价值（折算为兵力）
    specialValue(u, pl) {
      if (!pl) return 0;
      const dist = BattleModel.dist;
      const foes = this.foesOf(u);
      const nearestFoe = a => { let b = null, bd = 1e9; for (const e of foes) { const d = dist(e, a); if (d < bd) { bd = d; b = e; } } return b; };
      let v = 0;
      const left = new Map();
      const killP = pl.kill ? pl.kill.p : 0;
      for (const h of pl.dmg) {
        const e = h.unit;
        const rem = left.has(e) ? left.get(e) : e.troops;
        if (rem <= 0) continue;
        const d = Math.min(rem, h.amt) * (h.onFail ? 1 - killP : 1);
        v += d;
        left.set(e, rem - d);
        if (rem - d < 50) v += this.routBonus(e);
      }
      if (pl.kill) { const e = pl.kill.unit; v += pl.kill.p * (e.troops + this.routBonus(e)); }
      for (const f of pl.foe) {
        const e = f.unit;
        const rem = left.has(e) ? left.get(e) : e.troops;
        if (rem <= 0) continue;
        if (f.morale < 0) {
          v += -f.morale * rem / 300;
          if (e.morale + f.morale <= 0) v += rem + this.routBonus(e);
        }
        if (f.p > 0) v += f.p * Math.max(0, f.turns - this.confusedPhases(e)) * 0.8 * this.threat(e, u);
        if (f.mod && f.mod.dot > 0) v += f.mod.days * Math.max(20, rem * f.mod.dot) * 0.9;
      }
      for (const a of pl.ally) {
        const x = a.unit;
        v += a.heal * 0.9;
        const engaged = foes.some(e => dist(e, x) <= 5);
        if (a.morale > 0) v += Math.min(a.morale, 100 - x.morale) * x.troops / 300 * (x.morale < 40 ? 2 : 1) * (engaged ? 1 : 0.3);
        if (a.cure && x.confused > 0) v += this.confusedPhases(x) * 0.5 * this.atkExpect(x, nearestFoe(x) || x);
        const m = a.mod;
        if (m) {
          const near = foes.filter(e => dist(e, x) <= 4);
          if (near.length > 0) {
            const ne = nearestFoe(x);
            if (m.atk > 1) v += (m.atk - 1) * this.atkExpect(x, ne) * m.days * 0.8;
            if (m.def > 1) { let inc = 0; for (const e of near) inc += this.atkExpect(e, x) * 0.5; v += inc * (1 - 1 / m.def) * m.days * 0.8; }
            if (m.counter > 1) v += (m.counter - 1) * this.atkExpect(x, ne) * Balance.CounterRatio * Math.min(2, near.length) * m.days * 0.5;
            if (m.move > 0) v += 30;
          }
        }
      }
      for (const r of pl.refresh) {
        const adj = this.adjacentEnemies(r);
        if (adj.length > 0) v += Math.max(...adj.map(e => Math.min(e.troops, this.atkExpect(r, e))));
        else { const ne = nearestFoe(r); if (ne && dist(ne, r) <= r.mobility + 1) v += 0.5 * this.atkExpect(r, ne); }
      }
      for (const b of pl.burn) { const e = foes.find(q => q.x === b.x && q.y === b.y); if (e) v += b.days * Math.max(30, e.troops / 12) * 0.6; }
      if (pl.drain > 0) for (const h of pl.dmg) if (h.primary) v += h.amt * pl.drain * 0.7;
      return v;
    }

    // 敌军 e 每回合对 t 的威胁（普通攻击，或其火计期望的一半——电脑并非每回合都用计）
    threat(e, t) {
      let v = Math.min(t.troops, this.atkExpect(e, t));
      if (this.tacticUsable(e, Defs.tactics[0]).ok) v = Math.max(v, 0.5 * M.clamp(0.5 + (e.gen.intel - t.gen.intel) / 110 + this.tacHitAdj(e, t), 0.12, 0.92) * this.tac1Raw(e, Defs.tactics[0], t) * (1 + v4z('titleTac', e.gen)));
      return v;
    }
    // 电脑：不用必杀技时最好的一手（普通攻击扣除反击 / 火计期望）
    aiNormalValue(u) {
      let best = 0;
      for (const t of this.adjacentEnemies(u)) {
        const d = Math.min(t.troops, this.atkExpectCrit(u, t));   // 第四版：攻方普通攻击可会心（反击不会）
        const c = Math.min(u.troops, this.atkExpect(t, u) * Balance.CounterRatio * this.modK(t, 'counter'));
        best = Math.max(best, d - 0.5 * c + (t.troops - d < 50 ? this.routBonus(t) : 0));
      }
      const fire = Defs.tactics[0];
      if (this.tacticUsable(u, fire).ok) {
        for (const t of this.tacticTargets(u, fire)) {
          const p = M.clamp(0.5 + (u.gen.intel - t.gen.intel) / 110 + this.tacHitAdj(u, t), 0.12, 0.92);
          best = Math.max(best, p * Math.min(t.troops, this.tac1Raw(u, fire, t) * (1 + v4z('titleTac', u.gen))));
        }
      }
      return best;
    }

    // 电脑：划算时施展必杀技 → { target, value } 或 null。越到战斗后期、己方越危急，门槛越低
    // 第三版：在全部已会、尚未施展的招式中挑期望价值最高的一手（同值时专属必杀优先）
    aiSpecial(u) {
      if (!BattleModel.specialsEnabled) return null;
      let best = null, bv = 0, bsp = null;
      for (const sp of this.knownSpecials(u)) {
        if (!this.spUsable1(u, sp).ok) continue;
        for (const t of this.targetsOf(u, sp)) {
          const v = this.specialValue(u, this.spPlan(u, sp, t));
          if (v > bv) { bv = v; best = t; bsp = sp; }
        }
      }
      if (!best) return null;
      const normal = this.aiNormalValue(u);
      let k = this.day >= 20 ? 1.05 : this.day >= 10 ? 1.3 : 1.5;
      if (u.troops < this.maxTroopsOf(u) * 0.3 || u.morale < 30) k = Math.min(k, 1.0);
      return bv >= Math.max(normal * k, 260) ? { target: best, value: bv, special: bsp } : null;
    }

    // ---- 结算 ----
    newRes() {
      return {
        success: false, name: '', kind: '', sp: null, why: '', dmg: 0, hits: [], healed: [], heal: 0, confused: [], resisted: [], cursed: [],
        buffed: [], refreshed: [], burned: [], doused: [], moved: null, pushed: [], blocked: null, killed: null, gained: 0,
        routed: [], affected: [], area: [], center: null, target: null,
      };
    }
    useSpecial(u, target, id) {
      this._actor = u;
      if (u.hidden) u.hidden = false;   // 第六版：伏兵出手即现身
      const res = this.newRes();
      const sp = this.specialOf(u, id);
      if (!sp) { res.why = this.knownSpecials(u).length ? '未习得此招' : '无必杀技'; return res; }
      res.name = sp.name; res.kind = sp.kind; res.sp = sp;
      const us = this.spUsable1(u, sp);
      if (!us.ok) { res.why = us.why; return res; }
      const cands = this.targetsOf(u, sp);
      if (!target || cands.indexOf(target) < 0) target = cands[0];
      const pl = this.spPlan(u, sp, target);
      if (!Array.isArray(u.spUsed)) u.spUsed = [];
      u.spUsed.push(sp.id);
      if (!sp.pool) u.specialUsed = true;
      u.spPick = null;
      if (u.xp) u.xp.specials++;
      res.success = true; res.target = target; res.center = pl.center; res.area = pl.area;
      this.applyPlan(u, pl, res);
      if (res.dmg > 0) u.morale = Math.min(100, u.morale + 6);
      this.checkEnd();
      return res;
    }

    // 按效果清单结算（必杀与新计策共用；随机数调用顺序与第二版 useSpecial 相同）
    applyPlan(u, pl, res) {
      const sp = pl.sp;
      const touch = x => { if (res.affected.indexOf(x) < 0) res.affected.push(x); };
      const routed = x => { if (res.routed.indexOf(x) < 0) res.routed.push(x); };
      // 1. 突击位移
      if (pl.move) { u.x = pl.move.to.x; u.y = pl.move.to.y; res.moved = pl.move; }
      // 2. 暗杀
      let killed = false;
      if (pl.kill) {
        const k = pl.kill.unit;
        if (k.alive && SG.Random.value() < pl.kill.p) {
          const d = k.troops;
          k.troops = 0; k.alive = false; this.setup.routed.add(k.gen.id);
          res.killed = k; res.dmg += d; res.hits.push({ unit: k, dmg: d, primary: true, killed: true });
          routed(k); touch(k); killed = true;
          this.xpHit(u, k, d);
          if (gearBattle()) this.gearRouted(k, u);
          // 第四版 ITEMS §8.2 阵斩：暗杀得手于君主 50 %（只在概率 > 0 时取一个随机数）
          if (slayOn()) res.slain = !!SG.Items.rollSlay(k.gen, 'assassinate', u.gen.faction);
        } else res.success = false;                     // 失手（仍可能造成少量伤害）
      }
      // 3. 伤害（连斩：目标已溃散则转向下一个敌军）
      let primaryDmg = 0;
      for (const h of pl.dmg) {
        if (h.onFail && killed) continue;
        let e = h.unit, amt = h.amt;
        if (!e.alive) {
          if (!pl.seq) continue;
          e = pl.pool.find(q => q.alive);
          if (!e) continue;
          amt = sp.power * this.spBase(u, e, sp);
        }
        const d = Math.min(e.troops, Math.max(10, M.roundToInt(amt * SG.Random.rangeFloat(0.92, 1.08))));
        e.troops -= d;
        e.morale = Math.max(0, e.morale - M.roundToInt(d * 40 / Math.max(200, e.troops + d)));
        res.dmg += d;
        if (h.primary) primaryDmg += d;
        res.hits.push({ unit: e, dmg: d, primary: h.primary });
        touch(e);
        if (this.checkRout(e)) routed(e);
        this.xpHit(u, e, d);
      }
      // 4. 击退
      if (pl.push && pl.push.unit.alive) {
        const pu = pl.push.unit;
        pu.x = pl.push.to.x; pu.y = pl.push.to.y;
        res.pushed.push({ unit: pu, from: pl.push.from, to: pl.push.to });
      }
      if (pl.blocked) res.blocked = pl.blocked;
      // 5. 敌军：士气、混乱、中毒
      for (const f of pl.foe) {
        const e = f.unit;
        if (!e.alive) continue;
        touch(e);
        if (f.morale) e.morale = M.clamp(e.morale + f.morale, 0, 100);
        if (f.p > 0) {
          if (SG.Random.value() < f.p) { e.confused = Math.max(e.confused, this.confuseCount(e, f.turns)); e.acted = true; res.confused.push(e); }
          else res.resisted.push(e);
        }
        if (f.mod) { this.addMod(e, Object.assign({}, f.mod)); res.cursed.push(e); }
        if (this.checkRout(e)) { routed(e); this.xpHit(u, e, 0); }
      }
      // 6. 友军：回复、士气、解除混乱、加成
      for (const a of pl.ally) {
        const x = a.unit;
        if (!x.alive) continue;
        touch(x);
        if (a.heal > 0) { x.troops += a.heal; res.healed.push({ unit: x, amount: a.heal }); res.heal += a.heal; if (u.xp) u.xp.heal += a.heal; }
        if (a.morale) x.morale = M.clamp(x.morale + a.morale, 0, 100);
        if (a.cure && x.confused > 0) x.confused = 0;
        if (a.mod) { this.addMod(x, Object.assign({}, a.mod)); res.buffed.push(x); }
      }
      // 7. 疾行：再行动
      for (const r of pl.refresh) if (r.alive && r.acted) { r.acted = false; res.refreshed.push(r); touch(r); }
      this.ap += res.refreshed.length;
      // 8. 地形：起火 / 灭火
      for (const b of pl.burn) { this.burning[b.x][b.y] = Math.max(this.burning[b.x][b.y], b.days); res.burned.push(P(b.x, b.y)); }
      for (const d of pl.douse) { this.burning[d.x][d.y] = 0; res.doused.push(P(d.x, d.y)); }
      // 9. 收编
      if (pl.drain > 0 && primaryDmg > 0) {
        const g = Math.max(0, Math.min(Math.max(0, this.maxTroopsOf(u) - u.troops), M.roundToInt(primaryDmg * pl.drain)));
        u.troops += g; res.gained = g;
      }
      return res;
    }

    // ---------------------------------------------------------- 胜负 --
    checkEnd() {
      if (this.result !== 0) return;
      const c0 = this.commander(0); const c1 = this.commander(1);
      const castle = this.castle;
      if (this.alive(1).length === 0) { this.result = 1; this.resultReason = '守军全军覆没！'; }
      else if (this.alive(0).length === 0) { this.result = 2; this.resultReason = '攻方全军覆没！'; }
      else if (c1 != null && !c1.alive) { this.result = 1; this.resultReason = '守城主将败走，城池陷落！'; }
      else if (c0 != null && !c0.alive) { this.result = 2; this.resultReason = '攻方主将败走，全军撤退！'; }
      else if (this.alive(0).some(u => u.x === castle.x && u.y === castle.y)) { this.result = 1; this.resultReason = '攻入本城，城池陷落！'; }
      if (this.result !== 0) this.settleProgress();
    }

    // ---------------------------------------------------------- 电脑 --
    // 第五版（v5 战场电脑，实现见文件末尾的 aiPlan）：不再逐个单位「走向最近的敌人、能打就打」，而是每出一手之前
    // 把本方所有还能行动的部队的（部队, 落点, 行动, 目标）一起列出来、各算一个效用（折算成兵力），执行最高的一手，
    // 再重新评估，直到行动点用完或没有值得出的手。攻守双方、委任作战用的是同一套。
    //   aiNext() → plan | null     本方此刻最好的一手：{ unit, move: {x,y}|null, kind, target, tactic, special, formation, value }
    //                              kind = 'none'（只移动）| 'attack' | 'tactic' | 'duel' | 'special' | 'formation'（变阵，与玩家同样耗一次行动）
    //   aiExec(plan) → { plan, res } 照计划结算（移动 → 行动 → spend）；画面由控制器自己播，不经过这里
    //   aiRunPhase(onAct?) → 手数    无画面地打完本方这一轮（测试、速算用）；onAct(plan, res) 每一手后回调
    //   planFor(u) / planAction(u)  旧接口照旧可用：只为这一支部队挑它自己最好的一手（不会变阵）
    //   tac1Expect(u, t, target)    火计 / 落石命中时的期望伤害（与 useTactic1 同式）
    // 估值只用期望（atkPower / defFactor / tacticChance / spPlan + specialValue / tacticValue …），不取 SG.Random；
    // 只看得到玩家也看得到的东西（位置、兵力、士气、能力），规则与数值一概不动。参数在 BattleModel.AI。
    // 效用之外还有一层「用兵的偏好」（第二轮，仍然只是电脑的取舍）：普通攻击是主干、谋士偏计策、猛将偏攻击与单挑，
    // 同一天对同一目标重复用计不讨好，单挑留给要紧的时刻，败局已定的攻方不再绕圈而是拼到底。为此电脑记着自己出过的手：
    // m._aiS（当天用过的计、本方发起单挑的次数）与部队的 _aiMem（连着用计的次数、发起 / 被拒的单挑）；都不是规则状态。
    // BattleModel.aiLegacy = true：planFor / planAction / aiRunPhase 与控制器的行动次序完全回到第四版（对照测试用）。
    aiFormation(u) {
      let best = 0; let score = -1;
      for (let i = 0; i < Defs.formations.length; i++) {
        if (!this.formationAllowed(u, i)) continue;
        const f = Defs.formations[i];
        let s = u.side === 0 ? f.atk * 1.2 + f.def * 0.8 + f.move * 0.05 : f.atk * 0.7 + f.def * 1.3;
        // 第四版：攻方略看重阵型会心（+ FORM_CRIT × 0.5 × 攻，COMBAT-V4 §2.4；会心关闭时与第三版相同）
        if (u.side === 0 && f.crit && SG.Mods && SG.Mods.critEnabled && SG.Mods.critEnabled()) s += f.crit * 0.5 * f.atk;
        // 第七版：守方看得见来军的阵型（攻方先布阵），按来军兵力加权照顾相克
        if (u.side === 1 && BattleModel.formEnabled) {
          let w = 0, acc = 0;
          for (const o of this.units) if (o.side === 0 && o.alive && o.gen) { const tr = Math.max(1, o.troops); w += tr; acc += tr * BattleModel.formMatch(i, o.formation); }
          if (w > 0) s += BattleModel.FORM.deployK * acc / w;
        }
        if (s > score) { score = s; best = i; }
      }
      return best;
    }

    // 电脑为一个单位决定行动；返回描述行动的对象供画面播放
    // （第五版：BattleModel.aiLegacy 关着时转给 planForV5；下面是原样保留的第四版走法）
    planFor(u) {
      if (!BattleModel.aiLegacy) return this.planForV5(u);
      const plan = { unit: u, move: null, kind: null, target: null, tactic: null };
      const enemies = this.foesOf(u, true);
      if (enemies.length === 0) return plan;
      const castle = this.castle;
      const dist = BattleModel.dist;
      let goal;
      if (u.side === 0) {
        const near = Seq.orderBy(enemies, e => dist(e, u))[0];
        goal = dist(near, u) <= 4 ? P(near.x, near.y) : P(castle.x, castle.y);
      } else {
        const near = Seq.orderBy(enemies, e => dist(e, u))[0];
        const threatened = enemies.some(e => Math.abs(e.x - castle.x) + Math.abs(e.y - castle.y) <= 6);
        goal = threatened || dist(near, u) <= 3 ? P(near.x, near.y) : P(u.x, u.y);
        if (u.commander && !(dist(near, u) <= 2)) goal = P(castle.x, castle.y);
      }
      // 移动
      if (this.adjacentEnemies(u).length === 0) {
        const targets = this.moveTargets(u);
        const dmap = this.distances(goal, null, 999, -1);
        let best = P(u.x, u.y); let bs = this.score(u, best, dmap, goal);
        for (const t of targets) { const s = this.score(u, t, dmap, goal); if (s < bs) { bs = s; best = t; } }
        if (best.x !== u.x || best.y !== u.y) plan.move = P(best.x, best.y);
      }
      return plan;
    }
    score(u, p, dist, goal) {
      let s = dist[p.x][p.y];
      if (s >= 999) s = Math.abs(p.x - goal.x) + Math.abs(p.y - goal.y) + 20;
      s -= Defs.terrainDef(this.map[p.x][p.y]) * 0.6;
      if (p.x === goal.x && p.y === goal.y) { const o = this.unitAt(goal.x, goal.y); if (o != null && o !== u) s += 50; }
      return s;
    }

    // 移动后决定攻击方式（第五版：aiLegacy 关着时转给 planActionV5）
    planAction(u) {
      if (!BattleModel.aiLegacy) return this.planActionV5(u);
      const plan = { unit: u, move: null, kind: 'none', target: null, tactic: null };
      // 必杀技：划算时优先（不耗随机数；specialsEnabled = false 时完全跳过，行为与第一版一致）
      if (BattleModel.specialsEnabled) {
        const sp = this.aiSpecial(u);
        if (sp) {
          plan.kind = 'special'; plan.target = sp.target; plan.value = sp.value; plan.special = sp.special;
          u.spPick = sp.special ? sp.special.id : null;     // 旧控制器不传编号：useSpecial / SG.Specials.perform 缺省用它
          return plan;
        }
      }
      // 第三版：习得的新计策（按期望价值，不耗随机数；原四计的随机判定照旧在后面）
      const lt = this.aiTactic(u);
      if (lt) { plan.kind = 'tactic'; plan.tactic = lt.tactic; plan.target = lt.target; plan.value = lt.value; return plan; }
      const adj = this.adjacentEnemies(u);
      // 策略
      for (const t of Defs.tactics) {
        if (t.kind === TacticKind.Inspire || !this.tacticUsable(u, t).ok) continue;
        const cands = this.tacticTargets(u, t);
        const tg = cands.length ? Seq.orderByDesc(cands, o => (t.kind === TacticKind.Fire && this.map[o.x][o.y] === Terrain.Forest ? 3000 : 0) + o.troops)[0] : null;
        if (tg != null && u.gen.intel > tg.gen.intel + 5 && SG.Random.value() < (u.gen.intel > 80 ? 0.6 : 0.35) && (t.kind !== TacticKind.Confuse || adj.length === 0)) {
          plan.kind = 'tactic'; plan.tactic = t; plan.target = tg; return plan;
        }
      }
      if (adj.length === 0) {
        if (u.morale < 45 && u.gen.intel >= 40) { plan.kind = 'tactic'; plan.tactic = Defs.tactics[3]; plan.target = u; }
        return plan;
      }
      const weakest = Seq.orderBy(adj, o => o.troops)[0];
      const duelCands = adj.filter(o => u.gen.war >= o.gen.war + 12);
      const duelT = duelCands.length ? Seq.orderByDesc(duelCands, o => (o.commander ? 1 : 0))[0] : null;
      if (duelT != null && SG.Random.value() < 0.3) { plan.kind = 'duel'; plan.target = duelT; return plan; }
      plan.kind = 'attack'; plan.target = weakest;
      return plan;
    }

    // ---- 第五版入口（说明见本节开头；实现在文件末尾的 aiPlan） ----
    // 火计 / 落石命中时的期望伤害：与 useTactic1 同式，不含随机浮动、不封顶于目标兵力；tt 缺省取目标所在地形
    tac1Expect(u, t, target, tt) {
      if (t.kind !== TacticKind.Fire && t.kind !== TacticKind.Rockfall) return 0;
      const fire = t.kind === TacticKind.Fire;
      let d = this.tac1Raw(u, t, target);
      if (fire) d *= aiFireK(tt === undefined ? this.map[target.x][target.y] : tt);
      return d / this.modK(target, 'def') * this.tacK(u, target);
    }
    // 本方此刻最好的一手；没有值得出的手（或 aiLegacy 开着——旧走法是逐个单位的，用 aiRunPhase / planFor）时为 null
    aiNext() { if (BattleModel.aiLegacy) return null; const p = aiPlan(this, null, false, false); aiNote(this, p); return p; }
    // 照计划结算一手。移动后分出胜负（攻入本城）时不再行动、不扣行动点，与控制器相同
    aiExec(plan) {
      const u = plan.unit, out = { plan, res: null };
      if (!this.canAct(u)) return out;
      if (plan.move && (plan.move.x !== u.x || plan.move.y !== u.y)) {
        this.move(u, plan.move);
        if (this.result !== 0) return out;
        if (!u.alive || u.acted) return out;   // 第六版：中伏（停在半路、失去本次行动）
        if (u.x !== plan.move.x || u.y !== plan.move.y) { this.spend(u); return out; }
      }
      if (plan.kind === 'attack') out.res = this.attack(u, plan.target);
      else if (plan.kind === 'tactic') out.res = this.useTactic(u, plan.tactic, plan.target);
      else if (plan.kind === 'duel') out.res = this.duel(u, plan.target);
      else if (plan.kind === 'special') out.res = this.useSpecial(u, plan.target, plan.special ? plan.special.id : undefined);
      else if (plan.kind === 'formation') this.changeFormation(u, plan.formation);
      this.spend(u);
      return out;
    }
    // 无画面地打完本方这一轮，返回出了几手（不调用 endSide）。aiLegacy 时照第四版控制器的次序：
    // 非主将在前、离敌近者在前，逐个 planFor → 移动 → planAction；疾行令其再动的友军排到队尾
    aiRunPhase(onAct) {
      let n = 0;
      if (!BattleModel.aiLegacy) {
        for (let guard = 0; guard < 64 && this.result === 0 && this.ap > 0; guard++) {
          const plan = this.aiNext();
          if (!plan) break;
          const r = this.aiExec(plan);
          n++;
          if (onAct) onAct(plan, r.res);
        }
        return n;
      }
      const dist = BattleModel.dist;
      const enemyDist = u => { let d = 99; for (const e of this.units) if (e.alive && e.side !== u.side) d = Math.min(d, dist(e, u)); return d; };
      const order = this.alive(this.side).filter(u => this.canAct(u))
        .map((u, i) => ({ u, k1: u.commander ? 1 : 0, k2: enemyDist(u), i }))
        .sort((p, q) => (p.k1 - q.k1) || (p.k2 - q.k2) || (p.i - q.i)).map(o => o.u);
      for (let k = 0; k < order.length; k++) {
        const u = order[k];
        if (this.result !== 0 || this.ap <= 0) break;
        if (!this.canAct(u)) continue;
        const plan = this.planFor(u);
        if (plan.move) { this.move(u, plan.move); if (this.result !== 0) break; }
        if (!this.canAct(u)) { n++; continue; }   // 第六版：中伏
        const act = this.planAction(u);
        let res = null;
        if (act.kind === 'attack') res = this.attack(u, act.target);
        else if (act.kind === 'tactic') res = this.useTactic(u, act.tactic, act.target);
        else if (act.kind === 'duel') res = this.duel(u, act.target);
        else if (act.kind === 'special' && BattleModel.specialsEnabled) {
          res = this.useSpecial(u, act.target, act.special ? act.special.id : undefined);
          if (res && res.refreshed) for (const x of res.refreshed) order.push(x);
        }
        this.spend(u);
        n++;
        if (onAct) onAct({ unit: u, move: plan.move, kind: act.kind, target: act.target, tactic: act.tactic, special: act.special || null, formation: null, value: act.value }, res);
      }
      return n;
    }
    // 旧接口：只为 u 挑它自己最好的一手（移动 + 行动）。行动记在 u._ai，随后的 planAction(u) 取用
    planForV5(u) {
      const plan = { unit: u, move: null, kind: null, target: null, tactic: null };
      u._ai = null;
      if (!this.canAct(u)) return plan;
      const b = aiPlan(this, u, false, true);
      if (!b) return plan;
      u._ai = b;
      plan.move = b.move; plan.value = b.value;
      return plan;
    }
    // 旧调用方的次序是 planFor → move → planAction：部队已在计划的落点且目标仍然有效就照办，否则原地重新评估（不再移动）
    planActionV5(u) {
      const plan = { unit: u, move: null, kind: 'none', target: null, tactic: null };
      let b = u._ai;
      u._ai = null;
      if (!b || !aiStill(this, u, b)) b = this.canAct(u) ? aiPlan(this, u, true, true) : null;
      aiNote(this, b);
      if (!b || b.kind === 'none') return plan;
      plan.kind = b.kind; plan.target = b.target; plan.tactic = b.tactic; plan.value = b.value;
      if (b.kind === 'special') { plan.special = b.special; u.spPick = b.special ? b.special.id : null; }   // 旧控制器不传编号（同第四版）
      return plan;
    }
  }
  BattleModel.Dirs = Object.freeze([P(1, 0), P(-1, 0), P(0, 1), P(0, -1)]);
  BattleModel.specialsEnabled = true;   // false：不使用必杀技（tests/sim.js 平衡对比）
  BattleModel.DUEL_ACCEPT = { margin: 8, plain: 0.25, cmd: 0.55 };   // 电脑的应战规则（duelRule）：武力差在 margin 以内必应战，否则普通武将 / 主将按此概率（主将 0.55 ≈ 第一版的 25% + 40%）
  // 第四版：false 时不会心（照样取会心的随机数，随机数流与开启时相同；SG.Crit.enabled 是全局开关）
  BattleModel.critEnabled = true;
  // 第六版：战场事件（js/battle-events.js：守方方略、山贼、奇遇）；false 时不调用（与第五版相同，不取随机数）
  BattleModel.events = true;
  // 第六版：地利（posMods）。夹击 = 目标另一侧正对面有我军；合击 = 目标身边另有我军；居高临下 = 由山丘攻击低处；
  // 半渡而击 = 目标在河中、自己不在；伏击 = 藏着的部队出手（反击 × ambushCounter，目标士气另 − ambushMorale）
  BattleModel.posEnabled = true;
  // 据险 = 守方扼守要隘 / 渡口 / 山丘、屯于侧翼的部队站在自己的阵地上（没挪过窝）：受到的伤害 × dug、反击 × dugCounter，也不会被夹击 / 合击（营寨、鹿角）
  BattleModel.POS = { flank: 1.15, side: 1.05, high: 1.1, ford: 1.15, ambush: 1.35, ambushCounter: 0.5, ambushMorale: 8, dug: 0.8, dugCounter: 1.3 };
  BattleModel.CASCADE = 4;   // 兵败如山倒：溃散时两格内友军士气 −4
  const DUG = { pass: 1, ford: 1, hill: 1, flank: 1 };
  BattleModel.dug = u => !!(u && u.post && DUG[u.role] && u.x === u.post.x && u.y === u.post.y);
  // 第七版：阵型相克。八阵排成一环：锋矢 → 方圆 → 鹤翼 → 鱼鳞 → 偃月 → 雁行 → 衡轭 → 长蛇 → 锋矢，每个阵型克环上其后两个、被其前两个所克
  // （锋矢破方圆、鹤翼；方圆挡鹤翼、鱼鳞；衡轭、长蛇缠住锋矢……守方开局多用方圆，攻方的锋矢克它、鹤翼鱼鳞被它克，两边大致相当）。攻方克目标：这一击 × beat、目标反击 × beaten；
  // 被目标克：× beaten、反击 × beat。展开的阵型（鱼鳞、鹤翼、雁行）站在林地 / 山丘 / 山地里出手 × rough。
  // 布阵：守方看得见来军的阵型，电脑守方布阵时按兵力加权照顾相克（deployK）。formEnabled = false：一律为 1、布阵同第六版
  BattleModel.formEnabled = true;
  BattleModel.FORM = { beat: 1.10, beaten: 0.92, rough: 0.9, deployK: 0.3 };
  BattleModel.FORM_RING = Object.freeze(['锋矢', '方圆', '鹤翼', '鱼鳞', '偃月', '雁行', '衡轭', '长蛇']);
  BattleModel.FORM_OPEN = Object.freeze(['鱼鳞', '鹤翼', '雁行']);
  let formPosCache = null;
  const formPos = f => {
    if (!formPosCache) formPosCache = Defs.formations.map(d => BattleModel.FORM_RING.indexOf(d.name));
    const p = formPosCache[f | 0];
    return p === undefined ? -1 : p;
  };
  // 1 = 阵型 fa 克 fb，−1 = 被 fb 克，0 = 无相克
  BattleModel.formMatch = (fa, fb) => {
    const pa = formPos(fa), pb = formPos(fb), n = BattleModel.FORM_RING.length;
    if (pa < 0 || pb < 0 || pa === pb) return 0;
    const d = (pb - pa + n) % n;
    return d === 1 || d === 2 ? 1 : d === n - 1 || d === n - 2 ? -1 : 0;
  };
  // 阵型 fa 攻击阵型 fb 的相克倍数（不含地形）
  BattleModel.formMul = (fa, fb) => { if (!BattleModel.formEnabled) return 1; const r = BattleModel.formMatch(fa, fb); return r > 0 ? BattleModel.FORM.beat : r < 0 ? BattleModel.FORM.beaten : 1; };
  BattleModel.formOpen = f => { const d = Defs.formations[f | 0]; return !!d && BattleModel.FORM_OPEN.indexOf(d.name) >= 0; };
  BattleModel.roughTile = tt => tt === Terrain.Forest || tt === Terrain.Hill || tt === Terrain.Mountain;
  // 第七版特技：山战的武将摆开阵形不受林地、山地所限
  BattleModel.hillWise = u => !!(u && u.gen && v4z('trait', u.gen, 'hill') > 0);
  // 界面：阵型 f 克哪些、被哪些克（编号）
  BattleModel.formBeats = f => Defs.formations.map((d, i) => i).filter(i => BattleModel.formMatch(f, i) > 0);
  BattleModel.formBeatenBy = f => Defs.formations.map((d, i) => i).filter(i => BattleModel.formMatch(f, i) < 0);
  // 人物菜单的会心率（独自一军、本人为主将；与战斗同一个 SG.Mods.critChance）
  BattleModel.critChanceOf = function (gen, formationIdx) {
    const Mo = SG.Mods;
    if (!Mo || !Mo.critChance) return 0;
    return Mo.critChance({ gen, side: 0, formation: formationIdx === undefined ? (gen.formation | 0) : formationIdx, morale: 70, confused: 0, commander: true });
  };
  // 阵斩（ITEMS §8.2）只在装备系统开着、已载入游戏状态时判定（否则不取随机数）
  // 第四版 ITEMS §3.2：装备能力的战斗钩子（SG.Gear.battle，js/items.js）；没有装备模块或关掉时为 null（与第三版完全相同，不取随机数）
  function gearBattle() { return SG.Items && SG.Items.enabled && SG.Gear && SG.Gear.battle && SG.G && SG.G.items ? SG.Gear.battle : null; }
  function slayOn() { const I = SG.Items; return !!(I && I.enabled !== false && typeof I.rollSlay === 'function' && SG.G && SG.G.items); }
  // 条件项合并（SG.Mods.atkMul / defMul 的 cond）；受伤 × (1 + x) 折成防御条件项 1 / (1 + x) − 1
  function condWith(base, extra) { if (!extra || !extra.length) return base; return base && base.length ? base.concat(extra) : extra; }
  function takenTerm(x) { return x ? 1 / Math.max(0.05, 1 + x) - 1 : 0; }
  function startMorale(u, base) { const Mo = SG.Mods; return Mo && Mo.startMorale ? Mo.startMorale(u, base) : base; }
  // 第四版的提供者（官爵的 titleTac / titleTacHit / tacRes；没有 js/econ.js 或没有提供者时为 0）
  function v4z(name, a, b) { const Mo = SG.Mods; return Mo && typeof Mo.z === 'function' ? Mo.z(name, a, b) : 0; }
  // 电脑施展习得新计策的门槛（aiTactic）：期望价值 ≥ max(普通一手 × k, floor)；adj = 已与敌相邻
  BattleModel.aiTactic = { kAdj: 0.9, kFree: 0.8, floorAdj: 80, floorFree: 25, nowDays: 0.5 };

  // ====================================================== 第五版战场电脑（实现） --
  // 一手的效用 = 行动的收益 + 落点的位置分（都折算成兵力）：
  //   行动    杀敌期望 − 反击期望，击溃（兵力或士气打光）另加一笔，敌主将溃散 = 取胜；单挑按胜率 × 应战概率算期望，胜算不够不打；
  //           火计 / 落石 / 混乱 / 激励、必杀（spPlan + specialValue，每战一次，前期留着）、习得的计策（tacticValue）、变阵同样折算
  //   敌方回应 敌军下一轮走得到、打得到的范围里，我军各部会挨的打（近战、火计、敌将来单挑），取敌方行动点数那么多路；
  //           一轮里可能被打溃的部队、主将另加重；把守城门 / 本城的守军多半不离位，要挪窝才打得到的打折
  //   攻方    向「能出手的位置」逼近（按移动力的洪泛，友军占着的格子更贵——后队从旁边绕上去）；到位的战力不足时不进敌军的打击范围
  //           （commit：到位比例 / 日子 / 急迫度），压上之后风险打折；临近期限或断粮时更急（urg）；个别被打残的部队（mauled）退到够不着的地方；全军败局已定时见下面的「败局」；
  //           主将不是全军最强就压后，自己被打残后（cmdFit）再急也不往前凑；攻入本城、挑落敌主将的路一通就走
  //   守方    主将坐镇本城，其余把城门 / 城内的要道堵到敌军走不到主将身边（structure：敌军到主将身边各空位的路程，敌将单挑能赢时更重）；
  //           把门的被打残而身后有生力军时轮换；实力明显占优或自己先断粮时（aggr）出城打，否则不远离本城（home）
  //   带冲锋的必杀按冲到的落点算位置分，不按出手的位置
  // 第二轮（用兵的偏好，只改电脑的取舍、不动规则）：按规则火计的期望伤害约为普通攻击的三倍、没有反击也没有代价，纯按期望值电脑就只会隔着放计。
  //   偏好   普通攻击是主干：武将 / 文武兼备 / 谋士（按智 − 武）给攻击、计策各乘一个系数；不是本行的武将用计另有门槛（tacCost，按未折算的期望值比），
  //          同一天对同一目标重复、本方当天已用过、自己连着用，都越来越不划算；紧要关头（攻方期限过半或败局已定，守方城门 / 城内进了敌军）放开
  //   单挑   是一场战斗里的高光：武力够、目标要紧才发起；本方发起过、自己发起过、被拒绝过，兴致依次大减
  //   败局   攻方实力比跌破 beaten0 且兵力折损过半（lost）：规则里没有撤退，不再躲到期限，主将带残部上前把仗打完；守方占压倒优势（crip）时出城收拾残敌
  //          压后的攻方主将到了后期（urg）几乎不再顾虑被集火（cmdUrg 0.9、progCmd 0.6）——带着全军最完整的一队在后面看着部下拼光，拖到期限照样是输
  //   记性   m._aiS（当天对谁用过什么计、本方发起单挑的次数）与部队的 _aiMem（连着用计的次数、发起 / 被拒的单挑）——aiNote 记下、aiSettle 在下一次估值时确认已执行
  // 每一手重新算一遍：静态地图缓存在 m._aiS，洪泛用桶队列，一手约 0.5 ms（Node）
  BattleModel.aiLegacy = false;   // true：电脑回到第四版的走法（planFor / planAction 的旧逻辑、控制器的旧次序）
  // 参数。效用一律折算成兵力：「多杀敌一人」值 gain，「自己少损一人」值 loss，其余各项按下面的系数折进来
  BattleModel.AI = {
    minGain: 1,                         // 最好的一手不足此数就收手（行动点不能留到明天，正收益的手都出）
    // 局势：攻方的急迫度 urg（第 urgFrom 日起，到 urgTo 日为 1；断粮在即同样）、守方的出击意愿 aggr（实力占优或自己先断粮）
    urgFrom: 5, urgTo: 15, starveDays: 5, sallyAdv: 1.35, sallyBand: 0.5, beaten0: 0.7, beaten1: 0.45,   // beaten0 / beaten1 见下面的 lost
    gainAtk: 1.4, gainUrg: 0.9, lossAtk: 1.0, lossUrg: 0.35,       // 攻方必须在期限内打下来，杀敌看得比自损重
    gainDef: 1.0, gainAggr: 0.4, lossDef: 1.2, lossAggr: 0.25, lossBreach: 0.8,    // 守方拖到期限就赢，先顾自己
    // 敌方回应（下一次敌方行动里我军会挨的打）的权重：集结 / 固守时全额，全军压上 / 出击时打折
    riskHold: 1.25, riskGo: 0.25, riskUrg: 0.85, riskHoldDef: 1.0, riskGoDef: 0.7, iso: 1, postStay: 0.5,   // iso：孤军深入（能打到我的敌军多于能接应的友军）时加重
    ready0: 0.5, ready1: 0.8, readySlack: 2, commitDay0: 5, commitDay1: 11,   // 攻方：已到位的战力比例 / 日子 → 压上的程度
    focus0: 0.45, focus1: 1.05, focusCmd: 1.4, focRest: 0.3, focGo: 0.75, focUrg: 0.8, cmdUrg: 0.9, mauled: 0.35,   // 被集火打溃的风险：一轮里可能挨的伤害占兵力（或士气）的比例；压上后只有残部（兵力不足出阵时的 mauled）还全额计
    cmdW: 1.6, cmdWFoe: 1.3, cmdLoss: 6000, cmdLossK: 0.5,        // 主将：兵力更值钱；我方主将溃散 = 输掉全军
    rvStrike: 1.0, rvGate: 500, routProg: 0.35,                   // 击溃一支敌军的额外价值：少了它的打击、打开它堵着的门；未击溃时按进度给一部分
    moraleAtk: 2, moraleRout: 0.10,                               // 士气的价值：攻击力系数 + 离士气崩溃的远近
    duelMin: 0.58, duelVsCmd: 0.5, duelCmd: 0.85, duelUrg: 0.1, duelFear: 0.6, duelSide: 0.5, declRout: 0.7,   // 单挑：最低胜算、敌将来挑的估计
    burnK: 1.2, burn2: 1.6, confK: 0.9, confBase: 0.35, confSpare: 0.5, inspIdle: 0.4,
    progress: 30, progUrg: 2, progGo: 1, progCmd: 0.6, progCap: 60, progMax: 60,   // 向敌军身边空位逼近：每点移动力值多少
    biasDiv: 150, biasMax: 3, biasCmd: 1.5,                       // 优先逼近打得动的目标、敌主将
    expose: 0.05, exposeFear: 0.5, accLimit: 30, castleNear: 8, castleFar: 24, castleIdle: 0.03, castleOpen: 2.5, cmdHome: 0.5, reseal: 0.15, home: 3,   // 守方：主将身边的空位（× 主将溃散的代价；敌将单挑能赢主将时更重）、本城无人（敌军离本城的路程）
    terrain: 30, moveCost: 2, win: 6000,
    spFloor: 260, spK: 0.9, spHold: [1.45, 1.25, 1.05], tacFloor: 60, tacK: 0.9,   // 必杀（每战一次，前期留着）与习得的计策
    formH: 2.5, formMin: 120,                                     // 变阵：今后几轮近战收支的改善至少值这么多才花一次行动
    // 用兵的偏好（第二轮）：期望值之外的「性格」。普通攻击是主干，计策是谋士的本行：lean =（智 − 武）/ leanDiv ∈ [−1, 1]，
    // 武将（−1）/ 文武兼备（0）/ 谋士（+1）各自给普通攻击、计策的效用乘一个系数；必杀是招牌，略加
    leanDiv: 25, docAtkW: 2.1, docAtk: 1.65, docAtkS: 1.3, docTacW: 0.2, docTac: 0.4, docTacS: 0.9, docSp: 1,
    tacRep: 0.4, tacRepMin: 600, tacDay: 0.55, tacSelf: 0.5, tacCost: 3000, tacCostS: 0.4, tacCostDef: 0.3, tacCostDay: 0.25, tacCostSelf: 0.8, tacCostSelfDef: 0, tacCostWall: 0.6, inspFloor: 150, docPress: 1, docPressDef: 0.4,          // 同一天对同一目标再用同一计策：每用过一次 ×tacRep，且期望值要高出 tacRepMin / tacRep 才再用（补刀）；本方当天每用过一次计策，其后的计策 ×tacDay；同一人连着用计，每次 ×tacSelf；武将用计另有门槛 tacCost（未折算的期望值不到就不用，文武兼备者一半，谋士 tacCostS；守方 ×tacCostDef——攻方有路可走，应当上去打；当天每用过一次 +tacCostDay，自己连着用一次 +tacCostSelf；目标据守城门 / 本城时近战事倍功半，门槛 ×tacCostWall）；激励折算后不足 inspFloor 不用——不拿计策填空
    // 单挑是一场战斗里的高光，不是每回合的例行公事：武力够（duelWar0 → duelWar1）、目标要紧（敌主将 1、把门的 duelGate、其余 duelPlain）；
    // 本方每发起过一次 ×duelSideK，自己每发起过一次 ×duelAskK，被拒过一次 ×duelNoK（再找同一人 ×duelNoSame）
    duelWar0: 70, duelWar1: 90, duelWarMin: 0.05, duelGate: 0.8, duelPlain: 0.6, duelSideK: 0.5, duelAskK: 0.6, duelNoK: 0.12, duelNoSame: 0.2,
    // 攻方败局已定（lost = 实力比跌破 beaten0 → beaten1，且兵力折损到 spent0 → spent1）：规则里没有撤退，拖到期限也是输——
    // 主将溃散的代价按 lostCmd 打掉，全军上前决战，把仗打完
    spent0: 0.6, spent1: 0.35, lostCmd: 0.9,
    // 守方在场上占压倒优势（实力比 finishAdv 起，再高 finishBand 时全额）：出城收拾残敌，主将身边空位的顾虑按 finishK 打折
    finishAdv: 2.0, finishBand: 1.0, finishK: 0.7,
    // 第六版：贼寇 / 奇遇的部队离我军 banditNear（奇遇 encNear）格以内才当作敌军；逼近它们的偏好（正 = 不如逼近攻守双方的敌军）；
    // 打它们的兵力 / 溃散只算 banditW 成（真正的对手是攻守双方，另加战利品的价值 lootValue）
    banditNear: 4, encNear: 7, banditBias: 2.5, encBias: -1, banditW: 0.5,
  };
  const DA = BattleModel.DUEL_ACCEPT;
  const T_FIRE = Defs.tactics.find(t => t.kind === TacticKind.Fire), T_ROCK = Defs.tactics.find(t => t.kind === TacticKind.Rockfall);
  const T_CONF = Defs.tactics.find(t => t.kind === TacticKind.Confuse), T_INSP = Defs.tactics.find(t => t.kind === TacticKind.Inspire);
  // 火计的地形修正（与 useTactic1 相同：林地 ×1.8、本城 / 城门 ×0.6）
  function aiFireK(tt) { return tt === Terrain.Forest ? 1.8 : tt === Terrain.Castle || tt === Terrain.Gate ? 0.6 : 1; }
  // 单挑胜率（a 胜）：对 duel() 逐回合规则的精确概率拟合，1 / (1 + (武b / 武a)^4.8)，平均误差不到 1 个百分点
  function aiDuelP(wa, wb) { return 1 / (1 + Math.pow(Math.max(1, wb) / Math.max(1, wa), 4.8)); }
  // 含会心期望的普通攻击倍数（与 atkExpectCrit 相同）
  function aiCritMul(u) { const Mo = SG.Mods; return Mo && Mo.critChance && Mo.critEnabled && Mo.critEnabled() ? 1 + Mo.critChance(u) * (Mo.critK(u) - 1) : 1; }

  // 地图的静态缓存（挂在模型上、不可枚举）：格子编号 i = x × H + y，移动力、地形防御、邻格表、二格内的格子、到本城的距离
  function aiStatic(m) {
    const W = m.W, H = m.H, map = m.map, ci = m.castle.x * H + m.castle.y;
    let S = m._aiS;
    if (S && S.map === map && S.W === W && S.H === H && S.castle === ci) {
      const ter = S.ter;
      let same = true;
      for (let x = 0, i = 0; x < W && same; x++) { const col = map[x]; for (let y = 0; y < H; y++, i++) if (col[y] !== ter[i]) { same = false; break; } }
      if (same) return S;
    }
    const N = W * H;
    S = {
      map, W, H, N, castle: ci, ter: new Int16Array(N), cost: new Uint8Array(N), tdef: new Float64Array(N), nb: new Int16Array(N * 4),
      r2: new Array(N), choke: new Uint8Array(N), inner: new Uint8Array(N), occ: new Uint8Array(N), burn: new Uint8Array(N), pv: new Float64Array(N),
      bk: [0, 1, 2, 3, 4, 5, 6, 7].map(() => new Int16Array(N * 4)), bn: new Int32Array(8), costP: new Uint8Array(N),
      src: new Int16Array(N), pool: [], used: 0, tmp: new Int16Array(N), toCastle: new Int16Array(N), memoDay: -1, memoSide: -1, memoCommit: 0,
    };
    for (let x = 0, i = 0; x < W; x++) for (let y = 0; y < H; y++, i++) {
      const t = map[x][y], c = Defs.terrainCost(t);
      S.ter[i] = t; S.cost[i] = c >= 99 ? 99 : c; S.tdef[i] = Defs.terrainDef(t);
    }
    const dirs = BattleModel.Dirs;
    for (let x = 0, i = 0; x < W; x++) for (let y = 0; y < H; y++, i++) {
      let open = 0;
      for (let k = 0; k < 4; k++) {
        const nx = x + dirs[k].x, ny = y + dirs[k].y, ok = nx >= 0 && ny >= 0 && nx < W && ny < H && S.cost[nx * H + ny] < 99;
        S.nb[i * 4 + k] = ok ? nx * H + ny : -1;
        if (ok) open++;
      }
      const near = [];
      for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
        const d = Math.abs(dx) + Math.abs(dy), nx = x + dx, ny = y + dy;
        if (d >= 1 && d <= 2 && nx >= 0 && ny >= 0 && nx < W && ny < H && S.cost[nx * H + ny] < 99) near.push(nx * H + ny);
      }
      S.r2[i] = Int16Array.from(near);
      // 咽喉：城门、本城——站上去能挡住身后
      S.choke[i] = map[x][y] === Terrain.Gate || map[x][y] === Terrain.Castle ? 1 : 0;
    }
    // 城内（不经城门就能走到本城的格子）：守军站在这里同样可能挡住去主将身边的路
    for (let i = 0; i < N; i++) S.occ[i] = S.ter[i] === Terrain.Gate ? 1 : 0;
    S.src[0] = ci;
    aiFlood(S, S.tmp, S.src, 1, 999, S.occ, 1);
    let inn = 0;
    for (let i = 0; i < N; i++) if (i !== ci && S.tmp[i] <= 12) { S.inner[i] = 1; inn++; }
    if (inn > 24) S.inner.fill(0);   // 没有城墙的地图：不算
    S.occ.fill(0);
    aiFloodRev(S, S.toCastle, S.src, 1, 999, S.occ, 255);
    Object.defineProperty(m, '_aiS', { value: S, writable: true, enumerable: false, configurable: true });
    return S;
  }
  function aiBuf(S) { if (S.used >= S.pool.length) S.pool.push(new Int16Array(S.N)); return S.pool[S.used++]; }
  // 正向洪泛（多源）：d[j] = 从源格走到 j 的移动力，进入一格付该格的花费（与 distances 相同）；occ[j] === bv 的格子进不去；超过 limit 为 999。
  // 花费都是不超过 7 的整数，用八个循环桶按距离递增处理
  function aiFlood(S, d, src, ns, limit, occ, bv) {
    const nb = S.nb, cost = S.cost, B = S.bk, bn = S.bn;
    d.fill(999);
    bn.fill(0);
    for (let k = 0; k < ns; k++) { d[src[k]] = 0; B[0][bn[0]++] = src[k]; }
    let left = ns;
    for (let cur = 0; left > 0; cur++) {
      const b = cur & 7, q = B[b], n = bn[b];
      bn[b] = 0;
      for (let k = 0; k < n; k++) {
        const c = q[k];
        left--;
        if (d[c] !== cur) continue;
        const c4 = c << 2;
        for (let e = 0; e < 4; e++) {
          const j = nb[c4 + e];
          if (j < 0) continue;
          const nd = cur + cost[j];
          if (nd > limit || nd >= d[j] || occ[j] === bv) continue;
          d[j] = nd;
          const bb = nd & 7;
          B[bb][bn[bb]++] = j; left++;
        }
      }
    }
    return d;
  }
  // 反向洪泛：d[p] = 从 p 走到最近的源格的移动力（源格为 0；p 上是 bv 的部队时不可经过）。cost：各格的花费（默认地形花费）
  function aiFloodRev(S, d, src, ns, limit, occ, bv, cost) {
    const nb = S.nb, B = S.bk, bn = S.bn;
    if (!cost) cost = S.cost;
    d.fill(999);
    bn.fill(0);
    for (let k = 0; k < ns; k++) { d[src[k]] = 0; B[0][bn[0]++] = src[k]; }
    let left = ns;
    for (let cur = 0; left > 0; cur++) {
      const b = cur & 7, q = B[b], n = bn[b];
      bn[b] = 0;
      for (let k = 0; k < n; k++) {
        const c = q[k];
        left--;
        if (d[c] !== cur) continue;
        const nd = cur + cost[c], c4 = c << 2;
        if (nd > limit) continue;
        for (let e = 0; e < 4; e++) {
          const p = nb[c4 + e];
          if (p < 0 || nd >= d[p] || occ[p] === bv) continue;
          d[p] = nd;
          const bb = nd & 7;
          B[bb][bn[bb]++] = p; left++;
        }
      }
    }
    return d;
  }
  function aiUnit(m, S, u, i) {
    const g = u.gen, df = m.defFactor(u), A = BattleModel.AI;
    const lean = M.clamp((g.intel - g.war) / A.leanDiv, -1, 1), lw = lean < 0 ? -lean : 0, ls = lean > 0 ? lean : 0;
    return {
      dA: A.docAtk + (A.docAtkW - A.docAtk) * lw + (A.docAtkS - A.docAtk) * ls, dT: A.docTac + (A.docTacW - A.docTac) * lw + (A.docTacS - A.docTac) * ls, dq: 0, ts: 0, rF: 1, rC: 1, rR: 1, tp: A.tacCost * (lw > 0 ? 0.5 + 0.5 * lw : 0.5 - (0.5 - A.tacCostS) * ls) * (u.side === 1 ? A.tacCostDef : 1),
      u, i, x: u.x, y: u.y, k: 0, mob: u.mobility, apK: m.atkPower(u) * Balance.DamageK, df, dfB: df / S.tdef[i], ck: m.modK(u, 'counter'), cm: 1, ar: SG.Arms ? SG.Arms.of(g) : null,
      troops: u.troops, morale: u.morale, war: g.war, intel: g.intel, cmd: !!u.commander, hu: m.isHumanUnit(u), w: 1, rv: 0, bold: false,
      fire: !!T_FIRE && g.intel >= T_FIRE.reqInt, acts: true, post: false, F: null, G: null, sd: null, sf: null, D0: 0, F0: 0, pr0: 999, mauled: false,
    };
  }
  // 旧接口用：planFor 记下的计划此刻是否仍然有效
  function aiStill(m, u, b) {
    if (b.unit !== u || !u.alive) return false;
    if (b.move ? (b.move.x !== u.x || b.move.y !== u.y) : (b.at.x !== u.x || b.at.y !== u.y)) return false;
    const t = b.target;
    if (b.kind === 'none') return true;
    if (b.kind === 'attack' || b.kind === 'duel') return !!t && t.alive && BattleModel.dist(u, t) === 1;
    if (b.kind === 'tactic') return m.tacticUsable(u, b.tactic).ok && m.tacticTargets(u, b.tactic).indexOf(t) >= 0;
    if (b.kind === 'special') return !!b.special && m.spUsable1(u, b.special).ok && m.targetsOf(u, b.special).indexOf(t) >= 0;
    return false;
  }

  // 电脑自己的记性（不是规则的一部分，存在 m._aiS / 部队的 _aiMem 上）：当天对谁用过什么计策、各人连着用了几次计、谁发起过单挑、被谁拒绝过。
  // aiNote 记下刚定的一手；下一次估值时 aiSettle 看它是否已执行（行动点少了，或已换了一轮）——同一局面被再问一遍不算
  function aiNote(m, p) {
    const S = m._aiS;
    if (S) S.last = p && p.kind !== 'none' && p.kind !== 'formation' ? { unit: p.unit, kind: p.kind, target: p.target, name: p.tactic ? p.tactic.name : '', day: m.day, side: m.side, ap: m.ap } : null;
  }
  // 连着用计的次数：每歇一天（没用计）减一，打一仗（攻击 / 必杀 / 单挑）清零
  function aiStreak(d, day) { return d && d.ts > 0 ? Math.max(0, d.ts - Math.max(0, day - d.tsDay - 1)) : 0; }
  function aiSettle(m, S) {
    if (!S.rep) { S.rep = []; S.duelN = [0, 0]; S.last = null; S.repDay = -1; S.repSide = -1; }
    if (S.repDay !== m.day || S.repSide !== m.side) { S.rep.length = 0; S.repDay = m.day; S.repSide = m.side; }
    const L = S.last;
    if (!L) return;
    const same = L.day === m.day && L.side === m.side;
    if (same && m.ap >= L.ap && !L.unit.acted) return;
    S.last = null;
    const d = L.unit._aiMem || (L.unit._aiMem = { ask: 0, no: 0, noT: null, ts: 0, tsDay: 0 });
    if (L.kind === 'tactic') { d.ts = aiStreak(d, L.day) + 1; d.tsDay = L.day; if (same) S.rep.push(L.name, L.target); return; }
    d.ts = 0;   // 连着用计的次数：打一仗（攻击 / 必杀 / 单挑）就清零
    if (L.kind !== 'duel') return;
    S.duelN[L.side]++;
    d.ask++;
    if (L.unit.alive && L.target && L.target.alive) { d.no++; d.noT = L.target; }   // 双方都还在：对方没有应战
  }

  // 本方最好的一手。only：只考虑这一支部队（旧接口）；noMove：不移动；noForm：不考虑变阵
  function aiPlan(m, only, noMove, noForm) {
    if (m.result !== 0 || m.ap <= 0) return null;
    if (m.side > 1) return m.ev && SG.BattleEvents ? SG.BattleEvents.banditPlan(m, only, noMove) : null;   // 第六版：贼寇的行动
    const A = BattleModel.AI, S = aiStatic(m);
    aiSettle(m, S);
    S.used = 0;
    const H = S.H, N = S.N, nb = S.nb, tdef = S.tdef, ter = S.ter, cost = S.cost, occ = S.occ, burn = S.burn, pv = S.pv, src = S.src;
    const side = m.side, es = 1 - side, CR = Balance.CounterRatio, clamp01 = M.clamp01;
    occ.fill(0);
    for (let x = 0, i = 0; x < S.W; x++) { const col = m.burning[x]; for (let y = 0; y < H; y++, i++) burn[i] = col[y] > 0 ? col[y] : 0; }
    const mine = [], foes = [];
    // 第六版：看不见的伏兵不进估值、不挡路（occ 3：只是不能落脚）；离我军较远的贼寇 / 奇遇部队只挡路
    const EV = m.ev && SG.BattleEvents ? SG.BattleEvents : null;
    const nearMine = (u, r) => { for (const o of m.units) if (o.alive && o.side === side && Math.abs(o.x - u.x) + Math.abs(o.y - u.y) <= r) return true; return false; };
    for (const u of m.units) {
      if (!u.alive) continue;
      const i = u.x * H + u.y;
      if (u.side !== side && u.hidden) { occ[i] = 3; continue; }
      if (u.side > 1 && !nearMine(u, u.flee ? 1 : u.enc ? A.encNear : A.banditNear)) { occ[i] = 2; continue; }   // 逃散的贼寇不追，只打贴身的
      const q = aiUnit(m, S, u, i);
      if (u.side === side) { occ[i] = 1; q.k = mine.length; mine.push(q); } else { occ[i] = 2; q.k = foes.length; q.bandit = u.side > 1; foes.push(q); }
    }
    const nm = mine.length, nf = foes.length;
    if (!nm || !nf) return null;
    const dist = (a, b) => { const ax = (a / H) | 0, bx = (b / H) | 0; return Math.abs(ax - bx) + Math.abs(a - ax * H - b + bx * H); };

    // ---- 局势：实力对比、急迫度（攻）、出击意愿（守）、杀敌 / 自损的权重 ----
    let Am = 0, Tm = 0, Ae = 0, Te = 0, cmd = null;
    for (const x of mine) { Am += x.apK; Tm += x.troops; if (x.cmd) cmd = x; }
    for (const e of foes) if (!e.bandit) { Ae += e.apK; Te += e.troops; }
    const adv = Math.sqrt(Am * Tm / Math.max(1, Ae * Te));
    const left = Balance.BattleDays - m.day + 1;
    const foodDays = m.food[side] / Math.max(1, M.idiv(Tm, Balance.BattleFoodPerTroops));
    let urg = 0, aggr = 0;
    // 攻方败局已定（lost）：实力比跌破 beaten0（beaten1 时为 1）而且兵力折损过半。规则里没有撤退的指令（玩家也一样），
    // 躲到期限同样是输，还白白拖上十几天——所以不再保主将，全军上前决战，把这一仗打完。
    // 守方占压倒优势（crip）：出城收拾残敌
    let Tm0 = 0;
    for (const u of m.units) if (u.side === side) Tm0 += u.troops0 || 0;
    const lost = side === 0 ? clamp01((A.beaten0 - adv) / (A.beaten0 - A.beaten1)) * clamp01((A.spent0 - Tm / Math.max(1, Tm0)) / (A.spent0 - A.spent1)) : 0;
    const crip = side === 1 ? clamp01((adv - A.finishAdv) / A.finishBand) : 0;
    if (side === 0) {
      urg = clamp01((m.day - A.urgFrom) / (A.urgTo - A.urgFrom));
      if (foodDays < left) urg = Math.max(urg, clamp01(1 - (foodDays - 1) / A.starveDays));
      if (lost > urg) urg = lost;
    } else {
      aggr = clamp01((adv - A.sallyAdv) / A.sallyBand);
      if (foodDays + 3 < left) aggr = Math.max(aggr, clamp01(1 - (foodDays - 1) / A.starveDays));   // 撑不到期限：只能打出去
    }
    const wG = side === 0 ? A.gainAtk + A.gainUrg * urg : A.gainDef + A.gainAggr * aggr;
    let breach = 0;   // 守方：敌军踏上了城门 / 进了城内
    if (side === 1) for (const e of foes) if (!e.bandit && (S.choke[e.i] || S.inner[e.i])) { breach = 1; break; }
    const wL = side === 0 ? A.lossAtk - A.lossUrg * urg : A.lossDef - Math.max(A.lossAggr * aggr, A.lossBreach * breach);
    const VL = (A.cmdLoss + A.cmdLossK * Tm) * (1 - A.lostCmd * lost), VW = A.win + A.cmdLossK * Te;
    for (const x of mine) { x.w = x.cmd ? A.cmdW : 1; x.rv = x.cmd ? VL : m.routBonus(x.u) + A.rvStrike * x.apK + (side === 1 && S.choke[x.i] ? A.rvGate : 0); x.mauled = lost < 0.5 && x.troops < A.mauled * (x.u.troops0 || x.troops); }
    for (const e of foes) {
      e.w = e.cmd ? A.cmdWFoe : e.bandit ? A.banditW : 1;
      e.rv = e.cmd ? m.routBonus(e.u) + VW : e.bandit ? (m.routBonus(e.u) + A.rvStrike * e.apK) * A.banditW + (EV ? EV.lootValue(e.u) : 0) : m.routBonus(e.u) + A.rvStrike * e.apK + (S.choke[e.i] ? A.rvGate : 0);
    }
    // 第六版：据守的格子（u.post / postK：离开一格的代价）、路标（u.wp / wpK）、出击意愿下限（aggrMin）、伏兵（hidden）
    let anyAg = false;
    for (const x of mine) {
      const U = x.u;
      x.anc = U.post && U.postK > 0 ? m.tileDist(U.post.x, U.post.y) : null; x.ancK = U.postK || 0;
      x.wpd = U.wp && U.wpK > 0 ? m.tileDist(U.wp.x, U.wp.y) : null; x.wpK = U.wpK || 0;
      x.hid = !!U.hidden && !U.stealth;   // 潜行的劫粮之军照常行军（只有伏兵才只为出击而动）
      x.ag = side === 1 ? Math.max(aggr, U.aggrMin || 0) : 0;
      if (x.ag > 0) anyAg = true;
    }
    if (cmd && nm > 1) {   // 主将是全军最强、兵力尚足时照常上阵，否则压后
      let o = 0;
      for (const x of mine) if (x !== cmd) o += x.apK;
      cmd.bold = lost >= 0.5 || (cmd.apK >= 1.25 * o / (nm - 1) && cmd.troops >= 0.6 * (cmd.u.troops0 || cmd.troops));
      if (side === 0 && !cmd.bold && cmd.dA > 1) cmd.dA = 1;   // 压后的攻方主将不因「好战」而往前凑
    }
    // 用兵的偏好：同一天对同一目标重复同一计策的折扣（rF 火计、rC 混乱、rR 落石）；各部队发起单挑的兴致 dq
    // 紧要关头放开手脚（press）：攻方败局已定、或期限过半之后；守方在敌军踏上城门 / 进了城内时。此时计策的折扣按 docPress / docPressDef 收回
    const press = side === 0 ? Math.max(lost, clamp01(2 * urg - 1)) : breach;
    const relax = (side === 0 ? A.docPress : A.docPressDef) * press, soft = k => k + (1 - k) * relax;
    const repL = S.rep, tacDay = Math.pow(soft(A.tacDay), repL.length >> 1);
    const repK = (name, tg) => { let n = 0; for (let q = 0; q < repL.length; q += 2) if (repL[q] === name && repL[q + 1] === tg) n++; return n ? tacDay * Math.pow(A.tacRep, n) : tacDay; };
    const repMin = k => k < tacDay ? A.tacRepMin * tacDay / k : 0;   // 当天已对该目标用过：期望值要高出这么多才再用（补刀才值得）
    for (const e of foes) { e.rF = T_FIRE ? repK(T_FIRE.name, e.u) : 1; e.rC = T_CONF ? repK(T_CONF.name, e.u) : 1; e.rR = T_ROCK ? repK(T_ROCK.name, e.u) : 1; }
    const duelSide = Math.pow(A.duelSideK, S.duelN[side]);
    for (const x of mine) {
      const d = x.u._aiMem;
      x.dq = Math.max(A.duelWarMin, clamp01((x.war - A.duelWar0) / (A.duelWar1 - A.duelWar0))) * (d ? Math.pow(A.duelAskK, d.ask) * Math.pow(A.duelNoK, d.no) : 1);
      if (x.dT < 1) x.dT = soft(x.dT);
      x.ts = aiStreak(d, m.day);
      if (x.ts > 0) x.dT *= Math.pow(soft(A.tacSelf), x.ts);   // 连着用计：越用越不新鲜
    }
    // 士气变化 dm 对部队 x 的价值
    const moraleVal = (x, dm) => { if (dm <= 0) return 0; const mo = Math.max(20, x.morale); return dm * (x.apK * A.moraleAtk / (150 + x.morale) + x.troops * A.moraleRout * 20 / (mo * mo)); };
    let mvFoes = 0, mvMine = 0;
    for (const e of foes) mvFoes += moraleVal(e, Math.min(8, e.morale));
    for (const x of mine) mvMine += moraleVal(x, Math.min(8, x.morale));

    // ---- 原四计的成功率 / 伤害（按部队对缓存；tacticChance 对火计、落石、混乱同式） ----
    const cfP = new Float64Array(nf * nm).fill(-1), cfB = new Float64Array(nf * nm);          // 敌 → 我：成功率、平地上的火计伤害
    const cmP = new Float64Array(nm * nf).fill(-1), cmD = new Float64Array(nm * nf), cmR = new Float64Array(nm * nf).fill(-1);   // 我 → 敌：成功率、火计伤害、落石伤害（未封顶于敌兵力）
    const foeFire = (e, x) => { const q = e.k * nm + x.k; if (cfP[q] < 0) { cfP[q] = m.tacticChance(e.u, T_FIRE, x.u); cfB[q] = m.tac1Expect(e.u, T_FIRE, x.u, Terrain.Plain); } return q; };
    const myFire = (u, e) => { const q = u.k * nf + e.k; if (cmP[q] < 0) { cmP[q] = m.tacticChance(u.u, T_FIRE, e.u); cmD[q] = m.tac1Expect(u.u, T_FIRE, e.u); } return q; };

    // ---- 敌方回应：敌军下一次行动的可达范围（我军为阻挡）与对我军各部的打击期望 ----
    const apE = Math.max(1, m.actionPoints(es));
    let nActE = 0;
    for (const e of foes) {
      e.acts = m.confusedPhases(e.u) <= 0;
      e.post = side === 0 && S.choke[e.i] === 1;
      if (!e.acts) continue;
      nActE++;
      src[0] = e.i;
      e.F = aiFlood(S, aiBuf(S), src, 1, e.mob, occ, 1);
    }
    // 敌军 e 打击站在 t 的我军 x：sD 伤害期望（近战或火计）、sK 单挑折算、sM 其中的近战、
    // sR 这一击把 x 推向溃散的程度（伤害占兵力，或士气损失占士气：近战按伤亡比例、火计 −10、不敢应战 −12）
    let sD = 0, sK = 0, sM = 0, sR = 0;
    const POS = BattleModel.POS, posOn = BattleModel.posEnabled, fordK = posOn ? POS.ford : 1;
    const strike = (e, x, t, F) => {
      sD = 0; sK = 0; sM = 0; sR = 0;
      const mob = e.mob, t4 = t << 2, T49 = Math.max(1, x.troops - 49), mo = Math.max(1, x.morale);
      // 把守城门 / 本城的守军多半不离位：要挪窝才打得到的，按 postStay 折算
      const d0 = e.post ? dist(e.i, t) : 0;
      for (let q = 0; q < 4; q++) {
        const n = nb[t4 + q];
        if (n < 0 || F[n] > mob) continue;
        const k = d0 > 1 ? A.postStay : 1, raw = e.apK / (x.dfB * tdef[t]) * (ter[t] === Terrain.River ? fordK : 1) * (e.ar && x.ar ? SG.Arms.kAt(e.ar, x.ar, ter[n], ter[t]) : 1);
        sM = k * Math.min(x.troops, raw);
        sD = sM;
        sR = k * Math.max(raw / T49, raw * 40 / Math.max(200, x.troops) / mo);
        const pw = aiDuelP(e.war, x.war);
        if (pw >= (x.cmd ? A.duelVsCmd - 0.05 : A.duelMin)) {
          const pa = x.hu ? (m.duelCautious(e.u, x.u) ? 1 : 0) : x.war >= e.war - DA.margin ? 1 : x.cmd ? DA.cmd : DA.plain;   // 玩家的武将按 duelCautious 应战
          sK = k * A.duelFear * pa * pw * (x.troops + x.rv);
          if (pa < 1 && k * (1 - pa) * 12 / mo > sR) sR = k * (1 - pa) * 12 / mo;
        }
        break;
      }
      if (e.fire && ter[t] !== Terrain.River) {
        const r2 = S.r2[t];
        for (let q = 0; q < r2.length; q++) {
          if (F[r2[q]] > mob) continue;
          const k = d0 > 2 ? A.postStay : 1, c = foeFire(e, x), raw = cfB[c] * aiFireK(ter[t]), fd = k * cfP[c] * Math.min(x.troops, raw);
          if (fd > sD) sD = fd;
          const r = k * cfP[c] * Math.max(raw / T49, 10 / mo);
          if (r > sR) sR = r;
          break;
        }
      }
    };
    const sc = new Float64Array(Math.max(nf, nm) + 1), sc2 = new Float64Array(nf + 1);
    // 数组前 n 项里最大的 k 项之和（会把取走的项清零）
    const topSum = (a, n, k) => {
      let s = 0;
      if (k >= n) { for (let i = 0; i < n; i++) s += a[i]; return s; }
      for (let r = 0; r < k; r++) {
        let bi = -1, bv = 0;
        for (let i = 0; i < n; i++) if (a[i] > bv) { bv = a[i]; bi = i; }
        if (bi < 0) break;
        s += bv; a[bi] = 0;
      }
      return s;
    };
    // 一轮里溃散的可能：各敌军打击的 sR 之和 f（取敌方行动点数那么多路；主将从严）
    const routP = (x, f) => {
      if (f <= 0) return 0;
      if (x.cmd) f *= A.focusCmd;
      return f <= A.focus0 ? 0 : f >= A.focus1 ? 1 : (f - A.focus0) / (A.focus1 - A.focus0);
    };
    // 我方主将被敌将挑战的风险（sK）不随压上打折，单独计 cmdK；其余部队的并入各敌军的打击值
    const vD = new Float64Array(nf * nm), vK = new Float64Array(nf * nm), vM = new Float64Array(nf * nm), vR = new Float64Array(nf * nm), foeBest = new Float64Array(nf);
    let cmdK0 = 0;
    for (const e of foes) {
      if (!e.acts) continue;
      let b = 0;
      for (const x of mine) {
        strike(e, x, x.i, e.F);
        const q = e.k * nm + x.k;
        vD[q] = sD; vK[q] = sK; vM[q] = sM; vR[q] = sR;
        if (x.cmd && sK > cmdK0) cmdK0 = sK;
        const v = x.cmd ? x.w * sD : Math.max(sD, sK);
        if (v > b) b = v;
      }
      foeBest[e.k] = b;
    }
    for (const x of mine) {
      let d = 0;
      for (const e of foes) { const q = e.k * nm + x.k; sc[e.k] = vR[q]; d += vD[q]; }
      x.D0 = d;                          // 下一轮可能挨的伤害（> 0：已在敌军打击范围内）
      x.F0 = topSum(sc, nf, apE);        // 溃散的程度
    }

    // ---- 逼近：各敌军身边的空位（近战）、二格内的空位（火计）到各格的移动力；优先打得动的目标与敌主将 ----
    const useProg = side === 0 || aggr > 0 || anyAg;
    const bias = new Float64Array(nm * nf), pf = new Uint8Array(nm * nf);   // pf：u 对 e 更愿意用火计（按偏好折算后仍高过近战）
    if (useProg) {
      // 友军占着的格子只能穿过、不能停：按「该格花费 ×2 + 1」计，前面堵着时后队会从旁边绕上去，而不是排成一列干等
      const costP = S.costP;
      for (let i = 0; i < N; i++) costP[i] = occ[i] === 1 ? Math.min(7, cost[i] * 2 + 1) : cost[i];
      const anyFire = mine.some(x => x.fire);
      for (const e of foes) {
        let ns = 0;
        const e4 = e.i << 2;
        for (let q = 0; q < 4; q++) { const n = nb[e4 + q]; if (n >= 0 && occ[n] === 0) src[ns++] = n; }
        e.sd = ns ? aiFloodRev(S, aiBuf(S), src, ns, A.progMax, occ, 2, costP) : null;
        if (!anyFire || ter[e.i] === Terrain.River) continue;
        ns = 0;
        const r2 = S.r2[e.i];
        for (let q = 0; q < r2.length; q++) if (occ[r2[q]] === 0) src[ns++] = r2[q];
        e.sf = ns ? aiFloodRev(S, aiBuf(S), src, ns, A.progMax, occ, 2, costP) : null;
      }
      for (const x of mine) for (const e of foes) {
        let g = Math.min(e.troops, x.apK / e.df) * x.dA;
        if (x.fire && ter[e.i] !== Terrain.River) { const q = myFire(x, e), gf = cmP[q] * Math.min(e.troops, cmD[q]) * x.dT; if (gf > g) { g = gf; pf[x.k * nf + e.k] = 1; } }
        const pw = aiDuelP(x.war, e.war);
        if (!x.cmd && pw >= A.duelMin) g = Math.max(g, 0.5 * (e.war >= x.war - 8 ? 1 : e.cmd ? 0.55 : 0.25) * pw * (e.troops + e.rv));
        bias[x.k * nf + e.k] = -(Math.min(A.biasMax, g / A.biasDiv) + (e.cmd ? A.biasCmd : 0)) + (e.bandit ? (e.u.enc ? A.encBias : A.banditBias) : 0);
      }
    }
    // u 站在 j 时离「能出手的位置」还有多远（raw：不计目标偏好）
    const prog = (u, j, raw) => {
      let best = 999;
      const jx = (j / H) | 0, jy = j - jx * H;
      for (const e of foes) {
        const d0 = Math.abs(jx - e.x) + Math.abs(jy - e.y);
        let d = d0 === 1 ? 0 : e.sd ? e.sd[j] : 999;
        if (d > 0 && pf[u.k * nf + e.k]) { const f = d0 <= 2 ? 0 : e.sf ? e.sf[j] : 999; if (f < d) d = f; }
        if (!raw) d += bias[u.k * nf + e.k];
        if (d < best) best = d;
      }
      if (best < 500) return best;
      // 敌军身边没有空位：攻方先向本城靠拢，守方向最近的敌军靠拢
      if (side === 0) return A.progMax + Math.min(S.toCastle[j], 99) * 0.5;
      best = 999;
      for (const e of foes) best = Math.min(best, dist(j, e.i));
      return A.progMax + best;
    };
    // 攻方压上的程度：已到位（下一轮就能出手，或已在敌军打击范围内）的战力比例，或日子到了
    let commit = 1;
    if (side === 0) {
      let rs = 0, tot = 0;
      for (const x of mine) {
        x.pr0 = prog(x, x.i, true);
        if (x.cmd && !x.bold && nm > 1) continue;
        tot += x.apK;
        if (x.D0 > 0 || x.pr0 <= x.mob + A.readySlack) rs += x.apK;
      }
      commit = clamp01(Math.max(((tot > 0 ? rs / tot : 1) - A.ready0) / (A.ready1 - A.ready0), (m.day - A.commitDay0) / (A.commitDay1 - A.commitDay0), urg));
      if (S.memoDay === m.day && S.memoSide === side) commit = Math.max(commit, S.memoCommit);   // 同一轮里只升不降
      S.memoDay = m.day; S.memoSide = side; S.memoCommit = commit;
    }
    const go = side === 0 ? commit : aggr;
    const lam = side === 0 ? (A.riskHold + (A.riskGo - A.riskHold) * commit) * (1 - A.riskUrg * urg) : A.riskHoldDef + (A.riskGoDef - A.riskHoldDef) * aggr;
    // 被集火打溃的风险：主将与残部全额，其余部队压上后打折
    // 主将的风险随急迫度打折，但只在他兵力尚足时（cmdFit：剩 45% 以上全额，20% 以下不打折——残兵的主将上去也打不动，丢了却全盘皆输）
    const cmdFit = cmd ? Math.max(lost, clamp01((cmd.troops / Math.max(1, cmd.u.troops0 || cmd.troops) - 0.2) / 0.25)) : 1;
    const focW = x => x.cmd ? 1 - A.cmdUrg * urg * cmdFit : (x.mauled ? 1 : 1 - A.focGo * go) * (1 - A.focUrg * urg);
    const cmdKW = 1 - A.cmdUrg * urg * cmdFit;
    let focMax0 = 0, focSum0 = 0;
    for (const x of mine) { const f = routP(x, x.F0) * x.rv * focW(x); focSum0 += f; if (f > focMax0) focMax0 = f; }
    for (let k = 0; k < nf; k++) sc[k] = foeBest[k];
    const R0 = lam * topSum(sc, nf, apE) + focMax0 + A.focRest * (focSum0 - focMax0) + cmdKW * cmdK0;

    // ---- 守方的阵脚：敌军到主将身边各空位、到本城的移动力（我军为阻挡）。城门有人把守时城内走不进来 ----
    const useStruct = side === 1 && !!cmd;
    const L = A.accLimit;
    const foeSrc = new Int16Array(nf);
    let fear = 0, near = 999, nfs = 0;   // 敌将里单挑最能赢我方主将的胜算（× 应战概率）；敌军离本城最近的路程（不计阻挡——把门的部队可能在这一轮里被打溃）；第六版：贼寇不算攻城之敌
    for (const e of foes) {
      if (e.bandit) continue;
      foeSrc[nfs++] = e.i;
      if (S.toCastle[e.i] < near) near = S.toCastle[e.i];
      if (useStruct) { const pw = aiDuelP(e.war, cmd.war); if (pw >= A.duelVsCmd - 0.05) fear = Math.max(fear, (cmd.war >= e.war - 8 ? 1 : 0.55) * pw); }
    }
    // 主将身边：只要有一处空位敌军走得到，敌将就能来单挑（wExpD，取最近的一处）；每多一处，多挨一路近战（wExpS）
    const finK = 1 - A.finishK * crip;
    const wExpD = useStruct ? VL * A.exposeFear * fear * finK : 0, wExpS = useStruct ? VL * A.expose * (1 + 2 * (1 - cmd.troops / Math.max(1, cmd.u.troops0 || cmd.troops))) * finK : 0;
    const castlePen = VL * A.castleOpen * (near <= A.castleNear ? 1 : Math.max(A.castleIdle, 1 - (near - A.castleNear) / (A.castleFar - A.castleNear)));
    const structure = (acc, cmdTile, held, skip) => {
      let s = cmdTile !== S.castle ? -VL * A.cmdHome : 0;   // 守方主将坐镇本城（地形防御最高、火计只吃六成），不出去周旋
      const c4 = cmdTile << 2;
      let mx = 0, sum = 0;
      for (let q = 0; q < 4; q++) {
        const n = nb[c4 + q];
        if (n < 0 || n === skip) continue;
        const a = acc[n];
        if (a < L) { const f = (1 - a / L) * (1 - a / L); sum += f; if (f > mx) mx = f; }
      }
      s -= wExpD * mx + wExpS * sum;
      if (!held) s -= castlePen;
      return s;
    };
    const homeK = A.home * (1 - aggr);
    const Sbase = useStruct ? structure(aiFlood(S, aiBuf(S), foeSrc, nfs, L, occ, 1), cmd.i, occ[S.castle] === 1, -1) : 0;

    // 落点的地形小加分（同分时取有利地形）：林地在敌方会火计时反而吃亏
    const foeBurns = foes.some(e => e.fire);
    const tb = j => ter[j] === Terrain.Forest ? (foeBurns ? -0.3 : 0.15) : tdef[j] - 1;
    const burnCost = (u, j) => burn[j] > 0 ? Math.max(30, u.troops / 12) * (burn[j] >= 2 ? A.burn2 : 1) : 0;
    // 打掉目标 e 的进度：击溃的概率 pR 拿全额，未击溃时按伤害占兵力（或士气）的比例给一部分——越接近溃散的目标越值得打
    const routGain = (e, d, dm, pR) => {
      const f = Math.min(1, Math.max(d / Math.max(1, e.troops - 49), dm / Math.max(1, e.morale)));
      return pR * e.rv + (1 - pR) * A.routProg * e.rv * Math.pow(f, 1.6);
    };
    // 期望为 d 的伤害（实际 ×0.85–1.15）不小于 x 的概率；routChance：把兵力 T 打到溃散线（50）以下
    const pGE = (d, x) => d <= 0 ? 0 : clamp01((d * 1.15 - x) / (0.3 * d));
    const routChance = (T, d) => pGE(d, T - 49);
    const GB = gearBattle();

    // ---- 逐支部队列出候选 ----
    const thr = new Float64Array(nf), altBest = new Float64Array(nf);
    let best = null, bestV = only ? -Infinity : A.minGain;
    const take = (v, u, j, kind, target, tactic, special, formation) => {
      if (!(v > bestV)) return;
      if (u.hid && kind !== 'attack') return;   // 第六版：伏兵只为出击而动（不喊单挑、不施计：一出手就暴露，伏击也落空）
      bestV = v;
      best = { u, j, kind, target, tactic, special, formation };
    };
    for (const u of mine) {
      if (only ? u.u !== only : !m.canAct(u.u)) continue;
      u.cm = aiCritMul(u.u);
      const i0 = u.i;
      let reach = null;
      if (!noMove) { src[0] = i0; reach = aiFlood(S, aiBuf(S), src, 1, u.mob, occ, 2); }
      // u 离开原位后不再阻挡：受影响的敌军重算可达范围，其余我军的受击随之变化
      occ[i0] = 0;
      let changed = false;
      for (const e of foes) {
        e.G = e.F;
        if (!e.acts || noMove) continue;
        const F = e.F, lim = e.mob - cost[i0], i4 = i0 << 2;
        for (let q = 0; q < 4; q++) {
          const n = nb[i4 + q];
          if (n < 0 || F[n] > lim) continue;
          src[0] = e.i;
          e.G = aiFlood(S, aiBuf(S), src, 1, e.mob, occ, 1);
          changed = true;
          break;
        }
      }
      let Au = null;
      if (useStruct) Au = aiFlood(S, aiBuf(S), foeSrc, nfs, L, occ, 1);   // 不移动时也要：突击类招式按落脚格算位置分（posAt）
      occ[i0] = 1;
      let focAltMax = 0, focAltSum = 0, cmdKalt = 0;
      altBest.fill(0);
      for (const x of mine) {
        if (x === u) continue;
        for (const e of foes) {
          if (!e.acts) { sc[e.k] = 0; continue; }
          const q = e.k * nm + x.k;
          let d = vD[q], k = vK[q], r = vR[q];
          if (changed && e.G !== e.F) { strike(e, x, x.i, e.G); d = sD; k = sK; r = sR; }
          sc[e.k] = r;
          if (x.cmd && k > cmdKalt) cmdKalt = k;
          const v = x.cmd ? x.w * d : Math.max(d, k);
          if (v > altBest[e.k]) altBest[e.k] = v;
        }
        const f = routP(x, topSum(sc, nf, apE)) * x.rv * focW(x);
        focAltSum += f; if (f > focAltMax) focAltMax = f;
      }
      const fwU = focW(u);
      let sup = 0;   // 能接应的友军数（见 riskAt 的孤军）
      for (const x of mine) if (x !== u && (x.D0 > 0 || (useProg && !(x.cmd && !x.bold) && x.pr0 <= x.mob))) sup++;
      // u 站在 j 时敌方回应的总量；顺带记下各敌军的打击值 thr[]（打掉 / 混乱该敌军就免去这一份）与 u 挨的近战 melIn
      let melIn = 0;
      const riskAt = j => {
        melIn = 0;
        let ck = cmdKalt, ns = 0, own = 0;
        for (const e of foes) {
          if (!e.acts) { thr[e.k] = 0; sc[e.k] = 0; sc2[e.k] = 0; continue; }
          strike(e, u, j, e.G);
          melIn += sM;
          sc[e.k] = sR;
          if (sD > 0) ns++;
          if (u.cmd && sK > ck) ck = sK;
          const v = u.cmd ? u.w * sD : Math.max(sD, sK), a = v > altBest[e.k] ? v : altBest[e.k];
          if (v > own) own = v;
          thr[e.k] = a; sc2[e.k] = a;
        }
        // 孤军：能打到 u 的敌军多于能接应的友军（已在交战、或下一轮就能出手的）时，u 自己这一份加重——进去了下一轮还得挨
        const iso = ns > sup ? A.iso * (ns - sup) / (sup + 1) * own : 0;
        const fu = routP(u, topSum(sc, nf, apE)) * u.rv * fwU, fm = fu > focAltMax ? fu : focAltMax;
        return lam * (topSum(sc2, nf, apE) + iso) + fm + A.focRest * (focAltSum + fu - fm) + cmdKW * ck;
      };
      const wp = !useProg ? 0 : side === 0 ? A.progress * (1 + A.progGo * commit + A.progUrg * urg) * (u.cmd && !u.bold ? A.progCmd + (1 - A.progCmd) * urg * cmdFit : 1) : u.cmd ? 0 : A.progress * u.ag * (1 + crip);
      const p0 = wp > 0 ? Math.min(prog(u, i0, false), A.progCap) : 0, b0 = burnCost(u, i0), tb0 = tb(i0);
      // 离开咽喉（城门）时，若还有未行动的生力军能立刻补上，阵脚的损失只算一小部分（轮换）
      const reseal = useStruct && S.choke[i0] && m.ap >= 2 && mine.some(y => y !== u && !y.cmd && m.canAct(y.u) && dist(y.i, i0) <= y.mob && (i0 === S.castle || y.troops > u.troops * 1.3));
      // 落点 j（≠ 原地）相对于原地不动的位置分
      const posAt = j => {
        let v = R0 - riskAt(j);
        if (wp > 0) v += wp * (p0 - Math.min(prog(u, j, false), A.progCap));
        if (useStruct) {
          let acc = Au, skip = -1;
          if (u !== cmd) {
            if (S.choke[j] || S.inner[j]) { occ[i0] = 0; occ[j] = 1; acc = aiFlood(S, S.tmp, foeSrc, nfs, L, occ, 1); occ[j] = 0; occ[i0] = 1; }
            else if (dist(j, cmd.i) === 1) skip = j;
          }
          let s = structure(acc, u === cmd ? j : cmd.i, j === S.castle || (occ[S.castle] === 1 && i0 !== S.castle), skip) - Sbase;
          if (s < 0 && reseal && u !== cmd) s *= A.reseal;
          v += s;
          if (!u.anc) v -= homeK * (S.toCastle[j] - S.toCastle[i0]);   // 没事不往城外溜达（出城打的收益远大于这一项）
        }
        if (u.anc) v -= u.ancK * (u.anc[j] - u.anc[i0]);    // 第六版：据守的阵地（方略）
        if (u.wpd) v += u.wpK * (u.wpd[i0] - u.wpd[j]);     // 第六版：攻方分兵的路标
        if (EV && m.ev.enc) v += EV.valueAt(m, u.u, j, i0); // 第六版：秘藏 / 野马群
        return v - (burnCost(u, j) - b0) + A.terrain * (tb(j) - tb0) - A.moveCost;
      };
      // 第六版：u 从 j 攻击 e 的地利倍数（与 posMods 同式：夹击 / 合击 / 居高临下 / 半渡而击 / 伏击）
      const posKAt = (j, e) => {
        if (!posOn) return 1;
        let k = u.hid ? POS.ambush : 1;
        const jx = (j / H) | 0, jy = j - jx * H, ox = 2 * e.x - jx, oy = 2 * e.y - jy, e4 = e.i << 2;
        let opp = false, nr = false;
        for (let q = 0; q < 4; q++) {
          const n = nb[e4 + q];
          if (n < 0 || n === j || n === i0 || occ[n] !== 1) continue;
          const nx = (n / H) | 0;
          if (nx === ox && n - nx * H === oy) opp = true; else nr = true;
        }
        const dug = BattleModel.dug(e.u);
        if (dug) k *= POS.dug; else if (opp) k *= POS.flank; else if (nr) k *= POS.side;
        if (ter[j] === Terrain.Hill && ter[e.i] !== Terrain.Hill) k *= POS.high;
        if (ter[e.i] === Terrain.River && ter[j] !== Terrain.River) k *= POS.ford;
        return k;
      };
      // 第七版：u 从 j 攻击 e 的阵型倍数（相克 × 展开的阵型在险地）与 e 反击 u 的阵型倍数（与 formMods 同式）
      const formOn = BattleModel.formEnabled, FORMC = BattleModel.FORM;
      const hwU = formOn && BattleModel.hillWise(u.u);
      const fmA = (j, e) => !formOn ? 1 : BattleModel.formMul(u.u.formation, e.u.formation) * (!hwU && BattleModel.formOpen(u.u.formation) && BattleModel.roughTile(ter[j]) ? FORMC.rough : 1);
      const fmC = e => !formOn ? 1 : BattleModel.formMul(e.u.formation, u.u.formation) * (BattleModel.formOpen(e.u.formation) && BattleModel.roughTile(ter[e.i]) && !BattleModel.hillWise(e.u) ? FORMC.rough : 1);
      // 第七版：兵种相克（与 SG.Arms.mods 同式；兵种关掉时 ar 为 null）
      const ARM = SG.Arms;
      const amA = (j, e) => (u.ar && e.ar ? ARM.kAt(u.ar, e.ar, ter[j], ter[e.i]) : 1);
      const amC = (j, e) => (u.ar && e.ar ? ARM.ckAt(u.ar, e.ar, ter[j], ter[e.i]) : 1);
      const adjFoe = j => { const jx = (j / H) | 0, jy = j - jx * H; for (const e of foes) if (Math.abs(jx - e.x) + Math.abs(jy - e.y) === 1) return true; return false; };
      // u 站在 j 时最好的常规行动（普通攻击 / 单挑 / 火计 / 落石 / 混乱 / 激励）；thr[] 须已就绪
      let aV = 0, aKind = 'none', aT = null, aTac = null;
      const canRock = !!T_ROCK && u.intel >= T_ROCK.reqInt, canConf = !!T_CONF && u.intel >= T_CONF.reqInt, canInsp = !!T_INSP && u.intel >= T_INSP.reqInt;
      const lure = !!(GB && SG.Items.duelLure && SG.Items.duelLure(u.u.gen));
      const inspRep = canInsp ? repK(T_INSP.name, u.u) : 1;
      // 用计的门槛（按未折算的期望值比）：不是本行的武将，只有计策确实划算时才用；当天本方用过的计策越多门槛越高，紧要关头放低
      const tacMin = u.tp * (1 - relax) * (1 + A.tacCostDay * (repL.length >> 1)) * (1 + (side === 0 ? A.tacCostSelf : A.tacCostSelfDef) * u.ts);
      const actAt = j => {
        aV = 0; aKind = 'none'; aT = null; aTac = null;
        const jx = (j / H) | 0, jy = j - jx * H, tj = tdef[j];
        for (const e of foes) {
          const d0 = Math.abs(jx - e.x) + Math.abs(jy - e.y);
          if (d0 > 3) continue;
          const T = e.troops, kill = lam * thr[e.k];
          if (d0 === 1) {
            // 普通攻击（含会心期望）与反击
            const pk = posKAt(j, e) * fmA(j, e) * amA(j, e);
            const dRaw = u.apK * u.cm * pk / e.df, d = Math.min(T, dRaw), dm = d * 40 / Math.max(200, T) + (u.hid ? POS.ambushMorale : 0);
            const pR = Math.max(routChance(T, dRaw), pGE(dRaw, (e.morale - 0.5) * Math.max(200, T) / 40));
            const cRaw = e.apK * CR * e.ck / (u.dfB * tj) * (u.hid && posOn ? POS.ambushCounter : 1) * (posOn && BattleModel.dug(e.u) ? POS.dugCounter : 1) * fmC(e) * amC(j, e), c = Math.min(u.troops, cRaw);
            const lose = wL * u.w * c + routChance(u.troops, cRaw) * u.rv + moraleVal(u, c * 30 / Math.max(200, u.troops));
            const v = (wG * e.w * d + routGain(e, d, dm, pR) + pR * kill + (1 - pR) * (wG * moraleVal(e, dm) - lose) + (d > c ? moraleVal(u, Math.min(3, 100 - u.morale)) : 0)) * u.dA;
            if (v > aV) { aV = v; aKind = 'attack'; aT = e; aTac = null; }
            // 单挑：败者全军溃散。胜算不够不打；对方可能不应战（士气 −12）
            const pw = aiDuelP(u.war, e.war);
            const need = u.cmd ? A.duelCmd - (urg >= 1 ? 0.2 : 0) : (e.cmd ? A.duelVsCmd : A.duelMin) - A.duelUrg * urg;
            if (pw >= need) {
              const pa = lure ? 1 : e.hu ? (m.duelCautious(u.u, e.u) ? 1 : 0) : e.war >= u.war - DA.margin ? 1 : e.cmd ? DA.cmd : DA.plain;
              const win = wG * e.w * T + e.rv + kill + moraleVal(u, Math.min(15, 100 - u.morale)) + A.duelSide * mvFoes;
              const loss = wL * u.w * u.troops + u.rv + A.duelSide * mvMine;
              const decl = wG * moraleVal(e, Math.min(12, e.morale)) + moraleVal(u, Math.min(8, 100 - u.morale)) + (e.morale <= 12 ? A.declRout * (wG * T + e.rv) : 0);
              // 兴致：敌主将不打折（本方的次数按一半计），把门的、其余的依次降低（守方机会本来就少，贴上来的都算要紧）；刚拒绝过自己的人不再找
              const dn = u.u._aiMem;
              const dv = (pa * (pw * win - (1 - pw) * loss) + (1 - pa) * decl) * u.dq * (e.cmd || side === 1 ? Math.sqrt(duelSide) : duelSide * (S.choke[e.i] ? A.duelGate : A.duelPlain)) * (dn && dn.noT === e.u ? A.duelNoSame : 1);
              if (dv > aV) { aV = dv; aKind = 'duel'; aT = e; aTac = null; }
            }
          }
          if (d0 <= 2 && (u.fire || canRock)) {
            const q = myFire(u, e), p = cmP[q];
            if (u.fire && ter[e.i] !== Terrain.River) {
              const d = Math.min(T, cmD[q]), pR = e.morale <= 10 ? 1 : routChance(T, cmD[q]);
              const v0 = p * (wG * e.w * d + routGain(e, d, 10, pR) + pR * kill + (1 - pR) * (wG * moraleVal(e, 10) + A.burnK * Math.max(30, (T - d) / 12))), v = v0 * u.dT * e.rF;
              if (v0 >= tacMin * (S.choke[e.i] ? A.tacCostWall : 1) && v0 >= repMin(e.rF) && v > aV) { aV = v; aKind = 'tactic'; aT = e; aTac = T_FIRE; }
            }
            if (canRock && ter[j] === Terrain.Hill) {
              if (cmR[q] < 0) cmR[q] = m.tac1Expect(u.u, T_ROCK, e.u);
              const d = Math.min(T, cmR[q]), pR = e.morale <= 10 ? 1 : routChance(T, cmR[q]);
              const v0 = p * (wG * e.w * d + routGain(e, d, 10, pR) + pR * kill + (1 - pR) * wG * moraleVal(e, 10)), v = v0 * u.dT * e.rR;
              if (v0 >= tacMin * (S.choke[e.i] ? A.tacCostWall : 1) && v0 >= repMin(e.rR) && v > aV) { aV = v; aKind = 'tactic'; aT = e; aTac = T_ROCK; }
            }
          }
          if (canConf) {
            // 混乱：攻方施展令守军失去 2 次行动，守方施展令攻军失去 1 次；敌方行动点本就不够用时打折
            const ph = (side === 0 ? 2 : 1) - m.confusedPhases(e.u);
            if (ph > 0) {
              const v0 = cmP[myFire(u, e)] * ph * A.confK * Math.max(thr[e.k], A.confBase * e.apK) * (nActE > apE ? A.confSpare : 1), v = v0 * u.dT * e.rC;
              if (v0 >= tacMin * (S.choke[e.i] ? A.tacCostWall : 1) && v0 >= repMin(e.rC) && v > aV) { aV = v; aKind = 'tactic'; aT = e; aTac = T_CONF; }
            }
          }
        }
        if (canInsp) {
          const dm = 12 + M.idiv(u.intel, 10);
          let v = 0;
          for (const x of mine) if (x === u || dist(j, x.i) <= 1) {
            const g = Math.min(dm, 100 - x.morale);
            v += moraleVal(x, g);
            if (x.F0 > 0 && x.morale < 60) v += (routP(x, x.F0) - routP(x, Math.max(Math.min(x.F0, x.D0 / Math.max(1, x.troops - 49)), x.F0 * x.morale / (x.morale + g)))) * x.rv * focW(x);
          }
          if (!(R0 > 0)) v *= A.inspIdle;
          v *= u.dT * inspRep;
          if (v >= A.inspFloor && inspRep >= tacDay && v > aV) { aV = v; aKind = 'tactic'; aT = u; aTac = T_INSP; }
        }
      };

      // 原地
      for (let k = 0; k < nf; k++) thr[k] = foeBest[k];
      actAt(i0);
      pv.fill(-Infinity);
      pv[i0] = 0;
      let actBest = aV, melStay = 0;
      for (const e of foes) melStay += vM[e.k * nm + u.k];
      if (aKind !== 'none') take(aV, u, i0, aKind, aT, aTac, null, -1);
      // 各落点
      let j1 = i0, j2 = -1, melBest = melStay;   // 位置分最高的两格（必杀 / 计策 / 变阵的候选落点）
      if (reach) for (let j = 0; j < N; j++) {
        if (j === i0 || reach[j] > u.mob || occ[j] !== 0) continue;
        if (u.hid && !adjFoe(j)) continue;
        if (side === 0 && j === S.castle) { take(VW, u, j, 'none', null, null, null, -1); pv[j] = VW; continue; }   // 攻入本城
        const p = posAt(j);
        pv[j] = p;
        if (p > pv[j1]) { j2 = j1; j1 = j; melBest = melIn; } else if (j2 < 0 || p > pv[j2]) j2 = j;
        actAt(j);
        if (aV > actBest) actBest = aV;
        take(p + aV, u, j, aKind, aT, aTac, null, -1);
      }
      const tops = [i0];
      if (j1 !== i0) tops.push(j1);
      if (j2 >= 0 && j2 !== i0) tops.push(j2);

      const U = u.u, ox = U.x, oy = U.y;
      const at = j => { U.x = (j / H) | 0; U.y = j - U.x * H; };
      // 能打到 e 的落点里位置分最高的一格（range：曼哈顿距离；line：须同行 / 同列）。落点按位置分排好序，用到时才排
      let order = null;
      const tileFor = (e, range, line) => {
        if (!order) { order = []; for (let j = 0; j < N; j++) if (pv[j] !== -Infinity) order.push(j); order.sort((a, b) => pv[b] - pv[a]); }
        for (let q = 0; q < order.length; q++) {
          const j = order[q], jx = (j / H) | 0, jy = j - jx * H, d0 = Math.abs(jx - e.x) + Math.abs(jy - e.y);
          if (d0 >= 1 && d0 <= range && (!line || jx === e.x || jy === e.y)) return j;
        }
        return -1;
      };
      // ---- 必杀（每招每战一次）：期望价值用 spPlan + specialValue；前期要明显好过常规行动才用 ----
      const sps = BattleModel.specialsEnabled && U.confused <= 0 ? m.knownSpecials(U).filter(sp => !m.spWasUsed(U, sp)) : [];
      if (sps.length) {
        let hold = m.day >= 20 ? A.spHold[2] : m.day >= 10 ? A.spHold[1] : A.spHold[0];
        if (U.troops < m.maxTroopsOf(U) * 0.3 || U.morale < 30 || urg > 0.5 || routP(u, u.F0) > 0.3) hold = Math.min(hold, 1);
        const need = Math.max(A.spFloor, hold * actBest / (wG * Math.max(u.dA, u.dT)));
        try {
          for (const sp of sps) {
            const selfish = sp.kind === 'roar' || sp.kind === 'rally' || sp.kind === 'command' || sp.kind === 'fortify' || sp.kind === 'haste' || sp.kind === 'heal';
            if (selfish) {
              for (const j of tops) {
                at(j);
                for (const t of m.targetsOf(U, sp)) {
                  const V = m.specialValue(U, m.spPlan(U, sp, t));
                  if (V >= need) take(pv[j] + wG * V * A.spK * A.docSp, u, j, 'special', t, null, sp, -1);
                }
              }
            } else {
              for (const e of foes) {
                const j = tileFor(e, sp.kind === 'cleave' ? 1 : Math.max(1, sp.range | 0), sp.kind === 'charge');
                if (j < 0) continue;
                at(j);
                if (m.targetsOf(U, sp).indexOf(e.u) < 0) continue;
                const pl = m.spPlan(U, sp, e.u), V = m.specialValue(U, pl);
                if (V < need) continue;
                // 突击类的招式会把部队带到目标身边：位置分按落脚的那一格算（不然主将会一头扎进敌阵）
                let pos = pv[j];
                if (pl.move) { const L = pl.move.to.x * H + pl.move.to.y; pos = L === i0 ? 0 : pv[L] !== -Infinity ? pv[L] : posAt(L); }
                take(pos + wG * V * A.spK * A.docSp, u, j, 'special', e.u, null, sp, -1);
              }
            }
          }
        } finally { U.x = ox; U.y = oy; }
      }
      // ---- 习得的新计策：tacticValue（已乘成功率） ----
      const Pg = SG.Progress;
      if (!(Pg && Pg.enabled === false) && Array.isArray(U.gen.tactics) && U.gen.tactics.length) {
        try {
          for (const t of m.knownTactics(U)) {
            if (typeof t.kind !== 'string') continue;
            const tiles = t.target === 'enemy' ? foes.map(e => tileFor(e, Math.max(1, t.range | 0), false)) : tops;
            const seen = [];
            for (const j of tiles) {
              if (j < 0 || seen.indexOf(j) >= 0) continue;
              seen.push(j);
              at(j);
              if (!m.tacticUsable(U, t).ok) continue;
              for (const tg of m.newTacticTargets(U, t)) {
                const V = m.tacticValue(U, t, tg);
                if (V < A.tacFloor) continue;
                const w = wG * V * A.tacK, rk = repK(t.name, tg);
                if (w >= tacMin && w >= repMin(rk)) take(pv[j] + w * u.dT * rk, u, j, 'tactic', tg, t, null, -1);
              }
            }
          }
        } finally { U.x = ox; U.y = oy; }
      }
      // ---- 变阵（与玩家一样：可先移动，耗掉这次行动）：今后几轮近战收支的改善 ----
      if (!noForm) {
        const j = pv[j1] > 0 ? j1 : i0, cur = U.form, jx = (j / H) | 0, jy = j - jx * H;
        const inn = j === i0 ? melStay : melBest;
        let out = 0, eOut = null, eIn = null, inA = 0;
        for (const e of foes) {
          const d0 = Math.abs(jx - e.x) + Math.abs(jy - e.y);
          if (d0 === 1 || (e.sd && e.sd[j] <= u.mob)) {
            const o = Math.min(e.troops, u.apK / e.df) * (u.fire && u.dT * cmP[myFire(u, e)] * cmD[myFire(u, e)] > u.dA * u.apK / e.df ? 0.3 : 1);
            if (o > out) { out = o; eOut = e; }
          }
          // 第七版：最可能打过来的敌军（够得着、攻击力最大），变阵时照顾与它的相克
          if (d0 <= e.mob + 1 && e.apK > inA) { inA = e.apK; eIn = e; }
        }
        // 第七版：阵型 f 对 eOut 出手 / 受 eIn 攻击的相克与险地（formEnabled = false 时为 1，与第六版相同）
        const rough = BattleModel.roughTile(ter[j]);
        const fOut = f => !formOn || !eOut ? 1 : BattleModel.formMul(f, eOut.u.formation) * (rough && BattleModel.formOpen(f) ? FORMC.rough : 1);
        const fIn = f => !formOn || !eIn ? 1 : BattleModel.formMul(eIn.u.formation, f);
        const cO = fOut(U.formation), cI = fIn(U.formation);
        if (inn > 0 || out > 0) for (let f = 0; f < Defs.formations.length; f++) {
          if (f === U.formation || !m.formationAllowed(U, f)) continue;
          const F = Defs.formations[f];
          const g = A.formH * (wG * out * (F.atk * fOut(f) / (cur.atk * cO) - 1) + wL * u.w * inn * (1 - cur.def * fIn(f) / (F.def * cI)));
          if (g >= A.formMin) take(pv[j] + g, u, j, 'formation', null, null, null, f);
        }
      }
    }
    if (!best) return null;
    const bu = best.u, j = best.j, t = best.target;
    return {
      unit: bu.u, at: P(bu.x, bu.y), move: j !== bu.i ? P((j / H) | 0, j % H) : null, kind: best.kind,
      target: t ? (t.u || t) : null, tactic: best.tactic, special: best.special, formation: best.formation, value: bestV,
    };
  }
  // 第三版：电脑之间自动结算的攻城战也给经验（strategy-ai.js 先于本文件载入；不耗随机数，s.progressDone 防重复）
  if (SG.Progress && SG.Conquest) SG.Progress.hookConquest(SG.Conquest);

  SG.BUnit = BUnit;
  SG.BattleModel = BattleModel;
})();

;
/* ==== js/battle-events.js ==== */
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
