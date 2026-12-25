'use strict';
/* node growth2/levels.js : how fast do generals level in war and in peace? One level, one purse of experience, whatever the work (LEVELS.md).
   Five ways to play, 40 campaigns each, 25 years, twelve generals. Prints when the five best generals reach level 10, 15 and 20, and how far apart the ways to play are. */
const N = module.exports = {
  need: l => 200 + 40 * l, start: 5, max: 20,
  battle: { won: 320, lost: 160, man: 12, gen: 60, duel: 150 },              // as in battle4/skills.js LV.pay
  routine: 40, fit: t => 0.75 + t / 200,                                     // a month in any post x how well it suits him (talent 50 = 1.0, 100 = 1.25)
  field: 0.5,                                                                // the month of a general without a post: marching, resting, filling up his troops
  moment: { build: 130, build4: 300, trip: 45, craving: 150, treaty: 200, favour: 120, insight: 240, tech: 70, bandits: 170, review: 260, find: 90, festival: 90, teach: 25 },
  behind: 0.08, behindMax: 0.8                                               // +8 % for every level he is behind the three best of the realm, at most +80 %
};
const TOTAL = l => { let s = 0; for (let i = N.start; i < l; i++) s += N.need(i); return s; };
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, M = N.moment;
// what a general at this work lives through in a month: [chance, experience]
const LIFE = {
  war:     [[1 / 8, () => { const won = rnd() < 0.68; return (won ? N.battle.won : N.battle.lost) + N.battle.man * (2 + rnd() * 9) + (rnd() < 0.45 ? N.battle.gen : 0) + (rnd() < 0.18 ? N.battle.duel : 0); }], [1 / 24, () => M.review]],
  drill:   [[1 / 9, () => M.bandits], [1 / 12, () => M.review * (0.5 + rnd() * 0.8)], [0.25, () => M.teach]],
  govern:  [[1 / 7, () => M.build], [1 / 60, () => M.build4], [1 / 12, () => M.festival + M.favour * 0.5]],
  engineer:[[1 / 4.5, () => M.build], [1 / 48, () => M.build4]],
  trade:   [[0.7, () => M.trip], [1 / 14, () => M.craving]],
  study:   [[1 / 4, () => M.tech], [1 / 18, () => M.insight], [0.25, () => M.teach]],
  envoy:   [[1 / 9, () => M.treaty], [1 / 10, () => M.favour]],
  search:  [[1 / 4, () => M.find], [1 / 20, () => M.insight * 0.5]]
};
const WAYS = { conqueror: { war: 8, govern: 2, engineer: 1, search: 1 }, trader: { trade: 5, govern: 3, drill: 3, envoy: 1 }, builder: { govern: 5, engineer: 3, drill: 3, trade: 1 }, scholar: { study: 4, envoy: 3, govern: 2, drill: 3 }, mixed: { war: 3, drill: 2, govern: 2, trade: 2, study: 2, envoy: 1 } };
const lv = x => { let l = N.start, s = x; while (l < N.max && s >= N.need(l)) { s -= N.need(l); l++; } return l + (l < N.max ? s / N.need(l) : 0); }, med = a => a.slice().sort((p, q) => p - q)[a.length >> 1];
if (require.main === module) {
  console.log('experience from level 5 to 20:', TOTAL(20)); const out = {};
  for (const w in WAYS) { const T = { 10: [], 15: [], 20: [] }, Y = { 5: [], 10: [], 15: [] }, last = [];
    for (let g = 0; g < 40; g++) {
      const L = []; for (const k in WAYS[w]) for (let i = 0; i < WAYS[w][k]; i++) L.push({ k, x: 0, t: 62 + rnd() * 34, from: L.length < 8 ? 0 : 12 + Math.floor(rnd() * 60), hit: {} });
      for (let m = 1; m <= 300; m++) {
        const top = L.map(q => lv(q.x)).sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b) / 3;
        for (const q of L) { if (m < q.from) continue; let e = N.routine * (q.k === 'war' ? N.field : 1) * N.fit(q.t); for (const [p, f] of LIFE[q.k]) if (rnd() < p) e += f(); q.x += e * (1 + Math.min(N.behindMax, N.behind * Math.max(0, top - lv(q.x)))); for (const l of [10, 15, 20]) if (!q.hit[l] && lv(q.x) >= l) q.hit[l] = m - (l < 20 ? 0 : 0); }
        if (m % 60 === 0 && Y[m / 12]) Y[m / 12].push(L.reduce((a, q) => a + lv(q.x), 0) / L.length);
      }
      for (const l of [10, 15, 20]) T[l].push(med(L.map(q => q.hit[l] || 301).sort((a, b) => a - b).slice(0, 5))); last.push(Math.max(...L.map(q => q.hit[20] || 301)));
    }
    out[w] = med(T[20]) / 12; console.log(w.padEnd(10), 'best five reach level 10 / 15 / 20 in year', [10, 15, 20].map(l => (med(T[l]) / 12).toFixed(1)).join(' / '), '| all twelve on average after 5, 10, 15 years: level', [5, 10, 15].map(y => med(Y[y]).toFixed(1)).join(', '), '| the last one at 20 in year', (med(last) / 12).toFixed(1));
  }
  const v = Object.values(out), a = Math.min(...v), b = Math.max(...v); console.log('fastest and slowest way are', Math.round((b / a - 1) * 100) + ' % apart', b / a < 1.15 && a > 8 && b < 16 ? '| LEVELS: all right' : '| LEVELS: to look at'); if (!(b / a < 1.15 && a > 8 && b < 16)) process.exit(1);
}
