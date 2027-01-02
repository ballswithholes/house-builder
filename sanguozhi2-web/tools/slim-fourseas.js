'use strict';
/* node tools/slim-fourseas.js <copy made by shrink-fourseas.py>     (needs Playwright with a browser; run tools/play.js <copy> 8140 meanwhile)
   Third step for the copy in games/four-seas/: a duel loads the pictures of its own two fighters only.
     who needs what   asked from the game itself: a designed fighter has his own pictures, a pseudo-designed one borrows a school, a head, a coat and sleeves
     game.html        learns that list. In a duel the pictures of everybody else are one empty dot, and the big portraits of the fighter picker are left out
     engine.js        launch() takes stage: 'crimson' | 'jade' | 'plum' (places the game has painted beside Red Cliffs) or the name of a picture in assets/stages/ (tools/fourseas-stages.py)
   Everything outside duels stays as it is. Stops without writing if the game is another version. */
const fs = require('fs'), path = require('path'), DIR = path.resolve(process.argv[2] || '.'), PORT = process.argv[3] || 8140, F = path.join(DIR, 'game.html'), E = path.join(DIR, 'engine.js');
const once = (s, a, b) => { if (s.split(a).length !== 2) throw new Error('another version: ' + a.slice(0, 60)); return s.replace(a, () => b); };
(async () => {
  let h = fs.readFileSync(F, 'utf8'), e = fs.readFileSync(E, 'utf8'); if (h.includes('/*slim*/')) { console.log('already done'); return; }
  const line = h.split('\n').find(x => x.trim().startsWith('const recipes=[{"record"')), drafts = JSON.parse(line.trim().slice('const recipes='.length, -1)), need = {};
  const b = await require('playwright').chromium.launch(), p = await b.newPage(); await p.goto(`http://127.0.0.1:${PORT}/games/four-seas/game.html?duel=1&p1=35&p2=2&mode=cpu&level=1&lang=en&fighter=0&opponent=4`); await p.waitForFunction(() => typeof River !== 'undefined' && River.pool.length > 100);
  const made = await p.evaluate(() => River.pool.map(s => [CrownPower.stats(s).id, s.asset, s.wuId])); await b.close();
  for (const [id, a, w] of made) need[id] = [...new Set([a, w].filter(Boolean))]; for (const d of drafts) need[d.record.id] = [...new Set([d.kit, d.head, d.coat, d.plate])];
  for (const k in need) if (need[k].includes('narcissus')) need[k] = [...new Set([...need[k], 'thrax', 'valerius', 'severus'])];      // the gladiator's armour is put together from two other Romans
  // only pictures that belong to one person
  const own = new Set(Object.values(need).flat()), names = [...own].sort(), of = k => names.indexOf(k), pics = []; for (const d of ['wu', 'tide', 'silk', 'march', 'crown']) for (const n of fs.readdirSync(path.join(DIR, d))) if (own.has(n)) pics.push(d + '/' + n + '/'); for (const d of ['shu', 'rome']) for (const n of fs.readdirSync(path.join(DIR, 'assets', d))) if (own.has(n.replace('.png', ''))) pics.push('assets/' + d + '/' + n);
  const max = Math.max(...Object.keys(need)), list = Array.from({ length: max + 1 }, (_, i) => (need[i] || []).map(of).join('.')).join(',');
  const code = `<script>/*slim*/{const q=new URLSearchParams(location.search);if(q.get('duel')==='1'){const N='${names.join(' ')}'.split(' '),W='${list}'.split(','),mine=new Set(['p1','p2'].flatMap(k=>(W[+q.get(k)]||'').split('.').filter(Boolean).map(i=>N[+i]))),all=new Set(N),P=HTMLImageElement.prototype,D=Object.getOwnPropertyDescriptor(P,'src'),DOT='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
if(mine.size)Object.defineProperty(P,'src',{configurable:true,enumerable:true,get(){return D.get.call(this)},set(u){const m=/^\\.\\/(?:wu|tide|silk|march|crown)\\/([a-z]+)\\/|^\\.\\/assets\\/(?:shu|rome)\\/([a-z]+)\\.png$/.exec(u),n=m&&(m[1]||m[2]);D.set.call(this,n&&all.has(n)&&!mine.has(n)?DOT:u)}})}}</script>\n`;
  h = once(h, '<script>const RiverAssets={', code + '<script>const RiverAssets={');
  h = once(h, 'for(const [k,v] of Object.entries(RiverAssets))document.documentElement', "{const p=new URLSearchParams(location.search).get('place');if(/^[a-z]+$/.test(p||''))RiverAssets.stage='./assets/stages/'+p+'.webp'}for(const [k,v] of Object.entries(RiverAssets))document.documentElement");
  h = once(h, "const ready=Promise.all(Array.from({length:13},async(_,i)=>{", "const ready=Promise.all(Array.from({length:new URLSearchParams(location.search).get('duel')==='1'?0:13},async(_,i)=>{");
  e = once(e, "level=1,lang='zh',speech='regional'})", "level=1,lang='zh',speech='regional',stage=''})"); e = once(e, 'mode,level,lang,speech,\n', "mode,level,lang,speech,...(['crimson','jade','plum'].includes(stage)?{ink:stage}:/^[a-z]+$/.test(stage)?{place:stage}:{}),\n");
  for (const [f, s] of [[F, h], [E, e]]) { fs.writeFileSync(f + '.part', s); fs.renameSync(f + '.part', f); } console.log(Object.keys(need).length + ' fighters, ' + names.length + ' with pictures of their own, ' + pics.length + ' folders or files');
})().catch(e => { console.error(e.message); process.exit(1); });
