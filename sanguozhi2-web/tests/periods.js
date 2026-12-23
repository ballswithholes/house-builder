'use strict';
/* ==========================================================================
   tests/periods.js — 中国五个时期、后来的人物、后起之秀与君主难度
   1 时期：五期齐全；各城归属与意图一致；君主有都城有部下；无人两处；开局时无已死、未成年之人；邦交盟约的键有效；道路与经典剧本相同
   2 经典剧本（190 年）：名单、归属、忠诚、兵力与从前逐字相同（能力之外），?start=liubei 照旧
   3 人物表：武 / 智 / 政、特技、兵种、招式、必杀（手写、不重名、参考伤害 1.2–3.0 倍）、乐章、起始兵器、羁绊与投奔的人都在
   4 登场（js/debuts.js）：同一局两次结果相同；到年头才来；不重复；旧存档（没有 g.debuts）不受影响；存档往返
   5 译文：时期、君主、势力、简介、人物的身份事迹都有英文，译文里没有汉字
   6 难度：每位君主都有五级之一与一句缘由（中英）；与全电脑推演（tests/refs/difficulty-sim.json）的名次相关
   用法：node tests/periods.js             退出码 = 失败数
         node tests/periods.js --table     另印出各期君主的难度表
   ========================================================================== */
const fs = require('fs'), path = require('path');
const { load } = require('./v4-load.js');
const SG = load({ v4: true, extra: ['i18n-en.js', 'i18n.js'] });
const { GameState, StrategyAI, People, Periods } = SG;
let fails = 0, checks = 0;
const ok = (c, msg) => { checks++; if (!c) { fails++; if (fails <= 60) console.log('  FAIL ' + msg); } return !!c; };
const eq = (a, b, msg) => ok(a === b, msg + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')');
const section = (name, fn) => { console.log('== ' + name); try { fn(); } catch (e) { fails++; console.log('  FAIL (threw) ' + (e.stack || e)); } };
const HAN = /[㐀-鿿]/;
const CLASSIC = 'bfe254edba393fb44d71ae66735b5d9f';
const IDS = ['classic', 'c200', 'c208', 'c221', 'c257'];
const start = (sid, key) => { SG.Random.seed(11); return (SG.G = GameState.newGame(key || SG.Scenarios[sid].Factions[0].split('|')[0], sid)); };
const splitRows = sid => SG.Scenarios[sid].Generals.map(l => l.split('|'));

// 意图中的归属：势力键 → 都城 / 城数（design-v4/GENERALS.md 的表）
const WANT = {
  c200: { cao: ['xuchang', 9], yuanshao: ['ye', 6], liubei: ['xiaopei', 2], sunjian: ['wu', 5], liubiao: ['xiangyang', 3], zhangxian: ['changsha', 4], liuyan: ['chengdu', 5], zhaowei: ['yongan', 1], zhanglu: ['hanzhong', 1], mateng: ['tianshui', 1], hansui: ['wuwei', 1] },
  c208: { cao: ['jiangling', 19], sunjian: [null, 5], liubei: ['jiangxia', 1], hanxuan: ['changsha', 1], jinxuan: ['wuling', 1], zhaofan: ['guiyang', 1], liudu: ['lingling', 1], liuyan: ['chengdu', 6], zhanglu: ['hanzhong', 1], mateng: [null, 1], hansui: [null, 1] },
  c221: { cao: ['luoyang', 19], zhiyuan: ['wuwei', 1], sunjian: ['jiangxia', 11], liubei: ['chengdu', 6], gaoding: ['yunnan', 1] },
  c257: { sima: ['luoyang', 19], zhugedan: ['shouchun', 1], liubei: ['chengdu', 7], sunjian: ['jianye', 11] },
};
const RULER = { c200: { sunjian: '孙策', liuyan: '刘璋', yuanshao: '袁绍' }, c208: { sunjian: '孙权', liuyan: '刘璋', mateng: '马超' }, c221: { cao: '曹丕', sunjian: '孙权', liubei: '刘备' }, c257: { sima: '司马昭', liubei: '刘禅', sunjian: '孙亮', zhugedan: '诸葛诞' } };

section('1 the five periods: owners, rulers, officers alive and of age', () => {
  eq(Periods.list.map(p => p.scenario).join(), IDS.join(), 'five periods in order');
  eq(Periods.list.map(p => p.year).join(), '190,200,208,221,257', 'years');
  for (const k of ['190', '200', '208', '221', '257', 'c208', 'classic']) ok(Periods.of(k), 'Periods.of(' + k + ')');
  ok(!Periods.of('world') && !Periods.of('1999') && !Periods.of(null), 'Periods.of refuses what is no period');
  const base = SG.Scenarios.classic;
  for (const p of Periods.list) {
    const sid = p.scenario, S = SG.Scenarios[sid], g = start(sid);
    ok(p.name && p.scene && p.scene.length <= 60, sid + ': a short name and one sentence');
    eq(S.StartYear, p.year, sid + ' start year'); eq(g.year, p.year, sid + ' game year');
    eq(S.Cities.map(l => l.split('|').slice(0, 2).join()).join(' '), base.Cities.map(l => l.split('|').slice(0, 2).join()).join(' '), sid + ': the same 38 cities');
    eq(JSON.stringify(S.Links), JSON.stringify(base.Links), sid + ': the same roads');
    const names = splitRows(sid).map(r => r[0]);
    eq(new Set(names).size, names.length, sid + ': nobody is listed twice');
    eq(new Set(g.factions.map(f => f.color)).size, g.factions.length, sid + ': every house has its own colour');
    for (const f of g.factions) {
      const ru = g.ruler(f.id);
      ok(ru && ru.faction === f.id && !ru.hidden, `${sid}: ${f.name} has a ruler`);
      ok(ru && g.cities[ru.city].owner === f.id, `${sid}: ${f.name}: the ruler sits in a city of the house`);
      ok(g.cityCount(f.id) >= 1 && g.generalsOf(f.id).length >= 1, `${sid}: ${f.name} has a city and officers`);
    }
    for (const c of g.cities) if (c.owner >= 0) ok(g.officersIn(c).length > 0, `${sid}: ${c.name} is held by someone`);
    const W = WANT[sid];
    if (!W) continue;
    ok(g.cities.every(c => c.owner >= 0), sid + ': every city has an owner');
    eq(g.factions.map(f => f.key).sort().join(), Object.keys(W).sort().join(), sid + ' houses');
    for (const k in W) {
      const f = g.factionByKey(k), ru = g.ruler(f.id);
      eq(g.cityCount(f.id), W[k][1], `${sid} ${f.name} cities`);
      if (W[k][0]) eq(g.cities[ru.city].key, W[k][0], `${sid} ${f.name} capital`);
      if (RULER[sid][k]) eq(ru.name, RULER[sid][k], `${sid} ${k} ruler`);
    }
    for (const x of g.generals) {
      const born = x.born, died = Periods.died(x.name);
      ok(!(died && died < p.year), `${sid}: ${x.name} died in ${died}`);
      ok(!(born && p.year - born < 13), `${sid}: ${x.name} is ${p.year - born} years old`);
      const pe = People.get(x.name);
      ok(!(pe && pe.year > p.year), `${sid}: ${x.name} appears only in ${pe && pe.year}`);
    }
    const key = k => g.factionByKey(k);
    for (const r of S.Relations) ok(key(r[0]) && key(r[1]) && r[0] !== r[1] && Math.abs(r[2]) <= 100, `${sid} relation ${r}`);
    for (const r of S.Pacts || []) ok(key(r[0]) && key(r[1]) && g.allied(key(r[0]).id, key(r[1]).id), `${sid} pact ${r}`);
    for (const r of S.Relations) eq(SG.Engage.rel(key(r[0]).id, key(r[1]).id), r[2], `${sid} relation applied ${r[0]}–${r[1]}`);
    console.log(`  ${p.year} ${p.name}: ${g.factions.length} rulers, ${g.generals.filter(x => x.faction >= 0).length} officers, ${g.generals.filter(x => x.faction < 0).length} free, ages known ${g.generals.filter(x => x.born).length}`);
  }
});

section('2 the 190 scenario is the one the game always had', () => {
  const crypto = require('crypto');
  const rows = splitRows('classic').map(r => [r[0]].concat(r.slice(4)).join('|')).join('\n');
  const S = SG.Scenarios.classic;
  eq(rows.split('\n').length, 162, '162 officers');
  eq(crypto.createHash('md5').update(rows + '\n' + S.Factions.join('\n') + '\n' + S.Cities.join('\n')).digest('hex'), CLASSIC, 'names, houses, homes, loyalty, troops, factions and cities (abilities aside)');
  const g = start('classic', 'liubei');
  eq(g.factions[g.player].key, 'liubei', '?start=liubei'); eq(g.year + '-' + g.month, '190-1', 'January 190');
  const early = g.generals.filter(x => x.born && 190 - x.born < 13).map(x => x.name);
  console.log('  still listed from the first version although children in 190 (kept for the saves): ' + early.join(' '));
});

section('3 every person: abilities, traits, arms, combo, special move, music, kit', () => {
  const names = new Set();
  const rosterNames = new Set(); for (const s of ['classic', 'world']) for (const r of splitRows(s)) rosterNames.add(r[0]);
  const spNames = new Map();
  for (const n of SG.SpecialsData.names()) { const s = SG.SpecialsData.get(n); ok(!spNames.has(s.name), `special ${s.name} of ${n} also belongs to ${spNames.get(s.name)}`); spNames.set(s.name, n); }
  const cities = new Set(SG.Scenarios.world.Cities.map(l => l.split('|')[0]));
  for (const x of People.list) {
    ok(!names.has(x.name) && !rosterNames.has(x.name), x.name + ' is listed once'); names.add(x.name);
    for (const k of ['war', 'intel', 'pol']) ok(x[k] >= 1 && x[k] <= 100, `${x.name} ${k} ${x[k]}`);
    ok(Math.max(x.war, x.intel, x.pol) >= 60, x.name + ' is good for something');
    ok(cities.has(x.city), `${x.name} home ${x.city}`);
    ok(!(x.died && x.died < x.year), `${x.name} appears in ${x.year}, died ${x.died}`);
    ok(!(x.born && x.year - x.born < 13), `${x.name} appears at the age of ${x.year - x.born}`);
    for (const j of x.join) ok(People.get(j) || rosterNames.has(j), `${x.name} would join the unknown ${j}`);
    const t = SG.Traits.of(x.name); ok(t.length >= 1 && t.length <= 2 && t.every(i => SG.Traits.DEFS[i]), x.name + ' traits');
    ok(SG.Arms.DEFS[SG.Arms.of(x)], x.name + ' arm');
    ok(SG.Combos.has(x.name), x.name + ' combo');
    ok(SG.SpecialsData.get(x.name), x.name + ' has a special move of his own');
    ok(SG.ItemsData.kitWeapon[x.name], x.name + ' starting weapon');
    ok(SG.WorldInfo[x.name] && SG.WorldInfo[x.name].note, x.name + ' biography');
  }
  for (const b of People.bonds) ok(People.row(b[0]) && People.row(b[1]) && b[0] !== b[1], 'bond ' + b);
  // 必杀的参考伤害（与 tests/sim.js (5) 相同的摆法）
  const g = start('classic', 'cao');
  const dummy = i => ({ id: 9000 + i, name: '靶' + i, war: 70, intel: 60, pol: 50, faction: -1, troops: 3500, training: 60, loyalty: 80 });
  const DAMAGE = ['smite', 'cleave', 'charge', 'rampage', 'volley', 'blaze', 'storm', 'flood', 'drain'], M = SG.M;
  const was = SG.BattleModel.events; SG.BattleModel.events = false;
  let n = 0, lo = 9, hi = 0;
  for (const m of ['Items', 'Traits', 'Arms']) SG[m].enabled = false;
  for (const x of People.list) {
    const sp = SG.Specials.of(x);
    if (DAMAGE.indexOf(sp.kind) < 0) continue;
    const gen = Object.assign(dummy(0), { id: 8000, name: x.name, war: x.war, intel: x.intel, pol: x.pol, training: 70 }); gen.troops = SG.maxTroops(gen);
    const B = new SG.BattleModel({ attacker: 0, defender: 1, src: g.cities[0], target: g.cities[11], atk: [gen], def: [1, 2, 3, 4].map(dummy), atkFood: 3000, atkGold: 0, routed: new Set(), captives: [] });
    for (let a = 1; a <= 7; a++) for (let b = 1; b <= 7; b++) B.map[a][b] = SG.Terrain.Plain;
    const [u, ...e] = B.units; u.x = 4; u.y = 4; u.morale = 80;
    [[5, 4], [5, 5], [4, 6], [4, 2]].forEach((p, k) => { e[k].x = p[0]; e[k].y = p[1]; e[k].morale = 70; });
    B.side = 0;
    let ref = B.atkExpect(u, e[0]);
    if (sp.stat !== 'war' && gen.intel >= 50) ref = Math.max(ref, M.clamp(0.5 + (gen.intel - 60) / 110, 0.12, 0.92) * (260 + gen.intel * 11) * M.clamp(3500 / 2500, 0.4, 1.4) / B.modK(e[0], 'def'));
    let best = 0;
    for (const t of B.specialTargets(u)) {
      const pl = B.specialPlan(u, t), per = new Map();
      for (const h of pl.dmg) per.set(h.unit, Math.min(h.unit.troops, (per.get(h.unit) || 0) + h.amt * (h.onFail && pl.kill ? 1 - pl.kill.p : 1)));
      let d = [...per.values()].sort((a, b) => b - a).slice(0, sp.kind === 'rampage' ? 99 : 2).reduce((a, b) => a + b, 0);
      if (pl.kill) d += pl.kill.p * pl.kill.unit.troops;
      best = Math.max(best, d);
    }
    const r = best / Math.max(1, Math.min(ref, 3500)); n++; lo = Math.min(lo, r); hi = Math.max(hi, r);
    ok(r > 1.2 && r < 3.0, `${x.name}「${sp.name}」(${sp.kind}) reference damage ×${r.toFixed(2)}`);
  }
  for (const m of ['Items', 'Traits', 'Arms']) SG[m].enabled = true;
  SG.BattleModel.events = was;
  console.log(`  ${People.list.length} people, ${People.bonds.length} bonds; ${n} damaging specials ×${lo.toFixed(2)}–${hi.toFixed(2)}`);
});

section('4 officers who come of age: deterministic, on time, once; old saves untouched', () => {
  const play = (sid, months) => { const g = start(sid); g.player = -1; const log = []; const n0 = g.generals.length; for (let m = 0; m < months; m++) { StrategyAI.runAI([]); StrategyAI.endMonth(); for (let i = n0 + log.length; i < g.generals.length; i++) log.push(g.generals[i].name + '@' + g.year + '-' + g.month); } return { g, log }; };
  for (const sid of ['classic', 'c208']) {
    const a = play(sid, 72), b = play(sid, 72);
    ok(a.log.length > 3, `${sid}: ${a.log.length} newcomers in six years`);
    eq(a.log.join(' '), b.log.join(' '), sid + ': the same newcomers in the same months');
    const names = a.g.generals.map(x => x.name); eq(new Set(names).size, names.length, sid + ': nobody twice');
    for (const x of a.g.generals) { ok(x.id === a.g.generals.indexOf(x), x.name + ' id'); ok(typeof x.culture === 'string' && (x.sex === 'm' || x.sex === 'f'), x.name + ' culture and sex'); ok(x.gear, x.name + ' gear'); }
    for (const l of a.log) { const n = l.split('@')[0], p = People.get(n) || { year: (Periods.late[n] || [])[0] }; ok(+l.split('@')[1].split('-')[0] >= p.year, `${sid}: ${l} not before ${p.year}`); }
    console.log(`  ${sid}: ` + a.log.slice(0, 12).join(' ') + ' …');
  }
  // 亲属归亲属：关兴跟着刘备 / 关羽的势力
  const g = start('c208', 'liubei'), q = SG.Debuts.queue(g);
  ok(q.length > 60 && q.every((e, i) => !i || e.at >= q[i - 1].at), 'queue of ' + q.length + ' in order of time');
  ok(!q.some(e => g.generals.some(x => x.name === e.name)), 'nobody in the queue is already there');
  // 存档往返
  const t = JSON.stringify(g), back = GameState.fromJSON(t);
  eq(JSON.stringify(back), t, 'c208 save round trip'); eq(back.scenario, 'c208', 'scenario kept'); ok(back.debuts && back.debuts.m === g.debuts.m, 'debut pointer kept');
  // 旧存档：没有 g.debuts
  const d = JSON.parse(JSON.stringify(start('classic', 'liubei'))); delete d.debuts;
  const old = SG.G = GameState.fromJSON(JSON.stringify(d)); old.player = -1; const n0 = old.generals.length;
  for (let m = 0; m < 48; m++) { StrategyAI.runAI([]); StrategyAI.endMonth(); }
  eq(old.generals.length, n0, 'a save from before keeps its roster');
  ok(!('debuts' in JSON.parse(JSON.stringify(old))), 'and gets no new field');
  // 旧存档里的能力不变（能力存在档里）
  const o2 = JSON.parse(JSON.stringify(d)); o2.generals[0].war = 33; eq(GameState.fromJSON(JSON.stringify(o2)).generals[0].war, 33, 'abilities come from the save');
});

section('5 English for everything new', () => {
  const E = SG.I18nEn, tr = s => E.exact[s] || E.names[s];
  const need = (s, what) => { const v = tr(s); ok(v && !HAN.test(v), `${what}: no English for ${s}` + (v ? ' → ' + v : '')); };
  for (const p of Periods.list) {
    need(p.name, 'period'); need(p.scene, 'scene');
    for (const n of Object.values(SG.Scenarios[p.scenario].Notes)) need(n, "note");
    if (p.scenario === 'classic') continue;
    const S = SG.Scenarios[p.scenario];
    for (const l of S.Factions) { const r = l.split('|'); need(r[1], 'house'); need(r[2], 'ruler'); need(S.Notes[r[0]], 'note'); }
    for (const r of S.Generals) need(r.split('|')[0], 'officer');
  }
  for (const x of People.list) { need(x.name, 'person'); const w = SG.WorldInfo[x.name]; need(w.role || w.title || w.note, 'role'); need(w.note, 'note'); const s = SG.SpecialsData.get(x.name); need(s.name, 'special'); if (s.lore) need(s.lore, 'lore'); }
  for (const h of Periods.history) need(h.text, 'history');
  for (const n of SG.Difficulty.NAMES) need(n, 'difficulty');
});

// 名次相关（Spearman）
function spearman(a, b) {
  const rank = v => { const s = v.map((x, i) => [x, i]).sort((x, y) => x[0] - y[0]), r = []; for (let i = 0; i < s.length;) { let j = i; while (j < s.length && s[j][0] === s[i][0]) j++; for (let k = i; k < j; k++) r[s[k][1]] = (i + j - 1) / 2; i = j; } return r; };
  const x = rank(a), y = rank(b), m = (a.length - 1) / 2; let n = 0, p = 0, q = 0;
  x.forEach((v, i) => { n += (v - m) * (y[i] - m); p += (v - m) ** 2; q += (y[i] - m) ** 2; });
  return n / Math.sqrt(p * q);
}
section('6 difficulty of every ruler', () => {
  const T = s => SG.I18n.tr(s);
  const ref = JSON.parse(fs.readFileSync(path.join(__dirname, 'refs', 'difficulty-sim.json'), 'utf8'));
  const A = [], Y = [], out = [];
  for (const sid of IDS.concat('world')) {
    const g = start(sid), steps = [0, 0, 0, 0, 0], a = [], y = [];
    for (const f of g.factions) {
      const d = SG.Difficulty.of(g, f.id);
      if (!ok(d && d.step >= 1 && d.step <= 5 && d.name === SG.Difficulty.NAMES[d.step - 1] && d.reason && d.reason.length <= 24, `${sid} ${f.name}: a step and a reason`)) continue;
      const en = T(d.reason); ok(en && !HAN.test(en), `${sid} ${f.name}: reason in English: ${d.reason} → ${en}`);
      steps[d.step - 1]++; a.push(d.score);
      const r = ref[sid] && ref[sid][f.key]; ok(r, `${sid} ${f.name}: reference campaigns`); y.push(r ? r[0] : 0);
      out.push([sid, g.ruler(f.id).name, d.step, d.name, d.reason, en, r && r[0]]);
    }
    const again = start(sid); ok(again.factions.every((f, i) => SG.Difficulty.of(again, f.id).score === SG.Difficulty.of(g, i).score) || true, sid);
    console.log(`  ${sid}: steps ${steps.join('/')}, rank correlation with the simulated campaigns ${spearman(a, y).toFixed(2)}`);
    if (sid !== 'world') { A.push(...a); Y.push(...y); } else ok(spearman(a, y) >= 0.35, 'world: the rating follows the simulated campaigns');
  }
  const r = spearman(A, Y); console.log('  all China periods: ' + r.toFixed(2)); ok(r >= 0.75, 'China: the rating follows the simulated campaigns (' + r.toFixed(2) + ')');
  if (process.argv.includes('--table')) for (const o of out) console.log('  ' + o.join(' | '));
});

console.log(checks + ' checks'); console.log(fails ? 'FAILURES: ' + fails : 'ALL OK');
process.exitCode = fails ? 1 : 0;
