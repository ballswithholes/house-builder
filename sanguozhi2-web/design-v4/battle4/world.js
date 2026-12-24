'use strict';
/* The one battlefield of this prototype: a walled city and the open ground before it, 26 x 16 fields like the cities of the game (land.js, city.js draw it). */
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis, RT = G.RT, rows = [                    // 20 fields of open ground, the wall, 21 fields of city
      '....ff..............W.HHHHHHHHHHHHHHHHHHHH',
      '...fff..............W.....................',
      '....f......h........W...HHHH.HHHH.HHH.HHHH',
      '..........hh........W...HHHH.HHHH.HHH.HHHH',
      '...........h........W.....................',
      '....................w....HHH.HHHH.HHH.HHHH',
      '......f.............W....HHH.HHHH.HHH.HHHH',
      '....................W.....................',
      '.....hh.............W...HHHH.HHHH.HHH.HHHH',
      '.....hhh............W...HHHH.HHHH.........',
      '....................W................hhhhh',
      '....................W................hhhhh',
      '....................W................hhhhh',
      '....................G................hhChh',
      '....................W................hhhhh',
      '....................W................hhhhh',
      '.......h............W................hhhhh',
      '.....hhh............W...HHHH.HHHH.........',
      '.......h............W...HHHH.HHHH.HHH.HHHH',
      '....................W.....................',
      '...f........f.......W....HHH.HHHH.HHH.HHHH',
      '..fff......ff.......w....HHH.HHHH.HHH.HHHH',
      '...f................W.....................',
      '..........hh........W...HHHH.HHHH.HHH.HHHH',
      '.....f....hhh.......W...HHHH.HHHH.HHH.HHHH',
      '....fff.............W.HHHHHHHHHHHHHHHHHHHH'];
  // the fortress: outer and inner face of the front wall, bastions, gate, weak places, stairs. castle.js builds it, the rules walk on it
  const F = RT.FORT = { out: -1.0, in: 0.30, bast: -1.62, h: 2.12, sill: 2.44, merl: 2.64, x1: 21.4, z0: -13.5, z1: 13.5, gz: 0.5, gx0: -1.46, gx1: 0.46, gw: 0.70, gh: 1.50, bz: [-9.9, -1.9, 2.9, 10.9], weak: [-7.2, 8.2], sw: 0.62, stairs: [{ foot: -0.80, top: -3.74 }, { foot: 1.80, top: 4.74 }, { foot: -8.45, top: -11.39 }, { foot: 9.45, top: 12.39 }], ways: [{ k: 'gate', z: 0.5 }, { k: 'wall', z: -7.2 }, { k: 'wall', z: 8.2 }] };
  const K = { '.': 0, f: 1, h: 2, W: 5, w: 6, G: 6, C: 7, H: 9 }, W = 42, H = 26, cx = 20.5, cz = 12.5, WC = 20, abs = Math.abs; RT.MAP = rows; const row = z => z + cz, col = x => x + cx;
  RT.stage = () => ({ W, H, wallC: WC, gateR: 13, kind: 'siege', seed: 11, map: rows.join('').split('').map(c => K[c]), points: [{ k: 'palace', x: 39, y: 13, r: 1.6 }, { k: 'drum', x: 32.5, y: 13, r: 0.6 }, { k: 'market', x: 27, y: 13, r: 0.6 }, { k: 'smithy', x: 22.6, y: 20, r: 0.5 }], gates: [{ k: 'gate', x: WC, y: 13, hp: 1 }, { k: 'wall', x: WC, y: row(F.weak[0]), hp: 1 }, { k: 'wall', x: WC, y: row(F.weak[1]), hp: 1 }], city: { wall: 3 } });
  RT.STALLS = [[-1.6, -2.05, 0], [0.2, -2.15, 0], [-1.7, 2.05, 1], [1.4, 2.10, 1]].map(p => [27 - cx + p[0], 0.5 + p[1], p[2]]);
  const at = (x, z) => { const c = Math.round(col(x)), r = Math.round(row(z)); return c < 0 || r < 0 || c >= W || r >= H ? (c >= WC && c < W + 1 ? 'W' : '.') : rows[r][c]; };
  /* L (optional) = the drawn land: its heights and its trees */
  RT.world = L => { const wx = -0.5, trees = []; if (L) for (const t of L.trees) if (t[3] > 0.8) trees.push([t[0], t[2], 0.16]); const T = new Map(); for (const t of trees) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const k = Math.floor(t[0]) + i + ',' + (Math.floor(t[1]) + j); if (!T.has(k)) T.set(k, []); T.get(k).push(t); }
    const inH = (x, z) => houses.some(h => x > h[0] && x < h[1] && z > h[2] && z < h[3]), solid = (x, z) => {
      if (x > F.gx0 - 0.14 && x < F.gx1 + 0.12 && abs(z - F.gz) < 1.55 && abs(z - F.gz) > 0.62) return true; for (const b of F.bz) if (x > F.bast - 0.20 && x < 0 && abs(z - b) < 0.82) return true; for (const q of F.stairs) if (x > F.in - 0.1 && x < F.in + F.sw + 0.05 && z > Math.min(q.foot, q.top - 0.3) && z < Math.max(q.foot, q.top + 0.3)) return true; if (Math.hypot(x + 2.26, z + 1.12) < 0.24 || Math.hypot(x + 2.26, z - 2.10) < 0.24) return true;
      if (F.ways.some(w => abs(z - w.z) < 0.62)) { if (x > -1.6 && x < 0.9) return false; }
      if (x > F.out - 0.14 && x < F.in + 0.10 && z > F.z0 - 0.7 && z < F.z1 + 0.7 || x > -1.45 && x < 0.75 && (z < F.z0 + 1 && z > F.z0 - 1.2 || z > F.z1 - 1 && z < F.z1 + 1.2)) return true;
      if (x > wx + 0.5) { if (z < F.z0 + 0.5 || z > F.z1 - 0.5) return x < F.x1 + 0.6 && z > F.z0 - 0.7 && z < F.z1 + 0.7 || x > wx + 3; if (x > F.x1 - 0.4) return true; if (at(x, z) === 'H' && inH(x, z)) return true; for (const q of RT.STALLS) if (abs(x - q[0]) < 0.62 && abs(z - q[1]) < 0.34) return true; if (abs(x - 12) < 0.62 && abs(z + 0.85) < 0.62) return true; } else { const l = T.get(Math.floor(x) + ',' + Math.floor(z)); if (l) for (const t of l) if (Math.hypot(t[0] - x, t[1] - z) < t[2]) return true; } return false; };
    const houses = []; for (let r = 0; r < H; r++) { let c = 0; while (c < W) { if (rows[r][c] === 'H') { let e = c; while (e + 1 < W && rows[r][e + 1] === 'H') e++; houses.push([c - cx - 0.42, e - cx + 0.42, r - cz - 0.5, r - cz + 0.5]); c = e + 1; } else c++; } }
    const cost = (x, z) => { const c = at(x, z); return c === 'f' ? 1.5 : c === 'h' && x < 0 ? 1.25 : 1; };
    const top = (x, z) => { if (x > F.out - 0.08 && x < F.in && z > F.z0 - 0.1 && z < F.z1 + 0.1 || x > wx && x < F.x1 + 0.6 && (z < F.z0 + 0.5 && z > F.z0 - 0.5 || z > F.z1 - 0.5 && z < F.z1 + 0.5)) return F.h; for (const b of F.bz) if (x > F.bast - 0.08 && x < 0 && abs(z - b) < 0.70) return F.h; if (x > F.gx0 && x < F.gx1 && abs(z - F.gz) < 1.45) return F.h; for (const q of F.stairs) if (x > F.in && x < F.in + F.sw) { const k = (z - q.foot) / (q.top - q.foot) * 1.2; if (k > 0 && k < 1.35) return F.h * Math.min(1, k); } if (x > wx + 0.5 && x < F.x1 - 0.4 && at(x, z) === 'H' && inH(x, z)) return 1.05; return 0; };
    // the top of the front wall, where people walk: behind the battlements, out on the bastions, through the hall of the gate
    const walk = (x, z) => z > F.z0 + 1 && z < F.z1 - 1 && (x > -0.78 && x < 0.20 || x > -1.42 && x < 0.1 && F.bz.some(b => abs(z - b) < 0.46) || x > -1.24 && x < 0.34 && abs(z - F.gz) < 1.40);
    // the stairs: a way of points from the street to the walkway
    const links = F.stairs.map(q => { const d = q.top > q.foot ? 1 : -1, x = F.in + F.sw / 2; return { k: 'stair', side: -1, sp: 1.0, gap: 0.42, path: [[x, 0, q.foot - d * 0.18], [x, 0, q.foot], [x, F.h, q.top - d * 0.26], [x, F.h, q.top], [0.05, F.h, q.top]] }; });
    return { top, walk, links, wallH: F.h, x0: -34, z0: -16, w: 56, h: 32, wallX: wx, solid, cost, houses, y: L ? L.h : () => 0, ways: [{ k: 'gate', x: wx, z: F.gz, r: 0.55, hp: 30000 }, { k: 'wall', x: wx, z: F.weak[0], r: 0.6, hp: 42000 }, { k: 'wall', x: wx, z: F.weak[1], r: 0.6, hp: 42000 }], goal: { x: 17.0, z: 0.5, r: 1.8, own: 1 } }; };
  // who fights: five generals a side, more can be called at any time
  RT.ARMY = [[['guanyu', 'horse', -25.2, -4.4, 'wedge'], ['zhangfei', 'spear', -23.2, -1.2, 'line'], ['liubei', 'shield', -23.4, 2.6, 'line'], ['zhaoyun', 'horse', -25.2, 6.2, 'wedge'], ['huangzhong', 'bow', -26.4, 0.9, 'line'], ['engineer', 'crew', -21.4, 7.2, 'line', 8]],
    [['xiahoudun', 'horse', -3.8, 5.2, 'wedge'], ['zhangliao', 'spear', -3.6, 0.5, 'line'], ['dianwei', 'shield', 3.2, 2.7, 'line'], ['simayi', 'bow', 8.4, 0.5, 'line'], ['caocao', 'shield', 16.4, 0.5, 'line'], ['captain', 'bow', 0, 0, 'line']]];
  RT.tops = () => { const a = []; for (const b of [-1.9, 2.9]) for (const e of [-0.24, 0.24]) a.push([-1.18, F.h, b + e]); for (const z of [-3.2, 4.2, -4.9, 5.9, -6.6, 7.6, -9.9, 10.9]) a.push([abs(z) > 9 ? -1.18 : -0.62, F.h, z]); return a; };
  RT.ENGINES = [{ k: 'ram', x: -20.2, z: 0.5 }, { k: 'ladder', x: -20.6, z: -5.2 }, { k: 'ladder', x: -20.6, z: -6.1 }, { k: 'ladder', x: -20.6, z: 3.6 }, { k: 'tower', x: -20.4, z: -3.0 }, { k: 'treb', x: -19.4, z: 6.4 }, { k: 'treb', x: -19.4, z: 8.6 }];
  RT.muster = S => { const tops = RT.tops(); for (const s of [0, 1]) for (const [id, troop, x, z, form, n] of RT.ARMY[s]) { const wall = id === 'captain' ? tops : null, G = S.addGeneral({ id, side: s, x, z, yaw: s ? -Math.PI / 2 : Math.PI / 2, troop, form, wall, n }); if (id === 'dianwei') G.reserve = 0.1; if (id === 'simayi') G.reserve = 6; if (id === 'caocao') G.reserve = 1e9; if (id === 'xiahoudun') G.zeal = 9; if (id === 'engineer') G.eng = 1; } for (const e of RT.ENGINES) S.addEngine(Object.assign({ side: 0 }, e)); const E = S.gens.find(g => g.eng); if (E) { const t = S.eng.filter(e => e.k === 'treb'), m = E.list; t.forEach((e, i) => S.man(m.slice(1 + i * 4, 5 + i * 4), e, { put: 1 })); } return S; };
})();
