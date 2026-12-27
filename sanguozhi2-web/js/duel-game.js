'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 单挑格斗（DESIGN-V2 §4E，第三版格开与手感：DESIGN-V3 §3）

   单挑 = 一场横版 2.5D 格斗：独立的三维场景（SG.Gfx.pushScreen），两名 js/figure.js 的高精度武将（平滑蒙皮、
   按头像外貌生成的面部、层叠衣甲、披风、名将专属兵器；未载入 figure.js 时退回旧的低多边形模型），
   由本文件的时钟与状态机驱动 figure.js 的动作片段，键盘 / 多点触控操作，攻击力与伤害取决于 武力。
   场地同为平滑、细致的第三版画风（地形着色器、平滑植被、实例化的两军士兵）。

   公开接口
   --------
   const res = await SG.DuelGame.play({
     a: { gen, side: 0, color, culture },        // a = 挑战者（画面左侧）
     b: { gen, side: 1, color, culture },        // b = 应战者（画面右侧）
     playerSide: 0 | 1 | null,                   // 玩家操作哪一方（0 = a，1 = b）；null = 电脑对电脑（观战，可跳过）
     terrain,                                    // SG.Terrain 值：平原 / 森林 / 丘陵 / 山地 / 河川 / 城墙 / 城门 / 本城
     special: { a: SG.Specials?.of(a.gen), b: … }// 可选：绝技名称与配色 { name, color }
     start: [甲, 乙], power: [甲, 乙], wit: [甲, 乙], rage: [甲, 乙], limit,  // 可选（会战中途的单挑，js/duel-plug.js）：上场时体力的几成、每击倍率、电脑的临场本领、限时（秒）
     mood,                                       // 可选（第四版场地）：时刻 'afternoon' | 'golden' | 'dusk' | 'night' | 小时数；缺省按地形
   })
   // → { winner: 0 | 1（0 = a 胜）, kind: 'ko' | 'time' | 'skip', hpA, hpB, log: [{ who, dmg, hpA, hpB, move, guarded, t }],
   //     stats: [{ hits, parries, parryTries, counters, whiffs, parryBy: { stance, guard, hitstun } }, …]（a、b 各一项：可供成长系统计经验） }
   //   log 的每一项兼容 BattleModel.duel 的 rounds（who / dmg / hpA / hpB），可直接交给 Mdl.duelFinish。

   SG.DuelGame.auto        // 测试用：true 时玩家一方也由电脑操作（URL 参数 ?duelauto=1 等效）
   SG.DuelGame.speed       // 测试用：时间倍率（默认 1）
   SG.DuelGame.active      // 正在进行的单挑（调试 / 测试：.sim 为格斗逻辑）或 null
   SG.DuelGame.simulate(genA, genB, opts?)   // 不渲染、电脑对电脑快速模拟一整场（平衡测试），返回同 play 的结果
   SG.DuelGame.lookOf(gen, culture?)         // 外观与兵器设定（调试用）
   SG.DuelGame.damage(base, war, foeWar)     // 伤害公式（见下）

   规则（DESIGN-V2 §4E）
   ---------------------
   体力 100；每击伤害 = 基础 × (0.55 + 武力/100) × (1 + (己武力 − 敌武力)/150)（后一项限制在 0.6–1.5，
   单击 1–40）；高武力出招略快、硬直略短；格挡减伤 80%；怒气随命中 / 受击积累，满时可放绝技；
   格开（第三版，与按住格挡分开）：轻按 U，有效窗口 0.15–0.22 秒（武力越高越宽）；来招落在窗口内 → 对手被弹开
   硬直 0.6 秒（重击 0.7），己方得到 0.7 秒反击窗口：此间第一击 ×1.5、不可格挡也不可格开（慢镜头、火花、震屏、
   金铁交鸣）。窗口内没有来招 → 0.4 秒落空破绽（挨打算「破绽」×1.2）。冷却 2.5 秒（从按下算起），明显长于攻击与格挡。
   可在站立 / 走动 / 格挡 / 挡下一击的硬直中格开；被连段打中时只能看破第三段：挨了第二段后须踩准节奏，按在第三段
   打到前 0.6 × 窗口（约 0.09–0.13 秒）之内才格开，按早了白费（第三段照样打中，提示「过早」）；没等到第三段则
   硬直结束时短暂破绽。绝技与箭矢不可格开。按住格挡的「硬挡」（武力远胜者挨连段时有机会挡下后续一击）保留，但不算格开。
   重击松开后有清晰的起手（刃口闪光 + 「铮」声）：轻点约 0.15 秒（看不及，只能预判），满蓄约 0.27 秒（举刀一顿再劈下，
   人的反应来得及——满蓄破防的重击可以看准格开）；电脑看重击与看其他来招的反应时间相同。绝技起手（定格亮相与突进）无敌。
   限时 60 秒，KO 或时间到时体力高者胜（相同则挑战者胜，与 BattleModel.duel 一致）。
   电脑的反应时间、格挡率、连段与绝技使用随其武力提升；武力 40 以上的电脑会看破一味连按的对手
   （预判举防、后撤诱空、格开连段、抓连段挥空后的破绽），武力越高越准。电脑也会格开：看破连段第三段、挡下一击后
   格开连按者的下一击、看清重击起手当场格开（武力越高越常用、越准），看见对手摆出格开架势就停手等其落空并抓破绽，
   格开得手即反击；对惯于格开第三段的对手，会只打两段诱其落空。

   操作：←/→ 或 A/D 移动（向前双击冲刺、向后双击后撤步）、↑/W/空格 跳、J 轻击（连按三连击）、K 重击（按住蓄力，
   满蓄破防）、L 格挡（↓/S 亦可）、U 格开、I 绝技（怒气满）。触摸：左下 ◀ ▶ ▲，右下 轻击 / 重击 / 格挡 / 格开
  （带冷却环）/ 绝技，支持多点触控。

   第三版接入 js/figure.js（FigWarrior）：出招的 起手 / 判定 / 收招 映射到 figure.js 片段时间（判定开始 = 兵器尖端前伸最远的一刻；
   对手更近时取尖端刚越过对手中线的一刻，命中定格时刃口停在对手身上），状态切换按骨骼交叉淡化；兵器按 weaponInfo 实测的
   前伸距离缩放、出招前冲（随起手确定性地迈到位，短兵最多 0.9 米）补足，使刃口与规则判定距离一致（规则与平衡不变）。
   旧的 Warrior（低多边形、姿势向量 + IK）保留为未载入 figure.js 时的退路。

   结构：Sim（纯逻辑，固定 60Hz 步长，可在 Node 中运行）+ AI + 视图（场景、武将模型与动画、特效）+ HUD（DOM）+ 输入。
   规则相关的随机数一律走 SG.Random；纯装饰（粒子等）用 SG.SeededRandom。
   ========================================================================== */
(function () {
  const SG = window.SG;
  const M = SG.M;
  const rnd = () => SG.Random.value();

  // ============================================================ 常量 --
  const DT = 1 / 60;               // 逻辑步长
  const ARENA = 7.2;               // 场地半宽（米）
  const BODY = 0.4;                // 推挤半径
  const GRAV = 26;
  const JUMP_V = 7.4;
  const FRICTION = 14;
  const BUFFER = 0.16;             // 输入缓冲（秒）
  const TIME_LIMIT = 60;
  const CHARGE_MAX = 0.85;         // 满蓄所需时间
  const SPECIAL_FREEZE = 0.62;     // 绝技起手时对手定格的时间
  // 格开（DESIGN-V3 §3）：轻按 U（触摸「格开」），有效窗口 0.15–0.22 秒（武力越高越宽）。来招落在窗口内 → 对手被弹开硬直，
  // 己方得到反击窗口：此间第一击 ×1.5、不可格挡也不可格开。窗口内没有来招 → 落空破绽。冷却明显长于攻击与格挡。
  const PARRY_CD = 2.5;            // 格开冷却（从按下算起）
  const PARRY_WHIFF = 0.4;         // 落空破绽
  const PARRY_STAGGER = 0.6;       // 被格开者的硬直（重击 / 重步 / 终结技 +0.1）
  const PARRY_RIPOSTE = 0.16;      // 格开成功后的弹刀姿势（可随时出招取消）
  const COUNTER_WIN = 0.7;         // 反击窗口
  const COUNTER_K = 1.5;           // 反击第一击的伤害倍率
  function parryWindow(war) { return 0.15 + 0.07 * M.clamp((war - 30) / 70, 0, 1); }   // 武力 30 → 0.15 秒，100 → 0.22 秒
  // 第三版的受击硬直格开（只认连段第三段）：0.6 × 窗口。第四版改为按来招类型的窗口（HS_K_TYPE，COMBAT-V4 §9.1），此值只为兼容导出
  const HS_PARRY_K = 0.6;
  // 重击松手后的起手随蓄力变长：0.13 秒（基准，按出招速度缩放）+ 举刀亮刃的一顿 0.15 × 蓄力（实际秒数，不随出招速度缩短）
  // → 轻点 ≈ 0.12–0.15 秒（看不及，只能预判）、满蓄 ≈ 0.25–0.28 秒。看得见（刃口闪光 +「铮」一声）也来得及反应：
  // 满蓄重击（破防）可以看准当场格开，双方同一规则
  const HEAVY_HOLD = 0.15;
  const HEAVY_PARRY_CAP = 0.45;    // 电脑看准格开满蓄重击的概率上限（武力 100 时）
  function heavySU(charge, spd) { return 0.13 + HEAVY_HOLD * M.clamp(charge || 0, 0, 1) * (spd || 1); }
  const BACKSTEP_T = 0.26;         // 后撤步（向后双击）
  // 第七版（玩家：「出招动作要更长、每一击要打得实、不要动作取消」）：
  //   REC_K      终结技的收招 ×1.3：刀挥到底后的余势、回架更长更沉；被挡时守方的防御硬直同样加长，被挡后的优劣不变。
  //              连段中间各步 ×1.2–1.3 时，看破型玩家对同级电脑胜 72%（上限 70%）、守中带刺的玩家胜 52%（上限 50%），所以只加在终结技上
  //              单出招也试过 ×1.15–1.3：电脑「看见才反应」的检查（twin runs）从 0.36% 升到 0.71%（上限 0.6%），逃跑者对强敌胜 20–22%，所以单出招照旧
  //   ANIM_SPD   出招时钟整体放慢（试过 0.8、0.9：轻点的重击变得看得及、插刀的空隙对不上、电脑被一味连按的人打穿），留作 1
  //   CHAIN_REC  连段的下一式在本式判定走完、收招走完这一比例后才开始（< 0 = 原样：判定的六成处接下一式）。
  //              实测：等收招（0.15 以上）电脑就挡不住一味连按的人（连按者对同级电脑胜 50–100%）；0 与原样只差约 0.03 秒，看不出分别。留作原样
  //   HITSTOP_K  命中定格加长（刃口停在身上的那一顿更清楚）
  //   STR_CANCEL 连段打中 / 被挡时能否直接取消成绝技（第七版关掉：绝技只能从站定时出）
  const ANIM_SPD = 1, REC_K = 1.3, CHAIN_REC = -1, HITSTOP_K = 1.35, STR_CANCEL = false;

  // ---- 第四版（COMBAT-V4 §5–§9）----
  const KL_WAIT = 0.05;            // K / L 同按的等待（3 个逻辑步）：两键都到 → 跃劈；只到一个 → 按原时刻生效（§5.1）
  const OVH_SU = 0.32;             // 跃劈起手（实际秒数，不随出招速度缩短：武力 100 也 ≥ 0.30 秒，看得及，§6.4）
  const GUARD = { CROSS_T: 0.10, HOLD: 0.10, BACK_K: 0.72, THREAT_PAD: 0.8, ARROW_R: 4 };   // §6：越身宽限、威胁结束后保持、后退速度、威胁距离余量
  // 连段（§8）：窗口 [su − 0.06, su + act + 0.55·rec]；接续点 CP = su + 0.6·act；准 = 按在 CP + 0.04 之前；迟按 ≤ 0.08 仍是真连段
  // 五式连段（第五版，玩家要求「好记」：原八式 → 第 1–4 步连段 + 第 5 步终结技；js/combos.js 的 N / FI / FULL 同值，tests/combos.js 断言）
  const NSTEP = 5, FIN_I = NSTEP - 1, SEEN_ALL = (1 << NSTEP) - 1;
  const COMBO = {
    WIN_EARLY: 0.06, WIN_LATE_K: 0.55, CP_K: 0.6, ONBEAT: 0.04, TOL: 0.08, TRAP: 0.10, BLOCK_PAD: 0.02,
    DELAY_MAX: 0.18, DELAY_TRUE: 0.08, FIN_BLOCKSTUN: 0.30,
    CRUSH_RUN: 3,      // 压制破防：终结技前连续被挡的步数（八式是 7 步里的 5 步；五式 4 步里的 3 步）
    J_OPEN: true,      // J 起手（见 jEntry；关掉 = 规格原文：只有 s1 那一键起连段）
    CANCEL_CAP: 0.5,   // 连段 + 取消的绝技合计至多守方体力上限的这一比例（§8.5；见 hit()）
    SCALE: [1.00, 1.00, 0.90, 0.80, 0.72, 0.65, 0.60], FIN_FLOOR: 0.75, SPECIAL_FLOOR: 0.60,
    HS_K_TYPE: { L: 0.55, M: 0.65, H: 0.80, F: 0.80 }, HS_CAP_PAD: 0.03, HS_WHIFF: PARRY_WHIFF * 0.6, MIN_STEP: 3,
    // 连段步的怒气（§8.6）：命中 攻 +2 + 0.6·伤害、守 +1.5 + 0.8·伤害；被挡 守 +1 + 伤害、攻 +1
    RAGE_HIT_A: [2, 0.6], RAGE_HIT_D: [1.5, 0.8], RAGE_BLK_D: [1, 1], RAGE_BLK_A: 1,
  };
  // 连段宽容（玩家一方 f.assist，电脑不用）：玩家反映「不知道几个键要按多快才算连段」——
  //   EARLY：窗口开前这么多秒（实际秒数）内按下的正确键先记住，窗口一开就生效（不再作废）；也记得住正在出的这一式之后的下一键（先按一步）
  //   迟按照旧不是真连段（对手可能挡下），只是不再断
  //   BEAT_EARLY：提前按下、离窗口开不到这么多秒的也算「准」
  //   GRACE：这一式整个收招都可以接；收招完了再给这么多秒（站着 / 走动时），按下正确的键照样接上下一式
  //   QUEUE：提前按下、排着等的键至多几个（打得比动作快时，整串按键依次生效）
  const ASSIST = { EARLY: 0.30, BEAT_EARLY: 0.10, GRACE: 0.30, QUEUE: 3 };
  const scaleOf = n => COMBO.SCALE[Math.min(COMBO.SCALE.length, Math.max(1, n)) - 1];
  // 单挑会心（§3）
  const CRIT = { BASE: 0.03, WAR: 0.04, ITEM_CAP: 0.03, COUNTER: 0.15, FINISHER: 0.10, TIP: 0.08, TIP_K: 0.85, LOWHP: 0.05, LOWHP_AT: 30, CAP: 0.35, K: 1.5, MUL_CAP: 0.30, HITSTOP: 0.05, RAGE: 4, STUN_K: 1.1 };
  function critBase(war) { return CRIT.BASE + CRIT.WAR * M.clamp((war - 50) / 50, 0, 1); }
  // 下段 / 中段 / 上段（跃劈与空中攻击）的二择（§6.4）；关掉时 ↓ 攻击为中段、K+L 为站立中击、蹲下只是姿势（§17 风险表）
  let MIXUPS = true;
  // 第四版调校（偏离第三版常数 1.6）：第四版单出的轻击被挡后就结束（不再自动接二、三段），连按 J 的人每一刀都是「被挡后立刻再出手」，
  // 第三版的格开读招对他百发百中，格开后又接整串（约 30 HP）——连按对同武力电脑的胜率从第三版的 26% 跌到 3%（(2) 要求 ≥ 5%）
  const AI_REPOKE_K = 0.4;           // 复核：J 起每一串之后 0.8 时武力 90 以上的连按者只胜 0.3–0.7%（(2) 要求 1–30%）；0.4 → 约 2.3%
  const AI_HABIT_DECAY = 0.02;     // 电脑对「他在我连段第 k 步看破」的习惯记忆（pBreak）每秒淡忘的比例（第三版 p3 为 0.05）
  const AI_MIX_K = 0.25;           // 二择（§20 D14）：看见对手举着防不动时，× gs = 这一次改出下段（他站着挡）/ 跃劈（他蹲着挡）而不蓄力破防的概率；0 = 规格 §14.4 原样
  const AI_LOW_BASE = 0.7;         // 电脑平时蹲挡的基础倾向（× gs；只对看得及跃劈的电脑，见 AI.habitLow）
  // 装备在单挑里的白名单（COMBAT-V4 §3、INTEGRATION §8.2）：duel-game.js 只认这些字段，其余一律不读（SG.Items.validate 加载即报错）
  // ITEMS 把几种词汇映射到这些行（js/items.js DUEL_ITEM_EFFECTS）：dCrit → crit / critDmg，dGuardBreak / dGuardBreakFull → 破防，
  // dHpAdd → dHp，dEndure → 能力体力，dFear → 对手的 dRage / dSpd，dSpecial → 绝技冲刺，dSuperKnock → dProc 击退，dWeak → 弱点
  const DUEL_ITEM_EFFECTS = Object.freeze(['duelWar', 'dHp', 'dDmg', 'dGuard', 'crit', 'critDmg', 'dParry', 'dArmor', 'dProc', 'dCombo', 'dProjectile',
    'dRegen', 'dLifesteal', 'dCounter', 'dRage', 'dLowHp', 'dDmgK', 'dSpd', 'dReach',
    'dCrit', 'dGuardBreak', 'dGuardBreakFull', 'dHpAdd', 'dEndure', 'dFear', 'dSpecial', 'dSuperKnock', 'dWeak']);
  // 全合一单挑预算（INTEGRATION §8.3）：伤害 % + 0.4 × (装备体力 + 神兵之能折算体力 + 0.5 × 格挡点) ≤ 6；超出时先减体力、再减伤害。
  // TOTAL / HP_CAP / ABIL_HP_CAP 只是缺省值：实际值读玩家决定（DESIGN-V4 §20 问题 3，SG.Balance.Decisions.duelBudget / duelBudgetLoose，见 budgetCaps）
  const DUEL_BUDGET = { TOTAL: 6, HP_CAP: 10, DMG_CAP: 3, DMG_ALL_CAP: 6, ABIL_HP_CAP: 4, GUARD_CAP: 6, PARRY_CAP: 0.01, REACH_CAP: 0.05, SPD_LO: -6, SPD_HI: 4, MOVE_CAP: 10, LIFESTEAL_CAP: 0.10, COUNTER_CAP: 1.7, LOWHP_CAP: 1.15, DMGK_CAP: 0.03, ARMOR_CD: 4 };

  // 招式时序（基准秒；出招时钟按 spd 缩放）。reachK × 兵器长度 = 判定距离。line：mid 中段 / low 下段 / overhead 上段
  // type：L 轻 / M 中 / H 重（会心「刃尖」与连段的类型）；clip：画面暂用的已有动作片段（新动作片段落地前的映射，COMBAT-V4 §13.1）
  const MOVES = {
    // 第四版单出招（§7.1）。L / M 起手时若与本人招式谱第 1 步同类，即成为连段第 1 步（时序与伤害同此，推力与硬直按连段表）
    L: { kind: 'light', type: 'L', line: 'mid', startup: 0.10, active: 0.07, recovery: 0.19, dmg: 2.4, stun: 0.30, push: 2.6, reachK: 0.92, hitstop: 0.065, hmax: 0.85, hitH: 'mid', clip: 'light1', adv: -0.04 },
    M: { kind: 'medium', type: 'M', line: 'mid', startup: 0.14, active: 0.08, recovery: 0.28, dmg: 3.4, stun: 0.40, push: 3.4, reachK: 1.00, hitstop: 0.08, hmax: 1.2, hitH: 'high', clip: 'light3', adv: -0.10, tip: true },
    // 重击：松开后有一段清晰的起手（刃口闪光预兆），可被看准格开
    heavy: { kind: 'heavy', type: 'H', line: 'mid', startup: 0.13, active: 0.10, recovery: 0.40, dmg: 4.8, dmgCharge: 5, stun: 0.5, push: 4.6, reachK: 1.08, hitstop: 0.12, hmax: 1.5, big: true, lunge: 2.2, hitH: 'mid', clip: 'heavy', tip: true, adv: -0.12, advFull: -0.20 },
    cL: { kind: 'light', type: 'L', line: 'low', startup: 0.10, active: 0.06, recovery: 0.20, dmg: 1.8, stun: 0.26, push: 2.0, reachK: 0.90, hitstop: 0.06, hmax: 0.85, hitH: 'mid', clip: 'light1', crouch: true, adv: -0.03 },
    cM: { kind: 'medium', type: 'M', line: 'low', startup: 0.16, active: 0.08, recovery: 0.40, dmg: 3.0, stun: 0.40, push: 2.0, reachK: 1.02, hitstop: 0.09, hmax: 0.85, hitH: 'mid', clip: 'light1', crouch: true, knock: true, adv: -0.25 },
    cH: { kind: 'heavy', type: 'H', line: 'mid', startup: 0.13, active: 0.12, recovery: 0.42, dmg: 4.2, stun: 0.45, push: 3.0, reachK: 0.95, hitstop: 0.10, hmax: 9, hitH: 'high', clip: 'light2', crouch: true, antiAir: true, airKnock: true, tip: true, adv: -0.22 },
    ovh: { kind: 'heavy', type: 'H', line: 'overhead', startup: OVH_SU, active: 0.08, recovery: 0.36, dmg: 4.4, stun: 0.46, push: 3.2, reachK: 1.00, hitstop: 0.11, hmax: 1.5, hitH: 'high', clip: 'heavy', big: true, tip: true, adv: -0.18 },
    air: { kind: 'air', type: 'L', line: 'overhead', startup: 0.05, active: 0.20, recovery: 0.10, dmg: 3, stun: 0.36, push: 3.0, reachK: 0.88, hitstop: 0.08, hmax: 9, hitH: 'high', clip: 'air' },
    airM: { kind: 'air', type: 'M', line: 'overhead', startup: 0.08, active: 0.14, recovery: 0.14, dmg: 3.6, stun: 0.40, push: 3.2, reachK: 0.95, hitstop: 0.09, hmax: 9, hitH: 'high', clip: 'air' },
    airH: { kind: 'air', type: 'H', line: 'overhead', startup: 0.12, active: 0.10, recovery: 0.18, dmg: 4.6, stun: 0.48, push: 3.6, reachK: 1.00, hitstop: 0.10, hmax: 9, hitH: 'high', clip: 'air', whiffLand: 0.36 },
    // 绝技：定格起手 → 突进 → 三段斩 + 终结一击（倒地）；可从连段第 1–7 步取消（§8.6）
    special: { kind: 'special', line: 'mid', startup: SPECIAL_FREEZE + 0.1, active: 0.62, recovery: 0.45, dmg: 4.5, finisher: 7, stun: 0.5, push: 1.6, reachK: 1.0, hitstop: 0.09, hmax: 9, big: true, hitH: 'mid', clip: 'special',
      hits: [0.0, 0.17, 0.34, 0.56] },
    // 第三版的连按三段（只作画面片段的校准数据：FigWarrior / Warrior 按这几个名字取片段；第四版不再是状态）
    light1: { kind: 'light', startup: 0.10, active: 0.07, recovery: 0.19, dmg: 2.4, stun: 0.30, push: 2.6, reachK: 0.92, hitstop: 0.065, hmax: 0.85, hitH: 'mid' },
    light2: { kind: 'light', startup: 0.09, active: 0.07, recovery: 0.21, dmg: 2.4, stun: 0.32, push: 2.9, reachK: 0.95, hitstop: 0.07, hmax: 0.85, hitH: 'high' },
    light3: { kind: 'light', startup: 0.15, active: 0.09, recovery: 0.44, dmg: 4, stun: 0.46, push: 5.0, reachK: 1.0, hitstop: 0.10, hmax: 1.45, big: true, lunge: 1.8, hitH: 'high' },
  };
  MOVES.H = MOVES.heavy; MOVES.airL = MOVES.air;
  // 连段步（§7.2）：push / pushB 命中 / 被挡时的推力，stepIn 起手中前冲的距离（米，抵消推力，整串都在距离内）
  const STEP = {
    L: { kind: 'light', type: 'L', line: 'mid', startup: 0.09, active: 0.07, recovery: 0.20, dmg: 2.4, push: 1.2, pushB: 1.1, stepIn: 0.20, reachK: 0.95, hitstop: 0.065, hmax: 0.85, hitH: 'mid', clip: 'light2' },
    M: { kind: 'medium', type: 'M', line: 'mid', startup: 0.13, active: 0.08, recovery: 0.26, dmg: 3.4, push: 1.5, pushB: 1.35, stepIn: 0.26, reachK: 1.00, hitstop: 0.080, hmax: 1.2, hitH: 'high', clip: 'light3', tip: true },
    H: { kind: 'heavy', type: 'H', line: 'mid', startup: 0.20, active: 0.09, recovery: 0.36, dmg: 5.0, push: 1.9, pushB: 1.7, stepIn: 0.34, reachK: 1.04, hitstop: 0.110, hmax: 1.5, hitH: 'mid', clip: 'heavy', big: true, tip: true, delay: true },
    FL: { kind: 'light', type: 'L', line: 'mid', startup: 0.12, active: 0.10, recovery: 0.46, dmg: 5.5, push: 3.4, pushB: 3.0, stepIn: 0.30, reachK: 1.00, hitstop: 0.120, hmax: 1.5, hitH: 'high', clip: 'special', fin: true, big: true },
    FM: { kind: 'medium', type: 'M', line: 'mid', startup: 0.16, active: 0.10, recovery: 0.50, dmg: 6.5, push: 3.8, pushB: 3.4, stepIn: 0.36, reachK: 1.04, hitstop: 0.130, hmax: 1.5, hitH: 'high', clip: 'special', fin: true, big: true, tip: true },
    FH: { kind: 'heavy', type: 'H', line: 'mid', startup: 0.24, active: 0.11, recovery: 0.56, dmg: 8.0, push: 4.2, pushB: 3.8, stepIn: 0.42, reachK: 1.08, hitstop: 0.150, hmax: 1.5, hitH: 'mid', clip: 'special', fin: true, big: true, tip: true, delay: true },
  };
  // 连段第 1 步 = 单出的 L / M（起手、判定、伤害、距离同单出），推力与前冲按连段表
  STEP.S1L = Object.assign({}, MOVES.L, { push: STEP.L.push, pushB: STEP.L.pushB, stepIn: STEP.L.stepIn, clip: 'light1', first: true });
  STEP.S1M = Object.assign({}, MOVES.M, { push: STEP.M.push, pushB: STEP.M.pushB, stepIn: STEP.M.stepIn, clip: 'light3', first: true });
  // 第七版：终结技的收招 ×REC_K（其余各步与单出招照旧）；被挡时守方的防御硬直加上同样多（被挡后的优劣不变）
  for (const k of ['FL', 'FM', 'FH']) { const add = (REC_K - 1) * STEP[k].recovery; STEP[k].recovery += add; STEP[k].recAdd = add; }
  for (const k in STEP) Object.freeze(STEP[k]);
  // 第 i 步（0 起）的招式数据：i = 0 起手、1–3 连段步、FIN_I = 4 终结技。
  // 起手那一步（ent，缺省 0）用单出招的数据：按 s1（实际起手键的类型，缺省 = 招式谱第 1 步）取 S1L / S1M（J 起手见 jEntry）
  function stepMove(seq, i, s1, ent) { return i === (ent || 0) ? ((s1 || seq[0]) === 'M' ? STEP.S1M : STEP.S1L) : i === FIN_I ? STEP['F' + seq[FIN_I]] : STEP[seq[i]]; }
  // 一串的类型 → 第 i 步打到下一步打到的间隔（基准秒）：0.6·act_i + su_{i+1}（§8.4）
  function stepGap(seq, i, s1, ent) { const a = stepMove(seq, i, s1, ent); return chainAt(a) - a.startup + stepMove(seq, i + 1, s1, ent).startup; }
  // 接续点（招式时钟）：第七版 = 收招走完 CHAIN_REC（整个动作做完）；此前是判定的六成处（下一式切掉本式的后半）
  function chainAt(mv) { return CHAIN_REC < 0 ? mv.startup + COMBO.CP_K * mv.active : mv.startup + mv.active + CHAIN_REC * mv.recovery; }
  // J 起手（第四版调校，偏离 §8.2「只有 s1 那一键起连段」）：J 是最快的一键，若只有第 1 步是轻击的武将能用它起连段，
  // 招式谱以中击开头的一半武将（256 / 499）抓破绽、抢回合、冲刺斩都只是一记 2.4 的轻击，同武力电脑对局只胜 36–43%（复核实测）。
  // 于是：J 也能开始第 1 步是中击的招式谱——J 代替第 1 步（用单出轻击的起手、距离与伤害）；若第 2、3 步都是轻击
  // （那样只按 J 就能连出三击，违背 C4），J 改从第 2 步开始。返回 J 起手的步序号，−1 = J 不起连段（第 1 步本是轻击时为 0）
  function jEntry(seq) { return !COMBO.J_OPEN && seq[0] !== 'L' ? -1 : seq[0] === 'L' ? 0 : seq[1] === 'L' && seq[2] === 'L' ? 1 : 0; }
  const ATTACKS = new Set(['str', 'heavy', 'air', 'airM', 'airH', 'special', 'cL', 'cM', 'cH', 'ovh', 'skill']);
  // 第五版：拼刀（两人的中 / 重刀势在判定中相交 → 连按攻击键角力，胜者把对方震开并得到反击窗口）
  const LOCK = { T: 1.1, K: 0.13, WAR_K: 0.25, DRIFT: 0.35, WIN: 0.05, STAGGER: 0.55, COUNTER: 0.6, NEAR: 0.09, CHARGE: 0.08 };
  // 第五版：气势（画面）与背水（落后 GAP 点以上时，挨打攒的怒气多 K 倍——落后一方更快攒出绝技，减少一边倒）
  const MOMENTUM = { HIT: 1 / 45, PARRY: 0.2, EVADE: 0.12, LOCK: 0.25, DECAY: 0.12, SURGE: 0.55 };
  const COMEBACK = { GAP: 25, K: 0.35 };
  const STYLE_SPD = { pole: 1.0, one: 1.14, dual: 1.18 };
  // 招式的线（MIXUPS 关闭时一律中段）
  function lineOf(mv) { return MIXUPS ? mv.line || 'mid' : 'mid'; }
  // 当前招式的起手时长（招式时钟；重击随蓄力，跃劈按实际秒数，连段重步可迟滞 —— 迟滞期间时钟停走，不计入）
  function suOf(f) {
    const mv = f.mv;
    if (!mv) return 0;
    if (f.state === 'heavy') return heavySU(f.charge, f.spd);
    if (f.state === 'ovh') return OVH_SU * f.spd;
    if (f.state === 'skill' && f.skill) { const d = f.skill; return d.kind === 'evade' ? d.ev * f.spd + (d.strike ? mv.startup : 0) : d.fixed ? d.su * f.spd : mv.startup; }
    return mv.startup;
  }
  // 当前招式的总时长（基准秒）
  function totalOf(f) { const mv = f.mv; return mv ? suOf(f) + mv.active + mv.recovery : 0; }
  // 对手多快能出手（AI 估算用）：f 的这一招还剩多少实际秒数
  function leftOf(f) { const mv = f.mv; return mv ? Math.max(0, (totalOf(f) - f.t) / (f.state === 'special' ? 1 : f.spd)) : 0; }

  // ============================================================ 数值 --
  function warOf(gen) { const w = Number(gen && gen.war); return M.clamp(isFinite(w) ? w : 50, 1, 120); }
  // 每击伤害 = 基础 × (0.55 + 武力/100) × (1 + (己武力 − 敌武力)/150)
  function damage(base, war, foeWar) {
    const k = M.clamp(1 + (war - foeWar) / 150, 0.6, 1.5);
    return base * (0.55 + war / 100) * k;
  }
  function actSpeed(war) { return 0.9 + M.clamp(war, 0, 110) / 100 * 0.22; }   // 出招速度（武力 100 → 1.12）
  function stunK(war) { return 1.12 - M.clamp(war, 0, 110) / 100 * 0.2; }      // 受击硬直倍率（武力 100 → 0.92）
  function walkSpeed(war) { return 2.3 * (0.92 + M.clamp(war, 0, 110) / 100 * 0.16); }

  // ============================================================ 兵器与外观 --
  // style：pole 双手长兵 / one 单手兵 / dual 双持；reach 判定距离（米）；pow 兵器威力系数（缺省 1，重兵器略高，用以抵消出手较慢）
  // 复核（夜间档每种 1000 场对长剑，武力 80）重调的威力：guandao 1.05 → 1.08（45–49%）、snake / spear 1 → 1.08（43–47%）、poleblade → 1.10（44–47%）、
  // lance → 1.06、staff → 1.10、club → 1.03、shortji → 1.02（47%）、gladius 1.03 → 1.01、fan 1.04 → 1.02（54%）、mace 1.0 → 0.98（53%）；
  // W1 的 items-data duelWeapons 须同步
  const WEAPONS = {
    guandao: { name: '青龙偃月刀', style: 'pole', reach: 2.0, pow: 1.08 },
    snake: { name: '丈八蛇矛', style: 'pole', reach: 2.05, pow: 1.08 },
    ji: { name: '方天画戟', style: 'pole', reach: 2.0, pow: 1.09 },               // 第七版：连段不能再取消成绝技后对长剑只胜 33–39% → 1.06 → 1.09
    spear: { name: '长枪', style: 'pole', reach: 2.05, pow: 1.08 },
    poleblade: { name: '大刀', style: 'pole', reach: 1.95, pow: 1.10 },        // 第四版兵器平衡（§15.2 (15)）：1.07 → 1.05 → 1.10（复核）
    axe: { name: '大斧', style: 'pole', reach: 1.88, pow: 1.12 },
    bigblade: { name: '斩马刀', style: 'pole', reach: 1.88, pow: 1.14 },
    sword: { name: '长剑', style: 'one', reach: 1.78 },
    dao: { name: '环首刀', style: 'one', reach: 1.75 },
    shortji: { name: '短戟', style: 'one', reach: 1.8, pow: 1.02 },
    mace: { name: '骨朵', style: 'one', reach: 1.72, pow: 0.98 },             // 第四版兵器平衡：0.97 → 1.0 → 0.98（复核）
    twinsword: { name: '双股剑', style: 'dual', reach: 1.72, pow: 0.96 },
    twinji: { name: '双铁戟', style: 'dual', reach: 1.75, pow: 0.97 },
    twindao: { name: '双刀', style: 'dual', reach: 1.68 },
    // 异域兵器（DESIGN-V2 §6）
    gladius: { name: '短剑', style: 'one', reach: 1.66, pow: 1.01 },        // 罗马
    lance: { name: '长矛', style: 'pole', reach: 2.12, pow: 1.06 },         // 萨尔马提亚 / 安息 / 贵霜的骑矛
    handaxe: { name: '战斧', style: 'one', reach: 1.7, pow: 1.03 },        // 日耳曼
    tachi: { name: '直刀', style: 'one', reach: 1.76 },                     // 倭
    // 装备带来的新兵器类型（ITEMS 的 duel.key 带 *：club* / staff* / fan* / vajra*）：规则按本表（兵器平衡由单挑统一调，§15.2 (15)），
    // 不读各件装备自带的 pow——伤害加成只经 dDmg 进全合一预算
    club: { name: '棍棒', style: 'one', reach: 1.74, pow: 1.03, item: true },
    staff: { name: '杖', style: 'pole', reach: 2.0, pow: 1.10, item: true },     // 复核：1.06 时 46%，1.08 时 47%
    fan: { name: '羽扇', style: 'one', reach: 1.58, pow: 1.02, item: true },
    vajra: { name: '金刚杵', style: 'one', reach: 1.62, pow: 1.04, item: true },
  };

  // 知名武将的外观（未列出的按能力值与姓名哈希确定性生成）
  // helm：han 兜鍪 / plume 白缨盔 / crown 金冠盔 / pheasant 雉翎冠 / lion 狮盔 / scarf 头巾 / bald 光头 / guan 纶巾 / topknot 椎髻（南中）……
  // beard：none / short / long / bushy / stubble；armor / metal / cape / robe / skin / hair 为颜色
  const LOOKS = {
    '关羽': { weapon: 'guandao', helm: 'scarf', helmColor: '#2f7d4a', robe: '#2f7d4a', skin: '#b4503c', beard: 'long', bulk: 1.06, height: 1.06, cape: '#24653b', metal: '#d4b25a' },
    '张飞': { weapon: 'snake', helm: 'han', armor: '#2c2c33', metal: '#55565e', beard: 'bushy', skin: '#9c7258', bulk: 1.16, cape: '#3a1f1a' },
    '吕布': { weapon: 'ji', helm: 'pheasant', metal: '#e0b048', armor: '#a3302a', cape: '#b8302a', bulk: 1.08, height: 1.07, beard: 'none' },
    '刘备': { weapon: 'twinsword', helm: 'crown', beard: 'short', metal: '#d8b860' },
    '赵云': { weapon: 'spear', weaponName: '涯角枪', helm: 'plume', plume: '#f4f4f4', armor: '#e4e6ec', metal: '#c8d0da', cape: '#eef0f4', beard: 'none' },
    '马超': { weapon: 'spear', weaponName: '虎头湛金枪', goldTip: true, helm: 'lion', armor: '#e2e4ea', metal: '#d0d6de', cape: '#f2f2f6', beard: 'none' },
    '典韦': { weapon: 'twinji', helm: 'scarf', helmColor: '#c9a23a', skin: '#8e6448', beard: 'bushy', bulk: 1.2, bareArms: true },
    '许褚': { weapon: 'bigblade', helm: 'bald', bare: true, bulk: 1.24, belly: true, beard: 'stubble', skin: '#c99a74' },
    '黄忠': { weapon: 'poleblade', weaponName: '凤嘴刀', bow: true, beard: 'long', hair: '#e8e4dc', helm: 'han' },
    '孙策': { weapon: 'spear', weaponName: '霸王枪', helm: 'plume', plume: '#d43a2a', beard: 'none' },
    '孙坚': { weapon: 'dao', weaponName: '古锭刀', helm: 'scarf', helmColor: '#c8382c', beard: 'short' },
    '太史慈': { weapon: 'shortji', helm: 'han', beard: 'short' },
    '夏侯惇': { weapon: 'spear', helm: 'han', eyepatch: true, beard: 'short' },
    '夏侯渊': { weapon: 'dao', bow: true, beard: 'short' },
    '张辽': { weapon: 'poleblade', weaponName: '钩镰刀', beard: 'short' },
    '徐晃': { weapon: 'axe', weaponName: '大斧', beard: 'short' },
    '潘凤': { weapon: 'axe', weaponName: '开山大斧', beard: 'bushy' },
    '颜良': { weapon: 'poleblade', beard: 'bushy', bulk: 1.1 },
    '文丑': { weapon: 'spear', beard: 'bushy', bulk: 1.1 },
    '华雄': { weapon: 'poleblade', bulk: 1.12, beard: 'bushy' },
    '庞德': { weapon: 'poleblade', beard: 'short' },
    '魏延': { weapon: 'poleblade', skin: '#a8705a', beard: 'short' },
    '周仓': { weapon: 'poleblade', skin: '#7e5a40', beard: 'bushy', bulk: 1.1 },
    '关平': { weapon: 'poleblade', beard: 'none' },
    '甘宁': { weapon: 'dao', bells: true, beard: 'short' },
    '凌统': { weapon: 'twindao', beard: 'none' },
    '周泰': { weapon: 'dao', beard: 'short' },
    '姜维': { weapon: 'spear', beard: 'short' },
    '张郃': { weapon: 'spear', beard: 'short' },
    '高顺': { weapon: 'spear', beard: 'short' },
    '纪灵': { weapon: 'ji', weaponName: '三尖刀', beard: 'bushy' },
    '张绣': { weapon: 'spear', beard: 'short' },
    '公孙瓒': { weapon: 'spear', helm: 'plume', plume: '#f0f0f0', armor: '#dcdce4', beard: 'short' },
    '董卓': { weapon: 'sword', bulk: 1.3, belly: true, beard: 'bushy', helm: 'crown' },
    '曹操': { weapon: 'sword', weaponName: '倚天剑', beard: 'short', helm: 'crown' },
    '袁绍': { weapon: 'sword', helm: 'crown', beard: 'short' },
    '诸葛亮': { weapon: 'sword', helm: 'guan', robe: '#e6e2d4', beard: 'short' },
    '周瑜': { weapon: 'sword', beard: 'none' },
    '吕蒙': { weapon: 'dao', beard: 'short' },
    // 南中诸族
    '孟获': { culture: 'nanman', weapon: 'bigblade', bulk: 1.16, beard: 'bushy' },
    '祝融': { culture: 'nanman', weapon: 'twindao', female: true, beard: 'none' },
    '孟优': { culture: 'nanman', weapon: 'mace' },
    '兀突骨': { culture: 'nanman', weapon: 'mace', rattan: true, bulk: 1.3, height: 1.1, skin: '#6a4a36' },
    '带来洞主': { culture: 'nanman', weapon: 'spear' },
    '沙摩柯': { culture: 'nanman', weapon: 'mace', weaponName: '铁蒺藜骨朵', skin: '#8a4a34' },
  };

  // 文化缺省外观（DESIGN-V2 §6）：冠帽 helm、甲胄 torso（zha 札甲 / segm 环片甲 / scale 鱼鳞甲 / coat 袍服 / bare 赤膊）、
  // 袍色 coat（与势力色相混）、兵器 weapons（按姓名哈希挑选）、盾 shield（单手兵器时左手持盾）、饰物
  const CULTURE = {
    han: { helm: 'han', skin: '#e8b996', hair: '#16120f' },
    nanman: { helm: 'topknot', skin: '#a9714c', hair: '#120e0b', bareArms: true, hide: true },
    yi: { helm: 'yifeather', skin: '#a9714c', hair: '#120e0b', bareArms: true, paint: '#1e2c48', shells: true, weapons: ['spear', 'mace'] },
    wa: { helm: 'mizura', skin: '#e2b48e', hair: '#141010', torso: 'coat', coat: '#d8ccb0', weapons: ['tachi', 'tachi', 'spear'], shield: 'wood', magatama: true, beard: 'short' },
    korea: { helm: 'feather', skin: '#e8bb98', hair: '#151111', weapons: ['dao', 'spear', 'dao', 'shortji'] },
    steppe: { helm: 'fur', skin: '#d9a77e', hair: '#1b1410', torso: 'coat', coat: '#7a5634', fur: true, weapons: ['dao', 'spear', 'mace'], bow: true },
    seasia: { helm: 'goldcrown', skin: '#9b6a48', hair: '#120e0b', bareArms: true, gold: true, weapons: ['spear', 'dao'], shield: 'round', beard: 'none' },
    tarim: { helm: 'hutmao', skin: '#e3b494', hair: '#3a2416', torso: 'coat', coat: '#9a4a4a', weapons: ['sword', 'spear'] },
    kushan: { helm: 'pointed', skin: '#d6a07a', hair: '#24170f', torso: 'coat', coat: '#5a4a86', weapons: ['sword', 'lance'], gold: true },
    persia: { helm: 'tiara', skin: '#d9a47c', hair: '#1a110c', torso: 'scale', weapons: ['lance', 'mace', 'sword'], beard: 'bushy' },
    arab: { helm: 'kufiya', helmColor: '#ece4d0', skin: '#c58f66', hair: '#1a110c', torso: 'coat', coat: '#e8dfc8', weapons: ['spear', 'sword'], shield: 'round', beard: 'bushy' },
    roman: { helm: 'galea', skin: '#e4b48e', hair: '#3a2618', torso: 'segm', armor: '#b9bec6', weapons: ['gladius', 'gladius', 'sword'], shield: 'scutum', beard: 'none' },
    celt: { helm: 'celtic', skin: '#f0c8a6', hair: '#c0682e', torso: 'bare', paint: '#2a58b0', plaid: true, weapons: ['sword'], shield: 'oval', beard: 'long' },
    german: { helm: 'suebian', skin: '#efc6a4', hair: '#c49a4c', torso: 'coat', coat: '#6a5a46', fur: true, weapons: ['handaxe', 'spear', 'handaxe'], shield: 'round', beard: 'bushy' },
    sarmatian: { helm: 'conical', skin: '#e2b08a', hair: '#2a1a10', torso: 'scale', weapons: ['lance', 'lance', 'sword'] },
    // 第三版：天竺（坎达剑、长枪、长盾）、阿克苏姆 / 库施（长枪、长皮盾）、毛里（标枪、小圆盾）
    india: { helm: 'goldcrown', skin: '#a8724a', hair: '#141012', bareArms: true, gold: true, weapons: ['sword', 'spear', 'sword'], shield: 'long', beard: 'none' },
    africa: { helm: 'kufiya', helmColor: '#ece6d8', skin: '#6c4026', hair: '#0c0a0a', torso: 'coat', coat: '#ece6d8', weapons: ['spear', 'spear', 'sword'], shield: 'hide', beard: 'short' },
    moor: { helm: 'kufiya', helmColor: '#e8dcc0', skin: '#b07e54', hair: '#141012', torso: 'coat', coat: '#e0d4bc', weapons: ['spear', 'sword'], shield: 'round', beard: 'short' },
  };

  function hashStr(s) {
    let h = 2166136261 >>> 0;
    s = String(s || '');
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }

  // 解析外观：知名设定 > 文化缺省 > 能力值 + 姓名哈希
  function lookOf(gen, culture) {
    const name = (gen && gen.name) || '无名';
    const fix = LOOKS[name] || {};
    const WD = SG.WorldData;
    let cul = culture || fix.culture || (gen && gen.culture);
    if (!cul && WD && typeof WD.cultureOfGeneral === 'function') { try { cul = WD.cultureOfGeneral(name); } catch (e) { cul = null; } }
    if (!CULTURE[cul]) cul = SG.cultureBase && CULTURE[SG.cultureBase(cul)] ? SG.cultureBase(cul) : 'han';   // 未知文化按 core.js 的回退表
    let female = !!fix.female || (gen && (gen.sex === 'f' || gen.female === true));
    if (!female && !fix.culture && WD && typeof WD.sexOf === 'function' && SG.WorldInfo && SG.WorldInfo[name]) { try { female = WD.sexOf(name) === 'f'; } catch (e) { /* 忽略 */ } }
    const base = CULTURE[cul] || CULTURE.han;
    const war = warOf(gen), intel = Number(gen && gen.intel) || 50;
    const h = hashStr(name);
    let weapon = fix.weapon;
    if (!weapon) {
      if (war >= 85) weapon = ['poleblade', 'spear', 'ji', 'spear', 'axe', 'poleblade'][h % 6];
      else if (intel > war + 15) weapon = 'sword';
      else weapon = ['spear', 'sword', 'dao', 'spear', 'shortji'][h % 5];
      if (cul === 'nanman') weapon = war >= 80 ? 'bigblade' : 'mace';
      else if (base.weapons) weapon = base.weapons[(h >>> 5) % base.weapons.length];
    }
    const beards = ['none', 'short', 'short', 'long', 'bushy'];
    const look = {
      culture: cul,
      weapon,
      weaponName: fix.weaponName || WEAPONS[weapon].name,
      helm: fix.helm || (cul === 'han' && intel > war + 25 && war < 55 ? 'guan' : base.helm),
      helmColor: fix.helmColor || base.helmColor || null,
      plume: fix.plume || null,
      armor: fix.armor || base.armor || null,          // null = 势力色
      torso: fix.torso || (fix.bare ? 'bare' : base.torso) || 'zha',
      coat: fix.coat || base.coat || null,
      shield: WEAPONS[weapon].style === 'one' ? (fix.shield !== undefined ? fix.shield : base.shield || null) : null,
      paint: fix.paint || base.paint || null, plaid: !!base.plaid, fur: !!base.fur, magatama: !!base.magatama, shells: !!base.shells, gold: !!base.gold,
      metal: fix.metal || (war >= 90 ? '#c9a24e' : '#8e939c'),
      cape: fix.cape || null,
      robe: fix.robe || null,
      skin: fix.skin || base.skin,
      hair: fix.hair || base.hair,
      beard: female ? 'none' : fix.beard || (base.beard && (h >>> 3) % 4 ? base.beard : beards[(h >>> 3) % beards.length]),
      bulk: fix.bulk || M.clamp(0.95 + (war - 50) / 100 * 0.14 + ((h >>> 7) % 7 - 3) * 0.01, 0.9, 1.12),
      height: fix.height || (1 + ((h >>> 11) % 5 - 2) * 0.012),
      bare: !!fix.bare || (!fix.torso && base.torso === 'bare'), belly: !!fix.belly, bareArms: !!(fix.bareArms || base.bareArms),
      hide: !!(fix.hide || base.hide || (cul === 'nanman' && !fix.rattan)), rattan: !!fix.rattan,
      eyepatch: !!fix.eyepatch, bow: !!(fix.bow || (base.bow && !LOOKS[name])), bells: !!fix.bells, female, goldTip: !!fix.goldTip,
    };
    return look;
  }

  // 绝技名称：优先 opts.special / SG.Specials，否则按兵器给一个兜底名称
  const FALLBACK_SPECIAL = {
    '关羽': '青龙偃月斩', '张飞': '长坂怒吼', '赵云': '七进七出', '吕布': '天下无双', '黄忠': '百步穿杨', '典韦': '双戟护主',
    '马超': '锦马超枪', '许褚': '虎痴裸衣', '刘备': '双股连环', '孙策': '小霸王', '太史慈': '神亭酣斗',
  };
  const STYLE_SPECIAL = {
    guandao: '偃月斩', snake: '蛇矛乱刺', ji: '画戟横扫', spear: '百鸟朝凤', poleblade: '力劈华山', axe: '开山裂石', bigblade: '斩马横行',
    sword: '剑气纵横', dao: '旋风刀', shortji: '短戟连环', mace: '碎岳一击', twinsword: '双龙乱舞', twinji: '双戟乱舞', twindao: '双刀旋斩',
    gladius: '盾阵突刺', lance: '铁骑冲阵', handaxe: '旋斧劈', tachi: '直刀一闪',
  };
  function specialOf(gen, given, look) {
    let s = given || null;
    if (!s && SG.Specials && typeof SG.Specials.of === 'function') {
      try { s = SG.Specials.of(gen); } catch (e) { s = null; }
    }
    const name = (s && s.name) || FALLBACK_SPECIAL[gen && gen.name] || STYLE_SPECIAL[look.weapon] || '奋武一击';
    let color = s && (s.color || (s.fx && s.fx.color));
    if (typeof color !== 'string') color = null;
    return { name, color };
  }

  // ============================================================ 武技（第五版：每人两式，各有冷却；名将另有招牌技） --
  // 与绝技（怒气满）并行的两式「武技」：Q / E（触摸：左侧两键，带冷却环）。按兵器定两式，名将的招牌技替换其中一式。
  // 每式都有看得见的起手（刃口 / 身上的色光）与明确的克制关系——
  //   thrust 突刺：前冲一刺（远），专打后退 / 后撤步 / 走开的对手（追刺 ×1.3 并击倒）；可挡（被挡 −0.30 可反击）、可格开、可闪
  //   slam 崩山：举刃 0.40 秒（实际秒数，人人看得及）再劈——挡则破防，中则击倒；起手中挨轻击不退（霸体），中 / 重击照样打断；
  //              闪身、后撤、格开都克它，挥空收招长
  //   grab 擒拿：近身 0.10 秒抓摔，不可挡也不可格开——专克举防 / 蹲挡 / 格开架势 / 蓄力；对手判定中的出招先到则被打断，挥空破绽长
  //   evade 闪身：0.30 秒内刀箭不沾，躲过来招 →「看穿」：0.7 秒内下一击 ×1.25；擒拿照样抓得到；招牌技的闪身可带一记反手斩
  //   roar 战吼：吼 0.30 秒（可被打断），吼成：对手怒气 −25、自己 6 秒内伤害 ×1.10；对手在 2.4 米内又没举防 → 震慑 0.45 秒
  //   flurry 乱舞：短距离连斩四下（可挡可格开，被挡 −0.28）
  //   shot 射：后跃一箭 / 飞戟（远程，不可格开，可挡，可闪）
  //   sweep 横扫：长距离下段（须蹲挡），中则击倒
  //   buff 振奋：0.35 秒（可被打断）后一段时间的增益（许褚 裸衣、夏侯惇 拔矢啖睛、兀突骨 藤甲……）
  // 招式时序同 MOVES（基准秒，出招时钟按 spd 缩放；fixed 的起手按实际秒数）。规则随机数不在这里取。
  const SKILL_BASE = {
    thrust: { kind: 'thrust', name: '突刺', cd: 6.5, su: 0.24, act: 0.10, rec: 0.40, dmg: 4.6, reachK: 1.0, lunge: 1.4, push: 3.6, pushB: 3.0, stun: 0.42, hitstop: 0.10, adv: -0.14, chaseK: 1.3, type: 'M', clip: 'f_pierce', color: '#9fd8ff' },
    slam: { kind: 'slam', name: '崩山', cd: 10, su: 0.42, fixed: true, act: 0.10, rec: 0.55, dmg: 5.4, reachK: 1.05, lunge: 0.6, push: 4.0, pushB: 1.0, stun: 0.5, hitstop: 0.14, gb: true, knock: true, armorL: true, big: true, type: 'H', clip: 'f_cleave', color: '#ff6a3a' },
    grab: { kind: 'grab', name: '擒拿', cd: 9, su: 0.10, act: 0.06, rec: 0.50, dmg: 3.8, range: 0.7, stepIn: 0.35, drain: 5, hitstop: 0.14, knock: true, type: 'G', clip: 'm_bash', color: '#f0c060' },
    evade: { kind: 'evade', name: '闪身', cd: 5, ev: 0.34, iv0: 0.02, iv1: 0.30, move: -0.7, readK: 1.25, readT: 0.8, color: '#bfe8ff' },
    roar: { kind: 'roar', name: '战吼', cd: 15, su: 0.30, rec: 0.24, drain: 18, radius: 2.2, daze: 0.38, buffT: 4, dmgK: 1.05, color: '#ffb040' },
    flurry: { kind: 'flurry', name: '乱舞', cd: 7.5, su: 0.14, act: 0.36, rec: 0.42, n: 4, dmg: 1.7, reachK: 0.95, push: 0.8, pushEnd: 2.8, stun: 0.34, hitstop: 0.06, adv: -0.28, type: 'L', clip: 'f_flurry', color: '#ffe6a0' },
    shot: { kind: 'shot', name: '回身射', cd: 6, su: 0.22, act: 0.04, rec: 0.30, dmg: 4.2, speed: 26, hop: -0.8, stun: 0.36, push: 2.2, hitstop: 0.08, color: '#fff0c8' },
    sweep: { kind: 'sweep', name: '横扫', cd: 7, su: 0.22, act: 0.10, rec: 0.46, dmg: 4.8, reachK: 1.22, low: true, knock: true, push: 3.0, pushB: 1.6, stun: 0.42, hitstop: 0.10, adv: -0.30, type: 'M', clip: 'h_sweep', color: '#d8c080' },
    buff: { kind: 'buff', name: '振奋', cd: 20, su: 0.35, rec: 0.20, buffT: 7, dmgK: 1.12, color: '#ff9060' },
  };
  // 兵器 → 两式（弓将第二式改为「回身射」）
  const SKILL_KIT = {
    spear: ['thrust', 'evade'], snake: ['thrust', 'roar'], lance: ['thrust', 'roar'], staff: ['sweep', 'evade'], ji: ['sweep', 'slam'],
    guandao: ['slam', 'roar'], poleblade: ['slam', 'evade'], bigblade: ['slam', 'roar'], axe: ['slam', 'grab'],
    sword: ['evade', 'thrust'], dao: ['evade', 'grab'], tachi: ['evade', 'thrust'], gladius: ['grab', 'thrust'], shortji: ['thrust', 'grab'],
    mace: ['slam', 'grab'], club: ['slam', 'grab'], vajra: ['slam', 'roar'], handaxe: ['grab', 'slam'], fan: ['evade', 'roar'],
    twinsword: ['flurry', 'evade'], twinji: ['flurry', 'grab'], twindao: ['flurry', 'evade'],
  };
  const STYLE_KIT = { pole: ['thrust', 'slam'], one: ['evade', 'grab'], dual: ['flurry', 'evade'] };
  // 一句话说明（开打前的操作卡上用）：每式克谁、怕谁
  const SKILL_TIP = {
    thrust: '突进一刺，专追后撤', slam: '举刃破防，轻击打不断', grab: '擒拿，格挡格开都没用', evade: '闪过来招，反手更重',
    roar: '近身震慑，削其怒气', flurry: '贴身连斩', shot: '后跃放箭', sweep: '长柄横扫，打下盘', buff: '振奋，一时伤害提升',
  };
  // 武技键上的短名：中文取名字前两字；英文界面用该式的本名（词典里有整词，「七探」之类的半截名译不出）
  function skillShort(d) {
    try { if (SG.I18n && SG.I18n.isEn && SG.I18n.isEn()) return SKILL_BASE[d.kind].name; } catch (e) { /* 忽略 */ }
    return d.short;
  }
  // 兵器的叫法（同一式，不同兵器不同名）
  const SKILL_NAME = { gladius: { grab: '盾击' }, shortji: { thrust: '戟刺' }, lance: { thrust: '冲锋刺' }, staff: { sweep: '扫杖' }, axe: { slam: '开山' }, mace: { slam: '碎岳' }, club: { slam: '碎岳' }, handaxe: { grab: '撞摔' } };
  // 招牌技：base = 以哪一式为底，其余字段覆盖；strike = 闪身之后的反手斩
  const SIGNATURE = {
    '吕布': { base: 'sweep', name: '横扫千军', cd: 9, dmg: 5.6, reachK: 1.38, low: false, gb: true, color: '#ff4a3a' },
    '关羽': { base: 'evade', name: '拖刀计', cd: 9, move: -1.2, strike: { su: 0.10, act: 0.10, rec: 0.45, dmg: 6.6, reachK: 1.08, lunge: 1.3, knock: true, stun: 0.5, push: 3.8, hitstop: 0.14, type: 'H', clip: 'f_cleave', big: true }, color: '#4ad07a' },
    '张飞': { base: 'roar', name: '当阳怒吼', cd: 14, drain: 40, radius: 3.6, daze: 0.65, color: '#ff8030' },
    '赵云': { base: 'flurry', name: '七探盘蛇', cd: 8, n: 5, dmg: 1.55, reachK: 1.12, act: 0.42, color: '#e8f4ff' },
    '马超': { base: 'thrust', name: '锦马突骑', cd: 8, lunge: 2.4, dmg: 5.4, knock: true, color: '#f0f4ff' },
    '典韦': { base: 'grab', name: '古之恶来', cd: 9, range: 1.0, dmg: 6.8, armor: true, color: '#d8a040' },
    '许褚': { base: 'buff', name: '虎痴裸衣', cd: 22, buffT: 6.5, dmgK: 1.14, takeK: 1.12, armorL: true, color: '#ff7a50' },
    '黄忠': { base: 'shot', name: '定军一箭', cd: 10, su: 0.30, dmg: 6.0, gb: true, speed: 34, hop: -0.4, color: '#ffd860' },
    '太史慈': { base: 'shot', name: '短戟飞掷', cd: 7, su: 0.16, dmg: 4.8, speed: 22, hop: 0, proj: 'ji', color: '#e0e8f0' },
    '甘宁': { base: 'evade', name: '锦帆夜袭', cd: 8, move: 1.9, strike: { su: 0.06, act: 0.08, rec: 0.36, dmg: 5.0, reachK: 1.0, stun: 0.45, push: 3.0, hitstop: 0.10, type: 'M', clip: 'm_spin' }, color: '#ffcf40' },
    '孙策': { base: 'thrust', name: '霸王突', cd: 9, dmg: 5.2, armorL: true, knock: true, color: '#ff5a3a' },
    '夏侯惇': { base: 'buff', name: '拔矢啖睛', cd: 0, once: true, hpBelow: 0.5, heal: 8, rage: 30, buffT: 8, dmgK: 1.15, color: '#c83a2a' },
    '张辽': { base: 'roar', name: '威震逍遥', cd: 14, drain: 30, radius: 3.0, daze: 0.55, color: '#9ad0ff' },
    '周泰': { base: 'buff', name: '不屈', cd: 22, buffT: 8, takeK: 0.8, armorL: true, dmgK: 1.0, color: '#d8c8a0' },
    // 异域名将
    '马克西明': { base: 'grab', name: '色雷斯巨摔', cd: 9, range: 0.95, dmg: 6.6, armor: true, color: '#e0b060' },
    '兀突骨': { base: 'buff', name: '藤甲护身', cd: 22, buffT: 8, takeK: 0.78, armorL: true, dmgK: 1.0, color: '#b08040' },
    '芬恩': { base: 'roar', name: '芬尼亚战吼', cd: 14, drain: 30, radius: 3.0, daze: 0.55, color: '#7ad060' },
    '范师蔓': { base: 'thrust', name: '扶南象冲', cd: 8.5, lunge: 2.2, dmg: 5.2, knock: true, color: '#f0c050' },
    '迦梨迦罗': { base: 'flurry', name: '卡拉里连击', cd: 7.5, n: 5, dmg: 1.55, color: '#ffb060' },
    '孟获': { base: 'roar', name: '南蛮咆哮', cd: 14, drain: 30, radius: 3.0, daze: 0.55, color: '#e07040' },
    '阿尔达希尔': { base: 'thrust', name: '萨珊铁骑', cd: 8.5, lunge: 2.2, dmg: 5.0, armorL: true, knock: true, color: '#d8c070' },
    '轲比能': { base: 'shot', name: '回马箭', cd: 6, hop: -1.6, dmg: 4.6, color: '#f0e0b0' },
    '蹋顿': { base: 'shot', name: '回马箭', cd: 6, hop: -1.6, dmg: 4.6, color: '#f0e0b0' },
    '祝融': { base: 'shot', name: '飞刀', cd: 6, su: 0.18, dmg: 4.2, speed: 24, hop: -0.3, proj: 'knife', color: '#ff9a70' },
  };
  // 一式的规则数据（缓存）：mv 为命中判定 / 画面共用的招式数据（同 MOVES 的字段）
  const SKILL_CACHE = new Map();
  function skillMove(d) {
    const s = d.strike;
    if (d.kind === 'evade') {
      if (!s) return { kind: 'skill', type: '', line: 'mid', startup: d.ev, active: 0.0001, recovery: 0.06, dmg: 0, noHit: true, hmax: 9, hitH: 'mid' };
      return { kind: 'skill', type: s.type || 'M', line: 'mid', startup: s.su, active: s.act, recovery: s.rec, dmg: s.dmg, stun: s.stun || 0.45, push: s.push || 3, pushB: s.pushB || 1.6,
        reachK: s.reachK || 1, hitstop: s.hitstop || 0.1, hmax: 1.5, hitH: 'mid', clip: s.clip || 'f_cleave', knock: !!s.knock, big: !!s.big, adv: -0.32, evStrike: true };
    }
    if (d.kind === 'roar' || d.kind === 'buff') return { kind: 'skill', type: '', line: 'mid', startup: d.su, active: 0.0001, recovery: d.rec, dmg: 0, noHit: true, hmax: 9, hitH: 'mid' };
    const mv = { kind: 'skill', type: d.type || 'M', line: d.low ? 'low' : 'mid', startup: d.su, active: d.act, recovery: d.rec, dmg: d.dmg, stun: d.stun || 0.4, push: d.push || 2.5, pushB: d.pushB || d.push || 2,
      reachK: d.reachK || 1, hitstop: d.hitstop || 0.1, hmax: d.kind === 'sweep' ? 0.9 : 1.5, hitH: d.low ? 'mid' : d.kind === 'slam' ? 'high' : 'mid', clip: d.clip || 'light3',
      knock: !!d.knock, big: !!d.big || !!d.gb, gb: !!d.gb, tip: false };
    if (typeof d.adv === 'number') mv.adv = d.adv;
    if (d.kind === 'grab') { mv.grab = true; mv.noParry = true; }
    if (d.kind === 'shot') { mv.noHit = true; mv.shot = true; }
    if (d.kind === 'flurry') { mv.hits = []; for (let k = 0; k < d.n; k++) mv.hits.push(d.act * k / d.n); mv.pushEnd = d.pushEnd || 2.8; }
    return mv;
  }
  function skillDef(id, wkey, sig) {
    const key = id + '|' + wkey + '|' + (sig || '');
    let d = SKILL_CACHE.get(key);
    if (d) return d;
    const base = SKILL_BASE[id];
    d = Object.assign({ id }, base);
    const nm = SKILL_NAME[wkey] && SKILL_NAME[wkey][id];
    if (nm) d.name = nm;
    if (sig) { const s = SIGNATURE[sig]; Object.assign(d, s, { kind: base.kind, id: 'sig', sig: true }); delete d.base; }
    d.short = d.name.length <= 2 ? d.name : d.name.slice(0, 2);
    d.mv = Object.freeze(skillMove(d));
    Object.freeze(d);
    SKILL_CACHE.set(key, d);
    return d;
  }
  // 一名武将的两式：兵器定两式（弓将第二式「回身射」）；有招牌技则替换同底的一式，否则替换第二式
  function skillKitOf(gen, look, wkey, style) {
    const kit = (SKILL_KIT[wkey] || STYLE_KIT[style] || STYLE_KIT.one).slice();
    if (look && look.bow && kit[1] !== 'shot') kit[1] = 'shot';
    const name = gen && gen.name, sig = name && SIGNATURE[name] ? name : null;
    const out = kit.map(id => skillDef(id, wkey, null));
    if (sig) {
      const b = SIGNATURE[sig].base, at = kit.indexOf(b);
      out[at >= 0 ? at : 1] = skillDef(b, wkey, sig);
      if (out[0].kind === out[1].kind) out[at >= 0 ? 1 - at : 0] = skillDef(b === 'evade' ? 'grab' : 'evade', wkey, null);
    }
    return out;
  }

  // 电脑的性格（第五版）：猛攻 fierce / 稳守 steady / 诡变 wily / 常 plain。名将按演义的性情，其余按 武力 / 智力 与姓名哈希。
  // 性格改的是打法的偏好（出手的积极度、举防、武技的取舍），不加技巧：技巧仍只看武力
  const PERSONA_FIX = {
    '张飞': 'fierce', '吕布': 'fierce', '许褚': 'fierce', '典韦': 'fierce', '马超': 'fierce', '孙策': 'fierce', '夏侯惇': 'fierce', '魏延': 'fierce', '华雄': 'fierce',
    '颜良': 'fierce', '文丑': 'fierce', '孟获': 'fierce', '兀突骨': 'fierce', '马克西明': 'fierce', '庞德': 'fierce', '潘凤': 'fierce', '周泰': 'fierce', '沙摩柯': 'fierce',
    '关羽': 'steady', '赵云': 'steady', '黄忠': 'steady', '张辽': 'steady', '徐晃': 'steady', '刘备': 'steady', '司马懿': 'steady', '高顺': 'steady', '于禁': 'steady', '陆逊': 'steady',
    '甘宁': 'wily', '曹操': 'wily', '周瑜': 'wily', '诸葛亮': 'wily', '姜维': 'wily', '凌统': 'wily', '祝融': 'wily', '张郃': 'wily', '吕蒙': 'wily', '贾诩': 'wily',
    '太史慈': 'plain', '关平': 'plain', '芬恩': 'fierce', '轲比能': 'wily', '蹋顿': 'fierce',
  };
  const PERSONA_NAME = { fierce: '猛攻', steady: '稳守', wily: '诡变', plain: '' };
  function personaOf(gen) {
    const name = gen && gen.name;
    if (name && PERSONA_FIX[name]) return PERSONA_FIX[name];
    const war = warOf(gen), intel = Number(gen && gen.intel) || 50, h = hashStr(name || '') >>> 9;
    if (intel >= war + 12) return h % 3 === 0 ? 'steady' : 'wily';
    if (war >= 84 && intel < 58) return h % 3 === 0 ? 'plain' : 'fierce';
    return ['plain', 'plain', 'fierce', 'steady', 'wily'][h % 5];
  }

  // ============================================================ 装备（DUEL_ITEM_EFFECTS，INTEGRATION §8） --
  // 每名武将的单挑数值：SG.Gear.duelMods(gen)（ITEMS §3.3；未载入装备时为空）+ 官职 critDuel / dmgDuel（SG.Mods 提供者）
  // + 宿敌加伤（ENGAGEMENT），按全合一预算裁剪。返回 { war, hp, dmg, crit, critMul, reachK, parry, guard, spd, move, abil, src }
  // given：直接给一份 SG.Gear.duelMods 的结果（测试 / 武林大会预先算好的），不再向 SG.Gear 要
  // 预算的三个数（与 js/items.js 同源：装备模块算好的 budget.limit 优先，否则读 Balance.Decisions；宽松方案 8 时体力 12、能力体力 6）
  function budgetCaps(bud) {
    const Dc = (SG.Balance && SG.Balance.Decisions) || {}, IC = SG.Items && SG.Items.CFG;
    let total = bud && typeof bud.limit === 'number' && bud.limit > 0 ? bud.limit : IC && typeof IC.duelBudget === 'number' ? IC.duelBudget
      : typeof Dc.duelBudget === 'number' && Dc.duelBudget > 0 ? Dc.duelBudget : DUEL_BUDGET.TOTAL;
    const lo = Dc.duelBudgetLoose, loose = lo && typeof lo.budget === 'number' && total >= lo.budget - 1e-9 ? lo : null;
    const hp = loose && typeof loose.gearHp === 'number' ? loose.gearHp : IC && IC.duel && typeof IC.duel.gearHp === 'number' ? IC.duel.gearHp : DUEL_BUDGET.HP_CAP;
    const ab = loose && typeof loose.abilityHp === 'number' ? loose.abilityHp : IC && IC.duel && typeof IC.duel.abilityHp === 'number' ? IC.duel.abilityHp : DUEL_BUDGET.ABIL_HP_CAP;
    return { total, hp, ab };
  }
  function duelModsOf(gen, foeGen, given) {
    const out = { war: null, hp: 0, dmg: 0, crit: 0, critMul: 0, reachK: 0, parry: 0, guard: 0, guardBreak: 0, spd: 0, move: 0, abil: [], abilHp: 0, weapon: null, trimmed: false };
    let m = given || null;
    if (!given) { try { if (SG.Gear && typeof SG.Gear.duelMods === 'function') m = SG.Gear.duelMods(gen, foeGen) || null; } catch (e) { m = null; } }
    const Mo = SG.Mods;
    const z = (name, a, b) => { try { return Mo && typeof Mo.z === 'function' ? Mo.z(name, a, b) || 0 : 0; } catch (e) { return 0; } };
    const num = v => (typeof v === 'number' && isFinite(v) ? v : 0);
    const bc = budgetCaps(m && m.budget);
    out.budget = bc.total; out.abilCap = bc.ab;
    if (m) {
      // SG.Gear.duelMods（js/items.js）的格式：hp = 总体力（100 + 装备体力）、dmg / spd / move 为小数、guardPP 为格挡点（pp）、
      // critDuel / critMulDuel 为小数；伤害项已含官职与宿敌，预算也已按 INTEGRATION §8.3 裁过（此处再裁一次，结果相同）
      const bud = m.budget || null;
      if (typeof m.war === 'number') out.war = m.war;
      const gearHp = bud && typeof bud.gearHp === 'number' ? bud.gearHp : num(m.hp) >= 50 ? num(m.hp) - 100 : num(m.hp);
      out.hp = M.clamp(gearHp, 0, bc.hp);
      const dmgPct = bud && typeof bud.dmg === 'number' ? bud.dmg : num(m.dmg) * 100;
      out.dmg = M.clamp(dmgPct, 0, DUEL_BUDGET.DMG_ALL_CAP);
      out.crit = Math.max(0, num(m.critDuel));
      out.critMul = M.clamp(num(m.critMulDuel), 0, CRIT.MUL_CAP);
      out.reachK = M.clamp(num(m.reachK), 0, DUEL_BUDGET.REACH_CAP);
      out.parry = M.clamp(num(m.parry), 0, DUEL_BUDGET.PARRY_CAP);
      out.guard = M.clamp(typeof m.guardPP === 'number' ? m.guardPP : 0, 0, DUEL_BUDGET.GUARD_CAP);
      out.guardBreak = M.clamp(num(m.guardBreak), 0, 0.12);
      out.spd = M.clamp(num(m.spd) * 100, DUEL_BUDGET.SPD_LO, DUEL_BUDGET.SPD_HI);
      out.move = M.clamp(num(m.move) * 100, 0, DUEL_BUDGET.MOVE_CAP);
      out.weapon = m.weapon || null;
      for (const a of m.abilities || []) {
        const id = a && (a.t || a.id || a.kind);
        if (!id || DUEL_ITEM_EFFECTS.indexOf(id) < 0) continue;     // 白名单之外的一律不读
        out.abil.push(a);
      }
      out.abilHp = M.clamp(typeof m.abilityHp === 'number' ? m.abilityHp : 0, 0, bc.ab);
      // 会心之能（dCrit）：装备的会心率 / 会心伤害若未折进 critDuel / critMulDuel，则在此并入（仍受上限）
      for (const a of out.abil) if ((a.t || a.id || a.kind) === 'dCrit') {
        if (!out.crit && a.crit) out.crit = num(a.crit) / 100;
        if (!out.critMul && a.critDmg) out.critMul = M.clamp(num(a.critDmg) / 100, 0, CRIT.MUL_CAP);
      }
    } else {
      if (Mo && typeof Mo.duelWar === 'function' && gen && typeof gen.war === 'number') { try { out.war = Mo.duelWar(gen); } catch (e) { out.war = null; } }
      // 没有装备模块：官职（TITLES §7.5）与宿敌（ENGAGEMENT）的单挑加成直接从 SG.Mods 读（小数或百分数都认）
      const pct = v => (Math.abs(v) <= 0.2 ? v * 100 : v);
      out.dmg = Math.min(DUEL_BUDGET.DMG_ALL_CAP, Math.min(2, pct(z('titleDmgDuel', gen))) + Math.min(4, pct(z('rivalDmgDuel', gen, foeGen))));
      const tc = z('titleCritDuel', gen);
      out.crit = tc > 0.2 ? tc / 100 : tc;
    }
    // 第七版特技：斗将的伤害（百分数，与官职、宿敌同一个上限；超出预算时与其他伤害项一样被裁）
    if (Mo && typeof Mo.z === 'function' && gen) out.dmg = Math.min(DUEL_BUDGET.DMG_ALL_CAP, out.dmg + Mo.z('trait', gen, 'duelDmg'));
    out.crit = Math.min(CRIT.ITEM_CAP, out.crit);
    // 预算：dmg + 0.4 × (hp + abilHp + 0.5 × guard) ≤ 6，先减体力、再减格挡、再减伤害（与 js/items.js 同序）
    const over = () => out.dmg + 0.4 * (out.hp + out.abilHp + 0.5 * out.guard) - bc.total;
    let ex = over();
    if (ex > 1e-9) { out.trimmed = true; out.hp -= Math.min(out.hp, ex / 0.4); ex = over(); }
    if (ex > 1e-9) { out.guard -= Math.min(out.guard, ex / 0.2); ex = over(); }
    if (ex > 1e-9) { out.dmg = Math.max(0, out.dmg - ex); }
    out.hp = Math.round(out.hp * 100) / 100;
    return out;
  }
  // 神兵之能（白名单内的几种在此解释；dProc / dProjectile / dParry.guardWindow 待 ITEMS 落地后接上，见报告）
  function abilOf(f, id) { for (const a of f.abil) if ((a.t || a.id || a.kind) === id) return a; return null; }

  // ============================================================ 逻辑：武将 --
  const NOHELD = { x: 0, up: false, down: false, light: false, medium: false, heavy: false, guard: false, special: false, parry: false, dash: 0, skill1: false, skill2: false };
  const SKILL_OPEN = 1.0;          // 开场 1 秒后武技才能用（不在第一刀之前就互放武技）
  const PRESS_KEYS = ['light', 'medium', 'heavy'];
  const KEY_TYPE = { light: 'L', medium: 'M', heavy: 'H' };
  const TYPE_KEY = { L: 'light', M: 'medium', H: 'heavy' };
  const DEFAULT_SEQ = 'LMLMH';

  class Fighter {
    constructor(idx, gen, look, opts) {
      opts = opts || {};
      this.idx = idx;
      this.gen = gen;
      const dm = opts.mods || duelModsOf(gen, opts.foe);
      this.dm = dm;
      this.war = dm.war !== null && dm.war !== undefined ? M.clamp(dm.war, 1, 120) : warOf(gen);
      this.look = look;
      const dw = dm.weapon;
      const dkey = dw ? String(dw.key || dw).replace('*', '') : '';
      this.wpn = (dkey && WEAPONS[dkey]) || (dw && dw.reach && dw.style ? { name: dw.name || '神兵', style: dw.style, reach: M.clamp(+dw.reach, 1.5, 2.15), pow: 1 } : null) || WEAPONS[look.weapon] || WEAPONS.sword;
      this.pow = (this.wpn.pow || 1) * (1 + dm.dmg / 100);
      this.reach = this.wpn.reach * (1 + dm.reachK);
      this.spd = actSpeed(this.war) * (STYLE_SPD[this.wpn.style] || 1) * (1 + dm.spd / 100) * ANIM_SPD;
      this.stunK = stunK(this.war);
      this.walk = walkSpeed(this.war) * (1 + dm.move / 100);
      this.hpMax = 100 + dm.hp;
      this.guardRed = Math.min(0.86, 0.80 + dm.guard / 100);
      this.critAdd = dm.crit; this.critK = CRIT.K + dm.critMul;
      this.chipK = 1 + (dm.guardBreak || 0);   // 破防之能（dGuardBreak）：被挡时的削血 +%
      this.abil = dm.abil || [];
      const gbf = abilOf(this, 'dGuardBreakFull');
      this.gbMin = gbf ? M.clamp(+gbf.minCharge || 0.85, 0.75, 1) : 0.85;   // 满蓄破防所需蓄力
      this.burnT = 0; this.burnDps = 0; this.noRegenUntil = 0; this.fromDash = false; this.healed = 0;
      this.x = idx === 0 ? -2.3 : 2.3;
      this.y = 0; this.vx = 0; this.vy = 0;
      this.face = idx === 0 ? 1 : -1;
      this.hp = this.hpMax; this.rage = 0;
      const ra = abilOf(this, 'dRage');
      if (ra && ra.start) this.rage = M.clamp(+ra.start <= 1 ? +ra.start * 100 : +ra.start, 0, 50);   // start 为怒气条的比例（ITEMS：0–0.3）
      this.rageK = ra && ra.gainK ? M.clamp(+ra.gainK, 1, 1.3) : 1;
      this.state = 'idle'; this.t = 0; this.seq = 0;
      this.mv = null;         // 当前招式的数据（MOVES / STEP 的一项）
      this.hitIdx = 0;        // 本招已命中段数
      this.charge = 0;        // 重击蓄力 0..1
      this.stun = 0;          // 当前硬直时长
      this.invuln = 0;
      this.combo = 0;         // 连击数（对手连续处于受击硬直）
      this.airUsed = false;
      this.dashDir = 0;
      this.ko = false;
      this.ctrl = null;       // { held, taps }
      this.h = NOHELD;        // 本步读到的按住状态
      this.prev = { x: 0, up: false, down: false, light: false, medium: false, heavy: false, special: false, guard: false, parry: false, skill1: false, skill2: false };
      // 格开
      this.parryW = parryWindow(this.war) + dm.parry;   // 有效窗口（秒）
      const dp = abilOf(this, 'dParry');
      if (dp && dp.window) this.parryW += Math.min(DUEL_BUDGET.PARRY_CAP - dm.parry, Math.max(0, +dp.window));
      this.parryCdK = dp && dp.cdMinus ? Math.max(0, PARRY_CD - Math.min(0.5, +dp.cdMinus)) : PARRY_CD;
      const dc = abilOf(this, 'dCounter') || (dp && dp.counterK ? { k: dp.counterK } : null);
      this.counterK = dc && dc.k ? Math.min(DUEL_BUDGET.COUNTER_CAP, Math.max(COUNTER_K, +dc.k)) : COUNTER_K;
      this.parryReadyAt = 0;  // 冷却结束的时刻（sim.clock）
      this.counterUntil = 0;  // 反击窗口截止（sim.clock）：此间第一击 ×1.5、不可挡
      this.hsParryAt = -9;    // 受击硬直中按下格开的时刻（只对连段第 3 步起有效，§9.1）
      this.hsParrySeq = -1;
      this.hitH = 'mid';      // 最近一次受击的部位与方向（受击动画用）
      this.hitBack = false;
      this.buf = { light: -9, medium: -9, heavy: -9, ovh: -9, jump: -9, special: -9, dash: -9, parry: -9, sk1: -9, sk2: -9 };
      this.pq = [];           // 本步新到的 L / M / H 按键 [{ type, t }]（连段的锁定在 'str' 状态里处理）
      this.klPend = null;     // K / L 同按的等待 { key, t }
      this.lastTap = { dir: 0, t: -9 };
      this.low = false;       // 蹲（↓）：蹲挡下段、输给上段
      this.pgT = -9;          // 后退格挡（近身判定）最近一次有威胁的时刻
      this.xSide = idx === 0 ? 1 : -1; this.xAt = -9;   // 对手在哪一侧；最近一次越身的时刻（越身宽限）
      // 招式谱（§8，五式）：seqStr 5 个 L/M/H；strIdx 0–4 = 当前连段步（4 = 终结技），−1 = 不在连段中
      const ce = SG.Combos && typeof SG.Combos.of === 'function' ? (function () { try { return SG.Combos.of(gen); } catch (e) { return null; } })() : null;
      this.combo8 = ce;
      this.seqStr = ce ? ce.seq : DEFAULT_SEQ;
      this.kStr = ce ? ce.kStr : 1;
      this.finName = ce ? ce.finisher.name : '';
      this.strIdx = -1; this.strOn = false;   // strOn：这一招是不是连段（单出的 L / M 为 false）
      this.assist = false;    // 连段宽容（ASSIST；DuelGame 给玩家操作的一方打开）
      this.strHold = null; this.holdQ = [];   // 宽容：提前按下、待窗口打开再生效的键 { type, t, step }（strHold 是本式之后那一式的；holdQ 排在更后面的）
      this.chainGrace = null;                 // 宽容：这一式收招完了、还能接下一式的余裕 { step, until, entry, s1 }
      this.lockType = ''; this.pressAt = 0; this.lockBeat = false; this.lockT = 0;
      this.winOpen = 0; this.winClose = 0; this.cp = 0;
      this.delayT = 0; this.delaying = false; this.delayed = false;
      this.blockedRun = 0;    // 本串连续被挡的步数（压制破防）
      this.strHits = 0;       // 本串命中（未被挡）的步数
      this.strAllBeat = true; // 本串每步都踩准
      this.deflectUsed = false;
      this.strEnded = false;  // 本串已在当前这一步结束（未按 / 按错）
      this.seenMask = 0;      // 本场出过的招式谱步（见识：res.seenSteps）
      this.stats = { swings: 0, hits: 0, guarded: 0, taken: 0, parryTries: 0, parries: 0, parried: 0, counters: 0, whiffs: 0, parryBy: { stance: 0, guard: 0, hitstun: 0 },
        strings: 0, stringHits: 0, fullStrings: 0, breaks: 0, broken: 0, crits: 0, critDmg: 0, unguarded: 0, dmg: 0, guardCrushes: 0, lows: 0, overheads: 0, lowsBlocked: 0, ovhBlocked: 0, early: 0, late: 0, onBeat: 0, delays: 0, abilGain: 0,
        skills: 0, skillHits: 0, skillDmg: 0, evades: 0, grabs: 0, locks: 0, lockWins: 0, dazes: 0, dazed: 0, chases: 0 };   // abilGain：神兵之能折合的体力（回复 + 多打出的伤害 + 少挨的伤害，(15) 量）
      this.parryFrom = '';    // 进入格开架势前的状态（统计格开途径）
      this.bow = !!look.bow;  // 弓将（黄忠、夏侯渊）：绝技为连珠箭（远程），不突进
      // 武技（第五版）：两式，各自冷却（readyAt：sim.clock）；opts.skills === false → 不带武技（测试 / 对照）
      this.wkey = dkey && WEAPONS[dkey] ? dkey : WEAPONS[look.weapon] ? look.weapon : '';
      this.skills = opts.skills === false ? [] : skillKitOf(gen, look, this.wkey, this.wpn.style).map((def, i) => ({ def, i, readyAt: 0, used: 0 }));
      this.skill = null; this.skI = -1; this.skFx = false;   // 施展中的一式
      this.buffUntil = 0; this.buffDef = null;               // 战吼 / 振奋的增益
      this.readUntil = 0; this.readK = 1;                    // 闪身看穿：下一击加伤
      this.lockN = 0;                                        // 拼刀：本步的连按次数
      this.persona = opts.persona || personaOf(gen);
    }
    get grounded() { return this.y <= 0 && this.vy <= 0; }
    // 出招阶段：'startup' | 'active' | 'recovery' | null
    get phase() {
      const mv = this.mv;
      if (!mv) return null;
      const su = suOf(this);
      if (this.t < su) return 'startup';
      if (this.t < su + mv.active) return 'active';
      return 'recovery';
    }
    // 当前招式的类型（L / M / H）与线（mid / low / overhead）
    get atype() { return this.mv ? this.mv.type || '' : ''; }
    get line() { return this.mv ? lineOf(this.mv) : ''; }
  }

  // ============================================================ 逻辑：对战 --
  class Sim {
    // opts（第四版）：{ aiKnow: Map(姓名 → 位掩码)（同一场战斗 / 同一届大会里电脑的见识，可变）, crit: false（测试：关掉单挑会心，照取随机数）,
    //                   modsA / modsB（测试：直接给定装备数值，同 duelModsOf 的返回）, limit（秒；演武为 Infinity） }
    constructor(genA, genB, lookA, lookB, opts) {
      opts = opts || {};
      this.opts = opts;
      const sko = opts.skills !== false && DuelGame.skillsOn !== false;   // 武技（第五版）；opts.skills === false 或 DuelGame.skillsOn = false → 第四版原样
      this.skillsOn = sko;
      this.f = [new Fighter(0, genA, lookA, { mods: opts.modsA, foe: genB, skills: sko, persona: opts.personaA }), new Fighter(1, genB, lookB, { mods: opts.modsB, foe: genA, skills: sko, persona: opts.personaB })];
      this.mom = 0;               // 气势 −1..1（正 = 甲方占上风；只用于画面与观众）
      this.lock = null;           // 拼刀 { t, m, x }
      this.time = 0;              // 战斗计时（秒）
      this.clock = 0;             // 逻辑总时钟（含定格），供输入缓冲与 AI 感知
      this.limit = opts.limit || TIME_LIMIT;
      this.running = false;       // false：开场 / 结束演出（不接受操作）
      this.result = null;         // { winner, kind }
      this.endT = 0;              // 结果判定后经过的时间
      this.hitstop = 0;
      this.freeze = [0, 0];       // 绝技起手：对手定格
      this.events = [];
      this.log = [];
      this.hist = [[], []];       // 供 AI 延迟感知的历史快照
      this.histN = 90;
      this.steps = 0;
      this.shots = [];            // 飞行中的箭（弓将绝技）：{ id, owner, x, y, vx, fin, n }
      this.shotId = 0;
      this.critOn = opts.crit !== false && DuelGame.critEnabled !== false;
      // 慑敌之能（dFear）：对手出招略慢
      for (const f of this.f) { const fe = abilOf(this.f[1 - f.idx], 'dFear'); if (fe && fe.foeSpdK) f.spd *= M.clamp(+fe.foeSpdK, 0.94, 1); }
      this.aiKnow = opts.aiKnow || null;
      // 会战中途的单挑（js/duel-plug.js）：带伤上场 start [甲, 乙]（体力的几成）、力道 power [甲, 乙]（每击 ×）
      this.f.forEach((f, i) => { if (opts.start) f.hp = f.hpMax * M.clamp(+opts.start[i] || 1, 0.05, 1); if (opts.power) f.pow *= M.clamp(+opts.power[i] || 1, 0.2, 5); if (opts.wit && opts.wit[i]) f.wit = +opts.wit[i]; if (opts.rage) f.rage = Math.max(f.rage, M.clamp(+opts.rage[i] || 0, 0, 50)); });
    }
    other(f) { return this.f[1 - f.idx]; }
    actionable(f) { return f.state === 'idle' || f.state === 'walk'; }
    parryReady(f) { return this.clock >= f.parryReadyAt; }
    parryCd(f) { return Math.max(0, f.parryReadyAt - this.clock); }   // 剩余冷却（秒）
    countering(f) { return f.counterUntil > this.clock; }
    emit(e) { this.events.push(e); if (this.events.length > 200) this.events.shift(); }

    // 推进一个逻辑步长
    step(dt) {
      dt = dt || DT;
      this.steps++;
      if (this.hitstop > 0) { this.hitstop -= dt; return; }
      this.clock += dt;
      const [a, b] = this.f;
      if (this.running && !this.result) {
        for (const f of this.f) if (f.ctrl && f.ctrl.update) f.ctrl.update(dt, this);
      }
      // 定格状态在步首统一判定（与更新顺序无关，避免先后手偏差）
      const fz0 = this.freeze[0] > 0, fz1 = this.freeze[1] > 0;
      if (fz0) this.freeze[0] -= dt;
      if (fz1) this.freeze[1] -= dt;
      if (!fz0) this.updateFighter(a, b, dt);
      if (!fz1) this.updateFighter(b, a, dt);
      if (!fz0) this.physics(a, dt);
      if (!fz1) this.physics(b, dt);
      this.separate(a, b);
      // 越身：对手换到另一侧的时刻（此后 0.10 秒内两个方向都算后退格挡，§6.3）
      for (const f of this.f) { const o = this.other(f), s = o.x > f.x ? 1 : o.x < f.x ? -1 : f.xSide; if (s !== f.xSide) { f.xSide = s; f.xAt = this.clock; } }
      let ha = !fz0 ? this.hitCheck(a, b) : null;
      let hb = !fz1 ? this.hitCheck(b, a) : null;
      // 擒拿与出刀同一步到：刀先到（擒拿落空）；两记能拼刀的招同时（或差不到 LOCK.NEAR 秒）相交 → 拼刀
      if (ha && hb && !!ha.grab !== !!hb.grab) { if (ha.grab) ha = null; else hb = null; }
      if (this.skillsOn && !this.result && (ha || hb) && !(ha && ha.grab) && !(hb && hb.grab)) {
        if ((ha && hb && this.clashable(a, ha.mv) && this.clashable(b, hb.mv)) || (ha && !hb && this.clashable(a, ha.mv, true) && this.nearClash(b, a)) || (hb && !ha && this.clashable(b, hb.mv, true) && this.nearClash(a, b))) {
          this.startLock(a, b); ha = hb = null;
        }
      }
      if (ha) this.hit(a, b, ha);
      if (hb) this.hit(b, a, hb);
      if (this.lock) this.updateLock(a, b, dt);
      if (this.shots.length) this.updateShots(dt);
      if (this.running && !this.result) {
        this.time += dt;
        if (this.mom) this.mom -= Math.sign(this.mom) * Math.min(Math.abs(this.mom), MOMENTUM.DECAY * dt);
        for (const f of this.f) {
          f.rage = Math.min(100, f.rage + dt * 0.7);
          if (f.abil.length) this.abilTick(f, dt);
          if (f.burnT > 0) { f.burnT -= dt; if (f.hp > 1) { const hp0 = f.hp; f.hp = Math.max(1, f.hp - f.burnDps * dt); this.f[1 - f.idx].stats.abilGain += hp0 - f.hp; } }   // 灼烧（dProc burn）：不致命
        }
        if (this.time >= this.limit) this.timeUp();
      }
      if (this.result) this.endT += dt;
      this.record();
    }
    // 神兵之能的回复（吸血 + 回春）每场合计至多「能力体力」上限（缺省 4，宽松预算 6；budgetCaps）点体力（COMBAT-V4 §3：能力体力 ≤ 4 / 场）
    healLeft(f) { return Math.max(0, (f.dm.abilCap || DUEL_BUDGET.ABIL_HP_CAP) - f.healed); }
    // 神兵之能的每步效果（dRegen：按条件回复体力）
    abilTick(f, dt) {
      const r = abilOf(f, 'dRegen');
      if (r && f.hp > 0 && !f.ko && this.clock >= f.noRegenUntil) {
        const ok = r.cond === 'guarding' ? (f.state === 'guard' || f.state === 'guardstun') : r.cond === 'grounded' ? f.grounded : true;
        if (ok) { const hp0 = f.hp; f.hp = Math.min(f.hpMax, f.hp + Math.min(Math.min(0.8, +r.hpPerSec || 0) * dt, this.healLeft(f))); f.healed += f.hp - hp0; f.stats.abilGain += f.hp - hp0; }
      }
    }

    record() {
      for (const f of this.f) {
        const H = this.hist[f.idx];
        const mv = f.mv;
        H.push({ clock: this.clock, state: f.state, x: f.x, y: f.y, vx: f.vx, seq: f.seq, t: f.t, phase: f.phase, atk: !!mv && f.phase !== 'recovery', charge: f.charge,
          step: f.strOn ? f.strIdx : -1, type: f.atype, line: f.line, low: f.low, delaying: f.delaying, sk: f.state === 'skill' && f.skill ? f.skill.kind : '' });
        if (H.length > this.histN) H.shift();
      }
    }
    // 延迟 delay 秒之前看到的对手状态
    seen(idx, delay) {
      const H = this.hist[idx];
      if (!H.length) return null;
      const want = this.clock - delay;
      for (let i = H.length - 1; i >= 0; i--) if (H[i].clock <= want) return H[i];
      return H[0];
    }

    setState(f, s) {
      f.state = s; f.t = 0; f.seq++;
      f.hitIdx = 0;
      f.mv = MOVES[s] || null;
      if (s !== 'str') { f.strOn = false; f.strIdx = -1; f.lockType = ''; f.delaying = false; f.strHold = null; if (s !== 'idle' && s !== 'walk') f.holdQ.length = 0; }
      if (s !== 'skill') { f.skill = null; f.skI = -1; }
      f.stepIn = false;
    }
    // 平时的落脚状态：举防（防键或后退且有威胁）→ 蹲 → 站
    rest(f, h) {
      const o = this.other(f);
      if (h.guard || (h.x !== 0 && h.x === -f.face && this.threat(f, o))) { this.setState(f, 'guard'); f.low = MIXUPS && !!h.down; f.pgT = this.clock; return; }
      if (MIXUPS && h.down && f.grounded) { this.setState(f, 'crouch'); f.low = true; return; }
      this.setState(f, 'idle');
    }

    // 读取输入沿：按下瞬间或期间的点击计数（第四版：L / M / H 三键、↓、K+L 跃劈，§5–§6）
    readInput(f) {
      const c = f.ctrl;
      const h = (this.running && !this.result && c && c.held) ? c.held : NOHELD;
      const taps = (this.running && !this.result && c && c.taps) ? c.taps : null;
      const now = this.clock, p = f.prev;
      f.h = h;
      f.pq.length = 0;
      const edge = k => (h[k] && !p[k]) || (taps && taps[k] > 0);
      if (f.klPend && now - f.klPend.t > KL_WAIT + 1e-9) f.klPend = null;
      for (const k of PRESS_KEYS) if (edge(k)) this.press(f, k, now);
      if (taps && taps.ovh > 0) { f.buf.ovh = now; f.pq.push({ type: 'O', first: 'M', t: now }); }
      if (edge('up')) f.buf.jump = now;
      if (edge('special')) f.buf.special = now;
      if (edge('skill1')) f.buf.sk1 = now;
      if (edge('skill2')) f.buf.sk2 = now;
      if (edge('parry')) {
        f.buf.parry = now;
        // 受击硬直中按下格开：看破连段——只对随后的第 3 步起有效，按来招类型的窗口（每段硬直只认第一次按下，同样进入冷却）
        if (f.state === 'hitstun' && f.hsParrySeq !== f.seq && this.parryReady(f) && f.grounded) {
          f.hsParrySeq = f.seq; f.hsParryAt = now; f.parryReadyAt = now + f.parryCdK; f.stats.parryTries++; f.buf.parry = -9;
          this.emit({ type: 'parryStart', who: f.idx, stunned: true });
        }
      }
      const xNew = h.x !== 0 && h.x !== p.x;
      if (xNew || (taps && taps.dir)) {
        const dir = xNew ? h.x : taps.dir;
        if (f.lastTap.dir === dir && now - f.lastTap.t < 0.28) { f.buf.dash = now; f.dashDir = dir; f.lastTap = { dir: 0, t: -9 }; }
        else f.lastTap = { dir, t: now };
      }
      if (h.dash) { f.buf.dash = now; f.dashDir = h.dash; }
      if (taps) { taps.light = 0; taps.up = 0; taps.special = 0; taps.heavy = 0; taps.dir = 0; taps.parry = 0; if (taps.medium) taps.medium = 0; if (taps.ovh) taps.ovh = 0; if (taps.skill1) taps.skill1 = 0; if (taps.skill2) taps.skill2 = 0; }
      f.holdGuard = !!h.guard || (h.x !== 0 && h.x === -f.face);
      f.low = MIXUPS && !!h.down && f.grounded;
      p.x = h.x; p.up = h.up; p.down = !!h.down; p.light = h.light; p.medium = !!h.medium; p.heavy = h.heavy; p.special = h.special; p.guard = !!h.guard; p.parry = !!h.parry; p.skill1 = !!h.skill1; p.skill2 = !!h.skill2;
      return h;
    }
    // 一次 L / M / H 按键。玩家的 K / L（klHold）按下即生效——不再先等 0.05 秒（复核：那样人的中 / 重击比电脑同一招晚 50 ms）；
    // 0.05 秒（3 个逻辑步）内另一键也到 = 跃劈（§5.1）：第一键还在缓冲里就换成跃劈；第一键已经起了招（单出中击、连段起手、蓄力）
    // 且仍在起手中，就当场改成跃劈，时刻从第一键算（kToOvh）；都不是（连段窗口里已锁定、已在空中出招……）就只认先到的那一键
    press(f, k, t) {
      const kl = !!(f.ctrl && f.ctrl.klHold) && (k === 'medium' || k === 'heavy');
      const kp = kl ? f.klPend : null;
      if (kp && kp.key !== k && t - kp.t <= KL_WAIT + 1e-9) { f.klPend = null; this.kToOvh(f, kp); return; }
      this.commitPress(f, k, t);
      f.klPend = kl ? { key: k, t } : null;
    }
    kToOvh(f, kp) {
      if (f.buf[kp.key] === kp.t) {                       // 第一键尚未用掉
        this.use(f, kp.key); f.buf.ovh = kp.t;
        for (const p of f.pq) if (p.t === kp.t && p.type === KEY_TYPE[kp.key]) { p.type = 'O'; p.first = KEY_TYPE[kp.key]; }
        return;
      }
      const st = f.state, neutral = f.pressT === kp.t && f.grounded &&
        (st === 'charge' || (st === 'str' && f.phase === 'startup' && !f.delaying && (!f.strOn || f.strIdx === (f.entry || 0))));
      if (!neutral || !MIXUPS) return;
      if (st === 'str' && f.strOn) f.stats.strings--;
      f.stats.swings--;
      const t0 = st === 'charge' ? f.t * f.spd : f.t;     // 第一键那一招已走过的招式时钟（蓄力的 t 是实际秒数）
      this.startAttack(f, 'ovh'); f.charge = 0; f.tapHeavy = false; f.chargeFull = false;
      f.t = t0;
      f.stats.overheads++; this.emit({ type: 'ovhGo', who: f.idx, su: OVH_SU });
    }
    commitPress(f, k, t) { f.buf[k] = t; f.pq.push({ type: KEY_TYPE[k], t }); }
    fresh(f, k) { return this.clock - f.buf[k] <= BUFFER; }
    use(f, k) { f.buf[k] = -9; }

    // 威胁（§6.2）：对手的攻击在起手 / 判定中（蓄力 ≥ 0.2、绝技）且在其距离 + 0.8 米内，或有箭在 4 米内朝自己飞来
    threat(f, o) {
      const st = o.state;
      let act = false, rk = 1;
      if (st === 'special') { act = true; rk = 1; }
      else if (st === 'charge') { act = o.charge >= 0.2 || o.t >= 0.2 * CHARGE_MAX; rk = MOVES.heavy.reachK; }
      else if (st === 'skill' && o.skill && o.mv) {
        // 武技：战吼看吼声所及；擒拿举防也没用（不算威胁，看清了就走开）；闪身 / 振奋 / 射（箭另算）不是威胁
        const d = o.skill, ph = o.phase, on = ph === 'startup' || ph === 'active';
        if (d.kind === 'roar') { if (on && Math.abs(o.x - f.x) <= d.radius + 0.4) return true; }
        else if (!o.mv.noHit && !o.mv.grab) { act = on; rk = o.mv.reachK || 1; if (d.kind === 'thrust') rk += (d.lunge || 0) / Math.max(1, o.reach); }
      }
      else if (ATTACKS.has(st) && o.mv) { const ph = o.phase; act = ph === 'startup' || ph === 'active'; rk = o.mv.reachK; }
      if (act && Math.abs(o.x - f.x) <= o.reach * rk + BODY + GUARD.THREAT_PAD) return true;
      for (const sh of this.shots) if (sh.owner !== f.idx && Math.abs(sh.x - f.x) <= GUARD.ARROW_R && Math.sign(f.x - sh.x) === Math.sign(sh.vx)) return true;
      return false;
    }

    updateFighter(f, o, dt) {
      const h = this.readInput(f);
      if (f.chainGrace && (this.clock > f.chainGrace.until || (f.state !== 'idle' && f.state !== 'walk'))) this.endGrace(f);
      const mv = f.mv;
      if (f.state === 'str' && f.delaying) f.delayT += dt;
      else f.t += dt * (mv ? (f.state === 'special' ? 1 : f.spd) : 1);
      if (f.invuln > 0) f.invuln -= dt;
      if (f.grounded && !f.ko && f.state !== 'knockdown' && f.state !== 'down') f.face = o.x >= f.x ? 1 : -1;

      switch (f.state) {
        case 'idle':
        case 'walk':
        case 'crouch': {
          if (this.tryParry(f)) break;
          if (this.fresh(f, 'special') && f.rage >= 100) { this.use(f, 'special'); this.startSpecial(f, o); break; }
          if (f.skills.length && this.trySkill(f, o)) break;
          if (this.fresh(f, 'dash') && f.dashDir) { this.use(f, 'dash'); this.startDash(f); break; }
          if (this.fresh(f, 'jump')) {
            this.use(f, 'jump');
            this.setState(f, 'jump'); f.vy = JUMP_V; f.airUsed = false; f.airHit = false;
            f.vx = h.x * f.walk * 0.95;
            this.emit({ type: 'jump', who: f.idx });
            break;
          }
          if (this.tryAttack(f, o, h, true)) break;
          // 后退即格挡（§6.1–§6.2）：防键（电脑 / 设置）原地举防；后退时只在有威胁时举防，否则照常后退
          const back = h.x !== 0 && h.x === -f.face;
          if (h.guard || (back && this.threat(f, o))) { this.setState(f, 'guard'); f.vx = 0; f.low = MIXUPS && !!h.down; f.pgT = this.clock; break; }
          if (MIXUPS && h.down && f.grounded) {
            if (f.state !== 'crouch') { f.state = 'crouch'; f.seq++; f.t = 0; f.mv = null; }
            f.vx = 0;
            break;
          }
          if (h.x !== 0) {
            if (f.state !== 'walk') { f.state = 'walk'; f.seq++; f.t = 0; f.mv = null; }
            const fwd = h.x === f.face;
            f.vx = h.x * f.walk * (fwd ? 1 : GUARD.BACK_K);
          } else if (f.state !== 'idle') { f.state = 'idle'; f.seq++; f.t = 0; f.mv = null; }
          break;
        }
        case 'guard': {
          f.vx = 0;
          if (this.tryParry(f)) break;
          if (f.skills.length && this.trySkill(f, o)) break;
          if (this.fresh(f, 'dash') && f.dashDir && !h.guard) { this.use(f, 'dash'); this.startDash(f); break; }
          if (this.tryAttack(f, o, h, false)) break;
          if (h.guard) break;
          const back = h.x !== 0 && h.x === -f.face;
          if (back) {
            if (this.threat(f, o)) { f.pgT = this.clock; break; }
            if (this.clock - f.pgT <= GUARD.HOLD) break;     // 威胁结束后再保持 0.10 秒
          }
          if (MIXUPS && h.down && f.grounded) { this.setState(f, 'crouch'); f.low = true; } else this.setState(f, 'idle');
          break;
        }
        case 'guardstun':
          // 挡下一击后可立即格开（看准连段的下一击）：举防 → 格开 → 反击；硬直结束的那一步即可出招（缓冲的按键不晚一步）
          if (this.tryParry(f)) break;
          if (f.t >= f.stun) { this.rest(f, h); this.tryAttack(f, o, h, f.state !== 'guard'); }
          break;
        case 'guardbreak':
          if (f.t >= f.stun) this.setState(f, 'idle');
          break;
        case 'parry':
          // 格开架势：窗口内来招即弹开（在 hit() 里结算）；窗口过后露出破绽
          f.vx *= 0.7;
          if (f.t >= f.parryW) { this.setState(f, 'parrywhiff'); f.whiffT = PARRY_WHIFF; f.stats.whiffs++; this.emit({ type: 'parryWhiff', who: f.idx }); }
          break;
        case 'parrywhiff':
          if (f.t >= (f.whiffT || PARRY_WHIFF)) this.rest(f, h);
          break;
        case 'parryok':
          // 弹刀姿势：随时可出招（反击；按本人招式谱第 1 步 = 以连段起手的反击，§8.6）、跳、冲刺
          f.vx = 0;
          if (this.fresh(f, 'special') && f.rage >= 100) { this.use(f, 'special'); this.startSpecial(f, o); break; }
          if (f.skills.length && this.trySkill(f, o)) break;
          if (this.tryAttack(f, o, h, true)) break;
          if (this.fresh(f, 'dash') && f.dashDir) { this.use(f, 'dash'); this.startDash(f); break; }
          if (f.t >= PARRY_RIPOSTE) this.rest(f, h);
          break;
        case 'parried':
          // 被格开：兵器被弹开、身形不稳
          if (f.t >= f.stun) { if (f.grounded) this.rest(f, h); else this.setState(f, 'idle'); }
          break;
        case 'backstep':
          // 后撤步：快速后跃拉开距离，后半段可出招（迎击追来的对手）
          f.vx = f.dashDir * 6.8 * Math.max(0.2, 1 - f.t / BACKSTEP_T);
          if (f.t > 0.15 && this.tryAttack(f, o, h, false, true)) break;
          if (f.t >= BACKSTEP_T) this.rest(f, h);
          break;
        case 'charge':
          f.charge = Math.min(1, f.t / CHARGE_MAX);
          if (f.charge >= 1 && !f.chargeFull) { f.chargeFull = true; this.emit({ type: 'chargeFull', who: f.idx }); }
          if ((!h.heavy || f.tapHeavy) && f.t >= 0.12 || f.t >= CHARGE_MAX + 0.3) {
            const c = f.charge;
            f.tapHeavy = false; f.chargeFull = false;
            this.startAttack(f, 'heavy');
            f.charge = c;
            this.emit({ type: 'heavyGo', who: f.idx, charge: c, su: heavySU(c, f.spd) / f.spd });   // 起手预兆：刃口闪光（su：到打中还有几秒）
          }
          break;
        case 'str':
          this.updateStr(f, o, h);
          break;
        case 'heavy':
        case 'ovh':
        case 'cL':
        case 'cM':
        case 'cH': {
          const su = suOf(f), total = su + mv.active + mv.recovery;
          // 突进：起手最后 0.4 段才开始（满蓄重击举刀那一顿原地不动，突进距离不变）
          if (mv.lunge && f.t >= su - mv.startup * 0.4 && f.t < su + mv.active) f.vx = f.face * mv.lunge;
          if (f.t >= total) this.rest(f, h);
          break;
        }
        case 'special': {
          // 起手定格之后突进到对手面前（弓将原地连射）
          const dx = (o.x - f.x) * f.face;
          if (!f.bow && f.t >= SPECIAL_FREEZE && f.t < mv.startup + mv.active) f.vx = dx > f.reach * 0.7 ? f.face * 10 : 0;
          else f.vx = 0;
          if (f.t >= mv.startup + mv.active + mv.recovery) this.setState(f, 'idle');
          break;
        }
        case 'skill':
          this.updateSkill(f, o, h);
          break;
        case 'lock':
          // 拼刀：攻击键（J / K / L）连按角力，其余按键作废；胜负在 updateLock 里结算
          f.vx = 0;
          f.lockN += f.pq.length;
          for (const k of ['light', 'medium', 'heavy', 'ovh', 'special', 'parry', 'sk1', 'sk2', 'jump', 'dash']) this.use(f, k);
          break;
        case 'dash':
          f.vx = f.dashDir * 7.4;
          if (f.t > 0.07 && this.tryAttack(f, o, h, false, true)) { f.vx *= 0.6; break; }
          if (f.t >= 0.22) this.setState(f, 'idle');
          break;
        case 'jump':
          f.vx = M.clamp(f.vx + h.x * 9 * dt, -f.walk, f.walk);
          if (!f.airUsed) {
            // 空中攻击（一跳一次）：J 轻 / K 中 / L 重；都是上段（须站立格挡）
            const air = this.fresh(f, 'light') ? 'air' : this.fresh(f, 'medium') || this.fresh(f, 'ovh') ? 'airM' : this.fresh(f, 'heavy') ? 'airH' : null;
            if (air) { this.use(f, 'light'); this.use(f, 'medium'); this.use(f, 'heavy'); this.use(f, 'ovh'); f.airUsed = true; f.airKind = air; this.startAttack(f, air); }
          }
          break;
        case 'air':
        case 'airM':
        case 'airH': {
          const total = mv.startup + mv.active + mv.recovery;
          if (f.t >= total) { f.state = 'jump'; f.seq++; f.t = 0.3; f.mv = null; }
          break;
        }
        case 'land':
          // 落地硬直：空中出过招则较长（命中 / 被挡 0.2 秒，挥空 0.3 秒，重空中斩挥空 0.36 秒），跳入后可被反击
          if (f.t >= (f.landT || 0.07)) this.rest(f, h);
          break;
        case 'hitstun':
          // 硬直结束时若按住格挡（或后退且有威胁）直接举防（无空隙）；硬直中按了格开却没等到可看破的一步 → 收势不及，短暂破绽
          if (f.t >= f.stun) {
            const wasted = f.hsParrySeq === f.seq;
            f.combo = 0; o.combo = 0;
            this.rest(f, h);
            if (wasted && f.grounded) { this.setState(f, 'parrywhiff'); f.whiffT = COMBO.HS_WHIFF; f.stats.whiffs++; this.emit({ type: 'parryWhiff', who: f.idx }); }
            else if (f.grounded) this.tryAttack(f, o, h, f.state !== 'guard');
            f.hsParrySeq = -1;
          }
          break;
        case 'knockdown':
          break;   // 落地在 physics 里处理
        case 'down':
          if (!f.ko && f.t >= 0.62) this.setState(f, 'getup');
          break;
        case 'getup':
          f.invuln = Math.max(f.invuln, 0.05);
          if (f.t >= 0.42) { this.rest(f, h); f.invuln = 0.2; o.combo = 0; }
          break;
        default: break;
      }

      // 结果判定后的演出：胜者摆出胜利姿势，败者跪倒 / 倒地不起
      if (this.result) {
        const win = this.result.winner === f.idx;
        const calm = f.state === 'idle' || f.state === 'walk' || f.state === 'crouch';
        if (win && this.endT > (this.result.kind === 'ko' ? 1.0 : 0.5) && calm && f.grounded) { this.setState(f, 'victory'); f.vx = 0; }
        if (!win && !f.ko && this.endT > 0.5 && (calm || f.state === 'guard') && f.grounded) { this.setState(f, 'defeat'); f.vx = 0; }
      }
    }

    // 出招（§8.2）：neutral = 可起连段（站立 / 走动 / 蹲 / 弹刀 / 落地后）；举防中、冲刺与后撤步后半段也能出 L / M / 跃劈
    //   ↓ 按住：↓J 蹲轻（下段）· ↓K 扫腿（下段，击倒）· ↓L 上挑（对空）；K+L：跃劈（上段）；L：蓄力重击（v3）
    tryAttack(f, o, h, neutral, moving) {
      const crouch = MIXUPS && !!h.down && f.grounded;
      f.fromDash = f.state === 'dash';
      // 宽容的余裕：按下连段下一式的键 → 接上（迟了，不是真连段）；按了别的攻击键 → 连段结束，那一键照常出招
      const g = f.chainGrace;
      if (g && neutral && !crouch) {
        const k = TYPE_KEY[f.seqStr[g.step]];
        if (this.fresh(f, k) && !this.fresh(f, 'ovh')) {
          this.use(f, k); f.chainGrace = null;
          f.entry = g.entry; f.s1Type = g.s1; f.lastBeat = 'late'; f.stats.late++; f.strAllBeat = false;
          this.emit({ type: 'strLock', who: f.idx, step: g.step, buffered: false, beat: false, grace: true });
          this.startStep(f, g.step, 0); f.vx *= 0.3;
          return true;
        }
        if (this.fresh(f, 'light') || this.fresh(f, 'medium') || this.fresh(f, 'heavy') || this.fresh(f, 'ovh')) this.endGrace(f);
      }
      if (this.fresh(f, 'ovh')) {
        this.use(f, 'ovh'); this.use(f, 'medium'); this.use(f, 'heavy');
        if (MIXUPS) { this.startAttack(f, 'ovh'); f.stats.overheads++; this.emit({ type: 'ovhGo', who: f.idx, su: OVH_SU }); } else this.startTyped(f, 'M');
        return true;
      }
      for (const k of ['light', 'medium']) {
        if (!this.fresh(f, k)) continue;
        f.pressT = f.buf[k];
        this.use(f, k);
        if (crouch) { this.startAttack(f, k === 'light' ? 'cL' : 'cM'); f.stats.lows++; }
        else this.startTyped(f, KEY_TYPE[k]);
        if (moving) f.vx *= 0.6;
        return true;
      }
      if (this.fresh(f, 'heavy') && (neutral || crouch)) {
        f.pressT = f.buf.heavy;
        this.use(f, 'heavy');
        if (crouch) { this.startAttack(f, 'cH'); return true; }
        this.setState(f, 'charge'); f.charge = 0; f.tapHeavy = !h.heavy;
        return true;
      }
      return false;
    }
    // 格开：按下（缓冲内）且冷却已好 → 进入格开架势
    tryParry(f) {
      if (!this.fresh(f, 'parry') || !this.parryReady(f) || !f.grounded) return false;
      this.use(f, 'parry');
      f.parryFrom = f.state;
      this.setState(f, 'parry');
      f.parryReadyAt = this.clock + f.parryCdK;
      f.stats.parryTries++;
      f.chargeFull = false;
      this.emit({ type: 'parryStart', who: f.idx });
      return true;
    }
    // 双击方向：朝对手为冲刺，背向对手为后撤步
    startDash(f) {
      this.setState(f, f.dashDir === -f.face ? 'backstep' : 'dash');
      this.emit({ type: f.state === 'backstep' ? 'backstep' : 'dash', who: f.idx });
    }

    startAttack(f, name) {
      this.setState(f, name);
      f.stats.swings++;
      if (name !== 'air' && name !== 'airM' && name !== 'airH') f.vx *= 0.3;
    }
    // 宽容：把一个提前按下的键排到第 step 式（只收正确的键、按顺序、至多 QUEUE 个）
    queueHold(f, type, t, step) {
      const q = f.holdQ, at = step + q.length;
      if (at > FIN_I || q.length >= ASSIST.QUEUE || type !== f.seqStr[at]) return;
      q.push({ type, t, step: at });
    }
    // 宽容的余裕结束（超时、做了别的动作、按错键）：连段到此为止
    endGrace(f) {
      const g = f.chainGrace; if (!g) return;
      f.chainGrace = null; f.holdQ.length = 0; f.strHold = null;
      this.emit({ type: 'strEnd', who: f.idx, step: g.step });
    }
    // L / M：与本人招式谱第 1 步同类 → 连段第 1 步；J 也能起连段（jEntry：代替第 1 步，或从第 2 步起）；否则单出（同一个 'str' 状态，strOn = false）
    startTyped(f, type) {
      const ent = type === f.seqStr[0] ? 0 : type === 'L' ? jEntry(f.seqStr) : -1;
      if (ent >= 0) { f.s1Type = type; f.entry = ent; this.startStep(f, ent, 0); f.vx *= 0.3; return; }
      this.setState(f, 'str');
      f.mv = MOVES[type]; f.strOn = false; f.strIdx = -1;
      f.stats.swings++;
      f.vx *= 0.3;
    }
    // 连段第 i 步（0 起；FIN_I = 4 是终结技）。carry：上一步越过接续点的时间（招式时钟），使节拍不受逻辑步长取整影响
    startStep(f, i, carry) {
      this.setState(f, 'str');
      const mv = f.mv = stepMove(f.seqStr, i, f.s1Type, f.entry);
      f.strOn = true; f.strIdx = i; f.t = carry || 0;
      f.seenMask |= 1 << i;     // 见识：这一步出过了（打中、被挡、挥空都算，§12.2）
      f.lockType = ''; f.strEnded = false; f.delaying = false; f.delayed = false; f.delayT = 0;
      if (i === (f.entry || 0)) { f.stats.strings++; f.blockedRun = 0; f.strHits = 0; f.strAllBeat = true; f.deflectUsed = false; f.strBeat = []; }
      f.winOpen = mv.startup - COMBO.WIN_EARLY;
      // 宽容：整个收招都能接（收招完了还有 GRACE，见 rest / tryAttack）
      // 第七版：接续点挪到判定结束（晚了 0.4 × 判定），迟按的窗口同样顺延，迟按多少秒仍与此前相同
      f.winClose = f.assist ? mv.startup + mv.active + mv.recovery : mv.startup + mv.active + COMBO.WIN_LATE_K * mv.recovery + (chainAt(mv) - mv.startup - COMBO.CP_K * mv.active);
      // 宽容：排着的提前键里第一个若正是本式之后那一式的，转成本式的 strHold；起手一式清空
      if (!f.assist || i === (f.entry || 0)) { f.strHold = null; f.holdQ.length = 0; }
      else f.strHold = f.holdQ.length && f.holdQ[0].step === i + 1 ? f.holdQ.shift() : null;
      f.chainGrace = null; f.buffered = false;
      f.cp = chainAt(mv);
      f.stats.swings++;
      this.emit({ type: 'strStep', who: f.idx, step: i, kind: mv.type || f.seqStr[i], fin: i === FIN_I, beat: i === (f.entry || 0) ? null : f.lastBeat, entry: i === (f.entry || 0) });
    }
    // 'str' 状态：单出的 L / M 与连段的每一步（迟滞、前冲、按键锁定、绝技取消、接续、收招）
    updateStr(f, o, h) {
      const mv = f.mv, su = mv.startup, total = su + mv.active + mv.recovery;
      // 迟滞（§8.3）：重步 / 重终结技按下 L 后一直按住 → 在 su − 0.06 举刀停住，至多 0.18 秒或松手为止（停住期间招式时钟不走）
      if (f.strOn && mv.delay && !f.delayed) {
        if (!f.delaying && f.t >= su - COMBO.WIN_EARLY && h.heavy && f.delayT < COMBO.DELAY_MAX) { f.delaying = true; f.t = su - COMBO.WIN_EARLY; }
        if (f.delaying && (!h.heavy || f.delayT >= COMBO.DELAY_MAX - 1e-9)) {
          f.delaying = false; f.delayed = true;
          if (f.delayT > 0.02) { f.stats.delays++; this.emit({ type: 'delayGo', who: f.idx, step: f.strIdx, delay: f.delayT }); }
        }
      }
      // 前冲（§7.2）：连段步起手中向前走 stepIn 米，抵消推力；贴身时不再前冲
      if (f.strOn && mv.stepIn && f.t < su && !f.delaying) {
        const dx = (o.x - f.x) * f.face;
        f.stepIn = dx > BODY * 2 + 0.3;
        f.vx = f.stepIn ? f.face * mv.stepIn * f.spd / su : 0;
      } else f.stepIn = false;
      // 压制破防（§8.7）要「终结技前的 5 步都被挡」：中间有一步挥空就重新数（复核）
      if (f.strOn && f.hitIdx === 0 && f.blockedRun && f.t >= su + mv.active) f.blockedRun = 0;
      // 按键（§8.2）：窗口 [winOpen, winClose] 内第一次 L / M / H 锁定；早于窗口 = 早（作废）；按错 = 本串到此为止，那一键转为缓冲的单出招
      if (f.strOn && f.strIdx < FIN_I && !f.strEnded) {
        // 宽容：先按下的正确键，窗口一开就锁定（下一式在接续点开始，正好踩在节拍上）
        if (f.strHold && !f.lockType && f.t >= f.winOpen - 1e-9) {
          const hd = f.strHold, ht = f.t - (this.clock - hd.t) * f.spd;
          f.strHold = null;
          if (hd.type === f.seqStr[f.strIdx + 1] && ht >= f.winOpen - ASSIST.EARLY * f.spd - 1e-9) {
            f.lockType = hd.type; f.pressAt = f.winOpen; f.buffered = true;
            f.lockBeat = f.winOpen - ht <= ASSIST.BEAT_EARLY * f.spd + 1e-9;
            if (!f.lockBeat) { f.stats.early++; f.strAllBeat = false; }
            this.emit({ type: 'strLock', who: f.idx, step: f.strIdx + 1, buffered: true, beat: f.lockBeat });
          }
        }
        for (const p of f.pq) {
          const type = p.type === 'O' ? p.first : p.type, key = TYPE_KEY[type];
          const tp = f.t - (this.clock - p.t) * f.spd;
          if (f.lockType) {
            if (f.buf[key] === p.t) this.use(f, key);
            // 宽容：本式之后那一键已锁定，再按的若正是排在后面的那一式 → 记住，轮到时窗口一开就生效
            if (f.assist) this.queueHold(f, type, p.t, f.strIdx + 2);
            continue;
          }
          if (tp < f.winOpen - 1e-9) {
            if (f.buf[key] === p.t) this.use(f, key);
            // 宽容：早了但在 EARLY 之内的正确键先记住（按错的早键不算，也不断连段）
            if (f.assist && tp >= f.winOpen - ASSIST.EARLY * f.spd - 1e-9) {
              if (!f.strHold) { if (type === f.seqStr[f.strIdx + 1]) f.strHold = { type, t: p.t, step: f.strIdx + 1 }; }
              else this.queueHold(f, type, p.t, f.strIdx + 2);
              continue;
            }
            f.stats.early++; f.strAllBeat = false; this.emit({ type: 'strEarly', who: f.idx, step: f.strIdx + 1 }); continue;
          }
          if (tp > f.winClose + 1e-9) continue;
          if (type === f.seqStr[f.strIdx + 1]) {
            f.lockType = type; f.pressAt = Math.max(0, tp); f.lockBeat = tp <= f.cp + COMBO.ONBEAT; f.buffered = false;
            if (f.buf[key] === p.t) this.use(f, key);
            this.emit({ type: 'strLock', who: f.idx, step: f.strIdx + 1, buffered: false, beat: f.lockBeat });
            if (p.type === 'O') { this.use(f, 'ovh'); this.use(f, 'medium'); this.use(f, 'heavy'); }
          } else {
            f.strEnded = true;
            this.emit({ type: 'strMiss', who: f.idx, step: f.strIdx + 1, want: f.seqStr[f.strIdx + 1], got: type });
          }
        }
      }
      // 绝技取消（§8.6）：第 1–4 步、接续点到窗口结束之间、这一步打中或被挡（不是挥空）、怒气满
      if (STR_CANCEL && f.strOn && f.strIdx < FIN_I && f.hitIdx > 0 && f.t >= f.cp && f.t <= f.winClose + 1e-9 && this.fresh(f, 'special') && f.rage >= 100) {
        this.use(f, 'special'); f.cancelled = true; this.emit({ type: 'strCancel', who: f.idx, step: f.strIdx + 1 }); this.startSpecial(f, o);
        return;
      }
      // 接续：下一步在 max(CP, 按键) 开始
      if (f.lockType) {
        const start = Math.max(f.cp, f.pressAt);
        if (f.t >= start - 1e-9) {
          f.lastBeat = f.lockBeat ? 'on' : f.buffered ? 'early' : 'late';
          if (f.lockBeat) f.stats.onBeat++; else if (!f.buffered) { f.stats.late++; f.strAllBeat = false; }
          this.startStep(f, f.strIdx + 1, Math.max(0, f.t - start));
          return;
        }
      }
      if (f.strOn && !f.assist && !f.lockType && !f.strEnded && f.strIdx < FIN_I && f.t > f.winClose) { f.strEnded = true; this.emit({ type: 'strEnd', who: f.idx, step: f.strIdx + 1 }); }
      if (f.t >= total) {
        // 宽容：收招完了还没接上 → 站定后再给 GRACE 秒（tryAttack 里按对了键就接下一式）
        const grace = f.assist && f.strOn && !f.lockType && !f.strEnded && f.strIdx < FIN_I ? { step: f.strIdx + 1, until: this.clock + ASSIST.GRACE, entry: f.entry || 0, s1: f.s1Type } : null;
        this.rest(f, h);
        if (grace && !f.strOn) { f.chainGrace = grace; if (f.state !== 'idle' && f.state !== 'walk') this.endGrace(f); }
      }
    }

    startSpecial(f, o) {
      f.spCancel = !!f.cancelled; f.cancelled = false;     // 这一记绝技是不是从连段取消来的
      this.setState(f, 'special');
      f.rage = 0; f.vx = 0;
      f.stats.swings++;
      // 对手定格；弓将的定格延续到第一支箭射到为止（近战绝技靠突进追上对手）
      this.freeze[o.idx] = SPECIAL_FREEZE + (f.bow ? 0.12 + Math.max(0, Math.abs(o.x - f.x) - 0.6) / 24 : 0);
      this.emit({ type: 'special', who: f.idx });
    }

    // ---- 武技（第五版）----
    // Q / E：缓冲内按下、冷却已好、在地上 → 施展；冷却中按下 → 提示一下（这一按作废）
    trySkill(f, o) {
      for (let i = 0; i < f.skills.length; i++) {
        const k = i ? 'sk2' : 'sk1';
        if (!this.fresh(f, k)) continue;
        this.use(f, k);
        const s = f.skills[i];
        if (!f.grounded || !this.skillReady(f, s)) { this.emit({ type: 'skillNo', who: f.idx, i, left: this.skillCd(f, s) }); continue; }
        this.startSkill(f, o, s);
        return true;
      }
      return false;
    }
    skillReady(f, s) {
      const d = s.def;
      if (d.once && s.used) return false;
      if (d.hpBelow && f.hp > d.hpBelow * f.hpMax) return false;
      return this.clock >= s.readyAt && this.time >= SKILL_OPEN;
    }
    skillCd(f, s) { return s.def.once && s.used ? 99 : Math.max(0, s.readyAt - this.clock, SKILL_OPEN - this.time); }
    startSkill(f, o, s) {
      const d = s.def;
      this.setState(f, 'skill');
      f.skill = d; f.skI = s.i; f.mv = d.mv; f.skFx = false;
      s.readyAt = this.clock + (d.cd || 0); s.used++;
      f.stats.skills++; f.stats.swings++;
      f.vx *= 0.3; f.charge = 0; f.chargeFull = false;
      this.emit({ type: 'skill', who: f.idx, i: s.i, kind: d.kind, name: d.name, sig: !!d.sig, color: d.color, su: suOf(f) / f.spd });
    }
    // 施展中：位移（突刺 / 崩山的突进、擒拿的上步、闪身、射的后跃、乱舞的前移）与一次性的效果（吼、振奋、放箭）
    updateSkill(f, o, h) {
      const d = f.skill, mv = f.mv;
      if (!d || !mv) { this.rest(f, h); return; }
      const su = suOf(f), total = su + mv.active + mv.recovery;
      const touch = (o.x - f.x) * f.face <= BODY * 2 + 0.12;
      let v = 0, mov = false;
      if (d.kind === 'evade') {
        const evT = d.ev * f.spd;
        if (f.t < evT) { v = d.move / d.ev; mov = true; if (v > 0 && touch) v = 0; }
        else if (d.strike && d.strike.lunge) {
          const t0 = evT + mv.startup * 0.4, t1 = su + mv.active;
          if (f.t >= t0 && f.t < t1) { v = touch ? 0 : d.strike.lunge / ((t1 - t0) / f.spd); mov = true; }
        }
      } else if (d.kind === 'grab') {
        if (f.t < su + mv.active && d.stepIn) { v = touch ? 0 : d.stepIn / ((su + mv.active) / f.spd); mov = true; }
      } else if (d.kind === 'shot') {
        if (f.t < su && d.hop) { v = d.hop / (su / f.spd); mov = true; }
        if (f.t >= su && !f.skFx) { f.skFx = true; this.shotFx(f, o, d); }
      } else if (d.kind === 'roar' || d.kind === 'buff') {
        if (f.t >= su && !f.skFx) { f.skFx = true; if (d.kind === 'roar') this.roarFx(f, o, d); else this.buffFx(f, o, d); }
      } else {
        const ls = d.kind === 'flurry' ? 0.5 : d.lunge || 0, t0 = d.kind === 'flurry' ? su : su * 0.4, t1 = su + mv.active;
        if (ls && f.t >= t0 && f.t < t1) { v = touch ? 0 : ls / ((t1 - t0) / f.spd); mov = true; }
      }
      if (mov) { f.vx = f.face * v; f.stepIn = true; }
      else if (f.stepIn) { f.stepIn = false; f.vx *= 0.3; }
      if (f.t >= total) this.rest(f, h);
    }
    // 闪身的无敌段
    evading(o) { const d = o.state === 'skill' ? o.skill : null; return !!d && d.kind === 'evade' && o.t >= d.iv0 * o.spd - 1e-9 && o.t <= d.iv1 * o.spd + 1e-9; }
    // 闪过一击：看穿（下一击加伤），每次闪身只算一次
    evadeOk(o, f) {
      if (o.evSeq === o.seq) return;
      o.evSeq = o.seq;
      const d = o.skill;
      o.readUntil = this.clock + d.readT; o.readK = d.readK;
      o.stats.evades++; o.rage = Math.min(100, o.rage + 4);
      this.momentum(o.idx, MOMENTUM.EVADE);
      this.emit({ type: 'evade', who: o.idx, att: f.idx, x: o.x, y: o.y + 1.25 });
    }
    // 抓得到：在地上、不在受击硬直 / 拼刀 / 绝技 / 倒地起身无敌中（举防、蹲挡、格开架势、蓄力、闪身都抓得到）
    grabbable(o) { const st = o.state; return o.grounded && o.hp > 0 && !this.immune(o) && st !== 'hitstun' && st !== 'lock' && st !== 'special'; }
    // 战吼：吸走对手怒气、自己一段时间加伤；对手在吼声所及、又没举防也没在出刀 → 震慑（同被格开的硬直）
    roarFx(f, o, d) {
      const drained = Math.round(Math.min(o.rage, d.drain));
      o.rage = Math.max(0, o.rage - d.drain);
      f.buffUntil = this.clock + (d.buffT || 0); f.buffDef = d;
      const st = o.state;
      const open = st === 'idle' || st === 'walk' || st === 'crouch' || st === 'charge' || st === 'land' || st === 'parrywhiff' || st === 'dash' || st === 'backstep' ||
        (st === 'skill' && o.phase === 'startup' && o.skill && o.skill.kind !== 'evade');
      const dazed = open && o.hp > 0 && o.grounded && !this.immune(o) && Math.abs(o.x - f.x) <= d.radius;
      if (dazed) { this.setState(o, 'parried'); o.stun = d.daze * o.stunK; o.vx = 0; o.charge = 0; o.chargeFull = false; o.stats.dazed++; f.stats.dazes++; o.combo = 0; }
      this.momentum(f.idx, dazed ? 0.22 : 0.12);
      this.emit({ type: 'roar', who: f.idx, def: o.idx, drained, dazed, sig: !!d.sig, name: d.name, x: f.x, y: f.y + 1.7 });
    }
    // 振奋：一段时间的加伤 / 减伤 / 轻击霸体（夏侯惇：回复体力与怒气）
    buffFx(f, o, d) {
      f.buffUntil = this.clock + (d.buffT || 0); f.buffDef = d;
      let healed = 0;
      if (d.heal) { const hp0 = f.hp; f.hp = Math.min(f.hpMax, f.hp + d.heal); healed = f.hp - hp0; }
      if (d.rage) f.rage = Math.min(100, f.rage + d.rage);
      this.momentum(f.idx, 0.12);
      this.emit({ type: 'buff', who: f.idx, name: d.name, sig: !!d.sig, healed, x: f.x, y: f.y + 1.7 });
    }
    buffOn(f) { return f.buffDef && f.buffUntil > this.clock ? f.buffDef : null; }
    // 射：一支箭 / 飞戟 / 飞刀（同绝技的箭：独立飞行，可挡不可格开，可闪）
    shotFx(f, o, d) {
      const sh = { id: ++this.shotId, owner: f.idx, x: f.x + f.face * 0.55, y: 1.36, vx: f.face * (d.speed || 26), fin: true, n: 0, sd: d, proj: d.proj || 'arrow' };
      this.shots.push(sh);
      this.emit({ type: 'arrow', who: f.idx, id: sh.id, fin: true, n: 0, skill: true, proj: sh.proj });
    }
    // ---- 拼刀 ----
    // 这一招能不能拼刀：重击 / 跃劈 / 连段重步与终结技 / 崩山 · 突刺 · 拖刀……（heavyOnly = false 时也算单出的中击）
    clashable(f, mv, heavyOnly) {
      const st = f.state;
      if (!mv || !f.grounded) return false;
      if (st === 'heavy' || st === 'ovh') return true;
      if (st === 'str') return mv.type === 'H' || (f.strOn && f.strIdx === FIN_I) || (!heavyOnly && mv.type === 'M');
      if (st === 'skill') return !mv.hits && !mv.grab && !!(mv.big || mv.evStrike || (f.skill && f.skill.kind === 'thrust'));
      return false;
    }
    // f 的重招也将出手（起手只差 LOCK.NEAR 秒以内）且够得着 o
    nearClash(f, o) {
      const dx = (o.x - f.x) * f.face;
      // 他正蓄着重击（刀已举起）：重招砍上去 → 两刀相抵
      if (f.state === 'charge' && f.grounded) return f.charge >= LOCK.CHARGE && dx > -0.15 && dx <= f.reach * MOVES.heavy.reachK + BODY * 0.5 + 0.1;
      if (!ATTACKS.has(f.state) || !f.mv || f.phase !== 'startup' || !this.clashable(f, f.mv, false)) return false;
      return (suOf(f) - f.t) / f.spd <= LOCK.NEAR + 1e-9 && dx > -0.15 && dx <= f.reach * (f.mv.reachK || 1) + BODY * 0.5 + 0.1;
    }
    startLock(a, b) {
      const mid = (a.x + b.x) / 2, s = b.x >= a.x ? 1 : -1, gap = M.clamp(Math.abs(b.x - a.x), BODY * 2 + 0.25, 1.5);
      for (const f of this.f) { this.setState(f, 'lock'); f.vx = 0; f.lockN = 0; f.charge = 0; f.chargeFull = false; f.combo = 0; f.stats.locks++; }
      a.x = M.clamp(mid - s * gap / 2, -ARENA, ARENA); b.x = M.clamp(mid + s * gap / 2, -ARENA, ARENA);
      a.face = s; b.face = -s;
      this.lock = { t: 0, m: 0, x: (a.x + b.x) / 2 };
      this.hitstop = Math.max(this.hitstop, 0.1);
      this.emit({ type: 'lock', x: this.lock.x, y: 1.45 });
    }
    // 角力：每按一下推 LOCK.K（武力高者每下略重，±25% 封顶），另按武力差缓缓推移；推到底或时间到即分胜负
    updateLock(a, b, dt) {
      const L = this.lock;
      if (a.state !== 'lock' || b.state !== 'lock') { this.lock = null; for (const f of this.f) if (f.state === 'lock') this.setState(f, 'idle'); return; }
      L.t += dt;
      const k = f => M.clamp(1 + (f.war - this.other(f).war) / 120, 1 - LOCK.WAR_K, 1 + LOCK.WAR_K);
      L.m = M.clamp(L.m + (Math.min(a.lockN, 2) * k(a) - Math.min(b.lockN, 2) * k(b)) * LOCK.K + (a.war - b.war) / 100 * LOCK.DRIFT * dt, -1, 1);
      a.lockN = 0; b.lockN = 0;
      if (Math.abs(L.m) >= 1 - 1e-9 || L.t >= LOCK.T) this.endLock(a, b);
    }
    // 胜者把对方震开（同格开：弹刀 + 反击窗口），败者踉跄；不分胜负则各退一步
    endLock(a, b) {
      const L = this.lock;
      this.lock = null;
      if (Math.abs(L.m) < LOCK.WIN) {
        for (const f of this.f) { this.setState(f, 'idle'); f.vx = -f.face * 3.4; }
        this.emit({ type: 'lockEnd', winner: -1, x: L.x, m: L.m });
        return;
      }
      const w = L.m > 0 ? a : b, l = this.other(w);
      this.setState(w, 'parryok'); w.vx = 0; w.counterUntil = this.clock + LOCK.COUNTER; w.rage = Math.min(100, w.rage + 10); w.stats.lockWins++;
      this.setState(l, 'parried'); l.stun = LOCK.STAGGER * l.stunK; l.vx = -l.face * 2.6; l.rage = Math.min(100, l.rage + 3);
      this.momentum(w.idx, MOMENTUM.LOCK);
      this.hitstop = Math.max(this.hitstop, 0.12);
      this.emit({ type: 'lockEnd', winner: w.idx, x: L.x, m: L.m });
    }
    // 气势：打中、格开、闪过、拼刀得胜都推一把（只影响画面与观众，不影响规则）；一方压过 SURGE → 「势」；从对方手里夺过来 → 「逆转」
    momentum(idx, v) {
      const m0 = this.mom, m = M.clamp(m0 + (idx === 0 ? v : -v), -1, 1);
      this.mom = m;
      if (Math.abs(m) >= MOMENTUM.SURGE && (Math.abs(m0) < MOMENTUM.SURGE || m0 * m < 0)) {
        const who = m > 0 ? 0 : 1;
        this.emit({ type: 'surge', who, turn: this.surgeWho !== undefined && this.surgeWho !== who });
        this.surgeWho = who;
      }
    }

    physics(f, dt) {
      if (f.y > 0 || f.vy > 0) {
        f.vy -= GRAV * dt;
        f.y += f.vy * dt;
        if (f.y <= 0) {
          f.y = 0; f.vy = 0;
          if (f.state === 'knockdown') { this.setState(f, 'down'); f.vx *= 0.35; this.emit({ type: 'down', who: f.idx, x: f.x }); }
          else if (f.state === 'jump' || f.state === 'air' || f.state === 'airM' || f.state === 'airH') {
            const heavyAir = f.airKind === 'airH';
            this.setState(f, 'land'); f.vx *= 0.3;
            f.landT = f.airUsed ? (f.airHit ? 0.2 : heavyAir ? MOVES.airH.whiffLand : 0.3) : 0.07;
            this.emit({ type: 'land', who: f.idx, x: f.x });
          }
          else if (f.state === 'hitstun') f.vx *= 0.5;
        }
      } else if (f.state !== 'walk' && f.state !== 'dash' && f.state !== 'backstep' && !f.stepIn && !(f.state === 'special' && f.vx !== 0) && !(f.mv && f.mv.lunge && f.t < suOf(f) + f.mv.active)) {
        const s = Math.sign(f.vx), v = Math.abs(f.vx) - FRICTION * dt;
        f.vx = v > 0 ? s * v : 0;
      }
      f.x += f.vx * dt;
      if (f.x < -ARENA) { f.x = -ARENA; if (f.vx < 0) f.vx = 0; }
      if (f.x > ARENA) { f.x = ARENA; if (f.vx > 0) f.vx = 0; }
    }

    // 推挤：双方不得重叠、不得互相穿越
    separate(a, b) {
      const d = b.x - a.x, min = BODY * 2;
      if (Math.abs(d) >= min) return;
      const s = d === 0 ? (a.face > 0 ? 1 : -1) : Math.sign(d);
      const over = min - Math.abs(d);
      a.x -= s * over * 0.5; b.x += s * over * 0.5;
      if (a.x < -ARENA) { b.x += -ARENA - a.x; a.x = -ARENA; }
      if (a.x > ARENA) { b.x -= a.x - ARENA; a.x = ARENA; }
      if (b.x < -ARENA) { a.x += -ARENA - b.x; b.x = -ARENA; }
      if (b.x > ARENA) { a.x -= b.x - ARENA; b.x = ARENA; }
    }

    // 判定命中（只判定不结算，双方同一步内的命中视为相打）
    hitCheck(f, o) {
      const mv = f.mv;
      if (!mv || !ATTACKS.has(f.state)) return null;
      if (f.state === 'skill') return this.skillCheck(f, o);
      if (f.state === 'special') {
        const idx = f.hitIdx;
        if (idx >= mv.hits.length || f.t < mv.startup + mv.hits[idx]) return null;
        f.hitIdx++;
        const fin = idx === mv.hits.length - 1;
        if (f.bow) {
          // 放箭：箭矢独立飞行，命中在 updateShots 里结算
          const sh = { id: ++this.shotId, owner: f.idx, x: f.x + f.face * 0.55, y: fin ? 1.3 : 1.42, vx: f.face * (fin ? 30 : 24), fin, n: idx };
          this.shots.push(sh);
          this.emit({ type: 'arrow', who: f.idx, id: sh.id, fin, n: idx });
          return null;
        }
        this.emit({ type: 'swing', who: f.idx, move: 'special', n: idx });
        const dx = (o.x - f.x) * f.face;
        if (dx > -0.2 && dx <= f.reach + BODY + 0.4 && !this.immune(o)) { if (this.evading(o)) { this.evadeOk(o, f); return null; } return { mv, name: 'special', fin, charge: 0, step: -1 }; }
        return null;
      }
      if (f.phase !== 'active' || f.hitIdx > 0) return null;
      if (f.swungSeq !== f.seq) {
        f.swungSeq = f.seq;
        if (f.strOn) f.seenMask |= 1 << f.strIdx;
        this.emit({ type: 'swing', who: f.idx, move: f.state, kind: mv.type || '', step: f.strOn ? f.strIdx : -1, fin: f.strOn && f.strIdx === FIN_I, charge: f.charge, line: lineOf(mv) });
      }
      // 上挑（↓L）：从出手到判定结束，空中攻击打不到他（§7.1）
      if (mv.kind === 'air' && o.state === 'cH' && o.mv && o.t < suOf(o) + o.mv.active) return null;
      const dx = (o.x - f.x) * f.face;
      const reach = f.reach * mv.reachK + BODY * 0.5;
      const heightOk = mv.kind === 'air' ? Math.abs(o.y - f.y) < 1.7 : o.y < mv.hmax;
      if (dx > -0.15 && dx <= reach && heightOk && !this.immune(o)) {
        f.hitIdx = 1;
        if (this.evading(o)) { this.evadeOk(o, f); return null; }     // 闪身：这一刀落空
        return { mv, name: f.state, fin: false, charge: f.state === 'heavy' ? f.charge : 0, step: f.strOn ? f.strIdx : -1, dx, reach };
      }
      return null;
    }
    // 武技的判定：乱舞逐段；擒拿看抓取距离（不看兵器）；其余同单出招。闪身 / 吼 / 振奋 / 射不在这里判定
    skillCheck(f, o) {
      const d = f.skill, mv = f.mv;
      if (!d || mv.noHit) return null;
      const dx = (o.x - f.x) * f.face;
      if (mv.hits) {
        const idx = f.hitIdx;
        if (idx >= mv.hits.length || f.t < suOf(f) + mv.hits[idx]) return null;
        f.hitIdx++;
        const fin = idx === mv.hits.length - 1, reach = f.reach * mv.reachK + BODY * 0.5;
        this.emit({ type: 'swing', who: f.idx, move: 'skill', kind: mv.type || '', n: idx, sk: d.kind, step: -1, line: lineOf(mv) });
        if (dx > -0.15 && dx <= reach && o.y < mv.hmax && !this.immune(o)) {
          if (this.evading(o)) { this.evadeOk(o, f); return null; }
          return { mv, name: 'skill', sd: d, fin, charge: 0, step: -1, dx, reach, n: idx };
        }
        return null;
      }
      if (f.phase !== 'active' || f.hitIdx > 0) return null;
      if (f.swungSeq !== f.seq) { f.swungSeq = f.seq; this.emit({ type: 'swing', who: f.idx, move: 'skill', kind: mv.type || '', step: -1, line: lineOf(mv), sk: d.kind }); }
      if (mv.grab) {
        const reach = BODY * 2 + d.range;
        if (dx > -0.15 && dx <= reach && this.grabbable(o)) { f.hitIdx = 1; return { mv, name: 'skill', sd: d, fin: true, charge: 0, step: -1, dx, reach, grab: true }; }
        return null;
      }
      const reach = f.reach * mv.reachK + BODY * 0.5;
      if (dx > -0.15 && dx <= reach && o.y < mv.hmax && !this.immune(o)) {
        f.hitIdx = 1;
        if (this.evading(o)) { this.evadeOk(o, f); return null; }
        return { mv, name: 'skill', sd: d, fin: true, charge: 0, step: -1, dx, reach };
      }
      return null;
    }
    // 无敌：倒地 / 起身 / 绝技起手（定格亮相与突进期间不会被对手解冻后的出招打断）
    immune(o) { return o.invuln > 0 || o.state === 'knockdown' || o.state === 'down' || o.state === 'getup' || o.ko || (o.state === 'special' && o.t < MOVES.special.startup); }

    // 箭矢飞行与命中（穿过倒地 / 无敌的对手，飞出场外后消失）
    updateShots(dt) {
      const S = this.shots;
      let n = 0;
      for (let i = 0; i < S.length; i++) {
        const sh = S[i], f = this.f[sh.owner], o = this.f[1 - sh.owner];
        const x0 = sh.x;
        sh.x += sh.vx * dt;
        const dir = Math.sign(sh.vx);
        const crossed = (o.x - dir * BODY * 0.5 - x0) * dir >= -0.05 && (o.x - dir * BODY * 0.5 - sh.x) * dir <= 0;
        if (crossed && !this.immune(o) && o.y < 1.9 && !sh.hit) {
          if (this.evading(o)) { if (!sh.ev) { sh.ev = true; this.evadeOk(o, f); } S[n++] = sh; continue; }   // 闪身：箭擦身而过
          sh.hit = true;
          if (sh.sd) this.hit(f, o, { mv: sh.sd.mv, name: 'skill', sd: sh.sd, fin: true, charge: 0, step: -1, px: o.x - dir * 0.25, py: sh.y + o.y * 0.6, arrow: true, shot: true });
          else this.hit(f, o, { mv: MOVES.special, name: 'special', fin: sh.fin, charge: 0, step: -1, px: o.x - dir * 0.25, py: sh.y + o.y * 0.6, arrow: true });
          this.emit({ type: 'arrowEnd', id: sh.id, hit: true });
          continue;
        }
        if (Math.abs(sh.x) > ARENA + 6) { this.emit({ type: 'arrowEnd', id: sh.id, hit: false }); continue; }
        S[n++] = sh;
      }
      S.length = n;
    }

    // 这一击是否被格开（§9.1）：格开架势的窗口内（站立 / 举防 / 挡下一击后）；受击硬直中预先按下的只对连段第 3 步起有效，
    // 窗口 = min(格开窗口 × 来招类型系数, 上一间隔 − 0.03)（轻 0.55 · 中 0.65 · 重 / 终结 0.80）。绝技与箭矢不可格开；反击的第一击不可格开
    parries(f, o, h) {
      if (h.name === 'special' || h.arrow || (h.mv && h.mv.noParry) || o.hp <= 0 || this.countering(f)) return false;
      if (o.state === 'parry') return o.t <= o.parryW + 1e-6;
      if (!this.hsArmed(o)) return false;
      const w = this.hsWindow(f, o, h);
      return w > 0 && this.clock - o.hsParryAt <= w + 1e-6;
    }
    // 受击硬直看破的窗口（0 = 这一击不可看破）
    hsWindow(f, o, h) {
      const si = h.step;
      if (!(h.name === 'str' && f.strOn && si >= COMBO.MIN_STEP - 1)) return 0;
      const k = COMBO.HS_K_TYPE[si === FIN_I ? 'F' : f.seqStr[si]];
      return Math.max(0, Math.min(o.parryW * k, stepGap(f.seqStr, si - 1, f.s1Type, f.entry) / f.spd - COMBO.HS_CAP_PAD));
    }
    hsArmed(o) { return o.state === 'hitstun' && o.grounded && o.hsParrySeq === o.seq; }
    // 格开成功：攻方兵器被弹开、硬直；守方弹刀，获得反击窗口
    parrySuccess(f, o, h) {
      const dir = f.face;
      const strStep = h.name === 'str' && f.strOn;
      // 格开的途径：stance 站立 / 走动中按下 · guard 举防或挡下一击后按下 · hitstun 受击硬直中看破连段
      const route = o.state === 'hitstun' ? 'hitstun' : o.parryFrom === 'guard' || o.parryFrom === 'guardstun' ? 'guard' : 'stance';
      o.stats.parryBy[route]++;
      const heavyish = (h.mv && h.mv.type === 'H') || (strStep && f.strIdx === FIN_I);
      const step = strStep ? f.strIdx : -1;
      this.setState(f, 'parried');
      f.stun = PARRY_STAGGER + (heavyish ? 0.1 : 0);
      f.vx = -dir * 1.8; f.charge = 0; f.chargeFull = false;
      if (f.y > 0) f.vy = Math.min(f.vy, 0);
      this.setState(o, 'parryok');
      o.vx = 0; o.hsParrySeq = -1;
      o.counterUntil = this.clock + COUNTER_WIN;
      o.rage = Math.min(100, o.rage + 8); f.rage = Math.min(100, f.rage + 2);
      o.stats.parries++; f.stats.parried++;
      if (strStep) { o.stats.breaks++; f.stats.broken++; }
      f.combo = 0; o.combo = 0;
      this.hitstop = Math.max(this.hitstop, 0.13);
      const gap = Math.abs(o.x - f.x);
      this.emit({ type: 'parry', att: f.idx, def: o.idx, move: h.name === 'str' ? (strStep ? 'str' : (h.mv.type || 'L')) : h.name, kind: h.mv && h.mv.type, step, route, x: o.x - dir * Math.min(gap * 0.45, 0.75), y: o.y + (h.mv && h.mv.kind === 'air' ? 1.5 : 1.3) });
      if (strStep) this.emit({ type: 'breakParry', att: f.idx, def: o.idx, step: step + 1 });
    }

    // 挡没挡住（§6.3）：按命中的那一刻判定。方向：防键、或背向攻方（越身 0.10 秒内两个方向都算）；高度：下段须蹲挡、上段须站挡
    guardOf(o, f, h) {
      if (!o.grounded || h.grab) return false;   // 擒拿：挡不住
      const H = o.h;
      const away = o.x > f.x ? 1 : o.x < f.x ? -1 : -o.face;
      const lenient = this.clock - o.xAt <= GUARD.CROSS_T + 1e-9 && H.x !== 0;
      const dirOK = !!H.guard || (H.x !== 0 && H.x === away) || lenient;
      const st = o.state;
      const canGuard = st === 'guard' || st === 'guardstun' || ((this.actionable(o) || st === 'crouch') && dirOK);
      if (!canGuard || !dirOK) return false;
      const low = MIXUPS && !!H.down;
      const line = h.arrow ? 'mid' : lineOf(h.mv);
      return line === 'mid' || (line === 'low' && low) || (line === 'overhead' && !low);
    }
    // 受击硬直（连段步：到下一步打到的间隔 + 0.08 × 守方硬直倍率 = 真连段；单出招：v3 公式，会心 × 1.1）
    hitstunOf(f, o, h, riposte, crit) {
      const mv = h.mv;
      if (h.name === 'str' && f.strOn && f.strIdx < FIN_I) return stepGap(f.seqStr, f.strIdx, f.s1Type, f.entry) / f.spd + COMBO.TOL * o.stunK + DT;   // + 1 个逻辑步：命中判定按步取整
      return (mv.stun || 0.3) / ANIM_SPD * o.stunK * (h.name === 'heavy' ? 1 + h.charge * 0.3 : 1) * (riposte ? 1.25 : 1) * (crit ? CRIT.STUN_K : 1);
    }
    // 防御硬直（连段步：下一步为 L / M → 间隔 + 0.02（真挡串）；为 H → 间隔 − 0.10（留出可插刀 / 格开的空隙）；终结技 0.30 × 硬直倍率；
    // 单出招：按 §7.1 的「被挡后的优劣」（攻方收招所剩的实际秒数 + adv）；其余（空中、绝技）v3 公式）
    blockstunOf(f, o, h) {
      const mv = h.mv;
      if (h.name === 'str' && f.strOn) {
        if (f.strIdx === FIN_I) return COMBO.FIN_BLOCKSTUN * o.stunK + (mv.recAdd || 0) / f.spd;
        const nxt = f.seqStr[f.strIdx + 1];
        return Math.max(0.05, stepGap(f.seqStr, f.strIdx, f.s1Type, f.entry) / f.spd + (nxt === 'H' ? -COMBO.TRAP : COMBO.BLOCK_PAD));
      }
      if (typeof mv.adv === 'number') {
        const adv = h.name === 'heavy' ? mv.adv + (mv.advFull - mv.adv) * M.clamp((h.charge - 0.15) / 0.85, 0, 1) : mv.adv;
        const su = h.name === 'heavy' ? heavySU(h.charge, f.spd) : h.name === 'ovh' ? OVH_SU * f.spd : h.name === 'skill' && f.mv === mv ? suOf(f) : mv.startup;
        const left = Math.max(0, su + mv.active + mv.recovery - f.t) / f.spd;
        return Math.max(0.05, left + adv);
      }
      return (0.12 + (mv.stun || 0.3) * 0.35) * o.stunK;
    }

    hit(f, o, h) {
      const mv = h.mv, name = h.name, finisher = h.fin, chg = h.charge;
      const isStr = name === 'str' && f.strOn, si = isStr ? f.strIdx : -1, isFin = isStr && si === FIN_I;
      const sd = h.sd || null;     // 武技（第五版）
      if (this.parries(f, o, h)) { this.parrySuccess(f, o, h); return; }
      // 受击硬直中按早了 / 来的是不可看破的一步：照样打中（提示「过早」，计一次落空）
      if (this.hsArmed(o)) { o.hsParrySeq = -1; o.stats.whiffs++; this.emit({ type: 'parryEarly', who: o.idx, step: si + 1 }); }
      let base = mv.dmg * f.pow;
      if (isStr) base *= f.kStr;
      if (name === 'heavy') base += mv.dmgCharge * chg;
      if (name === 'special' && finisher) base = mv.finisher;
      if (h.arrow && !h.shot) base *= 0.8;          // 箭矢可远距离命中，威力略低（武技的射按本身的伤害）
      // 看穿（闪过一击后 0.7 秒内的下一击）· 追刺（突刺打在后撤 / 背走的对手身上）· 战吼 / 振奋的增减伤
      const read = f.readUntil > this.clock;
      if (read) { base *= f.readK; f.readUntil = 0; }
      const chase = !!sd && sd.kind === 'thrust' && (o.state === 'backstep' || (o.state === 'dash' && o.dashDir === f.face) || ((o.state === 'walk' || o.state === 'idle') && o.vx * f.face > 0.4) || (o.state === 'skill' && o.skill && o.skill.kind === 'evade' && o.skill.move < 0));
      if (chase) { base *= sd.chaseK || 1.3; f.stats.chases++; }
      const fb = this.buffOn(f), ob = this.buffOn(o);
      if (fb && fb.dmgK) base *= fb.dmgK;
      if (ob && ob.takeK) base *= ob.takeK;
      // 反击：格开成功后的第一击 ×1.5、不可格挡（用掉即止）
      const riposte = this.countering(f) && !h.arrow;
      if (riposte) { f.counterUntil = 0; f.stats.counters++; base *= f.counterK; }
      // 破绽：打在对手出招起手 / 蓄力 / 格开落空上
      const counter = !riposte && (o.state === 'charge' || o.state === 'parrywhiff' || (ATTACKS.has(o.state) && o.mv && o.phase === 'startup' && o.state !== 'special'));
      if (counter) base *= 1.2;
      let guarded = !riposte && this.guardOf(o, f, h);
      // 硬挡：被连段打中后按住格挡（或后退），武力远高于攻方时有机会挡下后续一击；连段里每串至多一次、第 3 步起（§6.3）
      let deflect = false;
      if (!guarded && !riposte && o.state === 'hitstun' && o.holdGuard && o.grounded && o.hp > 0 && name !== 'special' && (!isStr || (si >= 2 && !f.deflectUsed))) {
        const p = M.clamp((o.war - f.war - 12) / 100, 0, 0.5);
        if (p > 0 && rnd() < p) { guarded = true; deflect = true; if (isStr) f.deflectUsed = true; }
      }
      const n = o.state === 'hitstun' ? f.combo + 1 : 1;        // 这一击是本次连击的第几击
      // 会心（§3）：每一记没被挡的命中恰好取一个随机数（在格开判定之后、伤害浮动之前；p = 0 或关掉时照取）
      let crit = false, tip = false;
      if (!guarded) {
        const roll = rnd();
        if (this.critOn && !riposte && name !== 'special' && !h.arrow) {
          tip = !!mv.tip && h.dx !== undefined && h.dx >= CRIT.TIP_K * h.reach;
          const p = Math.min(CRIT.CAP, critBase(f.war) + Math.min(CRIT.ITEM_CAP, f.critAdd) + (counter ? CRIT.COUNTER : 0) + (isFin ? CRIT.FINISHER : 0) + (tip ? CRIT.TIP : 0) + (f.hp <= CRIT.LOWHP_AT ? CRIT.LOWHP : 0));
          crit = roll < p;
        }
      }
      const rf = SG.Random.rangeFloat(0.92, 1.08);
      let dmg;
      if (guarded) dmg = damage(base, f.war, o.war) * rf * (1 - o.guardRed) * f.chipK;     // 削血：不按连击递减，× 0.2
      else {
        let sc = scaleOf(n);
        if (isFin) sc = Math.max(COMBO.FIN_FLOOR, sc);
        if (name === 'special') sc = Math.max(COMBO.SPECIAL_FLOOR, sc);
        dmg = damage(base, f.war, o.war) * sc * rf * (crit ? f.critK : 1);
        if (f.abil.length) { const d0 = dmg; dmg = this.abilDmg(f, o, h, dmg, isStr, isFin); f.stats.abilGain += dmg - d0; }
      }
      // 金刚不坏（dArmor）：蓄力 / 重击起手中挨打不硬直，只受 dmgK 的伤害——每 ARMOR_CD（4）秒至多一次；
      // 挨轻击（lightTaken）：一次连击的第一击若是轻击，伤害 × dmgK，硬直照旧（第四版调校，偏离 §3「不硬直」：J 起每一串、每串都有轻步，
      // 轻击不硬直 = 连段打不动，(15) 配对实测折合 48 HP；连段里每个轻步都减伤时 4.0 HP；重击起手不设冷却时 5.9 HP——都不合「每种 ≤ 4」）
      let armored = false;
      if (!guarded && o.abil.length && o.hp > 0) {
        const ar = abilOf(o, 'dArmor');
        const k = ar ? M.clamp(+ar.dmgK || 0.6, 0.5, 0.7) : 1;
        if (ar && ar.on === 'heavyStart' && (o.state === 'charge' || (o.state === 'heavy' && o.phase === 'startup')) && this.clock - (o.armorAt || -99) >= DUEL_BUDGET.ARMOR_CD) {
          armored = true; o.armorAt = this.clock; o.stats.abilGain += dmg * (1 - k); dmg *= k;
        } else if (ar && ar.on === 'lightTaken' && mv.type === 'L' && name !== 'special' && n === 1) { o.stats.abilGain += dmg * (1 - k); dmg *= k; }
      }
      // 武技的霸体：崩山起手中挨轻击、招牌擒拿（典韦等）起手中挨任何一击、裸衣 / 藤甲 / 不屈期间挨轻击——只受七成伤害，不退不倒
      let skArmor = false;
      if (!guarded && o.hp > 0 && name !== 'special' && !isFin) {
        const os = o.state === 'skill' ? o.skill : null, light = mv.type === 'L';
        if (os && o.phase === 'startup' && ((os.armorL && light) || os.armor)) skArmor = true;
        else if (ob && ob.armorL && light) skArmor = true;
        if (skArmor) { dmg *= 0.7; armored = true; }
      }
      // 取整：连击中把每击的小数余数带到下一击（整串的总伤害不因逐击四舍五入而偏离设计值；单击仍是整数）
      if (!guarded) {
        const ex = dmg + (n > 1 ? f.dmgCarry || 0 : 0);
        dmg = M.clamp(Math.round(ex), 1, 40);
        f.dmgCarry = M.clamp(ex - dmg, -0.5, 0.5);
        if (riposte && f.counterK > COUNTER_K) f.stats.abilGain += dmg * (1 - COUNTER_K / f.counterK);   // 反击之能（dCounter / dParry.counterK）多打出的部分
        // 连段取消的绝技（§8.6）：这一次破绽（连段 + 绝技）合计至多守方体力上限的一半（§8.5「一次破绽不超过半条体力」；
        // 规格的 49.1 HP 是兵器威力 1 时的数，重兵器（威力 1.05–1.14）的七步 + 绝技实测到 52 HP，故在此封顶）
        if (name === 'special' && f.spCancel && n > 1) dmg = Math.min(dmg, Math.max(0, Math.round(COMBO.CANCEL_CAP * o.hpMax - (f.comboDmg || 0))));
        f.comboDmg = (n > 1 ? f.comboDmg || 0 : 0) + dmg;
      } else dmg = M.clamp(Math.round(dmg), 0, 40);
      o.hp = Math.max(0, o.hp - dmg);
      const dir = f.face;
      const charged = name === 'heavy' && chg >= f.gbMin;
      const crush = guarded && !deflect && isFin && f.blockedRun >= COMBO.CRUSH_RUN;
      const breaks = guarded && (charged || (name === 'special' && finisher) || crush || (!!mv.gb && !deflect));
      const big = !!mv.big || charged || riposte || crit;
      let hs = mv.hitstop * (guarded ? 0.6 : 1) * (charged ? 1.3 : 1);
      if (riposte) hs = Math.max(hs * 1.4, 0.15);
      if (crit) hs += CRIT.HITSTOP;
      // 受击部位与方向（受击动画）：从背后挨打则向前扑
      o.hitH = mv.hitH || 'mid'; o.hitBack = o.face === dir;
      f.stats.hits++;
      if (mv.kind === 'air') f.airHit = true;
      if (guarded) { f.stats.guarded++; const ln = lineOf(mv); if (ln === 'low') o.stats.lowsBlocked++; if (ln === 'overhead') o.stats.ovhBlocked++; }
      else { f.stats.unguarded++; f.stats.dmg += dmg; }
      o.stats.taken++;
      if (crit) { f.stats.crits++; f.stats.critDmg += dmg; f.rage = Math.min(100, f.rage + CRIT.RAGE); }
      if (sd && !guarded) { f.stats.skillHits++; f.stats.skillDmg += dmg; }

      let knock = false;
      if (!guarded) {
        f.combo = n;
        if (isStr) {
          f.rage = Math.min(100, f.rage + COMBO.RAGE_HIT_A[0] + COMBO.RAGE_HIT_A[1] * dmg); o.rage = Math.min(100, o.rage + COMBO.RAGE_HIT_D[0] + COMBO.RAGE_HIT_D[1] * dmg);
          f.strHits++; f.blockedRun = 0; f.stats.stringHits++;
        } else {
          o.rage = Math.min(100, o.rage + 3 + dmg * 1.2);
          f.rage = Math.min(100, f.rage + 3 + dmg * 0.8);
        }
        // 背水（第五版）：落后 COMEBACK.GAP 点以上的一方挨打时多攒怒气（更快攒出绝技翻盘）
        if (this.skillsOn && o.hp > 0 && f.hp - o.hp >= COMEBACK.GAP) o.rage = Math.min(100, o.rage + COMEBACK.K * (3 + dmg));
        if (h.grab) { o.rage = Math.max(0, o.rage - (sd.drain || 0)); f.stats.grabs++; }
        const ls = f.abil.length ? abilOf(f, 'dLifesteal') : null;
        if (ls && f.hp > 0) { const hp0 = f.hp; f.hp = Math.min(f.hpMax, f.hp + Math.min(dmg * Math.min(DUEL_BUDGET.LIFESTEAL_CAP, +ls.k || 0), this.healLeft(f))); f.healed += f.hp - hp0; f.stats.abilGain += f.hp - hp0; }
      }
      if (o.hp <= 0) {
        knock = true; o.ko = true;
      } else if (guarded) {
        if (breaks) {
          this.setState(o, 'guardbreak'); o.stun = 0.8 * o.stunK; this.emit({ type: 'guardbreak', who: o.idx, crush });
          if (crush) { f.stats.guardCrushes++; this.emit({ type: 'guardcrush', att: f.idx, def: o.idx }); }
        } else { this.setState(o, 'guardstun'); o.stun = deflect ? 0.1 : this.blockstunOf(f, o, h); }
        o.vx = dir * (isStr ? mv.pushB * (deflect ? 0.15 : 1) : sd && !h.shot ? (mv.hits && !h.fin ? mv.push * 0.6 : mv.pushB || mv.push) * (deflect ? 0.15 : 1) : mv.push * (deflect ? 0.15 : mv.big ? 0.5 : 0.85));     // 大招被挡时推开得少：收招破绽可被反击；硬挡几乎不退、立刻能还手
        if (isStr) { o.rage = Math.min(100, o.rage + COMBO.RAGE_BLK_D[0] + COMBO.RAGE_BLK_D[1] * dmg); f.rage = Math.min(100, f.rage + COMBO.RAGE_BLK_A); f.blockedRun++; }
        else { o.rage = Math.min(100, o.rage + 2 + dmg); f.rage = Math.min(100, f.rage + 1.5); }
      } else {
        knock = (name === 'heavy' && chg >= 0.6) || (name === 'special' && finisher) || o.y > 0.35 || isFin || !!mv.knock || (!!mv.airKnock && !o.grounded) || chase;
        if (skArmor) knock = false;
        if (!knock && !armored) {
          this.setState(o, 'hitstun');
          o.stun = this.hitstunOf(f, o, h, riposte, crit);
          o.vx = dir * (mv.hits && h.fin && mv.pushEnd ? mv.pushEnd : mv.push) * (riposte && !isStr ? 1.15 : 1);
          if (o.y > 0) o.vy = Math.max(o.vy, 2);
        }
      }
      if (!guarded && f.abil.length && o.hp > 0) knock = this.abilProc(f, o, h, charged, counter || riposte, isFin, tip, knock);
      if (!guarded && o.abil.length && !o.grounded && abilOf(o, 'dWeak')) o.noRegenUntil = this.clock + 3;   // 弱点：空中挨打后 3 秒不回复
      if (knock) {
        this.setState(o, 'knockdown');
        o.vx = dir * (o.ko ? 4.2 : 3.4); o.vy = o.ko ? 6.2 : 5.0; o.y = Math.max(o.y, 0.01);
        o.chargeFull = false;
        hs = Math.max(hs, o.ko ? 0.16 : 0.12);
        if (isStr) { f.strEnded = true; f.lockType = ''; }   // 击倒 / KO：连段到此为止（已锁定的下一步也作废）
        this.emit({ type: 'knockdown', who: o.idx });
      }
      if (isFin && !guarded) {
        hs = Math.max(hs, 0.15);
        if (f.strHits >= NSTEP) f.stats.fullStrings++;
        this.emit({ type: 'finisher', who: f.idx, def: o.idx, name: f.finName, full: f.strHits >= NSTEP, allBeat: f.strAllBeat });
      }
      // 角落：对手退无可退时，反推攻击方
      if (!h.arrow && Math.abs(o.x) >= ARENA - 0.05 && Math.sign(o.x) === dir) f.vx = -dir * (isStr ? (guarded ? mv.pushB : mv.push) : mv.push) * 0.7;
      this.hitstop = Math.max(this.hitstop, hs * HITSTOP_K);
      if (this.skillsOn) this.momentum(f.idx, (guarded ? 0.25 : 1) * dmg * MOMENTUM.HIT + (breaks ? 0.12 : 0));
      const step = isStr ? si + 1 : 0, line = h.arrow ? 'mid' : lineOf(mv);
      const entry = { who: f.idx, dmg, hpA: this.f[0].hp, hpB: this.f[1].hp, move: name === 'str' ? (isStr ? 'str' : mv.type) : name, guarded, t: Math.round(this.time * 100) / 100, step, crit, line };
      if (sd) { entry.sk = sd.kind; if (sd.sig) entry.sig = true; }
      if (isFin) entry.fin = true;     // 终结技（step === NSTEP）；读记录的一方（比武、战报）认 fin，不必记步数
      this.log.push(entry);
      this.emit({ type: 'hit', att: f.idx, def: o.idx, dmg, guarded, deflect, riposte, move: entry.move, kind: mv.type || '', step, big, counter, breaks, crush, crit, tip, charge: chg, arrow: !!h.arrow, hitH: o.hitH, back: o.hitBack,
        finisher, strFin: isFin, line, combo: guarded ? 0 : f.combo, scale: guarded ? 1 : scaleOf(n),
        sk: sd ? sd.kind : '', skName: sd ? sd.name : '', sig: !!(sd && sd.sig), grab: !!h.grab, chase, read, armor: skArmor, shot: !!h.shot, proj: sd && sd.proj,
        x: h.px !== undefined ? h.px : f.x + dir * Math.min(Math.abs(o.x - f.x) * 0.75, f.reach * 0.8),
        y: h.py !== undefined ? h.py : o.y + (mv.kind === 'air' ? 1.1 : 1.25) });
      if (o.ko && !this.result) {
        this.result = { winner: f.idx, kind: 'ko' };
        this.endT = 0;
        this.emit({ type: 'ko', who: o.idx, winner: f.idx, crit });
      }
    }
    // 神兵之能对伤害的修正（白名单内：dLowHp 背水加伤、dCombo 连段加伤、dDmgK 小幅加伤）
    // 神兵之能的命中附加（dProc / dSuperKnock，ITEMS §7.2）：击退、加硬直、灼烧；击倒只在满蓄重击或 p < 1 时（COMBAT-V4 §3）。返回是否击倒
    abilProc(f, o, h, charged, counter, isFin, tip, knock) {
      for (const a of f.abil) {
        const id = a.t || a.id || a.kind;
        if (id === 'dSuperKnock') { if ((a.on || 'heavy') === 'heavy' && h.name === 'heavy') o.vx *= M.clamp(+a.k || 1, 1, 1.5); continue; }
        if (id !== 'dProc') continue;
        const on = a.on || 'first';
        const fire = on === 'first' ? f.stats.unguarded === 1 : on === 'heavy' ? h.name === 'heavy' : on === 'heavyFull' ? charged : on === 'counter' ? counter
          : on === 'comboEnd' ? isFin : on === 'thrust' ? tip : on === 'dash' ? f.fromDash : false;
        if (!fire) continue;
        const p = a.p === undefined ? 1 : M.clamp(+a.p, 0, 1);
        if (p < 1 && rnd() >= p) continue;      // p = 1 不取随机数
        const eff = a.eff || a.kind;
        if (eff === 'knockback') o.vx *= 1.4;
        else if (eff === 'stun') { if (o.state === 'hitstun') o.stun += 0.12; }
        else if (eff === 'burn') { o.burnT = Math.min(5, +a.dur || 3); o.burnDps = Math.min(1.5, +a.dps || 1); }
        else if (eff === 'knockdown' && (charged || p < 1) && o.state === 'hitstun' && !(h.name === 'str' && f.strOn && f.strIdx < FIN_I)) knock = true;   // 不在连段中途击倒
      }
      return knock;
    }
    abilDmg(f, o, h, dmg, isStr, isFin) {
      const lh = abilOf(f, 'dLowHp');
      if (lh && f.hp < (+lh.below > 0 && +lh.below <= 1 ? +lh.below * f.hpMax : +lh.below || 30)) dmg *= Math.min(DUEL_BUDGET.LOWHP_CAP, Math.max(1, +lh.dmgK || 1));   // below：体力比例（ITEMS 0.3）
      const dk = abilOf(f, 'dDmgK');
      if (dk) dmg *= 1 + Math.min(DUEL_BUDGET.DMGK_CAP, Math.max(0, +dk.k || 0));
      const dc = abilOf(f, 'dCombo');
      if (dc && isStr) {
        const on = dc.hit === undefined ? isFin : Array.isArray(dc.hit) ? dc.hit.indexOf(f.strIdx + 1) >= 0 : dc.hit === f.strIdx + 1;
        if (on) dmg += Math.min(3, Math.max(0, +(dc.bonus || dc.bonusDmg) || 0));
        if (f.strIdx < FIN_I && f.seqStr[f.strIdx] === 'L' && dc.lightBonus) dmg *= 1 + Math.min(0.04, +dc.lightBonus);
      }
      return dmg;
    }

    timeUp() {
      const [a, b] = this.f;
      const winner = a.hp >= b.hp ? 0 : 1;     // 相同则挑战者胜（同 BattleModel.duel）
      this.result = { winner, kind: 'time' };
      this.endT = 0;
      this.emit({ type: 'timeup', winner });
    }

    // 立即算完（观战跳过 / 无画面模拟）：双方交给电脑，直到分出胜负
    runToEnd(maxSteps) {
      maxSteps = maxSteps || 60 * 75;
      this.running = true;
      for (let i = 0; i < maxSteps && !this.result; i++) this.step(DT);
      if (!this.result) this.timeUp();
    }

    outcome(kind) {
      const r = this.result || { winner: this.f[0].hp >= this.f[1].hp ? 0 : 1, kind: 'time' };
      const st = f => {
        const s = f.stats;
        return { hits: s.hits, parries: s.parries, parryTries: s.parryTries, counters: s.counters, whiffs: s.whiffs, parryBy: Object.assign({}, s.parryBy),
          strings: s.strings, stringHits: s.stringHits, fullStrings: s.fullStrings, breaks: s.breaks, broken: s.broken, crits: s.crits, critDmg: s.critDmg,
          unguarded: s.unguarded, dmg: s.dmg, guardCrushes: s.guardCrushes, lows: s.lows, overheads: s.overheads, delays: s.delays, onBeat: s.onBeat, late: s.late, early: s.early,
          taken: s.taken, guarded: s.guarded, lowsBlocked: s.lowsBlocked, ovhBlocked: s.ovhBlocked, abilGain: Math.round(s.abilGain * 100) / 100,
          skills: s.skills, skillHits: s.skillHits, skillDmg: s.skillDmg, evades: s.evades, grabs: s.grabs, locks: s.locks, lockWins: s.lockWins, dazes: s.dazes, dazed: s.dazed, chases: s.chases };
      };
      const seenSteps = {};
      for (const f of this.f) if (f.gen && f.gen.name) seenSteps[f.gen.name] = (seenSteps[f.gen.name] | 0) | f.seenMask;
      return { winner: r.winner, kind: kind || r.kind, hpA: this.f[0].hp, hpB: this.f[1].hp, maxA: this.f[0].hpMax, maxB: this.f[1].hpMax, log: this.log.slice(), stats: [st(this.f[0]), st(this.f[1])], seenSteps };
    }
  }

  // ============================================================ 电脑 --
  // 难度由武力决定：反应时间（延迟感知对手动作）、格挡率、连段、出手积极度、绝技使用
  class AI {
    constructor(me) {
      this.me = me;
      // 技巧曲线按武将本人的武力（第四版调校）：装备加的单挑武力（duelWar，至多 +3）只加数值——伤害、出招速度、硬直、格开窗口——
      // 不加电脑的临场判断与技巧（人也不会因为换了兵器就打得更好）；受伤降低的武力照样降低技巧。
      // 复核：技巧也跟着装备涨时，武力 60 的传说全套对无装备同将 78%（门槛 ≤ 75%），改后 67%
      const sw = this.sw = me.wit > 0 ? me.wit : Math.min(me.war, warOf(me.gen));   // me.wit：另定的临场本领（会战中途的单挑，按难度放宽；力道不变）
      // 技巧：武力 20 → 0.4、武力 60 → 0.7、武力 100 → 1（下限较高：普通武将也会防守反击，强将近乎无隙可乘）
      const s = 0.4 + 0.6 * M.clamp((sw - 20) / 80, 0, 1);
      this.s = s;
      // 临场判断（抢回合、不撞对手的出手节奏、场外蓄力、看绝技举防）：武力 25 以下 0.2、50 → 0.47、76 → 0.75，90 以上封顶 0.9——
      // 弱将多半不懂，名将也会失手，不至于滴水不漏
      this.gs = 0.2 + 0.7 * M.clamp((sw - 25) / 65, 0, 1);
      this.react = 0.44 - 0.29 * s;      // 反应时间：武力 100 → 0.15 秒，武力 20 → 0.44 秒
      this.guardP = 0.10 + 0.70 * s;     // 看见来招时举防的概率
      this.comboP = 0.30 + 0.65 * s;     // 命中后接续连段
      this.aggr = 0.28 + 0.40 * s;       // 进入距离后出手的积极度
      this.period = 0.30 - 0.16 * s;     // 决策间隔
      this.whiffP = 0.32 * (1 - s);
      this.antiP = 0.06 + 0.86 * s;      // 识破跳入（对空 / 挡下后反击落地硬直）
      this.punishP = 0.12 + 0.78 * s;    // 抓对手收招的破绽
      // 抓格开落空（第四版调校，偏离第三版的 punishP）：第四版的破绽一抓就是整串（约 20 HP，第三版的轻击三连约 8 HP），
      // 临场判断（gs）不够的电脑常常犹豫——× gs²：武力 74 约 0.36、90 以上 0.73（复核：谨慎机器人一半时候赌格开，落空被整串惩罚，
      // 胜率从第三版的 36% 跌到 19–29%，(7) 要求 ≥ 25%）
      this.whiffPunP = this.punishP * this.gs * this.gs;
      this.pokeP = 0.08 + 0.52 * s;      // 对手走进攻击距离时迎击
      this.stunGuardP = 0.08 + 0.84 * s; // 受击 / 倒地后一恢复就举防
      this.held = { x: 0, up: false, down: false, light: false, medium: false, heavy: false, guard: false, special: false, parry: false, dash: 0 };
      this.taps = { light: 0, medium: 0, up: 0, special: 0, heavy: 0, dir: 0, parry: 0, ovh: 0 };
      // 格开：武力 35 以下几乎不用；越高越常用、拿捏越准。按节奏预约的格开（连段的下一击），按下时刻的误差为三角分布
      // ±(0.18 + 0.25·(1−s)) 秒：对比整个有效窗口（±0.075–0.11 秒）武力 100 ≈ 85% 成功、75 ≈ 67%；受击硬直中看破第三段
      // 只认最后 0.6 × 窗口（±0.045–0.066 秒），但连段节奏固定、误差 × 0.65：武力 100 ≈ 80%、75 ≈ 65%（失手即被打中）。
      // 重击则是反应：与看见其他来招同样的反应时间（this.react），看清即按——只有满蓄重击来得及
      this.parryP = 0.6 * M.clamp((sw - 35) / 65, 0, 1);
      this.parryErr = 0.18 + 0.25 * (1 - s);
      this.parryAt = -1; this.hvSeq = -1; this.pwSeq = -1; this.stanceSeq = -1;
      this.next = 0; this.planX = 0; this.guardUntil = 0; this.seenSeq = -1; this.comboSeq = -1; this.comboGo = false;
      this.chargeTo = 0; this.backUntil = 0;
      this.stunSeq = -1; this.stunGuard = false; this.stunHold = 0;
      this.aa = null; this.punSeq = -1; this.pokeAt = 0; this.lastGuarded = 0; this.zone = false; this.caut = false; this.cautAt = 0; this.patSeq = -1; this.patient = false;
      // 读招：识破连按 / 不看命中的固定连段。武力 40 以下不会，越高越准
      this.rk = M.clamp((sw - 40) / 40, 0, 0.85);   // 武力 40 → 0、60 → 0.5、74 以上 → 0.85
      this.mash = 0.3;                   // 对手「没打中也照样连下去」的倾向（指数平均，0..1）
      this.oSeq = -1; this.oState = ''; this.oHit = false;
      // 「他刚起手」记进习惯（pkN / mash）是当场记的，但要过了反应时间才算数（§20 D16）：否则他一起手，「此刻抢攻会撞上他出手」的估计
      // 当场跳高，电脑在同一步就改为举防——等于零反应读招
      this.clk = 0; this.pkAt = -9; this.mashAt = -9; this.mashWas = 0.3;
      this.ctrSeq = -1; this.mzAt = 0;
      this.p3 = 0; this.hsSeen = -1;     // 对手「挨了第二段就格开第三段」的倾向（指数平均，0..1）
      this.baitUntil = 0;                // 故意只打两段诱对手格开落空：此前料定，无需反应即可抓破绽
      // 回合感与对手的试探习惯（记忆而非反应：只统计已发生的动作，慢慢淡忘；武力越高越会用）
      this.pkN = 0.5; this.pkT = 1;      // 自己站在对手轻击距离内、对手可出手时，对手主动起手的次数 / 时长 → 试探频率（次/秒）
      this.repoke = 0.3;                 // 对手的出手被挡后立刻再出手（抢回合）的倾向
      this.turtle = 0.2;                 // 近身时对手举防不动的时间比例
      this.hvBad = 0;                    // 自己的满蓄重击被格开 / 蓄力中被打的记忆（越多越少用）
      this.blk = null;                   // 刚挡下的一击 { seq, move }：防御硬直一结束就轮到自己
      this.rpWatch = 0;                  // 挡下后观察对手是否立刻再出手（截止时刻）
      this.ttAt = -1;                    // 抢回合的出手时刻（略有迟疑，武力越低越慢）
      this.ttBad = 0; this.ttMine = null; // 抢回合的那一刀被挡 / 被格开 / 被抢先的记忆：越多越常改为慢半拍或不抢
      this.chgFar = false; this.chgAt = 0; // 场外蓄力：在对手够不着处蓄满，待其走进重击距离再松手
      this.spSeq = -1; this.spGuard = false;
      this.hitN = 0; this.quietAt = 0;   // 最近一次交手（打中 / 被挡 / 挨打）的时刻：相持久了会按捺不住
      this.ttLate = false; this.ttDash = false; this.hvWait = 0; this.chaseFar = false; this.lastAtk = ''; this.stopAt = 0;
      // 对手一见自己松开蓄力重击（六成以上）就按格开的倾向（记忆：每次松手看他按没按，慢慢淡忘）。惯于格开时不往他就绪的
      // 格开上送满蓄重击，改为在他够不着处蓄满佯攻（骗他格开落空），趁他格开冷却（看得见）再真打
      this.hvPar = 0.15; this.hvRel = -1; this.hvWatch = null; this.fnt = false; this.fntHold = 0;
      this.ttBack = 0; this.ttChase = false; this.chaseUntil = 0; this.kdSeq = -1; this.okiPick = 1; // 抢回合那一刀被他退开让空的记忆：越多越常改为冲刺斩追击（再追不上就少抢）
      // ---- 第四版（COMBAT-V4 §14）----
      // 连段的接续：cont = 1 − (1 − comboP) × 0.35（武力 100 ≈ 0.98、60 ≈ 0.91、20 ≈ 0.85 每步）；按键在接续点后 U(0, 0.03 + 0.06(1 − s)) 秒，
      // 按错键 0.06(1 − s)
      // 弱将记不全自己的招式谱（第四版调校，偏离 §14.1 的公式：武力 60 以下逐步降低，武力 30 约为一半）——
      // 否则武力 30 的电脑每次得手都打出 20 HP 以上的整串，第三版「弱将好打」的目标（(2)、(5)、(12) 弱将完成数 ≤ 0.15）无从谈起
      this.strSkill = M.clamp(0.45 + (sw - 25) / 70, 0.45, 1);
      this.cont = (1 - (1 - this.comboP) * 0.35) * this.strSkill;
      this.slip = 0.06 * (1 - s);
      this.beatJ = 0.03 + 0.06 * (1 - s);
      this.strSeq = -1; this.strPlan = null; this.delayUntil = 0;
      // 对手招式谱的见识（§14.2）：只认本场看见过的步（+ 同一场战斗 / 大会里的记忆 sim.aiKnow），按位
      this.known = 0; this.knowInit = false; this.kSeq = -1;
      // 习惯（指数平均）：pBreak[k] 对手在我连段第 k 步（0 起）按格开；pDelay 对手迟滞重步；pushy 对手被挡仍接重步；
      // lowP 对手对我的格挡出下段；crouchT 对手蹲着挡
      this.pBreak = new Array(NSTEP).fill(0); this.pbSeq = -1;
      this.pDelay = 0.1; this.pdSeq = -1; this.pushy = 0.2; this.lowP = 0.1; this.crouchT = 0.1;
      this.contB = 0.7; this.cbPend = null;   // 他的连段被我挡下后，还接不接下一步（只连按 J 的接不上：举防中格开下一步就落空）
      this.gLow = false;                 // 举防时蹲挡（↓）
      this.hand = 0.03 + 0.06 * (1 - s); // 看清来招高度后换挡的手上延迟（秒）
      this.gLowTo = null; this.gLowAt = 0;
      this.jabAt = -1;                   // 挡下后对方下一步是已知重步：防御硬直一结束就插一刀
      this.lowSeq = -1;
      // ---- 第五版：武技与性格 ----
      // 性格只改打法的偏好（出手积极度、举防、冒失、武技的取舍、拼刀的劲头），不改技巧（反应、格开、读招只看武力）。
      // 没有武技（opts.skills === false，第四版对照）时性格也不起作用
      this.persona = me.skills.length ? me.persona || 'plain' : 'plain';
      this.skK = 1; this.lockK = 1; this.mixK = 1; this.skGap = 0.2;
      if (this.persona === 'fierce') { this.aggr *= 1.12; this.guardP *= 0.94; this.period *= 0.9; this.whiffP *= 1.2; this.skK = 1.45; this.lockK = 1.15; this.skGap = 0.14; }
      else if (this.persona === 'steady') { this.aggr *= 0.92; this.guardP = Math.min(0.95, this.guardP * 1.06); this.whiffP *= 0.7; this.skK = 0.7; this.skGap = 0.32; }
      else if (this.persona === 'wily') { this.whiffP *= 0.85; this.skK = 1.2; this.mixK = 1.6; }
      this.skNext = 0; this.skSeen = -1; this.evAt = -1; this.evI = -1; this.lkSeq = -1; this.lockAt = 0;
      this.lockRate = (4.2 + 3.6 * s) * this.lockK;   // 拼刀连按（次/秒）：武力 100 约 7.8、50 约 6
    }
    // 武技：某一式（按种类）的序号与是否就绪
    skD(kind) { for (const x of this.me.skills) if (x.def.kind === kind) return x; return null; }
    skI(sim, kind) { const x = this.skD(kind); return x && sim.skillReady(this.me, x) ? x.i : -1; }
    useSk(i) { this.press(i ? 'skill2' : 'skill1'); }
    // 平时用武技（每 skGap 秒至多想一次：猛攻 0.14、常 0.2、稳守 0.32）：看见（有反应延迟）的对手状态 + 距离定用哪一式。返回是否用了
    skNeutral(sim, seen, dist, reach) {
      const me = this.me, foe = sim.other(me), now = sim.clock;
      if (!me.skills.length || !seen || now < this.skNext) return false;
      this.skNext = now + this.skGap;
      const g = this.gs, K = this.skK, fs = seen.state;
      // 每想一次恰好取两个随机数（不论距离、状态走到哪一支）：随机数流不随「真实距离」分岔——否则对手一迈步，
      // 这里多取或少取一个数，电脑往后的每个决定都变了，看上去就像在反应时间之前已经知道（(16) 孪生对照的诚实检查）
      const r = rnd(), r2 = rnd();
      // 距离也按「看见的」他（反应时间之前的位置）：他刚一迈步、电脑还没看见，用不用武技就不该已经变了
      if (typeof seen.x === 'number') dist = Math.abs(seen.x - me.x);
      // 好了却一直没用的武技越来越想用（人也是这样：冷却圈亮着就手痒）：就绪 5 秒起 ×1.5，10 秒起 ×2
      const go = (kind, p) => {
        const x = this.skD(kind);
        if (!x || !sim.skillReady(me, x)) return false;
        const idle = Math.max(0, now - Math.max(x.readyAt, SKILL_OPEN));
        if (r < p * K * (1 + Math.min(1, idle / 10))) { this.useSk(x.i); return true; }
        return false;
      };
      const turtle = fs === 'guard' || fs === 'crouch' || (this.turtle > 0.5 && fs === 'idle');
      // 他倒地 / 起身（打不到他的空当）：吼一声、振奋一下
      if (fs === 'down' || fs === 'getup' || fs === 'knockdown') {
        const ro = this.skD('roar');
        if (ro && dist <= ro.def.radius + 0.5 && go('roar', 0.35 + 0.4 * g)) return true;
        if (go('buff', 0.4 + 0.4 * g)) return true;
        return false;
      }
      const g1 = this.skD('grab');
      if (g1 && dist <= BODY * 2 + g1.def.range + (g1.def.stepIn || 0) * 0.7 && (turtle || fs === 'parry' || fs === 'charge' || fs === 'parrywhiff') && go('grab', 0.3 + 0.45 * g)) return true;
      const slR = me.reach * 1.05 + BODY * 0.5 + 0.45;
      if (dist <= slR && (turtle ? go('slam', 0.2 + 0.4 * g) : (fs === 'idle' || fs === 'walk') && dist > reach * 0.7 && go('slam', 0.06 + 0.1 * g))) return true;
      // 拖刀计 / 锦帆夜袭（闪身带反手斩）：他走进来时先让一步再斩
      const es = this.skD('evade');
      if (es && es.def.strike && (fs === 'walk' || fs === 'dash') && dist <= reach + 0.6 && go('evade', 0.1 + 0.2 * g)) return true;
      const sw = this.skD('sweep');
      // 横扫：长柄扫下盘，够得远——他站着举防最好，他走动 / 收招时也扫（扫中倒地）
      if (sw && dist <= me.reach * sw.def.mv.reachK + BODY * 0.5 - 0.05 && dist > reach * 0.75 && (fs === 'guard' && !seen.low ? go('sweep', 0.3 + 0.35 * g) : (fs === 'idle' || fs === 'walk' || seen.phase === 'recovery') && go('sweep', 0.12 + 0.2 * g))) return true;
      const th = this.skD('thrust');
      if (th) {
        const far = me.reach * th.def.mv.reachK + BODY * 0.5 + (th.def.lunge || 0) * 0.85;
        const away = fs === 'backstep' || (fs === 'walk' && (seen.vx || 0) * me.face > 0.3);
        if (dist > reach * 0.8 && dist <= far && (away ? go('thrust', 0.5 + 0.4 * g) : (fs === 'idle' || fs === 'walk' || seen.phase === 'recovery') ? go('thrust', 0.16 + 0.3 * g) : turtle && go('thrust', 0.04 + 0.08 * g))) return true;
      }
      if (dist <= reach && (fs === 'idle' || fs === 'walk' || turtle || seen.phase === 'recovery') && go('flurry', 0.12 + 0.24 * g)) return true;
      const ro = this.skD('roar');
      if (ro && dist <= ro.def.radius && (foe.rage >= 60 || (dist > reach + 0.3 && r2 < 0.3)) && go('roar', 0.2 + 0.4 * g)) return true;
      if (dist > reach + 0.8 && go('buff', 0.25 + 0.35 * g)) return true;
      // 回身射：拉开一点就放（后跃再射，自带拉开距离）；他举着防就少放
      if (dist > reach * 1.05 && (fs === 'idle' || fs === 'walk' || fs === 'dash' || fs === 'backstep' || seen.phase === 'recovery' ? go('shot', 0.2 + 0.35 * g) : turtle && go('shot', 0.04 + 0.06 * g))) return true;
      return false;
    }
    // 看见对手起武技（有反应延迟）：按招应对——崩山闪 / 格开 / 后撤，突刺举防 / 闪 / 格开，横扫蹲挡，战吼举防或打断，振奋打断……
    skReact(sim, seen, dist, reach) {
      const me = this.me, foe = sim.other(me), now = sim.clock, H = this.held;
      if (!seen || seen.state !== 'skill' || !seen.sk || seen.seq === this.skSeen || foe.seq !== seen.seq || foe.state !== 'skill' || !foe.skill) return false;
      this.skSeen = seen.seq;
      const d = foe.skill, g = this.gs, k = d.kind;
      const T = now + Math.max(0, suOf(foe) - foe.t) / foe.spd;     // 打到的时刻（熟知招式节奏）
      const ev = this.skD('evade'), evR = ev && sim.skillReady(me, ev);
      const planEv = () => { if (!evR || T - now < 0.04) return false; this.evAt = Math.max(now, T - 0.10 - rnd() * 0.08 * (1.5 - this.s)); this.evI = ev.i; H.guard = false; H.x = 0; return true; };
      const guard = (t) => { this.guardUntil = Math.max(this.guardUntil, T + (t || 0.2)); H.guard = true; H.x = 0; return true; };
      const inR = dist <= foe.reach * (foe.mv.reachK || 1) + BODY * 0.5 + (d.lunge || 0) + 0.4;
      if (k === 'slam' || (k === 'sweep' && d.gb) || (k === 'evade' && d.strike)) {
        if (!inR && k !== 'evade') return false;
        const r = rnd();
        if (r < 0.35 * g * this.skK && planEv()) return true;
        if (r < 0.75 * g && sim.parryReady(me) && T - now > 0.06 && rnd() < this.parryP * 1.3) { this.parryAt = Math.max(now, T - me.parryW * 0.5 + (rnd() - 0.5) * this.parryErr * 0.5); H.guard = true; H.x = 0; return true; }
        if (r < 0.9 * g && Math.abs(me.x - me.face * 1.4) < ARENA - 0.3 && k !== 'evade') { H.dash = -me.face; return true; }
        return guard(0.15);
      }
      if (k === 'thrust') {
        if (!inR) return false;
        if (rnd() < 0.25 * g * this.skK && planEv()) return true;
        if (rnd() < this.guardP) return guard();
        return false;
      }
      if (k === 'sweep') { if (inR && rnd() < this.guardP * 0.9) { this.gLow = true; this.gLowTo = null; return guard(); } return false; }
      if (k === 'flurry') { if (inR && rnd() < this.guardP) return guard(0.45); return false; }
      if (k === 'roar') {
        if (dist <= reach && T - now > MOVES.L.startup / me.spd + 0.02 && rnd() < 0.5 * this.s) { this.press('light'); H.x = 0; return true; }
        if (dist <= d.radius + 0.3 && rnd() < 0.3 + 0.6 * g) return guard(0.1);
        return false;
      }
      if (k === 'buff') { if (dist <= reach && T - now > MOVES.L.startup / me.spd + 0.02 && rnd() < 0.6 * this.s) { this.press('light'); H.x = 0; return true; } if (dist <= reach + 0.9 && rnd() < 0.4 * this.s) { this.dashStrike(now); return true; } return false; }
      if (k === 'shot') { if (rnd() < 0.2 * g * this.skK && planEv()) { this.evAt += Math.min(0.25, dist / (d.speed || 26)); return true; } if (rnd() < 0.3 + 0.6 * g) return guard(0.1 + dist / (d.speed || 26)); return false; }
      if (k === 'evade') { if (rnd() < 0.6 * g) { this.planX = 0; H.x = 0; this.guardUntil = Math.max(this.guardUntil, now + 0.2); return true; } }
      return false;
    }
    // 对手第 i 步（0 起）的类型：见过才知道（''）
    typeKnown(i, foe) { return i >= 0 && i < NSTEP && (this.known & (1 << i)) ? foe.seqStr[i] : ''; }
    // 举防高度的习惯（§14.4）：对手越常出下段越常蹲挡（≈ 下段倾向 0.1 → 0.3 之间平滑到 gs），否则站挡
    // 看得及跃劈（反应 + 手上延迟 ≤ 0.85 × 跃劈起手）的电脑把蹲挡当作平时的稳妥架势（§6.4「蹲挡是安全的默认姿势」）：基础 AI_LOW_BASE（0.7）× gs
    habitLow() { return MIXUPS && rnd() < this.gs * M.clamp(Math.max((this.lowP - 0.1) / 0.2, this.react + this.hand <= OVH_SU * 0.85 ? AI_LOW_BASE : 0), 0, 1); }
    // 自己的起手键：招式谱第 1 步是 L（J）还是 M（K）
    s1Key() { return this.me.seqStr[0] === 'M' ? 'medium' : 'light'; }
    // 近身起连段用哪一键：J 能起连段（jEntry，J 起手）就按 J（最快），否则按起手键
    jKey() { return jEntry(this.me.seqStr) >= 0 ? 'light' : this.s1Key(); }
    // 对手连段若按节拍接下一步，下一击打到的时刻（不知道下一步的类型就按 M 的节奏估计，§14.3）
    nextStepHit(sim, foe) {
      if (foe.state !== 'str' || !foe.strOn || foe.strIdx >= FIN_I) return sim.clock + 0.2;
      const ni = foe.strIdx + 1, kt = this.typeKnown(ni, foe) || 'M';
      const su = ni === FIN_I ? STEP['F' + kt].startup : STEP[kt].startup;
      return sim.clock + (Math.max(0, foe.cp - foe.t) + su) / foe.spd;
    }
    // 对手这一招被挡后是「大破绽」（重击、跃劈、扫腿、上挑、重步、终结技、单出的中击）
    bigOf(f) {
      const st = f.state;
      if (st === 'heavy' || st === 'ovh' || st === 'cM' || st === 'cH') return true;
      if (st === 'str') return f.strOn ? f.strIdx === FIN_I || f.atype === 'H' || f.atype === 'M' : f.atype === 'M';
      return false;
    }
    // 他的格开还要多久才好：看得见他按格开（架势 / 冷却圈），有反应延迟——刚按下、还没看清的不算
    foeCd(sim) {
      const f = sim.other(this.me);
      return f.parryReadyAt - PARRY_CD <= sim.clock - this.react ? Math.max(0, f.parryReadyAt - sim.clock) : 0;
    }
    // 时间紧迫 0..1：剩下 45 秒起越来越沉不住气（剩 15 秒时最急）；落后（同分算守擂一方落后：超时判挑战者胜）更急，领先则耗得起。
    // 电脑对电脑（无画面模拟 / 观战）：两边都等对方先出手只会耗到时间——双方都按「急」打
    urg(sim) {
      const me = this.me, foe = sim.other(me);
      const behind = me.hp < foe.hp || (me.hp === foe.hp && me.idx === 1);
      const u = M.clamp((45 - (sim.limit - sim.time)) / 30, 0, 1) * (behind ? 1 : 0.35);
      return foe.ctrl instanceof AI ? Math.max(u, 0.8) : u;
    }
    // 倒地 / 起身中的对手还要多久才打得到（倒地 0.62 秒 → 起身 0.42 秒 → 无敌 0.2 秒；招式节奏是看得出来的）
    hittableIn(foe) {
      if (foe.state === 'knockdown') return 9;
      if (foe.state === 'down') return Math.max(0, 0.62 - foe.t) + 0.42 + 0.2;
      if (foe.state === 'getup') return Math.max(0, 0.42 - foe.t) + 0.2;
      return Math.max(0, foe.invuln);
    }
    // 对手的试探频率（次/秒）与「此刻抢攻会撞上他出手」的风险 0..1
    pokeRate() { return Math.max(0, this.pkN - (this.clk - this.pkAt < this.react ? 1 : 0)) / this.pkT; }
    pokeRisk() { return 1 - Math.exp(-this.pokeRate() * 0.2); }
    // 预约一次格开：瞄准有效区间的正中（站立格开 = 来招前半个窗口；受击硬直中 = 前 0.3 个窗口）按下，误差随武力；
    // 冷却赶不上就不预约。误差算出来早于此刻 = 本该更早按 → 只能此刻按（多半仍落在窗口里，仅限站立格开）
    planParry(sim, T, k, ek) {
      const me = this.me, now = sim.clock;
      const at = Math.max(now, T - me.parryW * (k === undefined ? 0.5 : k) + (rnd() + rnd() - 1) * this.parryErr * (ek || 1));
      if (sim.parryCd(me) > at - now) return false;
      this.parryAt = at;
      return true;
    }
    // 对手正在出的连段若接下一段，下一击打到的时刻
    nextChainHit(sim, foe) { return this.nextStepHit(sim, foe); }
    // 识破程度 0..1：武力 × 对手连按的证据
    read(foe) { return this.rkVs(foe) * this.mashN(); }
    mashN() { return M.clamp(((this.clk - this.mashAt < this.react ? this.mashWas : this.mash) - 0.5) / 0.3, 0, 1); }   // 连按证据：0.5 以下视为正常打法
    // 对手武力高出越多（出招越快越难看清），读招越不灵；武力 85 以上的名将连按起来也快而难读
    rkVs(foe) { return this.rk * M.clamp(1 + (this.me.war - foe.war) / 30, 0, 1) * (1 - 0.35 * M.clamp((foe.war - 85) / 15, 0, 1)); }
    // 识破连按时不在对手的攻击距离里抢攻（对手一进距离就会挥刀，抢攻只会被打断）→ 改为举防，等他打完再还手
    holdOff(sim, seen, rd) {
      const me = this.me, foe = sim.other(me);
      if (rd <= 0 || !seen || seen.phase === 'recovery' || !(seen.state === 'walk' || seen.state === 'idle' || seen.state === 'dash' || ATTACKS.has(seen.state))) return false;
      if (Math.abs(foe.x - me.x) > foe.reach * MOVES.L.reachK + BODY * 0.5 + 0.25 || rnd() >= rd * 0.6) return false;
      this.guardUntil = Math.max(this.guardUntil, sim.clock + 0.25 + rnd() * 0.25); this.held.guard = true; this.held.x = 0; this.planX = 0;
      return true;
    }
    // 不往对手的出手节奏里撞：对手可出手、自己在其轻击距离内，而他惯于频频试探 → 此刻抢攻多半被他抢先打在起手上。
    // 武力越高越懂得改为举防等他出手（挡下后轮到自己）。far：冲刺切入之前（只决定不冲，不举防）
    wary(sim, seen, far) {
      const me = this.me, foe = sim.other(me);
      // 他此刻（或转眼之间）就能出手：硬直 / 收招的长短是看得出来的（自己打出来的硬直更清楚）
      const left = foe.state === 'hitstun' || foe.state === 'guardstun' ? foe.stun - foe.t : foe.mv && foe.phase === 'recovery' ? (totalOf(foe) - foe.t) / foe.spd : -1;
      const ready = (seen && (seen.state === 'idle' || seen.state === 'walk' || seen.state === 'guard' || seen.state === 'dash' || seen.atk)) || (left >= 0 && left < 0.12);
      if (!ready) return false;
      const foeR = foe.reach * MOVES.L.reachK + BODY * 0.5;
      if (!far && Math.abs(foe.x - me.x) > foeR + 0.3) return false;
      // 名将也有一成多按捺不住；相持 2 秒以上越来越沉不住气
      const calm = M.clamp(1 - (sim.clock - this.quietAt - 2) / 3, 0.35, 1) * (1 - 0.8 * this.urg(sim));
      if (rnd() >= Math.min(0.85, (far ? this.gs * 2.6 : this.gs * this.gs * 2.4) * this.pokeRisk()) * calm) return false;
      if (far) return true;
      this.held.x = 0; this.planX = 0;
      // 他这一刀眼看就来（频频试探、此刻正好够得着）：偶尔看准节奏格开它（格开冷却长，失手要挨打，所以不常用），否则举防等他出手
      if (sim.parryReady(me) && sim.actionable(me) && seen && (seen.state === 'idle' || seen.state === 'walk' || seen.state === 'guard') && rnd() < this.parryP * this.pokeRisk() * 0.6) { this.parryAt = sim.clock + 0.03 + rnd() * (0.06 + 0.1 * (1 - this.s)); return true; }
      this.guardUntil = Math.max(this.guardUntil, sim.clock + 0.3 + rnd() * 0.35);
      this.held.guard = true;
      return true;
    }
    // 对手缩着举防的程度 0..1（近身时举防的时间多、又很少主动出手）
    shellK() { return M.clamp((this.turtle - 0.4) / 0.35, 0, 1) * M.clamp(1.5 - 0.6 * this.pokeRate(), 0, 1); }
    // 蓄力的站位：他轻击够不着、自己满蓄重击（含突进）够得着
    chargeSpot(foe) {
      const me = this.me;
      return { lo: foe.reach * MOVES.L.reachK + BODY * 0.5 + 0.06, hi: me.reach * MOVES.heavy.reachK + BODY * 0.5 + 0.22 - 0.08 };
    }
    // 场外蓄力：对手惯于走进来试探时，在他轻击够不着处先蓄满重击，待他走进重击距离（重击比轻击远、且带突进）再松手；
    // 对手一味举防不出手时，走到重击够得着而他轻击够不着处蓄满破防。满蓄重击被格开 / 蓄力中挨打的次数越多越少用
    // 他惯于见刃光就格开、格开又已就绪：满蓄重击改为佯攻（在他够不着处蓄满松手）。看见他的格开在冷却、蓄满打到之前好不了 → 真打
    feintSpot(foe) { const hi = this.chargeSpot(foe).hi + 0.08; return { lo: hi + 0.07, hi: hi + 0.32 }; }
    // 走到蓄力站位、蓄满、打到之前他的格开都好不了
    cdWin(sim) {
      const me = this.me, foe = sim.other(me), walk = Math.max(0, Math.abs(foe.x - me.x) - this.chargeSpot(foe).hi + 0.05) / me.walk;
      return this.foeCd(sim) > walk + CHARGE_MAX + heavySU(1, me.spd) / me.spd + 0.06;
    }
    wantFeint(sim) { return this.hvPar > 0.35 && this.foeCd(sim) === 0; }
    farCharge(sim, seen, dist) {
      const me = this.me, foe = sim.other(me), now = sim.clock, s = this.gs;
      const win = this.cdWin(sim);    // 他格不开（不受蓄力间隔的限制：机不可失）
      if ((now < this.chgAt && !win) || !sim.actionable(me) || !seen || !(seen.state === 'walk' || seen.state === 'idle' || seen.state === 'guard' || (win && (seen.state === 'parry' || seen.state === 'parrywhiff')))) return false;
      const sp = this.chargeSpot(foe), hvR = sp.hi + 0.08;
      const approach = M.clamp((this.pokeRate() - 0.6) / 1.2, 0, 1), shell = this.shellK();
      const pr = win ? 0 : this.hvPar;
      if (shell > 0 && !win && this.wantFeint(sim)) {
        // 佯攻：蓄满了照样松手（够不着、挥空），他一按格开就落空、进冷却
        const fs = this.feintSpot(foe);
        if (dist < fs.lo || dist > fs.hi) return false;
        this.chgAt = now + 0.4;
        if (rnd() >= (0.3 + 0.6 * s) * s * shell * Math.min(1, pr * 1.5) * (1 - this.urg(sim) * 0.5)) return false;
        this.chgAt = now + 0.8 + rnd() * 1.2;
        this.chgFar = 'shell'; this.fnt = true; this.fntHold = rnd() * 0.22; this.heavy(9);
        return true;
      }
      // 他正走过来：估计他走到重击距离还要多久（有反应延迟），约 0.4–1 秒（蓄得够深）才开始蓄
      const prev = sim.seen(foe.idx, this.react + 0.12);
      const vc = prev && seen.clock > prev.clock ? (Math.abs(prev.x - me.x) - Math.abs(seen.x - me.x)) / (seen.clock - prev.clock) : 0;
      const tArr = vc > 0.8 ? (dist - vc * this.react - (hvR - 0.1)) / vc : 9;
      const mode = approach > 0 && dist > sp.lo + 0.1 && tArr > 0.4 && tArr < 1.0 ? 'approach' : shell > 0 && dist >= sp.lo && dist <= sp.hi ? 'shell' : '';
      if (!mode) return false;
      if (!win) this.chgAt = now + 0.4;
      let p = (0.1 + 0.5 * s) * s * (mode === 'shell' ? shell : approach) * (1 - 0.8 * this.hvBad) * (1 - 0.9 * pr);
      if (win && mode === 'shell') p = Math.max(p, (0.35 + 0.6 * s) * Math.min(1, 0.4 + shell) * (1 - 0.5 * this.hvBad));
      if (rnd() >= p) return false;
      this.chgAt = now + 2.2 + rnd() * 2.2;
      this.chgFar = mode; this.fnt = false; this.heavy(9);
      return true;
    }
    // 观察对手的出招习惯（记忆而非反应：只统计已发生的动作）
    observe(sim) {
      const me = this.me, foe = sim.other(me);
      this.clk = sim.clock;
      // 对手在受击硬直中按格开（看得见的出手）/ 自己的第三段被格开：记下这个习惯，慢慢淡忘
      if (foe.state === 'hitstun' && foe.hsParrySeq === foe.seq && this.hsSeen !== foe.seq) { this.hsSeen = foe.seq; this.p3 += (1 - this.p3) * 0.6; }
      this.p3 *= 1 - DT * 0.05;
      // 第四版：他在我连段中按格开（受击硬直中看破 / 举防格开）：记在我下一步上（看得见的出手）
      if (me.state === 'str' && me.strOn && me.strIdx < FIN_I && this.pbSeq !== foe.seq && ((foe.state === 'hitstun' && foe.hsParrySeq === foe.seq) || foe.state === 'parry')) {
        // 他要看破的是哪一步：这一步还没打到（起手中）就是这一步，否则是下一步
        this.pbSeq = foe.seq; const k = me.hitIdx === 0 && me.phase === 'startup' ? me.strIdx : me.strIdx + 1;
        if (k >= 0 && k < NSTEP) this.pBreak[k] += (1 - this.pBreak[k]) * 0.6;
      }
      // 淡忘：第三版的 p3 每秒 × (1 − 0.05)（三连每几秒一次）；第四版一串 8 步（第五版 5 步）、约 16 秒一串，按第三版的速度 8 秒就跌破诱招门槛 0.4，
      // 等不到下一串——改为 AI_HABIT_DECAY（0.02，约 20 秒）。复核：看破机器人对同武力电脑 70–72% → 64–66%（n 960–1600）
      for (let k = 0; k < NSTEP; k++) this.pBreak[k] *= 1 - DT * AI_HABIT_DECAY;
      // 他的招式谱：看见（有反应延迟）他出过的步就记下（§14.2）
      if (!this.knowInit) {
        this.knowInit = true;
        const mem = sim.aiKnow && foe.gen && sim.aiKnow.get ? sim.aiKnow.get(foe.gen.name) : 0;
        this.known = (mem | 0) & SEEN_ALL;
      }
      const sk = sim.seen(foe.idx, this.react);
      if (sk && sk.step >= 0 && !(this.known & (1 << sk.step))) {
        this.known |= 1 << sk.step;
        if (sim.aiKnow && foe.gen && sim.aiKnow.set) sim.aiKnow.set(foe.gen.name, ((sim.aiKnow.get(foe.gen.name) | 0) | (1 << sk.step)) & SEEN_ALL);
      }
      if (sk && sk.delaying && this.pdSeq !== sk.seq) { this.pdSeq = sk.seq; this.pDelay += (1 - this.pDelay) * 0.4; }
      this.pDelay *= 1 - DT * 0.02;
      // 他对我的格挡出下段 / 他蹲着挡：他出下段就记下，出中段 / 上段就慢慢淡忘
      // 下段看见即记（不论当时自己在做什么：挨了扫腿多半已倒地）；中段 / 上段只在冲着自己的格挡来时（§14.4「对手对我的格挡出下段」）才慢慢淡忘
      if (sk && sk.atk && sk.seq !== this.lowSeq && !(sk.state === 'str' && sk.step > 0) && Math.abs(sk.x - me.x) < foe.reach + 1.2) {   // 每次出手只算一次（连段的后续步不算）
        const isLow = sk.state === 'cL' || sk.state === 'cM';
        const myG = me.state === 'guard' || me.state === 'guardstun' || me.state === 'crouch' || this.held.guard;
        if (isLow || myG) { this.lowSeq = sk.seq; if (isLow) this.lowP += (1 - this.lowP) * 0.5; else this.lowP -= this.lowP * 0.03; }
      }
      this.lowP *= 1 - DT * 0.03;
      // 被挡后他接没接下一步（看得见的出手）
      const cb = this.cbPend;
      if (cb) {
        if (foe.state === 'str' && foe.strOn && foe.strIdx > cb.step) { this.contB += (1 - this.contB) * 0.3; this.cbPend = null; }
        else if (!(foe.state === 'str' && foe.strOn) || sim.clock - cb.t > 0.6) { this.contB -= this.contB * 0.3; this.cbPend = null; }
      }
      // 试探频率：自己在对手轻击距离内、对手可出手的时长（约 14 秒的记忆）；近身时对手举防的时间比例
      const d = Math.abs(foe.x - me.x), foeR = foe.reach * MOVES.L.reachK + BODY * 0.5;
      const fade = 1 - DT * 0.07;
      this.pkN *= fade; this.pkT *= fade; this.hvBad *= 1 - DT * 0.03;
      const expo = d <= foeR + 0.15 && (sim.actionable(me) || me.state === 'guard');   // 自己站在他轻击距离内、没在出招
      // 他「可出手 / 举着防」的时长按看见的（有反应延迟）状态累计（§20 D16）：按当下的状态算，他一起手这两个比例当场就变，等于零反应
      const ps = sk ? sk.state : foe.state, pLow = sk ? sk.low : foe.low;
      if ((ps === 'idle' || ps === 'walk' || ps === 'guard') && expo) this.pkT += DT;
      const fg = ps === 'guard' || ps === 'guardstun';
      if (d < foeR + 1 && (fg || ps === 'idle' || ps === 'walk' || ps === 'crouch')) {
        this.turtle += ((fg ? 1 : 0) - this.turtle) * DT * 0.5;
        if (fg || ps === 'crouch') this.crouchT += ((pLow ? 1 : 0) - this.crouchT) * DT * 0.5;
      }
      // 挡下之后：对手被自己打中 → 无从得知；观察期过了也没出手 → 他不抢回合
      if (this.rpWatch) {
        if (foe.state === 'hitstun' || foe.state === 'guardstun' || foe.state === 'knockdown' || foe.state === 'parried') this.rpWatch = 0;
        else if (sim.clock > this.rpWatch) { this.repoke -= this.repoke * 0.2; this.rpWatch = 0; }
      }
      // 抢回合那一刀的结果：打中 → 淡忘；被挡 / 被格开 / 被他抢先打中 → 记下
      const hn = me.stats.hits + me.stats.taken;
      if (hn !== this.hitN) { this.hitN = hn; this.quietAt = sim.clock; }
      // 观察到收招后 0.35 秒：挥空（多半是他挡下就退开）也记下，退开后抓自己挥空的破绽算「被抢先」
      const tm = this.ttMine;
      if (tm) {
        const st = me.stats;
        if (tm.seq < 0 && me.state === 'str') tm.seq = me.seq;
        if (foe.state === 'backstep' || ((foe.state === 'walk' || foe.state === 'idle') && foe.vx * me.face > 0.5)) tm.back = true;
        if (st.guarded > tm.guarded || st.parried > tm.parried || st.taken > tm.taken) {
          this.ttBad += (1 - this.ttBad) * 0.4;
          if (tm.end) this.ttBack += (1 - this.ttBack) * 0.25;
          this.ttMine = null;
        }
        else if (st.hits > tm.hits) { this.ttBad *= 0.75; if (!tm.dash) this.ttBack *= 0.7; this.ttMine = null; }
        else if (tm.seq >= 0 && !tm.end && (me.seq !== tm.seq || (me.phase === 'recovery' && !me.hitIdx))) { tm.end = sim.clock; this.ttBack += (1 - this.ttBack) * (tm.back ? 0.45 : 0.2); }
        else if (tm.end ? sim.clock > tm.end + 0.35 : tm.seq < 0 && sim.clock > tm.t + 0.3) this.ttMine = null;
      }
      this.ttBack *= 1 - DT * 0.01;
      // 自己松开的蓄力重击（六成以上，他的格开当时已就绪——事后看冷却圈就知道；佯攻也算）：他按没按格开
      if (me.state === 'heavy' && me.seq !== this.hvRel) {
        this.hvRel = me.seq;
        this.hvWatch = me.charge >= 0.6 && sim.parryReady(foe) ? { until: sim.clock + heavySU(me.charge, me.spd) / me.spd + 0.12, tries: foe.stats.parryTries } : null;
      }
      const hw = this.hvWatch;
      if (hw) {
        if (foe.stats.parryTries > hw.tries) { this.hvPar += (1 - this.hvPar) * 0.5; this.hvWatch = null; }
        else if (sim.clock > hw.until) { this.hvPar -= this.hvPar * 0.3; this.hvWatch = null; }
      }
      this.hvPar *= 1 - DT * 0.004;
      if (foe.mv && foe.hitIdx > 0 && (me.state === 'hitstun' || me.state === 'knockdown')) this.oHit = true;
      if (foe.seq === this.oSeq) return;
      const prev = this.oState, prevStep = this.oStep;
      const starting = (foe.state === 'str' && foe.strIdx <= (foe.entry || 0)) || foe.state === 'charge' || foe.state === 'cL' || foe.state === 'cM' || foe.state === 'ovh';
      // 他被挡仍接重步（推进型）
      if (foe.state === 'str' && foe.strOn && foe.strIdx >= 1 && foe.atype === 'H' && prev === 'str') this.pushy += (((me.state === 'guardstun' || me.state === 'guard') ? 1 : 0) - this.pushy) * 0.3;
      // 主动起手（轻击 / 中击 / 蓄力 / 下段 / 跃劈 / 冲刺斩）：计入试探频率；挡下后的观察期内起手 = 抢回合
      if (starting && (prev === 'idle' || prev === 'walk' || prev === 'guard' || prev === 'dash' || prev === 'backstep' || prev === 'land' || prev === 'crouch')) {
        if (expo || (d <= foeR + 0.4 && (me.state === 'walk' || me.state === 'idle' || me.state === 'dash'))) { this.pkN += 1; this.pkAt = sim.clock; }
        if (this.rpWatch && sim.clock <= this.rpWatch) { this.repoke += (1 - this.repoke) * 0.35; this.rpWatch = 0; }
      }
      if (this.mashAt !== sim.clock && this.clk - this.mashAt >= this.react) this.mashWas = this.mash;
      const mash0 = this.mash;
      if (prev === 'str' && !this.oHit) {
        // 上一招挥空 / 被挡：接着出下一步（或又一记单出招）= 不看命中的连按；停手 = 有判断
        if (foe.state === 'str' && (foe.strIdx === prevStep + 1 || (!foe.strOn && prevStep < 0))) this.mash += (1 - this.mash) * 0.3; else this.mash -= this.mash * 0.12;
      }
      if (foe.state === 'str' && foe.strIdx <= (foe.entry || 0) && me.state !== 'hitstun' && Math.abs(foe.x - me.x) > foe.reach * MOVES.L.reachK + BODY * 0.5 + 0.08) this.mash += (1 - this.mash) * 0.12;   // 够不着也出手
      if (this.mash !== mash0) this.mashAt = sim.clock;
      this.oSeq = foe.seq; this.oState = foe.state; this.oStep = foe.strOn ? foe.strIdx : -1; this.oHit = false;
    }
    press(k) { this.taps[k] = (this.taps[k] || 0) + 1; }
    // 冲刺斩：先冲刺，冲到够得着再出斩（冲刺中一出斩就失去冲势——同一帧按下只多走半步，够不着）
    dashStrike(now, far) { this.held.dash = this.me.face; this.chaseUntil = now + 0.3; this.chaseFar = !!far; }
    // 重击：同时按住，蓄力到 to 秒后松开（只点按会被当作轻点重击）
    // 举防中按下的重击要等放下防御（下一步）才起手：这期间一直按住，免得被当作轻点
    heavy(to) { this.press('heavy'); this.held.heavy = true; this.chargeTo = to; this.hvWait = 0.12; }

    update(dt, sim) {
      this.observe(sim);
      this.held.down = false;
      this.think(dt, sim);
      if (this.parryAt >= 0 && sim.clock >= this.parryAt - 1e-9) { this.press('parry'); this.parryAt = -1; }
      if (this.evAt >= 0 && sim.clock >= this.evAt - 1e-9) { this.useSk(this.evI); this.evAt = -1; this.held.guard = false; }
      // 连段的下一键（或绝技取消）：到点才按（§14.1 的节拍误差）；这一步没了（被打断 / 已结束）就作罢
      const sp = this.strPlan;
      if (sp) {
        const me0 = this.me;
        if (me0.state !== 'str' || me0.seq !== sp.seq) this.strPlan = null;
        else if (sim.clock >= sp.at - 1e-9) { this.press(sp.key); this.strPlan = null; }
      }
      if (this.jabAt >= 0 && sim.clock >= this.jabAt - 1e-9) { this.jabAt = -1; if (sim.actionable(this.me) || this.me.state === 'guard' || this.me.state === 'guardstun') { this.press('light'); this.held.guard = false; this.held.down = false; } }
      // 举防的高度（§14.4）：蹲挡只在举防时
      if (this.held.guard && this.gLow && MIXUPS) this.held.down = true;
      // 逼近过滤：向前走将进入对手的攻击距离、而对手正在逼近或出招时，高武力改为举防停步（不硬闯）
      const me = this.me, foe = sim.other(me), H = this.held, T = this.taps;
      const dist = Math.abs(foe.x - me.x), foeR = foe.reach * STEP.L.reachK + BODY * 0.5;
      if (dist >= foeR + 0.6) this.zone = false;
      if (H.x === me.face && !H.guard && !H.dash && !T.light && !T.medium && !T.heavy && !T.ovh && !T.up && !T.special && sim.actionable(me) && dist < foeR + 0.4) {
        const seen = sim.seen(foe.idx, this.react);
        const pushy = seen && seen.state !== 'guard' && seen.phase !== 'recovery';
        if (!this.zone || sim.clock >= this.cautAt) { this.zone = true; this.cautAt = sim.clock + 0.35; this.caut = rnd() < 0.1 + 0.75 * this.s; }
        if (pushy && this.caut) {
          H.x = 0; this.planX = 0; H.guard = true;
          this.guardUntil = Math.max(this.guardUntil, sim.clock + 0.25 + rnd() * 0.2);
        }
      }
    }

    // 抓破绽用哪一键：时间够中击（以连段起手）就按起手键，不够就按最快的轻击（§14.1 例外：讲速度时取 L 与 s1 中较快的）
    pk(left) { return this.s1Key() === 'light' || left > MOVES.M.startup / this.me.spd + 0.04 ? this.s1Key() : 'light'; }
    // 自己连段的每一步：打中 / 被挡 / 挥空（判定结束）时决定一次（§14.1）
    strThink(sim, me, foe, dist) {
      if (this.strSeq === me.seq) return;
      const mv = me.mv, su = mv.startup;
      const connected = me.hitIdx > 0, whiffed = !connected && me.t >= su + mv.active;
      if (!connected && !whiffed) return;
      this.strSeq = me.seq;
      const now = sim.clock, s = this.s, i = me.strIdx, nt = me.seqStr[i + 1], fin = i + 1 === FIN_I;
      const landed = connected && (foe.state === 'hitstun' || foe.state === 'knockdown');
      const blocked = connected && (foe.state === 'guardstun' || foe.state === 'guardbreak');
      if (foe.state === 'knockdown' || foe.state === 'down' || foe.ko) return;   // 击倒：连段已结束
      const toCp = Math.max(0, (me.cp - me.t) / me.spd - DT);   // 电脑先于本步的时钟推进思考：me.t 晚一步
      const cdF = this.foeCd(sim), ready = sim.parryReady(foe);
      // 打到下一步要多久（实际秒数）
      const tNext = toCp + (fin ? STEP['F' + nt].startup : STEP[nt].startup) / me.spd;
      let go = false;
      if (landed) {
        go = rnd() < this.cont;
        // 诱招（§14.1）：他惯于在下一步格开、这一步是轻步 → 停手，等他格开落空再抓
        // （× rkVs 而非 rk：读远强于己的对手更难；复核：关羽格开机器人对低 6–12 武力的电脑 69.5% → 71.9%，(7) 要求 ≥ 65%）
        if (go && me.atype === 'L' && ready && this.pBreak[i + 1] > 0.4 && rnd() < this.rkVs(foe) * this.pBreak[i + 1] * 1.5) { go = false; this.baitUntil = now + 0.9; }
        // 绝技取消：怒气满、已连 3 击以上
        if (go && me.rage >= 100 && me.combo >= 3 && i <= 6 && rnd() < 0.6 + 0.3 * s) { this.strPlan = { seq: me.seq, at: now + toCp + 0.01, key: 'special' }; return; }
      } else if (blocked) {
        if (nt !== 'H') {
          // 被挡时只接轻 / 中步；接下来是重步、这一步是轻步而下一步是中步 → 停在轻步上（停在轻步后最安全，§8.4）
          const nn = me.seqStr[i + 2];
          go = !(me.atype === 'L' && nt === 'M' && (nn === 'H' || fin)) || rnd() < 0.25 * (1 - this.gs);
        } else {
          // 重步：(a) 他的格开冷却比打到这一步还久；(b) 压制破防：已连挡 5 步、下一步是终结技
          if (cdF > tNext + 0.05 && rnd() < this.gs) go = true;
          else if (fin && me.blockedRun >= COMBO.CRUSH_RUN && rnd() < 0.7 * this.gs * (cdF > tNext ? 1 : 0.3)) go = true;
          else go = rnd() < 0.08 * (1 - this.gs);    // 弱将偶尔照样往上送
        }
        if (fin && nt !== 'H' && me.blockedRun >= COMBO.CRUSH_RUN) go = go || rnd() < 0.7 * this.gs;
      } else go = rnd() < this.comboP * (1 - s) * 0.6;     // 挥空：多半停手
      if (!go) return;
      // 按错键（弱将）
      let key = TYPE_KEY[nt];
      if (rnd() < this.slip) { const o = ['light', 'medium', 'heavy'].filter(k => k !== key); key = o[(rnd() * 2) | 0]; }
      let jit = rnd() * this.beatJ;
      // 迟按（§9.3「电脑三样都用」：迟按 ≤ 0.08 秒仍是真连段）：他惯于在下一步看破（pBreak > 0.35）→ 按 rkVs × pBreak 故意按晚 0.04–0.075 秒，
      // 打乱他按节拍的格开（只对可被看破的第 3 步起；重步另有迟滞）
      if (landed && nt !== 'H' && i + 1 >= COMBO.MIN_STEP - 1 && this.pBreak[i + 1] > 0.35 && rnd() < this.rkVs(foe) * this.pBreak[i + 1]) jit = Math.min(0.075, jit + 0.04 + rnd() * 0.035);
      const at = now + toCp + jit;
      this.strPlan = { seq: me.seq, at, key };
      // 迟滞（§14.1）：下一步是重步、他惯于看破（pBreak > 0.35）→ 按 rk × pBreak 迟滞 U(0.06, 0.14) 秒；他的格开没好时不超过 0.08（保持真连段）
      this.delayUntil = 0;
      if (key === 'heavy' && nt === 'H' && this.pBreak[i + 1] > 0.35 && rnd() < this.rk * this.pBreak[i + 1]) {
        let d = 0.06 + rnd() * 0.08;
        if (!ready && landed) d = Math.min(d, COMBO.DELAY_TRUE);
        const stepStart = Math.max(now + toCp, at);
        this.delayUntil = stepStart + (STEP[fin ? 'FH' : 'H'].startup - COMBO.WIN_EARLY) / me.spd + d;
      }
    }

    think(dt, sim) {
      const me = this.me, foe = sim.other(me), now = sim.clock, H = this.held, s = this.s;
      H.dash = 0;
      const dist = Math.abs(foe.x - me.x);
      const reach = me.reach * MOVES.L.reachK + BODY * 0.5 - 0.03;   // 轻击实际判定距离（略保守）
      const seen = sim.seen(foe.idx, this.react);
      // 举防中看清来招的高度（反应延迟 + 手上延迟，§14.4）：上段起手较慢（0.32 秒）多半来得及，下段（0.10 / 0.16 秒）多半来不及
      if (seen && seen.atk && seen.phase === 'startup' && (me.state === 'guard' || me.state === 'guardstun' || this.held.guard)) {
        const want = seen.line === 'overhead' ? false : seen.line === 'low' ? true : null;
        if (want !== null && want !== this.gLow && this.gLowTo !== want) { this.gLowTo = want; this.gLowAt = now + this.hand; this.gLowSrc = seen.clock; }
      }
      // 看见起跳（离地即看得见）：空中攻击是上段，站起来挡
      if (seen && seen.state === 'jump' && this.gLow && this.gLowTo === null) { this.gLowTo = false; this.gLowAt = now + this.hand; this.gLowSrc = seen.clock; }
      if (this.gLowTo !== null && now >= this.gLowAt) { this.gLow = this.gLowTo; this.gLowTo = null; }
      // 冲刺斩：冲到够得着（追退开的对手要更近）或冲势将尽再出斩
      if (now < this.chaseUntil && me.state === 'dash') { if (dist <= reach - (this.chaseFar ? 0.35 : 0.1) || me.t >= 0.19) { this.chaseUntil = 0; this.press('light'); } return; }
      // 拼刀：连按（人看得出来要按，第一下有反应延迟）；施展武技中：不动
      if (me.state === 'lock') {
        H.x = 0; H.guard = false; H.heavy = false; this.parryAt = -1; this.evAt = -1;
        if (this.lkSeq !== me.seq) { this.lkSeq = me.seq; this.lockAt = now + this.react * 0.7; }
        if (now >= this.lockAt) { this.press('light'); this.lockAt = now + (0.75 + rnd() * 0.5) / this.lockRate; }
        return;
      }
      if (me.state === 'skill') { H.x = 0; H.guard = false; H.heavy = false; return; }

      // 上一步是否正在蓄力 / 满蓄重击起手（被打断或被格开时记下）
      const lastAtk = this.lastAtk;
      this.lastAtk = me.state === 'charge' || (me.state === 'heavy' && me.charge >= 0.85 && me.phase === 'startup') ? 'charge' : '';
      // 蓄力：到达预定蓄力量后松开
      if (me.state === 'charge') {
        H.x = 0; H.guard = false;
        this.hvWait = 0;
        if (!this.chgFar) { H.heavy = me.t < this.chargeTo; return; }
        // 场外蓄力：按看到的对手位置与来势（有反应延迟）估计松手后打到时的距离——蓄满且他将进入重击距离才松手；
        // 他逼到轻击距离边上（再等就要挨他一刀）则提前松手；蓄满后他迟迟不来、或摆出格开架势，也就松手了
        const hvR = me.reach * MOVES.heavy.reachK + BODY * 0.5 + 0.22, foeR = foe.reach * MOVES.L.reachK + BODY * 0.5;
        const prev = sim.seen(foe.idx, this.react + 0.12);
        const vc = seen && prev && seen.clock > prev.clock ? Math.max(0, (Math.abs(prev.x - me.x) - Math.abs(seen.x - me.x)) / (seen.clock - prev.clock)) : 0;
        const dNow = (seen ? Math.abs(seen.x - me.x) : dist) - vc * this.react;
        const dImp = dNow - vc * (heavySU(Math.min(1, me.t / CHARGE_MAX), me.spd) / me.spd);
        // 迎着走来的对手：蓄到六成以上（打中即击倒）就可以松手；对着缩着举防的对手：非蓄满（破防）不松手；
        // 倒地的对手：松手后打到时他刚好起身无敌结束
        const full = me.t >= (this.chgFar === 'shell' ? CHARGE_MAX : CHARGE_MAX * 0.65);
        const tImp = heavySU(Math.min(1, me.t / CHARGE_MAX), me.spd) / me.spd;
        const okiGo = this.chgFar === 'oki' && this.hittableIn(foe) <= tImp + 0.03;
        const go = okiGo || (this.chgFar !== 'oki' && full && dImp <= hvR - 0.06) || ((dNow <= foeR - 0.05 || (vc > 0.5 && dNow <= foeR + 0.08)) && me.t >= 0.45) || me.t >= CHARGE_MAX + 0.26 ||
          (this.fnt && me.t >= CHARGE_MAX + this.fntHold) ||
          (seen && seen.state === 'parry') || (seen && ATTACKS.has(seen.state) && seen.phase !== 'recovery' && dist < foe.reach + 0.6 && me.t >= 0.3);
        H.heavy = !go;
        if (go) { this.chgFar = false; this.fnt = false; }
        return;
      }
      if (this.hvWait > 0 && (sim.actionable(me) || me.state === 'guard')) { this.hvWait -= dt; H.heavy = true; H.guard = false; H.x = 0; return; }
      this.hvWait = 0; H.heavy = false; this.chgFar = false; this.fnt = false;
      // 受击 / 被挡 / 倒地：高武力会按住格挡，一恢复就举防（并有机会格开弱者的连段）
      if (me.state === 'hitstun' || me.state === 'guardstun' || me.state === 'guardbreak' || me.state === 'knockdown' || me.state === 'down' || me.state === 'getup' ||
        me.state === 'parried' || me.state === 'parrywhiff') {
        if (this.stunSeq !== me.seq) {
          this.stunSeq = me.seq; this.stunGuard = rnd() < this.stunGuardP; this.stunHold = 0.1 + rnd() * 0.22;
          this.parryAt = -1; this.ttAt = -1;
          // 挡下的是哪一招：硬直一结束就轮到自己（见下方「抢回合」）；挨打则作罢
          this.blk = me.state === 'guardstun' && ATTACKS.has(foe.state) && foe.state !== 'special' && foe.mv && foe.mv.kind !== 'air' ? { seq: foe.seq, move: foe.state, big: this.bigOf(foe), str: foe.strOn, step: foe.strIdx } : null;
          // 挨打 / 挡下时重新定举防高度（§14.4）：对手惯出下段 → 多半蹲挡
          this.gLow = this.habitLow();
          // 满蓄重击被格开 / 蓄力中被打：记下，往后少用
          if ((me.state === 'parried' || me.state === 'hitstun' || me.state === 'knockdown') && lastAtk === 'charge') this.hvBad += (1 - this.hvBad) * 0.45;
          const rk = this.rkVs(foe);
          // 看破连段（§14.3）：被对手连段第 k ≥ 2 步打中、格开已就绪 → 算准下一步打到的时刻按下格开。概率按下一步的类型
          // （轻 0.25 · 中 0.35 · 重 / 终结 0.55）、见没见过（没见过 × 0.3，按中击的节奏估）与读招；他惯于迟滞则瞄晚 0.10 秒
          if (me.state === 'hitstun' && me.grounded && foe.state === 'str' && foe.strOn && foe.strIdx >= 1 && foe.strIdx < FIN_I && sim.parryReady(me)) {
            const ni = foe.strIdx + 1, kt = this.typeKnown(ni, foe), fin = ni === FIN_I;
            const w = fin ? 0.55 : kt === 'H' ? 0.55 : kt === 'M' ? 0.35 : kt === 'L' ? 0.25 : 0.35;
            if (rnd() < this.parryP * w * (kt ? 1 : 0.3) * (0.5 + 0.5 * rk)) {
              let T = this.nextStepHit(sim, foe);
              if (this.pDelay > 0.4 && kt === 'H') T += 0.10;
              const planned = this.planParry(sim, T, COMBO.HS_K_TYPE[fin ? 'F' : (kt || 'M')] * 0.5, 0.65);
              // 测试钩子（tests/duel-bots.js (12) 诚实检查）：预计打到的时刻 vs 按节拍的真实时刻
              if (planned && this.onPlan) this.onPlan({ step: ni, known: !!kt, type: foe.seqStr[ni], T, trueT: now + (Math.max(0, foe.cp - foe.t) + stepMove(foe.seqStr, ni).startup) / foe.spd, at: this.parryAt, now });
            }
          }
          // 挡下连段的一步：下一步见过 → 多半格开它（全窗口），然后反击；没见过也偶尔一试
          if (me.state === 'guardstun' && foe.state === 'str' && foe.strOn && foe.strIdx < FIN_I) this.cbPend = { step: foe.strIdx, t: now };
          if (me.state === 'guardstun' && foe.state === 'str' && foe.strOn && foe.strIdx < FIN_I && sim.parryReady(me)) {
            const kt = this.typeKnown(foe.strIdx + 1, foe);
            if (rnd() < this.parryP * (0.10 + 0.50 * (kt ? 1 : 0)) * M.clamp(this.contB / 0.5, 0, 1)) this.planParry(sim, this.nextStepHit(sim, foe));
            // 下一步是已知的重步：防御硬直一结束就插一刀（重步前有 0.10 秒的空隙）
            else if (kt === 'H' && foe.strIdx + 1 < FIN_I && rnd() < this.punishP * 0.5) this.jabAt = now + Math.max(0, me.stun - me.t - DT);
          }
          // 单出的轻击 / 中击被挡：他惯于连按 → 格开下一击
          if (me.state === 'guardstun' && foe.state === 'str' && !foe.strOn && sim.parryReady(me) && rnd() < this.parryP * 0.6 * this.mashN())
            this.planParry(sim, now + Math.max(0, me.stun - me.t) + MOVES.L.startup / foe.spd + 0.03);
        }
        // 挡下对手的大招（重击、跃劈、扫腿、重步、终结技……）：记下，硬直一结束就反击其收招破绽；终结技被挡必反击（§14.3）
        if (me.state === 'guardstun' && this.ctrSeq !== foe.seq && this.bigOf(foe)) {
          const fin = foe.state === 'str' && foe.strOn && foe.strIdx === FIN_I;
          if (fin || rnd() < this.punishP * this.rkVs(foe) * (0.125 + 0.375 * Math.max(this.read(foe), foe.strOn ? 0.5 : 0))) this.ctrSeq = foe.seq;
        }
        H.guard = this.stunGuard; H.x = 0;
        if (foe.state === 'special' && seen && seen.state === 'special' && seen.seq === foe.seq) {
          if (this.spSeq !== foe.seq) { this.spSeq = foe.seq; this.spGuard = rnd() < 0.3 + 0.5 * this.gs; }
          H.guard = H.guard || this.spGuard;
        }
        if (this.stunGuard) this.guardUntil = Math.max(this.guardUntil, now + this.stunHold);
        return;
      }
      // 连段（§14.1）：每一步打中 / 被挡 / 挥空时决定接不接下一步，按在接续点之后（节拍误差随武力）
      if (me.state === 'str') {
        if (me.strOn && me.strIdx < FIN_I) this.strThink(sim, me, foe, dist);
        else if (!me.strOn && this.comboSeq !== me.seq) this.comboSeq = me.seq;
        H.x = 0; H.guard = false; H.down = false;
        H.heavy = this.delayUntil > 0 && now < this.delayUntil && !this.strPlan;
        return;
      }
      H.heavy = false; this.delayUntil = 0;
      this.comboDone = false;
      const free = sim.actionable(me) || me.state === 'guard';
      // 格开成功：趁对手硬直反击（第一击 ×1.5 不可挡）——近则重击或连段，远则冲刺斩
      if (me.state === 'parryok' || (sim.countering(me) && free)) {
        this.guardUntil = 0; H.guard = false; this.parryAt = -1;
        if (dist <= reach + 0.05) {
          if (foe.state === 'parried' && rnd() < 0.25 + 0.4 * s) this.heavy(0.14 + rnd() * 0.12);
          else this.press(this.s1Key());          // 反击以本人连段起手（§8.6）
          H.x = 0;
        } else if (dist <= reach + 0.85) {
          // 弹刀姿势里先出的是轻击（够不着就挥空）：先冲刺，冲刺中再出斩
          this.dashStrike(now);
        } else H.x = me.face;
        return;
      }
      // 诱招得手：对手果然格开落空 → 立即抓破绽（早有预料，不必等看清）
      if (now < this.baitUntil && foe.state === 'parrywhiff' && free) {
        this.baitUntil = 0; this.guardUntil = 0; H.guard = false;
        if (dist <= reach) { this.press(this.pk(PARRY_WHIFF - foe.t)); H.x = 0; return; }
        if (dist <= reach + 1.2) { this.dashStrike(now); return; }
      }
      // 已预约格开：举防不动，等那一刻
      if (this.parryAt >= 0) { this.blk = null; if (free) { H.guard = true; H.x = 0; } return; }
      if (me.state === 'parry') { H.x = 0; H.guard = false; return; }
      // 对手放绝技（定格期间看得清清楚楚）：绝技不可格开，也躲不开突进——举防硬吃（被终结一击破防也比连挨四刀轻）
      if (foe.state === 'special' && seen && seen.state === 'special' && seen.seq === foe.seq) {
        if (this.spSeq !== foe.seq) { this.spSeq = foe.seq; this.spGuard = rnd() < 0.3 + 0.5 * this.gs; }
        if (this.spGuard && (free || me.state === 'guardstun')) { this.blk = null; this.ttAt = -1; H.guard = true; H.x = 0; return; }
      }
      // 第五版：对手起武技 → 应对；预约了闪身 → 等那一刻
      if (free && this.skReact(sim, seen, dist, reach)) { this.blk = null; this.ttAt = -1; return; }
      if (this.evAt >= 0) { if (free) { H.guard = false; H.x = 0; } return; }
      // 抢回合：挡下对手的一击、防御硬直刚结束（连段的下一击早该到了，没到就是打完了）——
      // 大招（第三段 / 重击）收招慢，按招式节奏算得出来得及就反击；轻击被挡后双方几乎同时能动：对手不惯于立刻再出手
      // 就趁他收刀抢先出手（略有迟疑，武力越低越慢、越常错过），惯于立刻再出手的则改为格开他那一刀或继续举防
      if (this.blk && free) {
        const b = this.blk; this.blk = null;
        const same = foe.seq === b.seq && !!foe.mv;
        const left = same ? Math.max(0, (totalOf(foe) - foe.t) / foe.spd) : 0;
        const need = MOVES.L.startup / me.spd + (dist <= reach ? 0 : 0.07 + (dist - reach) / 7.4);
        const big = !!b.big;
        // 对手武力高出越多（出手快、收招也快）越难抢到回合；弱将（临场判断差）多半想不到
        const gapK = M.clamp(1 + (me.war - foe.war) / 45, 0.3, 1) * Math.min(1, this.gs / 0.6);
        this.rpWatch = now + left + 0.14;    // 他收刀后 0.14 秒内再出手 = 惯于立刻抢回合
        if (big && same) {
          // 这一判定取代了防御硬直中「记下大招」的那一次（不重复掷骰）
          const go = left > need - 0.02 && dist <= reach + 1.0 && rnd() < this.punishP * gapK * 0.6;
          this.ctrSeq = -1;
          if (go) {
            this.guardUntil = 0; H.guard = false;
            if (dist <= reach) { this.press(this.pk(left)); H.x = 0; return; }
            this.dashStrike(now); return;
          }
        }
        if (!big && dist <= reach + 0.8 && foe.state !== 'special') {
          const rp = this.repoke;
          if (rp > 0.45 && sim.parryReady(me) && rnd() < this.parryP * (rp - 0.3) * AI_REPOKE_K &&
            this.planParry(sim, now + left + MOVES.L.startup / foe.spd + 0.03)) { this.guardUntil = 0; H.guard = true; H.x = 0; return; }
          // 够不着（对手兵器长、挡下后又被推开）：冲刺斩抢回合
          const out = dist > reach;
          // 他惯于挡下就退开（站着出的这一刀多半挥空、反被他抓）：改为冲刺斩追上去（立刻出手，冲刺比后撤快）；连冲刺斩也追不上就少抢
          const tb = this.ttBack, chase = rnd() < tb * (0.5 + 0.5 * this.gs);
          if (rnd() < 0.85 * this.gs * gapK * (1 - 0.9 * rp) * (1 - 0.45 * this.ttBad) * (1 - 0.5 * tb * tb)) {
            // 他惯于挡住（或格开）立刻还手的那一刀：多半改为慢半拍——举防等他放下防御再出手
            this.ttLate = rnd() < this.ttBad * 0.8;
            this.guardUntil = 0; H.guard = this.ttLate; H.x = 0;
            this.ttAt = now + (this.ttLate ? 0.28 + rnd() * 0.27 : rnd() * (0.05 + 0.14 * (1 - this.gs))); this.ttDash = out || (chase && !this.ttLate); this.ttChase = this.ttDash && !out;
          }
        }
      }
      if (this.ttAt >= 0) {
        if (!free) this.ttAt = -1;
        else if (foe.state === 'special') this.ttAt = -1;
        else if (now >= this.ttAt) {
          this.ttAt = -1;
          // 慢半拍出手时他已退开：近则冲刺斩，远了就作罢
          if (dist > reach + (this.ttDash ? 0.85 : this.ttLate ? 0.7 : 9)) { H.guard = false; return; }
          H.guard = false; H.x = 0;
          // 追击退开的对手：先冲刺，冲到够得着再出斩（冲刺一出斩就失去冲势，只多走半步）
          if (this.ttChase) this.dashStrike(now, true);
          else if ((this.ttDash || this.ttLate) && dist > reach) this.dashStrike(now);
          else this.press(this.ttLate ? this.s1Key() : 'light');      // 慢半拍那一刀不拼快：以本人连段起手
          this.ttMine = { t: now, hits: me.stats.hits, guarded: me.stats.guarded, parried: me.stats.parried, taken: me.stats.taken, seq: -1, end: 0, back: false, dash: !!H.dash };
          return;
        }
        else { H.guard = !!this.ttLate; H.x = 0; return; }
      }
      // 看清重击起手（刃口闪光）：反应时间与看见其他来招相同。看清即按（手上再慢 0–0.05 秒，武力越低越慢）；
      // 熟知招式节奏，算得出来不来得及——轻点重击（约 0.15 秒）看到时已打到，来不及就举防；满蓄重击（约 0.27 秒，会破防）
      // 武力高者常能当场格开，但至多不到一半（HEAVY_PARRY_CAP），其余照样被破防或挨打
      if (foe.state === 'heavy' && foe.phase === 'startup' && foe.seq !== this.hvSeq && free && sim.parryReady(me)) {
        const sn = sim.seen(foe.idx, this.react);
        if (sn && sn.state === 'heavy' && sn.seq === foe.seq) {
          this.hvSeq = foe.seq;
          const mvH = MOVES.heavy, at = now + rnd() * 0.05 * (1.6 - s), T = now + (suOf(foe) - foe.t) / foe.spd;
          if (at < T - 0.01 && Math.abs(sn.x - me.x) <= foe.reach * mvH.reachK + BODY * 0.5 + 0.6 && rnd() < Math.min(HEAVY_PARRY_CAP, this.parryP * (0.55 + 0.45 * foe.charge))) {   // 距离按看见的那一刻
            this.parryAt = at; H.guard = true; H.x = 0; return;
          }
        }
      }
      // 第五版：看清蓄得深的重击起手 → 闪身（闪过即看穿，下一击加伤），或举刀迎上去（重击对重击 → 拼刀）
      if (foe.state === 'heavy' && foe.phase === 'startup' && foe.charge >= 0.5 && foe.seq !== this.hvEvSeq && free && this.parryAt < 0 && me.skills.length) {
        const sn = sim.seen(foe.idx, this.react), ev = this.skD('evade');
        if (sn && sn.state === 'heavy' && sn.seq === foe.seq) {
          this.hvEvSeq = foe.seq;
          const T = now + (suOf(foe) - foe.t) / foe.spd, inR = Math.abs(sn.x - me.x) <= foe.reach * MOVES.heavy.reachK + BODY * 0.5 + 0.6;
          if (ev && sim.skillReady(me, ev) && T - now > 0.05 && inR && rnd() < 0.35 * this.gs * this.skK) {
            this.evAt = Math.max(now, T - 0.10 - rnd() * 0.06); this.evI = ev.i; H.guard = false; H.x = 0; return;
          }
          if (T - now > 0.04 && inR && sim.actionable(me) && rnd() < 0.4 * this.gs * this.lockK) { this.heavy(0.5); H.guard = false; H.x = 0; return; }
        }
      }
      // 看见对手摆出格开架势：不往刀口上撞，停手等他落空（落空后由下面一段抓破绽）
      if (seen && seen.state === 'parry' && free) {
        if (seen.seq !== this.stanceSeq) { this.stanceSeq = seen.seq; this.stanceHold = rnd() < 0.1 + 0.8 * s; }
        if (this.stanceHold) { this.planX = 0; H.x = 0; H.guard = false; this.guardUntil = 0; return; }
      }
      // 对手格开落空：抓破绽（按剩余破绽时间判断来不来得及，远则冲刺斩；时间充裕时用重击）
      if (seen && seen.state === 'parrywhiff' && seen.seq !== this.pwSeq && free) {
        this.pwSeq = seen.seq;
        const left = foe.state === 'parrywhiff' && foe.seq === seen.seq ? PARRY_WHIFF - foe.t : 0;
        const need = MOVES.L.startup / me.spd + (dist <= reach ? 0 : 0.07 + (dist - reach) / 7.4);
        if (left > need - 0.02 && dist <= reach + 1.2 && rnd() < this.whiffPunP) {
          this.guardUntil = 0; H.guard = false;
          if (dist <= reach) {
            if (left > (0.12 + heavySU(0.13 / CHARGE_MAX, me.spd)) / me.spd + 0.03 && rnd() < 0.5 * s) this.heavy(0.13); else this.press(this.pk(left));
            H.x = 0; return;
          }
          this.dashStrike(now); return;
        }
      }
      // 自己的攻击被挡：高武力预料对手会反击，收招后先举防
      if (me.stats.guarded !== this.lastGuarded) {
        this.lastGuarded = me.stats.guarded;
        const mv = me.mv;
        const left = mv ? (totalOf(me) - me.t) / (me.state === 'special' ? 1 : me.spd) : 0;
        if (rnd() < 0.1 + 0.7 * s) this.guardUntil = Math.max(this.guardUntil, now + left + 0.18 + rnd() * 0.25);
      }
      // 反击：刚挡下 / 格开的大招还在收招（按招式节奏算好来得及）
      if (this.ctrSeq >= 0 && free) {
        const fm = foe.mv;
        if (this.ctrSeq === foe.seq && fm && foe.phase === 'recovery') {
          const left = (totalOf(foe) - foe.t) / foe.spd;
          const need = MOVES.L.startup / me.spd + (dist <= reach ? 0 : 0.07 + (dist - reach) / 7.4);
          if (left > need - 0.02 && dist <= reach + 1.1) {
            this.ctrSeq = -1; this.guardUntil = 0; H.guard = false;
            if (dist <= reach) { this.press(this.pk(left)); H.x = 0; return; }
            this.dashStrike(now); return;
          }
        }
        if (this.ctrSeq !== foe.seq || !fm) this.ctrSeq = -1;
      }
      // 对手被破防：立即追击
      if ((foe.state === 'guardbreak' || foe.state === 'parried') && free && foe.t < foe.stun - MOVES.L.startup / me.spd) {   // 被格开 / 震慑 / 拼刀输了同理
        this.guardUntil = 0; H.guard = false;
        if (dist <= reach) { this.press(foe.stun - foe.t > MOVES.M.startup / me.spd + 0.05 ? this.s1Key() : 'light'); H.x = 0; return; }
        if (dist <= reach + 1.2 && me.state !== 'guard') { this.dashStrike(now); return; }
        H.x = me.face; return;
      }

      // 对空：看见对手跳向自己（有反应延迟）→ 按武力决定是否识破：迎击下落中的对手，或挡下空中斩再反击落地硬直
      const foeAir = foe.y > 0.02 || foe.state === 'jump' || foe.state === 'air';
      if (!foeAir && foe.state !== 'land') this.aa = null;
      if (!this.aa && foeAir && seen && (seen.state === 'jump' || seen.state === 'air')) {
        const toward = (me.x - foe.x) * foe.vx > 0.2 || dist < 1.4;
        if (toward && dist < foe.reach + 3) this.aa = rnd() < this.antiP ? (rnd() < 0.5 ? 'strike' : 'guard') : 'miss';
      }
      if ((this.aa === 'strike' || this.aa === 'guard') && free) {
        if (foeAir) {
          if (this.aa === 'strike') {
            const lead = MOVES.L.startup / me.spd + DT;
            const ty = foe.y + foe.vy * lead - 0.5 * GRAV * lead * lead;
            const dx = (foe.x + foe.vx * lead - me.x) * me.face;
            if (foe.vy < 1.5 && ty < 0.8 && ty > -0.2 && dx > -0.1 && dx <= me.reach * MOVES.L.reachK + BODY * 0.5 - 0.05) {
              // 第四版：够得着就用 ↓L 上挑（打得到空中、出手后空中攻击打不到自己），否则轻击
              if (MIXUPS && dist <= reach * 0.95) { this.press('heavy'); H.down = true; } else this.press('light');
              this.aa = 'done'; H.guard = false; H.x = 0; return;
            }
            if (Math.abs(foe.x - me.x) < 0.9 && foe.y > 0.7) this.aa = 'guard';   // 太近 / 越过头顶：改为格挡
            else { H.guard = false; H.x = 0; return; }
          }
          H.guard = true; H.x = 0; return;
        }
        if (foe.state === 'land') {      // 落地硬直：反击
          if (dist <= reach * 1.05) { this.press('light'); this.aa = 'done'; H.guard = false; H.x = 0; return; }
          if (dist <= reach + 1.2) { this.dashStrike(now); this.aa = 'done'; H.guard = false; return; }
        }
      }

      // 正在格挡而对手的连段还在继续（看到对手仍在出招）：不放下防御
      if ((me.state === 'guard' || me.state === 'guardstun') && seen && seen.atk && Math.abs(seen.x - me.x) <= foe.reach + BODY + 0.6 && rnd() < 0.3 + 0.7 * s)
        this.guardUntil = Math.max(this.guardUntil, now + 0.12);
      // 看见对手出招：按格挡率决定是否举防
      if (seen && seen.atk && seen.seq !== this.seenSeq) {
        this.seenSeq = seen.seq;
        const threat = Math.abs(seen.x - me.x) <= foe.reach + BODY + 0.5;
        // 第五版：看见来招起手 → 偶尔闪身（闪过即看穿，下一击加伤）
        const ev = this.skD('evade');
        if (threat && free && ev && seen.phase === 'startup' && foe.seq === seen.seq && foe.mv && foe.phase === 'startup' && foe.state !== 'special' && sim.skillReady(me, ev) && rnd() < 0.16 * this.gs * this.skK) {
          const T = now + (suOf(foe) - foe.t) / foe.spd;
          if (T - now > 0.04) { this.evAt = Math.max(now, T - 0.1 - rnd() * 0.06); this.evI = ev.i; H.guard = false; H.x = 0; return; }
        }
        if (threat && rnd() < this.guardP) this.guardUntil = now + 0.2 + rnd() * 0.25;
        // 举防高度（§14.4）：看见上段（跃劈 / 空中）→ 站挡；看见下段 → 蹲挡；其余按对手惯出下段的程度
        if (seen.line !== 'overhead' && seen.line !== 'low') this.gLow = this.habitLow();
        else if (this.gLowTo === null && this.gLow !== (seen.line === 'low')) { this.gLowTo = seen.line === 'low'; this.gLowAt = now + this.hand; this.gLowSrc = seen.clock; }
      }

      // 看见对手收招破绽（挥空 / 被挡）：抢攻，距离稍远则冲刺斩。识破连按时早有准备，反应更快
      const rd = this.read(foe);
      const seenR = rd > 0 ? sim.seen(foe.idx, this.react * (1 - 0.25 * rd)) : seen;
      if (seenR && seenR.phase === 'recovery' && seenR.state !== 'air' && seenR.seq !== this.punSeq && free && dist <= reach + 1.1) {
        const seen = seenR;
        this.punSeq = seen.seq;
        // 对手收招还剩多少时间（熟知招式节奏）：来不及冲过去就不冒险
        const fm = foe.mv;
        const left = fm && foe.seq === seen.seq ? (totalOf(foe) - foe.t) / (foe.state === 'special' ? 1 : foe.spd) : 0;
        const need = MOVES.L.startup / me.spd + (dist <= reach ? 0 : 0.07 + (dist - reach) / 7.4);
        // 对手武力高出越多（收招也快）越常错过
        if (left > need - 0.03 && rnd() < this.punishP * (0.5 + 0.5 * M.clamp(1 + (me.war - foe.war) / 45, 0.3, 1))) {
          this.guardUntil = 0; H.guard = false;
          if (dist <= reach) { this.press(this.pk(left)); H.x = 0; return; }
          this.dashStrike(now); return;
        }
      }
      // 识破连按：对手一进入其攻击距离就会乱挥 → 预判举防等他打完，或后撤（冲刺）让他挥空，再抓收招
      if (rd > 0 && seen && free && now >= this.mzAt) {
        const foeR = foe.reach * MOVES.L.reachK + BODY * 0.5;
        const busy = seen.phase === 'recovery' || seen.state === 'hitstun' || seen.state === 'guardstun' || seen.state === 'guardbreak' ||
          seen.state === 'knockdown' || seen.state === 'down' || seen.state === 'getup' || seen.state === 'land';
        if (!busy && dist < foeR + 0.5) {
          this.mzAt = now + 0.3 + rnd() * 0.2;
          const r = rnd(), room = Math.abs(me.x - me.face * 1.6) < ARENA - 0.3;
          if (r < rd * 0.6 && room && me.state !== 'guard') {     // 后撤半步：他够不着照样挥，挥空就抓
            this.guardUntil = 0; H.guard = false;
            this.backUntil = now + 0.14 + rnd() * 0.14; H.x = -me.face; return;
          }
          if (r < rd * 0.735) { this.guardUntil = Math.max(this.guardUntil, now + 0.3 + rnd() * 0.35); }
        }
      }
      // 迎击：按看到的对手位置与速度预判，对手将进入自己的攻击距离时抢先出手（兵器长者占便宜）
      if (seen && sim.actionable(me) && now >= this.pokeAt && (seen.state === 'walk' || seen.state === 'dash' || seen.state === 'idle')) {
        const prev = sim.seen(foe.idx, this.react + 0.05);
        const vx = prev && seen.clock > prev.clock ? (seen.x - prev.x) / (seen.clock - prev.clock) : 0;
        // 第四版：迎击以连段起手——够得着 J 就按 J（J 起手，最快；打中即可接整串，§14.1）
        const s1 = this.jKey(), mv1 = s1 === 'medium' ? MOVES.M : MOVES.L;
        const lead = mv1.startup / me.spd;
        const pd = Math.abs(seen.x + vx * (this.react + lead) - (me.x + me.vx * lead * 0.3));
        const reachM = me.reach * MOVES.M.reachK + BODY * 0.5 - 0.03, reach1 = s1 === 'medium' ? reachM : reach;
        if (pd <= reach1) {
          this.pokeAt = now + 0.3;
          if (rnd() < this.pokeP) { if (this.holdOff(sim, seen, rd) || this.wary(sim, seen)) return; this.press(s1); H.x = 0; this.planX = 0; return; }
        } else if (s1 === 'light' && pd <= reachM && rnd() < (this.me.seqStr[0] === 'M' ? 1 : 0.4 * this.gs) * this.pokeP) {
          // 第四版：L 够不着、M 够得着的距离——中击（刃尖会心）迎击（§14.1）；第 1 步是中击的武将以此起整串（按 pokeP，不再 × 0.4 gs）
          this.pokeAt = now + 0.3;
          if (this.holdOff(sim, seen, rd) || this.wary(sim, seen)) return;
          this.press('medium'); H.x = 0; this.planX = 0; return;
        }
      }
      // 看见对手蓄力：高武力抢攻（反击判定）或后撤，低武力傻站
      // 看见对手蓄力：高武力抢攻（打断蓄力）；蓄得浅就举防，蓄得深（将破防）就后撤；低武力傻站
      if (seen && seen.state === 'charge' && dist < foe.reach * 1.08 + BODY * 0.5 + 0.9 && now >= this.next) {
        this.next = now + this.period;
        const r = rnd();
        if (r < s * 0.6 && dist <= reach && sim.actionable(me)) { this.press(this.s1Key()); return; }   // 打断蓄力：他站着不动，以连段起手（破绽 ×1.2）
        if (r < s * 0.9) {
          if (seen.charge > 0.55) { this.backUntil = now + 0.4; this.guardUntil = 0; }
          else this.guardUntil = Math.max(this.guardUntil, now + 0.3);
        }
      }
      // 看见对手冲刺切入：兵器较长者迎头一击（抢先出手）
      if (seen && seen.state === 'dash' && seen.seq !== this.dashSeq && sim.actionable(me)) {
        this.dashSeq = seen.seq;
        if (dist <= reach + 0.5 && me.reach >= foe.reach && rnd() < 0.15 + 0.45 * s) { this.press('light'); return; }
      }
      // 第五版：武技（平时）
      if (free && this.skNeutral(sim, seen, dist, reach)) { this.guardUntil = 0; H.guard = false; return; }
      const canGuard = free || me.state === 'guardstun';
      // 举防高度的习惯（§14.4）：没有正在应对的来招时，隔一阵按对手惯出下段的程度重定一次
      if (this.gLowTo === null && now >= (this.gHabitAt || 0) && !(seen && (seen.atk || seen.state === 'jump'))) { this.gHabitAt = now + 0.35 + rnd() * 0.3; this.gLow = this.habitLow(); }
      if (now < this.guardUntil && canGuard) { H.guard = true; H.x = 0; return; }
      H.guard = false;
      if (now < this.backUntil && sim.actionable(me)) { H.x = -me.face; return; }
      // 空中：接近时出空中斩
      if (me.state === 'jump') {
        if (!me.airUsed && dist < reach * 0.95 + 0.3 && foe.y < 1.2 && me.vy < 2) this.press('light');
        H.x = dist > reach * 0.7 ? me.face : 0;
        return;
      }
      if (!sim.actionable(me) && me.state !== 'guard') { H.x = 0; return; }
      // 对手正在出招、自己在其攻击距离边缘：高武力不硬闯，停步等其收招再反击
      if (seen && ATTACKS.has(seen.state) && seen.phase !== 'recovery' && seen.state !== 'special' && dist < foe.reach + BODY * 0.5 + 0.7) {
        if (this.patSeq !== seen.seq) { this.patSeq = seen.seq; this.patient = rnd() < (0.15 + 0.8 * s) * (1 - 0.4 * this.urg(sim)); }
        if (this.patient) { this.planX = 0; H.x = 0; return; }
      }
      if (now < this.next) {
        // 走进攻击距离即停步，避免贴身
        // （停在蓄力站位上：松开方向后还会滑行一段，提前松开）
        if (this.planX === me.face && (dist <= reach * 0.92 || dist - (me.vx * me.face > 0 ? me.vx * me.vx / (2 * FRICTION) : 0) <= this.stopAt)) this.planX = 0;
        H.x = this.planX;
        return;
      }
      this.next = now + this.period * (0.7 + rnd() * 0.6);
      this.planX = 0; this.stopAt = 0;
      H.x = 0;

      // 对手倒地：退到他起身后轻击够不着、自己满蓄重击够得着处，算准他起身无敌结束的那一刻打到（起身就举防的会被破防，
      // 起身就往前走的正撞上去）；武力低的只会走近了等
      if (foe.state === 'knockdown' || foe.state === 'down' || foe.state === 'getup') {
        const sp = this.chargeSpot(foe);
        // 他起身就格开（惯于见刃光就按、格开届时已好）：少用
        const parryOk = this.foeCd(sim) < this.hittableIn(foe) + 0.1 ? this.hvPar : 0;
        // 每次击倒定一次（不在两个站位之间来回改主意）
        if (foe.state === 'knockdown' && this.kdSeq !== foe.seq) { this.kdSeq = foe.seq; this.okiPick = rnd(); }
        const oki = sp.hi >= sp.lo + 0.04 && this.okiPick < (0.2 + 0.6 * this.gs * (1 - 0.6 * this.hvBad)) * (1 - 0.8 * parryOk);
        if (dist > (oki ? sp.hi : reach * 1.1)) this.planX = me.face;
        else if (dist < (oki ? sp.lo : reach * 0.6)) this.planX = -me.face;
        else if (oki && foe.state !== 'knockdown' && sim.actionable(me) && this.hittableIn(foe) > CHARGE_MAX * 0.75 + 0.27) { this.chgFar = 'oki'; this.heavy(9); }
        else if (!oki && rnd() < 0.3 * s * (1 - 0.6 * parryOk)) this.heavy(0.3 + rnd() * 0.5);   // 走近了蓄一刀等他起身
        H.x = this.planX;
        return;
      }
      // 绝技
      if (me.rage >= 100 && (me.bow ? dist > reach * 0.6 : dist <= reach + 1.8) && rnd() < 0.3 + 0.55 * s) { this.press('special'); return; }
      if (dist > reach * 1.02) {
        if (this.farCharge(sim, seen, dist)) return;
        // 对手缩着举防：停在蓄力的站位上（他够不着、自己的满蓄重击够得着），等蓄力的时机
        // 他惯于见刃光就格开而格开已就绪：改站佯攻的位置（他够不着、自己满蓄也差一点够不着）；看见他的格开在冷却：赶紧上前真打
        const shell = this.shellK(), win = shell > 0 && this.cdWin(sim);
        const sp = shell > 0 && !win && this.wantFeint(sim) ? this.feintSpot(foe) : this.chargeSpot(foe);
        if (shell > 0 && rnd() < (win ? 0.5 + 0.5 * this.gs : Math.min(1, shell * (0.12 + this.gs)) * (1 - this.urg(sim)))) {
          if (dist >= sp.lo && dist <= sp.hi) { this.planX = 0; H.x = 0; return; }
          if (dist > sp.hi && sp.hi >= sp.lo + 0.04) this.stopAt = (sp.lo + sp.hi) / 2;   // 走过去，停在站位上
          else if (dist < sp.lo && Math.abs(me.x - me.face * 0.5) < ARENA - 0.3) { this.planX = -me.face; H.x = this.planX; this.next = now + 0.1 + rnd() * 0.1; return; }
        }
        // 高武力：对手兵器够得着时不贸然闯入，在其攻击距离外踱步，等对手先出手露出破绽
        const foeR = foe.reach + BODY * 0.5 + 0.15;
        const pushy = seen && (seen.state === 'walk' || seen.state === 'dash' || ATTACKS.has(seen.state));
        if (pushy && dist < foeR + 0.5 && rnd() < (0.1 + 0.65 * s) * (1 - 0.6 * this.urg(sim))) {
          this.planX = dist < foeR + 0.12 ? -me.face : 0; H.x = this.planX;
          return;
        }
        // 兵器较短：抓对手收招的破绽，或冲刺切入（冲刺中轻击 = 突进斩）
        const gap = foe.reach - me.reach;
        if (gap > 0.03 && dist < reach + 0.85) {
          const k = Math.min(1, 0.35 + gap / 0.3);
          // 破绽还剩多少（熟知招式节奏与硬直长短）：冲过去来不及就不算破绽
          const lft = foe.state === 'hitstun' || foe.state === 'guardstun' ? foe.stun - foe.t : foe.mv && foe.phase === 'recovery' ? (totalOf(foe) - foe.t) / foe.spd : 0;
          const opening = seen && (seen.phase === 'recovery' || seen.state === 'hitstun' || seen.state === 'guardstun') && lft > 0.07 + MOVES.L.startup / me.spd + Math.max(0, dist - reach) / 7.4;
          if ((opening && rnd() < (0.35 + 0.5 * s) * k) || (rnd() < (0.08 + 0.18 * s) * k && !this.wary(sim, seen, true))) { this.dashStrike(now); return; }
        }
        if (gap > -0.06 && dist < reach + 0.75 && rnd() < 0.05 + 0.1 * s && !this.wary(sim, seen, true)) { this.dashStrike(now); return; }   // 兵器相当：偶尔冲刺抢攻
        if (dist < reach * 1.45 && rnd() < this.whiffP) { this.press(this.s1Key()); return; }   // 冒失出手
        if (dist > 3.4 && rnd() < 0.22 + 0.2 * s) { H.dash = me.face; return; }
        if (dist > 1.9 && dist < 3.3 && rnd() < 0.05 + 0.05 * (1 - s)) { this.press('up'); H.x = me.face; this.planX = me.face; return; }
        this.planX = me.face; H.x = this.planX;
        return;
      }
      // 贴得太近：长兵器施展不开，拉开距离
      if (dist < reach * 0.55 && rnd() < 0.35 + 0.4 * s) { this.planX = -me.face; H.x = this.planX; this.next = now + 0.18 + rnd() * 0.15; return; }
      // 进入攻击距离：高武力会预判举防
      if (dist <= foe.reach + BODY && rnd() < this.guardP * 0.45 * (1 - 0.5 * this.urg(sim))) { this.guardUntil = now + 0.25 + rnd() * 0.3; H.guard = true; return; }
      // 对手一味举防不出手：退到他轻击够不着处，再蓄满重击破防
      const shell = this.shellK();
      if (shell > 0 && dist < this.chargeSpot(foe).lo && rnd() < shell * this.gs && Math.abs(me.x - me.face * 0.5) < ARENA - 0.3) {
        this.planX = -me.face; H.x = this.planX; this.next = now + 0.12 + rnd() * 0.12; return;
      }
      const st = me.stats;
      const foeTurtles = (st.hits >= 4 && st.guarded / st.hits > 0.45) || (seen && seen.state === 'guard' && foe.state === 'guard');
      // 近身蓄满破防：对手爱试探（蓄力会被打断）、惯于格开（格开已就绪）就少用——临场判断差的弱将想不到
      const jk = Math.min(1, this.gs / 0.6);
      // 他举着防不动（看得见，有反应延迟）：除了蓄满破防，也敲他的防——站着挡就出下段（↓J，够得着的最远处一半用 ↓K 扫腿），蹲着挡就出跃劈（§14.4；§20 D14）
      if (MIXUPS && foeTurtles && seen && seen.state === 'guard' && rnd() < this.gs * AI_MIX_K) {
        if (this.holdOff(sim, seen, rd) || this.wary(sim, seen)) return;
        if (seen.low) this.press('ovh');
        else { H.down = true; this.press(dist > reach * 0.85 && dist <= me.reach * MOVES.cM.reachK + BODY * 0.5 - 0.03 && rnd() < 0.5 ? 'medium' : 'light'); }
        return;
      }
      if (foeTurtles && rnd() < (0.25 + 0.4 * s) * (1 - 0.8 * this.hvBad * jk) * (1 - shell * jk) * (this.pokeRate() < 0.5 ? 1 : 1 - this.gs) * (this.cdWin(sim) ? 1 : 1 - 0.9 * this.hvPar * jk)) { this.heavy(CHARGE_MAX + 0.05); return; }
      const r = rnd();
      if (r < this.aggr) {
        if (this.holdOff(sim, seen, rd) || this.wary(sim, seen)) return;
        if (rnd() < 1 - 0.26 * Math.max(0, 1 - 3 * this.gs * this.pokeRisk())) {   // 对手爱试探：近身少用重击（蓄力会被打断）
          // 第四版的二择（§14.4）：对手站着挡得多 → ↓J 蹲轻 / 最远处 ↓K 扫腿；蹲着挡得多 → K+L 跃劈；否则以本人连段起手
          const standT = this.turtle * (1 - this.crouchT), reachM = me.reach * MOVES.cM.reachK + BODY * 0.5;
          if (MIXUPS && rnd() < this.gs * standT * 0.4) { H.down = true; this.press(dist > reach * 0.85 && dist <= reachM - 0.03 && rnd() < 0.5 ? 'medium' : 'light'); }
          else if (MIXUPS && rnd() < this.gs * this.crouchT * 0.3) this.press('ovh');
          else this.press(this.jKey());
        }
        else this.heavy(0.12 + rnd() * (0.25 + 0.45 * s));
      } else if (r < this.aggr + 0.3) {
        // 进退试探
        this.planX = dist < reach * 0.75 || rnd() < 0.6 ? -me.face : me.face;
        this.next = now + 0.15 + rnd() * 0.25;
      } else if (r < this.aggr + 0.42) {
        this.guardUntil = now + 0.2 + rnd() * 0.3;
      }
      H.x = this.planX;
    }
  }

  // ============================================================ 测试用脚本玩家 --
  // tests/duel-bots.js（Node）与 tests/duel.html 共用的「模拟玩家」（固定套路，规则随机数走 SG.Random，可复现）。
  // 第三版的几种（保留作回归，「精神不变」）：
  //   jumper 反复跳入空中斩 · masher 走近只连按 J（怒气满放绝技）· spam 冷却一好、对手在兵器距离内就按格开，其余时间连按 ·
  //   guard 谨慎的防守反击（反应 0.2 秒：看见来招就按防键挡，抓收招与落空破绽，平时隔一阵试探一下，命中才接——接满本人的整串）· parry 同 guard，另按人的节奏与反应格开：挨了连段第 2 步就看破第 3 步（瞄准有效区间正中，按键误差
  //   正态 σ 0.045 秒）、挡下一步后格开下一步、看见重击松手（反应 0.22 ± 0.04 秒）就按 · heavy 同 parry，试探时六成改用重击
  // 第四版（COMBAT-V4 §15.1）：
  //   hbguard 同 guard，但按住「背向对手」格挡（不用防键）；3 秒内见过下段就蹲挡 · combo hbguard + 自己的整串招式谱（踩节拍 σ 0.03 秒，
  //   命中才接；被挡时停在最后一个轻步）· breaker combo + 看破见过的连段（第 3 步起、人的节奏误差、瞄准节拍）与挡下后格开已知的下一步 ·
  //   delay combo + 10 秒内被看破过就把重步迟滞 U(0.06, 0.14) 秒 · randmash 走近以 8–12 Hz 乱按 J / K / L · mixup hbguard，对方举防时
  //   在 ↓K 扫腿、K+L 跃劈与站立连段之间随机二择
  //   演武木人（§12.4）：dummy 站立不动 · dummyBlock 站着挡一切 · dummyCrouch 蹲挡 · dummyKanpa 在对方连段第 4 步按节拍看破 ·
  //   dummyBackJ（测试）按住后退且狂按 J
  function scriptBot(kind, idx, opts) {
    idx = idx || 0;
    opts = opts || {};
    const c = { held: { x: 0, up: false, down: false, light: false, medium: false, heavy: false, guard: false, special: false, parry: false, dash: 0, skill1: false, skill2: false },
      taps: { light: 0, medium: 0, up: 0, special: 0, heavy: 0, dir: 0, parry: 0, ovh: 0, skill1: 0, skill2: 0 } };
    let nt = 0, pAt = -1, gsSeq = -1, hvSeq = -1, relAt = 0;
    let sSeq = -1, sAt = -1, sKey = '', sDelay = 0, lowAt = -9, brokeAt = -9, lastBroken = 0, mixPick = 0, mixAt = 0, mashAt = 0, kanSeq = -1;
    let known = 0;                                // 见过的对手招式谱步（按位；人的反应延迟后才记下，§12.2）
    const gz = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.732;   // 近似标准正态
    const HRT = 0.22, SD = 0.045;
    const v4 = { hbguard: 1, combo: 1, breaker: 1, delay: 1, mixup: 1 }[kind] === 1;
    const strings = kind === 'combo' || kind === 'breaker' || kind === 'delay' || kind === 'mixup';
    // 起手键：第三版的几种（含 hbguard）同第三版按 J（J 起手：J 能起每个人的招式谱，jEntry）；第四版的连段机器人
    // （combo / breaker / delay / mixup：§15.1「以本人的招式谱起手」）按招式谱第 1 步那一键。opts.open = 's1' / 'J' 可强制
    const s1Open = opts.open === 's1' || (opts.open !== 'J' && strings);
    const openKey = me => (!s1Open && jEntry(me.seqStr) >= 0 ? 'light' : TYPE_KEY[me.seqStr[0]]);
    const maxStep = FIN_I;                        // 命中确认后打满整串（第三版的「命中才接连段」，第四版的连段即整串）
    // 第五版：会用武技的几种（第四版连段机器人与 parry / heavy；opts.skills === false 关掉）——按人的反应时间、照着每式的用法出：
    // 对手举防就擒拿 / 崩山，拉开距离就突刺 / 放箭，看见来招起手就闪身
    const useSk = opts.skills !== false && (strings || kind === 'parry' || kind === 'heavy');
    let skAt = 0;
    const skTry = (sim, me, o, d, seen, react) => {
      if (!useSk || !me.skills.length || sim.clock < skAt || !sim.actionable(me)) return false;
      const guarding = seen && (seen.state === 'guard' || seen.state === 'crouch' || seen.state === 'charge');
      for (let j = 0; j < me.skills.length; j++) {
        const x = me.skills[j], q = x.def;
        if (!sim.skillReady(me, x)) continue;
        const r = me.reach * (q.reachK || 1) + BODY * 0.5;
        let go = false;
        // 闪身只闪单招：绝技（定格后突进、几段连斩）闪不过，举防硬吃（同电脑）
        if (react) go = q.kind === 'evade' && seen && seen.atk && seen.phase === 'startup' && seen.state !== 'special' && d < o.reach + 1;
        else switch (q.kind) {
          // 突刺被挡不利（adv −0.14）：小心的人只拿它追后撤 / 走开的对手、或捡他收招的空当，不往举着防的人身上送
          case 'thrust': go = d > r * 0.9 && d < r + (q.lunge || 0) * 0.9 && !!seen && !guarding &&
            (seen.state === 'backstep' || (seen.state === 'walk' && (seen.vx || 0) * me.face > 0.3) || seen.phase === 'recovery'); break;
          case 'slam': case 'sweep': go = d < r + (q.lunge || 0) * 0.5 && (guarding || rnd() < 0.25); break;
          // 擒拿只抓一直缩着的人（0.2 秒前与 0.6 秒前看见的都在举防 / 蹲防）：刚举起防的人下一瞬多半出手，出手打断擒拿；
          // 蓄力中的重击一放也打断擒拿（复核：见防就抓，成对种子对比 −8 个百分点；只抓缩着的人、且在下面的距离内 −3）；
          // 只在跨步一半的距离内出手：贴着最远距离抓，对手稍一挪步就抓空（实测最远一档只抓中 52%，近身 75%）
          case 'grab': { const s6 = sim.seen(o.idx, 0.6); go = d < BODY * 2 + q.range + (q.stepIn || 0) * 0.5 && guarding && seen.state !== 'charge' && !!s6 && (s6.state === 'guard' || s6.state === 'crouch'); break; }
          case 'roar': go = d < q.radius * 0.85 && (o.rage >= 40 || rnd() < 0.3); break;
          case 'buff': go = d < 4; break;
          case 'flurry': go = d < r && !guarding; break;
          case 'shot': go = d > 3.2; break;
        }
        if (go) { c.taps['skill' + (j + 1)]++; skAt = sim.clock + 0.5; return true; }
      }
      return false;
    };
    // 对手连段的下一步按节拍打到的时刻：见过那一步就知道类型，没见过按中击的节奏估（同电脑，§14.3）
    const nextHitOf = (sim, o) => {
      if (o.state !== 'str' || !o.strOn || o.strIdx >= FIN_I) return sim.clock + 0.2;
      const ni = o.strIdx + 1, t = known & (1 << ni) ? o.seqStr[ni] : 'M';
      return sim.clock + (Math.max(0, o.cp - o.t) + (ni === FIN_I ? STEP['F' + t] : STEP[t]).startup) / o.spd;
    };
    // 自己的连段：打中（或被挡 / 挥空）时决定一次，在接续点之后按节拍（σ）按下一步
    const strDecide = (sim, me, o) => {
      if (me.state !== 'str' || !me.strOn || me.strIdx >= FIN_I || sSeq === me.seq) return;
      const mv = me.mv, connected = me.hitIdx > 0, whiffed = !connected && me.t >= mv.startup + mv.active;
      if (!connected && !whiffed) return;
      sSeq = me.seq;
      if (me.strIdx >= maxStep) return;
      const i = me.strIdx, nxt = me.seqStr[i + 1], landed = connected && o.state === 'hitstun';
      let go = landed;
      if (strings && connected && !landed && (o.state === 'guardstun')) {
        // 被挡：只接轻 / 中步；停在最后一个轻步上
        const nn = me.seqStr[i + 2];
        go = nxt !== 'H' && !(me.atype === 'L' && nxt === 'M' && (nn === 'H' || i + 1 === FIN_I));
      }
      if (!go) return;
      const sd = strings ? 0.03 : SD;
      sAt = sim.clock + Math.max(0, (me.cp - me.t) / me.spd - DT) + Math.max(-0.035, Math.min(0.06, gz() * sd)) + (strings ? 0.012 : 0.02);
      sKey = TYPE_KEY[nxt];
      sDelay = 0;
      if (kind === 'delay' && nxt === 'H' && sim.clock - brokeAt < 10) sDelay = 0.06 + rnd() * 0.08;
    };
    c.update = (dt, sim) => {
      const me = sim.f[idx], o = sim.f[1 - idx], d = Math.abs(o.x - me.x), now = sim.clock, H = c.held, T = c.taps;
      H.down = false;
      if (kind === 'dummy') { H.x = 0; H.guard = false; return; }
      if (kind === 'dummyBlock' || kind === 'dummyCrouch') { H.x = 0; H.guard = true; H.down = kind === 'dummyCrouch'; return; }
      if (kind === 'dummyBackJ') { H.x = -me.face; H.guard = false; if (now > nt) { T.light++; nt = now + 0.05; } return; }
      if (kind === 'dummyKanpa') {
        // 站着挡；对方连段第 3 步打中（受击硬直）时，按节拍格开第 4 步
        H.x = 0; H.guard = me.state !== 'hitstun';
        if (me.state === 'hitstun' && o.state === 'str' && o.strOn && o.strIdx === 2 && kanSeq !== me.seq && sim.parryReady(me)) {
          kanSeq = me.seq;
          const w = me.parryW * COMBO.HS_K_TYPE[o.seqStr[3]];
          pAt = nextHitOf(sim, o) - Math.min(w, stepGap(o.seqStr, 2) / o.spd - COMBO.HS_CAP_PAD) * 0.5;
        }
        if (pAt >= 0 && now >= pAt) { T.parry++; pAt = -1; }
        return;
      }
      // 拼刀：照人的连按速度（约每秒 7 下）按轻击
      if (me.state === 'lock') { H.x = 0; H.guard = false; if (now >= mashAt) { T.light++; mashAt = now + 1 / 7; } return; }
      if (kind === 'jumper') {
        H.x = me.face;
        if (now < nt) return;
        if (sim.actionable(me) && d < 3.2 && d > 1.2) { T.up++; nt = now + 0.1; }
        else if (me.state === 'jump' && d < me.reach + 0.3) { T.light++; nt = now + 0.1; }
        else if (me.state !== 'jump' && d < me.reach) { T.light++; nt = now + 0.1; }
        return;
      }
      if (kind === 'masher' || kind === 'spam') {
        H.x = d > me.reach * 0.9 ? me.face : 0;
        if (kind === 'spam' && sim.parryReady(me) && d < o.reach + 0.5 && (sim.actionable(me) || me.state === 'guardstun' || me.state === 'hitstun')) T.parry++;
        else if (now > nt && d < me.reach * 1.1) { T.light++; nt = now + 0.12; }
        if (me.rage >= 100) T.special++;
        return;
      }
      if (kind === 'randmash') {
        H.x = d > me.reach * 0.9 ? me.face : 0;
        if (now >= mashAt && d < me.reach * 1.15) { T[PRESS_KEYS[(rnd() * 3) | 0]]++; mashAt = now + 1 / (8 + rnd() * 4); }
        return;
      }
      const useParry = kind === 'parry' || kind === 'heavy' || kind === 'breaker';
      { const sk = sim.seen(o.idx, HRT); if (sk && sk.step >= 0 && sk.state === 'str') known |= 1 << sk.step; }
      const reach = me.reach * MOVES.L.reachK + BODY * 0.5 - 0.03;
      if (me.state === 'charge') { H.heavy = now < relAt; H.x = 0; H.guard = false; return; }
      H.heavy = false;
      if (pAt >= 0 && now >= pAt) { T.parry++; pAt = -1; }
      // 自己的连段
      if (me.state === 'str') {
        strDecide(sim, me, o);
        if (sAt >= 0 && now >= sAt && me.seq === sSeq) { T[sKey]++; sAt = -1; if (sDelay > 0) relAt = now + Math.max(0, (me.cp - me.t) / me.spd) + (STEP.H.startup - COMBO.WIN_EARLY) / me.spd + sDelay; }
        H.heavy = sDelay > 0 && now < relAt;
        H.x = 0; H.guard = false;
        return;
      }
      sAt = -1; sDelay = 0;
      // 被看破过（delay 用）
      if (me.stats.broken > lastBroken) { lastBroken = me.stats.broken; brokeAt = now; }
      H.x = 0;
      if (me.state === 'parryok' || sim.countering(me)) { H.guard = false; if (d <= reach + 0.05) { if (now > nt) { T[openKey(me)]++; nt = now + 0.08; } } else H.x = me.face; return; }
      // 看破对手的连段：挨了第 k ≥ 2 步，瞄准第 k + 1 步的节拍（parry 机器人：只看破第 3 步，同第三版）
      // 只看破见过的那一步（第三版的通用三连人人皆知；第四版的招式谱要先见识过）
      if (useParry && me.state === 'hitstun' && me.seq !== gsSeq && o.state === 'str' && o.strOn && sim.parryReady(me) &&
        (kind === 'breaker' ? o.strIdx >= 1 && o.strIdx < FIN_I : o.strIdx === 1) && (known & (1 << (o.strIdx + 1)))) {
        gsSeq = me.seq;
        const ni = o.strIdx + 1, typ = ni === FIN_I ? 'F' : o.seqStr[ni];
        const w = Math.min(me.parryW * COMBO.HS_K_TYPE[typ], stepGap(o.seqStr, o.strIdx) / o.spd - COMBO.HS_CAP_PAD);
        pAt = Math.max(now, nextHitOf(sim, o) - w * 0.5 + gz() * SD);
      }
      if (useParry && me.state === 'guardstun' && me.seq !== gsSeq) {
        gsSeq = me.seq;
        if (o.state === 'str' && o.strIdx < FIN_I && sim.parryReady(me) && (kind !== 'breaker' || o.strOn)) pAt = Math.max(now, (o.strOn ? nextHitOf(sim, o) : now + Math.max(0, me.stun - me.t) + MOVES.L.startup / o.spd) - me.parryW * 0.5 + gz() * SD);
      }
      // 重击：对手蓄力蓄得久（看得见）才打算格开；松手（刃口闪光）后过了反应时间 HRT ± 0.04 秒才按得下去
      if (useParry && o.state === 'heavy' && o.seq !== hvSeq) {
        hvSeq = o.seq;
        if (o.charge >= 0.6 && sim.parryReady(me) && d < o.reach * MOVES.heavy.reachK + 1.2) {
          const at = now - o.t / o.spd + Math.max(0.12, HRT + 0.04 * gz());
          pAt = pAt >= 0 ? Math.min(pAt, at) : at;
        }
      }
      const seen = sim.seen(o.idx, 0.2);
      if (seen && (seen.line === 'low') && seen.atk) lowAt = now;
      // 举防：v3 的几种按防键；第四版的几种按住背向对手（近身判定 + 命中时判定），3 秒内见过下段就蹲挡
      const guardNow = () => { if (v4) { H.x = -me.face; H.guard = false; H.down = now - lowAt < 3 && !(seen && seen.line === 'overhead'); } else H.guard = true; };
      if (pAt >= 0) { if (me.state !== 'hitstun') guardNow(); return; }
      if (seen && seen.atk && d < o.reach + 0.8) { if (!skTry(sim, me, o, d, seen, true)) guardNow(); return; }
      if (seen && o.seq === seen.seq && (seen.phase === 'recovery' || seen.state === 'parrywhiff' || seen.state === 'parried') && d <= reach + 0.1 && sim.actionable(me)) { H.guard = false; T[openKey(me)]++; return; }
      H.guard = false;
      if (me.rage >= 100 && d < reach + 1) { T.special++; return; }
      if (skTry(sim, me, o, d, seen, false)) return;
      if (d > reach * 0.95) H.x = me.face;
      else if (now > nt && sim.actionable(me)) {
        if (kind === 'heavy' && rnd() < 0.6) { T.heavy++; H.heavy = true; relAt = now + (rnd() < 0.5 ? 0.13 : 0.78 + rnd() * 0.12); }
        else if (kind === 'mixup' && (o.state === 'guard' || o.state === 'crouch' || (seen && seen.state === 'guard'))) {
          // 对方举防：在扫腿（下段）、跃劈（上段）与站立连段之间随机二择
          mixPick = (rnd() * 3) | 0;
          if (mixPick === 0) { H.down = true; T.medium++; } else if (mixPick === 1) T.ovh++; else T[openKey(me)]++;
        }
        else T[openKey(me)]++;
        nt = now + 0.45 + rnd() * 0.3;
      }
    };
    return c;
  }

  // 无画面快速模拟（平衡测试 / 跳过 / 武林大会的电脑对电脑）：opts 同 Sim（aiKnow、crit、modsA / modsB），另有 cultureA / cultureB
  function simulate(genA, genB, opts) {
    opts = opts || {};
    const sim = new Sim(genA, genB, lookOf(genA, opts.cultureA), lookOf(genB, opts.cultureB), opts);
    sim.f[0].ctrl = new AI(sim.f[0]);
    sim.f[1].ctrl = new AI(sim.f[1]);
    sim.runToEnd();
    const r = sim.outcome();
    r.time = Math.round(sim.time * 10) / 10;
    return r;
  }

  // ============================================================ 视图：网格构建 --
  // 平面着色、顶点色的小型网格构建器。直接使用 three 坐标（不做 Unity 的 z 翻转），逆时针为正面。
  let T_ = null;
  function tmp() {
    if (!T_) T_ = { v: new THREE.Vector3(), m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), s: new THREE.Vector3(1, 1, 1) };
    return T_;
  }
  const colCache = new Map();
  function C(hex) {
    if (hex && hex.isColor) return hex;
    let c = colCache.get(hex);
    if (!c) { c = SG.Gfx.color(hex); colCache.set(hex, c); }
    return c;
  }
  function sh(c, k) { return SG.Gfx.shade(C(c), k); }
  function mixC(a, b, t) { return SG.Gfx.lerpColor(C(a), C(b), t); }

  class PB {
    constructor() { this.p = []; this.c = []; this.M = null; }
    // 局部变换：位置 + 欧拉角（XYZ）+ 缩放
    at(x, y, z, rx, ry, rz, s) {
      if (x === undefined) { this.M = null; return this; }
      const t = tmp();
      t.e.set(rx || 0, ry || 0, rz || 0);
      t.q.setFromEuler(t.e);
      t.s.set(s || 1, s || 1, s || 1);
      this.M = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), t.q.clone(), t.s.clone());
      return this;
    }
    _v(x, y, z) {
      if (this.M) { const v = tmp().v.set(x, y, z).applyMatrix4(this.M); this.p.push(v.x, v.y, v.z); }
      else this.p.push(x, y, z);
    }
    tri(a, b, c, col) {
      this._v(a[0], a[1], a[2]); this._v(b[0], b[1], b[2]); this._v(c[0], c[1], c[2]);
      col = C(col);
      this.c.push(col.r, col.g, col.b, col.r, col.g, col.b, col.r, col.g, col.b);
    }
    quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col); }
    // 逐顶点着色的三角形（颜色在面内平滑过渡）
    triV(a, b, c, ca, cb, cc) {
      this._v(a[0], a[1], a[2]); this._v(b[0], b[1], b[2]); this._v(c[0], c[1], c[2]);
      for (const k of [ca, cb, cc]) { const q = C(k); this.c.push(q.r, q.g, q.b); }
    }
    // 任意凸六面体：P[i]，i = x位 + 2·y位 + 4·z位
    hex(P, col, top, bot) {
      const q = (i, j, k, l, c) => this.quad(P[i], P[j], P[k], P[l], c);
      q(0, 4, 6, 2, col); q(1, 3, 7, 5, col); q(4, 5, 7, 6, sh(col, 0.04)); q(0, 2, 3, 1, sh(col, -0.06));
      q(2, 6, 7, 3, top || sh(col, 0.1)); q(0, 1, 5, 4, bot || sh(col, -0.3));
    }
    box(cx, cy, cz, sx, sy, sz, col, top) {
      const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
      this.hex([[x0, y0, z0], [x1, y0, z0], [x0, y1, z0], [x1, y1, z0], [x0, y0, z1], [x1, y0, z1], [x0, y1, z1], [x1, y1, z1]], col, top);
    }
    // 竖直棱台：底面 (sx0 × sz0) 在 y0，顶面 (sx1 × sz1) 在 y1（y0 < y1），顶面可偏移 (ox, oz)
    taper(cx, cz, y0, y1, sx0, sz0, sx1, sz1, col, ox, oz, top) {
      ox = ox || 0; oz = oz || 0;
      const a = sx0 / 2, b = sz0 / 2, c = sx1 / 2, d = sz1 / 2, tx = cx + ox, tz = cz + oz;
      this.hex([[cx - a, y0, cz - b], [cx + a, y0, cz - b], [tx - c, y1, tz - d], [tx + c, y1, tz - d],
        [cx - a, y0, cz + b], [cx + a, y0, cz + b], [tx - c, y1, tz + d], [tx + c, y1, tz + d]], col, top);
    }
    // 竖直棱柱 / 圆台
    prism(cx, cz, y0, y1, r0, r1, seg, col) {
      col = C(col);
      const top = sh(col, 0.1), bot = sh(col, -0.3);
      for (let i = 0; i < seg; i++) {
        const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        const b0 = [cx + c0 * r0, y0, cz - s0 * r0], b1 = [cx + c1 * r0, y0, cz - s1 * r0];
        const t0 = [cx + c0 * r1, y1, cz - s0 * r1], t1 = [cx + c1 * r1, y1, cz - s1 * r1];
        if (r1 > 1e-4) this.quad(b0, b1, t1, t0, i % 2 ? col : sh(col, -0.05)); else this.tri(b0, b1, t0, i % 2 ? col : sh(col, -0.05));
        if (r1 > 1e-4) this.tri([cx, y1, cz], t0, t1, top);
        if (r0 > 1e-4) this.tri([cx, y0, cz], b1, b0, bot);
      }
    }
    // 任意方向的棱柱：a → b
    rod(a, b, r0, r1, seg, col) {
      const A = new THREE.Vector3(a[0], a[1], a[2]), B = new THREE.Vector3(b[0], b[1], b[2]);
      const len = A.distanceTo(B);
      if (len < 1e-5) return;
      const dir = B.clone().sub(A).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      const local = new THREE.Matrix4().compose(A, q, new THREE.Vector3(1, 1, 1));
      const save = this.M;
      this.M = save ? save.clone().multiply(local) : local;
      this.prism(0, 0, 0, len, r0, r1, seg, col);
      this.M = save;
    }
    // x-y 平面上的多边形沿 z 拉伸（刀刃、旗面、披风）；以重心扇形三角化（适用于星形多边形）
    slab(pts, z0, z1, col, edge) {
      if (z0 > z1) { const t = z0; z0 = z1; z1 = t; }
      col = C(col); edge = edge ? C(edge) : sh(col, -0.15);
      let cx = 0, cy = 0;
      for (const p of pts) { cx += p[0]; cy += p[1]; }
      cx /= pts.length; cy /= pts.length;
      const n = pts.length;
      for (let i = 0; i < n; i++) {
        const p = pts[i], q = pts[(i + 1) % n];
        this.tri([cx, cy, z1], [p[0], p[1], z1], [q[0], q[1], z1], col);
        this.tri([cx, cy, z0], [q[0], q[1], z0], [p[0], p[1], z0], sh(col, -0.08));
        this.quad([p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1], [p[0], p[1], z1], edge);
      }
    }
    // 低多边形椭球（八面体细分一次）
    blob(cx, cy, cz, rx, ry, rz, col, seed) {
      col = C(col);
      const r = SG.SeededRandom(seed || 1);
      const P = [[0, 1, 0], [0, -1, 0], [-1, 0, 0], [1, 0, 0], [0, 0, 1], [0, 0, -1]];
      const F = [[0, 4, 3], [0, 3, 5], [0, 5, 2], [0, 2, 4], [1, 3, 4], [1, 5, 3], [1, 2, 5], [1, 4, 2]];
      const nrm = (a, b) => { const x = a[0] + b[0], y = a[1] + b[1], z = a[2] + b[2], l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
      for (const f of F) {
        const a = P[f[0]], b = P[f[1]], c = P[f[2]];
        const ab = nrm(a, b), bc = nrm(b, c), ca = nrm(c, a);
        for (const tr of [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]) {
          const k = 0.94 + r.nextDouble() * 0.12;
          const Q = tr.map(p => [cx + p[0] * rx * k, cy + p[1] * ry * k, cz + p[2] * rz * k]);
          this.tri(Q[0], Q[1], Q[2], sh(col, (tr[0][1] + tr[1][1] + tr[2][1]) * 0.05));
        }
      }
    }
    get empty() { return this.p.length === 0; }
    geo() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      return g;
    }
  }

  // ============================================================ 视图：兵器 --
  // 兵器在局部坐标中沿 +y 伸出，握点（右手）在原点；+x 一侧为刃口。返回 { pb, tip, blade }
  const STEEL = '#cdd3da', EDGE = '#eef2f6', GOLD = '#c9a24e', RED = '#c8382c';
  function tassel(pb, y, col) {
    pb.blob(0, y, 0, 0.05, 0.035, 0.05, col, 3);
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2;
      pb.rod([Math.cos(a) * 0.03, y - 0.01, Math.sin(a) * 0.03], [Math.cos(a) * 0.06, y - 0.14 - (i % 2) * 0.03, Math.sin(a) * 0.05], 0.014, 0.004, 3, col);
    }
  }
  function leaf(pb, y0, len, w, col) {
    pb.slab([[0, y0], [w, y0 + len * 0.22], [w * 0.7, y0 + len * 0.6], [0, y0 + len], [-w * 0.7, y0 + len * 0.6], [-w, y0 + len * 0.22]], -0.009, 0.009, col, EDGE);
    pb.box(0, y0 + len * 0.42, 0, 0.012, len * 0.7, 0.022, sh(col, -0.2));
  }
  function shaft(pb, y0, y1, col, r) {
    r = r || 0.022;
    pb.prism(0, 0, y0, y1, r, r * 0.92, 6, col);
    pb.prism(0, 0, y0 - 0.06, y0, r * 0.5, r * 1.1, 6, GOLD);   // 鐏
  }
  function jiHead(pb, y, k, col) {
    leaf(pb, y, 0.34 * k, 0.04 * k, col);
    pb.prism(0, 0, y - 0.05 * k, y + 0.02, 0.03 * k, 0.03 * k, 6, GOLD);
    const cres = s => [[0.02 * s, y - 0.06 * k], [0.11 * s * k, y - 0.1 * k], [0.21 * s * k, y - 0.04 * k], [0.25 * s * k, y + 0.05 * k], [0.19 * s * k, y + 0.12 * k], [0.12 * s * k, y + 0.06 * k], [0.03 * s, y + 0.03 * k]];
    pb.slab(cres(1), -0.008, 0.008, col, EDGE);
    pb.slab(cres(-1).reverse(), -0.008, 0.008, col, EDGE);
  }
  function buildWeapon(type, look) {
    const pb = new PB();
    const blade = look.goldTip ? '#e0b64a' : STEEL;
    let tip = 1.8, len = 0.45;
    switch (type) {
      case 'spear':
        shaft(pb, -0.6, 1.45, look.goldTip ? '#7a2a1c' : '#5a1e18');
        pb.prism(0, 0, 1.4, 1.48, 0.03, 0.026, 6, GOLD);
        tassel(pb, 1.42, look.weaponName === '涯角枪' ? '#e8e8ee' : RED);
        leaf(pb, 1.48, 0.42, 0.05, blade);
        tip = 1.9; len = 0.42;
        break;
      case 'snake': {
        shaft(pb, -0.6, 1.5, '#1e1a1a', 0.024);
        pb.prism(0, 0, 1.45, 1.53, 0.032, 0.028, 6, '#6a6a72');
        tassel(pb, 1.46, '#2a2a2a');
        // 蜿蜒的蛇形矛刃
        const N = 9, y0 = 1.52, L = 0.55;
        for (let i = 0; i < N; i++) {
          const t0 = i / N, t1 = (i + 1) / N;
          const xc = t => Math.sin(t * Math.PI * 3) * 0.045 * (1 - t * 0.6);
          const w = t => 0.04 * (1 - t) + 0.004;
          pb.slab([[xc(t0) - w(t0), y0 + t0 * L], [xc(t0) + w(t0), y0 + t0 * L], [xc(t1) + w(t1), y0 + t1 * L], [xc(t1) - w(t1), y0 + t1 * L]], -0.009, 0.009, STEEL, EDGE);
        }
        tip = y0 + L; len = L;
        break;
      }
      case 'ji':
        shaft(pb, -0.6, 1.42, '#7a2a1c');
        jiHead(pb, 1.46, 1, blade);
        tassel(pb, 1.32, RED);
        tip = 1.8; len = 0.45;
        break;
      case 'guandao':
        shaft(pb, -0.65, 1.22, '#3b2a1c', 0.024);
        pb.prism(0, 0, -0.66, -0.56, 0.0, 0.03, 6, GOLD);
        pb.blob(0, 1.24, 0, 0.055, 0.06, 0.05, '#2f7d4a', 5);          // 龙吞口
        pb.box(0.04, 1.27, 0, 0.05, 0.04, 0.03, GOLD);
        tassel(pb, 1.17, RED);
        pb.slab([[-0.03, 1.24], [0.07, 1.22], [0.17, 1.36], [0.21, 1.56], [0.18, 1.76], [0.06, 1.92], [0.02, 1.82], [-0.015, 1.62], [-0.04, 1.5], [-0.1, 1.46], [-0.05, 1.36]], -0.01, 0.01, STEEL, EDGE);
        pb.slab([[0.0, 1.32], [0.08, 1.33], [0.1, 1.42], [0.03, 1.44]], 0.01, 0.014, '#2f7d4a');
        tip = 1.9; len = 0.68;
        break;
      case 'poleblade':
        shaft(pb, -0.62, 1.2, '#4a2a1a');
        pb.prism(0, 0, 1.16, 1.24, 0.032, 0.03, 6, GOLD);
        tassel(pb, 1.14, RED);
        pb.slab([[-0.03, 1.22], [0.06, 1.22], [0.14, 1.4], [0.16, 1.62], [0.08, 1.82], [0.0, 1.72], [-0.03, 1.46]], -0.01, 0.01, STEEL, EDGE);
        tip = 1.8; len = 0.6;
        break;
      case 'axe':
        shaft(pb, -0.6, 1.48, '#4a2a1a', 0.025);
        leaf(pb, 1.48, 0.2, 0.03, STEEL);
        pb.slab([[0.02, 1.16], [0.1, 1.1], [0.24, 1.06], [0.3, 1.26], [0.25, 1.48], [0.11, 1.44], [0.02, 1.38]], -0.012, 0.012, STEEL, EDGE);
        pb.slab([[-0.02, 1.38], [-0.1, 1.33], [-0.02, 1.22]], -0.01, 0.01, '#8e939c');
        pb.prism(0, 0, 1.12, 1.44, 0.034, 0.034, 6, '#5c5c64');
        tip = 1.68; len = 0.4;
        break;
      case 'bigblade':
        pb.prism(0, 0, -0.5, 0.32, 0.026, 0.026, 6, '#3a2418');
        for (let y = -0.4; y < 0.3; y += 0.12) pb.prism(0, 0, y, y + 0.04, 0.03, 0.03, 6, '#7a2a1c');
        pb.box(0, 0.33, 0, 0.16, 0.035, 0.06, GOLD);
        pb.slab([[-0.025, 0.35], [0.075, 0.35], [0.1, 0.62], [0.115, 1.2], [0.09, 1.45], [0.0, 1.52], [-0.03, 1.32], [-0.035, 0.62]], -0.012, 0.012, STEEL, EDGE);
        tip = 1.5; len = 1.1;
        break;
      case 'sword':
      case 'twinsword':
        pb.prism(0, 0, -0.12, 0.06, 0.02, 0.02, 6, '#2a1c14');
        pb.blob(0, -0.14, 0, 0.03, 0.03, 0.03, GOLD, 2);
        pb.box(0, 0.075, 0, 0.13, 0.03, 0.045, GOLD);
        pb.slab([[-0.022, 0.09], [0.022, 0.09], [0.02, 0.84], [0, 0.93], [-0.02, 0.84]], -0.007, 0.007, STEEL, EDGE);
        pb.box(0, 0.48, 0, 0.008, 0.72, 0.016, sh(STEEL, -0.2));
        tip = 0.93; len = 0.82;
        break;
      case 'dao':
      case 'twindao':
        pb.prism(0, 0, -0.13, 0.06, 0.02, 0.02, 6, '#2a1c14');
        pb.prism(0, 0, -0.2, -0.13, 0.04, 0.04, 6, GOLD);            // 环首
        pb.box(0, 0.07, 0, 0.1, 0.03, 0.05, GOLD);
        pb.slab([[-0.02, 0.09], [0.025, 0.09], [0.042, 0.5], [0.05, 0.74], [0.02, 0.88], [-0.025, 0.8], [-0.022, 0.42]], -0.007, 0.007, STEEL, EDGE);
        tip = 0.86; len = 0.78;
        break;
      case 'shortji':
      case 'twinji':
        shaft(pb, -0.32, 0.72, type === 'twinji' ? '#2a2a30' : '#5a1e18');
        jiHead(pb, 0.76, 0.85, STEEL);
        tassel(pb, 0.66, RED);
        tip = 1.05; len = 0.36;
        break;
      case 'mace':
        pb.prism(0, 0, -0.28, 0.56, 0.024, 0.024, 6, '#3a2418');
        pb.blob(0, 0.66, 0, 0.1, 0.12, 0.1, '#55565e', 4);
        for (let i = 0; i < 8; i++) {
          const a = i / 8 * Math.PI * 2, y = 0.62 + (i % 2) * 0.08;
          pb.rod([Math.cos(a) * 0.08, y, Math.sin(a) * 0.08], [Math.cos(a) * 0.17, y + 0.02, Math.sin(a) * 0.17], 0.025, 0, 4, '#8e939c');
        }
        pb.rod([0, 0.76, 0], [0, 0.88, 0], 0.03, 0, 4, '#8e939c');
        tip = 0.86; len = 0.3;
        break;
      case 'gladius':   // 罗马短剑：宽刃尖头、圆柄头、骨柄
        pb.prism(0, 0, -0.11, 0.05, 0.022, 0.02, 6, '#e8dcc0');
        pb.blob(0, -0.13, 0, 0.04, 0.035, 0.04, '#c8a050', 3);
        pb.box(0, 0.065, 0, 0.1, 0.035, 0.05, '#c8a050');
        pb.slab([[-0.03, 0.08], [0.03, 0.08], [0.028, 0.5], [0.033, 0.58], [0, 0.7], [-0.033, 0.58], [-0.028, 0.5]], -0.008, 0.008, STEEL, EDGE);
        tip = 0.7; len = 0.6;
        break;
      case 'tachi':     // 倭直刀：单刃直身、圆镡、长柄
        pb.prism(0, 0, -0.2, 0.04, 0.02, 0.02, 6, '#2a1c14');
        pb.prism(0, 0, 0.04, 0.06, 0.06, 0.06, 8, '#4a4a50');
        pb.slab([[-0.018, 0.06], [0.024, 0.06], [0.024, 0.8], [-0.005, 0.9], [-0.018, 0.82]], -0.006, 0.006, STEEL, EDGE);
        tip = 0.9; len = 0.84;
        break;
      case 'handaxe':   // 日耳曼战斧：短柄 + 胡形斧头
        pb.prism(0, 0, -0.25, 0.66, 0.022, 0.02, 6, '#5a3a22');
        pb.slab([[0.0, 0.44], [0.12, 0.38], [0.2, 0.36], [0.22, 0.52], [0.18, 0.66], [0.1, 0.62], [0.0, 0.62]], -0.012, 0.012, STEEL, EDGE);
        pb.prism(0, 0, 0.42, 0.66, 0.03, 0.03, 6, '#5c5c64');
        tip = 0.7; len = 0.3;
        break;
      case 'lance':     // 骑矛：更长的矛杆、小矛头、三角旗
        shaft(pb, -0.7, 1.62, '#6a4a2a', 0.022);
        pb.prism(0, 0, 1.58, 1.65, 0.028, 0.024, 6, '#5c5c64');
        leaf(pb, 1.64, 0.36, 0.042, blade);
        pb.slab([[0, 1.32], [0.3, 1.4], [0, 1.52]], -0.004, 0.004, RED);
        tip = 2.0; len = 0.36;
        break;
      default:
        pb.box(0, 0.4, 0, 0.04, 0.8, 0.02, STEEL);
        tip = 0.8; len = 0.6;
    }
    return { pb, tip, len };
  }

  // 盾（左手持；局部 +x 为盾面朝向，原点在握把）。shape：scutum 罗马长方弧盾 / round 圆盾 / oval 椭圆盾 / wood 倭木盾
  function buildShield(shape, team) {
    const pb = new PB();
    const face = C(team), rim = C(GOLD);
    if (shape === 'scutum') {
      for (const k of [-1, 0, 1]) {   // 三片拼出弧面
        pb.at(-0.02 * Math.abs(k), 0, k * 0.15, 0, k * 0.32, 0);
        pb.box(0.0, 0, 0, 0.03, 0.78, 0.155, face);
        pb.box(0.017, 0.37, 0, 0.012, 0.03, 0.16, rim); pb.box(0.017, -0.37, 0, 0.012, 0.03, 0.16, rim);
        pb.at();
      }
      pb.blob(0.035, 0, 0, 0.06, 0.06, 0.06, rim, 71);
      for (const y of [-0.22, 0.22]) pb.box(0.018, y, 0, 0.012, 0.025, 0.4, sh(face, 0.35));
    } else if (shape === 'oval' || shape === 'round' || shape === 'wood' || shape === 'long' || shape === 'hide') {   // 第三版的天竺长盾、非洲皮盾按木盾 / 椭圆盾画
      const R = shape === 'round' ? 0.27 : 0.25, ry = shape === 'oval' ? 1.7 : shape === 'wood' ? 1.9 : 1;
      const pts = [];
      for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; pts.push([Math.cos(a) * R * (shape === 'wood' ? 0.85 : 1), Math.sin(a) * R * ry]); }
      if (shape === 'wood') { pts.length = 0; pts.push([-0.2, -0.45], [0.2, -0.45], [0.22, 0.45], [-0.22, 0.45]); }
      // slab 在 xy 平面挤出 z；绕 y 转 90° 让盾面朝 +x
      pb.at(0, 0, 0, 0, Math.PI / 2, 0);
      pb.slab(pts, -0.02, 0.02, shape === 'wood' ? C('#8a6038') : face, shape === 'wood' ? '#5a3a20' : sh(face, 0.3));
      if (shape === 'wood') { for (const y of [-0.25, 0, 0.25]) pb.box(0, y, 0.024, 0.4, 0.03, 0.01, '#3a2a1a'); pb.box(0, 0, 0.026, 0.05, 0.86, 0.01, '#c8382c'); }
      pb.at();
      if (shape !== 'wood') pb.blob(0.04, 0, 0, 0.065, 0.065, 0.065, rim, 73);
      if (shape === 'oval') pb.box(0.03, 0, 0, 0.012, 0.7, 0.04, sh(face, 0.4));
    }
    return pb;
  }

  // 手持的弓（握把在原点，弓臂沿 ±y，弓背朝 +x；弦另画）。返回弓梢位置供挂弦
  const BOW = { tipX: -0.075, tipY: 0.66 };
  function buildBow() {
    const pb = new PB();
    const lim = y => -0.12 * Math.pow(Math.min(1, Math.abs(y) / 0.55), 1.6);
    for (const sg of [1, -1]) {
      let prev = [0, 0, 0];
      for (let i = 1; i <= 6; i++) {
        const y = sg * 0.55 * i / 6, q = [lim(y), y, 0];
        pb.rod(prev, q, 0.02 - i * 0.0015, 0.02 - (i + 1) * 0.0015, 5, i % 3 === 0 ? GOLD : '#3a1e14');
        prev = q;
      }
      pb.rod(prev, [BOW.tipX, sg * BOW.tipY, 0], 0.01, 0.007, 4, '#e8dcc0');      // 反曲弓梢（角质）
    }
    pb.prism(0, 0, -0.07, 0.07, 0.024, 0.024, 6, '#c8a050');                       // 握把缠绳
    return pb;
  }
  // 箭（沿 +x，箭尾在原点）
  function buildArrow(fin) {
    const pb = new PB();
    pb.rod([0, 0, 0], [0.8, 0, 0], 0.008, 0.008, 4, '#d8c8a0');
    pb.slab([[0.78, -0.022], [0.92, 0], [0.78, 0.022], [0.8, 0]], -0.004, 0.004, fin ? '#ffe08a' : STEEL, EDGE);
    for (const k of [-1, 1]) pb.slab([[0.02, 0], [0.16, 0], [0.12, k * 0.035], [0.0, k * 0.035]], -0.003, 0.003, k > 0 ? RED : '#f4efe4');
    pb.slab([[0.02, -0.003], [0.16, -0.003], [0.12, 0.003], [0.0, 0.003]], -0.035, 0.035, '#f4efe4');
    return pb;
  }

  // ============================================================ 视图：武将模型 --
  // 局部坐标：+x 为正面，+y 向上，+z 为右侧（面向右时朝向镜头）。所有肢体都直接挂在 body 下，由 IK 摆放。
  const LEN = { thigh: 0.46, shin: 0.44, upper: 0.3, fore: 0.28 };
  const TURN = 0.42;          // 3/4 侧身角度（向镜头转）

  function buildParts(look, team, war) {
    const bk = look.bulk;
    const teamC = C(team);
    const armor = look.armor ? C(look.armor) : teamC;
    const armorD = sh(armor, -0.42);
    const metal = C(look.metal);
    const trim = C(war >= 90 ? '#dcb85c' : '#b89a58');
    // 袍服文化：袍色与势力色相混，保证两边仍可分辨
    const robe = look.robe ? C(look.robe) : look.coat && look.torso === 'coat' ? mixC(C(look.coat), teamC, 0.2) : null;
    const cloth = robe ? sh(robe, -0.25) : look.torso === 'segm' ? sh(teamC, -0.08) : mixC(sh(teamC, -0.6), C('#3a2e28'), 0.5);
    const skin = C(look.skin), hair = C(look.hair);
    const leather = C('#4a3222'), boot = C('#241b16');
    const capeC = look.cape ? C(look.cape) : sh(teamC, -0.18);
    const nan = look.culture === 'nanman' || look.culture === 'yi' || look.culture === 'seasia' || look.culture === 'india';
    const P = {};

    // ---- 骨盆 / 腰裙
    let pb = new PB();
    pb.taper(0, 0, -0.1, 0.06, 0.24 * bk, 0.31 * bk, 0.25 * bk, 0.31 * bk, cloth);
    pb.taper(0, 0, 0.01, 0.09, 0.27 * bk, 0.34 * bk, 0.27 * bk, 0.34 * bk, look.bare || look.belly ? C('#5a3a24') : leather);
    pb.box(0.14 * bk, 0.05, 0, 0.035, 0.075, 0.1, trim);
    if (robe) {
      pb.at(0.1 * bk, 0.02, 0, 0, 0, 0.1); pb.taper(0, 0, -0.5, 0, 0.03, 0.3 * bk, 0.03, 0.26 * bk, robe); pb.at();
      pb.at(-0.11 * bk, 0.02, 0, 0, 0, -0.12); pb.taper(0, 0, -0.52, 0, 0.03, 0.32 * bk, 0.03, 0.28 * bk, sh(robe, -0.1)); pb.at();
    } else if (nan) {
      pb.at(0.12 * bk, 0.02, 0, 0, 0, 0.1); pb.taper(0, 0, -0.3, 0, 0.025, 0.2 * bk, 0.025, 0.18 * bk, '#8a6a3a'); pb.at();
      pb.at(-0.12 * bk, 0.02, 0, 0, 0, -0.1); pb.taper(0, 0, -0.3, 0, 0.025, 0.22 * bk, 0.025, 0.2 * bk, '#6a4a2a'); pb.at();
    } else {
      pb.at(0.125 * bk, 0.02, 0, 0, 0, 0.12); pb.taper(0, 0, -0.3, 0, 0.03, 0.22 * bk, 0.03, 0.2 * bk, armor); pb.box(0.016, -0.15, 0, 0.012, 0.02, 0.21 * bk, armorD); pb.at();
      pb.at(-0.125 * bk, 0.02, 0, 0, 0, -0.12); pb.taper(0, 0, -0.32, 0, 0.03, 0.24 * bk, 0.03, 0.22 * bk, sh(armor, -0.08)); pb.at();
    }
    if (look.bells) for (const z of [-0.12, 0.12]) pb.blob(0.08, 0.0, z * bk, 0.025, 0.025, 0.025, GOLD, 7);
    P.pelvis = pb;

    // ---- 躯干（原点在腰）
    pb = new PB();
    const chestC = look.bare ? skin : robe || (look.rattan ? C('#b08a4a') : nan ? skin : armor);
    if (look.belly) {
      pb.taper(0.02, 0, 0.0, 0.2, 0.3 * bk, 0.34 * bk, 0.31 * bk, 0.36 * bk, chestC);
      pb.blob(0.1 * bk, 0.13, 0, 0.13 * bk, 0.13, 0.17 * bk, chestC, 9);
    } else pb.taper(0, 0, 0.0, 0.17, 0.22 * bk, 0.29 * bk, 0.24 * bk, 0.32 * bk, chestC);
    pb.taper(0, 0, 0.17, 0.44, 0.24 * bk, 0.32 * bk, 0.27 * bk, 0.44 * bk, chestC);
    pb.taper(0, 0, 0.44, 0.5, 0.27 * bk, 0.44 * bk, 0.2 * bk, 0.26 * bk, look.bare || nan ? skin : robe ? sh(robe, -0.1) : armorD);
    if (look.bare) {
      for (const z of [-0.09, 0.09]) pb.box(0.12 * bk, 0.34, z * bk, 0.04, 0.1, 0.15 * bk, sh(skin, -0.06));
      pb.at(0.0, 0.3, 0, 0.6, 0, 0); pb.box(0, 0, 0, 0.29 * bk, 0.06, 0.5 * bk, '#5a3a24'); pb.at();   // 斜挎带
    } else if (look.rattan) {
      for (let y = 0.04; y < 0.44; y += 0.07) pb.taper(0, 0, y, y + 0.02, 0.25 * bk, 0.34 * bk, 0.26 * bk, 0.36 * bk, '#8a6a34');
    } else if (nan) {
      // 兽皮斜披 + 骨饰项链
      pb.at(0.0, 0.3, 0.02, -0.55, 0, 0); pb.box(0, 0, 0, 0.29 * bk, 0.14, 0.47 * bk, '#a07a44'); pb.at();
      for (let i = 0; i < 4; i++) pb.blob(0.1 * bk + (i % 2) * 0.01, 0.2 + i * 0.07, 0.06 - i * 0.04, 0.02, 0.02, 0.02, '#5a3a20', 11 + i);
      for (let i = -3; i <= 3; i++) pb.rod([0.12 * bk, 0.47, i * 0.035], [0.14 * bk, 0.4 - Math.abs(i) * 0.005, i * 0.04], 0.012, 0.002, 3, '#efe6d0');
    } else if (look.torso === 'segm' && !robe) {
      // 罗马环片甲：钢片横带（深色接缝）+ 胸前搭扣
      for (let y = 0.04; y < 0.44; y += 0.055) pb.taper(0, 0, y, y + 0.01, 0.226 * bk + y * 0.06, 0.3 * bk + y * 0.3, 0.226 * bk + y * 0.06, 0.3 * bk + y * 0.3, armorD);
      for (const z of [-0.05, 0.05]) pb.box(0.13 * bk, 0.34, z * bk, 0.012, 0.16, 0.02, GOLD);
      pb.box(0.125 * bk, 0.02, 0, 0.012, 0.05, 0.27 * bk, leather);
    } else if (look.torso === 'scale' && !robe) {
      // 鱼鳞甲：错位的小甲片
      for (let r = 0; r < 6; r++) {
        const y = 0.06 + r * 0.065, x = 0.115 * bk + r * 0.005;
        for (let k = -2; k <= 2; k++) pb.box(x, y, (k + (r % 2) * 0.5 - 0.25) * 0.055 * bk, 0.014, 0.05, 0.045, (k + r) % 2 ? metal : armorD);
      }
      pb.box(0.125 * bk, 0.02, 0, 0.012, 0.05, 0.27 * bk, leather);
    } else {
      // 札甲：横向甲片带 + 护心镜
      for (const y of [0.05, 0.12, 0.24, 0.31, 0.38]) pb.taper(0, 0, y, y + 0.012, 0.226 * bk + y * 0.06, 0.3 * bk + y * 0.3, 0.226 * bk + y * 0.06, 0.3 * bk + y * 0.3, robe ? sh(robe, -0.2) : armorD);
      pb.at(0.135 * bk, 0.31, 0, 0, 0, -Math.PI / 2); pb.prism(0, 0, -0.01, 0.025, 0.075, 0.07, 8, metal); pb.prism(0, 0, 0.024, 0.032, 0.05, 0.04, 8, trim); pb.at();
      if (!robe) pb.box(0.125 * bk, 0.22, 0, 0.012, 0.26, 0.035, leather);
      if (robe) {  // 外袍 + 胸甲
        pb.at(0.125 * bk, 0.32, 0.1 * bk, 0, 0.0, 0); pb.box(0, 0, 0, 0.025, 0.14, 0.12, metal); pb.at();
      }
    }
    pb.prism(0, 0, 0.48, 0.58, 0.058, 0.052, 6, skin);
    if (!look.bare && !nan) pb.taper(0, 0, 0.46, 0.53, 0.17 * bk, 0.21 * bk, 0.14, 0.17, robe ? robe : look.torso === 'segm' ? cloth : C('#8a2a20'));
    // 文化饰物：彩绘 / 毛皮领 / 勾玉 / 金饰
    if (look.paint) {
      const pc = C(look.paint);
      for (const z of [-0.07, 0.07]) { pb.at(0.148 * bk, 0.26, z * bk, 0, 0, 0); pb.box(0, 0, 0, 0.014, 0.2, 0.025, pc); pb.box(0, 0.06, z > 0 ? 0.03 : -0.03, 0.014, 0.025, 0.07, pc); pb.at(); }
      pb.box(0.14 * bk, 0.12, 0, 0.014, 0.03, 0.2 * bk, pc);
      for (const y of [0.32, 0.38]) pb.box(0.0, y, 0.15 * bk, 0.12, 0.022, 0.014, pc);
    }
    if (look.fur) { pb.taper(0, 0, 0.42, 0.52, 0.29 * bk, 0.46 * bk, 0.24 * bk, 0.34 * bk, '#8a6a46'); pb.blob(-0.02, 0.48, 0, 0.16 * bk, 0.06, 0.24 * bk, '#a08058', 41); }
    if (look.magatama || look.shells) for (let i = -2; i <= 2; i++) pb.blob(0.14 * bk, 0.4 - Math.abs(i) * 0.025, i * 0.045, 0.018, 0.026, 0.016, look.shells ? (i % 2 ? '#d8703a' : '#f4ece0') : i % 2 ? '#e8dcc0' : '#3aa060', 43 + i);
    if (look.gold) { pb.taper(0, 0, 0.44, 0.49, 0.29 * bk, 0.45 * bk, 0.25 * bk, 0.36 * bk, GOLD); pb.box(0.135 * bk, 0.38, 0, 0.014, 0.06, 0.1, GOLD); }
    if (look.bow) {   // 箭囊（背弓单独成件，放箭时取到手上）
      pb.at(-0.17 * bk, 0.28, 0.1, 0.4, 0, 0); pb.box(0, 0, 0, 0.08, 0.36, 0.08, '#6a4a2a'); for (let i = 0; i < 3; i++) pb.rod([0, 0.18, -0.02 + i * 0.02], [0, 0.3, -0.02 + i * 0.02], 0.006, 0.006, 3, '#e8dcc0'); pb.at();
      const bb = new PB();
      for (let i = 0; i < 6; i++) {
        const a0 = -1.1 + i * 0.37, a1 = a0 + 0.37;
        bb.rod([-0.17 * bk + Math.cos(a0) * 0.04, 0.24 + Math.sin(a0) * 0.42, -0.04 + Math.cos(a0) * 0.18], [-0.17 * bk + Math.cos(a1) * 0.04, 0.24 + Math.sin(a1) * 0.42, -0.04 + Math.cos(a1) * 0.18], 0.012, 0.012, 4, '#5a3a20');
      }
      P.backbow = bb;
    }
    P.torso = pb;

    // ---- 头（原点在颈根）
    pb = new PB();
    const face = look.skin;
    pb.taper(0.012, 0, 0.04, 0.13, 0.15, 0.13, 0.19, 0.17, face);
    pb.taper(0.0, 0, 0.13, 0.28, 0.19, 0.17, 0.18, 0.165, face);
    pb.box(0.105, 0.135, 0, 0.035, 0.055, 0.035, sh(face, -0.06));                   // 鼻
    for (const z of [-0.042, 0.042]) {
      pb.box(0.094, 0.168, z, 0.012, 0.022, 0.034, '#1a1414');                      // 眼
      pb.box(0.097, 0.195, z, 0.016, 0.016, 0.052, hair);                           // 眉
      pb.box(-0.005, 0.15, z * 2.25, 0.045, 0.06, 0.022, sh(face, -0.04));           // 耳
    }
    pb.box(0.096, 0.08, 0, 0.012, 0.012, 0.055, '#6a2a22');
    pb.box(-0.055, 0.17, 0, 0.1, 0.17, 0.17, hair);                                   // 脑后发
    if (look.eyepatch) { pb.box(0.1, 0.168, 0.044, 0.018, 0.04, 0.044, '#101010'); pb.at(0.0, 0.2, 0, 0, 0, -0.35); pb.box(0, 0, 0, 0.21, 0.012, 0.18, '#101010'); pb.at(); }
    switch (look.beard) {
      case 'short': pb.box(0.075, 0.055, 0, 0.065, 0.06, 0.12, hair); pb.box(0.104, 0.096, 0, 0.02, 0.016, 0.08, hair); break;
      case 'long':
        pb.box(0.104, 0.096, 0, 0.02, 0.016, 0.09, hair);
        pb.taper(0.085, 0, -0.26, 0.08, 0.035, 0.05, 0.07, 0.15, hair, -0.01, 0);
        pb.box(0.05, 0.08, 0, 0.08, 0.08, 0.17, hair);
        break;
      case 'bushy':
        pb.blob(0.055, 0.065, 0, 0.1, 0.075, 0.115, hair, 21);
        for (let i = 0; i < 7; i++) {
          const a = -1.2 + i * 0.4;
          pb.rod([0.07, 0.06, Math.sin(a) * 0.07], [0.12 + Math.cos(a) * 0.04, -0.04 - Math.cos(a) * 0.03, Math.sin(a) * 0.16], 0.035, 0.0, 4, hair);
        }
        break;
      case 'stubble': pb.box(0.06, 0.06, 0, 0.09, 0.06, 0.16, sh(face, -0.25)); break;
      default: break;
    }
    buildHelm(pb, look, { metal, trim, armorD, team: teamC, hair, skin, war });
    P.head = pb;

    // ---- 手臂（sd：+1 右 / −1 左；局部 +z 为外侧）
    for (const sd of [1, -1]) {
      pb = new PB();
      const bareA = look.bareArms || look.bare || nan;
      pb.taper(0, 0, -LEN.upper, 0.02, 0.085 * bk, 0.09 * bk, 0.105 * bk, 0.11 * bk, bareA ? skin : cloth);
      if (!bareA || look.culture === 'han') {
        // 披膊：肩顶 + 外侧垂片
        pb.taper(0, sd * 0.02, -0.03, 0.07, 0.17 * bk, 0.16 * bk, 0.12 * bk, 0.11 * bk, look.rattan ? '#8a6a34' : armor);
        pb.at(0, -0.01, sd * 0.07 * bk, sd * -0.32, 0, 0);
        pb.taper(0, 0, -0.19, 0, 0.18 * bk, 0.026, 0.17 * bk, 0.026, look.rattan ? '#8a6a34' : armor);
        pb.box(0, -0.1, sd * 0.016, 0.18 * bk, 0.014, 0.012, armorD);
        pb.box(0, -0.185, 0, 0.185 * bk, 0.02, 0.03, trim);
        pb.at();
      } else if (nan) pb.blob(0, 0.0, sd * 0.03, 0.09 * bk, 0.06, 0.08 * bk, '#a07a44', 31);
      P[sd > 0 ? 'upperR' : 'upperL'] = pb;
      pb = new PB();
      pb.taper(0, 0, -0.245, 0, 0.08 * bk, 0.08 * bk, 0.09 * bk, 0.09 * bk, bareA ? skin : (look.rattan ? '#8a6a34' : leather));
      if (!bareA) pb.taper(0, 0, -0.2, -0.04, 0.095 * bk, 0.095 * bk, 0.1 * bk, 0.1 * bk, metal);
      else pb.taper(0, 0, -0.24, -0.17, 0.09 * bk, 0.09 * bk, 0.09 * bk, 0.09 * bk, leather);
      pb.box(0, -LEN.fore, 0, 0.095, 0.095, 0.09, skin);
      P[sd > 0 ? 'foreR' : 'foreL'] = pb;
    }
    // ---- 腿
    for (const sd of [1, -1]) {
      pb = new PB();
      pb.taper(0, 0, -LEN.thigh, 0.02, 0.12 * bk, 0.12 * bk, 0.155 * bk, 0.15 * bk, cloth);
      if (!look.bare && !nan && !robe) {
        pb.at(0.005, -0.0, sd * 0.085 * bk, sd * -0.12, 0, 0);
        pb.taper(0, 0, -0.32, 0.02, 0.19 * bk, 0.03, 0.2 * bk, 0.03, armor);
        for (const y of [-0.1, -0.2]) pb.box(0, y, sd * 0.017, 0.2 * bk, 0.014, 0.01, armorD);
        pb.box(0, -0.315, 0, 0.2 * bk, 0.02, 0.034, trim);
        pb.at();
      }
      P[sd > 0 ? 'thighR' : 'thighL'] = pb;
      pb = new PB();
      pb.taper(0, 0, -0.42, 0.0, 0.1 * bk, 0.1 * bk, 0.12 * bk, 0.115 * bk, nan ? skin : leather);
      if (!nan) pb.taper(0.012, 0, -0.33, -0.04, 0.1 * bk, 0.11 * bk, 0.11 * bk, 0.12 * bk, metal);
      pb.box(0.05, -0.02, 0, 0.06, 0.08, 0.1, nan ? sh(skin, -0.1) : metal);
      P[sd > 0 ? 'shinR' : 'shinL'] = pb;
      pb = new PB();
      pb.box(0.05, -0.035, 0, 0.24, 0.07, 0.11, nan ? sh(skin, -0.12) : boot);
      if (!nan) { pb.box(0.0, 0.02, 0, 0.13, 0.08, 0.12, boot); pb.box(0.175, -0.02, 0, 0.04, 0.05, 0.09, sh(boot, 0.15)); }
      P[sd > 0 ? 'footR' : 'footL'] = pb;
    }
    // ---- 披风（两段，分别摆动）
    if (look.plaid) {   // 方格斗篷（凯尔特）：赤膊也披
      const lc = sh(capeC, 0.35), dc = sh(capeC, -0.35);
      pb = new PB(); pb.taper(-0.015, 0, -0.5, 0.0, 0.03, 0.46 * bk, 0.03, 0.4 * bk, capeC);
      for (const z of [-0.12, 0.0, 0.12]) pb.box(-0.032, -0.25, z * bk, 0.012, 0.5, 0.03, lc);
      for (const y of [-0.1, -0.3]) pb.box(-0.034, y, 0, 0.012, 0.03, 0.42 * bk, dc);
      P.cape1 = pb;
      pb = new PB(); pb.taper(0, 0, -0.42, 0.0, 0.025, 0.5 * bk, 0.03, 0.46 * bk, sh(capeC, -0.12));
      for (const z of [-0.12, 0.0, 0.12]) pb.box(-0.018, -0.21, z * bk, 0.012, 0.42, 0.03, lc);
      pb.box(-0.02, -0.2, 0, 0.012, 0.03, 0.46 * bk, dc);
      P.cape2 = pb;
    } else if (!nan && !look.bare) {
      pb = new PB(); pb.taper(-0.015, 0, -0.5, 0.0, 0.03, 0.46 * bk, 0.03, 0.4 * bk, capeC); P.cape1 = pb;
      pb = new PB(); pb.taper(0, 0, -0.42, 0.0, 0.025, 0.5 * bk, 0.03, 0.46 * bk, sh(capeC, -0.12)); P.cape2 = pb;
    }
    return P;
  }

  // 头盔 / 冠帽 / 发型（写在头部网格里；原点在颈根，头顶约 y = 0.28）
  function buildHelm(pb, look, K) {
    const helmC = look.helmColor ? C(look.helmColor) : K.metal;
    const plume = (col) => {
      pb.rod([0, 0.42, 0], [-0.08, 0.5, 0], 0.035, 0.03, 5, col);
      pb.rod([-0.08, 0.5, 0], [-0.22, 0.5, 0], 0.03, 0.022, 5, sh(col, -0.06));
      pb.rod([-0.22, 0.5, 0], [-0.34, 0.42, 0], 0.022, 0.004, 5, sh(col, -0.12));
    };
    const hanHelm = (col, crest) => {
      pb.taper(0, 0, 0.19, 0.3, 0.215, 0.2, 0.17, 0.16, col);
      pb.taper(0, 0, 0.3, 0.37, 0.17, 0.16, 0.07, 0.07, sh(col, 0.06));
      pb.taper(0, 0, 0.185, 0.225, 0.225, 0.21, 0.222, 0.208, K.trim);
      pb.box(0.115, 0.205, 0, 0.04, 0.016, 0.19, K.trim);                         // 眉庇
      pb.at(-0.105, 0.22, 0, 0, 0, -0.32); pb.taper(0, 0, -0.15, 0, 0.03, 0.22, 0.03, 0.2, K.armorD); pb.at();   // 顿项
      for (const s of [-1, 1]) { pb.at(0.0, 0.22, s * 0.1, s * 0.25, 0, 0); pb.taper(0, 0, -0.13, 0, 0.13, 0.025, 0.15, 0.025, K.armorD); pb.at(); }
      pb.prism(0, 0, 0.36, 0.45, 0.014, 0.008, 4, K.trim);
      if (crest !== false) {
        pb.blob(0, 0.44, 0, 0.05, 0.03, 0.05, RED, 13);
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; pb.rod([0, 0.44, 0], [Math.cos(a) * 0.07 - 0.03, 0.33, Math.sin(a) * 0.07], 0.016, 0.004, 3, RED); }
      }
    };
    switch (look.helm) {
      case 'han': hanHelm(helmC); break;
      case 'plume': hanHelm(helmC, false); plume(C(look.plume || '#f0f0f0')); break;
      case 'crown': {
        hanHelm(C(GOLD), false);
        // 凤翅：头盔两侧向上后方翻卷的金翅
        for (const s of [-1, 1]) pb.slab([[0.04, 0.26], [0.02, 0.34], [-0.06, 0.44], [-0.1, 0.42], [-0.08, 0.32], [-0.03, 0.25]], s * 0.105, s * 0.117, GOLD, '#e8cc80');
        pb.blob(0.0, 0.4, 0, 0.035, 0.03, 0.035, RED, 17);
        break;
      }
      case 'pheasant': {
        // 吕布：紫金冠 + 两根长雉翎
        hanHelm(C('#d9a83e'), false);
        pb.box(0.1, 0.3, 0, 0.03, 0.08, 0.08, RED);
        for (const s of [-1, 1]) {
          let prev = [0.03, 0.36, s * 0.04];
          for (let i = 1; i <= 12; i++) {
            const t = i / 12;
            const p = [0.03 - 0.62 * t + 0.25 * t * t, 0.36 + 0.95 * t - 0.42 * t * t, s * (0.04 + 0.06 * t)];
            pb.rod(prev, p, 0.016 * (1 - t * 0.6), 0.016 * (1 - t * 0.6), 4, i % 2 ? '#8a5a2a' : '#e8dcc0');
            prev = p;
          }
        }
        break;
      }
      case 'lion': {
        // 马超：狮盔
        pb.taper(0, 0, 0.19, 0.31, 0.22, 0.205, 0.17, 0.16, '#e8eaee');
        pb.taper(0, 0, 0.31, 0.37, 0.17, 0.16, 0.08, 0.08, '#e8eaee');
        pb.box(0.115, 0.27, 0, 0.04, 0.09, 0.14, GOLD);
        pb.box(0.137, 0.29, 0, 0.012, 0.02, 0.1, '#101010');
        for (let i = 0; i < 9; i++) {
          const a = -1.3 + i * 0.32;
          pb.rod([-0.03, 0.3, Math.sin(a) * 0.08], [-0.2 - Math.cos(a) * 0.05, 0.2 + Math.cos(a) * 0.12, Math.sin(a) * 0.2], 0.045, 0.0, 4, i % 2 ? '#f4f4f4' : '#dcdcdc');
        }
        pb.prism(0, 0, 0.37, 0.43, 0.014, 0.008, 4, GOLD);
        break;
      }
      case 'scarf': {
        pb.taper(0, 0, 0.19, 0.3, 0.215, 0.2, 0.2, 0.185, helmC);
        pb.blob(-0.02, 0.32, 0, 0.09, 0.06, 0.09, sh(helmC, 0.05), 19);
        pb.blob(-0.1, 0.27, 0, 0.04, 0.04, 0.04, sh(helmC, -0.1), 23);
        for (const s of [-1, 1]) { pb.at(-0.12, 0.26, s * 0.035, 0, 0, -0.45 - s * 0.08); pb.box(0, -0.12, 0, 0.022, 0.24, 0.045, sh(helmC, -0.15)); pb.at(); }
        break;
      }
      case 'guan':
        pb.taper(0, 0, 0.2, 0.4, 0.2, 0.185, 0.17, 0.13, '#2a2a3a', -0.03, 0);
        pb.box(-0.02, 0.37, 0, 0.18, 0.02, 0.15, '#3a3a50');
        break;
      case 'bald':
        pb.taper(0, 0, 0.27, 0.3, 0.17, 0.155, 0.12, 0.1, K.skin);
        pb.blob(-0.03, 0.32, 0, 0.04, 0.04, 0.04, K.hair, 29);
        break;
      case 'topknot': {
        pb.taper(0, 0, 0.2, 0.3, 0.2, 0.18, 0.17, 0.16, K.hair);
        pb.blob(0.0, 0.35, 0, 0.06, 0.07, 0.06, K.hair, 33);
        pb.taper(0, 0, 0.21, 0.25, 0.205, 0.188, 0.205, 0.188, '#b8302a');
        for (const z of [-0.07, 0, 0.07]) pb.rod([0.1, 0.23, z], [0.135, 0.2, z * 1.1], 0.012, 0.0, 3, '#efe6d0');   // 兽牙
        const fc = ['#d43a2a', '#e8b030', '#2a7ad4'];
        for (let i = 0; i < 3; i++) pb.rod([-0.02, 0.36, (i - 1) * 0.03], [-0.12 - i * 0.04, 0.62 - i * 0.06, (i - 1) * 0.08], 0.02, 0.004, 4, fc[i]);
        break;
      }
      case 'fur':
        pb.taper(0, 0, 0.2, 0.42, 0.19, 0.18, 0.06, 0.06, '#7a4a2a');
        pb.taper(0, 0, 0.18, 0.25, 0.24, 0.22, 0.23, 0.21, '#c8b090');
        break;
      case 'feather':
        pb.taper(0, 0, 0.2, 0.36, 0.2, 0.18, 0.12, 0.1, '#3a2a20');
        for (const s of [-1, 1]) pb.rod([0, 0.34, s * 0.04], [-0.02, 0.6, s * 0.08], 0.018, 0.004, 4, '#f0ead8');
        break;
      case 'mizura':
        pb.taper(0, 0, 0.2, 0.3, 0.2, 0.18, 0.17, 0.16, K.hair);
        for (const s of [-1, 1]) pb.blob(0.0, 0.1, s * 0.11, 0.035, 0.08, 0.03, K.hair, 37);
        pb.taper(0, 0, 0.22, 0.25, 0.205, 0.188, 0.205, 0.188, '#e8e0cc');
        break;
      case 'galea':
        // 罗马头盔：铜盔 + 横向红缨 + 护颊 + 护颈
        pb.taper(0, 0, 0.19, 0.32, 0.22, 0.2, 0.16, 0.15, '#c8a050');
        pb.slab([[0.08, 0.32], [0.02, 0.44], [-0.08, 0.46], [-0.16, 0.38], [-0.1, 0.32]], -0.02, 0.02, RED);
        pb.box(0.11, 0.21, 0, 0.03, 0.02, 0.2, '#b08a40');
        for (const z of [-0.1, 0.1]) pb.box(0.05, 0.12, z, 0.1, 0.13, 0.018, '#c8a050');
        pb.at(-0.1, 0.2, 0, 0, 0, -0.5); pb.box(0, -0.04, 0, 0.02, 0.1, 0.24, '#b08a40'); pb.at();
        break;
      case 'tiara':
        // 安息提亚拉冠：高圆冠 + 金箍 + 护颈垂巾；冠下露出卷发
        pb.taper(0, 0, 0.19, 0.42, 0.21, 0.19, 0.12, 0.12, '#e0d8c8', 0.03, 0);
        pb.taper(0, 0, 0.19, 0.23, 0.22, 0.2, 0.22, 0.2, GOLD);
        for (let i = 0; i < 4; i++) pb.blob(0.0, 0.3 + i * 0.03, 0, 0.012, 0.012, 0.012, i % 2 ? RED : GOLD, 51 + i);
        pb.at(-0.1, 0.2, 0, 0, 0, -0.25); pb.taper(0, 0, -0.16, 0, 0.03, 0.24, 0.03, 0.2, '#d8ccb0'); pb.at();
        for (const s of [-1, 1]) pb.blob(-0.02, 0.15, s * 0.1, 0.05, 0.07, 0.035, K.hair, 53);
        break;
      case 'yifeather': {
        // 夷洲：长发 + 编织头带插一圈羽毛
        pb.taper(0, 0, 0.19, 0.3, 0.205, 0.19, 0.18, 0.17, K.hair);
        pb.box(-0.09, 0.08, 0, 0.08, 0.26, 0.17, K.hair);
        pb.taper(0, 0, 0.21, 0.25, 0.212, 0.196, 0.212, 0.196, '#d8b060');
        for (let i = 0; i < 7; i++) {
          const a = -1.25 + i * 0.42;
          pb.rod([-0.02, 0.26, Math.sin(a) * 0.1], [-0.06 - Math.cos(a) * 0.02, 0.5 + Math.cos(a) * 0.06, Math.sin(a) * 0.2], 0.022, 0.004, 4, i % 2 ? '#f4f0e8' : '#1a1a1a');
        }
        break;
      }
      case 'goldcrown':
        // 林邑 / 扶南：尖塔形金高冠 + 耳饰
        pb.taper(0, 0, 0.2, 0.28, 0.2, 0.18, 0.18, 0.165, GOLD);
        pb.taper(0, 0, 0.28, 0.52, 0.16, 0.15, 0.02, 0.02, '#e8c060');
        for (let i = 0; i < 3; i++) pb.taper(0, 0, 0.32 + i * 0.06, 0.34 + i * 0.06, 0.15 - i * 0.04, 0.14 - i * 0.04, 0.14 - i * 0.04, 0.13 - i * 0.04, sh(C(GOLD), -0.2));
        for (const z of [-0.11, 0.11]) pb.blob(0.0, 0.1, z, 0.02, 0.03, 0.02, GOLD, 57);
        break;
      case 'hutmao':
        // 西域胡帽：翻檐尖顶毡帽
        pb.taper(0, 0, 0.19, 0.25, 0.235, 0.22, 0.225, 0.21, '#e8dcc0');
        pb.taper(0.0, 0, 0.24, 0.5, 0.19, 0.18, 0.03, 0.03, helmC === K.metal ? C('#a0383a') : helmC, -0.05, 0);
        pb.box(0.11, 0.23, 0, 0.03, 0.08, 0.12, '#e8dcc0');
        break;
      case 'pointed':
        // 贵霜 / 康居：高尖帽（顶向后弯）+ 金箍
        pb.taper(0, 0, 0.19, 0.24, 0.215, 0.2, 0.21, 0.195, GOLD);
        pb.taper(0, 0, 0.24, 0.44, 0.2, 0.19, 0.08, 0.08, '#e8d8b0', -0.03, 0);
        pb.rod([-0.03, 0.44, 0], [-0.12, 0.6, 0], 0.04, 0.012, 5, '#e8d8b0');
        break;
      case 'kufiya':
        // 阿拉伯头巾：裹头 + 垂到肩后的头巾 + 黑色头箍
        pb.taper(0, 0, 0.19, 0.31, 0.225, 0.21, 0.2, 0.19, helmC);
        pb.blob(-0.01, 0.31, 0, 0.1, 0.05, 0.1, helmC, 59);
        pb.taper(0, 0, 0.24, 0.27, 0.232, 0.216, 0.232, 0.216, '#1a1414');
        pb.at(-0.11, 0.26, 0, 0, 0, -0.18); pb.taper(0, 0, -0.3, 0, 0.03, 0.24, 0.03, 0.2, sh(helmC, -0.08)); pb.at();
        for (const sd of [-1, 1]) { pb.at(-0.02, 0.24, sd * 0.11, sd * 0.1, 0, 0); pb.box(0, -0.12, 0, 0.12, 0.24, 0.02, sh(helmC, -0.05)); pb.at(); }
        break;
      case 'celtic':
        // 凯尔特：石灰硬化的蓬乱长发，向后刺出
        pb.taper(0, 0, 0.19, 0.3, 0.205, 0.19, 0.18, 0.17, K.hair);
        for (let i = 0; i < 7; i++) {
          const a = -1.2 + i * 0.4;
          pb.rod([-0.02, 0.28, Math.sin(a) * 0.06], [-0.2 - Math.cos(a) * 0.04, 0.4 + Math.cos(a) * 0.06, Math.sin(a) * 0.16], 0.04, 0.0, 4, sh(K.hair, 0.15 * (i % 2)));
        }
        pb.box(-0.09, 0.06, 0, 0.08, 0.26, 0.17, K.hair);   // 披肩长发
        break;
      case 'suebian':
        // 苏维汇发髻：长发向一侧束成结
        pb.taper(0, 0, 0.19, 0.31, 0.21, 0.195, 0.17, 0.16, K.hair);
        pb.blob(-0.02, 0.3, 0.12, 0.06, 0.06, 0.05, K.hair, 61);
        pb.blob(-0.03, 0.34, 0.15, 0.035, 0.05, 0.03, sh(K.hair, -0.15), 63);
        pb.box(-0.09, 0.08, 0, 0.08, 0.24, 0.17, K.hair);
        break;
      case 'conical':
        // 萨尔马提亚尖盔：分片铆合尖顶盔 + 护鼻 + 锁子护颈
        pb.taper(0, 0, 0.19, 0.3, 0.22, 0.205, 0.17, 0.16, K.metal);
        pb.taper(0, 0, 0.3, 0.5, 0.17, 0.16, 0.0, 0.0, sh(K.metal, 0.06));
        for (const z of [-0.06, 0.06]) pb.rod([0.06, 0.2, z], [0.0, 0.48, 0], 0.012, 0.006, 3, K.trim);
        pb.box(0.112, 0.15, 0, 0.012, 0.11, 0.022, K.metal);
        pb.at(-0.1, 0.2, 0, 0, 0, -0.2); pb.taper(0, 0, -0.17, 0, 0.03, 0.24, 0.03, 0.22, sh(K.metal, -0.25)); pb.at();
        break;
      default: hanHelm(helmC);
    }
  }

  // ============================================================ 视图：姿势 --
  // 姿势向量（身体局部坐标，单位米 / 弧度 / 兵器角为度）：
  //   hx hy 骨盆位置 · lean 前倾 · twist 扭身 · head 低头 · gx gy gz 右手握点 · wa 兵器角（0 = 向前水平，90 = 竖直向上）· wy 兵器偏航
  //   ox oy oz 左手（双持时为第二把兵器的握点）· wa2 第二把兵器角 · fLx fLy 前脚（左）· fRx fRy 后脚（右）· fall 倒地（0..1）· cape 披风扬起
  const PK = ['hx', 'hy', 'lean', 'twist', 'head', 'gx', 'gy', 'gz', 'wa', 'wy', 'ox', 'oy', 'oz', 'wa2', 'fLx', 'fLy', 'fRx', 'fRy', 'fall', 'cape'];
  const PI_ = {};
  PK.forEach((k, i) => { PI_[k] = i; });
  function pose(base, o) {
    const a = new Float32Array(PK.length);
    if (base) a.set(base);
    if (o) for (const k in o) a[PI_[k]] = o[k];
    return a;
  }
  const IDLE_POLE = pose(null, { hx: 0, hy: 0.9, lean: 0.1, twist: -0.5, head: -0.06, gx: 0.02, gy: 1.0, gz: 0.08, wa: 30, ox: 0.4, oy: 1.15, oz: 0, wa2: 0, fLx: 0.3, fLy: 0.08, fRx: -0.3, fRy: 0.08 });
  const IDLE_ONE = pose(null, { hx: 0, hy: 0.9, lean: 0.08, twist: -0.22, head: -0.05, gx: 0.3, gy: 1.12, gz: 0.2, wa: 55, ox: 0.16, oy: 1.04, oz: -0.16, wa2: 30, fLx: 0.28, fLy: 0.08, fRx: -0.3, fRy: 0.08 });

  // 招式片段：键为 [相位, 姿势]；相位 0..1 = 起手，1..2 = 判定，2..3 = 收招（与 MOVES 的时序对齐）
  function makeClips(style) {
    const I = style === 'pole' ? IDLE_POLE : IDLE_ONE;
    const P = o => pose(I, o);
    const dual = style === 'dual';
    const c = {};
    if (style === 'pole') {
      c.light1 = [[0, I], [0.7, P({ gx: -0.14, gy: 1.06, wa: 22, twist: -0.78, lean: 0.02, hx: -0.04 })], [1, P({ gx: 0.5, gy: 1.16, wa: 6, twist: -0.22, lean: 0.3, hx: 0.1, fLx: 0.46 })], [2, P({ gx: 0.55, gy: 1.14, wa: 4, twist: -0.18, lean: 0.32, hx: 0.12, fLx: 0.47 })], [3, I]];
      c.light2 = [[0, P({ gx: 0.4, gy: 1.14, wa: 6, twist: -0.25, lean: 0.28, hx: 0.08 })], [0.7, P({ gx: 0.12, gy: 0.82, wa: -28, twist: -0.62, lean: 0.25, hy: 0.84 })], [1, P({ gx: 0.36, gy: 1.3, wa: 62, twist: -0.15, lean: 0.06 })], [2, P({ gx: 0.26, gy: 1.42, wa: 92, twist: 0, lean: -0.02 })], [3, I]];
      c.light3 = [[0, P({ gx: 0.25, gy: 1.4, wa: 90, twist: 0, lean: 0 })], [0.75, P({ gx: -0.05, gy: 1.62, wa: 128, lean: -0.16, twist: -0.36, hy: 0.95, fLx: 0.32, head: -0.16 })], [1, P({ gx: 0.48, gy: 0.98, wa: -12, lean: 0.4, hy: 0.78, fLx: 0.58, fRx: -0.42, twist: -0.3, head: 0.1, hx: 0.08 })], [2, P({ gx: 0.5, gy: 0.86, wa: -24, lean: 0.42, hy: 0.75, fLx: 0.6, fRx: -0.42, hx: 0.1 })], [3, I]];
      c.charge = P({ gx: -0.32, gy: 1.2, wa: 168, twist: -1.05, lean: 0.06, hy: 0.82, fLx: 0.44, fRx: -0.42, head: 0.06 });
      c.heavy = [[0, c.charge], [1, P({ gx: 0.56, gy: 1.18, wa: -2, twist: 0.45, lean: 0.36, hy: 0.82, fLx: 0.56, fRx: -0.45, hx: 0.08 })], [2, P({ gx: 0.42, gy: 1.08, wa: -26, twist: 0.65, lean: 0.38, hy: 0.8, fLx: 0.56, fRx: -0.45, hx: 0.1 })], [3, I]];
      c.guard = P({ gx: 0.22, gy: 1.16, gz: 0.08, wa: 84, twist: -0.25, lean: -0.02, hy: 0.86, head: 0.06, fLx: 0.32, fRx: -0.36 });
      c.jump = P({ hy: 0.96, lean: 0.05, fLx: 0.22, fLy: 0.42, fRx: -0.12, fRy: 0.3, gx: 0.05, gy: 1.22, wa: 60 });
      c.air = [[0, c.jump], [0.6, pose(c.jump, { gx: -0.02, gy: 1.48, wa: 115, lean: -0.1 })], [1, pose(c.jump, { gx: 0.45, gy: 0.98, wa: -35, lean: 0.35 })], [2, pose(c.jump, { gx: 0.42, gy: 0.9, wa: -42, lean: 0.32 })], [3, c.jump]];
      c.power = P({ gx: -0.18, gy: 1.62, wa: 150, twist: -0.9, lean: -0.12, hy: 0.86, head: -0.18, fLx: 0.42, fRx: -0.42, cape: 0.6 });
      c.victory = [[0, I], [0.35, P({ gx: 0.2, gy: 1.42, wa: 200, twist: -0.25, lean: -0.02 })], [0.7, P({ gx: 0.44, gy: 1.36, wa: 93, lean: -0.08, head: -0.12, twist: 0.04, hy: 0.93, cape: 0.2 })], [1.6, P({ gx: 0.46, gy: 1.38, wa: 94, lean: -0.1, head: -0.1, twist: 0.06, hy: 0.93, cape: 0.2 })]];
      c.defeat = [[0, I], [0.5, P({ hy: 0.55, lean: 0.4, head: 0.36, fLx: 0.36, fLy: 0.08, fRx: -0.34, fRy: 0.05, gx: 0.32, gy: 0.72, wa: -58, twist: -0.2 })]];
      c.dash = P({ lean: 0.42, hy: 0.84, fLx: 0.5, fLy: 0.12, fRx: -0.52, fRy: 0.1, gx: -0.06, gy: 0.98, wa: 12, twist: -0.62, cape: 0.8 });
    } else {
      // 单手 / 双持
      const D = o => pose(I, Object.assign(dual ? { ox: 0.28, oy: 0.98, wa2: 22 } : {}, o));
      c.light1 = [[0, I], [0.7, D({ gx: -0.02, gy: 1.42, wa: 150, twist: -0.55, lean: 0.0, hx: -0.04 })], [1, D({ gx: 0.46, gy: 1.08, wa: 2, twist: 0.25, lean: 0.25, hx: 0.08, fLx: 0.42 })], [2, D({ gx: 0.36, gy: 0.94, wa: -45, twist: 0.42, lean: 0.28, hx: 0.08, fLx: 0.42 })], [3, I]];
      if (dual) {
        // 双持：第二击由左手出
        c.light2 = [[0, D({ gx: 0.36, gy: 0.94, wa: -45, twist: 0.42, lean: 0.28 })], [0.7, D({ gx: 0.25, gy: 0.95, wa: -30, ox: -0.06, oy: 1.4, wa2: 150, twist: 0.45, lean: 0.05 })], [1, D({ gx: 0.2, gy: 1.0, wa: -10, ox: 0.5, oy: 1.08, wa2: 0, twist: -0.45, lean: 0.27, fLx: 0.44 })], [2, D({ gx: 0.2, gy: 1.0, wa: 10, ox: 0.4, oy: 0.95, wa2: -42, twist: -0.55, lean: 0.28, fLx: 0.44 })], [3, I]];
        c.light3 = [[0, I], [0.7, D({ gx: 0.0, gy: 1.2, wa: 8, ox: -0.02, oy: 1.1, wa2: 6, hx: -0.1, lean: -0.02, twist: -0.3 })], [1, D({ gx: 0.7, gy: 1.24, wa: 4, ox: 0.66, oy: 1.1, wa2: 0, hx: 0.16, lean: 0.38, twist: 0.0, fLx: 0.62, fRx: -0.4, hy: 0.84 })], [2, D({ gx: 0.74, gy: 1.22, wa: 2, ox: 0.68, oy: 1.08, wa2: -2, hx: 0.18, lean: 0.4, fLx: 0.62, fRx: -0.4, hy: 0.84 })], [3, I]];
      } else {
        c.light2 = [[0, D({ gx: 0.36, gy: 0.94, wa: -45, twist: 0.42, lean: 0.28 })], [0.7, D({ gx: 0.32, gy: 0.84, wa: -55, twist: 0.42, lean: 0.22 })], [1, D({ gx: 0.42, gy: 1.42, wa: 78, twist: -0.3, lean: 0.02 })], [2, D({ gx: 0.22, gy: 1.54, wa: 118, twist: -0.42 })], [3, I]];
        c.light3 = [[0, D({ gx: 0.22, gy: 1.5, wa: 110, twist: -0.4 })], [0.7, D({ gx: 0.0, gy: 1.2, wa: 8, hx: -0.1, lean: -0.02, twist: -0.6 })], [1, D({ gx: 0.72, gy: 1.22, wa: 3, hx: 0.16, lean: 0.38, twist: 0.1, fLx: 0.62, fRx: -0.4, hy: 0.84 })], [2, D({ gx: 0.75, gy: 1.2, wa: 1, hx: 0.18, lean: 0.4, twist: 0.12, fLx: 0.62, fRx: -0.4, hy: 0.84 })], [3, I]];
      }
      c.charge = D({ gx: -0.2, gy: 1.68, wa: 135, ox: dual ? -0.25 : -0.12, oy: dual ? 1.5 : 1.62, oz: -0.1, wa2: 150, lean: -0.1, hy: 0.85, twist: -0.42, fLx: 0.4, fRx: -0.4 });
      c.heavy = [[0, c.charge], [1, D({ gx: 0.48, gy: 0.98, wa: -32, ox: dual ? 0.46 : 0.42, oy: dual ? 0.9 : 1.0, oz: -0.06, wa2: -40, lean: 0.42, hy: 0.78, fLx: 0.56, fRx: -0.42, twist: 0, hx: 0.08 })], [2, D({ gx: 0.44, gy: 0.86, wa: -52, ox: 0.4, oy: 0.88, oz: -0.06, wa2: -55, lean: 0.44, hy: 0.76, fLx: 0.56, fRx: -0.42, hx: 0.1 })], [3, I]];
      c.guard = D(dual ? { gx: 0.3, gy: 1.26, wa: 116, ox: 0.3, oy: 1.26, wa2: 64, twist: -0.1, hy: 0.86, lean: -0.02 } : { gx: 0.3, gy: 1.3, wa: 102, ox: 0.3, oy: 1.42, oz: -0.05, twist: -0.12, hy: 0.86, lean: -0.02 });
      c.jump = D({ hy: 0.96, lean: 0.05, fLx: 0.22, fLy: 0.42, fRx: -0.12, fRy: 0.3, gx: 0.15, gy: 1.4, wa: 90 });
      c.air = [[0, c.jump], [0.6, pose(c.jump, { gx: -0.06, gy: 1.52, wa: 145, lean: -0.1 })], [1, pose(c.jump, { gx: 0.42, gy: 0.95, wa: -40, lean: 0.35 })], [2, pose(c.jump, { gx: 0.38, gy: 0.88, wa: -50, lean: 0.32 })], [3, c.jump]];
      c.power = D({ gx: -0.1, gy: 1.7, wa: 120, ox: 0.25, oy: 1.25, wa2: 40, twist: -0.6, lean: -0.12, hy: 0.86, head: -0.18, fLx: 0.42, fRx: -0.42, cape: 0.6 });
      c.victory = [[0, I], [0.35, D({ gx: 0.25, gy: 1.4, wa: 160, twist: -0.25 })], [0.7, D({ gx: 0.25, gy: 1.86, wa: 86, ox: 0.06, oy: 1.0, lean: -0.12, head: -0.2, hy: 0.93 })], [1.6, D({ gx: 0.26, gy: 1.88, wa: 88, ox: 0.06, oy: 1.0, lean: -0.13, head: -0.18, hy: 0.93 })]];
      c.defeat = [[0, I], [0.5, D({ hy: 0.55, lean: 0.4, head: 0.36, fLx: 0.36, fLy: 0.08, fRx: -0.34, fRy: 0.05, gx: 0.36, gy: 0.62, wa: -80, ox: 0.2, oy: 0.8, twist: -0.1 })]];
      c.dash = D({ lean: 0.42, hy: 0.84, fLx: 0.5, fLy: 0.12, fRx: -0.52, fRy: 0.1, gx: 0.1, gy: 1.0, wa: 170, twist: -0.4, cape: 0.8 });
    }
    c.idle = I;
    c.land = pose(I, { hy: 0.76, lean: 0.25 });
    c.guardstun = pose(c.guard, { hx: -0.07, lean: -0.12, head: -0.1 });
    c.hitA = pose(I, { hx: -0.08, lean: -0.32, head: -0.32, gx: I[PI_.gx] - 0.1, gy: I[PI_.gy] + 0.05, wa: I[PI_.wa] + 20, twist: -0.25, hy: 0.88, cape: 0.3 });
    c.hitB = pose(I, { lean: 0.38, head: 0.32, hy: 0.84, gx: I[PI_.gx] + 0.05, gy: I[PI_.gy] - 0.12, wa: I[PI_.wa] - 20 });
    c.guardbreak = pose(I, { lean: -0.38, head: -0.36, gx: -0.1, gy: 1.38, wa: 120, ox: 0.0, oy: 1.3, hx: -0.12, fLx: 0.14, hy: 0.88 });
    c.knock = pose(I, { lean: -0.45, head: -0.4, gx: -0.25, gy: 1.42, wa: 150, ox: 0.1, oy: 1.45, fLx: 0.38, fLy: 0.4, fRx: 0.05, fRy: 0.3, cape: 0.8 });
    c.down = pose(I, { fall: 1, lean: -0.1, head: -0.15, gx: 0.05, gy: 1.42, wa: 165, ox: 0.25, oy: 1.4, fLx: 0.32, fLy: 0.12, fRx: 0.08, fRy: 0.16, hy: 0.86, twist: -0.3 });
    c.getup = [[0, c.down], [0.18, pose(I, { fall: 0.45, hy: 0.62, lean: 0.55, head: 0.2, fLx: 0.35, fRx: -0.25 })], [0.42, I]];
    // 受击方向（DESIGN-V3 §3）：打头 → 仰头后折；打躯干 → 弓身；从背后挨打 → 向前扑
    c.hitBack = pose(I, { hx: 0.1, lean: 0.55, head: 0.42, hy: 0.84, gx: I[PI_.gx] + 0.12, gy: I[PI_.gy] - 0.16, wa: I[PI_.wa] - 30, twist: -0.1, cape: 0.7 });
    // 格开（时间轴为秒）：架势 → 兵器外撩迎击（窗口内保持）；弹刀 → 反击起势；被格开 → 兵器被震飞到肩后、后仰踉跄；落空 → 前倾收势不及
    const pole = style === 'pole';
    const Q = o => pose(I, Object.assign(dual ? { ox: 0.3, oy: 1.12, wa2: 40 } : {}, o));
    const PAR = pole ? Q({ gx: 0.44, gy: 1.32, gz: 0.1, wa: 64, twist: -0.02, lean: 0.14, hy: 0.85, head: 0.04, fLx: 0.42, fRx: -0.42 })
      : dual ? Q({ gx: 0.44, gy: 1.36, wa: 104, ox: 0.46, oy: 1.3, wa2: 66, twist: -0.02, lean: 0.12, hy: 0.85, fLx: 0.42, fRx: -0.42 })
        : Q({ gx: 0.46, gy: 1.4, wa: 96, ox: 0.34, oy: 1.28, oz: -0.04, twist: -0.02, lean: 0.12, hy: 0.85, fLx: 0.42, fRx: -0.42 });
    c.parry = [[0, c.guard], [0.05, PAR], [0.3, pose(PAR, { lean: 0.16, gy: PAR[PI_.gy] - 0.03 })]];
    const RIP = pose(PAR, { gx: PAR[PI_.gx] + 0.06, gy: PAR[PI_.gy] + 0.2, wa: PAR[PI_.wa] + 42, twist: 0.18, lean: 0.06, hy: 0.88, cape: 0.4 });
    c.parryok = [[0, RIP], [PARRY_RIPOSTE, pose(RIP, { wa: RIP[PI_.wa] - 18, lean: 0.2, twist: 0.02 })]];
    const STG = Q({ hx: -0.13, hy: 0.86, lean: -0.44, head: -0.32, twist: -0.8, gx: -0.24, gy: 1.6, wa: pole ? 152 : 165, ox: dual ? -0.05 : 0.12, oy: dual ? 1.5 : 1.26, wa2: 150,
      fLx: 0.14, fLy: 0.14, fRx: -0.5, fRy: 0.08, cape: 0.6 });
    c.parried = [[0, pose(STG, { lean: -0.3, head: -0.2 })], [0.1, STG], [0.4, pose(STG, { lean: -0.36, fLy: 0.08, hy: 0.84 })], [PARRY_STAGGER, pose(I, { lean: -0.05 })]];
    const OVR = Q({ hx: 0.12, hy: 0.8, lean: 0.48, head: 0.16, twist: 0.12, gx: 0.56, gy: 0.98, wa: pole ? -18 : -30, ox: dual ? 0.46 : 0.2, oy: dual ? 0.96 : 1.0, wa2: -28,
      fLx: 0.56, fRx: -0.44 });
    c.parrywhiff = [[0, PAR], [0.1, OVR], [0.28, pose(OVR, { lean: 0.38, hy: 0.82 })], [PARRY_WHIFF, I]];
    c.backstep = Q({ hx: -0.08, hy: 0.88, lean: -0.24, head: -0.04, fLx: 0.42, fLy: 0.2, fRx: -0.18, fRy: 0.12, gx: pole ? 0.12 : 0.24, gy: 1.2, wa: pole ? 52 : 80, twist: -0.4, cape: 0.6 });
    // 绝技（秒）：蓄势定格 → 突进 → 四连斩
    const L1 = c.light1[2][1], L2 = c.light2[2][1], L3 = c.light3[2][1], H = c.heavy[1][1];
    const t0 = SPECIAL_FREEZE + 0.1, h = MOVES.special.hits;
    c.special = [[0, I], [0.25, c.power], [SPECIAL_FREEZE, c.power], [SPECIAL_FREEZE + 0.06, c.dash], [t0 + h[0] - 0.03, c.light1[1][1]], [t0 + h[0], L1],
      [t0 + h[1] - 0.06, c.light2[1][1]], [t0 + h[1], L2], [t0 + h[2] - 0.06, c.light3[1][1]], [t0 + h[2], L3], [t0 + h[3] - 0.1, c.charge], [t0 + h[3], H],
      [t0 + h[3] + 0.2, c.heavy[2][1]], [t0 + MOVES.special.active + MOVES.special.recovery, I]];
    c.intro = [[0, I], [0.25, pose(I, { wa: I[PI_.wa] + 180, gy: I[PI_.gy] + 0.3, twist: I[PI_.twist] + 0.3 })], [0.5, pose(I, { wa: I[PI_.wa] + 360, gy: I[PI_.gy] + 0.1 })], [0.85, c.guard], [1.3, I]];
    // 弓将绝技「连珠箭」：插刀于地 → 侧身开弓 → 三连射 → 满弓重箭 → 收弓拔刀（g* = 拉弦的右手，o* = 持弓的左手）
    const B0 = { twist: -1.05, lean: 0.03, hy: 0.86, head: 0.02, fLx: 0.44, fLy: 0.08, fRx: -0.42, fRy: 0.08, oz: -0.1, gz: 0.12, cape: 0.3 };
    const DRAW = pose(I, Object.assign({}, B0, { gx: -0.02, gy: 1.47, ox: 0.6, oy: 1.46 }));
    const FULL = pose(I, Object.assign({}, B0, { gx: -0.1, gy: 1.5, ox: 0.62, oy: 1.5, lean: -0.06, hy: 0.84, head: -0.06, cape: 0.6 }));
    const REL = pose(I, Object.assign({}, B0, { gx: -0.16, gy: 1.52, gz: 0.2, ox: 0.62, oy: 1.47 }));
    const NOCK = pose(I, Object.assign({}, B0, { gx: 0.28, gy: 1.36, ox: 0.58, oy: 1.44 }));
    const RAISE = pose(I, Object.assign({}, B0, { gx: 0.2, gy: 1.62, ox: 0.44, oy: 1.72, twist: -0.8, lean: -0.08, head: -0.14, cape: 0.6 }));
    const bk = [[0, I], [0.22, RAISE], [0.45, NOCK], [SPECIAL_FREEZE, DRAW]];
    for (let i = 0; i < h.length; i++) {
      const th = t0 + h[i], last = i === h.length - 1;
      if (i > 0) { bk.push([t0 + h[i - 1] + 0.05, NOCK]); bk.push([th - (last ? 0.04 : 0.02), last ? FULL : DRAW]); }
      else bk.push([th - 0.02, DRAW]);
      bk.push([th + 0.02, REL]);
    }
    bk.push([t0 + h[h.length - 1] + 0.3, REL], [t0 + MOVES.special.active + MOVES.special.recovery, I]);
    c.bowSpecial = bk;
    return c;
  }
  const CLIPS = {};
  function clipsFor(style) { return CLIPS[style] || (CLIPS[style] = makeClips(style)); }

  // 片段采样：相邻关键帧间用平滑插值
  function sampleKeys(keys, t, out) {
    if (t <= keys[0][0]) { out.set(keys[0][1]); return out; }
    for (let i = 1; i < keys.length; i++) {
      if (t <= keys[i][0]) {
        const a = keys[i - 1], b = keys[i];
        let u = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
        u = u * u * (3 - 2 * u);
        const A = a[1], B = b[1];
        for (let j = 0; j < out.length; j++) out[j] = A[j] + (B[j] - A[j]) * u;
        return out;
      }
    }
    out.set(keys[keys.length - 1][1]);
    return out;
  }
  // 出招时间 → 相位（0..3）。hold：起手前先定住的时长（满蓄重击举刀亮刃的一顿），之后按原节奏劈下
  function phaseOf(mv, t, hold) {
    if (hold > 0) { if (t < hold) return 0; t -= hold; }
    if (t < mv.startup) return t / mv.startup;
    if (t < mv.startup + mv.active) return 1 + (t - mv.startup) / mv.active;
    return Math.min(3, 2 + (t - mv.startup - mv.active) / mv.recovery);
  }
  // 第四版的出招状态在画面上借用已有片段（COMBAT-V4 §13.1 的临时映射，新片段落地前；见报告的片段清单）：
  //   连段步按招式谱的动作变体（variantClip：l_cut / l_jab light1、l_rise / l_pommel light2、m_* light3、h_* heavy、f_* heavy）；
  //   单出 L M（没有招式谱数据时的连段步）按 mv.clip —— L 步 light2、M 步与单出 M light3、单出 L 与 L 起手 light1、H 步 heavy；
  //   ↓J / ↓K light1、↓L light2（下半身取落地的蹲姿）；跃劈 heavy（起手按实际秒数，举刀停一顿）；重击 heavy（随蓄力）。
  //   迟滞的重步：规则时钟停走，画面自然停在举刀处。返回 { clip, mv, hold, low } 或 null（非出招状态）
  const LOW_POSE = { lower: 'jump', lowerT: 0.72 };
  // 招式谱每一式的动作变体（SG.Combos：steps[i].variant / finisher.variant）→ 新片段落地前借用的片段（§13.1 的替代表；
  // 终结技 f_* = 「绝技的前 0.6 秒」，即绝技开头的举刀重劈 heavy）。变体本身有片段（FIG_SWING 里有）时直接用
  // 打击感修订：l_jab l_pommel m_diag m_spin m_bash h_rise h_sweep h_lunge f_cleave f_launch f_pierce f_flurry 已有自己的片段（figure.js
  // 的 varClip，FIG_SWING 里登记），直接用；l_cut = light1、l_rise = light2、m_thrust = light3、h_over = heavy 本来就是这四个动作；
  // f_grab 借 f_cleave、f_shot 借 f_pierce。没有新片段的旧 figure.js：退回原来的四个片段（STANDIN_OLD）
  const VARIANT_STANDIN = { l_cut: 'light1', l_rise: 'light2', m_thrust: 'light3', h_over: 'heavy', f_grab: 'f_cleave', f_shot: 'f_pierce' };
  const STANDIN_OLD = { l: 'light1', m: 'light3', h: 'heavy', f: 'heavy', l_pommel: 'light2' };
  function variantClip(f) {
    const ce = f.combo8, i = f.strIdx;
    if (!ce || !f.strOn || !(i >= 0 && i <= FIN_I)) return '';
    const vr = i === FIN_I ? ce.finisher && ce.finisher.variant : ce.steps && ce.steps[i] && ce.steps[i].variant;
    if (!vr) return '';
    if (vr in FIG_SWING) return vr;
    return VARIANT_STANDIN[vr] || (vr.charAt(0) === 'f' ? 'heavy' : '');
  }
  // 片段没量过（旧 figure.js 没有这个片段）时的替代
  function oldClip(clip) { return clip in MOVES && clip in FIG_SWING ? clip : STANDIN_OLD[clip] || STANDIN_OLD[clip.charAt(0)] || 'heavy'; }
  function viewMove(f) {
    const st = f.state;
    if (st === 'str' && f.mv) {
      let clip = variantClip(f) || f.mv.clip;
      if (clip === 'special' || !(clip in FIG_SWING)) clip = f.mv.type === 'L' ? 'light3' : 'heavy';
      return { clip, mv: f.mv, hold: 0, low: false };
    }
    if (st === 'cL' || st === 'cM' || st === 'cH') return { clip: MOVES[st].clip, mv: MOVES[st], hold: 0, low: true };
    if (st === 'ovh') return { clip: 'heavy', mv: MOVES.ovh, hold: Math.max(0, suOf(f) - MOVES.ovh.startup), low: false };
    if (st === 'heavy') return { clip: 'heavy', mv: MOVES.heavy, hold: Math.max(0, heavySU(f.charge, f.spd) - MOVES.heavy.startup), low: false };
    // 武技（第五版）：有判定的几式按招式数据播片段；闪身带斩的，闪的那一段另摆姿势（见 FigWarrior.pick 的 'skill'）
    if (st === 'skill' && f.skill && f.mv && !f.mv.noHit) {
      const d = f.skill, mv = f.mv;
      if (d.kind === 'evade') { const evT = d.ev * f.spd; return f.t < evT ? null : { clip: mv.clip, mv, hold: evT, low: false }; }
      return { clip: mv.clip, mv, hold: Math.max(0, suOf(f) - mv.startup), low: d.kind === 'sweep' && !!d.low };
    }
    return null;
  }

  // 两段 IK：S（根）→ T（末端），返回中间关节 E（膝 / 肘）；hint 为弯曲方向
  const _ik = {};
  function ikInit() {
    if (_ik.d) return;
    for (const k of ['d', 'p', 'x', 'y', 'z', 'e', 't', 'h']) _ik[k] = new THREE.Vector3();
    _ik.m = new THREE.Matrix4();
  }
  function solveIK(S, T, l1, l2, hint, outE, outT) {
    const d = _ik.d.subVectors(T, S);
    let len = d.length();
    const maxL = (l1 + l2) * 0.999, minL = Math.abs(l1 - l2) + 0.02;
    if (len < 1e-5) { d.set(0, -1, 0); len = 1e-5; }
    const L = M.clamp(len, minL, maxL);
    d.multiplyScalar(1 / len);
    outT.copy(S).addScaledVector(d, L);
    const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L);
    const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const p = _ik.p.copy(hint).addScaledVector(d, -hint.dot(d));
    if (p.lengthSq() < 1e-8) p.set(0, 0, 1);
    p.normalize();
    outE.copy(S).addScaledVector(d, x).addScaledVector(p, h);
  }
  // 让骨骼的局部 −y 指向 from → to，局部 +x 尽量朝前
  function orient(obj, from, to) {
    const y = _ik.y.subVectors(from, to);
    if (y.lengthSq() < 1e-10) y.set(0, 1, 0);
    y.normalize();
    const x = _ik.x.set(y.y, -y.x, 0);
    if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
    x.addScaledVector(y, -x.dot(y)).normalize();
    const z = _ik.z.crossVectors(x, y);
    _ik.m.makeBasis(x, y, z);
    obj.quaternion.setFromRotationMatrix(_ik.m);
    obj.position.copy(from);
  }

  // ============================================================ 视图：武将（动画） --
  // 材质跨场次复用（不随单挑释放；几何体与贴图每场释放）
  const MAT = { f: [null, null], env: null, trail: null };
  function fighterMat(i) {
    if (!MAT.f[i]) MAT.f[i] = SG.Gfx.newLowPoly();
    MAT.f[i].flash = 0; MAT.f[i].emission = 0;
    return MAT.f[i];
  }
  function envMat() { if (!MAT.env) MAT.env = SG.Gfx.newLowPoly(); return MAT.env; }

  const BLEND = { idle: 0.14, walk: 0.12, guard: 0.06, guardstun: 0.03, hitstun: 0.035, knockdown: 0.07, down: 0.1, getup: 0.08, victory: 0.2, defeat: 0.2, charge: 0.1, dash: 0.06, jump: 0.08, land: 0.04,
    parry: 0.025, parryok: 0.02, parried: 0.02, parrywhiff: 0.05, backstep: 0.05, skill: 0.05, lock: 0.06 };

  class Warrior {
    constructor(f, team) {
      ikInit();
      this.f = f;
      this.look = f.look;
      this.style = f.wpn.style;
      this.clips = clipsFor(this.style);
      this.idlePose = this.style === 'pole' ? IDLE_POLE : IDLE_ONE;
      this.mat = fighterMat(f.idx);
      this.geos = [];
      const bk = this.look.bulk;
      this.bk = bk;
      this.root = new THREE.Group();
      this.root.name = 'Duelist_' + (f.gen && f.gen.name);
      this.body = new THREE.Group();
      this.root.add(this.body);
      this.body.rotation.order = 'YZX';
      this.body.scale.setScalar(this.look.height);
      const parts = buildParts(this.look, team, f.war);
      this.m = {};
      const mk = (name, parent) => {
        const pb = parts[name];
        if (!pb || pb.empty) return null;
        const g = pb.geo(); this.geos.push(g);
        const o = new THREE.Mesh(g, this.mat);
        o.castShadow = true; o.receiveShadow = false;
        (parent || this.body).add(o);
        this.m[name] = o;
        return o;
      };
      for (const n of ['pelvis', 'upperR', 'foreR', 'upperL', 'foreL', 'thighR', 'shinR', 'thighL', 'shinL', 'footR', 'footL']) mk(n);
      this.torso = new THREE.Group(); this.torso.rotation.order = 'YZX'; this.body.add(this.torso); mk('torso', this.torso);
      this.head = new THREE.Group(); this.head.position.set(0.01, 0.53, 0); this.torso.add(this.head); mk('head', this.head);
      if (parts.cape1) {
        this.cape1 = new THREE.Group(); this.cape1.position.set(-0.14 * bk, 0.47, 0); this.torso.add(this.cape1); mk('cape1', this.cape1);
        this.cape2 = new THREE.Group(); this.cape2.position.set(-0.015, -0.5, 0); this.cape1.add(this.cape2); mk('cape2', this.cape2);
      }
      const w = buildWeapon(this.look.weapon, this.look);
      const mkW = () => {
        const grp = new THREE.Group(); grp.rotation.order = 'YZX';
        const g = w.pb.geo(); this.geos.push(g);
        const o = new THREE.Mesh(g, this.mat); o.castShadow = true;
        grp.add(o); this.body.add(grp);
        return grp;
      };
      this.wpn = mkW();
      if (this.style === 'dual') this.wpn2 = mkW();
      if (this.look.shield && this.style === 'one') {
        const sg = buildShield(this.look.shield, team).geo(); this.geos.push(sg);
        this.shield = new THREE.Mesh(sg, this.mat); this.shield.castShadow = true; this.shield.rotation.order = 'YZX';
        this.body.add(this.shield);
      }
      this.tipLen = w.tip; this.bladeLen = w.len;
      // 弓将：背弓 + 手持弓（弦为折线，满弓时随右手拉开）+ 搭在弦上的箭
      this.mats = [];
      this.bowK = 0;
      if (parts.backbow) mk('backbow', this.torso);
      if (this.look.bow) {
        const g = buildBow().geo(); this.geos.push(g);
        this.handBow = new THREE.Mesh(g, this.mat); this.handBow.castShadow = true; this.handBow.visible = false;
        this.body.add(this.handBow);
        const sg = new THREE.BufferGeometry();
        sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
        this.geos.push(sg);
        const sm = new THREE.LineBasicMaterial({ color: 0xf0e8d0 }); this.mats.push(sm);
        this.bowString = new THREE.Line(sg, sm); this.bowString.frustumCulled = false; this.bowString.visible = false;
        this.body.add(this.bowString);
        const ag = buildArrow(false).geo(); this.geos.push(ag);
        this.nocked = new THREE.Mesh(ag, this.mat); this.nocked.visible = false; this.nocked.rotation.order = 'YZX';
        this.body.add(this.nocked);
        this.handL = new THREE.Vector3(); this.handR = new THREE.Vector3();
      }
      this.cur = pose(this.idlePose); this.from = pose(this.idlePose); this.tgt = pose(this.idlePose);
      this.key = ''; this.blend = 1; this.blendDur = 0.1;
      this.walkPhase = 0; this.time = f.idx * 1.7; this.capeA = -0.1; this.capeV = 0; this.cape2A = 0;
      this.flash = 0; this.flashColor = new THREE.Color(1, 1, 1);
      this.parryCol = new THREE.Color('#bfe6ff'); this.ctrCol = new THREE.Color('#ffc850');
      this.ctr = 0;        // 反击窗口剩余（由画面每帧写入，用于金光）
      this.intro = -1;     // ≥0：开场亮相动画计时
      this.V = { S: new THREE.Vector3(), T: new THREE.Vector3(), E: new THREE.Vector3(), O: new THREE.Vector3(), H: new THREE.Vector3(), hint: new THREE.Vector3(), d: new THREE.Vector3(), tmp: new THREE.Vector3() };
      this.tipW = [new THREE.Vector3(), new THREE.Vector3()];
      this.baseW = [new THREE.Vector3(), new THREE.Vector3()];
      this.chestW = new THREE.Vector3();
      // 解算后的关节（身体局部坐标，每帧由 apply() 写入）——第二阶段 js/figure.js 的骨架可直接按此驱动：
      //   位置：pelvis 骨盆 · neck 颈根 · shoulder/elbow/hand R/L · hip/knee/ankle R/L；
      //   旋转：pelvisYaw / torsoYaw / torsoLean / headYaw / headPitch（弧度）；兵器握点与朝向见 this.wpn / this.wpn2 / this.shield
      const v3 = () => new THREE.Vector3();
      this.J = { pelvis: v3(), neck: v3(), shoulderR: v3(), elbowR: v3(), handR: v3(), shoulderL: v3(), elbowL: v3(), handL: v3(),
        hipR: v3(), kneeR: v3(), ankleR: v3(), hipL: v3(), kneeL: v3(), ankleL: v3(), pelvisYaw: 0, torsoYaw: 0, torsoLean: 0, headYaw: 0, headPitch: 0 };
      this.apply(this.cur);
    }

    // 根据逻辑状态选片段并采样（返回目标姿势与混合时长）
    sample(dt) {
      const f = this.f, c = this.clips, out = this.tgt;
      let key = f.state + ':' + f.seq, dur = BLEND[f.state] !== undefined ? BLEND[f.state] : 0.05;
      const vw = viewMove(f);
      if (this.intro >= 0) { key = 'intro'; sampleKeys(c.intro, this.intro, out); dur = 0.1; }
      else if (vw) { sampleKeys(c[vw.clip] || c[oldClip(vw.clip)] || c.heavy, phaseOf(vw.mv, f.t, vw.hold), out); }
      else if (f.state === 'crouch') out.set(c.guard);
      else if (f.state === 'air' || f.state === 'airM' || f.state === 'airH') sampleKeys(c.air || c.heavy, phaseOf(MOVES[f.state], f.t, 0), out);
      else switch (f.state) {
        case 'special': sampleKeys(f.bow ? c.bowSpecial : c.special, f.t, out); break;
        case 'charge': out.set(c.charge); break;
        case 'guard': out.set(c.guard); break;
        case 'guardstun': out.set(c.guardstun); break;
        case 'guardbreak': out.set(c.guardbreak); break;
        case 'hitstun': out.set(f.hitBack ? c.hitBack : f.hitH === 'high' ? c.hitA : c.hitB); break;
        case 'parry': sampleKeys(c.parry, f.t, out); break;
        case 'parryok': sampleKeys(c.parryok, f.t, out); break;
        case 'parried': sampleKeys(c.parried, f.t * PARRY_STAGGER / Math.max(0.1, f.stun), out); break;
        case 'parrywhiff': sampleKeys(c.parrywhiff, f.t * PARRY_WHIFF / Math.max(0.1, f.whiffT || PARRY_WHIFF), out); break;
        case 'backstep': out.set(c.backstep); break;
        case 'skill': if (f.skill && (f.skill.kind === 'roar' || f.skill.kind === 'buff')) sampleKeys(c.victory, f.t, out); else out.set(c.backstep); break;
        case 'lock': out.set(c.guard); break;
        case 'knockdown': out.set(c.knock); out[PI_.fall] = Math.min(0.9, f.t * 2.4); break;
        case 'down': out.set(c.down); out[PI_.fall] = 1; break;
        case 'getup': sampleKeys(c.getup, f.t, out); break;
        case 'dash': out.set(c.dash); break;
        case 'jump': {
          out.set(c.jump);
          const k = M.clamp01((2 - f.vy) / 8);            // 下落时腿伸直准备落地
          out[PI_.fLy] -= k * 0.26; out[PI_.fRy] -= k * 0.14; out[PI_.fLx] += k * 0.05;
          break;
        }
        case 'land': out.set(c.land); break;
        case 'victory': sampleKeys(c.victory, f.t, out); break;
        case 'defeat': if (f.ko) { out.set(c.down); out[PI_.fall] = 1; } else sampleKeys(c.defeat, f.t, out); break;
        case 'walk': out.set(this.idlePose); key = 'walk'; break;
        default: out.set(this.idlePose); key = 'idle'; break;
      }
      if (key !== this.key) {
        this.from.set(this.cur);
        this.blend = 0;
        this.blendDur = dur;
        this.key = key;
      }
      return out;
    }

    update(dt, frozen) {
      const f = this.f, P = this.cur;
      this.time += dt;
      if (this.intro >= 0) this.intro += dt;
      const tgt = this.sample(dt);
      if (!frozen) this.blend += dt;
      const w = this.blendDur > 0 ? M.clamp01(this.blend / this.blendDur) : 1;
      const k = w * w * (3 - 2 * w);
      for (let i = 0; i < P.length; i++) P[i] = this.from[i] + (tgt[i] - this.from[i]) * k;
      const st = f.state;
      // 程序化叠加：呼吸、步伐、蓄力颤动、受击抖动
      if (st === 'idle' || st === 'guard' || st === 'walk' || st === 'charge') {
        const b = Math.sin(this.time * 2.3);
        P[PI_.hy] += b * 0.012; P[PI_.lean] += Math.sin(this.time * 2.3 + 0.6) * 0.015;
        P[PI_.gy] += b * 0.01; P[PI_.wa] += Math.sin(this.time * 1.25) * 2.2;
      }
      if (st === 'walk') {
        const v = f.vx * f.face;
        this.walkPhase += v * dt * (Math.PI * 2 / 1.0);
        const s = Math.sin(this.walkPhase), c = Math.cos(this.walkPhase);
        P[PI_.fLx] += s * 0.2; P[PI_.fLy] += Math.max(0, c) * 0.11;
        P[PI_.fRx] -= s * 0.2; P[PI_.fRy] += Math.max(0, -c) * 0.11;
        P[PI_.hy] -= Math.abs(s) * 0.025; P[PI_.lean] += v * 0.03; P[PI_.cape] += Math.abs(v) * 0.12;
      }
      if (st === 'charge') {
        const q = f.charge, n = this.time * 61;
        P[PI_.gx] += Math.sin(n) * 0.012 * q; P[PI_.gy] += Math.cos(n * 1.3) * 0.012 * q; P[PI_.hy] -= q * 0.04;
      }
      // 重击举刀的一顿：兵器再往上提一点、身子后仰蓄势（看得出「要劈下来了」）
      const hold = st === 'heavy' ? heavySU(f.charge, f.spd) - MOVES.heavy.startup : 0;
      if (hold > 0 && f.t < hold) { const u = f.t / hold; P[PI_.gy] += 0.06 * u; P[PI_.lean] -= 0.06 * u; P[PI_.hy] -= 0.03 * u; }
      if (st === 'hitstun' && f.t < 0.12) P[PI_.hx] += Math.sin(f.t * 120) * 0.025 * (1 - f.t / 0.12);
      if (st === 'parried') {   // 被震开：手臂发麻的抖动、脚下不稳
        const k = Math.max(0, 1 - f.t / Math.max(0.1, f.stun));
        P[PI_.gx] += Math.sin(f.t * 70) * 0.02 * k; P[PI_.gy] += Math.cos(f.t * 55) * 0.02 * k; P[PI_.hx] += Math.sin(f.t * 9) * 0.025 * k;
      }
      if (st === 'dash' || st === 'backstep') P[PI_.cape] += 0.4;
      // 弓将绝技期间：刀插在地上，弓在手中
      const sp = MOVES.special;
      this.bowK = f.bow && st === 'special' && f.t > 0.14 && f.t < sp.startup + sp.active + sp.recovery - 0.22 ? 1 : 0;
      this.apply(P);
      if (this.handBow) this.updateBow();
      // 位置与朝向
      this.root.position.set(f.x, f.y + P[PI_.fall] * 0.12, 0);
      this.root.scale.x = f.face;
      this.body.rotation.y = -TURN * (1 - P[PI_.fall] * 0.7);
      this.body.rotation.z = P[PI_.fall] * 1.5;
      // 披风：弹簧追随
      const tgtA = -0.1 - Math.abs(f.vx) * 0.06 - P[PI_.cape] * 0.55 - (f.y > 0 ? Math.min(0.5, Math.abs(f.vy) * 0.05) : 0);
      this.capeV += ((tgtA - this.capeA) * 60 - this.capeV * 9) * dt;
      this.capeA += this.capeV * dt;
      if (this.capeA < -1.15) { this.capeA = -1.15; if (this.capeV < 0) this.capeV = 0; }   // 披风最多扬到身后近水平
      else if (this.capeA > 0.35) { this.capeA = 0.35; if (this.capeV > 0) this.capeV = 0; }
      if (this.cape1) {
        this.cape1.rotation.z = P[PI_.lean] + this.capeA + Math.sin(this.time * 5.3) * 0.03;
        this.cape2.rotation.z = this.capeA * 0.6 + Math.sin(this.time * 6.1 + 1) * 0.06 * (1 + Math.abs(f.vx) * 0.3);
      }
      // 受击闪光 / 蓄力发光 / 格开架势的冷光 / 反击窗口的金光
      if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 7);
      let fl = this.flash;
      if (st === 'parry' && f.t <= f.parryW) { fl = Math.max(fl, 0.32 * (1 - f.t / f.parryW) + 0.08); this.mat.flashColor = this.parryCol; }
      else if (this.ctr > 0) { fl = Math.max(fl, 0.14 + 0.1 * Math.sin(this.time * 26)); this.mat.flashColor = this.ctrCol; }
      else if (this.flash > 0) this.mat.flashColor = this.flashColor;
      this.mat.flash = fl;
      let em = 0;
      if (st === 'charge') em = f.charge * 0.25 + (f.charge >= 1 ? 0.12 * (0.5 + 0.5 * Math.sin(this.time * 30)) : 0);
      else if (hold > 0 && f.t < hold + MOVES.heavy.startup) em = 0.2 + 0.25 * f.charge;
      else if (st === 'special' && f.t < SPECIAL_FREEZE + 0.1) em = 0.3 + 0.1 * Math.sin(this.time * 25);
      else if (f.rage >= 100) em = 0.06 + 0.05 * Math.sin(this.time * 8);
      this.mat.emission = em;
      // 世界坐标（刀光拖尾与特效用）
      this.root.updateMatrixWorld(true);
      this.wpn.localToWorld(this.tipW[0].set(0, this.tipLen, 0));
      this.wpn.localToWorld(this.baseW[0].set(0, this.tipLen - this.bladeLen, 0));
      if (this.wpn2) {
        this.wpn2.localToWorld(this.tipW[1].set(0, this.tipLen, 0));
        this.wpn2.localToWorld(this.baseW[1].set(0, this.tipLen - this.bladeLen, 0));
      }
      this.torso.localToWorld(this.chestW.set(0.05, 0.3, 0));
    }

    flashHit(col, k) { this.flash = k || 0.85; this.flashColor.set(col || '#ffffff'); this.mat.flashColor = this.flashColor; }

    // 手持弓、弓弦与搭箭（身体局部坐标）
    updateBow() {
      const on = this.bowK > 0;
      this.handBow.visible = this.bowString.visible = on;
      if (this.m.backbow) this.m.backbow.visible = !on;
      if (!on) { this.nocked.visible = false; return; }
      const L = this.handL, R = this.handR;
      this.handBow.position.copy(L);
      this.handBow.rotation.set(0, 0, 0);
      const tx = L.x + BOW.tipX, ty0 = L.y + BOW.tipY, ty1 = L.y - BOW.tipY;
      // 右手在弓后方、与握把同高附近时视为拉弦
      const drawn = R.x < L.x - 0.12 && Math.abs(R.y - L.y) < 0.28;
      const nx = drawn ? R.x : tx, ny = drawn ? R.y : L.y, nz = drawn ? R.z : L.z;
      const a = this.bowString.geometry.attributes.position;
      a.setXYZ(0, tx, ty0, L.z); a.setXYZ(1, nx, ny, nz); a.setXYZ(2, tx, ty1, L.z);
      a.needsUpdate = true;
      this.nocked.visible = drawn;
      if (drawn) {
        this.nocked.position.set(nx, ny, nz);
        const dx = L.x + 0.1 - nx, dy = L.y - ny, dz = L.z - nz;
        this.nocked.rotation.set(0, Math.atan2(-dz, dx), Math.atan2(dy, Math.hypot(dx, dz)));
      }
    }

    // 把姿势向量应用到各部件（身体局部坐标 + IK）
    apply(P) {
      const V = this.V, bk = this.bk, m = this.m;
      const hx = P[PI_.hx], hy = P[PI_.hy], tw = P[PI_.twist];
      if (m.pelvis) { m.pelvis.position.set(hx, hy, 0); m.pelvis.rotation.set(0, tw * 0.35, 0); }
      this.torso.position.set(hx, hy + 0.04, 0);
      this.torso.rotation.set(0, tw, -P[PI_.lean]);
      this.head.rotation.set(0, -tw * 0.35, -P[PI_.head] + P[PI_.lean] * 0.35);
      this.torso.updateMatrix();
      const J = this.J;
      J.pelvis.set(hx, hy, 0); J.neck.set(0.01, 0.53, 0).applyMatrix4(this.torso.matrix);
      J.pelvisYaw = tw * 0.35; J.torsoYaw = tw; J.torsoLean = P[PI_.lean]; J.headYaw = -tw * 0.35; J.headPitch = -P[PI_.head] + P[PI_.lean] * 0.35;
      // 兵器
      const wa = P[PI_.wa] * M.deg2rad, wy = P[PI_.wy] * M.deg2rad;
      const G = V.T.set(P[PI_.gx], P[PI_.gy], P[PI_.gz]);
      if (this.bowK) {
        // 插刀于地：长兵器刃朝上、短兵器刃朝下
        const pole = this.style === 'pole';
        this.wpn.position.set(0.34, pole ? 0.63 : 0.9, 0.36);
        this.wpn.rotation.set(0, 0.2, (pole ? 94 : -86) * M.deg2rad - Math.PI / 2);
      } else {
        this.wpn.position.copy(G);
        this.wpn.rotation.set(0, wy, wa - Math.PI / 2);
      }
      // 左手目标
      const O = V.O;
      if (this.style === 'pole' && !this.bowK) {
        const dir = V.d.set(Math.cos(wa) * Math.cos(wy), Math.sin(wa), -Math.cos(wa) * Math.sin(wy));
        const SL = V.S.set(0, 0.47, -0.22 * bk).applyMatrix4(this.torso.matrix);
        const reach = (LEN.upper + LEN.fore) * 0.97;
        let best = 0.12;
        for (let s = 0.46; s >= 0.12; s -= 0.04) {
          O.copy(G).addScaledVector(dir, s);
          if (O.distanceTo(SL) <= reach) { best = s; break; }
        }
        O.copy(G).addScaledVector(dir, best);
      } else O.set(P[PI_.ox], P[PI_.oy], P[PI_.oz]);
      if (this.wpn2) {
        this.wpn2.position.copy(O);
        this.wpn2.rotation.set(0, 0, P[PI_.wa2] * M.deg2rad - Math.PI / 2);
      }
      if (this.shield) {   // 盾挂在左手前方，盾面朝前并略转向镜头
        this.shield.position.set(O.x + 0.07, O.y - 0.02, O.z + 0.02);
        this.shield.rotation.set(0, -0.5 + tw * 0.4, -P[PI_.lean] * 0.4);
      }
      // 手臂 IK
      for (const sd of [1, -1]) {
        const S = V.S.set(0, 0.47, sd * 0.22 * bk).applyMatrix4(this.torso.matrix);
        const tgt = sd > 0 ? G : O;
        V.hint.set(-0.35, -1, sd * 0.55);
        solveIK(S, tgt, LEN.upper, LEN.fore, V.hint, V.E, V.H);
        const up = m[sd > 0 ? 'upperR' : 'upperL'], fo = m[sd > 0 ? 'foreR' : 'foreL'];
        if (up) orient(up, S, V.E);
        if (fo) orient(fo, V.E, V.H);
        const k = sd > 0 ? 'R' : 'L';
        J['shoulder' + k].copy(S); J['elbow' + k].copy(V.E); J['hand' + k].copy(V.H);
        if (this.handL) (sd > 0 ? this.handR : this.handL).copy(V.H);
      }
      // 腿 IK
      for (const sd of [1, -1]) {
        const Hp = V.S.set(hx, hy - 0.06, sd * 0.1 * bk);
        const F = V.tmp.set(sd > 0 ? P[PI_.fRx] : P[PI_.fLx], sd > 0 ? P[PI_.fRy] : P[PI_.fLy], sd * 0.13 * bk);
        V.hint.set(1, 0, sd * 0.15);
        solveIK(Hp, F, LEN.thigh, LEN.shin, V.hint, V.E, V.H);
        const th = m[sd > 0 ? 'thighR' : 'thighL'], sn = m[sd > 0 ? 'shinR' : 'shinL'], ft = m[sd > 0 ? 'footR' : 'footL'];
        if (th) orient(th, Hp, V.E);
        if (sn) orient(sn, V.E, V.H);
        const k = sd > 0 ? 'R' : 'L';
        J['hip' + k].copy(Hp); J['knee' + k].copy(V.E); J['ankle' + k].copy(V.H);
        if (ft) { ft.position.copy(V.H); ft.rotation.set(0, 0, -Math.max(0, (V.H.y - 0.1) * 0.8)); }
      }
    }

    dispose() {
      for (const g of this.geos) g.dispose();
      for (const m of this.mats) m.dispose();
      this.geos.length = 0; this.mats.length = 0;
      if (this.root.parent) this.root.parent.remove(this.root);
      this.mat.flash = 0; this.mat.emission = 0;
    }
  }

  // ============================================================ 视图：武将（第三版 · js/figure.js 高精度模型） --
  // 每名武将 = SG.Figure.general(…, { lod: 'high' })（平滑蒙皮网格、按头像外貌生成的面部、层叠衣甲、披风、专属兵器）。
  // 动作取 figure.js 的程序化片段（idle / walk / light1–3 / heavy / block / parry / hit / hitB / knockdown / down / getup /
  // guardbreak / victory / defeat / jump / dash / bowDraw / bowShoot …），由单挑自己的时钟与状态机驱动：
  //   出招按 MOVES 的 起手 / 判定 / 收招 三段映射到片段时间，判定开始的一刻 = 片段里兵器尖端伸得最远（「打到」）的一刻；
  //   状态切换时按骨骼四元数交叉淡化（BLEND 表的时长），任何姿势之间都不跳变。
  // 兵器长度对齐规则判定距离（weaponInfo）：构建时逐片段测量尖端在单挑画面里的前伸距离，按 武将.reach × reachK 缩放兵器
  //（长兵 0.9–1.15 倍，短兵 1–1.5 倍，真三国无双式的大兵器），仍够不到的部分由出招时的前冲步补足（按与对手的实际距离，
  // 只冲到刃口刚好碰到对手为止；起手期间按包络确定性地迈步，判定开始的一帧必定到位）。对手比兵器全伸更近时，
  // 「打到」的一刻改取挥击段里尖端第一次越过对手中线的时刻（contactT），定格时长兵不会整片穿出对手背后。受击闪光、格开架势的冷光、反击窗口的金光、蓄力 / 绝技的发光都叠加在人物自己的材质副本上
  //（fig.setTint：自发光）。
  const FIG_WEAPON = { guandao: 'guandao', snake: 'snake', ji: 'halberd', spear: 'spear', poleblade: 'poleblade', axe: 'axe', bigblade: 'bigblade',
    sword: 'jian', dao: 'dao', shortji: 'dao', mace: 'mace', twinsword: 'swords', twinji: 'twinji', twindao: 'twindao',
    gladius: 'gladius', lance: 'lance', handaxe: 'handaxe', tachi: 'tachi' };
  // 西方 / 草原 / 南亚文化的「长剑」用 spatha 造型
  const FIG_SPATHA = new Set(['roman', 'celt', 'german', 'persia', 'arab', 'kushan', 'sarmatian', 'africa', 'moor']);
  const FIG_SHIELD = { wood: 'wa', round: 'round', scutum: 'scutum', oval: 'oval', pai: 'pai', rattan: 'rattan', long: 'long', hide: 'hide' };
  // 兵器：规则的兵器种类决定流派与判定距离；名将若有同流派的专属兵器（青龙偃月刀、方天画戟、涯角枪……）则用专属造型。
  // 规则的「短戟」是单手兵器：figure.js 没有单支短戟，一般武将用单手环首刀造型（流派一致）；
  // 唯一的例外是 太史慈 的专属「双短戟」（figure.js 的 sig 兵器，双持造型，规则仍按单手计时与判定）
  function figWeaponOf(look, gen) {
    const F = SG.Figure, want = (WEAPONS[look.weapon] || WEAPONS.sword).style;
    let w = FIG_WEAPON[look.weapon] || 'jian';
    if (w === 'jian' && FIG_SPATHA.has(look.culture)) w = 'spatha';
    if (w === 'jian' && look.culture === 'india') w = 'khanda';   // 天竺的长剑是坎达剑
    try {
      const fl = F.lookOf(gen, { culture: look.culture });
      const sig = fl && fl.sig && fl.sig.weapon;
      const def = sig && F.weapons.find(x => x.id === sig);
      if (def && (def.style === want || (want === 'one' && def.style === 'dual' && look.weapon === 'shortji'))) w = sig;
    } catch (e) { /* 用缺省 */ }
    return w;
  }
  // 出招片段的挥击段 [挥起, 劈到]（figure.js 关键帧时刻）；判定开始的一刻在这一段里取尖端前伸最远处
  const FIG_SWING = { light1: [0.08, 0.2], light2: [0.08, 0.21], light3: [0.12, 0.26], heavy: [0.42, 0.56],
    // 连段的动作变体（figure.js varClip）：[蓄势到位的时刻, 挥击结束的时刻]
    l_jab: [0.07, 0.16], l_pommel: [0.08, 0.18], m_diag: [0.11, 0.23], m_spin: [0.18, 0.27], m_bash: [0.1, 0.22],
    h_rise: [0.14, 0.27], h_sweep: [0.14, 0.28], h_lunge: [0.15, 0.27],
    f_cleave: [0.12, 0.26], f_launch: [0.12, 0.26], f_pierce: [0.12, 0.25], f_flurry: [0.18, 0.28] };
  const BASE_CLIPS = ['light1', 'light2', 'light3', 'heavy'];
  const FIG_S0 = { heavy: 0.42 };                              // 起手从片段的这一刻开始（重击的举刀在蓄力状态里播）
  const FIG_SAMP0 = { heavy: 0.42, m_spin: 0.18, f_flurry: 0.18 };   // 「打到」的时刻从这里往后找（回旋 / 乱舞的前半段兵器先过一次身前）
  // 变体片段的起手节奏：[蓄势到位的相位, 开始挥出的相位]——到位后停一拍再猛地挥出（预备 → 出击）；重步的停顿盖住「迟滞」定住的那一刻
  const VAR_WARP = { L: [0.45, 0.5], M: [0.42, 0.58], H: [0.4, 0.74] };
  // 走路不滑步：figure.js 的程序化步态让大腿按正弦摆，着地脚相对身体于是两头慢、中间快；身体却是匀速走的，脚就在地上前后各蹭六七厘米。
  // 这里把步态相位改成让那个正弦走三角波（腿匀速前后摆，摆到头立刻换向 = 落脚 / 蹬地），着地脚就钉在地上。u：按路程算的周期数；
  // GAIT_K = 改多少（1 = 全改；留一点正弦，屈膝抬脚不至于太突然）。只换相位，不动 figure.js 的步态
  const GAIT_K = 0.8;
  function gaitT(u) {
    let x = u - Math.floor(u);
    if (x >= 0.75) x -= 1;                                   // [-0.25, 0.75)：前半（到 0.25）正弦上升，后半下降
    const lin = x * Math.PI * 2;
    const tri = x <= 0.25 ? Math.asin(M.clamp(4 * x, -1, 1)) : Math.PI - Math.asin(M.clamp(2 - 4 * x, -1, 1));
    const t = (lin + (tri - lin) * GAIT_K) / (Math.PI * 2);
    return t - Math.floor(t);
  }
  const FIG_SEC = new Set(['cape1', 'cape2', 'cape3', 'plume1', 'plume2', 'hair1']);   // 弹簧随动的骨（不参与交叉淡化）
  // 前冲步的上限：一般兵器 ≤ 0.55 米；短兵（日耳曼战斧等）按需放宽到 0.9 米，保证判定距离处刃口真的够到
  const FIG_LUNGE_MAX = 0.55, FIG_LUNGE_CAP = 0.9;
  // 兵器种类 → 命中的火花与声音：edge 刃（刀剑戟斧）/ pierce 枪矛 / blunt 钝器（骨朵、棍、杖、杵）/ fan 羽扇
  const WPN_KIND = { snake: 'pierce', spear: 'pierce', lance: 'pierce', mace: 'blunt', club: 'blunt', staff: 'blunt', vajra: 'blunt', fan: 'fan' };
  function wpnKind(f) { const w = f.wpn; if (!w.kind) { let k = 'edge'; for (const id in WEAPONS) if (WEAPONS[id] === w) { k = WPN_KIND[id] || 'edge'; break; } w.kind = k; } return w.kind; }
  const TRAIL_PH0 = 0.42, TRAIL_PH1 = 2.12;   // 刀光的相位区间（phaseOf：0–1 起手、1–2 判定、2–3 收招）
  const FIG_BITE = 0.04;           // 近身时「打到」的姿势：尖端刚越过对手身体中线这么多（米）
  let FIG_HEAD_DEPTH = null;
  function figHeadDepth() {
    if (FIG_HEAD_DEPTH) return FIG_HEAD_DEPTH;
    const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    // 阴影渲染每帧把物体材质的 map 抄到深度材质上；这里锁成 null（深度不需要贴图，也就不会引用面部贴图）
    Object.defineProperty(m, 'map', { get: () => null, set: () => {}, configurable: true });
    m.name = 'SG.Duel.headDepth';
    return (FIG_HEAD_DEPTH = m);
  }
  const lerpU = (a, b, t) => a + (b - a) * t;
  const ease2 = t => t * t * (3 - 2 * t);

  class FigWarrior {
    constructor(f, team) {
      const F = SG.Figure;
      this.f = f;
      this.look = f.look;
      this.style = f.wpn.style;
      this.figWeapon = figWeaponOf(f.look, f.gen);
      const wdef = F.weapons.find(x => x.id === this.figWeapon);
      const shield = this.style === 'one' && f.look.shield && (!wdef || wdef.style === 'one') ? (FIG_SHIELD[f.look.shield] || 'round') : false;
      const fig = this.fig = F.general(f.gen, { culture: f.look.culture, color: team, lod: 'high', weapon: this.figWeapon, shield });
      this.fstyle = fig.style;
      fig.setTint('#000000', 0);                       // 先建立人物自己的材质副本（闪光不影响同色的另一人）
      // 头部的阴影用不带贴图的深度材质：three.js 的共用深度材质会记住面部贴图，单挑结束释放贴图后，
      // 下一场的阴影渲染可能把这张已释放的贴图重新上传（每场泄漏一张 512² 贴图）
      if (fig.head) fig.head.customDepthMaterial = figHeadDepth();
      this.root = new THREE.Group();
      this.root.name = 'Duelist_' + (f.gen && f.gen.name);
      this.root.add(fig.root);
      fig.root.rotation.y = Math.PI / 2 - TURN;        // 面朝 +Z 的模型 → 面向对手并向镜头侧转 3/4
      this.bones = fig.skeleton.bones;
      this.snapQ = this.bones.map(b => b.quaternion.clone());
      this.snapP = this.bones.map(b => b.position.clone());
      this.blendMask = this.bones.map(b => !FIG_SEC.has(b.name));
      this._q = new THREE.Quaternion();
      this._v = new THREE.Vector3(); this._v2 = new THREE.Vector3();
      this.key = ''; this.blend = 1; this.blendDur = 0.1;
      this.walkPhase = 0; this.time = f.idx * 1.7; this.lungeX = 0; this.turn = TURN;
      this.flash = 0; this.flashColor = new THREE.Color(1, 1, 1);
      this.parryCol = new THREE.Color('#bfe6ff'); this.ctrCol = new THREE.Color('#ffc850'); this.emCol = new THREE.Color('#ffcf8a');
      this.tint = new THREE.Color(); this._tc = new THREE.Color();
      this.ctr = 0; this.intro = -1;
      this.tipW = [new THREE.Vector3(), new THREE.Vector3()];
      this.baseW = [new THREE.Vector3(), new THREE.Vector3()];
      this.chestW = new THREE.Vector3();
      this.wpn2 = fig.weaponMesh2 || null;
      this.extra = [];                                 // 自建的网格（插地的兵器、弓弦、搭箭），dispose 时释放
      this.calibrate();
      // 弓将（黄忠、夏侯渊）：绝技时换弓连射，主兵器插在身旁地上
      this.bowOn = false;
      if (f.bow) this.buildBowKit(team);
      this.opp = null;
      // 打击感（只是画面）：定格中的受击抖动（真实时间）、被打退的一小段位移（定格结束后弹回）、受击姿势的轻重
      this.shakeA = 0; this.shakeT = 0; this.recoil = 0; this.hitBig = false; this.hitLow = false; this.swingPh = -1; this.swingFrom = TRAIL_PH0;
      // 单挑专用的片段（figure.js：对峙、受击四种、开场亮相、连段变体）在不在；两人的对峙错开半拍，不齐步晃
      this.hasVar = !!fig.clipInfo('duelIdle');
      this.idleClip = this.hasVar ? 'duelIdle' : 'idle';
      if (f.idx === 1) this.time = 0.73;
      this.update(0, false);
    }

    // 兵器长度与判定距离对齐（见本节说明）
    calibrate() {
      const fig = this.fig, f = this.f, v = this._v;
      fig.root.updateMatrixWorld(true);
      const tipX = (mesh, tip) => { if (!mesh) return -9; v.fromArray(tip).applyMatrix4(mesh.matrixWorld); return v.x; };
      const cal = {};
      const wi = fig.weaponInfo || { tip: [0, 1, 0] };
      const ms = [fig.weaponMesh, fig.weaponMesh2], g = this._v2;
      // 基本四招 + 本人招式谱用到的变体（每人至多五种；没用到的不量）
      const clips = BASE_CLIPS.slice(), ce = f.combo8;
      if (ce) for (let i = 0; i < NSTEP; i++) {
        const vr = i === FIN_I ? ce.finisher && ce.finisher.variant : ce.steps && ce.steps[i] && ce.steps[i].variant;
        const c = vr ? (vr in FIG_SWING ? vr : VARIANT_STANDIN[vr]) : '';
        if (c && clips.indexOf(c) < 0 && fig.clipInfo(c)) clips.push(c);
      }
      // 武技用到的片段（第五版）
      for (const sk of f.skills || []) { const c = sk.def.mv && sk.def.mv.clip; if (c && c in FIG_SWING && clips.indexOf(c) < 0 && fig.clipInfo(c)) clips.push(c); }
      const reachK = clip => MOVES[clip] ? MOVES[clip].reachK : (STEP[clip.charAt(0) === 'f' ? 'F' + (f.seqStr.charAt(FIN_I) || 'H') : clip.charAt(0).toUpperCase()] || STEP.M).reachK;
      for (const clip of clips) {
        const sw = FIG_SWING[clip], info = fig.clipInfo(clip) || { dur: 0.6 };
        let best = -9, bt = sw[1], gx = 0;
        const samp = [];                               // 起手到挥击段逐帧：[t, 尖端 x, y, 握点 x, y]×两件兵器（未缩放）
        for (let t = FIG_SAMP0[clip] || 0; t <= sw[1] + 1e-6; t += 0.005) {
          fig.setPose(clip, t);
          fig.root.updateMatrixWorld(true);
          const a = tipX(fig.weaponMesh, wi.tip), b = tipX(fig.weaponMesh2, wi.tip);
          const m = a >= b ? fig.weaponMesh : fig.weaponMesh2, x = Math.max(a, b);
          if (t >= sw[0] - 1e-6 && x > best + 1e-4) { best = x; bt = t; gx = m ? v.setFromMatrixPosition(m.matrixWorld).x : 0; }
          const row = [t];
          for (const mm of ms) {
            if (!mm) { row.push(-9, 9, 0, 0); continue; }
            v.fromArray(wi.tip).applyMatrix4(mm.matrixWorld); g.setFromMatrixPosition(mm.matrixWorld);
            row.push(v.x, v.y, g.x, g.y);
          }
          samp.push(row);
        }
        cal[clip] = { tc: bt, te: Math.max(sw[1], bt + 0.02), dur: info.dur, tip: best, grip: gx, target: f.reach * reachK(clip), samp, tw: sw[0], varc: !(clip in MOVES) };
      }
      // 兵器缩放：使各招的尖端前伸接近判定距离（取平均，限制在合理范围）——只按基本四招定（兵器大小不随招式谱变）
      let sum = 0, n = 0;
      for (const k of BASE_CLIPS) { const c = cal[k], arm = c.tip - c.grip; if (arm > 0.15) { sum += (c.target - c.grip) / arm; n++; } }
      // 长兵 0.9–1.15 倍；短兵 1 倍起，上限按兵器本身长短（短剑可放大到 1.5 倍，长剑 1.3 倍：真三国无双式的大兵器）
      const pole = this.fstyle === 'pole', len = (fig.weaponInfo && fig.weaponInfo.len) || 0.9;
      const s = M.clamp(n ? sum / n : 1, pole ? 0.9 : 1, pole ? 1.15 : M.clamp(1.12 / len, 1.3, 1.5));
      this.wScale = s;
      for (const m of [fig.weaponMesh, fig.weaponMesh2]) if (m) m.scale.setScalar(s);
      // 前冲上限：短兵放大到上限仍不够长时，按需放宽（最多 FIG_LUNGE_CAP）
      let need = 0;
      for (const k in cal) { const c = cal[k]; need = Math.max(need, c.target - (c.grip + (c.tip - c.grip) * s)); }
      const lmax = this.lungeMax = M.clamp(need, FIG_LUNGE_MAX, FIG_LUNGE_CAP);
      for (const k in cal) {
        const c = cal[k];
        c.tip = c.grip + (c.tip - c.grip) * s;
        c.lunge = M.clamp(c.target - c.tip, 0, lmax);   // 判定距离处仍够不到的部分：出招时前冲补足
        // 逐帧尖端前伸（缩放后，只留到最远处为止），供近身时找「刚好打到」的一刻
        const n = c.samp.findIndex(r => r[0] >= c.tc - 1e-6) + 1 || c.samp.length;
        const T = new Float32Array(n), X = new Float32Array(n), Y = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          const r = c.samp[i];
          T[i] = r[0];
          let bx = -9, by = 9;
          for (let k2 = 0; k2 < 2; k2++) {
            const o = 1 + k2 * 4, x = r[o + 2] + (r[o] - r[o + 2]) * s, y = r[o + 3] + (r[o + 1] - r[o + 3]) * s;
            if (r[o] > -8 && x > bx) { bx = x; by = y; }
          }
          X[i] = bx; Y[i] = by;
        }
        c.samp = { n, T, X, Y };
      }
      cal.air = Object.assign({}, cal.heavy, { target: f.reach * MOVES.air.reachK });
      cal.air.lunge = M.clamp(cal.air.target - cal.heavy.tip, 0, lmax);
      this.cal = cal;
      // 步幅：走路时一只脚相对身体从最前摆到最后的距离（沿行进方向）。身体走完两倍这么远正好一个步态周期，着地脚才不在地上蹭（见 gaitT）
      let gl = 0;
      const fb = fig.bones && fig.bones.footL;
      if (fb) {
        fig.setPose('idle', 0, { lower: 'walk', lowerT: 0.25 }); fig.root.updateMatrixWorld(true); g.setFromMatrixPosition(fb.matrixWorld);
        fig.setPose('idle', 0, { lower: 'walk', lowerT: 0.75 }); fig.root.updateMatrixWorld(true); v.setFromMatrixPosition(fb.matrixWorld);
        gl = Math.hypot(g.x - v.x, g.z - v.z) * Math.cos(TURN) * 2;
      }
      this.gaitLen = gl > 0.5 ? M.clamp(gl, 0.9, 1.7) : 1.25;
      fig.setPose('idle', 0);
    }

    // 弓与弦（绝技「连珠箭」）
    buildBowKit(team) {
      const F = SG.Figure, fig = this.fig;
      this.bowName = this.f.gen && this.f.gen.name === '黄忠' ? 'huangbow' : 'bow';
      // 插在地上的主兵器（独立网格）
      const pw = F.weapon(this.figWeapon, { color: team });
      pw.visible = false; pw.scale.setScalar(this.wScale);
      this.root.add(pw); this.planted = pw; this.extra.push(pw);
      // 拉开的弓弦（折线，世界坐标随弓与右手）与搭在弦上的箭
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
      const sm = new THREE.LineBasicMaterial({ color: 0xf0e8d0, fog: true });
      this.bowString = new THREE.Line(sg, sm); this.bowString.frustumCulled = false; this.bowString.visible = false;
      this.extra.push(this.bowString);
      const ag = arrowGeometry(false);
      this.nocked = new THREE.Mesh(ag, envMat()); this.nocked.visible = false; this.nocked.castShadow = true;
      this.extra.push({ geometry: ag, parent: null, isGeo: true });
    }
    setBow(on) {
      if (on === this.bowOn || !this.planted) return;
      this.bowOn = on;
      const fig = this.fig;
      fig.setWeapon(on ? this.bowName : this.figWeapon);
      if (!on) for (const m of [fig.weaponMesh, fig.weaponMesh2]) if (m) m.scale.setScalar(this.wScale);
      this.planted.visible = on;
      if (on) {
        // 长兵刃朝上斜插、短兵插地（在身后偏镜头一侧，不挡住开弓）
        const pole = this.fstyle === 'pole', p = this.planted;
        p.position.set(-0.42, pole ? -0.25 : -0.18, 0.22);
        p.rotation.set(pole ? 0.12 : Math.PI - 0.12, 0, pole ? -0.16 : 0.16);
      }
      // 弓弦与箭放在场景根下（世界坐标）
      const scene = this.root.parent;
      if (scene && this.bowString.parent !== scene) { scene.add(this.bowString); scene.add(this.nocked); }
      this.bowString.visible = this.nocked.visible = false;
    }
    updateBowString() {
      if (!this.bowOn) return;
      const fig = this.fig, wi = fig.weaponInfo, m = fig.weaponMesh;
      if (!m || !wi.nockTop) return;
      m.updateWorldMatrix(true, false);
      const top = this._v.fromArray(wi.nockTop).applyMatrix4(m.matrixWorld), bot = this._v2.fromArray(wi.nockBot).applyMatrix4(m.matrixWorld);
      const a = this.bowString.geometry.attributes.position;
      const hand = fig.sockets.gripR; hand.updateWorldMatrix(true, false);
      const H = TMP.hb || (TMP.hb = new THREE.Vector3()); H.setFromMatrixPosition(hand.matrixWorld);
      const mid = TMP.hm || (TMP.hm = new THREE.Vector3()); mid.addVectors(top, bot).multiplyScalar(0.5);
      // 右手离弓把足够远且与弓同高附近 → 视为拉弦
      const drawn = H.distanceTo(mid) > 0.2 && H.distanceTo(mid) < 0.95;
      const N = drawn ? H : mid;
      a.setXYZ(0, top.x, top.y, top.z); a.setXYZ(1, N.x, N.y, N.z); a.setXYZ(2, bot.x, bot.y, bot.z);
      a.needsUpdate = true;
      this.bowString.visible = true;
      this.nocked.visible = drawn;
      if (drawn) {
        this.nocked.position.copy(H);
        const d = TMP.hd || (TMP.hd = new THREE.Vector3()); d.subVectors(mid, H).normalize();
        this.nocked.quaternion.setFromUnitVectors(TMP.hx || (TMP.hx = new THREE.Vector3(1, 0, 0)), d);
      }
    }

    // 弓将绝技：插刀 → 开弓 → 四连射 → 收弓
    bowSpecialPose(t) {
      const sp = MOVES.special, t0 = sp.startup, h = sp.hits, end = sp.startup + sp.active + sp.recovery;
      this.setBow(t > 0.14 && t < end - 0.22);
      if (t <= 0.14) return ['idle', this.time, 'bs0'];
      if (!this.bowOn) return ['idle', this.time, 'bs9'];
      if (t < t0 + h[0]) return ['bowDraw', Math.min(0.8, (t - 0.14) / (t0 + h[0] - 0.2) * 0.8), 'bs1'];
      for (let i = 0; i < h.length; i++) {
        const T = t0 + h[i], next = i + 1 < h.length ? t0 + h[i + 1] : end;
        if (t < T + 0.06) return ['bowShoot', (t - T) / 0.06 * 0.08, 'bsS' + i];
        if (t < next && i + 1 < h.length) return ['bowDraw', 0.35 + 0.45 * M.clamp01((t - T - 0.06) / Math.max(0.04, next - T - 0.08)), 'bsD' + i];
      }
      return ['bowShoot', 0.08 + Math.min(0.42, (t - t0 - h[h.length - 1] - 0.06) * 1.2), 'bsE'];
    }

    // 近身时的「打到」时刻：对手比兵器全伸的距离近时，取起手 / 挥击段里尖端（在头顶以下）向前越过对手中线的一刻，
    // 定格（打击停顿）时刃口停在对手身上，而不是整片穿出对手背后；够不到中线时仍取全伸的一刻（远处由前冲补足）
    contactT(c) {
      const o = this.opp, S = c.samp;
      if (!o || !S || S.n < 2) return c.tc;
      const want = (o.x - this.f.x) * this.f.face + FIG_BITE;
      if (want >= c.tip - 0.06) return c.tc;
      // 向前挥出时尖端由近及远越过 want 的一刻（长兵架势里尖端本就在前方，先收后刺，取刺出时的那次越过）
      // 变体片段只在蓄势到位之后找（收向蓄势的那一段兵器也会扫过身前，那不是出击）
      const from = c.varc ? c.tw - 1e-6 : -1;
      for (let i = 1; i < S.n; i++) {
        if (S.T[i - 1] < from) continue;
        if (S.X[i] >= want && S.X[i - 1] < want && S.Y[i] <= 2.0) return lerpU(S.T[i - 1], S.T[i], (want - S.X[i - 1]) / (S.X[i] - S.X[i - 1]));
      }
      return c.tc;
    }

    // 近战绝技：蓄势亮相（高举兵器）→ 突进 → 轻一 / 轻二 / 轻三 / 重击 四连斩（每段的「打到」与规则的命中时刻对齐）
    specialPose(t) {
      const sp = MOVES.special, t0 = sp.startup, h = sp.hits, C = this.cal;
      if (t < SPECIAL_FREEZE) return ['heavy', Math.min(0.42, t / 0.3 * 0.42), 'sp0', null, 0];
      const seq = [['light1', 0], ['light2', 0], ['light3', 0], ['heavy', 0.2]];
      let prev = SPECIAL_FREEZE;
      for (let i = 0; i < h.length; i++) {
        const T = t0 + h[i], [clip, s0] = seq[i], c = C[clip];
        if (t < T) {
          // 提前一帧到达「打到」的姿势：命中时进入下一段（交叉淡化在打击停顿中不推进），定格的正是这一帧
          const u = M.clamp01((t - prev) / Math.max(0.03, T - prev - 1 / 60));
          return [clip, lerpU(s0, this.contactT(c), u), 'sp' + (i + 1), i === 0 ? { lower: 'dash', lowerT: t } : null, i === 0 ? ease2(M.clamp01((u - 0.2) / 0.8)) : 1, c];
        }
        prev = T;
      }
      const c = C.heavy, end = t0 + sp.active + sp.recovery;
      const u = M.clamp01((t - prev) / Math.max(0.05, end - prev));
      return ['heavy', lerpU(c.tc, c.dur, u), 'sp5', null, 1 - u, c];
    }

    // 状态 → [片段, 片段时间, 键, setPose 选项, 前冲包络 0..1, 出招的测量值 cal]
    pick() {
      const f = this.f, C = this.cal, mv = MOVES[f.state];
      let clip = 'idle', t = this.time, key = f.state + ':' + f.seq;
      if (this.intro >= 0) {
        const it = this.intro;
        // 开场亮相：扬起兵器、平指对手、收回对峙（duelIntro）；旧 figure.js 没有时沿用「举兵器 → 架势」
        if (this.hasVar) { if (it < 1.0) { clip = 'duelIntro'; t = it; key = 'in0'; } else { clip = this.idleClip; key = 'idle'; } }
        else if (it < 0.55) { clip = 'victory'; t = it / 0.55 * 0.7; key = 'in0'; }
        else if (it < 0.95) { clip = 'block'; t = it; key = 'in1'; }
        else { clip = 'idle'; key = 'idle'; }
        return [clip, t, key, null, 0];
      }
      if (f.state === 'special') return f.bow ? this.bowSpecialPose(f.t).concat([null, 0]) : this.specialPose(f.t);
      const vw = viewMove(f);
      if (vw) {
        const mv = vw.mv;
        clip = C[vw.clip] ? vw.clip : oldClip(vw.clip);
        const c = C[clip];
        const hold = vw.hold;
        const ph = phaseOf(mv, f.t, hold);
        this.swingPh = ph; this.swingFrom = TRAIL_PH0;
        const s0 = FIG_S0[clip] || 0;
        // 「打到」的片段时刻：起手期间按与对手的距离逐帧取（连续变化），进入判定后锁定（打击停顿时姿势不跳）
        if (ph < 1 || this.tcKey !== key) { this.tcKey = key; this.tcHit = this.contactT(c); }
        const tc = this.tcHit;
        // 判定段先贴住「打到」的姿势再加速挥过（命中多在判定开始的一两帧，挥击末段极快，线性推进会在定格前就挥过头）
        if (ph >= 1) t = ph < 2 ? lerpU(tc, c.te, (ph - 1) * (ph - 1)) : lerpU(c.te, c.dur, ease2(ph - 2));
        else if (!(clip in MOVES)) {
          // 变体片段：先到蓄势的姿势（预备），停一拍，再猛地挥出——轮廓最清楚的两帧（蓄势、打到）各自站得住
          const wp = VAR_WARP[mv.type] || VAR_WARP.M, tw = Math.min(c.tw, tc - 0.02);
          t = ph < wp[0] ? tw * (1 - (1 - ph / wp[0]) * (1 - ph / wp[0])) : ph < wp[1] ? tw + (tc - tw) * 0.08 * (ph - wp[0]) / (wp[1] - wp[0]) : lerpU(tw + (tc - tw) * 0.08, tc, Math.pow((ph - wp[1]) / (1 - wp[1]), 1.6));
          this.swingFrom = wp[1];
        } else if (clip === 'heavy' && f.state === 'str') {
          // 连段里的重步（借 heavy 片段）：举刀处多停一会儿再劈（迟滞定住时停在举刀处，而不是劈到一半）
          const b = VAR_WARP.H[1];
          t = lerpU(s0, tc, ph < b ? 0.12 * ph / b : 0.12 + 0.88 * Math.pow((ph - b) / (1 - b), 1.6));
          this.swingFrom = b;
        } else t = lerpU(s0, tc, clip === 'heavy' ? ph : ease2(ph) * 0.35 + ph * 0.65);
        // 前冲包络：整个起手里迈步（重击在举刀蓄势的停顿之后才迈），判定开始时正好到位（命中定格的一帧刃口贴住对手），收招时退回
        const env = ph < 1 ? ease2(ph) : ph < 2 ? 1 : 1 - ease2(ph - 2);
        return [clip, t, key, vw.low ? LOW_POSE : null, env, c];
      }
      const jumpT = () => 0.12 + M.clamp01((JUMP_V - f.vy) / (2 * JUMP_V)) * 0.5;
      switch (f.state) {
        case 'crouch': return ['block', this.time, 'crouch', LOW_POSE, 0];
        case 'airM': case 'airH':
        case 'air': {
          const c = C.air, ph = phaseOf(MOVES[f.state], f.t, 0);
          this.swingPh = ph;
          t = ph < 1 ? lerpU(0.36, c.tc, ph) : ph < 2 ? lerpU(c.tc, c.te, (ph - 1) * (ph - 1)) : lerpU(c.te, 0.74, ph - 2);
          return ['heavy', t, key, { lower: 'jump', lowerT: jumpT() }, ph < 1 ? ph : ph < 2 ? 1 : 3 - ph, c];
        }
        case 'walk': return ['idle', this.time, 'walk', { lower: 'walk', lowerT: gaitT(this.walkPhase / (Math.PI * 2)) }, 0];
        case 'guard': return ['block', this.time, f.low ? 'guardL' : 'guard', f.low ? LOW_POSE : null, 0];
        case 'guardstun': return ['block', this.time, key, f.low ? { lower: 'jump', lowerT: 0.72, blend: { clip: 'hit', t: Math.min(0.07, f.t * 1.2), w: 0.72 } } : { blend: { clip: 'hit', t: Math.min(0.07, f.t * 1.2), w: 0.72 } }, 0];
        case 'guardbreak': return ['guardbreak', f.t < 0.08 ? f.t / 0.08 * 0.1 : 0.1 + (f.t - 0.08) / Math.max(0.1, f.stun - 0.08) * 0.5, key, null, 0];
        case 'hitstun': {
          // 打击感修订：按挨的是哪儿、轻重选受击姿势（重 → 整个人被掀开；低段 → 膝一软；高 → 后仰；其余 → 弓身）
          if (this.hasVar) clip = this.hitBig ? 'hitHeavy' : this.hitLow ? 'hitLow' : f.hitBack || f.hitH !== 'high' ? 'hitMid' : 'hitHi';
          else clip = f.hitBack || f.hitH !== 'high' ? 'hitB' : 'hit';
          t = f.t < 0.07 ? f.t : 0.07 + (f.t - 0.07) / Math.max(0.08, f.stun - 0.07) * 0.35;
          return [clip, t, key + (f.hitH || '') + (this.hitBig ? 'B' : this.hitLow ? 'L' : ''), null, 0];
        }
        case 'parry': return ['parry', f.t < 0.04 ? f.t / 0.04 * 0.06 : 0.06 + Math.min(0.02, (f.t - 0.04) * 0.12), key, null, 0];
        case 'parryok': return ['parry', 0.08 + Math.min(1, f.t / 0.06) * 0.06 + Math.max(0, f.t - 0.06) * 0.3, key, null, 0];
        case 'parrywhiff': {
          const T = f.whiffT || PARRY_WHIFF, u = f.t / T;
          t = u < 0.25 ? 0.08 + u / 0.25 * 0.06 : 0.14 + (u - 0.25) / 0.75 * 0.22;
          const w = u < 0.25 ? 1 - 0.55 * (u / 0.25) : 0.45 + 0.55 * ease2((u - 0.25) / 0.75);
          return ['parry', t, key, { blend: { clip: 'hitB', t: 0.07, w } }, 0];
        }
        case 'parried': return ['guardbreak', f.t < 0.08 ? f.t / 0.08 * 0.1 : 0.1 + (f.t - 0.08) / Math.max(0.1, f.stun - 0.08) * 0.5, key, null, 0];
        case 'backstep': return ['block', this.time, key, { lower: 'jump', lowerT: 0.1 + f.t / BACKSTEP_T * 0.62 }, 0];
        case 'skill': {
          // 武技里没有判定片段的几式：闪身（后跃 / 前冲的身法）、战吼与振奋（举兵器亮相）、射（掷出 / 放箭的一挥）
          const d = f.skill;
          if (!d) return [this.idleClip, this.time, 'idle', null, 0];
          if (d.kind === 'evade') return d.move >= 0 ? ['dash', Math.min(0.2, f.t / f.spd), key, null, 0] : ['block', this.time, key, { lower: 'jump', lowerT: 0.1 + M.clamp01(f.t / Math.max(0.05, d.ev * f.spd)) * 0.62 }, 0];
          if (d.kind === 'roar' || d.kind === 'buff') return ['victory', Math.min(0.75, f.t / f.spd * 1.8), key, null, 0];
          const c = C.light3, u = M.clamp01(f.t / Math.max(0.05, suOf(f) + 0.12));
          return ['light3', c ? lerpU(0, c.te, u) : u * 0.3, key, null, 0];
        }
        case 'lock': {
          // 拼刀：刀刃相抵，停在「打到」的那一刻（两人都往前顶，身子微颤见 update）
          const c = C.heavy;
          return ['heavy', c ? c.tc : 0.5, 'lock', null, 0.6, c];
        }
        case 'knockdown': {
          // 估计落地时间：腾空段播完「仰面倒下」（片段 0 → 0.55），落地时正好躺平
          const g = GRAV, rem = f.y > 0 || f.vy > 0 ? (f.vy + Math.sqrt(Math.max(0, f.vy * f.vy + 2 * g * Math.max(0, f.y)))) / g : 0;
          const tot = Math.max(0.2, f.t + rem);
          return ['knockdown', Math.min(0.55, f.t / tot * 0.55), key, null, 0];
        }
        case 'down': return f.ko ? ['down', 0.9 + f.t, key, null, 0] : ['knockdown', 0.55 + Math.min(0.45, f.t), key, null, 0];
        case 'getup': return ['getup', Math.min(0.8, f.t / 0.42 * 0.8), key, null, 0];
        case 'dash': return ['dash', f.t, key, null, 0];
        case 'jump': return ['jump', jumpT(), 'jump', null, 0];
        case 'land': return ['jump', Math.min(0.8, 0.66 + f.t * 1.2), key, null, 0];
        case 'charge': return ['heavy', Math.min(0.42, f.t / 0.16 * 0.42), 'charge', null, 0];
        case 'victory': return ['victory', f.t, key, null, 0];
        case 'defeat': return f.ko ? ['down', 0.9 + f.t, key, null, 0] : ['defeat', f.t, key, null, 0];
        default: return [this.idleClip, this.time, 'idle', null, 0];
      }
    }

    // dt：规则时间（定格、慢镜时为 0 或变慢）；rdt：真实时间（受击闪光与定格中的抖动按它走，定格再长也只闪两三帧）
    update(dt, frozen, rdt) {
      const f = this.f, fig = this.fig, st = f.state;
      if (rdt === undefined) rdt = dt;
      this.time += dt;
      this.swingPh = -1;
      if (this.intro >= 0) this.intro += dt;
      if (st === 'walk') this.walkPhase += f.vx * f.face * dt * (Math.PI * 2 / (this.gaitLen || 1.25));
      if (this.bowOn && st !== 'special') this.setBow(false);   // 绝技被打断 / 结束：收弓、拔回主兵器
      const [clip, t, key, opts, env, cal] = this.pick();
      const dur = BLEND[st] !== undefined ? BLEND[st] : 0.05;
      if (key !== this.key) {
        for (let i = 0; i < this.bones.length; i++) { this.snapQ[i].copy(this.bones[i].quaternion); this.snapP[i].copy(this.bones[i].position); }
        this.blend = this.key ? 0 : 1;
        this.blendDur = key.startsWith('sp') || key.startsWith('bs') ? 0.04 : dur;
        this.key = key;
      }
      fig.setPose(clip, t, opts || undefined);
      if (!frozen) this.blend += dt;
      if (this.blend < this.blendDur) {
        const w = ease2(M.clamp01(this.blend / this.blendDur)), B = this.bones, q = this._q;
        for (let i = 0; i < B.length; i++) {
          if (!this.blendMask[i]) continue;
          q.copy(B[i].quaternion);
          B[i].quaternion.slerpQuaternions(this.snapQ[i], q, w);
          B[i].position.lerpVectors(this.snapP[i], this._v.copy(B[i].position), w);
        }
      }
      // 程序化叠加：重击举刀的一顿（后仰蓄势）、蓄力颤动、受击 / 被格开的抖动
      const bn = fig.bones;
      const vw = viewMove(f), hold = vw ? vw.hold : 0;
      if (hold > 0 && f.t < hold) { const u = f.t / hold; bn.spine.rotation.x -= 0.1 * u; }
      let jx = 0, jy = 0;
      if (st === 'charge') { const q = f.charge, n = this.time * 61; jx += Math.sin(n) * 0.008 * q; jy += Math.cos(n * 1.3) * 0.006 * q; }
      if (st === 'hitstun' && f.t < 0.12) jx += Math.sin(f.t * 120) * 0.03 * (1 - f.t / 0.12);
      if (st === 'guardstun' && f.t < 0.1) jx += Math.sin(f.t * 110) * 0.02 * (1 - f.t / 0.1);
      if (st === 'parried') { const k = Math.max(0, 1 - f.t / Math.max(0.1, f.stun)); jx += Math.sin(f.t * 9) * 0.025 * k; bn.foreArmR.rotation.z += Math.sin(f.t * 70) * 0.05 * k; }
      if (st === 'lock') { jx += Math.sin(this.time * 47 + f.idx) * 0.012; bn.spine.rotation.x += 0.06; }
      if (st === 'ovh') jy += 0.25 * Math.sin(Math.PI * M.clamp01(f.t / Math.max(0.05, suOf(f) + MOVES.ovh.active)));   // 跃劈：0.25 米的小跳（只是画面，§13.1）
      // 定格中的受击抖动：挨打的一方按真实时间左右颤（约 30 赫兹，随定格衰减），出手的一方纹丝不动——一眼分得清谁打中了谁
      if (this.shakeA > 0) {
        this.shakeT += rdt;
        const k = Math.max(0, 1 - this.shakeT / 0.3);
        if (frozen && k > 0) jx += (Math.sin(this.shakeT * 190) >= 0 ? 1 : -1) * this.shakeA * k;
        else if (!frozen) this.shakeA = 0;
      }
      // 被打退的位移：命中的一帧向后错开，定格结束后随硬直弹回（规则里的击退照旧，这只是画面上的一顿）
      if (this.recoil > 0) { if (!frozen) this.recoil = Math.max(0, this.recoil - dt * (0.5 + this.recoil * 9)); jx -= this.recoil; }
      fig.update(frozen ? 0 : dt);
      this.hangCape(st, dt);
      // 前冲：只冲到刃口刚好碰到对手的身体（对手更近时少冲或不冲；够不着时最多冲到判定距离处）
      const o = this.opp;
      let want = 0;
      if (env > 0 && cal && cal.lunge > 0) {
        const dx = o ? (o.x - f.x) * f.face : cal.target + BODY * 0.5;
        want = env * M.clamp(dx - BODY * 0.5 - cal.tip, 0, cal.lunge);
      }
      // 出招中跟住包络（确定性：判定开始的一帧必定到位，打击停顿时也不落后；限速 14 米/秒防止换招时跳变）；
      // 招式被打断 / 换招时先平滑退回，等包络追上当前位置再跟住
      if (key !== this.lungeKey) { this.lungeKey = key; this.lungeLock = false; }
      if (env > 0 && want >= this.lungeX - 0.02) this.lungeLock = true;
      if (this.lungeLock && env > 0) { const mx = 14 * Math.max(dt, 1 / 60); this.lungeX += M.clamp(want - this.lungeX, -mx, mx); }
      else if (!frozen) this.lungeX += (want - this.lungeX) * (1 - Math.exp(-9 * dt));
      // 位置与朝向（root.scale.x = 朝向：两人都以握兵器的右手一侧朝向镜头）；胜利姿势时转身面向镜头亮相
      const turnTo = st === 'victory' ? 1.15 : this.intro >= 0 && this.intro < 0.6 ? 0.75 : TURN;
      this.turn += (turnTo - this.turn) * (1 - Math.exp(-(st === 'victory' ? 3 : 8) * dt));
      fig.root.rotation.y = Math.PI / 2 - this.turn;
      this.root.position.set(f.x + f.face * this.lungeX + jx * f.face, f.y + jy, 0);
      this.root.scale.x = f.face;
      // 受击闪光 / 格开架势的冷光 / 反击窗口的金光 / 蓄力与绝技的发光
      // 第三版修订：着色改为以轮廓为主的辉光（figure.js setTint），受击闪光封顶 0.6、衰减更快；反击窗口为脉动的金色轮廓
      // 打击感修订：闪光按真实时间衰减（定格时规则时间不走，原先整段定格都泡在白光里，看不见受击的姿势）——亮两三帧就退
      if (this.flash > 0) this.flash = Math.max(0, this.flash - rdt * 20);
      const T = this.tint.setRGB(0, 0, 0);
      if (this.flash > 0) T.copy(this.flashColor).multiplyScalar(Math.min(0.6, this.flash * 0.75));
      if (st === 'parry' && f.t <= f.parryW) T.add(this._tc.copy(this.parryCol).multiplyScalar(0.34 * (1 - f.t / f.parryW) + 0.1));
      else if (this.ctr > 0) T.add(this._tc.copy(this.ctrCol).multiplyScalar(0.32 + 0.22 * Math.sin(this.time * 26)));
      let em = 0;
      if (st === 'charge') em = f.charge * 0.22 + (f.charge >= 1 ? 0.1 * (0.5 + 0.5 * Math.sin(this.time * 30)) : 0);
      else if (hold > 0 && f.t < hold + MOVES.heavy.startup) em = 0.16 + 0.2 * f.charge;
      else if (st === 'special' && f.t < SPECIAL_FREEZE + 0.1) em = 0.24 + 0.08 * Math.sin(this.time * 25);
      else if (f.rage >= 100) em = 0.04 + 0.04 * Math.sin(this.time * 8);
      if (em > 0) T.add(this._tc.copy(this.emCol).multiplyScalar(em));
      fig.setTint(T, 1);
      // 世界坐标（刀光拖尾与特效用）
      this.root.updateMatrixWorld(true);
      const wi = fig.weaponInfo || { tip: [0, 1, 0], base: [0, 0.2, 0] };
      const ms = [fig.weaponMesh, fig.weaponMesh2];
      for (let k = 0; k < 2; k++) {
        const m = ms[k];
        if (!m) { if (k === 0) { this.tipW[0].set(f.x, 1.2, 0); this.baseW[0].copy(this.tipW[0]); } continue; }
        this.tipW[k].fromArray(wi.tip).applyMatrix4(m.matrixWorld);
        this.baseW[k].fromArray(wi.base || [0, 0.2, 0]).applyMatrix4(m.matrixWorld);
      }
      bn.chest.getWorldPosition(this.chestW); this.chestW.y += 0.12;
      if (this.bowOn) this.updateBowString();
    }

    flashHit(col, k) { this.flash = k || 0.85; this.flashColor.set(col || '#ffffff'); }
    // 挨了一下：amp 定格中的抖动幅度（米），back 向后错开的距离（米），big / low 选受击姿势
    hitReact(amp, back, big, low) { this.shakeA = amp * 1.4; this.shakeT = 0; this.recoil = Math.max(this.recoil, back * 1.5); this.hitBig = !!big; this.hitLow = !!low; }

    // 披风下垂：figure.js 的披风随躯干前倾一起扬起（弓身、跪地时会向后平伸成一片）。静止类姿势里限制披风偏离铅垂的角度，
    // 冲刺、突进、劈砍、腾空时放宽（披风可以飘起）
    hangCape(st, dt) {
      const bn = this.fig.bones, c1 = bn.cape1, c3 = bn.cape3;
      if (!c1 || !c3 || !this.fig._hasCape) return;
      const f = this.f, mv = MOVES[st];
      const dyn = st === 'dash' || st === 'backstep' || st === 'jump' || st === 'air' || st === 'knockdown' || st === 'special' || (mv && f.phase !== 'startup') || (st === 'walk' && Math.abs(f.vx) > 1.5);
      const want = dyn ? 0.95 : st === 'down' || st === 'getup' ? 3 : 0.42;
      this.capeMax = this.capeMax === undefined ? want : this.capeMax + (want - this.capeMax) * (1 - Math.exp(-6 * Math.max(dt, 0.016)));
      const R = this.fig.root;
      R.updateMatrixWorld(true);
      const inv = TMP.cinv || (TMP.cinv = new THREE.Matrix4());
      inv.copy(R.matrixWorld).invert();
      const a = c1.getWorldPosition(this._v).applyMatrix4(inv), b = c3.getWorldPosition(this._v2).applyMatrix4(inv);
      const ang = Math.atan2(a.z - b.z, a.y - b.y);   // 0 = 铅垂下垂，π/2 = 向后水平
      if (ang > this.capeMax) c1.rotation.x -= (ang - this.capeMax) * 0.9;
    }

    dispose() {
      if (this.root.parent) this.root.parent.remove(this.root);
      for (const e of this.extra) {
        if (e.isGeo) { e.geometry.dispose(); continue; }
        if (e.parent) e.parent.remove(e);
        if (e.userData && e.userData.dispose) e.userData.dispose();
        else if (e.geometry) e.geometry.dispose();
        if (e.material && e.material !== this.fig.mesh.material && e.isLine) e.material.dispose();
      }
      if (this.nocked && this.nocked.parent) this.nocked.parent.remove(this.nocked);
      this.extra.length = 0;
      this.fig.dispose();
    }
  }

  // 平滑的箭（杆 + 箭镞 + 尾羽），+X 为箭头方向，原点在箭尾
  function arrowGeometry(big) {
    const mb = new SG.MeshBuilder(), L = big ? 1.0 : 0.82, k = big ? 1.25 : 1;
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const shaftCol = new THREE.Color('#8a6a40'), head = new THREE.Color('#c8ced8'), fl = new THREE.Color(big ? '#d84030' : '#ece6d6');
    mb.tube([V(0, 0, 0), V(L * 0.5, 0, 0), V(L, 0, 0)], [0.007 * k, 0.007 * k, 0.007 * k], 6, shaftCol);
    mb.tube([V(L, 0, 0), V(L + 0.035 * k, 0, 0), V(L + 0.09 * k, 0, 0)], [0.012 * k, 0.016 * k, 0.001], 6, head);
    for (const a of [0, 2.09, 4.19]) {
      const y = Math.cos(a) * 0.028 * k, z = Math.sin(a) * 0.028 * k, n = V(0, Math.cos(a), Math.sin(a));
      const nn = V(0, -Math.sin(a), Math.cos(a));
      mb.triN(V(0.02, 0, 0), V(0.16 * k, 0, 0), V(0.04, y, z), nn, nn, nn, fl);
      mb.triN(V(0.16 * k, 0, 0), V(0.02, 0, 0), V(0.04, y, z), nn.clone().negate(), nn.clone().negate(), nn.clone().negate(), fl);
      void n;
    }
    return mb.toGeometry();
  }

  // ============================================================ 视图：场地 --
  // 背景随地形：平原 / 森林 / 丘陵（山地）/ 河川 / 城墙（城门、本城）
  const PALETTES = {
    plain: { top: '#1f355e', hor: '#e89a5c', low: '#5a4232', sun: '#ffcf8a', sunDir: [-0.35, 0.14, -1], fog: '#a87a5c', fogN: 30, fogF: 150, key: '#ffd9a8', keyI: 0.86, rim: '#ff8c50', rimI: 0.8, hemiS: '#8aa0c8', hemiG: '#4a3626', hemiI: 0.42,
      ground: '#5c6e32', ground2: '#7c6c3c', lane: '#7e6646', far: '#5a5a78', mid: '#44523a', leaf: '#3f6a2c', rock: '#7c7466' },
    forest: { top: '#16383c', hor: '#a8c890', low: '#2a3a26', sun: '#fff0c0', sunDir: [0.3, 0.45, -1], fog: '#4c6a50', fogN: 14, fogF: 80, key: '#fff0c8', keyI: 0.82, rim: '#c8f0a0', rimI: 0.6, hemiS: '#7ca48c', hemiG: '#2a2a18', hemiI: 0.42,
      ground: '#3a5a26', ground2: '#4c4a28', lane: '#5e5038', far: '#3a5a4c', mid: '#24402a', leaf: '#2f5a24', rock: '#5e5c50' },
    hill: { top: '#2c4c80', hor: '#dcc8a8', low: '#6a5a4a', sun: '#fff0d0', sunDir: [-0.5, 0.3, -1], fog: '#9c958c', fogN: 30, fogF: 160, key: '#fff0d8', keyI: 0.9, rim: '#ffc890', rimI: 0.65, hemiS: '#98a8c8', hemiG: '#4a3c2e', hemiI: 0.42,
      ground: '#6c6440', ground2: '#7c7056', lane: '#857052', far: '#646c80', mid: '#545642', leaf: '#4a6030', rock: '#706b60' },
    river: { top: '#2e5a92', hor: '#ecd6b2', low: '#5a7a8a', sun: '#fff4d8', sunDir: [0.4, 0.22, -1], fog: '#9cacae', fogN: 30, fogF: 160, key: '#fff4e0', keyI: 0.88, rim: '#ffd8a0', rimI: 0.6, hemiS: '#a0b8d8', hemiG: '#4a4a3a', hemiI: 0.45,
      ground: '#5e6c40', ground2: '#857e66', lane: '#8a7e62', far: '#62788a', mid: '#4a6a4a', leaf: '#3e6a30', rock: '#8a8478' },
    castle: { top: '#121234', hor: '#d8643e', low: '#3a2222', sun: '#ff9a5a', sunDir: [0.5, 0.1, -1], fog: '#5c3a3c', fogN: 24, fogF: 120, key: '#ffc088', keyI: 0.86, rim: '#ff6a3a', rimI: 0.95, hemiS: '#5a5a90', hemiG: '#3a2620', hemiI: 0.4,
      ground: '#4c4238', ground2: '#5a4e42', lane: '#62584a', far: '#3a2e44', mid: '#463a3c', leaf: '#2e4228', rock: '#5c544a' },
  };
  function terrainKind(t) {
    const T = SG.Terrain || { Plain: 0, Forest: 1, Hill: 2, Mountain: 3, River: 4, Wall: 5, Gate: 6, Castle: 7 };
    if (typeof t === 'string') return PALETTES[t] ? t : 'plain';
    if (t === T.Forest) return 'forest';
    if (t === T.Hill || t === T.Mountain) return 'hill';
    if (t === T.River) return 'river';
    if (t === T.Wall || t === T.Gate || t === T.Castle) return 'castle';
    return 'plain';
  }

  const SKY_VS = 'varying vec3 vDir;\nvoid main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }';
  const SKY_FS = [
    'uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uLow; uniform vec3 uSun; uniform vec3 uSunDir;',
    'varying vec3 vDir;',
    'void main(){',
    '  vec3 d = normalize(vDir);',
    '  float y = d.y;',
    '  vec3 c = y > 0.0 ? mix(uHor, uTop, pow(clamp(y * 1.6, 0.0, 1.0), 0.6)) : mix(uHor, uLow, clamp(-y * 4.0, 0.0, 1.0));',
    '  float s = max(dot(d, normalize(uSunDir)), 0.0);',
    '  c += uSun * (pow(s, 220.0) * 1.2 + pow(s, 12.0) * 0.28 + pow(s, 3.0) * 0.1);',
    '  float band = sin(d.x * 9.0 + d.z * 4.0) * 0.5 + 0.5;',
    '  c = mix(c, c * 1.06 + vec3(0.02), smoothstep(0.08, 0.2, y) * (1.0 - smoothstep(0.2, 0.45, y)) * band * 0.6);',
    '  gl_FragColor = vec4(c, 1.0);',
    '}'].join('\n');

  // 旗面贴图：势力色底 + 白圆中写姓氏
  function bannerTexture(color, glyph, pennant) {
    const cv = document.createElement('canvas');
    cv.width = 128; cv.height = 256;
    const g = cv.getContext('2d');
    g.fillStyle = color; g.fillRect(0, 0, 128, 256);
    g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, 0, 10, 256);
    g.strokeStyle = 'rgba(255,236,190,.75)'; g.lineWidth = 5; g.strokeRect(14, 10, 104, 216);
    // 锯齿边
    g.fillStyle = 'rgba(0,0,0,.35)';
    for (let y = 0; y < 256; y += 16) { g.beginPath(); g.moveTo(128, y); g.lineTo(116, y + 8); g.lineTo(128, y + 16); g.fill(); }
    g.beginPath(); g.moveTo(0, 256); for (let x = 0; x <= 128; x += 16) { g.lineTo(x, 240); g.lineTo(x + 8, 256); } g.fill();
    if (!pennant) {
      g.fillStyle = '#f4ead2'; g.beginPath(); g.arc(66, 112, 46, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 3; g.stroke();
      g.fillStyle = '#1a1210';
      g.font = 'bold 66px ' + ((SG.Fonts && SG.Fonts.brush) || '"STKaiti","Kaiti SC","KaiTi","Songti SC","Noto Serif SC","WenQuanYi Zen Hei",serif');
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(glyph || '将', 66, 116);
    }
    const t = new THREE.CanvasTexture(cv);
    t.anisotropy = 2;
    return t;
  }

  // 第三版场地：平滑、细致（与新地图同一画风）——
  //   地面：非均匀细分的高度场（场中 0.4 米一格，远处渐疏），平滑法线，SG.Gfx.terrainMaterial 的程序化草地 / 泥土 / 农田 /
  //   沙 / 岩石 / 雪混合（与战略地图同一套着色器）；对决场地是踩实的泥土，四周起伏的草坡，远处是雾中的群山。
  //   景物：平滑树冠的阔叶树 / 松（叶簇明暗与法线起伏）、圆润的岩石、随风摆动的草丛与野花、芦苇、倒木与灌丛、
  //   断枪残旗与弃盾、旗杆（车削）与飘动的帅旗；城墙为砌砖纹理的城墙、城门楼、火把。
  //   两军：js/figure.js 的实例化士兵群（各自的文化衣甲与势力色，待机呼吸，胜方欢呼）；未载入 figure.js 时退回旧的简易士兵。
  //   植被与石块的几何体、材质跨场次共用（不随单挑释放）；地面、远山、景物网格每场释放。
  const VEG_VS = '#include <color_vertex>\n#if defined( USE_INSTANCING_COLOR ) && defined( USE_COLOR )\n\tvColor.xyz = color.xyz * mix( vec3( 1.0 ), instanceColor.xyz, sgLeaf );\n#endif';
  const VEG_VS_PARS = 'attribute float sgLeaf;\nvarying float vSgLeaf;\nvarying vec3 vSgLeafP;\nuniform float sgWindT;\nuniform float sgWind;\n';
  const VEG_VS_BEGIN = '#include <begin_vertex>\n\tvSgLeaf = sgLeaf;\n\tvSgLeafP = transformed;\n#ifdef USE_INSTANCING\n\tvSgLeafP += instanceMatrix[3].xyz * 0.37;\n\tfloat sgPh = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.5;\n\ttransformed.x += sin( sgWindT * 1.9 + sgPh ) * transformed.y * sgWind;\n\ttransformed.z += cos( sgWindT * 1.4 + sgPh * 1.3 ) * transformed.y * sgWind * 0.55;\n#endif';
  const VEG_FS_PARS = 'varying float vSgLeaf;\nvarying vec3 vSgLeafP;\nfloat sgLN( vec3 p ) { return sin( p.x + sin( p.y * 1.3 ) * 1.2 ) * sin( p.y * 1.1 + sin( p.z * 1.2 ) * 1.2 ) * sin( p.z * 0.9 + sin( p.x * 1.4 ) * 1.2 ); }\n';
  const VEG_FS_COLOR = `#include <color_fragment>
	vec3 sgLq = vSgLeafP * SG_LEAF_F;
	float sgL1 = sgLN( sgLq ), sgL2 = sgLN( sgLq * 2.63 + 5.3 ), sgL3 = sgLN( sgLq * 6.1 + 1.7 );
#ifdef SG_ROCK
	float sgLc = sgL1 * 0.25 + sgL2 * 0.35 + sgL3 * 0.4;
	diffuseColor.rgb *= mix( 1.0, 0.86 + 0.22 * sgLc + 0.1 * sin( vSgLeafP.y * 41.0 + sgL1 * 2.0 ), vSgLeaf );
#else
	float sgLc = sgL1 * 0.5 + sgL2 * 0.32 + sgL3 * 0.18;
	diffuseColor.rgb *= mix( 1.0, 0.84 + 0.34 * sgLc + 0.16 * smoothstep( 0.35, 0.85, sgL2 * 0.6 + sgL3 * 0.4 ), vSgLeaf );
#endif
`;
  const VEG_FS_NORMAL = '#include <normal_fragment_maps>\n\tnormal = normalize( normal + vSgLeaf * SG_LEAF_N * vec3( sgL2 + sgL3 * 0.5, sgL1 * 0.6, sgL3 - sgL1 * 0.4 ) );';
  const VEGM = {};
  // kind：'leaf' 树冠 / 灌丛 · 'rock' 石块 · 'grass' 草丛 / 野花 / 芦苇（随风摆）
  function vegMaterial(kind) {
    if (VEGM[kind]) return VEGM[kind];
    const mat = SG.Gfx.newLowPoly(), base = mat.onBeforeCompile;
    const wind = { value: kind === 'grass' ? 0.22 : kind === 'leaf' ? 0.012 : 0 };
    const time = SG.Gfx.water().uniforms.uTime;
    mat.defines = kind === 'rock' ? { SG_ROCK: '', SG_LEAF_F: '3.2', SG_LEAF_N: '0.3' } : kind === 'leaf' ? { SG_LEAF_F: '3.6', SG_LEAF_N: '0.42' } : { SG_LEAF_F: '14.0', SG_LEAF_N: '0.1' };
    mat.onBeforeCompile = function duelVegCompile(shader, renderer) {
      base.call(this, shader, renderer);
      shader.uniforms.sgWindT = time; shader.uniforms.sgWind = wind;
      shader.vertexShader = VEG_VS_PARS + shader.vertexShader.replace('#include <color_vertex>', VEG_VS).replace('#include <begin_vertex>', VEG_VS_BEGIN);
      shader.fragmentShader = VEG_FS_PARS + shader.fragmentShader.replace('#include <color_fragment>', VEG_FS_COLOR).replace('#include <normal_fragment_maps>', VEG_FS_NORMAL);
    };
    mat.customProgramCacheKey = () => 'sgDuelVeg:' + kind;
    mat.name = 'DuelVeg_' + kind;
    VEGM[kind] = mat;
    return mat;
  }
  // 合并「保持原色」（树干）与「乘实例色、带叶簇细节」（树冠）两部分
  function mergeVeg(keep, tint) {
    const a = keep && keep.count ? keep.toGeometry() : null, b = tint.toGeometry();
    const na = a ? a.getAttribute('position').count : 0, nb = b.getAttribute('position').count;
    const g = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'color']) {
      const arr = new Float32Array((na + nb) * 3);
      if (a) arr.set(a.getAttribute(name).array, 0);
      arr.set(b.getAttribute(name).array, na * 3);
      g.setAttribute(name, new THREE.BufferAttribute(arr, 3));
    }
    const lf = new Float32Array(na + nb); lf.fill(1, na);
    g.setAttribute('sgLeaf', new THREE.BufferAttribute(lf, 1));
    g.computeBoundingBox(); g.computeBoundingSphere();
    if (a) a.dispose();
    b.dispose();
    return g;
  }
  const VEGG = {};
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  // 树（高约 1，实例缩放）：broad 圆冠阔叶 · broad2 双团阔叶 · pine 松 · spruce 杉 · shrub 灌丛；名称后缀 F = 远景简化版
  function treeGeo(kind) {
    if (VEGG[kind]) return VEGG[kind];
    const far = kind.endsWith('F'), K = far ? kind.slice(0, -1) : kind;
    const tk = new SG.MeshBuilder(), lf = new SG.MeshBuilder();
    const W = new THREE.Color(0.93, 0.93, 0.93), W2 = new THREE.Color(0.8, 0.82, 0.8), BARK = new THREE.Color(0.36, 0.26, 0.17);
    const crown = (c, r, col, seed, rough) => {
      const ro = rough === undefined ? 0.1 : rough;
      lf.sphere(c, r, col || W, far ? 1 : 2, { seed, rough: ro, bottomShade: 0.34, top: 0.08 });
      for (let k = 0; k < (far ? 2 : 4); k++) {
        const a = seed * 1.7 + k * 1.57, up = 0.2 + 0.32 * ((k + seed) % 2);
        lf.sphere(V3(c.x + Math.cos(a) * r.x * 0.66, c.y + up * r.y, c.z + Math.sin(a) * r.z * 0.66), V3(r.x * 0.48, r.y * 0.5, r.z * 0.48), k % 2 ? W2 : W, far ? 0 : 1, { seed: seed + 7 * k + 1, rough: ro * 0.8, bottomShade: 0.3, top: 0.1 });
      }
    };
    const trunk = (h, r0) => tk.tube([V3(0, 0, 0), V3(0.012, h * 0.5, 0.008), V3(-0.01, h, 0)], [r0, r0 * 0.82, r0 * 0.6], far ? 5 : 9, BARK);
    const tier = (y, r, h, col) => lf.lathe(V3(0, y, 0), far ? [[0, h * 0.1], [r, 0, null, true], [r * 0.45, h * 0.55], [0, h]] : [[0, h * 0.12], [r * 0.9, h * 0.035], [r, 0, null, true], [r * 0.72, h * 0.2], [r * 0.46, h * 0.5], [r * 0.2, h * 0.8], [0, h]], far ? 9 : 16, col || W);
    switch (K) {
      case 'broad': trunk(0.46, 0.06); crown(V3(0, 0.68, 0), V3(0.44, 0.38, 0.44), W, 3); break;
      case 'broad2': trunk(0.42, 0.055); crown(V3(0.06, 0.6, 0), V3(0.38, 0.33, 0.38), W, 5); crown(V3(-0.16, 0.82, 0.05), V3(0.28, 0.25, 0.28), W2, 9); break;
      case 'pine': trunk(0.34, 0.05); tier(0.2, 0.44, 0.6, W2); tier(0.52, 0.34, 0.54, W); tier(0.82, 0.22, 0.46, W); break;
      case 'spruce': trunk(0.22, 0.045); tier(0.12, 0.34, 0.5, W2); tier(0.42, 0.27, 0.46, W); tier(0.72, 0.19, 0.44, W); break;
      default: crown(V3(0, 0.13, 0), V3(0.3, 0.2, 0.3), W, 17, 0.14); break;   // shrub
    }
    return (VEGG[kind] = mergeVeg(tk, lf));
  }
  function rockGeo(v) {
    const key = 'rock' + v;
    if (VEGG[key]) return VEGG[key];
    const mb = new SG.MeshBuilder(), g = new THREE.Color(0.92, 0.92, 0.92);
    const R = [V3(0.34, 0.22, 0.28), V3(0.26, 0.3, 0.24), V3(0.42, 0.15, 0.3)][v];
    mb.sphere(V3(0, R.y * 0.55, 0), R, g, 2, { seed: v * 13 + 5, rough: 0.22, flat: -0.45, top: 0.1, bottomShade: 0.4 });
    if (v === 0) mb.sphere(V3(0.27, 0.07, 0.12), V3(0.14, 0.1, 0.12), g, 1, { seed: 77, rough: 0.2, flat: -0.4, bottomShade: 0.4 });
    return (VEGG[key] = mergeVeg(null, mb));
  }
  // 草丛：八片弯曲的草叶（叶根暗、叶尖亮，两面）；野花：花茎 + 五瓣花（花瓣乘实例色）；芦苇：高而细的叶与穗
  function tuftGeo(reed) {
    const key = reed ? 'reed' : 'tuft';
    if (VEGG[key]) return VEGG[key];
    const mb = new SG.MeshBuilder(), rnd = SG.SeededRandom(reed ? 19 : 91);
    const dark = new THREE.Color(0.64, 0.64, 0.62), lite = new THREE.Color(1.06, 1.06, 1.0);
    const n = reed ? 7 : 6;
    for (let k = 0; k < n; k++) {
      const a = k * 0.8 + rnd.nextDouble() * 0.6, ca = Math.cos(a), sa = Math.sin(a);
      const r0 = 0.02 + rnd.nextDouble() * 0.05, h = reed ? 0.7 + rnd.nextDouble() * 0.5 : 0.13 + rnd.nextDouble() * 0.12, lean = reed ? 0.06 + rnd.nextDouble() * 0.08 : 0.05 + rnd.nextDouble() * 0.07, w = reed ? 0.016 : 0.026;
      const bx = ca * r0, bz = sa * r0;
      // 两段弯曲的叶片
      const b0 = V3(bx - sa * w, 0, bz + ca * w), b1 = V3(bx + sa * w, 0, bz - ca * w);
      const m = V3(bx + ca * lean * 0.35, h * 0.55, bz + sa * lean * 0.35), m0 = V3(m.x - sa * w * 0.6, m.y, m.z + ca * w * 0.6), m1 = V3(m.x + sa * w * 0.6, m.y, m.z - ca * w * 0.6);
      const tip = V3(bx + ca * lean, h, bz + sa * lean);
      const nf = V3(ca * 0.3, 1, sa * 0.3).normalize(), nb = V3(-ca * 0.3, 1, -sa * 0.3).normalize();
      const mid = new THREE.Color(0.8, 0.8, 0.78);
      for (const nn of [nf, nb]) {
        mb.triN(b0, b1, m1, nn, nn, nn, dark, dark, mid); mb.triN(b0, m1, m0, nn, nn, nn, dark, mid, mid);
        mb.triN(m0, m1, tip, nn, nn, nn, mid, mid, lite);
      }
      if (reed && k % 3 === 0) mb.sphere(V3(tip.x, tip.y, tip.z), V3(0.018, 0.07, 0.018), new THREE.Color(0.62, 0.48, 0.32), 0, { rough: 0 });
    }
    return (VEGG[key] = mergeVeg(null, mb));
  }
  function flowerGeo() {
    if (VEGG.flower) return VEGG.flower;
    const stem = new SG.MeshBuilder(), pet = new SG.MeshBuilder(), up = V3(0, 1, 0), green = new THREE.Color(0.3, 0.5, 0.2);
    for (const [x, z, h] of [[0, 0, 0.17], [0.07, 0.04, 0.13], [-0.05, 0.06, 0.15], [0.02, -0.06, 0.12]]) {
      stem.triN(V3(x - 0.01, 0, z), V3(x + 0.01, 0, z), V3(x, h, z), V3(0, 0.3, 1), V3(0, 0.3, 1), up, green);
      stem.triN(V3(x + 0.01, 0, z), V3(x - 0.01, 0, z), V3(x, h, z), V3(0, 0.3, -1), V3(0, 0.3, -1), up, green);
      const r = 0.035;
      for (let k = 0; k < 5; k++) {
        const a0 = k * Math.PI * 2 / 5, a1 = a0 + Math.PI * 2 / 5;
        pet.triN(V3(x, h, z), V3(x + Math.cos(a0) * r, h + 0.006, z + Math.sin(a0) * r), V3(x + Math.cos(a1) * r, h + 0.006, z + Math.sin(a1) * r), up, up, up, new THREE.Color(1, 1, 1));
      }
      pet.triN(V3(x, h + 0.012, z), V3(x + 0.012, h + 0.01, z), V3(x, h + 0.01, z + 0.012), up, up, up, new THREE.Color(1.0, 0.9, 0.4));
    }
    return (VEGG.flower = mergeVeg(stem, pet));
  }
  // 地面材质：地形着色器（顶点版），高度换算为「海拔」（场地 y = 0 不当作海滩，远山山顶才见岩石）
  let GROUNDM = null;
  function groundMaterial() {
    if (GROUNDM) return GROUNDM;
    const mat = SG.Gfx.terrainMaterial(), base = mat.onBeforeCompile;
    mat.onBeforeCompile = function duelGroundCompile(shader, renderer) {
      base.call(this, shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace('float sgH = vSgW.y;', 'float sgH = 1.2 + vSgW.y * 0.32;');
    };
    mat.customProgramCacheKey = () => 'sgDuelGround';
    mat.name = 'DuelGround';
    GROUNDM = mat;
    return mat;
  }
  // 城墙砖石：竖直面为错缝砖（0.64 × 0.32 米），平顶为方砖；只作用于低饱和度的石色
  let BRICKM = null;
  function brickMaterial() {
    if (BRICKM) return BRICKM;
    const mat = SG.Gfx.newLowPoly(), base = mat.onBeforeCompile;
    mat.onBeforeCompile = function duelBrickCompile(shader, renderer) {
      base.call(this, shader, renderer);
      shader.vertexShader = 'varying vec3 vSgBW;\nvarying vec3 vSgBN;\n' + shader.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\n\tvSgBW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;\n\tvSgBN = normalize( mat3( modelMatrix ) * objectNormal );');
      shader.fragmentShader = 'varying vec3 vSgBW;\nvarying vec3 vSgBN;\nfloat sgBH( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }\n' +
        shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
	{
		vec3 c = diffuseColor.rgb, n = normalize( vSgBN ), p = vSgBW;
		float mx = max( max( c.r, c.g ), c.b ), mn = min( min( c.r, c.g ), c.b );
		float stone = clamp( 1.0 - ( ( mx - mn ) / max( mx, 0.001 ) - 0.22 ) * 3.0, 0.0, 1.0 );
		float k = 1.0;
		if ( abs( n.y ) < 0.5 ) {
			float u = abs( n.x ) > abs( n.z ) ? p.z : p.x;
			float row = floor( p.y / 0.21 ), uu = u / 0.44 + mod( row, 2.0 ) * 0.5;
			float fy = fract( p.y / 0.21 ), fu = fract( uu );
			float mort = 1.0 - smoothstep( 0.03, 0.09, min( fy, 1.0 - fy ) ) * smoothstep( 0.015, 0.045, min( fu, 1.0 - fu ) );
			float h = sgBH( vec2( floor( uu ), row ) );
			float wear = 0.5 + 0.5 * sin( p.x * 0.7 + sin( p.y * 1.3 ) * 2.0 ) * sin( p.y * 0.9 + p.x * 0.21 );
			k = ( 0.84 + 0.22 * h ) * ( 1.0 - 0.32 * mort ) * ( 0.9 + 0.14 * wear ) * ( 0.74 + 0.26 * smoothstep( 0.0, 2.2, p.y ) );
			// 墙根青苔（第三版修订）
			float moss = ( 1.0 - smoothstep( 0.0, 1.4, p.y + wear * 0.6 ) ) * stone;
			diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.72, 0.86, 0.6 ), moss * 0.6 );
		} else {
			vec2 g = p.xz / 0.8; vec2 f = abs( fract( g ) - 0.5 );
			k = ( 0.9 + 0.12 * sgBH( floor( g ) ) ) * ( 0.84 + 0.16 * ( 1.0 - smoothstep( 0.44, 0.49, max( f.x, f.y ) ) ) );
		}
		diffuseColor.rgb *= mix( 1.0, k, stone );
	}
`);
    };
    mat.customProgramCacheKey = () => 'sgDuelBrick';
    mat.name = 'DuelBrick';
    BRICKM = mat;
    return mat;
  }
  const ss = (a, b, x) => { const t = M.clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  class Arena {
    // 背景两军的士兵群（预烘焙动作用）
    static crowdSpecs(kind, cA, cB) {
      const out = [], seen = new Set();
      for (const c of [cA, cB]) for (const type of ['spear', 'sword']) {
        const k = c + type;
        if (!seen.has(k) && SG.Figure && SG.Figure.cultures.includes(c)) { seen.add(k); out.push({ type, culture: c, seed: 0 }); }
      }
      return out;
    }
    constructor(scene, kind, colA, colB, glyphA, glyphB, seed, culA, culB) {
      this.scene = scene;
      this.kind = kind;
      this.pal = PALETTES[kind];
      this.group = new THREE.Group();
      this.group.name = 'DuelArena';
      scene.add(this.group);
      this.geos = []; this.mats = []; this.texs = [];
      this.banners = []; this.torches = []; this.flags = [];
      this.rnd = SG.SeededRandom(seed || 7);
      this.cul = [culA || 'han', culB || 'han'];
      const pal = this.pal;
      scene.background = C(pal.fog);
      scene.fog = new THREE.Fog(C(pal.fog), pal.fogN, pal.fogF);
      // 天空
      const sm = new THREE.ShaderMaterial({
        uniforms: { uTop: { value: C(pal.top).clone() }, uHor: { value: C(pal.hor).clone() }, uLow: { value: C(pal.low).clone() }, uSun: { value: C(pal.sun).clone() }, uSunDir: { value: new THREE.Vector3().fromArray(pal.sunDir).normalize() } },
        vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
      });
      const sg = new THREE.SphereGeometry(300, 32, 16);
      this.geos.push(sg); this.mats.push(sm);
      this.sky = new THREE.Mesh(sg, sm);
      this.sky.renderOrder = -1000; this.sky.frustumCulled = false;
      this.group.add(this.sky);
      this.buildGround();
      this.buildFarRidge();
      this.inst = {};                       // 实例化景物：种类 → [{ x, y, z, s, yaw, sx?, sy?, col }]
      const mb = new SG.MeshBuilder();      // 杂项（Unity 坐标：z 取反）
      this.buildProps(mb, colA, colB);
      this.flushInstances();
      if (mb.count > 0) this.addMesh(mb.toGeometry(), envMat(), true, true);
      this.buildArmies(colA, colB);
      // 帅旗（势力色 + 姓氏）
      const glyphs = [glyphA, glyphB], cols = [colA, colB];
      const bx = 6.6;
      for (const s of [0, 1]) {
        const sx = s === 0 ? -1 : 1;
        this.addBanner(sx * bx - 0.5, -5.4, 4.7, 1.05, 2.2, cols[s], glyphs[s], false, s * 2.1);
        this.addBanner(sx * (bx + 3.8), -9.6, 4.6, 0.8, 1.7, cols[s], glyphs[s], true, s * 1.3 + 0.7);
        this.addBanner(sx * (bx + 7.6), -12.5, 5.0, 0.8, 1.7, cols[s], glyphs[s], true, s * 0.9 + 1.4);
      }
    }
    addMesh(g, mat, cast, recv) {
      this.geos.push(g);
      const o = new THREE.Mesh(g, mat);
      o.castShadow = !!cast; o.receiveShadow = !!recv;
      this.group.add(o);
      return o;
    }
    // ---------------------------------------------------------- 地形 --
    noise(x, z) {
      const P = M.perlinNoise;
      return P(x * 0.045 + 11, z * 0.045 + 5) * 0.6 + P(x * 0.11 + 3, z * 0.11 + 9) * 0.3 + P(x * 0.27 + 7, z * 0.27 + 1) * 0.1;
    }
    height(x, z) {
      const kind = this.kind, ax = Math.abs(x);
      const lane = (1 - ss(2.4, 5.5, Math.abs(z))) * (1 - ss(13, 19, ax));
      const n = this.noise(x, z) - 0.47;
      const amp = kind === 'hill' ? 2.6 : kind === 'forest' ? 0.9 : kind === 'castle' ? 0.25 : kind === 'river' ? 0.7 : 1.1;
      let h;
      if (z < 0) {
        const b = Math.max(0, -z - 3);
        h = n * 2.6 * amp * Math.min(1, b / 7) + b * 0.035 * amp;
        // 远处的群山（雾中）
        const far = ss(38, 95, b) * (8 + 18 * M.perlinNoise(x * 0.018 + 5, 3.3) + 9 * M.perlinNoise(x * 0.05 + 1, 7.1)) * (kind === 'hill' ? 1.7 : kind === 'castle' ? 0.6 : 1);
        h += far;
        if (kind === 'river') {
          // 河道：z ∈ (−26, −3.4) 低于地面，两岸缓坡
          const bed = ss(-3.0, -4.6, z) * (1 - ss(-24.5, -27.5, z));
          h = h * (1 - bed) - 0.85 * bed;
        }
        if (kind === 'castle') h *= ss(13.5, 16, -z) * 0.3 + (1 - ss(1, 9, -z)) * 0.7;
      } else {
        const f = Math.max(0, z - 3);
        h = f * 0.05 * amp + n * 0.7 * amp * Math.min(1, f / 3);
      }
      h += Math.max(0, ax - 17) * 0.05 * amp;
      return h * (1 - lane);
    }
    buildGround() {
      const pal = this.pal, kind = this.kind;
      const axis = (lo, hi, c0, c1, fine, coarse, grow) => {
        const out = [];
        for (let v = lo; v < hi;) {
          out.push(v);
          const d = v < c0 ? c0 - v : v > c1 ? v - c1 : 0;
          v += Math.min(coarse, fine + d * grow);
        }
        out.push(hi);
        return out;
      };
      const xs = axis(-115, 115, -13, 13, 0.5, 8, 0.14), zs = axis(-150, 22, -6, 7, 0.5, 8, 0.12);
      const nx = xs.length, nz = zs.length, N = nx * nz;
      const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), mat = new Float32Array(N * 4);
      const gc = C(pal.ground), gc2 = C(pal.ground2), lane = C(pal.lane);
      const tc = new THREE.Color(), t2 = new THREE.Color();
      const P = M.perlinNoise;
      let i = 0;
      for (let iz = 0; iz < nz; iz++) {
        for (let ix = 0; ix < nx; ix++, i++) {
          const x = xs[ix], z = zs[iz], y = this.height(x, z);
          pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
          tc.copy(gc).lerp(gc2, M.clamp01(P(x * 0.09 + 2, z * 0.09) * 1.3 - 0.15));
          // 对决场地：踩实的泥土（边缘带噪声，两头逐渐过渡到草）
          const lk = (1 - ss(1.0 + P(x * 0.3, 7) * 1.4, 3.4 + P(x * 0.21, 3) * 1.5, Math.abs(z))) * (1 - ss(11, 16, Math.abs(x)));
          tc.lerp(lane, lk * 0.92);
          let sand = 0, rockT = 0, snow = 0, farm = 1;
          if (kind === 'hill') { rockT = 0.55; snow = ss(17, 26, y); }
          if (kind === 'river') { const bank = (1 - ss(-2.6, -4.2, z)) * ss(-1.0, -2.6, z) + ss(-23.5, -26.5, z) * (1 - ss(-27, -30, z)); sand = Math.max(sand, bank * 0.9); if (z < -3.2 && z > -26.8) sand = 1; }
          if (kind === 'castle') { t2.set(pal.lane); tc.lerp(t2, 0.4 * (1 - ss(6, 12, -z))); }
          // 远处的农田（平原、河川）
          if (kind === 'plain' && z < -30 && z > -75) farm = 1 - 0.8 * ss(0.42, 0.6, P(x * 0.03 + 9, z * 0.03 + 4) + ss(-30, -40, z) * 0.25 - 0.2);
          col[i * 3] = tc.r; col[i * 3 + 1] = tc.g; col[i * 3 + 2] = tc.b;
          mat[i * 4] = sand; mat[i * 4 + 1] = rockT; mat[i * 4 + 2] = snow; mat[i * 4 + 3] = farm;
        }
      }
      const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
      let k = 0;
      for (let iz = 0; iz < nz - 1; iz++) for (let ix = 0; ix < nx - 1; ix++) {
        const a = iz * nx + ix, b = a + 1, c = a + nx, d = c + 1;
        idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setAttribute('aMat', new THREE.BufferAttribute(mat, 4));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      this.ground = this.addMesh(g, groundMaterial(), false, true);
      this.groundTris = idx.length / 3;
    }
    // 天际线：最远处一道雾中的山脊（平滑带状网格）
    buildFarRidge() {
      const pal = this.pal, kind = this.kind, n = 160, rows = 4;
      const pos = [], col = [], idx = [];
      const c0 = C(pal.far), c1 = C(pal.mid);
      const hgt = kind === 'hill' ? 46 : kind === 'castle' ? 22 : 30;
      for (let i = 0; i <= n; i++) {
        const x = -330 + 660 * i / n;
        const crest = hgt * (0.45 + 0.75 * M.perlinNoise(x * 0.008 + 3, 1.7) + 0.25 * M.perlinNoise(x * 0.03, 4.2));
        const z = -185 + Math.sin(x * 0.012) * 18;
        for (let r = 0; r <= rows; r++) {
          const u = r / rows, y = -8 + (crest + 8) * (1 - (1 - u) * (1 - u));
          pos.push(x, y, z + u * 6);
          const c = c1.clone().lerp(c0, 0.5 + 0.5 * u);
          col.push(c.r, c.g, c.b);
        }
      }
      for (let i = 0; i < n; i++) for (let r = 0; r < rows; r++) {
        const a = i * (rows + 1) + r, b = a + 1, c = a + rows + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = envMat();
      this.addMesh(g, m, false, false);
    }
    // ---------------------------------------------------------- 景物 --
    place(kind, x, z, s, opt) {
      (this.inst[kind] || (this.inst[kind] = [])).push(Object.assign({ x, y: this.height(x, z), z, s, yaw: this.rnd.nextDouble() * Math.PI * 2 }, opt || {}));
    }
    flushInstances() {
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), e = new THREE.Euler(), c = new THREE.Color();
      for (const kind in this.inst) {
        const L = this.inst[kind];
        if (!L.length) continue;
        const geo = kind.startsWith('rock') ? rockGeo(+kind.slice(4)) : kind === 'tuft' || kind === 'reed' ? tuftGeo(kind === 'reed') : kind === 'flower' ? flowerGeo() : treeGeo(kind);
        const mat = vegMaterial(kind.startsWith('rock') ? 'rock' : kind === 'tuft' || kind === 'reed' || kind === 'flower' ? 'grass' : 'leaf');
        const im = new THREE.InstancedMesh(geo, mat, L.length);
        L.forEach((o, i) => {
          p.set(o.x, o.y - (o.sink || 0) * o.s, o.z);
          q.setFromEuler(e.set(o.tilt || 0, o.yaw, 0));
          sc.set(o.s * (o.sx || 1), o.s * (o.sy || 1), o.s * (o.sx || 1));
          im.setMatrixAt(i, m4.compose(p, q, sc));
          im.setColorAt(i, c.set(o.col || '#ffffff'));
        });
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.castShadow = kind.startsWith('rock');
        im.receiveShadow = true;
        im.computeBoundingSphere();
        im.name = 'Duel_' + kind;
        this.group.add(im);
        this.instMeshes = this.instMeshes || [];
        this.instMeshes.push(im);
      }
    }
    tree(x, z, s, pine) {
      const r = this.rnd, leaf = C(this.pal.leaf), j = (r.nextDouble() - 0.5) * 0.22;
      const kind = (pine ? (r.nextDouble() < 0.5 ? 'pine' : 'spruce') : (r.nextDouble() < 0.5 ? 'broad' : 'broad2')) + (z < -22 ? 'F' : '');
      const cc = leaf.clone().multiplyScalar(1 + j);
      this.place(kind, x, z, s * (pine ? 5.2 : 5.6), { col: '#' + cc.getHexString(), sink: 0.01 });
    }
    rock(x, z, s, col) {
      const c = C(col || this.pal.rock).clone().multiplyScalar(0.95 + this.rnd.nextDouble() * 0.15);
      this.place('rock' + Math.floor(this.rnd.nextDouble() * 3), x, z, s * 2.4, { col: '#' + c.getHexString(), sink: 0.08, sy: 0.85 + this.rnd.nextDouble() * 0.4 });
    }
    grass(n, zMin, zMax, xr, density) {
      const r = this.rnd, pal = this.pal;
      const g0 = C(pal.leaf), g1 = C(pal.ground2);
      for (let i = 0; i < n; i++) {
        const x = (r.nextDouble() * 2 - 1) * xr, z = zMin + r.nextDouble() * (zMax - zMin);
        const laneK = (1 - ss(1.6, 3.6, Math.abs(z))) * (1 - ss(11, 15, Math.abs(x)));
        if (r.nextDouble() < laneK * (density || 0.97)) continue;          // 场中踩实，少草
        if (z > 2.5 && (Math.abs(x) < 4 || r.nextDouble() < 0.5)) continue;     // 镜头近处稀疏（近大远小，免得草叶挡住画面）
        if (z > 2.2) continue;                                                // 第三版修订：镜头前最近的一带不放草（不再是画面下缘的大黑草叶）
        const k = r.nextDouble();
        const c = g0.clone().lerp(g1, k * 0.55).multiplyScalar(0.95 + r.nextDouble() * 0.3);
        this.place('tuft', x, z, (1.1 + r.nextDouble() * 1.1) * (z > 2.5 ? 0.7 : 1), { col: '#' + c.getHexString() });
        if (r.nextDouble() < 0.08) {
          const fc = ['#f4f0e4', '#f2d24a', '#d8483a', '#b07ad8', '#f0a0c0'][Math.floor(r.nextDouble() * 5)];
          this.place('flower', x + (r.nextDouble() - 0.5) * 0.6, z + (r.nextDouble() - 0.5) * 0.6, 1.6 + r.nextDouble() * 0.8, { col: fc });
        }
      }
    }
    buildProps(mb, colA, colB) {
      const r = this.rnd, kind = this.kind, pal = this.pal;
      const scatter = (n, fn, zMin, zMax, xr) => {
        for (let i = 0; i < n; i++) {
          const x = (r.nextDouble() * 2 - 1) * (xr || 30), z = zMin + r.nextDouble() * (zMax - zMin);
          if (Math.abs(z) < 2.4 && Math.abs(x) < 12) continue;
          if (z > 2.2 && Math.abs(x) < 5) continue;          // 镜头前方中央留空
          fn(x, z, r.nextDouble());
        }
      };
      const U = (x, y, z) => new THREE.Vector3(x, y, -z);   // MeshBuilder 的 Unity 坐标
      const wood = C('#5a3a22'), steel = C('#b8c0ca');
      // 断枪残旗、弃盾（平原、丘陵）
      const debris = (n, z0, z1) => {
        for (let i = 0; i < n; i++) {
          const x = (r.nextDouble() * 2 - 1) * 11, z = z0 - r.nextDouble() * (z0 - z1);
          const a = (r.nextDouble() - 0.5) * 0.7, y0 = this.height(x, z) - 0.15;
          const L = 1.5 + r.nextDouble() * 0.6;
          const top = U(x + Math.sin(a) * L, y0 + Math.cos(a) * L, z);
          mb.tube([U(x, y0, z), U(x + Math.sin(a) * L * 0.5, y0 + Math.cos(a) * L * 0.5, z), top], [0.024, 0.022, 0.02], 7, wood);
          mb.lathe(top, [[0.022, 0], [0.034, 0.05], [0, 0.26]], 8, steel);
          if (i % 3 === 0) {
            const fc = C(i % 2 ? colA : colB), fx = top.x, fy = top.y - 0.1;
            const p0 = U(fx, fy, z), p1 = U(fx + 0.5, fy - 0.1, z + 0.03), p2 = U(fx + 0.46, fy - 0.45, z + 0.05), p3 = U(fx, fy - 0.38, z);
            const n0 = V3(0, 0, 1);
            mb.triN(p0, p1, p2, n0, n0, n0, fc); mb.triN(p0, p2, p3, n0, n0, n0, fc);
            mb.triN(p0, p2, p1, n0.clone().negate(), n0.clone().negate(), n0.clone().negate(), fc); mb.triN(p0, p3, p2, n0.clone().negate(), n0.clone().negate(), n0.clone().negate(), fc);
          }
        }
        for (let i = 0; i < 2; i++) {   // 弃盾（斜倒在地上的圆盾：铜边、盾面、铜钉）
          const x = (r.nextDouble() * 2 - 1) * 9, z = -3.4 - r.nextDouble() * 2.6, y = this.height(x, z);
          const c = C(i % 2 ? colA : colB).clone().multiplyScalar(0.7), rim = C('#8a6a3a'), boss = C('#c9a24e');
          const sb = new SG.MeshBuilder();
          sb.lathe(V3(0, 0, 0), [[0.36, -0.01, rim], [0.37, 0.02, rim, true], [0.33, 0.04, c], [0.18, 0.07, c], [0.08, 0.08, boss], [0.05, 0.12, boss], [0, 0.13, boss]], 20, c);
          const geo = sb.toGeometry();
          geo.rotateX(-1.25); geo.rotateY(r.nextDouble() * 6.28); geo.translate(x, y + 0.2, z);
          this.addMesh(geo, envMat(), true, true);
        }
      };
      switch (kind) {
        case 'plain':
          this.grass(900, -14, 8, 24);
          scatter(16, (x, z, k) => this.rock(x, z, 0.12 + k * 0.2), -14, 6);
          debris(9, -2.8, -6.4);
          for (let i = 0; i < 16; i++) this.tree((r.nextDouble() * 2 - 1) * 42, -17 - r.nextDouble() * 20, 0.85 + r.nextDouble() * 0.55, r.nextDouble() < 0.35);
          for (let i = 0; i < 10; i++) this.place('shrub', (r.nextDouble() * 2 - 1) * 30, -9 - r.nextDouble() * 9, 3 + r.nextDouble() * 2, { col: '#' + C(pal.leaf).clone().multiplyScalar(0.9 + r.nextDouble() * 0.25).getHexString() });
          break;
        case 'forest':
          for (let i = 0; i < 70; i++) {
            const x = (r.nextDouble() * 2 - 1) * 44, z = -5.5 - r.nextDouble() * 34;
            if (z > -11 && Math.abs(x) < 5.5 && r.nextDouble() < 0.6) continue;
            this.tree(x, z, 0.9 + r.nextDouble() * 0.7, r.nextDouble() < 0.55);
          }
          for (const x of [-11.5, -9.2, 9.6, 12.2]) this.tree(x, -3.8 - r.nextDouble(), 1.1 + r.nextDouble() * 0.25, x > 0);
          this.grass(800, -12, 8, 22, 0.9);
          for (let i = 0; i < 26; i++) {
            const x = (r.nextDouble() * 2 - 1) * 26, z = -3.4 - r.nextDouble() * 9;
            if (Math.abs(z) < 3 && Math.abs(x) < 12) continue;
            this.place('shrub', x, z, 2.2 + r.nextDouble() * 1.6, { col: '#' + C(pal.leaf).clone().multiplyScalar(0.95 + r.nextDouble() * 0.3).getHexString() });
          }
          scatter(10, (x, z, k) => this.rock(x, z, 0.15 + k * 0.25, '#6a6a5a'), -10, 5);
          {   // 倒木（树干 + 断枝）
            const y = this.height(-3, -4.6) + 0.18;
            mb.tube([U(-4.6, y, -4.4), U(-3.2, y + 0.05, -4.6), U(-1.4, y + 0.02, -4.9)], [0.24, 0.22, 0.17], 12, C('#5a4030'));
            mb.tube([U(-3.0, y + 0.12, -4.6), U(-2.7, y + 0.6, -4.3)], [0.06, 0.03], 7, C('#5a4030'));
          }
          break;
        case 'hill':
          for (let i = 0; i < 14; i++) this.rock((r.nextDouble() * 2 - 1) * 30, -6 - r.nextDouble() * 12, 0.5 + r.nextDouble() * 1.2);
          for (const [x, z, s] of [[-19, -17, 4.2], [-10, -22, 5.5], [15, -18, 5], [24, -24, 6], [3, -28, 5]]) this.rock(x, z, s, '#6a655c');
          scatter(26, (x, z, k) => this.rock(x, z, 0.1 + k * 0.2), -10, 6);
          for (let i = 0; i < 20; i++) this.tree((r.nextDouble() * 2 - 1) * 42, -12 - r.nextDouble() * 24, 0.75 + r.nextDouble() * 0.5, true);
          this.grass(650, -12, 8, 22, 0.95);
          debris(5, -2.8, -6);
          break;
        case 'river': {
          for (let i = 0; i < 120; i++) {
            const x = (r.nextDouble() * 2 - 1) * 34, z = -2.9 - r.nextDouble() * 1.4;
            this.place('reed', x, z, 1.0 + r.nextDouble() * 0.6, { col: r.nextDouble() < 0.5 ? '#a8a86a' : '#86985a' });
          }
          for (let i = 0; i < 40; i++) this.place('reed', (r.nextDouble() * 2 - 1) * 40, -25.5 - r.nextDouble() * 1.6, 1.1 + r.nextDouble() * 0.5, { col: '#8a9a5c' });
          scatter(30, (x, z, k) => this.rock(x, z, 0.08 + k * 0.14), -3, 6);
          for (let i = 0; i < 26; i++) this.tree((r.nextDouble() * 2 - 1) * 52, -28 - r.nextDouble() * 12, 1 + r.nextDouble() * 0.6, r.nextDouble() < 0.4);
          this.grass(650, -2.6, 8, 24);
          const wg = new THREE.PlaneGeometry(160, 24, 40, 8);
          wg.rotateX(-Math.PI / 2);
          wg.translate(0, -0.22, -15);
          const wp = wg.attributes.position, wc = new Float32Array(wp.count * 3);
          for (let i = 0; i < wp.count; i++) { const z = wp.getZ(i); wc[i * 3] = M.clamp01(1 - Math.min(-3.4 - z, z + 26.6) / 5); }
          wg.setAttribute('color', new THREE.BufferAttribute(wc, 3));
          this.geos.push(wg);
          const water = new THREE.Mesh(wg, SG.Gfx.water());
          water.receiveShadow = false;
          this.group.add(water);
          break;
        }
        case 'castle': {
          // 城墙（砖石纹理）、垛口、马面、城门与门钉、城门楼（两重檐）、角楼、火把
          const stone = C('#7a7266'), z = -12.5, H = 6.6;
          const wall = new SG.MeshBuilder();
          wall.box(U(0, H / 2, z), V3(110, H, 2.4), stone);
          for (let x = -55; x <= 55; x += 1.4) wall.box(U(x, H + 0.35, z + 1.0), V3(0.8, 0.7, 0.4), stone.clone().multiplyScalar(1.05));
          for (const x of [-14, 14]) wall.box(U(x, H / 2 + 0.7, z + 0.2), V3(4.4, H + 1.4, 3.2), stone.clone().multiplyScalar(0.96));
          // 第三版修订：墙身每隔约 3 米一道扶壁（墙面有进深）
          for (let x = -48; x <= 48; x += 3.2) { if (Math.abs(x) < 4.6 || Math.abs(Math.abs(x) - 14) < 2.8) continue; wall.box(U(x, H * 0.42, z + 1.45), V3(0.7, H * 0.84, 0.55), stone.clone().multiplyScalar(0.93)); }
          wall.box(U(0, 0.05, z + 1.4), V3(6.0, 0.1, 1.2), stone.clone().multiplyScalar(0.9));
          this.addMesh(wall.toGeometry(), brickMaterial(), true, true);
          // 城门：拱形门洞（车削半圆）+ 门板与门钉
          mb.box(U(0, 1.9, z + 1.25), V3(3.2, 3.8, 0.1), C('#2a1a10'));
          for (const yy of [0.7, 1.4, 2.1, 2.8, 3.4]) for (const xx of [-1.1, -0.37, 0.37, 1.1]) mb.sphere(U(xx, yy, z + 1.32), V3(0.06, 0.06, 0.04), C('#b8963c'), 1, {});
          mb.box(U(0, 4.0, z + 1.27), V3(3.8, 0.34, 0.14), C('#4a3a2a'));
          mb.box(U(0, H + 1.2, z), V3(8.5, 2.4, 3.4), C('#7a2418'));
          for (const x of [-3.7, -1.25, 1.25, 3.7]) mb.lathe(U(x, H, z + 1.72), [[0.15, 0], [0.14, 2.4]], 10, C('#5a1810'));
          mb.chineseRoof(U(0, H + 2.4, z), 10.8, 5.0, 2.8, C('#262a36'));
          mb.box(U(0, H + 3.5, z), V3(5.6, 1.2, 2.4), C('#7a2418'));
          mb.chineseRoof(U(0, H + 4.1, z), 7.4, 3.6, 2.4, C('#262a36'));
          for (const x of [-14, 14]) mb.chineseRoof(U(x, H + 1.4, z + 0.2), 5.4, 4.0, 1.8, C('#262a36'));
          // 第三版修订：城头垂下的长幡（两军颜色），远处再一道城内的屋脊（视差层次）
          for (const [x, cc] of [[-8.2, colA], [-5.6, colB], [5.6, colA], [8.2, colB]]) {
            const c0 = C(cc || '#a02a24');
            mb.box(U(x, H - 1.5, z + 1.28), V3(0.95, 2.9, 0.05), c0);
            mb.box(U(x, H - 3.0, z + 1.29), V3(0.95, 0.12, 0.06), c0.clone().multiplyScalar(0.6));
            mb.box(U(x, H - 0.06, z + 1.29), V3(1.15, 0.1, 0.1), C('#3a2a1a'));
          }
          for (const x of [-30, -20, 22, 32]) mb.chineseRoof(U(x, H + 0.6, z - 6), 7.0, 4.0, 2.0, C('#2a2e38'));
          for (const x of [-3.6, 3.6]) {
            mb.tube([U(x, 0, -9.6), U(x, 1.2, -9.6), U(x, 2.4, -9.6)], [0.07, 0.065, 0.06], 8, C('#2a1e14'));
            mb.lathe(U(x, 2.4, -9.6), [[0.06, 0], [0.2, 0.18], [0.22, 0.26], [0.16, 0.28]], 12, C('#2a2424'));
            this.torches.push(new THREE.Vector3(x, 2.85, -9.6));
          }
          scatter(20, (x, zz, k) => this.rock(x, zz, 0.08 + k * 0.14), -8, 6);
          this.grass(350, -8, 8, 22, 1);
          break;
        }
      }
    }
    // ------------------------------------------------------ 两军阵列 --
    buildArmies(colA, colB) {
      const r = this.rnd, kind = this.kind;
      const blocks = kind === 'castle'
        ? [[1, -10, -4.5, -12.2, -12.8, 6.6, 2, 5], [1, 4.5, 10, -12.2, -12.8, 6.6, 2, 5], [0, -17, -9, -8.2, -10.4, 0, 3, 6]]
        : [[0, -15.5, -8.5, -11, -14, 0, 3, 6], [1, 8.5, 15.5, -11, -14, 0, 3, 6]];
      const cols = [colA, colB];
      if (!SG.Figure || !SG.Figure.crowd) {
        // 旧版：简易士兵（Unity 坐标的 MeshBuilder）
        const mb = new SG.MeshBuilder();
        for (const [s, x0, x1, z0, z1, y, rows, n] of blocks)
          for (let i = 0; i < rows; i++) for (let j = 0; j < n; j++) {
            const x = x0 + (x1 - x0) * j / (n - 1) + (r.nextDouble() - 0.5) * 0.4, z = z0 + (z1 - z0) * i / Math.max(1, rows - 1);
            SG.Models.soldier(mb, new THREE.Vector3(x, y || this.height(x, z), -z), SG.Gfx.color(cols[s]), true, 3.3);
          }
        this.addMesh(mb.toGeometry(), envMat(), true, true);
        return;
      }
      const crowd = this.crowd = SG.Figure.crowd({ lod: 'low', shadow: false });
      this.group.add(crowd.root);
      this.troops = [[], []];
      for (const [s, x0, x1, z0, z1, y0, rows, n] of blocks)
        for (let i = 0; i < rows; i++) for (let j = 0; j < n; j++) {
          const x = x0 + (x1 - x0) * j / (n - 1) + (r.nextDouble() - 0.5) * 0.35, z = z0 + (z1 - z0) * i / Math.max(1, rows - 1) + (r.nextDouble() - 0.5) * 0.3;
          const type = (i + j) % 3 === 2 ? 'sword' : 'spear';
          const id = crowd.add({ type, culture: this.cul[s], color: cols[s], seed: (i * 7 + j) % 3 });
          const y = y0 || this.height(x, z);
          crowd.setTransform(id, x, y, z, Math.atan2(-x * 0.5, -z) , 1);
          crowd.play(id, 'idle', { phase: r.nextDouble(), speed: 0.85 + r.nextDouble() * 0.3 });
          this.troops[s].push(id);
        }
    }
    // 胜方欢呼
    cheer(side, t) {
      if (!this.crowd || this.cheered) return;
      this.cheered = true;
      for (const id of this.troops[side] || []) this.crowd.play(id, 'cheer', { t0: t - this.rnd.nextDouble() * 0.4, speed: 0.9 + this.rnd.nextDouble() * 0.25 });
    }
    addBanner(x, z, poleH, w, h, color, glyph, pennant, phase) {
      const tex = bannerTexture(SG.UI && SG.UI.cssColor ? SG.UI.cssColor(color) : color, glyph, pennant);
      this.texs.push(tex);
      const mat = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide });
      this.mats.push(mat);
      const g = new THREE.PlaneGeometry(w, h, 10, 8);
      g.translate(w / 2, -h / 2, 0);
      this.geos.push(g);
      const cloth = new THREE.Mesh(g, mat);
      cloth.castShadow = false; cloth.receiveShadow = false;
      const y0 = this.height(x, z);
      cloth.position.set(x + 0.05, y0 + poleH - 0.1, z);
      this.group.add(cloth);
      const mb = new SG.MeshBuilder(), U = (px, py, pz) => new THREE.Vector3(px, py, -pz);
      const wood = C('#4a2c1a');
      mb.lathe(U(x, y0 - 0.1, z), [[0.06, 0], [0.05, 0.3], [0.045, poleH * 0.5], [0.04, poleH + 0.2]], 10, wood);
      mb.tube([U(x, y0 + poleH - 0.05, z), U(x + w * 0.5, y0 + poleH - 0.05, z), U(x + w + 0.05, y0 + poleH - 0.05, z)], [0.025, 0.025, 0.025], 6, wood);
      mb.lathe(U(x, y0 + poleH + 0.1, z), [[0.05, 0], [0.075, 0.08], [0.05, 0.16], [0, 0.42]], 10, C(GOLD));
      mb.sphere(U(x, y0 + poleH + 0.02, z), V3(0.09, 0.11, 0.09), C(RED), 1, { rough: 0.1 });
      this.addMesh(mb.toGeometry(), envMat(), true, false);
      const base = Float32Array.from(g.attributes.position.array);
      this.banners.push({ cloth, g, base, w, phase });
    }
    update(t) {
      for (const b of this.banners) {
        const pos = b.g.attributes.position, a = pos.array, base = b.base;
        for (let i = 0; i < pos.count; i++) {
          const x = base[i * 3], y = base[i * 3 + 1];
          const u = x / b.w;
          const wave = Math.sin(t * 3.0 + u * 4.4 + y * 0.6 + b.phase) * 0.16 + Math.sin(t * 5.3 + u * 7.0 + b.phase * 2) * 0.05;
          a[i * 3] = x - u * u * 0.05;
          a[i * 3 + 1] = y - u * u * 0.06;
          a[i * 3 + 2] = wave * u;
        }
        pos.needsUpdate = true;
        b.g.computeVertexNormals();
      }
      if (this.crowd) {
        this.crowd.setTime(t);
        // 第五版：欢呼一阵（rally）之后回到待命
        const re = this.rallyEnd;
        if (re && !this.cheered) for (let s2 = 0; s2 < 2; s2++) if (re[s2] && t >= re[s2]) { re[s2] = 0; for (const id of this.troops[s2] || []) this.crowd.play(id, 'idle', { phase: this.rnd.nextDouble(), speed: 0.85 + this.rnd.nextDouble() * 0.3 }); }
      }
    }
    // 第五版：一方气势起来 / 拼刀得胜 / 招牌技得手时，那一侧的兵卒欢呼一阵（约 1.6 秒）
    rally(side, t) {
      if (!this.crowd || this.cheered || !this.troops) return;
      for (const id of this.troops[side] || []) if (this.rnd.nextDouble() < 0.75) this.crowd.play(id, 'cheer', { t0: t - this.rnd.nextDouble() * 0.3, speed: 1 + this.rnd.nextDouble() * 0.25 });
      this.rallyEnd = this.rallyEnd || [0, 0];
      this.rallyEnd[side] = t + 1.6;
    }
    dispose() {
      for (const g of this.geos) g.dispose();
      for (const m of this.mats) m.dispose();
      for (const t of this.texs) t.dispose();
      for (const im of this.instMeshes || []) im.dispose();
      if (this.crowd) this.crowd.dispose();
      this.geos.length = this.mats.length = this.texs.length = 0;
      if (this.group.parent) this.group.parent.remove(this.group);
    }
  }

  // ============================================================ 第四版：Lanternvale 风格的场地 --
  // DESIGN-V4 §2（美术推广 · 单挑）：只换场地的画风（规则、AI、镜头、时间轴不变）——按试点批准的 SG.LP / SG.LPProps：
  //   地面：绘制式顶点色（草地四色斑块、踩实的土路、河岸沙、山岩、远处的田）+ LP 笔触细节纹理与光照（不描墨线）；
  //   景物：LPProps 的树（槐 · 栎 · 榆 · 松 · 云杉 · 垂柳 · 杨 · 黄山松）、石、灌木、芦苇 / 香蒲、火把，实例化 + 实例化墨线；
  //         草丛与野花合成一个随风摆的网格；断枪残旗、弃盾、倒木为描墨线的 LP 网格；城门（城墙地形）用试点的城门楼与夯土城墙；
  //   帅旗：LP 材质的旗面（势力色 + 姓氏贴图）与描墨线的旗杆；两军与两员武将脚下有柔和的圆影；
  //   光照：本场一个 LP.Mood（接管场上的主光与天光：LP 材质得到 Lanternvale 的光照，旗面等原有材质按原值随时刻缩放），
  //         时刻按地形：平原黄金时刻、森林 / 丘陵 / 河川午后、城门黄昏（opts.mood 可指定）；天空、雾、水面随之变色。
  // 没有载入 js/lowpoly.js / js/lp-props.js 时（旧测试页）照旧用第三版的场地。
  const duelLP = () => !!(SG.LP && SG.LP.MeshBuilder && SG.LP.material && SG.LP.Scatter && SG.LP.BlobShadows && SG.LP.Mood && SG.LPProps && SG.LPProps.geometry && SG.LPProps.parts);
  const LP_ARENA = {
    plain: { hour: 16.9, meadow: ['#A8B460', '#B8C26C', '#8EA050', '#7E9248'], lane: '#A89276', lane2: '#94806A', fog: '#E6CFA8', far: '#A4A2B2', mid: '#8A9670', grass: ['#9CB45A', '#B0C268', '#86A04E', '#C2C878'] },
    forest: { hour: 15.5, meadow: ['#86A452', '#96B25E', '#6E8E46', '#5E7E40'], lane: '#9A8466', lane2: '#867258', fog: '#B4C8A8', far: '#86A094', mid: '#66866A', grass: ['#7EAA50', '#92BC5E', '#6A9646', '#A6C46C'] },
    hill: { hour: 16.2, meadow: ['#A0AA66', '#B0B872', '#8A9658', '#7A864E'], lane: '#A88E70', lane2: '#94785E', fog: '#CCC8B8', far: '#929CAE', mid: '#808A6C', grass: ['#A0B064', '#B4C072', '#8A9C58', '#C2C882'] },
    river: { hour: 15.0, meadow: ['#94AE5C', '#A6BC68', '#7C9A4E', '#6C8A46'], lane: '#B09A7A', lane2: '#9C8668', fog: '#C8D4CE', far: '#92A4B2', mid: '#728E74', grass: ['#8AB25A', '#A0C268', '#76A04E', '#B2C878'] },
    castle: { hour: 19.2, meadow: ['#8E9C5C', '#9EAA66', '#7A8850', '#6C7848'], lane: '#A08868', lane2: '#8A7458', fog: '#C4A8A8', far: '#7E7494', mid: '#6E6874', grass: ['#8AA05A', '#9CB066', '#76904E', '#AABA74'] },
  };
  const _dhx = {};
  const dhx = h => _dhx[h] || (_dhx[h] = SG.LP.Paint.hex(h));
  const dmix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const dmul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  function dnoise(x, z, s) {
    const f = (i, j) => SG.LP.hash01([i, j, s], 17);
    const ix = Math.floor(x), iz = Math.floor(z), tx = x - ix, tz = z - iz, sx = tx * tx * (3 - 2 * tx), sz = tz * tz * (3 - 2 * tz);
    const a = f(ix, iz), b = f(ix + 1, iz), c = f(ix, iz + 1), d = f(ix + 1, iz + 1);
    return (a + (b - a) * sx) * (1 - sz) + (c + (d - c) * sx) * sz;
  }
  // LP 地面材质（SG.LP.material 的着色器 + 笔触细节纹理，不加边缘光）；跨场次常驻
  let LPGROUND;
  function lpGroundMat() {
    if (LPGROUND !== undefined) return LPGROUND;
    LPGROUND = null;
    const LP = SG.LP, base = LP.material({ detail: LP.grassDetail(), planar: 0.55, detailK: 0.8 });
    let fs = base.fragmentShader;
    const rl = fs.match(/float rim = pow\([^;]*;/);
    if (rl) fs = fs.replace(rl[0], 'float rim = 0.0;');
    const u = THREE.UniformsUtils.merge([THREE.UniformsLib.lights, THREE.UniformsLib.fog, {
      uRimBoost: { value: 0 }, uFogScale: { value: 1 }, uWindScale: { value: 0 }, uFade: { value: 1 }, uLit: { value: -1 }, uPlanar: { value: 0.55 }, uDetailK: { value: 0.8 },
    }]);
    u.uTint = { value: new THREE.Vector3(1, 1, 1) };
    u.uFlash = { value: new THREE.Vector4(1, 1, 1, 0) };
    u.uDetail = { value: LP.grassDetail() };
    for (const k in LP.globals) u[k] = LP.globals[k];
    const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: base.vertexShader, fragmentShader: fs, lights: true, fog: true, vertexColors: true });
    m.defines = Object.assign({}, base.defines || {});
    m.name = 'DuelGroundLP';
    LPGROUND = m;
    return m;
  }
  // 水面（LP 版）：主场景水面材质的常驻副本，颜色随本场的时刻（时间与波纹与主场景共用）
  let LPWATER = null;
  function lpWaterMat() {
    if (!LPWATER) {
      const src = SG.Gfx.water();
      LPWATER = src.clone();
      for (const k of ['uTime', 'uRipple']) if (src.uniforms[k]) LPWATER.uniforms[k] = src.uniforms[k];
    }
    return LPWATER;
  }
  // 旗面：LP 材质（贴图）的副本——共用着色器程序，每面旗自己的贴图；全局量（氛围、风）仍与 SG.LP 共用
  let LPCLOTH = null;
  function lpClothMat(tex) {
    const LP = SG.LP;
    if (!LPCLOTH) LPCLOTH = LP.material({ map: new THREE.Texture(), side: THREE.DoubleSide });
    const m = LPCLOTH.clone();
    for (const k in LP.globals) m.uniforms[k] = LP.globals[k];
    m.uniforms.uMap.value = tex;
    return m;
  }
  // 配方对象（同 SG.LPProps.make），牌匾文字可按原文替换：城门楼的城名选项与配方名同名（LPProps 会把 o.name 覆盖成配方名）
  function lpMakeNamed(name, opts, texts) {
    const LP = SG.LP, g = SG.LPProps.geometry(name, opts), root = new THREE.Group();
    if (g.ink) root.add(LP.mesh(g.ink, { castShadow: g.castShadow }));
    if (g.plain) root.add(LP.mesh(g.plain, { outline: false, castShadow: g.plainShadow }));
    for (const d of g.decals) {
      const text = texts && texts[d.text] != null ? texts[d.text] : d.text;
      const dm = LP.decal(LP.boardTexture(text, { w: 448, h: Math.round(448 * d.h / d.w), board: d.board, ink: d.ink, vertical: d.vertical, line: d.line }), d.w, d.h);
      dm.position.set(d.at[0], d.at[1], d.at[2]);
      if (d.yaw) dm.rotation.y = d.yaw * Math.PI / 180;
      if (d.tilt) dm.rotation.x = d.tilt * Math.PI / 180;
      if (d.local) dm.translateZ(d.local[2]);
      root.add(dm);
    }
    root.userData.lp = { name, lamps: g.lamps, anchors: g.anchors, tris: g.tris, size: g.size };
    return root;
  }
  class ArenaLP extends Arena {
    constructor(scene, kind, colA, colB, glyphA, glyphB, seed, culA, culB) {
      // 父类构造里会依次调用 buildGround / buildFarRidge / buildProps / flushInstances / buildArmies / addBanner（下面各自覆盖）
      super(scene, kind, colA, colB, glyphA, glyphB, seed, culA, culB);
      this.lp = true;
    }
    lpPrep() {
      if (this.lpS) return;
      this.lpPal = LP_ARENA[this.kind] || LP_ARENA.plain;
      this.lpS = new SG.LP.Scatter({ chunk: 0, name: 'DuelProps' });
      this.lpM = new SG.LP.MeshBuilder(((this.rnd.nextDouble() * 1e6) | 0) + 3);
      this.lpM.jitter = 0.06;
      this.lpGrass = [];
      this.lpBlobs = [];
      this.lpTris = 0;
    }
    // 一个配方副本：远处（z < −22）用远景细节、不描墨线、不投影
    lpAdd(name, opts, x, y, z, yaw, scale, tint) {
      try {
        const far = z < -22, o = Object.assign({}, opts || {}, { lod: far ? 'far' : 'near' });
        const g = SG.LPProps.geometry(name, o);
        if (g.ink) this.lpS.add(g.ink, x, y, z, yaw, scale, tint || null, { castShadow: g.castShadow && !far && z > -14, outline: !far });
        if (g.plain) this.lpS.add(g.plain, x, y, z, yaw, scale, tint || null, { outline: false, castShadow: false });
        this.lpTris += g.tris;
        return g;
      } catch (e) { console.error(e); return null; }
    }
    // ---------------------------------------------------------- 地形 --
    buildGround() {
      this.lpPrep();
      super.buildGround();
      const g = this.ground.geometry, pos = g.getAttribute('position').array, nor = g.getAttribute('normal').array, am = g.getAttribute('aMat').array;
      const N = pos.length / 3, C4 = new Float32Array(N * 4), lp = this.lpPal, kind = this.kind, P = M.perlinNoise;
      const pal = lp.meadow.map(h => dmix(dhx(h), dhx('#D2D294'), 0.16)), lane = dhx(lp.lane), lane2 = dhx(lp.lane2);
      const crops = ['#D8BE6C', '#C9B060', '#B8C46A', '#9EB45E', '#C8A464', '#A8875A'].map(dhx);
      for (let i = 0; i < N; i++) {
        const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], slope = 1 - nor[i * 3 + 1];
        const n1 = dnoise(x * 0.16, z * 0.16, 1), n2 = dnoise(x * 0.55, z * 0.55, 2), n3 = dnoise(x * 1.3, z * 1.3, 3);
        let c = dmix(dmix(pal[2], pal[0], ss(0.25, 0.75, n1)), pal[1], ss(0.55, 0.85, n2) * 0.7);
        c = dmix(c, pal[3], ss(0.32, 0.12, n2) * 0.6);
        c = dmul(c, 0.93 + n3 * 0.12);
        // 对决场地：踩实的土路（边缘带噪声，两头过渡到草）
        const lk = (1 - ss(1.0 + P(x * 0.3, 7) * 1.4, 3.4 + P(x * 0.21, 3) * 1.5, Math.abs(z))) * (1 - ss(11, 16, Math.abs(x)));
        if (lk > 0.01) c = dmix(c, dmul(dmix(lane, lane2, ss(0.4, 0.8, n2)), 0.94 + 0.12 * n3), M.clamp01(lk * 1.05 + (n3 - 0.5) * 0.2));
        // 远处的田（平原）
        if (kind === 'plain' && am[i * 4 + 3] < 0.9) {
          const fu = Math.floor(x / 7 + 0.4 * dnoise(z * 0.1, 3.1, 9)), fv = Math.floor(z / 5 + 0.3 * dnoise(x * 0.1, 7.3, 10));
          c = dmix(c, dmul(crops[Math.floor(SG.LP.hash01([fu, fv, 13], 5) * crops.length) % crops.length], 0.95 + 0.1 * n3), M.clamp01((1 - am[i * 4 + 3]) * 1.2));
        }
        // 河岸沙、河床
        if (am[i * 4] > 0.01) c = dmix(c, dmul(dhx('#E2CFA0'), 0.95 + 0.08 * n2), M.clamp01(am[i * 4]));
        // 城下：铺石的门前
        if (kind === 'castle') c = dmix(c, dmul(dmix(dhx('#A8A294'), dhx('#BDB6A6'), n3), 0.96 + 0.08 * n2), 0.4 * (1 - ss(6, 12, -z)) * ss(4, 7, -z));
        // 岩石：陡坡、山巅
        const hi = ss(6, 22, y) * ss(30, 60, -z);
        if (hi > 0) c = dmix(c, dhx('#B4B276'), hi * 0.5);
        const rW = ss(0.3, 0.52, slope + (n2 - 0.5) * 0.22 + am[i * 4 + 1] * 0.25 + hi * 0.3);
        if (rW > 0.01) c = dmix(c, dmul(dmix(dhx('#8E877C'), dhx('#A89A84'), n1), 0.9 + 0.16 * n3), rW);
        const sn = am[i * 4 + 2];
        if (sn > 0.01) c = dmix(c, dmul(dhx('#EEF1F5'), 0.95 + 0.06 * n3), M.clamp01(sn) * (1 - ss(0.45, 0.75, slope)));
        C4[i * 4] = M.clamp01(c[0]); C4[i * 4 + 1] = M.clamp01(c[1]); C4[i * 4 + 2] = M.clamp01(c[2]); C4[i * 4 + 3] = 0;
      }
      g.setAttribute('color', new THREE.BufferAttribute(C4, 4));
      const mat = lpGroundMat();
      if (mat) this.ground.material = mat;
    }
    buildFarRidge() {
      const lp = this.lpPal || LP_ARENA.plain;
      super.buildFarRidge();
      // 远山：LP 材质（不描墨线），顶点色取本地形的远山 / 中景色
      const o = this.group.children[this.group.children.length - 1], g = o.geometry, col = g.getAttribute('color').array, n = col.length / 3;
      const far = dhx(lp.far), mid = dhx(lp.mid), C4 = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { const u = ((i % 5) / 4), c = dmix(mid, far, 0.5 + 0.5 * u); C4[i * 4] = c[0]; C4[i * 4 + 1] = c[1]; C4[i * 4 + 2] = c[2]; C4[i * 4 + 3] = 0; }
      g.setAttribute('color', new THREE.BufferAttribute(C4, 4));
      o.material = SG.LP.material({ fogScale: 1 });
    }
    // ---------------------------------------------------------- 景物 --
    lpTree(x, z, s, pine) {
      const r = this.rnd, h = r.nextDouble(), kind = this.kind;
      let name;
      if (pine) name = kind === 'hill' && h < 0.3 ? 'tree_pine_cloud' : h < 0.5 ? 'tree_pine' : 'tree_spruce';
      else if (kind === 'river') name = h < 0.45 ? 'tree_willow' : h < 0.7 ? 'tree_poplar' : 'tree_huai';
      else name = h < 0.4 ? 'tree_huai' : h < 0.72 ? 'tree_oak' : 'tree_elm';
      const sd = z < -22 ? 0 : (r.nextDouble() * 2) | 0, sz = SG.LPProps.geometry(name, { seed: sd }).size, tH = s * (pine ? 5.2 : 5.6) * 1.15;   // 远处只用一个变体（少几次绘制）
      const v = 0.92 + r.nextDouble() * 0.16;
      this.lpAdd(name, { seed: sd }, x, this.height(x, z) - 0.05, z, r.nextDouble() * 6.283, tH / Math.max(0.1, sz[1]), [v, v, v * 0.98]);
    }
    lpRock(x, z, s, big) {
      const r = this.rnd, name = big ? (s > 3 ? 'cliff' : 'boulder') : s < 0.25 ? 'rock_small' : s < 0.5 ? 'rock_large' : 'boulder', sd = (r.nextDouble() * 2) | 0;
      const sz = SG.LPProps.geometry(name, { seed: sd }).size, k = 2.4 * s / Math.max(0.1, sz[0]), g = 0.92 + r.nextDouble() * 0.14;
      this.lpAdd(name, { seed: sd }, x, this.height(x, z) - 0.06 * s, z, r.nextDouble() * 6.283, [k, k * (0.85 + r.nextDouble() * 0.3), k], [g, g * 0.99, g * 0.97]);
    }
    lpBush(x, z, w) {
      const r = this.rnd, v = r.nextDouble() < 0.6 ? 'pilot' : r.nextDouble() < 0.6 ? 'round' : 'flowering', sz = SG.LPProps.geometry('bush', { variant: v }).size, t = 0.92 + r.nextDouble() * 0.16;
      this.lpAdd('bush', { variant: v, seed: (r.nextDouble() * 2) | 0 }, x, this.height(x, z) - 0.03, z, r.nextDouble() * 6.283, w / Math.max(0.1, sz[0]), [t, t, t]);
    }
    // 草丛 / 野花（合成一个网格）：与第三版同一分布（场中踩实、镜头近处稀疏）
    grass(n, zMin, zMax, xr, density) {
      const r = this.rnd, G = this.lpGrass;
      for (let i = 0; i < n; i++) {
        const x = (r.nextDouble() * 2 - 1) * xr, z = zMin + r.nextDouble() * (zMax - zMin);
        const laneK = (1 - ss(1.6, 3.6, Math.abs(z))) * (1 - ss(11, 15, Math.abs(x)));
        if (r.nextDouble() < laneK * (density || 0.97)) continue;
        if (z > 2.5 && (Math.abs(x) < 4 || r.nextDouble() < 0.5)) continue;
        if (z > 2.2) continue;
        G.push({ t: 'tuft', x, y: this.height(x, z), z, k: 1.0 + r.nextDouble() * 0.9 });
        if (r.nextDouble() < 0.08) G.push({ t: 'flowers', x: x + (r.nextDouble() - 0.5) * 0.6, y: this.height(x, z), z: z + (r.nextDouble() - 0.5) * 0.6, k: 1.3 + r.nextDouble() * 0.5 });
      }
    }
    buildProps(mb, colA, colB) {
      this.lpPrep();
      const r = this.rnd, kind = this.kind, L = this.lpM, LP = SG.LP, PAL = LP.PAL, Pt = LP.Paint;
      const scatter = (n, fn, zMin, zMax, xr) => {
        for (let i = 0; i < n; i++) {
          const x = (r.nextDouble() * 2 - 1) * (xr || 30), z = zMin + r.nextDouble() * (zMax - zMin);
          if (Math.abs(z) < 2.4 && Math.abs(x) < 12) continue;
          if (z > 2.2 && Math.abs(x) < 5) continue;
          fn(x, z, r.nextDouble());
        }
      };
      const wood = dhx('#8A6440'), steel = dhx('#C8CED8');
      // 断枪残旗、弃盾（描墨线）
      const debris = (n, z0, z1) => {
        for (let i = 0; i < n; i++) {
          const x = (r.nextDouble() * 2 - 1) * 11, z = z0 - r.nextDouble() * (z0 - z1);
          const a = (r.nextDouble() - 0.5) * 0.7, y0 = this.height(x, z) - 0.15, len = 1.5 + r.nextDouble() * 0.6;
          const top = [x + Math.sin(a) * len, y0 + Math.cos(a) * len, z];
          L.color = Pt.shade(wood, 0.95 + r.nextDouble() * 0.1); L.segment([x, y0, z], top, 0.026, 0.02, 6);
          L.color = steel; L.segment(top, [top[0] + Math.sin(a) * 0.26, top[1] + Math.cos(a) * 0.26, z], 0.035, 0.004, 5);
          if (i % 3 === 0) {
            const fc = Pt.hex(C(i % 2 ? colA : colB).getHexString()), fx = top[0], fy = top[1] - 0.1, ink = L.ink;
            L.ink = 0.4; L.color = fc;
            L.quadTwoSided([fx, fy, z], [fx + 0.5, fy - 0.1, z + 0.03], [fx + 0.46, fy - 0.45, z + 0.05], [fx, fy - 0.38, z]);
            L.ink = ink;
          }
        }
        for (let i = 0; i < 2; i++) {
          const x = (r.nextDouble() * 2 - 1) * 9, z = -3.4 - r.nextDouble() * 2.6, y = this.height(x, z);
          const c = Pt.shade(Pt.hex(C(i % 2 ? colA : colB).getHexString()), 0.75);
          L.push().translate(x, y + 0.2, z).rotate(-72, r.nextDouble() * 360, 0);
          L.color = dhx('#8A6A3A'); L.cylinder([0, -0.01, 0], 0.37, 0.36, 0.03, 14, false, true, true);
          L.color = c; L.cylinder([0, 0.02, 0], 0.33, 0.2, 0.05, 14, false, false, true);
          L.color = dhx('#C9A24E'); L.sphere([0, 0.08, 0], 0.08, 8, 4, false);
          L.pop();
        }
      };
      switch (kind) {
        case 'plain':
          this.grass(900, -14, 8, 24);
          scatter(16, (x, z, k) => this.lpRock(x, z, 0.12 + k * 0.2), -14, 6);
          debris(9, -2.8, -6.4);
          for (let i = 0; i < 16; i++) this.lpTree((r.nextDouble() * 2 - 1) * 42, -17 - r.nextDouble() * 20, 0.85 + r.nextDouble() * 0.55, r.nextDouble() < 0.35);
          for (let i = 0; i < 10; i++) this.lpBush((r.nextDouble() * 2 - 1) * 30, -9 - r.nextDouble() * 9, 1.6 + r.nextDouble() * 0.9);
          break;
        case 'forest':
          for (let i = 0; i < 70; i++) {
            const x = (r.nextDouble() * 2 - 1) * 44, z = -5.5 - r.nextDouble() * 34;
            if (z > -11 && Math.abs(x) < 5.5 && r.nextDouble() < 0.6) continue;
            this.lpTree(x, z, 0.9 + r.nextDouble() * 0.7, r.nextDouble() < 0.55);
          }
          for (const x of [-11.5, -9.2, 9.6, 12.2]) this.lpTree(x, -3.8 - r.nextDouble(), 1.1 + r.nextDouble() * 0.25, x > 0);
          this.grass(800, -12, 8, 22, 0.9);
          for (let i = 0; i < 26; i++) {
            const x = (r.nextDouble() * 2 - 1) * 26, z = -3.4 - r.nextDouble() * 9;
            if (Math.abs(z) < 3 && Math.abs(x) < 12) continue;
            this.lpBush(x, z, 1.2 + r.nextDouble() * 0.9);
          }
          scatter(10, (x, z, k) => this.lpRock(x, z, 0.15 + k * 0.25), -10, 5);
          {   // 倒木（树干 + 断枝 + 青苔）
            const y = this.height(-3, -4.6) + 0.2;
            L.color = dhx('#7A5A40'); L.segment([-4.6, y, -4.4], [-1.4, y + 0.02, -4.9], 0.24, 0.17, 9);
            L.color = dhx('#8E6E50'); L.disc([-4.6 - 0.02, y, -4.4], 0.22, 9);
            L.color = dhx('#7A5A40'); L.segment([-3.0, y + 0.12, -4.6], [-2.7, y + 0.6, -4.3], 0.06, 0.03, 5);
            L.color = dhx('#7D9A55'); L.segment([-4.0, y + 0.16, -4.5], [-2.6, y + 0.15, -4.72], 0.12, 0.1, 6);
          }
          break;
        case 'hill':
          for (let i = 0; i < 14; i++) this.lpRock((r.nextDouble() * 2 - 1) * 30, -6 - r.nextDouble() * 12, 0.5 + r.nextDouble() * 1.2, true);
          for (const [x, z, s] of [[-19, -17, 4.2], [-10, -22, 5.5], [15, -18, 5], [24, -24, 6], [3, -28, 5]]) this.lpRock(x, z, s, true);
          scatter(26, (x, z, k) => this.lpRock(x, z, 0.1 + k * 0.2), -10, 6);
          for (let i = 0; i < 20; i++) this.lpTree((r.nextDouble() * 2 - 1) * 42, -12 - r.nextDouble() * 24, 0.75 + r.nextDouble() * 0.5, true);
          this.grass(650, -12, 8, 22, 0.95);
          debris(5, -2.8, -6);
          break;
        case 'river': {
          for (let i = 0; i < 70; i++) {
            const x = (r.nextDouble() * 2 - 1) * 34, z = -2.9 - r.nextDouble() * 1.4, nm = r.nextDouble() < 0.6 ? 'reeds' : 'cattails';
            this.lpAdd(nm, { seed: (r.nextDouble() * 2) | 0 }, x, this.height(x, z) - 0.02, z, r.nextDouble() * 6.283, 0.8 + r.nextDouble() * 0.4);
          }
          for (let i = 0; i < 30; i++) { const x = (r.nextDouble() * 2 - 1) * 40, z = -25.5 - r.nextDouble() * 1.6; this.lpAdd('reeds', { seed: 0 }, x, this.height(x, z) - 0.02, z, r.nextDouble() * 6.283, 1.0); }
          scatter(30, (x, z, k) => this.lpRock(x, z, 0.08 + k * 0.14), -3, 6);
          for (let i = 0; i < 26; i++) this.lpTree((r.nextDouble() * 2 - 1) * 52, -28 - r.nextDouble() * 12, 1 + r.nextDouble() * 0.6, r.nextDouble() < 0.3);
          this.grass(650, -2.6, 8, 24);
          const wg = new THREE.PlaneGeometry(160, 24, 40, 8);
          wg.rotateX(-Math.PI / 2);
          wg.translate(0, -0.22, -15);
          const wp = wg.attributes.position, wc = new Float32Array(wp.count * 3);
          for (let i = 0; i < wp.count; i++) { const z = wp.getZ(i); wc[i * 3] = M.clamp01(1 - Math.min(-3.4 - z, z + 26.6) / 5); }
          wg.setAttribute('color', new THREE.BufferAttribute(wc, 3));
          this.geos.push(wg);
          const water = new THREE.Mesh(wg, lpWaterMat());
          water.receiveShadow = false;
          this.group.add(water);
          break;
        }
        case 'castle': {
          // 试点的城门楼与夯土城墙（墙正面约在 z = −11.3），城头火把，墙前铺石
          const z = -12.5, wz = z - 0.2, objs = [];
          const gate = lpMakeNamed('gate_tower', { color: '#' + C(colB).getHexString(), name: '城门', hallName: '宾阳楼' }, { gate_tower: '城门' });
          gate.position.set(0, this.height(0, z) - 0.05, wz + 0.4);
          objs.push(gate);
          for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
            const w = SG.LPProps.make('city_wall', { len: 18, variant: (i + (s > 0 ? 1 : 0)) & 1, color: '#' + C(i % 2 ? colA : colB).getHexString() });
            const x = s * (6.5 + 9 - 0.3 + i * 18);
            w.position.set(x, this.height(x, z) - 0.05, wz);
            objs.push(w);
          }
          for (const o of objs) { this.group.add(o); o.traverse(q => { if (q.name === 'LP decal' && q.geometry) this.geos.push(q.geometry); }); }
          this.lpLamps = [];
          const gl = gate.userData.lp && gate.userData.lp.lamps;
          if (gl) for (const l of gl) this.lpLamps.push({ pos: [l.pos[0], gate.position.y + l.pos[1], gate.position.z + l.pos[2]], o: l });
          // 城墙后的屋顶（视差层次）
          for (const x of [-30, -20, 22, 32]) this.lpAdd('house_han', { seed: x > 0 ? 1 : 0 }, x, 2.6, z - 7, 0, 1.15);
          for (const x of [-3.6, 3.6]) {
            const tg = SG.LPProps.geometry('torch', {}), k = 2.6 / Math.max(0.1, tg.size[1]);
            this.lpAdd('torch', {}, x, this.height(x, -9.6), -9.6, 0, k);
            this.torches.push(new THREE.Vector3(x, this.height(x, -9.6) + 2.75, -9.6));
            // 修订：火把的灯池只在黄昏 / 夜里亮，范围收小（灯池是墙上的一圈暖光，不是把整面墙照亮）
            this.lpLamps.push({ pos: [x, this.height(x, -9.6) + 2.7, -9.6], o: { color: '#ffb46c', intensity: 1.0, range: 3.4, nightOnly: true, haloSize: 1.0, flicker: 0.25 } });
          }
          scatter(20, (x, zz, k) => this.lpRock(x, zz, 0.08 + k * 0.14), -8, 6);
          this.grass(350, -8, 8, 22, 1);
          break;
        }
      }
    }
    flushInstances() {
      const g = this.lpS.build();
      this.group.add(g);
      if (!this.lpM.isEmpty) { const geo = this.lpM.toGeometry(); this.geos.push(geo); const m = SG.LP.mesh(geo, { castShadow: true }); m.name = 'DuelDebris'; this.group.add(m); }
      // 草丛 / 野花
      if (this.lpGrass.length) {
        const LP = SG.LP, Pt = LP.Paint, MB = new LP.MeshBuilder(((this.rnd.nextDouble() * 1e6) | 0) + 9);
        MB.jitter = 0.08; MB.windGradient = true; MB.wind = 0.5;
        const greens = this.lpPal.grass.map(dhx), flowers = ['#F5F0E6', '#F2B8C6', '#F4D35E', '#C9A8FF', '#F08C6C'].map(dhx);
        for (const it of this.lpGrass) {
          if (it.t === 'tuft') {
            MB.windY0 = it.y; MB.windY1 = it.y + 0.3 * it.k;
            MB.tuft([it.x, it.y - 0.01, it.z], (0.16 + MB.random01() * 0.1) * it.k, 4 + ((MB.random01() * 3) | 0), Pt.shade(greens[(MB.random01() * 4) | 0], 0.94 + MB.random01() * 0.12));
          } else {
            MB.windY0 = it.y; MB.windY1 = it.y + 0.25;
            const fc = flowers[(MB.random01() * flowers.length) | 0];
            for (let i = 0; i < 3; i++) {
              const a = MB.random01() * Math.PI * 2, d = Math.sqrt(MB.random01()) * 0.1 * it.k, x = it.x + Math.cos(a) * d, z = it.z + Math.sin(a) * d, fy = (0.08 + MB.random01() * 0.08) * it.k;
              MB.color = dhx('#5E8E42'); MB.segment([x, it.y, z], [x, it.y + fy, z], 0.006, 0.005, 3, false, false);
              MB.color = fc; MB.emission = 0.06;
              MB.push().translate(x, it.y + fy, z).rotate(-20 + MB.random01() * 40, MB.random01() * 360, 0);
              MB.disc([0, 0, 0], 0.03 * it.k, 5); MB.disc([0, -0.003, 0], 0.03 * it.k, 5, true);
              MB.pop(); MB.emission = 0;
            }
          }
        }
        if (!MB.isEmpty) { const geo = MB.toGeometry(); this.geos.push(geo); const m = LP.mesh(geo, { outline: false, castShadow: false }); m.name = 'DuelGrass'; this.group.add(m); }
      }
      this.instMeshes = (this.instMeshes || []).concat(this.lpS.meshes);
    }
    // ------------------------------------------------------ 两军阵列（与第三版同一布阵；另记下脚下圆影的位置）--
    buildArmies(colA, colB) {
      const byId = new Map();
      const crowdFn = SG.Figure && SG.Figure.crowd;
      if (crowdFn) {
        // 包一层 setTransform：记下每名士兵的位置（圆影），其余照旧
        const self = this;
        // 城头的兵站在试点城墙的走道上（4.1 米）
        SG.Figure.crowd = function (o) { const c = crowdFn.call(SG.Figure, o); const st = c.setTransform; c.setTransform = function (id, x, y, z, yaw, s) { if (self.kind === 'castle' && y > 5) y = 4.12; byId.set(id, [x, y, z]); return st.call(this, id, x, y, z, yaw, s); }; self._lpCrowdST = [c, st]; return c; };
      }
      try { super.buildArmies(colA, colB); } finally { if (crowdFn) SG.Figure.crowd = crowdFn; }
      if (this._lpCrowdST) { const [c, st] = this._lpCrowdST; c.setTransform = st; this._lpCrowdST = null; }
      // 每名士兵最后一次摆放的位置（crowd.add 自己也会先摆在原点）
      const sx = [...byId.values()];
      this.lpBlobs = sx;
      const n = sx.length + 4;
      this.blobs = new SG.LP.BlobShadows(n);
      this.blobs.mesh.name = 'DuelShadows';
      sx.forEach((p, i) => this.blobs.set(i, p[0], p[1] + 0.02, p[2], 0.3, 0.3, 0.4));
      this.blobs.commit(sx.length);
      this.group.add(this.blobs.mesh);
    }
    // 帅旗：描墨线的旗杆（LP），旗面为 LP 材质（势力色 + 姓氏贴图，随风飘）
    addBanner(x, z, poleH, w, h, color, glyph, pennant, phase) {
      const LP = SG.LP;
      const tex = bannerTexture(SG.UI && SG.UI.cssColor ? SG.UI.cssColor(color) : color, glyph, pennant);
      this.texs.push(tex);
      const mat = lpClothMat(tex);
      this.mats.push(mat);
      const g = new THREE.PlaneGeometry(w, h, 10, 8);
      g.translate(w / 2, -h / 2, 0);
      const cc = new Float32Array(g.attributes.position.count * 4);
      for (let i = 0; i < cc.length; i += 4) { cc[i] = cc[i + 1] = cc[i + 2] = 1; cc[i + 3] = 0; }
      g.setAttribute('color', new THREE.BufferAttribute(cc, 4));
      this.geos.push(g);
      const cloth = new THREE.Mesh(g, mat);
      cloth.castShadow = false; cloth.receiveShadow = false;
      const y0 = this.height(x, z);
      cloth.position.set(x + 0.05, y0 + poleH - 0.1, z);
      this.group.add(cloth);
      const mb = new LP.MeshBuilder(11), PAL = LP.PAL;
      mb.color = dhx('#6E4B36'); mb.segment([x, y0 - 0.1, z], [x, y0 + poleH + 0.2, z], 0.06, 0.04, 8);
      mb.segment([x, y0 + poleH - 0.05, z], [x + w + 0.05, y0 + poleH - 0.05, z], 0.025, 0.025, 5);
      mb.color = PAL.gold; mb.cone([x, y0 + poleH + 0.18, z], 0.07, 0.38, 6);
      mb.color = dhx(RED); mb.sphere([x, y0 + poleH + 0.02, z], 0.1, 8, 5, false);
      const pg = mb.toGeometry();
      this.geos.push(pg);
      this.group.add(LP.mesh(pg, { castShadow: true }));
      const base = Float32Array.from(g.attributes.position.array);
      this.banners.push({ cloth, g, base, w, phase });
    }
    // 本场的氛围：接管场上的主光（key，0 号平行光：LP 材质读 Lanternvale 的太阳色）与天光；rim 只作原有材质的轮廓光
    initMood(L, mood) {
      try {
        const lp = this.lpPal || LP_ARENA.plain, pal = this.pal, H = SG.LP.MOOD_HOURS || {};
        // 修订：没有指定时刻、又是战场上发起的单挑时，沿用战场当前的时刻（与攻击画面同一规则：战场 → 攻击 → 单挑不跳时刻）；
        // 单独的单挑（测试页、演武）才按地形取时刻
        if (mood == null && SG.Game && SG.Game.battleView && SG.Gfx && SG.Gfx.moodState) { const st = SG.Gfx.moodState(); if (st && typeof st.hour === 'number') mood = st.hour; }
        const hour = typeof mood === 'number' ? mood : typeof mood === 'string' && H[mood] != null ? H[mood] : lp.hour;
        this.scene.background = C(lp.fog).clone();
        this.scene.fog.color.copy(C(lp.fog));
        this.mood = SG.Gfx.newMood(this.scene, {
          sun: L.key, hemi: L.hemi, positionSun: false,
          legacy: { sunColor: pal.key, sunIntensity: Math.PI * pal.keyI, skyColor: pal.hemiS, groundColor: pal.hemiG, hemiIntensity: Math.PI * pal.hemiI },
          fog: { base: SG.LP.Paint.hex(lp.fog), background: true }, fogMax: 0.8, shadowStrength: 0.65, maxLamps: 4,
        });
        this.mood.set(hour);
        // 修订：曝光与攻击画面、试点一致——rim 平行光不再照亮 LP 表面（武将的轮廓光由 LP 着色器自己的 rim 给出），
        // 太阳与天光整体压低（同一时刻的地面明度与攻击画面相当，黄昏的城墙确实暗下来）
        L.rim.intensity = 0;
        // 黄昏、夜里再压低一些（镜头前的主光方向不随时刻变低，不压的话黄昏的城墙仍是一片正面的亮光）
        // 黄金时刻也略压太阳（平原的黄金时刻不再一片橙亮）
        // （深夜放松一些：月光本来就暗，武将仍须看得清）
        const nk = (this.mood.state.nightK || 0) * (1 - 0.6 * (this.mood.state.deepK || 0)), gk = this.mood.state.golden || 0, u = this.mood.u;
        const kS = ArenaLP.EXPOSURE[0] * (1 - 0.7 * nk) * (1 - 0.12 * gk * (1 - nk)), kA = ArenaLP.EXPOSURE[1] * (1 - 0.4 * nk);
        if (u) { if (u.sun) u.sun.multiplyScalar(kS).setW(u.sun.w / kS); for (const k of ['sky', 'ground']) if (u[k]) u[k].multiplyScalar(kA).setW(u[k].w / kA); }
        L.key.intensity *= kS; L.hemi.intensity *= kA;
        // 修订：城门楼灯笼的灯池范围收小（单挑的镜头离城门很近，原范围把整面墙染成橙色）
        for (const l of this.lpLamps || []) this.mood.addLamp(l.pos, Object.assign({}, l.o, { pos: undefined, range: Math.min(l.o.range || 4.6, 4.6) * 0.55 }));
        this.lpSky(this.mood.state);
      } catch (e) { console.error(e); this.mood = null; }
    }
    // 天空与水面随时刻（天顶取 Lanternvale 的天色，地平线 = 雾色，太阳色随黄金时刻）
    lpSky(st) {
      const u = this.sky.material.uniforms, fog = st.fog || [0.8, 0.84, 0.9], P = SG.LP.Paint, golden = st.golden || 0, deep = st.deepK || 0;
      const top = P.mix(P.mix(st.sky, [0.36, 0.56, 0.86], 0.45), [0.05, 0.07, 0.17], deep);
      u.uTop.value.setRGB(top[0], top[1], top[2]);
      u.uHor.value.setRGB(fog[0], fog[1], fog[2]);
      const low = P.mix(fog, P.hex(this.lpPal.mid), 0.5);
      u.uLow.value.setRGB(low[0], low[1], low[2]);
      const sc = P.mix(st.sunCol, [1, 0.72, 0.42], golden * 0.5).map(v => v * (0.55 + 0.45 * golden) * (1 - 0.85 * deep));
      u.uSun.value.setRGB(sc[0], sc[1], sc[2]);
      const W = LPWATER, b = SG.Gfx._waterBase;
      if (W && b && this.kind === 'river') {
        const noon = SG.LP.moodAt(12.5), ratio = (a, c) => [0, 1, 2].map(k => (c[k] > 1e-4 ? a[k] / c[k] : 0));
        const rs = ratio(st.sunCol, noon.sunCol).map(v => v * st.sunI / noon.sunI), rk = ratio(st.sky, noon.sky).map(v => v * st.ambI / noon.ambI), wu = W.uniforms;
        wu.uSunColor.value.setRGB(b.sun.r * rs[0], b.sun.g * rs[1], b.sun.b * rs[2]);
        wu.uAmbient.value.setRGB(b.amb.r * rk[0], b.amb.g * rk[1], b.amb.b * rk[2]);
        wu.uSheenColor.value.setRGB(b.sheen.r * rs[0], b.sheen.g * rs[1], b.sheen.b * rs[2]).lerp(new THREE.Color(1, 0.78, 0.5), golden * 0.5);
        wu.uSkyColor.value.setRGB(fog[0], fog[1], fog[2]);
        wu.uDeep.value.copy(b.deep).multiplyScalar(1 - 0.55 * deep);
        wu.uShallow.value.copy(b.shallow).multiplyScalar(1 - 0.55 * deep);
      }
    }
    update(t) {
      super.update(t);
      // 两员武将脚下的圆影（跳起时变小变淡）
      const B = this.blobs, F = this.fighters;
      if (B && F) {
        let n = this.lpBlobs.length;
        const v = this._lpV || (this._lpV = new THREE.Vector3());
        for (const w of F) {
          const p = w.root && w.root.position;
          if (!p) continue;
          // 圆影跟着骨盆（人物模型侧转 3/4，身体不在 root 的正上方）
          const pb = w.fig && w.fig.bones && w.fig.bones.pelvis;
          if (pb) pb.getWorldPosition(v); else v.copy(p);
          const up = Math.max(0, p.y), k = 1 / (1 + up * 0.8);
          B.set(n++, v.x, this.height(v.x, v.z) + 0.02, v.z, 0.62 * k + 0.08, 0.32 * k + 0.05, 0.34 * k);
        }
        B.commit(n);
      }
    }
    dispose() {
      if (this.blobs) { this.blobs.dispose(); this.blobs = null; }
      if (this.mood) { try { this.mood.dispose(); } catch (e) { console.error(e); } this.mood = null; }
      // 实例化景物的几何体是 SG.LPProps 的缓存：只释放实例属性（父类对 instMeshes 调 dispose）与墨线
      for (const m of (this.lpS && this.lpS.meshes) || []) if (m.userData.outline) m.userData.outline.dispose();
      super.dispose();
    }
  }
  // 修订：LP 场地的曝光（太阳、天光的倍数；与攻击画面同一时刻的地面明度相当）
  ArenaLP.EXPOSURE = [0.85, 0.9];

  // ============================================================ 视图：特效 --
  const PART_VS = 'attribute vec4 aColor;\nattribute float aSize;\nuniform float uScale;\nvarying vec4 vColor;\nvoid main(){ vColor = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = max(1.0, aSize * uScale / max(0.05, -mv.z)); gl_Position = projectionMatrix * mv; }';
  const PART_FS = 'uniform sampler2D uMap;\nuniform float uSoft;\nvarying vec4 vColor;\nvoid main(){ float a = pow(texture2D(uMap, gl_PointCoord).a, uSoft) * vColor.a; if (a < 0.004) discard; gl_FragColor = vec4(vColor.rgb, a); }';
  class Particles {
    constructor(max, blending, soft, order) {
      this.max = max; this.parts = [];
      this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 4); this.size = new Float32Array(max);
      const g = new THREE.BufferGeometry();
      this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
      this.aCol = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
      this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('position', this.aPos); g.setAttribute('aColor', this.aCol); g.setAttribute('aSize', this.aSize);
      g.setDrawRange(0, 0);
      this.geometry = g;
      this.material = new THREE.ShaderMaterial({
        uniforms: { uMap: { value: SG.Gfx.softDotTexture }, uScale: { value: 400 }, uSoft: { value: soft } },
        vertexShader: PART_VS, fragmentShader: PART_FS, transparent: true, depthWrite: false, blending, fog: false,
      });
      this.points = new THREE.Points(g, this.material);
      this.points.frustumCulled = false;
      this.points.renderOrder = order;
    }
    add(p) {
      if (this.parts.length >= this.max) this.parts.shift();
      p.age = 0;
      this.parts.push(p);
    }
    update(dt, scale) {
      this.material.uniforms.uScale.value = scale;
      const P = this.parts;
      let n = 0;
      for (let i = 0; i < P.length; i++) {
        const p = P[i];
        p.age += dt;
        if (p.age >= p.life) continue;
        p.vy -= (p.grav || 0) * dt;
        if (p.drag) { const k = Math.max(0, 1 - p.drag * dt); p.vx *= k; p.vy *= k; p.vz *= k; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.floor && p.y < 0.02) { p.y = 0.02; p.vy = -p.vy * 0.3; p.vx *= 0.6; }
        P[n++] = p;
      }
      P.length = n;
      for (let i = 0; i < n; i++) {
        const p = P[i], t = p.age / p.life;
        this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
        this.col[i * 4] = p.r; this.col[i * 4 + 1] = p.g; this.col[i * 4 + 2] = p.b;
        const fin = p.fadeIn ? Math.min(1, t / p.fadeIn) : 1;
        this.col[i * 4 + 3] = p.a * (1 - Math.pow(t, p.ac || 1)) * fin;
        this.size[i] = p.size * (1 + ((p.grow || 0) * t));
      }
      this.geometry.setDrawRange(0, n);
      if (n > 0) { this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.aSize.needsUpdate = true; }
    }
    dispose() { this.geometry.dispose(); this.material.dispose(); }
  }

  const TRAIL_W = [0.12, 0.55, 0.9, 1.0], TRAIL_K = [0, 0.18, 0.8, 1.0];
  // 刀光的颜色（按招式）：缓存成 THREE.Color，不在每帧解析字符串
  const TRAIL_COLS = {};
  function trailCol(hex) { return TRAIL_COLS[hex] || (TRAIL_COLS[hex] = new THREE.Color(hex)); }
  // 刀光拖尾：记录兵器刃根与刃尖的轨迹，生成渐隐的叠加色带
  // 刀光拖尾（第三版修订）：每次推入新样本时，在上一样本与新样本之间按「绕刃根旋转」插入细分样本（刃尖走弧线而不是弦），
  // 不再是几段长直线拼成的白色纸扇；横向四列顶点：刃根一侧透明 → 中段淡 → 刃口亮 → 最外一道近白的亮芯；按样本年龄淡出
  class Trail {
    constructor(n) {
      this.n = n; this.base = []; this.tip = []; this.life = [];
      for (let i = 0; i < n; i++) { this.base.push(new THREE.Vector3()); this.tip.push(new THREE.Vector3()); this.life.push(0); }
      this.count = 0;
      const verts = n * 4;
      this.posA = new Float32Array(verts * 3); this.colA = new Float32Array(verts * 3);
      const idx = [];
      for (let i = 0; i < n - 1; i++) for (let c = 0; c < 3; c++) { const a = i * 4 + c, b = a + 1, d = a + 5, e = a + 4; idx.push(a, b, d, a, d, e); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(this.posA, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('color', new THREE.BufferAttribute(this.colA, 3).setUsage(THREE.DynamicDrawUsage));
      g.setIndex(idx);
      g.setDrawRange(0, 0);
      this.geometry = g;
      this.material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
      this.mesh = new THREE.Mesh(g, this.material);
      this.mesh.frustumCulled = false;
      this.mesh.renderOrder = 20;
      this.color = new THREE.Color(1, 1, 1);
      this.on = false;
      this._d0 = new THREE.Vector3(); this._d1 = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._qi = new THREE.Quaternion();
      this._b = new THREE.Vector3(); this._t = new THREE.Vector3(); this._p0 = new THREE.Vector3(); this._dd = new THREE.Vector3();
      this.live = false;
    }
    _shift(b, t, life) {
      const B = this.base, T = this.tip, L = this.life, last = this.n - 1;
      const rb = B[last], rt = T[last];
      for (let i = last; i > 0; i--) { B[i] = B[i - 1]; T[i] = T[i - 1]; L[i] = L[i - 1]; }
      B[0] = rb.copy(b); T[0] = rt.copy(t); L[0] = life;
      this.count = Math.min(this.n, this.count + 1);
    }
    // dt（可缺）：这一帧的规则时间——刃尖走得慢（不到每秒 3 米：架着不动的副手兵器、蓄势的停顿）的样本不亮
    push(b, t, dt) {
      // 定格（顿帧、暂停）时刃口不动：不推入重复样本（否则拖尾会塌成一条线）
      if (this.count > 0 && this.base[0].distanceToSquared(b) < 1e-8 && this.tip[0].distanceToSquared(t) < 1e-8) return;
      const lit = this.on && !(dt > 0 && this.count > 0 && this.tip[0].distanceToSquared(t) < 9 * dt * dt);
      if (lit && this.count > 0 && this.life[0] > 0) {
        const b0 = this.base[0], t0 = this.tip[0];
        const d0 = this._d0.subVectors(t0, b0), d1 = this._d1.subVectors(t, b);
        const l0 = d0.length(), l1 = d1.length();
        if (l0 > 1e-4 && l1 > 1e-4) {
          d0.multiplyScalar(1 / l0); d1.multiplyScalar(1 / l1);
          const ang = Math.acos(M.clamp(d0.dot(d1), -1, 1));
          const ns = Math.min(7, Math.max(1, Math.ceil(ang / 0.09)));
          if (ns > 1) {
            this._q.setFromUnitVectors(d0, d1);
            const p0 = this._p0.copy(b0), dd = this._dd.copy(d0);   // 临时量复用（每帧每条刀光都走这里，不新建对象）
            for (let s = 1; s < ns; s++) {
              const f = s / ns;
              this._qi.identity().slerp(this._q, f);
              this._b.lerpVectors(p0, b, f);
              this._t.copy(dd).applyQuaternion(this._qi).multiplyScalar(l0 + (l1 - l0) * f).add(this._b);
              this._shift(this._b, this._t, 1);
            }
          }
        }
      }
      this._shift(b, t, lit ? 1 : 0);
    }
    update(dt) {
      let any = false;
      for (let i = 0; i < this.n; i++) { this.life[i] = Math.max(0, this.life[i] - dt * 3.2); if (this.life[i] > 0) any = true; }
      // 没有可见的样本：不重写顶点、不上传（四条刀光大半时间是空的）
      if (!any) { if (this.live) { this.live = false; this.geometry.setDrawRange(0, 0); } return; }
      this.live = true;
      const c = this.color, P = this.posA, Cc = this.colA;
      const W = TRAIL_W, K = TRAIL_K;
      for (let i = 0; i < this.n; i++) {
        const age = i / (this.n - 1), k = this.life[i] * Math.pow(1 - age, 0.8);
        const B = this.base[i], T = this.tip[i];
        for (let q = 0; q < 4; q++) {
          const w = W[q], o = (i * 4 + q) * 3;
          P[o] = B.x + (T.x - B.x) * w; P[o + 1] = B.y + (T.y - B.y) * w; P[o + 2] = B.z + (T.z - B.z) * w;
          const kk = k * K[q];
          if (q === 3) { const wh = 0.55 * (1 - age); Cc[o] = (c.r * (1 - wh) + wh) * kk; Cc[o + 1] = (c.g * (1 - wh) + wh) * kk; Cc[o + 2] = (c.b * (1 - wh) + wh) * kk; }
          else { Cc[o] = c.r * kk; Cc[o + 1] = c.g * kk; Cc[o + 2] = c.b * kk; }
        }
      }
      this.geometry.attributes.position.needsUpdate = true;
      this.geometry.attributes.color.needsUpdate = true;
      this.geometry.setDrawRange(0, any && this.count > 1 ? (Math.min(this.count, this.n) - 1) * 18 : 0);
    }
    dispose() { this.geometry.dispose(); this.material.dispose(); }
  }

  // 命中闪光的四芒星贴图（模块级缓存，不随单挑释放）
  let starTex = null;
  function starTexture() {
    if (starTex) return starTex;
    const n = 64, data = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n * 2 - 1, v = (y + 0.5) / n * 2 - 1;
      const r = Math.hypot(u, v);
      const ray = Math.max(Math.exp(-Math.abs(u) * 18) * (1 - Math.abs(v)), Math.exp(-Math.abs(v) * 18) * (1 - Math.abs(u)));
      const a = M.clamp01(ray * 1.1 + Math.max(0, 1 - r * 2.2) ** 2);
      const i = (y * n + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255; data[i + 3] = Math.round(a * 255);
    }
    starTex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
    starTex.magFilter = THREE.LinearFilter; starTex.minFilter = THREE.LinearFilter;
    starTex.needsUpdate = true;
    return starTex;
  }
  // ============================================================ HUD 样式 --
  const KAI = (SG.Fonts && SG.Fonts.kai) || '"STKaiti","Kaiti SC","KaiTi","Songti SC","Noto Serif SC","WenQuanYi Zen Hei",serif';
  const SANS = ((SG.Fonts && SG.Fonts.kai) ? SG.Fonts.kai + ',' : '') + '"PingFang SC","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif,"WenQuanYi Zen Hei"';
  function injectStyle() {
    if (typeof document === 'undefined' || document.getElementById('sg-duel-game-style')) return;
    const s = document.createElement('style');
    s.id = 'sg-duel-game-style';
    s.textContent = `
.sgd{position:absolute;inset:0;pointer-events:none;overflow:hidden;color:#f5eddb;font-family:${SANS};
  --u:clamp(10px,min(1.2vw,2.15vh),18px);--b:clamp(54px,min(15.5vh,18vw),86px);--sal:0px;--sar:0px;--sab:0px;--sat:0px;
  -webkit-user-select:none;user-select:none;-webkit-touch-callout:none;touch-action:manipulation;z-index:5;}
.sgd.sgd-fixed{position:fixed;z-index:60;--sal:env(safe-area-inset-left,0px);--sar:env(safe-area-inset-right,0px);--sab:env(safe-area-inset-bottom,0px);--sat:env(safe-area-inset-top,0px);}
.sgd *{box-sizing:border-box;}
.sgd-vig{position:fixed;inset:-2px;pointer-events:none;background:radial-gradient(ellipse 75% 70% at 50% 52%,rgba(0,0,0,0) 55%,rgba(10,4,0,.42) 100%);}
.sgd-top{position:absolute;top:calc(var(--sat) + .7*var(--u));left:calc(var(--sal) + 1.1*var(--u));right:calc(var(--sar) + 1.1*var(--u));
  display:grid;grid-template-columns:1fr auto 1fr;column-gap:calc(1.1*var(--u));align-items:start;transition:opacity .35s ease, transform .35s ease;}
.sgd.sgd-nohud .sgd-top{opacity:0;transform:translateY(-1.2em);}
.sgd-side{display:flex;gap:calc(.8*var(--u));align-items:center;min-width:0;}
.sgd-side.b{flex-direction:row-reverse;}
.sgd-port{position:relative;width:calc(5.4*var(--u));height:calc(5.4*var(--u));flex:none;border-radius:calc(.7*var(--u));overflow:hidden;
  border:2px solid var(--fc);background:radial-gradient(circle at 50% 35%,#3a3040,#091918);box-shadow:0 0 0 1px rgba(0,0,0,.7),0 .3em 1em rgba(0,0,0,.55);}
.sgd-port>*{width:100%!important;height:100%!important;}
.sgd-port img{width:100%;height:100%;object-fit:cover;display:block;}
.sgd-port .sgd-medal{display:grid;place-items:center;width:100%;height:100%;font:700 calc(3*var(--u))/1 ${KAI};color:#fff3da;
  background:var(--fc);background:radial-gradient(circle at 50% 30%,color-mix(in srgb,var(--fc) 80%,#fff),color-mix(in srgb,var(--fc) 60%,#000));text-shadow:0 2px 0 rgba(0,0,0,.5);}
.sgd-side.hit .sgd-port{animation:sgd-shake .28s ease;}
.sgd-info{flex:1;min-width:0;display:flex;flex-direction:column;gap:calc(.32*var(--u));}
.sgd-side.b .sgd-info{align-items:flex-end;}
.sgd-name{display:flex;align-items:baseline;gap:calc(.6*var(--u));white-space:nowrap;}
.sgd-side.b .sgd-name{flex-direction:row-reverse;}
.sgd-name b{font:700 calc(1.7*var(--u))/1.05 ${KAI};color:#fff4dc;letter-spacing:.06em;text-shadow:0 2px 0 rgba(0,0,0,.75),0 0 10px rgba(0,0,0,.6);}
.sgd-war{font:700 max(11px,calc(.95*var(--u)))/1 ${SANS};color:#1a1208;background:linear-gradient(180deg,#ffe7a0,#d9a640);padding:.18em .45em;border-radius:.3em;
  box-shadow:0 1px 0 rgba(0,0,0,.6);letter-spacing:.04em;}
.sgd-war i{font-style:normal;opacity:.75;margin-right:.2em;}
.sgd-tag{font:600 max(11px,calc(.85*var(--u)))/1 ${SANS};color:#ffd98a;opacity:.9;}
.sgd-hp{position:relative;width:100%;height:calc(1.55*var(--u));transform:skewX(-22deg);background:linear-gradient(180deg,#071211,#0f2826);
  border:1px solid rgba(124, 116, 80, .54);box-shadow:0 0 0 1px rgba(0,0,0,.8),0 .2em .6em rgba(0,0,0,.5);overflow:hidden;}
.sgd-side.b .sgd-hp{transform:skewX(22deg);}
.sgd-hp i{position:absolute;top:0;bottom:0;left:0;width:calc(var(--v,1)*100%);}
.sgd-side.b .sgd-hp i{left:auto;right:0;}
.sgd-hp .trail{background:linear-gradient(180deg,#0f2825,#ff9a6a);}
.sgd-hp .fill{background:linear-gradient(180deg,#13322e 0%,#f2b33a 38%,#d9741c 70%,#a8460e 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.55);}
.sgd-hp.low .fill{background:linear-gradient(180deg,#ffb0a0 0%,#ff4a3a 40%,#b8180e 100%);animation:sgd-low .5s ease-in-out infinite alternate;}
.sgd-hp .fill::after{content:"";position:absolute;left:0;right:0;top:12%;height:22%;background:rgba(255,255,255,.35);}
.sgd-hp .tick{position:absolute;top:0;bottom:0;width:1px;background:rgba(0,0,0,.35);}
.sgd-rage{position:relative;width:78%;height:calc(.62*var(--u));transform:skewX(-22deg);background:rgba(0,0,0,.6);border:1px solid rgba(255,255,255,.2);overflow:hidden;}
.sgd-side.b .sgd-rage{transform:skewX(22deg);}
.sgd-rage i{position:absolute;top:0;bottom:0;left:0;width:calc(var(--v,0)*100%);background:linear-gradient(90deg,#5a1a9a,#d8389a 60%,#ff6a3a);}
.sgd-side.b .sgd-rage i{left:auto;right:0;background:linear-gradient(270deg,#5a1a9a,#d8389a 60%,#ff6a3a);}
.sgd-rage.full{border-color:rgba(124, 116, 80, .72);box-shadow:0 0 .7em rgba(124, 116, 80, .612);}
.sgd-rage.full i{background:linear-gradient(90deg,#ffd040,#13302d,#ffb020);background-size:200% 100%;animation:sgd-sweep .7s linear infinite;}
.sgd-ragerow{display:flex;align-items:center;gap:calc(.5*var(--u));width:100%;}
.sgd-side.b .sgd-ragerow{flex-direction:row-reverse;}
.sgd-ragelbl{font:700 max(11px,calc(.85*var(--u)))/1 ${KAI};color:#d8a8ff;white-space:nowrap;text-shadow:0 1px 0 #000;}
.sgd-ragelbl.full{color:#ffe08a;animation:sgd-blink .6s ease-in-out infinite alternate;}
.sgd-timer{position:relative;display:flex;flex-direction:column;align-items:center;gap:calc(.2*var(--u));}
.sgd-timer b{display:grid;place-items:center;width:calc(4.8*var(--u));height:calc(4.8*var(--u));border-radius:50%;
  background:radial-gradient(circle at 50% 35%,#3a2c34,#120c12 70%);border:2px solid #f3c969;box-shadow:0 0 0 2px rgba(0,0,0,.7),0 .3em 1em rgba(0,0,0,.6),inset 0 0 .8em rgba(243,201,105,.25);
  font:700 calc(2.35*var(--u))/1 ${KAI};color:#ffe9b0;text-shadow:0 2px 0 #4d1f05;font-variant-numeric:tabular-nums;}
.sgd-timer.low b{color:#ff8c73;animation:sgd-pulse .5s ease-in-out infinite alternate;}
.sgd-timer small{font:700 max(11px,calc(.85*var(--u)))/1 ${KAI};color:#f3c969;letter-spacing:.3em;text-shadow:0 1px 0 #000;padding-left:.3em;}
.sgd-combo{position:absolute;top:28%;display:flex;flex-direction:column;align-items:flex-start;opacity:0;transition:opacity .25s ease;}
.sgd-combo.a{left:calc(var(--sal) + 2.2*var(--u));}
.sgd-combo.b{right:calc(var(--sar) + 2.2*var(--u));align-items:flex-end;}
.sgd-combo.on{opacity:1;}
.sgd-combo b{font:italic 900 calc(4.2*var(--u))/1 ${KAI};background:linear-gradient(180deg,#fff6c8,#ffc23a 50%,#e0601a);-webkit-background-clip:text;background-clip:text;color:transparent;
  -webkit-text-stroke:1px rgba(60,20,0,.6);filter:drop-shadow(0 3px 0 rgba(0,0,0,.6));}
.sgd-combo span{font:700 calc(1.3*var(--u))/1 ${KAI};color:#ffe08a;letter-spacing:.2em;text-shadow:0 2px 0 #000;}
.sgd-combo.pop b{animation:sgd-pop .22s cubic-bezier(.17,.89,.32,1.4);}
@media (max-height:540px){.sgd-combo{top:36%;}}   /* 手机横屏：让开左上角的人物台词气泡 */
.sgd-ann{position:absolute;left:0;right:0;top:36%;text-align:center;pointer-events:none;}
.sgd-ann>div{display:inline-block;font:700 calc(6*var(--u))/1 ${KAI};letter-spacing:.18em;padding-left:.18em;color:#fff2c8;
  text-shadow:0 .06em 0 #6a1a0a,0 0 .3em rgba(255,120,40,.6),0 .12em .3em rgba(0,0,0,.8);animation:sgd-ann 1s cubic-bezier(.2,.8,.2,1) both;}
.sgd-ann>div.small{font-size:calc(3*var(--u));}
.sgd-ann>div.red{color:#ff6a50;text-shadow:0 .06em 0 #2a0000,0 0 .4em rgba(255,40,20,.6),0 .12em .3em rgba(0,0,0,.8);}
.sgd-ann small{display:block;font:600 calc(1.2*var(--u))/1.4 ${SANS};letter-spacing:.1em;color:#f5eddb;margin-top:.5em;text-shadow:0 1px 3px #000;}
.sgd-legend{position:absolute;left:50%;bottom:calc(var(--sab) + .9*var(--u));transform:translateX(-50%);display:flex;flex-wrap:wrap;justify-content:center;gap:calc(.35*var(--u)) calc(.9*var(--u));
  padding:.45em .9em;border-radius:.6em;background:rgba(12,10,16,.55);border:1px solid rgba(243,201,105,.25);font:600 calc(.95*var(--u))/1.2 ${SANS};color:#e8dfca;white-space:nowrap;transition:opacity .3s ease;}
.sgd-legend span{display:inline-flex;align-items:center;gap:.3em;}
.sgd-k{display:inline-grid;place-items:center;min-width:1.7em;height:1.7em;padding:0 .35em;border-radius:.3em;background:linear-gradient(180deg,#f5ecd8,#cfc3a6);color:#1a1410;
  font:700 .9em/1 ${SANS};box-shadow:0 2px 0 #6a5a40,0 3px 3px rgba(0,0,0,.4);}
.sgd-k.r{background:linear-gradient(180deg,#ffb0a0,#e0503a);color:#fff;box-shadow:0 2px 0 #7a1a10,0 3px 3px rgba(0,0,0,.4);}
.sgd-touchhint{position:absolute;left:50%;bottom:calc(var(--sab) + .5*var(--u));transform:translateX(-50%);font:600 max(11px,calc(.9*var(--u)))/1.2 ${SANS};color:rgba(245,237,219,.75);
  white-space:nowrap;text-shadow:0 1px 2px #000;}
.sgd-pad,.sgd-btns{position:absolute;bottom:calc(var(--sab) + .9*var(--u));pointer-events:auto;touch-action:none;transition:opacity .3s ease;}
.sgd-pad{left:calc(var(--sal) + 1.3*var(--u));width:calc(var(--b)*2.25);height:calc(var(--b)*2.05);}
.sgd-pad.v4::before{content:"";position:absolute;left:calc(var(--b)*-.5);right:calc(var(--b)*-.85);top:calc(var(--b)*-.7);bottom:calc(var(--b)*-.3);}
.sgd-btns.v4 .sgd-tb::after{content:"";position:absolute;inset:-7px;border-radius:50%;}
.sgd-btns{right:calc(var(--sar) + 1.3*var(--u));width:calc(var(--b)*3.5);height:calc(var(--b)*2.3);pointer-events:none;}
.sgd-btns .sgd-tb{pointer-events:auto;}
@media (max-aspect-ratio:1/1){.sgd-touchhint,.sgd-tag{display:none;}}
.sgd-tb{position:absolute;display:grid;place-items:center;width:var(--b);height:var(--b);border-radius:50%;
  background:radial-gradient(circle at 50% 35%,rgba(70,60,80,.55),rgba(14,12,20,.55));border:2px solid rgba(243,201,105,.6);
  box-shadow:0 .2em .6em rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.15);color:#fff4dc;font:700 calc(var(--b)*.3)/1 ${KAI};
  text-shadow:0 1px 2px #000;transition:transform .06s ease, background .06s ease;-webkit-tap-highlight-color:transparent;}
.sgd-tb.dir{font:700 calc(var(--b)*.36)/1 ${SANS};}
.sgd-tb .gl{display:block;font-size:.62em;line-height:1;margin-bottom:-.1em;text-shadow:0 0 .2em rgba(0,0,0,.6);}
.sgd-tb.ovh{border-color:rgba(124, 116, 80, .612);background:radial-gradient(circle at 50% 35%,rgba(224,162,74,.7),rgba(120,40,24,.65));}
.sgd-tb.gd{width:calc(var(--b)*.8);height:calc(var(--b)*.8);font-size:calc(var(--b)*.26);}
.sgd-tb.on{transform:scale(.92);background:radial-gradient(circle at 50% 35%,rgba(243,201,105,.75),rgba(140,90,30,.6));
  box-shadow:0 0 0 3px rgba(124, 116, 80, .684),0 0 1em .25em rgba(124, 116, 80, .54);border-color:rgba(124, 116, 80, .72);}
.sgd-tb.big{width:calc(var(--b)*1.18);height:calc(var(--b)*1.18);font-size:calc(var(--b)*.34);border-color:rgba(124, 116, 80, .612);background:radial-gradient(circle at 50% 35%,rgba(200,56,44,.75),rgba(80,14,10,.65));}
.sgd-tb.sp{border-color:rgba(200,160,255,.5);color:rgba(255,255,255,.55);}
.sgd-tb.sp.ready{border-color:rgba(124, 116, 80, .72);color:#fff;background:radial-gradient(circle at 50% 35%,rgba(255,210,90,.85),rgba(160,60,20,.75));animation:sgd-glow .6s ease-in-out infinite alternate;}
.sgd-tb.pa{border-color:rgba(150,210,255,.8);background:radial-gradient(circle at 50% 35%,rgba(70,110,160,.6),rgba(10,18,34,.62));color:#e6f4ff;}
.sgd-tb.pa .cd{position:absolute;inset:-6px;border-radius:50%;pointer-events:none;
  background:conic-gradient(#9fd8ff calc(var(--p,1)*360deg),rgba(255,255,255,.12) 0);
  -webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 5px),#000 calc(100% - 4px));mask:radial-gradient(farthest-side,transparent calc(100% - 5px),#000 calc(100% - 4px));}
.sgd-tb.pa:not(.ready){color:rgba(230,244,255,.45);border-color:rgba(150,210,255,.3);}
.sgd-tb.pa.ready .cd{background:#bfe6ff;box-shadow:0 0 .6em rgba(160,215,255,.9);}
.sgd-tb.pa.flash{animation:sgd-paflash .45s ease-out;}
.sgd-pchip{position:relative;display:inline-grid;place-items:center;flex:none;width:calc(1.75*var(--u));height:calc(1.75*var(--u));border-radius:50%;
  font:700 max(10px,calc(.95*var(--u)))/1 ${KAI};color:rgba(230,244,255,.5);background:rgba(10,16,30,.7);}
.sgd-pchip::before{content:"";position:absolute;inset:-2px;border-radius:50%;background:conic-gradient(#9fd8ff calc(var(--p,1)*360deg),rgba(255,255,255,.14) 0);
  -webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 3px),#000 calc(100% - 2px));mask:radial-gradient(farthest-side,transparent calc(100% - 3px),#000 calc(100% - 2px));}
.sgd-pchip.ready{color:#e6f4ff;box-shadow:0 0 .45em rgba(160,215,255,.75);}
.sgd-pchip.ready::before{background:#bfe6ff;}
.sgd-pchip.ctr{color:#2a1600;background:radial-gradient(circle,#13302d,#ffb020);box-shadow:0 0 .8em rgba(124, 116, 80, .72);animation:sgd-blink .18s ease-in-out infinite alternate;}
.sgd-pchip.ctr::before{background:#ffd860;}
.sgd.sgd-compact .sgd-pchip{width:max(24px,calc(2.3*var(--u)));height:max(24px,calc(2.3*var(--u)));font-size:max(12px,calc(1.15*var(--u)));background:rgba(8,14,28,.85);}
.sgd.sgd-compact .sgd-pchip::before{inset:-3px;background:conic-gradient(#c4e8ff calc(var(--p,1)*360deg),rgba(255,255,255,.22) 0);
  -webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 4px),#000 calc(100% - 3px));mask:radial-gradient(farthest-side,transparent calc(100% - 4px),#000 calc(100% - 3px));}
.sgd.sgd-compact .sgd-pchip.ready::before{background:#dff3ff;}
.sgd.sgd-compact .sgd-pchip.ctr::before{background:#ffd860;}
.sgd-k.pk{background:linear-gradient(180deg,#d8f0ff,#8cc4f0);box-shadow:0 2px 0 #2a5a80,0 3px 3px rgba(0,0,0,.4);}
.sgd-k.pk.cool{opacity:.4;}
.sgd-dmg.lbl.parry{font-size:calc(3.4*var(--u));color:#fff2c8;letter-spacing:.14em;text-shadow:0 .06em 0 #6a1a0a,0 0 .35em rgba(255,150,40,.75),0 .1em .3em rgba(0,0,0,.85),0 0 1px #000;}
.sgd-edge{position:fixed;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse at center,rgba(255,230,160,0) 55%,rgba(255,214,120,.55) 85%,rgba(14, 37, 34, .9) 100%);}
.sgd-dmg.lbl.ctr{font-size:calc(2.1*var(--u));color:#ffd860;text-shadow:0 2px 0 #4a1a00,0 0 .45em rgba(255,170,40,.9);}
.sgd-dmg.lbl.crit{font-size:calc(2.3*var(--u));color:#ffd24d;letter-spacing:.12em;-webkit-text-stroke:1px #3a2008;paint-order:stroke fill;text-shadow:0 .06em 0 #3a2008,0 0 .4em rgba(255,190,60,.8);}
.sgd-dmg.crit{color:#ffe27a;-webkit-text-stroke:1px #3a2008;paint-order:stroke fill;}
.sgd-dmg.lbl.miss{color:#c8c0d8;font-size:calc(1.25*var(--u));}
.sgd-skip{position:absolute;right:calc(var(--sar) + 1.2*var(--u));top:calc(var(--sat) + 7.6*var(--u));pointer-events:auto;cursor:pointer;
  font:700 calc(1.05*var(--u))/1 ${SANS};color:#fff4dc;background:rgba(12,10,16,.65);border:1px solid rgba(243,201,105,.6);border-radius:2em;padding:.6em 1.1em;min-height:44px;display:flex;align-items:center;gap:.4em;}
.sgd-watch{position:absolute;left:50%;top:calc(var(--sat) + 7.8*var(--u));transform:translateX(-50%);font:700 calc(1*var(--u))/1 ${KAI};letter-spacing:.3em;color:#f3c969;text-shadow:0 1px 3px #000;}
.sgd-card{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);pointer-events:auto;cursor:pointer;width:min(92vw,calc(46*var(--u)));max-height:92%;overflow:hidden;
  background:linear-gradient(180deg,rgba(14, 39, 37, .94),rgba(6, 16, 16, .94));border:1px solid rgba(124, 116, 80, .54);border-radius:calc(1*var(--u));
  box-shadow:0 1em 3em rgba(0,0,0,.6),inset 0 0 0 1px rgba(124, 116, 80, .13);padding:calc(1.2*var(--u)) calc(1.6*var(--u));animation:sgd-cardin .35s cubic-bezier(.2,.8,.2,1) both;}
.sgd-card h2{margin:0 0 .5em;text-align:center;font:700 calc(2*var(--u))/1.1 ${KAI};letter-spacing:.4em;padding-left:.4em;color:#f3c969;text-shadow:0 2px 0 #4d1f05;}
.sgd-card .vs{text-align:center;font:600 calc(1*var(--u))/1.4 ${SANS};color:#d8cfbb;margin-bottom:.7em;}
.sgd-card .vs b{color:#ffe08a;}
.sgd-rows{display:grid;grid-template-columns:auto 1fr;gap:calc(.45*var(--u)) calc(1*var(--u));align-items:center;font:600 calc(1.05*var(--u))/1.25 ${SANS};}
.sgd-rows .keys{display:flex;gap:.3em;justify-content:flex-end;flex-wrap:nowrap;white-space:nowrap;}
.sgd-rows .desc small{color:#ada392;font-weight:500;margin-left:.4em;}
.sgd-card .go{margin-top:.9em;text-align:center;font:700 calc(1.25*var(--u))/1 ${KAI};letter-spacing:.3em;color:#fff4dc;animation:sgd-blink .7s ease-in-out infinite alternate;}
.sgd-tl{display:grid;grid-template-columns:1fr 1fr;gap:calc(1*var(--u));}
.sgd-tl>div{display:flex;flex-direction:column;gap:.5em;font:600 calc(1*var(--u))/1.3 ${SANS};}
.sgd-tl .row{display:flex;align-items:center;gap:.6em;}
.sgd-tl .row small{display:block;color:#ada392;font-weight:500;font-size:.88em;}
.sgd-seq{margin-top:.8em;padding-top:.7em;border-top:1px solid rgba(243,201,105,.22);text-align:center;font:600 calc(1.15*var(--u))/1.3 ${SANS};letter-spacing:.08em;}
.sgd-seq i{font:700 .9em/1 ${KAI};font-style:normal;color:#f3c969;margin-right:.8em;letter-spacing:.2em;}
.sgd-seq small{display:block;margin-top:.25em;color:#ada392;font-weight:500;font-size:.8em;letter-spacing:0;}
.sgd-chip{display:inline-grid;place-items:center;min-width:2.6em;height:2.6em;border-radius:50%;border:2px solid rgba(243,201,105,.7);background:rgba(40,34,48,.8);font:700 .9em/1 ${KAI};color:#fff4dc;flex:none;}
.sgd-chip.big{background:rgba(160,40,30,.85);border-color:rgba(124, 116, 80, .612);}
.sgd-chip.pa{background:rgba(40,70,110,.85);border-color:rgba(150,210,255,.85);}
.sgd-chip.sk{background:rgba(21, 57, 54, .85);border-color:var(--v6-gold,rgba(124, 116, 80, .72));}
.sgd-vs{position:absolute;inset:0;display:flex;align-items:flex-end;justify-content:center;gap:calc(3*var(--u));pointer-events:none;padding-bottom:calc(var(--sab) + 4.5*var(--u));}
/* VS 卡放在下三分之一、垫一层暗色渐变：不压住上方亮相的 3D 武将，武力 / 兵器一行也有底 */
.sgd-vs::before{content:"";position:absolute;left:0;right:0;bottom:0;height:min(58%,calc(30*var(--u)));pointer-events:none;
  background:linear-gradient(0deg,rgba(4, 10, 10, .78) 0%,rgba(4, 10, 10, .5) 45%,rgba(150, 180, 160, 0) 100%);animation:sgd-vsbg .4s ease-out both;}
.sgd-vs .x{align-self:center;margin-bottom:calc(3.2*var(--u));}
.sgd-vs .p{display:flex;flex-direction:column;align-items:center;gap:.4em;animation:sgd-vsl .55s cubic-bezier(.2,.8,.2,1) both;}
.sgd-vs .p.b{animation-name:sgd-vsr;}
.sgd-vs .p .sgd-port{width:calc(10*var(--u));height:calc(10*var(--u));border-width:3px;}
.sgd-vs .p .n{font:700 calc(2.4*var(--u))/1 ${KAI};letter-spacing:.12em;color:#fff4dc;text-shadow:0 3px 0 #000,0 0 12px rgba(0,0,0,.7);}
.sgd-vs .p .w{font:700 calc(1.05*var(--u))/1 ${SANS};color:#ffe08a;text-shadow:0 1px 2px #000;}
.sgd-vs .x{font:900 italic calc(5.5*var(--u))/1 ${KAI};color:#fff;text-shadow:0 0 .2em #ff5030,0 .08em 0 #6a1000;animation:sgd-vsx .6s .25s cubic-bezier(.17,.89,.32,1.4) both;}
.sgd-cut{position:absolute;left:-10%;right:-10%;top:40%;height:calc(9*var(--u));transform:translateY(-50%) rotate(-4deg);display:flex;align-items:center;gap:calc(1.5*var(--u));
  padding:0 16%;background:linear-gradient(90deg,rgba(0,0,0,0),var(--sc) 18%,var(--sc) 82%,rgba(0,0,0,0));animation:sgd-cutl .9s cubic-bezier(.2,.8,.2,1) both;}
.sgd-cut.b{flex-direction:row-reverse;animation-name:sgd-cutr;}
.sgd-cut .sgd-port{width:calc(7.6*var(--u));height:calc(7.6*var(--u));border-color:rgba(124, 116, 80, .72);}
.sgd-cut .t{display:flex;flex-direction:column;gap:.15em;}
.sgd-cut.b .t{align-items:flex-end;}
.sgd-cut .t small{font:700 calc(1.1*var(--u))/1 ${SANS};letter-spacing:.3em;color:rgba(255,255,255,.85);text-shadow:0 1px 2px #000;}
.sgd-cut .t b{font:900 calc(4.4*var(--u))/1 ${KAI};letter-spacing:.1em;color:#fff;text-shadow:0 .06em 0 rgba(0,0,0,.7),0 0 .3em rgba(255,255,255,.4);white-space:nowrap;}
.sgd-win{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;}
.sgd-win .w{position:relative;display:flex;flex-direction:column;align-items:center;}
.sgd-win .ink{position:absolute;left:50%;top:44%;width:calc(26*var(--u));height:calc(26*var(--u));transform:translate(-50%,-50%);animation:sgd-ink .5s ease-out both;}
.sgd-win .g{position:relative;font:900 calc(17*var(--u))/1 ${KAI};color:#c8221a;filter:url(#sgd-rough);
  text-shadow:0 0 0 #000,.02em .03em 0 rgba(60,0,0,.65);animation:sgd-stamp .45s cubic-bezier(.2,1.4,.4,1) both;}
.sgd-win.lose .g{color:#ded2b6;}
.sgd-win .n{position:relative;margin-top:-.2em;font:700 calc(2.4*var(--u))/1.2 ${KAI};letter-spacing:.2em;color:#fff4dc;text-shadow:0 3px 0 #000,0 0 12px rgba(0,0,0,.8);animation:sgd-fadeup .5s .3s both;}
.sgd-win .s{position:relative;font:600 calc(1.1*var(--u))/1.4 ${SANS};color:#e8dfca;text-shadow:0 1px 3px #000;animation:sgd-fadeup .5s .45s both;}
.sgd-win .h{position:relative;margin-top:.8em;font:600 calc(.95*var(--u))/1 ${SANS};color:rgba(245,237,219,.7);animation:sgd-fadeup .5s .9s both;}
.sgd-dmg{position:absolute;left:0;top:0;font:900 italic calc(1.6*var(--u))/1 ${SANS};color:#fff;text-shadow:0 2px 0 #000,0 0 6px rgba(0,0,0,.8);white-space:nowrap;will-change:transform,opacity;}
.sgd-dmg.g{color:#9cc8ff;font-size:calc(1.2*var(--u));}
.sgd-dmg.big{color:#ffd040;font-size:calc(2.1*var(--u));}
.sgd-dmg.lbl{font:700 calc(1.4*var(--u))/1 ${KAI};font-style:normal;color:#ff9a6a;letter-spacing:.1em;}
.sgd-flash{position:fixed;inset:-20px;background:#0c1f1d;opacity:0;pointer-events:none;}
.sgd-fade{position:fixed;inset:0;background:#040a0a;opacity:0;pointer-events:auto;z-index:70;transition:opacity .3s ease;}
.sgd-fade.off{pointer-events:none;}
html.sgd-on .sg-screens>:not(.sgd){visibility:hidden!important;}
.sgd.sgd-compact .sgd-name b{font-size:calc(1.55*var(--u));}
.sgd.sgd-compact .sgd-legend{font-size:max(11px,calc(.85*var(--u)));padding:.3em .7em;gap:calc(.25*var(--u)) calc(.6*var(--u));bottom:calc(var(--sab) + .4*var(--u));}
.sgd.sgd-compact .sgd-skip{top:calc(var(--sat) + 6.8*var(--u));}
@media (max-height:540px){
  .sgd-card{--u:12px;padding:calc(.9*var(--u)) calc(1.3*var(--u));width:min(94vw,calc(64*var(--u)));}
  .sgd-card .sgd-chip{font-size:max(11px,.9em);}
  .sgd-card h2{margin-bottom:.3em;}
  .sgd-card .vs{margin-bottom:.4em;}
  .sgd-ann{top:30%;}
  .sgd-vs{padding-bottom:calc(var(--sab) + 2.2*var(--u));}
  .sgd-vs .p .sgd-port{width:calc(7.6*var(--u));height:calc(7.6*var(--u));}
  .sgd-vs .x{font-size:calc(4.4*var(--u));margin-bottom:calc(2.4*var(--u));}
}
/* ---- 第四版 HUD（COMBAT-V4 §8.8 连击 k/5、招式谱条、§8.7 终结技名与「五式·成」、§12.3 招式提示）：纸面、墨线、暖色 ---- */
.sgd-combo em{font:700 calc(1.05*var(--u))/1 ${SANS};font-style:normal;color:#f3e2b8;letter-spacing:.08em;margin-top:.35em;text-shadow:0 1px 0 #000,0 0 4px rgba(0,0,0,.7);}
.sgd-combo em:empty{display:none;}
#ui .sgd-combo b{color:transparent;}
.sgd-seal8{position:absolute;top:calc(28% + .6*var(--u));font:700 calc(1.15*var(--u))/1 ${KAI};color:#fff4e0;background:#b8321e;border:2px solid #7a1a0c;border-radius:.25em;
  padding:.32em .5em;letter-spacing:.12em;box-shadow:0 .15em .4em rgba(0,0,0,.5),inset 0 0 0 1px rgba(255,220,180,.35);opacity:0;pointer-events:none;}
.sgd-seal8.a{left:calc(var(--sal) + 8.4*var(--u));}
.sgd-seal8.b{right:calc(var(--sar) + 8.4*var(--u));}
.sgd-seal8.on{animation:sgd-stamp8 2.6s cubic-bezier(.2,.8,.2,1) both;}
.sgd-fin{position:absolute;top:44%;display:flex;flex-direction:column;gap:.25em;pointer-events:none;animation:sgd-finl .9s cubic-bezier(.2,.8,.2,1) both;}
.sgd-fin.a{left:calc(var(--sal) + 5.5*var(--u));align-items:flex-start;}
.sgd-fin.b{right:calc(var(--sar) + 5.5*var(--u));align-items:flex-end;animation-name:sgd-finr;}
.sgd-fin em{font:700 max(11px,calc(1*var(--u)))/1 ${SANS};font-style:normal;letter-spacing:.3em;color:#f3c969;text-shadow:0 1px 2px #000;}
.sgd-fin strong{font:900 calc(3.4*var(--u))/1 ${KAI};letter-spacing:.12em;color:#fff2c8;white-space:nowrap;-webkit-text-stroke:1px #2a1408;paint-order:stroke fill;
  text-shadow:0 .06em 0 #3a1a08,0 0 .35em rgba(255,190,90,.6),0 .1em .3em rgba(0,0,0,.8);}
.sgd-rib{--rs:clamp(30px,2.6*var(--u),44px);position:absolute;left:50%;bottom:calc(var(--sab) + 3.6*var(--u));transform:translateX(-50%);display:flex;align-items:center;gap:5px;padding:6px 10px calc(var(--rs)*.5);border-radius:8px;
  background:linear-gradient(180deg,rgba(8, 23, 22, .62),rgba(5, 14, 13, .5));box-shadow:0 3px 12px rgba(0,0,0,.45),inset 0 0 0 1px rgba(124, 116, 80, .23);pointer-events:none;transition:opacity .3s ease;}
.sgd-rib.idle{opacity:.78;}
.sgd-rib.off{opacity:0;}
.sgd-rib i{position:relative;flex:none;width:var(--rs);height:var(--rs);display:grid;place-items:center;font-style:normal;color:var(--gc);border-radius:50%;
  background:rgba(15, 39, 36, .94);border:2px solid rgba(8, 28, 27, .8);box-shadow:0 1px 3px rgba(0,0,0,.45);transition:transform .12s ease,box-shadow .12s ease;}
.sgd-rib i em{font:700 calc(var(--rs)*.52)/1 ${KAI};font-style:normal;}
.sgd-rib i kbd{position:absolute;right:-5px;bottom:-5px;min-width:1.45em;height:1.45em;padding:0 .2em;display:grid;place-items:center;box-sizing:border-box;border-radius:4px;
  font:800 calc(var(--rs)*.34)/1 ${SANS};color:#fff6e2;background:#2a1a10;border:1px solid rgba(236,206,150,.7);box-shadow:0 1px 2px rgba(0,0,0,.5);}
.sgd-rib i.skip{opacity:.32;}
.sgd-rib i.ink{background:var(--gc);color:#fff8e6;border-color:#071918;}
.sgd-rib i.blk{background:linear-gradient(180deg,rgba(15, 39, 36, .94) 50%,var(--gc) 50%);}
/* 正在出的这一式：抬起、金边 */
.sgd-rib i.cur{transform:translateY(-3px) scale(1.12);border-color:rgba(124, 116, 80, .72);box-shadow:0 0 0 2px rgba(124, 116, 80, .396),0 0 14px rgba(124, 116, 80, .504),0 2px 4px rgba(0,0,0,.5);}
/* 下一式：时机圈从外面缩进来，缩到格子上就是正好的节拍；收键期间（now）格子发亮跳动，余裕里慢慢淡（--fade） */
.sgd-rib i .rg{position:absolute;inset:-3px;border-radius:50%;border:3px solid rgba(124, 116, 80, .72);opacity:0;transform:scale(calc(1 + 1.3*var(--k,1)));pointer-events:none;box-shadow:0 0 8px rgba(124, 116, 80, .576);}
.sgd-rib i.fin .rg{border-radius:6px;}
.sgd-rib i.next .rg{opacity:calc(.45 + .55*(1 - var(--k,1)));}
.sgd-rib i.next.now{animation:sgd-ribp .2s ease-in-out infinite alternate;box-shadow:0 0 0 3px rgba(124, 116, 80, .72),0 0 18px rgba(124, 116, 80, .684);opacity:calc(.35 + .65*var(--fade,1));}
.sgd-rib i.next.now .rg{border-color:rgba(124, 116, 80, .72);}
/* 键已记下（含提前按下）：绿勾 */
.sgd-rib i.lock{box-shadow:0 0 0 3px #7fe08a,0 0 14px rgba(120,230,140,.85);}
.sgd-rib i.lock::before{content:"✓";position:absolute;left:-6px;top:-8px;width:1.2em;height:1.2em;display:grid;place-items:center;border-radius:50%;font:900 calc(var(--rs)*.34)/1 ${SANS};color:#fff;background:#2f9a48;box-shadow:0 1px 2px rgba(0,0,0,.5);}
.sgd-rib i.miss{color:rgba(222, 210, 182, .75);}
.sgd-rib i.miss::before,.sgd-rib i.brk::before{content:"✕";position:absolute;inset:0;display:grid;place-items:center;font:900 calc(var(--rs)*.75)/1 ${SANS};font-style:normal;}
.sgd-rib i.miss::before{color:#ea837b;}
.sgd-rib i.brk::before{color:#f6ecd6;font-size:calc(var(--rs)*.9);text-shadow:0 0 2px rgba(2, 16, 16, .85);}
.sgd-rib i[data-m]::after{content:attr(data-m);position:absolute;left:50%;top:100%;transform:translate(-50%,6px);font:800 calc(var(--rs)*.34)/1 ${KAI};font-style:normal;white-space:nowrap;text-shadow:0 1px 1px #000,0 0 3px #000;}
.sgd-rib i.m-on::after{color:#ffd24d;}
.sgd-rib i.m-late::after{color:#d8d0c4;}
.sgd-rib i.fin{width:auto;min-width:var(--rs);padding:0 8px 0 6px;border-radius:6px;display:flex;gap:4px;border:2px solid #8a2a18;box-shadow:0 0 0 1px rgba(124, 116, 80, .288),0 1px 3px rgba(0,0,0,.45);}
.sgd-rib i.fin span{font:700 calc(var(--rs)*.4)/1 ${KAI};color:#ffc9a8;text-shadow:0 1px 2px #000;letter-spacing:.04em;white-space:nowrap;}
.sgd-rib i.fin.ink span{color:#fff4dc;}
.sgd-rib .sep{flex:none;font:700 calc(var(--rs)*.45)/1 ${SANS};color:rgba(236,206,150,.75);}
.sgd-rib .sep.fin{color:#f0a050;}
/* 连段横幅：谱条上方，连段发动 / 第几式 / 终结技 / 断 */
.sgd-chain{position:absolute;left:50%;bottom:calc(100% + 6px);transform:translateX(-50%);display:flex;align-items:baseline;gap:.5em;white-space:nowrap;opacity:0;transition:opacity .25s ease;}
.sgd-chain.on{opacity:1;}
.sgd-chain b{font:italic 900 calc(var(--rs)*.95)/1 ${KAI};letter-spacing:.06em;background:linear-gradient(180deg,#fff6c8,#ffc23a 55%,#e0601a);-webkit-background-clip:text;background-clip:text;color:transparent;
  filter:drop-shadow(0 2px 0 #2a1206) drop-shadow(0 0 6px rgba(255,170,60,.55));}
.sgd-chain span{font:800 calc(var(--rs)*.5)/1 ${SANS};color:#ffe9b0;letter-spacing:.06em;text-shadow:0 1px 0 #000,0 0 4px rgba(0,0,0,.8);}
.sgd-chain.k-fin b{background:linear-gradient(180deg,#0c1f1d,#ffd060 45%,#ff5a2a);-webkit-background-clip:text;background-clip:text;}
.sgd-chain.k-brk b{background:none;color:#e9e1d4;filter:drop-shadow(0 2px 0 #000);}
.sgd-chain.k-brk span{color:#f1c4b8;}
.sgd-chain.pop b{animation:sgd-pop .22s cubic-bezier(.17,.89,.32,1.4);}
#ui .sgd-chain b{color:transparent;}
#ui .sgd-chain.k-brk b{color:#e9e1d4;}
.sgd.sgd-compact .sgd-rib{bottom:calc(var(--sab) + 3*var(--u));--rs:clamp(28px,2.4*var(--u),38px);}
.sgd.sgd-touch .sgd-rib{bottom:calc(var(--sab) + 2.3*var(--u));}
.sgd-hint{position:absolute;left:0;top:0;width:30px;height:30px;opacity:0;pointer-events:none;will-change:transform,opacity;}
.sgd-hint span{display:grid;place-items:center;width:100%;height:100%;font:700 18px/1 ${KAI};color:var(--gc);border-radius:50%;background:rgba(250,242,224,.92);
  border:2px solid var(--gc);box-shadow:0 0 .55em var(--gc),0 2px 4px rgba(0,0,0,.5);animation:sgd-ribp .16s ease-in-out infinite alternate;}
@keyframes sgd-ribp{from{transform:scale(1);filter:brightness(1)}to{transform:scale(1.16);filter:brightness(1.25)}}
@keyframes sgd-stamp8{0%{opacity:0;transform:scale(2.4) rotate(-6deg)}12%{opacity:1;transform:scale(1) rotate(-6deg)}85%{opacity:1;transform:scale(1) rotate(-6deg)}100%{opacity:0;transform:scale(1) rotate(-6deg)}}
@keyframes sgd-finl{0%{opacity:0;transform:translateX(-2.5em)}20%{opacity:1;transform:none}78%{opacity:1;transform:translateX(.3em)}100%{opacity:0;transform:translateX(.8em)}}
@keyframes sgd-finr{0%{opacity:0;transform:translateX(2.5em)}20%{opacity:1;transform:none}78%{opacity:1;transform:translateX(-.3em)}100%{opacity:0;transform:translateX(-.8em)}}
@keyframes sgd-paflash{0%{transform:scale(1.25);box-shadow:0 0 1.6em rgba(160,220,255,1)}100%{transform:scale(1);box-shadow:none}}
@keyframes sgd-shake{0%,100%{transform:translateX(0)}20%{transform:translateX(-5px)}40%{transform:translateX(5px)}60%{transform:translateX(-3px)}80%{transform:translateX(2px)}}
@keyframes sgd-low{from{filter:brightness(1)}to{filter:brightness(1.35)}}
@keyframes sgd-sweep{from{background-position:0 0}to{background-position:200% 0}}
@keyframes sgd-blink{from{opacity:.55}to{opacity:1}}
@keyframes sgd-pulse{from{transform:scale(1)}to{transform:scale(1.08)}}
@keyframes sgd-pop{0%{transform:scale(1.6)}100%{transform:scale(1)}}
@keyframes sgd-glow{from{box-shadow:0 0 .3em rgba(255,200,80,.5)}to{box-shadow:0 0 1.2em rgba(255,200,80,1)}}
@keyframes sgd-ann{0%{opacity:0;transform:scale(2.2);filter:blur(6px)}18%{opacity:1;transform:scale(1);filter:blur(0)}80%{opacity:1;transform:scale(1.04)}100%{opacity:0;transform:scale(1.1)}}
@keyframes sgd-cardin{from{opacity:0;transform:translate(-50%,-44%) scale(.96)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}
@keyframes sgd-vsl{from{opacity:0;transform:translateX(-40vw)}to{opacity:1;transform:none}}
@keyframes sgd-vsr{from{opacity:0;transform:translateX(40vw)}to{opacity:1;transform:none}}
@keyframes sgd-vsbg{from{opacity:0}to{opacity:1}}
@keyframes sgd-vsx{from{opacity:0;transform:scale(3)}to{opacity:1;transform:scale(1)}}
@keyframes sgd-cutl{0%{opacity:0;transform:translate(-30%,-50%) rotate(-4deg)}18%{opacity:1;transform:translate(0,-50%) rotate(-4deg)}82%{opacity:1;transform:translate(3%,-50%) rotate(-4deg)}100%{opacity:0;transform:translate(25%,-50%) rotate(-4deg)}}
@keyframes sgd-cutr{0%{opacity:0;transform:translate(30%,-50%) rotate(-4deg)}18%{opacity:1;transform:translate(0,-50%) rotate(-4deg)}82%{opacity:1;transform:translate(-3%,-50%) rotate(-4deg)}100%{opacity:0;transform:translate(-25%,-50%) rotate(-4deg)}}
@keyframes sgd-ink{from{opacity:0;transform:translate(-50%,-50%) scale(.3) rotate(-20deg)}to{opacity:1;transform:translate(-50%,-50%) scale(1) rotate(0)}}
@keyframes sgd-stamp{from{opacity:0;transform:scale(2.4)}to{opacity:1;transform:scale(1)}}
@keyframes sgd-fadeup{from{opacity:0;transform:translateY(.6em)}to{opacity:1;transform:none}}
/* ---- 第五版：武技冷却章、性格签、气势条、拼刀角力条、武技触摸键（沿用 v6 的金 / 朱；duel.html 不载 ui-v6.css，故都带后备色） ---- */
.sgd-persona{font:700 max(10px,calc(.8*var(--u)))/1 var(--f-brush,${KAI});color:#fff4e0;background:var(--v6-zhu,#a3301e);border:1px solid var(--v6-zhu-lo,#6e1d12);
  padding:.2em .35em;border-radius:.2em;letter-spacing:.08em;box-shadow:inset 0 0 0 1px rgba(255,220,180,.3);align-self:center;}
.sgd-skrow{display:flex;gap:calc(.4*var(--u));margin-top:calc(.3*var(--u));}
.sgd-side.b .sgd-skrow{flex-direction:row-reverse;}
.sgd-sk{position:relative;display:inline-flex;align-items:center;gap:.3em;padding:.22em .55em .22em .4em;border-radius:.25em;overflow:hidden;white-space:nowrap;
  font:700 max(11px,calc(.88*var(--u)))/1 var(--f-brush,${KAI});color:rgba(245,237,219,.55);letter-spacing:.04em;
  background:rgba(14,10,12,.72);border:1px solid rgba(214,178,106,.28);text-shadow:0 1px 0 #000;transition:color .2s ease,border-color .2s ease,box-shadow .2s ease;}
.sgd-sk::before{content:"";position:absolute;left:0;top:0;bottom:0;width:100%;transform-origin:left center;transform:scaleX(var(--p,1));
  background:linear-gradient(90deg,transparent,var(--skc,#f3c969));opacity:.28;pointer-events:none;}
.sgd-side.b .sgd-sk::before{transform-origin:right center;background:linear-gradient(270deg,transparent,var(--skc,#f3c969));}
.sgd-sk>*{position:relative;}
.sgd-sk.ready{color:#fff4dc;border-color:var(--skc,rgba(124, 116, 80, .72));box-shadow:0 0 .45em color-mix(in srgb,var(--skc,rgba(124, 116, 80, .72)) 55%,transparent),inset 0 0 0 1px rgba(124, 116, 80, .086);}
.sgd-sk.ready::before{opacity:.42;}
.sgd-sk.sig{border-style:double;border-width:3px;padding-top:.12em;padding-bottom:.12em;}
.sgd-sk.sig .n::after{content:"★";font-size:.7em;margin-left:.2em;color:var(--v6-gold,#f3c969);}
.sgd-sk.no{animation:sgd-shake .28s ease;}
.sgd-sk kbd{display:inline-grid;place-items:center;min-width:1.35em;height:1.35em;border-radius:.2em;font:700 .82em/1 ${SANS};color:#1a1410;
  background:linear-gradient(180deg,#f5ecd8,#cfc3a6);box-shadow:0 1px 0 #6a5a40;}
.sgd-sk:not(.ready) kbd{opacity:.5;}
.sgd-sk .s{display:none;}
.sgd.sgd-compact .sgd-sk{font-size:max(11px,calc(.95*var(--u)));padding:.18em .4em .18em .3em;}
.sgd.sgd-compact .sgd-sk .n{display:none;}
.sgd.sgd-compact .sgd-sk .s{display:inline;}
.sgd-mom{position:relative;width:calc(6.4*var(--u));height:calc(.42*var(--u));min-height:4px;margin-top:calc(.15*var(--u));border-radius:99px;
  background:linear-gradient(90deg,var(--ca,#c33) 0,rgba(0,0,0,.65) 42%,rgba(0,0,0,.65) 58%,var(--cb,#36c) 100%);border:1px solid rgba(124, 116, 80, .324);box-shadow:0 1px 2px rgba(0,0,0,.6);}
.sgd-mom::after{content:"";position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:rgba(150, 190, 170, .175);}
.sgd-mom i{position:absolute;top:50%;left:calc(50% + var(--m,0)*50%);width:calc(.95*var(--u));height:calc(.95*var(--u));min-width:8px;min-height:8px;
  transform:translate(-50%,-50%) rotate(45deg);background:linear-gradient(135deg,#112b28,var(--v6-gold,#f3c969) 55%,#8f6d36);border:1px solid #091f1d;
  box-shadow:0 0 .3em rgba(0,0,0,.7);transition:left .25s ease-out;}
.sgd-mom.hot i{box-shadow:0 0 .5em rgba(124, 116, 80, .72),0 0 1em rgba(124, 116, 80, .576);}
.sgd-mom.pop i{animation:sgd-mompop .45s ease-out;}
.sgd-lock{position:absolute;left:50%;top:calc(var(--sat) + 9.2*var(--u));transform:translate(-50%,-.4em) scale(.92);display:flex;flex-direction:column;align-items:center;gap:calc(.35*var(--u));
  padding:calc(.45*var(--u)) calc(1.1*var(--u)) calc(.55*var(--u));border-radius:.4em;opacity:0;pointer-events:none;transition:opacity .15s ease,transform .15s ease;
  background:linear-gradient(180deg,rgba(10, 26, 25, .86),rgba(5, 13, 12, .9));border:1px solid var(--v6-gold,rgba(124, 116, 80, .72));box-shadow:0 .3em 1em rgba(0,0,0,.55),inset 0 0 0 1px rgba(124, 116, 80, .086);}
.sgd-lock.on{opacity:1;transform:translate(-50%,0) scale(1);}
.sgd-lock strong{font:900 calc(2.2*var(--u))/1 var(--f-brush,${KAI});letter-spacing:.3em;padding-left:.3em;color:#fff2c8;text-shadow:0 .06em 0 #6a1a0a,0 0 .4em rgba(255,150,40,.7);}
.sgd-lock.on strong{animation:sgd-lockt .12s ease-in-out infinite alternate;}
.sgd-lock .bar{position:relative;width:calc(16*var(--u));height:calc(.7*var(--u));min-height:6px;border-radius:2px;overflow:hidden;
  background:linear-gradient(90deg,var(--ca,#c33),rgba(0,0,0,.5) 50%,var(--cb,#36c));border:1px solid rgba(0,0,0,.8);}
.sgd-lock .bar i{position:absolute;top:-1px;bottom:-1px;left:calc(50% + var(--m,0)*50%);width:3px;transform:translateX(-50%);background:#0f2724;box-shadow:0 0 .5em rgba(124, 116, 80, .72),0 0 1em rgba(124, 116, 80, .72);}
.sgd-lock small{font:600 max(11px,calc(.85*var(--u)))/1 ${SANS};color:#e8dfca;letter-spacing:.08em;}
.sgd-dmg.lbl.sk{font-size:calc(1.6*var(--u));color:var(--skc,#ffe9b0);-webkit-text-stroke:1px #2a1408;paint-order:stroke fill;text-shadow:0 .06em 0 #1a0c04,0 0 .4em rgba(0,0,0,.7);}
.sgd-dmg.lbl.sk.sig{font-size:calc(2*var(--u));}
.sgd-dmg.lbl.ev{font-size:calc(2.2*var(--u));color:#cfeeff;text-shadow:0 .06em 0 #0a2a4a,0 0 .4em rgba(120,200,255,.8);}
.sgd-dmg.lbl.lock{font-size:calc(2.8*var(--u));color:#fff2c8;letter-spacing:.12em;text-shadow:0 .06em 0 #6a1a0a,0 0 .35em rgba(255,150,40,.75),0 .1em .3em rgba(0,0,0,.85);}
.sgd-dmg.lbl.mom{font-size:calc(2*var(--u));color:var(--v6-gold,#f3c969);text-shadow:0 .06em 0 #3a2008,0 0 .4em rgba(255,200,80,.7);}
.sgd-dmg.lbl.heal{color:#a8f0a0;}
.sgd-fin.skb{top:56%;}
.sgd-fin.skb strong{font-size:calc(2.5*var(--u));color:var(--skc,#fff2c8);}
.sgd-k.sk{background:linear-gradient(180deg,#13302d,#d9a640);box-shadow:0 2px 0 #0e2f2d,0 3px 3px rgba(0,0,0,.4);}
.sgd-btns{width:calc(var(--b)*3.62);}
.sgd-tb.sk{width:calc(var(--b)*.86);height:calc(var(--b)*.86);font-size:calc(var(--b)*.24);border-color:var(--skc,rgba(124, 116, 80, .72));
  background:radial-gradient(circle at 50% 35%,rgba(22, 60, 58, .7),rgba(6, 15, 14, .66));color:#fff4dc;}
.sgd-tb.sk span{position:relative;letter-spacing:-.02em;}
.sgd-tb.sk .cd{position:absolute;inset:-6px;border-radius:50%;pointer-events:none;
  background:conic-gradient(var(--skc,#f3c969) calc(var(--p,1)*360deg),rgba(255,255,255,.12) 0);
  -webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 5px),#000 calc(100% - 4px));mask:radial-gradient(farthest-side,transparent calc(100% - 5px),#000 calc(100% - 4px));}
.sgd-tb.sk:not(.ready){color:rgba(255,244,220,.42);border-color:rgba(124, 116, 80, .18);}
.sgd-tb.sk.ready .cd{box-shadow:0 0 .6em var(--skc,rgba(124, 116, 80, .72));}
.sgd-tb.sk.flash{animation:sgd-paflash .45s ease-out;}
@keyframes sgd-mompop{0%{transform:translate(-50%,-50%) rotate(45deg) scale(1.9)}100%{transform:translate(-50%,-50%) rotate(45deg) scale(1)}}
@keyframes sgd-lockt{from{transform:translateX(-1px)}to{transform:translateX(1px)}}
/* ---- 第五版：出招表（九十年代街机格斗的指令表——只借类型：深色半透明底、金属斜面金框、斜切标题栏、摇杆方向与圆形按钮；配色本作金 / 朱）---- */
/* 出招表（街机式）：每条选择器前加 :is(#ui,html)——#ui b / #ui small（style.css）是 ID 选择器，会盖掉这里按钮与标题的颜色、字重、字号；:is() 取其中最高的特异度，卡片在不在 #ui 里都适用。
   小字照 style.css 的下限 --fs-min（12.5 / 13 px）取 max() */
:is(#ui,html) .sgd-card.ak{--ak-gold:var(--v6-gold,#d6b26a);--ak-hi:var(--v6-gold-hi,#ecd39a);--ak-lo:var(--v6-gold-lo,#8f6d36);--ak-zhu:var(--v6-zhu,#a3301e);
  --ak-disp:var(--f-display,${SANS});
  width:min(94vw,calc(60*var(--u)));max-height:96%;padding:0 0 calc(.8*var(--u));border:3px solid transparent;border-radius:2px;color:#f6eedc;
  background:linear-gradient(180deg,rgba(20,15,24,.9),rgba(8,6,10,.93)) padding-box,
    linear-gradient(135deg,#fff3c8 0%,var(--ak-gold) 16%,var(--ak-lo) 40%,#f2d894 56%,var(--ak-lo) 78%,#e9c877 100%) border-box;
  box-shadow:0 0 0 1px #160c04,0 .8em 2.2em rgba(0,0,0,.7),inset 0 0 0 1px rgba(0,0,0,.85),inset 0 2px 0 1px rgba(255,236,190,.16);
  animation:ak-in .42s cubic-bezier(.2,.9,.25,1.1) both;}
:is(#ui,html) .sgd-card.ak::before{content:"";position:absolute;inset:4px;pointer-events:none;border:1px solid rgba(124, 116, 80, .144);z-index:2;}
:is(#ui,html) .sgd-card.ak::after{content:"";position:absolute;inset:0;pointer-events:none;z-index:3;background:repeating-linear-gradient(0deg,rgba(0,0,0,.18) 0 1px,transparent 1px 3px);}
:is(#ui,html) .ak-hd{position:relative;z-index:0;display:flex;align-items:center;gap:calc(.9*var(--u));padding:calc(.45*var(--u)) calc(1.3*var(--u)) calc(.5*var(--u)) calc(1.2*var(--u));
  margin:0 0 calc(.55*var(--u));border-bottom:2px solid var(--ak-gold);}
:is(#ui,html) .ak-hd::before{content:"";position:absolute;z-index:-1;left:0;right:0;top:0;bottom:0;transform-origin:0 50%;
  background:linear-gradient(90deg,var(--ak-zhu) 0%,#c2452a 34%,#5e140b 66%,rgba(11, 29, 28, .6) 100%);box-shadow:inset 0 2px 0 rgba(124, 116, 80, .216),inset 0 -3px 0 rgba(0,0,0,.35);
  animation:ak-bar .4s cubic-bezier(.2,.8,.2,1) .06s both;}
:is(#ui,html) .ak-hd::after{content:"";position:absolute;z-index:-1;left:calc(9.6*var(--u));width:calc(.5*var(--u));top:0;bottom:0;transform:skewX(-24deg);background:var(--ak-hi);box-shadow:calc(.75*var(--u)) 0 0 rgba(124, 116, 80, .324);}
:is(#ui,html) .ak-hd>b{font:400 calc(2.1*var(--u))/1 var(--f-brush,${KAI});letter-spacing:.16em;color:#fff6dc;text-shadow:0 2px 0 #3a0c04,0 0 .4em rgba(255,170,80,.5);transform:skewX(-8deg);white-space:nowrap;}
:is(#ui,html) .ak-who{display:flex;align-items:baseline;gap:.5em;margin-left:calc(1.6*var(--u));min-width:0;}
:is(#ui,html) .ak-who>span{font:400 calc(1.45*var(--u))/1 var(--f-brush,${KAI});color:#fff2c8;text-shadow:0 2px 0 #2a0a04;white-space:nowrap;}
:is(#ui,html) .ak-who small{font:italic 700 max(var(--fs-min,12px),calc(.8*var(--u)))/1 var(--ak-disp);color:var(--ak-hi);letter-spacing:.08em;white-space:nowrap;}
:is(#ui,html) .ak-vs{margin-left:auto;display:flex;align-items:baseline;gap:.45em;font:600 max(var(--fs-min,12px),calc(1*var(--u)))/1 ${SANS};color:#e6dccb;white-space:nowrap;}
:is(#ui,html) .ak-vs i{font:italic 900 calc(.85*var(--u))/1 var(--ak-disp);color:#f6ecd6;background:var(--ak-gold);padding:.22em .45em;transform:skewX(-14deg);}
:is(#ui,html) .ak-new{display:flex;align-items:flex-start;gap:.55em;margin:0 calc(1.2*var(--u)) calc(.4*var(--u));font:600 max(var(--fs-min,12px),calc(.9*var(--u)))/1.35 ${SANS};color:#ffd98a;}
:is(#ui,html) .ak-new i{flex:none;font:italic 900 calc(.8*var(--u))/1 var(--ak-disp);color:#fff;background:var(--ak-zhu);padding:.28em .5em;transform:skewX(-14deg);box-shadow:0 0 0 1px rgba(124, 116, 80, .36);}
:is(#ui,html) .ak-combo{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:calc(1*var(--u));margin:0 calc(1.2*var(--u)) calc(.55*var(--u));padding:calc(.45*var(--u)) calc(1*var(--u));
  background:linear-gradient(90deg,rgba(214,178,106,.2),rgba(214,178,106,.05) 60%,rgba(163,48,30,.18));border:1px solid rgba(124, 116, 80, .324);border-left:5px solid var(--ak-gold);transform:skewX(-6deg);}
:is(#ui,html) .ak-combo>*{transform:skewX(6deg);}
:is(#ui,html) .ak-lab{display:flex;flex-direction:column;gap:.3em;}
:is(#ui,html) .ak-lab b{font:italic 900 calc(1.1*var(--u))/1 var(--ak-disp);letter-spacing:.14em;color:var(--ak-hi);text-shadow:0 2px 0 #2a1404;white-space:nowrap;}
:is(#ui,html) .ak-lab small{font:600 max(var(--fs-min,12px),calc(.72*var(--u)))/1.2 ${SANS};color:#b5a98f;white-space:nowrap;}
:is(#ui,html) .ak-steps{display:flex;align-items:center;justify-content:center;gap:calc(.3*var(--u));}
:is(#ui,html) .ak-st{display:flex;flex-direction:column;align-items:center;animation:ak-pop .3s cubic-bezier(.2,.8,.2,1) calc(.28s + var(--i)*.07s) both;}
:is(#ui,html) .ak-st small{margin-top:.22em;font:italic 800 calc(.7*var(--u))/1 var(--ak-disp);color:rgba(246,238,220,.62);}
:is(#ui,html) .ak-st.fin small{color:var(--ak-hi);}
:is(#ui,html) .ak-st .ak-b{width:calc(2.6*var(--u));height:calc(2.6*var(--u));font-size:calc(1.2*var(--u));}
:is(#ui,html) .ak-st .ak-b.big{width:calc(3.2*var(--u));height:calc(3.2*var(--u));font-size:calc(1.45*var(--u));box-shadow:0 0 0 3px var(--ak-gold),0 0 1em .2em rgba(124, 116, 80, .396),0 3px 0 3px rgba(0,0,0,.55),inset 0 -4px 5px rgba(0,0,0,.35);}
:is(#ui,html) .ak-arr{font:900 calc(1.2*var(--u))/1 var(--ak-disp);font-style:normal;color:var(--ak-gold);margin-bottom:calc(.9*var(--u));}
:is(#ui,html) .ak-arr.fin{color:#ff8a5a;font-size:calc(1.05*var(--u));margin:0 calc(.25*var(--u)) calc(.9*var(--u));text-shadow:0 0 .4em rgba(255,110,60,.7);}
:is(#ui,html) .ak-fin{display:flex;flex-direction:column;align-items:flex-end;gap:.25em;min-width:0;}
:is(#ui,html) .ak-fin small{font:italic 900 max(var(--fs-min,12px),calc(.72*var(--u)))/1 var(--ak-disp);letter-spacing:.2em;color:#f6ecd6;background:var(--ak-gold);padding:.25em .55em;transform:skewX(-14deg);}
:is(#ui,html) .ak-fin b{font:400 calc(1.7*var(--u))/1.05 var(--f-brush,${KAI});color:#fff2c8;letter-spacing:.08em;text-shadow:0 2px 0 #4a0e06,0 0 .45em rgba(255,110,50,.6);white-space:nowrap;}
:is(#ui,html) .ak-b{--c1:#cfc6b2;--c2:#5d5648;display:inline-grid;place-items:center;flex:none;width:calc(1.8*var(--u));height:calc(1.8*var(--u));border-radius:50%;
  font:italic 900 calc(.92*var(--u))/1 var(--ak-disp);color:#fff;text-shadow:0 1px 0 rgba(0,0,0,.65);
  background:radial-gradient(circle at 36% 28%,rgba(12, 31, 29, .9) 0 10%,rgba(255,255,255,0) 22%),radial-gradient(circle at 50% 42%,var(--c1),var(--c2) 74%);
  border:2px solid rgba(255,255,255,.55);box-shadow:0 2px 0 rgba(0,0,0,.6),inset 0 -3px 4px rgba(0,0,0,.35);}
:is(#ui,html) .ak-b.w2{width:auto;min-width:calc(1.8*var(--u));padding:0 .5em;border-radius:999px;font-size:max(var(--fs-min,12px),calc(.78*var(--u)));letter-spacing:.02em;font-style:normal;white-space:nowrap;}   /* 两个字的键（触摸的「格开」「崩山」……）：拉成胶囊，不挤进圆里 */
:is(#ui,html) .ak-b.t-L{--c1:#8fe6d6;--c2:#23756a;}
:is(#ui,html) .ak-b.t-M{--c1:#ffd98e;--c2:#a8600e;}
:is(#ui,html) .ak-b.t-H{--c1:#ffa086;--c2:#9e2814;}
:is(#ui,html) .ak-b.t-U{--c1:#a6d6ff;--c2:#28599a;}
:is(#ui,html) .ak-b.t-I{--c1:#eaa6ff;--c2:#6c2286;}
:is(#ui,html) .ak-b.t-S{--c1:#ffe7ae;--c2:#87631c;color:#f6ecd6;text-shadow:0 1px 0 rgba(2, 16, 16, .40);}
:is(#ui,html) .ak-b.t-S.sig{box-shadow:0 0 0 2px rgba(124, 116, 80, .72),0 2px 0 2px rgba(0,0,0,.6),inset 0 -3px 4px rgba(0,0,0,.3);}
:is(#ui,html) .ak-b.t-O{background:radial-gradient(circle at 36% 28%,rgba(12, 31, 29, .9) 0 10%,rgba(255,255,255,0) 22%),linear-gradient(90deg,#c98420 50%,#ad3420 50%);}
:is(#ui,html) .ak-b.t-G{--c1:#e6e2da;--c2:#6a6658;}
:is(#ui,html) .ak-d{flex:none;width:calc(1.75*var(--u));height:calc(1.75*var(--u));}
:is(#ui,html) .ak-d circle{fill:rgba(246, 236, 214, .75);stroke:var(--ak-hi);stroke-width:1.5;}
:is(#ui,html) .ak-d path{fill:#fff4dc;}
:is(#ui,html) .ak-t{font:italic 800 max(var(--fs-min,12px),calc(.7*var(--u)))/1 var(--ak-disp);color:#f6ecd6;background:var(--ak-gold);padding:.28em .45em;transform:skewX(-12deg);margin-right:.25em;white-space:nowrap;}
:is(#ui,html) .ak-p{font:italic 900 calc(1*var(--u))/1 var(--ak-disp);color:var(--ak-hi);margin:0 .08em;}
:is(#ui,html) .ak-list{display:grid;grid-template-columns:1fr 1fr;gap:0 calc(1.5*var(--u));margin:0 calc(1.2*var(--u));}
:is(#ui,html) .ak-list>div{min-width:0;}
:is(#ui,html) .ak-row{display:flex;align-items:center;justify-content:space-between;gap:.8em;min-height:calc(2.1*var(--u));padding:calc(.1*var(--u)) calc(.45*var(--u));border-bottom:1px solid rgba(124, 116, 80, .108);
  animation:ak-row .3s cubic-bezier(.2,.8,.2,1) calc(.16s + var(--i)*.025s) both;}
:is(#ui,html) .ak-row:nth-child(odd){background:linear-gradient(90deg,rgba(255,255,255,.05),rgba(255,255,255,0) 80%);}
:is(#ui,html) .ak-row .n{min-width:0;font:700 max(var(--fs-min,12px),calc(.95*var(--u)))/1.15 ${SANS};color:#f6eedc;}
:is(#ui,html) .ak-row .n q{quotes:"「" "」";color:var(--ak-hi);}
:is(#ui,html) .ak-row .n small{display:block;margin-top:.12em;color:#a99d86;font-weight:500;font-size:max(var(--fs-min,12px),.76em);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
:is(#ui,html) .ak-row .in{display:flex;align-items:center;gap:.22em;flex:none;}
:is(#ui,html) .ak-note{margin:calc(.4*var(--u)) calc(1.2*var(--u)) 0;text-align:center;font:600 max(var(--fs-min,12px),calc(.85*var(--u)))/1.3 ${SANS};color:#cfc5b2;}
:is(#ui,html) .ak-view{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:calc(.28*var(--u));margin:calc(.55*var(--u)) calc(1*var(--u)) 0;font:600 max(var(--fs-min,12px),calc(.74*var(--u)))/1 ${SANS};color:#cfc5b2;}
:is(#ui,html) .ak-view .ak-vl{color:var(--ak-hi);letter-spacing:.14em;margin:0 .15em 0 .7em;}
:is(#ui,html) .ak-view .ak-vl:first-child{margin-left:0;}
:is(#ui,html) .ak-view button{font:inherit;color:#e9dfcb;background:rgba(255,255,255,.05);border:1px solid rgba(124, 116, 80, .302);padding:.42em .72em;min-height:30px;cursor:pointer;border-radius:2px;pointer-events:auto;}
:is(#ui,html) .ak-view button:hover{border-color:var(--ak-hi);color:#fff4dc;}
:is(#ui,html) .ak-view button.on{color:#f6ecd6;background:var(--ak-gold);border-color:var(--ak-hi);}
:is(#ui,html) .ak-view kbd,:is(#ui,html) .sgd-view kbd{font:700 .86em/1 ${SANS};color:#1a1008;background:#e9dfcb;border-radius:2px;padding:.22em .42em;margin:0 .25em 0 .1em;}
:is(#ui,html) .sgd-view{position:absolute;left:50%;top:19%;z-index:40;display:flex;align-items:center;gap:.7em;padding:.5em 1.1em;font:600 max(var(--fs-min,12px),calc(.86*var(--u)))/1.2 ${SANS};color:#f4ead6;background:rgba(14,10,8,.74);border:1px solid rgba(214,178,106,.55);border-radius:3px;white-space:nowrap;pointer-events:none;opacity:0;transform:translate(-50%,-6px);transition:opacity .2s ease,transform .2s ease;}
:is(#ui,html) .sgd-view.on{opacity:1;transform:translate(-50%,0);}
:is(#ui,html) .sgd-view b{color:var(--v6-gold-hi,#ecd39a);letter-spacing:.14em;font-weight:700;}
:is(#ui,html) .sgd-view small{color:#c2b59d;font-size:.86em;margin-left:.4em;}
:is(#ui,html) .ak-go{margin-top:calc(.55*var(--u));text-align:center;font:italic 900 calc(1.05*var(--u))/1 var(--ak-disp);letter-spacing:.24em;color:#fff4dc;animation:sgd-blink .7s ease-in-out infinite alternate;}
:is(#ui,html) .ak-go i{font-style:normal;color:#ff7a4a;margin-right:.5em;}
@media (max-height:540px){
  :is(#ui,html) .sgd-card.ak{max-height:98%;padding-bottom:calc(.5*var(--u));}
  :is(#ui,html) .ak-hd{margin-bottom:calc(.35*var(--u));padding-top:calc(.3*var(--u));padding-bottom:calc(.32*var(--u));}
  :is(#ui,html) .ak-hd>b{font-size:calc(1.8*var(--u));}
  :is(#ui,html) .ak-combo{margin-bottom:calc(.35*var(--u));padding-top:calc(.3*var(--u));padding-bottom:calc(.3*var(--u));}
  :is(#ui,html) .ak-new{margin-bottom:calc(.25*var(--u));font-size:max(var(--fs-min,12px),calc(.82*var(--u)));}
  :is(#ui,html) .ak-row{min-height:calc(1.6*var(--u));}
  :is(#ui,html) .ak-go{margin-top:calc(.35*var(--u));}
  :is(#ui,html) .ak-note.tm{display:none;}
  :is(#ui,html) .sgd-card.ak{overflow-y:auto;max-height:100%;}
  :is(#ui,html) .ak-hd,:is(#ui,html) .ak-combo{margin-bottom:calc(.2*var(--u));}
  :is(#ui,html) .ak-foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;column-gap:calc(1*var(--u));margin-top:calc(.2*var(--u));}
  :is(#ui,html) .ak-foot .ak-view{margin:0;gap:calc(.18*var(--u));}
  :is(#ui,html) .ak-foot .ak-go{margin:0;}
  :is(#ui,html) .ak-view kbd{display:none;}
  :is(#ui,html) .ak-view button{min-height:26px;padding:.3em .5em;}
}
@media (prefers-reduced-motion:reduce){:is(#ui,html) .sgd-card.ak,:is(#ui,html) .ak-hd::before,:is(#ui,html) .ak-row,:is(#ui,html) .ak-st{animation:none;}}
@keyframes ak-in{0%{opacity:0;transform:translate(-50%,-50%) translateX(-34vw) skewX(-14deg)}68%{opacity:1;transform:translate(-50%,-50%) translateX(1.4vw) skewX(2deg)}100%{opacity:1;transform:translate(-50%,-50%)}}
@keyframes ak-bar{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes ak-row{from{opacity:0;transform:translateX(-1.2em)}to{opacity:1;transform:none}}
@keyframes ak-pop{0%{transform:scale(0)}70%{transform:scale(1.16)}100%{transform:scale(1)}}
`;
    (document.head || document.documentElement).appendChild(s);
    // 笔触粗糙边缘滤镜（“胜”字）
    if (!document.getElementById('sgd-svgdefs')) {
      const d = document.createElement('div');
      d.id = 'sgd-svgdefs';
      d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;';
      d.innerHTML = '<svg width="0" height="0" aria-hidden="true"><filter id="sgd-rough" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="10" xChannelSelector="R" yChannelSelector="G"/></filter></svg>';
      (document.body || document.documentElement).appendChild(d);
    }
  }

  // 墨迹（“胜”字背后）
  function inkSplash(color, seed) {
    const r = SG.SeededRandom(seed || 3);
    let d = '';
    const blob = (cx, cy, rad, n) => {
      let s = '';
      for (let i = 0; i <= n; i++) {
        const a = i / n * Math.PI * 2, rr = rad * (0.75 + r.nextDouble() * 0.45);
        s += (i ? 'L' : 'M') + (cx + Math.cos(a) * rr).toFixed(1) + ' ' + (cy + Math.sin(a) * rr).toFixed(1);
      }
      return s + 'Z';
    };
    d += blob(100, 100, 70, 26);
    for (let i = 0; i < 9; i++) { const a = r.nextDouble() * Math.PI * 2, dist = 78 + r.nextDouble() * 22; d += blob(100 + Math.cos(a) * dist, 100 + Math.sin(a) * dist, 4 + r.nextDouble() * 9, 8); }
    return '<svg viewBox="0 0 200 200" width="100%" height="100%"><path d="' + d + '" fill="' + color + '" opacity=".9" filter="url(#sgd-rough)"/></svg>';
  }

  function portraitEl(gen, color, size, mood, flip) {
    const wrap = document.createElement('div');
    wrap.className = 'sgd-port';
    wrap.style.setProperty('--fc', color);
    let el = null;
    if (SG.Portrait && typeof SG.Portrait.el === 'function') {
      try { el = SG.Portrait.el(gen, { size, color, frame: false, mood: mood || 'angry', flip: !!flip }); } catch (e) { el = null; }
    }
    if (!el) {
      el = document.createElement('div');
      el.className = 'sgd-medal';
      el.textContent = String((gen && gen.name) || '?').charAt(0);
    }
    wrap.appendChild(el);
    return wrap;
  }

  // ============================================================ 音效 --
  // 优先用 SG.Sfx 的现成音效；挥击风声与重击闷响用 WebAudio 即时合成
  let noiseBuf = null;
  function sfx(name, vol) { try { if (SG.Sfx && SG.Sfx.play) SG.Sfx.play(name, vol); } catch (e) { /* 无音频 */ } }
  // 第四版音效名（COMBAT-V4 §13.3，配方在 audio.js）：没有这个名字时用规格表里的替代声。
  // 人声（crit / finisher / parry / guardcrush）由 voice.js 挂在 Sim.emit 上（duel.* 台词），这里不再重复调用
  let SFX_NAMES = null;
  function sfxOr(name, vol, fallback) {
    try { if (!SFX_NAMES && SG.Sfx && typeof SG.Sfx.sfxNames === 'function') SFX_NAMES = new Set(SG.Sfx.sfxNames()); } catch (e) { SFX_NAMES = null; }
    if (SFX_NAMES && SFX_NAMES.has(name)) sfx(name, vol); else if (fallback) fallback();
  }
  function synth(kind, vol) {
    try {
      const S = SG.Sfx;
      if (!S || !S.soundOn) return;
      const ctx = S.context;
      if (!ctx || ctx.state !== 'running') return;
      if (!noiseBuf) {
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0), r = SG.SeededRandom(99);
        for (let i = 0; i < d.length; i++) d[i] = r.nextDouble() * 2 - 1;
      }
      const t = ctx.currentTime;
      const src = ctx.createBufferSource(); src.buffer = noiseBuf;
      const f = ctx.createBiquadFilter();
      const g = ctx.createGain();
      src.connect(f); f.connect(g); g.connect(ctx.destination);
      if (kind === 'twang') {
        // 弓弦：短促的拨弦声
        const o = ctx.createOscillator(), og = ctx.createGain();
        o.type = 'triangle'; o.frequency.setValueAtTime(240, t); o.frequency.exponentialRampToValueAtTime(150, t + 0.25);
        og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.35 * vol, t + 0.005); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
        o.connect(og); og.connect(ctx.destination); o.start(t); o.stop(t + 0.32);
        o.onended = () => { try { o.disconnect(); og.disconnect(); } catch (e) { /* 忽略 */ } };
        f.type = 'highpass'; f.frequency.value = 2500;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.15 * vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
        src.start(t, 0.1, 0.08);
      } else if (kind === 'parry') {
        // 格开：金铁交鸣——几个不谐和的正弦泛音长长回响，加一声高频刮擦与低沉的震响
        for (const [fq, a, d] of [[1870, 0.3, 0.95], [2795, 0.2, 0.7], [4120, 0.12, 0.45], [1240, 0.16, 0.6], [210, 0.35, 0.18]]) {
          const o = ctx.createOscillator(), og = ctx.createGain();
          o.type = fq < 400 ? 'triangle' : 'sine';
          o.frequency.setValueAtTime(fq, t); o.frequency.exponentialRampToValueAtTime(fq * (fq < 400 ? 0.6 : 0.985), t + d);
          og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(a * vol, t + 0.003); og.gain.exponentialRampToValueAtTime(0.0001, t + d);
          o.connect(og); og.connect(ctx.destination); o.start(t); o.stop(t + d + 0.02);
          o.onended = () => { try { o.disconnect(); og.disconnect(); } catch (e) { /* 忽略 */ } };
        }
        f.type = 'highpass'; f.frequency.value = 3200;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.32 * vol, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
        src.start(t, 0.2, 0.14);
      } else if (kind === 'shing') {
        // 重击起手的预兆：刃口一声尖锐的「铮」
        const o = ctx.createOscillator(), og = ctx.createGain();
        o.type = 'sine'; o.frequency.setValueAtTime(2400, t); o.frequency.exponentialRampToValueAtTime(3300, t + 0.12);
        og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.12 * vol, t + 0.01); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
        o.connect(og); og.connect(ctx.destination); o.start(t); o.stop(t + 0.32);
        o.onended = () => { try { o.disconnect(); og.disconnect(); } catch (e) { /* 忽略 */ } };
        f.type = 'bandpass'; f.Q.value = 3; f.frequency.setValueAtTime(3500, t); f.frequency.exponentialRampToValueAtTime(8000, t + 0.15);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25 * vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        src.start(t, 0.4, 0.2);
      } else if (kind === 'clank') {
        // 被挡：短促发闷的一声「铛」（两个低泛音，0.12 秒就收——和格开那一长声清亮的回响分得开）
        for (const [fq, a, d] of [[640, 0.22, 0.12], [985, 0.12, 0.08]]) {
          const o = ctx.createOscillator(), og = ctx.createGain();
          o.type = 'triangle'; o.frequency.setValueAtTime(fq, t); o.frequency.exponentialRampToValueAtTime(fq * 0.9, t + d);
          og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(a * vol, t + 0.003); og.gain.exponentialRampToValueAtTime(0.0001, t + d);
          o.connect(og); og.connect(ctx.destination); o.start(t); o.stop(t + d + 0.02);
          o.onended = () => { try { o.disconnect(); og.disconnect(); } catch (e) { /* 忽略 */ } };
        }
        f.type = 'bandpass'; f.Q.value = 2; f.frequency.value = 1800;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3 * vol, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
        src.start(t, 0.3, 0.06);
      } else if (kind === 'slash') {
        // 刃入肉甲：一小段由高到低扫下来的嘶声
        f.type = 'bandpass'; f.Q.value = 0.9;
        f.frequency.setValueAtTime(5200, t); f.frequency.exponentialRampToValueAtTime(1100, t + 0.09);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5 * vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
        src.start(t, 0.55, 0.12);
      } else if (kind === 'whoosh') {
        f.type = 'bandpass'; f.Q.value = 1.4;
        f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(2600, t + 0.12); f.frequency.exponentialRampToValueAtTime(700, t + 0.22);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22 * vol, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
        src.start(t, Math.random() * 0.5, 0.26);
      } else {
        f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(90, t + 0.35);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.7 * vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
        src.start(t, 0, 0.5);
        const o = ctx.createOscillator(), og = ctx.createGain();
        o.type = 'sine'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.35);
        og.gain.setValueAtTime(0.5 * vol, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
        o.connect(og); og.connect(ctx.destination); o.start(t); o.stop(t + 0.42);
        o.onended = () => { try { o.disconnect(); og.disconnect(); } catch (e) { /* 忽略 */ } };
      }
      src.onended = () => { try { src.disconnect(); f.disconnect(); g.disconnect(); } catch (e) { /* 忽略 */ } };
    } catch (e) { /* 无音频 */ }
  }

  // ============================================================ 输入 --
  // 单挑设置（COMBAT-V4 §5.3；不入存档）：localStorage 'sanguozhi2_duel_v4'，读写都 try/catch
  //   keys 单挑键位 'v4'（J 轻 · K 中 · L 重）| 'v3'（「v3习惯」：J 轻 · K 重 · L 中）· guardBtn 格挡键（O / 防，默认关）·
  //   hints 招式提示（默认开）· ribbon 招式谱条 'auto'（前 5 场开，之后只在演武）| 'on' | 'off' · duels 已打场数 · bannerSeen 第四版操作提示已看过
  //   skillSeen 第五版「武技 / 拼刀」提示已看过（旧存档没有这一项 → 按默认 false，显示一次）
  const SETTINGS_KEY = 'sanguozhi2_duel_v4';
  const SETTINGS_DEFAULT = Object.freeze({ keys: 'v4', guardBtn: false, hints: true, ribbon: 'auto', duels: 0, bannerSeen: false, skillSeen: false, fstyle: 'ink2d', bg: 'ink' });
  function loadSettings() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null'); } catch (e) { s = null; }
    const out = Object.assign({}, SETTINGS_DEFAULT, s && typeof s === 'object' ? s : {});
    if (out.keys !== 'v3') out.keys = 'v4';
    return out;
  }
  function saveSettings(patch) {
    const s = Object.assign(loadSettings(), patch || {});
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch (e) { /* 无存储（隐私模式）：只在本次有效 */ }
    return s;
  }
  // 键位（§5.1）：方向 ← → / A D，↑ W 空格 跳，↓ S 蹲（↓ + 背向 = 下段格挡），J 轻，K / L 中 / 重（按预设），K + L 同按 = 跃劈，U 格开，I 绝技，O 防（设置开时）
  const KEYMAP_BASE = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', Space: 'up',
    ArrowDown: 'down', KeyS: 'down', KeyJ: 'light', KeyI: 'special', KeyU: 'parry', KeyQ: 'skill1', KeyE: 'skill2' };
  const KEY_PRESETS = { v4: { KeyK: 'medium', KeyL: 'heavy' }, v3: { KeyK: 'heavy', KeyL: 'medium' } };
  function keymapOf(st) {
    const m = Object.assign({}, KEYMAP_BASE, KEY_PRESETS[st && st.keys] || KEY_PRESETS.v4);
    if (st && st.guardBtn) m.KeyO = 'guard';
    return m;
  }
  // 各键的显示名（操作卡、图例、招式谱的键位标注）
  function keyLabels(st) { const v3 = st && st.keys === 'v3'; return { L: 'J', M: v3 ? 'L' : 'K', H: v3 ? 'K' : 'L', guard: 'O', sk1: 'Q', sk2: 'E' }; }
  // 招式谱的字形与颜色（§12.1）：轻 青 ●、中 琥珀 ◆、重 朱 ▲
  const GLYPH = { L: '●', M: '◆', H: '▲' }, GLYPH_COLOR = { L: '#5fb3a8', M: '#e0a24a', H: '#d2553a' };

  // 触摸布局数据（§5.2；按钮的绘制与纸质质感交给界面任务）：
  //   左 8 向摇杆：45° 扇区、14 px 死区；背向 = 格挡，↓背向 = 下段格挡，↓ = 蹲，↑ = 跳，前 = 走，↑前 = 前跳；双击 ◀ ▶（0.28 秒内）= 冲刺 / 后撤步
  //   右手弧形：轻（大，右下）、中（轻之左）、重（轻之上）、⟨中+重⟩ 跃劈（两者之间的小菱形，44 px，与两键各重叠约 8 px）、格开（冷却环）、绝技（怒气满时发光）、
  //   可选「防」（设置「格挡键」开时，摇杆右上，可与格开互相滑动）。位置以按钮尺寸 --b 为单位，从右下角量起；命中区 ≥ 56 px
  const TOUCH_LAYOUT = {
    pad: { sectors: 8, deadZone: 14, doubleTap: 0.28 },
    minTarget: 56,
    buttons: [
      { key: 'light', label: '轻', glyph: '●', color: GLYPH_COLOR.L, cls: 'big', right: 0, bottom: 0 },
      { key: 'medium', label: '中', glyph: '◆', color: GLYPH_COLOR.M, cls: '', right: 1.32, bottom: 0.02 },
      { key: 'heavy', label: '重', glyph: '▲', color: GLYPH_COLOR.H, cls: '', right: 0.08, bottom: 1.3 },
      { key: 'ovh', label: '中+重', cls: 'ovh', size: 0.56, right: 1.02, bottom: 1.02, both: ['medium', 'heavy'] },
      { key: 'parry', label: '格开<i class="cd"></i>', cls: 'pa ready', right: 1.5, bottom: 1.5 },
      { key: 'special', label: '绝技', cls: 'sp', right: 0.2, bottom: 2.48 },
      // 第五版：两式武技（中键之左、格开之左；名字与颜色开打前按本人的武技填上，外圈为冷却环）
      { key: 'skill1', label: '技<i class="cd"></i>', cls: 'sk', right: 2.5, bottom: 0.04 },
      { key: 'skill2', label: '技<i class="cd"></i>', cls: 'sk', right: 2.66, bottom: 1.08 },
      { key: 'guard', label: '防', cls: 'gd', optional: 'guardBtn', pad: true, left: 2.3, bottom: 1.7 },
    ],
  };

  class PlayerInput {
    constructor(st) {
      this.st = st || loadSettings();
      this.map = keymapOf(this.st);
      this.held = { x: 0, up: false, down: false, light: false, medium: false, heavy: false, guard: false, special: false, parry: false, dash: 0, skill1: false, skill2: false };
      this.taps = { light: 0, medium: 0, up: 0, special: 0, heavy: 0, dir: 0, parry: 0, ovh: 0, skill1: 0, skill2: 0 };
      this.klHold = true;     // K / L 同按（0.05 秒内）= 跃劈：由 Sim 等待另一键（§5.1）
      this.keys = new Set();
      this.touch = {};
      this.anyKey = null;
      this.enabled = true;
      this._down = e => this.onDown(e);
      this._up = e => this.onUp(e);
      this._blur = () => { this.keys.clear(); this.touch = {}; this.recompute(); };
      window.addEventListener('keydown', this._down, true);
      window.addEventListener('keyup', this._up, true);
      window.addEventListener('blur', this._blur);
    }
    onDown(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if (e.code === 'KeyV' || e.code === 'KeyB') return;     // 画风 / 背景切换键（DuelScreen 自己听）：不算「任意键开始」，也不是招
      const k = this.map[e.code];
      if (this.anyKey && !e.repeat) { const f = this.anyKey; this.anyKey = null; f(); e.preventDefault(); e.stopPropagation(); return; }
      if (!k) return;
      e.preventDefault(); e.stopPropagation();
      if (!this.enabled) return;
      if (!e.repeat) this.press(k);
      this.keys.add(k);
      this.recompute();
    }
    onUp(e) {
      const k = this.map[e.code];
      if (!k) return;
      e.preventDefault();
      this.keys.delete(k);
      this.recompute();
    }
    press(k) {
      if (k === 'left') this.taps.dir = -1;
      else if (k === 'right') this.taps.dir = 1;
      else if (this.taps[k] !== undefined) this.taps[k]++;
    }
    setTouch(k, on) {
      if (!!this.touch[k] === !!on) return;
      this.touch[k] = !!on;
      if (on && this.enabled) this.press(k);
      this.recompute();
    }
    recompute() {
      const K = this.keys, T = this.touch, h = this.held;
      const L = K.has('left') || T.left, R = K.has('right') || T.right;
      h.x = this.enabled ? (R ? 1 : 0) - (L ? 1 : 0) : 0;
      for (const k of ['up', 'down', 'light', 'medium', 'heavy', 'guard', 'special', 'parry', 'skill1', 'skill2']) h[k] = this.enabled && !!(K.has(k) || T[k]);
    }
    // 启用 / 停用：停用期间的按键与触摸一律丢弃，启用时清空残留的点击与按住状态
    setEnabled(on) {
      this.enabled = !!on;
      this.keys.clear(); this.touch = {};
      for (const k in this.taps) this.taps[k] = 0;
      this.recompute();
    }
    dispose() {
      window.removeEventListener('keydown', this._down, true);
      window.removeEventListener('keyup', this._up, true);
      window.removeEventListener('blur', this._blur);
    }
  }

  // 8 向摇杆：从摇杆中心算角度；死区内不算方向（§5.2）。
  // 手感修订（D13）：① 横向的扇区向上放宽到 35°（原先上下各 22.5°）——按住后退格挡时拇指往上漂一点不再变成后跳；
  // ② prev（同一触点上一次的结果）在时带回差：出了死区要缩回到 0.65 倍才算松开（贴着死区边缘抖动不会连触成「双击冲刺」），
  //    换扇区要多越过边界 6°（贴着边界不来回跳）。不传 prev 时无回差
  const PAD_EDGE = [-22.5, 35, 67.5, 112.5, 145, 202.5, 247.5, 292.5, 337.5];   // 扇区 i（0 右，1 右上，2 上 … 6 下，7 右下）= (EDGE[i], EDGE[i+1]]，度
  const PAD_RES = [1, 1, 0, -1, -1, -1, 0, 1].map((x, sec) => Object.freeze({ x, up: sec >= 1 && sec <= 3, down: sec >= 5 && sec <= 7, sec }));
  const PAD_NONE = Object.freeze({ x: 0, up: false, down: false, sec: -1 });
  function padDir(dx, dy, dead, prev) {
    const had = !!prev && prev.sec >= 0, dz = had ? dead * 0.65 : dead;
    if (dx * dx + dy * dy < dz * dz) return PAD_NONE;
    let a = Math.atan2(-dy, dx) * 180 / Math.PI;       // 0 右，90 上
    if (a <= PAD_EDGE[0]) a += 360;
    if (had) {
      const lo = PAD_EDGE[prev.sec] - 6, hi = PAD_EDGE[prev.sec + 1] + 6;
      if ((a > lo && a <= hi) || (a - 360 > lo && a - 360 <= hi) || (a + 360 > lo && a + 360 <= hi)) return prev;
    }
    let sec = 0;
    while (sec < 7 && a > PAD_EDGE[sec + 1]) sec++;
    return PAD_RES[sec];
  }

  // 触摸按键（第四版，按 TOUCH_LAYOUT）：左下 8 向摇杆（同一指可滑动切换方向），右下 轻 / 中 / 重 / ⟨中+重⟩ / 格开 / 绝技（/ 防）；每个触点独立（多点触控）
  function buildTouch(root, input) {
    const h = (cls, html, parent) => { const e = document.createElement('div'); e.className = cls; if (html) e.innerHTML = html; parent.appendChild(e); return e; };
    const st = input.st || loadSettings(), LP = TOUCH_LAYOUT.pad;
    const pad = h('sgd-pad v4', null, root);
    const L = h('sgd-tb dir', '◀', pad), R = h('sgd-tb dir', '▶', pad), U = h('sgd-tb dir', '▲', pad), Dn = h('sgd-tb dir', '▼', pad);
    L.style.cssText = 'left:0;bottom:calc(var(--b)*.52);'; R.style.cssText = 'left:calc(var(--b)*1.22);bottom:calc(var(--b)*.52);';
    U.style.cssText = 'left:calc(var(--b)*.61);bottom:calc(var(--b)*1.1);'; Dn.style.cssText = 'left:calc(var(--b)*.61);bottom:calc(var(--b)*-.06);transform:scale(.86);';
    const zones = new Map();
    // 手感修订：摇杆的触摸区比画出来的四个键大一圈（.sgd-pad::before）；按住之后拇指滑出多远都还算（原先滑出 40 px 就松开——
    // 按住后退格挡时手指一漂，防就掉了），方向始终按「相对摇杆中心的角度」算
    const zoneAt = (x, y, prev) => {
      const u = U.getBoundingClientRect(), d = Dn.getBoundingClientRect();
      const cx = (u.left + u.right) / 2, cy = (u.bottom + d.top) / 2;
      return padDir(x - cx, y - cy, LP.deadZone, prev);
    };
    const sync = () => {
      const on = { left: false, right: false, up: false, down: false };
      for (const z of zones.values()) if (z) { if (z.x < 0) on.left = true; if (z.x > 0) on.right = true; if (z.up) on.up = true; if (z.down) on.down = true; }
      input.setTouch('left', on.left); input.setTouch('right', on.right); input.setTouch('up', on.up); input.setTouch('down', on.down);
      L.classList.toggle('on', on.left); R.classList.toggle('on', on.right); U.classList.toggle('on', on.up); Dn.classList.toggle('on', on.down);
    };
    const opt = { passive: false };
    pad.addEventListener('pointerdown', e => { e.preventDefault(); try { pad.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ } zones.set(e.pointerId, zoneAt(e.clientX, e.clientY, null)); sync(); }, opt);
    pad.addEventListener('pointermove', e => {
      if (!zones.has(e.pointerId)) return; e.preventDefault();
      const o = zones.get(e.pointerId), z = zoneAt(e.clientX, e.clientY, o);
      if (z !== o) { zones.set(e.pointerId, z); sync(); }
    }, opt);
    const end = e => { if (zones.delete(e.pointerId)) sync(); };
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(ev, end);
    const btns = h('sgd-btns v4', null, root);
    // 每个触点归哪个按钮（own）：按下时归所按的按钮；格开与「防」之间拇指一滑即换手，其余按钮按下后滑出仍算按住（防误触）
    const own = new Map(), recs = {};
    const SLIDE = { guard: 'parry', parry: 'guard' };
    const take = (id, r) => {
      const was = own.get(id);
      if (was === r) return;
      if (was) { was.ids.delete(id); was.set(); }
      if (r) { r.ids.add(id); own.set(id, r); r.set(); } else own.delete(id);
    };
    const inside = (el, e) => { const q = el.getBoundingClientRect(); return e.clientX >= q.left && e.clientX <= q.right && e.clientY >= q.top && e.clientY <= q.bottom; };
    const B = {};
    for (const d of TOUCH_LAYOUT.buttons) {
      if (d.optional && !st[d.optional]) continue;
      const b = h('sgd-tb ' + (d.cls || ''), d.glyph ? '<span class="gl" style="color:' + d.color + '">' + d.glyph + '</span>' + d.label : d.label, d.pad ? pad : btns);
      const sz = d.size ? 'width:calc(var(--b)*' + d.size + ');height:calc(var(--b)*' + d.size + ');border-radius:22%;transform:rotate(45deg);font-size:calc(var(--b)*.2);' : '';
      b.style.cssText = (d.pad ? 'left:calc(var(--b)*' + d.left + ');' : 'right:calc(var(--b)*' + d.right + ');') + 'bottom:calc(var(--b)*' + d.bottom + ');' + sz + (d.both ? 'z-index:2;' : '');
      if (d.size) b.innerHTML = '<span style="display:block;transform:rotate(-45deg)">' + d.label + '</span>';
      const r = { b, key: d.key, ids: new Set() };
      // ⟨中+重⟩：同时送出中、重两键（Sim 的同按规则合成跃劈；连段窗口里算先到的那一键）
      r.set = () => { const on = r.ids.size > 0; for (const k of d.both || [d.key]) input.setTouch(k, on); b.classList.toggle('on', on); };
      recs[d.key] = r; B[d.key] = b;
      b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ } take(e.pointerId, r); }, opt);
      b.addEventListener('pointermove', e => {
        const cur = own.get(e.pointerId);
        if (!cur || !SLIDE[cur.key]) return;
        const to = recs[SLIDE[cur.key]];
        if (to && inside(to.b, e) && !inside(cur.b, e)) { e.preventDefault(); take(e.pointerId, to); }
      }, opt);
      const up = e => { if (own.has(e.pointerId)) take(e.pointerId, null); };
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, up);
    }
    for (const el of [pad, btns]) for (const ev of ['touchstart', 'touchmove', 'touchend', 'contextmenu']) el.addEventListener(ev, e => { if (e.cancelable) e.preventDefault(); }, opt);
    return { pad, btns, B };
  }

  // ============================================================ 单挑画面 --
  const TMP = {};
  class DuelScreen {
    constructor(opts) {
      this.opts = opts;
      const A = opts.a || {}, B = opts.b || {};
      this.genA = A.gen || { name: '甲', war: 70 };
      this.genB = B.gen || { name: '乙', war: 70 };
      this.colA = SG.UI && SG.UI.cssColor ? SG.UI.cssColor(A.color || '#3a78c8') : (A.color || '#3a78c8');
      this.colB = SG.UI && SG.UI.cssColor ? SG.UI.cssColor(B.color || '#c8382c') : (B.color || '#c8382c');
      // 双方势力色过于接近时，应战者改用对比色，免得分不清敌我
      try {
        const ca = new THREE.Color(this.colA), cb = new THREE.Color(this.colB);
        const dist = (x, y) => Math.hypot(x.r - y.r, x.g - y.g, x.b - y.b);
        if (dist(ca, cb) < 0.22) {
          const red = new THREE.Color('#c8382c'), blue = new THREE.Color('#3a78c8');
          this.colB = dist(ca, red) > dist(ca, blue) ? '#c8382c' : '#3a78c8';
        }
      } catch (e) { /* 保持原色 */ }
      this.lookA = lookOf(this.genA, A.culture);
      this.lookB = lookOf(this.genB, B.culture);
      const sp = opts.special || {};
      this.spA = specialOf(this.genA, sp.a, this.lookA);
      this.spB = specialOf(this.genB, sp.b, this.lookB);
      this.player = opts.playerSide === 0 || opts.playerSide === 1 ? opts.playerSide : null;
      this.scripted = !!(opts.ctrl && this.player !== null && opts.ctrl[this.player]);   // 测试：玩家一方由脚本操作
      // 触摸屏笔记本：既有触摸也有精确指针（鼠标 / 触控板）→ 同时给键盘说明与触摸按键
      this.hybrid = false;
      try { this.hybrid = !!SG.isTouch && !!window.matchMedia && window.matchMedia('(any-pointer: fine)').matches && window.matchMedia('(any-hover: hover)').matches; } catch (e) { this.hybrid = false; }
      this.kind = terrainKind(opts.terrain);
      this.settings = loadSettings();
      // 第四版：战斗 / 武林大会里电脑的见识（opts.aiKnow，Map，可变）随 Sim 传下去（§14.2）
      this.onReady = opts.onReady || null;   // 画面备好、将要揭幕时
      this.sim = new Sim(this.genA, this.genB, this.lookA, this.lookB, { aiKnow: opts.aiKnow || null, start: opts.start, power: opts.power, wit: opts.wit, rage: opts.rage, limit: opts.limit });
      this.slow = 1; this.slowT = 0;
      this.acc = 0; this.realT = 0;
      this.shake = 0; this.zoom = null;
      this.skipped = false;
      this.compact = false;
      this.dmgs = [];
      this.disposed = false;
      this.introCam = 1;
      this.trailOn = [0, 0];
      this.kickX = 0; this.kickZ = 0;      // 命中时镜头的一顿（位移 / 收近），真实时间里弹回
      this.koCine = false; this.koAnnAt = 0;
      // 手机竖屏时 index.html 的「请横置设备」遮罩盖住画面：此时比试暂停（matchMedia.matches 不触发样式重算，可每帧读）
      this._rotHint = typeof document !== 'undefined' ? document.getElementById('rotate-hint') : null; if (typeof window !== 'undefined' && window.sgAskTurn) window.sgAskTurn(true);
      try { this._rotMQ = window.matchMedia ? window.matchMedia('(orientation: portrait) and (max-width: 600px) and (pointer: coarse)') : null; } catch (e) { this._rotMQ = null; }
      this._pause = false; this._resumeAt = 0;
    }

    // 遮罩可见或页面隐藏 → 暂停
    get paused() {
      if (typeof document !== 'undefined' && document.hidden) return true;
      const h = this._rotHint || (this._rotHint = document.getElementById('rotate-hint'));
      return !!(h && this._rotMQ && this._rotMQ.matches && !h.classList.contains('sg-dismissed'));
    }

    async build() {
      const sim = this.sim;
      // 操作者
      // 玩家一方：键盘 / 触摸；自动测试（DuelGame.auto）时仍显示操作界面，但交给电脑
      this.input = this.player !== null ? new PlayerInput(this.settings) : null;
      if (this.input) this.input.setEnabled(false);       // 开场 / 操作说明期间不接受出招（开战时才启用）
      // 测试钩子 opts.ctrl：[a, b] 各为 (fighter, sim) → 操作者（如 DuelGame.scriptBot），用于在真实画面里看脚本玩家打
      const cf = this.opts.ctrl || [];
      for (const f of sim.f) f.ctrl = cf[f.idx] ? cf[f.idx](f, sim) : (this.player === f.idx && !DuelGame.auto) ? this.input : new AI(f);
      // 连段宽容：只给玩家亲手操作的一方（测试钩子可用 opts.assist 强制）
      for (const f of sim.f) f.assist = this.opts.assist !== undefined ? !!this.opts.assist && this.player === f.idx : !!this.input && f.ctrl === this.input;
      // 场景
      const scene = new THREE.Scene();
      this.scene = scene;
      const cam = new THREE.PerspectiveCamera(30, (SG.Gfx.width || 16) / (SG.Gfx.height || 9), 0.3, 400);
      this.camera = cam;
      this.camPos = new THREE.Vector3(0, 1.8, 10);
      this.camLook = new THREE.Vector3(0, 1, 0);
      // 模型库的共用贴图图集、双方文化的士兵群动作（背景两军）分片预生成（黑场渐入期间进行，不卡画面）
      if (SG.Figure && SG.Figure.preload) {
        try { await SG.Figure.preload({ cultures: [...new Set([this.lookA.culture, this.lookB.culture])], types: [], lods: [], crowd: Arena.crowdSpecs(this.kind, this.lookA.culture, this.lookB.culture) }); } catch (e) { console.warn('figure preload', e); }
      }
      await SG.frame();
      // 第四版：有 SG.LP / SG.LPProps 时用 Lanternvale 风格的场地（ArenaLP），否则第三版
      // 第四版 TOURNAMENT：opts.stage(scene, info) → 自带的场地（武林大会的万国擂台；与 Arena 同一接口：pal / torches / cheered / update / cheer / dispose [/ initMood]）
      this.arena = null;
      if (typeof this.opts.stage === 'function') { try { this.arena = this.opts.stage(scene, { colA: this.colA, colB: this.colB, glyphA: String(this.genA.name || '甲').charAt(0), glyphB: String(this.genB.name || '乙').charAt(0), culA: this.lookA.culture, culB: this.lookB.culture }) || null; } catch (e) { console.error(e); this.arena = null; } }
      if (!this.arena) this.arena = this.makeArena(this.bgOf());
      const pal = this.arena.pal;
      const hemi = new THREE.HemisphereLight(C(pal.hemiS), C(pal.hemiG), Math.PI * pal.hemiI);
      scene.add(hemi);
      const key = new THREE.DirectionalLight(C(pal.key), Math.PI * pal.keyI);
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.bias = -0.0008; key.shadow.normalBias = 0.03;
      const sc = key.shadow.camera;
      sc.left = -7; sc.right = 7; sc.top = 6; sc.bottom = -4; sc.near = 1; sc.far = 40;
      scene.add(key); scene.add(key.target);
      const rim = new THREE.DirectionalLight(C(pal.rim), Math.PI * pal.rimI);
      scene.add(rim); scene.add(rim.target);
      this.lights = { hemi, key, rim };
      if (this.arena.initMood) this.arena.initMood(this.lights, this.opts && this.opts.mood);   // 第四版：本场的氛围（LP.Mood）
      await SG.frame();
      // 第三版：js/figure.js 的高精度武将（未载入 figure.js 时退回旧的低多边形模型）
      const Fw = SG.Figure ? FigWarrior : Warrior;
      this.war = [new Fw(sim.f[0], this.colA), new Fw(sim.f[1], this.colB)];
      this.war[0].opp = sim.f[1]; this.war[1].opp = sim.f[0];
      for (const w of this.war) scene.add(w.root);
      if (this.arena.lp || this.arena.ink) this.arena.fighters = this.war;      // 第四版：武将脚下的圆影（水墨场地：墨影）
      // 第六版：人物画风（js/duel-ink.js 的 SG.DuelStyle；描线 2D / 立体擂台 / 工笔重彩 / 经典），V 键随时切换，B 键切换背景
      this.styleId = 'classic';
      if (SG.DuelStyle) { try { this.styleId = SG.DuelStyle.apply(this, this.opts.style || this.settings.fstyle); } catch (e) { console.error(e); } }
      this._viewKey = e => {
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
        const t = e.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
        if (e.code === 'KeyV') { e.preventDefault(); this.setStyle(SG.DuelStyle ? SG.DuelStyle.next(this.styleId) : 'classic', true); }
        else if (e.code === 'KeyB') { e.preventDefault(); this.setBg(this.bgId === 'ink' ? 'field' : 'ink', true); }
      };
      window.addEventListener('keydown', this._viewKey, true);
      // 特效
      this.sparks = new Particles(420, THREE.AdditiveBlending, 1.0, 12);
      this.dust = new Particles(240, THREE.NormalBlending, 1.6, 11);
      this.motes = new Particles(110, THREE.AdditiveBlending, 1.4, 10);
      scene.add(this.sparks.points); scene.add(this.dust.points); scene.add(this.motes.points);
      this.trails = [];
      for (let i = 0; i < 4; i++) { const t = new Trail(28); this.trails.push(t); scene.add(t.mesh); }
      this.stars = [];
      for (let i = 0; i < 6; i++) {
        const m = new THREE.SpriteMaterial({ map: starTexture(), color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false });
        const s = new THREE.Sprite(m); s.visible = false; s.renderOrder = 30; scene.add(s);
        this.stars.push({ s, t: 1, life: 0.15, size: 1 });
      }
      this.rings = [];
      const rg = new THREE.PlaneGeometry(1, 1); rg.rotateX(-Math.PI / 2);
      this.ringGeo = rg;
      for (let i = 0; i < 3; i++) {
        const m = new THREE.MeshBasicMaterial({ map: SG.Gfx.ringTexture, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
        const o = new THREE.Mesh(rg, m); o.visible = false; o.renderOrder = 9; scene.add(o);
        this.rings.push({ o, t: 1, life: 0.5, size: 4 });
      }
      // 飞箭（弓将绝技）：小对象池，位置每帧取自 sim.shots
      this.arrowGeo = SG.MeshBuilder ? [arrowGeometry(false), arrowGeometry(true)] : [buildArrow(false).geo(), buildArrow(true).geo()];
      this.arrows = [];
      for (let i = 0; i < 6; i++) {
        const o = new THREE.Mesh(this.arrowGeo[0], envMat()); o.visible = false; o.castShadow = true; scene.add(o);
        this.arrows.push({ o, id: 0 });
      }
      this.moteR = SG.SeededRandom(5);
      for (let i = 0; i < 70; i++) this.spawnMote(true);
      this.fxR = SG.SeededRandom(17);
      // 屏幕对象
      // 单挑的场地与人物本来就是水墨画法（js/duel-ink.js）：全屏水墨化只留纸纹与墨色转场，不再改色勾线
      this.screen = { scene, camera: cam, update: dt => this.update(dt), resize: (w, h) => this.resize(w, h), inkParams: { amount: 0, grain: 0.05, vignette: 0.12 } };
      this.buildHud();
    }

    // ------------------------------------------------------------ 第六版：背景与画风 --
    // 背景：'ink' 水墨山水（js/duel-ink.js，默认）· 'field' 战场实景（第四版 ArenaLP / 第三版 Arena）。武林大会等自带场地（opts.stage）不换
    bgOf() {
      const q = this.opts.bg || (this.settings && this.settings.bg) || 'ink';
      return q === 'field' || !SG.DuelInk ? 'field' : 'ink';
    }
    // 水墨的时辰：指定的 inkMood / mood（day · dusk · moon，或钟点）→ 战场当前的时刻 → 按两人姓名取（多为白昼）
    inkMood() {
      const MO = SG.DuelInk.MOODS, m = this.opts.inkMood != null ? this.opts.inkMood : this.opts.mood;
      if (typeof m === 'string' && MO[m]) return m;
      let hour = typeof m === 'number' ? m : null;
      if (typeof m === 'string' && SG.LP && SG.LP.MOOD_HOURS && SG.LP.MOOD_HOURS[m] != null) hour = SG.LP.MOOD_HOURS[m];
      if (hour == null && SG.Game && SG.Game.battleView && SG.Gfx && SG.Gfx.moodState) { try { const st = SG.Gfx.moodState(); if (st && typeof st.hour === 'number') hour = st.hour; } catch (e) { /* 忽略 */ } }
      if (hour == null) { const h = hashStr(this.genB.name + this.genA.name) % 20; return h < 12 ? 'day' : h < 17 ? 'dusk' : 'moon'; }
      return hour < 5.5 || hour >= 19.5 ? 'moon' : hour >= 16.5 || hour < 7 ? 'dusk' : 'day';
    }
    makeArena(bg) {
      const ga = String(this.genA.name || '甲').charAt(0), gb = String(this.genB.name || '乙').charAt(0), seed = hashStr(this.genA.name + this.genB.name);
      this.bgId = 'field';
      if (bg === 'ink' && SG.DuelInk) {
        try { const st = SG.DuelInk.stage(this.scene, { kind: this.kind, mood: this.inkMood(), seed, colA: this.colA, colB: this.colB, glyphA: ga, glyphB: gb }); this.bgId = 'ink'; return st; } catch (e) { console.error(e); }
      }
      return new (duelLP() ? ArenaLP : Arena)(this.scene, this.kind, this.colA, this.colB, ga, gb, seed, this.lookA.culture, this.lookB.culture);
    }
    // 比试中换背景（B 键 / 出招表上的按钮）：拆掉旧场地，按新场地的 pal 重设三盏灯
    setBg(bg, toast) {
      if (typeof this.opts.stage === 'function' || !SG.DuelInk || !this.arena) { if (toast) this.viewToast('背景', '本场的场地固定'); return; }
      if (bg === this.bgId) return;
      try { this.arena.dispose(); } catch (e) { console.error(e); }
      this.scene.fog = null;
      this.arena = this.makeArena(bg);
      const pal = this.arena.pal, L = this.lights;
      L.hemi.color.copy(C(pal.hemiS)); L.hemi.groundColor.copy(C(pal.hemiG)); L.hemi.intensity = Math.PI * pal.hemiI;
      L.key.color.copy(C(pal.key)); L.key.intensity = Math.PI * pal.keyI;
      L.rim.color.copy(C(pal.rim)); L.rim.intensity = Math.PI * pal.rimI;
      if (this.arena.initMood) this.arena.initMood(this.lights, this.opts && this.opts.mood);
      if (this.arena.lp || this.arena.ink) this.arena.fighters = this.war;
      if (this.arena.setShadowCatcher && SG.DuelStyle) this.arena.setShadowCatcher(!!SG.DuelStyle.STYLES[this.styleId].catcher);
      if (this.opts.bg === undefined) { try { this.settings = saveSettings({ bg: this.bgId }); } catch (e) { /* 忽略 */ } }
      if (toast) this.viewToast('背景', this.bgId === 'ink' ? '水墨山水' : '战场实景');
      this.syncViewChips();
    }
    setStyle(id, toast) {
      if (!SG.DuelStyle) return;
      try { this.styleId = SG.DuelStyle.apply(this, id); } catch (e) { console.error(e); return; }
      if (this.opts.style === undefined) { try { this.settings = saveSettings({ fstyle: this.styleId }); } catch (e) { /* 忽略 */ } }
      if (toast) this.viewToast('画风', SG.DuelStyle.label(this.styleId));
      this.syncViewChips();
    }
    // 切换时顶部中间的小提示（1.6 秒）
    viewToast(lab, val) {
      if (!this.root) return;
      let el = this._viewEl;
      if (!el) { el = this._viewEl = document.createElement('div'); el.className = 'sgd-view'; this.root.appendChild(el); }
      el.innerHTML = '<b>' + SG.esc(lab) + '</b><span>' + SG.esc(val) + '</span>' + (SG.isTouch ? '' : '<small><kbd>V</kbd>画风<kbd>B</kbd>背景</small>');
      el.classList.add('on');
      clearTimeout(this._viewT);
      this._viewT = setTimeout(() => el.classList.remove('on'), 1600);
    }
    // 出招表上的一行：画风四选一、背景二选一（触摸屏只有按钮；键盘另有 V / B）
    viewChips(touch) {
      if (!SG.DuelStyle) return '';
      const S = SG.DuelStyle.STYLES, kb = k => touch ? '' : '<kbd>' + k + '</kbd>';
      let h = '<div class="ak-view"><span class="ak-vl">画风</span>' + SG.DuelStyle.ORDER.map(id => '<button type="button" data-st="' + id + '"' + (id === this.styleId ? ' class="on"' : '') + '>' + S[id].name + '</button>').join('') + kb('V');
      if (typeof this.opts.stage !== 'function' && SG.DuelInk) h += '<span class="ak-vl">背景</span><button type="button" data-bg="ink"' + (this.bgId === 'ink' ? ' class="on"' : '') + '>水墨</button><button type="button" data-bg="field"' + (this.bgId === 'field' ? ' class="on"' : '') + '>战场</button>' + kb('B');
      return h + '</div>';
    }
    syncViewChips() {
      const box = this._viewBox;
      if (!box) return;
      for (const b of box.querySelectorAll('button[data-st]')) b.classList.toggle('on', b.dataset.st === this.styleId);
      for (const b of box.querySelectorAll('button[data-bg]')) b.classList.toggle('on', b.dataset.bg === this.bgId);
    }

    // ------------------------------------------------------------ HUD --
    buildHud() {
      const layer = SG.UI && SG.UI.layers && SG.UI.layers.screens;
      const root = document.createElement('div');
      root.className = 'sgd sgd-nohud' + (layer ? '' : ' sgd-fixed') + (SG.isTouch ? ' sgd-touch' : '');
      (layer || document.body).appendChild(root);
      this.root = root;
      // 单挑期间隐藏同层的其他画面 HUD（战场顶栏、部队卡、按钮等）
      document.documentElement.classList.add('sgd-on');
      const h = (cls, html, parent) => { const e = document.createElement('div'); if (cls) e.className = cls; if (html != null) e.innerHTML = html; (parent || root).appendChild(e); return e; };
      h('sgd-vig');
      const top = h('sgd-top');
      this.topEl = top;
      this.hud = [];
      const sideEl = (i) => {
        const gen = i === 0 ? this.genA : this.genB, col = i === 0 ? this.colA : this.colB;
        const s = h('sgd-side ' + (i === 0 ? 'a' : 'b'), null, top);
        s.style.setProperty('--fc', col);
        const port = portraitEl(gen, col, 96, 'angry', i === 1);
        s.appendChild(port);
        const info = h('sgd-info', null, s);
        const isP = this.player === i, me = this.sim.f[i];
        // 第五版：电脑一方的性格（猛攻 / 稳守 / 诡变）
        const pn = me.skills.length && (!isP || DuelGame.auto) ? PERSONA_NAME[me.persona] : '';
        h('sgd-name', '<b>' + SG.esc(gen.name || '') + '</b><span class="sgd-war"><i>武力</i>' + warOf(gen) + '</span>' + (pn ? '<span class="sgd-persona">' + pn + '</span>' : '') + (isP ? '<span class="sgd-tag">' + (DuelGame.auto || this.scripted ? '自动' : '玩家') + '</span>' : ''), info);
        const hp = h('sgd-hp', '<i class="trail"></i><i class="fill"></i>', info);
        for (let k = 1; k < 4; k++) { const t = document.createElement('i'); t.className = 'tick'; t.style.left = (k * 25) + '%'; t.style.width = '1px'; hp.appendChild(t); }
        const rr = h('sgd-ragerow', null, info);
        const pchip = h('sgd-pchip ready', SG.UIIcons && SG.UIIcons.svg ? SG.UIIcons.svg('defense', null) : '格', rr);
        pchip.title = '格开冷却';
        const rage = h('sgd-rage', '<i></i>', rr);
        const lbl = h('sgd-ragelbl', '怒', rr);
        // 第五版：两式武技的冷却章（玩家一方标出 Q / E）
        let sk = null;
        if (me.skills.length) {
          const row = h('sgd-skrow', null, info), keyed = isP && !DuelGame.auto && (!SG.isTouch || this.hybrid);
          sk = me.skills.map((x, j) => {
            const d = x.def;
            const el = h('sgd-sk ready' + (d.sig ? ' sig' : ''), (keyed ? '<kbd>' + (j ? 'E' : 'Q') + '</kbd>' : '') + '<span class="n">' + SG.esc(d.name) + '</span><span class="s">' + SG.esc(skillShort(d)) + '</span>', row);
            el.style.setProperty('--skc', d.color || '#f3c969');
            el.title = d.name + (d.sig ? '（招牌技）' : '');
            return { el, p: 1, rd: true };
          });
        }
        return { s, hp, rage, lbl, pchip, sk, pp: 1, pst: '', trail: 1, trailDelay: 0, lastHp: 100, full: false };
      };
      this.hud[0] = sideEl(0);
      const tm = h('sgd-timer', '<b>60</b><small>单挑</small>', top);
      this.hud[1] = sideEl(1);
      top.insertBefore(tm, this.hud[1].s);
      this.timerEl = tm;
      this.timerB = tm.querySelector('b');
      // 第五版：气势条（计时下方；金色菱形偏向占上风的一方）与拼刀的角力条
      if (this.sim.skillsOn) {
        this.momEl = h('sgd-mom', '<i></i>', tm);
        this.momEl.style.setProperty('--ca', this.colA); this.momEl.style.setProperty('--cb', this.colB);
        this.momEl.title = '气势';
        this.momV = 0;
        const tch = SG.isTouch && !this.hybrid;
        this.lockEl = h('sgd-lock', '<strong>拼刀</strong><div class="bar"><i></i></div>' + (this.player !== null && !DuelGame.auto ? '<small>' + (tch ? '连点 轻 / 中 / 重' : '连按 J / K / L') + '</small>' : ''));
        this.lockEl.style.setProperty('--ca', this.colA); this.lockEl.style.setProperty('--cb', this.colB);
        this.lockOn = false;
      }
      // 连击数；自己的连段里加「k/5」（§8.8，五式），旁边是首次打完整串的「五式·成」朱印
      this.combo = [h('sgd-combo a', '<b>2</b><span>连击</span><em></em>'), h('sgd-combo b', '<b>2</b><span>连击</span><em></em>')];
      this.seal8 = [h('sgd-seal8 a', '五式·成'), h('sgd-seal8 b', '五式·成')];
      this.sealDone = [false, false];
      this.ann = h('sgd-ann');
      this.dmgLayer = h(null);
      this.dmgLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
      this.flashEl = h('sgd-flash');
      this.edgeEl = h('sgd-edge');
      this.buildRibbon(h);
      if (this.player !== null && (!SG.isTouch || this.hybrid)) {
        const KL = keyLabels(this.settings);
        this.legend = h('sgd-legend', '<span><b class="sgd-k">←</b><b class="sgd-k">→</b>移动·背向格挡</span><span><b class="sgd-k">↑</b>跳</span><span><b class="sgd-k">↓</b>蹲</span>' +
          '<span><b class="sgd-k">' + KL.L + '</b>轻</span><span><b class="sgd-k">' + KL.M + '</b>中</span><span><b class="sgd-k">' + KL.H + '</b>重·按住蓄力</span><span><b class="sgd-k">' + KL.M + '+' + KL.H + '</b>跃劈</span>' +
          '<span><b class="sgd-k pk">U</b>格开</span><span><b class="sgd-k r">I</b>绝技</span>' +
          (this.sim.f[this.player].skills.length ? '<span><b class="sgd-k sk">Q</b><b class="sgd-k sk">E</b>武技</span>' : ''));
        this.legendU = this.legend.querySelector('.pk');
        this.legend.style.opacity = '0';
      }
      if (this.player !== null && SG.isTouch && this.input) {
        this.touch = buildTouch(root, this.input);
        for (const el of [this.touch.pad, this.touch.btns]) { el.style.opacity = '0'; el.style.visibility = 'hidden'; }
        // 第五版：武技按钮写上本人两式的名字与颜色；没有武技（关掉）就藏起来
        const mySk = this.sim.f[this.player].skills;
        for (let j = 0; j < 2; j++) {
          const b = this.touch.B['skill' + (j + 1)];
          if (!b) continue;
          const x = mySk[j];
          if (!x) { b.style.display = 'none'; continue; }
          b.innerHTML = '<span>' + SG.esc(skillShort(x.def)) + '</span><i class="cd"></i>';
          b.style.setProperty('--skc', x.def.color || '#f3c969');
          b.classList.add('ready');
        }
        if (!this.hybrid) {
          this.touchHint = h('sgd-touchhint', '按住背向对手格挡 · 双击 ◀ ▶ 冲刺 / 后撤 · 按住「重」蓄力 · 看准来招轻触「格开」');
          this.touchHint.style.opacity = '0';
        }
      }
      if (this.player === null) {
        this.watch = h('sgd-watch', '观　战');
        this.skipBtn = h('sgd-skip', '跳过 <span style="letter-spacing:-.2em">▶▶</span>');
        this.skipBtn.addEventListener('click', () => this.doSkip());
        this.skipBtn.addEventListener('pointerdown', e => e.stopPropagation());
      }
      this.resize(SG.Gfx.width, SG.Gfx.height);
    }
    showControls(on) {
      const v = on ? '1' : '0';
      if (this.legend) this.legend.style.opacity = v;
      if (this.touch) for (const el of [this.touch.pad, this.touch.btns]) { el.style.opacity = v; el.style.visibility = on ? 'visible' : 'hidden'; }
      if (this.touchHint) this.touchHint.style.opacity = on ? '1' : '0';
      if (this.rib) { this.rib.el.classList.toggle('off', !on); if (on) this.rib.el.classList.add('idle'); }
    }

    // ---- 第四版：招式谱条（§8.8：玩家一方，底部居中、图例之上；设置「招式谱条」自动 = 前 5 场）与招式提示（§12.3，设置「招式提示」）----
    ribbonOn() {
      const st = this.settings || {}, r = this.opts.ribbon || st.ribbon;     // opts.ribbon：测试页 / 演武场强制 'on' | 'off'
      if (this.player === null) return false;
      return r !== 'off';     // 「自动」= 一直显示（玩家反映看不出连段走到哪一式；第五版起不再只在前 5 场显示）
    }
    buildRibbon(h) {
      this.rib = null; this.hint = null; this.finCine = false;
      if (this.player === null) return;
      if (this.opts.hints !== undefined ? this.opts.hints !== false : (this.settings || {}).hints !== false) {
        const el = h('sgd-hint', '<span></span>');
        this.hint = { el, b: el.firstChild, who: -1, at: 0, until: 0, on: false };
      }
      if (!this.ribbonOn()) return;
      const f = this.sim.f[this.player], seq = f.seqStr || DEFAULT_SEQ;
      const el = h('sgd-rib off');
      // 每一格：字形 + 该按的键（键盘 J / K / L；纯触摸 轻 / 中 / 重）+ 时机圈（下一式的窗口：圈缩到格子上 = 正好的节拍）
      const KL = SG.isTouch && !this.hybrid ? { L: '轻', M: '中', H: '重' } : keyLabels(this.settings);
      const chain = document.createElement('div');
      chain.className = 'sgd-chain';
      chain.innerHTML = '<b></b><span></span>';
      el.appendChild(chain);
      const slots = [];
      for (let i = 0; i < NSTEP; i++) {
        if (i) { const d = document.createElement('span'); d.className = i === FIN_I ? 'sep fin' : 'sep'; d.textContent = i === FIN_I ? '▶' : '›'; el.appendChild(d); }
        const s = document.createElement('i'), t = seq[i];
        s.style.setProperty('--gc', GLYPH_COLOR[t]);
        s.innerHTML = '<em>' + GLYPH[t] + '</em><kbd>' + SG.esc(KL[t]) + '</kbd>' + (i === FIN_I && f.finName ? '<span>' + SG.esc(f.finName) + '</span>' : '') + '<b class="rg"></b>';
        if (i === FIN_I) s.className = 'fin';
        el.appendChild(s); slots.push(s);
      }
      this.rib = { el, slots, next: -1, k: -1, now: false, lock: -1, cur: -1, dirty: false, idleAt: 0, placed: false,
        chain, cb: chain.firstChild, cs: chain.lastChild, chainAt: 0, KL };
    }
    // 谱条放在图例之上（图例在窄屏会折成两行）：按图例的实际高度定位；没有图例（触摸）时用样式表的位置
    placeRibbon() {
      const R = this.rib;
      if (!R || !this.legend || !this.root.getBoundingClientRect) return;
      const lr = this.legend.getBoundingClientRect(), rr = this.root.getBoundingClientRect();
      if (lr.height > 0) R.el.style.bottom = Math.round(rr.bottom - lr.top + 6) + 'px';
    }
    ribReset() {
      const R = this.rib; if (!R) return;
      for (const s of R.slots) { s.classList.remove('ink', 'blk', 'next', 'now', 'lock', 'cur', 'miss', 'brk', 'skip', 'm-on', 'm-late'); s.removeAttribute('data-m'); }
      R.next = -1; R.k = -1; R.now = false; R.lock = -1; R.cur = -1; R.dirty = false;
    }
    // 第 i 式（0 起）：cls 填墨 / 半格 / 叉 / 跳过；m 节拍标记 准 · 迟 · 早（'' 清掉）
    ribMark(i, cls, m) {
      const R = this.rib; if (!R || !(i >= 0 && i <= FIN_I)) return;
      const s = R.slots[i];
      if (cls) s.classList.add(cls);
      if (m !== undefined) {
        s.classList.remove('m-on', 'm-late');
        if (m) { s.setAttribute('data-m', SG.I18n && SG.I18n.isEn() ? (m === '准' ? '✓' : '~') : m); s.classList.add(m === '准' ? 'm-on' : 'm-late'); } else s.removeAttribute('data-m');
      }
      R.dirty = true; R.idleAt = this.realT + 1.4;
      R.el.classList.remove('idle');
    }
    // 连段横幅（谱条上方）：kind 'go' 连段发动 · 'step' 第 n 式 · 'fin' 终结技 · 'brk' 连段中断（sub 写原因）
    ribChain(kind, big, sub) {
      const R = this.rib; if (!R) return;
      const c = R.chain;
      R.cb.textContent = big; R.cs.textContent = sub || '';
      c.className = 'sgd-chain on k-' + kind;
      void c.offsetWidth; c.classList.add('pop');
      R.chainAt = this.realT + (kind === 'brk' ? 1.1 : kind === 'fin' ? 1.4 : 1.6);
    }
    ribCur(i) {
      const R = this.rib; if (!R) return;
      if (R.cur >= 0 && R.slots[R.cur]) R.slots[R.cur].classList.remove('cur');
      R.cur = i;
      if (i >= 0 && R.slots[i]) { R.slots[i].classList.add('cur'); R.slots[i].classList.remove('lock'); }
    }
    // 玩家认得对手招式谱的哪几式：存档里的见识（SG.Combos.known）+ 本场已经出过的步
    knownMask(f) {
      let m = f.seenMask | 0;
      try { if (SG.Combos && typeof SG.Combos.known === 'function' && f.gen && f.gen.name) m |= SG.Combos.known(SG.G, f.gen.name); } catch (e) { /* 无存档 */ }
      return m;
    }
    // 终结技名：毛笔字从出招一方滑入（0.9 秒，不挡操作，§8.7）
    // 第五版：招牌技的名号（比终结技小一号，从本人一侧滑入）
    skBanner(idx, name, col) {
      const el = document.createElement('div');
      el.className = 'sgd-fin skb ' + (idx === 0 ? 'a' : 'b');
      el.style.setProperty('--skc', col || '#ffe9b0');
      el.innerHTML = '<em>招牌技</em><strong>' + SG.esc(name) + '</strong>';
      this.root.appendChild(el);
      setTimeout(() => el.remove(), 1000);
    }
    finBanner(idx, name, full) {
      const el = document.createElement('div');
      el.className = 'sgd-fin ' + (idx === 0 ? 'a' : 'b');
      el.innerHTML = '<em>' + (full ? '五式 · 终结技' : '终结技') + '</em><strong>' + SG.esc(name) + '</strong>';
      this.root.appendChild(el);
      setTimeout(() => el.remove(), 1000);
    }
    // 墨点（普通混合的尘埃粒子池；暗色在加色火花里看不见）
    inkSpray(x, y, n, dir) {
      const r = this.fxR;
      for (let i = 0; i < n; i++) {
        const a = (r.nextDouble() - 0.5) * 1.8, v = 2.2 + r.nextDouble() * 3.2;
        this.dust.add({ x, y, z: 0.25, vx: (dir || 1) * Math.cos(a) * v, vy: Math.sin(a) * v + 1.2, vz: (r.nextDouble() - 0.5) * 1.4,
          r: 0.12, g: 0.08, b: 0.06, a: 0.85, size: 0.05 + r.nextDouble() * 0.07, grow: 0.3, life: 0.35 + r.nextDouble() * 0.3, drag: 3, grav: 7, ac: 1.5 });
      }
    }
    announce(text, cls, sub, sec) {
      const d = document.createElement('div');
      if (cls) d.className = cls;
      d.innerHTML = SG.esc(text) + (sub ? '<small>' + SG.esc(sub) + '</small>' : '');
      const dur = sec || 1.0;
      d.style.animationDuration = dur + 's';
      this.ann.innerHTML = '';
      this.ann.appendChild(d);
      setTimeout(() => { if (d.parentNode) d.parentNode.removeChild(d); }, dur * 1000 + 50);
    }
    floatDmg(x, y, text, cls) {
      const el = document.createElement('div');
      el.className = 'sgd-dmg' + (cls ? ' ' + cls : '');
      el.textContent = text;
      this.dmgLayer.appendChild(el);
      const big = /parry|lock/.test(cls || '');
      this.dmgs.push({ el, p: new THREE.Vector3(x, y, 0.3), t: 0, vx: big ? 0 : (this.fxR.nextDouble() - 0.5) * 0.6, life: big ? 1.25 : 0.9, pop: big });
      if (this.dmgs.length > 10) { const o = this.dmgs.shift(); o.el.remove(); }
      return el;
    }
    // 画面四周一圈金光（格开得手的提示，约 0.08 秒亮起后淡去）
    edgeFlash() {
      if (!this.edgeEl) return;
      const f = this.edgeEl;
      f.style.transition = 'none'; f.style.opacity = '1';
      void f.offsetWidth;
      f.style.transition = 'opacity .3s ease-out .08s'; f.style.opacity = '0';
    }
    screenFlash(a) {
      const f = this.flashEl;
      f.style.transition = 'none'; f.style.opacity = String(a);
      void f.offsetWidth;
      f.style.transition = 'opacity .28s ease-out'; f.style.opacity = '0';
    }

    resize(w, h) {
      this.rootRect = null; this.hudBot = null;
      if (this.rib) this.rib.placed = false;
      this.compact = h < 540 || w < 700;
      if (this.root) this.root.classList.toggle('sgd-compact', this.compact);
      if (this.camera) { this.camera.aspect = Math.max(0.2, w / Math.max(1, h)); this.camera.updateProjectionMatrix(); }
    }

    // ------------------------------------------------------------ 特效 --
    spawnMote(init) {
      const r = this.moteR;
      const c = C(this.kind === 'forest' ? '#e8ffb0' : this.kind === 'castle' ? '#ffb070' : '#fff0c8');
      const life = 6 + r.nextDouble() * 6;
      this.motes.add({ x: (r.nextDouble() * 2 - 1) * 12, y: 0.2 + r.nextDouble() * 4, z: -3 + r.nextDouble() * 5, vx: 0.15 + r.nextDouble() * 0.2, vy: (r.nextDouble() - 0.3) * 0.12, vz: 0,
        r: c.r, g: c.g, b: c.b, a: 0.35 + r.nextDouble() * 0.35, size: 0.035 + r.nextDouble() * 0.04, life, ac: 2, fadeIn: 0.2 });
      if (init) this.motes.parts[this.motes.parts.length - 1].age = r.nextDouble() * life;
    }
    burst(x, y, z, color, n, speed, opts) {
      const r = this.fxR, c = C(color);
      opts = opts || {};
      for (let i = 0; i < n; i++) {
        const a = r.nextDouble() * Math.PI * 2, e = (r.nextDouble() - 0.35) * Math.PI * 0.8 * (opts.spread || 1);
        const v = speed * (0.4 + r.nextDouble() * 0.8);
        this.sparks.add({ x, y, z, vx: Math.cos(a) * Math.cos(e) * v + (opts.dir || 0) * speed * 0.6, vy: Math.sin(e) * v + speed * 0.25, vz: Math.sin(a) * Math.cos(e) * v * 0.5,
          r: c.r, g: c.g, b: c.b, a: 1, size: (opts.size || 0.09) * (0.6 + r.nextDouble() * 0.8), life: (opts.life || 0.35) * (0.6 + r.nextDouble() * 0.7), grav: opts.grav === undefined ? 9 : opts.grav, drag: 2.2, ac: 1.5, floor: true });
      }
    }
    puff(x, n, scale, dir) {
      const r = this.fxR, pal = this.arena.pal;
      const c = mixC(pal.lane, '#e8dcc8', 0.35);
      for (let i = 0; i < n; i++) {
        const v = (0.6 + r.nextDouble() * 1.4) * scale;
        this.dust.add({ x: x + (r.nextDouble() - 0.5) * 0.4, y: 0.08 + r.nextDouble() * 0.15, z: (r.nextDouble() - 0.5) * 0.6, vx: (dir || (r.nextDouble() < 0.5 ? -1 : 1)) * v * (0.4 + r.nextDouble()), vy: 0.3 + r.nextDouble() * 0.7 * scale, vz: (r.nextDouble() - 0.5) * v,
          r: c.r, g: c.g, b: c.b, a: 0.45, size: (0.35 + r.nextDouble() * 0.4) * scale, grow: 2.2, life: 0.7 + r.nextDouble() * 0.6, drag: 2.5, grav: -0.2, ac: 1.2 });
      }
    }
    // 镜头一顿（命中）：dir 出手方向，amt 沿该方向推开的距离（米），zoom 往里收的比例；updateCamera 里按真实时间弹回
    kick(dir, amt, zoom) {
      if (Math.abs(amt) > Math.abs(this.kickX)) this.kickX = dir * amt;
      if (zoom > this.kickZ) this.kickZ = zoom;
    }
    star(x, y, color, size) {
      const s = this.stars.find(o => o.t >= 1) || this.stars[0];
      s.s.position.set(x, y, 0.35); s.s.material.color.set(color); s.t = 0; s.size = size; s.s.visible = true;
      s.s.material.rotation = this.fxR.nextDouble() * 0.8 - 0.4;
    }
    ring(x, color, size, life) {
      const g = this.rings.find(o => o.t >= 1) || this.rings[0];
      g.o.position.set(x, 0.06, 0); g.o.material.color.set(color); g.t = 0; g.size = size; g.life = life || 0.5; g.o.visible = true;
    }

    // 处理逻辑事件 → 画面、声音、HUD
    events() {
      const E = this.sim.events;
      if (!E.length) return;
      const sim = this.sim;
      for (const e of E) {
        switch (e.type) {
          case 'hit': {
            const att = sim.f[e.att], def = sim.f[e.def];
            const sp = e.move === 'special';
            const spc = (att.idx === 0 ? this.spA : this.spB).color || (att.idx === 0 ? this.colA : this.colB);
            const col = e.guarded ? '#bfe0ff' : sp ? spc : e.big ? '#ffc040' : '#fff0b0';
            // 打击感修订：轻 / 中 / 重三档（lv 0 / 1 / 2）各有各的火花量、震屏、镜头一顿与受击反应；火花按兵器的种类出
            // （刃：细长的金白火星顺着刀势飞；枪矛：一束向前的锥形火星；钝器：碎屑与一团尘；羽扇：淡青的风絮）
            const lv = e.big || e.riposte || e.crit ? 2 : e.dmg >= 3 ? 1 : 0;
            const wk = wpnKind(att), wdef = this.war[def.idx];
            if (e.guarded) {
              // 被挡：兵器相交处一小簇冷蓝的火星（不闪人）、守方脚下一线尘土向后拖、短促发闷的「铛」——和命中的暖色、闪白、肉声完全两样
              this.burst(e.x, e.y, 0.2, '#bfe0ff', 9, 3.2, { dir: -att.face * 0.5, size: 0.08, life: 0.22 });
              this.star(e.x, e.y, '#a8d0ff', 0.9 + Math.min(0.8, lv * 0.3));
              this.puff(def.x + att.face * 0.2, 2 + lv, 0.45, att.face);
              if (wdef.hitReact) { wdef.hitReact(0.012 + lv * 0.006, 0.03 + lv * 0.02, false, false); wdef.flashHit('#7fb4ff', 0.42); }
              this.shake = Math.max(this.shake, 0.03 + lv * 0.012);
              this.kick(att.face, 0.02 + lv * 0.012, 0);
            } else {
              const n = Math.round((wk === 'blunt' ? 6 : 9) + e.dmg * (wk === 'pierce' ? 1.6 : 2.0));
              const v = 5 + e.dmg * 0.25;
              if (wk === 'pierce') this.burst(e.x, e.y, 0.2, col, n, v * 1.25, { dir: att.face * 1.5, size: 0.08, life: 0.3, spread: 0.35 });
              else if (wk === 'blunt') { this.burst(e.x, e.y, 0.2, col, n, v * 0.8, { dir: att.face, size: 0.15, life: 0.4 }); this.puff(def.x, 3 + lv * 2, 0.6 + lv * 0.15, att.face); }
              else if (wk === 'fan') this.burst(e.x, e.y, 0.2, sp ? spc : '#d8fff4', n + 4, v * 0.7, { dir: att.face, size: 0.13, life: 0.5, grav: -1.5 });
              else this.burst(e.x, e.y, 0.2, col, n, v, { dir: att.face, size: e.big ? 0.12 : 0.09 });
              this.burst(e.x, e.y, 0.2, '#ffffff', 4 + lv, 2.5, { dir: att.face, size: 0.14, life: 0.14, grav: 0 });
              this.star(e.x, e.y, sp ? spc : e.big ? '#ffd27a' : '#ffffff', 1.0 + lv * 0.35 + Math.min(1.4, e.dmg * 0.08));
              this.shake = Math.max(this.shake, 0.035 + lv * 0.035 + e.dmg * 0.008 + (e.riposte ? 0.05 : 0));
              // 镜头一顿：顺着出手的方向推一下、重的再往里收一点（真实时间里弹回，不加整屏的处理）
              this.kick(att.face, 0.05 + lv * 0.05 + (e.crit ? 0.04 : 0), lv === 2 ? 0.035 + (e.crit ? 0.02 : 0) : lv === 1 ? 0.012 : 0);
              if (wdef.hitReact) wdef.hitReact(0.022 + lv * 0.014, 0.06 + lv * 0.05, lv === 2, e.line === 'low');
              wdef.flashHit(e.crit ? '#ffe9a8' : e.big ? '#ffd0a0' : '#ffffff', lv === 2 ? 1 : lv === 1 ? 0.85 : 0.7);
            }
            if (e.guarded) { sfx('duel', 0.55); synth('clank', 0.5 + lv * 0.15); this.floatDmg(e.x, e.y + 0.3, e.dmg > 0 ? String(e.dmg) : '格', 'g'); if (e.deflect) this.floatDmg(def.x, 2.4, '硬挡', 'lbl'); }
            else {
              sfx('hit', Math.min(1, 0.55 + e.dmg * 0.03));
              if (wk === 'edge' || wk === 'pierce') synth('slash', 0.35 + lv * 0.2);
              if (e.big || wk === 'blunt') synth('thud', wk === 'blunt' ? 0.45 + lv * 0.2 : 0.5);
              this.floatDmg(e.x, e.y + 0.3, String(e.dmg), e.crit ? 'big crit' : e.big ? 'big' : '');
              if (e.counter) this.floatDmg(e.x, e.y + 0.75, '破绽', 'lbl');
              if (e.riposte) {
                // 反击得手：金色爆散 + 闪白 + 重击闷响
                this.floatDmg(e.x, e.y + 0.85, '反击', 'lbl ctr');
                this.burst(e.x, e.y, 0.2, '#ffd860', 34, 6.5, { dir: att.face, size: 0.12, life: 0.45 });
                this.ring(def.x, '#ffd060', 4, 0.5);
                this.screenFlash(0.28);
                synth('thud', 0.9);
              }
            }
            if (e.breaks) { this.floatDmg(def.x, 2.4, e.crush ? '压制破防' : '破防', 'lbl'); if (!e.crush) sfx('rock', 0.6); }
            // 第四版 §3 / §13.2：会心——金白闪光、墨点四溅、金色「会心」；低段命中——脚下扬尘、低沉的震动
            if (e.crit && !e.guarded) {
              this.floatDmg(e.x, e.y + 0.95, '会心', 'lbl crit');
              this.burst(e.x, e.y, 0.2, '#fff1c0', 26, 7, { dir: att.face, size: 0.12, life: 0.4 });
              this.inkSpray(e.x, e.y, 12, att.face);
              this.star(e.x, e.y, '#ffd860', 3.2);
              this.screenFlash(0.22);
              sfxOr('crit', 0.9, () => sfx('duel', 0.6));
            }
            if (e.line === 'low' && !e.guarded) { this.puff(def.x, 8, 0.9, att.face); this.shake = Math.max(this.shake, 0.08); sfxOr('lowHit', 0.7); }
            // 第五版：武技命中的字样（擒拿 / 追刺 / 看穿 / 霸体）；招牌技得手，那一侧的兵卒欢呼
            if (e.grab) { this.floatDmg(def.x, def.y + 2.4, '擒拿', 'lbl ctr'); this.puff(def.x, 10, 1.0, att.face); this.shake = Math.max(this.shake, 0.1); synth('thud', 0.8); }
            if (e.chase && !e.guarded) this.floatDmg(e.x, e.y + 0.85, '追刺', 'lbl ctr');
            if (e.read && !e.guarded) this.floatDmg(e.x, e.y + 1.05, '看穿', 'lbl ctr');
            if (e.armor) { this.floatDmg(def.x, def.y + 2.45, '霸体', 'lbl'); this.war[def.idx].flashHit('#ffcf70', 0.6); }
            if (e.sig && !e.guarded && this.arena.rally) this.arena.rally(att.idx, this.realT);
            if (e.big && !e.guarded) { this.ring(def.x, col, 3.2, 0.45); this.puff(def.x, 6, 0.8, att.face); }
            if (sp && e.finisher) { this.screenFlash(0.5); this.ring(def.x, spc, 6, 0.7); }
            const H = this.hud[def.idx];
            H.trailDelay = 0.45;
            H.s.classList.remove('hit'); void H.s.offsetWidth; H.s.classList.add('hit');
            if (e.combo >= 2) {
              const cb = this.combo[att.idx];
              cb.querySelector('b').textContent = e.combo;
              cb.querySelector('em').textContent = e.step > 0 ? e.step + '/' + NSTEP : '';   // 自己的连段里：第 k 式 / 5（§8.8）
              cb.classList.add('on'); cb.classList.remove('pop'); void cb.offsetWidth; cb.classList.add('pop');
              cb.hideAt = this.realT + 1.3;
            }
            // 招式谱条：落下的一式填墨（被挡填半格），木鱼轻响（§8.8、§13.3 comboTick）
            if (this.rib && att.idx === this.player && e.step > 0) { this.ribMark(e.step - 1, e.guarded ? 'blk' : 'ink'); sfxOr('comboTick', 0.15); }
            // 招式提示（§12.3）：敌方连段第 k 式打到（或被挡）0.1 秒后，若认得第 k+1 式，在他头上亮出那一式的字形
            if (this.hint) {
              if (this.hint.who === att.idx) this.hint.until = 0;
              if (def.idx === this.player && att.idx !== this.player && e.step > 0 && e.step < NSTEP && (this.knownMask(att) & (1 << e.step))) {
                const t = att.seqStr[e.step], Hn = this.hint;
                Hn.who = att.idx; Hn.at = sim.clock + 0.1; Hn.until = Hn.at + 0.5;
                Hn.b.textContent = GLYPH[t]; Hn.el.style.setProperty('--gc', GLYPH_COLOR[t]);
              }
            }
            if (this.player === def.idx && !e.guarded) { try { if (navigator.vibrate) navigator.vibrate(e.big ? 30 : 12); } catch (err) { /* 忽略 */ } }
            break;
          }
          case 'swing': {
            const f = sim.f[e.who];
            this.trailOn[e.who] = this.realT + (e.move === 'heavy' || e.move === 'special' ? 0.2 : 0.14);
            synth('whoosh', e.move === 'heavy' ? 1 : 0.65);
            if (e.move === 'heavy' && e.charge > 0.6) this.puff(f.x, 4, 0.6, f.face);
            break;
          }
          case 'arrow': {
            const f = sim.f[e.who];
            synth('twang', e.fin ? 1 : 0.7);
            synth('whoosh', e.fin ? 0.9 : 0.5);
            if (e.fin) { this.shake = Math.max(this.shake, 0.06); this.burst(f.x + f.face * 0.7, 1.4, 0.1, '#fff0c0', 12, 3, { dir: f.face, grav: 0, life: 0.25 }); }
            break;
          }
          case 'parryStart': {
            // 格开架势：刃口一点冷光（受击硬直中按下时在胸前）
            const w = this.war[e.who];
            const p = e.stunned ? w.chestW : w.tipW[0];
            this.star(p.x, p.y, '#cfeeff', e.stunned ? 0.9 : 1.2);
            if (!e.stunned) synth('whoosh', 0.3);
            break;
          }
          case 'parry': {
            const att = sim.f[e.att], def = sim.f[e.def];
            // 火花四溅（冷白 + 金）、大星芒、地面冲击环、闪白、震屏、慢镜头、镜头推近
            // 打击感修订：火星数量减半、去掉那团大颗白粒（慢镜里停留太久，白茫茫一片把两个人都盖住了），闪白减轻；
            // 认格开靠的是：金 + 冷白的大星芒、一圈金边、长长的金铁回响、慢镜与侧倾、被格开的人整个向后弹开
            this.burst(e.x, e.y, 0.25, '#e4f6ff', 26, 7.5, { dir: att.face, size: 0.09, life: 0.45, grav: 6 });
            this.burst(e.x, e.y, 0.25, '#ffd27a', 18, 5.5, { dir: att.face, size: 0.08, life: 0.45 });
            this.star(e.x, e.y, '#eaf7ff', 3.6);
            this.star(e.x, e.y, '#ffd27a', 2.4);
            this.burst(e.x, e.y, 0.25, '#fff4d0', 12, 9.5, { size: 0.06, life: 0.34, grav: 3 });
            this.ring(def.x, '#a8d8ff', 4.4, 0.45);
            this.screenFlash(0.16);
            this.edgeFlash();
            this.shake = Math.max(this.shake, 0.13);
            this.kick(-att.face, 0.1, 0.03);
            if (this.war[att.idx].hitReact) this.war[att.idx].hitReact(0.03, 0.16, true, false);
            if (!sim.result) { this.slow = Math.min(this.slow, 0.28); this.slowT = Math.max(this.slowT, 0.34); }
            this.zoom = { who: def.idx, until: this.realT + 0.6, parry: true };
            this.war[att.idx].flashHit('#a8d8ff', 0.55);
            synth('parry', 1);
            sfx('duel', 0.5);
            this.floatDmg(def.x, def.y + 2.35, '格开！', 'lbl parry');
            this.hud[def.idx].pchip.classList.add('ctr');
            if (this.player === def.idx) {
              if (this.touch) { const b = this.touch.B.parry; b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash'); }
              try { if (navigator.vibrate) navigator.vibrate([18, 30, 18]); } catch (err) { /* 忽略 */ }
            }
            break;
          }
          case 'parryWhiff': { const f = sim.f[e.who]; this.floatDmg(f.x, f.y + 2.2, '落空', 'lbl miss'); synth('whoosh', 0.25); break; }
          case 'parryEarly': { const f = sim.f[e.who]; this.floatDmg(f.x, f.y + 2.5, '过早', 'lbl miss'); break; }
          case 'heavyGo': {
            // 重击起手预兆：刃口闪出一点红光并「铮」一声（满蓄更亮）
            const w = this.war[e.who];
            this.star(w.tipW[0].x, w.tipW[0].y, e.charge >= 0.85 ? '#ff6a3a' : '#ffb070', 1.2 + e.charge * 1.0);
            synth('shing', 0.5 + e.charge * 0.5);
            break;
          }
          case 'backstep': this.puff(sim.f[e.who].x, 5, 0.6, sim.f[e.who].face); synth('whoosh', 0.35); break;
          case 'jump': this.puff(sim.f[e.who].x, 4, 0.5); break;
          case 'land': this.puff(e.x, 5, 0.6); break;
          case 'dash': this.puff(sim.f[e.who].x, 5, 0.6, -sim.f[e.who].face); synth('whoosh', 0.4); break;
          case 'down': this.puff(e.x, 14, 1.2); this.shake = Math.max(this.shake, 0.12); synth('thud', 0.8); this.ring(e.x, '#e8d8b8', 3.4, 0.5); break;
          case 'chargeFull': { const f = sim.f[e.who]; this.burst(f.x + f.face * 0.3, 1.4, 0.2, '#ffe08a', 16, 2.5, { grav: -2, life: 0.5 }); sfx('coin', 0.5); break; }
          case 'guardbreak': this.shake = Math.max(this.shake, 0.12); break;
          case 'special': {
            const f = sim.f[e.who], spx = f.idx === 0 ? this.spA : this.spB;
            this.cutIn(f.idx, spx);
            this.zoom = { who: f.idx, until: this.realT + SPECIAL_FREEZE / Math.max(0.1, DuelGame.speed) + 0.15 };
            this.ring(f.x, spx.color || '#ffd040', 5, 0.8);
            this.burst(f.x, 1.2, 0, spx.color || '#ffd040', 40, 4, { grav: -3, life: 0.7, size: 0.1 });
            sfx('horn', 0.6);
            break;
          }
          case 'ko': {
            // 打击感修订：最后一击先定住约 0.3 秒（规则里的定格 0.16 秒，画面放慢一半），再放慢到 0.22 倍看他飞出去，
            // 「击破」两个大字等这一拍过了再出（原先和命中同一帧盖在两人身上；定格又被慢镜拉长到 0.7 秒，画面像卡住）
            this.slow = 0.5; this.slowT = 9; this.koCine = true;
            this.koAnnAt = this.realT + 0.55;
            this.screenFlash(0.5);
            this.shake = 0.25;
            this.kick(sim.f[1 - e.who].face, 0.16, 0.06);
            this.zoom = { who: e.who, until: this.realT + 1.9, ko: true };
            synth('thud', 1);
            sfx('rock', 0.8);
            break;
          }
          case 'timeup': this.announce('时间到', 'small', null, 1.4); sfx('horn', 0.5); break;
          // ---- 第四版事件（COMBAT-V4 §8.7 终结技与压制破防、§9.4 看破、§6.4 跃劈预兆、§8.3 迟滞、§8.8 招式谱条）----
          case 'finisher': {
            const att = sim.f[e.who], def = sim.f[e.def];
            if (e.name) this.finBanner(att.idx, e.name, e.full);
            this.ring(def.x, '#f0c050', 5.5, 0.7);
            this.burst(def.x, 1.3, 0.2, '#ffe6a0', 30, 5, { dir: att.face, life: 0.55 });
            this.inkSpray(def.x, 1.3, 14, att.face);
            sfxOr('finisher', 0.8, () => sfx('win', 0.35));
            // 0.35 秒的特写：打击停顿（规则里 0.15 秒）之后放慢到 0.35 倍 0.2 秒，镜头推近 8%、侧倾 2°（KO 时让给 KO 的慢镜）
            if (!sim.result) { this.finCine = true; this.zoom = { who: att.idx, until: this.realT + 0.55, fin: true }; }
            if (e.full && !this.sealDone[att.idx]) {
              this.sealDone[att.idx] = true;
              const s = this.seal8[att.idx]; s.classList.remove('on'); void s.offsetWidth; s.classList.add('on');
            }
            break;
          }
          case 'guardcrush': {
            // 压制破防：守势上的裂墨、纸裂般的脆响（「压制破防」字样随 hit 事件出）
            const def = sim.f[e.def];
            this.inkSpray(def.x, 1.35, 16, -def.face);
            this.shake = Math.max(this.shake, 0.14);
            this.war[def.idx].flashHit('#ffb090', 0.7);
            sfxOr('guardCrush', 0.8, () => sfx('hit', 0.8));
            break;
          }
          case 'breakParry': {
            // 看破连段：格开的火花照旧（parry 事件），另加「看破！」与清脆一声；玩家的招式谱条上这一式打墨叉
            const def = sim.f[e.def];
            this.floatDmg(def.x, def.y + 2.9, '看破！', 'lbl ctr');
            sfxOr('breakParry', 0.8, () => synth('parry', 0.6));
            if (this.rib && e.att === this.player) this.ribMark(e.step - 1, 'brk');
            break;
          }
          case 'ovhGo': {
            // 跃劈起手：刃口高处一点亮光（看得及的预兆，§13.2）
            const w = this.war[e.who];
            this.star(w.tipW[0].x, w.tipW[0].y + 0.2, '#fff4c8', 1.6);
            sfxOr('ovhGlint', 0.7, () => synth('shing', 0.7));
            break;
          }
          case 'delayGo': {
            // 迟滞的重步：刃口暖光（第三版重击预兆的样子）
            const w = this.war[e.who];
            this.star(w.tipW[0].x, w.tipW[0].y, '#ffb070', 1.3);
            synth('shing', 0.4);
            break;
          }
          case 'strStep': {
            if (!this.rib || e.who !== this.player) break;
            if (e.entry) { this.ribReset(); for (let j = 0; j < e.step; j++) this.ribMark(j, 'skip'); }
            if (e.beat) this.ribMark(e.step, null, e.beat === 'on' ? '准' : e.beat === 'early' ? '早' : '迟');
            else this.ribMark(e.step, null, '');
            this.ribCur(e.step);
            // 连段横幅：接上第二式 = 连段发动；之后每一式报第几式；第五式 = 终结技
            const ent = sim.f[e.who].entry || 0;
            if (e.fin) this.ribChain('fin', '终结技', (e.step + 1) + ' / ' + NSTEP);
            else if (e.step === ent + 1) { this.ribChain('go', '连段！', (e.step + 1) + ' / ' + NSTEP); sfxOr('comboTick', 0.25); }
            else if (e.step > ent + 1) this.ribChain('step', '第 ' + (e.step + 1) + ' 式', (e.step + 1) + ' / ' + NSTEP);
            break;
          }
          case 'strLock': {
            // 下一式的键已经记下（提前按下的也算）：那一格亮一下勾
            if (!this.rib || e.who !== this.player) break;
            const s = this.rib.slots[e.step];
            if (s) { s.classList.remove('next', 'now'); s.classList.add('lock'); this.rib.lock = e.step; this.rib.dirty = true; }
            break;
          }
          case 'strMiss':
            if (this.rib && e.who === this.player) { this.ribMark(e.step, 'miss'); this.ribCur(-1); this.ribChain('brk', '连段中断', '按错了 · 该按 ' + (this.rib.KL[e.want] || '')); }
            break;
          case 'strEarly': if (this.rib && e.who === this.player) this.ribMark(e.step, null, '早'); break;
          case 'strEnd':
            if (this.rib && e.who === this.player) {
              this.ribCur(-1);
              const s = this.rib.slots[e.step]; if (s) s.classList.add('miss');
              if (e.step >= (sim.f[e.who].entry || 0) + 2) this.ribChain('brk', '连段中断', '第 ' + (e.step + 1) + ' 式没接上');   // 连段发动过才报「断」
            }
            break;
          // ---- 第五版事件：武技、闪身、战吼、振奋、拼刀、气势 ----
          case 'skill': {
            const f = sim.f[e.who], w = this.war[e.who], col = e.color || '#ffe9b0';
            const el = this.floatDmg(f.x, f.y + 2.55, e.name, 'lbl sk' + (e.sig ? ' sig' : ''));
            if (el) el.style.setProperty('--skc', col);
            // 起手的预兆：刃口一点该式的色光（崩山看得最清楚：0.4 秒的举刃）
            if (w && w.tipW) this.star(w.tipW[0].x, w.tipW[0].y, col, e.kind === 'slam' ? 2.2 : 1.4);
            if (e.kind === 'slam') { this.burst(f.x, 1.6, 0.2, col, 14, 2.2, { grav: -2, life: 0.5 }); sfxOr('ovhGlint', 0.8, () => synth('shing', 0.9)); }
            else if (e.kind === 'evade') { this.puff(f.x, 6, 0.7, -f.face); synth('whoosh', 0.55); }
            else if (e.kind === 'thrust') { this.puff(f.x, 4, 0.6, -f.face); synth('shing', 0.6); }
            else if (e.kind === 'grab') synth('whoosh', 0.45);
            else synth('shing', 0.5);
            if (e.sig) { this.skBanner(f.idx, e.name, col); if (this.arena.rally) this.arena.rally(f.idx, this.realT); }
            if (this.player === e.who && this.touch) { const b = this.touch.B['skill' + (e.i + 1)]; if (b) { b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash'); } }
            break;
          }
          case 'skillNo': {
            // 冷却中按了武技：那一枚章抖一下
            const H = this.hud[e.who];
            const c = H && H.sk && H.sk[e.i];
            if (c && e.who === this.player) { c.el.classList.remove('no'); void c.el.offsetWidth; c.el.classList.add('no'); }
            break;
          }
          case 'evade': {
            const f = sim.f[e.who];
            this.floatDmg(e.x, e.y + 1.0, '闪', 'lbl ev');
            this.burst(e.x, e.y, 0.2, '#cfeeff', 14, 3.2, { dir: -f.face, size: 0.1, life: 0.35, grav: 0 });
            this.war[e.who].flashHit('#bfe8ff', 0.45);
            if (!sim.result) { this.slow = Math.min(this.slow, 0.45); this.slowT = Math.max(this.slowT, 0.18); }
            synth('whoosh', 0.7);
            break;
          }
          case 'roar': {
            const f = sim.f[e.who], o = sim.f[e.def];
            this.ring(f.x, '#ffb040', e.sig ? 7 : 5, 0.7);
            this.burst(f.x, 1.7, 0.2, '#ffd080', 22, 4, { grav: -1, life: 0.5, size: 0.11 });
            this.shake = Math.max(this.shake, e.sig ? 0.16 : 0.1);
            this.kick(f.face, 0.06, 0.03);
            sfxOr('roar', 0.9, () => { sfx('horn', 0.45); synth('thud', 0.7); });
            if (e.drained > 0) this.floatDmg(o.x, o.y + 2.2, '怒 −' + e.drained, 'lbl miss');
            if (e.dazed) { this.floatDmg(o.x, o.y + 2.6, '震慑', 'lbl ctr'); this.war[e.def].flashHit('#ffcf70', 0.6); }
            break;
          }
          case 'buff': {
            const f = sim.f[e.who];
            this.ring(f.x, '#ff9060', 4, 0.6);
            this.burst(f.x, 1.0, 0.2, '#ffb080', 26, 2.6, { grav: -4, life: 0.7, size: 0.1 });
            if (e.healed > 0) this.floatDmg(f.x, f.y + 2.2, '+' + Math.round(e.healed), 'lbl heal');
            synth('shing', 0.7);
            break;
          }
          case 'lock': {
            // 拼刀：两刃相抵——火星连迸、镜头推近、慢半拍
            this.burst(e.x, e.y, 0.25, '#fff0c0', 26, 6, { size: 0.09, life: 0.4 });
            this.star(e.x, e.y, '#ffe9b0', 3.2);
            this.floatDmg(e.x, e.y + 1.0, '拼刀！', 'lbl lock');
            this.shake = Math.max(this.shake, 0.12);
            this.zoom = { who: 0, until: this.realT + LOCK.T + 0.3, lock: true, x: e.x };
            synth('clank', 1); sfx('duel', 0.7);
            this.lockSparkAt = this.realT;
            break;
          }
          case 'lockEnd': {
            if (e.winner < 0) { this.floatDmg(e.x, 2.6, '势均力敌', 'lbl'); synth('clank', 0.6); this.zoom = null; break; }
            const w = sim.f[e.winner];
            this.floatDmg(w.x, w.y + 2.5, '震开！', 'lbl parry');
            this.burst(e.x, 1.45, 0.25, '#ffd27a', 30, 7, { dir: w.face, size: 0.1, life: 0.45 });
            this.ring(e.x, '#ffd060', 4.5, 0.5);
            this.screenFlash(0.18);
            this.shake = Math.max(this.shake, 0.14);
            if (!sim.result) { this.slow = Math.min(this.slow, 0.3); this.slowT = Math.max(this.slowT, 0.3); }
            this.zoom = { who: w.idx, until: this.realT + 0.5, parry: true };
            synth('parry', 1);
            if (this.arena.rally) this.arena.rally(w.idx, this.realT);
            break;
          }
          case 'surge': {
            // 气势：一方压过对方——观众那一侧欢呼；从对方手里夺过来是「逆转」
            const f = sim.f[e.who];
            if (e.turn) this.floatDmg(f.x, f.y + 2.9, '逆转！', 'lbl parry');
            else this.floatDmg(f.x, f.y + 2.9, '势', 'lbl mom');
            if (this.arena.rally) this.arena.rally(e.who, this.realT);
            if (this.momEl) { this.momEl.classList.remove('pop'); void this.momEl.offsetWidth; this.momEl.classList.add('pop'); }
            break;
          }
          default: break;
        }
      }
      E.length = 0;
    }

    cutIn(idx, sp) {
      const gen = idx === 0 ? this.genA : this.genB, col = idx === 0 ? this.colA : this.colB;
      const el = document.createElement('div');
      el.className = 'sgd-cut ' + (idx === 0 ? 'a' : 'b');
      el.style.setProperty('--sc', sp.color || col);
      el.appendChild(portraitEl(gen, '#fff2c8', 120, 'angry', idx === 1));
      const t = document.createElement('div');
      t.className = 't';
      t.innerHTML = '<small>' + SG.esc(gen.name) + ' · 绝技</small><b>' + SG.esc(sp.name) + '</b>';
      el.appendChild(t);
      el.style.animationDuration = Math.max(0.5, 1.0 / Math.max(0.5, DuelGame.speed)) + 's';
      this.root.appendChild(el);
      setTimeout(() => el.remove(), 1100);
    }

    // ------------------------------------------------------------ 每帧 --
    update(dt) {
      if (this.disposed) return;
      const t0 = performance.now();
      const sim = this.sim;
      this.realT += dt;
      // 暂停（竖屏遮罩 / 页面隐藏）：模拟与计时停住，清掉按住的输入；恢复后「继续」倒数片刻再开打
      let hold = false;
      if (sim.running && !sim.result) {
        if (this.paused) {
          if (!this._pause) { this._pause = true; this._inWas = !!(this.input && this.input.enabled); if (this.input) this.input.setEnabled(false); }
          this._resumeAt = 0;
          hold = true;
        } else if (this._pause) {
          this._pause = false;
          this._resumeAt = this.realT + 1.0;
          this.announce('继　续', 'small', null, 1.0);
        }
        if (this._resumeAt) {
          if (this.realT < this._resumeAt) hold = true;
          else { this._resumeAt = 0; if (this.input && this._inWas) this.input.setEnabled(true); }
        }
      }
      if (hold) {
        this.acc = 0;
        if (this.zoom) this.zoom.until += dt;
        for (let i = 0; i < 2; i++) if (this.trailOn[i] > this.realT - dt) this.trailOn[i] += dt;
      } else if (this.slowT > 0) { this.slowT -= dt; if (this.slowT <= 0) this.slow = 1; }
      // 终结技特写（§8.7）：打击停顿结束后放慢到 0.35 倍、0.2 秒
      if (this.finCine && sim.hitstop <= 0) { this.finCine = false; if (!sim.result) { this.slow = Math.min(this.slow, 0.35); this.slowT = Math.max(this.slowT, 0.2); } }
      // KO：定格过后放慢到 0.22 倍 1.15 秒；「击破」在最后一击之后约半秒出
      if (this.koCine && sim.hitstop <= 0) { this.koCine = false; this.slow = 0.22; this.slowT = 1.15; }
      if (this.koAnnAt && this.realT >= this.koAnnAt) { this.koAnnAt = 0; if (!this.skipped) this.announce('击　破', 'red', null, 1.5); }
      const ts = hold ? 0 : DuelGame.speed * this.slow;
      this.acc += dt * ts;
      let n = 0;
      while (this.acc >= DT && n < 24) { sim.step(DT); this.acc -= DT; n++; }
      if (n >= 24) this.acc = 0;
      this.events();
      const adt = dt * ts;
      const frozen = sim.hitstop > 0;
      for (let i = 0; i < 2; i++) {
        const w = this.war[i];
        w.ctr = sim.countering(sim.f[i]) ? sim.f[i].counterUntil - sim.clock : 0;
        w.update(frozen || sim.freeze[i] > 0 ? 0 : adt, frozen, hold ? 0 : dt);
        if (this.poseHook) this.poseHook(w, frozen || sim.freeze[i] > 0 ? 0 : adt);     // 描线 2D：逐张换画
        // 刀光：起手的后半段（兵器开始挥出）到判定结束——画在挥出去的那道弧上，不是收招的回程上
        // （原先由 swing 事件在判定开始时才打开：兵器已经到位，刀光只描到收回的一段）
        const f = sim.f[i];
        const sph = w.swingPh;
        const on = (sph === undefined ? this.realT < this.trailOn[i] : sph >= w.swingFrom && sph < TRAIL_PH1) || (f.state === 'special' && f.t > SPECIAL_FREEZE && !f.bow);
        const spc = (i === 0 ? this.spA : this.spB).color;
        // 颜色随招式的轻重：轻 冷白 / 中 白 / 重 暖黄 / 终结 金 / 蓄满的重击 橙
        const mvv = f.mv;
        const tc = f.state === 'special' ? (spc || '#ffd060') : f.state === 'heavy' ? (f.charge > 0.8 ? '#ffb040' : '#ffe0a0') : mvv && mvv.fin ? '#ffd27a' : mvv && mvv.type === 'H' ? '#ffe6b8' : mvv && mvv.type === 'M' ? '#f2f5ff' : '#dfe8ff';
        const tcol = trailCol(tc);
        for (let k = 0; k < (w.wpn2 ? 2 : 1); k++) {
          const tr = this.trails[i * 2 + k];
          tr.on = on; tr.color.copy(tcol);
          if (!frozen) tr.push(w.baseW[k], w.tipW[k], adt);
          tr.update(adt);
        }
        // 蓄力 / 怒气满：上升的光点
        if (!frozen && (f.state === 'charge' || f.rage >= 100 || (f.state === 'special' && f.t < SPECIAL_FREEZE))) {
          const spx = i === 0 ? this.spA : this.spB;
          const rate = f.state === 'charge' ? 40 * (0.3 + f.charge) : f.state === 'special' ? 90 : 10;
          const cnt = this.fxR.nextDouble() < rate * adt % 1 ? Math.ceil(rate * adt) : Math.floor(rate * adt);
          const c = C(f.state === 'charge' ? '#ffd27a' : spx.color || '#ffb040');
          for (let j = 0; j < cnt; j++) this.sparks.add({ x: f.x + (this.fxR.nextDouble() - 0.5) * 0.7, y: 0.1 + this.fxR.nextDouble() * 1.4, z: (this.fxR.nextDouble() - 0.5) * 0.5, vx: 0, vy: 1.2 + this.fxR.nextDouble() * 1.6, vz: 0,
            r: c.r, g: c.g, b: c.b, a: 0.9, size: 0.06 + this.fxR.nextDouble() * 0.05, life: 0.5 + this.fxR.nextDouble() * 0.4, ac: 1.5 });
        }
      }
      this.updateArrows(adt);
      // 环境（帅旗、两军；城头火把）。胜负已分：胜方阵中欢呼
      if (sim.result && !this.arena.cheered && sim.endT > 0.6) this.arena.cheer(sim.result.winner, this.realT);
      this.arena.update(this.realT);
      for (const p of this.arena.torches) {
        const k = Math.floor(dt * 34 + this.fxR.nextDouble());
        for (let j = 0; j < k; j++) this.sparks.add({ x: p.x + (this.fxR.nextDouble() - 0.5) * 0.15, y: p.y, z: p.z, vx: (this.fxR.nextDouble() - 0.5) * 0.3, vy: 0.8 + this.fxR.nextDouble() * 0.8, vz: 0,
          r: 1, g: 0.55 + this.fxR.nextDouble() * 0.25, b: 0.2, a: 0.85, size: 0.22 + this.fxR.nextDouble() * 0.12, grow: -0.6, life: 0.45 + this.fxR.nextDouble() * 0.3, ac: 1.2 });
      }
      if (this.motes.parts.length < 70) this.spawnMote(false);
      const scale = (SG.Gfx.height || 720) / (2 * Math.tan(this.camera.fov * M.deg2rad / 2)) * (SG.Gfx.renderer ? SG.Gfx.renderer.getPixelRatio() : 1);
      // 火花在慢镜里最多慢到六成（格开、终结、KO 的慢镜里火星不再停在半空糊成一团）；尘土跟规则时间
      this.sparks.update(hold ? 0 : dt * DuelGame.speed * Math.max(0.6, this.slow), scale); this.dust.update(adt, scale); this.motes.update(dt, scale);
      for (const s of this.stars) {
        if (s.t >= 1) { s.s.visible = false; continue; }
        s.t = Math.min(1, s.t + adt / s.life);
        const k = Math.sin(s.t * Math.PI);
        s.s.scale.setScalar(s.size * (0.4 + s.t * 0.9));
        s.s.material.opacity = k;
      }
      for (const g of this.rings) {
        if (g.t >= 1) { g.o.visible = false; continue; }
        g.t = Math.min(1, g.t + adt / g.life);
        g.o.scale.setScalar(g.size * (0.2 + g.t));
        g.o.material.opacity = (1 - g.t) * 0.9;
      }
      this.updateCamera(dt);
      this.updateHud(dt);
      this.cost = performance.now() - t0;
    }

    updateArrows(dt) {
      const S = this.sim.shots;
      for (const a of this.arrows) {
        const sh = a.id ? S.find(x => x.id === a.id) : null;
        if (!sh) { a.id = 0; a.o.visible = false; }
      }
      for (const sh of S) {
        let a = this.arrows.find(x => x.id === sh.id);
        if (!a) {
          a = this.arrows.find(x => !x.id);
          if (!a) continue;
          a.id = sh.id; a.o.geometry = this.arrowGeo[sh.fin ? 1 : 0];
          a.o.scale.setScalar(sh.fin ? 1.9 : 1.45);
        }
        a.o.visible = true;
        const d = Math.sign(sh.vx) || 1;
        a.o.position.set(sh.x - d * 0.95 * a.o.scale.x, sh.y, 0.08);
        a.o.rotation.set(0, d > 0 ? 0 : Math.PI, 0);
        // 箭尾流光
        if (dt > 0) {
          const spx = this.sim.f[sh.owner].idx === 0 ? this.spA : this.spB;
          const c = C(sh.fin ? (spx.color || '#ffd040') : '#fff4d8');
          for (let j = 0; j < (sh.fin ? 3 : 2); j++) {
            this.sparks.add({ x: sh.x - d * (0.2 + this.fxR.nextDouble() * 0.6), y: sh.y + (this.fxR.nextDouble() - 0.5) * 0.05, z: 0.08, vx: -d * 0.6, vy: 0, vz: 0,
              r: c.r, g: c.g, b: c.b, a: 0.8, size: (sh.fin ? 0.13 : 0.07) * (0.6 + this.fxR.nextDouble() * 0.6), life: 0.22, ac: 1.2 });
          }
        }
      }
    }

    updateCamera(dt) {
      const sim = this.sim, a = sim.f[0], b = sim.f[1], cam = this.camera;
      const aspect = cam.aspect, tanV = Math.tan(cam.fov * M.deg2rad / 2), tanH = tanV * aspect;
      let mid = (a.x + b.x) / 2;
      const sep = Math.abs(a.x - b.x);
      // 第三版修订：取景更紧（两人约占画面高度的一半），两人拉开时镜头随距离后退
      const frac = this.touch ? 0.56 : this.compact ? 0.66 : 0.76;
      const fk = this.camFovK || 1;           // 画风换了焦距（长焦 / 广角）：距离的上下限随之放大，机位高度按原焦距的距离算
      let dist = M.clamp((sep + 2.2) / frac / (2 * tanH), 5.8 * fk, 15 * fk);
      dist = Math.max(dist, (this.touch ? 2.8 : 2.62) / (2 * tanV * (this.touch ? 0.64 : 0.74)));
      let hc = 1.55 + dist / fk * 0.045;
      let ground = this.touch ? 0.42 : 0.46;     // 地平线（脚下）在屏幕中的位置：NDC −ground
      // 特写：绝技发动 / KO
      const z = this.zoom;
      if (z && this.realT < z.until) {
        const f = sim.f[z.who];
        if (z.parry) {
          // 格开：镜头轻推近两人之间（偏向格开者），让弹开的一瞬看得清，随后缓缓拉回
          mid = M.lerp(mid, f.x, 0.3);
          const k = M.clamp01((z.until - this.realT) / 0.6);
          dist *= 1 - 0.2 * Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.5); hc -= 0.06;
        } else if (z.ko) {
          // KO 慢镜：轻推近，镜头不压低——两人全身留在顶栏之下；被击飞者腾空时地平线下移，把他留在画面里
          mid = M.lerp(mid, f.x, 0.55);
          dist *= 0.84; hc += 0.1;
          ground = (this.touch ? 0.48 : 0.5) + Math.min(0.28, 0.14 * Math.max(0, f.y));
        } else if (z.fin) {
          // 终结技：推近 8%（§8.7），随后拉回
          const k = M.clamp01((z.until - this.realT) / 0.55);
          mid = M.lerp(mid, f.x, 0.15);
          dist *= 1 - 0.08 * Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.5);
        } else if (z.lock) {
          // 拼刀：镜头推近两刃相抵之处，随相持时间越压越近
          const k = M.clamp01(1 - (z.until - this.realT) / (LOCK.T + 0.3));
          mid = M.lerp(mid, z.x, 0.5);
          dist *= 0.86 - 0.08 * k; hc -= 0.08;
        } else { mid = M.lerp(mid, f.x, 0.75); dist *= 0.62; hc -= 0.1; ground = 0.38; }
      } else this.zoom = null;
      // 开场：从侧后方推近
      if (this.introCam < 1) {
        const k = this.introCam, e = 1 - Math.pow(1 - k, 3);
        mid = M.lerp(mid - 4.5, mid, e); dist = M.lerp(dist * 0.55, dist, e); hc = M.lerp(0.9, hc, e);
      }
      const halfW = dist * tanH;
      const lim = Math.max(0, ARENA + 1.6 - halfW);
      mid = M.clamp(mid, -lim, lim);
      const alpha = Math.atan2(hc, dist), theta = alpha - Math.atan(ground * tanV);
      const k = 1 - Math.exp(-dt * (this.zoom ? 10 : 5));
      const want = TMP.v2 || (TMP.v2 = new THREE.Vector3());
      want.set(mid, hc, dist);
      if (this.snapCam) { this.camPos.copy(want); this.snapCam = false; } else this.camPos.lerp(want, k);
      const lookY = this.camPos.y - this.camPos.z * Math.tan(theta);
      this.camLook.set(this.camPos.x, lookY, 0);
      // 震屏
      this.shake = Math.max(0, this.shake - dt * 0.6) * Math.exp(-dt * 6);
      const s = this.shake, r = this.fxR;
      // 命中的一顿：位移与收近约 0.12 秒内弹回（临界阻尼的样子：指数衰减）
      const kd = Math.exp(-dt * 16);
      this.kickX *= kd; this.kickZ *= kd;
      const kx = this.kickX, kz = 1 - this.kickZ;
      cam.position.set(this.camPos.x + kx + (r.nextDouble() - 0.5) * s * 2, this.camLook.y + (this.camPos.y - this.camLook.y) * kz + (r.nextDouble() - 0.5) * s * 2, this.camPos.z * kz);
      cam.lookAt(this.camLook.x + kx * 0.6 + (r.nextDouble() - 0.5) * s, this.camLook.y + (r.nextDouble() - 0.5) * s, 0);
      // 格开得手：约 3° 的镜头侧倾，0.35 秒内回正
      if (z && z.parry && this.realT < z.until) { const u = M.clamp01(1 - (z.until - this.realT) / 0.6); if (u < 0.6) cam.rotateZ(0.055 * Math.sin(u / 0.6 * Math.PI) * (sim.f[z.who].face || 1)); }
      if (z && z.fin && this.realT < z.until) { const u = M.clamp01(1 - (z.until - this.realT) / 0.55); cam.rotateZ(0.035 * Math.sin(u * Math.PI) * (sim.f[z.who].face || 1)); }   // 终结技侧倾 2°
      if (this.camHook) this.camHook(cam, dt);      // 画风的镜头（立体擂台：斜 3/4 环绕）
      // 阴影与光照跟随镜头
      const L = this.lights;
      L.key.target.position.set(this.camPos.x, 0, 0);
      L.key.position.set(this.camPos.x - 6, 11, 8);
      L.rim.target.position.set(this.camPos.x, 1, 0);
      L.rim.position.set(this.camPos.x + 5, 5, -9);
      L.key.target.updateMatrixWorld(); L.rim.target.updateMatrixWorld();
    }

    updateHud(dt) {
      const sim = this.sim;
      for (let i = 0; i < 2; i++) {
        const f = sim.f[i], H = this.hud[i];
        const v = f.hp / 100;
        if (H.trail < v) H.trail = v;
        if (H.trailDelay > 0) H.trailDelay -= dt;
        else if (H.trail > v) H.trail = Math.max(v, H.trail - dt * 0.7);
        if (H.v !== v) { H.hp.querySelector('.fill').style.setProperty('--v', v.toFixed(3)); H.v = v; H.hp.classList.toggle('low', v <= 0.3); }
        if (H.tv !== H.trail) { H.hp.querySelector('.trail').style.setProperty('--v', H.trail.toFixed(3)); H.tv = H.trail; }
        const rv = Math.round(f.rage) / 100;
        if (H.rv !== rv) { H.rage.querySelector('i').style.setProperty('--v', rv.toFixed(2)); H.rv = rv; }
        const full = f.rage >= 100;
        if (full !== H.full) {
          H.full = full;
          H.rage.classList.toggle('full', full);
          H.lbl.classList.toggle('full', full);
          const sp = i === 0 ? this.spA : this.spB;
          const isP = this.player === i && !DuelGame.auto;
          H.lbl.innerHTML = full ? (this.compact ? '绝技' : '绝技「' + SG.esc(sp.name) + '」') + (isP && !SG.isTouch ? ' <b class="sgd-k r" style="font-size:.8em">I</b>' : '') : '怒';
          if (full && sim.running && !sim.result) this.floatDmg(f.x, 2.5, '怒气满', 'lbl');
          if (isP && this.touch) this.touch.B.special.classList.toggle('ready', full);
        }
        const cb = this.combo[i];
        if (cb.hideAt && this.realT > cb.hideAt) { cb.classList.remove('on'); cb.hideAt = 0; }
        // 格开冷却环 / 反击窗口
        const pp = Math.round((1 - sim.parryCd(f) / PARRY_CD) * 50) / 50;
        const pst = sim.countering(f) ? 'ctr' : pp >= 1 ? 'ready' : '';
        if (pp !== H.pp || pst !== H.pst) {
          H.pp = pp; H.pst = pst;
          H.pchip.style.setProperty('--p', String(pp));
          H.pchip.classList.toggle('ready', pst === 'ready'); H.pchip.classList.toggle('ctr', pst === 'ctr');
          if (this.player === i) {
            if (this.touch) { const b = this.touch.B.parry; b.style.setProperty('--p', String(pp)); b.classList.toggle('ready', pp >= 1); }
            if (this.legendU) this.legendU.classList.toggle('cool', pp < 1);
          }
        }
        // 第五版：武技冷却（章内的色条 = 冷却进度；就绪时描边发光）
        if (H.sk) for (let j = 0; j < H.sk.length; j++) {
          const x = f.skills[j], c = H.sk[j];
          if (!x) continue;
          const rd = sim.skillReady(f, x), d = x.def;
          const p = rd ? 1 : d.once ? 0 : M.clamp(Math.round((1 - sim.skillCd(f, x) / Math.max(1, d.cd || 1)) * 40) / 40, 0, 0.99);
          if (p !== c.p || rd !== c.rd) {
            c.p = p; c.rd = rd;
            c.el.style.setProperty('--p', String(p)); c.el.classList.toggle('ready', rd);
            if (this.player === i && this.touch) { const b = this.touch.B['skill' + (j + 1)]; if (b) { b.style.setProperty('--p', String(p)); b.classList.toggle('ready', rd); } }
          }
        }
      }
      // 第五版：气势与拼刀
      if (this.momEl) {
        const m = Math.round(sim.mom * 30) / 30;
        if (m !== this.momV) { this.momV = m; this.momEl.style.setProperty('--m', String(m)); this.momEl.classList.toggle('hot', Math.abs(m) >= MOMENTUM.SURGE); }
      }
      if (this.lockEl) {
        const lk = sim.lock;
        if (!!lk !== this.lockOn) { this.lockOn = !!lk; this.lockEl.classList.toggle('on', this.lockOn); }
        if (lk) this.lockEl.style.setProperty('--m', String(Math.round(lk.m * 50) / 50));
      }
      const left = Math.max(0, Math.ceil(sim.limit - sim.time));
      if (left !== this.lastLeft) { this.lastLeft = left; this.timerB.textContent = String(left); this.timerEl.classList.toggle('low', left <= 10); }
      const W = SG.Gfx.width || 1, Hh = SG.Gfx.height || 1;
      const v = TMP.v3 || (TMP.v3 = new THREE.Vector3());
      // 招式谱条：下一式的按键窗口开着时那一格跳动；连段结束 1.4 秒后清空
      const R = this.rib;
      if (R) {
        if (!R.placed) { R.placed = true; this.placeRibbon(); }
        const f = sim.f[this.player];
        const inStr = f.state === 'str' && f.strOn;
        // 下一式的时机圈：从开始收键（宽容：窗口开前 EARLY 秒）起缩小，缩到格子上 = 接续点（正好的节拍）；收键期间那一格发亮（now），
        // 收招完了的余裕（chainGrace）里继续亮着、慢慢淡出
        let nx = -1, k = 0, now = false;
        if (inStr && !f.strEnded && !f.lockType && f.strIdx >= 0 && f.strIdx < FIN_I) {
          const a = f.winOpen - (f.assist ? ASSIST.EARLY * f.spd : 0);
          if (f.t >= a && f.t <= f.winClose + 1e-9) { nx = f.strIdx + 1; k = M.clamp((f.cp - f.t) / Math.max(0.02, f.cp - a), 0, 1); now = f.t >= f.winOpen; }
        } else if (f.chainGrace) { nx = f.chainGrace.step; now = true; k = 0; }
        const kq = Math.round(k * 40) / 40;
        if (nx !== R.next) { if (R.next >= 0) R.slots[R.next].classList.remove('next', 'now'); if (nx >= 0) R.slots[nx].classList.add('next'); R.next = nx; R.k = -1; R.now = false; }
        if (nx >= 0) {
          const sl = R.slots[nx];
          if (kq !== R.k) { R.k = kq; sl.style.setProperty('--k', String(kq)); }
          if (now !== R.now) { R.now = now; sl.classList.toggle('now', now); }
          if (f.chainGrace) sl.style.setProperty('--fade', String(Math.round(M.clamp((f.chainGrace.until - sim.clock) / ASSIST.GRACE, 0, 1) * 20) / 20));
          else sl.style.removeProperty('--fade');
        }
        if (inStr || f.chainGrace) R.idleAt = this.realT + 1.4;
        else if (R.dirty && this.realT > R.idleAt) { this.ribReset(); R.el.classList.add('idle'); }
        if (R.chainAt && this.realT > R.chainAt) { R.chainAt = 0; R.chain.classList.remove('on'); }
      }
      // 招式提示：出招者头顶
      const Hn = this.hint;
      if (Hn) {
        const f = Hn.who >= 0 ? sim.f[Hn.who] : null;
        const vis = !!f && sim.clock >= Hn.at && sim.clock <= Hn.until && f.state === 'str' && f.strOn && !f.strEnded && !sim.result;
        if (vis) {
          v.set(f.x, f.y + 2.55, 0.3).project(this.camera);
          const rr = this.root.getBoundingClientRect ? this.rootRect || (this.rootRect = this.root.getBoundingClientRect()) : { left: 0, top: 0 };
          const x = (v.x * 0.5 + 0.5) * W, y = Math.max(this.hudBot || 0, (-v.y * 0.5 + 0.5) * Hh);
          Hn.el.style.transform = 'translate(' + (x - rr.left).toFixed(1) + 'px,' + (y - rr.top).toFixed(1) + 'px) translate(-50%,-50%)';
        }
        if (vis !== Hn.on) { Hn.on = vis; Hn.el.style.opacity = vis ? '1' : '0'; }
        if (!vis && f && sim.clock > Hn.until) Hn.who = -1;
      }
      // 伤害飘字
      for (let i = this.dmgs.length - 1; i >= 0; i--) {
        const d = this.dmgs[i];
        d.t += dt;
        const life = d.life || 0.9;
        if (d.t > life) { d.el.remove(); this.dmgs.splice(i, 1); continue; }
        v.copy(d.p); v.x += d.vx * d.t; v.y += d.t * (d.pop ? 0.35 : 0.9);
        v.project(this.camera);
        const rr = this.root.getBoundingClientRect ? this.rootRect || (this.rootRect = this.root.getBoundingClientRect()) : { left: 0, top: 0 };
        // 飘字不进顶栏（体力条 / 计时）：夹在顶栏下沿之下
        if (this.hudBot == null) { const tb = this.topEl && this.topEl.getBoundingClientRect ? this.topEl.getBoundingClientRect() : null; this.hudBot = tb && tb.height ? tb.bottom + 18 : 0; }
        const x = (v.x * 0.5 + 0.5) * W, y = Math.max(this.hudBot, (-v.y * 0.5 + 0.5) * Hh);
        const sc = d.pop ? (d.t < 0.14 ? 2.1 - d.t * 7.86 : 1 + 0.04 * Math.sin(d.t * 9)) : d.t < 0.12 ? 1.5 - d.t * 4 : 1;
        d.el.style.transform = 'translate(' + (x - rr.left).toFixed(1) + 'px,' + (y - rr.top).toFixed(1) + 'px) translate(-50%,-50%) scale(' + sc.toFixed(2) + ')';
        d.el.style.opacity = String(M.clamp01((life - d.t) * 3));
      }
    }

    // ------------------------------------------------------------ 流程 --
    wait(sec) {
      const until = this.realT + sec / Math.max(0.05, DuelGame.speed);
      return new Promise(res => {
        const tick = () => { if (this.disposed || this.realT >= until || this.skipped) res(); else requestAnimationFrame(tick); };
        tick();
      });
    }
    until(fn) {
      return new Promise(res => {
        const tick = () => { if (this.disposed || fn()) res(); else requestAnimationFrame(tick); };
        tick();
      });
    }
    // 测试钩子（DuelGame.manualClock = true 时主循环不再自己走）：推进 n 帧、每帧 dt 秒，最后渲染一次。
    // 软件渲染下每秒只有十来帧，看动作要靠它一帧一帧地截图（tests/duel.html ?manual=1）
    advance(n, dt) {
      if (this.disposed) return;
      dt = dt || DT;
      for (let i = 0; i < (n || 1); i++) this.update(dt);
      SG.Gfx.render();
    }
    doSkip() {
      if (this.skipped || this.player !== null) return;
      this.skipped = true;
      const sim = this.sim;
      sim.events.length = 0;
      this.seenAtSkip = [sim.f[0].seenMask, sim.f[1].seenMask];   // 见识只算跳过之前看见的步（§12.2）
      if (!sim.result) sim.runToEnd();
      this.skipKind = true;
    }

    async intro() {
      // 开场亮相：镜头推近、两将挥舞兵器、VS 头像
      this.introCam = 0;
      this.snapCam = true;
      for (const w of this.war) w.intro = 0;
      const vs = document.createElement('div');
      vs.className = 'sgd-vs';
      const side = (gen, col, i) => {
        const p = document.createElement('div');
        p.className = 'p ' + (i ? 'b' : 'a');
        p.appendChild(portraitEl(gen, col, 200, 'angry', i === 1));
        p.insertAdjacentHTML('beforeend', '<div class="n">' + SG.esc(gen.name) + '</div><div class="w">武力 ' + warOf(gen) + ' · ' + SG.esc((i ? this.lookB : this.lookA).weaponName) + '</div>');
        return p;
      };
      vs.appendChild(side(this.genA, this.colA, 0));
      vs.insertAdjacentHTML('beforeend', '<div class="x">VS</div>');
      vs.appendChild(side(this.genB, this.colB, 1));
      this.root.appendChild(vs);
      sfx('horn', 0.55);
      const t0 = this.realT, dur = 1.5 / Math.max(0.05, DuelGame.speed);
      await this.until(() => {
        this.introCam = M.clamp01((this.realT - t0) / dur);
        return this.introCam >= 1 || this.skipped;
      });
      this.introCam = 1;
      vs.style.transition = 'opacity .35s ease'; vs.style.opacity = '0';
      setTimeout(() => vs.remove(), 400);
      for (const w of this.war) w.intro = -1;
      this.root.classList.remove('sgd-nohud');
    }

    async controlsCard() {
      const sp = this.player === 0 ? this.spA : this.spB;
      const me = this.player === 0 ? this.genA : this.genB, foe = this.player === 0 ? this.genB : this.genA;
      const card = document.createElement('div');
      // 第五版：出招表（街机格斗风的指令表：斜切的标题栏、摇杆方向与圆形按钮图标、每行「招式名 … 指令」、本人的五式连段放大一行）
      // 只借鉴类型（九十年代街机的指令表），不用任何具体游戏的字体、标志与排版；配色取本作的金 / 朱（--v6-gold / --v6-zhu），标题用毛笔字
      card.className = 'sgd-card ak';
      const esc = SG.esc;
      const st = this.settings || loadSettings(), KL = keyLabels(st);
      const ce = SG.Combos && SG.Combos.of ? (function () { try { return SG.Combos.of(me); } catch (e) { return null; } })() : null;
      const seq = ce ? ce.seq : (this.sim.f[this.player].seqStr || DEFAULT_SEQ);
      const touchCard = SG.isTouch && !this.hybrid;
      const TL = { L: '轻', M: '中', H: '重' };
      // 图标：摇杆方向（圈里一支箭头，角度 0 = 上，顺时针）与圆形按钮（颜色按键：轻青、中琥珀、重朱、格开蓝、绝技紫红、武技金）
      const dir = a => '<svg class="ak-d" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.4"/><path d="M12 3.6 18.4 11.4h-4.1V19h-4.6v-7.6H5.6z" transform="rotate(' + a + ' 12 12)"/></svg>';
      const btn = (cls, lbl, extra) => '<b class="ak-b ' + cls + (String(lbl).replace(/<[^>]*>|&[a-z]+;/g, 'x').length > 1 ? ' w2' : '') + '"' + (extra || '') + '>' + lbl + '</b>';
      const tb = t => btn('t-' + t, touchCard ? TL[t] : KL[t]);
      const tag = s => '<i class="ak-t">' + s + '</i>';
      const plus = '<i class="ak-p">+</i>', or = '<i class="ak-p">/</i>';
      let ri = 0;
      const row = (name, input, sub) => '<div class="ak-row" style="--i:' + (ri++) + '"><span class="n">' + name + (sub ? '<small>' + sub + '</small>' : '') + '</span><span class="in">' + input + '</span></div>';
      // 第一次见到的提示（操作更新 / 武技与拼刀）：标题栏下的「新」条
      const news = [];
      if (!st.bannerSeen) {
        news.push(touchCard ? '操作更新：按住背向对手的方向 = 格挡；新增「中」击与「中+重」跃劈。' : '操作更新：按住背向对手的方向 = 格挡；' + KL.M + ' 中击，' + KL.H + ' 重击。');
        try { saveSettings({ bannerSeen: true }); } catch (e) { /* 忽略 */ }
      }
      const mySk = this.sim.f[this.player].skills;
      if (mySk.length && !st.skillSeen) {
        news.push('新增武技：每员武将两式，用后要等冷却。双方重招相撞即「拼刀」，连按出招键压过对方。');
        try { saveSettings({ skillSeen: true }); } catch (e) { /* 忽略 */ }
      }
      // 五式连段：四个连段步 + 终结技（大一号、金圈），下面是终结技名
      const steps = seq.split('').map((t, i) => (i === FIN_I ? '<i class="ak-arr fin">▶</i>' : i ? '<i class="ak-arr">›</i>' : '') +
        '<span class="ak-st' + (i === FIN_I ? ' fin' : '') + '" style="--i:' + i + '">' + btn('t-' + t + (i === FIN_I ? ' big' : ''), touchCard ? TL[t] : KL[t]) + '<small>' + (i === FIN_I ? '终' : i + 1) + '</small></span>').join('');
      const fin = ce && ce.finisher ? '<div class="ak-fin"><small>终结技</small><b>' + esc(ce.finisher.name) + '</b></div>' : '';
      // 招式表：左栏 移动与基本招，右栏 格开、绝技、武技、拼刀
      const L = [], R = [];
      const skRow = (x, j) => row('武技<q>' + esc(x.def.name) + '</q>', btn('t-S' + (x.def.sig ? ' sig' : ''), touchCard ? esc(skillShort(x.def)) : (j ? KL.sk2 : KL.sk1)), SKILL_TIP[x.def.kind]);
      if (touchCard) {
        L.push(row('移动', dir(-90) + dir(90)), row('格挡', tag('按住') + dir(-90), '背向对手'), row('冲刺 / 后撤', tag('双击') + dir(90) + or + dir(-90)),
          row('蹲 · 下段格挡', dir(180) + or + dir(-135)), row('跳', dir(0)), row('轻 · 中 · 重', tb('L') + tb('M') + tb('H')), row('跃劈', btn('t-O', '中+重'), '蹲着挡不住'));
        R.push(row('格开', btn('t-U', '格开'), '来招打到前一瞬'), row('绝技<q>' + esc(sp.name) + '</q>', btn('t-I', '绝技'), '怒气满时'));
        mySk.forEach((x, j) => R.push(skRow(x, j)));
        R.push(row('蓄力破防', tag('按住') + tb('H')), row('拼刀', tag('连按') + tb('L'), '重招相撞时'));
      } else {
        L.push(row('移动', dir(-90) + dir(90)), row('格挡', tag('按住') + dir(-90), '背向对手'), row('冲刺 / 后撤', dir(90) + dir(90) + or + dir(-90) + dir(-90)),
          row('蹲 · 下段格挡', dir(180) + or + dir(-135)), row('跳', dir(0)), row('轻 · 中 · 重', tb('L') + tb('M') + tb('H')),
          row('蓄力破防', tag('按住') + tb('H')), row('跃劈', tb('M') + plus + tb('H'), '蹲着挡不住'));
        R.push(row('格开', btn('t-U', 'U'), '来招打到前一瞬'), row('绝技<q>' + esc(sp.name) + '</q>', btn('t-I', 'I'), '怒气满时'));
        mySk.forEach((x, j) => R.push(skRow(x, j)));
        R.push(row('拼刀', tag('连按') + tb('L'), '重招相撞时'));
        if (st.guardBtn) R.push(row('原地格挡', btn('t-G', KL.guard)));
      }
      const look = this.player === 0 ? this.lookA : this.lookB, wpn = look && WEAPONS[look.weapon] ? WEAPONS[look.weapon].name : '';
      card.innerHTML = '<div class="ak-hd"><b>出招表</b><span class="ak-who"><span>' + esc(me.name) + '</span>' + (wpn ? '<small>' + esc(wpn) + '</small>' : '') + '</span>' +
        '<span class="ak-vs"><i>对</i><span>' + esc(foe.name) + '</span></span></div>' +
        news.map(t => '<div class="ak-new"><i>新</i><span>' + t + '</span></div>').join('') +
        '<div class="ak-combo"><div class="ak-lab"><b>五式连段</b><small>依次按 · 下一格亮起就按</small></div><div class="ak-steps">' + steps + '</div>' + fin + '</div>' +
        '<div class="ak-note tm">按早了会先记住，慢一点也接得上；圈缩到格子上的那一刻按，最准（下方谱条）</div>' +
        '<div class="ak-list"><div>' + L.join('') + '</div><div>' + R.join('') + '</div></div>' +
        (this.hybrid ? '<div class="ak-note">触摸屏：左下摇杆移动 / 蹲 / 跳，右下按钮出招</div>' : '') +
        '<div class="ak-foot">' + this.viewChips(touchCard) +
        '<div class="ak-go"><i>▶</i>' + (touchCard ? '轻触开始' : this.hybrid ? '按任意键或轻触开始' : '按任意键开始') + '</div></div>';
      this.root.appendChild(card);
      this._viewBox = card.querySelector('.ak-view');
      if (this._viewBox) this._viewBox.addEventListener('click', e => {
        const b = e.target && e.target.closest && e.target.closest('button');
        if (!b) return;
        if (b.dataset.st) this.setStyle(b.dataset.st, false);
        else if (b.dataset.bg) this.setBg(b.dataset.bg, false);
      });
      await new Promise(res => {
        let done = false;
        const go = () => { if (done) return; done = true; res(); };
        if (this.input) this.input.anyKey = go;
        // 轻触画面任意处即开始（不只卡片本身）
        this._cardTap = e => { if (e.target && e.target.closest && e.target.closest('.sgd-skip, .ak-view')) return; e.preventDefault(); go(); };
        window.addEventListener('pointerdown', this._cardTap, true);
        this.cardGo = go;
        if (DuelGame.auto || this.scripted) setTimeout(go, 700 / Math.max(0.1, DuelGame.speed));
      });
      if (this.input) this.input.anyKey = null;
      if (this._cardTap) { window.removeEventListener('pointerdown', this._cardTap, true); this._cardTap = null; }
      card.style.transition = 'opacity .2s ease'; card.style.opacity = '0';
      setTimeout(() => card.remove(), 250);
    }

    async outro() {
      const sim = this.sim, r = sim.result;
      if (!this.skipped) {
        // 等胜者摆出胜利姿势
        await this.until(() => this.skipped || (sim.endT > (r.kind === 'ko' ? 1.6 : 1.1)));
      }
      const win = r.winner, gen = win === 0 ? this.genA : this.genB, loser = win === 0 ? this.genB : this.genA;
      const lose = this.player !== null && !DuelGame.auto && this.player !== win;
      const el = document.createElement('div');
      el.className = 'sgd-win' + (lose ? ' lose' : '');
      const perfect = r.kind === 'ko' && sim.f[win].hp >= 100;
      const sub = this.skipped ? '（观战跳过）' : r.kind === 'ko' ? (perfect ? '完胜 · 毫发无伤击破' : '击破') + loser.name : '时间到 · 体力占优';
      el.innerHTML = '<div class="w"><div class="ink">' + inkSplash(lose ? 'rgba(20,20,28,.85)' : 'rgba(10,8,8,.82)', hashStr(gen.name)) + '</div>' +
        '<div class="g">' + (lose ? '败' : '胜') + '</div><div class="n">' + SG.esc(gen.name) + (lose ? ' 获胜' : '') + '</div><div class="s">' + SG.esc(sub) + '</div><div class="h">' + (SG.isTouch ? '轻触继续' : '按任意键继续') + '</div></div>';
      this.root.appendChild(el);
      this.showControls(false);
      sfx(lose ? 'lose' : 'win', 0.6);
      await this.wait(0.8);
      await new Promise(res => {
        let done = false;
        const go = () => { if (done) return; done = true; res(); };
        if (this.input) this.input.anyKey = go;
        else { this._anyKey = e => { if (!e.repeat) go(); }; window.addEventListener('keydown', this._anyKey, true); }
        this._tap = () => go();
        window.addEventListener('pointerdown', this._tap, true);
        const t = setTimeout(go, (this.player === null || DuelGame.auto ? 1600 : 3200) / Math.max(0.1, DuelGame.speed));
        this._outroTimer = t;
      });
      if (this._anyKey) window.removeEventListener('keydown', this._anyKey, true);
      if (this._tap) window.removeEventListener('pointerdown', this._tap, true);
      clearTimeout(this._outroTimer);
    }

    dispose() {
      if (this.disposed) return;
      this.disposed = true; if (typeof window !== 'undefined' && window.sgAskTurn) window.sgAskTurn(false);
      if (this._viewKey) { window.removeEventListener('keydown', this._viewKey, true); this._viewKey = null; }
      try { SG.Gfx.popScreen(this.screen); } catch (e) { /* 忽略 */ }
      if (this.input) this.input.dispose();
      for (const w of this.war || []) w.dispose();
      if (this.arena) this.arena.dispose();
      for (const p of [this.sparks, this.dust, this.motes]) if (p) p.dispose();
      for (const t of this.trails || []) t.dispose();
      for (const s of this.stars || []) s.s.material.dispose();
      for (const g of this.rings || []) g.o.material.dispose();
      if (this.ringGeo) this.ringGeo.dispose();
      for (const g of this.arrowGeo || []) g.dispose();
      if (this.lights) { this.lights.key.dispose(); this.lights.rim.dispose(); this.lights.hemi.dispose(); }
      if (this.scene) { this.scene.clear(); this.scene.fog = null; this.scene.background = null; }
      if (this.root && this.root.parentNode) this.root.parentNode.removeChild(this.root);
      document.documentElement.classList.remove('sgd-on');
      this.dmgs.length = 0;
    }

    async run() {
      injectStyle();
      // 让出焦点：避免空格 / 回车误触战场上仍带焦点的按钮
      try { const ae = document.activeElement; if (ae && ae !== document.body && typeof ae.blur === 'function') ae.blur(); } catch (e) { /* 忽略 */ }
      const fade = document.createElement('div');
      fade.className = 'sgd-fade';
      (document.getElementById('ui') || document.body).appendChild(fade);
      void fade.offsetWidth;
      fade.style.opacity = '1';
      await SG.sleep(260);
      const rig = SG.Game && SG.Game.rig;
      const rigWas = rig ? rig.inputEnabled : null;
      const musicWas = SG.Sfx ? SG.Sfx.musicKind : null;
      let ownLoop = false;
      try {
        await this.build();
        if (rig) rig.inputEnabled = false;
        SG.Gfx.pushScreen(this.screen);
        // 主循环未运行（独立测试页）时自己驱动渲染
        if (!(SG.Game && SG.Game._running)) {
          ownLoop = true;
          let last = performance.now();
          const loop = now => {
            if (this.disposed) return;
            requestAnimationFrame(loop);
            const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
            last = now;
            if (DuelGame.manualClock) return;     // 测试：时钟交给 advance()（逐帧截图用）
            try { this.update(dt); SG.Gfx.render(); } catch (e) { if (!this._err) { this._err = true; console.error(e); } }
          };
          requestAnimationFrame(loop);
        }
        try { if (SG.Sfx && SG.Sfx.music) SG.Sfx.music('duel'); } catch (e) { /* 无音频 */ }
        await SG.frame();
        if (typeof this.onReady === 'function') this.onReady();
        fade.style.opacity = '0';
        fade.classList.add('off');
        await this.intro();
        if (this.player !== null && !this.skipped && !(this.opts.brief && briefSeen())) await this.controlsCard();
        if (!this.skipped) {
          this.announce('开　战', null, null, 0.9);
          sfx('duel', 0.9);
          await this.wait(0.45);
          this.showControls(true);
          if (this.input) this.input.setEnabled(true);
          this.sim.running = true;
        }
        if (this.player === null && !this.skipped) {
          this._skipKey = e => { if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && e.code !== 'KeyV' && e.code !== 'KeyB') this.doSkip(); };   // V / B 换画风、背景，不算跳过
          this._skipTap = e => { if (e.target && e.target.closest && e.target.closest('.sgd-skip')) return; this.doSkip(); };
          window.addEventListener('keydown', this._skipKey, true);
          this.root.addEventListener('pointerdown', this._skipTap);
          this.root.style.pointerEvents = 'auto';
        }
        await this.until(() => this.skipped || !!this.sim.result);
        // 亲自打过的场数（招式谱条「自动」= 前 5 场显示，§5.3）
        if (this.player !== null && !DuelGame.auto && !this.scripted) { try { saveSettings({ duels: (loadSettings().duels | 0) + 1 }); } catch (e) { /* 忽略 */ } }
        if (this._skipKey) { window.removeEventListener('keydown', this._skipKey, true); this.root.style.pointerEvents = ''; }
        this.showControls(false);
        await this.outro();
        fade.classList.remove('off');
        fade.style.opacity = '1';
        await SG.sleep(320);
      } finally {
        this.dispose();
        if (rig && rigWas !== null) rig.inputEnabled = rigWas;
        try { if (SG.Sfx && SG.Sfx.music && musicWas && musicWas !== 'duel') SG.Sfx.music(musicWas); } catch (e) { /* 无音频 */ }
        if (ownLoop) { try { SG.Gfx.render(); } catch (e) { /* 忽略 */ } }
        fade.style.opacity = '0';
        setTimeout(() => fade.remove(), 350);
      }
      const out = this.sim.outcome(this.skipped ? 'skip' : null);
      if (this.seenAtSkip) { out.seenSteps = {}; for (const f of this.sim.f) if (f.gen && f.gen.name) out.seenSteps[f.gen.name] = (out.seenSteps[f.gen.name] | 0) | this.seenAtSkip[f.idx]; }
      return out;
    }
  }

  // 公开：开始一场单挑
  // 会战中途的单挑（opts.brief）：出招表只在头一回摊开
  function briefSeen() { try { if (localStorage.getItem('sg-duel-card') === '1') return true; localStorage.setItem('sg-duel-card', '1'); } catch (e) { /* 无存储 */ } return false; }
  async function play(opts) {
    opts = opts || {};
    if (!SG.Gfx.renderer) SG.Gfx.init(document.getElementById('app') || document.body);
    while (DuelGame.active) await DuelGame.active.done;
    const d = new DuelScreen(opts);
    let resolve;
    d.done = new Promise(r => { resolve = r; });
    DuelGame.active = d;
    try {
      return await d.run();
    } finally {
      DuelGame.active = null;
      resolve();
    }
  }

  // ============================================================ 战斗接线 --
  // 供 battle-controller.js 的 doDuel 使用（集成阶段接线，见文件头“接线”一节）
  function sideColorOf(s) {
    const BC = SG.BattleController;
    try { if (BC && typeof BC.sideColor === 'function') return BC.sideColor(s); } catch (e) { /* 回退 */ }
    return s === 0 ? '#73bfff' : '#ff806b';
  }
  function factionColorOf(u) {
    try {
      const f = SG.G && SG.G.factions && u.gen.faction >= 0 ? SG.G.factions[u.gen.faction] : null;
      if (f && f.color) return f.color;
    } catch (e) { /* 回退 */ }
    return sideColorOf(u.side);
  }
  // 是否进入格斗画面：玩家参与、未委任、未关闭（DuelGame.enabled）。电脑对电脑 / 委任时照旧 Mdl.duel()
  function shouldPlay(bc, a, b) {
    if (!DuelGame.enabled || !bc || !bc.M || !a || !b) return false;
    const ps = bc.playerSide;
    if (ps !== 0 && ps !== 1) return false;
    if (bc.autoPlayer) return false;
    return a.side === ps || b.side === ps;
  }
  // 完整的单挑流程（替代 doDuel 中的 Mdl.duel + 旧单挑对话框）：
  // 应战判定（Mdl.duelAccepts）→ 挑战台词 → 格斗画面 → Mdl.duelFinish → 刷新部队 → 败者溃散
  async function perform(bc, a, b, extra) {
    const Mdl = bc.M, V = bc.V, UI = SG.UI;
    const refresh = () => { if (V && typeof V.refresh === 'function') for (const x of Mdl.units) { try { V.refresh(x); } catch (e) { console.error(e); } } };
    // extra.accepted（第五版）：控制器已经判定过应战与否（玩家的选择或规则），这里不再判定第二次
    const accepted = extra && typeof extra.accepted === 'boolean' ? extra.accepted : Mdl.duelAccepts(a, b);
    if (extra && 'accepted' in extra) { extra = Object.assign({}, extra); delete extra.accepted; }
    if (!accepted) {
      if (UI && UI.say) await UI.say(b.gen.name + '：哼，匹夫之勇，不足与战！\n（' + b.gen.name + '拒绝单挑，其部士气下降）\n士气还剩 ' + Math.round(b.morale) + '，降到 0 便不得不应战。', b.gen.name, sideColorOf(b.side));
      refresh();
      if (typeof bc.updateHud === 'function') bc.updateHud();
      return { accepted: false, rounds: [], winner: 0 };
    }
    if (UI && UI.say) await UI.say(a.gen.name + '：' + b.gen.name + '，可敢与我一战？', a.gen.name, sideColorOf(a.side));
    if (b.duelForced) { b.duelForced = false; if (UI && UI.say) await UI.say(b.gen.name + '：士气已尽，避无可避——接战！', b.gen.name, sideColorOf(b.side)); }
    let terrain = 0;
    try { terrain = Mdl.map[b.x][b.y]; } catch (e) { terrain = 0; }
    const spOf = g => { try { return SG.Specials && typeof SG.Specials.of === 'function' ? SG.Specials.of(g) : null; } catch (e) { return null; } };
    // 文化：武将自带 culture（世界剧本由 model.js 派生），否则查 SG.WorldData（lookOf 内亦有兜底）
    const culOf = g => { if (g.culture) return g.culture; try { return SG.WorldData && SG.WorldData.cultureOfGeneral ? SG.WorldData.cultureOfGeneral(g.name) : undefined; } catch (e) { return undefined; } };
    let res;
    try {
      // 电脑的见识（§14.2）：同一场战斗里一直有效（挂在 BattleController 上，战斗结束即弃），不入存档
      if (!bc._duelAiKnow) bc._duelAiKnow = new Map();
      res = await play(Object.assign({
        aiKnow: bc._duelAiKnow,
        a: { gen: a.gen, side: a.side, color: factionColorOf(a), culture: culOf(a.gen) },
        b: { gen: b.gen, side: b.side, color: factionColorOf(b), culture: culOf(b.gen) },
        playerSide: a.side === bc.playerSide ? 0 : 1,
        terrain,
        special: { a: spOf(a.gen), b: spOf(b.gen) },
      }, extra || {}));
    } catch (e) {
      // 格斗画面出错：记录错误，改用无画面模拟（同一套规则）分出胜负，保证士气与溃散照常结算
      console.error('单挑画面出错，改为直接结算：', e);
      try { res = simulate(a.gen, b.gen); res.seenSteps = null; } catch (e2) { res = scriptedDuel(a.gen, b.gen); }
    }
    // 玩家见识过的招式谱步（§12.2：打过或看过的单挑；格斗画面出错改为模拟时不算）
    try { if (res.seenSteps && SG.Combos && typeof SG.Combos.markSeen === 'function' && SG.G) for (const n in res.seenSteps) SG.Combos.markSeen(SG.G, n, res.seenSteps[n], true); } catch (e) { console.error(e); }
    // 第 5 个参数（第三版）：格斗细节，供成长系统（DESIGN-V3 §4）按单挑表现给经验；
    // 第四版 big：击倒的那一击是会心、绝技或终结技（ITEMS §8.2 阵斩 35 %，否则 15 %；BattleModel.duelFinish 判定）
    const ko = res.kind === 'ko' && res.log && res.log.length ? res.log[res.log.length - 1] : null;
    const big = !!(ko && ko.who === res.winner && !ko.guarded && (ko.crit || ko.fin || ko.step === NSTEP || ko.move === 'special'));
    const r = Mdl.duelFinish(a, b, res.winner === 0, res.log, { kind: res.kind, big, hpA: res.hpA, hpB: res.hpB, stats: res.stats || null });
    const loser = res.winner === 0 ? b : a;
    // 败者的名牌留到溃散动画时再消失（与旧流程一致）
    const lv = V && typeof V.vis === 'function' ? V.vis(loser) : null;
    if (lv) lv.holdLabel = true;
    refresh();
    if (lv) lv.holdLabel = false;
    if (typeof bc.updateHud === 'function') bc.updateHud();
    if (UI && UI.toast) UI.toast((res.winner === 0 ? a : b).gen.name + '于单挑中' + (r && r.slain ? '斩杀了' : '击败了') + loser.gen.name + '！', 2);
    if (V && typeof V.rout === 'function') await V.rout(loser);
    return Object.assign(r, { kind: res.kind, hpA: res.hpA, hpB: res.hpB });
  }

  // 最后的兜底：旧版的体力交换（只用于格斗逻辑本身也出错时）
  function scriptedDuel(ga, gb) {
    let hpA = 100, hpB = 100;
    const log = [];
    for (let i = 0; i < 30 && hpA > 0 && hpB > 0; i++) {
      const who = rnd() < warOf(ga) / (warOf(ga) + warOf(gb)) ? 0 : 1;
      const dmg = Math.round((6 + Math.floor(rnd() * 11)) * (0.6 + warOf(who === 0 ? ga : gb) / 120));
      if (who === 0) hpB = Math.max(0, hpB - dmg); else hpA = Math.max(0, hpA - dmg);
      log.push({ who, dmg, hpA, hpB, move: 'light1', guarded: false, t: i });
    }
    return { winner: hpA >= hpB ? 0 : 1, kind: 'time', hpA, hpB, log };
  }

  const DuelGame = {
    auto: false,
    speed: 1,
    enabled: true,
    active: null,
    manualClock: false,                 // 测试：true 时独立测试页的主循环不推进，由 DuelGame.active.advance(n, dt) 逐帧推进
    NSTEP, FIN_I,                       // 五式连段：步数、终结技的步序号（0 起）
    shouldPlay,
    perform,
    simulate,
    lookOf,
    damage,
    parryWindow,
    scriptBot,
    PARRY: { CD: PARRY_CD, WHIFF: PARRY_WHIFF, STAGGER: PARRY_STAGGER, COUNTER_WIN, COUNTER_K, HS_K: HS_PARRY_K, HS_K_TYPE: COMBO.HS_K_TYPE, HS_WHIFF: COMBO.HS_WHIFF, HEAVY_CAP: HEAVY_PARRY_CAP },
    heavySU,
    MOVES, STEP, WEAPONS, LOOKS,
    // 第四版（COMBAT-V4 §15：Node 可测的规则数据与开关）
    COMBO, ASSIST, GUARD, CRIT, KL_WAIT, OVH_SU, DUEL_ITEM_EFFECTS, DUEL_BUDGET,
    stepMove, stepGap, jEntry, critBase, duelModsOf, lineOf,
    // 单挑设置（§5.3，localStorage）、键位预设、触摸布局数据（§5.2）
    settings: loadSettings, saveSettings, SETTINGS_DEFAULT, KEY_PRESETS, keymapOf, keyLabels, TOUCH_LAYOUT, padDir, GLYPH, GLYPH_COLOR,
    critEnabled: true,                  // 单挑会心（测试开关；关掉时照样取随机数）
    get MIXUPS() { return MIXUPS; },    // 下段 / 上段二择（§17：关掉时 ↓ 攻击为中段、K+L 为中击、蹲只是姿势）
    set MIXUPS(v) { MIXUPS = !!v; },
    // 第五版：武技、拼刀、气势、电脑性格（规则数据，Node 可测）。skillsOn = false 关掉武技（连同拼刀、气势）：同第四版
    skillsOn: true,
    SKILL_BASE, SKILL_KIT, SIGNATURE, SKILL_OPEN, LOCK, MOMENTUM, COMEBACK, PERSONA_NAME, skillKitOf, personaOf, skillDef,
    _Sim: Sim, _AI: AI,
  };
  try {
    if (typeof location !== 'undefined' && location.search && new URLSearchParams(location.search).get('duelauto') === '1') DuelGame.auto = true;
  } catch (e) { /* 无 location */ }
  DuelGame.play = play;
  SG.DuelGame = DuelGame;
})();
