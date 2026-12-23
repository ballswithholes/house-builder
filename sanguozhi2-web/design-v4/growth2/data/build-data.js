'use strict';
/* Builds data/cities.json and data/water.json from what already exists:
     - the approved goods of all 220 cities (appendix of ../../growth/GROWTH.md: special good, kind, value, common good, wood and ore marks)
     - the game's own map (js/world-geo.js docks and sea ports, js/world-data.js roads and sea lanes, art/land/world.js river courses)
   Nothing is typed twice, so a change in the game's map only needs a new run:  node design-v4/growth2/data/build-data.js
   Hand-made parts are the tables REGION8, GIFT38 and COAST below. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '../../..');
const { load } = require(path.join(ROOT, 'tests/v4-load.js'));
const SG = load({ files: ['core.js', 'registry.js', 'world-geo.js', 'data.js', 'world-data.js', 'people-data.js', 'periods-data.js', 'econ.js'] });
const W = SG.Scenarios.world, C = SG.Scenarios.classic;
const en = Object.assign({}, ...['names-world', 'names-han'].map(f => JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n/en/' + f + '.json'), 'utf8'))));

// ---- the approved appendix ----
const md = fs.readFileSync(path.join(ROOT, 'design-v4/growth/GROWTH.md'), 'utf8').split('## Appendix')[1];
const KIND = { 织物: 'cloth', 饮食: 'food', 金铁: 'metal', 马畜: 'beast', 药香: 'spice', 珍玩: 'jewel', 文墨: 'letters', 器皿: 'ware' };
const HAN = /[\u3400-\u9fff][\u3400-\u9fff·]*/;
const split = s => { const m = HAN.exec(s); return { en: s.slice(0, m.index).trim(), zh: s.slice(m.index).trim() }; };
const GROUPS = ['china', 'northeast', 'steppe', 'west', 'south', 'kushan', 'india', 'parthia', 'arabia', 'africa', 'rome', 'north'];
const rows = {}; let gi = -1;
for (const line of md.split('\n')) {
  if (/^\*\*.*\*\* — \d+/.test(line)) gi++;
  const p = line.split('|').map(s => s.trim());
  if (gi < 0 || p.length < 8 || p[1] === 'City' || /^-+$/.test(p[1])) continue;
  const c = split(p[2]), k = split(p[3]), com = split(p[5]), key = p[1].split(' ')[0], m = p[6].split('/').map(Number);
  rows[key] = { group: GROUPS[gi], good: { zh: c.zh, en: c.en, kind: KIND[k.zh], value: +p[4] }, common: com, wood: m[0], ore: m[1] };
}
if (Object.keys(rows).length !== 220) throw new Error('appendix rows: ' + Object.keys(rows).length);

// ---- hand-made: trade regions inside China ----
const REGION8 = { hebei: 'beiping nanpi jinyang ye pingyuan', east: 'beihai xiaopei xiapi shouchun guangling', central: 'puyang chenliu xuchang luoyang wan runan', west: 'changan tianshui wuwei hanzhong',
  jiangdong: 'lujiang jianye wu kuaiji yuzhang', jing: 'xiangyang jiangxia jiangling changsha wuling lingling guiyang', shu: 'zitong chengdu jiangzhou yongan', nanzhong: 'jianning yunnan' };
const reg8 = {}; for (const r in REGION8) REGION8[r].split(' ').forEach(k => reg8[k] = r);

// ---- hand-made: local gifts of the 38 cities on both maps (effect keys are explained in IMPLEMENTATION.md, table "Local gifts") ----
const GIFT38 = {
  beiping: ['白马义从', 'White Horse stables', 'arm:cav', .25], nanpi: ['渤海盐场', 'Bohai salt pans', 'crates', 1.5], jinyang: ['晋阳铁官', 'Jinyang iron office', 'ore', .3], ye: ['邺下文会', 'Literary circle of Ye', 'culture', 2],
  pingyuan: ['平原大仓', 'Plain granaries', 'harvest', .12], beihai: ['郑玄门下', "Zheng Xuan's school", 'scholar', .5], puyang: ['濮上桑林', 'Mulberry groves of Pu', 'crates', 1.5], chenliu: ['襄邑锦坊', 'Xiangyi brocade halls', 'price', .1],
  xiaopei: ['沛公遗风', 'Spirit of Pei', 'draft', .2], xiapi: ['徐州镜坊', 'Mirror makers of Xu', 'price', .1], xuchang: ['许下屯田', 'Soldier farms of Xu', 'harvest', .15], luoyang: ['太学', 'Imperial Academy', 'scholar', 1],
  changan: ['西市', 'Western market', 'caravan', 1], tianshui: ['陇右马场', 'Longyou pastures', 'horse', 6], wuwei: ['凉州马市', 'Liangzhou horse fair', 'horse', 8], hanzhong: ['栈道', 'Plank roads', 'defence', .15],
  wan: ['南阳铁冶', 'Nanyang ironworks', 'smith', .3], runan: ['棠溪剑炉', 'Tangxi sword forges', 'smith', .3], shouchun: ['芍陂', 'Quebei reservoir', 'harvest', .15], guangling: ['邗沟', 'Han canal', 'water', 1],
  lujiang: ['皖山药圃', 'Herb gardens of Wan', 'relief', .5], jianye: ['石头城', 'Stone fortress', 'defence', .15], wu: ['吴中织造', 'Looms of Wu', 'crates', 1.5], kuaiji: ['越窑', 'Yue kilns', 'price', .1],
  xiangyang: ['襄阳学舍', 'Xiangyang academy', 'scholar', .75], jiangxia: ['夏口水寨', 'Xiakou river fort', 'defence', .12], jiangling: ['江陵船厂', 'Jiangling shipyard', 'ship', .3], changsha: ['仲景医坊', "Zhang Ji's clinic", 'relief', .5],
  wuling: ['五溪木场', 'Five Streams timber', 'wood', .3], lingling: ['零陵香市', 'Fragrance market', 'crave', 2], guiyang: ['桂阳银坑', 'Guiyang silver pits', 'treasure', 1], yuzhang: ['豫章楼船', 'Tower ships of Yuzhang', 'ship', .3],
  zitong: ['剑阁', 'Sword Gate', 'defence', .2], chengdu: ['锦官城', 'Brocade office', 'crave', 2], jiangzhou: ['巴渝舞', 'Dances of Ba', 'order', 5], yongan: ['巫峡盐泉', 'Gorge salt springs', 'toll', 12],
  jianning: ['朱提银窟', 'Zhuti silver mines', 'treasure', 1], yunnan: ['蜀身毒道', 'Road to India', 'info', 4],
};
// the rest gets a gift by the kind of its special good, named after the good
const GIFT_BY_KIND = {
  cloth: ['织坊', 'looms', 'crates', 1.5], food: ['市集', 'fair', 'order', 4], metal: ['冶坊', 'forges', 'smith', .25], beast: ['牧场', 'pastures', 'horse', 6],
  spice: ['香市', 'market', 'crave', 2], jewel: ['匠坊', 'workshops', 'treasure', 1], letters: ['书楼', 'library', 'scholar', .5], ware: ['作坊', 'masters', 'price', .1],
};

// ---- map: docks, roads, rivers ----
const cityRow = {}; W.Cities.forEach((l, i) => { const p = l.split('|'); cityRow[p[0]] = { id: i, zh: p[1], land: +p[4], ind: +p[5], town: +p[6], culture: p[10] }; });
const cityCn = {}; C.Cities.forEach((l, i) => cityCn[l.split('|')[0]] = i);
const deg = {}; W.Links.forEach(l => l.split('-').forEach(k => deg[k] = (deg[k] || 0) + 1));
const nb = {}; W.Links.forEach(l => { const [a, b] = l.split('-'); (nb[a] = nb[a] || []).push(b); (nb[b] = nb[b] || []).push(a); });
const PO = SG.Places.ports, PP = SG.Places.pos;
const store = {}; const ctx = { window: { SG: { Land: { put: (k, v) => { store[k] = v; } } } } }; ctx.SG = ctx.window.SG; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'art/land/world.js'), 'utf8'), ctx);
const meta = store.world;
// river graph: every river is a chain of points; ends are tied to the nearest other river (≤ 3.2 units) and rivers to docks (≤ 6 units)
const node = [], adj = []; const add = (x, y) => { node.push([x, y]); adj.push([]); return node.length - 1; }, tie = (a, b, w) => { adj[a].push([b, w]); adj[b].push([a, w]); };
const chains = meta.rivers.map(r => { const ids = []; for (let i = 0; i < r[2].length; i += 2) { const n = add(r[2][i], r[2][i + 1]); if (ids.length) tie(ids[ids.length - 1], n, Math.hypot(node[n][0] - node[ids[ids.length - 1]][0], node[n][1] - node[ids[ids.length - 1]][1])); ids.push(n); } return { name: r[0], ids }; });
const near = (x, y, skip, lim) => { let b = -1, bd = lim; chains.forEach((c, ci) => { if (ci === skip) return; for (const n of c.ids) { const d = Math.hypot(node[n][0] - x, node[n][1] - y); if (d < bd) { bd = d; b = n; } } }); return [b, bd]; };
chains.forEach((c, ci) => { for (const e of [c.ids[0], c.ids[c.ids.length - 1]]) { const [n, d] = near(node[e][0], node[e][1], ci, 3.2); if (n >= 0) tie(e, n, d); } });
const dock = {}, riverOf = {};
for (const k in PO) { const [x, y, , sea] = PO[k]; const [n, d] = near(x, y, -1, sea ? 4 : 6); if (n < 0) continue; dock[k] = add(x, y); tie(dock[k], n, d); riverOf[k] = chains.find(c => c.ids.includes(n)).name; }
const dockAt = new Map(Object.entries(dock).map(([k, n]) => [n, k]));
const river = [];
for (const k in dock) { // first docks reached along the water
  const dist = new Map([[dock[k], 0]]), done = new Set();
  for (;;) { let u = -1, ud = 1e9; for (const [n, d] of dist) if (!done.has(n) && d < ud) { u = n; ud = d; } if (u < 0 || ud > 95) break; done.add(u);
    const at = dockAt.get(u); if (at && at !== k) { if (cityRow[k].id < cityRow[at].id) river.push([k, at, +ud.toFixed(1)]); continue; }
    for (const [v, w] of adj[u]) if (!done.has(v) && ud + w < (dist.get(v) ?? 1e9)) dist.set(v, ud + w); }
}
// hand-made: coast hops the game does not draw as sea lanes yet (China map has none)
const COAST = [['beihai', 'wu'], ['wu', 'kuaiji'], ['guangling', 'wu'], ['jianye', 'wu']];
const riverSet = new Set(river.map(r => r[0] + '-' + r[1]));
const seaLegs = [...(W.SeaLinks || []).map(l => l.split('-')), ...COAST.filter(([a, b]) => !riverSet.has(a + '-' + b) && !riverSet.has(b + '-' + a))]
  .map(([a, b]) => [a, b, +Math.hypot(PP[a][0] - PP[b][0], PP[a][1] - PP[b][1]).toFixed(1)]);

// ---- aptitudes: how well each city suits each of the six callings, 0–3 stars ----
const CALL = ['granary', 'emporium', 'learning', 'forge', 'stronghold', 'harbour'];
const keys = Object.keys(rows), hub = c => SG.Econ.hubTier({ name: c.zh });
const raw = {}; for (const k of keys) { const c = cityRow[k], r = rows[k], p = PO[k];
  const other = (nb[k] || []).filter(j => (reg8[j] || rows[j].group) !== (reg8[k] || rows[k].group)).length;
  raw[k] = [ c.land / 100 + (['稻米', '粮谷'].includes(r.common.zh) ? 1.2 : 0) + (r.good.kind === 'food' ? .8 : 0) + (p && !p[3] ? .5 : 0),
    (c.ind + c.town) / 220 + deg[k] * .5 + hub(c) * .7 + (r.good.kind === 'cloth' || r.good.kind === 'ware' ? .6 : 0),
    c.town / 130 + (r.good.kind === 'letters' ? 3 : 0) + (r.good.kind === 'spice' ? .7 : 0) + hub(c) * .3,
    r.ore * 1.1 + r.wood * .3 + (r.good.kind === 'metal' ? 1.8 : 0) + (r.good.kind === 'beast' ? .5 : 0),
    deg[k] * .55 + other * .8 + (r.wood >= 2 && !p ? .8 : 0) + (r.good.kind === 'beast' ? .8 : 0),
    p ? (p[3] ? 3.2 : 1.6) + (k in dock && p[3] ? .6 : 0) + deg[k] * .15 : -9 ]; }
const z = CALL.map((_, i) => { const v = keys.map(k => raw[k][i]).filter(x => x > -5), m = v.reduce((a, b) => a + b) / v.length, s = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); return x => x < -5 ? -9 : (x - m) / s; });
const cities = {}; const count = CALL.map(() => 0);
// give the 3 stars where a city stands out, while keeping the six callings about equally common
const quota = [42, 40, 36, 38, 34, 40]; const zs = {}; keys.forEach(k => zs[k] = raw[k].map((x, i) => z[i](x)));
const pairs = []; keys.forEach(k => zs[k].forEach((v, i) => { if (v > -5) pairs.push([v, k, i]); })); pairs.sort((a, b) => b[0] - a[0]);
const best = {}; for (const [, k, i] of pairs) if (best[k] === undefined && count[i] < quota[i]) { best[k] = i; count[i]++; }
for (const k of keys) { const c = cityRow[k], r = rows[k], p = PO[k];
  const rest = CALL.map((_, i) => i).filter(i => i !== best[k] && zs[k][i] > -5).sort((a, b) => zs[k][b] - zs[k][a]); const great = hub(c) >= 3 || c.ind + c.town > 1000;
  const apt = CALL.map(() => 0); apt[best[k]] = 3; const give = great ? [3, 2, 1, 1] : [2, 1, 1, 0]; rest.forEach((i, n) => { apt[i] = give[n] || 0; });
  const g = GIFT38[k], q = GIFT_BY_KIND[r.good.kind];
  cities[k] = { zh: c.zh, en: en[c.zh] || k, region: rows[k].group, sub: reg8[k] || null, culture: c.culture, good: r.good, common: { zh: r.common.zh, en: r.common.en }, wood: r.wood, ore: r.ore,
    water: p ? (p[3] ? 'sea' : 'river') : null, river: riverOf[k] || null, apt: Object.fromEntries(CALL.map((n, i) => [n, apt[i]])),
    gift: g ? { zh: g[0], en: g[1], fx: g[2], v: g[3] } : { zh: r.good.zh + q[0], en: r.good.en + ': ' + q[1], fx: q[2], v: q[3] } }; }
fs.writeFileSync(path.join(__dirname, 'cities.json'), '{\n' + keys.map(k => JSON.stringify(k) + ':' + JSON.stringify(cities[k])).join(',\n') + '\n}\n');
fs.writeFileSync(path.join(__dirname, 'water.json'), JSON.stringify({ note: 'Water legs between docks. [from, to, length in map units]. Months = max(1, round(length / 28)) by river, / 34 by sea. River legs follow the river courses of art/land/world.js.', river, sea: seaLegs }, null, 0).replace(/\],\[/g, '],\n['));
console.log('cities', keys.length, '| 3-star callings', CALL.map((n, i) => n + ' ' + count[i]).join(', '), '| river legs', river.length, '| sea legs', seaLegs.length, '| missing English', keys.filter(k => cities[k].en === k).length);
const cn = river.filter(r => r[0] in cityCn && r[1] in cityCn); console.log('China river legs:', cn.map(r => r.join(' ')).join(' · '));
console.log('China:', Object.keys(cityCn).map(k => k + ' ' + CALL.map(n => cities[k].apt[n]).join('')).join(' · '));
