'use strict';
/* Writes rulers.json: the nature of every ruler in the six starts, what each nature strives for, and what rulers wish for.
   Names are read from the game, natures from sim.js (hand-picked for the known ones, by ability for the rest). Run: node data/build-rulers.js */
const fs = require('fs'), path = require('path'), S = require('../sim.js'); const out = {};
for (const sc of Object.keys(S.STARTS)) for (const f of S.start(sc).factions) { const o = out[f.key] = out[f.key] || { nature: f.nature }; if (o.nature !== f.nature) (o.by = o.by || {})[sc] = f.nature; }
const natures = {
  conqueror: { zh: '枭雄', en: 'Conqueror', wants: 'cities', road: ['arms'], warMonth: 'army.war[0]', wishes: ['horses', 'steel', 'allies'], signs: { zh: '厉兵秣马', en: 'Sharpening blades' } },
  trader: { zh: '豪商', en: 'Merchant', wants: 'trading houses, great cravings', road: ['trade'], warMonth: 'army.war[1]', wishes: ['goods', 'safe roads', 'ships'], signs: { zh: '车马辐辏', en: 'Carts without end' } },
  scholar: { zh: '雅士', en: 'Scholar', wants: 'techniques, books', road: ['learn'], warMonth: 'army.war[1]', wishes: ['letters', 'a scholar for a season', 'paper'], signs: { zh: '弦歌不辍', en: 'Lutes and lessons' } },
  diplomat: { zh: '仁主', en: 'Kindly ruler', wants: 'treaties', road: ['bind'], warMonth: 'army.war[1]', wishes: ['peace with a neighbour', 'grain', 'medicine'], signs: { zh: '使者相望', en: 'Envoys on every road' } },
  mixed: { zh: '雄主', en: 'All-round ruler', wants: 'whatever is weakest near by', road: ['both', 'trade', 'learn', 'bind', 'arms'], warMonth: 'army.war[1]', wishes: ['goods', 'officers', 'iron'], signs: { zh: '文武并用', en: 'Pen and sword' } },
  idle: { zh: '守成', en: 'Keeper', wants: 'to be left alone', road: [], warMonth: '0', wishes: ['food', 'protection'], signs: { zh: '闭门自守', en: 'Gates closed' } } };
fs.writeFileSync(path.join(__dirname, 'rulers.json'), JSON.stringify({ about: 'nature per faction key; by = other nature in one start. In 1 of 6 new campaigns a ruler draws another nature (seeded), never idle for conquerors', natures, rulers: out }, null, 0).replace(/(\},)("[a-z0-9_]+":\{"nature)/gi, '$1\n $2').replace(/("(?:natures|rulers)":)/g, '\n$1'));
const n = {}; for (const k in out) n[out[k].nature] = (n[out[k].nature] || 0) + 1; console.log('rulers', Object.keys(out).length, n, Object.entries(out).filter(x => x[1].by).length + ' with another nature in some start');
