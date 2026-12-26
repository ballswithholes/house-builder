# What the numbers on gear mean, and how strong gear may be

Status: built, 26 December 2026. The table is `design-v4/battle4/sheet.js`, the battle rules `design-v4/battle4/gear.js`, the numbers of all 602 pieces come from `design-v4/items/balance.js`. The old numbers can be brought back from the history of the project.

## What I found before the change

- There are **48 different stats** on 602 items. Of the 23 made for battle only **3 do anything in a 3D battle** (War, Attack, Defence), and they are damped so much that good gear hardly shows. Two more work after it (rescue, escape).
- Intellect from gear does nothing in battle. Crit, morale, charge, armour piercing, tactics and movement do nothing either: they were made for the fights in turns, which are shelved.
- 7 stats only work in tournament duels, although they look as if they counted everywhere.
- 4 stats (reach, sow discord, persuade, recruiting) are not on a single item.
- A lower tier does beat a higher one in places: 20 of 30 uncommon treasures and 34 of 44 rare ones are weaker than the best piece one tier below, and so are 10 of 15 rare bows and shields.

## The new list: 24 instead of 48

### In battle

| Stat | What it does | Takes in the old |
|---|---|---|
| **War** 武力 | own blows hit harder, a little more health | |
| **Intellect** 智力 | skills and healing are stronger | |
| **Attack** 攻击 | all damage he does, blows and skills; his men get half | duel damage |
| **Critical chance** 会心率 | how often a blow, a skill or a healing is a critical one | |
| **Critical damage** 会心伤害 | how much harder a critical one is | |
| **Attack speed** 攻速 | he strikes more often | duel speed |
| **Skill power** 技能强度 | skills and ultimate: more damage, healing, shield, longer stuns | |
| **Cooldown** 冷却 | skills and ultimate are ready sooner | tactic hit chance |
| **Piercing** 破甲 | more damage to generals and men with shields | guard break |
| **Charge** 冲锋 | the first blow of a fight and every rush hit harder | first strike |
| **Health** 生命 | more health | duel health |
| **Defense** 防御 | less damage from blows, arrows and skills; his men get half | crit resistance |
| **Block** 招架 | chance to catch a blow or an arrow | duel guard, parry window, counter, counter guard |
| **Recovery** 恢复 | he heals by himself in the fight, and every healing on him is stronger; after the battle more wounded return | rescue |
| **Movement** 行速 | he and his men move faster | mobility, duel step |
| **Morale** 士气 | his soldiers hit harder and stand longer | awe |

### In peace

| Stat | What it does | Takes in the old |
|---|---|---|
| **Escape** 脱身 | harder to capture after a defeat | |
| **Politics** 政治 | city work and envoys | |
| **Renown** 名望 | the ruler's name in the world | fame, virtue |
| **Persuasion** 说服 | alliances, winning officers, talking them over | diplomacy, hiring, persuade, sow discord, search |
| **Works** 兴业 | fields, workshops and town grow faster | land, industry, town |
| **Trade** 交易 | better prices | |
| **Teaching** 教习 | more experience, better drill | training, experience, recruiting |
| **Loyalty** 人心 | officers near him stay loyal | reward, comfort |

### Taken away completely

| Old stat | Items | Why |
|---|---|---|
| Easy ground, hard ground | 5 | only for the old map with squares |
| Weak to fire | 8 | a hidden drawback nobody plans for |
| Frightens horses | 6 | camels get Morale instead |
| Reach | 0 | on no item |
| All minus values (slower blows, slower march) | 45 | "better" should always mean better |

The worth as a present stays, but as a line of its own and not as a stat.

## Rules for every item, old or new

**1. Strength.** Each item has a strength. Tier and rank set it, nothing else (100 = an average legendary):

| Tier | Rank I | Rank II | Rank III | Stats | Power of its own |
|---|---|---|---|---|---|
| Common | 10 | 11 | 12 | 2 | no |
| Uncommon | 18 | 20 | 22 | 3 | no |
| Rare | 36 | 40 | 44 | 3 | some |
| Epic | 62 | 68 | 75 | 4 | always |
| Legendary | 95 | 105 | 120 | 5 | always |

**2. The bands never touch.** The weakest piece of a tier is about 1.3 to 1.6 times as strong as the best piece of the tier below in the same slot.

**3. Every slot has a main stat**, and it alone is already higher than on any piece of a lower tier: weapon Attack, shield Block, bow Critical chance, armour Health, helmet Defense, mount Movement. Treasures have one by purpose: battle, strategist or city.

**4. Type and culture shape the rest.** Swords are quick, axes pierce, lances charge, fans and books strengthen skills, heavy armour gives Health, robes Cooldown. Two pieces of the same tier and rank are equally strong but different.

**5. Slots weigh differently:** weapon 1.0, armour 0.8, treasure 0.7, shield or bow 0.5, helmet 0.5, mount 0.5.

**6. Powers follow the tiers on average.** A power is measured in simulated battles (what it adds to one general's result): rare about 300 to 430, epic about 1,550, legendary about 2,200. Single powers still overlap; only the numbers of rule 1 are guaranteed by the test.

**7. No drawbacks.** The only brake is the requirement: a weapon too heavy for its bearer counts half.

**8. The test refuses it.** Any item outside its band, or any lower tier that beats a higher one in the same slot, makes the test fail.

**9. What a smithy makes is rank I** of its tier and has no power. Ranks II and III and the powers belong to pieces with a name, which have to be found, won or given.

**What a full set is worth** to a general's strength in battle: common about +15 %, uncommon +30 %, rare +70 %, epic +100 %. There are only four legendary pieces; one of them alone gives a weapon hand about +40 %.

### How to add an item

1. Give it a slot, a type, a tier and a rank in `shape.json`: `"id": [rank, second stat, third stat]`. No numbers.
2. `node design-v4/items/balance.js && node tools/gen-items.js`. The numbers follow from tier, rank and type; the check refuses the catalogue if any piece leaves its band.
3. A power goes into `relic-rt.js`; `node design-v4/battle4/check/relics.js` measures it.

## What one point of each stat is worth

Measured with 80 to 120 simulated battles for each stat: six generals against the same six, one side with that stat on everybody. Attack is set to 3.0; an item of strength 60 can therefore carry 20 % Attack or 30 % Critical chance, and both help equally.

| Stat | Worth | Most from all gear | | Stat | Worth | Most from all gear |
|---|---|---|---|---|---|---|
| Attack 1 % | 3.0 | 60 % | | Critical chance 1 % | 1.8 | 35 % |
| Defense 1 % | 3.0 | 70 % | | Piercing 1 % | 1.7 | 60 % |
| Intellect 1 | 2.6 | 30 | | Skill power 1 % | 1.7 | 60 % |
| War 1 | 2.5 | 30 | | Block 1 % | 1.5 | 40 % |
| Health 1 % | 2.4 | 90 % | | Recovery 1 % | 1.3 | 60 % |
| Morale 1 % | 2.1 | 50 % | | Attack speed, Movement 1 % | 0.8 | 60 %, 40 % |
| Cooldown 1 % | 2.0 | 35 % | | Charge 1 % · Critical damage 1 % | 0.6 · 0.4 | 100 % |

Both sides alike except for the gear, open field, 20 battles each:

| Gear | Wins |
|---|---|
| common set against none | 15 of 20 |
| uncommon set against none | 18 of 20 |
| rare set against none | 20 of 20 |
| uncommon against common | 13 of 20 |
| rare against uncommon | 15 of 20 |
| epic against rare | 19 of 20 |

## Health, a stat of every general

Every general is born with Health from 0 to 100, like War and Intellect. It follows from War and from the general's own nature (the same name always gets the same number); about a hundred well-known people have it by their story: Dian Wei 99, Zhou Tai 98, Zhang Fei 95, Guan Yu 94, Zhuge Liang 40, Guo Jia 22. In battle it becomes 60 % to 112 % of 5,200 points, plus 2 % for each level above the fifth, plus gear. It is worked out when needed and not kept in saved games.
