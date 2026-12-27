'use strict';
/* ==========================================================================
   tests/battle-rt.js — 即时会战与这一局之间的来往（js/battle-rt.js、js/skills4.js、js/rt-skills.js、js/model.js 的二十级）
   1 起始等级与经验表：与战场（design-v4/battle4/calling.js）同一把尺
   2 去信：人数、兵种、一名小兵代表多少人（至多十人一队）、我方技能、不带函数（能过 postMessage）
   3 回信：胜者归队三成半、败者一成半、溃散、军粮、经验、技能写回；攻下与守住两样都能接着 Conquest.apply
   4 四项技能：每个剧本的每个人都有四项不重的技能与图；地图上看到的与战场里打的是同一套；提升、上限、重修
   5 老存档（十级）读入后等级加倍、只换算一次
   用法：node tests/battle-rt.js        退出码 = 失败数
   ========================================================================== */
const fs = require('fs'), path = require('path'), vm = require('vm'); const { load, ROOT } = require('./v4-load.js');
let fails = 0, checks = 0; const ok = (c, m) => { checks++; if (!c) { fails++; console.log('  FAIL ' + m); } }, eq = (a, b, m) => ok(a === b, m + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')');
const SG = load({ v4: true }), ctx = SG.__ctx; Object.assign(ctx, { document: { baseURI: 'file:///game/' }, location: { search: '' }, URL, addEventListener() {}, removeEventListener() {} });
for (const f of ['battle-rt.js', 'rt-skills.js', 'skills4.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8'), ctx, { filename: f });
const { GameState, Conquest, Progress, Skills4, BattleRT, RTK } = SG, game = (key, seed, sc) => { SG.ScenarioData = SG.Scenarios[sc || 'classic']; SG.Random.seed(seed); return (SG.G = GameState.newGame(key, sc || 'classic')); };
// the battle itself, without a page: only what gives bodies and skills
const B = vm.createContext({ Math, console, performance }); vm.runInContext('globalThis.window = globalThis', B); for (const f of ['model', 'anim', 'looks', 'ground', 'sim', 'combat', 'siege', 'world', 'calling', 'skills', 'stance', 'wiles', 'evolve', 'fair', 'tally', 'relics', 'foe', 'field', 'lands', 'wits', 'clock', 'legion', 'challenge', 'real']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'design-v4/battle4', f + '.js'), 'utf8'), B, { filename: f });
const RT = B.RT;
(async () => {
  console.log('== 1 levels');
  for (let l = 1; l <= 20; l++) { eq(Progress.EXP[l], RT.LV.xp(l), 'level ' + l + ' costs the same in the game and in battle'); eq(Progress.EXP[l], RTK.LV.xp(l), 'and in rt-skills.js'); }
  ok(Skills4.on, 'four skills are on');
  console.log('== 2 the letter');
  let g = game('liubei', 5); const me = g.player, c = g.citiesOf(me)[0], t = c.links.map(i => g.cities[i]).find(q => q.owner !== me && g.officersIn(q).some(x => x.troops > 0)); ok(t, 'a neighbour to fight');
  for (const x of g.officersIn(c)) { x.troops = SG.maxTroops(x); } c.food = 9000; const s = Conquest.prepare(me, c, t, g.officersIn(c).slice(0, 5), 2000, 0), L = await BattleRT.letter(s, 0);
  ok(JSON.stringify(L).length > 200 && JSON.stringify(JSON.parse(JSON.stringify(L))) === JSON.stringify(L), 'plain data'); eq(L.gens.length, s.atk.length + s.def.filter(x => x.troops > 0).length, 'everybody with troops is in it'); ok(L.gens.every(q => Math.ceil(q.troops / L.men - 0.02) <= 10), 'at most ten men a troop'); ok(L.gens.every(q => ['spear', 'shield', 'bow', 'horse'].includes(q.troop) && q.k >= 0.5 && q.k <= 2.2 && q.a > 0.5 && q.a <= 1.6 && q.d > 0.5 && q.d <= 1.6), 'arms and strength in range'); ok(L.gens.filter(q => !q.side).every(q => q.r && q.r.some(Boolean)), 'our own bring their skills'); eq(L.gens.filter(q => q.lead).length, 2, 'one leader a side');
  {   // what a general wears, the office he holds and the friends beside him go along to the battle
    const f = BattleRT.might; ok(typeof f === 'function', 'might is there'); const p = s.atk[0], k0 = f(p, s.atk); ok(k0.k > 0 && k0.a > 0 && k0.d > 0, 'a strength of his own');
    const of = p.office, gear = p.gear, P0 = SG.Mods.P, tA = P0.titleAtk, gD = P0.gearDef, bA = P0.bondAtk; let seen = 0;
    P0.titleAtk = y => (y === p ? 0.1 : 0); const k1 = f(p, s.atk); P0.titleAtk = tA; ok(k1.a > 1 && k1.k >= k0.k, 'an office makes the troops hit harder');
    P0.gearDef = y => (y === p ? 0.3 : 0); const k2 = f(p, s.atk); P0.gearDef = gD; ok(k2.d > 1, 'armour protects');
    P0.bondAtk = (u, m) => { if (u.gen === p) seen = m.units.length; return 0; }; f(p, s.atk); P0.bondAtk = bA; eq(seen, s.atk.length, 'bonds see everybody who came along'); ok(p.office === of && p.gear === gear, 'nothing about him was changed');
  }
  console.log('== 3 the answer');
  for (const win of [0, 1]) {
    g = game('liubei', 5); const c1 = g.cities[c.id], t1 = g.cities[t.id]; for (const x of g.officersIn(c1)) x.troops = SG.maxTroops(x); c1.food = 9000; const q = Conquest.prepare(me, c1, t1, g.officersIn(c1).slice(0, 5), 2000, 0), P = await BattleRT.letter(q, 0), had = new Map(P.gens.map(x => [x.uid, x.troops])), lv = new Map(P.gens.map(x => [x.uid, g.generals[x.uid].level])), food = q.atkFood;
    BattleRT.settle(q, { over: 1, win, why: 'field', t: 200, gens: P.gens.map((x, i) => ({ uid: x.uid, troops: x.side === win ? Math.round(x.troops * 0.6) : 0, down: x.side === win ? 0 : 1, pay: 2000, r: x.side ? null : [2, 1, 1, 0], kills: 4, gens: i ? 0 : 1, duels: 0 })) });
    eq(q.attackerWon, win === 0, 'who won'); for (const x of P.gens) { const y = g.generals[x.uid], h = had.get(x.uid), want = x.side === win ? Math.round(h * 0.6) + Math.round((h - Math.round(h * 0.6)) * 0.35) : Math.round(h * 0.15); eq(y.troops, want < 40 ? 0 : want, 'men left of ' + x.zh); ok(y.level > lv.get(x.uid), 'level after 2000 experience'); }
    ok(q.def.every(x => win === 1 || q.routed.has(x.id)), 'the beaten are routed'); ok(q.atkFood < food && q.atkFood >= 0, 'food was eaten'); ok(q.atk.every(x => JSON.stringify(x.rk) === '[2,1,1,0]'), 'ranks kept'); eq(q.progress.length, P.gens.length, 'progress of everybody'); ok(Skills4.left(q.atk[0]) > 0, 'points to use after the level'); Conquest.apply(q); eq(t1.owner === me, win === 0, 'the city changes hands only after a victory');
  }
  console.log('== 4 the four skills');
  const odd = [], same = [], seen = new Set(); for (const sc of Object.keys(SG.Scenarios)) { const f0 = SG.Scenarios[sc].Factions[0].split('|')[0]; let q; try { q = game(f0, 3, sc); } catch (e) { ok(false, 'scenario ' + sc + ': ' + e.message); continue; } for (const x of q.generals) {
    const k = x.name + x.war + '|' + x.intel; if (seen.has(k)) continue; seen.add(k); const p = Skills4.of(x), names = p.s.map(a => a.n[1]); if (p.s.length !== 4 || new Set(names).size !== 4 || p.s.some(a => !a.n[0] || !a.t || !RTK.PICS.n.includes(a.pic))) odd.push(x.name + ': ' + names);
    const w = Skills4.who(x), id = w.key && (RT.SKILLS[w.key] || RT.HEROES[w.key]) ? w.key : RT.letters(seen.size); if (!RT.HEROES[id]) RT.HEROES[id] = undefined; RT.enlist(Object.assign({ id, en: 'x' }, w, { troop: 'spear', bow: w.troop })); if (JSON.stringify(RT.SKILLS[id].s.map(a => a.n)) !== JSON.stringify(p.s.map(a => a.n))) same.push(x.name + ': ' + names + ' / ' + RT.SKILLS[id].s.map(a => a.n[1]));
  } }
  eq(odd.length, 0, seen.size + ' people have four different skills with pictures; not: ' + odd.slice(0, 4).join(' · ')); eq(same.length, 0, 'the game and the battle agree; not: ' + same.slice(0, 4).join(' · ')); console.log('  ' + seen.size + ' people');
  g = game('liubei', 5); const x = g.generals.find(q => q.name === '关羽'), k0 = Skills4.page(x); eq(Skills4.left(x), 0, 'nothing to choose at the start'); eq(k0.r.reduce((a, b) => a + b, 0), x.level, 'one point a level'); Progress.gain(x, 700, 'field'); ok(Progress.toLearn(x) && Skills4.left(x) === 1, 'a new level gives a point'); const i = [0, 1, 2, 3].find(j => Skills4.can(x, j)); ok(Skills4.raise(x, i) && !Progress.toLearn(x) && !Skills4.raise(x, i), 'used once'); x.exp = Progress.EXP[20]; Progress.ensure(x); Skills4.anew(x); eq(Skills4.left(x), 20, 'learn anew'); Skills4.auto(x); eq(Skills4.page(x).r.join(), '5,5,5,5', 'everything at level 20'); ok(!Skills4.raise(x, 0), 'no sixth rank');
  const foe = g.generals.find(q => q.faction >= 0 && q.faction !== g.player); ok(Skills4.page(foe).r.some(Boolean) && !foe.rk && !Skills4.left(foe), 'others are advised, nothing is written down'); const arm = foe.arm, n0 = Skills4.of(foe).s.map(a => a.n[1]).join(); foe.arm = 'arc'; eq(Skills4.who(foe).troop === 'bow', SG.Arms.DEFS[SG.Arms.defaultOf(foe)].base === 'arc', 'other arms do not change what he was born for'); foe.arm = arm; eq(Skills4.of(foe).s.map(a => a.n[1]).join(), n0, 'the same skills');
  console.log('== 4b famous gear');
  {
    g = game('liubei', 5); const I = SG.Items, me = g.player, A = I.all().filter(i => i.ability && i.ability.rt); ok(A.length > 110, A.length + ' pieces have powers in real time');
    const KNOWN = new Set('act dmg charge first grow low siege gen crit melee armour ward fire home calm dodge spd rate power haste thorn splash guard sunder sap burn daze spark aura regen body fell rout start last captain'.split(' ')); ok(A.every(i => i.ability.rt.fx.every(f => KNOWN.has(f.t) && (f.t !== 'act' || RT.RDO[f.k] && f.cd > 0)) && i.ability.rt.say.length === 2), 'the battle knows every effect');
    const words = /计策|士气|格友军|格内|每日|日）|回合|机动力|反击|令牌/; const old = I.all().filter(i => i.ability).filter(i => i.ability.desc.split('；').some(q => !/单挑/.test(q) && words.test(q.replace(/价格|资格|格挡|格开|严格/g, '')))).map(i => i.id); eq(old.length, 0, 'no description speaks of the shelved battles in turns: ' + old.slice(0, 5));
    const strong = g.generals.filter(x => x.faction === me).sort((a, b) => b.war - a.war)[0], weak = g.generals.filter(x => x.faction === me && x.war < 85)[0], wear = (x, id) => SG.Gear.equip(x, I.make(me, id, 'made'), true); for (const x of [strong, weak]) for (const sl of ['mount', 'treasure']) if (x.gear) x.gear[sl] = null;
    wear(strong, 'chitu'); wear(weak, 'chitu'); const a = BattleRT.relics(strong).find(q => q.id === 'chitu'), b = BattleRT.relics(weak).find(q => q.id === 'chitu'); ok(a && a.n[1] === '赤兔' && a.fx.some(f => f.t === 'act') && a.say.length === 2, 'the letter tells what he carries'); if (strong.war >= 85) { ok(!a.half, 'he masters the horse'); ok(b && b.half && b.fx.find(f => f.t === 'spd').b * 2 === a.fx.find(f => f.t === 'spd').b, 'too wild for him: half of it'); }
    wear(strong, 'qingnang'); const c1 = g.citiesOf(me)[0], t1 = c1.links.map(i => g.cities[i]).find(q => q.owner !== me && g.officersIn(q).some(x => x.troops > 0)), one = weak; one.troops = 4000; one.city = c1.id; c1.food = 9000; const back = had => { one.troops = 4000; const q = Conquest.prepare(me, c1, t1, [one], 2000, 0); BattleRT.settle(q, { over: 1, win: 0, why: 'field', t: 100, gens: [{ uid: one.id, troops: 1000, down: 0, pay: 0, r: null, kills: 0, gens: 0, duels: 0 }].concat(q.def.map(x => ({ uid: x.id, troops: 0, down: 1, pay: 0, r: null, kills: 0, gens: 0, duels: 0 }))) }); return one.troops; };
    const n0 = back(); g = game('liubei', 5); const w2 = g.generals.find(x => x.name === one.name); w2.gear.treasure = null; ok(n0 > 1850, 'the winner takes care of his wounded: ' + n0 + ' ' + one.name);
    const d0 = SG.Gear.battle.heal(w2); SG.Gear.equip(w2, I.make(g.player, 'qingnang', 'made'), true); ok(SG.Gear.battle.heal(w2) > d0, 'the book of healing heals more');
  }
  console.log('== 4c health and the stats on gear');
  {
    g = game('liubei', 5); const I = SG.Items, S4 = Skills4, by = n => g.generals.find(x => x.name === n), V = g.generals.map(x => S4.vital(x)); ok(V.every(v => Number.isInteger(v) && v >= 1 && v <= 100), 'everybody has health from 1 to 100');
    const mid = V.reduce((a, b) => a + b, 0) / V.length, sd = Math.sqrt(V.reduce((a, b) => a + (b - mid) ** 2, 0) / V.length); ok(sd > 10, 'people differ: ' + mid.toFixed(0) + ' ± ' + sd.toFixed(0)); ok(S4.vital(by('张飞')) > 90 && S4.vital(by('关羽')) > 90, 'the famous fighters are tough');
    const sage = by('诸葛亮'); if (sage) ok(S4.vital(sage) < 50, 'the sage is not'); ok(S4.vital(by('关羽')) === S4.vital(by('关羽')), 'always the same');
    const x = by('关羽'), h0 = S4.health(x, true), l0 = x.level; for (const s of I.SLOTS) if (x.gear) x.gear[s] = null; eq(S4.health(x), h0, 'bare: only his own'); const wear = id => SG.Gear.equip(x, I.make(g.player, id, 'made'), true), all = I.all();
    // every stat on gear is known to the table of the battle or of peace, and one more tier is always more strength
    const SH = SG.RTK.SHEET, odd = new Set(); for (const it of all) for (const k in it.stats) if (!SH.ALL[k]) odd.add(k); eq([...odd].join(), '', 'no stat without a meaning');
    const T = SH.TIER, best = {}, low = {}; for (const it of all) { const v = I.strength(it), k = it.slot + it.rarity; best[k] = Math.max(best[k] || 0, v); low[k] = Math.min(low[k] || 1e9, v); } let bad = ''; for (const s of I.SLOTS) for (let t = 1; t < T.length; t++) if (low[s + T[t]] <= best[s + T[t - 1]]) bad += s + ' ' + T[t] + ' '; eq(bad, '', 'no piece of a lower tier is as strong as one of a higher tier');
    const pick = (slot, r) => all.filter(i => i.slot === slot && i.rarity === r).sort((a, b) => I.strength(a) - I.strength(b))[0]; let last = 1; for (const r of ['common', 'uncommon', 'rare', 'epic']) { for (const s of ['weapon', 'armour', 'helmet', 'mount']) { const it = pick(s, r); if (it) wear(it.id); } const w = SG.Gear.worth(x); ok(w > last + 0.02, `a ${r} set is felt: ×${w.toFixed(2)} after ×${last.toFixed(2)}`); last = w; }
    ok(S4.health(x) > h0 * 1.08, 'armour gives health: ' + h0 + ' → ' + S4.health(x)); eq(x.level, l0, 'level untouched');
    const c1 = g.citiesOf(g.player).find(c => g.officersIn(c).includes(x)) || g.citiesOf(g.player)[0]; x.city = c1.id; x.troops = 4000; c1.food = 9000; const t1 = c1.links.map(i => g.cities[i]).find(q => q.owner !== g.player && q.owner >= 0) || g.cities[c1.links[0]], L = await BattleRT.letter(Conquest.prepare(g.player, c1, t1, [x], 2000, 0), 0), q = L.gens.find(p => p.uid === x.id); ok(q && q.st && Object.keys(q.st).length > 3, 'the letter carries what he wears: ' + JSON.stringify(q && q.st).slice(0, 90)); ok(q && 'kit' in q, 'and a place for the picture of the best piece');
  }
  console.log('== 5 saves of ten levels');
  g = game('cao', 8); const d = JSON.parse(JSON.stringify(g)); eq(d.lv20, 1, 'mark in the save'); delete d.lv20; const E = Progress.EXP10; [[1, 0], [3, 0.5], [7, 0], [10, 0]].forEach(([l, f], n) => { d.generals[n].exp = Math.round(E[l] + (l < 10 ? f * (E[l + 1] - E[l]) : 0)); d.generals[n].level = l; }); const o = GameState.fromJSON(JSON.stringify(d)); eq([1, 2, 3].map(n => o.generals[n].level).join(), '7,14,20', 'levels doubled'); ok(o.generals[0].level >= 2, 'nobody below his start'); const o2 = GameState.fromJSON(JSON.stringify(o)); eq(JSON.stringify(o2), JSON.stringify(o), 'only once');
  console.log(checks + ' checks\n' + (fails ? 'FAILURES: ' + fails : 'ALL OK')); process.exitCode = fails;
})().catch(e => { console.log('  FAIL (threw) ' + (e.stack || e)); process.exitCode = 1; });
