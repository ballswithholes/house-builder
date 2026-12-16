'use strict';
/* ==========================================================================
   tools/i18n-chunks.js — 把待译文字切成若干批，交给译者（人或模型）
     node tools/i18n-chunks.js [--size 4800]
   读 i18n/strings.json（tools/i18n-extract.js 的输出）+ 装备的名字 / 宝具名 / 宝具说明 + 外域人名地名
   写 i18n/src/chunk-NN.json：{ 原文: "出处提示" }；已有译文（i18n/en/*.json 里出现过的键）不再列入
   ========================================================================== */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const { load } = require(path.join(ROOT, 'tests', 'v4-load.js'));
const SG = load({ v4: true });
const ARGS = process.argv.slice(2);
const SIZE = ARGS.indexOf('--size') >= 0 ? +ARGS[ARGS.indexOf('--size') + 1] : 4800;
const HAN = /[㐀-鿿]/, hanN = s => (s.match(/[㐀-鿿]/g) || []).length;

const done = new Set();
const enDir = path.join(ROOT, 'i18n', 'en');
for (const f of fs.existsSync(enDir) ? fs.readdirSync(enDir) : []) if (f.endsWith('.json')) Object.keys(JSON.parse(fs.readFileSync(path.join(enDir, f), 'utf8'))).forEach(k => done.add(k));

// 1) 界面文字，按所在文件分组（同一文件的放在一起，译者有上下文）
const S = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'strings.json'), 'utf8'));
const groups = new Map();
for (const k of Object.keys(S)) {
  if (done.has(k)) continue;
  const f = S[k].files[0];
  if (!groups.has(f)) groups.set(f, []);
  groups.get(f).push([k, S[k].files.slice(0, 3).join(',')]);
}
// 2) 装备
const items = [];
const seen = new Set();
const addI = (s, hint) => { if (s && HAN.test(s) && !done.has(s) && !seen.has(s) && !(s in S)) { seen.add(s); items.push([s, hint]); } };
for (const it of SG.ItemsData.items) {
  const kind = it.slot + '/' + (it.type || it.cat) + '/' + it.culture + '/' + it.rarity;
  addI(it.name, 'item name: ' + kind + (it.orig ? ' (orig ' + it.orig + ')' : ''));
  if (it.ability) { addI(it.ability.name, 'item ability name (' + it.name + ')'); addI(it.ability.desc, 'item ability description (' + it.name + ')'); }
}
// 3) 切批：大文件可被切开，小文件不拆
const chunks = []; let cur = [], curN = 0;
const flush = () => { if (cur.length) chunks.push(cur); cur = []; curN = 0; };
const order = [...groups.keys()].sort((a, b) => a < b ? -1 : 1);
for (const f of order) for (const e of groups.get(f)) { cur.push(e); curN += hanN(e[0]); if (curN >= SIZE) flush(); }
flush();
for (const e of items) { cur.push(e); curN += hanN(e[0]); if (curN >= SIZE) flush(); }
flush();
// 已有的批次（i18n/en/chunk-NN*.json）不动：新批次接着编号；缺了源文件的旧批次按译文的键补回（提示取自 strings.json）
const dir = path.join(ROOT, 'i18n', 'src');
fs.mkdirSync(dir, { recursive: true });
const enFiles = fs.existsSync(enDir) ? fs.readdirSync(enDir).filter(f => /^chunk-\d+/.test(f)) : [];
let maxN = 0;
const byN = {};
for (const f of enFiles) { const n = +/^chunk-(\d+)/.exec(f)[1]; maxN = Math.max(maxN, n); (byN[n] = byN[n] || []).push(f); }
for (const n of Object.keys(byN)) {
  const sf = path.join(dir, 'chunk-' + String(n).padStart(2, '0') + '.json');
  if (fs.existsSync(sf)) continue;
  const o = {};
  for (const f of byN[n]) for (const k of Object.keys(JSON.parse(fs.readFileSync(path.join(enDir, f), 'utf8')))) o[k] = S[k] ? S[k].files.slice(0, 3).join(',') : 'item';
  fs.writeFileSync(sf, JSON.stringify(o, null, 1) + '\n');
}
chunks.forEach((c, i) => {
  const o = {}; for (const [k, h] of c) o[k] = h;
  const id = String(maxN + i + 1).padStart(2, '0');
  fs.writeFileSync(path.join(dir, 'chunk-' + id + '.json'), JSON.stringify(o, null, 1) + '\n');
  console.log('chunk-' + id, c.length + ' keys', c.reduce((a, e) => a + hanN(e[0]), 0) + ' Han', [...new Set(c.map(e => e[1].split(',')[0].split(':')[0]))].slice(0, 6).join(' '));
});
if (!chunks.length) console.log('nothing new to translate');
// 4) 外域名字（WorldInfo / CityInfo / FactionInfo / Regions）
const W = [];
for (const [zh, v] of Object.entries(SG.WorldInfo)) if (v.orig) W.push({ zh, kind: 'person', orig: v.orig, role: v.role || '' });
for (const [key, v] of Object.entries(SG.CityInfo)) if (v.orig) { const row = SG.Scenarios.world.Cities.find(c => c.split('|')[0] === key); if (row) W.push({ zh: row.split('|')[1], kind: 'city', orig: v.orig, modern: v.modern || '' }); }
for (const [key, v] of Object.entries(SG.FactionInfo)) if (v.orig) { const row = SG.Scenarios.world.Factions.find(c => c.split('|')[0] === key); if (row) W.push({ zh: row.split('|')[1], kind: 'faction', ruler: row.split('|')[2], orig: v.orig }); }
for (const r of SG.Scenarios.world.Regions) W.push({ zh: r.name, kind: 'region' });
fs.writeFileSync(path.join(dir, 'names-world.json'), JSON.stringify(W, null, 1) + '\n');
console.log('names-world', W.length);
