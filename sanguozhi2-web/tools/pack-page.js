'use strict';
/* node tools/pack-page.js <out folder> : the whole game as a page of at most 512 files (the limit of an artifact), with the real-time battle.
   Writes only what is made new (bundles, index.html, battle/) into the folder, and <out>/site.json = { served path: file on this disk }. Everything else is served from where it is.
     1  code: runs of ordinary files in a few bundles; files that look up their own address stay alone
     2  city pictures: three sizes of a people to a file; skies in one; portraits 40 small or 4 large to a file
     3  mp3 voices five to a file
     4  battle/: its code, bodies and icons in three files, land in one; the city and the faces are the ones of the game
   The game finds its way by SG.BUNDLE, the battle by BP_PACK. */
const fs = require('fs'), path = require('path'), WEB = path.join(__dirname, '..'), OUT = path.resolve(process.argv[2] || ''); if (!process.argv[2]) { console.error('node tools/pack-page.js <out folder>'); process.exit(1); }
if (fs.existsSync(OUT) && fs.readdirSync(OUT).length && !fs.existsSync(path.join(OUT, 'site.json'))) { console.error('not empty and not mine: ' + OUT); process.exit(1); } fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, 'site.json'), '{}');
const rd = f => fs.readFileSync(path.join(WEB, f), 'utf8'), size = f => fs.statSync(path.join(WEB, f)).size, B = {}, files = {}, made = [], put = (name, s) => { const p = path.join(OUT, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); if (!made.includes(name)) made.push(name); };
let html = rd('index.html').replace('</title>', '</title>\n<meta name="claude:search" content="A strategy game about the Three Kingdoms, played in the browser. Pick a ruler, develop cities, recruit officers and command real-time 3D battles and sieges on a painted map of ancient China or of the whole ancient world. English and Chinese.">');

// ---- what the page needs
const add = f => { if (fs.existsSync(path.join(WEB, f))) files[f] = f; else console.log('MISSING', f); }, walk = d => fs.readdirSync(path.join(WEB, d), { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]));
for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) if (!/^(https?:|data:|#)/.test(m[1])) add(m[1].split('?')[0]);
const JS = fs.readdirSync(path.join(WEB, 'js')).filter(f => f.endsWith('.js')); for (const f of JS) if (!files['js/' + f]) { if (JS.some(g => g !== f && rd('js/' + g).includes(f))) add('js/' + f); else console.log('not used:', f); }
for (const k of Object.keys(files)) if (k.endsWith('.css')) for (const m of rd(k).matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) if (!/^(https?:|data:|#)/.test(m[1])) add(path.posix.normalize(path.posix.join(path.posix.dirname(k), m[1])));
for (const d of ['voice', 'voice/mp3']) for (const f of fs.readdirSync(path.join(WEB, d))) if (f.endsWith('.js')) add(d + '/' + f); for (const f of walk('art')) add(f);

// ---- 1 code
const solo = new Set(JS.filter(f => rd('js/' + f).includes('currentScript')).map(f => 'js/' + f)); let n = 0, run = [], sum = 0, out = '', last = 0;
const flush = () => { if (!run.length) return ''; const name = 'js/all' + (n++) + '.js'; put(name, run.map(f => '/* ==== ' + f + ' ==== */\n' + rd(f)).join('\n;\n')); for (const f of run) delete files[f]; run = []; sum = 0; return '<script src="' + name + '"></script>\n'; };
for (const m of html.matchAll(/<script[^>]*src="([^"]+)"[^>]*><\/script>\s*/g)) { out += html.slice(last, m.index).trim() ? flush() + html.slice(last, m.index) : ''; last = m.index + m[0].length; const f = m[1]; if (!f.startsWith('js/') || solo.has(f)) { out += flush() + '<script src="' + f + '"></script>\n'; continue; } const s = size(f); if (sum + s > 3e6) out += flush(); run.push(f); sum += s; } out += flush() + html.slice(last);
// ---- 2 pictures
const pack = (name, L) => { put(name + '.js', L.map(f => rd(f + '.js')).join('\n;\n')); for (const f of L) { B[f] = name; delete files[f + '.js']; } };
for (const k of new Set(fs.readdirSync(path.join(WEB, 'art/city')).map(f => (f.match(/^([a-z]+)[123]\.js$/) || [])[1]).filter(Boolean))) { pack('art/city/' + k + '-all', [1, 2, 3].map(i => `art/city/${k}${i}`).concat(`art/city/people-${k}`)); pack('art/city/' + k + '-solid', [`art/city/mat-${k}`, `art/city/folk-${k}`]); }
pack('art/city/env/skies', fs.readdirSync(path.join(WEB, 'art/city/env')).filter(f => /^sky-/.test(f)).map(f => 'art/city/env/' + f.slice(0, -3)));
const CK = fs.readdirSync(path.join(WEB, 'art/ch')).filter(f => f.endsWith('-s.webp')).map(f => f.slice(0, -7)), b64 = f => fs.readFileSync(path.join(WEB, f)).toString('base64');
for (const [suf, per] of [['-s', 40], ['-f', 4]]) for (let i = 0; i * per < CK.length; i++) { const name = 'art/ch/all' + suf + i, L = CK.slice(i * per, i * per + per).filter(k => files['art/ch/' + k + suf + '.webp']); put(name + '.js', L.map(k => `SG.PaintChar.putFace(${JSON.stringify(k + suf)},"data:image/webp;base64,${b64('art/ch/' + k + suf + '.webp')}");`).join('\n')); for (const k of L) { B['art/ch/' + k + suf] = name; delete files['art/ch/' + k + suf + '.webp']; } }
// ---- 3 voices
const V = fs.readdirSync(path.join(WEB, 'voice/mp3')).filter(f => f.endsWith('.js')); for (let i = 0; i < V.length; i += 5) { const name = 'voice/mp3/b' + (i / 5) + '.js', L = V.slice(i, i + 5).map(f => 'voice/mp3/' + f); put(name, L.map(rd).join('\n;\n')); for (const f of L) { B[f] = name; delete files[f]; } }
put('index.html', out.replace(/(<script src="js\/all0\.js">)/, '<script>window.SG=window.SG||{};SG.BUNDLE=' + JSON.stringify(B) + '</script>\n$1'));

// ---- 4 the battle
{
  let h = rd('battle/index.html'); const at = u => path.posix.normalize(path.posix.join('battle', u)), P = {}; let k = 0, L = [], z = 0, first = 1; const file = () => { if (!L.length) return ''; const name = 'code' + (k++) + '.js'; put('battle/' + name, L.map(f => '/* ==== ' + f + ' ==== */\n' + rd(f)).join('\n;\n')); L = []; z = 0; return '<script src="' + name + '"></script>\n'; };
  const extra = ['js/city3d-kit.js', 'js/city3d.js', 'js/city3d-lands.js', 'js/music-world.js', 'js/music-suites-gen.js', 'js/voice-data.js', 'js/voice.js', 'js/voice-cry.js', 'design-v4/battle4/skin/flags.js'].filter(f => fs.existsSync(path.join(WEB, f)));
  h = h.replace(/<script src="([^"]+)"><\/script>\s*/g, (m, u) => { const f = at(u); if (f.startsWith('vendor/')) return m; if (rd(f).includes('currentScript')) return file() + m; let o = ''; const s = size(f); if (z && z + s > 4e6) o = file(); L.push(f); z += s; if (f.endsWith('/real.js')) o += file(); return o; });
  put('battle/later.js', extra.map(f => '/* ==== ' + f + ' ==== */\n' + rd(f)).join('\n;\n')); put('battle/land.js', ['ground', 'trees', 'props'].map(f => rd('design-v4/battle3/proto/a/' + f + '.js')).join('\n;\n'));
  for (const f of extra) P['../' + f] = 'later.js'; for (const f of ['ground', 'trees', 'props']) P['../design-v4/battle3/proto/a/' + f + '.js'] = 'land.js'; for (const q in B) if (/^art\/city\//.test(q)) P['../' + q + '.js'] = '../' + B[q] + '.js';
  const css = 'design-v4/battle4/style.css'; h = h.replace('../' + css, 'style.css').replace("window.RT_PIX = '../design-v4/battle4/'", "window.RT_PIX = ''").replace("<script>window.BP_ROOT = '../';", "<script>{ const P = " + JSON.stringify(P) + "; window.BP_PACK = u => P[u] || u; } window.SG = window.SG || {}; SG.BUNDLE = " + JSON.stringify(Object.fromEntries(Object.entries(B).filter(([q]) => q.startsWith('voice/')))) + "; window.BP_ROOT = '../';"); if (!h.includes('BP_PACK') || /design-v4\/battle4\/(?!skin)/.test(h.replace(/const P = \{.*?\};/, ''))) throw new Error('the page of the battle has changed'); put('battle/index.html', h);
  if (/url\((?!["']?data:)/.test(rd(css))) for (const m of rd(css).matchAll(/url\(\s*["']?(?!data:)([^"')]+)/g)) console.log('style.css wants', m[1]); put('battle/style.css', rd(css)); for (const s of ['storm', 'defend', 'field']) files['battle/icons/scene-' + s + '.webp'] = 'design-v4/battle4/icons/scene-' + s + '.webp';
}
const all = {}; for (const f in files) all[f] = path.join(WEB, files[f]); for (const m of made) all[m] = path.join(OUT, m); fs.writeFileSync(path.join(OUT, 'site.json'), JSON.stringify(all, null, 0)); const N = Object.keys(all).length, mb = Object.values(all).reduce((a, f) => a + fs.statSync(f).size, 0) / 1e6;
console.log(N + ' files, ' + mb.toFixed(1) + ' MB, ' + made.length + ' made new'); if (N > 512) { console.error('TOO MANY FILES'); process.exit(1); }
