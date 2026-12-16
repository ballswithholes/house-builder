'use strict';
/* ==========================================================================
   tests/city-layout.js — 城池视图的纯逻辑（js/city-layout.js，CITY-VIEW §13.1）
   1. 模板：十二个城系 × 四个朝向（含镜像）：每个槽位都放得下、互不重叠（1 m）、城内的在墙内且不压街、城外的在墙外与地块内、
      屋基 ≥ 46、田块 ≥ 40；临水时城外建筑不下水、田不进水。
   2. 两个剧本的每一座城（38 + 196）：cityPlan 成功、同样的输入得到同样的结果、港只在临海 / 临河的城、地标只在自己的城。
   3. 阶段：与参照原型 design-v4/domestic/city-stages.js 逐城逐建筑相同（开局）；回落滞后（0.95 × 门槛保阶，再低才降）；
      五座核心建筑与规则表 SG.Econ.stages 一致、城级与 SG.Econ.cityLevel 一致；三角形预算表不超标。
   4. 不动规则：载入本模块、算遍所有城之后，游戏状态的 JSON 与规则随机数的下一个值都不变。
   用法：node tests/city-layout.js        退出码 = 失败数
   ========================================================================== */
const path = require('path');
const { load } = require('./v4-load.js');

let fails = 0, checks = 0;
function ok(c, msg) { checks++; if (!c) { fails++; if (fails <= 40) console.log('  FAIL ' + msg); } }

const SG = load({ v4: true });
const L = SG.CityLayout;
ok(!!L, 'SG.CityLayout is defined after loading the rule layer');
if (!L) { console.log('FAILURES: ' + fails); process.exit(1); }

// ------------------------------------------------------------------ 1. 模板 --
console.log('== templates: 12 families × 4 water sides (+ inland mirror)');
{
  const rows = [];
  // 找两个键：内陆时一个镜像、一个不镜像
  const MIRROR_KEYS = ['x'];
  for (let i = 0; i < 64 && MIRROR_KEYS.length < 2; i++) if (L.layout('hua', { key: 'k' + i }).mirror !== L.layout('hua', { key: 'x' }).mirror) MIRROR_KEYS.push('k' + i);
  ok(MIRROR_KEYS.length === 2, 'two keys with different mirror parity exist');
  for (const fam of L.FAMILIES) {
    const Rz = L.resolve(fam), T = Rz.T;
    ok(!Rz.unplaced, fam + ': every slot has room' + (Rz.unplaced ? ' (no room for ' + Rz.unplaced.join(', ') + ')' : ''));
    const all = Object.keys(T.slots).map(id => [id, L.rotRect(L.rectOf(T.slots[id]), T.slots[id][4]), 'in'])
      .concat(Object.keys(T.out).map(id => [id, L.rotRect(L.rectOf(T.out[id]), T.out[id][4]), 'out']));
    for (let i = 0; i < all.length; i++) {
      const [id, r, where] = all[i];
      ok(r.x0 >= -L.PLOT && r.x1 <= L.PLOT && r.z0 >= -L.PLOT && r.z1 <= L.PLOT, fam + '.' + id + ' inside the plot');
      if (where === 'in') ok([[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1]].every(p => L.insideWalls(T.walls, p[0], p[1], 1)), fam + '.' + id + ' inside the walls');
      else ok(!L.insideWalls(T.walls, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, -4), fam + '.' + id + ' (outside slot) is outside the walls');
      for (let j = i + 1; j < all.length; j++) ok(!L.hit(r, all[j][1], 1), fam + ': ' + id + ' does not overlap ' + all[j][0]);
      if (where === 'in') for (const s of L.streetRects(T)) ok(!L.hit(r, s, 0.5), fam + '.' + id + ' off the main street');
    }
    ok(Rz.lots.length >= 46, fam + ': ' + Rz.lots.length + ' house lots ≥ 46');
    ok(Rz.tiles.length >= 40, fam + ': ' + Rz.tiles.length + ' field tiles ≥ 40');
    // 屋基不压建筑
    const rects = all.filter(a => a[2] === 'in').map(a => a[1]);
    ok(Rz.lots.every(p => !rects.some(r => L.hit({ x0: p[0] - 2, x1: p[0] + 2, z0: p[1] - 2, z1: p[1] + 2 }, r, 0))), fam + ': no house lot on a building');
    let minTiles = 1e9, minLots = 1e9;
    for (const ws of L.SIDES.concat([null])) {
      for (const key of MIRROR_KEYS) {       // 两个键：一个镜像、一个不镜像（内陆时）
        const lay = L.layout(fam, { key, waterSide: ws, coastal: !!ws, landmark: true });
        for (const b of lay.buildings) {
          const r = L.aabb(b);
          ok(r.x0 >= -L.PLOT - 1e-6 && r.x1 <= L.PLOT + 1e-6 && r.z0 >= -L.PLOT - 1e-6 && r.z1 <= L.PLOT + 1e-6, `${fam} water ${ws}: ${b.id} inside the plot`);
          if (b.inside) ok([[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1]].every(p => L.insideWalls(lay.walls, p[0], p[1], 1)), `${fam} water ${ws}: ${b.id} inside the (turned) walls`);
          else if (b.id !== 'harbour' && ws) {
            const v = L.SIDE_VEC[ws], far = v[0] ? (v[0] > 0 ? r.x1 : -r.x0) : (v[1] > 0 ? r.z1 : -r.z0);
            ok(far <= L.SHORE - 2 + 1e-6, `${fam} water ${ws}: ${b.id} stays on land (${far.toFixed(1)})`);
            ok(!L.insideWalls(lay.walls, b.x, b.z, -3), `${fam} water ${ws}: ${b.id} still outside the walls`);
          }
        }
        // 建筑之间不重叠（挪动之后）
        const bs = lay.buildings.map(b => [b.id, L.aabb(b)]);
        for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) ok(!L.hit(bs[i][1], bs[j][1], 0.5), `${fam} water ${ws}: ${bs[i][0]} does not overlap ${bs[j][0]}`);
        ok(lay.buildings.some(b => b.id === 'harbour') === !!ws, `${fam} water ${ws}: harbour iff water`);
        ok(lay.tiles.every(p => !bs.some(b => !['harbour'].includes(b[0]) && L.hit({ x0: p[0] - 3.5, x1: p[0] + 3.5, z0: p[1] - 3.5, z1: p[1] + 3.5 }, b[1], 0) && !lay.buildings.find(x => x.id === b[0]).inside)), `${fam} water ${ws}: no field tile under an outside building`);
        if (ws) { const v = L.SIDE_VEC[ws]; ok(lay.tiles.every(p => p[0] * v[0] + p[1] * v[1] <= L.SHORE - 2), `${fam} water ${ws}: no field tile in the water`); }
        ok(lay.walls.gates.every(g => Math.abs(Math.abs(g.x) - lay.walls.rx) < 1e-6 || Math.abs(Math.abs(g.z) - lay.walls.rz) < 1e-6), `${fam} water ${ws}: gates on the wall line`);
        ok(lay.buildings.every(b => b.rot >= 0 && b.rot < 360), `${fam} water ${ws}: rot in [0, 360)`);
        minTiles = Math.min(minTiles, lay.tiles.length); minLots = Math.min(minLots, lay.lots.length);
        ok(JSON.stringify(lay) === JSON.stringify(L.layout(fam, { key, waterSide: ws, coastal: !!ws, landmark: true })), `${fam} water ${ws}: layout is deterministic`);
      }
    }
    ok(minTiles >= 40 && minLots >= 46, `${fam}: every orientation keeps ≥ 46 lots (${minLots}) and ≥ 40 tiles (${minTiles})`);
    rows.push(fam.padEnd(8) + String(Rz.lots.length).padStart(5) + String(Rz.tiles.length).padStart(7) + String(minTiles).padStart(9) + '  ' + T.walls.shape.padEnd(7) + T.walls.gates.join(''));
  }
  console.log('  family   lots  tiles  min(water)  walls  gates');
  for (const r of rows) console.log('  ' + r);
  // 朝向：模板朝南的建筑，转到水在东边（模板水在北 → 顺时针一步）后应朝西；镜像后朝东的变朝西
  const a = L.layout('hua', { key: 'x', waterSide: 'E', coastal: true });
  ok(a.buildings.find(b => b.id === 'palace').rot === 270, 'hua turned N→E: the palace (front south) now faces west');
  ok(a.walls.gates[0].side === 'W', 'hua turned N→E: the south gate is now the west gate');
  const m0 = L.layout('hua', { key: MIRROR_KEYS[1] || 'y1' }), m1 = L.layout('hua', { key: 'x' });
  ok(m0.mirror !== m1.mirror, 'inland cities mirror by the key hash');
  const tv0 = (m0.mirror ? m1 : m0).buildings.find(b => b.id === 'tavern'), tv1 = (m0.mirror ? m0 : m1).buildings.find(b => b.id === 'tavern');
  ok(tv0.rot === 90 && tv1.rot === 270 && tv0.x === -tv1.x, 'mirroring flips the tavern (faces the street from either side)');
}

// ------------------------------------------------------------------ 2、3. 每一座城 --
const proto = require(path.join(__dirname, '..', 'design-v4', 'domestic', 'city-stages.js'));
const CLASSIC_COAST = ['beihai', 'guangling', 'wu', 'kuaiji', 'nanpi', 'beiping'];
const RIVER_CITIES = ['luoyang', 'xiangyang', 'jiangling', 'jiangxia', 'jianye', 'chengdu', 'jiangzhou', 'yongan', 'changsha', 'shouchun', 'xiapi', 'ye', 'puyang', 'changan', 'lujiang', 'yuzhang', 'wan'];
for (const sc of ['classic', 'world']) {
  console.log('== every city of ' + sc);
  SG.Random.seed(1);
  SG.ScenarioData = SG.Scenarios[sc];
  const firstKey = (SG.Scenarios[sc].Factions[0] || '').split('|')[0];
  const g = SG.G = SG.GameState.newGame(firstKey, sc);
  const before = JSON.stringify(g.cities) + JSON.stringify(g.generals.map(x => [x.city, x.troops, x.training]));
  const sea = new Set();
  for (const l of (SG.Scenarios[sc].SeaLinks || [])) for (const k of l.split('-')) sea.add(k);
  const capitals = new Set();
  for (const f of g.factions) { const r = g.ruler(f.id); if (r) capitals.add(r.city); }
  const hist = {}, lvl = [0, 0, 0, 0, 0], fams = {};
  for (const b of L.BUILDINGS) hist[b.id] = [0, 0, 0, 0, 0, 0];
  let mism = 0, lmCities = 0;
  for (const c of g.cities) {
    // (a) 与参照原型逐项相同：同样的「临海 / 临河 / 都城」输入
    const extra = { coastal: sea.has(c.key) || CLASSIC_COAST.includes(c.key), river: RIVER_CITIES.includes(c.key), capital: capitals.has(c.id) && (c.key === 'luoyang' || c.key === 'changan' || sc === 'world'), mounts: 0, shopRare: false };
    const st0 = proto.stages(proto.ctxFor(g, c, extra));
    const ctxP = L.ctxFor(g, c, Object.assign({ def: 20 + Math.trunc(c.town / 12) }, extra));
    ctxP.local = true;      // 原型不含官爵驻军 / 营建城墙的城防加成：按表直接算（实际游戏走 SG.Econ，见 (b)）
    const stP = L.stages(ctxP);
    for (const b of L.BUILDINGS) if (st0[b.id] !== stP[b.id]) { mism++; if (mism <= 5) console.log('    ' + c.name + ' ' + b.id + ': prototype ' + st0[b.id] + ' ≠ ' + stP[b.id]); }
    ok(proto.cityLevel(st0) === L.cityLevel(stP), c.name + ': city level equals the prototype');
    // (b) 实际使用的上下文（规则里的临海 / 临河名单、SG.cityDefense、商店存货）
    const plan = L.cityPlan(g, c), ctx = plan.ctx, st = L.stages(ctx);
    for (const b of L.BUILDINGS) hist[b.id][st[b.id] + 1]++;
    lvl[L.cityLevel(st)]++;
    fams[plan.family] = (fams[plan.family] || 0) + 1;
    ok(L.FAMILIES.includes(plan.family) && !!L.SKIN_ZH[plan.skin], c.name + ': family ' + plan.family + ' / skin ' + plan.skin + ' known');
    const core = SG.Econ.stages(c);
    ok(L.CORE.every(k => core[k] === st[k]), c.name + ': the five core stages equal SG.Econ.stages');
    ok(SG.Econ.cityLevel(c) === L.cityLevel(st), c.name + ': city level equals SG.Econ.cityLevel');
    const hasH = plan.layout.buildings.some(b => b.id === 'harbour');
    ok(hasH === (ctx.coastal || ctx.river) && (st.harbour >= 0) === hasH, c.name + ': harbour iff coastal or river');
    ok(!hasH || !!plan.layout.waterSide, c.name + ': a water side is chosen for a harbour city');
    ok(plan.layout.buildings.some(b => b.id === 'landmark') === !!L.LANDMARKS[c.key], c.name + ': landmark slot only in a landmark city');
    if (L.LANDMARKS[c.key]) lmCities++;
    ok(JSON.stringify(plan.layout) === JSON.stringify(L.cityPlan(g, c).layout), c.name + ': layout deterministic');
    ok(plan.layout.lots.length >= 46 && plan.layout.tiles.length >= 40, c.name + ': enough lots and tiles');
    ok(L.BUILDINGS.every(b => st[b.id] < 0 || !!L.progress(b.id, ctx, st[b.id])), c.name + ': progress for every building');
    ok(L.BUILDINGS.every(b => typeof L.nameOf(b.id, plan.family) === 'string' && typeof L.stageName(b.id, plan.family, Math.max(0, st[b.id])) === 'string'), c.name + ': names');
  }
  ok(mism === 0, sc + ': stages equal the reference prototype for every city and building (' + mism + ' differences)');
  ok(JSON.stringify(g.cities) + JSON.stringify(g.generals.map(x => [x.city, x.troops, x.training])) === before, sc + ': the game state is untouched');
  for (const b of L.BUILDINGS) console.log('  ' + b.id.padEnd(9) + hist[b.id].join(' / '));
  console.log('  city level S1..S5: ' + lvl.join(' / ') + '   families: ' + Object.keys(fams).map(k => k + ' ' + fams[k]).join(', ') + '   landmark cities: ' + lmCities);
  if (sc === 'world') ok(L.FAMILIES.every(f => fams[f] > 0), 'world: every one of the 12 families has a city');
  // 都城：君主驻城 → 官署高一阶
  const cap = g.cities[g.ruler(g.player).city], cctx = L.ctxFor(g, cap);
  ok(cctx.rulerHere && L.stageOf('palace', cctx) >= 1, sc + ': the ruler\'s city has a palace bonus stage');
}

// ------------------------------------------------------------------ 3. 回落滞后与预算 --
console.log('== hysteresis, progress, budgets');
{
  const g = SG.G, c0 = g.cities[0];
  const fake = (over) => { const c = Object.assign({}, c0, over); const x = L.ctxFor(g, c, { coastal: true, river: false, def: 20 + Math.trunc(c.town / 12) }); x.local = true; return x; };
  for (const [id, key] of [['farms', 'land'], ['workshop', 'industry'], ['houses', 'town']]) {
    ok(L.stageOf(id, fake({ [key]: 450 })) === 2 && L.stageOf(id, fake({ [key]: 449 })) === 1, id + ': 450 reaches S3, 449 does not');
    ok(L.stageOf(id, fake({ [key]: 428 }), 2) === 2, id + ': at 0.95 × 450 the stage is kept');
    ok(L.stageOf(id, fake({ [key]: 427 }), 2) === 1, id + ': below 0.95 × 450 the stage drops');
    ok(L.stageOf(id, fake({ [key]: 999 })) === 4 && L.stageOf(id, fake({ [key]: 0 })) === 0, id + ': range S1…S5');
  }
  // 规则表路径（非 local）同样有滞后
  const cA = Object.assign({}, c0, { land: 430 }), xA = L.ctxFor(g, cA, { coastal: false, river: false });
  ok(L.stageOf('farms', xA, 2) === 2 && L.stageOf('farms', xA) === 1, 'core stage through SG.Econ keeps the hysteresis');
  ok(L.stageOf('treasury', fake({ gold: 1500 })) === 2 && L.stageOf('treasury', fake({ gold: 1430 }), 2) === 2 && L.stageOf('treasury', fake({ gold: 1400 }), 2) === 1, 'treasury: thresholds and hysteresis');
  ok(L.stageOf('harbour', L.ctxFor(g, c0, { coastal: false, river: false })) === -1, 'no harbour inland');
  const st = L.stages(fake({ land: 999, industry: 999, town: 999, population: 2000000, gold: 20000 }));
  ok(L.cityLevel(st) === 4, 'all-max city is a 都会');
  // 进度与「将成」
  const p = L.progress('farms', fake({ land: 420 }), 1);
  ok(p && p.next === 450 && p.near && Math.abs(p.pct - 0.8) < 1e-9, 'progress: 420 / 450 is near (within 8 %)');
  ok(!L.progress('farms', fake({ land: 400 }), 1).near, 'progress: 400 / 450 is not near');
  ok(L.progress('farms', fake({ land: 999 }), 4).next === null, 'progress: S5 has no next stage');
  const pp = L.progress('palace', fake({ population: 300000 }), 2);
  ok(pp.bonus >= 0 && (pp.next === 400000 || pp.next === 600000), 'progress: palace next threshold accounts for the ruler bonus');
  // 预算表
  for (const b of L.BUILDINGS) for (const t of b.tris) ok(t <= (b.cls === 'small' || b.cls === 'inst' ? 400 : 3000), b.id + ': stage budget within the class limit');
  for (const tier of ['desktop', 'phone']) { const n = L.counts(tier); ok(n.houses.length === 5 && n.tiles.length === 5 && n.crowd.length === 5 && n.houses[4] <= 46 && n.tiles[4] <= 40, tier + ': counts table'); }
  const est = proto.triEstimate({ walls: 4, palace: 4, farms: 4, granary: 4, market: 4, shop: 4, workshop: 4, houses: 4, barracks: 4, drill: 4, stables: 4, academy: 4, temple: 4, tavern: 4, treasury: 4, harbour: 4 }, { c: { population: 2000000 }, capital: true, projects: proto.PROJECT_IDS }, 'desktop');
  ok(est.drawn <= est.budget, 'scene estimate for an all-S5 capital with every project within the desktop budget (' + est.drawn + ' ≤ ' + est.budget + ')');
  ok(Object.keys(L.PROJECT_ANCHOR).length === 13 && proto.PROJECT_IDS.every(id => L.PROJECT_ANCHOR[id]), 'every ENGAGEMENT project has an anchor');
  for (const cmds of L.BUILDINGS.map(b => b.cmds)) ok(cmds.length <= 2, 'at most two context commands per building');
}

// ------------------------------------------------------------------ 4. 不动规则 --
console.log('== no rules impact');
{
  // 同一种子：先不碰 CityLayout 走一个月，再走一遍并在中途把所有城算一遍 —— 结果相同
  const run = touch => {
    SG.ScenarioData = SG.Scenarios.classic;
    SG.Random.seed(7);
    const g = SG.G = SG.GameState.newGame('liubei', 'classic');
    if (touch) for (const c of g.cities) { const plan = L.cityPlan(g, c); L.stages(plan.ctx); L.progress('farms', plan.ctx, 0); }
    const news = [];
    SG.StrategyAI.runAI(news);
    if (touch) for (const c of g.cities) L.stages(L.cityPlan(g, c).ctx);
    SG.StrategyAI.endMonth();
    return JSON.stringify(g.cities.map(c => [c.owner, c.land, c.industry, c.town, c.gold, c.food, c.population])) + '|' + SG.Random.value();
  };
  let a = null, b = null;
  try { a = run(false); b = run(true); } catch (e) { ok(false, 'month simulation failed: ' + (e.stack || e)); }
  ok(a !== null && a === b, 'a simulated month is identical with and without the city-view logic (state and next random number)');
}

console.log(`${checks} checks`);
console.log(fails === 0 ? 'ALL OK' : 'FAILURES: ' + fails);
process.exitCode = fails;
