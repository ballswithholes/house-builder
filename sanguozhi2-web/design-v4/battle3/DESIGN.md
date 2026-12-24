# Battle, second version

Builds on `../battle2/BATTLE.md`: everything you liked is still there (officers as heroes, one battle with two clocks, places, resolve, the decisive hour). This paper only tells what is **new or different**. Sieges have their own paper: `SIEGE.md`. What only playing can tell: `PROTOTYPE.md`. Pictures: `wire.html`.

## 1. On one page

**What was wrong.** By half time you mostly knew who would win. Sieges were decided at the first breach. And commanding well was worth hardly more than pressing the ultimate buttons at the right time.

**What changes, in five sentences**

1. **The drums call 鼓声所向.** From about half a minute on, one place on the field becomes decisive. Everybody sees which one 10 seconds before. Whoever holds it takes heart from the enemy and gets his own back. Then the drums call somewhere else.
2. **Men get tired 气.** A banner shows it: high, half, hanging. Fresh troops hit harder, spent ones badly. Pulling back for five seconds is now a move, not a defeat.
3. **Each side has one sealed plan 锦囊.** You see that the enemy's pouch is still tied, not what is in it. Every plan has an answer.
4. **You can leave in good order 退兵.** You lose the battle, not the army. Nobody has to sit through a lost fight.
5. **In a city, the clock turns.** Before the closed wall time works for the defender, in the streets for the attacker, and an open gate can be shut again.

**Nothing of this is hidden help for the loser.** The drums call for both, at a place chosen by chance and announced early. Who leads can go there first. Who is behind has a chance, and has to take it.

### Every weak spot, what changed, what came of it

Both designs were measured on the same battles, which neither was tuned with. "Open" means: stopped at that moment and played on twelve times with other dice, neither side wins nine times in ten or more.

| Weak spot | What changes | Before | Now | |
|---|---|---|---|---|
| **1. The winner shows by half time** | Drums, sealed plans, tired troops; the first rout costs little, the second much | Open at half time: small 23 %, field 53 %, siege 35 % | 32 %, 57 %, 58 % | siege: clearly better. Small: perhaps. **Field: hardly** |
| | | Clearly ahead at half time and it stays so: 2 a side 58 %, 3 a side 49 %, field 35 %, siege 67 % | 43 %, 36 %, 29 %, 20 % | better; but the scale of the hearts changed too, so trust the line above more |
| **2. Sieges turn too rarely** | Four lines, two clocks, gates that shut again | Came back from behind 13 %, walk-overs 21 %, attacker wins 27 % | 27 %, 3 %, 40 % | solved in numbers |
| **3. Sieges are rare on the map** | Raid, encircle, storm; months with cards for both | 33 % of border pairs could attack; 1 battle | 73 %; 1.4 battles per siege | how often: an estimate |
| **4. Two legends are only average** | Each breaks one rule of the game | Among legends, 3 against 3 and 5 against 5: Lu Bu 47, 39 %; Zhuge Liang 50, 49 % | 54, 48 %; 61, 66 % | Zhuge Liang solved. **Lu Bu better, not enough in big battles** |
| **5. Pure healers as leaders** | Field hospital; a warrior as deputy covers the weakness | 43 %, with a warrior 45 % | 51 %, with a warrior 57 % | solved with a deputy. Alone among the famous Hua Tuo still wins only 22 % (was 17) |
| **6. Counters you cannot see** | Hit harder, tire faster | 40 of 44 visible, 68 % won | 43 of 44, 72 % | solved |
| **7. Kits tuned only with a computer** | Half of the tuning with a "very good" player | In very good hands 42–63 % | 43–57 % | better; real hands are missing |
| **8. Commanding is worth no more than initiative** | Officers alone do only what is near; places, plans, detours need you | Only ultimates: 57 % in the field, commanding: 62 % | 37 %, 62 % | solved, with a catch (section 3) |
| **9. Two against two is slow** | Fewer officers act more often, second place, shorter | Something big every 5.8 s; 21 % ran into the clock | 3.2 s; 2 % | solved, but more walk-overs: 11 → 19 % |
| **10. Kits outside their band** | Retuned | 46–56 % (3 a side), 44–58 % (5) | 44–56 %, 42–58 % | **not solved**, about as before |
| **11. Only on paper** | Bonds, joint attacks, capture, scars, temper, plans, feats, pupils | – | in the code | solved |

**Three things to know before you like these numbers**

- They are measured with the computer in both chairs. They show that battles stay open and that commanding pays. They do not show that it is fun.
- Three things got **worse**: small and field battles end close less often (3 against 3: 58 → 35 %, field 45 → 38 %), turns are now weaker than real time by 9 to 10 points in the field (before 3 to 8), and a computer that plays very well no longer gains as much in the field (75 → 67 %).
- Things marked "on paper" are not simulated.

---

## 2. The new rules

### The drums call 鼓声所向

```
  0:22  gong, a golden ring around the hill: "the drums call here in 10 s"
  0:32  the hill glows for 22 s: whoever holds it wins heart every second, the enemy loses as much
  0:44  gong, a ring around the depot ...
```

| Held for the whole 22 seconds | Small battle | Field battle | Siege |
|---|---|---|---|
| Enemy loses / you regain, of 100 | 10 / 10 | 6 / 6 | 16 / 16 |

In small battles the first gong comes after about 4 seconds. The strength in the field is one number. Louder drums made more comebacks (about 43 % instead of 37 % while tuning, once 54 %), and then the first half hardly counted. I set them quieter, and so the field battle is not much more open than before. **Which loudness is right is a question for you,** see `PROTOTYPE.md`.

- **Your decision:** go there now with everything, take it early with one fast unit, or use that they all go there and hit their archers.
- **How to stop it if you lead:** send one sturdy unit during the 10 seconds. You are nearer than they think.
- It cannot lift anybody above 80. It opens a battle again, it does not reset it.

### Breath 气

| Banner | Attack | Defence | Pace |
|---|---|---|---|
| high (fresh) | +10 % | +6 % | +3 % |
| half | – | – | – |
| hanging (spent) | −22 % | −16 % | −8 % |

About 30 seconds of close fighting use it up; 3 seconds without a fight bring a hanging banner back to half, 6 seconds back to high. Troops who face their counter tire a third faster. *One press on "rest" and the unit falls back by itself. Set an officer to "be careful" and he does it alone.*

### Sealed plans 锦囊

One an army; the officer with the best head brings it, the game suggests one that fits. Pictures only, the text appears when you ask.

| Plan | What happens | The answer |
|---|---|---|
| **Hidden force** 伏兵 | An eighth of the men strike from a wood or the edge of the field | Their line looks thin: keep one unit back, stay away from woods |
| **Burn the boats** 破釜沉舟 | 28 s of fury, nobody runs. After that nobody comes back either | Fall back for half a minute |
| **The third drum** 一鼓作气 | All own units fresh at once, enemies in front of them lose breath | Strike while their banners hang |
| **Cut the road** 断其归路 | 25 s: beaten enemies come back later and fewer | Let nobody break now |
| *Siege, attacker:* tunnel, a friend inside | A way in opens | Stand where the dust rises or the lantern swings |
| *Siege, city:* iron gate, night riders, oil | See `SIEGE.md` | Leave a guard, attack in two places |

You may open it yourself, or press **"at a good moment"** and forget about it.

### Leaving in good order 退兵

After the first rout a white pennant appears. You lose; your officers are caught a quarter as often. The computer does it too, so you do not have to chase a beaten enemy.

### Troop counters you can see

A counter now hits harder (18 % instead of 12 %), makes the enemy tire faster, and weakens his abilities. On screen: a red or green arrow between the two units as soon as you point at one.

### Few officers

With two officers a side, abilities return 20 % sooner and ultimates charge 55 % faster; with one alone it is even more, with three only a little. The small battlefield has two places now instead of one, so there is always somewhere to go.

### Legends break a rule

| | Rule he breaks | Answer |
|---|---|---|
| **Lu Bu**, "It takes three" 三英战吕布 | While fewer than three enemies are near him, nobody can stand against him | Three at once, not one after the other |
| **Zhuge Liang**, "Two pouches" 锦囊妙计 | His army carries two sealed plans | After the first, wait for the second |

Better than a bigger number: you remember them, and there is a story how they were beaten. More legends can follow the same way, one broken rule each.

### Healers

- As long as a healer is on the field, beaten friends come back with more men: a field hospital 伤兵营.
- **A warrior beside him 文武相济:** a deputy covers 60 % of what the leader lacks. Hua Tuo with a strong captain is a real unit now. The game offers this pair by itself.

### Friends 合击

If two bound friends stand near each other and both are nearly ready, the second joins the first one's ultimate: one picture with both names. It costs the second officer his own charge. And if one of them is beaten, the other goes wild for 8 seconds 雪恨.

---

## 3. What you do, what they do

This was the most important open point: "only pressing ultimates" used to be as good as commanding.

| | Your officers do alone | You do |
|---|---|---|
| Small abilities, stepping out of fire | yes (can be switched off for each) | when you want it exact |
| The nearest enemy, the nearest place | yes | |
| Rest | only if set to "be careful" | one press |
| Go where the drums call, from far away | no | drag one arrow |
| Attack from behind | no | drag the arrow around the enemy |
| Open the pouch | no, unless you said "at a good moment" | one press |
| Shut the gate | if one stands beside it, set to "be careful" | one press |
| Leave | no | one press |

**Share of battles won** by a stand-in for a player against the same army (computer on normal, 400 battles each, uncertain by 2.5 points):

| | No orders | Only ultimates | Commanding, real time | Commanding, turns | Very well, real time | Very well, turns |
|---|---|---|---|---|---|---|
| Field, before | 2 % | 57 % | 62 % | 54 % | 75 % | 67 % |
| Field, now | 2 % | **37 %** | 62 % | 52 % | 67 % | 56 % |
| Siege, before | 1 % | 52 % | 59 % | 49 % | 61 % | 55 % |
| Siege, now | 15 % | **44 %** | 58 % | 47 % | 67 % | 60 % |

**The catch.** Commanding did not become stronger; doing nothing became weaker. What pays is measurable in single habits (field, 500 battles each, no change = 52 %):

| Ignores drums and places | Never rests | Always rests in time | Opens the pouch at once | ... at the right moment | Reacts faster |
|---|---|---|---|---|---|
| **29 %** | 46 % | 49 % | 51 % | 51 % | **60 %** |

So *where you go* and *how fast you react* count. Never resting may cost a little (6 points, about twice the uncertainty), but **resting well and timing the pouch well gain nothing measurable yet.** I keep both because they are visible stories and decisions, but if you do not enjoy them in the prototype, they should go.

**Turns against real time.** Turns lose 9 to 11 points. Shorter turns, more automatic stops in sieges and a standing order "follow the drums" did not clearly help. A person thinks longer in turns than my stand-in does, so the real gap may be smaller. If it is not, the simplest honest remedy is to let the computer react a little more slowly in turns.

**In turns:** the battle stops by itself when one of these is worth a thought: an enemy ultimate is coming at you, the drums name a new place, a pouch opens, your commander falls, a gate falls or shuts. That is about ten automatic stops in a field battle.

---

## 4. What was only on paper before

| | Now in `core.js` | Still to do in the game |
|---|---|---|
| Captured, wounded, scarred | `aftermath`: the same battle always gives the same result | Choices for prisoners |
| Scars, always one good and one bad side | six of them | pictures, stories |
| Bonds and joint attacks | yes | your own bonds from the campaign |
| Temper (bold, calm, wary, proud) colours what an officer does alone | yes | take it from the voices in the game |
| Feats: small goals announced before the battle | eight, checked by the rules | rewards |
| Pupils learn faster from an older master; deputies learn too | yes | choosing the pupil |
| Enemy plans | sealed plans | spies who peek into the pouch |
| Postures, stat points | no: **dropped.** Breath and "be careful" do the job of postures; choices at levels 4 to 20 do the job of stat points | |

After an average battle (both sides together): 0.45 officers captured, 0.47 wounded for one to three months, 0.14 with a scar for life. If the loser left in good order, 0.20 are captured.

---

## 5. All targets

`node bench.js --seed 30000000` (add `--old` for the first design; all values in `results.json`). **53 checks met, 8 missed.**

| Question | Wanted | Result |
|---|---|---|
| Does switching between turns and real time change anything? | nothing | nothing: 0 differences in 55,608 steps |
| Length, 8 of 10 battles | small 50–120 s, field 80–170 s, siege 90–260 s | 56–92 s (2 a side), 60–97 s (3), 77–121 s, 80–121 s. Counted as met; the shortest are up to 10 s below |
| Something big happens every | 4 s at most | 3.2 / 2.8 / 2.4 / 2.8 s |
| Clearly behind at half time and still won | 20 % or more | 26 / 34 / 35 / 27 % (before 19 / 25 / 37 / 13 %) |
| Walk-overs | 20 %, siege 12 % at most | 19 / 10 / 8 / 3 % |
| The lead changes | (siege: twice) | 1.0 / 1.0 / 0.9 / 1.0 times. **Missed**, see `SIEGE.md` |
| Kits at equal stats, 3 and 5 a side | 44–56, 43–57 % | 43.5–55.6, 42.2–57.5 %. **Both missed by less than a point** (Karikala, Zhou Yu) |
| Kits with their own stats | 28–72 % | 22–68 %. **Missed:** Hua Tuo without a deputy |
| Lu Bu, Zhuge Liang among legends | 54–68 % | 54, 48 % and 61, 66 %. **Lu Bu missed** in big battles |
| Roles; one role alone against a mixed team | 45–55 %; 60 % at most | 47–54 %; 53 % |
| Troops with the advantage | above 60 % | 72 % |
| Formations | 38–62 % | 43–52 % |
| Two levels more; five levels more | above 50, below 93 % | 68 %, 80 % |
| 80 % of the men but better play | above 50 % | 79 % |
| Turns as good as real time | less than 8 points apart | 9 to 11. **Missed three times** (field, siege, test 3) |
| "Quick resolve" offered at 90 % is really won | 90 % | 93 % (first design: 98 to 100 %) |
| Sealed plans on the field, share won by the owner | 43–57 % | 50–55 % |
| Cost: 99 % of steps | below 1.5 ms | 2.5 ms in the run, 1.1 to 1.4 ms in three repeats. **Missed once** (shared computer) |
| Battles needed for level 5, 10, 20 | | 8, 31, 118 |

The eight misses: turns three times, kits three times, Lu Bu, cost. "The lead changes twice" was your target for sieges and is counted on top.

### Honest limits

- **Kits.** Half of the tuning was now done with a "very good" computer player, to see which kits need a clever hand. Karikala, Septimius Severus, Cniva and Pang Tong gain most from it (8 to 13 points), Lu Xun and Zhuge Liang do better when they are simply left alone (9 to 11 points). A human will find others.
- **Noise.** A single kit's number is uncertain by about 3 points, a comparison of 200 battles by about 5, "open at half time" (60 battles) by about 6. Small differences in these tables mean nothing.
- **How the check was kept fair.** Rules were tuned on other battles. Twice a check on fresh battles showed something I then changed, so those battles were used up and I took new ones (seeds 9000000 and 20000000 are the used ones). The numbers here come from a third, untouched set, seed 30000000, for both designs. Nothing in the rules was changed after it.
- **The simple computer player.** In the campaign siege (`Ring`) both rulers follow a short list of rules. A person will find better lines, perhaps one that is too good.

---

## 6. Tried and thrown away

| Idea | Why not |
|---|---|
| Drums that avoid the places the leader holds | Hidden help for the loser. You would feel it |
| Beaten units gather at any place you hold | Made the leader stronger |
| Feigned retreat as a sealed plan | The computer never fell for it in a sensible way, and a human sees it at once. Maybe for a person against a person |
| A third thing to carry around (a banner) | One more thing to look at, no new decision |
| More heart back for the side behind | Comebacks rose, but good play counted for less |

## 7. If it is built

1. `core.js` and `kits.js` replace the ones of the first design; the views only have to draw the new events (`drums`, `hot`, `plan`, `shut`, `breach`, `phase`, `duo`, `foiled`).
2. The campaign keeps a siege as one small object (`Ring`), one step a month, saved like everything else.
3. Cost: about 0.1 ms a step in the field, 0.07 ms in a siege, that is 0.1 % of one processor core here. This is two to three times the first design. The rare step in which a "hard" computer thinks takes 1 to 2.5 ms here, once 25 ms. On a weak computer that could be a visible hitch, so its thinking should be spread over several steps when this is built.
