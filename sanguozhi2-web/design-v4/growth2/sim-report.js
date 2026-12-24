'use strict';
/* Runs many campaigns of sim.js on two child processes, prints the tables of DESIGN.md and writes results.json.
   Used through sim.js; see the header there for the commands and options. */
const cp = require('child_process'), fs = require('fs'), path = require('path');
const S = require('./sim.js'), { mean, median } = S;

// 36 rulers that cover every start and every difficulty step
const SAMPLE = { c190: 'liubei taoqian cao sunjian liubiao mateng zhanglu kongrong gongsun dong', c200: 'liubei cao sunjian mateng zhanglu', c208: 'liubei sunjian cao hanxuan mateng', c221: 'liubei sunjian gaoding', c257: 'liubei zhugedan', world: 'liubiao goguryeo yamatai kushan parthia aksum xiongnu osroene marcomanni shixie cao' };
const LIST = Object.entries(SAMPLE).flatMap(([sc, l]) => l.split(' ').map(p => [sc, p]));
const QUICK = [0, 2, 6, 10, 13, 15, 18, 20, 23, 28, 31].map(i => LIST[i]);
const STY = ['conqueror', 'trader', 'scholar', 'diplomat', 'mixed'], SKILL = ['idle', 'random', 'casual', 'careful', 'expert'];

// one kind of decision made at random while everything else is played as usual: which method of Campaign decides it
const KINDS = { 'who holds which post': ['jobs'], 'buildings and callings': ['build', 'planCity'], 'trade routes': ['vans'], techniques: ['research'], diplomacy: ['envoys'], 'troops and spending': ['army', 'spend', 'works', 'settle'], 'when and whom to attack': ['war'], 'skill in battle': ['tactics'], 'choice of road and preparing the trial': ['victory'] };
function guess(methods) { const P = S.Campaign.prototype, old = {}; for (const m of methods) { const o = old[m] = P[m]; P[m] = function (f, ...a) { if (!f.me) return o.call(this, f, ...a); const k = f.k; f.k = 1; try { return o.call(this, f, ...a); } finally { f.k = k; } }; } return () => Object.assign(P, old); }

const won = r => !!r.how && r.how !== 'destroyed' && r.how !== 'lost';
function play(a) {
  const undo = a.guess ? guess(KINDS[a.guess]) : null; const out = []; for (const [sc, player] of a.list) for (let s = 1; s <= a.seeds; s++) {
    const c = new S.Campaign({ sc, player, style: a.style, skill: a.skill, seed: a.from + s, years: a.years, full: a.full, ...a.opt }).run(), P = c.P;
    out.push({ sc, player, step: P.step, how: c.end ? c.end.how : null, t: c.end ? c.end.t / 12 : null, y: c.years.map(y => y && { inc: y.inc, trade: y.trade, men: y.men, reach: y.reach, cities: y.cities, pile: y.pile, over: y.over, same: y.same, tech: y.tech }), alive: c.world.map(w => w.alive), closed: c.closed.size, tests: P.st.tests, fail: P.st.fail, trips: c.tripMon ? c.tripSum / c.tripMon : null, exile: P.exile });
  } if (undo) undo(); return out;
}
if (process.argv[2] === '--child') process.on('message', a => process.send(play(a)));

// ---------------------------------------------------------------- running --
function batch(jobs, o, label) {
  return new Promise(done => { const out = new Array(jobs.length); let i = 0, n = 0; const kids = []; if (!jobs.length) return done(out);
    const t0 = Date.now(); for (let w = 0; w < Math.min(o.jobs, jobs.length); w++) { const k = cp.fork(__filename, ['--child']); let cur; kids.push(k); const next = () => { if (i >= jobs.length) return k.kill(); cur = i++; k.send(jobs[cur]); };
      k.on('message', m => { out[cur] = m; n++; if (process.stderr.isTTY || o.verbose) process.stderr.write(`\r${label} ${n}/${jobs.length} `); if (n === jobs.length) { if (process.stderr.isTTY || o.verbose) process.stderr.write(` ${((Date.now() - t0) / 1000).toFixed(0)} s\n`); done(out); } next(); }); next(); } });
}
const f1 = x => x === null || !isFinite(x) ? null : +x.toFixed(1), pc = l => l.length ? 100 * mean(l.map(r => won(r) ? 1 : 0)) : NaN, se = l => { const p = pc(l) / 100; return l.length ? 100 * Math.sqrt(p * (1 - p) / l.length) : NaN; };
const at = (rs, y, k, only) => mean(rs.map(r => r.y[y - 1]).filter(z => z && !(only && z.over)).map(z => z[k]).filter(x => x !== null && isFinite(x)));
function row(rs) { const w = rs.filter(won), by = {}; w.forEach(r => by[r.how] = (by[r.how] || 0) + 1);
  return { win: f1(pc(rs)), err: f1(se(rs)), destroyed: f1(100 * mean(rs.map(r => r.how === 'destroyed' ? 1 : 0))), rivalWon: f1(100 * mean(rs.map(r => r.how === 'lost' ? 1 : 0))), year: f1(median(w.map(r => r.t))), by: Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round(100 * v / w.length)}`).join(', '), income10: Math.round(at(rs, 10, 'inc')) || null, men10: Math.round(at(rs, 10, 'men')) || null, men15: Math.round(at(rs, 15, 'men')) || null, reach15: Math.round(at(rs, 15, 'reach')) || null, pile5: f1(at(rs, 5, 'pile', 1)), pile10: f1(at(rs, 10, 'pile', 1)), pile15: f1(at(rs, 15, 'pile', 1)), same20: f1(100 * at(rs, 20, 'same')), trialFail: f1(100 * mean(rs.filter(r => r.tests).map(r => r.fail / r.tests))), trip: f1(mean(rs.filter(r => r.trips !== null).map(r => r.trips))), n: rs.length }; }
const table = (t, rows) => { console.log(`\n== ${t}`); console.table(rows); };

async function main(argv) {
  const o = { seeds: 0, from: 2000, years: 25, jobs: 2, verbose: false }; const words = []; for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) { const k = argv[i].slice(2); if (k === 'verbose') o.verbose = true; else o[k] = +argv[++i]; } else words.push(argv[i]);
  if (words[0] === 'one') { const [, style = 'trader', skill = 'careful', sc = 'c190', player = 'liubiao', seed = '1'] = words; const c = new S.Campaign({ sc, player, style, skill, seed: +seed, log: true, years: o.years }).run(); console.log(c.diary.join('\n')); console.log(c.end || 'no end in ' + o.years + ' years'); console.table(c.years.map(y => y && { cities: y.cities, tax: y.tax | 0, trade: y.trade | 0, gold: y.gold | 0, men: y.men | 0, reach: y.reach | 0, tech: y.tech, insights: y.ins, culture: y.cult | 0, houses: y.posts, pacts: y.pacts, prestige: y.pres | 0, boons: y.boon, hands: y.hands })); return; }
  const quick = words[0] === 'quick', all = !words.length || quick, want = k => all && !(quick && !['ladder'].includes(k)) || words.includes(k); const file = path.join(__dirname, 'results.json'); let R = {}; try { if (!all) R = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { /* first run */ }
  const list = quick ? QUICK : LIST, seeds = (n) => o.seeds || (quick ? 1 : n), J = (style, skill, n, opt = {}, l = list, full = true) => ({ style, skill, list: l, seeds: seeds(n), from: o.from, years: o.years, full, opt }); const t0 = Date.now();
  R.about = { campaign: `${o.years} years, Normal`, starts: list.length, firstSeed: o.from + 1, note: 'win = per cent of campaigns won; err = standard error in points; year = median year of the win; pile = months of income lying in the treasury before the win; same20 = likeness of a realm\'s cities in year 20 (100 = all alike); men = soldiers under arms; reach = soldiers × quality + allies + hired men; trip = profit per caravan and month' };

  if (want('ladder') || want('styles')) {
    const cells = [['mixed', 'idle']]; for (const st of STY) for (const sk of SKILL.slice(1)) cells.push([st, sk]); const out = await batch(cells.map(([st, sk]) => sk === 'idle' ? J('idle', 'idle', 4) : J(st, sk, 6)), o, 'ladder and styles');
    const rows = {}, by = {}, step = {}, start = {}; cells.forEach(([st, sk], i) => { const k = sk === 'idle' ? 'idle' : `${st} ${sk}`; rows[k] = row(out[i]); (by[sk] = by[sk] || []).push(...out[i]); });
    R.styles = rows; R.ladder = Object.fromEntries(SKILL.map(k => [k, row(by[k])])); for (const sk of SKILL.slice(1)) { step[sk] = {}; start[sk] = {}; for (let s = 1; s <= 5; s++) { const l = by[sk].filter(r => r.step === s); step[sk]['step ' + s] = f1(pc(l)); step[sk]['err ' + s] = f1(se(l)); } for (const sc of Object.keys(S.STARTS)) start[sk][sc] = f1(pc(by[sk].filter(r => r.sc === sc))); }
    R.steps = step; R.periods = start; table('Players: the ladder of effort', Object.fromEntries(Object.entries(R.ladder).map(([k, r]) => [k, { win: r.win, err: r.err, destroyed: r.destroyed, rivalWon: r.rivalWon, year: r.year, income10: r.income10, pile10: r.pile10, trialFail: r.trialFail, trip: r.trip, n: r.n }])));
    table('Styles', Object.fromEntries(Object.entries(rows).map(([k, r]) => [k, { win: r.win, err: r.err, destroyed: r.destroyed, year: r.year, by: r.by, income10: r.income10, men15: r.men15, reach15: r.reach15, pile10: r.pile10, same20: r.same20 }]))); table('Wins by difficulty step', step); table('Wins by start', start);
    if (rows['conqueror careful'] && rows['trader careful']) { R.troops = { 'men year 15, conqueror / trader': f1(rows['conqueror careful'].men15 / rows['trader careful'].men15), 'reach year 15, conqueror / trader': f1(rows['conqueror careful'].reach15 / rows['trader careful'].reach15) }; console.log(R.troops); }
  }
  if (want('tests')) {
    const T = [['careful, own judgement', 'trader', 'careful', {}, 8], ['careful, but follows the trade adviser blindly', 'trader', 'careful', { trade: 'adviser' }, 8], ['careful, but ignores rumours', 'trader', 'careful', { noRumours: true }, 8], ['careful, but always the same route', 'trader', 'careful', { routes: 'repeat' }], ['careful, everything on standing orders', 'trader', 'careful', { auto: true }, 8], ['mixed, own judgement', 'mixed', 'careful', {}, 8], ['mixed, everything on standing orders', 'mixed', 'careful', { auto: true }, 8], ['casual (★ everywhere)', 'trader', 'casual', {}],
      ['one opening: markets first', 'trader', 'careful', { opening: 'market' }], ['one opening: farms first', 'trader', 'careful', { opening: 'farm' }], ['one opening: academies first', 'trader', 'careful', { opening: 'acad' }], ['one opening: smithies first', 'trader', 'careful', { opening: 'smith' }], ['no defence at all', 'trader', 'careful', { noDefence: true }], ['conqueror, own judgement', 'conqueror', 'careful', {}, 8], ['conqueror who builds only smithies, camps and walls', 'conqueror', 'careful', { noEconomy: true }], ['conqueror who builds nothing', 'conqueror', 'careful', { noBuild: true }, 8]];
    const out = await batch(T.map(t => J(t[1], t[2], t[4] || 4, t[3])), o, 'tests'); R.tests = Object.fromEntries(T.map((t, i) => [t[0], row(out[i])]));
    // trip profit against own judgement, ruler by ruler, with its error
    T.forEach((t, i) => { const base = out[T.findIndex(x => x[1] === t[1])], by = l => { const m = {}; for (const q of l) if (q.trips !== null) (m[q.sc + q.player] = m[q.sc + q.player] || []).push(q.trips); return m; }, a = by(out[i]), b = by(base), d = Object.keys(b).filter(k => a[k]).map(k => mean(a[k]) - mean(b[k])), m = mean(d), z = mean(base.map(q => q.trips).filter(x => x !== null)); Object.assign(R.tests[t[0]], { tripDiff: f1(100 * m / z), tripDiffErr: f1(100 * Math.sqrt(mean(d.map(x => (x - m) ** 2)) / d.length) / z) }); }); table('Tests: can one trick win, does the helper play the game', Object.fromEntries(Object.entries(R.tests).map(([k, r]) => [k, { win: r.win, err: r.err, destroyed: r.destroyed, year: r.year, income10: r.income10, trip: r.trip, 'trip against own %': r.tripDiff, '±': r.tripDiffErr, n: r.n }])));
  }
  if (want('decisions')) {
    const K = [null, ...Object.keys(KINDS)], cells = K.flatMap(k => STY.map(st => [k, st])), out = await batch(cells.map(([k, st]) => ({ ...J(st, 'careful', 2), guess: k })), o, 'decisions'); R.decisions = {};
    for (const k of K) { const x = row(out.filter((_, i) => cells[i][0] === k).flat()); R.decisions[k || 'nothing: careful throughout'] = { win: x.win, err: x.err, destroyed: x.destroyed, year: x.year, income10: x.income10, n: x.n }; } table('What each kind of decision is worth: careful play, but this one is made at random', R.decisions);
  }
  if (want('fixes')) {
    const F = [['everything as designed', {}], ['cities all alike (no stars)', { fit: 1 }], ['no supply lines', { line: 1 }], ['no insights', { insight: 1 }], ['no good judgement', { star: 1 }], ['no two hands', { hands: 1 }], ['no tests in the Year of Trial', { tests: 1 }], ['old taxes', { tax: 1 }], ['all of these', { fit: 1, line: 1, insight: 1, star: 1, hands: 1, tests: 1, tax: 1 }]];
    const FS = ['conqueror', 'trader', 'mixed'], SK = ['random', 'careful'], cells = F.flatMap(f => SK.flatMap(sk => FS.map(st => [f, sk, st]))), out = await batch(cells.map(([f, sk, st]) => J(st, sk, 1, { off: f[1] }, list, false)), o, 'fixes'); R.fixes = {};
    for (const f of F) { const g = sk => out.filter((_, i) => cells[i][0] === f && cells[i][1] === sk).flat(), r = {}; for (const sk of SK) { const l = g(sk); r[sk] = f1(pc(l)); r[sk + ' err'] = f1(se(l)); r[sk + ' year'] = f1(median(l.filter(won).map(x => x.t))); } const m = out.filter((_, i) => cells[i][0] === f && cells[i][1] === 'careful' && cells[i][2] === 'mixed').flat(); r['mixed careful'] = f1(pc(m)); r['mixed err'] = f1(se(m)); R.fixes[f[0]] = r; } table('What each fix does (wins in per cent when it is switched off)', R.fixes);
  }
  if (want('starts')) {
    const l = Object.keys(S.STARTS).flatMap(sc => S.start(sc).factions.map(f => [sc, f.key])), out = await batch(STY.map(st => J(st, 'careful', 2, {}, l, false)), o, 'every ruler'); R.rulers = {}; const flat = out.flat();
    for (const [sc, p] of l) { const x = flat.filter(r => r.sc === sc && r.player === p), best = STY.map((st, i) => [st, pc(out[i].filter(r => r.sc === sc && r.player === p))]).sort((a, b) => b[1] - a[1])[0]; (R.rulers[sc] = R.rulers[sc] || {})[p] = { step: x[0].step, win: f1(pc(x)), best: best[0], bestWin: f1(best[1]) }; }
    const rows = {}; for (const sc in R.rulers) for (let s = 1; s <= 5; s++) { const v = Object.values(R.rulers[sc]).filter(r => r.step === s); if (v.length) rows[`${sc} step ${s}`] = { rulers: v.length, win: f1(mean(v.map(r => r.win))), lowest: Math.min(...v.map(r => r.win)), highest: Math.max(...v.map(r => r.win)), 'best style of the weakest': Math.min(...v.map(r => r.bestWin)) }; }
    R.rulerStyles = Object.fromEntries(STY.map((st, i) => [st, { win: f1(pc(out[i])), err: f1(se(out[i])), year: f1(median(out[i].filter(won).map(r => r.t))) }])); console.table(R.rulerStyles);
    R.rulerSummary = rows; const never = Object.entries(R.rulers).flatMap(([sc, g]) => Object.entries(g).filter(([, r]) => r.win === 0).map(([p]) => `${sc} ${p}`)); R.neverWon = never; table('Every ruler, careful player, ten campaigns each', rows); console.log('never won in ten:', never.join(', ') || 'nobody');
  }
  if (want('world')) {
    const W = [['c190', 'hanfu'], ['c200', 'zhaowei'], ['c208', 'zhaofan'], ['c221', 'zhiyuan'], ['c257', 'zhugedan'], ['world', 'liubiao'], ['world', 'roma'], ['world', 'kushan']], out = await batch(W.map(w => J('idle', 'idle', 10, { watch: true }, [w], true)), o, 'the world without a player'); R.world = Object.fromEntries(W.map((w, i) => { const a = y => f1(mean(out[i].map(r => r.alive[y - 1]).filter(x => x !== undefined))); return [`${w[0]} ${w[0] === 'world' ? 'around ' + w[1] : ''}`.trim(), { rulers: S.view(w[0], w[1]).factions.length, 'year 5': a(5), 'year 10': a(10), 'year 20': a(20) }]; })); table('Rulers still alive when the player does nothing', R.world);
  }
  if (quick) { console.log(`\nquick mode: ${((Date.now() - t0) / 1000).toFixed(0)} s; results.json is left alone, errors are large`); return; }
  fs.writeFileSync(file, JSON.stringify(R, null, 1)); console.log(`\nresults.json written after ${((Date.now() - t0) / 60000).toFixed(1)} min`);
}
module.exports = { main };
