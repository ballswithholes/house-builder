# Battle and levels: the new design

Files: `core.js` (the battle itself, playable by a computer today), `kits.js` (officers' abilities), `bench.js` (tests), `PLAN.md` (how to build it), `SOURCES.md`. Numbers in this document come from those files; if they ever differ, the code is right.

---

## 1. On one page

**The idea.** Up to five officers a side. Each leads one body of troops and plays like a hero: a passive talent, three abilities, one ultimate 必杀. A battle lasts about a minute and a half to three minutes of battle time. There is **one battle with two ways of giving orders**: painted 2D turns, or 3D real time. You can switch at any moment, even while a blade is falling. Nothing moves, heals or resets, because underneath it is the same battle.

**What a field battle feels like**

| Battle time | Real time (3D) | Turns (2D) |
|---|---|---|
| 0:00 | Two armies, a river, three places worth holding: a war drum, a hill, a supply depot. You send your raider to the drum and keep your archers behind your guardian. | The same picture, painted. You draw arrows for each officer and press **Go**. Ten seconds play out in four. |
| 0:20 | First contact. Abilities fly every few seconds. You pull a unit out of a marked circle with a short sprint. | You see the marked circle and who stands in it before you decide. |
| 0:45 | First rout. The beaten unit runs, gathers at its camp and comes back **once**, smaller. | The same. The battle stops by itself only when it matters, for instance when an enemy ultimate is about to hit you. |
| 1:10 | Ultimates are charged. The side that is behind charges faster. | You give a standing order: "Zhou Yu, burn them as soon as Pang Tong has chained them." |
| 1:30 | **The decisive hour 决战时刻**: drums, faster ultimates, harder blows. No battle fizzles out. | The same, in bigger decisions. |
| 1:50 | One army's resolve 军心 breaks. It is over at once. Nobody chases the last twenty men. | The same. |

**Why you want the next one**

- *Every officer is somebody.* 32 famous ones have their own hand-made kit. All other officers, 852 in the game today, get a sensible one from what is already written about them.
- *Every battle moves something:* experience (losing still pays about two thirds), a choice of one reward out of three, a level, a scar, a bond, a captured rival.
- *No wasted time.* If you are 90 % sure to win, the game says so, shows the likely losses and offers to settle it. In the tests that promise held in 98–100 % of cases.
- *Clever beats big.* An army with 80 % of the enemy's men that plays better wins about four battles in five. With equal play it wins about one in six.

**What you must do, and what your officers do alone.** Your officers use small abilities and step out of fire themselves (own initiative 临机; you can switch it off per officer). You decide where to fight, what to hold, whom to hit, and when the ultimates fall. This is what makes turns and real time equally strong (section 3).

---

## 2. Length, goal and ending

| | Skirmish 小战 | Field battle 野战 | Siege 攻城 |
|---|---|---|---|
| Officers a side | 1–3 | 3–5 | 3–5 |
| Aim, battle time | 1–2 min | 1½–3 min | 1½–4½ min |
| Measured, 8 of 10 battles | 1:20–1:55 | 1:31–2:29 | 1:48–3:15 |
| Decisive hour starts at the latest after | 50 s | 120 s | 180 s |
| Time runs out after | 115 s | 240 s | 330 s (the defender wins) |
| Places | one hill | drum, hill, depot | three gates, the keep, the attacker's camp |

In turns, a battle is about 10–18 turns, with the automatic stops about 17 pauses (field). With 10–20 seconds of thinking at each stop that is **4 to 7 minutes**; this is an estimate, not a measurement.

**Army resolve 军心** (0–100, one bar a side, always on screen) decides the battle, not the last man:

- losses: up to 12 for the whole army; a routed unit: 36 × its share of the army; the commander 主将 falls: 4 more
- every place the enemy holds more than you: 0.28 a second (1.5 times that and rising in the decisive hour)
- a gate falls: 9; the attacker's camp burns: 22; a lost duel 单挑: 7

At 0 the army leaves the field and the battle ends **at once**. It also ends if one side has nobody left who could return.

**Three rules against a decided battle**
1. *Rally 重整旗鼓.* A routed unit 溃散 returns once at its camp (after 12 s in a skirmish, 20 s otherwise) with 45 % of its fallen and 85 % of its morale. The second rout is final.
2. *Backs to the river 背水.* Below 30 resolve: attack +15 %.
3. *Behind means angry.* 10 resolve behind: ultimates charge 45 % faster.

These help a little, on purpose. Measured, the side that is behind at half time still wins about one battle in four in the field; stronger help would make the first half pointless.

**Places.** Stand on it with more men than the enemy: about 5 s with one unit, 2½ s with two. *Drum:* ultimates charge 20 % faster. *Hill:* attack +8 % around it. *Depot:* heals slowly. *Keep* (siege): about 11 s, only while no defender stands there; then the city falls. *Camp* (siege): the defender may sally out and burn it.

---

## 3. One battle, two clocks

This is the heart of the design, so here is exactly how it works.

**The battle is one plain list of facts `S`:** place, troops, morale, facing, cooldowns, orders, burning ground, the dice. One function, `step(S, orders)`, moves it on by a tenth of a second. Neither view can change it in any other way.

**The clock stands outside.** `Session` only decides *when* `step` is called.

- **Real time:** ten steps a second. Speed ½, 1 or 2. Pause allowed.
- **Turns:** one turn 回合 is **ten seconds = 100 steps**. While you think, no step is taken. After **Go** the 100 steps play at 2½ times speed. Both sides act at the same time, exactly as in real time. There is no "my turn, your turn".

**Switching in the middle of something**

| Moment | What happens |
|---|---|
| Real time → turns, half-way through a charge | The battle halts at that very step. The charge is an arrow in the painting. After Go it goes on. The first turn is shorter: it runs to the next full ten seconds. |
| Real time → turns while an ultimate is announced | It stays announced: the marked area and the time left are shown. You can still order a sprint. |
| Turns → real time with half-drawn orders | They are carried out at the next step. The rest go on with what they were doing. |
| Any switch | The picture cross-fades in about half a second. Both views read the same `S`, so there is nothing to convert and nothing to load. |

**Proof** (`bench.js` 1): 60 battles, 3,653 switches at random moments, 1,435 times saved and loaded in between. After each of 72,549 steps the battle was identical to the one that was never switched; not one unit jumped.

**Why ten seconds, and why it is fair.** With plain slices, turns would be hopeless: an order every ten seconds against a computer that reacts in one. The first version showed it: the same player won 55 % in real time and **5 %** in turns. Three rules close the gap:

1. *Own initiative 临机.* Officers carry out orders with sense: they use their three abilities, step out of marked areas, and find a new task when the old one is done. The same in both modes. Your order always comes first.
2. *Standing order 预令.* "Ultimate on this enemy as soon as it is charged and in reach."
3. *Automatic stops.* A turn is interrupted when an enemy ultimate that would hit you is announced, your commander falls, a gate or camp falls, or the decisive hour begins.

With them, the same player wins 59 % in real time and 59 % in turns. Giving no orders at all wins 3 %, so neither mode plays itself.

**Rejected:** classic alternating turns with their own rules. Every switch would need a conversion ("this unit has already moved, that one has not"), and each conversion is a jump somebody can exploit.

---

## 4. Rules and formulas

**A unit = one officer + troops.** The number of soldiers drawn is only a picture of `troops / starting troops`.

**From stats to strength** (0–100 stats; level part L = 1 + 2 % per level above 1; training 训练度 part 0.90–1.04)

| Value | Formula | Meaning |
|---|---|---|
| Attack | (50 + War) × L × training × troop type × gear | blows and arms abilities |
| Defence | (55 + 0.65 War + 0.3 Int) × L × training × type × gear | against arms |
| Scheme | (50 + Int) × L | fire, water, confusion |
| Scheme defence | (72 + 0.45 Int + 0.2 Pol) × L | against schemes |
| Care | (50 + 0.65 Pol + 0.35 Int) / 125 × L | healing and shields: this is what governors bring |

**Normal attack, per second:** front × 0.95 % × (attack ÷ defence) × counter × side × ground × kind of battle.

- *Front 正面* = √(own starting troops × average starting troops) × (0.45 + 0.55 × share of men left). Only the front ranks fight: twice the men last twice as long but hit 1.4 times as hard. A unit that lost half its men still hits with 72 %.
- *Counter:* 1.13 against troops you beat, 0.90 against troops that beat you.
- *Side:* flank 1.12, rear 1.30. *Charge* after a run of 2.6 tiles: first hit 1.35 (mounted troops).
- *Kind of battle:* 0.45 / 0.32 / 0.34. One number sets the length of each kind.

**Abilities:** power × (a mix of the caster's front and the target's size) × (attack ÷ defence, or scheme ÷ scheme defence) × rank. One ability never takes more than 16 % of a unit, an ultimate never more than 28 %. **No unit dies from full strength in one blow, and nothing misses by dice.**

**Morale 士气** (starts about 65–85, from training, traits and gear). Down by 1.05 per 1 % of men lost, by fear abilities, and by 5 when a friend routs nearby. Up by healing, orders and enemy routs. Below 25 the unit wavers (−15 % attack). At 0, or below 8 % of the men, it routs.

**Control.** After a stun or confusion a unit is *steady* for 7 s: the next one only slows it. No officer can be chained from one stun into the next.

**Ultimates.** Charge by itself (about 0.85 a second), by dealing and taking losses and by taking places. An ultimate is announced 0.4–1.6 s before it falls, with its area on the ground, so it can be dodged or interrupted. An interrupted one keeps 60 % of its charge.

**Quick March 急行:** every unit can sprint for 1.2 s, every 14 s. It is the answer to a circle on the ground.

**Ground.** Forest: slower, +10 % defence, arrows weaker, burns. Hill: slower, +14 % defence, +8 % attack downhill. River: half speed, −15 % defence; bridges are worth fighting for. Wind spreads fire through woods. Rain halves fire. The map comes from `js/battle-terrain.js`, so a battle near Fancheng still looks like Fancheng.

**Siege.** Three gates; archers and towers shoot from the wall. The attacker breaks a gate or waits for the defender's mistake; the defender may hold, or sally out to burn the camp. When time runs out the city holds.

**Duel 单挑.** Two officers with War 70 or more, close together, once a side per battle. The battle freezes, the existing one-on-one mode (`js/fight-mode.js`, unchanged) runs, and only its result comes back: the loser gets morale −24, silence for 4 s and army resolve −7; the winner morale +12 and ultimate +25. If you do not want to play it, the odds are shown and one throw decides (each point of War is worth 1.8 %).

**After the battle.** Half of the winner's fallen and a quarter of the loser's return as recovered wounded.

---

## 5. Troops and formations

The twelve types of `js/arms.js` keep their names and their counters. The counter is deliberately mild (+13 % / −10 %): it should reward a good match, not decide the battle on the map screen.

| Type | Strong against | Range | Pace | Remark |
|---|---|---|---|---|
| Infantry 步兵 | cavalry | – | normal | cheap wall |
| Cavalry 骑兵 | archers | – | fast | charge |
| Archers 弓兵 | infantry | 4.4 | normal | |
| Crossbows 弩兵 | cavalry | 4.0 | slow | weak against infantry |
| Elephants 象兵 | infantry, cavalry | – | slow | charge, gates ×1.5; fear fire and arrows |
| Rattan armour 藤甲兵 | cavalry | – | normal | arrows −20 %, fire +50 % |
| Legion 军团 | infantry | – | slow | arrow counter does not work on it |
| Horse archers 骑射 | infantry | 3.3 | fast | shoot while riding |
| Cataphracts 重骑 | archers | – | quick | charge |
| Camels 驼骑 | archers, cavalry | – | fast | charge |
| Fierce warriors 猛士 | cavalry | – | normal | hard hitting, thin |
| Maek bowmen 貊弓手 | infantry | 4.6 | normal | longest range |

**Formations 阵形** are small trades, can be changed in battle, and cost 3 s of disorder:
Square 方圆 defence +11 %, attack −7 %, no weak side · Long Snake 长蛇 speed +18 % · Fish Scale 鱼鳞 +4 / +2 % · Crane Wing 鹤翼 +10 % on flanks · Crescent 偃月 attack +9 %, defence −5 % · Arrowhead 锋矢 attack +13 %, defence −10 % · Wild Geese 雁行 area damage −8 % · Yoke 衡轭 defence +8 %, attack −3 %.

**Troop limit.** Today it is 1000 + 40 × War, so a brilliant strategist brings a third of a warrior's men and dies first. Proposed: **1900 + 17 × War + 13 × best stat**. Lu Bu keeps about what he has, Zhuge Liang rises from about 2,500 to about 3,800. The balance tests use this formula.

---

## 6. The officers

### 6.1 Every officer gets a kit

`kitOf(officer)` builds it from data the game already has; the same officer always gets the same kit.

| Part | Comes from |
|---|---|
| Role (one of eight) | stats + troop type + traits |
| Passive | the officer's own traits (22 in `js/traits.js`) |
| Abilities 1 and 2 | the role |
| Ability 3 | the role, or a neighbouring role |
| Ultimate | the officer's existing signature (`js/specials-data.js`: about 890 names, 18 kinds): **all names stay** |
| Strength | the stats; the level gives the rank |
| Manner in battle | temper from `js/voice.js`: how eagerly the officer takes risks on own initiative (*not in the core yet*) |

### 6.2 The eight roles

| Role | Job | Abilities | Deputy gives |
|---|---|---|---|
| **Vanguard 先锋** | opens the line, chases | Break Through 突破 (11 s), Press On 乘势 (13 s), Ride Down 追亡逐北 (10 s) | Faster and a little harder for 4 s |
| **Champion 猛将** | beats single officers, sweeps | Heavy Blow 重斩 (9 s), Great Sweep 横扫 (11 s), Challenge 搦战 (16 s) | One extra blow |
| **Guardian 铁卫** | takes the blows, holds places | Shield Wall 盾墙 (13 s), Battle Cry 断喝 (14 s), Shield Slam 盾击 (12 s) | A shield, and control is shaken off |
| **Marksman 神射** | far damage in lines and areas | Piercing Shot 贯甲箭 (10 s), Arrow Rain 箭雨 (13 s), Fall Back 且战且退 (15 s) | Slows an area |
| **Raider 游骑** | comes from the side, burns, vanishes | Hit and Run 掠击 (9 s), Burn Supplies 劫粮 (15 s), Vanish 遁形 (16 s) | A sprint |
| **Strategist 谋士** | fire, confusion, false reports | Fire Attack 火计 (11 s), Confusion 混乱 (16 s), False Report 伪报 (14 s) | Weakens an area |
| **Commander 统帅** | makes everyone nearby better | Order: Attack! 令：进击 (14 s), Order: Stand! 令：坚守 (15 s), Focused Assault 合围 (11 s) | Friends nearby fight better |
| **Steward 能臣** | heals, supplies, steadies | Relief 救援 (9 s), Supply Point 粮台 (18 s), Steady Words 安抚 (16 s) | Heals the own unit |

Per battle with real officers of the game each role wins 48–55 % (section 11).

### 6.3 Use for everyone: deputies 副将

Any officer may ride along as **deputy** of a leader: +4 % attack and defence and **one extra order**, usable every 36 s, from the deputy's role (a steward bandages, a raider scouts, a guardian closes the shields). So a weak general, a young officer or a governor on a visit always has a job and gains experience. In the test an army whose leaders had deputies from the 115 weakest officers won 59 % against the same army without.

### 6.4 Existing system → new system

18 tactics 战法 become the effects inside the abilities; combos 合击 of `js/combos.js` become duo attacks (section 7.5); gear bonuses of `js/items.js` are passed in as `gear`; the eight defender postures and the encounters of `js/battle-events.js` become starting situations (who stands where, who acts first, what burns).

---

## 7. Levels

### 7.1 One level for peace and war

One number, `level`, one `exp`. Battles, governing, research and diplomacy all feed it. **Battle choices come at 4, 8, 12, 16, 20; civil choices at 2, 6, 10, 14, 18.** They never compete, so a governor who must fight is not useless and a warrior who must govern is not a clown. The list of civil choices belongs to the growth design (`design-v4/growth/`); this side only reserves the levels.

| Level | Exp in total | What it opens |
|---|---|---|
| 1 | 0 | abilities 1 and 2; the signature in its *first form 初式* (60 %) |
| 2 | 80 | civil choice |
| 3 | 200 | **ability 3** |
| 4 | 360 | battle choice: *Swift Hand* (ability 1 returns 18 % sooner) or *Heavy Hand* (+16 %) |
| 5 | 560 | **the full ultimate** |
| 6 | 800 | rank 2 (all abilities +7 %) · civil choice |
| 7 | 1,080 | +1 on a stat of your choice |
| 8 | 1,400 | battle choice: *Wide Reach* (ability 2 reaches 22 % further) or *Long Breath* (lasts 22 % longer) |
| 9 | 1,760 | +1 stat |
| 10 | 2,160 | civil choice · **the title of a veteran 宿将**: the old top level |
| 11 | 2,600 | rank 3 |
| 12 | 3,080 | battle choice: *Fierce* (attack +5 %), *Iron* (defence +5 %) or *Wise* (schemes and care +5 %) |
| 13 | 3,600 | +1 stat |
| 14 | 4,160 | civil choice |
| 15 | 4,760 | +1 stat |
| 16 | 5,400 | battle choice: *Ready* (ultimate charges 18 % faster) or *Grand* (+16 %) |
| 17 | 6,080 | rank 4 |
| 18 | 6,800 | civil choice |
| 19 | 7,560 | +1 stat |
| 20 | 8,360 | **legend**: *of the Field* (attack and defence +4 %) or *of the Mind* (abilities and ultimate 8 % sooner) |

Each level also gives +2 % attack and defence. Levels 1–10 need exactly what they need today, so nobody loses a level. **"Choose for me"** takes a recommended pick for the role; choices can be redone in a city for gold.

A level is worth something but never decides alone: two levels more win about 60 %, five levels more about 85 %.

### 7.2 Experience

- Base 45 / 80 / 100 (skirmish / field / siege) × strength of the enemy (0.4–1.6) × own deeds (0.85–1.17). Healing, holding places and breaking spells count as deeds. The loser gets 65 %. At most 240 a battle, as today.
- Easy wins pay little, hard defeats pay well. Farming weak neighbours is not worth it.
- Fighting only: level 3 after 3 battles, 5 after 8, 10 after about 30, 20 after about 120. With civil work beside it, a leading officer should reach 15–20 in a long campaign.

### 7.3 Nobody is left behind

- *Starting level by fame:* best stat 90+ starts at level 5, 80+ at 4, others at 1–3. Lu Bu has his full ultimate in the first battle.
- *Learning from the old:* an officer three or more levels below the best one in the same army gets 1.5 times the experience; twice with a master-pupil bond 师徒.
- *Deputies* get 60 % of a leader's experience.
- *New recruits* late in a campaign start two levels below the average of your five best.

### 7.4 Something at stake

| What | When | Effect |
|---|---|---|
| Wounded 负伤 | final rout, one in four | 1–3 months of rest or 80 % strength |
| Scar 伤疤 | one wound in four | permanent, **with an up side and a down side** ("One Eye": range −5 %, morale +8 at the start). At most two. |
| Captured 俘虏 | final rout while surrounded; more likely the more enemies stood around | recruit, ransom, release (relations rise) or execute (relations fall for years) |
| Death | old age, execution; in battle only with the setting "Death in battle" | see `PLAN.md`, decisions |

A lost battle hurts and still gives: experience, a chance for a scar with a story, and a *grudge* bond 宿敌 that pays out in the rematch.

### 7.5 Bonds

The game's bonds (`G.bonds`) enter the battle: sworn brothers 结义, kin 亲族, couples 夫妻 and friends 知己 within 4 tiles: attack and defence +4 %. If one of them routs, the other is *furious* for 8 s (attack +15 %, cannot be ordered to retreat). If both ultimates are charged and both are close: a **duo attack 合击**, one picture, both effects, 20 % stronger. Feuds 不和: no shared auras. Fighting side by side builds bonds: three battles won together for a friendship.

### 7.6 Gear and rarity

Common, epic, legendary. Common gives numbers (+3 to +5 %). Epic gives a number and a *condition* ("+10 % at a river"). **A legendary changes an ability and is tied to its history:** the Green Dragon blade lengthens Guan Yu's ultimate line by a tile and gives others only its number. One weapon, one mount, one treasure. The sum of all gear stays below +15 % (`js/items.js` has the pieces).

### 7.7 The end of a battle (under ten seconds, skippable)

1. The deciding moment as a still picture with one line: "Zhou Yu's fire at the ford".
2. Experience bars; level-ups glow. The choice can wait until later.
3. **Pick one of three** (from your third battle on): for instance a weapon from the field, 600 captured men, or a prisoner's trust. Three different *kinds* every time.
4. Up to three optional feats, announced before the battle ("hold the drum for a minute", "win without losing the commander"). Fulfilled ones improve the three offers. Missing one costs nothing.

---

## 8. The 32 hand-made kits

How to read: *(pause; shape and size in tiles)*. "dmg 8" is the power in percent of a unit at equal stats before the kind-of-battle factor; "s" = scheme. The tuning factor of each kit (`TUNE` in `kits.js`) comes on top. Tested with equal stats, so a kit is a *style*, not a rank; fame shows in the stats.

### Shu 蜀

**Guan Yu 关羽** · Champion · 骑兵  
*Beard of Fire 美髯公*: Every fourth attack also cuts morale; enemies close by fight 3 % worse.  
1 **Through the Passes 过关斩将** (11 s; charge 4): dmg 8, expose 3 s.  
2 **Drag the Blade 拖刀计** (12 s; cone 2.4): dmg 8.5 (+35 % if exposed).  
3 **For Honour 义薄云天** (16 s; one friend, 5): shield 6 4 s, morale +6; self: speed +40 % 3 s.  
★ **Green Dragon Crescent Slash 青龙偃月斩** (line 5; announced 1.2 s): dmg 18.5 (+20 % if exposed), morale -12. *A blade of green light cuts a line of 5 tiles.*

**Zhang Fei 张飞** · Guardian · 骑兵  
*Hold the Bridge 据水断桥*: Stronger when no friend is near; men who attack him in melee get hurt.  
1 **Serpent Thrust 蛇矛突刺** (9 s; line 2.8): dmg 9, pin 1 s.  
2 **Come and Die! 决一死战** (14 s; around self 2.6): taunt 2.2 s; self: defence +22 % 5 s.  
3 **Drunken Fury 酒后狂怒** (15 s; self): self: attack +28 % 5 s, unstoppable 1 s.  
★ **Roar at Changban 长坂怒吼** (around self 3.4; announced 1.0 s): dmg 7, stun 1.6 s, morale -20, push 1.2, attack -15 % 4 s. *One shout stops an army.*

**Zhao Yun 赵云** · Vanguard · 骑兵  
*All Courage 一身是胆*: Below 40 % troops: faster, harder, tougher.  
1 **Lone Rider 单骑冲阵** (8 s; ride through 3.6): dmg 6.  
2 **Hundred Birds 百鸟朝凤** (11 s; cone 2.2): dmg 8.5, slow 25 % 2 s.  
3 **Save the Child 怀中救主** (16 s; one friend, 5): shield 7.5 4 s, cleanse; self: unstoppable 1.5 s, speed +35 % 3 s.  
★ **Seven In, Seven Out 七进七出** (ride through 6.5; announced 0.7 s): dmg 15.5, morale -9; self: unstoppable 3 s, defence +25 % 4 s. *Cuts straight through everything for 6.5 tiles; cannot be stopped.*

**Zhuge Liang 诸葛亮** · Strategist · 弩兵  
*Sleeping Dragon 卧龙*: Abilities return 6 % sooner; his fires burn 25 % hotter.  
1 **Fire at Bowang 火烧博望** (11 s; circle 1.6, range 6): dmg 6.5s; fire 5 s.  
2 **Stone Sentinel Maze 八阵图** (16 s; circle 2, range 5.5): slow 35 % 4 s, silence 1.8 s.  
3 **Empty City 空城计** (17 s; one friend, 5): shield 8 4 s, cleanse; enemies near: attack -20 % 4 s.  
★ **Borrow the East Wind 借东风** (circle 2.6, range 7.5; announced 1.4 s): dmg 10s, morale -8; fire 8 s; turns the wind. *Turns the wind toward the enemy and sets a wide fire.*

**Huang Zhong 黄忠** · Marksman · 弓兵  
*Old but Strong 老当益壮*: Attack grows by 2 % every 10 s of battle, up to 8 %.  
1 **Willow Leaf Shot 穿杨箭** (9 s; line 7): dmg 8.5 (+35 % if under 40 %).  
2 **Covering Volley 连珠箭** (13 s; circle 1.7, range 5.5): dmg 6, pin 1 s.  
3 **Dingjun Charge 定军山** (15 s; charge 4): dmg 7.5, stun 0.8 s.  
★ **Pierce a Willow at a Hundred Paces 百步穿杨** (line 10; announced 1.4 s): dmg 20 (+35 % if under 40 %), morale -10. *One arrow across half the field.*

**Ma Chao 马超** · Vanguard · 骑兵  
*Ma the Splendid 锦马超*: Charges hit 35 % harder.  
1 **Western Gallop 西凉突骑** (10 s; charge 5): dmg 9, push 0.8.  
2 **Lion Helm 狮盔兽带** (14 s; self): self: speed +35 % 5 s, defence +18 % 5 s.  
3 **Vengeance 雪恨** (10 s; one enemy, 1.8): dmg 9 (+60 % if under 40 %).  
★ **General of Divine Might 神威天将军** (charge 7; announced 0.8 s): dmg 17, push 1.5, stun 0.9 s. *A charge of 7 tiles that throws the line apart.*

**Liu Bei 刘备** · Steward · 步兵  
*Humane Ruler 仁德*: Friends nearby stand firmer and recover morale.  
1 **Share the Hardship 同甘共苦** (9 s; one friend, 4.5): heal 7, defence +10 % 4 s.  
2 **Twin Swords 雌雄双剑** (10 s; cone 2): dmg 8, attack -12 % 4 s.  
3 **Carry the People 携民渡江** (17 s; friends 3.6): speed +22 % 5 s, cleanse, morale +6.  
★ **Peach Garden Oath 桃园之誓** (friends 6; announced 0.7 s): heal 9, morale +18, attack +16 % 7 s. *Heals, lifts and drives the whole army.*

**Pang Tong 庞统** · Strategist · 弓兵  
*Fledgling Phoenix 凤雏*: His control lasts 18 % longer.  
1 **Chained Ships 铁索连舟** (14 s; circle 1.9, range 5.5): pin 1.6 s, slow 25 % 4 s.  
2 **Phoenix Fire 凤火** (11 s; circle 1.4, range 5.5): dmg 9s (+30 % if pinned).  
3 **Three Plans 上中下策** (14 s; one friend, 5): pauses -5 s, attack +15 % 5 s.  
★ **Chain Stratagem 连环计** (circle 2.6, range 6.5; announced 1.2 s): confuse 1.8 s, dmg 10s, morale -9. *The whole group turns on itself.*

### Wei 魏

**Cao Cao 曹操** · Commander · 骑兵  
*Hero of Chaos 乱世之奸雄*: Friends nearby hit 5 % harder; his ultimate charges faster.  
1 **Sword of Heaven 倚天剑** (10 s; one enemy, 3): dmg 9, expose 5 s.  
2 **Plum Trees Ahead 望梅止渴** (15 s; friends 4): speed +22 % 5 s, attack +12 % 5 s.  
3 **Better I Betray 宁我负人** (18 s; self): self: unstoppable 2 s, shield 8 5 s; enemies near: morale -6.  
★ **All Under Heaven Returns 天下归心** (friends 6; announced 0.8 s): attack +24 % 8 s, pauses -4 s, morale +10. *The whole army strikes at once.*

**Xiahou Dun 夏侯惇** · Guardian · 步兵  
*One Eye 独目*: The worse his wounds, the harder he fights.  
1 **Unbending 刚烈** (9 s; one enemy, 1.7): dmg 8.5, attack -18 % 4 s.  
2 **Stand with Me 同袍** (13 s; friends 2.8): shield 5 5 s; self: defence +15 % 5 s.  
3 **No Step Back 死战不退** (14 s; around self 2.2): taunt 2 s, dmg 3.  
★ **Swallow the Eye 拔矢啖睛** (around self 2.6; announced 0.9 s): dmg 11.5, morale -12; self: shield 13 6 s, attack +20 % 6 s. *Horror for the enemy, a second life for him.*

**Dian Wei 典韦** · Guardian · 步兵  
*Bodyguard 古之恶来*: Takes 18 % of the blows meant for friends within 2.6 tiles.  
1 **Twin Halberds 双戟** (9 s; cone 2.1): dmg 9, slow 20 % 2 s.  
2 **Throwing Halberds 飞戟** (12 s; one enemy, 4.2): dmg 5.5, stun 1 s.  
3 **Hold the Gate 死守辕门** (15 s; self): self: defence +35 % 4 s, unstoppable 2 s.  
★ **Twin Halberds Guard the Lord 双戟护主** (friends 3.6; announced 0.4 s): shield 12 6 s, defence +12 % 6 s; self: attack +25 % 6 s; enemies near: push 1.6, taunt 1.5 s. *Throws the enemy back and covers every friend nearby.*

**Sima Yi 司马懿** · Strategist · 弩兵  
*Patience 隐忍*: Schemes grow by 2 % every 10 s, up to 12 %.  
1 **Feigned Illness 诈病** (16 s; self): self: shield 9 5 s, pauses -2 s; enemies near: attack -15 % 4 s.  
2 **Cold Reading 洞烛** (11 s; cone 3.4): dmg 8s, defence -15 % 4 s.  
3 **Cut the Supply Road 断粮道** (14 s; circle 1.8, range 6): slow 35 % 4 s, morale -8.  
★ **Eagle's Gaze, Wolf's Backward Glance 鹰视狼顾** (circle 2.6, range 7; announced 1.2 s): dmg 12.5s (+50 % if under 40 %), silence 2.5 s, morale -8. *Waits, sees, ends it: strongest late in a battle.*

**Zhang Liao 张辽** · Vanguard · 骑兵  
*Children Stop Crying 止啼*: Morale damage +45 %; first blows hit 20 % harder.  
1 **Night Raid 夜袭** (10 s; charge 4.4): dmg 8.5, morale -5.  
2 **Call Out My Name 通名搦战** (13 s; around self 2.3): attack -16 % 4 s, morale -5.  
3 **Back for the Others 突围救众** (16 s; friends 3): speed +30 % 4 s, cleanse; self: defence +15 % 4 s.  
★ **Eight Hundred at Hefei 威震逍遥津** (ride through 7; announced 0.8 s): dmg 12, morale -20, attack -18 % 5 s. *Eight hundred riders, a hundred thousand running.*

**Guo Jia 郭嘉** · Strategist · 弓兵  
*Ten Victories 十胜十败*: Schemes +6 %, abilities return 5 % sooner.  
1 **Read the Enemy 料敌** (10 s; circle 1.7, range 6): dmg 7s, expose 5 s.  
2 **Sow Discord 离间** (15 s; one enemy, 5.5): confuse 2 s, defence -12 % 5 s.  
3 **Light March 轻兵兼道** (13 s; one friend, 6): speed +45 % 4 s, pauses -3 s.  
★ **Speed Is the Essence of War 兵贵神速** (friends 6; announced 0.4 s): speed +35 % 7 s, pauses -8 s, attack +20 % 8 s, morale +8. *Everyone acts again.*

**Xun Yu 荀彧** · Steward · 步兵  
*Supplies Never Stop 足兵足食*: Healing +10 %; friends nearby recover slowly.  
1 **Fresh Troops 补员** (9 s; one friend, 5): heal 7.  
2 **Fortified Camp 营垒** (18 s; circle 2.1, range 4.5): fort 8 s (defence +15 %).  
3 **Tiger against Wolf 驱虎吞狼** (15 s; one enemy, 5.5): confuse 1.8 s, morale -4.  
★ **Talent Fit for a King 王佐之才** (friends 6; announced 0.5 s): heal 10, cleanse, ultimate +14, morale +10. *Heals the army and brings every ultimate closer.*

### Wu 吴

**Sun Ce 孙策** · Vanguard · 骑兵  
*Little Conqueror 小霸王*: Every enemy routed near him makes him stronger.  
1 **First over the River 横江** (9 s; charge 4): dmg 8.5, slow 20 % 2 s.  
2 **Hegemon's Grip 霸王之握** (13 s; one enemy, 1.8): dmg 8, stun 1 s.  
3 **Follow Me! 随我来** (15 s; friends 3): speed +25 % 4 s, attack +12 % 5 s.  
★ **Hegemon's Charge 霸王冲阵** (charge 6; announced 0.8 s): dmg 18, push 1.2; self: attack +20 % 6 s. *One charge, then he keeps fighting harder.*

**Zhou Yu 周瑜** · Strategist · 弓兵  
*The Tune Went Wrong 曲有误*: His fires burn 35 % hotter; stronger near water.  
1 **Fire Ship 火船** (11 s; line 6): dmg 5.5s; fire 5 s.  
2 **Bitter Flesh 苦肉计** (15 s; one friend, 5): attack +22 % 5 s, speed +15 % 5 s.  
3 **Song of the Long River 长河吟** (14 s; circle 1.8, range 5.5): morale -9, slow 30 % 4 s.  
★ **Red Cliffs Hellfire 赤壁业火** (circle 2.6, range 7; announced 1.6 s): dmg 10s (+30 % if pinned), morale -9; fire 9 s. *The great fire. Terrible after "Chained Ships".*

**Gan Ning 甘宁** · Raider · 步兵  
*Bells and Silk Sails 锦帆铃声*: Fast, at home on water, takes points quickly.  
1 **Boarding 跳帮** (9 s; ride through 3.6): dmg 7.5, expose 3 s.  
2 **Bells in the Dark 夜铃** (13 s; around self 2.3): morale -7, slow 25 % 3 s.  
3 **Fearless 无畏** (15 s; self): self: unstoppable 1.5 s, speed +30 % 4 s, attack +18 % 4 s.  
★ **Hundred Riders Raid the Camp 百骑劫营** (circle 2.2, range 6; announced 1.0 s): dmg 12.5, morale -14; fire 5 s; jumps there. *Appears in the middle of the enemy and leaves fire behind.*

**Lu Xun 陆逊** · Strategist · 弓兵  
*Bear the Shame 忍辱负重*: Each ability used makes the next scheme 7 % stronger (3 times), until his ultimate.  
1 **Camp Fires 火烧连营** (11 s; circle 1.5, range 6): dmg 6s; fire 6 s.  
2 **Yielding Ground 以退为进** (15 s; leap back 3): slow 40 % 3 s; self: shield 6 4 s.  
3 **White Robes 白衣渡江** (14 s; one friend, 5): speed +35 % 4 s, attack +18 % 4 s.  
★ **Seven Hundred Li of Fire 火烧七百里** (line 9; announced 1.3 s): dmg 10s (+35 % if burning), morale -9; fire 8 s. *A burning line 9 tiles long.*

### Other lords and people of China 群雄

**Lu Bu 吕布** · Champion · 骑兵  
*Lu Bu among Men 人中吕布*: Hits harder, and hardest alone.  
1 **Sky Piercer 方天画戟** (9 s; cone 2.3): dmg 9.5.  
2 **Red Hare 赤兔** (11 s; charge 5): dmg 6.5, push 0.6.  
3 **One against Three 战三英** (16 s; self): self: unstoppable 2 s, defence +22 % 5 s, attack +10 % 5 s.  
★ **Peerless Under Heaven 天下无双** (around self 2.9; announced 1.2 s): dmg 17, morale -14, expose 4 s. *Everything around him falls.*

**Diao Chan 貂蝉** · Steward · 弓兵  
*The Moon Hides 闭月*: Enemies near her fight 7 % worse; her control lasts longer.  
1 **Turning Sleeves 回袖** (10 s; cone 3.2): dmg 5s, attack -18 % 4 s.  
2 **Song of Parting 离歌** (10 s; one friend, 5): heal 5.5, attack +15 % 5 s.  
3 **Two Promises 一女二许** (15 s; one enemy, 5): confuse 2 s, morale -5.  
★ **The Phoenix Pavilion 凤仪亭** (circle 2.5, range 6; announced 1.0 s): confuse 2.2 s, attack -20 % 6 s, morale -8; friends: morale +8. *Two officers, one garden, no army left.*

**Hua Tuo 华佗** · Steward · 步兵  
*Divine Physician 神医*: Healing +12 %.  
1 **Scrape the Bone 刮骨疗毒** (8 s; one friend, 4.5): heal 8.5, cleanse.  
2 **Numbing Powder 麻沸散** (15 s; circle 1.6, range 5): stun 1.2 s, slow 30 % 3 s.  
3 **Five Animals 五禽戏** (15 s; friends 3.6): speed +20 % 5 s, defence +12 % 5 s.  
★ **Return to Life 妙手回春** (friends 5; announced 0.7 s): heal 17, cleanse, morale +10. *The biggest heal in the game.*

**Zhurong 祝融** · Raider · 藤甲兵  
*Child of the Fire God 火神之裔*: Fire hardly touches her; at home in the woods.  
1 **Flying Knives 飞刀** (8 s; line 4.6): dmg 7.5, burn 4 s.  
2 **Ride the Beast 驱兽** (13 s; charge 4): dmg 7, push 1.  
3 **Snare 套索** (14 s; one enemy, 4): pin 1.8 s, pull 1.5.  
★ **Fire God's Flying Knives 火神飞刀** (cone 4.2; announced 0.9 s): dmg 13, burn 6 s, morale -8. *A fan of fire 4 tiles deep.*

### The wide world 天下

**Himiko 卑弥呼** · Strategist · 貊弓手 · Yamatai (Wa)  
*Spirit Way 鬼道*: Friends nearby recover morale; control lasts longer.  
1 **Hundred Mirrors 铜镜百枚** (11 s; circle 1.7, range 5.5): dmg 7.5s, attack -12 % 4 s.  
2 **Seclusion 深居** (15 s; one friend, 5): shield 8.5 5 s.  
3 **Burnt Bone Oracle 灼骨占卜** (16 s; friends 4): pauses -3.5 s, morale +5.  
★ **Spirit Way Bewilders the Masses 鬼道惑众** (circle 2.7, range 6.5; announced 1.2 s): confuse 1.8 s, dmg 9.5s, morale -12. *The enemy kneels, or runs.*

**Kebineng 轲比能** · Raider · 骑射 · Xianbei  
*Shoot from the Saddle 且骑且射*: Shoots while riding; +10 % damage while moving.  
1 **Feigned Retreat 佯退** (11 s; leap back 4): slow 30 % 3 s, expose 4 s; self: attack +14 % 4 s.  
2 **Circle of Riders 环射** (11 s; around self 3.6): dmg 7.  
3 **Whistling Arrow 鸣镝** (12 s; one enemy, 5): dmg 6, expose 6 s.  
★ **A Hundred Thousand Archers 控弦十万** (circle 2.7, range 7; announced 1.3 s): dmg 14, slow 35 % 4 s, morale -9. *The sky goes dark.*

**Ardashir I 阿尔达希尔** · Commander · 重骑 · Persis / Persia  
*King of Kings 万王之王*: Friends stand firmer, enemies near him fight worse.  
1 **Cataphract Wedge 具装楔阵** (12 s; charge 3.6): dmg 8, push 1.  
2 **Sacred Flame 圣火** (15 s; friends 3.6): morale +8, attack +14 % 6 s.  
3 **Royal Guard 近卫** (16 s; self): self: shield 10 6 s.  
★ **Hormozgan 霍尔木兹甘** (charge 5.5; announced 0.9 s): dmg 15, morale -12; friends: attack +16 % 7 s, defence +10 % 7 s. *The king charges and the army follows.*

**Septimius Severus 塞维鲁** · Commander · 军团 · Rome  
*Enrich the Soldiers 厚养军士*: Well paid legions do not run.  
1 **Pila! 投枪** (10 s; cone 3.2): dmg 7.5, defence -12 % 4 s.  
2 **Testudo 龟甲阵** (15 s; friends 2.8): defence +24 % 5 s; self: shield 5 5 s.  
3 **Field Works 营造** (18 s; circle 2, range 4): fort 8 s (defence +18 %).  
★ **Danube Legions 多瑙军团** (friends 5; announced 0.7 s): shield 8 7 s, attack +20 % 8 s, morale +10. *Whoever has the legions has the world.*

**Karikala 迦梨迦罗** · Guardian · 象兵 · Chola  
*Builder of the Kaveri Dam 高韦里之堤*: Stronger on every point he holds.  
1 **Elephant Push 象阵推进** (11 s; charge 3): dmg 10, push 1.6.  
2 **Trumpet 象鸣** (13 s; around self 2.5): dmg 4, morale -7, taunt 1.8 s.  
3 **Dam 筑堤** (16 s; friends 2.8): shield 5.5 6 s.  
★ **Battle of Venni 文尼之战** (cone 3.4; announced 1.0 s): dmg 14, push 1.8, stun 1 s. *Eleven kings, one morning.*

**Fionn mac Cumhaill 芬恩** · Champion · 猛士 · Eriu  
*Salmon of Knowledge 智慧之鲑*: Abilities return 8 % sooner; at home in the woods.  
1 **Spear of the Hunt 猎矛** (9 s; one enemy, 4): dmg 8.5, expose 4 s.  
2 **Hounds 猎犬** (12 s; charge 3.6): dmg 6, pin 1 s.  
3 **Fianna! 菲安纳** (15 s; friends 3): attack +14 % 5 s, speed +15 % 5 s.  
★ **Spear of the Fianna 菲安纳之矛** (line 6; announced 1.0 s): dmg 18.5 (+25 % if exposed), morale -10. *One throw along the whole line.*

**Cniva 克尼瓦** · Raider · 猛士 · Goths  
*King of the Marsh 沼泽之王*: Woods, hills and first blows belong to him.  
1 **Out of the Reeds 苇中伏** (9 s; charge 3.8): dmg 8.5, slow 30 % 2.5 s.  
2 **False Camp 空营** (14 s; circle 1.7, range 5): pin 1.4 s, morale -6.  
3 **War Song 战歌** (14 s; self): self: attack +22 % 5 s, speed +20 % 5 s.  
★ **Ambush in the Marsh 沼泽伏兵** (circle 2.5, range 6; announced 1.2 s): dmg 12, slow 50 % 4 s, defence -18 % 5 s. *Even emperors sink here.*

**al-Zabba 扎芭** · Steward · 驼骑 · Arab lands  
*Queen of the Desert 沙漠女王*: Quick, and her ultimate charges faster.  
1 **Caravan of Gifts 厚礼** (9 s; one friend, 4.5): heal 5.5, speed +20 % 4 s.  
2 **Poisoned Welcome 毒酒** (13 s; circle 1.7, range 5): burn 5 s, attack -15 % 5 s.  
3 **Sand Veil 沙幕** (16 s; friends 3.4): defence +18 % 4 s, speed +20 % 4 s.  
★ **The False Wedding 诈婚之宴** (circle 2.4, range 5.5; announced 1.0 s): dmg 10s, silence 3 s, morale -10, burn 5 s. *Nobody at the table can give an order.*

**Trieu Thi Trinh 赵氏贞** · Vanguard · 象兵 · Jiaozhi  
*Ride the Storm 乘风破浪*: Friends nearby are faster; her charge hits harder.  
1 **White Tusk 白牙** (11 s; charge 3.6): dmg 11, push 1.2.  
2 **Golden Tunic 金甲** (14 s; self): self: defence +25 % 5 s, unstoppable 1.5 s.  
3 **Drum of the Hills 九真鼓** (15 s; friends 3.4): attack +13 % 5 s, morale +6.  
★ **Elephant Breaks the Array 乘象破阵** (charge 5.5; announced 0.9 s): dmg 15.5, push 1.6, stun 0.9 s. *Straight through the middle.*

---

## 9. The computer player

- It uses the **same orders, the same knowledge and the same rules** as you. Difficulty never adds troops or damage.
- Every few ticks it gives each officer the most valuable thing to do: how many are hit, who is weak, who is about to use an ultimate, which place is free, who beats whom. All in `aiThink`, without touching the battle, so it can also advise the player ("What would you do?").

| Level | Thinks every | Sees an ultimate after | Steps out | Places |
|---|---|---|---|---|
| Easy 初级 | 2.5 s | – | rarely | half-hearted |
| Normal 中级 | 1.3 s | 0.4 s | every second time | yes |
| Hard 高级 | 0.7 s | 0.2 s | nearly always | first |

- *Fair play:* it does not waste or stack stuns on a steady unit. *(On paper:* on easy, no hunt for your commander before the decisive hour.)
- *Personality:* temper decides who charges, who waits, who accepts a duel. A commander's plan (hold, trap, rush, raid) is chosen at the start and **told by the scout**, so the player can answer it. *(On paper, not in the core yet.)*
- Battles between computer rulers can run through the same core (35–44 ms each on this computer), so the world follows the same rules as you.

**Quick resolve 委任.** The same battle is played nine times in the background with the computer leading both sides. At 90 % or more the button appears: "Certain victory: about 640 men lost. Settle it?" Below that the game says nothing certain and you may still delegate. Nothing hidden: hovering shows the chance and the three main reasons.

---

## 10. Controls, picture, speed

### Controls

| | Mouse | Keyboard | Touch |
|---|---|---|---|
| Choose officer | click; drag a frame for several | 1–5, Tab for the next, 0 for all | tap the officer, or the portrait at the edge |
| Go / attack / hold a place | right click on ground / enemy / place | – | tap the target |
| Ability | click the button, then the target | Q W E, ultimate R, deputy D | drag from the button to the target; let go over ✕ to cancel |
| Quick cast (option) | – | key uses it under the pointer | tap = best target |
| Quick March | double right click | Shift + right click | double tap on the ground |
| Standing order | right click on the ultimate, then the enemy | Alt + R | hold the ultimate, then tap the enemy |
| Queue | Ctrl + right click | Ctrl | second finger down |
| Hold / formation / own initiative | buttons | S / F / A | buttons in the officer's card |
| Pause, or **Go** in turns | button | Space | big button, bottom right |
| Switch view | button | V | button, top right |
| Undo (turns) | button | Z | button |

Rules: every action needs at most two touches; buttons at least 48 px; everything can be cancelled before release; nothing exists only on hover; keys can be changed.

### Readable first

1. **One loudest thing.** Only ultimates may darken the field, shake the camera or slow time (at most 0.6 s, once every 8 s, can be switched off). Small abilities have a third of the brightness.
2. **What will hit you is always visible.** Enemy areas are warm with a filling edge, own areas cool. The drawn shape is exactly the calculated one (`previewShape`): no unfair hit.
3. **Three facts over every unit:** men (bar), morale (thin line), charge of the ultimate (dot that lights up). The rest on selection.
4. Colour is never alone: areas also differ by pattern, sides by banner shape.
5. Names of abilities fly in Chinese brush letters with the reading language below, only for ultimates.
6. Living ink: the 2D turn view is the painting itself. Arrows and circles are brush strokes, the ultimate unrolls as a scroll for one second.

### Speed budget

| | Goal |
|---|---|
| Units | ≤ 10, plus ≤ 10 zones of fire or healing |
| Soldiers drawn | 12–24 a unit, ≤ 240, as instanced groups (one draw call per type and distance step), without skeletons far away |
| Officers | ≤ 10 models, ≤ 6,000 triangles near, ≤ 1,500 far; picture boards on the weakest setting |
| Draw calls | ≤ 120 (weak: ≤ 60) |
| Particles | ≤ 600 (weak: ≤ 150); at most 2 big effects at once |
| Shadows | one map of 1024; round blobs on weak computers |
| Simulation | 10 steps a second, drawn in between at the speed of the screen |
| Loading | ≤ 3 MB for both views together, both ready before the first order |

If the average of 60 pictures is above 22 ms, one step of detail goes: shadows → particles → soldiers → resolution. It never comes back in the same battle, so nothing flickers. The cost of the rules is measured below; the cost of the *picture* is only a goal until the prototype runs.

---

## 11. What the tests show

`node bench.js --seed 900000` (about 8 minutes). For the kits and roles this seed picks battles that were never used for tuning. The other tests use the same battles with which I set the general rules, so they are a little kinder than a fresh sample would be. 4 of 41 targets were missed; they are marked.

| Question | Result |
|---|---|
| Does switching change anything? | No: 0 differences in 72,549 steps, 0 jumps; saved games and replays are exact |
| Length | see section 2; field battles never run into the clock, 2-against-2 skirmishes do in 21 % |
| Does enough happen? | something big every 3.9 s (3 against 3), 2.9 s (field), 3.6 s (siege); 16 ultimates and 8 routs in a field battle. **Missed:** 2 against 2 is slower, every 5.8 s |
| Is it close? | about half of the field battles end close, 9 % are walk-overs; behind at half time and still won: 19–29 % |
| Turns against real time | 59 % : 59 % |
| Kits at equal stats | 3 against 3: 43–56 %, 5 against 5: 43–58 %. **Both missed by about one point** (aim 44–56 and 43–57), less than the sampling error of 2.5–3 points |
| Kits with their own stats | 20 % (Hua Tuo) to 69 % (Liu Bei). **Missed** (aim 28–72) |
| Roles | 48–53 %; five of the same role win at most 50 % against a mixed team |
| Troops | with the advantage on paper 68 % won; over all opponents 41 % (cavalry) to 60 % (fierce warriors) |
| Formations | 41 % (Long Snake) to 59 % (Square) |
| Levels | +2: 64 %, +5: 88 % |
| Numbers | ×1.1: 63 %, ×1.25: 84 %, ×1.5: 96 % |
| Better play | hard beats normal 76 %; normal beats a beginner 87 % |
| Underdog who plays better | 80 % of the men: 81 %; two thirds of the men: 58 %; three levels lower: 64 % |
| Siege, equal armies | the attacker takes the city in 27 %, with 1.4 times the men in 68 % |
| Real officers | all 852 get a kit; 31 of the 32 hand-made kits find their officer (Diao Chan 貂蝉 is not yet in the game's list) |
| Quick resolve | offered in 61 of 160 battles, and all 61 were really won (an earlier run: 98 %). Tested with the computer leading, not a human |
| Cost | about 0.03 ms a step; a whole battle 35–44 ms; the whole state 12 KB. One single step took 16 ms (probably the computer's own housekeeping) |

### Weak spots I know of

1. **The winner often shows by half time.** The lead changes hands about once, usually before the middle (median 45 % of the battle, siege 36 %). The second half has the most spectacle but not enough doubt.
2. **Sieges turn too rarely.** Behind at half time wins only 8 %, a quarter are walk-overs, and burning the camp hardly ever happens (one battle in ten). The siege needs one more good idea, best tried in the prototype.
3. **Two legends are only average among legends.** With their own stats against other famous officers, Lu Bu won 44–47 % and Zhuge Liang 40–48 % in three samples with slightly different settings (sampling error about 6 points each). Among ordinary officers they do stand out: a team with one of them wins 80–88 % (Lu Bu) and 73–76 % (Zhuge Liang) against an equal team without (separate check, 240 battles each). One number per kit fixes it; I left it until the other helper's new stats are in, or it would be done twice.
4. **A pure healer is a poor leader.** Hua Tuo's team wins 20 % among famous officers and only 38–45 % among ordinary ones. His kit is fine (51–56 % at equal stats); his War is so low that he brings few men. He belongs beside a leader as a deputy, or needs a higher stat.
5. **Five troop counters are not visible** in the fight (for instance crossbows against horse archers). Mirrored armies are very sensitive: while tuning, changes of one to three per cent in strength moved a troop type's average by up to ten points. Treat this table as rough.
6. **The kits were tuned with the computer as player.** Kits that need a clever hand (Zhao Yun, Lu Xun) may be stronger with a human.

### What this does not show

- **Fun.** A computer cannot tell whether a battle is exciting. The tests only show that some conditions are there: battles are short, eventful and decided by play. They are not yet open long enough (weak spot 1). Whether it *feels* good needs people and the prototype.
- **Your skill.** The stand-in player thinks like the officers' own initiative. It cannot show how much a clever human gains, or whether own initiative takes too much out of your hands. "Only the ultimates by hand" did as well as commanding everything: for the stand-in, manoeuvre is not yet worth more than initiative. This is the most important thing to watch in the prototype.
- **Readability, sound, picture speed, phones.** Not measured.
- **On paper only** (not in `core.js`): scars, capture, duo attacks, bonds, feats, temper, enemy plans, postures, stat points, faster learning. The core has the inputs for gear, bonds (`syn`) and deputies, and counts how surrounded a routed unit was.
