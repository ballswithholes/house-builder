// node check/duels.js [seed] [seconds] : duels fought to the end by two different generals of any war, level, troop and health, all alone, by turns on the ground of the one and of the other.
// Is the order right (the higher the chance shown to the player, RT.DUEL.chance, the more are won)? Alone the stronger one wins more surely than in a battle, where soldiers and friends interfere; the numbers shown are those of whole battles. Side 0 wins a few more here than it should, in whole battles it does not
const fs=require('fs'),path=require('path'),vm=require('vm'),B4=path.join(__dirname,'..');const B=vm.createContext({Math,console,performance});vm.runInContext('globalThis.window=globalThis',B);
for(const f of ['model','anim','looks','ground','sim','combat','siege','world','sheet','calling','skills','stance','wiles','evolve','fair','tally','relics','gear','foe','field','lands','wits','clock','legion','challenge','real'])vm.runInContext(fs.readFileSync(path.join(B4,f+'.js'),'utf8'),B,{filename:f});
const RT=B.RT,D=RT.DUEL;RT.BLOCKS=JSON.parse(fs.readFileSync(path.join(B4,'blocks-field.json')));RT.FBLOCKS=RT.BLOCKS;RT.ground='field';
const gen=(s,o)=>Object.assign({uid:s*100,side:s,zh:s?'乙':'甲',en:'O'+s,intel:50,sex:'m',troop:'spear',troops:2000,k:1,lead:1,ruler:false,relics:[],riv:[],xp:0},o);
const T=(+process.argv[2]||0),out=[];let q=T*7919+13;const R=()=>{q=(q*1103515245+12345)%2147483648;return q/2147483648};const t0=Date.now();let n=0;
while(Date.now()-t0<(+process.argv[3]||40)*1000){n++;const wa=40+R()*60|0,wb=40+R()*60|0,xa=R()*6000|0,xb=R()*6000|0,ha=.3+.7*R(),hb=.3+.7*R(),tr=['spear','shield','horse'];
 RT.enter({scene:'field',me:0,men:200,city:{zh:'城',en:'C',def:50},sides:[{},{}],gens:[gen(0,{uid:R()*400|0,war:wa,xp:xa,troop:tr[R()*3|0]}),gen(1,{uid:400+(R()*400|0),war:wb,xp:xb,troop:tr[R()*3|0]})]});
 const S=RT.muster(new RT.Sim(RT.world(),{seed:n+T*1000,hard:1,ai:9}));S.judge=()=>{};S.brain=()=>{};const G=s=>S.gens.find(g=>g.side===s),a=S.units[G(0).lead],b=S.units[G(1).lead];for(const u of S.units)if(!u.gen){u.on=0;u.hp=0}
 if(n&1){b.x=a.x+1;b.z=a.z}else{a.x=b.x-1;a.z=b.z}a.hp*=ha;b.hp*=hb;S.meet(a,b);const r=D.chance(S,a,b);let i=0;for(;i<30*90&&a.on&&b.on;i++){S.step();S.ev.length=0;if(!a.duel&&a.on&&b.on){a.shy=b.shy=0;S.meet(a,b)}}
 if(a.on!==b.on)out.push([r,a.on?1:0,Math.log(r/(1-r))])}
for(let k=0;k<5;k++){const L=out.filter(x=>Math.min(4,x[0]*5|0)===k);if(L.length)console.log(String(L.length).padStart(4),'duels: said',Math.round(L.reduce((m,x)=>m+x[0],0)/L.length*100)+' %, was',Math.round(L.reduce((m,x)=>m+x[1],0)/L.length*100)+' %')}
if(process.env.OUT)fs.writeFileSync(process.env.OUT,JSON.stringify(out));
