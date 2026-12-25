'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 城池视图的纯逻辑（SG.CityLayout）—— design-v4/CITY-VIEW.md §3、§4、§6

   规则层文件（Node 可载入：不引用三维库与页面对象）。城池视图（js/city-view.js）只读这里的结果；本文件只读游戏状态，从不改它，
   也不使用规则随机数 SG.Random（布局的「随机」全部来自城池键的哈希）。

   文化 → 城系（12 个）与皮肤
     FAMILY[culture] → 'hua' | 'han3' | 'wa' | 'steppe' | 'oasis' | 'indic' | 'persia' | 'arabia' | 'nile' | 'roman' | 'north' | 'nanhai'
     familyOf(city) / skinOf(city) / FAMILY_ZH / SKIN_ZH        （潘提卡彭 = 罗马系的希腊城；柳城 = 华夏系的边城）
   十六座建筑与五个阶段（阶 0–4 显示为 S1–S5）
     BUILDINGS / BY_ID / ORDER；nameOf(id, family) / stageName(id, family, s)；cmdsOf(id)
     ctxFor(g, city, extra?) → 上下文（兵力、训练、骑将、文才、德望、城防、临海 / 临河、君主是否驻城、营建项目 …）
     stageOf(id, ctx, prev?) / stages(ctx, prev?) → { walls, palace, farms, … }（-1 = 本城没有此建筑：内陆城没有港）
         五座核心建筑（农田、工坊、民居、城墙、市）的门槛、回落滞后与商路枢纽读规则表 SG.Balance.CityLevel（经 SG.Econ.stageOf），
         城级与规则一致；其余十一座只影响画面，门槛在本文件。
     cityLevel(st) → 0–4；LEVEL_NAMES
     progress(id, ctx, stage) → { label, value, text, next, pct, near }   信息签用：驱动数值、到下一阶的进度、是否「将成」（差 8 % 以内）
     counts(tier) → 各阶的民居 / 田块 / 行人数量（desktop | phone）
   布局（地块 160 m × 160 m，x 向东、z 向北，城心在原点；rot 为度：0 = 正面朝南，90 = 朝东）
     TEMPLATES；layout(family, { key, waterSide, coastal, river, landmark }) →
         { family, walls: { shape, rx, rz, gates: [{ side, x, z }] }, streets: [[[x, z], …]], streetW, buildings: [{ id, x, z, w, d, rot, inside }],
           cottage, lots: [[x, z]…]（填屋的次序）, tiles: [[x, z]…]（开垦的次序）, waterSide, water: 'sea' | 'river' | null, turns, mirror }
     waterOf(g, city, sampler?) → { coastal, river, side }   sampler(dx, dz) → 'sea' | 'river' | 'lake' | null（战略地图的 terrainInfo）；
         没有地图时：临海 = 有海路（或经典剧本的沿海六城），临河 = SG.EngageData.river 名单，方位取海路对岸的方向或城键的哈希
     cityPlan(g, city, opts?) → { family, skin, ctx, layout, landmark, capital, projects, building }（一座城的全部静态信息）
     LANDMARKS[cityKey] → { id, name }；PROJECT_ANCHOR[projectId] → 建筑 id
   ========================================================================== */
(function () {
  const SG = (window.SG = window.SG || {});

  // ------------------------------------------------------------------ 城系 --
  const FAMILY = {
    han: 'hua', nanman: 'hua', korea: 'han3', wa: 'wa', steppe: 'steppe', sarmatian: 'steppe', tarim: 'oasis',
    kushan: 'indic', india: 'indic', persia: 'persia', arab: 'arabia', moor: 'arabia', africa: 'nile', roman: 'roman',
    celt: 'north', german: 'north', seasia: 'nanhai', yi: 'nanhai',
  };
  const FAMILIES = ['hua', 'han3', 'wa', 'steppe', 'oasis', 'indic', 'persia', 'arabia', 'nile', 'roman', 'north', 'nanhai'];
  const FAMILY_ZH = { hua: '华夏', han3: '三韩', wa: '倭', steppe: '草原', oasis: '绿洲', indic: '天竺', persia: '安息', arabia: '阿拉伯', nile: '库施·阿克苏姆', roman: '罗马', north: '北方', nanhai: '南海' };
  const SKIN_ZH = {
    zhongyuan: '中原', jiangnan: '江南', nanzhong: '南中', goguryeo: '高句丽', samhan: '三韩', wa: '倭', ger: '毡帐', wagon: '篷车', oasis: '绿洲',
    gandhara: '犍陀罗', south: '南亚', plain: '两河', plateau: '高原', caravan: '商城', yemen: '也门', moor: '毛里', kush: '库施', aksum: '阿克苏姆',
    italy: '意大利', east: '东方', frontier: '边省', africa: '阿非利加', celt: '凯尔特', german: '日耳曼', funan: '扶南·林邑', yi: '夷洲',
  };
  // 个别城不随文化代号（CITY-VIEW §3.1、§5.4）
  const CITY_FAMILY = { panticapaeum: 'roman', tanais: 'roman', liucheng: 'hua' };
  const GOGURYEO = ['guonei', 'okjeo', 'fuyu', 'dongye', 'bukokjeo', 'yilou'];
  const YEMEN = ['marib', 'zafar', 'shabwa'];
  const KUSH = ['meroe', 'napata', 'karanog'];
  const PLATEAU = ['merv', 'nisa', 'rhagae', 'hecatompylos', 'ecbatana', 'istakhr', 'kerman', 'spahan', 'darabgerd', 'artaxata', 'mtskheta'];
  const ROMAN_EAST = ['antioch', 'alexandria', 'ephesus', 'byzantium', 'ancyra', 'panticapaeum', 'athenae', 'thessalonica', 'caesarea', 'jerusalem', 'cyrene', 'trapezus', 'tarsus', 'thebes'];
  const ROMAN_FRONTIER = ['londinium', 'eboracum', 'colonia', 'mogontiacum', 'carnuntum', 'aquincum', 'sirmium', 'viminacium', 'novae', 'augusta', 'lugdunum'];
  const ROMAN_AFRICA = ['carthago', 'lepcis', 'caesarea_m', 'tingis', 'iol', 'cirta', 'volubilis'];
  function familyOf(c) { return (c && CITY_FAMILY[c.key]) || FAMILY[(c && c.culture) || 'han'] || 'hua'; }
  function skinOf(c) {
    const f = familyOf(c), k = c.key, cu = c.culture || 'han';
    switch (f) {
      case 'hua': return cu === 'nanman' || k === 'jianning' || k === 'yunnan' ? 'nanzhong' : (c.lat !== undefined && c.lat < 32.6 && cu === 'han') ? 'jiangnan' : 'zhongyuan';
      case 'han3': return GOGURYEO.indexOf(k) >= 0 ? 'goguryeo' : 'samhan';
      case 'wa': return 'wa';
      case 'steppe': return cu === 'sarmatian' ? 'wagon' : 'ger';
      case 'oasis': return 'oasis';
      case 'indic': return cu === 'kushan' ? 'gandhara' : 'south';
      case 'persia': return PLATEAU.indexOf(k) >= 0 ? 'plateau' : 'plain';
      case 'arabia': return cu === 'moor' ? 'moor' : YEMEN.indexOf(k) >= 0 ? 'yemen' : 'caravan';
      case 'nile': return KUSH.indexOf(k) >= 0 ? 'kush' : 'aksum';
      case 'roman': return ROMAN_EAST.indexOf(k) >= 0 ? 'east' : ROMAN_FRONTIER.indexOf(k) >= 0 ? 'frontier' : ROMAN_AFRICA.indexOf(k) >= 0 ? 'africa' : 'italy';
      case 'north': return cu === 'german' ? 'german' : 'celt';
      case 'nanhai': return cu === 'yi' ? 'yi' : 'funan';
    }
    return 'zhongyuan';
  }

  // ------------------------------------------------------------------ 阶段 --
  const DOWN = 0.95, NEAR = 0.92;
  const count = (v, t) => { let n = 0; for (const x of t) if (v >= x) n++; return n; };
  const HUBS_FALLBACK = {
    4: ['洛阳', '长安', '罗马', '亚历山大', '安条克', '泰西封', '富楼沙', '巴里加扎', '穆济里斯', '帕尔米拉', '查拉克斯', '蓝氏城', '成都'],
    3: ['番禺', '交趾', '疏勒', '于阗', '撒马尔罕', '塔克西拉', '阿杜利斯', '喔㕭', '马里卜', '襄阳', '大宛', '潘提卡彭', '麦罗埃', '埃德萨', '木鹿'],
    2: ['敦煌', '武威', '廷吉斯', '约尔', '金官', '邪马台', '伊都', '喀里多尼亚', '塔拉', '伊斯塔克尔', '哈特拉'],
  };
  const CL = () => (SG.Balance && SG.Balance.CityLevel) || null;
  function hubTier(c) {
    if (SG.Econ && SG.Econ.hubTier && CL()) return SG.Econ.hubTier(c);
    for (const t of [4, 3, 2]) if (HUBS_FALLBACK[t].indexOf(c.name) >= 0) return t;
    return 0;
  }
  function shopTier(c) {
    if (SG.Econ && SG.Econ.shopTier && CL()) return SG.Econ.shopTier(c);
    return Math.max(1 + count(c.industry + c.town, [520, 800, 1100]), hubTier(c));
  }
  const SHOP_SUM = () => (CL() ? CL().SHOP.sum : [520, 800, 1100]);
  const coreT = (id, dflt) => () => (CL() && CL().T[id]) || dflt;

  // id、名称、驱动、门槛、每阶三角形预算（描墨线之前）、信息签上的指令（指令坞的指令名）
  const BUILDINGS = [
    { id: 'walls', zh: '城墙·城门', cls: 'big', core: true, label: '城防', drv: x => x.def, t: coreT('walls', [45, 55, 65, 80]), tris: [1800, 2400, 2800, 3000, 3000], cmds: ['出征', '移动'],
      names: ['土垣', '夯土城', '砖城', '马面', '瓮城'], effect: '城防 = 20 + 町 ÷ 12（另加驻军与营建）：守城时减伤。' },
    { id: 'palace', zh: '官署', cls: 'big', label: '人口', drv: x => x.c.population, t: () => [250000, 400000, 600000, 850000], bonus: x => (x.rulerHere ? 1 : 0), tris: [1200, 1700, 2200, 2600, 3000], cmds: ['任命', '赏赐'],
      names: ['县廷', '郡府', '府署', '王府', '宫城'], effect: '人口越多，官署越大；君主驻城再高一阶。', fmt: 'wan' },
    { id: 'farms', zh: '农田', cls: 'field', core: true, label: '土地', drv: x => x.c.land, t: coreT('farms', [300, 450, 600, 800]), tris: [1400, 2000, 2600, 3000, 3000], cmds: ['开发', '营建'],
      names: ['垦荒', '阡陌', '沟渠', '水碓', '沃野'], effect: '土地决定七月秋收的粮食。「开发」选土地。' },
    { id: 'granary', zh: '仓廪', cls: 'big', label: '土地', drv: x => x.c.land, t: coreT('farms', [300, 450, 600, 800]), tris: [500, 800, 1200, 1600, 2000], cmds: ['交易', '输送'],
      names: ['囷', '仓', '仓楼', '仓城', '敖仓'], effect: '容量随农田；院中的粮袋 = 存粮多少。' },
    { id: 'market', zh: '市', cls: 'big', core: true, label: '产业 + 町', drv: x => x.c.industry + x.c.town, t: () => SHOP_SUM().concat([1500]), tris: [700, 1300, 1900, 2500, 3000], cmds: ['市场', '交易'],
      names: ['草市', '市集', '大市', '都会', '万国之市'], effect: '商店等级 = 产业 + 町（商路枢纽另有保底）：货更多、更好。' },
    { id: 'shop', zh: '兵器铺', cls: 'big', label: '商店等级', drv: x => x.shopTier + (x.shopRare ? 1 : 0), t: () => [2, 3, 4, 5], tris: [400, 700, 1000, 1400, 1800], cmds: ['市场'],
      names: ['兵摊', '兵铺', '武库', '锻铺', '神兵阁'], effect: '商店等级越高货越好；店里有稀世之物时再高一阶。' },
    { id: 'workshop', zh: '工坊', cls: 'big', core: true, label: '产业', drv: x => x.c.industry, t: coreT('workshop', [300, 450, 600, 800]), tris: [600, 1100, 1600, 2200, 2800], cmds: ['开发', '营建'],
      names: ['小冶', '冶坊', '水排', '铁官', '百炼'], effect: '产业决定每月的金收入。「开发」选产业。' },
    { id: 'houses', zh: '民居', cls: 'inst', core: true, label: '町', drv: x => x.c.town, t: coreT('houses', [300, 450, 600, 800]), tris: [400, 400, 400, 400, 400], cmds: ['开发'],
      names: ['茅舍', '闾里', '市楼', '坊市', '阛阓'], effect: '町带来人口与城防。「开发」选町。' },
    { id: 'barracks', zh: '兵营', cls: 'big', label: '兵力', drv: x => x.troops, t: () => [4000, 10000, 20000, 40000], tris: [600, 1100, 1600, 2200, 2800], cmds: ['征兵'],
      names: ['营', '营垒', '营寨', '大营', '连营'], effect: '城中诸将的兵力之和。' },
    { id: 'drill', zh: '校场', cls: 'field', label: '训练', drv: x => x.training, t: () => [40, 60, 80, 95], tris: [300, 500, 800, 1100, 1400], cmds: ['训练', '营建'],
      names: ['空场', '校场', '演武场', '都试场', '讲武台'], effect: '按兵力加权的平均训练度。', fmt: 'int' },
    { id: 'stables', zh: '马厩', cls: 'big', label: '骑将', drv: x => x.cav, t: () => [1, 3, 5, 8], tris: [500, 900, 1300, 1700, 2200], cmds: ['征兵'],
      names: ['马棚', '厩', '马坊', '牧苑', '天厩'], effect: '武力 75 以上的武将与已装备的坐骑。' },
    { id: 'academy', zh: '学馆', cls: 'big', label: '文才', drv: x => x.wit, t: () => [1, 2.5, 5, 9], tris: [500, 900, 1400, 1900, 2400], cmds: ['搜索', '营建'],
      names: ['私塾', '学舍', '郡学', '精舍', '文学馆'], effect: '城中武将智力超过 60 的部分之和 ÷ 10。', fmt: 'one' },
    { id: 'temple', zh: '祠庙', cls: 'big', label: '德望', drv: x => x.faith, t: () => [2, 3, 4.5, 6], tris: [600, 1000, 1500, 2100, 2800], cmds: ['营建'],
      names: ['社', '祠', '庙', '坛庙', '明堂'], effect: '君主的德 ÷ 25 + 人口 ÷ 25 万（都城 +1）。', fmt: 'one' },
    { id: 'tavern', zh: '酒肆', cls: 'small', label: '町', drv: x => x.c.town, t: () => [250, 400, 550, 750], tris: [250, 300, 340, 380, 400], cmds: ['搜索', '登用'],
      names: ['酒垆', '酒肆', '酒楼', '酒家', '名楼'], effect: '在野的人才常在此出没；门前挂灯 = 城中有已发现的人才。' },
    { id: 'treasury', zh: '府库', cls: 'big', label: '金', drv: x => x.c.gold, t: () => [500, 1500, 4000, 10000], tris: [400, 600, 900, 1200, 1600], cmds: ['赏赐', '输送'],
      names: ['库', '府库', '钱库', '金库', '内府'], effect: '本城的存金。' },
    { id: 'harbour', zh: '港·津渡', cls: 'big', label: '产业 + 町', drv: x => x.c.industry + x.c.town, t: () => [500, 750, 1000, 1400], bonus: x => (hubTier(x.c) >= 3 ? 1 : 0), only: x => x.coastal || x.river, tris: [700, 1200, 1800, 2400, 3000], cmds: ['输送', '通商'],
      names: ['渡口', '津', '港', '水寨', '楼船'], effect: '产业 + 町（商路枢纽再高一阶）；只有临海、临河的城才有。' },
  ];
  const BY_ID = {};
  for (const b of BUILDINGS) BY_ID[b.id] = b;
  const ORDER = ['palace', 'market', 'farms', 'workshop', 'houses', 'walls', 'granary', 'shop', 'barracks', 'drill', 'stables', 'academy', 'temple', 'tavern', 'treasury', 'harbour'];
  const CORE = ['farms', 'workshop', 'houses', 'walls', 'market'];
  const LEVEL_NAMES = ['邑', '县城', '郡城', '大郡', '都会'];

  // 各城系的建筑叫法（缺省用华夏的）；[通名, 五阶名?]
  const N = (zh, names) => ({ zh, names });
  const NAMES = {
    han3: { walls: N('山城', ['木栅', '土城', '石城', '雉城', '王城']), palace: N('宫室', ['邑落', '官廨', '宫室', '王宫', '大宫']), granary: N('桴京', ['桴京', '桴京群', '仓', '大仓', '国仓']), temple: N('祭殿', ['神树', '祭屋', '大屋', '社稷', '东盟坛']), tavern: N('酒坊'), stables: N('马厩', ['马棚', '厩', '果下马坊', '牧苑', '王厩']) },
    wa: { walls: N('环壕', ['木栅', '环壕', '重壕', '望楼', '城栅']), palace: N('宫室', ['居馆', '主殿', '宫室', '楼观', '大殿']), granary: N('邸阁', ['小仓', '高仓', '高仓群', '邸阁', '大邸阁']), houses: N('民居', ['竖穴', '竖穴群', '聚落', '高床屋', '大聚落']), stables: N('舟屋', ['独木舟', '舟屋', '船屋', '船场', '大船场']), academy: N('卜屋', ['卜屋', '卜舍', '占所', '祝殿', '神托殿']), temple: N('祭殿', ['祭场', '祭屋', '祭殿', '大祭殿', '神殿']), workshop: N('铸铜坊'), market: N('市', ['草市', '国市', '大倭之市', '大市', '海市']) },
    steppe: { walls: N('车阵', ['散车', '车阵', '环营', '重环', '龙城']), palace: N('汗帐', ['帐', '大帐', '牙帐', '金帐', '龙庭']), farms: N('牧场', ['一群', '牛羊', '马群', '遍野', '千里牧']), granary: N('窖藏', ['地窖', '毡仓', '储帐', '大储帐', '库帐']), houses: N('毡帐', ['数帐', '帐落', '部落', '大部', '万帐']), market: N('互市', ['换易', '互市', '关市', '大互市', '万里市']), workshop: N('皮革坊'), stables: N('马栏', ['马桩', '马栏', '大栏', '牧群', '天马群']), drill: N('射场', ['空场', '射场', '走马场', '猎场', '大猎场']), temple: N('敖包', ['石堆', '敖包', '神树', '祭坛', '祭天坛']), academy: N('萨满帐'), tavern: N('酪帐'), treasury: N('宝帐') },
    oasis: { walls: N('土城', ['土垣', '土城', '角楼', '重城', '坚城']), palace: N('王治', ['邑', '官寺', '王治', '王宫', '大宫']), farms: N('绿洲田', ['垦荒', '渠田', '葡萄园', '果园', '沃洲']), market: N('商队客栈', ['草市', '驼市', '客栈', '大巴扎', '万国之市']), temple: N('佛寺', ['小龛', '佛祠', '佛寺', '塔寺', '大佛寺']), stables: N('驼马厩', ['马棚', '驼厩', '马坊', '天马苑', '天厩']) },
    indic: { walls: N('砖城', ['土垣', '砖城', '壕城', '圆堡', '王城']), palace: N('王宫', ['官舍', '官署', '王宫', '大宫', '转轮王宫']), temple: N('窣堵波', ['小塔', '塔院', '大塔', '塔门', '大窣堵波']), academy: N('精舍', ['讲舍', '僧舍', '精舍', '僧伽蓝', '大寺']), market: N('集市', ['草市', '集市', '大市', '商会', '万国之市']), stables: N('象厩', ['马棚', '厩', '象厩', '王象厩', '御苑']), farms: N('稻田', ['垦荒', '畦田', '水田', '椰林', '沃野']) },
    persia: { walls: N('圆城', ['土垣', '砖城', '圆城', '重城', '王城']), palace: N('伊万宫', ['官舍', '官署', '伊万宫', '四伊万', '穹殿']), temple: N('火庙', ['火坛', '小火庙', '火庙', '四门火祠', '大火庙']), market: N('巴扎', ['草市', '巴扎', '拱廊', '大巴扎', '万国之市']), farms: N('渠田', ['垦荒', '渠田', '坎儿井', '果园', '沃野']), stables: N('尼萨马厩', ['马棚', '厩', '马坊', '铁骑厩', '王厩']) },
    arabia: { walls: N('石城', ['矮垣', '石城', '塔城', '重城', '名城']), palace: N('议事厅', ['官舍', '议事厅', '官署', '王府', '大宫']), temple: N('神殿', ['石龛', '神祠', '神殿', '大神殿', '贝勒神殿']), market: N('商队客栈', ['驼市', '客栈', '集市', '税关', '万国之市']), farms: N('椰枣园', ['垦荒', '枣园', '水坝田', '梯田', '沃洲']), stables: N('驼厩', ['驼桩', '驼厩', '驼马厩', '大驼厩', '王厩']) },
    nile: { walls: N('土砖城', ['土垣', '砖城', '塔城', '重城', '王城']), palace: N('王宫', ['官舍', '官署', '王宫', '台基宫', '大宫']), temple: N('神庙', ['小龛', '神祠', '塔门神庙', '大神庙', '阿蒙神庙']), workshop: N('冶铁场', ['小炉', '铁炉', '炉群', '大冶', '铁都']), farms: N('河畔田', ['垦荒', '水车田', '蓄水池', '椰枣园', '沃野']), drill: N('弓场', ['空场', '弓场', '射场', '大弓场', '弓国校场']) },
    roman: { walls: N('城墙', ['土垒', '石墙', '塔楼', '重门', '坚城']), palace: N('广场·会堂', ['议事所', '广场', '会堂', '大会堂', '帝国广场']), temple: N('神殿', ['祭坛', '小神殿', '神殿', '卡庇托', '万神殿']), granary: N('粮仓', ['谷仓', '粮仓', '大粮仓', '仓城', '国家粮仓']), market: N('市场', ['货摊', '市场', '大市场', '拱廊', '万国之市']), shop: N('兵器店'), workshop: N('工场', ['小炉', '工场', '水磨工场', '兵工场', '大工场']), houses: N('民居', ['茅舍', '宅院', '多层宅', '街坊', '公寓城']), barracks: N('军营', ['营帐', '营房', '军营', '大军营', '军团营']), drill: N('校场', ['空场', '校场', '演武场', '战神校场', '大校场']), academy: N('书馆', ['私塾', '学舍', '书馆', '学园', '大图书馆']), tavern: N('酒馆'), treasury: N('金库'), harbour: N('港口', ['渡口', '码头', '港', '军港', '大港']) },
    north: { walls: N('山堡', ['土垒', '木栅', '山堡', '石垒', '王堡']), palace: N('首领大屋', ['圆屋', '大屋', '厅堂', '王厅', '大厅']), granary: N('四柱仓', ['窖', '四柱仓', '仓群', '大仓', '仓院']), houses: N('民居', ['圆屋', '村落', '聚落', '大聚落', '部落城']), temple: N('圣林', ['圣树', '圣林', '石环', '林中祠', '巨石圣环']), tavern: N('蜜酒厅'), workshop: N('铁匠铺') },
    nanhai: { walls: N('木栅·水渠', ['竹篱', '木栅', '渠栅', '水城', '王城']), palace: N('王宫', ['大屋', '高脚宫', '王宫', '重檐宫', '大宫']), temple: N('神祠', ['神树', '神祠', '砖塔', '塔院', '金塔']), houses: N('高脚屋', ['茅舍', '高脚屋', '水乡', '渠街', '水城']), market: N('水市', ['草市', '码头市', '水市', '大水市', '万国之市']), stables: N('象栏', ['象桩', '象栏', '大象栏', '王象栏', '御苑']), farms: N('稻田', ['垦荒', '水田', '渠田', '椰林', '沃野']) },
  };
  const nameOf = (id, family) => { const o = NAMES[family] && NAMES[family][id]; return (o && o.zh) || (BY_ID[id] ? BY_ID[id].zh : id); };
  const stageName = (id, family, s) => { const o = NAMES[family] && NAMES[family][id]; const a = (o && o.names) || (family === 'hua' || !o ? BY_ID[id].names : null); return a ? a[Math.max(0, Math.min(4, s))] : ['草创', '成形', '技艺', '规制', '鼎盛'][Math.max(0, Math.min(4, s))]; };
  const cmdsOf = id => (BY_ID[id] ? BY_ID[id].cmds.slice() : []);

  // 经典剧本没有海路表：沿海与临河的城（与 js/engage.js 的 isCoast / EngageData.river 同一份名单）
  const CLASSIC_COAST = ['beihai', 'guangling', 'wu', 'kuaiji', 'nanpi', 'beiping'];
  const RIVER_FALLBACK = ['luoyang', 'xiangyang', 'jiangling', 'jiangxia', 'jianye', 'chengdu', 'jiangzhou', 'yongan', 'changsha', 'shouchun', 'xiapi', 'ye', 'puyang', 'changan', 'lujiang', 'yuzhang', 'wan'];
  function hash(s) { s = String(s); let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }
  const SIDES = ['N', 'E', 'S', 'W'];
  const SIDE_VEC = { N: [0, 1], E: [1, 0], S: [0, -1], W: [-1, 0] };

  function seaPartners(g, c) {
    const out = [];
    if (!g || !g.seaLinks) return out;
    for (const j of c.links || []) if (g.seaLinks.has(Math.min(c.id, j) + '-' + Math.max(c.id, j))) out.push(g.cities[j]);
    return out;
  }
  // 临海 / 临河与水在哪一边。sampler(dx, dz)（地图单位，x 东 z 北）→ 'sea' | 'river' | 'lake' | null
  function waterOf(g, c, sampler) {
    const sea = seaPartners(g, c);
    const coastal = sea.length > 0 || CLASSIC_COAST.indexOf(c.key) >= 0;
    const rv = (SG.EngageData && SG.EngageData.river) || RIVER_FALLBACK;
    const river = rv.indexOf(c.key) >= 0;
    let side = null;
    if ((coastal || river) && typeof sampler === 'function') {
      // 八个方向 × 两个半径：先找海，再找河、湖；取最近的一处所在的那一边
      let best = null;
      for (const want of coastal ? ['sea', 'river', 'lake'] : ['river', 'lake', 'sea']) {
        for (const rad of [1.2, 2.5]) {
          for (let k = 0; k < 8 && !best; k++) {
            const a = k * Math.PI / 4, dx = Math.cos(a) * rad, dz = Math.sin(a) * rad;
            let w = null; try { w = sampler(dx, dz); } catch (e) { w = null; }
            if (w === want) best = [dx, dz];
          }
          if (best) break;
        }
        if (best) break;
      }
      if (best) side = Math.abs(best[0]) > Math.abs(best[1]) ? (best[0] > 0 ? 'E' : 'W') : (best[1] > 0 ? 'N' : 'S');
    }
    if (!side && (coastal || river)) {
      if (sea.length && c.lon !== undefined) {
        const p = sea[0], dx = p.lon - c.lon, dz = p.lat - c.lat;
        side = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'E' : 'W') : (dz > 0 ? 'N' : 'S');
      } else side = SIDES[hash(c.key + '|water') % 4];
    }
    return { coastal, river, side };
  }

  // ------------------------------------------------------------------ 上下文 --
  const RARE = { rare: 1, epic: 2, legendary: 2, divine: 2 };
  function ctxFor(g, c, extra) {
    extra = extra || {};
    const offs = g.officersIn(c);
    let troops = 0, tw = 0, cavN = 0, wit = 0, mounts = 0;
    for (const x of offs) {
      troops += x.troops; tw += x.troops * x.training;
      if (x.war >= 75) cavN++;
      wit += Math.max(0, x.intel - 60) / 10;
      if (x.gear && x.gear.mount != null) mounts++;
    }
    const training = troops > 0 ? tw / troops : 0;
    const culture = c.culture || 'han';
    const family = familyOf(c);
    const f = c.owner >= 0 ? g.factions[c.owner] : null;
    const rulerHere = !!(f && offs.some(x => g.isRuler(x)));
    if (extra.mounts !== undefined) mounts = extra.mounts;
    const cav = cavN + mounts + (FAMILY[culture] === 'steppe' ? 2 : 0);
    const capital = extra.capital !== undefined ? !!extra.capital : (rulerHere && ((g.scenario || 'classic') === 'world' || c.key === 'luoyang' || c.key === 'changan'));
    const faith = (f ? f.virtue : 30) / 25 + c.population / 250000 + (capital ? 1 : 0);
    let shopRare = false;
    if (extra.shopRare !== undefined) shopRare = !!extra.shopRare;
    else if (c.shop && c.shop.stock && SG.Items && typeof SG.Items.get === 'function') {
      let pts = 0;
      for (const e of c.shop.stock) { let it = null; try { it = SG.Items.get(e.id); } catch (err) { it = null; } if (it && RARE[it.rarity]) pts += RARE[it.rarity]; }
      shopRare = pts >= 2;
    }
    const w = extra.coastal !== undefined || extra.river !== undefined ? { coastal: !!extra.coastal, river: !!extra.river, side: extra.waterSide || null } : waterOf(g, c, extra.sampler);
    const def = extra.def !== undefined ? extra.def : (SG.cityDefense ? SG.cityDefense(c) : 20 + Math.trunc(c.town / 12));
    const eng = c.eng || {};
    return {
      g, c, culture, family, skin: skinOf(c), offs, troops, training, rulerHere, cav, wit, faith, capital, def,
      coastal: w.coastal, river: w.river, waterSide: w.side, shopRare, shopTier: shopTier(c),
      projects: (eng.done || []).slice(), building: eng.proj ? eng.proj.id : null,
      free: typeof g.freeFoundIn === 'function' ? g.freeFoundIn(c.id).length : 0,
      owner: c.owner, color: f ? f.color : null, mine: c.owner === g.player,
    };
  }

  function stageOf(id, ctx, prev) {
    const b = BY_ID[id];
    if (!b) throw new Error('SG.CityLayout.stageOf: unknown building ' + id);
    if (b.only && !b.only(ctx)) return -1;
    // 治世：九座建筑的阶 = 所建的等级 − 1（js/growth-city.js）
    if (SG.Growth && SG.Growth.drawnStage && !ctx.local && ctx.c.gr && SG.Growth.on()) { const v = SG.Growth.drawnStage(id, ctx.c); if (v !== undefined) return v; }
    // 五座核心建筑：规则表（城级与 ENGAGEMENT、ITEMS 同数）。城防被外部改写（测试）时走本地门槛。
    if (b.core && SG.Econ && SG.Econ.stageOf && CL() && !ctx.local) return SG.Econ.stageOf(id, ctx.c, prev !== undefined && prev >= 0 ? prev : undefined);
    const t = b.t();
    let s, v;
    if (id === 'market') {            // 商店等级（含枢纽保底）→ 阶；第 5 阶另需 产业 + 町 ≥ 1500
      v = ctx.shopTier * 1000 + ctx.c.industry + ctx.c.town;
      const tt = [2000, 3000, 4000, 5500];
      s = count(v, tt);
      if (prev !== undefined && prev > s && prev > 0 && v >= DOWN * tt[prev - 1]) s = prev;
      return Math.min(4, s);
    }
    v = b.drv(ctx);
    s = count(v, t);
    if (prev !== undefined && prev > s && prev > 0 && v >= DOWN * t[prev - 1]) s = prev;
    if (b.bonus) s += b.bonus(ctx);
    return Math.min(4, s);
  }
  function stages(ctx, prev) {
    const o = {};
    for (const b of BUILDINGS) {
      let p = prev ? prev[b.id] : undefined;
      // 回落滞后比较的是「加成之前」的阶
      if (p !== undefined && p >= 0 && b.bonus) p = Math.max(0, p - b.bonus(ctx));
      o[b.id] = stageOf(b.id, ctx, p);
    }
    return o;
  }
  function cityLevel(st) { let s = 0; for (const k of CORE) s += Math.max(0, st[k]); return Math.min(4, Math.floor(s / CORE.length + 0.5)); }

  const fmtNum = (v, kind) => (kind === 'wan' ? (Math.round(v / 1000) / 10) + ' 万' : kind === 'one' ? (Math.round(v * 10) / 10).toString() : String(Math.round(v)));
  // 信息签：驱动数值与到下一阶的进度
  function progress(id, ctx, stage) {
    const b = BY_ID[id];
    if (!b || stage < 0) return null;
    const t = b.t().slice();
    let v = b.drv(ctx);
    const bonus = b.bonus ? b.bonus(ctx) : 0;
    const base = Math.max(0, stage - bonus);
    const next = base < t.length && stage < 4 ? t[base] : null;
    const prevT = base > 0 ? t[Math.min(base, t.length) - 1] : 0;
    const pct = next === null ? 1 : Math.max(0, Math.min(1, (v - prevT) / Math.max(1e-6, next - prevT)));
    const F = b.fmt;
    return {
      label: b.label, value: v, text: b.label + ' ' + fmtNum(v, F), next, nextText: next === null ? null : fmtNum(next, F),
      pct, near: next !== null && v >= NEAR * next && v < next, bonus,
    };
  }

  // 各阶的数量（CITY-VIEW §4.1、§6.3、§8）
  const COUNTS = {
    desktop: { houses: [10, 16, 24, 34, 46], tiles: [10, 16, 24, 32, 40], crowd: [10, 18, 28, 40, 56], soldiers: 24, officers: 8, trees: 30 },
    phone: { houses: [8, 12, 16, 22, 28], tiles: [8, 12, 16, 22, 28], crowd: [6, 10, 14, 18, 24], soldiers: 12, officers: 4, trees: 18 },
  };
  const counts = tier => COUNTS[tier === 'phone' ? 'phone' : 'desktop'];

  // ------------------------------------------------------------------ 布局模板 --
  const PLOT = 80, SPREAD = 1.3, LOT = 5, TILE = 8, SHORE = 70;
  // 槽位 [cx, cz, w, d, rot]：中心、沿 x 的宽、沿 z 的深、朝向（度；0 = 朝南，90 = 朝东）。在 120 m 的地块上写成，摆放时中心 ×1.3。
  const TEMPLATES = {
    hua: {
      walls: { shape: 'square', rx: 34, rz: 34, gates: ['S'] }, street: [[0, -34], [0, 8]], streetW: 6,
      slots: { palace: [0, 18, 24, 16, 0], treasury: [-15, 27, 8, 6, 0], temple: [-26, 18, 8, 10, 90], academy: [24, 20, 10, 10, 0],
        market: [18, 0, 18, 14, 0], shop: [24, -11, 8, 6, 0], granary: [-20, 0, 14, 10, 0], workshop: [-20, -22, 12, 10, 0],
        barracks: [20, -22, 14, 10, 0], tavern: [-7, -26, 6, 6, 90] },
      out: { drill: [40, -46, 26, 16, 0], stables: [-42, -46, 18, 10, 0], landmark: [-50, 50, 16, 16, 0], cottage: [48, 50, 8, 8, 200] },
      res: [[-31, 8, -9, 14], [9, 8, 31, 12], [-31, -14, -8, -6], [8, -14, 31, -6], [-5, 10, 5, 26], [-31, 25, -21, 31], [9, 26, 31, 31], [-31, -32, -12, -29]],
      water: 'N', fieldRing: [38, 58],
    },
    han3: {
      walls: { shape: 'hill', rx: 33, rz: 30, gates: ['S', 'E'] }, street: [[0, -30], [0, 4]], streetW: 5,
      slots: { palace: [0, 16, 20, 12, 0], treasury: [-14, 22, 6, 6, 0], temple: [16, 18, 10, 8, 0], academy: [-20, 10, 8, 8, 90],
        market: [-16, -6, 14, 10, 0], shop: [-24, -16, 6, 6, 0], granary: [18, -2, 12, 8, 0], workshop: [20, -16, 10, 8, 0],
        barracks: [8, -20, 12, 8, 0], tavern: [-7, -20, 6, 6, 90] },
      out: { drill: [-40, -44, 22, 14, 0], stables: [42, -42, 14, 10, 0], landmark: [50, 50, 16, 16, 0], cottage: [-48, 48, 8, 8, 160] },
      res: [[-30, 0, -8, 6], [6, 6, 30, 10], [-28, -27, -10, -12], [5, -28, 28, -26], [-6, 8, 6, 24], [24, -12, 30, 6]],
      water: 'S', fieldRing: [36, 58],
    },
    wa: {
      walls: { shape: 'moat', rx: 36, rz: 30, gates: ['S', 'W'] }, street: [[0, -30], [0, 6]], streetW: 5,
      slots: { palace: [0, 16, 18, 12, 0], treasury: [-14, 20, 6, 6, 0], temple: [14, 20, 8, 8, 0], academy: [22, 8, 6, 6, 0],
        market: [-18, -6, 14, 10, 0], shop: [-26, -16, 6, 6, 0], granary: [-20, 8, 12, 8, 0], workshop: [20, -14, 10, 8, 0],
        barracks: [12, -22, 10, 8, 0], tavern: [-8, -20, 6, 6, 90] },
      out: { drill: [42, -44, 20, 14, 0], stables: [-44, -44, 16, 10, 0], landmark: [-50, 50, 14, 14, 0], cottage: [48, 48, 8, 8, 200] },
      res: [[-32, -4, -26, 4], [5, 6, 30, 12], [-30, -24, -12, -12], [28, -10, 34, 6], [-6, 6, 6, 22], [4, -28, 30, -24]],
      water: 'S', fieldRing: [40, 58],
    },
    steppe: {
      walls: { shape: 'wagon', rx: 30, rz: 30, gates: ['S', 'N'] }, street: [[0, -30], [0, -8]], streetW: 6,
      slots: { palace: [0, 0, 16, 16, 0], treasury: [10, 10, 6, 6, 0], temple: [0, 20, 8, 8, 0], academy: [-12, 12, 6, 6, 0],
        market: [16, -14, 12, 10, 0], shop: [24, -4, 6, 6, 0], granary: [-18, -6, 10, 8, 0], workshop: [-16, -18, 8, 8, 0],
        barracks: [18, 8, 10, 8, 0], tavern: [-8, -22, 6, 6, 90] },
      out: { drill: [40, 40, 24, 16, 0], stables: [-40, 40, 24, 16, 0], landmark: [50, -50, 14, 14, 0], cottage: [-48, -48, 8, 8, 30] },
      res: [[-26, -2, -10, 20], [6, 14, 26, 26], [-26, -26, -12, -12], [4, -28, 14, -20], [-6, 10, -2, 26], [24, 14, 28, 20]],
      water: 'E', fieldRing: [34, 58],
    },
    oasis: {
      walls: { shape: 'square', rx: 32, rz: 30, gates: ['S', 'E'] }, street: [[0, -30], [0, 0], [32, 0]], streetW: 5,
      slots: { palace: [-18, 18, 18, 14, 0], treasury: [-26, 6, 6, 6, 0], temple: [16, 18, 10, 10, 0], academy: [4, 22, 8, 8, 0],
        market: [16, -8, 16, 10, 0], shop: [26, -18, 6, 6, 0], granary: [-18, -6, 12, 8, 0], workshop: [-18, -20, 10, 8, 0],
        barracks: [12, -22, 12, 8, 0], tavern: [-6, -22, 6, 6, 90] },
      out: { drill: [42, -44, 22, 14, 0], stables: [-42, -44, 16, 10, 0], landmark: [50, 50, 14, 14, 0], cottage: [-48, 48, 8, 8, 160] },
      res: [[-6, 6, 10, 14], [20, 4, 30, 10], [-29, -28, -24, -12], [-4, -28, 6, -6], [-29, 26, -10, 28], [4, 4, 10, 14]],
      water: 'W', fieldRing: [36, 58],
    },
    indic: {
      walls: { shape: 'grid', rx: 34, rz: 32, gates: ['S', 'N'] }, street: [[0, -32], [0, 32]], streetW: 7,
      slots: { palace: [-18, 18, 20, 14, 0], treasury: [-26, 6, 6, 6, 0], temple: [18, 18, 14, 14, 0], academy: [18, 4, 10, 8, 0],
        market: [-16, -4, 16, 10, 0], shop: [-24, -14, 6, 6, 0], granary: [18, -8, 12, 8, 0], workshop: [-18, -22, 12, 8, 0],
        barracks: [18, -22, 12, 8, 0], tavern: [-8, -14, 6, 6, 90] },
      out: { drill: [42, -46, 22, 14, 0], stables: [-42, -46, 18, 12, 0], landmark: [50, 50, 16, 16, 0], cottage: [-48, 48, 8, 8, 160] },
      res: [[-31, 26, -6, 30], [5, 26, 31, 30], [5, -16, 12, 12], [-31, -30, -5, -27], [5, -30, 31, -28], [-31, 4, -5, 10]],
      water: 'E', fieldRing: [38, 58],
    },
    persia: {
      walls: { shape: 'round', rx: 34, rz: 34, gates: ['S', 'E', 'W'] }, street: [[0, -34], [0, -8]], streetW: 6,
      slots: { palace: [0, 4, 18, 16, 0], treasury: [-12, 14, 6, 6, 0], temple: [14, 14, 10, 10, 0], academy: [0, 22, 10, 6, 0],
        market: [-18, -10, 14, 10, 30], shop: [-26, -2, 6, 6, 0], granary: [20, -8, 12, 8, -30], workshop: [-14, -24, 10, 8, 20],
        barracks: [16, -22, 12, 8, -20], tavern: [-6, -18, 6, 6, 90] },
      out: { drill: [42, -44, 22, 14, 0], stables: [-42, -44, 18, 12, 0], landmark: [50, 50, 14, 14, 0], cottage: [-48, 48, 8, 8, 160] },
      res: [[-28, 4, -10, 20], [10, 22, 24, 26], [6, -10, 10, 2], [-24, -30, -6, -28], [-2, -30, 8, -24], [22, 4, 30, 6], [-8, 22, -4, 28]],
      water: 'S', fieldRing: [38, 58],
    },
    arabia: {
      walls: { shape: 'oval', rx: 36, rz: 30, gates: ['S', 'W', 'E'] }, street: [[0, -30], [0, 22]], streetW: 7,
      slots: { palace: [-18, 14, 16, 12, 0], treasury: [-26, 2, 6, 6, 0], temple: [12, 20, 14, 12, 0], academy: [-6, 22, 6, 6, 0],
        market: [18, 2, 14, 12, 0], shop: [26, -10, 6, 6, 0], granary: [-18, -4, 12, 8, 0], workshop: [-16, -18, 10, 8, 0],
        barracks: [16, -18, 12, 8, 0], tavern: [-8, -24, 6, 6, 90] },
      out: { drill: [42, -44, 22, 14, 0], stables: [-42, -44, 18, 12, 0], landmark: [50, 50, 14, 14, 0], cottage: [-48, 48, 8, 8, 160] },
      res: [[-32, -12, -24, 8], [5, -10, 10, 14], [-6, -28, -2, 12], [22, -28, 30, -24], [28, -4, 34, 10], [-26, 22, -12, 26]],
      water: 'W', fieldRing: [40, 58],
    },
    nile: {
      walls: { shape: 'square', rx: 32, rz: 28, gates: ['W', 'S'] }, street: [[-32, 0], [8, 0]], streetW: 6,
      slots: { palace: [-14, 16, 18, 12, 0], treasury: [-26, 18, 6, 6, 0], temple: [20, 0, 14, 18, 270], academy: [4, 18, 8, 8, 0],
        market: [-14, -12, 14, 10, 0], shop: [-24, -20, 6, 6, 0], granary: [4, -16, 10, 8, 0], workshop: [18, -18, 12, 8, 0],
        barracks: [8, 22, 8, 6, 0], tavern: [-4, -8, 6, 6, 0] },
      out: { drill: [42, -44, 22, 14, 0], stables: [-42, -44, 18, 12, 0], landmark: [50, 50, 16, 16, 0], cottage: [-48, 48, 8, 8, 160] },
      res: [[-30, 4, -6, 9], [-2, 4, 12, 12], [-30, -26, -6, -20], [-4, -26, 10, -22], [10, -10, 14, 10], [14, 22, 30, 26]],
      water: 'N', fieldRing: [36, 58],
    },
    roman: {
      walls: { shape: 'square', rx: 34, rz: 34, gates: ['S', 'N', 'E', 'W'] }, street: [[0, -34], [0, 34]], street2: [[-34, 0], [34, 0]], streetW: 6,
      slots: { palace: [-14, 12, 18, 14, 0], treasury: [-26, 22, 6, 6, 0], temple: [14, 14, 12, 14, 0], academy: [24, 26, 8, 6, 0],
        market: [14, -12, 14, 12, 0], shop: [26, -6, 6, 6, 0], granary: [-16, -12, 14, 10, 0], workshop: [-24, -26, 10, 8, 0],
        barracks: [20, -26, 12, 8, 0], tavern: [-8, -26, 6, 6, 90] },
      out: { drill: [42, -46, 24, 14, 0], stables: [-42, -46, 18, 12, 0], landmark: [50, 50, 16, 16, 0], cottage: [-48, 48, 8, 8, 160] },
      res: [[-31, 22, -18, 31], [-12, 21, -4, 31], [4, 23, 18, 31], [26, 4, 31, 18], [-31, 4, -25, 18], [-31, -20, -26, -6], [4, -20, 7, -5], [-14, -31, -12, -24], [9, -31, 13, -22]],
      water: 'S', fieldRing: [38, 58],
    },
    north: {
      walls: { shape: 'hill', rx: 34, rz: 28, gates: ['S', 'E'] }, street: [[0, -28], [0, 4]], streetW: 5,
      slots: { palace: [0, 14, 18, 10, 0], treasury: [-12, 20, 6, 6, 0], temple: [20, 14, 10, 10, 0], academy: [-22, 10, 6, 6, 0],
        market: [-14, -6, 14, 10, 0], shop: [-24, -14, 6, 6, 0], granary: [16, -2, 10, 8, 0], workshop: [18, -14, 10, 8, 0],
        barracks: [6, -20, 10, 8, 0], tavern: [-8, -18, 6, 6, 90] },
      out: { drill: [42, -44, 22, 14, 0], stables: [-42, -44, 18, 12, 0], landmark: [50, 50, 14, 14, 0], cottage: [-48, 48, 8, 8, 160] },
      res: [[-30, 0, -8, 6], [4, 4, 30, 8], [-28, -24, -12, -12], [10, -26, 28, -20], [-6, 6, 6, 20], [26, -12, 32, 4]],
      water: 'W', fieldRing: [36, 58],
    },
    nanhai: {
      walls: { shape: 'canal', rx: 34, rz: 32, gates: ['S', 'E'] }, street: [[0, -32], [0, 8]], streetW: 6,
      slots: { palace: [-16, 18, 18, 12, 0], treasury: [-26, 6, 6, 6, 0], temple: [14, 18, 14, 14, 0], academy: [0, 24, 6, 6, 0],
        market: [16, -4, 14, 10, 0], shop: [26, -14, 6, 6, 0], granary: [-18, -2, 12, 8, 0], workshop: [-18, -18, 10, 8, 0],
        barracks: [14, -22, 12, 8, 0], tavern: [-8, -22, 6, 6, 90] },
      out: { drill: [42, -44, 22, 14, 0], stables: [-42, -44, 20, 14, 0], landmark: [50, 50, 14, 14, 0], cottage: [-48, 48, 8, 8, 160] },
      res: [[-31, 4, -8, 10], [6, 4, 31, 8], [-30, -30, -12, -24], [4, -30, 30, -28], [-6, 10, 6, 20], [24, -10, 31, 2], [-31, 26, -24, 30]],
      water: 'S', fieldRing: [38, 58],
    },
  };

  // ------------------------------------------------------------------ 几何 --
  const rectOf = s => ({ x0: s[0] - s[2] / 2, x1: s[0] + s[2] / 2, z0: s[1] - s[3] / 2, z1: s[1] + s[3] / 2 });
  function rotRect(r, deg) {   // 旋转后的轴对齐包围
    if (!deg || deg % 180 === 0) return r;
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, w = r.x1 - r.x0, d = r.z1 - r.z0;
    if (deg % 90 === 0) return { x0: cx - d / 2, x1: cx + d / 2, z0: cz - w / 2, z1: cz + w / 2 };
    const a = Math.abs(deg) * Math.PI / 180, W = Math.abs(w * Math.cos(a)) + Math.abs(d * Math.sin(a)), D = Math.abs(w * Math.sin(a)) + Math.abs(d * Math.cos(a));
    return { x0: cx - W / 2, x1: cx + W / 2, z0: cz - D / 2, z1: cz + D / 2 };
  }
  const hit = (a, b, pad) => a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.z0 < b.z1 + pad && a.z1 > b.z0 - pad;
  const isRect = shape => shape === 'square' || shape === 'grid' || shape === 'canal';
  function insideWalls(walls, x, z, margin) {
    const rx = walls.rx - margin, rz = walls.rz - margin;
    if (isRect(walls.shape)) return Math.abs(x) <= rx && Math.abs(z) <= rz;
    return (x * x) / (rx * rx) + (z * z) / (rz * rz) <= 1;
  }
  function streetRects(T) {
    const out = [];
    for (const line of [T.street, T.street2]) {
      if (!line) continue;
      for (let i = 0; i + 1 < line.length; i++) {
        const a = line[i], b = line[i + 1], h = T.streetW / 2;
        out.push({ x0: Math.min(a[0], b[0]) - h, x1: Math.max(a[0], b[0]) + h, z0: Math.min(a[1], b[1]) - h, z1: Math.max(a[1], b[1]) + h });
      }
    }
    return out;
  }
  // 屋基：墙内所有空地上的 5 m 格（不压建筑与街道、离墙 3 m）；先填偏好的居住区，再按离主街的远近——城从主街向外长
  function lots(T, placed) {
    const blocked = (placed || Object.keys(T.slots).map(k => rotRect(rectOf(T.slots[k]), T.slots[k][4]))).concat(streetRects(T));
    const out = [];
    const R = Math.max(T.walls.rx, T.walls.rz);
    for (let x = -R + LOT / 2; x <= R - LOT / 2 + 1e-6; x += LOT) {
      for (let z = -R + LOT / 2; z <= R - LOT / 2 + 1e-6; z += LOT) {
        const r = { x0: x - 2, x1: x + 2, z0: z - 2, z1: z + 2 };
        if (![[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1]].every(p => insideWalls(T.walls, p[0], p[1], 3))) continue;
        if (blocked.some(bb => hit(r, bb, 0.5))) continue;
        out.push([x, z]);
      }
    }
    const inRes = p => (T.res || []).some(r => p[0] >= r[0] && p[0] <= r[2] && p[1] >= r[1] && p[1] <= r[3]);
    const st = T.street[0];
    const key = p => (inRes(p) ? 0 : 1000) + Math.abs(p[0] - st[0]) + Math.abs(p[1]) * 0.6;
    out.sort((a, b) => key(a) - key(b) || a[0] - b[0] || a[1] - b[1]);
    return out;
  }
  // 田块：城墙与地块边缘之间的 8 m 格（不压城外建筑与出城的路）；从水的一侧开始开垦
  function tiles(T, placedOut) {
    const blocked = placedOut || Object.keys(T.out).map(k => rotRect(rectOf(T.out[k]), T.out[k][4]));
    const r0 = T.fieldRing[0], r1 = T.fieldRing[1];
    const gateS = T.walls.gates;
    const out = [];
    for (let x = -PLOT + TILE / 2; x <= PLOT - TILE / 2; x += TILE) {
      for (let z = -PLOT + TILE / 2; z <= PLOT - TILE / 2; z += TILE) {
        const cheb = Math.max(Math.abs(x), Math.abs(z));
        if (cheb < r0 || cheb > r1) continue;
        const r = { x0: x - TILE / 2 + 0.5, x1: x + TILE / 2 - 0.5, z0: z - TILE / 2 + 0.5, z1: z + TILE / 2 - 0.5 };
        if (blocked.some(b => hit(r, b, 0))) continue;
        if (gateS.indexOf('S') >= 0 && z < 0 && Math.abs(x) < 6) continue;
        if (gateS.indexOf('N') >= 0 && z > 0 && Math.abs(x) < 6) continue;
        if (gateS.indexOf('E') >= 0 && x > 0 && Math.abs(z) < 6) continue;
        if (gateS.indexOf('W') >= 0 && x < 0 && Math.abs(z) < 6) continue;
        out.push([x, z]);
      }
    }
    const w = SIDE_VEC[T.water] || [0, 1];
    out.sort((a, b) => (b[0] * w[0] + b[1] * w[1]) - (a[0] * w[0] + a[1] * w[1]) || a[0] - b[0] || a[1] - b[1]);
    return out;
  }
  const SPREAD_CACHE = {};
  function spread(fam) {
    if (SPREAD_CACHE[fam]) return SPREAD_CACHE[fam];
    const T0 = TEMPLATES[fam] || TEMPLATES.hua, k = SPREAD, pt = p => [p[0] * k, p[1] * k];
    const sl = o => { const r = {}; for (const id of Object.keys(o)) { const s = o[id]; r[id] = [s[0] * k, s[1] * k, s[2], s[3], s[4]]; } return r; };
    const T = {
      walls: { shape: T0.walls.shape, rx: T0.walls.rx * k, rz: T0.walls.rz * k, gates: T0.walls.gates.slice() },
      street: T0.street.map(pt), street2: T0.street2 ? T0.street2.map(pt) : null, streetW: T0.streetW,
      slots: sl(T0.slots), out: sl(T0.out), res: (T0.res || []).map(r => r.map(v => v * k)), fieldRing: T0.fieldRing.map(v => v * k), water: T0.water,
    };
    SPREAD_CACHE[fam] = T;
    return T;
  }
  // 摆放：每个槽位放在偏好的中心，或 1 m 螺旋上最近的空位（≤ 24 m）。城内的留在墙内 2 m、不压街；城外的在墙外、地块内；建筑之间留 1.5 m。
  const RESOLVE_CACHE = {};
  function resolve(fam) {
    if (RESOLVE_CACHE[fam]) return RESOLVE_CACHE[fam];
    const T = spread(fam);
    const placed = [], placedOut = [], res = { slots: {}, out: {}, unplaced: null };
    const streets = streetRects(T);
    const ok = (r, where) => {
      if (r.x0 < -PLOT + 1 || r.x1 > PLOT - 1 || r.z0 < -PLOT + 1 || r.z1 > PLOT - 1) return false;
      const corners = [[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1]];
      if (where === 'in') { if (!corners.every(p => insideWalls(T.walls, p[0], p[1], 2))) return false; if (streets.some(st => hit(r, st, 0.5))) return false; }
      else if (corners.some(p => insideWalls(T.walls, p[0], p[1], -6))) return false;
      return !placed.some(q => hit(r, q, 1.5));
    };
    for (const where of ['in', 'out']) {
      const src = where === 'in' ? T.slots : T.out;
      for (const id of Object.keys(src)) {
        const s = src[id];
        let best = null;
        for (let rad = 0; rad <= 24 && !best; rad++) {
          const steps = rad === 0 ? 1 : 8 * rad;
          for (let k = 0; k < steps && !best; k++) {
            const t = (k / steps) * Math.PI * 2;
            const c = [s[0] + Math.round(Math.cos(t) * rad), s[1] + Math.round(Math.sin(t) * rad), s[2], s[3], s[4]];
            if (ok(rotRect(rectOf(c), c[4]), where)) best = c;
          }
        }
        if (!best) { best = s; res.unplaced = (res.unplaced || []).concat(id); }
        res[where === 'in' ? 'slots' : 'out'][id] = best;
        const rr = rotRect(rectOf(best), best[4]);
        placed.push(rr);
        if (where === 'out') placedOut.push(rr);
      }
    }
    res.placedRects = placed;
    res.placedOut = placedOut;
    res.T = { walls: T.walls, street: T.street, street2: T.street2, streetW: T.streetW, slots: res.slots, out: res.out, res: T.res, fieldRing: T.fieldRing, water: T.water };
    res.lots = lots(res.T, placed);
    res.tiles = tiles(res.T, placedOut);
    RESOLVE_CACHE[fam] = res;
    return res;
  }

  const turnsTo = (from, to) => (to ? (SIDES.indexOf(to) - SIDES.indexOf(from) + 4) % 4 : 0);
  function rotPoint(p, q) { let x = p[0], z = p[1]; for (let i = 0; i < q; i++) { const t = x; x = z; z = -t; } return [x, z]; }   // 俯视顺时针 90°：北 → 东
  const round2 = v => Math.round(v * 100) / 100;

  /**
   * 一座城的布局。o: { key, waterSide: 'N' | 'E' | 'S' | 'W' | null, coastal, river, landmark }。
   * 模板按 90° 一步旋转，让模板的临水一侧朝向真正的水；没有水的内陆城按城键的哈希左右镜像。
   */
  function layout(family, o) {
    o = o || {};
    const fam = TEMPLATES[family] ? family : 'hua';
    const Rz = resolve(fam), T = Rz.T;
    const hasWater = !!(o.coastal || o.river);
    const side = hasWater ? (o.waterSide || T.water) : null;
    const q = hasWater ? turnsTo(T.water, side) : 0;
    const mirror = !hasWater && (hash(o.key || '') & 1) === 1;
    const tr = p => { const r = rotPoint(p, q); if (mirror) r[0] = -r[0]; return [round2(r[0]), round2(r[1])]; };
    // 朝向：0 = 朝南（0, −1），90 = 朝东（1, 0）；随模板一起转、镜像
    const trRot = deg => { const a = deg * Math.PI / 180; const f = rotPoint([Math.sin(a), -Math.cos(a)], q); if (mirror) f[0] = -f[0]; let r = Math.round(Math.atan2(f[0], -f[1]) * 180 / Math.PI); if (r < 0) r += 360; return r % 360; };
    const wv = side ? SIDE_VEC[side] : null;
    // w / d 是建筑自己的面宽与进深（不随朝向变）；占地的轴对齐范围用 aabb(b)
    const place = (id, s, inside) => {
      const p = tr([s[0], s[1]]);
      const b = { id, x: p[0], z: p[1], w: s[2], d: s[3], rot: trRot(s[4]), inside: !!inside };
      // 城外的建筑不下水：靠水一侧的外缘不超过岸线
      if (!inside && wv) {
        const rr = aabb(b);
        const far = wv[0] ? (wv[0] > 0 ? rr.x1 : -rr.x0) : (wv[1] > 0 ? rr.z1 : -rr.z0);
        const over = far - (SHORE - 2);
        if (over > 0) { b.x = round2(b.x - wv[0] * over); b.z = round2(b.z - wv[1] * over); }
      }
      return b;
    };
    const gates = T.walls.gates.map(g => {
      const v = SIDE_VEC[g], p = tr([v[0] * T.walls.rx, v[1] * T.walls.rz]);
      const s2 = Math.abs(p[0]) > Math.abs(p[1]) ? (p[0] > 0 ? 'E' : 'W') : (p[1] > 0 ? 'N' : 'S');
      return { side: s2, x: p[0], z: p[1] };
    });
    const out = {
      family: fam, turns: q, mirror, waterSide: side, water: hasWater ? (o.coastal ? 'sea' : 'river') : null,
      walls: { shape: T.walls.shape, rx: q % 2 ? T.walls.rz : T.walls.rx, rz: q % 2 ? T.walls.rx : T.walls.rz, gates },
      streets: [T.street, T.street2].filter(Boolean).map(l => l.map(tr)), streetW: T.streetW,
      fieldRing: T.fieldRing.slice(), shore: SHORE, plot: PLOT, buildings: [],
    };
    for (const id of Object.keys(T.slots)) out.buildings.push(place(id, T.slots[id], true));
    for (const id of Object.keys(T.out)) { if (id === 'cottage') continue; if (id === 'landmark' && !o.landmark) continue; out.buildings.push(place(id, T.out[id], false)); }
    out.landmarkSlot = place('landmark', T.out.landmark, false);
    out.cottage = place('cottage', T.out.cottage, false);
    if (hasWater) {
      out.buildings.push({ id: 'harbour', x: wv[0] * (PLOT - 6), z: wv[1] * (PLOT - 6), w: 30, d: 10, rot: trRot0(side), inside: false });
    }
    out.lots = Rz.lots.map(tr);
    // 靠水一侧最外一排田让给岸与水；城外建筑挪动之后压到的田块也去掉
    const outRects = out.buildings.filter(b => !b.inside).concat([out.landmarkSlot]).map(aabb);
    out.tiles = Rz.tiles.map(tr).filter(p => {
      if (wv && p[0] * wv[0] + p[1] * wv[1] > SHORE - 2 - TILE / 2) return false;
      if (!wv) return true;
      const r = { x0: p[0] - 3.5, x1: p[0] + 3.5, z0: p[1] - 3.5, z1: p[1] + 3.5 };
      return !outRects.some(b => hit(r, b, 0));
    });
    return out;
  }
  // 建筑占地的轴对齐范围
  function aabb(b) { return rotRect({ x0: b.x - b.w / 2, x1: b.x + b.w / 2, z0: b.z - b.d / 2, z1: b.z + b.d / 2 }, b.rot); }
  // 港的正面朝向城（背水）
  function trRot0(side) { return { N: 0, S: 180, E: 270, W: 90 }[side] || 0; }

  // ------------------------------------------------------------------ 地标、营建 --
  const LANDMARKS = {
    luoyang: { id: 'baimasi', name: '白马寺' }, changan: { id: 'weiyang', name: '未央宫' }, chengdu: { id: 'jinguan', name: '锦官城' }, wan: { id: 'tieguan', name: '南阳铁官' },
    guonei: { id: 'tombs', name: '积石冢' }, yamatai: { id: 'ritual', name: '大祭殿' }, geumgwan: { id: 'ingots', name: '铁铤之市' }, yutian: { id: 'jade', name: '玉河' },
    dayuan: { id: 'horses', name: '天马苑' }, purushapura: { id: 'kanishka', name: '迦腻色伽大塔' }, taxila: { id: 'dharmarajika', name: '法王塔' },
    pataliputra: { id: 'palisade', name: '木城' }, anuradhapura: { id: 'dagoba', name: '大塔与水库' }, muziris: { id: 'ships', name: '罗马商船' },
    ctesiphon: { id: 'iwan', name: '安息王宫' }, nisa: { id: 'nisa', name: '尼萨方殿' }, hatra: { id: 'hatra', name: '大神殿' }, palmyra: { id: 'bel', name: '贝勒神殿' },
    marib: { id: 'dam', name: '马里卜大坝' }, aksum: { id: 'stelae', name: '石碑林' }, meroe: { id: 'pyramids', name: '王陵金字塔' },
    roma: { id: 'colosseum', name: '斗兽场' }, alexandria: { id: 'pharos', name: '法罗斯灯塔' }, ephesus: { id: 'celsus', name: '塞尔苏斯图书馆' },
    carthago: { id: 'baths', name: '安东尼浴场' }, londinium: { id: 'forum', name: '会堂广场' }, antioch: { id: 'colonnade', name: '列柱大街' },
    caledonia: { id: 'broch', name: '石塔' }, tara: { id: 'tara', name: '王丘' },
  };
  // 营建的十三个项目各自依附的建筑（'gate' = 城门外，'field' = 田野，'landmark' = 地标位）
  const PROJECT_ANCHOR = {
    irrigation: 'farms', tuntian: 'drill', market: 'market', roads: 'gate', academy: 'academy', drill: 'drill', walls: 'walls', temple: 'temple',
    granary: 'granary', forge: 'workshop', harbour: 'harbour', beacons: 'field', wonder: 'landmark',
  };

  // 一座城的全部静态信息（视图从这里取）
  function cityPlan(g, c, opts) {
    opts = opts || {};
    const ctx = ctxFor(g, c, opts);
    const lm = LANDMARKS[c.key] || null;
    const lay = layout(ctx.family, { key: c.key, waterSide: ctx.waterSide, coastal: ctx.coastal, river: ctx.river, landmark: !!lm || ctx.projects.indexOf('wonder') >= 0 || ctx.building === 'wonder' });
    return { family: ctx.family, skin: ctx.skin, ctx, layout: lay, landmark: lm, capital: ctx.rulerHere, projects: ctx.projects, building: ctx.building };
  }

  SG.CityLayout = {
    FAMILY, FAMILIES, FAMILY_ZH, SKIN_ZH, CITY_FAMILY, familyOf, skinOf,
    BUILDINGS, BY_ID, ORDER, CORE, LEVEL_NAMES, NAMES, nameOf, stageName, cmdsOf,
    hubTier, shopTier, ctxFor, stageOf, stages, cityLevel, progress, counts, COUNTS, DOWN, NEAR,
    TEMPLATES, PLOT, LOT, TILE, SHORE, SIDES, SIDE_VEC, spread, resolve, lots, tiles, layout, insideWalls, isRect, rotRect, rectOf, hit, streetRects,
    waterOf, hash, aabb, LANDMARKS, PROJECT_ANCHOR, cityPlan,
  };
})();
