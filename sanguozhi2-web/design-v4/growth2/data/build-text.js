'use strict';
/* Interface texts, Chinese first (the game's source language), then English. Writes text.json. {name} are filled in at run time.
   The first part is what wire.html shows; the second part is for the screens that have no wireframe. Card texts are in events.json, techniques in techniques.json. */
const fs = require('fs'), path = require('path'), T = {}; const add = (s, pre = '') => s.trim().split('\n').forEach(l => { const [k, zh, en] = l.split('|').map(x => x.trim()); if (!en) throw Error('text: ' + l); if (T[pre + k]) throw Error('twice: ' + k); T[pre + k] = [zh, en]; });
add(`
title|三国志 · 治世线框图|Growth wireframes
demo|看状态：|Show state:
vNormal|平常|Normal
vEmpty|空|Empty
vNew|开局|First month
vJust|刚好|Just enough
vShort|不够|Short
vQuiet|无事|Quiet month
date0|195年 三月|March 195
date1|195年 四月|April 195
year|春|Spring
gold|金|gold
food|粮|food
treasure|宝材|Treasures
favour|人情|Favours
tab.trade|商路|Trade
tab.muster|军备|Muster
tab.store|仓库|Stores
tab.month|月报|Month
tab.city|治城|City
map|商路图|Trade map
open|通|Open
shut|不通|Closed
risky|有匪|Bandits
risk|风险|Risk
you|我方|Yours
free|免税|No toll
tollN|过路税 5%|Toll 5%
bestNow|眼下几条好路|Best routes now
worthOpening|打通了更赚|Worth opening
nMonths|{n} 个月|{n} months
perMonth|每月 {n}|{n} a month
nBlocked|{n} 处不通|{n} closed
rumours|传闻|Rumours
track|以往说得准不准|How often this source was right
trackN|{a}/{b} 准|{a} of {b}
check|打听|Check
vansFree|{n} 支空闲|{n} free
why|价钱怎么来的|How the price is made
wBase|底价|Base
wDist|路远|Distance
wCrave|正缺货|Craving
wHome|当地也产|Made there
wPlain|平常|Usual
wGlut|近来卖过|Sold lately
perCrate|金一箱|gold a crate
left|还有 {n} 个月|{n} months left
cPalace|洛阳重修宫室|The palace is being rebuilt
cWedding|刘表家办喜事|A great wedding
cFeast|吴郡大宴宾客|A great feast
cPoets|文士聚饮|Poets gather to drink
cHeard|消息属实|The rumour was true
load|装货|Load
escort|护送|Escort
expect|预计净赚|Expected profit
send|发车 · {n} 金|Send · {n} gold
onRoad|已在路上|On the road
openFirst|先打通|Open it first
needPort|走水路要二级港口：{city}|The river needs a port of level 2: {city}
needRuler|{who}不让过{city}|{who} closes {city}
fPort|扩建{city}港口|Raise the port of {city}
fPortS|3 个月 · 开通水路|3 months · opens the river
fAround|绕路|Go around
fAroundS|单程 {n} 个月 · 约 +{d}|{n} months each way · about +{d}
fFavour|请{who}说情|Ask {who} to speak for you
fFavourS|人情 1 · {who}放行 12 个月|1 favour · {who} lets you pass for 12 months
fGift|送礼给{who}|Send {who} a gift
fGiftS|关系 {a} → {b}|Relations {a} → {b}
fPact|与{who}订商约|Trade pact with {who}
fPactS|多半能成 · 免税|Likely · no more tolls
fPactNo|关系要 10，现在 {n}|Needs relations 10, now {n}
noVan|还没有商官。派一位，商队就能上路。|No merchant yet. Appoint one and a caravan can leave.
toMarket|任命商官|Appoint a merchant
noNews|还不知道外地的价钱。|You know no prices abroad yet.
sendEnvoy|派使者|Send an envoy
sellNear|先卖给邻城|Sell next door
sBoat|船家|A boatman
sTavern|酒肆闲话|Tavern talk
sMonk|游方僧|A wandering monk
oMizhu|糜竺|Mi Zhu
oSunqian|孙乾|Sun Qian
oJianyong|简雍|Jian Yong
oGuanyu|关羽|Guan Yu
oZhangfei|张飞|Zhang Fei
m.recruit|征兵|Recruit
m.convert|转兵种|Convert
m.craft|打造|Craft
go.recruit|征兵 {n}|Recruit {n}
go.convert|转换 {n}|Convert {n}
go.craft|打造 {n}|Craft {n}
goSoon|调货并办理|Order, ready in a month
t.recruit|{n} 人入营。|{n} men have joined.
t.convert|{n} 人换了装备。|{n} men have new equipment.
t.craft|{n} 套已入库。|{n} finished and stored.
tOrdered|已下令，下月办妥。|Ordered. It is done next month.
howMany|数量|Quantity
mNow|现在够|in store
mAll|加上别城|with my other cities
bNow|用现有的|What I have
bAll|调齐各城|All my cities
bFull|带满|Full command
stNone|先定个数目|Choose a number
stGold|金不够，差 {n}|{n} gold short
stShort|还缺 {l}|Short of {l}
stMove|够了，要等 1 个月运来|Enough, but it takes a month to arrive
stJust|刚好够，没有富余|Just enough, nothing to spare
stOk|样样齐备|Everything is in store
stMore|样样齐备，还够再办 {n}|Everything is in store, enough for {n} more
back|收回旧械 {n}|{n} from old gear
made|现做 {n}|{n} made here
brought|别城运来|From my other cities
bought|买 {n}|{n} bought
missing|缺 {n}|{n} missing
aMonth|每月|a month
training|训练度|training
smithWork|本月工时|smithy work
leads|带兵 {a} / {b}|leads {a} of {b}
leadsConv|3,000 步兵|3,000 infantry
xMove|从别城调|Bring it over
xMoveS|{c} · 1 个月|{c} · 1 month
xBuy|缺的买来|Buy the rest
xBuyS|多花 {n} 金|{n} gold more
xTrade|派商队换来|Trade for it
xTradeS|{city} · {n} 个月|{city} · {n} months
tTrade|商队出发时会带钱去换。|The next caravan takes gold and brings them back.
xWait|等一等|Wait
xWaitS|约 {n} 个月|about {n} months
xLess|先办 {n}|Do {n} now
xLessS|不缺料|with what you have
needSmith|要 {n} 级铁匠铺|Needs a smithy of level {n}
raiseSmith|铁匠铺升到 4 级|Raise the smithy to level 4
raiseSmithS|1,600 金 · 320 木材|1,600 gold · 320 timber
blade|史诗宝剑|Epic sword
bladeS|4 级铁匠铺 · 4 个月 · 自选一种特性|Smithy 4 · 4 months · you pick one trait
makeStanding|以后照办|Repeat every month
allCities|全部|All
goods|特产|Local goods
year12|近十二个月|The last twelve months
usedFor|用来造|Used for
keepLeast|至少留|Keep at least
make|打造|Make
move|调运|Move
buy10|买 10 · {n} 金|Buy 10 · {n} gold
storeEmpty|库里什么也没有。|The shelves are empty.
toCamps|建林场矿山|Build camps
matters|要你定的|For you to decide
later|下月再说|Next month
n1|洛阳正缺漆器，价翻倍|Luoyang craves lacquerware
n1s|还有 7 个月 · 广陵有 38 箱|7 months left · 38 crates in Guangling
n1a|看商路|See the route
n2|刘表想要两群好马|Liu Biao wishes for two herds of horses
n2s|送去，他欠你一份人情|He would owe you a favour
n2a|送去|Send them
n2b|婉拒|Decline
n3|袁术在寿春聚兵|Yuan Shu gathers an army at Shouchun
n3s|约 3 个月后到 · 我 6,400，敌 9,000|About 3 months away · 6,400 against 9,000
n3a|征弓兵|Raise archers
n3b|请孔融出兵 · 人情 1|Ask Kong Rong · 1 favour
quiet|本月无事。各城照常。|Nothing needs you this month.
endMonth|过月|End month
went|照常办了|Went as usual
routine|{n} 件小事已办妥|{n} small things done
routineL|三城太守理政 · 商队一支归来 · 关羽、张飞操练 · 下邳造枪 12 套 · 小沛运来木材 22 车 · 仓库无一短缺|Governors at work in three cities · one caravan home · Guan Yu and Zhang Fei drilled · 12 sets of spears made in Xiapi · 22 cartloads of timber from Xiaopei · nothing ran short
standing|常令|Standing orders
newOrder|加一条|New order
ordNote|常令省事，不会替你抓时机。|Standing orders save work. They never seize a chance for you.
o1|下邳：长枪备足 40 套|Xiapi: keep 40 sets of spears
o1a|矿石少于 60 停|Stop: ore below 60
o1b|每月至多 80 金|At most 80 gold a month
o1n|本月造 12，库存 14|12 made, 14 in store
o2|小沛：给关羽补兵|Xiaopei: refill Guan Yu
o2a|粮不足 6 个月停|Stop: food for less than 6 months
o2b|有战事停|Stop: war nearby
o2n|本月补 300|300 joined this month
o3|常路：广陵 → 襄阳|Route: Guangling → Xiangyang
o3a|净赚少于 200 停|Stop: profit below 200
o3b|路上有匪停|Stop: bandits on the road
o3n|已停：价跌，只赚 140|Stopped: the price fell, only 140 left
o4|小沛余木运下邳|Spare timber: Xiaopei to Xiapi
o4a|小沛留 40|Keep 40 in Xiaopei
o4n|本月 22 车|22 cartloads this month
stars|此地所长|What the land gives
output|产出|Output
supply|供应线|Supply lines
room|余地|Room
buildings|建筑|Buildings
tryPetal|点一片花瓣，先看看会怎样。|Tap a petal to see what would change.
isNow|现为{k}|Now: {k}
would|{city}改作{k}|{city} as {k}
gainLine|供应线 {n} 条。|Supply lines: {n}.
noLine|邻城都供不上。|No neighbour feeds it.
loses|断供：{l}。|No longer supplied: {l}.
changeCall|改定位 · 18 个月|Change · 18 months
noWater|此城不临水|This city has no water
tCall|正式界面会先请你确认：主建筑降 2 级，18 个月内没有定位加成。|The game asks you to confirm: the main building loses 2 levels and the bonus rests for 18 months.
tCond|正式界面里点一下就能改条件。|In the game a tap changes this condition.
tNewOrder|在任何费用面板点“以后照办”，就会多一条常令。|Tap “Repeat every month” on any cost panel to add one.
tMove|正式界面里在此选数目和去处。|In the game you pick amount and city here.
tNear|正式界面里会列出邻城价钱。|In the game this lists the prices next door.
tEnvoy|使者出发，1 个月后有价钱。|The envoy leaves. Prices arrive in a month.
tSmith|铁匠铺开工，约 6 个月。|Work on the smithy begins, about 6 months.
tStanding|已加入常令。|Added to your standing orders.
tSent|{who}出发，{n} 个月后回来。|{who} sets out, back in {n} months.
tDone|办妥：{t}|Done: {t}
tTrue|属实。{city}已标在图上。|True. {city} is marked on the map.
tFalse|假消息。{city}并不缺货。|False. Nothing is wanted in {city}.
tWait|够料时会提醒你。|You will be told when it is ready.
tMonth|一个月过去了。|A month has passed.
`);
add(`liubei|刘备|Liu Bei
cao|曹操|Cao Cao
yuanshao|袁绍|Yuan Shao
gongsun|公孙瓒|Gongsun Zan
kongrong|孔融|Kong Rong
yuanshu|袁术|Yuan Shu
sunce|孙策|Sun Ce
liubiao|刘表|Liu Biao
lijue|李傕|Li Jue
mateng|马腾|Ma Teng
zhanglu|张鲁|Zhang Lu
liuzhang|刘璋|Liu Zhang
menghuo|孟获|Meng Huo`, 'r.');
add(`granary|粮仓|Granary
emporium|商都|Emporium
learning|学府|Learning
forge|百工|Forge
stronghold|雄关|Stronghold
harbour|海港|Harbour`, 'k.');
add(`inf|步兵|Infantry
cav|骑兵|Cavalry
arc|弓兵|Archers
nu|弩兵|Crossbows
legion|军团|Legion
horsearc|骑射|Horse archers
cata|重骑|Cataphracts
camel|驼骑|Camel riders
xiang|象兵|Elephants
teng|藤甲兵|Rattan guard
mengshi|猛士|Warriors
mogong|貊弓手|Maek archers`, 'u.');
add(`legion|只有罗马的城池能练|Only trained in Roman cities
horsearc|要占草原上的城，或订下商约|Needs a steppe city or a treaty there
cata|要波斯或贵霜的城|Needs a Persian or Kushan city
camel|要沙漠里的城|Needs a desert city
xiang|要云南或天竺的城|Needs Yunnan or an Indian city
teng|要南中的城|Needs a city of the Nanzhong south
mengshi|要日耳曼或凯尔特的城|Needs a German or Celtic city
mogong|要高句丽或倭地的城|Needs a city in Korea or Wa`, 'w.');
module.exports = T;
if (require.main === module) { require('./build-text2.js')(add); fs.writeFileSync(path.join(__dirname, 'text.json'), '{\n' + Object.entries(T).map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + '\n}\n'); console.log(Object.keys(T).length, 'texts'); }
