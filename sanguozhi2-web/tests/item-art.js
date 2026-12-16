'use strict';
/* ==========================================================================
   tests/item-art.js — 装备图标（js/item-art.js，SG.ItemArt）
     §1 载入：规则层全套 + item-art.js（与 index.html 同序）；只载 core + items-data + item-art 也能用，两种载法画出的图逐字相同
     §2 每件装备：SVG 非空、无 NaN / undefined / Infinity、标签配平、属性都带引号、不用 id（同页上百枚不撞）、不引外部资源、
        没有画失败回落到占位图、自动收框的缩放不低于 0.7
     §3 唯一：602 件装备的图两两不同
     §4 品级：icon() 的 class、尺寸变量；神品 / 天宝才有呼吸光层与光芒层；CSS 里五个品级的框与光都在，有 prefers-reduced-motion
     §5 体积与确定性：平均 SVG < 6 KB、最大 < 16 KB；清缓存重画逐字相同；未知 id 不抛错
   用法：node tests/item-art.js        目视检查见 tests/item-icons.html
   退出码 = 失败数（process.exitCode）
   ========================================================================== */
const { load } = require('./v4-load.js');

let fails = 0, checks = 0;
const T0 = Date.now();
function ok(c, msg) { checks++; if (!c) { fails++; if (fails <= 60) console.log('  FAIL ' + msg); } return !!c; }
function info(s) { console.log('  ' + s); }
function section(name, fn) {
  console.log('== ' + name);
  try { fn(); } catch (e) { fails++; console.log('  FAIL (threw) ' + (e.stack || e)); }
}

// 简单的 XML 标签配平检查（本文件只生成 <tag .../>、<tag ...>…</tag>）
function tagsBalanced(s) {
  const re = /<(\/?)([a-zA-Z][\w-]*)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/g;
  const st = []; let m, last = 0, rest = '';
  while ((m = re.exec(s))) {
    rest += s.slice(last, m.index); last = re.lastIndex;
    if (m[1]) { if (st.pop() !== m[2]) return 'close ' + m[2] + ' without open'; }
    else if (!m[4]) st.push(m[2]);
  }
  rest += s.slice(last);
  if (st.length) return 'unclosed ' + st.join(',');
  if (/[<>]/.test(rest)) return 'stray < or > (bad attribute quoting?)';
  return null;
}

let SG, items;
section('§1 载入', () => {
  SG = load({ v4: true, extra: ['item-art.js'] });
  ok(SG.__files.indexOf('item-art.js') > SG.__files.indexOf('items.js'), 'item-art.js 在 items.js 之后载入');
  ok(SG.ItemArt && typeof SG.ItemArt.icon === 'function' && typeof SG.ItemArt.svg === 'function', 'SG.ItemArt.icon / svg 存在');
  for (const k of ['inner', 'url', 'family', 'info', 'clearCache', 'injectCss']) ok(typeof SG.ItemArt[k] === 'function', 'SG.ItemArt.' + k);
  ok(typeof SG.ItemArt.css === 'string' && SG.ItemArt.css.length > 500, 'SG.ItemArt.css 是样式文字');
  items = SG.ItemsData.items;
  ok(items.length >= 600, '装备数 ' + items.length);
  // 最小载法（不含 items.js）画出的图应逐字相同
  const S2 = load({ files: ['core.js', 'items-data.js', 'item-art.js'] });
  let diff = 0;
  for (const it of items) if (S2.ItemArt.svg(it.id) !== SG.ItemArt.svg(it.id)) diff++;
  ok(diff === 0, '只载 core + items-data + item-art 与全套载入画法相同（差 ' + diff + ' 件）');
});

const svgs = {};
section('§2 每件装备的 SVG', () => {
  const bySlot = {}, byErr = [], lowFit = [];
  for (const it of items) {
    const s = SG.ItemArt.svg(it.id), inf = SG.ItemArt.info(it.id);
    svgs[it.id] = s;
    bySlot[it.slot] = (bySlot[it.slot] || 0) + 1;
    if (!ok(typeof s === 'string' && s.indexOf('<svg') === 0 && s.slice(-6) === '</svg>', it.id + ': 是完整的 <svg>…</svg>')) continue;
    ok(s.length > 300, it.id + ': 有内容（' + s.length + ' 字节）');
    ok(!/NaN|undefined|Infinity|null|\[object/.test(s), it.id + ': 无 NaN / undefined / Infinity / null');
    const tb = tagsBalanced(s);
    ok(!tb, it.id + ': 标签配平' + (tb ? '（' + tb + '）' : ''));
    ok(!/\sid="/.test(s), it.id + ': 不用 id 属性');
    ok(!/href=|url\(|<script|<image|<foreignObject/i.test(s), it.id + ': 不引外部资源 / 脚本');
    ok(s.indexOf('viewBox="0 0 64 64"') > 0, it.id + ': 64 × 64 视窗');
    if (inf.error) byErr.push(it.id + '(' + inf.error + ')');
    if (inf.fit < .7) lowFit.push(it.id + ' ' + inf.fit.toFixed(2));
    ok(/^(?!slot:)/.test(inf.family) || inf.family !== 'slot:undefined', it.id + ': 有剪影族（' + inf.family + '）');
  }
  ok(byErr.length === 0, '没有画失败回落占位图的装备' + (byErr.length ? '：' + byErr.join(', ') : ''));
  ok(lowFit.length === 0, '自动收框缩放都 ≥ 0.7' + (lowFit.length ? '：' + lowFit.join(', ') : ''));
  info('各部位件数 ' + JSON.stringify(bySlot));
  const fams = {}; for (const it of items) { const f = SG.ItemArt.family(it.id).replace(/^type:|^slot:/, ''); fams[f] = (fams[f] || 0) + 1; }
  info('剪影族 ' + Object.keys(fams).length + ' 种');
});

section('§3 唯一', () => {
  const seen = new Map(); let dup = 0;
  for (const it of items) {
    const s = svgs[it.id]; if (!s) continue;
    if (seen.has(s)) { dup++; ok(false, it.id + ' 与 ' + seen.get(s) + ' 的图完全相同'); } else seen.set(s, it.id);
  }
  ok(dup === 0, '602 件两两不同（重复 ' + dup + '）');
  info('不同的图 ' + seen.size + ' / ' + items.length);
});

section('§4 品级的框与光', () => {
  const R = SG.ItemArt.RARITY, css = SG.ItemArt.css;
  for (const r of ['common', 'uncommon', 'rare', 'epic', 'legendary']) {
    ok(typeof R[r] === 'string' && /^#[0-9a-f]{6}$/i.test(R[r]), 'RARITY.' + r + ' 是颜色');
    ok(css.indexOf('.sg-ia.r-' + r + ' {') >= 0 && css.indexOf('.sg-ia.r-' + r + ' .sg-ia-art') >= 0, 'CSS 有 ' + r + ' 的底框与光');
    const it = items.find(x => x.rarity === r);
    if (!ok(!!it, '有 ' + r + ' 品级的装备')) continue;
    const h = SG.ItemArt.icon(it.id, 56);
    ok(h.indexOf('class="sg-ia r-' + r) >= 0, r + ': icon() 带 r-' + r + ' 类');
    ok(h.indexOf('--sz:56px') >= 0, r + ': icon() 带尺寸变量');
    ok(h.indexOf('aria-label="') >= 0 && h.indexOf('role="img"') >= 0, r + ': icon() 有无障碍名');
    const hi = r === 'epic' || r === 'legendary';
    ok((h.indexOf('sg-ia-glow') >= 0) === hi && (h.indexOf('sg-ia-fx') >= 0) === hi, r + ': 呼吸光层 / 光芒层只在神品、天宝出现');
    ok(!tagsBalanced(h.replace(/<i class="sg-ia-fx"><\/i>/, '')), r + ': icon() 的标签配平');
  }
  // 每件装备的 icon() 都带自己的品级
  let bad = 0; for (const it of items) if (SG.ItemArt.icon(it.id, 40).indexOf('r-' + (it.rarity || 'common')) < 0) bad++;
  ok(bad === 0, '每件装备 icon() 的品级类与数据一致（不符 ' + bad + '）');
  ok(/prefers-reduced-motion/.test(css), 'CSS 照顾 prefers-reduced-motion');
  ok(/@keyframes sg-ia-pulse/.test(css) && /@keyframes sg-ia-spin/.test(css), 'CSS 有呼吸与光芒动画');
  ok(/sg-itemart-style/.test(require('fs').readFileSync(require('path').join(__dirname, '../js/item-art.js'), 'utf8')), '样式注入用 <style id="sg-itemart-style">');
});

section('§5 体积与确定性', () => {
  const sizes = items.map(it => (svgs[it.id] || '').length);
  const avg = sizes.reduce((a, b) => a + b, 0) / sizes.length, max = Math.max(...sizes);
  const maxId = items[sizes.indexOf(max)].id;
  ok(avg < 6144, '平均 SVG ' + (avg / 1024).toFixed(2) + ' KB < 6 KB');
  ok(max < 16384, '最大 SVG ' + (max / 1024).toFixed(2) + ' KB（' + maxId + '）< 16 KB');
  info('平均 ' + Math.round(avg) + ' 字节、最大 ' + max + '（' + maxId + '）、全部 ' + (sizes.reduce((a, b) => a + b, 0) / 1024).toFixed(0) + ' KB');
  const t0 = Date.now();
  SG.ItemArt.clearCache();
  let changed = 0;
  for (const it of items) if (SG.ItemArt.svg(it.id) !== svgs[it.id]) changed++;
  const ms = Date.now() - t0;
  ok(changed === 0, '清缓存后重画逐字相同（不同 ' + changed + '）');
  info('602 件冷画一遍 ' + ms + ' ms');
  ok(ms < 4000, '冷画全部 < 4 s');
  ok(SG.ItemArt.svg('no_such_item') === '', '未知 id：svg() 返回空串');
  ok(/is-unknown/.test(SG.ItemArt.icon('no_such_item', 40)), '未知 id：icon() 返回空格子');
  ok(/^data:image\/svg\+xml/.test(SG.ItemArt.url(items[0].id)), 'url() 是 data: 地址');
});

console.log('\n' + checks + ' checks, ' + ((Date.now() - T0) / 1000).toFixed(1) + ' s');
console.log(fails ? 'FAILURES: ' + fails : 'ALL OK');
process.exitCode = fails;
