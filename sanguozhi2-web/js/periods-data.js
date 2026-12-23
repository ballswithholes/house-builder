'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 中国剧本的五个时期

   中国剧本可从五个时期开局。190 年一期就是原来的经典剧本（SG.Scenarios.classic，名单与存档都不变），
   另外四期在这里：各自的君主、城池归属、武将驻地与邦交，城池与道路都沿用经典剧本。
   载入：在 js/people-data.js 之后、js/model.js 之前。

   本文件向 SG.Scenarios 追加 c200 / c208 / c221 / c257（结构与经典剧本相同），另有：
     scen.period     本期的键        scen.Scene      一句话的局面        scen.Notes      { 势力键: 简介 }
     scen.Relations  开局邦交 [势力键, 势力键, 好恶, 缘由]（js/engage.js；有此表时不用通用的那一份）
     scen.Pacts      开局盟约 [势力键, 势力键, 月数]（js/model.js 的同盟表）
   提供：
     SG.Periods.list            → [{ id, scenario, year, month, name, scene }]（按年代；第一项是 190 年）
     SG.Periods.of(id)          → 剧本键或年份（190 / 200 / 208 / 221 / 257）对应的一项 | null
     SG.Periods.history         → 219 年以后的史事（js/engage.js 与通用的那几条一起用）
     SG.Periods.isChina(id)     → 该剧本用的是中国的 38 城（即不是「天下大势」）
     SG.Periods.died(name)      → 卒年 | null      SG.Periods.late → { 姓名: [出仕年, 家乡城, 投奔] }（经典名单里较晚成人者）
   史料与取舍见 design-v4/GENERALS.md。
   ========================================================================== */
(function () {
  const SG = window.SG;

  // posts：城 → 「姓名」或「姓名:忠诚」，以空格分开；君主所在的城就是都城。stock：[金, 粮, 兵] 相对常例的倍数
  // dev：城池兴衰，相对 190 年的 [开发, 人口] 倍数；free：在野、可寻访的人才
  const PERIODS = [
    { id: 'c200', year: 200, month: 1, name: '官渡之战',
      scene: '曹操迎天子于许，袁绍拥四州之众南望黄河，刘备夺了徐州，孙策横扫江东。',
      factions: [
        { row: 'cao|曹操|曹操|#2c3d8f|60|82', note: '迎献帝于许都，屯田积谷，兵少而精，北面大河正对袁绍。', stock: [0.9, 0.55, 1], posts: {
          xuchang: '曹操 荀彧 荀攸 郭嘉 许褚 曹洪 陈群 董昭 曹休 曹真 董承:20 徐晃 赵俨 孔融:45 田豫 卞夫人 鲜于辅 袁涣 田畴 郑浑',
          chenliu: '夏侯渊 于禁 乐进 张辽:78 曹仁 曹纯 毛玠 任峻 史涣 吕虔 阮瑀',
          luoyang: '夏侯惇 韩浩 司马朗 伏寿:60 杨修',
          puyang: '刘延 程昱 李典 朱灵',
          wan: '张绣:72 贾诩:82 杜袭',
          runan: '李通 满宠',
          changan: '钟繇 段煨 严象',
          guangling: '陈登 臧霸:74 孙观 尹礼',
          shouchun: '刘馥 刘晔',
        } },
        { row: 'yuanshao|袁绍|袁绍|#2f6db5|55|92', note: '灭公孙瓒而据冀青幽并四州，兵粮最盛，谋士却各怀其心。', stock: [1.5, 1.5, 1.1], posts: {
          ye: '袁绍 田丰:70 审配 沮授:78 郭图 逢纪 许攸:60 袁尚 辛评 崔琰 陈琳 马延 甄氏',
          nanpi: '张郃:76 高览:74 淳于琼 韩猛 沮鹄',
          pingyuan: '袁谭 颜良 文丑 辛毗',
          beihai: '王修 刘桢',
          jinyang: '高干 牵招',
          beiping: '袁熙 焦触',
        } },
        { row: 'liubei|刘备|刘备|#2f9a55|95|72', note: '杀徐州刺史车胄，据下邳小沛，曹操的大军转眼即到。', stock: [1, 1, 1.05], posts: {
          xiaopei: '刘备 张飞 孙乾 简雍 陈到 陈震',
          xiapi: '关羽 糜竺 糜芳 昌豨:62',
        } },
        { row: 'sunjian|孙策|孙策|#c8382c|70|78', note: '数年之间平定江东六郡，正窥许都，与周瑜有断金之义。', posts: {
          wu: '孙策 张昭 孙权 吴夫人 张纮 朱治 顾雍 孙静 陈武 凌操 吴景 孙邵 潘璋 朱然',
          kuaiji: '虞翻 贺齐 董袭 阚泽',
          jianye: '吕范 韩当 蒋钦 徐盛 孙瑜 诸葛瑾',
          lujiang: '周瑜 吕蒙 程普 黄盖 大乔 小乔',
          yuzhang: '孙贲 太史慈 周泰',
        } },
        { row: 'liubiao|刘表|刘表|#3aa5a0|70|70', note: '坐保江汉，招揽士人，长沙张羡之叛未平。', posts: {
          xiangyang: '刘表 蔡瑁 张允 蒯良 蒯越 韩嵩 刘琦 王粲 伊籍 宋忠 文聘 杜夔 向朗',
          jiangling: '王威 霍峻 黄忠 刘磐',
          jiangxia: '黄祖 苏飞 甘宁:50',
        } },
        { row: 'zhangxian|张羡|张羡|#8a8f3a|55|46', note: '据长沙，联合旁三郡拒刘表，遥附曹操。', stock: [1, 1, 1.15], posts: {
          changsha: '张羡 桓阶',
          lingling: '刘度',
          guiyang: '赵范',
          wuling: '金旋',
        } },
        { row: 'liuyan|刘璋|刘璋|#8a5fc0|60|50', note: '继父领益州，与张鲁结怨，巴西的赵韪又举兵相向。', posts: {
          chengdu: '刘璋 张松:66 黄权 秦宓 王累 张裔 法正:52 孟达:55',
          zitong: '吴懿 张任 冷苞 刘璝 彭羕',
          jiangzhou: '严颜 庞羲',
          jianning: '董和 孟获:55 祝融:55',
          yunnan: '孟优:55 兀突骨:52 带来洞主:52',
        } },
        { row: 'zhaowei|赵韪|赵韪|#c46a8a|40|40', note: '受命屯巴东，深得益州大姓之心，建安五年起兵攻刘璋。', stock: [1.6, 1.4, 1.2], posts: {
          yongan: '赵韪 李异',
        } },
        { row: 'zhanglu|张鲁|张鲁|#a08a5a|60|50', note: '以五斗米道治汉中，设义舍，巴汉之民多归之。', posts: {
          hanzhong: '张鲁 阎圃 杨任 杨昂 张卫',
        } },
        { row: 'mateng|马腾|马腾|#c2702a|70|62', note: '屯槐里、天水之间，受朝廷招抚，与韩遂时和时战。', posts: {
          tianshui: '马腾 马超 庞德 马岱 杨秋',
        } },
        { row: 'hansui|韩遂|韩遂|#7f9a4a|40|56', note: '起兵凉州近二十年，与马腾结为兄弟，又常相攻。', posts: {
          wuwei: '韩遂 阎行 成宜 梁兴 程银',
        } },
      ],
      free: { ye: '赵云', xiangyang: '诸葛亮 庞统 徐庶 魏延 石韬 孟建 庞德公 黄承彦 司马徽 黄夫人', luoyang: '司马懿 胡昭', jianye: '鲁肃 祖郎 徐氏 葛玄', wu: '陆逊 严白虎', jinyang: '张燕', wuling: '沙摩柯', runan: '周仓', lingling: '刘巴 蒋琬', yuzhang: '华歆 鲁宗', kuaiji: '王朗', xiaopei: '华佗', shouchun: '雷薄 阎象 纪灵', lujiang: '张勋 杨弘 左慈', xiapi: '武安国', hanzhong: '王平', jiangling: '关平', wan: '张机', wuwei: '庞娥亲', beihai: '管亥', puyang: '宋宪 魏续 侯成' },
      relations: [['cao', 'yuanshao', -45, '官渡对峙'], ['cao', 'liubei', -50, '衣带诏'], ['yuanshao', 'liubei', 30, '同讨曹操'], ['cao', 'sunjian', 5, '曹孙联姻'], ['cao', 'liubiao', -25, ''], ['yuanshao', 'liubiao', 25, '南北相结'], ['sunjian', 'liubiao', -45, '荆襄之争'], ['liubiao', 'zhangxian', -50, '长沙之叛'], ['cao', 'zhangxian', 25, ''], ['liuyan', 'zhaowei', -50, '赵韪之乱'], ['liuyan', 'zhanglu', -45, '杀母之仇'], ['mateng', 'hansui', -10, '结义而相攻'], ['cao', 'mateng', 15, '']],
      pacts: [],
      dev: { luoyang: [0.3, 0.25], changan: [0.4, 0.35], xuchang: [1.2, 1.15], ye: [1.1, 1.1], shouchun: [0.55, 0.45], xiangyang: [1.1, 1.15], xiaopei: [0.7, 0.7], xiapi: [0.75, 0.7], guangling: [0.8, 0.75], puyang: [0.75, 0.7], chenliu: [0.85, 0.8], wan: [0.75, 0.7], runan: [0.85, 0.8], lujiang: [0.7, 0.7], beiping: [0.9, 0.85] } },
    { id: 'c208', year: 208, month: 10, name: '赤壁之战',
      scene: '曹操已得荆州，顺江东下；孙权召群臣议战，刘备退守江夏，诸葛亮过江求援。',
      factions: [
        { row: 'cao|曹操|曹操|#2c3d8f|55|95', note: '北方已定，荆州不战而下，军中却已疫病流行。', stock: [1, 0.9, 0.85], posts: {
          jiangling: '曹操 曹仁 曹洪 贾诩 荀攸 程昱 许褚 徐晃 乐进 曹纯 蔡瑁:55 张允:55 蒯越:66 王威:55 刘琮:60',
          xiangyang: '满宠 文聘:80 李典 韩嵩 宋忠 王粲 徐庶:35 裴潜 杜袭 桓阶 杨修 石韬',
          wan: '夏侯惇 韩浩 夏侯尚 牛金',
          runan: '于禁 张辽 李通 郑浑 孟建',
          chenliu: '夏侯渊 吕虔 高柔 阮瑀',
          xuchang: '荀彧 曹休 曹真 董昭 陈群 赵俨 毛玠 伏寿:50 华歆 王朗 曹彰',
          puyang: '朱灵 刘延',
          luoyang: '司马懿 司马朗 辛毗 杜夔 司马孚 张春华',
          ye: '曹丕 崔琰 马腾:40 张燕:70 陈琳 甄氏 卞夫人',
          pingyuan: '牵招 焦触',
          nanpi: '王修 袁涣',
          beiping: '鲜于辅 田畴 田豫 徐邈 孙礼',
          jinyang: '梁习 鲁昔:60 贾逵 孙资 王凌',
          beihai: '国渊 管宁 刘桢',
          xiaopei: '张郃 史涣',
          xiapi: '孙观',
          guangling: '臧霸 尹礼',
          shouchun: '刘馥 蒋济 刘晔 温恢 胡质',
          changan: '钟繇 张既 段煨 杜畿 苏则',
        } },
        { row: 'sunjian|孙权|孙权|#c8382c|72|78', note: '年方二十七，拔剑斫案，决意与曹操一战，托兵于周瑜。', stock: [1.2, 1.2, 1.1], posts: {
          jianye: '孙权 张昭 诸葛瑾 张纮 顾雍 孙韶 潘璋 陈武 孙邵 徐氏 是仪 胡综 张承',
          yuzhang: '周瑜 程普 鲁肃 黄盖 韩当 周泰 甘宁 凌统 吕蒙 孙贲',
          lujiang: '徐盛 董袭 孙瑜 孙皎 蒋钦 大乔 小乔 步练师',
          wu: '朱治 陆逊 吕范 孙静 陆绩 孙夫人 朱桓 朱然',
          kuaiji: '贺齐 虞翻 阚泽 赵达',
        } },
        { row: 'liubei|刘备|刘备|#2f9a55|96|78', note: '当阳新败，与刘琦合兵于江夏，城只一座，人才济济。', stock: [2, 2, 1.1], posts: {
          jiangxia: '刘备 诸葛亮 关羽 张飞 赵云 刘琦 糜竺 糜芳 孙乾 简雍 陈到 关平 周仓 刘封 廖化 伊籍 魏延 陈震 黄夫人 向朗 杨仪',
        } },
        { row: 'hanxuan|韩玄|韩玄|#8a8f3a|40|30', note: '守长沙，老将黄忠在其麾下。', stock: [1, 1, 1], posts: {
          changsha: '韩玄 黄忠:60 刘磐',
        } },
        { row: 'jinxuan|金旋|金旋|#5a8f8a|50|28', note: '新领武陵太守，五溪蛮在其西南。', posts: {
          wuling: '金旋 潘濬:60',
        } },
        { row: 'zhaofan|赵范|赵范|#b0708a|50|28', note: '守桂阳，南通交州，兵微将寡。', posts: {
          guiyang: '赵范',
        } },
        { row: 'liudu|刘度|刘度|#a5865a|55|28', note: '守零陵，潇湘之上，但求自保。', posts: {
          lingling: '刘度',
        } },
        { row: 'liuyan|刘璋|刘璋|#8a5fc0|62|52', note: '闻曹操南下，遣使致敬；张松、法正已怀二心。', posts: {
          chengdu: '刘璋 张松:45 黄权 秦宓 王累 张裔 法正:40 孟达:45 郑度 吴懿 费观 刘循',
          zitong: '张任 冷苞 刘璝 李严 王连 吴兰 霍峻 彭羕',
          jiangzhou: '严颜 庞羲',
          yongan: '李异',
          jianning: '董和 孟获:55 祝融:55 爨习',
          yunnan: '孟优:55 兀突骨:52 带来洞主:52',
        } },
        { row: 'zhanglu|张鲁|张鲁|#7d7460|62|52', note: '雄据汉中垂二十年，富而兵精，关中有事则难独安。', posts: {
          hanzhong: '张鲁 阎圃 杨任 杨昂 张卫',
        } },
        { row: 'mateng|马超|马超|#c2702a|55|66', note: '父亲入朝为卫尉，代领其众，羌胡畏服，屯于陇上。', stock: [1.2, 1.1, 1.1], posts: {
          tianshui: '马超 庞德 马岱 杨秋 成宜 韦康:60 杨阜:55 赵昂 王异 姜叙 杨千万',
        } },
        { row: 'hansui|韩遂|韩遂|#7f9a4a|40|58', note: '年近七旬，与马超约为父子，据金城以西。', posts: {
          wuwei: '韩遂 阎行 梁兴 程银',
        } },
      ],
      free: { xiangyang: '庞统 马良 马谡 庞德公 黄承彦', lingling: '刘巴 蒋琬', wuling: '沙摩柯', yuzhang: '鲁宗', hanzhong: '王平', kuaiji: '严白虎', wan: '张机', jianye: '祖郎 葛玄', lujiang: '左慈', luoyang: '胡昭', jiangxia: '苏飞' },
      relations: [['cao', 'sunjian', -45, '赤壁之战'], ['cao', 'liubei', -60, '汉贼不两立'], ['sunjian', 'liubei', 45, '孙刘联盟'], ['cao', 'mateng', -15, '马腾入朝为质'], ['cao', 'liuyan', 10, ''], ['liuyan', 'zhanglu', -50, '杀母之仇'], ['mateng', 'hansui', 15, '同起关西'], ['cao', 'hanxuan', 20, ''], ['cao', 'jinxuan', 25, ''], ['liubei', 'hanxuan', -15, ''], ['cao', 'hansui', 5, '']],
      pacts: [['sunjian', 'liubei', 18]],
      dev: { luoyang: [0.45, 0.4], changan: [0.55, 0.5], xuchang: [1.3, 1.25], ye: [1.25, 1.2], shouchun: [0.7, 0.6], xiangyang: [1.1, 1.1], xiaopei: [0.8, 0.75], xiapi: [0.8, 0.75], guangling: [0.7, 0.6], puyang: [0.9, 0.8], wan: [0.85, 0.8], lujiang: [0.7, 0.7], jiangxia: [0.85, 0.85], jianye: [1.15, 1.1], wu: [1.15, 1.15], nanpi: [0.85, 0.8], beiping: [0.85, 0.8], chengdu: [1.1, 1.1] } },
    { id: 'c221', year: 221, month: 5, name: '三国鼎立',
      scene: '曹丕代汉称帝，刘备在成都即位，为关羽报仇之师将出三峡；孙权移驻武昌。',
      factions: [
        { row: 'cao|曹丕|曹丕|#2c3d8f|58|95', note: '受禅称帝，据天下十之七八，孙权遣使称臣。', stock: [1, 1, 0.9], posts: {
          luoyang: '曹丕 贾诩 陈群 华歆 王朗 刘晔 蒋济 钟繇 许褚 董昭 杜夔 高堂隆 辛毗 徐庶:62 阎圃 韩浩 郑浑 张春华 庞淯 辛宪英 何晏',
          xuchang: '司马懿 曹洪 曹叡 桓阶 赵俨 郭女王 夏侯楙',
          changan: '曹真 张郃 费曜 杜畿 张既 阎行 苏则',
          tianshui: '郭淮 杨阜 王双 姜叙 夏侯霸 杨秋 赵昂 王异',
          xiangyang: '曹仁 夏侯尚 文聘 孟达:52 牛金 杜袭',
          wan: '徐晃 石韬',
          shouchun: '曹休 张辽 朱灵 温恢 胡质',
          guangling: '臧霸:72',
          ye: '曹植 司马孚 卞夫人',
          beiping: '田豫 鲜于辅 徐邈 卢毓',
          jinyang: '梁习 牵招 孙资 郝昭',
          nanpi: '王昶 刘劭',
          pingyuan: '孙礼 焦触',
          beihai: '王凌',
          puyang: '满宠 刘延',
          chenliu: '曹彰 高柔 吕虔',
          xiaopei: '贾逵 桓范',
          xiapi: '尹礼 袁涣',
          runan: '裴潜 孟建',
        } },
        { row: 'zhiyuan|治元多|治元多|#b0a040|30|40', note: '卢水胡人，据河西拒魏，羌胡响应。', stock: [1.6, 1.6, 1.3], posts: {
          wuwei: '治元多 伊健妓妾',
        } },
        { row: 'sunjian|孙权|孙权|#c8382c|72|86', note: '取荆州、破关羽，徙都武昌，一面向魏称藩，一面备蜀。', stock: [1.1, 1.1, 1.05], posts: {
          jiangxia: '孙权 诸葛瑾 周泰 韩当 张昭 顾雍 是仪 胡综 孙邵',
          jiangling: '陆逊 朱然 潘璋 糜芳:58 孙桓 李异',
          changsha: '步骘 丁奉 凌统',
          wuling: '潘濬 留赞',
          lingling: '骆统',
          guiyang: '吕岱',
          lujiang: '徐盛 朱桓 全琮 大乔 小乔',
          jianye: '吕范 孙韶 张承 孙夫人 步练师 徐氏',
          wu: '朱治 张温 阚泽 朱据',
          kuaiji: '虞翻 贺齐 董袭 赵达',
          yuzhang: '孙奂',
        } },
        { row: 'liubei|刘备|刘备|#2f9a55|96|90', note: '在成都即皇帝位，誓报关羽之仇，丞相诸葛亮留守。', stock: [1.3, 1.3, 1.15], posts: {
          chengdu: '刘备 诸葛亮 刘巴 蒋琬 吴懿 费祎 董允 秦宓 马良 马谡 简雍 杨仪 糜竺 许靖 刘循 庞羲 张裔 陈震 黄夫人 伊籍 向朗 宗预 邓芝 向宠 高翔 郭攸之',
          jiangzhou: '张飞 赵云 张苞 费观 严颜 杨洪 张嶷',
          hanzhong: '魏延 马超 马岱 王平 陈式 杨千万',
          zitong: '霍弋 王连 李严 张翼 费诗 马忠',
          yongan: '黄权 吴班 冯习 沙摩柯 陈到 关兴 傅肜 廖化',
          jianning: '李恢 雍闿:28 爨习 朱褒:35 董和',
        } },
        { row: 'gaoding|高定|高定|#8f6a4a|40|40', note: '越嶲叟帅，据南中之西，益州郡大姓暗相呼应。', stock: [1.5, 1.5, 1.15], posts: {
          yunnan: '高定 孟获:70 祝融:75 孟优 兀突骨 带来洞主',
        } },
      ],
      free: { tianshui: '姜维', wan: '邓艾', jianye: '于禁 葛玄 费栈', yunnan: '吕凯', luoyang: '胡昭' },
      relations: [['cao', 'liubei', -60, '汉贼不两立'], ['sunjian', 'liubei', -55, '荆州之仇'], ['cao', 'sunjian', 10, '孙权称藩'], ['liubei', 'gaoding', -40, '南中不宾'], ['cao', 'zhiyuan', -45, '河西之叛'], ['sunjian', 'gaoding', 20, '']],
      pacts: [],
      dev: { luoyang: [0.8, 0.7], changan: [0.7, 0.6], xuchang: [1.3, 1.25], ye: [1.3, 1.25], shouchun: [0.85, 0.7], xiangyang: [0.85, 0.75], xiapi: [0.85, 0.8], guangling: [0.5, 0.4], wan: [0.95, 0.9], lujiang: [0.6, 0.5], jiangxia: [1.25, 1.2], jiangling: [0.95, 0.9], jianye: [1.25, 1.2], wu: [1.25, 1.25], kuaiji: [1.15, 1.15], yuzhang: [1.15, 1.15], hanzhong: [0.7, 0.45], chengdu: [1.25, 1.15], yongan: [1.1, 1], tianshui: [0.85, 0.75], wuwei: [0.8, 0.7] } },
    { id: 'c257', year: 257, month: 5, name: '三国末年',
      scene: '诸葛诞据寿春讨司马昭，吴军来援；姜维乘机北出骆谷，天下将归于晋。',
      factions: [
        { row: 'sima|司马昭|司马昭|#6a4a9a|48|95', note: '父兄相继执政，大权尽归司马氏，奉天子亲征淮南。', stock: [1, 1, 0.85], posts: {
          luoyang: '司马昭 贾充 裴秀 司马炎 司马孚 王祥 荀勖 山涛 王元姬 辛宪英 刘劭 羊祜 王濬',
          xuchang: '钟会 钟毓 陈泰 曹髦:20 皇甫谧',
          changan: '司马望 唐彬 马钧',
          tianshui: '邓艾 师纂 王颀 诸葛绪',
          wuwei: '胡烈 牵弘 庞会',
          xiangyang: '王昶 州泰',
          wan: '杜预 马隆',
          runan: '王基 石苞 陈骞 胡奋',
          xiaopei: '嵇康',
          puyang: '阮籍',
          chenliu: '高柔',
          guangling: '卫瓘',
          xiapi: '许仪',
          beihai: '刘徽 张政',
          pingyuan: '王浑',
          nanpi: '张虎',
          ye: '司马伷',
          beiping: '张华',
          jinyang: '司马骏',
        } },
        { row: 'zhugedan|诸葛诞|诸葛诞|#c98a2e|62|60', note: '聚众十余万据寿春，积一年之粮，称臣于吴。', stock: [6, 7, 1.6], posts: {
          shouchun: '诸葛诞 文钦:62 文鸯:70 蒋班:58 诸葛靓 唐咨 全怿:55',
        } },
        { row: 'liubei|刘禅|刘禅|#2f9a55|70|72', note: '即位三十四年，姜维连年北伐，国中渐疲。', stock: [1.2, 1.2, 1.1], posts: {
          chengdu: '刘禅 诸葛瞻 董厥 谯周 郤正 陈祗 黄皓 刘谌 宗预 陈寿 黄崇',
          hanzhong: '姜维 张翼 胡济 蒋斌 傅佥 句扶 柳隐 赵广 迷当 治无戴',
          zitong: '廖化 蒋舒:55',
          jiangzhou: '李密 高翔',
          yongan: '罗宪',
          jianning: '霍弋',
          yunnan: '孟琰',
        } },
        { row: 'sunjian|孙亮|孙亮|#c8382c|60|72', note: '年十五始亲政，大将军孙綝专权于朝。', stock: [1, 1, 1], posts: {
          jianye: '孙亮 孙綝:60 张布 韦昭 濮阳兴 华覈 薛莹 孙鲁班',
          lujiang: '丁奉',
          jiangxia: '朱异',
          jiangling: '朱绩 陆抗 吾彦',
          wu: '孙休 周处',
          kuaiji: '钟离牧',
          yuzhang: '沈莹',
          changsha: '陆凯',
          guiyang: '陶璜',
          lingling: '全端',
          wuling: '步阐',
        } },
      ],
      free: { wuwei: '秃发树机能' },
      relations: [['sima', 'zhugedan', -70, '淮南三叛'], ['sima', 'liubei', -60, '汉贼不两立'], ['sima', 'sunjian', -50, ''], ['liubei', 'sunjian', 50, '吴蜀重盟'], ['zhugedan', 'sunjian', 45, '称臣于吴'], ['zhugedan', 'liubei', 10, '']],
      pacts: [['liubei', 'sunjian', 24], ['zhugedan', 'sunjian', 18]],
      dev: { luoyang: [1.15, 1], changan: [0.95, 0.85], xuchang: [1.3, 1.25], ye: [1.3, 1.3], shouchun: [1.3, 1.2], runan: [1.25, 1.2], xiangyang: [0.95, 0.85], guangling: [0.6, 0.45], wan: [1.05, 1], lujiang: [0.7, 0.55], jiangxia: [1.2, 1.15], jiangling: [1.05, 1], jianye: [1.4, 1.35], wu: [1.35, 1.3], kuaiji: [1.2, 1.2], yuzhang: [1.2, 1.2], hanzhong: [0.9, 0.65], chengdu: [1.2, 1.15], yongan: [1.15, 1.05], tianshui: [1, 0.85], wuwei: [1, 0.85], changsha: [1.15, 1.15] } },
  ];

  // 经典名单里 190 年尚未成人的几位：出仕年、家乡、投奔（在 200 年以后的时期里到年头才出场，见 js/debuts.js）
  const LATE = { 诸葛亮: [198, 'xiangyang', '刘备'], 庞统: [198, 'xiangyang', '刘备'], 司马懿: [201, 'luoyang', '曹操'], 陆逊: [200, 'wu', '孙权,孙策'], 凌统: [203, 'wu', '孙权,凌操'], 马良: [202, 'jiangling', '刘备'], 马谡: [208, 'jiangling', '马良,刘备'], 蒋琬: [208, 'lingling', '刘备'], 霍峻: [200, 'jiangling', '刘备'], 吕蒙: [195, 'shouchun', '孙策'], 法正: [198, 'changan', '刘璋'], 孟达: [198, 'changan', '刘璋'], 王平: [212, 'hanzhong', '刘备,曹操'], 邓艾: [222, 'wan', '司马懿'], 姜维: [222, 'tianshui', '诸葛亮,刘禅'], 关平: [205, 'jiangling', '关羽'], 陆绩: [204, 'lujiang', '孙权'], 徐庶: [198, 'xiangyang', '刘备'] };
  // 经典名单中人物的卒年（史有明载；只知大概的取最后见于记载的年份）
  const DIED = { 李典: 215, 孙乾: 215, 简雍: 222, 严颜: 222, 许褚: 230, 徐庶: 234, 臧霸: 232, 文聘: 228, 王修: 218, 高览: 206, 纪灵: 200, 阎象: 200, 樊能: 195, 武安国: 200, 董卓: 192, 吕布: 199, 李儒: 192, 华雄: 191, 李傕: 198, 郭汜: 197, 张济: 196, 樊稠: 195, 徐荣: 192, 张辽: 222, 高顺: 199, 贾诩: 223, 胡轸: 192, 牛辅: 192, 袁绍: 202, 颜良: 200, 文丑: 200, 田丰: 200, 沮授: 200, 审配: 204, 张郃: 231, 逢纪: 202, 郭图: 205, 许攸: 204, 麴义: 195, 曹操: 220, 夏侯惇: 220, 夏侯渊: 219, 曹仁: 223, 曹洪: 232, 乐进: 218, 刘备: 223, 关羽: 220, 张飞: 221, 孙坚: 191, 孙策: 200, 祖茂: 191, 朱治: 224, 袁术: 199, 桥蕤: 197, 公孙瓒: 199, 赵云: 229, 严纲: 191, 田楷: 199, 公孙越: 191, 刘表: 208, 蒯越: 214, 黄祖: 208, 刘焉: 194, 刘璋: 220, 张任: 213, 黄权: 240, 张松: 212, 吴懿: 237, 冷苞: 213, 马腾: 212, 马超: 222, 韩遂: 215, 庞德: 219, 成宜: 211, 陶谦: 194, 糜竺: 221, 曹豹: 196, 陈登: 201, 孔融: 208, 韩馥: 191, 潘凤: 191, 耿武: 191, 沮鹄: 204, 张鲁: 216, 杨任: 215, 杨昂: 215, 张杨: 198, 眭固: 199, 杨丑: 198, 刘繇: 197, 笮融: 197, 薛礼: 195, 张英: 195, 陆康: 195, 陆绩: 219, 诸葛亮: 234, 庞统: 214, 荀彧: 212, 郭嘉: 207, 荀攸: 214, 程昱: 220, 典韦: 197, 于禁: 221, 满宠: 242, 徐晃: 227, 司马懿: 251, 钟繇: 230, 姜维: 264, 周瑜: 210, 鲁肃: 217, 张昭: 236, 吕蒙: 220, 蒋钦: 220, 甘宁: 220, 太史慈: 206, 陆逊: 245, 黄忠: 220, 魏延: 234, 马良: 222, 马谡: 228, 法正: 220, 孟达: 228, 王平: 248, 邓艾: 264, 关平: 220, 周仓: 220, 张绣: 207, 华佗: 208, 蒋琬: 246, 刘巴: 222, 霍峻: 217, 华歆: 232, 王朗: 228, 虞翻: 233, 沙摩柯: 222, 周泰: 223, 韩当: 227, 程普: 210, 黄盖: 215, 凌统: 237, 步骘: 247, 吕岱: 256, 陆凯: 269 };

  // 220 年前后以来的史事（与 SG.EngageData.historical 同格式；中国各时期共用，到了那一月才可能发生）
  const HISTORY = [
    { id: 'h219flood', event: 'flood', date: '219-08', cityKeys: ['xiangyang', 'wan'], p: 0.6, scenario: 'classic', text: '八月霖雨，汉水溢，平地水数丈。' },
    { id: 'h223plague', event: 'plague', date: '223-04', cityKeys: ['jiangling', 'xiangyang'], p: 0.6, scenario: 'classic', text: '魏军久围江陵，会大疫，引还。' },
    { id: 'h228drought', event: 'drought', date: '228-05', cityKeys: ['luoyang', 'chenliu', 'xuchang'], p: 0.5, scenario: 'classic', text: '太和二年五月，大旱。' },
    { id: 'h235plague', event: 'plague', date: '235-01', cityKeys: ['luoyang'], p: 0.6, scenario: 'classic', text: '去冬以来，京都大疫。' },
    { id: 'h242plague', event: 'plague', date: '242-03', cityKeys: ['jianye', 'wu'], p: 0.5, scenario: 'classic', text: '是岁吴地大疫。' },
    { id: 'h253plague', event: 'plague', date: '253-06', cityKeys: ['shouchun', 'lujiang'], p: 0.6, scenario: 'classic', text: '吴军围合肥新城，士卒疲劳，病者大半。' },
    { id: 'h258famine', event: 'drought', date: '258-05', cityKeys: ['shouchun', 'runan'], p: 0.5, scenario: 'classic', text: '淮南久旱，寿春城破之日乃大雨。' },
  ];

  const base = SG.Scenarios.classic, P = SG.People, B = SG.Balance;
  const hash = str => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
  const kin = (a, b) => a[0] === b[0];

  function build(d) {
    const owner = {}, stock = {}, gens = [], notes = {}, factions = [];
    for (const f of d.factions) {
      const [key, , ruler] = f.row.split('|');
      factions.push(f.row); notes[key] = f.note; stock[key] = f.stock || [1, 1, 1];
      for (const c of Object.keys(f.posts)) {
        owner[c] = key;
        for (const t of f.posts[c].split(' ')) {
          const [name, ly] = t.split(':'), x = P.row(name);
          if (!x) throw new Error('periods: unknown officer ' + name);
          const loy = name === ruler ? 100 : ly ? +ly : Math.min(99, 82 + Math.round(hash(name + d.id) * 12) + (kin(name, ruler) ? 5 : 0));
          const mul = stock[key][2], tr = mul > 1 ? Math.round((B.GeneralTroopBase + x.war * B.GeneralTroopPerWar) * mul / 50) * 50 : 0;
          gens.push([name, x.war, x.intel, x.pol, key, c, loy, tr, 0].join('|'));
        }
      }
    }
    for (const c of Object.keys(d.free)) for (const name of d.free[c].split(' ')) { const x = P.row(name); gens.push([name, x.war, x.intel, x.pol, '-', c, 0, 0, 1].join('|')); }
    const cities = base.Cities.map(l => {
      const p = l.split('|'), v = d.dev[p[0]] || [1, 1], s = stock[owner[p[0]]] || [1, 1, 1], r = (x, k, step) => Math.max(step, Math.round(x * k / step) * step);
      for (let i = 4; i <= 6; i++) p[i] = Math.min(999, r(+p[i], v[0], 10));
      p[7] = r(+p[7], v[1], 10000); p[8] = r(+p[8], s[0], 50); p[9] = r(+p[9], s[1], 500);
      return p.join('|');
    });
    return { StartYear: d.year, StartMonth: d.month, Title: d.name, Intro: d.scene + '\n你将选择一位君主，逐鹿中原，一统天下。', Scene: d.scene, period: d.id,
      Cities: cities, Links: base.Links, Factions: factions, Generals: gens, Notes: notes, Relations: d.relations, Pacts: d.pacts };
  }

  // 190 年一期（经典剧本）只补一份君主简介，其余不动
  base.Notes = {
    dong: '挟天子以令天下，西凉铁骑无人能当，却已四海皆敌。',
    yuanshao: '四世三公之后，众推为盟主，手中却只有一郡。',
    cao: '散家财募兵，将良而兵少，四面都是诸侯。',
    liubei: '官小兵微，幸有关羽、张飞誓同生死。',
    sunjian: '起兵长沙，北上讨董，麾下皆百战旧部。',
    yuanshu: '据南阳富庶之地，志大而少远谋。',
    gongsun: '白马义从威震塞外，与袁绍势难两立。',
    liubiao: '单骑入荆州，得蒯氏蔡氏之助，坐拥江汉。',
    liuyan: '求为益州牧，据险自守，渐有自立之意。',
    mateng: '起于凉州，铁骑耐战，东望关中。',
    taoqian: '徐州百姓殷实，仓廪丰足，武备却薄。',
    kongrong: '名重海内，治北海而屡为黄巾所困。',
    hanfu: '冀州粮足兵多，其人却怯，袁绍正在近旁。',
    zhanglu: '以五斗米道聚众，汉中山川险固。',
    zhangyang: '并州旧将，聚兵数千，孤悬北边。',
    liuyao: '宗室名士，受命扬州，立足未稳。',
    lukang: '庐江太守，素有恩信，兵微将寡。',
    menghuo: '南中夷汉所服，地远林深，中原鞭长莫及。',
  };
  const list = [{ id: 'classic', scenario: 'classic', year: base.StartYear, month: base.StartMonth, name: base.Title, scene: '董卓废立天子、专擅朝政，关东诸侯起兵相讨，天下四分五裂。' }];
  for (const d of PERIODS) {
    SG.Scenarios[d.id] = build(d);
    list.push({ id: d.id, scenario: d.id, year: d.year, month: d.month, name: d.name, scene: d.scene });
  }
  list.forEach(Object.freeze);
  SG.Periods = {
    list: Object.freeze(list),
    of(id) { return list.find(p => p.id === id || String(p.year) === String(id)) || null; },
    isChina(id) { return id !== 'world'; },
    died(name) { const x = P.get(name), w = SG.WorldInfo && SG.WorldInfo[name]; return DIED[name] || (x ? x.died : w ? w.died : null) || null; },
    late: LATE,
    history: HISTORY,
  };
})();
