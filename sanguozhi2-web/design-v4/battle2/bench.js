'use strict';
/* ==========================================================================
   node design-v4/battle2/bench.js            everything (one process, about 8 minutes)
   node design-v4/battle2/bench.js 1 5        only tests 1 and 5
   node design-v4/battle2/bench.js --tune     prints new TUNE / ROLE_TUNE tables for kits.js;  --tune-arms  the same for troop types
   Tests: 1 switching  2 length and rhythm  3 turns against real time  4 kits and roles  5 troops and formations
          6 levels, numbers and better play  7 real officers of the game  8 quick resolve  9 cost  10 growth pace  11 orders
   A line starts with ok, or with MISS when the measured value lies outside its target. A MISS is reported, not hidden.
   ========================================================================== */
const path = require('path');
const B = require('./core.js');
const { C, KITS, ROLES, ARMS, FORMS, SEC } = B;
const args = process.argv.slice(2), sdAt = args.indexOf('--seed'), SD = sdAt >= 0 ? +args[sdAt + 1] || 0 : 0;      // --seed N: other battles for test 4 (kits were tuned; only unseen battles are a fair check)
const only = args.filter((a, i) => /^\d+$/.test(a) && args[i - 1] !== '--seed').map(Number), want = n => !only.length || only.indexOf(n) >= 0;
const t00 = Date.now(); let misses = 0;
const say = (...a) => console.log(...a), pc = (v, d) => (v * 100).toFixed(d || 0) + ' %';
function check(ok, text) { if (!ok) misses++; say((ok ? 'ok   ' : 'MISS ') + text); }
function RNG(seed) { let r = seed >>> 0; return () => { r = (r + 0x6D2B79F5) >>> 0; let t = Math.imul(r ^ (r >>> 15), r | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const q = (a, p) => { const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(b.length * p))]; }, mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);

// ------------------------------------------------------------------ officers for the tests --
const KEYS = Object.keys(KITS), ROLE = Object.keys(ROLES);
const capOf = (war, int, pol) => 1900 + 17 * war + 13 * Math.max(war, int, pol);                      // proposed troop limit (PLAN.md): like today's 1000 + 40 x war for great warriors, fairer for scholars
const kit = (k, lv, o) => { const K = KITS[k], s = K.st; return Object.assign({ key: k, name: K.n, war: s[0], int: s[1], pol: s[2], lv: lv || 6, troops: capOf(s[0], s[1], s[2]), training: 70, arm: K.arm }, o); };
const RST = { van: [86, 55, 45], cha: [90, 45, 35], gua: [84, 55, 50], mar: [84, 60, 50], rai: [84, 62, 45], str: [42, 88, 76], com: [78, 80, 70], ste: [45, 78, 86] };
const plain = k => { const s = RST[KITS[k].role]; return kit(k, 6, { war: s[0], int: s[1], pol: s[2], troops: capOf(s[0], s[1], s[2]) }); };      // the kit with the average stats of its role: compares kits, not people
const RARM = { van: 'cav', cha: 'inf', gua: 'inf', mar: 'arc', rai: 'cav', str: 'arc', com: 'inf', ste: 'inf' };
const SIGS = { van: ['charge', 'rampage'], cha: ['smite', 'cleave', 'rampage'], gua: ['fortify', 'roar'], mar: ['volley'], rai: ['charge', 'assassinate', 'haste'], str: ['blaze', 'storm', 'scheme', 'flood', 'poison'], com: ['command', 'rally', 'drain'], ste: ['heal', 'rally', 'fortify'] };
const TRS = { van: ['神速', '突击'], cha: ['勇猛', '斗将'], gua: ['铁壁', '不屈'], mar: ['勇猛', '练兵'], rai: ['山战', '神速'], str: ['鬼谋', '火攻', '诡计'], com: ['统率', '威名', '鼓舞'], ste: ['仁政', '屯田', '商才'] };
function generic(role, r, o) { const s = RST[role], j = () => Math.round((r() - 0.5) * 8); const w = s[0] + j(), i = s[1] + j(), p = s[2] + j(); return Object.assign({ name: role + ((r() * 1e6) | 0), role, war: w, int: i, pol: p, lv: 6, troops: capOf(w, i, p), training: 70, arm: RARM[role], sig: SIGS[role][(r() * SIGS[role].length) | 0], traits: [TRS[role][(r() * TRS[role].length) | 0]] }, o); }
const pickN = (list, n, r) => { const a = list.slice(), out = []; while (out.length < n) out.push(a.splice((r() * a.length) | 0, 1)[0]); return out; };
const fight = (kind, seed, a, b, da, db, extra) => B.run(B.create(Object.assign({ kind, seed, armies: [{ units: a, diff: da || 'normal' }, { units: b, diff: db || 'normal' }] }, extra)));
// the same pairing from both sides, so that the side never matters; returns wins of a (0..2)
const both = (kind, seed, a, b, da, db) => (fight(kind, seed, a, b, da, db).over.win === 0 ? 1 : 0) + (fight(kind, seed, b, a, db, da).over.win === 1 ? 1 : 0);

// ================================================================== 1 switching ==
function test1() {
  say('\n== 1. One simulation, two clocks: does switching change anything? ==');
  let battles = 0, switches = 0, loads = 0, ticks = 0, bad = 0, jump = 0, maxStep = 0, replayBad = 0;
  for (let i = 0; i < 60; i++) {
    const r = RNG(1000 + i), kind = ['skirmish', 'field', 'siege'][i % 3], n = kind === 'skirmish' ? 3 : 5, k = pickN(KEYS, n * 2, r);
    const mk = () => B.create({ kind, seed: i, weather: i % 5 === 0 ? 'rain' : '', armies: [{ units: k.slice(0, n).map(x => kit(x, 7)), ctrl: 'player' }, { units: k.slice(n).map(x => kit(x, 7)) }] });
    // (a) pure real time; a stand-in player gives orders every 0.9 s; the log records them
    const A = new B.Session(mk(), { mode: 'rt' }), hashes = [];
    while (!A.S.over) { if (A.S.tick % 9 === 0) for (const o of B.aiThink(A.S, 0, 'normal')) A.order(o); A.tick(); hashes.push(B.hash(A.S)); }
    // (b) the same orders at the same ticks, but the view is switched at random moments and the state is saved and loaded as text
    const Z = new B.Session(mk(), { mode: 'turn' }), log = A.log.slice(); let j = 0;
    while (!Z.S.over) {
      if (r() < 0.05) { const h = B.hash(Z.S), before = Z.S.units.map(u => [u.x, u.y, u.T, u.mor, u.fx, u.fy, u.cd.join()]); Z.switchTo(Z.mode === 'turn' ? 'rt' : 'turn'); switches++; if (B.hash(Z.S) !== h || JSON.stringify(before) !== JSON.stringify(Z.S.units.map(u => [u.x, u.y, u.T, u.mor, u.fx, u.fy, u.cd.join()]))) jump++; }
      if (r() < 0.02) { Z.S = JSON.parse(JSON.stringify(Z.S)); loads++; }
      if (Z.paused) Z.endTurn();                                          // the turn player presses "Go"
      if (j < log.length && log[j][0] === Z.S.tick) for (const o of log[j++][1]) Z.order(o);
      const old = Z.S.units.map(u => [u.x, u.y, u.on]); Z.tick(); ticks++;
      Z.S.units.forEach((u, m) => { if (u.on && old[m][2]) { const d = Math.sqrt((u.x - old[m][0]) ** 2 + (u.y - old[m][1]) ** 2); if (d > maxStep) maxStep = d; } });
      if (B.hash(Z.S) !== hashes[Z.S.tick - 1]) { bad++; break; }
    }
    // (c) replay: start state + log
    const R = mk(); let m = 0; while (!R.over) { const o = m < A.log.length && A.log[m][0] === R.tick ? A.log[m++][1] : null; B.step(R, o); }
    if (B.hash(R) !== hashes[hashes.length - 1]) replayBad++;
    battles++;
  }
  check(bad === 0, `${battles} battles, ${switches} switches between turns and real time, ${loads} saves and loads: state identical after each of ${ticks} ticks (differences: ${bad})`);
  check(jump === 0, `at the moment of a switch no place, troops, morale, facing or cooldown changes (${jump} jumps)`);
  check(replayBad === 0, 'start state + list of orders replays to the same end (needed for replays and bug reports)');
  // a paused turn must not run by itself; frame() must not depend on the frame rate
  const s0 = () => new B.Session(B.create({ kind: 'field', seed: 5, armies: [{ units: ['guanyu', 'zhangfei', 'zhugeliang'].map(x => kit(x)) }, { units: ['caocao', 'dianwei', 'simayi'].map(x => kit(x)) }] }), { mode: 'rt' });
  const f60 = s0(), f17 = s0(); for (let i = 0; i < 1800; i++) f60.frame(1000 / 60); for (let i = 0; i < 510; i++) f17.frame(1000 / 17);
  const d = Math.abs(f60.S.tick - f17.S.tick); while (f17.S.tick < f60.S.tick) f17.tick(); while (f60.S.tick < f17.S.tick) f60.tick();
  check(d <= 1 && B.hash(f60.S) === B.hash(f17.S), `30 s drawn at 60 and at 17 pictures per second give the same battle (tick difference ${d})`);
  const p = s0(); p.switchTo('turn'); for (let i = 0; i < 300; i++) p.frame(16); check(p.S.tick === 0, 'in turns nothing moves while the player thinks');
  say(`     largest move of a unit in one tick: ${maxStep.toFixed(2)} tiles (charges, pushes; walking is at most 0.15)`);
}

// ================================================================== 2 length, rhythm ==
const LEN = { skirmish: [60, 120], field: [80, 170], siege: [90, 260] };
function test2() {
  say('\n== 2. Length and rhythm (computer against computer, random teams of hand-made kits) ==');
  for (const [kind, n, M] of [['skirmish', 2, 150], ['skirmish', 3, 150], ['field', 5, 200], ['siege', 5, 200]]) {
    const L = [], first = [], decided = [], gaps = [], ev = {}; let swaps = 0, back = 0, wonBack = 0, tEnd = 0, w0 = 0, close = 0, sweep = 0;
    for (let i = 0; i < M; i++) {
      const r = RNG(500 + i), k = pickN(KEYS, n * 2, r), S = B.create({ kind, seed: i, armies: [{ units: k.slice(0, n).map(x => kit(x)) }, { units: k.slice(n).map(x => kit(x)) }] });
      let f = 0, lead = -1, last = 0, ch = 0, lastEv = 0, mid = null; const hist = [];
      while (!S.over) {
        for (const e of B.step(S)) { ev[e.e] = (ev[e.e] || 0) + 1; if (e.e === 'rout' && !f) f = S.tick; if (['ultstart', 'rout', 'rally', 'point', 'gate', 'camp', 'decisive', 'over', 'break'].indexOf(e.e) >= 0) { gaps.push((S.tick - lastEv) / SEC); lastEv = S.tick; } }
        const d = S.side[0].res - S.side[1].res; if (Math.abs(d) > 4) { const l = d > 0 ? 0 : 1; if (l !== lead) { if (lead >= 0) ch++; lead = l; last = S.tick; } }
        hist.push(d);
      }
      const h = hist[hist.length >> 1]; if (Math.abs(h) > 12) { back++; if ((h > 0 ? 1 : 0) === S.over.win) wonBack++; }
      const w = S.over.win; if (S.side[w].res < 35) close++; if (S.side[w].res > 75) sweep++;
      L.push(S.tick / SEC); first.push(f / SEC); swaps += ch; decided.push(last / S.tick); if (S.over.why === 'time') tEnd++; if (w === 0) w0++;
    }
    const T = LEN[kind], a = (k) => ((ev[k] || 0) / M).toFixed(1);
    say(`-- ${kind} ${n} against ${n} (${M} battles)`);
    check(q(L, 0.1) >= T[0] * 0.8 && q(L, 0.9) <= T[1], `length: half of them last ${q(L, 0.25).toFixed(0)} to ${q(L, 0.75).toFixed(0)} s, 10 % / 90 % marks ${q(L, 0.1).toFixed(0)} / ${q(L, 0.9).toFixed(0)} s (target ${T[0]} to ${T[1]} s); ended by the clock ${pc(tEnd / M)}`);
    check(q(gaps, 0.9) <= 12, `something big happens every ${mean(gaps).toFixed(1)} s on average, 90 % of the pauses are shorter than ${q(gaps, 0.9).toFixed(0)} s; first rout after ${q(first, 0.5).toFixed(0)} s`);
    say(`     per battle: ultimates ${a('ultstart')}, interrupted ${a('break')}, routs ${a('rout')}, rallies ${a('rally')}, points ${a('point')}${kind === 'siege' ? ', gates broken ' + a('gate') + ', camps burned ' + a('camp') : ''}, decisive hour ${a('decisive')}`);
    say(`     the lead changes ${(swaps / M).toFixed(1)} times; the last change of the lead comes after ${pc(q(decided, 0.5))} of the battle (median); behind at half time and still won: ${pc(wonBack / (back || 1))}; close ends ${pc(close / M)}, walk-overs ${pc(sweep / M)}`);
    if (kind === 'siege') { check(w0 / M > 0.25 && w0 / M < 0.5, `equal armies: the attacker takes the city in ${pc(w0 / M)} (target 25 to 50 %)`); let w = 0; for (let i = 0; i < 120; i++) { const r = RNG(900 + i), k = pickN(KEYS, 10, r); if (fight('siege', i, k.slice(0, 5).map(x => kit(x, 6, { troops: kit(x).troops * 1.4 })), k.slice(5).map(x => kit(x))).over.win === 0) w++; } check(w / 120 > 0.6, `with 1.4 times the troops: ${pc(w / 120)} (target above 60 %)`); }
  }
  let l = 0; for (let i = 0; i < 400; i++) { const r = RNG(i + 40000), a = pickN(KEYS, 3, r).map(x => kit(x)); if (fight('skirmish', i, a, a).over.win === 0) l++; }
  check(Math.abs(l / 400 - 0.5) < 0.06, `fairness: with two identical armies the left side wins ${pc(l / 400)} of 400 battles (standard error 2.5 points)`);
}

// ================================================================== 3 turns against real time ==
// a stand-in player of the same skill gives orders in real time (every 0.9 s) or only when the turn stops
function playAs(mode, S, turn, auto) {
  const P = new B.Session(S, { mode }), keep = C.TURN; C.TURN = turn || keep; let stops = 0;
  for (const u of S.units) if (u.side === 0) u.auto = auto;
  while (!S.over) {
    if (mode === 'rt') { if (S.tick % 9 === 0) for (const o of B.aiThink(S, 0, 'normal')) P.order(o); }
    else if (mode === 'turn' && P.paused) {
      stops++; for (const o of B.aiThink(S, 0, 'normal')) P.order(o);
      if (auto) for (const u of S.units) if (u.side === 0 && u.on && u.ult >= 100 - turn / SEC * 1.6 && u.ult < 100) {      // the ultimate will be ready during this turn: say now on whom
        const a = B.abil(u, 3); let t = u; if (a.foe || a.near) { t = u.ord.t === 'attack' ? S.units[u.ord.tgt] : null; if (!t || !t.on) for (const e of S.units) if (e.on && e.side === 1 && (!t || !t.on || B.dist(e, u) < B.dist(t, u))) t = e; }
        if (t && t.on) P.order({ u: u.id, t: 'arm', tgt: t.id });
      }
      P.endTurn();
    }
    else if (mode === 'ults') { if (S.tick % 9 === 0) for (const o of B.aiThink(S, 0, 'normal')) if (o.t === 'cast' && o.slot === 3) P.order(o); }
    P.tick();
  }
  C.TURN = keep; return { win: S.over.win === 0 ? 1 : 0, stops, sec: S.tick / SEC };
}
function test3() {
  say('\n== 3. Is one way of playing stronger than the other? (same player skill, same battles, same computer opponent) ==');
  const M = 300, mk = (i, kind) => { const r = RNG(7000 + i), n = kind === 'skirmish' ? 3 : 5, k = pickN(KEYS, n * 2, r); return B.create({ kind, seed: i, armies: [{ units: k.slice(0, n).map(x => kit(x)), ctrl: 'player' }, { units: k.slice(n).map(x => kit(x)) }] }); };
  const row = (name, mode, turn, auto) => { let w = 0, st = 0, se = 0; for (let i = 0; i < M; i++) { const p = playAs(mode, mk(i, i % 2 ? 'field' : 'skirmish'), turn, auto); w += p.win; st += p.stops; se += p.sec; } say(`     ${name.padEnd(52)} wins ${pc(w / M).padStart(5)}   stops per battle ${(st / M).toFixed(1).padStart(5)}   battle time ${(se / M).toFixed(0)} s`); return w / M; };
  say('   without own initiative (every reflex by hand):');
  const rt0 = row('real time, an order every 0.9 s', 'rt', 0, 0), tn0 = row(`turns of ${C.TURN / SEC} s`, 'turn', C.TURN, 0);
  say('   with own initiative of the officers (the rule proposed, on by default):');
  const rt = row('real time, an order every 0.9 s', 'rt', 0, 1), res = {};
  for (const t of [50, 60, 80, 100, 120]) res[t] = row(`turns of ${t / SEC} s`, 'turn', t, 1);
  const no = row('no orders at all, no ultimates', 'none', 0, 1), ul = row('only the ultimates by hand', 'ults', 0, 1);
  const tn = res[C.TURN]; say(`     without own initiative the gap would be ${((rt0 - tn0) * 100).toFixed(0)} points: this is why the rule exists`);
  check(Math.abs(tn - rt) < 0.08, `turns of ${C.TURN / SEC} s ${pc(tn)}, real time ${pc(rt)} (target: less than 8 points apart; one standard error is about 3)`);
  check(Math.min(tn, rt) - no > 0.12, `playing matters in both modes: without any order the same army wins only ${pc(no)}`);
  void ul;
}

// ================================================================== 4 kits and roles ==
function kitTable(M, n, kind, mk, sd) {
  mk = mk || plain; sd = sd || 0;
  const w = {}, g = {}; for (const k of KEYS) w[k] = g[k] = 0;
  for (let i = 0; i < M; i++) { const r = RNG(31 * i + 11 + sd), k = pickN(KEYS, n * 2, r), a = k.slice(0, n), b = k.slice(n), x = both(kind, i + sd, a.map(z => mk(z)), b.map(z => mk(z))); for (const z of a) { w[z] += x; g[z] += 2; } for (const z of b) { w[z] += 2 - x; g[z] += 2; } }
  return KEYS.map(k => ({ k, w: w[k] / g[k], g: g[k] })).sort((a, b) => b.w - a.w);
}
function roleTable(M, n, kind, sd) {
  sd = sd || 0;
  const w = {}, g = {}; for (const k of ROLE) w[k] = g[k] = 0;
  for (let i = 0; i < M; i++) { const r = RNG(77 * i + 5 + sd), a = Array.from({ length: n }, () => ROLE[(r() * 8) | 0]), b = Array.from({ length: n }, () => ROLE[(r() * 8) | 0]), x = both(kind, i + sd, a.map(z => generic(z, r)), b.map(z => generic(z, r))); for (const z of a) { w[z] += x; g[z] += 2; } for (const z of b) { w[z] += 2 - x; g[z] += 2; } }
  return ROLE.map(k => ({ k, w: w[k] / g[k], g: g[k] })).sort((a, b) => b.w - a.w);
}
function test4() {
  say('\n== 4. Balance of kits and roles (each pairing is played from both sides) ==');
  const K3 = kitTable(2200, 3, 'skirmish', null, SD), K5 = kitTable(900, 5, 'field', null, SD), k5 = {}, se = g => (50 / Math.sqrt(g / 2)).toFixed(1); for (const x of K5) k5[x.k] = x.w;
  say('     kits compared with equal stats: share of battles won by teams with this kit: 3 against 3 | 5 against 5   (about ' + K3[0].g + ' and ' + K5[0].g + ' battles each, played in pairs; standard error at most ' + se(K3[0].g) + ' and ' + se(K5[0].g) + ' points)');
  for (let i = 0; i < K3.length; i += 4) say('     ' + K3.slice(i, i + 4).map(x => (KITS[x.k].n.slice(0, 17) + ' ' + ROLES[KITS[x.k].role].n.slice(0, 4)).padEnd(23) + pc(x.w).padStart(5) + '|' + pc(k5[x.k]).padStart(5)).join('  '));
  check(K3[0].w <= 0.56 && K3[K3.length - 1].w >= 0.44, `3 against 3: best ${KITS[K3[0].k].n} ${pc(K3[0].w, 1)}, weakest ${KITS[K3[K3.length - 1].k].n} ${pc(K3[K3.length - 1].w, 1)} (target 44 to 56 %)`);
  check(K5[0].w <= 0.57 && K5[K5.length - 1].w >= 0.43, `5 against 5: best ${KITS[K5[0].k].n} ${pc(K5[0].w, 1)}, weakest ${KITS[K5[K5.length - 1].k].n} ${pc(K5[K5.length - 1].w, 1)} (target 43 to 57 %)`);
  const N3 = kitTable(400, 3, 'skirmish', z => kit(z), SD);
  say('     the same officers with their own stats and troops (great names are meant to be stronger; 3 against 3): ' + N3.map(x => KITS[x.k].n + ' ' + pc(x.w)).join(', '));
  check(N3[0].w <= 0.72 && N3[N3.length - 1].w >= 0.28, `own stats: from ${pc(N3[N3.length - 1].w)} to ${pc(N3[0].w)} (target 28 to 72 %)`);
  const R = roleTable(600, 4, 'field', SD); say('     roles with kits built by the system: ' + R.map(x => ROLES[x.k].n + ' ' + pc(x.w)).join(', '));
  check(R[0].w <= 0.55 && R[7].w >= 0.45, `roles lie between ${pc(R[7].w, 1)} and ${pc(R[0].w, 1)} (target 45 to 55 %)`);
  // same role five times against a mixed team: mono teams should lose
  const mono = ROLE.map(z => { let w = 0; for (let i = 0; i < 40; i++) { const r = RNG(99 * i + 3 + SD), mix = pickN(ROLE, 5, r); w += both('field', i, Array.from({ length: 5 }, () => generic(z, r)), mix.map(y => generic(y, r))); } return { k: z, w: w / 80 }; }).sort((a, b) => b.w - a.w);
  say('     five of the same role against a mixed team: ' + mono.map(x => ROLES[x.k].n + ' ' + pc(x.w)).join(', '));
  check(mono[0].w <= 0.6, `the best one-role army wins ${pc(mono[0].w)} against mixed teams (target at most 60 %)`);
}

// ================================================================== 5 troops, formations ==
function test5() {
  say('\n== 5. Troop types and formations ==');
  const A = Object.keys(ARMS), M = 24, W = {}; let good = 0, bad = 0; const adv = [], wrong = [];
  for (const a of A) { W[a] = {}; for (const b of A) W[a][b] = 0.5; }
  for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) {
    let w = 0; for (let s = 0; s < M; s++) { const r = RNG(s * 13 + 1), T = { inf: ['gua', 'cha', 'com'], cav: ['van', 'cha', 'com'], arc: ['mar', 'mar', 'com'] }, tm = a => T[ARMS[a].b].map(z => generic(z, r, { arm: a, troops: 4200 })); w += both('skirmish', s, tm(A[i]), tm(A[j])); }
    W[A[i]][A[j]] = w / M / 2; W[A[j]][A[i]] = 1 - w / M / 2;
    const k = B.armK[A[i]][A[j]]; if (k !== 1) { const a = k > 1 ? w / M / 2 : 1 - w / M / 2; adv.push(a); if (a > 0.5) good++; else { bad++; wrong.push(k > 1 ? ARMS[A[i]].z + '>' + ARMS[A[j]].z : ARMS[A[j]].z + '>' + ARMS[A[i]].z); } }
  }
  say('     row against column, three officers who suit the troops (equal levels and numbers), wins of the row in %');
  say('              ' + A.map(a => ARMS[a].z.padStart(4)).join(''));
  for (const a of A) say('     ' + (a + ' ' + ARMS[a].z).padEnd(12) + A.map(b => (a === b ? '·' : (W[a][b] * 100).toFixed(0)).padStart(5)).join(' ') + '   average ' + pc(mean(A.filter(b => b !== a).map(b => W[a][b]))));
  check(mean(adv) > 0.6 && bad <= 5, `troops with the advantage on paper win ${pc(mean(adv))} on average (target above 60 %); ${good} of ${good + bad} counters show in the fight${bad ? ', not visible: ' + wrong.join(' ') : ''}`);
  const av = A.map(a => ({ a, w: mean(A.filter(b => b !== a).map(b => W[a][b])) })).sort((x, y) => y.w - x.w);
  check(av[0].w < 0.65 && av[11].w > 0.35, `average over all opponents: best ${av[0].a} ${pc(av[0].w)}, weakest ${av[11].a} ${pc(av[11].w)} (target 35 to 65 %)`);
  const F = Object.keys(FORMS), fw = F.map(f => { let w = 0; const M = 60; for (let s = 0; s < M; s++) { const r = RNG(s * 17 + 9), t = pickN(ROLE, 3, r).map(z => generic(z, r)); w += both('skirmish', s, t.map(o => Object.assign({}, o, { form: f })), pickN(ROLE, 3, r).map(z => generic(z, r))); } return { f, w: w / M / 2 }; }).sort((a, b) => b.w - a.w);
  say('     a whole team in one formation against default formations: ' + fw.map(x => FORMS[x.f].n + ' ' + pc(x.w)).join(', '));
  check(fw[0].w <= 0.62 && fw[7].w >= 0.38, `formations lie between ${pc(fw[7].w)} and ${pc(fw[0].w)} (target 38 to 62 %)`);
}

// ================================================================== 6 levels, numbers, skill ==
function test6() {
  say('\n== 6. What wins: level, numbers or play? (5 against 5, field) ==');
  const M = 90, run = (fa, da, db) => { let w = 0; for (let i = 0; i < M; i++) { const r = RNG(4000 + i), k = pickN(KEYS, 10, r); w += both('field', i, k.slice(0, 5).map(x => kit(x, 6, fa(kit(x)))), k.slice(5).map(x => kit(x)), da, db); } return w / M / 2; };
  const row = {}; for (const d of [1, 2, 3, 5, 8]) row[d] = run(() => ({ lv: 6 + d }));
  say('     more levels, same play:   ' + Object.keys(row).map(d => `+${d} levels ${pc(row[d])}`).join(', '));
  const nu = {}; for (const t of [1.1, 1.25, 1.5, 2]) nu[t] = run(o => ({ troops: o.troops * t }));
  say('     more troops, same play:   ' + Object.keys(nu).map(d => `x${d} ${pc(nu[d])}`).join(', '));
  const sk = { 'normal against a simple attacker': run(() => ({}), 'normal', 'naive'), 'hard against normal': run(() => ({}), 'hard', 'normal'), 'normal against easy': run(() => ({}), 'normal', 'easy') };
  say('     better play, same army:   ' + Object.keys(sk).map(d => `${d} ${pc(sk[d])}`).join(', '));
  const u1 = run(o => ({ troops: o.troops * 0.8 }), 'hard', 'naive'), u2 = run(() => ({ lv: 3 }), 'hard', 'naive'), u3 = run(o => ({ troops: o.troops * 0.67 }), 'hard', 'naive'), u4 = run(o => ({ troops: o.troops * 0.8 }), 'normal', 'normal');
  say(`     underdog with better play: 80 % of the troops ${pc(u1)}, 67 % of the troops ${pc(u3)}, 3 levels lower ${pc(u2)}   (80 % of the troops and equal play: ${pc(u4)})`);
  check(row[2] > 0.5 && row[5] < 0.93, `levels matter but do not decide alone: +2 ${pc(row[2])}, +5 ${pc(row[5])} (target above 50 %, below 93 %)`);
  check(sk['normal against a simple attacker'] > 0.65, `play matters: ${pc(sk['normal against a simple attacker'])} against someone who only attacks the nearest (target above 65 %)`);
  check(u1 > 0.5 && u2 > 0.5, 'an underdog with 80 % of the troops, or 3 levels lower, wins more than half of the battles by playing better');
}

// ================================================================== 7 the real officers ==
function test7() {
  say('\n== 7. The real officers of the game (read only, through tests/v4-load.js) ==');
  let SG; try { SG = require(path.join(__dirname, '..', '..', 'tests', 'v4-load.js')).load({ v4: true }); } catch (e) { say('     skipped: game files not found (' + e.message + ')'); return; }
  const KEY = {}; for (const k of KEYS) KEY[KITS[k].z] = k;
  const seen = {}, all = [];
  for (const sc of Object.keys(SG.Scenarios)) for (const line of SG.Scenarios[sc].Generals) { const p = line.split('|'); if (seen[p[0]]) continue; seen[p[0]] = 1; all.push({ name: p[0], war: +p[1], intel: +p[2], pol: +p[3], culture: p[9] || 'han' }); }
  const roles = {}, sigs = {}, off = []; let err = 0, hand = 0;
  for (const g of all) {
    try {
      const sp = SG.Specials.of(g), tr = SG.Traits.of(g), arm = SG.Arms.of(g), o = { key: KEY[g.name], name: g.name, war: g.war, int: g.intel, pol: g.pol, arm: (arm && (arm.id || arm.key)) || arm, traits: tr.map(t => t.id || t.name || t), sig: sp.kind, sigName: sp.name, troops: capOf(g.war, g.intel, g.pol), lv: Math.max(g.war, g.intel, g.pol) >= 90 ? 5 : Math.max(g.war, g.intel, g.pol) >= 80 ? 4 : 3 };
      if (!ARMS[o.arm]) o.arm = 'inf'; const K = B.kitOf(o); if (!K.a.every(Boolean) || !K.u.sh) throw new Error('kit'); if (KEY[g.name]) hand++;
      roles[K.role] = (roles[K.role] || 0) + 1; sigs[sp.kind] = (sigs[sp.kind] || 0) + 1; o.R = K.role; off.push(o);
    } catch (e) { if (!err++) say('     first problem: ' + g.name + ' ' + e.message); }
  }
  check(err === 0, `${all.length} officers, ${err} without a valid kit; hand-made kits found by name: ${hand} of ${KEYS.length} (missing: ${KEYS.filter(k => !seen[KITS[k].z]).map(k => KITS[k].z).join(' ') || 'none'})`);
  const top = ROLE.map(r => roles[r] || 0); say('     roles: ' + ROLE.map(r => ROLES[r].n + ' ' + (roles[r] || 0)).join(', '));
  check(Math.min(...top) > all.length * 0.04 && Math.max(...top) < all.length * 0.26, `no role is rare or too common (${pc(Math.min(...top) / all.length)} to ${pc(Math.max(...top) / all.length)})`);
  // battles between random armies of real officers; does a weak general help?
  const w = {}, g = {}; let weakW = 0, weakN = 0, L = [];
  for (let i = 0; i < 500; i++) { const r = RNG(60000 + i), a = pickN(off, 10, r), x = both('field', i, a.slice(0, 5), a.slice(5)); a.forEach((o, j) => { const v = j < 5 ? x : 2 - x; w[o.R] = (w[o.R] || 0) + v; g[o.R] = (g[o.R] || 0) + 2; }); }
  say('     random armies of real officers, wins by role: ' + ROLE.map(z => ROLES[z].n + ' ' + pc(w[z] / g[z])).join(', '));
  const weak = off.filter(o => Math.max(o.war, o.int, o.pol) < 65), strong = off.filter(o => Math.max(o.war, o.int) >= 80);
  for (let i = 0; i < 150; i++) {
    const r = RNG(80000 + i), a = pickN(strong, 8, r), wk = pickN(weak, 4, r), dep = o => Object.assign({}, o, { deputy: wk.pop().R });
    const A1 = a.slice(0, 4).map((o, j) => dep(o)); weakW += both('field', i, A1, a.slice(4)); weakN += 2;
  }
  check(weakW / weakN > 0.53, `weak generals (${weak.length} officers below 65 in everything) as deputies: the army that has them wins ${pc(weakW / weakN)} against an equal army without (target above 53 %)`);
}

// ================================================================== 8 quick resolve ==
function test8() {
  say('\n== 8. Quick resolve: does the forecast tell the truth? ==');
  const bins = [[0, 0.1], [0.1, 0.35], [0.35, 0.65], [0.65, 0.9], [0.9, 1.01]].map(b => ({ b, n: 0, w: 0, f: 0 })); let ms = 0, n = 0, err = [];
  for (let i = 0; i < 160; i++) {
    const r = RNG(12000 + i), k = pickN(KEYS, 10, r), f = 0.55 + r() * 1.1, S = B.create({ kind: 'field', seed: i, armies: [{ units: k.slice(0, 5).map(x => kit(x, 6, { troops: kit(x).troops * f })) }, { units: k.slice(5).map(x => kit(x)) }] });
    const t = process.hrtime.bigint(), F = B.forecast(S, 9); ms += Number(process.hrtime.bigint() - t) / 1e6; n++;
    const T = B.clone(S); T.rng = (T.rng + 987654321) | 0; B.run(T); const x = bins.find(z => F.win >= z.b[0] && F.win < z.b[1]); x.n++; x.w += T.over.win === 0 ? 1 : 0; x.f += F.win; err.push(Math.abs(F.lossMine - B.result(T).lost[0]));
  }
  for (const x of bins) if (x.n) say(`     forecast ${pc(x.f / x.n).padStart(5)}: really won ${pc(x.w / x.n).padStart(5)}  (${x.n} battles)`);
  const top = bins[4]; check(top.w / top.n >= 0.9, `when the game offers "quick resolve" (forecast 90 % or more), the battle is really won in ${pc(top.w / top.n)}`);
  check(ms / n < 400, `a forecast of 9 battles takes ${(ms / n).toFixed(0)} ms on this computer; the expected loss is off by ${pc(mean(err), 1)} of the army on average`);
}

// ================================================================== 9 cost ==
function test9() {
  say('\n== 9. Cost ==');
  for (const kind of ['field', 'siege']) {
    const t = []; let mem = 0, total = 0, n = 0;
    for (let i = 0; i < 40; i++) { const r = RNG(i + 77), k = pickN(KEYS, 10, r), S = B.create({ kind, seed: i, armies: [{ units: k.slice(0, 5).map(x => kit(x, 12)), diff: 'hard' }, { units: k.slice(5).map(x => kit(x, 12)), diff: 'hard' }] }); while (!S.over) { const a = process.hrtime.bigint(); B.step(S); const d = Number(process.hrtime.bigint() - a) / 1000; t.push(d); total += d; } n++; if (i === 0) mem = JSON.stringify(S).length; }
    check(mean(t) < 200 && q(t, 0.99) < 1500, `${kind}, 10 units, both computers on "hard": ${mean(t).toFixed(0)} µs per tick on average, 99 % below ${q(t, 0.99).toFixed(0)} µs, worst ${Math.max(...t).toFixed(0)} µs; at 10 ticks a second that is ${(mean(t) / 1000).toFixed(2)} % of one core; a whole battle takes ${(total / n / 1000).toFixed(0)} ms; the state is ${(mem / 1024).toFixed(0)} KB of text`);
  }
  say('     (a phone or an old laptop is perhaps 5 to 10 times slower; that would still be a few percent of one core. This was not measured on such a machine.)');
}

// ================================================================== 10 growth ==
function test10() {
  say('\n== 10. Growth: how many battles for a level? (equal opponents, 55 % won, a mix of the three kinds) ==');
  const xp = { win: [], lose: [], late: [] };
  for (let i = 0; i < 90; i++) { const r = RNG(i + 5000), kind = ['skirmish', 'field', 'siege'][i % 3], n = kind === 'skirmish' ? 3 : 5, k = pickN(KEYS, n * 2, r), S = fight(kind, i, k.slice(0, n).map(x => kit(x)), k.slice(n).map(x => kit(x))); for (const e of B.xpFor(S)) (S.units[e.id].side === S.over.win ? xp.win : xp.lose).push(e.xp); }
  const per = mean(xp.win) * 0.55 + mean(xp.lose) * 0.45;
  say(`     experience per battle: winners ${mean(xp.win).toFixed(0)}, losers ${mean(xp.lose).toFixed(0)} (${pc(mean(xp.lose) / mean(xp.win))} of the winners)`);
  say('     battles needed from level 1 (fighting only): ' + [3, 5, 8, 10, 12, 15, 20].map(l => `level ${l}: ${Math.ceil(B.EXP[l] / per)}`).join(', '));
  check(mean(xp.lose) / mean(xp.win) > 0.5, 'losing still teaches at least half as much');
  check(Math.ceil(B.EXP[5] / per) <= 8 && Math.ceil(B.EXP[20] / per) >= 60, 'the ultimate (level 5) opens within 8 battles, level 20 takes a whole campaign (60 or more)');
}

// ================================================================== 11 orders ==
function test11() {
  say('\n== 11. Every ability and every order does something ==');
  const flat = new Array(C.W * C.H).fill(0), u = (k, at, o) => kit(k, 6, Object.assign({ troops: 4000, at }, o)); let casts = 0, bad = [];
  for (const k of KEYS) for (let slot = 0; slot < 4; slot++) {
    const S = B.create({ kind: 'field', seed: 1, map: flat, armies: [{ units: [u(k, [9, 8]), u('liubei', [9, 9])], ctrl: 'player' }, { units: [u('dianwei', [10, 8]), u('caocao', [11, 8])], ctrl: 'player' }] }); S.units[1].T = 1500; S.units[0].ult = 100;
    const a = B.abil(S.units[0], slot), t = a.sh === 'ally' ? 1 : 2; let ok = false; const see = ev => { for (const e of ev) if (e.e === 'cast' && e.u === 0 && e.slot === slot) ok = true; };
    see(B.step(S, [{ u: 0, t: 'cast', slot, tgt: a.sh === 'strike' || a.sh === 'ally' ? t : undefined, x: S.units[t].x, y: S.units[t].y }])); for (let i = 0; i < 40; i++) see(B.step(S));
    casts++; if (!ok || S.units.some(x => !(x.T >= 0) || !(x.x >= 0) || !(x.mor < 101))) bad.push(k + slot);
  }
  check(!bad.length, `${casts} abilities of ${KEYS.length} hand-made kits used once each, not working: ${bad.length} ${bad.join(' ')}`);
  const S = B.create({ kind: 'skirmish', seed: 3, map: flat, armies: [{ units: [u('guanyu', [9, 8])], ctrl: 'player' }, { units: [u('lubu', [11, 8])], ctrl: 'player' }] }), a = S.units[0], b = S.units[1], can = B.duelOk(S, a, b);
  const ev = B.step(S, [{ u: 0, t: 'duel', tgt: 1, win: 1 }, { u: 0, t: 'form', v: 'square' }, { u: 0, t: 'arm', tgt: 1 }]); let rel = 0; while (!S.over && !rel) for (const e of B.step(S)) if (e.e === 'ultstart' && e.u === 0) rel = S.tick;
  check(can && ev.some(e => e.e === 'duel' && e.win === 0) && !B.duelOk(S, a, b) && a.form === 'square' && rel > 0, 'a duel result enters the battle once, a formation changes, the standing order releases the ultimate when it is charged');
  let pure = true; const Q = B.create({ kind: 'siege', seed: 9, armies: [{ units: KEYS.slice(0, 5).map(k => kit(k)) }, { units: KEYS.slice(8, 13).map(k => kit(k)) }] }); while (!Q.over) { const h = B.hash(Q); B.aiThink(Q, 0, 'hard'); B.aiThink(Q, 1, 'normal'); B.previewShape(Q, 0, 3, 10, 8); if (B.hash(Q) !== h) pure = false; B.step(Q); }
  check(pure, 'the computer player and the preview of marked areas never change the battle state');
}

// ================================================================== tuning ==
function tune() {
  const rounds = +(args[args.indexOf('--tune') + 1]) || 6;
  for (let i = 0; i < rounds; i++) {
    const sd = 100000 * (i + 1), K = kitTable(800, 3, 'skirmish', plain, sd), K5 = kitTable(300, 5, 'field', plain, sd), R = roleTable(400, 4, 'field', sd), m = {}; for (const x of K5) m[x.k] = x.w;      // fresh battles every round, never those of test 4
    say(`round ${i + 1}: kits ${pc(K[K.length - 1].w, 1)} (${K[K.length - 1].k}) to ${pc(K[0].w, 1)} (${K[0].k}); roles ${pc(R[7].w, 1)} (${R[7].k}) to ${pc(R[0].w, 1)} (${R[0].k})`);
    const st = 1.2 / (1 + i * 0.35), lim = v => Math.round(Math.min(1.5, Math.max(0.65, v)) * 100) / 100;
    for (const x of K) B.TUNE[x.k] = lim((B.TUNE[x.k] || 1) * (1 - ((x.w * 0.6 + m[x.k] * 0.4) - 0.5) * st));
    for (const x of R) B.ROLE_TUNE[x.k] = lim((B.ROLE_TUNE[x.k] || 1) * (1 - (x.w - 0.5) * st * 1.3));
  }
  say('  const TUNE = ' + JSON.stringify(B.TUNE).replace(/"/g, '').replace(/,/g, ', ').replace(/:/g, ': ') + ';\n  const ROLE_TUNE = ' + JSON.stringify(B.ROLE_TUNE).replace(/"/g, '').replace(/,/g, ', ').replace(/:/g, ': ') + ';');
}

function tuneArms() {
  const A = Object.keys(ARMS), T = { inf: ['gua', 'cha', 'com'], cav: ['van', 'cha', 'com'], arc: ['mar', 'mar', 'com'] }, M = 12;
  for (let it = 0; it < 5; it++) {
    const W = {}; for (const a of A) W[a] = []; const tm = (a, r) => T[ARMS[a].b].map(z => generic(z, r, { arm: a, troops: 4200 }));
    for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) { let w = 0; for (let s = 0; s < M; s++) { const r = RNG(s * 13 + 1 + it * 1000); w += both('skirmish', s, tm(A[i], r), tm(A[j], r)); } W[A[i]].push(w / M / 2); W[A[j]].push(1 - w / M / 2); }
    say(A.map(a => `${a} ${pc(mean(W[a]))} (atk ${ARMS[a].atk.toFixed(2)} def ${ARMS[a].def.toFixed(2)})`).join(', '));
    for (const a of A) { const d = (mean(W[a]) - 0.5) * 0.22 / (1 + it * 0.25); ARMS[a].atk *= 1 - d; ARMS[a].def *= 1 - d; }
  }
}

if (args.indexOf('--tune') >= 0) tune();
else if (args.indexOf('--tune-arms') >= 0) tuneArms();
else {
  [test1, test2, test3, test4, test5, test6, test7, test8, test9, test10, test11].forEach((t, i) => { if (want(i + 1)) t(); });
  say(`\n${misses ? misses + ' target(s) missed' : 'all targets met'}; ${((Date.now() - t00) / 1000).toFixed(0)} s`);
}
