'use strict';
/* ==========================================================================
   Great battles: twenty generals against twenty, the most that ever meet (RT.MOST). RT.big = 1 switches every scene to them.
     PEOPLE   who joins the thirteen who have a body of their own: name, whose body he borrows for now, in which colours (hue 0..1, tone 0 as it is, 1 darker, 2 paler, 3 lighter), his troop, and his four skills
   Nobody has the skills of another: every one is a mixture of his own (one skill of each of four generals), his ultimate has its own name, and its evolved form too.
     RT.MIX[id] = [whose first, whose second, whose always, whose ultimate]     pictures, poses, sounds and effects come from there (RT.fx(G, i))
   ========================================================================== */
(function () {
  const G0 = typeof window !== 'undefined' ? window : globalThis, RT = G0.RT, K = RT.SKILLS, H = RT.HEROES, PI = Math.PI, P = RT.Sim.prototype; RT.MOST = 20;
  // id: [zh, en, body, hue, tone, own first, second, always, ultimate, [ultimate], [evolved]]
  const PEOPLE = {
    weiyan: ['魏延', 'Wei Yan', 'zhangliao', 0.36, 0, 'huangdao xiahoudun xiahoudun lubu', ['Rebel Bone', '反骨狂刀'], ['Who Dares Kill Me', '谁敢杀我']],
    jiangwei: ['姜维', 'Jiang Wei', 'zhaoyun', 0.80, 0, 'zhaoyun guanyu simayi zhaoyun', ['Nine Campaigns', '九伐中原'], ['Heart without Fear', '胆大如斗']],
    madai: ['马岱', 'Ma Dai', 'machao', 0.42, 0, 'machao lubu machao machao', ['Steppe Storm', '西凉突骑'], ['I Dare', '吾敢杀汝']],
    guanping: ['关平', 'Guan Ping', 'zhaoyun', 0.72, 1, 'guanyu guanyu guanyu huangdao', ['Son of the Tiger', '虎父虎子'], ['Heir of the War God', '武圣之子']],
    zhoucang: ['周仓', 'Zhou Cang', 'dianwei', 0.50, 0, 'dianwei dianwei dianwei xiahoudun', ['The Blade Bearer', '扛刀力士'], ['Faster than Horses', '飞毛神行']],
    yanyan: ['严颜', 'Yan Yan', 'huangzhong', 0.92, 0, 'huangzhong huangzhong huangzhong huangzhong', ['The Headless General', '断头将军'], ['Never on His Knees', '宁死不屈']],
    wangping: ['王平', 'Wang Ping', 'caocao', 0.36, 0, 'caocao zhangfei dianwei caocao', ['The Flying Army', '无当飞军'], ['The Unmatched', '天下无当']],
    pangtong: ['庞统', 'Pang Tong', 'simayi', 0.30, 0, 'zhugeliang zhugeliang zhugeliang zhugeliang', ['Chain the Ships', '连环计'], ['The Young Phoenix Rises', '凤雏展翼']],
    xushu: ['徐庶', 'Xu Shu', 'liubei', 0.28, 0, 'simayi liubei zhugeliang liubei', ['Break the Eight Gates', '破八门金锁'], ['A Friend for Life', '走马荐诸葛']],
    fazheng: ['法正', 'Fa Zheng', 'simayi', 0.62, 1, 'caocao simayi simayi simayi', ['The Dingjun Plan', '定军奇谋'], ['Every Debt Repaid', '有仇必报']],
    huojun: ['霍峻', 'Huo Jun', 'xiahoudun', 0.42, 0, 'xiahoudun xiahoudun guanyu dianwei', ['Eight Hundred at Jiameng', '葭萌八百'], ['One Man, One Wall', '一人成城']],
    shamoke: ['沙摩柯', 'Shamoke', 'dianwei', 0.40, 3, 'huangzhong dianwei xiahoudun zhangliao', ['War Cry of Wuxi', '五溪战吼'], ['Ghosts of the Five Streams', '五溪鬼神']],
    wuyi: ['吴懿', 'Wu Yi', 'zhangfei', 0.90, 1, 'liubei zhangfei caocao zhangfei', ['Hold the Pass', '据关死守'], ['The Pass is Shut', '一关当之']],
    sunquan: ['孙权', 'Sun Quan', 'caocao', 0.94, 1, 'caocao caocao liubei zhangfei', ['Lord of the Southeast', '坐断东南'], ['The Tiger Hunter', '亲射虎']],
    severus: ['塞维鲁', 'Septimius Severus', 'xiahoudun', 0.38, 0, 'guanyu xiahoudun dianwei caocao', ['Testudo', '龟甲阵'], ['Eternal Rome', '永恒罗马']],
    ardashir: ['阿尔达希尔', 'Ardashir I', 'zhangliao', 0.04, 3, 'machao zhaoyun machao machao', ['Charge of the Cataphracts', '铁甲骑冲阵'], ['King of Kings', '万王之王']],
    gogukcheon: ['故国川王', 'King Gogukcheon', 'xiahoudun', 0.76, 1, 'dianwei lubu zhangliao lubu', ['Axe of Goguryeo', '高句丽战斧'], ['The Rout at Jwawon', '坐原大捷']],
    yamatotakeru: ['日本武尊', 'Yamato Takeru', 'lubu', 0.66, 2, 'zhaoyun guanyu zhaoyun zhaoyun', ['The Grass Cutter', '草薙之剑'], ['The White Bird', '化作白鸟']],
    karikala: ['迦梨迦罗', 'Karikala Chola', 'machao', 0.08, 1, 'lubu zhangfei lubu huangdao', ['Stamp of the Elephant', '象王踏地'], ['Lord of the Kaveri', '高韦里之主']],
    fionn: ['芬恩', 'Fionn mac Cumhaill', 'machao', 0.72, 0, 'zhangfei zhaoyun liubei xiahoudun', ['Fury of the Fianna', '费奥纳之怒'], ['Salmon of Wisdom', '智慧之鲑']],
    kebineng: ['轲比能', 'Kebineng', 'zhangliao', 0.48, 0, 'huangzhong lubu machao huangzhong', ['Rain from the Steppe', '鲜卑箭雨'], ['The Wolves are Out', '草原狼群']],
    huvishka: ['胡维色迦', 'Emperor Huvishka', 'caocao', 0.80, 0, 'liubei caocao liubei zhugeliang', ['Fire of Kushan', '贵霜圣火'], ['A Thousand Gods', '千神降临']],
    fanshiman: ['范师蔓', 'King Fan Shiman', 'lubu', 0.12, 1, 'guanyu dianwei caocao guanyu', ['Flood of the Mekong', '湄公河怒涛'], ['Great King of Funan', '扶南大王']],
    gadarat: ['加达拉特', 'King Gadarat', 'zhangliao', 0.92, 1, 'zhangliao zhangliao zhangliao zhangliao', ['Lion of Aksum', '阿克苏姆雄狮'], ['Red Sea Storm', '红海风暴']],
    amgoka: ['安归伽', 'King Amgoka', 'simayi', 0.28, 3, 'caocao zhugeliang simayi simayi', ['Mirage', '海市蜃楼'], ['The Black Sandstorm', '大漠黑风']],
    sakara: ['萨迦罗', 'Sakara', 'machao', 0.98, 3, 'xiahoudun machao machao machao', ['Riders in Gold', '塞种金骑'], ['The Golden Man', '金人下凡']],
    eulpaso: ['乙巴素', 'Eul Paso', 'liubei', 0.74, 2, 'simayi zhugeliang zhugeliang liubei', ['Grain for the People', '赈贷万民'], ['Peace under Heaven', '国泰民安']]
  };
  // skills that tell the story of one man get a plain name in the hands of another
  const PLAIN = { guanyu1: ['Swift Cut', '疾斩'], guanyu2: ['Steadfast', '坚毅'], zhangfei1: ['Long Thrust', '长刺'], zhangfei2: ['Hot Blood', '热血'], liubei0: ['Kind Words', '抚慰'], liubei1: ['Twin Blades', '双刃'], liubei2: ['Beloved', '得人心'], zhaoyun0: ['Lunge', '突刺'], zhaoyun1: ['Turn the Blade', '拨挡'], huangzhong2: ['Steady Hand', '稳手'], huangdao0: ['Great Cleave', '大劈'], huangdao2: ['Hardened', '老练'], machao0: ['Iron Charge', '铁骑'], machao2: ['Splendid Riders', '精骑'], zhugeliang1: ['Confusion', '乱心计'], caocao1: ['Rest and Water', '休整'], xiahoudun1: ['Come and Get Me', '挑战'], xiahoudun2: ['Thorns', '反刺'], dianwei2: ['Bodyguard', '护卫'], simayi1: ['Draining Glance', '摄魂'], lubu0: ['Sky Piercer', '横扫'], lubu1: ['Through the Ranks', '穿阵'], lubu2: ['Blood Thirst', '嗜血'], dianwei0: ['Whirlwind', '旋风'], simayi0: ['Bitter Frost', '寒霜'], zhangliao0: ['Raid', '突袭'] };
  RT.MIX = {}; const join = RT.join = (id, [zh, en, as, hue, tone, mix, ult, evo]) => {
    const M = RT.MIX[id] = mix.split(' '), B = H[as], C = K[M[3]].col; H[id] = Object.assign({}, B, { zh, en, id, as, hue, tone });
    K[id] = { col: C, pref: K[M[0]].pref, mix: M, s: M.map((q, i) => { const p = K[q].s[i], n = i === 3 ? ult : PLAIN[q + i] || p.n, o = Object.assign({}, p, { n }); if (i === 3 && p.evo) o.evo = Object.assign({}, p.evo, { n: evo }); return o; }) }; const Q = K[id], e = Q.s[3].evo; if (e) Q.evo = Object.assign({}, Q, { s: [Q.s[0], Q.s[1], Q.s[2], e] });
  }; for (const id in PEOPLE) join(id, PEOPLE[id]); RT.PEOPLE = PEOPLE; RT.PLAIN = PLAIN;
  // whose picture, pose, sound and effect: [id, i]
  RT.fx = (G, i) => { const m = RT.MIX[G.id]; return m ? m[i] : G.sid || G.id; };

  // ================================================================ the armies ==
  // attackers of a city, its defenders; the open field left and right (rows from the front to the back)
  const rows = (R, x0, dx, face) => { const o = []; R.forEach((r, k) => { const n = r.length, w = r.some(q => q[1] === 'horse') ? 5.0 : 4.0, z0 = -(n - 1) / 2 * w; r.forEach((q, i) => o.push([q[0], q[1], x0 + face * -k * dx, 0.4 + z0 + i * w, q[2] || (q[1] === 'horse' ? 'wedge' : 'line')])); }); return o; };
  const SHU = [[['guanping', 'shield'], ['zhangfei', 'spear'], ['zhoucang', 'shield'], ['liubei', 'shield'], ['wangping', 'spear'], ['huojun', 'shield'], ['wuyi', 'spear']], [['jiangwei', 'spear'], ['huangzhong', 'bow'], ['yanyan', 'bow'], ['zhugeliang', 'bow'], ['pangtong', 'bow'], ['fazheng', 'bow'], ['shamoke', 'spear']], [['guanyu', 'horse'], ['madai', 'horse'], ['xushu', 'horse'], ['weiyan', 'horse'], ['machao', 'horse'], ['zhaoyun', 'horse']]];
  const WEI = [[['severus', 'shield'], ['zhangliao', 'spear'], ['dianwei', 'shield'], ['karikala', 'spear'], ['fanshiman', 'shield'], ['gogukcheon', 'spear'], ['yamatotakeru', 'shield']], [['fionn', 'spear'], ['simayi', 'bow'], ['kebineng', 'bow'], ['eulpaso', 'bow'], ['amgoka', 'bow'], ['huvishka', 'bow'], ['gadarat', 'spear']], [['xiahoudun', 'horse'], ['ardashir', 'horse'], ['caocao', 'horse'], ['sunquan', 'horse'], ['sakara', 'horse'], ['lubu', 'horse']]];
  RT.BIG = {
    storm: [rows(SHU, -21.2, 3.2, 1).concat([['engineer', 'crew', -21.4, 14.6, 'line', 18]]), [
      ['xiahoudun', 'horse', -4.2, 6.2], ['ardashir', 'horse', -4.2, -5.0], ['zhangliao', 'spear', -3.6, 0.5], ['severus', 'shield', 3.2, 2.7], ['gogukcheon', 'spear', 3.2, -1.8], ['dianwei', 'shield', 5.4, 0.5], ['fanshiman', 'shield', 8.2, 6.6], ['karikala', 'spear', 8.2, -5.8], ['yamatotakeru', 'shield', 12.6, 3.6], ['fionn', 'spear', 12.6, -2.6], ['gadarat', 'spear', 15.6, 0.5], ['sunquan', 'horse', 11.5, 10.6], ['lubu', 'horse', 11.5, -9.6], ['sakara', 'horse', 17.6, 6.6],
      ['simayi', 'bow', 6.4, 0.5], ['kebineng', 'bow', 3.4, 6.6, 'line', 10, -4.4], ['amgoka', 'bow', 3.4, -6.0, 'line', 10, 5.6], ['huvishka', 'bow', 9.4, 0.5], ['eulpaso', 'bow', 18.4, -4.6], ['caocao', 'shield', 23.2, 0.5]]],
    field: [rows(SHU, -14.6, 3.2, 1), rows(WEI, 14.6, 3.2, -1)]
  };
  // two of the twenty come later: the relief of a city, the reserves in the open field
  RT.LATE = { relief: ['lubu', 'sakara'], field: [['machao', 'madai'], ['lubu', 'sakara']] };
  const own = { muster: RT.muster, army: RT.ARMY, farmy: RT.FARMY, eng: RT.ENGINES, relief: RT.RELIEF, fres: RT.FRES, drill: RT.FDRILL };
  const wide = [{ k: 'ram', x: -17.0, z: 0.5 }, { k: 'ladder', x: -17.4, z: -5.2 }, { k: 'ladder', x: -17.4, z: -6.1 }, { k: 'ladder', x: -17.4, z: 3.6 }, { k: 'ladder', x: -17.4, z: 8.4 }, { k: 'ladder', x: -17.4, z: -8.2 }, { k: 'tower', x: -17.2, z: -3.0 }, { k: 'tower', x: -17.2, z: 6.0 }, { k: 'treb', x: -19.4, z: 14.0 }, { k: 'treb', x: -19.4, z: 16.4 }, { k: 'treb', x: -19.4, z: -14.0 }, { k: 'treb', x: -19.4, z: -16.4 }];
  // a great siege has its own weights (check/big.js): four trebuchets hit gate and wall, six groups of bows shoot at one stretch of battlements, so gate and walls take more and shelter whoever stands on them or behind them
  // rise: twenty strong ultimates against one gate weigh more with every level above 12, so the shelter grows with them
  // slow: in the open field every blow of a great battle does less, or half of four hundred men are down before the player has found his generals
  RT.BIG.bal = { gate: 60000, weak: 80000, home: 1.5, bow: 1.85, tower: 0.52, shelter: 0.73 }; RT.BIG.slow = 0.36; RT.BIG.rise = 0.020; RT.BIG.drill = [1.17, 1]; const bal = { gate: RT.BAL.gate, weak: RT.BAL.weak, home: RT.BAL.home, bow: RT.BAL.bow, tower: RT.BAL.tower, shelter: 1 };
  const world = RT.world; RT.world = function () { RT.levy(); return world.apply(this, arguments); };
  const SP = RT.Sim.prototype, hurt = SP.hurt; SP.hurt = function (u, t, d) { const g = this.W.goal; if (g && RT.BAL.shelter < 1 && t && t.side === g.own && (t.lay || t.x > this.W.wallX - 1.2)) arguments[2] = d * (this.shel || (this.shel = RT.BAL.shelter - RT.BIG.rise * Math.max(0, this.gens.reduce((a, G) => a + (G.sk ? G.sk.lv : 12), 0) / this.gens.length - 12))); else if (!g && RT.big && this.F) { const F = this.F, k = F.now ? Math.min(1, (F.now[0] + F.now[1]) / (F.n0[0] + F.n0[1])) : 1; arguments[2] = d * (RT.BIG.slow + (1 - RT.BIG.slow) * (1 - k) ** 3); } return hurt.apply(this, arguments); };
  // never the whole garrison: three groups of riders and two on foot go out to burn the trebuchets, the others hold the walls
  const raids = SP.raids; SP.raids = function (gs, ...a) { if (gs.length <= 8) return raids.call(this, gs, ...a); const U = this.units, ride = G => { const L = this.alive(G); return U[L[L.length - 1]].mount; }, out = G => G.mode === 'raid' || G.mode === 'home' || G.mode === 'sally', R = gs.filter(ride).slice(0, 3), F = gs.filter(G => !ride(G) && !G.up).slice(0, 2); return raids.call(this, gs.filter(G => R.includes(G) || F.includes(G) || out(G)), ...a); };
  // which armies count now: before every muster, and for the menu
  RT.levy = () => {
    const field = RT.ground === 'field', b = !!RT.big, D = RT.me === 1 && !field, late = b && (field ? RT.LATE.field.flat() : D ? RT.LATE.relief : []), cut = L => L.filter(q => !late.includes(q[0])); RT.ARMY = b ? (field ? RT.BIG.field : RT.BIG.storm).map(cut) : field && own.farmy ? own.farmy : own.army; if (RT.FARMY) RT.FARMY = b ? RT.BIG.field.map(cut) : own.farmy; RT.ENGINES = b ? wide : own.eng; Object.assign(RT.BAL, b && !field ? RT.BIG.bal : bal);
    RT.RELIEF = b ? [['lubu', -6], ['sakara', 8]] : own.relief; if (own.drill) RT.FDRILL = b ? RT.BIG.drill : own.drill; if (RT.FRES) RT.FRES = b ? [[[45, 'machao', 'horse', 'wedge'], [95, 'madai', 'horse', 'wedge']], [[45, 'lubu', 'horse', 'wedge'], [95, 'sakara', 'horse', 'wedge']]] : own.fres; return RT.ARMY;
  };
  RT.muster = S => {
    RT.levy(); own.muster(S); if (!RT.big || S.F) return S; for (const q of RT.ARMY[1]) if (q[6] !== undefined) { const G = S.gens.find(g => g.side === 1 && g.id === q[0]), L = G.list.slice(), at = S.wallPlaces(L.length, q[6], L, 1); L.forEach((i, k) => { const u = S.units[i], p = at[k]; if (!p) return; u.x = u.px = u.px0 = p[0]; u.z = u.pz = u.pz0 = p[1]; u.wall = S.W.wallH; u.lay = u.pl = 1; u.ord = { t: 'hold' }; }); G.up = 1; G.upZ = q[6]; } return S;
  };
  if (typeof document !== 'undefined') { const BP = window.BP, q = BP.query.get('big'); RT.big = q === null ? +BP.read('rt-big', 0) : +q; }
})();
