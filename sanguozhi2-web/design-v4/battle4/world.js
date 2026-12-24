'use strict';
/* The one battlefield of this prototype: a walled city and the open ground before it, 26 x 16 fields like the cities of the game (land.js, city.js draw it). */
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis, RT = G.RT, rows = [
    // 0         1         2
    // 01234567890123456789012345
      '..ff........WHHHHHHHHHHHHH', '..fff.......W.............', '...f........W........HHHHH', '............w......HHHHHHH', '......h.....W..HH..HH.HHHH', '.....hh.....W..HH..HHhhhhh', '............W........hhhhh', '............W........hhhhh', '............G........hhChh', '............W........hhhhh', '............W........hhhhh', '......h.....W..HH..HHhhhhh', '.....hhh....W..HH..HHHHHHH', '..f...h.....w......HHHHHHH', '.fff........W........HHHHH', '.ff.........WHHHHHHHHHHHHH'];
  const K = { '.': 0, f: 1, h: 2, W: 5, w: 6, G: 6, C: 7, H: 9 }, W = 26, H = 16, cx = 12.5, cz = 7.5; RT.MAP = rows;
  RT.stage = () => ({ W, H, kind: 'siege', seed: 11, map: rows.join('').split('').map(c => K[c]), points: [{ k: 'palace', x: 23, y: 8, r: 1.6 }, { k: 'drum', x: 18, y: 8, r: 0.6 }, { k: 'market', x: 17, y: 8, r: 0.6 }, { k: 'smithy', x: 14.5, y: 14, r: 0.5 }], gates: [{ k: 'gate', x: 12, y: 8, hp: 1 }, { k: 'wall', x: 12, y: 3, hp: 1 }, { k: 'wall', x: 12, y: 13, hp: 1 }], city: { wall: 3 } });
  const at = (x, z) => { const c = Math.round(x + cx), r = Math.round(z + cz); return c < 0 || r < 0 || c >= W || r >= H ? (c >= 12 && c < W + 1 ? 'W' : '.') : rows[r][c]; };
  /* L (optional) = the drawn land: its heights and its trees */
  RT.world = L => { const wx = -0.5, trees = []; if (L) for (const t of L.trees) if (t[3] > 0.8) trees.push([t[0], t[2], 0.16]); const T = new Map(); for (const t of trees) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const k = Math.floor(t[0]) + i + ',' + (Math.floor(t[1]) + j); if (!T.has(k)) T.set(k, []); T.get(k).push(t); }
    const solid = (x, z) => { if (x > wx - 0.55 && x < wx + 0.55 && z > -9.2 && z < 9.2) return true; if (x > wx + 0.5) { if (z < -8.0 || z > 8.0 || x > 13.0) return true; const c = at(x, z); if (c === 'H' && houses.some(h => x > h[0] && x < h[1] && z > h[2] && z < h[3])) return true; if (c === 'C') return false; } else { const l = T.get(Math.floor(x) + ',' + Math.floor(z)); if (l) for (const t of l) if (Math.hypot(t[0] - x, t[1] - z) < t[2]) return true; } return false; };
    const houses = []; for (let r = 0; r < H; r++) { let c = 0; while (c < W) { if (rows[r][c] === 'H') { let e = c; while (e + 1 < W && rows[r][e + 1] === 'H') e++; houses.push([c - cx - 0.42, e - cx + 0.42, r - cz - 0.5, r - cz + 0.5]); c = e + 1; } else c++; } }
    const cost = (x, z) => { const c = at(x, z); return c === 'f' ? 1.5 : c === 'h' && x < 0 ? 1.25 : 1; };
    const top = (x, z) => { if (x > wx - 0.5 && x < wx + 0.5 && z > -8.6 && z < 8.6 || x > wx && (z < -8.0 || z > 8.0) && z > -9 && z < 9 && x < 13.6) return 2.12; if (x > wx + 0.5 && x < 13 && houses.some(h => x > h[0] && x < h[1] && z > h[2] && z < h[3])) return 1.05; return 0; };
    return { top, x0: -24, z0: -13, w: 38, h: 26, wallX: wx, solid, cost, houses, y: L ? L.h : () => 0, ways: [{ k: 'gate', x: wx, z: 0.5, r: 0.55, hp: 30000 }, { k: 'wall', x: wx, z: -4.5, r: 0.6, hp: 42000 }, { k: 'wall', x: wx, z: 5.5, r: 0.6, hp: 42000 }], goal: { x: 9.0, z: 0.5, r: 1.8, own: 1 } }; };
  // who fights: five generals a side, more can be called at any time
  RT.ARMY = [[['guanyu', 'horse', -14.2, -4.0, 'wedge'], ['zhangfei', 'spear', -12.4, -0.6, 'line'], ['liubei', 'shield', -12.6, 2.4, 'line'], ['zhaoyun', 'horse', -14.2, 5.6, 'wedge'], ['huangzhong', 'bow', -15.4, 0.9, 'line']],
    [['xiahoudun', 'horse', -4.4, 4.6, 'wedge'], ['zhangliao', 'spear', -4.2, -0.8, 'line'], ['dianwei', 'shield', 2.4, 0.5, 'line'], ['simayi', 'bow', 5.4, 0.5, 'line'], ['caocao', 'shield', 8.6, 0.5, 'line'], ['captain', 'bow', 0, 0, 'line']]];
  RT.muster = (S, tops) => { for (const s of [0, 1]) for (const [id, troop, x, z, form] of RT.ARMY[s]) { const wall = id === 'captain' ? tops : null, G = S.addGeneral({ id, side: s, x, z, yaw: s ? -Math.PI / 2 : Math.PI / 2, troop, form, wall }); if (id === 'dianwei') G.reserve = 0.1; if (id === 'simayi') G.reserve = 6; if (id === 'caocao') G.reserve = 1e9; if (id === 'xiahoudun') G.zeal = 9; } return S; };
})();
