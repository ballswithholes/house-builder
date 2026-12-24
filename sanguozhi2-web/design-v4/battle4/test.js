'use strict';
// node test.js [runs]: the battle without pictures. Two computer players; checks for people in walls, stuck people and time a step
const fs = require('fs'), path = require('path'), F = f => (0, eval)(fs.readFileSync(path.join(__dirname, f), 'utf8')); globalThis.window = globalThis; for (const f of ['model.js', 'anim.js', 'looks.js', 'sim.js', 'world.js']) F(f); const RT = globalThis.RT;
const tops = []; for (let r = 0; r < 16; r += 0.72) if ([[6.55, 9.45], [2, 4], [12, 14]].every(c => r < c[0] || r > c[1])) tops.push([-0.55, 2.2, r - 7.5]);
for (let k = 0; k < +(process.argv[2] || 3); k++) {
  const S = RT.muster(new RT.Sim(RT.world(), { seed: 100 + k * 7 }), tops); let ms = 0, worst = 0, inWall = 0, log = []; const mine = S.units.filter(u => u.side === 0).map(u => u.i), bows = mine.filter(i => S.units[i].R.far), mel = mine.filter(i => !S.units[i].R.far); let ph = 0;
  for (let n = 0; n < 30 * 600 && !S.over; n++) {
    if (n === 30) S.order(mine, { t: 'amove', x: -6, z: 0.5, face: Math.PI / 2 }); if (n % 90 === 0) { const out = S.units.some(u => u.on && u.side === 1 && !u.wall && u.x < -0.5), op = S.ways.findIndex(w => w.open), idle = mel.filter(i => S.units[i].on && S.units[i].ord.t === 'idle' && S.units[i].tgt < 0); if (out && idle.length) { const e = S.units.find(u => u.on && u.side === 1 && !u.wall && u.x < -0.5); S.order(idle, { t: 'amove', x: e.x, z: e.z }); } else if (!out && op < 0 && ph < 1) { ph = 1; log.push('gate ' + Math.round(S.t)); S.order(mel, { t: 'attack', way: 0 }); S.order(bows, { t: 'amove', x: -6, z: 0.5, face: Math.PI / 2 }); } else if (op >= 0 && ph < 2) { ph = 2; log.push('open ' + Math.round(S.t)); } if (op >= 0 && idle.length) S.order(idle.concat(bows), { t: 'amove', x: 9, z: 0.5, face: Math.PI / 2 }); }
    const a = process.hrtime.bigint(); S.step(); const d = Number(process.hrtime.bigint() - a) / 1e6; ms += d; worst = Math.max(worst, d); if (n % 30 === 0) for (const u of S.units) { if (u.on && !u.wall && S.wall(u.x, u.z)) inWall++; if (!isFinite(u.x + u.z + u.yaw)) throw new Error('NaN ' + u.i); } S.ev.length = 0;
  }
  const c = s => S.units.filter(u => u.on && u.side === s).length; console.log('seed', k, 'end', JSON.stringify(S.over), 'sec', Math.round(S.t), 'left', c(0), c(1), log.join(', '), '| ms/step', (ms / S.n).toFixed(2), 'worst', worst.toFixed(1), 'in wall', inWall);
}
