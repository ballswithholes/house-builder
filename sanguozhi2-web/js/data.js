'use strict';
/* ==========================================================================
   三国志II 霸王的大陆 · 规则定义与剧本数据
   移植自 Data/Defs.cs 与 Data/ScenarioData.cs。
   所有可调的数值都集中在 Balance，以便与原作比对后修正。
   ========================================================================== */
(function () {
  const SG = window.SG;

  // ------------------------------------------------------------------ 第四版：留待玩家决定的问题 --
  // DESIGN-V4 §20：一律取规格的推荐值；改这里即可（唯一的一处：Balance.Decisions 与 Balance.AIBudget.Share 都引用它，
  // js/econ.js 的钱袋份额与民心项、js/battle-math.js 的乘积上限在运行时读 Balance.Decisions；其他工作流的开关同样读这里）
  const DECISIONS = Object.freeze({
    stackProductCap: null,          // 问题 1：攻 × 防的乘积上限（推荐：不加 = null；要加时填 2.0；js/battle-math.js 读）
    aiPurseShare: 0.22,             // 问题 2：电脑自由预算（SG.AIBudget 读；AIBudget.Share 引用它；随难度见 AIBudget.ShareByDifficulty）
    duelBudget: 6,                  // 问题 3：全合一单挑预算（推荐 6；宽松方案 8）
    duelBudgetLoose: Object.freeze({ budget: 8, gearHp: 12, abilityHp: 6 }),
    safeSwastikaName: true,         // 问题 4：保留安全的名字「吉祥纹铜剑」
    classicForeignChance: 0.15,     // 问题 5：经典剧本「异域奇珍」每届出现的机会
    tourneyWinScale: 6,             // 问题 6：武林大会胜率曲线（COMBAT P1 之后重测并冻结）
    voiceNativeReview: false,       // 问题 7：外语台词不必等母语者审读即可上线
    slayRulersOnly: true,           // 问题 8：阵斩只限君主（设置里可打开「所有武将」）
    slayOthersK: 1 / 3,             //         打开时其他武将的阵斩概率 = 君主的三分之一
    orderIncomeWeight: 0.05,        // 问题 9：民心对收入 / 收成 ±5 %（SG.Econ 读：(民心 − 50) / 50 × 0.05 = (民心 − 50) / 1000）
    wangdaoPrestige: 1500,          // 问题 10：王道胜利的声望门槛
    wangdaoOrder: 75,               //          平均民心门槛
    eventArtSets: 30,               // 问题 11：事件画先做 30 幅
    tourneyHostTruce: true,         // 问题 12：东道主停战（主办城正月不受攻击）
    tourneyRulersFight: false,      //          不额外让善战的君主亲自下场
    hiredForeignKeepLanguage: true, // 问题 13：雇来的外族武将保留自己的语言（设置「一律汉语」可改）
    voiceFrequency: 'essential',    //          默认语音频率：精简（'all' 全部 · 'essential' 精简 · 'critical' 关键）
  });

  // ------------------------------------------------------------------ Balance --
  const Balance = Object.freeze({
    // ---- 令牌 ----
    TokensBase: 3,          // 只有一座城时每月 3 枚令牌
    CitiesPerExtraToken: 2, // 每多 2 座城 +1 枚
    TokensMax: 10,

    // ---- 内政 ----
    DevelopCost: 50,        // 开发一次所需金
    DevelopBase: 6,         // 基础增量
    DevelopPolDiv: 6,       // 政治 / 6 的额外增量
    StatMax: 999,           // 土地 / 产业 / 町 上限
    TrainBase: 8,
    TroopsPerGold: 20,      // 征兵：每 1 金得兵 20 人（第五版：原 5——一座中等城每月的金只够补 300 兵，仗打不起来）
    RecruitGoldMax: 500,    // 单次征兵最多花费
    GeneralTroopBase: 1000, // 武将带兵上限 = Base + 武力 × PerWar
    GeneralTroopPerWar: 40,
    RewardGold: 100,        // 赏赐金额
    RewardLoyalty: 8,

    // ---- 月度收支 ----
    // 第五版（玩家意见：各方开局与日常的兵、金、粮都要够用）：金的收入不动（宝物、官爵、营建的价钱都按它定的），
    // 改为兵便宜（TroopsPerGold 5 → 20）、收成翻两番（FoodPerLand 2.2 → 9：原先秋收只够养开局兵力的五分之一，一年内天下兵力跌到二成）
    GoldPerIndustry: 0.12,  // 每月金收入 = 产业 × 系数 + 町 × 系数
    GoldPerTown: 0.05,
    FoodPerLand: 9,         // 秋收（7 月）粮收入 = 土地 × 系数
    HarvestMonth: 7,
    TroopsPerFood: 40,      // 每月每 40 兵消耗 1 粮
    CityOfficers: [8, 12, 15, 18, 20],   // 一至五级城各能容几位武将（一战每方至多二十将）
    SalaryPerGeneral: 2,
    PopGrowthPerTown: 0.0006,

    // ---- 战斗 ----
    BattleDays: 33,         // 战场 22 × 16：进军的路长了约四格，期限由 30 日放宽到 33 日
    BattleW: 22, BattleH: 16,  // 战场再 +25%（玩家：可走的地方再大四分之一；第三版 18 × 13，最初 14 × 10）
    MaxSortieGenerals: 20,
    DamageK: 0.11,
    CounterRatio: 0.5,
    Tactic1K: 0.55,           // 第五版：火计 / 落石伤害的总系数（第一版为 1，见 battle-model.js tac1Raw）
    Tactic1CasterDiv: 4000,   // 施计者兵力系数 = 兵力 ÷ 4000，夹在 [0.25, 1]
    Tactic1CasterMin: 0.25,
    BattleFoodPerTroops: 250, // 战场上每 250 兵每日耗 1 粮
    ActionPointsBase: 2,      // 每日行动力 = Base + 人望 / Div
    ActionPointsFameDiv: 20,
    ActionPointsMax: 7,

    // ---- 外交 ----
    AllianceMonths: 12,
    AllianceGift: 200,
    PlayerGraceMonths: 3,     // 开局若干个月内电脑不会进攻玩家

    // ---- 第五版：开局（玩家与电脑一视同仁；GameState.newGame 读）----
    Start: Object.freeze({
      GoldK: 2, GoldMin: 1000,      // 每城的金 = max(剧本 × GoldK, GoldMin)
      FoodK: 1.5, FoodMin: 9000,    // 每城的粮 = max(剧本 × FoodK, FoodMin)
      TroopFill: 1,                 // 势力武将的兵力至少 = 带兵上限 × TroopFill（剧本给得更多的照旧）
      TrainBase: 60, TrainSpread: 20,   // 训练度 = TrainBase + 0…TrainSpread
    }),
    FoodPriceK: 1,            // 粮价倍率（每 100 粮：平时 12 金，秋收后 8，青黄不接 16）

    // ---- 第四版：军队会心（COMBAT-V4 §2.3；公式在 js/battle-math.js 的 SG.Mods.critChance / critK）----
    CritBase: 0.02,           // 基础会心率
    CritPerWar: 0.0015,       // 武力每高于 CritWarFrom 1 点 +0.15 %
    CritWarFrom: 50,
    CritPerLevel: 0.002,      // 老练等级（vetLevel，1–20）每级 +0.2 %
    CritCap: 0.25,            // 会心率上限
    CritK: 1.5,               // 会心伤害倍率
    CritMorale: 5,            // 会心时目标额外失去的士气
    CritGearCap: 0.06,        // 装备 + 官爵的会心率合计上限（= Caps.critAdd）
    CritMulCap: 0.3,          // 装备可加的会心伤害倍率上限（= Caps.critMul）

    // ---- 第四版：加成上限与合成（INTEGRATION §3.1；SG.Mods.CAPS 由此复制，tests/econ.js 断言两者一致）----
    Caps: Object.freeze({
      atk: 1.60, def: 1.60,          // 战斗中所有正向非等级乘数（装备 × 官职 / 主将 × 羁绊 × 光环 × 条件）之积
      negFloor: 0.50,                // 负向乘数之积不低于 ×0.5
      morale: 25,                    // 开战士气加成（装备 + 官职）
      critAdd: 0.06, critMul: 0.30,  // 军队会心：装备 + 官职的会心率；装备的会心伤害倍率
      develop: 0.80,                 // 开发：装备（按种类）+ 官职 + 营建
      incomeLo: -0.10, incomeHi: 0.35, eventIncomeFloor: -0.50,
      harvestLo: -0.20, harvestHi: 0.35,
      recruit: 0.40,                 // 征兵：每金得兵
      train: 12,                     // 训练：固定加成
      search: 0.90, hire: 0.95, ally: 0.90, discord: 0.90, persuade: 0.90,   // 概率：所有加成之后一次截断
      fameBonus: 10,                 // 声望人望 + 事件人望 + 装备人望（行动点、外交、登用共用一个上限）
      virtueLo: -10, virtueHi: 15,   // 事件德 + 装备德
      exp: 0.40,                     // 经验倍率（装备经验 + expBoost），在每月常规上限之前乘
      routineCap: 20,                // ENGAGEMENT §4.1 每人每月常规内政经验上限（乘倍率之后）
      loyAuraCap: 95,                // 忠诚光环不把忠诚抬到 95 以上
    }),

    // ---- 第四版：电脑预算（INTEGRATION §5；SG.AIBudget）----
    AIBudget: Object.freeze({
      Share: DECISIONS.aiPurseShare,   // 自由预算 = 每月总收入的 22 %（= Decisions.aiPurseShare，DESIGN-V4 §20 问题 2）
      ShareByDifficulty: null,   // 问题 2 的备选：{ easy: 0.18, normal: 0.22, hard: 0.26 }（null = 不随难度变化）
      CapMonths: 12,             // 最多积 12 个月
      ReserveBase: 150,          // 每城保留 150 + 8 × 武将数 金
      ReservePerOfficer: 8,
      ReserveFoodMonths: 2,      // 与两个月军粮
      FloorSalaryMonths: 2,      // 贡金 / 盟约付款的底线 = 2 × 俸禄 × 武将数
      ORDER: Object.freeze(['recruit', 'develop', 'tribute', 'event', 'title', 'gear', 'project', 'festival']),
      DISCRETIONARY: Object.freeze(['title', 'gear', 'project', 'festival']),
    }),

    // ---- 第四版：城级（INTEGRATION §12；规则与画面读同一张表；design-v4/domestic/city-stages.js 为参照）----
    CityLevel: Object.freeze({
      CORE: Object.freeze(['farms', 'workshop', 'houses', 'walls', 'market']),   // 城级 = 五座核心建筑阶数的平均（四舍五入），0–4
      NAMES: Object.freeze(['邑', '县城', '郡城', '大郡', '都会']),                // ENGAGEMENT 的 1–5 级 = 下标 + 1
      T: Object.freeze({
        farms: Object.freeze([300, 450, 600, 800]),          // 土地
        workshop: Object.freeze([300, 450, 600, 800]),       // 产业
        houses: Object.freeze([300, 450, 600, 800]),         // 町
        walls: Object.freeze([45, 55, 65, 80]),              // 城防 = SG.cityDefense(c)
        market: Object.freeze([2000, 3000, 4000, 5500]),     // 商店等级 × 1000 + 产业 + 町
      }),
      DOWN: 0.95,                                             // 回落滞后：低于 0.95 × 门槛才降阶
      SHOP: Object.freeze({ sum: Object.freeze([520, 800, 1100]) }),   // 商店等级 = max(1 + 数(产业 + 町 ≥ …), 枢纽等级)
      HUBS: Object.freeze({                                   // ITEMS §6.2 商路枢纽（城名）
        4: Object.freeze(['洛阳', '长安', '罗马', '亚历山大', '安条克', '泰西封', '富楼沙', '巴里加扎', '穆济里斯', '帕尔米拉', '查拉克斯', '蓝氏城', '成都']),
        3: Object.freeze(['番禺', '交趾', '疏勒', '于阗', '撒马尔罕', '塔克西拉', '阿杜利斯', '喔㕭', '马里卜', '襄阳', '大宛', '潘提卡彭', '麦罗埃', '埃德萨', '木鹿']),
        2: Object.freeze(['敦煌', '武威', '廷吉斯', '约尔', '金官', '邪马台', '伊都', '喀里多尼亚', '塔拉', '伊斯塔克尔', '哈特拉']),
      }),
    }),

    // ---- 第四版：结果分级的常数（DOMESTIC-FX §4.2；只读乘成之前的数值：开发用 g0，秋收用 rollRaw）----
    Tiers: Object.freeze({
      develop: Object.freeze({ goodRoll: 4, hundred: 100, stages: Object.freeze([300, 450, 600, 800]) }),
      harvest: Object.freeze({ lean: 0.90, good: 1.04, great: 1.10, greatLand: 600 }),
    }),

    // ---- 第四版：留待玩家决定的问题（DESIGN-V4 §20）：见文件开头的 DECISIONS（一处定义，规则代码在运行时读它）----
    Decisions: DECISIONS,
  });

  const Terrain = Object.freeze({ Plain: 0, Forest: 1, Hill: 2, Mountain: 3, River: 4, Wall: 5, Gate: 6, Castle: 7 });
  const TacticKind = Object.freeze({ Fire: 0, Rockfall: 1, Confuse: 2, Inspire: 3 });

  // 第四版：第 8 个参数 crit = 阵型的会心率加成（COMBAT-V4 §2.1 的 FORM_CRIT），缺省 0
  function formation(name, atk, def, move, reqInt, reqWar, desc, crit) {
    return Object.freeze({ name, atk, def, move, reqInt, reqWar, desc, crit: crit || 0 });
  }
  function tactic(kind, name, reqInt, power, desc) {
    return Object.freeze({ kind, name, reqInt, power, desc });
  }

  const Defs = {
    // 阵型：攻击倍率、防御倍率、机动力加成、所需智力 / 武力
    formations: Object.freeze([
      formation('方圆', 0.85, 1.35, 0,  0,  0, '坚守之阵，防御大增，攻击略减', -0.02),
      formation('长蛇', 0.95, 0.90, 2,  0,  0, '行军之阵，机动力 +2', 0),
      formation('鱼鳞', 1.15, 1.00, 0, 40,  0, '中央突破，攻击提升', 0.02),
      formation('鹤翼', 1.10, 1.10, 0, 60,  0, '两翼包抄，攻守兼备', 0.01),
      formation('偃月', 1.25, 0.90, 0,  0, 75, '主将当先，攻击大增', 0.03),
      formation('锋矢', 1.40, 0.75, 1,  0, 85, '全军突击，攻击极大，防御薄弱', 0.04),
      formation('雁行', 1.05, 1.05, 1, 70,  0, '雁阵展开，机动 +1', 0.01),
      formation('衡轭', 1.00, 1.25, 0, 80,  0, '首尾相应，防御提升', 0),
    ]),

    tactics: Object.freeze([
      tactic(TacticKind.Fire,     '火计', 50, 1.0, '放火烧敌，林地中威力倍增'),
      tactic(TacticKind.Rockfall, '落石', 60, 1.2, '自山丘落石，须立于山地'),
      tactic(TacticKind.Confuse,  '混乱', 70, 0,   '扰乱敌军，使其无法行动'),
      tactic(TacticKind.Inspire,  '激励', 40, 0,   '鼓舞己方士气'),
    ]),

    terrainDef(t) {
      switch (t) {
        case Terrain.Forest: return 1.15;
        case Terrain.Hill: return 1.25;
        case Terrain.River: return 0.8;
        case Terrain.Gate: return 1.6;
        case Terrain.Castle: return 1.8;
        default: return 1;
      }
    },
    terrainCost(t) {
      switch (t) {
        case Terrain.Plain: case Terrain.Castle: case Terrain.Gate: return 1;
        case Terrain.Forest: case Terrain.Hill: return 2;
        case Terrain.River: return 3;
        default: return 99; // 山与城墙不可通行
      }
    },
    terrainName(t) {
      switch (t) {
        case Terrain.Plain: return '平原'; case Terrain.Forest: return '森林'; case Terrain.Hill: return '山丘';
        case Terrain.Mountain: return '山岳'; case Terrain.River: return '河川'; case Terrain.Wall: return '城墙';
        case Terrain.Gate: return '城门'; case 8: return '水域'; default: return '本城';
      }
    },
  };

  // ------------------------------------------------------------- 剧本数据 --
  // 剧本：公元 190 年 · 董卓专横（反董卓联盟前夕）
  // 数据以文本表保存，便于直接修改。
  const ScenarioData = {
    StartYear: 190,
    StartMonth: 1,
    Title: "董卓专横",
    Intro: "中平六年，灵帝驾崩。西凉董卓率军入京，废少帝、立献帝，专擅朝政。\n关东诸侯愤然而起，天下群雄并立。\n你将选择一位君主，逐鹿中原，一统天下。",

    // id | 名称 | 经度 | 纬度 | 土地 | 产业 | 町 | 人口 | 金 | 粮
    Cities: [
      "beiping|北平|116.4|39.9|420|300|320|380000|600|9000",
      "nanpi|南皮|116.7|38.0|520|380|360|520000|900|14000",
      "jinyang|晋阳|112.5|37.9|380|300|300|340000|500|8000",
      "ye|邺|114.3|36.3|620|520|480|720000|1200|18000",
      "pingyuan|平原|116.4|37.2|360|260|240|300000|400|6000",
      "beihai|北海|118.8|36.7|400|360|300|380000|500|8000",
      "puyang|濮阳|115.0|35.7|440|380|320|420000|600|10000",
      "chenliu|陈留|114.6|34.8|460|420|340|450000|700|10000",
      "xiaopei|小沛|116.9|34.7|340|280|240|260000|400|6000",
      "xiapi|下邳|118.0|34.3|500|460|400|560000|900|13000",
      "xuchang|许昌|113.8|34.0|560|500|420|600000|900|14000",
      "luoyang|洛阳|112.4|34.6|600|700|640|900000|2000|20000",
      "changan|长安|108.9|34.3|640|620|600|860000|1800|22000",
      "tianshui|天水|105.7|34.6|360|240|260|280000|400|7000",
      "wuwei|武威|102.6|37.9|320|220|240|220000|400|6000",
      "hanzhong|汉中|107.0|33.1|440|340|320|380000|600|11000",
      "wan|宛|112.5|33.0|540|460|400|580000|900|14000",
      "runan|汝南|114.4|33.0|500|420|360|520000|800|13000",
      "shouchun|寿春|116.8|32.6|520|440|380|500000|800|13000",
      "guangling|广陵|119.4|32.4|420|400|320|380000|600|9000",
      "lujiang|庐江|117.3|31.5|400|340|300|340000|500|9000",
      "jianye|建业|118.8|32.0|480|480|400|460000|800|11000",
      "wu|吴|120.6|31.3|460|460|360|420000|700|11000",
      "kuaiji|会稽|120.6|30.0|380|360|300|320000|500|8000",
      "xiangyang|襄阳|112.1|32.0|560|560|480|640000|1200|16000",
      "jiangxia|江夏|114.3|30.6|440|380|320|380000|600|10000",
      "jiangling|江陵|112.2|30.3|520|480|400|520000|900|14000",
      "changsha|长沙|113.0|28.2|440|360|320|380000|600|10000",
      "wuling|武陵|111.7|29.0|340|240|240|260000|300|7000",
      "lingling|零陵|111.6|26.4|320|220|220|240000|300|7000",
      "guiyang|桂阳|113.0|25.8|300|220|200|220000|300|6000",
      "yuzhang|豫章|115.9|28.7|380|300|280|320000|400|8000",
      "zitong|梓潼|105.1|31.6|360|260|260|260000|400|8000",
      "chengdu|成都|104.1|30.7|640|560|520|780000|1500|22000",
      "jiangzhou|江州|106.5|29.6|420|320|300|340000|500|10000",
      "yongan|永安|109.5|31.0|320|240|240|220000|300|7000",
      "jianning|建宁|103.8|25.5|320|200|200|240000|300|7000",
      "yunnan|云南|101.5|24.5|300|180|180|200000|300|6000",
    ],

    Links: [
      "beiping-nanpi", "beiping-jinyang", "nanpi-pingyuan", "nanpi-ye", "jinyang-ye", "jinyang-luoyang", "jinyang-changan",
      "ye-pingyuan", "ye-puyang", "ye-luoyang", "pingyuan-beihai", "pingyuan-puyang", "beihai-xiapi",
      "puyang-chenliu", "puyang-xiaopei", "chenliu-luoyang", "chenliu-xuchang", "chenliu-xiaopei", "xiaopei-xiapi", "xiaopei-runan",
      "xiapi-guangling", "xiapi-shouchun", "xuchang-luoyang", "xuchang-wan", "xuchang-runan", "luoyang-changan", "luoyang-wan",
      "changan-tianshui", "changan-hanzhong", "tianshui-wuwei", "tianshui-hanzhong", "hanzhong-zitong", "zitong-chengdu",
      "chengdu-jiangzhou", "chengdu-jianning", "jiangzhou-yongan", "jiangzhou-jianning", "jianning-yunnan", "yongan-jiangling",
      "wan-xiangyang", "runan-shouchun", "runan-jiangxia", "shouchun-lujiang", "shouchun-guangling", "guangling-jianye",
      "lujiang-jianye", "lujiang-jiangxia", "lujiang-yuzhang", "jianye-wu", "wu-kuaiji", "kuaiji-yuzhang",
      "xiangyang-jiangling", "xiangyang-jiangxia", "jiangling-jiangxia", "jiangling-wuling", "jiangling-changsha",
      "jiangxia-changsha", "changsha-yuzhang", "changsha-guiyang", "changsha-lingling", "wuling-lingling", "lingling-guiyang", "guiyang-yuzhang",
    ],

    // id | 势力名 | 君主 | 颜色 | 德 | 人望
    Factions: [
      "dong|董卓|董卓|#7a2a3a|10|70",
      "yuanshao|袁绍|袁绍|#2f6db5|55|85",
      "cao|曹操|曹操|#2c3d8f|60|80",
      "liubei|刘备|刘备|#2f9a55|95|60",
      "sunjian|孙坚|孙坚|#c8382c|70|72",
      "yuanshu|袁术|袁术|#c99a2e|25|65",
      "gongsun|公孙瓒|公孙瓒|#e0e0e8|50|62",
      "liubiao|刘表|刘表|#3aa5a0|70|65",
      "liuyan|刘焉|刘焉|#8a5fc0|55|55",
      "mateng|马腾|马腾|#c2702a|70|60",
      "taoqian|陶谦|陶谦|#6f8f3a|75|50",
      "kongrong|孔融|孔融|#b05a8a|80|55",
      "hanfu|韩馥|韩馥|#5a7a9a|50|40",
      "zhanglu|张鲁|张鲁|#a08a5a|60|45",
      "zhangyang|张杨|张杨|#7a6a8a|50|40",
      "liuyao|刘繇|刘繇|#4a8aa8|55|45",
      "lukang|陆康|陆康|#5aa070|70|40",
      "menghuo|孟获|孟获|#9a6a3a|40|50",
    ],

    // 姓名 | 武力 | 智力 | 政治 | 势力 | 所在城 | 忠诚 | 兵力 | 在野隐士(1=需搜索)
    // 势力为 "-" 表示在野
    Generals: [
      // 董卓
      "董卓|84|68|30|dong|luoyang|100|6000|0", "吕布|100|26|13|dong|luoyang|70|5000|0", "李儒|24|82|60|dong|luoyang|95|1500|0",
      "华雄|86|42|30|dong|luoyang|85|4000|0", "李傕|80|46|20|dong|changan|85|3500|0", "郭汜|76|38|18|dong|changan|85|3500|0",
      "张济|72|56|42|dong|changan|80|3000|0", "樊稠|78|30|20|dong|changan|80|3000|0", "徐荣|84|70|50|dong|luoyang|85|3500|0",
      "张辽|94|80|60|dong|luoyang|65|4000|0", "高顺|86|66|48|dong|luoyang|80|3500|0", "贾诩|32|97|84|dong|changan|70|1500|0",
      "胡轸|70|36|30|dong|luoyang|80|2500|0", "牛辅|66|30|25|dong|changan|90|2500|0",
      // 袁绍
      "袁绍|70|70|72|yuanshao|nanpi|100|5000|0", "颜良|90|40|30|yuanshao|nanpi|90|4500|0", "文丑|90|30|24|yuanshao|nanpi|90|4500|0",
      "田丰|30|94|86|yuanshao|nanpi|80|1500|0", "沮授|40|92|84|yuanshao|nanpi|85|1500|0", "审配|66|76|78|yuanshao|nanpi|90|2500|0",
      "张郃|90|80|58|yuanshao|nanpi|75|4000|0", "高览|80|50|40|yuanshao|nanpi|80|3500|0", "逢纪|30|76|62|yuanshao|nanpi|85|1500|0",
      "郭图|32|72|56|yuanshao|nanpi|85|1500|0", "许攸|20|84|46|yuanshao|nanpi|65|1000|0", "麴义|86|52|40|yuanshao|nanpi|70|3500|0",
      // 曹操
      "曹操|74|94|92|cao|chenliu|100|5000|0", "夏侯惇|84|62|74|cao|chenliu|100|4500|0", "夏侯渊|90|60|50|cao|chenliu|100|4500|0",
      "曹仁|88|70|62|cao|chenliu|100|4000|0", "曹洪|80|46|42|cao|chenliu|100|3500|0", "乐进|86|52|40|cao|chenliu|95|3500|0",
      "李典|76|76|72|cao|chenliu|95|3000|0",
      // 刘备
      "刘备|76|76|80|liubei|pingyuan|100|3500|0", "关羽|98|76|62|liubei|pingyuan|100|4500|0", "张飞|99|34|26|liubei|pingyuan|100|4500|0",
      "简雍|30|72|74|liubei|pingyuan|95|1000|0",
      // 孙坚
      "孙坚|92|72|70|sunjian|changsha|100|5000|0", "孙策|94|74|72|sunjian|changsha|100|4500|0", "程普|82|74|66|sunjian|changsha|95|3500|0",
      "黄盖|84|66|56|sunjian|changsha|95|3500|0", "韩当|82|54|46|sunjian|changsha|95|3500|0", "祖茂|72|40|34|sunjian|changsha|95|2500|0",
      "朱治|70|66|70|sunjian|changsha|90|2500|0",
      // 袁术
      "袁术|58|62|40|yuanshu|wan|100|4500|0", "纪灵|80|48|40|yuanshu|wan|90|4000|0", "张勋|72|50|40|yuanshu|runan|85|3500|0",
      "桥蕤|70|42|36|yuanshu|runan|85|3000|0", "雷薄|68|30|24|yuanshu|wan|80|3000|0", "阎象|24|76|76|yuanshu|wan|80|1000|0",
      "杨弘|28|74|70|yuanshu|runan|85|1000|0",
      // 公孙瓒
      "公孙瓒|86|62|42|gongsun|beiping|100|5000|0", "赵云|96|76|68|gongsun|beiping|70|4000|0", "严纲|70|38|32|gongsun|beiping|90|3000|0",
      "田楷|62|50|48|gongsun|beiping|85|2500|0", "公孙越|66|40|36|gongsun|beiping|95|2500|0",
      // 刘表
      "刘表|46|72|84|liubiao|xiangyang|100|4000|0", "蔡瑁|68|68|64|liubiao|xiangyang|90|3500|0", "张允|62|50|50|liubiao|xiangyang|85|3000|0",
      "蒯良|26|86|82|liubiao|xiangyang|85|1000|0", "蒯越|30|88|80|liubiao|xiangyang|85|1000|0", "文聘|84|72|64|liubiao|jiangling|85|3500|0",
      "黄祖|74|54|44|liubiao|jiangxia|90|3500|0", "王威|64|50|44|liubiao|jiangling|85|2500|0",
      // 刘焉
      "刘焉|46|70|76|liuyan|chengdu|100|4000|0", "刘璋|30|46|64|liuyan|chengdu|100|2500|0", "张任|86|72|56|liuyan|chengdu|95|3500|0",
      "严颜|84|70|58|liuyan|jiangzhou|90|3500|0", "黄权|60|84|82|liuyan|chengdu|85|1500|0", "张松|16|84|76|liuyan|chengdu|65|1000|0",
      "吴懿|74|60|56|liuyan|zitong|85|3000|0", "冷苞|70|42|32|liuyan|zitong|85|2500|0",
      // 马腾
      "马腾|86|50|56|mateng|wuwei|100|4500|0", "马超|97|46|34|mateng|wuwei|95|4500|0", "韩遂|74|78|56|mateng|tianshui|75|4000|0",
      "庞德|92|66|46|mateng|wuwei|90|4000|0", "马岱|84|52|46|mateng|tianshui|95|3500|0", "成宜|66|32|24|mateng|tianshui|80|2500|0",
      // 陶谦
      "陶谦|56|58|66|taoqian|xiapi|100|3500|0", "糜竺|30|74|86|taoqian|xiapi|90|1500|0", "糜芳|62|42|48|taoqian|xiapi|80|2500|0",
      "曹豹|62|38|40|taoqian|xiaopei|80|3000|0", "陈登|70|86|84|taoqian|xiapi|75|2000|0", "臧霸|84|62|56|taoqian|xiaopei|70|3500|0",
      // 孔融
      "孔融|20|72|70|kongrong|beihai|100|2500|0", "武安国|74|26|20|kongrong|beihai|90|3000|0", "王修|36|70|78|kongrong|beihai|90|1000|0",
      // 韩馥
      "韩馥|40|54|64|hanfu|ye|100|3500|0", "潘凤|72|22|20|hanfu|ye|90|3500|0", "耿武|60|52|64|hanfu|ye|95|2500|0",
      "沮鹄|40|60|60|hanfu|ye|85|1500|0",
      // 张鲁
      "张鲁|50|72|76|zhanglu|hanzhong|100|3500|0", "阎圃|26|82|78|zhanglu|hanzhong|90|1000|0", "杨任|76|52|40|zhanglu|hanzhong|90|3000|0",
      "杨昂|72|40|30|zhanglu|hanzhong|85|3000|0", "张卫|70|40|34|zhanglu|hanzhong|95|3000|0",
      // 张杨
      "张杨|68|50|52|zhangyang|jinyang|100|3500|0", "眭固|66|30|24|zhangyang|jinyang|80|3000|0", "杨丑|60|34|30|zhangyang|jinyang|75|2500|0",
      // 刘繇
      "刘繇|50|64|70|liuyao|jianye|100|3500|0", "张英|68|40|34|liuyao|jianye|85|3000|0", "笮融|60|58|36|liuyao|wu|70|2500|0",
      "樊能|64|30|24|liuyao|jianye|85|2500|0", "薛礼|62|50|48|liuyao|wu|80|2500|0",
      // 陆康
      "陆康|56|72|80|lukang|lujiang|100|3000|0", "陆绩|20|76|74|lukang|lujiang|95|1000|0",
      // 孟获
      "孟获|86|44|48|menghuo|jianning|100|4500|0", "祝融|84|42|32|menghuo|jianning|100|3500|0", "孟优|74|30|24|menghuo|yunnan|100|3000|0",
      "兀突骨|92|10|8|menghuo|yunnan|90|4000|0", "带来洞主|70|36|24|menghuo|jianning|90|2500|0",
      // 在野隐士（须「搜索」方能发现）
      "诸葛亮|42|100|97|-|xiangyang|0|0|1", "庞统|34|97|86|-|xiangyang|0|0|1", "徐庶|64|92|84|-|xuchang|0|0|1",
      "荀彧|20|96|98|-|xuchang|0|0|1", "郭嘉|18|98|72|-|xuchang|0|0|1", "荀攸|30|94|86|-|xuchang|0|0|1",
      "程昱|60|90|78|-|puyang|0|0|1", "典韦|95|34|20|-|chenliu|0|0|1", "许褚|95|40|24|-|runan|0|0|1",
      "于禁|84|74|60|-|puyang|0|0|1", "满宠|74|86|78|-|xuchang|0|0|1", "徐晃|91|76|56|-|luoyang|0|0|1",
      "司马懿|66|98|92|-|luoyang|0|0|1", "钟繇|40|78|92|-|changan|0|0|1", "姜维|90|90|68|-|tianshui|0|0|1",
      "周瑜|80|96|84|-|lujiang|0|0|1", "鲁肃|62|92|88|-|guangling|0|0|1", "张昭|20|86|96|-|guangling|0|0|1",
      "吕蒙|84|90|76|-|shouchun|0|0|1", "周泰|88|50|38|-|shouchun|0|0|1", "蒋钦|82|52|44|-|shouchun|0|0|1",
      "甘宁|92|72|40|-|jiangzhou|0|0|1", "太史慈|93|68|54|-|beihai|0|0|1", "陆逊|70|96|90|-|wu|0|0|1",
      "凌统|86|56|48|-|wu|0|0|1", "黄忠|92|62|52|-|changsha|0|0|1", "魏延|92|72|46|-|xiangyang|0|0|1",
      "马良|28|88|86|-|jiangling|0|0|1", "马谡|60|84|68|-|jiangling|0|0|1", "法正|44|94|72|-|changan|0|0|1",
      "孟达|74|64|58|-|changan|0|0|1", "王平|80|76|60|-|hanzhong|0|0|1", "邓艾|86|94|82|-|wan|0|0|1",
      "孙乾|30|70|80|-|beihai|0|0|1", "关平|80|60|54|-|pingyuan|0|0|1", "周仓|84|34|20|-|runan|0|0|1",
      "张绣|84|56|44|-|wan|0|0|1", "华佗|10|80|60|-|xiaopei|0|0|1", "鲁宗|60|40|40|-|yuzhang|0|0|1",
      "蒋琬|30|84|92|-|lingling|0|0|1", "刘巴|20|80|88|-|lingling|0|0|1", "霍峻|78|74|62|-|jiangling|0|0|1",
      "赵范|48|52|64|-|guiyang|0|0|1", "金旋|62|46|50|-|wuling|0|0|1", "刘度|44|48|64|-|lingling|0|0|1",
      "华歆|20|76|84|-|yuzhang|0|0|1", "王朗|30|76|80|-|kuaiji|0|0|1", "虞翻|40|84|78|-|kuaiji|0|0|1",
      "严白虎|70|36|30|-|wu|0|0|1", "张燕|80|66|56|-|jinyang|0|0|1", "沙摩柯|84|30|26|-|wuling|0|0|1",
    ],

  };

  // ------------------------------------------------------- 序列小工具 --
  // 与 LINQ 语义一致的稳定排序等（键只计算一次，相等时保持原顺序）。
  const Seq = {
    sum(arr, fn) { let s = 0; for (const x of arr) s += fn ? fn(x) : x; return s; },
    orderBy(arr, fn) {
      return arr.map((v, i) => ({ v, k: fn(v), i }))
        .sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.i - b.i))
        .map(o => o.v);
    },
    orderByDesc(arr, fn) {
      return arr.map((v, i) => ({ v, k: fn(v), i }))
        .sort((a, b) => (a.k > b.k ? -1 : a.k < b.k ? 1 : a.i - b.i))
        .map(o => o.v);
    },
    // FirstOrDefault：找不到时返回 null
    first(arr, pred) {
      for (const x of arr) if (!pred || pred(x)) return x;
      return null;
    },
  };

  SG.Balance = Balance;
  SG.Terrain = Terrain;
  SG.TacticKind = TacticKind;
  SG.Defs = Defs;
  SG.ScenarioData = ScenarioData;
  SG.Seq = Seq;
})();
