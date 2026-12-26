'use strict';
// The numbers of every piece of gear, from its slot, tier and rank (rules: STATS.md; table: ../battle4/sheet.js) and its character (shape.json, lean.js):   node design-v4/items/balance.js [--dry]   then node tools/gen-items.js
// Writes stats, rank, kinds (types[].lean), the dictionary of the stats (statKeys) and puts the prices in the order of strength. Same input, same output
const fs = require('fs'), path = require('path'), F = path.join(__dirname, '../items.json'), D = JSON.parse(fs.readFileSync(F, 'utf8')), SHAPE = JSON.parse(fs.readFileSync(path.join(__dirname, 'shape.json'), 'utf8')), LEAN = require('./lean.js'); require('../battle4/sheet.js');
const H = globalThis.RT.SHEET, T = H.TIER, bad = [];
D.statKeys = {}; for (const k in H.ALL) { const q = H.ALL[k]; D.statKeys[k] = { name: q.n[1], unit: q.u, cap: q.cap, w: q.w, scope: H.S[k] ? 'battle' : 'peace', note: q.t[1] }; if (q.less) D.statKeys[k].less = true; }
for (const t in D.types) { const l = LEAN[t]; if (!l) { bad.push('no lean for ' + t); continue; } delete D.types[t].profile; D.types[t].lean = [l.main].concat(l.more); if (l.of) D.types[t].of = l.of; }
for (const i of D.items) {
  const s = SHAPE[i.id], l = LEAN[i.type]; if (!s) { bad.push('no shape for ' + i.id); continue; } const gift = i.stats && i.stats.gift || i.gift; if (gift > 1) i.gift = gift;
  i.rank = s[0]; i.stats = H.build(i.slot, T.indexOf(i.rarity), s[0], [...new Set([l.main].concat(s.slice(1), l.more))]);
}
// prices: the same purse as before within a slot and tier, the stronger piece costs more
const G = {}; for (const i of D.items) if (typeof i.price === 'number' && i.id !== 'dilu') (G[i.slot + i.rarity] || (G[i.slot + i.rarity] = [])).push(i);
for (const k in G) { const P = G[k].map(i => i.price).sort((a, b) => a - b), L = G[k].slice().sort((a, b) => a.rank - b.rank || a.price - b.price || (a.id < b.id ? -1 : 1)); L.forEach((i, j) => { if (i.value === i.price) i.value = P[j]; i.price = P[j]; }); }
if (bad.length) { console.error(bad.join('\n')); process.exit(1); } if (!process.argv.includes('--dry')) fs.writeFileSync(F, JSON.stringify(D, null, 1) + '\n');
const by = {}; for (const i of D.items) { const p = H.power(i.stats) / H.SLOT[i.slot]; (by[i.rarity] || (by[i.rarity] = [])).push(p); } for (const t of T) console.log(t.padEnd(10), by[t].length, 'pieces, strength', Math.min(...by[t]).toFixed(1), '–', Math.max(...by[t]).toFixed(1));
