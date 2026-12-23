'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 各地的城池与村舍（第五版：青绿山水）

   第五版换掉了第四版「四面高墙围着一个空院子」的城：城墙压低，城里是一片片屋顶，中间一座一眼认得出的主体建筑；
   不描粗墨线（线条由画面着色器淡淡地勾），树冠是叶簇（SG.LP 的 leafCard）。每种文化、每个地区有自己的墙、屋顶、街巷与树：

     汉    han:cp 中原 / 河北（黄土夯墙、青灰瓦、宫殿）  han:jn 江南（粉墙黛瓦、水巷小桥）  han:shu 巴蜀（木楼、绿瓦、台地）
           han:ln 岭南 / 交趾（赤墙、绿瓦、椰树）      han:xl 凉州（高厚土堡、烽燧、平顶屋）han:ne 幽州 / 辽东（石脚灰瓦、松）
           都城（洛阳、长安……）为金瓦重檐大殿与双阙
     罗马  roman 地中海（红瓦、神庙、广场）  roman:castrum 边境军城（营房、木塔）  roman:egypt 埃及（塔门、方尖碑）
           罗马 = 大竞技场；亚历山大 = 法罗斯灯塔；拜占庭 = 海港与大殿
     波斯  persia（土坯墙、绿松石穹顶、伊万）  persia:caucasus 高加索（石塔、锥顶）  persia:fars 法尔斯（百柱殿）
           persia:ctesiphon 泰西封大拱
     阿拉伯 arab 哈特拉式石城  arab:yemen 也门土楼  arab:palmyra 帕尔米拉列柱大道
     贵霜  kushan 大窣堵波  kushan:sogd 粟特城堡          印度  india 北方砖城与窣堵波  india:south 南方塔庙与水池
           india:lanka 大白塔                                南海  seasia 高脚屋与砖塔庙  seasia:pyu 骠国砖塔
     其余  korea 山城　wa 环壕与高床大殿　steppe 毡帐王庭　tarim 绿洲土城　village:yi / village:nanman 竹木寨
           hillfort:celt / hillfort:german 山丘堡垒　camp 车营　greek 博斯普鲁斯希腊城　aksum 石碑与宫殿　kush 金字塔与塔门　moor 石堡

   这里只管画：js/culture-art.js 的 build() 发现 SG.RegionModels.city[模型键] 时用它（近 / 中 / 远三档同一份函数，K.lv = 0 / 1 / 2）。
   坐标沿用 culture-art 的约定：米，1 个 size 单位 = 20 米，+Z = 南 = 城门；旗帜画在东北角 (18, −18)，那里留空。
   村舍：SG.RegionModels.house(style, variant, far) → 几何体（宽约 1 单位），map-view 的村落用；houseStyle(culture, city?) 选屋型。
   ========================================================================== */
(function () {
  const SG = window.SG;
  if (!SG || SG.RegionModels) return;
  const D2R = Math.PI / 180, TAU = Math.PI * 2;
  const lerp = (a, b, t) => a + (b - a) * t;
  let LP = null, P = null, H = null, PALS = null;
  const cx = c => (Array.isArray(c) ? c : H(c));
  const sh = (c, k) => P.shade(cx(c), k);
  const mix = (a, b, t) => P.mix(cx(a), cx(b), t);

  // ------------------------------------------------------------ 调色 --
  // 屋顶：t = 瓦面，e = 檐口（受光亮一级），r = 脊，f = 檐板
  function pals() {
    if (PALS) return PALS;
    const R = (t, e, r, f) => ({ t: H(t), e: H(e), r: H(r), f: H(f) });
    PALS = {
      slate: R('#54707E', '#8DA8B2', '#2C3C46', '#B5432F'), black: R('#474F58', '#838D95', '#25292F', '#F0E8D6'),
      green: R('#3C7C64', '#7DBB92', '#234A3C', '#B5432F'), gold: R('#D29A34', '#F2CE6C', '#8E5A1E', '#BE3A28'),
      grey: R('#6E7A80', '#A4AEB2', '#3E474C', '#8A4A36'), red: R('#B65A3E', '#D98C68', '#833B26', '#F0E4CC'),
      redDark: R('#994E33', '#C07A58', '#682F1D', '#D8C8A8'), wood: R('#8A6844', '#B9915F', '#5A3F28', '#6E4A30'),
      thatch: R('#BC9C62', '#DCC48E', '#86693E', '#96784A'), thatchDark: R('#97794E', '#BC9E70', '#64503A', '#7C6240'),
      palm: R('#9C8248', '#C8AE6C', '#665230', '#7C6238'), teal: R('#2F9A96', '#7CD6C6', '#1C5F60', '#F0E0B8'),
      felt: R('#F2E8D2', '#FFFAEC', '#C8B48C', '#B5432F'), brick: R('#B9613F', '#DB8B62', '#7E3D26', '#E8D4AC'),
    };
    return PALS;
  }
  const WALL = {
    loess: ['#D2B482', '#C2A270', '#9A8666', '#E2C896'], brick: ['#A9ABA4', '#999C96', '#74776F', '#C0C2BA'], stone: ['#D8CCB2', '#C8BB9E', '#9E927C', '#E8DDC6'],
    grey: ['#B4B0A2', '#A29E90', '#7E7A6E', '#C8C4B6'], white: ['#F0E9DA', '#E2D9C6', '#B8AD98', '#FBF6EA'], mud: ['#E0BE8C', '#D0AC7A', '#A88A62', '#EED09E'],
    red: ['#C67E58', '#B66F4C', '#86543C', '#D8926A'], redbrick: ['#C46E4C', '#B26040', '#8A7460', '#D88A66'], sand: ['#E2C894', '#D2B682', '#AC9068', '#F0DAAC'],
    dry: ['#BEB29A', '#ACA088', '#8A7F6A', '#CEC2AA'], dark: ['#8E8A7E', '#7E7A6E', '#5E5A50', '#A29E90'], wood: ['#9A7048', '#86603C', '#5C4028', '#B4885A'],
  };

  // ------------------------------------------------------------ 构件 --
  // K = { M（投影）, Mp（贴地，不投影）, lamps, r, lv（0 近 / 1 中 / 2 远）}
  function at(K, x, y, z, yaw, fn) {
    K.M.push().translate(x, y, z); if (yaw) K.M.rotate(0, yaw, 0);
    K.Mp.push().translate(x, y, z); if (yaw) K.Mp.rotate(0, yaw, 0);
    try { fn(); } finally { K.M.pop(); K.Mp.pop(); }
  }
  const box = (K, x, y, z, w, h, d, c, top, faces) => { K.M.color = cx(c); K.M.box([x, y + h / 2, z], [w, h, d], top ? cx(top) : sh(c, 1.08), faces || 'tfkrl'); };
  function lamp(K, x, y, z, o) {
    if (K.lv) return;
    const e = K.M.m.elements;
    K.lamps.push(Object.assign({ color: '#FFB866', intensity: 1.4, range: 9, nightOnly: true, haloSize: 1.1, flicker: 0 }, o || {},
      { pos: [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]] }));
  }
  /** 夜里亮的窗 / 门（白天是深色格窗） */
  function glow(K, a, b, c, d, n, col, e) { const M = K.M; M.nightEmission = e == null ? 0.75 : e; M.quad(a, b, c, d, n, cx(col || '#6A4A34')); M.nightEmission = 0; }
  /**
   * 大屋顶：四坡（hip）、攒尖（pyr）、悬山 / 硬山（gable）、腰檐（inner: [w, d]）。凹曲的坡面、起翘的檐角、浅色檐口、深色屋脊。
   * (x, y, z) = 檐口中心，w × d = 屋身尺寸；o：{ pal, rise, over, lift, kind, inner, rib, horn（脊兽色）, fascia }
   */
  function roof(K, x, y, z, w, d, o) {
    const M = K.M, p = typeof o.pal === 'string' ? pals()[o.pal] : o.pal, lv = K.lv;
    const over = o.over != null ? o.over : 0.9, W = w / 2 + over, D = d / 2 + over, kind = o.kind || 'hip';
    const rise = o.rise != null ? o.rise : Math.min(W, D) * 0.95, lift = lv > 1 ? 0 : o.lift || 0;
    let w1 = 0, d1 = 0;
    if (o.inner) { w1 = o.inner[0] / 2; d1 = o.inner[1] / 2; } else if (kind === 'hip') w1 = Math.max(0.3, W - D * 0.86); else if (kind === 'gable') w1 = W;
    const ts = lv > 1 || o.flat ? [0, 1] : [0, 0.42, 1], us = lv > 1 ? [-1, 1] : lift ? (o.rib && !lv ? [-1, -0.72, -0.44, -0.16, 0.16, 0.44, 0.72, 1] : [-1, -0.62, 0.62, 1]) : [-1, 1];
    const cv = t => (o.flat ? t : t * (0.62 + 0.38 * t)), ck = t => (t === 0 ? p.e : t === 1 ? P.shade(p.t, o.inner ? 0.86 : 1.06) : p.t);
    const pt = (side, u, t) => {
      const hw = lerp(W, w1, t), hd = lerp(D, d1, t), c4 = Math.pow(Math.abs(u), 5) * (1 - t) * (1 - t), yy = y + rise * cv(t) + lift * c4, ex = 1 + 0.05 * c4;
      return side < 2 ? [x + u * hw * ex, yy, z + (side ? -1 : 1) * hd * ex] : [x + (side === 2 ? 1 : -1) * hw * ex, yy, z + u * hd * ex];
    };
    const N = [[0, 0.8, 1], [0, 0.8, -1], [1, 0.8, 0], [-1, 0.8, 0]], sides = kind === 'gable' && !o.inner ? 2 : 4;
    for (let s = 0; s < sides; s++) {
      for (let j = 0; j < ts.length - 1; j++) for (let i = 0; i < us.length - 1; i++) {
        const k = o.rib && us.length > 4 ? (i % 2 ? 0.93 : 1.05) : 1, a = P.shade(ck(ts[j]), k), b = P.shade(ck(ts[j + 1]), k);
        M.quadColors(pt(s, us[i], ts[j]), pt(s, us[i + 1], ts[j]), pt(s, us[i + 1], ts[j + 1]), pt(s, us[i], ts[j + 1]), N[s], [a, a, b, b]);
      }
      if (lv < 1 && o.fascia !== false) for (let i = 0; i < us.length - 1; i++) {
        const a = pt(s, us[i], 0), b = pt(s, us[i + 1], 0), hF = o.fh || 0.34;
        M.quad([a[0], a[1] - hF, a[2]], [b[0], b[1] - hF, b[2]], b, a, [N[s][0], 0, N[s][2]], o.fascia ? cx(o.fascia) : p.f);
      }
    }
    if (sides === 2) for (const s of [-1, 1]) M.triangleFacing([x + s * (W - 0.12), y, z - D * 0.96], [x + s * (W - 0.12), y + rise * 0.97, z], [x + s * (W - 0.12), y, z + D * 0.96], [s, 0, 0], cx(o.gable || '#EFE4CC'));
    if (lv > 1) return y + rise;
    // 正脊、戗脊、脊兽
    const rh = o.ridge != null ? o.ridge : 0.4;
    if (!o.inner && rh > 0) {
      if (w1 > 0.31) { M.color = p.r; M.box([x, y + rise + rh * 0.35, z], [w1 * 2 + 0.3, rh, rh * 1.1], P.shade(p.r, 1.5), 'tfkrl'); }
      if (o.horn && !lv) for (const s of [-1, 1]) {
        const hx = x + s * (w1 + 0.1), hy = y + rise + rh * 0.4, c = cx(o.horn);
        M.triangleFacing([hx - s * 0.6, hy, z + 0.2], [hx + s * 0.25, hy, z + 0.2], [hx + s * 0.35, hy + 1.15, z], [0, 0, 1], c);
        M.triangleFacing([hx - s * 0.6, hy, z - 0.2], [hx + s * 0.25, hy, z - 0.2], [hx + s * 0.35, hy + 1.15, z], [0, 0, -1], c);
      }
      if (kind === 'pyr' && o.finial) { M.color = cx(o.finial); M.sphere([x, y + rise + 0.35, z], [0.42, 0.55, 0.42], 6, 4, false); }
    }
    if (sides === 4 && lv < 1 && lift && o.hips !== false) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const q = t => { const a = pt(sz > 0 ? 0 : 1, sx, t); return [a[0], a[1] + 0.2, a[2]]; }, wd = 0.2;
      for (let j = 0; j < ts.length - 1; j++) {
        const a = q(ts[j]), b = q(ts[j + 1]);
        M.quad([a[0] - wd * sz, a[1], a[2] + wd * sx], [a[0] + wd * sz, a[1], a[2] - wd * sx], [b[0] + wd * sz, b[1], b[2] - wd * sx], [b[0] - wd * sz, b[1], b[2] + wd * sx], [sx * 0.2, 1, sz * 0.2], P.shade(p.r, 1.3));
      }
    }
    return y + rise;
  }
  /** 屋身：四面墙（可带前檐柱、窗格）；o：{ wall, post, win, base, bays, sides } → 墙顶 y */
  function body(K, x, y, z, w, d, h, o) {
    const M = K.M, wall = cx(o.wall || '#EFE4CC');
    if (o.base && K.lv < 2) box(K, x, y, z, w + 0.7, 0.5, d + 0.7, o.base);
    M.color = wall; M.box([x, y + h / 2, z], [w, h, d], sh(wall, 0.9), 'fkrl');
    if (K.lv > 1) return y + h;
    const post = o.post ? cx(o.post) : null, n = o.bays || Math.max(1, Math.round(w / 2.6)), zf = z + d / 2;
    if (post && !K.lv) for (let i = 0; i <= n; i++) { const px = x - w / 2 + 0.14 + (w - 0.28) * i / n; M.quad([px - 0.2, y, zf + 0.1], [px + 0.2, y, zf + 0.1], [px + 0.2, y + h, zf + 0.1], [px - 0.2, y + h, zf + 0.1], [0, 0, 1], post); }
    if (o.win !== false) {
      const wc = o.win || '#5E4636', m = K.lv ? 1 : n;
      for (let i = 0; i < m; i++) {
        const xc = x - w / 2 + w * (i + 0.5) / m, ww = w / m * (K.lv ? 0.7 : 0.27), door = !K.lv && n % 2 && i === (n - 1) / 2;
        glow(K, [xc - ww, y + (door ? 0 : h * 0.3), zf + 0.05], [xc + ww, y + (door ? 0 : h * 0.3), zf + 0.05], [xc + ww, y + h * 0.78, zf + 0.05], [xc - ww, y + h * 0.78, zf + 0.05], [0, 0, 1], wc);
      }
      if (o.sides && !K.lv) for (const s of [-1, 1]) { const xs = x + s * (w / 2 + 0.05), dd = d * 0.27; glow(K, [xs, y + h * 0.3, z - dd], [xs, y + h * 0.3, z + dd], [xs, y + h * 0.78, z + dd], [xs, y + h * 0.78, z - dd], [s, 0, 0], wc); }
    }
    return y + h;
  }
  /** 楼阁：若干层，每层屋身 + 腰檐，顶层大屋顶。o：{ pal, wall, post, sx（逐层收分）, h（层高）, kind, rib, finial, horn } → 顶 y */
  function lou(K, x, y, z, w, d, n, o) {
    let yy = y, ww = w, dd = d;
    const h = o.h || 2.8, k = o.sx || 0.78, over = o.over != null ? o.over : 1.2, lift = o.lift != null ? o.lift : 0.7;
    for (let i = 0; i < n; i++) {
      const last = i === n - 1, hh = h * (i ? 0.82 : 1);
      body(K, x, yy, z, ww, dd, hh, { wall: i % 2 && o.wall2 ? o.wall2 : o.wall, post: o.post, win: o.win, sides: true, bays: Math.max(3, Math.round(ww / 2.4)) });
      yy += hh;
      if (last) yy = roof(K, x, yy, z, ww, dd, { pal: o.pal, over: over * 1.05, lift, kind: o.kind || 'hip', rise: o.rise, rib: o.rib, horn: o.horn, finial: o.finial, ridge: o.ridge });
      else { const w2 = ww * k, d2 = dd * k; roof(K, x, yy, z, ww, dd, { pal: o.pal, over, lift: lift * 0.8, rise: o.skirt || 1.15, inner: [w2, d2], rib: o.rib }); yy += (o.skirt || 1.15) * 0.72; ww = w2; dd = d2; }
    }
    return yy;
  }
  /** 双坡 / 四坡小屋（汉、朝、罗马的民居）：每间约 30 个三角形 */
  function hut(K, x, z, w, d, h, o) {
    at(K, x, o.y || 0, z, o.yaw || 0, () => {
      const wall = cx(o.wall || '#EFE4CC'), M = K.M;
      M.color = sh(wall, 0.95 + 0.1 * K.r()); M.box([0, h / 2, 0], [w, h, d], null, 'fkrl');
      if (!K.lv) {
        const zf = d / 2 + 0.04, dw = 0.5;
        glow(K, [-dw, 0, zf], [dw, 0, zf], [dw, h * 0.78, zf], [-dw, h * 0.78, zf], [0, 0, 1], o.door || '#6A4430', 0.6);
        if (w > 4) for (const s of [-1, 1]) glow(K, [s * w * 0.32 - 0.45, h * 0.4, zf], [s * w * 0.32 + 0.45, h * 0.4, zf], [s * w * 0.32 + 0.45, h * 0.76, zf], [s * w * 0.32 - 0.45, h * 0.76, zf], [0, 0, 1], '#5E4636', 0.7);
      }
      roof(K, 0, h, 0, w, d, { pal: o.pal || 'slate', kind: o.kind || 'gable', over: o.over != null ? o.over : 0.7, rise: o.rise || d * 0.52, gable: wall, ridge: o.ridge != null ? o.ridge : 0.32, fascia: false, flat: o.flat, lift: o.lift || 0 });
      // 马头墙：两山高出屋面的粉墙（江南）
      if (o.horse && K.lv < 2) for (const s of [-1, 1]) { box(K, s * (w / 2 + 0.35), 0, 0, 0.36, h + d * 0.52 + 0.7, d * 0.42, wall, '#4A525A', 'tfkrl'); box(K, s * (w / 2 + 0.35), 0, 0, 0.36, h + d * 0.26, d + 0.5, wall, '#4A525A', 'tfkrl'); }
    });
  }
  const RUG = ['#C24A32', '#2F7E8A', '#E0A83C', '#F4ECDC'];
  /** 平顶土屋 / 石屋：矮女墙、阶梯状的二层、彩色棚布 */
  function flat(K, x, z, w, d, h, o) {
    at(K, x, o.y || 0, z, o.yaw || 0, () => {
      const c = sh(o.wall || '#E0BE8C', 0.94 + 0.12 * K.r()), top = o.top ? cx(o.top) : sh(c, 1.1), M = K.M;
      M.color = c; M.box([0, h / 2, 0], [w, h, d], K.lv ? top : sh(c, 0.92), 'tfkrl');
      if (!K.lv) {
        const t = 0.32, ph = 0.42;
        for (const [px, pz, pw, pd] of [[0, d / 2 - t / 2, w, t], [0, -d / 2 + t / 2, w, t], [w / 2 - t / 2, 0, t, d], [-w / 2 + t / 2, 0, t, d]]) M.box([px, h + ph / 2, pz], [pw, ph, pd], top, pw > pd ? 'tfk' : 'trl');
        const zf = d / 2 + 0.04;
        glow(K, [-0.45, 0, zf], [0.45, 0, zf], [0.45, h * 0.66, zf], [-0.45, h * 0.66, zf], [0, 0, 1], o.door || '#5A3E2C', 0.6);
        if (w > 3.4) glow(K, [w * 0.24, h * 0.42, zf], [w * 0.24 + 0.7, h * 0.42, zf], [w * 0.24 + 0.7, h * 0.72, zf], [w * 0.24, h * 0.72, zf], [0, 0, 1], '#4E3A2C', 0.7);
      }
      // 屋顶上铺的毯子、凉棚：几点鲜艳的颜色
      const rg = o.rug === false ? 1 : K.r();
      if (rg < 0.4 && K.lv < 2 && !o.dome) { const q = cx(RUG[Math.floor(rg * 9.99)]), sx = o.up ? w * 0.26 : 0, ry = h + (o.up || rg < 0.2 ? 0.62 : 0.06), hw = o.up ? w * 0.16 : w * 0.3; M.quad([sx - hw, ry, -d * 0.24], [sx + hw, ry, -d * 0.24], [sx + hw, ry, d * 0.28], [sx - hw, ry, d * 0.28], [0, 1, 0], q); }
      if (o.up && K.lv < 2) { M.color = sh(c, 1.05); M.box([-w * 0.18, h + h * 0.32, -d * 0.14], [w * 0.52, h * 0.64, d * 0.6], top, 'tfkrl'); }
      if (o.dome && K.lv < 2) dome(K, 0, h, 0, Math.min(w, d) * 0.4, { col: o.dome, k: 0.95 });
      if (o.awn && !K.lv) { const zf = d / 2, a = cx(o.awn); M.quad([-w * 0.42, h * 0.72, zf + 0.05], [w * 0.42, h * 0.72, zf + 0.05], [w * 0.42, h * 0.5, zf + 1.4], [-w * 0.42, h * 0.5, zf + 1.4], [0, 1, 0.6], a); }
    });
  }
  function dome(K, x, y, z, r, o) {
    const M = K.M, c = cx(o.col || '#2F9A96'), n = K.lv > 1 ? 6 : K.lv ? 8 : 12, k = o.k || 1, prof = [], cols = [], m = K.lv > 1 ? 2 : 4;
    if (o.drum) { M.color = cx(o.drumCol || '#E8D2A4'); M.push().translate(x, y, z); M.lathe([[r * 1.02, 0], [r * 1.02, o.drum]], n, false, false, false, [sh(M.color, 0.92), M.color]); M.pop(); y += o.drum; }
    for (let i = 0; i <= m; i++) { const a = i / m * Math.PI / 2; prof.push([Math.cos(a) * r * (o.bulb && i === 1 ? 1.08 : 1), Math.sin(a) * r * k]); cols.push(sh(c, 0.86 + 0.09 * i)); }
    prof[m][0] = 0;
    M.push().translate(x, y, z); M.lathe(prof, n, n > 8, false, false, cols); M.pop();
    if (o.spire && K.lv < 2) { M.color = cx('#E9B949'); M.cone([x, y + r * k - 0.05, z], 0.2 + r * 0.04, o.spire, 5); }
    return y + r * k;
  }
  function cyl(K, x, y, z, r0, r1, h, n, c0, c1, cap) { K.M.push().translate(x, y, z); K.M.lathe([[r0, 0], [r1, h]], n, false, false, !!cap, [cx(c0), cx(c1 || c0)]); K.M.pop(); }
  function cone(K, x, y, z, r, h, n, c, c1) { K.M.push().translate(x, y, z); K.M.lathe([[r, 0], [r * 0.56, h * 0.42], [0, h]], n, false, false, false, [cx(c1 || sh(c, 1.15)), cx(c), sh(c, 1.08)]); K.M.pop(); }

  // -------- 城墙 --------
  /** 城墙一圈：pts = 顺序的角点；o：{ h, t, kind, gates: [{ i: 边序, u: 0–1, w }], merlon: 'sq' | 'step' | 'round' | false, bands } */
  function ring(K, pts, o) {
    const M = K.M, W = (Array.isArray(o.kind) ? o.kind : WALL[o.kind || 'loess']).map(H), h = o.h || 4.4, t = o.t || 2.2, n = pts.length, lv = K.lv, ph = lv ? 0.8 : 0.45;
    let gx = 0, gz = 0; for (const p of pts) { gx += p[0] / n; gz += p[1] / n; }
    for (let i = 0; i < (o.open ? n - 1 : n); i++) {
      const a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (o.skip && o.skip.includes(i)) continue;
      let ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, nx = uz, nz = -ux;
      if (nx * ((a[0] + b[0]) / 2 - gx) + nz * ((a[1] + b[1]) / 2 - gz) < 0) { nx = -nx; nz = -nz; }
      const parts = [], gs = (o.gates || []).filter(g => g.i === i).map(g => [L * g.u - g.w / 2, L * g.u + g.w / 2]).sort((p, q) => p[0] - q[0]);
      let s0 = 0; for (const g of gs) { parts.push([s0, g[0]]); s0 = g[1]; } parts.push([s0, L]);
      const Q = (s, off, y) => [a[0] + ux * s + nx * off, y, a[1] + uz * s + nz * off], out = [nx, 0.1, nz];
      for (const [p0, p1] of parts) {
        if (p1 - p0 < 0.3) continue;
        const bt = o.bat != null ? o.bat : 0.35, T = y => t / 2 + bt * (1 - y / h), y1 = Math.min(1.1, h * 0.24);
        const cols = lv > 1 ? 1 : Math.max(1, Math.round((p1 - p0) / 5.5));
        for (let c = 0; c < cols; c++) {
          const sA = lerp(p0, p1, c / cols), sB = lerp(p0, p1, (c + 1) / cols), k = 0.96 + 0.08 * K.r();
          if (lv > 1) { M.quadColors(Q(sA, T(0), 0), Q(sB, T(0), 0), Q(sB, T(h), h + 0.6), Q(sA, T(h), h + 0.6), out, [sh(W[1], 0.86), sh(W[1], 0.86), W[0], W[0]]); continue; }
          M.quad(Q(sA, T(0) + 0.15, 0), Q(sB, T(0) + 0.15, 0), Q(sB, T(y1) + 0.1, y1), Q(sA, T(y1) + 0.1, y1), out, P.shade(W[2], k));
          const ym = lerp(y1, h, 0.5);
          M.quadColors(Q(sA, T(y1), y1), Q(sB, T(y1), y1), Q(sB, T(ym), ym), Q(sA, T(ym), ym), out, [P.shade(W[1], k * 0.92), P.shade(W[1], k * 0.92), P.shade(W[1], k), P.shade(W[1], k)]);
          M.quadColors(Q(sA, T(ym), ym), Q(sB, T(ym), ym), Q(sB, T(h), h), Q(sA, T(h), h), out, [P.shade(W[0], k * 0.95), P.shade(W[0], k * 0.95), P.shade(W[0], k * 1.05), P.shade(W[0], k * 1.05)]);
        }
        M.quad(Q(p0, -t / 2, h), Q(p1, -t / 2, h), Q(p1, t / 2, h), Q(p0, t / 2, h), [0, 1, 0], sh(W[3], 0.92));
        M.quad(Q(p0, -t / 2, 0), Q(p1, -t / 2, 0), Q(p1, -t / 2, h), Q(p0, -t / 2, h), [-nx, 0, -nz], sh(W[1], 0.88));
        if (lv > 1 || o.merlon === false) continue;
        // 女墙与垛口
        const pt = 0.5, A = Q(p0, t / 2 - pt / 2, h), yaw = Math.atan2(-uz, ux) / D2R;
        M.push().translate(A[0], h, A[2]).rotate(0, yaw, 0);
        const len = p1 - p0;
        M.color = W[3]; M.box([len / 2, ph / 2, 0], [len, ph, pt], sh(W[3], 1.06), 'tfk');
        if (!lv) {
          const step = o.mstep || 2.3, m = Math.max(1, Math.round(len / step)), mw = len / m * 0.54, mh = o.mh || 0.75;
          for (let q = 0; q < m; q++) {
            const xq = len * (q + 0.5) / m;
            if (o.merlon === 'step') { M.box([xq, ph + mh * 0.3, 0], [mw, mh * 0.6, pt], null, 'tfkrl'); M.box([xq, ph + mh * 0.85, 0], [mw * 0.45, mh * 0.5, pt], null, 'tfk'); }
            else if (o.merlon === 'round') { M.box([xq, ph + mh * 0.35, 0], [mw, mh * 0.7, pt], null, 'fkrl'); M.quad([xq - mw / 2, ph + mh * 0.7, pt / 2], [xq, ph + mh * 1.15, pt / 2], [xq, ph + mh * 1.15, -pt / 2], [xq - mw / 2, ph + mh * 0.7, -pt / 2], [-1, 1, 0], sh(W[3], 1.05)); M.quad([xq + mw / 2, ph + mh * 0.7, pt / 2], [xq, ph + mh * 1.15, pt / 2], [xq, ph + mh * 1.15, -pt / 2], [xq + mw / 2, ph + mh * 0.7, -pt / 2], [1, 1, 0], sh(W[3], 1.05)); }
            else M.box([xq, ph + mh / 2, 0], [mw, mh, pt], sh(W[3], 1.08), 'tfkrl');
          }
        }
        M.pop();
      }
    }
  }
  /** 方墩（城台、角台）：收分、石脚、顶上一圈女墙；→ 顶 y */
  function pier(K, x, z, w, d, h, kind, o) {
    o = o || {};
    const M = K.M, W = WALL[kind].map(H), b = o.bat != null ? o.bat : 0.4, y0 = o.y || 0, y1 = Math.min(1.2, h * 0.22);
    const ringQ = (ya, yb, ea, eb, ca, cb) => {
      const A = [w / 2 + ea, d / 2 + ea], B = [w / 2 + eb, d / 2 + eb];
      for (const [s, n] of [[0, [0, 0.1, 1]], [1, [1, 0.1, 0]], [2, [0, 0.1, -1]], [3, [-1, 0.1, 0]]]) {
        const c = [[-1, 1], [1, 1], [1, -1], [-1, -1]], p = c[s], q = c[(s + 1) % 4], k = 0.97 + 0.06 * K.r();
        M.quadColors([x + p[0] * A[0], ya, z + p[1] * A[1]], [x + q[0] * A[0], ya, z + q[1] * A[1]], [x + q[0] * B[0], yb, z + q[1] * B[1]], [x + p[0] * B[0], yb, z + p[1] * B[1]], n, [P.shade(ca, k), P.shade(ca, k), P.shade(cb, k), P.shade(cb, k)]);
      }
    };
    if (K.lv > 1) ringQ(y0, y0 + h, b, 0, sh(W[1], 0.88), W[0]);
    else { ringQ(y0, y0 + y1, b + 0.2, b * 0.8 + 0.12, sh(W[2], 0.95), W[2]); ringQ(y0 + y1, y0 + lerp(y1, h, 0.5), b * 0.8, b * 0.4, sh(W[1], 0.93), W[1]); ringQ(y0 + lerp(y1, h, 0.5), y0 + h, b * 0.4, 0, sh(W[0], 0.95), sh(W[0], 1.04)); }
    M.quad([x - w / 2, y0 + h, z - d / 2], [x + w / 2, y0 + h, z - d / 2], [x + w / 2, y0 + h, z + d / 2], [x - w / 2, y0 + h, z + d / 2], [0, 1, 0], sh(W[3], 0.95));
    if (K.lv < 1 && o.crown !== false) {
      const t = 0.42, ph = 0.8;
      M.color = W[3];
      for (const [px, pz, pw, pd, m] of [[0, d / 2 - t / 2, w, t, 1], [0, -d / 2 + t / 2, w, t, 1], [w / 2 - t / 2, 0, t, d, 0], [-w / 2 + t / 2, 0, t, d, 0]]) {
        M.box([x + px, y0 + h + 0.2, z + pz], [pw, 0.4, pd], sh(W[3], 1.05), 'tfkrl');
        const len = m ? pw : pd, q = Math.max(2, Math.round(len / 1.9));
        for (let i = 0; i < q; i++) { const s = len * ((i + 0.5) / q - 0.5); M.box([x + px + (m ? s : 0), y0 + h + 0.4 + ph * 0.42, z + pz + (m ? 0 : s)], [m ? len / q * 0.55 : t, ph * 0.84, m ? t : len / q * 0.55], sh(W[3], 1.08), 'tfkrl'); }
      }
    }
    return y0 + h;
  }
  /** 门洞（贴在 z 面上）：石券、深色门道、门扇（夜里透光） */
  function arch(K, x, y, z, w, h, o) {
    o = o || {};
    if (K.lv > 1) { glow(K, [x - w / 2, y, z + 0.06], [x + w / 2, y, z + 0.06], [x + w / 2, y + h, z + 0.06], [x - w / 2, y + h, z + 0.06], [0, 0, 1], o.door || '#5A2A20'); return; }
    const M = K.M, n = 6, pts = [[-1, 0], [-1, 1 - w / 2 / h]], pointed = o.kind === 'point';
    for (let i = 1; i < n; i++) { const a = Math.PI * (1 - i / n); pts.push([Math.cos(a) * (pointed ? 0.9 : 1), 1 - w / 2 / h + Math.sin(a) * w / 2 / h * (pointed && i === n / 2 ? 1.35 : 1)]); }
    pts.push([1, 1 - w / 2 / h], [1, 0]);
    const f = 1.28, F = o.frame ? cx(o.frame) : sh('#E2D6BC', 1), q = (p, k, dz) => [x + p[0] * w / 2 * k, y + p[1] * h * (p[1] > 0 ? 1 + (k - 1) * 0.55 : 1), z + dz];
    for (let i = 0; i + 1 < pts.length; i++) M.quad(q(pts[i], f, 0.05), q(pts[i + 1], f, 0.05), q(pts[i + 1], 1, 0.05), q(pts[i], 1, 0.05), [0, 0, 1], P.shade(F, i % 2 ? 0.94 : 1.03));
    M.nightEmission = 0.6;
    for (let i = 1; i + 1 < pts.length; i++) M.triangleFacing(q(pts[0], 1, 0.08), q(pts[i], 1, 0.08), q(pts[i + 1], 1, 0.08), [0, 0, 1], cx(o.door || '#8E2F22'));
    M.nightEmission = 0;
    if (!K.lv && o.leaf !== false) M.quad([x - 0.08, y, z + 0.1], [x + 0.08, y, z + 0.1], [x + 0.08, y + h * 0.95, z + 0.1], [x - 0.08, y + h * 0.95, z + 0.1], [0, 0, 1], cx('#3E1A14'));
  }
  /** 圆塔：瓦锥顶 / 垛口 / 平顶 */
  function tower(K, x, z, r, h, kind, o) {
    o = o || {};
    const W = (WALL[kind] || kind).map(H), n = K.lv > 1 ? 6 : o.n || 10, y = o.y || 0, M = K.M;
    M.push().translate(x, y, z);
    M.lathe([[r * 1.12, 0], [r * 1.08, h * 0.16], [r * 1.0, h * 0.18], [r * 0.95, h]], n, false, false, true, [sh(W[2], 0.9), W[2], W[1], sh(W[0], 1.04)]);
    if (o.cone) { const p = pals()[o.cone]; if (K.lv < 2) M.lathe([[r * 0.86, h], [r * 0.86, h + 0.9]], n, false, false, false, [cx('#5E4636'), cx('#5E4636')]); M.lathe([[r * 1.24, h + (K.lv < 2 ? 0.8 : 0)], [r * 0.66, h + 0.8 + r * 0.72], [0, h + 0.8 + r * (o.ch || 1.7)]], n, false, true, false, [p.e, p.t, P.shade(p.t, 1.1)]); }
    else if (K.lv < 1) { M.color = W[3]; const m = Math.max(5, Math.round(r * 3.2)); for (let i = 0; i < m; i++) { const a = i / m * TAU; M.push().translate(Math.cos(a) * r * 0.86, h, Math.sin(a) * r * 0.86).rotate(0, -a / D2R, 0); M.box([0, 0.45, 0], [0.45, 0.9, r * 3.2 / m], sh(W[3], 1.08), 'tfkrl'); M.pop(); } }
    M.pop();
    return y + h;
  }

  // -------- 地面、水、树、旗 --------
  /**
   * 城下的地：不规则的圆形土台，中间铺地、外圈渐变成草 / 沙，边缘缓缓沉进地形。col = [铺地, 外圈, 裙边]
   */
  function ground(K, R, col, o) {
    o = o || {};
    const M = K.Mp, n = K.lv > 1 ? 10 : 22, wob = i => 1 + (o.wob != null ? o.wob : 0.05) * Math.sin(i * 2.4 + K.seed) + 0.025 * Math.sin(i * 5.1), p = (i, r, y) => { const a = (i + 0.5) / n * TAU, k = wob(i % n); return [Math.cos(a) * r * k, y, Math.sin(a) * r * k]; };
    const c0 = cx(col[0]), c1 = cx(col[1]), c2 = cx(col[2] || col[1]), ri = o.ri || 0.8;
    for (let i = 0; i < n; i++) {
      const k = 0.97 + 0.06 * K.r();
      M.triangleFacing([0, 0, 0], p(i, R * ri, 0), p(i + 1, R * ri, 0), [0, 1, 0], P.shade(c0, k));
      M.quadColors(p(i, R * ri, 0), p(i + 1, R * ri, 0), p(i + 1, R, -0.25), p(i, R, -0.25), [0, 1, 0], [c0, c0, c1, c1]);
      M.quadColors(p(i, R, -0.25), p(i + 1, R, -0.25), p(i + 1, R * 1.17, -2.6), p(i, R * 1.17, -2.6), [0, 1, 0], [c1, c1, c2, c2]);
    }
  }
  /** 夜里街上的一片灯光（白天与地面同色） */
  function streetGlow(K, x, z, r, col, y) {
    const M = K.Mp, c = mix(col, '#F0A050', 0.1), n = 8, yy = y == null ? 0.07 : y;
    M.nightEmission = 0.8; const i0 = M.addVertex([x, yy, z], [0, 1, 0], c); M.nightEmission = 0.004;
    const rim = []; for (let i = 0; i < n; i++) { const a = i / n * TAU; rim.push(M.addVertex([x + Math.cos(a) * r, yy, z + Math.sin(a) * r], [0, 1, 0], c)); }
    for (let i = 0; i < n; i++) M.addTri(i0, rim[(i + 1) % n], rim[i]);
    M.nightEmission = 0;
  }
  const road = (K, x0, z0, x1, z1, w, c, y) => { const M = K.Mp, dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1, nx = -dz / l * w / 2, nz = dx / l * w / 2, yy = y == null ? 0.05 : y; M.quad([x0 + nx, yy, z0 + nz], [x1 + nx, yy, z1 + nz], [x1 - nx, yy, z1 - nz], [x0 - nx, yy, z0 - nz], [0, 1, 0], cx(c)); };
  const disc = (K, x, z, rx, rz, c, y, n) => { const M = K.Mp, m = n || 12, yy = y == null ? 0.05 : y; for (let i = 0; i < m; i++) { const a = i / m * TAU, b = (i + 1) / m * TAU; M.triangleFacing([x, yy, z], [x + Math.cos(a) * rx, yy, z + Math.sin(a) * rz], [x + Math.cos(b) * rx, yy, z + Math.sin(b) * rz], [0, 1, 0], cx(c)); } };
  /** 水面（长条 / 方池），带浅色岸 */
  function pool(K, x, z, w, d, o) {
    o = o || {};
    const M = K.Mp, y = o.y || 0.09;
    if (K.lv < 2) { const b = cx(o.bank || '#D8CCB0'), e = o.edge || 0.5; M.quad([x - w / 2 - e, y - 0.02, z - d / 2 - e], [x + w / 2 + e, y - 0.02, z - d / 2 - e], [x + w / 2 + e, y - 0.02, z + d / 2 + e], [x - w / 2 - e, y - 0.02, z + d / 2 + e], [0, 1, 0], b); }
    const c = cx(o.col || '#4FA6A6'), c2 = sh(c, 1.2); M.quadColors([x - w / 2, y, z - d / 2], [x + w / 2, y, z - d / 2], [x + w / 2, y, z + d / 2], [x - w / 2, y, z + d / 2], [0, 1, 0], [c, c2, c, c2]);
  }
  function moat(K, r0, r1, c, bank) {
    const M = K.Mp, n = K.lv > 1 ? 10 : 24, p = (i, r, y) => { const a = (i + 0.5) / n * TAU; return [Math.cos(a) * r, y, Math.sin(a) * r]; }, w = cx(c || '#4C9EA2'), w2 = sh(w, 1.18), b = cx(bank || '#A09A6A');
    for (let i = 0; i < n; i++) {
      M.quadColors(p(i, r0, 0.05), p(i + 1, r0, 0.05), p(i + 1, r1, 0.05), p(i, r1, 0.05), [0, 1, 0], i % 2 ? [w, w2, w, w2] : [w2, w, w2, w]);
      if (K.lv < 2) { M.quad(p(i, r1, 0.07), p(i + 1, r1, 0.07), p(i + 1, r1 + 0.9, 0.1), p(i, r1 + 0.9, 0.1), [0, 1, 0], b); M.quad(p(i, r0 - 0.7, 0.1), p(i + 1, r0 - 0.7, 0.1), p(i + 1, r0, 0.07), p(i, r0, 0.07), [0, 1, 0], sh(b, 1.06)); }
    }
  }
  /** 拱桥（跨壕沟 / 水巷），朝 Z */
  function bridge(K, x, z, w, len, c, yaw) {
    at(K, x, 0, z, yaw || 0, () => {
      const M = K.M, n = K.lv ? 2 : 4, y = t => 0.15 + 0.85 * Math.sin(t * Math.PI), col = cx(c || '#D8CCB2');
      for (let i = 0; i < n; i++) {
        const a = i / n, b = (i + 1) / n, za = (a - 0.5) * len, zb = (b - 0.5) * len;
        M.quad([-w / 2, y(a), za], [w / 2, y(a), za], [w / 2, y(b), zb], [-w / 2, y(b), zb], [0, 1, 0], col);
        for (const s of [-1, 1]) M.quad([s * w / 2, 0, za], [s * w / 2, 0, zb], [s * w / 2, y(b) + 0.45, zb], [s * w / 2, y(a) + 0.45, za], [s, 0, 0], sh(col, 0.9));
      }
    });
  }
  const LEAF = { huai: '#4E8038', oak: '#5E8E40', willow: '#7FA548', bodhi: '#467C3A', olive: '#8A9C66', pine: '#37684A', cedar: '#3A665A', cypress: '#345E3C', poplar: '#6C9A42', fig: '#5A8A42', autumn: null, plum: null, cherry: null, huyang: null, peach: null };
  const SHOW = { autumn: ['#F6B454', '#DC6E30', '#8E3E26'], cherry: ['#FFE4EE', '#F6B6CA', '#C27C96'], plum: ['#F9C8D0', '#E08098', '#96506A'], peach: ['#FFD9E0', '#F2A2B6', '#B66C84'], huyang: ['#F6D25E', '#E0A636', '#9C7028'] };
  const _fol = {};
  function tree(K, x, z, s, kind, y0) {
    if (K.lv > 1 && K.r() < 0.45) return;
    const M = K.M, y = y0 || 0, sw = SHOW[kind], f = _fol[kind] || (_fol[kind] = sw ? { top: H(sw[0]), side: H(sw[1]), bottom: H(sw[2]) } : LP.foliage(1, H(LEAF[kind] || LEAF.huai), 6, { topVal: 1.02, coolMix: 0.4 }));
    if (kind === 'palm' || kind === 'coconut') return palm(K, x, z, s, y);
    const slim = kind === 'poplar' || kind === 'cypress', needle = kind === 'pine' || kind === 'cedar' || kind === 'cypress', keep = [M.leafy, M.leafMax, M.leafKind];
    const h = slim ? 1.0 * s : (needle ? 1.6 : 2.2) * s, cr = slim ? 1.15 * s : 2.0 * s, top = slim ? h + 7.4 * s : needle ? h + 6.4 * s : h + cr * 2.1;
    if (K.lv < 2) cyl(K, x, y, z, 0.3 * s, 0.2 * s, h + 0.6 * s, 4, '#6E4E38', '#8A6448');
    const ramp = LP.canopyRamp(f.top, f.side, f.bottom, y + h, y + top, { coolMix: sw ? 0.1 : 0.35 });
    M.leafy = K.lv > 1 ? 0 : K.lv ? 0.55 : 0.85; M.leafMax = K.lv ? 7 : 13; M.leafKind = needle ? 1 : 0.5;
    M.wind = 0.22; M.windGradient = true; M.windY0 = y + h; M.windY1 = y + top;
    const yw = (x * 31 + z * 17) % 360;
    if (slim) { M.softLump([x, y + h + 2.0 * s, z], [cr, 2.3 * s, cr], 0, yw, ramp, 0.1); M.softLump([x, y + h + 5.0 * s, z], [cr * 0.78, 2.5 * s, cr * 0.78], 0, yw + 40, ramp, 0.1); }
    else if (needle) { for (let i = 0; i < 3; i++) M.softLump([x, y + h + (0.6 + i * 1.75) * s, z], [cr * (1.0 - i * 0.29), 1.15 * s, cr * (1.0 - i * 0.29)], 0, yw + i * 40, ramp, 0.1); }
    else {
      M.softLump([x, y + h + cr * 0.75, z], [cr, cr * 0.82, cr], 0, yw, ramp, 0.12);
      if (K.lv < 2) { M.softLump([x + cr * 0.72, y + h + cr * 0.5, z + cr * 0.25], [cr * 0.62, cr * 0.5, cr * 0.6], 0, yw + 50, ramp, 0.12); M.softLump([x - cr * 0.62, y + h + cr * 0.6, z - cr * 0.2], [cr * 0.62, cr * 0.52, cr * 0.6], 0, yw + 110, ramp, 0.12); }
    }
    M.wind = 0; M.windGradient = false;
    [M.leafy, M.leafMax, M.leafKind] = keep;
  }
  function palm(K, x, z, s, y) {
    const M = K.M, h = (6.0 + K.r() * 1.6) * s, lean = (K.r() - 0.5) * 1.6 * s, tx = x + lean, ty = (y || 0) + h, tz = z + lean * 0.4, g = H('#5C9A3E'), gd = H('#3C7236');
    M.color = H('#9E7E56'); M.segment([x, y || 0, z], [tx, ty, tz], 0.3 * s, 0.18 * s, K.lv ? 3 : 5, false, false);
    const n = K.lv > 1 ? 3 : K.lv ? 5 : 7, R = 2.7 * s;
    M.wind = 0.3;
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + x, c = Math.cos(a), q = Math.sin(a), out = LP.V.norm([c, -0.42, q]), side = [-q, 0, c];
      M.leafCard([tx + c * R * 0.5, ty - 0.1 * s, tz + q * R * 0.5], out, side, [c * 0.4, 0.9, q * 0.4], R * 0.72, i % 2 ? g : gd, 1, a * 5, true, R * 0.42);
    }
    M.leafCard([tx, ty + 0.35 * s, tz], [1, 0, 0], [0, 0, 1], [0, 1, 0], R * 0.8, P.shade(g, 1.15), 1, x, false);
    M.wind = 0;
  }
  function flag(K, x, y, z, h, c, w) {
    if (K.lv > 1) return;
    const M = K.M, col = cx(c), L = w || 1.7;
    M.color = H('#5A4026'); M.segment([x, y, z], [x, y + h, z], 0.12, 0.08, 4, false, true);
    M.wind = 0.4;
    const a = [x + 0.1, y + h - 0.1, z], b = [x + L, y + h - 0.35, z + 0.25], d = [x + L, y + h - 1.4, z + 0.25], e = [x + 0.1, y + h - 1.35, z];
    M.quad(a, b, d, e, [0, 0, 1], col); M.quad(a, b, d, e, [0, 0, -1], P.shade(col, 0.85));
    M.wind = 0;
  }
  /** 在街格里摆房子：gx / gz = 格心坐标表，keep(x, z) = 可放；draw(x, z, i, r) */
  function lots(K, xs, zs, keep, draw) {
    let i = 0;
    for (const z of zs) for (const x of xs) {
      const jx = (K.r() - 0.5) * 0.7, jz = (K.r() - 0.5) * 0.7, r = K.r();
      if (!keep(x, z)) continue;
      i++;
      if (K.lv > 1 && i % 2) continue;
      draw(x + jx, z + jz, i, r);
    }
  }
  const square = r => [[-r, r], [r, r], [r, -r], [-r, -r]];        // 0 南、1 东、2 北、3 西
  const ngon = (n, r, off, rz) => { const p = []; for (let i = 0; i < n; i++) { const a = (off || 0) + i / n * TAU; p.push([Math.cos(a) * r, Math.sin(a) * (rz || r)]); } return p; };

  // ============================================================== 汉 --
  const HAN = {
    cp: { wall: 'loess', pal: 'slate', house: ['slate', 'slate', 'grey', 'thatch'], plaster: ['#F0E4CA', '#E4D2AE'], ground: ['#CDB88E', '#A9A464', '#8C9452'], trees: ['huai', 'poplar', 'peach'], timber: '#A83A2A' },
    jn: { wall: 'brick', pal: 'black', house: ['black', 'black', 'black', 'grey'], plaster: ['#FAF5EA', '#F2ECDE'], ground: ['#C6C2A6', '#8CA45E', '#6E944E'], trees: ['willow', 'plum', 'willow'], timber: '#7A3426', water: true, horse: true },
    shu: { wall: 'grey', pal: 'green', house: ['green', 'wood', 'slate', 'green'], plaster: ['#EAD8B4', '#C99A66'], ground: ['#B8AE82', '#7E9C54', '#5E8646'], trees: ['pine', 'huai', 'bodhi'], timber: '#8A3E28', hill: true },
    ln: { wall: 'red', pal: 'green', house: ['green', 'palm', 'red', 'green'], plaster: ['#F0D8A8', '#E2B884'], ground: ['#D2AC7A', '#84A252', '#5E8E46'], trees: ['palm', 'bodhi', 'palm'], timber: '#A8402C' },
    xl: { wall: 'mud', pal: 'grey', house: ['flat', 'flat', 'grey', 'flat'], plaster: ['#E2C08C', '#D6B07A'], ground: ['#DAC08E', '#C4B07A', '#A89C68'], trees: ['poplar', 'huyang', 'poplar'], timber: '#8E4630', tall: true },
    ne: { wall: 'grey', pal: 'grey', house: ['grey', 'thatchDark', 'grey', 'slate'], plaster: ['#E6DCC6', '#D8C6A2'], ground: ['#C0B48E', '#94A062', '#748C52'], trees: ['pine', 'pine', 'autumn'], timber: '#8E3A2A' },
  };
  function han(K, o) {
    const S = HAN[o.region] || HAN.cp, cap = o.cap, big = o.tier >= 1, R = 17.6, h = S.tall ? 6.2 : 4.6, roofPal = cap ? 'gold' : S.pal;
    ground(K, S.water ? 25.2 : 23.8, S.ground, { ri: 0.84 });
    if (S.water) { moat(K, 20.2, 22.8, '#4FA2A4', '#9AA468'); bridge(K, 0, 21.6, 4.4, 5.6, '#D8D2C2'); }
    road(K, 0, S.water ? 19 : 26, 0, -2, 4.2, sh(S.ground[0], 1.12)); road(K, -R, 4.5, R, 4.5, 2.6, sh(S.ground[0], 1.08));
    streetGlow(K, 0, 9, 7.5, sh(S.ground[0], 1.1), 0.08);
    ring(K, square(R), { h, t: 2.4, kind: S.wall, gates: [{ i: 0, u: 0.5, w: 10 }] });
    // 角楼（东北角为旗台）
    for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1]]) {
      const y = pier(K, sx * R, sz * R, 5.4, 5.4, h + 0.9, S.wall, { crown: false });
      if (S.tall) { pier(K, sx * R, sz * R, 3.6, 3.6, 3.4, S.wall, { y }); } else lou(K, sx * R, y, sz * R, 3.9, 3.9, big ? 2 : 1, { pal: S.pal, wall: S.plaster[0], post: S.timber, kind: 'pyr', h: 2.1, over: 1.0, lift: 0.7, rise: 2.4, finial: '#D8A03C' });
    }
    pier(K, R, -R, 4.6, 4.6, h + 0.6, S.wall);
    // 南门城楼
    const gy = pier(K, 0, R + 0.5, 13, 5.6, h + 1.9, S.wall);
    arch(K, 0, 0, R + 0.5 + 2.8 + 0.34, 3.4, 4.6, { door: '#9E3324', frame: '#E6DAC0' });
    lou(K, 0, gy, R + 0.4, 10.4, 4.2, 2, { pal: S.pal, wall: '#F2E6CC', post: S.timber, h: 2.5, over: 1.35, lift: 1.0, rise: 2.6, rib: true, horn: '#D8A03C' });
    lamp(K, -5.2, h + 3.4, R + 4.4, { color: '#FF9A50', range: 11, intensity: 1.5 }); lamp(K, 5.2, h + 3.4, R + 4.4, { color: '#FF9A50', range: 11 });
    for (const s of [-1, 1]) flag(K, s * 6.1, gy + 0.6, R + 2.6, 3.6, S === HAN.xl ? '#C8492E' : '#BE3A28', 1.6);
    // 主殿
    const hz = -7.4, tw = cap ? 17 : big ? 14.6 : 13, td = cap ? 11.6 : 10;
    let y = 0;
    for (const k of cap ? [1, 0.88, 0.77] : [1, 0.86]) { box(K, 0, y, hz, tw * k, 0.95, td * k, '#D9CFB8', '#F2EAD8'); y += 0.95; }
    if (K.lv < 2) for (let i = 0; i < 3; i++) box(K, 0, 0, hz + td / 2 + 0.35 + 0.6 * i, 3.4, y * (3 - i) / 3.4, 0.7, '#E6DCC6', '#F4ECDC', 'tfrl');
    const hw = tw * 0.66, hd = td * 0.6;
    lou(K, 0, y, hz, hw, hd, cap ? 3 : 2, { pal: roofPal, wall: '#F4E8CE', post: S.timber, h: 3.2, sx: 0.74, over: 1.7, lift: 1.2, rise: cap ? 3.4 : 3.6, skirt: 1.5, rib: true, horn: '#E9B949' });
    lamp(K, 0, y + 1.6, hz + td * 0.42, { range: 12, intensity: 1.5 });
    if (cap) for (const s of [-1, 1]) { const q = pier(K, s * 5.6, 5.0, 2.8, 2.8, 5.4, 'stone', { crown: false }); lou(K, s * 5.6, q, 5.0, 2.2, 2.2, 2, { pal: 'gold', wall: '#F4E8CE', post: S.timber, kind: 'pyr', h: 1.7, over: 0.9, lift: 0.6, rise: 1.8, skirt: 0.8, finial: '#E9B949' }); }
    // 望楼：大城一座五层楼阁
    if (big || o.variant) { const n = big ? 4 : 3; pier(K, -11.8, -11.6, 5.2, 5.2, 1.4, S.wall, { crown: false }); lou(K, -11.8, 1.4, -11.6, 4.4, 4.4, n, { pal: roofPal, wall: S.plaster[0], post: S.timber, kind: 'pyr', h: 2.3, sx: 0.84, over: 1.0, lift: 0.7, rise: 2.2, skirt: 0.85, finial: '#E9B949' }); }
    if (S.tall) { const q = pier(K, 11.6, -10.6, 5, 5, 9.5, 'mud', { bat: 0.9 }); if (K.lv < 2) { hut(K, 11.6, -10.6, 2.8, 2.8, 1.8, { y: q, pal: 'wood', kind: 'hip', wall: '#B88A58' }); } lamp(K, 11.6, q + 2.5, -10.6, { color: '#FF8A40', range: 12, intensity: 1.8, flicker: 0.5 }); }
    // 坊屋
    const xs = [-13.9, -9.6, -5.4, 5.4, 9.6, 13.9], zs = [-14, -10.4, -6.8, -3.2, 0.4, 7.4, 10.6, 13.6];
    lots(K, xs, zs, (x, z) => !(Math.abs(x) < tw / 2 + 1.4 && z < 1.4) && !((big || o.variant) && x < -8 && z < -7) && !(S.tall && x > 8 && z < -6) && !(x > 10 && z < -12) && !(cap && Math.abs(x) < 6 && z > 4 && z < 9), (x, z, i, r) => {
      const pal = S.house[Math.floor(r * 3.99)], wall = S.plaster[i % 2], side = r > 0.62 ? 90 : 0, w = 3.2 + r * 0.5, d = 2.35;
      if (pal === 'flat') flat(K, x, z, 3.9, 3.4, 2.4, { wall, up: r > 0.5, awn: r < 0.25 ? '#B5432F' : null });
      else hut(K, x, z, w, d, 2.2 + (i % 3) * 0.25, { pal, wall, yaw: side, horse: S.horse && r < 0.62, rise: pal[0] === 't' ? 1.75 : 1.45, over: 0.42 });
    });
    if (S.water) { pool(K, 8.6, 3.2, 1.7, 21, { col: '#4FA2A4', edge: 0.35, bank: '#D6D0BE' }); bridge(K, 8.6, 4.6, 2.2, 3.2, '#D8D2C2', 90); }
    // 树
    const T = S.trees;
    for (const [x, z, s, k] of [[-3.4, 14.2, 0.8, 0], [3.4, 14.2, 0.8, 0], [-6.6, 2.6, 0.8, 2], [6.4, 1.8, 0.75, 2], [-7.6, -15.2, 0.9, 1], [7.4, -15.3, 0.95, 1], [15, 2, 0.75, 0], [-21.6, 7, 1.0, 1], [21.6, 10, 1.1, 0], [-20.8, -9, 1.0, 0]]) if (!(S.water && Math.abs(x) > 18)) tree(K, x, z, s, T[k]);
    if (S.hill && K.lv < 2) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) hut(K, s * 21.4, -4 + i * 5.4, 3.4, 2.7, 1.9, { pal: S.house[i], wall: S.plaster[1], yaw: 90 });
  }

  // ============================================================== 高句丽 / 三韩 --
  function korea(K, o) {
    const cap = o.cap, pal = cap ? 'teal' : 'grey';
    ground(K, 23.6, ['#C6B88E', '#8EA05E', '#6E8C50'], { wob: 0.08 });
    // 山城：不规则的石墙，沿北边的山脊升高
    const pts = [[-9, 18], [9, 18], [17, 10], [18.6, -5], [10, -15.6], [-7, -18], [-17.6, -9], [-18, 8]];
    disc(K, -1, -8, 15, 9.5, '#8EA05E', 0.06, 14);
    ring(K, pts, { h: 4.4, t: 2.2, kind: 'grey', gates: [{ i: 0, u: 0.5, w: 8 }], bat: 0.7 });
    for (const i of [2, 5, 6, 7]) { const p = pts[i], y = pier(K, p[0], p[1], 4.4, 4.4, 5.4, 'grey', { crown: false, bat: 0.7 }); lou(K, p[0], y, p[1], 3.2, 3.2, 1, { pal, wall: '#E9DEC8', post: '#A8402C', kind: 'pyr', h: 1.9, over: 1.0, lift: 0.8, rise: 2.0, finial: '#D8A03C' }); }
    const g = pier(K, 0, 18.4, 10, 5, 5.4, 'grey', { bat: 0.6 }); arch(K, 0, 0, 21.4, 3, 3.9, { door: '#7E2E22', frame: '#D8D2C2' });
    lou(K, 0, g, 18.4, 8, 3.8, 1, { pal, wall: '#3E8A74', post: '#A8402C', h: 2.4, over: 1.5, lift: 1.1, rise: 2.5, rib: true, horn: '#D8A03C' });
    lamp(K, 0, 6.4, 22, { range: 10, color: '#FF9A50' });
    // 山上的王宫：石台 + 青绿丹青的殿
    box(K, -1, 0, -8, 18, 2.0, 11, '#A29E90', '#BDB48E'); box(K, -1, 2, -8.6, 13.6, 1.0, 8, '#C8C4B6', '#E2DAC8');
    lou(K, -1, 3, -8.8, 9.4, 5, 2, { pal, wall: '#F0E6D0', wall2: '#3E8A74', post: '#A8402C', h: 3, sx: 0.72, over: 1.6, lift: 1.3, rise: 3, skirt: 1.3, rib: true, horn: '#E9B949' });
    if (cap || o.tier) for (const s of [-1, 1]) hut(K, -1 + s * 8.4, -6.4, 3.2, 6, 2.6, { y: 2, pal, wall: '#F0E6D0', kind: 'hip', lift: 0.5 });
    streetGlow(K, 0, 8, 7, '#C6B88E');
    lots(K, [-13, -8.6, -4.4, 4.4, 8.6, 13], [1.4, 5.8, 10.2, 13.8], (x, z) => Math.abs(x) + z * 0.55 < 18.4, (x, z, i, r) => hut(K, x, z, 3.4, 2.5, 2.1, { over: 0.5, pal: ['thatch', 'grey', 'thatchDark', 'grey'][Math.floor(r * 3.99)], wall: i % 2 ? '#EDE0C4' : '#DCC49A', yaw: r > 0.5 ? 90 : 0, kind: r > 0.4 ? 'hip' : 'gable', rise: 1.8 }));
    for (const [x, z, s, k] of [[-13.6, -10.6, 1.2, 'pine'], [-10.6, -13.6, 1.1, 'pine'], [9.4, -11.6, 1.2, 'pine'], [13.4, -6.6, 1.1, 'pine'], [12.8, -10.4, 0.9, 'autumn'], [-15, -3, 0.9, 'autumn'], [2.6, 14.6, 0.75, 'huai'], [-21, 1, 1.2, 'pine'], [21.4, 5, 1.2, 'pine']]) tree(K, x, z, s, k, z < -9 ? 0.5 : 0);
  }

  // ============================================================== 倭 --
  function wa(K, o) {
    ground(K, 23.4, ['#C4B484', '#8AA45C', '#66904C']);
    moat(K, 18.2, 20.6, '#4C9AA0', '#9AA060'); bridge(K, 0, 19.4, 3, 4.6, '#A07A50');
    palisade(K, ngon(20, 17, 0.157), 2.8, '#8E6A44', [4]);
    const cap = o.cap, k = cap || o.tier ? 1.25 : 1;
    // 高床的大殿：柱列、台、千木坚鱼木的草顶
    stilt(K, 0, -6, 9.6 * k, 5.6 * k, 3.6, 3.0, { pal: 'thatch', wall: '#B98A58', post: '#7E5A3A', chigi: '#C0402E', rise: 4.8 * k });
    torii(K, 0, 7.4, 3.2);
    for (const [x, z] of [[-11, -9.4], [11, -4.6]]) watch(K, x, z, 7.4, 'thatch');
    streetGlow(K, 0, 3.4, 6.5, '#C4B484');
    for (const [x, z, w] of [[-10.4, -1.6, 4.2], [-6.4, -12.6, 4], [6.4, -12.8, 4]]) stilt(K, x, z, w, 3, 1.6, 1.9, { pal: 'thatch', wall: '#A87C4E', post: '#7E5A3A' });
    for (const [x, z, r] of [[-11.8, 5.2, 2.5], [-7, 9, 2.4], [-2.8, 12.6, 2.2], [4.6, 11.8, 2.4], [9.2, 7.6, 2.5], [12.4, 2.6, 2.3], [11.4, -10, 2.2]]) roundH(K, x, z, r, 1.0, { pal: 'thatch', h2: 2.9, wall: '#9A7448' });
    for (const [x, z, s, q] of [[-13.6, -5.6, 0.85, 'cherry'], [6.8, 0.6, 0.85, 'cherry'], [-5.4, 3.8, 0.75, 'cherry'], [13.6, -2, 0.8, 'pine'], [-21.6, -6, 1.2, 'pine'], [-20.6, 9, 1.0, 'cherry'], [21.6, 8, 1.2, 'pine']]) tree(K, x, z, s, q);
  }
  function palisade(K, pts, h, c, skip) {
    const M = K.M, n = pts.length, col = cx(c);
    for (let i = 0; i < n; i++) {
      if (skip && skip.includes(i)) continue;
      const a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L, m = K.lv ? 1 : Math.max(2, Math.round(L / 0.95));
      for (let q = 0; q < m; q++) {
        const p = lerp(0, 1, q / m), p1 = (q + (K.lv ? 1 : 0.86)) / m, A = [lerp(a[0], b[0], p), lerp(a[1], b[1], p)], B = [lerp(a[0], b[0], p1), lerp(a[1], b[1], p1)], hh = h * (0.92 + 0.16 * K.r()), k = 0.9 + 0.2 * K.r(), mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
        for (const s of [1, -1]) {
          M.quadColors([A[0], 0, A[1]], [B[0], 0, B[1]], [B[0], hh, B[1]], [A[0], hh, A[1]], [nx * s, 0.1, nz * s], [P.shade(col, k * 0.7), P.shade(col, k * 0.7), P.shade(col, k), P.shade(col, k)]);
          if (!K.lv) M.triangleFacing([A[0], hh, A[1]], [B[0], hh, B[1]], [mid[0], hh + 0.6, mid[1]], [nx * s, 0.2, nz * s], P.shade(col, k * 1.2));
        }
      }
    }
  }
  /** 高脚屋 / 高床殿：柱、台、墙、陡坡顶（可带交叉的千木、翘脊） */
  function stilt(K, x, z, w, d, hp, h, o) {
    at(K, x, o.y || 0, z, o.yaw || 0, () => {
      const M = K.M, post = o.post || '#7E5A3A';
      if (K.lv < 2) { M.color = cx(post); const nx = Math.max(2, Math.round(w / 2.6)); for (let i = 0; i <= nx; i++) for (const s of [-1, 1]) M.box([-w / 2 + w * i / nx, hp / 2, s * (d / 2)], [0.34, hp, 0.34], null, 'fkrl'); }
      box(K, 0, hp, 0, w + 1.2, 0.35, d + 1.2, sh(post, 1.15), sh(post, 1.5));
      M.color = cx(o.wall); M.box([0, hp + 0.35 + h / 2, 0], [w * 0.9, h, d * 0.86], null, 'fkrl');
      if (K.lv < 2) { const zf = d * 0.43 + 0.04; glow(K, [-0.7, hp + 0.35, zf], [0.7, hp + 0.35, zf], [0.7, hp + 0.35 + h * 0.8, zf], [-0.7, hp + 0.35 + h * 0.8, zf], [0, 0, 1], '#5A3A26'); if (hp > 2) { M.color = cx(post); for (let i = 0; i < 3; i++) M.box([0, hp * (3 - i) / 6, d / 2 + 0.9 + i * 0.7], [1.6, hp * (3 - i) / 3, 0.7], sh(post, 1.5), 'tfrl'); } }
      const rise = o.rise || d * 0.9, y = hp + 0.35 + h, p = typeof o.pal === 'string' ? pals()[o.pal] : o.pal, W = w / 2 + 0.7, D = d / 2 + 0.9, ext = o.ext != null ? o.ext : 0.9;
      const up = o.saddle || 0;   // 脊两端上翘（南海的鞍形顶）
      for (const s of [1, -1]) {
        const seg = up && K.lv < 2 ? [-1, 0, 1] : [-1, 1];
        for (let i = 0; i + 1 < seg.length; i++) {
          const u0 = seg[i], u1 = seg[i + 1], E = (u, t) => [u * lerp(W, W + ext, t), y - 0.5 + (rise + 0.5) * t + up * t * u * u, s * D * (1 - t)];
          M.quadColors(E(u0, 0), E(u1, 0), E(u1, 0.5), E(u0, 0.5), [0, 0.8, s], [p.e, p.e, p.t, p.t]);
          M.quadColors(E(u0, 0.5), E(u1, 0.5), E(u1, 1), E(u0, 1), [0, 0.8, s], [p.t, p.t, P.shade(p.t, 1.1), P.shade(p.t, 1.1)]);
        }
      }
      for (const s of [-1, 1]) M.triangleFacing([s * W * 0.94, y - 0.4, -D * 0.9], [s * (W * 0.94 + ext * 0.8), y + rise * 0.94 + up, 0], [s * W * 0.94, y - 0.4, D * 0.9], [s, 0, 0], sh(o.wall, 0.86));
      if (K.lv < 2) {
        M.color = p.r;
        if (up) for (const s of [-1, 1]) M.beam([0, y + rise + 0.15, 0], [s * (W + ext), y + rise + up + 0.15, 0], 0.3, 0.3); else M.box([0, y + rise + 0.12, 0], [(W + ext) * 2, 0.36, 0.5], P.shade(p.r, 1.4), 'tfkrl');
        if (o.chigi) { M.color = cx(o.chigi); for (const s of [-1, 1]) for (const f of [-1, 1]) M.beam([s * (W + ext * 0.8), y + rise - 1.2, -f * 1.1], [s * (W + ext * 0.8), y + rise + 1.9, f * 1.0], 0.24, 0.24, [1, 0, 0]); if (!K.lv) for (let i = -2; i <= 2; i++) M.box([i * w * 0.2, y + rise + 0.5, 0], [0.36, 0.36, 1.9], cx('#E9B949'), 'tfkrl'); }
      }
    });
    lamp(K, x, (o.y || 0) + hp + 1.4, z + d / 2 + 1, { range: 9, intensity: 1.2 });
  }
  function torii(K, x, z, h) { const M = K.M, c = cx('#C0402E'); if (K.lv > 1) return; M.color = c; for (const s of [-1, 1]) M.box([x + s * h * 0.45, h / 2, z], [0.34, h, 0.34], null, 'fkrl'); M.box([x, h + 0.1, z], [h * 1.35, 0.36, 0.5], cx('#3E3A3A'), 'tfkrl'); M.box([x, h * 0.76, z], [h * 1.05, 0.26, 0.3], null, 'tfkrl'); }
  /** 望楼：四根斜柱、平台、小屋顶 */
  function watch(K, x, z, h, pal, o) {
    const M = K.M; o = o || {};
    M.color = cx(o.post || '#7E5A3A');
    if (K.lv < 2) for (const sx of [-1, 1]) for (const sz of [-1, 1]) M.beam([x + sx * 1.35, 0, z + sz * 1.35], [x + sx * 0.95, h, z + sz * 0.95], 0.3, 0.3); else M.box([x, h / 2, z], [1.6, h, 1.6], null, 'fkrl');
    box(K, x, h, z, 2.9, 0.9, 2.9, sh(o.post || '#7E5A3A', 1.2));
    if (K.lv < 2) { M.color = cx(o.post || '#7E5A3A'); for (const sx of [-1, 1]) for (const sz of [-1, 1]) M.box([x + sx * 1.2, h + 1.6, z + sz * 1.2], [0.2, 1.4, 0.2], null, 'fkrl'); }
    roof(K, x, h + 2.2, z, 2.4, 2.4, { pal, kind: 'pyr', over: 0.8, rise: 1.9, fascia: false });
    lamp(K, x, h + 1.6, z, { color: '#FF9A50', range: 9, flicker: 0.3 });
  }
  /** 圆屋：矮墙 + 厚草锥顶 */
  function roundH(K, x, z, r, h, o) {
    const p = pals()[o.pal || 'thatch'], n = K.lv > 1 ? 6 : 10, y = o.y || 0, M = K.M, h2 = o.h2 || r * 1.15;
    M.push().translate(x, y, z);
    M.color = cx(o.wall || '#B08A5A'); M.lathe([[r * 0.86, 0], [r * 0.86, h]], n, false, false, false, [sh(M.color, 0.85), M.color]);
    M.lathe([[r * 1.12, h - 0.45], [r * 1.1, h], [r * 0.62, h + h2 * 0.5], [r * 0.14, h + h2 * 0.94], [0, h + h2]], n, false, true, false, [p.r, p.e, p.t, P.shade(p.t, 1.12), p.r], (x * 13) % 40);
    if (K.lv < 1) { M.nightEmission = 0.7; M.quad([-0.5, 0, r * 0.9], [0.5, 0, r * 0.9], [0.5, h * 1.15, r * 0.9], [-0.5, h * 1.15, r * 0.9], [0, 0, 1], cx('#5A3A26')); M.nightEmission = 0; }
    M.pop();
  }

  // ============================================================== 草原 --
  function yurt(K, x, z, r, o) {
    o = o || {};
    const M = K.M, n = K.lv > 1 ? 6 : 12, h = r * 0.62, f = cx(o.felt || '#F4ECD8'), band = cx(o.band || '#B5432F'), top = cx(o.top || o.felt || '#FFF8E8');
    M.push().translate(x, o.y || 0, z);
    M.lathe([[r, 0], [r, h * 0.52], [r, h * 0.52], [r, h * 0.8], [r, h * 0.8], [r, h]], n, false, false, false, [sh(f, 0.86), f, band, band, f, f]);
    M.lathe([[r * 1.05, h - 0.06], [r * 0.84, h + r * 0.24], [r * 0.42, h + r * 0.44], [r * 0.16, h + r * 0.5]], n, n > 8, false, true, [sh(top, 0.9), top, sh(top, 1.04), cx('#B08A5C')]);
    if (K.lv < 1) { M.nightEmission = 0.75; M.quad([-0.7, 0, r + 0.03], [0.7, 0, r + 0.03], [0.7, h * 0.95, r + 0.03], [-0.7, h * 0.95, r + 0.03], [0, 0, 1], cx(o.door || '#D8763A')); M.nightEmission = 0; if (o.trim) for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, c = Math.cos(a), s = Math.sin(a); M.quad([c * r * 1.0, h + r * 0.06, s * r * 1.0], [c * r * 0.42 - s * 0.22, h + r * 0.47, s * r * 0.42 + c * 0.22], [c * r * 0.42 + s * 0.22, h + r * 0.47, s * r * 0.42 - c * 0.22], [c * r * 1.0 + s * 0.3, h + r * 0.06, s * r * 1.0 - c * 0.3], [c * 0.4, 1, s * 0.4], cx(o.trim)); } }
    if (o.finial) { M.color = cx('#E9B949'); M.cone([0, h + r * 0.46, 0], r * 0.16, r * 0.5, 6); }
    M.pop();
    lamp(K, x, (o.y || 0) + 1, z + r + 0.6, { range: 7, intensity: 1.0 });
  }
  function wagon(K, x, z, yaw, cover) {
    if (K.lv > 1) return;
    at(K, x, 0, z, yaw, () => {
      const M = K.M; box(K, 0, 0.8, 0, 3.6, 0.4, 1.8, '#8A6644');
      M.color = H('#5E442E'); for (const s of [-1, 1]) for (const f of K.lv ? [0] : [-1, 1]) { M.push().translate(f * 1.1, 0.75, s * 1.0).rotate(90 * s, 0, 0); M.cylinder([0, 0, 0], 0.75, 0.75, 0.16, 7, false, false, true); M.pop(); }
      const c = cx(cover || '#EFE2C4'), n = 4; for (let i = 0; i < n; i++) { const a = i / n * Math.PI, b = (i + 1) / n * Math.PI; M.quad([-1.7, 1.2 + Math.sin(a) * 1.35, Math.cos(a) * 0.95], [1.7, 1.2 + Math.sin(a) * 1.35, Math.cos(a) * 0.95], [1.7, 1.2 + Math.sin(b) * 1.35, Math.cos(b) * 0.95], [-1.7, 1.2 + Math.sin(b) * 1.35, Math.cos(b) * 0.95], [0, Math.sin((a + b) / 2), Math.cos((a + b) / 2)], i % 2 ? c : sh(c, 0.93)); }
    });
  }
  function fire(K, x, z, s, y) {
    const M = K.M; if (K.lv > 1) return;
    M.color = H('#6A5A4C'); M.cylinder([x, y || 0, z], 0.9 * s, 0.7 * s, 0.3, 6, false, false, true);
    M.emission = 0.9; M.color = H('#FF9A3C'); M.cone([x, (y || 0) + 0.3, z], 0.5 * s, 1.3 * s, 5); M.emission = 0;
    lamp(K, x, (y || 0) + 1.2, z, { color: '#FF9A48', range: 13 * s, intensity: 2, flicker: 0.5, haloSize: 1.6 });
  }
  function horse(K, x, z, yaw, c) {
    if (K.lv) return;
    at(K, x, 0, z, yaw, () => { const M = K.M; M.color = cx(c); M.box([0, 1.15, 0], [1.7, 0.7, 0.6], sh(c, 1.15), 'tfkrl'); M.beam([0.7, 1.3, 0], [1.15, 2.0, 0], 0.34, 0.36); M.box([1.4, 1.95, 0], [0.6, 0.3, 0.3], null, 'tfkrl'); for (const [a, b] of [[0.65, 0.18], [0.65, -0.18], [-0.65, 0.18], [-0.65, -0.18]]) M.box([a, 0.45, b], [0.18, 0.9, 0.18], null, 'fkrl'); });
  }
  function steppe(K, o) {
    const cap = o.cap, big = o.tier >= 1;
    ground(K, 22.6, ['#C2B47C', '#AEB068', '#94A458'], { wob: 0.07 });
    road(K, 0, 24, 0, 2, 3.4, '#D0C08C'); disc(K, 0, 3, 7, 6, '#CFC08E', 0.05, 14); streetGlow(K, 0, 5, 7, '#CFC08E', 0.08);
    // 王庭：大帐立在土台上
    const R = cap ? 6.6 : big ? 5.8 : 5.0;
    K.M.push().translate(0, 0, -5); K.M.lathe([[R + 3.4, 0], [R + 2.6, 1.0]], K.lv > 1 ? 8 : 14, false, false, true, [cx('#A8986A'), cx('#CDBC88')]); K.M.pop();
    yurt(K, 0, -5, R, { y: 1.0, felt: '#FBF4E2', band: cap ? '#2E6AA0' : '#B5432F', top: cap ? '#F0C04A' : '#FFFAEC', trim: cap ? '#B5432F' : '#C8963A', finial: true, door: '#E08A3A' });
    if (cap) for (const s of [-1, 1]) { yurt(K, s * 9.6, -6.4, 3.4, { felt: '#FBF4E2', band: '#2E6AA0', trim: '#C8963A', finial: true }); }
    const n = big ? 13 : 10, B = ['#B5432F', '#2E6AA0', '#C8963A', '#4E7E52'];
    for (let i = 0; i < n; i++) { const a = -0.62 * Math.PI + i / (n - 1) * 2.24 * Math.PI - Math.PI * 0.5 + 0.12, rr = 14.8 + (i % 2) * 1.6, x = Math.cos(a) * rr, z = Math.sin(a) * rr; if (z > 12 && Math.abs(x) < 4) continue; if (x > 11 && z < -11) continue; yurt(K, x, z, 2.3 + (i % 3) * 0.3, { band: B[i % 4], felt: i % 4 === 3 ? '#E2D2AC' : '#F4ECD8' }); }
    for (const [x, z] of [[-6.4, 4.4], [6.6, 4.6]]) yurt(K, x, z, 2.2, { band: B[1] });
    fire(K, 0, 5.2, 1.2);
    for (const s of [-1, 1]) { flag(K, s * 3.4, 0, 9.4, 6.6, s < 0 ? '#B5432F' : '#2E6AA0', 2.0); flag(K, s * 6.6, 1, -0.4, 6, '#E9B949', 1.7); }
    wagon(K, -10.4, 9.6, 30); wagon(K, 10.6, 9.4, -30); wagon(K, -18.4, -4, 80, '#D8C49A');
    horse(K, 5.6, 12.4, 20, '#7A5236'); horse(K, 8.2, 13.4, -30, '#4E3A2C'); horse(K, -6.4, 12.8, 160, '#C8A880'); horse(K, 18.4, 3, 70, '#8E6444');
  }

  // ============================================================== 西域绿洲 --
  function tarim(K, o) {
    const cap = o.cap, big = o.tier >= 1;
    ground(K, 23.8, ['#E0C894', '#D0BA84', '#BCA874']);
    disc(K, 11.4, 9.6, 6.6, 5.4, '#8FAA58', 0.05, 12); disc(K, -11.6, 9.4, 5.6, 5, '#8FAA58', 0.05, 12);
    ring(K, [[-17, 17], [17, 17], [18, 0], [16.6, -17], [-16.6, -17], [-18, 0]], { h: 5, t: 2.6, kind: 'mud', gates: [{ i: 0, u: 0.5, w: 9 }], bat: 1.0, merlon: 'round', mstep: 2.8 });
    for (const [x, z] of [[-17, 17], [17, 17], [-18, 0], [18, 0], [-16.6, -17]]) tower(K, x, z, 2.7, 6.4, 'mud', { n: 9 });
    const g = pier(K, 0, 17.4, 9, 5, 7, 'mud', { bat: 0.7 }); arch(K, 0, 0, 20.4, 3, 4.6, { door: '#7E4A2E', frame: '#F0DCB4', kind: 'point' }); flat(K, 0, 17.4, 4.6, 3, 2, { y: g, wall: '#E8CC9C', dome: cap ? '#2F9A96' : null }); lamp(K, 0, 5.4, 21, { range: 10 });
    streetGlow(K, 0, 6, 7, '#E0C894');
    // 佛塔：方台 + 白塔身 + 金刹
    const bx = -1, bz = -7.4, k = cap ? 1.2 : big ? 1.05 : 0.9;
    pier(K, bx, bz, 13 * k, 11 * k, 2.2, 'mud', { crown: false, bat: 0.6 }); pier(K, bx, bz, 9.4 * k, 8.4 * k, 1.6, 'mud', { y: 2.2, crown: false, bat: 0.3 });
    stupa(K, bx, 3.8, bz, 3.4 * k, { white: '#FBF3E0', gold: true });
    if (K.lv < 2) for (let i = 0; i < 4; i++) box(K, bx, 0, bz + 5.5 * k + 0.4 + i * 0.7, 2.6, 2.2 * (4 - i) / 4.4, 0.8, '#E8D0A0', '#F4E2BA', 'tfrl');
    lots(K, [-13.4, -9.2, 7.8, 12.2], [-13.4, -9.2, -5, -0.6, 3.8], (x, z) => !(x > 10 && z < -11), (x, z, i, r) => flat(K, x, z, 3.7, 3.5, 2.3 + r * 0.9, { wall: ['#E8CA98', '#DDBB86', '#F0DAB0'][i % 3], up: r > 0.45, awn: r < 0.3 ? ['#B5432F', '#2F7E8A', '#D8A03C'][i % 3] : null, yaw: i % 2 ? 0 : 90 }));
    for (const [x, z] of [[-4.6, 9.4], [4.8, 6.4]]) flat(K, x, z, 3.6, 3.2, 2.4, { wall: '#EBD0A0', awn: '#2F7E8A' });
    pool(K, 9.4, 9.6, 4.6, 3.2, { bank: '#E8D8B0' });
    for (const [x, z, s, q] of [[13.4, 7.4, 0.85, 'poplar'], [13.6, 11.4, 0.9, 'poplar'], [11.6, 13.2, 0.85, 'poplar'], [6.4, 12.6, 0.7, 'fig'], [-13.4, 7.2, 0.9, 'poplar'], [-13.4, 11, 0.85, 'poplar'], [-10.4, 12.8, 0.7, 'huyang'], [-9, 8, 0.6, 'fig'], [21.6, 7, 1.0, 'huyang'], [-21.4, 9.6, 1.1, 'poplar'], [-22, 5.4, 1.0, 'poplar']]) tree(K, x, z, s, q);
  }
  /** 窣堵波：鼓座、栏楯、覆钵、平头、伞盖；r = 覆钵半径 */
  function stupa(K, x, y, z, r, o) {
    o = o || {};
    const M = K.M, w = cx(o.white || '#F8F2E4'), n = K.lv > 1 ? 8 : 16, g = cx('#E9B949'), sm = n > 8;
    M.push().translate(x, y, z);
    M.lathe([[r * 1.24, 0], [r * 1.24, r * 0.2], [r * 1.1, r * 0.2], [r * 1.1, r * 0.42]], n, false, false, false, [sh(w, 0.86), sh(w, 0.94), w, w]);
    const m = K.lv > 1 ? 3 : 5, prof = [], cols = []; for (let i = 0; i <= m; i++) { const a = i / m * Math.PI / 2 * 0.94; prof.push([Math.cos(a) * r * (o.bell ? 1 - 0.18 * Math.sin(a * 2) : 1), r * 0.42 + Math.sin(a) * r * (o.bell ? 1.3 : 0.98)]); cols.push(sh(w, 0.88 + 0.12 * i / m)); }
    M.lathe(prof, n, sm, false, true, cols);
    const t = r * 0.42 + r * (o.bell ? 1.3 : 0.98) - 0.05;
    if (o.band && K.lv < 2) M.lathe([[r * 1.12, r * 0.42], [r * 1.12, r * 0.54]], n, false, false, true, [g, g]);
    M.color = o.gold ? g : sh(w, 0.96); M.box([0, t + r * 0.12, 0], [r * 0.52, r * 0.26, r * 0.52], null, 'tfkrl');
    M.color = g;
    if (K.lv > 1) M.cone([0, t + r * 0.24, 0], r * 0.2, r * 1.0, 5);
    else { M.segment([0, t + r * 0.2, 0], [0, t + r * 1.4, 0], r * 0.035 + 0.05, 0.05, 4, false, true); for (let i = 0; i < 4; i++) M.cone([0, t + r * (0.34 + i * 0.22), 0], r * (0.36 - i * 0.075), r * 0.13, 8); }
    M.pop();
    lamp(K, x, y + r * 0.7, z + r * 1.6, { range: 10, intensity: 1.3 });
    return y + t + r * 1.4;
  }

  // ============================================================== 波斯 / 阿拉伯 / 贵霜 --
  /** 伊万殿：高门脸、尖拱、釉砖框、后面的穹顶；朝 +Z */
  function iwan(K, x, y, z, w, d, h, o) {
    o = o || {};
    const kind = o.kind || 'sand', W = WALL[kind];
    box(K, x, y, z - d * 0.12, w, h * 0.72, d * 0.76, W[0], W[3]);
    box(K, x, y, z + d * 0.3, w * 0.62, h, d * 0.34, W[0], W[3]);
    const zf = z + d * 0.47, g = cx(o.glaze || '#2F8E9A'), M = K.M;
    if (K.lv < 2) {
      const a = w * 0.31, tb = 0.5;
      for (const [x0, x1, y0, y1] of [[-a + 0.15, a - 0.15, h - 1.05, h - 0.35], [-a + 0.15, -a + 0.15 + tb, 0.3, h - 1.05], [a - 0.15 - tb, a - 0.15, 0.3, h - 1.05]]) M.quad([x + x0, y + y0, zf + 0.04], [x + x1, y + y0, zf + 0.04], [x + x1, y + y1, zf + 0.04], [x + x0, y + y1, zf + 0.04], [0, 0, 1], g);
      for (const s of [-1, 1]) arch(K, x + s * w * 0.405, y, z + d * 0.26, w * 0.1, h * 0.46, { kind: 'point', door: '#5E4030', frame: W[3], leaf: false });
    }
    arch(K, x, y, zf, w * 0.32, h * 0.74, { kind: 'point', door: '#7A4E30', frame: o.glaze || '#2F8E9A', leaf: false });
    if (o.dome) dome(K, x, y + h * 0.72, z - d * 0.16, Math.min(w, d) * 0.32, { col: o.dome, drum: h * 0.14, drumCol: W[3], k: 1.08, bulb: true, spire: 1.6 });
    lamp(K, x, y + 1.6, zf + 0.8, { range: 11, intensity: 1.4 });
  }
  function persia(K, o) {
    const cap = o.cap, big = o.tier >= 1, R = 17.4, reg = o.region;
    if (reg === 'caucasus') return caucasus(K, o);
    ground(K, 23.8, ['#DEC698', '#C4B47A', '#A8A266']);
    ring(K, square(R), { h: 5, t: 2.4, kind: 'mud', gates: [{ i: 0, u: 0.5, w: 11 }], merlon: 'step', mstep: 2.6, mh: 1.0 });
    for (const [x, z] of [[-R, R], [R, R], [-R, -R], [-R, 0], [R, 0], [0, -R]]) tower(K, x, z, 2.5, 6.2, 'mud', { n: 10 });
    // 釉砖门楼：两座圆塔夹高拱门
    const g = pier(K, 0, R + 0.4, 9, 5, 7.6, 'sand', { bat: 0.2 }); arch(K, 0, 0, R + 0.4 + 2.62, 3.6, 5.8, { kind: 'point', door: '#6A3E28', frame: '#2F8E9A' });
    for (const s of [-1, 1]) { tower(K, s * 5.6, R + 0.8, 2.1, 7.8, 'mud', { n: 10 }); dome(K, s * 5.6, 7.8, R + 0.8, 1.9, { col: '#2F9A96', k: 1.1, spire: 1.0 }); }
    lamp(K, 0, 4, R + 4.6, { range: 12, intensity: 1.5 });
    road(K, 0, 25, 0, 0, 4, '#EAD8AE'); streetGlow(K, 0, 9, 7, '#EAD8AE', 0.08);
    // 内城
    if (o.landmark) taq(K, 0, -8.4);
    else if (reg === 'fars') apadana(K, 0, -7.6);
    else {
      const w = cap ? 15.6 : 13.4; pier(K, 0, -8, w + 2, 11.4, 2.0, 'sand', { crown: false });
      iwan(K, 0, 2, -8, w * 0.92, 9.6, cap ? 8.4 : 7.2, { dome: '#2F9A96' });
      if (cap || big) for (const s of [-1, 1]) dome(K, s * w * 0.36, 2 + (cap ? 6.05 : 5.2), -10.4, 1.7, { col: '#E9B949', k: 1.05, drum: 0.5, spire: 0.9 });
      if (K.lv < 2) for (let i = 0; i < 3; i++) box(K, 0, 0, -8 + 5.9 + i * 0.7, 3.6, 2 * (3 - i) / 3.4, 0.75, '#EAD4A4', '#F6E6C0', 'tfrl');
    }
    // 四分园：水渠与柏树
    pool(K, 0, 4.6, 1.3, 9, { bank: '#F0E2BC' }); if (K.lv < 2) pool(K, 0, 4.6, 6, 1.3, { bank: '#F0E2BC', y: 0.1 });
    for (const [x, z] of [[-2.8, 1.6], [2.8, 1.6], [-2.8, 7.6], [2.8, 7.6]]) tree(K, x, z, 0.62, 'cypress');
    lots(K, [-13.4, -9.4, 9.4, 13.4], [-13, -8.8, -4.6, -0.4, 3.8, 8, 12.4], (x, z) => !(x > 10 && z < -11), (x, z, i, r) => flat(K, x, z, 3.6, 3.5, 2.3 + r * 0.8, { wall: ['#E6C896', '#DAB984', '#F0D8AC'][i % 3], dome: r > 0.62 ? (r > 0.86 ? '#3FA6A0' : '#EED6A6') : null, up: r > 0.3 && r < 0.6, awn: r < 0.2 ? '#B5432F' : null }));
    for (const x of [-5.4, 5.4]) flat(K, x, 12.6, 3.6, 3.2, 2.3, { wall: '#E6C896', awn: x < 0 ? '#2F7E8A' : '#B5432F' });
    for (const [x, z, s, q] of [[-15.2, 5.8, 0.75, 'palm'], [15.2, 6, 0.75, 'palm'], [-6.6, 3.4, 0.7, 'palm'], [6.6, 3.2, 0.7, 'palm'], [-21.6, -6, 1, 'palm'], [21.8, 8, 1.05, 'palm'], [-21.4, 11, 0.9, 'fig']]) tree(K, x, z, s, q);
  }
  /** 泰西封大拱 */
  function taq(K, x, z) {
    const M = K.M, W = WALL.sand;
    pier(K, x, z, 19, 11, 1.4, 'sand', { crown: false });
    for (const s of [-1, 1]) {
      box(K, x + s * 6.6, 1.4, z + 2.2, 5.4, 9.6, 3.4, W[0], W[3]);
      if (K.lv < 2) for (let r = 0; r < 3; r++) for (let i = 0; i < 3; i++) arch(K, x + s * 6.6 + (i - 1) * 1.6, 1.8 + r * 3.05, z + 3.92, 0.9, 2.3, { door: '#8A6440', frame: W[3], leaf: false });
    }
    const n = K.lv > 1 ? 6 : 12, r = 3.9, hh = 1.4 + 6.4, d0 = z + 3.9, d1 = z - 4.6, c = cx(W[1]);
    const p = i => { const a = Math.PI * (1 - i / n); return [x + Math.cos(a) * r, hh + Math.sin(a) * r * 1.12]; };
    for (let i = 0; i < n; i++) { const a = p(i), b = p(i + 1), k = 1.18; M.quad([a[0], a[1], d0], [b[0], b[1], d0], [b[0], b[1], d1], [a[0], a[1], d1], [x - (a[0] + b[0]) / 2, hh - (a[1] + b[1]) / 2, 0], sh(c, 0.72)); const o = q => [x + (q[0] - x) * k, hh + (q[1] - hh) * k]; const A = o(a), B = o(b); M.quad([A[0], A[1], d0], [B[0], B[1], d0], [B[0], B[1], d1], [A[0], A[1], d1], [(a[0] + b[0]) / 2 - x, (a[1] + b[1]) / 2 - hh, 0], sh(W[0], 1.02)); M.quad([a[0], a[1], d0], [b[0], b[1], d0], [B[0], B[1], d0], [A[0], A[1], d0], [0, 0, 1], sh('#2F8E9A', i % 2 ? 1.1 : 0.95)); }
    for (const s of [-1, 1]) M.quad([x + s * r, 1.4, d0], [x + s * r, 1.4, d1], [x + s * r, hh, d1], [x + s * r, hh, d0], [-s, 0, 0], sh(c, 0.8));
    glow(K, [x - r, 1.4, d1], [x + r, 1.4, d1], [x + r, hh + r * 0.7, d1], [x - r, hh + r * 0.7, d1], [0, 0, 1], '#7A5436', 0.5);
    lamp(K, x, 3, z, { range: 13, intensity: 2 });
  }
  /** 百柱殿（法尔斯）：高台、列柱、平顶 */
  function apadana(K, x, z) {
    const M = K.M; pier(K, x, z, 17, 12.6, 2.4, 'stone', { crown: false, bat: 0.15 });
    if (K.lv < 2) for (const s of [-1, 1]) for (let i = 0; i < 5; i++) box(K, x + s * (2.2 + i * 0.9), 0, z + 6.9, 0.9, 2.4 * (5 - i) / 5.2, 1.4, '#E8DDC6', '#F4ECDA', 'tfrl');
    box(K, x, 2.4, z - 1, 10, 6.2, 7, '#E2C894', '#F0DAAC');
    M.color = H('#F2EAD8'); const c = K.lv > 1 ? [-6.8, 6.8] : [-7, -4.2, -1.4, 1.4, 4.2, 7]; for (const px of c) for (const pz of K.lv ? [4.4] : [4.4, 2.6]) M.cylinder([x + px, 2.4, z + pz], 0.36, 0.3, 6.4, 6, false, false, false);
    if (K.lv < 2) for (const s of [-1, 1]) for (const pz of [-4.4, -1.4, 1.6]) M.cylinder([x + s * 7, 2.4, z + pz], 0.36, 0.3, 6.4, 6, false, false, false);
    box(K, x, 8.8, z - 0.2, 16, 1.0, 11, '#8A5A38', '#C49A66'); box(K, x, 9.8, z - 0.2, 16.4, 0.4, 11.4, '#2F8E9A', '#E2C894');
    arch(K, x, 2.4, z + 2.54, 2.4, 4.8, { door: '#7A4E30', frame: '#2F8E9A', leaf: false }); lamp(K, x, 4, z + 6, { range: 12, intensity: 1.5 });
  }
  function caucasus(K, o) {
    ground(K, 23.4, ['#C2B692', '#8EA25E', '#6E9050'], { wob: 0.08 });
    const pts = ngon(7, 17.8, 1.122);
    ring(K, pts, { h: 5, t: 2.2, kind: 'dry', gates: [{ i: 0, u: 0.5, w: 8 }], merlon: 'sq', bat: 0.5 });
    pts.forEach((p, i) => { if (!(p[0] > 8 && p[1] < -8)) tower(K, p[0], p[1], 2.4, i % 2 ? 9 : 7.4, 'dry', { cone: 'redDark', n: 9, ch: 2.1 }); });
    for (const s of [-1, 1]) tower(K, s * 3.2, 16.4, 1.8, 7, 'dry', { cone: 'redDark', n: 8 }); box(K, 0, 3.8, 16.2, 4, 1.4, 2, '#BEB29A', '#D8CCB2'); arch(K, 0, 0, 17.24, 2.8, 4, { frame: '#E2D8C2', door: '#6A3E28' });
    // 山上的石堡与石塔
    box(K, 0, 0, -6, 16, 2.4, 11, '#9C927C', '#A8AA72'); box(K, 0, 2.4, -7, 11, 4.4, 7, '#CEC2AA', '#DCD2BC');
    roof(K, 0, 6.8, -7, 11, 7, { pal: 'redDark', rise: 3, over: 0.6, flat: true, ridge: 0.3 });
    tower(K, -6.8, -9, 2.6, 13, 'dry', { cone: 'redDark', n: 9, ch: 2.2 }); tower(K, 6.8, -5, 2.3, 11, 'dry', { cone: 'redDark', n: 9, ch: 2.2 });
    arch(K, 0, 2.4, -3.46, 2, 3, { frame: '#E8DEC8', door: '#6A3E28' }); lamp(K, 0, 4, -2.4, { range: 11 });
    streetGlow(K, 0, 7, 6.5, '#C2B692');
    lots(K, [-12.4, -8, -3.6, 5.4, 9.8], [3, 7.4, 11.8], (x, z) => Math.hypot(x, z) < 14.6, (x, z, i, r) => hut(K, x, z, 3.7, 2.9, 2.3, { pal: r > 0.3 ? 'redDark' : 'thatchDark', wall: i % 2 ? '#D8CCB4' : '#C6B89C', yaw: r > 0.5 ? 90 : 0, flat: true }));
    for (const [x, z, s, q] of [[12.4, -1, 0.8, 'pine'], [-12.8, -4, 0.9, 'pine'], [2.6, 3.6, 0.7, 'oak'], [21, -3, 1.2, 'pine'], [-21, 4, 1.2, 'pine'], [-19.4, 11, 1, 'oak']]) tree(K, x, z, s, q);
  }
  function arab(K, o) {
    if (o.region === 'yemen') return yemen(K, o);
    const cap = o.cap, pal = o.region === 'palmyra';
    ground(K, 23.8, ['#E6D0A0', '#D8C08E', '#C2AC7C']);
    const n = 14, pts = ngon(n, 17.6, TAU / 4 + TAU / n / 2);
    ring(K, pts, { h: 4.8, t: 2.2, kind: 'sand', gates: [{ i: n - 1, u: 0.5, w: 7.8 }], mstep: 2.4 });
    pts.forEach((p, i) => { if (i % 2 === 0 && i > 0 && !(p[0] > 9 && p[1] < -9)) tower(K, p[0], p[1], 2.1, 6.4, 'sand', { n: 8 }); });
    for (const s of [-1, 1]) tower(K, s * 4.1, 17.4, 2.1, 7.6, 'sand', { n: 10 }); box(K, 0, 4.4, 17.4, 6.4, 1.6, 2.6, '#E2C894', '#F0DAAC'); arch(K, 0, 0, 18.76, 3.2, 4.2, { door: '#7A4A2C', frame: '#F6E8C6' }); lamp(K, 0, 4, 20.4, { range: 11 });
    road(K, 0, 25, 0, -2, 3.8, '#F2E2BA'); streetGlow(K, 0, 7.4, 7, '#F2E2BA', 0.08);
    // 太阳神庙：围廊大院、台基、列柱大殿
    const tz = -7.8, w = cap ? 13 : 11.4;
    box(K, 0, 0, tz, w + 3, 1.5, 11.6, '#D2B682', '#EEDCB2'); temple(K, 0, 1.5, tz - 0.4, w * 0.72, 8.6, { col: 5.2, stone: '#F2E2BC', roof: 'sand', cols: 6 });
    // 列柱大道
    const M = K.M; M.color = H('#F4E6C4'); const cz = pal ? [12.6, 10.4, 8.2, 6, 3.8, 1.6] : [9, 5.4, 1.8];
    if (K.lv < 2) for (const s of [-1, 1]) { for (const z of cz) M.cylinder([s * 2.7, 0, z], 0.32, 0.27, 3.9, 6, false, false, false); const z0 = cz[0], z1 = cz[cz.length - 1]; box(K, s * 2.7, 3.9, (z0 + z1) / 2, 0.9, 0.55, z0 - z1 + 1, '#F4E6C4'); }
    if (pal && K.lv < 2) { box(K, 0, 0, 13.6, 1.1, 0, 0, '#F4E6C4'); for (const s of [-1, 1]) box(K, s * 2.2, 0, 13.8, 1.4, 5.2, 1.6, '#F4E6C4'); box(K, 0, 4.4, 13.8, 5.8, 1.5, 1.7, '#F4E6C4'); }
    lots(K, [-13, -9, -5.4, 5.4, 9, 13], [-12, -7.8, -3.6, 0.6, 4.8, 9, 12.8], (x, z) => Math.hypot(x, z) < 14.9 && !(Math.abs(x) < w / 2 + 3.4 && z < 0), (x, z, i, r) => flat(K, x, z, 3.4, 3.3, 2.2 + r, { wall: ['#EED6A4', '#E2C48E', '#F6E4BC'][i % 3], up: r > 0.5, dome: r < 0.12 ? '#F6E8C6' : null, awn: r > 0.12 && r < 0.32 ? ['#B5432F', '#2F7E8A', '#D8A03C'][i % 3] : null }));
    for (const [x, z, s] of [[-4.4, 1.2, 0.72], [4.6, 0.4, 0.72], [-12.6, 9.2, 0.8], [12.6, 8.8, 0.8], [-21.6, 4, 1.1], [-20.4, 9, 1.0], [21.4, 6, 1.1], [20.2, 11, 0.9], [-19.4, -11, 1]]) tree(K, x, z, s, 'palm');
  }
  /** 也门：一座座五六层的土楼，白色窗边与女墙 */
  function yemen(K, o) {
    ground(K, 23.4, ['#DCC090', '#B8AC70', '#96A05C']);
    ring(K, ngon(10, 17.6, 1.2566), { h: 4.4, t: 2.0, kind: 'mud', gates: [{ i: 0, u: 0.5, w: 7 }], merlon: 'step' });
    for (const s of [-1, 1]) tower(K, s * 3.6, 17, 1.9, 7, 'mud', { n: 8 }); box(K, 0, 4.2, 17, 5.4, 1.8, 2.4, '#E0BE8C', '#FBF3E0'); arch(K, 0, 0, 18.24, 2.8, 4, { frame: '#FBF3E0', door: '#6A3E28' }); lamp(K, 0, 4, 20, { range: 10 });
    streetGlow(K, 0, 6.6, 7, '#DCC090');
    const T = (x, z, w, h, k) => {
      const c = ['#CE9C68', '#C28E5C', '#D8AA78'][k % 3], M = K.M; pier(K, x, z, w, w * 0.92, h, 'mud', { crown: false, bat: 0.25 });
      M.color = H('#FBF3E0'); M.box([x, h + 0.35, z], [w + 0.1, 0.7, w * 0.92 + 0.1], H('#F4E6C8'), 'tfkrl');
      if (K.lv < 2) { const zf = z + w * 0.46, n = Math.floor(h / 2.3); for (let f = 1; f <= n; f++) { const yy = f * 2.3 - 0.5, e = 0.25 * (1 - yy / h) + 0.06; M.quad([x - w / 2, yy - 0.7, zf + e], [x + w / 2, yy - 0.7, zf + e], [x + w / 2, yy - 0.5, zf + e], [x - w / 2, yy - 0.5, zf + e], [0, 0, 1], H('#FBF3E0')); if (!K.lv) for (const s of [-1, 1]) { glow(K, [x + s * w * 0.24 - 0.35, yy, zf + e + 0.02], [x + s * w * 0.24 + 0.35, yy, zf + e + 0.02], [x + s * w * 0.24 + 0.35, yy + 1.0, zf + e + 0.02], [x + s * w * 0.24 - 0.35, yy + 1.0, zf + e + 0.02], [0, 0, 1], '#5A3A26', 0.85); } } }
      void c;
    };
    T(0, -6.4, 6.6, o.cap ? 15 : 13, 0);
    const L = [[-6.4, -8, 4.4, 10], [6.2, -7.4, 4.6, 11], [-11, -4.4, 3.8, 7.6], [11, -3.6, 3.8, 8], [-5.6, -1.6, 3.8, 7.4], [5.4, -0.8, 3.8, 8.4], [-10.6, 2, 3.8, 6.4], [10.6, 2.4, 3.6, 6.4], [-6.6, 6.6, 3.6, 5.4], [6.6, 6.8, 3.6, 5.8], [-3.6, -12.4, 3.8, 8], [3.4, -12.6, 3.6, 7], [-10.4, 8.6, 3.4, 4.6], [10.4, 9, 3.4, 4.4]];
    L.forEach((q, i) => { if (!(K.lv > 1 && i % 2)) T(q[0], q[1], q[2], q[3], i); });
    for (const [x, z, s] of [[-2.8, 11, 0.7], [3, 11.4, 0.7], [-20.8, 5, 1.05], [-21.4, -3, 1], [21, 6, 1.1], [20.6, -4, 0.95], [18.4, 12, 0.9]]) tree(K, x, z, s, 'palm');
  }
  /** 神庙：台基、列柱、山花瓦顶（脊沿 Z）；w × d，正面 +Z */
  function temple(K, x, y, z, w, d, o) {
    o = o || {};
    const M = K.M, st = cx(o.stone || '#F6F0E2'), h = o.col || 5.4, n = o.cols || 6, p = pals()[o.roof === 'sand' ? 'thatch' : o.roof || 'red'], ph = 1.1;
    box(K, x, y, z, w + 1.4, ph * 0.55, d + 1.4, sh(st, 0.92), st); box(K, x, y + ph * 0.55, z, w + 0.5, ph * 0.45, d + 0.5, sh(st, 0.95), sh(st, 1.03));
    const yb = y + ph, cw = w * 0.62, cd = d * 0.66; M.color = sh(st, 0.86); M.box([x, yb + h / 2, z - d * 0.08], [cw, h, cd], null, 'fkrl');
    if (K.lv < 2) glow(K, [x - 1, yb, z - d * 0.08 + cd / 2 + 0.04], [x + 1, yb, z - d * 0.08 + cd / 2 + 0.04], [x + 1, yb + h * 0.7, z - d * 0.08 + cd / 2 + 0.04], [x - 1, yb + h * 0.7, z - d * 0.08 + cd / 2 + 0.04], [0, 0, 1], '#8A5A38');
    M.color = st;
    const cs = K.lv > 1 ? 3 : K.lv ? 4 : 7, pts = []; const nn = K.lv > 1 ? 3 : n; for (let i = 0; i < nn; i++) pts.push([-w / 2 + 0.45 + (w - 0.9) * i / (nn - 1), d / 2 - 0.45]);
    if (K.lv < 2) for (const s of [-1, 1]) for (let i = 1; i < 5; i++) pts.push([s * (w / 2 - 0.45), d / 2 - 0.45 - (d - 0.9) * i / 4]);
    for (const q of pts) M.cylinder([x + q[0], yb, z + q[1]], 0.4, 0.33, h, cs, false, false, false);
    box(K, x, yb + h, z, w + 0.4, 0.95, d + 0.4, st, sh(st, 0.95));
    const W = w / 2 + 0.55, D = d / 2 + 0.6, yr = yb + h + 0.95, r = w * 0.24;
    for (const s of [-1, 1]) M.quadColors([x + s * W, yr, z + D], [x + s * W, yr, z - D], [x, yr + r, z - D], [x, yr + r, z + D], [s, 1, 0], [p.e, p.e, p.t, p.t]);
    for (const s of [-1, 1]) { M.triangleFacing([x - W, yr, z + s * D], [x + W, yr, z + s * D], [x, yr + r, z + s * D], [0, 0, s], sh(st, 1.02)); if (s > 0 && K.lv < 2) M.triangleFacing([x - W * 0.66, yr + 0.22, z + D + 0.05], [x + W * 0.66, yr + 0.22, z + D + 0.05], [x, yr + r * 0.8, z + D + 0.05], [0, 0, 1], cx(o.ped || '#3F6E9A')); }
    if (K.lv < 2) { M.color = cx('#E9B949'); for (const q of [-W, 0, W]) M.cone([x + q, yr + (q ? 0 : r), z + D - 0.1], 0.24, 0.9, 4); }
    lamp(K, x, yb + 1.4, z + d / 2 + 1, { range: 11, intensity: 1.4 });
  }
  function kushan(K, o) {
    const cap = o.cap, sogd = o.region === 'sogd', R = 17.4;
    ground(K, 23.8, ['#DCC496', '#BAB074', '#9AA260']);
    ring(K, square(R), { h: 4.8, t: 2.4, kind: sogd ? 'sand' : 'mud', gates: [{ i: 0, u: 0.5, w: 9 }], merlon: sogd ? 'step' : 'round', mstep: 2.6 });
    for (const [x, z] of [[-R, R], [R, R], [-R, -R], [-R, 0], [R, 0], [0, -R]]) if (sogd) pier(K, x, z, 4.4, 4.4, 6.4, 'sand'); else tower(K, x, z, 2.5, 6, 'mud', { n: 10 });
    pier(K, 0, R + 0.4, 9.6, 5, 6.6, sogd ? 'sand' : 'mud', { bat: 0.3 }); arch(K, 0, 0, R + 0.4 + 2.72, 3.2, 4.8, { kind: 'point', door: '#6E3E28', frame: '#F4E4BE' }); lamp(K, 0, 4, R + 4.4, { range: 11 });
    road(K, 0, 25, 0, 0, 3.8, '#EAD8AC'); streetGlow(K, 0, 8, 7, '#EAD8AC', 0.08);
    if (sogd) {
      // 粟特城堡：收分的高台、波纹墙、敞廊、彩色横饰
      pier(K, 0, -8, 16, 11.6, 3.2, 'sand', { crown: false, bat: 0.9 }); const y = pier(K, 0, -8.4, 11, 8, 6, 'sand', { y: 3.2, bat: 0.5 }); const M = K.M;
      if (K.lv < 2) { M.quad([-5.4, 7.4, -4.22], [5.4, 7.4, -4.22], [5.4, 8.1, -4.3], [-5.4, 8.1, -4.3], [0, 0, 1], H('#2F7E9A')); for (let i = -2; i <= 2; i++) arch(K, i * 2.0, 3.6, -4.1, 1.1, 3, { frame: '#B5432F', door: '#6E4630', leaf: false, kind: 'point' }); }
      dome(K, 0, y, -8.4, 3, { col: '#2F8E9A', drum: 1.2, drumCol: '#F0DAAC', spire: 1.4 }); if (cap) for (const s of [-1, 1]) dome(K, s * 4.2, y, -8.4, 1.3, { col: '#E9B949', spire: 0.8 });
    } else {
      // 大窣堵波（雀离浮图的意思）：方台、白覆钵、金伞盖，四角小塔
      const k = cap ? 1.2 : 1.02; pier(K, 0, -7.6, 14 * k, 12 * k, 1.8, 'stone', { crown: false, bat: 0.2 }); pier(K, 0, -7.6, 10.6 * k, 10 * k, 1.4, 'stone', { y: 1.8, crown: false, bat: 0.1 });
      stupa(K, 0, 3.2, -7.6, 4.1 * k, { band: true, gold: true }); if (K.lv < 2) { for (const sx of [-1, 1]) for (const sz of [-1, 1]) stupa(K, sx * 5.8 * k, 1.8, -7.6 + sz * 4.9 * k, 0.95, { gold: true }); for (let i = 0; i < 4; i++) box(K, 0, 0, -7.6 + 6.1 * k + i * 0.7, 3, 1.8 * (4 - i) / 4.4, 0.75, '#E8DCC2', '#F6EEDC', 'tfrl'); }
    }
    lots(K, [-13.4, -9.4, 9.4, 13.4], [-13, -8.8, -4.6, -0.4, 3.8, 8, 12.4], (x, z) => !(x > 10 && z < -11), (x, z, i, r) => flat(K, x, z, 3.6, 3.4, 2.3 + r * 0.8, { wall: ['#E6CA98', '#D8B684', '#F0DAAE'][i % 3], up: r > 0.5, dome: r > 0.3 && r < 0.45 ? '#F4E8CA' : null, awn: r < 0.2 ? ['#D8772F', '#2F7E8A', '#B5432F'][i % 3] : null }));
    for (const x of [-5.2, 5.2]) for (const z of [4.6, 9.4]) flat(K, x, z, 3.4, 3.2, 2.3, { wall: '#E6CA98', awn: z > 6 ? '#D8772F' : null });
    for (const [x, z, s, q] of [[-7.2, 0.8, 0.75, 'bodhi'], [7.2, 0.6, 0.75, 'bodhi'], [-2.8, 12.6, 0.6, 'poplar'], [2.8, 12.6, 0.6, 'poplar'], [-21.6, 4, 1.0, 'poplar'], [-21.8, 9, 1.05, 'poplar'], [21.4, 7, 1.0, 'fig'], [-20.8, -8, 1, 'fig']]) tree(K, x, z, s, q);
  }

  // ============================================================== 印度 / 南海 --
  /** 层层收分的塔庙（砖 / 石）：n 层台 + 顶瓣；朝 +Z 有门 */
  function shikhara(K, x, y, z, w, n, h, o) {
    o = o || {};
    const M = K.M, c = cx(o.col || '#C46E4C'), c2 = cx(o.trim || '#F0DCB4'); let yy = y, ww = w;
    for (let i = 0; i < n; i++) {
      const hh = h * (i ? 0.62 : 1.15); M.color = sh(c, 1 + 0.03 * i); M.box([x, yy + hh / 2, z], [ww, hh, ww], null, 'fkrl');
      box(K, x, yy + hh, z, ww + 0.55, 0.4, ww + 0.55, c2, sh(c2, 1.05)); yy += hh + 0.4;
      if (!K.lv) for (const s of [-1, 1]) for (const t of [-1, 1]) { M.color = c2; M.cone([x + s * ww * 0.44, yy, z + t * ww * 0.44], 0.34, 0.8, 4); }
      if (K.lv < 2 && i) glow(K, [x - ww * 0.12, yy - hh * 0.95, z + ww / 2 + 0.03], [x + ww * 0.12, yy - hh * 0.95, z + ww / 2 + 0.03], [x + ww * 0.12, yy - 0.55, z + ww / 2 + 0.03], [x - ww * 0.12, yy - 0.55, z + ww / 2 + 0.03], [0, 0, 1], '#7A3E2A');
      ww *= o.k || 0.8;
    }
    if (o.barrel) { const L = ww * 1.3; for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI, b = (i + 1) / 4 * Math.PI, r = ww * 0.42, q = (t, s) => [x + s * L / 2, yy + Math.sin(t) * r * 1.2, z + Math.cos(t) * r]; M.quad(q(a, -1), q(a, 1), q(b, 1), q(b, -1), [0, Math.sin((a + b) / 2), Math.cos((a + b) / 2)], sh('#E9B949', i % 2 ? 1 : 0.92)); } yy += ww * 0.5; }
    else { dome(K, x, yy, z, ww * 0.5, { col: o.top || '#E9B949', k: 0.9, spire: 1.6 }); yy += ww * 0.45 + 1.4; }
    arch(K, x, y, z + w / 2 + 0.02, w * 0.26, h * 0.92, { frame: sh(c2, 1), door: '#6E3422', leaf: false });
    lamp(K, x, y + 1.4, z + w / 2 + 1, { range: 11, intensity: 1.4 });
    return yy;
  }
  /** 筒拱顶长屋（支提 / 印度民居） */
  function vault(K, x, z, w, d, h, o) {
    at(K, x, o.y || 0, z, o.yaw || 0, () => {
      const M = K.M, p = pals()[o.pal || 'thatch'], n = K.lv > 1 ? 3 : 5, r = d / 2 + 0.45, W = w / 2 + 0.45; M.color = cx(o.wall || '#D88A66'); M.box([0, h / 2, 0], [w, h, d], null, 'fkrl');
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI, b = (i + 1) / n * Math.PI, q = (t, s) => [s * W, h + Math.sin(t) * r * 0.95, Math.cos(t) * r]; M.quad(q(a, -1), q(a, 1), q(b, 1), q(b, -1), [0, Math.sin((a + b) / 2) + 0.05, Math.cos((a + b) / 2)], i === 0 || i === n - 1 ? p.e : p.t); for (const s of [-1, 1]) M.triangleFacing([s * (W - 0.1), h, 0], q(a, s * 0.98), q(b, s * 0.98), [s, 0, 0], sh(o.wall || '#D88A66', 0.9)); }
      if (K.lv < 1) { const zf = d / 2 + 0.04; glow(K, [-0.5, 0, zf], [0.5, 0, zf], [0.5, h * 0.8, zf], [-0.5, h * 0.8, zf], [0, 0, 1], '#5A3626', 0.65); }
    });
  }
  function india(K, o) {
    const cap = o.cap, reg = o.region, south = reg === 'south', lanka = reg === 'lanka';
    ground(K, 24.6, [south ? '#D2A67A' : '#D6B486', '#92A85A', '#6E964A']);
    moat(K, 20.2, 22.4, '#4C9E96', '#A0A060'); bridge(K, 0, 21.2, 4, 4.8, '#D8C09A');
    const R = 16.8; ring(K, square(R), { h: 4.6, t: 2.2, kind: 'redbrick', gates: [{ i: 0, u: 0.5, w: 9 }], merlon: 'round', mstep: 2.3 });
    for (const [x, z] of [[-R, R], [R, R], [-R, -R], [-R, 0], [R, 0]]) { tower(K, x, z, 2.2, 5.6, 'redbrick', { n: 9 }); if (K.lv < 2) dome(K, x, 5.6, z, 1.6, { col: '#F0DCB4', k: 0.8, spire: 0.8 }); }
    const g = pier(K, 0, R + 0.2, 9.4, 4.6, 6, 'redbrick', { crown: false, bat: 0.2 }); arch(K, 0, 0, R + 2.7, 3, 4.4, { frame: '#F4E2BC', door: '#6E3422' }); vault(K, 0, R + 0.2, 7.4, 3, 1.4, { y: g, wall: '#F0DCB4', pal: 'thatch' }); lamp(K, 0, 4, R + 4, { range: 11 });
    road(K, 0, 19, 0, 0, 3.8, '#E8CCA0'); streetGlow(K, 0, 7.6, 7, '#E8CCA0', 0.08);
    if (lanka) { pier(K, 0, -6.6, 15.6, 14, 1.6, 'white', { crown: false, bat: 0.15 }); stupa(K, 0, 1.6, -6.6, 5.6, { band: true }); }
    else if (south) { box(K, 0, 0, -7, 14.6, 1.2, 12.6, '#D8B088', '#EED4AA'); shikhara(K, 0, 1.2, -8.6, 7.6, cap ? 5 : 4, 3.4, { col: '#D08A62', trim: '#F6E4BE', barrel: true, k: 0.79 }); if (cap || o.tier) shikhara(K, 0, 1.2, -1.2, 3.8, 3, 1.9, { col: '#D08A62', trim: '#F6E4BE', barrel: true }); pool(K, -10.6, 7.4, 5.4, 5, { bank: '#E8CCA0' }); }
    else { pier(K, 0, -7.4, 13, 11.4, 1.6, 'redbrick', { crown: false, bat: 0.1 }); if (cap) { shikhara(K, 0, 1.6, -7.8, 7.4, 4, 3.4, { col: '#C8704E', k: 0.76 }); for (const s of [-1, 1]) stupa(K, s * 4.9, 1.6, -4, 1.3, { gold: true }); } else stupa(K, 0, 1.6, -7.4, 4.5, { band: true, gold: true }); torana(K, 0, -0.6, 1); }
    lots(K, [-12.8, -8.8, 8.8, 12.8], [-12.4, -8.2, -4, 0.2, 4.4, 8.6, 12.2], (x, z) => !(x > 10 && z < -11) && !(south && x < -7 && z > 3 && z < 10.4), (x, z, i, r) => (r > 0.45 ? vault(K, x, z, 3.8, 2.9, 2.1, { wall: ['#DC9268', '#EBCB98', '#C97C56'][i % 3], pal: r > 0.75 ? 'thatch' : 'brick', yaw: i % 2 ? 90 : 0 }) : flat(K, x, z, 3.5, 3.3, 2.4, { wall: ['#EBCB98', '#DC9268'][i % 2], up: r > 0.2, awn: r < 0.14 ? '#D8772F' : null })));
    for (const [x, z, s, q] of [[-5, 4.6, 0.7, 'bodhi'], [5, 4.8, 0.7, 'bodhi'], [-4.8, 10.8, 0.65, south ? 'palm' : 'bodhi'], [4.8, 10.8, 0.65, 'palm'], [14.4, -8, 0.7, 'palm'], [-14.6, -5.4, 0.75, 'palm'], [7.4, -13.8, 0.8, 'palm'], [-7.2, -13.8, 0.8, 'palm']]) tree(K, x, z, s, q);
  }
  function torana(K, x, z, s) { const M = K.M, c = H('#E8CCA0'); if (K.lv > 1) return; M.color = c; for (const q of [-1, 1]) M.box([x + q * 1.5 * s, 1.9 * s, z], [0.44, 3.8 * s, 0.44], null, 'tfkrl'); for (let i = 0; i < 3; i++) M.box([x, (2.7 + i * 0.7) * s, z], [(4.2 + i * 0.3) * s, 0.28, 0.4], sh(c, 1.1), 'tfkrl'); }
  function seasia(K, o) {
    const pyu = o.region === 'pyu', cap = o.cap;
    ground(K, 24.4, ['#C8B07C', '#7E9E50', '#5A8A44']);
    moat(K, 19.4, 22, '#3F968E', '#8A9A56'); bridge(K, 0, 20.8, 3, 5, '#A07A50');
    if (pyu) { ring(K, ngon(14, 17.4, 1.3464), { h: 3.6, t: 1.8, kind: 'redbrick', gates: [{ i: 0, u: 0.5, w: 5.4 }], merlon: 'round' }); for (const s of [-1, 1]) stupa(K, s * 3.5, 0, 17, 1.1, { white: '#F4E2BC', bell: true, gold: true }); } else palisade(K, ngon(20, 17.2, 0.157), 2.6, '#8A6A44', [4]);
    streetGlow(K, 0, 5, 7, '#C8B07C');
    if (pyu) { K.M.push().translate(0, 0, -6.4); K.M.lathe([[7.4, 0], [7.2, 0.8], [6.2, 0.8], [6, 1.6], [5, 1.6]], K.lv > 1 ? 8 : 16, false, false, true, [cx('#B26040'), cx('#D88A66'), cx('#C46E4C'), cx('#D88A66'), cx('#E09A74')]); K.M.pop(); stupa(K, 0, 1.6, -6.4, 3.6, { white: '#E9B949', bell: true, gold: true }); for (const s of [-1, 1]) stupa(K, s * 9, 0, -7.4, 1.5, { white: '#F4E2BC', bell: true, gold: true }); }
    else { box(K, 0, 0, -7, 13.4, 1.2, 11.6, '#A85C3E', '#C88A62'); box(K, 0, 1.2, -7, 10.4, 1.1, 9, '#B8684A', '#D89A70'); shikhara(K, 0, 2.3, -7.4, 6, cap ? 5 : 4, 3, { col: '#BE6A48', trim: '#E8C08C', k: 0.8, top: '#E9B949' }); if (cap || o.tier) for (const s of [-1, 1]) shikhara(K, s * 5.8, 1.2, -4.2, 2.6, 3, 1.7, { col: '#BE6A48', trim: '#E8C08C' }); }
    const S = [[-12.4, -8, 90], [-13, -1.6, 90], [-10.6, 4.8, 60], [-5.8, 9.2, 20], [5.8, 9.4, -20], [10.8, 4.8, -60], [13, -1.8, 90], [11.4, -9, 90], [-4.4, 14, 0], [-7.8, 0.6, 0], [7.8, 0.8, 0]];
    S.forEach((q, i) => { if (!(K.lv > 1 && i % 2)) stilt(K, q[0], q[1], 4.4, 2.9, 1.5, 1.8, { yaw: q[2], pal: i % 3 ? 'palm' : 'thatch', wall: i % 2 ? '#B98A58' : '#A87848', post: '#6E4E34', rise: 3.0, saddle: 1.1, ext: 1.1 }); });
    pool(K, 0, 2.6, 5.4, 3, { bank: '#D8BC8A' });
    for (const [x, z, s] of [[-9, -12.4, 0.95], [8.4, -13, 0.95], [-14.6, -5, 0.85], [14.4, 2.6, 0.85], [3, 12.8, 0.8], [-8.6, 8, 0.75], [-14, 9, 0.8], [13.6, 8.6, 0.8]]) tree(K, x, z, s, 'palm'); tree(K, -3.6, -13.8, 0.9, 'bodhi'); tree(K, 4, -14, 0.9, 'bodhi');
  }
  function village(K, o) {
    const nan = o.region === 'nanman';
    ground(K, 22.4, ['#BCA878', '#7C9C50', '#588846'], { wob: 0.08 });
    palisade(K, ngon(18, 16.4, 0.174), 2.8, nan ? '#7E6A40' : '#A89050', [4]);
    disc(K, 0, 2, 7, 6, '#CDB684', 0.05, 14); streetGlow(K, 0, 3, 6.5, '#CDB684', 0.08);
    stilt(K, 0, -7.4, 11, 6, 2.2, 2.8, { pal: nan ? 'thatchDark' : 'palm', wall: nan ? '#8E5E3A' : '#C09A60', post: '#5E4630', rise: 5.4, saddle: 1.8, ext: 1.8, chigi: nan ? '#C8963A' : null });
    if (nan) { K.M.color = H('#3E8A74'); for (const s of [-1, 1]) { K.M.cylinder([s * 2.6, 0, 1], 0.95, 0.8, 1.2, 10, false, false, true); } }
    fire(K, 0, 3.6, 1.1);
    [[-11.6, -5, 70], [-12, 1.8, 90], [-9.4, 8, 40], [-3.8, 11.8, 10], [4, 11.6, -10], [9.6, 7.8, -40], [12, 1.6, 90], [11, -5.6, 70], [-6, 5, 30], [6.4, 4.6, -30]].forEach((q, i) => { if (!(K.lv > 1 && i % 2)) stilt(K, q[0], q[1], 4, 2.8, 1.5, 1.7, { yaw: q[2], pal: i % 3 === 0 ? 'thatch' : nan ? 'thatchDark' : 'palm', wall: i % 2 ? '#B08450' : '#9A6E42', post: '#5E4630', rise: 2.7, saddle: 0.8 }); });
    watch(K, -7.6, -12.6, 6.4, 'palm'); for (const [x, z, s, q] of [[7.6, -12.8, 1, 'bodhi'], [11.4, -9.6, 0.85, 'palm'], [-13.4, -9, 0.85, 'palm'], [-20, 4, 1.1, 'bodhi'], [-19, -7, 1.1, 'palm'], [19.6, 6, 1.1, 'palm'], [17.8, 11, 1, 'bodhi'], [0.6, 7.6, 0.6, 'palm']]) tree(K, x, z, s, nan && q === 'palm' ? 'huai' : q);
  }

  // ============================================================== 罗马 --
  function medLots(K, xs, zs, keep, pal) { lots(K, xs, zs, keep, (x, z, i, r) => { const w = ['#FBF1DC', '#F2DDB8', '#EFC9A0', '#F8E8CC'][i % 4], h = 2.4 + (r > 0.6 ? 1.6 : r * 0.6); hut(K, x, z, 3.3, 2.7, h, { pal: pal || (r > 0.25 ? 'red' : 'redDark'), wall: w, yaw: i % 2 ? 90 : 0, kind: r > 0.5 ? 'hip' : 'gable', rise: 1.1, flat: true, ridge: 0.22, over: 0.4 }); }); }
  function colosseum(K, x, z, rx, rz, h) {
    const M = K.M, n = K.lv > 1 ? 10 : 22, st = cx('#EBDDBE'), E = (i, k, y) => { const a = i / n * TAU; return [x + Math.cos(a) * rx * k, y, z + Math.sin(a) * rz * k]; }, tiers = K.lv > 1 ? 1 : 3;
    for (let i = 0; i < n; i++) {
      const a = (i + 0.5) / n * TAU, out = [Math.cos(a) / rx, 0, Math.sin(a) / rz], cut = i > n * 0.62 && i < n * 0.86 ? 0.7 : 1, H1 = h * cut;
      for (let t = 0; t < tiers; t++) { const y0 = H1 * t / tiers, y1 = H1 * (t + 1) / tiers; M.quadColors(E(i, 1, y0), E(i + 1, 1, y0), E(i + 1, 1, y1), E(i, 1, y1), out, [sh(st, 0.88 + t * 0.04), sh(st, 0.88 + t * 0.04), sh(st, 0.97 + t * 0.03), sh(st, 0.97 + t * 0.03)]); if (!K.lv) glow(K, E(i + 0.28, 1.006, y0 + 0.3), E(i + 0.72, 1.006, y0 + 0.3), E(i + 0.72, 1.006, y1 - 0.45), E(i + 0.28, 1.006, y1 - 0.45), out, '#7A5C44', 0.55); }
      M.quad(E(i, 1, H1), E(i + 1, 1, H1), E(i + 1, 0.9, H1), E(i, 0.9, H1), [0, 1, 0], sh(st, 1.08));
      M.quadColors(E(i, 0.9, H1), E(i + 1, 0.9, H1), E(i + 1, 0.5, h * 0.2), E(i, 0.5, h * 0.2), [-out[0], 0.004, -out[2]], [sh(st, 1), sh(st, 1), sh(st, i % 2 ? 0.86 : 0.78), sh(st, i % 2 ? 0.86 : 0.78)]);
    }
    M.push().translate(x, h * 0.2, z); M.scale(1, 1, rz / rx); M.lathe([[rx * 0.5, 0], [0, 0.01]], n, false, false, false, [cx('#E8CC92'), cx('#F2DCA8')]); M.pop();
    lamp(K, x, h * 0.6, z, { range: 13, intensity: 1.8 });
  }
  function pharos(K, x, z) {
    const M = K.M; pier(K, x, z, 6.4, 6.4, 2, 'white', { crown: false }); pier(K, x, z, 4.4, 4.4, 9, 'white', { y: 2, bat: 0.3 }); M.push().translate(x, 11, z); M.lathe([[1.7, 0], [1.5, 5]], 8, false, false, true, [cx('#EFE6D2'), cx('#FBF6EA')]); M.pop(); cyl(K, x, 16, z, 1.0, 0.9, 2.4, 10, '#EFE6D2', '#FBF6EA', true);
    M.emission = 0.85; M.color = H('#FFB040'); M.cone([x, 18.4, z], 0.8, 1.9, 6); M.emission = 0; lamp(K, x, 19.4, z, { color: '#FFB050', range: 20, intensity: 3, haloSize: 3, nightOnly: false });
  }
  function roman(K, o) {
    const reg = o.region, cap = o.cap, big = o.tier >= 1, key = o.city && o.city.key, R = 17.4;
    if (reg === 'castrum') return castrum(K, o);
    if (reg === 'egypt') return egypt(K, o);
    ground(K, 23.8, ['#DCCFAE', '#A4A866', '#829650']);
    ring(K, square(R), { h: 4.8, t: 2.2, kind: 'stone', gates: [{ i: 0, u: 0.5, w: 9 }] });
    for (const [x, z] of [[-R, R], [R, R], [-R, -R], [-R, 0], [R, 0], [0, -R]]) tower(K, x, z, 2.3, 6.2, 'stone', { cone: 'red', n: 10, ch: 1.4 });
    for (const s of [-1, 1]) tower(K, s * 4.2, R + 0.4, 2.2, 7.4, 'stone', { cone: 'red', n: 10, ch: 1.4 }); box(K, 0, 0, R + 0.4, 6.4, 6.4, 3, '#E2D6BC', '#F0E6D0'); for (const s of [-1, 1]) arch(K, s * 1.35, 0, R + 1.94, 1.9, 3.7, { frame: '#FBF6EA', door: '#7E3424' }); lamp(K, 0, 4, R + 4, { range: 11 });
    road(K, 0, 25, 0, -1, 3.8, '#EFE4C8'); road(K, -R, 2, R, 2, 2.6, '#EAdEC0'.toUpperCase()); streetGlow(K, 0, 8, 7, '#EFE4C8', 0.08);
    const roma = key === 'roma', alex = key === 'alexandria', byz = key === 'byzantium';
    if (roma || (cap && !alex && !byz)) { colosseum(K, -5.4, -7.4, 7.6, 6.2, 6.6); temple(K, 8.6, 0.4, -8, 6.6, 8.8, { col: 4.6, cols: 6 }); }
    else if (byz) { box(K, 0, 0, -7.4, 15, 1.4, 12, '#E2D6BC', '#F2EAD6'); body(K, 0, 1.4, -7.4, 11, 9, 4.6, { wall: '#F0C8A0', win: '#6A4A3A', sides: true, bays: 5 }); for (const s of [-1, 1]) dome(K, s * 4.2, 6, -7.4, 2.4, { col: '#8FA6A8', k: 0.7 }); dome(K, 0, 6, -7.4, 4.2, { col: '#A8BCBA', drum: 1.4, drumCol: '#F6E0C0', k: 0.78, spire: 1.6 }); }
    else { box(K, 0, 0, -7.4, 14, 0.8, 13, '#E2D6BC', '#F6F0E2'); temple(K, 0, 0.8, -7.8, 8.4, 10.4, { col: 5.2, cols: 6 }); if (big && K.lv < 2) for (const s of [-1, 1]) { K.M.color = H('#FBF6EA'); for (let i = 0; i < 5; i++) K.M.cylinder([s * 6.4, 0.8, -12.6 + i * 2.6], 0.28, 0.24, 3, 6, false, false, false); box(K, s * 6.4, 3.8, -7.4, 1.1, 0.5, 12, '#FBF6EA', '#EC9468'); } }
    if (alex) pharos(K, 12.6, -9.4);
    medLots(K, [-13.4, -9.3, -5.2, 5.2, 9.3, 13.4], [-13.4, -9.4, -5.4, -1.2, 5.4, 9.4, 13.2], (x, z) => !(Math.abs(x) < 9.4 && z < 0) && !(roma || cap ? z < -1 && x > -14.6 && !(x > 12) : false) && !(alex && x > 8 && z < -5) && !(x > 10 && z < -12) && !(roma && x > 4 && z < -2));
    for (const [x, z, s, q] of [[-2.9, 11.6, 0.62, 'cypress'], [2.9, 11.6, 0.62, 'cypress'], [-2.9, 6, 0.62, 'cypress'], [2.9, 6, 0.62, 'cypress'], [-7.4, -14.6, 0.7, 'cypress'], [7.4, -14.6, 0.7, 'cypress'], [-21.6, 5, 1, 'olive'], [-21.2, 9.6, 0.95, 'olive'], [21.6, 8, 1.1, 'cypress'], [22, 3.6, 1, 'cypress'], [-21.6, -8, 1.05, 'cypress']]) tree(K, x, z, s, q);
  }
  /** 边境军城：四方的营垒，营房成排，司令部居中，木望楼 */
  function castrum(K, o) {
    const R = 16.8; ground(K, 23.6, ['#C8BA94', '#8CA058', '#6A8E4C']);
    ring(K, square(R), { h: 4.4, t: 2, kind: 'grey', gates: [{ i: 0, u: 0.5, w: 9 }, { i: 1, u: 0.5, w: 5 }, { i: 3, u: 0.5, w: 5 }] });
    for (const [x, z] of [[-R, R], [R, R], [-R, -R]]) { const y = pier(K, x, z, 4.4, 4.4, 6.4, 'grey', { crown: false }); roof(K, x, y, z, 4.4, 4.4, { pal: 'redDark', kind: 'pyr', rise: 2.4, over: 0.6, flat: true }); }
    for (const s of [-1, 1]) { const y = pier(K, s * 4.2, R + 0.4, 3.8, 4, 6.8, 'grey', { crown: false }); roof(K, s * 4.2, y, R + 0.4, 3.8, 4, { pal: 'redDark', kind: 'pyr', rise: 2.2, over: 0.5, flat: true }); } box(K, 0, 0, R + 0.4, 5, 5.8, 3, '#B4B0A2', '#C8C4B6'); arch(K, 0, 0, R + 1.94, 2.8, 4, { frame: '#E2DCCA', door: '#6A3224' }); lamp(K, 0, 4, R + 4, { range: 11 });
    road(K, 0, 25, 0, -3, 3.4, '#DCD0AE'); road(K, -R, 0, R, 0, 3, '#DCD0AE'); streetGlow(K, 0, 5, 7, '#DCD0AE', 0.08);
    // 司令部：四合院 + 中庭
    for (const [x, z, w, d] of [[0, -11.4, 9.6, 3.4], [-4.6, -7, 2.8, 6.4], [4.6, -7, 2.8, 6.4]]) hut(K, x, z, Math.max(w, d), Math.min(w, d), 3, { pal: 'red', wall: '#F2E2C2', yaw: w > d ? 0 : 90, rise: 1.6, flat: true }); flag(K, 0, 0, -6, 6, '#B5322A', 2); lamp(K, 0, 3, -5, { range: 10 });
    // 营房
    for (const x of [-13, -9, 9, 13]) for (const z of [-11.4, -5.6, 5.4, 11.4]) { if (x > 10 && z < 0) continue; hut(K, x, z, 4.5, 2.3, 2.1, { pal: x < -10 || x > 10 ? 'redDark' : 'red', wall: '#EAD8B4', yaw: 90, rise: 1.2, flat: true, over: 0.45 }); }
    for (const x of [-4.4, 4.4]) hut(K, x, 11.4, 3.8, 2.4, 2.3, { pal: 'red', wall: '#F2E2C2', yaw: 90, rise: 1.4, flat: true });
    watch(K, 12.6, -5, 7.4, 'wood'); for (const s of [-1, 1]) flag(K, s * 4.2, 9, R + 0.6, 2.6, '#B5322A', 1.5);
    // 城外的市镇与林子
    for (const [x, z, y] of [[-8, 21.4, 0], [8.4, 21.2, 0], [-20.8, 4, 90], [-20.8, -3, 90]]) hut(K, x, z, 3.8, 2.8, 2.1, { pal: 'thatchDark', wall: '#E2CFA6', yaw: y });
    for (const [x, z, s, q] of [[21, 7, 1.15, 'pine'], [22, 1, 1.2, 'pine'], [-20.6, -11, 1.2, 'oak'], [-20.6, 11.4, 1.1, 'oak'], [20, 12, 1, 'oak']]) tree(K, x, z, s, q);
  }
  /** 塔门（pylon）：两座收分的高墙夹门，彩色浮雕带与旗杆 */
  function pylon(K, x, y, z, w, h, c) {
    const M = K.M, col = cx(c || '#E2C48E'); for (const s of [-1, 1]) { const a = w * 0.42, X = x + s * w * 0.3; for (const [n, q] of [[[0, 0.1, 1], 1], [[0, 0.1, -1], -1]]) M.quadColors([X - a / 2 - 0.3, y, z + q * 1.5], [X + a / 2 + 0.3, y, z + q * 1.5], [X + a / 2, y + h, z + q * 0.95], [X - a / 2, y + h, z + q * 0.95], n, [sh(col, 0.86), sh(col, 0.86), sh(col, 1.05), sh(col, 1.05)]); for (const q of [-1, 1]) M.quad([X + q * (a / 2 + 0.3), y, z + 1.5], [X + q * (a / 2 + 0.3), y, z - 1.5], [X + q * a / 2, y + h, z - 0.95], [X + q * a / 2, y + h, z + 0.95], [q, 0.1, 0], sh(col, 0.92)); box(K, X, y + h, z, a + 0.7, 0.6, 2.6, sh(col, 1.05), sh(col, 1.12));
      if (K.lv < 2) for (let i = 0; i < 3; i++) { const yy = y + h * (0.24 + i * 0.24), e = lerp(1.5, 0.95, (yy - y) / h) + 0.05; M.quad([X - a * 0.4, yy, z + e], [X + a * 0.4, yy, z + e], [X + a * 0.4, yy + h * 0.13, z + e - 0.05], [X - a * 0.4, yy + h * 0.13, z + e - 0.05], [0, 0, 1], cx(['#B5532F', '#2F7E8A', '#C8963A'][i])); } flag(K, X, y + h * 0.5, z + 1.6, h * 0.75, s < 0 ? '#B5432F' : '#2F6E9A', 1.4); }
    box(K, x, y + h * 0.56, z, w * 0.22, h * 0.12, 1.8, sh(col, 1.08)); glow(K, [x - w * 0.09, y, z + 0.4], [x + w * 0.09, y, z + 0.4], [x + w * 0.09, y + h * 0.56, z + 0.4], [x - w * 0.09, y + h * 0.56, z + 0.4], [0, 0, 1], '#5A3A28', 0.6); lamp(K, x, y + 2, z + 2.4, { range: 11, intensity: 1.4 });
  }
  function obelisk(K, x, y, z, h) { const M = K.M; box(K, x, y, z, 1.7, 0.7, 1.7, '#D8BC8E'); M.push().translate(x, y + 0.7, z).rotate(0, 45, 0); M.lathe([[0.75, 0], [0.5, h]], 4, false, false, false, [cx('#D09A74'), cx('#E2B088')]); M.color = H('#E9B949'); M.cone([0, h, 0], 0.52, 0.9, 4); M.pop(); }
  function egypt(K, o) {
    ground(K, 23.8, ['#E8CE98', '#C8B67A', '#9CA860']);
    disc(K, -15, 9, 6, 7, '#7FA24E', -0.02, 12);
    ring(K, square(17), { h: 4.6, t: 2.4, kind: 'sand', gates: [{ i: 0, u: 0.5, w: 10 }], merlon: 'round', mstep: 2.6 });
    pylon(K, 0, 0, 17.4, 15, 8.4, '#EACB90'); for (const [x, z] of [[-17, 17], [17, 17], [-17, -17]]) pier(K, x, z, 4.6, 4.6, 6, 'sand');
    road(K, 0, 25, 0, -2, 3.6, '#F4E2B6'); streetGlow(K, 0, 8.6, 7, '#F4E2B6', 0.08);
    for (const s of [-1, 1]) { obelisk(K, s * 3.4, 0, 9.2, 6.6); if (!K.lv) for (let i = 0; i < 3; i++) { box(K, s * 2.6, 0, 1.2 + i * 2.2, 0.9, 0.8, 1.5, '#D8B27C', '#EACB90'); box(K, s * 2.6, 0.7, 1.9 + i * 2.2, 0.55, 0.8, 0.55, '#D8B27C'); } }
    pylon(K, 0, 0, -2.6, 12.4, 6.8, '#EACB90'); box(K, 0, 0, -9.4, 10.6, 5, 11, '#E2C48E', '#F2DCAC');
    if (K.lv < 2) { K.M.color = H('#F0DCAE'); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) K.M.cylinder([s * 6.4, 0, -5.4 - i * 2.8], 0.5, 0.44, 4.4, 7, false, false, false); for (const s of [-1, 1]) box(K, s * 6.4, 4.4, -9.6, 1.5, 0.6, 10.4, '#EACB90', '#C8603C'); }
    box(K, 0, 5, -10.8, 6, 1.6, 7, '#EACB90', '#F6E4BC');
    lots(K, [-13, -9.4, 9.4, 13], [-12.6, -8.4, -4.2, 0.2, 4.4, 8.6, 12.4], (x, z) => !(x > 10 && z < -11), (x, z, i, r) => flat(K, x, z, 3.3, 3.4, 2.2 + r, { wall: ['#F2D8A4', '#E6C48C', '#FBEAC8'][i % 3], up: r > 0.5, awn: r < 0.3 ? ['#2F7E8A', '#B5432F'][i % 2] : null }));
    for (const x of [-5.6, 5.6]) flat(K, x, 12, 3.2, 3.2, 2.2, { wall: '#F2D8A4', awn: '#2F7E8A' });
    for (const [x, z, s] of [[-6.2, 5, 0.7], [6.2, 5, 0.7], [-21, 6, 1], [-20.4, 11, 1.05], [-22, 1, 0.95], [21.4, 9, 1], [21, -3, 1], [7, -14.8, 0.8], [-7, -14.8, 0.8]]) tree(K, x, z, s, 'palm');
  }
  function greek(K, o) {
    ground(K, 23.6, ['#DCD4BC', '#A6AC6E', '#869A58'], { wob: 0.07 });
    ring(K, [[-17, 17], [17, 17], [18, -4], [9, -16.6], [-12, -16.6], [-18.4, -4]], { h: 4.6, t: 2, kind: 'white', gates: [{ i: 0, u: 0.5, w: 8 }] });
    for (const [x, z] of [[-17, 17], [17, 17], [18, -4], [-12, -16.6], [-18.4, -4]]) pier(K, x, z, 4, 4, 6.4, 'white'); for (const s of [-1, 1]) pier(K, s * 3.6, 17.4, 3.4, 3.8, 6.8, 'white'); arch(K, 0, 0, 18.1, 3, 4, { frame: '#FFFBF0', door: '#3F6E9A' }); box(K, 0, 4.2, 17.2, 4, 1.4, 2, '#F0E9DA', '#FBF6EA'); lamp(K, 0, 4, 20, { range: 10 });
    pier(K, 0, -8, 17, 12, 3.4, 'white', { crown: false, bat: 0.7 }); temple(K, 0, 3.4, -8.4, 8, 9, { col: 4.8, cols: 6, ped: '#B5432F' }); if (K.lv < 2) for (let i = 0; i < 4; i++) box(K, 0, 0, -8 + 6.5 + i * 0.75, 4, 3.4 * (4 - i) / 4.6, 0.8, '#F0E9DA', '#FBF6EA', 'tfrl');
    streetGlow(K, 0, 6, 7, '#DCD4BC'); medLots(K, [-13, -9, -5, 5, 9, 13], [1.8, 6, 10.2, 13.6], () => true); hut(K, -13, -4, 3.7, 3, 2.6, { pal: 'red', wall: '#FBF6EA', flat: true }); hut(K, 12.6, -3.6, 3.7, 3, 2.6, { pal: 'red', wall: '#FBF6EA', flat: true });
    for (const [x, z, s, q] of [[-10.8, -12.8, 0.8, 'cypress'], [9.6, -11, 0.8, 'cypress'], [-2.6, 12, 0.6, 'olive'], [2.6, 8, 0.6, 'olive'], [-21.4, 6, 1, 'olive'], [21.6, 6, 1.1, 'cypress'], [21.6, 11, 1, 'cypress']]) tree(K, x, z, s, q);
  }

  // ============================================================== 北方与非洲 --
  function hillfort(K, o) {
    const ger = o.region === 'german', cap = o.cap;
    ground(K, 23.6, ['#A8AA68', '#7E9C50', '#5E8846'], { wob: 0.07 });
    // 两圈土垒 + 木栅
    const M = K.M, n = K.lv > 1 ? 10 : 22; const bank = (r, h, w) => { for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU; if (Math.abs((a + b) / 2 - TAU / 4) < 0.24) continue; const p = (t, q, y) => [Math.cos(t) * q, y, Math.sin(t) * q]; const g1 = cx('#7E9C50'), g2 = cx('#A2B262'); M.quadColors(p(a, r + w, 0), p(b, r + w, 0), p(b, r, h), p(a, r, h), [Math.cos(a), 0.8, Math.sin(a)], [g1, g1, g2, g2]); M.quadColors(p(a, r, h), p(b, r, h), p(b, r - w, 0), p(a, r - w, 0), [-Math.cos(a), 0.8, -Math.sin(a)], [g2, g2, g1, g1]); } };
    bank(20, 1.5, 2.2); bank(16, 2.0, 2.4);
    K.M.push().translate(0, 1.8, 0); palisade(K, ngon(20, 16, 0.157), 2.3, '#8A6A44', [4]); K.M.pop();
    for (const s of [-1, 1]) watch(K, s * 3.8, 16, 6, ger ? 'thatchDark' : 'thatch'); road(K, 0, 25, 0, 2, 3.2, '#C2AE7E'); streetGlow(K, 0, 4.4, 6, '#C2AE7E', 0.08);
    if (ger) { longHall(K, 0, -6.4, cap ? 16 : 14, 6.4, 3, '#8E6A42', 'thatchDark', true); for (const [x, z, y, l] of [[-10.4, 1.6, 90, 8], [10.4, 1.4, 90, 8], [-5.4, 9.4, 20, 7], [6, 9.6, -20, 7], [0, -12.8, 0, 7]]) longHall(K, x, z, l, 3.6, 1.9, '#A07C50', 'thatchDark', false, y); }
    else { roundH(K, 0, -5.6, cap ? 6.4 : 5.6, 2.4, { h2: 6.6, wall: '#C2A87C' }); K.M.color = H('#B5432F'); for (const [x, z, r] of [[-10, -7, 2.8], [10, -5.4, 2.8], [-11.4, 0.6, 2.5], [11.2, 1.8, 2.6], [-8.8, 7, 2.6], [8.6, 7.8, 2.6], [-3.8, 10.6, 2.2], [4, 11, 2.2], [-4.4, -12.4, 2.3], [4.6, -12.4, 2.2]]) roundH(K, x, z, r, 1.5, { wall: '#D8C49A' }); if (!K.lv) for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.4; box(K, Math.cos(a) * 3.2, 0, 4.4 + Math.sin(a) * 2.8, 0.7, 2.1, 0.5, '#A8A498', '#C8C4B6'); } }
    fire(K, 0, 4.4, 1); for (const s of [-1, 1]) flag(K, s * 2.4, 0, 12.6, 5, s < 0 ? '#2F6E4A' : '#B5432F', 1.7);
    for (const [x, z, s, q] of [[-12.4, -11, 1, ger ? 'pine' : 'oak'], [-21.6, 4, 1.25, 'oak'], [-20.6, -9, 1.3, ger ? 'pine' : 'oak'], [21.6, 6, 1.3, ger ? 'pine' : 'oak'], [20, 12, 1.1, 'pine'], [-18.4, 13, 1.1, 'pine']]) tree(K, x, z, s, q);
  }
  function longHall(K, x, z, w, d, h, wall, pal, horns, yaw) {
    at(K, x, 0, z, yaw || 0, () => {
      const M = K.M, p = pals()[pal]; M.color = cx(wall); M.box([0, h / 2, 0], [w, h, d], null, 'fkrl'); if (!K.lv) { M.color = sh(wall, 0.7); for (let i = 0; i <= 5; i++) M.box([-w / 2 + w * i / 5, h / 2, d / 2 + 0.08], [0.3, h, 0.2], null, 'fkrl'); } if (K.lv < 2) glow(K, [-0.9, 0, d / 2 + 0.2], [0.9, 0, d / 2 + 0.2], [0.9, h * 0.85, d / 2 + 0.2], [-0.9, h * 0.85, d / 2 + 0.2], [0, 0, 1], '#5A3626');
      roof(K, 0, h - 0.4, 0, w, d, { pal: p, kind: 'gable', rise: d * 0.82, over: 1.1, gable: sh(wall, 0.9), ridge: 0.5, fascia: false }); if (horns && K.lv < 2) { M.color = H('#C8963A'); for (const s of [-1, 1]) for (const f of [-1, 1]) M.beam([s * (w / 2 + 1), h + d * 0.6, -f * 0.9], [s * (w / 2 + 1.1), h + d * 0.82 + 1.8, f * 1.0], 0.28, 0.28, [1, 0, 0]); }
    }); lamp(K, x, 2, z + d / 2 + 1.4, { range: 10 });
  }
  function camp(K, o) {
    ground(K, 22.6, ['#C0B27C', '#A6AC64', '#88A054'], { wob: 0.07 });
    const B = ['#B5432F', '#2E6AA0', '#4E7E52', '#C8963A'], tent = (x, z, r, h, c, s) => { K.M.push().translate(x, 0, z); const n = K.lv > 1 ? 6 : 12, cols = [cx(c), cx(s)]; if (K.lv > 1) K.M.lathe([[r, 0], [0, h]], n, false, false, false, [cx(c), cx(s)]); else for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU, C0 = cols[i % 2], p = (t, q, y) => [Math.cos(t) * q, y, Math.sin(t) * q]; K.M.quad(p(a, r, 0), p(b, r, 0), p(b, r * 0.42, h * 0.52), p(a, r * 0.42, h * 0.52), [Math.cos((a + b) / 2), 0.7, Math.sin((a + b) / 2)], C0); K.M.triangleFacing(p(a, r * 0.42, h * 0.52), p(b, r * 0.42, h * 0.52), [0, h, 0], [Math.cos((a + b) / 2), 0.5, Math.sin((a + b) / 2)], P.shade(C0, 1.08)); } K.M.pop(); if (K.lv < 1) flag(K, x, h - 0.4, z, 1.9, s, 1.1); lamp(K, x, 1.4, z + r + 0.4, { range: 8 }); };
    disc(K, 0, 2, 7, 6, '#D0C08E', 0.05, 14); streetGlow(K, 0, 3.4, 6.5, '#D0C08E', 0.08);
    tent(0, -5.4, 5.6, 7.6, '#F4E8CC', '#B5432F'); [[-9, -6.4], [9, -4.6], [-9.6, 1.6], [9.8, 2.6], [-6.6, 8.4], [6.4, 8.6]].forEach((q, i) => tent(q[0], q[1], 2.9, 4, '#EFE2C4', B[i % 4]));
    const m = K.lv > 1 ? 0 : 16; for (let i = 0; i < m; i++) { const a = i / m * TAU + 0.2; if (Math.abs(a - TAU / 4) < 0.3) continue; const x = Math.cos(a) * 16.6, z = Math.sin(a) * 16.6; if (x > 10 && z < -10) continue; wagon(K, x, z, 90 - a / D2R, i % 3 ? '#EFE2C4' : '#D8B88A'); }
    fire(K, 0, 4, 1.1); horse(K, 3.6, 12.4, 30, '#7A5236'); horse(K, -4, 13, 150, '#C8A880'); horse(K, 12.4, 8.6, 80, '#4E3A2C');
  }
  function aksum(K, o) {
    ground(K, 23.2, ['#C8B48A', '#98A25E', '#76904E'], { wob: 0.07 });
    ring(K, ngon(12, 17.6, 1.309), { h: 3, t: 1.8, kind: 'dry', gates: [{ i: 0, u: 0.5, w: 6 }], merlon: false }); for (const s of [-1, 1]) pier(K, s * 3.2, 17, 2.6, 3, 4.6, 'dry', { crown: false }); box(K, 0, 3.6, 17, 4.4, 0.8, 1.6, '#7A5236', '#9A7048'); lamp(K, 0, 3, 19.4, { range: 10 }); streetGlow(K, 0, 6.4, 7, '#C8B48A');
    // 石砌宫殿：退台、角塔、木梁端（“猴头”）
    box(K, 1, 0, -6.4, 15, 1.4, 11, '#9A8E78', '#C8BA9E'); box(K, 1, 1.4, -6.4, 11.6, 4.4, 7.8, '#BEB29A', '#D8CCB2'); for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(K, 1 + sx * 5.6, 1.4, -6.4 + sz * 3.7, 2.8, 6, 2.8, '#C8BCA2', '#E2D6BC'); box(K, 1, 5.8, -6.4, 7, 3.2, 5, '#C8BCA2', '#E2D6BC');
    if (!K.lv) { K.M.color = H('#7A5236'); for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) K.M.box([1 - 3.4 + i * 1.36, 2.4 + r * 1.3, -2.4], [0.34, 0.34, 0.4], null, 'tfkrl'); } arch(K, 1, 1.4, -2.46, 1.8, 3.2, { frame: '#7A5236', door: '#5A3626' }); lamp(K, 1, 3, -1, { range: 11 });
    // 巨型石碑
    const st = (x, z, h) => { const M = K.M; box(K, x, 0, z, 2.6, 0.6, 2.2, '#8E887C'); M.push().translate(x, 0.6, z); M.scale(1, 1, 0.62); M.rotate(0, 45, 0); M.lathe([[1.15, 0], [0.8, h]], 4, false, false, false, [cx('#A29C90'), cx('#C2BCAE')]); M.lathe([[0.8, h], [0.62, h + 0.7], [0, h + 1.1]], 4, false, false, false, [cx('#C2BCAE'), cx('#D2CCBE'), cx('#D2CCBE')]); M.pop(); if (!K.lv) for (let i = 1; i < h / 2; i++) { const e = lerp(1.15, 0.8, i * 2 / h) * 0.7071 * 0.62; glow(K, [x - 0.3, 0.6 + i * 2, z + e + 0.05], [x + 0.3, 0.6 + i * 2, z + e + 0.05], [x + 0.3, 1.5 + i * 2, z + e + 0.04], [x - 0.3, 1.5 + i * 2, z + e + 0.04], [0, 0, 1], '#6E685C', 0.3); } };
    st(-11, -7.6, 15); st(-8, -11.4, 11); st(-12.6, -2.4, 8.4); if (o.cap) st(-7.8, -4, 6.4);
    [[-9.4, 4, 2.4], [-5, 9.4, 2.3], [0.6, 11.6, 2.2], [5.8, 9.6, 2.4], [10.6, 5, 2.4], [12.6, -1, 2.2], [5.4, 3.4, 2.1], [-11.6, 9, 2.1]].forEach((q, i) => { if (!(K.lv > 1 && i % 2)) roundH(K, q[0], q[1], q[2], 1.6, { wall: '#C2B498', pal: i % 3 ? 'thatch' : 'thatchDark' }); });
    for (const [x, z, s, q] of [[-3.4, 3.6, 0.8, 'olive'], [9.6, -11.8, 0.9, 'bodhi'], [-21, 5, 1.1, 'olive'], [21, 7, 1.1, 'bodhi'], [20.6, -5, 1, 'olive']]) tree(K, x, z, s, q);
  }
  function kush(K, o) {
    ground(K, 23.8, ['#E2B67C', '#CCA46C', '#B0985E']);
    ring(K, square(17), { h: 4.2, t: 2.2, kind: 'red', gates: [{ i: 0, u: 0.5, w: 9 }], merlon: 'round', mstep: 2.6 }); for (const [x, z] of [[-17, 17], [17, 17], [-17, -17]]) tower(K, x, z, 2.4, 5.6, 'red', { n: 9 });
    pylon(K, 0, 0, 17.2, 13, 7.2, '#D8A06A'); road(K, 0, 25, 0, -2, 3.4, '#EFCB92'); streetGlow(K, 0, 7, 7, '#EFCB92', 0.08);
    // 陡峭的金字塔，前有小塔门
    const pyr = (x, z, w, h) => { const M = K.M, c = cx('#C88454'); M.push().translate(x, 0, z).rotate(0, 45, 0); const r = w * 0.7071, m = K.lv > 1 ? 1 : 5; for (let i = 0; i < m; i++) M.lathe([[r * (1 - i / m), h * i / m], [r * (1 - (i + 0.86) / m), h * (i + 1) / m]], 4, false, false, false, [sh(c, 0.92 + 0.03 * i), sh(c, 1.02 + 0.03 * i)]); M.pop(); if (K.lv < 2) { M.color = H('#F6E4BC'); M.push().translate(x, h * 0.82, z).rotate(0, 45, 0); M.lathe([[r * 0.24, 0], [0, h * 0.26]], 4, false, false, false, [cx('#F6E4BC'), cx('#FFF6DC')]); M.pop(); box(K, x, 0, z + w * 0.62, w * 0.36, w * 0.4, w * 0.3, '#D8A06A', '#EFC48E'); } };
    pyr(-6.4, -8.6, 7, 11.6); pyr(1.6, -9.6, 6, 10); pyr(8, -8, 5, 8.2); pyr(-11.8, -3.4, 4.2, 6.6); pyr(3.6, -4, 3.8, 6); if (o.cap) pyr(-2.2, -3, 3.6, 5.6);
    lots(K, [-13, -9, -5, 5, 9, 13], [2, 6.2, 10.4, 13.4], () => true, (x, z, i, r) => (r > 0.35 ? flat(K, x, z, 3.4, 3.2, 2.2 + r * 0.6, { wall: ['#DCA270', '#CC8E5E', '#EBBE8A'][i % 3], up: r > 0.7, awn: r < 0.45 ? '#2F7E8A' : null }) : roundH(K, x, z, 2.0, 1.5, { wall: '#D49A68' })));
    for (const [x, z, s] of [[-2.6, 5, 0.7], [2.8, 5, 0.7], [-21.4, 7, 1.05], [-20.6, 12, 1], [21.4, 4, 1.05], [21, 10, 1], [12.6, -4, 0.8]]) tree(K, x, z, s, 'palm');
  }
  function moor(K, o) {
    ground(K, 23.4, ['#D8B88A', '#A8A868', '#84964E'], { wob: 0.08 });
    ring(K, ngon(9, 17, 1.2217), { h: 4.4, t: 2, kind: 'red', gates: [{ i: 0, u: 0.5, w: 7 }], merlon: 'step' }); for (const s of [-1, 1]) pier(K, s * 3.5, 16.2, 3, 3.6, 6.6, 'red'); box(K, 0, 4.2, 16.2, 4.2, 1.7, 2.4, '#CE8A5C', '#E2A878'); arch(K, 0, 0, 17.44, 2.8, 4, { frame: '#F4DCB0', door: '#6A3A24', kind: 'point' }); lamp(K, 0, 4, 19.4, { range: 10 }); streetGlow(K, 0, 6, 7, '#D8B88A');
    // 卡斯巴：四座收分的角塔、几何纹
    const kas = (x, z, w, h) => { box(K, x, 0, z, w, h * 0.72, w, '#CE8A5C', '#E2A878'); for (const sx of [-1, 1]) for (const sz of [-1, 1]) { pier(K, x + sx * w * 0.46, z + sz * w * 0.46, w * 0.24, w * 0.24, h, 'red', { crown: false, bat: 0.35 }); if (!K.lv) for (const a of [-1, 1]) box(K, x + sx * w * 0.46 + a * w * 0.09, h, z + sz * w * 0.46, 0.5, 0.8, w * 0.22, '#D8926A'); } if (K.lv < 2) { const M = K.M, zf = z + w / 2 + 0.05; for (let i = 0; i < 5; i++) M.quad([x - w * 0.28 + i * w * 0.14 - 0.3, h * 0.5, zf], [x - w * 0.28 + i * w * 0.14, h * 0.5 + 0.55, zf], [x - w * 0.28 + i * w * 0.14 + 0.3, h * 0.5, zf], [x - w * 0.28 + i * w * 0.14, h * 0.5 - 0.55, zf], [0, 0, 1], H('#F4DCB0')); } arch(K, x, 0, z + w / 2 + 0.02, w * 0.2, h * 0.36, { frame: '#F4DCB0', door: '#6A3A24', kind: 'point' }); lamp(K, x, 2, z + w / 2 + 1.4, { range: 11 }); };
    kas(0, -6.8, 10.4, o.cap ? 11 : 9.6); kas(-10.6, -3, 5.2, 6.8);
    lots(K, [-11.4, -7.2, -3, 4.4, 8.6, 12.4], [-8.4, 1.6, 5.8, 10, 13.4], (x, z) => Math.hypot(x, z) < 14.4 && !(z < 0 && x < 7), (x, z, i, r) => flat(K, x, z, 3.5, 3.3, 2.3 + r * 0.9, { wall: ['#D8986A', '#CC8A5C', '#E8B486'][i % 3], up: r > 0.5, awn: r < 0.25 ? '#2F7E8A' : null }));
    for (const [x, z, s, q] of [[2.4, 2.6, 0.7, 'palm'], [-13.4, 5, 0.75, 'palm'], [-21, 5, 1, 'olive'], [-20.6, -6, 1.1, 'cedar'], [21, 6, 1.1, 'palm'], [20.4, -5, 1.1, 'cedar'], [19, 11, 1, 'olive']]) tree(K, x, z, s, q);
  }

  // ============================================================== 选型 --
  const REG = { han: {}, roman: {}, persia: {}, arab: {}, kushan: {}, india: {}, seasia: {} };
  const put = (c, r, s) => s.split(' ').forEach(k => { REG[c][k] = r; });
  put('han', 'jn', 'shouchun guangling lujiang jianye wu kuaiji jiangxia changsha yuzhang wuling jiangling'); put('han', 'shu', 'hanzhong zitong chengdu jiangzhou yongan jianning'); put('han', 'ln', 'lingling guiyang panyu cangwu hepu jiaozhi jiuzhen rinan'); put('han', 'xl', 'tianshui wuwei dunhuang'); put('han', 'ne', 'beiping xiangping xuantu lelang ningcheng');
  put('roman', 'castrum', 'colonia londinium eboracum carnuntum sirmium mogontiacum aquincum viminacium apulum novae lugdunum'); put('roman', 'egypt', 'thebes berenice');
  put('persia', 'caucasus', 'artaxata mtskheta kabalaka derbent'); put('persia', 'fars', 'istakhr darabgerd susa'); put('arab', 'yemen', 'marib zafar shabwa'); put('arab', 'palmyra', 'palmyra bostra emesa damascus petra dura hegra');
  put('kushan', 'sogd', 'kangju dayuan samarkand bactra'); put('india', 'south', 'amaravati uraiyur puhar kanchi madurai muziris'); put('india', 'lanka', 'anuradhapura mahagama'); put('seasia', 'pyu', 'halin beikthano srikshetra');
  const UNIQUE = new Set(['alexandria', 'byzantium', 'roma']);
  /** 模型键后面接地区（culture-art 的 modelKey 调用）：'han' + 建业 → 'han:jn'；独一份的城带城名 */
  function regionKey(m, city) {
    const k = city && city.key; if (!k || m.indexOf(':') >= 0 || !REG[m]) return m;
    if (UNIQUE.has(k)) return m + ':@' + k;
    return REG[m][k] ? m + ':' + REG[m][k] : m;
  }
  const city = { han, korea, wa, steppe, tarim, persia, arab, kushan, india, seasia, village, roman, greek, hillfort, camp, aksum, kush, moor };

  // ============================================================== 村舍 --
  const STYLE = { han: 'han', korea: 'korea', wa: 'wa', yi: 'stilt', nanman: 'stiltd', seasia: 'stilt', steppe: 'yurt', tarim: 'flat', kushan: 'flat', persia: 'domed', arab: 'flats', roman: 'med', sarmatian: 'tent', celt: 'round', german: 'long', india: 'vault', africa: 'tukul', moor: 'flatr' };
  function houseStyle(culture, key) { const r = REG[culture] && key && REG[culture][key]; if (culture === 'han' && r) return 'han' + r; if (r === 'castrum') return 'castrum'; if (r === 'egypt') return 'flats'; if (r === 'yemen') return 'towerh'; if (r === 'caucasus') return 'castrum'; return STYLE[culture] || STYLE[SG.cultureBase ? SG.cultureBase(culture) : 'han'] || 'han'; }
  // 每种屋型两个变体（主屋、配屋）；单位：米（宽约 5–6），map-view 按 HOUSE_K 缩放
  const HOUSES = {
    han: [K => { hut(K, 0, 0, 5.4, 3.6, 2.6, { pal: 'slate', rise: 2.2, lift: 0.5 }); hut(K, 3.6, 2.6, 2.6, 2.2, 1.9, { pal: 'thatch', wall: '#E2CC9E', yaw: 90 }); }, K => hut(K, 0, 0, 4.8, 3.4, 2.2, { pal: 'thatch', wall: '#E6D2A8', rise: 2.4, over: 0.9 })],
    hanjn: [K => { hut(K, 0, 0, 5.2, 3.6, 3, { pal: 'black', wall: '#FBF7EE', horse: true }); hut(K, 0.4, 3.6, 3.6, 2.4, 2, { pal: 'black', wall: '#F6F0E2' }); }, K => hut(K, 0, 0, 4.6, 3.2, 2.4, { pal: 'black', wall: '#FBF7EE' })],
    hanshu: [K => { stilt(K, 0, 0, 5.6, 3.4, 1.0, 2.2, { pal: 'green', wall: '#C99A66', post: '#6E4A30', rise: 2.4, ext: 0.4 }); }, K => hut(K, 0, 0, 4.8, 3.4, 2.4, { pal: 'wood', wall: '#D8B482', rise: 2.0 })],
    hanln: [K => hut(K, 0, 0, 5.4, 3.6, 2.4, { pal: 'green', wall: '#F0D8A8', rise: 2.2, lift: 0.6 }), K => hut(K, 0, 0, 4.6, 3.4, 2.1, { pal: 'palm', wall: '#D8B07A', rise: 2.6, over: 1.0 })],
    hanxl: [K => { flat(K, 0, 0, 5, 4, 2.6, { wall: '#E2C08C', up: true }); flat(K, 3.8, 1.2, 2.6, 2.6, 1.9, { wall: '#D6B07A' }); }, K => hut(K, 0, 0, 4.8, 3.4, 2.3, { pal: 'grey', wall: '#E2C08C', rise: 1.6 })],
    hanne: [K => hut(K, 0, 0, 5.4, 3.6, 2.4, { pal: 'grey', rise: 2.3 }), K => hut(K, 0, 0, 4.8, 3.4, 2.1, { pal: 'thatchDark', wall: '#D8C6A2', rise: 2.5, over: 0.9 })],
    korea: [K => { hut(K, 0, 0, 5.6, 3.4, 2.1, { pal: 'thatch', wall: '#EADCBC', kind: 'hip', rise: 2.0, over: 1.0 }); hut(K, -3, 3, 3.2, 2.4, 1.8, { pal: 'thatchDark', wall: '#E0CCA0', kind: 'hip', yaw: 90 }); }, K => hut(K, 0, 0, 5, 3.4, 2.4, { pal: 'grey', kind: 'hip', rise: 2.0, lift: 0.6 })],
    wa: [K => roundH(K, 0, 0, 2.7, 1.1, { h2: 3.3, wall: '#9A7448' }), K => stilt(K, 0, 0, 4.4, 3, 1.6, 1.8, { pal: 'thatch', wall: '#A87C4E', rise: 2.9 })],
    stilt: [K => stilt(K, 0, 0, 5, 3.2, 1.7, 1.9, { pal: 'palm', wall: '#B98A58', rise: 3.2, saddle: 1.2, ext: 1.2 }), K => stilt(K, 0, 0, 4, 2.8, 1.3, 1.6, { pal: 'thatch', wall: '#A87848', rise: 2.6, saddle: 0.8 })],
    stiltd: [K => stilt(K, 0, 0, 5, 3.2, 1.7, 1.9, { pal: 'thatchDark', wall: '#8E5E3A', rise: 3.2, saddle: 1.0 }), K => stilt(K, 0, 0, 4, 2.8, 1.3, 1.6, { pal: 'thatchDark', wall: '#A07040', rise: 2.6 })],
    yurt: [K => yurt(K, 0, 0, 2.7, { band: '#B5432F' }), K => yurt(K, 0, 0, 2.3, { band: '#2E6AA0', felt: '#EADDBE' })],
    tent: [K => yurt(K, 0, 0, 2.5, { band: '#C8963A' }), K => wagon(K, 0, 0, 0)],
    flat: [K => { flat(K, 0, 0, 5, 4, 2.6, { wall: '#E8CA98', up: true, awn: '#B5432F' }); flat(K, 3.7, 1.4, 2.5, 2.5, 1.9, { wall: '#DDBB86' }); }, K => flat(K, 0, 0, 4.4, 3.8, 2.3, { wall: '#F0DAB0', awn: '#2F7E8A' })],
    flats: [K => { flat(K, 0, 0, 4.8, 4, 2.8, { wall: '#F2DCAE', up: true }); flat(K, -3.6, 1.2, 2.5, 2.6, 1.9, { wall: '#E6C896', awn: '#2F7E8A' }); }, K => flat(K, 0, 0, 4.2, 3.8, 2.4, { wall: '#FBEAC8', dome: '#FBF3DE' })],
    flatr: [K => { flat(K, 0, 0, 5, 4, 2.7, { wall: '#D8986A', up: true }); }, K => flat(K, 0, 0, 4.2, 3.6, 2.2, { wall: '#E8B486', awn: '#2F7E8A' })],
    domed: [K => { flat(K, 0, 0, 4.4, 4.2, 2.6, { wall: '#E6C896', dome: '#EED6A6' }); flat(K, 3.7, 0.8, 2.8, 2.8, 2, { wall: '#DAB984' }); }, K => flat(K, 0, 0, 4, 4, 2.4, { wall: '#F0D8AC', dome: '#3FA6A0' })],
    towerh: [K => { pier(K, 0, 0, 3.4, 3.2, 6.6, 'mud', { crown: false, bat: 0.2 }); box(K, 0, 6.6, 0, 3.6, 0.6, 3.4, '#FBF3E0'); if (K.lv < 2) for (const y of [2, 4.2]) glow(K, [-0.9, y, 1.72], [-0.2, y, 1.72], [-0.2, y + 1, 1.72], [-0.9, y + 1, 1.72], [0, 0, 1], '#5A3A26'); }, K => flat(K, 0, 0, 4, 3.6, 2.4, { wall: '#E0BE8C' })],
    med: [K => { hut(K, 0, 0, 5.2, 3.8, 2.9, { pal: 'red', wall: '#FBF1DC', rise: 1.5, flat: true, over: 0.5 }); hut(K, 3.4, 1.4, 2.6, 2.4, 2, { pal: 'redDark', wall: '#F2DDB8', yaw: 90, rise: 1.0, flat: true, over: 0.4 }); }, K => hut(K, 0, 0, 4.4, 3.4, 2.4, { pal: 'red', wall: '#F2D2A8', rise: 1.3, flat: true, kind: 'hip' })],
    castrum: [K => hut(K, 0, 0, 5.2, 3.6, 2.4, { pal: 'redDark', wall: '#EADBBA', rise: 2.2, flat: true }), K => hut(K, 0, 0, 4.6, 3.2, 2, { pal: 'thatchDark', wall: '#DCC89C', rise: 2.3 })],
    round: [K => roundH(K, 0, 0, 2.8, 1.6, { wall: '#D8C49A', h2: 3.4 }), K => roundH(K, 0, 0, 2.2, 1.4, { wall: '#C8B284', h2: 2.8, pal: 'thatchDark' })],
    tukul: [K => roundH(K, 0, 0, 2.6, 1.9, { wall: '#D09A68', h2: 2.8 }), K => flat(K, 0, 0, 4, 3.6, 2.3, { wall: '#DCA270' })],
    long: [K => longHall(K, 0, 0, 7, 3.6, 1.9, '#A07C50', 'thatchDark', false), K => longHall(K, 0, 0, 5, 3.2, 1.8, '#8E6A42', 'thatch', false)],
    vault: [K => vault(K, 0, 0, 5, 3.4, 2.2, { wall: '#DC9268', pal: 'thatch' }), K => flat(K, 0, 0, 4.2, 3.6, 2.3, { wall: '#EBCB98', awn: '#D8772F' })],
  };
  const HOUSE_K = 0.078, _house = new Map();   // 米 → 地图单位
  function ready() { if (LP) return true; if (!SG.LP || !SG.LP.MeshBuilder || !SG.LP.MeshBuilder.prototype.leafCard) return false; LP = SG.LP; P = LP.Paint; H = P.hex; return true; }
  function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return (s & 0xffffff) / 16777216; }; }
  /** 村舍几何体（地图单位，缓存共用，勿释放）：style = HOUSES 的键，variant 0 / 1，far = 远景 */
  function house(style, variant, far) {
    if (!ready()) return null;
    const list = HOUSES[style] || HOUSES.han, v = (variant | 0) % list.length, key = style + '|' + v + '|' + (far ? 1 : 0);
    let g = _house.get(key);
    if (g) return g;
    const M = new LP.MeshBuilder(31 + v), Mp = new LP.MeshBuilder(5);
    M.jitter = 0.05; M.jitterAll = true; M.aoStrength = 0.28; M.aoHeight = 2.2; M.scale(HOUSE_K); Mp.scale(HOUSE_K);
    M.aoHeight = 2.2 * HOUSE_K;
    list[v]({ M, Mp, lamps: [], r: rng(77 + v * 13), lv: far ? 2 : 0, seed: 1 });
    g = M.toGeometry(); g.userData.sharedGeometry = true;
    _house.set(key, g);
    return g;
  }

  SG.RegionModels = { ready, city, regionKey, house, houseStyle, houseStyles: Object.keys(HOUSES), HOUSE_K, regions: REG };
})();
