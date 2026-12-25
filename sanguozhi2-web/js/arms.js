/* ==========================================================================
   js/arms.js — 第七版：兵种（SG.Arms）

   每支部队一个兵种（gen.arm；没改编过的按武将出身与能力定一个缺省，不进存档）：
     三个基本兵种相克一圈：步兵克骑兵（长枪拒马）· 骑兵克弓兵（冲散射阵）· 弓兵克步兵（先射后接）。
       克：伤害 × 1.12，对方的反击 × 0.9；被克反之。
       骑兵：机动 +1；在林、山、河（任一方站在这些地形）伤害 −10%。
       弓兵：先射后接，所受反击 −40%。
     各地另有一种地方兵种（招募地或武将出身的文化），各有长短：
       弩兵（汉，克骑兵、怕步兵——与弓兵反着）· 象兵（天竺、南海）· 藤甲兵（南中、夷洲）· 军团（罗马）· 骑射（草原、萨尔马提亚、西域）·
       重骑（安息、贵霜）· 驼骑（大食、非洲、摩尔）· 猛士（日耳曼、凯尔特）· 貊弓手（高句丽、倭）。
   改编（训练指令里）：换兵种要重新操练——训练 −20（不低于 20；空营免费）；改成骑兵类（骑兵、象兵、骑射、重骑、驼骑）
     另付马匹：每 10 兵 1 金。
   电脑：战场上按兵种相克估值（BattleModel 的规划器与 posMods 同式）；每年正月，与玩家接壤的势力按玩家前线部队最多的兵种，
     把前线最多两支部队改编为克制它的兵种（付同样的代价，不耗随机数）。
   接口：
     SG.Arms.enabled（测试开关）· DEFS · IDS · BASES · BEAT · BEATEN
     of(gen) → 兵种编号（关掉时 null）· def(gen) · defaultOf(gen) · available(gen, city) → [编号] · cultureOf(gen) · cityCulture(c)
     match(aId, tId) → +1 克 / −1 被克 / 0 · kAt(aId, tId, aTer, tTer) → a 攻 t 的倍数 · ckAt(aId, tId, aTer, tTer) → t 反击 a 的倍数
     mods(model, a, t) → { k, ck, tags }（BattleModel.posMods 用）· move(gen) · fireK(gen) · atkK(gen) · defK(gen)
     cost(gen, id) → { gold, train } · canChange(gen, id, city) → { ok, why } · change(gen, id, city) → 说明文字
     chip(gen, opt) / line(gen) → 界面 HTML · counterOf(base) → 克制它的基本兵种 · aiAdapt(ctx) · stats
   ========================================================================== */
(function () {
  const SG = window.SG;
  const Arms = { enabled: true };
  const on = () => Arms.enabled !== false;
  const BEAT = 1.12, BEATEN = 0.9;
  const T = SG.Terrain || { Forest: 1, Mountain: 3, River: 4, Wall: 5, Gate: 6, Castle: 7 };
  const rough = t => t === T.Forest || t === T.Mountain || t === T.River;
  const fort = t => t === T.Wall || t === T.Gate || t === T.Castle;

  // base：基本类别（inf 步 / cav 骑 / arc 弓）· beats：克的类别或编号 · fears：怕的类别（算作被克）· immune：不被这些类别克
  // atk / def：攻防乘数 · move：机动 · rough / siege：骑兵类在险地 / 攻城的伤害倍数 · hold：据城守关时受击倍数
  // counterK：它出手时所受反击的倍数 · arrowK：受弓类攻击的倍数 · fire：火伤倍数 · cult：可招募的文化
  const DEFS = {
    inf: { name: '步兵', icon: '步', base: 'inf', beats: ['cav'], desc: '克骑兵（长枪拒马）' },
    cav: { name: '骑兵', icon: '骑', base: 'cav', beats: ['arc'], move: 1, rough: 0.9, desc: '克弓兵；机动 +1；林、山、河中伤害 −10%' },
    arc: { name: '弓兵', icon: '弓', base: 'arc', beats: ['inf'], counterK: 0.6, desc: '克步兵；先射后接：所受反击 −40%' },
    nu: { name: '弩兵', icon: '弩', base: 'arc', beats: ['cav'], fears: ['inf'], immune: ['cav'], counterK: 0.6, cult: ['han'], desc: '强弩：克骑兵、不被骑兵克，怕步兵近身；所受反击 −40%' },
    xiang: { name: '象兵', icon: '象', base: 'cav', beats: ['inf', 'cav'], fears: ['arc'], immune: ['inf'], atk: 1.05, rough: 0.9, fire: 1.3, cult: ['india', 'seasia'], desc: '冲阵：克步兵、骑兵，不被步兵克，攻 +5%；畏弓箭，火伤 +30%；机动不加；险地 −10%' },
    teng: { name: '藤甲兵', icon: '藤', base: 'inf', beats: ['cav'], immune: ['arc'], arrowK: 0.8, fire: 1.5, cult: ['nanman', 'yi'], desc: '刀箭难入：克骑兵，不被弓克且弓弩伤害 −20%；火伤 +50%' },
    legion: { name: '军团', icon: '团', base: 'inf', beats: ['inf'], immune: ['arc'], def: 1.06, cult: ['roman'], desc: '龟甲阵：克步兵、不被弓克，防 +6%；不克骑兵' },
    horsearc: { name: '骑射', icon: '射', base: 'cav', beats: ['inf'], immune: ['inf'], counterK: 0.6, atk: 0.92, move: 1, rough: 0.9, cult: ['steppe', 'sarmatian', 'tarim'], desc: '且战且走：克步兵、不被步兵克，所受反击 −40%；攻 −8%；险地 −10%' },
    cata: { name: '重骑', icon: '铁', base: 'cav', beats: ['arc'], immune: ['inf'], def: 1.1, rough: 0.9, cult: ['persia', 'kushan'], desc: '具装铁骑：克弓兵、不被步兵克，防 +10%；机动不加；险地 −10%' },
    camel: { name: '驼骑', icon: '驼', base: 'cav', beats: ['arc', 'cav'], atk: 0.95, move: 1, rough: 0.9, cult: ['arab', 'africa', 'moor'], desc: '驼惊马：克弓兵、骑兵；攻 −5%；险地 −10%' },
    mengshi: { name: '猛士', icon: '猛', base: 'inf', beats: ['cav'], atk: 1.12, def: 0.9, cult: ['german', 'celt'], desc: '克骑兵；攻 +12%、防 −10%' },
    mogong: { name: '貊弓手', icon: '貊', base: 'arc', beats: ['inf'], counterK: 0.5, atk: 1.05, def: 0.94, cult: ['korea', 'wa'], desc: '克步兵；所受反击 −50%，攻 +5%；防 −6%' },
  };
  const IDS = Object.keys(DEFS);
  const BASES = ['inf', 'cav', 'arc'];
  const BASE_NAME = { inf: '步兵', cav: '骑兵', arc: '弓兵' };
  for (const id of IDS) { const d = DEFS[id]; d.id = id; d.beats = d.beats || []; d.fears = d.fears || []; d.immune = d.immune || []; Object.freeze(d); }
  const SPECIAL = {};   // 文化 → 地方兵种
  for (const id of IDS) for (const c of DEFS[id].cult || []) SPECIAL[c] = id;

  // 名将的兵种（两个剧本里都有的才列）
  const HAND = {
    吕布: 'cav', 马超: 'cav', 赵云: 'cav', 张辽: 'cav', 关羽: 'cav', 张飞: 'cav', 公孙瓒: 'cav', 马腾: 'cav', 庞德: 'cav', 文丑: 'cav', 颜良: 'cav', 夏侯渊: 'cav', 曹操: 'cav', 孙策: 'cav',
    黄忠: 'arc', 太史慈: 'arc', 夏侯惇: 'inf', 典韦: 'inf', 许褚: 'inf', 高顺: 'inf', 曹仁: 'inf', 甘宁: 'inf', 吕蒙: 'inf', 魏延: 'inf', 徐晃: 'inf', 张郃: 'inf', 周泰: 'inf',
    诸葛亮: 'nu', 姜维: 'nu', 陆逊: 'arc', 周瑜: 'arc', 司马懿: 'nu', 孟获: 'teng', 兀突骨: 'teng', 祝融: 'teng',
    于禁: 'inf', 霍峻: 'inf', 郭汜: 'inf', 武安国: 'arc', 康茂德: 'arc', 佩蒂纳克斯: 'arc',
  };
  const CAV_CULT = { steppe: 1, sarmatian: 1 };

  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }
  // 原始能力（两个剧本的武将行；不在表中的按第一次看到时的能力）：缺省兵种不随成长改变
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
        if (!base.has(p[0])) base.set(p[0], { w: +p[1] || 0, i: +p[2] || 0, c: p[9] || '' });
      }
    }
    if (SG.People) for (const x of SG.People.list) if (!base.has(x.name)) base.set(x.name, { w: x.war, i: x.intel, c: x.culture || '' });
    return base;
  }
  function cultureOf(gen) {
    if (!gen) return 'han';
    if (typeof gen.culture === 'string' && gen.culture) return gen.culture;
    const r = gen.name && baseRows().get(gen.name);
    if (r && r.c) return r.c;
    try { if (SG.WorldData && gen.name) return SG.WorldData.cultureOfGeneral(gen.name) || 'han'; } catch (e) { /* 无世界数据 */ }
    return 'han';
  }
  function cityCulture(c) {
    if (!c) return null;
    if (typeof c.culture === 'string' && c.culture) return c.culture;
    try { if (SG.CultureArt && SG.CultureArt.cultureOfCity) return SG.CultureArt.cultureOfCity(c); } catch (e) { /* 无文化数据 */ }
    try { if (SG.WorldData && c.key && SG.G && SG.G.scenario === 'world') return SG.WorldData.cultureOfCity(c.key) || 'han'; } catch (e) { /* 无 */ }
    return 'han';
  }

  const dcache = new Map();
  function defaultOf(gen) {
    if (!gen || !gen.name) return 'inf';
    let r = dcache.get(gen.name);
    if (r) return r;
    if (HAND[gen.name]) r = HAND[gen.name];
    else {
      const b = baseRows().get(gen.name) || { w: gen.war | 0, i: gen.intel | 0 };
      const cu = cultureOf(gen), h = hash(gen.name + '#arm'), d = b.w - b.i;
      let pref = CAV_CULT[cu] ? (d <= -15 ? 'arc' : 'cav') : b.w >= 75 && d >= 10 ? 'cav' : b.i >= 70 && d <= -5 ? 'arc' : 'inf';
      // 一点变化：三成的人不按能力（同一人每局都一样）
      if (h < 0.15) pref = pref === 'inf' ? 'arc' : 'inf';
      else if (h < 0.30) pref = pref === 'cav' ? 'arc' : 'cav';
      const sp = SPECIAL[cu];
      r = sp && DEFS[sp].base === pref && hash(gen.name + '#sp') < 0.6 ? sp : pref;
    }
    dcache.set(gen.name, r);
    return r;
  }
  function of(gen) {
    if (!on() || !gen) return null;
    return gen.arm && DEFS[gen.arm] ? gen.arm : defaultOf(gen);
  }
  function def(gen) { const id = of(gen); return id ? DEFS[id] : null; }
  function available(gen, city) {
    const out = BASES.slice();
    const cs = [cultureOf(gen), cityCulture(city)];
    for (const c of cs) { const sp = c && SPECIAL[c]; if (sp && out.indexOf(sp) < 0) out.push(sp); }
    const cur = gen && gen.arm && DEFS[gen.arm] ? gen.arm : null;   // 已有的兵种总能保留
    if (cur && out.indexOf(cur) < 0) out.push(cur);
    return out;
  }

  // ---- 相克 ----
  function hits(A, B) { return (A.beats.indexOf(B.base) >= 0 || A.beats.indexOf(B.id) >= 0 || B.fears.indexOf(A.base) >= 0) && B.immune.indexOf(A.base) < 0; }
  function match(aId, tId) {
    const A = DEFS[aId], B = DEFS[tId];
    if (!A || !B) return 0;
    return (hits(A, B) ? 1 : 0) - (hits(B, A) ? 1 : 0);
  }
  const mk = r => (r > 0 ? BEAT : r < 0 ? BEATEN : 1);
  // a 攻 t（a 站 aTer、t 站 tTer）的伤害倍数
  function kAt(aId, tId, aTer, tTer) {
    const A = DEFS[aId], B = DEFS[tId];
    if (!A || !B) return 1;
    let k = mk(match(aId, tId));
    if (A.rough && (rough(aTer) || rough(tTer))) k *= A.rough;
    if (A.siege && fort(tTer)) k *= A.siege;
    if (B.hold && fort(tTer)) k *= B.hold;
    if (B.arrowK && A.base === 'arc') k *= B.arrowK;
    return k;
  }
  // a 攻 t 之后 t 反击 a 的倍数
  function ckAt(aId, tId, aTer, tTer) {
    const A = DEFS[aId], B = DEFS[tId];
    if (!A || !B) return 1;
    let k = mk(match(tId, aId));
    if (A.counterK) k *= A.counterK;
    if (B.rough && (rough(aTer) || rough(tTer))) k *= B.rough;
    if (A.arrowK && B.base === 'arc') k *= A.arrowK;
    return k;
  }
  // BattleModel.posMods 用：{ k, ck, tags }（不取随机数）
  function mods(model, a, t) {
    const out = { k: 1, ck: 1, tags: [] };
    if (!on() || !a || !t || !a.gen || !t.gen || !model || !model.map) return out;
    const aId = of(a.gen), tId = of(t.gen), aTer = model.map[a.x][a.y], tTer = model.map[t.x][t.y];
    out.k = kAt(aId, tId, aTer, tTer); out.ck = ckAt(aId, tId, aTer, tTer);
    const r = match(aId, tId), A = DEFS[aId], B = DEFS[tId];
    if (r > 0) out.tags.push({ name: '兵种相克', k: BEAT });
    else if (r < 0) out.tags.push({ name: '兵种被克', k: BEATEN });
    if (A.rough && (rough(aTer) || rough(tTer))) out.tags.push({ name: '骑兵难驰', k: A.rough });
    if (A.siege && fort(tTer)) out.tags.push({ name: '骑兵攻城', k: A.siege });
    if (B.hold && fort(tTer)) out.tags.push({ name: '据城', k: B.hold });
    return out;
  }
  const num = (gen, key, dflt) => { const d = def(gen); return d && typeof d[key] === 'number' ? d[key] : dflt; };
  const move = gen => num(gen, 'move', 0);
  const fireK = gen => num(gen, 'fire', 1);
  const atkK = gen => num(gen, 'atk', 1);
  const defK = gen => num(gen, 'def', 1);
  const counterOf = b => (b === 'cav' ? 'inf' : b === 'arc' ? 'cav' : 'arc');

  // ---- 改编 ----
  const RETRAIN = 20, TRAIN_FLOOR = 20, HORSE_PER = 10;
  function cost(gen, id) {
    const D = DEFS[id], cur = def(gen) || DEFS[defaultOf(gen)];
    if (!D || !gen) return { gold: 0, train: 0 };
    const troops = gen.troops | 0;
    if (troops <= 0) return { gold: 0, train: 0 };
    const gold = D.base === 'cav' && cur.base !== 'cav' ? Math.ceil(troops / HORSE_PER) : 0;
    const train = Math.max(0, (gen.training | 0) - Math.max(TRAIN_FLOOR, (gen.training | 0) - RETRAIN));
    return { gold, train };
  }
  const costOn = () => !!(SG.Cost && SG.Growth && SG.Growth.on());
  function canChange(gen, id, city, bare) {
    if (!on()) return { ok: false, why: '兵种未开启' };
    if (!DEFS[id]) return { ok: false, why: '没有这个兵种' };
    if (of(gen) === id) return { ok: false, why: '已是' + DEFS[id].name };
    if (available(gen, city).indexOf(id) < 0) return { ok: false, why: '此地招不到' + DEFS[id].name };
    if (costOn()) { if (bare || !city) return { ok: true, why: '' }; const b = SG.Cost.convert(city, gen, id), s = SG.Cost.solve(b, b.max, SG.Cost.allowFor(city)); return { ok: s.state === 'ok', why: SG.Cost.why(b, s) }; }
    const c = cost(gen, id);
    if (city && c.gold > (city.gold | 0)) return { ok: false, why: `马匹需 ${c.gold} 金（城中 ${city.gold | 0}）` };
    return { ok: true, why: '' };
  }
  function change(gen, id, city) {
    const ck = canChange(gen, id, city);
    if (!ck.ok) return ck.why;
    if (costOn() && city) { const b = SG.Cost.convert(city, gen, id), al = SG.Cost.allowFor(city), r = SG.Cost.pay(b, SG.Cost.solve(b, b.max, al), al); return r.ok ? r.res : r.why; }
    return convert(gen, id, city);
  }
  // 换装（账已付清）
  function convert(gen, id, city) {
    const c = cost(gen, id), from = def(gen); if (costOn()) c.gold = 0;
    if (city && c.gold) city.gold -= c.gold;
    gen.training = Math.max(0, (gen.training | 0) - c.train);
    gen.arm = id;
    Arms.stats.changes++;
    return `${gen.name}所部由${from ? from.name : '旧部'}改编为${DEFS[id].name}` + (c.train ? `，训练 −${c.train}` : '') + (c.gold ? `，购马 ${c.gold} 金` : '') + '。';
  }
  function costText(gen, id) {
    const c = cost(gen, id);
    const p = [];
    if (c.train) p.push('训练 −' + c.train);
    if (c.gold) p.push('马匹 ' + c.gold + ' 金');
    return p.length ? p.join('　') : '无需代价';
  }

  // ---- 界面 ----
  const esc = s => (SG.esc ? SG.esc(s) : String(s));
  function chip(gen, opt) {
    const d = def(gen);
    if (!d) return '';
    const cls = 'sg-arm sg-arm-' + d.base + (opt && opt.small ? ' sg-arm-s' : '');
    return `<span class="${cls}" title="${esc(d.name + '：' + d.desc)}"><b data-no-i18n>${d.icon}</b>${d.name}</span>`;
  }
  function line(gen) { const d = def(gen); return d ? d.name + '：' + d.desc : ''; }

  // ---- 电脑：正月按玩家前线的兵种改编 ----
  function aiAdapt(ctx) {
    const g = SG.G;
    if (!on() || !g || !(g.player >= 0)) return;
    const mon = ctx && ctx.ended ? ctx.ended.month : g.month;
    if (mon !== 1) return;
    const P = g.player, byF = new Map();
    const neigh = c => (c.links || []).map(j => g.cities[j]);
    for (const c of g.cities) {
      if (c.owner < 0 || c.owner === P) continue;
      const pc = neigh(c).filter(n => n.owner === P);
      if (!pc.length) continue;
      if (!byF.has(c.owner)) byF.set(c.owner, { mine: [], theirs: new Set() });
      const e = byF.get(c.owner);
      e.mine.push(c);
      for (const n of pc) e.theirs.add(n);
    }
    for (const [fid, e] of byF) {
      const w = { inf: 0, cav: 0, arc: 0 };
      for (const n of e.theirs) for (const x of g.officersIn(n)) { const d = def(x); if (d) w[d.base] += x.troops | 0; }
      const tot = w.inf + w.cav + w.arc;
      if (tot <= 0) continue;
      const dom = BASES.slice().sort((a, b) => w[b] - w[a])[0];
      if (w[dom] < tot * 0.45) continue;   // 玩家兵种分散时不必改
      let left = 2;
      const cand = [];
      for (const c of e.mine) for (const x of g.officersIn(c)) if (!g.isRuler(x) && (x.troops | 0) > 0) cand.push({ x, c });
      cand.sort((p, q) => (q.x.troops | 0) - (p.x.troops | 0) || p.x.id - q.x.id);
      for (const { x, c } of cand) {
        if (left <= 0) break;
        const cur = of(x);
        if (hits(DEFS[cur], { base: dom, id: dom, fears: [], immune: [] })) continue;   // 已经克它
        // 能克它的兵种里挑：地方兵种优先，其次基本兵种
        const opts = available(x, c).filter(id => id !== cur && match(id, dom) > 0);
        if (!opts.length) continue;
        opts.sort((p, q) => (DEFS[p].cult ? 0 : 1) - (DEFS[q].cult ? 0 : 1));
        const pick = opts.find(id => canChange(x, id, c).ok);
        if (!pick) continue;
        change(x, pick, c);
        Arms.stats.aiChanges++;
        left--;
      }
      if (left < 2 && ctx && ctx.news && fid !== P) {
        const f = g.factions[fid];
        if (f && f.alive) ctx.news.push(`${f.name}针对我军${BASE_NAME[dom]}，改编前线部队为${BASE_NAME[counterOf(dom)]}一类。`);
      }
    }
  }

  // ---- 接入 ----
  let off = null;
  function install() {
    if (!off && SG.Mods && typeof SG.Mods.provide === 'function') {
      off = SG.Mods.provide({
        armAtk: u => (u && u.gen ? atkK(u.gen) - 1 : 0),
        armDef: u => (u && u.gen ? defK(u.gen) - 1 : 0),
      }, { owner: 'arms', when: () => Arms.enabled !== false });
    }
    const A = SG.StrategyAI;
    if (A && typeof A.on === 'function' && !install.hooked) {
      install.hooked = true;
      A.on('discretionary', ctx => aiAdapt(ctx), { owner: 'arms', when: () => Arms.enabled !== false, order: 70 });
    }
  }
  install();

  Object.assign(Arms, {
    DEFS, IDS, BASES, BASE_NAME, BEAT, BEATEN, HAND, SPECIAL, RETRAIN, HORSE_PER,
    of, def, defaultOf, available, cultureOf, cityCulture, match, kAt, ckAt, mods, move, fireK, atkK, defK, counterOf,
    cost, costText, canChange, change, convert, chip, line, aiAdapt, install, rough, fort,
    stats: { changes: 0, aiChanges: 0 },
  });
  SG.Arms = Arms;
})();
