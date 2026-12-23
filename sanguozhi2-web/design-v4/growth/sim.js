'use strict';
/* ==========================================================================
   Growth simulation — the numbers behind GROWTH.md
   Self-contained (Node, no dependencies). Reads and changes nothing in the game.

   node sim.js                 all tables (about 8 minutes on one core; --seeds 3 for a quick look)
   node sim.js styles          only the style comparison
   node sim.js rulers | choices | world | tests     one group only (tests: openings, routes, defence, governors, skill)
   node sim.js one trader liubiao 7                 one campaign as a diary (style, ruler, seed)
   Options: --seeds 8 (campaigns per ruler and style)   --from 100 (start at seed 101: numbers never used while tuning)   --years 25

   What it is: the China map of 190 (38 cities, 63 roads, 18 rulers with their real officers' War/Int/Pol),
   one step = one month. All realms run through the same economy, trade, learning and battle rules and the same
   decision code, and differ in style (what they care about). The player's bot is favoured: it picks well more often,
   attacks and settles more readily, has a time of grace at the start and a shorter final year (see attack, settleP, gracePlayer, rivalHold).
   What it is not: the game. Battles are one formula, the screens and the fun are not in here,
   and the "players" are simple bots. See "What the simulation can and cannot prove" in GROWTH.md.
   ========================================================================== */

// ------------------------------------------------------------------ numbers --
// Every number quoted in GROWTH.md §14 comes from this block.
const N = {
  // tax and harvest (0.12 / 0.05 / 9 are the game's numbers today)
  goldPerIndustry: 0.12, goldPerTown: 0.05, foodPerLand: 9, troopsPerFood: 40, salary: 2, treasure: 700, court: .2, gear: [.45, 120000],
  govPol: 0.18, noGov: -0.10,                  // governor with Pol 100: +18 % gold; no governor: −10 %
  govGain: [2.2, 22], govCost: 15,             // governor raises one of land/industry/town by 2.2 + Pol/22 a month
  // buildings: cost of level 2,3,4,5 and engineer work
  cost: { 2: [240, 60, 20], 3: [700, 150, 70], 4: [1600, 320, 170], 5: [3500, 600, 380] },
  work: { 2: 40, 3: 80, 4: 140, 5: 220 }, workRate: [8, 9],   // work a month: 8 + Pol/9
  farm: 0.20, market: 0.11, house: 0.04, acad: 2.6, temple: 1.6, smithArmy: 0.05, smithCost: 0.05, wall: 0.14, militia: 600, camp: 0.6,
  arms: 8, portFee: 7, houseSlots: 4, baseSlots: 5, houseDear: 1.3,
  campWood: 7, campMin: 4,                     // per pip (0–3) a month at camp level 1
  // goods
  tier: { 1: 8, 2: 11, 3: 15, 4: 20 },         // gold per crate at home
  crates: [2.5, 250, 0.8],                     // a month: 2.5 + industry/250 + 0.8 × (market−1)
  store: [24, 14], load: [22, 8],              // storehouse and caravan size: base + per market level above 1
  distance: 0.09, distCap: 12,                 // price +9 % per road from its home
  crazeMul: [1.4, 2.0], crazeLen: [4, 12], crazeP: 0.05,
  glut: 0.0045, glutDecay: 0.86, glutMax: 0.65,
  risk: 0.014, lossShare: 0.6,
  speed: 2, speedWater: 3, info: 3, wages: 30,
  houseCost: [300, 60], houseIncome: 9, houseMax: 14, houseUp: 300,
  // where a rich realm spends: patronage (gold per knowledge, most a month per scholar in post), great works (gold wood minerals months, price growth; culture, prestige)
  patron: [8, 7], works: [1800, 250, 150, 8, 1.35], workGain: [110, 50],
  admin: [6, .02, .30],                        // from the 7th city on: −2 % tax per city, at most −30 %
  // research
  tech0: 60, techStep: 13, techMax: 62, techWide: .08, schola: 13, exchange: 1.5, students: 7,
  // diplomacy
  relDrift: 0.975, envoyGift: [70, 220, 600], giftK: [1, 1.5, 2], envoyRel: [3.5, 22], pactAt: 45, leagueAt: 62, pactMonths: 24,
  // army
  draftGold: 5, draftMin: 1.6, pay: [20000, 7], hire: 12, hireMax: 8000, hireHouse: 1400, aid: 0.09, aidLeague: 1.8, aidMax: [2, 4], cityGuard: 1300, home: 1.08,
  attack: { conqueror: 0.13, other: 0.03, player: 0.38, playerMixed: 0.06 }, graceAI: 9, gracePlayer: [12, 12], march: .75, secondArmy: 9, tribute: [12, .09], stand: [.68, .06, .6], lastStand: .1, needRatio: [1.05, 1.05], greed: [1.6, 2.4], cause: [1500, .4],
  // envy
  envy: [0.012, 0.045],
  quiet: 24,                                   // months without attacking anyone before a peaceful victory can be proclaimed
  petition: [250, 67, 59, .02],                // prestige, own order, their order, chance a month per city (double for one taken by force in the last 3 years)
  refuge: 40, rivalHinder: .45, rivalHold: 1.6, rivalDither: .05, levy: .06, pactTrade: 9,
  conqPacts: 2,                                // a conqueror binds itself to at most two neighbours at a time
  buyCity: [9000, 4],                          // gold: 4500 + 4 × (land + industry + town)
  settle: [400, 80, 1500], settleP: { conqueror: .10, other: .035, player: .5 },   // gold, wood, food to settle an empty city
  // victories
  conquest: 25,
  perk: [.05, .10, .12],                       // each milestone reached: sale prices, knowledge, relations won
  trade: { profit: [3000, 16000, 48000], houses: [2, 5, 8], regions: [2, 4, 6], gold: 6000, tre: 4, hold: 12 },
  learn: { tech: [8, 15, 21], cult: [150, 600, 1300], cost: [4000, 800, 500], hold: 15 },
  league: { pacts: [2, 4, 5], prestige: 1500, order: 73, votes: 0.6, members: 4, gold: 4000, hold: 12 },
};
// ------------------------------------------------------------------- map data --
// city: land industry town gold food region good-category value-tier wood minerals water   (start values are the game's own)
// categories: C cloth, F food & drink, M metal & arms, H horses & beasts, S spice & medicine, J jewels, P paper & learning, W wares
const DATA = {
  cities: [
    'beiping 420 300 320 600 9000 hebei H 3 2 2 1',
    'nanpi 520 380 360 900 14000 hebei F 1 1 1 1',
    'jinyang 380 300 300 500 8000 hebei M 2 2 3 0',
    'ye 620 520 480 1200 18000 hebei P 3 1 2 1',
    'pingyuan 360 260 240 400 6000 hebei F 1 1 0 0',
    'beihai 400 360 300 500 8000 east C 3 1 1 1',
    'puyang 440 380 320 600 10000 central C 2 0 0 1',
    'chenliu 460 420 340 700 10000 central C 3 0 1 0',
    'xiaopei 340 280 240 400 6000 east F 2 0 1 0',
    'xiapi 500 460 400 900 13000 east M 2 1 2 1',
    'xuchang 560 500 420 900 14000 central P 2 0 1 0',
    'luoyang 600 700 640 2000 20000 central P 4 1 1 1',
    'changan 640 620 600 1800 22000 west J 4 1 1 1',
    'tianshui 360 240 260 400 7000 west H 3 2 1 0',
    'wuwei 320 220 240 400 6000 west H 4 1 1 0',
    'hanzhong 440 340 320 600 11000 west W 2 3 1 0',
    'wan 540 460 400 900 14000 central M 3 1 3 1',
    'runan 500 420 360 800 13000 central M 3 1 2 0',
    'shouchun 520 440 380 800 13000 east F 2 1 1 1',
    'guangling 420 400 320 600 9000 east W 3 1 1 1',
    'lujiang 400 340 300 500 9000 jiangdong S 3 3 2 1',
    'jianye 480 480 400 800 11000 jiangdong M 3 2 2 1',
    'wu 460 460 360 700 11000 jiangdong C 3 1 1 1',
    'kuaiji 380 360 300 500 8000 jiangdong W 4 3 1 1',
    'xiangyang 560 560 480 1200 16000 jing P 3 2 1 1',
    'jiangxia 440 380 320 600 10000 jing M 2 2 3 1',
    'jiangling 520 480 400 900 14000 jing F 2 1 1 1',
    'changsha 440 360 320 600 10000 jing S 3 2 1 1',
    'wuling 340 240 240 300 7000 jing S 3 3 2 0',
    'lingling 320 220 220 300 7000 jing S 2 3 1 0',
    'guiyang 300 220 200 300 6000 jing J 2 3 3 0',
    'yuzhang 380 300 280 400 8000 jiangdong S 2 3 1 1',
    'zitong 360 260 260 400 8000 shu W 4 2 2 0',
    'chengdu 640 560 520 1500 22000 shu C 4 1 1 1',
    'jiangzhou 420 320 300 500 10000 shu S 2 2 1 1',
    'yongan 320 240 240 300 7000 shu F 2 2 1 1',
    'jianning 320 200 200 300 7000 south J 3 2 3 0',
    'yunnan 300 180 180 300 6000 south J 3 3 3 0',
  ],
  links:
    'beiping-nanpi beiping-jinyang nanpi-pingyuan nanpi-ye jinyang-ye jinyang-luoyang jinyang-changan ye-pingyuan ye-puyang ye-luoyang pingyuan-beihai ' +
    'pingyuan-puyang beihai-xiapi puyang-chenliu puyang-xiaopei chenliu-luoyang chenliu-xuchang chenliu-xiaopei xiaopei-xiapi xiaopei-runan xiapi-guangling ' +
    'xiapi-shouchun xuchang-luoyang xuchang-wan xuchang-runan luoyang-changan luoyang-wan changan-tianshui changan-hanzhong tianshui-wuwei ' +
    'tianshui-hanzhong hanzhong-zitong zitong-chengdu chengdu-jiangzhou chengdu-jianning jiangzhou-yongan jiangzhou-jianning jianning-yunnan ' +
    'yongan-jiangling wan-xiangyang runan-shouchun runan-jiangxia shouchun-lujiang shouchun-guangling guangling-jianye lujiang-jianye lujiang-jiangxia ' +
    'lujiang-yuzhang jianye-wu wu-kuaiji kuaiji-yuzhang xiangyang-jiangling xiangyang-jiangxia jiangling-jiangxia jiangling-wuling jiangling-changsha ' +
    'jiangxia-changsha changsha-yuzhang changsha-guiyang changsha-lingling wuling-lingling lingling-guiyang guiyang-yuzhang',
  // ruler: virtue fame style cities officers(war,int,pol)
  factions: [
    'dong 10 70 conqueror luoyang,changan 86,64,30;100,26,13;20,90,80;90,48,30;76,42,20;74,40,15;72,56,42;78,30,20;78,68,50;94,78,58;86,60,44;32,97,84;70,36,30;66,30,25',
    'yuanshao 55 85 conqueror nanpi 70,76,74;93,42,30;94,28,22;30,94,86;40,92,84;58,80,72;90,72,56;84,50,40;30,80,70;28,78,66;20,86,62;86,52,40',
    'cao 60 80 mixed chenliu 72,94,92;90,60,62;91,58,52;86,68,58;80,46,42;86,52,40;78,74,66',
    'liubei 95 60 diplomat pingyuan 76,76,78;98,78,62;99,34,26;30,72,74',
    'sunjian 70 72 conqueror changsha 92,74,72;96,72,70;82,74,66;84,66,56;82,54,46;72,40,34;70,66,70',
    'yuanshu 25 65 conqueror wan,runan 60,62,56;86,46,38;72,50,40;70,42,36;68,30,24;26,78,74;28,74,70',
    'gongsun 50 62 conqueror beiping 84,62,58;97,78,70;70,38,32;62,50,48;66,40,36',
    'liubiao 70 65 scholar xiangyang,jiangling,jiangxia 50,74,80;66,70,62;58,50,48;26,86,82;30,88,80;86,66,58;72,54,44;64,50,44',
    'liuyan 55 55 trader chengdu,jiangzhou,zitong 46,70,76;30,44,56;88,76,56;84,70,58;46,86,82;18,88,80;74,60,56;70,42,32',
    'mateng 70 60 conqueror wuwei,tianshui 86,50,56;98,44,30;72,74,56;94,66,44;84,52,46;66,32,24',
    'taoqian 75 50 trader xiapi,xiaopei 40,58,72;30,74,86;56,38,40;62,38,40;52,86,84;82,56,44',
    'kongrong 80 55 scholar beihai 20,72,80;78,26,20;36,70,78',
    'hanfu 50 40 lazy ye 40,52,62;74,20,18;58,50,52;40,60,60',
    'zhanglu 60 45 diplomat hanzhong 50,72,76;26,82,78;76,52,40;72,40,30;70,40,34',
    'zhangyang 50 40 lazy jinyang 68,50,52;66,30,24;60,34,30',
    'liuyao 55 45 trader jianye,wu 50,64,70;68,40,34;56,52,30;64,30,24;58,46,40',
    'lukang 70 40 scholar lujiang 44,72,76;20,76,74',
    'menghuo 40 50 conqueror jianning,yunnan 88,40,44;86,38,30;74,30,24;92,10,8;70,36,24',
  ],
  free:
    '38,100,96 34,97,86 64,92,84 20,96,98 20,98,82 30,94,86 46,90,82 96,36,20 96,34,20 78,70,60 56,82,78 91,70,54 62,99,94 20,76,90 90,90,72 78,97,86 ' +
    '58,92,90 20,86,96 84,88,76 90,50,36 82,52,44 94,74,38 94,68,52 70,96,90 86,50,40 94,66,52 92,68,44 28,88,86 62,84,70 46,94,80 74,64,58 76,70,60 ' +
    '86,92,80 30,70,80 80,60,54 84,34,20 84,56,44 10,80,60 60,40,40 30,84,92 20,80,88 76,66,58 50,46,52 56,40,40 40,44,56 20,76,84 30,76,80 40,84,78 ' +
    '70,36,30 80,56,40 90,20,10',
};

// ------------------------------------------------------------------- styles --
// val = what a style thinks one unit is worth, in gold. jobs = share of civil officers wanted per post.
const STYLES = {
  conqueror: { val: { gold: 1, food: .17, wood: 1.6, min: 4.5, know: 2.6, cult: .6, def: 1.0, army: 1.6, order: 2 }, army: 1.0, merch: 1, schol: 1, envoy: 1, search: 1, houses: 1, schools: [1.2, 1, .8, .5, 2], path: 'conquest' },
  trader:    { val: { gold: 1, food: .11, wood: 1.6, min: 3, know: 3.2, cult: 1.4, def: .9, army: .5, order: 3 }, army: .7, merch: 6, schol: 2, envoy: 1, search: 1, houses: 10, schools: [.8, .8, 2, 1, .6], path: 'trade' },
  scholar:   { val: { gold: 1, food: .11, wood: 1.6, min: 3, know: 7.5, cult: 5.5, def: .9, army: .5, order: 3 }, army: .7, merch: 2, schol: 5, envoy: 1, search: 1, houses: 3, schools: [1.1, 1.3, .8, 1.5, .5], path: 'learn' },
  diplomat:  { val: { gold: 1, food: .16, wood: 1.6, min: 3, know: 3.2, cult: 3, def: .9, army: .6, order: 6 }, army: .7, merch: 2, schol: 2, envoy: 4, search: 1, houses: 4, schools: [1.1, .7, 1, 2, .5], path: 'league' },
  mixed:     { val: { gold: 1, food: .14, wood: 1.6, min: 3.5, know: 4.2, cult: 2.4, def: 1, army: .9, order: 3 }, army: .75, merch: 3, schol: 3, envoy: 2, search: 1, houses: 6, schools: [1, 1, 1.1, 1.1, .9], path: 'any' },
  lazy:      { val: { gold: 1, food: .1, wood: 1, min: 2, know: 2, cult: 1, def: .5, army: .5, order: 1 }, army: .4, merch: 0, schol: 0, envoy: 0, search: 0, houses: 0, schools: [1, 1, 1, 1, 1], path: 'none' },
};
const SCHOOLS = ['land', 'craft', 'trade', 'state', 'war'];
const CATS = 'CFMHSJPW';
const BUILDS = ['farm', 'market', 'house', 'smith', 'acad', 'temple', 'wall', 'port', 'camp'];

// ------------------------------------------------------------------ helpers --
function rng(seed) { let a = (seed * 2654435761) >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sum = a => a.reduce((x, y) => x + y, 0);
const mean = a => a.length ? sum(a) / a.length : 0;
const median = a => { if (!a.length) return NaN; const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };

const C0 = DATA.cities.map((l, id) => { const p = l.split(' '); return { id, key: p[0], land: +p[1], ind: +p[2], town: +p[3], gold: +p[4], food: +p[5], region: p[6], cat: CATS.indexOf(p[7]), tier: +p[8], wp: +p[9], mp: +p[10], water: +p[11] }; });
const IDX = Object.fromEntries(C0.map(c => [c.key, c.id]));
const LINKS = C0.map(() => []);
DATA.links.split(' ').forEach(l => { const [a, b] = l.split('-').map(k => IDX[k]); LINKS[a].push(b); LINKS[b].push(a); });
const DIST = C0.map((_, s) => { const d = Array(C0.length).fill(99); d[s] = 0; const q = [s]; while (q.length) { const x = q.shift(); for (const y of LINKS[x]) if (d[y] === 99) { d[y] = d[x] + 1; q.push(y); } } return d; });
const F0 = DATA.factions.map((l, id) => { const p = l.split(' '); return { id, key: p[0], virt: +p[1], fame: +p[2], style: p[3], cities: p[4].split(',').map(k => IDX[k]), off: p[5].split(';').map(o => o.split(',').map(Number)) }; });
const FREE = DATA.free.split(' ').map(o => o.split(',').map(Number));

// ================================================================= campaign ==
class Campaign {
  /** o: { seed, player (faction key), style, skill, opening, routes:'repeat', noDefence, governors:'auto', noDraft, blind, noEconomy, full, log } */
  constructor(o) {
    this.o = o; this.R = rng(o.seed + 1000 * (F0.findIndex(f => f.key === o.player) + 1)); this.t = 0; this.diary = []; this.cache = [];
    this.c = C0.map(c => ({ ...c, owner: -1, order: 65, stock: 10, glut: Array(8).fill(0), craze: null, build: null, posts: new Set(), gov: null,
      b: { farm: 1, market: 1, house: 1, smith: 1, acad: 1, temple: 1, wall: 1, port: c.water ? 1 : 0, camp: 1 }, calling: null }));
    this.f = F0.map(f => {
      const st = o.player === f.key ? o.style : f.style;
      const me = o.player === f.key;
      const cs = f.cities; cs.forEach(i => this.c[i].owner = f.id);
      return { id: f.id, key: f.key, style: st, S: STYLES[st], me, skill: me ? (o.skill ?? .85) : .55, virt: f.virt, alive: true,
        gold: sum(cs.map(i => C0[i].gold)) * 2, food: sum(cs.map(i => C0[i].food)) * 1.5, wood: 150 + 60 * cs.length, min: 70 + 40 * cs.length, tre: 1,
        off: f.off.map(x => ({ w: x[0], i: x[1], p: x[2], xp: 0, job: null })), army: 0, tech: [0, 0, 0, 0, 0], nTech: 0, know: 0, kept: null,
        rel: Array(F0.length).fill(0), pact: Array(F0.length).fill(0), league: new Set(),
        profit: 0, carav: [], posts: 0, cult: 0, prestige: f.fame, inc: 0, tradeInc: 0, hold: null, won: null, lostCity: 0, stats: { built: 0, trips: 0, lost: 0, raids: 0, hired: 0, dec: 0 } };
    });
    this.freeOff = FREE.map(x => ({ w: x[0], i: x[1], p: x[2], xp: 0, job: null }));
    for (const f of this.f) { f.army = this.cap(f) * .8; for (const g of this.f) if (g !== f) f.rel[g.id] = Math.round((this.R() - .5) * 30 + (f.virt + g.virt - 110) / 6); }
    for (const f of this.f) for (const g of this.f) if (f.id < g.id) g.rel[f.id] = f.rel[g.id];
    if (o.player) this.P = this.f.find(f => f.key === o.player);
    this.years = []; this.pick = { build: [], trip: [] }; this.end = null; this.rivalWins = [];
  }
  say(s) { if (this.o.log) this.diary.push(`${190 + Math.floor(this.t / 12)}/${this.t % 12 + 1}  ${s}`); }
  own(f) { const k = this.cache; return k[f.id] || (k[f.id] = this.c.filter(c => c.owner === f.id)); }
  blind(f) { return f.me && this.o.blind; }
  give(c, f) { c.owner = f.id; this.cache = []; }
  eff(o, k) { return o[k] * (1 + .02 * Math.min(9, Math.floor(o.xp / 60))); }       // officer level: +2 % per level, civil work gives it too
  cap(f) { let s = 0; for (const o of f.off) s += (1000 + 40 * o.w) * (o.job && o.job !== 'gen' ? .35 : 1); const cs = this.own(f); for (const c of cs) s += N.cityGuard * (.7 + .3 * c.b.wall); return s; }
  quality(f) { const g = f.off.map(o => this.eff(o, 'w')).sort((a, b) => b - a).slice(0, 5); const cs = this.own(f); return (.45 + mean(g) / 160) * (1 + .05 * f.tech[4]) * (1 + Math.min(N.gear[0], (f.gearSpent || 0) / N.gear[1])) * (1 + N.smithArmy * mean(cs.map(c => c.b.smith - 1))); }
  over(f, n) { return clamp((n - N.admin[0]) * N.admin[1] - .008 * f.tech[3], 0, N.admin[2]); }   // cost of ruling many cities; State techniques soften it
  cityGold(f, c, n) { const mult = 1 + N.market * (c.b.market - 1) + N.house * (c.b.house - 1) + (c.gov ? N.govPol * this.eff(c.gov, 'p') / 100 : N.noGov) + .02 * f.tech[2] + .008 * f.tech[3] + (c.order - 60) / 600 + (c.calling === 'market' ? .15 : 0) - this.over(f, n); return (N.goldPerIndustry * c.ind + N.goldPerTown * c.town) * mult; }
  buildCost(f, c, L, b) { const k = (1 - N.smithCost * (c.b.smith - 1) - .02 * f.tech[1]) * (b === 'house' ? N.houseDear : 1); return N.cost[L].map(x => x * k); }
  slots(c) { return N.baseSlots + N.houseSlots * (c.b.house - 1) + (c.ind + c.land + c.town > 2100 ? 2 : 0) + (c.owner >= 0 ? Math.floor(this.f[c.owner].tech[1] / 3) : 0); }
  usedSlots(c) { return sum(BUILDS.map(b => b === 'house' ? 0 : Math.max(0, c.b[b] - 1))); }
  loadOf(c) { return N.load[0] + N.load[1] * (c.b.market - 1) + (c.b.port > 1 ? 6 * (c.b.port - 1) : 0) + (c.calling === 'market' || c.calling === 'port' ? 8 : 0); }
  neigh(f) { const s = new Set(); for (const c of this.own(f)) for (const j of LINKS[c.id]) if (this.c[j].owner !== f.id && this.c[j].owner >= 0) s.add(this.c[j].owner); return [...s].map(i => this.f[i]); }
  bond(a, b, d) { a.rel[b.id] = clamp(a.rel[b.id] + d, -100, 100); b.rel[a.id] = a.rel[b.id]; }

  // ------------------------------------------------------------------- jobs --
  jobs(f) {
    const cs = this.own(f); for (const c of cs) c.gov = null; for (const o of f.off) o.job = null;
    if (!cs.length) return;
    const S = f.S, left = () => f.off.filter(o => !o.job), take = (job, score) => { const l = left(); if (!l.length) return null; let b = l[0]; for (const o of l) if (score(o) > score(b)) b = o; b.job = job; return b; };
    // soldiers first: the more warlike the style, the more of the good fighters stay with the army
    const nGen = Math.round(f.off.length * (S.army >= 1 ? .5 : S.army >= .7 ? .32 : .22)); for (let i = 0; i < nGen; i++) take('gen', o => o.w - .3 * o.p);
    const rich = [...cs].sort((a, b) => (b.ind + b.town) - (a.ind + a.town));
    for (const c of rich.slice(0, 10)) c.gov = take('gov', o => o.p);
    for (let i = 0; i < 1 + Math.floor(cs.length / 4); i++) take('eng', o => o.p + o.i * .5);
    const slots = sum(cs.map(c => Math.ceil(c.b.market / 2) + (c.b.port > 1 ? 1 : 0)));
    const want = [['merch', Math.min(S.merch, slots), o => o.i + o.p], ['schol', Math.min(S.schol, sum(cs.map(c => c.b.acad))), o => o.i], ['envoy', S.envoy, o => o.p + o.i * .6]].map(x => ({ j: x[0], n: x[1], s: x[2], got: 0 }));
    for (let guard = 0; guard < 20; guard++) { const w = want.filter(x => x.got < x.n).sort((a, b) => a.got / a.n - b.got / b.n)[0]; if (!w) break; if (!take(w.j, w.s)) break; w.got++; }
    for (const o of left()) o.job = f.style === 'lazy' ? 'idle' : 'search';
  }
  n(f, job) { return f.off.filter(o => o.job === job); }

  // ----------------------------------------------------------------- monthly --
  month() {
    const m = this.t % 12, R = this.R;
    // the people's wants: crazes start, end, and are partly served by others
    for (const c of this.c) {
      for (let k = 0; k < 8; k++) c.glut[k] *= N.glutDecay;
      if (c.craze) { if (--c.craze.left <= 0) c.craze = null; else if (R() < .10) c.glut[c.craze.cat] = Math.min(N.glutMax, c.glut[c.craze.cat] + .15); }
      else if (R() < N.crazeP) { let k = Math.floor(R() * 8); if (k === c.cat) k = (k + 1 + Math.floor(R() * 6)) % 8; c.craze = { cat: k, mul: N.crazeMul[0] + R() * (N.crazeMul[1] - N.crazeMul[0]), left: N.crazeLen[0] + Math.floor(R() * (N.crazeLen[1] - N.crazeLen[0])) }; }
    }
    for (const f of this.f) if (f.alive) { if (this.t % 3 === 0) this.jobs(f); this.income(f, m); }
    for (const f of this.f) if (f.alive) { this.trade(f); this.build(f); this.luxuries(f); this.research(f); this.envoys(f); this.draft(f); this.settle(f); }
    const order = this.f.filter(f => f.alive).sort(() => R() - .5); for (const f of order) if (f.alive) this.war(f);
    for (const f of this.f) if (f.alive) { this.trouble(f); this.victory(f); }
    if (m === 11) this.yearEnd();
    this.t++;
  }
  income(f, m) {
    const cs = this.own(f), n = cs.length; let g = 0, tax = 0; const know0 = f.know;
    for (const c of cs) {
      tax += this.cityGold(f, c, n) + (c.b.port > 1 ? N.portFee * (c.b.port - 1) : 0) + (c.b.smith > 1 ? N.arms * (c.b.smith - 1) : 0) + N.students * (c.b.acad - 1) * (1 + f.nTech / 15);
      const cm = 1 + N.camp * (c.b.camp - 1) + .04 * f.tech[1]; f.wood += c.wp * N.campWood * cm; f.min += c.mp * N.campMin * cm;
      c.stock = Math.min(N.store[0] + N.store[1] * (c.b.market - 1), c.stock + N.crates[0] + c.ind / N.crates[1] + N.crates[2] * (c.b.market - 1));
      f.know += (c.b.acad - 1) * N.acad * (c.calling === 'acad' ? 1.3 : 1); f.cult += (c.b.temple - 1) * N.temple * (c.calling === 'acad' ? 1.3 : 1);
      if (c.gov && f.gold > N.govCost) {
        f.gold -= N.govCost; const v = N.govGain[0] + this.eff(c.gov, 'p') / N.govGain[1] + .15 * f.tech[0]; const k = [['ind', .14], ['town', .07 + (f.style === 'diplomat' ? .02 : 0)], ['land', .75 * 9 / 12 * f.S.val.food]].filter(x => c[x[0]] < 999).sort((a, b) => b[1] - a[1])[0];
        if (k) c[k[0]] = Math.min(999, c[k[0]] + v); c.gov.xp += 1;
      }
      if (c.town < 999) c.town = Math.min(999, c.town + .5 * c.b.farm);
      c.order += ((66 + 3 * (c.b.temple - 1) + 1.2 * f.tech[3] + (f.virt - 55) / 8 - Math.max(0, n - N.admin[0]) * .6) - c.order) * .06;
      if (m === 6) f.food += N.foodPerLand * c.land * (1 + N.farm * (c.b.farm - 1) + .035 * f.tech[0] + (c.calling === 'farm' ? .2 : 0)) * (.85 + this.R() * .3);
      f.gold += N.houseIncome * .5 * [...c.posts].filter(x => x !== f.id).length;
    }
    for (const i of f.league) f.gold += N.levy * Math.max(0, this.f[i].inc);
    for (const o of this.n(f, 'schol')) { f.know += this.eff(o, 'i') / N.schola; f.cult += this.eff(o, 'i') / 60; o.xp += 1.2; }
    const np = f.pact.filter((p, i) => p > this.t && this.f[i].alive).length; tax += N.pactTrade * np;
    f.know += 1.5 + N.exchange * Math.min(4, np); f.know += (f.know - know0) * N.perk[1] * (f.s_learn || 0);
    let post = 0; for (const c of this.c) if (c.posts.has(f.id)) { if (c.owner >= 0 && c.owner !== f.id && f.rel[c.owner] < -35) { c.posts.delete(f.id); continue; } post += N.houseIncome * (.4 + .6 * (f.houseLv || 1)) * (1 + .06 * f.tech[2]); }
    f.posts = this.c.filter(c => c.posts.has(f.id)).length;
    g = tax + post - N.salary * f.off.length; f.gold += g; const over = Math.max(0, f.army - N.pay[0]) / 1000 * N.pay[1]; f.gold = Math.max(0, f.gold - over); g -= over; if (f.gold > 600 && g > 0) { const x = Math.min(f.gold - 600, (g + f.tradeInc) * N.court * (f.style === 'lazy' ? .3 : f.S.army >= 1 ? 1.8 : 1)); f.gold -= x; f.gearSpent = (f.gearSpent || 0) + x; f.prestige += x / 120; } f.profit += post; f.inc = f.inc * .9 + g * .1; f.tradeInc = f.tradeInc * .92 + post * .08;
    f.food -= f.army / N.troopsPerFood; if (f.food < 0) { f.food = 0; f.army *= .94; for (const c of cs) c.order -= 3; }
    // grain market: sell the surplus, buy when short
    const need = f.army / N.troopsPerFood * 12; if (f.food > need * 1.6 + 2000) { const s = (f.food - need * 1.6 - 2000) * .25; f.food -= s; f.gold += s * .108; } else if (f.food < need * .25 && f.gold > 300) { const b = Math.min(need * .3, f.gold * .4 / .13); f.food += b; f.gold -= b * .13; }
    // searching: treasures, officers
    for (const o of this.n(f, 'search').slice(0, 4)) { if (f.gold < 60) break; f.gold -= 15; o.xp += 1; if (this.R() < .025 + this.eff(o, 'i') / 2600) f.tre++; if (f.off.length < 5 + 2.6 * n + (f.prestige / 260) && this.freeOff.length && this.R() < .05 + this.eff(o, 'i') / 1500) { const k = Math.floor(this.R() * this.freeOff.length); f.off.push(this.freeOff.splice(k, 1)[0]); } }
    // settlers: a well-housed, orderly city draws talent by itself
    if (f.off.length < 4 + 2.6 * n + f.prestige / 260 && this.R() < .012 * sum(cs.map(c => c.b.house)) ) { const r = () => 35 + Math.floor(this.R() * 45); f.off.push({ w: r(), i: r(), p: r(), xp: 0, job: null }); }
    if (f.tre > 6 && f.S.path !== 'trade') { f.tre--; f.gold += N.treasure * .6; }
    f.prestige += .15 * f.tech[3] + .25 * sum(cs.map(c => c.b.temple - 1)) + (f.league.size ? .8 : 0);
  }
  // ------------------------------------------------------------------ trade --
  open(f, c) { return c.owner === f.id || c.owner < 0 || f.rel[c.owner] > -30; }
  knows(f, c) { return c.owner === f.id || c.posts.has(f.id) || (c.owner >= 0 && f.pact[c.owner] > this.t) || this.own(f).some(x => DIST[x.id][c.id] <= N.info); }
  price(o, c, cat, tier, f) { const w = c.craze && c.craze.cat === cat ? c.craze.mul : c.cat === cat ? .8 : 1; return N.tier[tier] * (1 + N.distance * Math.min(N.distCap, DIST[o.id][c.id])) * w * (1 - c.glut[cat]) * (1 + .02 * f.tech[2] + .02 * f.tech[1] + N.perk[0] * (f.s_trade || 0)) * (c.posts.has(f.id) ? 1.1 : 1); }
  evalTrip(f, a, b, known) {
    const d = DIST[a.id][b.id], q = this.loadOf(a), own = Math.min(q, a.stock), buy = q - own, fresh = known ? b.craze : null, keep = b.craze; if (!known) b.craze = null;
    const p1 = this.price(a, b, a.cat, a.tier, f); const cost = buy * N.tier[a.tier] * 1.04 + N.wages; const rev = q * p1 * (1 - q * N.glut / 2);
    const q2 = q * .7, p2 = this.price(b, a, b.cat, b.tier, f); const back = q2 * (p2 * (1 - q2 * N.glut / 2) - N.tier[b.tier] * 1.04);
    b.craze = keep; const sea = a.water && b.water; const mon = Math.max(2, Math.ceil(2 * d / (sea ? N.speedWater : N.speed)));
    const risk = clamp((N.risk * (sea ? 1.25 : 1) + (b.owner >= 0 && f.rel[b.owner] < 0 ? .006 : 0)) * (1 - .06 * f.tech[2]) * 2 * d, 0, .5);
    return { d, q, own, cost, rev, back: Math.max(0, back), mon, risk, net: (rev + Math.max(0, back)) * (1 - risk * N.lossShare) - cost - own * N.tier[a.tier] * .35 };
  }
  trade(f) {
    for (const v of f.carav) { if (--v.left > 0) continue; const lost = this.R() < v.risk; const gain = (v.rev + v.back) * (lost ? 1 - N.lossShare : 1); f.gold += gain; const p = gain - v.cost; f.profit += Math.max(0, p); f.tradeInc += p * .08; f.stats.trips++; if (lost) f.stats.lost++;
      v.o.xp += 2 + v.d; if (v.to.owner >= 0 && v.to.owner !== f.id) { this.bond(f, this.f[v.to.owner], v.craze ? 3 : 1.5); this.f[v.to.owner].gold += v.rev * .04; } if (v.craze) { f.prestige += 3; if (v.to.owner === f.id) v.to.order += 3; } }
    f.carav = f.carav.filter(v => v.left > 0);
    if (!f.S.merch) return;
    const busy = new Set(f.carav.map(v => v.o)); const cs = this.own(f);
    for (const o of this.n(f, 'merch')) {
      if (busy.has(o) || !cs.length) continue; const use = {}; f.carav.forEach(v => use[v.from.id] = (use[v.from.id] || 0) + 1);
      const from = cs.filter(c => (use[c.id] || 0) < Math.ceil(c.b.market / 2) + (c.b.port > 1 ? 1 : 0)).sort((a, b) => b.stock * N.tier[b.tier] - a.stock * N.tier[a.tier])[0]; if (!from) break;
      let best = null, list = [];
      if (this.o.routes === 'repeat' && f.me) { f.route = f.route || {}; let to = f.route[from.id]; if (to && this.open(f, to)) { const e = this.evalTrip(f, from, to, true); if (e.cost < f.gold * .6 && e.net > 20) best = { to, e }; else continue; } }
      if (!best) { for (const to of this.c) { if (to === from || !this.open(f, to)) continue; const d = DIST[from.id][to.id]; if (d < 2 || d > 7 + f.tech[2] * .5) continue; const e = this.evalTrip(f, from, to, this.o.routes === 'repeat' && f.me ? false : this.knows(f, to)); if (e.cost > f.gold * .6 || e.net < 20) continue; list.push({ to, e, v: e.net / e.mon * (1 + (this.R() - .5) * 1.2 * (1 - f.skill)) }); }
        if (f.me && list.length) { const top = Math.max(...list.map(x => x.e.net / x.e.mon)); this.pick.trip.push([this.t, list.filter(x => x.e.net / x.e.mon >= .7 * top).length]); }
        list.sort((a, b) => b.v - a.v); best = this.blind(f) ? list[Math.floor(this.R() * list.length)] : list[0]; if (best && f.me && this.o.routes === 'repeat') f.route[from.id] = best.to; }
      if (!best) continue;
      const e = this.evalTrip(f, from, best.to, true); f.gold -= e.cost; from.stock -= e.own; const craze = best.to.craze && best.to.craze.cat === from.cat;
      best.to.glut[from.cat] = Math.min(N.glutMax, best.to.glut[from.cat] + e.q * N.glut); from.glut[best.to.cat] = Math.min(N.glutMax, from.glut[best.to.cat] + e.q * .7 * N.glut); if (craze) best.to.craze.left -= 1;
      const quality = 1 + (this.eff(o, 'i') + this.eff(o, 'p') - 120) / 600; f.carav.push({ o, from, to: best.to, d: e.d, left: e.mon, risk: e.risk, rev: e.rev * quality, back: e.back * quality, cost: e.cost, craze }); f.stats.dec++;
      if (f.me && craze) this.say(`caravan ${from.key} → ${best.to.key}, craze ×${best.to.craze.mul.toFixed(1)}, ${e.mon} months`);
    }
    // a trading house abroad
    if (f.posts < Math.min(f.S.houses, N.houseMax) && f.gold > N.houseCost[0] * 2 && f.wood > N.houseCost[1] * 1.5 && this.R() < .35) {
      const have = new Set(this.c.filter(c => c.posts.has(f.id)).map(c => c.region)); const opt = this.c.filter(c => c.owner !== f.id && c.owner >= 0 && !c.posts.has(f.id) && c.posts.size < 3 && f.rel[c.owner] >= 10);
      opt.sort((a, b) => ((have.has(a.region) ? 0 : 40) + a.town / 10 + f.rel[a.owner] / 4) < ((have.has(b.region) ? 0 : 40) + b.town / 10 + f.rel[b.owner] / 4) ? 1 : -1);
      if (opt[0]) { f.gold -= N.houseCost[0]; f.wood -= N.houseCost[1]; opt[0].posts.add(f.id); f.posts++; f.stats.dec++; if (f.me) this.say(`trading house opened in ${opt[0].key} (${f.posts})`); }
    }
  }
  // -------------------------------------------------------------- buildings --
  gain(f, c, b, V) {   // worth of one more level, in gold a month, seen by this style
    const base = N.goldPerIndustry * c.ind + N.goldPerTown * c.town, prof = f.S.merch ? 1 : .35;
    switch (b) {
      case 'farm': return N.farm * 9 * c.land / 12 * V.food + .5 * .05 * 24 + V.order * .3;
      case 'market': return N.market * base + prof * (N.crates[2] * N.tier[c.tier] * .9 + N.load[1] * N.tier[c.tier] * .10) + (c.b.market % 2 === 0 ? prof * 5 : 0);
      case 'house': return N.house * base + 7 + (this.slots(c) - this.usedSlots(c) < 2 ? 14 : 0);
      case 'smith': return N.arms * .8 + N.smithCost * 60 + V.army * 4;
      case 'acad': return N.acad * V.know + N.students;
      case 'temple': return N.temple * V.cult + V.order * 1.2 + 2;
      case 'wall': return V.def * 8 * (1 + this.fear(f));
      case 'port': return N.portFee + prof * (6 * N.tier[c.tier] * .10 + (c.b.port === 1 ? 14 : 3));
      case 'camp': return N.camp * (c.wp * N.campWood * V.wood + c.mp * N.campMin * V.min) * .8;
    }
  }
  fear(f) { const mine = f.army * this.quality(f) + 1; let w = 0; for (const g of this.neigh(f)) if (f.rel[g.id] < 55 && f.pact[g.id] <= this.t) w = Math.max(w, g.army * this.quality(g) / mine); return clamp(w - .6, 0, 2.5); }
  options(f, V) {
    const out = [];
    for (const c of this.own(f)) { if (c.build) continue; const free = this.slots(c) - this.usedSlots(c);
      for (const b of BUILDS) { const L = c.b[b]; if (!L || L >= (c.calling ? 5 : 4) || (L === 4 && b !== c.calling && b !== 'house' && f.tech[1] < 5)) continue; if (b !== 'house' && free <= 0) continue;
        const k = this.buildCost(f, c, L + 1, b); const g = k[0] + k[1] * 1.6 + k[2] * 3; out.push({ c, b, L: L + 1, k, roi: this.gain(f, c, b, V) / g }); } }
    return out;
  }
  build(f) {
    const eng = this.n(f, 'eng'); let work = sum(eng.map(o => N.workRate[0] + this.eff(o, 'p') / N.workRate[1])); eng.forEach(o => o.xp += 1.2);
    const cs = this.own(f), jobs = cs.filter(c => c.build);
    for (const c of jobs) { c.build.left -= (work / Math.max(1, Math.min(jobs.length, eng.length + 1)) * (jobs.indexOf(c) <= eng.length ? 1 : 0)) + (c.gov ? 4 + this.eff(c.gov, 'p') / 20 : 2); if (c.build.left <= 0) { c.b[c.build.b] = c.build.L; f.prestige += c.build.L * 2; f.stats.built++; if (f.me && c.build.L >= 3) this.say(`${c.key}: ${c.build.b} level ${c.build.L}`);
        if (!c.calling && c.b[c.build.b] >= 4) { c.calling = ['farm', 'market', 'acad', 'wall', 'smith', 'port'].includes(c.build.b) ? c.build.b : { trader: 'market', scholar: 'acad', conqueror: 'wall', diplomat: 'acad' }[f.style] || (c.b.market >= c.b.acad ? 'market' : 'acad'); if (f.me) this.say(`${c.key} becomes a ${c.calling} city`); } c.build = null; } }
    const reserve = this.saving(f); const maxNew = f.style === 'lazy' ? (this.R() < .15 ? 1 : 0) : 1 + Math.floor(cs.length / 3) + (f.gold > 6000 ? 1 : 0);
    for (let k = 0; k < maxNew; k++) {
      let L = this.options(f, f.S.val).filter(x => f.gold - reserve > x.k[0] * 1.15 && f.wood > x.k[1] && f.min > x.k[2]); if (!L.length) return;
      if (f.me && k === 0) { const top = Math.max(...L.map(x => x.roi)); this.pick.build.push([this.t, L.filter(x => x.roi >= .7 * top).length, new Set(L.filter(x => x.roi >= .7 * top).map(x => x.b)).size]); }
      const open = this.o.opening && f.me && this.t < 60 ? this.o.opening : null;
      for (const x of L) x.v = x.roi * (1 + (this.R() - .5) * 1.6 * (1 - f.skill)) * (open && x.b === open && x.L <= 4 ? 5 : 1) * (this.o.governors === 'auto' && f.me ? .7 + this.R() * .6 : 1);
      if (this.o.noDefence && f.me) L = L.filter(x => x.b !== 'wall'); if (this.o.noEconomy && f.me) L = L.filter(x => ['wall', 'smith', 'camp'].includes(x.b)); L.sort((a, b) => b.v - a.v); const x = this.blind(f) ? L[Math.floor(this.R() * L.length)] : L[0]; if (!x) return;
      f.gold -= x.k[0]; f.wood -= x.k[1]; f.min -= x.k[2]; x.c.build = { b: x.b, L: x.L, left: N.work[x.L] }; f.stats.dec++;
    }
    // surplus wood and minerals go to market, shortages are bought
    if (f.wood > 900) { f.wood -= 200; f.gold += 200 * 1.2; } if (f.min > 700) { f.min -= 150; f.gold += 150 * 2.4; }
    if (f.wood < 80 && f.gold > 500) { f.wood += 80; f.gold -= 80 * 2.4; } if (f.min < 50 && f.gold > 500) { f.min += 50; f.gold -= 50 * 5; }
  }
  saving(f) { return f.savingFor ? Math.min(f.savingFor, f.gold * .75) : 100 + f.off.length * 5; }
  // ----------------------------------------------- where a rich realm spends --
  luxuries(f) {
    if (f.style === 'lazy') return; const cs = this.own(f), rest = f.gold - this.saving(f) - 500; if (rest < 400) return;
    // patronage: gold for knowledge, limited by the academies
    const room = N.patron[1] * this.n(f, 'schol').length; const k = Math.min(room, rest * .3 / N.patron[0]); if (k > 1 && f.S.val.know * 1.6 >= N.patron[0] * .6) { f.know += k; f.gold -= k * N.patron[0]; }
    // great works: each dearer than the last
    const w = f.works || 0, g = N.works[0] * Math.pow(N.works[4], w); if (!f.workLeft && f.gold - this.saving(f) > g * 1.3 && f.wood > N.works[1] && f.min > N.works[2] && this.R() < .2 * f.S.val.cult / 2) { f.gold -= g; f.wood -= N.works[1]; f.min -= N.works[2]; f.workLeft = N.works[3]; f.stats.dec++; }
    if (f.workLeft && --f.workLeft === 0) { f.works = w + 1; f.cult += N.workGain[0]; f.prestige += N.workGain[1]; const c = cs[Math.floor(this.R() * cs.length)]; c.order += 6; if (f.me) this.say(`great work no. ${f.works} finished in ${c.key}`); }
    // a poor friend with land to spare sells a border city (once in four years)
    if (f.S.army < 1 && f.gold > N.buyCity[0] && this.t - (f.bought || -99) > 48) { const x = cs.flatMap(c => LINKS[c.id]).map(j => this.c[j]).filter(c => c.owner >= 0 && c.owner !== f.id && f.rel[c.owner] >= 50 && this.own(this.f[c.owner]).length >= 3)[0];
      if (x) { const g = this.f[x.owner], price = N.buyCity[0] * .5 + N.buyCity[1] * (x.ind + x.town + x.land); if (f.gold > price + 1500) { f.gold -= price; g.gold += price; f.bought = this.t; this.give(x, f); x.build = null; x.posts.delete(f.id); f.stats.dec++; f.stats.bought = (f.stats.bought || 0) + 1; if (f.me) this.say(`bought ${x.key} from ${g.key} for ${price | 0} gold`); } } }
    // better trading houses
    if (f.S.houses > 4 && f.posts && (f.houseLv || 1) < 3 && rest > N.houseUp * f.posts * (f.houseLv || 1)) { f.gold -= N.houseUp * f.posts * (f.houseLv || 1); f.houseLv = (f.houseLv || 1) + 1; f.stats.dec++; }
  }
  // --------------------------------------------------------------- research --
  research(f) {
    const cost = (N.tech0 + N.techStep * f.nTech) * (1 + N.techWide * Math.max(0, this.own(f).length - 3)); if (f.know < cost || f.nTech >= N.techMax) return; f.know -= cost;
    const w = [0, 1, 2, 3, 4].map(s => 1 / (1 + .12 * f.tech[s])); const draw = () => { let x = this.R() * sum(w); for (let s = 0; s < 5; s++) { x -= w[s]; if (x <= 0) return { s, z: .75 + this.R() * .6 }; } return { s: 4, z: 1 }; };
    const hand = this.o.noDraft && f.me ? [draw()] : [draw(), draw(), draw()]; if (f.kept) hand.push(f.kept); hand.sort((a, b) => f.S.schools[b.s] * b.z - f.S.schools[a.s] * a.z);
    const c = !this.blind(f) && this.R() < f.skill ? hand[0] : hand[Math.floor(this.R() * hand.length)]; f.kept = hand.find(x => x !== c) || null; f.tech[c.s] += c.z; f.nTech++; f.prestige += 4; f.stats.dec++;
  }
  // -------------------------------------------------------------- diplomacy --
  // would a bind itself to b? A conqueror keeps its hands free against weaker neighbours
  agrees(a, b) {
    if (a.S.army < 1) return true; const nb = this.neigh(a); if (!nb.includes(b)) return a.pact.filter(p => p > this.t).length < 5;
    if (nb.filter(x => a.pact[x.id] > this.t).length >= N.conqPacts) return false; const r = a.army * this.quality(a) / (b.army * this.quality(b) + 1); return this.R() < clamp(1.1 - .6 * r, .03, .8);
  }
  envoys(f) {
    for (const g of this.f) if (g.id > f.id && g.alive) { f.rel[g.id] *= N.relDrift; if (f.pact[g.id] > this.t) f.rel[g.id] += .5; g.rel[f.id] = f.rel[g.id]; if (f.pact[g.id] === this.t && f.rel[g.id] > 35 && this.agrees(f, g) && this.agrees(g, f)) f.pact[g.id] = g.pact[f.id] = this.t + N.pactMonths; }
    const nb = new Set(this.neigh(f).map(g => g.id)); const others = this.f.filter(g => g.alive && g !== f); if (!others.length) return;
    for (const o of this.n(f, 'envoy')) {
      if (f.gold < 200) break; const big = this.f.filter(g => g.alive).sort((a, b) => this.own(b).length - this.own(a).length)[0];
      const val = g => (nb.has(g.id) ? 30 : 0) + (g.style === 'conqueror' ? 8 : 0) + (f.rel[g.id] > 20 && f.rel[g.id] < 75 ? 25 : 0) + this.own(g).length * 1.5 - (f.rel[g.id] > 85 ? 60 : 0) - (f.rel[g.id] < -40 ? 20 : 0) + this.R() * 25 * (1.4 - f.skill);
      const g = [...others].sort((a, b) => val(b) - val(a))[0]; const lvl = f.gold > 5000 && f.S.envoy > 1 ? 2 : f.gold > 1800 ? 1 : 0, gift = N.envoyGift[lvl]; f.gold -= gift; g.gold += gift * .6;
      this.bond(f, g, (N.envoyRel[0] + this.eff(o, 'p') / N.envoyRel[1]) * N.giftK[lvl] * (1 + .06 * f.tech[3] + N.perk[2] * (f.s_league || 0)) * (1 - Math.max(0, f.rel[g.id]) / 130) * (.7 + f.virt / 200)); o.xp += 1.4;
      if (f.rel[g.id] >= N.pactAt && f.pact[g.id] <= this.t && this.R() < .3 && this.agrees(g, f) && this.agrees(f, g)) { f.pact[g.id] = g.pact[f.id] = this.t + N.pactMonths; f.prestige += 8; f.stats.dec++; if (f.me) this.say(`pact with ${g.key}`); }
      if (f.S.path === 'league' || f.S.path === 'any') if (f.rel[g.id] >= N.leagueAt && f.pact[g.id] > this.t && !f.league.has(g.id) && f.prestige > 250 && this.R() < .2) { f.league.add(g.id); f.prestige += 15; if (f.me) this.say(`${g.key} joins the league (${f.league.size})`); }
    }
    // the weak buy peace: tribute to the strongest threatening neighbour for a year
    if ((f.S.army < 1 || f.me) && f.style !== 'lazy' && !(this.o.noDefence && f.me) && this.t % 3 === 1) { const q = f.army * this.quality(f); const g = this.neigh(f).filter(x => x.S.army >= .7 && f.pact[x.id] <= this.t && f.rel[x.id] > -55 && f.rel[x.id] < 60 && x.army * this.quality(x) > .9 * q).sort((a, b) => b.army - a.army)[0];
      f.tribK = Math.max(1, (f.tribK || 1) - .03); const ratio = g ? g.army * this.quality(g) / (q + 1) : 0;
      if (g && this.R() < (f.me ? .75 : .3) && this.R() < clamp(.95 - .2 * ratio, .15, .7) && !(g.me && g.S.army >= 1)) { const pay = (60 + (f.inc + f.tradeInc) * N.tribute[1] * N.tribute[0]) * f.tribK; f.tribK = Math.min(2, f.tribK + .4); if (f.gold > pay * .5) { f.gold -= Math.min(f.gold, pay); g.gold += pay; f.pact[g.id] = g.pact[f.id] = this.t + N.tribute[0]; this.bond(f, g, 6); f.prestige -= 4; f.stats.trib = (f.stats.trib || 0) + 1; if (f.me) this.say(`tribute to ${g.key}: ${pay | 0} gold for a year of peace`); } } }
    for (const id of [...f.league]) if (!this.f[id].alive || f.rel[id] < 40) f.league.delete(id);
    if (!f.me && this.R() < .02) { const g = others[Math.floor(this.R() * others.length)]; if (!g.me && f.rel[g.id] > 15 && this.agrees(g, f) && this.agrees(f, g)) { f.pact[g.id] = g.pact[f.id] = this.t + N.pactMonths; this.bond(f, g, 12); } }
  }
  settle(f) {   // an empty city next door is resettled: no battle, but gold, wood, seed grain and a governor
    if (f.style === 'lazy' || f.gold < N.settle[0] * 1.3 || f.wood < N.settle[1] || f.food < N.settle[2] * 1.5) return; const n = this.own(f).length; if (n > 2 && f.off.length < n * 1.6) return;
    if (this.R() > (f.me ? N.settleP.player : f.S.army >= 1 ? N.settleP.conqueror : N.settleP.other)) return;
    const opt = [...new Set(this.own(f).flatMap(c => LINKS[c.id]))].map(j => this.c[j]).filter(c => c.owner < 0).sort((a, b) => b.ind + b.town + b.land - a.ind - a.town - a.land)[0]; if (!opt) return;
    f.gold -= N.settle[0]; f.wood -= N.settle[1]; f.food -= N.settle[2]; this.give(opt, f); opt.order = 58; opt.ind *= .8; opt.town *= .8; opt.land *= .85; f.prestige += 12; f.stats.dec++; f.stats.settled = (f.stats.settled || 0) + 1; if (f.me) this.say(`settled the empty city ${opt.key}`);
  }
  // -------------------------------------------------------------------- war --
  draft(f) {
    const fear = this.fear(f); let want = this.cap(f) * clamp(f.S.army + (f.S.army < 1 ? fear * .35 : 0), .3, 1); if (this.o.noDefence && f.me) want = this.cap(f) * .3;
    want = Math.min(want, (f.food + this.own(f).length * 3500) / 12 * N.troopsPerFood); const room = Math.min(want - f.army, 1500 + 900 * this.own(f).length); if (room < 300) return;
    const x = Math.min(room, Math.max(0, f.gold - 80) * .6 / N.draftGold * 100); const min = x / 100 * N.draftMin; const y = f.min >= min ? x : x * .7; f.army += y; f.gold -= y / 100 * N.draftGold; f.min = Math.max(0, f.min - min);
  }
  five(f) { const n = this.own(f).length; return sum(f.off.map(o => 1000 + 40 * o.w).sort((a, b) => b - a).slice(0, 5)) * 1.15 * (1 + Math.min(1, n / N.secondArmy)); }   // five generals; a large realm sends a second army
  defence(g, c, a) {   // what stands behind the walls of c when a attacks
    const front = Math.max(1, this.own(g).filter(x => LINKS[x.id].some(j => this.c[j].owner !== g.id)).length); let own = Math.min(24000, g.army * (n => n === 1 ? .8 : n === 2 ? .68 : clamp(N.stand[0] / front + N.stand[1], .12, N.stand[2]))(this.own(g).length)) * this.quality(g) + N.militia * c.b.house * c.order / 70;
    const help = []; for (const h of this.f) if (h.alive && h !== g && h !== a && g.pact[h.id] > this.t && g.rel[h.id] > 50 && this.own(h).some(x => DIST[x.id][c.id] <= 4)) help.push(h.army * N.aid * this.quality(h) * (g.league.has(h.id) ? N.aidLeague : 1));
    const aid = sum(help.sort((x, y) => y - x).slice(0, g.league.size ? N.aidMax[1] : N.aidMax[0]));
    let hired = 0; if (!(this.o.noDefence && g.me) && g.style !== 'lazy' && g.gold > 600) hired = Math.min(N.hireMax + N.hireHouse * g.posts, (g.gold - 300) * .4 / N.hire * 100) * .8;
    return { own, aid, hired, k: N.home + N.wall * (c.b.wall - 1) + (c.calling === 'wall' ? .2 : 0) + c.order / 1000 + .025 * g.tech[1] + (this.own(g).length <= 2 ? N.lastStand : 0) };
  }
  war(f) {
    if (this.t < N.graceAI && !f.me) return; const conq = f.S.army >= 1, me = f.me; if (me && f.S.path !== 'conquest' && f.style !== 'mixed') return;
    let p = conq ? N.attack.conqueror : N.attack.other; if (f.style === 'lazy') p *= .4; if (me) p = conq ? N.attack.player : N.attack.playerMixed; if (this.R() > p) return;
    const lead = Math.max(...this.f.map(g => g.alive ? this.own(g).length : 0)), all = this.c.length; let best = null;
    const rent = conq && f.gold > 1200 ? Math.min(N.hireMax * (me ? 2 : 1), (f.gold - 800) * .4 / N.hire * 100) * .8 : 0; const force = Math.min(this.five(f), f.army * N.march) * this.quality(f) + rent;
    const targets = new Set(); for (const c of this.own(f)) for (const j of LINKS[c.id]) if (this.c[j].owner !== f.id && this.c[j].owner >= 0) targets.add(j);
    for (const j of targets) { const c = this.c[j], g = this.f[c.owner]; const pact = f.pact[g.id] > this.t, friend = f.rel[g.id] >= 60; if (pact && (!conq || me)) continue; if (g.me && this.t < N.gracePlayer[0] + (this.own(g).length <= 2 ? N.gracePlayer[1] : 0)) continue; const D = this.defence(g, c, f); const def = (D.own + D.aid + D.hired * .5) * D.k; let r = force / (def + 500); const need = N.needRatio[me ? 0 : 1] + (this.t - (g.lastWar ?? -99) > 24 ? clamp(g.prestige / N.cause[0], 0, 1.2) * N.cause[1] : 0);   // no just cause against a respected realm
      if (r < need || !me && friend && r < N.greed[0] || pact && (r < N.greed[1] || this.R() > .25 * (1 - f.virt / 110))) continue;
      let w = r * (1 - f.rel[g.id] / 160) * (c.posts.has(f.id) ? .85 : 1); if (this.own(g).length === lead && lead / all > .3) w *= 1.5; if (g.hold && !g.league.has(f.id)) w *= 1.8; if (!best || w > best.w) best = { c, g, D, r, w }; }
    if (!best) return; const { c, g, D } = best; f.stats.dec++; f.lastWar = this.t; if (f.pact[g.id] > this.t) { f.pact[g.id] = g.pact[f.id] = 0; f.prestige -= 40; for (const h of this.f) if (h.alive && h !== f) this.bond(f, h, -12); if (g.me) this.say(`${f.key} breaks its pact with us`); } f.food = Math.max(0, f.food - f.army * .3 / 40 * 2); this.bond(f, g, -22);
    if (rent > 0) f.gold -= rent / .8 / 100 * N.hire;
    if (D.hired > 0) { g.gold -= D.hired / .8 / 100 * N.hire; g.stats.hired++; }
    const r = force * (.8 + this.R() * .4) / ((D.own + D.aid + D.hired) * D.k + 400); const win = this.R() < Math.pow(r, 5) / (1 + Math.pow(r, 5));
    const used = Math.min(this.five(f), f.army * N.march); f.army -= used * (win ? .2 : .45); g.army *= win ? .72 : .88; f.off.forEach(o => { if (o.job === 'gen') o.xp += win ? 4 : 2; });
    if (g.me) this.say(`${f.key} attacks ${c.key}: ${win ? 'LOST' : 'held'} (own ${D.own | 0}, allies ${D.aid | 0}, hired ${D.hired | 0})`);
    if (!win) { f.prestige -= 3; g.prestige += 10; return; }
    if (me) this.say(`took ${c.key} from ${g.key}`); this.take(f, g, c);
  }
  take(f, g, c) {
    this.give(c, f); c.order = 45; c.taken = this.t; c.land *= .92; c.ind *= .9; c.town *= .9; c.build = null; c.posts.delete(f.id); for (const b of BUILDS) if (c.b[b] > 1 && this.R() < .3) c.b[b]--; f.prestige += 6; g.lostCity++; f.gold += g.gold * .15; g.gold *= .85; if (g.hold && !this.holds(g)) { g.hold = null; }
    const left = this.own(g).length; if (g.off.length > 2 && this.R() < .5) { const o = g.off.splice(Math.floor(this.R() * (g.off.length - 1)) + 1, 1)[0]; o.job = null; if (f.off.length < 6 + 2.6 * this.own(f).length) f.off.push(o); else this.freeOff.push(o); }
    // refuge: a friend gives a ruler without land one small city to start again (twice at most)
    if (!left && (g.exile || 0) < 2) { const host = this.f.filter(h => h.alive && h !== g && h !== f && g.rel[h.id] >= N.refuge && this.own(h).length >= 2).sort((a, b) => g.rel[b.id] - g.rel[a.id])[0]; const x = this.c.find(y => y.owner < 0) || host && [...this.own(host)].sort((a, b) => a.ind + a.town - b.ind - b.town)[0];
      if (host && x) { g.exile = (g.exile || 0) + 1; this.give(x, g); x.taken = this.t; x.build = null; g.off = g.off.filter((o, i) => i === 0 || this.R() < .7); g.army = Math.min(g.army, 9000); g.gold *= .4; g.food = 4000; g.wood *= .4; g.min *= .4; g.carav = []; g.hold = null; this.say(`${g.key} loses every city; ${host.key} gives refuge in ${x.key}`); return; } }
    if (!left) { g.alive = false; for (const o of g.off.slice(1)) { o.job = null; if (this.R() < .4 && f.off.length < 6 + 2.6 * this.own(f).length) f.off.push(o); else if (this.R() < .8) this.freeOff.push(o); } g.off = []; for (const x of this.c) x.posts.delete(g.id); for (const h of this.f) h.league.delete(g.id); if (g === this.P && !this.end) this.end = { how: 'destroyed', t: this.t }; this.say(`${g.key} is destroyed by ${f.key}`); }
  }
  // -------------------------------------------- envy, raids, disasters, luck --
  trouble(f) {
    const alive = this.f.filter(g => g.alive), avg = mean(alive.map(g => (g.inc + g.tradeInc) / Math.max(1, this.own(g).length))) + 1, mine = (f.inc + f.tradeInc) / Math.max(1, this.own(f).length); const cs = this.own(f); if (!cs.length) return;
    const guard = clamp(f.army * this.quality(f) / cs.length / 7000 + .12 * (mean(cs.map(c => c.b.wall)) - 1), 0, 1.2);
    if (this.R() < N.envy[0] + N.envy[1] * clamp(mine / avg - 1, 0, 2.5) * (1.25 - .7 * guard)) { f.stats.raids++; const hit = clamp(.20 - .10 * guard, .04, .2); const g0 = f.gold; f.gold *= 1 - hit; const c = cs[Math.floor(this.R() * cs.length)]; c.stock *= .5; c.order -= 4; if (c.build) c.build.left += 20; if (f.me) this.say(`raid on ${c.key}: −${(g0 - f.gold) | 0} gold`); }
    // a war-weary city next door asks to join a well-run, respected realm
    if (f.S.army < 1 && f.style !== 'lazy' && f.prestige > N.petition[0] && mean(cs.map(c => c.order)) >= N.petition[1]) for (const c of cs) for (const j of LINKS[c.id]) { const x = this.c[j], g = this.f[x.owner]; if (!g || g === f || x.order > N.petition[2] || f.pact[g.id] > this.t || this.own(g).length < 2) continue;
      if (this.R() < N.petition[3] * (1 + f.cult / 1500) * (x.taken && this.t - x.taken < 36 ? 2 : 1)) { this.give(x, f); x.order = 62; x.build = null; x.posts.delete(f.id); this.bond(f, g, -18); f.prestige += 20; f.stats.joined = (f.stats.joined || 0) + 1; if (f.me) this.say(`${x.key} leaves ${g.key} and asks to join us`); if (g.hold && !this.holds(g)) g.hold = null; return; } }
    if (this.R() < .028) { const c = cs[Math.floor(this.R() * cs.length)]; const good = this.R() < .45; if (good) { if (this.R() < .5) f.tre++; else f.gold += 150 + f.inc * .5; c.order += 3; } else { const soft = clamp(1 - .06 * f.tech[0] - .08 * (c.b.temple - 1), .4, 1); c.order -= 8 * soft; c.town *= 1 - .06 * soft; f.food *= 1 - .10 * soft; } }
  }
  // -------------------------------------------------------------- victories --
  stage(f, path) {
    const cs = this.own(f);
    if (path === 'trade') { const reg = new Set(this.c.filter(c => c.posts.has(f.id) || c.owner === f.id).map(c => c.region)).size; let s = 0; for (let i = 0; i < 3; i++) if (f.profit >= N.trade.profit[i] && f.posts >= N.trade.houses[i] && reg >= N.trade.regions[i]) s = i + 1; return s; }
    if (path === 'learn') { let s = 0; const a = Math.max(...cs.map(c => c.b.acad), 0); for (let i = 0; i < 3; i++) if (f.nTech >= N.learn.tech[i] && f.cult >= N.learn.cult[i] && a >= i + 2) s = i + 1; return s; }
    const pacts = f.pact.filter((p, i) => p > this.t && this.f[i].alive).length, alive = this.f.filter(g => g.alive).length - 1; const votes = (cs.length + sum([...f.league].map(i => this.own(this.f[i]).length))) / this.c.length + Math.min(.12, f.prestige / 20000); const ord = mean(cs.map(c => c.order));
    let s = 0; if (pacts >= Math.min(alive, N.league.pacts[0])) s = 1; if (s && pacts >= Math.min(alive, N.league.pacts[1]) && f.league.size >= 2 && ord >= N.league.order - 4) s = 2; if (s === 2 && votes >= N.league.votes && f.league.size >= Math.min(N.league.members, alive) && f.prestige >= N.league.prestige && ord >= N.league.order) s = 3; return s;
  }
  holds(f) { return f.hold.path === 'trade' ? f.posts >= N.trade.houses[2] - 2 : f.hold.path === 'learn' ? this.own(f).some(c => c.b.acad >= 4) : this.stage(f, 'league') >= 2 && f.league.size >= 2; }
  victory(f) {
    if (f.won) return; const n = this.own(f).length;
    if (n >= N.conquest) return this.win(f, 'conquest');
    f.savingFor = 0; if (f.style === 'lazy' || f.style === 'conqueror' && !f.me) return;
    if (f.hold) { f.hold.left--; if (!this.holds(f)) { f.hold.left += 3; f.hold.bad = (f.hold.bad || 0) + 1; if (f.hold.bad > 6) { f.hold = null; if (f.me) this.say('the final year failed'); return; } }
      if (!f.me && this.P && this.P.alive && this.P.style !== 'lazy' && f.hold.left % 3 === 0 && this.P.gold > 900 && !this.P.league.has(f.id) && this.R() < N.rivalHinder) { this.P.gold -= 300; f.hold.left += 3; this.P.stats.dec++; this.P.stats.hinder = (this.P.stats.hinder || 0) + 1; }
      if (f.hold.left % 3 === 0) { const strong = clamp(.35 + (f.army * this.quality(f) + 3000 * f.pact.filter(p => p > this.t).length) / 60000 + f.tech[3] * .02, .4, .88); if (this.R() > strong) { f.hold.left += 2; f.gold *= .93; } }
      if (f.hold.left <= 0) this.win(f, f.hold.path); return; }
    if (this.closed?.size === 3 || this.t - (f.lastWar ?? -99) < N.quiet) return;
    for (const path of ['trade', 'learn', 'league']) { if (this.closed?.has(path)) continue; if (path === 'league' && !f.league.size) continue; const s = this.stage(f, path); f.best = Math.max(f.best || 0, s); f['s_' + path] = f['s_' + path] || 0; if (s > f['s_' + path]) { f['s_' + path] = s; f.prestige += 25 * s; if (f.me) this.say(`milestone: ${path} ${s}/3`); }
      if (s < 3 || !f.me && this.R() > N.rivalDither) continue; const L = N[path === 'league' ? 'league' : path]; const gold = path === 'learn' ? L.cost[0] : L.gold;
      if (f.gold >= gold && (path !== 'trade' || f.tre >= L.tre) && (path !== 'learn' || f.wood >= L.cost[1] && f.min >= L.cost[2])) { f.gold -= gold; if (path === 'trade') f.tre -= L.tre; if (path === 'learn') { f.wood -= L.cost[1]; f.min -= L.cost[2]; } f.hold = { path, left: Math.round(L.hold * (f.me ? 1 : N.rivalHold)) }; this.say(`${f.key} proclaims: ${path}`); for (const g of this.f) if (g.alive && g !== f && !f.league.has(g.id)) this.bond(f, g, -8); return; }
      f.savingFor = gold * 1.05; if (path === 'trade' && f.tre < L.tre && f.gold > 1500 && this.R() < .3) { f.tre++; f.gold -= N.treasure; } if (path === 'learn') { if (f.wood < L.cost[1] && f.gold > 400) { f.wood += 60; f.gold -= 140; } if (f.min < L.cost[2] && f.gold > 400) { f.min += 40; f.gold -= 190; } } }
  }
  win(f, how) { f.won = how; f.hold = null; if (f.me) { if (!this.end) this.end = { how, t: this.t }; this.say(`VICTORY: ${how}`); } else { this.rivalWins.push({ how, t: this.t, who: f.key }); (this.closed = this.closed || new Set()).add(how); this.say(`rival ${f.key} wins ${how}`); } }
  snapshot(f) {
    const cs = this.own(f), q = this.quality(f); const allied = sum(this.f.map(h => h.alive && h !== f && f.pact[h.id] > this.t && f.rel[h.id] > 50 ? h.army * N.aid * this.quality(h) * (f.league.has(h.id) ? N.aidLeague : 1) : 0).sort((a, b) => b - a).slice(0, f.league.size ? N.aidMax[1] : N.aidMax[0])); const hired = Math.min(N.hireMax + N.hireHouse * f.posts, Math.max(0, f.gold - 300) * .4 / N.hire * 100) * .8;
    const o = { y: this.t / 12 | 0, alive: f.alive, cities: cs.length, tax: f.inc, trade: f.tradeInc, inc: f.inc + f.tradeInc, gold: f.gold, army: f.army * q, reach: f.army * q + allied + hired, tech: f.nTech, cult: f.cult, posts: f.posts, pacts: f.pact.filter(p => p > this.t).length, prestige: f.prestige, lv: mean(cs.map(c => sum(BUILDS.map(b => Math.max(0, c.b[b] - 1))))), off: f.off.length };
    const q5 = [o.inc / 1200, o.reach / 60000, o.tech / 18, (o.cult + o.prestige) / 1800, o.cities / 8]; o.power = f.alive ? 100 * mean(q5.map(Math.sqrt)) : 0; return o;
  }
  yearEnd() { if (this.P) { const y = this.snapshot(this.P); y.dec = (this.P.stats.dec - (this.decBefore || 0)) / 12; this.decBefore = this.P.stats.dec; this.years.push(y); } this.world = this.world || []; const al = this.f.filter(f => f.alive); this.world.push({ alive: al.length, top: Math.max(...al.map(f => this.own(f).length)), inc: mean(al.filter(f => !f.me).map(f => f.inc + f.tradeInc)) }); }
  run(years) { while (this.t < years * 12 && !(this.end && !this.o.full)) this.month(); return this; }
}

// ================================================================== reports ==
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? +process.argv[i + 1] : d; };
const RULERS = ['cao', 'liubei', 'sunjian', 'liubiao', 'liuyan', 'mateng', 'taoqian', 'gongsun', 'zhanglu', 'liuyao'];
const PLAY = ['conqueror', 'trader', 'scholar', 'diplomat', 'mixed', 'lazy'];
const YEARS = arg('years', 25), SEEDS = arg('seeds', 8), FROM = arg('from', 0);
const pad = (s, n) => String(s).padStart(n), padr = (s, n) => String(s).padEnd(n);
const f0 = x => isFinite(x) ? x.toFixed(0) : '–', f1 = x => isFinite(x) ? x.toFixed(1) : '–';
function table(head, rows) { const w = head.map((h, i) => Math.max(h.length, ...rows.map(r => String(r[i]).length))); const line = r => r.map((x, i) => i ? pad(x, w[i]) : padr(x, w[i])).join('  '); console.log(line(head)); console.log(w.map(n => '-'.repeat(n)).join('  ')); rows.forEach(r => console.log(line(r))); console.log(''); }
const memo = {};
function batch(style, extra = {}, seeds = SEEDS, rulers = RULERS) { const key = style + seeds + rulers + JSON.stringify(extra); if (memo[key]) return memo[key]; const out = memo[key] = []; for (const player of rulers) for (let s = FROM + 1; s <= FROM + seeds; s++) out.push(new Campaign({ seed: s, player, style, ...extra }).run(YEARS)); return out; }
const main = s => batch(s, { full: true });   // the campaign goes on after a victory, so that the curves can be compared
function sum1(runs) {
  const won = runs.filter(r => r.end && r.end.how !== 'destroyed'), dead = runs.filter(r => r.end && r.end.how === 'destroyed'); const by = {}; won.forEach(r => by[r.end.how] = (by[r.end.how] || 0) + 1);
  const at = (y, k) => mean(runs.map(r => (r.years[y - 1] || (r.end && r.end.how === 'destroyed' ? { [k]: 0 } : r.years[r.years.length - 1]) || { [k]: 0 })[k]));
  return { n: runs.length, win: won.length / runs.length * 100, dead: dead.length / runs.length * 100, med: median(won.map(r => r.end.t / 12)), by, at };
}
function world() {
  const runs = []; for (let s = FROM + 1; s <= FROM + SEEDS * 2; s++) runs.push(new Campaign({ seed: s, player: null, full: true }).run(YEARS));
  table(['rivals only', 'y1', 'y3', 'y5', 'y10', 'y15', 'y20', 'y25'], [['rulers alive', ...[1, 3, 5, 10, 15, 20, 25].map(y => f1(mean(runs.map(r => (r.world[y - 1] || { alive: NaN }).alive))))], ['cities of the largest', ...[1, 3, 5, 10, 15, 20, 25].map(y => f1(mean(runs.map(r => (r.world[y - 1] || { top: NaN }).top))))], ['income of a ruler', ...[1, 3, 5, 10, 15, 20, 25].map(y => f0(mean(runs.map(r => (r.world[y - 1] || { inc: NaN }).inc))))]]);
  const w = {}; runs.forEach(r => r.rivalWins.forEach(x => (w[x.how] = w[x.how] || []).push(x.t / 12))); console.log('rival victories per campaign:', Object.entries(w).map(([k, v]) => `${k} ${(v.length / runs.length).toFixed(2)} (median year ${f1(median(v))})`).join(', ') || 'none', '\n');
}
function styles() {
  const res = {}; for (const s of PLAY) res[s] = sum1(main(s));
  table(['style', 'wins %', 'median year', 'destroyed %', 'by which victory'], PLAY.map(s => [s, f0(res[s].win), f1(res[s].med), f0(res[s].dead), Object.entries(res[s].by).map(([k, v]) => `${k} ${v}`).join(', ') || '–']));
  for (const [k, name, fm] of [['power', 'power index', f0], ['inc', 'gold a month (tax + trade)', f0], ['trade', 'of which trade', f0], ['reach', 'troops it can call on (own + allied + hired, weighted by quality)', f0], ['cities', 'cities', f1], ['tech', 'techniques', f1], ['lv', 'building levels per city', f1]]) { console.log(name); table(['style', 'y1', 'y3', 'y5', 'y10', 'y15', 'y20'], PLAY.map(s => [s, ...[1, 3, 5, 10, 15, 20].map(y => fm(res[s].at(y, k)))])); }
  return res;
}

function tests() {
  const S = Math.max(2, Math.round(SEEDS / 2)); const row = (name, runs) => { const r = sum1(runs); return [name, f0(r.win), f0(r.dead), f0(r.at(5, 'power')), f0(r.at(10, 'power')), f0(r.at(5, 'inc')), f0(r.at(10, 'inc')), f0(r.at(10, 'trade'))]; }; const H = ['wins %', 'destroyed %', 'power y5', 'power y10', 'gold y5', 'gold y10', 'trade y10'];
  console.log(`(T1) Is there one best opening? The same bot puts one building first for five years (${S * RULERS.length} campaigns each)`);
  for (const st of ['trader', 'scholar', 'mixed']) table([st + ': first', ...H], [undefined, 'farm', 'market', 'house', 'smith', 'acad', 'temple', 'wall', 'camp'].map(b => row(b || 'judged case by case', batch(st, { opening: b }, S))));
  console.log('(T2) Can one trade route be repeated for ever?'); table(['trader', ...H], [row('chooses each trip', batch('trader', {}, S)), row('repeats its first route', batch('trader', { routes: 'repeat' }, S))]);
  console.log('(T3) Is peace a free ride? No walls, few troops, no hired men, no tribute'); table(['style', ...H], ['trader', 'scholar', 'diplomat'].flatMap(s => [row(s, batch(s, {}, S)), row(s + ', undefended', batch(s, { noDefence: true }, S))]));
  console.log('(T4) Does the war player need the economy?'); table(['conqueror', ...H], [row('builds its cities too', batch('conqueror', {}, S)), row('walls, smithy and camps only', batch('conqueror', { noEconomy: true }, S))]);
  console.log('(T5) Governors choose the buildings (automation) against choosing by hand; one technique card against three'); table(['mixed', ...H], [row('by hand', batch('mixed', {}, S)), row('governors', batch('mixed', { governors: 'auto' }, S)), row('no choice of cards', batch('mixed', { noDraft: true }, S))]);
  console.log('(T6) How often the player picks well'); table(['skill', ...H], ['trader', 'scholar', 'diplomat'].flatMap(s => [['blind (any affordable building, goal, card)', { blind: true }], ['casual', { skill: .4 }], ['good', { skill: .85 }], ['perfect', { skill: 1 }]].map(([n, o]) => row(`${s}, ${n}`, batch(s, o, S)))));
}
function rulers() {
  console.log('(T7) Wins % by ruler and style (difficulty of the start; no style is best everywhere)'); const st = ['conqueror', 'trader', 'scholar', 'diplomat', 'mixed']; const cell = {};
  for (const s of st) { const runs = main(s); for (const r of RULERS) { const x = runs.filter(c => c.o.player === r); cell[r + s] = x.filter(c => c.end && c.end.how !== 'destroyed').length / x.length * 100; } }
  table(['ruler', ...st, 'mean', 'best'], RULERS.map(r => { const v = st.map(s => cell[r + s]); return [r, ...v.map(f0), f0(mean(v)), st.filter((_, i) => v[i] === Math.max(...v)).join('/')]; }));
}
function choices() {
  console.log('(T8) What a month offers: options worth at least 70 % of the best one (average), and decisions really taken'); const rows = [];
  for (const s of ['conqueror', 'trader', 'scholar', 'diplomat', 'mixed']) { const runs = main(s); const av = (k, a, b, i) => mean(runs.flatMap(r => r.pick[k].filter(x => x[0] >= a * 12 && x[0] < b * 12).map(x => x[i]))); for (const [a, b] of [[0, 2], [4, 6], [9, 11], [14, 16]]) rows.push([`${s} y${a + 1}–${b}`, f1(av('build', a, b, 1)), f1(av('build', a, b, 2)), f1(av('trip', a, b, 1)), f1(mean(runs.map(r => (r.years[b - 1] || {}).dec).filter(x => x !== undefined)))]); }
  table(['style and time', 'good building projects', 'kinds of building', 'good caravan goals', 'decisions a month'], rows);
}
function quick(st) { table(['style', 'win%', 'med', 'dead%', 'how', 'pow5', 'p10', 'p15', 'p20', 'inc5', 'i10', 'i15', 'i20', 'tr10', 'tr20', 'reach10', 'r20', 'c5', 'c10', 'c20', 'tec10', 't20', 'gold10', 'gold20', 'joined', 'settled', 'exiled', 'bought'], st.map(s => { const runs = batch(s), r = sum1(runs), a = (y, k, d = 1) => f0(r.at(y, k) / d), m = k => f1(mean(runs.map(x => x.P.stats[k] || 0))); return [s, f0(r.win), f1(r.med), f0(r.dead), Object.entries(r.by).map(([k, v]) => k.slice(0, 5) + v).join(' '), ...[5, 10, 15, 20].map(y => a(y, 'power')), ...[5, 10, 15, 20].map(y => a(y, 'inc')), a(10, 'trade'), a(20, 'trade'), a(10, 'reach', 1000), a(20, 'reach', 1000), f1(r.at(5, 'cities')), f1(r.at(10, 'cities')), f1(r.at(20, 'cities')), f1(r.at(10, 'tech')), f1(r.at(20, 'tech')), a(10, 'gold'), a(20, 'gold'), m('joined'), m('settled'), f0(100 * mean(runs.map(x => x.P.exile ? 1 : 0))), m('bought')]; })); }
function one() { const c = new Campaign({ seed: +(process.argv[5] || 1), player: process.argv[4] || 'liubiao', style: process.argv[3] || 'trader', log: true }).run(YEARS); console.log(c.diary.join('\n') + '\n'); table(['year', 'cities', 'tax', 'trade', 'gold', 'army', 'reach', 'techniques', 'culture', 'houses', 'pacts', 'prestige', 'power'], c.years.filter((_, i) => i % 2 === 0).map(y => [190 + y.y, y.cities, f0(y.tax), f0(y.trade), f0(y.gold), f0(y.army), f0(y.reach), y.tech, f0(y.cult), y.posts, y.pacts, f0(y.prestige), f0(y.power)])); }

const cmd = (process.argv[2] || 'all').replace(/^--.*/, 'all'), T0 = Date.now();
if (cmd === 'one') one();
else if (cmd === 'quick') quick(process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3].split(',') : PLAY);
else { if (cmd === 'all' || cmd === 'world') world(); if (cmd === 'all' || cmd === 'styles') styles(); if (cmd === 'all' || cmd === 'rulers') rulers(); if (cmd === 'all' || cmd === 'choices') choices(); if (cmd === 'all' || cmd === 'tests') tests(); console.log(`(${((Date.now() - T0) / 1000).toFixed(0)} s, seeds ${FROM + 1}–${FROM + SEEDS} per ruler and style, ${YEARS} years)`); }
