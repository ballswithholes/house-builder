# Building the growth game

For the person who builds it. You need nothing but this folder and the game. The reasons behind the rules are in `DESIGN.md`.

| File | What it is |
|---|---|
| `IMPLEMENTATION.md` | rules, state, modules, screens, steps, checks |
| `wire.html` | clickable model of the five most important screens (open from disk). Behaviour and layout to copy; the look is a sketch in the game's style. Source in `wire/` |
| `data/*.json` | all tables. `node data/build-js.js` turns them into `data/out/growth-data.js` (copy to `js/`) and `data/out/chunk-60-a.json` (copy to `i18n/en/`) |
| `sim.js` | the same rules played by five kinds of player. The reference when a formula here seems unclear |
| `results.json` | what the simulation measured |

**If two sources disagree:** `data/*.json` wins over this text, this text over `sim.js` (which simplifies, see §17), and all three over the older `design-v4/growth/`. You do not need the older folder.

**Words used here.** *Realm* = a ruler with his cities. *Step 1–5* = the difficulty step the game shows beside each ruler (`js/difficulty.js`: 坦途, 顺势, 均势, 艰难, 绝境). *★* = the choice the game recommends. `N.x.y` = a number from `data/balance.json`, all listed in §7. *Lv* = building level. *g* = gold.

---

## 1. The whole thing in one minute

1. **Officers' time replaces orders 令.** Every officer has a post that works by itself every month, or is free and can do one job a month. Jobs cost gold and goods, shown before you confirm.
2. **Cities have a nature.** Up to three stars for each of six trades. You give each city one calling 定位; callings next door supply each other 供应线.
3. **Goods and materials are real.** Every city makes a special good for trade, and timber, ore, hides or horses for equipment. Troops need equipment.
4. **One cost panel** counts, compares and fills gaps for everything that costs something.
5. **A trade adviser** draws the best routes on the map and says what blocks the better ones. Rumours stay uncertain.
6. **Standing orders 常令** repeat work with stop conditions. A monthly report shows only what needs the player.
7. **Good judgement 明断** is counted and rewarded with boons; progress in war and peace together gives the *Two Hands* 文武相济 bonus.
8. **Five roads to victory**: conquest, trade, learning, kingly way, and the new Restoration 中兴 for balanced play. The four peaceful ones end in a Year of Trial 天下大考 with four announced tests.

---

## 2. Ground rules

- **Do not rewrite, plug in.** Effects go through `SG.Mods.provide(table, {owner, when})`; month work through `StrategyAI.on(phase, fn, {owner, when, order})`; computer spending through `StrategyAI.onSpend` and `SG.AIBudget`; results of actions through `Commands.record(cmd, city, gen, res)` so that pictures and sounds in `js/domestic-tiers.js` / `js/domestic-fx.js` keep working.
- **One switch:** `SG.Balance.Growth.enabled`. Off = the game as today. Every new provider and hook has `when: () => SG.Growth.on()`. Remove the switch after the last step.
- **Rules files draw nothing.** Files marked *rules* below must not mention `document` or `THREE` (checked by `tests/load-order.js`, `V4_RULE_FILES`).
- **Rules never use `Math.random`.** Use `SG.Growth.rng(tag, …)`, the same seeded generator as `rng(monthIndex, tag…)` in `js/engage.js`, so that a loaded game continues the same way.
- **Text:** source text is plain Chinese in the code; English comes from `i18n/en/chunk-60-a.json` through `node tools/i18n-build.js`. New terms go into `i18n/GLOSSARY.md` first.
- **Saves:** keep `SAVE_VERSION` 4, the slot names and the order of cities, officers and rulers. Old saves open (§4.3).
- **Never** let automation do better than attention (§6.18, checked in §16).

---

## 3. Files, load order, modules

| File | Kind | Load after (index.html) | Object |
|---|---|---|---|
| `js/growth-data.js` | rules, generated | `js/engage-data.js` | `SG.GrowthData` |
| `js/growth.js` | rules: state, posts, cities, output, techniques, judgement, undertakings | `js/arms.js` (needs `engage.js`, `items.js`, `arms.js`) | `SG.Growth` |
| `js/growth-cost.js` | rules: cost solver, equipment, crafting | `js/growth.js` | `SG.Cost` |
| `js/growth-trade.js` | rules: goods, roads, adviser, rumours, caravans | `js/growth-cost.js` | `SG.Trade` |
| `js/growth-deal.js` | rules: wishes, favours, league, aid, just cause, refuge | `js/growth-trade.js` | `SG.Deal` |
| `js/growth-road.js` | rules: milestones, trial, rivals' race | `js/growth-deal.js` | `SG.Roads` |
| `js/growth-orders.js` | rules: standing orders, reserves, monthly report | `js/growth-road.js` | `SG.Orders` |
| `js/growth-ai.js` | rules: natures, posts, buildings and war appetite of computer rulers | `js/growth-orders.js` | `SG.GrowthAI` |
| `js/growth-ui.js` | shared interface parts (§11.2) | `js/shell.js` | `SG.GrowthUI` |
| `js/growth-screen.js` | the screens | `js/engage-screen.js` | `SG.GrowthScreen` |
| `css/growth.css` | styles, all under `.gr-` | `css/jade.css` | |

Also needed: the rules files in `RULES` of `tests/v4-load.js` and in `V4_RULE_FILES` of `tests/load-order.js`; every file with its dependencies in `DEPS` there; `growth` in `ORDER`, `RANK` (6) and `DISCOVER` (`growth: 'Growth'`) of `js/migrate-v4.js` **after** `engage`.

### 3.1 Functions the other parts may call

```js
SG.Growth = {
  on() → bool                                   // switch on and a game running
  st() → G.growth        fac(f) → realm part    // §4.1
  migrate(G, from), init(G), load(G, data), enabled(), saveKeys: ['growth']   // contract of js/migrate-v4.js
  rng(tag, ...more) → { next(), int(n), pick(list) }
  // officers
  post(gen) → 'gov'|'eng'|'mer'|'sch'|'env'|'sea'|'gen'        setPost(gen, post, city?) → { ok, why }
  assign(f, { keep: true }) → [{ gen, post, city }]             // "Assign for me": a proposal, changes nothing
  free(f, city?) → [gen]                                         // may do a job this month
  skill(gen, 'war'|'intel'|'pol') → number                       // with civil level, traits, posts
  // cities
  stars(city, call) → 0–3      fit(city, call) → multiplier      lines(city, call?) → [{ from, call, own }]
  level(city, b) → 1–5         cap(city, b) → 1–5                room(city) → { used, all }
  options(city) → [{ b, to, bill, gain: {…}, worth, star, why }]  // building choices, best first
  tryCall(city, call) → { gain, lines, lost, months }             // what would change; for the city flower
  build(city, b) / raze(city, b) / setCall(city, call) → { ok, why }
  output(city) → { tax, port, students, pass, crates, know, cult, wood, ore, …, sets }   // per month, same code as the month step
  yield(f) → multiplier Y
  // learning
  draw(f, school?) → [tech]    take(f, id) / keep(f, id)          insightsNear(f) → [{ id, missing }]
  // judgement
  star(f, key, hand)           boons(f) → { have, next, offer }   hands(f) → { civ, mar, steps, next }
  work(f, kind, city)          // begin a great undertaking
}
SG.Cost = {
  bill(kind, args) → Bill                       // §6.8
  solve(bill, qty, allow) → Plan                most(bill, allow) → qty
  pay(bill, plan) → { ok, why, plan }           // solves again, compares, takes everything or nothing
  ways(bill, qty, allow) → [Way]                stock(city, m) → n    keepMin(city, m) → n
}
SG.Trade = {
  sees(f, city), passes(f, city) → { ok, ruler?, why? }
  path(f, from, to, { free }) → Path | null     price(f, load, city) → { base, dist, want, glut, art, house, total }
  trip(f, from, to, load, opts) → Trip          advise(f, { n: 3, city }) → { open: [Trip], shut: [Trip] }
  open(f, path) → [Way]                         // the actions that open a closed path
  send(f, trip, merchant, { escort, goods }) → { ok, why, van }
  rumours(f) → [{ city, kind, source, told, right, wrong, state }]     check(f, rumour)
}
SG.Deal = { wish(f) → Wish|null, grant(a, b), favours(a, b) → n, spend(a, b, use, args), justCause(a, city) → { ok, why }, aid(f, city) → […], hire(f, city, men), refuge(f, by) }
SG.Roads = { state(f) → [{ road, stage, next: [{ what, have, need }], closed }], celebrate(f, road), canProclaim(f, road) → { ok, why }, proclaim(f, road), ready(f, test) → 0–2, prepare(f, test, gen), hinder(f, rival, how) }
SG.Orders = { list(f), add(f, order), edit(id, change), stop(id), run(f), reserve(f) → { gold, food }, digest() → Digest }
SG.GrowthAI = { nature(f), month(f), posts(f), build(f), trade(f), learn(f), deal(f), warWish(f) → 0–1 }
```

**`why` is always a finished Chinese sentence** for the tip on a disabled button, as elsewhere in the game (`{ why }` of `SG.UI.button`).

**Events** (through `SG.Events.emit`): `growth:month` (after the month step), `growth:star` (f, key, amount), `growth:boon`, `growth:milestone` (f, road, stage), `growth:trial` (f, what), `growth:rumour`, `growth:van` (van, 'out'|'sold'|'home'|'lost'), `growth:stock` (city) — the last one refreshes every open cost panel.

---

## 4. State and saves

### 4.1 New state

One new top-level key, `GameState.addSaveKey('growth')`. Numbers are stored rounded to one decimal. Leave out everything that has its default.

```js
G.growth = {
  v: 1, seed: 123456,
  f: { [factionId]: {
    step: 3,                     // difficulty step at the start of the campaign
    nat: 'trader',               // nature (§9)
    tre: 1,                      // treasures 宝材
    fav: { [ruler]: n }, favAll: 0,      // favours this ruler owes me; favours earned in all
    know: 0, cult: 0, tech: ['tuntian'], kept: 'id'|0, gone: { id: month }, study: ['id'], ask: 'school'|0,
    profit: 0,                   // trade profit in all
    star: 0, boons: ['yield','gold'], civ: 0, mar: 0,     // judgement; merits of peace and of war
    works: 0, work: { kind, city, left } | 0,
    stage: { arms: 0, trade: 0, learn: 0, bind: 0, both: 0 },   // milestones reached
    trial: { road, left, age, bad, fails, tests: [{ k, at, need, plus, prep: genId, used: 'fgt' }] } | 0, wait: month,
    lastWar: month, lastBad: month, wronged: { [ruler]: month },   // my last attack; last one without cause; who was attacked by me
    exile: 0, tribute: 0, safe: { [ruler]: untilMonth },          // refuges used; how often tribute was paid; safe passage
    inc: 0                       // running average of income, for the trial and envy
  } },
  crave: { [cityId]: { k: kind, x: 2.2, u: untilMonth, g: 1 } },     // g = great craving
  lair: { [cityId]: untilMonth },
  wish: { [ruler]: { k, n, item, u } },
  rum: [{ c: cityId, k, x, s: source, u, t: 1|0, st: 0|1|2 }],         // t = true or false: NEVER shown or sent to the screen
  src: [0.4, 0.85, …], track: [[right, wrong], …],                     // hidden reliability; what the player has seen
  vans: [{ id, f, gen, a, b, q, k, from, out, left, mon, risk, toll, cost, got, path: [cityId] }],
  hoard: { [f]: [{ from: cityId, q }] },                               // foreign goods held back
  shut: { trade: ruler, … },                                           // roads finished by somebody
  orders: [{ id, city, k, a: {…}, stop: [{ k, n }], cap, on: 1, why, last }], reserve: { gold: 300, food: 6 },
  seen: { help: […] }
}
city.gr = {
  b: [farm, market, acad, temple, smith, camp, wall, port, house],     // levels 1–5
  call: 0|'granary'|…, no: month,                                       // no calling before this month
  q: [{ b, left }],                                                     // building work, at most 3 waiting
  st: 14,                                                               // crates of its special good
  m: { wood: 52, ore: 96, … },                                          // materials (whole units; output keeps its fraction)
  keep: { ore: 60 }, foc: 'food'|'gold'|'craft'|'learn'|'defence'|0,    // least stock; what the governor cares for
  h: [factionId],                                                       // trading houses here
  gl: { cloth: .12 }, t: monthTaken, lb: 2                              // glut; month of conquest; best number of lines so far
}
general.post = { p: 'gov', c: cityId }     general.eq = 0…1            // fine equipment (§6.9)
```

**Size:** at most 45 KB more on the world map (220 cities, 70 rulers). `saveSlot` already handles a full store; test with three full slots.

### 4.2 New games

`SG.Growth.init(G)`: difficulty step of every ruler from `SG.Difficulty.of(G, f)` (once, then stored); nature from `SG.GrowthData.RULER` (one campaign in six draws another one with the seed, never *idle*); posts by `assign`; `st` = `N.trade.start`; materials = 6 months of output, at least 10 timber and 10 ore; one treasure; levels from the drawn stage of the city today; port 1 where `SG.Ports.of(city)` exists, else 0; start help by step (§6.17).

### 4.3 Old saves

`migrate(G, 4)` runs by itself for a save without the key. Nothing a player has is taken away.

| New value | From |
|---|---|
| levels | `SG.Econ.stageOf` / drawn stage + 1, never lower than what the player sees. Levels above the new cap stay; nothing more is built until there is room |
| calling | none; the city screen offers it as soon as the main building has level 3 |
| timber, ore, other materials | 12 months of output |
| equipment | all troops count as equipped; `eq` 0 |
| posts | seated governors stay; the rest by `assign(f)` |
| techniques | `min(12, 3 + years played / 2)`, drawn with the seed, at least one from each school the ruler's nature likes |
| profit, prestige, relations, treaties | the counters that exist (`tradeProfit`, `prestige`, `rel`, `pacts`) |
| merits | `mar` = min(6, cities won), `civ` = min(6, projects built + missions done / 3) |
| difficulty step | 3 |
| caravans under way | finish by the old rule (vans without `path`) |
| last attack | the war months in `engage.war` |

Then the existing "new system" card explains in three pictures: posts, cost panel, trade map.

**Later versions:** raise `G.growth.v`, fill only missing fields in `load`. Never delete a field in the same release that stops using it.

---

## 5. The month, in order

Hook into the phases of `js/strategy-ai.js`.

| When | What |
|---|---|
| End of the player's month | standing orders whose turn it is run **last**, after the player's own actions (§6.18) |
| `snapshot` | crates, glut ×`N.trade.glut[1]`, cravings and lairs count down; new cravings, great cravings, lairs, rumours, wishes |
| `income` (order before today's income) | output of posts and buildings, taxes, upkeep, pay, food, knowledge, building work, crafting, transports arrive |
| after `income` | caravans move, sell, return; trading houses; milestones |
| computer rulers | `SG.GrowthAI.month(f)` before `planFaction` |
| after wars | trial tests, envy, joining cities, refuge, great undertakings |
| `news` | event cards, monthly report `SG.Orders.digest()` |

Each block works on all realms, then the next one. The month step for 70 realms and 220 cities may add at most **30 ms** on a slow laptop; caravans use the cached road table (§6.5).

---

## 6. Rules and formulas

`cl(x, a, b)` keeps x between a and b. `Y` is the realm's yield (§6.14).

### 6.1 Materials

Sixteen kinds in three tiers: raw (timber, ore, hides, rattan, horses, camels, elephants), half-made (iron bars, shafts, spear tips), equipment (spears, bows, crossbows, armour, rattan armour, horse armour). One unit of equipment serves 100 men. They lie **in cities**.

<!--T:materials-->
| Id | Name | English | Unit | From | Smithy work | Smithy Lv | Buy / sell, g |
|---|---|---|---|---|---|---|---|
| `wood` | 木材 | Timber | 车 / cartloads | 7 × mark | – | – | 2.4 / 1.2 |
| `ore` | 矿石 | Ore | 筐 / baskets | 4 × mark | – | – | 4.8 / 2.4 |
| `hide` | 皮革 | Hides | 捆 / bundles | 6 × mark | – | – | 6 / 3 |
| `rattan` | 藤料 | Rattan | 捆 / bundles | 5 × mark | – | – | 5 / 2.5 |
| `horse` | 战马 | War horses | 群（百匹） / herds of 100 | 3 × mark | – | – | 45 / 22.5 |
| `camel` | 骆驼 | Camels | 群（百头） / herds of 100 | 2 × mark | – | – | 40 / 20 |
| `elephant` | 战象 | Elephants | 队（十头） / teams of 10 | 1 × mark | – | – | 170 / 85 |
| `bar` | 铁锭 | Iron bars | 箱 / crates | 2 ore + 1 wood → 1 | 0 | 1 | 13.8 / 6.9 |
| `shaft` | 木杆 | Shafts | 束 / bundles | 1 wood → 2 | 0 | 1 | 1.4 / 0.7 |
| `tip` | 枪头 | Spear tips | 匣 / boxes | 1 bar → 2 | 0 | 1 | 6.9 / 3.5 |
| `spear` | 长枪 | Spears | 套（百人） / sets for 100 | 1 shaft + 1 tip → 1 | 1 | 1 | 10.3 / 5.2 |
| `bow` | 弓箭 | Bows and arrows | 套（百人） / sets for 100 | 1 wood + 1 shaft + 1 hide → 1 | 1 | 1 | 13 / 6.5 |
| `xbow` | 弩机 | Crossbows | 套（百人） / sets for 100 | 1 wood + 1 bar + 1 shaft → 1 | 2 | 2 | 21.9 / 10.9 |
| `armour` | 铠甲 | Armour | 套（百人） / sets for 100 | 2 bar + 1 hide → 1 | 3 | 2 | 40.5 / 20.3 |
| `rarmour` | 藤甲 | Rattan armour | 套（百人） / sets for 100 | 2 rattan → 1 | 2 | 1 | 15.5 / 7.8 |
| `harness` | 马铠 | Horse armour | 套（百人） / sets for 100 | 2 bar + 1 hide → 1 | 3 | 3 | 40.5 / 20.3 |
<!--/T-->

- **Output a month** = marks × per mark × (1 + `N.build.camp`×(camp Lv−1)×fit(forge)) for timber and ore; hides, rattan and animals without the camp factor. Marks per city in `cities.json` (timber, ore) and `materials.json` → `marks`.
- **Room:** 100 + 100 per market level for each kind; more is sold at the *sell* price at the end of the month, with a line in the report.
- **Market:** a city sells at most 40 + 40×(market Lv−1) units a month over all kinds, animals counting 5. Not in the simulation; adjust in playtests.
- **Transport** between own cities linked by own or open roads: 1 month, free, any amount; it can be lost to a lair on the way (risk as in trade).
- **Treasures 宝材** belong to the realm. From: searching (2 % + Int/3000 a month in post), great lairs, true rumours, events, buying (700 g).

### 6.2 Officers

**Posts** work every month without a click.

| Post | Best at | Every month |
|---|---|---|
| Governor 太守 (one per city) | Pol | raises land, industry or town by (2.2 + Pol/22)×Y for 15 g (which one: the city's focus, else what brings most); taxes + `N.tax.govPol`×Pol/100, without a governor `N.tax.noGov` |
| Engineer 工官 (realm) | Pol | 8 + Pol/9 building work, shared over the building sites of cities he can reach, nearest first |
| Merchant 商官 | Int + Pol | leads one caravan; sale ×(1 + (Int+Pol−120)/600) |
| Scholar 学士 (needs an academy Lv 2) | Int | Int/13 knowledge, Int/60 culture |
| Envoy 使者 | Pol | relation to one chosen ruler +(3.5 + Pol/22)×…, §6.12 |
| Searcher 访贤 | Int | 15 g; finds an officer with 3 % + Int/1500, a treasure with 2 % + Int/3000 |
| General 将军 (or none) | War | leads full troops; may do one loose job a month |

- Reassigning takes effect next month. *Assign for me* fills by talent: governors for the richest cities first, then one engineer per four cities, then merchants up to the number of caravans, scholars up to the sum of academy levels, one envoy, the rest searchers; 26 % of officers stay generals (36 % balanced, 45 % conquering).
- Officers in a civil post lead only `N.army.civil` of their men, and only `N.army.banners` officers (8 + 0.14 per city) may lead troops at all.
- **Civil level:** shared `level`. Civil skill ×(1 + `N.officer.level` × min(9, ⌊level/2⌋)). Civil choices at levels 2, 6, 10, 14, 18 (§15 step 12).
- **Experience** through `Progress.gain(gen, n, 'civil')`: governor 1, scholar 1, searcher 1 a month; merchant 2 + 2 per month travelled; plus 6 for a great craving, 6 for a treaty, 8 for an insight, 4 for a wish. A month's routine stays below today's cap for routine experience (`routineExp`).

**Loose jobs** take one free officer for this month (`gen.moved`). A posted officer can do one too; his post yields nothing that month, and the button says so.

| Job | Cost | Job | Cost |
|---|---|---|---|
| Push a value (as today) | 60 g, 10 timber | Gift | 70 / 220 / 600 g |
| Drill a city | 40 g, 100 food | Talks (truce, pact, alliance, marriage) | 100 g and a gift |
| Search once | 15 g | Persuade, sow discord | 100 g |
| Hire someone found | 60 g | Hunt a lair | 1.5 % of the men, 1 month |
| Reward (no officer needed) | 100 g | Settle an empty city | 400 g, 80 timber, 1,500 food |
| Festival | 300 g, 500 food | March and attack | one month of food ×2, 12 g per 1,000 men |

No officer needed: building, crafting, buying, selling, moving goods, choosing techniques, titles, reassigning. **Recruiting and converting** take the month of the general whose troops grow. *Refill all* in a city is one action for all its generals.

### 6.3 Cities

**Stars** `apt` per calling 0–3 from `cities.json`. `fit = N.fit.stars[stars] × (building belongs to the calling ? N.fit.calling × (1 + N.fit.line × lines) : 1)`.

| Calling | Main (to Lv 5) | Second (to Lv 4) | Fed by | Special |
|---|---|---|---|---|
| Granary 粮仓 | farm | temple | Forge, Stronghold | – |
| Emporium 商都 | market | port | Granary, Harbour | +1 caravan, +6 crates a load |
| Seat of learning 学府 | academy | temple | Granary, Emporium | – |
| Forge 百工 | smithy | camp | Harbour, Learning | – |
| Stronghold 雄关 | walls | smithy | Forge, Granary | tolls `N.build.pass` per wall level |
| Harbour 海港 (needs water) | port | market | Emporium, Forge | +6 crates a load |

- **Choosing** is possible once the main building has Lv 3. **Changing** costs 18 months without a calling and 2 levels of the main building. One tap shows the effect first (`tryCall`), a second one confirms.
- **Supply lines 供应线:** a city directly linked by road, own or of a treaty partner, whose calling is in *fed by*, gives one line; at most 2 count. Lines break when the city or treaty is lost.
- **Building levels** all start at 1. Highest level: houses 5, main 5, second 4, others 3. Without a calling everything stops at 3.
- **Room** = 3 + 2×(houses Lv−1) + 2 if land + industry + town > 2100. Every level above 1 uses one; houses use none.
- **Cost** `N.build.cost2…5` × (1 − 0.04×(smithy Lv−1) − techniques) × (houses 1.3). **Work** `N.build.work[to−1]`; work a month = engineers' share + (governor ? 4 + Pol/20 : 2). One site per city, at most three waiting; cost is paid when the site begins.
- **Upkeep** 4 g a month per level above 1, houses free. **Pulling down** one level: a month, 40 % of timber and ore back.

| Building | Every level above 1 gives (× fit of its group) |
|---|---|
| Farm 农田 (granary) | harvest +17 % |
| Market 市场 (emporium) | taxes +13 %, 0.9 crates, +12 store, +6 load; caravan +1 at Lv 3 |
| Academy 书院 (learning) | 2.6 knowledge, 5 g from students |
| Temple 庙宇 (learning) | 1.6 culture, order target +2.5, 0.2 prestige |
| Smithy 铁匠铺 (forge) | 6 equipment work, building −4 % (level 1 gives 1.5 work) |
| Camps 林场矿山 (forge) | timber and ore +55 % |
| Walls 城墙 (stronghold) | defence +13 % × (0.5 + fit/2) |
| Port 港口 (harbour) | 9 g; from Lv 2 ships, +5 load, +1 caravan |
| Houses 民居 | 2 room, taxes +3 %, 500 militia (Lv 1 gives 500 too), chance of new officers |

**Local gift 特色:** one per city (`gift.fx`, `gift.v`): `crates` +v crates a month · `price` +v on what this city sells · `smith` +v smithy work (share) · `horse` +v horses a year · `scholar` +v knowledge × 2 a month · `order` +v order target · `harvest`, `draft`, `defence`, `wood`, `ore`, `ship` +v share · `crave` this city craves twice as often · `treasure` one treasure every 5 years to its holder · `culture` ×v · `caravan` +v caravans · `relief` disasters ×v · `toll` +v g a month · `water` may raise a port · `info` cravings seen v roads away · `arm:cav` cavalry equipment 25 % cheaper. The simulation does not use them.

**Order** moves 6 % a month toward 64 + 2.5×(temple Lv−1) + 1.3×state techniques + (ruler's virtue−55)/8 − 0.8 per city beyond six − 8 for two years after conquest.

### 6.4 Money and food

```
tax(city)  = (0.075·industry + 0.03·town)
           × max(0.2, 1 + 0.13·(market−1)·fit(emporium) + 0.03·(houses−1) + governor + 0.025·trade techs + (order−60)/500 − over)
           × Y                                    over = cl((cities−6)·0.03 − 0.012·state techs, 0, 0.42)
income     = Σ tax + port + students + pass + trade pacts·8 + houses·7·(1+perk) − 4·levels − 2·officers − pay
pay        = max(0, men − 9000 − 1500·cities)/1000 · 12
harvest    = July: 9·land·(1 + 0.17·(farm−1)·fit + 0.035·land techs)·(0.85…1.15)·Y        eats: men/40 a month
```

- `StrategyAI`/`Econ.cityGold` and `Econ.harvest` get these numbers through `SG.Balance` (GoldPerIndustry .075, GoldPerTown .03) and Mods; raise the cap of `cityGold` mods from +35 % to +250 % for this source only.
- **The treasury holds** Σ(2500 + 1500×market Lv) + the price of the road being saved for. What is above flows away as alms 赈施: 0.004 prestige and 0.0015 order (at most 1 a month per city) per gold. Warn one month before.
- **Food** above 18 months sells itself at 0.10 (a quarter a month); below 3 months the game buys if the reserve allows and tells you. Empty stores: 7 % of the men leave, order −3.
- Selling and buying food by hand uses the same prices as today.

### 6.5 Goods, roads, caravans

**Special good** per city (kind, value 1–4). Crates a month `2 + industry/300 + 0.9·(market−1)·fit(emporium)`, stored up to 24 + 12·(market−1). The **common good** in the table is worth 5 g a crate, always available, 10 crates a load at most: a filler for early caravans; not in the simulation.

**Price of one crate of a good from city o, sold in city c**

```
value[1–4] = 8, 11, 15, 20
price = value × (1 + 0.09·min(12, roads from o to c))
              × (c craves this kind ? multiplier : c makes the same kind ? 0.5 : 0.65)      ← ordinary markets pay little
              × (first caravan to a craving it had only heard of ? 1.4 : 1)
              × (1 − glut[c][kind]) × (1 + 0.025·trade techs + 0.022·craft techs) × (own trading house in c ? 1.1 : 1)
              × (1 + perk(trade)) × Y
sale of q crates = q × price × (1 − q·0.006/2);     afterwards glut += q·0.006 (at most 0.65; ×0.86 a month)
```

**Cravings 缺货.** Each city 3.5 % a month (never its own kind): ×1.9–3 for 5–12 months. **Great cravings 大热** 0.8 %: ×3.4–5 for 5–9 months, with a reason (a palace, a wedding, a plague, a campaign). While it lasts others sell too: 10 % a month that glut rises by 0.14. Each caravan that serves it shortens it by a month.

**Roads.** Month table by shortest path: 0.3 of a month per road, rounded up for the whole trip (three roads = one month); river (map units)/100; sea 0.3 + units/115; water needs port Lv 2 at the start city; legs in `water.json`. A city lets you through if it is yours or empty, or you have a trade pact, treaty or safe passage, or relations are above −12. Toll 5 % per foreign city without a pact. Longest trip 5 months each way. Cache per realm and start city; clear when an owner, pact, port or lair changes.

**Winter:** river and road +25 % time in the north from December to February, no open sea north of the Yangtze mouth; monsoon: India-bound ships leave May–August with −30 % time. Not in the simulation.

**A trip.**

```
load   = 15 + 6·(market−1) + (port ≥ 2 ? 5·(port−1)) + (Emporium or Harbour ? 6)
risk   = cl(2·(0.012·roads + 0.09·lairs on the way)·(1 − 0.05·trade techs), 0, 0.6)      an accident costs 60 % of the load
escort = 45 g → risk × 0.45
out    : sells on arrival (money reaches the treasury then), relation +1.5, +3 if a craving was served
back   : buys 75 % of the load of the target's special good at 1.04 × value, sells it at home by the same formula
wages 30 g, own goods beyond the store bought at 1.04 × value
```

- **What can be loaded:** the special good of the start city; those of own cities within 3 roads with at least 12 crates; foreign goods from the warehouse.
- **Warehouse:** a returning load can be kept instead of sold (30 + 24 per market level of the realm). The panel asks once per return, or a standing order decides.
- **Caravans per city:** 1, +1 from market 3, +1 from port 2, +1 Emporium, each needs a merchant.
- **Trading house 商号** 300 g + 60 timber, relations ≥ 10, at most 3 realms per city, 14 per realm: 7 g a month (counts as profit), +10 % price there, all cravings of that city seen. Closed when relations fall below −35 or the city changes to an enemy.
- **Trade pact** needs relations 10: 8 g a month each, no tolls, roads open even at war with a third party, prices of all its cities seen.
- **Lairs 匪寨** appear with 10 % a month per 38 cities and leave after 24 months; hunting needs 4,000 men within one road: +6 prestige, 80 g, a judgement star, the owner +8. Lairs on water legs are pirates; same numbers.
- `Engage.caravanTargets/sendCaravan/caravanLimit/caravanReturn/caravanPass` keep their names and call `SG.Trade`; achievements and counters stay.

### 6.6 The trade adviser

`advise(f)` for all start cities with a free caravan or goods, every load, every target within reach:

1. Compute the trip with **visible** prices only: own cities, cities with your house, partners' cities, cities within 3 roads. Elsewhere it uses the plain price and shows "price unknown". A craving counts only if it will still last on arrival.
2. Drop trips below 25 g. Rank by `net / (2 × months)`.
3. *Best now*: the best three with different targets, at most two from the same city. ★ on the first.
4. *Worth opening*: the same calculation as if all roads were open; the best two that beat the open way to the same target by at least 25 %.

A trip is shown with: profit **range** (middle −16 % −risk … +14 %), months there and back, gold a month, risk as 1–3 dots, the reason (craving and why), and its path leg by leg.

**What the adviser does not know, on purpose:** rumours (it lists them beside the routes without counting them), who else is on the way to the same market, whether waiting with the goods would pay, a ruler's wish that the load would fulfil, how the glut of your own caravans adds up (it shows "1 on the way" on the card, but the price is today's), how trips fit your road to victory. A thoughtful player wins there. **Say so once** in the help line: "The adviser counts today's prices. It does not know tomorrow."

**Opening a closed leg** `open(f, path)` returns these ways, cheapest first, each with price and time:

| Closed because | Ways |
|---|---|
| port too small | raise it (bill, months); go by road |
| a ruler shuts the road | go around (months, new profit); ask a friend with a favour (12 months' safe passage, needs relations ≥ 40 between the two); gift (new relation shown); trade pact (chance; disabled with the reason if relations are too low) |
| lair | escort; hunt it (which general, how many men); go around |
| at war with the owner | truce (chance, price); go around |
| no caravan or merchant | market Lv 3 / port Lv 2 / Emporium; assign a merchant (best one named) |

### 6.7 Rumours

- 3 a month per 38 cities; half of them about goods the player could bring. Five sources: boatman, tavern, wandering monk, pedlar, runaway soldier. Each source gets one of the five reliabilities `N.rumour.sources` at the start of a campaign, by the seed.
- True rumour (chance = reliability): points at a real craving the player cannot see, great ones first. It is told at most as long as the craving lasts. False: any unseen city, 30 % sounding great. 12 % are leads: treasure, officer or place of legend (existing `clues`).
- Life 4–7 months. **Checking** costs 40 g and a month: the answer is certain.
- **First at the door 捷足先登:** the first caravan that serves a craving the realm could not see when it left sells at ×1.4. A caravan that finds nothing ends the rumour. **Open point:** in the simulation players who ignore all rumours earn as much as those who use them (difference below the error of 2 %), and a premium of 2.2 instead of 1.4 did not change that. Cravings far away often end, or are served by somebody else, before the caravan arrives. Leads (treasure, officer, place of legend) are not simulated. Make rumours worth hearing with these first, in this order: raise the share of leads (`rumour.lead` 0.12 → 0.3); let a check also tell how long the need lasts; then measure (§15 step 6).
- **Shown:** source, city, kind, "×3.1" as told, and the source's record (dots: right / known). Never shown: true or false, the reliability number, any hint in tone, order or colour. The field `t` must not reach the screen object: `rumours(f)` returns copies without it (test this).
- A trip on an unchecked rumour is allowed; the panel shows two outcomes side by side: *if true* and *if not*.
- The record counts when a rumour was checked or a caravan arrived.

### 6.8 The shared cost solver

**Everything that costs something** is a `Bill` and goes through one panel: recruit, refill, convert, refine, craft equipment, forge gear, build, settle, festival, gifts, treaties, undertakings, milestones, trial purchases, houses, caravans.

```js
Bill = { kind, city, title, icon,
  need(q) → { material: n },  gold(q), food(q), treasure(q),  months(q), work(q),      // work = smithy work
  back(q) → { material: n },                                    // old equipment that comes back
  min, max, step, limits: [{ text, ok, way }],                  // e.g. smithy level, relations, unit not available here
  after(q) → [{ icon, from, to }],                              // the effect, shown as before → after
  run(plan) }                                                   // the action itself
Plan = { q, rows: [{ m, need, have, back, make, uses: {raw: n}, move: [{from, n}], buy, short }], gold, food, treasure, work, workFree, months,
  state: 'ok'|'just'|'wait'|'short'|'poor'|'blocked', touchesKeep: bool }
allow = { move: bool, buy: bool, keep: bool }                    // what the player has ticked; default all false
```

**Solving one material, in this order** (reference: `solve`, `most` in `wire/app.js`):

1. old equipment that comes back (`convert.back` 50 %, animals 90 %);
2. the city's own store, down to its least stock;
3. **made here** piece by piece: each piece takes its parts from the store and makes missing parts itself, down to timber and ore (bars → tips → spears), as long as smithy level and this month's smithy work allow;
4. `allow.move`: from own cities that are linked, nearest first, raw or finished → `months ≥ 1`;
5. `allow.buy`: the rest at the market price;
6. what remains is `short`.

Materials used by one row are gone for the next. Rows in the order of the recipe. The solver **never changes the state**: it works on a copy of the stores.

- `most(bill, allow)` = largest quantity with `state` ok, just or wait: binary search over steps (monotone, ≤ 14 solves). It is the default quantity of every panel with `allow = {}`; if that is 0, one step, so that the player sees what is missing.
- **State:** *blocked* a limit fails · *poor* gold missing · *short* material missing · *wait* complete with transport · *just* complete, but one more step is not · *ok*.
- **Ways** for short or poor plans, each with its price and one tap: bring it over (cities, months) · buy the rest (gold) · make it (if only the smithy is too small: raise it) · trade for it (nearest city that makes it, months; opens the trade screen with this goal) · wait N months (shown below 13; from own output; puts a reminder) · take the kept stock · do fewer (the amount possible now) · for gold: sell surplus, pause the site, wait N months.
- **Paying:** `pay` solves again. Same or cheaper → pay all at once, then `run`. Dearer or short → nothing is taken, the panel shows "Stock changed" with the new plan. With transport or making time, everything is taken now and the action ends when `months` are over.
- **Smithy work** a month = (1.5 + 6·(smithy Lv−1)·fit(forge))·Y per city. It is what limits an army first: invest there, buy, or wait.
- **Speed:** one solve below 0.3 ms with 30 own cities (sum the other cities once per opening, not per solve).

### 6.9 Troops

- **Recruit:** 5 g per 100 men + the unit's equipment + one training rule as today. Men come from today's population rules (`recruitMax`). Equipment per 100 men:

<!--T:units-->
| Unit | Equipment | Made from (raw) | Fine equipment, per set |
|---|---|---|---|
| `inf` 步兵 Infantry | 1 spears | 1 timber, 1 ore | 1 armour |
| `legion` 军团 Legion | 1 spears, 1 armour | 3 timber, 5 ore, 1 hides | 1 armour |
| `cav` 骑兵 Cavalry | 1 war horses, 1 spears, 1 hides | 1 war horses, 1 timber, 1 ore, 1 hides | 1 armour |
| `arc` 弓兵 Archers | 1 bows and arrows | 1.5 timber, 1 hides | 1 armour |
| `nu` 弩兵 Crossbows | 1 crossbows | 2.5 timber, 2 ore | 1 armour |
| `horsearc` 骑射 Horse archers | 1 war horses, 1 bows and arrows | 1 war horses, 1.5 timber, 1 hides | 1 horse armour |
| `cata` 重骑 Cataphracts | 1 war horses, 1 spears, 1 horse armour | 1 war horses, 3 timber, 5 ore, 1 hides | 1 armour |
| `camel` 驼骑 Camel riders | 1 camels, 1 spears | 1 camels, 1 timber, 1 ore | 1 armour |
| `xiang` 象兵 Elephants | 1 elephants, 1 spears | 1 elephants, 1 timber, 1 ore | 1 armour |
| `teng` 藤甲兵 Rattan guard | 1 rattan armour, 1 spears | 2 rattan, 1 timber, 1 ore | 1 rattan armour |
| `mengshi` 猛士 Warriors | 1 spears, 2 hides | 1 timber, 1 ore, 2 hides | 1 armour |
| `mogong` 貊弓手 Maek archers | 2 bows and arrows, 1 hides | 3 timber, 3 hides | 1 armour |
<!--/T-->

- **Convert:** new equipment, old one back at 50 % (animals 90 %), training −20 but not below 20, the general's month. Units available as `SG.Arms.available`.
- **Fine equipment 精装 (`general.eq`):** 3 sets of the unit's `fine` list per 100 men raise `eq` from 0 to 1. In battle **attack and defence ×(1 + 0.30·eq)**; new recruits dilute it.
- **Upkeep:** food as today; pay only above 9,000 + 1,500 per city. **Marching** costs 12 g per 1,000 men; without it no attack.
- **Garrisons held down:** 900 men per city beyond the third and 1,500 for two years in each conquered one cannot leave the realm's cities; the attack dialog shows them with a small lock. At most 70 % of the army.
- **Long supply:** attack −3 % per city beyond the sixth, at most −25 %.
- Computer rulers use the same bills with `allow = {move, buy}`.

**Given to the battle side** (nothing else is needed): unit type `general.arm` as today, men, training, `general.eq`, gear items, and `extraTroops` = allied or hired bodies (`{ men, arm, quality, owner }`). Until the new battle exists they count in `Conquest.autoResolve` as additional defenders.

### 6.10 Making gear

Grades from `materials.json` → `gear`: Uncommon needs smithy 2, 120 g, parts ×3, 1 month · Rare 3, 350 g, ×8, 2 months · Epic 4, 900 g, ×20, one treasure, 4 months · Legendary 5, 3,000 g, ×40, three treasures, 8 months. Parts per slot (weapon: bar + shaft; armour: 2 bars + hide; mount: horse + hide …). The player **picks one of three traits** drawn when the panel opens (kept until made); the rest of the stats as `js/items.js` rolls them. Named legendary items stay unique and are never made, only found. One piece per smithy at a time. The slot `treasure` is shown as **Relic 秘宝**; the inner name stays.

### 6.11 Techniques 百家之学

62 techniques: five schools of ten and twelve regional ones (`techniques.json`; `needs` = must be known first; `region` = needs a city or treaty partner there).

- **Knowledge a month:** 1.5 + 1.5 per treaty partner (≤ 4) + 2.6·(academy−1)·fit per city + Int/13 per scholar, all ×(Y + perk(learn)). Patronage buys 1 knowledge for 9 g, at most 6 a month per scholar.
- **Cost** (55 + 15·known)·(1 + 0.08·max(0, cities−3)); one third less if two treaty partners know it.
- **When paid for:** three cards are drawn (weight 1/(1 + 0.1·known in that school)) + the card kept last time. Take one, keep one, the rest cannot come back for 24 months. **Set the question 命题:** +25 % knowledge, all three from one school.
- **Insight 融会:** the 18 pairs in `insights`. Knowing both gives a new rule, counts as 1.6 more techniques in both schools, +25 culture, 2 judgement stars. The card shows a half circle that closes when you own the partner.

<!--T:insights-->
| Insight | Of | Rule |
|---|---|---|
| 济民 People first | Fair-price granary + Relief houses | Disasters never lower order |
| 军屯之制 Army farms | Soldier farms + Supply train | Troops never starve |
| 水利 Water works | Chain pump + Water bellows | River cities: farms and smithy half a star more |
| 蚕坊 Silk houses | Mulberry groves + New silk loom | Double crates of cloth |
| 海上瓷路 Porcelain by sea | Celadon kilns + Star sailing | Wares sold overseas +20 % |
| 货殖流通 Free flow of goods | Contracts + Warehouses | No glut on the first stop |
| 钱法 Sound money | Coinage + Salt and iron office | Taxes +10 % |
| 车同轨 Same tracks | Weights and measures + Relay inns | Goods arrive between your cities within the month |
| 四夷馆 Hall of tongues | Interpreters + Envoy corps | You see every ruler's wish |
| 士人之国 A realm of scholars | Provincial schools + Recommendation of talent | Once a year draw four cards |
| 文质彬彬 Form and substance | Rites and music + Lacquer lines | Culture +20 % |
| 令典 The complete code | New law code + Paper registers | Ruling costs halved |
| 弩阵 Wall of bolts | Repeating crossbow + Crossbow corps | Crossbows defend 15 % better |
| 铁骑 Iron cavalry | Paired stirrups + Horse breeding | Cavalry needs no harness |
| 攻守之器 Engines of war | Siege engines + Great builders | Walls are built twice as fast |
| 严军 Strict army | Eight formations + Armour shops | Losses 15 % lower |
| 江海之利 Lords of the water | Tower ships + River fleet | No risk on the water |
| 烽驿相望 Beacons and inns | Beacon chains + Escort companies | Escorts clear one bandit lair a year |
<!--/T-->

- Every technique **changes a rule** (`rule`) and adds a small number (`fx`). In the simulation each is worth `N.learn.school` of its school; in the game use `fx` and `rule`. Implement `fx` keys as Mods (list in the table) and `rule` as named flags `SG.Growth.knows(f, id)` read at one place each.

| `fx` key | Meaning | `fx` key | Meaning |
|---|---|---|---|
| harvest, tax, price, know, cult, quality, cav, siege, wall | share added | draft, cost, pay, risk, disaster | share added (negative = less) |
| craft | building cost less | sets, crates | smithy work share; crates a month |
| ore, horses, carry, store, room, stops | amount or share of output, load, store, room, cities a caravan may call at | order, rel, prestige | order target; share of relations won; a month |
| ships, speed | share of ship load, travel time | info, warn | roads seen; months of warning |
| water, drought, plague, growth, houses, exp, search | rivers feed farms; share of loss; share; town growth; house cost; civil experience; find chance | | |

- **Stealing** a technique: spy job 100 g, once a year, 25 % + Int/400, failure −12 relations. **Sharing** through a scholars' pact (relations 30).

### 6.12 Diplomacy

- **Relations** −100…100, ×0.975 a month toward 0. Envoy in post: `(3.5 + Pol/22) × gift (1, 1.5, 2) × (1 + 0.05·state techs) × (1 − rel/130) × (0.7 + virtue/200) × Y`, gift 70/220/600 g every fourth month if allowed in the standing order.
- **Wish 所求:** 12 % a month that a ruler without one gets one; lasts 8–14 months; content by nature (horses, a kind of goods, a named treasure, grain before winter, peace with a neighbour, a doctor). Fulfilled by caravan, stock or deed: +15 relations, **one favour**, 6 prestige, a judgement star (0.8).
- **Favour 人情** (belongs to one ruler). Uses: help when attacked (helpers +50 %) · safe passage through a third realm for 12 months · speak for you (+12 relations with a third ruler) · a vote · peace between two others (+20 prestige) · one step of a trial test · an embargo on a rival for 6 months.
- **Treaties:** truce/tribute (12 months; 60 g + 10 % of a year's income, +40 % each time) · trade pact (10) · scholars' pact (30; +1.5 knowledge each) · alliance (45, 24 months) · marriage (60) · league 会盟 (60 + prestige 220, needs a treaty; up to 4 members).
- **Agreement** by a computer ruler: relation, common enemy, its nature, who is stronger; the panel shows the chance as five dots and the two strongest reasons.
- **Help when attacked:** partners with relation > 45 within 4 roads send 10 % of their army, league members 16 %, at most 2 (4 in a league), together at most 60 % of your own force. **Hired men:** 12 g per 100, up to 7,000 + 1,200 per trading house, for one campaign.
- **Votes** = cities of you and your league / all owned cities + min(0.12, prestige/20000) + min(0.12, 0.01·favours earned).

### 6.13 Just cause 名分

An attack is **just** if the target attacked you within 24 months, or attacked your treaty partner within 12, or its ruler's virtue is below 35, or the city's order is below 48. The attack dialog shows one line and an icon, before confirming.

- Unjust: −12 relations with every ruler (−6 for a conquering computer ruler), −6 prestige, `lastBad` = now, which blocks the peaceful roads for 24 months. Breaking a treaty: −40 prestige and −12 more.
- Just and won: +12 prestige, 1.5 judgement stars (martial). Any city won: +6 prestige.
- Rulers respected and quiet for 24 months are harder to attack for the computer (needs up to 48 % more strength).

### 6.14 Good judgement 明断 and Two Hands 文武相济

**Stars** are given for **decisions that fit the situation**, never for repeating work:

| What | Stars | Merit | What | Stars | Merit |
|---|---|---|---|---|---|
| craving served | 0.35 | peace | attack beaten off | 1.5 | war |
| great craving served | 1.5 | peace | just war won | 1.5 | war |
| building Lv 3+ at 2–3 stars | 0.6 | peace | other city won | 0.4 | war |
| calling at 2 / 3 stars | 1 / 2 | peace | lair cleared | 0.8 | war |
| supply line completed (first time) | 1 | peace | trial test passed | 0.5 | war for siege and roads, else peace |
| insight | 2 | peace | wish fulfilled | 0.8 | peace |

Seven stars = **one boon**, six at most in a campaign. The player picks one of three. In the simulation a boon is a lasting +5 % of all yield if it fits, +2 % if not. In the game offer always one lasting (+5 % on what the realm's best road lives from), one at once (treasury, knowledge, a favour, a treasure, worth about 6 months) and one person (a gifted officer); show what each means now.

**Two Hands.** `civ` and `mar` collect the same points by side. `steps = min(N.hands.max[best peaceful milestone], ⌊min(civ, mar)/4⌋)`; each step +7 % of all yield.

**Yield** `Y = 1 + boons + 0.012·min(8, undertakings) + 0.07·steps`. It multiplies: taxes, harvest, governor's work, sale prices, knowledge, culture, smithy work, envoys' gains. Nothing else, and it is never compounded.

`perk(road) = milestones on it × (0.05 + (no other road at milestone 2 or more ? 0.04 : 0))`: for one-road players. Trade: prices, house income · learning: knowledge, culture · kingly: relations won · arms: attack.

### 6.15 Great undertakings 伟业

1,500 g ×1.3 each time, 180 timber, 110 ore, 8 months, one at a time: +90 culture, +45 prestige, +5 order, +1.2 % yield (for the first eight), a painted building in the city, a line in the chronicle. The 13 projects of `js/engage.js` stay and count here too when finished (at half gain).

### 6.16 Roads to victory

**Milestones.** Reaching one is announced; the player **celebrates** it for 0 / 2,500 / 7,000 g (× expectation) and gets its perk and 25·stage prestige. `expect` = `N.road.expect[step−1]`: what the world expects from an easy or hard start.

| | 1 | 2 | 3 | Proclaim | Months |
|---|---|---|---|---|---|
| **Conquest 一统** | 16 % of the known world's cities | 40 % | **66.7 % = victory** | – | – |
| **Merchant Realm 富甲天下** | profit 3,000·e, 2 houses, 2 regions | 22,000·e, 5, 4 | 125,000·e, 8, 6 | 6,000 g, 4 treasures | 12 |
| **Golden Age 文治之世** | 7 techniques, 1 insight, culture 200·e, academy 2 | 13, 2, 550·e, 3 | 19, 4, 900·e, 4 | 4,000 g, 800 timber, 500 ore | 15 |
| **Kingly Way 王道** | 2 treaties, 1·e favours | 4, 4·e, 33 % votes, order 68, prestige 400·e | 5, 7·e, 55 %, 72, 850·e | 4,000 g | 12 |
| **Restoration 中兴** | – | – | 27 %·min(1, e) of the known world follows you (own cities + half of partners'), 8·e merits of war, 14·e of peace, one peaceful road at milestone 2 | 6,000 g | 12 |

- *Known world:* the China maps: all cities. World map: the 48 cities nearest to your first capital by roads, fixed at the start and tinted on the map. Regions needed: at most those that exist there minus one. Treaties needed: at most 70 % of the living rulers.
- **To proclaim:** no unjust attack for 24 months, no attack at all for 6; pay the stake. Others not in your league −8 relations.
- 天命 and 万国来朝 stay and get the same Year of Trial (12 months); 天命 uses the kingly test set.

**Year of Trial 天下大考.** Four of seven tests, drawn by the seed when you proclaim, at even distances, each announced 3 months ahead with `need = 1.22 + 0.5·random`. `ready` + help ≥ need passes.

| Test | Readiness (`ready`) |
|---|---|
| siege 兵临城下 | 0.3 + 0.7·min(1.8, defence of the capital / strongest hostile neighbour's strike, at least 6,000) |
| roads 商路尽断 | 0.4 + 0.6·men·quality/(6000 + 3500·cities) + 0.03·trade techs |
| embargo 诸侯绝市 | 0.35 + 0.15·treaties + 0.02·houses |
| bribe 重金挖人 | 0.25 + 0.55·order/72 + 0.2·virtue/60 |
| famine 大旱 | 0.3 + 0.7·min(1.5, months of food/11) |
| spy 奸细 | 0.35 + 0.4·order/72 + 0.12·(mean wall Lv−1) + 0.02·state techs |
| bid 借名争位 | 0.3 + 0.7·min(1.6, gold/7 months of income) |

- **Help:** a fitting officer prepares for three months: up to +0.35 (War for siege and roads; Pol for bribe, famine, embargo; Int for spy, bid; full at skill 90) · once per test: a favour +0.2, gold (2.5 months of income) +0.15, a treasure +0.2.
- **Failed:** 3 months longer, 10 % of the gold; **two failures end the trial**, wait 18 months. Passed: judgement 0.5.
- **To be kept meanwhile:** trade 6 houses; learning an academy Lv 4; kingly 2 treaties and a league member; Restoration 80 % of the share. Each failing month adds 2 months; more than six end it.
- **Siege and roads tests are real:** an army appears or lairs block your three best routes; the battle side may let the player fight. Until then: the formula.
- **Victory:** as today's peaceful victories, with *play on*. Conquest at two thirds asks the rest to submit.

**Rivals** may proclaim from month 90, 3.5 % a month when ready (Easy 2 %, Hard 6 %), their trial ×1.5 as long (Easy ×2, Hard ×1). When one succeeds, that road is closed (`shut`), the campaign goes on; whoever walked it is offered the nearest other road, keeping everything. **Hinder** once a season: 300 g or a favour, 55 %, costs them 3 months.

### 6.17 Dangers, fair starts, losing

- **Envy:** monthly chance of a raid `(0.012 + 0.045·cl(income per city/average − 1, 0, 2.5)·(1.25 − 0.75·guard)) × start.envy`, `guard = cl(men·quality/cities/6500 + 0.12·(mean wall−1), 0, 1.2)`. A raid takes cl(20 % − 10 %·guard, 4 %, 20 %) of the gold, half a store, 4 order. An eye icon by the gold shows it in three states.
- **Mishaps** 2.8 % a month: 45 % good, 55 % bad (order −8, town −6 %, food −10 %, less with land techniques and temples). Always announced by an event card first, with an answer that costs something.
- **A city asks to join 归附:** see `N.road.join`; the panel names what it costs with its old ruler (−18).
- **Help by step** (for the player's ruler): months without attack 3/8/14/22/30; envy ×1.5…0.65; attackers want ×0.85…1.35 strength; steps 4 and 5 start with a patron (nearest friendly stronger ruler: relation +40, truce, 300/600 g). The choice Easy/Normal/Hard multiplies: grace ×1.5/1/0.6, envy ×0.6/1/1.4.
- **Open point:** single rulers of the same step still differ widely (`results.json` → `rulers`; Baquates 4 % of 50 careful campaigns). After step 14 correct the stored `step` of single rulers by a small table in `rulers.json` if the real game shows the same.
- **Attack warnings** 3/2/1 months ahead (Easy/Normal/Hard) as an agenda slip with both strengths.
- **Refuge 流亡:** the last city falls and a ruler with ≥ 2 cities has relations ≥ 40 → he gives an empty or his smallest city. Keep techniques, treaties, 70 % of the officers, ≤ 7,000 men, 40 % of the gold. Twice in a campaign; the second time says so. Hook: `GameState.checkFactionDeath` before the faction dies, `gameOver` in the strategy screen.

### 6.18 Standing orders 常令

| Order | Does each month | Fixed limits |
|---|---|---|
| Keep in store | makes, brings, buys *m* up to *n* | at most *g* gold a month |
| Refill troops | recruits for a general or city | unit's bill, `allow.move` |
| Keep trading | sends a free caravan of a city by the ★ of the adviser | profit now ≥ *n*; escort as chosen |
| Fixed route | sends the caravan A → B again when it is home; waits while the price recovers. Earns far less than choosing | profit now ≥ *n* |
| Regular transport | moves what is above *n* from A to B | – |
| Study list | takes the first listed technique that comes up, else the ★ | – |
| Keep relations up | gifts to a ruler while below *n* | gold a month |
| Repair walls, continue building list | up to three sites | gold reserve |

- **Made from the cost panel:** *Repeat every month* turns the current choice into an order with sensible stops. No separate form.
- **Stop conditions** (icons, one tap to change): gold below the reserve, food below *n* months, profit below *n*, road closed, lair on the road, war nearby, material below *n*, amount reached. A stopped order **tells why once** and waits; it starts again by itself when the reason is gone, unless the player ended it.
- **Reserve** for the whole realm: gold (default 300 + 5 per officer), food (6 months). Orders never touch it. The player's own actions may, with an amber note.
- **Orders are weaker than attention on purpose:** they run after the player's actions, trade by the ★ only (today's visible prices, visible cravings included), never act on rumours, wishes or tests, never hold goods back, never earn judgement stars, and a repeated route sinks the price by itself (glut).
- At most 12 orders + 2 per city. Order of work: as listed, drag to change.

**Monthly report `digest()`** → `{ need: [≤3], went: [grouped lines], stopped: [], rest: n }`

- **For you to decide** (at most three; the rest waits in the agenda): an attack coming, a trial test, a great craving you can serve in time, a wish you can fulfil now, a city that asks to join, an officer who wants to leave, a stopped order that matters. Score = value at stake × urgency; war first.
- **Went as usual:** one line of icons with counts, opens to the list. Never a pop-up.
- Setting *Only what matters / Everything*. A month with nothing to decide shows one quiet line and *End month*.

---

## 7. All numbers

Tuned in the simulation. Change them in `data/build-balance.js` only, then run `build-js.js`. Keys marked "in the sim" are not needed in the game.

<!--T:balance-->
**Taxes and harvest** (`tax`)

| Key | Default | Meaning |
|---|---|---|
| `tax.industry` | 0.075 | gold a month per point of industry (today 0.12) |
| `tax.town` | 0.03 | gold a month per point of town (today 0.05) |
| `tax.land` | 9 | food in July per point of land (as today) |
| `tax.govPol` | 0.22 | governor with Pol 100 adds this share to taxes |
| `tax.noGov` | -0.15 | a city without a governor |
| `tax.order` | 500 | taxes +1/500 per point of order above 60 |
| `tax.rule` | [6, 0.03, 0.42] | ruling costs: from the 7th city on, share of all taxes lost per city, at most |
| `tax.salary` | 2 | gold a month per officer (as today) |
| `tax.foodSell` | 0.10 | gold for one food sold, by itself, when the stores are full |
| `tax.foodBuy` | 0.14 | gold for one food bought |
| `tax.chest` | [2500, 1500] | gold a city can keep: base, per market level; what is above flows away as alms |
| `tax.alms` | [0.004, 0.0015] | prestige and order one gold of alms gives |

**How well a city suits a trade (stars from data/cities.json)** (`fit`)

| Key | Default | Meaning |
|---|---|---|
| `fit.stars` | [0.6, 0.9, 1.25, 1.6] | output of a building at 0, 1, 2, 3 stars |
| `fit.calling` | 1.5 | output of the calling's own building group |
| `fit.line` | 0.25 | per supply line that feeds the calling |
| `fit.lineMax` | 2 | supply lines that count per city |
| `fit.change` | 18 | months without a calling after giving one up; its main building loses 2 levels |

**Buildings (levels 1–5)** (`build`)

| Key | Default | Meaning |
|---|---|---|
| `build.cost2` | [240, 60, 20] | gold, wood, ore for level 2 |
| `build.cost3` | [700, 150, 70] | level 3 |
| `build.cost4` | [1600, 320, 170] | level 4 |
| `build.cost5` | [3500, 600, 380] | level 5 |
| `build.work` | [0, 0, 40, 80, 140, 220] | engineer work per level |
| `build.workRate` | [8, 9] | an engineer does 8 + Pol/9 work a month |
| `build.room` | [3, 2, 2] | levels a city can hold: base, per level of houses, when fully grown |
| `build.cap` | [3, 4, 5] | highest level: other buildings, kin of the calling, main building of the calling (houses 5) |
| `build.houseDear` | 1.3 | houses cost more |
| `build.keep` | 4 | gold a month to keep each building level above 1 (houses free) |
| `build.raze` | 0.4 | wood and ore that come back when a level is taken down (one month, frees its room) |
| `build.farm` | 0.17 | harvest per level × fit |
| `build.market` | 0.13 | taxes per level × fit |
| `build.crates` | [2, 300, 0.9] | crates a month: base, industry/300, per market level × fit |
| `build.house` | 0.03 | taxes per level of houses |
| `build.militia` | 500 | men per level of houses who fight only at home |
| `build.acad` | 2.6 | knowledge a month per level × fit |
| `build.students` | 5 | gold a month per academy level × fit |
| `build.temple` | 1.6 | culture a month per level × fit |
| `build.templeOrder` | 2.5 | order per level |
| `build.smithBase` | 1.5 | equipment sets a month of a level-1 smithy |
| `build.smith` | 6 | more per further level × fit |
| `build.smithCost` | 0.04 | building cost per level |
| `build.camp` | 0.55 | wood and ore per level × fit |
| `build.wood` | 7 | wood a month per mark |
| `build.ore` | 4 | ore a month per mark |
| `build.wall` | 0.13 | defence per level × (0.5 + fit/2) |
| `build.port` | 9 | gold a month per level × fit |
| `build.pass` | 11 | gold a month per wall level × fit in a Stronghold: tolls of the pass |

**Officers** (`officer`)

| Key | Default | Meaning |
|---|---|---|
| `officer.grow` | [2.2, 22, 15] | governor raises a value by 2.2 + Pol/22 a month for 15 gold |
| `officer.level` | 0.02 | civil ability per level |
| `officer.know` | 13 | knowledge a month of a scholar in post: Int/13 |
| `officer.envoy` | [3.5, 22] | relation a month: 3.5 + Pol/22 |
| `officer.search` | [15, 0.03, 1500] | cost, base chance, Int divisor for finding an officer |
| `officer.room` | [5, 2.6] | officers a realm can keep: base, per city |

**Goods, prices, caravans** (`trade`)

| Key | Default | Meaning |
|---|---|---|
| `trade.value` | [0, 8, 11, 15, 20] | gold per crate at home by value 1–4 |
| `trade.distance` | [0.09, 12] | price per road from home, roads that count |
| `trade.plain` | 0.65 | price where nobody is short of the good: you barely earn |
| `trade.crave` | [1.9, 3] | price multiplier of a craving |
| `trade.craveLen` | [5, 13] | months it lasts |
| `trade.craveP` | 0.035 | chance a month per city |
| `trade.great` | [3.4, 5, 5, 9, 0.008] | great craving: multiplier from, to, months from, to, chance a month per city |
| `trade.glut` | [0.006, 0.86, 0.65] | price lost per crate sold, what remains of it a month later, most |
| `trade.home` | 0.5 | price of a good in a city that makes the same kind |
| `trade.load` | [15, 6, 5, 6] | crates: base, per market level, per port level by water, Emporium or Harbour |
| `trade.slots` | [1, 3, 2, 1] | caravans per city: base, +1 from this market level, +1 from this port level, +1 Emporium |
| `trade.road` | 0.3 | months per road |
| `trade.river` | 100 | map units a barge makes in a month |
| `trade.sea` | 115 | map units a ship makes in a month (plus 0.3 loading) |
| `trade.wages` | 30 | gold per trip |
| `trade.toll` | 0.05 | of the load's value per foreign city passed without a trade pact |
| `trade.block` | -12 | relations below this close the road (trade pact opens it) |
| `trade.risk` | [0.012, 0.09, 0.6] | loss chance per road, per bandit lair on the way, share of the load lost |
| `trade.escort` | [45, 0.45] | gold, risk that remains |
| `trade.lairs` | [0.10, 24] | new lair chance a month per 38 cities, months until it leaves by itself |
| `trade.info` | 3 | roads within which cravings are seen for sure |
| `trade.house` | [300, 60, 7, 0.10, 3, 14] | trading house: gold, wood, gold a month, better sale price, houses per city, most per realm |
| `trade.houseRel` | 10 | relations needed |
| `trade.start` | 14 | crates in store at the start |
| `trade.store` | [24, 12] | storehouse for goods: base, per market level |
| `trade.minNet` | 25 | the adviser hides trips below this profit |
| `trade.keep` | [30, 24, 3] | the warehouse: crates of foreign goods a realm can hold back, more per market level, roads over which own cities pool their goods |
| `trade.hold` | 1.05 | in the sim a careful player holds goods back when waiting should pay this much more |

**Rumours** (`rumour`)

| Key | Default | Meaning |
|---|---|---|
| `rumour.perMonth` | 3 | new rumours a month (38 cities) |
| `rumour.first` | 1.4 | price for the first caravan that serves a craving only heard of |
| `rumour.suits` | 0.5 | share of rumours about goods the player can bring |
| `rumour.sources` | [0.25, 0.4, 0.55, 0.7, 0.85] | hidden reliability of the five kinds of source, dealt anew each campaign |
| `rumour.life` | [4, 7] | months a rumour is told |
| `rumour.check` | [40, 1] | gold and months to have one checked by an informant |
| `rumour.lead` | 0.12 | share of rumours that lead to a treasure, an officer or a place of legend instead of a market |

**Techniques** (`learn`)

| Key | Default | Meaning |
|---|---|---|
| `learn.cost` | [55, 15] | knowledge: 55 + 15 per technique known |
| `learn.wide` | 0.08 | dearer per city beyond the third |
| `learn.base` | 1.5 | knowledge a month every realm gets |
| `learn.pact` | 1.5 | per treaty partner, up to 4 |
| `learn.patron` | [9, 6] | gold per knowledge bought, most a month per scholar in post |
| `learn.school` | [0.035, 0.022, 0.025, 0.05, 0.022] | worth of one technique in the sim: harvest, sale price, taxes and prices, relations and order, troop quality |
| `learn.ask` | [1.25, 0.5] | setting the question 命题: the three cards come from one school of your choice; the technique then costs this much more; in the sim, how often a careful player uses it to finish a pair (experts always) |
| `learn.insight` | [1.6, 25] | an insight counts as this many techniques in both schools; culture |
| `learn.away` | 24 | months until a card you let go can come back |

**Diplomacy** (`deal`)

| Key | Default | Meaning |
|---|---|---|
| `deal.fade` | 0.975 | relations keep this much a month |
| `deal.gift` | [70, 220, 600] | gold of the three gifts |
| `deal.giftK` | [1, 1.5, 2] | their effect |
| `deal.trade` | 10 | relations for a trade pact |
| `deal.pact` | [45, 24] | relations and months of an alliance |
| `deal.league` | [60, 220] | relations and prestige for the league |
| `deal.wish` | [15, 1, 170, 0.12] | wish fulfilled: relations, favours, gold it costs in goods, chance a month that a ruler has a new one |
| `deal.tradeGold` | 8 | gold a month from each trade pact |
| `deal.aid` | [0.10, 0.16, 2, 4, 0.6] | share of an ally's army that comes, in a league, helpers, helpers in a league, together at most this share of the defender's own force |
| `deal.favourAid` | 0.5 | one favour spent when attacked: helpers send half as much again |
| `deal.hire` | [12, 7000, 1200] | gold per 100 hired men, most, more per trading house |
| `deal.tribute` | [12, 0.10, 0.4] | months, share of a year's income, dearer each time |

**Soldiers** (`army`)

| Key | Default | Meaning |
|---|---|---|
| `army.men` | [900, 34] | men an officer leads: 900 + 34 × War (the battle design has its own formula) |
| `army.banners` | [8, 0.14] | officers who may lead troops: base, per city; the rest lead nobody |
| `army.civil` | 0.35 | share led by an officer in a civil post |
| `army.guard` | [1300, 0.3] | town guard per city, more per wall level |
| `army.set` | [1, 1, 5] | one equipment set for 100 men in the sim: wood, ore; gold to draft them |
| `army.elite` | [3, 0.30] | sets to turn 100 men into heavy troops, quality when all are heavy |
| `army.march` | 12 | gold for every 1,000 men who march to attack |
| `army.pay` | [9000, 1500, 12] | men free of pay: base, per city; gold per 1,000 beyond |
| `army.pin` | [900, 1500, 24] | men tied down per city beyond the 3rd, per freshly taken city, months |
| `army.food` | 40 | men per food a month (as today) |
| `army.far` | [0.03, 0.25] | attack strength lost per city beyond the 6th (long supply), at most |
| `army.wear` | [0.22, 0.45] | losses of an attack: won, lost |
| `army.home` | [0.93, 0.12, 21000] | defender behind walls: base factor, more for the last two cities, most men in one city |
| `army.war` | [0.075, 0.014, 0.28, 0.10] | chance a month to look for a war: conquering ruler, others, conquering player, balanced player |
| `army.tactics` | [1, 0.9, 1.1, 1.34, 1.48] | in the sim only: how well the player fights the battles (idle, random, casual, careful, expert); half of it when defending |
| `army.submit` | [0.08, 2.2, 0.03] | from the second milestone of arms on, a neighbour with one or two cities gives in: chance a month, how much stronger you must be, chance at the first milestone |
| `army.hate` | 12 | relations lost with everybody after an attack without just cause |

**Great undertakings 伟业, where a rich realm puts its gold** (`work`)

| Key | Default | Meaning |
|---|---|---|
| `work.cost` | [1500, 1.3, 180, 110] | gold, dearer each time, wood, ore |
| `work.months` | 8 | months |
| `work.gain` | [90, 45, 5, 0.012, 8] | culture, prestige, order in the city, yield of the realm for each, works that add yield |
| `work.gear` | [0.25, 60000, 0.20] | share of spare gold a threatened or warlike realm puts into arms and horses, gold for the full effect, troop quality at the full effect |

**Fair start by difficulty step 1–5 (js/difficulty.js)** (`start`)

| Key | Default | Meaning |
|---|---|---|
| `start.grace` | [3, 8, 14, 22, 30] | months without attack |
| `start.envy` | [1.5, 1.2, 1.0, 0.8, 0.65] | envy and raids |
| `start.fear` | [0.85, 0.95, 1.05, 1.2, 1.35] | how much stronger an attacker wants to be before it comes |
| `start.patron` | [0, 0, 0, 1, 1] | a friendly ruler offers shelter at the start (relation +40, truce) |
| `start.gift` | [0, 0, 0, 300, 600] | gold the patron sends |

**Envy and mishaps** (`danger`)

| Key | Default | Meaning |
|---|---|---|
| `danger.envy` | [0.012, 0.045] | chance a month of a raid: base, per 100 % richer than the average neighbour |
| `danger.hit` | [0.20, 0.10, 0.04] | gold lost: undefended, less by guard, least |
| `danger.luck` | 0.028 | chance a month of a chance event |

**Good judgement 明断** (`star`)

| Key | Default | Meaning |
|---|---|---|
| `star.need` | 7 | stars for one boon |
| `star.boon` | [0.05, 0.02, 6] | a boon that fits the realm, one that does not, most boons |
| `star.crave` | 0.35 | a craving served in time |
| `star.great` | 1.5 | a great craving served |
| `star.built` | 0.6 | building of level 3+ at 2 or 3 stars |
| `star.call` | [0, 0, 1, 2] | a calling by its stars |
| `star.line` | 1 | a supply line completed |
| `star.insight` | 2 | an insight |
| `star.wish` | 0.8 | a wish fulfilled |
| `star.held` | 1.5 | an attack beaten off |
| `star.just` | 1.5 | a just war won |
| `star.lair` | 0.8 | a lair cleared |

**Two hands 文武相济** (`hands`)

| Key | Default | Meaning |
|---|---|---|
| `hands.step` | 4 | civil and martial stars needed on both sides for each step |
| `hands.gain` | 0.07 | everything the realm yields, per step |
| `hands.max` | [1, 3, 5, 5] | most steps by the best milestone reached on a road of peace (none, first, second, third) |

**Roads to victory** (`road`)

| Key | Default | Meaning |
|---|---|---|
| `road.arms` | [0.16, 0.40, 0.6667] | share of the cities of the known world |
| `road.trade` | [3000, 22000, 125000] | trade profit |
| `road.tradeHouses` | [2, 5, 8] | trading houses |
| `road.tradeRegions` | [2, 4, 6] | regions reached |
| `road.tradeStake` | [6000, 4] | the Great Fair: gold, treasures |
| `road.learn` | [7, 13, 19] | techniques |
| `road.learnInsight` | [1, 2, 4] | insights |
| `road.learnCulture` | [200, 550, 900] | culture |
| `road.learnStake` | [4000, 800, 500] | the Great Work: gold, wood, ore |
| `road.bind` | [2, 4, 5] | treaties |
| `road.bindFavour` | [1, 4, 7] | favours earned in total |
| `road.bindVotes` | [0, 0.33, 0.55] | share of votes |
| `road.bindOrder` | [0, 68, 72] | mean order |
| `road.bindPrestige` | [0, 400, 850] | prestige |
| `road.join` | [200, 62, 50, 0.012] | a neighbouring city asks to join: prestige, own order, its order below, chance a month (twice for one taken by force in the last three years) |
| `road.bindStake` | 4000 | the Assembly: gold |
| `road.both` | [0.27, 2, 0.5] | Restoration: share of the known world's cities that follow you, milestone of one peaceful road, how much a treaty partner's city counts |
| `road.bothMerit` | [8, 14] | merits of war and of peace needed (merits are the stars of good judgement, counted by side) |
| `road.bothStake` | 6000 | the Restoration: gold |
| `road.hold` | [12, 15, 12, 12] | months of trial: trade, learning, kingly, restoration |
| `road.expect` | [3.4, 2.7, 1.65, 1.22, 0.9] | what the world expects by difficulty step 1–5: profit, culture, favours and prestige asked are multiplied by it |
| `road.quiet` | [24, 6] | months without an unjust attack, after a just war |
| `road.perk` | 0.05 | each milestone: more of what the road lives from |
| `road.stake` | [0, 2500, 7000] | gold each milestone costs when it is celebrated (from the first to the third) |
| `road.single` | 0.04 | third milestone of a road whose holder never attacked without cause: one more step |

**The Year of Trial** (`trial`)

| Key | Default | Meaning |
|---|---|---|
| `trial.tests` | 4 | tests in the year |
| `trial.need` | [1.22, 0.5] | readiness asked: least, spread |
| `trial.warn` | 3 | months of warning before each |
| `trial.favour` | 0.2 | readiness one favour adds |
| `trial.gold` | [2.5, 0.15] | months of income for one purchase, readiness it adds |
| `trial.prep` | [0.35, 0, 0.1, 0.3, 0.6, 1] | readiness a fitting officer adds by preparing an announced test for its three months; in the sim, share of it the five players reach |
| `trial.treasure` | 0.2 | readiness a treasure adds |
| `trial.delay` | 3 | months lost by a failed test |
| `trial.fails` | 2 | failed tests that end the trial |
| `trial.spokes` | [0, 0, 0, 4, 5] | in the sim: spokes of the readiness wheel (of 7) a player waits for before proclaiming (idle, random, casual, careful, expert) |
| `trial.again` | 18 | months before another try |

**Rivals (Normal)** (`rival`)

| Key | Default | Meaning |
|---|---|---|
| `rival.turn` | [96, 0.12] | in the sim: from this month on an expert changes to another road that is this much nearer |
| `rival.first` | 90 | months before any rival may proclaim |
| `rival.dither` | 0.035 | chance a month that a ready rival proclaims |
| `rival.hold` | 1.5 | length of its trial |
| `rival.hinder` | [300, 0.55, 3] | gold of hindering it once a season, chance it works, months it costs the rival |
| `rival.eager` | [0, 0.2, 0.5, 0.8, 1] | in the sim: how often a player hinders when possible |
<!--/T-->

**Not tuned** (needed in the game, not in the simulation; put them in `SG.Balance.Growth`): market supply [40, 40]; common good 5 g, 10 crates; material store [100, 100]; winter +25 %; monsoon −30 %; crate animals ×5; prices of loose jobs (§6.2); Easy/Hard factors (§6.16, §6.17); steal chance; boon values "at once".

---
## 8. Data files

| File | Content | Used as |
|---|---|---|
| `cities.json` | all 220 cities: names, region, culture, special good (kind, value), common good, marks for timber and ore, water, stars, local gift | `SG.GrowthData.CITY[key]`, fields in `CITY_FIELDS` |
| `water.json` | river and sea legs between port cities with their length in map units | `RIVER`, `SEA` |
| `materials.json` | 16 materials, 9 recipes, equipment of 12 units, converting, gear grades, marks for hides, horses, camels, elephants, rattan | `MATERIAL`, `RECIPE`, `UNIT`, `CONVERT`, `GEAR` |
| `techniques.json` | 5 + 1 schools, 62 techniques, 18 insights | `SCHOOL`, `TECH`, `INSIGHT` |
| `rulers.json` | 6 natures, the nature of 81 rulers in all starts | `NATURE`, `RULER` |
| `events.json` | 22 event cards with answers, costs, gains | `CARDS` |
| `balance.json` | all tuned numbers | `N` |
| `text.json` | 373 interface texts `key: [Chinese, English]` | `TEXT` (Chinese), English through the dictionary |

`build-js.js` prints terms whose Chinese already has a different English in the game. The game's older English wins; look through the list once and adjust single entries (for instance 铠甲 *Armor*, 战马 *Warhorse*).

Every city key equals the city's `key` in the game's data. A city missing in the table (a future map) gets: grain, value 1, one mark each, one star each, no gift, and a console warning.

---

## 9. Computer rulers

They use the same rules, posts, bills and prices; only their choices are simpler.

**Nature** (`rulers.json`) decides wants, wishes, the road and the war appetite. The player reads it from a small line under the portrait (`signs`), exact only after an envoy has been there.

**Each month** `SG.GrowthAI.month(f)`, at most 6 decisions, in this order: refuse danger (walls, hire, tribute) → posts every third month → buildings → caravans (`advise`, first entry; no rumours) → techniques → gifts and wishes → equipment and refill.

| Nature | Buildings by value for | Troops wanted | Looks for war, a month |
|---|---|---|---|
| Conqueror | arms, then income | 100 % of what officers can lead | 7.5 % |
| Merchant | trade, port, houses | 55 % | 1.4 % |
| Scholar | academy, temple | 50 % | 1.4 % |
| Kindly ruler | temple, houses | 55 % | 1.4 % |
| All-round | the weakest side | 80 % | 1.4 % |
| Keeper | farm, walls | 55 % | 0 |

- Chance of war × (1 + months/200) × cl(1.25 − 2·share of the map, 0.12, 1): big realms slow down. No war in the first nine months, none against the player during the grace time.
- **A target must pass:** own strike / (defender incl. partners and hired men) ≥ 1.05 × fear of the step + respect for quiet, honoured rulers (≤ 0.48) · relation ≥ 60 needs 1.6 · no just cause: only conquerors · with a treaty: only from 2.4 and rarely.
- **Changing `planFaction`:** keep its order of business. Replace the source of `tokens` by `min(old tokensFor(f) + 1, free officers)`; every action charges its bill and sets `moved`. Attack planning starts only when `SG.GrowthAI.warWish(f)` said yes this month; everything else in Conquest stays. Provide `noAttack` for the grace time through `SG.Mods` as today.
- **Building choice:** `options(city)` ranked by `worth`; 60 % take the first, else the second: they are beatable.
- **Expected result** (simulation, no player effect): 10–13 of 18 rulers alive after ten years in 190. Measure in the real game (§15 step 7) and tune `army.war`, `army.pin`, `army.home`.

**`Assign for me` and the ★** use the same code with the player's focus. The ★ is honest but plain: value today per price, without callings planned ahead, rumours or cravings that need waiting.

---

## 10. Event cards

22 cards in `events.json`: `when.need` or `when.s` (season) says when they may come, `w` the weight; an answer has `cost`, `gain`, sometimes `star`. At most two a month together with the 33 existing ones, never the same within three years, none during a trial month with a test.

| `gain` | Effect | `gain` | Effect |
|---|---|---|---|
| rel, relAll | relation to the ruler of the card, to all neighbours | crave, goods | craving in that city; crates |
| gold, food, wood, ore, treasure, horse, officer | as named | risk, price, profit, roadOpen, sea | next caravan: risk, price, share; opens a closed road; ships |
| know, cult, pres, fav, exp, tradePact | knowledge, culture, prestige, favour, experience, a trade pact | sets, craft, build | equipment; smithy work; building work |
| order, town, land, ind, foodKeep | city values; food saved from loss | chance, star | what follows happens with this chance; judgement |

<!--T:events-->
| Id | Card | When | Answers: cost → gain (★ recommended) |
|---|---|---|---|
| `share_route` | 同路人 Fellow traveller | a caravan is on the road | ★ Travel together: nothing → rel 8, risk -0.6, profit -0.2<br>Go alone: nothing → nothing |
| `burnt_library` | 焚余之书 What the fire left | academy 2 | ★ House them in the academy: gold 180 → know 60, cult 30<br>Have them copied and sent around: gold 320 → know 30, rel 4, pres 25<br>Wish him well: nothing → nothing |
| `runaway_smith` | 逃匠 A master on the run | smithy 2 | Take him in: nothing → sets 25, rel -12, craft 1<br>★ Speak for him to {ruler}: gold 150 → rel 6, sets 12, pres 10<br>Look away: nothing → nothing |
| `paper_price` | 纸贵 Paper is dear | autumn | ★ Note it down: nothing → crave letters |
| `herbs` | 求药 Herbs wanted | plague near | ★ Send medicine for nothing: gold 200 → rel 15, fav 1, pres 20<br>Sell at the going price: nothing → gold 240, crave spice<br>We cannot help: nothing → nothing |
| `sea_envoys` | 海上来客 Guests from the sea | port 2 | ★ Give them a feast: gold 260, food 300 → treasure 1, pres 30, cult 20<br>Buy their cargo: gold 400 → goods 24<br>Let them sail on: nothing → nothing |
| `timber_raft` | 木排 Timber on the river | summer, river city | ★ Fish it out and give it back: gold 40 → rel 12<br>Fish it out and keep it: gold 40 → wood 160, rel -10<br>Let it drift: nothing → nothing |
| `new_vein` | 新矿脉 A new vein | camps 2 | ★ Dig around the altar: gold 160, wood 40 → ore 110, order 1<br>Dig straight in: nothing → ore 150, order -7<br>Leave it be: nothing → order 4 |
| `bridge` | 断桥 The broken bridge | any | ★ Send the builders at once: gold 120, wood 60 → pres 15, rel 6, roadOpen 1<br>Run a ferry and charge for it: wood 30 → gold 160, pres -5<br>Let others mend it: nothing → nothing |
| `granary_fire` | 仓中鼠患 Rats in the granary | winter, food 5,000 | ★ Stone footings and charcoal: gold 140, wood 40 → foodKeep 1<br>Sell part of it now: food 1500 → gold 180<br>Get some cats: nothing → food -400 |
| `guild_quarrel` | 行会之争 Guilds at odds | market 2 | ★ Half the street each, with a boundary stone: gold 60 → order 4<br>To the higher bidder: nothing → gold 220, order -4<br>Let them talk: nothing → nothing |
| `star_reader` | 夜观天象 The star reader | summer, port 2 | Believe it and sail early: nothing → sea 0.25, chance 0.6<br>★ Have it looked into: gold 60 → sea 0.25, chance 0.85<br>Keep to the calendar: nothing → nothing |
| `orphans` | 流民过境 People on the road | war near | ★ Open the granary: food 900 → town 25, order 3, pres 20, officer 0.2<br>Send them to new land: food 500, gold 120 → land 25, pres 10<br>Soup and a blessing: food 200 → pres 4 |
| `wager` | 两匹马 Two horses | horse city | Accept, a favour at stake: horse 1 → fav 1, rel 5, chance 0.55<br>★ Race, then give him the horse: horse 1 → rel 14, pres 8<br>Smile and say nothing: nothing → nothing |
| `copied_seal` | 假印 A forged seal | houses 3 | ★ Follow it to the source: officer 1 → pres 12, gold 150, star 0.4<br>Cut a new seal: gold 90 → nothing<br>Let it pass: nothing → price -0.05 |
| `snowed_in` | 大雪封山 Snow on the pass | winter, a Stronghold | ★ Let everyone in: food 300 → rel 7, relAll 2, pres 12<br>Let them in, for a fee: nothing → gold 200<br>Keep the gate shut: nothing → nothing |
| `apprentices` | 学徒满师 Apprentices no more | smithy 3 | ★ Pay for their shops: gold 260 → ind 30, sets 10<br>Keep them one more year: nothing → sets 20, order -2 |
| `lost_treaty` | 故人之约 An old promise | relation below 0 | ★ Honour it: nothing → rel 18, tradePact 1<br>Offer a new one: gold 120 → rel 10, tradePact 1, fav 0.3<br>It must be a forgery: nothing → nothing |
| `master_builder` | 老匠人 The master builder | a building site | ★ Ask his advice: gold 100 → build 0.4<br>Ask him to take a pupil: gold 220 → exp 120, craft 1<br>We do it our way: nothing → nothing |
| `festival_rival` | 两城争灯 Two cities, one festival | spring, market 2 | Make ours grander: gold 300, food 300 → order 5, cult 25, crave food<br>★ Hold it together: gold 160 → rel 10, order 3, cult 12<br>Keep it simple this year: nothing → nothing |
| `spy_caught` | 拿住细作 A spy is caught | 8 techniques | ★ Send him home with a letter: nothing → rel 6, pres 12<br>Trade him for one of theirs: nothing → know 70, rel -5<br>Lock him up: nothing → rel -8, order 1 |
| `great_harvest` | 丰年 A year of plenty | autumn, food 8,000 | ★ Buy at a fair price: gold 200 → food 2600, order 4<br>Ship it where it is short: food 2000 → gold 420, rel 6<br>Leave it to the market: nothing → nothing |
<!--/T-->

Cards needed besides these (rules above): craving with reason, wish, attack warning, trial test, city joins, mishap first card, boon, milestone, refuge, "new system" (old saves). Each has one picture from the existing card art, a title of at most 10 Chinese characters, one sentence, two or three answers with their bill as icons, ★ on one.

---

## 11. Interface

### 11.1 Principles

1. **Decide, not calculate.** Every number the player would work out in their head is already on the screen as a bar or a before → after.
2. **Look first, read second.** Icon + number + colour + shape. A sentence only where a decision needs a reason. Details on tapping or hovering.
3. **Every "no" has a door.** A disabled button always says why and offers the way.
4. **The largest sensible choice is already filled in.** One tap confirms.
5. **State is never colour alone:** green ✓ or star, amber cart or scale, red lock. 
6. **Nothing changes before confirming**, and every confirm button shows its price.

### 11.2 Shared parts (`SG.GrowthUI`, `css/growth.css`)

| Part | Call | Behaviour |
|---|---|---|
| Cost panel | `costPanel(parent, bill, { qty, allow, onDone, compact })` | §11.3 |
| Material chip | `mat(m, n, { need })` | icon, number, name on hover, long press or focus; tap opens the material in the storehouse |
| Three-part bar | `bar3({ have, make, move, buy }, need)` | green, light green, amber, gold; the gap stays dark |
| Before → after | `delta(icon, from, to)` | arrow, green or red |
| Route card, route strip | `routeCard(trip)`, `strip(path)` | §11.4 |
| Map with path | `pathMap(parent, { path, cities, marks })` | uses the painted map of `js/map-view.js`, own overlay canvas |
| City flower | `flower(parent, city, { try })` | six petals = callings, petal length = stars, lines to neighbours |
| Portrait row | `officers(list, { score, on })` | faces with the one skill that counts here; best first |
| Dots | `dots(n, max, kind)` | risk, record, chance, room |
| Readiness wheel | `wheel(list)` | seven spokes, ring = needed |
| Way button | `way({ icon, title, sub, price, why })` | the doors of rule 3 |

Build them on `SG.UI.window/button/slider/segmented/tabs/tip/toast/sheet/longPress` and `SG.UIIcons.svg`; do not make a second set of buttons.

### 11.3 The cost panel (see *Muster* in `wire.html`)

```
┌ Recruit · Xiapi ─────────────────────────────┐
│ [unit tiles, locked ones greyed with a lock]  │
│  −  ▓▓▓▓▓▓▓▓▓▒▒▒▒░░░░────────●───  +   1,400  │   track: enough now | with other cities | with buying
│  [What I have · 1,400] [All my cities] [Full] │
│ ★ Everything is in store, enough for 300 more │   ← one status line: colour + icon + words
│ Spears      ▓▓▓▓▓▓▓▓▓▒▒   14/14  10 made here │   ← one row per material; tap opens its chain
│   timber 5/52 ─ shafts ┐                      │
│   ore 10/96 ─ bars ─ tips ┴─ spears           │
│ [Bring it over][Buy the rest +40 g][Wait][Do 1,100]   ← only when short
│ 70/4,200 g   35 food a month   ⟳ repeat   [ Recruit 1,400 ] │
└───────────────────────────────────────────────┘
```

- **Opens** with the largest quantity possible now (`most(bill, {})`). Locked units stay visible and say what opens them.
- **Slider:** three coloured zones; it snaps to steps; markers where a zone ends. While dragging only status, rows and price are redrawn (one frame).
- **Row:** icon, name, bar, tags (made here, brought, bought, from old gear, missing), `possible / needed`. Tapping opens the **chain**, a small drawing from raw material to product, each knot with have/need. The first problematic row is open by itself.
- **Ways** are toggles where they change the plan (bring, buy) and jumps where they lead elsewhere (trade, raise the smithy); after a jump the panel comes back with the same quantity.
- **States:** *ok* green star · *just enough* green with a scale · *waits for transport* amber, button says "ready in a month" · *short* red with what is missing, button off · *gold short* · *blocked* lock and the one way to open it · *working* (nothing to compute longer than 100 ms; no spinner) · *stock changed* amber line, new numbers flash once · *error* "The data could not be read" with *Close*, and the action is not taken.
- **After confirming:** the materials fly from the bars into the picture of the general or smithy (300 ms, skipped with reduced motion), a short sound by weight of the action (existing `domestic-fx` tier), a toast with the result, the panel stays for the next action.
- **Compact form** (one line of chips + button) inside other screens: building, treaty, event answers.
- **Keyboard:** ←/→ one step, Shift 10 steps, Home/End zero/all, M what I have now, 1–4 ways, Enter confirm, R repeat, Esc close. **Touch:** thumb 44 px, −/+ repeat while held, confirm bar stays at the bottom.

### 11.4 Trade (see *Trade* in `wire.html`)

- **Left:** three *Best now* cards, then *Worth opening*, then rumours. **Middle:** map. **Right or below:** the path as a strip, price reasons, load, merchant, escort, *Send · 30 g*.
- **Card:** good's icon, from → to, profit range, months, gold a month, craving ×, risk dots, lock with the number of closed legs.
- **Map:** the selected path thick; open green, bandits amber, closed red dashed with a lock on the leg; other routes thin. Cities craving something show its icon with a small flame (great) or arrow. Own caravans move along their path (position by month, eased at month change). Tap a city: what it makes, what it craves, what my goods would bring there; *Send here*.
- **Closed leg:** tapping the lock scrolls to its ways (§6.6).
- **Price reasons:** four columns base × distance × demand × sold lately = price. No text beyond their names.
- **Rumour:** a card with source, record as dots, *Check · 40*. On the map a hollow marker with "?".
- **States:** no merchant yet (→ appoint) · first month, no prices known (→ envoy, neighbour) · nothing pays (→ why: glut, all roads closed; the best thing to do) · all caravans on the road (list with return months) · a route changed while open (new numbers flash).
- **Phone:** cards as a swipe row, map 1.16:1, path strip scrolls, send bar sticks at the bottom.
- **Keyboard:** ↑/↓ route, Tab legs, Enter send, E escort, C check rumour.

### 11.5 Storehouse 仓库 (see *Stores*)

Shelves of jars by kind; the level of a jar shows the amount against its room; a red ring where standing orders or sites need more than is there. City switch *All / one*. Right side of the chosen material: twelve-month line, what it is used for (tap → cost panel of that product), least stock slider, *Make*, *Move*, *Buy 10*, *Sell*. Goods for trade and foreign goods on a second shelf with "sells best now in …". Treasures on a cushion of their own. Empty shelf → *Build camps*.

### 11.6 Month 月报 and standing orders (see *Month*)

Opens after the month change if something needs the player; otherwise a slip on the main screen says "A quiet month". Up to three cards with answers right on them; one line "went as usual" with counts; standing orders as rows with a switch, what they did, their stop icons. A stopped order is amber with its reason. *New order* explains that orders are made in cost panels by *Repeat every month*, with a button to the three commonest.

### 11.7 City 治城 (see *City*)

- **Middle:** the painted city (`js/city-view.js`), buildings tapped where they stand. **Panel:** the city flower. Tapping a petal shows ghost lines and what would change (output, lines gained, lines lost); *Decide* confirms with cost.
- **Buildings:** nine tiles, level as five notches (cap marked), next gain as before → after, compact cost line, ★ on one tile. Under construction: a ring with months left. Room as a row of dots that fill.
- Governor's portrait with focus chips (food, gold, craft, learning, defence, balance). *Run it like …* copies calling plan, focus and orders of another city.
- **States:** no calling yet (petals pulse once when the main building reaches 3) · no water (harbour petal hatched) · no room (→ houses) · enemy near (walls marked).
- From the fourth city on: **realm table** as cards, not rows of numbers: name, calling icon, one worry icon, building ring, *let the governor build* switch (uses the ★ within a monthly budget).

### 11.8 Posts 官职

Faces on the left (sorted by the skill of the post under the finger), posts on the right as empty frames per city and realm. Drag a face, or tap face then frame; keyboard arrows + Enter. Each frame shows what this officer would yield. *Assign for me* fills with ghosts, *Accept* confirms, single ones can be changed first. Officers away or ill are greyed with their month of return. Changes count from next month.

### 11.9 Techniques 百家之学

Three cards (rule in one sentence, number small, school colour, half circle for the insight partner), the kept card at the side. Tap one = take, tap another = keep (preselected by ★). *Set the question* as five school seals. Knowledge as a filling scroll with months left. Below: what you know as five fans, insights as closed circles. A choice waits at most until the player wants; a study list may answer.

### 11.10 Council 天下 (diplomacy)

Rulers as portraits on a ring; distance to the middle = relation; line styles for treaties; a small seal for each favour owed; a thought bubble with the wish's icon. Chosen ruler: nature, relation with reasons, what they would agree to (chance as five dots, two reasons), wish with *Send it* (cost panel), favours with their uses. League ring with vote share as a filling circle. States: unknown ruler (silhouette, → send an envoy) · at war (red ring, → truce).

### 11.11 Roads to victory 大业

Five paths climbing one painted mountain, three stones each. A stone shows what is missing as small bars. Rivals' banners on the same stones. Nearest road ★. Closed roads: snowed over with the winner's banner. *Celebrate* (cost panel) and *Proclaim* with what it needs. On the side **Two Hands**: two scales, civil and martial, with the next step; stars of judgement as seven lamps.

### 11.12 Year of Trial 天下大考

The **readiness wheel**: seven spokes grow as the realm gets ready; the ring = what is needed; tests already announced are lit with their months. Tapping a spoke: what makes it up (two bars), who prepares (portraits, best first), one favour, gold or treasure (cost panel). Before proclaiming the same wheel is the preview. Passed: the spoke turns to jade; failed: cracked, with what it cost. States: waiting time after a failure with the month it ends.

### 11.13 Top bar, main screen, agenda

Top bar: gold (with envy eye), food in months, timber, ore, knowledge scroll, officers free 3/9 (instead of the quiver of orders), season. Hover or long press: last month's income by source. Agenda slips stay ≤ 4 and get sources through `SG.Shell.agendaSources`. *End month* shows a dot if free officers or something to decide remain (never blocks).
`SG.Clock`: day advances with jobs done / officers free at the month's start.

### 11.14 Look, effects, sound, budget

- **Look:** `css/jade.css` variables, dark lacquer and jade, bronze rims, gold only for chosen or hovered, cream text, calligraphy only in titles. No thick gold rims, no spinning, no glow behind text, muted colour. At most two typefaces per screen.
- **Motion with meaning:** goods flow along open legs (dash moves 24 px/s, stops when closed); lines between fed cities light up from source to target; a finished building rises 6 px and settles; a star of judgement writes itself as one brush stroke (400 ms). `SG.Motion` reduced: fades only; lite: no canvas particles.
- **Sound** (existing generator and sting tables): cart bell for *sent*, coins by amount, chisel for building, page for technique, low drum for warnings, one chime per judgement star, two for a boon. One sound per action, never for hover.
- **Budget** (2-core laptop, 1366×768, CPU ×4 slowdown): open a panel ≤ 100 ms, slider redraw ≤ 8 ms, `advise` ≤ 40 ms (World map ≤ 80, in slices of 10 ms), path overlay ≤ 3 ms a frame, no work in frames when nothing moves; ≤ 1,200 DOM nodes per screen; new pictures ≤ 300 KB together.
- **Sizes:** 1400, 1024, 820, 390 and 360 px wide. Below 820 px one column with the confirm bar at the bottom. English is up to 1.6× longer: no fixed text widths, wrap before shrinking, never below 13 px (12 px for units).
- **Access:** everything reachable by Tab, visible focus, `aria-live="polite"` on the status line, labels for icon buttons, touch targets ≥ 44 px, text contrast ≥ 4.5.

---

## 12. Text

All keys with both languages are in `data/text.json` (373): `tab.*` screens, `cost.*`, `st*` cost states, `x*` ways, `order.*`, `digest.*`, `star.*`, `hands.*`, `road.*`, `trial.*`, `learn.*`, `deal.*`, `city.*`, `gear.*`, `lair.*`, `ref.*`, `err.*`. Names and descriptions of goods, techniques, gifts, events are in their own files. `{n}` style places are filled by `SG.GrowthUI.t(key, values)` which returns the Chinese text; the i18n layer translates it (templates with places are supported by `js/i18n.js`).

Wording: short, plain, no officialese; a button says what happens ("Send · 30 gold"). Numbers with thousands separators; Chinese may use 万 above 100,000. Singular and plural in English through two templates (`1 month`, `{n} months`).

---

## 13. Art and sound to make

| Needed | Until then |
|---|---|
| 8 material icons in the style of `art/icons.webp` (hides, iron bars, shafts, spear tips, rattan armour, horse armour, camels, elephants) | drawn SVGs in `wire/icons.js`; the `icon` texts in `materials.json` describe each |
| 6 calling emblems, 5 + 1 school seals | existing building and book icons |
| mountain with five paths (1 picture) | plain bars |
| 3 pictures for great undertakings | 13 project drawings |
| stings: milestone, trial announced, boon | existing city and treaty stings |

---

## 14. Edge cases

- **City lost** while building, crafting, transporting or with caravans: sites, orders and stores there are gone; the winner gets half of the materials; caravans from there return to the nearest own city; its orders end with a report line.
- **Officer** dies, is captured, wounded or leaves: post empty, his caravan goes on with a clerk (no skill bonus), his trial preparation keeps what it has; the report offers the best replacement.
- **War breaks out** with a ruler on a caravan's path: that caravan turns to the nearest open city and sells there.
- **Two actions want the same goods:** first confirmed, first served; the second panel shows "Stock changed".
- **Quantities:** never negative; whole pieces; rounding of needs up, of returns down; at least one step if anything is needed.
- **All roads closed, no neighbour, one city:** adviser shows the first way to open one; common good to the neighbour is always possible unless besieged on all sides.
- **Every technique known**, all boons taken, all roads closed: the screens say so and point to undertakings; knowledge beyond need becomes culture 2:1.
- **Rival finishes** the road during your own trial for it: your trial goes on.
- **Trial running and last city lost:** trial ends, refuge possible.
- **Calling lost** when the main building is damaged below 3: the calling stays, its bonus rests until repaired.
- **Treaty partner destroyed:** pact, lines, favours, votes go; wishes vanish without penalty.
- **Player's own city craves:** delivery between own cities pays the plain craving price and +3 order.
- **Old saves in the middle of a peaceful victory** (王道 count-up): converted to a trial with the remaining months.
- **Switch off** `enabled` in a running game: state stays, today's rules apply, nothing crashes.
- **Tables fail to load:** `SG.Growth.on()` is false, one console error, the game runs as today.

---

## 15. Steps

Each step ends with a game that can be played and tests that pass. Sizes: S < 400 lines, M < 1,000, L < 2,000. *Battle* = depends on the battle redesign.

| # | Step | Size | After |
|---|---|---|---|
| 1 | Data, state, saves, materials | M | – |
| 2 | Cost solver and panel for recruiting, converting, crafting | L | 1 |
| 3 | Officers' posts instead of orders | L | 2 |
| 4 | Cities: levels, callings, supply lines | L | 3 |
| 5 | Goods, caravans, trade screen, adviser | L | 4 |
| 6 | Rumours, warehouse, lairs, ships | M | 5 |
| 7 | Natures and the pace of war | M | 3, 5 |
| 8 | Standing orders and monthly report | M | 5 |
| 9 | Techniques and insights | M | 4 |
| 10 | Wishes, favours, league, just cause, refuge | L | 7 |
| 11 | Judgement, Two Hands, roads, Year of Trial | L | 9, 10 |
| 12 | Civil careers, gear making *(Battle: shared levels, choice screen)* | M | 3 |
| 13 | Events, seasons, help, sound, polish | M | 11 |
| 14 | Balance in the real game | M | all |

### Checks per step

1. **Data, state, saves.** `tests/growth.js` new: all 220 cities have both goods, stars, a gift, marks; new and old saves load; saving twice gives the same text; size +≤ 45 KB on the world map; switch off = `tests/sim.js` unchanged. Playable: materials in the top bar and storehouse (read only).
2. **Cost solver.** Property test over 5,000 random stores and bills: `pay` never makes a store negative; what is taken = what the plan shows; `most` is really the largest (try one step more); chains of three levels are made; more stock never lowers `most`; the solver does not change the state. Panel: all states shown in `wire.html` reachable with mouse, touch and keys; no overflow at 5 widths, 2 languages (copy the check from `wire`, described in §16). *Battle: only reads `general.eq`.*
3. **Posts.** No place in the code reads `tokens` to forbid an action; one officer cannot do two jobs; every disabled button has a `why`; 48 computer-only campaigns before and after: rulers alive after 10 years, size of armies and share of planned attacks within 15 %. Riskiest step: nothing else in the same change.
4. **Cities.** Levels drawn = levels stored; careful building (stars, callings, lines) gives at least 20 % more income after ten years than random building in a script (simulation 27 %); no city type is best everywhere (each calling chosen in ≥ 8 % of careful campaigns).
5. **Trade.** `advise` never offers a closed route under *Best now*; the shown range contains the real profit in ≥ 80 % of trips without accidents; repeating one route earns ≤ 50 % per caravan of chosen trips (simulation 12 %); following the adviser's first entry blindly earns ≤ 95 % of a careful script (simulation 91 % ±2); every closed leg offers at least one way.
6. **Rumours.** The screen object has no `t`; over 500 rumours each source's true share is within 6 points of its number; a script that uses rumours gets more (gold, treasures and officers valued together) than one that ignores them. The simulation did **not** reach this, see §6.7.
7. **Pace of war.** 190: 10–13 of 18 rulers alive after 10 years; no ruler above half the map before year 12 in 80 % of campaigns; each period plays 10 years without a stop; warnings come before every attack on the player.
8. **Orders.** An order never touches the reserve, never sends a caravan after a rumour; blocked orders name the reason once; a script with orders only gets ≤ 85 % of the careful script's income in year 10 (simulation: trader 74 %, mixed 85 %); a month without news shows no window.
9. **Techniques.** Over 200 campaigns none is taken in more than 85 % or fewer than 5 %; every `rule` flag is read somewhere (grep test); insights by careful play ≥ 1.5× random.
10. **Diplomacy.** Favours never negative; a favour's effect ends on time; attack without cause is shown before confirming; refuge at most twice.
11. **Roads.** Each road can be won by a script in every period on step 3; tests always announced ≥ 3 months before; nothing in the trial is decided without a way to prepare.
12. **Careers.** Choices never give both a battle and a civil pick at the same level; old officers get waiting choices, not lost ones.
13. **Polish.** Each new term explained once by picture; sounds follow the settings; reduced motion works; both languages without missing texts.
14. **Balance.** `tests/growth-styles.js`: the players of `sim.js` on the real rules, 190 and 208 and the world map. Same targets as in `DESIGN.md`. Then remove the switch.

After steps 1–5 there is already a better game; if time runs short, stop after 8 and deliver 9–14 later.

---

## 16. Test helpers

- **Overflow check** (used for `wire.html`): at 1400, 1024, 820, 390, 360 px in both languages open every state; fail if an element with text has `scrollWidth > clientWidth + 1` without being a scroller, if two texts overlap, if the page scrolls sideways, or if a text key is missing (`⟦key⟧`).
- **Scripts that play:** idle, random, ★-only, careful, as in `sim.js` (functions `jobs`, `options`, `goals`, `research`, `envoys`). Order in results must be idle < random < ★ < careful. Run after every step from 4 on.
- **Guard for automation:** ★-only and orders-only must stay below careful in every step.

---

## 17. Where the simulation is simpler than the game

One pot of timber and ore per realm and one kind of equipment (1 timber + 1 ore per 100 men) · battles are one formula, `army.tactics` stands for skill in battle · favours are one number, not per ruler · no local gifts, common goods, seasons, stealing, embargo, event cards, gear items, careers beyond +2 % per level · boons are always a lasting yield · rumours only tell of cravings, no leads · technique rules are average numbers · rivals see the same prices but no rumours · Easy and Hard not simulated · the player's bots follow one style and change road only when stuck. `trial.spokes`, `trade.hold`, `rival.eager`, `rival.turn`, `army.tactics`, the later values of `trial.prep` describe bots, not rules.

---

## 18. As built: what differs from this document

The game follows this document except for the points below. Where they disagree, the game (and `js/growth-data.js`) is right. Checks: `node tests/growth.js` (`--long` for ten-year statistics), `node tests/growth-styles.js` (whole campaigns).

**Materials and costs (steps 1–2)**
- Goods move between linked own cities within the month, for 0.15 gold × roads × units (animals count five). There is no "in transit" state.
- Militia of 500 per houses level is not in the game. Recruiting does not use up the general's month.
- `army.banners` is not used. `N.army.war` is 0.105 / 0.021.

**Posts (step 3)**
- Reassigning takes effect at once. Civil officers are refilled only to 35 % of their troops.
- There is no question at the end of the month any more.
- The *drill master* is a seventh post added in step 12: he trains the garrison, hunts lairs and holds the yearly Grand Review (from October, two generals are enough).

**Trade (steps 5–6)**
- A rumour is checked at once for 40 gold. Goods that come home wait one month for *Sell* or *Store*, then sell themselves. `rumour.lead` is 0.3.

**Orders (step 8)**
- No "study list", no dragging into order, no stop icon per order.

**Techniques (step 9)**
- One uniform bonus per school and one rule per technique; no separate effect numbers. Computer rulers do not use *Set the question*.

**Diplomacy (step 10)**
- No embargo favour. One treaty proposal a month per realm. Hired men are limited by the general's troop maximum. A refuge host lends up to 3,000 men and brings a truce with the attacker. A war wish lasts three months.

**Roads (step 11)**
- No separate list of undertakings: the thirteen great building projects of the game count (½ each, a wonder 1). No extra mishaps, because the event cards already bring floods and plagues.
- Trial tests *siege* and *roads* are decided by formula. Boons that last are worth +5 %, those at once +2 %.
- The road of arms never closes. The player's own cities never leave by joining somebody else. A join offer waits three months, then nine months' pause. Raids come at most every six months and never in the first six.
- The league is asked for in the Council: a pact, relations of 60, prestige of 220, at most four members.

**Levels and gear (step 12)**
- One level for war and peace, shared with the battles (20 levels, four skills, evolved ultimate). There are no separate civil careers with picks.
- A made piece is an uncommon design of the catalogue × grade (Fine, Tempered, Masterwork, Celestial) + one trait. Pieces with a name from legend cannot be made, and made pieces carry no ability.

**Events (step 13)**
- The 22 cards are for the player only. They use the existing event window: at most one random card a month, the same card not within three years, none during the Year of Trial. Amounts grow with the square root of the number of cities, up to four times.

**Balance in the real game (step 14)**
- `tests/growth-styles.js` plays whole campaigns on the real rules with scripted players (conqueror, trader, scholar, diplomat, mixed, idle). They take the ★ like a careful player and use the Council once a month.
- 120 campaigns on the China map of 190 (six rulers, five styles, 20 years): conqueror 67 %, trader 79 %, scholar 50 %, diplomat 63 %, mixed 71 % won, on average in year 12–17; 2 % destroyed; 11–13 of 18 realms alive after ten years; the largest realm holds about a third of the map then. A player who only ends the month loses in five of six games.
- Treasury limit: Σ (2,500 + 1,500 × market level) × cities^(0.65 − 1). It always has room for 1.25 × the gold of the next milestone or trial.
- Kingly Way: 1 / 8 / 18 favours, 45 / 70 % of the votes, order 70 / 78, prestige 650 / 1,500; a ruler has a new wish with 9 % a month.
- Very strong starts (expectation above 1.65): trade profit and the merits of the Restoration are asked by (expectation ÷ 1.65) times more again, and the Restoration asks for up to 55 % of the known cities. Without this the giants of 208–257 had won after five years; now it is 9–13.
- The realm table of §11.7 is *All cities* in the City page. *Let the governor build* is the standing order "Build by the star" for the whole realm, not a switch per city.

### Finds while searching (after step 14)

`js/growth-finds.js`, numbers `N.find`. `SG.Commands.searchItem` (a one-off search) and the monthly Searcher post both call `Fi.seek(c, x, once)`.

- `Fi.odds(x, once)` → chance of a find, and the epic and rare share; both rise with Intellect. Commons to rares come from the city's own culture; epics are masterwork pieces (`mk:2:…`).
- `Fi.legends(c)` → the famous epics and legendaries that lie in this region and are lost: no copy in the world, the historic owner dead or never born, the date reached. Origins: the city of a `hidden` entry in the catalogue, else `ORIGIN` in the file. `near` = 1 at the origin, less per road, 0 in another region.
- Old people tell the player about a piece in his lands (`tell`, `growth.lg`); the search window repeats it.
- Rivals: rare and better go to their armoury, the rest turns into gold. `aiHiddenSearch` of the item system is off while Growth is on.
- Show: `SG.ShopScreen.reveal` with who and where; epic and legendary are larger, glow in the colour of the rarity, rise with embers and have their own bells.

Item effects that were marked "not yet effective" are now wired: escape, decoy, rescue and lasso in `Conquest.apply` (`takenP`), the seal's extra proposal in `Dp.propose`, the friendship floor in `setRel`, the farther view of prices in `Trade.sees`, `treasureHunt` in `Fi.odds`.

**Famous gear in battle**
- 122 pieces have an effect in the real-time battle (`design-v4/items/relic-rt.js` → `ability.rt` → `BattleRT` letter field `relics` → `design-v4/battle4/relics.js`, pictures in `relicfx.js`). Who does not meet the requirement "half" gets half of every number.
- Healing books now bring back more of the wounded after a battle the general's side has won (`medic` in `js/battle-rt.js`, at most 75 %).
- `ability.old` in `design-v4/items.json` keeps the text of the battles in turns in case they come back; it is not shipped with the game.

**Stats on gear (24 instead of 48)**
- Table, limits, weights and the general's Health: `design-v4/battle4/sheet.js` (`RT.SHEET`, in the game `SG.RTK.SHEET`). Rules for items: `design-v4/items/STATS.md`.
- `js/items.js` `FROM` translates the old stat names, so unique powers and saved games that still use them keep working. `Items.strength(it)` is the number shown as Strength; `Gear.worth(x)` how much stronger the general is with the gear on.
- `js/skills4.js`: `vital(x)` Health 0 to 100, `health(x)` points in battle, `sheet(x)` the gear stats and `kit(x)` the best piece for the battle letter (`st`, `kit`).
- The character screen shows Health as sixth ring and, on the gear tab, the whole "In battle" table, which changes while a piece is hovered.
- The smithy makes rank I pieces only; ranks II, III and the powers belong to named pieces.
- After changing a number: `node design-v4/items/balance.js && node tools/gen-items.js && node tools/battle-page.js && node tools/i18n-build.js`.

### Sea trade (after step 14)
A ship is another way for a caravan to travel: the same merchants, the same number of caravans, the same books. Rules `js/growth-sea.js` (`SG.Sea` = `SG.Trade.sea`, all numbers in `Sea.Z`), screen `js/growth-sea-ui.js`, ships and havens on the map `js/growth-sea-map.js`, tests `tests/sea.js`.

**What was there before.** A sea leg (`way` 2) was one more kind of step on the way of a land caravan, open with a Harbor of the third caravan slot, with a load, a price and a risk like on land. There was no ship and no danger at sea. These legs are gone from `Trade.reach`; only short ferries (`FERRY`, 27 map units) stay part of the roads, so that islands are not cut off.

**Routes**
- `js/growth-sea-data.js` is made by `python3 -I tools/sea-routes.py` from the water of the painted maps and `data/sea.json` (which city is a harbour, where a haven lies). China map: 10 ports, 5 havens; world map: 80 ports, 16 havens. `Sea.route(a, b)` is the shortest way over all legs. Run the tool again after the coast, a city or a harbour on the map moves; `tests/sea.js` checks every route against `tests/sea-mask.json`, the water written by the same tool.
- The China map has five **overseas ports** which are no cities of the game (Panyu, Jiaozhi, Yizhou, Lelang, Ito). They have ids from 1000, no owner and no buildings and can only be traded with. Whoever reads a city id out of a caravan must use `Trade.at(id)`, not `G.cities[id]`.
- Price: 15 map units of sea count as one step of road for the distance bonus. Rulers on the way neither stop nor tax a ship; the goal has to let it in.

**Ships and guard**
| | Load | Speed a month | Cost | Odds of an attack | Harbor |
|---|---|---|---|---|---|
| Swift Ship | ×1.1 | 135 | 50 | ×0.5 | level 1 |
| Great Ship | ×2 | 100 | 110 | ×1 | level 2 |

Nobody, marines (gold) or an officer who sails along (Might 55 or more, away until the ship is home). Marines take the odds of an attack to 55 %, an officer to 45 %. Each harbour level also gives 6 % off the odds and more load.

**Pirates**
- A haven has a strength of 1 to 5. It grows on its own, slower the larger it is (`slow`), and by everything it takes. Bound to a region where piracy is recorded; the source is on its card. A person is named only if the histories name them, and only until the year they were beaten.
- Chance on one way past a haven: (5 % + 5.5 % × strength) × ship × guard × harbour, less if the route only cuts its waters. It is fixed at departure (`v.by`) and rolled exactly like that (`Sea.strike`); what the panel shows is the round trip.
- Attack: *Fight* (win: loot 60 + 40 × level; lose: the whole cargo), *Drop cargo* (Swift Ship −35 %, Great Ship −55 %), *Pay them off* (20 % of the cargo's value + 5 % per level). Odds of a fight by level 1 to 5: nobody 36 to 12 %, marines 61 to 37 %, officer of Might 75: 62 to 38 %, Might 90: 72 to 48 %; a Great Ship adds 8 points. The best answer by expected value has the star. Computer rulers take it at once, the player is asked (`Sea.waiting`, `SeaUI.raids`, waits like an event card).
- Against a haven, the same three words as for lairs on land: guard, *attack* (harbour of level 2 in reach, 2000 + 2000 × level troops, settled at once like a lair; 30 months of calm, loot, renown, thanks from the neighbours on that coast), *tribute* (12 months, only for the own ships; feeds the haven). Clearing land lairs opens no battle, so this does not either.
- Since the battle on the island (`js/growth-haven.js`, `BattleRT.haven`, `design-v4/battle4/haven.js`) the *attack* has two ways for the player: **fight it yourself** (choose up to 6 officers in the harbour city by tapping their portraits; the panel shows the chance, `HavenBand.chance`; loot × 1.5, +2 renown if the captives were freed, 60 % of the wounded come home) or **leave it to the officers** (as before, always succeeds with enough men, loss `Z.lossMe` instead of `Z.loss`). Lost battle: the officers come home with what is left, the haven loses strength for every pirate killed, never below .5. Computer rulers still settle it at once. If the battle page cannot open, the officers go on their own.

**Adviser.** `Trade.advise` compares land and sea by expected gold per officer-month, risk included. A voyage below the minimum profit is never proposed; one with an expected loss is red and says so.

### Bandit lairs by your own hand

- Lairs appear, stand for 24 months and close a road as before (`js/growth-trade.js`, `city.gr.la`); sending one officer with 4,000 men still settles it at once (`Trade.hunt`, also for the drill master and the computer rulers). What follows a broken lair is in one place, `Trade.broken`.
- `js/growth-lair.js` (`SG.Lair`): a lair has a strength of 1 to 5, from how long it has stood, how many lairs this ruler has broken (the scattered gather) and a little luck of the place; a lost battle weakens it (`city.gr.lw`, the only new thing in a save, gone with the lair). The same lair always has the same people: they are drawn from the city and the month it was built, which is the present month plus the months left.
- The panel (`js/growth-lair-ui.js`, opened from the trade map, from the notice of a blocked road and from the desk) offers *fight in person* or *send one officer*. Choosing who goes is the same block as for a haven (`SG.SeaUI.muster`), up to 6 officers from the city itself and its neighbours. `LairBand.chance` is fitted to 2,500 battles.
- Loot 60 + 60 × strength, half as much again if the stolen goods were won back; a quarter of the bandits still alive join; renown grows with the strength. Battle page: `design-v4/battle4/lair.js`, `lairfx.js`; there and back: `BattleRT.lair`; tests `tests/lair.js`, battles `design-v4/battle4/check/lair.js`.

**Computer rulers** send ships through the same `Trade.advise`, value a Harbor higher in a harbour city, and clear a haven in reach with a small chance each month which grows with its strength, if the troops are there (end of `js/growth-sea.js`). They pay no tribute in advance.

**Measured** (scripted players, 26 December 2026)
- Same goods to the same city, world map, gold per officer-month by sea against by land: 2 steps of road apart ×0.86, 4 ×1.26, 6 ×1.49, 8 ×2.11. Best voyage against best caravan of a realm, median: China map ×1.10 (×1.22 without pirates), world map ×1.40 (×1.51).
- Finished trips of the player on the China map: sea 832 gold a trip, 280 per officer-month, 12 % end with a loss; land 717, 312, 10 %.
- Campaigns won, 24 per style (before in brackets: same seeds, untouched copy): conqueror 67 % (58), trader 71 (75), scholar 67 (58), diplomat 67 (58), mixed 79 (75). Rulers who start with a harbour, trader and mixed, 40 games: 88 % (83).
- Month of the computer rulers: China map 79 to 85 ms, world map 428 to 464 ms.

**Saved games**: `growth.sea` is made on first use from the seed of the game; caravans on their way stay land caravans.
