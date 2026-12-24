'use strict';
/* node design-v4/growth2/data/build-doc.js : puts the current tables into IMPLEMENTATION.md between <!--T:name--> and <!--/T--> */
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'); const F = path.join(__dirname, '../IMPLEMENTATION.md'); const run = f => execFileSync('node', [path.join(__dirname, f), '--md'], { encoding: 'utf8' }).trim().split('\n');
const mat = run('build-materials.js'); const rows = mat.filter(l => l.startsWith('| `')), units = mat.filter(l => /^\| [a-z]+ \|/.test(l)); const M = JSON.parse(fs.readFileSync(path.join(__dirname, 'materials.json'), 'utf8')), X = JSON.parse(fs.readFileSync(path.join(__dirname, 'text.json'), 'utf8'));
const cell = l => l.split('|').slice(1, -1).map(x => x.trim());
const T = {
  balance: run('build-balance.js').join('\n').replace(/^\*\*(.*?)\*\* — `(.*?)`$/gm, '**$1** (`$2`)'),
  materials: ['| Id | Name | English | Unit | From | Smithy work | Smithy Lv | Buy / sell, g |', '|---|---|---|---|---|---|---|---|', ...rows].join('\n'),
  units: ['| Unit | Equipment | Made from (raw) | Fine equipment, per set |', '|---|---|---|---|', ...units.map(l => { const [u, a, b] = cell(l); return `| \`${u}\` ${X['u.' + u][0]} ${X['u.' + u][1]} | ${a} | ${b} | ${Object.entries(M.units[u].fine).map(([k, n]) => n + ' ' + M.materials[k].en.toLowerCase()).join(', ')} |`; })].join('\n')
};
let s = fs.readFileSync(F, 'utf8'); for (const [k, v] of Object.entries(T)) s = s.replace(new RegExp(`<!--T:${k}-->[\\s\\S]*?<!--/T-->`), () => `<!--T:${k}-->\n${v}\n<!--/T-->`); fs.writeFileSync(F, s); console.log(s.split('\n').length, 'lines', Object.keys(T).join(' '));
