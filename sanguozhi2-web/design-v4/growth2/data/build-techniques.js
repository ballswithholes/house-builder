'use strict';
/* OUT OF DATE: techniques.json is now the source of truth (its rules were rewritten when they were built into the game). Do not run this. */
if (!process.argv.includes('--force')) { console.log('techniques.json is edited by hand now'); process.exit(0); }
/* Writes techniques.json: 62 techniques and 18 insights. Source of truth is the table below; run  node build-techniques.js  after a change.
   Line: id | 中文 | English | effect keys (see "Effect keys" in IMPLEMENTATION.md) | 规则 | rule in English | needs (optional) */
const fs = require('fs'), path = require('path');
const T = { land: `
tuntian|屯田|Soldier farms|harvest .04; pay -.10|驻军自耕：驻守军队的口粮减三成|Troops standing in a city eat 30 % less
niugeng|牛耕|Ox and iron plough|harvest .06|农田每级多收一成|Each farm level gives a tenth more
fanche|翻车|Chain pump|harvest .04; drought .5|旱灾损失减半；江河边城农田 +1 星|Drought costs half; farms at a river count one star more
shuiqu|水渠|Canals|harvest .03; water 1|同一江河沿岸的两城互为供应邻城|Two cities on one river count as neighbours for supply lines
shuidui|水碓|Water mill|harvest .03; craft .05|临水之城每月自磨 6 份军粮：粮价波动不伤|Riverside cities sell grain at a fixed fair price
changping|常平仓|Fair-price granary|harvest .02; order 2|粮满时每月自动平价出售余粮，安定 +2|Surplus grain is sold every month by itself, order +2
xuanzhong|选种|Seed choosing|harvest .05|七月收成不低于常年的九成|The July harvest never falls below 90 % of normal
beitang|陂塘|Fish ponds|harvest .03; growth .10|人口增长快一成|People arrive a tenth faster
sangma|桑麻|Mulberry groves|harvest .02; crates .6|织物类特产每月多产一箱|Cities whose special good is cloth make one more crate a month
shanghan|伤寒方|Fever remedies|harvest .02; plague .3|疫病时可向邻邦赠药：每次一份人情|During a plague you may send medicine: one favour each time|changping`,
craft: `
shuipai|水排|Water bellows|sets .10; ore .10|冶铁一炉出两份铁锭（每月首炉）|The first smelting each month yields double iron bars
lingji|新绫机|New silk loom|price .05|织物类货物售价 +12 %|Cloth sells for 12 % more
bailian|百炼钢|Hundred-fold steel|sets .05; quality .03|可造三等以上名器|Allows forging one grade higher than the smithy level|shuipai
qingci|青瓷窑|Celadon kilns|price .04|器皿类货物售价 +12 %|Wares sell for 12 % more
qizuo|漆作|Lacquer lines|price .03; sets .05|成套订造甲盾省料一成|Armour and shields need a tenth less material
guiju|规矩|Standard parts|sets .15|兵种转换时旧装备全数收回|Converting troops returns all of the old equipment instead of half
muniu|木牛流马|Wooden ox|cost -.02; carry 2|物料调运快一倍，粮草运输无损耗|Goods move between your cities twice as fast, food without loss|guiju
yingzao|营造|Great builders|cost -.06; room 1|每城多一格建筑余地|One more building level of room in every city
liannu|连弩|Repeating crossbow|quality .02; wall .06|弩兵装备减三成；城防 +6 %|Crossbow sets need 30 % less; walls +6 %|bailian
louchuan|楼船|Tower ships|ships .20|船可带兵，水路不惧小股海寇|Ships carry troops; small pirate bands leave them alone`,
trade: `
yizhan|驿站|Relay inns|speed .25|陆路商队每月多行一段|Caravans travel a quarter faster by land
quanqi|券契|Contracts|price .02; stops 1|商队一趟可在两处卖货|One caravan may sell at two stops
duliang|度量衡|Weights and measures|tax .05; price .02|所有城市可见常价|You see ordinary prices everywhere
zhubi|铸币|Coinage|tax .06|商路过境不付关税|No tolls on your caravans|duliang
yantie|盐铁官|Salt and iron office|tax .05; ore .10|食盐与金铁两类各城常价 +8 %|Food and metal goods sell for 8 % more
hanghui|行会|Guild halls|price .03; houses .25|商馆收入 +25 %，馆内伙计可代卖一次|Trading houses earn a quarter more
guanxing|观星|Star sailing|ships .15; risk -.05|海路冬季不停航|Sea routes stay open in winter
hushang|护商|Escort companies|risk -.15|护卫费用减半|Escorts cost half
dizhan|邸店|Warehouses|crates 1; store 12|库存上限 +12，可压货待价|Storehouses hold 12 crates more, goods can wait for a better price
yiguan|译馆|Interpreters|info 1; rel .05|视野多一段；异族好感 +15 %|You see cravings one road further; foreign cultures like you 15 % faster`,
state: `
jiupin|九品|Nine ranks|order 1; exp .10|武将文事经验 +10 %|Officers learn civil work a tenth faster
xinlv|新律|New law code|order 3|新得之城安定不再下滑|Newly won cities no longer lose order
junxue|郡学|Provincial schools|know .06|每座书院另出一点学识|Every academy gives one more knowledge
zhiji|纸籍|Paper registers|tax .03; know .04|治理费用自第八城起计|Ruling costs begin with the eighth city instead of the seventh
huji|户籍|Household rolls|tax .04; draft .10|募兵上限 +10 %|A tenth more men may be drafted
xingren|行人|Envoy corps|rel .12|使者可同时往来两国|One envoy may work on two rulers
liyue|礼乐|Rites and music|order 1; cult .10|节庆效力加倍|Festivals count double
zhenji|赈济|Relief houses|order 1; disaster -.25|灾年救济他国得两份人情|Helping others in a disaster earns two favours
chaju|察举|Recommendation of talent|search .20|每年必有一位贤士来投|One capable officer offers to serve every year|jiupin
xiushi|修史|Writing of histories|cult .15; prestige .5|每次里程碑另得 60 文化|Each milestone gives 60 more culture|liyue`,
war: `
bingfa|兵法|Drill manuals|quality .04|训练一次到位|Drill takes one month instead of three
mashi|马镫|Paired stirrups|quality .03; cav .05|骑兵冲锋更强|Mounted units hit harder
qiangnu|强弩|Crossbow corps|quality .03; wall .04|守城弓弩射程 +1|Defending archers reach one tile further
chongche|冲车|Siege engines|siege .10|攻城时城墙减一级|Enemy walls count one level lower
fengsui|烽燧|Beacon chains|warn 1; wall .03|敌军来袭早一月知晓|You learn of attacks one month earlier
liangma|良马|Horse breeding|horses .30|牧场产马 +30 %|Pastures give 30 % more horses
zizhong|辎重|Supply train|pay -.15|远征粮耗减三成|Campaigns eat 30 % less
jiafang|甲坊|Armour shops|sets .08; quality .02|铁甲减一根铁锭|Armour needs one iron bar less|bingfa
bazhen|八阵|Eight formations|quality .05|以少敌多时军心 +10|Morale +10 when outnumbered|bingfa
shuijun|水师|River fleet|quality .02; ships .10|可清剿海寇水贼而不损兵|Pirates and river bandits can be cleared without losses`,
region: `
zhinan|指南车|South-pointing chariot|speed .10; price .03|中国·商队永不迷路：绕行不加时|China: a detour costs no extra time
ondol|暖炕|Heated floors|growth .15; order 2|朝鲜·冬季不减产、不停工|Korea: winter slows nothing down
kofun|古坟|Great mounds|cult .15; prestige .5|倭·伟业工期减四分之一|Wa: great works take a quarter less time
zhushuicao|逐水草|Moving herds|horses .40|草原·骑兵不耗城中存粮|Steppe: mounted troops eat nothing from the stores
karez|坎儿井|Karez|harvest .10; drought 1|西域·旱灾无损|Oases: no drought
wootz|乌兹钢|Crucible steel|sets .10; quality .03|天竺贵霜·名器多一条特性|India and Kushan: forged gear has one more property
cataphract|具装骑|Armoured horse|quality .03; cav .10|安息·重骑马铠减半|Parthia: horse armour needs half the iron
marib|大坝|The great dam|harvest .08; growth .10|阿拉伯·一城农田可升六级|Arabia: farms of one city may reach level 6
nilometer|尼罗尺|River gauge|harvest .08|尼罗河·预知来年收成|Nile: next year's harvest is known in advance
concrete|混凝土|Concrete|cost -.08|罗马·房屋与城墙不耗木材|Rome: houses and walls need no wood
clinker|搭接船|Clinker ships|ships .30|北方·船造价减半|The North: ships cost half
monsoon|季风航海|Monsoon sailing|ships .20; speed .10|南海·顺风季海路时间减半|South Sea: half the time at sea with the wind` };
// two techniques that belong together give an INSIGHT: a named extra with its own rule
const P = `
jimin|济民|People first|changping|zhenji|灾年不降安定|Disasters never lower order
juntun|军屯之制|Army farms|tuntian|zizhong|驻军与远征不再缺粮|Troops never starve
shuili|水利|Water works|fanche|shuipai|江河边城：农田与工坊各加半星|River cities: farms and smithy half a star more
canfang|蚕坊|Silk houses|sangma|lingji|织物类特产产量加倍|Double crates of cloth
nanci|海上瓷路|Porcelain by sea|qingci|guanxing|器皿出海售价再 +20 %|Wares sold overseas +20 %
liutong|货殖流通|Free flow of goods|quanqi|dizhan|停靠两处的商队全程不跌价|No glut on the first stop
qianfa|钱法|Sound money|zhubi|yantie|税收 +10 %|Taxes +10 %
tongyi|车同轨|Same tracks|duliang|yizhan|己方城市之间调运当月到达|Goods arrive between your cities within the month
wanguo|四夷馆|Hall of tongues|yiguan|xingren|所求一望即知|You see every ruler's wish
shiren|士人之国|A realm of scholars|junxue|chaju|每年抽一张四选一|Once a year draw four cards
wenzhi|文质彬彬|Form and substance|liyue|qizuo|文化 +20 %|Culture +20 %
lingdian|令典|The complete code|xinlv|zhiji|治理费用减半|Ruling costs halved
nuzhen|弩阵|Wall of bolts|liannu|qiangnu|弩兵守城 +15 %|Crossbows defend 15 % better
qibing|铁骑|Iron cavalry|mashi|liangma|骑兵募集不需马具|Cavalry needs no harness
gongcheng|攻守之器|Engines of war|chongche|yingzao|城墙建造快一倍|Walls are built twice as fast
yanjun|严军|Strict army|bazhen|jiafang|战损减一成五|Losses 15 % lower
jianghai|江海之利|Lords of the water|louchuan|shuijun|水路无险|No risk on the water
xushi|烽驿相望|Beacons and inns|fengsui|hushang|护商队可代清一处匪巢|Escorts clear one bandit lair a year`;
const list = [], reg = { zhinan: 'china', ondol: 'northeast', kofun: 'northeast', zhushuicao: 'steppe', karez: 'west', wootz: 'india,kushan', cataphract: 'parthia', marib: 'arabia', nilometer: 'africa', concrete: 'rome', clinker: 'north', monsoon: 'south' };
for (const s in T) for (const l of T[s].trim().split('\n')) { const [id, zh, en, fx, rzh, ren, needs] = l.split('|');
  const o = { id, school: s, zh, en, fx: Object.fromEntries(fx.split(';').map(x => { const [k, v] = x.trim().split(' '); return [k, +v]; })), rule: { zh: rzh, en: ren } }; if (needs) o.needs = needs; if (s === 'region') o.region = reg[id]; list.push(o); }
const ids = new Set(list.map(t => t.id)); const insights = P.trim().split('\n').map(l => { const [id, zh, en, a, b, rzh, ren] = l.split('|'); if (!ids.has(a) || !ids.has(b)) throw new Error('unknown ' + a + ' ' + b); return { id, zh, en, of: [a, b], rule: { zh: rzh, en: ren } }; });
list.forEach(t => { if (t.needs && !ids.has(t.needs)) throw new Error('needs ' + t.needs); });
fs.writeFileSync(path.join(__dirname, 'techniques.json'), '{"schools":{"land":{"zh":"农学","en":"Land"},"craft":{"zh":"工学","en":"Craft"},"trade":{"zh":"商学","en":"Trade"},"state":{"zh":"政学","en":"State"},"war":{"zh":"兵学","en":"War"},"region":{"zh":"方技","en":"Regional"}},\n"techniques":[\n' + list.map(x => JSON.stringify(x)).join(',\n') + '\n],\n"insights":[\n' + insights.map(x => JSON.stringify(x)).join(',\n') + '\n]}\n');
const used = {}; insights.forEach(i => i.of.forEach(k => used[k] = (used[k] || 0) + 1)); console.log('techniques', list.length, 'insights', insights.length, 'in a pair', Object.keys(used).length, 'twice', Object.keys(used).filter(k => used[k] > 1).join(' '), '| effect keys', [...new Set(list.flatMap(t => Object.keys(t.fx)))].join(' '));
