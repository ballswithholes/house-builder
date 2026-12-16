'use strict';
/* ==========================================================================
   tools/i18n-names.js — 英文界面的人名、城名、势力名（汉名用拼音自动生成）
     I18N_NODE_MODULES=… node tools/i18n-names.js
   输出 i18n/en/names-han.json：{ 中文: English }
   - 汉人：pinyin-pro（姓氏读音模式），复姓连写：诸葛亮 → Zhuge Liang
   - 汉地城池：拼音连写，a/o/e 开头的音节前加隔音符：长安 → Chang'an
   - 外域人物、城池、势力（WorldInfo / CityInfo / FactionInfo 里有 orig 的）不在此生成，见 i18n/en/names-world.json
   ========================================================================== */
const fs = require('fs');
const path = require('path');
const NM = process.env.I18N_NODE_MODULES || '';
const req = m => { try { return require(m); } catch (e) { return require(path.join(NM, m)); } };
const { pinyin } = req('pinyin-pro');
const ROOT = path.join(__dirname, '..');
const { load } = require(path.join(ROOT, 'tests', 'v4-load.js'));
const SG = load({ v4: true });

const COMPOUND = ['诸葛', '夏侯', '司马', '公孙', '欧阳', '上官', '皇甫', '太史', '令狐', '尉迟', '司徒', '东方', '淳于', '宇文', '慕容', '长孙',
  '申屠', '鲜于', '闾丘', '单于', '南宫', '呼延', '轩辕', '毌丘', '诸葛', '公沙', '第五', '钟离', '仲长', '濮阳', '胡母', '母丘', '沮渠', '秃发'];
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const syl = (s, opts) => pinyin(s, Object.assign({ toneType: 'none', type: 'array', v: false }, opts || {})).map(x => x.replace(/v/g, 'ü'));
function joinSyl(arr) { let o = ''; arr.forEach((x, i) => { o += (i && /^[aoe]/.test(x) ? "'" : '') + x; }); return o; }
function person(name) {
  const sn = COMPOUND.find(c => name.startsWith(c) && name.length > c.length) || name[0];
  const given = name.slice(sn.length);
  const a = syl(name, { surname: 'head' });
  const s = a.slice(0, sn.length), g = a.slice(sn.length);
  return given ? cap(joinSyl(s)) + ' ' + cap(joinSyl(g)) : cap(joinSyl(s));
}
const place = name => cap(joinSyl(syl(name)));

const out = {};
const set = (zh, en) => { if (zh && en && /[㐀-鿿]/.test(zh) && !(zh in out)) out[zh] = en; };
const hasOrig = n => SG.WorldInfo[n] && SG.WorldInfo[n].orig;
for (const sc of Object.values(SG.Scenarios)) {
  for (const g of sc.Generals) { const n = g.split('|')[0]; if (!hasOrig(n)) set(n, person(n)); }
  for (const c of sc.Cities) { const [key, zh] = c.split('|'); if (!(SG.CityInfo[key] && SG.CityInfo[key].orig)) set(zh, place(zh)); }
  for (const f of sc.Factions) { const [key, zh, ruler] = f.split('|'); if (!(SG.FactionInfo[key] && SG.FactionInfo[key].orig)) { set(ruler, person(ruler)); set(zh, out[ruler] || person(zh)); } }
}
for (const n of Object.keys(SG.GeneralBorn || {})) if (!hasOrig(n)) set(n, person(n));
const file = path.join(ROOT, 'i18n', 'en', 'names-han.json');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, JSON.stringify(out, null, 0).replace(/","/g, '",\n"') + '\n');
console.log(Object.keys(out).length + ' names -> ' + path.relative(ROOT, file));
