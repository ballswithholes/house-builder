'use strict';
// node pack.js <out folder> : the prototype as a page of its own (index.html at the top, every path relative)
const fs = require('fs'), path = require('path'), HERE = __dirname, WEB = path.join(HERE, '../..'), OUT = path.resolve(process.argv[2] || 'site');
if (fs.existsSync(OUT) && fs.readdirSync(OUT).length && !fs.existsSync(path.join(OUT, 'pack4.txt'))) { console.error('not empty and not mine: ' + OUT); process.exit(1); }
fs.rmSync(OUT, { recursive: true, force: true }); const cp = (a, b) => { const t = path.join(OUT, b); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.copyFileSync(a, t); };
let html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8'); const map = u => u.replace(/^\.\.\/battle3\/proto\//, 'base/').replace(/^\.\.\/\.\.\//, '').replace(/^([a-z]+\.(js|css))$/, 'b4/$1');
html = html.replace(/(src|href)="([^"]+)"/g, (m, k, u) => { cp(path.join(HERE, u), map(u)); return `${k}="${map(u)}"`; }).replace("window.BP_ROOT = window.BP_ROOT || '../../';", "window.BP_ROOT = './'; window.RT_ART = 'base/a/';"); fs.writeFileSync(path.join(OUT, 'index.html'), html); fs.writeFileSync(path.join(OUT, 'pack4.txt'), 'made by pack.js\n');
for (const f of ['ground', 'trees', 'props']) cp(path.join(HERE, '../battle3/proto/a', f + '.js'), 'base/a/' + f + '.js'); for (const f of ['art/city/mat-c.js', 'art/city/folk-c.js', 'js/city3d-kit.js', 'js/city3d.js', 'js/city3d-lands.js', 'js/music-world.js', 'js/music-suites-gen.js', 'js/voice-data.js', 'js/voice.js', 'js/voice-cry.js']) cp(path.join(WEB, f), f);
const css = fs.readFileSync(path.join(WEB, 'css/fonts.css'), 'utf8'); for (const f of fs.readdirSync(path.join(WEB, 'fonts'))) if (css.includes(f) && f.endsWith('.woff2')) cp(path.join(WEB, 'fonts', f), 'fonts/' + f);
for (const f of fs.readdirSync(path.join(WEB, 'fonts/licenses'))) cp(path.join(WEB, 'fonts/licenses', f), 'fonts/licenses/' + f);
for (const f of fs.readdirSync(path.join(HERE, 'icons'))) if (/^scene-.*\.webp$/.test(f)) cp(path.join(HERE, 'icons', f), 'icons/' + f); cp(path.join(HERE, 'skin/flags.js'), 'skin/flags.js');
const big = fs.readFileSync(path.join(HERE, 'legion.js'), 'utf8').match(/const SHU = [^;]*;|const WEI = [^;]*;/g).join(' ');
for (const i of new Set(big.match(/\['[a-z]+', '(shield|spear|bow|horse)'\]/g).map(q => q.split("'")[1]))) for (const v of ['-s', '-f']) cp(path.join(WEB, 'art/ch', i + v + '.webp'), 'art/ch/' + i + v + '.webp');
let n = 0, b = 0; const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { n++; b += fs.statSync(p).size; } } }; walk(OUT); console.log(n + ' files, ' + (b / 1e6).toFixed(1) + ' MB');
