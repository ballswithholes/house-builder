# Growth: becoming great without conquering

Design for the peaceful side of the game: cities, resources, trade, techniques, diplomacy, peaceful victories. It builds on `design-v4/PLANNED.md` §3–§5 and on what already runs (`js/engage.js`). Numbers were tuned with `sim.js` in this folder; the plan is in `PLAN.md`, the reading behind it in `SOURCES.md`.

---

## 1. The one page to read

**The idea.** Your officers' time is the limit, your cities' character is the engine, and what people elsewhere are longing for is the game. A ruler with three cities can be as rich as one with fifteen, command borrowed armies, and win in front of everybody, while rivals try to stop it.

**Four loops, each feeding the next**

| Loop | You do | You get | What pushes back |
|---|---|---|---|
| **Build** | Give a city a calling; raise buildings; put the right officer in charge | Gold, food, wood, minerals, people, a city that visibly grows | Room is limited by houses, so every city must choose |
| **Trade** | Send caravans and ships to where a craving has broken out | Large sudden profits, treasures, friends | Cravings pass, prices sink as you sell, bandits, pirates, embargoes |
| **Learn** | Draw three technique cards, take one, keep one | 62 techniques, never the same set twice | Knowledge is slow; wide realms pay more; spies |
| **Bind** | Fulfil what a ruler wishes for; collect favours; form a league | Treaties, borrowed troops, votes, cities that ask to join | Trust fades, conquerors keep their hands free, friends ask for help too |

**What a peaceful campaign feels like**

- **Year 1.** One to three cities, about 180 gold a month, six to eight officers and more work than hands. You settle an empty neighbouring city, open a first trading house, and hear that Chang'an has gone mad for silk. A stronger neighbour wants tribute. You pay, and start on the wall.
- **Year 5.** The first city has its calling and a new skyline. Two or three caravans are on the road, five techniques are known and none of your last campaign's favourites came up. Two pacts hold. A raid costs you a storehouse. The first milestone is on the wall for all to see, and Liu Yao has reached his too.
- **Year 15.** Three cities, but known everywhere: trading houses in eight towns, a league that sends troops when you call, a great work rising. You proclaim your victory, and the Year of Trial begins: twelve months in which jealous rulers raid, bribe and embargo, and you defend what you built.

**What changes most**

1. Orders disappear. An officer can do **one job a month**; actions cost **resources**.
2. Three new resources: **wood, minerals, treasures**. The blacksmith and the houses finally matter.
3. Every one of the 220 cities has its **own special good**, and tastes change.
4. Three peaceful victories of equal standing, each with three public milestones, that **rivals race for** too.
5. Losing the last city is no longer always the end: a friend may give you **refuge**, as others once did for Liu Bei.

**What the simulation says:** with simple bots on the China map, trader, scholar, diplomat, balanced and warlike rulers each won 47–78 % of campaigns within 25 years, usually between years 12 and 16; an idle ruler never did. A trader with three cities earned more than a conqueror with fourteen. Peace without walls and troops was destroyed in more than four campaigns out of five. Its clearest warning: single good choices do not yet matter enough. Details and doubts in §15.

---

## 2. Resources

| Resource | Comes from | Goes to | Kept |
|---|---|---|---|
| **Gold 金** | Taxes (industry, town), trade, trading houses, students, ports | Everything | Per city, as today |
| **Food 粮** | July harvest | Troops, settling, relief, gifts, festivals; sold when others starve | Per city, as today |
| **Wood 木材** | Logging camp 林场 near the city | Buildings, ships, trading houses, siege engines | One store for the realm |
| **Minerals 矿石** | Mine 矿山 near the city | Upper building levels, weapons for new troops, forging | One store for the realm |
| **Treasures 宝物** | Searching, rare caravan finds, tribute | Sold for 400–700 gold; forging epics and legendaries; royal gifts; the Great Fair | A shelf of single pieces with name and origin |

Goods are **not** a resource to manage: they sit in the city's storehouse as one number of crates and leave by caravan.

- **Where wood and minerals come from.** Each city has 0–3 marks for each, set by land and climate (listed in the appendix). Output a month: wood 7 × mark, minerals 4 × mark, more with camp level (+60 % per level). Both camps stand on the map outside the walls, where bandits can burn them.
- **A name clash to solve.** "宝物" is today the sixth equipment slot (seals, books). The new resource should have the name. The slot becomes **Relic 秘宝**; nothing else about it changes.
- Knowledge 学识 (fills the current technique), culture 文化 and prestige 声望 only grow and are never paid out, so they add no bookkeeping.

---

## 3. What limits a turn now

**One officer, one job, one month.** The game already marks officers as "acted this month"; that mark becomes the limit. Six officers make six things possible, not three orders; but the general on campaign is not in the market hall. This is the trade-off between war and peace, and it needs no extra rule.

To keep it from becoming a chore when there are forty officers, most work in **standing posts**. A post runs by itself until changed.

| Post | Best ability | Every month |
|---|---|---|
| Governor 太守 | Pol | Raises land, industry or town by 2.2 + Pol/22 (15 gold); taxes up to +18 % |
| Engineer 工官 | Pol, Int | Building work 8 + Pol/9 |
| Merchant 商官 | Int + Pol | Leads one caravan or ship |
| Scholar 学士 | Int | Int/13 knowledge, a little culture |
| Envoy 使者 | Pol, Virtue | Works on one ruler: +3 to +8 relations with a gift |
| Searcher 访贤 | Int | Officers, treasures, gear |
| General 将 | War | Keeps full troops; anyone in a civil post leads only 35 % |

**Loose jobs**, one officer for the month, with these costs:

| Action | Cost now | Action | Cost now |
|---|---|---|---|
| Develop push 开发 | 60 gold, 10 wood | Settle an empty city 移民 | 400 gold, 80 wood, 1,500 food |
| Draft 100 men 征兵 | 5 gold, 1.6 minerals | Gift to a ruler | 70 / 220 / 600 gold, or goods, food, a treasure |
| Drill 训练 | 40 gold, 100 food | Alliance or marriage talks | 100 gold and a gift |
| Search 搜索 | 15 gold | Persuade, sow discord | 100 gold |
| Hire 登用 | 60 gold | Festival 节庆 | 300 gold, 500 food |
| Reward 赏赐 | 100 gold, as today | Transport 输送 | 5 % of the food carried |
| March 出征 | one month's food ×2 | Reassign, appoint, titles | free, no job |

**A month at a glance.** The month opens with at most three **Matters 要事**: the best craving within reach, one city that has something finished or free, one ruler or danger. Each has a recommended answer (★), one tap to accept, one to look closer. A player who only answers these plays a decent game; the rest of the screen is for those who want more. In the simulation about one to two large decisions fell to each month (a building, a caravan, a card, a pact); the matters come on top.

---

## 4. Cities

### Buildings

Of the sixteen drawn buildings, **eight are now raised by the player** (levels 1–5, matching the five drawings that exist), plus the camps. The other eight (palace, granary, treasury, tavern, barracks, drill yard, stables, shop) keep growing by themselves with the city.

| Building | Each level above 1 gives |
|---|---|
| Farms 农田 | +20 % harvest, people arrive faster, better relief in bad years |
| Market 市场 | +11 % taxes, +0.8 crates a month, +8 crates per caravan, one more caravan at levels 3 and 5 |
| **Houses 民居** | **Room for 4 more building levels**, +4 % taxes, 600 militia who fight only at home, settlers and free officers arrive, and **better houses have finer tastes**: more cravings at home |
| **Smithy 铁匠铺** | −5 % building cost, +5 % troop quality, 8 gold a month from arms; sets what can be forged |
| Academy 书院 | +2.6 knowledge, 7 gold from students (more as you know more) |
| Temple or theatre 庙宇 | +1.6 culture, +3 order, softer disasters |
| Walls 城墙 | +14 % defence |
| Port or river quay 港口/码头 | 7 gold, +6 crates per ship, faster and longer routes (only at water) |
| Camps 林场/矿山 | +60 % wood and minerals |

| Level | Gold | Wood | Minerals | Time (engineer and governor with Pol 80) |
|---|---|---|---|---|
| 2 | 240 | 60 | 20 | 2 months |
| 3 | 700 | 150 | 70 | 4 |
| 4 | 1,600 | 320 | 170 | 6 |
| 5 | 3,500 | 600 | 380 | 9 |

Houses cost 30 % more than the table. A city can hold 5 levels above 1, +4 per level of houses, +2 when it is fully developed, +1 per three Craft techniques. For the first ten years that is about half of what could be built, so the order of building gives each city its face; a full-grown city still cannot raise everything to level 5.

### The smithy: what it is for

One standing order at a time: **Tools** (building and camps cheaper here and next door), **Arms** (better troops, or sold to rulers at war, who may use them on you), or **Masterwork** (forge gear). Level 2 forges uncommon, 3 rare, 4 epic, 5 legendary. An epic costs 1 treasure, 150 minerals, 800 gold; a legendary 3 treasures *from its own region*, 400 minerals, 3,000 gold, a level-5 smithy, and its story known through a search. Forging never repeats a legendary that already exists.

### Calling 城市专长

The first building to reach level 4 offers the city a calling. Its building may reach level 5, and the city gets a new skyline, a title and a bonus: **Granary** (+20 % harvest), **Emporium** (+15 % taxes, +8 crates), **Learning** (+30 % knowledge and culture), **Forge** (half again on the smithy), **Stronghold** (+20 % defence), **Harbour** (+8 crates by water). Different callings in neighbouring cities add 5 % to each (not in the simulation). Other buildings reach level 5 only after five Craft techniques.

### Something unique in every city

Each city has its special good (appendix), its landmark, and one **local gift 特色** that no other city has, unlocked at city level 2 by a small local task. Examples: Luoyang, Imperial Academy (scholars there count double at the September gathering); Chengdu, Brocade Office (a craving for cloth lasts two months longer); Wuwei, Horse Fair (cavalry cheaper); Barygaza, Monsoon Pilots (no storm losses in summer); Palmyra, Friend of Both Sides (its caravans may cross warring lands). Written for the 38 first, by family for the rest, then city by city.

### Governors: no chores

From the third city on, a governor may be given one **focus** (food, gold, craft, learning, defence, balance) and a monthly budget. The governor then builds, but only within the focus and never above the budget; the result is one line in the monthly report. In the simulation governors earned as much as choosing by hand (T5); callings, great works, trade goals and gifts always stay with the player.

### Peaceful growth of the realm

- **Settle** an empty city (ten stand empty on the China map at the start).
- **A city asks to join** 归附: prestige 250, order above 67, and a neighbouring city below 59 order whose ruler you have no pact with. Twice as likely if it was taken by force in the last three years. Its old ruler will not forget it.
- **Buy a border city** from a poor friend with land to spare: 4,500 gold + 4 × its development, once in four years.
- **A ruler submits** 归附, as today.

---

## 5. Goods and trade

### Goods

Every city makes **one common good** (cheap, sells anywhere, 8 gold a crate) and **one special good** nobody else makes. Eight kinds: cloth, food and drink, metal and arms, horses and beasts, spice and medicine, jewels, letters, wares. Value 1–4 means 8, 11, 15 or 20 gold per crate at home. A city makes 2.5 + industry/250 + 0.8 per market level a month. All 220 are in the appendix.

### Price

`home value × distance × craving × what has been sold there × your skill`

- **Distance:** +9 % per road from its home, up to 12 roads. This alone makes long routes worth more, and riskier.
- **Craving 热求:** the people of a city suddenly want one kind of good. Price ×1.4–2.0 for 4–12 months, about one city in four at any time. Causes are shown in a few words ("a wedding at court", "plague: medicines", "a poet's verse on horses").
- **Glut 滞销:** each crate sold lowers the price there by 0.45 %; it heals by 14 % a month. Rivals sell too, so a famous craving is half gone when you arrive.
- **Never solved:** the best route changes by itself, because of the world and because of you. A good that finds no use at home still sells to the next town.

### Finding out

You see cravings within three roads, in cities where you have a trading house, and in cities of treaty partners. Everything else is rumour, with a question mark. Information is a reason for houses, envoys and pacts.

### Caravans 通商

- Pick a goal from a list of three good ones or on the map. The card shows, **before leaving**: cargo, months, risk, likely profit. After return: the real profit, and why it differed.
- Load 22 crates + 8 per market level; own crates first, the rest bought. The caravan returns with the other city's special.
- Two roads a month by land, three by water. 1–6 months on the way, during which you see it on the map.
- Risk 1.4 % per road, a little more in hostile lands; a robbed caravan loses about 60 %, never the officer. Escorts, techniques and roads lower it.
- **Standing route 常路:** a caravan can repeat a route by itself, skipping months without profit. It earns about half of what chosen trips do (T2). Good for the tenth caravan, wrong for the first.

### Trading houses 商馆

Built in a foreign city (300 gold, 60 wood) when relations are 10 or better; at most three houses of different realms per city. 9 gold a month (more at levels 2 and 3), +10 % on sales, news of cravings. The host earns a share, which makes them slow to attack you. An embargo or war closes them.

### Sea trade and pirates

- Harbours open the sea routes that already exist on both maps. Ships need wood (120 each), carry half again as much, move faster and know the seasons: with the summer monsoon to India, home in winter; no crossing the northern sea in winter.
- **Pirates 海寇** have nests that move. A nest shows on the map as a warning before it strikes. Four answers: escort (gold), convoy with an ally, hunt the nest (battle, with loot), or pay the pirate chief, who may later sail for you.
- **Rivers** are the safe middle way: fast, cheap, no pirates, but tolls where another ruler holds the bank.

### Embargo and corner

Two trading weapons. **Embargo 禁运**: together with friends, close your markets to one ruler (each partner costs a favour); hurts both sides. **Corner 囤积**: a master merchant buys up one kind of good across three cities; its price rises everywhere for a season, and so does the envy.

---

## 6. Techniques 技术

**62 techniques:** five schools of ten, and twelve that belong to one part of the world.

| School | Ten techniques | Each gives about |
|---|---|---|
| **Land 农** | Soldier farms 屯田 · Ox and iron plough 牛耕 · Chain pump 翻车 · Canals 水渠 · Water mill 水碓 · Fair-price granary 常平仓 · Seed choosing 选种 · Fish ponds 陂塘 · Mulberry groves 桑麻 · Fever remedies 伤寒方 | +3.5 % harvest, faster land, milder disasters |
| **Craft 工** | Water bellows 水排 · New silk loom 新绫机 · Hundred-fold steel 百炼钢 · Celadon kilns 青瓷窑 · Lacquer lines 漆作 · Standard parts 规矩 · Wooden ox 木牛流马 · Great builders 营造 · Repeating crossbow 连弩 · Tower ships 楼船 | −2 % building cost, +2 % price of goods, +4 % camps, +2.5 % defence |
| **Trade 商** | Relay inns 驿站 · Contracts 券契 · Weights and measures 度量衡 · Coinage 铸币 · Salt and iron office 盐铁官 · Guild halls 行会 · Star sailing 观星 · Escort companies 护商 · Warehouses 邸店 · Interpreters 译馆 | +2 % taxes, +2 % price, −6 % risk, houses earn more |
| **State 政** | Nine ranks 九品 · New law code 新律 · Provincial schools 郡学 · Paper registers 纸籍 · Household rolls 户籍 · Envoy corps 行人 · Rites and music 礼乐 · Relief houses 赈济 · Recommendation of talent 察举 · Writing of histories 修史 | +1.2 order, +6 % relations won, large realms cheaper to rule |
| **War 兵** | Drill manuals 兵法 · Paired stirrups 马镫 · Crossbow corps 强弩 · Siege engines 冲车 · Beacon chains 烽燧 · Horse breeding 良马 · Supply train 辎重 · Armour shops 甲坊 · Eight formations 八阵 · River fleet 水师 | +5 % troop quality |

**One for each family of cultures:** China: south-pointing chariot 指南车 · Korea: heated floors 暖炕 · Wa: great mounds 古坟 · Steppe: moving herds 逐水草 · Oases: karez 坎儿井 · India and Kushan: crucible steel 乌兹钢 · Parthia: armoured horse 具装骑 · Arabia: the great dam 大坝 · Nile: river gauge 尼罗尺 · Rome: concrete 混凝土 · The North: clinker ships 搭接船 · South Sea: monsoon sailing 季风航海. They can be learned by others only through a friend, a marriage or a spy.

**How it works**

- When a technique is finished, draw **three cards**; take one, **keep one** for later. Each differs a little in strength.
- The draw leans toward schools you know least, toward your scholars (an engineer of note brings Craft cards) and toward your region. No fixed tree, no single best order. A few late cards need earlier ones and say so.
- Cost 60 + 13 per technique known; +8 % per city beyond the third, so a small learned realm outpaces a large ignorant one.
- **Patronage 养士:** 8 gold buys 1 knowledge, up to 7 a month per scholar in post.
- **It spreads:** a technique known to two treaty partners costs a third less. Treaties can include an exchange of scholars. Spies can steal one, once a year at best.
- Some change the picture: water mills on the river, celadon kilns smoking, tower ships at the quay.

---

## 7. Civil careers of officers

An officer has **one level and one store of experience**, shared by war and peace. *Interface expected from the battle side:* the shared `level`/`exp`, `Progress.gain(gen, n, why)`, and one skill point per level that can be spent on either a battle skill or a civil one.

| Career | Rank 1 (level 3), pick one | Rank 2 (level 6), pick one | Master (level 9), once a year |
|---|---|---|---|
| **Governor 牧守** | Fair taxes (+order) / Hard hand (+taxes) | Second focus / Settlers | **Year of Plenty**: one city, double harvest |
| **Merchant 商贾** | Judge of goods / Safe roads | Second cargo / Haggler | **Corner the Market** (§5) |
| **Scholar 学士** | Teacher / Bookman | Draw four cards / Copyist (cheaper spread) | **The Great Book**: finishes a technique at once |
| **Envoy 使臣** | Gift-giver / Silver tongue | Knows wishes / Hostage-keeper | **Three Days' Speech**: ends a war or an embargo |
| **Engineer 匠师** | Fast / Thrifty | Water works / Fortress builder | **Wonder-Worker**: halves the time of a great work |

- Civil experience comes from **results**: a craving served, a city calling won, a treaty sealed, a technique finished, a disaster met. Routine months give only a trickle (the cap that exists today stays).
- Existing traits (屯田, 商才, 仁政, 辩才, 筑城…) make one career faster.
- A master of a civil career gets the painted moment, a line in the chronicle and a title, just like a champion in battle.

---

## 8. Diplomacy

**Relations 邦交** say how a ruler feels (−100 to +100, fading 2.5 % a month). **Favour 人情** says what they owe you: whole tokens, earned by deeds, spent to ask for something. Both show beside the portrait.

**Every ruler has a wish 所求**, visible to those who have spoken with them: horses, silk, a named treasure, grain before winter, a bride for a son, revenge, a famous doctor. Fulfilling it is worth a favour and 15 relations. Wishes change about twice a year. This makes diplomacy something you *do*, and ties it to trade.

| Treaty | Needs | Gives |
|---|---|---|
| Truce 停战, tribute 受贡 | A stronger neighbour willing | A year of peace. Each year dearer (+40 %, at most double) and less sure |
| Trade pact 商约 | Relations 10 | 9 gold a month to both, news of cravings, houses welcome |
| Scholars' pact 学约 (new) | Relations 30 | +1.5 knowledge a month each, cheaper shared techniques |
| Alliance 同盟 | Relations 45 | 24 months, help when attacked |
| Marriage 婚盟, hostages 质子 | Relations 60 | As today, stronger trust |
| **League 会盟** (new) | Relations 62, prestige 250, a treaty | Up to four allies send stronger help; a yearly council; votes (§9) |
| Submission 归附, protection 庇护 | As today | As today |

**Spend favours on:** troops for one season, a market closed to a rival, a vote, a technique, peace between two others (you gain prestige), a joint project.

**Joint projects 共建:** two to four realms share the cost of a road, canal, beacon chain, lighthouse or academy. All gain; whoever leaves pays.

**Hired and borrowed armies.** Free companies serve for one campaign at 12 gold per 100 men, up to 8,000 + 1,400 per trading house. Allies send 9 % of their army, league members 16 %, at most two helpers (four in a league).

**Just cause 名分.** Attacking a respected ruler who has attacked nobody for two years needs a much stronger army (up to +48 % in the balance the computer demands), and costs the attacker relations with everyone who watches. Prestige is a shield, not only a score. It is not a wall: a conqueror who is far stronger comes anyway, and even breaks a treaty if greedy enough. A warning appears at least two months before.

**Refuge 流亡.** A ruler who loses the last city but has a friend (relations 40) receives one small city, keeps the techniques, most officers and 40 % of the gold. At most twice in a campaign.

---

## 9. Peaceful victories

Three on every map, equal in rank to conquest, plus the two that exist for special cases. Each has **three public milestones**; reaching one gives a permanent bonus and a painted moment, and everyone hears of it.

| | **Merchant Realm 富甲天下** | **Golden Age 文治之世** | **Kingly Way 王道** (exists, deepened) |
|---|---|---|---|
| Milestone 1 | 3,000 trade profit, 2 houses, 2 regions | 8 techniques, 150 culture, academy 2 | 2 treaties |
| Milestone 2 | 16,000 · 5 · 4 | 15 · 600 · academy 3 | 4 treaties, a league of 3, order 69 |
| Milestone 3 | 48,000 · 8 · 6 | 21 · 1,300 · academy 4 | 5 treaties, a league with 4 members, 60 % of the votes, order 73, prestige 1,500 |
| Each milestone gives | +5 % sale prices | +10 % knowledge | +12 % relations won |
| Proclaim by | **The Great Fair** 天下大市: 6,000 gold, 4 treasures | **The Great Work** 旷世之作: 4,000 gold, 800 wood, 500 minerals | **The Assembly** 会盟: 4,000 gold |
| Year of Trial | 12 months, keep 6 houses | 15 months, keep the academy city | 12 months, keep the league |

- **No aggression:** all three need 24 months without attacking anyone. Defending, helping an ally and hunting bandits are allowed.
- **Votes** are cities (own and league) plus a little prestige. They cannot be bought directly: they need trust, and trust needs time.
- **万国来朝** (world map) and **天命** (classic map) stay as they are, with a Year of Trial added. On the world map the thresholds for regions and votes grow with the map (PLAN step 9).
- **Conquest:** when a ruler holds two thirds of the cities, the rest are asked to submit and the campaign can end there. The last third was only mopping up.

**The Year of Trial 天下大考** is the climax, not a countdown. Every season brings one challenge chosen by your rivals' nature: a siege, a wave of pirates, an embargo, a bribed league member, a spy in the workshop, a rival bid. Each has two or three answers and costs time or treasure. Fail one and you lose two or three months; fail badly and you must start the year again.

**Rivals race.** Merchants, scholars and kingly rulers among them collect the same milestones. When one proclaims, you can hinder: outbid, win over a member, close markets, sponsor a raid (about 300 gold or a favour each time, three months' delay). If they succeed, that road is closed to others and their name stands in the chronicle; your campaign goes on.

---

## 10. Why peace is not a free ride

- **Envy 眼红.** Being much richer per city than your neighbours raises the chance of trouble from 1 % a month to as much as 15 %; walls and soldiers cut it by up to two thirds. Trouble means a raid (8–20 % of your gold, half a storehouse), a demand, a spy or arson at a building site. A small red eye by the treasury shows how envied you are.
- **Conquerors** see a weak rich neighbour. In the simulation, peaceful realms without walls, troops, hired men or tribute were destroyed in more than four campaigns out of five.
- **Disasters** come about once in five years per realm, always with a warning card first (rising river, sick cattle, rumours of locusts) and an answer that costs something. A prepared realm turns them into prestige, by helping others.
- **Wealth has brakes that make sense:** ruling costs from the seventh city (−2 % taxes each, at most −30 %), pay for armies above 20,000 men (7 gold per 1,000 a month), dearer techniques for wide realms.

**And what gold is for when you are rich:** patronage, great works (1,800 gold and up, each 35 % dearer), forging, better trading houses, hired armies, border cities, royal gifts.

---

## 11. The year's rhythm and events

| Season | Extra |
|---|---|
| Spring | Envoys arrive with wishes and offers; the league council |
| Summer | Building season; monsoon to India; floods possible; July harvest |
| Autumn | Great markets: two cravings appear at once; scholars' gathering (exists) |
| Winter | Slow roads, no northern sea; year review (exists) with next year's three goals to choose from |

The 33 event cards stay. About twenty are added for trade, craft and learning, such as: a rival merchant offers to share a route; Cai Yong's burnt library; a master smith on the run; the price of paper doubles in Luoyang; Zhang Ji asks for herbs during a plague; Roman envoys arrive by sea. Same rules as today: at most two a month, a recommended answer, no punishment for ignoring.

---

## 12. Rivals and difficulty

Every computer ruler has a **nature**: conqueror, merchant, scholar, kingly, opportunist, idle; drawn mostly from who they were (Dong Zhuo conquers, Liu Biao keeps scholars, Shi Xie trades) with some chance of change, so campaigns differ. They use the same rules and prices, only fewer calculations.

| | Easy | Normal | Hard |
|---|---|---|---|
| Rivals proclaim when ready | rarely (2 % a month) | 5 % | 12 % |
| Their Year of Trial lasts | twice as long | 1.6 × | as long as yours |
| No attack on a new player | 24 months | 12, or 24 with one or two cities | 3–6 |
| Envy and raids | half | as above | half again |
| Warnings before attack | 3 months | 2 | 1 |

**War must slow down.** In the present game about five rulers are left after ten years. Trade and diplomacy need partners: the design aims at **ten to twelve rulers after ten years**, and conquerors who are dangerous rather than unstoppable. This is the largest change to what exists, see `PLAN.md` step 7.

---

## 13. Old saves and screens

**Old saves** open and continue. Building levels are read from what the city looks like today; wood and minerals start with a year of output; officers holding a governor's seat become governors; three techniques are granted by the year; relations, treaties, projects, prestige and running caravans stay. Nothing is taken away. Details in `PLAN.md`.

**Screens**, all in the present jade style:

1. **Matters of the month** on the main screen (three cards).
2. **City**: buildings are tapped where they stand; a small panel shows level, next gain, cost. Room as a row of dots.
3. **Trade map**: coloured cravings, your caravans moving, houses, pirates; a list of the three best goals. (Replaces the present caravan sheet.)
4. **Techniques**: three cards, the kept card, what you know.
5. **World council**: rulers' wishes, favours, league, votes, and the race of milestones side by side.
6. **Posts**: officers as portraits dropped onto posts; "arrange for me".

On a phone each is one column with the main action at the bottom. No screen needs a table; numbers appear on tapping.

---

## 14. Numbers

The complete list with comments is the block `N` at the top of `sim.js`. Values not already given above:

| Group | Numbers |
|---|---|
| Tax and harvest (as today) | 0.12 gold per industry, 0.05 per town, 9 food per land in July, 40 men eat 1 food a month, 2 gold salary |
| Storehouse | 24 crates + 14 per market level |
| Great works | 1,800 gold, 250 wood, 150 minerals, 8 months; +110 culture, +50 prestige |
| Selling | Treasure 400–700 gold; wood 1.2, minerals 2.4 gold; buying costs double |
| Envoys | 3.5 + Pol/22, ×1.5 or ×2 with larger gifts, less the warmer it already is |
| Income in the simulation (gold a month, peaceful styles) | Year 1: 175–200 · year 5: 525–730 · year 10: 920–1,640 · year 15: 1,250–2,800 |

These incomes are higher than today's (a scripted peaceful player now makes 100 → 300–470 over twenty years), because there is much more to spend on. Prices of existing gear and titles must rise with them, or their budget share must be capped (PLAN step 2).

---

## 15. What the simulation showed

`sim.js` plays the China map of 190: 38 cities, the 18 real rulers with their real officers, month by month for 25 years. All realms share one set of rules for economy, trade, learning and battle, but the player's bot is favoured in five settings: it picks well more often (85 % against 55 %), attacks and settles more readily, cannot be attacked in the first 12–24 months, and has a shorter Year of Trial. Ten rulers × 16 campaigns each per style; the tables below use campaigns that were **not** used while tuning (`node sim.js all --seeds 16 --from 300`, about 15 minutes). One standard error of a win rate is about 4 points here (160 campaigns) and 5–6 in the smaller tests (80), so differences below about 10 and 15 points should not be read as real.

| Style | Wins in 25 years | Middle year of victory | Destroyed | Gold a month, year 5 / 10 / 15 | of which trade, year 15 | Cities, year 15 | Power index, year 5 / 10 / 15 |
|---|---|---|---|---|---|---|---|
| Conqueror | 47 % | 13 | 21 % | 680 / 1,260 / 2,070 | 480 | 14.4 | 63 / 90 / 121 |
| Trader | 66 % | 12 | 27 % | 730 / 1,640 / 2,800 | 1,560 | 3.0 | 55 / 73 / 90 |
| Builder and scholar | 59 % | 16 | 35 % | 530 / 920 / 1,410 | 590 | 2.4 | 54 / 66 / 78 |
| Diplomat | 66 % | 15 | 28 % | 540 / 950 / 1,250 | 540 | 2.0 | 55 / 69 / 81 |
| Mixed | 78 % | 15 | 18 % | 700 / 1,450 / 2,190 | 1,100 | 3.1 | 57 / 79 / 99 |
| Lazy (hardly acts) | 0 % | – | 96 % | 130 / 150 / 150 | 0 | 0.1 | 18 / 7 / 3 |

The power index averages five things on a square-root scale: gold, troops one can call on, techniques, culture with prestige, cities. The choice of these five and their weights is mine; the plain numbers are printed by `sim.js`.

| Question | Answer |
|---|---|
| **T1** Is there one best opening? | None found. Nine openings for three styles: nearly all differences are within chance, and the order changed from one set of campaigns to the next. An earlier version did favour houses first; houses now cost 30 % more |
| **T2** Can one route be repeated for ever? | It earns 47 % of what chosen trips earn |
| **T3** Is peace a free ride? | No. Undefended peaceful realms were destroyed in 81–89 % of campaigns, against 25–31 % |
| **T4** Does the war player need the economy? | Yes, somewhat: without farms, markets, houses and academies 30 % less gold, and 35 % instead of 48 % wins (also lower in the two earlier sets: 35 against 50, 40 against 54) |
| **T5** Do governors keep up? | Yes, 97 % of the income of the bot that chooses by hand |
| **T7** Does the start matter? | Very much: from 31 % (Liu Bei) to 98 % (Ma Teng) over all styles. The edge of the map is kind to peace, the centre hard |
| **T8** Is there enough to choose? | On average 2–4 good building projects of two or three kinds and 7–10 good trade goals; one to two large decisions a month |
| Rivals | Left to themselves, 11 rulers alive after ten years, 10 after twenty; about two peaceful victories are claimed by rivals within 25 years. A closed road stops new proclamations; a rival already in the Year of Trial may still finish |

### Weak spots it revealed

1. **Good and careless choices win equally often (T6).** A bot that picks *any* building, trade goal and card earned 22–33 % less gold in year 10, yet won about as often as the careful one (60 against 60, 53 against 63, 65 against 64 %). A bot that nearly always picks the best was no better either. Strategy, start and defence decide; the monthly choice does not decide enough. "Many choices of similar value" has gone too far. The remedy is in the design but not in the simulation: strong callings and local gifts, rulers' wishes, and technique cards that change a rule instead of adding 2 %. **Each step of the plan must show that a careful player clearly beats a blind one; this is the first thing to prove in a prototype.**
2. **Balanced play is a little too good** (78 %). A specialist should get more from the milestones than now.
3. **War outgrows peace in soldiers after year ten.** A conqueror can call on three times the troops of a trader in year 10 and nearly five times in year 15. The trader earns more gold and wins more often, but could not stand alone against such an army.
4. **One in four peaceful realms still falls,** mostly rulers in the centre (Cao Cao, Liu Bei, Tao Qian). Refuge is already counted in. This suits Normal; Easy needs more.
5. **Rich traders still pile up gold:** about ten months of income in year 10, fifteen in year 20.
6. **Grown cities become alike** after year 15, when most buildings fit. Three instead of four levels of room per houses would help and should be tried.

### What the simulation can and cannot prove

- **It can show** that the flows hold together: nothing stalls or explodes, no style is hopeless, repeating a route or neglecting defence is punished, automation does not cripple.
- **It cannot show** that it is fun, that the pace feels right, or that a clever human will not find a trick. The bots do not search for exploits.
- **The conqueror's result is a setting, not a finding.** Battles are one formula and I chose how often that bot attacks, so that war is a fair yardstick. Balance against the real war game must be measured in the game (PLAN step 12).
- **Victory conditions were set to reach this balance** in more than a dozen rounds of tuning. That they hold on fresh campaigns shows the balance is not luck; it does not show that the settings are right.
- **Not in the simulation:** common goods, separate wood and gold per city, pirates and seasons as such, wishes and favours, local gifts, forging, civil careers beyond a general +2 % per level, event cards, Easy and Hard, the world map, periods other than 190. Numbers given for these are estimates.

---

## 16. Kept, changed, removed

| Kept as it is | Changed | Removed |
|---|---|---|
| Order, prestige, relations, pacts and their betrayal; 33 event cards; missions; festivals; expeditions; scholars' gathering; 48 achievements; bonds; year review; ranking | Caravans get goods, cravings and houses; the 13 projects stay as special works beside building levels; 王道 gets new conditions; tribute grows dearer; computer rulers get natures; empty cities cost something to settle | Orders 令; "Develop" as the main click (governors do it, the push remains); trade profit that depends only on distance |
| Titles, gear, shops, tournaments, traits, officer levels | Building stages come from the player's levels instead of hidden development; the "treasure" gear slot is called Relic | Over-extension from 22 % of the map, replaced by ruling cost from the seventh city |

---

## Appendix: goods of all 220 cities

**Value** 1–4 = 8, 11, 15, 20 gold a crate at home. **Wood/min.** = marks for logging and mining (0–3). The key is the city's name in the data. Each special good exists once.

**Rules behind the last two columns.** Common good: salted fish in half of the coast and island cities; elsewhere by land and people (steppe hides or cattle; oases dried fruit or wool; northern China and Korea grain or hemp; the south, Wa and the South Sea rice or timber; India cotton or rice; Parthia wool; Arabia dates; the Mediterranean oil; the north of Europe grain, wool or timber), never of the same kind as the special good. Marks: set by hand for the 38; elsewhere wood by climate, minerals 3 where the special is metal, 2 where it is jewels, 0 in dry lands, otherwise 1. A few specials are loose in date, see `SOURCES.md`.

**China 中原 (38, both maps)** — 38

| City | Special good | Kind | Value | Common good | Wood/min. |
|---|---|---|---|---|---|
| beiping 北平 | Youzhou warhorses 幽州战马 | Horses & beasts 马畜 | 3 | Salted fish 咸鱼 | 2/2 |
| nanpi 南皮 | Bohai sea salt 渤海海盐 | Food & drink 饮食 | 1 | Hemp cloth 麻布 | 1/1 |
| jinyang 晋阳 | Bingzhou iron 并州精铁 | Metal & arms 金铁 | 2 | Grain 粮谷 | 2/3 |
| ye 邺 | Ye stone ink 邺下石墨 | Letters 文墨 | 3 | Hemp cloth 麻布 | 1/2 |
| pingyuan 平原 | Plain jujubes 平原红枣 | Food & drink 饮食 | 1 | Hemp cloth 麻布 | 1/0 |
| beihai 北海 | White silk of Qi 齐纨 | Cloth 织物 | 3 | Grain 粮谷 | 1/1 |
| puyang 濮阳 | Mulberry silk thread 濮上桑丝 | Cloth 织物 | 2 | Grain 粮谷 | 0/0 |
| chenliu 陈留 | Xiangyi brocade 襄邑织锦 | Cloth 织物 | 3 | Grain 粮谷 | 0/1 |
| xiaopei 小沛 | Wine of Pei 沛酒 | Food & drink 饮食 | 2 | Hemp cloth 麻布 | 0/1 |
| xiapi 下邳 | Xuzhou bronze mirrors 徐州铜镜 | Metal & arms 金铁 | 2 | Hemp cloth 麻布 | 1/2 |
| xuchang 许昌 | Yingchuan books 颍川书简 | Letters 文墨 | 2 | Grain 粮谷 | 0/1 |
| luoyang 洛阳 | Marquis Cai paper 蔡侯纸 | Letters 文墨 | 4 | Hemp cloth 麻布 | 1/1 |
| changan 长安 | Lantian jade 蓝田玉 | Jewels 珍玩 | 4 | Grain 粮谷 | 1/1 |
| tianshui 天水 | Longyou steeds 陇右骏马 | Horses & beasts 马畜 | 3 | Hemp cloth 麻布 | 2/1 |
| wuwei 武威 | Great horses of Liang 凉州大马 | Horses & beasts 马畜 | 4 | Grain 粮谷 | 1/1 |
| hanzhong 汉中 | Raw lacquer 汉中生漆 | Wares 器皿 | 2 | Hemp cloth 麻布 | 3/1 |
| wan 宛 | Nanyang iron tools 南阳铁器 | Metal & arms 金铁 | 3 | Grain 粮谷 | 1/3 |
| runan 汝南 | Tangxi swords 棠溪剑 | Metal & arms 金铁 | 3 | Hemp cloth 麻布 | 1/2 |
| shouchun 寿春 | Huainan bean curd 淮南豆腐 | Food & drink 饮食 | 2 | Timber 木料 | 1/1 |
| guangling 广陵 | Guangling lacquerware 广陵漆器 | Wares 器皿 | 3 | Rice 稻米 | 1/1 |
| lujiang 庐江 | Huo Mountain orchid herb 霍山石斛 | Spice & medicine 药香 | 3 | Timber 木料 | 3/2 |
| jianye 建业 | Danyang copper 丹阳铜 | Metal & arms 金铁 | 3 | Rice 稻米 | 2/2 |
| wu 吴 | Wu damask 吴绫 | Cloth 织物 | 3 | Salted fish 咸鱼 | 1/1 |
| kuaiji 会稽 | Yue celadon 越窑青瓷 | Wares 器皿 | 4 | Rice 稻米 | 3/1 |
| xiangyang 襄阳 | Jingzhou commentaries 荆州章句 | Letters 文墨 | 3 | Timber 木料 | 2/1 |
| jiangxia 江夏 | Jiangxia bronze 江夏铜器 | Metal & arms 金铁 | 2 | Rice 稻米 | 2/3 |
| jiangling 江陵 | Jiangling oranges 江陵橘 | Food & drink 饮食 | 2 | Timber 木料 | 1/1 |
| changsha 长沙 | Cold-fever remedies 长沙伤寒方 | Spice & medicine 药香 | 3 | Rice 稻米 | 2/1 |
| wuling 武陵 | Wuling cinnabar 武陵丹砂 | Spice & medicine 药香 | 3 | Timber 木料 | 3/2 |
| lingling 零陵 | Lingling sweet herb 零陵香 | Spice & medicine 药香 | 2 | Rice 稻米 | 3/1 |
| guiyang 桂阳 | Guiyang silver 桂阳银 | Jewels 珍玩 | 2 | Timber 木料 | 3/3 |
| yuzhang 豫章 | Yuzhang camphor wood 豫章樟木 | Spice & medicine 药香 | 2 | Rice 稻米 | 3/1 |
| zitong 梓潼 | Gold-rim lacquer 广汉金釦漆器 | Wares 器皿 | 4 | Rice 稻米 | 2/2 |
| chengdu 成都 | Shu brocade 蜀锦 | Cloth 织物 | 4 | Rice 稻米 | 1/1 |
| jiangzhou 江州 | Jiangzhou face powder 江州堕林粉 | Spice & medicine 药香 | 2 | Timber 木料 | 2/1 |
| yongan 永安 | Wu Gorge spring salt 巫峡泉盐 | Food & drink 饮食 | 2 | Timber 木料 | 2/1 |
| jianning 建宁 | Zhuti silver 朱提银 | Jewels 珍玩 | 3 | Timber 木料 | 2/3 |
| yunnan 云南 | Yongchang amber 永昌琥珀 | Jewels 珍玩 | 3 | Rice 稻米 | 3/3 |

**North-east and the islands 东北与海东** — 19

| City | Special good | Kind | Value | Common good | Wood/min. |
|---|---|---|---|---|---|
| xiangping 襄平 | Liaodong ginseng 辽东人参 | Spice & medicine 药香 | 3 | Salted fish 咸鱼 | 1/1 |
| xuantu 玄菟 | Xuantu falcons 玄菟猎鹰 | Horses & beasts 马畜 | 2 | Hemp cloth 麻布 | 1/1 |
| lelang 乐浪 | Lelang sandal bows 乐浪檀弓 | Metal & arms 金铁 | 3 | Salted fish 咸鱼 | 1/3 |
| guonei 国内城 | Maek bows 貊弓 | Metal & arms 金铁 | 3 | Hemp cloth 麻布 | 2/3 |
| okjeo 沃沮 | Okjeo dried fish 沃沮鱼干 | Food & drink 饮食 | 2 | Hemp cloth 麻布 | 2/1 |
| fuyu 夫余 | Fuyu horses 夫余名马 | Horses & beasts 马畜 | 3 | Hemp cloth 麻布 | 2/1 |
| dongye 东濊 | Under-the-fruit-tree ponies 果下马 | Horses & beasts 马畜 | 3 | Grain 粮谷 | 2/1 |
| wirye 慰礼城 | Han River rice wine 汉江米酒 | Food & drink 饮食 | 2 | Hemp cloth 麻布 | 2/1 |
| mokji 目支 | Long-tailed fowl 马韩细尾鸡 | Horses & beasts 马畜 | 2 | Grain 粮谷 | 2/1 |
| seorabeol 徐罗伐 | Silla goldwork 徐罗伐金饰 | Jewels 珍玩 | 4 | Hemp cloth 麻布 | 2/2 |
| geumgwan 金官 | Byeonhan iron bars 弁韩铁铤 | Metal & arms 金铁 | 4 | Salted fish 咸鱼 | 2/3 |
| ito 伊都 | Ito glass beads 伊都琉璃珠 | Jewels 珍玩 | 2 | Rice 稻米 | 3/2 |
| touma 投马 | Curved jade beads 勾玉 | Jewels 珍玩 | 3 | Salted fish 咸鱼 | 3/2 |
| yamatai 邪马台 | Pearls of Wa 倭真珠 | Jewels 珍玩 | 3 | Rice 稻米 | 3/2 |
| kuna 狗奴 | Patterned Wa cloth 倭斑布 | Cloth 织物 | 2 | Rice 稻米 | 3/1 |
| taiwan 夷洲 | Yizhou deerskin 夷洲鹿皮 | Cloth 织物 | 2 | Rice 稻米 | 3/1 |
| tsushima 对马 | Tsushima abalone 对马鲍鱼 | Food & drink 饮食 | 2 | Timber 木料 | 3/1 |
| bukokjeo 北沃沮 | Dried sea cucumber 北沃沮海参 | Food & drink 饮食 | 2 | Hemp cloth 麻布 | 2/1 |
| yilou 挹娄 | Yilou sable 挹娄貂 | Cloth 织物 | 4 | Grain 粮谷 | 2/1 |

**The steppe 草原** — 14

| City | Special good | Kind | Value | Common good | Wood/min. |
|---|---|---|---|---|---|
| danhan 弹汗山 | Horn-tip bows 角端弓 | Metal & arms 金铁 | 3 | Hides 皮革 | 0/3 |
| raole 饶乐水 | Raole fox fur 饶乐狐裘 | Cloth 织物 | 2 | Cattle 牛羊 | 0/1 |
| liucheng 柳城 | Wuhuan chargers 乌桓骏马 | Horses & beasts 马畜 | 3 | Hides 皮革 | 0/1 |
| ningcheng 宁城 | Border-market felt 宁城胡市毡 | Cloth 织物 | 1 | Grain 粮谷 | 1/1 |
| meiji 美稷 | Xiongnu bronze plaques 匈奴铜牌饰 | Jewels 珍玩 | 2 | Hides 皮革 | 0/2 |
| pingyang 平阳 | Hedong lake salt 河东池盐 | Food & drink 饮食 | 3 | Hemp cloth 麻布 | 1/1 |
| yinshan 阴山 | Yinshan mare's milk 阴山马酪 | Food & drink 饮食 | 1 | Hides 皮革 | 0/1 |
| dingling 丁零 | Grey squirrel fur 丁零青鼠皮 | Cloth 织物 | 2 | Cattle 牛羊 | 2/1 |
| jiankun 坚昆 | Jiankun meteoric iron 坚昆迦沙铁 | Metal & arms 金铁 | 3 | Hides 皮革 | 2/3 |
| wusun 乌孙 | Horses of the Western Edge 乌孙西极马 | Horses & beasts 马畜 | 4 | Hides 皮革 | 0/1 |
| iazyges 雅济吉斯 | Sarmatian scale armour 萨尔马提亚鳞甲 | Metal & arms 金铁 | 3 | Hides 皮革 | 0/3 |
| panticapaeum 潘提卡彭 | Sturgeon roe 鲟鱼子 | Food & drink 饮食 | 3 | Hides 皮革 | 0/1 |
| yancai 奄蔡 | Yancai sable 奄蔡名貂 | Cloth 织物 | 3 | Cattle 牛羊 | 0/1 |
| tanais 塔奈斯 | Steppe goldwork 顿河金饰 | Jewels 珍玩 | 3 | Salted fish 咸鱼 | 0/2 |

**Western regions 西域** — 11

| City | Special good | Kind | Value | Common good | Wood/min. |
|---|---|---|---|---|---|
| dunhuang 敦煌 | Dunhuang melons 敦煌瓜 | Food & drink 饮食 | 2 | Hemp cloth 麻布 | 1/1 |
| yiwu 伊吾 | Yiwu raisins 伊吾葡萄干 | Food & drink 饮食 | 2 | Wool 羊毛 | 0/0 |
| loulan 楼兰 | Loulan rugs 楼兰毛毯 | Cloth 织物 | 3 | Dried fruit 果干 | 0/0 |
| shanshan 鄯善 | Shanshan camels 鄯善骆驼 | Horses & beasts 马畜 | 2 | Dried fruit 果干 | 0/0 |
| jingjue 精绝 | Niya carved wood 精绝木雕 | Wares 器皿 | 2 | Dried fruit 果干 | 0/0 |
| yutian 于阗 | Khotan jade 于阗玉 | Jewels 珍玩 | 4 | Dried fruit 果干 | 0/2 |
| shule 疏勒 | Shule rouge 疏勒胭脂 | Spice & medicine 药香 | 2 | Dried fruit 果干 | 0/0 |
| qiuci 龟兹 | Kucha lutes 龟兹琵琶 | Letters 文墨 | 3 | Dried fruit 果干 | 0/0 |
| yanqi 焉耆 | Yanqi dragon horses 焉耆龙马 | Horses & beasts 马畜 | 3 | Dried fruit 果干 | 0/0 |
| jiaohe 交河 | Jiaohe grape wine 交河葡萄酒 | Food & drink 饮食 | 3 | Wool 羊毛 | 0/0 |
| wutugu 车师后部 | Jushi white cotton 车师白叠布 | Cloth 织物 | 2 | Dried fruit 果干 | 0/0 |

**Far south and the South Sea 岭南与南海** — 15

| City | Special good | Kind | Value | Common good | Wood/min. |
|---|---|---|---|---|---|
| panyu 番禺 | Tortoiseshell 番禺玳瑁 | Jewels 珍玩 | 3 | Rice 稻米 | 3/2 |
| cangwu 苍梧 | Cangwu cassia bark 苍梧桂皮 | Spice & medicine 药香 | 2 | Timber 木料 | 3/1 |
| hepu 合浦 | Hepu pearls 合浦珍珠 | Jewels 珍玩 | 4 | Rice 稻米 | 3/2 |
| jiaozhi 交趾 | Honey-fragrance paper 交趾蜜香纸 | Letters 文墨 | 3 | Timber 木料 | 3/1 |
| jiuzhen 九真 | Jiuzhen lychees 九真荔枝 | Food & drink 饮食 | 3 | Timber 木料 | 3/1 |
| rinan 日南 | Rinan elephants 日南象 | Horses & beasts 马畜 | 4 | Timber 木料 | 3/1 |
| xianglin 象林 | Agarwood 林邑沉香 | Spice & medicine 药香 | 4 | Rice 稻米 | 3/1 |
| temu 特牧 | Funan gold bowls 扶南金碗 | Wares 器皿 | 3 | Rice 稻米 | 3/1 |
| oceo 喔㕭 | Oc Eo engraved gems 喔㕭雕石 | Jewels 珍玩 | 3 | Rice 稻米 | 3/2 |
| dunxun 顿逊 | Tree-flower wine 顿逊花酒 | Food & drink 饮食 | 3 | Timber 木料 | 3/1 |
| jinlin 金邻 | Jinlin silver 金邻银 | Metal & arms 金铁 | 3 | Rice 稻米 | 3/3 |
| langyaxiu 狼牙修 | Dragon-brain camphor 龙脑香 | Spice & medicine 药香 | 4 | Salted fish 咸鱼 | 3/1 |
| halin 汉林 | Banded agate beads 汉林缠丝珠 | Jewels 珍玩 | 2 | Rice 稻米 | 3/2 |
| beikthano 毗湿奴城 | Pyu tree cotton 骠地木棉布 | Cloth 织物 | 2 | Rice 稻米 | 3/1 |
| srikshetra 室利差呾罗 | Rubies 骠国红宝石 | Jewels 珍玩 | 4 | Rice 稻米 | 3/2 |

**Kushan and Sogdia 贵霜与粟特** — 10

| City | Special good | Kind | Value | Common good | Wood/min. |
|---|---|---|---|---|---|
| kangju 康居 | Kangju musk 康居麝香 | Spice & medicine 药香 | 3 | Wool 羊毛 | 1/1 |
| dayuan 大宛 | Blood-sweating horses 大宛汗血马 | Horses & beasts 马畜 | 4 | Wool 羊毛 | 1/1 |
| purushapura 富楼沙 | Gandhara sculpture 犍陀罗造像 | Wares 器皿 | 4 | Wool 羊毛 | 1/1 |
| bactra 蓝氏城 | Two-humped camels 大夏双峰驼 | Horses & beasts 马畜 | 3 | Wool 羊毛 | 1/1 |
| kapisa 迦毕试 | Kapisa carved ivory 迦毕试牙雕 | Jewels 珍玩 | 4 | Wool 羊毛 | 1/2 |
| taxila 塔克西拉 | Taxila scriptures 塔克西拉经卷 | Letters 文墨 | 3 | Wool 羊毛 | 1/1 |
| mathura 秣菟罗 | Red sandstone figures 秣菟罗红石像 | Wares 器皿 | 3 | Wool 羊毛 | 1/1 |
| samarkand 撒马尔罕 | Sogdian mail coats 粟特锁甲 | Metal & arms 金铁 | 3 | Wool 羊毛 | 1/3 |
| baghlan 巴格兰 | Badakhshan lapis 青金石 | Jewels 珍玩 | 4 | Wool 羊毛 | 1/2 |
| kashmir 迦湿弥罗 | Kashmir fine wool 迦湿弥罗羊绒 | Cloth 织物 | 4 | Dried fruit 果干 | 1/1 |

**India and Lanka 天竺与狮子国** — 16

| City | Special good | Kind | Value | Common good | Wood/min. |
|---|---|---|---|---|---|
| ujjain 乌贾因 | Ujjain agate 乌贾因玛瑙 | Jewels 珍玩 | 3 | Rice 稻米 | 2/2 |
| barygaza 巴里加扎 | Long pepper 长胡椒 | Spice & medicine 药香 | 4 | Salted fish 咸鱼 | 2/1 |
| pratishthana 派坦 | Paithan cotton 派坦细棉 | Cloth 织物 | 3 | Rice 稻米 | 2/1 |
| nashik 纳西克 | Ghats teak 西高止柚木 | Wares 器皿 | 2 | Plain cotton 棉布 | 2/1 |
| amaravati 阿马拉瓦蒂 | Krishna River diamonds 克里希纳金刚石 | Jewels 珍玩 | 4 | Plain cotton 棉布 | 2/2 |
| uraiyur 乌赖尤尔 | Argaru muslin 阿加鲁细布 | Cloth 织物 | 4 | Rice 稻米 | 2/1 |
| puhar 普哈尔 | Sandalwood 檀香 | Spice & medicine 药香 | 3 | Plain cotton 棉布 | 2/1 |
| kanchi 建志 | Palm-leaf books 贝叶经 | Letters 文墨 | 3 | Plain cotton 棉布 | 2/1 |
| madurai 马杜赖 | Pandya pearls 潘地亚珍珠 | Jewels 珍玩 | 3 | Plain cotton 棉布 | 2/2 |
| muziris 穆济里斯 | Black pepper 黑胡椒 | Spice & medicine 药香 | 4 | Salted fish 咸鱼 | 2/1 |
| anuradhapura 阿努拉陀 | Lanka sapphires 狮子国蓝宝石 | Jewels 珍玩 | 4 | Plain cotton 棉布 | 2/2 |
| junagadh 朱纳格特 | Carnelian 红玉髓 | Jewels 珍玩 | 3 | Salted fish 咸鱼 | 2/2 |
| kausambi 憍赏弥 | Black polished ware 磨光黑陶 | Wares 器皿 | 3 | Rice 稻米 | 2/1 |
| pataliputra 华氏城 | Physicians' books 华氏城医书 | Letters 文墨 | 3 | Rice 稻米 | 2/1 |
| tamralipti 耽摩栗底 | Ganges gauze 恒河细纱 | Cloth 织物 | 4 | Rice 稻米 | 2/1 |
| mahagama 摩诃伽摩 | Ruhuna elephants 罗诃那象 | Horses & beasts 马畜 | 3 | Plain cotton 棉布 | 2/1 |

**Parthia 安息** — 20

| City | Special good | Kind | Value | Common good | Wood/min. |
|---|---|---|---|---|---|
| ctesiphon 泰西封 | Parthian brocade 安息织锦 | Cloth 织物 | 4 | Grain 粮谷 | 0/1 |
| ecbatana 埃克巴坦那 | Nisaean horses 尼萨战马 | Horses & beasts 马畜 | 4 | Wool 羊毛 | 0/1 |
| hecatompylos 和椟城 | Parthian war bows 安息硬弓 | Metal & arms 金铁 | 3 | Wool 羊毛 | 0/3 |
| merv 木鹿 | Margiana steel 木鹿精钢 | Metal & arms 金铁 | 4 | Wool 羊毛 | 0/3 |
| susa 苏萨 | Susa silverware 苏萨银器 | Wares 器皿 | 3 | Wool 羊毛 | 0/1 |
| arbela 阿尔贝拉 | Rock oil 阿尔贝拉石脂 | Metal & arms 金铁 | 2 | Wool 羊毛 | 0/3 |
| istakhr 伊斯塔克尔 | Persis rosewater 波西斯玫瑰水 | Spice & medicine 药香 | 3 | Wool 羊毛 | 0/1 |
| darabgerd 达拉布 | Coloured rock salt 达拉布彩盐 | Food & drink 饮食 | 2 | Wool 羊毛 | 0/1 |
| artaxata 阿尔塔沙特 | Armenian crimson 亚美尼亚胭脂红 | Cloth 织物 | 4 | Grain 粮谷 | 2/1 |
| mtskheta 姆茨赫塔 | Clay-jar wine 伊比利亚瓮酒 | Food & drink 饮食 | 3 | Wool 羊毛 | 2/1 |
| rhagae 雷伊 | Median citron 米底香橼 | Spice & medicine 药香 | 2 | Wool 羊毛 | 0/1 |
| nisa 尼萨 | Ivory drinking horns 尼萨象牙角杯 | Jewels 珍玩 | 4 | Wool 羊毛 | 0/2 |
| kerman 克尔曼 | Carmanian copper 卡曼铜 | Metal & arms 金铁 | 2 | Wool 羊毛 | 0/3 |
| spahan 斯帕罕 | Saffron 藏红花 | Spice & medicine 药香 | 4 | Wool 羊毛 | 0/1 |
| zarang 扎兰季 | Sakastan rugs 塞斯坦毡毯 | Cloth 织物 | 2 | Grain 粮谷 | 0/1 |
| kabalaka 加巴拉 | Caucasus walnut wood 高加索胡桃木 | Wares 器皿 | 2 | Wool 羊毛 | 2/1 |
| paradan 帕拉丹 | Bdellium gum 帕拉丹香胶 | Spice & medicine 药香 | 2 | Wool 羊毛 | 0/1 |
| kandahar 坎大哈 | Arachosian pomegranates 阿拉霍西亚石榴 | Food & drink 饮食 | 2 | Wool 羊毛 | 0/1 |
| barbaricum 巴巴里孔 | Indigo 靛青 | Cloth 织物 | 3 | Grain 粮谷 | 0/1 |
| derbent 杰尔宾特 | Madder red 茜草红 | Cloth 织物 | 2 | Grain 粮谷 | 2/1 |

**Arabia and Syria 阿拉伯与叙利亚** — 16

| City | Special good | Kind | Value | Common good | Wood/min. |
|---|---|---|---|---|---|
| charax 查拉克斯 | Gulf pearls 海湾珍珠 | Jewels 珍玩 | 3 | Salted fish 咸鱼 | 0/2 |
| hatra 哈特拉 | Hatra stone carving 哈特拉石雕 | Wares 器皿 | 2 | Dates 椰枣 | 0/0 |
| edessa 埃德萨 | Edessa mosaics 埃德萨镶嵌画 | Wares 器皿 | 3 | Dates 椰枣 | 0/0 |
| marib 马里卜 | Myrrh 没药 | Spice & medicine 药香 | 4 | Dates 椰枣 | 0/0 |
| zafar 扎法尔 | Himyar alabaster 希木叶尔雪花石 | Wares 器皿 | 3 | Dates 椰枣 | 0/0 |
| shabwa 沙布瓦 | Frankincense 乳香 | Spice & medicine 药香 | 4 | Salted fish 咸鱼 | 0/0 |
| palmyra 帕尔米拉 | Palmyrene damask 帕尔米拉锦 | Cloth 织物 | 3 | Dates 椰枣 | 0/0 |
| bostra 波斯特拉 | Basalt millstones 玄武岩磨 | Wares 器皿 | 1 | Dates 椰枣 | 0/0 |
| emesa 埃梅萨 | Emesene robes 埃梅萨彩袍 | Cloth 织物 | 2 | Dates 椰枣 | 0/0 |
| nisibis 尼西比斯 | Nisibis manuscripts 尼西比斯抄本 | Letters 文墨 | 2 | Dates 椰枣 | 0/0 |
| qaryat 法奥 | Racing dromedaries 单峰赛驼 | Horses & beasts 马畜 | 3 | Dates 椰枣 | 0/0 |
| damascus 大马士革 | Dried plums 大马士革李干 | Food & drink 饮食 | 2 | Wool 羊毛 | 0/0 |
| petra 佩特拉 | Nabataean thin ware 纳巴泰薄陶 | Wares 器皿 | 3 | Dates 椰枣 | 0/0 |
| dura 杜拉 | Parchment 杜拉羊皮纸 | Letters 文墨 | 2 | Dates 椰枣 | 0/0 |
| hegra 黑格拉 | Hegra dates 黑格拉椰枣 | Food & drink 饮食 | 1 | Wool 羊毛 | 0/0 |
| gerrha 格尔哈 | Tylos cotton 提洛斯棉 | Cloth 织物 | 2 | Dates 椰枣 | 0/0 |

**Africa 非洲** — 9

| City | Special good | Kind | Value | Common good | Wood/min. |
|---|---|---|---|---|---|
| aksum 阿克苏姆 | Aksum gold 阿克苏姆金 | Jewels 珍玩 | 4 | Cattle 牛羊 | 1/2 |
| baquates 巴夸特 | Barbary horses 巴巴里马 | Horses & beasts 马畜 | 3 | Dates 椰枣 | 0/0 |
| adulis 阿杜利斯 | African ivory 非洲象牙 | Jewels 珍玩 | 4 | Salted fish 咸鱼 | 1/2 |
| meroe 麦罗埃 | Meroitic iron 麦罗埃铁 | Metal & arms 金铁 | 3 | Cattle 牛羊 | 1/3 |
| napata 纳帕塔 | Nubian gold 努比亚金 | Jewels 珍玩 | 3 | Cattle 牛羊 | 1/2 |
| karanog 卡拉诺格 | Painted eggshell cups 卡拉诺格彩陶 | Wares 器皿 | 3 | Cattle 牛羊 | 1/1 |
| garama 加拉马 | Desert carbuncles 大漠红榴石 | Jewels 珍玩 | 3 | Dates 椰枣 | 0/2 |
| malao 马劳 | Malao copal 马劳香脂 | Spice & medicine 药香 | 2 | Cattle 牛羊 | 1/1 |
| opone 奥波内 | Horn of Africa cinnamon 香料角肉桂 | Spice & medicine 药香 | 3 | Salted fish 咸鱼 | 1/1 |

**Rome 罗马** — 44

| City | Special good | Kind | Value | Common good | Wood/min. |
|---|---|---|---|---|---|
| roma 罗马 | Roman marble statues 罗马大理石像 | Wares 器皿 | 4 | Salted fish 咸鱼 | 1/1 |
| lugdunum 卢格杜努姆 | Gallic red tableware 高卢红陶 | Wares 器皿 | 2 | Grain 粮谷 | 2/1 |
| colonia 科洛尼亚 | Rhine glass 莱茵玻璃 | Wares 器皿 | 3 | Salted fish 咸鱼 | 2/1 |
| londinium 伦迪尼乌姆 | British tin 不列颠锡 | Metal & arms 金铁 | 3 | Grain 粮谷 | 2/3 |
| eboracum 埃博拉库姆 | Black jet 约克黑玉 | Jewels 珍玩 | 2 | Salted fish 咸鱼 | 2/2 |
| carnuntum 卡农图姆 | Amber Road carvings 琥珀之路雕件 | Jewels 珍玩 | 3 | Grain 粮谷 | 2/2 |
| sirmium 西尔米乌姆 | Illyrian silver 伊利里亚银 | Metal & arms 金铁 | 3 | Grain 粮谷 | 2/3 |
| byzantium 拜占庭 | Bosporus tuna 博斯普鲁斯金枪鱼 | Food & drink 饮食 | 2 | Pottery 陶器 | 1/1 |
| ancyra 安基拉 | Ancyra goat hair 安基拉山羊绒 | Cloth 织物 | 3 | Olive oil 橄榄油 | 1/1 |
| ephesus 以弗所 | Ephesian perfume 以弗所香膏 | Spice & medicine 药香 | 2 | Olive oil 橄榄油 | 1/1 |
| antioch 安条克 | Gold-thread silk 安条克金线锦 | Cloth 织物 | 4 | Salted fish 咸鱼 | 1/1 |
| alexandria 亚历山大 | Papyrus 莎草纸 | Letters 文墨 | 4 | Salted fish 咸鱼 | 0/1 |
| carthago 迦太基 | African red ware 非洲红陶 | Wares 器皿 | 2 | Olive oil 橄榄油 | 1/1 |
| tarraco 塔拉科 | Tarraco wine 塔拉科酒 | Food & drink 饮食 | 2 | Pottery 陶器 | 1/1 |
| emerita 埃梅里塔 | Lusitanian racehorses 卢西塔尼亚赛马 | Horses & beasts 马畜 | 3 | Olive oil 橄榄油 | 1/1 |
| corduba 科尔杜巴 | Baetican olive oil 贝提卡橄榄油 | Food & drink 饮食 | 3 | Pottery 陶器 | 1/1 |
| narbo 纳尔博 | Barrelled Gallic wine 桶装高卢酒 | Food & drink 饮食 | 2 | Pottery 陶器 | 1/1 |
| mogontiacum 莫贡提亚 | Legion short swords 莱茵短剑 | Metal & arms 金铁 | 2 | Grain 粮谷 | 2/3 |
| aquincum 阿昆库姆 | Water organs 水风琴 | Letters 文墨 | 3 | Grain 粮谷 | 2/1 |
| viminacium 维米纳基 | Moesian lead 默西亚铅 | Metal & arms 金铁 | 1 | Grain 粮谷 | 2/3 |
| apulum 阿普卢姆 | Dacian gold 达契亚金 | Jewels 珍玩 | 4 | Grain 粮谷 | 2/2 |
| novae 诺维 | Legion boots 军团皮靴 | Cloth 织物 | 1 | Olive oil 橄榄油 | 1/1 |
| philippopolis 菲利波利斯 | Thracian horses 色雷斯马 | Horses & beasts 马畜 | 2 | Olive oil 橄榄油 | 1/1 |
| aquileia 阿奎莱亚 | Aquileian glass cups 阿奎莱亚玻璃杯 | Wares 器皿 | 3 | Grain 粮谷 | 2/1 |
| lepcis 莱普提斯 | Arena beasts 斗兽场猛兽 | Horses & beasts 马畜 | 3 | Olive oil 橄榄油 | 0/1 |
| cirta 锡尔塔 | Numidian yellow marble 努米底亚黄石 | Wares 器皿 | 3 | Olive oil 橄榄油 | 1/1 |
| iol 约尔 | Citrus-wood tables 香柏木桌 | Wares 器皿 | 4 | Olive oil 橄榄油 | 1/1 |
| tingis 廷吉斯 | Fish sauce of Tingis 廷吉斯鱼酱 | Food & drink 饮食 | 2 | Pottery 陶器 | 1/1 |
| thebes 底比斯 | Imperial porphyry 帝王斑岩 | Wares 器皿 | 4 | Salted fish 咸鱼 | 0/1 |
| mazaca 马扎卡 | Cappadocian horses 卡帕多西亚马 | Horses & beasts 马畜 | 3 | Olive oil 橄榄油 | 1/1 |
| caesarea 凯撒利亚 | Judean balsam 犹太香脂 | Spice & medicine 药香 | 4 | Olive oil 橄榄油 | 0/1 |
| cyrene 昔兰尼 | The last silphium 罗盘草 | Spice & medicine 药香 | 4 | Salted fish 咸鱼 | 0/1 |
| berenice 贝勒尼基 | Emeralds 祖母绿 | Jewels 珍玩 | 4 | Salted fish 咸鱼 | 0/2 |
| trapezus 特拉佩祖斯 | Chalybian steel 卡利比亚钢 | Metal & arms 金铁 | 3 | Salted fish 咸鱼 | 1/3 |
| salamis 萨拉米斯 | Cyprus copper 塞浦路斯铜 | Metal & arms 金铁 | 3 | Olive oil 橄榄油 | 1/3 |
| olbia 奥尔比亚 | Black Sea wheat 黑海小麦 | Food & drink 饮食 | 1 | Wool 羊毛 | 2/1 |
| chersonesus 克森尼索 | Crimean salt 克里米亚盐 | Food & drink 饮食 | 1 | Wool 羊毛 | 2/1 |
| athens 雅典 | Philosophers' scrolls 雅典哲人书卷 | Letters 文墨 | 4 | Salted fish 咸鱼 | 1/1 |
| thessalonica 塞萨洛尼基 | Macedonian silver cups 马其顿银杯 | Wares 器皿 | 3 | Olive oil 橄榄油 | 1/1 |
| syracuse 叙拉古 | Hybla honey 海布拉蜜 | Food & drink 饮食 | 2 | Pottery 陶器 | 1/1 |
| mediolanum 梅迪奥兰 | Insubrian wool cloaks 因苏布雷羊毛袍 | Cloth 织物 | 2 | Grain 粮谷 | 2/1 |
| lutetia 卢泰西亚 | Hooded cloaks 高卢连帽斗篷 | Cloth 织物 | 2 | Salted fish 咸鱼 | 2/1 |
| burdigala 布尔迪加拉 | Burdigala wine 布尔迪加拉酒 | Food & drink 饮食 | 3 | Wool 羊毛 | 2/1 |
| olisipo 奥利西波 | Tagus river gold 塔霍河金 | Jewels 珍玩 | 3 | Salted fish 咸鱼 | 1/2 |

**Beyond the Rhine and Danube 蛮族之地** — 8

| City | Special good | Kind | Value | Common good | Wood/min. |
|---|---|---|---|---|---|
| caledonia 喀里多尼亚 | River pearls 高地河珠 | Jewels 珍玩 | 2 | Wool 羊毛 | 2/2 |
| marcomannia 马科曼尼 | Bohemian garnets 波希米亚石榴石 | Jewels 珍玩 | 3 | Wool 羊毛 | 3/2 |
| quadia 夸迪 | Goose down 日耳曼鹅绒 | Cloth 织物 | 2 | Timber 木料 | 3/1 |
| gothia 哥特 | Raw Baltic amber 波罗的海琥珀 | Jewels 珍玩 | 4 | Wool 羊毛 | 3/2 |
| costoboci 科斯托博契 | Forest honey and wax 林地蜜蜡 | Food & drink 饮食 | 2 | Wool 羊毛 | 2/1 |
| tara 塔拉 | Irish wolfhounds 爱尔兰猎狼犬 | Horses & beasts 马畜 | 2 | Salted fish 咸鱼 | 2/1 |
| vandalia 汪达尔 | Holy Cross iron 圣十字山铁 | Metal & arms 金铁 | 2 | Wool 羊毛 | 3/3 |
| uppakra 乌普奥克拉 | Gold-foil figures 金箔小像 | Jewels 珍玩 | 2 | Wool 羊毛 | 3/2 |
