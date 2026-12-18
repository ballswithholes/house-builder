'use strict';
/* ==========================================================================
   各地域武将强度统计（Node，无依赖）：每个地域的人数、武力 / 智力 / 政治前列、90+ 名将数、女性武将。
   武将的地域：有势力者按势力地域；在野者按所在城开局的城主势力，无主城按城池文化最常见的地域。
   用法：node tests/region-stats.js [--json 输出文件]
   ========================================================================== */
const path = require('path');
const fs = require('fs');
const vm = require('vm');
global.window = global;
const dir = path.join(__dirname, '..', 'js');
for (const f of ['core.js', 'world-geo.js', 'data.js', 'world-data.js']) vm.runInThisContext(fs.readFileSync(path.join(dir, f), 'utf8'), { filename: f });
const SG = global.SG, W = SG.Scenarios.world, WD = SG.WorldData;

function stats() {
  const regName = {}; for (const r of W.Regions) regName[r.id] = r.name;
  const cityCult = {}; for (const l of W.Cities) { const p = l.split('|'); cityCult[p[0]] = p[10] || 'han'; }
  const owner = {}; for (const l of W.Generals) { const p = l.split('|'); if (p[4] !== '-' && !owner[p[5]]) owner[p[5]] = p[4]; }
  const cultReg = {};
  for (const l of W.Factions) { const p = l.split('|'); const c = p[6] || 'han', r = p[7] || 'zhongyuan'; (cultReg[c] = cultReg[c] || {})[r] = (cultReg[c][r] || 0) + 1; }
  const regOfCult = c => { const m = cultReg[c]; if (!m) return 'zhongyuan'; return Object.entries(m).sort((a, b) => b[1] - a[1])[0][0]; };
  const gens = W.Generals.map(l => {
    const p = l.split('|');
    const fac = p[4];
    const region = fac !== '-' ? WD.regionOfFaction(fac) : owner[p[5]] ? WD.regionOfFaction(owner[p[5]]) : regOfCult(cityCult[p[5]]);
    return { name: p[0], war: +p[1], intel: +p[2], pol: +p[3], faction: fac, city: p[5], hidden: p[8] === '1', culture: p[9] || 'han', region, sex: WD.sexOf(p[0]) };
  });
  const by = {};
  for (const g of gens) (by[g.region] = by[g.region] || []).push(g);
  const top = (a, k, n) => a.slice().sort((x, y) => y[k] - x[k]).slice(0, n).map(g => g.name + ' ' + g[k]);
  const out = [];
  for (const r of W.Regions) {
    const a = by[r.id] || [];
    const best = a.map(g => Math.max(g.war, g.intel, g.pol));
    out.push({
      id: r.id, name: r.name, n: a.length,
      war90: a.filter(g => g.war >= 90).length, int90: a.filter(g => g.intel >= 90).length, pol90: a.filter(g => g.pol >= 90).length,
      star: best.filter(b => b >= 90).length, maxWar: Math.max(...a.map(g => g.war)), maxInt: Math.max(...a.map(g => g.intel)), maxPol: Math.max(...a.map(g => g.pol)),
      avgBest: Math.round(best.reduce((s, b) => s + b, 0) / Math.max(1, a.length)),
      topWar: top(a, 'war', 5), topInt: top(a, 'intel', 5), topPol: top(a, 'pol', 3),
      female: a.filter(g => g.sex === 'f').length,
    });
  }
  return { regions: out, gens };
}
module.exports = { stats };
if (require.main === module) {
  const { regions, gens } = stats();
  for (const r of regions) console.log([r.id.padEnd(11), r.name.padEnd(8), 'n=' + r.n, 'W90=' + r.war90, 'I90=' + r.int90, 'P90=' + r.pol90, 'star=' + r.star, 'max ' + r.maxWar + '/' + r.maxInt + '/' + r.maxPol, 'avgBest=' + r.avgBest, 'f=' + r.female].join('  '), '\n   W: ' + r.topWar.join(', '), '\n   I: ' + r.topInt.join(', '));
  const fem = gens.filter(g => g.sex === 'f');
  console.log('\nfemale (' + fem.length + '): ' + fem.map(g => g.name + ' ' + g.war + '/' + g.intel + '/' + g.pol + ' ' + g.region).join(' · '));
  const i = process.argv.indexOf('--json'); if (i > 0) fs.writeFileSync(process.argv[i + 1], JSON.stringify({ regions, gens }));
  // --check：每个地域至少 3 位有一项 90+ 的武将，且武力与智力最高者都不低于 90（退出码 = 不达标的地域数）
  if (process.argv.indexOf('--check') > 0) {
    const bad = regions.filter(r => r.star < 3 || r.maxWar < 90 || r.maxInt < 90);
    for (const r of bad) console.log('  FAIL ' + r.name + ': star ' + r.star + ', max war ' + r.maxWar + ', max intel ' + r.maxInt);
    console.log(bad.length ? bad.length + ' FAILED' : 'ALL OK');
    process.exit(bad.length);
  }
}
