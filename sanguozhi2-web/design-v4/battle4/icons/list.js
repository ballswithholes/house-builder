/* what every icon shows: men (figure, place, pose), engines, camera; units = fields of the battle, yaw 0 looks at the viewer's back */
const PI = Math.PI, F = PI; // F = faces the camera when the camera looks to +z
module.exports = [
  { n: 'gather', tone: 'jade', men: [{ m: 'guanyu', foot: 1, p: [0, -0.45], yaw: F + 0.2 }, { m: 'spear', p: [-0.50, 0.30], yaw: F - 0.5 }, { m: 'spear', k: 1, p: [0.50, 0.30], yaw: F + 0.5 }, { m: 'shield', p: [-0.92, 0.1], yaw: F - 0.8 }, { m: 'shield', k: 1, p: [0.92, 0.1], yaw: F + 0.8 }], cam: { t: [0, 0.50, 0], yaw: 0, pit: 0.08, d: 3.0, fov: 26 } },
  { n: 'amove', tone: 'red', men: [{ m: 'zhaoyun', p: [0, 0], yaw: F + 0.55, v: 7, ph: 0.12, clip: 'a1', t: 0.34, shout: 1 }], cam: { t: [-0.12, 0.66, 0], yaw: 0, pit: 0.02, d: 2.7, fov: 27 } },
  { n: 'hold', tone: 'blue', men: [{ m: 'shield', p: [0, 0], yaw: F + 0.35, clip: 'sword.block', t: 0.2, g: 1 }, { m: 'shield', k: 1, p: [-0.42, 0.22], yaw: F + 0.35, clip: 'sword.block', t: 0.2, g: 1 }, { m: 'spear', p: [0.34, 0.4], yaw: F + 0.3, g: 1 }], cam: { t: [-0.04, 0.42, 0], yaw: 0, pit: 0.06, d: 2.2, fov: 26 } },
  { n: 'stop', tone: 'red', men: [{ m: 'spear', foot: 1, p: [0, 0], yaw: F + 0.1, clip: 'i.halt' }], cam: { t: [0.06, 0.52, 0], yaw: 0, pit: 0.02, d: 1.55, fov: 26 } },
  { n: 'out', tone: 'amber', men: [{ m: 'spear', p: [0.22, -0.95], yaw: F - 0.75, v: 4.2, ph: 0.2 }], eng: [{ e: 'ram', p: [-0.55, 0.7], yaw: F - 0.55 }], arrow: 'l', cam: { t: [0.10, 0.42, 0], yaw: 0, pit: 0.10, d: 3.3, fov: 27 } },
  { n: 'ram', tone: 'amber', men: [], eng: [{ e: 'ram', p: [0, 0], yaw: F + 0.62, set: { sw: 0.3 } }], cam: { t: [-0.16, 0.38, 0], yaw: 0, pit: 0.10, d: 2.9, fov: 27 } },
  { n: 'ladder', tone: 'amber', men: [{ m: 'shield', p: [0.40, 0], y: 0.98, yaw: PI / 2, work: 'climb', t: 0.2 }, { m: 'spear', p: [0.02, 0], y: 0.10, yaw: PI / 2, work: 'climb', t: 0.7 }], eng: [{ e: 'ladder', p: [-1.5, 0], yaw: PI / 2, set: { sa: 1, sh: 1, st: 'up' } }], cam: { t: [0.36, 1.0, 0], yaw: PI / 2 + 0.75, pit: -0.02, d: 3.5, fov: 27 } },
  { n: 'tower', tone: 'amber', men: [], eng: [{ e: 'tower', p: [0, 0], yaw: F + 0.6 }], cam: { t: [0, 1.95, 0], yaw: 0, pit: 0.06, d: 5.6, fov: 27 } },
  { n: 'treb', tone: 'amber', men: [], eng: [{ e: 'treb', p: [0, 0], yaw: F + 1.0 }], cam: { t: [0.0, 1.0, 0], yaw: 0, pit: 0.10, d: 5.0, fov: 27 } },
  { n: 'call', tone: 'jade', men: [{ m: 'spear', p: [0, -0.4], yaw: F + 0.2, v: 4.4, ph: 0.15 }, { m: 'shield', p: [-0.46, 0.2], yaw: F + 0.2, v: 4.4, ph: 0.6 }, { m: 'shield', k: 1, p: [0.48, 0.3], yaw: F + 0.2, v: 4.4, ph: 0.4 }], cam: { t: [0, 0.42, 0], yaw: 0, pit: 0.10, d: 2.5, fov: 27 } },
  { n: 'gate', tone: 'amber', bg: 1, soft: 0.4, at: [-1.4, 0.5], men: [], cam: { t: [0, 0.85, 0], yaw: PI / 2 - 0.30, pit: 0.06, d: 5.2, fov: 28 } },
  { n: 'wall', tone: 'red', bg: 0.9, soft: 0.8, at: [-1.0, 4.4], men: [{ m: 'rbow', p: [0.25, 0], y: 2.12, yaw: -PI / 2 + 0.2, clip: 'a1', t: 0.6 }, { m: 'rbow', k: 1, p: [0.35, 0.62], y: 2.12, yaw: -PI / 2 + 0.2, clip: 'a1', t: 0.5 }], cam: { t: [0.1, 2.54, 0.24], yaw: PI / 2 - 0.35, pit: 0.0, d: 2.5, fov: 27 } },
  { n: 'free', tone: 'jade', men: [{ m: 'crew', p: [0, 0], yaw: F - 0.75, clip: 'i.point' }], eng: [{ e: 'treb', p: [-0.55, 1.5], yaw: F + 1.0 }], cam: { t: [0.14, 0.52, 0], yaw: 0, pit: 0.02, d: 1.95, fov: 27 } },
  { n: 'climb', tone: 'jade', bg: 0.85, soft: 0.8, at: [-1.92, 4.6], men: [{ m: 'shield', p: [0.40, 0], y: 0.98, yaw: PI / 2, work: 'climb', t: 0.2 }, { m: 'spear', p: [0.06, 0], y: 0.12, yaw: PI / 2, work: 'climb', t: 0.7 }], eng: [{ e: 'ladder', p: [-1.5, 0], yaw: PI / 2, set: { sa: 1, sh: 1, st: 'up' } }], cam: { t: [0.32, 0.95, 0], yaw: PI / 2 - 0.75, pit: -0.02, d: 3.7, fov: 27 } },
  { n: 'land', tone: 'amber', bg: 0.85, soft: 0.8, at: [-2.24, 5.4], men: [{ m: 'spear', p: [0.95, 0], y: 2.28, yaw: PI / 2, v: 4, ph: 0.2 }], eng: [{ e: 'tower', p: [0, 0], yaw: PI / 2, set: { sa: 1, st: 'up' } }], cam: { t: [0.95, 2.25, 0], yaw: 0.30, pit: 0.05, d: 4.4, fov: 27 } },
  { n: 'back', tone: 'blue', men: [], eng: [{ e: 'tower', p: [0, 0], yaw: 0.6 }], arrow: 'd', cam: { t: [-0.25, 1.72, 0], yaw: 0, pit: 0.10, d: 7.8, fov: 27 } },
  { n: 'word', tone: 'amber', men: [{ m: 'liubei', foot: 1, p: [0, 0], yaw: F + 0.2, clip: 'i.raise', shout: 0.2 }], cam: { t: [0.03, 0.66, 0], yaw: 0, pit: 0, d: 1.9, fov: 27 } },
  { n: 'now', tone: 'red', men: [{ m: 'liubei', foot: 1, p: [0, 0], yaw: F + 0.72, clip: 'i.lead', shout: 1 }], cam: { t: [-0.18, 0.55, 0], yaw: 0, pit: -0.02, d: 1.9, fov: 27 } },
  { n: 'sword', tone: 'red', men: [{ m: 'spear', p: [0.1, 0], yaw: F + 0.62, clip: 'a1', t: 0.42 }], cam: { t: [-0.1, 0.50, 0], yaw: 0, pit: 0.04, d: 2.0, fov: 27 } },
  { n: 'more', tone: 'blue', men: [{ m: 'machao', p: [0, 0], yaw: F + 0.6, rear: 1 }], cam: { t: [-0.05, 0.86, 0], yaw: 0, pit: 0.02, d: 2.9, fov: 27 } },
  { n: 'foe', tone: 'red', men: [{ m: 'lubu', p: [0, 0], yaw: F - 0.6, rear: 1 }], cam: { t: [0.05, 0.86, 0], yaw: 0, pit: 0.02, d: 2.9, fov: 27 } },
  { n: 'duel', tone: 'red', men: [{ m: 'zhangfei', foot: 1, p: [0.44, 0], yaw: F + 1.05, clip: 'a1', t: 0.42, shout: 1 }, { m: 'dianwei', foot: 1, p: [-0.46, 0.1], yaw: F - 1.05, clip: 'dual.a1', t: 0.36, shout: 1 }], cam: { t: [0, 0.56, 0], yaw: 0, pit: 0.04, d: 2.6, fov: 27 } },
  { n: 'crew', tone: 'amber', men: [{ m: 'crew', p: [0, 0], yaw: F + 0.3 }], cam: { t: [0, 0.63, 0], yaw: 0, pit: 0.02, d: 0.82, fov: 27 } },
  { n: 'captain', tone: 'jade', men: [{ m: 'rbow', p: [0, 0], yaw: F + 0.3 }], cam: { t: [0, 0.63, 0], yaw: 0, pit: 0.02, d: 0.82, fov: 27 } },
  // the four sorts of troops: badge on the cards, "strong against" in the hover card
  { n: 't-spear', tone: 'jade', men: [{ m: 'spear', p: [0, 0], yaw: F + 0.55, clip: 'spear.brace' }], cam: { t: [-0.16, 0.40, 0], yaw: 0, pit: 0.03, d: 1.75, fov: 27 } },
  // what soldiers strike with: for the report after the battle
  { n: 'w-blade', tone: 'red', men: [{ m: 'shield', p: [0, 0], yaw: F + 0.62, clip: 'a1', t: 0.30 }], cam: { t: [-0.06, 0.50, 0], yaw: 0, pit: 0.02, d: 1.55, fov: 27 } },
  { n: 'w-stone', tone: 'amber', men: [{ m: 'crew', p: [0, 0], yaw: F + 0.45, clip: 'i.heave', shout: 1 }], rock: [0.01, 0.875, -0.05, 0.19], cam: { t: [0.01, 0.62, 0], yaw: 0, pit: -0.02, d: 1.9, fov: 27 } },
  { n: 't-shield', tone: 'blue', men: [{ m: 'shield', p: [0, 0], yaw: F + 0.45, g: 1 }], cam: { t: [0, 0.46, 0], yaw: 0, pit: 0.02, d: 1.45, fov: 27 } },
  { n: 't-horse', tone: 'red', men: [{ m: 'horse', p: [0, 0], yaw: F + 0.62, v: 7, ph: 0.12 }], cam: { t: [-0.10, 0.62, 0], yaw: 0, pit: 0.02, d: 2.25, fov: 27 } },
  { n: 't-bow', tone: 'amber', men: [{ m: 'bow', p: [0, 0], yaw: F + 0.75, clip: 'a1', t: 0.62 }], cam: { t: [-0.04, 0.46, 0], yaw: 0, pit: 0.02, d: 1.5, fov: 27 } },
  { n: 'palace', tone: 'amber', bg: 1, soft: 0.4, at: [22.6, 0.5], men: [], cam: { t: [4.6, 1.75, 0], yaw: PI / 2 - 0.42, pit: 0.10, d: 17, fov: 27 } },
  // the two weapons of one general; what only the holder of a city needs
  { n: 'st-blade', tone: 'red', men: [{ m: 'huangdao', p: [0, 0], yaw: F + 0.75, clip: 'a1', t: 0.33, shout: 1 }], cam: { t: [0.18, 0.60, 0], yaw: 0, pit: 0.02, d: 2.3, fov: 27 } },
  { n: 'st-bow', tone: 'amber', men: [{ m: 'huangzhong', p: [0, 0], yaw: F + 0.85, clip: 'a1', t: 0.80 }], cam: { t: [-0.10, 0.52, 0], yaw: 0, pit: 0.02, d: 1.75, fov: 27 } },
  { n: 'arc', tone: 'jade', men: [0, 1, 2, 3, 4, 5, 6].map(i => { const a = (i / 6 - 0.5) * PI * 0.98; return { m: i % 2 ? 'rspear' : 'rshield', k: i % 4, p: [Math.sin(a) * 0.92, -Math.cos(a) * 0.80], yaw: -a, g: 1 }; }).concat([{ m: 'spear', p: [0, 0.62], yaw: F, clip: 'a1', t: 0.3 }]), cam: { t: [0, 0.22, -0.06], yaw: 0, pit: 0.62, d: 4.3, fov: 27 } },
  { n: 'auto', tone: 'jade', men: [{ m: 'zhangliao', p: [0, 0], yaw: F + 0.5, clip: 'cheer', t: 0.30, shout: 0.7 }], cam: { t: [-0.04, 0.86, 0], yaw: 0, pit: 0.02, d: 2.9, fov: 27 } },
  { n: 'drum', tone: 'red', drum: [0.10, -0.10, 0.42], men: [{ m: 'rshield', p: [-0.30, 0.28], yaw: F + 0.7, clip: 'a1', t: 0.2, shout: 1 }], cam: { t: [0.02, 0.42, 0], yaw: 0, pit: 0.06, d: 1.75, fov: 27 } },
  { n: 'relief', tone: 'blue', men: [{ m: 'rhorse', p: [0, -0.5], yaw: F + 0.45, v: 8, ph: 0.12 }, { m: 'rhorse', k: 1, p: [-0.86, 0.35], yaw: F + 0.45, v: 8, ph: 0.4 }, { m: 'rhorse', k: 2, p: [0.72, 0.5], yaw: F + 0.45, v: 8, ph: 0.7 }], cam: { t: [-0.08, 0.72, 0], yaw: 0, pit: 0.05, d: 3.9, fov: 27 } },
  // the open field (SCENE=field node run.js ...)
  { n: 'village', tone: 'amber', bg: 1, soft: 0.4, at: [0, 11.6], men: [], cam: { t: [2.1, 0.85, -1.2], yaw: 2.25, pit: 0.24, d: 5.4, fov: 27 } },
  { n: 'camp', tone: 'red', bg: 1, soft: 0.4, at: [21.2, -0.6], men: [], cam: { t: [2.5, 1.25, -0.1], yaw: 1.05, pit: 0.16, d: 9.0, fov: 27 } },
  { n: 'keep', tone: 'blue', bg: 1, soft: 0.4, at: [-21.2, -0.6], men: [], cam: { t: [-2.5, 1.25, -0.1], yaw: -1.05, pit: 0.16, d: 9.0, fov: 27 } }
];
for (const [f, deg] of [['line', 0.62], ['column', 0.62], ['wedge', 0.62], ['square', 0.62], ['ring', 0.62]]) module.exports.push({ n: 'f-' + f, tone: 'blue', form: f });
