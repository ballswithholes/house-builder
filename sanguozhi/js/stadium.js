/* ============================================================================
   stadium.js —— 万国擂台（design-v4/TOURNAMENT.md §8、§10.3）
   武林大会的赛场：石砌擂台（18 × 9 米，台面 y = 0 即单挑的地面）立在沙地中央，四周一圈看台（十四排）、外廊与十六个分区
   （§8.3：主门、裁判台、万国之门、奖台与十二个文化系的地标立面）。整圈（看台、立面、观众、旗、灯）是一个绕 Y 轴转的组：
   每场开打前把选定的分区转到决斗者身后（ring.rotation.y = φ）。观众是实例化的小木偶（每个约 22 个三角形），
   分四个象限 × 三拍，胜负与重击时起伏；灯笼在黄昏后亮起（LP.Mood 的灯池）。全部用低多边形工具包（SG.LP）建模。

   SG.Stadium：
     duelStage(scene, info) → stage   单挑画面的场地（DuelGame.play({ stage }) 用；与 duel-game.js 的 Arena 同一接口：
                                       pal · torches · cheered · initMood(lights, mood) · update(t) · cheer(winner, t) · dispose()）
        info = { backdrop: 分区 id, hour, host, hostColor, final, colA, colB, glyphA, glyphB, factions: [{ id, color, glyph }], sideF, classic, sponsor }
     excite(level, seconds) · face(slotId) · setHour(h) · stats() → { tris, calls, crowd } · SLOT_BUILDERS · quality()
   预算（§8.10）：整圈静态 ≈ 3 万三角形，观众桌面 2400 / 手机 900 个，单挑镜头里的绘制调用约 30。
   ============================================================================ */
(function () {
  'use strict';
  const SG = (window.SG = window.SG || {});
  const D2R = Math.PI / 180;
  const TD = () => SG.TourneyData;
  const hx = h => SG.LP.Paint.hex(h);
  const mixc = (a, b, t) => SG.LP.Paint.mix(a, b, t);
  // 方位角 φ（0° = −Z 决斗者身后，90° = +X）上半径 r 处的点
  const at = (phi, r, y) => [r * Math.sin(phi * D2R), y || 0, -r * Math.cos(phi * D2R)];
  const SAND_Y = -1.2, WALL_R = 24.5, WALL_Y = 1.6, ROWS = 14, R0 = 25, R1 = 41, TOP_Y = 13.5, ARC_R = 42, ARC_Y = 16.6, FAC_R = 22.2;
  const phone = () => !!SG.isTouch || (typeof innerWidth === 'number' && Math.min(innerWidth, innerHeight) < 520);

  const COL = {
    sand: '#E2CFA0', sand2: '#D4BE8A', stone: '#C9BFA8', stone2: '#B4A890', stoneD: '#8E8472', stageTop: '#D8CDB4', red: '#B8322A', redD: '#7A1E2C',
    wood: '#8A5A34', woodD: '#5E3E26', roof: '#5A6470', gold: '#E8C45A', earth: '#C9A66E', earthD: '#A8854E', dark: '#2A2228', white: '#F3EAD6',
    trav: '#E6DCC4', rose: '#D08A72', bronze: '#6E8A6A', thatch: '#C8A85A', felt: '#E8E2D2', brick: '#B8683E', leaf: '#5E8A44',
  };

  // ================================================================ 擂台与沙地（不随圈转）==
  function buildCore(M, Mi) {
    M.ink = 0; M.jitter = 0.05;
    M.color = hx(COL.sand); M.disc([0, SAND_Y, 0], WALL_R + 0.3, 56);
    // 耙出的行进道（r 11.5–12.3）
    M.color = hx(COL.sand2);
    for (let i = 0; i < 48; i++) { const a = i * 7.5, b = a + 7.5; M.quad(at(a, 11.5, SAND_Y + 0.012), at(b, 11.5, SAND_Y + 0.012), at(b, 12.3, SAND_Y + 0.012), at(a, 12.3, SAND_Y + 0.012), [0, 1, 0]); }
    // 台身、台面、沿决斗轴的红线
    Mi.ink = 1; Mi.jitter = 0.05;
    Mi.color = hx(COL.stone2); Mi.box([0, -0.69, 0], [18, 1.02, 9], null, 'fkrl');
    Mi.color = hx(COL.stone); Mi.box([0, -0.09, 0], [18.5, 0.18, 9.5], hx(COL.stageTop), 'tfkrl');
    M.color = hx(COL.red); M.box([0, 0.008, 0], [15, 0.014, 0.1], null, 't');
    M.color = hx('#CDBF9E');
    for (const x of [-4.5, 4.5]) M.box([x, 0.007, 0], [0.08, 0.012, 2.2], null, 't');
    // 台前三级石阶
    Mi.color = hx(COL.stone);
    for (let i = 0; i < 3; i++) { const top = -0.3 * (i + 1); Mi.box([0, (SAND_Y + top) / 2, 4.95 + i * 0.4], [6, top - SAND_Y, 0.4], hx(COL.stageTop), 'tfrl'); }
    // 台后石栏
    Mi.color = hx(COL.stone);
    for (let i = 0; i <= 12; i++) Mi.box([-9 + i * 1.5, 0.39, -4.55], [0.2, 0.78, 0.2], null, 'tfkrl');
    Mi.box([0, 0.74, -4.55], [18.1, 0.12, 0.16], null, 'tbfk'); Mi.box([0, 0.36, -4.55], [18, 0.08, 0.1], null, 'tbfk');
    // 四角灯柱（后高前矮），灯笼夜里亮
    const lamps = [];
    for (const [x, z, hgt] of [[-9, -4.55, 2.5], [9, -4.55, 2.5], [-9.05, 4.55, 0.95], [9.05, 4.55, 0.95]]) {
      Mi.color = hx(COL.woodD); Mi.box([x, hgt / 2, z], [0.14, hgt, 0.14], null, 'tfkrl');
      Mi.ribLantern([x, hgt + 0.08, z], 0.24, 0.5, hx('#D8402E'), 'night', hx(COL.woodD), hx(COL.gold), 6);
      lamps.push([x, hgt + 0.3, z]);
    }
    return lamps;
  }

  // ================================================================ 看台圈 ==
  function arcQuads(M, r0, y0, r1, y1, a0, a1, segs, out) {
    for (let i = 0; i < segs; i++) {
      const a = a0 + (a1 - a0) * i / segs, b = a0 + (a1 - a0) * (i + 1) / segs, m = (a + b) / 2;
      const o = out === 'up' ? [0, 1, 0] : out === 'down' ? [0, -1, 0] : [-Math.sin(m * D2R), 0, Math.cos(m * D2R)];
      M.quad(at(a, r0, y0), at(b, r0, y0), at(b, r1, y1), at(a, r1, y1), o);
    }
  }
  function buildRing(M) {
    M.ink = 0; M.jitter = 0.06;
    const slots = TD().SLOTS, dr = (R1 - R0) / ROWS, dy = (TOP_Y - WALL_Y) / ROWS;
    // 台壁（r 24.5，高出沙地 2.8 米）与压顶
    M.color = hx(COL.stone2); arcQuads(M, WALL_R, SAND_Y, WALL_R, WALL_Y, 0, 360, 96, 'in');
    M.color = hx(COL.red); arcQuads(M, WALL_R - 0.02, WALL_Y - 0.5, WALL_R - 0.02, WALL_Y - 0.28, 0, 360, 96, 'in');
    M.color = hx(COL.stone); arcQuads(M, WALL_R, WALL_Y, R0, WALL_Y, 0, 360, 96, 'up');
    // 十四排看台：每个分区 6 段，第一段是过道（深色台阶）
    for (const s of slots) {
      const a0 = s.phi - 11.25;
      for (let i = 0; i < ROWS; i++) {
        const r = R0 + i * dr, y = WALL_Y + i * dy;
        const tone = i === 5 || i === 10 ? 0.86 : 1 - 0.03 * (i & 1);
        for (let k = 0; k < 6; k++) {
          const aisle = k === 0;
          const c = SG.LP.Paint.shade ? SG.LP.Paint.shade(hx(aisle ? COL.stoneD : COL.stone), tone) : hx(aisle ? COL.stoneD : COL.stone);
          M.color = mixc(c, hx(s.col), aisle ? 0 : 0.07);
          const a = a0 + k * 3.75, b = a + 3.75;
          arcQuads(M, r, y, r, y + dy, a, b, 1, 'in');
          arcQuads(M, r, y + dy, r + dr, y + dy, a, b, 1, 'up');
        }
      }
    }
    // 外廊：矮墙、列柱、横楣
    M.color = hx(COL.stone2); arcQuads(M, R1, TOP_Y, R1, TOP_Y + 0.9, 0, 360, 96, 'in');
    M.color = hx(COL.stone);
    for (let i = 0; i < 64; i++) {
      const a = i * 5.625 + 2.8;
      M.push().translate(at(a, ARC_R - 0.4, 0)).rotate(0, -a, 0);
      M.box([0, (TOP_Y + ARC_Y) / 2 + 0.3, 0], [0.9, ARC_Y - TOP_Y - 0.6, 0.9], null, 'frl');
      M.pop();
    }
    M.color = hx(COL.stone2); arcQuads(M, ARC_R - 0.9, ARC_Y - 0.1, ARC_R - 0.9, ARC_Y + 0.7, 0, 360, 96, 'in');
    M.color = hx(COL.stoneD); arcQuads(M, ARC_R - 0.9, ARC_Y - 0.1, ARC_R + 0.2, ARC_Y - 0.1, 0, 360, 96, 'down');
    M.color = hx(COL.red); arcQuads(M, ARC_R - 0.92, ARC_Y + 0.25, ARC_R - 0.92, ARC_Y + 0.45, 0, 360, 96, 'in');
  }
  // 台壁顶上的灯笼：每个分区六盏（共 96）
  function buildLanterns(M) {
    M.ink = 0; M.jitter = 0;
    const out = [];
    for (let i = 0; i < 96; i++) {
      const a = i * 3.75 + 1.875, p = at(a, WALL_R + 0.25, WALL_Y);
      M.color = hx(COL.woodD); M.box([p[0], p[1] + 0.55, p[2]], [0.09, 1.1, 0.09], null, 'fkrl');
      M.ribLantern([p[0], p[1] + 1.12, p[2]], 0.26, 0.52, hx(i % 6 === 2 ? '#E8B54A' : '#D8402E'), 'night', hx(COL.woodD), hx(COL.gold), 6);
      out.push({ a, y: p[1] + 1.4 });
    }
    return out;
  }

  // ================================================================ 十六个分区的立面（面朝圆心 = 本地 +Z；宽 ≤ 7、高 ≤ 9）==
  const B = {
    gate(M, o) {       // 主门：双阙、门楼、御座、十二重五采华盖
      for (const x of [-2.4, 2.4]) {
        M.color = hx(COL.stone); M.push().translate(x, 0, 0); M.taperedBox([0, 0, 0], [1.7, 6.2, 1.5], 0.16);
        M.color = hx(COL.roof); M.roof([0, 6.2, 0], 2.0, 1.8, 0.55, 0.3); M.color = hx(COL.stone2); M.box([0.95 * Math.sign(x), 2.2, 0], [0.9, 4.4, 1.2]); M.color = hx(COL.roof); M.roof([0.95 * Math.sign(x), 4.4, 0], 1.1, 1.5, 0.4, 0.25); M.pop();
      }
      M.color = hx(COL.earth); M.box([0, 2.0, -0.2], [3.2, 4.0, 1.2]);
      M.color = hx(COL.red); M.box([0, 1.5, 0.42], [2.0, 3.0, 0.08], null, 'tfrl');
      M.color = hx(COL.gold); for (const x of [-0.6, 0.6]) for (const y of [0.9, 1.7, 2.5]) M.box([x, y, 0.47], [0.1, 0.1, 0.04], null, 'f');
      M.color = hx(COL.roof); M.roof([0, 4.0, -0.2], 3.8, 1.8, 0.7, 0.35);
      M.color = hx(o.hostColor || COL.red); M.box([0, 5.5, -0.5], [2.6, 1.3, 1.0]);                    // 御座的帷幔（主办的颜色）
      M.color = hx(COL.gold); M.box([0, 5.2, 0.04], [0.5, 0.9, 0.3]);
      M.color = hx(COL.roof); M.roof([0, 6.15, -0.5], 3.2, 1.6, 0.8, 0.4);
      // 华盖（立在门后）：十二重，五采
      const five = ['#C8382C', '#E8B54A', '#3F8F5F', '#3E6AA8', '#F3E7CC'];
      M.color = hx(COL.woodD); M.cylinder([0, 0, -3.2], 0.16, 0.1, 23.5, 6);
      for (let i = 0; i < 12; i++) { M.color = hx(five[i % 5]); M.cylinder([0, 22.6 - i * 1.15, -3.2], 0.5 + i * 0.16, 0.12, 0.62, 8, false, true, false); }
      // 主办的两面大旗
      for (const x of [-1.9, 1.9]) { M.color = hx(COL.woodD); M.box([x, 7.6, 0.5], [0.1, 3.2, 0.1]); M.color = hx(o.hostColor || COL.red); M.wind = 0.5; M.box([x + 0.55 * Math.sign(x), 7.9, 0.5], [1.0, 2.4, 0.04]); M.wind = 0; }
    },
    hua(M) {           // 版筑城垣、雉堞、烽燧
      M.color = hx(COL.earth); M.taperedBox([0, 0, 0], [7, 4.2, 1.5], 0.04, 0.2);
      M.color = hx(COL.earthD); for (let i = 1; i < 6; i++) M.box([0, i * 0.7, 0.72 - i * 0.02], [6.9 - i * 0.02, 0.05, 0.04], null, 'f');
      M.color = hx(COL.earth); for (let i = 0; i < 6; i++) M.box([-3 + i * 1.2, 4.55, 0.4], [0.7, 0.7, 0.4]);
      M.color = hx(COL.earthD); M.taperedBox([2.2, 4.2, -0.6], [1.8, 3.6, 1.6], 0.2); M.color = hx(COL.wood); M.box([2.2, 7.95, -0.6], [1.7, 0.3, 1.5]);
    },
    steppe(M) {        // 穹庐、鹿石
      for (const [x, r] of [[-1.8, 1.7], [1.9, 1.35]]) { M.color = hx(COL.felt); M.cylinder([x, 0, 0], r, r, r * 0.8, 10); M.color = hx('#D8CDB4'); M.cylinder([x, r * 0.8, 0], r * 1.04, 0.3, r * 0.75, 10, false, false, true); M.color = hx(COL.redD); M.box([x, r * 0.4, r - 0.02], [0.7, r * 0.75, 0.08]); }
      M.color = hx('#8E8E86'); for (const x of [-0.2, 0.35, 3.3]) M.taperedBox([x, 0, 1.2], [0.35, 2.1 + (x > 0 ? 0.5 : 0), 0.22], 0.25);
      M.color = hx(COL.woodD); M.cylinder([-3.3, 0, 0.6], 0.06, 0.04, 5, 5); M.color = hx(COL.dark); M.wind = 0.6; M.box([-3.3, 4.4, 0.6], [0.2, 1.0, 0.2]); M.wind = 0;
    },
    oasis(M) {         // 交河崖城：生土立面与门洞
      M.color = hx(COL.earth); M.taperedBox([0, 0, 0], [7, 5.2, 1.8], 0.08, 0.25);
      M.color = hx(COL.earthD); M.taperedBox([-1.6, 5.2, -0.2], [2.6, 1.6, 1.2], 0.15); M.taperedBox([1.9, 5.2, -0.2], [1.6, 0.9, 1.2], 0.15);
      M.color = hx(COL.dark); for (const [x, y, w, h2] of [[-2.2, 1.0, 0.8, 2.0], [0, 0.9, 0.9, 1.8], [2.3, 1.0, 0.7, 2.0], [-1.0, 3.6, 0.5, 0.8], [1.2, 3.7, 0.5, 0.8]]) M.box([x, y, 0.84 - y * 0.04], [w, h2, 0.1], null, 'f');
    },
    judge(M) {         // 裁判台：两层汉阁、建鼓、漏壶
      M.color = hx(COL.stone); M.box([0, 0.3, 0], [5.6, 0.6, 2.6]);
      M.color = hx(COL.redD); for (const x of [-2.3, -0.8, 0.8, 2.3]) M.box([x, 1.9, 0.9], [0.22, 2.6, 0.22]);
      M.color = hx(COL.white); M.box([0, 1.9, -0.3], [5.0, 2.6, 1.6]);
      M.color = hx(COL.roof); M.roof([0, 3.2, 0], 5.8, 2.6, 0.8, 0.5);
      M.color = hx(COL.white); M.box([0, 4.8, -0.2], [3.4, 1.7, 1.5]); M.color = hx(COL.redD); for (const x of [-1.6, 1.6]) M.box([x, 4.8, 0.6], [0.2, 1.7, 0.2]);
      M.color = hx(COL.roof); M.roof([0, 5.65, -0.1], 4.2, 2.2, 1.0, 0.5);
      M.color = hx(COL.wood); M.box([0, 0.95, 1.0], [2.2, 0.1, 0.8]);                                   // 评判的案
      M.color = hx(COL.woodD); M.cylinder([3.1, 0, 0.9], 0.1, 0.08, 3.4, 6);                           // 建鼓
      M.color = hx(COL.red); M.push().translate(3.1, 2.2, 0.9).rotate(90, 0, 0); M.cylinder([0, -0.35, 0], 0.62, 0.62, 0.7, 10); M.pop();
      M.color = hx(COL.felt); M.push().translate(3.1, 2.2, 1.26).rotate(90, 0, 0); M.disc([0, 0, 0], 0.56, 10); M.pop();
      M.color = hx(COL.bronze); for (let i = 0; i < 3; i++) M.cylinder([-3.1, 0.6 + i * 0.55, 0.9 + i * 0.3], 0.32, 0.26, 0.45, 8);   // 漏壶
    },
    persia(M) {        // 哈特拉大拱
      M.color = hx(COL.trav); M.box([0, 3.8, -0.2], [7, 7.6, 1.5]);
      M.color = hx(COL.dark); M.box([0, 2.6, 0.58], [2.6, 5.2, 0.06], null, 'f'); M.push().translate(0, 5.2, 0.58).rotate(90, 0, 0); M.disc([0, 0, 0], 1.3, 10); M.pop();
      for (const x of [-2.5, 2.5]) { M.box([x, 1.5, 0.58], [1.1, 3.0, 0.06], null, 'f'); M.push().translate(x, 3.0, 0.58).rotate(90, 0, 0); M.disc([0, 0, 0], 0.55, 8); M.pop(); }
      M.color = hx('#D8CDB0'); for (let i = 0; i < 7; i++) { M.box([-3 + i, 7.85, -0.2], [0.6, 0.5, 1.5]); M.box([-3 + i, 8.3, -0.2], [0.3, 0.4, 1.5]); }
      M.color = hx(COL.stone2); for (const x of [-1.55, 1.55]) M.cylinder([x, 0, 0.7], 0.22, 0.2, 5.4, 8);
    },
    north(M) {         // 木栅与圆屋
      M.color = hx(COL.wood); for (let i = 0; i < 10; i++) M.cylinder([-3.3 + i * 0.36, 0, 1.0], 0.15, 0.03, 2.2 + (i % 3) * 0.2, 5);
      M.color = hx('#B8A888'); M.cylinder([1.6, 0, -0.1], 1.9, 1.9, 1.5, 10); M.color = hx(COL.thatch); M.cylinder([1.6, 1.5, -0.1], 2.3, 0.1, 3.2, 10, false, false, true);
      M.color = hx(COL.dark); M.box([1.6, 0.7, 1.78], [0.7, 1.4, 0.08], null, 'f');
      M.color = hx('#9A9A92'); for (const x of [-2.6, -1.2]) M.box([x, 2.3, -1.2], [0.6, 4.6, 0.5]); M.box([-1.9, 4.85, -1.2], [2.2, 0.5, 0.6]);   // 巨石
    },
    roman(M) {         // 斗兽场的两层拱廊
      M.color = hx(COL.trav); M.box([0, 4.1, -0.2], [7, 8.2, 1.4]);
      M.color = hx('#D2C6A8'); M.box([0, 4.0, 0.52], [7.1, 0.3, 0.12]); M.box([0, 8.1, 0.52], [7.1, 0.35, 0.14]);
      for (let st = 0; st < 2; st++) for (let i = 0; i < 4; i++) {
        const x = -2.625 + i * 1.75, y0 = st * 4.1 + 0.3;
        M.color = hx(COL.dark); M.box([x, y0 + 1.1, 0.5], [1.05, 2.2, 0.06], null, 'f'); M.push().translate(x, y0 + 2.2, 0.5).rotate(90, 0, 0); M.disc([0, 0, 0], 0.525, 8); M.pop();
        if (i < 3) { M.color = hx(COL.trav); M.cylinder([x + 0.875, y0 - 0.3, 0.6], 0.14, 0.12, 3.7, 6); }
      }
    },
    nations(M) {       // 万国之门：四根牛首柱、人面兽、门洞
      for (const [x, z] of [[-1.5, 0.6], [1.5, 0.6], [-1.5, -1.2], [1.5, -1.2]]) { M.color = hx(COL.trav); M.cylinder([x, 0, z], 0.36, 0.3, 8.0, 8); M.color = hx('#C9B990'); M.box([x, 8.25, z], [1.3, 0.5, 0.6]); M.box([x, 8.7, z], [0.6, 0.4, 1.0]); }
      for (const x of [-3.0, 3.0]) { M.color = hx(COL.trav); M.box([x, 2.3, -0.3], [1.6, 4.6, 3.0]); M.color = hx('#D8CCAE'); M.box([x, 3.4, 1.4], [1.0, 2.2, 0.6]); M.box([x, 4.9, 1.5], [0.7, 0.9, 0.7]); M.color = hx('#3F6A8A'); M.box([x, 5.5, 1.5], [0.8, 0.3, 0.8]); }
      M.color = hx(COL.dark); M.box([0, 2.2, -1.0], [2.6, 4.4, 0.1], null, 'f');
      M.color = hx(COL.trav); M.box([0, 5.0, -0.3], [4.6, 0.8, 3.0]);
    },
    nile(M) {          // 麦罗埃的陡金字塔与祭堂
      for (const [x, s, z] of [[-2.3, 2.6, -0.3], [0.4, 3.3, -0.8], [2.6, 2.2, 0.1]]) {
        M.color = hx('#B8926A'); M.push().translate(x, 0, z); M.lathe([[s * 0.72, 0], [0.12, s * 2.0]], 4, false, false, true, null, 45); M.pop();
        M.color = hx('#C9A67A'); M.box([x, s * 0.35, z + s * 0.6], [s * 0.5, s * 0.7, s * 0.4]); M.color = hx(COL.dark); M.box([x, s * 0.25, z + s * 0.81], [s * 0.18, s * 0.5, 0.04], null, 'f');
      }
    },
    arabia(M) {        // 佩特拉宝库：玫瑰色岩壁上凿出的两层立面
      M.color = hx(COL.rose); M.box([0, 4.4, -0.5], [7, 8.8, 1.2]);
      M.color = hx('#DDA088'); for (let i = 0; i < 6; i++) M.cylinder([-2.5 + i, 0.3, 0.3], 0.17, 0.15, 3.3, 6);
      M.box([0, 3.85, 0.3], [5.8, 0.4, 0.5]); M.roof([0, 4.05, 0.25], 3.6, 0.5, 0.8, 0.1);
      M.cylinder([0, 5.0, 0.3], 0.7, 0.7, 1.5, 8); M.cylinder([0, 6.5, 0.3], 0.85, 0.05, 0.9, 8, false, false, true);
      for (const x of [-2.1, 2.1]) { M.box([x, 5.6, 0.25], [1.2, 1.6, 0.4]); M.roof([x, 6.4, 0.25], 1.3, 0.4, 0.5, 0.05); }
      M.color = hx(COL.dark); M.box([0, 1.5, 0.12], [1.0, 2.4, 0.04], null, 'f');
    },
    indic(M) {         // 桑奇塔门：两柱三楣
      for (const x of [-1.9, 1.9]) { M.color = hx('#C9A47A'); M.box([x, 3.4, 0.4], [0.5, 6.8, 0.5]); M.color = hx('#B8926A'); M.box([x, 3.2, 0.4], [0.8, 0.5, 0.7]); }
      M.color = hx('#C9A47A'); for (let i = 0; i < 3; i++) { M.box([0, 4.0 + i * 1.15, 0.4], [5.6 + i * 0.3, 0.42, 0.45]); for (const x of [-3.0 - i * 0.15, 3.0 + i * 0.15]) M.cylinder([x, 3.82 + i * 1.15, 0.18], 0.24, 0.24, 0.44, 6); }
      M.color = hx(COL.gold); M.cylinder([0, 6.75, 0.4], 0.5, 0.5, 0.1, 8);
      M.color = hx('#DDD2B8'); M.sphere([0, 1.2, -1.6], [2.6, 2.6, 2.0], 10, 5, false); M.color = hx('#C9A47A'); M.box([0, 3.9, -1.6], [0.7, 0.5, 0.7]); M.cylinder([0, 4.1, -1.6], 0.05, 0.05, 1.2, 5); M.cylinder([0, 5.0, -1.6], 0.6, 0.1, 0.2, 8);
    },
    podium(M) {        // 奖台：三级台、两尊铜鼎、彩旗
      M.color = hx(COL.stone); M.box([0, 0.7, 0], [1.9, 1.4, 1.7], hx(COL.gold)); M.box([-1.9, 0.5, 0], [1.9, 1.0, 1.7], hx(COL.white)); M.box([1.9, 0.35, 0], [1.9, 0.7, 1.7], hx('#C98A5A'));
      for (const x of [-3.0, 3.0]) { M.color = hx(COL.bronze); M.cylinder([x, 0.5, 0.9], 0.42, 0.52, 0.7, 8); for (const [dx, dz] of [[-0.3, -0.3], [0.3, -0.3], [0, 0.35]]) M.cylinder([x + dx, 0, 0.9 + dz], 0.07, 0.07, 0.5, 5); M.color = hx('#F0A040'); M.emission = 0.8; M.cylinder([x, 1.2, 0.9], 0.3, 0.02, 0.5, 6, false, false, false); M.emission = 0; }
      M.color = hx(COL.leaf); M.cylinder([0, 0, -1.6], 0.2, 0.14, 2.6, 6); M.sphere([0, 3.6, -1.6], [1.8, 1.4, 1.6], 8, 5, false);
      const pc = ['#C8382C', '#E8B54A', '#3E6AA8', '#3F8F5F'];
      for (let i = 0; i < 8; i++) { const x = -3.3 + i * 0.94; M.color = hx(COL.woodD); M.cylinder([x, 0, -1.0], 0.04, 0.04, 4.6, 5); M.color = hx(pc[i % 4]); M.wind = 0.6; M.box([x + 0.3, 4.2, -1.0], [0.6, 0.7, 0.03]); M.wind = 0; }
    },
    nanhai(M) {        // 干栏与铜鼓
      M.color = hx(COL.wood); for (const [x, z] of [[-2.9, 0.6], [-0.7, 0.6], [-2.9, -0.8], [-0.7, -0.8]]) M.cylinder([x, 0, z], 0.12, 0.12, 2.0, 6);
      M.color = hx('#B8926A'); M.box([-1.8, 2.9, -0.1], [3.0, 1.8, 2.0]); M.color = hx(COL.thatch); M.roof([-1.8, 3.8, -0.1], 3.4, 2.4, 1.7, 0.5);
      M.color = hx(COL.stone); M.box([2.0, 0.4, 0.4], [2.4, 0.8, 2.0]); M.color = hx(COL.bronze); M.cylinder([2.0, 0.8, 0.4], 0.8, 0.95, 0.9, 12); M.color = hx('#8EA88A'); M.disc([2.0, 1.705, 0.4], 0.93, 12);
      M.color = hx(COL.leaf); for (const x of [0.4, 3.4]) { M.cylinder([x, 0, -1.2], 0.14, 0.1, 5.5, 5); M.sphere([x, 5.8, -1.2], [1.5, 0.5, 1.5], 7, 3, false); }
    },
    wa(M) {            // 城栅、楼观、高仓
      M.color = hx(COL.wood); for (let i = 0; i < 12; i++) M.cylinder([-3.4 + i * 0.3, 0, 1.2], 0.12, 0.03, 1.9, 5);
      for (const [x, z] of [[1.0, 0.5], [2.8, 0.5], [1.0, -0.9], [2.8, -0.9]]) M.cylinder([x, 0, z], 0.11, 0.1, 5.4, 5);
      M.color = hx('#B8926A'); M.box([1.9, 5.5, -0.2], [2.3, 0.2, 1.9]); M.box([1.9, 6.1, -0.2], [1.9, 1.0, 1.5]); M.color = hx(COL.thatch); M.roof([1.9, 6.6, -0.2], 2.4, 2.0, 1.3, 0.4);
      M.color = hx(COL.wood); for (const [x, z] of [[-2.9, -0.2], [-1.3, -0.2], [-2.9, -1.2], [-1.3, -1.2]]) M.cylinder([x, 0, z], 0.1, 0.1, 1.6, 5);
      M.color = hx('#B8926A'); M.box([-2.1, 2.3, -0.7], [2.0, 1.4, 1.4]); M.color = hx(COL.thatch); M.roof([-2.1, 3.0, -0.7], 2.3, 1.8, 1.2, 0.4);
    },
    han3(M) {          // 石城门与积石冢
      M.color = hx('#A8A294'); M.taperedBox([0, 0, 0], [7, 4.6, 1.6], 0.03, 0.15);
      M.color = hx('#8E877C'); for (let i = 1; i < 6; i++) M.box([0, i * 0.75, 0.74 - i * 0.02], [6.9, 0.05, 0.04], null, 'f');
      M.color = hx(COL.dark); M.box([0, 1.3, 0.76], [1.6, 2.6, 0.06], null, 'f');
      M.color = hx('#A8A294'); for (let i = 0; i < 6; i++) M.box([-3 + i * 1.2, 4.9, 0.5], [0.7, 0.6, 0.4]);
      M.color = hx(COL.wood); M.box([0, 5.4, -0.1], [2.6, 1.2, 1.2]); M.color = hx(COL.roof); M.roof([0, 6.0, -0.1], 3.2, 1.8, 0.8, 0.4);
    },
  };

  // ================================================================ 观众 ==
  function crowdGeometry() {
    return SG.LP.MeshCache.get('stadium-peg', () => {
      const M = new SG.LP.MeshBuilder(77);
      M.ink = 0; M.jitter = 0.03;
      M.color = [1, 1, 1]; M.cylinder([0, 0, 0], 0.2, 0.15, 0.6, 5, false, false, true);
      M.color = [0.93, 0.8, 0.68]; M.box([0, 0.72, 0], [0.19, 0.2, 0.19], null, 'tfkrl');
      return M.toGeometry();
    });
  }
  const NEUTRAL = ['#8A6A48', '#B8A078', '#6E5A4A', '#A8322A', '#3E5A78', '#D8C9A0', '#5E7A5A', '#C98A5A'];
  function buildCrowd(ring, opts) {
    const target = opts.crowd, rnd = SG.SeededRandom(4242 + (opts.seed | 0)), geo = crowdGeometry();
    const dr = (R1 - R0) / ROWS, dy = (TOP_Y - WALL_Y) / ROWS, slots = TD().SLOTS;
    // 先数座位：每排沿弧每 0.72 米一个；经典剧本里非华夏的分区半满
    const seats = [];
    for (let i = 0; i < ROWS; i++) {
      const r = R0 + i * dr + 0.55, y = WALL_Y + (i + 1) * dy, n = Math.floor(2 * Math.PI * r / 0.72);
      for (let k = 0; k < n; k++) {
        const a = 360 * (k + rnd.nextDouble() * 0.5) / n;
        const s = slots[Math.round((((90 - a) % 360) + 360) % 360 / 22.5) % 16], rel = ((a - s.phi + 11.25 + 720) % 22.5);   // slots[0] 在 90°，此后每格 φ 减 22.5°
        if (rel < 3.75) continue;                                                      // 过道
        const dens = opts.classic && s.family && s.family !== 'hua' ? 0.5 : 1;
        if (rnd.nextDouble() > dens) continue;
        seats.push({ a, r, y, s, k: rnd.nextDouble() });
      }
    }
    const keep = Math.min(1, target / Math.max(1, seats.length));
    const groups = [];
    for (let q = 0; q < 4; q++) for (let p = 0; p < 3; p++) {
      const im = SG.LP.instances(geo, Math.ceil(target / 12 * 1.6) + 40, { outline: false, tints: true, castShadow: false, receiveShadow: false, name: 'StadiumCrowd' });
      const grp = new THREE.Group(); grp.add(im); ring.add(grp);
      groups.push({ grp, im, n: 0, phase: p * 2.1 + q * 0.7 });
    }
    let total = 0;
    for (const st of seats) {
      if (st.k > keep) continue;
      const g = groups[(Math.floor(((st.a + 360) % 360) / 90) % 4) * 3 + Math.floor(rnd.nextDouble() * 3)];
      if (g.n >= g.im.instanceMatrix.count) continue;
      const pal = st.s.family || !opts.classic ? [st.s.col, st.s.col2, st.s.col, NEUTRAL[Math.floor(rnd.nextDouble() * NEUTRAL.length)]] : NEUTRAL;
      const c = hx(pal[Math.floor(rnd.nextDouble() * pal.length)]), v = 0.85 + rnd.nextDouble() * 0.3;
      const p = at(st.a, st.r, st.y);
      SG.LP.setInstance(g.im, g.n++, p[0], p[1], p[2], -st.a * D2R + (rnd.nextDouble() - 0.5) * 0.5, [1, 0.9 + rnd.nextDouble() * 0.35, 1], [c[0] * v, c[1] * v, c[2] * v]);
      total++;
    }
    for (const g of groups) SG.LP.commitInstances(g.im, g.n);
    return { groups, total };
  }

  // ================================================================ 旗 ==
  // 各参赛势力的旗插在台壁顶上（单挑镜头里看得见的高度），按势力次序绕场一周；每家两面
  function buildBanners(M, factions) {
    M.ink = 0; M.jitter = 0.02;
    const n = Math.max(1, factions.length), step = 360 / (n * 2);
    for (let i = 0; i < n * 2; i++) {
      const f = factions[i % n], a = i * step + step * 0.5 + 0.9, p = at(a, WALL_R + 0.45, WALL_Y);
      M.push().translate(p).rotate(0, -a, 0);
      M.color = hx(COL.woodD); M.wind = 0; M.box([0, 2.3, 0], [0.09, 4.6, 0.09], null, 'fkrl');
      M.color = hx(f.color || '#888888'); M.wind = 0.55;
      M.box([0.52, 3.35, 0], [0.95, 2.3, 0.03], null, 'fk');
      M.color = mixc(hx(f.color || '#888888'), [1, 1, 1], 0.55); M.box([0.52, 4.42, 0.02], [0.95, 0.16, 0.03], null, 'f');
      M.wind = 0;
      M.pop();
    }
  }
  // 对阵双方的大旗（带姓氏的一个字）：不随圈转，立在决斗者身后左右
  function sideBanner(root, x, color, glyph) {
    const LP = SG.LP, grp = new THREE.Group();
    const M = new LP.MeshBuilder(5); M.ink = 1;
    M.color = hx(COL.woodD); M.box([0, 3.4, 0], [0.16, 6.8, 0.16], null, 'tfkrl'); M.box([0.9, 6.5, 0], [2.0, 0.1, 0.1]);
    grp.add(LP.mesh(M.toGeometry(), { castShadow: false }));
    try {
      const fg = SG.LP.Paint.luma && SG.LP.Paint.luma(hx(color)) > 0.6 ? '#241a21' : '#fff6e0';
      const tex = LP.boardTexture(glyph || '武', { w: 128, h: 320, board: color, ink: fg, line: fg, vertical: true });
      const d = LP.decal(tex, 1.7, 4.2); d.position.set(0.95, 4.3, 0.02); grp.add(d);
    } catch (e) { /* 没有字也有旗杆 */ }
    grp.position.set(x, SAND_Y, -13.2);
    root.add(grp);
    return grp;
  }

  // ================================================================ 场地对象 ==
  let live = null;
  class Stage {
    constructor(scene, info) {
      const LP = SG.LP;
      info = info || {};
      this.scene = scene; this.info = info;
      this.q = phone() ? 'phone' : 'desktop';
      this.pal = { hemiS: '#a8b8d8', hemiG: '#6a5a44', hemiI: 0.46, key: '#ffe8c4', keyI: 0.9, rim: '#ffc890', rimI: 0.5, lane: '#c8b48a', fog: '#E9D9B6' };
      this.torches = []; this.cheered = false; this.lp = false;
      this.ex = 0.1; this.exBase = 0.1; this.exUntil = 0; this.lastHp = null; this.t = 0;
      this.root = new THREE.Group(); this.root.name = 'Stadium';
      this.ring = new THREE.Group(); this.root.add(this.ring);
      scene.add(this.root);
      scene.background = new THREE.Color(this.pal.fog);
      scene.fog = new THREE.Fog(new THREE.Color(this.pal.fog), 70, 240);
      const t0 = performance.now();
      // 擂台
      const Mc = new LP.MeshBuilder(11), Mci = new LP.MeshBuilder(12);
      this.coreLamps = buildCore(Mc, Mci);
      this.root.add(LP.mesh(Mc.toGeometry(), { outline: false, castShadow: false }));
      this.root.add(LP.mesh(Mci.toGeometry(), { castShadow: false }));
      // 看台圈、灯笼、旗
      const Mr = new LP.MeshBuilder(21);
      buildRing(Mr);
      this.lanterns = buildLanterns(Mr);
      buildBanners(Mr, info.factions && info.factions.length ? info.factions : [{ color: info.colA || '#3a78c8' }, { color: info.colB || '#c8382c' }]);
      this.ring.add(LP.mesh(Mr.toGeometry(), { outline: false, castShadow: false }));
      // 十六个分区的立面（描墨线）
      const Mf = new LP.MeshBuilder(31); Mf.ink = 1; Mf.jitter = 0.06;
      for (const s of TD().SLOTS) {
        const fn = B[s.id];
        if (!fn) continue;
        Mf.push().translate(at(s.phi, s.id === 'gate' ? FAC_R + 0.6 : FAC_R, SAND_Y)).rotate(0, -s.phi, 0);
        try { fn(Mf, { hostColor: info.hostColor }); } catch (e) { console.error(e); }
        Mf.wind = 0; Mf.emission = 0;
        Mf.pop();
      }
      this.ring.add(LP.mesh(Mf.toGeometry(), { castShadow: false, outlineOpts: { distance: [18, 40, 0.5] } }));
      // 观众
      this.crowd = buildCrowd(this.ring, { crowd: TD().CROWD[this.q], classic: info.classic !== false, seed: 1 });
      // 对阵双方的大旗
      this.sideBanners = [sideBanner(this.root, -11.5, info.colA || '#3a78c8', info.glyphA), sideBanner(this.root, 9.6, info.colB || '#c8382c', info.glyphB)];
      this.face(info.backdrop || 'judge');
      this.buildMs = performance.now() - t0;
      live = this;
    }
    // 把某个分区转到决斗者身后
    face(slotId) {
      const s = TD().slot(slotId) || TD().slot('judge');
      this.slot = s;
      this.ring.rotation.y = s.phi * D2R;
      this.ring.updateMatrixWorld(true);
    }
    initMood(L, mood) {
      try {
        const pal = this.pal, hour = typeof mood === 'number' ? mood : typeof this.info.hour === 'number' ? this.info.hour : 14;
        this.mood = SG.Gfx.newMood(this.scene, {
          sun: L.key, hemi: L.hemi, positionSun: false,
          legacy: { sunColor: pal.key, sunIntensity: Math.PI * pal.keyI, skyColor: pal.hemiS, groundColor: pal.hemiG, hemiIntensity: Math.PI * pal.hemiI },
          fog: { base: hx(pal.fog), background: true }, fogMax: 0.72, shadowStrength: 0.6, maxLamps: this.q === 'phone' ? 6 : 12,
        });
        if (!this.mood) return;
        this.mood.set(hour);
        this.hour = hour;
        // 曝光与单挑的 LP 场地一致（黄昏、入夜压低主光）
        L.rim.intensity = 0;
        const st = this.mood.state || {}, nk = (st.nightK || 0) * (1 - 0.6 * (st.deepK || 0)), gk = st.golden || 0, u = this.mood.u;
        const kS = 0.85 * (1 - 0.7 * nk) * (1 - 0.12 * gk * (1 - nk)), kA = 0.9 * (1 - 0.4 * nk);
        if (u) { if (u.sun) u.sun.multiplyScalar(kS).setW(u.sun.w / kS); for (const k of ['sky', 'ground']) if (u[k]) u[k].multiplyScalar(kA).setW(u[k].w / kA); }
        L.key.intensity *= kS; L.hemi.intensity *= kA;
        // 灯：擂台四角 + 决斗者身后台壁上的几盏（共享灯池，夜里才亮）
        for (const p of this.coreLamps) this.mood.addLamp(p, { color: '#ffd9a0', intensity: 1.0, range: 7.5, haloSize: 1.5, flicker: 0.12 });
        const n = this.q === 'phone' ? 2 : 8;
        for (let i = 0; i < n; i++) { const a = (i - (n - 1) / 2) * 7.5 + 1.875; const p = at(a, WALL_R + 0.2, WALL_Y + 1.4); this.mood.addLamp(p, { color: '#ffc890', intensity: 0.9, range: 9, haloSize: 1.8, flicker: 0.1 }); }
        // 其余灯笼只有光晕，没有点光源
        if (LP_HALO() && hour >= TD().LANTERN_HOUR) {
          this.halos = new THREE.Group();
          for (let i = 0; i < this.lanterns.length; i += this.q === 'phone' ? 3 : 1) { const l = this.lanterns[i]; const h = SG.LP.halo('#ffb060', 1.5); const p = at(l.a, WALL_R + 0.25, l.y - 0.1); h.position.set(p[0], p[1], p[2]); this.halos.add(h); }
          this.ring.add(this.halos);
        }
      } catch (e) { console.error(e); this.mood = null; }
    }
    excite(level, seconds) { this.ex = Math.max(this.ex, level); this.exUntil = Math.max(this.exUntil, this.t + (seconds || 0.4)); }
    cheer(winner, t) {
      this.cheered = true;
      this.ex = 1; this.exUntil = t + 2.2; this.exBase = 0.55;
      const b = this.sideBanners[winner === 0 ? 0 : 1];
      if (b) b.userData.dipAt = t;
    }
    update(t) {
      const dt = Math.min(0.1, Math.max(0, t - this.t));
      this.t = t;
      // 观众跟着血量的变化起伏：重击 → 更响
      try {
        const d = SG.DuelGame && SG.DuelGame.active, sim = d && d.sim, f = sim && sim.f;
        if (f && f[0] && f[1]) {
          const hp = [f[0].hp, f[1].hp];
          if (this.lastHp) { const lost = Math.max(this.lastHp[0] - hp[0], this.lastHp[1] - hp[1]); if (lost > 0.5) this.excite(lost >= 12 ? 0.75 : lost >= 6 ? 0.5 : 0.32, lost >= 12 ? 0.9 : 0.4); }
          this.lastHp = hp;
        }
      } catch (e) { /* 没有进行中的单挑 */ }
      if (t > this.exUntil) this.ex += (this.exBase - this.ex) * Math.min(1, dt * 2.5);
      const ex = this.ex;
      for (const g of this.crowd.groups) {
        const w = Math.sin(t * (2.2 + ex * 7) + g.phase);
        g.grp.position.y = 0.035 * Math.sin(t * 1.3 + g.phase) + ex * (0.16 + 0.22 * Math.abs(w));
      }
      for (const b of this.sideBanners) { const k = b.userData.dipAt != null ? Math.max(0, 1 - (t - b.userData.dipAt) / 0.9) : 0; b.rotation.z = -Math.sin(k * Math.PI) * 0.21 * (b.position.x < 0 ? -1 : 1); }
      if (this.halos) this.halos.children.forEach((h, i) => { h.material.opacity = 0.55 + 0.12 * Math.sin(t * 3 + i); });
    }
    stats() {
      let tris = 0, calls = 0;
      this.root.traverse(o => { if (o.isMesh) { calls++; const g = o.geometry, n = (g.index ? g.index.count : g.getAttribute('position').count) / 3; tris += n * (o.isInstancedMesh ? o.count : 1); } });
      return { tris: Math.round(tris), meshes: calls, crowd: this.crowd.total, buildMs: Math.round(this.buildMs), quality: this.q };
    }
    dispose() {
      if (live === this) live = null;
      try { if (this.mood) this.mood.dispose(); } catch (e) { /* 忽略 */ }
      this.root.traverse(o => {
        if (o.isInstancedMesh) { try { o.dispose(); } catch (e) { /* 忽略 */ } }
        if (o.geometry && !(o.geometry.userData && o.geometry.userData.cached) && o.geometry !== crowdGeometry()) { try { o.geometry.dispose(); } catch (e) { /* 忽略 */ } }
        if (o.isSprite && o.material) { try { o.material.dispose(); } catch (e) { /* 忽略 */ } }
      });
      if (this.root.parent) this.root.parent.remove(this.root);
    }
  }
  const LP_HALO = () => !!(SG.LP && typeof SG.LP.halo === 'function');

  SG.Stadium = {
    duelStage(scene, info) { return new Stage(scene, info); },
    excite(level, seconds) { if (live) live.excite(level, seconds); },
    face(slotId) { if (live) live.face(slotId); },
    setHour(h) { if (live && live.mood) { live.mood.set(h); live.hour = h; } },
    stats() { return live ? live.stats() : null; },
    get live() { return live; },
    quality: () => (phone() ? 'phone' : 'desktop'),
    SLOT_BUILDERS: B,
    dispose() { if (live) live.dispose(); },
  };
})();
