# Growth, trade and peace: the refined design

This replaces the first proposal (`design-v4/growth/GROWTH.md`) where the two differ. To see how it feels, open **`wire.html`** in a browser: five working screens in both languages. How to build it is in `IMPLEMENTATION.md`; every number is in `data/`.

Your decisions on the first proposal are built in: officers' time instead of orders, a rival's peaceful victory closes one road only, conquest at two thirds, slower computer wars, refuge at most twice, the gear slot is called Relic 秘宝.

---

## 1. What changed, and why

| Weak spot found | Why it happened | What the design does now | Result |
|---|---|---|---|
| **Random play won as often as careful play** | Half the income was taxes, which nobody can get wrong. The last condition of a victory was simply bought with gold. Losing was mostly bad luck. Good choices gained about two years in a campaign of 25. | Taxes are lower, so income comes from decisions. Cities differ and must be used for what they are good at. Neighbouring cities feed each other. Good timing is counted and rewarded. Gold alone no longer finishes a victory: the Year of Trial tests what you built. | §RANDOM |
| **Mixed play was far ahead (78 %)** | It took the best of every road without paying for the breadth. | One-road players get larger bonuses from their milestones. Mixed play gets its own reward, *Two Hands* 文武相济, only if **both** sides are really developed, and its own victory, the *Restoration* 中兴. | §MIXED |
| **Conquerors had five times a trader's soldiers** | More land gave more men without end. | Conquered cities tie down garrisons, long supply weakens far attacks, only so many officers may lead troops, large armies cost pay. Peaceful realms get more from walls, militia, allies and hired men. | §TROOPS |
| **Your start decided too much (31 to 98 %)** | Geography, and no help for the weak. | The game's five difficulty steps now set the time without attacks, envy, a friendly patron, and what the world expects of you. | §STARTS |
| **One peaceful realm in four was destroyed** | No warning, no real defence. | Warnings with both strengths, favours that bring help, militia, just cause, refuge. | §FALL |
| **Rich traders piled up gold; late cities all looked alike** | Too little to buy; everything could be built everywhere. | Great undertakings, celebrations, gear, patronage; treasury limit with alms. A city has one calling, limited room, and buildings cost upkeep. | §GOLD |

And the second half of your request: **the game does the legwork.** One cost panel for everything, an adviser for trade, standing orders for repeated work, a monthly report with at most three questions.

---

## 2. The idea in one paragraph

You decide what each city is for, whom you trust, which chance to take and when to strike. The game counts the timber, finds the way, compares the prices, fills the lists and reminds you. **Deep rules, light hands.** Good judgement pays much more than diligence, and diligence is mostly done for you.

---

## 3. The game does the legwork

### 3.1 One cost panel for everything

Whether you recruit, change troops, forge a sword or raise a wall, the same panel opens (*Muster* in the model).

- It already shows **the largest amount you can do right now**. One tap confirms.
- Move the slider and every material, the gold and the food change with it. The slider has three zones: *in store*, *with my other cities*, *with buying*.
- One line in colour tells you where you stand: everything there (and enough for how many more), **just enough**, enough but on its way, or short, and of what exactly.
- **Missing pieces are made by themselves.** 14 spears needed, 4 in store: the smithy makes 10 from shafts and tips, the tips from iron, the iron from ore. Tap a material to see the chain as a picture.
- If something is still missing, the ways to get it are buttons: bring it over from Xiaopei, buy the rest for 40 gold, trade for it with the nearest horse city, wait four months, or do the 1,100 that are possible.
- *Repeat every month* turns what you just set up into a standing order.

### 3.2 The trade adviser

- Three **best routes now** and two **worth opening**, with a profit range, months, risk and the one reason that matters.
- The chosen route is drawn on the map: open legs green, bandits amber, closed legs red with a lock.
- Tap the lock and you see **who closes the road and what opens it**: raise the port of Guangling, go around, ask Kong Rong to speak for you, send a gift, sign a trade pact. Each with its price and time.
- **It is good, but it can be beaten.** It counts today's visible prices. It does not know which rumour is true, who else is on the road, or that waiting two months would pay. In the simulation §ADVISER.
- **Rumours 传闻** keep their mystery. You see who told it and how often this source was right so far, never whether it is true. An informant can check one for 40 gold. Some lead to treasures, gifted officers or places of legend.

### 3.3 Standing orders 常令 and the monthly report

Keep 40 sets of spears in Xiapi. Refill Guan Yu's men. Send the caravan to Xiangyang again. Each order has stop conditions as small icons (gold low, war nearby, profit too thin). If an order stops, it says why, once.

The **monthly report** asks at most three things that need you, each with its answer buttons. Everything else is one line: "went as usual".

**Orders save work; they never seize a chance.** They ignore cravings, rumours, wishes and tests, and earn no stars of judgement. In the simulation §AUTO.

### 3.4 Officers' time

Officers have **posts** and work every month without a click: governor, engineer, merchant, scholar, envoy, searcher, general. *Assign for me* fills all posts by talent; you change what you like. A free officer can do one extra job a month. There are no order tokens any more.

---

## 4. Cities: use the land

- **Stars.** Every city has up to three stars in six trades: Granary, Emporium, Seat of learning, Forge, Stronghold, Harbour. Luoyang is made for trade and learning, Wuwei for horses and defence. All 220 cities are rated.
- **One calling 定位 per city.** Its own trade yields half as much again and its main building can reach level 5; all others stop at 3 or 4.
- **Supply lines 供应线.** Neighbours feed each other: a Granary and a Harbour feed an Emporium, Forge and Granary feed a Stronghold. Your treaty partners' cities count too, so peace has a place on the map. The **city flower** shows it: six petals for the stars, lines to the neighbours. Tap a petal and see what would change before you decide.
- **Room is short and buildings cost upkeep.** A city can never have everything. Changing your mind costs 18 months.
- **Local gifts 特色.** Every city has one: the horse market of Wuwei, the academy of Luoyang.

---

## 5. Trade

Every city makes one special good (220 in all). Distance raises its price. **Cravings 缺货** double it for some months; **great cravings 大热** triple it, always with a reason: a palace, a wedding, a plague. Selling much lowers the price for a while. That is why no route stays the best. Caravans bring goods home again, and you may keep them in the warehouse until somebody longs for them.

Troops need real equipment: spears, bows, horses, armour, elephants. What your cities lack must come by trade, and that ties the merchant to the general.

---

## 6. Learning

62 techniques. You draw three, take one, keep one for later. New: **insights 融会.** Eighteen pairs of techniques become something greater when you know both. You can **set the question 命题**: pay a quarter more and draw from one school, to complete a pair. Every technique changes a rule and not only a number.

---

## 7. Diplomacy with weight

- **Wishes 所求:** rulers want something real: two herds of horses, grain before winter. Fulfil one and they owe you a **favour 人情**.
- **Favours** are spent like coins: help in a siege, a free road through somebody's land, a good word, a vote.
- **Just cause 名分:** attack a tyrant, somebody who attacked you, or a city in misery, and the world nods. Attack without cause and every ruler thinks less of you; peaceful victories are barred for two years.
- Cities in misery may ask to join a well-loved neighbour.

---

## 8. Good judgement is rewarded 明断

The game notices decisions that **fit the situation**: a craving served in time, a city given the work it was made for, a supply line closed, two techniques united, a wish granted, a wall held against odds, a just war won. Seven stars light a row of lamps and you choose **one of three boons**. Repeating work never gives stars. At most six boons a campaign.

**Two Hands 文武相济.** Progress in war and progress in peace are weighed on two scales. For each step reached on *both* sides, everything your realm yields rises by 7 %, at most five steps, and the higher ones need milestones on a peaceful road. This is the reward for the player who masters both. Somebody who does a little of everything gets nothing from it.

---

## 9. Five roads to victory

| Road | You win by |
|---|---|
| **Conquest 一统** | holding two thirds of the known world; the rest submits |
| **Merchant Realm 富甲天下** | trade profit, trading houses, regions, then the Great Fair |
| **Golden Age 文治之世** | techniques, insights, culture, then the Great Work |
| **Kingly Way 王道** | treaties, favours, votes, order, then the Assembly |
| **Restoration 中兴** (new) | a quarter of the land follows you, merits in war *and* in peace, one peaceful road two thirds walked |

Each road has three milestones. You celebrate them with a feast, and they strengthen what that road lives from. What the world expects depends on your start: a powerful ruler must achieve more than a refugee with one city.

**The Year of Trial 天下大考** ends the four peaceful roads. Four of seven tests come, each announced three months ahead: a siege, cut roads, an embargo, bribery, famine, spies, a rival claim. A **readiness wheel** with seven spokes shows how prepared you are. You send a fitting officer to prepare, or spend a favour, gold or a treasure. Two failures end the trial, and you may try again after 18 months. So the last year is earned, not bought.

Rivals walk the same roads. You can hinder them. If one finishes first, that road closes, and you turn to the nearest other one with everything you have built.

---

## 10. Result of the simulation

`sim.js` plays all six starts (China 190, 200, 208, 221, 257 and the world map) with 36 rulers from every difficulty step, 25 years each. Five kinds of player: *idle*; *random* (any choice); *casual* (always takes the ★ the game suggests); *careful* (weighs what the screen shows); *expert* (also uses rumours, records and pairs, and prepares ahead). The campaigns were not used for tuning. "±" is one standard error; differences under two errors may be chance.

§RESULTS

---

## 11. What only playing can answer

The simulation shows that rules hold together and that good decisions pay. It cannot show whether it is **fun**.

1. Is the monthly rhythm right? The bots make §DECISIONS larger decisions a year.
2. Do people understand supply lines from the city flower alone?
3. Does the adviser feel like help or like a solution?
4. Is the Year of Trial exciting or a chore?
5. Does a real battle give the same balance? In the simulation a battle is one formula, and skill in battle is a setting. The conqueror's results depend on it and must be measured again when the new battles are in.
6. Will a clever player find a trick the bots did not look for?

---

## 12. Questions for you

| # | Question | I recommend |
|---|---|---|
| 1 | **World map:** may victories count only the *known world* (the 48 cities nearest to your first capital)? With all 220, no road can be finished in a sensible time. | Yes. The rest of the world stays reachable for trade and glory. |
| 2 | **Lower passive taxes and upkeep for buildings?** This is the main cure for "anything works", but numbers on the screen become smaller than today. | Yes. |
| 3 | **The fifth road, Restoration 中兴,** for balanced play? | Yes. It is where the mixed player's effort pays off. |
| 4 | **The world expects more of strong starts and less of weak ones** (up to 3.4 times against 0.9)? | Yes, and show it openly at the start. |
| 5 | **A full treasury flows away as alms** (prestige instead of gold)? | Yes. It never happens without a warning. |
| 6 | **Should the ★ stay as good as it is?** A player who always takes it wins about a third of the campaigns. | Yes on Normal. On Easy the ★ could also look at supply lines. |
