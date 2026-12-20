'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 城池视图的建模套件（SG.CityKit）—— design-v4/CITY-VIEW.md §4、§5、§9

   依赖 js/lowpoly.js（SG.LP）与 js/lp-props.js（SG.LPProps）。只做几何体，不碰场景、不读游戏状态。
   一套参数化的部件（墙体、屋顶、门窗、台基、望楼、货摊、围墙 …）+ 十二个城系的「皮肤」（配色、屋顶与墙的做法、各自的招牌部件：
   华夏的瓦顶与阙、草原的毡帐与车阵、安息的伊万与穹顶、罗马的列柱与山花、天竺的窣堵波与筒拱 …）；十六座建筑各五个阶段
   （阶 0–4 = S1–S5）由同一批配方按皮肤画出，华夏系另有手工加的细节。

   坐标：Y 向上，1 单位 = 1 米；建筑画在自己的地块里（x ∈ [−w/2, w/2]，z ∈ [−d/2, d/2]），正面朝 +Z。
   随机：只用 SG.SeededRandom（装饰用，种子来自城池键）——绝不使用规则随机数 SG.Random。

   接口
   --------------------------------------------------------------------------
   SG.CityKit.style(family, skin) → S（配色与做法；缓存）
   SG.CityKit.building(id, stage, S, lot{ w, d }, opts{ seed, capital, color, hub, coastal, projects }) →
        { geo（描墨线的几何体）, lamps: [[x, y, z]…], smoke: [[x, y, z]…], h（最高点，放标签用）, tris }
   SG.CityKit.walls(S, walls{ shape, rx, rz, gates }, stage, opts{ seed, color, moat }) → { geo, lamps, h, tris, segs（拾取用的墙段） }
   SG.CityKit.house(S, tier 0–4, variant) → 几何体（缓存，userData.cached）
   SG.CityKit.fieldTile(S, kind, variant) → 几何体（不描墨线，缓存）；S.crops = 该城系的作物次序
   SG.CityKit.project(id, S, opts) → { geo, lamps, smoke, h, r（占地半径） }      营建的十三个项目
   SG.CityKit.landmark(id, S, opts) → { geo, lamps, h }                           地标（没有专门模型的画成该城系的纪念物）
   SG.CityKit.scaffold(w, d, h) → 几何体（「将成」的脚手架）；SG.CityKit.cottage(S) → 草庐
   SG.CityKit.person(kind) → { body, head }（实例化的小人：身体吃逐实例颜色，头不吃）；SG.CityKit.soldier(color) → 几何体
   SG.CityKit.animal(kind) → 几何体（'horse' | 'ox' | 'sheep' | 'camel' | 'elephant'）
   SG.CityKit.terrain(S, layout, opts) → { ground, paving, water, backdrop }（几何体，都不描墨线）
   SG.CityKit.prop(name, opts) → LPProps 的几何体（{ ink, plain }）；SG.CityKit.FAMILIES
   ========================================================================== */
(function () {
  const SG = window.SG;
  if (!SG || !SG.LP || !SG.LPProps) return;
  const LP = SG.LP, P = LP.Paint, H = P.hex, PAL = LP.PAL, Props = SG.LPProps, PP = Props.parts;
  const D2R = Math.PI / 180;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const toC = c => (typeof c === 'string' ? H(c) : c);
  const sh = (c, k) => P.shade(toC(c), k);
  const mix = (a, b, t) => P.mix(toC(a), toC(b), t);
  function strHash(s) { let h = 2166136261 >>> 0; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h | 0; }
  const rng = seed => SG.SeededRandom(seed | 0);

  // ====================================================================== 部件 ==
  /** 贴地的铺面（不描墨线、不参与 AO）。 */
  function pave(M, x0, z0, x1, z1, col, y) {
    const ki = M.ink, ka = M.aoStrength; M.ink = 0; M.aoStrength = 0;
    y = y == null ? 0.03 : y;
    M.quad([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], [0, 1, 0], toC(col));
    M.ink = ki; M.aoStrength = ka;
  }
  /** 门：暗的门洞 + 两扇门 + 门楣（方）或券顶（arch）。画在 z 面上、朝 +Z。 */
  function doorway(M, S, x, y, z, w, h, o) {
    o = o || {};
    const col = toC(o.color || S.door), fr = toC(o.frame || S.trim);
    M.color = H('#33261f');
    M.quad([x - w / 2, y, z + 0.01], [x + w / 2, y, z + 0.01], [x + w / 2, y + h, z + 0.01], [x - w / 2, y + h, z + 0.01], [0, 0, 1]);
    if (o.arch) { for (let i = 0; i < 4; i++) { const a0 = i / 4 * Math.PI, a1 = (i + 1) / 4 * Math.PI; M.triangleFacing([x, y + h, z + 0.01], [x + Math.cos(a0) * w / 2, y + h + Math.sin(a0) * w / 2, z + 0.01], [x + Math.cos(a1) * w / 2, y + h + Math.sin(a1) * w / 2, z + 0.01], [0, 0, 1]); } }
    if (!o.open) { M.color = col; for (const s of [-1, 1]) M.box([x + s * w * 0.26, y + h * 0.5, z + 0.03], [w * 0.44, h * 0.96, 0.05], null, 'f'); }
    if (!o.arch) { M.color = fr; M.box([x, y + h + 0.08, z + 0.05], [w + 0.4, 0.18, 0.12], null, 'tbf'); for (const s of [-1, 1]) M.box([x + s * (w / 2 + 0.08), y + h / 2, z + 0.05], [0.16, h, 0.12], null, 'frl'); }
    else { M.color = fr; for (let i = 0; i < 5; i++) { const a = (i + 0.5) / 5 * Math.PI, r = w / 2 + 0.12; M.box([x + Math.cos(a) * r, y + h + Math.sin(a) * r, z + 0.04], [0.26, 0.26, 0.08], null, 'f'); } for (const s of [-1, 1]) M.box([x + s * (w / 2 + 0.12), y + h / 2, z + 0.04], [0.24, h, 0.08], null, 'f'); }
  }
  /** 窗：窗纸（夜里亮）+ 上下框 + 一根直棂。 */
  function win(M, S, x, y, z, w, h, o) {
    o = o || {};
    M.color = toC(S.paper); M.nightEmission = o.dark ? 0 : 0.85;
    if (o.dark) M.color = H('#3a2e2a');
    M.quad([x - w / 2, y - h / 2, z + 0.012], [x + w / 2, y - h / 2, z + 0.012], [x + w / 2, y + h / 2, z + 0.012], [x - w / 2, y + h / 2, z + 0.012], [0, 0, 1]);
    if (o.arch) M.triangleFacing([x - w / 2, y + h / 2, z + 0.012], [x + w / 2, y + h / 2, z + 0.012], [x, y + h / 2 + w * 0.45, z + 0.012], [0, 0, 1]);
    M.nightEmission = 0;
    if (o.plain) return;
    M.color = toC(o.frame || S.trim);
    M.box([x, y - h / 2 - 0.04, z + 0.03], [w + 0.16, 0.08, 0.07], null, 'tbf');
    if (!o.arch) M.box([x, y + h / 2 + 0.03, z + 0.03], [w + 0.1, 0.06, 0.06], null, 'tbf');
    M.box([x, y, z + 0.02], [0.05, h, 0.03], null, 'f');
  }
  /** 灯笼：一个小的发光体（夜里亮）；光源由调用方登记（K.lamp）。 */
  function lantern(M, x, y, z, r, col) {
    const ke = M.nightEmission, kj = M.jitter; M.jitter = 0;
    M.color = toC(col || '#d8452c'); M.nightEmission = 0.9;
    M.cylinder([x, y - r, z], r * 0.7, r, r, 6, false, true, false);
    M.cylinder([x, y, z], r, r * 0.7, r, 6, false, false, true);
    M.nightEmission = ke; M.jitter = kj;
    M.color = H('#3a2a22'); M.box([x, y + r * 1.15, z], [r * 0.5, r * 0.3, r * 0.5], null, 'tfkrl');
  }
  /** 旗：杆 + 随风的旗面（tri = 三角旗；tall = 竖幡）。 */
  function flag(M, x, y, z, hgt, col, o) {
    o = o || {};
    const len = o.len || 1.6, fh = o.fh || 1.0, kw = M.wind, kg = M.windGradient, ki = M.ink;
    M.windGradient = false; M.wind = 0;
    M.color = H('#4a3428'); M.box([x, y + hgt / 2, z], [0.12, hgt, 0.12], null, 'fkrl');
    M.color = toC(o.tip || '#d8a838'); M.box([x, y + hgt + 0.08, z], [0.2, 0.16, 0.2], null, 'tfkrl');
    const c = toC(col), top = y + hgt - 0.1, n = 3;
    M.ink = 0.5;
    for (const side of [1, -1]) {
      const idx = [];
      for (let i = 0; i <= n; i++) {
        const u = i / n; M.wind = u * 1.3;
        let a, b;
        if (o.tall) { a = [x + 0.07, top - len * u, z]; b = [x + 0.07 + fh, top - len * u, z]; }
        else { a = [x + 0.07 + len * u, top - (o.tri ? fh * 0.5 * u : 0), z]; b = [x + 0.07 + len * u, top - fh + (o.tri ? fh * 0.5 * u : 0), z]; }
        const cc = P.shade(c, 1 - 0.1 * u + (i % 2 ? 0.06 : 0));
        idx.push(M.addVertex(a, [0, 0, side], cc), M.addVertex(b, [0, 0, side], cc));
      }
      for (let i = 0; i < n; i++) {
        const a = idx[i * 2], b = idx[i * 2 + 1], c2 = idx[i * 2 + 2], d = idx[i * 2 + 3];
        const flip = (side > 0) === !!o.tall;
        if (!flip) { M.addTri(a, b, d); M.addTri(a, d, c2); } else { M.addTri(a, d, b); M.addTri(a, c2, d); }
      }
    }
    M.wind = kw; M.windGradient = kg; M.ink = ki;
  }
  /** 柱：n 根，沿 x 从 x0 到 x1，z 处；kind：'round'（圆柱 + 础）| 'post'（方木柱）| 'classical'（石柱带柱头）。 */
  function colRow(M, x0, x1, z, n, y0, y1, r, col, kind) {
    const c = toC(col);
    for (let i = 0; i < n; i++) {
      const x = n === 1 ? (x0 + x1) / 2 : lerp(x0, x1, i / (n - 1));
      if (kind === 'post') { M.color = c; M.box([x, (y0 + y1) / 2, z], [r * 1.7, y1 - y0, r * 1.7], null, 'fkrl'); continue; }
      M.color = c; M.cylinder([x, y0, z], r, r * 0.86, y1 - y0, 6, false, false, false);
      if (kind === 'classical') { M.color = sh(c, 1.06); M.box([x, y1 - 0.1, z], [r * 2.7, 0.2, r * 2.7], null, 'tbfkrl'); M.box([x, y0 + 0.08, z], [r * 2.6, 0.16, r * 2.6], null, 'tfkrl'); }
    }
  }
  /** 一圈矮围墙（院墙）：gap = 正面中间留的门口宽；cap = 墙帽颜色。 */
  function yardWall(M, S, w, d, h, o) {
    o = o || {};
    const c = toC(o.color || S.wall2 || S.wall), cap = toC(o.cap || S.cap || S.trim), t = o.t || 0.35, gap = o.gap == null ? 3 : o.gap, x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2;
    const seg = (ax, az, bx, bz) => {
      const L = Math.hypot(bx - ax, bz - az); if (L < 0.2) return;
      M.push().translate((ax + bx) / 2, 0, (az + bz) / 2).rotate(0, -Math.atan2(bz - az, bx - ax) / D2R, 0);
      M.color = c; M.box([0, h / 2, 0], [L, h, t], null, 'fk');
      M.color = cap; M.box([0, h + 0.07, 0], [L + 0.1, 0.14, t + 0.22], null, 'tfkrl');
      M.pop();
    };
    if (!o.noBack) seg(x0, z0, x1, z0);
    seg(x0, z0, x0, z1); seg(x1, z0, x1, z1);
    if (!o.noFront) { if (gap > 0) { seg(x0, z1, -gap / 2, z1); seg(gap / 2, z1, x1, z1); } else seg(x0, z1, x1, z1); }
  }
  /** 货摊：四根杆 + 斜的布棚 + 案板 + 货。 */
  function stall(M, x, z, yaw, w, d, cloth, goods) {
    M.push().translate(x, 0, z).rotate(0, yaw, 0);
    M.color = H('#6e4b36');
    for (const sx of [-1, 1]) { M.box([sx * w / 2, 1.1, d / 2], [0.1, 2.2, 0.1], null, 'fkrl'); M.box([sx * w / 2, 1.3, -d / 2], [0.1, 2.6, 0.1], null, 'fkrl'); }
    const c = toC(cloth);
    M.color = c;
    M.quad([-w / 2 - 0.25, 2.15, d / 2 + 0.35], [w / 2 + 0.25, 2.15, d / 2 + 0.35], [w / 2 + 0.25, 2.65, -d / 2 - 0.15], [-w / 2 - 0.25, 2.65, -d / 2 - 0.15], [0, 1, 0.3]);
    M.quad([-w / 2 - 0.25, 2.1, d / 2 + 0.35], [-w / 2 - 0.25, 2.6, -d / 2 - 0.15], [w / 2 + 0.25, 2.6, -d / 2 - 0.15], [w / 2 + 0.25, 2.1, d / 2 + 0.35], [0, -1, -0.3], sh(c, 0.7));
    M.quad([-w / 2 - 0.25, 1.85, d / 2 + 0.36], [w / 2 + 0.25, 1.85, d / 2 + 0.36], [w / 2 + 0.25, 2.15, d / 2 + 0.36], [-w / 2 - 0.25, 2.15, d / 2 + 0.36], [0, 0, 1], sh(c, 0.85));
    M.color = H('#9a7050'); M.box([0, 0.75, 0.1], [w * 0.9, 0.1, d * 0.6], null, 'tfkrl');
    M.box([0, 0.36, 0.1], [w * 0.8, 0.72, 0.1], null, 'fk');
    const gs = goods || ['#c9785a', '#e3b34c', '#7d9a55'];
    for (let i = 0; i < 3; i++) { M.color = toC(gs[i % gs.length]); M.box([(i - 1) * w * 0.27, 0.95, 0.1], [w * 0.2, 0.3, d * 0.34], null, 'tfkrl'); }
    M.pop();
  }
  /** 把 LPProps 的道具几何体画进来（描线部分 + 不描线部分）。 */
  function prop(M, name, opts, x, y, z, yaw, scale) {
    let g;
    try { g = Props.geometry(name, opts || {}); } catch (e) { return null; }
    M.push().translate(x, y, z);
    if (yaw) M.rotate(0, yaw, 0);
    if (scale && scale !== 1) M.scale(scale);
    if (g.ink) M.appendGeometry(g.ink);
    if (g.plain) M.appendGeometry(g.plain, { ink: 0 });
    M.pop();
    return g;
  }

  // ---------------------------------------------------------------- 屋顶 --
  /**
   * 草 / 木瓦 / 草皮的坡顶：脊沿 X。{ w, d, y, cx, cz, over, rise, color, hip, courses, thick, sweep（脊两端起翘：南海的鞍形顶）,
   * rake（脊比檐长出多少：悬山 / 鞍形）, gable（山墙颜色，null = 不画）, ridge（脊的颜色）, chigi（千木：倭）}
   */
  function strawRoof(M, o) {
    o = Object.assign({ w: 4, d: 3, y: 2.5, cx: 0, cz: 0, over: 0.5, color: '#b89a5c', courses: 2, thick: 0.22, sweep: 0, rake: 0 }, o);
    const c = toC(o.color), dark = sh(mix(c, '#7a5a34', 0.5), 0.78), W = o.w / 2 + o.over, D = o.d / 2 + o.over, rise = o.rise != null ? o.rise : o.d * 0.55;
    const cx = o.cx, cz = o.cz, yE = o.y - o.over * rise / Math.max(0.5, o.d / 2) * 0.5, yR = o.y + rise, hip = !!o.hip;
    const Lr = hip ? Math.max(W * 0.08, W - D * 0.85) : W + o.rake, nx = o.sweep > 0 ? 4 : 1, nc = o.courses;
    const Rp = u => [cx + lerp(-Lr, Lr, u), yR + o.sweep * (2 * u - 1) * (2 * u - 1), cz];
    const Ep = (u, f) => [cx + lerp(-W, W, u), yE, cz + f * D];
    const Pt = (u, v, f) => { const a = Ep(u, f), b = Rp(u); return [lerp(a[0], b[0], v), lerp(a[1], b[1], v) + 0.12 * Math.sin(Math.PI * v) * (nc > 1 ? 1 : 0), lerp(a[2], b[2], v)]; };
    const kj = M.jitterAll; M.jitterAll = true;
    for (const f of [1, -1]) {
      for (let i = 0; i < nx; i++) {
        const u0 = i / nx, u1 = (i + 1) / nx;
        for (let k = 0; k < nc; k++) {
          const v0 = k / nc, v1 = (k + 1) / nc, col = sh(c, 0.9 + 0.1 * k / Math.max(1, nc - 1) + ((i + k) % 2 ? 0.04 : 0));
          const a = Pt(u0, v0, f), b = Pt(u1, v0, f), cc = Pt(u1, v1, f), dd = Pt(u0, v1, f);
          if (f > 0) M.quad(a, b, cc, dd, [0, 1, f], col); else M.quad(b, a, dd, cc, [0, 1, f], col);
        }
        // 檐口的厚度
        const a = Ep(u0, f), b = Ep(u1, f), a2 = [a[0], a[1] - o.thick, a[2] - f * 0.08], b2 = [b[0], b[1] - o.thick, b[2] - f * 0.08];
        if (f > 0) M.quad(a2, b2, b, a, [0, -0.2, f], dark); else M.quad(b2, a2, a, b, [0, -0.2, f], dark);
      }
    }
    M.jitterAll = kj;
    for (const s of [-1, 1]) {
      const u = s < 0 ? 0 : 1, e0 = Ep(u, -1), e1 = Ep(u, 1), r = Rp(u);
      if (hip) { M.triangleFacing(e0, e1, r, [s, 0.6, 0], sh(c, 0.94)); M.quad([e0[0] - s * 0.06, e0[1] - o.thick, e0[2]], [e1[0] - s * 0.06, e1[1] - o.thick, e1[2]], e1, e0, [s, -0.2, 0], dark); }
      else {
        // 山面：博风的厚度 + 山墙
        M.color = dark;
        M.quad([e1[0], e1[1] - o.thick, e1[2]], [r[0], r[1] - o.thick, r[2]], r, e1, [s, 0, 0]);
        M.quad([e0[0], e0[1] - o.thick, e0[2]], e0, r, [r[0], r[1] - o.thick, r[2]], [s, 0, 0]);
        if (o.gable) { M.color = toC(o.gable); M.triangleFacing([cx + s * o.w / 2, o.y - 0.02, cz - o.d / 2], [cx + s * o.w / 2, yR - o.thick - 0.05, cz], [cx + s * o.w / 2, o.y - 0.02, cz + o.d / 2], [s, 0, 0]); }
      }
    }
    // 脊
    M.color = toC(o.ridge || sh(c, 0.8));
    for (let i = 0; i < nx; i++) { const a = Rp(i / nx), b = Rp((i + 1) / nx); M.beam([a[0], a[1] + 0.04, a[2]], [b[0], b[1] + 0.04, b[2]], 0.34, 0.2, [0, 1, 0]); }
    if (o.chigi) { M.color = H('#6a4a32'); for (const s of [-1, 1]) { const r = Rp(s < 0 ? 0 : 1); for (const f of [-1, 1]) M.beam([r[0], r[1] - 0.5, r[2] - f * 0.5], [r[0], r[1] + 0.9, r[2] + f * 0.75], 0.1, 0.12, [1, 0, 0]); } }
    return { ridgeY: yR + o.sweep, eaveY: yE };
  }
  /** 圆锥草顶（圆屋）。 */
  function coneRoof(M, o) {
    o = Object.assign({ r: 2.5, y: 2, cx: 0, cz: 0, rise: 2.4, over: 0.5, color: '#b89a5c', sides: 10 }, o);
    const c = toC(o.color), R = o.r + o.over;
    M.push().translate(o.cx, o.y, o.cz);
    M.color = c;
    M.lathe([[R, -0.25], [R * 0.6, o.rise * 0.42], [R * 0.22, o.rise * 0.82], [0.12, o.rise]], o.sides, false, false, true, [sh(c, 0.84), sh(c, 0.96), sh(c, 1.06), sh(c, 0.9)]);
    M.color = sh(mix(c, '#7a5a34', 0.5), 0.75); M.lathe([[R - 0.12, -0.42], [R, -0.25]], o.sides, false, false, false);
    M.color = sh(c, 0.75); M.cylinder([0, o.rise - 0.05, 0], 0.16, 0.05, 0.4, 5, false, false, true);
    M.pop();
    return { ridgeY: o.y + o.rise + 0.35 };
  }
  /** 平顶：屋面 + 女儿墙（crenel = 阶梯形垛：波斯 / 阿拉伯）+ 可选的梁头。 */
  function flatTop(M, o) {
    o = Object.assign({ w: 4, d: 3, y: 2.6, cx: 0, cz: 0, parapet: 0.4, color: '#D8B88A', beams: 0, crenel: 0 }, o);
    const c = toC(o.color), W = o.w / 2, D = o.d / 2, y = o.y, cx = o.cx, cz = o.cz, t = 0.22, p = o.parapet;
    M.color = sh(c, 0.88); M.box([cx, y + 0.05, cz], [o.w - 0.1, 0.1, o.d - 0.1], sh(c, 0.9), 't');
    M.color = c;
    M.box([cx, y + p / 2, cz + D - t / 2], [o.w + 0.06, p, t], sh(c, 1.06), 'tfk');
    M.box([cx, y + p / 2, cz - D + t / 2], [o.w + 0.06, p, t], sh(c, 1.06), 'tfk');
    for (const s of [-1, 1]) M.box([cx + s * (W - t / 2), y + p / 2, cz], [t, p, o.d + 0.06], sh(c, 1.06), 'trl');
    if (o.crenel) { M.color = sh(c, 1.04); const n = Math.max(2, Math.round(o.w / 1.3)); for (let i = 0; i < n; i++) { const x = cx + lerp(-W + 0.4, W - 0.4, n === 1 ? 0.5 : i / (n - 1)); M.box([x, y + p + 0.16, cz + D - t / 2], [0.5, 0.32, t], null, 'tfkrl'); if (o.crenel > 1) M.box([x, y + p + 0.42, cz + D - t / 2], [0.24, 0.22, t], null, 'tfkrl'); } }
    if (o.beams) { M.color = H('#6e4b36'); const n = Math.max(2, o.beams | 0); for (let i = 0; i < n; i++) { const x = cx + lerp(-W + 0.4, W - 0.4, i / (n - 1)); M.box([x, y - 0.14, cz + D + 0.14], [0.14, 0.14, 0.3], null, 'tbfrl'); } }
    return { ridgeY: y + p + (o.crenel ? 0.4 : 0) };
  }
  /** 筒拱顶（天竺的支提、安息的拱殿）：脊沿 X；front = 正面留马蹄形山花。 */
  function vaultRoof(M, o) {
    o = Object.assign({ w: 4, d: 3, y: 2.6, cx: 0, cz: 0, color: '#c8b48c', sides: 6, over: 0.15, rise: null }, o);
    const c = toC(o.color), W = o.w / 2 + o.over, R = o.d / 2 + o.over, k = (o.rise != null ? o.rise : R) / R, n = o.sides;
    const pt = (x, a) => [o.cx + x, o.y + Math.sin(a) * R * k, o.cz + Math.cos(a) * R];
    const kj = M.jitterAll; M.jitterAll = true;
    for (let i = 0; i < n; i++) {
      const a0 = i / n * Math.PI, a1 = (i + 1) / n * Math.PI, am = (a0 + a1) / 2;
      M.quad(pt(-W, a0), pt(W, a0), pt(W, a1), pt(-W, a1), [0, Math.sin(am), Math.cos(am)], sh(c, 0.92 + 0.14 * Math.sin(am)));
    }
    M.jitterAll = kj;
    for (const s of [-1, 1]) {
      M.color = toC(o.gable || sh(c, 0.9));
      for (let i = 0; i < n; i++) { const a0 = i / n * Math.PI, a1 = (i + 1) / n * Math.PI; M.triangleFacing([o.cx + s * W, o.y, o.cz], pt(s * W, a0), pt(s * W, a1), [s, 0, 0]); }
    }
    if (o.finial) { M.color = toC(o.finial); for (let i = 0; i < 3; i++) M.box([o.cx + (i - 1) * W * 0.6, o.y + R * k + 0.2, o.cz], [0.22, 0.4, 0.22], null, 'tfkrl'); }
    return { ridgeY: o.y + R * k + (o.finial ? 0.4 : 0) };
  }
  /** 按皮肤给一个 w × d 的墙顶加屋顶。kind 省略 = S.roof。返回 { ridgeY }。 */
  function roofOn(M, S, o) {
    const kind = o.kind || S.roof;
    const b = { w: o.w, d: o.d, y: o.y, cx: o.cx || 0, cz: o.cz || 0 };
    switch (kind) {
      case 'han': return PP.hanRoof(M, Object.assign(b, { style: o.style || 'hip', over: o.over != null ? o.over : clamp(Math.min(o.w, o.d) * 0.16, 0.6, 1.3), rise: o.rise, lift: o.lift != null ? o.lift : S.lift != null ? S.lift : 0.35, detail: o.detail || 'low', palette: o.pal || S.roofPal, fascia: toC(S.fascia || S.trim), ornaments: o.detail === 'mid' || o.detail === 'high', gableColor: toC(S.wall) }));
      case 'terra': return PP.hanRoof(M, Object.assign(b, { style: o.style || 'gable', over: o.over != null ? o.over : 0.4, lift: 0, rise: o.rise != null ? o.rise : o.d * 0.26, sag: 0.02, detail: o.detail || 'low', palette: o.pal || S.roofPal || 'terracotta', fascia: toC(S.fascia || '#e8dcc4'), soffit: false, ornaments: false, gableColor: toC(S.wall) }));
      case 'thatch': return strawRoof(M, Object.assign(b, { color: o.color || S.thatch, hip: o.style === 'hip', over: o.over != null ? o.over : 0.5, rise: o.rise, courses: o.courses || 2, gable: o.style === 'hip' ? null : (o.gable || S.wall) }));
      case 'saddle': return strawRoof(M, Object.assign(b, { color: o.color || S.thatch, over: o.over != null ? o.over : 0.6, rise: o.rise != null ? o.rise : o.d * 0.85, sweep: o.sweep != null ? o.sweep : (S.sweep != null ? S.sweep : 0.7), rake: o.rake != null ? o.rake : 0.7, courses: 3, gable: o.gable || S.wall, chigi: S.chigi, ridge: S.ridge }));
      case 'turf': return strawRoof(M, Object.assign(b, { color: o.color || S.turf || '#7f9a55', over: 0.4, rise: o.rise != null ? o.rise : o.d * 0.42, courses: 2, thick: 0.3, gable: o.gable || S.wall }));
      case 'shingle': return strawRoof(M, Object.assign(b, { color: o.color || S.shingle || '#7a6a58', over: 0.45, rise: o.rise != null ? o.rise : o.d * 0.6, courses: 3, thick: 0.12, gable: o.gable || S.wall, hip: o.style === 'hip' }));
      case 'cone': return coneRoof(M, { r: Math.min(o.w, o.d) / 2, y: o.y, cx: b.cx, cz: b.cz, rise: o.rise != null ? o.rise : Math.min(o.w, o.d) * 0.55, color: o.color || S.thatch });
      case 'vault': return vaultRoof(M, Object.assign(b, { color: o.color || S.vault || S.wall, gable: S.wall, finial: o.finial }));
      case 'dome': {
        const r0 = flatTop(M, Object.assign(b, { color: o.color || S.wall, parapet: 0.3, crenel: S.crenel }));
        const r = (o.domeR != null ? o.domeR : Math.min(o.w, o.d) * 0.36);
        const dd = PP.dome(M, { c: [b.cx, o.y + 0.1, b.cz], r, drumH: r * 0.25, shape: S.domeShape || 'hemi', color: toC(o.domeC || S.dome || S.wall), drum: toC(S.wall), finial: S.finial || null, sides: 8 });
        return { ridgeY: Math.max(r0.ridgeY, dd.top) };
      }
      default: return flatTop(M, Object.assign(b, { color: o.color || S.wall, parapet: o.parapet != null ? o.parapet : 0.4, beams: o.beams != null ? o.beams : (S.beams && o.w > 3 ? Math.round(o.w / 1.4) : 0), crenel: o.crenel != null ? o.crenel : 0 }));
    }
  }

  // ---------------------------------------------------------------- 房屋 --
  /**
   * 一座矩形的房屋，按皮肤画：台基、墙（收分 / 木构架 / 高脚）、门窗、屋顶。
   * o: { x, z, rot, w, d, h, y, plinth, roof, style, detail, wall, door: true | 'wide' | 'arch' | false, win: 正面每侧窗数, sideWin, open（正面敞开：列柱）,
   *      cols（正面柱数）, upper: { w, d, h, roof, style }（二层）, skirt（腰檐）, lantern, rise, over }
   * 返回 { topY, eaveY }（相对当前变换）。
   */
  function hall(M, S, o) {
    const w = o.w, d = o.d, h = o.h || 3, pl = o.plinth != null ? o.plinth : (S.plinth != null ? S.plinth : 0.3), stilt = o.stilt != null ? o.stilt : (S.stilt || 0);
    const wallC = toC(o.wall || S.wall), base = toC(S.base);
    M.push().translate(o.x || 0, o.y || 0, o.z || 0);
    if (o.rot) M.rotate(0, o.rot, 0);
    let y0 = pl;
    if (stilt > 0) {
      // 高脚：柱 + 楼板 + 梯
      M.color = toC(S.post || S.trim);
      const nx = Math.max(2, Math.round(w / 2.6)), nz = 2;
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) M.box([lerp(-w / 2 + 0.2, w / 2 - 0.2, i / (nx - 1)), stilt / 2, lerp(-d / 2 + 0.2, d / 2 - 0.2, j)], [0.2, stilt, 0.2], null, 'fkrl');
      M.color = toC(S.floor || S.trim); M.box([0, stilt + 0.08, 0], [w + 0.7, 0.16, d + 0.7], sh(S.floor || S.trim, 1.15), 'tbfkrl');
      M.color = toC(S.post || S.trim);
      M.quad([-0.5, 0, d / 2 + 1.5], [0.5, 0, d / 2 + 1.5], [0.5, stilt, d / 2 + 0.35], [-0.5, stilt, d / 2 + 0.35], [0, 0.6, 1], sh(S.floor || S.trim, 0.9));
      y0 = stilt + 0.16;
    } else if (pl > 0) {
      M.color = base; M.box([0, pl / 2, 0], [w + (o.plinthOut != null ? o.plinthOut : 0.5), pl, d + (o.plinthOut != null ? o.plinthOut : 0.5)], sh(base, 1.1), 'tfkrl');
      if (pl >= 0.6 && o.door !== false) { M.color = sh(base, 0.95); M.box([0, pl / 4, d / 2 + 0.55], [Math.min(w * 0.4, 3.2), pl / 2, 0.7], sh(base, 1.08), 'tfrl'); }
    }
    // 墙
    const bat = o.batter != null ? o.batter : (S.batter || 0), open = !!o.open;
    const kj = M.jitterAll; M.jitterAll = true; M.color = wallC;
    if (bat > 0) {
      M.push().translate(0, y0, 0); M.taperedBox([0, 0, 0], [w, h, d], bat * h / (w / 2), bat * h / (d / 2)); M.pop();
    } else M.box([0, y0 + h / 2, 0], [w, h, d], null, open ? 'krl' : 'fkrl');
    M.jitterAll = kj;
    const zf = d / 2 - (bat > 0 ? bat * h * 0.5 : 0);
    if (S.dado && !open) { M.color = toC(S.dado); M.box([0, y0 + 0.3, 0], [w + 0.06, 0.6, d + 0.06], null, 'fkrl'); }
    if (open) {
      // 敞厅：暗的内里 + 一排柱
      M.color = sh(wallC, 0.55); M.quad([-w / 2 + 0.1, y0, -d / 2 + 0.3], [w / 2 - 0.1, y0, -d / 2 + 0.3], [w / 2 - 0.1, y0 + h, -d / 2 + 0.3], [-w / 2 + 0.1, y0 + h, -d / 2 + 0.3], [0, 0, 1]);
      M.color = sh(wallC, 0.7); M.quad([-w / 2, y0 + 0.02, -d / 2], [-w / 2, y0 + 0.02, d / 2], [w / 2, y0 + 0.02, d / 2], [w / 2, y0 + 0.02, -d / 2], [0, 1, 0]);
      const n = o.cols || Math.max(2, Math.round(w / 2.4) + 1);
      colRow(M, -w / 2 + 0.25, w / 2 - 0.25, d / 2 - 0.25, n, y0, y0 + h, S.colR || 0.2, o.colC || S.accent, S.colKind || 'round');
      M.color = toC(S.trim); M.box([0, y0 + h - 0.15, d / 2 - 0.25], [w, 0.3, 0.3], null, 'tbf');
    } else {
      // 木构架：角柱、额枋、地栿
      if (S.frame && !o.noFrame) {
        M.color = toC(S.trim);
        const n = Math.max(2, Math.round(w / 2.6) + 1);
        for (let i = 0; i < n; i++) { const x = lerp(-w / 2, w / 2, i / (n - 1)); M.box([x, y0 + h / 2, zf + 0.02], [0.2, h, 0.08], null, i === 0 || i === n - 1 ? 'frl' : 'f'); }
        M.box([0, y0 + h - 0.12, zf + 0.03], [w + 0.1, 0.24, 0.08], null, 'f');
        for (const s of [-1, 1]) M.box([s * (w / 2 + 0.01), y0 + h / 2, -d / 2 + 0.1], [0.08, h, 0.2], null, s > 0 ? 'rk' : 'lk');
      }
      // 门、窗
      const dk = o.door == null ? true : o.door;
      let dw = 0;
      if (dk) {
        dw = dk === 'wide' ? Math.min(2.6, w * 0.3) : dk === 'arch' ? Math.min(2.2, w * 0.3) : Math.min(1.1, w * 0.3);
        const dh = dk === 'wide' ? Math.min(h - 0.5, 2.6) : dk === 'arch' ? Math.min(h - 0.4 - dw / 2, 2.0) : Math.min(h - 0.5, 2.0);
        doorway(M, S, 0, y0, zf, dw, dh, { arch: dk === 'arch' || (S.archDoor && dk !== 'wide'), open: o.doorOpen });
      }
      const nw = o.win != null ? o.win : Math.max(0, Math.min(3, Math.round((w - dw - 1.2) / 2 / 1.8)));
      const wy = y0 + Math.min(h * 0.58, 1.7), ww = S.winW || 0.8, wh = S.winH || 0.75;
      for (let i = 0; i < nw; i++) for (const s of [-1, 1]) win(M, S, s * lerp(dw / 2 + 0.9, w / 2 - 0.7, nw === 1 ? 0.5 : i / (nw - 1)), wy, zf, ww, wh, { arch: S.archWin, dark: S.darkWin });
      const sw = o.sideWin != null ? o.sideWin : (d > 4.5 ? 1 : 0);
      if (sw) for (const s of [-1, 1]) { M.push().rotate(0, s * 90, 0); for (let i = 0; i < sw; i++) win(M, S, (sw === 1 ? 0 : lerp(-d / 4, d / 4, i / (sw - 1))), wy, w / 2 - (bat > 0 ? bat * h * 0.5 : 0), ww * 0.9, wh * 0.9, { arch: S.archWin, dark: S.darkWin, plain: true }); M.pop(); }
    }
    // 屋顶（可带腰檐与二层）
    let top;
    const tw = w - 2 * bat * h, td = d - 2 * bat * h;
    if (o.upper) {
      const u = o.upper, uw = u.w || tw * 0.72, ud = u.d || td * 0.7, uh = u.h || h * 0.62;
      if (o.skirt !== false && (o.roof || S.roof) === 'han') {
        PP.hanRoof(M, { style: 'hip', w: tw, d: td, y: y0 + h, over: clamp(Math.min(tw, td) * 0.16, 0.6, 1.3), rise: Math.max(0.8, (td - ud) * 0.4 + 0.5), lift: S.lift != null ? S.lift : 0.35, detail: o.detail === 'mid' || o.detail === 'high' ? 'mid' : 'low', palette: o.pal || S.roofPal, fascia: toC(S.fascia || S.trim), ornaments: false });
      } else if (o.skirt !== false) roofOn(M, S, { kind: (o.roof || S.roof) === 'terra' ? 'terra' : 'flat', w: tw, d: td, y: y0 + h, style: 'hip', rise: 0.6, parapet: 0.25 });
      const yy = y0 + h + (o.skirt !== false ? 0.25 : 0);
      M.jitterAll = true; M.color = toC(u.wall || o.wall || S.wall); M.box([0, yy + uh / 2, 0], [uw, uh + 0.5, ud], null, 'fkrl'); M.jitterAll = kj;
      if (S.frame) { M.color = toC(S.trim); for (const s of [-1, 0, 1]) M.box([s * uw / 2, yy + uh / 2 + 0.2, ud / 2 + 0.02], [0.18, uh, 0.07], null, s ? 'frl' : 'f'); M.box([0, yy + uh + 0.1, ud / 2 + 0.03], [uw + 0.1, 0.22, 0.07], null, 'f'); }
      const nu = Math.max(1, Math.round(uw / 2.4));
      for (let i = 0; i < nu; i++) win(M, S, nu === 1 ? 0 : lerp(-uw / 2 + 0.9, uw / 2 - 0.9, i / (nu - 1)), yy + uh * 0.55 + 0.2, ud / 2, ww0(S), 0.7, { arch: S.archWin, dark: S.darkWin });
      top = roofOn(M, S, { kind: u.roof || o.roof, w: uw, d: ud, y: yy + uh + 0.25, style: u.style || o.style, detail: o.detail, rise: u.rise, pal: o.pal, color: o.roofC, finial: o.finial });
    } else {
      top = roofOn(M, S, { kind: o.roof, w: tw, d: td, y: y0 + h, style: o.style, detail: o.detail, rise: o.rise, over: o.over, pal: o.pal, color: o.roofC, parapet: o.parapet, crenel: o.crenel, domeR: o.domeR, domeC: o.domeC, finial: o.finial, beams: o.beams, sweep: o.sweep, rake: o.rake, courses: o.courses });
    }
    if (o.lantern) { for (const s of [-1, 1]) lantern(M, s * Math.min(w / 2 - 0.3, 1.3), y0 + Math.min(h - 0.5, 2.3), d / 2 + 0.45, 0.2, S.lanternC); }
    M.pop();
    return { topY: (o.y || 0) + (top ? top.ridgeY : y0 + h), eaveY: (o.y || 0) + y0 + h, floorY: (o.y || 0) + y0 };
  }
  const ww0 = S => S.winW || 0.8;
  /** 圆屋：圆墙 + 圆锥顶（北方的圆屋、库施的茅屋）或穹顶。 */
  function roundHut(M, S, o) {
    const r = o.r || 2.4, h = o.h || 1.8, c = toC(o.wall || S.wall);
    M.push().translate(o.x || 0, o.y || 0, o.z || 0);
    if (o.rot) M.rotate(0, o.rot, 0);
    M.color = c; M.lathe([[r, 0], [r, h]], o.sides || 10, false, false, false, [sh(c, 0.9), c]);
    doorway(M, S, 0, 0, r * 0.97, Math.min(1.0, r * 0.5), Math.min(1.7, h - 0.1), { open: o.doorOpen });
    let top;
    if (o.dome) { const dd = PP.dome(M, { c: [0, h, 0], r: r * 1.02, drumH: 0, shape: o.dome === true ? 'hemi' : o.dome, color: toC(o.domeC || S.dome || S.wall), finial: S.finial || null, sides: o.sides || 10 }); top = { ridgeY: dd.top }; }
    else top = coneRoof(M, { r, y: h, rise: o.rise != null ? o.rise : r * 1.0, over: o.over != null ? o.over : 0.55, color: o.color || S.thatch, sides: o.sides || 10 });
    M.pop();
    return { topY: (o.y || 0) + top.ridgeY };
  }
  /** 毡帐（草原）：r = 半径；band = 腰带颜色；grand = 汗帐（金顶、门楣）。 */
  function yurt(M, S, o) {
    const r = o.r || 2.4, hw = o.h || r * 0.62, c = toC(o.felt || S.felt || '#e8dcc0'), band = toC(o.band || S.accent), n = o.sides || 12;
    M.push().translate(o.x || 0, o.y || 0, o.z || 0);
    if (o.rot) M.rotate(0, o.rot, 0);
    if (o.plat) { M.color = toC(S.base); M.cylinder([0, 0, 0], r + 1.1, r + 0.9, o.plat, 12, false, false, true); M.translate(0, o.plat, 0); }
    M.color = c; M.lathe([[r, 0], [r, hw]], n, false, false, false, [sh(c, 0.9), c]);
    M.color = band; M.band([0, 0, 0], r + 0.02, r + 0.02, hw * 0.62, hw * 0.84, n);
    M.color = sh(c, 1.03);
    M.lathe([[r + 0.12, hw - 0.05], [r * 0.6, hw + r * 0.32], [r * 0.2, hw + r * 0.5], [r * 0.2, hw + r * 0.54]], n, false, true, false, [sh(c, 0.94), c, sh(c, 1.05), c]);
    M.color = o.grand ? H('#d8a838') : band; M.band([0, 0, 0], r * 0.8, r * 0.62, hw + r * 0.13, hw + r * 0.22, n);
    M.color = o.grand ? H('#d8a838') : H('#6e4b36'); M.lathe([[r * 0.2, hw + r * 0.54], [r * 0.22, hw + r * 0.58], [0, hw + r * 0.66]], 8, false, false, false);
    M.color = toC(S.door); M.box([0, Math.min(1.7, hw) / 2, r + 0.03], [Math.min(1.1, r * 0.4), Math.min(1.7, hw), 0.1], null, 'tfrl');
    M.color = H('#d8a838'); M.box([0, Math.min(1.7, hw) * 0.55, r + 0.09], [0.2, 0.2, 0.02], null, 'f');
    M.pop();
    return { topY: (o.y || 0) + (o.plat || 0) + hw + r * 0.66 };
  }
  /** 望楼 / 阙 / 塔：levels 层的方塔，每层一圈檐；按皮肤收顶。 */
  function tower(M, S, o) {
    const w = o.w || 3, levels = o.levels || 2, lh = o.lh || 3, c = toC(o.wall || S.wall), kind = o.roof || S.towerRoof || S.roof;
    M.push().translate(o.x || 0, o.y || 0, o.z || 0);
    if (o.rot) M.rotate(0, o.rot, 0);
    let y = 0, ww = w, top = null;
    if (o.base) { M.color = toC(S.base); M.push(); M.taperedBox([0, 0, 0], [w * 1.25, o.base, w * 1.25], 0.12, 0.12); M.pop(); y = o.base; }
    for (let i = 0; i < levels; i++) {
      const last = i === levels - 1;
      M.jitterAll = true; M.color = c;
      if (o.taper) { M.push().translate(0, y, 0); M.taperedBox([0, 0, 0], [ww, lh, ww], o.taper, o.taper); M.pop(); }
      else M.box([0, y + lh / 2, 0], [ww, lh, ww], null, 'fkrl');
      M.jitterAll = false;
      if (S.frame && !o.taper) { M.color = toC(S.trim); for (const sx of [-1, 1]) for (const sz of [-1, 1]) M.box([sx * ww / 2, y + lh / 2, sz * ww / 2], [0.18, lh, 0.18], null, 'fkrl'); }
      if (o.win !== false && !o.taper) for (const r of [0, 90, 180, 270]) { M.push().rotate(0, r, 0); win(M, S, 0, y + lh * 0.55, ww / 2, Math.min(0.9, ww * 0.34), Math.min(0.9, lh * 0.34), { arch: S.archWin, dark: i === 0 || S.darkWin, plain: r !== 0 }); M.pop(); }
      y += lh;
      const tw = o.taper ? ww * (1 - o.taper) : ww;
      if (last) top = roofOn(M, S, { kind, w: tw, d: tw, y, style: kind === 'han' ? 'pyramid' : o.style || 'hip', detail: o.detail || 'low', rise: o.rise, crenel: o.crenel != null ? o.crenel : S.crenel, parapet: 0.5, domeR: tw * 0.42, over: o.over });
      else if (kind === 'han') { PP.hanRoof(M, { style: 'hip', w: tw, d: tw, y, over: clamp(tw * 0.2, 0.5, 1.0), rise: 0.8, lift: S.lift != null ? S.lift : 0.35, detail: 'low', palette: o.pal || S.roofPal, fascia: toC(S.fascia || S.trim), ornaments: false }); y += 0.3; }
      else if (kind !== 'flat' && kind !== 'dome') { M.color = toC(S.trim); M.box([0, y + 0.08, 0], [tw + 0.5, 0.16, tw + 0.5], null, 'tbfkrl'); y += 0.16; }
      else { M.color = sh(c, 1.06); M.box([0, y + 0.1, 0], [tw + 0.3, 0.2, tw + 0.3], null, 'tbfkrl'); y += 0.2; }
      ww = tw * (o.shrink != null ? o.shrink : 0.82);
    }
    M.pop();
    return { topY: (o.y || 0) + (top ? top.ridgeY : y) };
  }
  /** 木望台（倭的望楼、北方 / 南海 / 草原的哨台）：四根斜柱 + 台 + 小顶。 */
  function watchPlatform(M, S, o) {
    const h = o.h || 6, w = o.w || 2.4;
    M.push().translate(o.x || 0, o.y || 0, o.z || 0);
    if (o.rot) M.rotate(0, o.rot, 0);
    M.color = toC(S.post || S.trim);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) M.beam([sx * w * 0.62, 0, sz * w * 0.62], [sx * w * 0.45, h, sz * w * 0.45], 0.2, 0.2, [0, 0, 1]);
    for (const yy of [h * 0.35, h * 0.68]) { M.box([0, yy, w * 0.52], [w * 1.1, 0.12, 0.1], null, 'tbfk'); M.box([0, yy, -w * 0.52], [w * 1.1, 0.12, 0.1], null, 'tbfk'); }
    M.color = toC(S.floor || S.trim); M.box([0, h + 0.08, 0], [w + 0.5, 0.16, w + 0.5], sh(S.floor || S.trim, 1.12), 'tbfkrl');
    M.color = toC(S.post || S.trim);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) M.box([sx * w * 0.5, h + 1.0, sz * w * 0.5], [0.12, 1.9, 0.12], null, 'fkrl');
    for (const r of [0, 90, 180, 270]) { M.push().rotate(0, r, 0); M.box([0, h + 0.75, w * 0.52], [w + 0.2, 0.1, 0.08], null, 'tbfk'); M.pop(); }
    const top = roofOn(M, S, { kind: o.roof || S.humble || 'thatch', w: w + 0.3, d: w + 0.3, y: h + 1.95, style: 'hip', rise: 1.1, over: 0.45 });
    M.pop();
    return { topY: (o.y || 0) + top.ridgeY };
  }

  // ====================================================================== 皮肤 ==
  // 配色与做法。ground…：地形；wall…：建筑；roof = 主要屋顶做法，humble = 草创阶段 / 贫户的屋顶；cwall = 城墙的做法；
  // trees / crops / animals / boat：城外的树、田里的作物、牲口、水上的船；cloth = 行人的衣色。
  // 花木与小景（与 SG.LPProps.flora 的选种一致）：trees = 城外的树，treeIn = 城里空地的树（'配方:变体'，如 'tree_blossom:peach'）；
  // decor = 城里空场上的小景（石灯、园石、园池……），decorOut = 城门外路旁的小景（阙、碑、鸟居、敖包、里程碑……）。
  const SLATE = { tile: H('#66738b'), tileAlt: H('#5a677f'), rib: H('#727f97'), end: H('#3f495c'), ridge: H('#454f63'), soffit: H('#4f6e6a') };
  const BLACKTILE = { tile: H('#585c66'), tileAlt: H('#4e525c'), rib: H('#646872'), end: H('#33363e'), ridge: H('#3a3d45'), soffit: H('#5a5a52') };
  const GREYTILE = { tile: H('#75797f'), tileAlt: H('#6a6e74'), rib: H('#82868c'), end: H('#484b50'), ridge: H('#4e5156'), soffit: H('#5e5a52') };
  const TERRA = { tile: H('#c06a48'), tileAlt: H('#b25e40'), rib: H('#cf7c58'), end: H('#8a4630'), ridge: H('#96503a'), soffit: H('#7a5a46') };
  const BASE = {
    paper: '#E9D7AE', lanternC: '#d8452c', frame: false, plinth: 0.3, colR: 0.2, colKind: 'round', humble: 'thatch', thatch: '#b89a5c',
    water: '#6fa3b5', waterDeep: '#4f8ba3', cloth: ['#c9b48a', '#8f9aa8', '#a8785a', '#7f9a6a', '#b9a070', '#8a6a5a'], head: 'bun', animals: ['ox', 'horse'], boat: 'boat_river',
    crops: ['wheat', 'millet', 'veg', 'wheat', 'fallow'], stallC: ['#b8452f', '#3e6a9a', '#c99a2e', '#4f7a4a', '#8a5a9a'],
  };
  const FAM = {
    hua: {
      zh: '华夏', ground: '#93a763', ground2: '#a9b06c', yard: '#c9b88c', pave: '#aca794', road: '#b3a587', soil: '#a58556', shore: '#d2c294', hill: '#7f9c6a', hill2: '#8fa6a0', fog: '#dde6d6',
      wall: '#e4dac4', wall2: '#cdbf9f', base: '#a39c90', trim: '#7a3a2a', door: '#8a3226', accent: '#a8382a', fascia: '#8a3226', cap: '#5d6a80',
      roof: 'han', roofPal: SLATE, frame: true, lift: 0.4, cwall: { kind: 'rammed', c: '#c9ab78', c2: '#b99a68', brick: '#a9a59c' },
      trees: ['tree_huai', 'tree_blossom:peach', 'tree_willow', 'bamboo', 'tree_poplar', 'tree_blossom:red', 'tree_autumn:ginkgo', 'tree_pine_cloud'],
      treeIn: ['tree_blossom:peach', 'tree_huai', 'bamboo', 'tree_blossom:plum', 'tree_blossom:red', 'tree_pine_cloud'],
      decor: ['stone_lantern', 'rock_scholar', 'stele:plain', 'stone_lantern'], decorOut: ['que', 'stele', 'shrine', 'pavilion'],
      crops: ['wheat', 'millet', 'veg', 'wheat', 'fallow', 'millet'],
    },
    han3: {
      zh: '三韩', ground: '#8ea565', ground2: '#a0ad6a', yard: '#bfb18a', pave: '#b0aa98', road: '#aea286', soil: '#9c8258', shore: '#cfc39c', hill: '#6f9468', hill2: '#8a9ea4', fog: '#dbe5da',
      wall: '#d9d2c0', wall2: '#b5b0a2', base: '#9a968a', trim: '#5e4636', door: '#6e4632', accent: '#8a4a3a', fascia: '#5e4636', cap: '#6a6e74',
      roof: 'han', roofPal: GREYTILE, lift: 0.22, frame: true, plinth: 0.5, cwall: { kind: 'stone', c: '#a6a296', c2: '#96928a' },
      trees: ['tree_pine_cloud', 'tree_oak', 'tree_autumn:maple', 'tree_pine', 'tree_blossom:peach', 'tree_birch'], treeIn: ['tree_pine_cloud', 'tree_autumn:maple', 'tree_blossom:cherry', 'tree_oak'],
      decor: ['stone_lantern', 'jangseung'], decorOut: ['jangseung', 'standing_stone:dolmen', 'stele:plain'], crops: ['millet', 'paddy', 'veg', 'millet', 'fallow'], head: 'topknot',
      cloth: ['#e6e0d0', '#d8d0bc', '#b8c0c8', '#c8b89a', '#a8a090', '#e0d8c4'],
    },
    wa: {
      towerKind: 'wood', zh: '倭', ground: '#86a862', ground2: '#98b068', yard: '#b9aa80', pave: '#b0a27c', road: '#a89a74', soil: '#8f7850', shore: '#cdbf98', hill: '#5f8c5c', hill2: '#7f9aa0', fog: '#d9e6dc',
      wall: '#a8845a', wall2: '#8a6a46', base: '#8a8072', trim: '#5a4230', door: '#5a4230', accent: '#b8452f', fascia: '#5a4230', cap: '#a88a52',
      roof: 'saddle', humble: 'saddle', thatch: '#a88a52', chigi: true, sweep: 0.25, stilt: 0, post: '#6a4e36', floor: '#8a6a46', plinth: 0.15, cwall: { kind: 'palisade', c: '#8a6a46', c2: '#7a5c3c', moat: true },
      trees: ['tree_blossom:cherry', 'tree_pine_cloud', 'bamboo', 'tree_cedar', 'tree_autumn:maple', 'tree_blossom:cherry'], treeIn: ['tree_blossom:cherry', 'tree_pine_cloud', 'bamboo', 'tree_blossom:plum'],
      decor: ['stone_lantern', 'torii'], decorOut: ['torii', 'stone_lantern', 'standing_stone'], crops: ['paddy', 'paddy', 'veg', 'paddy', 'fallow'], head: 'mizura',
      cloth: ['#e8e2d2', '#d6ccb4', '#c9a070', '#b8452f', '#9aa88a', '#e0d4bc'], animals: ['ox'], boat: 'boat_river',
    },
    steppe: {
      zh: '草原', ground: '#a8ad6a', ground2: '#b9b673', yard: '#b0a670', pave: '#a89c6c', road: '#a3966a', soil: '#98905c', shore: '#c9bf94', hill: '#9aa86a', hill2: '#a8b0a0', fog: '#e2e6d2',
      wall: '#e8dcc0', wall2: '#d8cbb0', base: '#9a9080', trim: '#6a4a34', door: '#c8642e', accent: '#b8452f', fascia: '#6a4a34', felt: '#e8dcc0', cap: '#6a4a34',
      roof: 'felt', humble: 'felt', plinth: 0, cwall: { kind: 'wagon', c: '#8a6a46', c2: '#e0d4b8' },
      trees: ['tree_birch', 'tree_poplar', 'tree_elm'], treeIn: [], decor: ['ovoo'], decorOut: ['ovoo', 'stone_man'], crops: ['pasture', 'pasture', 'pasture', 'hay', 'pasture'], head: 'furcap',
      cloth: ['#a8683a', '#8a4a3a', '#5a6a8a', '#b89a5a', '#7a5a4a', '#9a7a4a'], animals: ['horse', 'sheep'],
    },
    oasis: {
      zh: '绿洲', ground: '#d6bf8e', ground2: '#c9b07c', yard: '#d2b98a', pave: '#c8ae80', road: '#c4a878', soil: '#a88a58', shore: '#dccaa0', hill: '#d0b480', hill2: '#c8b4a0', fog: '#ebe0c6',
      wall: '#d8bd90', wall2: '#c8aa7c', base: '#b89a70', trim: '#7a5236', door: '#6a8a8a', accent: '#b8452f', fascia: '#7a5236', dome: '#e8dcc0', cap: '#c8aa7c',
      roof: 'flat', humble: 'flat', beams: true, batter: 0.03, plinth: 0.15, darkWin: true, winW: 0.5, winH: 0.7, cwall: { kind: 'mud', c: '#cfb487', c2: '#c0a478' },
      trees: ['tree_huyang', 'tree_poplar', 'tamarisk', 'tree_huyang', 'tree_elm'], treeIn: ['tree_poplar', 'tree_pomegranate', 'tree_huyang'],
      decor: ['caravan_load', 'jar'], decorOut: ['caravan_load', 'dune', 'rock_desert'], crops: ['wheat', 'vine', 'melon', 'wheat', 'vine'], head: 'cap',
      cloth: ['#c8442e', '#3e6a9a', '#d8a838', '#e6dcc6', '#7a4a8a', '#4f8a6a'], animals: ['camel', 'horse'],
    },
    indic: {
      zh: '天竺', ground: '#9aa860', ground2: '#b3a868', yard: '#c9a87c', pave: '#c0987a', road: '#b89870', soil: '#8f7048', shore: '#d2c090', hill: '#7f9c5c', hill2: '#96a89a', fog: '#e2e4cc',
      wall: '#c27a58', wall2: '#b46a4a', base: '#a8a090', trim: '#e8dcc4', door: '#6a3a2a', accent: '#e8dcc4', fascia: '#e8dcc4', vault: '#d8ccb0', dome: '#ece6d8', finial: '#e3b34c', cap: '#e8dcc4',
      roof: 'vault', humble: 'thatch', thatch: '#b09a5a', plinth: 0.5, colKind: 'classical', colR: 0.22, archWin: true, cwall: { kind: 'brick', c: '#b46a4a', c2: '#a45e42', moat: true },
      trees: ['tree_plane', 'tree_poplar', 'tree_pomegranate', 'tree_elm', 'tree_cedar'], treeIn: ['tree_plane', 'tree_pomegranate'],
      decor: ['shrine_indic', 'jar'], decorOut: ['shrine_indic', 'stele:plain', 'caravan_load'], crops: ['paddy', 'paddy', 'veg', 'millet', 'paddy'], head: 'turban',
      cloth: ['#e8e0cc', '#d8a838', '#c8442e', '#e07a3a', '#f0e8d8', '#7a9a5a'], animals: ['elephant', 'ox'], boat: 'dhow',
    },
    persia: {
      zh: '安息', ground: '#cdb98a', ground2: '#bfae7c', yard: '#cfb888', pave: '#c4aa7c', road: '#bfa478', soil: '#a08454', shore: '#d8c69c', hill: '#c4ae80', hill2: '#b8a89c', fog: '#eadfc8',
      wall: '#d2b488', wall2: '#c8a679', base: '#b0946c', trim: '#8a6244', door: '#4e8c86', accent: '#4e8c86', fascia: '#8a6244', dome: '#e6dcc4', domeShape: 'hemi', finial: '#e3b34c', cap: '#c8a679',
      roof: 'dome', humble: 'flat', crenel: 2, batter: 0.02, plinth: 0.2, archDoor: true, archWin: true, darkWin: true, winW: 0.5, winH: 0.7, cwall: { kind: 'mudbrick', c: '#c8a679', c2: '#b89868', round: true },
      trees: ['tree_cypress', 'palm_date', 'tree_plane', 'tree_pomegranate', 'tree_poplar'], treeIn: ['tree_cypress', 'tree_pomegranate', 'palm_date', 'tree_plane'],
      decor: ['garden_pool', 'fire_altar'], decorOut: ['fire_altar', 'caravan_load'], crops: ['wheat', 'orchard', 'wheat', 'melon', 'vine'], head: 'tiara',
      cloth: ['#4e6a9a', '#b8452f', '#e6dcc6', '#d8a838', '#6a4a8a', '#4e8c86'], animals: ['horse', 'camel'],
    },
    arabia: {
      zh: '阿拉伯', ground: '#dcc898', ground2: '#cfb884', yard: '#d8c494', pave: '#d0bc90', road: '#c8b284', soil: '#b09464', shore: '#e0d0a4', hill: '#d2bc88', hill2: '#c4b4a0', fog: '#efe6cc',
      wall: '#e0cca2', wall2: '#d2bc90', base: '#bca87c', trim: '#a08860', door: '#6a4a36', accent: '#e8dcc0', fascia: '#a08860', dome: '#ece2c8', cap: '#d2bc90',
      roof: 'flat', humble: 'flat', crenel: 1, plinth: 0.3, colKind: 'classical', colR: 0.24, darkWin: true, winW: 0.5, winH: 0.8, cwall: { kind: 'stone', c: '#d8c49a', c2: '#c8b488' },
      trees: ['palm_date', 'tree_acacia', 'tamarisk', 'palm_date'], treeIn: ['palm_date'], decor: ['well', 'caravan_load'], decorOut: ['tent_bedouin', 'rock_desert', 'dune'],
      crops: ['palm', 'wheat', 'palm', 'melon', 'wheat'], head: 'keffiyeh',
      cloth: ['#e8e0cc', '#c8442e', '#3e4a6a', '#d8c8a0', '#8a5a3a', '#f0e8d8'], animals: ['camel', 'sheep'], boat: 'dhow',
    },
    nile: {
      zh: '库施·阿克苏姆', ground: '#cdb078', ground2: '#b9a468', yard: '#c8a878', pave: '#c0a070', road: '#b89868', soil: '#8f6a44', shore: '#d8c494', hill: '#bfa468', hill2: '#b0a090', fog: '#e8dcc0',
      wall: '#b8845a', wall2: '#a0704a', base: '#c9a877', trim: '#e8d8b0', door: '#5a3a2a', accent: '#d8a838', fascia: '#e8d8b0', cap: '#c9a877',
      roof: 'flat', humble: 'cone', thatch: '#b09658', batter: 0.05, plinth: 0.2, darkWin: true, winW: 0.45, winH: 0.6, cwall: { kind: 'mudbrick', c: '#a0704a', c2: '#906442' },
      trees: ['tree_acacia', 'palm_date', 'tree_baobab'], treeIn: ['palm_date', 'tree_acacia'], decor: ['jar'], decorOut: ['termite_mound', 'obelisk'], crops: ['millet', 'wheat', 'palm', 'millet', 'fallow'], head: 'bare',
      cloth: ['#f0e8d8', '#e8e0cc', '#c8442e', '#d8a838', '#e6dcc6', '#b8683a'], animals: ['ox', 'elephant'], boat: 'boat_river',
    },
    roman: {
      zh: '罗马', ground: '#a3ab68', ground2: '#b4b070', yard: '#cfc09a', pave: '#c8bca0', road: '#bcb094', soil: '#a08456', shore: '#d8caa0', hill: '#8fa068', hill2: '#9aa8a8', fog: '#e0e6d8',
      wall: '#eadcbc', wall2: '#d8c8a4', base: '#cdbf9f', trim: '#cdbf9f', door: '#7a4a32', accent: '#e6dcc8', fascia: '#e8dcc4', dome: '#d8c8a8', cap: '#c06a48',
      roof: 'terra', roofPal: TERRA, humble: 'thatch', plinth: 0.4, colKind: 'classical', colR: 0.26, dado: '#b4553a', darkWin: true, winW: 0.55, winH: 0.75, cwall: { kind: 'stone', c: '#cdbf9f', c2: '#bcae90' },
      trees: ['tree_cypress', 'tree_olive', 'tree_stonepine', 'tree_cypress', 'tree_oak'], treeIn: ['tree_cypress', 'tree_olive'], decor: ['garden_pool', 'jar'], decorOut: ['milestone', 'column_broken'],
      crops: ['wheat', 'vine', 'olive', 'wheat', 'veg'], head: 'short',
      cloth: ['#f0e8d8', '#e8dcc4', '#b8452f', '#8a6a4a', '#d8c8a0', '#6a7a9a'], animals: ['ox', 'horse'], boat: 'galley',
    },
    north: {
      towerKind: 'wood', zh: '北方', ground: '#7f9f5c', ground2: '#8fa862', yard: '#a89870', pave: '#9a8c6a', road: '#948660', soil: '#7a6a48', shore: '#b8b090', hill: '#5f8a54', hill2: '#7a949a', fog: '#d6e2dc',
      wall: '#b8a078', wall2: '#8a6e4e', base: '#8a8478', trim: '#5e4634', door: '#5e4634', accent: '#8a3a2a', fascia: '#5e4634', turf: '#7f9a55', cap: '#5e4634',
      roof: 'thatch', humble: 'cone', thatch: '#9a8858', frame: true, plinth: 0.15, darkWin: true, winW: 0.5, winH: 0.5, post: '#5e4634', cwall: { kind: 'palisade', c: '#7a5e44', c2: '#6a5038', bank: true },
      trees: ['tree_oak', 'tree_spruce', 'tree_birch'], treeIn: ['tree_oak'], decor: ['woodpile'], decorOut: ['standing_stone', 'standing_stone:dolmen'], crops: ['wheat', 'pasture', 'veg', 'pasture', 'fallow'], head: 'braid',
      cloth: ['#6a7a5a', '#8a6a4a', '#5a6a8a', '#a84a3a', '#9a8a6a', '#4e6a5a'], animals: ['sheep', 'ox'],
    },
    nanhai: {
      towerKind: 'wood', zh: '南海', ground: '#7aa65a', ground2: '#8cb060', yard: '#b8a878', pave: '#b09c70', road: '#a8946a', soil: '#8a7048', shore: '#d4c698', hill: '#4f8a50', hill2: '#6f9a90', fog: '#d8e8d8',
      wall: '#c2a66e', wall2: '#a88a58', base: '#8a7a66', trim: '#6a4a32', door: '#6a4a32', accent: '#d8a838', fascia: '#6a4a32', cap: '#a08a50', brick: '#b0623e',
      roof: 'saddle', humble: 'saddle', thatch: '#a08a50', sweep: 0.8, stilt: 1.3, post: '#6a4e36', floor: '#9a7a50', plinth: 0, darkWin: true, winW: 0.6, winH: 0.6, cwall: { kind: 'palisade', c: '#8a6a46', c2: '#7a5c3c', moat: true },
      trees: ['palm_coconut', 'bamboo', 'banana', 'tree_banyan', 'tree_mangrove'], treeIn: ['palm_coconut', 'banana', 'bamboo'], decor: ['spirit_house', 'jar'], decorOut: ['spirit_house', 'bronze_drum'],
      crops: ['paddy', 'paddy', 'paddy', 'veg', 'palm'], head: 'bare',
      cloth: ['#e8dcc0', '#c8442e', '#d8a838', '#4f8a6a', '#e07a3a', '#f0e8d8'], animals: ['elephant', 'ox'], boat: 'boat_river',
    },
  };
  // 皮肤：同一城系内的地域变体（只改配色与少数做法）
  const SKIN = {
    jiangnan: { wall: '#f0ece0', wall2: '#dcd6c6', roofPal: BLACKTILE, cap: '#585c66', ground: '#86a865', ground2: '#98b46c', trees: ['tree_willow', 'bamboo', 'tree_blossom:plum', 'tree_huai', 'bamboo', 'tree_blossom:peach'], treeIn: ['bamboo', 'tree_blossom:plum', 'tree_willow', 'tree_blossom:red', 'tree_autumn:maple'], crops: ['paddy', 'paddy', 'veg', 'paddy', 'millet'], trim: '#5a3a2e', fascia: '#5a3a2e', accent: '#7a3a2a' },
    nanzhong: { wall: '#d8c8a4', wall2: '#b89a6a', ground: '#7fa35f', ground2: '#90ad64', humble: 'thatch', trees: ['bamboo', 'tree_huai', 'banana', 'tree_banyan', 'bamboo'], treeIn: ['bamboo', 'banana', 'tree_blossom:peach'], decor: ['bronze_drum', 'stone_lantern'], decorOut: ['bronze_drum', 'spirit_house', 'stele:plain'], crops: ['paddy', 'millet', 'veg', 'paddy', 'fallow'], lift: 0.5 },
    samhan: { roof: 'thatch', thatch: '#b8a064', frame: true, cwall: { kind: 'palisade', c: '#8a6a46', c2: '#7a5c3c', bank: true } },
    wagon: { felt: '#d8ccb0', accent: '#3e6a9a', cloth: ['#8a4a3a', '#5a6a8a', '#b89a5a', '#7a5a4a', '#c8b48a', '#6a5a7a'] },
    south: { wall: '#d8c8a8', wall2: '#c0a47c', vault: '#b46a4a', ground: '#86a85a', ground2: '#9ab062', trees: ['tree_banyan', 'palm_coconut', 'banana', 'palm_date', 'tree_huai'], treeIn: ['tree_banyan', 'palm_coconut', 'banana'], decorOut: ['shrine_indic', 'stupa'], cwall: { kind: 'brick', c: '#b46a4a', c2: '#a45e42', moat: true } },
    plateau: { wall: '#c8ac84', wall2: '#b89a70', ground: '#c4b488', ground2: '#b4a678', trees: ['tree_poplar', 'tree_cypress', 'tree_plane', 'tree_pomegranate'], treeIn: ['tree_poplar', 'tree_pomegranate', 'tree_cypress'], hill: '#a89a78', hill2: '#a8a09c' },
    yemen: { wall: '#c8a680', wall2: '#b8946c', trim: '#f0e8d8', accent: '#f0e8d8', ground: '#c8b488', ground2: '#b8a878', crops: ['wheat', 'palm', 'veg', 'wheat', 'vine'], yemen: true },
    moor: { wall: '#e8dcc4', wall2: '#d8c8a8', ground: '#c9b47c', ground2: '#b8a86c', trees: ['palm_date', 'tree_olive', 'tree_cedar'], decorOut: ['rock_desert', 'tent_bedouin', 'dune'], crops: ['wheat', 'olive', 'palm', 'wheat', 'fallow'] },
    aksum: { wall: '#b8a890', wall2: '#a09078', base: '#8a8478', trim: '#5a4636', ground: '#a8ac68', ground2: '#b8b070', hill: '#7f9a5c', hill2: '#8a9a94', aksum: true, trees: ['tree_acacia', 'tree_olive', 'tree_baobab'], decorOut: ['obelisk', 'termite_mound'] },
    east: { wall: '#ece2cc', wall2: '#dccfb0', ground: '#b4ae72', ground2: '#c0b67a', trees: ['tree_cypress', 'tree_olive', 'palm_date', 'tree_stonepine'], treeIn: ['tree_cypress', 'palm_date'] },
    frontier: { wall: '#e0d4b8', wall2: '#c8b898', ground: '#86a45e', ground2: '#96ac64', hill: '#5f8a54', hill2: '#7a949a', trees: ['tree_oak', 'tree_birch', 'tree_spruce'], treeIn: ['tree_oak'], decor: ['jar'], decorOut: ['milestone', 'standing_stone'], crops: ['wheat', 'veg', 'pasture', 'wheat', 'fallow'], fog: '#d8e4dc' },
    africa: { wall: '#ecdcb8', wall2: '#dcc8a0', ground: '#cdb880', ground2: '#bfac70', hill: '#c4ae80', hill2: '#b8a89c', trees: ['palm_date', 'tree_olive'], treeIn: ['palm_date'], crops: ['wheat', 'olive', 'wheat', 'palm', 'vine'], fog: '#eadfc8' },
    german: { wall: '#a88e68', wall2: '#8a6e4e', thatch: '#8f8058', trees: ['tree_spruce', 'tree_oak', 'tree_birch'], german: true },
    yi: { thatch: '#a89458', sweep: 0.5, trees: ['palm_coconut', 'bamboo', 'banana', 'tree_banyan'], animals: ['ox'], cloth: ['#e8dcc0', '#3e5a8a', '#c8442e', '#d8c8a0', '#4f8a6a', '#e0d4bc'] },
  };
  const STYLE_CACHE = new Map();
  function style(family, skin) {
    family = FAM[family] ? family : 'hua';
    const key = family + '|' + (skin || '');
    let S = STYLE_CACHE.get(key);
    if (S) return S;
    S = Object.assign({}, BASE, FAM[family], SKIN[skin] || {}, { family, skin: skin || '', key });
    S.hall = (M, o) => (S.roof === 'felt' && !o.box ? yurtHall(M, S, o) : hall(M, S, o));
    STYLE_CACHE.set(key, S);
    return S;
  }
  /** 草原：「房屋」都是毡帐（按 w × d 取半径）。 */
  function yurtHall(M, S, o) {
    const r = Math.min(o.w, o.d) * 0.5;
    const res = yurt(M, S, { x: o.x, y: o.y, z: o.z, rot: o.rot, r, h: Math.min(2.4, Math.max(1.4, r * 0.6)), band: o.band, grand: o.grand, plat: o.plinth > 0.5 ? o.plinth * 0.5 : 0, sides: r > 3.5 ? 14 : 12 });
    return { topY: res.topY, eaveY: res.topY * 0.6, floorY: 0 };
  }

  // ====================================================================== 配方的上下文 ==
  const _v3 = new THREE.Vector3();
  function makeK(S, w, d, s, opts, salt) {
    opts = opts || {};
    const M = new LP.MeshBuilder((strHash(salt || 'b') ^ (opts.seed | 0)) | 0);
    M.jitter = 0.05; M.aoStrength = 0.22; M.aoHeight = 1.3;
    const K = {
      M, S, w, d, s, o: opts, rnd: rng(strHash(salt || 'b') ^ (opts.seed | 0)), lamps: [], smoke: [], h: 0,
      color: opts.color || S.accent,
      root(x, y, z) { _v3.set(x, y, z).applyMatrix4(M.m); return [_v3.x, _v3.y, _v3.z]; },
      lamp(x, y, z) { K.lamps.push(K.root(x, y, z)); },
      smokeAt(x, y, z) { K.smoke.push(K.root(x, y, z)); },
      top(y) { const p = K.root(0, y, 0); if (p[1] > K.h) K.h = p[1]; return y; },
      hall(o) { const r = S.hall(M, o); K.top(r.topY); return r; },
      tower(o) { const r = (S.roof === 'felt' || S.towerKind === 'wood') ? watchPlatform(M, S, { x: o.x, y: o.y, z: o.z, rot: o.rot, h: (o.levels || 2) * (o.lh || 3) * 0.8, w: (o.w || 3) * 0.8 }) : tower(M, S, o); K.top(r.topY); return r; },
      lantern(x, y, z, r) { lantern(M, x, y, z, r || 0.22, S.lanternC); K.lamp(x, y, z); },
      flag(x, z, hgt, o) { flag(M, x, 0, z, hgt, (o && o.color) || K.color, o); K.top(hgt + 0.3); },
      prop(name, x, z, yaw, scale, po) { return prop(M, name, po, x, 0, z, yaw || 0, scale || 1); },
      out() { const geo = M.toGeometry(); return { geo, lamps: K.lamps, smoke: K.smoke, h: Math.max(K.h, 2), tris: geo.userData.tris }; },
    };
    return K;
  }
  const WOODY = S => S.family === 'wa' || S.family === 'north' || S.family === 'nanhai' || (S.family === 'han3' && S.skin === 'samhan');
  const pick = (arr, s) => arr[clamp(s | 0, 0, arr.length - 1)];

  // ---------------------------------------------------------------- 各城系的招牌：正殿 --
  /** 官署 / 宫的正殿（o: { x, z, y, w, d, h, s }）：每个城系一个做法。 */
  function grand(K, o) {
    const { M, S } = K, s = o.s, f = S.family, w = o.w, d = o.d, h = o.h;
    const b = { x: o.x, y: o.y, z: o.z, w, d, h };
    switch (f) {
      case 'hua': case 'han3':
        if (s === 0) return K.hall(Object.assign(b, { roof: S.humble, style: 'hip', plinth: 0.3, door: true }));
        return K.hall(Object.assign(b, { roof: 'han', style: s >= 2 ? 'xieshan' : 'hip', detail: s >= 2 ? 'mid' : 'low', plinth: 0.5, door: 'wide', lantern: s >= 2, upper: s >= 3 ? { h: h * 0.5, style: 'xieshan' } : null }));
      case 'steppe': {
        const r = K.hall(Object.assign(b, { grand: s >= 2, plinth: s >= 3 ? 1.6 : 0, band: s >= 2 ? '#d8a838' : null }));
        // 苏鲁锭：帐前的马尾纛
        const n = [1, 2, 2, 4, 6][s];
        for (let i = 0; i < n; i++) { const a = (i - (n - 1) / 2) * 1.6; M.color = H('#4a3428'); M.box([o.x + a, 2.4, o.z + Math.min(w, d) / 2 + 2.2], [0.1, 4.8, 0.1], null, 'fkrl'); M.color = H('#2a2422'); M.cone([o.x + a, 4.3, o.z + Math.min(w, d) / 2 + 2.2], 0.28, -0.9, 6); M.color = H('#d8a838'); M.cone([o.x + a, 4.8, o.z + Math.min(w, d) / 2 + 2.2], 0.1, 0.4, 4); }
        K.top(5.2);
        return r;
      }
      case 'persia': {
        // 伊万：高大的方体正面开一个大券龛，后面是穹顶
        M.push().translate(o.x, o.y, o.z);
        const hh = h + 1.5 + s * 0.5, c = toC(S.wall);
        M.jitterAll = true; M.color = c; M.box([0, hh / 2, 0], [w, hh, d], null, 'fkrl'); M.jitterAll = false;
        const aw = Math.min(w * 0.42, 5.5), ah = hh * 0.6;
        M.color = toC(S.accent); M.box([0, (ah + aw / 2 + 0.5) / 2, d / 2 + 0.06], [aw + 1.2, ah + aw / 2 + 0.9, 0.12], null, 'tfrl');
        doorway(M, S, 0, 0, d / 2 + 0.13, aw, ah, { arch: true, open: true, frame: S.dome });
        for (const sx of [-1, 1]) for (let i = 0; i < (s >= 2 ? 2 : 1); i++) win(M, S, sx * (aw / 2 + 1.2 + (w / 2 - aw / 2 - 1.8) * 0.5), 1.6 + i * (hh * 0.4), d / 2, 0.8, 1.2, { arch: true, dark: true });
        flatTop(M, { w, d, y: hh, color: c, parapet: 0.5, crenel: 2 });
        let top = hh + 1;
        if (s >= 2) { const dd = PP.dome(M, { c: [0, hh, -d * 0.1], r: Math.min(w, d) * (0.24 + 0.02 * s), drumH: 0.8, color: toC(S.dome), drum: c, finial: S.finial, sides: 10 }); top = dd.top; }
        if (s >= 4) for (const sx of [-1, 1]) PP.dome(M, { c: [sx * w * 0.32, hh, d * 0.18], r: w * 0.09, drumH: 0.4, color: toC(S.dome), drum: c, finial: S.finial, sides: 8 });
        M.pop();
        K.top(o.y + top);
        return { topY: o.y + top };
      }
      case 'roman': {
        // 会堂：列柱门廊 + 山花
        const pd = Math.min(2.6, d * 0.3);
        K.hall(Object.assign(b, { d: d - pd, z: o.z - pd / 2, plinth: 0.7, door: 'wide', roof: 'terra', style: 'gable', rise: (d) * 0.2, win: s >= 1 ? 2 : 1 }));
        if (s >= 1) {
          M.push().translate(o.x, o.y, o.z + d / 2 - pd / 2);
          M.color = toC(S.base); M.box([0, 0.35, 0], [w + 0.5, 0.7, pd + 0.3], sh(S.base, 1.1), 'tfrl');
          colRow(M, -w / 2 + 0.4, w / 2 - 0.4, pd / 2 - 0.4, Math.max(4, Math.round(w / 2.2)), 0.7, 0.7 + h, 0.26, S.accent, 'classical');
          M.color = toC(S.accent); M.box([0, 0.7 + h + 0.25, pd / 2 - 0.4], [w + 0.2, 0.5, 0.7], null, 'tbfkrl');
          PP.hanRoof(M, { style: 'gable', w, d: pd + 0.4, y: 0.7 + h + 0.5, over: 0.3, lift: 0, rise: w * 0.16, sag: 0.02, detail: 'low', palette: TERRA, fascia: toC(S.accent), soffit: false, ornaments: false, gableColor: toC(S.wall) });
          M.pop();
          // 山花朝前：门廊的小屋顶脊沿 Z
        }
        return { topY: K.h };
      }
      case 'indic':
        return K.hall(Object.assign(b, { plinth: 0.9, open: s >= 1, cols: Math.max(3, Math.round(w / 2.4)), roof: 'vault', finial: s >= 2 ? S.finial : null, upper: s >= 3 ? { h: h * 0.6, roof: 'vault' } : null, skirt: false }));
      case 'arabia': {
        const r = K.hall(Object.assign(b, { plinth: 0.5, door: 'wide', crenel: s >= 1 ? 1 : 0, parapet: 0.5, win: 1, upper: S.yemen && s >= 2 ? { h: h * 0.9 } : null, skirt: false }));
        if (s >= 2 && !S.yemen) { M.push().translate(o.x, o.y, o.z + d / 2 + 1.1); colRow(M, -w / 2 + 0.4, w / 2 - 0.4, 0, Math.max(4, Math.round(w / 2.4)), 0, h + 0.5, 0.24, S.accent, 'classical'); M.color = toC(S.accent); M.box([0, h + 0.7, 0], [w, 0.4, 0.7], null, 'tbfkrl'); M.pop(); }
        if (s >= 4 && !S.yemen) PP.dome(M, { c: [o.x, o.y + h + 0.9, o.z], r: Math.min(w, d) * 0.26, drumH: 0.5, color: toC(S.dome), drum: toC(S.wall), finial: '#e3b34c', sides: 10 });
        return r;
      }
      case 'nile': {
        const r = K.hall(Object.assign(b, { plinth: S.aksum ? 1.0 : 0.4, door: 'wide', batter: 0.06, win: 1, parapet: 0.5, upper: S.aksum && s >= 3 ? { h: h * 0.7 } : null, skirt: false }));
        // 塔门：门两侧收分的高墩
        if (s >= 2 && !S.aksum) for (const sx of [-1, 1]) { M.push().translate(o.x + sx * w * 0.3, o.y, o.z + d / 2 + 0.9); M.color = toC(S.base); M.taperedBox([0, 0, 0], [w * 0.32, h + 1.6 + s * 0.3, 1.6], 0.14, 0.3); M.color = toC(S.accent); M.box([0, h + 1.7 + s * 0.3, 0], [w * 0.3, 0.2, 1.3], null, 'tbfkrl'); M.pop(); K.top(o.y + h + 2 + s * 0.3); }
        return r;
      }
      case 'oasis': {
        const r = K.hall(Object.assign(b, { plinth: 0.3, door: 'arch', batter: 0.04, win: 1, parapet: 0.6, crenel: s >= 2 ? 1 : 0, upper: s >= 3 ? { h: h * 0.7 } : null, skirt: false }));
        if (s >= 2) for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const t = tower(M, S, { x: o.x + sx * w / 2, y: o.y, z: o.z + sz * d / 2, w: 2.2, levels: 1, lh: h + 1.4, taper: 0.12, roof: 'flat', crenel: 1 }); K.top(t.topY); }
        return r;
      }
      case 'wa':
        return K.hall(Object.assign(b, { stilt: s >= 1 ? 1.4 + 0.15 * s : 0, roof: 'saddle', rise: d * (0.7 + 0.05 * s), sweep: 0.3 + 0.1 * s, door: true, win: s >= 2 ? 1 : 0 }));
      case 'north': {
        const r = K.hall(Object.assign(b, { roof: 'thatch', rise: d * 0.8, over: 0.7, courses: 3, door: 'wide', win: 0, plinth: s >= 2 ? 0.5 : 0.15 }));
        if (s >= 2) { M.color = H('#5e4634'); for (const sx of [-1, 1]) for (const f of [-1, 1]) M.beam([o.x + sx * (w / 2 + 0.6), o.y + r.topY - o.y - 0.6, o.z - f * 0.5], [o.x + sx * (w / 2 + 0.6), o.y + r.topY - o.y + 0.9, o.z + f * 0.7], 0.12, 0.14, [1, 0, 0]); K.top(r.topY + 0.9); }
        return r;
      }
      case 'nanhai':
        return K.hall(Object.assign(b, { stilt: 1.4 + 0.1 * s, roof: 'saddle', rise: d * 0.8, door: true, win: 1, upper: s >= 3 ? { h: h * 0.4, roof: 'saddle', w: w * 0.6, d: d * 0.6 } : null, skirt: false }));
      default:
        return K.hall(Object.assign(b, { door: 'wide', plinth: 0.5 }));
    }
  }

  // ====================================================================== 十六座建筑 ==
  const REC = {};
  // ---- 官署 / 宫 ----
  REC.palace = K => {
    const { M, S, w, d, s } = K, f = S.family;
    pave(M, -w / 2, -d / 2, w / 2, d / 2, S.pave);
    const mw = Math.min(w - 5, pick([8, 10.5, 12.5, 14, 15.5], s)), md = Math.min(d * 0.52, pick([5, 6, 7, 7.5, 8.2], s)), mh = pick([2.8, 3.1, 3.5, 3.8, 4.2], s);
    const terr = f === 'steppe' ? 0 : pick([0, 0, 0.8, 1.1, 1.5], s), zc = -d / 2 + md / 2 + 1.4;
    if (s >= 1 && f !== 'steppe') yardWall(M, S, w - 0.5, d - 0.5, s >= 3 ? 2.1 : 1.6, { gap: s >= 3 ? 4.6 : 3.4 });
    if (s >= 1 && f === 'steppe') { M.color = toC(S.trim); const n = 26; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; if (Math.abs(a - Math.PI / 2) < 0.3) continue; M.box([Math.cos(a) * (w / 2 - 0.6), 0.6, Math.sin(a) * (d / 2 - 0.6)], [0.14, 1.2, 0.14], null, 'tfkrl'); } }
    if (terr > 0) {
      M.color = toC(S.base);
      M.box([0, terr / 2, zc], [mw + 3.4, terr, md + 3], sh(S.base, 1.12), 'tfkrl');
      if (s >= 4) M.box([0, terr * 0.3, zc], [mw + 5.4, terr * 0.6, md + 5], sh(S.base, 1.08), 'tfkrl');
      M.color = sh(S.base, 0.96);
      for (let i = 0; i < 3; i++) M.box([0, terr * (0.17 + i * 0.33) - 0.02, zc + md / 2 + 1.5 + (2 - i) * 0.5 + (s >= 4 ? 1 : 0)], [Math.min(4.5, mw * 0.36), terr / 3, 0.52], sh(S.base, 1.1), 'tfrl');
    }
    grand(K, { x: 0, y: terr, z: zc, w: mw, d: md, h: mh, s });
    // 两厢
    if (s >= 2 && f !== 'steppe') {
      const sw = Math.min(6.5, d * 0.42), sd = Math.min(4, (w - mw) / 2 - 0.4 + 2.4);
      for (const sx of [-1, 1]) K.hall({ x: sx * (w / 2 - sd / 2 - 0.9), z: d / 2 - sw / 2 - 2.2, rot: -sx * 90, w: sw, d: sd, h: 2.7, roof: S.roof === 'dome' ? 'flat' : null, style: 'gable', sideWin: 0 });
    } else if (s >= 2) for (const sx of [-1, 1]) K.hall({ x: sx * (w / 2 - 3), z: d / 2 - 4, w: 4.4, d: 4.4, h: 2 });
    // 门屋与双阙
    if (s >= 3 && f !== 'steppe') {
      K.hall({ x: 0, z: d / 2 - 1.3, w: 4.2, d: 2.2, h: 2.8, door: 'wide', doorOpen: true, win: 0, sideWin: 0, plinth: 0.2, roof: S.roof === 'dome' || S.roof === 'vault' ? 'flat' : null, style: 'gable', stilt: 0, crenel: S.crenel });
      for (const sx of [-1, 1]) K.tower({ x: sx * Math.min(w / 2 - 1.6, 6.5), z: d / 2 - 1.3, w: 2.2, levels: s >= 4 ? 3 : 2, lh: 2.6, base: 1.2 });
    }
    if (s >= 4 && f !== 'steppe') { for (const sx of [-1, 1]) K.hall({ x: sx * (mw / 2 + 2.6 > w / 2 - 2 ? w / 2 - 2.2 : mw / 2 + 2.6), z: zc + 0.5, w: 3, d: 3, h: 2.6, y: 0, roof: S.roof === 'han' ? 'han' : null, style: 'pyramid', win: 0, sideWin: 0 }); }
    // 灯与旗
    if (s >= 1) for (const sx of [-1, 1]) K.lantern(sx * 2.4, 2.2, d / 2 - 0.2, 0.24);
    if (s >= 3) for (const sx of [-1, 1]) for (let i = 0; i < (s >= 4 ? 3 : 2); i++) K.lantern(sx * 2.2, 0.9, d / 2 - 3.5 - i * 2.2, 0.2), (M.color = H('#4a3428'), M.box([sx * 2.2, 0.35, d / 2 - 3.5 - i * 2.2], [0.1, 0.7, 0.1], null, 'fkrl'));
    const nf = (K.o.capital ? 2 : 0) + (s >= 1 ? 1 : 0) + (s >= 4 ? 1 : 0);
    for (let i = 0; i < nf; i++) K.flag((i % 2 ? -1 : 1) * (3.4 + Math.floor(i / 2) * 1.6), d / 2 + 0.4, 5.2 + (K.o.capital ? 1.2 : 0), { len: 2.0, fh: 1.3 });
    return K.out();
  };
  // ---- 市 ----
  REC.market = K => {
    const { M, S, w, d, s, rnd } = K, f = S.family;
    pave(M, -w / 2, -d / 2, w / 2, d / 2, S.pave);
    const n = pick([3, 6, 9, 12, 14], s), cols = Math.max(3, Math.floor((w - 2) / 3.3)), rows = Math.ceil(n / cols);
    const backD = s >= 2 ? 3.4 : 0;
    // 后排的廊屋（市肆 / 巴扎拱廊 / 商队客栈）
    if (s >= 2) K.hall({ x: 0, z: -d / 2 + backD / 2 + 0.5, w: w - 2, d: backD, h: 3, open: f !== 'steppe', cols: Math.round((w - 2) / 2.6), roof: S.roof === 'dome' ? 'flat' : null, style: 'gable', crenel: S.crenel, stilt: 0 });
    if (s >= 3 && f !== 'steppe') for (const sx of [-1, 1]) K.hall({ x: sx * (w / 2 - 2), z: 1, rot: -sx * 90, w: Math.min(d - backD - 3, 7), d: 2.8, h: 2.8, open: true, roof: S.roof === 'dome' ? 'flat' : null, style: 'gable', stilt: 0 });
    // 货摊
    const availW = w - (s >= 3 ? 8 : 2), z0 = -d / 2 + backD + 2.2, z1 = d / 2 - 1.6;
    for (let i = 0; i < n; i++) {
      const c = i % cols, r = Math.floor(i / cols);
      const x = cols === 1 ? 0 : lerp(-availW / 2 + 1.4, availW / 2 - 1.4, c / (cols - 1)), z = rows === 1 ? (z0 + z1) / 2 : lerp(z1, z0, r / Math.max(1, rows - 1));
      if (s >= 3 && Math.abs(x) < 2 && Math.abs(z - (z0 + z1) / 2) < 2.4) continue;      // 市楼的位置
      stall(M, x, z, (r % 2 ? 180 : 0) + (rnd.nextDouble() - 0.5) * 16, 2.3, 1.7, pick(S.stallC, i % S.stallC.length));
    }
    K.top(2.8);
    // 市楼 / 亭 / 圆亭
    if (s >= 3) {
      const cz = (z0 + z1) / 2;
      if (f === 'roman' || f === 'arabia') { M.push().translate(0, 0, cz); M.color = toC(S.base); M.cylinder([0, 0, 0], 2.4, 2.4, 0.5, 10, false, false, true); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; colRow(M, Math.cos(a) * 1.9, Math.cos(a) * 1.9, Math.sin(a) * 1.9, 1, 0.5, 3.6, 0.2, S.accent, 'classical'); } M.color = toC(S.accent); M.cylinder([0, 3.6, 0], 2.3, 2.3, 0.4, 10, false, true, true); PP.dome(M, { c: [0, 4, 0], r: 2.1, drumH: 0, shape: 'low', color: f === 'roman' ? TERRA.tile : toC(S.dome), finial: null, sides: 10 }); M.pop(); K.top(5.5); }
      else if (f === 'steppe') K.hall({ x: 0, z: cz, w: 6, d: 6, h: 2.2, band: '#c99a2e' });
      else K.tower({ x: 0, z: cz, w: 3.2, levels: s >= 4 ? 3 : 2, lh: 2.8, base: 0.6 });
    }
    if (s >= 1) { K.prop('crate', -w / 2 + 1.2, d / 2 - 1.2, 20, 1.2); K.prop('jar', -w / 2 + 2.2, d / 2 - 1.0, 0, 1.2); }
    if (s >= 2) { K.prop('sacks', w / 2 - 1.4, d / 2 - 1.2, 40, 1.2); K.prop('barrel', w / 2 - 2.6, d / 2 - 1.0, 0, 1.1); }
    if (s >= 2) for (const sx of [-1, 1]) { M.color = H('#4a3428'); M.box([sx * (w / 2 - 0.6), 1.5, d / 2 - 0.5], [0.12, 3, 0.12], null, 'fkrl'); K.lantern(sx * (w / 2 - 0.6), 2.7, d / 2 - 0.15, 0.24); }
    if (s >= 4) for (const sx of [-1, 1]) K.lantern(sx * 3, 2.6, (z0 + z1) / 2 + 2.6, 0.22);
    // 商路枢纽：驼队 / 商旗
    const hub = K.o.hub | 0;
    for (let i = 0; i < Math.min(3, hub + (s >= 3 ? 1 : 0)); i++) K.flag(-w / 2 + 1 + i * 1.8, -d / 2 + 0.6 + (s >= 2 ? backD + 0.4 : 0), 4.4, { color: pick(['#c99a2e', '#3e6a9a', '#b8452f'], i), tall: true, len: 2.4, fh: 0.7 });
    return K.out();
  };
  // ---- 兵器店 ----
  REC.shop = K => {
    const { M, S, w, d, s } = K;
    pave(M, -w / 2, -d / 2, w / 2, d / 2, S.pave);
    const hw = Math.min(w - 1.6, 4.6 + s * 0.5), hd = Math.min(d - 2.2, 3.4 + s * 0.2);
    K.hall({ x: 0, z: -d / 2 + hd / 2 + 0.6, w: hw, d: hd, h: 2.8, door: 'wide', doorOpen: true, upper: s >= 2 ? { h: 2 } : null, lantern: s >= 3, style: 'gable' });
    K.prop('weapon_rack', -hw / 2 + 0.6, d / 2 - 1.2, 0, 0.9);
    if (s >= 1) K.prop('weapon_rack', hw / 2 - 0.8, d / 2 - 1.2, 0, 0.9);
    if (s >= 3) { M.color = H('#4a4650'); M.box([0, 0.45, d / 2 - 1.0], [0.9, 0.5, 0.5], H('#6a6670'), 'tfkrl'); M.color = H('#6e4b36'); M.box([0, 0.12, d / 2 - 1.0], [0.6, 0.24, 0.6], null, 'fkrl'); }
    if (s >= 2) K.flag(w / 2 - 0.7, d / 2 - 0.5, 4, { color: '#3a3134', tall: true, len: 2.2, fh: 0.6 });
    if (s >= 4) { M.color = H('#d8a838'); M.box([0, 3.0, -d / 2 + hd + 0.72], [1.8, 0.5, 0.08], null, 'tbfrl'); }
    return K.out();
  };
  // ---- 粮仓 ----
  function silo(K, x, z, kind, big) {
    const { M, S } = K;
    if (kind === 'round') { const r = roundHut(M, S, { x, z, r: big ? 2.3 : 1.9, h: big ? 3.0 : 2.4, wall: S.family === 'hua' ? '#d8c9a0' : S.wall, rise: 1.9, over: 0.45, doorOpen: false }); M.color = toC(S.base); M.cylinder([x, 0, z], (big ? 2.3 : 1.9) + 0.25, (big ? 2.3 : 1.9) + 0.25, 0.3, 10, false, false, true); K.top(r.topY); }
    else if (kind === 'raised') K.top(hall(M, S, { x, z, w: big ? 4.6 : 3.8, d: 3.2, h: 2.2, stilt: 1.5, roof: S.humble === 'saddle' ? 'saddle' : (S.roof === 'han' ? 'han' : 'thatch'), style: 'gable', win: 0, sideWin: 0, door: true, noFrame: true, wall: S.wall2 }).topY);
    else if (kind === 'yurt') K.top(yurt(M, S, { x, z, r: big ? 2.3 : 1.9, h: 1.5, band: '#8a6a46' }).topY);
    else if (kind === 'vault') K.top(hall(M, S, { x, z, w: big ? 5 : 4.2, d: 3.4, h: 2.0, roof: 'vault', win: 0, sideWin: 0, door: 'arch', batter: 0.03 }).topY);
    else K.top(hall(M, S, { x, z, w: big ? 5.2 : 4.4, d: 3.4, h: 2.6, win: 0, sideWin: 0, door: 'wide', roof: S.roof === 'dome' ? 'flat' : null, style: 'gable', plinth: 0.7, stilt: 0, dado: null }).topY);
  }
  REC.granary = K => {
    const { M, S, w, d, s } = K, f = S.family;
    pave(M, -w / 2, -d / 2, w / 2, d / 2, S.pave);
    const kind = f === 'steppe' ? 'yurt' : (f === 'wa' || f === 'nanhai' || f === 'han3') ? 'raised' : (f === 'persia' || f === 'oasis' || f === 'indic') ? 'vault' : (f === 'nile' || f === 'north' || (f === 'hua' && s <= 1)) ? 'round' : 'hall';
    const n = pick([1, 2, 3, 4, 6], s), cols = n <= 2 ? n : n <= 4 ? 2 : 3, rows = Math.ceil(n / cols);
    if (s >= 3 && f !== 'steppe') yardWall(M, S, w - 0.4, d - 0.4, 1.8, { gap: 3 });
    for (let i = 0; i < n; i++) {
      const c = i % cols, r = Math.floor(i / cols);
      const x = cols === 1 ? 0 : lerp(-w / 2 + 3.2, w / 2 - 3.2, c / (cols - 1)), z = rows === 1 ? -d / 2 + 3.2 : lerp(-d / 2 + 2.6, d / 2 - 3.6, r / (rows - 1));
      silo(K, x, z, kind, s >= 3);
    }
    if (s >= 1) K.prop('sacks', w / 2 - 1.5, d / 2 - 1.3, 30, 1.3);
    if (s >= 2) K.prop('cart', -w / 2 + 2, d / 2 - 1.6, 70, 0.9);
    if (s >= 4) { K.prop('sacks', -1, d / 2 - 1.2, 80, 1.3); K.flag(0, d / 2 - 0.4, 4.6, { color: '#c99a2e' }); }
    return K.out();
  };
  // ---- 工坊 ----
  REC.workshop = K => {
    const { M, S, w, d, s } = K, f = S.family;
    pave(M, -w / 2, -d / 2, w / 2, d / 2, mix(S.pave, '#6a5a4a', 0.25));
    // 锻棚：敞开的工棚 + 炉火 + 烟囱
    const sw = Math.min(w - 2, 5.5 + s * 0.6), sd = 3.6, x0 = -w / 2 + sw / 2 + 0.8, z0 = -d / 2 + sd / 2 + 0.8;
    K.hall({ x: x0, z: z0, w: sw, d: sd, h: 2.8, open: true, cols: 3, roof: f === 'steppe' ? 'flat' : (S.roof === 'dome' || S.roof === 'vault' ? 'flat' : null), box: true, style: 'gable', stilt: 0, plinth: 0.15 });
    M.color = H('#5a5056'); M.box([x0, 0.6, z0 - 0.5], [1.4, 1.2, 1.2], H('#6a6066'), 'tfkrl');
    M.color = H('#ff9a3c'); M.emission = 0.9; M.box([x0, 0.7, z0 + 0.12], [0.8, 0.5, 0.06], null, 'f'); M.emission = 0;
    K.lamp(x0, 1.0, z0 + 0.6);
    const ch = 4.2 + s * 0.6;
    M.color = sh(S.base, 0.85); M.push().translate(x0 + sw / 2 - 0.7, 0, z0 - sd / 2 + 0.5); M.taperedBox([0, 0, 0], [1.1, ch, 1.1], 0.3, 0.3); M.pop();
    K.smokeAt(x0 + sw / 2 - 0.7, ch + 0.3, z0 - sd / 2 + 0.5); K.top(ch);
    M.color = H('#4a4650'); M.box([x0 - 1.4, 0.5, z0 + 1.4], [0.7, 0.4, 0.35], H('#6a6670'), 'tfkrl'); M.color = H('#6e4b36'); M.box([x0 - 1.4, 0.15, z0 + 1.4], [0.45, 0.3, 0.45], null, 'fkrl');
    K.prop('woodpile', -w / 2 + 1.2, d / 2 - 1.3, 10, 1.3);
    // 窑
    if (s >= 1) { const kx = w / 2 - 2.2, kz = d / 2 - 2.6; M.color = mix(S.wall2 || S.wall, '#a0704a', 0.5); M.push().translate(kx, 0, kz); M.lathe([[1.7, 0], [1.6, 1.0], [1.1, 1.9], [0.45, 2.4], [0.4, 2.7]], 8, false, false, false); M.color = H('#ff8a30'); M.emission = 0.8; M.box([0, 0.45, 1.62], [0.6, 0.6, 0.06], null, 'f'); M.emission = 0; M.pop(); K.lamp(kx, 0.8, kz + 2); if (s >= 2) K.smokeAt(kx, 2.9, kz); K.top(2.8); }
    // 库房
    if (s >= 2) K.hall({ x: w / 2 - 2.6, z: -d / 2 + 2.2, w: 4, d: 3, h: 2.5, win: 0, sideWin: 0, style: 'gable', roof: S.roof === 'dome' ? 'flat' : null, stilt: 0 });
    // 水排 / 高炉
    if (s >= 3) {
      if (f === 'hua' || f === 'han3' || f === 'roman' || f === 'wa') { const wx = -w / 2 + 1.0, wz = d / 2 - 3.6; M.color = H('#7a5a3e'); M.push().translate(wx, 1.9, wz); M.rotate(0, 90, 0); for (let i = 0; i < 8; i++) { M.push().rotate(0, 0, i * 45); M.box([0, 0.85, 0], [0.12, 1.7, 0.5], null, 'tbfkrl'); M.box([0, 1.7, 0], [0.5, 0.1, 0.7], null, 'tbfkrl'); M.pop(); } M.pop(); M.color = H('#5a4230'); M.box([wx, 0.95, wz], [0.3, 1.9, 0.3], null, 'fkrl'); M.color = toC(S.water); M.ink = 0; M.box([wx, 0.06, wz], [1.6, 0.1, 4.6], null, 't'); M.ink = 1; K.top(3.8); }
      else { const t = tower(M, S, { x: -w / 2 + 1.8, z: d / 2 - 3.2, w: 2.2, levels: 1, lh: 4.6, taper: 0.25, roof: 'flat', win: false }); K.smokeAt(-w / 2 + 1.8, t.topY + 0.2, d / 2 - 3.2); K.top(t.topY); }
    }
    if (s >= 4) { M.color = sh(S.base, 0.8); M.push().translate(x0 - sw / 2 + 0.8, 0, z0 - sd / 2 + 0.5); M.taperedBox([0, 0, 0], [1.3, ch + 1.6, 1.3], 0.3, 0.3); M.pop(); K.smokeAt(x0 - sw / 2 + 0.8, ch + 1.9, z0 - sd / 2 + 0.5); K.top(ch + 1.6); K.prop('crate', 0.5, d / 2 - 1.2, 15, 1.3); K.prop('barrel', 1.6, d / 2 - 1.0, 0, 1.2); }
    return K.out();
  };
  // ---- 军营 ----
  function tent(M, x, z, yaw, col, k) {
    k = k || 1;
    M.push().translate(x, 0, z).rotate(0, yaw, 0).scale(k);
    const c = toC(col);
    M.color = c; M.quad([-1.3, 0, 1.6], [0, 1.9, 1.3], [0, 1.9, -1.3], [-1.3, 0, -1.6], [-1, 0.7, 0]); M.quad([1.3, 0, 1.6], [1.3, 0, -1.6], [0, 1.9, -1.3], [0, 1.9, 1.3], [1, 0.7, 0], sh(c, 0.9));
    M.triangleFacing([-1.3, 0, 1.6], [1.3, 0, 1.6], [0, 1.9, 1.3], [0, 0.2, 1], sh(c, 0.82)); M.triangleFacing([-1.3, 0, -1.6], [1.3, 0, -1.6], [0, 1.9, -1.3], [0, 0.2, -1], sh(c, 0.82));
    M.color = H('#3a2e28'); M.triangleFacing([-0.4, 0, 1.62], [0.4, 0, 1.62], [0, 1.2, 1.44], [0, 0.2, 1]);
    M.pop();
  }
  REC.barracks = K => {
    const { M, S, w, d, s, rnd } = K, f = S.family;
    pave(M, -w / 2, -d / 2, w / 2, d / 2, mix(S.pave, S.yard, 0.5));
    const tents = pick([4, 3, 2, 2, 0], s), halls = pick([0, 1, 2, 3, 3], s), tc = mix('#e0d4b8', K.color, 0.18);
    if (s >= 4 && f !== 'steppe') yardWall(M, S, w - 0.4, d - 0.4, 2.0, { gap: 3.4, cap: S.cap });
    const hw = Math.min(w - 3, 8), hd = 3.2;
    if (halls >= 1) K.hall({ x: 0, z: -d / 2 + hd / 2 + 0.8, w: hw, d: hd, h: 2.6, win: 2, style: 'gable', roof: S.roof === 'dome' ? 'flat' : null, stilt: 0 });
    if (halls >= 2) K.hall({ x: -w / 2 + hd / 2 + 0.8, z: 1.2, rot: 90, w: Math.min(d - hd - 2.4, 6), d: hd, h: 2.6, style: 'gable', roof: S.roof === 'dome' ? 'flat' : null, stilt: 0, sideWin: 0 });
    if (halls >= 3) K.hall({ x: w / 2 - hd / 2 - 0.8, z: 1.2, rot: -90, w: Math.min(d - hd - 2.4, 6), d: hd, h: 2.6, style: 'gable', roof: S.roof === 'dome' ? 'flat' : null, stilt: 0, sideWin: 0 });
    for (let i = 0; i < tents; i++) { const x = lerp(-w / 2 + 2.2, w / 2 - 2.2, tents === 1 ? 0.5 : i / (tents - 1)) * (halls >= 2 ? 0.45 : 1), z = halls ? d / 2 - 2.6 : (i % 2 ? d / 2 - 2.6 : -d / 2 + 2.8); tent(M, x, z, (rnd.nextDouble() - 0.5) * 20, tc, 1); }
    K.top(2);
    K.prop('weapon_rack', w / 2 - 1.4, d / 2 - 0.9, 0, 0.9);
    if (s >= 2) K.prop('weapon_rack', -w / 2 + 1.4, d / 2 - 0.9, 0, 0.9);
    if (s >= 3) K.tower({ x: w / 2 - 1.8, z: -d / 2 + 1.8, w: 2.2, levels: 2, lh: 2.8, base: 0.8 });
    K.flag(halls >= 2 ? 0 : -w / 2 + 1, halls >= 2 ? 1 : d / 2 - 0.6, 4.6 + s * 0.3, { len: 1.8, fh: 1.1 });
    if (s >= 2) { M.color = H('#4a3428'); M.box([1.6, 0.4, d / 2 - 1], [0.7, 0.8, 0.7], null, 'fkrl'); M.color = H('#ff9a3c'); M.emission = 0.9; M.box([1.6, 0.85, d / 2 - 1], [0.5, 0.2, 0.5], null, 'tfkrl'); M.emission = 0; K.lamp(1.6, 1.3, d / 2 - 1); }
    return K.out();
  };
  // ---- 校场 ----
  function fenceRun(M, ax, az, bx, bz, col, h) {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 2.4));
    M.push().translate(ax, 0, az).rotate(0, -Math.atan2(bz - az, bx - ax) / D2R, 0);
    M.color = toC(col);
    for (let i = 0; i <= n; i++) M.box([L * i / n, h / 2, 0], [0.14, h, 0.14], null, 'tfkrl');
    M.box([L / 2, h * 0.85, 0], [L, 0.1, 0.07], null, 'tbfk'); M.box([L / 2, h * 0.45, 0], [L, 0.1, 0.07], null, 'tbfk');
    M.pop();
  }
  function target(M, x, z, yaw) {
    M.push().translate(x, 0, z).rotate(0, yaw, 0);
    M.color = H('#6e4b36'); M.box([0, 0.6, -0.25], [0.1, 1.3, 0.1], null, 'fkrl');
    M.color = H('#d8c08a'); M.cylinder([0, 0.5, 0], 0.55, 0.55, 0.01, 8, false, false, false);
    M.push().translate(0, 1.0, 0).rotate(90, 0, 0); M.color = H('#d8c08a'); M.cylinder([0, -0.12, 0], 0.6, 0.6, 0.24, 8, false, true, true); M.color = H('#b8452f'); M.cylinder([0, 0.12, 0], 0.25, 0.25, 0.02, 6, false, false, true); M.pop();
    M.pop();
  }
  REC.drill = K => {
    const { M, S, w, d, s } = K, f = S.family;
    pave(M, -w / 2, -d / 2, w / 2, d / 2, mix(S.yard, '#b8a070', 0.4));
    const wood = S.post || S.trim;
    if (s >= 1) { fenceRun(M, -w / 2, -d / 2, w / 2, -d / 2, wood, 1.1); fenceRun(M, -w / 2, -d / 2, -w / 2, d / 2, wood, 1.1); fenceRun(M, w / 2, -d / 2, w / 2, d / 2, wood, 1.1); }
    if (s >= 3) { fenceRun(M, -w / 2, d / 2, -3, d / 2, wood, 1.1); fenceRun(M, 3, d / 2, w / 2, d / 2, wood, 1.1); }
    const nt = pick([2, 4, 4, 5, 6], s);
    for (let i = 0; i < nt; i++) target(M, w / 2 - 1.6, lerp(-d / 2 + 2, d / 2 - 2, nt === 1 ? 0.5 : i / (nt - 1)), -90);
    for (let i = 0; i < pick([2, 3, 4, 4, 6], s); i++) { M.color = toC(wood); M.box([-w / 2 + 3 + i * 1.6, 0.9, d / 2 - 2], [0.2, 1.8, 0.2], null, 'tfkrl'); M.box([-w / 2 + 3 + i * 1.6, 1.4, d / 2 - 2], [0.9, 0.12, 0.12], null, 'tbfkrl'); }
    K.top(2);
    if (s >= 1) { K.prop('weapon_rack', -w / 2 + 1.6, -d / 2 + 1.2, 0, 1); K.prop('weapon_rack', -w / 2 + 4, -d / 2 + 1.2, 0, 1); }
    // 点将台
    if (s >= 2) {
      const pw = pick([0, 0, 6, 7.5, 9], s), ph = pick([0, 0, 1.0, 1.3, 1.6], s), pz = -d / 2 + 3.4;
      M.color = toC(S.base); M.push().translate(0, 0, pz); M.taperedBox([0, 0, 0], [pw, ph, 4.4], 0.08, 0.1); M.pop();
      M.color = sh(S.base, 0.95); for (let i = 0; i < 3; i++) M.box([0, ph * (0.17 + i * 0.33), pz + 2.3 + (2 - i) * 0.4], [2.6, ph / 3, 0.42], sh(S.base, 1.1), 'tfrl');
      if (s >= 3) K.hall({ x: 0, y: ph, z: pz - 0.3, w: pw - 2.4, d: 2.6, h: 2.6, open: true, cols: 4, plinth: 0, stilt: 0, roof: f === 'steppe' ? 'flat' : (S.roof === 'dome' || S.roof === 'vault' ? 'flat' : null), box: true, style: s >= 4 ? 'xieshan' : 'hip', detail: 'low' });
      // 鼓
      M.color = H('#8a3226'); M.push().translate(pw / 2 - 1, ph + 0.7, pz + 1.2).rotate(90, 0, 0); M.cylinder([0, -0.3, 0], 0.55, 0.55, 0.6, 8, false, true, true); M.pop();
      M.color = H('#e0d0a8'); M.push().translate(pw / 2 - 1, ph + 0.7, pz + 1.2).rotate(90, 0, 0); M.cylinder([0, 0.3, 0], 0.5, 0.5, 0.02, 8, false, false, true); M.pop();
      K.top(ph + 1.4);
      for (const sx of [-1, 1]) K.flag(sx * (pw / 2 + 0.6), pz, 5 + s * 0.4, { len: 2, fh: 1.2 });
    }
    const nb = pick([0, 1, 0, 4, 8], s);
    for (let i = 0; i < nb; i++) K.flag(lerp(-w / 2 + 1, w / 2 - 4, nb === 1 ? 0.1 : i / (nb - 1)), d / 2 - 0.5, 4.2, { tri: true, len: 1.5, fh: 0.9 });
    if (s >= 3) for (const sx of [-1, 1]) { M.color = H('#4a3428'); M.box([sx * 4.4, 0.4, 0.5], [0.7, 0.8, 0.7], null, 'fkrl'); M.color = H('#ff9a3c'); M.emission = 0.9; M.box([sx * 4.4, 0.85, 0.5], [0.5, 0.2, 0.5], null, 'tfkrl'); M.emission = 0; K.lamp(sx * 4.4, 1.3, 0.5); }
    return K.out();
  };
  // ---- 马厩（倭：舟屋；草原：马栏） ----
  REC.stables = K => {
    const { M, S, w, d, s } = K, f = S.family, wood = S.post || S.trim;
    pave(M, -w / 2, -d / 2, w / 2, d / 2, mix(S.yard, '#9a8458', 0.35));
    fenceRun(M, -w / 2, d / 2, -1.6, d / 2, wood, 1.2); fenceRun(M, 1.6, d / 2, w / 2, d / 2, wood, 1.2);
    fenceRun(M, -w / 2, -d / 2, -w / 2, d / 2, wood, 1.2); fenceRun(M, w / 2, -d / 2, w / 2, d / 2, wood, 1.2); fenceRun(M, -w / 2, -d / 2, w / 2, -d / 2, wood, 1.2);
    const sw = Math.min(w - 2, pick([5, 8, 10, 12, 14], s));
    if (f === 'wa') {
      // 舟屋：棚下架着船
      for (let i = 0; i < pick([1, 1, 2, 2, 3], s); i++) { const x = lerp(-w / 2 + 3.5, w / 2 - 3.5, s < 2 ? 0.5 : i / (pick([1, 1, 2, 2, 3], s) - 1)); K.hall({ x, z: -d / 2 + 3, w: 4.5, d: 5, h: 2.2, open: true, cols: 2, roof: 'saddle', stilt: 0, plinth: 0, rot: 0 }); mooredBoat(M, x, -d / 2 + 3.4, 90, 4.4, '#7a5a3e', 0); }
    } else if (f === 'steppe') {
      // 马栏：拴马桩 + 料槽 + 一顶小帐
      for (let i = 0; i < 3 + s * 2; i++) { M.color = toC(wood); M.box([lerp(-w / 2 + 2, w / 2 - 2, i / (2 + s * 2)), 0.7, -d / 2 + 2.5], [0.16, 1.4, 0.16], null, 'tfkrl'); }
      if (s >= 1) K.hall({ x: -w / 2 + 3, z: d / 2 - 3.2, w: 4, d: 4, h: 1.8 });
      if (s >= 3) K.hall({ x: w / 2 - 3, z: d / 2 - 3.2, w: 4.6, d: 4.6, h: 2 });
    } else {
      K.hall({ x: 0, z: -d / 2 + 1.9, w: sw, d: 2.8, h: 2.4, open: true, cols: Math.max(3, Math.round(sw / 2.2)), roof: S.roof === 'dome' || S.roof === 'vault' ? 'flat' : null, style: 'gable', stilt: 0, plinth: 0.1, colC: wood });
      if (s >= 3) K.hall({ x: -w / 2 + 2.2, z: 1, rot: 90, w: Math.min(d - 4.6, 5.5), d: 2.8, h: 2.4, open: true, cols: 3, roof: S.roof === 'dome' || S.roof === 'vault' ? 'flat' : null, style: 'gable', stilt: 0, plinth: 0.1, colC: wood });
      if (s >= 2) K.hall({ x: w / 2 - 2.4, z: d / 2 - 2.6, rot: -90, w: 3.6, d: 3, h: 2.4, win: 0, sideWin: 0, style: 'gable', stilt: 0 });
    }
    // 料槽、草垛
    M.color = toC(wood); M.box([2, 0.35, 0.5], [2.4, 0.4, 0.6], H('#9a8a5a'), 'tfkrl');
    if (s >= 1) K.prop('haystack', -w / 2 + 2, d / 2 - 2, 0, 0.8);
    if (s >= 3) K.prop('haystack', -w / 2 + 4.4, d / 2 - 1.8, 40, 0.7);
    if (s >= 4) { K.flag(1.9, d / 2, 4.4, { tri: true }); K.flag(-1.9, d / 2, 4.4, { tri: true }); }
    K.top(2.6);
    return K.out();
  };
  // ---- 学宫 ----
  REC.academy = K => {
    const { M, S, w, d, s } = K, f = S.family;
    pave(M, -w / 2, -d / 2, w / 2, d / 2, S.pave);
    const hw = Math.min(w - 2.4, pick([4.2, 5.4, 6.2, 6.6, 7.2], s)), hd = Math.min(d * 0.42, 3.8);
    if (s >= 2 && f !== 'steppe') yardWall(M, S, w - 0.4, d - 0.4, 1.6, { gap: 2.6 });
    K.hall({ x: s >= 3 ? -w / 2 + hw / 2 + 1 : 0, z: -d / 2 + hd / 2 + 0.9, w: hw, d: hd, h: 2.8, plinth: 0.4, style: s >= 2 ? 'xieshan' : 'gable', lantern: s >= 2 });
    if (s >= 2 && w >= 8 && f !== 'steppe') K.hall({ x: w / 2 - 2.1, z: d / 2 - 3, rot: -90, w: 3.6, d: 2.6, h: 2.4, style: 'gable', sideWin: 0, roof: S.roof === 'dome' ? 'flat' : null });
    // 藏书阁
    if (s >= 3) K.tower({ x: w / 2 - 2.2, z: -d / 2 + 2.2, w: 3, levels: s >= 4 ? 3 : 2, lh: 2.7, base: 0.6 });
    // 碑
    K.prop('stele', -w / 2 + 1.4, d / 2 - 1.5, 20, 0.7, { variant: 'plain' });
    if (s >= 4) { K.prop('stele', -w / 2 + 3, d / 2 - 1.5, -10, 0.7, { variant: 'plain' }); K.prop('stele', -w / 2 + 2.2, d / 2 - 3, 0, 0.8); }
    if (s >= 1) K.prop('stone_lantern', 1.2, d / 2 - 1.2, 0, 0.9), K.lamp(1.2, 1.4, d / 2 - 1.2);
    return K.out();
  };
  // ---- 祠庙（每个城系自己的圣所） ----
  /** 巨石：一块粗糙的立石。 */
  function menhir(M, x, z, h, w, col, yaw) {
    M.push().translate(x, 0, z).rotate(0, yaw || 0, 0);
    M.color = toC(col); M.taperedBox([0, 0, 0], [w, h, w * 0.6], 0.35, 0.3);
    M.pop();
  }
  /** 阶梯形的砖塔（南海的塔祠、天竺的高塔）。 */
  function stepTower(M, S, x, z, w, levels, col, o) {
    o = o || {};
    M.push().translate(x, o.y || 0, z);
    let y = 0, ww = w;
    const c = toC(col);
    for (let i = 0; i < levels; i++) {
      const lh = (i === 0 ? 1.5 : 1.0) * w * 0.42;
      M.jitterAll = true; M.color = sh(c, 1 - 0.03 * i); M.box([0, y + lh / 2, 0], [ww, lh, ww], sh(c, 1.1), 'tfkrl'); M.jitterAll = false;
      M.color = toC(o.trim || S.trim); M.box([0, y + lh - 0.08, 0], [ww + 0.24, 0.16, ww + 0.24], null, 'tbfkrl');
      if (i === 0) doorway(M, S, 0, 0, ww / 2, ww * 0.3, lh * 0.6, { arch: true, open: true });
      y += lh; ww *= 0.74;
    }
    M.color = toC(o.finial || '#d8a838'); M.lathe([[ww * 0.5, y], [ww * 0.3, y + ww * 0.5], [ww * 0.36, y + ww * 0.7], [0, y + ww * 1.5]], 6, false, false, false);
    M.pop();
    return (o.y || 0) + y + ww * 1.5;
  }
  REC.temple = K => {
    const { M, S, w, d, s } = K, f = S.family;
    pave(M, -w / 2, -d / 2, w / 2, d / 2, S.pave);
    const zb = -d / 2 + 0.8, m = Math.min(w, d);
    const burner = (x, z) => { M.color = H('#5a6a5a'); M.cylinder([x, 0, z], 0.45, 0.3, 0.5, 6, false, false, false); M.cylinder([x, 0.5, z], 0.5, 0.6, 0.5, 6, false, false, true); M.color = H('#ff9a3c'); M.emission = 0.7; M.box([x, 1.02, z], [0.4, 0.06, 0.4], null, 't'); M.emission = 0; K.lamp(x, 1.5, z); K.smokeAt(x, 1.3, z); K.top(1.2); };
    switch (f) {
      case 'hua': case 'han3': {
        // 社 / 祠：祭坛与香炉 → 祠堂 → 牌坊 → 楼阁
        if (s === 0) { M.color = toC(S.base); M.box([0, 0.3, zb + 2], [3.4, 0.6, 3], sh(S.base, 1.1), 'tfkrl'); M.box([0, 0.8, zb + 2], [1.4, 0.4, 1.2], sh(S.base, 1.12), 'tfkrl'); burner(0, zb + 4.6); break; }
        const hw = Math.min(w - 2, 4.6 + s * 0.5), hd = 3.2;
        K.hall({ x: s >= 3 && w >= 9 ? -1.4 : 0, z: zb + hd / 2 + (s >= 3 && w < 9 ? 3.2 : 0.2), w: s >= 3 && w < 9 ? hw - 1 : hw, d: hd, h: 2.8, plinth: 0.5, style: s >= 2 ? 'xieshan' : 'hip', detail: s >= 4 ? 'mid' : 'low', lantern: true, door: 'wide' });
        burner(0, d / 2 - 2.4);
        if (s >= 2) { M.color = toC(S.accent); for (const sx of [-1, 1]) M.box([sx * 1.5, 1.7, d / 2 - 0.6], [0.26, 3.4, 0.26], null, 'fkrl'); M.box([0, 3.1, d / 2 - 0.6], [4.2, 0.24, 0.3], null, 'tbfkrl'); M.box([0, 2.6, d / 2 - 0.6], [3.2, 0.18, 0.22], null, 'tbfkrl'); PP.hanRoof(M, { style: 'gable', w: 3.6, d: 0.6, y: 3.25, over: 0.5, rise: 0.5, lift: 0.3, detail: 'low', palette: S.roofPal, fascia: toC(S.fascia), ornaments: false, cz: d / 2 - 0.6 }); K.top(4); }
        if (s >= 3) { const t = tower(M, S, { x: w >= 9 ? w / 2 - 2.4 : 0, z: w >= 9 ? zb + 2 : zb + 1.6, w: Math.min(3.4, w * 0.4), levels: s >= 4 ? 4 : 3, lh: 2.4, base: 0.8, shrink: 0.84 }); K.top(t.topY); M.color = H('#d8a838'); M.cone([w >= 9 ? w / 2 - 2.4 : 0, t.topY - 0.1, w >= 9 ? zb + 2 : zb + 1.6], 0.14, 0.9, 5); K.top(t.topY + 0.8); }
        break;
      }
      case 'wa': {
        // 祭场：神柱与高床祭殿
        for (const sx of [-1, 1]) { M.color = H('#8a3a2a'); M.box([sx * 1.4, 1.6, d / 2 - 0.8], [0.22, 3.2, 0.22], null, 'fkrl'); }
        M.color = H('#8a3a2a'); M.box([0, 3.0, d / 2 - 0.8], [3.8, 0.2, 0.26], null, 'tbfkrl'); M.box([0, 2.5, d / 2 - 0.8], [3.0, 0.16, 0.2], null, 'tbfkrl');
        K.top(3.2);
        if (s >= 1) K.hall({ x: 0, z: zb + 2.4, w: Math.min(w - 2, 3.6 + s * 0.5), d: 3, h: 2.2, stilt: 1.2 + 0.2 * s, roof: 'saddle', rise: 2.6 + 0.3 * s, win: 0, sideWin: 0 });
        if (s >= 3) for (const sx of [-1, 1]) { M.color = H('#6a4e36'); M.cylinder([sx * (w / 2 - 1), 0, 0], 0.2, 0.16, 4.2 + s * 0.4, 6, false, false, true); }
        burner(0, d / 2 - 2.6);
        break;
      }
      case 'steppe': {
        // 敖包：石堆、神杆与经幡
        const r = 1.2 + s * 0.45;
        M.color = H('#9a948a'); M.lathe([[r, 0], [r * 0.8, r * 0.45], [r * 0.4, r * 0.8], [0.15, r * 0.95]], 8, false, false, true, [H('#8a847a'), H('#9a948a'), H('#a8a296'), H('#b0aa9e')]);
        M.color = H('#4a3428'); M.box([0, r * 0.9 + 1.4, 0], [0.1, 2.8, 0.1], null, 'fkrl');
        const cols = ['#3e6a9a', '#e8e0cc', '#b8452f', '#4f7a4a', '#d8a838'];
        for (let i = 0; i < 3 + s; i++) { const a = i / (3 + s) * Math.PI * 2, ex = Math.cos(a) * (r + 2.2), ez = Math.sin(a) * (r + 2.2); M.color = H('#6a5a4a'); M.beam([0, r * 0.9 + 2.7, 0], [ex, 0.6, ez], 0.03, 0.03, [0, 1, 0]); for (let j = 1; j < 5; j++) { const t = j / 5; M.color = toC(cols[(i + j) % 5]); M.wind = 0.8; M.box([ex * t, lerp(r * 0.9 + 2.7, 0.6, t) - 0.2, ez * t], [0.3, 0.34, 0.03], null, 'fk'); M.wind = 0; } M.color = H('#4a3428'); M.box([ex, 0.3, ez], [0.1, 0.6, 0.1], null, 'tfkrl'); }
        K.top(r * 0.9 + 3);
        if (s >= 3) { M.color = toC(S.base); M.cylinder([0, 0, 0], r + 3, r + 3.2, 0.25, 12, false, false, true); }
        if (s >= 2) burner(0, d / 2 - 1.6);
        break;
      }
      case 'oasis': case 'indic': {
        // 窣堵波：覆钵、平头、相轮；高阶有塔门与僧院
        const r = Math.min(m * 0.3, 1.3 + s * 0.5) * (f === 'indic' ? 1.1 : 1);
        M.push().translate(0, 0, f === 'indic' ? 0 : zb + r * 1.3 + 0.6).scale(r / 3);
        PP.stupa(M, { r: 3, color: S.dome || '#ece6d8', stone: f === 'indic' ? '#c8bca4' : '#d2bc94', gold: '#e3b34c' });
        M.pop();
        K.top((1.8 + 3 * 0.95 + 2.2) * r / 3);
        if (f === 'indic' && s >= 2) {
          // 栏楯与塔门（torana）
          const rr = r * 1.55;
          M.color = H('#c8bca4'); for (let i = 0; i < 16; i++) { const a = (i + 0.5) / 16 * Math.PI * 2; if (Math.abs(Math.sin(a)) < 0.25 && Math.cos(a) > 0 === (i % 2 === 0) && false) continue; M.box([Math.cos(a) * rr, 0.6, Math.sin(a) * rr], [0.16, 1.2, 0.16], null, 'tfkrl'); }
          M.band([0, 0, 0], rr, rr, 0.95, 1.1, 16);
          for (const rot of (s >= 3 ? [0, 90, 180, 270] : [0])) { M.push().rotate(0, rot, 0); M.color = H('#b46a4a'); for (const sx of [-1, 1]) M.box([sx * 0.9, 1.6, rr + 0.5], [0.26, 3.2, 0.26], null, 'fkrl'); for (let i = 0; i < 3; i++) M.box([0, 2.2 + i * 0.5, rr + 0.5], [2.8 - i * 0.2, 0.18, 0.3], null, 'tbfkrl'); M.pop(); }
          K.top(3.6);
        }
        if (f === 'oasis' && s >= 2) K.hall({ x: 0, z: d / 2 - 2.6, w: Math.min(w - 2, 5), d: 2.6, h: 2.4, door: 'arch', win: 1 });
        if (f === 'indic' && s >= 4) for (const sx of [-1, 1]) K.hall({ x: sx * (w / 2 - 2), z: -d / 2 + 2, w: 3, d: 2.6, h: 2.2, roof: 'vault' });
        if (s >= 1) burner(f === 'indic' ? r * 1.6 + 1.4 > w / 2 - 0.5 ? 0 : w / 2 - 1.5 : w / 2 - 1.4, d / 2 - 1.2);
        break;
      }
      case 'persia': {
        // 火坛 → 四门火祠（四柱四券 + 穹顶）
        const a = Math.min(m * 0.5, 3 + s * 0.6), hh = 2.6 + s * 0.35, c = toC(S.wall);
        M.color = toC(S.base); M.box([0, 0.3, 0], [a + 2.4, 0.6, a + 2.4], sh(S.base, 1.1), 'tfkrl');
        if (s >= 1) {
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) { M.jitterAll = true; M.color = c; M.box([sx * a / 2, 0.6 + hh / 2, sz * a / 2], [a * 0.3, hh, a * 0.3], null, 'fkrl'); M.jitterAll = false; }
          M.color = c; M.box([0, 0.6 + hh + 0.3, 0], [a * 1.3, 0.6, a * 1.3], sh(c, 1.08), 'tbfkrl');
          for (const rot of [0, 90, 180, 270]) { M.push().rotate(0, rot, 0); M.color = toC(S.accent); M.box([0, 0.6 + hh - 0.2, a * 0.65 + 0.02], [a * 0.7, 0.4, 0.06], null, 'f'); M.pop(); }
          const dd = PP.dome(M, { c: [0, 0.6 + hh + 0.6, 0], r: a * 0.52, drumH: s >= 3 ? 0.7 : 0.3, color: toC(S.dome), drum: c, finial: '#e3b34c', sides: 10 });
          K.top(dd.top);
        }
        M.color = toC(S.base); M.box([0, 1.0, 0], [0.9, 0.8, 0.9], null, 'tfkrl'); M.color = H('#ffb040'); M.emission = 1; M.cone([0, 1.4, 0], 0.4, 0.9, 5); M.emission = 0; K.lamp(0, 1.9, 0); K.smokeAt(0, 2.4, 0); K.top(2.4);
        if (s >= 4) for (const sx of [-1, 1]) K.tower({ x: sx * (w / 2 - 1.4), z: -d / 2 + 1.4, w: 1.8, levels: 1, lh: 4, taper: 0.1, roof: 'dome', win: false });
        break;
      }
      case 'arabia': {
        // 神殿：高台上的方殿，四周列柱，阶梯垛
        const cw = Math.min(w - 5, 5 + s * 0.6), cd = Math.min(d - 5, 4 + s * 0.5);
        if (s === 0) { M.color = toC(S.base); M.box([0, 0.5, 0], [2.4, 1, 2], sh(S.base, 1.1), 'tfkrl'); M.color = H('#3a3430'); M.box([0, 1.6, 0], [0.9, 1.2, 0.7], null, 'tfkrl'); K.top(2.2); burner(0, 2.4); break; }
        M.color = toC(S.base); M.box([0, 0.5, -0.4], [cw + 4, 1, cd + 4], sh(S.base, 1.1), 'tfkrl');
        M.box([0, 0.25, cd / 2 + 2.2], [3, 0.5, 1.2], sh(S.base, 1.1), 'tfrl');
        K.hall({ x: 0, y: 1, z: -0.4, w: cw, d: cd, h: 3.2 + s * 0.3, plinth: 0, door: 'wide', win: 0, sideWin: 0, crenel: 2, parapet: 0.5 });
        if (s >= 2) { const n = Math.max(4, Math.round((cw + 2.4) / 1.8)), hh = 3.4 + s * 0.3; for (const sz of [-1, 1]) colRow(M, -cw / 2 - 1.2, cw / 2 + 1.2, -0.4 + sz * (cd / 2 + 1.2), n, 1, 1 + hh, 0.22, S.accent, 'classical'); if (s >= 3) { M.push().rotate(0, 90, 0); for (const sz of [-1, 1]) colRow(M, -cd / 2 - 0.2 + 0.4, cd / 2 + 0.2 + 0.4, sz * (cw / 2 + 1.2), Math.max(3, n - 2), 1, 1 + hh, 0.22, S.accent, 'classical'); M.pop(); } M.color = toC(S.accent); for (const sz of [-1, 1]) M.box([0, 1 + hh + 0.15, -0.4 + sz * (cd / 2 + 1.2)], [cw + 2.9, 0.3, 0.6], null, 'tbfkrl'); K.top(1 + hh + 0.4); }
        burner(w / 2 - 1.6, d / 2 - 1.4);
        break;
      }
      case 'nile': {
        // 塔门神庙：两座收分的塔门、柱厅、圣所；方尖碑 / 石碑
        const pw = Math.min(w - 2, 6 + s * 1.2), ph = 3 + s * 0.7, zf = d / 2 - 2.4;
        if (s === 0) { M.color = toC(S.base); M.box([0, 0.5, 0], [2.2, 1, 2.2], sh(S.base, 1.1), 'tfkrl'); menhir(M, 0, 0, 2.6, 0.7, S.base, 0); K.top(2.6); break; }
        for (const sx of [-1, 1]) { M.push().translate(sx * pw * 0.3, 0, zf); M.jitterAll = true; M.color = toC(S.base); M.taperedBox([0, 0, 0], [pw * 0.42, ph, 1.8], 0.12, 0.3); M.jitterAll = false; M.color = toC(S.accent); M.box([0, ph + 0.12, 0], [pw * 0.4, 0.24, 1.5], null, 'tbfkrl'); M.pop(); }
        M.color = toC(S.base); M.box([0, ph * 0.3, zf], [pw * 0.22, ph * 0.6, 1.4], null, 'tfk'); doorway(M, S, 0, 0, zf + 0.7, pw * 0.14, ph * 0.5, { open: true });
        K.top(ph + 0.3);
        if (s >= 2) K.hall({ x: 0, z: zf - 2.2 - Math.min(d - 7, 5 + s) / 2, w: pw * 0.72, d: Math.min(d - 7, 5 + s), h: ph * 0.62, batter: 0.04, door: false, win: 0, sideWin: 0, parapet: 0.3, wall: S.base, plinth: 0.2 });
        if (s >= 3) for (const sx of [-1, 1]) { if (S.aksum) { M.push().translate(sx * pw * 0.3, 0, zf + 2.2); M.color = H('#a8a090'); M.taperedBox([0, 0, 0], [0.9, 5 + s, 0.5], 0.3, 0.2); M.pop(); K.top(5 + s); } else { M.push().translate(sx * pw * 0.16, 0, zf + 2); M.color = H('#c9a877'); M.taperedBox([0, 0, 0], [0.6, 4.4, 0.6], 0.4, 0.4); M.color = H('#d8a838'); M.cone([0, 4.4, 0], 0.26, 0.5, 4); M.pop(); K.top(5); } }
        if (s >= 4 && !S.aksum) { M.push().translate(-w / 2 + 2.6, 0, -d / 2 + 2.6); M.color = toC(S.base); M.cone([0, 0, 0], 2.2, 4.6, 4); M.pop(); }
        break;
      }
      case 'roman': {
        // 神殿：高台基、前廊列柱、山花
        if (s === 0) { M.color = toC(S.base); M.box([0, 0.5, 0], [1.6, 1, 1.2], sh(S.base, 1.1), 'tfkrl'); M.box([0, 1.1, 0], [1.9, 0.2, 1.5], null, 'tbfkrl'); burner(0, 2); break; }
        const cw = Math.min(w - 3, 4.6 + s * 0.7), cd = Math.min(d - 5, 5 + s * 0.8), pod = 0.8 + s * 0.15, hh = 3.2 + s * 0.3, zc = -d / 2 + cd / 2 + 1.2;
        M.color = toC(S.base); M.box([0, pod / 2, zc + 1], [cw + 1, pod, cd + 3], sh(S.base, 1.1), 'tfkrl');
        for (let i = 0; i < 3; i++) M.box([0, pod * (0.17 + i * 0.33), zc + cd / 2 + 2.6 + (2 - i) * 0.4], [cw * 0.8, pod / 3, 0.42], sh(S.base, 1.1), 'tfrl');
        M.jitterAll = true; M.color = toC(S.wall); M.box([0, pod + hh / 2, zc], [cw, hh, cd], null, 'fkrl'); M.jitterAll = false;
        doorway(M, S, 0, pod, zc + cd / 2, 1.4, 2.4, {});
        colRow(M, -cw / 2 + 0.2, cw / 2 - 0.2, zc + cd / 2 + 2, Math.max(4, Math.round(cw / 1.5)), pod, pod + hh, 0.26, S.accent, 'classical');
        if (s >= 3) { M.push().rotate(0, 90, 0); for (const sz of [-1, 1]) colRow(M, -(zc + cd / 2 + 0.6), -(zc - cd / 2 + 0.4), sz * (cw / 2 + 0.55), 4, pod, pod + hh, 0.24, S.accent, 'classical'); M.pop(); M.color = toC(S.base); M.box([0, pod / 2, zc + 1], [cw + 2.4, pod, cd + 3], sh(S.base, 1.1), 'tfkrl'); }
        M.color = toC(S.accent); M.box([0, pod + hh + 0.2, zc + 1], [cw + (s >= 3 ? 1.6 : 0.5), 0.4, cd + 2.6], null, 'tbfkrl');
        M.push().translate(0, 0, zc + 1).rotate(0, 90, 0);
        const rf = PP.hanRoof(M, { style: 'gable', w: cd + 2.6, d: cw + (s >= 3 ? 1.6 : 0.5), y: pod + hh + 0.4, over: 0.25, lift: 0, rise: cw * 0.2, sag: 0.02, detail: 'low', palette: TERRA, fascia: toC(S.accent), soffit: false, ornaments: false, gableColor: toC(S.accent) });
        M.pop();
        K.top(rf.ridgeY);
        if (s >= 4) { M.color = H('#d8a838'); M.cone([0, rf.ridgeY, zc + cd / 2 + 2.2], 0.25, 0.8, 5); }
        burner(0, d / 2 - 1.2);
        break;
      }
      case 'north': {
        // 圣林：立石、石环、巨石牌坊；林中祠
        const n = pick([1, 5, 8, 10, 12], s), r = Math.min(m / 2 - 1.2, 2 + s * 0.6);
        if (s === 0) menhir(M, 0, 0, 2.4, 0.9, '#8a8880', 10);
        else for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + 0.2; menhir(M, Math.cos(a) * r, Math.sin(a) * r, 1.6 + (i * 7 % 5) * 0.2 + s * 0.2, 0.7, i % 2 ? '#8a8880' : '#96948a', -a / D2R + 90); }
        K.top(2.6 + s * 0.2);
        if (s >= 4) for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + 0.5, x = Math.cos(a) * r * 0.5, z = Math.sin(a) * r * 0.5; M.push().translate(x, 0, z).rotate(0, -a / D2R + 90, 0); M.color = H('#8a8880'); for (const sx of [-1, 1]) M.box([sx * 0.9, 1.7, 0], [0.7, 3.4, 0.6], null, 'fkrl'); M.box([0, 3.65, 0], [2.8, 0.5, 0.7], H('#9a988e'), 'tbfkrl'); M.pop(); K.top(4); }
        if (s >= 3) K.hall({ x: -w / 2 + 2.2, z: -d / 2 + 2, w: 3, d: 2.6, h: 1.8, roof: 'thatch', win: 0, sideWin: 0 });
        if (s >= 1) burner(0, 0);
        break;
      }
      case 'nanhai': default: {
        // 神树 / 神祠 → 砖塔 → 金塔
        if (s <= 1) { K.hall({ x: 0, z: 0, w: 3 + s, d: 2.6, h: 1.8, stilt: 1.0, roof: 'saddle', win: 0, sideWin: 0 }); burner(1.8, d / 2 - 1.4); break; }
        const tw = Math.min(m * 0.42, 3 + s * 0.5);
        M.color = toC(S.base); M.box([0, 0.4, 0], [tw + 3, 0.8, tw + 3], sh(S.base, 1.1), 'tfkrl');
        K.top(stepTower(M, S, 0, 0, tw, s + 1, s >= 4 ? '#d8a838' : (S.brick || '#b0623e'), { y: 0.8, trim: '#e8dcc4' }));
        if (s >= 3) for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.top(stepTower(M, S, sx * (tw / 2 + 1.6), sz * (tw / 2 + 1.6), tw * 0.36, 3, S.brick || '#b0623e', { y: 0, trim: '#e8dcc4' }));
        burner(0, d / 2 - 1.2);
      }
    }
    if (s >= 2) K.flag(-w / 2 + 0.8, d / 2 - 0.8, 4.2, { tall: true, len: 2.4, fh: 0.6, color: f === 'hua' ? '#d8a838' : S.accent });
    return K.out();
  };
  // ---- 酒肆 ----
  REC.tavern = K => {
    const { M, S, w, d, s } = K;
    pave(M, -w / 2, -d / 2, w / 2, d / 2, S.pave);
    const hw = Math.min(w - 1.2, 3.8 + s * 0.3), hd = Math.min(d - 2, 3 + s * 0.15);
    K.hall({ x: 0, z: -d / 2 + hd / 2 + 0.5, w: hw, d: hd, h: 2.6, roof: s === 0 ? S.humble : null, style: 'gable', door: 'wide', doorOpen: true, win: 1, upper: s >= 2 ? { h: 2 } : null });
    // 酒旗
    K.flag(-hw / 2 + 0.2, d / 2 - 1.3, 4 + s * 0.2, { color: '#3e6a9a', tall: true, len: 2, fh: 0.6 });
    K.prop('jar', hw / 2 - 0.5, d / 2 - 1.6, 0, 1.3);
    if (s >= 1) { K.prop('jar', hw / 2 - 1.3, d / 2 - 1.3, 30, 1.1); K.lantern(0.9, 2.2, -d / 2 + hd + 0.9, 0.22); }
    if (s >= 2) { M.color = H('#9a7050'); M.box([-0.6, 0.45, d / 2 - 1.2], [1.2, 0.08, 0.8], null, 'tbfkrl'); M.box([-0.6, 0.22, d / 2 - 1.2], [0.2, 0.44, 0.2], null, 'fkrl'); }
    if (s >= 3) { K.lantern(-0.9, 2.2, -d / 2 + hd + 0.9, 0.22); for (const sx of [-1, 1]) K.lantern(sx * (hw / 2 - 0.2), 4.6, -d / 2 + hd * 0.85 + 0.5, 0.2); }
    if (s >= 4) { K.prop('barrel', -hw / 2 + 0.4, d / 2 - 0.7, 0, 1.2); K.flag(hw / 2 - 0.1, d / 2 - 1.2, 4.6, { color: '#b8452f', tall: true, len: 2.2, fh: 0.6 }); }
    return K.out();
  };
  // ---- 府库 ----
  REC.treasury = K => {
    const { M, S, w, d, s } = K, f = S.family;
    pave(M, -w / 2, -d / 2, w / 2, d / 2, S.pave);
    const hw = Math.min(w - 1.6, 4.4 + s * 0.5), hd = Math.min(d - 1.8, 3.4 + s * 0.2);
    if (s >= 2 && f !== 'steppe') yardWall(M, S, w - 0.3, d - 0.3, 2.0, { gap: 2.4 });
    K.hall({ x: 0, z: -d / 2 + hd / 2 + 0.6, w: hw, d: hd, h: 2.6 + s * 0.15, plinth: 0.8, wall: f === 'steppe' ? null : mix(S.wall, S.base, 0.5), win: 0, sideWin: 0, door: 'wide', noFrame: true, stilt: 0, band: '#d8a838', grand: s >= 3, upper: s >= 3 && f !== 'steppe' ? { h: 1.8 } : null, batter: f === 'steppe' ? 0 : 0.03 });
    if (s >= 1) { K.prop('crate', hw / 2 - 0.2, d / 2 - 1.1, 12, 1.2); }
    if (s >= 2) { M.color = H('#6e4b36'); M.box([-hw / 2 + 0.4, 0.3, d / 2 - 1.2], [0.9, 0.6, 0.6], H('#d8a838'), 'tfkrl'); }
    if (s >= 4) { M.color = H('#d8a838'); M.box([0, 0.8 + 2.7, -d / 2 + hd + 0.66], [1.4, 0.4, 0.06], null, 'tbfrl'); for (const sx of [-1, 1]) K.lantern(sx * 1.6, 2.4, -d / 2 + hd + 1.0, 0.2); }
    return K.out();
  };
  // ---- 港 / 渡 ----
  /** 泊着的小船（便宜）。 */
  function mooredBoat(M, x, z, yaw, len, col, mast) {
    M.push().translate(x, -0.25, z).rotate(0, yaw, 0);
    const c = toC(col || '#7a5a3e'), hw = len * 0.16;
    M.color = c;
    M.quad([-len / 2, 0.75, 0], [-len * 0.3, 0.6, hw], [len * 0.3, 0.6, hw], [len / 2, 0.8, 0], [0, 0.2, 1]);
    M.quad([-len / 2, 0.75, 0], [len / 2, 0.8, 0], [len * 0.3, 0.6, -hw], [-len * 0.3, 0.6, -hw], [0, 0.2, -1]);
    M.quad([-len * 0.3, 0.6, hw], [-len * 0.26, 0.1, hw * 0.6], [len * 0.26, 0.1, hw * 0.6], [len * 0.3, 0.6, hw], [0, -0.3, 1], sh(c, 0.85));
    M.quad([-len * 0.3, 0.6, -hw], [len * 0.3, 0.6, -hw], [len * 0.26, 0.1, -hw * 0.6], [-len * 0.26, 0.1, -hw * 0.6], [0, -0.3, -1], sh(c, 0.85));
    M.triangleFacing([-len / 2, 0.75, 0], [-len * 0.3, 0.6, hw], [-len * 0.26, 0.1, hw * 0.6], [-1, 0, 0.5], sh(c, 0.8)); M.triangleFacing([-len / 2, 0.75, 0], [-len * 0.3, 0.6, -hw], [-len * 0.26, 0.1, -hw * 0.6], [-1, 0, -0.5], sh(c, 0.8));
    M.triangleFacing([len / 2, 0.8, 0], [len * 0.3, 0.6, hw], [len * 0.26, 0.1, hw * 0.6], [1, 0, 0.5], sh(c, 0.8)); M.triangleFacing([len / 2, 0.8, 0], [len * 0.3, 0.6, -hw], [len * 0.26, 0.1, -hw * 0.6], [1, 0, -0.5], sh(c, 0.8));
    M.color = sh(c, 1.2); M.quad([-len * 0.3, 0.45, hw * 0.9], [len * 0.3, 0.45, hw * 0.9], [len * 0.3, 0.45, -hw * 0.9], [-len * 0.3, 0.45, -hw * 0.9], [0, 1, 0]);
    if (mast) { M.color = H('#5a4230'); M.box([0, mast / 2 + 0.4, 0], [0.12, mast, 0.12], null, 'fkrl'); M.color = H('#e0d4b8'); M.box([0, mast * 0.62 + 0.4, 0.02], [len * 0.42, mast * 0.5, 0.05], null, 'fk'); M.color = H('#5a4230'); M.box([0, mast * 0.88 + 0.4, 0], [len * 0.46, 0.08, 0.08], null, 'tbfk'); }
    M.pop();
  }
  REC.harbour = K => {
    const { M, S, w, d, s } = K, f = S.family, wood = '#7a5e44';
    // 地块：z = +d/2 朝城；岸线在 z = +4（城外 70 m 处）；z 更小的一侧是水
    const shore = d / 2 - 1, np = pick([1, 1, 2, 3, 3], s), pl = pick([6, 9, 10, 12, 13], s);
    if (s >= 4) { M.color = toC(S.base); M.box([0, 0.1, shore - 0.8], [w, 0.9, 2.2], sh(S.base, 1.1), 'tfkrl'); }
    for (let i = 0; i < np; i++) {
      const x = np === 1 ? 0 : lerp(-w / 2 + 5, w / 2 - 5, i / (np - 1));
      M.color = toC(wood); M.box([x, 0.42, shore - pl / 2], [2.2, 0.16, pl], sh(wood, 1.15), 'tbfkrl');
      for (let j = 0; j <= Math.round(pl / 3); j++) for (const sx of [-1, 1]) M.box([x + sx * 1.0, -0.2, shore - j * 3 - 0.3], [0.22, 1.6, 0.22], null, 'tfkrl');
      mooredBoat(M, x + 2.4, shore - pl * 0.6, 90 + (i % 2 ? 6 : -5), 5.5 + (i % 2), i % 2 ? '#8a6a4a' : '#7a5a3e', s >= 2 && i % 2 === 0 ? 4.2 : 0);
      if (s >= 3) mooredBoat(M, x - 2.4, shore - pl * 0.35, 90, 4.6, '#6a5238', 0);
    }
    K.top(1);
    // 岸上：货栈、货堆、吊杆
    if (s >= 1) K.hall({ x: -w / 2 + 5, z: shore + 3.2, w: 5, d: 3, h: 2.5, win: 0, sideWin: 0, door: 'wide', style: 'gable', roof: S.roof === 'dome' ? 'flat' : null, stilt: 0, box: true });
    if (s >= 3) K.hall({ x: w / 2 - 5, z: shore + 3.2, w: 6, d: 3.2, h: 2.7, win: 1, sideWin: 0, door: 'wide', style: 'gable', roof: S.roof === 'dome' ? 'flat' : null, stilt: 0, box: true });
    K.prop('crate', 1.6, shore + 1.2, 20, 1.3); K.prop('barrel', 2.8, shore + 1.0, 0, 1.2);
    if (s >= 2) { K.prop('sacks', -1.4, shore + 1.3, 60, 1.3); M.color = toC(wood); M.box([0.2, 1.8, shore - 0.2], [0.2, 3.6, 0.2], null, 'fkrl'); M.beam([0.2, 3.4, shore - 0.2], [0.2, 4.4, shore - 3], 0.14, 0.14, [1, 0, 0]); M.color = H('#3a3028'); M.box([0.2, 3.5, shore - 3], [0.04, 1.6, 0.04], null, 'fkrl'); K.top(4.4); }
    if (s >= 3) { const t = f === 'hua' || f === 'han3' ? tower(M, S, { x: w / 2 - 1.6, z: shore + 0.4, w: 2, levels: 2, lh: 2.6, base: 1 }) : tower(M, S, { x: w / 2 - 1.6, z: shore + 0.4, w: 2.2, levels: s >= 4 ? 3 : 2, lh: 2.8, taper: 0.1, roof: S.roof === 'han' ? 'han' : 'flat', win: false, base: 1 }); K.top(t.topY); M.color = H('#ffb040'); M.emission = 1; M.box([w / 2 - 1.6, t.topY + 0.3, shore + 0.4], [0.5, 0.5, 0.5], null, 'tfkrl'); M.emission = 0; K.lamp(w / 2 - 1.6, t.topY + 0.6, shore + 0.4); }
    K.lantern(-0.9, 1.6, shore + 0.2, 0.22); M.color = H('#4a3428'); M.box([-0.9, 0.8, shore + 0.2], [0.1, 1.6, 0.1], null, 'fkrl');
    if (s >= 2) K.flag(-w / 2 + 1.2, shore + 0.6, 4.6, { tri: true, len: 1.8, fh: 1 });
    return K.out();
  };

  // ====================================================================== 城墙与城门 ==
  const WALL_H = [2.4, 3.6, 5, 6, 7], WALL_T = [1.6, 2.4, 3, 3.6, 4], PAL_H = [2.6, 3.2, 3.8, 4.4, 5];
  /** 一段夯土 / 砖 / 石墙：沿本地 X，+Z 朝外；收分、分层分块着色、顶面、垛口。 */
  function wallPiece(M, L, h, t, cw, s, o) {
    o = o || {};
    const c = toC(cw.c), c2 = toC(cw.c2 || cw.c), bat = cw.kind === 'stone' ? 0.04 : 0.1, zo0 = t / 2 + h * bat, zo1 = t / 2, zi = -t / 2;
    const bands = h > 4.5 ? 3 : 2, nseg = Math.max(1, Math.round(L / (cw.kind === 'stone' || cw.kind === 'brick' ? 4 : 7)));
    const kj = M.jitterAll; M.jitterAll = true;
    for (let k = 0; k < bands; k++) {
      const y0 = h * k / bands, y1 = h * (k + 1) / bands, a0 = lerp(zo0, zo1, k / bands), a1 = lerp(zo0, zo1, (k + 1) / bands);
      const top = k === bands - 1 && cw.brick && s >= 4;
      for (let i = 0; i < nseg; i++) {
        const off = (k % 2) * 0.5 / nseg, x0 = lerp(-L / 2, L / 2, clamp(i / nseg - off, 0, 1)), x1 = lerp(-L / 2, L / 2, clamp((i + 1) / nseg - off + (i === nseg - 1 ? off : 0), 0, 1));
        M.quad([x0, y0, a0], [x1, y0, a0], [x1, y1, a1], [x0, y1, a1], [0, 0.2, 1], sh(top ? toC(cw.brick) : ((i + k) % 2 ? c : c2), (k === 0 ? 0.92 : 1) + 0.05 * ((i * 7 + k * 3) % 3 - 1)));
      }
      M.quad([-L / 2, y0, zi], [L / 2, y0, zi], [L / 2, y1, zi], [-L / 2, y1, zi], [0, 0, -1], sh(k % 2 ? c : c2, 0.9));
    }
    M.jitterAll = kj;
    M.color = sh(c, 1.08); M.quad([-L / 2, h, zi], [-L / 2, h, zo1], [L / 2, h, zo1], [L / 2, h, zi], [0, 1, 0]);
    if (cw.kind === 'mud' || cw.kind === 'mudbrick') { M.color = sh(c, 1.04); M.box([0, h + 0.18, zo1 - 0.3], [L, 0.36, 0.6], null, 'tfk'); }
    if (s >= 2 && !o.noMerlons) {
      const n = Math.max(1, Math.round(L / 3)), mc = cw.brick && s >= 4 ? toC(cw.brick) : c;
      for (let i = 0; i < n; i++) { M.color = sh(mc, 0.98 + 0.06 * (i % 2)); M.box([-L / 2 + L * (i + 0.5) / n, h + (cw.kind === 'mud' || cw.kind === 'mudbrick' ? 0.66 : 0.4), zo1 - 0.3], [L / n * 0.56, 0.8, 0.6], null, 'tfkrl'); }
      M.color = sh(c, 0.96); M.box([0, h + 0.25, zi + 0.2], [L, 0.5, 0.4], null, 'tfk');
    }
  }
  /** 一段木栅：竖木板 + 尖顶；bank = 下面的土垒高度。 */
  function palisadePiece(M, L, h, cw, bankH, grass) {
    const c = toC(cw.c), c2 = toC(cw.c2 || cw.c), n = Math.max(1, Math.round(L / 1.7));
    if (bankH > 0) {
      const g = toC(grass), bw = bankH * 1.6 + 1.2;
      M.quad([-L / 2, 0, bw], [L / 2, 0, bw], [L / 2, bankH, 0.8], [-L / 2, bankH, 0.8], [0, 0.6, 1], sh(g, 0.92));
      M.quad([-L / 2, 0, -bw], [L / 2, 0, -bw], [L / 2, bankH, -0.8], [-L / 2, bankH, -0.8], [0, 0.6, -1], sh(g, 0.86));
      M.quad([-L / 2, bankH, -0.8], [-L / 2, bankH, 0.8], [L / 2, bankH, 0.8], [L / 2, bankH, -0.8], [0, 1, 0], sh(g, 1.02));
    }
    for (let i = 0; i < n; i++) {
      const x0 = -L / 2 + L * i / n, x1 = -L / 2 + L * (i + 1) / n, xm = (x0 + x1) / 2, col = sh(i % 2 ? c : c2, 0.94 + 0.1 * ((i * 5) % 3) / 2), hh = h + ((i * 7) % 3) * 0.12;
      for (const f of [1, -1]) {
        M.quad([x0, bankH, f * 0.14], [x1, bankH, f * 0.14], [x1, bankH + hh, f * 0.14], [x0, bankH + hh, f * 0.14], [0, 0, f], f > 0 ? col : sh(col, 0.85));
        M.triangleFacing([x0, bankH + hh, f * 0.14], [x1, bankH + hh, f * 0.14], [xm, bankH + hh + 0.5, 0], [0, 0.3, f], sh(col, 1.08));
      }
    }
    M.color = sh(c, 0.7); M.box([0, bankH + h * 0.62, 0.17], [L, 0.16, 0.06], null, 'tbf');
  }
  /** 草原的篷车（车阵的一节）。 */
  function wagon(M, S, cover) {
    const wood = toC(S.cwall.c), felt = toC(cover || S.cwall.c2 || '#e0d4b8');
    M.color = wood; M.box([0, 1.0, 0], [3.4, 0.9, 1.5], sh(wood, 1.15), 'tbfkrl');
    M.box([2.4, 0.85, 0], [1.6, 0.1, 0.12], null, 'tbfk');
    M.color = sh(wood, 0.7);
    for (const sz of [-1, 1]) { M.push().translate(0, 0.72, sz * 0.86).rotate(sz * 90, 0, 0); M.cylinder([0, -0.02, 0], 0.72, 0.72, 0.1, 7, false, false, true); M.pop(); }
    M.color = felt;
    for (let i = 0; i < 4; i++) { const a0 = i / 4 * Math.PI, a1 = (i + 1) / 4 * Math.PI; M.quad([-1.6, 1.45 + Math.sin(a0) * 0.95, Math.cos(a0) * 0.75], [1.6, 1.45 + Math.sin(a0) * 0.95, Math.cos(a0) * 0.75], [1.6, 1.45 + Math.sin(a1) * 0.95, Math.cos(a1) * 0.75], [-1.6, 1.45 + Math.sin(a1) * 0.95, Math.cos(a1) * 0.75], [0, Math.sin((a0 + a1) / 2), Math.cos((a0 + a1) / 2)], sh(felt, 0.92 + 0.1 * Math.sin((a0 + a1) / 2))); }
    for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) { const a0 = i / 4 * Math.PI, a1 = (i + 1) / 4 * Math.PI; M.triangleFacing([sx * 1.6, 1.45, 0], [sx * 1.6, 1.45 + Math.sin(a0) * 0.95, Math.cos(a0) * 0.75], [sx * 1.6, 1.45 + Math.sin(a1) * 0.95, Math.cos(a1) * 0.75], [sx, 0, 0], sh(felt, 0.8)); }
  }
  /** 城门：画在本地（X 沿墙，+Z 朝外）。o: { gw, h, thick, s, primary } */
  function gateHouse(K, o) {
    const { M, S } = K, f = S.family, cw = S.cwall, s = o.s, gw = o.gw, h = o.h, t = o.thick + 1.2;
    if (cw.kind === 'wagon') {
      // 车阵的门：两根高纛 + 横木；高阶加望台
      for (const sx of [-1, 1]) { M.color = H('#5a4230'); M.box([sx * gw * 0.42, 2.6 + s * 0.3, 0], [0.24, 5.2 + s * 0.6, 0.24], null, 'fkrl'); M.color = H('#2a2422'); M.cone([sx * gw * 0.42, 4.6 + s * 0.6, 0], 0.3, -1.0, 6); M.color = H('#d8a838'); M.cone([sx * gw * 0.42, 5.2 + s * 0.6, 0], 0.12, 0.5, 4); }
      if (s >= 1) { M.color = H('#5a4230'); M.box([0, 4.2 + s * 0.3, 0], [gw * 0.84 + 0.8, 0.22, 0.22], null, 'tbfkrl'); }
      if (s >= 3) for (const sx of [-1, 1]) K.top(watchPlatform(M, S, { x: sx * (gw * 0.42 + 2.2), z: -1.5, h: 4.5 + s * 0.4, w: 2.2, roof: 'thatch' }).topY);
      K.top(5.6 + s * 0.6);
      if (s >= 2) for (const sx of [-1, 1]) flag(M, sx * (gw * 0.42 + 0.9), 0, 0.6, 5.5, K.color, { len: 1.8, fh: 1.1 });
      return;
    }
    if (cw.kind === 'palisade') {
      // 木门：两根大柱 + 门楣 + 两扇门；高阶在门上架望台
      const gh = h + 0.6, bank = o.bank || 0;
      M.color = toC(cw.c2); for (const sx of [-1, 1]) M.box([sx * gw * 0.3, (gh + 1) / 2, 0], [0.5, gh + 1, 0.5], null, 'tfkrl');
      M.box([0, gh + 0.6, 0], [gw * 0.6 + 1.2, 0.4, 0.5], null, 'tbfkrl');
      M.color = sh(cw.c, 0.85); for (const sx of [-1, 1]) M.box([sx * gw * 0.15, gh * 0.48, 0.1], [gw * 0.28, gh * 0.94, 0.12], null, 'fk');
      for (const sx of [-1, 1]) { M.push().translate(sx * (gw * 0.3 + (gw * 0.2) / 2 + 0.25), 0, 0); palisadePiece(M, gw * 0.2, h, cw, bank, S.ground); M.pop(); }
      K.top(gh + 1);
      if (s >= 2) K.top(watchPlatform(M, S, { x: 0, z: -0.2, y: 0, h: gh + 1.0, w: Math.min(3.2, gw * 0.5), roof: S.humble }).topY);
      if (s >= 3) for (const sx of [-1, 1]) K.top(watchPlatform(M, S, { x: sx * (gw * 0.5 + 1.2), z: -1.2, h: h + 1.5 + s * 0.3, w: 2.2, roof: S.humble }).topY);
      if (s >= 1) for (const sx of [-1, 1]) K.lantern(sx * (gw * 0.3 + 0.1), 2.6, 0.6, 0.24);
      if (s >= 2) flag(M, gw * 0.3 + 0.6, 0, 0.8, gh + 3, K.color, { len: 1.8, fh: 1.1 });
      return;
    }
    if (s === 0) {
      // 草创：土垣上的一个缺口，两根木柱加一道门楣
      M.color = H('#6a4e36'); for (const sx of [-1, 1]) M.box([sx * 2, 1.9, 0], [0.4, 3.8, 0.4], null, 'tfkrl');
      M.box([0, 3.7, 0], [5.4, 0.36, 0.5], null, 'tbfkrl');
      roofOn(M, S, { kind: S.humble === 'cone' ? 'thatch' : S.humble === 'felt' ? 'flat' : S.humble, w: 5, d: 1.2, y: 3.9, style: 'gable', rise: 0.9 });
      for (const sx of [-1, 1]) { M.push().translate(sx * (2.2 + (gw / 2 - 2.2) / 2), 0, 0); wallPiece(M, gw / 2 - 2.2, h, o.thick, cw, 0); M.pop(); }
      K.top(5);
      return;
    }
    const gh = h + (s >= 2 ? 1.2 : 0.5), c = toC(cw.c), bat = 0.06;
    // 门台
    M.jitterAll = true; M.color = cw.brick && s >= 3 ? toC(cw.brick) : c;
    M.push(); M.taperedBox([0, 0, 0], [gw, gh, t], bat * gh / (gw / 2) * 0.5, bat * gh / (t / 2)); M.pop();
    M.jitterAll = false;
    const aw = Math.min(4.2, gw * 0.42), ah = Math.min(gh - 1.6, 3.6), zf = t / 2 - bat * (ah + aw / 2) * 0.5;
    const arch = f !== 'hua' || s >= 3;
    for (const r of [0, 180]) { M.push().rotate(0, r, 0); doorway(M, S, 0, 0, zf + 0.02, aw, arch ? ah - aw / 2 + 0.4 : ah, { arch, open: r === 180, color: S.door, frame: arch ? sh(c, 0.8) : S.trim }); M.pop(); }
    if (s >= 2) { M.color = sh(c, 1.02); const n = Math.max(3, Math.round(gw / 2.6)); for (let i = 0; i < n; i++) for (const sz of [-1, 1]) M.box([lerp(-gw / 2 + 0.9, gw / 2 - 0.9, i / (n - 1)), gh + 0.4, sz * (t / 2 - bat * gh - 0.3)], [1.2, 0.8, 0.5], null, 'tfkrl'); }
    K.top(gh + 0.8);
    // 门楼
    const tw = gw - 2.6, td = t - 1.6;
    if (f === 'hua' || f === 'han3') {
      const r = hall(M, S, { x: 0, y: gh, z: 0, w: s >= 2 ? tw : tw * 0.7, d: s >= 2 ? td : td * 0.8, h: s >= 2 ? 3 : 2.2, plinth: 0.2, door: s >= 2 ? 'wide' : true, win: s >= 2 ? 2 : 0, sideWin: 0, style: s >= 2 ? 'xieshan' : 'hip', detail: s >= 4 && o.primary ? 'mid' : 'low', upper: s >= 3 ? { h: 2.2, style: 'xieshan' } : null });
      K.top(r.topY);
    } else if (f === 'roman') {
      for (const sx of [-1, 1]) { const tt = tower(M, S, { x: sx * (gw / 2 - 1.2), y: 0, z: t / 2 - 0.6, w: 3, levels: 1, lh: gh + 2.6 + s * 0.4, roof: s >= 3 ? 'terra' : 'flat', crenel: 1, win: true }); K.top(tt.topY); }
      if (s >= 2) { const r = hall(M, S, { x: 0, y: gh, z: -0.3, w: tw - 2, d: td, h: 2.4, plinth: 0, door: false, win: 2, sideWin: 0, roof: 'terra', style: 'hip' }); K.top(r.topY); }
    } else {
      if (s >= 2) { const r = hall(M, S, { x: 0, y: gh, z: 0, w: tw * 0.8, d: td * 0.9, h: 2.6, plinth: 0, door: false, win: 2, sideWin: 0, batter: 0, stilt: 0, roof: S.roof === 'saddle' ? 'thatch' : S.roof === 'felt' ? 'flat' : null, crenel: S.crenel || 1, parapet: 0.5, domeR: Math.min(tw, td) * 0.3 }); K.top(r.topY); }
      if (s >= 3) for (const sx of [-1, 1]) { const tt = tower(M, S, { x: sx * (gw / 2 + 0.6), y: 0, z: t / 2 - 0.4, w: 3.2, levels: 1, lh: gh + 2.2, taper: 0.1, roof: f === 'persia' && s >= 4 ? 'dome' : 'flat', crenel: S.crenel || 1, win: false }); K.top(tt.topY); }
    }
    // 灯、旗
    for (const sx of [-1, 1]) K.lantern(sx * (aw / 2 + 0.9), Math.min(gh - 0.6, 3.6), zf + 0.5, 0.26);
    if (s >= 4 && o.primary) for (const sx of [-1, 1]) K.lantern(sx * (aw / 2 + 2.4), Math.min(gh - 0.6, 3.6), zf + 0.5, 0.24);
    if (s >= 2) for (const sx of [-1, 1]) { flag(M, sx * (gw / 2 - 0.5), gh, t / 2 - 0.9, 3.4, K.color, { len: 1.6, fh: 1.0 }); K.top(gh + 3.8); }
  }
  /** 护城河 / 环壕最远伸到墙心线外多少米（按第五阶算；没有 = 0）：城外的田要让开这一圈。 */
  function moatReach(S, W) {
    const cw = S.cwall, pal = cw.kind === 'palisade', wag = cw.kind === 'wagon', canal = W.shape === 'canal';
    if (!(cw.moat || S.family === 'hua' || W.shape === 'moat' || canal)) return 0;
    const t = pal || wag ? 0.6 : WALL_T[4], bankH = (cw.bank || W.shape === 'hill') ? (pal ? 2.4 : 1.6) : 0, moat = canal ? 5 : 4.5;
    return (pal ? 2.5 + bankH * 1.6 : t / 2 + 3 + bankH * 1.8) + (canal ? 1 : 0) + moat + 0.6;
  }
  /**
   * 整圈城墙。W = 布局的 walls（地块坐标：x 向东、z 向北）；输出的几何体已在场景坐标（x, y, −z）。
   * 返回 { geo, lamps, h, tris, segs: [{ x, z, yaw, len, h, t }], gates: [{ x, z, yaw, w, h, t }] }（拾取用）。
   */
  function walls(S, W, stage, opts) {
    opts = opts || {};
    const s = clamp(stage | 0, 0, 4), K = makeK(S, 0, 0, s, opts, 'walls'), M = K.M, cw = S.cwall, f = S.family;
    const rx = W.rx, rz = W.rz, rect = W.shape === 'square' || W.shape === 'grid' || W.shape === 'canal';
    const pal = cw.kind === 'palisade', wag = cw.kind === 'wagon';
    const h = pal ? PAL_H[s] : wag ? 2.4 : WALL_H[s], t = pal || wag ? 0.6 : WALL_T[s];
    const bankH = (cw.bank || W.shape === 'hill') ? (pal ? 1.2 + s * 0.3 : 0.8 + s * 0.2) : 0;
    const moat = (cw.moat && s >= 1) || (f === 'hua' && s >= 4) || W.shape === 'moat' || W.shape === 'canal' ? (W.shape === 'canal' ? 5 : 3 + (s >= 3 ? 1.5 : 0)) : 0;
    // 周线：t ∈ [0, 1) → [x, z]（场景坐标），逆时针（南边向东走）
    let per, Pt;
    if (rect) {
      per = 4 * (rx + rz);
      const c = [[-rx, rz], [rx, rz], [rx, -rz], [-rx, -rz]], len = [2 * rx, 2 * rz, 2 * rx, 2 * rz];
      Pt = tt => { let dd = (((tt % 1) + 1) % 1) * per; for (let i = 0; i < 4; i++) { if (dd <= len[i] || i === 3) { const a = c[i], b = c[(i + 1) % 4], k = Math.min(1, dd / len[i]); return [lerp(a[0], b[0], k), lerp(a[1], b[1], k)]; } dd -= len[i]; } return c[0]; };
    } else {
      per = Math.PI * (3 * (rx + rz) - Math.sqrt((3 * rx + rz) * (rx + 3 * rz)));
      Pt = tt => { const a = tt * Math.PI * 2; return [rx * Math.sin(a), rz * Math.cos(a)]; };       // t = 0 在正南（z = +rz），向东走
    }
    const frame = tt => { const a = Pt(tt - 0.002), b = Pt(tt + 0.002), p = Pt(tt); let yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]); const oz = [Math.sin(yaw), Math.cos(yaw)]; if (oz[0] * p[0] + oz[1] * p[1] < 0) yaw += Math.PI; return { p, yaw }; };
    // 城门在周线上的位置
    const gw = pal ? 7 : wag ? 8 : clamp(7 + s * 0.8, 7, 10.5);
    const gates = (W.gates || []).map((g, gi) => {
      let best = 0, bd = 1e9;
      for (let i = 0; i < 720; i++) { const p = Pt(i / 720), dd = (p[0] - g.x) * (p[0] - g.x) + (p[1] + g.z) * (p[1] + g.z); if (dd < bd) { bd = dd; best = i / 720; } }
      return { t: best, half: (gw / 2 + 0.2) / per, primary: gi === 0, side: g.side };
    });
    const inGate = tt => gates.some(g => { let dd = Math.abs(tt - g.t); dd = Math.min(dd, 1 - dd); return dd < g.half - 1e-6; });
    // 分段点：角 / 等分 + 城门两侧
    let brk = [];
    if (rect) { let acc = 0; for (const L of [2 * rx, 2 * rz, 2 * rx, 2 * rz]) { const n = Math.max(1, Math.round(L / 30)); for (let i = 0; i < n; i++) brk.push((acc + L * i / n) / per); acc += L; } }
    else { const n = wag ? Math.round(per / 6.2) : pal ? 30 : 28; for (let i = 0; i < n; i++) brk.push(i / n); }
    for (const g of gates) { brk = brk.filter(b => { let dd = Math.abs(b - g.t); dd = Math.min(dd, 1 - dd); return dd > g.half + 0.4 / per; }); brk.push((((g.t - g.half) % 1) + 1) % 1, (g.t + g.half) % 1); }
    brk.sort((a, b) => a - b);
    const segs = [], gateInfo = [];
    const corners = rect ? [0, 2 * rx / per, (2 * rx + 2 * rz) / per, (4 * rx + 2 * rz) / per] : [];
    for (let i = 0; i < brk.length; i++) {
      const ta = brk[i], tb = i === brk.length - 1 ? brk[0] + 1 : brk[i + 1], tm = (ta + tb) / 2;
      if (tb - ta < 1e-5 || inGate(tm % 1)) continue;
      const a = Pt(ta), b = Pt(tb), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.3) continue;
      let yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]);
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      if (Math.sin(yaw) * mx + Math.cos(yaw) * mz < 0) yaw += Math.PI;
      M.push().translate(mx, 0, mz).rotate(0, yaw / D2R, 0);
      if (wag) {
        // 车阵：一节一辆车；草创时稀疏
        if (s >= 1 || i % 3 === 0) wagon(M, S, (i % 5 === 0 && s >= 2) ? mix(S.cwall.c2, K.color, 0.3) : null);
        if (s >= 2 && i % 2 === 0) { M.color = H('#6a4e36'); M.beam([-0.6, 0, 1.6], [0.6, 1.3, 2.6], 0.1, 0.1, [1, 0, 0]); M.beam([0.6, 0, 1.6], [-0.6, 1.3, 2.6], 0.1, 0.1, [1, 0, 0]); }
        if (s >= 3) { M.translate(0, 0, -2.2); palisadePiece(M, L + 0.3, 2.2 + (s - 3) * 0.6, { c: '#8a6a46', c2: '#7a5c3c' }, s >= 4 ? 1.0 : 0, S.ground); }
      } else if (pal) palisadePiece(M, L + 0.15, h, cw, bankH, S.ground);
      else {
        if (bankH > 0) { const g = toC(S.ground), bw = bankH * 1.8 + t / 2 + 1; M.quad([-L / 2, 0, bw], [L / 2, 0, bw], [L / 2, bankH, t / 2 + 0.3], [-L / 2, bankH, t / 2 + 0.3], [0, 0.6, 1], sh(g, 0.9)); M.translate(0, bankH - 0.05, 0); }
        wallPiece(M, L + 0.1, h, t, cw, s);
      }
      M.pop();
      segs.push({ x: mx, z: mz, yaw, len: L, h: h + bankH + 1, t: Math.max(t, 1.5) });
      // 护城河 / 环壕
      if (moat > 0) {
        const off = (pal ? 2.5 + bankH * 1.6 : t / 2 + 3 + bankH * 1.8) + (W.shape === 'canal' ? 1 : 0), oa = [Math.sin(yaw), Math.cos(yaw)];
        const ki = M.ink, ke = M.emission, ka = M.aoStrength; M.ink = 0; M.emission = 0.07; M.aoStrength = 0;
        const ext = rect ? 0 : 0.4;
        M.push().translate(mx + oa[0] * (off + moat / 2), 0.05, mz + oa[1] * (off + moat / 2)).rotate(0, yaw / D2R, 0);
        M.quad([-L / 2 - ext, 0, -moat / 2], [-L / 2 - ext, 0, moat / 2], [L / 2 + ext, 0, moat / 2], [L / 2 + ext, 0, -moat / 2], [0, 1, 0], toC(S.water));
        M.emission = 0; M.quad([-L / 2 - ext, 0.01, -moat / 2 - 0.5], [-L / 2 - ext, 0.01, -moat / 2], [L / 2 + ext, 0.01, -moat / 2], [L / 2 + ext, 0.01, -moat / 2 - 0.5], [0, 1, 0], sh(S.ground, 0.72));
        M.quad([-L / 2 - ext, 0.01, moat / 2], [-L / 2 - ext, 0.01, moat / 2 + 0.5], [L / 2 + ext, 0.01, moat / 2 + 0.5], [L / 2 + ext, 0.01, moat / 2], [0, 1, 0], sh(S.ground, 0.78));
        M.pop();
        M.ink = ki; M.emission = ke; M.aoStrength = ka;
      }
    }
    if (moat > 0 && rect) {
      // 四角的水面
      const off = (pal ? 2.5 + bankH * 1.6 : t / 2 + 3 + bankH * 1.8) + (W.shape === 'canal' ? 1 : 0);
      const ki = M.ink, ke = M.emission, ka = M.aoStrength; M.ink = 0; M.emission = 0.07; M.aoStrength = 0;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) M.quad([sx * (rx + off), 0.05, sz * (rz + off)], [sx * (rx + off + moat), 0.05, sz * (rz + off)], [sx * (rx + off + moat), 0.05, sz * (rz + off + moat)], [sx * (rx + off), 0.05, sz * (rz + off + moat)], [0, 1, 0], toC(S.water));
      M.ink = ki; M.emission = ke; M.aoStrength = ka;
    }
    K.top(h + bankH + 1);
    // 角楼 / 敌台
    if (!pal && !wag && s >= 3) {
      const pts = rect ? corners : (f === 'persia' ? brk.filter((b, i) => i % 2 === 0) : brk.filter((b, i) => i % 4 === 0));
      for (const tt of pts) {
        if (inGate(tt)) continue;
        const p = Pt(tt), th = h + bankH + 1.8 + (s - 3) * 0.6, k = rect ? 1 : 1.02;
        if (f === 'persia' || f === 'oasis' || (f === 'arabia' && !rect)) { M.color = toC(cw.c); M.cylinder([p[0] * k, 0, p[1] * k], t * 0.62 + 0.8, t * 0.55 + 0.5, th, 8, false, false, true); M.color = sh(cw.c, 1.05); M.band([p[0] * k, 0, p[1] * k], t * 0.55 + 0.6, t * 0.55 + 0.6, th, th + 0.6, 8); K.top(th + 0.6); }
        else {
          const tt2 = tower(M, S, { x: p[0] * k, z: p[1] * k, w: t + 2, levels: 1, lh: th, taper: 0.08, wall: cw.brick && s >= 4 ? cw.brick : cw.c, roof: 'flat', crenel: 1, win: false });
          K.top(tt2.topY);
          if ((f === 'hua' || f === 'han3') && s >= 4 && rect) { const r = hall(M, S, { x: p[0], y: th + 0.4, z: p[1], w: t + 0.4, d: t + 0.4, h: 2, plinth: 0, door: false, win: 1, sideWin: 0, style: 'pyramid' }); K.top(r.topY); }
          if (f === 'roman' && s >= 4) { const r = roofOn(M, S, { kind: 'terra', w: (t + 2) * 0.92, d: (t + 2) * 0.92, y: th + 0.9, style: 'pyramid', cx: p[0] * k, cz: p[1] * k, rise: 1.4 }); K.top(r.ridgeY); }
        }
      }
    }
    // 望楼（木栅：倭的望楼、北方 / 南海的哨台）
    if (pal && s >= 3) for (let i = 0; i < (s >= 4 ? 4 : 2); i++) { const tt = (gates[0] ? gates[0].t : 0) + 0.25 + i * (s >= 4 ? 0.25 : 0.5) + 0.06, p = Pt(tt), k = 0.93; if (inGate(tt % 1)) continue; K.top(watchPlatform(M, S, { x: p[0] * k, z: p[1] * k, h: h + bankH + 2.5, w: 2.4, roof: S.humble }).topY); }
    // 城门
    for (const g of gates) {
      const fr = frame(g.t), gs = g.primary ? s : Math.max(0, s - 1);
      M.push().translate(fr.p[0], 0, fr.p[1]).rotate(0, fr.yaw / D2R, 0);
      if (bankH > 0 && !pal) { const gc = toC(S.ground); M.color = sh(gc, 0.9); M.box([0, bankH / 2, 0], [gw + 2, bankH, t + 6], sh(gc, 1), 'tfkrl'); M.translate(0, bankH - 0.05, 0); }
      gateHouse(K, { gw, h, thick: t, s: gs, primary: g.primary, bank: bankH });
      M.pop();
      gateInfo.push({ x: fr.p[0], z: fr.p[1], yaw: fr.yaw, w: gw, h: K.h, t: t + 2, primary: g.primary, side: g.side });
    }
    const out = K.out();
    out.segs = segs; out.gates = gateInfo; out.wallH = h + bankH;
    return out;
  }

  // ====================================================================== 民居 ==
  const GEO_CACHE = new Map();
  function cached(key, build) {
    let g = GEO_CACHE.get(key);
    if (!g) { g = build(); if (g && g.userData) g.userData.cached = true; GEO_CACHE.set(key, g); }
    return g;
  }
  /** 各阶的民居档次混合（8 选 1）。 */
  const HOUSE_MIX = [[0, 0, 0, 0, 0, 1, 0, 1], [1, 0, 1, 1, 0, 2, 1, 1], [2, 1, 2, 1, 2, 2, 3, 1], [3, 2, 3, 2, 2, 3, 4, 2], [4, 3, 3, 4, 2, 3, 4, 3]];
  function houseTier(stage, i, seed) { let t = HOUSE_MIX[clamp(stage | 0, 0, 4)][((i * 5 + (seed | 0)) % 8 + 8) % 8]; if (i < 6 && stage >= 2) t = Math.min(4, t + 1); return t; }
  /** 一座民居（tier 0 茅舍 … 4 楼屋），variant 0–2；占地不超过 4.4 × 3.8 m。 */
  function house(S, tier, variant) {
    tier = clamp(tier | 0, 0, 4); variant = ((variant | 0) % 3 + 3) % 3;
    return cached('house|' + S.key + '|' + tier + '|' + variant, () => {
      const M = new LP.MeshBuilder(strHash(S.key) + tier * 31 + variant * 7);
      M.jitter = 0.06; M.aoStrength = 0.25; M.aoHeight = 1.0;
      const f = S.family, v = variant, w = 3.4 + tier * 0.2 + v * 0.25, d = 2.7 + (v === 1 ? 0.4 : 0) + tier * 0.08, tint = k => sh(S.wall, k);
      const wallV = [tint(1), tint(0.95), mix(S.wall, S.wall2, 0.5)][v];
      const base = { x: 0, z: 0, w, d, wall: wallV, sideWin: 0, win: tier >= 1 ? 1 : 0, noFrame: tier < 2 };
      switch (f) {
        case 'hua': case 'han3': {
          if (tier === 0) hall(M, S, Object.assign(base, { h: 2.0, roof: 'thatch', style: v === 2 ? 'hip' : 'gable', wall: mix('#c8b48a', S.wall, 0.3), plinth: 0.12 }));
          else if (tier === 1) hall(M, S, Object.assign(base, { h: 2.2, roof: v === 0 ? 'han' : 'thatch', style: 'gable', wall: mix('#d2c29a', S.wall, 0.5), plinth: 0.2 }));
          else if (tier === 2) hall(M, S, Object.assign(base, { h: 2.4, roof: 'han', style: v === 1 ? 'hip' : 'gable' }));
          else if (tier === 3) { hall(M, S, Object.assign(base, { x: -0.5, w: w - 0.6, h: 2.5, roof: 'han', style: v === 1 ? 'hip' : 'gable' })); hall(M, S, { x: w / 2 - 0.5, z: 0.9, rot: -90, w: 2.2, d: 1.8, h: 2.0, roof: 'thatch', style: 'gable', win: 0, sideWin: 0, noFrame: true, wall: wallV, plinth: 0.15, door: false }); }
          else hall(M, S, Object.assign(base, { h: 2.5, roof: 'han', style: 'gable', door: v === 0 ? 'wide' : true, upper: { h: 1.9, style: v === 1 ? 'hip' : 'gable' }, skirt: v !== 2, lantern: v === 0 }));
          if (f === 'han3' && tier >= 2) { M.color = toC(S.base); M.box([w / 2 + 0.3, 1.2, -d / 2 + 0.4], [0.4, 2.4, 0.4], null, 'tfkrl'); }
          break;
        }
        case 'wa': {
          if (tier <= 2) { M.color = sh(S.wall2, 0.9); M.box([0, 0.2, 0], [w, 0.4, d], null, 'fkrl'); strawRoof(M, { w, d, y: 0.35, over: 0.35, rise: 2.3 + tier * 0.2, color: S.thatch, courses: 3, sweep: 0.15, rake: 0.4, gable: sh(S.wall2, 0.8), chigi: tier === 2 }); doorway(M, S, w / 2 + 0.36, 0, 0, 0.01, 0.01, { open: true }); M.push().rotate(0, 90, 0); M.color = H('#33261f'); M.triangleFacing([-0.45, 0, w / 2 + 0.05], [0.45, 0, w / 2 + 0.05], [0, 1.3, w / 2 + 0.05], [0, 0, 1]); M.pop(); }
          else hall(M, S, Object.assign(base, { h: 1.9, stilt: 1.0 + (tier - 3) * 0.3, roof: 'saddle', rise: 2.2, noFrame: true }));
          break;
        }
        case 'steppe': {
          yurt(M, S, { r: 1.6 + tier * 0.18 + v * 0.08, h: 1.35 + tier * 0.05, band: tier >= 3 ? ['#b8452f', '#3e6a9a', '#c99a2e'][v] : ['#8a6a46', '#a8683a', '#7a5a4a'][v], grand: tier === 4 && v === 0, sides: 10 });
          if (tier >= 2 && v !== 1) { M.color = H('#6a4e36'); M.box([2.4, 0.5, 0.6], [0.14, 1.0, 0.14], null, 'tfkrl'); M.box([2.4, 0.9, 0], [0.1, 0.1, 1.3], null, 'tbrl'); M.box([2.4, 0.5, -0.6], [0.14, 1.0, 0.14], null, 'tfkrl'); }
          break;
        }
        case 'north': {
          if (tier <= 2) roundHut(M, S, { r: 1.6 + tier * 0.15 + v * 0.1, h: 1.3, rise: 2.0 + tier * 0.2, wall: mix(S.wall, '#8a7a5a', v * 0.2), sides: 9 });
          else hall(M, S, Object.assign(base, { w: w + 0.3, h: 1.9, roof: S.german && v ? 'shingle' : 'thatch', rise: d * 0.8, style: 'gable', wall: S.wall2, noFrame: false, upper: null }));
          break;
        }
        case 'nile': {
          if (tier <= 1) roundHut(M, S, { r: 1.5 + tier * 0.2 + v * 0.1, h: 1.5, rise: 1.7, wall: mix(S.wall, '#c8a070', 0.3), sides: 9 });
          else hall(M, S, Object.assign(base, { h: 2.3 + (tier - 2) * 0.2, roof: 'flat', batter: 0.05, parapet: 0.3, upper: tier === 4 ? { h: 1.8 } : null, skirt: false, beams: tier >= 3 ? 3 : 0, wall: S.aksum ? wallV : mix(S.wall, '#c8a070', v * 0.2) }));
          break;
        }
        case 'nanhai':
          hall(M, S, Object.assign(base, { h: 1.8 + tier * 0.08, stilt: 1.0 + tier * 0.12, roof: 'saddle', rise: 1.9 + tier * 0.2, sweep: (S.sweep || 0.6) * (0.6 + tier * 0.12), wall: mix(S.wall, S.wall2, v * 0.4), win: tier >= 2 ? 1 : 0, upper: tier === 4 && v === 0 ? { h: 1.2, roof: 'saddle', w: w * 0.6, d: d * 0.7 } : null, skirt: false }));
          break;
        case 'indic':
          if (tier === 0) hall(M, S, Object.assign(base, { h: 1.9, roof: 'thatch', style: 'hip', wall: '#c8a878', plinth: 0.15 }));
          else hall(M, S, Object.assign(base, { h: 2.3, roof: tier >= 3 ? 'vault' : 'flat', parapet: 0.3, plinth: 0.3, wall: v === 1 ? '#d8c8a8' : wallV, upper: tier === 4 ? { h: 1.7, roof: 'vault' } : null, skirt: false }));
          break;
        case 'persia':
          hall(M, S, Object.assign(base, { h: 2.3 + (tier >= 3 ? 0.2 : 0), roof: tier >= 2 && v !== 2 ? 'dome' : 'flat', domeR: 0.9 + tier * 0.08, crenel: 0, parapet: 0.3, door: 'arch', upper: tier === 4 && v === 2 ? { h: 1.8, roof: 'flat' } : null, skirt: false }));
          if (tier === 4 && v !== 2) { M.color = toC(S.wall); M.box([w / 2 - 0.5, 3.6, -d / 2 + 0.5], [0.8, 2.6, 0.8], sh(S.wall, 1.1), 'tfkrl'); M.color = H('#3a2e2a'); M.box([w / 2 - 0.5, 4.4, -d / 2 + 0.92], [0.5, 0.7, 0.02], null, 'f'); }
          break;
        case 'arabia':
          if (S.yemen && tier >= 2) { hall(M, S, Object.assign(base, { w: 3.0 + v * 0.2, d: 2.8, h: 4.2 + tier * 0.7, roof: 'flat', crenel: 1, parapet: 0.4, win: 1 })); M.color = toC(S.trim); for (let i = 0; i < tier; i++) M.box([0, 2.2 + i * 1.5, 0], [3.06 + v * 0.2, 0.14, 2.86], null, 'fkrl'); }
          else hall(M, S, Object.assign(base, { h: 2.3 + tier * 0.1, roof: 'flat', parapet: 0.35, crenel: tier >= 3 ? 1 : 0, upper: tier === 4 ? { h: 1.8, w: w * 0.6 } : null, skirt: false }));
          break;
        case 'oasis':
          hall(M, S, Object.assign(base, { h: 2.3 + tier * 0.1, roof: 'flat', parapet: 0.35, beams: tier >= 1 ? 3 : 0, door: tier >= 2 ? 'arch' : true, upper: tier >= 3 ? { h: 1.8, w: w * (v === 0 ? 0.6 : 0.95) } : null, skirt: false }));
          if (tier >= 3 && v !== 0) { M.color = toC(S.trim); M.box([0, 2.75, d / 2 + 0.3], [w * 0.8, 0.1, 0.6], null, 'tbfrl'); for (const sx of [-1, 1]) M.box([sx * w * 0.38, 3.2, d / 2 + 0.56], [0.08, 0.9, 0.08], null, 'fkrl'); M.box([0, 3.6, d / 2 + 0.56], [w * 0.8, 0.08, 0.08], null, 'tbf'); }
          break;
        case 'roman':
          if (tier === 0) hall(M, S, Object.assign(base, { h: 2.0, roof: 'thatch', style: 'gable', wall: '#d8c8a0', dado: null, plinth: 0.15 }));
          else if (tier <= 2) hall(M, S, Object.assign(base, { h: 2.4, roof: 'terra', style: v === 1 ? 'hip' : 'gable' }));
          else if (tier === 3) { hall(M, S, Object.assign(base, { x: -0.4, w: w - 0.6, h: 2.5, roof: 'terra', style: 'hip' })); hall(M, S, { x: w / 2 - 0.4, z: 0.8, rot: -90, w: 2.2, d: 1.8, h: 2.1, roof: 'terra', style: 'gable', win: 0, sideWin: 0, door: false, wall: wallV }); }
          else hall(M, S, Object.assign(base, { h: 2.6, roof: 'terra', style: 'hip', door: 'wide', upper: { h: 3.4, w: w, d: d, style: 'hip' }, skirt: false, win: 1 }));
          break;
        default:
          hall(M, S, Object.assign(base, { h: 2.3, roof: tier <= 1 ? S.humble : null }));
      }
      return M.toGeometry();
    });
  }

  // ====================================================================== 田 ==
  /** 一块 8 × 8 m 的田（不描墨线）。kind：wheat | millet | veg | paddy | fallow | pasture | hay | vine | melon | orchard | olive | palm。 */
  function fieldTile(S, kind, variant) {
    variant = ((variant | 0) % 3 + 3) % 3;
    return cached('field|' + S.key + '|' + kind + '|' + variant, () => {
      const M = new LP.MeshBuilder(strHash(kind) + variant * 13);
      M.ink = 0; M.jitter = 0.07; M.jitterAll = true; M.aoStrength = 0;
      const W = 3.7, soil = toC(S.soil), v = variant, along = v === 1;
      const base = col => M.quad([-W, 0.04, -W], [-W, 0.04, W], [W, 0.04, W], [W, 0.04, -W], [0, 1, 0], toC(col));
      const rows = (n, hgt, col, col2, wd, sway) => {
        if (along) M.push().rotate(0, 90, 0);
        for (let i = 0; i < n; i++) {
          const z = lerp(-W + 0.45, W - 0.45, i / (n - 1)), c = i % 2 ? toC(col) : toC(col2 || col);
          M.wind = 0; const a = [-W + 0.2, 0.05, z - wd], b = [W - 0.2, 0.05, z - wd], a2 = [-W + 0.2, 0.05, z + wd], b2 = [W - 0.2, 0.05, z + wd];
          const kw = M.wind; M.windGradient = true; M.windY0 = 0.05; M.windY1 = hgt; M.wind = sway || 0;
          M.quad(a, b, [W - 0.2, hgt, z], [-W + 0.2, hgt, z], [0, 0.5, -1], sh(c, 0.9)); M.quad(a2, b2, [W - 0.2, hgt, z], [-W + 0.2, hgt, z], [0, 0.5, 1], c);
          M.wind = kw; M.windGradient = false;
        }
        if (along) M.pop();
      };
      const tree = (x, z, kind2) => {
        if (kind2 === 'palm') { M.color = H('#8a6a46'); M.box([x, 1.3, z], [0.24, 2.6, 0.24], null, 'fkrl'); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; M.wind = 0.5; M.triangleFacing([x, 2.7, z], [x + Math.cos(a - 0.4) * 1.3, 2.4, z + Math.sin(a - 0.4) * 1.3], [x + Math.cos(a + 0.4) * 1.3, 2.2, z + Math.sin(a + 0.4) * 1.3], [0, 1, 0], i % 2 ? H('#6a9a4a') : H('#5a8a42')); M.triangleFacing([x, 2.7, z], [x + Math.cos(a + 0.4) * 1.3, 2.2, z + Math.sin(a + 0.4) * 1.3], [x + Math.cos(a - 0.4) * 1.3, 2.4, z + Math.sin(a - 0.4) * 1.3], [0, -1, 0], H('#4a7a3a')); M.wind = 0; } }
        else { const c = kind2 === 'olive' ? H('#8a9a6a') : H('#6a9a48'); M.color = H('#7a5a3e'); M.box([x, 0.5, z], [0.2, 1.0, 0.2], null, 'fkrl'); M.color = c; M.wind = 0.3; M.lathe([[0.9, 0.9], [1.1, 1.5], [0.6, 2.2], [0.05, 2.5]], 6, false, true, false, [sh(c, 0.8), c, sh(c, 1.1), sh(c, 1.15)]); M.wind = 0; }
      };
      switch (kind) {
        case 'wheat': base(mix(soil, '#c8a850', 0.35)); rows(8, 0.55, '#d8b650', '#c8a444', 0.3, 0.5); break;
        case 'millet': base(mix(soil, '#8aa050', 0.3)); rows(7, 0.65, '#8fb054', '#a0b85c', 0.32, 0.5); break;
        case 'veg': base(sh(soil, 0.85)); rows(6, 0.3, '#5f9a4a', '#6aa850', 0.36, 0); break;
        case 'fallow': base(sh(soil, 0.95)); rows(9, 0.16, sh(soil, 0.8), sh(soil, 0.88), 0.26, 0); break;
        case 'hay': base(mix(S.ground, '#c8b860', 0.5)); rows(5, 0.12, '#c8b860', '#b8a850', 0.5, 0); break;
        case 'pasture': {
          base(mix(S.ground, S.ground2, 0.6));
          for (let i = 0; i < 7; i++) { const x = (M.random01() * 2 - 1) * 3.2, z = (M.random01() * 2 - 1) * 3.2; M.wind = 0.6; M.triangleFacing([x - 0.3, 0.05, z], [x + 0.3, 0.05, z], [x, 0.6, z + 0.1], [0, 0.3, 1], sh(S.ground2, 0.85)); M.triangleFacing([x, 0.05, z - 0.3], [x, 0.05, z + 0.3], [x + 0.1, 0.5, z], [1, 0.3, 0], sh(S.ground2, 0.8)); M.wind = 0; }
          break;
        }
        case 'paddy': {
          const wc = toC(S.water);
          M.jitterAll = false; M.emission = 0.08; M.quad([-W + 0.3, 0.07, -W + 0.3], [-W + 0.3, 0.07, W - 0.3], [W - 0.3, 0.07, W - 0.3], [W - 0.3, 0.07, -W + 0.3], [0, 1, 0], mix(wc, '#9ab8a8', 0.4)); M.emission = 0; M.jitterAll = true;
          for (const [x0, z0, x1, z1] of [[-W, -W, W, -W + 0.3], [-W, W - 0.3, W, W], [-W, -W, -W + 0.3, W], [W - 0.3, -W, W, W]]) { M.color = mix(soil, '#7e9a50', 0.5); M.box([(x0 + x1) / 2, 0.09, (z0 + z1) / 2], [x1 - x0, 0.18, z1 - z0], null, 'tfkrl'); }
          const n = 6; if (along) M.push().rotate(0, 90, 0);
          for (let i = 0; i < n; i++) { const z = lerp(-W + 0.8, W - 0.8, i / (n - 1)); M.windGradient = true; M.windY0 = 0.07; M.windY1 = 0.45; M.wind = 0.6; M.quad([-W + 0.6, 0.07, z - 0.12], [W - 0.6, 0.07, z - 0.12], [W - 0.6, 0.42, z], [-W + 0.6, 0.42, z], [0, 0.5, -1], H('#6e9e40')); M.quad([-W + 0.6, 0.07, z + 0.12], [W - 0.6, 0.07, z + 0.12], [W - 0.6, 0.42, z], [-W + 0.6, 0.42, z], [0, 0.5, 1], v === 2 ? H('#b8b450') : H('#7fae4a')); M.wind = 0; M.windGradient = false; }
          if (along) M.pop();
          break;
        }
        case 'vine': base(sh(soil, 0.92)); rows(5, 1.1, '#5a8a48', '#6a9a50', 0.28, 0.2); for (let i = 0; i < 5; i++) { M.color = H('#7a5a3e'); M.box(along ? [lerp(-W + 0.45, W - 0.45, i / 4), 0.6, -W + 0.3] : [-W + 0.3, 0.6, lerp(-W + 0.45, W - 0.45, i / 4)], [0.12, 1.2, 0.12], null, 'fkrl'); } break;
        case 'melon': base(sh(soil, 0.9)); for (let i = 0; i < 10; i++) { const x = (M.random01() * 2 - 1) * 3, z = (M.random01() * 2 - 1) * 3; M.color = H('#5a8a44'); M.box([x, 0.1, z], [1.3, 0.12, 1.1], null, 't'); M.color = i % 3 ? H('#8aa84a') : H('#d8a040'); M.box([x + 0.2, 0.22, z + 0.1], [0.4, 0.34, 0.4], null, 'tfkrl'); } break;
        case 'orchard': case 'olive': case 'palm': base(mix(S.ground, soil, kind === 'palm' ? 0.6 : 0.35)); for (const [x, z] of [[-1.9, -1.9], [1.9, -1.7], [-1.7, 1.9], [1.9, 1.9]]) tree(x + (v - 1) * 0.3, z, kind); break;
        default: base(soil);
      }
      return M.toGeometry();
    });
  }

  // ====================================================================== 人与牲口 ==
  const SKIN_TONE = { hua: '#e8c39a', han3: '#e8c39a', wa: '#e6c198', steppe: '#d8a878', oasis: '#d8aa80', indic: '#b8845a', persia: '#d8aa80', arabia: '#c89868', nile: '#7a5238', roman: '#e0b48c', north: '#ecc8a4', nanhai: '#c09060' };
  /** 行人：{ body（吃逐实例颜色：近白的衣袍）, head（不吃颜色：脸与发 / 帽） }。kind = 皮肤的 head。 */
  function person(S) {
    const kind = S.head || 'bun', fam = S.family;
    const body = cached('person|body|' + (fam === 'roman' || fam === 'nanhai' || fam === 'nile' ? 'tunic' : 'robe'), () => {
      const M = new LP.MeshBuilder(77); M.jitter = 0.03;
      const short = fam === 'roman' || fam === 'nanhai' || fam === 'nile';
      M.color = H('#f4f0e8');
      if (short) { M.color = toC(SKIN_TONE[fam]); for (const sx of [-1, 1]) M.box([sx * 0.09, 0.3, 0], [0.11, 0.6, 0.12], null, 'fkrl'); M.color = H('#f4f0e8'); M.lathe([[0.25, 0.5], [0.19, 0.95], [0.25, 1.3], [0.1, 1.4]], 5, false, true, true); }
      else M.lathe([[0.27, 0], [0.19, 0.85], [0.25, 1.28], [0.1, 1.4]], 5, false, false, true);
      M.color = H('#d8d2c6'); for (const sx of [-1, 1]) M.box([sx * 0.27, 0.98, 0.02], [0.11, 0.56, 0.14], null, 'tbfkrl');
      M.color = H('#a8a298'); M.box([0, 0.86, 0], [0.42, 0.08, 0.34], null, 'fkrl');
      return M.toGeometry();
    });
    const head = cached('person|head|' + fam + '|' + kind, () => {
      const M = new LP.MeshBuilder(78); M.jitter = 0.02;
      const skin = toC(SKIN_TONE[fam] || '#e8c39a'), dark = H('#2a2220');
      M.color = skin; M.sphere([0, 1.53, 0], [0.145, 0.16, 0.15], 5, 3, false);
      const cap = (c, r, y0, y1) => { M.color = toC(c); M.lathe([[r, y0], [r * 0.86, (y0 + y1) / 2], [0.02, y1]], 5, false, false, false); };
      switch (kind) {
        case 'furcap': cap('#6a4a34', 0.19, 1.58, 1.82); M.color = H('#3a2a22'); M.band([0, 0, 0], 0.2, 0.2, 1.56, 1.64, 5); break;
        case 'turban': M.color = H('#ece4d0'); M.sphere([0, 1.66, 0], [0.19, 0.12, 0.19], 5, 3, false); break;
        case 'tiara': cap('#7a4a8a', 0.16, 1.6, 1.86); break;
        case 'cap': cap('#8a3a2a', 0.165, 1.6, 1.74); break;
        case 'keffiyeh': M.color = H('#f0e8d8'); M.sphere([0, 1.6, -0.01], [0.175, 0.13, 0.18], 5, 3, false); M.box([0, 1.4, -0.12], [0.3, 0.3, 0.08], null, 'fkrl'); M.color = H('#3a3430'); M.band([0, 0, 0], 0.172, 0.172, 1.62, 1.66, 5); break;
        case 'bare': case 'short': cap(fam === 'north' ? '#a8844a' : dark, 0.155, 1.58, 1.7); break;
        case 'braid': cap(['#b8904a', '#8a5a34'][0], 0.158, 1.56, 1.71); M.color = H('#b8904a'); M.box([0, 1.36, -0.13], [0.07, 0.34, 0.07], null, 'fkrl'); break;
        case 'mizura': cap(dark, 0.155, 1.58, 1.7); M.color = dark; for (const sx of [-1, 1]) M.box([sx * 0.16, 1.47, 0], [0.07, 0.16, 0.08], null, 'tbfkrl'); break;
        default: cap(dark, 0.155, 1.58, 1.7); M.color = dark; M.box([0, 1.74, -0.02], [0.09, 0.1, 0.09], null, 'tfkrl');
      }
      return M.toGeometry();
    });
    return { body, head };
  }
  /** 士卒：势力色的战袍、札甲、盔、长矛（整只一个几何体，按势力色缓存）。 */
  function soldier(S, color) {
    const col = typeof color === 'string' ? color : '#b8452f';
    return cached('soldier|' + S.family + '|' + col, () => {
      const M = new LP.MeshBuilder(79); M.jitter = 0.03;
      const c = toC(col), skin = toC(SKIN_TONE[S.family] || '#e8c39a'), iron = H('#5a5660');
      M.color = sh(c, 0.9); M.lathe([[0.25, 0.42], [0.2, 0.85]], 5, false, false, false);
      M.color = H('#4a3a30'); for (const sx of [-1, 1]) M.box([sx * 0.1, 0.22, 0], [0.12, 0.44, 0.14], null, 'fkrl');
      M.color = S.family === 'roman' ? H('#9a9aa2') : H('#6a5a4a'); M.lathe([[0.2, 0.85], [0.26, 1.3], [0.1, 1.4]], 5, false, false, true);
      M.color = sh(c, 1.05); for (const sx of [-1, 1]) M.box([sx * 0.28, 1.02, 0.02], [0.11, 0.5, 0.14], null, 'tbfkrl');
      M.color = skin; M.sphere([0, 1.53, 0], [0.14, 0.155, 0.145], 5, 3, false);
      M.color = iron; M.lathe([[0.17, 1.56], [0.15, 1.68], [0.03, 1.76]], 5, false, false, false);
      M.color = c; M.box([0, 1.84, 0], [0.05, 0.18, 0.05], null, 'tfkrl');
      M.color = H('#6e4b36'); M.box([0.34, 1.25, 0.1], [0.05, 2.5, 0.05], null, 'fkrl');
      M.color = H('#c8ccd4'); M.cone([0.34, 2.5, 0.1], 0.07, 0.3, 4);
      if (S.family === 'roman' || S.family === 'north') { M.color = S.family === 'roman' ? c : H('#7a5a3e'); M.box([-0.36, 1.0, 0.12], [0.08, 0.8, 0.5], null, 'tbfkrl'); }
      return M.toGeometry();
    });
  }
  /** 牲口（面朝 +Z）。 */
  function animal(kind) {
    return cached('animal|' + kind, () => {
      const M = new LP.MeshBuilder(strHash(kind)); M.jitter = 0.04;
      const legs = (c, x, z0, z1, h, t) => { M.color = c; for (const sx of [-1, 1]) for (const z of [z0, z1]) M.box([sx * x, h / 2, z], [t, h, t], null, 'fkrl'); };
      switch (kind) {
        case 'horse': {
          const c = H('#9a6a44'), d = sh(c, 0.6);
          legs(sh(c, 0.85), 0.2, -0.55, 0.55, 0.85, 0.14);
          M.color = c; M.box([0, 1.15, 0], [0.5, 0.6, 1.6], sh(c, 1.08), 'tbfkrl');
          M.beam([0, 1.3, 0.7], [0, 1.9, 1.15], 0.3, 0.42, [0, 0, 1]); M.beam([0, 1.9, 1.1], [0, 1.72, 1.6], 0.24, 0.28, [0, 1, 0]);
          M.color = d; M.box([0, 1.72, 0.86], [0.08, 0.5, 0.5], null, 'tfkrl'); M.wind = 0.4; M.box([0, 0.95, -0.9], [0.1, 0.7, 0.12], null, 'bfkrl'); M.wind = 0;
          break;
        }
        case 'ox': {
          const c = H('#8a6a4e');
          legs(sh(c, 0.8), 0.24, -0.6, 0.55, 0.65, 0.17);
          M.color = c; M.box([0, 0.98, 0], [0.7, 0.7, 1.7], sh(c, 1.1), 'tbfkrl'); M.box([0, 1.05, 1.1], [0.4, 0.44, 0.6], sh(c, 1.05), 'tbfkrl');
          M.color = H('#e8dcc0'); for (const sx of [-1, 1]) M.beam([sx * 0.2, 1.3, 1.15], [sx * 0.46, 1.5, 1.3], 0.07, 0.07, [0, 1, 0]);
          break;
        }
        case 'sheep': {
          const c = H('#ece6d8');
          legs(H('#4a4038'), 0.13, -0.28, 0.28, 0.36, 0.09);
          M.color = c; M.sphere([0, 0.6, 0], [0.3, 0.3, 0.5], 6, 4, false); M.color = H('#4a4038'); M.box([0, 0.72, 0.52], [0.18, 0.2, 0.26], null, 'tbfkrl');
          break;
        }
        case 'camel': {
          const c = H('#c8a470');
          legs(sh(c, 0.85), 0.22, -0.6, 0.6, 1.2, 0.14);
          M.color = c; M.box([0, 1.5, 0], [0.56, 0.6, 1.7], sh(c, 1.08), 'tbfkrl'); M.sphere([0, 1.95, -0.1], [0.24, 0.34, 0.42], 5, 3, false);
          M.beam([0, 1.6, 0.8], [0, 2.4, 1.25], 0.24, 0.3, [0, 0, 1]); M.beam([0, 2.4, 1.2], [0, 2.3, 1.62], 0.2, 0.22, [0, 1, 0]);
          M.color = H('#b8452f'); M.box([0, 1.85, -0.1], [0.62, 0.1, 0.7], null, 'tfkrl');
          break;
        }
        case 'elephant': {
          const c = H('#8a8684');
          legs(sh(c, 0.85), 0.42, -0.7, 0.7, 1.2, 0.36);
          M.color = c; M.box([0, 1.9, 0], [1.2, 1.4, 2.4], sh(c, 1.08), 'tbfkrl'); M.box([0, 2.1, 1.5], [0.9, 1.0, 0.8], sh(c, 1.06), 'tbfkrl');
          M.beam([0, 2.0, 1.9], [0, 0.9, 2.3], 0.26, 0.26, [0, 0, 1]); M.beam([0, 0.9, 2.3], [0, 0.4, 2.2], 0.2, 0.2, [0, 0, 1]);
          for (const sx of [-1, 1]) { M.color = sh(c, 0.92); M.box([sx * 0.56, 2.1, 1.3], [0.08, 0.8, 0.7], null, 'tbfkrl'); M.color = H('#f0e8d8'); M.beam([sx * 0.3, 1.7, 1.85], [sx * 0.34, 1.3, 2.4], 0.08, 0.08, [0, 1, 0]); }
          M.color = H('#b8452f'); M.box([0, 2.64, 0], [1.26, 0.08, 1.3], H('#d8a838'), 'tfkrl');
          break;
        }
        default: M.color = H('#8a6a4e'); M.box([0, 0.5, 0], [0.4, 0.5, 0.9]);
      }
      return M.toGeometry();
    });
  }

  // ====================================================================== 草庐、脚手架 ==
  /** 草庐（搜索到的在野人才住的地方）：一间茅屋、柴门篱笆、一棵树下的石桌。 */
  function cottage(S) {
    return cached('cottage|' + S.key, () => {
      const K = makeK(S, 8, 8, 0, { seed: 7 }, 'cottage'), M = K.M, f = S.family;
      pave(M, -3.6, -3.6, 3.6, 3.6, mix(S.yard, S.ground, 0.4));
      if (f === 'steppe') yurt(M, S, { x: -0.6, z: -0.8, r: 2.0, h: 1.4, band: '#3e6a9a' });
      else if (f === 'north' || f === 'nile') roundHut(M, S, { x: -0.6, z: -0.8, r: 1.9, h: 1.5, rise: 2.0 });
      else hall(M, S, { x: -0.6, z: -1.0, w: 4.2, d: 3.0, h: 2.1, roof: S.humble === 'felt' ? 'thatch' : S.humble, style: 'gable', win: 1, sideWin: 0, noFrame: true, plinth: 0.15, wall: mix(S.wall, '#c8b48a', 0.4), stilt: S.stilt ? 1 : 0 });
      const wood = S.post || '#6e4b36';
      fenceRun(M, -3.6, 3.6, -1, 3.6, wood, 0.9); fenceRun(M, 1, 3.6, 3.6, 3.6, wood, 0.9); fenceRun(M, -3.6, -3.6, -3.6, 3.6, wood, 0.9); fenceRun(M, 3.6, -3.6, 3.6, 3.6, wood, 0.9);
      M.color = H('#9a968a'); M.cylinder([2.2, 0, 1.4], 0.5, 0.5, 0.5, 6, false, false, true); M.box([2.2, 0.58, 1.4], [1.2, 0.12, 1.2], H('#b0aca0'), 'tbfkrl');
      for (const a of [0.6, 2.4, 4.2]) { M.color = H('#8a867a'); M.cylinder([2.2 + Math.cos(a) * 1.0, 0, 1.4 + Math.sin(a) * 1.0], 0.22, 0.22, 0.36, 5, false, false, true); }
      lantern(M, 0.9, 1.9, 0.75, 0.18, S.lanternC); K.lamp(0.9, 1.9, 0.75);
      K.top(3.4);
      return K.out();
    });
  }
  /** 「将成」的脚手架：竹木杆的架子 + 跳板 + 一面小旗（w × d × h，中心在原点）。 */
  function scaffold(w, d, h) {
    const M = new LP.MeshBuilder(11); M.jitter = 0.03;
    const c = H('#c8a868'), c2 = H('#8a6a46'), nx = Math.max(2, Math.round(w / 3) + 1), ny = Math.max(1, Math.round(h / 2.2));
    for (const sz of [-1, 1]) {
      M.color = c;
      for (let i = 0; i < nx; i++) M.box([lerp(-w / 2, w / 2, i / (nx - 1)), h / 2, sz * d / 2], [0.12, h, 0.12], null, 'tfkrl');
      for (let j = 1; j <= ny; j++) M.box([0, h * j / ny - 0.1, sz * d / 2], [w + 0.4, 0.1, 0.1], null, 'tbfk');
      M.color = c2; M.beam([-w / 2, 0.1, sz * d / 2], [-w / 2 + Math.min(w, h), Math.min(h, w) - 0.1, sz * d / 2], 0.08, 0.08, [0, 0, 1]);
    }
    M.color = c;
    for (const sx of [-1, 1]) for (let j = 1; j <= ny; j++) M.box([sx * w / 2, h * j / ny - 0.1, 0], [0.1, 0.1, d + 0.4], null, 'tbrl');
    M.color = H('#b89a6a'); M.box([0, h - 0.02, d / 2 - 0.35], [w * 0.8, 0.07, 0.6], null, 'tbfkrl');
    if (ny > 1) M.box([w * 0.1, h * (ny - 1) / ny - 0.02, -d / 2 + 0.35], [w * 0.6, 0.07, 0.6], null, 'tbfkrl');
    flag(M, w / 2, h, d / 2, 1.6, '#d8a838', { len: 1.0, fh: 0.6, tri: true });
    return M.toGeometry();
  }

  // ====================================================================== 营建的十三个项目 ==
  /** 牌楼 / 拱门 / 木门：营建「扩建市集」「驿道」等的标志物。span = 跨度。 */
  function archGate(K, span, hgt) {
    const { M, S } = K, f = S.family;
    if (f === 'hua' || f === 'han3') {
      for (const sx of [-1, -0.36, 0.36, 1]) { M.color = toC(S.accent); M.box([sx * span / 2, hgt / 2, 0], [0.34, hgt, 0.34], null, 'fkrl'); M.color = toC(S.base); M.box([sx * span / 2, 0.3, 0], [0.6, 0.6, 0.8], null, 'tfkrl'); }
      M.color = toC(S.trim); M.box([0, hgt - 0.5, 0], [span + 0.6, 0.3, 0.26], null, 'tbfk'); M.box([0, hgt - 1.2, 0], [span * 0.36 + 0.3, 0.5, 0.2], H('#d8a838'), 'tbfk');
      PP.hanRoof(M, { style: 'hip', w: span * 0.4, d: 0.9, y: hgt + 0.5, over: 0.6, rise: 0.7, lift: 0.4, detail: 'low', palette: S.roofPal, fascia: toC(S.fascia) });
      for (const sx of [-1, 1]) PP.hanRoof(M, { style: 'hip', w: span * 0.3, d: 0.8, y: hgt - 0.2, cx: sx * span * 0.34, over: 0.5, rise: 0.6, lift: 0.4, detail: 'low', palette: S.roofPal, fascia: toC(S.fascia) });
      K.top(hgt + 1.6);
    } else if (f === 'wa' || f === 'north' || f === 'nanhai' || f === 'steppe') {
      M.color = toC(f === 'wa' ? '#b8452f' : (S.post || S.trim));
      for (const sx of [-1, 1]) M.beam([sx * span / 2, 0, 0], [sx * span * 0.46, hgt, 0], 0.32, 0.32, [0, 0, 1]);
      M.box([0, hgt, 0], [span + 1.6, 0.3, 0.36], null, 'tbfkrl'); M.box([0, hgt - 0.8, 0], [span + 0.4, 0.22, 0.26], null, 'tbfk');
      if (f !== 'wa') for (const sx of [-1, 1]) flag(M, sx * (span / 2 + 0.6), 0, 0, hgt + 1.2, K.color, { tall: true, len: 2.2, fh: 0.6 });
      K.top(hgt + 1.4);
    } else {
      const c = toC(S.cwall && S.cwall.kind !== 'palisade' ? S.cwall.c : S.wall);
      M.jitterAll = true; M.color = c;
      for (const sx of [-1, 1]) M.box([sx * (span / 2 + 0.6), hgt / 2, 0], [1.6, hgt, 1.6], null, 'fkrl');
      M.box([0, hgt - 0.6, 0], [span + 0.2, 1.2, 1.4], null, 'tbfk');
      M.jitterAll = false;
      M.color = sh(c, 1.08); M.box([0, hgt + 0.15, 0], [span + 3.4, 0.3, 1.9], null, 'tbfkrl');
      M.color = H('#33261f'); for (const sz of [-1, 1]) for (let i = 0; i < 4; i++) { const a0 = i / 4 * Math.PI, a1 = (i + 1) / 4 * Math.PI, r = span / 2; M.triangleFacing([0, hgt - 1.2, sz * 0.71], [Math.cos(a0) * r, hgt - 1.2 - (1 - Math.sin(a0)) * 0.9, sz * 0.71], [Math.cos(a1) * r, hgt - 1.2 - (1 - Math.sin(a1)) * 0.9, sz * 0.71], [0, 0, sz]); }
      if (f === 'roman') { M.color = toC(S.accent); for (const sx of [-1, 1]) for (const sz of [-1, 1]) colRow(M, sx * (span / 2 + 0.6), sx * (span / 2 + 0.6), sz * 0.95, 1, 0, hgt - 0.1, 0.22, S.accent, 'classical'); M.color = toC(S.wall); M.box([0, hgt + 0.9, 0], [span + 2.4, 1.2, 1.5], sh(S.wall, 1.08), 'tfkrl'); K.top(hgt + 1.6); }
      else if (S.crenel) { M.color = sh(c, 1.04); for (let i = 0; i < 5; i++) M.box([lerp(-span / 2 - 1, span / 2 + 1, i / 4), hgt + 0.55, 0.7], [0.6, 0.5, 0.3], null, 'tfkrl'); }
      K.top(hgt + 0.8);
    }
  }
  /** 火盆 / 烽火：亮的火 + 灯 + 烟。 */
  function brazier(K, x, y, z, r, smoke) {
    const M = K.M;
    M.color = H('#3a3134'); M.cylinder([x, y, z], r * 0.6, r, r * 0.7, 6, false, true, false);
    M.color = H('#ff9a3c'); M.emission = 0.95; M.cone([x, y + r * 0.5, z], r * 0.75, r * 1.5, 5); M.emission = 0;
    K.lamp(x, y + r * 1.4, z); if (smoke) K.smokeAt(x, y + r * 2, z);
  }
  const PROJECTS = ['irrigation', 'tuntian', 'market', 'roads', 'academy', 'drill', 'walls', 'temple', 'granary', 'forge', 'harbour', 'beacons', 'wonder'];
  /**
   * 营建的项目（建成后出现在城里）。返回 { geo, lamps, smoke, h, tris, r（占地半径） }；正面朝 +Z。
   * 'walls' = 城门外的瓮城（opts: { gw, wallH, wallT }，画在城门的本地坐标：X 沿墙、+Z 朝外）。'wonder' 交给 landmark()。
   */
  function project(id, S, opts) {
    opts = opts || {};
    const K = makeK(S, 10, 10, 4, opts, 'proj|' + id), M = K.M, f = S.family, wood = S.post || '#6e4b36';
    let r = 5;
    const dry = f === 'oasis' || f === 'persia' || f === 'arabia';
    switch (id) {
      case 'irrigation': {
        // 渠 + 水车（干旱之地：坎儿井的一串井口；尼罗：桔槔）
        r = 7;
        const ki = M.ink; M.ink = 0; M.emission = 0.08; M.color = toC(S.water); M.box([0, 0.08, 0], [13, 0.1, 1.6], null, 't'); M.emission = 0; M.ink = ki;
        M.color = mix(S.soil, S.ground, 0.4); for (const sz of [-1, 1]) M.box([0, 0.14, sz * 1.1], [13, 0.28, 0.6], null, 'tfkrl');
        if (dry) {
          for (let i = 0; i < 3; i++) { const x = -4.4 + i * 4.4; M.color = mix(S.soil, S.wall, 0.5); M.push().translate(x, 0, -3); M.lathe([[1.5, 0], [1.1, 0.7], [0.7, 0.9]], 8, false, false, false); M.color = H('#2a2422'); M.cylinder([0, 0.86, 0], 0.66, 0.66, 0.02, 8, false, false, true); M.pop(); }
          M.color = toC(S.wall2); M.box([0, 0.6, 0], [0.5, 1.2, 2.4], null, 'tfkrl'); M.color = H('#6e4b36'); M.box([0, 0.9, 0], [0.2, 1.2, 1.3], null, 'fkrl');
          K.top(1.6);
        } else if (f === 'nile') {
          M.color = H('#6e4b36'); for (const sx of [-0.4, 0.4]) M.beam([sx, 0, -2], [0, 2.6, -2], 0.16, 0.16, [0, 0, 1]);
          M.beam([-0.2, 2.2, -4], [0.2, 3.6, 0.4], 0.14, 0.14, [1, 0, 0]); M.color = H('#8a867a'); M.sphere([-0.2, 2.2, -4], [0.5, 0.5, 0.5], 5, 3, false);
          M.color = H('#6e4b36'); M.box([0.2, 2.6, 0.4], [0.05, 2.0, 0.05], null, 'fkrl'); M.color = H('#a0704a'); M.cylinder([0.2, 1.3, 0.4], 0.26, 0.34, 0.5, 6, false, true, false);
          K.top(3.8);
        } else {
          const R = 2.4;
          M.color = H('#6e4b36'); for (const sx of [-1, 1]) { M.beam([sx * 0.9, 0, -1.2], [sx * 0.9, R + 0.2, 0], 0.2, 0.2, [1, 0, 0]); M.beam([sx * 0.9, 0, 1.2], [sx * 0.9, R + 0.2, 0], 0.2, 0.2, [1, 0, 0]); }
          M.push().translate(0, R + 0.2, 0);
          M.color = H('#5a4230'); M.box([0, 0, 0], [2.2, 0.24, 0.24], null, 'tbfkrl');
          for (let i = 0; i < 8; i++) { const a0 = i / 8 * Math.PI * 2, a1 = (i + 1) / 8 * Math.PI * 2; M.color = H('#7a5a3e'); M.beam([0, 0, 0], [0, Math.sin(a0) * R, Math.cos(a0) * R], 0.5, 0.1, [1, 0, 0]); M.beam([0, Math.sin(a0) * R, Math.cos(a0) * R], [0, Math.sin(a1) * R, Math.cos(a1) * R], 0.6, 0.1, [1, 0, 0]); M.color = H('#8a6a46'); M.push().translate(0, Math.sin(a0) * R, Math.cos(a0) * R).rotate(-a0 / D2R, 0, 0); M.box([0, 0, 0.18], [0.9, 0.5, 0.06], null, 'tbfkrl'); M.pop(); }
          M.pop();
          K.top(R * 2 + 0.4);
        }
        break;
      }
      case 'tuntian': {
        // 屯田：军屯的几顶营帐 + 围起来的一方田 + 军旗
        r = 7;
        const tc = mix('#e0d4b8', K.color, 0.2);
        for (let i = 0; i < 3; i++) { if (f === 'steppe') yurt(M, S, { x: -4 + i * 4, z: -3.6, r: 1.5, h: 1.2, band: K.color, sides: 9 }); else tent(M, -4 + i * 4, -3.6, 0, tc, 1); }
        const ki = M.ink; M.ink = 0; M.color = sh(S.soil, 0.92); M.box([0, 0.05, 2], [11, 0.06, 5.4], null, 't');
        for (let i = 0; i < 6; i++) { M.wind = 0.4; M.color = i % 2 ? H('#8fb054') : H('#a0b85c'); M.quad([-5.2, 0.06, 0 + i * 0.8 - 0.3], [5.2, 0.06, 0 + i * 0.8 - 0.3], [5.2, 0.6, 0 + i * 0.8], [-5.2, 0.6, 0 + i * 0.8], [0, 0.5, -1]); M.quad([-5.2, 0.06, 0 + i * 0.8 + 0.3], [5.2, 0.06, 0 + i * 0.8 + 0.3], [5.2, 0.6, 0 + i * 0.8], [-5.2, 0.6, 0 + i * 0.8], [0, 0.5, 1]); M.wind = 0; }
        M.ink = ki;
        fenceRun(M, -5.8, -0.9, -5.8, 5, wood, 0.9); fenceRun(M, 5.8, -0.9, 5.8, 5, wood, 0.9); fenceRun(M, -5.8, 5, 5.8, 5, wood, 0.9);
        K.prop('haystack', 5, -3.2, 0, 1.1); K.prop('weapon_rack', -6.2, -2.6, 90, 0.9);
        K.flag(6.4, -1.4, 4.6, { len: 1.8, fh: 1.1 });
        break;
      }
      case 'market': {
        // 扩建市集：市门（牌楼 / 拱门）+ 两个货摊
        r = 5; archGate(K, 4.6, 4.6);
        stall(M, -4.6, -1.6, 20, 2.3, 1.7, S.stallC[0]); stall(M, 4.6, -1.6, -20, 2.3, 1.7, S.stallC[1]);
        for (const sx of [-1, 1]) K.lantern(sx * 1.7, 3.2, 0.3, 0.22);
        break;
      }
      case 'roads': {
        // 驿道：驿亭 + 里程碑 + 拴马桩与食槽
        r = 4.5;
        K.hall({ x: -1.2, z: -1, w: 4.4, d: 3, h: 2.5, open: true, cols: 3, roof: S.roof === 'dome' || S.roof === 'vault' || S.roof === 'felt' ? 'flat' : null, style: 'hip', stilt: 0, plinth: 0.3, box: true });
        M.color = H('#a8a498'); M.box([2.6, 0.9, 1.6], [0.7, 1.8, 0.3], H('#bcb8ac'), 'tfkrl'); M.color = H('#8a867a'); M.box([2.6, 0.15, 1.6], [1.0, 0.3, 0.6], null, 'tfkrl');
        M.color = toC(wood); for (const sx of [0, 1.6]) M.box([2 + sx, 0.6, -1.6], [0.16, 1.2, 0.16], null, 'tfkrl'); M.box([2.8, 1.0, -1.6], [1.9, 0.12, 0.12], null, 'tbfk');
        M.box([2.8, 0.3, -0.6], [1.6, 0.4, 0.5], H('#4a6a7a'), 'tfkrl');
        K.lantern(-1.2, 2.4, 0.9, 0.2);
        K.flag(-3.8, 1.2, 4.2, { tall: true, len: 2.2, fh: 0.6 });
        break;
      }
      case 'academy': {
        // 书院：碑亭 + 石碑 + 一对石灯
        r = 4;
        M.color = toC(S.base); M.box([0, 0.25, 0], [4.4, 0.5, 4.4], sh(S.base, 1.1), 'tfkrl');
        const ck = S.colKind || 'round';
        for (const sx of [-1, 1]) colRow(M, sx * 1.6, sx * 1.6, 1.6, 1, 0.5, 3.2, 0.18, S.accent, ck), colRow(M, sx * 1.6, sx * 1.6, -1.6, 1, 0.5, 3.2, 0.18, S.accent, ck);
        M.color = toC(S.trim); for (const rr of [0, 90, 180, 270]) { M.push().rotate(0, rr, 0); M.box([0, 3.1, 1.6], [3.5, 0.24, 0.2], null, 'tbfk'); M.pop(); }
        K.top(roofOn(M, S, { kind: S.roof === 'felt' ? 'thatch' : S.roof === 'saddle' ? 'thatch' : null, w: 3.6, d: 3.6, y: 3.22, style: S.roof === 'han' ? 'pyramid' : 'hip', domeR: 1.5, rise: S.roof === 'han' ? null : 1.4 }).ridgeY);
        M.color = H('#8a8a84'); M.box([0, 0.75, 0], [1.3, 0.5, 0.7], null, 'tfkrl'); M.color = H('#4e5652'); M.box([0, 1.9, 0], [0.9, 1.9, 0.24], H('#5e6662'), 'tfkrl');
        for (const sx of [-1, 1]) { M.color = H('#6a6e6a'); M.box([sx * 3.2, 0.8, 0.6], [0.6, 1.6, 0.2], null, 'tfkrl'); }
        for (const sx of [-1, 1]) K.lantern(sx * 1.6, 2.5, 1.9, 0.18);
        break;
      }
      case 'drill': {
        // 演武场：鼓楼 + 箭靶 + 兵器架
        r = 5;
        const tt = K.tower({ x: 0, z: -1.5, w: 3.2, levels: 2, lh: 2.8, base: 1.0 });
        M.push().translate(0, 1.0 + 2.8 + 1.0, 0.6).rotate(90, 0, 0); M.color = H('#b8452f'); M.cylinder([0, -0.5, 0], 0.9, 0.9, 1.0, 8, false, false, false); M.color = H('#e8dcc0'); M.cylinder([0, 0.5, 0], 0.86, 0.86, 0.02, 8, false, false, true); M.pop();
        target(M, -3.6, 2, 0); target(M, 3.6, 2, 0);
        K.prop('weapon_rack', -3.4, -2, 90, 0.9); K.prop('weapon_rack', 3.4, -2, 90, 0.9);
        K.flag(-2.4, 1.6, 5.4, { len: 2, fh: 1.2 }); K.flag(2.4, 1.6, 5.4, { len: 2, fh: 1.2 });
        K.top(tt.topY);
        break;
      }
      case 'walls': {
        // 增筑城墙：城门外的瓮城（两翼 + 前墙开门）；木栅 / 车阵的城用鹿砦与箭楼
        const gw = opts.gw || 8, wh = (opts.wallH || 5) * 0.82, wt = Math.min(2.4, (opts.wallT || 3) * 0.8), cw = S.cwall, dep = 11, half = gw / 2 + 3.2, zF = dep + 1.5;
        r = half + 2;
        if (cw.kind === 'palisade' || cw.kind === 'wagon') {
          const pc = cw.kind === 'wagon' ? { c: '#8a6a46', c2: '#7a5c3c' } : cw;
          for (const sx of [-1, 1]) { M.push().translate(sx * half, 0, dep / 2 + 1).rotate(0, sx * 90, 0); palisadePiece(M, dep, wh * 0.7, pc, 0, S.ground); M.pop(); K.top(watchPlatform(M, S, { x: sx * (half + 0.4), z: dep + 1.4, h: wh + 1.5, w: 2.2, roof: S.humble === 'felt' ? 'thatch' : S.humble }).topY); }
          M.color = toC(wood); for (let i = 0; i < 6; i++) { const x = lerp(-half + 1.4, half - 1.4, i / 5); if (Math.abs(x) < 2.2) continue; M.beam([x - 0.7, 0, dep + 2.6], [x + 0.5, 1.5, dep + 3.6], 0.12, 0.12, [0, 1, 0]); M.beam([x + 0.7, 0, dep + 2.6], [x - 0.5, 1.5, dep + 3.6], 0.12, 0.12, [0, 1, 0]); M.beam([x, 0, dep + 3.8], [x, 1.5, dep + 2.4], 0.12, 0.12, [0, 1, 0]); }
        } else {
          for (const sx of [-1, 1]) { M.push().translate(sx * half, 0, dep / 2 + 1.5).rotate(0, sx * 90, 0); wallPiece(M, dep, wh, wt, cw, 3); M.pop(); }
          for (const sx of [-1, 1]) { const L = half - 2.2 + wt / 2; M.push().translate(sx * (2.2 + L / 2), 0, zF); wallPiece(M, L, wh, wt, cw, 3); M.pop(); }
          M.color = toC(cw.c); M.box([0, wh - 0.5, zF], [4.6, 1.0, wt], sh(cw.c, 1.08), 'tbfk');
          for (const sx of [-1, 1]) { const t2 = tower(M, S, { x: sx * half, z: zF, w: wt + 1.6, levels: 1, lh: wh + 1.6, taper: 0.08, wall: cw.c, roof: 'flat', crenel: 1, win: false }); K.top(t2.topY); }
          for (const sx of [-1, 1]) K.lantern(sx * 2.9, Math.min(3.2, wh - 1), zF + wt / 2 + 0.4, 0.22);
        }
        K.flag(half, zF, wh + 4.6, { len: 1.8, fh: 1.1 }); K.flag(-half, zF, wh + 4.6, { len: 1.8, fh: 1.1 });
        break;
      }
      case 'temple': {
        // 祠庙：钟亭 + 香炉（各城系换成自己的供物）
        r = 4;
        if (f === 'hua' || f === 'han3' || f === 'wa' || f === 'nanhai') {
          const hh = 3.0;
          M.color = toC(S.base); M.box([-2, 0.2, 0], [3.2, 0.4, 3.2], sh(S.base, 1.1), 'tfkrl');
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) { M.color = toC(S.accent); M.box([-2 + sx * 1.2, 0.4 + hh / 2, sz * 1.2], [0.22, hh, 0.22], null, 'fkrl'); }
          K.top(roofOn(M, S, { kind: S.roof === 'saddle' ? 'thatch' : null, w: 2.8, d: 2.8, y: 0.4 + hh, cx: -2, style: S.roof === 'han' ? 'pyramid' : 'hip', rise: S.roof === 'han' ? null : 1.3 }).ridgeY);
          M.color = H('#6a7a5a'); M.push().translate(-2, 0, 0); M.lathe([[0.3, 2.9], [0.55, 2.4], [0.62, 1.5], [0.7, 1.4]], 7, false, true, false); M.pop();
        } else if (f === 'indic' || f === 'oasis') { for (let i = 0; i < 3; i++) { M.push().translate(-3 + i * 1.5, 0, -1.4); const c = toC(S.dome || '#ece6d8'); M.color = toC(S.base); M.box([0, 0.25, 0], [1.3, 0.5, 1.3], null, 'tfkrl'); M.color = c; M.lathe([[0.55, 0.5], [0.55, 0.8], [0.4, 1.25], [0.12, 1.45]], 7, false, false, true); M.color = H('#e3b34c'); M.box([0, 1.75, 0], [0.1, 0.6, 0.1], null, 'tfkrl'); M.pop(); } K.top(2.2); }
        else if (f === 'nile') { for (const sx of [-1, 1]) { M.color = H('#c9a877'); M.push().translate(sx * 2.6, 0, 0); M.taperedBox([0, 0, 0], [0.9, 5.4, 0.9], 0.45, 0.45); M.color = H('#e3b34c'); M.cone([0, 5.4, 0], 0.36, 0.7, 4); M.pop(); } K.top(6.2); }
        else if (f === 'north') { menhir(M, -2.4, -0.6, 3.4, 1.2, '#8a8a84', 10); menhir(M, -0.6, -1.8, 2.6, 1.0, '#7a7a76', 40); K.top(3.6); }
        else if (f === 'steppe') { for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; flag(M, -1.6 + Math.cos(a) * 2, 0, -0.6 + Math.sin(a) * 2, 4, pick(['#3e6a9a', '#e8e2d2', '#b8452f', '#4f7a4a', '#c99a2e'], i), { tall: true, len: 1.8, fh: 0.5 }); } K.top(4.4); }
        else { for (const sx of [-1, 1]) { colRow(M, sx * 2.4, sx * 2.4, -1, 1, 0, 3.6, 0.26, S.accent, 'classical'); M.color = H('#d8a838'); M.sphere([sx * 2.4, 3.9, -1], [0.3, 0.3, 0.3], 5, 3, false); } K.top(4.3); }
        // 香炉 / 火坛
        M.color = toC(S.base); M.box([1.2, 0.3, 0.6], [1.5, 0.6, 1.5], sh(S.base, 1.1), 'tfkrl');
        M.color = H('#5a5a52'); M.push().translate(1.2, 0, 0.6); M.lathe([[0.2, 0.6], [0.6, 1.0], [0.7, 1.5], [0.55, 1.6]], 7, false, false, false); M.pop();
        brazier(K, 1.2, 1.5, 0.6, 0.4, true);
        break;
      }
      case 'granary': {
        // 常平仓：两座大仓 + 粮袋 + 量斗的旗
        r = 5.5;
        const kind = f === 'steppe' ? 'yurt' : (f === 'wa' || f === 'nanhai' || f === 'han3') ? 'raised' : (f === 'persia' || f === 'oasis' || f === 'indic') ? 'vault' : (f === 'nile' || f === 'north') ? 'round' : 'hall';
        silo(K, -2.8, -1.4, kind, true); silo(K, 2.8, -1.4, kind, true);
        K.prop('sacks', 0, 2.2, 20, 1.3); K.prop('sacks', -2.6, 2.6, 70, 1.1); K.prop('crate', 2.6, 2.6, 15, 1.2);
        K.flag(4.8, 2.4, 4.6, { color: '#c99a2e', tall: true, len: 2.2, fh: 0.6 });
        break;
      }
      case 'forge': {
        // 冶铁工坊：高炉 + 风箱棚 + 矿堆
        r = 5;
        M.color = mix(S.base, '#6a5a50', 0.5); M.push().translate(-1.4, 0, -1.2); M.jitterAll = true; M.taperedBox([0, 0, 0], [3.4, 5.6, 3.4], 0.32, 0.32); M.jitterAll = false;
        M.color = H('#4a4248'); M.box([0, 5.75, 0], [2.5, 0.3, 2.5], null, 'tbfkrl');
        M.color = H('#ff8a30'); M.emission = 0.95; M.box([0, 0.7, 1.62], [0.9, 0.9, 0.06], null, 'f'); M.quad([-0.3, 0.05, 1.7], [0.3, 0.05, 1.7], [0.3, 0.05, 3.2], [-0.3, 0.05, 3.2], [0, 1, 0]); M.emission = 0; M.pop();
        K.lamp(-1.4, 1.2, 1.2); K.smokeAt(-1.4, 6.2, -1.2); K.top(6.0);
        K.hall({ x: 2.8, z: -1.6, w: 3.6, d: 3, h: 2.4, open: true, cols: 2, roof: S.roof === 'dome' || S.roof === 'vault' || S.roof === 'felt' ? 'flat' : null, style: 'gable', stilt: 0, plinth: 0.1, box: true });
        M.color = H('#4a3a36'); M.push().translate(3, 0, 2.4); M.lathe([[1.3, 0], [0.7, 0.7], [0.1, 1.0]], 6, false, false, true); M.pop();
        M.color = H('#7a6a5a'); M.push().translate(0.6, 0, 3); M.lathe([[1.0, 0], [0.5, 0.6], [0.1, 0.8]], 6, false, false, true); M.pop();
        break;
      }
      case 'harbour': {
        // 港口：灯塔 + 长栈桥 + 一条大船（画在港的本地坐标：−Z 朝水）
        r = 8;
        const lt = tower(M, S, { x: 0, z: -3, w: 2.8, levels: 3, lh: 3.0, taper: 0.1, shrink: 0.9, roof: 'flat', win: false, wall: S.cwall && S.cwall.kind !== 'palisade' && S.cwall.kind !== 'wagon' ? S.cwall.c : S.wall, base: 0.8, crenel: 1 });
        brazier(K, 0, lt.topY - 0.2, -3, 0.6, false); K.top(lt.topY + 1.2);
        M.color = toC(S.floor || '#8a6a46'); M.box([5, 0.45, -8], [2.2, 0.16, 12], sh(S.floor || '#8a6a46', 1.12), 'tbfkrl');
        M.color = toC(wood); for (let i = 0; i < 5; i++) for (const sx of [-1, 1]) M.box([5 + sx * 1.0, -0.2, -3 - i * 2.6], [0.22, 1.6, 0.22], null, 'fkrl');
        mooredBoat(M, 8.2, -9, 90, 9, '#7a5a3e', 5);
        break;
      }
      case 'beacons': {
        // 烽燧：土台上的烽火台 + 柴堆
        r = 4;
        M.color = mix(S.ground, S.soil, 0.5); M.lathe([[4.2, 0], [3.2, 1.0], [2.8, 1.2]], 8, false, false, true);
        const cc = S.cwall && S.cwall.kind !== 'palisade' && S.cwall.kind !== 'wagon' ? S.cwall.c : mix(S.wall, S.soil, 0.4);
        if (WOODY(S) || f === 'steppe') K.top(watchPlatform(M, S, { x: 0, y: 1.2, z: 0, h: 5.5, w: 2.6, roof: 'thatch' }).topY);
        else { const t2 = tower(M, S, { x: 0, y: 1.2, z: 0, w: 3.4, levels: 1, lh: 5.2, taper: 0.22, wall: cc, roof: 'flat', crenel: 1, win: false }); brazier(K, 0, t2.topY - 0.3, 0, 0.7, true); K.top(t2.topY + 1.4); M.color = toC(wood); M.beam([1.9, 1.2, 0.4], [1.45, 6.2, 0.4], 0.5, 0.08, [1, 0, 0]); }
        if (WOODY(S) || f === 'steppe') brazier(K, 2.6, 1.2, 0.5, 0.7, true);
        K.prop('woodpile', -2.6, 1.0, 30, 1.2);
        K.flag(-1.2, 2.4, 5.2, { len: 1.6, fh: 1.0 });
        break;
      }
      default: return landmark('wonder', S, opts);
    }
    const out = K.out(); out.r = r;
    return out;
  }

  // ====================================================================== 地标 ==
  // 29 座城的地标各归一种做法（kind），没有专门做法的按城系给一座纪念物；营建的「奇观」也走这里（id = 'wonder'）。
  const LM_KIND = {
    baimasi: 'pagoda', weiyang: 'terrace', jinguan: 'brocade', tieguan: 'works', tombs: 'tombs', ritual: 'ritual', ingots: 'works', jade: 'jade', horses: 'horses',
    kanishka: 'stupaTower', dharmarajika: 'stupa', palisade: 'woodcity', dagoba: 'stupa', ships: 'ships', iwan: 'iwan', nisa: 'iwan', hatra: 'iwan', bel: 'temple', dam: 'dam',
    stelae: 'stelae', pyramids: 'pyramids', colosseum: 'arena', pharos: 'pharos', celsus: 'library', baths: 'baths', forum: 'temple', colonnade: 'colonnade', broch: 'broch', tara: 'tara',
  };
  const WONDER_KIND = { hua: 'pagoda', han3: 'tombs', wa: 'ritual', steppe: 'greatyurt', oasis: 'stupa', indic: 'stupaTower', persia: 'iwan', arabia: 'temple', nile: 'pyramids', roman: 'arena', north: 'circle', nanhai: 'prasat' };
  function landmark(id, S, opts) {
    opts = opts || {};
    const K = makeK(S, 16, 16, 4, opts, 'lm|' + id), M = K.M, f = S.family;
    const kind = LM_KIND[id] || WONDER_KIND[f] || 'pagoda', stone = toC(S.cwall && S.cwall.kind !== 'palisade' && S.cwall.kind !== 'wagon' ? S.cwall.c : S.base), gold = H('#e3b34c');
    pave(M, -8, -8, 8, 8, mix(S.pave, S.yard, 0.4));
    switch (kind) {
      case 'pagoda': {
        yardWall(M, S, 15, 15, 1.8, { gap: 4 });
        K.hall({ x: 0, z: 3.2, w: 8, d: 4, h: 3, door: 'wide', style: 'xieshan', detail: 'mid', plinth: 0.6 });
        const tw = K.tower({ x: 0, z: -3.6, w: 5, levels: 5, lh: 2.5, base: 1.2, shrink: 0.86 });
        M.color = gold; M.segment([0, tw.topY - 0.3, -3.6], [0, tw.topY + 2.2, -3.6], 0.12, 0.04, 5); for (let i = 0; i < 3; i++) M.cylinder([0, tw.topY + 0.3 + i * 0.5, -3.6], 0.5 - i * 0.12, 0.4 - i * 0.1, 0.1, 6, false, true, true);
        K.top(tw.topY + 2.2);
        for (const sx of [-1, 1]) { K.prop('stele', sx * 5.5, 5, 0, 1); K.lantern(sx * 2.2, 2.6, 7.3, 0.24); }
        break;
      }
      case 'terrace': {
        M.color = toC(S.cwall.c || S.base); M.jitterAll = true; M.push(); M.taperedBox([0, 0, -1.5], [15, 2.6, 11], 0.08, 0.1); M.pop(); M.jitterAll = false;
        M.color = sh(S.base, 1.0); for (let i = 0; i < 5; i++) M.box([0, 0.26 + i * 0.52, 4.4 + (4 - i) * 0.6], [5, 0.52, 0.62], sh(S.base, 1.1), 'tfrl');
        grand(K, { x: 0, y: 2.6, z: -2, w: 11, d: 6.5, h: 3.8, s: 4 });
        for (const sx of [-1, 1]) K.tower({ x: sx * 6.6, z: 6.6, w: 2.4, levels: 3, lh: 2.6, base: 1.6 });
        for (const sx of [-1, 1]) K.flag(sx * 3.4, 7.4, 6.5, { len: 2.2, fh: 1.4 });
        break;
      }
      case 'brocade': case 'works': {
        K.hall({ x: -3, z: -4, w: 8, d: 4.6, h: 3, style: 'gable', door: 'wide' });
        if (kind === 'brocade') {
          for (let i = 0; i < 4; i++) { const z = 0.5 + i * 1.9; M.color = H('#6e4b36'); for (const sx of [-6, 0]) M.box([sx, 1.4, z], [0.14, 2.8, 0.14], null, 'tfkrl'); M.box([-3, 2.75, z], [6.4, 0.1, 0.1], null, 'tbfk'); const c = H(['#b8452f', '#c99a2e', '#3e6a9a', '#7a4a8a'][i]); M.wind = 0.5; M.windGradient = true; M.windY0 = 0.9; M.windY1 = 2.7; for (let k = 0; k < 3; k++) { M.quad([-5.6 + k * 2, 2.7, z + 0.02], [-4.0 + k * 2, 2.7, z + 0.02], [-4.0 + k * 2, 0.9, z + 0.02], [-5.6 + k * 2, 0.9, z + 0.02], [0, 0, 1], sh(c, 0.95 + 0.08 * k)); M.quad([-5.6 + k * 2, 2.7, z - 0.02], [-4.0 + k * 2, 2.7, z - 0.02], [-4.0 + k * 2, 0.9, z - 0.02], [-5.6 + k * 2, 0.9, z - 0.02], [0, 0, -1], sh(c, 0.8)); } M.wind = 0; M.windGradient = false; }
          const ki = M.ink; M.ink = 0; M.emission = 0.07; M.color = toC(S.water); M.box([4.6, 0.06, 1], [3, 0.1, 13], null, 't'); M.emission = 0; M.ink = ki;
        } else {
          for (let i = 0; i < 3; i++) { const x = 3.2 + (i % 2) * 2.6, z = -4.6 + i * 4; M.color = mix(S.base, '#6a5a50', 0.5); M.push().translate(x, 0, z); M.jitterAll = true; M.taperedBox([0, 0, 0], [2.8, 4.6 + i * 0.5, 2.8], 0.3, 0.3); M.jitterAll = false; M.color = H('#ff8a30'); M.emission = 0.95; M.box([0, 0.6, 1.36], [0.8, 0.8, 0.06], null, 'f'); M.emission = 0; M.pop(); K.smokeAt(x, 5 + i * 0.5, z); K.lamp(x, 1, z + 2); K.top(5.2 + i * 0.5); }
          for (let i = 0; i < 5; i++) { M.color = H(id === 'ingots' ? '#5a5a62' : '#4a3a36'); M.box([-5 + i * 1.5, 0.3, 3.4 + (i % 2) * 1.2], [1.0, 0.6, 0.7], H('#6a6a72'), 'tfkrl'); }
          K.prop('cart', -2, 5.4, 60, 0.9);
        }
        K.flag(6.8, 6.8, 5.2, { tall: true, len: 2.4, fh: 0.7 });
        break;
      }
      case 'tombs': { for (const [x, z, w, n] of [[-2, -1.5, 9.5, 5], [4.8, 4.4, 5, 3]]) for (let i = 0; i < n; i++) { M.jitterAll = true; M.color = H(i % 2 ? '#a6a296' : '#96928a'); M.box([x, 0.45 + i * 0.9, z], [w - i * 1.5, 0.9, w - i * 1.5], H('#b4b0a4'), 'tfkrl'); M.jitterAll = false; } M.color = H('#8a867a'); M.box([-2, 4.9, -1.5], [2.2, 0.8, 2.2], H('#9a968a'), 'tfkrl'); K.top(5.4); for (const sx of [-1, 1]) K.prop('stele', sx * 2 - 2, 5.6, 0, 1); break; }
      case 'ritual': {
        const r = hall(M, S, { x: 0, z: -1, w: 11, d: 6.5, h: 3.2, stilt: 2.2, roof: 'saddle', rise: 5.5, sweep: (S.sweep || 0.4) + 0.5, rake: 1.4, win: 2, door: 'wide', noFrame: true }); K.top(r.topY);
        K.top(watchPlatform(M, S, { x: 6, z: 5.6, h: 7, w: 2.6, roof: 'saddle' }).topY);
        fenceRun(M, -7.6, 7.6, -2, 7.6, S.post || '#6a4e36', 1.4); fenceRun(M, 2, 7.6, 3.6, 7.6, S.post || '#6a4e36', 1.4);
        for (const sx of [-1, 1]) K.flag(sx * 6.4, -6, 5.6, { tall: true, len: 2.6, fh: 0.7, color: '#b8452f' });
        break;
      }
      case 'jade': {
        const ki = M.ink; M.ink = 0; M.emission = 0.08; M.color = toC(S.water); for (let i = 0; i < 6; i++) M.box([-6.4 + i * 2.5, 0.06, Math.sin(i * 1.1) * 2.4], [2.9, 0.1, 4.4], null, 't'); M.emission = 0; M.ink = ki;
        for (let i = 0; i < 9; i++) { const x = -6 + i * 1.5, z = Math.sin(i * 1.1 * 0.6) * 2.6 + (i % 2 ? 3 : -3.2); M.color = H(i % 3 ? '#8fbf9a' : '#e8f0e0'); M.sphere([x, 0.3, z], [0.6 + (i % 3) * 0.2, 0.45, 0.5], 5, 3, false); }
        K.hall({ x: 4.6, z: -5.4, w: 5, d: 3.4, h: 2.6, open: true, cols: 3, roof: 'flat', stilt: 0 });
        K.flag(-6.6, -6, 4.6, { tall: true, len: 2.2, fh: 0.6, color: '#4f8a6a' });
        break;
      }
      case 'horses': {
        const wood = S.post || '#6e4b36'; fenceRun(M, -7.4, -7.4, 7.4, -7.4, wood, 1.3); fenceRun(M, -7.4, -7.4, -7.4, 7.4, wood, 1.3); fenceRun(M, 7.4, -7.4, 7.4, 7.4, wood, 1.3); fenceRun(M, -7.4, 7.4, -2, 7.4, wood, 1.3); fenceRun(M, 2, 7.4, 7.4, 7.4, wood, 1.3);
        const hg = animal('horse');
        for (const [x, z, yaw] of [[-3.6, -2, 30], [3.4, -3, -40], [0, 2.6, 80]]) { M.color = toC(S.base); M.box([x, 0.5, z], [1.6, 1.0, 2.6], sh(S.base, 1.1), 'tfkrl'); M.push().translate(x, 1.0, z).rotate(0, yaw, 0).scale(1.25); M.appendGeometry(hg); M.pop(); }
        K.top(4); K.hall({ x: -4.6, z: -5.6, w: 5, d: 2.8, h: 2.4, open: true, cols: 3, roof: 'flat', stilt: 0 });
        K.flag(6.4, 6.4, 5.4, { len: 2, fh: 1.2, color: gold });
        break;
      }
      case 'stupa': case 'stupaTower': {
        M.color = toC(S.base); M.box([0, 0.3, 0], [15, 0.6, 15], sh(S.base, 1.1), 'tfkrl');
        M.push().translate(0, 0.6, 0);
        if (kind === 'stupa') { const r = PP.stupa(M, { r: 4.6, color: toC(S.dome || '#ece6d8'), stone: toC(S.base), gold }); K.top(r.top + 0.6); }
        else {
          M.color = toC(S.base); M.box([0, 1.2, 0], [9, 2.4, 9], sh(S.base, 1.1), 'tfkrl');
          let y = 2.4, w = 6.4; for (let i = 0; i < 6; i++) { M.color = i % 2 ? toC(S.wall) : sh(S.wall, 1.1); M.box([0, y + 1.1, 0], [w, 2.2, w], null, 'fkrl'); M.color = toC(S.trim); M.box([0, y + 2.3, 0], [w + 0.6, 0.24, w + 0.6], null, 'tbfkrl'); y += 2.4; w *= 0.84; }
          M.color = gold; M.segment([0, y, 0], [0, y + 4, 0], 0.16, 0.05, 5); for (let i = 0; i < 6; i++) M.cylinder([0, y + 0.4 + i * 0.5, 0], 1.1 - i * 0.15, 0.95 - i * 0.14, 0.1, 8, false, true, true);
          K.top(y + 4.6);
        }
        M.pop();
        for (const r of [0, 90, 180, 270]) { M.push().rotate(0, r, 0); M.color = toC(S.base); for (const sx of [-1, 1]) M.box([sx * 1.2, 2.2, 7.2], [0.36, 3.2, 0.36], null, 'tfkrl'); M.box([0, 3.5, 7.2], [3.6, 0.3, 0.4], null, 'tbfkrl'); M.pop(); }
        for (const sx of [-1, 1]) K.lantern(sx * 1.2, 2.4, 7.6, 0.22);
        break;
      }
      case 'woodcity': {
        for (const sx of [-1, 1]) { M.push().translate(sx * 5, 0, 0).rotate(0, sx * 90, 0); palisadePiece(M, 14, 4.6, { c: '#8a6a46', c2: '#7a5c3c' }, 0, S.ground); M.pop(); K.top(watchPlatform(M, S, { x: sx * 5, z: 6.4, h: 7, w: 2.6, roof: 'thatch' }).topY); K.top(watchPlatform(M, S, { x: sx * 5, z: -6.4, h: 7, w: 2.6, roof: 'thatch' }).topY); }
        M.color = H('#6e4b36'); M.box([0, 5.6, 6.4], [10, 0.4, 0.5], null, 'tbfkrl'); K.flag(0, 6.4, 8, { len: 2.2, fh: 1.3 });
        break;
      }
      case 'ships': { K.prop('galley', 0, -1, 20, 0.62); K.hall({ x: -4.6, z: 5, w: 5.4, d: 3.4, h: 2.8, door: 'wide', style: 'gable' }); K.prop('crate', 1, 5.4, 10, 1.4); K.prop('jar', 2.6, 5.8, 0, 1.4); K.prop('barrel', 4, 5.2, 0, 1.3); K.top(6); K.flag(6.6, 6.6, 5.4, { color: '#b8452f', len: 2, fh: 1.2 }); break; }
      case 'iwan': {
        const c = toC(S.wall), W = 14, Hh = 9.5, aw = 5.2;
        M.jitterAll = true; M.color = c;
        for (const sx of [-1, 1]) M.box([sx * (aw / 2 + (W - aw) / 4), Hh / 2, -2], [(W - aw) / 2, Hh, 4], null, 'tfkrl');
        M.box([0, Hh - 0.7, -2], [aw, 1.4, 4], null, 'tfk'); M.jitterAll = false;
        M.color = sh(c, 0.5); M.quad([-aw / 2, 0, -3.6], [aw / 2, 0, -3.6], [aw / 2, Hh - 1.4, -3.6], [-aw / 2, Hh - 1.4, -3.6], [0, 0, 1]);
        M.color = c; for (let i = 0; i < 6; i++) { const a0 = i / 6 * Math.PI, a1 = (i + 1) / 6 * Math.PI, r = aw / 2, y0 = Hh - 1.4 - r * 1.3; for (const [aa, bb] of [[a0, a1]]) { M.quad([Math.cos(aa) * r, y0 + Math.sin(aa) * r * 1.3, 0.02], [Math.cos(bb) * r, y0 + Math.sin(bb) * r * 1.3, 0.02], [Math.cos(bb) * r, Hh - 1.4, 0.02], [Math.cos(aa) * r, Hh - 1.4, 0.02], [0, 0, 1], sh(c, 1.02)); } }
        M.color = toC(S.accent); M.box([0, Hh + 0.15, -2], [W + 0.4, 0.3, 4.3], null, 'tbfkrl');
        for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) for (let j = 0; j < 2; j++) win(M, S, sx * (aw / 2 + 1.1 + j * 1.9), 1.8 + k * 2.6, 0, 0.9, 1.5, { arch: true, dark: true, plain: true });
        if (id === 'hatra' || id === 'nisa') { const dd = PP.dome(M, { c: [0, 6, -7], r: 3, drumH: 0.8, shape: 'hemi', color: toC(S.dome || S.wall), drum: c, finial: gold, sides: 10 }); M.color = c; M.box([0, 3, -7], [7, 6, 5], null, 'fkrl'); K.top(dd.top); }
        else { M.color = c; M.box([0, 3.4, -6], [W * 0.8, 6.8, 4], sh(c, 1.06), 'tfkrl'); }
        K.top(Hh + 0.4); for (const sx of [-1, 1]) { brazier(K, sx * 4.6, 0.6, 2.4, 0.5, false); M.color = toC(S.base); M.box([sx * 4.6, 0.3, 2.4], [0.9, 0.6, 0.9], null, 'tfkrl'); K.flag(sx * 7.2, 4, 6.4, { tall: true, len: 2.8, fh: 0.7 }); }
        break;
      }
      case 'temple': case 'library': {
        const ph = 1.4, w = 9, d = kind === 'library' ? 6 : 12, ch = kind === 'library' ? 4.2 : 5.4, zc = kind === 'library' ? -3 : -0.5, wallC = toC(S.wall);
        M.color = toC(S.base); M.box([0, ph / 2, zc], [w + 1.6, ph, d + 1.6], sh(S.base, 1.1), 'tfkrl');
        for (let i = 0; i < 4; i++) M.box([0, ph * (i + 0.5) / 4, zc + d / 2 + 0.8 + (3.5 - i) * 0.42], [w * 0.7, ph / 4, 0.44], sh(S.base, 1.1), 'tfrl');
        M.jitterAll = true; M.color = wallC; M.box([0, ph + ch / 2, zc - 0.6], [w - 2.4, ch, d - 3.4], null, 'fkrl'); M.jitterAll = false;
        doorway(M, S, 0, ph, zc - 0.6 + (d - 3.4) / 2, 1.8, 3, {});
        colRow(M, -w / 2 + 0.5, w / 2 - 0.5, zc + d / 2 - 0.5, 6, ph, ph + ch, 0.34, S.accent, 'classical');
        if (kind === 'temple') { colRow(M, -w / 2 + 0.5, w / 2 - 0.5, zc - d / 2 + 0.5, 6, ph, ph + ch, 0.34, S.accent, 'classical'); for (const sx of [-1, 1]) { M.push().rotate(0, 90, 0); colRow(M, -(zc + d / 2 - 2.5), -(zc - d / 2 + 2.5), sx * (w / 2 - 0.5), 4, ph, ph + ch, 0.34, S.accent, 'classical'); M.pop(); } }
        M.color = toC(S.accent); M.box([0, ph + ch + 0.3, zc], [w + 0.3, 0.6, d + 0.3], null, 'tbfkrl');
        if (kind === 'library') { colRow(M, -w / 2 + 0.5, w / 2 - 0.5, zc + d / 2 - 0.5, 6, ph + ch + 0.6, ph + ch + 4, 0.28, S.accent, 'classical'); M.color = wallC; M.box([0, ph + ch + 2.3, zc - 0.6], [w - 2.4, 3.4, d - 3.4], null, 'fkrl'); for (let i = 0; i < 3; i++) win(M, S, -2.2 + i * 2.2, ph + ch + 2.4, zc - 0.6 + (d - 3.4) / 2, 0.9, 1.4, { arch: true, dark: true }); M.color = toC(S.accent); M.box([0, ph + ch + 4.3, zc], [w + 0.3, 0.6, d + 0.3], null, 'tbfkrl'); K.top(ph + ch + 4.8); for (const sx of [-1.5, -0.5, 0.5, 1.5]) { M.color = H('#e8e2d2'); M.box([sx * 2.2, ph + 1.1, zc + d / 2 - 1.7], [0.5, 1.8, 0.4], null, 'tfkrl'); } }
        else if (f === 'roman') K.top(roofOn(M, S, { kind: 'terra', w: w + 0.2, d: d + 0.2, y: ph + ch + 0.6, style: 'gable', rise: 2.0, detail: 'mid' }).ridgeY);
        else { K.top(flatTop(M, { w: w + 0.2, d: d + 0.2, y: ph + ch + 0.6, cz: zc, color: wallC, parapet: 0.5, crenel: 2 }).ridgeY); }
        for (const sx of [-1, 1]) { M.color = toC(S.base); M.box([sx * 6.4, 0.8, 5.6], [1.2, 1.6, 1.2], sh(S.base, 1.1), 'tfkrl'); brazier(K, sx * 6.4, 1.6, 5.6, 0.45, false); }
        break;
      }
      case 'dam': {
        M.jitterAll = true; M.color = stone; M.push().translate(0, 0, -1); M.taperedBox([0, 0, 0], [16, 4.4, 4], 0.02, 0.45); M.pop(); M.jitterAll = false;
        for (const sx of [-1, 1]) { K.top(tower(M, S, { x: sx * 6.2, z: -1, w: 3.4, levels: 1, lh: 5.6, taper: 0.1, wall: stone, roof: 'flat', crenel: 1, win: false }).topY); M.color = H('#33261f'); M.box([sx * 2.2, 1.0, 1.02], [1.2, 1.8, 0.06], null, 'f'); }
        const ki = M.ink; M.ink = 0; M.emission = 0.08; M.color = toC(S.water); M.box([0, 3.6, -5.6], [16, 0.1, 5.2], null, 't'); for (const sx of [-1, 1]) M.box([sx * 2.2, 0.06, 4.6], [1.6, 0.1, 7], null, 't'); M.emission = 0; M.ink = ki;
        M.color = mix(S.ground, S.soil, 0.5); for (const sx of [-1, 1]) M.box([sx * 8.2, 1.9, -5.6], [0.8, 3.8, 5.4], null, 'tfkrl'); M.box([0, 1.9, -8.2], [16, 3.8, 0.6], null, 'tkrl');
        break;
      }
      case 'stelae': { for (const [x, z, hh] of [[-4, -3, 12], [0, -1, 9], [3.6, -3.6, 7], [5.4, 1, 5], [-5.6, 2, 4.4], [1.6, 3.6, 3.6]]) { M.color = H('#8a8a84'); M.box([x, 0.25, z], [2.2, 0.5, 1.8], H('#9a9a94'), 'tfkrl'); M.color = H('#a8a49c'); M.push().translate(x, 0.5, z); M.taperedBox([0, 0, 0], [1.2, hh, 0.7], 0.12, 0.12); M.color = H('#33261f'); for (let k = 0; k < Math.floor(hh / 2); k++) M.box([0, 1.2 + k * 1.8, 0.33], [0.5, 0.7, 0.04], null, 'f'); M.pop(); M.color = H('#b8b4ac'); M.push().translate(x, hh + 0.5, z).rotate(90, 0, 0); M.cylinder([0, -0.3, 0], 0.55, 0.55, 0.6, 8, false, true, true); M.pop(); K.top(hh + 1.2); } break; }
      case 'pyramids': { for (const [x, z, w] of [[-3.6, -2.6, 6.4], [3, -3.4, 5.2], [4.6, 2.6, 4.2], [-1.4, 4, 3.6]]) { M.push().translate(x, 0, z); M.jitterAll = true; M.color = H('#b8845a'); M.taperedBox([0, 0, 0], [w, w * 1.25, w], 0.96, 0.96); M.jitterAll = false; M.color = H('#c9a877'); M.box([0, w * 0.22, w / 2 + 0.7], [w * 0.42, w * 0.44, 1.4], H('#d8b888'), 'tfkrl'); M.color = H('#33261f'); M.box([0, w * 0.14, w / 2 + 1.41], [w * 0.14, w * 0.26, 0.04], null, 'f'); M.color = gold; M.cone([0, w * 1.2, 0], 0.14 * w * 0.3 + 0.1, 0.5, 4); M.pop(); K.top(w * 1.25 + 0.5); } break; }
      case 'arena': {
        const rx = 7.4, rz = 5.8, n = 20;
        for (let lv = 0; lv < 3; lv++) {
          const y0 = lv * 2.6, k = 1 - lv * 0.035;
          for (let i = 0; i < n; i++) {
            const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, am = (a0 + a1) / 2, p0 = [Math.cos(a0) * rx * k, Math.sin(a0) * rz * k], p1 = [Math.cos(a1) * rx * k, Math.sin(a1) * rz * k], out = [Math.cos(am), 0, Math.sin(am)];
            M.color = sh(S.wall, 0.96 + 0.06 * ((i + lv) % 2)); M.quad([p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p1[0], y0 + 2.6, p1[1]], [p0[0], y0 + 2.6, p0[1]], out);
            const m0 = [lerp(p0[0], p1[0], 0.28), lerp(p0[1], p1[1], 0.28)], m1 = [lerp(p0[0], p1[0], 0.72), lerp(p0[1], p1[1], 0.72)], e = 0.03;
            M.color = H('#3a2e2a'); M.quad([m0[0] + out[0] * e, y0 + 0.2, m0[1] + out[2] * e], [m1[0] + out[0] * e, y0 + 0.2, m1[1] + out[2] * e], [m1[0] + out[0] * e, y0 + 1.7, m1[1] + out[2] * e], [m0[0] + out[0] * e, y0 + 1.7, m0[1] + out[2] * e], out);
            M.triangleFacing([m0[0] + out[0] * e, y0 + 1.7, m0[1] + out[2] * e], [m1[0] + out[0] * e, y0 + 1.7, m1[1] + out[2] * e], [(m0[0] + m1[0]) / 2 + out[0] * e, y0 + 2.2, (m0[1] + m1[1]) / 2 + out[2] * e], out);
          }
          M.color = toC(S.accent); M.band([0, 0, 0], rx * k + 0.12, rx * k + 0.12, y0 + 2.5, y0 + 2.7, n, rz / rx);
        }
        M.color = sh(S.wall, 0.8); for (let i = 0; i < n; i++) { const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2; M.quad([Math.cos(a0) * rx * 0.9, 7.7, Math.sin(a0) * rz * 0.9], [Math.cos(a1) * rx * 0.9, 7.7, Math.sin(a1) * rz * 0.9], [Math.cos(a1) * rx * 0.45, 0.6, Math.sin(a1) * rz * 0.45], [Math.cos(a0) * rx * 0.45, 0.6, Math.sin(a0) * rz * 0.45], [-Math.cos((a0 + a1) / 2), 1, -Math.sin((a0 + a1) / 2)], sh(S.wall, 0.78 + 0.06 * (i % 2))); }
        M.color = H('#d8c08a'); M.cylinder([0, 0.5, 0], rx * 0.45, rx * 0.45, 0.1, n, false, false, true);
        K.top(8.2); for (const sx of [-1, 1]) K.flag(sx * 7.6, 6.6, 5, { len: 1.8, fh: 1.1, color: '#b8452f' });
        break;
      }
      case 'pharos': {
        M.color = toC(S.base); M.box([0, 0.6, 0], [11, 1.2, 11], sh(S.base, 1.1), 'tfkrl');
        M.jitterAll = true; M.color = toC(S.wall); M.push().translate(0, 1.2, 0); M.taperedBox([0, 0, 0], [6.4, 9, 6.4], 0.16, 0.16); M.pop(); M.jitterAll = false;
        M.color = toC(S.accent); M.box([0, 10.35, 0], [6.0, 0.3, 6.0], null, 'tbfkrl');
        M.color = sh(S.wall, 1.04); M.cylinder([0, 10.5, 0], 2.0, 1.7, 5, 8, false, false, true); M.color = toC(S.accent); M.cylinder([0, 15.5, 0], 2.0, 2.0, 0.3, 8, false, true, true);
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; colRow(M, Math.cos(a) * 1.3, Math.cos(a) * 1.3, Math.sin(a) * 1.3, 1, 15.8, 17.6, 0.14, S.accent, 'round'); }
        M.color = TERRA.tile; M.cone([0, 17.6, 0], 1.7, 1.4, 8); brazier(K, 0, 15.8, 0, 0.7, true);
        for (const r of [0, 90, 180, 270]) { M.push().rotate(0, r, 0); for (let k = 0; k < 3; k++) win(M, S, 0, 3.4 + k * 2.4, 3.2 - (2.2 + k * 2.4) * 0.057, 0.7, 1.0, { dark: true, plain: true }); M.pop(); }
        K.top(19.2);
        break;
      }
      case 'baths': {
        for (const [x, z, r] of [[-3.6, -2, 3.2], [3.6, -2, 3.2], [0, -4.6, 2.4]]) { M.color = toC(S.wall); M.box([x, 2.2, z], [r * 2, 4.4, r * 2], null, 'fkrl'); const dd = PP.dome(M, { c: [x, 4.4, z], r: r * 0.92, drumH: 0.4, shape: 'low', color: TERRA.tile, drum: toC(S.wall), finial: null, sides: 10 }); K.top(dd.top); }
        K.hall({ x: 0, z: 2.6, w: 13, d: 4.4, h: 4, open: true, cols: 7, roof: 'terra', style: 'gable' });
        const ki = M.ink; M.ink = 0; M.emission = 0.08; M.color = toC(S.water); M.box([0, 0.08, 6.4], [9, 0.1, 2.4], null, 't'); M.emission = 0; M.ink = ki; M.color = toC(S.base); M.box([0, 0.15, 6.4], [9.8, 0.3, 3.2], null, 'fkrl');
        K.smokeAt(0, 5.6, -4.6);
        break;
      }
      case 'colonnade': {
        for (const sx of [-1, 1]) { colRow(M, sx * 3, sx * 3, 0, 1, 0, 0, 0.3, S.accent, 'classical'); M.push().rotate(0, 90, 0); colRow(M, -7, 7, sx * 3.2, 8, 0.3, 5, 0.32, S.accent, 'classical'); M.color = toC(S.accent); M.box([0, 5.25, sx * 3.2], [15, 0.5, 0.8], null, 'tbfkrl'); M.pop(); M.color = toC(S.base); M.box([sx * 3.2, 0.15, 0], [1.2, 0.3, 15.4], null, 'tfkrl'); }
        pave(M, -2.4, -7.6, 2.4, 7.6, S.pave, 0.05);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) { M.color = toC(S.wall); M.box([sx * 2.6, 3.2, sz * 2.6 - 0], [1.6, 6.4, 1.6], null, 'fkrl'); } M.color = toC(S.accent); M.box([0, 6.7, 0], [7.4, 0.6, 7.4], null, 'tbfkrl'); K.top(7.2);
        for (const sx of [-1, 1]) K.lantern(sx * 3.2, 3.2, 7.4, 0.22);
        break;
      }
      case 'broch': {
        M.jitterAll = true; M.color = H('#8a8a84'); M.lathe([[5.2, 0], [4.4, 4], [4.0, 8], [3.9, 9.5], [3.5, 9.5], [3.5, 8.6]], 12, false, false, false, [H('#7a7a76'), H('#8a8a84'), H('#96968e'), H('#9a9a94'), H('#6a6a66'), H('#5a5a56')]); M.jitterAll = false;
        doorway(M, S, 0, 0, 5.1, 1.2, 1.8, { open: true });
        coneRoof(M, { r: 3.4, y: 7.4, rise: 3.2, over: 0.1, color: S.thatch, sides: 12 }); K.top(11);
        for (let i = 0; i < 3; i++) roundHut(M, S, { x: [6, -6.2, 5.4][i], z: [4.6, 4, -5][i], r: 1.7, h: 1.3, rise: 2, sides: 9 });
        break;
      }
      case 'tara': case 'circle': {
        M.color = mix(S.ground, S.ground2, 0.4); M.lathe([[7.6, 0], [6.4, 1.2], [5.6, 1.3], [5.0, 0.8], [4.2, 0.8], [3.4, 1.9], [0.2, 2.2]], 14, false, false, true);
        if (kind === 'tara') { M.push().translate(0, 2.1, 0); menhir(M, 0, 0, 3.2, 0.9, '#b8b4ac', 0); M.pop(); K.top(5.6); for (const sx of [-1, 1]) K.flag(sx * 2.4, 0.6, 6.4, { len: 2, fh: 1.2 }); }
        else { for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; M.push().translate(Math.cos(a) * 5.9, 1.2, Math.sin(a) * 5.9).rotate(0, -a / D2R + 90, 0); M.color = H(i % 2 ? '#8a8a84' : '#7a7a76'); M.box([-0.9, 1.6, 0], [0.8, 3.2, 0.6], null, 'tfkrl'); M.box([0.9, 1.6, 0], [0.8, 3.2, 0.6], null, 'tfkrl'); if (i % 2 === 0) M.box([0, 3.45, 0], [3.0, 0.5, 0.7], H('#96968e'), 'tbfkrl'); M.pop(); } brazier(K, 0, 2.2, 0, 0.6, true); K.top(5.2); }
        break;
      }
      case 'greatyurt': {
        M.color = toC(S.base); M.cylinder([0, 0, 0], 7.6, 7.2, 1.0, 14, false, false, true);
        K.top(yurt(M, S, { x: 0, y: 1.0, z: 0, r: 5.4, h: 3.0, band: '#c99a2e', grand: true, sides: 16 }).topY);
        for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + 0.39; M.color = H('#5a4230'); M.box([Math.cos(a) * 6.8, 3.8, Math.sin(a) * 6.8], [0.2, 5.6, 0.2], null, 'fkrl'); M.color = H('#2a2422'); M.cone([Math.cos(a) * 6.8, 6.4, Math.sin(a) * 6.8], 0.36, -1.3, 6); M.color = gold; M.cone([Math.cos(a) * 6.8, 6.6, Math.sin(a) * 6.8], 0.14, 0.6, 4); }
        K.top(7.4);
        break;
      }
      case 'prasat': {
        M.color = toC(S.base); M.box([0, 0.5, 0], [14, 1.0, 14], sh(S.base, 1.1), 'tfkrl');
        M.push().translate(0, 1.0, 0); const th = stepTower(M, S, 0, 0, 5, 5, S.brick || '#b0623e'); for (const sx of [-1, 1]) for (const sz of [-1, 1]) stepTower(M, S, sx * 4.8, sz * 4.8, 2.8, 4, S.brick || '#b0623e'); M.pop();
        K.top(th + 1); for (const sx of [-1, 1]) K.lantern(sx * 1.4, 2.4, 7.2, 0.24);
        break;
      }
    }
    const out = K.out(); out.r = 9; out.kind = kind;
    return out;
  }

  // ====================================================================== 地形 ==
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  function hash2(ix, iz, seed) { let h = (ix * 374761393 + iz * 668265263 + seed * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function vnoise(x, z, seed) {
    const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
    return lerp(lerp(hash2(ix, iz, seed), hash2(ix + 1, iz, seed), u), lerp(hash2(ix, iz + 1, seed), hash2(ix + 1, iz + 1, seed), u), v);
  }
  const RIVER_W = 30, WATER_Y = -0.45, FAR = 420;
  /**
   * 地形（都不描墨线）。L = SG.CityLayout.layout(...)；opts: { seed, level（城级 0–4：街道由土路变石板）, roads（营建了驿道：城外的路铺石） }。
   * 返回 { ground, paving, water（没有水 = null）, backdrop, heightAt(x, z) }；几何体已在场景坐标（x, y, −z）。
   */
  function terrain(S, L, opts) {
    opts = opts || {};
    const seed = (opts.seed | 0) & 0xffff, lvl = opts.level | 0, CLy = SG.CityLayout;
    const wv = L.waterSide && L.water ? CLy.SIDE_VEC[L.waterSide] : null, sea = L.water === 'sea', SH = L.shore || 70;
    const sOf = (x, z) => (wv ? x * wv[0] + z * wv[1] : -1e9);
    const heightAt = (x, z) => {
      const cheb = Math.max(Math.abs(x), Math.abs(z));
      let y = smooth(96, 260, cheb) * (1.5 + 9 * vnoise(x * 0.011 + 3, z * 0.011, seed));
      if (wv) { const s = sOf(x, z); if (sea) { if (s > SH - 3) y = lerp(y, -2.4, smooth(SH - 3, SH + 5, s)); } else y = lerp(y, -2.2, smooth(SH - 3, SH + 4, s) * (1 - smooth(SH + RIVER_W - 4, SH + RIVER_W + 3, s))); }
      return y;
    };
    const g0 = toC(S.ground), g1 = toC(S.ground2), shoreC = toC(S.shore), hillC = toC(S.hill), bed = mix(S.shore, S.waterDeep, 0.55);
    const colorAt = (x, z, y) => {
      const n = vnoise(x * 0.045, z * 0.045, seed + 7) * 0.75 + vnoise(x * 0.16 + 11, z * 0.16, seed + 3) * 0.25;
      let c = P.mix(g0, g1, clamp(n * 1.5 - 0.25, 0, 1));
      c = P.mix(c, hillC, smooth(100, 250, Math.max(Math.abs(x), Math.abs(z))) * 0.85);
      if (wv) { const s = sOf(x, z), k = sea ? smooth(SH - 9, SH - 1, s) : smooth(SH - 8, SH - 1, s) * (1 - smooth(SH + RIVER_W + 1, SH + RIVER_W + 8, s)); c = P.mix(c, shoreC, k); if (y < -0.5) c = P.mix(c, bed, clamp((-y - 0.5) / 1.2, 0, 1)); }
      return P.shade(c, 0.97 + 0.06 * vnoise(x * 0.4, z * 0.4 + 5, seed));
    };
    // 坐标表：城内外 12 m 一格，远处放大；临水的一侧在岸线附近加密
    const base = [-FAR, -270, -180, -132, -108, -92, -80, -68, -56, -44, -32, -20, -8, 8, 20, 32, 44, 56, 68, 80, 92, 108, 132, 180, 270, FAR];
    const wetP = [8, 20, 32, 44, 54, 62, 66.5, 69, 71.5, 75].concat(sea ? [86, 110, 150, 200, 270, FAR] : [86, SH + RIVER_W - 5, SH + RIVER_W - 1.5, SH + RIVER_W + 1, SH + RIVER_W + 4, 116, 140, 190, 270, FAR]);
    const axis = sign => (sign > 0 ? base.filter(v => v < 8).concat(wetP) : sign < 0 ? wetP.map(v => -v).reverse().concat(base.filter(v => v > -8)) : base);
    const xs = axis(wv ? wv[0] : 0), zs = axis(wv ? wv[1] : 0);
    const M = new LP.MeshBuilder(seed + 5); M.ink = 0; M.aoStrength = 0; M.jitter = 0;
    const idx = [];
    for (let j = 0; j < zs.length; j++) { idx.push([]); for (let i = 0; i < xs.length; i++) {
      const x = xs[i], z = zs[j], y = heightAt(x, z), e = 4, nx = heightAt(x - e, z) - heightAt(x + e, z), nz = heightAt(x, z - e) - heightAt(x, z + e), nl = Math.hypot(nx, 2 * e, nz);
      idx[j].push(M.addVertex([x, y, -z], [nx / nl, 2 * e / nl, -nz / nl], colorAt(x, z, y)));
    } }
    // zs 递增 = 场景 Z 递减：三角形绕向保持朝上
    for (let j = 0; j + 1 < zs.length; j++) for (let i = 0; i + 1 < xs.length; i++) { const a = idx[j][i], b = idx[j][i + 1], c = idx[j + 1][i + 1], d = idx[j + 1][i]; M.addTri(a, b, c); M.addTri(a, c, d); }
    const ground = M.toGeometry();

    // ---- 铺面：城内的地、街、出城的路 ----
    const Pv = new LP.MeshBuilder(seed + 9); Pv.ink = 0; Pv.aoStrength = 0; Pv.jitter = 0;
    const yardC = toC(S.yard), W = L.walls, rect = CLy.isRect(W.shape);
    const q = (x0, z0, x1, z1, y, col) => Pv.quad([x0, y, -z0], [x0, y, -z1], [x1, y, -z1], [x1, y, -z0], [0, 1, 0], col);
    // 城内的地：顶点着色的细网格（踩实的土与草斑由噪声慢慢过渡，不是一格一格的棋盘）；城越大草越少
    const grassK = lvl >= 3 ? 0.22 : lvl >= 2 ? 0.34 : 0.55, wornC = P.shade(yardC, 0.9);
    const yardAt = (x, z) => {
      const n = vnoise(x * 0.07 + 5, z * 0.07, seed + 21) * 0.65 + vnoise(x * 0.23, z * 0.23 + 9, seed + 22) * 0.35, w = vnoise(x * 0.11 + 31, z * 0.11 + 7, seed + 24);
      const e = rect ? Math.max(Math.abs(x) / W.rx, Math.abs(z) / W.rz) : Math.hypot(x / W.rx, z / W.rz);   // 墙根少有人走：草多
      let c = P.mix(yardC, g1, clamp(clamp(n * 1.9 - 0.85, 0, 1) * grassK + smooth(0.7, 0.98, e) * (0.25 + 0.5 * n) * (grassK + 0.25), 0, 0.8));
      c = P.mix(c, wornC, clamp(w * 2 - 1.1, 0, 1) * 0.7);
      return P.shade(c, 0.96 + 0.08 * vnoise(x * 0.5 + 3, z * 0.5, seed + 23));
    };
    const yv = (x, z) => Pv.addVertex([x, 0.015, -z], [0, 1, 0], yardAt(x, z));
    if (rect) {
      const n = 12, id = [];
      for (let j = 0; j <= n; j++) { id.push([]); for (let i = 0; i <= n; i++) id[j].push(yv(lerp(-W.rx, W.rx, i / n), lerp(-W.rz, W.rz, j / n))); }
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = id[j][i], b = id[j][i + 1], c = id[j + 1][i + 1], d = id[j + 1][i]; Pv.addTri(a, b, c); Pv.addTri(a, c, d); }
    } else {
      const n = 28, rings = [0.22, 0.45, 0.66, 0.84, 1.0], c0 = yv(0, 0), id = [];
      for (let k = 0; k < rings.length; k++) { id.push([]); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; id[k].push(yv(Math.cos(a) * W.rx * rings[k], Math.sin(a) * W.rz * rings[k])); } }
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; Pv.addTri(c0, id[0][i], id[0][j]); for (let k = 0; k + 1 < rings.length; k++) { Pv.addTri(id[k][i], id[k + 1][i], id[k + 1][j]); Pv.addTri(id[k][i], id[k + 1][j], id[k][j]); } }
    }
    const paved = lvl >= 2, streetC = paved ? toC(S.pave) : toC(S.road), edgeC = paved ? P.shade(toC(S.pave), 0.86) : P.shade(toC(S.road), 0.92);
    const strip = (ax, az, bx, bz, w, y, col, edge, detail) => {
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz); if (len < 0.1) return;
      const ux = dx / len, uz = dz / len, px = -uz, pz = ux, n = Math.max(1, Math.round(len / 9));
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n, x0 = ax + dx * t0, z0 = az + dz * t0, x1 = ax + dx * t1, z1 = az + dz * t1, c = P.shade(col, 0.97 + 0.06 * hash2(i, Math.round(ax + az), seed));
        Pv.quad([x0 - px * w / 2, y, -(z0 - pz * w / 2)], [x0 + px * w / 2, y, -(z0 + pz * w / 2)], [x1 + px * w / 2, y, -(z1 + pz * w / 2)], [x1 - px * w / 2, y, -(z1 - pz * w / 2)], [0, 1, 0], c);
        if (edge) for (const s of [-1, 1]) Pv.quad([x0 + s * px * w / 2, y + 0.004, -(z0 + s * pz * w / 2)], [x0 + s * px * (w / 2 - 0.35), y + 0.004, -(z0 + s * pz * (w / 2 - 0.35))], [x1 + s * px * (w / 2 - 0.35), y + 0.004, -(z1 + s * pz * (w / 2 - 0.35))], [x1 + s * px * w / 2, y + 0.004, -(z1 + s * pz * w / 2)], [0, 1, 0], edge);
      }
      if (detail === 'slabs') {           // 石板的横缝，隔几块错开半幅
        const m = Math.floor(len / 3.1), jc = P.shade(col, 0.86), hw = w / 2 - 0.4;
        for (let i = 1; i < m; i++) { const d = i * len / m, cx = ax + ux * d, cz = az + uz * d, a0 = i % 2 ? -hw : -hw * 0.1, a1 = i % 2 ? hw * 0.1 : hw; Pv.quad([cx + px * a0 - ux * 0.07, y + 0.006, -(cz + pz * a0 - uz * 0.07)], [cx + px * a1 - ux * 0.07, y + 0.006, -(cz + pz * a1 - uz * 0.07)], [cx + px * a1 + ux * 0.07, y + 0.006, -(cz + pz * a1 + uz * 0.07)], [cx + px * a0 + ux * 0.07, y + 0.006, -(cz + pz * a0 + uz * 0.07)], [0, 1, 0], jc); }
        const mc = P.shade(col, 0.9); Pv.quad([ax - px * 0.06, y + 0.005, -(az - pz * 0.06)], [ax + px * 0.06, y + 0.005, -(az + pz * 0.06)], [bx + px * 0.06, y + 0.005, -(bz + pz * 0.06)], [bx - px * 0.06, y + 0.005, -(bz - pz * 0.06)], [0, 1, 0], mc);
      } else if (detail === 'ruts') {     // 土路上的两道车辙
        const rc = P.shade(col, 0.88);
        for (const o of [-0.75, 0.75]) Pv.quad([ax + px * (o - 0.11), y + 0.005, -(az + pz * (o - 0.11))], [ax + px * (o + 0.11), y + 0.005, -(az + pz * (o + 0.11))], [bx + px * (o + 0.11), y + 0.005, -(bz + pz * (o + 0.11))], [bx + px * (o - 0.11), y + 0.005, -(bz + pz * (o - 0.11))], [0, 1, 0], rc);
      }
    };
    for (const line of L.streets || []) for (let i = 0; i + 1 < line.length; i++) strip(line[i][0], line[i][1], line[i + 1][0], line[i + 1][1], L.streetW || 6, 0.028, streetC, edgeC, paved ? 'slabs' : 'ruts');
    const roads = [];
    for (const g of W.gates || []) {
      const v = CLy.SIDE_VEC[g.side] || [0, -1];
      // 城内：从城门接到最近的街；城外：一直出地块（临水一侧到岸为止）
      let near = null, nd = 1e9;
      for (const line of L.streets || []) for (const p of line) { const d2 = Math.hypot(p[0] - g.x, p[1] - g.z); if (d2 < nd) { nd = d2; near = p; } }
      if (near && nd > 1) strip(g.x, g.z, near[0], near[1], L.streetW || 6, 0.027, streetC, edgeC, paved ? 'slabs' : 'ruts');
      const wet = wv && v[0] === wv[0] && v[1] === wv[1], endD = wet ? SH - 4 - Math.abs(g.x * v[0] + g.z * v[1]) : 190;
      const ex = g.x + v[0] * endD, ez = g.z + v[1] * endD;
      strip(g.x, g.z, ex, ez, opts.roads ? 5.6 : 4.6, 0.026, opts.roads ? toC(S.pave) : P.mix(toC(S.road), g0, 0.15), opts.roads ? P.shade(toC(S.pave), 0.84) : null, opts.roads ? 'slabs' : 'ruts');
      roads.push({ ax: g.x, az: g.z, bx: ex, bz: ez, side: g.side });
    }
    const paving = Pv.toGeometry();

    // ---- 水 ----
    let water = null;
    if (wv) {
      const Wm = new LP.MeshBuilder(seed + 13); Wm.ink = 0; Wm.aoStrength = 0; Wm.jitter = 0; Wm.emission = 0.1;
      const c0 = P.mix(toC(S.water), [1, 1, 1], 0.18), c1 = toC(S.water), c2 = toC(S.waterDeep);
      const ss = sea ? [SH - 4, SH + 6, SH + 26, SH + 70, 200, FAR] : [SH - 4, SH + 5, SH + RIVER_W / 2, SH + RIVER_W - 5, SH + RIVER_W + 4];
      const cs = sea ? [c0, c1, P.mix(c1, c2, 0.5), c2, c2, P.mix(c2, toC(S.fog), 0.4)] : [c0, c1, P.mix(c1, c2, 0.6), c1, c0];
      const ts = [-FAR, -200, -110, -60, -20, 20, 60, 110, 200, FAR];
      const at = (s, t) => [wv[0] * s - wv[1] * t, WATER_Y, -(wv[1] * s + wv[0] * t)];
      for (let i = 0; i + 1 < ss.length; i++) for (let j = 0; j + 1 < ts.length; j++) Wm.quad(at(ss[i], ts[j]), at(ss[i], ts[j + 1]), at(ss[i + 1], ts[j + 1]), at(ss[i + 1], ts[j]), [0, 1, 0], P.shade(P.mix(cs[i], cs[i + 1], 0.5), 0.97 + 0.06 * hash2(i, j, seed)));
      // 近岸的几道浪纹（随风轻晃）
      Wm.emission = 0.2; Wm.wind = 0.5;
      for (let i = 0; i < 14; i++) { const t = (hash2(i, 1, seed) * 2 - 1) * 110, s = SH + 2 + hash2(i, 2, seed) * (sea ? 40 : RIVER_W - 8), len = 5 + hash2(i, 3, seed) * 9; Wm.quad(at(s, t - len / 2), at(s, t + len / 2), at(s + 0.5, t + len / 2 - 1), at(s + 0.5, t - len / 2 + 1), [0, 1, 0], P.mix(c0, [1, 1, 1], 0.45)); }
      Wm.wind = 0; Wm.emission = 0;
      // 抬高一点，免得与水面抢深度
      water = Wm.toGeometry();
    }

    // ---- 远山 ----
    const B = new LP.MeshBuilder(seed + 17); B.ink = 0; B.aoStrength = 0; B.jitter = 0.5; B.jitterAll = true;
    const f = S.family, tall = f === 'han3' || f === 'wa' || f === 'north' ? 1.5 : f === 'steppe' || f === 'oasis' || f === 'persia' || f === 'arabia' || f === 'nile' ? 0.62 : 1, c1 = toC(S.hill), c2 = toC(S.hill2), fog = toC(S.fog);
    const nH = 26;
    for (let i = 0; i < nH; i++) {
      const a = (i + hash2(i, 5, seed) * 0.7) / nH * Math.PI * 2, far = i % 2, R = (far ? 330 : 235) + hash2(i, 6, seed) * 50, x = Math.cos(a) * R, z = Math.sin(a) * R;
      if (wv) { const dot = (x * wv[0] + z * wv[1]) / R; if (sea ? dot > 0.25 : (dot > 0.2 && R * dot < SH + RIVER_W + 60)) continue; }
      const r = (far ? 80 : 58) * (0.7 + hash2(i, 7, seed) * 0.7) / Math.sqrt(tall), h = (far ? 58 : 34) * (0.6 + hash2(i, 8, seed) * 0.8) * tall, c = far ? P.mix(c2, fog, 0.35) : P.mix(c1, c2, 0.35);
      B.push().translate(x, -2, -z).rotate(0, hash2(i, 9, seed) * 360, 0);
      B.lathe([[r, 0], [r * 0.72, h * 0.38], [r * 0.36, h * 0.8], [r * 0.06, h]], far ? 6 : 7, false, false, true, [P.shade(c, 0.94), c, P.shade(c, 1.05), tall > 1.2 && far ? P.mix(c, [1, 1, 1], 0.45) : P.shade(c, 1.1)]);
      B.pop();
    }
    const backdrop = B.toGeometry();
    return { ground, paving, water, backdrop, heightAt, roads, waterY: WATER_Y, riverW: RIVER_W };
  }

  // ====================================================================== 出口 ==
  /** 一座建筑的某一阶。lot = { w, d }；返回 { geo, lamps, smoke, h, tris }（本地坐标：正面 +Z）。 */
  function building(id, stage, S, lot, opts) {
    const rec = REC[id];
    if (!rec) return null;
    const K = makeK(S, lot.w, lot.d, clamp(stage | 0, 0, 4), opts, id + '|' + S.key);
    return rec(K) || K.out();
  }
  /** 水上的小船（便宜；船头朝 +X）。 */
  function boat(S) {
    return cached('boat|' + S.family, () => {
      const M = new LP.MeshBuilder(31); M.jitter = 0.04;
      const big = S.boat === 'galley' || S.boat === 'dhow' || S.family === 'hua';
      mooredBoat(M, 0, 0, 0, big ? 8 : 6, S.family === 'roman' ? '#8a5a3a' : '#7a5a3e', big ? 4.6 : 0);
      if (!big) { M.color = H('#6e4b36'); M.beam([-1.2, 0.5, 0.2], [-2.6, 0.1, 1.4], 0.08, 0.08, [0, 1, 0]); M.color = toC(S.cloth[0]); M.box([-0.6, 0.75, 0], [0.3, 0.6, 0.3], null, 'tfkrl'); }
      return M.toGeometry();
    });
  }
  function disposeCache() { for (const g of GEO_CACHE.values()) if (g && g.dispose) g.dispose(); GEO_CACHE.clear(); }

  SG.CityKit = {
    FAMILIES: Object.keys(FAM), FAM, style, building, walls, moatReach, house, houseTier, fieldTile, project, PROJECTS, landmark, scaffold, cottage, person, soldier, animal, boat, terrain,
    prop: (name, opts) => Props.geometry(name, opts || {}), RECIPES: Object.keys(REC), disposeCache, WATER_Y, RIVER_W,
    WALL_H, PAL_H, strHash,
  };
})();
