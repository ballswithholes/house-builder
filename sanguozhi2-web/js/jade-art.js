'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 手绘图标表（SG.JadeArt）

   art/icons.webp 是一张 10 × 11 的大图，每格 160 px，放着全部界面图标；ICO 记每个图标在第几格。
   art/it/<图名>.webp 是装备的手绘图；ITEMS 记每张图配给哪些装备（同类装备共用一张，再按编号略调色相，品级光另加）。
   只含数据和拼字符串，Node 可载入。SG.UIIcons.svg / SG.ItemArt.icon 先问这里，没有再画旧的线条图标。
   ========================================================================== */
(function () {
  const W = typeof window !== 'undefined' ? window : globalThis;
  const SG = (W.SG = W.SG || {});
  // 各画面自己注入的样式一律排在皮肤（css/jade.css）前面，皮肤才能统一改它们的样子
  if (typeof document !== 'undefined' && document.head) {
    const skin = document.querySelector('link[href*="jade.css"]'), add = document.head.appendChild.bind(document.head);
    if (skin) document.head.appendChild = n => (n && n.tagName === 'STYLE' && skin.parentNode === document.head ? document.head.insertBefore(n, skin) : add(n));
  }
  const COLS = 10, ROWS = 11;
  const ICO = {"gr.health":22,"develop":0,"develop.land":1,"develop.industry":2,"develop.town":3,"recruit":4,"train":5,"search":6,"hire":7,"move":8,"transport":9,"diplomacy":10,"ally":11,"discord":12,"persuade":13,"attack":14,"reward":15,"trade":16,"trade.buy":17,"trade.sell":18,"appoint":19,"market":20,"title":21,"harvest":17,"stageUp":23,"month":24,"endMonth":25,"build":26,"caravan":27,"explore":28,"gift":29,"marriage":30,"tribute":31,"hostage":32,"truce":33,"tradepact":34,"submit":35,"mission":36,"generals":37,"factions":38,"chronicle":39,"settings":40,"menu":41,"gold":18,"food":17,"token":42,"city":43,"troops":44,"prestige":45,"missions":36,"calendar":24,"war":46,"intel":47,"pol":21,"training":48,"loyalty":49,"level":50,"combo":51,"tactic":52,"special":53,"formation":54,"bonds":11,"history":55,"guandao":56,"shield":57,"armour":58,"helmet":59,"horse":60,"book":61,"bow":62,"play":60,"save":63,"load":64,"dossier":65,"help":66,"gate":67,"music":68,"eye":69,"camera":70,"hand":71,"access":55,"voice":72,"filter":73,"sort":74,"list":65,"grid":54,"mirror":6,"lock":75,"tourney":76,"trophy":77,"bracket":38,"spring":78,"summer":79,"autumn":80,"winter":81,"ev-wave-breach":82,"ev-cracked-sun":83,"ev-locust-cloud":84,"ev-miasma":85,"ev-split-ground":86,"ev-golden-sheaf":17,"ev-snow-skull":87,"ev-nilometer":88,"ev-snowflake":89,"ev-masked-blade":90,"ev-bundle-road":91,"ev-two-seals":92,"ev-raised-spears":93,"ev-roof-flame":94,"ev-singing-scroll":95,"ev-staff-gourd":96,"ev-yellow-edict":36,"ev-broom-star":97,"ev-qilin":98,"ev-turned-banner":35,"ev-whisper":99,"ev-crossed-spears":14,"ev-wine-jue":10,"ev-book-bundle":100,"ev-far-moon":101,"ev-gauntlet":46,"ev-peach-blossom":78,"ev-brush-stand":102,"ev-broken-tally":103,"ev-scroll-map":28,"ev-lantern":66,"ev-wen-hall":104,"ev-envoy-gate":67,"x-storm":105,"x-fireworks":106,"x-foreign":107,"x-bell":108,"x-umbrella":109};
  const ITEMS = {
    a0: 'han_dao han_dao_30lian han_dao_fine han_duandao nm_mandao ko_huantou ko_huantou_u st_hudao st_hudao_u ta_fudao sa_dao sa_jindao',
    a1: 'jinglu qixingdao benchu_hengdao guding jincuodao bingzhou_dao silla_huantou langshou_dao wuhuan_dao tiannv_dao cuoling_dao shabwa_dao xintinghou baipi_dao puyuan_dao',
    a10: 'han_tiefu yi_qingshi ko_fu st_hufu ku_sagaris in_parashu pe_tabar ro_securis ce_fu ge_fu ge_fu_u nanyue_yue',
    a11: 'ro_gladius ro_hispan ro_mainz bilbilis',
    a12: 'han_jian_yuju han_leiju ku_changjian ku_changjian_u pe_jian ro_spatha ro_spatha_u ce_changjian ce_renxing ge_jiaohuo sm_changjian yuchang',
    a13: 'in_asi in_nistrimsa aressword simha_jian caledonia_jian bosporus_jian hasding_jian satavahana_jian margiane',
    a14: 'wa_tachi wa_tachi_u zhongping_dao',
    a15: 'han_sangucha pishamen sanjian_dao',
    a16: 'ku_xianggou in_ankusha huvishka_gou',
    a17: 'han_shouji han_twinji han_shouji_u taishici_ji',
    a18: 'han_twindao',
    a19: 'qizhidao',
    a2: 'han_zhanma han_zhanma_u huchi_dao shangfang_zhanma',
    a3: 'han_yue han_yue_u nm_tongyue kaishan_fu',
    a4: 'han_ji han_ji_qi han_gouji han_cheji han_tiege han_cuojin_ge nm_tongzhuo wa_tongge wa_guangge ko_ji',
    a5: 'han_shuo han_shuo_u st_qimao ku_lance ku_lance_u pe_kontos pe_kontos_u ar_qimao ro_contus sm_kontos sm_kontos_u',
    a6: 'han_zhui nm_jili st_chui ku_quanzhang in_gada pe_gurz',
    a7: 'gorz donar anahita_zhang arbela_chui jili_guduo',
    a8: 'han_tiebian han_zhujiebian huanggai_bian',
    a9: 'han_jie han_jiuzhang han_tongshu han_ting han_chuyou han_jiujiezhang ge_mubang clava yizhou_maojie jiaozhou_jie',
    b0: 'kusanagi yitian bajun_yuju danyang_jian kongsheng_jian tianshi_jian muping_jian chiyu_jian guizhi_jian shanshan_jian amirani_jian edessa_jian marib_jian charax_jian faw_jian shuangyu_jian lanka_jian paratarajas_jian qinggang zhanshe zhanlu taia yuenv longyuan wanfeng',
    b1: 'lughspear liangrenmao fubo_mao guangxing_mao tianshan_mao linyi_mao shamash_mao zafar_mao aksum_mao gapt_mao baquates_mao sarvak_mao murugan_vel yajiao hutou bawangqiang kandake_mao',
    b10: 'han_bizhang han_juezhang han_qiangnu nm_nu sa_nu',
    b11: 'han_lunjin wa_zhaotou ta_humao ku_jianmao ar_toujin ge_suebian chijize',
    b12: 'han_wuguan han_heguan nm_yugu yi_yuguan ko_niaoyu st_yingyu ro_centurion ce_jiaokui',
    b13: 'han_jinxian han_sanliang ko_zhefeng in_turban',
    b14: 'han_doumou ko_tiezhou st_pikui pe_jiankui ro_galea ce_tongkui ge_tiekui sm_jiankui',
    b15: 'gladiator_helm cavalry_mask',
    b16: 'olympia_crown',
    b17: 'han_shenyi han_hechang ku_jinpao shujin_pao tyrian_robe',
    b18: 'nm_hupi yi_lupi af_baopi ce_woad ge_langpi mo_baopi nemean',
    b19: 'hatra_pots',
    b2: 'han_changdao han_hushou',
    b3: 'han_gouxiang nm_tengpai wa_mudun ko_mudun sa_dun ar_pidun ro_clipeus ro_parma ce_dun ce_caetra ge_caihui mo_xiangpi',
    b4: 'han_qidun in_niupi af_pidun ro_scutum ge_liujiao',
    b5: 'ancile',
    b6: 'han_xiedan han_toushi nm_biao sa_biao ar_biao af_biao ro_pilum ro_funda ro_lancea ce_gaesum ce_sling ge_toqiang mo_biao mo_biao_u',
    b7: 'zhurong_feidao',
    b8: 'lasso',
    b9: 'han_jiaogong han_zhegong han_fanruo han_wuhao han_qibei nm_zhugong wa_mugong wa_mugong_u yi_shigong yi_changgong ko_gong ko_tangong ko_mogong st_jiaogong st_mingdi ta_gong ta_gong_u ku_gong ku_gong_u sa_gong in_zhugong in_zhugong_u in_jiaogong pe_gong pe_huima ar_qaws ar_bostra af_zonglv af_gong ro_gong ro_hamian ge_gong sm_gong mo_gong',
    c0: 'wa_guantou st_zhanpao sa_jibei in_mianjia af_baipao ro_subarmalis ce_gewen mo_doupeng',
    c1: 'xijia',
    c10: 'ce_covinnus',
    c11: 'han_maikai sm_ma nisaean',
    c12: 'shenshou',
    c13: 'st_jinpai ku_qingjin ku_jinbi sa_xijiao sa_daimao sa_jinding af_xijiao ro_bulla ce_torc ge_hupo ge_bangzhui sm_jinshi kannagi antonine_aureus',
    c14: 'han_yaqi st_mawei pe_longqi ro_vexillum kaviani xianzhenying aquila_xiv draco',
    c15: 'han_lunyu han_simin han_guanzi han_yantie han_kaogong ta_mudu ta_faju ku_huapi in_falun ro_columella ro_vitruvius bardaisan_shu jiuzhang fansheng ptolemy_geo',
    c16: 'han_pigu nm_tonggu yi_mugu in_muracu ar_daff kuiniugu',
    c17: 'han_yubi',
    c18: 'han_jinchuang han_bencao in_caraka qingnang galen',
    c19: 'pe_kariz mengde_xinshu fanman_bo kongzixie',
    c2: 'han_yulin ta_qiucijia ku_linjia pe_linjia ro_squamata sm_tielin hoof_armour',
    c3: 'ro_hamata ce_suozi',
    c4: 'han_liangdang ko_banjia ro_musculata gaya_ironarmour',
    c5: 'pe_juzhuang ar_palmyra_cat sm_juzhuang dura_horsearmour',
    c6: 'ro_segm',
    c7: 'nm_dianma ko_guoxia ce_xiaoma asturcon',
    c8: 'st_tuotuo ta_tuo ku_tuo ar_tuo ar_xuntuo af_tuo',
    c9: 'nm_xiang ku_xiang sa_xiang in_xiang af_xiang tiejia_xiang',
    d0: 'han_qin wa_koto in_yal zhoulangqin jiaowei_qin',
    d1: 'han_konghou ta_pipa pe_barbat',
    d10: 'sa_chenxiang pe_anxixiang ar_ruxiang ar_moyao',
    d11: 'antaeus himantes nomi_obi',
    d12: 'st_hujia ro_cornu ce_haojiao deskford',
    d13: 'jinfanling',
    d14: 'af_banzhi ro_signet sulayman',
    d15: 'in_hujiao ce_jinlian',
    d16: 'nm_zhubei ko_lelang_qi af_xiangya ro_yixiang ge_fuwenshu solokha_comb citrus_table',
    d17: 'ro_boli ro_putaojiu daqin_liuli',
    d18: 'sm_tamga diploma',
    d19: 'dagda_harp',
    d2: 'wa_mirror',
    d3: 'ku_foxiang af_shishen kanishka_casket',
    d4: 'pe_huotan elagabal_stone',
    d5: 'han_sinan ro_groma huntianyi',
    d6: 'han_lihua ko_tieting ro_dolabra fanche shuipai wootz',
    d7: 'han_suanchou',
    d8: 'yi_beizhu in_zhenzhu mo_tuoniao hepu_zhu',
    d9: 'han_shujin ko_diao wuxing_hubo',
    t0: 'han_jian han_bishou han_changjia nm_yizige wa_tongjian ko_tiejian st_duanjian ta_jian pe_duanjian ar_sayf af_tiejian sm_duanjian mo_jian',
    t1: 'han_mao han_mao_jizhu han_pi han_changsha han_qiumao han_yimao han_jijin nm_tongmao nm_shizhai wa_tiemao wa_mao_u yi_lujiao yi_lujiao_u ko_tiemao ko_huimao st_wuhuanmao ta_mao ta_mao_u sa_mao sa_mao_u in_vel ar_rumh af_mao af_mao_u ro_hasta ro_praetorian ce_mao ce_kuanmao ge_framea ge_framea_u mo_mao',
    t10: 'han_zhajia ko_zhajia',
    t12: 'han_ma han_liangma ko_fuyuma st_ma st_wusunma ta_yanqima ku_daxiama ku_dawanma in_ma pe_ma ar_ma ro_ma ro_kapaduoxiya ge_ma mo_ma mo_numidia',
    t13: 'tianma zhaoye jueying baima dilu xiji',
    t14: 'chitu',
    t15: 'han_gangmao wa_magatama ta_yu in_lvzhu',
    t16: 'han_liutao han_wuzi han_simafa han_sanlue in_dhanurveda ro_onasander ro_arrian taiping sunzi taigong arthashastra frontinus',
    t17: 'tongbenma',
    t2: 'qinglong fengzui wanren_dao',
    t3: 'shemao tieji_shemao',
    t4: 'han_twinjian shuanggu songwen_jian shuangtieji zumao_dao ganjiang_moye',
    t5: 'fangtian jizhou_ji liaodong_ji',
    t6: 'sheri hundiangong aethiopsbow zhumeng_gong baoshen_gong chera_gong baodiao mingdi hushi_shinu palmyra_bow',
    t7: 'han_fan han_fan_he han_zhuwei baiyushan',
    t8: 'han_pijia nm_xipi wa_mujia st_pijia ta_pijia ar_tuopi',
    t9: 'kebineng_jia',
    u1: 'shikui xiaobawang_doumou',
    u2: 'ku_crown sa_jinye in_mukuta pe_tiara af_jinguan ro_guiguan buyao_guan tillya_crown',
    u3: 'han_xidun',
    u5: 'lujiang_nu anyang_nu dahuang_nu heron_nu yuanrong_nu',
    u6: 'han_tongyin han_yinyin chuanguoxi tianfuyin huiwang_yin wonu_jinyin dianwang_yin guangling_xi',
    u7: 'vajra',
    u8: 'nm_tengjia wugetengjia',
  };
  const BY = Object.create(null);
  for (const p of Object.keys(ITEMS)) for (const id of ITEMS[p].split(' ')) BY[id] = p;
  const SLOT = { weapon: 't0', offhand: 'u3', armour: 't10', helmet: 'b14', mount: 't12', treasure: 't15' };
  const hash = s => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
  const base = () => (SG.ART_BASE || 'art/');
  // 治世（和平玩法）的物料、货物、城的定位：art/goods.webp（10 × 2，design-v4/growth2/icons 雕成实物再拍照上色）；已有手绘图的直接沿用
  const GOODS = ['wood', 'ore', 'hide', 'rattan', 'bar', 'shaft', 'tip', 'spear', 'xbow', 'rarmour', 'harness', 'elephant', 'g.cloth', 'g.food', 'g.metal', 'g.spice', 'g.ware', 'camp', 'port'], GROWS = 2;
  const ICO2 = {}; GOODS.forEach((k, i) => { ICO2['gr.' + k] = i; });
  Object.assign(ICO, { 'gr.horse': 60, 'gr.camel': 27, 'gr.bow': 62, 'gr.armour': 58, 'gr.g.beast': 60, 'gr.g.jewel': 31, 'gr.g.letters': 65, 'gr.treasure': 107, 'gr.know': 63, 'gr.cult': 68, 'gr.star': 50,
    'gr.farm': 1, 'gr.market': 20, 'gr.acad': 100, 'gr.temple': 23, 'gr.smith': 2, 'gr.wall': 43, 'gr.house': 3, 'gr.granary': 0, 'gr.emporium': 20, 'gr.learning': 100, 'gr.forge': 2, 'gr.stronghold': 67,
    'gr.gov': 7, 'gr.eng': 26, 'gr.mer': 27, 'gr.sch': 61, 'gr.env': 8, 'gr.sea': 69, 'gr.gen': 37, 'gr.dri': 5, 'gr.fgt': 46, 'gr.rumour': 99, 'gr.lair': 90, 'gr.wish': 29, 'gr.favour': 103, 'gr.league': 38, 'gr.fair': 77, 'gr.book': 95, 'gr.work': 104 });
  ICO2['gr.harbour'] = ICO2['gr.ship'] = ICO2['gr.port']; Object.assign(ICO, { orders: 36, titles: 21, map: 28, defense: 57 });
  // 百家之学：每门技艺一张现成的画（数字 = icons.webp 的一格，g.* = goods.webp，其余 = art/it 的一件器物）
  const TK = { tuntian: 93, niugeng: 0, fanche: 1, shuiqu: 11, shuidui: 'g.food', changping: 9, xuanzhong: 17, beitang: 79, sangma: 'g.cloth', shanghan: 'c18', shuipai: 'd4', lingji: 'd9', bailian: 2, qingci: 'g.ware', qizuo: 'c1', guiju: 'tip', muniu: 'c10', yingzao: 26, liannu: 'b10', louchuan: 'a15',
    yizhan: 60, quanqi: 34, duliang: 16, zhubi: 18, yantie: 'g.metal', hanghui: 20, guanxing: 40, hushang: 44, dizhan: 3, yiguan: 69, jiupin: 21, xinlv: 61, junxue: 100, zhiji: 63, huji: 74, xingren: 8, liyue: 108, zhenji: 49, chaju: 7, xiushi: 64,
    bingfa: 47, mashi: 't12', qiangnu: 'u5', chongche: 'a7', fengsui: 77, liangma: 't13', zizhong: 91, jiafang: 't10', bazhen: 54, shuijun: 90, zhinan: 'd5', ondol: 'b19', kofun: 'd2', zhushuicao: 'c7', karez: 83, wootz: 'a14', cataphract: 'c11', marib: 82, nilometer: 88, concrete: 43, clinker: 'port', monsoon: 105 };
  for (const k in TK) { const v = TK[k]; if (typeof v === 'number') ICO['gr.t.' + k] = v; else if (ICO2['gr.' + v] !== undefined) ICO2['gr.t.' + k] = ICO2['gr.' + v]; }
  SG.JadeArt = {
    COLS, ROWS, ICO, ITEMS,
    has(id) { return id in ICO || id in ICO2; },
    // 图标的内容：64 × 64 视窗里只露出大图的一格
    inner(id) {
      const n = ICO[id];
      if (n === undefined) {
        const m = ICO2[id]; if (m === undefined) return '';
        return '<svg x="0" y="0" width="64" height="64" viewBox="' + m % COLS * 64 + ' ' + ((m / COLS) | 0) * 64 + ' 64 64" overflow="hidden"><image href="' + base() + 'goods.webp" width="' + COLS * 64 + '" height="' + GROWS * 64 + '" preserveAspectRatio="none"/></svg>';
      }
      const c = n % COLS, r = (n / COLS) | 0;
      return '<svg x="0" y="0" width="64" height="64" viewBox="' + c * 64 + ' ' + r * 64 + ' 64 64" overflow="hidden"><image href="' + base() + 'icons.webp" width="' + COLS * 64 + '" height="' + ROWS * 64 + '" preserveAspectRatio="none"/></svg>';
    },
    it(v) { return base() + 'it/' + v + '.webp'; },   // 直接取一张器物图
    techUrl(id) { const v = TK[id]; return typeof v === 'string' && ICO2['gr.' + v] === undefined ? base() + 'it/' + v + '.webp' : ''; },
    picture(id, slot) { if (String(id).slice(0, 3) === 'mk:') id = id.split(':')[3]; return BY[id] || SLOT[slot] || 't15'; },
    itemUrl(id, slot) { return base() + 'it/' + SG.JadeArt.picture(id, slot) + '.webp'; },
    // 同一张图配给几件装备时略调色相与明暗，神品、天宝保持原色
    tint(id, tier) {
      if (tier >= 3) return '';
      const h = hash(id);
      return 'hue-rotate(' + ((h % 31) - 15) + 'deg) saturate(' + (tier ? 1 : .82) + ') brightness(' + (0.94 + (h >> 5) % 13 / 100).toFixed(2) + ')';
    },
  };
})();
