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
  function allocate() {
    if (alloc) return alloc;
    alloc = new Map();
    const count = {}; for (const id of IDS) count[id] = 0;
    const rows = [];
    for (const s0 of baseRows().values()) {
      if (HAND[s0.n]) { alloc.set(s0.n, HAND[s0.n].slice()); for (const id of HAND[s0.n]) count[id]++; continue; }
      const s = s0.c ? s0 : Object.assign({}, s0, { c: SG.WorldData ? SG.WorldData.cultureOfGeneral(s0.n) : 'han' });
      rows.push({ s, sc: scores(s), n: slots(s), got: [] });
    }
    const pairs = [];
    for (const id of IDS) {
      const cand = [];
      for (const r of rows) { const x = r.sc.find(y => y.id === id); if (x.v >= 0) cand.push({ r, id, v: x.v }); }
      cand.sort((a, b) => b.v - a.v || (a.r.s.n < b.r.s.n ? -1 : 1));
      cand.forEach((c, k) => { c.rank = (k + 0.5) / QUOTA[id]; pairs.push(c); });
    }
    pairs.sort((a, b) => a.rank - b.rank || b.v - a.v || (a.r.s.n < b.r.s.n ? -1 : a.r.s.n > b.r.s.n ? 1 : a.id < b.id ? -1 : 1));
    for (const p of pairs) {
      if (p.r.got.length >= p.r.n || count[p.id] >= QUOTA[p.id]) continue;
      p.r.got.push(p.id); count[p.id]++;
    }
    // 没分满的位：在自己够格的特技里挑名额最空的（都不够格就在 MINOR 里挑）
    const sat = id => count[id] / QUOTA[id];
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
    return alloc;
  }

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

  Object.assign(Traits, { DEFS, IDS, HAND, FIT, QUOTA, of, has, val, cityVal, atk, def, chips, line, stats, derive, install, providers: PROVIDERS });
  SG.Traits = Traits;
})();
