/* ==========================================================================
   tests/battle-ground.js — 即时会战在哪里打（js/battle-ground.js → design-v4/battle4/lands.js）

   用一张假的地图（一半是山、有河、有林、有沙、有海）看：各处取到该有的地形；去与来是同一处；同一处总是同一份；
   七种地形都给得出能打的战场；攻守城的城外给得出四野。
   全图各条路的实际分布要用浏览器里的真地图数，这里不数。
   用法：node tests/battle-ground.js        退出码 = 失败数
   ========================================================================== */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), ROOT = path.join(__dirname, '..'); let bad = 0, n = 0; const ok = (q, t) => { n++; if (!q) { bad++; console.log('  FAIL ' + t); } };
// 横条状的假地图：y 决定地貌
const BAND = [['fields', 0], ['river', 20], ['pass', 40], ['forest', 60], ['plain', 80], ['desert', 100], ['shore', 120]], kindAt = y => BAND.reduce((a, b) => (y >= b[1] - 10 ? b : a))[0];
const L = { meta: { roads: {} }, at: (s, i, x, y) => { const k = kindAt(y); return s === 'b' ? (k === 'pass' ? 0.9 : 0) : i === 0 ? (k === 'desert' ? 0.9 : k === 'plain' ? 0.4 : 0.05) : i === 1 ? 0.46 : k === 'plain' ? 0.5 : 0.3; }, inLake: () => false, waterDist: () => 9,
  info: (x, y) => { const k = kindAt(y); return { water: k === 'river' && Math.abs(x - 50) < 9 ? 'river' : '', coast: k === 'shore' ? 0.5 : 20, slope: k === 'pass' ? 0.6 : 0, h: k === 'pass' ? 3 : 0.4, forest: k === 'forest' ? 0.9 : 0, farm: k === 'fields' ? 0.8 : 0, sand: k === 'desert' ? 1 : 0 }; } };
const cities = []; for (const [k, y] of BAND) for (const x of [40, 60]) cities.push({ id: cities.length, name: k + x, x, y });
const ctx = vm.createContext({ console, Math, Promise, setTimeout }); ctx.window = ctx; ctx.SG = { Game: { map: { land: L } }, G: { cities, month: 11 }, mapPos: c => ({ x: c.x, y: c.y }), Land: { flora: () => [0, 1], curve: q => q }, linkIsSea: () => false, CityLand: { chart: () => ({ best: null }) }, PaintCityView: { setOf: () => 'c' }, CityLayout: { ctxFor: () => ({}) } };
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/battle-ground.js'), 'utf8'), ctx); const BG = ctx.SG.BattleGround;
(async () => {
  const lands = []; for (let i = 0; i < cities.length; i += 2) {
    const a = cities[i], b = cities[i + 1], want = kindAt(a.y), s = await BG.field({ src: a, target: b }), t = await BG.field({ src: b, target: a }), u = await BG.field({ src: a, target: b });
    ok(s.k === want, `${want}: 取到 ${s.k}`); ok(s.k === t.k && s.seed === t.seed, `${want}: 去与来不是同一处`); ok(JSON.stringify(s) === JSON.stringify(u), `${want}: 同一处两次不同`); ok(s.place.length === 2 && BG.SAY[s.kind].length === 2, `${want}: 没有名字`); lands.push(s);
    const o = await BG.outside(a); ok(o.trees.length > 0 && o.hills >= 0.3 && o.hills <= 2.6 && o.wood >= 0.12 && o.wood <= 1.7 && isFinite(o.dry), `${want}: 城外 ${JSON.stringify(o)}`);
  }
  ok(new Set(lands.map(l => l.seed)).size === lands.length, '不同的地方用了同一个编号'); const only = await BG.field({ target: cities[0] }); ok(only.k && only.place.length === 1, '没有出发城也要有地形');
  // 每一份都要能打：四处要地走得到
  const W = vm.createContext({ console, Math, JSON, performance }); W.window = W; W.globalThis = W; const D = path.join(ROOT, 'design-v4/battle4'); for (const f of ['sheet', 'model', 'anim', 'looks', 'ground', 'sim', 'combat', 'siege', 'world', 'calling', 'skills', 'stance', 'wiles', 'evolve', 'fair', 'tally', 'foe', 'field', 'lands']) vm.runInContext(fs.readFileSync(path.join(D, f + '.js'), 'utf8'), W, { filename: f });
  const RT = W.RT; RT.ground = 'field'; for (const l of lands) { const F = RT.terrain(JSON.parse(JSON.stringify(l))), S = new RT.Sim(RT.world(), { seed: 1 }); S.budget = 1e9; for (const p of F.places.slice(0, 2)) for (const m of [0, 1]) { const f = S.field(p.x, p.z, 0, m); for (const x of [-17, 17]) ok(S.dist({ x, z: -0.6, lay: 0 }, f) < 1e8, `${l.k}: ${p.k} 走不到`); } }
  console.log(n + ' checks'); console.log(bad ? bad + ' FAILED' : 'ALL OK'); process.exit(bad);
})();
