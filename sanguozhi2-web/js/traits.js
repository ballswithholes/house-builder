'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 第七版 · 特技（每名武将一到两项，终身不变）
   特技由剧本里的原始能力（不随成长变）、文化与势力推出，名将另有手定；纯查表，不存档、不耗随机数。
   效果全部经 SG.Mods 的提供者接进原有公式（js/econ.js、js/battle-math.js、js/battle-model.js），
   电脑走同一套公式，所以内政、战斗、自动结算都会自然用上；另在几处挑人的地方看特技（strategy-ai.js）。

   SG.Traits.enabled（缺省 true；关掉 = 所有提供者返回 0，界面不显示）
   SG.Traits.DEFS[id] = { id, cat: 'dom' | 'mil', icon, desc, fx: { 键: 值 } }
   SG.Traits.of(gen | 姓名) → [id…]（一到两项）   has(gen, id)   val(gen, key) → 数值之和
   SG.Traits.cityVal(c, key) → 太守（loyAura、pop）或在城武将的最大值（cityDef）
   SG.Traits.atk(u, model) / def(u, model) → 战场上的条件加成（小数）
   SG.Traits.chips(gen) → 名片、人物页用的小牌 HTML   line(gen) → 纯文字   stats() → 分布（测试用）
   效果键：dev:land dev:industry dev:town income harvest recruit train search hire dip discord persuade
           loyAura pop cityDef · atk def move tac tacHit fire morale crit duel auto（自动结算战力）
   ========================================================================== */
(function () {
  const SG = window.SG;
  const Traits = { enabled: true };
  const on = () => Traits.enabled !== false;

  // ---- 特技表 ----
  const T = (id, cat, desc, fx) => ({ id, cat, desc, fx });
  const DEFS = {
    屯田: T('屯田', 'dom', '开发农业 +25%；任太守时收获 +8%', { 'dev:land': 0.25, harvest: 0.08 }),
    商才: T('商才', 'dom', '开发商业、城市 +20%；任太守时税收 +8%', { 'dev:industry': 0.20, 'dev:town': 0.20, income: 0.08 }),
    筑城: T('筑城', 'dom', '驻在城中时城防 +8', { cityDef: 8 }),
    仁政: T('仁政', 'dom', '任太守时城中武将忠诚每月 +1、人口增长 +15%', { loyAura: 1, pop: 0.15 }),
    征募: T('征募', 'dom', '征兵每金得兵 +20%', { recruit: 0.20 }),
    练兵: T('练兵', 'dom', '训练 +4', { train: 4 }),
    寻访: T('寻访', 'dom', '搜索人才、宝物的成功率 +12%', { search: 0.12 }),
    辩才: T('辩才', 'dom', '登用成功率 +10%、出使结盟 +8%', { hire: 0.10, dip: 0.08 }),
    诡计: T('诡计', 'dom', '离间 +12%、劝降 +8%', { discord: 0.12, persuade: 0.08 }),
    勇猛: T('勇猛', 'mil', '攻击 +10%', { atk: 0.10, auto: 0.08 }),
    铁壁: T('铁壁', 'mil', '防御 +12%', { def: 0.12, auto: 0.06 }),
    神速: T('神速', 'mil', '机动 +1', { move: 1, auto: 0.03 }),
    鬼谋: T('鬼谋', 'mil', '计策伤害 +15%、成功率 +6%', { tac: 0.15, tacHit: 0.06, auto: 0.05 }),
    火攻: T('火攻', 'mil', '火计伤害 +30%', { fire: 0.30, auto: 0.04 }),
    鼓舞: T('鼓舞', 'mil', '出阵士气 +12', { morale: 12, auto: 0.04 }),
    统率: T('统率', 'mil', '两格内友军攻防 +5%（不含自己，不叠加）', { aura: 0.05, auto: 0.06 }),
    斗将: T('斗将', 'mil', '单挑时武力 +6、伤害 +3%', { duel: 6, duelDmg: 3, auto: 0.02 }),
    水战: T('水战', 'mil', '在河上或河边时攻防 +20%', { water: 0.20, auto: 0.03 }),
    山战: T('山战', 'mil', '在林地、山丘、山地时攻防 +15%，阵形不受地形所限', { hill: 0.15, auto: 0.04 }),
    突击: T('突击', 'mil', '会心率 +4%', { crit: 0.04, auto: 0.04 }),
    威名: T('威名', 'mil', '相邻敌军攻击 −8%', { awe: 0.08, auto: 0.05 }),
    不屈: T('不屈', 'mil', '兵力不足出阵三成半时防御 +25%', { last: 0.25, auto: 0.03 }),
  };
  const IDS = Object.keys(DEFS);
  const ICON = {
    屯田: '禾', 商才: '钱', 筑城: '城', 仁政: '仁', 征募: '募', 练兵: '练', 寻访: '访', 辩才: '辩', 诡计: '诡',
    勇猛: '勇', 铁壁: '壁', 神速: '速', 鬼谋: '谋', 火攻: '火', 鼓舞: '鼓', 统率: '统', 斗将: '斗', 水战: '水', 山战: '山',
    突击: '突', 威名: '威', 不屈: '屈',
  };
  for (const id of IDS) DEFS[id].icon = ICON[id];

  // ---- 名将手定（演义与史书里最有名的一面）----
  const HAND = {
    吕布: ['勇猛', '斗将'], 诸葛亮: ['鬼谋', '火攻'], 张飞: ['勇猛', '威名'], 司马懿: ['鬼谋', '屯田'], 关羽: ['威名', '水战'],
    马超: ['神速', '突击'], 荀彧: ['寻访', '仁政'], 郭嘉: ['鬼谋', '诡计'], 贾诩: ['诡计', '鬼谋'], 赵云: ['不屈', '突击'],
    庞统: ['鬼谋', '诡计'], 周瑜: ['火攻', '水战'], 孙策: ['勇猛', '神速'], 典韦: ['斗将', '不屈'], 许褚: ['斗将', '铁壁'],
    张昭: ['仁政', '商才'], 陆逊: ['火攻', '鬼谋'], 张辽: ['威名', '突击'], 文丑: ['勇猛', '突击'], 田丰: ['鬼谋', '筑城'],
    曹操: ['统率', '屯田'], 庞德: ['不屈', '勇猛'], 荀攸: ['鬼谋', '诡计'], 甘宁: ['突击', '水战'], 太史慈: ['斗将', '勇猛'],
    黄忠: ['突击', '不屈'], 法正: ['鬼谋', '诡计'], 颜良: ['勇猛', '斗将'], 沮授: ['鬼谋', '寻访'], 孙坚: ['统率', '勇猛'],
    兀突骨: ['铁壁', '山战'], 徐庶: ['鬼谋', '辩才'], 鲁肃: ['辩才', '商才'], 魏延: ['勇猛', '山战'], 邓艾: ['山战', '屯田'],
    蒋琬: ['仁政', '商才'], 夏侯渊: ['神速', '突击'], 徐晃: ['铁壁', '统率'], 李儒: ['诡计', '火攻'], 华雄: ['勇猛', '斗将'],
    张郃: ['统率', '山战'], 夏侯惇: ['不屈', '屯田'], 程昱: ['诡计', '筑城'], 钟繇: ['仁政', '商才'], 姜维: ['统率', '鬼谋'],
    周泰: ['不屈', '水战'], 沙摩柯: ['山战', '勇猛'], 蒯越: ['辩才', '诡计'], 张任: ['铁壁', '山战'], 张松: ['辩才', '寻访'],
    孟获: ['山战', '不屈'], 吕蒙: ['水战', '诡计'], 马良: ['辩才', '寻访'], 刘巴: ['商才'], 董卓: ['威名', '征募'],
    高顺: ['铁壁', '练兵'], 许攸: ['诡计'], 麴义: ['练兵', '突击'], 曹仁: ['铁壁', '筑城'], 乐进: ['突击', '勇猛'],
    文聘: ['水战', '铁壁'], 马腾: ['神速', '征募'], 糜竺: ['商才', '辩才'], 陈登: ['屯田', '水战'], 祝融: ['斗将', '山战'],
    凌统: ['勇猛', '水战'], 黄盖: ['火攻', '水战'], 公孙瓒: ['神速', '征募'], 严颜: ['不屈', '铁壁'], 马岱: ['神速'],
    华佗: ['仁政'], 程普: ['水战', '统率'], 韩当: ['水战'], 满宠: ['筑城', '铁壁'], 蒋钦: ['水战'], 审配: ['筑城', '铁壁'],
    曹洪: ['征募'], 刘表: ['仁政'], 孔融: ['辩才'], 孙乾: ['辩才'], 关平: ['不屈'], 张燕: ['山战'], 刘备: ['仁政', '鼓舞'],
    袁绍: ['威名', '征募'], 于禁: ['练兵', '统率'], 张鲁: ['仁政'], 王平: ['山战', '铁壁'], 霍峻: ['筑城', '铁壁'],
    韩遂: ['神速'], 蔡瑁: ['水战'], 黄祖: ['水战'], 陶谦: ['仁政'],
    // 世界剧本
    阿尔达希尔: ['统率', '威名'], 塞维鲁: ['统率', '征募'], 迦梨迦罗: ['水战', '屯田'], 盖伦: ['仁政', '寻访'], 龙树: ['辩才', '寻访'],
    普罗提诺: ['辩才', '寻访'], 卑弥呼: ['鬼谋', '鼓舞'], 神功皇后: ['统率', '水战'], 轲比能: ['神速', '威名'], 日本武尊: ['勇猛', '山战'],
  };

  // 能力重新评定（design-v4/GENERALS.md）之前已经分到的特技：照旧不变，玩家存档里的武将不会因此换特技
  const KEPT = {};
  for (const e of (
    '李傕:突击|胡轸:不屈|逢纪:寻访|郭图:寻访|李典:统率|桥蕤:征募|严纲:不屈|公孙越:鼓舞|张允:不屈|刘璋:鼓舞|黄权:寻访,火攻|冷苞:征募|曹豹:鼓舞|臧霸:勇猛|' +
    '武安国:突击|韩馥:不屈|潘凤:征募|耿武:练兵|沮鹄:鼓舞|杨任:不屈|杨昂:练兵|张卫:征募|张杨:练兵|眭固:征募|杨丑:不屈|刘繇:鼓舞|笮融:练兵|薛礼:征募|' +
    '管宁:寻访,辩才|故国川王:征募,练兵|简位居:水战|昔于老:铁壁,威名|利音:山战|丘力居:神速,不屈|蹋顿:铁壁,威名|陀阇迦:屯田|贝比耶:练兵|安国:鼓舞|阿罗多:不屈|壹多杂:筑城|士壹:征募|士武:练兵|' +
    '士匡:屯田|薛综:辩才|番苗:征募|桓晔:筑城|史璜:屯田|刘彦:征募|刘熙:征募|许慈:筑城|混盘况:寻访,火攻|盘盘:屯田|苏物:练兵|迦腻色伽:不屈|吉瓦达曼:征募|鲁德拉塞纳:寻访|' +
    '奥斯罗埃斯:鼓舞|戈契赫尔:筑城|巴拉什:屯田|阿尔达班:突击,威名|霍瓦萨克:征募|沙普尔:寻访|萨珊:不屈|哈莫尼乌斯:诡计,鬼谋|佩蒂纳克斯:筑城,鼓舞|尤·莱图斯:铁壁|狄奥:辩才,火攻|纳尔奇苏斯:勇猛,突击|拉特兰:练兵|保罗:寻访,辩才|' +
    '提梅西修:筑城,征募|马克西米安:练兵,铁壁|德尔图良:诡计,鬼谋|革利免:诡计,鬼谋|犹大亲王:寻访,辩才|阿曼哈利卡:辩才,火攻|达德温达德:商才|阿巴尔萨姆:商才,筑城|坦萨尔:寻访,辩才|帕鲁特:寻访,诡计|伊勒沙拉:练兵,神速|鲁德拉布提:突击,不屈|耶若室利:筑城|伊兰戈:诡计,鬼谋|' +
    '执法帝须:商才|于氏:寻访,诡计|驳位居:征募|沾解:寻访|麻品:筑城|武内宿祢:筑城,鼓舞|琐奴:不屈|郁筑鞬:练兵|蒲头:屯田|修武卢:征募|阿罗槃:鼓舞|窦宾:练兵|钱博:筑城|戴良:征募|' +
    '法尔科:不屈|萨图尼努斯:屯田|赫罗狄安:练兵|梅基乌斯:鼓舞|阿摩尼阿斯:诡计,鬼谋|小戈尔迪安:筑城|西普里安:辩才|普劳蒂拉:寻访|科尔尼菲恰:征募|埃利安:屯田|奥庇安:练兵|塔西佗:不屈|克里斯皮努:统率|凯列阿利斯:征募|' +
    '亚历山德:诡计,鬼谋|阿纳克:勇猛,突击|拉夫:寻访,辩才|安世高:诡计|穆阿维叶:神速|阿维雅尔:寻访,诡计|卡皮拉尔:诡计,鬼谋|伊湿伐达多:勇猛,突击|胁尊者:诡计,鬼谋|萨迦罗:勇猛,突击|索阇伽:屯田,商才|帛延:诡计,鬼谋|白提婆:神速,突击|杜达般:练兵|' +
    '骠苏蒂:水战,突击|卢格德:山战|戈尔:山战,突击|克罗库斯:山战|武振熊:水战|法拉克森:勇猛|阿玛尼塔萨:辩才|天女:寻访,诡计|赵氏贞:练兵,水战|玛尼梅加莱:寻访|卡尔提尔:寻访,辩才|张济:征募|雷薄:不屈|阎象:寻访|' +
    '杨弘:征募|王威:征募|糜芳:征募|鲁宗:练兵|赵范:不屈|金旋:征募|刘度:鼓舞|王朗:屯田|严白虎:练兵|公孙恭:筑城|柳毅:征募|阳仪:不屈|张敞:鼓舞|国渊:屯田,仁政|' +
    '凉茂:屯田|延优:鼓舞|然人:征募|晏留:商才|古尔:屯田,仁政|仇须兮:山战|都市牛利:筑城|掖邪狗:鼓舞|载斯乌越:练兵|骞曼:不屈|沙末汗:练兵|成律归:筑城|乌延:鼓舞|楼班:征募|' +
    '寇娄敦:练兵|普富卢:不屈|能臣氐:筑城|呼厨泉:征募|儋萌:练兵|士徽:不屈|朱符:练兵|虞褒:筑城|区景:鼓舞|提里:练兵|瓦切:练兵|塔兰:屯田|贝加特:鼓舞|康茂德:筑城|' +
    '克里安德:寻访|莱图斯:征募|埃克莱图斯:屯田|玛琪亚:练兵|尼格尔:铁壁|阿努利努斯:铁壁|马克西穆斯:鼓舞|提尼乌斯:不屈|鲁弗斯:征募|奥盖卢:寻访|巴纳达斯普:鼓舞|拉尔基安:不屈|特伦提安:寻访|巴西安:征募|' +
    '尤维纳利斯:筑城|索埃米亚斯:屯田|阿德文图斯:鼓舞|科马宗:寻访|乌克梅特:征募|科马克:辩才,火攻|纳尔塞:练兵|奥罗德斯:屯田|阿坦贝洛斯:不屈|马加:筑城|帕辛:征募|马努切赫尔:寻访|达拉:练兵|罗达格:屯田|' +
    '马洛顿:鼓舞|米赫拉克:不屈|沙德沙普尔:筑城|瓦拉赫什:征募|法恩萨珊:寻访|巴库尔:练兵|小阿布加尔:屯田|沙米尔:练兵|塔基达马尼:鼓舞|马沙达赫尔:征募|瓦加马雷加:屯田|婆湿色伽:筑城|萨蒂亚达曼:不屈|桑伽达曼:寻访|' +
    '旃陀室利:征募|普卢马维:寻访|沙迦塞纳:筑城|曼塔兰:不屈|室利那伽:鼓舞|米拉塔赫马:练兵|张就:屯田|陈时:寻访|陆凯:屯田,仁政|梅诺菲卢斯:铁壁|安提奥库:寻访|根提安:筑城|普里米安:筑城|巴尔巴鲁斯:鼓舞|' +
    '图利乌斯:练兵|希罗尼米安:屯田|米赫尔达特:不屈|毗摩阿周那:征募|阿塔瓦斯德:寻访|沙胡伊:练兵|古尔纳尔:筑城|古什纳斯普:鼓舞|安玄:寻访|弗拉阿特斯:征募|科齐亚:练兵|达塔瓦尔纳:不屈|沙赫卢法:屯田|戈塔尔兹:筑城|' +
    '卡伦:征募|弗拉哈特:寻访|扎尔梅尔:练兵|阿斯帕班:屯田|阿卜弥施诃:鼓舞|巴伽瓦尔那:不屈|米拉赫瓦拉:筑城|巴巴伊:征募|卡姆纳斯:寻访|班杜:屯田|沙尔贝勒:练兵|阿比内尔加:征募|纳沙卡里布:鼓舞|奥斯拉特:筑城|' +
    '瓦埃勒:寻访|阿维达:屯田|乌克巴:练兵|卡里布伊勒:征募|沙赫尔:寻访|祖海尔:筑城|朱拉那伽:不屈|库达那伽:鼓舞|内敦吉利:练兵|坎纳吉:屯田|跋陀罗摩伽:征募|湿婆摩伽:寻访|僧伽菩提:屯田|达那菩提:筑城|' +
    '毗摩跋摩:练兵|遮罗迦:诡计,鬼谋|支曜:屯田|康巨:不屈|毗罗达曼:征募|耶输达曼:寻访|法恩万达:鼓舞|康孟详:屯田|卡马古利亚:筑城|支亮:练兵|支法度:征募|布里耶沙:寻访|毗利耶:不屈|摩希利:屯田|' +
    '尉迟僧诃:练兵|古尔伽达摩:鼓舞|卑君:筑城|龙阿罗:寻访|科利沙:征募|阿伽罗:练兵|阿须摩:不屈|塔马斯帕:屯田|毗摩犀那:寻访|克拉纳耶:征募|家翔梨:筑城|那罗:鼓舞|阇耶:屯田|提舍:练兵|' +
    '难陀:不屈|拘那罗:征募|公孙氏:屯田|优寿:寻访|申辅:屯田|赵匡:筑城|后女:练兵|得来:鼓舞|厚鹿文:水战|伊支马:寻访|市乾鹿文:征募|宫簀媛:屯田|哈斯巴:练兵|特科里德:不屈|' +
    '阿曼尼耶:筑城|马蒂夫:征募|马西卡:寻访|塞佩马津:练兵|梅芙:火攻|齐亚:屯田|阿尔盖特:神速|贡特里克:山战|科提斯:鼓舞|阿达拉克:不屈|伊宁提迈:筑城|皮帕:寻访|弥马升:征募|羽白熊鹫:神速|' +
    '朱士行:屯田|定兴:练兵|无叉罗:寻访|罗珊娜:鼓舞|窦氏:屯田|瓦卢布尔格:筑城|科瓦兰:征募|依虑:不屈|佩尔佩图阿:屯田|郭汜:征募|牛辅:征募|朱治:鼓舞|袁术:不屈|纪灵:不屈|' +
    '张勋:征募|田楷:征募|蒯良:寻访,辩才|成宜:不屈|王修:屯田|陆康:屯田|虞翻:寻访|公孙度:征募|公孙模:练兵|邴原:寻访|於畀留:筑城|首露王:筑城|居登:不屈|伊声耆:征募|' +
    '阙机:征募|阎柔:鼓舞|去卑:练兵|程秉:寻访|许靖:屯田|袁徽:鼓舞|张津:不屈|赖恭:屯田|步骘:寻访,火攻|吕岱:征募|区连:练兵|胡维色迦:商才,仁政|沃洛吉斯:筑城|帕佩克:鼓舞|' +
    '萨纳特鲁克:征募|列夫:鼓舞|阿勒汗:筑城|沙伊鲁姆:练兵,不屈|伊勒阿兹:征募|奇洛:筑城|卡斯图斯:练兵|盖塔:筑城|戈尔迪安:屯田|德西乌斯:征募|瓦勒良:征募|玛伊莎:寻访,辩才|庞培亚努斯:筑城|菲利默:练兵|' +
    '老盖塔:筑城|阿塔卢斯:屯田|努梅里安:练兵|阿维图斯:筑城|马梅亚:寻访,辩才|瓦里乌斯:屯田|普皮恩努斯:征募|塞内西奥:鼓舞|爱任纽:寻访,诡计|芬恩:铁壁,不屈|加尔马特:突击,不屈|达摩塞纳:屯田|毗阇耶:练兵|昌塔穆拉:征募|' +
    '通代曼:征募|科扎纳:屯田|明临於漱:屯田|刘屋句:山战|位居:屯田|味邹:筑城|蔡琰:寻访,诡计|仓慈:屯田,仁政|卡斯蒂努斯:练兵|安提帕特:寻访|特里基安:练兵|佩尔佩图斯:筑城|苏巴提安:筑城|米努基乌斯:寻访|' +
    '帕卡提安:筑城|特尔图卢斯:筑城|塞菲利亚:屯田|帕提格:屯田|撒母耳:寻访,诡计|米赫兰:练兵|苏伦:不屈|卡尔塔姆:练兵|萨迈:屯田|亚希尔:不屈|普里斯库斯:鼓舞|马里努斯:屯田|纳尔穆迪:练兵|森甘南:练兵|' +
    '阿提亚曼:练兵|维拉普鲁沙:征募|安归伽:征募|黎贝耶:屯田|扎克尔纳斯:练兵|克尼瓦:山战,不屈|弟橘媛:寻访|大中姬:屯田|东国公主:寻访|普拉布达玛:屯田|沙漠汗:鼓舞|扎芭:寻访,火攻|奥塔西利娅:屯田|柳叶:寻访|' +
    '鲁德拉达拉:屯田|公孙渊:练兵|华歆:屯田|王烈:屯田,仁政|乙巴素:屯田,商才|真果:山战|步度根:神速|莫护跋:神速|士燮:屯田,商才|范师蔓:练兵,水战|波调:屯田|鲁德拉辛哈:鼓舞|阿布萨米亚:神速|阿布加尔:屯田,商才|' +
    '巴戴桑:寻访,火攻|加达拉特:练兵,勇猛|多姆娜:寻访,辩才|帕比尼安:屯田,仁政|乌尔比安:屯田,商才|撒罗玛提斯:征募|阿尼修斯:征募|内敦切利扬:练兵,铁壁|森古图万:练兵,统率|护留:寻访|马塞卢斯:练兵|纳兰吉利:练兵|布塔潘迪扬:练兵|室利笈多:筑城|' +
    '达图尼斯:练兵|瓦耶基耶:火攻|奥辛:火攻|仇首:山战|米罗扎多:神速|拓跋邻:征募|贝内:山战|康泰:火攻|加达里克:山战|吉备鸭别:水战').split('|')) { const p = e.split(':'); if (p[1]) KEPT[p[0]] = p[1].split(','); }

  // ---- 推定：原始能力 + 文化 / 势力 + 姓名散列的小抖动（同样能力的人不会都一样）----
  const WATER_CULT = new Set(['wa', 'seasia', 'korea']);
  const HILL_CULT = new Set(['nanman', 'yi', 'celt', 'german', 'korea']);
  const FAST_CULT = new Set(['steppe', 'sarmatian', 'arab', 'tarim', 'kushan']);
  const WALL_CULT = new Set(['roman']);
  const TRADE_CULT = new Set(['persia', 'arab', 'tarim', 'india']);
  const WATER_FAC = new Set(['sunjian', 'liubiao', 'lukang', 'liuyao', 'wangl', 'sun', 'wu']);
  const FIT = {
    勇猛: s => s.w - 80,
    斗将: s => s.w - 88,
    突击: s => Math.min(s.w - 78, s.w - s.i - 10),
    铁壁: s => Math.min(s.w - 70, s.i - 55) - 2 + (WALL_CULT.has(s.c) ? 6 : 0),
    统率: s => Math.min(s.w - 70, s.i - 64),
    神速: s => Math.min(s.w - 70, 12) - 9 + (FAST_CULT.has(s.c) ? 8 : 0),
    鬼谋: s => s.i - 86,
    火攻: s => Math.min(s.i - 80, 86 - s.w, s.w - 28) - 1,
    鼓舞: s => Math.min(s.p - 66, s.w - 60, s.i - 60),
    水战: s => (WATER_CULT.has(s.c) || WATER_FAC.has(s.f) ? 4 : -99) + (s.w - 70) / 3,
    山战: s => (HILL_CULT.has(s.c) ? 4 : -99) + (s.w - 70) / 3,
    威名: s => Math.min(s.w - 90, s.i - 58) + 2,
    不屈: s => s.w - 81,
    屯田: s => Math.min(s.p - 74, s.i - 55),
    商才: s => s.p - 76 + (TRADE_CULT.has(s.c) ? 4 : 0),
    筑城: s => Math.min(s.p - 66, s.w - 58, s.i - 60) - 3 + (WALL_CULT.has(s.c) ? 4 : 0),
    仁政: s => Math.min(s.p - 78, s.i - 58),
    征募: s => Math.min(s.w - 62, s.p - 58) - 8,
    练兵: s => Math.min(s.w - 72, s.p - 45) - 3 + (WALL_CULT.has(s.c) ? 3 : 0),
    寻访: s => Math.min(s.i - 74, s.p - 62) - 2,
    辩才: s => Math.min(s.i - 72, s.p - 70),
    诡计: s => Math.min(s.i - 84, 90 - s.p),
  };
  // 实在没有够格的特技：从这几项里挑最合适的一项（人人至少一项，弱将也有用处）
  const MINOR = ['征募', '练兵', '寻访', '屯田', '不屈', '鼓舞', '筑城'];
  // 名额：全表约 960 个特技位，按这个目标分；稀有的（威名、斗将、鬼谋）只给最够格的人
  const QUOTA = {
    屯田: 60, 商才: 50, 筑城: 45, 仁政: 30, 征募: 55, 练兵: 60, 寻访: 55, 辩才: 45, 诡计: 40,
    勇猛: 55, 铁壁: 55, 神速: 55, 鬼谋: 25, 火攻: 40, 鼓舞: 35, 统率: 30, 斗将: 20, 水战: 40, 山战: 40, 突击: 45, 威名: 15, 不屈: 40,
  };
  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }
  const slots = s => { const top = Math.max(s.w, s.i, s.p), two = s.w + s.i + s.p - Math.min(s.w, s.i, s.p); return top >= 88 || two >= 165 ? 2 : 1; };
  // 偏向本人最强的一项能力：武力最高的先拿武的特技，政治最高的先拿内政的（差多少扣一半）
  const AFF = {
    勇猛: 'w', 斗将: 'w', 突击: 'w', 铁壁: 'w', 统率: 'w', 神速: 'w', 水战: 'w', 山战: 'w', 威名: 'w', 不屈: 'w', 练兵: 'w',
    鬼谋: 'i', 火攻: 'i', 诡计: 'i', 辩才: 'i', 寻访: 'i',
    鼓舞: 'p', 屯田: 'p', 商才: 'p', 筑城: 'p', 仁政: 'p', 征募: 'p',
  };
  const role = (s, id) => (s[AFF[id]] - Math.max(s.w, s.i, s.p)) * 0.5;
  const scores = s => IDS.map(id => ({ id, v: FIT[id](s) + role(s, id) + (hash(s.n + '/' + id) - 0.5) * 6 })).sort((a, b) => b.v - a.v || (a.id < b.id ? -1 : 1));
  function fill(s, out, sc) {
    const n = slots(s);
    for (const x of sc) if (out.length < n && x.v >= 0 && out.indexOf(x.id) < 0) out.push(x.id);
    if (!out.length) out.push(sc.filter(x => MINOR.indexOf(x.id) >= 0)[0].id);
    return out;
  }
  // 单人推定（表外武将：模组、后来生成的）：只看自己的能力
  function derive(s) { return fill(s, [], scores(s)); }
  // 全表分配：每项特技的候选人按够格程度排名，名次 ÷ 名额小的先分（各项特技轮流挑人，稀有特技不会被常见特技挤掉）；
  // 名额满了或人已满两项就跳过；最后没分到的位置按个人最合适的补上
  let alloc = null;
  // 两批分配：先是原来的名单（新人不挤占他们的名额，特技照旧），再是后来加入的人物（js/people-data.js），名额按人数折算
  let quota2 = null;
  function allocate() {
    if (alloc) return alloc;
    alloc = new Map();
    const all = Array.from(baseRows().values()), young = r => !!(SG.People && SG.People.get(r.n));
    const old = all.filter(r => !young(r)), late = all.filter(young);
    batch(old, QUOTA);
    if (late.length) {
      quota2 = {}; for (const id of IDS) quota2[id] = Math.max(2, Math.round(QUOTA[id] * late.length / old.length));
      batch(late, quota2);
    }
    return alloc;
  }
  function batch(list, Q) {
    const count = {}; for (const id of IDS) count[id] = 0;
    const rows = [];
    for (const s0 of list) {
      const fixed = HAND[s0.n] || KEPT[s0.n];
      if (fixed) { alloc.set(s0.n, fixed.slice()); for (const id of fixed) count[id]++; continue; }
      const s = s0.c ? s0 : Object.assign({}, s0, { c: SG.WorldData ? SG.WorldData.cultureOfGeneral(s0.n) : 'han' });
      rows.push({ s, sc: scores(s), n: slots(s), got: [] });
    }
    const pairs = [];
    for (const id of IDS) {
      const cand = [];
      for (const r of rows) { const x = r.sc.find(y => y.id === id); if (x.v >= 0) cand.push({ r, id, v: x.v }); }
      cand.sort((a, b) => b.v - a.v || (a.r.s.n < b.r.s.n ? -1 : 1));
      cand.forEach((c, k) => { c.rank = (k + 0.5) / Q[id]; pairs.push(c); });
    }
    pairs.sort((a, b) => a.rank - b.rank || b.v - a.v || (a.r.s.n < b.r.s.n ? -1 : a.r.s.n > b.r.s.n ? 1 : a.id < b.id ? -1 : 1));
    for (const p of pairs) {
      if (p.r.got.length >= p.r.n || count[p.id] >= Q[p.id]) continue;
      p.r.got.push(p.id); count[p.id]++;
    }
    // 没分满的位：在自己够格的特技里挑名额最空的（都不够格就在 MINOR 里挑）
    const sat = id => count[id] / Q[id];
    for (const r of rows) {
      while (r.got.length < r.n) {
        let pool = r.sc.filter(x => x.v >= 0 && r.got.indexOf(x.id) < 0);
        if (!pool.length) { if (r.got.length) break; pool = r.sc.filter(x => MINOR.indexOf(x.id) >= 0); }
        pool.sort((a, b) => sat(a.id) - sat(b.id) || b.v - a.v);
        r.got.push(pool[0].id); count[pool[0].id]++;
      }
      r.got.sort((a, b) => IDS.indexOf(a) - IDS.indexOf(b));
      alloc.set(r.s.n, r.got);
    }
  }
  // 某项特技的名额（两批合计）
  function quota(id) { allocate(); return QUOTA[id] + (quota2 ? quota2[id] : 0); }

  // ---- 原始能力：两个剧本的武将行（世界剧本照搬经典行，同名同值）；不在表中的（模组、后来生成的）按第一次看到时的能力 ----
  let base = null;
  function baseRows() {
    if (base) return base;
    base = new Map();
    const S = SG.Scenarios || { classic: SG.ScenarioData };
    for (const k of Object.keys(S)) {
      const rows = S[k] && S[k].Generals;
      if (!rows) continue;
      for (const l of rows) {
        const p = l.split('|');
        if (base.has(p[0])) continue;
        base.set(p[0], { n: p[0], w: +p[1] || 0, i: +p[2] || 0, p: +p[3] || 0, f: p[4] || '', c: p[9] || '' });
      }
    }
    if (SG.People) for (const x of SG.People.list) if (!base.has(x.name)) base.set(x.name, { n: x.name, w: x.war, i: x.intel, p: x.pol, f: '', c: x.culture || '' });
    return base;
  }
  const cache = new Map();
  function of(gen) {
    if (!gen) return [];
    const name = typeof gen === 'string' ? gen : gen.name;
    if (!name) return [];
    let r = cache.get(name);
    if (r) return r;
    if (HAND[name]) r = HAND[name].slice();
    else if (allocate().has(name)) r = allocate().get(name).slice();
    else {
      if (typeof gen !== 'object') return [];
      r = derive({ n: name, w: gen.war | 0, i: gen.intel | 0, p: gen.pol | 0, f: '', c: gen.culture || 'han' });
    }
    Object.freeze(r);
    cache.set(name, r);
    return r;
  }
  function has(gen, id) { return on() && of(gen).indexOf(id) >= 0; }
  function val(gen, key) {
    if (!on() || !gen) return 0;
    let v = 0;
    for (const id of of(gen)) { const x = DEFS[id].fx[key]; if (x) v += x; }
    return v;
  }

  // ---- 城：太守（仁政、屯田、商才的城务）· 城防取在城武将的最大值 ----
  const G = () => SG.G;
  function governor(c) {
    const g = G();
    if (!g || !c || c.owner < 0) return null;
    const Mo = SG.Mods;
    let a = null;
    try { a = Mo && typeof Mo.admin === 'function' ? Mo.admin(c) : null; } catch (e) { a = null; }
    if (!a && c.governor >= 0) a = g.generals[c.governor];
    return a && !a.dead && a.city === c.id && a.faction === c.owner ? a : null;
  }
  function cityVal(c, key) {
    if (!on() || !c || c.owner < 0) return 0;
    if (key === 'cityDef') {
      const g = G(); if (!g) return 0;
      let v = 0;
      for (const x of g.generals) {
        if (x.city !== c.id || x.faction !== c.owner || x.dead) continue;
        if (g.absent && g.absent(x)) continue;
        const b = val(x, 'cityDef'); if (b > v) v = b;
      }
      return v;
    }
    const a = governor(c);
    return a ? val(a, key) : 0;
  }

  // ---- 战场：条件加成 ----
  const TER = { River: 4, Forest: 1, Hill: 2, Mountain: 3 };
  function terAt(model, x, y) { return model && model.map && model.map[x] ? model.map[x][y] : -1; }
  function nearRiver(model, u) {
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (Math.abs(dx) + Math.abs(dy) <= 1 && terAt(model, u.x + dx, u.y + dy) === TER.River) return true;
    return false;
  }
  function rough(model, u) { const t = terAt(model, u.x, u.y); return t === TER.Forest || t === TER.Hill || t === TER.Mountain; }
  const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  // 通用：地利（水战 / 山战）· 统率光环（两格内友军，取最大）
  function common(u, model) {
    let v = 0;
    const w = val(u.gen, 'water'); if (w && nearRiver(model, u)) v += w;
    const h = val(u.gen, 'hill'); if (h && rough(model, u)) v += h;
    if (model && model.units) {
      let aura = 0;
      for (const o of model.units) if (o !== u && o.alive && o.side === u.side && o.gen && dist(o, u) <= 2) { const a = val(o.gen, 'aura'); if (a > aura) aura = a; }
      v += aura;
    }
    return v;
  }
  function atk(u, model) {
    if (!on() || !u || !u.gen) return 0;
    let v = val(u.gen, 'atk') + common(u, model);
    // 威名：相邻的敌军有威名，本部攻击 −8%（取最大）
    if (model && model.units) {
      let awe = 0;
      for (const o of model.units) if (o.alive && o.side !== u.side && o.gen && dist(o, u) === 1) { const a = val(o.gen, 'awe'); if (a > awe) awe = a; }
      v -= awe;
    }
    return v;
  }
  function def(u, model) {
    if (!on() || !u || !u.gen) return 0;
    let v = val(u.gen, 'def') + common(u, model);
    const l = val(u.gen, 'last');
    if (l && u.troops0 > 0 && u.troops <= u.troops0 * 0.35) v += l;
    return v;
  }

  // ---- 提供者 ----
  const PROVIDERS = {
    trait: (gen, key) => val(gen, key),
    traitCity: (c, key) => cityVal(c, key),
    traitAtk: (u, model) => atk(u, model),
    traitDef: (u, model) => def(u, model),
  };
  let off = null;
  function install() {
    if (off || !SG.Mods || typeof SG.Mods.provide !== 'function') return;
    off = SG.Mods.provide(PROVIDERS, { owner: 'traits', when: on });
  }
  install();

  // ---- 界面 ----
  const esc = s => (SG.esc ? SG.esc(s) : String(s));
  function chips(gen, opts) {
    if (!on()) return '';
    const ids = of(gen);
    if (!ids.length) return '';
    const small = opts && opts.small;
    return '<span class="sg-traits">' + ids.map(id => {
      const d = DEFS[id];
      return '<span class="sg-trait sg-trait-' + d.cat + (small ? ' sg-trait-s' : '') + '" title="' + esc(d.id + '：' + d.desc) + '">'
        + '<b data-no-i18n>' + esc(d.icon) + '</b>' + esc(d.id) + '</span>';
    }).join('') + '</span>';
  }
  function line(gen) { return on() ? of(gen).map(id => id + '（' + DEFS[id].desc + '）').join('；') : ''; }
  function stats(names) {
    const n = {}; let one = 0, two = 0;
    for (const nm of names || baseRows().keys()) { const r = of(nm); if (r.length === 2) two++; else one++; for (const id of r) n[id] = (n[id] || 0) + 1; }
    return { count: n, one, two };
  }

  Object.assign(Traits, { DEFS, IDS, HAND, FIT, QUOTA, quota, of, has, val, cityVal, atk, def, chips, line, stats, derive, install, providers: PROVIDERS });
  SG.Traits = Traits;
})();
