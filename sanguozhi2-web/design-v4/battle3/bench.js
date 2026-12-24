'use strict';
/* ==========================================================================
   node design-v4/battle3/bench.js             everything (one process, about 25 minutes; split it: see below)
   node design-v4/battle3/bench.js 2 13        only tests 2 and 13
     --seed N    other battles (kits and rules were tuned with small seeds; only unseen battles are a fair check). results.json was made with --seed 30000000
     --old       the same tests and the same battles with the first design (../battle2)
     --json F    adds the measured values to the file F
     --tune N    (--size M: M times as many battles a round) prints new TUNE / ROLE_TUNE tables for kits.js;  --tune-arms  the same for troop types
   Tests: 1 switching  2 length and rhythm  3 turns against real time  4 kits and roles  5 troops and formations
          6 levels, numbers and better play  7 real officers of the game  8 quick resolve  9 cost  10 growth pace  11 orders
          12 how long a battle stays open  13 sieges  14 legends, healers, bonds  15 what good play is worth  16 the siege on the campaign map
   A line starts with ok, or with MISS when the measured value lies outside its target. A MISS is reported, not hidden.
   ========================================================================== */
const path = require('path');
const OLD = process.argv.indexOf('--old') >= 0, B = require(OLD ? '../battle2/core.js' : './core.js');        // --old: the same tests, the same battles, but the first design
const { C, KITS, ROLES, ARMS, FORMS, SEC } = B;
const args = process.argv.slice(2), sdAt = args.indexOf('--seed'), SD = sdAt >= 0 ? +args[sdAt + 1] || 0 : 0;      // --seed N: other battles for test 4 (kits were tuned; only unseen battles are a fair check)
const only = args.filter((a, i) => /^\d+$/.test(a) && ["--seed", "--tune", "--json", "--size"].indexOf(args[i - 1]) < 0).map(Number), want = n => !only.length || only.indexOf(n) >= 0;
const t00 = Date.now(); let misses = 0; const VAL = {}, put = (k, v) => { VAL[k] = typeof v === 'number' ? Math.round(v * 1000) / 1000 : v; return v; }, jsAt = args.indexOf('--json');
const say = (...a) => console.log(...a), pc = (v, d) => (v * 100).toFixed(d || 0) + ' %';
function check(ok, text) { if (!ok) misses++; say((ok ? 'ok   ' : 'MISS ') + text); }
function RNG(seed) { let r = seed >>> 0; return () => { r = (r + 0x6D2B79F5) >>> 0; let t = Math.imul(r ^ (r >>> 15), r | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const q = (a, p) => { const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(b.length * p))]; }, mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);

// ------------------------------------------------------------------ officers for the tests --
const KEYS = Object.keys(KITS), ROLE = Object.keys(ROLES);
const capOf = (war, int, pol) => 1900 + 17 * war + 13 * Math.max(war, int, pol);                      // proposed troop limit (PLAN.md): like today's 1000 + 40 x war for great warriors, fairer for scholars
const kit = (k, lv, o) => { const K = KITS[k], s = K.st; return Object.assign({ key: k, name: K.n, war: s[0], int: s[1], pol: s[2], lv: lv || 6, troops: capOf(s[0], s[1], s[2]), training: 70, arm: K.arm }, o); };
const RST = { van: [86, 55, 45], cha: [90, 45, 35], gua: [84, 55, 50], mar: [84, 60, 50], rai: [84, 62, 45], str: [42, 88, 76], com: [78, 80, 70], ste: [45, 78, 86] };
const plain = k => { const s = RST[KITS[k].role]; return kit(k, 6, { plain: 1, war: s[0], int: s[1], pol: s[2], troops: capOf(s[0], s[1], s[2]) }); };      // the kit with the average stats of its role: compares kits, not people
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
    const r = RNG(1000 + i + SD), kind = ['skirmish', 'field', 'siege'][i % 3], n = kind === 'skirmish' ? 3 : 5, k = pickN(KEYS, n * 2, r);
    const mk = () => B.create({ kind, seed: i + SD, weather: i % 5 === 0 ? 'rain' : '', armies: [{ units: k.slice(0, n).map(x => kit(x, 7)), ctrl: 'player' }, { units: k.slice(n).map(x => kit(x, 7)) }] });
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
const LEN = { skirmish: [50, 120], field: [80, 170], siege: [90, 260] };
const BIG = { ultstart: 1, rout: 1, rally: 1, point: 1, gate: 1, camp: 1, decisive: 1, over: 1, break: 1, plan: 1, shut: 1, torch: 1, foiled: 1, duo: 1, hot: 1 };
// one battle with everything that is measured about its course
function watch(S, o) {
  const m = { gaps: [], ev: {}, ch: 0, first: 0, ph: [0, 0, 0, 0], plan: [] }; let lead = -1, last = 0, lastEv = 0; const hist = [], low = [100, 100];
  while (!S.over) {
    const p = S.ph || 0;
    for (const e of B.step(S)) { m.ev[e.e] = (m.ev[e.e] || 0) + 1; if (e.e === 'rout' && !m.first) m.first = S.tick; if (e.e === 'plan') m.plan.push([e.side, e.k]); if (e.e === 'foiled') m.foiled = 1; if (BIG[e.e]) { m.gaps.push((S.tick - lastEv) / SEC); lastEv = S.tick; } }
    m.ph[p]++; for (const s of [0, 1]) if (S.side[s].res < low[s]) low[s] = S.side[s].res;
    const d = S.side[0].res - S.side[1].res; if (Math.abs(d) > 4) { const l = d > 0 ? 0 : 1; if (l !== lead) { if (lead >= 0) m.ch++; lead = l; last = S.tick; } } hist.push(d);
  }
  m.win = S.over.win; m.why = S.over.why; m.sec = S.tick / SEC; m.last = last / S.tick; m.half = hist[hist.length >> 1]; m.end = S.ph || 0; m.close = low[m.win] < 35; m.sweep = low[m.win] > 75; void o; return m;      // walk-over: the winner's resolve never fell below 75
}
const course = L => { const h = L.filter(m => Math.abs(m.half) > 12), ev = k => mean(L.map(m => m.ev[k] || 0)), len = L.map(m => m.sec); return { n: L.length, len: [q(len, 0.1), q(len, 0.5), q(len, 0.9)], gap: mean([].concat(...L.map(m => m.gaps))), gap90: q([].concat(...L.map(m => m.gaps)), 0.9), lead: mean(L.map(m => m.ch)), last: q(L.map(m => m.last), 0.5), back: h.filter(m => (m.half > 0 ? 1 : 0) === m.win).length / (h.length || 1), behind: h.length, close: mean(L.map(m => +m.close)), sweep: mean(L.map(m => +m.sweep)), clock: mean(L.map(m => +(m.why === 'time'))), left: mean(L.map(m => +(m.why === 'left'))), att: mean(L.map(m => +(m.win === 0))), ev }; };
const rndArmies = (seed, n, f) => { const r = RNG(seed), k = pickN(KEYS, n * 2, r); return [k.slice(0, n).map(x => kit(x, 6, f && f[0] ? f[0](kit(x)) : null)), k.slice(n).map(x => kit(x, 6, f && f[1] ? f[1](kit(x)) : null))]; };
function test2() {
  say('\n== 2. Length and rhythm (computer against computer, random teams of hand-made kits) ==');
  for (const [kind, n, M] of [['skirmish', 2, 600], ['skirmish', 3, 600], ['field', 5, 600], ['siege', 5, 600]]) {
    const L = []; for (let i = 0; i < M; i++) { const a = rndArmies(500 + i + SD, n); L.push(watch(B.create({ kind, seed: i + SD, armies: [{ units: a[0] }, { units: a[1] }] }))); }
    const T = LEN[kind], c = course(L), a = k => c.ev(k).toFixed(1); say(`-- ${kind} ${n} against ${n} (${M} battles)`);
    put(kind + n, { sec: c.len.map(Math.round), every: +c.gap.toFixed(1), lead: +c.lead.toFixed(2), lastChange: +c.last.toFixed(2), comeback: +c.back.toFixed(3), behind: c.behind, walkover: +c.sweep.toFixed(3), close: +c.close.toFixed(3), clock: +c.clock.toFixed(3), leftField: +c.left.toFixed(3), leftSideWins: +c.att.toFixed(3) });
    check(c.len[0] >= T[0] * 0.8 && c.len[2] <= T[1], `length: 10 % / 50 % / 90 % marks ${c.len.map(x => x.toFixed(0)).join(' / ')} s (target ${T[0]} to ${T[1]} s); ended by the clock ${pc(c.clock)}, one side left in good order ${pc(c.left)}`);
    check(c.gap90 <= 12 && c.gap <= 4, `something big happens every ${c.gap.toFixed(1)} s on average (target at most 4), 90 % of the pauses are shorter than ${c.gap90.toFixed(0)} s; first rout after ${q(L.map(m => m.first / SEC), 0.5).toFixed(0)} s`);
    say(`     per battle: ultimates ${a('ultstart')}, interrupted ${a('break')}, routs ${a('rout')}, rallies ${a('rally')}, places taken ${a('point')}, plans ${a('plan')}, joint attacks ${a('duo')}${kind === 'siege' ? ', ways opened ' + a('gate') + ', shut again ' + a('shut') + ', camps burned ' + a('camp') : ''}`);
    check(c.back >= 0.2, `behind at half time and still won: ${pc(c.back)} of ${c.behind} battles (target at least 20 %)`);
    check(c.sweep <= (kind === 'siege' ? 0.12 : 0.2), `walk-overs ${pc(c.sweep)} (target at most ${kind === 'siege' ? 12 : 20} %), close ends ${pc(c.close)}; the lead changes ${c.lead.toFixed(2)} times; its last change comes after ${pc(c.last)} of the battle (median)`);
  }
  let l = 0; for (let i = 0; i < 1600; i++) { const r = RNG(i + 40000 + SD), a = pickN(KEYS, 3, r).map(x => kit(x)); if (fight('skirmish', i + SD, a, a).over.win === 0) l++; }
  check(Math.abs(put('fair', l / 1600) - 0.5) < 0.06, `fairness: with two identical armies the left side wins ${pc(l / 1600)} of 1600 battles (standard error 1.3 points)`);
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
  const M = 300, mk = (i, kind) => { const r = RNG(7000 + i + SD), n = kind === 'skirmish' ? 3 : 5, k = pickN(KEYS, n * 2, r); return B.create({ kind, seed: i + SD, armies: [{ units: k.slice(0, n).map(x => kit(x)), ctrl: 'player' }, { units: k.slice(n).map(x => kit(x)) }] }); };
  const row = (name, mode, turn, auto) => { let w = 0, st = 0, se = 0; for (let i = 0; i < M; i++) { const p = playAs(mode, mk(i, i % 2 ? 'field' : 'skirmish'), turn, auto); w += p.win; st += p.stops; se += p.sec; } say(`     ${name.padEnd(52)} wins ${pc(w / M).padStart(5)}   stops per battle ${(st / M).toFixed(1).padStart(5)}   battle time ${(se / M).toFixed(0)} s`); return w / M; };
  say('   without own initiative (every reflex by hand):');
  const rt0 = row('real time, an order every 0.9 s', 'rt', 0, 0), tn0 = row(`turns of ${C.TURN / SEC} s`, 'turn', C.TURN, 0);
  say('   with own initiative of the officers (the rule proposed, on by default):');
  const rt = row('real time, an order every 0.9 s', 'rt', 0, 1), res = {};
  for (const t of [50, 60, 80, 100, 120]) res[t] = row(`turns of ${t / SEC} s`, 'turn', t, 1);
  const no = row('no orders at all, no ultimates', 'none', 0, 1), ul = row('only the ultimates by hand', 'ults', 0, 1);
  const tn = res[C.TURN]; say(`     without own initiative the gap would be ${((rt0 - tn0) * 100).toFixed(0)} points: this is why the rule exists`);
  put('modes', { realTime: rt, turns: tn, noOrders: no, ultsOnly: ul }); check(Math.abs(tn - rt) < 0.08, `turns of ${C.TURN / SEC} s ${pc(tn)}, real time ${pc(rt)} (target: less than 8 points apart; one standard error is about 3)`);
  check(Math.min(tn, rt) - no > 0.12, `playing matters in both modes: without any order the same army wins only ${pc(no)}`);
  void ul;
}

// ================================================================== 4 kits and roles ==
function kitTable(M, n, kind, mk, sd, hand) {       // hand: who plays (both sides the same): a kit must be good in more than one kind of hands
  mk = mk || plain; sd = sd || 0;
  const w = {}, g = {}; for (const k of KEYS) w[k] = g[k] = 0;
  for (let i = 0; i < M; i++) { const r = RNG(31 * i + 11 + sd), k = pickN(KEYS, n * 2, r), a = k.slice(0, n), b = k.slice(n), h = hand || 'normal', x = both(kind, i + sd, a.map(z => mk(z)), b.map(z => mk(z)), h, h); for (const z of a) { w[z] += x; g[z] += 2; } for (const z of b) { w[z] += 2 - x; g[z] += 2; } }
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
  const K3 = kitTable(4400, 3, 'skirmish', null, SD), K5 = kitTable(1600, 5, 'field', null, SD), k5 = {}, se = g => (50 / Math.sqrt(g / 2)).toFixed(1); for (const x of K5) k5[x.k] = x.w; put('kits', Object.fromEntries(K3.map(x => [x.k, [+x.w.toFixed(3), +k5[x.k].toFixed(3)]])));
  say('     kits compared with equal stats: share of battles won by teams with this kit: 3 against 3 | 5 against 5   (about ' + K3[0].g + ' and ' + K5[0].g + ' battles each, played in pairs; standard error at most ' + se(K3[0].g) + ' and ' + se(K5[0].g) + ' points)');
  for (let i = 0; i < K3.length; i += 4) say('     ' + K3.slice(i, i + 4).map(x => (KITS[x.k].n.slice(0, 17) + ' ' + ROLES[KITS[x.k].role].n.slice(0, 4)).padEnd(23) + pc(x.w).padStart(5) + '|' + pc(k5[x.k]).padStart(5)).join('  '));
  check(K3[0].w <= 0.56 && K3[K3.length - 1].w >= 0.44, `3 against 3: best ${KITS[K3[0].k].n} ${pc(K3[0].w, 1)}, weakest ${KITS[K3[K3.length - 1].k].n} ${pc(K3[K3.length - 1].w, 1)} (target 44 to 56 %)`);
  check(K5[0].w <= 0.57 && K5[K5.length - 1].w >= 0.43, `5 against 5: best ${KITS[K5[0].k].n} ${pc(K5[0].w, 1)}, weakest ${KITS[K5[K5.length - 1].k].n} ${pc(K5[K5.length - 1].w, 1)} (target 43 to 57 %)`);
  const KH = {}; for (const x of kitTable(3000, 3, 'skirmish', null, SD + 1, 'hard')) KH[x.k] = x.w; const cl = K3.map(x => ({ k: x.k, d: KH[x.k] - x.w })).sort((a, b) => b.d - a.d); put('cleverHand', Object.fromEntries(cl.map(x => [x.k, +x.d.toFixed(3)])));
  const hv = Object.values(KH); check(Math.min(...hv) >= 0.42 && Math.max(...hv) <= 0.58, `the same kits in very good hands: ${pc(Math.min(...hv), 1)} to ${pc(Math.max(...hv), 1)} (target 42 to 58 %)`);
  say('     gain most from a clever hand (points): ' + cl.slice(0, 6).map(x => `${KITS[x.k].n} +${(x.d * 100).toFixed(0)}`).join(', ') + '; least: ' + cl.slice(-6).map(x => `${KITS[x.k].n} ${(x.d * 100).toFixed(0)}`).join(', ') + ' (standard error 3)');
  const N3 = kitTable(400, 3, 'skirmish', z => kit(z), SD);
  say('     the same officers with their own stats and troops (great names are meant to be stronger; 3 against 3): ' + N3.map(x => KITS[x.k].n + ' ' + pc(x.w)).join(', '));
  put('ownStats', [N3[N3.length - 1].w, N3[0].w]);
  check(N3[0].w <= 0.72 && N3[N3.length - 1].w >= 0.28, `own stats: from ${pc(N3[N3.length - 1].w)} to ${pc(N3[0].w)} (target 28 to 72 %)`);
  const R = roleTable(600, 4, 'field', SD); say('     roles with kits built by the system: ' + R.map(x => ROLES[x.k].n + ' ' + pc(x.w)).join(', '));
  put('roles', Object.fromEntries(R.map(x => [x.k, +x.w.toFixed(3)])));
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
    let w = 0; for (let s = 0; s < M; s++) { const r = RNG(s * 13 + 1 + SD), T = { inf: ['gua', 'cha', 'com'], cav: ['van', 'cha', 'com'], arc: ['mar', 'mar', 'com'] }, tm = a => T[ARMS[a].b].map(z => generic(z, r, { arm: a, troops: 4200 })); w += both('skirmish', s + SD, tm(A[i]), tm(A[j])); }
    W[A[i]][A[j]] = w / M / 2; W[A[j]][A[i]] = 1 - w / M / 2;
    const k = B.armK[A[i]][A[j]]; if (k !== 1) { const a = k > 1 ? w / M / 2 : 1 - w / M / 2; adv.push(a); if (a > 0.5) good++; else { bad++; wrong.push(k > 1 ? ARMS[A[i]].z + '>' + ARMS[A[j]].z : ARMS[A[j]].z + '>' + ARMS[A[i]].z); } }
  }
  say('     row against column, three officers who suit the troops (equal levels and numbers), wins of the row in %');
  say('              ' + A.map(a => ARMS[a].z.padStart(4)).join(''));
  for (const a of A) say('     ' + (a + ' ' + ARMS[a].z).padEnd(12) + A.map(b => (a === b ? '·' : (W[a][b] * 100).toFixed(0)).padStart(5)).join(' ') + '   average ' + pc(mean(A.filter(b => b !== a).map(b => W[a][b]))));
  put('counters', { win: +mean(adv).toFixed(3), visible: good, of: good + bad, notVisible: wrong });
  check(mean(adv) > 0.6 && bad <= 5, `troops with the advantage on paper win ${pc(mean(adv))} on average (target above 60 %); ${good} of ${good + bad} counters show in the fight${bad ? ', not visible: ' + wrong.join(' ') : ''}`);
  const av = A.map(a => ({ a, w: mean(A.filter(b => b !== a).map(b => W[a][b])) })).sort((x, y) => y.w - x.w);
  check(av[0].w < 0.65 && av[11].w > 0.35, `average over all opponents: best ${av[0].a} ${pc(av[0].w)}, weakest ${av[11].a} ${pc(av[11].w)} (target 35 to 65 %)`);
  const F = Object.keys(FORMS), fw = F.map(f => { let w = 0; const M = 60; for (let s = 0; s < M; s++) { const r = RNG(s * 17 + 9 + SD), t = pickN(ROLE, 3, r).map(z => generic(z, r)); w += both('skirmish', s + SD, t.map(o => Object.assign({}, o, { form: f })), pickN(ROLE, 3, r).map(z => generic(z, r))); } return { f, w: w / M / 2 }; }).sort((a, b) => b.w - a.w);
  say('     a whole team in one formation against default formations: ' + fw.map(x => FORMS[x.f].n + ' ' + pc(x.w)).join(', '));
  check(fw[0].w <= 0.62 && fw[7].w >= 0.38, `formations lie between ${pc(fw[7].w)} and ${pc(fw[0].w)} (target 38 to 62 %)`);
}

// ================================================================== 6 levels, numbers, skill ==
function test6() {
  say('\n== 6. What wins: level, numbers or play? (5 against 5, field) ==');
  const M = 90, run = (fa, da, db) => { let w = 0; for (let i = 0; i < M; i++) { const r = RNG(4000 + i + SD), k = pickN(KEYS, 10, r); w += both('field', i + SD, k.slice(0, 5).map(x => kit(x, 6, fa(kit(x)))), k.slice(5).map(x => kit(x)), da, db); } return w / M / 2; };
  const row = {}; for (const d of [1, 2, 3, 5, 8]) row[d] = run(() => ({ lv: 6 + d }));
  say('     more levels, same play:   ' + Object.keys(row).map(d => `+${d} levels ${pc(row[d])}`).join(', '));
  const nu = {}; for (const t of [1.1, 1.25, 1.5, 2]) nu[t] = run(o => ({ troops: o.troops * t }));
  say('     more troops, same play:   ' + Object.keys(nu).map(d => `x${d} ${pc(nu[d])}`).join(', '));
  const sk = { 'normal against a simple attacker': run(() => ({}), 'normal', 'naive'), 'hard against normal': run(() => ({}), 'hard', 'normal'), 'normal against easy': run(() => ({}), 'normal', 'easy') };
  say('     better play, same army:   ' + Object.keys(sk).map(d => `${d} ${pc(sk[d])}`).join(', '));
  const u1 = run(o => ({ troops: o.troops * 0.8 }), 'hard', 'naive'), u2 = run(() => ({ lv: 3 }), 'hard', 'naive'), u3 = run(o => ({ troops: o.troops * 0.67 }), 'hard', 'naive'), u4 = run(o => ({ troops: o.troops * 0.8 }), 'normal', 'normal');
  say(`     underdog with better play: 80 % of the troops ${pc(u1)}, 67 % of the troops ${pc(u3)}, 3 levels lower ${pc(u2)}   (80 % of the troops and equal play: ${pc(u4)})`);
  put('levels', row); put('numbers', nu); put('betterPlay', sk); put('underdog', { men80: u1, men67: u3, levels3lower: u2 });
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
  for (let i = 0; i < 500; i++) { const r = RNG(60000 + i + SD), a = pickN(off, 10, r), x = both('field', i, a.slice(0, 5), a.slice(5)); a.forEach((o, j) => { const v = j < 5 ? x : 2 - x; w[o.R] = (w[o.R] || 0) + v; g[o.R] = (g[o.R] || 0) + 2; }); }
  say('     random armies of real officers, wins by role: ' + ROLE.map(z => ROLES[z].n + ' ' + pc(w[z] / g[z])).join(', '));
  const weak = off.filter(o => Math.max(o.war, o.int, o.pol) < 65), strong = off.filter(o => Math.max(o.war, o.int) >= 80);
  for (let i = 0; i < 150; i++) {
    const r = RNG(80000 + i + SD), a = pickN(strong, 8, r), wk = pickN(weak, 4, r), dep = o => Object.assign({}, o, { deputy: wk.pop().R });
    const A1 = a.slice(0, 4).map((o, j) => dep(o)); weakW += both('field', i, A1, a.slice(4)); weakN += 2;
  }
  check(weakW / weakN > 0.53, `weak generals (${weak.length} officers below 65 in everything) as deputies: the army that has them wins ${pc(weakW / weakN)} against an equal army without (target above 53 %)`);
}

// ================================================================== 8 quick resolve ==
function test8() {
  say('\n== 8. Quick resolve: does the forecast tell the truth? ==');
  const bins = [[0, 0.1], [0.1, 0.35], [0.35, 0.65], [0.65, 0.9], [0.9, 1.01]].map(b => ({ b, n: 0, w: 0, f: 0 })); let ms = 0, n = 0, err = [];
  for (let i = 0; i < 160; i++) {
    const r = RNG(12000 + i + SD), k = pickN(KEYS, 10, r), f = 0.55 + r() * 1.1, S = B.create({ kind: 'field', seed: i, armies: [{ units: k.slice(0, 5).map(x => kit(x, 6, { troops: kit(x).troops * f })) }, { units: k.slice(5).map(x => kit(x)) }] });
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

// ================================================================== 12 how long a battle stays open ==
// The battle is stopped at several moments and played to its end several times with other dice. Open: neither side wins 90 % of these.
function test12() {
  say('\n== 12. When is a battle decided? (stopped, then played on 12 times with other dice) ==');
  const F = [0, 0.25, 0.5, 0.65, 0.8];
  for (const [kind, n, M] of [['skirmish', 2, 60], ['field', 5, 60], ['siege', 5, 60]]) {
    const op = F.map(() => 0), turn = F.map(() => 0);
    for (let i = 0; i < M; i++) {
      const a = rndArmies(21000 + i + SD, n), mk = () => B.create({ kind, seed: i + SD, armies: [{ units: a[0] }, { units: a[1] }] }), S = B.run(mk()), Q = mk();
      F.forEach((f, j) => { while (Q.tick < Math.floor(S.tick * f)) B.step(Q); let p = 0; for (let z = 0; z < 12; z++) { const c = B.clone(Q); c.rng = (c.rng + (z + 1) * 7919) | 0; c.seed = (c.seed + (z + 1) * 104729) | 0; B.run(c); if (c.over.win === 0) p++; } p /= 12; if (p > 0.1 && p < 0.9) op[j]++; if ((S.over.win === 0 ? p : 1 - p) < 0.35) turn[j]++; });
    }
    put('open.' + kind, F.map((f, j) => +(op[j] / M).toFixed(2)));
    say(`     ${kind.padEnd(9)} still open  ` + F.map((f, j) => `at ${pc(f).padStart(4)}: ${pc(op[j] / M).padStart(4)}`).join('   ') + `   | the later winner was the clear underdog (below 35 %) at half time in ${pc(turn[2] / M)}`);
  }
}

// ================================================================== 13 sieges ==
function test13() {
  say('\n== 13. Sieges ==');
  const run = (M, o, f) => { const L = []; for (let i = 0; i < M; i++) { const a = rndArmies(31000 + i + SD, 5, f); L.push(watch(B.create(Object.assign({ kind: 'siege', seed: i + SD, armies: [Object.assign({ units: a[0] }, o && o.a), Object.assign({ units: a[1] }, o && o.d)] }, o && o.x)))); } return L; };
  const base = run(600), c = course(base), end = [0, 1, 2, 3].map(p => mean(base.map(m => +(m.end === p))));
  check(put('siege.att', c.att) >= 0.33 && c.att <= 0.47, `equal armies: the attacker takes the city in ${pc(c.att)} (target 35 to 45 %)`);
  if (!OLD) say(`     the battle ends in the suburb ${pc(end[0])}, at the wall ${pc(end[1])}, in the streets ${pc(end[2])}, at the palace ${pc(end[3])}; a lost way was shut again in ${pc(mean(base.map(m => +!!m.ev.shut)))}, the camp burned in ${pc(mean(base.map(m => +!!m.ev.camp)))}, a building was burned by its owner in ${pc(mean(base.map(m => +!!m.ev.torch)))}`);
  const w = (L, s) => mean(L.map(m => +(m.win === (s || 0)))), rat = {}; for (const f of [0.8, 1.2, 1.4, 1.8]) rat[f] = +w(run(200, null, [o => ({ troops: o.troops * f })])).toFixed(3); put('siege.ratio', rat);
  say('     attacker with more or fewer men: ' + Object.keys(rat).map(f => `x${f} ${pc(rat[f])}`).join(', '));
  check(rat['1.4'] > 0.55 && rat['1.4'] < 0.85, `with 1.4 times the men the attacker wins ${pc(rat['1.4'])} (target 55 to 85 %)`);
  if (OLD) return;
  const Q = {}; for (const [k, o] of [['village (all buildings 1)', 1], ['usual (2)', 2], ['cared for (4)', 4], ['great city (5)', 5]]) { const L = run(300, { x: { city: { wall: o, houses: o, smithy: o, market: o, academy: o, barracks: o, port: 0 } } }); Q[k] = +w(L).toFixed(3); } put('siege.city', Q);
  say('     equal men, the city decides: ' + Object.keys(Q).map(k => `${k} ${pc(Q[k])}`).join(', ')); check(Q['cared for (4)'] < Q['village (all buildings 1)'] - 0.06, 'a city that was built with care is clearly harder to take');
  const one = {}; for (const k of ['wall', 'houses', 'smithy', 'academy', 'barracks']) one[k] = +(w(run(300, { x: { city: { [k]: 5 } } })) - w(run(300, { x: { city: { [k]: 1 } } }))).toFixed(3); put('siege.building', one); say('     one building from level 1 to 5 changes the attacker\'s chance by ' + Object.keys(one).map(k => `${k} ${(one[k] * 100).toFixed(0)}`).join(', ') + ' points');
  const W = {}; for (const [k, o] of [['none', {}], ['ram', { ram: 1 }], ['ladders', { ladders: 1 }], ['engines', { engine: 1 }], ['all three', { ram: 1, ladders: 1, engine: 1 }], ['one gate left free', { exit: 1 }]]) W[k] = +w(run(300, { x: { works: o } })).toFixed(3); put('siege.works', W);
  say('     prepared works: ' + Object.keys(W).map(k => `${k} ${pc(W[k])}`).join(', '));
  const H = {}; for (const h of [100, 86, 72, 58]) H[h] = +w(run(300, { d: { res: h } })).toFixed(3); put('siege.hunger', H); say('     hungry defenders (resolve at the start): ' + Object.keys(H).map(k => `${k}: ${pc(H[k])}`).reverse().join(', '));
  const P = {}; for (const k of ['tunnel', 'traitor', 'drum']) P[k] = +w(run(300, { a: { plans: [k] } })).toFixed(3); for (const k of ['trap', 'raid', 'oil']) P[k] = +w(run(300, { d: { plans: [k] } }), 1).toFixed(3); const none = [w(run(300, { a: { plans: [] } })), w(run(300, { d: { plans: [] } }), 1)]; put('siege.plans', P); put('siege.noplan', none);
  say(`     sealed plans, share won by their owner: attacker ${['tunnel', 'traitor', 'drum'].map(k => k + ' ' + pc(P[k])).join(', ')} (no plan ${pc(none[0])}); defender ${['trap', 'raid', 'oil'].map(k => k + ' ' + pc(P[k])).join(', ')} (no plan ${pc(none[1])})`);
}

// ================================================================== 14 people ==
function test14() {
  say('\n== 14. Legends, healers, bonds ==');
  const FAMOUS = ['lubu', 'zhugeliang', 'guanyu', 'zhangfei', 'zhaoyun', 'caocao', 'zhouyu', 'sunce', 'simayi', 'dianwei', 'machao', 'liubei', 'luxun', 'guojia', 'pangtong', 'huangzhong', 'xiahoudun', 'zhangliao'].filter(k => KITS[k]);
  const table = (M, n, kind) => { const w = {}, g = {}; for (const k of FAMOUS) w[k] = g[k] = 0; for (let i = 0; i < M; i++) { const r = RNG(41000 + i + SD), k = pickN(FAMOUS, n * 2, r), a = k.slice(0, n), b = k.slice(n), x = both(kind, i + SD, a.map(z => kit(z)), b.map(z => kit(z))); for (const z of a) { w[z] += x; g[z] += 2; } for (const z of b) { w[z] += 2 - x; g[z] += 2; } } return FAMOUS.map(k => ({ k, w: w[k] / g[k] })).sort((a, b) => b.w - a.w); };
  const T3 = table(700, 3, 'skirmish'), T5 = table(350, 5, 'field'), v = (T, k) => T.find(x => x.k === k).w;
  put('famous3', Object.fromEntries(T3.map(x => [x.k, +x.w.toFixed(3)]))); put('famous5', Object.fromEntries(T5.map(x => [x.k, +x.w.toFixed(3)])));
  say('     famous officers among themselves, own stats, 3 against 3: ' + T3.map(x => KITS[x.k].n + ' ' + pc(x.w)).join(', '));
  check(v(T3, 'lubu') >= 0.54 && v(T3, 'lubu') <= 0.68 && v(T5, 'zhugeliang') >= 0.53 && v(T5, 'zhugeliang') <= 0.68, `Lu Bu ${pc(v(T3, 'lubu'))} | ${pc(v(T5, 'lubu'))}, Zhuge Liang ${pc(v(T3, 'zhugeliang'))} | ${pc(v(T5, 'zhugeliang'))} among legends (3 against 3 | 5 against 5; target 54 to 68 %)`);
  const heal = KEYS.filter(k => KITS[k].role === 'ste'), lead = (dep, M) => { let w = 0, n = 0; for (let i = 0; i < M; i++) { const r = RNG(43000 + i + SD), h = heal[i % heal.length], k = pickN(KEYS.filter(z => z !== h && KITS[z].role !== 'ste'), 5, r), D = dep ? { deputy: OLD ? 'van' : { role: 'van', war: 82, int: 45, pol: 40 } } : null; w += both('skirmish', i + SD, [kit(h, 6, Object.assign({ leader: 1 }, D)), kit(k[0]), kit(k[1])], [kit(k[2], 6, { leader: 1 }), kit(k[3]), kit(k[4])]); n += 2; } return w / n; };
  const h0 = put('healer.alone', lead(0, 300)), h1 = put('healer.deputy', lead(1, 300)); say(`     a pure healer leads one of three units, own stats: wins ${pc(h0)}; with a warrior of War 82 as deputy ${pc(h1)}`); check(h1 >= 0.42, `healer with a warrior beside him: ${pc(h1)} (target at least 42 %)`);
  if (OLD) return;
  let b1 = 0, duo = 0, M = 250; for (let i = 0; i < M; i++) for (const sd of [0, 1]) { const a = rndArmies(45000 + i + SD, 3), ar = [{ units: a[0] }, { units: a[1] }]; ar[sd].bonds = [[0, 1, 'oath'], [0, 2, 'friend']]; const S = B.create({ kind: 'skirmish', seed: i + SD, armies: ar }), m = watch(S); if (m.win === sd) b1++; duo += m.ev.duo || 0; }
  put('bonds', b1 / M / 2); check(b1 / M / 2 > 0.5 && b1 / M / 2 < 0.62, `three friends against three strangers: ${pc(b1 / M / 2)} (target 50 to 62 %); joint attacks ${(duo / M / 2).toFixed(1)} a battle`);
  let caught = 0, wound = 0, scar = 0, n = 0, lc = 0, ln = 0; for (let i = 0; i < 200; i++) { const a = rndArmies(47000 + i + SD, 5), S = B.run(B.create({ kind: i % 2 ? 'siege' : 'field', seed: i + SD, armies: [{ units: a[0] }, { units: a[1] }] })), h = B.hash(S), A = B.aftermath(S); if (B.hash(S) !== h) check(false, 'aftermath changed the state'); for (const x of A) { n++; if (x.captured) caught++; if (x.months) wound++; if (x.scar) scar++; } if (S.over.why === 'left') { ln++; lc += A.filter(x => x.captured).length; } }
  say(`     after a battle: ${(caught / 200).toFixed(2)} officers captured, ${(wound / 200).toFixed(2)} wounded, ${(scar / 200).toFixed(2)} with a scar for life; captured when the loser left in good order: ${(lc / (ln || 1)).toFixed(2)}`); put('aftermath', { captured: caught / 200, wounded: wound / 200, scar: scar / 200, capturedWhenLeft: lc / (ln || 1) });
}

// ================================================================== 15 what good play is worth ==
function stand(kind, n, M, mode, hand) {            // a stand-in for a human player on both sides in turn, against the computer on normal
  let w = 0; for (let i = 0; i < M; i++) for (const sd of [0, 1]) {
    const a = rndArmies(51000 + i + SD, n), ar = [{ units: a[0] }, { units: a[1] }]; ar[sd].ctrl = 'player'; const S = B.create({ kind, seed: i + SD, armies: ar }), P = new B.Session(S, { mode: mode === 'turn' ? 'turn' : 'rt', side: sd }); for (const u of S.units) if (u.side === sd) u.auto = 1;
    if (!OLD && mode === 'turn') { for (const u of S.units) if (u.side === sd) P.order({ u: u.id, t: 'stance', v: 'care' }); for (const j of [0, 1]) P.order({ side: sd, t: 'plan', i: j, wait: hand === 'hard' ? 2 : 1 }); }
    while (!S.over) {
      if (mode === 'turn') { if (P.paused) { for (const o of B.aiThink(S, sd, hand)) P.order(o); for (const u of S.units) if (u.side === sd && u.on && u.ult >= 84 && u.ult < 100) { const x = B.abil(u, 3); let t = u; if (x.foe || x.near) { t = u.ord.t === 'attack' ? S.units[u.ord.tgt] : null; if (!t || !t.on) for (const e of S.units) if (e.on && e.side !== sd && (!t || !t.on || B.dist(e, u) < B.dist(t, u))) t = e; } if (t && t.on) P.order({ u: u.id, t: 'arm', tgt: t.id }); } P.endTurn(); } }
      else if (mode !== 'none' && S.tick % 9 === 0) for (const o of B.aiThink(S, sd, hand)) if (mode === 'rt' || (o.t === 'cast' && o.slot === 3)) P.order(o);
      P.tick();
    }
    if (S.over.win === sd) w++;
  }
  return w / M / 2;
}
function test15() {
  say('\n== 15. What is good play worth? (the player\'s officers act on their own initiative; same armies from both sides; computer on normal) ==');
  for (const [kind, n, M] of [['field', 5, 200], ['siege', 5, 200]]) {
    const r = { none: stand(kind, n, M, 'none', 'normal'), ults: stand(kind, n, M, 'ults', 'normal'), rt: stand(kind, n, M, 'rt', 'normal'), rtHard: stand(kind, n, M, 'rt', 'hard'), turn: stand(kind, n, M, 'turn', 'normal'), turnHard: stand(kind, n, M, 'turn', 'hard') }; put('play.' + kind, Object.fromEntries(Object.entries(r).map(([k, v]) => [k, +v.toFixed(3)])));
    say(`     ${kind}: no orders ${pc(r.none)}, only ultimates by hand ${pc(r.ults)}, commanding: real time ${pc(r.rt)} / turns ${pc(r.turn)}, commanding very well: real time ${pc(r.rtHard)} / turns ${pc(r.turnHard)}`);
    check(r.rt - r.ults >= 0.10 && r.rtHard - r.rt >= 0.05, `commanding adds ${((r.rt - r.ults) * 100).toFixed(0)} points to good reflexes, commanding very well another ${((r.rtHard - r.rt) * 100).toFixed(0)} (target 10 and 5)`);
    check(Math.abs(r.rt - r.turn) < 0.08, `real time and turns are ${((r.rt - r.turn) * 100).toFixed(0)} points apart (target less than 8); with very good play ${((r.rtHard - r.turnHard) * 100).toFixed(0)}`);
  }
  if (OLD) return;
  const abl = {}, M = 250; for (const [k, m] of [['without resting', { rest: 0 }], ['always resting in time', { rest: 1 }], ['plan opened at once', { plan: 0 }], ['plan opened at the right moment', { plan: 1 }], ['ignores the drums and places', { points: 0.4 }], ['quick reactions', { every: 7, react: 2 }], ['no change', {}]]) {
    B.DIFF.test = Object.assign({}, B.DIFF.normal, m); let w = 0; for (let i = 0; i < M; i++) { const a = rndArmies(53000 + i + SD, 5); w += both('field', i + SD, a[0], a[1], 'test', 'normal'); } abl[k] = +(w / M / 2).toFixed(3);
  }
  delete B.DIFF.test; put('abilitiesOfACommander', abl); say('     one habit changed, against the computer on normal (standard error 2.2): ' + Object.keys(abl).map(k => `${k} ${pc(abl[k], 1)}`).join(', '));
  const PL = {}; for (const k of ['ambush', 'boats', 'drum', 'cut']) { let w = 0; for (let i = 0; i < M; i++) { const a = rndArmies(54000 + i + SD, 5); w += B.run(B.create({ kind: 'field', seed: i + SD, armies: [{ units: a[0], plans: [k] }, { units: a[1] }] })).over.win === 0 ? 1 : 0; w += B.run(B.create({ kind: 'field', seed: i + SD, armies: [{ units: a[1] }, { units: a[0], plans: [k] }] })).over.win === 1 ? 1 : 0; } PL[k] = +(w / M / 2).toFixed(3); }
  put('plans', PL); const pv = Object.values(PL); check(Math.min(...pv) > 0.43 && Math.max(...pv) < 0.57, 'sealed plans on an open field, share won by their owner: ' + Object.keys(PL).map(k => `${k} ${pc(PL[k])}`).join(', ') + ' (target 43 to 57 %)');
}

// ================================================================== 16 the siege on the campaign map ==
function test16() {
  if (OLD) return; say('\n== 16. The siege on the campaign map (both rulers by the simple computer player; every battle really played) ==');
  const G = B.Ring;
  const sim = (o, i) => {
    const cap = x => { const k = kit(x); return k.troops; }, r = RNG(61000 + i + SD), k = pickN(KEYS, 15, r), A = k.slice(0, 5), D = k.slice(5, 10), H = k.slice(10, 15), sum = L => L.reduce((a, x) => a + cap(x), 0), sa = sum(A), sd = sum(D); let seq = 0; const kinds = [];
    const R = G.start({ seed: i + SD, att: { men: sa * o.ratio, food: 3 }, def: { men: sd }, city: o.city, ally: o.ally ? { men: sum(H) * 0.8, near: o.ally > 1 } : null });
    const real = (kind, Q) => { kinds.push(kind); const b = G.battle(Q, kind), n = kind === 'sally' ? 3 : 5, fa = Q.att.men / sa, fd = Q.def.men / sd, un = (L, f) => L.slice(0, n).map(x => kit(x, 6, { troops: Math.max(200, cap(x) * f) })); const other = kind === 'relief' ? un(H, b.men[1] / sum(H)) : un(D, fd);
      const S = B.run(B.create({ kind: b.kind, seed: i * 17 + SD + seq++, city: b.city, works: b.works, armies: [{ units: un(A, fa), res: b.res[0], plans: b.plans || undefined }, { units: other, res: b.res[1], plans: b.defPlans }] })), q = B.result(S), f = kind === 'sally' ? 0.6 : 1; return { win: S.over.win, lost: q.lost.map((x, s) => x * f * 0.75 * (s === S.over.win ? 0.7 : 1)) }; };
    while (!R.over) G.step(R, G.ai(R, 0), G.ai(R, 1), real); return { R, kinds };
  };
  const M = 60, out = {};
  for (const [name, o] of [['1.2 to 1, no friend near', { ratio: 1.2 }], ['1.5 to 1, a friend two months away', { ratio: 1.5, ally: 2 }], ['1.5 to 1, a friend three months away', { ratio: 1.5, ally: 1 }], ['2 to 1, no friend', { ratio: 2 }], ['1.5 to 1, a harbour city', { ratio: 1.5, city: { port: 3 } }]]) {
    const why = {}, kk = {}; let mo = 0, fell = 0, nb = 0; for (let i = 0; i < M; i++) { const z = sim(o, i); why[z.R.over.why] = (why[z.R.over.why] || 0) + 1; mo += z.R.over.month; if (z.R.over.win === 0) fell++; nb += z.kinds.length; for (const x of z.kinds) kk[x] = (kk[x] || 0) + 1; }
    out[name] = { fell: +(fell / M).toFixed(2), months: +(mo / M).toFixed(1), battles: +(nb / M).toFixed(1), end: why, kinds: kk };
    say(`     ${name.padEnd(38)} city falls ${pc(fell / M).padStart(5)}, ${(mo / M).toFixed(1)} months, ${(nb / M).toFixed(1)} battles (${Object.keys(kk).map(x => x + ' ' + kk[x]).join(', ')}); ends: ${Object.keys(why).sort((a, b) => why[b] - why[a]).map(x => x + ' ' + why[x]).join(', ')}`);
  }
  put('ring', out); const all = Object.values(out); check(mean(all.map(x => x.battles)) >= 1, `a siege on the map brings ${mean(all.map(x => x.battles)).toFixed(1)} battles on average (target at least 1; today an attack brings 1 or none)`);
  check(new Set([].concat(...all.map(x => Object.keys(x.end)))).size >= 6, 'at least six different ends occur');
}

// ================================================================== tuning ==
function tune() {
  const rounds = +(args[args.indexOf('--tune') + 1]) || 6, size = args.indexOf('--size') >= 0 ? +args[args.indexOf('--size') + 1] : 1, lim = v => Math.round(Math.min(1.7, Math.max(0.6, v)) * 100) / 100, acc = {}; for (const k of KEYS) acc[k] = Math.log(B.TUNE[k] || 1); const rac = {}; for (const k of ROLE) rac[k] = Math.log(B.ROLE_TUNE[k] || 1);
  for (let i = 0; i < rounds; i++) {            // fresh battles every round, never those of test 4; half of them in very good hands. The steps get smaller, so that chance averages out
    const sd = 100000 * (i + 1) + SD, h = i % 2 ? ['hard', 'normal'] : ['normal', 'hard'], K = kitTable(1500 * size, 3, 'skirmish', plain, sd, h[0]), K5 = kitTable(500 * size, 5, 'field', plain, sd, h[1]), R = roleTable(400, 4, 'field', sd), m = {}; for (const x of K5) m[x.k] = x.w;
    say(`round ${i + 1}: kits 3v3 ${pc(K[K.length - 1].w, 1)} (${K[K.length - 1].k}) to ${pc(K[0].w, 1)} (${K[0].k}), 5v5 ${pc(K5[K5.length - 1].w, 1)} (${K5[K5.length - 1].k}) to ${pc(K5[0].w, 1)} (${K5[0].k}); roles ${pc(R[7].w, 1)} (${R[7].k}) to ${pc(R[0].w, 1)} (${R[0].k})`);
    const st = (size > 1 ? 1 : 1.4) / (1 + i * 0.6);
    for (const x of K) { acc[x.k] -= ((x.w * 0.6 + m[x.k] * 0.4) - 0.5) * st; B.TUNE[x.k] = lim(Math.exp(acc[x.k])); }
    for (const x of R) { rac[x.k] -= (x.w - 0.5) * st * 1.3; B.ROLE_TUNE[x.k] = lim(Math.exp(rac[x.k])); }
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
  [test1, test2, test3, test4, test5, test6, test7, test8, test9, test10, test11, test12, test13, test14, test15, test16].forEach((t, i) => { if (want(i + 1)) t(); });
  if (jsAt >= 0) { const fs = require('fs'), F = args[jsAt + 1]; let J = {}; try { J = JSON.parse(fs.readFileSync(F, 'utf8')); } catch (e) { /* new file */ } J.seed = SD; const k = OLD ? 'first_design' : 'this_design'; J[k] = Object.assign(J[k] || {}, VAL); fs.writeFileSync(F, JSON.stringify(J, null, 1) + '\n'); }
  say(`\n${misses ? misses + ' target(s) missed' : 'all targets met'}; ${((Date.now() - t00) / 1000).toFixed(0)} s`);
}
