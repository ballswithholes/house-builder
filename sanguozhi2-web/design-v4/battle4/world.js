'use strict';
/* The one battlefield of this prototype: a walled city and the open ground before it, 51 x 34 fields of 2.5 metres (land.js, city.js draw it). */
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis, RT = G.RT, rows = [                    // 20 fields of open ground, the wall, 30 fields of city: a drill ground behind the gate, a wide avenue to the palace, streets three fields wide
      '....................W.HHHHHHHHHHHHHHHHHHHHHHHHHHHHH',
      '..ff...........h....W..............................',
      '..f...........hh....W..............................',
      '....................W...HHHH...HHHH...HHHH...HHHH..',
      '....ff..............W...HHHH...HHHH...HHHH...HHHH..',
      '...fff..............W..............................',
      '....f......h........W..............................',
      '..........hh........W...HHH....HHHH..........HHHH..',
      '...........h........W...HHH....HHHH..........HHHH..',
      '....................w..............................',
      '......f.............W..............................',
      '....................W..........HHHH...HHHH....HHH..',
      '.....hh.............W..........HHHH...HHHH....HHH..',
      '.....hhh............W..............................',
      '....................W.........................hhhhh',
      '....................W.........................hhhhh',
      '....................W.........................hhhhh',
      '....................G.........................hhChh',
      '....................W.........................hhhhh',
      '....................W.........................hhhhh',
      '.......h............W.........................hhhhh',
      '.....hhh............W..............................',
      '.......h............W..........HHHH...HHHH...HHH...',
      '....................W..........HHHH...HHHH...HHH...',
      '...f........f.......W..............................',
      '..fff......ff.......w..............................',
      '...f................W...HHHH..........HHHH...HHHH..',
      '..........hh........W...HHHH..........HHHH...HHHH..',
      '.....f....hhh.......W..............................',
      '....fff.............W..............................',
      '....................W...HHHH...HHHH...HHH....HHHH..',
      '.hh..........f......W...HHHH...HHHH...HHH....HHHH..',
      '.hhh........fff.....W..............................',
      '..h..........f......W.HHHHHHHHHHHHHHHHHHHHHHHHHHHHH'];
  // the fortress: outer and inner face of the front wall, bastions, gate, weak places, stairs. castle.js builds it, the rules walk on it
  const F = RT.FORT = { out: -1.0, in: 0.30, bast: -1.62, h: 2.12, sill: 2.44, merl: 2.64, x1: 30.4, z0: -17.5, z1: 17.5, gz: 0.5, gx0: -1.46, gx1: 0.46, gw: 0.70, gh: 1.50, bz: [-14.2, -9.9, -1.9, 2.9, 10.9, 15.2], weak: [-7.2, 8.2], sw: 0.62, stairs: [{ foot: -0.80, top: -3.74 }, { foot: 1.80, top: 4.74 }, { foot: -8.45, top: -11.39 }, { foot: 9.45, top: 12.39 }, { foot: -12.75, top: -15.69 }, { foot: 13.55, top: 16.40 }], ways: [{ k: 'gate', z: 0.5 }, { k: 'wall', z: -7.2 }, { k: 'wall', z: 8.2 }] };
  const K = { '.': 0, f: 1, h: 2, W: 5, w: 6, G: 6, C: 7, H: 9 }, W = 51, H = 34, cx = 20.5, cz = 16.5, WC = 20, abs = Math.abs; RT.MAP = rows; const row = z => z + cz, col = x => x + cx;
  RT.stage = () => ({ W, H, cx, wallC: WC, gateR: 17, kind: 'siege', seed: 11, map: rows.join('').split('').map(c => K[c]), points: [{ k: 'palace', x: 48, y: 17, r: 1.6 }, { k: 'drum', x: col(RT.DRUM[0]), y: row(RT.DRUM[1]) + 1.35, r: 0.6 }, { k: 'market', x: 36, y: 13.4, r: 0.6 }, { k: 'smithy', x: col(RT.SMITHY[0]), y: row(RT.SMITHY[1]) + 1.05, r: 0.5 }], roads: ROADS, gates: [{ k: 'gate', x: WC, y: 17, hp: 1 }, { k: 'wall', x: WC, y: row(F.weak[0]), hp: 1 }, { k: 'wall', x: WC, y: row(F.weak[1]), hp: 1 }], city: { wall: 3 } });
  // market stalls at the rims of the avenue, the drum tower, the smithy at the corner of the drill ground; the trodden streets
  RT.STALLS = [[11.4, -3.75, 0], [13.2, -3.85, 0], [11.2, 4.75, 1], [13.6, 4.85, 1], [18.0, 4.75, 1], [18.2, -3.75, 0]]; RT.DRUM = [15.4, -3.6]; RT.AVENUE = { x1: 23.7, w: 1.55, cross: [8.5, 22.4], yard: [2.4, 7.2, -5.6, 6.6], flags: [7.2, 11.9, 16.6, 21.0] }; RT.SMITHY = [4.9, 8.0]; RT.PALACE = [24.55, 30.4, -4.05, 5.05];
  const ROADS = [[[0.9, 0.5], [25, 0.5]], [[1.5, -0.7], [24, -0.9]], [[1.5, 1.7], [24, 1.9]], ...[-15, -11, -7, 8, 12, 15.4].map(z => [[0.9, z], [29, z]]), ...[1.9, 8.5, 15.5, 22.5].map(x => [[x, -15.6], [x, 15.6]]), [[3.2, -4.5], [6.8, -4.5], [6.8, 5.5], [3.2, 5.5], [3.2, -4.5]]];
  const at = (x, z) => { const c = Math.round(col(x)), r = Math.round(row(z)); return c < 0 || r < 0 || c >= W || r >= H ? (c >= WC && c < W + 1 ? 'W' : '.') : rows[r][c]; };
  /* L (optional) = the drawn land: its heights and its trees */
  RT.world = L => { const wx = -0.5, B = [], box = (x0, x1, z0, z1, o) => B.push(Object.assign({ b: [x0, x1, z0, z1] }, o)), rnd = (x, z, r, o) => B.push(Object.assign({ c: [x, z, r] }, o));
    // ---- everything solid, as castle.js, city.js and land.js draw it (audit.js compares the two)
    { const gaps = F.ways.map(w => [w.z - (w.k === 'gate' ? 0.66 : 0.62), w.z + (w.k === 'gate' ? 0.66 : 0.62)]).sort((a, b) => a[0] - b[0]); let z = F.z0 - 0.7; for (const g of gaps.concat([[F.z1 + 0.7]])) { box(F.out, F.in + 0.10, z, g[0]); z = g[1]; } }
    F.ways.forEach((w, i) => { const r = w.k === 'gate' ? 0.72 : 0.66; box(F.out, w.k === 'gate' ? 0.10 : F.in + 0.10, w.z - r, w.z + r, { way: i }); if (w.k === 'wall') for (const s of [-1, 1]) rnd(-1.55, w.z + s * 0.68, 0.07, { way: i }); });
    for (const e of [F.z0, F.z1]) box(-1.10, 0.62, e - 1.0, e + 1.0); for (const b of F.bz) { box(F.bast, F.out, b - 0.56, b + 0.56); box(F.bast - 0.24, F.bast, b - 0.30, b + 0.30); } for (const s of [-1, 1]) box(F.gx0 - 0.26, F.gx1 + 0.20, F.gz + (s < 0 ? -1.46 : 0.66), F.gz + (s < 0 ? -0.66 : 1.46)); for (const q of F.stairs) box(F.in, F.in + F.sw + 0.05, Math.min(q.foot, q.top - 0.3), Math.max(q.foot, q.top + 0.3));
    box(-0.5, 32, -20, F.z0 + 0.5); box(-0.5, 32, F.z1 - 0.5, 20); box(F.x1 - 0.4, 32, -20, 20); for (const z of [-1.10, 2.10]) box(-2.68, -1.88, z - 0.34, z + 0.34);   // the other walls, the stone lions
    for (const q of RT.STALLS) box(q[0] - 0.70, q[0] + 0.70, q[1] - 0.47, q[1] + 0.47); box(RT.DRUM[0] - 0.62, RT.DRUM[0] + 0.62, RT.DRUM[1] - 0.62, RT.DRUM[1] + 0.62); box(RT.SMITHY[0] - 1.02, RT.SMITHY[0] + 1.06, RT.SMITHY[1] - 0.52, RT.SMITHY[1] + 0.52); for (const x of RT.AVENUE.flags) for (const s of [-1, 1]) rnd(x, 0.5 + s * 1.76, 0.05);
    box(...RT.PALACE); box(RT.PALACE[0] - 0.62, RT.PALACE[0], -0.27, 1.27); for (const q of L ? L.blocks : RT.BLOCKS || []) B.push(q);   // the palace on its terrace; houses, trees, rocks, crates
    const cost = (x, z) => { const c = at(x, z); return c === 'f' ? 1.5 : c === 'h' && x < 0 ? 1.25 : 1; };
    const top = (x, z) => { if (x > F.out - 0.08 && x < F.in && z > F.z0 - 0.1 && z < F.z1 + 0.1 || x > wx && x < F.x1 + 0.6 && (z < F.z0 + 0.5 && z > F.z0 - 0.5 || z > F.z1 - 0.5 && z < F.z1 + 0.5)) return F.h; for (const b of F.bz) if (x > F.bast - 0.08 && x < 0 && abs(z - b) < 0.70) return F.h; if (x > F.gx0 && x < F.gx1 && abs(z - F.gz) < 1.45) return F.h; for (const q of F.stairs) if (x > F.in && x < F.in + F.sw) { const k = (z - q.foot) / (q.top - q.foot) * 1.2; if (k > 0 && k < 1.35) return F.h * Math.min(1, k); } if (x > wx + 0.5 && x < F.x1 - 0.4) for (const q of B) if (q.h && x > q.b[0] && x < q.b[1] && z > q.b[2] && z < q.b[3]) return q.h; return 0; };
    // the top of the front wall, where people walk: behind the battlements, out on the bastions, through the hall of the gate
    const walk = (x, z) => z > F.z0 + 1 && z < F.z1 - 1 && (x > -0.78 && x < 0.20 || x > -1.42 && x < 0.1 && F.bz.some(b => abs(z - b) < 0.46) || x > -1.24 && x < 0.34 && abs(z - F.gz) < 1.40);
    // the stairs: a way of points from the street, on from the side (their foot stands against the gate tower), up to the walkway
    const links = F.stairs.map(q => { const d = q.top > q.foot ? 1 : -1, x = F.in + F.sw / 2; return { k: 'stair', side: -1, sp: 1.0, gap: 0.42, path: [[F.in + F.sw + 0.32, 0, q.foot + d * 0.14], [x + 0.06, 0.06, q.foot + d * 0.18], [x, F.h, q.top - d * 0.26], [x, F.h, q.top], [0.05, F.h, q.top]] }; });
    return { top, walk, links, wallH: F.h, x0: -34, z0: -20, w: 66, h: 40, wallX: wx, blocks: B, cost, y: L ? L.h : () => 0, ways: [{ k: 'gate', x: wx, z: F.gz, r: 0.55, hp: RT.BAL.gate }, { k: 'wall', x: wx, z: F.weak[0], r: 0.6, hp: RT.BAL.weak }, { k: 'wall', x: wx, z: F.weak[1], r: 0.6, hp: RT.BAL.weak }], goal: { x: 22.3, z: 0.5, r: 2.0, own: 1 } }; };
  RT.me = 0; RT.vs = s => s ^ RT.me; // whose side the player is on: 0 storms, 1 holds. vs(side) = 0 for the own people, 1 for the enemy
  // the balance of attack and defence in one place. With equal numbers and equal strength the defenders should win about seven times in ten (node test.js, modes 3, 7, 8)
  // what each sort beats and what beats it (measured: node check/match.js)
  RT.WHEEL = { spear: [['horse', 'bow'], ['shield']], shield: [['spear', 'bow'], ['horse']], horse: [['bow', 'shield'], ['spear']], bow: [[], ['horse', 'shield']] };
  RT.BAL = { vs: { spear: { horse: 1.30 }, horse: { bow: 1.25, spear: 0.95, shield: 0.90 }, bow: { spear: 1.75 } }, brace: 270,   // how much harder one sort hits another; what a set spear does to the horse that runs into it
    gate: 35000, weak: 48000,                        // what gate and weak wall can take; the ram takes 2150 a blow
    treb: { top: 250, low: 520, gate: 680, wall: 1500, off: 0.18 },   // a stone in the middle of its mark: on the wall, on the ground, on the gate, on the weak wall; how many near it are thrown off
    wary: [0.25, 0.50, 0.65],                                 // who jumps aside in time: weaker, equal, stronger defenders
    stone: 1.5, oil: 95, oilT: [15, 10, 10], bow: 1.85, cover: 0.60, firm: 0.72, push: 2.9, home: 1.25,
    tower: 0.52, burn: 260, pot: 2100, call: 0.6 };   // stones and oil from the wall, seconds between two pots, arrows from above, cover of the battlements, what gets through to men who stand firm (Hold), seconds to push a ladder off; how much harder the garrison strikes on its own wall and in its own streets; what gets through the breastwork of a rolling tower; how fast a trebuchet burns, what one pot of fire does to it
  // who fights: five generals a side, more can be called at any time
  RT.ARMY = [[['guanyu', 'horse', -25.2, -4.4, 'wedge'], ['zhangfei', 'spear', -23.2, -1.2, 'line'], ['liubei', 'shield', -23.4, 2.6, 'line'], ['zhaoyun', 'horse', -25.2, 6.2, 'wedge'], ['huangzhong', 'bow', -26.4, 0.9, 'line'], ['engineer', 'crew', -21.4, 7.2, 'line', 10]],
    [['xiahoudun', 'horse', -3.8, 5.2, 'wedge'], ['zhangliao', 'spear', -3.6, 0.5, 'line'], ['dianwei', 'shield', 3.2, 2.7, 'line'], ['simayi', 'bow', 7.4, 0.5, 'line'], ['caocao', 'shield', 23.2, 0.5, 'line'], ['captain', 'bow', 0, 0, 'line']]];
  RT.RELIEF = [['lubu', -6], ['captain', 8]];                                  // who comes to the help of a city that has held out
  RT.tops = () => { const a = []; for (const b of [-1.9, 2.9]) for (const e of [-0.24, 0.24]) a.push([-1.18, F.h, b + e]); for (const z of [-3.2, 4.2, -4.9, 5.9, -6.6, 7.6, -9.9, 10.9]) a.push([abs(z) > 9 ? -1.18 : -0.62, F.h, z]); return a; };
  RT.ENGINES = [{ k: 'ram', x: -20.2, z: 0.5 }, { k: 'ladder', x: -20.6, z: -5.2 }, { k: 'ladder', x: -20.6, z: -6.1 }, { k: 'ladder', x: -20.6, z: 3.6 }, { k: 'tower', x: -20.4, z: -3.0 }, { k: 'treb', x: -19.4, z: 6.4 }, { k: 'treb', x: -19.4, z: 8.6 }];
  RT.muster = S => { const tops = RT.tops(); for (const s of [0, 1]) for (const [id, troop, x, z, form, n] of RT.ARMY[s]) { const wall = id === 'captain' ? tops : null, G = S.addGeneral({ id, side: s, x, z, yaw: s ? -Math.PI / 2 : Math.PI / 2, troop, form, wall, n }); if (id === 'dianwei') G.reserve = 0.1; if (id === 'simayi') G.reserve = 6; if (id === 'caocao') G.reserve = 1e9; if (id === 'xiahoudun') G.zeal = 9; if (id === 'engineer') G.eng = 1; } for (const e of RT.ENGINES) S.addEngine(Object.assign({ side: 0 }, e)); const E = S.gens.find(g => g.eng); if (E) { const t = S.eng.filter(e => e.k === 'treb'), m = E.list; t.forEach((e, i) => S.man(m.slice(1 + i * 4, 5 + i * 4), e, { put: 1 })); for (const i of m) { const u = S.units[i]; if (S.wall(u.x, u.z, 0)) { const q = S.free(u.x, u.z, 0); u.x = u.px = q[0]; u.z = u.pz = q[1]; } } } return S; };
})();
