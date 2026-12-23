'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 装备图标（SG.ItemArt；美术推广 · 装备，ITEMS §5.3）

   602 件装备每件一枚独立的 SVG 图标：平涂、墨线粗勾（#2b2622）、金属一道亮面；兵器按对角线摆放（柄在左下、刃在右上），
   甲胄 / 头盔 / 坐骑 / 宝物居中。画法是一个参数化图库：按 icon.shape 选剪影族（剑、刀、矛、戟、戈、钺、锤、鞭、弓、弩、盾、
   札甲 / 鳞甲 / 胸甲、胄、冠、马、驼、象、简牍、印、旗、鼓、琴、珍玩、药、护符、器械 …），变体名（'jian-jade'、'dao-wolf'、
   'spear-flame' …）拆成「基形 + 修饰」，未知的 shape 按 type、再按 slot 回落。颜色取 icon.colors（与三维模型一致），
   model.parts 画成小部件（环首、宝石、流苏、错金、铭文、虎首 / 龙首 / 狮首 / 鹰首、羽、蛇绕、毛皮、铃、火 / 电 / 水 / 汽光效
   用物品自己的 glow 色 …）；再按 id 的散列加一点随机（刃长刃宽、护手与剑首样式、缠柄道数、装饰位置、角度），保证没有两件相同。
   史诗 / 传说与名品（青龙偃月刀、方天画戟、七支刀 …）有专门的笔墨。

   品级光：图标沿剪影发出品级色的光（CSS drop-shadow），逐级加强——凡品只有一圈若有若无的灰边，良品淡绿，珍品清蓝，
   神品紫光缓缓呼吸，天宝金光呼吸并在身后有淡淡的光芒与星点；底板是深色漆面方块，内缘一道品级色细框，高品级加角饰。
   prefers-reduced-motion 时不呼吸、不旋转。SVG 内不用 id（同页上百枚图标不会撞 id）；样式只注入一次（<style id="sg-itemart-style">）。

   SG.ItemArt.icon(id, size?, opts?) → HTML 字符串 <span class="sg-ia r-品级">…</span>（size 缺省 44；opts：{ cls, title }）
   SG.ItemArt.svg(id) → 独立的 SVG 字符串（只有物品本身、64 × 64 视窗、按 id 缓存）
   SG.ItemArt.inner(id) → SVG 内部的图元串（缓存）      SG.ItemArt.url(id) → data:image/svg+xml 地址（画到 canvas 用）
   SG.ItemArt.family(id) → 用到的剪影族名（调试）      SG.ItemArt.clearCache()      SG.ItemArt.css → 样式文字
   SG.ItemArt.info(id) → { family, rarity, fit（自动收进画框的缩放）, error, bytes }（测试 / 调试）
   SG.ItemArt.RARITY → { 品级: 颜色 }
   纯字符串，Node 可载入（tests/item-art.js）；目视检查见 tests/item-icons.html。
   ========================================================================== */
(function () {
  const W = typeof window !== 'undefined' ? window : globalThis;
  const SG = (W.SG = W.SG || {});
  const INK = '#2b2622';
  const RARITY = { common: '#9aa3ad', uncommon: '#5fae6e', rare: '#4a8fdc', epic: '#a464d8', legendary: '#f0a52a' };
  const TIER = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 };

  // ------------------------------------------------------------------ 数与路径 --
  const f = v => { let r = Math.round(v * 10) / 10; if (r === 0) r = 0; return '' + r; };
  const pt = p => f(p[0]) + ' ' + f(p[1]);
  // 模板标签：数字一律保留一位小数
  const D = (s, ...v) => { let o = s[0]; for (let i = 0; i < v.length; i++) o += (typeof v[i] === 'number' ? f(v[i]) : v[i]) + s[i + 1]; return o; };
  const poly = (ps, open) => 'M' + ps.map(pt).join('L') + (open ? '' : 'Z');
  // Catmull-Rom → 三次贝塞尔（开口，经过全部点，从 ps[0] 起，不含 M）
  function cat(ps, k) {
    k = k == null ? 1 / 6 : k;
    let s = '';
    for (let i = 0; i < ps.length - 1; i++) {
      const p0 = ps[i - 1] || ps[i], p1 = ps[i], p2 = ps[i + 1], p3 = ps[i + 2] || p2;
      s += 'C' + f(p1[0] + (p2[0] - p0[0]) * k) + ' ' + f(p1[1] + (p2[1] - p0[1]) * k) + ' ' + f(p2[0] - (p3[0] - p1[0]) * k) + ' ' + f(p2[1] - (p3[1] - p1[1]) * k) + ' ' + pt(p2);
    }
    return s;
  }
  const sm = ps => 'M' + pt(ps[0]) + cat(ps);
  function smc(ps, k) {     // 闭合平滑曲线
    k = k == null ? 1 / 6 : k;
    const n = ps.length, e = [ps[n - 1]].concat(ps, [ps[0], ps[1]]);
    let s = 'M' + pt(ps[0]);
    for (let i = 1; i <= n; i++) {
      const p0 = e[i - 1], p1 = e[i], p2 = e[i + 1], p3 = e[i + 2];
      s += 'C' + f(p1[0] + (p2[0] - p0[0]) * k) + ' ' + f(p1[1] + (p2[1] - p0[1]) * k) + ' ' + f(p2[0] - (p3[0] - p1[0]) * k) + ' ' + f(p2[1] - (p3[1] - p1[1]) * k) + ' ' + pt(p2);
    }
    return s + 'Z';
  }
  // 中心线 + 宽度 → 闭合的带状轮廓（弓臂、象牙、蛇身、马腿、飘带 …）。w：数组或 s→宽 的函数；cap：'round' 圆头
  function band(ps, w, cap) {
    const n = ps.length, L = [], R = [];
    for (let i = 0; i < n; i++) {
      const a = ps[Math.max(0, i - 1)], b = ps[Math.min(n - 1, i + 1)], p = ps[i];
      let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      const h = (typeof w === 'function' ? w(n > 1 ? i / (n - 1) : 0) : Array.isArray(w) ? w[i] : w) / 2;
      L.push([p[0] - dy * h, p[1] + dx * h]); R.push([p[0] + dy * h, p[1] - dx * h]);
    }
    const he = (typeof w === 'function' ? w(1) : Array.isArray(w) ? w[n - 1] : w) / 2, hs = (typeof w === 'function' ? w(0) : Array.isArray(w) ? w[0] : w) / 2;
    R.reverse();
    return 'M' + pt(L[0]) + cat(L) + (cap === 'round' && he > .3 ? 'A' + f(he) + ' ' + f(he) + ' 0 0 0 ' + pt(R[0]) : 'L' + pt(R[0])) + cat(R) +
      (cap === 'round' && hs > .3 ? 'A' + f(hs) + ' ' + f(hs) + ' 0 0 0 ' + pt(L[0]) : '') + 'Z';
  }
  const mir = ps => ps.map(p => [-p[0], p[1]]);
  const lerp = (a, b, t) => a + (b - a) * t;

  // ------------------------------------------------------------------ 随机 --
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // ------------------------------------------------------------------ 颜色 --
  function rgb(h) { h = String(h || '#888').replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); const n = parseInt(h, 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  const hx = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  function mix(a, b, t) { const A = rgb(a), B = rgb(b); return '#' + hx(A[0] + (B[0] - A[0]) * t) + hx(A[1] + (B[1] - A[1]) * t) + hx(A[2] + (B[2] - A[2]) * t); }
  const tint = (c, t) => mix(c, '#fff6e6', t), shade = (c, t) => mix(c, '#1d1517', t);
  function lum(c) { const p = rgb(c); return (0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]) / 255; }
  function hsl(c) {
    const [r, g, b] = rgb(c).map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
    if (mx === mn) return [0, 0, l];
    const d = mx - mn, s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
    let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, s, l];
  }
  const isGold = c => { const [h, s, l] = hsl(c); return h >= 28 && h <= 56 && s > .38 && l > .42 && l < .82; };
  const isRed = c => { const [h, s, l] = hsl(c); return (h < 16 || h > 340) && s > .4 && l > .25 && l < .7; };
  const lift = (c, m) => { m = m || .2; const L = lum(c); return L >= m ? c : mix(c, '#7d7378', Math.min(.75, (m - L) / .35)); };

  // ------------------------------------------------------------------ 图元 --
  const NS = 'stroke="none"';
  const P = (d, fill, x) => '<path d="' + d + '" fill="' + fill + '"' + (x ? ' ' + x : '') + '/>';
  const HL = (d, fill, op) => P(d, fill, NS + (op ? ' opacity="' + op + '"' : ''));
  const LN = (d, c, w, x) => '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="' + f(w || 1.4) + '"' + (x ? ' ' + x : '') + '/>';
  const C = (x, y, r, fill, a) => '<circle cx="' + f(x) + '" cy="' + f(y) + '" r="' + f(r) + '" fill="' + fill + '"' + (a ? ' ' + a : '') + '/>';
  const E = (x, y, rx, ry, fill, a) => '<ellipse cx="' + f(x) + '" cy="' + f(y) + '" rx="' + f(rx) + '" ry="' + f(ry) + '" fill="' + fill + '"' + (a ? ' ' + a : '') + '/>';
  const R = (x, y, w, h, fill, rx, a) => '<rect x="' + f(x) + '" y="' + f(y) + '" width="' + f(w) + '" height="' + f(h) + '"' + (rx ? ' rx="' + f(rx) + '"' : '') + ' fill="' + fill + '"' + (a ? ' ' + a : '') + '/>';
  const G = (tr, body, a) => body ? '<g' + (tr ? ' transform="' + tr + '"' : '') + (a ? ' ' + a : '') + '>' + body + '</g>' : '';
  const SW = w => 'stroke-width="' + f(w) + '"';
  // 描边的粗线（墨线 + 色线）：细长的弯曲部件（弓弦以外的杆、股、绳）
  const OL = (d, col, w) => '<path d="' + d + '" fill="none" stroke-width="' + f(w + 2) + '"/>' + '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="' + f(w) + '"/>';
  const OP = o => 'opacity="' + f(o * 10) / 10 + '"';
  const T = (x, y, s, r) => 'translate(' + f(x) + ' ' + f(y) + ')' + (r ? ' rotate(' + f(r) + ')' : '') + (s && s !== 1 ? ' scale(' + (Math.round(s * 100) / 100) + ')' : '');
  const ring = (x, y, r, ri) => D`M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0ZM${x - ri} ${y}a${ri} ${ri} 0 1 1 ${2 * ri} 0a${ri} ${ri} 0 1 1 ${-2 * ri} 0Z`;
  const EO = 'fill-rule="evenodd"';

  // 材质
  const MAT = {
    steel: '#a9b4bd', bronze: '#c28a3e', gold: '#e2ae3e', iron: '#6c737b', dark: '#4a4e57', silver: '#ccd4da', jade: '#a6d6bb', stone: '#7f8c88',
    bone: '#e6dabd', wood: '#8a5a34', bamboo: '#c9b46a', lacquer: '#3d3236', red: '#b8402c', ivory: '#efe6d0', leather: '#7b4e2e', hemp: '#ddd2b4'
  };
  // 文字里的颜色词 → 颜色（马的毛色、杆、缨、绶、布）
  const COLWORD = [
    [/赤兔|朱红|朱漆|朱|赤|绛|红/, '#b8402c'], [/枣红|枣骝|骝/, '#8e3d22'], [/栗/, '#86492a'], [/金黄|金色|金/, '#d9a640'], [/黄/, '#d0aa52'],
    [/紫/, '#6a3d7e'], [/青骢|灰斑|灰/, '#8b9096'], [/青|苍/, '#4f7f86'], [/绿|翠/, '#4f9a6a'], [/蓝/, '#3a5aa8'], [/白|素|银/, '#ece6da'],
    [/黑|乌|墨|玄/, '#3a3438'], [/褐|棕|赭/, '#7b5232']
  ];
  function colorWord(s, dflt) { if (!s) return dflt; for (const [re, c] of COLWORD) if (re.test(s)) return c; return dflt; }
  const after = (kw, re) => { const m = kw.match(re); return m ? m[0] : ''; };

  // ------------------------------------------------------------------ 物品上下文 --
  const DATA = () => SG.ItemsData;
  let INDEX = null;
  function getItem(id) {
    if (SG.Items && typeof SG.Items.get === 'function') { try { const it = SG.Items.get(id); if (it) return it; } catch (e) { /* 回落到数据表 */ } }
    const Dd = DATA();
    if (!Dd || !Dd.items) return null;
    if (!INDEX || INDEX.n !== Dd.items.length) { INDEX = { n: Dd.items.length, m: Object.create(null) }; for (const it of Dd.items) INDEX.m[it.id] = it; }
    return INDEX.m[id] || null;
  }
  function metalOf(kw, name) {
    if (/青铜|铜(剑|矛|戈|钺|铍|殳|啄|铃)/.test(name + kw) || /铜/.test(name)) return 'bronze';
    if (/金(刀|戟|枪|象钩|头)|金刚/.test(name)) return 'gold';
    if (/石斧|青石|石镞|石砮|石片/.test(name + kw)) return 'stone';
    if (/鹿角|象牙矛|骨制/.test(name + kw)) return 'bone';
    if (/乌钢|墨黑|黑铁|乌兹/.test(name + kw)) return 'dark';
    if (/银/.test(name)) return 'silver';
    return 'steel';
  }
  function materials(it, kw) {
    const ic = (it.visual && it.visual.icon) || {}, mo = (it.visual && it.visual.model) || {};
    const cols = (ic.colors && ic.colors.length >= 3 ? ic.colors : ['#8e939c', '#c9a24e', '#5a5f68']).map(c => String(c).toLowerCase());
    const cu = DATA() && DATA().cultures && DATA().cultures[it.culture];
    const native = !!(cu && cu.palette && cu.palette.slice(0, 3).join(',').toLowerCase() === cols.join(','));
    const m = { cols, native };
    const gold = cols.find(isGold);
    const met = metalOf(kw, it.name);
    if (native) {
      m.bl = MAT[met];
      m.fit = met === 'bronze' ? MAT.bronze : gold || (/铁/.test(kw) ? MAT.iron : MAT.bronze);
      m.wrap = isGold(cols[0]) ? cols[2] : cols[0];
      m.acc = isGold(cols[2]) ? (isGold(cols[0]) ? cols[1] : cols[0]) : cols[2];
      m.cloth = cols[0];
    } else {
      m.bl = met !== 'steel' && met !== 'silver' ? MAT[met] : cols[0];
      m.fit = isGold(cols[1]) ? cols[1] : isGold(cols[2]) ? cols[2] : gold || MAT.bronze;
      m.acc = isRed(cols[2]) ? cols[2] : isRed(cols[1]) ? cols[1] : cols[2];
      m.wrap = cols[1] === m.fit ? (cols[2] === INK ? '#5a4a40' : cols[2]) : cols[1];
      m.cloth = cols[0];
    }
    m.main = cols[0]; m.second = cols[1]; m.third = cols[2];
    m.bl = lift(m.bl, .16); m.blH = tint(m.bl, .5); m.blS = shade(m.bl, .28);
    m.fitH = tint(m.fit, .45); m.fitS = shade(m.fit, .3);
    m.wrap = lift(m.wrap, .1); m.wrapS = shade(m.wrap, .35);
    // 杆：文字里的「黑杆 / 朱漆 / 竹 / 乌木 …」优先
    const sk = after(kw, /(黑漆|黑|朱漆|朱红|朱|红|乌木|竹|枣木|灰白木|白木|金色|金|藤|紫)[^、，。]{0,3}(杆|柄|干)/);
    m.shaft = sk ? (/竹|藤/.test(sk) ? MAT.bamboo : /乌木/.test(sk) ? '#4a3a32' : /枣木/.test(sk) ? '#7a4a2c' : /灰白|白木/.test(sk) ? '#c8bea8' : colorWord(sk, MAT.wood)) :
      (!native && !isGold(cols[1]) && cols[1] !== m.bl ? cols[1] : MAT.wood);
    if (m.shaft === '#3a3438') m.shaft = '#433a3e';
    m.shaft = lift(m.shaft, .2); m.shaftH = tint(m.shaft, .32); m.shaftS = shade(m.shaft, .3);
    const tk = after(kw, /(红|朱|赤|紫|白|黑|金|黄|青|绿|五色|彩)[^、，。]{0,2}(缨|穗|绦|流苏|绫|绸|缯|旄|绶|绳|带)/);
    m.tassel = tk ? (/五色|彩/.test(tk) ? '#c8382c' : colorWord(tk, '#c8382c')) : isRed(m.acc) ? m.acc : '#c03a2a';
    const g = ic.glow || (mo.glow && mo.glow.color) || null;
    m.glow = g; m.fx = g || RARITY[it.rarity] || '#f0d090'; m.fxH = tint(m.fx, .6);
    m.gem = /绿松|青金|蓝/.test(kw) ? '#3aa0c8' : /赤玉|红宝|玉髓|赤/.test(kw) ? '#d8383a' : /翠|勾玉|绿/.test(kw) ? '#3fae6a' : /白玉|玉/.test(kw) ? '#dff0e4' : /珍珠|珠/.test(kw) ? '#f4f0e6' :
      (isRed(m.acc) ? '#3aa0c8' : '#d8383a');
    return m;
  }
  // 外观描述去掉「类别：」开头与「用色 / 平涂」的通用尾巴，只留这件东西自己的样子
  function lookCore(l) {
    const seg = String(l || '').split(/[；;]/).map(x => x.trim()).filter(x => x && !/^用色|平涂|描光|光效/.test(x));
    if (seg.length > 1 && /^[^，、]{1,6}[：:]/.test(seg[0])) seg[0] = seg[0].replace(/^[^，、]{1,6}[：:]/, '');
    return seg.join('；');
  }
  function context(it) {
    const ic = (it.visual && it.visual.icon) || {}, mo = (it.visual && it.visual.model) || {};
    const kw = it.name + '|' + (ic.motif || '') + '|' + (mo.motif || '');
    const r = rng(hash(it.id) ^ 0x9e3779b9);
    const parts = new Set(mo.parts || []), used = new Set();
    const c = {
      it, id: it.id, kw, look: lookCore(it.visual && it.visual.look), shape: ic.shape || it.type, type: it.type, slot: it.slot, cult: it.culture,
      rar: it.rarity, tier: TIER[it.rarity] || 0, rc: RARITY[it.rarity] || RARITY.common, r,
      rr: (a, b) => a + (b - a) * r(), ri: n => Math.floor(r() * n), pick: a => a[Math.floor(r() * a.length)],
      has: p => parts.has(p) && !used.has(p), use: p => { const h = parts.has(p) && !used.has(p); used.add(p); return h; }, parts, used,
      k: re => re.test(kw),
    };
    c.m = materials(it, kw);
    return c;
  }

  // ------------------------------------------------------------------ 小部件（以 (x, y) 为中心，s 为缩放）--
  const EM = {};
  EM.gem = (x, y, r, col) => P(D`M${x} ${y - r}L${x + r} ${y}L${x} ${y + r}L${x - r} ${y}Z`, col, SW(1.3)) + HL(D`M${x} ${y - r + .7}L${x + r - .8} ${y}L${x} ${y}Z`, tint(col, .55));
  EM.pearl = (x, y, r, col) => C(x, y, r, col || '#f2eee4', SW(1.2)) + C(x - r * .35, y - r * .35, r * .32, '#fff', NS);
  // 流苏：系绳 + 结 + 穗（向 +y 垂下）
  EM.tassel = (x, y, len, col, sway) => {
    sway = sway || 0; const k = len / 12;
    return LN(D`M${x} ${y}Q${x + sway * .6} ${y + 3 * k} ${x + sway} ${y + 4.4 * k}`, INK, 1.6) +
      C(x + sway, y + 4.6 * k, 1.5 * k, col, SW(1.2)) +
      P(D`M${x + sway - 1 * k} ${y + 5.6 * k}L${x + sway - 2.8 * k} ${y + 12 * k}Q${x + sway} ${y + 13.2 * k} ${x + sway + 2.8 * k} ${y + 12 * k}L${x + sway + 1 * k} ${y + 5.6 * k}Z`, col, SW(1.3)) +
      LN(D`M${x + sway - .6 * k} ${y + 7 * k}L${x + sway - 1.3 * k} ${y + 11.6 * k}M${x + sway + .7 * k} ${y + 7 * k}L${x + sway + 1.2 * k} ${y + 11.6 * k}`, shade(col, .35), .9);
  };
  EM.bell = (x, y, s, col) => P(D`M${x - 2.2 * s} ${y + 3 * s}Q${x - 2.2 * s} ${y - 1.6 * s} ${x} ${y - 2 * s}Q${x + 2.2 * s} ${y - 1.6 * s} ${x + 2.2 * s} ${y + 3 * s}Z`, col || MAT.bronze, SW(1.2)) + C(x, y + 3.4 * s, .8 * s, INK, NS);
  EM.feather = (x, y, len, ang, col) => G(T(x, y, 1, ang), P(D`M0 0Q${-len * .24} ${-len * .45} 0 ${-len}Q${len * .24} ${-len * .45} 0 0Z`, col || '#efe8da', SW(1.2)) + LN(D`M0 -1L0 ${-len + 1.5}`, shade(col || '#efe8da', .4), .8));
  EM.star4 = (x, y, r, col) => P(D`M${x} ${y - r}Q${x + r * .18} ${y - r * .18} ${x + r} ${y}Q${x + r * .18} ${y + r * .18} ${x} ${y + r}Q${x - r * .18} ${y + r * .18} ${x - r} ${y}Q${x - r * .18} ${y - r * .18} ${x} ${y - r}Z`, col, NS);
  EM.sun = (x, y, r, col, rays) => {
    rays = rays || 12; let d = '';
    for (let i = 0; i < rays; i++) { const a = i / rays * Math.PI * 2, b = a + Math.PI / rays * .55, b2 = a - Math.PI / rays * .55; d += D`M${x + Math.cos(b2) * r * .95} ${y + Math.sin(b2) * r * .95}L${x + Math.cos(a) * r * 1.5} ${y + Math.sin(a) * r * 1.5}L${x + Math.cos(b) * r * .95} ${y + Math.sin(b) * r * .95}Z`; }
    return P(d, tint(col, .25), SW(1.2)) + C(x, y, r, col, SW(1.5)) + C(x - r * .3, y - r * .3, r * .38, tint(col, .55), NS);
  };
  EM.crescent = (x, y, r, col, rot) => G(T(x, y, 1, rot || 0), P(D`M${-r * .2} ${-r}A${r} ${r} 0 1 0 ${-r * .2} ${r}A${r * .78} ${r * .78} 0 1 1 ${-r * .2} ${-r}Z`, col, SW(1.4)));
  EM.cloud = (x, y, s, col, line) => G(T(x, y, s), P('M-6 2.5Q-8.5 2.5-8.5 0Q-8.5-3-5.5-3Q-5-6.5-1.5-6.5Q1.5-6.5 2.5-4Q6.5-5 7.5-1.5Q9 2.5 5.5 2.5Z', col, SW(1.4 / s)) +
    LN('M-3 0.5Q-3-2.2-0.6-2.2Q1.6-2.2 1.4-0.2', line || shade(col, .35), 1.1 / s));
  EM.curl = (x, y, s, col, w) => LN(D`M${x - 4 * s} ${y + 1.5 * s}Q${x - 4.5 * s} ${y - 3 * s} ${x} ${y - 3 * s}Q${x + 3.5 * s} ${y - 3 * s} ${x + 3 * s} ${y}Q${x + 2.5 * s} ${y + 2 * s} ${x + .5 * s} ${y + 1.4 * s}Q${x - .8 * s} ${y + .6 * s} ${x} ${y - .6 * s}`, col, w || 1.2);
  EM.spiral = (x, y, r, col, w) => LN(D`M${x} ${y}m${-r * .2} 0a${r * .2} ${r * .2} 0 1 1 ${r * .4} 0a${r * .45} ${r * .45} 0 1 1 ${-r * .9} 0a${r * .7} ${r * .7} 0 1 1 ${r * 1.4} 0a${r * .95} ${r * .95} 0 1 1 ${-r * 1.9} 0`, col, w || 1.2);
  EM.flame = (x, y, h, col, lean) => {
    lean = lean || 0; const w = h * .42;
    return P(D`M${x} ${y}Q${x - w} ${y} ${x - w * .9} ${y - h * .38}Q${x - w * .7} ${y - h * .66} ${x + lean * .6} ${y - h}Q${x - w * .05 + lean * .2} ${y - h * .6} ${x + w * .6} ${y - h * .52}Q${x + w * 1.05} ${y - h * .2} ${x + w * .7} ${y - h * .05}Q${x + w * .4} ${y} ${x} ${y}Z`, col, SW(1.3)) +
      HL(D`M${x - w * .1} ${y - h * .12}Q${x - w * .45} ${y - h * .18} ${x - w * .3} ${y - h * .45}Q${x - w * .15} ${y - h * .3} ${x + w * .2} ${y - h * .3}Q${x + w * .25} ${y - h * .1} ${x - w * .1} ${y - h * .12}Z`, tint(col, .65));
  };
  EM.bolt = (pts, col) => LN(poly(pts, true), col, 2.6, 'stroke-linejoin="miter"') + LN(poly(pts, true), '#ffffff', 1, OP(.9));
  EM.stupa = (x, y, s, col) => G(T(x, y, s), R(-4.5, 4, 9, 2.2, col, .4) + P('M-3.6 4Q-3.6-2.2 0-2.2Q3.6-2.2 3.6 4Z', col) + R(-1.8, -4.4, 3.6, 2.2, col, .3) +
    LN('M0-4.4L0-10M-2-6.4H2M-1.5-8.3H1.5', INK, 1.4) + C(0, -10.4, 1, col, SW(1)), SW(1.4 / s));
  EM.chain = (x1, y1, x2, y2, n, col) => {
    let s = ''; const a = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI;
    for (let i = 0; i < n; i++) { const t = (i + .5) / n, x = lerp(x1, x2, t), y = lerp(y1, y2, t); s += i % 2 ? G(T(x, y, 1, a), R(-2.4, -.9, 4.8, 1.8, col, .9, SW(1.1))) : G(T(x, y, 1, a), P(ring(0, 0, 2.6, 1.2).replace(/a2\.6 2\.6/g, 'a2.6 1.7').replace(/a1\.2 1\.2/g, 'a1.2 .5'), col, EO + ' ' + SW(1.1))); }
    return s;
  };
  // 铭文：几枚小字形（篆意的横竖笔）
  const GLYPHS = ['M-1.2-1.4h2.4M0-1.4v2.8M-1.2 1.4h2.4', 'M-1.2-1.4h2.4v2.8h-2.4zM-1.2 0h2.4', 'M-1.3-1.2h2.6M-.6-1.2l-.6 2.6M.6-1.2l.6 2.6', 'M0-1.6v3.2M-1.3-.4h2.6M-1 1.4l1-1 1 1', 'M-1.2-1.4l2.4 2.8M1.2-1.4l-2.4 2.8M-1.3 0h2.6', 'M-1.3-1.4h2.6M-1.3 0h2.6M-1.3 1.4h2.6M0-1.4v2.8'];
  EM.glyphRow = (x, y0, y1, n, col, r, w) => {
    let d = '';
    for (let i = 0; i < n; i++) {
      const y = lerp(y0, y1, (i + .5) / n), g = GLYPHS[Math.floor(r() * GLYPHS.length)];
      // 每个字形：第一个 M 用绝对坐标，其后的 M 也平移
      d += g.replace(/M(-?\d*\.?\d+)\s*(-?\d*\.?\d+)/g, (m0, a, b) => 'M' + f(x + +a) + ' ' + f(y + +b));
    }
    return LN(d, col, w || 1);
  };
  // 兽首（正面：tiger / lion / ox；侧面朝右：dragon / eagle / wolf / phoenix / snake / boar）
  EM.head = (kind, x, y, s, col, rot) => {
    col = col || MAT.gold; const dk = shade(col, .45), lt = tint(col, .5), sw = SW(1.5 / s);
    let b = '';
    switch (kind) {
      case 'tiger':
        b = C(-4, -4, 2.2, col) + C(4, -4, 2.2, col) + P(smc([[-5.6, -2.5], [0, -5], [5.6, -2.5], [5.4, 2.6], [0, 5.6], [-5.4, 2.6]]), col) +
          E(0, 2.6, 2.6, 1.8, lt, NS) + LN('M-1.4-3.6h2.8M-1.8-2.2h3.6M0-4.4v2.6M-5-0.4l1.6.4M5-0.4l-1.6.4', dk, 1 / s) +
          P('M-3.4-.6l1.8.4-1.8.6zM3.4-.6l-1.8.4 1.8.6z', INK, SW(.8 / s)) + P('M-.9 1.4h1.8L0 2.6z', INK, NS);
        break;
      case 'lion': {
        let mane = []; for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, rr = i % 2 ? 5 : 6.6; mane.push([Math.cos(a) * rr, Math.sin(a) * rr + .3]); }
        b = P(poly(mane), dk) + C(0, 0, 3.9, col) + E(0, 1.6, 2, 1.4, lt, NS) + P('M-2.4-1.2l1.4.5-1.4.5zM2.4-1.2l-1.4.5 1.4.5z', INK, NS) + P('M-.8.8h1.6L0 1.8z', INK, NS);
        break;
      }
      case 'ox':
        b = P('M-3.2-3Q-7-3.4-8-7.5Q-5.2-5.2-2.6-5.6ZM3.2-3Q7-3.4 8-7.5Q5.2-5.2 2.6-5.6Z', MAT.gold) + P(smc([[-4.4, -4.4], [4.4, -4.4], [3.8, 2.4], [2.4, 5.6], [-2.4, 5.6], [-3.8, 2.4]]), col) +
          E(0, 4.2, 2.8, 1.8, lt) + C(-1.1, 4.2, .5, INK, NS) + C(1.1, 4.2, .5, INK, NS) + C(-2, -.8, .9, '#e0402a', NS) + C(2, -.8, .9, '#e0402a', NS);
        break;
      case 'dragon':
        b = P('M-6 1.5Q-7-3.5-3.5-5Q-1-6.5 2-5.4L6.8-4.2Q7.6-2.6 6-2L2.6-1.6L6.2 0Q6.8 1.8 5 2.2L-.4 2.6Q-3 4.6-6 1.5Z', col) +
          P('M-3.6-4.8Q-6.4-8.6-9.6-8Q-7-6.6-6.4-3.6Z', lt, sw) + LN('M-5.6-1.6Q-8 .4-9.4 3M1.4 2.6Q-.6 5.2 .8 7.4', dk, 1.1 / s) + C(-1.2, -3.2, 1, '#fff2c0', SW(.9 / s)) + C(-1.1, -3.2, .4, INK, NS) +
          LN('M2.8-4.4L5-3.6', lt, .9 / s);
        break;
      case 'eagle':
        b = P('M-5.5 4.5Q-6.5-1.5-3-4.5Q0-6.4 3.4-4.6Q6.4-3 6.8-.6Q7-.2 6.4.6L4.6 1.8Q5.4.2 4.4-.2L2.4 1.4Q1 3.6-1.4 5.6Z', col) +
          P('M3.4-4.6Q6.4-3 6.8-.6Q7-.2 6.4.6L4.6 1.8Q5.4.2 4.4-.2Z', MAT.gold, sw) + C(1.4, -2.4, .95, '#fff2c0', SW(.8 / s)) + C(1.5, -2.4, .4, INK, NS) + LN('M-4 .4Q-2 0-.6 1.6M-4.2 2.8Q-2.4 2.4-1.6 4', dk, .9 / s);
        break;
      case 'wolf':
        b = P('M-5.5 4.5L-5-4.6L-2.6-8L-1.4-4.4L.6-4.6L1.4-8L3-4Q4.2-2.6 7.2-1.4Q7.8.4 6.4 1L2.6 1.6Q.8 4.4-1.8 5.4Z', col) +
          C(1.6, -2.2, .7, INK, NS) + LN('M-3.4-1.6L-1.2-.6M7 0L5 .4', dk, 1 / s) + P('M6.6-1.6l1 .4-.2 1z', INK, NS);
        break;
      case 'phoenix':
        b = P('M-4 5Q-5 -1-1.5-3.6Q1.6-5.2 4-3Q5.4-1.8 7.6-1.4L4.4.2Q3 2.4.6 2.8Q-1 4.6-1.8 6.4Z', col) +
          P('M-1.5-3.6Q-3-7.6-1-9.6Q-.4-7.2 1-6.6Q1.6-8.8 4-9.2Q2.6-6.4 2.6-4.4Z', '#e0503a', sw) + C(1.6, -1.8, .7, INK, NS) + P('M4.4 0Q5.6.6 7.4-.6L7.6-1.4Z', MAT.gold, sw);
        break;
      case 'snake':
        b = P('M-5 2Q-5.4-2.6-1.6-3.6Q3-4.4 6.2-1.4Q6.8 0 5.6 .8Q2 2.6-1.6 3.4Q-4.4 3.6-5 2Z', col) + C(2.2, -1.6, .8, '#fff2c0', SW(.8 / s)) + C(2.3, -1.6, .35, INK, NS) +
          LN('M6 .2L8.4.6L9.4-.4M8.4.6L9.2 1.6', '#d0302a', .9 / s);
        break;
      case 'boar':
        b = P('M-5 4Q-6.4-2-3.4-4.6L-2.6-7.6L-.6-4.8Q3-4.6 5.4-2Q7.6-.8 7.4 1.6L4 2.6Q1.4 5-1.6 5.6Z', col) + P('M4.6 1.4Q6.6.4 6.2-1.8Q5.4-.4 3.8.2Z', MAT.ivory, sw) + C(.8, -2, .7, INK, NS);
        break;
      default: b = C(0, 0, 4.5, col);
    }
    return G(T(x, y, s, rot), b, sw);
  };

  // ================================================================== 兵器部件（局部竖直坐标：刃尖朝 -y，柄朝 +y）==
  // 双刃（剑）：o = { tip, taper, waist, flare, bend }
  function bladeD(b, t, w, o, col) {
    o = o || {};
    const h = w / 2, tl = o.tip || w * 1.15, ts = t + tl, h1 = h * (o.taper || .9);
    const B = p => [p[0] + (o.bend || 0) * Math.pow((b - p[1]) / (b - t), 2), p[1]];
    let L = [[-h, b]];
    if (o.waist) L.push([-h * (1 - (1 - o.waist) * .6), b + (t - b) * .22], [-h * o.waist, b + (t - b) * .45], [-h * (1 - (1 - o.waist) * .4), b + (t - b) * .68]);
    if (o.flare) L.push([-h * o.flare, ts + (b - ts) * .1]);
    L.push([-h1, ts]);
    const Rr = mir(L).reverse();
    const out = poly(L.concat([[0, t]], Rr).map(B));
    const hl = poly(L.map(p => [p[0] + .95, p[1] + (p[1] === b ? -.7 : 0)]).concat([[-.5, t + 2.2], [-.5, b - .7]]).map(B));
    const rid = poly([[0, b - .6], [0, (b + t) / 2], [0, t + 2]].map(B), true);
    return P(out, col) + HL(hl, tint(col, .5)) + LN(rid, shade(col, .3), 1.1);
  }
  // 单刃（刀）：刀背在 -x，刃在 +x。o = { tip, bend, flare, backDrop, bevel }
  function bladeS(b, t, w, o, col) {
    o = o || {};
    const h = w / 2, len = b - t, sT = Math.max(.55, 1 - (o.tip || w * 1.6) / len), fl = o.flare || 0;
    const Y = s => b - len * s, bend = o.bend || 0;
    const back = s => -h + (o.backDrop || 0) * w * Math.pow(Math.max(0, (s - .82) / .18), 1.6);
    const eW = s => h * (1 + fl * s);
    const edge = s => s <= sT ? eW(s) : back(1) + (eW(sT) - back(1)) * Math.sqrt(Math.max(0, 1 - Math.pow((s - sT) / (1 - sT), 2)));
    const Bp = (x, s) => [x + bend * s * s, Y(s)];
    const bs = [0, .3, .6, .82, .92, 1], es = [1, .985, .95, (1 + sT) / 2, sT, sT * .55, 0];
    const Lp = bs.map(s => Bp(back(s), s)), Rp = es.map(s => Bp(edge(s), s));
    const out = (bend || o.backDrop ? sm(Lp) : 'M' + pt(Lp[0]) + 'L' + pt(Lp[Lp.length - 1])) + cat(Rp) + 'Z';
    const bw = o.bevel || Math.max(1.4, w * .3), hs = [0, sT * .55, sT, (1 + sT) / 2];
    const hl = poly(hs.map(s => Bp(edge(s) - (s > sT ? 1.6 : 1), s)).concat(hs.slice(0, 3).reverse().map(s => Bp(edge(s) - 1 - bw, s))));
    const sp = poly([0, .45, .86].map(s => Bp(back(s) + 1.3, s)), true);
    return P(out, col) + HL(hl, tint(col, .55)) + LN(sp, shade(col, .32), 1);
  }
  // 矛头之类的轮廓：hw(s) 半宽（s = 0 在銎口，s = 1 在锋尖），wave(s) 中线偏移
  function head(yb, yt, hw, ss, col, wave) {
    wave = wave || (() => 0);
    const Y = s => yb + (yt - yb) * s;
    const L = ss.map(s => [-hw(s) + wave(s), Y(s)]), Rr = ss.slice().reverse().map(s => [hw(s) + wave(s), Y(s)]);
    const out = 'M' + pt(L[0]) + cat(L) + cat(Rr) + 'Z';
    const hl = 'M' + pt([L[0][0] + .9, L[0][1] - .4]) + cat(ss.slice(0, -1).map(s => [-hw(s) + wave(s) + .95, Y(s)])) + 'L' + pt([wave(.93) - .3, Y(.93)]) + cat(ss.slice(0, -1).reverse().map(s => [wave(s) - .35, Y(s)])) + 'Z';
    const rid = sm([0, .35, .7, .95].map(s => [wave(s), Y(s)]));
    return P(out, col) + HL(hl, tint(col, .5)) + LN(rid, shade(col, .3), 1);
  }
  const leafHW = (W, belly) => s => W * (s < belly ? .42 + .58 * Math.pow(s / belly, .6) : Math.pow(1 - (s - belly) / (1 - belly), .85));
  // 护手
  function guard(c, kind, y, gw) {
    const F = c.m.fit, H = c.m.fitH, sw = SW(1.6);
    switch (kind) {
      case 'none': return '';
      case 'diamond': return P(D`M${-gw / 2} ${y}L0 ${y - 3}L${gw / 2} ${y}L0 ${y + 3}Z`, F, sw) + HL(D`M${-gw / 2 + 1.6} ${y - .2}L0 ${y - 2}L${gw / 2 - 1.6} ${y - .2}Z`, H);
      case 'oneword': return R(-gw * .62, y - 1.3, gw * 1.24, 2.6, F, 1.2, sw) + HL(D`M${-gw * .62 + 1} ${y - .7}h${gw * 1.24 - 2}v.8h${-(gw * 1.24 - 2)}z`, H);
      case 'disc': return E(0, y, gw / 2, 2.7, F, sw) + HL(D`M${-gw / 2 + 1.4} ${y - .4}Q0 ${y - 2.6} ${gw / 2 - 1.4} ${y - .4}Z`, H);
      case 'crescent': return P(D`M${-gw / 2} ${y - 3.6}Q0 ${y + 4.4} ${gw / 2} ${y - 3.6}Q${gw / 2 - 1} ${y + .6} 0 ${y + 1.2}Q${-gw / 2 + 1} ${y + .6} ${-gw / 2} ${y - 3.6}Z`, F, sw);
      case 'cloud': return R(-gw / 2 + 1.5, y - 1.5, gw - 3, 3, F, 1, sw) + C(-gw / 2 + 1.5, y, 2.2, F, sw) + C(gw / 2 - 1.5, y, 2.2, F, sw) + C(-gw / 2 + 1.5, y, .8, c.m.fitS, NS) + C(gw / 2 - 1.5, y, .8, c.m.fitS, NS);
      case 'roman': return E(0, y, gw / 2, 3.2, c.m.wrap === INK ? MAT.bone : MAT.bone, sw) + HL(D`M${-gw / 2 + 1.5} ${y - .6}Q0 ${y - 2.8} ${gw / 2 - 1.5} ${y - .6}Z`, '#fffaf0');
      case 'beast': return R(-gw / 2, y - 1.6, gw, 3.2, F, 1.2, sw) + P(D`M-3.6 ${y - 1}A3.6 3.6 0 0 1 3.6 ${y - 1}Z`, F, sw) + C(-1.2, y - 2.4, .55, INK, NS) + C(1.2, y - 2.4, .55, INK, NS);
      case 'wing': return P(D`M${-gw / 2} ${y + 1.6}L${-gw / 2 + 1.4} ${y - 2.4}L0 ${y - 1}L${gw / 2 - 1.4} ${y - 2.4}L${gw / 2} ${y + 1.6}Z`, F, sw);
      case 'tsuba': return E(0, y, gw / 2, 2.2, F, sw) + E(0, y - .5, gw / 2 - 1.6, .8, c.m.fitS, NS);
      default: return R(-gw / 2, y - 1.7, gw, 3.4, F, 1.2, sw) + HL(D`M${-gw / 2 + 1} ${y - 1}h${gw - 2}v1h${-(gw - 2)}z`, H);
    }
  }
  // 握柄：kind wrap（缠绳）、plain、bone（骨 / 象牙节）、rattan（藤编）、fur（毛皮）、wire（铁丝）、ribbed（罗马骨柄）
  function grip(c, y0, y1, w, kind, col) {
    col = col || c.m.wrap;
    const h = w / 2, L = y1 - y0;
    let s = '';
    if (kind === 'bone' || kind === 'ribbed') {
      const bc = MAT.bone;
      s += R(-h, y0, w, L, bc, 1.2, SW(1.6));
      let d = ''; for (let y = y0 + 2.8; y < y1 - 1; y += kind === 'ribbed' ? 2.4 : 3.6) d += D`M${-h + .5} ${y}h${w - 1}`;
      return s + LN(d, shade(bc, .35), 1) + HL(D`M${-h + .7} ${y0 + 1}h${w * .28}v${L - 2}h${-w * .28}z`, '#fffaf0', .8);
    }
    if (kind === 'fur') {
      let pts = []; const n = Math.max(3, Math.round(L / 3));
      for (let i = 0; i <= n; i++) { const y = y0 + L * i / n; pts.push([-h - (i % 2 ? 1.6 : .6), y]); }
      const rs = pts.map(p => [-p[0], p[1]]).reverse().map((p, i) => [p[0] + (i % 2 ? .5 : 0), p[1]]);
      return P(poly(pts.concat(rs)), '#b08a5a', SW(1.5)) + LN(D`M${-h + .8} ${y0 + 2}l1.2 2M${h - 1.6} ${y0 + L * .45}l1 2M${-h + 1} ${y0 + L * .7}l1.3 2`, '#6e4e2e', .9);
    }
    s += R(-h, y0, w, L, col, 1.2, SW(1.6));
    let d = '';
    if (kind === 'rattan') { for (let y = y0 + 1.2; y < y1 - 1; y += 2.2) d += D`M${-h + .4} ${y}l${w - .8} 1.6M${h - .4} ${y}l${-(w - .8)} 1.6`; return s + LN(d, shade(col, .4), .8); }
    if (kind === 'plain') return s + HL(D`M${-h + .7} ${y0 + 1}h${w * .28}v${L - 2}h${-w * .28}z`, tint(col, .3));
    const st = kind === 'wire' ? 1.5 : 2.5;
    for (let y = y0 + 1.6; y < y1 - .6; y += st) d += D`M${-h + .5} ${y + 1}L${h - .5} ${y - .6}`;
    return s + LN(d, kind === 'wire' ? '#5a6068' : shade(col, .4), kind === 'wire' ? .8 : 1.1);
  }
  // 柄首：返回 { svg, h }（y 为握柄末端）
  function pommel(c, kind, y, sz) {
    const F = c.m.fit, sw = SW(1.6);
    sz = sz || 1;
    switch (kind) {
      case 'ring': { const r = 4.6 * sz, cy = y + r - .8; return { svg: P(ring(0, cy, r, r * .55), F, EO + ' ' + sw) + HL(D`M${-r + 1} ${cy - .2}A${r - 1} ${r - 1} 0 0 1 ${-.4} ${cy - r + 1}L${-.3} ${cy - r * .55 - .6}A${r * .55 + .6} ${r * .55 + .6} 0 0 0 ${-r * .55 - .6} ${cy - .2}Z`, c.m.fitH), h: r * 2 - .8, cy, r }; }
      case 'trilobe': { const r = 4.8 * sz, cy = y + r - .8; return { svg: P(ring(0, cy, r, r * .62), F, EO + ' ' + sw) + C(0, cy - r * .1, r * .3, F, SW(1.2)) + C(-r * .32, cy + r * .28, r * .26, F, SW(1.2)) + C(r * .32, cy + r * .28, r * .26, F, SW(1.2)), h: r * 2 - .8, cy, r }; }
      case 'bigring': { const r = 5.6 * sz, cy = y + r - .8; return { svg: P(ring(0, cy, r, r * .6), F, EO + ' ' + sw) + C(0, cy + r * .78, 1.6, F, SW(1.2)), h: r * 2, cy, r }; }
      case 'disc': return { svg: R(-1.4, y - .2, 2.8, 1.6, F, 0, SW(1.2)) + E(0, y + 2.2, 4 * sz, 1.9 * sz, F, sw) + HL(D`M${-3 * sz} ${y + 1.6}Q0 ${y + .6} ${3 * sz} ${y + 1.6}Z`, c.m.fitH), h: 4 * sz, cy: y + 2.2 };
      case 'ball': { const r = 3 * sz; return { svg: C(0, y + r - .3, r, F, sw) + C(-r * .35, y + r * .65, r * .35, c.m.fitH, NS), h: r * 2, cy: y + r }; }
      case 'mushroom': return { svg: P(D`M${-4.4 * sz} ${y}L${4.4 * sz} ${y}Q${4.4 * sz} ${y + 4.6 * sz} 0 ${y + 4.6 * sz}Q${-4.4 * sz} ${y + 4.6 * sz} ${-4.4 * sz} ${y}Z`, F, sw) + HL(D`M${-3 * sz} ${y + 1}Q${-2.6 * sz} ${y + 3 * sz} -.4 ${y + 3.4 * sz}L-.4 ${y + 1}Z`, c.m.fitH), h: 4.6 * sz, cy: y + 2.5 };
      case 'well': return { svg: R(-3.4, y, 6.8, 4.6, F, .8, sw) + LN(D`M-3.4 ${y + 2.3}h6.8M-1.2 ${y}v4.6M1.2 ${y}v4.6`, c.m.fitS, 1), h: 4.6, cy: y + 2.3 };
      case 'spike': return { svg: P(D`M-.9 ${y + 2.6}L0 ${y + 7.4}L.9 ${y + 2.6}Z`, F, SW(1.2)) + E(0, y + 1.8, 4.4, 2, F, sw), h: 7.4, cy: y + 2 };
      case 'egg': return { svg: E(0, y + 3.4, 3, 3.8, MAT.gold, sw) + E(-1, y + 2.4, 1, 1.4, '#fff0b8', NS), h: 7.4, cy: y + 3.4 };
      case 'antenna': return { svg: P(D`M-1 ${y}L-5 ${y + 3}Q-6.4 ${y + 2} -5.6 ${y + .4}M1 ${y}L5 ${y + 3}Q6.4 ${y + 2} 5.6 ${y + .4}`, 'none', SW(2.6)) + LN(D`M-1 ${y}L-5 ${y + 3}Q-6.4 ${y + 2} -5.6 ${y + .4}M1 ${y}L5 ${y + 3}Q6.4 ${y + 2} 5.6 ${y + .4}`, F, 1.3) + C(0, y + 1.4, 1.6, F, SW(1.2)), h: 4, cy: y + 1.5 };
      case 'human': return { svg: C(0, y + 2.6, 2.6, F, sw) + C(-.9, y + 2.3, .4, INK, NS) + C(.9, y + 2.3, .4, INK, NS) + P(D`M-1.2 ${y}L-4.6 ${y - 3}M1.2 ${y}L4.6 ${y - 3}`, 'none', SW(2.2)), h: 5.4, cy: y + 2.6 };
      case 'wolf': return { svg: EM.head('wolf', 0, y + 4, .75, F, 90), h: 8, cy: y + 4 };
      case 'eagle': return { svg: EM.head('eagle', 0, y + 4, .72, F, 90), h: 8, cy: y + 4 };
      case 'pearl': return { svg: EM.pearl(0, y + 2.6, 2.7, '#f4efe2'), h: 5.4, cy: y + 2.6 };
      case 'gemknob': return { svg: R(-2, y, 4, 1.6, F, .5, SW(1.2)) + EM.gem(0, y + 4.2, 3, c.m.gem), h: 7.4, cy: y + 4 };
      default: return { svg: R(-2.6, y, 5.2, 3, F, 1, sw), h: 3, cy: y + 1.5 };
    }
  }
  // 杆、鐏、銎
  const shaft = (c, y0, y1, w, col) => { col = col || c.m.shaft; return R(-w / 2, y0, w, y1 - y0, col, w * .3, SW(1.7)) + HL(D`M${-w / 2 + .6} ${y0 + 1}h${w * .3}v${y1 - y0 - 2}h${-w * .3}z`, tint(col, .35)); };
  const butt = (c, y, w, len) => P(D`M${-w / 2 - .4} ${y}L${w / 2 + .4} ${y}L${w * .28} ${y + (len || 4)}L${-w * .28} ${y + (len || 4)}Z`, c.m.fit, SW(1.5));
  const socket = (c, y0, y1, w0, w1, col) => P(D`M${-w0 / 2} ${y0}L${w0 / 2} ${y0}L${w1 / 2} ${y1}L${-w1 / 2} ${y1}Z`, col || c.m.fit, SW(1.5)) + LN(D`M${-w0 / 2 + .3} ${y0 - 1.2}h${w0 - .6}`, shade(col || c.m.fit, .35), .9);
  const bands = (c, y0, y1, w, n, col) => { let s = ''; col = col || c.m.fit; for (let i = 0; i < n; i++) { const y = lerp(y0, y1, n > 1 ? i / (n - 1) : .5); s += R(-w / 2 - .5, y - 1, w + 1, 2, col, .5, SW(1.2)); } return s; };
  // 对角线摆放
  const diag = (c, body, s, ang) => G(T(32, 32, s || 1, ang == null ? c.ang : ang), body, s && s !== 1 ? SW(2 / s) : '');

  // ------------------------------------------------------------------ 光效（局部坐标，画在兵器后面）--
  // 区段：x 中线，y0 → y1（y1 在刃尖），w 半宽
  function auraLocal(c, y0, y1, hw) {
    const m = c.m; let back = '', front = '';
    const len = y0 - y1;
    if (c.use('flameFx')) {
      for (let i = 0; i < 4; i++) { const y = y0 - len * (.12 + i * .23), side = i % 2 ? 1 : -1; back += G(T(side * (hw + 1.2), y, 1, side * 62), EM.flame(0, 0, 7.5 - i * .6 + c.rr(0, 1.6), m.fx, side * .5)); }
    }
    if (c.use('lightningFx')) {
      const pts = []; for (let i = 0; i <= 6; i++) pts.push([(i % 2 ? 1 : -1) * (hw + 3.2 + c.rr(0, 1.5)), y0 - len * (.08 + i * .15)]);
      front += EM.bolt(pts.slice(0, 4), m.fx) + EM.bolt(pts.slice(3).map(p => [-p[0] * .9, p[1]]), m.fx);
    }
    if (c.use('waterFx')) {
      let d = ''; for (let i = 0; i < 2; i++) { const y = y0 - len * (.3 + i * .32); d += D`M${-hw - 5} ${y + 3}Q${-hw - 2} ${y - 3} 0 ${y}Q${hw + 2} ${y + 3} ${hw + 5} ${y - 3}`; }
      back += LN(d, m.fx, 2.6, OP(.85)) + LN(d, tint(m.fx, .6), 1, OP(.9)) + C(hw + 4, y1 + len * .2, 1.3, m.fx, NS) + C(-hw - 3.5, y1 + len * .45, 1, m.fx, NS);
    }
    if (c.use('steamFx')) for (let i = 0; i < 3; i++) back += C((i - 1) * 4.5, y1 + 3 - (i % 2) * 3, 3 - (i % 2) * .6, tint(m.fx, .5), SW(1.2) + ' ' + OP(.9));
    return { back, front };
  }

  // ================================================================== 刀剑 ==
  // 刀剑上的部件（锚点：b 刃根，t 刃尖，w 刃宽，gy 护手，g0 / g1 握柄，pe 柄尾，single 单刃）
  function bladeParts(c, A) {
    const m = c.m; let back = '', front = '';
    const L = A.b - A.t, x0 = A.single ? -A.w * .12 : 0;
    if (c.use('cloudPattern')) front += EM.curl(x0 + .2, A.b - L * .26, .5, shade(m.bl, .42), .9) + EM.curl(x0 - .3, A.b - L * .5, .42, shade(m.bl, .42), .9);
    if (c.use('spiralEtch')) front += EM.spiral(x0, A.b - L * .3, 2.2, shade(m.bl, .45), .9);
    if (c.use('goldInlay')) front += LN(D`M${x0} ${A.b - 1.5}Q${x0 + A.w * .25} ${A.b - L * .12} ${x0} ${A.b - L * .2}Q${x0 - A.w * .25} ${A.b - L * .28} ${x0} ${A.b - L * .36}`, MAT.gold, 1.1);
    if (c.use('inscription')) front += EM.glyphRow(x0, A.b - 3, A.b - L * .4, 3 + c.ri(2), c.parts.has('goldInlay') ? '#f2c25a' : shade(m.bl, .5), c.r, .95);
    if (c.use('waterFx') && !A.noFx) { front += LN(D`M${x0 - A.w * .3} ${A.b - L * .2}q1.4-2 0-4q-1.4-2 0-4q1.4-2 0-4`, tint(m.fx, .2), .9); c.parts.add('__wave'); }
    const hk = ['dragonHead', 'tigerHead', 'lionHead', 'phoenixCrest'].find(p => c.has(p));
    if (hk) { c.use(hk); front += EM.head({ dragonHead: 'dragon', tigerHead: 'tiger', lionHead: 'lion', phoenixCrest: 'phoenix' }[hk], 0, A.gy - 2.6, .62, m.fit, hk === 'dragonHead' || hk === 'phoenixCrest' ? -90 : 0); }
    if (c.use('crescent')) front += EM.crescent(0, A.gy, 4.2, m.fit, -90);
    if (c.use('gem')) front += EM.gem(0, A.gy, 2.3, m.gem);
    if (c.use('serpentCoil')) { const y = A.b - L * .12; front += P(band([[-A.w, y + 4], [A.w * .9, y], [-A.w * .9, y - 5], [A.w, y - 10], [0, y - 14]], s => 2.4 - s * 1.4), '#e9e4d6', SW(1.3)) + EM.head('snake', .5, y - 15.4, .45, '#e9e4d6', -90); }
    if (c.use('chain')) front += EM.chain(-A.w - 2, A.b - L * .18, A.w + 2, A.b - L * .34, 5, '#8a9098');
    if (c.use('tassel')) front += EM.tassel(0, A.pe - .6, 12, m.tassel, -2.4);
    if (c.use('bells')) front += LN(D`M0 ${A.pe}q-1 3 -2.6 4`, INK, 1.2) + EM.bell(-2.8, A.pe + 5.4, .9, MAT.bronze);
    if (c.use('feathers')) front += EM.feather(.5, A.pe, 9, 168, '#f0ece2');
    if (c.use('rings')) front += C(-3.6, A.pe + 1.4, 1.6, MAT.gold, SW(1.1)) + C(3.6, A.pe + 1.4, 1.6, MAT.gold, SW(1.1));
    if (c.use('sunDisk')) back += EM.sun(0, A.t + L * .2, 5, MAT.gold, 10);
    if (c.use('stupa')) front += EM.stupa(0, A.gy + 1, .5, MAT.gold);
    if (c.use('eagle')) front += EM.head('eagle', 0, A.gy - 2.6, .55, m.fit, -90);
    if (c.use('boneParts')) front += R(-A.w / 2 - .5, A.gy + 2, A.w + 1, 1.6, MAT.bone, .5, SW(1));
    const fx = auraLocal(c, A.b, A.t, A.w / 2);
    return { back: fx.back + back, front: front + fx.front };
  }
  const BLADE_CFG = {
    jian: { edge: 'd', len: [42, 49], w: [5.6, 6.8], guard: ['diamond', 'bar', 'diamond', 'oneword'], pommel: ['disc', 'disc', 'well', 'ball'], grip: [11, 13], wrap: 'wrap' },
    'jian-long': { len: [50, 54], w: [5, 5.6] }, 'jian-slim': { len: [48, 52], w: [4.2, 4.8], guard: ['bar'] }, 'jian-wide': { w: [8.2, 8.8], len: [42, 44] },
    'jian-bronze': { metal: 'bronze', waist: .8, guard: ['bar', 'oneword'], pommel: ['disc'] }, 'jian-black': { col: '#3c3f49', guard: ['bar'], pommel: ['disc'] },
    'jian-jade': { jade: true, pommel: ['disc'], guard: ['diamond'] }, 'jian-gem': { guard: ['cloud'], pommel: ['gemknob'] }, 'jian-pearl': { grip: [12, 13], wrap: 'pearl', pommel: ['pearl'] },
    'jian-egg': { pommel: ['egg'], guard: ['bar'] }, 'jian-fish': { guard: ['wing'], pommel: ['disc'] }, 'jian-dragon': { guard: ['beast'], pommel: ['ring'] },
    'jian-talisman': { guard: ['diamond'], pommel: ['disc'] }, 'jian-snake': { guard: ['bar'], pommel: ['disc'] }, 'sword-chain': { len: [46, 50], guard: ['bar'], pommel: ['ball'] },
    tsurugi: { len: [44, 48], w: [5.6, 6], guard: ['none'], pommel: ['ring'], wrap: 'hemp' }, dagger: { len: [26, 28], w: [5, 5.6], grip: [9, 10], guard: ['bar'], pommel: ['disc'] },
    'seven-branch': { len: [46, 50], w: [4.6, 5], guard: ['none'], pommel: ['plain'] },
    gladius: { len: [29, 32], w: [8, 8.8], tip: 11, taper: 1, guard: ['roman'], pommel: ['ball'], psz: 1.35, grip: [9, 10], wrap: 'ribbed' },
    spatha: { len: [45, 49], w: [6, 6.6], tip: 5, taper: .94, guard: ['bar'], gw: [9, 11], pommel: ['mushroom', 'ball'], grip: [12, 13], wrap: 'plain' },
    'sword-huge': { len: [50, 52], w: [8.4, 9], tip: 2.2, taper: 1, guard: ['bar'], gw: [15, 16], pommel: ['ball'], grip: [16, 17], wrap: 'wrap' },
    'spatha-gold': { guard: ['bar'], pommel: ['mushroom'], gold: true }, 'sword-planted': {},
    khanda: { len: [40, 44], w: [7, 7.8], tip: 4, taper: 1.25, flare: 1.22, guard: ['disc'], gw: [11, 13], pommel: ['spike'], grip: [10, 11], wrap: 'wrap' },
  };
  const SINGLE_CFG = {
    dao: { len: [44, 50], w: [5.2, 6.4], guard: ['none', 'bar', 'none', 'disc'], gw: [8, 10], pommel: ['ring'], grip: [11, 13] },
    'dao-short': { len: [30, 32], w: [5.6, 6], guard: ['bar'], pommel: ['ring'], grip: [9, 10] }, 'dao-broad': { w: [8.6, 9.2], flare: .22, guard: ['bar'], gw: [12, 13] },
    'dao-gold': { gold: true, guard: ['cloud'] }, 'dao-ring': { pommel: ['bigring'], guard: ['none'] }, 'dao-wolf': { pommel: ['wolf'], guard: ['bar'], bend: 2 },
    'dao-curved': { bend: 6, guard: ['bar'], pommel: ['ball'] }, 'curved-knife': { bend: 5, len: [40, 44], w: [6, 6.6], guard: ['bar'], pommel: ['gemknob'], gold: true },
    tachi: { len: [52, 55], w: [4.6, 5], guard: ['tsuba'], gw: [8, 9], pommel: ['ring'], grip: [12, 13] },
    bigblade: { len: [44, 47], w: [6.6, 7.4], grip: [18, 21], guard: ['bar'], gw: [10, 11], pommel: ['ring'] },
  };
  const span = (c, a, dflt) => a ? (Array.isArray(a) ? c.rr(a[0], a[1]) : a) : dflt;
  function bladeLocal(c, single, over) {
    const m = c.m, sh = (over && over.shape) || c.shape;
    const base = single ? SINGLE_CFG.dao : BLADE_CFG.jian;
    const fam = single ? SINGLE_CFG : BLADE_CFG;
    const famKey = /^gladius/.test(sh) ? 'gladius' : /^spatha|^sword-planted/.test(sh) ? 'spatha' : sh === 'khanda' ? 'khanda' : null;
    const cfg = Object.assign({}, base, famKey ? fam[famKey] : {}, fam[sh] || {}, over || {});
    // 文字里的样式
    let len = span(c, cfg.len, 46), w = span(c, cfg.w, 6);
    if (c.k(/短剑|匕首|一尺|短刀|服刀|短直刃/)) { len *= .68; w *= 1.05; }
    if (c.k(/长剑|长铗|刃长|刃身略长|长直刃|加长|刃长逾/)) len = Math.min(54, len * 1.08);
    if (c.k(/宽刃|宽直刃|厚背|刃略宽|阔/)) w *= 1.2;
    if (c.k(/细身|细形|细长/)) w *= .82;
    let gk = c.pick(cfg.guard), pk = c.pick(cfg.pommel), wrap = cfg.wrap || 'wrap';
    if (c.k(/一字/)) gk = 'oneword'; else if (c.k(/菱形/)) gk = 'diamond'; else if (c.k(/圆盘护手/)) gk = 'disc'; else if (c.k(/铜护手|护手/) && gk === 'none') gk = 'bar';
    if (c.k(/对兽/)) pk = 'antenna'; else if (c.k(/人形/)) { pk = 'human'; gk = 'wing'; } else if (c.k(/井栏|櫑具/)) pk = 'well'; else if (c.k(/圆盘剑首|圆剑首/)) pk = 'disc';
    else if (c.k(/三叶环首/)) pk = 'trilobe'; else if (c.k(/鹰首/)) pk = 'eagle'; else if (c.k(/狼头|狼首/)) pk = 'wolf'; else if (c.k(/球首/)) pk = 'ball';
    if (c.use('ringPommel') || c.k(/环首|环头|环形剑首|环刀/)) pk = /三叶/.test(c.kw) ? 'trilobe' : pk === 'bigring' ? 'bigring' : 'ring';
    if (c.use('boneParts') || c.k(/骨柄|象牙柄|牛角柄/)) wrap = c.k(/牛角/) ? 'plain' : 'bone';
    if (c.use('rattanWeave') || c.k(/缠藤/)) wrap = 'rattan';
    if (c.use('furWrap')) wrap = 'fur';
    if (c.k(/缠铁丝/)) wrap = 'wire';
    let col = cfg.col || m.bl, wcol = c.k(/牛角柄/) ? '#3a2e2a' : wrap === 'hemp' ? MAT.hemp : wrap === 'pearl' ? '#e8e2d2' : null;
    if (cfg.metal) col = MAT[cfg.metal];
    if (cfg.gold) { col = sh === 'dao-gold' ? MAT.gold : col; }
    const save = m.fit;
    if (cfg.jade) m.fit = MAT.jade;
    if (sh === 'spatha-gold' || (cfg.gold && sh !== 'dao-gold')) m.fit = MAT.gold;
    if (c.k(/金柄|柄包金|包金/)) m.fit = MAT.gold;
    if (c.k(/玉具|白玉饰/)) { m.fit = '#e6efe4'; }
    const gw = span(c, cfg.gw, Math.max(11, w * 2)), glen = span(c, cfg.grip, 12) * (len < 36 ? .9 : 1), gh = 3.2;
    const pomH = { ring: 8.4, trilobe: 8.8, bigring: 11, disc: 4, ball: 6, mushroom: 4.6, well: 4.6, spike: 7.4, egg: 7.4, antenna: 4, human: 5.4, wolf: 8, eagle: 8, pearl: 5.4, gemknob: 7.4 }[pk] || 3;
    const total = len + gh + glen + pomH * (cfg.psz || 1);
    const t = -total / 2 - .5, b = t + len, gy = b + gh / 2, g0 = b + gh * .7, g1 = g0 + glen;
    const pm = pommel(c, pk, g1 - .4, cfg.psz);
    const gp = grip(c, g0, g1, sh === 'bigblade' ? 4.6 : 4.2, wrap, wcol || undefined);
    const bo = { tip: cfg.tip, taper: cfg.taper, waist: cfg.waist || (c.k(/腰身|收窄/) ? .84 : 0), flare: cfg.flare, bend: (cfg.bend || 0) + (c.k(/略弯|弯刀|弯/) ? 3.5 : 0) };
    let bl = single ? bladeS(b, t, w, bo, col) : bladeD(b, t, w, bo, col);
    let extra = '';
    if (sh === 'seven-branch') {
      for (let i = 0; i < 6; i++) { const s = .22 + Math.floor(i / 2) * .2 + (i % 2) * .06, side = i % 2 ? 1 : -1, y = b - len * s, x = side * w / 2; extra += P(D`M${x} ${y}Q${x + side * 4.6} ${y - 1} ${x + side * 5.2} ${y - 7}Q${x + side * 2.6} ${y - 3.6} ${x - side * .2} ${y - 3.4}Z`, col, SW(1.5)); }
      extra += EM.glyphRow(0, b - 4, b - len * .7, 5, '#f2c25a', c.r, .9);
    }
    if (sh === 'dao-short') { let d = ''; const st = [[0, 0], [1.2, -3], [.3, -6.2], [-1, -9], [-.4, -12.4], [1.2, -14.8], [.4, -18]]; for (const p of st) d += C(p[0] - w * .1, b - 4 + p[1] * .9, .75, '#f2c25a', NS); extra += d; }
    if (sh === 'jian-talisman') extra += G(T(0, b - len * .45, 1, 4), R(-3.4, -5.5, 6.8, 11, '#e8c44a', .3, SW(1.2)) + LN('M-1.6-3.4h3.2M0-3.4v6M-1.4 0l1.4-1.2 1.4 1.2M-1.6 3h3.2', '#c0302a', .8));
    if (sh === 'jian-dragon') { let d = ''; for (let i = 0; i < 5; i++) { const y = b - 6 - i * 5; d += D`M-2 ${y}q2 -2.4 4 0`; } extra += LN(d, shade(col, .4), .9); }
    if (sh === 'jian-fish') extra += EM.head('snake', -4.6, gy - 1.6, .45, MAT.gold, 200) + EM.head('snake', 4.6, gy - 1.6, .45, MAT.gold, -20);
    if (sh === 'jian-gem') extra += EM.gem(-3.6, gy, 1.6, '#3aa0c8') + EM.gem(3.6, gy, 1.6, '#3fae6a');
    if (sh === 'jian-snake') { const y = b - len * .55; extra += P(band([[-12, y + 6], [-7, y + 1], [-2.5, y + 2]], [3.4, 3, 2.6]), '#efeae0', SW(1.4)) + P(band([[2.5, y - 1], [7, y - 3], [12, y - 9]], [2.6, 2.4, 1]), '#efeae0', SW(1.4)) + EM.head('snake', -14, y + 7.6, .5, '#efeae0', 150) + HL(D`M-2.6 ${y + 3.6}L2.6 ${y - 1.6}L2.6 ${y + .4}L-2.6 ${y + 5.6}Z`, '#d03a2a'); }
    const A = { b, t, w, gy, g0, g1, pe: g1 - .4 + pm.h, single, len };
    const pp = bladeParts(c, A);
    m.fit = save;
    const body = pp.back + pm.svg + gp + bl + extra + guard(c, gk, gy, gw) + pp.front;
    return { body, len: total, A };
  }
  function swordFam(c) {
    if (c.shape === 'sword-planted') return plantedSword(c);
    const o = bladeLocal(c, false);
    return diag(c, o.body, o.len < 50 ? Math.min(1.32, 66 / o.len) : o.len > 72 ? 72 / o.len : 1);
  }
  function daoFam(c) {
    const o = bladeLocal(c, true);
    return diag(c, o.body, o.len < 50 ? Math.min(1.32, 66 / o.len) : o.len > 72 ? 72 / o.len : 1);
  }
  // 战神之剑：插在土丘上的铁剑，周围一圈祭火
  function plantedSword(c) {
    const m = c.m;
    const o = bladeLocal(c, false, { len: [36, 36], w: [6.4, 6.4], guard: ['wing'], pommel: ['ring'] });
    let fl = ''; for (let i = 0; i < 5; i++) { const x = 12 + i * 10 + c.rr(-1, 1); fl += EM.flame(x, 55 - Math.abs(i - 2) * 1.2, 8 + (i % 2) * 3, m.fx, (i - 2) * .6); }
    const mound = P('M6 58Q14 46 32 45Q50 46 58 58Z', '#6e5440') + HL('M14 54Q20 49 30 48.5Q24 51 20 55Z', '#8e7258');
    return mound + G(T(32, 25, .8, 180), o.body) + fl;
  }

  // ================================================================== 长兵（矛、槊、戟、戈、叉、长刀、钺）==
  function poleParts(c, A) {
    // A: { yb 銎口, yt 锋尖, hw 头半宽, sw 杆宽, y1 杆尾 }
    const m = c.m; let back = '', front = '';
    const yb = A.yb;
    if (c.use('sunDisk')) back += EM.sun(0, A.yt + (yb - A.yt) * .45, 6.5, MAT.gold, 12);
    if (c.use('crescent')) back += EM.crescent(0, yb - 2, 6.5, m.fit, -90);
    if (c.use('cloudPattern')) front += EM.curl(0, yb - (yb - A.yt) * .3, .45, shade(m.bl, .45), .9);
    if (c.use('spiralEtch')) front += EM.spiral(0, yb - (yb - A.yt) * .3, 2, shade(m.bl, .45), .9);
    if (c.use('inscription')) front += EM.glyphRow(0, yb - 2.5, yb - (yb - A.yt) * .45, 3, c.parts.has('goldInlay') ? '#f2c25a' : shade(m.bl, .5), c.r, .9);
    if (c.use('goldInlay')) front += bands(c, yb + 3, yb + 7, A.sw, 2, MAT.gold) + LN(D`M0 ${yb - 1.5}l1.2 -2.5l-1.2 -2.5l1.2 -2.5`, MAT.gold, 1);
    if (c.use('rings')) front += bands(c, yb + 9, A.y1 - 10, A.sw, 3, MAT.gold);
    if (c.use('boneParts')) front += bands(c, yb + 6, yb + 11, A.sw, 2, MAT.bone);
    if (c.use('rattanWeave')) front += grip(c, yb + 16, yb + 26, A.sw + .6, 'rattan', MAT.bamboo);
    if (c.use('furWrap')) front += grip(c, yb + 4, yb + 11, A.sw + .4, 'fur');
    if (c.use('chain')) front += EM.chain(-4, yb + 6, 4, yb + 14, 4, '#8a9098');
    if (c.use('serpentCoil')) { const y = yb + 4; front += P(band([[0, y + 22], [-4.5, y + 17], [3.6, y + 11], [-3.6, y + 5], [0, y]], s => 1.6 + s * 1.2), '#5d8a5a', SW(1.3)) + EM.head('snake', 0, y - 1.8, .5, '#5d8a5a', -90); }
    const hk = ['dragonHead', 'tigerHead', 'lionHead', 'phoenixCrest', 'eagle'].find(p => c.has(p));
    if (hk) { c.use(hk); const k = { dragonHead: 'dragon', tigerHead: 'tiger', lionHead: 'lion', phoenixCrest: 'phoenix', eagle: 'eagle' }[hk]; front += EM.head(k, 0, yb + 2.4, .62, m.fit, k === 'tiger' || k === 'lion' ? 180 : 90); }
    if (c.use('gem')) front += EM.gem(0, yb + 1.6, 2.2, m.gem);
    if (c.use('tassel')) front += EM.tassel(.5, yb + 2, 13, m.tassel, 3);
    if (c.use('feathers')) front += EM.feather(1, yb + 2, 10, 150, '#2b2622') + EM.feather(1, yb + 2, 9, 175, '#efe8da');
    if (c.use('ribbons')) { const col = c.cult === 'kushan' ? '#d8b04a' : m.tassel; front += P(band([[1, yb + 2], [6, yb + 8], [3, yb + 14], [8, yb + 20]], [2.4, 3, 2.6, 1]), col, SW(1.2)) + P(band([[0, yb + 2], [-2, yb + 10], [2, yb + 16]], [2.2, 2.6, 1]), shade(col, .15), SW(1.2)); }
    if (c.use('bells')) front += LN(D`M1 ${yb + 1}q2 2 3 5M-1 ${yb + 1}q-2 2-3 5`, INK, 1) + EM.bell(4.2, yb + 8, .8) + EM.bell(-4.2, yb + 8, .8);
    if (c.use('stupa')) front += EM.stupa(0, yb + 4, .55, MAT.gold);
    const fx = auraLocal(c, yb, A.yt, A.hw);
    return { back: fx.back + back, front: front + fx.front };
  }
  function poleLocal(c, sh) {
    const m = c.m;
    sh = sh || c.shape;
    const yt = -36, y1 = 32;
    let sw = 3.7, head = '', H = 20, hw = 4, below = '', shaftCol = m.shaft, overShaft = '', scale = 1;
    const col = m.bl;
    switch (sh) {
      case 'lance': {
        H = c.rr(18, 21); hw = c.rr(2.7, 3.2); sw = 3.4;
        head = socket(c, yt + H + 5, yt + H, 3.6, 3, m.fit) + head_(yt + H, yt, leafHW(hw, .18), [0, .18, .6, 1], col) + LN(D`M${-hw * .5} ${yt + H - 1}L-.3 ${yt + 3}M${hw * .5} ${yt + H - 1}L.3 ${yt + 3}`, shade(col, .2), .7);
        H += 5; break;
      }
      case 'ji': case 'ji-mao': case 'ji-double': case 'trident-stupa': {
        const sH = c.rr(13, 16), sW = c.rr(2.6, 3.2), yb = yt + sH + 10;
        if (sh === 'ji-double') {
          for (const sd of [-1, 1]) head += P(D`M${sd * 1.6} ${yb - 9}Q${sd * 9} ${yb - 15} ${sd * 11} ${yb - 4}Q${sd * 9} ${yb - 6.6} ${sd * 7} ${yb - 4.4}Q${sd * 9.4} ${yb - 2} ${sd * 8} ${yb + 1.4}Q${sd * 4} ${yb - 2} ${sd * 1.6} ${yb - 2}Z`, col, SW(1.6)) + HL(D`M${sd * 2.8} ${yb - 8.6}Q${sd * 8} ${yb - 12.4} ${sd * 9.6} ${yb - 6}Q${sd * 6} ${yb - 9} ${sd * 2.8} ${yb - 6.4}Z`, tint(col, .5));
          head += head_(yb - 8, yt, leafHW(3.2, .25), [0, .25, .65, 1], col) + socket(c, yb + 2, yb - 9, 3.8, 3.2, m.fit);
          hw = 11; H = yb - yt;
        } else if (sh === 'trident-stupa') {
          head += P(D`M-1.6 ${yb - 6}Q-9 ${yb - 8} -9 ${yb - 20}Q-6.4 ${yb - 13} -2 ${yb - 12}ZM1.6 ${yb - 6}Q9 ${yb - 8} 9 ${yb - 20}Q6.4 ${yb - 13} 2 ${yb - 12}Z`, col, SW(1.5)) +
            P(D`M-2.6 ${yb - 6}Q-3.6 ${yb - 14} -1 ${yb - 18}Q-2 ${yb - 22} 0 ${yt}Q2 ${yb - 22} 1 ${yb - 18}Q3.6 ${yb - 14} 2.6 ${yb - 6}Z`, col, SW(1.6)) + HL(D`M-1.4 ${yb - 8}Q-2.2 ${yb - 14} -.3 ${yb - 18}L-.3 ${yb - 8}Z`, tint(col, .55)) +
            R(-3.6, yb - 6.4, 7.2, 3, m.fit, .8, SW(1.4)) + socket(c, yb + 2, yb - 3.4, 3.6, 3.4, m.fit);
          hw = 9; H = yb - yt;
        } else {
          // 卜字戟：直刺 + 一侧横枝（援），钩戟下弯，车戟双援
          head += head_(yb - 6, yt, leafHW(sW, .2), [0, .2, .65, 1], col);
          const hook = c.k(/钩|下弯/), dbl = c.k(/双援/), up = c.rr(-2.5, -.5);
          const branch = sd => P(D`M${sd * 1.4} ${yb - 7.6}L${sd * 12} ${yb - 9.4 + up}L${sd * (14.6 + (hook ? -1 : 0))} ${yb - 8.6 + up + (hook ? 3.2 : 0)}L${sd * 12} ${yb - 6.6 + up}L${sd * 1.4} ${yb - 3.6}Z`, col, SW(1.5)) + HL(D`M${sd * 2.4} ${yb - 7}L${sd * 12} ${yb - 8.6 + up}L${sd * 13.4} ${yb - 8.4 + up}L${sd * 2.4} ${yb - 5.6}Z`, tint(col, .5));
          head += branch(1) + (dbl || c.k(/双枝|两侧/) ? branch(-1) : '') + socket(c, yb + 2, yb - 7, 3.6, 3.2, m.fit);
          if (sh === 'ji-mao') below += EM.tassel(0, yb + 2, 16, '#e8e0d0', 2) + EM.tassel(1, yb + 2, 14, m.tassel, -3);
          if (c.k(/缯衣|罩/)) head += P(D`M-4 ${yb - 2}Q0 ${yb - 13} 4 ${yb - 2}Q0 ${yb + 1} -4 ${yb - 2}Z`, '#c0302a', SW(1.4));
          hw = 13; H = yb - yt;
        }
        break;
      }
      case 'trident': {
        const yb = yt + c.rr(17, 19);
        const prong = x => P(D`M${x - 1.3} ${yb - 4}L${x - 1.1} ${yt + 4 + Math.abs(x) * .3}L${x} ${yt + Math.abs(x) * .3}L${x + 1.1} ${yt + 4 + Math.abs(x) * .3}L${x + 1.3} ${yb - 4}Z`, col, SW(1.5));
        head += P(D`M-7.4 ${yb - 2}Q-7.4 ${yb - 6} -6 ${yb - 6}L6 ${yb - 6}Q7.4 ${yb - 6} 7.4 ${yb - 2}L5 ${yb}L-5 ${yb}Z`, col, SW(1.6)) + prong(-6.2) + prong(6.2) + prong(0);
        if (c.k(/三尖两刃/)) head = P(D`M-5 ${yb}Q-9 ${yb - 10} -6 ${yt + 6}L-3 ${yb - 9}ZM5 ${yb}Q9 ${yb - 10} 6 ${yt + 6}L3 ${yb - 9}Z`, col, SW(1.5)) + head_(yb - 2, yt, leafHW(3.4, .3), [0, .3, .7, 1], col) + R(-5.4, yb - 3, 10.8, 3.6, m.fit, 1, SW(1.4));
        head += socket(c, yb + 4, yb, 3.6, 3.2, m.fit);
        hw = 8; H = yb - yt + 4; break;
      }
      case 'glaive': case 'glaive-phoenix': case 'guandao': {
        const big = sh === 'guandao', yb = yt + (big ? 27 : c.rr(22, 25)), bw = big ? 13 : c.rr(7.5, 9.5);
        const out = big ? D`M-2.2 ${yb}L-2.6 ${yb - 13}L-6.4 ${yb - 15}L-3 ${yb - 17}Q-4 ${yt + 6} -1 ${yt}Q${bw} ${yt + 6} ${bw} ${yb - 14}Q${bw - 1} ${yb - 4} 2 ${yb}Z`
          : D`M-2 ${yb}L-2.2 ${yt + 8}L-4.6 ${yt + 6}L-2.4 ${yt + 3}Q-1 ${yt} 1 ${yt}Q${bw} ${yt + 5} ${bw * .9} ${yb - 9}Q${bw * .7} ${yb - 2} 2 ${yb}Z`;
        head += P(out, col, SW(1.7)) + HL(big ? D`M${bw - 1.2} ${yb - 14}Q${bw - 1.4} ${yt + 8} 0 ${yt + 2}Q${bw - 4} ${yt + 9} ${bw - 3.6} ${yb - 13}Q${bw - 4.4} ${yb - 6} 1.6 ${yb - 1.4}Q${bw - 2} ${yb - 5} ${bw - 1.2} ${yb - 14}Z`
          : D`M${bw * .9 - 1} ${yb - 9}Q${bw - 1.2} ${yt + 6} 1.2 ${yt + 1.6}Q${bw - 3.4} ${yt + 7} ${bw * .9 - 3} ${yb - 9}Q${bw * .7 - 2} ${yb - 3.6} 1.8 ${yb - 1.6}Q${bw * .7 - .6} ${yb - 3} ${bw * .9 - 1} ${yb - 9}Z`, tint(col, .55)) +
          LN(D`M-.6 ${yb - 2}L-.8 ${yt + 7}`, shade(col, .3), 1);
        if (big) head += C(3, yb - 12, 1.4, shade(col, .4), NS);
        if (sh === 'glaive-phoenix') head += EM.head('phoenix', 1, yt + 4, .55, '#e0503a', -60);
        head += R(-3.4, yb - .6, 6.8, 3.2, m.fit, .8, SW(1.5)) + socket(c, yb + 7, yb + 2.4, 3.4, 3.8, m.fit);
        hw = bw; H = yb - yt + 7; break;
      }
      case 'axe2h': case 'axe-yue': {
        const yb = yt + 27, boot = c.k(/靴形/), yue = sh === 'axe-yue' || c.k(/半月|宽刃|钺/); scale = .92;
        if (boot) head += P(D`M1.4 ${yb - 4}L1.4 ${yb - 16}L9 ${yb - 19}Q15 ${yb - 18} 16 ${yb - 11}Q12 ${yb - 12} 12 ${yb - 7}Q14 ${yb - 3} 11 ${yb}Z`, col, SW(1.6));
        else if (yue) head += P(D`M1.4 ${yb - 2}L1.4 ${yb - 18}L6 ${yb - 18}Q11 ${yb - 24} 15 ${yb - 24}Q19 ${yb - 10} 15 ${yb + 4}Q11 ${yb + 4} 6 ${yb - 2}Z`, col, SW(1.6)) + HL(D`M13.6 ${yb - 21.6}Q16.6 ${yb - 10} 13.6 ${yb + 1.4}L11.6 ${yb}Q14 ${yb - 10} 11.4 ${yb - 20.6}Z`, tint(col, .55));
        else head += P(D`M1.4 ${yb - 4}L1.4 ${yb - 15}L7 ${yb - 14}Q12 ${yb - 20} 15 ${yb - 18}Q17 ${yb - 9} 15 ${yb}Q12 ${yb + 2} 7 ${yb - 5}Z`, col, SW(1.6)) + HL(D`M13.6 ${yb - 16.4}Q15.4 ${yb - 9} 13.6 ${yb - 1.4}L11.8 ${yb - 2.6}Q13.4 ${yb - 9} 11.8 ${yb - 15}Z`, tint(col, .55));
        head += P(D`M-1.4 ${yb - 16}L-1.4 ${yb - 21}L0 ${yt + 4}L1.4 ${yb - 21}L1.4 ${yb - 16}Z`, col, SW(1.4)) + P(D`M-1.4 ${yb - 13}L-5 ${yb - 12}L-5 ${yb - 7}L-1.4 ${yb - 6}Z`, m.fit, SW(1.4));
        if (c.k(/饕餮|兽/)) head += C(8, yb - 9, 2.2, shade(col, .35), NS) + C(8, yb - 9, .8, tint(col, .4), NS);
        if (c.k(/蛇纹/)) head += EM.curl(9, yb - 9, .5, shade(col, .45), .9);
        hw = 12; H = yb - yt; sw = 3.8; break;
      }
      case 'ge': {
        const yb = yt + 24, by = yt + 9; scale = .95;
        head += P(D`M-8 ${by + 2}L-8 ${by - 2.6}L1.8 ${by - 3.4}Q11 ${by - 4} 20 ${by - .6}Q11 ${by + 3} 5 ${by + 4}L5 ${by + 15}L1.8 ${by + 16}L1.8 ${by + 2.6}Z`, col, SW(1.7)) +
          HL(D`M3 ${by - 2.2}Q11 ${by - 2.8} 17.6 ${by - .6}L3 ${by + .8}Z`, tint(col, .55)) + LN(D`M3.4 ${by + 6}v1.2M3.4 ${by + 9.4}v1.2M3.4 ${by + 12.8}v1.2`, INK, 1.4);
        head += R(-1.8, yt + 2, 3.6, 4, m.fit, 1, SW(1.4));
        if (c.k(/立鸟|鸟/)) head += EM.head('eagle', 0, yt + 1, .45, m.fit, 0);
        hw = 12; H = yb - yt; break;
      }
      case 'double-spear': {
        head = headLeaf(c, yt, 18, 3.4, .3, col);
        below = G('scale(1 -1)', socket(c, -yt - 18 + 4, -yt - 18 - 1, 3.6, 3, m.fit) + head_(-yt - 18 - 1, -yt + 1, leafHW(3.2, .3), [0, .3, .7, 1], col));
        H = 22; hw = 4; break;
      }
      default: {
        // 矛：柳叶 / 宽叶 / 细长 / 波浪蛇矛 / 铍（剑形）/ 削尖 / 鹿角
        let Hh = c.rr(17, 21), W = c.rr(3.8, 4.7), belly = c.rr(.24, .34), cc = col, wave = null;
        if (sh === 'spear-broad' || c.k(/宽叶|宽阔|宽刃|广形|大的/)) { W = c.rr(5.6, 6.2); belly = .34; }
        if (sh === 'spear-slim' || c.k(/细长|窄短|窄/)) { W = c.rr(2.9, 3.3); Hh = c.k(/窄短/) ? 14 : c.rr(20, 23); }
        if (sh === 'spear-leaf') { W = 5.4; belly = .45; Hh = 21; }
        if (sh === 'spear-flame') { W = 5; belly = .4; Hh = 22; }
        if (sh === 'spear-ivory' || c.k(/鹿角/)) cc = MAT.bone;
        if (sh === 'spear-tiger' || sh === 'spear-sun') cc = sh === 'spear-tiger' ? MAT.gold : cc;
        if (c.k(/短于常矛|短矛|短铁矛/)) Hh *= .85;
        if (sh === 'snake-spear' || c.k(/波浪/)) { Hh = 24; W = 2.9; belly = .2; wave = s => Math.sin(s * Math.PI * 3.2) * 1.9 * (1 - s * .5); }
        if (c.k(/铍|铩/)) { head = headPi(c, yt, c.k(/加长/) ? 22 : 18, cc); Hh = c.k(/加长/) ? 22 : 18; W = 3.4; }
        else if (c.k(/削尖/)) { head = P(D`M-1.6 ${yt + 12}L0 ${yt}L1.6 ${yt + 12}Z`, MAT.wood, SW(1.5)) + grip(c, yt + 12, yt + 20, 3.4, 'wrap', MAT.hemp); Hh = 12; W = 2; }
        else if (c.k(/双叉鹿角/)) { head = P(band([[0, yt + 18], [0, yt + 8], [-1, yt]], [3, 2.4, .6]), MAT.bone, SW(1.5)) + P(band([[0, yt + 12], [4, yt + 7], [5.4, yt + 2]], [2.2, 1.6, .5]), MAT.bone, SW(1.4)); Hh = 18; }
        else if (c.k(/鹿角/)) { head = P(band([[0, yt + 17], [.8, yt + 9], [-1.2, yt]], [3.4, 2.4, .5]), MAT.bone, SW(1.5)) + LN(D`M0 ${yt + 14}l.6-4`, shade(MAT.bone, .3), .9); Hh = 17; }
        else { head = headLeaf(c, yt, Hh, W, belly, cc, wave); if (sh === 'spear-flame') head += LN(D`M0 ${yt + Hh - 1}L0 ${yt + 3}`, '#fffbe8', 1.6); }
        if (c.k(/双铜人|铜人|悬缚两个/)) head += C(-W - 1.6, yt + Hh * .55, 1.3, MAT.bronze, SW(1)) + R(-W - 2.6, yt + Hh * .55 + 1, 2, 3, MAT.bronze, .4, SW(1)) + C(W + 1.6, yt + Hh * .55, 1.3, MAT.bronze, SW(1)) + R(W + .6, yt + Hh * .55 + 1, 2, 3, MAT.bronze, .4, SW(1));
        if (c.k(/盘蛇|蛇首/) && !c.parts.has('serpentCoil')) head += EM.head('snake', 0, yt + Hh + 3, .4, MAT.bronze, -90);
        H = Hh + 5; hw = W;
        if (sh === 'javelin' || c.type === 'throw') sw = 2.8;
      }
    }
    if (c.k(/杆尾系马尾|马尾/) && !c.parts.has('tassel')) below += P(band([[0, y1], [-2, y1 + 3], [-1, y1 + 4.5]], [2.6, 3, 1]), '#3a3034', SW(1.2));
    const yb = yt + H;
    if (c.k(/竹片层叠|积竹/)) overShaft += bands(c, yb + 6, y1 - 4, sw, 5, '#b8402c');
    const A = { yb, yt, hw, sw, y1 };
    const pp = poleParts(c, A);
    const body = pp.back + shaft(c, yb - 1, y1, sw, shaftCol) + overShaft + butt(c, y1 - .5, sw, c.k(/鐏/) ? 5 : 3.6) + head + below + pp.front;
    return { body, len: 72, A, scale };
  }
  const head_ = (yb, yt, hw, ss, col, wave) => head(yb, yt, hw, ss, col, wave);
  function headLeaf(c, yt, H, W, belly, col, wave) {
    const yb = yt + H;
    return socket(c, yb + 5, yb, 3.6, 2.8, c.m.fit) + head(yb + .3, yt, leafHW(W, belly), wave ? [0, .1, .2, .32, .44, .56, .68, .8, .9, 1] : [0, belly * .5, belly, (belly + 1) / 2, .86, 1], col, wave);
  }
  function headPi(c, yt, H, col) {
    const yb = yt + H, w = 5.4;
    return bladeD(yb, yt, w, { tip: 5 }, col) + R(-4.4, yb - .6, 8.8, 2.6, c.m.fit, .8, SW(1.5)) + socket(c, yb + 5, yb + 1.8, 3.4, 3.2, c.m.fit);
  }
  function poleFam(c) { const o = poleLocal(c); return diag(c, o.body, o.scale); }

  // ================================================================== 短兵与杂兵（斧、锤、殳、棒、鞭、手戟、象钩、杖、扇）==
  function shortLocal(c, sh) {
    const m = c.m; sh = sh || c.shape;
    let body = '', hy = -18, yEnd = 34, sw = 3.6, hw = 8, scale = 1, hcol = c.k(/金柄|金头|金/) && !c.k(/金环/) ? MAT.gold : m.shaft;
    const col = m.bl;
    switch (sh) {
      case 'axe1h': {
        hy = -26; sw = 3.8;
        const crescent = c.k(/新月/), sagaris = c.k(/尖啄|一刃一啄|镐/), narrow = c.k(/窄刃|窄/);
        const top = hy - 4, bot = hy + (narrow ? 12 : 16), ex = narrow ? 13 : crescent ? 17 : 16;
        let bl = crescent ? D`M1.8 ${top + 3}L7 ${top + 2}Q13 ${top - 6} ${ex} ${top - 7}Q${ex + 3} ${(top + bot) / 2} ${ex} ${bot + 7}Q13 ${bot + 6} 7 ${bot - 2}L1.8 ${bot - 3}Z`
          : D`M1.8 ${top + 2}L6 ${top + 1}Q11 ${top - 2} ${ex} ${top - 3}Q${ex + 2} ${(top + bot) / 2} ${ex} ${bot + 3}Q11 ${bot + 2} 6 ${bot - 1}L1.8 ${bot - 2}Z`;
        body += P(bl, col, SW(1.7)) + HL(crescent ? D`M${ex - 1.4} ${top - 5}Q${ex + 1.4} ${(top + bot) / 2} ${ex - 1.4} ${bot + 5}L${ex - 3.4} ${bot + 3}Q${ex - 1} ${(top + bot) / 2} ${ex - 3.4} ${top - 3}Z`
          : D`M${ex - 1.4} ${top - 1.6}Q${ex + .6} ${(top + bot) / 2} ${ex - 1.4} ${bot + 1.6}L${ex - 3.4} ${bot + .6}Q${ex - 1.6} ${(top + bot) / 2} ${ex - 3.4} ${top - .6}Z`, tint(col, .55));
        body += sagaris ? P(D`M-1.8 ${top + 3}L-11 ${hy + 4}L-1.8 ${bot - 4}Z`, col, SW(1.5)) : R(-5, top + 2, 4, bot - top - 4, m.fit, 1, SW(1.5));
        body += R(-2.6, top, 5.2, bot - top, m.fit, 1, SW(1.5)) + LN(D`M-2.6 ${top + 3}h5.2M-2.6 ${bot - 3}h5.2`, m.fitS, 1);
        if (c.k(/錾纹|刃錾/)) body += EM.curl(9, hy + 4, .45, shade(col, .45), .9);
        if (c.k(/束棒/)) { for (let i = -2; i <= 2; i++) body += R(-1.4 + i * 1.6, -14, 1.6, 46, '#b8865a', .6, SW(1)); body += bands(c, -6, 24, 8, 3, '#b8402c'); }
        hw = 12; break;
      }
      case 'mace': case 'ox-mace': case 'mace-lotus': case 'mace-spiked': {
        hy = -26; sw = 3.6;
        const melon = c.k(/瓜形/), flang = c.k(/多棱|刻棱|六棱/), spiked = sh === 'mace-spiked' || c.k(/蒺藜|兽牙|刺/), ball = c.k(/球形/);
        const r = sh === 'ox-mace' ? 8 : 7.6;
        if (sh === 'ox-mace') body += EM.head('ox', 0, hy - 1, 1.15, '#4e4a4e', 0) + EM.gem(0, hy - 4.2, 1.6, '#2c5ab0');
        else if (sh === 'mace-lotus') { body += P(D`M0 ${hy + 7}Q-9 ${hy + 2} -6 ${hy - 6}Q-3 ${hy - 4} -2 ${hy - 2}Q-2 ${hy - 9} 0 ${hy - 12}Q2 ${hy - 9} 2 ${hy - 2}Q3 ${hy - 4} 6 ${hy - 6}Q9 ${hy + 2} 0 ${hy + 7}Z`, '#d8dde2', SW(1.6)) + HL(D`M-1 ${hy + 4}Q-6 ${hy + 1} -5 ${hy - 4}Q-3 ${hy - 1} -1 ${hy}Z`, '#ffffff'); }
        else if (spiked) {
          let d = ''; for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, x = Math.cos(a), y = Math.sin(a); d += D`M${x * r * .7 - y * 1.5} ${hy + y * r * .7 + x * 1.5}L${x * (r + 4)} ${hy + y * (r + 4)}L${x * r * .7 + y * 1.5} ${hy + y * r * .7 - x * 1.5}Z`; }
          body += P(d, c.k(/兽牙|骨/) ? MAT.bone : '#8a9098', SW(1.3)) + C(0, hy, r, c.k(/硬木|木/) ? MAT.wood : '#5e646c', SW(1.7)) + C(-r * .35, hy - r * .35, r * .3, '#9aa4ae', NS);
        } else if (flang) {
          let ps = []; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, rr = i % 2 ? r * .62 : r + 1; ps.push([Math.cos(a) * rr * .85, hy + Math.sin(a) * rr]); }
          body += P(poly(ps), col, SW(1.6)) + HL(poly([[0, hy - r - .4], [-r * .7, hy - r * .4], [-r * .45, hy], [0, hy - r * .3]]), tint(col, .5));
        } else if (melon) {
          body += E(0, hy, r * .82, r, col, SW(1.7)) + LN(D`M0 ${hy - r}v${2 * r}M${-r * .45} ${hy - r * .85}Q${-r * .7} ${hy} ${-r * .45} ${hy + r * .85}M${r * .45} ${hy - r * .85}Q${r * .7} ${hy} ${r * .45} ${hy + r * .85}`, shade(col, .35), 1) + HL(D`M${-r * .6} ${hy - r * .4}Q${-r * .7} ${hy} ${-r * .55} ${hy + r * .4}L${-r * .3} ${hy}Z`, tint(col, .5));
        } else {
          const gc = c.k(/金头|金/) ? MAT.gold : col;
          body += C(0, hy, r, gc, SW(1.7)) + C(-r * .35, hy - r * .35, r * .32, tint(gc, .55), NS) + (ball ? '' : LN(D`M${-r} ${hy}h${2 * r}`, shade(gc, .3), 1));
        }
        body += R(-2.6, hy + r - 1, 5.2, 3, m.fit, 1, SW(1.4));
        if (c.k(/皮绳腕套/)) body += LN(D`M0 ${yEnd}q-6 3 -3 6q4 1 3-6`, '#7b4e2e', 1.6);
        hw = r; break;
      }
      case 'club': case 'hammer': {
        if (sh === 'hammer' || c.k(/锄/)) {
          hy = -24; yEnd = 30;
          if (c.k(/锄/)) { body += P(D`M-1.4 ${hy - 6}L13 ${hy - 4}L13 ${hy + 8}L9 ${hy + 9}L-1.4 ${hy + 1}Z`, MAT.iron, SW(1.6)) + HL(D`M11.4 ${hy - 2.6}L11.4 ${hy + 7}L9.6 ${hy + 7.4}L9.6 ${hy - 2.8}Z`, '#a8b0b8'); hw = 12; break; }
          body += R(-12, hy - 9, 24, 15, '#565a62', 1.4, SW(1.8)) + HL(D`M-10.6 ${hy - 7.6}h20.6v3h-20.6z`, '#8a9099') + LN(D`M-7 ${hy - 3}l2 3-2 3M-2 ${hy - 3}v6M3 ${hy - 3}l2 3 2-3`, '#b8c8d8', 1.1) +
            R(-12.6, hy + 5, 25.2, 2.6, '#3e4248', .6, SW(1.4));
          sw = 4.4; hw = 12;
          body += C(0, yEnd + 2.6, 2.4, 'none', SW(1.8));
          break;
        }
        const knob = !c.k(/八棱|铜套|无刃/), thick = c.k(/粗|大棒|多瘤/) || c.parts.has('lionHead');
        hy = -34; yEnd = 34;
        if (!knob) { body += R(-3, hy, 6, 60, MAT.bronze, 1.2, SW(1.7)) + LN(D`M-1 ${hy + 1}v58M1 ${hy + 1}v58`, shade(MAT.bronze, .3), .9) + HL(D`M-2.4 ${hy + 1}h1v58h-1z`, tint(MAT.bronze, .5)); sw = 3; hw = 3; break; }
        const wtop = thick ? 13 : 10, wb = 4.4, wd = c.k(/烧黑|硬化|火硬/) ? '#4a3a32' : c.cols && m.native ? MAT.wood : lift(m.main, .15);
        const L = [[-wb / 2, yEnd], [-wb / 2 - .4, 10], [-wtop * .36, hy + 14], [-wtop / 2, hy + 4], [-wtop * .3, hy]], Rr = mir(L).reverse();
        body += P('M' + pt(L[0]) + cat(L) + 'L' + pt(Rr[0]) + cat(Rr) + 'Z', wd, SW(1.8)) + HL(D`M${-wb / 2 + .7} ${yEnd - 1}L${-wb / 2 + .4} 10L${-wtop * .36 + 1} ${hy + 14}L${-wtop / 2 + 1.2} ${hy + 5}L${-wtop * .1} ${hy + 3}L-.2 ${hy + 16}L-.4 ${yEnd - 1}Z`, tint(wd, .28));
        let d = ''; const kn = thick ? 7 : 4;
        for (let i = 0; i < kn; i++) { const y = hy + 4 + i * (thick ? 4.4 : 6), sd = i % 2 ? 1 : -1, x = sd * (wtop / 2 - (i * .6)); d += C(x, y, thick ? 2 : 1.6, wd, SW(1.4)); }
        body = body.replace(/^/, '') + d;
        if (c.k(/缠皮|握处/)) body += grip(c, 18, yEnd - 2, 4.8, 'wrap', '#7b4e2e');
        sw = wb; hw = wtop / 2; break;
      }
      case 'bian': {
        hy = 10;
        body += grip(c, 13, 32, 4.4, 'wrap') + pommel(c, 'ball', 31.6, 1).svg;
        const seg = c.k(/竹节/), L = -35;
        body += P(D`M-2.6 ${hy}L-2 ${L + 2}Q0 ${L - 1} 2 ${L + 2}L2.6 ${hy}Z`, '#5e646c', SW(1.7)) + HL(D`M-1.8 ${hy - 1}L-1.3 ${L + 3}L-.4 ${L + 2}L-.6 ${hy - 1}Z`, '#a3acb5');
        let d = ''; for (let y = hy - 6; y > L + 4; y -= seg ? 6 : 8) d += seg ? E(0, y, 3.4, 1.4, '#6c737b', SW(1.3)) : '';
        if (!seg) body += LN(D`M0 ${hy - 1}L0 ${L + 3}`, '#3a3e44', .9);
        body += d + E(0, hy + 1.5, 6, 2.2, m.fit, SW(1.6));
        sw = 4.4; hw = 3; break;
      }
      case 'shortji': {
        hy = -22;
        body += head(hy + 6, -36, leafHW(2.8, .2), [0, .2, .65, 1], col);
        body += P(D`M1.4 ${hy + 4}L10 ${hy + 1}Q14 ${hy} 14 ${hy - 4}Q16 ${hy + 2} 11 ${hy + 5}L1.4 ${hy + 9}Z`, c.k(/鎏金/) ? MAT.gold : col, SW(1.5)) + socket(c, hy + 12, hy + 5, 3.8, 3.4, m.fit);
        if (c.k(/鲛皮|缠/)) body += grip(c, 12, 30, 4.4, 'wrap');
        hy += 10; yEnd = 32; sw = 3.6; hw = 12; scale = 1; break;
      }
      case 'ankusha': {
        hy = -24; hcol = MAT.gold === m.fit || c.k(/金/) ? MAT.gold : m.shaft;
        body += P(D`M-1.4 ${hy + 4}L-1.2 ${hy - 10}L0 ${hy - 14}L1.2 ${hy - 10}L1.4 ${hy + 4}Z`, col, SW(1.5)) +
          P(band([[0, hy + 2], [-6, hy - 1], [-8.6, hy + 5], [-6.4, hy + 9.6]], [3.2, 3, 2.4, .4]), col, SW(1.5)) + R(-2.6, hy + 2, 5.2, 4, m.fit, 1, SW(1.4));
        hw = 8; break;
      }
    }
    const A = { yb: hy + 4, yt: hy - hw, hw: hw, sw, y1: yEnd };
    const pp = poleParts(c, A);
    const sh0 = (sh === 'club' && !c.k(/锄/)) || sh === 'bian' ? '' : shaft(c, hy, yEnd, sw, hcol) + (c.k(/铁柄/) ? '' : butt(c, yEnd - .5, sw, 2.6));
    return { body: pp.back + sh0 + body + pp.front, len: yEnd - hy + hw * 2, scale };
  }
  function shortFam(c) { const o = shortLocal(c); return diag(c, o.body, o.scale); }
  function staffFam(c) {
    const m = c.m, sh = c.shape;
    let top = '', y0 = -26;
    const bam = c.k(/竹/);
    const col = bam ? MAT.bamboo : sh === 'staff-jie' || sh === 'staff-coins' ? m.shaft : MAT.wood;
    let body = shaft(c, y0, 35, 3, col);
    if (bam) { let d = ''; for (let y = y0 + 6; y < 34; y += 7) d += D`M-1.8 ${y}h3.6`; body += LN(d, shade(col, .4), 1.2); }
    if (sh === 'staff-jie' || c.k(/旄|牦尾/)) { for (let i = 0; i < 3; i++) top += EM.tassel(0, y0 - 10 + i * 7, 13 - i, i === 1 ? '#efe6d6' : m.tassel === '#c03a2a' && sh === 'staff-jie' ? '#7a3a8a' : m.tassel, 0); top += C(0, y0 - 11, 2, m.fit, SW(1.3)); }
    else if (sh === 'staff-coins') { top += C(0, y0 - 2, 2.2, m.fit, SW(1.3)); for (let i = 0; i < 7; i++) { const x = (i % 2 ? 3.8 : -3.8), y = y0 + 2 + i * 4.2; top += LN(D`M0 ${y - 2}L${x} ${y}`, INK, .9) + P(ring(x, y + 1.6, 2, .8).replace(/a\.8 \.8/g, 'a.8 .8'), MAT.bronze, EO + ' ' + SW(1)); } }
    else if (c.k(/鸠/)) top += EM.head('eagle', 0, y0 - 6, .9, MAT.bronze, 0) + P(D`M-5 ${y0 - 2}Q0 ${y0 + 2} 7 ${y0 - 4}L5 ${y0 - 1}Q0 ${y0 + 4} -4 ${y0}Z`, MAT.bronze, SW(1.4));
    else if (c.k(/符/)) top += C(0, y0 - 2, 2.4, m.fit, SW(1.3)) + G(T(3, y0 + 4, 1, -6), R(-2, 0, 4, 9, '#e8c44a', .3, SW(1.1)) + LN('M-.9 2h1.8M0 2v5M-.9 5h1.8', '#c0302a', .7));
    else top += C(0, y0 - 2, 3, m.fit, SW(1.4));
    const pp = poleParts(c, { yb: y0 + 2, yt: y0 - 12, hw: 4, sw: 3, y1: 35 });
    return diag(c, pp.back + body + top + pp.front);
  }
  function fanFam(c) {
    const m = c.m, dust = c.k(/麈尾|拂尘|鹿尾/);
    let s = '';
    // 扇面：一片片羽毛扇成团扇形
    const cx = 0, cy = -10, n = 9;
    if (dust) {
      s += P(D`M-1.5 4Q-10 -6 -9 -22Q-4 -34 0 -36Q4 -34 9 -22Q10 -6 1.5 4Z`, '#d8ccb4', SW(1.7)) + LN(D`M-4 -2Q-6 -16 -4 -28M0 0V-32M4 -2Q6 -16 4 -28`, '#a89878', 1);
    } else {
      for (let i = 0; i < n; i++) {
        const a = -70 + i * (140 / (n - 1)), col = i % 2 ? '#f4efe4' : '#e2dccd';
        s += G(T(cx, cy + 12, 1, a), P('M0 0Q-5.2-11 0-26Q5.2-11 0 0Z', col, SW(1.4)) + LN('M0-2V-23', '#b8ae98', .8));
      }
      if (c.k(/墨羽|黑羽/)) s += G(T(cx, cy + 12, 1, 0), P('M0-14Q-3.4-19 0-26Q3.4-19 0-14Z', '#3a3034', NS));
      s += C(cx, cy + 12, 3.4, m.fit, SW(1.5));
    }
    s += grip(c, 3, 30, 3.8, c.k(/竹/) ? 'plain' : 'wrap', c.k(/竹/) ? MAT.bamboo : c.k(/玉柄|嵌玉/) ? '#cfe6d6' : m.wrap) + C(0, 31, 2, m.fit, SW(1.3));
    if (c.use('gem')) s += EM.gem(0, 4.6, 2, m.gem);
    if (c.use('feathers')) { /* 羽扇本身 */ }
    return diag(c, s, 1.05, c.ang - 20);
  }
  function vajraFam(c) {
    const m = c.m, g = m.main, gh = tint(g, .5);
    let s = '', fx = '';
    s += R(-3.2, -7, 6.4, 14, '#c0302a', 1.4, SW(1.7)) + LN('M-3.2-3.6h6.4M-3.2 0h6.4M-3.2 3.6h6.4', '#7a1a14', 1);
    for (const sd of [-1, 1]) {
      const y0 = sd * 7, tip = y0 + sd * 23.5;
      s += E(0, y0 + sd * 1.6, 5.8, 2.4, g, SW(1.6));
      for (const k of [-1, 1]) s += OL(D`M${k * 3.2} ${y0 + sd * 7}C${k * 11} ${y0 + sd * 10} ${k * 10} ${y0 + sd * 19} ${k * .8} ${tip - sd * 1.4}`, g, 2.2) + OL(D`M${k * 1.6} ${y0 + sd * 8}C${k * 6} ${y0 + sd * 12} ${k * 5} ${y0 + sd * 18} ${k * .6} ${tip - sd * 2}`, gh, 1.6);
      s += P(D`M-4.8 ${y0 + sd * 2.6}Q-6.4 ${y0 + sd * 7.6} 0 ${y0 + sd * 9.4}Q6.4 ${y0 + sd * 7.6} 4.8 ${y0 + sd * 2.6}Z`, g, SW(1.6)) + LN(D`M-2.4 ${y0 + sd * 3}Q-2.6 ${y0 + sd * 7} 0 ${y0 + sd * 8.4}Q2.6 ${y0 + sd * 7} 2.4 ${y0 + sd * 3}`, shade(g, .35), 1);
      s += P(D`M-1.5 ${y0 + sd * 9}L0 ${tip + sd * 1.6}L1.5 ${y0 + sd * 9}Z`, gh, SW(1.4)) + C(0, tip + sd * 1.4, 1.5, '#fffbe6', SW(1));
      s += C(-2.6, y0 + sd * 5.4, 1.1, m.second, SW(.9)) + C(2.6, y0 + sd * 5.4, 1.1, m.second, SW(.9));
      if (c.has('lightningFx')) for (const k of [-1, 0, 1]) { const a = (sd < 0 ? -90 : 90) + k * 42, r0 = 2.6, r1 = 6; const ar = a * Math.PI / 180; fx += EM.bolt([[Math.cos(ar) * r0, tip + Math.sin(ar) * r0], [Math.cos(ar + .4) * (r0 + r1) * .55, tip + Math.sin(ar + .4) * (r0 + r1) * .55], [Math.cos(ar) * (r0 + r1), tip + Math.sin(ar) * (r0 + r1)]], m.fx); }
    }
    c.use('lightningFx');
    return G(T(32, 32, .95, 30 + c.rr(-3, 3)), s + fx);
  }


  // ================================================================== 双兵、暗器 ==
  function twinFam(c) {
    const sh = c.shape, m = c.m;
    const kind = /ji/.test(sh) ? 'ji' : /dao/.test(sh) ? 'dao' : 'jian';
    const yy = sh === 'twin-swords-yinyang';
    const one = second => {
      const save = m.bl;
      if (yy) m.bl = second ? '#d9dee3' : MAT.gold;
      const o = kind === 'ji' ? shortLocal(c, 'shortji') : bladeLocal(c, kind === 'dao', { shape: kind === 'dao' ? 'dao' : 'jian', len: [38, 42], w: [5.4, 5.8] });
      m.bl = save;
      return o.body;
    };
    const a = one(false), b = one(true), s = .84 + c.rr(-.02, .02);
    const sh2 = kind === 'ji' ? 4 : 7;
    return G(T(32, 31, s, -43 + c.rr(-2, 2)) + ' scale(-1 1) translate(0 ' + sh2 + ')', b, SW(2 / s)) + G(T(32, 31, s, 43 + c.rr(-2, 2)) + ' translate(0 ' + sh2 + ')', a, SW(2 / s)) +
      (c.k(/红绦|相系|红巾/) ? EM.tassel(12, 51, 9, '#c0302a', -1) + EM.tassel(52, 51, 9, '#c0302a', 1) : '');
  }
  function throwFam(c) {
    const m = c.m, sh = c.shape;
    if (sh === 'throwing-knives') {
      let s = ''; for (let i = 0; i < 5; i++) { const a = -40 + i * 20; s += G(T(32, 50, .9, a), R(-1.6, -8, 3.2, 8, m.wrap, .8, SW(1.4)) + C(0, 1.4, 2, m.fit, SW(1.3)) + bladeD(-8, -36, 5.2, { tip: 7 }, m.bl) + R(-3.4, -9.4, 6.8, 2.2, m.fit, .6, SW(1.3))); }
      const fx = c.use('flameFx') ? EM.flame(32, 18, 9, m.fx) : '';
      if (c.use('ribbons')) s += P(band([[32, 52], [24, 57], [16, 54], [9, 58]], [2.6, 2.8, 2.2, .6]), '#d0302a', SW(1.2));
      return fx + s;
    }
    if (sh === 'clay-pots') {
      const pot = (x, y, s2) => G(T(x, y, s2), P('M-6 -6Q-10 0-7 6Q0 10 7 6Q10 0 6-6Z', '#a8643a', SW(1.7)) + R(-4, -9, 8, 3.2, '#8a4e2a', 1, SW(1.5)) + LN('M-7.6 0Q0 3 7.6 0', '#5a3018', 1) + HL('M-5-4Q-8 0-5.6 4L-4 3Q-6 0-3.6-3.6Z', '#cf8a5a'));
      let bugs = ''; for (let i = 0; i < 6; i++) { const x = 22 + c.rr(0, 22), y = 8 + c.rr(0, 14); bugs += E(x, y, 1.6, 1, INK, NS) + LN(D`M${x - 1.6} ${y - 1.4}l-1.2-1.2M${x + 1.6} ${y - 1.4}l1.2-1.2`, INK, .7); }
      return pot(24, 42, 1.25) + pot(42, 46, 1) + bugs;
    }
    if (sh === 'lasso') {
      return LN('M14 52Q8 40 16 30Q24 22 34 26', '#c8a46a', 3.2) + LN('M14 52Q8 40 16 30Q24 22 34 26', '#8a6a3a', 1, 'stroke-dasharray="2 2"') +
        E(40, 22, 14, 9, 'none', SW(4.2) + ' transform="rotate(-18 40 22)"').replace('fill="none"', 'fill="none" stroke="#2b2622"') + E(40, 22, 14, 9, 'none', 'stroke="#c8a46a" stroke-width="2.4" transform="rotate(-18 40 22)"') +
        P('M8 58Q4 50 12 48Q20 50 16 58Z', '#c8a46a', SW(1.5)) + LN('M8 54q4-2 8 0', '#8a6a3a', 1);
    }
    // javelin：投石索 / 弹弓 / 一束投枪
    if (c.k(/投石索|投石|皮兜/)) {
      let s = LN('M14 12Q20 26 27 38M50 12Q44 26 37 38', INK, 2.8) + LN('M14 12Q20 26 27 38M50 12Q44 26 37 38', '#c8a46a', 1.4) + P('M25 36Q32 46 39 36Q35 42 32 42Q29 42 25 36Z', '#8a5a34', SW(1.6));
      s += C(32, 39, 3, '#9aa0a0', SW(1.4)) + C(13, 11, 2, '#c8a46a', SW(1.2));
      for (let i = 0; i < 3; i++) s += C(16 + i * 7 + c.rr(-1, 1), 54 - (i % 2) * 2, 2.8, c.k(/铅/) ? '#7c8088' : '#a8aaa4', SW(1.4));
      return s;
    }
    if (c.k(/弹弓|泥丸/)) {
      const bow = bowLocal(c, 'bow', true);
      let s = G(T(30, 30, .86, -45), bow);
      s += E(48, 50, 7, 5.4, '#8a5a34', SW(1.6)) + C(45, 47, 1.8, '#a8643a', SW(1)) + C(49, 46, 1.8, '#a8643a', SW(1)) + C(52, 49, 1.8, '#a8643a', SW(1));
      return s;
    }
    const n = c.k(/两支/) ? 2 : c.k(/一捆|一束|捆/) ? 4 : c.k(/三支|标枪/) ? 3 : 3, pil = c.k(/铁颈|全铁/);
    let s = '';
    for (let i = 0; i < n; i++) {
      const a = (i - (n - 1) / 2) * 9;
      const hd = pil ? R(-.8, -36, 1.6, 16, '#7c838b', .4, SW(1.2)) + P('M-2-34L0-39L2-34Z', m.bl, SW(1.2)) : head(-28, -38, leafHW(2.2, .3), [0, .3, .7, 1], c.k(/竹|骨|石/) ? MAT.stone : m.bl);
      s += G(T(0, 26, 1, a), shaft(c, -28 - (pil ? -8 : 0), 10, 2.8, c.k(/竹/) ? MAT.bamboo : m.shaft) + hd + (c.k(/羽|杆缠/) ? R(-1.8, -12, 3.6, 5, c.k(/紫/) ? '#7a3a8a' : '#c0302a', .6, SW(1)) : ''));
    }
    s = G('translate(0 -12)', s);
    if (c.use('rattanWeave')) s += R(-7, 8, 14, 20, MAT.bamboo, 2, SW(1.6)) + LN('M-7 13h14M-7 18h14M-7 23h14', shade(MAT.bamboo, .35), 1) + LN('M-3 8v20M3 8v20', shade(MAT.bamboo, .25), .8);
    else if (n > 2) s += R(-4, 9.4, 8, 3.2, '#c8a46a', 1, SW(1.3));
    return diag(c, s, 1.12);
  }

  // ================================================================== 弓、弩 ==
  // 弓在局部坐标里沿 y，弓背鼓向 +x，弦在 -x；整体转 -45°（弓背朝右上）
  function bowLocal(c, sh, plain) {
    const m = c.m; sh = sh || c.shape;
    const long = /longbow|giant/.test(sh) || c.type === 'longbow';
    const recurve = !long && !c.k(/单体|木弓|竹弓|紫杉|长木弓|长竹|棕榈/);
    const L = long ? 33 : c.rr(29.5, 31.5), sx = long ? -9 : -11, bul = long ? 11 : c.rr(13, 15);
    const asym = c.k(/上长下短|不对称/) ? 5 : 0;
    const wood = c.k(/竹/) ? MAT.bamboo : c.k(/黑漆|乌木|黑/) ? '#5e4c50' : c.k(/朱漆|朱|番红/) ? (c.k(/番红/) ? '#d87a2a' : '#a8342a') : c.k(/金/) && c.tier >= 3 ? MAT.gold : c.k(/角|骨/) ? '#5a463c' : c.k(/檀|柘|棕榈/) ? '#7a4a2a' : !m.native ? m.main : '#6e4a32';
    const limb = lift(wood, .2);
    const cl = recurve
      ? [[sx + 7, -L], [sx + 1.2, -L * .8], [sx + bul * .74, -L * .42], [sx + bul, 0], [sx + bul * .74, L * .42], [sx + 1.2, L * .8], [sx + 7, L]]
      : [[sx + .8, -L - asym], [sx + bul * .62, -L * .6 - asym * .6], [sx + bul, -asym * .3], [sx + bul * .62, L * .6], [sx + .8, L]];
    const wf = s => { const d = Math.abs(s - .5) * 2; return 5.2 - d * 3.2; };
    let s = '';
    const sy0 = recurve ? -L * .8 : -L - asym, sy1 = recurve ? L * .8 : L, sxx = recurve ? sx + 1.7 : sx + 1;
    s += LN(D`M${sxx} ${sy0}L${sxx} ${sy1}`, c.tier >= 3 ? tint(m.fx, .3) : '#e8dfc8', 1.3);
    s += P(band(cl, wf), limb, SW(1.9));
    s += LN(sm(cl.slice(1, -1).map(p => [p[0] - 1, p[1]])), tint(limb, .45), 1.2);
    if (recurve) s += C(cl[0][0], cl[0][1], 1.5, MAT.bone, SW(1.2)) + C(cl[6][0], cl[6][1], 1.5, MAT.bone, SW(1.2));
    const gc = c.k(/缠红|缠丝|朱红棉|红/) ? '#b8302a' : c.k(/桦皮/) ? '#d8ccb0' : m.wrap;
    s += R(sx + bul - 3, -4.5, 5, 9, gc, 1.2, SW(1.5)) + LN(D`M${sx + bul - 2.6} -2h4.2M${sx + bul - 2.6} 0.4h4.2M${sx + bul - 2.6} 2.8h4.2`, shade(gc, .4), .8);
    const dx = -(2 * sx + bul + 1.7) / 2;
    if (plain) return G('translate(' + f(dx) + ' 0)', s);
    // 部件
    let front = '', back = '';
    if (c.use('boneParts')) front += P(band([cl[0], cl[1]], 2.6), MAT.bone, SW(1.3)) + P(band([cl[cl.length - 2], cl[cl.length - 1]], 2.6), MAT.bone, SW(1.3));
    if (c.use('goldInlay')) front += LN(sm([cl[1], cl[2]].map(p => [p[0] + .2, p[1]])) + sm([cl[cl.length - 3], cl[cl.length - 2]].map(p => [p[0] + .2, p[1]])), MAT.gold, 1);
    if (c.use('rattanWeave')) { let d = ''; for (const y of [-L * .7, -L * .35, L * .35, L * .7]) { const x = sx + bul * (1 - Math.abs(y) / L * .7) - 1; d += D`M${x - 2.6} ${y - 1}l4.4 2M${x - 2.6} ${y + 1}l4.4-2`; } front += LN(d, '#d8c68a', 1.3); }
    if (c.use('serpentCoil') || sh === 'bow-naga') { front += EM.head('snake', cl[0][0] + 1, cl[0][1] - 1, .5, m.main, -60) + EM.head('snake', cl[cl.length - 1][0] + 1, cl[cl.length - 1][1] + 1, .5, m.main, 60); }
    if (c.use('eagle') || sh === 'bow-eagle') front += EM.head('eagle', sx + bul + 1, -L * .55, .55, MAT.gold, -20);
    if (c.use('phoenixCrest')) front += EM.head('phoenix', sx + bul + 2, L * .5, .5, '#e0503a', 20);
    if (c.use('gem')) front += EM.gem(sx + bul - .5, 0, 2, m.gem);
    if (c.use('tassel')) front += EM.tassel(sx + bul - .5, 4.4, 11, m.tassel, 2);
    const feathersAtTip = c.use('feathers');
    if (feathersAtTip) front += EM.feather(cl[0][0], cl[0][1] + 1, 9, 200, '#efe8da') + EM.feather(cl[0][0], cl[0][1] + 1, 8, 230, '#c0302a');
    if (c.use('sunDisk') || sh === 'longbow-sun') back += EM.sun(sx + bul + 20, 0, 6.2, MAT.gold, 12);
    // 箭
    const arrow = sh !== 'bow' || c.k(/箭|镞|鸣镝|矢/) || c.r() < .35;
    if (arrow) {
      const ax0 = sxx - 2, ax1 = sx + bul + (sh === 'longbow-sun' ? 17 : 13);
      const hc = c.k(/石|骨|鹿角/) ? '#8a948f' : sh === 'bow-poison' ? '#4a6a5a' : m.bl;
      const fl = sh === 'bow-naga' ? '#2a8a7a' : c.k(/朱|红/) ? '#c0302a' : '#efe8da';
      front += LN(D`M${ax0} 0H${ax1 - 3}`, INK, 2.8) + LN(D`M${ax0} 0H${ax1 - 3}`, '#c9a46a', 1.2) + P(D`M${ax1 - 4} -2.2L${ax1 + 1.6} 0L${ax1 - 4} 2.2Z`, hc, SW(1.3)) +
        P(D`M${ax0 - 1} -.6L${ax0 + 4} -.6L${ax0 + 2} -3.4L${ax0 - 2.6} -3.4ZM${ax0 - 1} .6L${ax0 + 4} .6L${ax0 + 2} 3.4L${ax0 - 2.6} 3.4Z`, fl, SW(1.1));
      if (sh === 'bow-whistle' || c.k(/鸣镝/)) front += E(ax1 - 6, 0, 2.6, 1.8, MAT.bone, SW(1.2)) + C(ax1 - 6, 0, .6, INK, NS) + LN(D`M${ax1 + 3} -5q2 5 0 10M${ax1 + 6} -7q3 7 0 14`, tint(m.fx, .4), 1.2);
      if (sh === 'bow-poison') front += P(D`M${ax1 + 1} 1Q${ax1 + 2.4} 4 ${ax1 + 1} 5Q${ax1 - .4} 4 ${ax1 + 1} 1Z`, '#6ac05a', SW(.9));
      if (sh === 'giant-bow') front += G(T(sx + bul + 6, L * .55, .9), C(0, -8, 1.8, '#3a2a24', SW(1.1)) + P('M-1.6-6L1.6-6L2 0L-2 0Z', '#efe4cc', SW(1.1)) + LN('M-1 0l-.6 4M1 0l.6 4', INK, 1.2));
    }
    const fx = auraLocal(c, L * .6, -L * .6, bul * .6);
    return G('translate(' + f(dx) + ' 0)', fx.back + back + s + front + fx.front);
  }
  function bowFam(c) { return G(T(32, 32, c.shape === 'giant-bow' ? 1 : .98, -45 + c.rr(-3, 3)), bowLocal(c)); }
  function xbowFam(c) {
    const m = c.m, sh = c.shape;
    const heavy = sh === 'crossbow-heavy' || c.k(/粗壮|加厚|强/), rep = sh === 'crossbow-repeat', greek = sh === 'crossbow-greek';
    const wood = c.k(/黄/) ? '#c8a04a' : c.k(/漆/) ? '#5a2e2a' : MAT.wood;
    const pw = c.rr(22, 25) + (heavy ? 2 : 0), py = -20;
    let s = '';
    // 弦、弩臂、弩弓、弩机、箭
    s += LN(D`M${-pw + 1} ${py + 6}L0 ${-1}L${pw - 1} ${py + 6}`, '#e8dfc8', 1.3);
    s += P(D`M-3 34L-3.4 ${py + 4}L-1.6 ${py - 3}L1.6 ${py - 3}L3.4 ${py + 4}L3 34Q0 36 -3 34Z`, wood, SW(1.8)) + HL(D`M-2.2 33L-2.6 ${py + 4}L-1.2 ${py - 1}L-.8 ${py - 1}L-1 33Z`, tint(wood, .3));
    const pc = c.k(/竹/) ? MAT.bamboo : heavy ? '#5a463c' : '#6e4a32';
    s += P(band([[-pw, py + 6], [-pw * .55, py - 1], [0, py - 2.4], [pw * .55, py - 1], [pw, py + 6]], s2 => 5.4 - Math.abs(s2 - .5) * 5), lift(pc, .22), SW(1.8)) + R(-4, py - 4.4, 8, 5, m.fit, 1, SW(1.5));
    s += P(D`M-2.4 -2L2.4 -2L3 9L-3 9Z`, MAT.bronze, SW(1.5)) + P(D`M-1 9L-1.4 16L1.4 16L1 9Z`, MAT.bronze, SW(1.3)) + LN('M-1.4 1h2.8M-1.4 4h2.8', shade(MAT.bronze, .4), .9);
    if (c.use('boneParts')) s += R(-2.2, -3, 1.6, 4, MAT.bone, .4, SW(.8)) + R(.6, -3, 1.6, 4, MAT.bone, .4, SW(.8));
    if (!rep) s += LN(D`M0 -2L0 ${py - 11}`, INK, 2.6) + LN(D`M0 -2L0 ${py - 11}`, '#c9a46a', 1.1) + P(D`M-1.8 ${py - 10}L0 ${py - 15.4}L1.8 ${py - 10}Z`, c.k(/青铜|铜/) ? MAT.bronze : MAT.steel, SW(1.2));
    if (rep) {
      s += R(-4.4, py - 14, 8.8, 18, '#7a4e30', 1, SW(1.7)) + LN(D`M-4.4 ${py - 8}h8.8M-4.4 ${py - 2}h8.8`, '#4a2e1c', .9) + P(D`M-1.6 ${py - 14}L0 ${py - 18.6}L1.6 ${py - 14}Z`, MAT.steel, SW(1.2));
      s += P(band([[4, py + 2], [11, py + 10], [14, py + 22]], [2.2, 2, 1.6], 'round'), MAT.wood, SW(1.5));
      for (let i = 0; i < 4; i++) s += LN(D`M${-2.6 + i * 1.8} ${py - 14}v-3`, '#c9a46a', .9);
    }
    if (heavy || c.k(/脚蹬|铁环/)) s += P(ring(0, py - 6.4, 3.6, 2), MAT.iron, EO + ' ' + SW(1.4));
    if (greek) s += P(D`M-9 37Q0 29 9 37L7 39Q0 33 -7 39Z`, wood, SW(1.6));
    if (sh === 'crossbow-turtle') s += EM.head('eagle', 0, 6, .55, MAT.gold, 180) + E(0, 21, 5, 3.4, MAT.gold, SW(1.4)) + LN('M-3 21h6M0 18.4v5.2', shade(MAT.gold, .4), .8);
    if (c.use('rings')) s += bands(c, 14, 28, 6, 2, MAT.gold);
    if (c.use('goldInlay')) s += LN(D`M-1 ${py + 10}L-1 30`, MAT.gold, .9);
    if (sh === 'crossbow-heavy') s += LN('M-12 38H12', '#6e4a32', 3);
    return diag(c, s, .88, c.ang + 2);
  }

  // ================================================================== 盾（居中，略偏转）==
  function shieldFam(c) {
    const m = c.m, sh = c.shape, X = 32, Y = 32;
    const rattan = c.k(/藤/), bronzeRim = c.k(/铜边|青铜/), wood = c.k(/木/);
    let face = m.native ? m.cloth : m.main, rimC = bronzeRim ? MAT.bronze : rattan ? '#a8823e' : c.k(/铁/) ? MAT.iron : shade(face, .35);
    if (c.k(/犀皮|皮/)) face = c.k(/象皮/) ? '#8a8e8c' : c.k(/驼皮/) ? '#b08458' : c.k(/犀/) ? '#7a6a5a' : '#9a6e46';
    if (c.k(/黑漆/)) face = '#3a3034';
    if (rattan) face = '#c9a256';
    face = lift(face, .16);
    let outline = 'round', R0 = 24;
    if (sh === 'figure8-shield') outline = 'eight';
    else if (c.type === 'buckler') { outline = c.k(/钩/) ? 'hook' : 'round'; R0 = c.k(/钩/) ? 13 : 18; }
    else if (c.type === 'bigshield') outline = c.k(/六角/) ? 'hex' : c.k(/弧面|长方大盾/) ? 'scutum' : c.k(/窄长|长椭圆|长皮盾/) ? 'tall' : 'rect';
    else if (c.k(/长方/)) outline = 'rect'; else if (c.k(/椭圆|长圆/)) outline = 'oval';
    let s = '', rot = c.rr(-7, 7);
    const ring2 = (r1, col, w) => C(X, Y, r1, 'none', 'stroke="' + col + '" stroke-width="' + f(w) + '"');
    let shape = '', inner = '', hl = '';
    if (outline === 'round') {
      shape = C(X, Y, R0, rimC, SW(2.2)) + C(X, Y, R0 - 3.2, face, SW(1.4));
      hl = HL(D`M${X - R0 + 4.2} ${Y + 2}A${R0 - 4.2} ${R0 - 4.2} 0 0 1 ${X + 2} ${Y - R0 + 4.2}L${X + 1.6} ${Y - R0 + 7}A${R0 - 7} ${R0 - 7} 0 0 0 ${X - R0 + 7} ${Y + 1.6}Z`, tint(face, .28));
    } else if (outline === 'oval' || outline === 'tall') {
      const rx = outline === 'tall' ? 14 : 18, ry = outline === 'tall' ? 27 : 25;
      shape = E(X, Y, rx, ry, rimC, SW(2.2)) + E(X, Y, rx - 3, ry - 3, face, SW(1.4));
      hl = HL(D`M${X - rx + 4} ${Y + 4}Q${X - rx + 4} ${Y - ry + 4} ${X + 2} ${Y - ry + 4}L${X + 1.6} ${Y - ry + 7}Q${X - rx + 7} ${Y - ry + 7} ${X - rx + 7} ${Y + 4}Z`, tint(face, .28));
    } else if (outline === 'rect' || outline === 'scutum') {
      const w = outline === 'scutum' ? 32 : 30, h = 52;
      shape = R(X - w / 2, Y - h / 2, w, h, rimC, outline === 'scutum' ? 4 : 3, SW(2.2)) + R(X - w / 2 + 2.8, Y - h / 2 + 2.8, w - 5.6, h - 5.6, face, outline === 'scutum' ? 2.6 : 1.6, SW(1.3));
      if (outline === 'scutum') hl = HL(D`M${X - w / 2 + 3} ${Y - h / 2 + 3}h5v${h - 6}h-5z`, tint(face, .25));
      else hl = HL(D`M${X - w / 2 + 3.4} ${Y - h / 2 + 3.4}h${w - 6.8}v3h${-(w - 6.8)}z`, tint(face, .25));
    } else if (outline === 'hex') {
      const p = [[X, Y - 28], [X + 17, Y - 18], [X + 17, Y + 18], [X, Y + 28], [X - 17, Y + 18], [X - 17, Y - 18]];
      shape = P(poly(p), rimC, SW(2.2)) + P(poly(p.map(q => [X + (q[0] - X) * .84, Y + (q[1] - Y) * .88])), face, SW(1.3));
    } else if (outline === 'eight') {
      const d = D`M${X} ${Y - 27}C${X + 20} ${Y - 27} ${X + 20} ${Y - 5} ${X + 9} ${Y}C${X + 20} ${Y + 5} ${X + 20} ${Y + 27} ${X} ${Y + 27}C${X - 20} ${Y + 27} ${X - 20} ${Y + 5} ${X - 9} ${Y}C${X - 20} ${Y - 5} ${X - 20} ${Y - 27} ${X} ${Y - 27}Z`;
      shape = P(d, face, SW(2.2)) + LN(d.replace(/(-?\d+\.?\d*) (-?\d+\.?\d*)/g, (q, a, b) => f(X + (+a - X) * .82) + ' ' + f(Y + (+b - Y) * .86)), shade(face, .35), 1.2) + LN(D`M${X} ${Y - 18}V${Y + 18}M${X - 3} ${Y - 14}L${X} ${Y - 18}L${X + 3} ${Y - 14}`, shade(face, .45), 1.4);
      inner += C(X, Y - 13, 4, 'none', 'stroke="' + tint(face, .35) + '" stroke-width="1.2"') + C(X, Y + 13, 4, 'none', 'stroke="' + tint(face, .35) + '" stroke-width="1.2"');
      hl = HL(D`M${X - 13} ${Y - 14}Q${X - 13} ${Y - 23} ${X} ${Y - 23}L${X} ${Y - 21}Q${X - 10} ${Y - 21} ${X - 10.5} ${Y - 14}Z`, tint(face, .4));
    } else if (outline === 'hook') {
      shape = OL(D`M${X} ${Y - 10}C${X} ${Y - 22} ${X + 9} ${Y - 26} ${X + 12} ${Y - 18}`, MAT.iron, 3) + OL(D`M${X} ${Y + 10}C${X} ${Y + 22} ${X - 9} ${Y + 26} ${X - 12} ${Y + 18}`, MAT.iron, 3) +
        R(X - 11, Y - 13, 22, 26, '#6c737b', 3, SW(2.2)) + R(X - 8.6, Y - 10.6, 17.2, 21.2, '#8b939b', 2, SW(1.2)) + OL(D`M${X - 14} ${Y + 6}L${X - 20} ${Y + 14}`, '#7a4e2e', 3);
    }
    // 纹样
    const pick = c.pick(['rings', 'quarters', 'rays', 'studs', 'geo']);
    const col2 = m.native ? (isGold(m.second) ? m.third : m.second) : m.third;
    const R1 = outline === 'round' ? R0 - 3.2 : 18;
    if (rattan || c.use('rattanWeave')) {
      for (let r1 = R1 - 3; r1 > 4; r1 -= 3.6) inner += ring2(r1, '#8a6a2e', 1.1);
      let d = ''; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; d += D`M${X + Math.cos(a) * 5} ${Y + Math.sin(a) * 5}L${X + Math.cos(a) * (R1 - 1)} ${Y + Math.sin(a) * (R1 - 1)}`; }
      inner += LN(d, '#8a6a2e', .9);
    } else if (c.use('sunDisk') || c.k(/日纹/)) inner += EM.sun(X, Y, 7, MAT.gold, 14);
    else if (c.use('phoenixCrest') || c.k(/朱雀/)) inner += G(T(X, Y + 2, 1.5), EM.head('phoenix', 0, 0, 1, '#d8402a') + P('M-4 4Q-10 10-14 8Q-9 5-6 2ZM2 4Q8 12 12 12Q8 6 5 2Z', '#d8402a', SW(1)));
    else if (c.use('cloudPattern') || c.k(/云气/)) inner += EM.cloud(X - 4, Y - 12, 1.1, '#c8382c', '#7a1a14') + EM.cloud(X + 3, Y + 4, 1.2, '#c8382c', '#7a1a14') + EM.cloud(X - 3, Y + 18, .9, '#c8382c', '#7a1a14');
    else if (c.use('lightningFx') || c.k(/闪电/)) inner += P(D`M${X - 3} ${Y - 20}L${X + 2} ${Y - 7}L${X - 2} ${Y - 7}L${X + 3} ${Y + 6}L${X - 1} ${Y + 6}L${X + 4} ${Y + 20}`, 'none', SW(3.4)) + LN(D`M${X - 3} ${Y - 20}L${X + 2} ${Y - 7}L${X - 2} ${Y - 7}L${X + 3} ${Y + 6}L${X - 1} ${Y + 6}L${X + 4} ${Y + 20}`, MAT.gold, 1.8) +
      P(D`M${X - 4} ${Y - 2}Q${X - 10} ${Y - 6} ${X - 12} ${Y - 2}Q${X - 9} ${Y} ${X - 4} ${Y + 2}ZM${X + 4} ${Y - 2}Q${X + 10} ${Y - 6} ${X + 12} ${Y - 2}Q${X + 9} ${Y} ${X + 4} ${Y + 2}Z`, MAT.gold, SW(1.1));
    else if (c.k(/月桂/)) { let d = ''; for (let i = 0; i < 10; i++) { const a = -1.3 + i * .28; for (const sd of [-1, 1]) d += G(T(X + sd * Math.sin(a) * 13, Y - Math.cos(a) * 13 + 2, 1, sd * (a * 57 + 60)), E(0, 0, 1.2, 2.6, '#6a9a3a', SW(.8))); } inner += d; }
    else if (c.use('spiralEtch') || c.k(/卷纹/)) inner += EM.spiral(X - 6, Y - 6, 5, MAT.bronze, 1.6) + EM.spiral(X + 6, Y + 6, 5, MAT.bronze, 1.6) + EM.spiral(X + 6, Y - 6, 4, MAT.bronze, 1.4);
    else if (c.k(/几何|彩绘/)) { let d = ''; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, b = a + Math.PI / 8; d += D`M${X} ${Y}L${X + Math.cos(a) * (R1 - 1)} ${Y + Math.sin(a) * (R1 - 1)}A${R1 - 1} ${R1 - 1} 0 0 1 ${X + Math.cos(b) * (R1 - 1)} ${Y + Math.sin(b) * (R1 - 1)}Z`; } inner += P(d, col2, NS); }
    else if (c.k(/条纹/)) { inner += R(X - 2.5, Y - 23, 5, 46, '#efe4cc', 0, NS) + R(X - 9, Y - 21, 3, 42, '#a84a2a', 0, NS) + R(X + 6, Y - 21, 3, 42, '#a84a2a', 0, NS); }
    else if (c.k(/朱黑|几何纹/)) inner += P(D`M${X - 10} ${Y - 18}L${X} ${Y - 8}L${X + 10} ${Y - 18}ZM${X - 10} ${Y + 18}L${X} ${Y + 8}L${X + 10} ${Y + 18}Z`, '#c0302a', NS);
    else if (outline === 'round' || outline === 'oval') {
      if (pick === 'rings') inner += ring2(R1 - 4, col2, 2.2) + ring2(R1 - 9, tint(face, .2), 1.4);
      else if (pick === 'quarters') inner += P(D`M${X} ${Y - R1 + .6}A${R1 - .6} ${R1 - .6} 0 0 1 ${X + R1 - .6} ${Y}L${X} ${Y}ZM${X} ${Y + R1 - .6}A${R1 - .6} ${R1 - .6} 0 0 1 ${X - R1 + .6} ${Y}L${X} ${Y}Z`, col2, NS + ' ' + OP(.85));
      else if (pick === 'rays') { let d = ''; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; d += D`M${X + Math.cos(a) * 6} ${Y + Math.sin(a) * 6}L${X + Math.cos(a) * (R1 - 2)} ${Y + Math.sin(a) * (R1 - 2)}`; } inner += LN(d, col2, 2.2); }
      else if (pick === 'geo') inner += P(D`M${X} ${Y - R1 + 3}L${X + 6} ${Y}L${X} ${Y + R1 - 3}L${X - 6} ${Y}Z`, col2, NS);
    }
    if (c.k(/盾钉|铁钉|铜盾钉/) || (pick === 'studs' && (outline === 'round' || outline === 'oval'))) { let d = ''; for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; d += C(X + Math.cos(a) * (R1 - 2.2) * (outline === 'oval' ? .7 : 1), Y + Math.sin(a) * (R1 - 2.2) * (outline === 'oval' ? 1.3 : 1), 1.1, MAT.bronze, SW(.8)); } inner += d; }
    if (c.k(/兽面/) || c.has('tigerHead') || c.has('lionHead')) { const k = c.has('lionHead') ? 'lion' : 'tiger'; c.use('tigerHead'); c.use('lionHead'); inner += EM.head(k, X, Y, 1.25, rattan ? '#a8823e' : MAT.gold); }
    else if (outline !== 'hook' && outline !== 'eight' && !c.k(/日纹|几何|朱雀|条纹/)) inner += C(X, Y, outline === 'scutum' || outline === 'rect' || outline === 'hex' ? 5.2 : 5, m.fit, SW(1.6)) + C(X - 1.6, Y - 1.6, 1.6, m.fitH, NS) + (outline === 'scutum' ? LN(D`M${X} ${Y - 23}V${Y - 6}M${X} ${Y + 6}V${Y + 23}`, MAT.bronze, 1.6) : '');
    if (c.use('inscription')) inner += EM.glyphRow(X, Y + 7, Y + 20, 3, shade(face, .5), c.r, 1.1);
    if (c.use('boneParts')) { let d = ''; for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; d += C(X + Math.cos(a) * (R0 - 1.4), Y + Math.sin(a) * (R0 - 1.4), 1.2, MAT.bone, SW(.8)); } inner += d; }
    if (c.use('dragonHead')) inner += EM.head('dragon', X, Y, 1.2, MAT.gold);
    if (c.use('eagle')) inner += EM.head('eagle', X, Y, 1.2, MAT.gold);
    if (c.use('gem')) inner += EM.gem(X, Y, 3, m.gem);
    if (c.use('goldInlay')) inner += ring2(R1 - 1.2, MAT.gold, 1.1);
    let fx = '';
    if (c.use('flameFx')) fx += EM.flame(14, 58, 10, m.fx, -1) + EM.flame(50, 58, 9, m.fx, 1);
    if (c.use('waterFx')) fx += LN('M8 55q6-4 12 0t12 0 12 0 12 0', m.fx, 2);
    return fx + G(rot ? 'rotate(' + f(rot) + ' 32 32)' : '', shape + inner + hl);
  }

  // ================================================================== 甲（正面居中）==
  // 身形：右半侧的轮廓点（x 为距中线的距离），返回 { d 轮廓, hw(y) 该高度的半宽 }
  function torso(prof) {
    const pts = prof.map(p => [32 + p[0], p[1]]), lf = prof.slice().reverse().map(p => [32 - p[0], p[1]]);
    const d = poly(pts.concat(lf));
    const hw = y => { for (let i = 0; i < prof.length - 1; i++) { const a = prof[i], b = prof[i + 1]; if (y >= a[1] && y <= b[1]) return lerp(a[0], b[0], (y - a[1]) / ((b[1] - a[1]) || 1)); } return y < prof[0][1] ? prof[0][0] : prof[prof.length - 1][0]; };
    return { d, hw };
  }
  const PROF = {
    std: [[6, 12], [13, 13], [16.5, 16], [16.5, 25], [14.5, 36], [17, 48], [18, 55.5]],
    long: [[6, 11], [13, 12], [16.5, 15], [16.5, 25], [14.5, 34], [18, 48], [20, 58]],
    short: [[6, 13], [13, 14], [16.5, 17], [16.5, 26], [15, 36], [16.5, 46]],
    cuirass: [[6.5, 12], [14, 13], [17, 16.5], [16.5, 26], [14, 36], [15, 44]],
  };
  // 甲片行：kind lamellar（札）/ scale（鳞）/ mail（锁子）/ band（环片）/ panel（皮甲大片）/ quilt（絮棉）
  function rows(c, tor, y0, y1, kind, col, o) {
    o = o || {};
    let s = '';
    const dark = shade(col, .45), lt = tint(col, .4);
    if (kind === 'lamellar') {
      const h = o.h || 4.6;
      for (let y = y0, i = 0; y < y1 - 1; y += h, i++) {
        const hw = Math.min(tor.hw(y), tor.hw(y + h)) - 1.4;
        s += R(32 - hw, y, hw * 2, h - .7, i % 2 ? col : mix(col, lt, .25), .4, NS) + LN(D`M${32 - hw} ${y + h / 2 - .3}H${32 + hw}`, dark, h - 1.6, 'stroke-linecap="butt" stroke-dasharray=".9 ' + f(o.pw || 2.9) + '"' + (i % 2 ? ' stroke-dashoffset="1.8"' : ''));
        if (o.lace) s += LN(D`M${32 - hw + .6} ${y + .3}H${32 + hw - .6}`, o.lace, .9, 'stroke-dasharray="1.4 2.2"');
      }
    } else if (kind === 'scale' || kind === 'mail') {
      const sp = kind === 'mail' ? 2.6 : (o.sp || 4.4), h = kind === 'mail' ? 2.3 : sp * .78;
      const list = []; for (let y = y0, i = 0; y < y1 - 1; y += h, i++) list.push([y, i]);
      for (const [y, i] of list.reverse()) {
        const hw = tor.hw(y + h / 2) - sp * .55, off = i % 2 ? sp / 2 : 0;
        const x0 = 32 - hw + off, x1 = 32 + hw;
        if (x1 <= x0) continue;
        const dd = D`M${x0} ${y + h * .6}H${x1}`;
        if (kind === 'mail') s += LN(dd, dark, 2.4, 'stroke-dasharray="0 ' + f(sp) + '"') + LN(dd, lt, 1, 'stroke-dasharray="0 ' + f(sp) + '"');
        else s += LN(dd, dark, sp * 1.08, 'stroke-dasharray="0 ' + f(sp) + '"') + LN(D`M${x0} ${y + h * .6 - .8}H${x1}`, i % 2 ? col : mix(col, lt, .3), sp * .78, 'stroke-dasharray="0 ' + f(sp) + '"') + (o.alt ? LN(D`M${x0 + sp} ${y + h * .6 - .8}H${x1}`, o.alt, sp * .78, 'stroke-dasharray="0 ' + f(sp * 2) + '"') : '');
      }
    } else if (kind === 'band') {
      const h = o.h || 4.2;
      for (let y = y0, i = 0; y < y1 - 1; y += h, i++) { const hw = tor.hw(y + h / 2) - 1; s += R(32 - hw, y, hw * 2, h - .5, col, 1.6, SW(1.2)) + HL(D`M${32 - hw + 1.2} ${y + .6}h${hw * 2 - 2.4}v1h${-(hw * 2 - 2.4)}z`, lt); }
    } else if (kind === 'panel') {
      const h = o.h || 9, gap = 1;
      for (let y = y0, i = 0; y < y1 - 1; y += h, i++) {
        const hw = Math.min(tor.hw(y), tor.hw(y + h)) - 1.4;
        s += R(32 - hw, y, hw - gap / 2, h - gap, col, 1, SW(1.1)) + R(32 + gap / 2, y, hw - gap / 2, h - gap, col, 1, SW(1.1));
        if (o.lace) s += LN(D`M${32 - hw + 1.2} ${y + h - gap / 2}H${32 + hw - 1.2}`, o.lace, 1.1, 'stroke-dasharray="1.4 1.6"');
        s += HL(D`M${32 - hw + 1} ${y + 1}h${hw - 2.4}v1.4h${-(hw - 2.4)}z`, lt, .7);
      }
    } else if (kind === 'quilt') {
      let d = ''; for (let y = y0 + 4; y < y1; y += 4.5) { const hw = tor.hw(y) - 1.2; d += D`M${32 - hw} ${y}H${32 + hw}`; }
      for (let x = -12; x <= 12; x += 6) d += D`M${32 + x} ${y0 + 1}V${y1 - 1}`;
      s += LN(d, dark, .9, 'stroke-dasharray="1.6 1.2"');
    }
    return s;
  }
  function pauldrons(c, col, kind, y0) {
    y0 = y0 || 14;
    let s = '';
    for (const sd of [-1, 1]) {
      const x = 32 + sd * 16;
      if (kind === 'round') s += P(D`M${x - sd * 2} ${y0}Q${x + sd * 10} ${y0 - 1} ${x + sd * 9} ${y0 + 12}Q${x + sd * 4} ${y0 + 13} ${x - sd * 1} ${y0 + 10}Z`, col, SW(1.8)) + HL(D`M${x} ${y0 + 1.4}Q${x + sd * 7} ${y0 + 1} ${x + sd * 7} ${y0 + 5}Q${x + sd * 4} ${y0 + 3} ${x} ${y0 + 3.6}Z`, tint(col, .45));
      else for (let i = 2; i >= 0; i--) { const yy = y0 + i * 4; s += P(D`M${x - sd * 1} ${yy}Q${x + sd * 6} ${yy - 1.6} ${x + sd * (8.6 + i * .6)} ${yy + 1.2}L${x + sd * (8.6 + i * .8)} ${yy + 5.6}Q${x + sd * 5} ${yy + 4} ${x - sd * 1} ${yy + 4.6}Z`, i % 2 ? col : tint(col, .12), SW(1.5)) + LN(D`M${x + sd * 1} ${yy + 2.6}L${x + sd * 7.6} ${yy + 3.2}`, shade(col, .4), 2.4, 'stroke-linecap="butt" stroke-dasharray=".8 2.4"'); }
    }
    return s;
  }
  // 马面（具装的铁面）：两耳筒、护眼圈、中脊、鳞纹
  const chamfron = (x, y, k, col, rot) => G(T(x, y, k, rot || 0),
    P('M-4.6-12.6L-6.6-18.4L-2.2-14Z', col, SW(1.5 / k)) + P('M4.6-12.6L6.6-18.4L2.2-14Z', col, SW(1.5 / k)) +
    P('M-6-13Q0-16.4 6-13L5 5Q2.8 11.4 0 12.4Q-2.8 11.4-5 5Z', col, SW(2 / k)) + HL('M-4.8-12.2Q-1.6-14.2 0-14.2L-.4 9Q-2.6 7-3.8 4Z', tint(col, .3), .7) +
    LN('M-3.6-9H3.6M-3.4-5H3.4M-3.1-1H3.1M-2.8 3H2.8M-2.2 7H2.2', shade(col, .45), 2, 'stroke-dasharray="0 2.3"') + LN('M0-14.6V11.6', shade(col, .45), 1.1) +
    C(-5.8, -6.4, 2.9, shade(col, .12), SW(1.5 / k)) + C(5.8, -6.4, 2.9, shade(col, .12), SW(1.5 / k)) + LN('M-7.4-6.4h3.2M-5.8-8v3.2M4.2-6.4h3.2M5.8-8v3.2', INK, .9));
  const belt = (c, y, hw, col, buckle) => R(32 - hw, y, hw * 2, 3.6, col || '#6e4a32', .6, SW(1.5)) + (buckle !== false ? R(30, y - .6, 4, 4.8, MAT.gold, .8, SW(1.2)) : '');
  function armourFam(c) {
    const m = c.m, sh = c.shape, t = c.type;
    const metal = c.k(/铜|黄铜/) && !c.k(/铁/) ? MAT.bronze : c.k(/金|涂金/) ? MAT.gold : c.k(/黑漆/) ? '#4a4048' : c.k(/红漆|朱/) ? '#a8382c' : MAT.iron;
    const ironC = lift(metal === MAT.iron ? mix(MAT.iron, '#8a96a2', .4) : metal, .2);
    let s = '', top = '';
    if (t === 'lamellar') {
      const tor = torso(PROF.std);
      s += P(tor.d, shade(ironC, .5), SW(2.2)) + rows(c, tor, 15.5, 55, 'lamellar', ironC, { lace: c.k(/皮绳|编缀/) ? '#b8402c' : m.acc, h: c.k(/细长/) ? 5.4 : 4.6 }) + belt(c, 34.5, tor.hw(36) - .6, '#7a4e2e') +
        pauldrons(c, ironC, 'lam') + E(32, 13, 6.5, 2.6, '#3a2e2a', SW(1.6));
      if (c.k(/垂裙|下摆/)) s += P(D`M14 55L50 55L52 60L12 60Z`, ironC, SW(1.6)) + LN('M12.6 57.6H51.4', shade(ironC, .45), 3, 'stroke-linecap="butt" stroke-dasharray=".8 2.6"');
      if (c.use('furWrap')) s += P(smc([[22, 11], [32, 15], [42, 11], [44, 15], [32, 19], [20, 15]]), '#b08a5a', SW(1.5));
    } else if (t === 'scale' || t === 'cataphract') {
      const long = t === 'cataphract' || c.k(/长衣|长甲|及膝|长/), tor = torso(long ? PROF.long : PROF.std);
      const col = sh === 'scale-hoof' ? '#cfc2a2' : ironC;
      s += P(tor.d, c.k(/皮衣|缀于皮/) ? '#6a4228' : shade(col, .5), SW(2.2)) + rows(c, tor, 15, long ? 57 : 55, 'scale', col, { sp: c.k(/细小|细密|鱼鳞/) ? 3.3 : 4.2, alt: c.k(/黄铜与铁|相间|铜铁/) ? MAT.bronze : c.k(/涂金/) ? MAT.gold : null });
      s += pauldrons(c, col, 'round') + (c.k(/高领/) || long ? R(25.5, 8.5, 13, 6, shade(col, .2), 2, SW(1.6)) : E(32, 13, 6.5, 2.6, '#3a2e2a', SW(1.6)));
      if (!long) s += belt(c, 35, tor.hw(36) - .4, '#7a4e2e');
      if (c.k(/毛绒|领口/)) s += P(smc([[22, 11], [32, 15], [42, 11], [44, 15], [32, 18.5], [20, 15]]), '#d8c8a8', SW(1.4));
      if (t === 'cataphract' && c.k(/马铠/)) {
        // 杜拉马铠：一整张鳞片马衣（留鞍口），红皮包边，角上压一枚马面
        const al = c.k(/鳞甲马铠/) ? MAT.bronze : null, cc = lift(mix(MAT.iron, '#8a96a2', .4), .2);
        s = P('M9 18Q9 13 14 13L25 13L27.6 19.6L36.4 19.6L39 13L50 13Q55 13 55 18L56 46Q56 51 51 51L13 51Q8 51 8 46Z', '#9c2a3a', SW(2.2)) +
          P('M11.4 18.4Q11.4 15.6 14.4 15.6L23.6 15.6L26 21.8L38 21.8L40.4 15.6L49.6 15.6Q52.6 15.6 52.6 18.4L53.4 45.6Q53.4 48.4 50.6 48.4L13.4 48.4Q10.6 48.4 10.6 45.6Z', shade(cc, .5), SW(1.4)) +
          rows(c, { hw: y => y < 22 ? 0 : 20.6 }, 22, 48.4, 'scale', cc, { sp: 4, alt: al }) + rows(c, { hw: y => 10.4 }, 16, 21.6, 'scale', cc, { sp: 4, alt: al }).replace(/M(\d+(?:\.\d+)?) /g, (m0, a) => 'M' + f(+a - 10.6) + ' ') +
          rows(c, { hw: y => 10.4 }, 16, 21.6, 'scale', cc, { sp: 4, alt: al }).replace(/M(\d+(?:\.\d+)?) /g, (m0, a) => 'M' + f(+a + 10.6) + ' ') +
          LN('M13 51.6v3M19 51.6v3M25 51.6v3M31 51.6v3M37 51.6v3M43 51.6v3M49 51.6v3', '#9c2a3a', 1.6);
        top += chamfron(50, 45.6, .95, cc, -12);
      } else if (t === 'cataphract') { s = G('translate(-5 0)', s); top += chamfron(49.6, 45, 1.2, col, -10); }
    } else if (t === 'mail') {
      const tor = torso(PROF.std);
      s += P(tor.d, '#5a6068', SW(2.2)) + rows(c, tor, 15, 55, 'mail', '#9aa4ae') + P(D`M14 14Q32 26 50 14L50 22Q32 32 14 22Z`, '#666c74', SW(1.6)) + rows(c, { hw: y => 16 }, 16, 24, 'mail', '#9aa4ae') + belt(c, 36, 15, '#7a4e2e');
      if (c.k(/双层/)) s += LN('M14 22Q32 32 50 22', INK, 1.6);
    } else if (t === 'cuirass') {
      const tor = torso(PROF.cuirass);
      const col = c.k(/青铜|铜/) ? MAT.bronze : lift(ironC, .24);
      if (c.k(/垂裙|皮条|pteruges/)) { for (let i = 0; i < 9; i++) s += R(17.5 + i * 3.3, 42, 3, 13, i % 2 ? '#8a5432' : '#a86a3e', .6, SW(1.2)); }
      s += P(tor.d, col, SW(2.2));
      if (c.k(/肌|胸肌/)) s += LN('M24 22Q28 27 32 24Q36 27 40 22M32 25V40M27 31H37M27.5 36H36.5', shade(col, .4), 1.3) + C(32, 40, .9, shade(col, .4), NS) + HL('M19 15L26 14Q22 22 20 30Z', tint(col, .45));
      else if (c.k(/竖|铆|竖板/)) { let d = ''; for (let x = -12; x <= 12; x += 4) d += D`M${32 + x} 15V43`; s += LN(d, shade(col, .45), 1.1); let r2 = ''; for (let x = -12; x <= 12; x += 4) for (const y of [18, 30, 40]) r2 += C(32 + x + 1.6, y, .7, tint(col, .5), NS); s += r2; if (c.k(/颈甲|外翻/)) s += P('M20 10Q32 17 44 10L46 14Q32 22 18 14Z', col, SW(1.6)); }
      else { s += LN('M32 13V44M17 26H47', shade(col, .4), 1.3) + HL('M19 15L30 14V25H18Z', tint(col, .35)); s += P('M22 6L25 14M42 6L39 14', 'none', SW(3.6)) + LN('M22 6L25 14M42 6L39 14', '#7a4e2e', 2) + belt(c, 33.5, 15, '#7a4e2e'); }
      s += E(32, 13, 6.5, 2.4, '#3a2e2a', SW(1.6));
    } else if (t === 'segmentata') {
      const tor = torso(PROF.cuirass);
      s += P(tor.d, '#5a6068', SW(2.2)) + rows(c, tor, 26, 46, 'band', '#aeb8c2', { h: 4 }) + P('M20 14Q32 20 44 14L46 25Q32 30 18 25Z', '#aeb8c2', SW(1.6)) + LN('M32 15V27', '#5a6068', 1.2) +
        pauldrons(c, '#aeb8c2', 'lam', 12) + C(26, 20, .8, MAT.bronze, NS) + C(38, 20, .8, MAT.bronze, NS);
    } else if (t === 'leather') {
      const tor = torso(c.k(/短甲/) ? PROF.short : PROF.std);
      const col = c.k(/黑漆/) ? '#4a3c40' : c.k(/红漆/) ? '#a8382c' : c.k(/犀/) ? '#7c6a58' : c.k(/驼/) ? '#b08458' : c.k(/木板/) ? '#a8784a' : c.k(/煮硬|牛皮/) ? '#8a5a34' : MAT.leather;
      const lace = c.k(/朱色编绳|红/) ? '#c0302a' : m.acc;
      s += P(tor.d, shade(col, .45), SW(2.2)) + rows(c, tor, 15.5, tor.hw(50) > 15 ? 54 : 45, c.k(/札|甲片/) ? 'lamellar' : 'panel', col, { lace, h: c.k(/札|甲片/) ? 5 : 8.5, pw: 4.2 }) + pauldrons(c, col, 'lam') + E(32, 13, 6.5, 2.6, '#3a2e2a', SW(1.6));
      if (c.k(/刻纹|涂朱/)) s += LN('M24 22l4 3 4-3 4 3 4-3M24 31l4 3 4-3 4 3 4-3', '#c0302a', 1.3);
      if (c.use('boneParts') || c.k(/骨珠/)) { let d = ''; for (let x = 16; x <= 48; x += 3.2) d += C(x, 54.5, 1.1, MAT.bone, SW(.8)); s += d; }
      if (c.k(/犀牛角/)) s += P('M46 52Q56 46 54 34Q52 44 44 46Z', '#5a4a3e', SW(1.5));
    } else if (t === 'rattan') {
      const tor = torso(PROF.std), col = '#c9a256';
      s += P(tor.d, col, SW(2.2));
      let d = ''; for (let k = -40; k < 40; k += 3.6) d += D`M${32 + k} 12L${32 + k + 44} 56`; let d2 = ''; for (let k = -40; k < 40; k += 3.6) d2 += D`M${32 + k} 12L${32 + k - 44} 56`;
      s += G('', LN(d, '#8a6a2e', 1) + LN(d2, '#a8823e', 1)).replace('<g>', '<g>') ;
      s = P(tor.d, col, SW(2.2)) + clipTo(tor, LN(d, '#8a6a2e', 1.1) + LN(d2, '#9c7a3a', 1.1)) + LN(tor.d, INK, 2.2);
      s += pauldrons(c, '#b88c44', 'lam') + E(32, 13, 6.5, 2.6, '#3a2e2a', SW(1.6)) + belt(c, 35, 14.5, '#7a5a2a', false);
      if (c.has('flameFx')) { c.use('flameFx'); top += EM.flame(32, 58, 9, m.fx); }
    }
    // 甲下露出的一截衬袍（文化 / 物品自己的布色），让同类甲按出身分得开
    if (/^(lamellar|scale|mail|segmentata|leather|cataphract)$/.test(t) && !c.k(/马铠/)) {
      const tc = m.native ? m.cloth : m.acc, y = t === 'cataphract' || c.k(/长衣|长甲|及膝|长/) ? 56.4 : 53.6;
      s = G(t === 'cataphract' ? 'translate(-5 0)' : '', P(D`M15.6 ${y - 3}L48.4 ${y - 3}L50.4 ${y + 4.6}Q32 ${y + 7} 13.6 ${y + 4.6}Z`, tc, SW(1.8)) + LN(D`M14.4 ${y + 3}Q32 ${y + 5.4} 49.6 ${y + 3}`, tint(tc, .35), 1)) + s;
    }
    return s + top;
  }
  // 无 clipPath（不用 id）时把纹线限在身形里：按行截断成若干水平段（只用于斜纹，用 mask 太贵）
  function clipTo(tor, lines) {
    // 斜线纹样：改成在每个高度画一行短斜段（近似），保持在轮廓内
    let d = '', d2 = '';
    for (let y = 14; y < 55; y += 3.2) { const hw = tor.hw(y + 1.6) - 1.4; for (let x = 32 - hw; x < 32 + hw - 2; x += 3.6) { d += D`M${x} ${y}l2.4 3`; d2 += D`M${x + 2.4} ${y}l-2.4 3`; } }
    return LN(d, '#8a6a2e', 1.1) + LN(d2, '#a8823e', 1.1);
  }
  // 衣、袍、披
  function robeFam(c) {
    const m = c.m, t = c.type, sh = c.shape;
    let col = m.native ? m.cloth : m.main;
    if (c.k(/紫/)) col = '#6a3d7e'; else if (c.k(/绛/)) col = '#a8302a'; else if (c.k(/白/)) col = '#e8e2d4'; else if (c.k(/番红/)) col = '#d87a2a'; else if (c.k(/鹤羽/)) col = '#eeeae0';
    col = lift(col, .2);
    const dk = shade(col, .35), lt = tint(col, .35);
    let s = '';
    if (t === 'robe' || c.k(/毡袍|长袍/)) {
      const out = 'M38 10L46 12L56 19L61 32Q58 37 53 35L47 29L46 40L51 58L13 58L18 40L17 29L11 35Q6 37 3 32L8 19L18 12L26 10Z';
      s += P(out, col, SW(2.2)) + HL('M8.6 21L17 14L18 24L12 31Q8 32 6.6 30Z', lt);
      s += P('M26 10L32 22L38 10L41 11L32 28L23 11Z', c.k(/黑羽|领口/) ? '#2e2a2e' : sh === 'robe-brocade' ? MAT.gold : tint(col, .5), SW(1.5)) + LN('M32 28L44 44', dk, 1.2) + R(17, 35.5, 30, 4, c.k(/革带/) ? '#6e4a32' : dk, .6, SW(1.4));
      if (c.k(/曲裾/)) s += LN('M18 50Q34 44 50 56', dk, 1.3);
      if (c.k(/珍珠|缀/) || c.use('gem')) { let d = ''; for (let y = 14; y < 56; y += 3.4) d += C(32 + (y - 14) * .3, y + 1, .9, '#f4efe4', SW(.6)); s += d; }
      if (sh === 'robe-brocade' || c.use('goldInlay')) { s += LN('M14 46H50M15 52H49', MAT.gold, 1.2, 'stroke-dasharray="2 2"'); for (const p of [[25, 45], [39, 45]]) s += C(p[0], p[1], 3, 'none', 'stroke="' + MAT.gold + '" stroke-width="1.1"'); }
      if (c.k(/鹤羽|羽/) || c.use('feathers')) { let d = ''; for (let y = 42; y < 57; y += 4) for (let x = 16; x < 48; x += 5) d += D`M${x + (y % 8 ? 2.5 : 0)} ${y}q1.6 2.6 0 4`; s += LN(d, '#b8b2a4', 1); }
      if (c.k(/狐皮领|毛/)) s += P(smc([[22, 10], [32, 16], [42, 10], [45, 14], [32, 21], [19, 14]]), '#c89a60', SW(1.4));
      if (c.use('boneParts') || c.k(/骨螺/)) s += G(T(52, 52, 1, -20), P('M-4 4Q-6-2 0-6Q5-4 4 2L6 6Q0 8-4 4Z', '#ece0cc', SW(1.4)) + LN('M-2 2Q0-3 3 0', '#a89878', 1));
      return s;
    }
    // cloth
    if (c.k(/贯头|开孔/)) { s += P('M10 14L54 14L52 54L12 54Z', '#ece4cc', SW(2.2)) + E(32, 16, 5, 2.4, '#3a2e2a', SW(1.5)) + LN('M12 22H52M14 48H50', '#c8452c', 1.6) + R(18, 32, 28, 3.4, '#8a5a34', .6, SW(1.3)); return s; }
    if (c.k(/斗篷/)) {
      const hood = c.k(/连帽/);
      s += P('M24 12Q32 8 40 12L54 56Q32 60 10 56Z', c.k(/格纹/) ? '#3f6e4a' : col, SW(2.2));
      if (c.k(/格纹/)) s += LN('M18 26H46M14 38H50M12 50H52', '#c0302a', 2.2, OP(.9)) + LN('M24 14L20 56M32 12V58M40 14L44 56', '#c0302a', 2.2, OP(.9)) + LN('M14 32H50M12 44H52', '#e0c050', .8);
      if (hood) s += P('M22 16Q20 4 32 3Q44 4 42 16Q32 20 22 16Z', col, SW(1.8)) + P('M26 15Q26 8 32 8Q38 8 38 15Q32 17 26 15Z', '#3a2e2a', SW(1.2));
      s += C(32, 15, 2.6, MAT.gold, SW(1.3));
      return s;
    }
    if (c.k(/披巾|短裙/)) return P('M16 14Q32 22 48 14L50 34L14 34Z', '#efe8da', SW(2)) + P('M18 36L46 36L50 56L14 56Z', '#efe8da', SW(2)) + LN('M20 46H44M18 52H46', '#c8b8a0', 1) + R(16, 33, 32, 3.6, '#a84a2a', .6, SW(1.3));
    // 布甲 / 棉甲 / 衬甲
    const tor = torso(PROF.short);
    s += P(tor.d, col, SW(2.2)) + rows(c, tor, 15, 46, 'quilt', col) + pauldrons(c, col, 'round') + E(32, 13.5, 6, 2.4, '#3a2e2a', SW(1.5));
    if (c.k(/pteruges|皮条|衬甲/)) for (let i = 0; i < 8; i++) s += R(18 + i * 3.6, 45, 3.2, 11, i % 2 ? '#8a5432' : '#a86a3e', .6, SW(1.2));
    return s;
  }
  // 兽皮（披）与纹身
  function hideFam(c) {
    const m = c.m, sh = c.shape;
    if (c.k(/纹身|菘蓝/)) {
      const tor = torso(PROF.cuirass);
      return P(tor.d, '#e0b896', SW(2.2)) + EM.spiral(25, 24, 4.6, '#2a58b0', 1.6) + EM.spiral(39, 24, 4.6, '#2a58b0', 1.6) + EM.spiral(32, 36, 5, '#2a58b0', 1.6) + LN('M20 16Q32 20 44 16', '#2a58b0', 1.4);
    }
    const tiger = c.k(/虎/), leo = c.k(/豹/), lion = c.k(/狮/) || sh === 'lion-pelt', wolf = c.k(/狼/), deer = c.k(/鹿/);
    const col = tiger ? '#d88a2a' : leo ? '#d8a850' : lion ? '#c8963e' : wolf ? '#8a8a8e' : deer ? '#b08458' : '#a87a4a';
    let s = '';
    if (deer || c.k(/短衣/)) {
      const tor = torso(PROF.short);
      s += P(tor.d, col, SW(2.2)) + HL('M19 16L27 14L24 40L17 44Z', tint(col, .25)) + E(32, 13.5, 6, 2.4, '#3a2e2a', SW(1.5));
      if (leo) { let d = ''; for (let i = 0; i < 16; i++) d += C(20 + (i * 7.3) % 24, 18 + (i * 5.1) % 26, 1.3, '#5a3a1a', NS); s += d; }
      if (c.k(/贝珠|缀边/)) { let d = ''; for (let x = 17; x <= 47; x += 3) d += C(x, 46, 1, '#f2eee4', SW(.7)); s += d; }
      return s;
    }
    // 摊开的整张兽皮（四肢、尾），兽首在上
    const pelt = 'M32 18Q42 16 46 22L56 18Q58 22 52 28Q50 38 52 46L58 52Q56 56 50 52Q44 56 34 58L32 62L30 58Q20 56 14 52Q8 56 6 52L12 46Q14 38 12 28Q6 22 8 18L18 22Q22 16 32 18Z';
    s += P(pelt, col, SW(2.2)) + HL('M18 24Q24 20 30 21L28 40Q20 42 16 46Q18 34 18 24Z', tint(col, .25));
    if (tiger) s += LN('M16 30l5 2M15 38l6 1M48 30l-5 2M49 38l-6 1M24 46l2 5M40 46l-2 5M28 26l1 4M36 26l-1 4', '#2e2420', 2.2);
    if (leo || c.k(/斑/)) { let d = ''; for (let i = 0; i < 18; i++) d += C(16 + (i * 7.7) % 32, 24 + (i * 5.3) % 28, 1.4, '#5a3a1a', NS); s += d; }
    const hk = tiger ? 'tiger' : wolf ? 'wolf' : lion || leo ? 'lion' : 'tiger';
    s += EM.head(hk, 32, 14, hk === 'wolf' ? 1.2 : 1.35, hk === 'lion' ? '#d8a850' : col, hk === 'wolf' ? -90 : 0);
    if (wolf) s += C(32, 15, 0, col);
    c.use('tigerHead'); c.use('lionHead'); c.use('furWrap');
    return s;
  }

  // ================================================================== 头盔、冠、帽（正面居中）==
  const plume = (x, y, h, col, lean) => P(D`M${x - 1.6} ${y}Q${x - 6 + lean} ${y - h * .5} ${x + lean * 1.6} ${y - h}Q${x + 2 + lean} ${y - h * .55} ${x + 1.6} ${y}Z`, col, SW(1.6)) + LN(D`M${x} ${y - 1}Q${x - 2 + lean * .6} ${y - h * .5} ${x + lean * 1.3} ${y - h + 2}`, shade(col, .35), .9);
  function helmFam(c) {
    const m = c.m, sh = c.shape, t = c.type;
    const metal = c.k(/青铜|铜/) ? MAT.bronze : c.k(/银/) || sh === 'helm-lion' ? '#d4dbe0' : c.k(/金/) ? MAT.gold : c.k(/皮/) ? '#8a5a34' : sh === 'helm-red' ? '#b8402c' : lift(mix(MAT.iron, '#8a96a2', .45), .22);
    const dk = shade(metal, .4), lt = tint(metal, .45);
    let s = '', top = '';
    const cone = c.k(/尖顶|尖盔|铁条拼/), galea = c.k(/高卢|宽护颈|横冠|百夫长/), nasal = c.k(/护鼻/);
    // 护颈
    if (c.k(/锁子/)) s += P('M15 34L49 34L53 52Q32 56 11 52Z', '#5a6068', SW(2)) + rows(c, { hw: y => 17 + (y - 34) * .22 }, 35, 52, 'mail', '#9aa4ae');
    else if (galea) s += P('M13 33Q32 36 51 33L58 40Q32 45 6 40Z', metal, SW(2)) + LN('M9 39.4Q32 43.4 55 39.4', dk, 1);
    else if (c.k(/毛皮|护耳/)) s += P(smc([[14, 32], [22, 34], [22, 50], [16, 52], [11, 44]]), '#b8925a', SW(1.8)) + P(smc([[50, 32], [42, 34], [42, 50], [48, 52], [53, 44]]), '#b8925a', SW(1.8));
    else if (!c.k(/顶钮|圆顶青铜|朴素/)) s += P('M14 35L50 35L54 51L10 51Z', metal, SW(2)) + rows(c, { hw: y => 17.5 + (y - 35) * .25 }, 36, 51, 'lamellar', metal, { h: 5, lace: m.acc });
    // 盔钵
    const bowl = cone ? 'M15 37C16 26 25 17 32 6C39 17 48 26 49 37Z' : galea ? 'M14 35C14 18 22 12 32 12C42 12 50 18 50 35Z' : 'M15 37C15 20 22 12 32 12C42 12 49 20 49 37Z';
    s += P(bowl, metal, SW(2.2));
    s += HL(cone ? 'M19 34C20 27 25 20 30.5 11L29 34Z' : 'M18.6 34C18.6 22 23 16 29 15L27 34Z', lt, .9);
    if (c.k(/小铁片|编成|纵长|竖|铆合|铁条/) || sh === 'helm-red') { let d = ''; for (const x of [-9, -3, 3, 9]) d += D`M${32 + x} ${cone ? 14 + Math.abs(x) : 14 + Math.abs(x) * .3}L${32 + x * 1.18} 36`; s += LN(d, dk, 1.1); let r = ''; for (const x of [-9, -3, 3, 9]) r += C(32 + x * 1.12, 31, .75, lt, NS); s += r; }
    if (galea) s += LN('M17 25Q32 20 47 25', dk, 1.8) + P('M15 34L22 34L23 48Q18 49 15 44Z', metal, SW(1.6)) + P('M49 34L42 34L41 48Q46 49 49 44Z', metal, SW(1.6)) + C(19, 39, .8, MAT.bronze, NS) + C(45, 39, .8, MAT.bronze, NS);
    // 额带 / 护鼻
    if (!galea) s += R(14.4, 33.5, 35.2, 4.4, sh === 'helm-red' ? MAT.gold : shade(metal, .12), 1, SW(1.7));
    if (nasal) s += R(30.6, 33, 2.8, 13, metal, .8, SW(1.5));
    // 顶饰
    if (c.k(/插缨|铁管|缨/) || sh === 'helm-red' || sh === 'helm-lion' || c.use('tassel')) top += R(30.4, 4.6, 3.2, 8, m.fit, .8, SW(1.5)) + plume(32, 5.6, 11, m.tassel, 3);
    else if (c.k(/顶钮|羽管/) || c.use('feathers')) top += R(30.6, 6.6, 2.8, 6, m.fit, .8, SW(1.4)) + (c.k(/羽/) || c.parts.has('feathers') ? EM.feather(32, 7.4, 12, 10, '#efe8da') : C(32, 6, 2.4, m.fit, SW(1.4)));
    else if (cone) top += C(32, 6, 1.8, m.fit, SW(1.3));
    if (galea && c.k(/横冠|横向/)) top += P('M10 15Q32 0 54 15Q52 19 32 13Q12 19 10 15Z', '#c0302a', SW(1.8)) + LN('M14 13Q32 4 50 13', '#7a1a14', 1);
    if (c.k(/双角|圆锥双角|角盔/)) top += P('M17 24Q8 18 6 6Q12 14 20 19Z', MAT.bronze, SW(1.7)) + P('M47 24Q56 18 58 6Q52 14 44 19Z', MAT.bronze, SW(1.7));
    const hk = sh === 'helm-lion' || c.has('lionHead') ? 'lion' : c.has('tigerHead') || sh === 'helm-red' ? 'tiger' : null;
    if (hk) { c.use('lionHead'); c.use('tigerHead'); s += EM.head(hk, 32, 27, .95, MAT.gold); }
    if (c.use('eagle')) s += EM.head('eagle', 32, 26, .8, MAT.gold);
    if (c.use('goldInlay')) s += LN('M17 33.6H47', MAT.gold, 1.2);
    if (c.use('furWrap')) s += P(smc([[13, 36], [32, 39], [51, 36], [52, 41], [32, 44], [12, 41]]), '#b8925a', SW(1.6));
    return s + top;
  }
  function crestFam(c) {
    const m = c.m, sh = c.shape;
    if (c.k(/盔|helm/) || sh === 'helm-lion' || c.k(/横向红鬃/)) return helmFam(c);
    let s = '';
    const band = (col, y) => R(13, y || 36, 38, 6, col, 2, SW(1.8)) + LN(D`M14 ${(y || 36) + 3}H50`, shade(col, .35), 1, 'stroke-dasharray="2 1.6"');
    if (sh === 'headscarf' || c.k(/红巾|帻/)) {
      return P('M14 40Q12 20 32 16Q52 20 50 40Q32 36 14 40Z', '#c0302a', SW(2.2)) + P('M44 26Q56 22 58 30Q54 34 46 32Z', '#c0302a', SW(1.6)) + P('M46 32Q52 42 48 52L44 50Q47 42 42 34Z', '#a8281e', SW(1.5)) + LN('M18 34Q32 28 46 34', '#7a1a14', 1.2) + HL('M18 30Q20 22 30 20Q22 25 21 32Z', '#e06048');
    }
    if (c.k(/武冠|笼冠|漆纱/) || c.k(/鹖/)) {
      s += P('M17 44L19 22Q32 14 45 22L47 44Z', '#4a4248', SW(2.2)) + LN('M21 26L43 26M20 32H44M19.6 38H44.4M26 18L25 44M32 16V44M38 18L39 44', '#7a7076', 1) + R(15, 42, 34, 5, '#3a3236', 1.2, SW(1.7));
      if (c.k(/鹖/)) s += P('M20 22Q14 10 18 2Q20 12 24 20Z', '#efe8da', SW(1.5)) + P('M44 22Q50 10 46 2Q44 12 40 20Z', '#2e2a2e', SW(1.5)) + LN('M18.2 6l2.4 1M45.8 6l-2.4 1', '#2e2a2e', 1.4);
      if (c.use('tassel') || c.k(/垂缨/)) s += EM.tassel(15, 46, 12, m.tassel, -1) + EM.tassel(49, 46, 12, m.tassel, 1);
      return s;
    }
    // 羽冠：藤箍 / 毡帽 + 羽
    const n = c.k(/五色/) ? 5 : c.k(/两根|各插/) ? 2 : c.k(/长羽/) ? 5 : 3;
    const cols = ['#c0302a', '#e0b030', '#3a8a5a', '#3a5aa8', '#efe8da'];
    let fe = '';
    for (let i = 0; i < n; i++) { const a = n === 2 ? (i ? 18 : -18) : -36 + i * (72 / (n - 1)); fe += EM.feather(32 + a * .25, 34, c.k(/长羽|长鸟羽/) ? 30 : 24, a, c.k(/五色/) ? cols[i] : c.k(/鹰/) ? (i % 2 ? '#5a4a3a' : '#efe8da') : i % 2 ? '#2e2a2e' : '#efe8da'); }
    if (c.k(/毡帽|折风|尖顶/)) s += fe + P('M18 44Q18 22 32 16Q46 22 46 44Z', c.k(/毡/) ? '#a88a5a' : '#d8ccb0', SW(2.2)) + R(16, 41, 32, 5, shade(c.k(/毡/) ? '#a88a5a' : '#d8ccb0', .3), 1.4, SW(1.6));
    else s += fe + band(c.k(/藤/) ? '#b8925a' : m.fit);
    if (c.use('goldInlay') || c.k(/金片/)) s += R(28, 37, 8, 4.4, MAT.gold, .6, SW(1.3));
    if (c.k(/贝片/)) s += C(32, 39, 2.6, '#efe8da', SW(1.3));
    if (c.use('boneParts') || c.k(/骨珠/)) { let d = ''; for (const x of [16, 22, 42, 48]) d += LN(D`M${x} 42v6`, INK, .9) + C(x, 49.6, 1.4, MAT.bone, SW(.8)); s += d; }
    if (c.use('eagle')) s += EM.head('eagle', 32, 30, .7, MAT.gold);
    c.use('feathers'); c.use('rattanWeave'); c.use('rings');
    return s;
  }
  function capFam(c) {
    const m = c.m, sh = c.shape;
    let s = '';
    if (c.k(/进贤冠|梁/)) {
      // 侧视：黑介帻 + 前高后低的展筩，几道梁
      const beams = c.k(/三梁|三道/) ? 3 : 1;
      s += P('M12 46Q12 34 22 30L44 30Q52 32 52 46Z', '#4a4248', SW(2.2)) + P('M20 31L38 8Q44 6 46 10L44 31Z', '#5a5258', SW(2)) + HL('M24 30L38 11L40 12L28 30Z', '#7a7278');
      let d = ''; for (let i = 0; i < beams; i++) d += D`M${24 + i * 6} 31L${40 + i * 1.6} ${10 + i * 1.5}`; s += LN(d, '#8a8288', 1.3);
      s += R(10, 44, 44, 5, '#3a3236', 1.4, SW(1.7)) + LN('M9 40L55 36.4', m.fit, 2.4) + C(55, 36.4, 1.6, m.fit, SW(1.1));
      if (c.use('tassel') || c.k(/冠缨/)) s += EM.tassel(14, 49, 10, MAT.gold, -1) + EM.tassel(50, 49, 10, MAT.gold, 1);
      return s;
    }
    if (c.k(/折风|弁/)) { s += P('M16 46Q20 20 32 8Q44 20 48 46Z', '#d8ccb0', SW(2.2)) + R(14, 43, 36, 5, '#a89878', 1.4, SW(1.6)) + EM.feather(20, 34, 18, -30, '#efe8da') + EM.feather(44, 34, 18, 30, '#2e2a2e'); c.use('feathers'); return s; }
    if (c.k(/头巾|缠头/) && c.k(/宝石|额前/)) {
      s += P('M12 42Q10 18 32 14Q54 18 52 42Q32 46 12 42Z', '#ece6da', SW(2.2)) + LN('M14 36Q32 24 50 36M13 30Q32 18 51 30M18 22Q32 30 46 20', '#b8b0a0', 1.3) + EM.gem(32, 30, 3.4, m.gem === '#3aa0c8' ? '#d8383a' : m.gem) + C(32, 22, 0, '#fff');
      c.use('gem'); return s;
    }
    if (c.k(/头箍|头巾与黑色/)) return P('M14 30Q14 14 32 13Q50 14 50 30L54 56L10 56Z', '#efe8da', SW(2.2)) + P('M22 30Q32 24 42 30L42 44Q32 48 22 44Z', '#d8b48a', SW(1.6)) + R(13, 22, 38, 5, '#2b2426', 2.4, SW(1.6)) + R(13, 28, 38, 3, '#2b2426', 1.4, SW(1.2)) + LN('M16 44L12 56M48 44L52 56', '#c8c0b0', 1);
    if (c.k(/尖顶毡帽|高尖顶|尖帽|高耸/)) {
      s += P('M18 46Q22 24 30 6Q36 4 36 10Q40 26 46 46Z', c.k(/毡/) ? '#c09868' : '#a8302a', SW(2.2)) + HL('M22 42Q25 26 30 10L30 42Z', '#ffffff', .18);
      if (c.k(/翻卷|帽檐/)) s += P(smc([[14, 44], [32, 40], [50, 44], [50, 50], [32, 47], [14, 50]]), '#8a6440', SW(1.8));
      else s += R(16, 43, 32, 5, '#5a4a86', 1.6, SW(1.6)) + P('M16 46Q12 54 16 58L21 57L21 47Z', '#a8302a', SW(1.5)) + P('M48 46Q52 54 48 58L43 57L43 47Z', '#a8302a', SW(1.5));
      return s;
    }
    // 纶巾 / 缠头布
    const col = c.k(/白/) ? '#efe8da' : c.k(/青/) ? '#4f7f86' : m.cloth;
    s += P('M14 42Q12 20 32 16Q52 20 50 42Q32 38 14 42Z', col, SW(2.2)) + LN('M16 34Q32 26 48 34M18 26Q32 20 46 26', shade(col, .3), 1.2) + P('M46 30Q52 34 54 50L50 50Q49 38 44 34Z', col, SW(1.6)) + P('M44 32Q46 44 42 54L39 52Q42 44 40 34Z', shade(col, .1), SW(1.5)) + C(45, 30, 2.6, shade(col, .15), SW(1.4));
    return s;
  }
  function crownFam(c) {
    const m = c.m, sh = c.shape, G0 = MAT.gold, Gs = shade(G0, .3), Gl = tint(G0, .5);
    let s = '';
    if (sh === 'wreath' || c.k(/月桂|橄榄/)) {
      const leaf = sh === 'wreath' || c.k(/橄榄/) ? '#8aa070' : G0;
      let d = ''; for (let i = 0; i < 9; i++) { const a = Math.PI * (.95 + i * .135); for (const sd of [-1, 1]) { const x = 32 + sd * Math.cos(a) * 19 * -1, y = 34 + Math.sin(a) * 12 * -1; d += G(T(x, y, 1, sd * (i * 16 - 70)), E(0, 0, 2.2, 4.6, i % 2 ? leaf : tint(leaf, .2), SW(1.2))); } }
      s += E(32, 36, 19, 12, 'none', 'stroke="' + shade(leaf, .4) + '" stroke-width="2.4"') + d + P('M29 48l-3 8 4-2 2 3 2-3 4 2-3-8Z', '#c0302a', SW(1.3));
      return s;
    }
    if (sh === 'crown-buyao' || c.k(/鹿角|步摇/)) {
      s += R(14, 40, 36, 7, G0, 2, SW(1.8)) + OL('M24 40Q22 28 16 22M22 32L28 24M40 40Q42 28 48 22M42 32L36 24M32 40V16M32 26L38 20M32 26L26 20', G0, 2.2);
      let d = ''; for (const p of [[16, 21], [28, 23], [48, 21], [36, 23], [32, 14], [38, 19], [26, 19], [20, 27], [44, 27]]) d += LN(D`M${p[0]} ${p[1]}v2`, INK, .8) + E(p[0], p[1] + 4, 2, 2.8, Gl, SW(1));
      return s + d + LN('M16 43.5H48', Gs, 1);
    }
    if (sh === 'crown-trees') {
      s += R(12, 42, 40, 7, G0, 2, SW(1.8));
      for (const x of [18, 32, 46]) s += OL(D`M${x} 42V${x === 32 ? 14 : 20}M${x} ${x === 32 ? 26 : 30}l-5-5M${x} ${x === 32 ? 26 : 30}l5-5M${x} ${x === 32 ? 20 : 25}l-4-3M${x} ${x === 32 ? 20 : 25}l4-3`, G0, 2);
      let d = ''; for (const p of [[13, 25], [23, 25], [27, 21], [37, 21], [14, 22], [22, 22], [42, 22], [50, 22], [41, 25], [51, 25], [32, 12]]) d += C(p[0], p[1], 1.6, Gl, SW(.9));
      return s + d + C(32, 45.5, 1.8, '#3aa0c8', SW(1));
    }
    if (c.k(/叶形|金叶/)) { let d = ''; for (let i = 0; i < 7; i++) { const x = 15 + i * 5.6, h = 16 - Math.abs(i - 3) * 2.4; d += P(D`M${x - 3} 42Q${x - 3.4} ${42 - h * .6} ${x} ${42 - h}Q${x + 3.4} ${42 - h * .6} ${x + 3} 42Z`, i % 2 ? G0 : Gl, SW(1.4)); } return d + R(12, 40, 40, 8, G0, 2, SW(1.8)) + LN('M14 44H50', Gs, 1, 'stroke-dasharray="1 2"'); }
    if (c.k(/塔|顶如塔/) || c.use('stupa')) { s += P('M16 46L18 30L24 26L32 10L40 26L46 30L48 46Z', G0, SW(2.2)) + LN('M20 34H44M26 24L32 18L38 24', Gs, 1.3) + R(14, 44, 36, 6, G0, 2, SW(1.8)); let d = ''; for (const x of [20, 26, 32, 38, 44]) d += C(x, 40, 1.4, '#f4efe4', SW(.8)); return s + d + EM.gem(32, 34, 2.6, '#d8383a'); }
    if (c.k(/圆顶|提亚拉/)) {
      s += P('M16 46Q14 20 32 14Q50 20 48 46Z', '#2c4f9e', SW(2.2)) + LN('M20 30Q32 24 44 30', '#c9a24e', 1.6) + R(14, 42, 36, 6, G0, 2, SW(1.8)) + EM.star4(26, 34, 2.6, '#f4efe4') + EM.star4(38, 34, 2.6, '#f4efe4') + P('M30 20Q32 14 34 20L32 26Z', G0, SW(1.2));
      let d = ''; for (let x = 18; x <= 46; x += 4) d += C(x, 45, 1.1, '#f4efe4', SW(.7)); return s + d;
    }
    if (c.k(/日月纹|金片冠/)) return P('M12 46L12 28L20 22L26 28L32 16L38 28L44 22L52 28L52 46Z', G0, SW(2.2)) + HL('M14 44L14 29L20 24.6L20 44Z', Gl) + C(32, 34, 5.4, '#e05a2a', SW(1.4)) + EM.crescent(32, 34, 3.6, '#f4efe4', -90) + LN('M14 42H50', Gs, 1, 'stroke-dasharray="1 2"') + C(20, 28, 1.3, '#3aa0c8', SW(.8)) + C(44, 28, 1.3, '#3aa0c8', SW(.8));
    // 高冠，后垂飘带（贵霜）
    s += P('M42 40Q52 46 54 58L50 58Q48 48 40 44ZM22 40Q12 46 10 58L14 58Q16 48 24 44Z', c.cult === 'kushan' ? '#d8b04a' : m.tassel, SW(1.6));
    s += P('M16 44L17 18L24 24L32 12L40 24L47 18L48 44Z', G0, SW(2.2)) + HL('M19 40L19.6 23L24 27L24 40Z', Gl);
    s += R(14, 40, 36, 7, G0, 2, SW(1.8)) + EM.gem(32, 30, 3.2, m.gem) + C(24, 43.5, 1.4, '#d8383a', SW(.8)) + C(40, 43.5, 1.4, '#3aa0c8', SW(.8));
    c.use('gem'); c.use('ribbons');
    return s;
  }
  function maskFam(c) {
    const m = c.m, sh = c.shape;
    if (sh === 'helm-gladiator') {
      return P('M14 46Q12 18 32 12Q52 18 50 46Z', MAT.bronze, SW(2.2)) + P('M6 44Q32 52 58 44L56 50Q32 58 8 50Z', MAT.bronze, SW(1.8)) + R(21, 24, 22, 20, '#3a2e2a', 3, SW(1.6)) +
        LN('M24 24V44M28 24V44M32 24V44M36 24V44M40 24V44M21 29H43M21 34H43M21 39H43', MAT.bronze, 1.2) + P('M30 12Q32 2 34 12Z', MAT.bronze, SW(1.4)) + plume(32, 8, 8, m.tassel, -2) + HL('M17 40Q16 24 26 16Q20 26 20 40Z', tint(MAT.bronze, .45));
    }
    if (sh === 'helm-mask') {
      return P('M14 30Q14 10 32 9Q50 10 50 30L50 40Q50 56 32 58Q14 56 14 40Z', MAT.gold, SW(2.2)) + P(smc([[16, 22], [24, 12], [32, 16], [40, 12], [48, 22], [46, 14], [32, 8], [18, 14]]), '#b8862e', SW(1.4)) +
        P('M21 30Q25 27 29 30Q25 32 21 30ZM35 30Q39 27 43 30Q39 32 35 30Z', '#2a2022', SW(1)) + LN('M32 31V40M29 41Q32 43 35 41M27 47Q32 49 37 47', shade(MAT.gold, .45), 1.2) + HL('M17 34Q17 18 26 13Q21 22 21 34Z', tint(MAT.gold, .5)) + (c.use('lionHead') ? '' : '');
    }
    // 苏维汇发髻
    return P('M18 40Q16 16 32 14Q46 16 46 36Q44 50 32 54Q20 52 18 40Z', '#e0b896', SW(2.2)) + P('M17 34Q14 12 32 10Q48 12 47 30Q44 20 34 18Q24 18 20 30Z', '#b07a3a', SW(1.8)) +
      P(smc([[40, 14], [50, 6], [56, 12], [52, 20], [46, 20]]), '#b07a3a', SW(1.8)) + LN('M46 16Q50 12 53 14M44 12Q48 8 52 9', '#7a4e22', 1.2) + C(26, 34, 1.2, INK, NS) + C(38, 34, 1.2, INK, NS) + LN('M29 44Q32 45.5 35 44', '#8a5a3a', 1.2);
  }

  // ================================================================== 坐骑（侧面朝右：马 / 小马 / 战马 / 骆驼 / 象 / 战车 / 神兽）==
  const COAT = [[/枣红|枣骝|骝/, '#8e3d22'], [/栗/, '#9a5530'], [/青骢/, '#8d969c'], [/灰斑|灰/, '#a3a6a8'], [/白|素/, '#efe9de'], [/黑|乌|玄/, '#544a4c'],
    [/金色|金黄|金|黄/, '#d39a46'], [/赤|红/, '#b4442a'], [/褐|棕/, '#7b5232']];
  function coatOf(look) {
    const s = String(look || '').replace(/(黑|白|红|金|黄|长)?鬃/g, '');
    const mt = s.match(/(枣红|枣骝|骝|栗|青骢|灰斑|灰|白|素|黑|乌|玄|金色|金黄|金|黄|赤|红|褐|棕)[色斑]?小?(马|驼|象)(?!衣|鞍|尾|面|胸|衔|具)/);
    if (mt) for (const [re, col] of COAT) if (re.test(mt[1])) return col;
    return null;
  }
  const clothOf = (look, dflt) => { const t = after(look, /(五色|彩|朱红|红|赤|紫|青|蓝|绿|黄|金|白|黑)[^、，。]{0,2}(鞍鞯|鞍|毡|鞯|马衣|毛毯|毯|锦)/); return t ? (/五色|彩/.test(t) ? 'multi' : colorWord(t, dflt)) : dflt; };
  function resample(ps, n) {
    const out = [], L = [0];
    for (let i = 1; i < ps.length; i++) L.push(L[i - 1] + Math.hypot(ps[i][0] - ps[i - 1][0], ps[i][1] - ps[i - 1][1]));
    for (let k = 0; k < n; k++) {
      const d = L[L.length - 1] * k / (n - 1); let i = 1;
      while (i < L.length - 1 && L[i] < d) i++;
      const t = (d - L[i - 1]) / ((L[i] - L[i - 1]) || 1);
      out.push([lerp(ps[i - 1][0], ps[i][0], t), lerp(ps[i - 1][1], ps[i][1], t)]);
    }
    return out;
  }
  // 鬃毛：沿颈脊向外（左上）垂下的一排尖簇；dv 为整体飘向（风 / 下垂）
  function maneD(cr, base, dv, n) {
    const ps = resample(cr, n || 7), N = ps.length, inn = [], out = [], notch = [];
    const nrm = i => { const a = ps[Math.max(0, i - 1)], b = ps[Math.min(N - 1, i + 1)]; let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; };
    for (let i = 0; i < N; i++) {
      const p = ps[i], o = nrm(i), t = i / (N - 1), L = base * (1 - .3 * t);
      inn.push([p[0] - o[0] * 1.3, p[1] - o[1] * 1.3]);
      out.push([p[0] + o[0] * L + dv[0] * (.4 + t), p[1] + o[1] * L + dv[1] * (.4 + t)]);
      if (i) { const q = [(p[0] + ps[i - 1][0]) / 2, (p[1] + ps[i - 1][1]) / 2]; notch.push([q[0] + o[0] * L * .42 + dv[0] * .3, q[1] + o[1] * L * .42 + dv[1] * .3]); }
    }
    let d = 'M' + pt(inn[0]);
    for (let i = 1; i < N; i++) d += 'L' + pt(inn[i]);
    for (let i = N - 1; i >= 0; i--) { d += 'L' + pt(out[i]); if (i) d += 'L' + pt(notch[i - 1]); }
    return d + 'Z';
  }
  function hoofD(ps, k) {
    k = k || 1;
    const a = ps[ps.length - 2], e = ps[ps.length - 1];
    let dx = e[0] - a[0], dy = e[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    const nx = -dy, ny = dx;
    return poly([[e[0] + nx * 1.6 * k, e[1] + ny * 1.6 * k], [e[0] - nx * 1.6 * k, e[1] - ny * 1.6 * k], [e[0] - nx * 2.4 * k + dx * 2.6 * k, e[1] - ny * 2.4 * k + dy * 2.6 * k], [e[0] + nx * 1.7 * k + dx * 2.6 * k, e[1] + ny * 1.7 * k + dy * 2.6 * k]]);
  }
  const HORSE = {
    body: [[13.6, 28.5], [16.5, 25.6], [23, 26], [30, 27], [36, 25.8], [40, 23.2], [43.5, 18.8], [46.6, 14.2], [49.2, 12.8], [51.2, 17], [50.4, 21.5], [47.6, 27.5], [46.8, 33.2], [44.6, 38.4], [38, 40.6], [30, 41], [22.5, 40.3], [17.4, 38.4], [14, 34]],
    head: [[47.8, 12.2], [50.6, 10.6], [53.6, 12.4], [56.6, 17], [58.8, 21.4], [59.6, 24.2], [58.4, 26.4], [55.6, 26.2], [52.6, 23.6], [49.6, 20.6], [47.4, 16.4]],
    dish: [[47.8, 12.2], [50.6, 10.6], [53.4, 12.6], [55.4, 16.8], [57.8, 20.6], [59.8, 23.6], [58.8, 25.8], [55.8, 25.6], [52.6, 23.4], [49.6, 20.6], [47.4, 16.4]],
    crest: [[49.6, 11.2], [47, 13.4], [44, 17.8], [40.8, 22.2], [36.6, 25.2]],
    // 腿：[远前, 远后, 近前, 近后]
    legs: {
      stand: [[[40.2, 37], [39.6, 43], [39.2, 47.6], [39.4, 52.6], [39.8, 55]], [[23.8, 37.4], [23.2, 43], [24.4, 47.4], [24.8, 52.6], [25.2, 55]], [[44.2, 36.4], [44.8, 42.4], [44.6, 47.6], [44.8, 52.6], [45.4, 55]], [[19.4, 36], [16.8, 42.4], [18.6, 47], [19.2, 52.6], [19.6, 55]]],
      walk: [[[40.2, 37], [38.8, 43], [37.6, 47.6], [37.2, 52.6], [37.4, 55]], [[23.8, 37.4], [24.6, 43], [26.6, 47], [27.4, 52.6], [28, 55]], [[44.2, 36.4], [46.4, 42], [47.8, 46.4], [46.8, 50.2], [47.8, 52.4]], [[19.4, 36], [15.6, 42], [16.4, 46.8], [16, 52.6], [16, 55]]],
      pace: [[[40.2, 37], [41.8, 42.6], [43.4, 46.6], [42.6, 50.4], [43.6, 52.6]], [[23.8, 37.4], [22, 43], [23.6, 47], [23.4, 52.4], [24, 54.8]], [[44.2, 36.4], [44, 42.4], [42.8, 47.4], [42.4, 52.6], [42.6, 55]], [[19.4, 36], [18.4, 42], [21.2, 46.2], [22.2, 50.2], [23.6, 52]]],
      gallop: [[[40.2, 37], [43, 42.6], [40.6, 46.2], [38.6, 47], [37.4, 49]], [[23.8, 37.4], [21.6, 43], [24.6, 46.6], [23.2, 50], [23.6, 52]], [[44.2, 36.4], [48, 41.6], [52.6, 43.2], [56, 45.6], [57.6, 47.2]], [[19.4, 36], [14.4, 40.6], [10.4, 44.6], [7.6, 47.2], [6.2, 48.8]]],
      leap: [[[40.2, 37], [43.8, 41.6], [41.4, 45.4], [39.8, 46.2], [39.2, 47.8]], [[23.8, 37.4], [19.2, 42.2], [15.4, 45.6], [12.4, 48], [11.2, 49.4]], [[44.2, 36.4], [48.4, 40.4], [46, 44.4], [44.4, 45.4], [43.8, 47]], [[19.4, 36], [14.6, 40.4], [10.2, 43.6], [6.8, 46], [5.4, 47.6]]],
    },
    tail: {
      hang: 'M15 27.6Q8.6 28.6 8 36Q7.6 43 10.4 48.6Q12 45 12.2 40Q12.6 33 15.6 30Z',
      long: 'M15 27.6Q7.6 28.4 7 37Q6.6 46 9.4 52.6Q11.4 48 11.6 42Q12 33 15.6 30Z',
      high: 'M15.4 27.2Q10 21.2 6.4 25.6Q4.4 30.4 6.4 37Q8 31.4 9.8 29.8Q12.4 28.6 15 30.2Z',
      flow: 'M15.2 27.4Q8 24.4 2.4 26.8Q6 29.4 4.4 33.4Q10 31.8 15 30.6Z',
      knot: 'M15 27.6Q11.2 28.2 10.6 31.6Q10.6 34 12.2 35Z',
    },
    fw: [6, 4.4, 3.3, 2.9, 3.1], hw: [7.6, 5.4, 3.4, 2.9, 3.1],
  };
  // o：{ coat, mane, pose, pony, tail, maneLen, dv, tack, cloth, trim, saddle, saddleKind, bridle, danglu, socks, blaze, star, dapple, hoof, sil, pre, extra, lookBack, horn, head }
  function horse(c, o) {
    const coat = o.coat, mane = o.mane || '#2e2626', pony = o.pony, jit = o.jit || 0;
    const legs = (HORSE.legs[o.pose] || HORSE.legs.stand).map((L, li) => L.map((p, i) => [p[0] + (i ? jit * (li % 2 ? 1 : -1) * i * .25 : 0), pony ? 36 + (p[1] - 36) * .74 : p[1]]));
    const legW = li => li % 2 ? HORSE.hw : HORSE.fw;
    const hp = o.head === 'dish' ? HORSE.dish : HORSE.head;
    const headG = body => o.lookBack ? G('translate(95 -4.5) scale(-1 1)', body) : body;
    const dv = o.dv || [0, 1.2];
    const maneP = maneD(HORSE.crest, o.maneLen || 4, dv, o.maneLen > 5 ? 8 : 7);
    const tailP = HORSE.tail[o.tail] || HORSE.tail.hang;
    const earF = 'M48.4 12L46.6 7.2Q48.8 7.8 49.8 11.6Z', earN = 'M49.6 11.8L48.8 6.2Q50.8 7.4 51.6 11.2Z';
    if (o.sil) {
      let d = legs.map((L, li) => band(L, legW(li)) + hoofD(L)).join('') + tailP + smc(HORSE.body) + maneP;
      const hd = smc(hp) + earF + earN;
      return P(d, o.sil, NS) + headG(P(hd, o.sil, NS));
    }
    const dk = shade(coat, .26), hoof = o.hoof || '#3d3436', white = '#f2ede4';
    const socks = o.socks || [];
    let s = o.pre || '';
    // 远侧两腿（暗）
    for (const li of [0, 1]) {
      s += P(band(legs[li], legW(li)), dk, SW(1.6));
      if (socks.includes(li)) s += P(band(legs[li].slice(2), legW(li).slice(2)), shade(white, .15), SW(1.3));
      s += P(hoofD(legs[li]), shade(hoof, .2), SW(1.4));
    }
    // 尾
    s += P(tailP, mane, SW(1.6)) + (o.tail === 'knot' ? C(11.4, 35.6, 1.9, mane, SW(1.3)) + P('M10.4 36.8Q8.6 41 10 44.6Q12.2 42 12.4 37.2Z', mane, SW(1.4)) : '') +
      LN(o.tail === 'flow' ? 'M13 28.6Q8 27.4 4.6 28.2M13.4 30Q9 30 6.4 31.4' : o.tail === 'high' ? 'M13 28.4Q9.4 26 7.4 28.4M12.8 29.6Q9.8 29.4 8.4 32.4' : 'M13.4 29.4Q10.6 32 10 40M12.6 31.4Q11.6 36 11.4 42', shade(mane, .4), .9);
    // 近侧两腿
    for (const li of [2, 3]) {
      s += P(band(legs[li], legW(li)), coat, SW(1.7));
      if (socks.includes(li)) s += P(band(legs[li].slice(2), legW(li).slice(2)), white, SW(1.3));
      s += P(hoofD(legs[li]), hoof, SW(1.4));
    }
    // 身、颈
    s += headG(P(earF, dk, SW(1.4)));
    s += P(smc(HORSE.body), coat, SW(2));
    s += HL('M17.6 37.4Q30 42.2 44.2 38.2Q45.6 35.6 46.6 32.4Q40 37.6 30 38.4Q22 38.6 17 35.8Z', shade(coat, .16));
    s += HL('M17.6 27.4Q28 27.8 36.2 26.8Q40.4 24.6 43.4 20.4Q41.6 25.4 36.2 28.2Q28 29.8 17.4 28.8Z', tint(coat, .26)) + E(19.4, 31, 3.4, 2.4, tint(coat, .16), NS);
    s += LN('M41.4 27Q39.6 32 42 36.4M21.4 32.6Q23.6 35.6 22.6 38.4', shade(coat, .34), 1);
    if (o.dapple) { let d = ''; for (let i = 0; i < 11; i++) d += C(18 + (i * 6.7) % 26, 29 + (i * 4.3) % 9, 1.1 + (i % 3) * .3, 'none', 'stroke="' + tint(coat, .45) + '" stroke-width="1"'); s += d; }
    if (o.under) s += o.under;
    // 头
    let h = P(smc(hp), coat, SW(2)) + P('M47.9 13.2L49.8 12.6L50.6 17.6L49.4 20L47.9 19.6L47.4 16.4Z', coat, NS) +
      LN('M52.6 23.4Q49.8 21.8 49.6 18.2', shade(coat, .38), 1.1) + HL('M50.8 11.8Q53.4 12.4 55.6 16.6Q53 14.6 50.4 13.6Z', tint(coat, .35));
    if (o.blaze) h += P('M53.6 13.6Q55.4 15.8 57.6 20.4Q58.6 22.6 57.4 23Q55.6 19 53.2 14.8Z', white, NS);
    if (o.star) h += P('M54 13.4L55.2 15L54 16.6L52.8 15Z', white, NS);
    h += C(53, 15.2, 1.1, INK, NS) + C(52.7, 14.8, .35, '#fff', NS) + LN('M57.4 22.4q1 .2 1.1 1.5M57.2 25.6L59.2 25.3', shade(coat, .55), 1);
    if (o.horn) h += P('M51.6 12L56 3.6Q55.4 8 53.8 12.6Z', o.horn, SW(1.4)) + LN('M52.8 10.4L54.4 10M53.6 8.4L55 8', shade(o.horn, .4), .8);
    if (o.bridle !== false && o.tack !== false) {
      const st = o.strap || '#4a3328', fit = o.fit || MAT.bronze;
      h += LN('M50.2 12.4Q51.6 18 54.4 22.8M53.8 20.2Q56.2 21.3 58.7 21.3M50.6 20.4Q52.6 21 54.2 22.4', st, 1.5) + C(55.6, 24.1, 1.25, fit, SW(1)) + C(50.3, 12.6, .9, fit, SW(.8));
      if (o.danglu) h += P('M54.2 13.2L56.4 16.4L55.6 19L53.6 17Z', fit, SW(1.1)) + C(55, 16.2, .55, tint(fit, .5), NS);
    }
    // 鬃、额发
    h += P(maneP, mane, SW(1.6)) + LN(maneD(HORSE.crest, (o.maneLen || 4) * .55, [dv[0] * .5, dv[1] * .5], 7).replace(/Z$/, ''), shade(mane, .4), .8, 'stroke-dasharray="2 2.6"');
    h += P('M50.2 10.8Q53.4 11.4 54.2 15.2Q52.4 14.2 50.4 13.4Z', mane, SW(1.2));
    h += P(earN, coat, SW(1.4)) + LN('M50.1 10.2L49.6 7.6', shade(coat, .4), .8);
    s += headG(h);
    // 鞍具
    if (o.tack !== false) {
      const st = o.strap || '#4a3328', fit = o.fit || MAT.bronze;
      if (o.reins !== false) s += LN(o.lookBack ? 'M39.4 25.6Q36 18 39.6 20.4' : 'M55.4 24.4Q48 31.6 38.6 26.6', st, 1.2);
      s += LN('M38.6 29Q43 30.8 47 31.6M24.6 28.2Q19 27.6 15.4 28.4', st, 1.6);
      if (o.cloth) {
        const cl = o.cloth === 'multi' ? '#c8382c' : o.cloth, tr = o.trim || fit;
        s += P('M24.2 26.4Q31 27.4 37.6 25.4Q39.6 31 38.4 36.8Q31 38.2 24.8 37.4Q23 31.6 24.2 26.4Z', cl, SW(1.6)) + LN('M25 35.6Q31 36.6 37.6 35.2', tr, 1.3);
        if (o.cloth === 'multi') s += LN('M24.6 29.4Q31 30.4 38.2 28.4', '#3a5aa8', 1.6) + LN('M24.4 32.2Q31 33.2 38.4 31.4', '#d8b04a', 1.6) + LN('M24.6 34.6Q31 35.4 38.4 33.8', '#3f8a5a', 1.6);
        else if (o.clothPat) s += o.clothPat;
      }
      if (o.saddle) {
        s += P('M25.6 26.8Q25.2 22.6 27.6 22.6Q29 25.4 32 25.6Q34.8 25.4 36.2 22.2Q38.6 22.4 38 26Q31.6 28.2 25.6 26.8Z', o.saddle, SW(1.6)) + HL('M27 23.6Q28.4 25.8 31.6 26.4L27.6 26.4Z', tint(o.saddle, .3));
        if (o.saddleKind === 'roman') s += C(26.4, 22.2, 1.4, o.saddle, SW(1.2)) + C(28.4, 22.8, 1.1, o.saddle, SW(1.1)) + C(37.6, 21.8, 1.4, o.saddle, SW(1.2)) + C(35.6, 22.4, 1.1, o.saddle, SW(1.1));
        s += P('M30.6 37.2L32.4 37.2L32.2 40.8L30.8 40.8Z', st, SW(1));
      }
    }
    if (o.extra) s += o.extra;
    return s;
  }
  // 物品文字 → 马的各项参数
  function horseOpts(c) {
    const m = c.m, look = c.look, kw = c.kw + '|' + look;
    const nat = m.native;
    const coats = ['#8e3d22', '#9a5530', '#6e4a32', '#c09058', '#3d3634', '#8e3d22', '#a3a6a8'];
    let coat = coatOf(look) || (!nat ? m.main : coats[c.ri(coats.length)]);
    if (lum(coat) < .3 && hsl(coat)[1] < .25) coat = '#544a4c';   // 黑马在深色底板上要看得见
    const mm = after(look, /(黑|白|红|金|黄)鬃/);
    const mane = mm ? colorWord(mm, '#2e2626') : lum(coat) > .62 ? mix(coat, '#b8b0a6', .45) : /金|黄/.test(look) && lum(coat) > .4 ? '#f0e0b0' : lum(coat) < .2 ? '#1f1a1c' : '#2e2626';
    const o = {
      coat, mane, pose: c.pick(['stand', 'stand', 'walk']), jit: c.rr(-1, 1), tail: 'hang', maneLen: 4,
      cloth: clothOf(look, c.pick([m.cloth, m.acc, m.wrap])), trim: m.fit, saddle: c.pick(['#4a3a36', '#7b4e2e', '#5a3a2a']), fit: m.fit,
      strap: c.pick(['#4a3328', '#5a3a2a', '#3a2c28']),
      socks: c.r() < .4 ? [c.pick([2, 3]), c.ri(4)] : [], blaze: c.r() < .3, star: false,
    };
    if (/长鬃|鬃毛/.test(look)) { o.maneLen = 6.4; o.tail = 'long'; }
    if (/蒙古|矮壮|小马|矮小/.test(look) || c.shape === 'pony') o.pony = true;
    if (/凹面|高翘/.test(look)) { o.head = 'dish'; o.tail = 'high'; }
    if (/马尾打结/.test(look)) o.tail = 'knot';
    if (/灰斑|斑/.test(look)) o.dapple = true;
    if (/当卢|马面/.test(look) || (c.cult === 'han' && c.r() < .5)) o.danglu = true;
    if (/四角鞍桥/.test(look)) o.saddleKind = 'roman';
    if (/溜蹄/.test(look)) o.pose = 'pace';
    if (/修长|轻快|骏马/.test(look)) o.pose = 'walk';
    if (/马衔|铜/.test(look)) o.fit = MAT.bronze;
    if (/金饰|鎏金/.test(look) || c.has('goldInlay')) o.fit = MAT.gold;
    if (/不用辔|无辔/.test(look + c.it.name)) { o.tack = false; o.under = P('M42.6 19.4Q46.8 21 48.6 26.4L46.4 27.6Q45 23 41.2 21.4Z', MAT.wood, SW(1.4)) + LN('M43.6 20.6Q46 22 47.2 26', tint(MAT.wood, .35), .8); }
    // 部件
    const ex = [];
    if (c.use('tassel') || /红缨/.test(look)) ex.push(EM.tassel(51.8, 22.4, 7.4, m.tassel, -.6));
    if (c.use('feathers') || /饰羽/.test(look)) ex.push(EM.feather(50.6, 10.6, 8.6, -14, '#efe6d0') + EM.feather(51.4, 10.8, 7.6, 6, m.acc));
    if (c.use('gem') || /赤玉/.test(look)) { for (const p of [[45.8, 12.2], [42.6, 16.6], [39.4, 21]]) ex.push(EM.gem(p[0], p[1], 1.5, '#d8383a')); }
    if (c.use('goldInlay') || /金饰/.test(look)) { for (const p of [[46, 12.4], [43, 16.6], [39.8, 21]]) ex.push(C(p[0], p[1], 1.3, MAT.gold, SW(.9))); }
    if (/编辫/.test(look)) { o.maneLen = 3; for (const p of [[47.6, 12], [45.4, 14.6], [43.4, 17.8], [41.2, 21], [38.6, 23.8]]) ex.push(C(p[0] - 1.4, p[1] - 1.2, 1.5, o.mane, SW(1.1))); }
    if (c.use('lionHead')) ex.push(EM.head('lion', 46.6, 31.6, .46, MAT.gold));
    if (c.shape === 'warhorse' || /甲/.test(look)) {
      if (/马衣/.test(look)) {
        const cl = clothOf(look, m.acc), cap = 'M16.6 26.6Q28 27.2 38 24.8Q41.6 23 43.8 19.8Q46.6 26 46.4 33Q45 39.6 41.4 42.4Q40 44 38.6 42.4Q37.2 44 35.8 42.6Q34.4 44.2 33 42.8Q31.6 44.4 30.2 43Q28.8 44.4 27.4 43Q26 44.4 24.6 42.8Q23.2 44.2 21.8 42.6Q20.4 43.8 19 42Q15.4 40 14.6 34Q14.6 29 16.6 26.6Z';
        o.under = (o.under || '') + P(cap, cl, SW(1.8)) + LN('M17 40.4Q30 42.6 41 40.6', m.fit, 1.4) + LN('M43 22Q46 28 45 35', m.fit, 1.4) + HL('M18 28Q28 28.6 37.6 26.4Q40.4 25 42.4 22.8Q40 27.8 36 29.6Q27 31 18 30.2Z', tint(cl, .3));
        o.cloth = null;
      } else {
        o.under = (o.under || '') + P('M42.8 24.2Q48.6 26 48 33.4Q46.6 39.6 42 40.6Q39.8 32 42.8 24.2Z', /皮甲/.test(look) ? MAT.leather : m.fit === MAT.gold ? '#8a7a5a' : '#7b5a3a', SW(1.6)) +
          LN('M43.2 28.4Q46 29.4 47.4 31.4M42.8 32.6Q45.6 33.4 47.2 35.2M42.6 36.6Q44.6 37.2 45.6 38.6', shade(MAT.leather, .4), 1);
        if (/马面|铜饰/.test(look)) o.danglu = true;
      }
    }
    o.extra = ex.join('');
    return o;
  }
  function horseFam(c) {
    const o = horseOpts(c);
    const tr = o.pony ? 'translate(0 3.6)' : '';
    const sh = E(32, 57.6, 18, 1.7, '#000', NS + ' opacity=".28"');
    return sh + G(tr, horse(c, o));
  }
  // 名马与异形：马首、奔马、残影、跃溪、回首神兽、白马义从
  function horseSpecial(c) {
    const o = horseOpts(c), sh = c.shape;
    if (sh === 'horse-head') return horseBust(c, o);
    if (sh === 'horse-gallop') {
      o.pose = 'gallop'; o.tail = 'flow'; o.dv = [-2.4, -.4]; o.maneLen = 5; o.mane = c.m.second; o.fit = MAT.gold; o.cloth = o.cloth && c.m.second;
      let drops = '';
      for (let i = 0; i < 7; i++) { const x = 5 + i * 3.6 + c.rr(-1, 1), y = 20 + (i * 7) % 13; drops += P(D`M${x} ${y - 2.2}Q${x + 1.5} ${y} ${x} ${y + 1}Q${x - 1.5} ${y} ${x} ${y - 2.2}Z`, i % 2 ? '#d8432a' : '#f0b040', SW(.8)); }
      return drops + G('rotate(-7 32 36) translate(0 -2)', horse(c, o)) + EM.cloud(18, 55, 1, '#f4ead8') + EM.cloud(46, 57, .85, '#f4ead8');
    }
    if (sh === 'horse-shadow') {
      o.pose = 'gallop'; o.tail = 'flow'; o.dv = [-2.4, -.4]; o.maneLen = 5; o.mane = '#14121a'; o.blaze = false; o.socks = [];
      const sil = horse(c, Object.assign({}, o, { sil: c.m.second }));
      return G('translate(-15 1) rotate(-6 32 36)', sil, OP(.22)) + G('translate(-7.5 0) rotate(-6 32 36)', sil, OP(.42)) + G('rotate(-6 32 36) translate(1 -1)', horse(c, o));
    }
    if (sh === 'horse-leap') {
      o.pose = 'leap'; o.tail = 'flow'; o.dv = [-2.4, .2]; o.star = true; o.blaze = false; o.coat = c.m.main;
      const water = P('M2 56Q10 50 18 55T34 55T50 55T64 54V64H2Z', '#2a6a8a', SW(1.6)) + LN('M4 59q4-3 8 0t8 0M28 60q4-3 8 0t8 0M46 59q4-3 8 0', '#c0e8ff', 1.2) + LN('M14 52q2-3 5-1M44 51q2-3 5-1', '#c0e8ff', 1.2);
      return water + G('rotate(-16 32 34) translate(1 -7)', horse(c, o));
    }
    if (sh === 'beast') {
      Object.assign(o, { coat: c.m.main, mane: c.m.second, hoof: c.m.third, lookBack: true, horn: '#d8c08a', tack: false, maneLen: 6, tail: 'long', socks: [], blaze: false, pose: 'walk', pony: false });
      let fx = '';
      for (const L of [HORSE.legs.walk[2], HORSE.legs.walk[3]]) { const e = L[L.length - 2]; fx += EM.curl(e[0] - 1, e[1] - 2, .7, c.m.second, 1.4); }
      o.extra = EM.curl(26, 33, .9, tint(c.m.second, .2), 1.4) + EM.curl(37, 31, .7, tint(c.m.second, .2), 1.3) + fx;
      return E(32, 57.6, 18, 1.7, '#000', NS + ' opacity=".28"') + horse(c, o) + EM.cloud(12, 50, .8, '#e8f0f4') + EM.cloud(54, 52, .7, '#e8f0f4');
    }
    // 白马 + 一排骑射剪影
    if (/骑射|一排/.test(c.look)) {
      let row = '';
      const silC = mix(c.rc, '#2a2022', .5);
      for (let i = 0; i < 3; i++) row += G(T(2 + i * 11, 4 + (i % 2), .24), horse(c, Object.assign({}, o, { sil: silC, pose: 'gallop', tail: 'flow', dv: [-2.4, -.4] })) + P('M38 22L40 6L46 6L45 22Z', silC, NS) + C(43, 3, 3.6, silC, NS) + LN('M50 -2Q58 10 50 22', silC, 2.4));
      return G('', row, OP(.7)) + E(32, 57.6, 18, 1.7, '#000', NS + ' opacity=".28"') + horse(c, o);
    }
    return horseFam(c);
  }
  // 马首（胸像）：赤兔昂首嘶鸣（口张开、鬃化三道火舌）、照夜玉狮子（静立、身后满月）
  const BUST = {
    neigh: {
      pts: [[14, 64], [13, 54], [15, 42], [19.4, 30], [24, 20], [28, 13.6], [33, 10.4], [40, 8], [47, 5], [53, 3.4], [56.6, 6], [52.6, 8.6], [48.6, 11.4], [54.4, 12.4], [53.4, 15.8], [49, 17.4], [44, 20], [39.6, 23.4], [36, 28], [34.4, 36], [35.6, 48], [39, 64]],
      crest: [[28.6, 13], [24, 19.6], [19.6, 29.4], [15.8, 40], [14, 52]], earF: 'M26.6 14.4L22.6 6Q26.8 7 28.4 13Z', earN: 'M29 13L27.4 3Q31.4 5.6 32.6 11.6Z',
      hl: 'M34 11Q42 7.4 50 4.6Q42 9.4 35 13.4Z', cheek: 'M48 16.8Q41 19.6 39 14.4', eye: [37, 12.4], nos: 'M50 4.8q1.6.4 1.8 2', mouth: 'M55.8 6.4L49.2 11.2L53.6 12Z',
      bridle: 'M31 13.4Q40 12.6 48.6 11.4M44.4 6.4Q45.6 9.4 47.2 12.4M33.4 15.4Q36 20 39.4 22.6', bit: [48.6, 11.4], forelock: 'M31 10.6Q34 6 37.4 7.6Q35 9 34.6 12Z', lion: [40, 17],
      flames: [[24, 19.6, -62, 15], [19, 30.6, -70, 18], [15, 43, -80, 16]],
    },
    calm: {
      pts: [[10, 64], [13, 48], [18, 35], [24, 24], [30, 15.5], [34.5, 11.6], [39, 10.4], [43, 12.6], [48.6, 19.6], [53.4, 27], [56, 32], [55.8, 36.2], [52.6, 38.4], [48.2, 37.6], [43.6, 33.4], [39.6, 31.6], [36.4, 34], [34.2, 42], [34.6, 52], [37, 64]],
      crest: [[35, 11.2], [29, 16], [23, 25], [17.8, 36], [14.4, 48]], earF: 'M33.6 12.8L31 5Q34.6 6.6 36 12Z', earN: 'M36 12.4L35 3.6Q39 6 40 11.6Z',
      hl: 'M36 13Q42 12.4 47.4 19.6Q40.6 15.6 35.4 16Z', cheek: 'M47.4 36.4Q42.4 32 43.6 26.4', eye: [41.4, 17.6], nos: 'M52.4 29q1.6.6 1.8 2.4', mouth: '',
      bridle: 'M37 14.4Q42.6 24 47.8 33.2M47 28.6Q51.6 29.6 55.4 30', bit: [48.4, 33.4], forelock: 'M38.6 10.8Q43 11 44.2 15.6Q41.6 14.6 39 13.8Z', lion: [39.6, 23],
      flames: [[27, 14, -58, 15], [21, 24, -70, 17], [16.4, 36, -78, 15]],
    },
  };
  function horseBust(c, o) {
    const B = /嘶鸣|昂首/.test(c.look + c.kw) ? BUST.neigh : BUST.calm, coat = o.coat, mane = o.mane, dk = shade(coat, .3);
    const fire = c.has('flameFx') || /火舌/.test(c.kw);
    let s = '';
    c.noBd = true;
    if (/明月|一轮/.test(c.look + c.kw)) s += C(18, 19, 12.5, '#f4eed8', SW(1.6)) + C(14, 15, 2.6, '#e4dcc0', NS) + C(21, 24, 1.8, '#e4dcc0', NS) + C(22.6, 13.6, 1.3, '#e4dcc0', NS);
    s += P(B.earF, dk, SW(1.5));
    s += P(smc(B.pts), coat, SW(2.2)) + HL(B.hl, tint(coat, .38)) + HL(B === BUST.neigh ? 'M19 46Q23 35 31.6 30Q29.6 40 30.6 52Q25 56 18 60Z' : 'M18 44Q24 32 33 28Q30 40 31 52Q24 56 16 60Z', shade(coat, .14));
    s += LN(B.cheek, shade(coat, .4), 1.3);
    if (B.mouth) s += P(B.mouth, '#7a2020', NS);
    s += C(B.eye[0], B.eye[1], 1.7, INK, NS) + C(B.eye[0] - .5, B.eye[1] - .6, .55, '#fff', NS) + LN(B.nos, shade(coat, .55), 1.2);
    const fit = c.m.fit === MAT.bronze && !c.m.native ? MAT.gold : c.m.fit;
    s += LN(B.bridle, '#3a2420', 1.8) + C(B.bit[0], B.bit[1], 1.6, fit, SW(1.1));
    if (fire) s += P('M38.4 7.6L40.2 6.6L41.4 9L40 11.2Z', MAT.gold, SW(1));
    if (c.use('lionHead')) s += EM.head('lion', B.lion[0], B.lion[1], .6, MAT.gold);
    if (fire) {
      c.use('flameFx');
      const cols = ['#e8562a', c.m.second, tint(c.m.second, .35)];
      s += B.flames.map((q, i) => G(T(q[0], q[1], 1, q[2]), EM.flame(0, 0, q[3], cols[i], 2))).join('');
      s += P(maneD(B.crest, 3, [0, 0], 6), '#d8432a', SW(1.4));
    } else {
      s += P(maneD(B.crest, 6, [-.8, 1.2], 8), mane, SW(1.6)) + LN(maneD(B.crest, 3.2, [-.4, .6], 8).replace(/Z$/, ''), shade(mane, .35), .9, 'stroke-dasharray="2.4 3"');
    }
    s += P(B.earN, coat, SW(1.5)) + P(B.forelock, fire ? '#f0a52a' : mane, SW(1.2));
    return s;
  }
  // ------------------------------------------------------------------ 骆驼 --
  function camelFam(c) {
    const m = c.m, look = c.look, one = /单峰/.test(look + c.it.name);
    const coat = coatOf(look) || c.pick(['#c9a36a', '#b8915c', '#c4a070', '#a8865a']), dk = shade(coat, .24), lt = tint(coat, .3);
    const tall = /高瘦|修长/.test(look);
    const hump = one ? [[16.6, 24], [21, 17], [27, 12.6], [33, 13.4], [37.2, 18.4]] : [[16.6, 24], [19.6, 17.4], [22.6, 15.2], [25.6, 18.2], [27.6, 21.8], [30.4, 17.6], [33.6, 15.4], [36.8, 18.2]];
    const body = [[12.6, 33], [13.4, 27.6]].concat(hump, [[39, 23.4], [42.6, 25.8], [45.6, 28.4], [48.2, 28.4], [50.2, 24.4], [51.4, 19.8], [53.4, 21.6], [52.6, 26.2], [50.8, 31.4], [47.6, 35.2], [44, 37.6], [36, 39.4], [26, 39.6], [18.6, 38.4], [14.4, 36.4]]);
    const head = [[50, 19.6], [52.2, 16.8], [55.6, 16.4], [58.6, 18.2], [60.8, 20], [60.6, 23], [58.8, 24], [55.4, 23.8], [52.8, 23.4], [50.6, 22.4]];
    const ky = tall ? 1.12 : 1;
    const L = (ps) => ps.map(p => [p[0], 36 + (p[1] - 36) * ky]);
    const legs = [L([[39.6, 36], [40.2, 42.4], [39.8, 46.2], [40.2, 52.6], [40.6, 54.6]]), L([[22.4, 36.4], [21.8, 42.4], [23.2, 46.4], [23.6, 52.6], [23.8, 54.6]]),
      L([[43.6, 35.4], [44.2, 42.2], [43.8, 46.2], [44.2, 52.6], [44.6, 54.6]]), L([[18, 35], [15.8, 41.6], [17.6, 46], [18, 52.6], [18.2, 54.6]])];
    const fw = [4.8, 3.4, 3.8, 2.4, 2.6], hw = [7, 4.4, 3.4, 2.4, 2.6];
    let s = E(32, 36 + 21 * ky, 17, 1.6, '#000', NS + ' opacity=".28"');
    for (const li of [0, 1]) s += P(band(legs[li], li ? hw : fw), dk, SW(1.6)) + E(legs[li][4][0] + .8, legs[li][4][1] + .6, 2.6, 1.2, shade(dk, .3), SW(1.2));
    s += LN('M13.4 29Q10.4 31.6 10.8 38', INK, 3.2) + LN('M13.4 29Q10.4 31.6 10.8 38', dk, 1.4) + P('M9.6 37.4Q10.6 42 12 37.6Z', shade(coat, .45), SW(1));
    for (const li of [2, 3]) s += P(band(legs[li], li === 3 ? hw : fw), coat, SW(1.7)) + E(legs[li][4][0] + .8, legs[li][4][1] + .6, 2.7, 1.3, shade(coat, .4), SW(1.3));
    s += P(smc(body), coat, SW(2));
    s += HL('M17 37.2Q30 41.2 44 36.8Q46 34.6 47.4 32.2Q40 36.4 30 37.2Q22 37.4 16.6 35Z', shade(coat, .14));
    s += HL(one ? 'M19 22Q24 14.6 28 14Q24 18 22 24Z' : 'M18.6 21.6Q20 16.6 22.6 16.2Q21 19 20.6 22.6ZM29.6 20.6Q31 16.6 33.6 16.4Q32 19 31.6 21.8Z', lt);
    // 驼峰顶的长毛、颈下长毛
    s += LN(one ? 'M22.6 15.4l-.6-2M25.6 13.4l-.2-2.2M28.8 12.8l.4-2.2M31.8 13.2l.8-2' : 'M20.6 16.6l-.8-2M22.8 15.4l0-2.2M32 16l-.4-2.2M34.4 15.8l.6-2', shade(coat, .3), 1.2);
    s += P('M50.6 26.4Q49.2 31.6 46.6 35Q48.6 34.4 49.6 36.6Q50.6 33.4 51.6 34.6Q51.8 30 52.4 27Z', shade(coat, .2), SW(1.2));
    s += P(smc(head), coat, SW(2)) + P('M50.4 20.4L52 19.6L52.6 22.6L51 23.2Z', coat, NS) + P('M52.2 17.8L51.2 14.8L53.6 16.8Z', dk, SW(1.2));
    s += C(55.2, 19.2, 1, INK, NS) + LN('M54 18.2Q55.4 17.4 56.6 18.4', INK, .9) + LN('M59.4 20.6q.8.4.8 1.2M58.6 23.4L60.4 23', shade(coat, .5), 1) + HL('M53 17.4Q56 16.6 58.6 18.4Q55.6 17.8 53.4 18.6Z', lt);
    // 鞍具与饰物
    const strap = '#4a3328';
    if (c.k(/铃/) || /铃/.test(look) || c.use('bells')) { s += LN('M48.8 27.6Q50.8 30.6 52.6 29.6', '#c8382c', 1.8) + EM.bell(50.6, 32.4, .95, MAT.bronze); if (/颈系|驼铃/.test(look)) s += EM.bell(47.8, 33.2, .8, MAT.bronze); }
    if (/毛毯|五色/.test(look)) {
      const cols = ['#c8382c', '#d8b04a', '#3a5aa8', '#3f8a5a', '#efe6d0'];
      s += P('M17 25Q19 16 23 16Q26 19 28 22Q30 16.4 33.8 16Q37.6 18.4 39 25L38 33Q28 35.6 18 33Z', cols[0], SW(1.6));
      for (let i = 1; i < 5; i++) s += LN(D`M${17.6 + i * .1} ${25 + i * 1.8}Q28 ${27.6 + i * 1.8} ${38.6 - i * .1} ${25 + i * 1.8}`, cols[i], 1.5);
      s += LN('M18.4 33.4l-.6 2.4M21.4 34l-.4 2.4M24.4 34.4v2.4M27.4 34.6v2.4M30.4 34.6v2.4M33.4 34.2l.4 2.4M36.4 33.6l.6 2.4', '#c8382c', 1.2);
    } else if (/货囊|货/.test(look)) {
      s += LN('M24 21Q27.6 24 31.4 21', strap, 1.6) + P('M19.6 24Q16.6 32 19 36.6Q24 38.4 26.4 35Q27.6 28 25.8 23.6Z', '#a8743a', SW(1.6)) + P('M27.6 23.6Q26.6 30 28.4 35Q33 37.4 35.6 34.6Q36.6 28 34.6 23.4Z', '#8a5a34', SW(1.6)) +
        LN('M20.4 28.6Q23 29.6 26 28.4M28.4 28.4Q31.4 29.6 35 28.2', '#efe6d0', 1.2);
    } else if (/彩绳|鞍/.test(look) || one) {
      const top = one ? 12.6 : 17.6, cx = one ? 28 : 27;
      s += P(D`M${cx - 7} ${top + 6}Q${cx - 6} ${top - 1.6} ${cx} ${top - 2}Q${cx + 6} ${top - 1.6} ${cx + 7} ${top + 6}Z`, '#7b4e2e', SW(1.6)) + LN(D`M${cx - 5} ${top - .4}L${cx - 6.4} ${top - 4}M${cx + 5} ${top - .4}L${cx + 6.4} ${top - 4}`, '#5a3a2a', 2);
      s += LN(D`M${cx - 4} ${top + 5}Q${cx - 3} ${top + 14} ${cx - 2} ${top + 20}M${cx + 3} ${top + 5}Q${cx + 3.6} ${top + 14} ${cx + 4} ${top + 20}`, /彩绳/.test(look) ? '#c8382c' : strap, 1.4);
      if (/彩绳/.test(look)) s += LN(D`M${cx - 6} ${top + 6}Q${cx} ${top + 9} ${cx + 6.6} ${top + 6}`, '#3a5aa8', 1.4) + LN(D`M${cx - 6.6} ${top + 8.6}Q${cx} ${top + 11.6} ${cx + 7} ${top + 8.6}`, '#d8b04a', 1.4);
    } else {
      s += P('M24.6 21.6Q27.6 25 30.6 21.2L31.6 30.6Q27.6 32.4 23.6 30.6Z', m.cloth, SW(1.5)) + LN('M24 29.6Q27.6 31.2 31.4 29.4', m.fit, 1.2);
    }
    s += LN('M53 20.4Q55.4 21.6 58.4 21.2', strap, 1.2) + (/白驼/.test(look) ? '' : '');
    return s;
  }
  // ------------------------------------------------------------------ 象 --
  function elephantFam(c) {
    const m = c.m, look = c.look, kw = c.kw + '|' + look;
    const armoured = c.shape === 'elephant-armoured' || /披甲|^铁甲/.test(look);
    const afr = /耳大|非洲/.test(kw);
    const skin = c.pick(['#8e8a8c', '#8a8688', '#94908f', '#87868c']), dk = shade(skin, .25), lt = tint(skin, .28);
    const body = afr ? [[12.4, 35], [13, 27], [17.6, 21.6], [26, 18.6], [35, 19], [41, 18.4], [46.6, 17.6], [51.6, 20.4], [54.2, 25.6], [54.6, 31], [53, 36.4], [49.6, 39.4], [45, 40.6], [39, 42.4], [30, 43.2], [20, 42.6], [14.4, 40]]
      : [[11.4, 34], [12.2, 26], [17, 20], [26, 16.6], [36, 16.8], [42, 15.6], [47.6, 15.4], [52.6, 18.4], [55.2, 24], [55.6, 30], [54, 35.6], [50.6, 38.8], [46, 40], [40, 42], [30, 43], [20, 42.4], [14, 39.6]];
    const legs = [[[37, 40], [36.8, 48], [37, 55.2]], [[22, 40], [22.4, 48], [22.6, 55.2]], [[43, 39], [43.2, 48], [43.4, 55.6]], [[16.6, 38], [16.8, 47], [17.2, 55.6]]];
    const fw = [7, 6, 6.6], nw = [8.2, 6.8, 7.2];
    let s = E(32, 57.8, 20, 1.8, '#000', NS + ' opacity=".28"');
    const nails = (p, w) => { const x = p[0], y = p[1]; return LN(D`M${x - w * .3} ${y - .6}v-1M${x} ${y - .6}v-1M${x + w * .3} ${y - .6}v-1`, '#e6dabd', 1.2); };
    for (const li of [0, 1]) s += P(band(legs[li], fw), dk, SW(1.6)) + nails(legs[li][2], 6);
    s += LN('M12.4 30Q9 33.4 9.6 41', INK, 3) + LN('M12.4 30Q9 33.4 9.6 41', dk, 1.2) + P('M8.6 40.4Q9.6 44.6 11 40.6Z', '#3a3436', SW(1));
    for (const li of [2, 3]) s += P(band(legs[li], nw), skin, SW(1.8)) + nails(legs[li][2], 7);
    s += P(smc(body), skin, SW(2.1));
    s += HL('M16 39Q30 43.4 46 39.6Q50 37.6 52.6 34.6Q44 38.4 30 39.6Q20 39.6 15 36.6Z', shade(skin, .14)) + HL('M16 23.4Q24 18.2 34 18.4Q26 20.4 18 26.6Z', lt);
    // 鼻、牙、耳、眼
    const trunk = afr ? [[51.6, 32], [54.4, 38], [55.2, 44.6], [54.6, 50], [56.6, 53.4], [58.6, 52.2]] : [[52.6, 33], [55.2, 38.6], [56, 45], [55.2, 50.4], [57.4, 53.6], [59.4, 52.4]];
    s += P(band(trunk, [7.2, 5.4, 4.2, 3.4, 2.6, 2]), skin, SW(1.8));
    s += LN(D`M${trunk[1][0] - 2.2} ${trunk[1][1]}l3.6 .8M${trunk[2][0] - 1.8} ${trunk[2][1] - 1.4}l3.2 .2M${trunk[2][0] - 1.6} ${trunk[2][1] + 1.6}l3 0M${trunk[3][0] - 1.4} ${trunk[3][1] - .6}l2.8 -.2`, dk, .9);
    const tusk = afr ? [[51, 35.6], [55.6, 38.8], [60, 37.6], [62.4, 34]] : [[51.4, 36.4], [55.6, 39.2], [59, 38.6], [61, 35.8]];
    s += P(band(tusk, [3.4, 2.8, 2, .8], 'round'), '#efe6d0', SW(1.4)) + LN(D`M${tusk[0][0] + 1} ${tusk[0][1] + .4}Q${tusk[1][0]} ${tusk[1][1] - .4} ${tusk[2][0]} ${tusk[2][1] - .8}`, '#fffaf0', .8);
    if (c.use('rings') || /铜箍/.test(look)) s += LN(D`M${tusk[1][0] - .6} ${tusk[1][1] - 1.8}l.6 3.4M${tusk[1][0] + 1.6} ${tusk[1][1] - 1.6}l.2 3.2`, MAT.bronze, 1.6);
    const ear = afr ? [[37.6, 19], [47.6, 17.4], [50.6, 25], [49.4, 35], [44, 39.4], [38.4, 36.6], [36.4, 27]] : [[41, 20.4], [46.6, 19.4], [48.4, 25], [47.6, 32.6], [44, 36], [40.6, 33], [39.6, 26]];
    s += P(smc(ear), shade(skin, .1), SW(1.8)) + HL(afr ? 'M40 22Q46 20.6 47.6 26Q46.6 32 43 34Q40 30 40 22Z' : 'M42.4 22.4Q45.6 22 46.4 26.4Q45.6 31 43.4 32.6Q41.6 28 42.4 22.4Z', mix(skin, '#c88a86', .3));
    s += C(afr ? 51 : 51.4, afr ? 26.6 : 25.6, 1, INK, NS) + LN(afr ? 'M49.6 25Q51 24 52.6 25' : 'M50 24Q51.4 23 53 24', INK, .9);
    // 背负
    const cloth = clothOf(look, m.cloth);
    if (armoured) {
      s += P('M15 26Q24 17.6 38 18L44 18.6Q42.6 30 42 40.4Q30 42.6 15.4 40Q12.6 32 15 26Z', '#6b7078', SW(1.8));
      let d = ''; for (let y = 24; y <= 38; y += 3.4) d += D`M${15.4 + (y - 24) * -.05} ${y}Q30 ${y - 2.4} ${43 - (y - 24) * .06} ${y - .6}`;
      s += LN(d, '#3e4248', 1.1) + LN(d, '#c0c8d0', .9, 'stroke-dasharray="0 2.6" ' + OP(.8));
      s += P('M47.6 16.2Q53.4 17.6 55 23.6L52.4 31L49 24Z', '#6b7078', SW(1.6)) + C(51.4, 21.6, 1, MAT.gold, SW(.8)) + LN('M15.6 40.6Q30 43 42 41', m.acc, 1.6);
      s += P('M58.8 37.2L63.2 33.4L61.4 38.6Z', '#c8ccd2', SW(1.1));
    } else {
      const rug = afr ? '' : P('M16.4 23Q26 15.6 39.6 17.2Q42 27 40.4 35.6Q28 38.6 17.2 35.4Q14.2 29 16.4 23Z', cloth === 'multi' ? '#c8382c' : /紫锦/.test(look) ? '#6a3d7e' : cloth, SW(1.7)) +
        LN('M17.4 33.4Q28 36.4 40 33.6', /紫锦|金/.test(look) ? MAT.gold : m.fit, 1.6) + (/紫锦/.test(look) ? LN('M22 24l2 2-2 2-2-2zM30 22l2 2-2 2-2-2zM36 23l2 2-2 2-2-2z', MAT.gold, 1) : '');
      s += rug;
    }
    // 象轿 / 木塔 / 金座
    if (/木塔|塔/.test(look) || c.has('stupa')) {
      c.use('stupa');
      s += P('M20.6 18.2L21.6 6.4L36.4 6.4L37.4 18Z', MAT.wood, SW(1.7)) + P('M20 6.6V3.2H23V5H26V3.2H29V5H32V3.2H35V5H38V6.6Z', tint(MAT.wood, .15), SW(1.4)) +
        LN('M22.6 10.4H35.6M22.4 14.2H35.8', shade(MAT.wood, .45), 1) + R(26.6, 9, 4.4, 5, '#2a2022', 0, NS) + EM.stupa(29, 2.8, .5, MAT.gold);
    } else if (/藤编|象轿/.test(look) || c.has('rattanWeave')) {
      c.use('rattanWeave');
      s += P('M20.4 17.4L21 8.6Q29 6.6 37 8.6L37.6 17.2Z', MAT.bamboo, SW(1.7)) + LN('M21.4 11.4Q29 9.6 36.8 11.4M21.4 14.4Q29 12.8 37 14.4', shade(MAT.bamboo, .4), 1) + LN('M24 8v9M27.6 7.4v10M31 7.4v10M34.4 8v9', shade(MAT.bamboo, .3), .8) +
        P('M19.6 9Q29 3.6 38.4 9Q29 6.2 19.6 9Z', '#b8402c', SW(1.4));
    } else if (/金座|驮座|座/.test(look)) {
      const gc = /金座/.test(look) ? MAT.gold : MAT.wood;
      s += P('M21.4 17.6L22 10.6L35.6 10.6L36.2 17.6Z', gc, SW(1.6)) + P('M22 10.8L21.4 4.6Q23 3.6 24.6 4.6L25 10.8Z', gc, SW(1.4)) + P('M32.6 10.8L33 4.6Q34.6 3.6 36.2 4.6L35.6 10.8Z', gc, SW(1.4)) +
        P('M20.2 4.6Q29 0 37.6 4.6Z', /紫/.test(look) ? '#6a3d7e' : '#b8402c', SW(1.3)) + HL('M22.8 11.8H34.8V13H22.8Z', tint(gc, .45));
    }
    if (/象额铁甲|额/.test(look) && !armoured) s += P('M48 16.4Q53.4 17.6 55 23.6L52.6 28Q50.4 22.6 47.6 20Z', MAT.iron, SW(1.5)) + C(51.6, 21.2, .9, MAT.bronze, SW(.7));
    if (c.use('boneParts')) s += EM.tassel(44, 37, 7, m.acc, 0);
    return s;
  }
  // ------------------------------------------------------------------ 战车（柳条车厢 + 大轮 + 双马）--
  function chariotFam(c) {
    const m = c.m, o = horseOpts(c);
    Object.assign(o, { pose: 'gallop', tail: 'flow', dv: [-2.4, -.4], cloth: null, saddle: null, socks: [], reins: false });
    const o2 = Object.assign({}, o, { coat: shade(o.coat, .25), mane: shade(o.mane, .2), blaze: false });
    let s = G('translate(31 12.4) scale(.52)', horse(c, o2)) + LN('M29 40.6L50.6 29.6', INK, 3.2) + LN('M29 40.6L50.6 29.6', MAT.wood, 1.6);
    // 车厢：柳条编、双弧栏
    const wick = MAT.bamboo;
    s += P('M6 41L7.6 30.6Q12.6 25 18.4 30.6Q24.4 25 30.4 30.6L32 41Z', wick, SW(1.8)) + P('M9.6 31.2Q12.6 28.4 15.8 31.4L15.8 36L9.6 36Z', '#2a2022', SW(1.2)) + P('M21 31.4Q24.4 28.4 27.6 31.4L27.6 36L21 36Z', '#2a2022', SW(1.2));
    s += LN('M7 38.4H31.4M7.6 33H9.6M16 33H21M27.6 33H30.8', shade(wick, .45), 1) + LN('M10 38.4v2.6M14 38.4v2.6M18 38.4v2.6M22 38.4v2.6M26 38.4v2.6M30 38.4v2.6', shade(wick, .35), .8);
    // 车轮
    const X = 18.4, Y = 46.6, r = 11;
    let sp = ''; for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; sp += D`M${X + Math.cos(a) * 2.4} ${Y + Math.sin(a) * 2.4}L${X + Math.cos(a) * (r - 2)} ${Y + Math.sin(a) * (r - 2)}`; }
    s += P(ring(X, Y, r, r - 2.6), MAT.wood, EO + ' ' + SW(1.6)) + C(X, Y, r, 'none', 'stroke="' + MAT.iron + '" stroke-width="1.4"') + LN(sp, MAT.wood, 1.7) + C(X, Y, 3, c.use('rings') ? MAT.iron : MAT.bronze, SW(1.4)) + C(X, Y, 1, INK, NS);
    s += G('translate(34 15.6) scale(.52)', horse(c, o)) + LN('M48 28.6L52.6 25.6', MAT.bronze, 2.2);
    return s;
  }
  function mountFam(c) {
    const sh = c.shape;
    if (/^camel/.test(sh) || c.type === 'camel') return camelFam(c);
    if (/^elephant/.test(sh) || c.type === 'elephant') return elephantFam(c);
    if (sh === 'chariot' || c.type === 'chariot') return chariotFam(c);
    if (sh === 'horse' || sh === 'pony' || sh === 'warhorse') return /骑射|一排/.test(c.look) ? horseSpecial(c) : horseFam(c);
    return horseSpecial(c);
  }

  // ================================================================== 宝物 · 书 ==
  const BAMBOO = '#d8c070', PARCH = '#eadcb4', SILK = '#efe4c6';
  const RED = '#c8382c';
  const lk = (c, re) => re.test(c.look) || c.k(re);
  // 卷起的竹简：左边平铺的简、右边卷成的筒、两道编绳；o.over 为简上的图
  function slipsFam(c, o) {
    o = o || {};
    const n = o.n || (lk(c, /十三篇/) ? 13 : 9), w = n > 10 ? 2.8 : 3.8;
    const col = lk(c, /黄色/) ? '#e2c45c' : o.col || BAMBOO, dk = shade(col, .32), lt = tint(col, .35);
    const cord = lk(c, /黑绳/) ? INK : o.cord || '#5a3a2a';
    const W = n * w + 10, x0 = 32 - W / 2, y0 = 13, y1 = 50, rx = x0 + n * w;
    let s = '';
    for (let i = 0; i < n; i++) {
      const x = x0 + i * w;
      s += R(x, y0 + (i % 3) * .5, w, y1 - y0 - (i % 3) * .5, i % 2 ? col : mix(col, dk, .12), .6, SW(1.2));
      if (!o.blank) s += LN(D`M${x + w / 2} ${y0 + 4}V${y1 - 4}`, i === 0 && o.title ? o.title : shade(col, .6), 1.1, 'stroke-dasharray="1.6 1.5" ' + OP(.75));
    }
    s += HL(D`M${x0 + .6} ${y0 + 1}h${n * w - 1.2}v1.4h${-(n * w - 1.2)}z`, lt, .8);
    if (o.over) s += o.over(x0, y0, n * w, y1 - y0);
    // 卷筒
    s += R(rx - .6, y0 - 1.6, 10.6, y1 - y0 + 3.2, mix(col, dk, .08), 5, SW(1.8)) + E(rx + 4.7, y0 + 2, 4.6, 2.6, lt, SW(1.4)) + EM.spiral(rx + 4.7, y0 + 2, 3.4, dk, .9) +
      LN(D`M${rx + 2} ${y0 + 6}V${y1 - 2}M${rx + 7.4} ${y0 + 6}V${y1 - 2}`, dk, 1);
    s += LN(D`M${x0 - 1.4} ${y0 + 7}H${rx + 9.6}M${x0 - 1.4} ${y1 - 7}H${rx + 9.6}`, cord, 1.6);
    if (lk(c, /青绦|绦/)) s += EM.tassel(x0 - 1.4, y0 + 7, 11, '#3f8a8a', -1);
    else s += LN(D`M${x0 - 1.4} ${y0 + 7}q-3 2-2 6M${x0 - 1.4} ${y1 - 7}q-3 2-1.6 5`, cord, 1.4);
    return G('rotate(-9 32 32)', s);
  }
  const coinGlyph = (x, y, r, col) => C(x, y, r, col || MAT.bronze, SW(1.3)) + R(x - r * .32, y - r * .32, r * .64, r * .64, '#3a2e2a', 0, NS) + C(x, y, r * .78, 'none', 'stroke="' + shade(col || MAT.bronze, .35) + '" stroke-width=".7"');
  const herb = (x, y, k, col) => G(T(x, y, k), LN('M0 10Q-1 2 1-10', '#4a7a3a', 1.4) + P('M0 4Q-6 2-7-3Q-2-2 0 2Z', col || '#5f9e5c', SW(1)) + P('M.4-2Q6-4 7-9Q2-8 .4-4Z', col || '#5f9e5c', SW(1)) + P('M.2 8Q5 7 6 3Q2 3.6 .2 6Z', col || '#5f9e5c', SW(1)) + C(1, -10.6, 1.4, '#e8c040', SW(.8)));
  // 展开的帛 / 纸 / 羊皮卷：左右两轴（o.knobs 为罗马卷轴的木端）
  function sheetFam(c, o) {
    o = o || {};
    const col = o.col || SILK, rod = o.rod || MAT.wood;
    const x0 = 13, x1 = 51, y0 = 15, y1 = 49;
    let s = P(D`M${x0} ${y0}Q32 ${y0 - 2.4} ${x1} ${y0}V${y1}Q32 ${y1 - 2.4} ${x0} ${y1}Z`, col, SW(1.8)) + HL(D`M${x0 + 1} ${y0 + 1.6}Q32 ${y0 - .4} ${x1 - 1} ${y0 + 1.6}V${y0 + 3}Q32 ${y0 + 1} ${x0 + 1} ${y0 + 3}Z`, tint(col, .5), .8);
    if (o.body) s += o.body(x0, y0, x1, y1);
    else { let d = ''; for (let x = x1 - 4; x > x0 + 2; x -= 3.4) d += D`M${x} ${y0 + 4}V${y1 - 4}`; s += LN(d, '#3a3030', 1, 'stroke-dasharray="1.6 1.2" ' + OP(.7)); }
    for (const x of [x0, x1]) {
      s += R(x - 2.6, y0 - 3.4, 5.2, y1 - y0 + 6.8, x === x1 && o.rolled ? tint(col, .1) : rod, 2.4, SW(1.7));
      if (o.knobs) s += C(x, y0 - 5, 2.2, o.knobs, SW(1.3)) + C(x, y1 + 5, 2.2, o.knobs, SW(1.3));
    }
    return s;
  }
  // 贝叶经：一叠长叶、木夹板、两孔穿绳
  function palmFam(c, o) {
    o = o || {};
    const leaf = '#e4cf96', cover = o.cover || (lk(c, /朱红/) ? '#b8402c' : MAT.wood);
    let s = '';
    s += P('M6 38Q6 35 9 35H55Q58 35 58 38V40Q58 43 55 43H9Q6 43 6 40Z', cover, SW(1.8));
    for (let i = 0; i < 4; i++) { const y = 33 - i * 3.2; s += P(D`M7 ${y}Q7 ${y - 2.6} 10 ${y - 2.6}H54Q57 ${y - 2.6} 57 ${y}Q57 ${y + .6} 54 ${y + .6}H10Q7 ${y + .6} 7 ${y}Z`, i % 2 ? leaf : tint(leaf, .15), SW(1.3)); }
    s += P('M6 24Q6 21 9 21H55Q58 21 58 24V25.6Q58 28.4 55 28.4H9Q6 28.4 6 25.6Z', cover, SW(1.8)) + HL('M9 22.4H55V23.6H9Z', tint(cover, .4), .7);
    s += LN('M14 27.4V39M50 27.4V39', '#3a2a22', 1) + C(20, 24.6, 1.3, '#2a2022', NS) + C(44, 24.6, 1.3, '#2a2022', NS);
    s += LN('M20 24.6Q22 16 30 15Q38 16 44 24.6M20 24.6Q16 34 12 46', o.cord || '#b8402c', 1.6) + C(12, 46.6, 1.6, o.cord || '#b8402c', SW(1));
    if (lk(c, /朱红封面|法论/)) s += LN('M28 24.6H36', MAT.gold, 1.4);
    return G('rotate(-10 32 32)', s);
  }
  function bookFam(c) {
    const look = c.look, m = c.m, sh = c.shape;
    // —— 特型 ——
    if (sh === 'map') return sheetFam(c, { col: PARCH, rolled: true, body: (x0, y0, x1, y1) => LN('M16 22Q32 18 48 22M15 30Q32 27 49 30M15 38Q32 36 49 38M20 17Q18 32 20 46M28 16.4Q27 32 28 47M36 16.4Q37 32 36 47M44 17Q46 32 44 46', '#8a7a5a', .8) +
      P('M18 26Q22 21 28 23Q33 20 36 24Q42 23 44 27Q40 31 34 30Q30 34 24 32Q19 32 18 26Z', '#8ab07a', SW(1.1)) + P('M30 36Q34 34 37 37Q35 42 31 41Z', '#8ab07a', SW(1.1)) + LN('M16 34Q24 38 32 34', '#2e6a8a', 1.2) + C(26, 27, 1, RED, NS) });
    if (sh === 'book-stars') return sheetFam(c, { col: PARCH, body: () => { const st = [[20, 22], [26, 19], [31, 24], [37, 21], [43, 26], [22, 36], [29, 40], [35, 35], [42, 41], [46, 33]]; let d = 'M20 22L26 19L31 24L37 21L43 26M22 36L29 40L35 35L42 41M35 35L46 33'; return LN(d, '#2e3a6a', .9) + st.map(p => C(p[0], p[1], 1.2, MAT.gold, SW(.7))).join('') + C(32, 31, 7.6, 'none', 'stroke="#2e3a6a" stroke-width=".7" stroke-dasharray="1.4 1.4"'); } });
    if (sh === 'book-math') return slipsFam(c, { blank: true, col: '#d8c49a', over: (x, y, w, h) => P('M14 44L14 22L34 44Z', 'none', SW(1.6)) + P('M14 22H6V44H14Z', 'rgba(184,68,46,.25)', 'stroke="#b8442e" stroke-width="1.2"') + P('M14 44H34V52H14Z', 'rgba(184,68,46,.25)', 'stroke="#b8442e" stroke-width="1.2"') + LN('M14 22L34 44', INK, 1.4) + LN('M24 31l3-3M28 36l3-3', INK, .9) });
    if (sh === 'book-farm') return sheetFam(c, { col: '#e2d4a8', body: (x0, y0) => { let s2 = ''; for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const x = 17 + i * 8, y = y0 + 4 + j * 10; s2 += R(x, y, 6, 7.6, '#a8865a', .6, SW(.9)) + P(D`M${x + 3} ${y + 6}Q${x + 2} ${y + 3} ${x + .8} ${y + 2}M${x + 3} ${y + 6}Q${x + 4} ${y + 3} ${x + 5.2} ${y + 1.6}`, 'none', 'stroke="#6a9a3a" stroke-width="1.1"'); } return s2; } });
    if (sh === 'palmleaf') return palmFam(c, { cover: '#2a1e18', cord: MAT.gold }) + G('', P('M20 12Q32 2 44 12Q32 22 20 12Z', '#f4ecd4', SW(1.6)) + C(32, 12, 4.2, '#5a8a7a', SW(1.2)) + C(32, 12, 1.8, INK, NS) + C(31, 11, .8, '#fff', NS), '');
    if (sh === 'book-medical') return sheetFam(c, { col: PARCH, rolled: true }) + G(T(46, 34, 1, 12), R(-1.4, -24, 2.8, 48, MAT.wood, 1.2, SW(1.4)) + P(band([[0, 18], [5, 12], [-5, 4], [5, -4], [-4, -12], [2, -18], [5, -20]], 2.6), '#5a8a7a', SW(1.2)) + C(5, -20.6, 1.6, '#5a8a7a', SW(1)));
    // —— 普通：按描述 ——
    if (/贝叶/.test(look)) return palmFam(c);
    if (/桦树皮|桦皮/.test(look)) {
      const bark = '#e8dcc0';
      let s = '';
      for (let i = 0; i < 3; i++) { const y = 20 + i * 7; s += P(D`M10 ${y}Q8 ${y + 3} 10 ${y + 6}H52Q55 ${y + 3} 52 ${y}Z`, i % 2 ? bark : tint(bark, .2), SW(1.4)) + LN(D`M16 ${y + 2}h4M26 ${y + 4}h5M38 ${y + 2.4}h3M45 ${y + 4}h4`, '#8a6a4a', 1); }
      s += LN('M22 20V40M40 20V40', '#3a2a22', .8) + LN('M22 22Q14 30 18 46M40 22Q46 32 42 46', '#8a5a34', 1.4);
      if (/陶罐/.test(look)) return P('M18 34Q14 44 20 54Q32 60 44 54Q50 44 46 34Z', '#b07a4a', SW(2)) + E(32, 34, 14, 3.6, '#8a5a34', SW(1.6)) + G('translate(0 -6) rotate(-8 32 30)', s.replace(/M22 22Q14 30 18 46M40 22Q46 32 42 46/, '')) + LN('M20 46Q32 50 44 46', '#7a4e2e', 1.2);
      return G('rotate(-8 32 32)', s);
    }
    if (/双片木牍|木牍/.test(look)) {
      return G('rotate(-12 32 32)', R(10, 26, 44, 12, '#b08458', 1.6, SW(1.8)) + R(12, 22, 40, 8, '#c49a68', 1.4, SW(1.7)) + LN('M14 24.6H50M14 34H52', '#6a4a2a', .9, 'stroke-dasharray="2 1.4"') +
        LN('M20 21V39M24 21V39M40 21V39M44 21V39', '#3a2a22', 1.3) + R(27, 23, 10, 8, '#a84a2a', 1.4, SW(1.6)) + R(29.4, 25.2, 5.2, 3.6, shade('#a84a2a', .25), .4, NS));
    }
    if (sh !== 'scroll-roman' && /蜡板/.test(look)) return G(T(24, 28, 1, -10), R(-14, -12, 28, 24, MAT.wood, 2, SW(1.8)) + R(-11, -9, 22, 18, '#3a3030', .8, SW(1.2)) + LN('M-8-5H8M-8-1H6M-8 3H8M-8 7H4', '#c8b890', .9)) + G(T(38, 40, 1, -30), R(-16, -4.6, 32, 9.2, PARCH, 4.4, SW(1.7)) + C(-16, 0, 2.6, MAT.wood, SW(1.3)) + C(16, 0, 2.6, MAT.wood, SW(1.3)) + LN('M-12-2H12', '#a8946a', .9));
    if (sh !== 'scroll-roman' && /羊皮纸卷|卷轴木端/.test(look)) return G(T(32, 32, 1, -32), R(-21, -7, 42, 14, PARCH, 6, SW(1.9)) + HL('M-19-5H19V-3H-19Z', tint(PARCH, .5)) + LN('M-21 3H21', '#b8a47a', 1) + C(-23, 0, 3.4, MAT.wood, SW(1.5)) + C(23, 0, 3.4, MAT.wood, SW(1.5)) + C(-23, 0, 1.2, '#4a3020', NS) + C(23, 0, 1.2, '#4a3020', NS) + P('M-4 7L-2 16L1 13L4 16L4 7Z', RED, SW(1.3)));
    if (/神庙立面|水道/.test(look)) return sheetFam(c, { col: PARCH, rod: MAT.wood, knobs: MAT.gold, body: () => P('M16 26L25 19L34 26Z', 'none', 'stroke="#6a4a2a" stroke-width="1.2"') + LN('M18 27V38M21.4 27V38M25 27V38M28.6 27V38M32 27V38M16 38.6H34', '#6a4a2a', 1.1) + LN('M36 44V33Q39 29 42 33V44M42 44V33Q45 29 48 33V44M36 32H48M36 30H48', '#2e6a8a', 1.1) + LN('M15 44H34', '#6a4a2a', 1) });
    if (/葡萄与犁/.test(look)) return sheetFam(c, { col: PARCH, rod: MAT.wood, knobs: MAT.gold, body: () => { let g = ''; for (const p of [[22, 24], [25, 24], [28, 24], [23.5, 27], [26.5, 27], [25, 30]]) g += C(p[0], p[1], 1.8, '#6a2a5a', SW(.8)); return g + P('M25 20Q27 17 30 18Q28 21 25 21Z', '#5f9e5c', SW(.8)) + LN('M33 42L46 30M40 36L36 44M36 44L44 44', '#6a4a2a', 1.4); } });
    if (/帛书/.test(look)) {
      if (/紫绢|包袱/.test(look)) return P('M14 30Q12 50 18 54Q32 58 46 54Q52 50 50 30Q32 26 14 30Z', '#6a3d7e', SW(2)) + P('M22 31Q18 18 26 16Q30 22 32 28Q34 22 38 16Q46 18 42 31Z', '#6a3d7e', SW(1.8)) + HL('M18 34Q18 46 22 50Q20 40 22 34Z', tint('#6a3d7e', .35)) + LN('M24 30Q32 34 40 30', shade('#6a3d7e', .4), 1.4) +
        G(T(44, 22, 1, 40), R(-3.6, -10, 7.2, 16, SILK, 3, SW(1.6)) + E(0, -10, 3.6, 1.6, tint(SILK, .2), SW(1.2)));
      if (/盐池|铁炉/.test(look)) return sheetFam(c, { body: () => R(16, 32, 13, 8, '#9ac8d8', 1, SW(1)) + LN('M18 35h3M23 37h4', '#fff', .8) + P('M36 42V32Q40 28 44 32V42Z', '#8a5a34', SW(1.1)) + EM.flame(40, 31, 6, '#e07030') + LN('M17 20V28M20 20V28M23 20V28M26 20V28M38 20V26M41 20V26M44 20V26', '#3a3030', .9, 'stroke-dasharray="1.6 1.2"') });
      return sheetFam(c);
    }
    if (/青铜书匣|书匣/.test(look)) return P('M14 30L20 24H50L44 30Z', tint(MAT.bronze, .2), SW(1.8)) + P('M44 30L50 24V44L44 50Z', shade(MAT.bronze, .2), SW(1.8)) + R(14, 30, 30, 20, MAT.bronze, 0, SW(1.8)) +
      LN('M17 34H41M17 46H41', shade(MAT.bronze, .4), 1) + EM.curl(29, 40, .8, shade(MAT.bronze, .45), 1.1) + G('', (() => { let d = ''; for (let i = 0; i < 7; i++) d += R(20 + i * 3.4, 14 + (i % 2), 3, 14, BAMBOO, .4, SW(1.1)); return d; })()) + LN('M19 18H45', '#2b2622', 1.2) + P('M14 30L20 24H50L44 30Z', 'none', SW(1.8));
    if (/草鞋|桥上/.test(look)) return P('M4 52Q32 30 60 52', 'none', 'stroke="#7f8c88" stroke-width="5"') + LN('M4 52Q32 30 60 52', '#a8b0a8', 3) + slipsFam(c, { n: 7, col: '#c8b080' }).replace('rotate(-9 32 32)', 'translate(-6 -8) scale(.78) rotate(-9 32 32)') + G(T(46, 40, 1, -20), P('M-4-8Q0-10 4-8L4 7Q0 10-4 7Z', '#c8a860', SW(1.5)) + LN('M-3-4H3M-3 0H3M-3 4H3', '#8a6a3a', 1) + LN('M-3-8Q-6-12-2-12M3-8Q6-12 2-12', '#8a6a3a', 1.2));
    if (sh === 'scroll-roman') {
      let s = ''; const ps = [[22, 44], [42, 44], [32, 34], [32, 23]];
      for (const p of ps) s += G(T(p[0], p[1], 1, 0), R(-11, -4.4, 22, 8.8, PARCH, 4, SW(1.6)) + C(-11, 0, 2.4, MAT.wood, SW(1.2)) + C(11, 0, 2.4, MAT.wood, SW(1.2)) + LN('M-8-1.6H8', '#b8a47a', .9));
      const lf = (x, y, a) => G(T(x, y, 1, a), P('M0 0Q2.4-3 0-6.4Q-2.4-3 0 0Z', '#4f8a4a', SW(.9)));
      let laurel = LN('M10 52Q4 36 12 18', '#5a7a3a', 1.3); for (let i = 0; i < 6; i++) laurel += lf(10 - Math.sin(i) * 1.5 + (i % 2 ? 1.6 : -1.6), 48 - i * 5.2, i % 2 ? 30 : -30);
      return laurel + s;
    }
    if (sh === 'scroll-yellow' || /天书/.test(look)) return G(T(32, 32, 1, -28), R(-22, -9, 44, 18, '#e0c050', 3, SW(1.9)) + C(-22, 0, 9, shade('#e0c050', .08), SW(1.7)) + EM.spiral(-22, 0, 6.4, shade('#e0c050', .4), 1) + HL('M-18-7H20V-5H-18Z', tint('#e0c050', .5)) +
      G('translate(-2 0)', LN('M-6-5H2M-2-5V5M-6 1L-2-1L2 1M-5 5H1', RED, 1.6) + LN('M8-5H16M12-6V0M8 0H16M10 3L12 0L14 3M11 5H13', RED, 1.6)) + R(22, -9, 3, 18, '#8a5a34', 1, SW(1.4)));
    if (/朱笔|批注/.test(look)) return sheetFam(c, { col: '#e8e4d8', body: (x0, y0, x1, y1) => { let d = ''; for (let x = x1 - 4; x > x0 + 2; x -= 3.4) d += D`M${x} ${y0 + 4}V${y1 - 4}`; return LN(d, '#2c3d8f', 1, 'stroke-dasharray="1.6 1.2" ' + OP(.8)) + LN('M20 22Q24 20 26 24M30 30Q34 28 36 32M22 40Q28 37 31 41', RED, 1.5) + C(42, 24, 1.6, 'none', 'stroke="' + RED + '" stroke-width="1.1"') + C(18, 32, 1.4, 'none', 'stroke="' + RED + '" stroke-width="1.1"'); } }) +
      G(T(50, 44, 1, 40), R(-1.2, -14, 2.4, 22, '#8a5a34', 1, SW(1.2)) + P('M-1.4 8L0 13L1.4 8Z', RED, SW(1)));
    if (/四篇|十三篇|竹简/.test(look) || c.type === 'milbook' || /简/.test(look)) {
      const over = /月令图表/.test(look) ? (x, y, w, h) => LN(D`M${x} ${y + 14}H${x + w}M${x} ${y + 22}H${x + w}M${x} ${y + 30}H${x + w}`, '#7a5a2a', 1) + LN(D`M${x + w * .34} ${y + 7}V${y + h - 7}M${x + w * .67} ${y + 7}V${y + h - 7}`, '#7a5a2a', 1)
        : /钱币/.test(look) ? (x, y, w, h) => coinGlyph(x + w * .3, y + 18, 4) + coinGlyph(x + w * .66, y + 24, 4) + coinGlyph(x + w * .4, y + 30, 3.4)
          : /药草/.test(look) ? (x, y, w, h) => herb(x + w * .5, y + h * .5, 1.15)
            : /城郭/.test(look) ? (x, y, w, h) => R(x + 6, y + 10, w - 12, h - 20, 'none', 0, 'stroke="#7a4a2a" stroke-width="1.4"') + R(x + w / 2 - 2, y + h - 11.4, 4, 2.4, BAMBOO, 0, NS) + LN(D`M${x + 6} ${y + 10}h3M${x + w - 9} ${y + 10}h3`, '#7a4a2a', 2.4) + R(x + w / 2 - 4, y + h / 2 - 4, 8, 8, 'none', 0, 'stroke="#7a4a2a" stroke-width="1"')
              : null;
      return slipsFam(c, { over, title: /朱书|吴子|十三篇/.test(look) || c.tier >= 2 ? RED : null });
    }
    return sheetFam(c);
  }

  // ================================================================== 宝物 · 印 ==
  // 斜视的方印：前、顶、右三面；返回 { s, kx, ky }（钮的位置）
  function sealBlock(x, y, w, h, d, col) {
    const s = P(D`M${x} ${y}L${x + d} ${y - d * .75}H${x + w + d}L${x + w} ${y}Z`, tint(col, .28), SW(1.8)) +
      P(D`M${x + w} ${y}L${x + w + d} ${y - d * .75}V${y + h - d * .75}L${x + w} ${y + h}Z`, shade(col, .24), SW(1.8)) +
      R(x, y, w, h, col, 0, SW(1.8)) + HL(D`M${x + 1.2} ${y + 1.2}h${w * .35}v${h - 2.4}h${-w * .35}z`, tint(col, .3), .7);
    return { s, kx: x + w / 2 + d / 2, ky: y - d * .38 };
  }
  function sealKnob(kind, x, y, k, col) {
    const dk = shade(col, .4), lt = tint(col, .45), sw = SW(1.5 / k);
    let b = '';
    if (kind === 'turtle') b = E(0, -3.6, 8, 4.6, col, sw) + LN('M-4-6.4L-1.6-3.8L1.6-3.8L4-6.4M-1.6-3.8L-2.6-.6M1.6-3.8L2.6-.6M-6-3.4H-3M3-3.4H6', dk, 1) + P('M7-4Q11.4-5.6 11.4-2.4Q10.6 0 7.4-1.4Z', col, sw) + C(9.6, -3.2, .5, INK, NS) +
      P('M-6-.6L-8.6 1.4L-5 1.4ZM5-.6L7.6 1.4L4 1.4Z', col, SW(1.2 / k)) + HL('M-5-6Q-2-8 2-8Q-1-6.6-4-4.6Z', lt);
    else if (kind === 'snake') b = P('M-8 0Q-9-5-3-5.4Q4-5.6 6-2.4Q7 0 2 .4Q-4 .6-8 0Z', col, sw) + P('M-5-4.6Q-6-9-1-9.4Q4-9.4 4.6-6.6', 'none', 'stroke-width="' + f(4.6 / k) + '"') + LN('M-5-4.6Q-6-9-1-9.4Q4-9.4 4.6-6.6', col, 2.6 / k) +
      P('M3.6-7.6Q6.6-12.6 10-10.4Q10.6-7.6 6.4-6.4Z', col, sw) + C(7.8, -9.8, .5, INK, NS) + LN('M-6-2Q0-3.4 4-2', dk, .9) + LN('M10.4-9.2l1.6.6M10.4-9.2l1.2 1.4', RED, .7);
    else if (kind === 'dragon') b = P(band([[-8, 0], [-8, -6], [-3, -9], [2, -6], [0, -2], [5, -1], [8, -5]], [4, 3.6, 3.4, 3.2, 3, 2.6, 2]), col, sw) + P('M7-5Q9-11 12-9.4Q13-6 9-4Z', col, sw) + LN('M9-9.6L8.4-12.6M10.6-9.4L11-12.4', dk, 1) + C(10, -7.6, .6, INK, NS) + LN('M-7.4-4l2 1M-4-8l1 2M1-6.6l-1 1.6', dk, .9) + HL('M-9-1Q-9.4-6-6-8Q-8-5-7.6-1Z', lt);
    else if (kind === 'beast') b = E(-1, -3.4, 7.4, 3.8, col, sw) + C(6.4, -6.4, 3.6, col, sw) + P('M4.6-9.4L4.4-12L6.6-10ZM8-9.6L9-12L9.6-9.2Z', col, SW(1.1 / k)) + C(7.4, -6.6, .5, INK, NS) + LN('M-8-3Q-11-6-9-9', col, 1.8) + LN('M-6-1v2M-1-1v2M3-1v2', dk, 1.2) + HL('M-6-5Q-2-7 3-6Q-1-5.6-5-3.6Z', lt);
    else b = P('M-4 0Q-4-7 0-7Q4-7 4 0L2.2 0Q2.2-4.8 0-4.8Q-2.2-4.8-2.2 0Z', col, sw);
    return G(T(x, y, k), b);
  }
  const ribbon = (pts, col, w) => P(band(pts, w || 3.6), col, SW(1.4)) + LN(sm(pts), tint(col, .35), .9);
  function impression(x, y, s, r) {
    let d = ''; const g = ['M-3-3h6M0-3v6M-3 3h6', 'M-3-3h6v6h-6zM-3 0h6', 'M-3-3l6 6M3-3l-6 6', 'M-3-2.6h6M-3 0h6M-3 2.6h6M0-3v6'];
    for (let i = 0; i < 4; i++) { const gx = x + (i % 2 ? s * .26 : -s * .26), gy = y + (i < 2 ? -s * .26 : s * .26); d += g[(i + Math.floor(r() * 4)) % 4].replace(/([Mm])(-?\d+(?:\.\d+)?)\s*(-?\d+(?:\.\d+)?)/g, (m0, M, a, b) => 'M' + f(gx + +a * s / 16) + ' ' + f(gy + +b * s / 16)).replace(/([hv])(-?\d+(?:\.\d+)?)/g, (m0, k, v) => k + f(+v * s / 16)).replace(/l(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (m0, a, b) => 'l' + f(+a * s / 16) + ' ' + f(+b * s / 16)); }
    return R(x - s / 2, y - s / 2, s, s, RED, 1, SW(1.4)) + R(x - s / 2 + 1.4, y - s / 2 + 1.4, s - 2.8, s - 2.8, 'none', 0, 'stroke="#f4e4d0" stroke-width=".9"') + LN(d, '#f4e4d0', 1.1);
  }
  function sealFam(c) {
    const look = c.look, sh = c.shape, m = c.m;
    if (sh === 'ring-star' || /戒|指环/.test(look + c.it.name)) {
      const gold = MAT.gold, star = sh === 'ring-star';
      let s = E(32, 42, 15, 9, 'none', 'stroke-width="7"') + E(32, 42, 15, 9, 'none', 'stroke="' + gold + '" stroke-width="4.6"') + E(32, 42, 15, 9, 'none', 'stroke="' + tint(gold, .5) + '" stroke-width="1.2" stroke-dasharray="10 40" ' + OP(.8));
      s += P('M22 34Q22 26 32 25Q42 26 42 34Q42 38 32 39Q22 38 22 34Z', gold, SW(1.8)) + E(32, 32, 7.4, 5.2, star ? '#2e3a6a' : RED, SW(1.4));
      if (star) s += LN('M32 27.8L35.6 34.2H28.4ZM32 36.2L28.4 29.8H35.6Z', '#e8d8a8', 1) + G(T(32, 14, .9), P('M-8 2Q-4-3 1-2L4-6L4.6-2.6Q8-2.4 9 0Q5 1 1 2Q-3 5-8 2Z', '#2b2622', NS) + LN('M3-5.6L1-9M4-5.8L4-9.4M4.6-5L6.6-8.4', '#2b2622', 1.1));
      else s += P('M29 30Q32 28 35 31Q33 34 30 33Z', tint(RED, .4), NS) + HL('M27 30Q29 28 31 28.4L28 31Z', '#fff', .6);
      return s;
    }
    if (sh === 'tablet') {
      const col = MAT.bronze;
      return G(T(26, 33, 1, -8), R(-12, -15, 24, 30, col, 1.4, SW(1.8)) + LN('M-9-10H9M-9-6H9M-9-2H9M-9 2H7M-9 6H9M-9 10H5', shade(col, .42), 1)) + G(T(38, 31, 1, 6), R(-12, -15, 24, 30, tint(col, .1), 1.4, SW(1.8)) + LN('M-9-10H9M-9-6H9M-9-2H9M-9 2H9M-9 6H6M-9 10H8', shade(col, .42), 1)) +
        C(32, 22, 1.4, '#5a8a7a', SW(1)) + C(32, 42, 1.4, '#5a8a7a', SW(1)) + LN('M30.6 22H33.4M30.6 42H33.4', '#5a8a7a', 1.4) + P('M28 48L30 56L32 53L34 56L36 48Z', '#a8302a', SW(1.2));
    }
    if (sh === 'three-seals') {
      let s = '';
      const cols = [MAT.jade, '#5a8a7a', tint('#5a8a7a', .3)];
      for (let i = 0; i < 3; i++) { const x = 9 + i * 16, b = sealBlock(x, 44, 11, 8, 4, cols[i]); s += b.s + sealKnob('nose', b.kx, b.ky, .7, cols[i]); }
      s += LN('M10 20Q14 16 18 20T26 20M12 25Q16 21 20 25', '#c8e0e8', 1.6) + LN('M33 16l-1.6 4M37 15l-1.6 4M35 21l-1.6 4M39 20l-1.6 4', '#7ab0d8', 1.6) + EM.cloud(50, 21, .8, '#e8eef0');
      s += LN('M15 30V36M32 30V36M49 30V36', MAT.gold, 1, 'stroke-dasharray="1 2"');
      return s;
    }
    // 方印
    const jade = /玉/.test(look + c.it.name), gold = /金/.test(look + c.it.name) || sh === 'seal-snake' || sh === 'seal-turtle', silver = /银/.test(look + c.it.name);
    const col = jade ? '#dfeadf' : gold ? MAT.gold : silver ? MAT.silver : MAT.bronze;
    const knob = sh === 'seal-snake' || /蛇钮/.test(look) ? 'snake' : sh === 'seal-turtle' || /龟钮/.test(look) ? 'turtle' : /螭|龙/.test(look) || c.has('dragonHead') ? 'dragon' : /兽钮/.test(look) ? 'beast' : 'nose';
    const big = c.tier >= 3;
    const w = big ? 25 : 22, h = big ? 16 : 14, d = big ? 8 : 7, x = 32 - (w + d) / 2 - (big ? 0 : 1), y = big ? 32 : 34;
    let s = '';
    if (/朱红印文|印文/.test(look)) s += impression(18, 50, 16, c.r);
    if (/滇池/.test(look)) s += P('M4 54Q16 48 28 53T52 52T60 52V58H4Z', '#3a6aa0', SW(1.6)) + LN('M8 56q4-2 8 0M30 56q4-2 8 0', '#bfe0f0', 1);
    const rb = /黑色绶|黑绶/.test(look) ? '#2e2a2e' : /青色绶|青绶/.test(look) ? '#3a7a7a' : gold ? '#b8402c' : jade ? '#b8402c' : '#8a3a2a';
    const b = sealBlock(x, y, w, h, d, col);
    if (!big && !/滇池/.test(look) || /绶/.test(look)) s += ribbon([[b.kx - 1, b.ky - 4], [b.kx - 10, b.ky - 2], [x - 4, y + 6], [x - 2, y + h + 8], [x + 6, y + h + 14]], rb, 3.8) + ribbon([[b.kx + 1, b.ky - 4], [b.kx + 10, b.ky - 3], [x + w + d + 4, y + 4], [x + w + d + 2, y + h + 10]], shade(rb, .12), 3.4);
    s += b.s + (jade && c.has('goldInlay') ? P(D`M${x + w - 6} ${y}L${x + w - 6 + d} ${y - d * .75}H${x + w + d}V${y + 5 - d * .75}L${x + w} ${y + 5}V${y}Z`, MAT.gold, SW(1.4)) : '');
    if (/印|铭|inscription/.test(c.kw) || c.has('inscription')) s += EM.glyphRow(x + w / 2, y + 2.4, y + h - 2.4, 2, shade(col, .45), c.r, 1.1);
    s += sealKnob(knob, b.kx, b.ky, big ? 1.45 : 1.3, jade ? tint(col, .05) : col);
    c.use('dragonHead'); c.use('serpentCoil'); c.use('inscription'); c.use('goldInlay');
    return s;
  }
  // ================================================================== 宝物 · 器械 ==
  const water = (y, col) => P(D`M4 ${y}Q12 ${y - 4} 20 ${y}T36 ${y}T52 ${y}T60 ${y - 1}V${y + 8}H4Z`, col || '#3a78a8', SW(1.5)) + LN(D`M8 ${y + 3}q4-2 8 0M28 ${y + 4}q4-2 8 0M46 ${y + 3}q4-2 8 0`, '#bfe0f0', 1);
  function spokes(x, y, r, n, col, w) { let d = ''; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; d += D`M${x + Math.cos(a) * r * .2} ${y + Math.sin(a) * r * .2}L${x + Math.cos(a) * r} ${y + Math.sin(a) * r}`; } return LN(d, col, w || 1.6); }
  function toolFam(c) {
    const look = c.look, sh = c.shape, m = c.m, W = MAT.wood;
    if (sh === 'ship') {
      let s = water(50, '#2e6a9a');
      s += P('M5 38L14 37H50L60 33Q58 44 50 48H16Q8 46 5 38Z', '#8a5a34', SW(2)) + LN('M9 41.6H55', shade('#8a5a34', .4), 1) + HL('M10 38.6H50V39.8H10Z', tint('#8a5a34', .4));
      s += LN('M26 37V8M42 37V12', INK, 2.6) + LN('M26 37V8M42 37V12', '#6a4a2a', 1.2);
      s += P('M27 10L40 13L38 33L27 33Z', '#c8a060', SW(1.6)) + P('M43 14L54 18L52 33L43 33Z', '#b8443a', SW(1.6)) + LN('M27.4 16H39M27.4 22H38.6M27.4 28H38.4M43.4 20H53.4M43.4 26H52.6', shade('#c8a060', .45), .9) + P('M12 34L25 14L25 34Z', '#d8c08a', SW(1.5));
      if (c.use('serpentCoil')) s += P(band([[58, 34], [60, 28], [57, 24], [60, 20]], [3.4, 3, 2.6, 2.2]), MAT.gold, SW(1.3)) + P('M58 20Q62 15 64 19Q62 21 60 21Z', MAT.gold, SW(1.1));
      if (c.use('eagle')) s += P('M26 6Q22 3 19 5Q23 5 26 8Q29 5 33 5Q30 3 26 6Z', INK, NS);
      return s;
    }
    if (sh === 'armillary') {
      const B = MAT.bronze, X = 32, Y = 27;
      let s = P('M14 56L18 50H46L50 56Z', shade(B, .1), SW(1.8)) + R(29, 42, 6, 9, B, 1, SW(1.6));
      if (c.use('dragonHead')) s += P(band([[18, 51], [14, 40], [16, 30], [13, 22]], [4, 3.6, 3.2, 3]), '#5a8a7a', SW(1.4)) + P(band([[46, 51], [50, 40], [48, 30], [51, 22]], [4, 3.6, 3.2, 3]), '#5a8a7a', SW(1.4)) + C(13, 21, 2.6, '#5a8a7a', SW(1.2)) + C(51, 21, 2.6, '#5a8a7a', SW(1.2));
      s += C(X, Y, 17, 'none', 'stroke-width="5"') + C(X, Y, 17, 'none', 'stroke="' + B + '" stroke-width="3"') + E(X, Y, 17, 6, 'none', 'stroke-width="4.4"') + E(X, Y, 17, 6, 'none', 'stroke="' + tint(B, .2) + '" stroke-width="2.4"');
      s += G(`rotate(-30 ${X} ${Y})`, E(X, Y, 6, 17, 'none', 'stroke-width="4"') + E(X, Y, 6, 17, 'none', 'stroke="' + shade(B, .1) + '" stroke-width="2"')) + G(`rotate(24 ${X} ${Y})`, E(X, Y, 17, 4, 'none', 'stroke-width="3.6"') + E(X, Y, 17, 4, 'none', 'stroke="#5a8a7a" stroke-width="1.6"'));
      s += LN(D`M${X - 17} ${Y}H${X + 17}`, tint(B, .4), .8, 'stroke-dasharray="1 2"') + C(X, Y, 3.4, MAT.gold, SW(1.3)) + LN(D`M${X - 3} ${Y - 20}L${X + 3} ${Y + 20}`, INK, 1.4);
      return s;
    }
    if (sh === 'waterwheel') {
      let s = water(48);
      s += P('M8 50L44 16L50 22L14 56Z', W, SW(1.8)) + LN('M11 53L47 19', shade(W, .35), 1);
      let d = ''; for (let i = 0; i < 8; i++) { const t = i / 7, x = lerp(12, 46, t), y = lerp(52, 18, t); d += D`M${x - 1.6} ${y - 1.6}l-3.6 -3.6`; }
      s += LN(d, INK, 3.4) + LN(d, MAT.bone, 1.8);
      s += P(ring(48, 16, 8, 3), shade(W, .05), EO + ' ' + SW(1.6)) + spokes(48, 16, 8, 8, W, 1.6) + C(48, 16, 2, MAT.iron, SW(1));
      if (c.use('dragonHead')) s += G(T(50, 30, .62), EM.head('dragon', 0, 0, 1, '#5a8a7a', 0).replace(/^/, ''));
      s += LN('M52 22Q56 28 55 36', '#5aa0c0', 2) + LN('M53 24q2 4 1 9', '#dff2fa', .8);
      return s;
    }
    if (sh === 'bellows') {
      let s = water(52) + P(ring(18, 34, 13, 4), W, EO + ' ' + SW(1.7)) + spokes(18, 34, 13, 8, W, 1.6) + C(18, 34, 2.4, MAT.iron, SW(1.1));
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; s += G(T(18 + Math.cos(a) * 13, 34 + Math.sin(a) * 13, 1, a * 180 / Math.PI), R(-1.4, -3, 2.8, 6, tint(W, .15), .4, SW(1))); }
      s += LN('M18 34L36 28', INK, 3) + LN('M18 34L36 28', MAT.iron, 1.4) + P('M34 24L40 22V34L34 32Z', '#a8743a', SW(1.4));
      s += P('M40 52V26Q46 20 52 26V52Z', '#8a6a5a', SW(1.8)) + LN('M40 32H52M40 38H52M40 44H52M46 26V32M43 32V38M49 32V38M46 38V44', shade('#8a6a5a', .4), .9) + R(43.6, 44, 5, 5, '#2a1a14', 1, SW(1));
      s += EM.flame(46, 23, 10, '#e07030', 1) + EM.flame(46, 22, 6, '#f8c050');
      c.use('flameFx');
      return s;
    }
    if (sh === 'ingot-wootz') {
      const st = '#3a3d46';
      let s = E(32, 42, 20, 7, shade(st, .2), SW(1.8)) + R(12, 34, 40, 8, shade(st, .2), 0, NS) + E(32, 34, 20, 7, st, SW(1.8)) + LN('M12 34V42M52 34V42', INK, 2);
      s += LN('M16 33Q22 30 28 33T40 33T49 32M18 36Q24 34 30 36T42 36M22 30.4Q28 28 34 30.4T44 30', '#c8ccd0', 1, OP(.8)) + E(32, 34, 20, 7, 'none', 'stroke="#e08a2a" stroke-width=".9" ' + OP(.6));
      s += LN('M14 44Q22 47 32 47T50 44', tint(st, .25), 1) + HL('M17 31Q24 28 32 28Q22 30 19 34Z', '#ffffff', .25);
      c.use('waterFx');
      return s;
    }
    if (/犁/.test(look)) return P(band([[8, 9], [17, 17], [28, 29], [37, 40]], [4.6, 4.4, 4.2, 4]), W, SW(1.7)) + P(band([[20, 47], [17, 34], [12, 25]], [3.8, 3.4, 3]), shade(W, .1), SW(1.6)) + R(14, 44, 26, 4.6, tint(W, .1), 1.2, SW(1.6)) +
      P('M35 41L59 47.6L35 54.6L39.6 47.6Z', MAT.iron, SW(1.8)) + HL('M38 43L55 47.6L41 47.6Z', '#b8c0c8') + HL('M10 9.4L17 15.6L18 14.6L11 8.4Z', tint(W, .4));
    if (/算筹/.test(look)) {
      let s = ''; for (let i = 0; i < 7; i++) s += G(T(30, 40, 1, -34 + i * 6), R(-1.1, -30, 2.2, 26, MAT.ivory, 1, SW(1.1)));
      return s + P('M14 38Q10 52 18 56Q30 60 40 54Q46 46 42 38Q36 34 28 36Q20 34 14 38Z', '#b8442e', SW(1.9)) + LN('M16 40Q28 44 42 40', '#6a2a1a', 1.6) + HL('M17 42Q16 50 20 53Q18 46 19 42Z', tint('#b8442e', .35)) + EM.tassel(42, 40, 8, '#c9a24e', 1);
    }
    if (/司南|磁石勺/.test(look)) return P('M5 40L32 27L59 40L32 53Z', MAT.bronze, SW(1.9)) + E(32, 40, 13, 6.4, shade(MAT.bronze, .1), SW(1.4)) + LN('M12 40L16 38M52 40L48 42M32 30L32 32.6M32 50.4V48M20 34l1.6 1.2M44 46l-1.6-1.2', shade(MAT.bronze, .45), 1.1) +
      E(28, 38.6, 6.6, 4.6, '#3a3a42', SW(1.6)) + P(band([[33, 37.6], [41, 35], [49, 31.4]], [3, 2.2, 1.6], 'round'), '#3a3a42', SW(1.4)) + HL('M24 37Q27 35 30 35.6Q27 37 25 39Z', '#9aa0aa');
    if (/铁条|铁铤/.test(look)) {
      let s = ''; for (let i = 0; i < 5; i++) s += G(T(32 + i * 1.6 - 3, 32 - i * 2.4 + 4, 1, -38), P('M-24-3.4L-20-2L20-2L24-3.4V3.4L20 2H-20L-24 3.4Z', i % 2 ? MAT.iron : tint(MAT.iron, .12), SW(1.4)));
      return s + G(T(32, 32, 1, -38), R(-4, -10, 3, 18, '#c8b07a', .6, SW(1.2)) + R(4, -10, 3, 18, '#c8b07a', .6, SW(1.2)));
    }
    if (/暗渠|竖井/.test(look)) return sheetFam(c, { col: '#e4d2a8', body: () => P('M14 26L20 18L26 24L22 26Z', '#8a7a5a', SW(1)) + LN('M14 27H50', '#8a6a4a', 1.2) + LN('M18 40Q32 42 48 36', '#2e6a9a', 2) + LN('M24 27V40.6M30 27V41.2M36 27V40M42 27V38.4', '#5a3a2a', 1.1) + LN('M23 27h2M29 27h2M35 27h2M41 27h2', '#8a6a4a', 2.4) + P('M46 36L50 30L52 36Z', '#5f9e5c', SW(.8)) });
    if (/镐/.test(look)) return diag(c, R(-1.8, -22, 3.6, 52, W, 1, SW(1.7)) + P('M-2-25L-17-20Q-18-26-15-31L-2-29Z', MAT.iron, SW(1.6)) + P('M2-28L18-24L2-22Z', MAT.iron, SW(1.6)) + HL('M-14-28Q-16-24-15.4-22L-4-26Z', '#b8c0c8') + R(-3, -31, 6, 10, '#8a8f96', 1, SW(1.5)));
    if (/铅锤|十字/.test(look)) {
      let s = LN('M32 60V18', INK, 4) + LN('M32 60V18', W, 2.2) + LN('M32 18L40 14', INK, 3.4) + LN('M32 18L40 14', W, 1.8);
      s += LN('M18 14H62M30 8L50 20', INK, 3.6) + LN('M18 14H62M30 8L50 20', '#b8a070', 2);
      for (const [x, y] of [[18, 14], [62, 14], [30, 8], [50, 20]]) s += LN(D`M${x} ${y}V${y + 22}`, '#5a4a3a', .9) + P(D`M${x - 2} ${y + 22}H${x + 2}L${x} ${y + 27}Z`, '#6c737b', SW(1.1));
      return s + C(40, 14, 1.8, MAT.bronze, SW(1));
    }
    return diag(c, R(-1.8, -14, 3.6, 44, W, 1, SW(1.7)) + R(-9, -22, 18, 9, MAT.iron, 1.4, SW(1.7)));
  }

  // ================================================================== 宝物 · 旗 ==
  function flagD(x0, y0, w, h, wav) { const q = wav || 3; return D`M${x0} ${y0}Q${x0 + w * .3} ${y0 - q} ${x0 + w * .55} ${y0}T${x0 + w} ${y0 + q * .4}Q${x0 + w - q * .6} ${y0 + h * .5} ${x0 + w} ${y0 + h + q * .6}Q${x0 + w * .7} ${y0 + h + q * 1.3} ${x0 + w * .45} ${y0 + h}T${x0} ${y0 + h}Z`; }
  function pole(x, y0, y1, col, tip) {
    return LN(D`M${x} ${y1}V${y0}`, INK, 4.2) + LN(D`M${x} ${y1}V${y0}`, col || MAT.wood, 2.4) + (tip === false ? '' : P(D`M${x - 2.4} ${y0 + .4}Q${x - 2.6} ${y0 - 4} ${x} ${y0 - 8}Q${x + 2.6} ${y0 - 4} ${x + 2.4} ${y0 + .4}Z`, tip || MAT.steel, SW(1.4)) + R(x - 2.2, y0, 4.4, 2.6, MAT.bronze, .6, SW(1.1)));
  }
  function bannerFam(c) {
    const look = c.look, sh = c.shape, m = c.m;
    if (sh === 'aquila') {
      const g = MAT.gold, gs = shade(g, .35);
      let s = pole(32, 34, 62, '#8a5a34', false) + R(22, 42, 20, 8, g, 1, SW(1.6)) + LN('M25 45H39M25 47.6H36', gs, 1) + C(32, 36, 3, g, SW(1.3));
      s += P('M32 20Q22 6 6 4Q12 10 13 14Q8 13 5 14Q12 18 16 22Q12 22 10 24Q20 27 28 26Z', g, SW(1.7)) + P('M32 20Q42 6 58 4Q52 10 51 14Q56 13 59 14Q52 18 48 22Q52 22 54 24Q44 27 36 26Z', g, SW(1.7));
      s += LN('M12 10Q20 14 26 20M52 10Q44 14 38 20M10 18Q18 20 26 23M54 18Q46 20 38 23', gs, 1) + P('M28 18Q28 12 32 11Q36 12 36 18L36 28Q32 31 28 28Z', g, SW(1.6)) + P('M32 11Q35 8 38 10Q37 12 35 12.6Z', g, SW(1.2)) + P('M37.4 10.4L40 11.4L37.4 12Z', '#d8a020', SW(.8)) + C(34, 11, .7, INK, NS);
      if (c.use('lightningFx')) s += EM.bolt([[18, 36], [24, 31], [22, 34], [30, 30]], '#f8e080') + EM.bolt([[46, 36], [40, 31], [42, 34], [34, 30]], '#f8e080');
      c.use('eagle');
      return s;
    }
    if (sh === 'draco' || /龙旗|布龙/.test(look)) {
      const cl = [c.m.second, c.m.third, c.m.main].find(isRed) || '#c8302a', st = c.m.native ? c.m.main : '#efe4cc', hd = isGold(c.m.main) ? c.m.main : c.m.native ? MAT.silver : MAT.bronze;
      const tube = [[24, 16], [34, 18], [42, 24], [50, 22], [58, 28], [60, 36]];
      let s = pole(16, 18, 62, '#6a4a2a', false);
      s += P(band(tube, t => lerp(10, 2.4, t)), cl, SW(1.8)) + LN(sm(tube.map(p => [p[0], p[1] - 2])), tint(cl, .4), 1.2) + LN(sm(tube.map(p => [p[0], p[1] + 2.4])), st, 1.6, OP(.9));
      if (c.m.native) s += LN(sm(tube.slice(0, 5).map(p => [p[0], p[1] - .2])), c.m.second, 1, 'stroke-dasharray="2 2.4"');
      s += G(T(17, 15, 1.15), P('M-4 4Q-6-4 0-7Q8-9 12-4L16-5Q14 0 10 1L14 3Q10 6 4 5Q-2 7-4 4Z', hd, SW(1.6)) + P('M10 1L15 3.4L11 2Z', RED, NS) + LN('M0-6L-3-11M3-7L2-12', hd, 1.6) + C(5, -3, 1.1, INK, NS) + LN('M12-4l2 1M13-1l2 .4', INK, .8));
      c.use('dragonHead');
      return s;
    }
    if (/马尾|纛/.test(look)) {
      let s = pole(30, 14, 62, '#6a4a2a', '#a9b4bd');
      s += P('M30 18Q20 22 16 40Q15 48 18 52Q22 44 24 36Q22 46 26 54Q28 44 30 36Q30 46 34 52Q36 42 34 32Q40 40 44 46Q44 34 34 20Z', '#2e2828', SW(1.7)) + LN('M28 22Q22 30 20 44M31 24Q28 34 28 46M33 23Q36 32 40 40', '#5a504c', 1);
      s += R(26.4, 16, 7.2, 4.4, MAT.bronze, 1.2, SW(1.3)) + EM.bell(21, 24, 1, MAT.bronze) + EM.bell(39, 24, 1, MAT.bronze) + LN('M27 19L21 21.6M33 19L39 21.6', INK, 1);
      if (c.use('tassel')) s += EM.tassel(30, 34, 8, '#c03a2a', 0);
      c.use('bells');
      return s;
    }
    if (/横杆/.test(look) && !/黑/.test(look)) {
      const cl = '#a8302a';
      let s = pole(32, 10, 62, '#6a4a2a') + LN('M12 14H52', INK, 3.6) + LN('M12 14H52', '#8a5a34', 2) + C(12, 14, 1.8, MAT.gold, SW(1)) + C(52, 14, 1.8, MAT.gold, SW(1));
      s += P('M14 15H50V42Q32 45 14 42Z', cl, SW(1.8)) + HL('M16 17H48V19H16Z', tint(cl, .35)) + R(23, 23, 18, 11, 'none', 0, 'stroke="' + MAT.gold + '" stroke-width="1.1"') + LN('M26 27H38M27 30.4H37', MAT.gold, 1.2);
      let fr = ''; for (let x = 15; x <= 49; x += 3.4) fr += D`M${x} ${42.6 + Math.sin((x - 14) / 36 * Math.PI) * 1.8}v4.6`; s += LN(fr, MAT.gold, 1.8);
      c.use('tassel');
      return s;
    }
    if (sh === 'banner-kaviani') {
      const cl = '#8a5a34';
      let s = pole(14, 8, 62, '#5a3a2a', false) + C(14, 6, 3.2, MAT.gold, SW(1.4));
      s += P('M15 10H46V38H15Z', cl, SW(1.8)) + LN('M15 10L46 38M46 10L15 38M30.5 10V38M15 24H46', MAT.gold, 1.1);
      for (const [x, y, col] of [[30.5, 24, '#c8382c'], [22.75, 17, '#3a7ab8'], [38.25, 17, '#3a9a6a'], [22.75, 31, '#3a9a6a'], [38.25, 31, '#3a7ab8']]) s += EM.gem(x, y, x === 30.5 ? 3.4 : 2.4, col);
      const tc = ['#c8382c', '#e0b048', '#7a3a8a'];
      for (let i = 0; i < 6; i++) { const x = 17 + i * 5.6; s += P(D`M${x - 1.2} 38L${x - 2 + (i % 2)} 54Q${x} 56 ${x + 2} 54L${x + 1.2} 38Z`, tc[i % 3], SW(1.1)); }
      c.use('tassel'); c.use('gem');
      return s;
    }
    // 普通战旗：牙旗（锯齿边）/ 黑旗（陷阵）
    const black = /黑旗/.test(look) || c.m.main === INK, cl = black ? '#2a2628' : c.m.native ? c.m.cloth : c.m.main, edge = black ? '#a8302a' : '#2a2628';
    let s = pole(14, 7, 62, black ? '#5a3a2a' : '#8a3a2a');
    const d = flagD(15, 10, 36, 26, 3);
    s += P(d, cl, SW(1.8));
    if (/锯齿|牙饰/.test(look) || c.has('boneParts')) { let t = ''; for (let i = 0; i < 6; i++) { const x = 18 + i * 5.6; t += D`M${x} ${36 + Math.sin(i) * .6}l2.8 4.6l2.8 -4.6Z`; } for (let i = 0; i < 4; i++) { const y = 12 + i * 6.2; t += D`M${51 + (i % 2) * .6} ${y}l4.6 2.8l-4.6 2.8Z`; } s += P(t, edge === '#2a2628' ? '#e8d8b0' : edge, SW(1.1)); c.use('boneParts'); }
    s += HL('M17 12Q24 9.6 32 11.4L32 13Q24 11.6 17 14Z', tint(cl, .35));
    if (black || /二字|「/.test(look)) s += LN('M22 16H28M25 16V30M22 22L28 22M21 30H29M34 16L40 16M37 14V31M34 22H40M33.6 27L40.4 27', '#e8e0d0', 1.8);
    else s += C(33, 23, 6.4, '#efe4cc', SW(1.4)) + LN('M30 20H36M33 20V27M30 23.4H36M30 27H36', cl, 1.6);
    return s;
  }

  // ================================================================== 宝物 · 鼓、号、铃 ==
  function drumFam(c) {
    const look = c.look, sh = c.shape, m = c.m;
    if (sh === 'carnyx' || /野猪/.test(look)) {
      const B = MAT.bronze;
      let s = LN('M20 60V22Q20 12 28 9', INK, 5.6) + LN('M20 60V22Q20 12 28 9', B, 3.6) + LN('M18.8 58V24', tint(B, .45), .9) + LN('M20 60q-4 0-6-4', INK, 4) + LN('M20 60q-4 0-6-4', B, 2.4);
      s += P('M24 12Q28 2 40 4Q50 6 54 12L50 14Q46 12 42 14Q46 18 50 20Q42 24 34 20Q26 20 24 12Z', B, SW(1.8)) + P('M50 14L54 12L52 18Z', '#efe6d0', SW(1)) + P('M28 6L30 0L33 5Z', B, SW(1.3)) + C(38, 9, 1.4, INK, NS) + LN('M30 4Q34 0 40 2', '#c84030', 1.4) + P('M42 14Q46 16 50 20Q46 16 42 14Z', RED, NS);
      if (/德斯克/.test(c.it.name)) s += LN('M20 28h-3M20 36h-3M20 44h-3', B, 1.6);
      return s;
    }
    if (sh === 'bells' || /铜铃/.test(look) && !/马尾/.test(look)) {
      let s = (c.use('waterFx') ? water(52, '#2e6a9a') : '') + LN('M18 6V50', INK, 4) + LN('M18 6V50', '#6a4a2a', 2.2) + P('M19 8Q34 6 46 10L44 38Q32 36 19 38Z', '#c8382c', SW(1.8)) + LN('M20 16Q32 14 45 17M20 24Q32 22 44.6 25M20 31Q32 29 44.2 32', '#d8b04a', 1.2) + LN('M26 9V37M34 8V36.6M41 9V37', '#3f9a68', 1, OP(.8));
      for (let i = 0; i < 4; i++) { const x = 24 + i * 8, y = 42 + i * 2.6; s += LN(D`M${x - 4} ${y - 3}L${x} ${y - 1.6}`, INK, 1) + EM.bell(x, y, 1.2, MAT.bronze); }
      s += LN('M19 40Q36 44 52 48', INK, 1.1);
      c.use('bells');
      return s;
    }
    if (/G 字|大号|军号/.test(look)) {
      const B = MAT.bronze;
      return C(30, 34, 17, 'none', 'stroke-width="6"') + C(30, 34, 17, 'none', 'stroke="' + B + '" stroke-width="4"') + C(30, 34, 17, 'none', 'stroke="' + tint(B, .5) + '" stroke-width="1" stroke-dasharray="14 60"') +
        P('M44 22Q50 12 58 8Q60 14 56 20Q52 22 47 25Z', B, SW(1.6)) + E(57, 13, 2.4, 5.4, shade(B, .4), SW(1.2)) + LN('M14 34H46', INK, 3.6) + LN('M14 34H46', MAT.wood, 2) + P('M28 51L24 56L30 55Z', B, SW(1.2)) + (c.use('inscription') ? EM.glyphRow(30, 17, 17, 1, shade(B, .4), c.r) : '');
    }
    if (/胡笳|芦叶/.test(look)) return G(T(32, 32, 1, -40), P('M-3-24L3-24L9 22Q0 27-9 22Z', '#a89a5a', SW(1.8)) + LN('M-2.6-18L4-14M-4-8L5-3M-5 2L6.6 7M-7 12L8 17', shade('#a89a5a', .4), 1.1) + E(0, 22.6, 9, 3, '#5a5030', SW(1.6)) + R(-2.4, -30, 4.8, 7, '#8a7a4a', 1, SW(1.4)) + HL('M-1.6-22L-.4-22L-3 18L-5 18Z', tint('#a89a5a', .4)));
    if (/手鼓|圆框/.test(look)) return E(32, 33, 22, 19, MAT.wood, SW(2)) + E(32, 33, 18.6, 15.6, '#e8d4a8', SW(1.4)) + E(32, 33, 9, 7.6, 'none', 'stroke="#2e3a6a" stroke-width="1.4"') + LN('M23 33H41M32 25.4V40.6M25.6 27.6L38.4 38.4M38.4 27.6L25.6 38.4', '#a8743a', 1, OP(.8)) +
      [0, 1, 2, 3, 4, 5].map(i => { const a = i / 6 * Math.PI * 2; return C(32 + Math.cos(a) * 20.4, 33 + Math.sin(a) * 17.4, 1.6, MAT.gold, SW(.9)); }).join('');
    if (/整木|长鼓/.test(look)) return G(T(32, 34, 1, -24), R(-25, -9, 50, 18, '#8a5a34', 8, SW(2)) + E(-23, 0, 4.4, 8.6, '#5a3a22', SW(1.6)) + R(-12, -2.4, 26, 4.8, '#2a1a14', 2.4, SW(1.2)) + LN('M-18-8V8M18-8V8', shade('#8a5a34', .4), 1.1) +
      G(T(20, 0, .9), C(0, 0, 5.6, '#d8c6a0', SW(1.4)) + C(-2, -1, .9, INK, NS) + C(2, -1, .9, INK, NS) + LN('M-1.6 2.4H1.6', INK, 1))) + G(T(46, 48, 1, 30), R(-1.2, -10, 2.4, 14, MAT.wood, 1, SW(1.2)) + C(0, -10.6, 2.2, '#5a3a22', SW(1.1)));
    if (/铜鼓|太阳纹/.test(look)) {
      const B = MAT.bronze, dk = shade(B, .3);
      let s = P('M8 26Q7 40 12 48Q14 54 18 56H46Q50 54 52 48Q57 40 56 26Z', B, SW(2)) + LN('M10 40Q32 46 54 40', dk, 1.2) + HL('M11 28Q11 38 14 46L17 46Q14 38 14 28Z', tint(B, .4));
      s += E(32, 26, 24, 8.6, tint(B, .15), SW(1.9)) + E(32, 26, 18, 6.2, 'none', 'stroke="' + dk + '" stroke-width="1"') + E(32, 26, 11, 3.8, 'none', 'stroke="' + dk + '" stroke-width="1" stroke-dasharray="1.2 1.2"');
      let st = ''; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; st += D`M32 26L${32 + Math.cos(a) * 7} ${26 + Math.sin(a) * 2.6}`; }
      s += LN(st, dk, 1) + C(32, 26, 2, MAT.gold, SW(1));
      for (const [x, y] of [[12, 25], [52, 25], [24, 19.6], [40, 32]]) s += E(x, y, 2.4, 1.5, '#5a8a6a', SW(1)) + C(x + 1.6, y - .6, .9, '#5a8a6a', SW(.7));
      c.use('sunDisk');
      return s;
    }
    if (sh === 'drum-big' || /夔/.test(look)) {
      let s = C(32, 40, 19, '#5a6a7a', SW(2.2)) + C(32, 40, 15, '#efe6d4', SW(1.4)) + C(32, 40, 15, 'none', 'stroke="#c8a050" stroke-width="1" stroke-dasharray="1 3"');
      [0, 1, 2, 3, 4, 5, 6, 7].forEach(i => { const a = i / 8 * Math.PI * 2; s += C(32 + Math.cos(a) * 17, 40 + Math.sin(a) * 17, 1.1, '#c8a050', NS); });
      s += P('M20 22Q20 14 28 13H38Q44 14 44 20L42 24H22Z', '#6a7a8a', SW(1.7)) + P('M40 14Q46 8 50 12Q50 16 44 18Z', '#6a7a8a', SW(1.5)) + LN('M42 10L40 5M46 10L47 5', MAT.bone, 1.6) + C(46, 12.6, .8, INK, NS) + R(29, 23, 4, 4, '#6a7a8a', 0, SW(1.3)) + LN('M24 15Q30 17 36 15', tint('#6a7a8a', .35), 1);
      if (c.use('lightningFx')) s += EM.bolt([[8, 10], [13, 18], [10, 18], [15, 26]], '#f8e8a0') + EM.bolt([[56, 26], [52, 32], [55, 32], [50, 40]], '#f8e8a0');
      c.use('furWrap'); c.use('boneParts');
      return s;
    }
    if (/鼓架饰虎|巨大的皮鼓/.test(look)) {
      let s = LN('M10 58L16 22M54 58L48 22M12 48H52', INK, 4.4) + LN('M10 58L16 22M54 58L48 22M12 48H52', MAT.wood, 2.6);
      s += C(32, 30, 17, '#8a5a34', SW(2)) + C(32, 30, 13.4, '#e0c898', SW(1.4)) + C(32, 30, 6, 'none', 'stroke="#c8382c" stroke-width="1.2"');
      s += EM.head('tiger', 15, 20, .8, '#e08a2a') + EM.head('tiger', 49, 20, .8, '#e08a2a');
      c.use('tigerHead');
      return s;
    }
    // 鼙鼓：正面鼓面 + 架 + 挂槌
    const lac = /朱漆/.test(look) ? '#b8402c' : c.m.native ? c.m.cloth : c.m.main;
    let s = LN('M16 58L22 38M48 58L42 38M18 52H46', INK, 4.2) + LN('M16 58L22 38M48 58L42 38M18 52H46', MAT.wood, 2.4);
    s += C(32, 30, 17, lac, SW(2.1)) + C(32, 30, 13, '#e8d4a8', SW(1.5)) + HL('M22 24Q26 18 32 17.4Q26 20 24 26Z', '#fff8e8', .7);
    let st = ''; for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; st += C(32 + Math.cos(a) * 15, 30 + Math.sin(a) * 15, .9, MAT.gold, NS); } s += st;
    s += G(T(52, 18, 1, 28), R(-1.2, -12, 2.4, 22, MAT.wood, 1, SW(1.2)) + C(0, -12.6, 2.6, RED, SW(1.2))) + G(T(56, 24, 1, 40), R(-1.2, -12, 2.4, 22, MAT.wood, 1, SW(1.2)) + C(0, -12.6, 2.6, RED, SW(1.2)));
    return s;
  }

  // ================================================================== 宝物 · 乐器 ==
  function strings(a0, a1, b0, b1, n, col, w) { let d = ''; for (let i = 0; i < n; i++) { const t = n > 1 ? i / (n - 1) : .5; d += D`M${lerp(a0[0], a1[0], t)} ${lerp(a0[1], a1[1], t)}L${lerp(b0[0], b1[0], t)} ${lerp(b0[1], b1[1], t)}`; } return LN(d, col || '#f4ecd8', w || .7); }
  function qinBody(c, o) {
    o = o || {};
    const wood = o.wood || '#4a3430', L = 26;
    let s = P(D`M-6.6 ${-L}Q0 ${-L - 2} 6.6 ${-L}L7 ${-L + 9}Q5.6 ${-L + 11} 6.2 ${-L + 13}L6 ${L - 4}Q5 ${L} 0 ${L + .6}Q-5 ${L} -6 ${L - 4}L-6.2 ${-L + 13}Q-5.6 ${-L + 11} -7 ${-L + 9}Z`, wood, SW(1.9)) +
      HL(D`M-5 ${-L + 1}L-4.4 ${L - 5}L-3.4 ${L - 5}L-3.6 ${-L + 1}Z`, tint(wood, .3));
    s += strings([-4, -L + 3], [4, -L + 3], [-3, L - 3], [3, L - 3], o.n || 7, '#efe4c8', .7);
    if (o.hui !== false) { let d = ''; for (let i = 0; i < 13; i++) d += C(-5, -L + 7 + i * 3.4, .65, '#f4f0e6', NS); s += d; }
    s += R(-5.6, -L + 2, 11.2, 2.2, '#2a1e1a', .6, SW(1)) + R(-4.6, L - 4, 9.2, 1.8, '#2a1e1a', .6, SW(1));
    return s;
  }
  function musicFam(c) {
    const look = c.look, sh = c.shape, m = c.m;
    if (/竖琴|箜篌/.test(look) || sh === 'harp') {
      const fr = /紫檀/.test(look) ? '#5a2a2a' : sh === 'harp' ? '#8a6a3a' : '#7a4a2a';
      if (sh === 'harp') {
        let s = P('M16 56L14 14Q14 10 18 10L22 12Q34 20 48 18Q52 18 52 22L50 26Q36 30 22 26L24 56Z', fr, SW(1.9)) + P('M46 22L50 54L44 56L40 26Z', shade(fr, .08), SW(1.6));
        s += strings([22, 26], [40, 26.6], [22, 54], [44, 54], 9, '#f0e6cc', .7);
        s += P('M14 12Q10 4 16 2Q22 2 20 8Z', MAT.gold, SW(1.4)) + C(16.4, 5, .7, INK, NS) + P('M18 2.6L22 1.4L19.6 4Z', '#d8a020', SW(.8));
        for (const [x, y, r] of [[30, 22, -20], [36, 21, 10], [42, 20, -10], [48, 21, 20]]) s += G(T(x, y, 1, r), P('M0 0Q3-3 0-7Q-3-3 0 0Z', '#3f8a4a', SW(.9)));
        c.use('eagle');
        return s;
      }
      // 弓形竖琴（箜篌 / 雅尔）
      let s = P(band([[14, 54], [16, 36], [24, 20], [38, 10], [50, 10]], [6, 5, 4.4, 3.6, 3]), fr, SW(1.8)) + P('M12 50L44 54Q48 56 44 58L12 58Z', shade(fr, .05), SW(1.6));
      s += strings([20, 36], [44, 12], [20, 50], [44, 54], /二十三弦/.test(look) ? 12 : 8, '#f0e6cc', .7);
      if (/摩羯/.test(look) || c.has('eagle')) s += G(T(50, 10, .9), P('M0-3Q6-6 10-3Q12 0 9 2Q12 4 10 6Q5 5 2 3Q-2 2 0-3Z', MAT.gold, SW(1.5)) + C(5, -2, .8, INK, NS) + LN('M9 2Q6 1 4 2', shade(MAT.gold, .4), 1)), c.use('eagle');
      else s += C(50, 10, 2.6, MAT.gold, SW(1.2));
      return s;
    }
    if (/五弦琵琶|直项/.test(look) || /梨形|短颈/.test(look)) {
      const short = /短颈/.test(look), wood = /紫檀/.test(look) ? '#5a2a2a' : '#8a5a34';
      let s = P('M0-4Q-14-2-14 12Q-13 24 0 26Q13 24 14 12Q14-2 0-4Z', wood, SW(1.9)) + HL('M-10 4Q-12 12-9 20Q-11 10-7 2Z', tint(wood, .35));
      s += short ? P('M-3-4L-2.6-14Q0-16 2.6-14L3-4Z', shade(wood, .1), SW(1.6)) + P('M-2.6-14L-6-22L-1-22L2.6-14Z', shade(wood, .2), SW(1.5)) : R(-3, -30, 6, 27, shade(wood, .1), 1, SW(1.6)) + P('M-3.4-30L3.4-30L3-34L-3-34Z', shade(wood, .2), SW(1.4));
      const top = short ? -21 : -32;
      s += strings([-1.6, top], [1.6, top], [-3, 20], [3, 20], short ? 4 : 5, '#f0e6cc', .6) + R(-5, 18, 10, 2.4, '#2a1e1a', .6, SW(1));
      if (!short) for (let i = 0; i < 4; i++) s += LN(D`M-3 ${-24 + i * 5}H3`, MAT.bone, 1.1);
      s += short ? LN('M-6-20l-3-1M-4-22l-2-3M1-21l2-2', INK, 1.4) : LN('M-3-32h-3M-3-29h-3M3-32h3M3-29h3M-3-26h-3', INK, 1.4);
      if (/螺钿/.test(look)) s += C(0, 10, 3, 'none', 'stroke="#e8f0f0" stroke-width="1.1"') + [0, 1, 2, 3, 4].map(i => { const a = i / 5 * Math.PI * 2; return C(Math.cos(a) * 5.4, 10 + Math.sin(a) * 5.4, 1.2, '#e8f0f0', NS); }).join('');
      else s += C(0, 6, 3, '#2a1e1a', SW(1.1));
      return G(T(32, 34, 1, -30), s);
    }
    if (/五弦、|长条木琴|鱼纹/.test(look)) {
      const wood = '#a07a3c';
      let s = P('M-7-28Q0-30 7-28L6 22Q4 28 0 29Q-4 28-6 22Z', wood, SW(1.9)) + strings([-4, -25], [4, -25], [-3.4, 20], [3.4, 20], 5, '#f4ecd8', .7);
      for (let i = 0; i < 5; i++) s += P(D`M${-3.6 + i * 1.8} ${-6 + (i % 2) * 6}l-1 2h2z`, '#efe6d0', SW(.6));
      s += G(T(0, 24, .7), P('M-5 0Q0-5 5 0Q0 5-5 0ZM5 0L8-3V3Z', '#4f9a6a', SW(1.3)) + C(-2.4, -.6, .6, INK, NS));
      return G(T(32, 32, 1, -42), s);
    }
    // 琴（七弦 / 焦尾 / 周郎）
    const burnt = sh === 'qin-burnt' || /焦/.test(look);
    let s = G(T(32, 33, 1, -48), qinBody(c, { wood: burnt ? '#5a3a2a' : c.m.native ? '#4a3430' : shade(c.m.second === MAT.gold ? '#5a3a2a' : c.m.second, .2) }) +
      (burnt ? P('M-6.2 16L-6 22Q-5 26.6 0 27Q5 26.6 6 22L6.2 14Q2 18-1 15Q-4 18-6.2 16Z', '#1e1614', SW(1.4)) + C(-2, 20, .8, '#f08030', NS) + C(2.6, 23, .6, '#f8a040', NS) : '') +
      (c.use('tassel') || c.tier >= 2 ? EM.tassel(0, -27.6, 9, '#c03a2a', 0).replace(/^/, '') : ''));
    if (burnt) s += LN('M18 50Q12 44 16 38T14 26', '#cfd8d0', 1.6, OP(.7)) + LN('M22 52Q18 46 21 40', '#cfd8d0', 1.2, OP(.5)), c.use('flameFx');
    if (/人影|回首/.test(look)) s += G('', P('M48 12Q52 12 52 16Q52 20 48 20Q45 19 45 16Q45 12 48 12ZM42 34Q42 24 48 22Q55 23 56 32L57 44H41Z', mix(c.rc, '#2a2022', .5), NS), OP(.75));
    return s;
  }
  // ================================================================== 宝物 · 珍玩 ==
  const gloss = (x, y, rx, ry, op) => E(x, y, rx, ry, '#ffffff', NS + ' ' + OP(op || .5));
  function beadLoop(cx, cy, rx, ry, n, r, col, a0) {
    let s = ''; a0 = a0 || 0;
    for (let i = 0; i < n; i++) { const a = a0 + i / n * Math.PI * 2, x = cx + Math.cos(a) * rx, y = cy + Math.sin(a) * ry; s += C(x, y, r, col, SW(1.1)) + C(x - r * .35, y - r * .35, r * .3, '#fff', NS); }
    return s;
  }
  function lumps(ps, col, sw) { return ps.map(p => P(smc([[p[0] - p[2], p[1] + p[2] * .2], [p[0] - p[2] * .5, p[1] - p[2] * .8], [p[0] + p[2] * .6, p[1] - p[2] * .7], [p[0] + p[2], p[1] + p[2] * .3], [p[0] + p[2] * .2, p[1] + p[2] * .9]]), col, SW(sw || 1.5)) + gloss(p[0] - p[2] * .3, p[1] - p[2] * .3, p[2] * .3, p[2] * .18, .55)).join(''); }
  function hornD(x0, y0, x1, y1, bend, w) { const mx = (x0 + x1) / 2 + bend[0], my = (y0 + y1) / 2 + bend[1]; return band([[x0, y0], [lerp(x0, mx, .6), lerp(y0, my, .6)], [mx, my], [lerp(mx, x1, .5), lerp(my, y1, .5)], [x1, y1]], t => w * (1 - t * .92), 'round'); }
  function jewelFam(c) {
    const look = c.look, sh = c.shape, m = c.m;
    if (sh === 'comb') {
      const g = MAT.gold, gs = shade(g, .45);
      let s = R(10, 36, 44, 8, g, 1, SW(1.8)); let t = ''; for (let x = 12; x <= 52; x += 2.6) t += D`M${x} 44V58`; s += LN(t, INK, 2.6) + LN(t, g, 1.4);
      s += P('M10 36L12 14H52L54 36Z', '#2a1e16', SW(1.8)) + R(10, 34, 44, 3, g, .6, SW(1.2)) + R(12, 12, 40, 3, g, .6, SW(1.2));
      s += P('M18 34L18 24Q20 20 22 24L22 34ZM19 22Q20 18 21 22Z', g, SW(1)) + P('M42 34L42 24Q44 20 46 24L46 34ZM43 22Q44 18 45 22Z', g, SW(1)) + P('M26 34L28 26Q32 22 38 24L40 26L38 34L35 34L34 28L30 28L29 34Z', g, SW(1)) + C(32, 20, 2, g, SW(1)) + LN('M24 24L30 18M40 24L46 18', g, 1.6);
      if (c.use('lionHead')) s += P('M14 14Q12 8 18 8Q16 12 18 14ZM50 14Q52 8 46 8Q48 12 46 14Z', g, SW(1));
      return s;
    }
    if (sh === 'pearl' || /蚌壳/.test(look)) {
      const sh1 = '#e8d8d0';
      let s = P('M8 40Q8 54 32 56Q56 54 56 40Z', sh1, SW(1.9)) + LN('M14 44Q32 52 50 44M18 48Q32 54 46 48', shade(sh1, .2), .9);
      s += P('M8 40Q6 18 32 14Q58 18 56 40Q44 36 32 37Q20 36 8 40Z', '#f0d0d8', SW(1.9)) + LN('M32 15V36M20 18L24 37M44 18L40 37M12 26L18 38M52 26L46 38', shade('#f0d0d8', .2), .9);
      s += C(32, 40, 6, '#f6f2ea', SW(1.5)) + C(30, 38, 2.2, '#ffffff', NS) + C(32, 40, 9, 'none', 'stroke="#ffffff" stroke-width="1" ' + OP(.5));
      c.use('gem');
      return s;
    }
    if (sh === 'glass-cup') {
      const gl = '#7ac8c0';
      return P('M16 14H48L44 50Q32 56 20 50Z', gl, SW(2) + ' fill-opacity=".6"') + E(32, 14, 16, 4, tint(gl, .3), SW(1.6) + ' fill-opacity=".8"') + LN('M18 24L30 36L18 48M46 24L34 36L46 48M24 16L32 26L40 16', '#efe6d4', 1, OP(.8)) +
        HL('M19 18L23 18L22 46L20 46Z', '#ffffff', .75) + R(24, 52, 16, 4, shade(gl, .1), 2, SW(1.5)) + E(32, 34, 26, 26, 'none', 'stroke="#efe6d4" stroke-width=".8" stroke-dasharray="1 5" ' + OP(.6));
    }
    if (sh === 'table') {
      const w = '#a8643a';
      return LN('M18 38L14 58M46 38L50 58M32 42V60', INK, 4.4) + LN('M18 38L14 58M46 38L50 58M32 42V60', '#efe6d4', 2.4) + E(32, 34, 26, 10, shade(w, .2), SW(1.8)) + E(32, 32, 26, 10, w, SW(1.9)) +
        EM.spiral(26, 31, 6, shade(w, .35), 1) + EM.spiral(40, 33, 4.4, shade(w, .35), 1) + LN('M10 30Q20 26 30 27M36 37Q46 38 54 34', shade(w, .3), .9) + HL('M12 30Q18 24 32 23Q20 26 15 32Z', tint(w, .4));
    }
    if (sh === 'coin' || /金币/.test(look)) {
      const g = MAT.gold, gs = shade(g, .4);
      let s = c.use('chain') ? EM.chain(32, 4, 32, 14, 3, MAT.gold) : '';
      s += C(32, 34, 19, g, SW(2)) + C(32, 34, 15.6, 'none', 'stroke="' + gs + '" stroke-width="1" stroke-dasharray="1 1.6"');
      s += P('M26 46Q24 40 27 36Q24 32 26 26Q30 20 36 22Q40 24 40 30L42 33L40 34Q40 38 37 40L38 46Z', tint(g, .1), SW(1.3)) + LN('M27 24Q31 20 37 22M26 28Q24 26 25 24', '#5f9e5c', 1.4) + C(36, 29, .7, INK, NS);
      s += HL('M17 28Q20 18 30 15Q22 20 20 30Z', '#fff4c8', .8);
      return s;
    }
    if (/玉璧/.test(look)) {
      const jd = '#cfe2d2';
      let s = P(ring(32, 30, 19, 6.4), jd, EO + ' ' + SW(2)) + C(32, 30, 17, 'none', 'stroke="' + shade(jd, .25) + '" stroke-width=".8"') + C(32, 30, 8.4, 'none', 'stroke="' + shade(jd, .25) + '" stroke-width=".8"');
      let d = ''; for (let rr = 10.6; rr < 16; rr += 2.6) { const n = Math.round(rr * 2.1); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + rr; d += C(32 + Math.cos(a) * rr, 30 + Math.sin(a) * rr, .8, shade(jd, .2), NS); } } s += d;
      s += HL('M17 22Q22 13 32 11.6Q24 15 19.6 24Z', '#ffffff', .6) + LN('M32 23.6V4', '#b8402c', 1.6) + EM.tassel(32, 49, 10, '#b8402c', 0);
      return s;
    }
    if (/锦缎|锦/.test(look) && /匹|卷/.test(look)) {
      const base = '#b8302a';
      let s = P('M14 24L46 24L52 54L18 56Z', base, SW(1.8));
      for (const [x, y] of [[24, 32], [38, 32], [27, 46], [42, 46]]) s += C(x, y, 5, 'none', 'stroke="#e8c050" stroke-width="1.4"') + C(x, y, 5, 'none', 'stroke="#f4ecd8" stroke-width="1.4" stroke-dasharray="0 2.4"') + C(x, y, 2.4, '#3a7ab8', SW(.8));
      s += LN('M18 39H48M17 26L52 52', '#3f8a5a', 1, OP(.6));
      s += R(10, 12, 42, 13, base, 6.4, SW(1.9)) + E(10.4, 18.5, 3.4, 6.4, tint(base, .25), SW(1.5)) + EM.spiral(10.4, 18.5, 4, shade(base, .4), .8) + LN('M18 15H48M18 21H48', '#e8c050', 1.4) + LN('M20 18H48', '#3a7ab8', 1.2);
      return s;
    }
    if (/贮贝|筒形器/.test(look)) {
      const B = MAT.bronze;
      let s = P('M14 30Q12 42 15 54H49Q52 42 50 30Z', B, SW(2)) + LN('M14.6 40Q32 44 49.4 40M15 48Q32 51 49 48', shade(B, .4), 1) + HL('M17 32Q15 42 17.6 52L20 52Q18 42 19.6 32Z', tint(B, .4));
      s += P('M8 34Q4 30 8 26L12 30', 'none', SW(3)) + LN('M8 34Q4 30 8 26L12 30', B, 1.6) + P('M56 34Q60 30 56 26L52 30', 'none', SW(3)) + LN('M56 34Q60 30 56 26L52 30', B, 1.6);
      s += E(32, 30, 18, 5, tint(B, .2), SW(1.8));
      for (const [x, y, k] of [[22, 28, 1], [28, 31, .9], [38, 31, .9], [44, 28, 1], [32, 25, 1.4]]) s += G(T(x, y, k), C(0, -8, 1.6, B, SW(1)) + P('M-2-6L2-6L2.6 0H-2.6Z', B, SW(1)));
      return s;
    }
    if (/贝珠/.test(look)) return beadLoop(32, 30, 18, 20, 22, 2.6, '#f2ecdc') + beadLoop(32, 33, 11, 13, 14, 2.2, '#e8dcc0', .2) + LN('M32 50V56', '#6f8f7a', 1.6) + EM.tassel(32, 55, 7, '#6f8f7a', 0);
    if (/貂皮|皮/.test(look) && /卷/.test(look)) {
      const fur = '#4a4044', sh2 = '#7a7074';
      let s = P('M8 40Q20 50 32 46Q46 44 54 50Q48 56 36 56Q20 58 8 48Z', fur, SW(1.8)) + P(hornD(50, 50, 60, 36, [4, 2], 5), fur, SW(1.6));
      s += R(12, 18, 36, 22, fur, 11, SW(2)) + E(13, 29, 5, 11, shade(fur, .1), SW(1.6)) + EM.spiral(13, 29, 6, sh2, 1) + LN('M22 22Q30 20 40 22M22 27Q32 25 44 27M22 33Q32 31 44 33', sh2, 1.1) + HL('M20 20Q32 17 44 20L44 22Q32 19 20 22Z', '#8a8488', .7);
      s += G(T(46, 20, 1), P('M0 4Q-4 0 0-5Q5-6 7-1Q6 3 0 4Z', fur, SW(1.4)) + C(3, -1.6, .7, '#e0d0b0', NS) + P('M-1-4L-1-8L2-5Z', fur, SW(1)));
      return s;
    }
    if (/耳杯|漆盘/.test(look)) {
      const red = '#b03a2e', blk = '#2a2224';
      return E(32, 42, 26, 11, blk, SW(2)) + E(32, 41, 21, 8.4, red, SW(1.2)) + E(32, 41, 15, 5.6, 'none', 'stroke="' + MAT.gold + '" stroke-width=".9" stroke-dasharray="2 1.6"') +
        P('M14 28Q12 22 20 22H44Q52 22 50 28Q48 36 32 37Q16 36 14 28Z', blk, SW(1.8)) + P('M16 26Q16 23.6 21 23.6H43Q48 23.6 48 26Q46 30 32 31Q18 30 16 26Z', red, SW(1.2)) + P('M10 24Q8 20 14 21L16 25ZM54 24Q56 20 50 21L48 25Z', blk, SW(1.4)) + EM.curl(32, 34, .5, MAT.gold, .9);
    }
    if (/金牌|虎噬羊/.test(look)) {
      const g = MAT.gold, gs = shade(g, .45);
      let s = R(8, 18, 48, 30, g, 2, SW(2)) + R(11, 21, 42, 24, '#2a1e16', 1, SW(1.2)) + LN('M8 18H56M8 48H56', gs, 1.4, 'stroke-dasharray="1.6 1.4"');
      s += P('M14 42Q14 30 22 28Q30 24 38 28Q44 26 48 30L50 26Q53 30 50 34Q46 34 44 38L46 42H40L38 38Q30 40 24 38L22 42Z', g, SW(1.4)) + LN('M22 32Q26 30 30 32M30 30L32 36M36 30L37 36', gs, 1.1) + C(46, 30, .8, INK, NS);
      s += P('M16 26Q18 22 22 23Q22 27 18 28Z', g, SW(1.2)) + LN('M17 24Q15 21 18 21', gs, 1);
      c.use('tigerHead'); c.use('eagle');
      return s;
    }
    if (/羊脂白玉|籽料|白玉/.test(look)) return P(smc([[14, 36], [18, 22], [32, 16], [46, 20], [52, 34], [44, 48], [28, 50], [16, 46]]), '#f2eee0', SW(2)) + P(smc([[40, 44], [48, 36], [52, 38], [46, 48]]), '#c89a5a', SW(1.2)) + HL('M20 28Q24 20 32 19Q24 24 22 32Z', '#ffffff', .9) + gloss(26, 24, 4, 2, .6);
    if (/青金石/.test(look)) {
      let s = P('M12 40L16 24L28 16L44 18L54 30L50 46L34 52L18 50Z', '#2a3f8f', SW(2)) + P('M28 16L30 30L16 24ZM30 30L44 18L54 30ZM30 30L50 46L34 52ZM30 30L18 50', 'none', 'stroke="#1a2a6a" stroke-width="1"') + HL('M16 24L28 16L30 30Z', '#4a62b8');
      for (const p of [[22, 30], [36, 24], [42, 38], [26, 44], [46, 30], [32, 40]]) s += C(p[0], p[1], .9, '#f0c850', NS);
      return s;
    }
    if (/犀角/.test(look)) {
      let s = '';
      if (/玳瑁/.test(look)) s += G(T(40, 40, 1, 16), P('M-14 0L-8-9L8-9L14 0L8 9L-8 9Z', '#c88a3a', SW(1.8)) + C(-5, -2, 2.4, '#5a2a14', NS) + C(4, 3, 3, '#5a2a14', NS) + C(6, -4, 1.6, '#5a2a14', NS) + HL('M-11-1L-7-7L0-7Z', '#f0c070', .7));
      s += P(hornD(18, 54, 40, 10, [-10, -2], 16), '#4a3c36', SW(2)) + LN('M14 52Q14 40 22 30', '#7a6a62', 1.4) + LN('M12 54Q18 56 24 54', '#6a5a50', 1.6) + HL('M16 46Q16 34 26 22Q20 34 19 46Z', '#9a8a80', .8) + HL('M30 22Q36 14 39 11.6Q35 18 32 24Z', '#c8b8a8', .7);
      return s;
    }
    if (/玳瑁/.test(look)) { let s = ''; for (const [x, y, r] of [[24, 28, -14], [38, 36, 10], [28, 44, 30]]) s += G(T(x, y, 1, r), P('M-12 0L-7-8L7-8L12 0L7 8L-7 8Z', '#c88a3a', SW(1.7)) + C(-4, -2, 2.2, '#5a2a14', NS) + C(3.4, 2.6, 2.8, '#5a2a14', NS) + C(5, -4, 1.4, '#5a2a14', NS) + HL('M-9.6-1L-6-6.4L0-6.4Z', '#f0c070', .7)); return s; }
    if (/金锭/.test(look)) {
      let s = E(32, 44, 24, 9, MAT.wood, SW(2)) + E(32, 42, 20, 6.6, tint(MAT.wood, .15), SW(1.2));
      const ing = (x, y) => P(D`M${x - 6} ${y}Q${x - 7} ${y - 4} ${x - 4} ${y - 4}Q${x} ${y - 2} ${x + 4} ${y - 4}Q${x + 7} ${y - 4} ${x + 6} ${y}Q${x} ${y + 2.6} ${x - 6} ${y}Z`, MAT.gold, SW(1.4)) + HL(D`M${x - 4} ${y - 3}Q${x} ${y - 1.4} ${x + 3} ${y - 3}L${x + 2} ${y - 1.6}Q${x} ${y - .6} ${x - 3} ${y - 1.6}Z`, '#fff0b0');
      for (const [x, y] of [[22, 42], [34, 44], [44, 41], [28, 37], [40, 36], [34, 31]]) s += ing(x, y);
      return s;
    }
    if (/胡椒/.test(look)) {
      const sack = '#c8a878';
      let s = P('M14 30Q10 46 16 54Q32 60 48 54Q54 46 50 30Q40 26 32 28Q24 26 14 30Z', sack, SW(2)) + P('M14 30Q20 22 24 26Q32 20 40 26Q46 22 50 30Q40 36 32 34Q24 36 14 30Z', shade(sack, .1), SW(1.6));
      let d = ''; for (let i = 0; i < 18; i++) d += C(20 + (i * 7.3) % 24, 26 + (i * 3.7) % 6, 1.3, '#2a2422', NS); s += d + LN('M18 40l4 2M28 46l4-1M40 42l4 2M24 52l4-1', shade(sack, .3), 1);
      s += C(54, 56, 1.3, '#2a2422', NS) + C(58, 53, 1.3, '#2a2422', NS) + C(9, 55, 1.3, '#2a2422', NS) + LN('M16 33Q32 38 48 33', '#8a6a4a', 1.4);
      return s;
    }
    if (/珍珠/.test(look) && sh !== 'pearl') return beadLoop(32, 30, 17, 19, 20, 2.8, '#f4f0e6') + C(32, 52, 3.6, '#f4f0e6', SW(1.2)) + gloss(31, 51, 1.2, .8, .9) + (c.use('gem') ? EM.gem(32, 11, 2.6, '#d8383a') : '');
    if (/绿柱石|六棱/.test(look)) {
      const gc = '#5ab8a0';
      return P('M22 52L18 20L32 8L46 20L42 52Z', gc, SW(2)) + P('M18 20L32 8L46 20L32 26Z', tint(gc, .35), SW(1.4)) + LN('M32 26V52M24 22.4L26 52M40 22.4L38 52', shade(gc, .25), 1) + HL('M20 24L24 23L26 50L23 50Z', '#ffffff', .5) +
        P('M40 54L46 40L52 42L48 56Z', shade(gc, .08), SW(1.4)) + P('M10 54L14 44L19 46L16 56Z', shade(gc, .08), SW(1.4));
    }
    if (/乳香/.test(look)) {
      const bk = '#b08a5a';
      let s = P('M10 34L14 54Q32 60 50 54L54 34Z', bk, SW(2)) + LN('M12 40Q32 46 53 40M13 46Q32 52 52.6 46', shade(bk, .4), 1) + LN('M18 36L20 55M26 37L27 57M34 37V57M42 37L41 56M49 36L47 55', shade(bk, .3), .8);
      s += lumps([[18, 32, 4], [27, 29, 4.6], [37, 30, 4.4], [46, 32, 4], [32, 24, 4]], '#f4ecd0', 1.4) + E(32, 34, 22, 4, 'none', 'stroke="' + shade(bk, .2) + '" stroke-width="2"');
      return s;
    }
    if (/没药/.test(look)) return lumps([[22, 40, 8], [40, 42, 7], [32, 28, 7], [46, 30, 5]], '#8a3a22', 1.7);
    if (/象牙/.test(look) && !/犀/.test(look)) return P(hornD(12, 54, 50, 10, [-8, 8], 9), '#f0e6cc', SW(1.9)) + P(hornD(52, 54, 14, 10, [8, 8], 9), '#e8dcc0', SW(1.9)) + R(26, 40, 12, 5, '#a84a2a', 1.4, SW(1.4)) + HL('M14 50Q14 36 30 22Q18 36 17 50Z', '#fffaf0', .8);
    if (/玻璃瓶/.test(look)) {
      const gl = '#5ab4b0';
      return P('M28 8H36V22Q48 28 48 40Q48 54 32 56Q16 54 16 40Q16 28 28 22Z', gl, SW(2) + ' fill-opacity=".72"') + R(26, 6, 12, 4, tint(gl, .3), 1.6, SW(1.5)) + HL('M21 34Q22 28 28 26Q24 32 24 40Z', '#ffffff', .7) + LN('M20 44Q32 48 44 44', tint(gl, .45), 1) + gloss(40, 46, 2, 3, .35);
    }
    if (/双耳瓶/.test(look)) {
      const cl = '#c07a4a';
      return P('M27 10H37L38 16Q48 22 46 38Q44 50 34 58L32 62L30 58Q20 50 18 38Q16 22 26 16Z', cl, SW(2)) + P('M26 16Q16 16 18 26', 'none', SW(4)) + LN('M26 16Q16 16 18 26', cl, 2.2) + P('M38 16Q48 16 46 26', 'none', SW(4)) + LN('M38 16Q48 16 46 26', cl, 2.2) +
        E(32, 10, 6, 2.6, '#8a5a4a', SW(1.5)) + HL('M22 26Q22 40 28 52Q24 40 25 26Z', tint(cl, .35)) + LN('M20 30Q32 34 44 30', shade(cl, .3), 1) + R(29, 6, 6, 4, '#7a2a1a', 1, SW(1.2));
    }
    if (/琥珀/.test(look)) {
      const am = '#e0a030';
      let s = P('M8 46Q14 38 26 42Q32 36 40 40Q50 36 56 46Q52 56 32 56Q12 56 8 46Z', '#e0b896', SW(1.8));
      s += lumps([[22, 40, 6], [34, 36, 6.6], [44, 41, 5], [30, 46, 5], [16, 46, 4]], am, 1.4);
      return s + P('M33 35l2-1 2 1-2 1z', '#5a3a14', NS);
    }
    if (/鹿形/.test(look) || /金鹿/.test(look)) {
      const g = MAT.gold, gs = shade(g, .4);
      return P('M12 40Q12 32 20 30L38 28Q46 26 48 20L52 22Q52 30 46 34L48 46L44 46L40 38H24L20 46H16L18 38Q12 42 12 40Z', g, SW(1.9)) + P('M46 20Q42 12 36 10Q40 14 40 18Q34 12 28 12Q34 16 36 20Q30 18 26 20Q34 22 42 22Z', g, SW(1.5)) +
        LN('M22 32Q30 30 38 32M24 36Q28 34 32 36', gs, 1) + C(49, 24, .8, INK, NS) + EM.curl(26, 34, .5, gs, .9) + HL('M14 36Q16 32 22 31Q18 34 16 38Z', tint(g, .5));
    }
    if (/鸵鸟蛋/.test(look)) return E(32, 34, 17, 21, '#f2ead6', SW(2)) + LN('M16 28Q32 32 48 28M15.4 38Q32 42 48.6 38', '#a84a2a', 2.2) + LN('M17 33L21 30L25 33L29 30L33 33L37 30L41 33L45 30L47 33', '#6a2a5a', 1.4) + C(32, 20, 3, 'none', 'stroke="#6a2a5a" stroke-width="1.2"') + C(32, 48, 3, 'none', 'stroke="#6a2a5a" stroke-width="1.2"') + HL('M20 26Q22 16 30 14Q24 20 23 28Z', '#ffffff', .8);
    // 回落：一枚宝石
    return P('M20 22L32 12L44 22L32 54Z', m.gem, SW(2)) + P('M20 22H44L32 30Z', tint(m.gem, .35), SW(1.2)) + HL('M24 23L32 15L31 28Z', '#ffffff', .6);
  }

  // ================================================================== 宝物 · 药 ==
  function medFam(c) {
    const look = c.look, sh = c.shape;
    if (sh === 'book-medical' || /竹简/.test(look)) return bookFam(c);
    if (sh === 'pouch-scroll' || /布囊/.test(look)) {
      const cl = '#3a6a8a';
      return G(T(38, 18, 1, 24), R(-3.6, -10, 7.2, 22, '#d8c49a', 3, SW(1.6)) + E(0, -10, 3.6, 1.6, tint('#d8c49a', .2), SW(1.2))) + herb(22, 20, .9, '#5f9e7c') +
        P('M14 30Q8 46 16 54Q32 60 48 54Q56 46 50 30Q44 26 32 28Q20 26 14 30Z', cl, SW(2)) + P('M16 30Q24 34 32 32Q40 34 48 30', 'none', 'stroke="' + shade(cl, .4) + '" stroke-width="1.6"') + LN('M18 32Q30 38 48 32', '#d8c49a', 1.6) + EM.tassel(44, 33, 8, '#d8c49a', 2) + HL('M18 36Q16 46 20 50Q18 42 21 36Z', tint(cl, .35));
    }
    if (/贝叶/.test(look)) return G('translate(0 -10) scale(.92)', palmFam(c)) + P('M20 44Q20 56 32 56Q44 56 44 44Z', '#8a8a86', SW(1.9)) + E(32, 44, 12, 3.4, shade('#8a8a86', .2), SW(1.5)) + G(T(42, 40, 1, 30), R(-1.8, -10, 3.6, 14, '#a0a09a', 1.6, SW(1.3))) + herb(24, 42, .5, '#5f9e5c');
    if (/沉香|青烟/.test(look)) return lumps([[22, 46, 8], [38, 48, 7], [31, 38, 6]], '#2e2420', 1.7) + LN('M30 32Q24 24 30 18T28 6', '#9ab0a8', 1.6, OP(.8)) + LN('M36 34Q42 26 37 20', '#9ab0a8', 1.3, OP(.6)) + LN('M22 46l6-2M36 48l5 1', '#6a5048', 1);
    if (/香脂/.test(look)) return lumps([[24, 42, 8], [40, 40, 7], [32, 30, 6], [44, 52, 4], [18, 52, 3.6]], '#d8902a', 1.6);
    if (/手术|木箱/.test(look)) {
      const W = '#8a5a34';
      let s = P('M10 30L18 22H54L46 30Z', tint(W, .2), SW(1.8)) + P('M46 30L54 22V44L46 52Z', shade(W, .2), SW(1.8)) + R(10, 30, 36, 22, W, 0, SW(1.8)) + R(14, 34, 28, 14, '#5a1e1a', 0, SW(1.2));
      s += P('M18 6L22 8L26 30L24 31Z', '#c8a050', SW(1.2)) + LN('M20 7L24.6 30', tint('#c8a050', .4), .7) + P('M30 8L34 30L32 30L29 12Z', '#c8a050', SW(1.1)) + P('M38 10Q40 6 42 10L40 30H39Z', '#c8a050', SW(1.1)) + LN('M17 40H39M17 44H33', '#c8a050', 1.6);
      return s;
    }
    // 陶罐药膏 + 绷带
    const pot = '#9a6a4a';
    return P('M14 30Q10 44 16 52Q24 56 34 54Q40 46 38 30Z', pot, SW(2)) + P('M12 30Q12 22 26 22Q40 22 40 30Q34 34 26 34Q16 34 12 30Z', '#e8dcc0', SW(1.6)) + LN('M13 30Q26 36 39 30', '#7b4e2e', 1.6) + HL('M17 36Q15 44 18 50Q17 42 19 36Z', tint(pot, .35)) +
      G(T(46, 46, 1, -10), E(0, 0, 9, 8, '#ece4cc', SW(1.7)) + E(0, 0, 3, 2.6, '#d8ccb0', SW(1.1)) + P('M8-3Q14 4 10 12L6 11Q9 4 6 1Z', '#ece4cc', SW(1.4)) + LN('M-6-4Q0-7 6-4', '#c8bca0', .8));
  }

  // ================================================================== 宝物 · 护符 ==
  function amuletFam(c) {
    const look = c.look, sh = c.shape, m = c.m;
    if (/方柱|刚卯/.test(look + c.it.name)) {
      const jd = '#cfe2d2', b1 = sealBlock(16, 26, 10, 22, 4, jd), b2 = sealBlock(36, 28, 10, 22, 4, tint(jd, .1));
      return LN('M22 4V22M42 6V24', '#b8402c', 1.6) + LN('M22 4Q32 0 42 6', '#b8402c', 1.6) + b1.s + b2.s + EM.glyphRow(21, 28, 46, 4, shade(jd, .4), c.r, 1) + EM.glyphRow(41, 30, 48, 4, shade(jd, .4), c.r, 1) + EM.tassel(32, 3, 7, '#b8402c', 0).replace(/^/, '') + (c.use('inscription'), c.use('gem'), '');
    }
    if (/勾玉/.test(look)) {
      const jd = '#3fae6a';
      return LN('M14 8Q32 22 50 8', '#c8452c', 1.8) + LN('M32 15V24', '#c8452c', 1.8) + P('M38 30Q38 20 30 20Q20 20 20 32Q20 46 34 52Q30 44 34 40Q38 36 38 30Z', jd, SW(2)) + C(30, 28, 2.6, '#2a2022', SW(1)) + HL('M23 30Q23 23 29 22Q25 26 25 32Z', '#b8f0c8', .7) + (c.use('gem'), '');
    }
    if (/扳指/.test(look)) return E(32, 46, 16, 7, shade('#9a9a90', .3), SW(2)) + R(16, 26, 32, 20, '#9a9a90', 0, NS) + LN('M16 26V46M48 26V46', INK, 2) + E(32, 26, 16, 7, '#b0b0a6', SW(2)) + E(32, 26, 10.6, 4.4, '#3a3634', SW(1.4)) + HL('M19 30H22V44H19Z', '#d0d0c8', .6) + LN('M24 36Q32 38 40 36', shade('#9a9a90', .4), 1);
    if (/金泡|圆泡/.test(look)) return LN('M14 6Q16 26 32 30Q48 26 50 6', '#6a4a2a', 1.8) + C(32, 40, 13, MAT.gold, SW(2)) + C(32, 40, 9.6, 'none', 'stroke="' + shade(MAT.gold, .35) + '" stroke-width="1"') + HL('M24 34Q27 29 32 28Q27 32 26 38Z', '#fff4c8', .9) + R(30, 25, 4, 4, MAT.gold, 1, SW(1.2));
    if (/项圈/.test(look)) {
      const g = MAT.gold;
      return P('M18 46Q8 36 12 24Q18 12 32 12Q46 12 52 24Q56 36 46 46', 'none', 'stroke-width="8"') + P('M18 46Q8 36 12 24Q18 12 32 12Q46 12 52 24Q56 36 46 46', 'none', 'stroke="' + g + '" stroke-width="5.6"') +
        P('M18 46Q8 36 12 24Q18 12 32 12Q46 12 52 24Q56 36 46 46', 'none', 'stroke="' + shade(g, .4) + '" stroke-width="5.6" stroke-dasharray="1.2 2.4"') + C(18, 47, 4.4, g, SW(1.7)) + C(46, 47, 4.4, g, SW(1.7)) + C(16.6, 45.6, 1.4, '#fff4c8', NS) + C(44.6, 45.6, 1.4, '#fff4c8', NS);
    }
    if (/棒形吊坠/.test(look)) return LN('M20 6Q32 18 44 6', '#6a4a2a', 1.6) + C(32, 13, 2.6, 'none', 'stroke="' + MAT.bronze + '" stroke-width="1.6"') + G(T(32, 34, 1, 0), P('M-2.4-18L2.4-18L3.4 2Q6 4 6 10Q6 18 0 20Q-6 18-6 10Q-6 4-3.4 2Z', MAT.bronze, SW(1.8)) + LN('M-4 8H4M-4 12H4', shade(MAT.bronze, .4), 1) + HL('M-1.6-16L-.6-16L-1.6 2L-2.4 2Z', tint(MAT.bronze, .5)));
    if (/氏族徽记|塔姆加/.test(look + c.it.name)) return C(32, 34, 19, MAT.bronze, SW(2)) + C(32, 34, 15.6, 'none', 'stroke="' + shade(MAT.bronze, .35) + '" stroke-width="1"') + LN('M32 22V46M24 26Q24 34 32 34Q40 34 40 26M26 46H38', '#4a2a1a', 2.6) + C(32, 13, 2.4, 'none', 'stroke="' + MAT.bronze + '" stroke-width="1.6"') + HL('M18 28Q21 20 28 17Q22 22 20 30Z', '#f0c890', .7);
    if (/穿孔金币/.test(look)) return LN('M16 6Q32 22 48 6', '#5a4a86', 1.6) + C(32, 36, 16, MAT.gold, SW(2)) + C(32, 23.6, 1.6, '#2a2022', NS) + C(32, 36, 12.6, 'none', 'stroke="' + shade(MAT.gold, .4) + '" stroke-width=".9" stroke-dasharray="1 1.4"') +
      P('M27 46Q25 40 28 37Q25 33 28 29Q32 26 36 28Q39 31 38 35L39.6 37L38 38Q38 42 36 44L37 46Z', tint(MAT.gold, .12), SW(1.2)) + HL('M20 30Q22 24 28 22Q22 26 22 32Z', '#fff4c8', .8);
    if (sh === 'anklet') {
      const g = MAT.gold;
      let s = P('M16 40Q10 26 22 18Q32 12 42 18Q52 26 46 40', 'none', 'stroke-width="8"') + P('M16 40Q10 26 22 18Q32 12 42 18Q52 26 46 40', 'none', 'stroke="' + g + '" stroke-width="5.6"') + C(16, 41, 3.6, g, SW(1.6)) + C(46, 41, 3.6, g, SW(1.6));
      s += LN('M24 18l-1-2M32 14.6v-2M40 18l1-2', g, 1.4);
      for (const [x, y, r] of [[28, 48, 3.4], [36, 52, 3], [24, 56, 2.6], [42, 46, 2.4], [32, 58, 2.2]]) s += EM.gem(x, y, r, '#d8302a');
      if (c.use('flameFx')) s += EM.flame(31, 44, 9, '#f07020') + EM.flame(31, 43, 5, '#f8c040');
      c.use('gem');
      return s;
    }
    if (sh === 'fist-wraps') {
      const sk = '#d8a880', lt = '#8a5a34';
      return P('M16 52Q12 40 16 28Q18 20 26 20H42Q50 20 50 30V42Q50 52 42 56H24Q18 56 16 52Z', sk, SW(2)) + LN('M24 20V30M33 20V31M42 21V31', shade(sk, .35), 1.3) + P('M14 34Q12 28 18 28Q24 30 26 36Q22 40 16 38Z', sk, SW(1.7)) +
        LN('M16 40L50 34M15 46L50 40M17 52L48 46M22 56L49 22', INK, 4) + LN('M16 40L50 34M15 46L50 40M17 52L48 46M22 56L49 22', lt, 2.4) + LN('M28 58Q24 62 18 60', lt, 2);
    }
    if (sh === 'rope-belt') {
      const rp = '#ece4cc';
      let s = P('M6 26Q32 18 58 26', 'none', 'stroke-width="9"') + P('M6 26Q32 18 58 26', 'none', 'stroke="' + rp + '" stroke-width="7"') + P('M6 26Q32 18 58 26', 'none', 'stroke="' + shade(rp, .3) + '" stroke-width="7" stroke-dasharray="1.6 3.4"');
      for (const x of [16, 32, 48]) s += P(D`M${x - 3} 25L${x + 2} 25L${x - 1} 31L${x + 4} 31L${x} 38L${x + 5} 38L${x + 1} 46L${x - 3} 46L${x + 1} 38L${x - 4} 38L${x} 31L${x - 5} 31Z`, '#ffffff', SW(1.2));
      s += C(32, 22.4, 3.6, '#c8452c', SW(1.4)) + LN('M30 26Q26 40 28 52M34 26Q38 40 36 52', rp, 3) + LN('M30 26Q26 40 28 52M34 26Q38 40 36 52', INK, .9, 'stroke-dasharray="2 3"');
      return s;
    }
    if (sh === 'armguard') {
      const bl = '#2a4fae';
      let s = P('M12 18Q32 12 52 18L50 48Q32 54 14 48Z', bl, SW(2)) + LN('M12 18Q32 12 52 18M14 48Q32 54 50 48', '#d8b04a', 2) + LN('M13 24Q32 18 51.6 24M13.8 43Q32 49 50.4 43', '#c8302a', 1.2);
      const cs = ['#d8b04a', '#c8302a', '#3fae6a', '#efe6d4', '#d8b04a'];
      for (let i = 0; i < 5; i++) s += EM.star4(18 + i * 7, 33 - Math.sin(i / 4 * Math.PI) * 2, 3.4, cs[i]);
      s += LN('M18 33Q32 29 46 33', '#efe6d4', .8, 'stroke-dasharray="1 1.6"') + EM.cloud(22, 40, .6, tint(bl, .3), shade(bl, .3)) + EM.cloud(42, 40, .6, tint(bl, .3), shade(bl, .3)) + LN('M12 22L6 20M12 44L6 46M52 22L58 20M52 44L58 46', '#d8b04a', 1.6);
      c.use('cloudPattern'); c.use('inscription');
      return s;
    }
    return C(32, 34, 14, MAT.gold, SW(2)) + LN('M18 8Q32 22 46 8', '#6a4a2a', 1.6);
  }

  // ================================================================== 宝物 · 圣物 ==
  function relicFam(c) {
    const look = c.look, sh = c.shape, m = c.m;
    if (/铜镜/.test(look)) {
      const B = MAT.bronze, dk = shade(B, .4);
      let s = C(36, 34, 20, tint(B, .45), SW(1.6)) + HL('M28 20Q36 16 46 22Q38 20 30 24Z', '#ffffff', .6);
      s += C(30, 32, 20, B, SW(2)) + C(30, 32, 16, 'none', 'stroke="' + dk + '" stroke-width="1"') + C(30, 32, 8, 'none', 'stroke="' + dk + '" stroke-width="1"') + C(30, 32, 3.6, tint(B, .2), SW(1.3));
      let d = ''; for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; d += D`M${30 + Math.cos(a) * 16} ${32 + Math.sin(a) * 16}L${30 + Math.cos(a) * 18.4} ${32 + Math.sin(a) * 18.4}`; } s += LN(d, dk, 1);
      for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + .6; s += EM.curl(30 + Math.cos(a) * 12, 32 + Math.sin(a) * 12, .55, dk, 1); }
      return s;
    }
    if (/立佛/.test(look)) {
      const st = '#8a8e90', dk = shade(st, .35);
      return C(32, 15, 10, tint(c.rc, .2), NS + ' ' + OP(.35)) + C(32, 15, 9, 'none', 'stroke="' + dk + '" stroke-width="1"') + P('M22 58L24 30Q26 24 32 24Q38 24 40 30L42 58Z', st, SW(2)) + C(32, 16, 6, st, SW(1.8)) + C(32, 9.6, 2.6, st, SW(1.4)) +
        LN('M27 32Q32 36 37 32M26 38Q32 43 38 38M25.4 44Q32 50 38.6 44M25 50Q32 56 39 50', dk, 1) + LN('M30 16h1M33 16h1M31 19h2', dk, .9) + P('M38 32Q44 34 42 40L40 40Z', st, SW(1.3)) + R(20, 56, 24, 5, shade(st, .1), 1, SW(1.6));
    }
    if (/火坛|圣火/.test(look)) {
      const st = '#c8bca8';
      return P('M24 58V34H40V58Z', st, SW(2)) + P('M18 34H46L42 28H22Z', tint(st, .15), SW(1.8)) + R(20, 56, 24, 4, shade(st, .1), 1, SW(1.6)) + P('M22 28Q22 22 32 22Q42 22 42 28Z', '#8a7a6a', SW(1.6)) + LN('M27 38V54M32 38V54M37 38V54', shade(st, .3), 1) +
        EM.flame(32, 23, 18, '#e86a2a', 1) + EM.flame(32, 23, 11, '#f8c040') + (c.use('flameFx'), '');
    }
    if (/狮首人身/.test(look)) {
      const st = '#c89a6a', dk = shade(st, .4);
      return P('M22 58L24 34Q26 28 32 28Q38 28 40 34L42 58Z', st, SW(2)) + P('M24 36L16 44L18 48L26 42ZM40 36L48 44L46 48L38 42Z', st, SW(1.6)) + P(smc([[32, 8], [41, 12], [44, 20], [41, 28], [32, 31], [23, 28], [20, 20], [23, 12]]), '#a8743a', SW(1.8)) +
        C(32, 20, 6.4, st, SW(1.6)) + C(29.6, 18.6, .9, INK, NS) + C(34.4, 18.6, .9, INK, NS) + P('M30.6 22H33.4L32 24Z', INK, NS) + LN('M26 44H38M27 50H37', dk, 1) + R(20, 56, 24, 5, shade(st, .1), 1, SW(1.6)) + (c.use('lionHead'), '');
    }
    if (/金镰|槲寄生/.test(look)) {
      let s = '';
      for (const [x, y, a] of [[40, 30, 20], [46, 22, -30], [36, 20, 10], [48, 34, 50]]) s += G(T(x, y, 1, a), P('M0 0Q-3-4 0-8Q3-4 0 0Z', '#7aa05a', SW(1)) + P('M0 0Q4-2 6 2Q2 3 0 0Z', '#7aa05a', SW(1)));
      s += LN('M42 44Q42 34 40 30M42 36Q46 30 46 22M42 38Q38 28 36 20', '#6a8a4a', 1.4) + C(41, 28, 1.6, '#f4f0e6', SW(.8)) + C(44, 25, 1.6, '#f4f0e6', SW(.8)) + C(38, 24, 1.4, '#f4f0e6', SW(.8));
      s += P('M12 20Q14 6 30 6Q40 8 42 16Q34 10 26 12Q18 14 16 26Z', MAT.gold, SW(1.9)) + HL('M16 16Q20 9 28 8Q22 11 18 18Z', '#fff4c8', .8) + P(band([[16, 26], [14, 40], [12, 54]], 4.2), MAT.wood, SW(1.6));
      return s;
    }
    if (/骨梳|符文/.test(look)) {
      const bn = MAT.bone;
      let s = P('M8 22Q32 14 56 22L56 34H8Z', bn, SW(2)); let t = ''; for (let x = 10; x <= 54; x += 2.8) t += D`M${x} 34V52`; s += LN(t, INK, 2.6) + LN(t, bn, 1.4);
      s += LN('M18 24V31M18 26l3-2M24 23.6V31M24 23.6l3 3.4M30 22.6V31M30 26l3-3M33 26l2 4M38 22.6V31M38 22.6l3 3M44 23.6V31M41 27h6', '#8a4a2a', 1.2) + R(8, 32, 48, 3, shade(bn, .15), .6, SW(1.2)) + LN('M12 28Q32 22 52 28', shade(bn, .3), .8, 'stroke-dasharray="1 2"');
      c.use('inscription'); c.use('boneParts');
      return s;
    }
    if (sh === 'clogs') {
      const w = '#8a6a4a';
      const clog = (x, y, a) => G(T(x, y, 1, a), P('M-8-14Q0-18 8-14L8 14Q0 18-8 14Z', w, SW(1.8)) + R(-7, -10, 14, 3, shade(w, .3), .6, SW(1.2)) + R(-7, 6, 14, 3, shade(w, .3), .6, SW(1.2)) + LN('M-5-14Q0-6 5-14', '#5f9e7c', 1.8) + C(0, -8, 1.4, '#5f9e7c', SW(.8)) + HL('M-6-13L-4-13L-4 12L-6 12Z', tint(w, .35)));
      return clog(22, 34, -14) + clog(42, 30, 10);
    }
    if (sh === 'casket') {
      const g = MAT.gold, gs = shade(g, .4);
      let s = P('M14 30V50Q32 58 50 50V30Z', g, SW(2)) + E(32, 30, 18, 5, tint(g, .2), SW(1.7)) + LN('M14 40Q32 46 50 40', gs, 1.2);
      for (const x of [20, 26, 32, 38, 44]) s += P(D`M${x - 1.4} 48L${x - 1.4} 42Q${x} 40 ${x + 1.4} 42L${x + 1.4} 48Z`, tint(g, .1), SW(.9));
      s += P('M28 28L29 18Q30 15 32 15Q34 15 35 18L36 28Z', g, SW(1.5)) + C(32, 13, 2.4, g, SW(1.3)) + C(32, 13, 4.6, 'none', 'stroke="' + gs + '" stroke-width=".8"') + P('M20 30L21 24L23 24L24 30ZM40 30L41 24L43 24L44 30Z', g, SW(1.1)) + C(22, 22.6, 1.3, g, SW(.9)) + C(42, 22.6, 1.3, g, SW(.9));
      s += C(18, 38, 1.4, '#5a8a7a', SW(.8)) + C(46, 38, 1.4, '#5a4a86', SW(.8));
      c.use('goldInlay');
      return s;
    }
    if (sh === 'baetyl') {
      c.use('sunDisk');
      return EM.sun(32, 13, 6, '#d8b04a', 12) + P('M18 52Q20 30 32 20Q44 30 46 52Z', '#1e1810', SW(2)) + HL('M24 46Q26 32 32 24Q28 34 28 46Z', '#4a4038', .8) + R(14, 50, 36, 6, '#d8c49a', 1.4, SW(1.7)) + LN('M18 53H46', shade('#d8c49a', .35), 1, 'stroke-dasharray="2 2"');
    }
    if (sh === 'flying-horse') {
      const pat = '#5a8a7a';
      const o = { coat: pat, mane: shade(pat, .2), pose: 'gallop', tail: 'flow', dv: [-2.4, -.6], maneLen: 3.4, tack: false, hoof: shade(pat, .3), socks: [] };
      return G('rotate(-4 32 34) translate(0 -6)', horse(c, o)) + G(T(14, 49, 1), P('M-8 0Q-2-3 4-1L10-4L8 0L10 4L4 1Q-2 3-8 0Z', '#c8a050', SW(1.3)) + C(-5, -.4, .6, INK, NS));
    }
    return P('M18 54Q18 22 32 16Q46 22 46 54Z', '#8a8e90', SW(2));
  }

  function treasureFam(c) {
    switch (c.type) {
      case 'milbook': case 'civbook': return bookFam(c);
      case 'seal': return sealFam(c);
      case 'tool': return toolFam(c);
      case 'banner': return bannerFam(c);
      case 'drum': return drumFam(c);
      case 'music': return musicFam(c);
      case 'medicine': return medFam(c);
      case 'amulet': return amuletFam(c);
      case 'relic': return relicFam(c);
      default: return jewelFam(c);
    }
  }

  // @@FAMILIES@@

  // ================================================================== 选剪影族 ==
  const FAM = {
    jian: swordFam, tsurugi: swordFam, dagger: swordFam, 'sword-chain': swordFam, 'seven-branch': swordFam, gladius: swordFam, spatha: swordFam, 'sword-planted': swordFam, 'sword-huge': swordFam, khanda: swordFam,
    dao: daoFam, 'curved-knife': daoFam, tachi: daoFam, bigblade: daoFam,
    spear: poleFam, 'snake-spear': poleFam, 'double-spear': poleFam, lance: poleFam, ji: poleFam, trident: poleFam, glaive: poleFam, guandao: poleFam, axe2h: poleFam, axe: poleFam, ge: poleFam,
    axe1h: shortFam, mace: shortFam, 'ox-mace': shortFam, club: shortFam, hammer: shortFam, bian: shortFam, shortji: shortFam, ankusha: shortFam,
    staff: staffFam, fan: fanFam, vajra: vajraFam,
    twinsword: twinFam, twin: twinFam, twindao: twinFam, twinji: twinFam,
    'throwing-knives': throwFam, 'clay-pots': throwFam, lasso: throwFam,
    bow: bowFam, longbow: bowFam, 'giant-bow': bowFam, crossbow: xbowFam,
    shield: shieldFam, buckler: shieldFam, bigshield: shieldFam, 'figure8-shield': shieldFam,
    lamellar: armourFam, scale: armourFam, cuirass: armourFam, segm: armourFam, mail: armourFam, leather: armourFam, cataphract: armourFam, rattan: armourFam,
    robe: robeFam, cloth: robeFam, hide: hideFam, 'lion-pelt': hideFam,
    helm: helmFam, crest: crestFam, headscarf: crestFam, cap: capFam, guan: capFam, crown: crownFam, wreath: crownFam, mask: maskFam, 'helm-gladiator': maskFam, 'helm-mask': maskFam,
    horse: mountFam, pony: mountFam, warhorse: mountFam, beast: mountFam, elephant: mountFam, camel: mountFam, chariot: mountFam,
  };
  const TYPE_FAM = { sword: swordFam, spatha: swordFam, gladius: swordFam, khanda: swordFam, dao: daoFam, tachi: daoFam, bigblade: daoFam, spear: poleFam, lance: poleFam, ji: poleFam, poleblade: poleFam, axe: poleFam, ge: poleFam, trident: poleFam,
    handaxe: shortFam, mace: shortFam, club: shortFam, bian: shortFam, shortji: shortFam, ankusha: shortFam, staff: staffFam, fan: fanFam, twinsword: twinFam, twindao: twinFam, twinji: twinFam, throw: throwFam, bow: bowFam, longbow: bowFam, crossbow: xbowFam, vajra: vajraFam,
    buckler: shieldFam, bigshield: shieldFam, shield: shieldFam, lamellar: armourFam, scale: armourFam, cuirass: armourFam, leather: armourFam, robe: robeFam, rattan: armourFam, hide: hideFam, cloth: robeFam,
    cataphract: armourFam, segmentata: armourFam, mail: armourFam, helm: helmFam, crest: crestFam, capInt: capFam, capPol: capFam, crown: crownFam, mask: maskFam,
    horse: mountFam, pony: mountFam, warhorse: mountFam, elephant: mountFam, camel: mountFam, chariot: mountFam };
  const SLOT_FAM = { weapon: swordFam, offhand: shieldFam, armour: armourFam, helmet: helmFam, mount: mountFam, treasure: treasureFam };
  // ================================================================== 神品 / 天宝的专门构图 ==
  const BESPOKE = {
    // 安泰俄斯之带：石片腰带，下方一只按在大地上的巨手
    antaeus(c) {
      const st = ['#a8643a', '#96582f', '#b8744a', '#a06038'];
      let s = P('M4 54Q18 49 32 51T60 52V60H4Z', '#7a5a3a', SW(1.8)) + LN('M10 56.4l6-1M30 55.6l7 1M46 57.4l5-1', '#5a3e26', 1.2);
      s += P('M27 26L37 26L38 32Q44 33 44.6 38L45 44Q45.6 50 44 52Q42.6 53.4 41.6 51L40.6 46L40.2 52.4Q39.4 54.6 37.6 53.8L37 47L36 53.6Q35 55.6 33 54.4L32.6 47L31.4 52.6Q30.2 54.4 28.6 53L28.6 45Q26 44 24 40L20 35Q19 32.6 21.4 32.2Q23.6 32 25 34.4L27.4 37Z', '#b88a68', SW(1.9)) +
        LN('M33 39Q36 38 40 39.4M30 36Q29 33 30 30', shade('#b88a68', .35), 1) + HL('M29 27H31L30.6 36L29.6 37Z', tint('#b88a68', .35));
      s += LN('M5 13.4H59M5 22.6H59', '#5a3a22', 2.4);
      for (let i = 0; i < 7; i++) { const x = 5.6 + i * 7.6, dy = (i * 37) % 3 * .5; s += R(x, 11.6 + dy, 6.8, 12.6 - dy, st[i % 4], 1.6, SW(1.5)) + HL(D`M${x + 1} ${12.6 + dy}h4.6v1.4h-4.6z`, tint(st[i % 4], .35)); }
      s += LN('M12.6 13V24M20.2 13V24M27.8 13V24M36.2 13V24M43.8 13V24M51.4 13V24', '#f0c060', .9, OP(.85));
      s += C(32, 18, 8, '#b8744a', SW(1.8)) + C(32, 18, 6.2, 'none', 'stroke="' + shade('#b8744a', .35) + '" stroke-width=".9"') + LN('M28.4 16.6h2.2M33.4 16.6h2.2M30 21Q32 22.4 34 21M32 17v2.4', '#4a2a18', 1.2);
      if (c.use('furWrap')) s += P('M4 10Q10 5 20 8L18 12H6Z', '#d8a850', SW(1.4)) + C(9, 9, .9, '#5a3a1a', NS) + C(14, 8.4, .9, '#5a3a1a', NS) + C(17, 10, .8, '#5a3a1a', NS);
      return s;
    },
    // 天降神盾：8 字形铜盾自云端降下，上方一束天光，两侧若隐若现的盾影
    ancile(c) {
      const B = '#c8a050', V = '#5a8a7a';
      const eight = 'M32 9Q45 9 45 21Q45 28 40 32Q46 36 46 43Q46 56 32 56Q18 56 18 43Q18 36 24 32Q19 28 19 21Q19 9 32 9Z';
      let s = P('M24 2L40 2L46 40L18 40Z', '#fff2c8', NS + ' ' + OP(.16));
      s += P(eight, B, SW(2.2)) + P(eight, 'none', 'stroke="' + V + '" stroke-width="1.4" transform="translate(32 32.5) scale(.86) translate(-32 -32.5)"');
      for (const [y, r] of [[21, 7.6], [43, 8.4]]) s += C(32, y, r, 'none', 'stroke="' + shade(B, .35) + '" stroke-width="1.2"') + C(32, y, r * .5, 'none', 'stroke="' + shade(B, .35) + '" stroke-width="1"');
      s += LN('M32 25V40', shade(B, .45), 1.2) + P('M30.6 27L32 23L33.4 27Z', shade(B, .45), NS) + HL('M22 18Q24 11 31 10.6Q25 14 24 21Z', '#fff4cc', .8);
      if (c.use('inscription')) s += EM.glyphRow(26.4, 37, 49, 2, shade(B, .4), c.r, 1);
      s += EM.cloud(12, 54, 1.25, '#efe9df') + EM.cloud(52, 55, 1.15, '#efe9df') + EM.cloud(32, 59, 1, '#f6f2ea');
      c.use('cloudPattern');
      return s;
    },
    // 草薙剑：直剑斜穿一片卷云，云下草叶伏倒
    kusanagi(c) {
      let grass = '';
      for (let i = 0; i < 7; i++) { const x = 6 + i * 4.6; grass += P(D`M${x} 60Q${x + 2} 52 ${x + 9} ${49 + (i % 3)}Q${x + 4} 54 ${x + 2.4} 60Z`, i % 2 ? '#4f9a6a' : '#3f8a5a', SW(1.2)); }
      return grass + swordFam(c) + EM.cloud(32, 33, 1.7, '#e8eef2', '#9fb4c0') + LN('M18 40q6-3 12 0M36 26q5-3 10 0', '#cfdbe2', 1.4) + (c.use('cloudPattern'), '');
    },
    // 卢赫之矛：长矛自冒着蒸汽的釜中升起
    lughspear(c) {
      const B = MAT.bronze;
      let s = G('translate(4 -5)', poleFam(c));
      s += P('M4 40Q2 54 12 58H26Q36 54 34 40Z', '#4a4c52', SW(2)) + E(19, 40, 15, 4.2, '#2a2c30', SW(1.8)) + LN('M6 47Q19 51 32.6 47', B, 1.6) + P('M2 42Q-1 46 3 48M36 42Q39 46 35 48', 'none', 'stroke-width="3"') + LN('M2 42Q-1 46 3 48M36 42Q39 46 35 48', B, 1.4) + HL('M7 43Q6 51 10 55Q9 48 10 43Z', '#7a7c84');
      for (const [x, y, r] of [[10, 34, 3.6], [16, 30, 4.2], [24, 33, 3.4], [29, 28, 3]]) s += C(x, y, r, '#f4f2ec', SW(1.2) + ' ' + OP(.9));
      c.use('steamFx');
      return s;
    },
    // 径路刀：宝刀横于一只镶金的头骨饮器上
    jinglu(c) {
      const bn = '#e8dcc0';
      let s = P('M14 40Q14 58 32 58Q50 58 50 40Z', bn, SW(2)) + R(13, 37, 38, 5, MAT.gold, 1.6, SW(1.6)) + C(24, 48, 3.6, '#3a2a24', SW(1.2)) + C(40, 48, 3.6, '#3a2a24', SW(1.2)) + P('M30.6 54L32 51L33.4 54Z', '#3a2a24', NS) + LN('M20 41h3M29 41h3M38 41h3', '#4aa3a0', 2) + HL('M17 44Q18 52 24 55Q19 50 19 44Z', '#fff8e8', .7);
      s += G('translate(32 27) rotate(42) scale(.9) translate(-32 -32)', daoFam(c));
      c.use('boneParts');
      return s;
    },
    // 牛首重锤：锤下一条被锁链缠住的蛇
    gorz(c) {
      let s = P(band([[30, 56], [40, 58], [50, 54], [52, 46], [44, 44], [38, 48], [46, 52]], [3.6, 3.6, 3.4, 3, 2.8, 2.4, 1.6]), '#4f8a5a', SW(1.5)) + P('M28 54Q22 52 22 56Q24 60 30 58Z', '#4f8a5a', SW(1.4)) + C(24.6, 55.4, .6, '#e8d040', NS) + LN('M22 56.6l-3 .6', RED, .9);
      s += EM.chain(30, 46, 54, 60, 6, MAT.iron);
      c.use('serpentCoil'); c.use('chain');
      return s + shortFam(c);
    },
    // 埃塞俄比亚王之弓：比人还高的巨弓，旁边一个小小的人影
    aethiopsbow(c) {
      return G('translate(-4 0)', bowFam(c)) + G('', C(52, 42, 2.4, '#2a2022', NS) + P('M49.6 45H54.4L55.4 54H53.6L52.6 50L51.4 54H48.6Z', '#2a2022', NS) + LN('M50 46L47 50M54 46L57 49', '#2a2022', 1.2), OP(.85));
    },
    // 丈八蛇矛：横在断桥木板上
    shemao(c) {
      return P('M2 50L26 47L28 54L4 57Z', MAT.wood, SW(1.7)) + P('M34 49L62 52L60 59L36 56Z', MAT.wood, SW(1.7)) + LN('M26 47l2 3-1 2 1 2M34 49l-1 3 2 2-1 2', INK, 1) + LN('M8 52.6L24 50.6M40 53L58 55', shade(MAT.wood, .4), 1) +
        LN('M2 61q6-3 12 0t12 0 12 0 12 0 12 0', '#4a7aa8', 1.4) + poleFam(c);
    },
  };
  function famOf(c) {
    const sh = c.shape;
    if (BESPOKE[c.id]) return { fn: BESPOKE[c.id], name: 'bespoke:' + c.id };
    if (c.slot === 'treasure') return { fn: treasureFam, name: 'treasure:' + c.type };
    if (sh === 'javelin') return c.type === 'throw' ? { fn: throwFam, name: 'throw' } : { fn: poleFam, name: 'spear' };
    if (FAM[sh]) return { fn: FAM[sh], name: sh };
    const base = sh.split('-')[0];
    if (FAM[base]) return { fn: FAM[base], name: base };
    if (TYPE_FAM[c.type]) return { fn: TYPE_FAM[c.type], name: 'type:' + c.type };
    return { fn: SLOT_FAM[c.slot] || placeholderFam, name: 'slot:' + c.slot };
  }
  function placeholderFam(c) { return C(32, 32, 18, c.m.main, SW(2.2)) + C(26, 26, 6, tint(c.m.main, .5), NS); }

  // ------------------------------------------------------------------ 背景小景（珍品以上，按 icon.motif 的意象）、天宝星点 --
  function backdrop(c) {
    if (c.tier < 2 || c.noBd) return '';
    const mo = ((c.it.visual && c.it.visual.icon && c.it.visual.icon.motif) || '');
    const col = mix(c.rc, '#2a2022', .45), lo = OP(.55);
    let s = '';
    if (/新月|明月|一轮/.test(mo) && !/太阳|日/.test(mo)) s += G('', EM.crescent(47, 15, 8, col, 20), NS + ' ' + lo);
    else if (/日轮|太阳|日纹/.test(mo) && !c.parts.has('sunDisk')) s += G('', C(46, 17, 8, col), NS + ' ' + lo);
    if (/星|北斗/.test(mo)) { for (const p of [[12, 12], [20, 8], [9, 22], [52, 46], [46, 54]]) s += EM.star4(p[0], p[1], 2.2, mix(c.rc, '#fff', .3)); }
    if (/雪峰|雪山|青山|山峰|山城|天山|高原|一座/.test(mo) && /山|峰/.test(mo)) s += P('M5 60L16 41L24 50L36 32L50 52L56 45L59 60Z', col, NS + ' ' + lo) + P('M33 36.6L36 32L39 36.4L37 35.6L35.6 37.4Z', '#efe8da', NS + ' ' + OP(.6));
    if (/云/.test(mo) && !c.parts.has('cloudPattern')) s += G('', EM.cloud(14, 50, 1, col, col) + EM.cloud(50, 16, .8, col, col), NS + ' ' + lo);
    if (/水|湖|涟漪|波|溪|大坝/.test(mo) && !c.parts.has('waterFx')) s += LN('M8 53q6-3.6 12 0t12 0 12 0 12 0M14 58q6-3.6 12 0t12 0 12 0', col, 1.6, lo);
    if (/桃花|花/.test(mo)) { for (const p of [[13, 14], [50, 50], [18, 52]]) s += G(T(p[0], p[1], .9), C(0, -2.4, 1.8, '#f2b6c4') + C(2.3, -.7, 1.8, '#f2b6c4') + C(1.4, 2, 1.8, '#f2b6c4') + C(-1.4, 2, 1.8, '#f2b6c4') + C(-2.3, -.7, 1.8, '#f2b6c4') + C(0, 0, 1, '#f0c040', NS), NS + ' ' + OP(.8)); }
    if (/烟|紫气|清风|一缕/.test(mo)) s += LN('M10 50q-4-8 3-12t2-12', mix(c.rc, '#fff', .4), 1.6, OP(.5));
    return s;
  }
  function sparkles(c) {
    if (c.tier < 4) return '';
    let s = ''; const ps = [[10, 11, 3.4], [54, 50, 2.6], [50, 9, 2], [13, 52, 1.8]];
    for (const p of ps) s += EM.star4(p[0] + c.rr(-1.5, 1.5), p[1] + c.rr(-1.5, 1.5), p[2], '#fff3cc');
    return s;
  }

  // ------------------------------------------------------------------ 自动收进画框（估算图元外框，超出 64 × 64 安全区就缩放、移回中间）--
  // 只认本文件会生成的写法：<g transform="translate / rotate / scale">、path（M L H V C S Q T A Z）、circle、ellipse、rect。
  // 曲线取控制点、弧取整个椭圆，是偏大的外框：只会多收一点，不会漏。
  const mmul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  function parseTr(s) {
    let M = [1, 0, 0, 1, 0, 0];
    const re = /(translate|rotate|scale)\(([^)]*)\)/g; let t;
    while ((t = re.exec(s))) {
      const v = t[2].trim().split(/[\s,]+/).map(Number);
      if (t[1] === 'translate') M = mmul(M, [1, 0, 0, 1, v[0] || 0, v[1] || 0]);
      else if (t[1] === 'scale') M = mmul(M, [v[0], 0, 0, v.length > 1 ? v[1] : v[0], 0, 0]);
      else {
        const a = (v[0] || 0) * Math.PI / 180, co = Math.cos(a), si = Math.sin(a), cx = v[1] || 0, cy = v[2] || 0;
        M = mmul(M, [1, 0, 0, 1, cx, cy]); M = mmul(M, [co, si, -si, co, 0, 0]); M = mmul(M, [1, 0, 0, 1, -cx, -cy]);
      }
    }
    return M;
  }
  function pathPts(d, add) {
    let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0;
    const n = d.length, NUM = /[+-]?(?:\d*\.\d+|\d+\.?)(?:[eE][+-]?\d+)?/y;
    const ws = () => { while (i < n && (d[i] === ' ' || d[i] === ',' || d[i] === '\n' || d[i] === '\t')) i++; };
    const num = () => { ws(); NUM.lastIndex = i; const m = NUM.exec(d); if (!m) return NaN; i = NUM.lastIndex; return +m[0]; };
    const flag = () => { ws(); return d[i++] === '1' ? 1 : 0; };
    while (i < n) {
      ws(); if (i >= n) break;
      const ch = d[i];
      if (/[A-Za-z]/.test(ch)) { cmd = ch; i++; if (ch === 'Z' || ch === 'z') { x = sx; y = sy; continue; } }
      else if (!cmd) { i++; continue; }
      const rel = cmd >= 'a', U = cmd.toUpperCase(), ox = rel ? x : 0, oy = rel ? y : 0;
      let v;
      if (U === 'M' || U === 'L' || U === 'T') { v = [num(), num()]; if (isNaN(v[1])) break; x = ox + v[0]; y = oy + v[1]; add(x, y); if (U === 'M') { sx = x; sy = y; cmd = rel ? 'l' : 'L'; } }
      else if (U === 'H') { v = num(); if (isNaN(v)) break; x = ox + v; add(x, y); }
      else if (U === 'V') { v = num(); if (isNaN(v)) break; y = oy + v; add(x, y); }
      else if (U === 'C') { v = [num(), num(), num(), num(), num(), num()]; if (isNaN(v[5])) break; add(ox + v[0], oy + v[1]); add(ox + v[2], oy + v[3]); x = ox + v[4]; y = oy + v[5]; add(x, y); }
      else if (U === 'S' || U === 'Q') { v = [num(), num(), num(), num()]; if (isNaN(v[3])) break; add(ox + v[0], oy + v[1]); x = ox + v[2]; y = oy + v[3]; add(x, y); }
      else if (U === 'A') {
        let rx = Math.abs(num()), ry = Math.abs(num()); num(); const fa = flag(), fs = flag(); v = [num(), num()]; if (isNaN(v[1])) break;
        const x2 = ox + v[0], y2 = oy + v[1];
        if (rx > 0 && ry > 0) {
          const x1p = (x - x2) / 2, y1p = (y - y2) / 2, lam = x1p * x1p / (rx * rx) + y1p * y1p / (ry * ry);
          if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
          const num2 = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p, den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
          const co = (fa === fs ? -1 : 1) * Math.sqrt(Math.max(0, den ? num2 / den : 0));
          const cx = co * rx * y1p / ry + (x + x2) / 2, cy = -co * ry * x1p / rx + (y + y2) / 2;
          add(cx - rx, cy - ry); add(cx + rx, cy + ry); add(cx - rx, cy + ry); add(cx + rx, cy - ry);
        }
        x = x2; y = y2; add(x, y);
      } else i++;
    }
  }
  const attr = (s, k) => { const m = new RegExp('\\s' + k + '="([^"]*)"').exec(s); return m ? m[1] : null; };
  function bboxOf(svgStr) {
    const st = [[1, 0, 0, 1, 0, 0]], b = [Infinity, Infinity, -Infinity, -Infinity];
    let M = st[0];
    const add = (px, py) => { const X = M[0] * px + M[2] * py + M[4], Y = M[1] * px + M[3] * py + M[5]; if (X < b[0]) b[0] = X; if (Y < b[1]) b[1] = Y; if (X > b[2]) b[2] = X; if (Y > b[3]) b[3] = Y; };
    const re = /<(\/?)(\w+)([^>]*?)(\/?)>/g; let t;
    while ((t = re.exec(svgStr))) {
      const [, close, tag, at, self] = t;
      if (tag === 'g') { if (close) { st.pop(); M = st[st.length - 1]; } else if (!self) { const tr = attr(at, 'transform'); M = tr ? mmul(M, parseTr(tr)) : M; st.push(M); } continue; }
      if (close) continue;
      const tr = attr(at, 'transform'), M0 = M; if (tr) M = mmul(M, parseTr(tr));
      if (tag === 'path') { const d = attr(at, 'd'); if (d) pathPts(d, add); }
      else if (tag === 'circle' || tag === 'ellipse') {
        const cx = +attr(at, 'cx') || 0, cy = +attr(at, 'cy') || 0, rx = +(attr(at, 'r') || attr(at, 'rx')) || 0, ry = +(attr(at, 'r') || attr(at, 'ry')) || 0;
        add(cx - rx, cy - ry); add(cx + rx, cy + ry); add(cx - rx, cy + ry); add(cx + rx, cy - ry);
      } else if (tag === 'rect') {
        const x = +attr(at, 'x') || 0, y = +attr(at, 'y') || 0, w = +attr(at, 'width') || 0, h = +attr(at, 'height') || 0;
        add(x, y); add(x + w, y + h); add(x, y + h); add(x + w, y);
      }
      M = M0;
    }
    return b[0] === Infinity ? null : b;
  }
  const SAFE = [3, 61];
  function fitIn(s, c) {
    const b = bboxOf(s);
    c.bbox = b;
    if (!b) return s;
    const L = SAFE[0], H = SAFE[1], w = b[2] - b[0], h = b[3] - b[1];
    if (b[0] >= L - .4 && b[1] >= L - .4 && b[2] <= H + .4 && b[3] <= H + .4) return s;
    const k = Math.min(1, (H - L) / w, (H - L) / h), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    const cl = (v, half) => Math.max(L + half, Math.min(H - half, v));
    const nx = cl(cx, w * k / 2), ny = cl(cy, h * k / 2);
    c.fit = k;
    return G('translate(' + f(nx) + ' ' + f(ny) + ') scale(' + (Math.round(k * 1000) / 1000) + ') translate(' + f(-cx) + ' ' + f(-cy) + ')', s, k < .985 ? SW(2 / k) : '');
  }

  // ------------------------------------------------------------------ 生成与缓存 --
  const ROOT = '<g fill="none" stroke="' + INK + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">';
  const CACHE = Object.create(null);
  function build(id) {
    const it = getItem(id);
    if (!it) return null;
    const c = context(it);
    c.ang = 45 + c.rr(-4.5, 4.5);
    const fm = famOf(c);
    let item = '';
    let err = null;
    try { item = fm.fn(c) || ''; } catch (e) { err = String(e && e.message || e); item = placeholderFam(c); if (W.console && SG.ItemArt && SG.ItemArt.debug) console.warn('ItemArt', id, e); }
    if (!item) { err = err || 'empty'; item = placeholderFam(c); }
    item = fitIn(item, c);
    return { item: (c.bleed || '') + item + sparkles(c), bd: backdrop(c), fam: fm.name, rar: RARITY[it.rarity] ? it.rarity : 'common', name: it.name, fit: c.fit || 1, err };
  }
  function entry(id) { if (!(id in CACHE)) CACHE[id] = build(id); return CACHE[id]; }
  function inner(id) { const e = entry(id); return e ? e.bd + e.item : ''; }
  function svg(id) { const e = entry(id); return e ? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' + ROOT + e.bd + e.item + '</g></svg>' : ''; }
  const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

  // ------------------------------------------------------------------ 底板、品级框与光（CSS，注入一次）--
  const frameSvg = (r) => {
    const c = RARITY[r];
    let s = '';
    if (r === 'common') s = '<rect x="3.2" y="3.2" width="57.6" height="57.6" rx="5" fill="none" stroke="' + c + '" stroke-opacity=".38" stroke-width="1.1"/>';
    else if (r === 'uncommon') s = '<rect x="3.2" y="3.2" width="57.6" height="57.6" rx="5" fill="none" stroke="' + c + '" stroke-opacity=".75" stroke-width="1.2"/>' +
      '<path d="M3.4 9.5V5.2Q3.4 3.4 5.2 3.4H9.5M54.5 3.4H58.8Q60.6 3.4 60.6 5.2V9.5M60.6 54.5V58.8Q60.6 60.6 58.8 60.6H54.5M9.5 60.6H5.2Q3.4 60.6 3.4 58.8V54.5" fill="none" stroke="' + c + '" stroke-width="2"/>';
    else if (r === 'rare') s = '<rect x="3" y="3" width="58" height="58" rx="5" fill="none" stroke="' + c + '" stroke-width="1.3"/><rect x="5.4" y="5.4" width="53.2" height="53.2" rx="3.6" fill="none" stroke="' + c + '" stroke-opacity=".3" stroke-width=".8"/>' +
      '<path d="M3 13V6Q3 3 6 3H13M51 3H58Q61 3 61 6V13M61 51V58Q61 61 58 61H51M13 61H6Q3 61 3 58V51" fill="none" stroke="' + c + '" stroke-width="2.4" stroke-linecap="round"/>';
    else if (r === 'epic') s = '<rect x="2.8" y="2.8" width="58.4" height="58.4" rx="5" fill="none" stroke="' + c + '" stroke-width="1.4"/><rect x="5.6" y="5.6" width="52.8" height="52.8" rx="3.4" fill="none" stroke="' + c + '" stroke-opacity=".5" stroke-width=".8"/>' +
      '<path d="M2.8 15V2.8H15M5.6 11V5.6H11M8.4 8.4h2.4v2.4M49 2.8H61.2V15M53 5.6H58.4V11M55.6 8.4v2.4h-2.4M61.2 49V61.2H49M58.4 53V58.4H53M55.6 55.6h-2.4v-2.4M15 61.2H2.8V49M11 58.4H5.6V53M8.4 55.6v-2.4h2.4" fill="none" stroke="' + c + '" stroke-width="1.6" stroke-linecap="square"/>';
    else s = '<rect x="2.6" y="2.6" width="58.8" height="58.8" rx="5" fill="none" stroke="' + c + '" stroke-width="1.6"/><rect x="5.4" y="5.4" width="53.2" height="53.2" rx="3.4" fill="none" stroke="#ffe2a0" stroke-opacity=".55" stroke-width=".8"/>' +
      '<path d="M2.6 16V2.6H16M5.4 12V5.4H12M48 2.6H61.4V16M52 5.4H58.6V12M61.4 48V61.4H48M58.6 52V58.6H52M16 61.4H2.6V48M12 58.6H5.4V52" fill="none" stroke="' + c + '" stroke-width="1.7" stroke-linecap="square"/>' +
      '<path d="M8.6 6.2l2.4 2.4-2.4 2.4-2.4-2.4zM55.4 6.2l2.4 2.4-2.4 2.4-2.4-2.4zM55.4 53l2.4 2.4-2.4 2.4-2.4-2.4zM8.6 53l2.4 2.4-2.4 2.4-2.4-2.4z" fill="#d0402e" stroke="#ffd27a" stroke-width=".6"/>' +
      '<path d="M32 .9l1.9 1.9-1.9 1.9-1.9-1.9zM32 59.3l1.9 1.9-1.9 1.9-1.9-1.9zM.9 32l1.9-1.9 1.9 1.9-1.9 1.9zM59.3 32l1.9-1.9 1.9 1.9-1.9 1.9z" fill="' + c + '" stroke="none"/>';
    return 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' + s + '</svg>').replace(/'/g, '%27').replace(/\(/g, '%28').replace(/\)/g, '%29') + '")';
  };
  const CSS = () => `
.sg-ia { --sz: 44px; --rc: ${RARITY.common}; position: relative; display: inline-block; flex: none; width: var(--sz); height: var(--sz); vertical-align: middle; line-height: 0; border-radius: calc(var(--sz) * .13); isolation: isolate;
  background: radial-gradient(ellipse 74% 70% at 50% 44%, color-mix(in srgb, var(--rc) 13%, #3b2e2c) 0%, #2a2021 60%, #1a1314 100%);
  box-shadow: 0 0 0 1px #0f0b0c, 0 1px 2px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,236,204,.07); }
.sg-ia::before { content: ''; position: absolute; inset: 0; z-index: 0; border-radius: inherit; background: var(--ia-frame) center / 100% 100% no-repeat; pointer-events: none; }
.sg-ia > svg { position: absolute; left: 0; top: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
.sg-ia > .sg-ia-art { z-index: 2; }
.sg-ia.r-common { --rc: ${RARITY.common}; --ia-frame: ${frameSvg('common')}; }
.sg-ia.r-uncommon { --rc: ${RARITY.uncommon}; --ia-frame: ${frameSvg('uncommon')}; }
.sg-ia.r-rare { --rc: ${RARITY.rare}; --ia-frame: ${frameSvg('rare')}; }
.sg-ia.r-epic { --rc: ${RARITY.epic}; --ia-frame: ${frameSvg('epic')}; }
.sg-ia.r-legendary { --rc: ${RARITY.legendary}; --ia-frame: ${frameSvg('legendary')}; }
.sg-ia.r-common .sg-ia-art { filter: drop-shadow(0 0 calc(var(--sz) * .012) rgba(205, 212, 220, .38)) drop-shadow(0 calc(var(--sz) * .016) 0 rgba(0, 0, 0, .4)); }
.sg-ia.r-uncommon .sg-ia-art { filter: drop-shadow(0 0 calc(var(--sz) * .016) var(--rc)) drop-shadow(0 0 calc(var(--sz) * .05) color-mix(in srgb, var(--rc) 55%, transparent)); }
.sg-ia.r-rare .sg-ia-art { filter: drop-shadow(0 0 calc(var(--sz) * .02) var(--rc)) drop-shadow(0 0 calc(var(--sz) * .075) color-mix(in srgb, var(--rc) 80%, transparent)); }
.sg-ia.r-epic .sg-ia-art { filter: drop-shadow(0 0 calc(var(--sz) * .022) var(--rc)) drop-shadow(0 0 calc(var(--sz) * .08) var(--rc)); }
.sg-ia.r-legendary .sg-ia-art { filter: drop-shadow(0 0 calc(var(--sz) * .02) #ffe7a8) drop-shadow(0 0 calc(var(--sz) * .085) var(--rc)); }
.sg-ia > .sg-ia-glow { z-index: 1; opacity: .5; filter: blur(calc(var(--sz) * .055)); animation: sg-ia-pulse 3.4s ease-in-out infinite; will-change: opacity; }
.sg-ia > .sg-ia-glow * { fill: var(--rc) !important; stroke: var(--rc) !important; }
.sg-ia-fx { position: absolute; inset: 7%; z-index: 1; border-radius: 50%; pointer-events: none; }
.sg-ia.r-epic .sg-ia-fx { background: radial-gradient(closest-side, color-mix(in srgb, var(--rc) 28%, transparent), transparent 100%); }
.sg-ia.r-legendary .sg-ia-fx { inset: 2%; background: repeating-conic-gradient(from 8deg, color-mix(in srgb, var(--rc) 38%, transparent) 0deg 4deg, transparent 6deg 22.5deg);
  -webkit-mask: radial-gradient(closest-side, #000 18%, transparent 100%); mask: radial-gradient(closest-side, #000 18%, transparent 100%); opacity: .75; animation: sg-ia-spin 48s linear infinite; will-change: transform; }
@keyframes sg-ia-pulse { 0%, 100% { opacity: .28; } 50% { opacity: .85; } }
@keyframes sg-ia-spin { to { transform: rotate(1turn); } }
@media (prefers-reduced-motion: reduce) { .sg-ia > .sg-ia-glow, .sg-ia-fx { animation: none !important; } .sg-ia > .sg-ia-glow { opacity: .55; } }
.sg-ia.is-unknown { background: rgba(0,0,0,.35); }
`;
  let cssDone = false;
  function injectCss() {
    if (cssDone || typeof document === 'undefined' || !document.head) return;
    cssDone = true;
    if (document.getElementById('sg-itemart-style')) return;
    const st = document.createElement('style');
    st.id = 'sg-itemart-style';
    st.textContent = CSS();
    document.head.appendChild(st);
  }
  function icon(id, size, opts) {
    opts = opts || {};
    size = Math.max(12, Math.round(+size || 44));
    injectCss();
    const e = entry(id);
    if (!e) return '<span class="sg-ia is-unknown" style="--sz:' + size + 'px"></span>';
    const hi = TIER[e.rar] >= 3;
    if (SG.JadeArt && SG.JadeArt.itemUrl) {
      const it = getItem(id), t = SG.JadeArt.tint(id, TIER[e.rar]);
      return '<span class="sg-ia r-' + e.rar + (opts.cls ? ' ' + esc(opts.cls) : '') + '" data-item="' + esc(id) + '" role="img" aria-label="' + esc(opts.title || e.name) + '" style="--sz:' + size + 'px"><span class="sg-ia-art"><i style="background-image:url(' + SG.JadeArt.itemUrl(id, it && it.slot) + ')' + (t ? ';filter:' + t : '') + '"></i></span></span>';
    }
    return '<span class="sg-ia r-' + e.rar + (opts.cls ? ' ' + esc(opts.cls) : '') + '" data-item="' + esc(id) + '" role="img" aria-label="' + esc(opts.title || e.name) + '" style="--sz:' + size + 'px">' +
      (hi ? '<i class="sg-ia-fx"></i><svg class="sg-ia-glow" viewBox="0 0 64 64" aria-hidden="true">' + ROOT + e.item + '</g></svg>' : '') +
      '<svg class="sg-ia-art" viewBox="0 0 64 64" aria-hidden="true" focusable="false">' + ROOT + e.bd + e.item + '</g></svg></span>';
  }

  SG.ItemArt = {
    icon, svg, inner,
    url(id) { const s = svg(id); return s ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s) : ''; },
    family(id) { const e = entry(id); return e ? e.fam : null; },
    fitScale(id) { const e = entry(id); return e ? e.fit : null; },
    info(id) { const e = entry(id); return e ? { family: e.fam, rarity: e.rar, fit: e.fit, error: e.err, bytes: svg(id).length } : null; },
    bbox: bboxOf,
    clearCache() { for (const k in CACHE) delete CACHE[k]; INDEX = null; },
    get css() { return CSS(); },
    injectCss,
    RARITY,
    debug: false,
  };
})();
