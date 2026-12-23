'use strict';
/* ==========================================================================
   tools/gen-combos.js — 五式连段（招式谱，数据格式 v2）的生成工具（COMBAT-V4 §10.4；原型 design-v4/combat/gen-combos-proto.js）
   规则（合法串 C0–C6、适配分、终结技命名、动作变体、整套身份 key）全在 js/combos.js，运行时兜底与本工具共用同一套。

   用法：
     node tools/gen-combos.js build     从零生成：写 js/combo-data.js 与 tests/refs/combo-data.v4.json（已存在时拒绝，除非 --force）
     node tools/gen-combos.js append    只为表里没有的新武将分配（已有条目一律不动：冻结），重写两个文件
     node tools/gen-combos.js check     CI：表与 refs 一致（改动须登记在 tools/combo-migrations.json）、两个剧本的武将都有招式、
                                        C0–C6 / R1–R4 / kStr 区间；退出码 = 问题数
     node tools/gen-combos.js migrate5  一次性：把八式表（v1）换成五式表（v2）——保留每人的终结技名、前 4 步（必要时就近改一步）、
                                        原有的动作变体；同时把 design-v4/combat/hand-combos.json 的 seq 换成五式（旧串留在 seqV1）。
                                        已是 v2 时拒绝（除非 --force，且须有 v1 表：--from <旧 combo-data.js>）
     node tools/gen-combos.js --cs out.cs   另写 Unity 的 ComboData.g.cs（Assets/Sanguo/Scripts/Data/，COMBAT-V4 §16.4）
   分配（§10.4，五式）：先放 65 条手写（design-v4/combat/hand-combos.json），其余按（武力降序、姓名码位升序）依次取
   「适配分 − SPREAD × 这一串已有几人」最高、且与同一开局势力（两个剧本）已分配者类型串不同（R2）的合法串；
   动作变体从本人缺省出发，撞了整套身份（类型 + 变体，R1）就依次改；终结技名全局唯一，且不与任何必杀 / 计策同名（R4）。
   容量：类型串只有 46 种，但整套身份有两万余种（validate().capacity），append 不再受「790 串」的上限。
   ========================================================================== */
const fs = require('fs'), path = require('path'), vm = require('vm');
global.window = global;
const ROOT = path.join(__dirname, '..');
const JS = path.join(ROOT, 'js');
const OUT_JS = path.join(JS, 'combo-data.js');
const OUT_REF = path.join(ROOT, 'tests', 'refs', 'combo-data.v4.json');
const HAND_FILE = path.join(ROOT, 'design-v4', 'combat', 'hand-combos.json');
const MIGR = path.join(__dirname, 'combo-migrations.json');

const args = process.argv.slice(2);
const mode = args.find((a, i) => !a.startsWith('--') && !(i > 0 && (args[i - 1] === '--cs' || args[i - 1] === '--from'))) || 'check';
const force = args.includes('--force');
const csIdx = args.indexOf('--cs');
const fromIdx = args.indexOf('--from');

function loadGame(withTable) {
  for (const f of ['core.js', 'data.js', 'world-data.js', 'people-data.js', 'model.js', 'battle-model.js', 'specials-data.js', 'specials.js', 'tactics-data.js', 'duel-game.js']) vm.runInThisContext(fs.readFileSync(path.join(JS, f), 'utf8'), { filename: f });
  if (withTable && fs.existsSync(OUT_JS)) vm.runInThisContext(fs.readFileSync(OUT_JS, 'utf8'), { filename: 'combo-data.js' });
  vm.runInThisContext(fs.readFileSync(path.join(JS, 'combos.js'), 'utf8'), { filename: 'combos.js' });
  return global.SG;
}

// 两个剧本的武将（世界剧本含经典全部 162 人），开局势力取两个剧本的并集（二者对同一武将相同）
function roster(SG) {
  const out = new Map();
  for (const sc of ['world', 'classic']) {
    for (const l of SG.Scenarios[sc].Generals) {
      const p = l.split('|');
      if (out.has(p[0])) { const g = out.get(p[0]); if (p[4] && p[4] !== '-') g.facs.add(p[4]); continue; }
      out.set(p[0], { name: p[0], war: +p[1], intel: +p[2], pol: +p[3], facs: new Set(p[4] && p[4] !== '-' ? [p[4]] : []), culture: p[9] || 'han' });
    }
  }
  // 开局之后才出仕的人物（js/people-data.js）：各时期的势力大小不一，只求整套身份唯一，不按势力避让类型串
  for (const x of (SG.People && SG.People.list) || []) if (!out.has(x.name)) out.set(x.name, { name: x.name, war: x.war, intel: x.intel, pol: x.pol, facs: new Set(), culture: x.culture || 'han' });
  return [...out.values()];
}

function takenNames(SG) {
  const taken = new Set(SG.Defs.tactics.map(t => t.name));
  try { for (const sp of SG.Specials.all()) taken.add(sp.name); } catch (e) { /* 无 */ }
  try { if (SG.Tactics && SG.Tactics.all) for (const t of SG.Tactics.all()) taken.add(t.name); } catch (e) { /* 无 */ }
  return taken;
}

const byWar = (a, b) => b.war - a.war || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

// existing: Map 姓名 → 'seq|fin|vars|src'（冻结的 v2 条目，append 时保留）
// prefer:   Map 姓名 → 八式 v1 条目（migrate5：取其前 4 步 + 终结类型、终结技名、动作变体）
function assign(SG, existing, prefer) {
  const C = SG.Combos, N = C.N, FI = C.FI;
  const HAND = JSON.parse(fs.readFileSync(HAND_FILE, 'utf8')).entries;
  const gens = roster(SG);
  const res = new Map(existing || []);
  const problems = [];
  const names = takenNames(SG);
  const keys = new Set(), uses = new Map(), byFac = {};
  const facSeqs = g => { const o = []; for (const f of g.facs) for (const s of byFac[f] || []) o.push(s); return o; };
  const put = (g, seq, fin, vars, src) => {
    keys.add(C.key(seq, vars)); uses.set(seq, (uses.get(seq) || 0) + 1); names.add(fin);
    if (g) for (const f of g.facs) (byFac[f] = byFac[f] || []).push(seq);
    res.set(g ? g.name : '?', [seq, fin, vars.join(','), src].join('|'));
  };
  for (const [n, v] of res) {
    const p = v.split('|'), g = gens.find(x => x.name === n);
    keys.add(C.key(p[0], p[2].split(','))); uses.set(p[0], (uses.get(p[0]) || 0) + 1); names.add(p[1]);
    if (g) for (const f of g.facs) (byFac[f] = byFac[f] || []).push(p[0]);
  }
  // 1. 手写条目（§11）：合法、同势力类型串不同、两两（类型串 + 终结变体）不同、终结技名唯一且不与必杀 / 计策同名
  const handKey = new Set();
  for (const e of HAND) {
    if (res.has(e.name)) continue;
    const g = gens.find(x => x.name === e.name);
    if (!g) { problems.push('hand entry for unknown general ' + e.name); continue; }
    const seq = e.seq;
    const why = C.legal(seq);
    if (why) problems.push(`hand ${e.name} ${seq}: ${why}`);
    if (facSeqs(g).indexOf(seq) >= 0) problems.push(`hand ${e.name} ${seq}: same string as an officer of its faction (R2)`);
    if (handKey.has(seq + '/' + e.finisherVariant)) problems.push(`hand duplicate ${seq}/${e.finisherVariant} (${e.name})`);
    if (names.has(e.finisher)) problems.push(`hand finisher name taken: ${e.name} ${e.finisher}`);
    handKey.add(seq + '/' + e.finisherVariant);
    const cls = C.classOf(g);
    let vars = C.variantsFor(e.name, seq, cls, e.finisherVariant);
    const pv = prefer && prefer.get(e.name);
    if (pv) vars = keepVars(C, pv, seq, vars);
    vars = C.uniqueVariants(e.name, seq, cls, keys, vars) || vars;
    put(g, seq, e.finisher, vars, 'h');
  }
  // 2.–3. 其余：武力降序、姓名码位升序
  const order = gens.filter(g => !res.has(g.name)).sort(byWar);
  let relax = 0, kept = 0;
  for (const g of order) {
    const cls = C.classOf(g), fac = facSeqs(g);
    const pv = prefer && prefer.get(g.name);
    let seq, fin = null, vars;
    if (pv) {
      // migrate5：八式 → 五式，保留前缀与终结类型；同势力撞串时就近改
      const p = pv.split('|'), want = p[0].slice(0, FI) + p[0].slice(-1);
      seq = C.fromV1(p[0], new Set(fac));
      if (fac.indexOf(seq) >= 0) relax++;
      if (seq === want) kept++;
      fin = names.has(p[1]) ? null : p[1];
      vars = keepVars(C, pv, seq, C.variantsFor(g.name, seq, cls));
    } else {
      const pk = C.pickSeq(g, cls, fac, uses);
      seq = pk.seq; if (pk.relaxed) relax++;
      vars = C.variantsFor(g.name, seq, cls);
    }
    let v2 = C.uniqueVariants(g.name, seq, cls, keys, vars);
    if (!v2) {   // 这一串的变体组合用尽：换适配分次高、同势力不撞的串
      for (const s of C.legalSet()) { if (fac.indexOf(s) >= 0) continue; v2 = C.uniqueVariants(g.name, s, cls, keys); if (v2) { seq = s; break; } }
      if (!v2) { problems.push(`no free variant combination for ${g.name}`); v2 = vars; }
    }
    if (!fin) fin = C.finisherName(g.name, g.culture, cls, seq[FI], names);
    put(g, seq, fin, v2, 'g');
  }
  return { res, problems, relax, kept, order: order.length, gens };
}

// 八式条目的动作变体 → 五式：类型没变的步照留旧变体（第 1–4 步对第 1–4 步，终结对终结），相邻同变体时改用缺省
function keepVars(C, v1, seq, dflt) {
  const N = C.N, FI = C.FI, p = v1.split('|'), s8 = p[0], v8 = (p[2] || '').split(',');
  const out = dflt.slice();
  for (let i = 0; i < FI; i++) if (s8[i] === seq[i] && v8[i] && C.VARIANTS[seq[i]].indexOf(v8[i]) >= 0) out[i] = v8[i];
  if (s8[s8.length - 1] === seq[FI] && v8[v8.length - 1]) out[FI] = v8[v8.length - 1];
  for (let i = 1; i < FI; i++) if (out[i] === out[i - 1]) { const vs = C.VARIANTS[seq[i]]; out[i] = vs.find(x => x !== out[i - 1] && (i + 1 >= FI || x !== out[i + 1])) || out[i]; }
  return out.slice(0, N);
}

function writeOut(SG, res, gens) {
  const C = SG.Combos;
  // 表序：两个剧本的名单次序（世界剧本次序），手写与生成混排；文件头注明冻结规则
  const rows = [];
  for (const g of gens) if (res.has(g.name)) rows.push([g.name, res.get(g.name)]);
  for (const [n, v] of res) if (!gens.find(g => g.name === n)) rows.push([n, v]);
  const lines = rows.map(([n, v]) => `    ${JSON.stringify(n)}: ${JSON.stringify(v)},`);
  const js = `'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 第四版 · 招式谱数据（COMBAT-V4 §8.1、§10–§11；五式，格式 v${C.FORMAT}）—— 由 tools/gen-combos.js 生成，勿手改
   条目：姓名 → '招式谱（${C.N} 个 L/M/H，第 ${C.N} 个是终结技）|终结技名|${C.FI} 步变体 + 终结变体|来源 h 手写 / g 生成'
   冻结：一经发布，已有条目永不改动（存档、玩家的见识与肌肉记忆都依赖它）；新武将用 \`node tools/gen-combos.js append\` 追加；
   改动已有条目须登记在 tools/combo-migrations.json（tests/combos.js 对照 tests/refs/combo-data.v4.json）。
   ========================================================================== */
(function () {
  window.SG.ComboData = { version: ${C.FORMAT}, entries: {
${lines.join('\n')}
  } };
})();
`;
  fs.writeFileSync(OUT_JS, js);
  const ref = { version: C.FORMAT, n: res.size, entries: Object.fromEntries(rows) };
  fs.mkdirSync(path.dirname(OUT_REF), { recursive: true });
  fs.writeFileSync(OUT_REF, JSON.stringify(ref, null, 0) + '\n');
}

function readTable(file) {
  file = file || OUT_JS;
  if (!fs.existsSync(file)) return null;
  const sb = { window: { SG: {} } };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), sb);
  const d = sb.window.SG.ComboData;
  return { version: d.version | 0 || 1, map: new Map(Object.entries(d.entries)) };
}

function writeCs(file, res, version) {
  const esc = s => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const rows = [...res.entries()].map(([n, v]) => `            { "${esc(n)}", "${esc(v)}" },`);
  const cs = `// <auto-generated> tools/gen-combos.js --cs：由 js/combo-data.js 生成（COMBAT-V4 §16.4），勿手改 </auto-generated>
using System.Collections.Generic;
namespace Sanguo.Data {
    public static class ComboData {
        public const int Version = ${version};
        public static readonly Dictionary<string, string> Entries = new Dictionary<string, string> {
${rows.join('\n')}
        };
    }
}
`;
  fs.writeFileSync(file, cs);
}

// migrate5：手写表的 seq 换成五式（按手写表次序，同势力不撞串、（类型串 + 终结变体）两两不同），旧串留在 seqV1
function migrateHand(SG) {
  const C = SG.Combos, FI = C.FI;
  const doc = JSON.parse(fs.readFileSync(HAND_FILE, 'utf8'));
  if ((doc.version | 0) >= C.FORMAT) return { changed: 0, kept: doc.entries.filter(e => e.seqV1 && e.seq === e.seqV1.slice(0, FI) + e.seqV1.slice(-1)).length, n: doc.entries.length, already: true };
  const gens = roster(SG), byFac = {}, hk = new Set(), seen = new Set(), L = C.legalSet().length;
  let kept = 0;
  for (const e of doc.entries) {
    const g = gens.find(x => x.name === e.name), facs = g ? [...g.facs] : [];
    const avoid = new Set();
    for (const f of facs) for (const s of byFac[f] || []) avoid.add(s);
    for (const s of C.legalSet()) if (hk.has(s + '/' + e.finisherVariant)) avoid.add(s);
    // 名将（手写表按名气排序）的类型串尽量互不相同：前 46 条（= 合法串数）全不同，之后只要求（类型串 + 终结变体）不同
    if (seen.size < L) for (const s of seen) avoid.add(s);
    const v1 = e.seq, s5 = C.fromV1(v1, avoid);
    if (s5 === v1.slice(0, FI) + v1.slice(-1)) kept++;
    e.seqV1 = v1; e.seq = s5;
    hk.add(s5 + '/' + e.finisherVariant); seen.add(s5);
    for (const f of facs) (byFac[f] = byFac[f] || []).push(s5);
  }
  // 键序：name, seq, seqV1, … 其余照旧
  doc.entries = doc.entries.map(e => { const o = { name: e.name, seq: e.seq, seqV1: e.seqV1 }; for (const k in e) if (!(k in o)) o[k] = e[k]; return o; });
  doc.version = C.FORMAT;
  doc.note = 'COMBAT-V4 §11 hand-made strings, five steps (format v2): seq = 5 steps over L(轻)/M(中)/H(重); steps 1-4 chain, step 5 = the named finisher. ' +
    'seqV1 = the original eight-step string (v1); seq keeps its first four steps and finisher type where legal (tools/gen-combos.js migrate5, SG.Combos.fromV1). ' +
    'Constraints C0-C6 (js/combos.js); within a starting faction the type strings differ; the first 46 entries (by fame) have distinct type strings, all have seq + finisherVariant pairwise distinct.';
  fs.writeFileSync(HAND_FILE, JSON.stringify(doc, null, 1) + '\n');
  return { changed: doc.entries.length, kept, n: doc.entries.length };
}

function writeMigrationRecord(SG, stats) {
  const C = SG.Combos;
  const doc = fs.existsSync(MIGR) ? JSON.parse(fs.readFileSync(MIGR, 'utf8')) : {
    note: 'Changes to frozen combo entries (js/combo-data.js). tests/combos.js and `node tools/gen-combos.js check` compare the table with tests/refs/combo-data.v4.json; ' +
      'an entry may differ from the refs only if its name is listed under changes. Format breaks (all entries at once) are listed under formats and replace the refs.',
    formats: [], changes: [],
  };
  doc.formats = (doc.formats || []).filter(f => f.to !== C.FORMAT);
  doc.formats.push({
    id: 'five-steps', date: '2026-12-16', from: 1, to: C.FORMAT,
    reason: 'Player request: every general\'s combo is 5 presses instead of 8 — easier to remember. One-time break of the freeze; the refs were regenerated.',
    rules: [
      'steps 1-4 chain + step 5 the named finisher; legal strings C0-C6 in js/combos.js (46 strings)',
      'each general keeps the finisher name; the type string keeps the first four v1 steps and the v1 finisher type where legal and not already used in the same starting faction, else the nearest legal string (SG.Combos.fromV1: later steps change first, step 1 last)',
      'step/finisher animation variants kept where the step type is unchanged; the whole combo (types + variants) is unique (R1); finisher names stay globally unique (R4)',
      'saves: G.combos.known masks convert per step on load (steps 1-3 copied, any of old steps 4-7 -> step 4, old finisher -> step 5, 255 -> 31); mastery stars kept; G.combos.v = 2',
      'damage: full combo at equal war 76 with one heavy step = 24 HP (was 28 for eight steps)',
    ],
    entries: stats.n, keptPrefixAndFinisher: stats.kept, factionRelaxed: stats.relax,
    hand: stats.hand,
  });
  doc.changes = doc.changes || [];
  fs.writeFileSync(MIGR, JSON.stringify(doc, null, 1) + '\n');
}

function main() {
  let problems = 0;
  if (mode === 'migrate5') {
    const cur = readTable(fromIdx >= 0 ? path.resolve(args[fromIdx + 1]) : OUT_JS);
    if (!cur) { console.log('no table to migrate'); process.exitCode = 1; return; }
    if (cur.version >= 2) { console.log('the table is already format v' + cur.version + ' (five steps). To redo the migration pass --from <eight-step v1 combo-data.js> --force.'); process.exitCode = 1; return; }
    const now = readTable();
    if (fromIdx >= 0 && now && now.version >= 2 && !force) { console.log('js/combo-data.js is already v' + now.version + ': add --force to overwrite it from ' + args[fromIdx + 1]); process.exitCode = 1; return; }
    const SG = loadGame(false);
    const hand = migrateHand(SG);
    const out = assign(SG, null, cur.map);
    for (const p of out.problems) console.log('  PROBLEM: ' + p);
    writeOut(SG, out.res, out.gens);
    writeMigrationRecord(SG, { n: out.res.size, kept: out.kept, relax: out.relax, hand: { n: hand.n, keptPrefixAndFinisher: hand.kept } });
    console.log(`migrate5: ${out.res.size} entries → five steps; generated kept prefix+finisher ${out.kept}/${out.order}, hand kept ${hand.kept}/${hand.n}, faction relaxations ${out.relax}`);
    problems += out.problems.length;
  } else if (mode === 'build' || mode === 'append') {
    const cur = readTable();
    const existing = cur && cur.map;
    if (mode === 'build' && existing && !force) { console.log('js/combo-data.js exists: the table is frozen. Use `append` for new generals (or --force to rebuild from scratch).'); process.exitCode = 1; return; }
    if (mode === 'append' && cur && cur.version < 2) { console.log('js/combo-data.js is the eight-step v1 table: run `node tools/gen-combos.js migrate5` first.'); process.exitCode = 1; return; }
    const SG = loadGame(false);
    const out = assign(SG, mode === 'append' ? existing : null, null);
    for (const p of out.problems) console.log('  PROBLEM: ' + p);
    writeOut(SG, out.res, out.gens);
    const v = SG.Combos.capacity() - out.res.size;
    console.log(`${mode}: ${out.res.size} entries (${mode === 'append' && existing ? out.res.size - existing.size + ' new' : 'all new'}), generated ${out.order}, faction-rule relaxations ${out.relax}, spare combo identities ${v}`);
    problems += out.problems.length;
  }
  // check（build / append / migrate5 之后也跑一遍）
  {
    const SG = loadGame(true);
    const C = SG.Combos;
    if ((SG.ComboData && SG.ComboData.version) !== C.FORMAT) { problems++; console.log(`  PROBLEM: js/combo-data.js format v${SG.ComboData && SG.ComboData.version}, js/combos.js expects v${C.FORMAT}`); }
    const v = C.validate();
    for (const p of v.problems) console.log('  PROBLEM: ' + p);
    problems += v.problems.length;
    const gens = roster(SG);
    const missing = gens.filter(g => !C.has(g.name));
    if (missing.length) { problems += missing.length; console.log('  PROBLEM: generals without a string: ' + missing.map(g => g.name).join(' ')); }
    if (!(v.kStrRange[0] >= 0.90 && v.kStrRange[1] <= 1.20)) { problems++; console.log('  PROBLEM: kStr range ' + v.kStrRange.map(x => x.toFixed(3)).join('–')); }
    // 冻结：与 refs 对照
    if (fs.existsSync(OUT_REF)) {
      const refDoc = JSON.parse(fs.readFileSync(OUT_REF, 'utf8')), ref = refDoc.entries;
      if ((refDoc.version | 0) !== C.FORMAT) { problems++; console.log(`  PROBLEM: refs format v${refDoc.version}`); }
      const allowed = fs.existsSync(MIGR) ? (JSON.parse(fs.readFileSync(MIGR, 'utf8')).changes || []).map(c => c.name) : [];
      const cur = SG.ComboData.entries;
      for (const n in ref) {
        if (!(n in cur)) { problems++; console.log(`  PROBLEM: frozen entry removed: ${n}`); }
        else if (cur[n] !== ref[n] && allowed.indexOf(n) < 0) { problems++; console.log(`  PROBLEM: frozen entry changed without a migration: ${n} ${ref[n]} → ${cur[n]}`); }
      }
    } else { problems++; console.log('  PROBLEM: tests/refs/combo-data.v4.json missing'); }
    const fin = { L: 0, M: 0, H: 0 }; for (const e of C.all()) fin[e.seq[C.FI]]++;
    console.log(`check: ${v.n} entries, ${v.legal} legal strings (${v.seqsUsed} used, busiest by ${v.maxUse}), capacity ${v.capacity} whole combos (${v.spare} spare), kStr ${v.kStrRange.map(x => x.toFixed(3)).join('–')}, finishers L/M/H ${fin.L}/${fin.M}/${fin.H}, ${v.factions} starting factions${v.r2skip ? ' (' + v.r2skip + ' too large for R2)' : ''}; ${problems ? problems + ' problems' : 'OK'}`);
    if (csIdx >= 0 && args[csIdx + 1]) { writeCs(args[csIdx + 1], new Map(Object.entries(SG.ComboData.entries)), C.FORMAT); console.log('wrote ' + args[csIdx + 1]); }
  }
  process.exitCode = problems;
}
main();
