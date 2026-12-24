'use strict';
// node pack.js <out folder> : the prototype as a page of its own (index.html at the top, every path relative)
const fs = require('fs'), path = require('path'), HERE = __dirname, WEB = path.join(HERE, '../../..'), OUT = path.resolve(process.argv[2] || 'site');
if (fs.existsSync(OUT) && fs.readdirSync(OUT).length && !fs.existsSync(path.join(OUT, 'proto.txt'))) { console.error('not empty and not mine: ' + OUT); process.exit(1); }
fs.rmSync(OUT, { recursive: true, force: true });
const cp = (a, b) => { const t = path.join(OUT, b); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.copyFileSync(a, t); };
let html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
const map = u => u.startsWith('../../../') ? u.slice(9) : u.startsWith('../') ? 'rules/' + u.slice(3) : u;
html = html.replace(/(src|href)="([^"]+)"/g, (m, k, u) => { cp(path.join(HERE, u), map(u)); return k + '="' + map(u) + '"'; });
html = html.replace('<title>Battle Prototype</title>', '<title>The Battlefield</title>\n<meta name="claude:search" content="A battle prototype for a Three Kingdoms strategy game, played in the browser. Draw orders by dragging generals over a painted field and press the seal to play ten seconds, or switch to 3D and fight the same battle in real time. Four scenes, city sieges, big finishing moves, and a run of eight battles where heroes join your band. English and Chinese.">')
  .replace('<script src="vendor/', '<script>window.BP_ROOT = "./"; window.BP_PACK = u => u.replace(/^a\\/(fig|pose)\\/([a-z0-9]+)(-ride)?\\.js$/, "a/p/$2.js");</script>\n<script src="pics.js"></script>\n<script src="vendor/');
fs.writeFileSync(path.join(OUT, 'index.html'), html); fs.writeFileSync(path.join(OUT, 'proto.txt'), 'made by pack.js\n');
const walk = (d, t, ok) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name), q = t + '/' + e.name; if (e.isDirectory()) walk(p, q, ok); else if (!ok || ok(e.name)) cp(p, q); } };
walk(path.join(HERE, 'a'), 'a', f => !/^(fig|pose)$/.test(f)); for (const d of ['fig', 'pose']) fs.rmSync(path.join(OUT, 'a', d), { recursive: true, force: true });
// a person's figure and poses in one file; the small portraits and the treasures in one file
const per = {}, pics = {}; for (const d of ['fig', 'pose']) for (const f of fs.readdirSync(path.join(HERE, 'a', d))) (per[f.replace(/(-ride)?\.js$/, '')] = per[f.replace(/(-ride)?\.js$/, '')] || []).push(fs.readFileSync(path.join(HERE, 'a', d, f), 'utf8'));
fs.mkdirSync(path.join(OUT, 'a/p')); for (const k in per) fs.writeFileSync(path.join(OUT, 'a/p', k + '.js'), per[k].join('\n;\n')); const pic = (k, f) => { pics[k] = fs.readFileSync(path.join(WEB, f)).toString('base64'); };
const src = fs.readdirSync(HERE).filter(f => f.endsWith('.js') && f !== 'pack.js' && f !== 'sim.js').map(f => fs.readFileSync(path.join(HERE, f), 'utf8')).join('\n');
const ids = fs.readdirSync(path.join(HERE, 'a/fig')).map(f => f.replace('.js', '')).filter(i => fs.existsSync(path.join(WEB, 'art/ch', i + '-f.webp')));
for (const i of ids) { cp(path.join(WEB, 'art/ch', i + '-f.webp'), 'art/ch/' + i + '-f.webp'); pic('s/' + i, 'art/ch/' + i + '-s.webp'); }
for (const f of fs.readdirSync(path.join(WEB, 'art/it'))) if (new RegExp("'" + f.replace('.webp', '') + "'").test(src) || new RegExp('\\b' + f.replace('.webp', '') + ':').test(src)) pic('i/' + f.replace('.webp', ''), 'art/it/' + f);
fs.writeFileSync(path.join(OUT, 'pics.js'), '// small portraits (s/) and treasures (i/)\n(function () { const D = {\n' + Object.keys(pics).map(k => '  "' + k + '": "' + pics[k] + '"').join(',\n') + '\n}, P = window.BP_PICS = {}; for (const k in D) { const b = atob(D[k]), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); P[k] = URL.createObjectURL(new Blob([a], { type: "image/webp" })); } })();\n');
for (const f of ['icons', 'title-bg', 'scen-classic', 'scen-world']) cp(path.join(WEB, 'art', f + '.webp'), 'art/' + f + '.webp');
for (const f of fs.readdirSync(path.join(WEB, 'art/city'))) if (/^(folk|mat|prop)-/.test(f)) cp(path.join(WEB, 'art/city', f), 'art/city/' + f);
for (const f of ['city3d-kit', 'city3d', 'city3d-lands', 'music-world', 'music-suites-gen', 'voice-data', 'voice']) cp(path.join(WEB, 'js', f + '.js'), 'js/' + f + '.js');
const css = fs.readFileSync(path.join(WEB, 'css/fonts.css'), 'utf8'); for (const m of css.matchAll(/url\("\.\.\/(fonts\/[^"]+)"\)/g)) cp(path.join(WEB, m[1]), m[1]);
const all = []; const ls = (d, t) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) ls(path.join(d, e.name), t + e.name + '/'); else if (e.name !== 'proto.txt') all.push([t + e.name, fs.statSync(path.join(d, e.name)).size]); }; ls(OUT, '');
console.log(all.length, 'files', (all.reduce((a, b) => a + b[1], 0) / 1048576).toFixed(1), 'MB; largest', all.sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x.join(' ')).join(', '), '; people', ids.length);
