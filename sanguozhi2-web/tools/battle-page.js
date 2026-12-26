'use strict';
// node tools/battle-page.js : writes battle/index.html, the page of the real-time battle inside the game, from the page of the trial battles (design-v4/battle4/index.html).
// Same scripts in the same order, addresses seen from battle/, real.js at the end, and a start that waits for the letter of the game (js/battle-rt.js) instead of starting by itself.
const fs = require('fs'), path = require('path'), WEB = path.join(__dirname, '..'), B4 = path.join(WEB, 'design-v4/battle4'); let html = fs.readFileSync(path.join(B4, 'index.html'), 'utf8');
const map = u => path.relative(path.join(WEB, 'battle'), path.join(B4, u)).split(path.sep).join('/'), cut = html.indexOf('<script>(async function () {'); if (cut < 0) throw new Error('the start of the page has changed');
html = html.slice(0, cut).replace(/(src|href)="([^"]+)"/g, (m, k, u) => `${k}="${map(u)}"`).replace(/<meta name="claude:search"[^>]*>\n?/, '').replace('<title>Storm the City</title>', '<title>Battle</title>').replace("<script>window.BP_ROOT = window.BP_ROOT || '../../';</script>", "<script>window.BP_ROOT = '../'; window.RT_ART = '../design-v4/battle3/proto/a/'; window.RT_SKIN = '../design-v4/battle4/skin/'; window.RT_PIX = '../design-v4/battle4/';</script>");
if (!html.includes('RT_PIX')) throw new Error('the root of the page has changed');
html += `<script src="${map('real.js')}"></script>
<script>(function () {
  const up = m => { try { parent.postMessage(Object.assign({ sgBattle: 1 }, m), '*'); } catch (e) { /* alone */ } }, l = document.getElementById('load'); let on = 0; document.documentElement.lang = BP.lang; RT.PIX = window.RT_PIX; l.firstChild.textContent = BP.L('The armies gather', '两军集结中');
  const bad = e => { if (!window.READY) up({ err: String(e && e.message || e).slice(0, 200) }); }; addEventListener('error', e => bad(e.message)); addEventListener('unhandledrejection', e => bad(e.reason));
  for (const f of ['ground', 'trees', 'props']) BP.script(window.RT_ART + f + '.js').catch(() => 0);      // on their way while the game still writes its letter
  const begin = async q => { RT.real(q); await Promise.race([Promise.all([RT.fonts(q), document.fonts ? document.fonts.ready : 0]), new Promise(r => setTimeout(r, 2500))]); const G = window.G = new RT.Game(document.getElementById('cv')); await G.load(); new RT.Hud(G); G.hud.fresh(); G.hud.menu(1); const f = () => { G.frame(); requestAnimationFrame(f); }; f(); l.classList.add('off'); setTimeout(() => l.remove(), 700); window.READY = 1; up({ ready: 1 }); };
  addEventListener('message', e => { if (e.source !== parent || !e.data) return; if (e.data.sgFaces && on) { RT.faces(e.data.sgFaces); return; } if (!e.data.sgSpec || on) return; on = 1; begin(e.data.sgSpec).catch(bad); }); up({ hello: 1 });
})();</script>
</body></html>
`;
fs.mkdirSync(path.join(WEB, 'battle'), { recursive: true }); fs.writeFileSync(path.join(WEB, 'battle/index.html'), html); console.log('battle/index.html,', (html.match(/<script src/g) || []).length, 'scripts');

// ---- the skills for the rest of the game: js/rt-skills.js (calling.js and the table, without what only soldiers need) and their pictures, art/skills.webp ----
const vm = require('vm'), ctx = vm.createContext({ Math, console, performance }); vm.runInContext('globalThis.window = globalThis', ctx); const src = f => fs.readFileSync(path.join(B4, f), 'utf8'), load = f => vm.runInContext(src(f), ctx, { filename: f });
for (const f of ['sheet', 'model', 'anim', 'looks', 'ground', 'sim', 'combat', 'siege', 'world', 'calling', 'skills', 'stance', 'wiles', 'evolve', 'fair', 'tally', 'foe', 'field', 'wits', 'clock', 'legion']) load(f + '.js'); load('icons/icons-skills.js');
const K = ctx.RT.SKILLS, I = ctx.RT.ICONS_SK, PEOPLE = ctx.RT.PEOPLE, T = {}, keep = q => ({ n: q.n, k: q.k, cd: q.cd && q.cd.map(v => Math.round(v * 100) / 100), v: q.v && Object.fromEntries(Object.entries(q.v).map(([k, l]) => [k, l.map(v => Math.round(v * 1000) / 1000)])), t: q.t });
for (const id in K) if (!PEOPLE[id] && I.n.includes(id + '0')) T[id] = { pref: K[id].pref, s: K[id].s.map(q => Object.assign(keep(q), q.evo ? { evo: keep(q.evo) } : {})) };
const people = Object.fromEntries(Object.entries(PEOPLE).map(([id, p]) => [id, [p[5], p[6], p[7]]]));   // whose skills, the name of the ultimate, of the evolved one
fs.writeFileSync(path.join(WEB, 'js/rt-skills.js'), `/* made by tools/battle-page.js from design-v4/battle4 (calling.js, skills.js, evolve.js, legion.js); do not edit */
(function (SG) {
const window = { RT: {} };
${src('sheet.js').replace("'use strict';\n", '').replace(/typeof window !== 'undefined' \? window : globalThis/g, 'window')}
${src('calling.js').replace("'use strict';\n", '')}
const RT = window.RT; RT.SKILLS = ${JSON.stringify(T)};
RT.PEOPLE = ${JSON.stringify(people)};
RT.PLAIN = ${JSON.stringify(ctx.RT.PLAIN)};
RT.PICS = ${JSON.stringify({ c: I.c, n: I.n })};
SG.RTK = RT;
})(window.SG = window.SG || {});
`);
const pic = I.sheet.match(/^data:image\/(\w+);base64,(.*)$/); if (pic[1] !== 'webp') throw new Error('the pictures of the skills are no longer webp'); fs.writeFileSync(path.join(WEB, 'art/skills.webp'), Buffer.from(pic[2], 'base64'));
console.log('js/rt-skills.js,', Object.keys(T).length, 'pages,', Object.keys(people).length, 'more people; art/skills.webp', Math.round(pic[2].length * 0.75 / 1024), 'KB');
