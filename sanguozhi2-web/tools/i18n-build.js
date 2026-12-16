'use strict';
/* ==========================================================================
   tools/i18n-build.js — 把 i18n/en/*.json 合成英文界面的词典 js/i18n-en.js（生成文件，勿手改）
     node tools/i18n-build.js
   输入：i18n/en/chunk-*.json（界面文字、装备）、names-han.json（拼音人名地名）、names-world.json（外域名字）、extra.json（手补，可缺；手补的数字条目如「一」→ 1 不跳过）
   输出：SG.I18nEn = { exact: { 原文: 英文 }, tpl: [[模板, 英文模板], …], names: { 中文名: 英文名 } }
   - 含 {0} {name} 等占位符的进 tpl（运行时转成正则，见 js/i18n.js），其余进 exact；名字另放 names（模板里占位处的值、兜底替换都查它）
   - 纯数字拼字的片段（'{0}十{1}'、'百'、'零{0}'）不收：中文数字由运行时整串换成阿拉伯数字
   ========================================================================== */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const EN = path.join(ROOT, 'i18n', 'en');
const OUT = path.join(ROOT, 'js', 'i18n-en.js');
const HAN = /[㐀-鿿]/;
const NUMFRAG = /^[\s{}\w〇零一二三四五六七八九十百千万两]*$/;   // 只有数字字与占位符

const read = f => JSON.parse(fs.readFileSync(path.join(EN, f), 'utf8'));
const names = Object.assign({}, read('names-han.json'), read('names-world.json'));
const all = {};
for (const f of fs.readdirSync(EN).sort()) if (/^chunk-.*\.json$/.test(f)) Object.assign(all, read(f));
const extra = fs.existsSync(path.join(EN, 'extra.json')) ? read('extra.json') : {};
Object.assign(all, extra);

const exact = {}, tpl = [];
let skipped = 0;
for (const [k, v] of Object.entries(all)) {
  if (typeof v !== 'string' || !HAN.test(k)) continue;
  if (!(k in extra) && NUMFRAG.test(k) && /[〇零一二三四五六七八九十百千万两]/.test(k) && !/[^\s{}\w]/.test(k.replace(/[〇零一二三四五六七八九十百千万两]/g, ''))) { skipped++; continue; }
  if (/\{[A-Za-z0-9_]+\}/.test(k)) {
    // 模板里至少要有一个汉字是字面的（'{0}{1}' 之类没有可匹配的锚）
    if (!HAN.test(k.replace(/\{[A-Za-z0-9_]+\}/g, ''))) continue;
    tpl.push([k, v]);
  } else exact[k] = v;
}
// 模板按字面汉字多少排序（长的先试，短模板如 '{0}年' 最后）
const lit = k => (k.replace(/\{[A-Za-z0-9_]+\}/g, '').match(/[㐀-鿿]/g) || []).length;
tpl.sort((a, b) => lit(b[0]) - lit(a[0]) || b[0].length - a[0].length);
const data = { exact, tpl, names };
const body = JSON.stringify(data).replace(/\],\[/g, '],\n[').replace(/","/g, '",\n"');
fs.writeFileSync(OUT, `'use strict';
/* ==========================================================================
   js/i18n-en.js — 生成文件，请勿手改（node tools/i18n-build.js；源文件在 i18n/en/，说明见 i18n/GLOSSARY.md）
   英文界面的词典：${Object.keys(exact).length} 条整句、${tpl.length} 个模板、${Object.keys(names).length} 个名字。由 js/i18n.js 使用。
   ========================================================================== */
(function () {
  const W = typeof window !== 'undefined' ? window : globalThis;
  const SG = (W.SG = W.SG || {});
  SG.I18nEn = ${body};
})();
`);
console.log(`${Object.keys(exact).length} exact, ${tpl.length} templates, ${Object.keys(names).length} names (${skipped} numeral fragments skipped) -> ${path.relative(ROOT, OUT)} ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`);
