'use strict';
/* ==========================================================================
   三国志II 霸王的大陆 · 攻城结算与电脑势力
   移植自 Strategy/Conquest.cs 与 Strategy/StrategyAI.cs。
   第四版（INTEGRATION §6.3；W0 整合核心）：
     StrategyAI.endMonth()：载入了 js/econ.js（SG.Econ）时走第四版的月末流程 endMonthV4，否则走原样保留的
       endMonthV3（v3 的 Node 测试与 design-v4 的设计原型以文字钩子改写其中几行：endMonthV3、power()、attackNeed()
       的文字请勿改动）。所有第四版开关关闭（没有提供者、没有钩子）时两者结果逐位相同（tests/v4-all.js 断言）。
     月末各相（INTEGRATION §6.3；ctx 见下）：
       0 snapshot      各势力本月总收入 ctx.gross[f]（钱袋用）；羁绊防护快照（ENGAGEMENT）
       1 income        城收入 SG.Econ.cityGold、7 月秋收 SG.Econ.harvest（rollRaw 记入 ctx.harvests）、俸禄、军粮、
                       金 < 0 规则、人口（× SG.Mods.popK）—— 之后调用 'income' 钩子
       2 items         ITEMS 月末（补货、每月装备效果）
       3 engage        ENGAGEMENT 月末（民心、营建、商队、探索、任务、事件、贡金、文会 …）
       4 injuries → 出奔（v3 规则，忠诚用 SG.Mods.effLoy：官爵与羁绊防护取较大者；德用 SG.Mods.virtue）→ 'defections'
                       伤病到期删 gen.injury（ctx.healed）；回来时所在城已易主的武将回到本势力最近的城（G.rehomeStrays，ctx.rehomed）
       5 loyAura       忠诚光环（官职与宝物取较大者，≤ 95）
         —— 武将 moved 复位，月份 +1（以下各相 g.month 为新月；ctx.ended 为刚结束的月）——
       6 titles        Titles.monthStart
       7 discretionary 每个电脑势力：SG.AIBudget.accrue(f, ctx.gross[f]) → onSpend 的 title → gear → project → festival
       8 tourney       11 → 12 月公告；正月武林大会
       9 news          syncFV、名次、新闻汇总（ctx.stageUps …）
     StrategyAI.on(phase, fn(ctx), { owner, when, order }) → off()        StrategyAI.onSpend(kind, fn(f, ctx), opts) → off()
     ctx = { g, news, ended: { year, month, monthIndex }, next: { … }（第 6 相起）, gross: [按势力], harvests: [], stageUps: [], healed: [武将编号],
             cityGold: [], defections: [] }
     endMonth 的返回值仍是新闻字符串数组，另带 news.harvests（DOMESTIC-FX §9.1：{ city, land, harvest, roll, rollRaw, pct, mods, tier }）、
       news.cityGold（玩家各城的收入记录）、news.stageUps、news.ctx。
     电脑（runAI）与攻城的钩子：提供者 noAttack / cityProtected（不打、不算威胁）、needK（攻城所需兵力比的加项）、
       aiTargetK（目标排序：守军 × (1 + k)）、aiSearchP（电脑搜索概率，缺省 0.15）、autoPower（自动结算战力）；
       事件 conquest.prepare / conquest.resolved / conquest.apply / captive.taken / captive.released / captive.executed /
       faction.succession / general.rehomed（js/registry.js 的 SG.Events）。出征也写结果记录（Commands.record('attack', …)：
       onCommand 与 'command' 事件同样收到）。Conquest.attackBlocked(f, target) → 不能出征的原因或 null（玩家的出征列表用）。
       城易主（攻陷、出奔后的空城、拉拢献城）时，守方外出 / 伤病的武将由 G.rehomeStrays() 安置（INTEGRATION §6.4）。
       Conquest.apply 的俘虏判定（ITEMS §8.2）：阵斩者（gen.dead）不被俘、也不取那一次随机数；其余照旧（v3 的 0.75 / 0.35）。
       ITEMS §3.2 的被俘几率（脱身、替身、救主、擒将）：takenP → SG.Items.captureP。
   ========================================================================== */
(function () {
  const SG = window.SG;
  const M = SG.M;
  const Balance = SG.Balance;
  // 当前剧本（经典 / 世界，运行时可换）
  const ScenarioData = new Proxy({}, { get: (t, k) => SG.ScenarioData[k] });
  const Seq = SG.Seq;
  const Commands = SG.Commands;
  const DevKind = SG.DevKind;

  function G() { return SG.G; }

  // 一场攻城战的参与者与结果（C# BattleSetup）
  function newSetup(o) {
    return Object.assign({
      attacker: -1, defender: -1,   // 势力（defender 可为 -1 空城）
      src: null, target: null,
      atk: [], def: [],
      atkFood: 0, atkGold: 0,
      attackerWon: false,
      routed: new Set(),           // 兵力耗尽或单挑落败的武将
      captives: [],
      summary: '',
    }, o);
  }

  // ================================================================ Conquest --
  const Conquest = {
    // 本场战斗中被俘、尚待处置的武将（C# 声明了此集合却从未写入，致使 IsCaptive 恒为假；
    // 此处按其本意在 capture() 中登记，于释放/处斩/处置完毕时移除，并在每场结算开始时清空）
    pendingCaptives: new Set(),

    prepare(attacker, src, target, atk, food, gold) {
      const g = G();
      const s = newSetup({ attacker, defender: target.owner, src, target, atkFood: food, atkGold: gold, atk: [], def: [], routed: new Set(), captives: [] });
      for (const x of atk) s.atk.push(x);
      src.food -= food; src.gold -= gold;
      for (const x of atk) x.moved = true;
      s.def = pickDefenders(target);
      // 第四版：出征的结果记录（DOMESTIC-FX §3.2）走 Commands.record（与其他指令一样通知 onCommand 与 SG.Events 'command'）
      const rec = { ok: true, gens: atk.length, troops: Seq.sum(atk, x => x.troops), ruler: atk.some(x => g.isRuler(x)), to: target.id, food, gold };
      if (Commands && typeof Commands.record === 'function') Commands.record('attack', src, atk.length ? atk[0] : null, rec);
      else if (Commands) Commands.lastResult = Object.assign({ cmd: 'attack', city: src.id, gen: atk.length ? atk[0].id : null, month: g.monthIndex, f: attacker, tier: null }, rec);
      emit('conquest.prepare', s);
      return s;
    },

    // 电脑之间（或委任）快速结算
    autoResolve(s) {
      const g = G();
      if (s.def.length === 0 || s.def.every(d => d.troops <= 0)) { s.attackerWon = true; s.summary = s.target.name + '无人防守，不战而下。'; emit('conquest.resolved', s); return; }
      // 第五版：城防 ÷ 200（原 ÷ 160；町开发到顶时守方 ×1.64，后期谁也攻不动）；分出高下就收兵（见下）
      const defK = StrategyAI.legacy ? 1 + SG.cityDefense(s.target) / 160 : cityDefK(s.target);
      const atkP = x => powerOf(x, { siege: true });
      let pa = Seq.sum(s.atk, atkP), pd = Seq.sum(s.def, x => powerOf(x)) * defK;
      for (let round = 0; round < 12; round++) {
        const ra = pa / Math.max(1, pa + pd);
        for (const d of s.def) {
          if (!(d.troops > 0)) continue;
          d.troops = Math.max(0, d.troops - M.roundToInt(d.troops * 0.16 * ra * 2 * SG.Random.rangeFloat(0.7, 1.3)));
        }
        for (const a of s.atk) {
          if (!(a.troops > 0)) continue;
          a.troops = Math.max(0, a.troops - M.roundToInt(a.troops * 0.16 * (1 - ra) * 2 * SG.Random.rangeFloat(0.7, 1.3)));
        }
        for (const x of s.atk.concat(s.def)) if (x.troops < 80) { x.troops = 0; s.routed.add(x.id); }
        pa = Seq.sum(s.atk, atkP); pd = Seq.sum(s.def, x => powerOf(x)) * defK;
        if (pa <= 1 || pd <= 1) break;
        // 第五版：打满 3 轮后，守方不支（城破）或攻方不支（撤兵）即止——原先无论胜负都打满 12 轮，胜者也要把败者磨到近乎全灭、
        // 自己再折三成，势均力敌的一战双方各剩一成，于是谁也不敢出征
        if (!StrategyAI.legacy && round >= 2 && (pd < pa * AI.breakDef || pa < pd * AI.breakAtk)) break;
      }
      s.attackerWon = pd < pa * 0.6 || s.def.every(d => d.troops <= 0);
      s.summary = `${g.factions[s.attacker].name}军${s.attackerWon ? '攻陷了' : '未能攻下'}${s.target.name}！`;
      emit('conquest.resolved', s);
    },

    // 结算归属、撤退与俘虏
    apply(s) {
      const g = G();
      // 防御：守方以城池当前归属为准（排队的进攻若遇城池易主，守军撤退须撤往真正守方的城）
      if (s.target.owner !== s.defender) s.defender = s.target.owner;
      const A = s.attacker; const D = s.defender;
      Conquest.pendingCaptives.clear();
      if (s.attackerWon) {
        // 守军撤退或被俘
        const near = D >= 0 ? s.target.links.map(i => g.cities[i]).filter(c => c.owner === D) : [], retreat0 = near[0] || null;
        for (const d of g.officersIn(s.target)) {
          const retreatTo = retreat0 && (near.find(c => g.roomIn(c) > 0) || g.cities.find(c => c.owner === D && c !== s.target && g.roomIn(c) > 0) || retreat0);   // 退到还住得下的城
          const routed = s.routed.has(d.id) || d.troops <= 0;
          if (d.dead) continue;   // 第四版 ITEMS §8.2：阵斩的君主不再被俘
          if (retreatTo != null && (!routed || SG.Random.value() < 0.5)) { d.city = retreatTo.id; }
          else if (routed || retreatTo == null) { if (SG.Random.value() < takenP(s, d, 0.75) || retreatTo == null) capture(s, d); else d.city = retreatTo.id; }
        }
        s.target.owner = A;
        g.rehomeStrays();   // 第四版：守方在城里外出 / 伤病的武将（不参战、不被俘）回到本势力最近的城（INTEGRATION §6.4）
        if (SG.Growth && SG.Growth.on()) s.spoils = SG.Growth.spoils(s, A, D);   // 一国一库：败方国库的一份
        else {
          s.target.gold = M.idiv(s.target.gold, 2) + s.atkGold;
          s.target.food = M.idiv(s.target.food, 2) + s.atkFood;
        }
        for (const a of s.atk) if (!s.routed.has(a.id) || a.troops > 0) a.city = s.target.id;
        for (const a of s.atk) if (s.routed.has(a.id) && a.troops <= 0) a.city = s.src.id;
        s.target.governor = -1;
        g.autoGovernor(s.target);
        for (const c of near) g.autoGovernor(c);
        g.autoGovernor(s.src);
        g.addLog(`${g.factions[A].name}攻陷${s.target.name}。`);
        if (D >= 0) { Conquest.handleRulerLoss(D); g.checkFactionDeath(D); }
      } else {
        for (const a of s.atk) {
          if (s.routed.has(a.id) && !a.dead && SG.Random.value() < takenP(s, a, 0.35) && D >= 0) capture(s, a);
          else a.city = s.src.id;
        }
        s.src.food += s.atkFood; s.src.gold += s.atkGold;
        g.autoGovernor(s.src);
        if (D >= 0) g.addLog(`${g.factions[D].name}击退了${g.factions[A].name}的进攻。`);
        Conquest.handleRulerLoss(A);
      }
      emit('conquest.apply', s, { attacker: A, defender: D, won: !!s.attackerWon });
    },

    // 君主被俘或身亡后的继承
    handleRulerLoss(f) {
      const g = G();
      if (f < 0 || !g.factions[f].alive) return;
      const r = g.ruler(f);
      const lost = r.dead || r.faction !== f || g.cities[r.city].owner !== f;
      if (!lost) return;
      if (!r.dead && r.faction === f) {
        // 君主仍在，但所在城已失：转移到己方城池（世界剧本取路程最近的一座，免得君主一步跳到另一片大陆；经典剧本保持原样）
        const c = g.scenario === 'world' ? nearestOwnCity(f, r.city) : Seq.first(g.citiesOf(f));
        if (c != null && !Conquest.isCaptive(r)) { r.city = c.id; g.autoGovernor(c); return; }
      }
    },
    isCaptive(gen) { return Conquest.pendingCaptives.has(gen.id); },
    // 第四版：势力 f 现在不能出征 target 的原因（中文）或 null —— 玩家的出征列表用（电脑另有自己的筛选，见 actCity）：
    //   自己的城、同盟（含 ENGAGEMENT 的盟约，GameState.allied）、cityProtected（武林大会东道主停战，TOURNAMENT Q12；第五版的「求庇护」）。
    //   互不侵犯（提供者 noAttack：联姻、纳贡、庇护、停战）不在此列：玩家可以背约出征，后果由 ENGAGEMENT 结算（背约的德 / 声望）。
    attackBlocked(f, target) {
      const g = G();
      if (!target) return '没有目标。';
      if (target.owner === f) return target.name + '是己方城池。';
      if (target.owner >= 0 && g.allied(target.owner, f)) return '与' + g.factions[target.owner].name + '有同盟，不能出征。';
      if (cityProtected(target, f)) {
        const P = SG.Engage && SG.Engage.shieldOf ? SG.Engage.shieldOf(target.owner, f) : -1;   // 第五版「求庇护」
        return P >= 0 ? target.name + '受' + g.factions[P].name + '庇护，我军兵力不及' + g.factions[P].name + '，不能出征。' : '武林大会期间停战，' + target.name + '本月不受攻击。';
      }
      return null;
    },
    // 俘虏被俘时的身份 → { faction, wasRuler }（无记录时按现状）
    captiveInfo(s, c) {
      const g = G();
      const i = s && s.captiveInfo && s.captiveInfo[c.id];
      if (i) return i;
      return { faction: c.faction, wasRuler: c.faction >= 0 && g.factions[c.faction].ruler === c.id };
    },

    succession(f) {
      const g = G();
      if (f < 0 || !g.factions[f].alive) return;
      const cands = g.generalsOf(f).filter(x => g.cities[x.city].owner === f);
      const heir = cands.length ? Seq.orderByDesc(cands, x => x.war + x.intel + x.pol)[0] : null;
      if (heir == null) {
        for (const c of g.citiesOf(f)) { c.owner = -1; c.governor = -1; }
        g.checkFactionDeath(f);
        emit('faction.succession', f, null);
        return;
      }
      g.factions[f].ruler = heir.id;
      heir.loyalty = 100;
      g.addLog(heir.name + '继承了' + g.factions[f].name + '的基业。');
      emit('faction.succession', f, heir);
    },

    // 俘虏处置（AI）：先试图登用，否则释放为在野。
    // → [{ gen, from: 原势力, fate: 'hired' | 'released' | 'executed' }]（供画面告知玩家其被俘武将的下落）
    aiDecideCaptives(s, winner) {
      const g = G();
      const recruiter = g.ruler(winner);
      const out = [];
      for (const c of s.captives) {
        const info = Conquest.captiveInfo(s, c);
        const oldF = c.faction >= 0 ? c.faction : info.faction;
        const wasRuler = info.wasRuler;
        if (wasRuler) {
          if (SG.Random.value() < 0.5) { Conquest.execute(c); out.push({ gen: c, from: oldF, fate: 'executed' }); }
          else { Conquest.release(c); out.push({ gen: c, from: oldF, fate: 'released' }); }
          continue;
        }
        if (Commands.hire(c, recruiter, winner, s.target.id)) out.push({ gen: c, from: oldF, fate: 'hired' });
        else { Conquest.release(c); out.push({ gen: c, from: oldF, fate: 'released' }); }
      }
      for (const c of s.captives) Conquest.pendingCaptives.delete(c.id);
      return out;
    },

    release(c) {
      const g = G();
      Conquest.pendingCaptives.delete(c.id);
      const oldF = c.faction;
      const wasRuler = oldF >= 0 && g.factions[oldF].ruler === c.id;
      const home = oldF >= 0 ? Seq.first(g.citiesOf(oldF), x => g.roomIn(x) > 0) || Seq.first(g.citiesOf(oldF)) : null;
      if (home != null) { c.city = home.id; g.autoGovernor(home); }
      else { c.faction = -1; c.loyalty = 0; }
      if (wasRuler && home == null) g.checkFactionDeath(oldF);
      emit('captive.released', c);
    },

    execute(c) {
      const g = G();
      Conquest.pendingCaptives.delete(c.id);
      const oldF = c.faction;
      const wasRuler = oldF >= 0 && g.factions[oldF].ruler === c.id;
      c.dead = true; c.troops = 0; c.faction = -1;
      g.addLog(c.name + '被处斩。');
      if (wasRuler) Conquest.succession(oldF);
      // 处斩者不得仍挂太守之职；新君主坐镇其所在之城
      for (const city of g.cities) if (city.governor === c.id) g.autoGovernor(city);
      if (wasRuler && g.factions[oldF].alive) g.autoGovernor(g.cities[g.ruler(oldF).city]);
      emit('captive.executed', c, { faction: oldF, wasRuler });
    },
  };

  // 按连线路程（BFS）离 fromId 最近的势力 f 城池；无则 null
  function nearestOwnCity(f, fromId) {
    const g = G();
    const seen = new Set([fromId]); let q = [fromId];
    while (q.length) {
      const next = [];
      for (const id of q) for (const j of g.cities[id].links) {
        if (seen.has(j)) continue;
        seen.add(j);
        if (g.cities[j].owner === f) return g.cities[j];
        next.push(j);
      }
      q = next;
    }
    return Seq.first(g.citiesOf(f));
  }

  // 守城出战的武将：君主优先，其余按兵力，至多 MaxSortieGenerals 名
  function pickDefenders(target) {
    const g = G();
    if (target.owner < 0) return [];
    return Seq.orderByDesc(g.officersIn(target), x => (g.isRuler(x) ? 9999 : x.troops)).slice(0, Balance.MaxSortieGenerals);
  }

  function power(gen) { return gen.troops * (0.55 + gen.war / 220) * (0.7 + gen.training / 330); }
  // 第四版：自动结算的战力可由提供者 autoPower 改写（ITEMS 的装备；缺省 = 上面 v3 的 power）
  // 第七版：特技的自动结算加成（勇猛、铁壁、统率……各约 +3–8%，见 js/traits.js 的 auto）
  function powerOf(gen, o) { const k = SG.Growth && SG.Growth.warK && SG.Growth.on() ? SG.Growth.warK(gen, o) : 1; return k === 1 ? power0(gen) : power0(gen) * k; }
  function power0(gen) { const Mo = SG.Mods; const tk = Mo ? 1 + Mo.z('trait', gen, 'auto') : 1; if (Mo) { const v = Mo.autoPower(gen); if (v !== undefined) return v * tk; } return power(gen) * tk; }
  function emit(name, a, b, c) { const E = SG.Events; if (E) E.emit(name, a, b, c); }
  // 第四版的电脑钩子（无提供者时：false / 0 / 0.15，与 v3 相同）
  function noAttack(o, f) { return o >= 0 && !!SG.Mods && SG.Mods.noAttack(o, f); }
  function cityProtected(c, f) { return !!SG.Mods && SG.Mods.cityProtected(c, f); }
  function needK(f, t) { return SG.Mods ? SG.Mods.needK(f, t) : 0; }
  function aiTargetK(f, t) { return SG.Mods ? SG.Mods.aiTargetK(f, t) : 0; }
  function aiSearchP(c, f) { return SG.Mods ? SG.Mods.aiSearchP(c, f) : 0.15; }

  // 被俘几率（ITEMS §3.2）：坐骑与宝物助人脱身，擒将之器相反；同阵未溃的人里有能救主的，也算在内
  function takenP(s, x, p) {
    const I = SG.Items; if (!I || !I.captureP) return p; const mates = (s.atk.includes(x) ? s.atk : s.def), R = SG.Gear && SG.Gear.battle && SG.Gear.battle.rescue; let k = 0;
    if (R) for (const y of mates) if (y !== x && !y.dead && y.troops > 0 && !s.routed.has(y.id)) { const e = R(y); if (e) k = Math.max(k, e.p || 0); }
    if (k > ((s.rescueP || {})[x.id] || 0)) (s.rescueP || (s.rescueP = {}))[x.id] = k; return I.captureP(x, p, s);
  }
  // 被俘时记下原势力与是否君主（s.captiveInfo[id] = { faction, wasRuler }）：攻下守方最后一城时 apply 随即
  // checkFactionDeath，俘虏的 faction 已成 −1，处置俘虏时仍须知道「君主不会投降」与原属势力
  function capture(s, gen) {
    const g = G();
    if (gen.dead) return;   // 第四版 ITEMS §8.2：阵斩者不被俘
    if (!s.captiveInfo) s.captiveInfo = {};
    if (!s.captiveInfo[gen.id]) s.captiveInfo[gen.id] = { faction: gen.faction, wasRuler: gen.faction >= 0 && g.factions[gen.faction].ruler === gen.id };
    gen.troops = 0;
    s.captives.push(gen);
    gen.city = s.target.id;
    Conquest.pendingCaptives.add(gen.id);
    emit('captive.taken', s, gen);
  }

  // ============================================================== 第四版月末钩子 --
  const phaseHooks = {};
  for (const k of ['snapshot', 'income', 'items', 'engage', 'injuries', 'defections', 'loyAura', 'titles', 'discretionary', 'tourney', 'news']) phaseHooks[k] = [];
  const SPEND_KINDS = ['title', 'gear', 'project', 'festival'];
  const spendHooks = { title: [], gear: [], project: [], festival: [] };
  function addHook(list, fn, opts) {
    if (typeof fn !== 'function') throw new Error('StrategyAI hook must be a function');
    opts = opts || {};
    const h = { fn, owner: opts.owner || '', when: typeof opts.when === 'function' ? opts.when : null, order: typeof opts.order === 'number' ? opts.order : 100, seq: list.length };
    list.push(h);
    list.sort((a, b) => a.order - b.order || a.seq - b.seq);
    return () => { const i = list.indexOf(h); if (i >= 0) list.splice(i, 1); };
  }
  function activeHook(h) { if (!h.when) return true; try { return !!h.when(); } catch (e) { return false; } }
  function runPhase(name, ctx) {
    emit('month.phase', name, ctx);
    for (const h of phaseHooks[name].slice()) {
      if (!activeHook(h)) continue;
      try { h.fn(ctx); } catch (e) { console.error('StrategyAI phase ' + name + ' ' + (h.owner || ''), e); }
    }
  }

  // ============================================================== StrategyAI --
  // 月末结算与电脑势力的行动
  const StrategyAI = {
    // ---------------------------------------------------------- 月末 --
    // 第四版：载入了 js/econ.js 时走 INTEGRATION §6.3 的月末流程，否则走第三版（见文件头）
    endMonth() { return SG.Econ ? StrategyAI.endMonthV4() : StrategyAI.endMonthV3(); },

    // 第三版的月末，原样保留（design-v4 的设计原型以文字钩子改写其中几行，勿改动）
    endMonthV3() {
      const g = G();
      const news = [];
      for (const c of g.cities) {
        if (c.owner < 0) { c.population += M.roundToInt(c.population * 0.001); continue; }
        const offs = g.officersIn(c);
        c.gold += M.roundToInt(c.industry * Balance.GoldPerIndustry + c.town * Balance.GoldPerTown);
        c.gold -= offs.length * Balance.SalaryPerGeneral;
        const troops = Seq.sum(offs, o => o.troops);
        c.food -= SG.Growth && SG.Growth.on() ? Math.floor(SG.Growth.eatOf(c)) : M.idiv(troops, Balance.TroopsPerFood);
        if (g.month === Balance.HarvestMonth) {
          const harvest = M.roundToInt(c.land * Balance.FoodPerLand * SG.Random.rangeFloat(0.85, 1.15));
          c.food += harvest;
          if (c.owner === g.player) news.push(`${c.name}秋收，得粮 ${harvest}。`);
        }
        if (c.food < 0) {
          c.food = 0;
          if (!(SG.Growth && SG.Growth.on() && SG.Growth.knows(c.owner, 'juntun'))) for (const o of offs) o.troops = M.idiv(o.troops * 9, 10);
          if (c.owner === g.player) news.push(c.name + '粮草断绝，士兵逃亡！');
        }
        if (c.gold < 0) {
          c.gold = 0;
          for (const o of offs) if (!g.isRuler(o)) o.loyalty = Math.max(0, o.loyalty - 3);
        }
        c.population = Math.min(2000000, c.population + M.roundToInt(c.population * c.town * Balance.PopGrowthPerTown / 100));
      }
      // 低忠诚武将出奔
      for (const gen of g.generals.filter(x => x.faction >= 0 && !x.dead)) {
        // （C# 中若本循环内某势力灭亡，其余武将 faction 已为 -1，此处跳过以免越界）
        if (gen.faction < 0) continue;
        if (g.isRuler(gen) || gen.loyalty >= 40) continue;
        const p = (40 - gen.loyalty) / 400 * (1.2 - g.factions[gen.faction].virtue / 100);
        if (SG.Random.value() < p) {
          const c = g.cities[gen.city];
          const f = gen.faction;
          gen.faction = -1; gen.troops = 0; gen.loyalty = 0;
          g.autoGovernor(c);
          if (f === g.player) news.push(gen.name + '不满待遇，弃官而去！');
          g.addLog(gen.name + '离开了' + g.factions[f].name + '。');
          if (g.officersIn(c).length === 0) { c.owner = -1; g.checkFactionDeath(f); }
        }
      }
      for (const gen of g.generals) gen.moved = false;
      g.month++;
      if (g.month > 12) { g.month = 1; g.year++; }
      g.tokens = g.tokensFor(g.player);
      return news;
    },

    // ---------------------------------------------------------- 第四版月末流程（INTEGRATION §6.3）--
    PHASES: Object.freeze(['snapshot', 'income', 'items', 'engage', 'injuries', 'defections', 'loyAura', 'titles', 'discretionary', 'tourney', 'news']),
    // 某一相的钩子：fn(ctx)；opts = { owner, when: () => bool（假则跳过）, order（同相内的先后，缺省 100）}
    on(phase, fn, opts) {
      if (!phaseHooks[phase]) throw new Error('StrategyAI.on: unknown phase ' + phase + ' (' + StrategyAI.PHASES.join(', ') + ')');
      return addHook(phaseHooks[phase], fn, opts);
    },
    // 自由支出（第 7 相）：fn(f, ctx)，kind ∈ title / gear / project / festival（固定次序，INTEGRATION §5.1）
    onSpend(kind, fn, opts) {
      if (!spendHooks[kind]) throw new Error('StrategyAI.onSpend: unknown kind ' + kind + ' (title, gear, project, festival)');
      return addHook(spendHooks[kind], fn, opts);
    },
    hooks() {
      const o = {};
      for (const k of Object.keys(phaseHooks)) o[k] = phaseHooks[k].map(h => h.owner || '?');
      for (const k of Object.keys(spendHooks)) o['spend:' + k] = spendHooks[k].map(h => h.owner || '?');
      return o;
    },
    stats: { defections: 0, months: 0 },
    endMonthV4() {
      const g = G();
      const news = [];
      const ctx = {
        g, news,
        ended: { year: g.year, month: g.month, monthIndex: g.monthIndex },
        next: null,
        gross: [], harvests: [], stageUps: [], cityGold: [], defections: [], healed: [],
      };
      // 0 各势力本月总收入（乘成之前，钱袋按它的 22 % 计）
      for (const f of g.factions) ctx.gross[f.id] = 0;
      const gwB = SG.Growth && SG.Growth.taxBase && SG.Growth.on() ? SG.Growth.taxBase : null;
      for (const c of g.cities) if (c.owner >= 0) ctx.gross[c.owner] += gwB ? gwB(c) : c.industry * Balance.GoldPerIndustry + c.town * Balance.GoldPerTown;
      runPhase('snapshot', ctx);
      // 1 收入、秋收、俸禄、军粮、金 < 0、人口
      StrategyAI.phaseIncome(g, ctx);
      runPhase('income', ctx);
      // 2 ITEMS · 3 ENGAGEMENT
      runPhase('items', ctx);
      runPhase('engage', ctx);
      // 4 伤病与外出到期（各模块）→ 出奔
      StrategyAI.phaseInjuries(g, ctx, 'list');
      runPhase('injuries', ctx);
      StrategyAI.phaseInjuries(g, ctx, 'clear');
      StrategyAI.phaseDefections(g, ctx);
      runPhase('defections', ctx);
      // 5 忠诚光环
      StrategyAI.phaseLoyAura(g, ctx);
      runPhase('loyAura', ctx);
      // —— 新的一月 ——
      for (const gen of g.generals) gen.moved = false;
      g.month++;
      if (g.month > 12) { g.month = 1; g.year++; }
      ctx.next = { year: g.year, month: g.month, monthIndex: g.monthIndex };
      // 6 官制月初 · 7 自由支出 · 8 武林大会 · 9 新闻
      runPhase('titles', ctx);
      StrategyAI.phaseDiscretionary(g, ctx);
      runPhase('discretionary', ctx);
      runPhase('tourney', ctx);
      runPhase('news', ctx);
      g.tokens = g.tokensFor(g.player);
      StrategyAI.stats.months++;
      if (SG.Clock) { SG.Clock.monthStart(g); SG.Clock.setPhase('news'); }
      news.harvests = ctx.harvests; news.cityGold = ctx.cityGold; news.stageUps = ctx.stageUps; news.ctx = ctx;
      return news;
    },
    phaseIncome(g, ctx) {
      const E = SG.Econ, Mo = SG.Mods, news = ctx.news;
      for (const c of g.cities) {
        if (c.owner < 0) { c.population += M.roundToInt(c.population * 0.001); continue; }
        const offs = g.officersIn(c);
        const gi = E.cityGold(c);
        c.gold += gi.gold;
        if (c.owner === g.player) ctx.cityGold.push({ city: c.id, gold: gi.gold, b: gi.b, pct: gi.pct, ev: gi.ev, mods: gi.mods });
        c.gold -= offs.length * Balance.SalaryPerGeneral;
        const troops = Seq.sum(offs, o => o.troops);
        c.food -= SG.Growth && SG.Growth.on() ? Math.floor(SG.Growth.eatOf(c)) : M.idiv(troops, Balance.TroopsPerFood);
        if (g.month === Balance.HarvestMonth) {
          const rollRaw = SG.Random.rangeFloat(0.85, 1.15);
          const hr = E.harvest(c, rollRaw);
          c.food += hr.h;
          if (c.owner === g.player) {
            news.push(`${c.name}秋收，得粮 ${hr.h}。`);
            ctx.harvests.push({ city: c.id, land: c.land, harvest: hr.h, roll: c.land > 0 ? hr.h / (c.land * Balance.FoodPerLand) : 0, rollRaw, pct: hr.pct, mods: hr.mods,
              tier: E.tierHarvest({ rollRaw, land: c.land }) });
          }
        }
        if (c.food < 0) {
          c.food = 0;
          if (!(SG.Growth && SG.Growth.on() && SG.Growth.knows(c.owner, 'juntun'))) for (const o of offs) o.troops = M.idiv(o.troops * 9, 10);
          if (c.owner === g.player) news.push(c.name + '粮草断绝，士兵逃亡！');
        }
        if (c.gold < 0) {
          c.gold = 0;
          for (const o of offs) if (!g.isRuler(o)) o.loyalty = Math.max(0, o.loyalty - 3);
        }
        c.population = Math.min(2000000, c.population + M.roundToInt(c.population * c.town * Balance.PopGrowthPerTown / 100 * Mo.popK(c) * (SG.Growth && SG.Growth.on() && SG.Growth.knows(c.owner, 'beitang') ? 1.25 : 1)));
      }
    },
    // 伤病到期（INTEGRATION §6.4 的统一记录 gen.injury = { until, war, away }）：先列出下个月不再受伤的武将（ctx.healed，
    // 供 'injuries' 钩子与新闻用），钩子之后删掉这些过期的记录。gen.away（商队、探索……）由 ENGAGEMENT 自己结算。
    phaseInjuries(g, ctx, step) {
      const next = ctx.ended.monthIndex + 1;
      if (step === 'list') { for (const gen of g.generals) if (gen.injury && gen.injury.until <= next) ctx.healed.push(gen.id); return; }
      const back = [];
      for (const id of ctx.healed) { const gen = g.generals[id]; if (gen && gen.injury && gen.injury.until <= next) { delete gen.injury; back.push(gen); } }
      // 下个月回来的外出武将（gen.away 的记录由 ENGAGEMENT 自己结算）
      for (const gen of g.generals) if (gen.away && gen.away.until <= next && gen.away.until > ctx.ended.monthIndex) back.push(gen);
      if (!back.length) return;
      // 回来时所在的城已不归本势力（离开期间易主）：回到本势力最近的城（INTEGRATION §6.4）；伤愈的君主照旧坐镇（autoGovernor）
      ctx.rehomed = g.rehomeStrays(back);
      const seen = new Set();
      for (const gen of back) if (!gen.injury && gen.faction >= 0 && !seen.has(gen.city)) { seen.add(gen.city); const c = g.cities[gen.city]; if (c.owner === gen.faction) g.autoGovernor(c); }
    },
    // 低忠诚武将出奔：v3 规则，忠诚取 SG.Mods.effLoy（官爵与羁绊的防护取较大者），德取 SG.Mods.virtue
    phaseDefections(g, ctx) {
      const Mo = SG.Mods, news = ctx.news;
      for (const gen of g.generals.filter(x => x.faction >= 0 && !x.dead)) {
        if (gen.faction < 0) continue;
        const L = Mo.effLoy(gen);
        if (g.isRuler(gen) || L >= 40) continue;
        const p = (40 - L) / 400 * (1.2 - Mo.virtue(gen.faction) / 100);
        if (SG.Random.value() < p) {
          const c = g.cities[gen.city];
          const f = gen.faction;
          gen.faction = -1; gen.troops = 0; gen.loyalty = 0;
          g.autoGovernor(c);
          if (f === g.player) news.push(gen.name + '不满待遇，弃官而去！');
          g.addLog(gen.name + '离开了' + g.factions[f].name + '。');
          ctx.defections.push({ gen: gen.id, from: f, city: c.id });
          StrategyAI.stats.defections++;
          if (g.officersIn(c).length === 0) { c.owner = -1; g.rehomeStrays(); g.checkFactionDeath(f); }   // 空城：外出 / 伤病的武将回本势力最近的城
        }
      }
    },
    // 忠诚光环：主政者的官职与宝物光环取较大者，不把忠诚抬到 95 以上（INTEGRATION §3.4）
    phaseLoyAura(g) {
      const Mo = SG.Mods, cap = Mo.CAPS.loyAuraCap;
      for (const c of g.cities) {
        if (c.owner < 0) continue;
        const la = Mo.loyAura(c);
        if (!(la > 0)) continue;
        for (const o of g.officersIn(c)) if (!g.isRuler(o) && o.loyalty < cap) o.loyalty = Math.min(cap, o.loyalty + la);
      }
    },
    // 自由支出：每个电脑势力先 accrue，再按固定次序 title → gear → project → festival（INTEGRATION §5.1）
    phaseDiscretionary(g, ctx) {
      const AIB = SG.AIBudget;
      if (!AIB) return;
      let any = false;
      for (const k of SPEND_KINDS) if (spendHooks[k].some(activeHook)) { any = true; break; }
      if (!any) return;
      for (const f of g.factions) {
        if (!f.alive || f.id === g.player) continue;
        AIB.accrue(f.id, ctx.gross[f.id] || 0);
        for (const k of SPEND_KINDS) for (const h of spendHooks[k].slice()) {
          if (!activeHook(h)) continue;
          if (!f.alive) break;
          try { h.fn(f.id, ctx); } catch (e) { console.error('StrategyAI.onSpend ' + k + ' ' + (h.owner || ''), e); }
        }
      }
    },

    // ---------------------------------------------------------- 电脑行动 --
    // 返回电脑对玩家发起的进攻（由控制器交给玩家应战）
    runAI(news) {
      const g = G();
      if (!news) news = [];
      if (SG.Clock) SG.Clock.setPhase('ai');
      const playerBattles = [];
      for (const f of g.factions.slice()) {
        if (!f.alive || f.id === g.player) continue;
        // 第五版：势力级的规划（planFaction，见文件末尾）；StrategyAI.legacy = true 时走第三版逐城各自为政的旧电脑（对照测试用）
        if (!StrategyAI.legacy) { planFaction(f.id, playerBattles, news); continue; }
        let tokens = g.tokensFor(f.id);
        const cities = Seq.orderBy(g.citiesOf(f.id), c => -threat(c, f.id));
        for (const c of cities) {
          if (tokens <= 0 || c.owner !== f.id) break;
          const offs = g.officersIn(c).filter(o => !o.moved);
          if (offs.length === 0) continue;
          tokens -= actCity(f.id, c, offs, playerBattles, news);
        }
      }
      return playerBattles;
    },
    // 测试里的脚本玩家：照电脑的规矩替玩家走一个月（别的诸侯仍把他当玩家看）；settle：不经画面结算一仗
    playFor(f, news) { const g = G(), me = g.player, l = []; g.player = -1; try { planFaction(f, l, news || []); } finally { g.player = me; } },
    settle: (s, news) => resolveAI(s, news || []),
    legacy: false,
    // 第五版电脑的可调参数与本月统计（tests 读）
    get AI() { return AI; },
    // 开局保护（电脑不攻玩家）还剩几个月；只有一座城时按 AI.smallGrace 延长
    graceLeft: () => graceLeft(),
    graceMonths: () => graceMonths(),

    // 月末排队、待玩家应战的电脑进攻，在轮到它时重新核对（同月先结算的进攻可能已使城池易主、守军溃散或被俘）。
    // 返回 true：仍是对玩家的进攻（守军已按城中现有武将重建），交玩家应战。
    // 返回 false：已不再针对玩家——按电脑之间结算（兵力不足则撤兵），或攻方已无力出征而取消（退还军粮）。
    recheckBattle(s, news) {
      const g = G();
      const A = s.attacker, t = s.target;
      const refund = () => { if (s.src.owner === A) { s.src.food += s.atkFood; s.src.gold += s.atkGold; } };
      s.atk = s.atk.filter(a => !a.dead && a.faction === A && a.city === s.src.id && a.troops > 0);
      if (!g.factions[A].alive || s.src.owner !== A || s.atk.length === 0) { refund(); return false; }
      if (t.owner === A || (t.owner >= 0 && (g.allied(t.owner, A) || noAttack(t.owner, A))) || cityProtected(t, A)) { refund(); return false; }
      s.defender = t.owner;
      s.def = pickDefenders(t);
      s.routed = new Set(); s.captives = []; s.captiveInfo = {};
      if (t.owner === g.player) return true;
      // 城已落入他人之手：兵力仍占优（或城已空）才继续进攻，否则撤兵
      const sum = Seq.sum(s.atk, a => a.troops);
      const defTroops = g.troopsIn(t);
      const empty = t.owner < 0 || defTroops === 0;
      if (!empty && sum / Math.max(1, defTroops * (1 + SG.cityDefense(t) / 200)) < attackNeed(A, t) + needK(A, t)) { refund(); return false; }
      resolveAI(s, news);
      return false;
    },
  };

  // 攻城所需兵力比（打城少者更积极）
  function attackNeed(f, t) { const g = G(); return t.owner >= 0 && g.cityCount(t.owner) < g.cityCount(f) ? 1.4 : 1.6; }

  // 电脑之间（或已不涉及玩家的）攻城：结算、处置俘虏、写入月末消息
  function resolveAI(s, news) {
    const g = G();
    const f = s.attacker, t = s.target;
    Conquest.autoResolve(s);
    Conquest.apply(s);
    if (s.captives.length > 0) { if (s.attackerWon) Conquest.aiDecideCaptives(s, f); else if (s.defender >= 0) Conquest.aiDecideCaptives(s, s.defender); }
    if (s.attackerWon && (s.defender >= 0 || isNear(t))) {
      news.push(s.defender >= 0
        ? `${g.factions[f].name}攻陷了${g.factions[s.defender].name}的${t.name}。`
        : `${g.factions[f].name}占领了${t.name}。`);
    }
  }

  function threat(c, f) {
    const g = G();
    let t = 0;
    for (const i of c.links) {
      const n = g.cities[i];
      if (n.owner >= 0 && n.owner !== f && !g.allied(n.owner, f) && !noAttack(n.owner, f)) t += g.troopsIn(n);
    }
    return t;
  }

  // 返回消耗的令牌数
  function actCity(f, c, offs, playerBattles, news) {
    const g = G();
    let used = 0;
    const gov = c.governor >= 0 ? g.generals[c.governor] : offs[0];
    // 1. 进攻
    const grace = g.monthIndex < ScenarioData.StartYear * 12 + ScenarioData.StartMonth + Balance.PlayerGraceMonths;
    const targets = c.links.map(i => g.cities[i]).filter(n => n.owner !== f && !g.allied(n.owner, f) && !(grace && n.owner === g.player) && !noAttack(n.owner, f) && !cityProtected(n, f));
    for (const t of Seq.orderBy(targets, t => g.troopsIn(t) * (1 + aiTargetK(f, t)))) {
      const avail = Seq.orderByDesc(offs.filter(o => !o.moved && o.troops > 600), o => o.troops * (o.war + 50));
      const keepRuler = true;
      if (avail.length === 0) break;
      const defTroops = g.troopsIn(t);
      let squad = [];
      let sum = 0;
      // 世界剧本：城中只剩君主一人时君主不出城（许多小国只有君主一名武将，否则孤身君主会连夺空城、
      // 沿海路与草原链远走他乡，开局一年内即有也门之王坐镇拜占庭之类的乱象）。经典剧本保持原样。
      const loneRuler = g.scenario === 'world' && offs.length === 1;
      for (const o of avail) {
        if (squad.length >= Balance.MaxSortieGenerals) break;
        if (keepRuler && g.isRuler(o) && (avail.length > 1 || loneRuler)) continue;
        squad.push(o); sum += o.troops;
      }
      // 至少留一人守城
      if (squad.length === offs.length && squad.length > 1) { sum -= squad[squad.length - 1].troops; squad.pop(); }
      const ratio = sum / Math.max(1, defTroops * (1 + SG.cityDefense(t) / 200));
      const need = attackNeed(f, t) + needK(f, t);
      const empty = t.owner < 0 || defTroops === 0;
      if (squad.length === 0 || (!empty && ratio < need)) continue;
      if (empty) squad = squad.slice(0, 1);
      const food = Math.min(M.idiv(c.food, 2), M.idiv(sum, 8) + 200);
      if (!empty && food < M.idiv(sum, 20)) continue;
      const s = Conquest.prepare(f, c, t, squad, food, 0);
      used++;
      if (t.owner === g.player && !empty) { playerBattles.push(s); }
      else resolveAI(s, news);
      return used;
    }
    // 2. 征兵
    const weakList = offs.filter(o => !o.moved && o.troops < SG.maxTroops(o) * 0.7);
    const weak = weakList.length ? Seq.orderBy(weakList, o => o.troops)[0] : null;
    if (weak != null && c.gold > 220) { Commands.recruit(c, weak, Commands.recruitMax(c, weak)); used++; if (used >= 2) return used; }
    // 3. 搜索 / 登用
    const free = g.placeFor(f, c.id) ? Seq.first(g.freeFoundIn(c.id)) : null;
    if (free != null) { Commands.hire(free, gov, f, c.id); return used + 1; }
    if (SG.Random.value() < aiSearchP(c, f) && g.generals.some(x => x.city === c.id && x.hidden && SG.isFree(x))) {
      Commands.search(c, gov);
      if (Commands.searchFound != null) Commands.hire(Commands.searchFound, gov, f, c.id);
      return used + 1;
    }
    // 4. 开发
    if (c.gold > 160) {
      const k = c.land <= c.industry && c.land <= c.town ? DevKind.Land : c.industry <= c.town ? DevKind.Industry : DevKind.Town;
      Commands.develop(c, gov, k);
      used++;
    }
    // 5. 训练
    const lowList = offs.filter(o => o.troops > 0 && o.training < 70);
    const lowTrain = lowList.length ? Seq.orderBy(lowList, o => o.training)[0] : null;
    if (lowTrain != null && used < 2) { Commands.train(lowTrain); used++; }
    // 6. 后方武将调往前线
    if (threat(c, f) <= 0 && offs.length > 1) {
      // 路程 ≤ 2 的己方城（第二版 §4F：经由己方城池调动；电脑只看两步之内）
      const fronts = Commands.aiMoveTargets(c, f);
      const open = fronts.filter(n => g.roomIn(n) > 0), front = open.length ? Seq.orderByDesc(open, n => threat(n, f))[0] : null;
      if (front != null && threat(front, f) > 0) {
        const movers = offs.filter(o => !g.isRuler(o) && o.id !== c.governor);
        const mover = movers.length ? Seq.orderByDesc(movers, o => o.troops)[0] : null;
        if (mover != null) { Commands.move(mover, front); used++; }
      }
    }
    return Math.max(1, used);
  }


  // ====================================================================== 第五版：势力级的电脑 ==
  // 玩家意见「电脑太笨」。第三版的电脑逐城各自为政：每城每月至多补一名武将的兵、从不调粮调金、出征只看兵力比、
  // 得胜后倾巢入驻新城而老城空虚（一年里各城反复易手，天下兵力跌到二成，此后金堆成山也不再用）。
  // 现在每个势力每月做一次通盘规划，令牌按轻重缓急花：
  //   1 守  受威胁的城先补兵，不够就从后方 / 富余的前线调将；君主不留在守不住的城里
  //   2 攻  对每座可打的邻城估算「期望战果」（与自动结算同一条公式的期望值，含城防），按 城的价值 − 预计损失 取最好的一战；
  //         出征后老城仍须挡得住其余邻敌（留守），兵力分散在几座城时分几路先后攻打同一座城
  //   3 备  本月打不下的，选定下一个目标，在邻着它的城里集结：征兵、训练，把后方的将调上来
  //   4 人  登用在野、搜索隐士、赏赐忠诚低的武将
  //   5 粮  缺粮的城先从富余的城调粮，再不够才买；后方多出来的金送往前线
  //   6 政  余下的令牌开发（缺粮先垦田，其余重产业）
  //   7 交  腹背受敌时与次要的邻国结盟；一家独大（含玩家）时其余各家联手并优先打它；
  //         一两座城的小国向压得过自己的强邻纳贡求盟（事大；结盟不把对方锁得无仗可打）
  //   8 谋  拉拢邻敌里动摇的武将，拉不动的先离间（对玩家：全体电脑合计每月至多一次，简单难度不用）
  // 收官：家底厚（余金够重征全军）时不惜兵，对补不过来的对手轮番围攻（一战拿不下也打）；后方的将不限路程调上前线，
  //       俘来、登用来的空手将到前线补兵；已无仗可打而邻国只是「交好」时，强的一方不再受其约束（霸业；对玩家仍守约）。
  // 节奏：攻下一座有主的城后整顿几个月才再攻城（AI.rest，按难度 6 / 4 / 1）；城越多出征越要有把握（AI.sprawl）。
  //       全电脑对局实测（经典 16 局 × 25 年，寻常难度）：5 年后约 7 家、10 年后约 4.5 家、25 年后 2–3 家，年均 20 场攻城，
  //       兵力维持在带兵上限的 45–80 %（第四版：一年内 18 → 12 家后停滞，兵力常年两成）。
  // 电脑不作弊：同样的令牌、同样的指令与公式（Commands）、看不到隐士（搜索仍凭 aiSearchP 的概率）。
  // 性格（persona）：由君主的武力、人望与德得出的「胆」，决定留守的宽紧与出战的把握——董卓、曹操敢打，刘表、韩馥守成。
  // 难度（g.difficulty，随存档）：'easy' 从容 / 'normal' 寻常 / 'hard' 争霸——只调对玩家的手松手紧与扩张的快慢，公式不变。
  const AI = {
    breakDef: 0.6, breakAtk: 0.55,   // 自动结算：守方战力 < 攻方 × breakDef 城破；攻方 < 守方 × breakAtk 撤兵（打满 3 轮后）
    winRounds: 9,           // 期望战果：几轮之内分出胜负才出征（轮数越少把握越大、损失越小；随胆略 ±1）
    winRoundsMin: 5, sprawl: 8, sprawlEasy: 5,   // 每多 sprawl 座城，出征要求的把握加一档（轮数 −1，不低于 winRoundsMin）
    winRoundsPlayer: 6,     // 打玩家的城（战术战斗，胜负不由公式定）要更有把握
    holdK: 0.62,            // 出征后老城的守备 ≥ 其余邻敌最大出击战力 × holdK（随胆略浮动 ±0.15）
    maxWaves: 3,            // 分路攻打同一座城的路数上限
    minSquadTroops: 600,
    fillTo: 0.92,           // 征兵补到带兵上限的这个比例
    foodMonthsMin: 4,       // 城中存粮少于几个月军粮时调粮 / 买粮
    foodMonthsKeep: 10,     // 调粮 / 卖粮后至少留几个月
    rewardBelow: 62,        // 忠诚低于此的武将要赏
    trainBelow: 72,
    coalitionShare: 0.3,    // 某势力占全图城数达此比例且 ≥ 2 倍于己时，视为公敌
    lossDiv: 6000,          // 出征的价值里，每折损这么多兵扣 1 分（库里的金够把全军重征几遍时，按倍数放宽：兵是金换来的）
    siegeCities: 4,         // 围攻：城数 ≥ 对手的这么多倍、金又充裕时，明知一战拿不下也轮番攻打（对手补不过来）
    opening: { easy: 9, normal: 6, hard: 3 },   // 开局：这么多个月内群雄各自经营，只取空城，不攻有主的城（否则开局第一个月就有三家被灭，玩家还没动手天下已变）
    settle: 3,              // 安顿：开局这么多个月内电脑连空城也不取（玩家可以先手占邻近的空城；全电脑的测试局面里各家也因此晚三个月才接壤）
    grace: { easy: 24, normal: 12, hard: 3 },   // 对玩家的开局保护：这么多个月内电脑不进攻、不拉拢玩家（从容两年、寻常一年、争霸一季）；群雄之间照常相争，保护期满时邻国已经长大
    smallGrace: { easy: 12, normal: 12, hard: 6 },   // 小国保护（第五版）：玩家只有一座城时，开局保护再延长这么多个月（取下第二座城即按常规期限）——孔融、张杨这样的一城之主不至于在保护期满的当月被灭
    breather: { easy: 6, normal: 3, hard: 0 },   // 喘息：有一家攻打过玩家之后，这么多个月内各家都不再来攻（争霸不限）——否则小国在保护期满的当月被几家轮番攻灭，玩家无从应对
    rest: { easy: 6, normal: 4, hard: 1 },   // 整顿：攻下一座有主的城后，隔这么多个月才再攻城（空城与围攻不限）——一家一年至多拿下 12 / rest 座
    tributeCities: 2,       // 事大：城数不超过此的小国向压得过自己的强邻纳贡求盟
    plotP: 0.22,            // 拉拢：成功率不低于此才动手；否则先离间
    stats: { attacks: 0, wins: 0, recruits: 0, moves: 0, develops: 0, transports: 0, buys: 0, hires: 0, rewards: 0, allies: 0, persuades: 0, discords: 0, sieges: 0, tributes: 0, trains: 0 },
  };
  // 武将上次被电脑调动的月序（记在武将身上 aiMoved，随存档）——三个月内不再调动，免得各城的轻重一变就来回奔波
  function recentlyMoved(o) { return o.aiMoved !== undefined && G().monthIndex - o.aiMoved < 3; }
  function noteMoved(o) { o.aiMoved = G().monthIndex; }
  // 本月已有电脑对玩家用过计（合计每月至多一次；记在玩家势力上 aiPlot，随存档）
  function plottedThisMonth() { const g = G(); const pf = g.factions[g.player]; return !!pf && pf.aiPlot === g.monthIndex; }
  function notePlot() { const g = G(); const pf = g.factions[g.player]; if (pf) pf.aiPlot = g.monthIndex; }
  let IDX = null;   // 城编号 → 在城的本势力武将（一次遍历；局面改变后重建）
  function reindex() {
    const g = G(); const n = g.cities.length; const mi = g.monthIndex;
    const by = new Array(n);
    for (let i = 0; i < n; i++) by[i] = [];
    for (const x of g.generals) {
      if (x.dead || x.faction < 0) continue;
      if ((x.away && x.away.until > mi) || (x.injury && x.injury.away && x.injury.until > mi)) continue;
      const c = g.cities[x.city];
      if (c && c.owner === x.faction) by[x.city].push(x);
    }
    IDX = by;
  }
  function offs(c) { return IDX[c.id]; }
  // 霸业：势力 f 已无仗可打（邻国不是盟友就是交好）而自己不弱于邻国时，不再受「交好 / 盟约不相攻」的约束（对玩家仍守约；
  // 正式同盟也守到期满）。出征时 ENGAGEMENT 的攻城钩子照常按背约结算（德、声望）。否则天下只剩两三家时会永远和下去。
  let ambit = -1;
  function peaceful(o, f) { return noAttack(o, f) && !(ambit === f && o !== G().player); }
  function hostile(o, f) { const g = G(); return o >= 0 && o !== f && !g.allied(o, f) && !peaceful(o, f); }
  function cityDefK(c) { return 1 + SG.cityDefense(c) / 200; }
  // o 除了 except 之外是否还有可打的邻居（敌国或空城）——结盟不该把一方锁得无仗可打
  function hasOtherFoe(o, except) {
    const g = G();
    for (const c of g.citiesOf(o)) for (const j of c.links) { const w = g.cities[j].owner; if (w !== o && w !== except && (w < 0 || hostile(w, o))) return true; }
    return false;
  }
  function discordChance(a, t) { return SG.Econ && SG.Econ.discordP ? SG.Econ.discordP(a, t) : M.clamp(0.4 + (a.intel - t.intel) / 100, 0.1, 0.9); }
  function troopsAt(c) { let s = 0; for (const o of offs(c)) s += o.troops; return s; }
  // 一座城一次出征拿得出的战力（至多 MaxSortieGenerals 人）
  function strike(c) {
    const ps = [];
    for (const o of offs(c)) if (o.troops > 0) ps.push(powerOf(o, { siege: true }));
    ps.sort((a, b) => b - a);
    let s = 0;
    for (let i = 0; i < ps.length && i < Balance.MaxSortieGenerals; i++) s += ps[i];
    return s;
  }
  // 守城战力：出战的守将（君主优先，其余按兵力，至多 MaxSortieGenerals 人；与 pickDefenders 相同）× 城防；skip = 不在城的武将（Set）
  function defenders(c, skip) {
    const g = G();
    const list = skip ? offs(c).filter(o => !skip.has(o)) : offs(c).slice();
    list.sort((a, b) => (g.isRuler(b) ? 99999 : b.troops) - (g.isRuler(a) ? 99999 : a.troops));
    return list.slice(0, Balance.MaxSortieGenerals);
  }
  function garrison(c, skip) { let s = 0; for (const o of defenders(c, skip)) s += powerOf(o); return s * cityDefK(c); }
  // 邻敌一次出击的最大战力（except：不计这座城——正要去打的目标）
  function danger(c, f, except) {
    const g = G(); let d = 0;
    for (const j of c.links) {
      const n = g.cities[j];
      if (n === except || !hostile(n.owner, f)) continue;
      const s = strike(n);
      if (s > d) d = s;
    }
    return d;
  }
  // 自动结算（Conquest.autoResolve）的期望值：pd 已含城防。→ { win, margin = 战后 守 / 攻, a, d = 双方剩余比例 }
  function expect(pa, pd) {
    if (!(pd > 1)) return { win: true, rounds: 0, a: 1, d: 0 };
    if (!(pa > 1)) return { win: false, rounds: 0, a: 0, d: 1 };
    let a = pa, d = pd, r = 0;
    for (; r < 12; r++) {
      const ra = a / (a + d);
      const nd = d * (1 - 0.32 * ra), na = a * (1 - 0.32 * (1 - ra));
      a = na; d = nd;
      if (a <= 1 || d <= 1) { r++; break; }
      if (r >= 2 && (d < a * AI.breakDef || a < d * AI.breakAtk)) { r++; break; }
    }
    return { win: d < a * 0.6, rounds: r, a: a / pa, d: d / pd };
  }
  // 君主的性格：胆 0.2–0.95
  function persona(f) {
    const g = G(); const fa = g.factions[f]; const r = g.generals[fa.ruler];
    const bold = M.clamp(0.25 + (r ? r.war : 60) / 250 + fa.fame / 250 - fa.virtue / 500, 0.2, 0.95);
    // 尾大不掉：城越多，越要有十足把握才出征（战线长、要守的多）——给后起的势力（和玩家）留出追赶的时间；困难难度不设此限
    const d = diff(), over = d === 'hard' ? 0 : Math.floor(g.cityCount(f) / (d === 'easy' ? AI.sprawlEasy : AI.sprawl));
    return { bold, holdK: AI.holdK + (0.6 - bold) * 0.3, rounds: Math.max(AI.winRoundsMin, AI.winRounds + (bold > 0.72 ? 1 : bold < 0.5 ? -1 : 0) - over) };
  }
  function cityWorth(c) { return (c.land + c.industry * 1.5 + c.town) / 700; }
  // 难度（g.difficulty：'easy' | 'normal' | 'hard'；缺省 normal）
  function diff() { const g = G(); return g.difficulty === 'easy' || g.difficulty === 'hard' ? g.difficulty : 'normal'; }
  function graceMonths() {
    if (SG.Growth && SG.Growth.grace && SG.Growth.on()) return SG.Growth.grace();   // 治世：按开局的难易
    const v = AI.grace[diff()], g = G();
    let m = v === undefined ? Balance.PlayerGraceMonths : v;
    if (g && g.player >= 0 && g.cityCount(g.player) <= 1) m += AI.smallGrace[diff()] || 0;
    return m;
  }
  // 开局保护还剩几个月（0 = 已过）；界面提示用
  function graceLeft() { const g = G(); if (!g || g.player < 0) return 0; return Math.max(0, ScenarioData.StartYear * 12 + ScenarioData.StartMonth + graceMonths() - g.monthIndex); }

  // 从 S 出征 T 的人选（按战力；君主在有别人可派时不出城；至少留一人；留守须挡得住其余邻敌）→ 武将数组或 null
  function squadFor(f, S, T, P, gone) {
    const g = G();
    const all = offs(S);
    const avail = all.filter(o => !o.moved && o.troops > AI.minSquadTroops && !(gone && gone.has(o))).sort((a, b) => powerOf(b) - powerOf(a));
    if (!avail.length) return null;
    const loneRuler = g.scenario === 'world' && all.length === 1;
    const squad = [];
    for (const o of avail) {
      if (squad.length >= Balance.MaxSortieGenerals) break;
      if (g.isRuler(o) && (avail.length > 1 || loneRuler)) continue;
      squad.push(o);
    }
    const out = new Set(gone || []);
    for (const o of squad) out.add(o);
    if (out.size === all.length && squad.length > 1) { out.delete(squad.pop()); }
    else if (out.size === all.length && gone && gone.size) return null;
    const dg = danger(S, f, T);
    if (dg > 0) {
      const need = dg * P.holdK;
      while (squad.length > 0 && garrison(S, out) < need) out.delete(squad.pop());
    }
    return squad.length ? squad : null;
  }

  // 一座目标城的作战方案：从各邻城分路进攻（最强的一路在前），逐路按期望结算，直到拿下或无路可派
  // → { T, waves: [{ S, squad, pa }], win, value, loss } 或 null
  function planTarget(f, T, sources, P, leader) {
    const g = G();
    const vsPlayer = T.owner === g.player;
    const empty = T.owner < 0 || troopsAt(T) === 0;
    const waves = [];
    for (const S of sources) {
      // 一座城可以先后派出几路（每路至多 MaxSortieGenerals 人）：兵集结在一座城里时照样能轮番攻打
      const gone = new Set();
      for (let k = 0; k < (empty || vsPlayer ? 1 : 2); k++) {
        const squad = squadFor(f, S, T, P, gone);
        if (!squad) break;
        let pa = 0, tr = 0;
        for (const o of squad) { pa += powerOf(o); tr += o.troops; gone.add(o); }
        waves.push({ S, squad, pa, tr });
      }
    }
    if (!waves.length) return null;
    waves.sort((a, b) => b.pa - a.pa);
    let worth = cityWorth(T) + 0.6;
    const own = T.links.filter(j => g.cities[j].owner === f).length;
    let newFoes = 0, foeStrike = 0;
    for (const j of T.links) { const n = g.cities[j]; if (n.owner !== T.owner && hostile(n.owner, f)) { newFoes++; foeStrike = Math.max(foeStrike, strike(n)); } }
    worth += 0.25 * own - 0.15 * newFoes;
    if (T.owner >= 0 && g.cityCount(T.owner) === 1) worth += 1.5;            // 灭国：俘虏可登用
    if (leader >= 0 && T.owner === leader) worth += 1.0;                      // 公敌
    worth /= 1 + Math.max(-0.5, aiTargetK(f, T));
    if (empty) {
      const w = waves[0];
      // 空城只派一人，但要挑守得住的：邻敌越强，越要派兵多的
      const one = w.squad.slice(0, 1);
      return { T, waves: [{ S: w.S, squad: one, pa: powerOf(one[0]), tr: one[0].troops }], win: true, value: worth + 1.2, loss: 0, empty: true };
    }
    const need = Math.max(3, Math.round((vsPlayer ? AI.winRoundsPlayer + (diff() === 'hard' ? 1 : diff() === 'easy' ? -1 : 0) : P.rounds) / (1 + Math.max(0, needK(f, T)))));
    // 守方的全部武将（一路只对上前 MaxSortieGenerals 人，下一路对上剩下兵最多的）
    const dk = cityDefK(T);
    const defs = offs(T).map(o => ({ t: o.troops, k: o.troops > 0 ? powerOf(o) / o.troops : 0, ruler: g.isRuler(o) }));
    let loss = 0, kill = 0, used = [], siege = 0;
    const lossDiv = P.lossDiv || AI.lossDiv;
    const maxW = vsPlayer ? 1 : AI.maxWaves;
    for (let i = 0; i < waves.length && i < maxW; i++) {
      const w = waves[i];
      defs.sort((a, b) => (b.ruler ? 99999 : b.t) - (a.ruler ? 99999 : a.t));
      const top = defs.slice(0, Balance.MaxSortieGenerals);
      let pd = 0;
      for (const d of top) pd += d.t * d.k;
      pd *= dk;
      const e = expect(w.pa, pd);
      used.push(w);
      loss += w.tr * (1 - e.a);
      for (const d of top) kill += d.t * (1 - e.d);
      if (i === 0) siege = kill / 14000 - loss / lossDiv;   // 只打头一路的得失（围攻用）
      if (e.win && e.rounds <= need) {
        // 拿下之后守得住吗：入城的残部 × 城防 对 新邻敌的最大出击
        const hold = w.pa * e.a * dk;
        let value = worth - loss / lossDiv + kill / 14000;
        if (foeStrike > 0 && hold < foeStrike * 0.5) value -= 0.8;
        return { T, waves: used, win: true, value, loss, rounds: e.rounds, pf: Seq.sum(used, x => x.pa), pt: Seq.sum(used, x => x.tr), pd: garrison(T) };
      }
      for (const d of top) d.t *= e.d;
    }
    return { T, waves: used, win: false, value: 0, loss, siege, pa: waves[0].pa, pf: Seq.sum(used, x => x.pa), pt: Seq.sum(used, x => x.tr), pd: garrison(T) };
  }

  function planFaction(f, playerBattles, news) {
    const g = G(), GW = SG.Growth && SG.Growth.hands && SG.Growth.on() ? SG.Growth : null;   // 治世：官职与建筑先办，军令 = 旧数 + 1，不超过还没行动的武将
    if (GW && SG.GrowthAI) SG.GrowthAI.month(f);
    let tokens = GW ? Math.min(g.tokensFor(f) + 1, GW.hands(f).length) : g.tokensFor(f);
    if (tokens <= 0) return;
    const St = AI.stats;
    const fa = g.factions[f];
    const P = persona(f);
    const AIB = SG.AIBudget;
    const AB = Balance.AIBudget || { ReserveBase: 150, ReservePerOfficer: 8 };
    reindex();
    let my = g.citiesOf(f);
    if (!my.length) return;
    const nCities = my.length;
    // ---- 钱：每城留一份保留金；自由支出（官爵、装备、营建、节庆）的钱袋不动 ----
    const reserveOf = c => AB.ReserveBase + AB.ReservePerOfficer * offs(c).length;
    let spare = -(AIB && AIB.purseOf ? AIB.purseOf(f) || 0 : 0);
    const pool = !!(SG.Growth && SG.Growth.on());   // 一国一库：金粮不必调运
    if (pool) spare += SG.goldOf(f);
    for (const c of my) spare += (pool ? 0 : c.gold) - reserveOf(c);
    const canPay = (c, amt) => amt > 0 && c.gold - amt >= reserveOf(c) && spare >= amt;
    const room = c => Math.floor(Math.max(0, Math.min(c.gold - reserveOf(c), spare)));
    // 家底：库里的余金够把全军重征几遍（0–3）。越富越不惜兵——兵折了能补，城打下来是长久的
    let wealth = 0;
    { let cap = 0; for (const c of my) for (const o of offs(c)) cap += SG.maxTroops(o); wealth = M.clamp(Math.max(0, spare) * Balance.TroopsPerGold / Math.max(1, cap), 0, 3); }
    P.lossDiv = AI.lossDiv * (1 + 2 * wealth);
    const refillK = wealth >= 0.25 ? 1 : wealth * 4;
    // 围攻的条件：金够重征全军一遍以上，且城数 ≥ 对手 siegeCities 倍；或金够两遍、城与兵都明显多于对手（两强相持时由富的一方耗）
    let myTroops = 0; for (const c of my) myTroops += troopsAt(c);
    const facTroops = o => { let t = 0; for (const c of g.citiesOf(o)) t += troopsAt(c); return t; };
    const outmatch = o => o >= 0 && wealth >= 1 && (nCities >= AI.siegeCities * Math.max(1, g.cityCount(o)) || (wealth >= 2 && nCities >= 1.25 * g.cityCount(o) && myTroops >= 1.2 * facTroops(o)));
    // ---- 公敌：一家独大时（含玩家），其余各家优先打它、彼此结盟 ----
    let leader = -1;
    {
      const total = g.cities.length; let best = 0;
      for (const x of g.factions) { if (!x.alive || x.id === f) continue; const n = g.cityCount(x.id); if (n > best) { best = n; leader = x.id; } }
      if (!(best >= total * AI.coalitionShare && best >= nCities * 2)) leader = -1;
    }
    const grace = g.monthIndex < ScenarioData.StartYear * 12 + ScenarioData.StartMonth + graceMonths();
    const settling = g.monthIndex < ScenarioData.StartYear * 12 + ScenarioData.StartMonth + AI.settle;   // 安顿：空城也不取
    const pfac = g.factions[g.player];
    const breathing = !!pfac && pfac.aiHit !== undefined && g.monthIndex - pfac.aiHit < (AI.breather[diff()] || 0);   // 喘息：刚有人攻打过玩家
    // 霸业（见 hostile）：没有任何可打的邻居，而交好的邻国里有不比自己强的
    ambit = -1;
    {
      let any = false, soft = false;
      for (const c of my) for (const j of c.links) {
        const o = g.cities[j].owner;
        if (o === f) continue;
        if (o < 0 || hostile(o, f)) { any = true; break; }
        if (o !== g.player && !g.allied(o, f) && g.cityCount(o) <= nCities) soft = true;
      }
      if (!any && soft) ambit = f;
    }
    const canTarget = n => n.owner !== f && !(settling && n.owner < 0) && !(n.owner >= 0 && g.allied(n.owner, f)) && !((grace || breathing) && n.owner >= 0 && n.owner === g.player) && !(n.owner >= 0 && peaceful(n.owner, f)) && !cityProtected(n, f) && !(ambit === f && n.owner >= 0 && g.cityCount(n.owner) > nCities);
    const isFront = c => c.links.some(j => hostile(g.cities[j].owner, f));
    const econKeep = nCities >= 3 ? 1 + M.idiv(tokens, 4) : tokens >= 3 ? 1 : 0;   // 留给内政的令牌
    let milTokens = tokens - econKeep;
    const spend = mil => { tokens--; if (mil) milTokens--; };
    const facFood = () => { let fd = pool ? SG.foodOf(f) : 0, tr = 0; for (const c of my) { if (!pool) fd += c.food; tr += troopsAt(c); } return fd / Math.max(1, tr / Balance.TroopsPerFood); };

    // 给 c 全城征兵（一枚令牌；Commands.recruitCity：先补武力高的，花到保留金为止）→ 是否补了
    const recruitAt = c => {
      if (!offs(c).some(o => o.troops < SG.maxTroops(o) * AI.fillTo)) return false;
      const budget = room(c);
      if (budget < 60) return false;
      const r = Commands.recruitCity(c, budget);
      if (!(r.troops > 0)) return false;
      spare -= r.cost;
      St.recruits++;
      return true;
    };
    // 从别的城调一名武将到 to（不动君主；调出后那座城仍须守得住）→ 是否调了
    //   urgent：救急，只看 4 步之内的城；否则不限路程（后方再远也该上前线——原先只看 4 步，天下将定时大半武将闲在后方）
    //   后方城至少留一人，留理政最好的（开发靠他）；前线城不动太守
    const reinforce = (to, onlyRear, urgent) => {
      if (g.roomIn(to) <= 0) return false;   // 住满了
      let best = null, bp = 0;
      for (const r of g.routesFrom(to, f)) {
        const c = r.city;
        if (urgent && r.hops > 4) break;
        const fr = isFront(c);
        if (onlyRear && fr) continue;
        const list = offs(c);
        if (list.length <= 1) continue;
        const dg = fr ? danger(c, f) : 0;
        let keep = null;   // 后方：留下理政最好的一人
        if (!fr) for (const o of list) if (!keep || o.pol > keep.pol) keep = o;
        for (const o of list) {
          if (o.moved || g.isRuler(o) || o === keep || (fr && o.id === c.governor)) continue;
          if (!urgent && recentlyMoved(o)) continue;
          if (fr && garrison(c, new Set([o])) < dg * (P.holdK + 0.25)) continue;
          // 没兵的将按「到了前线补满后」的战力折算（库里有金才算）：俘来、登用来的将不能永远空着手闲在后方
          const full = SG.maxTroops(o), pw = o.troops >= full * 0.5 ? powerOf(o) : powerOf(o) + (full * 0.6 - o.troops) * refillK * (0.55 + o.war / 220);
          const p = pw / (1 + Math.min(r.hops, 8) * 0.08);
          if (p < 300) continue;
          if (p > bp) { bp = p; best = o; }
        }
      }
      if (!best) return false;
      Commands.move(best, to);
      noteMoved(best);
      St.moves++;
      reindex();
      return true;
    };

    // ---- 0 外交：腹背受敌或有公敌时，向次要的邻国求盟（每 4 个月考虑一次）----
    if (tokens > 1 && (g.monthIndex + f) % 4 === 0) {
      const foes = new Map();   // 邻国 → 它压在我边境上的战力
      let mine = 0;
      for (const c of my) {
        mine += strike(c);
        for (const j of c.links) { const n = g.cities[j]; if (hostile(n.owner, f)) foes.set(n.owner, (foes.get(n.owner) || 0) + strike(n)); }
      }
      if (foes.size >= 2 || (leader >= 0 && foes.size >= 1)) {
        let sum = 0; for (const v of foes.values()) sum += v;
        if (sum > mine * 0.9 || leader >= 0) {
          // 与最强的非公敌邻国结盟（它若是玩家则不主动求盟：玩家自己来谈）
          let pick = -1, pv = 0;
          for (const [o, v] of foes) if (o !== leader && o !== g.player && v > pv && hasOtherFoe(o, f)) { pv = v; pick = o; }
          if (pick >= 0 && foes.size >= 2) {
            const from = my.slice().sort((a, b) => b.gold - a.gold)[0];
            const gift = Math.min(Balance.AllianceGift, room(from));
            if (gift >= 100) {
              const before = from.gold;
              Commands.ally(from, f, pick, gift, null);
              spare -= before - from.gold;
              St.allies++; spend(false);
            }
          }
        }
      }
    }

    // ---- 0b 事大：一两座城的小国，邻着压得过自己的大国时纳贡求盟（盟约只剩两个月时提前续；不找玩家——玩家自己来谈）----
    // 每月至多向两家纳贡（四面皆强邻的城邦要同时稳住两头；本月被拒的不再求）
    for (let rep = 0, asked = []; rep < 2 && tokens > 0 && nCities <= AI.tributeCities; rep++) {
      let big = -1, bk = 0, from = null;
      const nf = g.factions.length;
      for (const c of my) {
        const ga = Math.max(1, garrison(c));
        for (const j of c.links) {
          const n = g.cities[j], o = n.owner;
          if (o < 0 || o === f || o === g.player || asked.indexOf(o) >= 0 || noAttack(o, f) || g.cityCount(o) <= nCities || !hasOtherFoe(o, f)) continue;
          const until = g.alliance[o * nf + f] || 0;
          if (until - g.monthIndex > 2 || (g.allied(o, f) && until <= g.monthIndex)) continue;   // 盟约还长，或另有盟约（ENGAGEMENT）
          const k = strike(n) / ga;
          if (k > 0.9 && k > bk) { bk = k; big = o; from = c; }
        }
      }
      if (big < 0) break;
      asked.push(big);
      const gift = Math.min(Balance.AllianceGift, Math.floor(Math.max(0, from.gold - 50)));
      if (gift < 50) break;
      Commands.ally(from, f, big, gift, null); St.allies++; St.tributes++; spend(false);
    }

    // ---- 1 守：受威胁的城（邻敌一次出击压得过守备）先补兵，再调援军；君主不留在守不住的前线 ----
    {
      const hot = [];
      for (const c of my) { const dg = danger(c, f); if (dg <= 0) continue; const ga = garrison(c); if (ga < dg * 0.95) hot.push({ c, k: dg / Math.max(1, ga), dg }); }
      hot.sort((a, b) => b.k * cityWorth(b.c) - a.k * cityWorth(a.c));
      for (const h of hot) {
        let n = 0;
        while (milTokens > 0 && n < 3 && garrison(h.c) < h.dg * 0.95) {
          if (recruitAt(h.c)) { spend(true); n++; continue; }
          if (reinforce(h.c, false, true)) { spend(true); n++; continue; }
          break;
        }
        // 君主：城守不住（守备不及来敌一半）而别处有更安全的己方城时移驾
        const ruler = g.ruler(f);
        if (tokens > 0 && ruler.city === h.c.id && !ruler.moved && nCities > 1 && garrison(h.c) < h.dg * 0.5) {
          let safe = null, sv = 0;
          for (const r of g.routesFrom(h.c, f)) { if (g.roomIn(r.city) <= 0) continue; const dg2 = danger(r.city, f); const v = dg2 <= 0 ? 9 : garrison(r.city) / dg2; if (v > sv && v > 1) { sv = v; safe = r.city; } }
          if (safe && offs(h.c).length > 1) { Commands.move(ruler, safe); St.moves++; reindex(); spend(true); }
        }
      }
    }

    // ---- 2 攻：取 价值 − 损失 最好的一战；打完重排（上一战的结果会改变局面）----
    const war = GW && SG.GrowthAI && SG.GrowthAI.war ? SG.GrowthAI.war(f, news) : null;   // 治世：有没有兴兵之念（js/growth-war.js）
    let objective = null;   // 本月打不下的最好目标（下一步在它旁边集结）
    let attackedPlayer = false, attacks = 0, sieges = 0;
    const maxSieges = Math.max(1, milTokens >> 1);   // 围攻至多用一半军令，余下的留给征兵
    for (let guard = 0; guard < 8 && tokens > 0; guard++) {
      if (milTokens <= 0 && attacks > 0) break;
      my = g.citiesOf(f);
      const targets = new Map();   // 目标城 → 可出兵的己方邻城
      for (const c of my) for (const j of c.links) { const n = g.cities[j]; if (canTarget(n)) { if (!targets.has(n)) targets.set(n, []); targets.get(n).push(c); } }
      let best = null, bestSiege = null; objective = null;
      const foodOk = facFood() > 3;
      const opening = g.monthIndex < ScenarioData.StartYear * 12 + ScenarioData.StartMonth + (AI.opening[diff()] || 0);   // 开局：只取空城
      const resting = opening || (fa.aiWon !== undefined && g.monthIndex - fa.aiWon < AI.rest[diff()]) || (war && !war.go);   // 整顿中：只取空城
      for (const [T, sources] of targets) {
        if (T.owner === g.player && attackedPlayer) continue;
        const op = planTarget(f, T, sources, P, leader);
        if (!op) continue;
        if (war && !op.empty && !resting && !war.may(T, op)) { if (!objective) objective = { T, S: op.waves[0].S, k: 0 }; continue; }
        if (op.win) { if (resting && !op.empty) { if (!objective) objective = { T, S: op.waves[0].S, k: 0 }; continue; } if (op.value > 0.35 && (!best || op.value > best.value)) best = op; }
        else if (op.pd > 0) {
          const k = op.pa / op.pd * (cityWorth(T) + 0.6); if (!objective || k > objective.k) objective = { T, S: op.waves[0].S, k };
          if (op.siege > 0.05 && !opening && outmatch(T.owner) && (!bestSiege || op.siege > bestSiege.siege)) bestSiege = op;
        }
      }
      // 围攻：没有拿得下的城，但家大业大、对手补不过来——轮番攻打，耗到城破
      if (!best && bestSiege && sieges < maxSieges && foodOk) { best = bestSiege; best.waves = best.waves.slice(0, 1); sieges++; St.sieges++; }
      if (war && war.mass && targets.has(war.mass)) { const l = targets.get(war.mass); objective = { T: war.mass, S: l.slice().sort((a, b) => strike(b) - strike(a))[0], k: 0 }; }
      if (!best || (!foodOk && !best.empty)) break;
      if (war && !best.empty && !war.aim(best.T, best)) { objective = { T: best.T, S: best.waves[0].S, k: 0 }; continue; }   // 要打玩家：先集结，有探马来报
      const w = best.waves[0];
      let sum = 0; for (const o of w.squad) sum += o.troops;
      const food = Math.min(M.idiv(w.S.food, 2), M.idiv(sum, 8) + 200);
      if (!best.empty && food < M.idiv(sum, 20)) { objective = objective || { T: best.T, S: w.S, k: 0 }; break; }
      const s = Conquest.prepare(f, w.S, best.T, w.squad, food, 0);
      spend(true); attacks++; St.attacks++;
      if (best.T.owner === g.player && !best.empty) { playerBattles.push(s); attackedPlayer = true; fa.aiWon = g.monthIndex; if (pfac) pfac.aiHit = g.monthIndex; }
      else { const had = s.def.length > 0; resolveAI(s, news); if (s.attackerWon) { St.wins++; if (had) fa.aiWon = g.monthIndex; } }
      if (!g.factions[f].alive) return;
      reindex();
    }
    my = g.citiesOf(f);
    if (!my.length) return;

    // ---- 3 备：前线与集结城征兵（先集结城，再按来敌的大小）----
    {
      const order = [];
      for (const c of my) { const dg = danger(c, f); if (dg > 0 || (objective && objective.S === c)) order.push({ c, k: (objective && objective.S === c ? 1e9 : 0) + dg }); }
      order.sort((a, b) => b.k - a.k);
      const fm = facFood();
      for (const x of order) {
        while (milTokens > 0 && fm > 5 && recruitAt(x.c)) spend(true);
        if (milTokens <= 0) break;
      }
      // 前线缺金而后方有余：送金（每月 1–3 趟：税收各归各城，前线的金花得快，后方的金用不上）
      if (order.length) {
        const lack = c => { let n = 0; for (const o of offs(c)) n += Math.max(0, SG.maxTroops(o) * AI.fillTo - o.troops); return Math.ceil(n / Balance.TroopsPerGold); };   // 补满还差多少金
        const maxSend = pool ? 0 : nCities >= 8 ? 3 : nCities >= 4 ? 2 : 1;
        const got = new Set();
        for (let n = 0; n < maxSend && tokens > 1; n++) {
          const poor = order.find(x => !got.has(x.c) && lack(x.c) > 100 && x.c.gold - reserveOf(x.c) < lack(x.c) * 0.6);
          if (!poor) break;
          got.add(poor.c);
          const want = lack(poor.c) - Math.max(0, poor.c.gold - reserveOf(poor.c));
          let rich = null, rv = 0;
          for (const r of g.routesFrom(poor.c, f)) { const c = r.city; const v = c.gold - reserveOf(c) - (isFront(c) ? lack(c) : 0) - 60; if (v > rv) { rv = v; rich = c; } }
          if (!(rich && rv >= 100)) continue;
          Commands.transport(rich, poor.c, Math.floor(Math.min(rv, want + 150)), 0); St.transports++; spend(false);
        }
      }
    }

    // ---- 4 调：后方的将上前线（集结城优先，其次守备最吃紧的前线）；每月至多调 2–4 人 ----
    {
      let moves = 0;
      const maxMoves = Math.max(1, Math.min(4, M.idiv(nCities, 2)));
      const fronts = my.filter(isFront);
      if (fronts.length && (fronts.length < my.length || objective)) {
        const want = c => { const dg = danger(c, f); return (objective && objective.S === c ? 4 : 0) + dg / Math.max(1, garrison(c)); };
        fronts.sort((a, b) => want(b) - want(a));
        for (const to of fronts) {
          while (tokens > 0 && moves < maxMoves && reinforce(to, !(objective && objective.S === to))) { spend(milTokens > 0); moves++; }
          if (tokens <= 0 || moves >= maxMoves) break;
        }
      }
    }

    // ---- 5 人：登用在野、赏赐、搜索 ----
    for (const c of my) {
      if (tokens <= 0) break;
      const list = offs(c);
      if (!list.length) continue;
      if (GW && !list.some(o => !o.moved)) continue;
      const gov = GW ? list.filter(o => !o.moved).sort((a, b) => (GW.job(a) === 'gen' ? 0 : 1) - (GW.job(b) === 'gen' ? 0 : 1) || b.intel - a.intel)[0] : c.governor >= 0 && list.some(o => o.id === c.governor) ? g.generals[c.governor] : list[0];
      const free = g.placeFor(f, c.id) ? Seq.first(g.freeFoundIn(c.id)) : null;
      if (free != null) { const tk = x => x.intel + (SG.Traits && SG.Traits.has(x, '辩才') ? 15 : 0); const best = list.filter(o => !GW || !o.moved).sort((a, b) => tk(b) - tk(a))[0]; if (Commands.hire(free, best, f, c.id)) { St.hires++; reindex(); } spend(false); continue; }
      const low = list.filter(o => !g.isRuler(o) && o.loyalty < AI.rewardBelow).sort((a, b) => a.loyalty - b.loyalty)[0];
      if (low && canPay(c, Balance.RewardGold) && (low.loyalty < 45 + (SG.Tension && SG.Tension.rewardBoost ? SG.Tension.rewardBoost(c) : 0) || low.war + low.intel + low.pol >= 170)) { Commands.reward(c, low); spare -= Balance.RewardGold; St.rewards++; spend(false); continue; }
      if (SG.Random.value() < aiSearchP(c, f) && g.generals.some(x => x.city === c.id && x.hidden && SG.isFree(x))) {
        Commands.search(c, gov);
        if (Commands.searchFound != null) { if (Commands.hire(Commands.searchFound, gov, f, c.id)) { St.hires++; reindex(); } }
        spend(false);
      }
    }

    // ---- 5b 谋：拉拢邻敌里动摇的武将，拉不动的先离间（每月 1–2 次；对玩家：全体电脑合计每月至多一次，简单难度不用）----
    {
      let plots = 0;
      const maxPlots = tokens >= 6 ? 2 : 1;
      for (const c of my) {
        if (tokens <= 1 || plots >= maxPlots) break;
        if (!isFront(c)) continue;
        let agent = null;
        for (const o of offs(c)) if (!o.moved && o.intel >= 70 && (!agent || o.intel > agent.intel)) agent = o;
        if (!agent) continue;
        let pt = null, pv = 0, dt = null, dv = 0;
        for (const j of c.links) {
          const n = g.cities[j];
          if (!hostile(n.owner, f)) continue;
          if (n.owner === g.player && (grace || diff() === 'easy' || plottedThisMonth())) continue;
          for (const x of g.officersIn(n)) {
            if (g.isRuler(x)) continue;
            const worth = 0.5 + powerOf(x) / 4000 + (x.intel + x.pol) / 400;
            const p = Commands.persuadeChance(agent, x, f);
            if (p >= AI.plotP && p * worth > pv && g.placeFor(f, agent.city)) { pv = p * worth; pt = x; }
            if (x.loyalty > 45 && x.loyalty < 92) { const dp = discordChance(agent, x); if (dp >= 0.45 && dp * worth > dv) { dv = dp * worth; dt = x; } }
          }
        }
        const target = pt || dt;
        if (!target) continue;
        const from = target.faction, vsP = from === g.player, an = g.factions[f].name;
        if (vsP) notePlot();
        agent.moved = true;
        if (pt) {
          const tc = g.cities[target.city];
          Commands.persuade(agent, target, f);
          St.persuades++;
          if (target.faction === f) {
            const gave = tc.owner === f;
            if (vsP) news.push(`${target.name}被${an}的${agent.name}拉拢，${gave ? '献出' + tc.name : '率部'}投敌！`);
            g.addLog(`${target.name}${gave ? '献' + tc.name : ''}投奔了${an}。`);
            if (!g.factions[f].alive) return;
            reindex(); my = g.citiesOf(f);
          } else if (vsP) news.push(`${an}的${agent.name}前来拉拢${target.name}，被严词拒绝。`);
        } else {
          const before = target.loyalty;
          Commands.discord(agent, target);
          St.discords++;
          if (vsP) news.push(target.loyalty < before ? `${an}的${agent.name}施离间计，${target.name}的忠诚下降了 ${before - target.loyalty}（现为 ${target.loyalty}）。` : `${target.name}识破了${an}军${agent.name}的离间之计。`);
        }
        spend(false); plots++;
      }
    }

    // ---- 6 粮：缺粮的城先调后买；粮多金少时卖一些 ----
    for (const c of pool ? my.slice(0, 1) : my) {
      if (tokens <= 0) break;
      const eat = Math.max(1, (pool ? Seq.sum(my, troopsAt) : troopsAt(c)) / Balance.TroopsPerFood);
      if (c.food / eat >= AI.foodMonthsMin) continue;
      let donor = null, dv = 0;
      if (!pool) for (const r of g.routesFrom(c, f)) { const d = r.city; const e2 = Math.max(1, troopsAt(d) / Balance.TroopsPerFood); const v = d.food - e2 * AI.foodMonthsKeep; if (v > dv) { dv = v; donor = d; } }
      const needFood = Math.ceil(eat * 8);
      if (donor && dv >= needFood * 0.5) { Commands.transport(donor, c, 0, Math.min(dv, needFood * 2)); St.transports++; spend(false); continue; }
      const gold = Math.min(room(c), Math.ceil(needFood * Commands.buyPrice(c) / 100));
      if (gold >= 40) { Commands.buyFood(c, gold); spare -= gold; St.buys++; spend(false); }
    }

    // ---- 7 政：训练前线、开发（缺粮先垦田；其余取最低的一项，产业略优先）----
    {
      const fm = facFood();
      const order = my.map(c => {
        const list = offs(c);
        let pol = 0, who = null;
        for (const o of list) if (o.pol > pol && !(GW && (o.moved || GW.job(o) !== 'gen'))) { pol = o.pol; who = o; }
        return { c, who, pol, front: isFront(c) };
      }).filter(x => x.who).sort((a, b) => (b.pol + (b.front ? 0 : 15)) - (a.pol + (a.front ? 0 : 15)));
      let guard = 0;
      while (tokens > 0 && guard++ < 24) {
        let did = false;
        for (const x of order) {
          if (tokens <= 0) break;
          const c = x.c;
          // 前线：有令牌先练兵
          if (x.front && (guard === 1)) {
            if (offs(c).some(o => o.troops > 800 && o.training < AI.trainBelow) && !(GW && !offs(c).some(o => !o.moved))) { Commands.trainCity(c); St.trains++; spend(false); did = true; continue; }
          }
          if (!canPay(c, Balance.DevelopCost) || (GW && (!x.who || x.who.moved))) continue;
          const cap = Balance.StatMax;
          let k;
          if (fm < 14 && c.land < cap) k = DevKind.Land;
          else {
            // 第七版特技：屯田的人偏开农业、商才的人偏开商业与城市（效果 +20–25%，值得多倾斜一点）
            const TR = SG.Traits, fa = TR && TR.has(x.who, '屯田') ? 0.8 : 1, fb = TR && TR.has(x.who, '商才') ? 0.85 : 1;
            const a = c.land >= cap ? 9e9 : c.land * 1.05 * fa, b = c.industry >= cap ? 9e9 : c.industry * 0.9 * fb, t = c.town >= cap ? 9e9 : c.town * 1.1 * fb;
            if (Math.min(a, b, t) >= 9e9) continue;
            k = b <= a && b <= t ? DevKind.Industry : a <= t ? DevKind.Land : DevKind.Town;
          }
          Commands.develop(c, x.who, k);
          spare -= Balance.DevelopCost; St.develops++; spend(false); did = true;
        }
        if (!did) break;
      }
    }
  }

  function isNear(t) { const g = G(); return t.links.some(i => g.cities[i].owner === g.player); }

  SG.Conquest = Conquest;
  SG.StrategyAI = StrategyAI;
  SG.newBattleSetup = newSetup;
  SG.powerOf = powerOf;
})();
