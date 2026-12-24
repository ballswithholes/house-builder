'use strict';
/* node design-v4/growth2/data/build-results.js : puts the tables of results.json into DESIGN.md between <!--R:name--> and <!--/R--> */
const fs = require('fs'), path = require('path'), F = path.join(__dirname, '../DESIGN.md'), R = JSON.parse(fs.readFileSync(path.join(__dirname, '../results.json'), 'utf8'));
const pm = (a, e) => a === null || a === undefined ? '–' : `${a} ±${e}`, tab = (h, rows) => [`| ${h.join(' | ')} |`, `|${h.map(() => '---').join('|')}|`, ...rows.map(r => `| ${r.join(' | ')} |`)].join('\n'), n = x => x === null || x === undefined ? '–' : x.toLocaleString('en-US');
const SK = ['random', 'casual', 'careful', 'expert'], ST = [['conqueror', 'Conqueror'], ['trader', 'Trader'], ['scholar', 'Scholar'], ['diplomat', 'Diplomat'], ['mixed', '**Mixed**']], S = R.styles, sign = x => (x > 0 ? '+' : '') + x;
const T = {
  ladder: tab(['Player', 'Wins, %', 'Year of the win', 'Destroyed, %', 'Trial tests failed, %', 'Income a month, year 10'], ['idle', ...SK].map(k => { const r = R.ladder[k]; return [k, pm(r.win, r.err), r.year ?? '–', r.destroyed, r.tests === 0 || k === 'idle' ? '–' : r.trialFail, n(r.income10)]; })),
  styles: tab(['Wins, %', ...SK, 'Year (careful)', 'Soldiers, year 15 (careful)'], ST.map(([k, t]) => [t, ...SK.map(s => pm(S[`${k} ${s}`].win, S[`${k} ${s}`].err)), S[`${k} careful`].year, n(S[`${k} careful`].men15)])),
  steps: tab(['Wins, %', '1 坦途', '2 顺势', '3 均势', '4 艰难', '5 绝境'], SK.map(k => [k, ...[1, 2, 3, 4, 5].map(i => pm(R.steps[k]['step ' + i], R.steps[k]['err ' + i]))])),
  starts: tab(['Wins, %', '190', '200', '208', '221', '257', 'World map'], SK.map(k => [k, ...['c190', 'c200', 'c208', 'c221', 'c257', 'world'].map(i => R.periods[k][i])])),
  tests: R.tests ? tab(['Test', 'Wins, %', 'Year', 'Destroyed, %', 'Trade profit per caravan against own judgement'], Object.entries(R.tests).map(([k, r]) => [k, pm(r.win, r.err), r.year ?? '–', r.destroyed, /own judgement$/.test(k) ? '–' : `${sign(r.tripDiff)} % ±${r.tripDiffErr}`])) : null,
  decisions: R.decisions ? tab(['Made at random', 'Wins, %', 'Year', 'Destroyed, %', 'Income a month, year 10'], Object.entries(R.decisions).map(([k, r]) => [k, pm(r.win, r.err), r.year, r.destroyed, n(r.income10)])) : null,
  fixes: R.fixes ? tab(['Switched off', 'Random wins, %', 'Careful wins, %', 'Gap', 'Mixed, careful, %'], Object.entries(R.fixes).map(([k, r]) => [k, pm(r.random, r['random err']), pm(r.careful, r['careful err']), (r.careful - r.random).toFixed(1), pm(r['mixed careful'], r['mixed err'])])) : null
};
let s = fs.readFileSync(F, 'utf8'), k = 0; for (const [q, v] of Object.entries(T)) if (v) s = s.replace(new RegExp(`<!--R:${q}-->[\\s\\S]*?<!--/R-->`), () => { k++; return `<!--R:${q}-->\n${v}\n<!--/R-->`; }); fs.writeFileSync(F, s); console.log(k, 'tables');
if (process.argv[2] === '--print') console.log(Object.entries(T).map(([a, b]) => `## ${a}\n${b}`).join('\n\n'));
