'use strict';
/* ==========================================================================
   tools/royal-skin.js — 由 tools/ui-royal.tpl.css 生成 css/ui-royal.css（第八版皮：黛漆 · 描金 · 绢本）
     node tools/royal-skin.js
   模板里的两样简写：
     §            → html.sg-ink.sg-ink（压过 ui-ink / ui-paper 与各模块运行时注入的样式）
     svg(NAME)    → url("data:image/svg+xml,…")，图形由下面的函数画
   ========================================================================== */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const enc = s => 'url("data:image/svg+xml,' + s.replace(/\s+/g, ' ').replace(/%/g, '%25').replace(/"/g, "'").replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E').replace(/\(/g, '%28').replace(/\)/g, '%29') + '")';
const X = "xmlns='http://www.w3.org/2000/svg'";
const lg = (id, stops, x2 = 0, y2 = 1) => `<linearGradient id='${id}' x1='0' y1='0' x2='${x2}' y2='${y2}'>${stops.map(([o, c, a]) => `<stop offset='${o}' stop-color='${c}'${a == null ? '' : ` stop-opacity='${a}'`}/>`).join('')}</linearGradient>`;

// 海棠角（四角内凹的弧）矩形：i = 内缩，r = 凹弧半径
const begonia = (w, h, i, r) => `M${i + r} ${i}H${w - i - r}A${r} ${r} 0 0 0 ${w - i} ${i + r}V${h - i - r}A${r} ${r} 0 0 0 ${w - i - r} ${h - i}H${i + r}A${r} ${r} 0 0 0 ${i} ${h - i - r}V${i + r}A${r} ${r} 0 0 0 ${i + r} ${i}Z`;

// 匾额 / 条目（64×40，切 12）
function plq({ fill, rim, rimW = 1.2, inner, innerA = .8, innerW = .8, stud, gloss = 0 }) {
  const f = fill ? `fill='url(#g)'` : `fill='none'`;
  let s = `<svg ${X} width='64' height='40' viewBox='0 0 64 40'>`;
  if (fill) s += `<defs>${lg('g', fill)}</defs>`;
  s += `<path d='${begonia(64, 40, 1.2, 5)}' ${f} stroke='${rim}' stroke-width='${rimW}'/>`;
  if (gloss) s += `<path d='M8 3.2H56' stroke='#fff' stroke-opacity='${gloss}' stroke-width='1.2' stroke-linecap='round'/>`;
  if (inner) s += `<path d='${begonia(64, 40, 3.8, 4.6)}' fill='none' stroke='${inner}' stroke-width='${innerW}' stroke-opacity='${innerA}'/>`;
  if (stud) s += [[4.4, 4.4], [59.6, 4.4], [4.4, 35.6], [59.6, 35.6]].map(([x, y]) => `<circle cx='${x}' cy='${y}' r='1.35' fill='${stud}'/>`).join('');
  return s + '</svg>';
}
// 大框（120×120，切 34）：黛漆边 + 两道金线 + 四角回纹铜件
function frame(o = {}) {
  const lac = o.lac || ['#28484f', '#15292f', '#0d1b20'];
  const corner = `<path d='M1.5 1.5H31L27.5 6.2H20.5V10.4H10.4V20.5H6.2V27.5L1.5 31Z' fill='url(#au)' stroke='#4b3210' stroke-width='.9' stroke-linejoin='round'/>
    <path d='M4.6 17V4.6H17' fill='none' stroke='#5c3f14' stroke-width='1'/><path d='M7.6 14V7.6H14' fill='none' stroke='#5c3f14' stroke-width='1'/>
    <circle cx='13.6' cy='13.6' r='2.3' fill='#c2402c' stroke='#f3d998' stroke-width='.9'/>`;
  return `<svg ${X} width='120' height='120' viewBox='0 0 120 120'><defs>${lg('la', [[0, lac[0]], [.5, lac[1]], [1, lac[2]]])}${lg('au', [[0, '#f7e2a6'], [.5, '#d3a249'], [1, '#9b6b22']], 1, 1)}</defs>
    <path fill-rule='evenodd' d='M1 3Q1 1 3 1H117Q119 1 119 3V117Q119 119 117 119H3Q1 119 1 117ZM9 9V111H111V9Z' fill='url(#la)'/>
    <rect x='.8' y='.8' width='118.4' height='118.4' rx='2.4' fill='none' stroke='#081215' stroke-width='1.6'/>
    <rect x='3.4' y='3.4' width='113.2' height='113.2' rx='1' fill='none' stroke='#c9984a' stroke-width='.9' stroke-opacity='.75'/>
    <rect x='9' y='9' width='102' height='102' fill='none' stroke='#d9ae5c' stroke-width='1.7'/>
    <rect x='10.6' y='10.6' width='98.8' height='98.8' fill='none' stroke='#3a2710' stroke-opacity='.4' stroke-width='1'/>
    ${[0, 90, 180, 270].map(a => `<g transform='rotate(${a} 60 60)'>${corner}</g>`).join('')}</svg>`;
}
// 云头如意（标题两侧的小饰）
const ruyi = c => `<svg ${X} width='72' height='14' viewBox='0 0 72 14'><g fill='none' stroke='${c}' stroke-width='1.3' stroke-linecap='round'><path d='M1 7H44'/><path d='M44 7C49 1 57 1 57 6.2C57 9.6 52.6 9.6 52.6 6.8'/><path d='M44 7C49 13 57 13 57 7.8'/></g><path d='M66 3.4L69.6 7L66 10.6L62.4 7Z' fill='${c}'/></svg>`;
// 回纹带（漆带上的暗纹，可平铺）
const fret = `<svg ${X} width='28' height='14' viewBox='0 0 28 14'><path d='M0 13H26V1H6V9H20V5H10' fill='none' stroke='#e6bf74' stroke-width='1.1'/></svg>`;
// 祥云暗纹（漆面上极淡的一层）
const cloud = `<svg ${X} width='180' height='90' viewBox='0 0 180 90'><g fill='none' stroke='#e9c67d' stroke-opacity='.075' stroke-width='1.5' stroke-linecap='round'>
  <path d='M10 34H64C78 34 80 16 66 15C57 14 54 25 62 27'/><path d='M22 42H92C108 42 110 60 95 61C86 61 84 51 92 49'/><path d='M36 26H50C58 26 60 14 50 12'/>
  <path d='M100 74H154C168 74 170 56 156 55C147 54 144 65 152 67'/><path d='M112 82H176'/><path d='M126 66H140C148 66 150 54 140 52'/><path d='M4 82H40'/></g></svg>`;
// 圆钮（顶梁）：黛漆圆面 + 金圈
const SVG = {
  frame: frame(), frameRed: frame({ lac: ['#8f2f22', '#651a11', '#3f0e08'] }),
  plq: plq({ fill: [[0, '#fbf4e2'], [1, '#ebdfc3']], rim: '#8d6c34', inner: '#c59f58', innerA: .75, gloss: .7 }),
  plqSoft: plq({ fill: [[0, '#f8f0dc'], [1, '#eee3ca']], rim: '#a98c58', rimW: 1, inner: '#cdb079', innerA: .5, innerW: .7 }),
  plqHot: plq({ fill: [[0, '#fffaf0'], [1, '#f8e8c0']], rim: '#b57a1c', rimW: 1.9, inner: '#d9a441', innerA: 1, stud: '#b5331f' }),
  plqOn: plq({ fill: [[0, '#fbe9ba'], [1, '#efcf88']], rim: '#a8331f', rimW: 1.9, inner: '#c98a2a', innerA: 1, stud: '#a8331f' }),
  plqOff: plq({ fill: [[0, '#e2d8c0'], [1, '#d6cab0']], rim: '#a89a7c', rimW: 1, inner: '#b9ab8c', innerA: .5, innerW: .7 }),
  plqRed: plq({ fill: [[0, '#d24b33'], [.5, '#b43322'], [1, '#8a2116']], rim: '#4a0f08', rimW: 1.5, inner: '#f2cb76', innerA: .95, innerW: 1, stud: '#f7dc97', gloss: .28 }),
  plqRedHot: plq({ fill: [[0, '#ea6547'], [.5, '#cb402b'], [1, '#a0291b']], rim: '#5e140b', rimW: 1.5, inner: '#ffe6a6', innerA: 1, innerW: 1.3, stud: '#fff0c4', gloss: .4 }),
  plqDark: plq({ fill: [[0, '#2f565d'], [.5, '#1f3f46'], [1, '#152d33']], rim: '#081417', rimW: 1.5, inner: '#cfa050', innerA: .9, innerW: 1, stud: '#e9c67d', gloss: .18 }),
  plqDarkHot: plq({ fill: [[0, '#417680'], [.5, '#2b565f'], [1, '#1c3d45']], rim: '#0b1a1e', rimW: 1.5, inner: '#f6dc98', innerA: 1, innerW: 1.3, stud: '#fff0c4', gloss: .3 }),
  plqDarkOff: plq({ fill: [[0, '#4d5a5b'], [1, '#3b4748']], rim: '#1b2425', rimW: 1.2, inner: '#93907c', innerA: .6, innerW: .8 }),
  plqLine: plq({ rim: '#d9a441', rimW: 1.6, inner: '#f3d998', innerA: .9 }),
  tileLine: plq({ rim: 'none', rimW: 0, inner: '#f1d08a', innerA: .72, innerW: 1 }),
  tileLineHot: plq({ rim: 'none', rimW: 0, inner: '#ffeebd', innerA: 1, innerW: 1.5, stud: '#fff3cf' }),
  ruyi: ruyi('#d9ae5c'), ruyiDark: ruyi('#9b7433'), fret, cloud,
  rule: `<svg ${X} width='400' height='8' viewBox='0 0 400 8' preserveAspectRatio='none'><defs>${lg('g', [[0, '#b98a3c', 1], [.72, '#d9ae5c', .9], [1, '#d9ae5c', 0]], 1, 0)}</defs><path d='M0 3H400V4.6H0Z' fill='url(#g)'/><path d='M0 6.2H400V6.9H0Z' fill='url(#g)' opacity='.55'/></svg>`,
  tab: `<svg ${X} width='100' height='8' viewBox='0 0 100 8' preserveAspectRatio='none'><path d='M0 5.4L50 7.4L100 5.4L50 3.2Z' fill='#b5331f'/></svg>`,
  tabGold: `<svg ${X} width='100' height='8' viewBox='0 0 100 8' preserveAspectRatio='none'><path d='M0 5.4L50 7.6L100 5.4L50 3Z' fill='#f0cc7c'/></svg>`,
  silk: `<svg ${X} width='160' height='160' viewBox='0 0 160 160'><filter id='f' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='.9 .035' numOctaves='2' seed='4' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .42 0 0 0 0 .3 0 0 0 0 .14 0 0 0 .16 -.045'/></filter><filter id='h' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='.035 .9' numOctaves='2' seed='9' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .42 0 0 0 0 .3 0 0 0 0 .14 0 0 0 .13 -.04'/></filter><rect width='160' height='160' filter='url(#f)'/><rect width='160' height='160' filter='url(#h)'/></svg>`,
};
let css = fs.readFileSync(path.join(__dirname, 'ui-royal.tpl.css'), 'utf8');
css = css.replace(/svg\((\w+)\)/g, (m, k) => { if (!SVG[k]) throw new Error('no svg ' + k); return enc(SVG[k]); }).replace(/§/g, 'html.sg-ink.sg-ink');
fs.writeFileSync(path.join(ROOT, 'css', 'ui-royal.css'), '/* 由 tools/royal-skin.js 从 tools/ui-royal.tpl.css 生成，请改模板后重新生成。 */\n' + css);
console.log('css/ui-royal.css', (css.length / 1024).toFixed(0) + ' KB');
