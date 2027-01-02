'use strict';
/* node tools/slim-fourseas.js <copy made by shrink-fourseas.py>     (needs Playwright with a browser; run tools/play.js <copy> 8140 meanwhile)
   Third step for the copy in games/four-seas/: a duel loads the pictures of its own two fighters only.
     who needs what   asked from the game itself: a designed fighter has his own pictures, a pseudo-designed one borrows a school, a head, a coat and sleeves
     game.html        learns that list. In a duel the pictures of everybody else are one empty dot, and the big portraits of the fighter picker are left out
     engine.js        launch() takes stage: 'crimson' | 'jade' | 'plum' (places the game has painted beside Red Cliffs) or the name of a picture in assets/stages/ (tools/fourseas-stages.py)
     both             launch() takes edge: [{ war, intel, lv, hp 0-1, rage 0-1, gear: { atk, def ... in per cent } }, { ... }] (js/duel-gear.js). He starts every round with the wounds he brought, the first
                      one with his ultimate as far as it was charged; level and gear count in every blow. The result also says what full health was (max)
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
  // ---- wounds, strength, charge and gear ----
  const EDGE = `<script>/*edge*/globalThis.DuelEdge=(()=>{let L=null;try{const q=new URLSearchParams(location.search);if(q.get('duel')==='1'&&q.get('edge'))L=JSON.parse(q.get('edge'))}catch(e){}
const n=(v,a,b,d)=>typeof v==='number'&&isFinite(v)?Math.min(b,Math.max(a,v)):d,KEY='atk def crit critDmg pierce charge haste tac cool block regen move hp drain ward low thorn endure'.split(' ');
const S=Array.isArray(L)&&L.length===2?L.map(x=>{x=x||{};const g={};for(const k of KEY)g[k]=n(x.gear&&x.gear[k],0,k==='endure'?1:150,0)/(k==='endure'?1:100);return{war:n(x.war,1,140,0),intel:n(x.intel,1,140,0),lv:n(x.lv,1,99,1),hp:n(x.hp,.02,1,1),rage:n(x.rage,0,1,0),g}}):null;
const LIFE=1500,BASE={crit:.05,critDmg:.5},REST=300,of=p=>S?S[p.side]:null;
function enter(p,round){const e=of(p);p.max=LIFE;if(!e)return p;p.max=Math.round(LIFE*(1+e.g.hp));p.life=Math.max(1,Math.round(p.max*e.hp));if(round===1&&e.rage>0){p.rage=Math.round(e.rage*100);if(p.rage>=100)p.hot=720}p.struck=-REST;
if(e.g.move&&!p.s.brisk){const k=1+e.g.move*.5;p.s=Object.assign(Object.create(Object.getPrototypeOf(p.s)),p.s,{brisk:1,speed:p.s.speed*k,run:p.s.run*k,retreat:p.s.retreat*k})}return p}
// one answer for a whole action, so that the cuts of a chain add up
function blow(game,p,q,a,m,shot){const A=of(p),D=of(q);if(!A||!D)return 1;const key=shot&&shot.cast||a;if(key.edge)return key.edge;const g=A.g,d=D.g,cast=!!(shot||m.shot||m.special||m.disarm);
let out=(1+g.atk)*(1+g.pierce)*(1+.01*(A.lv-1))*(cast?1+g.tac:1)*(p.life<p.max*.3?1+g.low:1),inn=(1+d.def)*(cast?1+d.ward:1);if(game.frame-p.struck>=REST)out*=1+g.charge;let k=Math.min(2.5,Math.max(.4,out/inn));
if(!m.disarm&&game.random()<d.block){k*=.4;note(game,q,'block')}else if(game.random()<BASE.crit+g.crit){k*=1+BASE.critDmg+g.critDmg;note(game,p,'crit')}return key.edge=Math.min(3.2,k)}
function note(game,p,k){p.edgeNote=k;p.edgeUntil=game.frame+55}
function paid(game,p,q,dmg){const A=of(p),D=of(q);if(!A||!D)return;p.struck=game.frame;if(A.g.drain&&p.life>0)p.life=Math.min(p.max,p.life+Math.round(dmg*A.g.drain));if(D.g.thorn&&p.life>1)p.life=Math.max(1,p.life-Math.round(dmg*D.g.thorn));
if(D.g.endure&&q.life<=0&&!game.edgeSaved?.[q.side]){(game.edgeSaved||={})[q.side]=1;q.life=1;note(game,q,'endure')}}
function beat(game,p){const e=of(p);if(!e||game.phase!=='fight')return;if(e.g.regen&&p.life>0&&p.life<p.max){p.mend=(p.mend||0)+p.max*e.g.regen*.01/60;if(p.mend>=1){const v=Math.floor(p.mend);p.mend-=v;p.life=Math.min(p.max,p.life+v)}}
if(e.g.haste&&p.state==='attack'&&!p.y&&p.action&&!p.action.chain&&['light','medium','heavy','kick'].includes(p.action.key)&&p.t>p.action.m.start+p.action.m.active){p.fast=(p.fast||0)+e.g.haste;if(p.fast>=1){p.fast--;p.t++}}}
const gain=(p,v)=>{const e=of(p);return e?v*(1+e.g.cool):v};
// war and intellect of the two in this duel, as the main game says; anybody else keeps his own
const ids=S?['p1','p2'].map(k=>+new URLSearchParams(location.search).get(k)):[],memo=new Map();
function rated(r){if(!S||!r)return r;const i=ids.indexOf(r.id);if(i<0)return r;if(!memo.has(r))memo.set(r,Object.assign({},r,{war:S[i].war||r.war,intel:S[i].intel||r.intel}));return memo.get(r)}
const words={crit:['会心','Critical'],block:['招架','Blocked'],endure:['绝处逢生','Still standing']};
return{on:!!S,enter,blow,paid,beat,gain,rated,say:(p,lang,frame)=>p.edgeNote&&frame<p.edgeUntil?words[p.edgeNote][lang?1:0]:''}})();</script>\n`;
  h = once(h, code + '<script>const RiverAssets={', EDGE + code + '<script>const RiverAssets={');
  h = once(h, "this.p = [create(this.left, 0), create(this.right, 1)];", "this.p = [create(this.left, 0), create(this.right, 1)].map(p => DuelEdge.enter(p, this.round));");
  h = once(h, "p.life < maxLife * 0.4", "p.life < p.max * 0.4"); h = once(h, "(maxLife - p.life) * 0.18", "(p.max - p.life) * 0.18"); h = once(h, "this.frame - lastContact > 100) p.life = maxLife;", "this.frame - lastContact > 100) p.life = p.max;");
  h = once(h, "(100 * p.life / Duel.maxLife)", "(100 * p.life / p.max)"); h = once(h, "p.life < Duel.maxLife / 4", "p.life < p.max / 4");
  h = once(h, "p.rage = Math.min(100, p.rage + n);", "p.rage = Math.min(100, p.rage + DuelEdge.gain(p, n));");
  h = once(h, "const armorDamage=CrownPower.damage(p.s,m,m.damage,!!s);", "const edge=DuelEdge.blow(this,p,q,a,m,s),armorDamage=Math.round(CrownPower.damage(p.s,m,m.damage,!!s)*edge);");
  h = once(h, "const dmg=CrownPower.damage(p.s,m,impactWeight,!!s);", "const dmg=Math.round(CrownPower.damage(p.s,m,impactWeight,!!s)*edge);");
  h = once(h, "q.life = Math.max(0, q.life - remaining);\n", "q.life = Math.max(0, q.life - remaining);DuelEdge.paid(this,p,q,dmg);\n");
  h = once(h, "    update(p, q) {\n      p.t++;\n", "    update(p, q) {\n      p.t++;DuelEdge.beat(this, p);\n");
  h = once(h, "const stats=s=>s.draft?.record??s.ratings;", "const stats=s=>DuelEdge.rated(s.draft?.record??s.ratings);");
  h = once(h, "if (g.frame > u.until) u.notice.textContent = '';", "if (g.frame > u.until) u.notice.textContent = '';{const say=DuelEdge.say(p,lang,g.frame);if(say)u.notice.textContent=say;else if(p.edgeNote){p.edgeNote='';u.notice.textContent=''}}");
  h = once(h, "hp:game?.p.map(p=>p.life),", "hp:game?.p.map(p=>p.life),max:game?.p.map(p=>p.max),");
  e = once(e, ",stage=''})", ",stage='',edge=null})"); e = once(e, "{place:stage}:{}),\n", "{place:stage}:{}),...(edge?{edge:JSON.stringify(edge)}:{}),\n"); e = once(e, "export async function roster(){", "export const edge=1;      // launch() understands edge: wounds, strength, charge and gear\nexport async function roster(){");
  for (const [f, s] of [[F, h], [E, e]]) { fs.writeFileSync(f + '.part', s); fs.renameSync(f + '.part', f); } console.log(Object.keys(need).length + ' fighters, ' + names.length + ' with pictures of their own, ' + pics.length + ' folders or files');
})().catch(e => { console.error(e.message); process.exit(1); });
