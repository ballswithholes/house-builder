'use strict';
/* ==========================================================================
   tests/combos.js — 招式谱数据与 SG.Combos（COMBAT-V4 §10.6、§12）（Node，无依赖，< 2 秒）
   五式（数据格式 v2，2026-12 由八式改来，tools/combo-migrations.json）：第 1–4 步连段 + 第 5 步有名字的终结技
   (1) 两个剧本的全部武将（原有 499 名，新增的由 gen-combos.js append 补上）都有招式谱；C0–C6、R1–R4；kStr ∈ [0.90, 1.20]；65 条手写（来源、终结技名与变体）；容量；表载入 < 5 ms
   (2) 冻结：与 tests/refs/combo-data.v4.json 对照（改动须登记在 tools/combo-migrations.json）；格式 v2
   (3) SG.Combos.of 确定；兜底（表外武将）整套身份不与表里任何一条相同、本次运行内确定、与同势力类型串不同
   (4) 伤害归一化：js/combos.js 的 BASE / FIN / SCALE / 步数与 js/duel-game.js 一致；全中 24 HP 的设计值
   (5) 字形与键位预设；见识（本势力恒全知、markSeen / markAll、describe 的「？」）；熟练星；存档迁移（G.combos，八式见识 → 五式）
   用法：node tests/combos.js        退出码 = 失败数
   ========================================================================== */
const path = require('path'), fs = require('fs'), vm = require('vm');
global.window = global;
const JS = path.join(__dirname, '..', 'js');
const load = f => vm.runInThisContext(fs.readFileSync(path.join(JS, f), 'utf8'), { filename: f });
for (const f of ['core.js', 'data.js', 'world-data.js', 'people-data.js', 'model.js', 'battle-model.js', 'specials-data.js', 'specials.js', 'tactics-data.js']) load(f);
const t0 = process.hrtime.bigint();
load('combo-data.js');
const tLoad = Number(process.hrtime.bigint() - t0) / 1e6;
load('combos.js');
load('migrate-v4.js');
load('duel-game.js');
const SG = global.SG, C = SG.Combos, D = SG.DuelGame;

let fails = 0, checks = 0;
function ok(cond, msg) { checks++; if (!cond) { fails++; console.log('  FAIL: ' + msg); } }
function section(name, fn) { console.log('== ' + name); try { fn(); } catch (e) { fails++; console.log('  FAILED: ' + (e.stack || e)); } }

section('(1) table: coverage, legality, distinctness, kStr', () => {
  const names = new Set();
  for (const sc of ['classic', 'world']) for (const l of SG.Scenarios[sc].Generals) names.add(l.split('|')[0]);
  if (SG.People) for (const x of SG.People.list) names.add(x.name);   // 后起之秀（开局之后才出仕）也各有一套
  const missing = [...names].filter(n => !C.has(n));
  // 名册只增不减（原有 499 人）；武将新增后先跑 node tools/gen-combos.js append，这里才会过（缺谁就报谁）
  ok(names.size >= 499 && missing.length === 0, `all ${names.size} generals of both scenarios have a string (missing ${missing.length}: ${missing.slice(0, 5).join(' ')}${missing.length ? ' — run node tools/gen-combos.js append' : ''})`);
  ok(C.all().length === names.size, `the table has exactly one entry per general (${C.all().length} entries, ${names.size} generals)`);
  const v = C.validate();
  for (const p of v.problems.slice(0, 10)) console.log('  ' + p);
  ok(v.ok, `C0–C6 and R1–R4 hold (${v.problems.length} problems)`);
  ok(C.N === 5 && C.FI === 4 && C.FULL === 31 && C.legalSet().every(q => q.length === 5), 'five steps: four chain steps + the named finisher');
  // 容量：类型串 46 种，整套身份（类型 + 每步动作变体 + 终结变体）20032 种——append 不再受八式时代「790 串」的上限
  ok(v.legal === 46 && v.capacity === 20032 && v.spare === v.capacity - v.n, `46 legal strings, capacity 20032 whole combos, ${v.spare} spare (got ${v.legal}, ${v.capacity})`);
  ok(v.kStrRange[0] >= 0.90 && v.kStrRange[1] <= 1.20, `kStr in [0.90, 1.20] (got ${v.kStrRange.map(x => x.toFixed(3)).join('–')})`);
  ok(v.r2 === 0 && v.factions >= 70, `R2: officers of a starting faction never share a type string (${v.factions} factions, ${v.r2skip} too large to check)`);
  ok(v.seqsUsed === 46 && v.maxUse <= 40, `strings spread over all 46 (busiest used by ${v.maxUse})`);
  // 手写 65 条：五式串、终结技名与变体；旧八式串留在 seqV1，名将（前 46 条）类型串互不相同
  const hdoc = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'design-v4', 'combat', 'hand-combos.json'), 'utf8')), hand = hdoc.entries;
  const handOk = hand.filter(h => { const e = C.of(h.name); return e && e.src === 'hand' && e.seq === h.seq && e.finisher.name === h.finisher && e.finisher.variant === h.finisherVariant; });
  ok(hand.length === 65 && handOk.length === 65 && hdoc.version === 2, `65 hand-made strings with their finisher names and variants (${handOk.length}/${hand.length})`);
  ok(hand.every(h => /^[LMH]{8}$/.test(h.seqV1 || '')) && new Set(hand.slice(0, 46).map(h => h.seq)).size === 46, 'hand file keeps the eight-step seqV1; the 46 most famous have distinct strings');
  const all = C.all();
  ok(all.filter(e => e.src === 'gen').length === all.length - 65, `everyone but the 65 hand-made is generated (${all.filter(e => e.src === 'gen').length} of ${all.length})`);
  console.log(`  ${all.length} entries; examples: 吕布 ${C.glyphText(C.of('吕布').seq)} ${C.of('吕布').finisher.name}, 关羽 ${C.glyphText(C.of('关羽').seq)} ${C.of('关羽').finisher.name}; table load ${tLoad.toFixed(2)} ms`);
  ok(C.of('吕布').seq === 'MLHMH' && C.of('关羽').seq === 'MMLHH' && C.of('张飞').seq === 'LLMHH' && C.of('关平').seq.slice(0, 3) === 'MML', 'spec strings: 吕布 MLHMH, 关羽 MMLHH, 张飞 LLMHH (their v1 openings + finisher type), 关平 inherits MML');
  ok(tLoad < 5, `table loads in < 5 ms (${tLoad.toFixed(2)} ms)`);
  const fin = { L: 0, M: 0, H: 0 }; for (const e of all) fin[e.seq[C.FI]]++;
  console.log(`  finisher types L/M/H ${fin.L}/${fin.M}/${fin.H}`);
  ok(fin.L >= all.length * 0.15 && fin.M >= all.length * 0.15 && fin.H >= all.length * 0.15, 'every finisher type is common (≥ 15% each)');
});

section('(2) frozen against tests/refs/combo-data.v4.json', () => {
  const ref = JSON.parse(fs.readFileSync(path.join(__dirname, 'refs', 'combo-data.v4.json'), 'utf8')).entries;
  const mf = path.join(__dirname, '..', 'tools', 'combo-migrations.json');
  const allowed = fs.existsSync(mf) ? (JSON.parse(fs.readFileSync(mf, 'utf8')).changes || []).map(c => c.name) : [];
  const cur = SG.ComboData.entries;
  const changed = Object.keys(ref).filter(n => cur[n] !== ref[n] && allowed.indexOf(n) < 0);
  ok(changed.length === 0, `no frozen entry changed or removed without a migration (${changed.slice(0, 5).join(' ')})`);
  ok(Object.keys(cur).length >= Object.keys(ref).length, 'entries are only ever appended');
  const refDoc = JSON.parse(fs.readFileSync(path.join(__dirname, 'refs', 'combo-data.v4.json'), 'utf8'));
  const mig = fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf, 'utf8')) : {};
  ok(SG.ComboData.version === C.FORMAT && refDoc.version === C.FORMAT && C.FORMAT === 2, 'table and refs are format v2 (five steps)');
  ok((mig.formats || []).some(f => f.from === 1 && f.to === 2 && f.id === 'five-steps'), 'the eight → five step break is recorded in tools/combo-migrations.json');
});

section('(3) of(): deterministic; runtime fallback', () => {
  ok(C.of('张飞') === C.of({ name: '张飞', war: 1 }) && C.of('张飞').seq === 'LLMHH', 'table entries are cached and independent of the passed stats');
  const keyOf = e => C.key(e.seq, e.steps.map(x => x.variant).concat([e.finisher.variant]));
  const table = new Set(Object.values(SG.ComboData.entries).map(v => { const p = v.split('|'); return C.key(p[0], p[2].split(',')); }));
  const finNames = new Set(Object.values(SG.ComboData.entries).map(v => v.split('|')[1]));
  const mods = [{ name: '模组甲', war: 88, intel: 40, pol: 30 }, { name: '模组乙', war: 55, intel: 80, pol: 70 }, { name: '模组丙', war: 70, intel: 60, pol: 50 }];
  const a = mods.map(g => C.of(g));
  ok(a.every(e => e && e.src === 'fallback' && !C.legal(e.seq) && e.seq.length === 5 && !table.has(keyOf(e))), 'fallbacks are legal five-step combos and never a whole combo of the table');
  ok(new Set(a.map(keyOf)).size === 3 && a.every(e => !finNames.has(e.finisher.name)), 'fallbacks are distinct and their finisher names unique');
  ok(C.of(mods[1]) === a[1], 'a fallback is stable within the session');
  C._reset();
  const b = mods.map(g => C.of(g));
  ok(b.every((e, i) => e.seq === a[i].seq && e.finisher.name === a[i].finisher.name), 'fallbacks are deterministic per session (same query order → same strings)');
  // 同势力（运行时 gen.faction）海明 ≥ 2
  SG.ScenarioData = SG.Scenarios.classic; SG.Random.seed(3);
  const G = SG.G = SG.GameState.newGame('cao');
  C._reset();
  const shu = G.generals.find(g => g.name === '刘备').faction;
  const modGen = { name: '模组丁', war: 77, intel: 60, pol: 60, faction: shu };
  const e = C.of(modGen), mates = G.generals.filter(g => g.faction === shu).map(g => C.of(g).seq);
  ok(mates.length > 3 && mates.every(s => s !== e.seq), `a fallback's type string differs from its faction's officers (${mates.length} officers)`);
  C._reset();
});

section('(4) damage normalisation agrees with the duel frame data', () => {
  const ST = D.STEP, MV = D.MOVES;
  ok(!!ST && !!MV && !!MV.L && !!MV.M, 'DuelGame exports STEP and the standalone L / M moves');
  if (!ST) return;
  ok(ST.L.dmg === C.BASE.L && ST.M.dmg === C.BASE.M && ST.H.dmg === C.BASE.H && ST.FL.dmg === C.FIN.L && ST.FM.dmg === C.FIN.M && ST.FH.dmg === C.FIN.H, 'BASE / FIN equal the string step damage of §7.2');
  ok(MV.L.dmg === C.BASE.L && MV.M.dmg === C.BASE.M, 'step 1 (neutral L / M) has the same base damage');
  const sc = D.COMBO && D.COMBO.SCALE;
  ok(!!sc && sc.join() === C.SCALE.join() && D.COMBO.FIN_FLOOR === C.FIN_FLOOR && D.COMBO.SPECIAL_FLOOR === C.SPECIAL_FLOOR, 'scaling curve and floors match');
  ok(D.NSTEP === C.N && D.FIN_I === C.FI, 'duel and combo data agree on five steps');
  // 全中 5 击（同武力 76、无随机）：连段里 0 / 1 个重步（C1 / C2 / C5 使连段里至多一个重步）→ 23.04 / 24.0
  const full = seq => { let d = 0; for (let i = 0; i < C.N; i++) { const b = i < C.FI ? C.BASE[seq[i]] : C.FIN[seq[C.FI]]; d += D.damage(b * C.kStr(seq), 76, 76) * (i < C.FI ? C.SCALE[i] : Math.max(C.FIN_FLOOR, C.SCALE[C.FI])); } return d; };
  for (const [s, want] of [['LMLMH', 23.04], ['LMHMH', 24.0], ['MMLHL', 24.0]]) {
    if (C.legal(s)) { ok(false, 'test string illegal ' + s); continue; }
    ok(Math.abs(full(s) - want) < 0.05, `full string ${s} at equal war 76 deals ${full(s).toFixed(2)} HP (want ${want})`);
  }
});

section('(5) glyphs, knowledge, describe, mastery, save', () => {
  const g = C.glyphs('MMLHH', 'v4');
  ok(g.map(x => x.glyph).join('') === '◆◆●▲▲' && g.map(x => x.key).join('') === 'KKJLL', 'v4 glyphs and keys (J 轻 K 中 L 重)');
  ok(C.glyphs('MMLHH', 'v3').map(x => x.key).join('') === 'LLJKK', 'v3 habit preset: K heavy, L medium');
  ok(C.glyphText('MMLHH') === '◆ ◆ ● ▲ · ▲', 'glyph text with the finisher after ·');
  SG.ScenarioData = SG.Scenarios.classic; SG.Random.seed(5);
  const G = SG.G = SG.GameState.newGame('cao');
  ok(G.combos === undefined, 'a new game has no G.combos until something is seen (lazy state: a fresh save carries no v4 key, INTEGRATION §1.2)');
  const me = G.generals.find(x => x.name === '曹操'), foe = G.generals.find(x => x.name === '吕布');
  ok(C.known(G, '曹操') === 31, 'own-faction generals are fully known (31 = five steps)');
  ok(C.known(G, '吕布') === 0, 'other generals start unknown');
  C.markSeen(G, '曹操', 3);
  ok(!(G.combos && G.combos.known && '曹操' in G.combos.known), 'markSeen does not store own-faction generals (§16.3 本势力武将不存)');
  C.markSeen(G, '吕布', 0); C.markSeen(G, '吕布', 2);
  ok(C.known(G, '吕布') === 5, 'markSeen sets step bits');
  const d = C.describe(foe, G.player, G);
  ok(d.glyphs.join('') === '◆？▲？？' && d.finisher.name === '？' && d.hint, `describe hides unseen steps as ？ (${d.glyphs.join('')})`);
  const dm = C.describe(me, G.player, G);
  console.log(`  describe 曹操: ${dm.glyphs.join(' ')} ${dm.finisher.name}, ≈ ${dm.totals.dmgPct}% of HP vs equal war, ${dm.totals.time ? dm.totals.time.toFixed(2) + ' s base' : '-'}; steps ${dm.steps.map(s => s.dmgPct + '%' + (s.tags[0] || '')).join(' ')}`);
  ok(dm.totals.allKnown && dm.steps.length === 5 && dm.totals.dmgPct >= 20 && dm.totals.dmgPct <= 40 && dm.totals.time >= 0.8 && dm.totals.time <= 1.3, 'own describe: five steps, totals ~30% and string time 0.8–1.3 s');
  C.markAll(G, '吕布');
  ok(C.known(G, '吕布') === 31, 'markAll (capture / recruit) makes a string fully known');
  for (let i = 0; i < 4; i++) C.addMastery(G, '曹操', { complete: true, allOnBeat: true });
  ok(C.mastery(G, '曹操').s === 1, '★ after a completed string');
  C.addMastery(G, '曹操', { complete: true, allOnBeat: true });
  ok(C.mastery(G, '曹操').s === 2, '★★ after 5 on-beat completions');
  C.addMastery(G, '曹操', { complete: true, vsKanpa: true });
  ok(C.mastery(G, '曹操').s === 3, '★★★ after completing against 看破');
  // 旧档迁移：没有 G.combos 的存档读入后补齐（空的见识）
  const old = { generals: [] };
  if (SG.MigrateV4) SG.MigrateV4.run(old, 3);
  ok(!old.combos && C.known(old, '关羽') === 0, 'a migrated v3 save has empty combo knowledge (missing = 0)');
  ok(SG.GameState.saveKeys().indexOf('combos') >= 0, 'G.combos is a save key');
  // 八式时代（G.combos 没有 v）的 v4 存档：见识按步换算到五式（1–3 照搬；旧 4–7 任一 → 4；旧终结 8 → 5；全知 255 → 31），熟练照留
  const v1 = { generals: [], combos: { known: { 吕布: 0b10000101, 关羽: 255, 张飞: 0b00110000, 赵云: 0b00000010, 马超: 0 }, mastery: { 吕布: { s: 2, done: 7, onBeat: 5, beatPract: 0 } } } };
  const mk = () => JSON.parse(JSON.stringify(v1));
  const g1 = mk();
  ok(C.known(g1, '吕布') === 0b10101 && C.known(g1, '关羽') === 31, 'known() reads an un-migrated eight-step mask correctly');
  const done = SG.MigrateV4 ? SG.MigrateV4.load(g1, mk()) : [];
  ok(done.indexOf('combat') >= 0 || (g1.combos && g1.combos.v === 2), `SG.MigrateV4.load runs the combo hook (${done.join(' ')})`);
  const k1 = g1.combos.known;
  ok(g1.combos.v === 2 && k1.吕布 === 0b10101 && k1.关羽 === 31 && k1.张飞 === 0b01000 && k1.赵云 === 0b00010 && !('马超' in k1), `eight-step knowledge → five steps (${JSON.stringify(k1)})`);
  ok(g1.combos.mastery.吕布.s === 2 && C.mastery(g1, '吕布').s === 2, 'mastery stars survive the migration');
  const d1 = C.describe(foe, -1, g1);
  ok(d1.glyphs.length === 5 && d1.finisher.known && d1.glyphs[1] === '？', `describe after migration: ${d1.glyphs.join('')} ${d1.finisher.name}`);
  SG.MigrateV4.load(g1, g1); ok(g1.combos.known.吕布 === 0b10101, 'the migration runs once (v = 2 saves are left alone)');
  C.markSeen(g1, '马超', 4); ok(C.known(g1, '马超') === 16 && g1.combos.v === 2, 'new knowledge is five-bit');
  // §12.2：玩家俘获 / 登用 / 劝诱的武将全知——规则层事件（SG.Events，js/registry.js）上的钩子
  if (!SG.Events) load('registry.js');
  C.hookEvents();
  const pf = G.player, other = G.generals.filter(x => x.faction >= 0 && x.faction !== pf);
  const [c1, c2, c3, c4] = [other[0], other[1], other[2], other[3]];
  SG.Events.emit('captive.taken', { attacker: pf, defender: c1.faction }, c1);
  ok(C.known(G, c1.name) === C.FULL, 'a general the player captures becomes fully known (captive.taken)');
  SG.Events.emit('captive.taken', { attacker: c2.faction, defender: pf }, c2);
  ok(C.known(G, c2.name) === C.FULL, 'captured while defending also counts');
  const third = G.factions.findIndex((f, i) => i !== pf && i !== c3.faction && f && !f.dead);
  SG.Events.emit('captive.taken', { attacker: third, defender: c3.faction }, c3);
  ok(C.known(G, c3.name) === 0, 'captives taken by an AI faction teach the player nothing');
  SG.Events.emit('command', 'hire', { ok: true, f: pf, target: c4.id });
  ok(C.known(G, c4.name) === C.FULL, 'a general the player recruits (hire / persuade) becomes fully known');
  const c5 = other[4];
  SG.Events.emit('command', 'hire', { ok: false, f: pf, target: c5.id });
  SG.Events.emit('command', 'hire', { ok: true, f: c5.faction, target: c5.id });
  ok(C.known(G, c5.name) === 0, 'failed or AI recruits do not reveal a string');
});

console.log(`${checks} checks`);
console.log(fails === 0 ? 'ALL OK' : 'FAILURES: ' + fails);
process.exitCode = fails;
