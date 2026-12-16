'use strict';
/* ==========================================================================
   tools/i18n-check.js — 检查一批译文是否完整、占位符是否对得上
     node tools/i18n-check.js 01            （检查 i18n/src/chunk-01.json 对 i18n/en/chunk-01*.json）
     node tools/i18n-check.js names-world   （检查外域名字表）
     node tools/i18n-check.js all
   退出码 0 = 没有错误（警告不算）
   ========================================================================== */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'i18n', 'src'), EN = path.join(ROOT, 'i18n', 'en');
const HAN = /[㐀-鿿぀-ヿ]/;
const ph = s => (s.match(/\{[A-Za-z0-9_]+\}/g) || []).sort().join(' ');
function readEn(prefix) {
  const o = {};
  for (const f of fs.existsSync(EN) ? fs.readdirSync(EN).sort() : []) if (f.startsWith(prefix) && f.endsWith('.json')) {
    try { Object.assign(o, JSON.parse(fs.readFileSync(path.join(EN, f), 'utf8'))); }
    catch (e) { console.log('ERROR  ' + f + ' is not valid JSON: ' + e.message); process.exitCode = 1; }
  }
  return o;
}
function check(id) {
  let errs = 0, warns = 0;
  const err = m => { if (errs < 40) console.log('ERROR  ' + m); errs++; };
  const warn = m => { if (warns < 25) console.log('warn   ' + m); warns++; };
  if (id === 'names-world') {
    const src = JSON.parse(fs.readFileSync(path.join(SRC, 'names-world.json'), 'utf8'));
    const en = readEn('names-world');
    for (const w of src) { const v = en[w.zh]; if (typeof v !== 'string' || !v.trim()) err('missing: ' + w.zh); else if (HAN.test(v)) err('CJK left: ' + w.zh + ' -> ' + v); else if (v.length > 24) warn('long name: ' + w.zh + ' -> ' + v); }
  } else {
    const file = path.join(SRC, 'chunk-' + id + '.json');
    const src = JSON.parse(fs.readFileSync(file, 'utf8'));
    const en = readEn('chunk-' + id);
    for (const k of Object.keys(src)) {
      const v = en[k];
      if (typeof v !== 'string' || !v.trim()) { err('missing: ' + JSON.stringify(k)); continue; }
      if (ph(k) !== ph(v)) err('placeholders differ: ' + JSON.stringify(k) + ' -> ' + JSON.stringify(v));
      if (HAN.test(v)) err('CJK left: ' + JSON.stringify(k) + ' -> ' + JSON.stringify(v));
      const hanN = (k.match(/[㐀-鿿]/g) || []).length;
      if (hanN <= 2 && !/\{/.test(k) && v.length > 12) warn('long for a short label: ' + JSON.stringify(k) + ' -> ' + JSON.stringify(v));
    }
    for (const k of Object.keys(en)) if (!(k in src)) warn('extra key (not in source, ignored): ' + JSON.stringify(k));
    console.log('chunk-' + id + ': ' + Object.keys(src).length + ' keys, ' + Object.keys(src).filter(k => typeof en[k] === 'string' && en[k].trim()).length + ' translated');
  }
  console.log((errs ? errs + ' error(s)' : 'OK') + (warns ? ', ' + warns + ' warning(s)' : ''));
  return errs;
}
const id = process.argv[2];
if (!id) { console.log('usage: node tools/i18n-check.js <NN|names-world|all>'); process.exit(2); }
let bad = 0;
const ids = id === 'all' ? fs.readdirSync(SRC).filter(f => /^chunk-\d+\.json$/.test(f)).map(f => f.slice(6, -5)).concat(['names-world']) : [id];
for (const i of ids) bad += check(i);
process.exit(bad || process.exitCode ? 1 : 0);
