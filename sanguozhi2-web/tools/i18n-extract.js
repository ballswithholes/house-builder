'use strict';
/* ==========================================================================
   tools/i18n-extract.js — 从 js/*.js 抽出界面上会显示的中文文字（英文界面用，见 js/i18n.js）
     node tools/i18n-extract.js [--out i18n/strings.json] [--stats]
   需要 acorn（npm i acorn acorn-walk 装在任意目录，用环境变量 I18N_NODE_MODULES 指过去）。
   规则：
   - 字符串字面量、模板字符串、以 + 相连的字符串表达式：非字面量的部分记作 {0} {1} …（运行时按正则匹配，占位处的值再各自翻译）
   - 按 HTML 标签与换行切成段（运行时每个文本节点、每一行单独翻译）；去掉首尾空白；不含汉字的段丢弃
   - 跳过：console.* / throw new Error(…) 的参数、对象的键、纯数据文件（名字另由 tools/i18n-names.js 生成）
   输出：{ key: { files: [...], n } }，key 即运行时查表用的模板
   ========================================================================== */
const fs = require('fs');
const path = require('path');
const NM = process.env.I18N_NODE_MODULES || '';
const req = m => { try { return require(m); } catch (e) { return require(path.join(NM, m)); } };
const acorn = req('acorn'), walk = req('acorn-walk');

const ROOT = path.join(__dirname, '..');
const ARGS = process.argv.slice(2);
const OUT = ARGS.indexOf('--out') >= 0 ? ARGS[ARGS.indexOf('--out') + 1] : path.join(ROOT, 'i18n', 'strings.json');
// 不抽：大块数据（另行处理）与只在内部用的表
const SKIP = new Set(['items-data.js', 'world-data.js', 'portrait-data.js', 'music.js', 'music-inst.js', 'music-han.js', 'music-world.js',
  'music-suites.js', 'music-suites-gen.js', 'music-stings.js', 'lowpoly.js', 'lp-props.js', 'lp-pilot.js', 'i18n.js', 'i18n-en.js', 'voice-cry.js']);
const HAN = /[㐀-鿿]/;
// 这些键下的文字不上屏（美术备注、出处引文、内部说明），或原样显示（orig），或是人名（进名字表）
const DENY = new Set(['cite', 'where', 'url', 'look', 'motif', 'fx', 'refs', 'visual', 'orig', 'holder', 'ruler', 'partner', 'bonusFor']);
const propName = p => p && p.type === 'Property' && !p.computed ? (p.key.type === 'Identifier' ? p.key.name : String(p.key.value)) : null;
const denied = anc => anc.some(a => DENY.has(propName(a)));

const out = new Map();
function add(key, file) {
  for (let seg of key.split(/<[^>]*>|\n|\\n/)) {
    seg = seg.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
    if (!HAN.test(seg)) continue;
    if (/^\{\d+\}$/.test(seg)) continue;
    // 着色器 / CSS / 注释等代码串（中文只在注释里）
    if (/\b(vec[234]|float|mix\(|step\()|^\/\/|^\/\*|\{\s*content:|::?(before|after)\b/.test(seg)) continue;
    // 拼接 HTML 时切出的半截属性（'">替换「'、'px" title="成算">'）：按引号与尖括号再切
    if (/="|">|\b(class|style|title|aria-label)=/.test(seg)) { for (const part of seg.split(/["<>]/)) if (HAN.test(part) && !/=\s*$/.test(part)) add(part, file); continue; }
    // 场景数据的竖线串（'beiping|北平|116.4|…'）交给名字表
    if (/\|/.test(seg) && /\|[-\d.]+\|/.test(seg)) continue;
    // 其余竖线串（招式表 'LLHL|惊雷连斩|…'）：只取含汉字的段
    if (/\|/.test(seg)) { for (const part of seg.split('|')) if (HAN.test(part)) add(part, file); continue; }
    // 只剩占位符与标点的段（如 '{0}：{1}'）没有可译的字
    const o = out.get(seg) || { files: new Set(), n: 0 };
    o.files.add(file); o.n++;
    out.set(seg, o);
  }
}
function flatten(node, parts) {
  if (node.type === 'BinaryExpression' && node.operator === '+') { flatten(node.left, parts); flatten(node.right, parts); return; }
  parts.push(node);
}
function templateOf(parts) {
  let s = '', k = 0, han = false;
  for (const p of parts) {
    if (p.type === 'Literal' && typeof p.value === 'string') { s += p.value; if (HAN.test(p.value)) han = true; }
    else if (p.type === 'TemplateLiteral') {
      p.quasis.forEach((q, i) => { s += q.value.cooked; if (HAN.test(q.value.cooked)) han = true; if (i < p.expressions.length) s += '{' + (k++) + '}'; });
    } else s += '{' + (k++) + '}';
  }
  return han ? s : null;
}
const files = fs.readdirSync(path.join(ROOT, 'js')).filter(f => f.endsWith('.js') && !SKIP.has(f)).sort();
const stats = {};
for (const f of files) {
  const src = fs.readFileSync(path.join(ROOT, 'js', f), 'utf8');
  let ast;
  try { ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script', allowReturnOutsideFunction: true, allowHashBang: true }); }
  catch (e) { console.error('parse failed', f, e.message); continue; }
  const done = new Set();   // 已作为 + 链的一部分处理过的节点
  const skipNodes = new Set();
  walk.fullAncestor(ast, (node, st, anc) => {
    // console.x(...)、throw new Error(...)：整棵参数子树跳过
    if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && node.callee.object.type === 'Identifier' && node.callee.object.name === 'console') skipNodes.add(node);
    if (node.type === 'NewExpression' && node.callee.type === 'Identifier' && /Error$/.test(node.callee.name)) skipNodes.add(node);
  });
  const inSkip = anc => denied(anc) || anc.some(a => skipNodes.has(a));
  const before = out.size;
  walk.fullAncestor(ast, (node, st, anc) => {
    if (done.has(node)) return;
    if (node.type === 'BinaryExpression' && node.operator === '+') {
      const parent = anc[anc.length - 2];
      if (parent && parent.type === 'BinaryExpression' && parent.operator === '+') return;   // 只从最外层的 + 处理
      if (inSkip(anc)) return;
      const parts = []; flatten(node, parts);
      const strs = parts.filter(p => (p.type === 'Literal' && typeof p.value === 'string') || p.type === 'TemplateLiteral');
      if (!strs.length) return;
      const t = templateOf(parts);
      for (const p of parts) done.add(p);
      if (t) add(t, f);
      return;
    }
    if (node.type === 'TemplateLiteral') {
      const parent = anc[anc.length - 2];
      if (parent && parent.type === 'TaggedTemplateExpression') return;
      if (inSkip(anc)) return;
      const t = templateOf([node]); if (t) add(t, f);
      return;
    }
    if (node.type === 'Literal' && typeof node.value === 'string' && HAN.test(node.value)) {
      const parent = anc[anc.length - 2];
      if (parent && parent.type === 'Property' && parent.key === node && !parent.computed) return;   // 对象的键
      if (parent && parent.type === 'ImportDeclaration') return;
      if (inSkip(anc)) return;
      add(node.value, f);
    }
  });
  stats[f] = out.size - before;
}
const obj = {};
for (const [k, v] of [...out.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1)) obj[k] = { files: [...v.files], n: v.n };
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(obj, null, 0).replace(/\},"/g, '},\n"'));
const chars = Object.keys(obj).reduce((a, k) => a + (k.match(/[㐀-鿿]/g) || []).length, 0);
console.log(`${Object.keys(obj).length} keys, ${chars} Han characters -> ${path.relative(ROOT, OUT)}`);
if (ARGS.indexOf('--stats') >= 0) console.log(Object.entries(stats).filter(e => e[1]).sort((a, b) => b[1] - a[1]).map(e => e[0] + ' ' + e[1]).join('\n'));
