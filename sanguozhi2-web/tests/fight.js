'use strict';
/* tests/fight.js — 单挑模式（格斗引擎）的无头检查
   node tests/fight.js            快速：指令判定、招式数据完整、伤害公式、四人互打若干局（不抛错、不超时、人人有胜场）
   node tests/fight.js --full     每对各打 20 局并打印胜率表 */
const path = require('path');
global.window = global; global.SG = {};
require(path.join(__dirname, '../js/fight-core.js'));
require(path.join(__dirname, '../js/fight-chars.js'));
const { Sim, AI, motion, damage, C } = SG.Fight;
const CH = SG.FightChars.list;
const FULL = process.argv.includes('--full');
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } };

// ---- 指令判定
ok(motion([5, 2, 3, 6], '236'), '236 recognised');
ok(!motion([3, 3, 3, 3], '236'), 'holding down-forward is not 236');
ok(motion([6, 5, 2, 3], '623'), '623 recognised');
ok(motion([2, 5, 2], '22'), '22 recognised');
ok(!motion([2, 2, 2], '22'), 'holding down is not 22');
ok(motion([6, 3, 2, 1, 4], '63214'), '63214 recognised');
ok(motion([2, 3, 6, 2, 3, 6], '236236'), '236236 recognised');

// ---- 伤害：武 / 智高者打得重，防的一方高者挨得轻
ok(damage(100, 98, 50) > damage(100, 40, 50), 'higher attack stat hits harder');
ok(damage(100, 70, 98) < damage(100, 70, 40), 'higher defence stat takes less');

// ---- 招式数据
ok(CH.length === 4, 'four characters');
const kinds = new Set(CH.map(c => c.kind));
ok(kinds.size === 4, 'one character of each kind');
for (const ch of CH) {
  const tag = ch.name;
  for (const id of ['5L', '5M', '5H', '2L', '2M', '2H', 'jL', 'jM', 'jH']) ok(ch.moves[id], tag + ' has normal ' + id);
  const all = Object.values(ch.moves);
  for (const s of ch.specials) for (const b in s.ver) all.push(s.ver[b]);
  for (const m of all) {
    const t = tag + ' ' + (m.id || '?');
    ok(m.s > 0 && m.a > 0 && m.r >= 0, t + ' frame data');
    for (const h of m.hits) {
      ok(h.f0 >= 1 && h.f1 >= h.f0 && h.f1 <= m.s + m.a + 2 + (m.travel || 0) + 60, t + ' hit window');
      ok(Array.isArray(h.box) && h.box.length === 4 && h.box[2] > h.box[0] && h.box[3] > h.box[1], t + ' hitbox shape');
      ok(h.dmg > 0 && h.dmg < 600, t + ' damage in range');
      ok(['mid', 'low', 'high', 'unblock'].includes(h.guard), t + ' guard line ' + h.guard);
    }
  }
  const keys = ch.specials.filter(s => s.key).map(s => s.key);
  ok(['S1', 'S2', 'S3'].every(k => keys.includes(k)), tag + ' has all three easy keys');
  ok(ch.specials.some(s => s.super), tag + ' has a super');
  ok(ch.combos && ch.combos.length >= 3, tag + ' lists combos');
}
const zhuge = CH.find(c => c.kind === 'caster'), xu = CH.find(c => c.kind === 'grappler');
ok(zhuge && zhuge.specials.filter(s => s.proj).length >= 2, 'caster builds around ranged moves');
ok(xu && xu.specials.some(s => /grab/.test(JSON.stringify(Object.values(s.ver)[0]))), 'grappler has a command grab');

// ---- 电脑互打
const N = FULL ? 20 : 3, wins = {}, table = {};
let timeouts = 0;
for (const a of CH) for (const b of CH) {
  if (a === b) continue;
  let wa = 0;
  for (let i = 0; i < N; i++) {
    const sim = new Sim(a, b, { intro: 0 });
    const A = new AI(sim, 0, { level: 0.6, seed: 11 + i * 7 }), B = new AI(sim, 1, { level: 0.6, seed: 97 + i * 13 });
    let r;
    try { r = sim.runToEnd(A, B); } catch (e) { ok(false, a.name + ' vs ' + b.name + ' threw ' + e.stack); continue; }
    if (!r) { timeouts++; continue; }
    const w = r.winner === 0 ? a : r.winner === 1 ? b : null;
    if (w) wins[w.name] = (wins[w.name] || 0) + 1;
    if (r.winner === 0) wa++;
    for (const f of sim.f) ok(f.hp >= 0 && f.hp <= f.hpMax && f.gauge >= 0 && f.gauge <= C.GAUGE_MAX, 'fighter state in range');
  }
  table[a.name + '→' + b.name] = Math.round(wa / N * 100) + '%';
}
ok(timeouts === 0, 'no match ran past its frame cap (' + timeouts + ')');
for (const ch of CH) ok((wins[ch.name] || 0) > 0, ch.name + ' wins at least once');
if (FULL) console.log(table);
console.log('wins', wins);
console.log(fails ? 'FIGHT: ' + fails + ' failures' : 'FIGHT OK');
process.exit(fails ? 1 : 0);
