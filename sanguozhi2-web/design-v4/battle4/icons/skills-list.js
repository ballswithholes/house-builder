/* the 52 skills: who stands there, how, and what is painted round him (skills.py). n = general + number of the skill */
const F = Math.PI, ride = (m, o) => Object.assign({ m, p: [0, 0], yaw: F + 0.6 }, o), foot = (m, o) => Object.assign({ m, foot: 1, p: [0, 0], yaw: F + 0.45 }, o);
const horse = { t: [-0.08, 0.80, 0], yaw: 0, pit: 0.02, d: 2.9, fov: 27 }, body = { t: [-0.04, 0.48, 0], yaw: 0, pit: 0.02, d: 2.05, fov: 27 }, bust = { t: [0, 0.62, 0], yaw: 0, pit: 0, d: 1.25, fov: 27 }, face = { t: [0, 0.69, 0], yaw: 0, pit: 0, d: 0.86, fov: 27 }, wide = { t: [0, 0.52, 0], yaw: 0, pit: 0.06, d: 3.1, fov: 27 };
const men = (k, n, w, z, o) => Array.from({ length: n }, (_, i) => Object.assign({ m: k, k: i % 4, p: [(n > 1 ? i / (n - 1) - 0.5 : 0) * w, z + (i % 2) * 0.14], yaw: F }, o));
const C = { guanyu: [0.30, 0.92, 0.58], zhangfei: [1, 0.44, 0.24], liubei: [1, 0.62, 0.72], zhaoyun: [0.62, 0.86, 1], huangzhong: [1, 0.76, 0.32], huangdao: [1, 0.50, 0.20], machao: [0.98, 0.93, 0.72], zhugeliang: [0.42, 0.98, 0.88], caocao: [0.62, 0.58, 1], xiahoudun: [1, 0.38, 0.20], dianwei: [1, 0.62, 0.28], zhangliao: [0.38, 0.64, 1], simayi: [0.74, 0.46, 1], lubu: [1, 0.22, 0.32] };
const L = {
  guanyu: [
    { men: [foot('guanyu', { clip: 'f', t: 0.52, shout: 1 })], cam: body, fx: [['slash', 0.50, 0.52, 0.42, -200, -10, 1]] },
    { men: [foot('guanyu', { clip: 'a1', t: 0.34, shout: 0.6, p: [-0.12, 0] })], cam: body, fx: [['slash', 0.62, 0.30, 0.52, 40, 160, 1], ['star', 0.70, 0.76, 0.24]] },
    { men: [foot('guanyu', { clip: 'i.raise', yaw: F + 0.2 })].concat(men('spear', 2, 1.0, 0.45, { g: 1 })), cam: { ...body, t: [0, 0.56, 0], d: 2.1 }, fx: [['aura'], ['motes', 26]] },
    { men: [ride('guanyu', { rear: 0.8, clip: 'a1', t: 0.2, shout: 1 })], cam: { ...horse, t: [-0.05, 0.62, 0], d: 3.3 }, fx: [['wave']] }],
  zhangfei: [
    { men: [foot('zhangfei', { shout: 1, yaw: F + 0.35 })], cam: { ...face, t: [0.03, 0.69, 0], d: 0.95 }, fx: [['shout', 0.44, 0.62]] },
    { men: [foot('zhangfei', { clip: 'a1', t: 0.40, shout: 1, yaw: F + 0.75 })], cam: { ...body, t: [-0.20, 0.50, 0] }, fx: [['thrust', 0.38, 0.52, 0.96, 0.6]] },
    { men: [foot('zhangfei', { shout: 1, yaw: F - 0.2 })], cam: { ...bust, d: 1.05 }, fx: [['flames', 0.9], ['aura']] },
    { men: [ride('zhangfei', { rear: 1, clip: 'cheer', t: 0.5, shout: 1 })], cam: { ...horse, t: [-0.05, 0.72, 0], d: 3.3 }, fx: [['quake', 0.90], ['stones', 22]] }],
  liubei: [
    { men: [foot('liubei', { clip: 'i.halt', yaw: F + 0.15 })], cam: { ...bust, t: [0.04, 0.58, 0], d: 1.5 }, fx: [['hand', 0.60, 0.44], ['motes', 40, [0.55, 1, 0.55]]] },
    { men: [foot('liubei', { clip: 'dual.f', t: 0.45, shout: 1 })], cam: body, fx: [['slash', 0.5, 0.56, 0.42, 170, 330, 1], ['slash', 0.5, 0.52, 0.40, -10, 150, 0.8]] },
    { men: [foot('liubei', { yaw: F + 0.1, p: [0, -0.2] })].concat(men('shield', 3, 1.3, 0.4, { g: 0 })), cam: { ...wide, d: 2.5, t: [0, 0.50, 0] }, fx: [['aura'], ['motes', 24, [1, 0.86, 0.6]]] },
    { men: [foot('liubei', { clip: 'i.raise', yaw: F, p: [0, -0.25], shout: 0.4 }), foot('guanyu', { clip: 'i.raise', yaw: F - 0.25, p: [0.52, 0.1] }), foot('zhangfei', { clip: 'i.raise', yaw: F + 0.25, p: [-0.52, 0.1], shout: 1 })], cam: { ...wide, t: [0, 0.66, 0], d: 2.9 }, fx: [['aura'], ['petals', 46]] }],
  zhaoyun: [
    { men: [ride('zhaoyun', { v: 8, ph: 0.12, clip: 'a1', t: 0.36, shout: 1, yaw: F + 0.8 })], cam: { ...horse, t: [-0.2, 0.74, 0] }, fx: [['thrust', 0.2, 0.42, 0.97, 0.62], ['speed', 18]] },
    { men: [ride('zhaoyun', { yaw: F + 0.45, clip: 'block', t: 0 })], cam: horse, fx: [['bubble', 0.5, 0.52, 0.43]] },
    { men: [foot('zhaoyun', { yaw: F + 0.15, clip: 'a2', t: 0.2, shout: 0.6 })].concat(men('rspear', 4, 1.7, -0.62, { yaw: 0, g: 1 })), cam: { ...wide, d: 2.5 }, fx: [['aura']] },
    { men: [ride('zhaoyun', { rear: 0.7, clip: 'cheer', t: 0.5, shout: 1 })], cam: { ...horse, d: 3.2 }, fx: [['cross', 7]] }],
  huangdao: [
    { men: [foot('huangdao', { clip: 'glaive.f', t: 0.52, shout: 1 })], cam: { ...body, d: 2.2 }, fx: [['slash', 0.50, 0.50, 0.44, -190, 0, 1.1]] },
    { men: [foot('huangdao', { clip: 'glaive.a1', t: 0.34, yaw: F + 0.85, v: 6, ph: 0.12, shout: 0.6 })], cam: { ...body, t: [-0.16, 0.50, 0], d: 2.2 }, fx: [['thrust', 0.24, 0.50, 0.97, 0.66], ['speed', 20]] },
    { men: [foot('huangdao', { yaw: F + 0.12, g: 1 })], cam: { ...bust, t: [0, 0.66, 0], d: 1.45 }, fx: [['bubble', 0.5, 0.52, 0.44]] },
    { men: [foot('huangdao', { clip: 'glaive.a2', t: 0.36, y: undefined, shout: 1, yaw: F + 0.35 })], cam: { ...body, t: [-0.02, 0.56, 0], d: 2.6 }, fx: [['quake', 0.92], ['stones', 24], ['slash', 0.52, 0.40, 0.46, 150, 330, 0.9]] }],
  huangzhong: [
    { men: [foot('huangzhong', { clip: 'bow.a1', t: 0.80, yaw: F + 0.85 })], cam: { ...body, t: [-0.10, 0.52, 0], d: 1.9 }, fx: [['volley', 5, 0.52, 0.42]] },
    { men: [foot('huangzhong', { clip: 'bow.a1', t: 0.80, yaw: F + 0.55 })], cam: { ...bust, t: [-0.04, 0.62, 0], d: 1.25 }, fx: [['thrust', 0.38, 0.42, 0.98, 0.78]] },
    { men: [foot('huangzhong', { yaw: F + 0.15, g: 1 })], cam: { ...bust, d: 1.15 }, fx: [['aura'], ['motes', 20]] },
    { men: men('bow', 3, 1.3, 0, { clip: 'bow.a1', t: 0.8, yaw: F + 0.5 }).concat([foot('huangzhong', { clip: 'i.point', p: [0.1, -0.5], yaw: F + 0.3, shout: 1 })]), cam: { ...wide, t: [0, 0.62, 0], d: 2.9 }, fx: [['rain', 26]] }],
  machao: [
    { men: [ride('machao', { v: 9, ph: 0.62, clip: 'a1', t: 0.36, shout: 1, yaw: F + 0.85 })], cam: { ...horse, t: [-0.16, 0.74, 0] }, fx: [['speed', 30], ['star', 0.90, 0.62, 0.22]] },
    { men: [foot('machao', { clip: 'a1', t: 0.40, shout: 1, yaw: F + 0.7 })], cam: { ...body, t: [-0.18, 0.5, 0] }, fx: [['thrust', 0.4, 0.4, 0.96, 0.3], ['thrust', 0.4, 0.5, 0.97, 0.52], ['thrust', 0.4, 0.6, 0.94, 0.76]] },
    { men: [ride('machao', { v: 7, ph: 0.1, yaw: F + 0.5, p: [0, -0.3] }), { m: 'horse', p: [-0.72, 0.5], yaw: F + 0.5, v: 7, ph: 0.5 }, { m: 'horse', k: 1, p: [0.72, 0.6], yaw: F + 0.5, v: 7, ph: 0.8 }], cam: { ...horse, d: 3.6, t: [0, 0.74, 0] }, fx: [['aura'], ['speed', 12]] },
    { men: [ride('machao', { v: 9, ph: 0.1, yaw: F + 0.2, clip: 'cheer', t: 0.5, shout: 1, p: [0, -0.5] })].concat([-1.1, -0.6, 0.6, 1.1].map((x, i) => ({ m: 'horse', k: i, p: [x, 0.5 + (i % 2) * 0.3], yaw: F + 0.1, v: 9, ph: i * 0.27 }))), cam: { ...horse, d: 4.0, t: [0, 0.80, 0], pit: 0.10 }, fx: [['ghost'], ['smoke', 14]] }],
  zhugeliang: [
    { men: [foot('zhugeliang', { clip: 'fan.a1', t: 0.42, yaw: F + 0.55 })], cam: { ...body, t: [-0.12, 0.52, 0], d: 1.95 }, fx: [['fireball', 0.80, 0.52, 0.24], ['flames', 0.5, [1, 0.58, 0.20]]] },
    { men: [foot('zhugeliang', { clip: 'i.halt', yaw: F + 0.1 })], cam: { ...body, t: [0, 0.42, 0], d: 2.4 }, fx: [['bagua', 0.86, 0.46], ['rocks']] },
    { men: [foot('zhugeliang', { yaw: F - 0.25 })], cam: { ...face, d: 0.98 }, fx: [['starmap']] },
    { men: [foot('zhugeliang', { clip: 'i.raise', yaw: F + 0.1, shout: 0.4 })], cam: { ...body, t: [0, 0.60, 0], d: 2.5 }, fx: [['twister', [1, 0.50, 0.16]], ['flames', 0.75, [1, 0.55, 0.18]]] }],
  caocao: [
    { men: [foot('caocao', { clip: 'i.lead', yaw: F + 0.72, shout: 1 })].concat(men('rspear', 2, 0.9, 0.55, { yaw: F + 0.6, v: 4 })), cam: { ...body, t: [-0.16, 0.54, 0], d: 2.1 }, fx: [['speed', 16], ['aura']] },
    { men: [foot('caocao', { clip: 'i.point', yaw: F + 0.1 })], cam: { ...bust, t: [0.05, 0.60, 0], d: 1.55 }, fx: [['plums', 9], ['motes', 24, [0.6, 1, 0.6]]] },
    { men: [foot('caocao', { yaw: F + 0.42 })], cam: { ...face, d: 0.95 }, fx: [['darkness'], ['flames', 0.45, [0.55, 0.40, 1]]] },
    { men: [foot('caocao', { clip: 'i.raise', yaw: F, p: [0, -0.2], shout: 0.5 })].concat(men('rshield', 4, 1.6, 0.35, { g: 1 })), cam: { ...wide, d: 2.8, t: [0, 0.60, 0] }, fx: [['bubble', 0.5, 0.56, 0.46], ['bubble', 0.5, 0.56, 0.36]] }],
  xiahoudun: [
    { men: [ride('xiahoudun', { v: 9, ph: 0.12, clip: 'a1', t: 0.42, shout: 1, yaw: F + 0.8 })], cam: { ...horse, t: [-0.14, 0.76, 0] }, fx: [['speed', 24], ['flames', 0.30]] },
    { men: [foot('xiahoudun', { clip: 'i.halt', shout: 1, yaw: F + 0.1 })], cam: { ...body, t: [0, 0.50, 0], d: 1.95 }, fx: [['quake', 0.90], ['shout', 0.5, 0.36]] },
    { men: [foot('xiahoudun', { yaw: F + 0.15, shout: 0.7 })], cam: { ...face, d: 0.88 }, fx: [['spikes']] },
    { men: [foot('xiahoudun', { clip: 'f', t: 0.40, shout: 1, yaw: F + 0.3 })], cam: { ...body, d: 2.1 }, fx: [['flames', 1.0], ['slash', 0.5, 0.5, 0.44, -190, -30, 0.8]] }],
  dianwei: [
    { men: [foot('dianwei', { clip: 'dual.f', t: 0.5, shout: 1 })], cam: { ...body, d: 2.2 }, fx: [['slash', 0.5, 0.55, 0.43, 160, 345, 1], ['slash', 0.5, 0.55, 0.36, -20, 150, 0.8]] },
    { men: [foot('dianwei', { clip: 'a1', t: 0.36, shout: 1, yaw: F + 0.7, p: [0.16, 0] })], cam: { ...body, t: [-0.1, 0.52, 0] }, fx: [['disc', 0.80, 0.24, 0.12], ['disc', 0.88, 0.56, 0.12], ['disc', 0.72, 0.82, 0.10]] },
    { men: [foot('dianwei', { yaw: F, g: 1, clip: 'dual.block', t: 0 })], cam: { ...bust, d: 1.2, t: [0, 0.58, 0] }, fx: [['aura'], ['bubble', 0.5, 0.55, 0.47]] },
    { men: [foot('dianwei', { clip: 'cheer', t: 0.28, shout: 1, yaw: F, p: [0, 0] })], bg: 0.9, soft: 0.8, at: [-1.75, 0.5], cam: { t: [0, 0.72, 0], yaw: Math.PI / 2, pit: 0.02, d: 2.7, fov: 28 }, turn: 1, fx: [['aura'], ['stuck', 7]] }],
  zhangliao: [
    { men: [ride('zhangliao', { v: 9, ph: 0.6, clip: 'a1', t: 0.42, shout: 1, yaw: F + 0.8 })], cam: { ...horse, t: [-0.14, 0.76, 0] }, fx: [['slash', 0.42, 0.52, 0.42, 120, 270, 1], ['speed', 18]] },
    { men: men('rspear', 3, 1.3, 0.3, { v: 4.6, ph: 0.3, yaw: F + 0.6 }).concat([foot('zhangliao', { v: 4.6, ph: 0.1, yaw: F + 0.6, p: [0, -0.35], shout: 0.8 })]), cam: { ...wide, d: 2.6 }, fx: [['speed', 34]] },
    { men: [foot('zhangliao', { yaw: F - 0.3, shout: 0 })], cam: { ...face, d: 0.95 }, fx: [['darkness'], ['flames', 0.6]] },
    { men: [ride('zhangliao', { rear: 1, clip: 'cheer', t: 0.5, shout: 1 })], cam: { ...horse, d: 3.3 }, fx: [['quake', 0.90], ['shout', 0.52, 0.30], ['speed', 8]] }],
  simayi: [
    { men: [foot('simayi', { clip: 'fan.a1', t: 0.42, yaw: F + 0.5 })], cam: { ...body, t: [-0.10, 0.50, 0], d: 1.95 }, fx: [['frost']] },
    { men: [foot('simayi', { yaw: F + 0.35, shout: 0.2 })], cam: { ...face, d: 0.92 }, fx: [['drain', 0.52, 0.44]] },
    { men: [foot('simayi', { yaw: F + 0.3 })], cam: { ...bust, d: 1.25 }, fx: [['darkness'], ['aura'], ['motes', 14]] },
    { men: [foot('simayi', { clip: 'i.raise', yaw: F + 0.1, shout: 0.6 })], cam: { ...body, t: [0, 0.62, 0], d: 2.5 }, fx: [['bolts', 4]] }],
  lubu: [
    { men: [foot('lubu', { clip: 'f', t: 0.52, shout: 1 })], cam: { ...body, d: 2.2 }, fx: [['slash', 0.50, 0.50, 0.44, -215, 5, 1.2]] },
    { men: [ride('lubu', { v: 10, ph: 0.62, shout: 1, yaw: F + 0.9, clip: 'a1', t: 0.3 })], cam: { ...horse, t: [-0.10, 0.78, 0] }, fx: [['speed', 26], ['flames', 0.35]] },
    { men: [foot('lubu', { yaw: F + 0.2, shout: 0.3 })], cam: { ...bust, d: 1.15, t: [0, 0.68, 0] }, fx: [['aura'], ['petals', 14, [0.95, 0.2, 0.25]]] },
    { men: [ride('lubu', { rear: 1, clip: 'cheer', t: 0.5, shout: 1 })], cam: { ...horse, t: [-0.04, 0.74, 0], d: 3.3 }, fx: [['quake', 0.90], ['stones', 26], ['flames', 0.55]] }]
};
module.exports = Object.entries(L).flatMap(([id, a]) => a.map((q, i) => { if (q.turn) q.men.forEach(m => (m.yaw = -Math.PI / 2)); return Object.assign({ n: id + i, col: C[id] }, q); }));
