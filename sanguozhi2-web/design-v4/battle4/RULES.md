# Storm the City: the rules in short

One field = 2.5 metres. The game runs 30 steps a second. A figure stands for 1,000 men.

## The ground
- 20 fields of open ground, the wall, then 30 x 34 fields of city (74 x 85 m, open ground about 4,800 square metres; before: 2,000).
- Behind the gate a drill ground (`RT.AVENUE.yard`), from there a paved avenue to the square in front of the palace (the place to take), two paved cross streets, lanes at least three fields wide between the house blocks. Six stairs lead up to the wall.
- Everything about the plan is in `world.js`: the map in letters (`rows`), `RT.FORT` (wall), `RT.AVENUE`, `RT.STALLS`, `RT.DRUM`, `RT.SMITHY`, `RT.ARMY` (who starts where).

## Siege engines
| Engine | Men | What it does |
|---|---|---|
| Battering ram | 4 | breaks the gate; two men can move it, slowly |
| Ladder | 2 | carried to the wall, then everybody on foot climbs |
| Siege tower | up to 6, archers too | archers shoot from the top while it rolls; it lands anywhere on the wall the player points at, and can roll back |
| Trebuchet | 4 | reaches 24.5 fields, not nearer than 12.25 (half of that); gate, weak wall, men on the wall or any place |

- **Crewing**: foot soldiers chosen, pointer on an engine: the pointer becomes the engine's sign, free places light up, dotted lines show who goes. Right-click sends them. When all stand in place: light runs over the engine, a seal springs up, the crew cheers.
- **Every engine can be chosen** (click it, its sign above the small map, or T). Its panel: call the nearest men (M), aim at the gate or the men on the wall, free fire, land or roll back, **On my word** (W: get ready and wait) and **Now!** (N).

## The defenders
- Ride out at stragglers, unguarded engines and weak enemies, and come home when it is no longer worth it; the gate shuts behind them.
- **Trebuchets with a guard round them**: when stones keep hitting and nobody storms, they open the gate and go for the trebuchets. Riders take the side with the fewest guards, each carries one pot of fire; foot soldiers hold the open gate. A burning trebuchet can be saved: drive them off for about six seconds and the crew puts the fire out.
- While the gate is open, attackers can slip in.
- **The gateway stays free.** Once a gate or breach is open, a ram before it backs out at once and is parked beside the lane (with or without its crew); engines sent there park beside it; soldiers wait their turn instead of giving up, and nobody rests in the passage.

## Troops: who beats whom
| | beats | beware of |
|---|---|---|
| Spearmen | horsemen, archers | shield men |
| Shield men | spearmen, archers | horsemen |
| Horsemen | archers, shield men | spearmen |
| Archers | nobody alone; deadly behind others or on a wall | horsemen, shield men |

Numbers in `RT.BAL.vs` and `RT.BAL.brace`, the wheel for the player in `RT.WHEEL` (badge on every card, "Beats / Beware of" when pointing at troops, arrow up or down on the attack pointer). Measured with `check/match.js`, 20,000 against 20,000 in the open field: spears win 8 of 8 against horses with 48 % of their men left (before: 0 of 12), horses 8 of 8 against archers (76 % left) and against shields (35 % left), shields 6 of 8 against spears.
A man with a spear or a shield who sees a horse come at him stands still, turns to it and sets his weapon, whatever he was doing (`brace`).

## Balance
All numbers in `RT.BAL` (`world.js`). `check/win.sh 1 4 "3 7 8 9"`; plans: 3 ram, ladders and tower at once; 7 everything one after the other; 8 stones first, then a manned tower; 9 the guarded trebuchets.

Result with 60,000 men a side, scripted attackers (not a person), four plans, generals of the same level on both sides, both sides with the smarter computer (`wits.js`), the time limit and the leader of the city as a goal: **defenders win 20 of 32 (62 %)**, without the time limit 65 %. The longest battle lasts 6:08, the slowest victory of the attackers 5:55. By plan, attackers win: 3 none of 8, 7 two of 8, 8 six of 8, 9 four of 8. Twelve battles swing by about 13 points either way, so compare at least 32. In the open field the two armies win 7 and 9 of 16, sides changed every time.

What keeps the defenders ahead is `home` (1.22): on their own wall and in their own streets they strike harder, stones and fire excepted. Stronger stones, bows and gates did not help (43 %).

**The palace** falls to three men or more who hold the square before it: 10 seconds in an empty city, up to 32 while the whole garrison lives. When the attackers get there, every defender inside comes. **The end:** a side with three men or fewer against twice their strength lays down its arms.

**Orders:** Shift adds an order behind the last one, on the ground, on an enemy or on the small map; the chosen group shows its way with numbers. Attack into the city while every way is shut = the gate first, then there. A plain march there = they wait out of bowshot.

---

# Rulebook for every battle

What went wrong once must not come back. Each rule: what holds, why, and what checks it. New scenarios (field, river, pass, camp) and the main game start from this list.

## A. Solid things
1. **What is drawn is solid, and nothing else is.** One list of blocks (`RT.world().blocks`: boxes, circles, a gate only while it is shut). Whoever draws a house, tree, rock, crate or wall adds its block in the same place in the code. *Why:* the list used to be written by hand beside the drawing; men walked through rocks and crates and bumped into empty plots. *Check:* `node check/ground.js` compares the picture with the list and writes `blocks.json` for the tests.
2. **A place to stand is a place on open ground.** Goals, posts and starting places never lie inside or on a building unless its floor is a real walking height. *Why:* Cao Cao stood waist-deep in the palace terrace. *Check:* audit, "in building".
3. **People have bodies.** A man is a circle, a horse three to four circles in a row (`RT.BODIES`). Every step is pushed out along the wall by the distance field (`ground.js`), and a horse turns its head away. *Why:* a point may stand at a wall while the horse's head is inside it. *Check:* audit, "in building horse" at most 14 in 1,000 soldier-seconds (was 47).
4. **Riders need wider ways than men on foot.** Separate way-finding, at least 0.23 fields free on both sides, and room all round when they stop (`RT.ROOM`).
5. **The foot of a stair is reached from the side it is open to**, never through the building it leans on.

## B. Moving
6. **Legs move as fast as the body gets on.** When something holds him, his speed drops too. *Check:* audit, "walks backwards", "shakes".
7. **Nobody walks back to his place again and again.** Pushed away twice within six seconds: the new place is his place. *Check:* "fidgets at rest".
8. **Shoulders turn calmly** even if the next point of the way jumps about.
9. **A gate is passed in file, and there is a waiting room before it.** Only as many go in as fit (four horses, more while they move, fewer with men on foot between them), the nearest goes next. The others wait in a half circle whose size grows with the people and horses before them. After six seconds the turn no longer matters, but the room still does. *Why:* everybody aims at the same point; without a place to wait they slide into each other from the side. *Check:* `check/gate.js`: 55 of 55 through in 14 to 18 s each way; "bodies overlap" 2 to 7 per 1,000 s on the way in (before: 17 to 19).
10. **Nobody rests in a gateway**, engines leave it at once.
11. **No order that cannot be carried out.** If the gate shuts behind a sally, those still inside guard it instead of walking against it. If the way of the player's order is shut, the rules put the missing step before it and say so. *Check:* "stuck", `check/newcomer.js`.
12. **"No nearer for a while" compares like with like.** The straight line and the way round the walls are two measures, each has its own best. *Why:* whoever began with a short straight line counted as stuck from the first second and gave up right behind the gate, in everybody's way.
13. **A group shares the way, not the last steps.** Far off everybody follows one map to the middle of the group; from 7 fields on each goes to his own place. *Why:* they met in the middle and then walked through each other.

## C. Seeing
14. **Nobody disappears behind a building.** Whoever is hidden shows as an outline in the colour of his side; the building stays whole. Only an open gateway lets the eye in. *Why:* cutting holes into houses looked like a fault.
15. **Trouble out of sight calls.** A general attacked outside the picture shows his portrait at the edge, on the side where he is; a click goes there.
16. **Say it with pictures.** No plain lines or shapes as signs: they are photographed from the game's own models (`icons/`). Text only for names and one short line.
17. **The pointer says what the click will do**, and whether it is a good idea.

18. **The goal is always in sight.** Two pictures under the clock: the next goal is framed, a bar shows how far, a click flies there. Before the first battle a flight shows palace, gate and own army; any click ends it.
19. **The first screen fits in one look**: two pictures of the goals, four things to know. The whole list is behind the question mark.

## D. Fighting
20. **Every sort of troops has something it beats and something it fears**, and the player can see both. *Check:* `check/match.js`.
21. **An arrow meets what stands in its way, no more.** An open gate is free up to its arch, a breach up to the sky; a shut wall stops everything between two men on the ground. *Why:* a part of the open gateway counted as stone; archers shot at the gatehouse for minutes. *Check:* `check/win.sh`, battles that never end.
22. **Whoever cannot hit looks for somebody else.** No free curve to the target: forget him for 2.5 seconds, or go nearer if that was the order.
23. **The stronger side ends it.** When the attackers have few fighters left (crews of engines not counted), the defenders come out and finish them. *Why:* they stood still while three archers shot them down one by one.
24. **Every wall attack has an answer, every answer a price**: oil and stones against ladders, a sally against trebuchets (the gate is open meanwhile), a retreat to the choke point.

25. **The end comes by itself.** Nobody hunts the last man through the streets. *Check:* `check/win.sh`, no battle "open".

## E. Working on it
26. **Measure, change one thing, measure again.** With 32 battles the share of wins still swings by about 8 points; never tune on fewer than 24.
27. **Before every release:** `node check/ground.js` · `node check/audit.js . 0,1 3` (and 7, 8, 9) · `node check/gate.js` · `node check/newcomer.js "gate palace climb rush" 0,1` · `node check/match.js` · `check/skills.js` · `check/win.sh 1 3 "3 7 8 9"` three times (first battle 0, 3, 6). Each stays under a minute. · `node check/wits.js` (three seeds) · `node check/names.js`
28. **No step takes long.** The same battle on the same slow test machine, before and after: average 2.5 and 2.0 ms, slowest step 50 and 12 to 14 ms (up to about 20 when the defenders send a whole group up the wall). Every state of gates and breaches is worked out before the battle, and the map of ways grows a few rings a step (`flood`, `CELLS`) only as far as those who ask. *Check:* `node test.js 1 3`.
29. **Play like somebody who has never seen it.** One or two orders to everybody, then only watch: nobody may stand about, every battle ends, and one click does not win against a living garrison. *Check:* `check/newcomer.js`.
30. **No remark in the middle of a line of code**: it switches off the rest of the line without an error.

## F. Generals: levels and skills
31. **Four skills, five ranks each, one point a level, twenty levels.** At level 20 everybody has everything; until then the player decides. The ultimate can be raised at levels 5, 9, 13, 17 and 20, the others at 1, 3, 5, 7 and 9. Points can be taken back at any time. *Check:* `check/skills.js points` (4,000 random ways of spending).
32. **The three lesser skills work by themselves, the ultimate is the player's.** A skill goes off only when it is worth it (enough enemies in reach, somebody wounded); on a plain march only when an enemy is right beside him, and never one that carries him back into the fight. **R** casts the ultimates of all chosen generals together; holding it shows on the ground where each one strikes. Whoever cannot, says why, and nothing is wasted. *Check:* `check/skills.js cast`, `group`.
33. **A skill obeys the walls like everything else.** A flood breaks at a shut gate, a charge stops before a house, a roar does not reach through stone. Only what comes from the sky (arrows, fire storm, lightning) falls anywhere.
34. **The movement strikes when the damage is done.** The blow of the body falls exactly on the moment of the effect (`w` in the event `spell`).
35. **Many hits, one number.** What one blow does to ten men is added up and shown once. The name of an ultimate is written over the place in brush strokes; the lesser skills only show their picture. Names called at the same moment look for their own free place and never cover each other, a duel or the goals.
36. **Both sides have the same.** The defenders' generals use the same skills and levels. With kept generals the enemy's are as strong as ours on average, so growing brings choice and spectacle and never makes the battle easy by itself.
37. **Skills are the salt.** Blades, arrows and stones still decide: of all losses about a fifth goes to skills at level 5, about two fifths at level 20. *Check:* `check/win.sh` with `LV=1`, `5`, `10`, `20`.

## G. Found while adding the skills
38. **An order outlives a door.** Sent through an open gate that shuts before they are through, the men take the order again for a shut city: an attack means the gate first and then the old goal. *Why:* riders stood before the wall for 49 seconds and did not go in when the gate opened again. *Check:* `check/newcomer.js "climb"`.
39. **Steering and wall never pull at the same horse.** When the wall has turned a horse aside, its rider does not steer back into it for a third of a second. *Why:* in the gateway horses trembled 30 times a second. *Check:* `check/audit.js`, "shakes horse".
40. **Nobody starts a battle inside a stone.** After setting up, everyone who stands in something solid is moved to the nearest free place, and nobody rests with his shoulder in a wall: who stands still there takes half a step away.
41. **A horse that cannot turn walks backwards.** In a narrow place with the goal behind him a rider backs out until there is room (at most 1.8 seconds), legs running backwards. *Why:* he ground against the wall and trembled. *Check:* `check/audit.js . 1 3`.
42. **Hold means standing firm.** Who stands under the order Hold takes 28 % less from the front (`RT.BAL.firm`), on both sides. That makes a gateway worth guarding and gives the button a meaning.
43. **A retreat needs a head start and a sting.** The men outside turn home before the riders are upon them, and their general uses his skills on the way. *Why:* Xiahou Dun and ten men died in 15 seconds without one blow.
44. **A lost man must never tie up the plan.** The wounded general outside goes home with his men. *Why:* he stood alone before the open gate for minutes, and because "somebody is still coming home" the garrison never tried another sortie. When a plan waits for something, ask what happens if it never comes.
45. **After repairing the attackers, measure the balance again.** Rule 38 alone moved the defenders from 70 to about 45 %. When both sides stop making mistakes the numbers have to be found anew. And look at what each general brings: the attackers' skills did four times as much as the defenders'.

## H. The computer's common sense (`wits.js`), in every kind of battle
46. **Nobody stands and dies under arrows.** Whoever is hit from out of reach answers within seconds: he charges the archers (riders first, idle neighbours with him) if they are weak enough together with their guards, goes home through the gate, or moves to where fewer bows reach him. *Why:* a man who was hit by an arrow did nothing, groups looked only 7 fields far and a bow reaches 7.6; besiegers round their trebuchets took 56 of 75 arrows standing still. *Check:* `node check/wits.js [seed] v` (`PART=0/4` … `3/4` to share the work): 16 situations, at most one arrow in six may hit somebody who just stands there.
47. **An arrow is not its archer.** What reports a hit may hand over the arrow (its place is always beside the victim). Ask where the archer stands before you measure how far away he is.
48. **A part of a group is a group.** Men shut out while their general is inside, archers fallen from the wall: whoever is hit decides together with those round him on the same side of the wall, not with the average of all. For a few of the own the gate opens, if no enemy stands ready to slip in.
49. **A gathering that is shot at is over.** If the men who gather for a sortie come under fire, they go at once.
50. **Nobody waits in the fire.** Out of flames, storm and arrow rain by the shortest free way, and not back through them; how soon depends on the strength of the opponent. Who is in the middle of a fight stays: hold them with blades and burn them, that is what a strategist is for. The player's idle men step out by themselves.
51. **Both minds get the same sense.** Improve the garrison alone and it wins 12 of 12. A new sense goes to besiegers, garrison and field army on the same day, then rule 45.

## I. Holding a city, two ways to fight, the open field
52. **Every plan of the enemy can be read and answered.** Five plans of attack; none may win more than half of its battles against an equal garrison, and none may be hopeless.
53. **A second way to fight is a second set of skills, not a bonus.** Huang Zhong with the bow and with the blade: each weapon has its own skills and its own rests, changing takes a moment, and neither is better everywhere. *Check:* `node check/stance.js`.
54. **An open field needs reasons to be somewhere.** Drum hill, village, camps, woods and a stream: each gives something one can see at once. Without them two armies meet in the middle and that is all.
55. **Mirror the battle before you believe it.** Every battle in the open is played twice with sides changed; left and right must win equally often before the armies are compared. *Check:* `check/field.sh 5`.
56. **Fresh troops come from where they can be stopped.** Reserves ride in through their own camp, and do not come if it burns.

## J. Time
57. **Nobody looks on while a friend fights beside him.** Idle men within 5 fields go in, as long as there is room at the enemy; duels are left alone, the last guard of the palace stays. *Check:* `node check/idle.js 50 2 siege 7`, `… field`: below 1 % of the time. This alone was worth 9 points of balance.
58. **Time belongs to the defenders** (`clock.js`). Attackers win by the palace or by the leader of the city; when time is up the city stands. 10, 8 and 7 minutes against weaker, equal and stronger defenders. *Why 8:* with no limit no attack that succeeded took longer than 6:11, half of them 4:08. The limit ends attacks that have stalled, it never cuts off one that is winning. After every change of the balance look again at the slowest victory.
59. **Never lose a palace that is half won to the clock.** At zero the fight goes on while the bar is not empty or attackers stand on the square.
60. **Who arrives later must stand on the map.** A deep formation set up near the edge put its last man outside, where he stayed for the whole battle. Looking for free ground must never give up. *Check:* "in walls 0" in `check/field.sh`.

## K. Effects
61. **The big moments are made from what is already loaded.** The spirit that rises behind a general is his own model with his own painted light and dark, drawn once more, as light and mist; ghost riders, banners and rocks the same way. Ten generals of level 20 in one melee: 4.0 ms a frame against 4.4 before, 72 drawing steps against 68.
62. **Nothing hides the fight.** Rocks stay below the breast, light on the ground is a touch and not a floodlight, a ring is a broken stroke of a wet brush and never a clean circle.
63. **A new file never takes a name that is in use.** Files hang their methods on the same three objects; a light for skills overwrote the light of the engines and no siege would start any more. *Check:* `node check/names.js`, and every change is tried in the siege and in the open field.

## L. The moment of an ultimate, and what a player must see at once
64. **A skill says what it does, how good it is and which key it has, without a tooltip.** One word on the picture, "Rank 3" with five bars under it, the key in letters one and a half times as big as before. The long sentence stays in the tooltip.
65. **What is charged burns, quietly.** Fire means "ready" everywhere and nothing else: the sign above the portrait (never on the face), the portrait, the big R; on the field small flames at the feet, a warm light on the ground and along his edges, so that his own colours stay. *Learned:* tongues as high as the horse and a red glow over the whole man hid the general and tired the eye.
65a. **Moving things of the page are drawn new for every frame** (`flame.js`). A loop of sixteen painted pictures looks like five pictures a second, however fast it runs. One small drawing surface per panel, a rectangle a picture, a soft glow outside; nothing burning, nothing drawn.
66. **One key, and it never does nothing.** R casts for the chosen generals; with nobody chosen, for everybody who is charged. The R beside the portraits says how many, or how many seconds are left; it beats when the blow would hit somebody now.
67. **One pause for all who cast together** (`fury.js`): one second, half the light for everything but the casting generals, the wind-up of the blow stretched over it, then full speed. Never for the computer's ultimates and never when the caster is out of the picture: a pause the player did not ask for is a hitch.
68. **The leader of a city does not ride out with the crowd.** Sent out together with others he stays in with his men and says so; ordered alone he goes. *Why:* "choose all, attack" lost the city after 47 seconds. When he is wounded the player hears and sees it. *Check:* `node check/newcomer2.js "out ring idle" "0,1,2,3"`: nobody loses within two minutes, forming a ring wins most.

## M. Levels, learning, evolved ultimates
69. **Nobody learns in the middle of a fight.** What a general does is counted (`S.feat`); `RT.spoils` pays when the battle is over: won 320, lost 160, 12 for every 1,000 men, 60 for a general, 150 for one beaten in a duel, more against a stronger enemy. The report brings up each general who rose, with his four skills. About 19 won battles from level 5 to 20. *Check:* `node check/skills.js "points pay group"`.
70. **Rank five of an ultimate is another ultimate** (`evolve.js`): stronger, a new use, a new look. It must beat the old one in the same fight, or it is no reward. *Check:* `node check/skills.js evolve`.
71. **Balance at both ends of the ladder.** Good at level 5 says nothing about level 20: with evolved ultimates the city won 93 of 100, and one skill alone did it (Sima Yi, four times the damage of any other). Count who does how much with which skill before turning any screw; then change that one.
72. **Marks lie on the ground.** Who burns, is frozen, silenced or confused shows it by what is at his feet or drifts round him. Signs over heads make a crowd of signs.

## N. Strategists (`wiles.js`)
73. **Different by what the skills do, never by more buttons.** Twenty generals a side: three skills work by themselves, the ultimate is on R, for everybody. A system that asks the player to look after one more thing is not built.
74. **A warrior beats the enemy down, a strategist changes the battlefield.** Hidden fire on the way, soldiers who turn on their own, wind that carries own arrows and stops others, a general who forgets his skills. In a plain fight he is weak.
75. **The wiser one sees through it.** Now and then a stratagem comes to nothing because somebody cleverer stands near; hot heads are fooled longer. Shown in one word over his head. Decided by `RT.WIT`, so any officer of the game can have it.
76. **What the enemy hides is hidden from the player too, and the computer does not peek.** Traps of the other side are not drawn and not avoided by its opponent.
77. **A confused man still belongs to his own army when the battle is judged,** cannot be ordered by anybody and comes back to his old order. Never generals, crews, men on ladders, or the last few.
78. **One name, one method, in every file.** `check/names.js` now also reads methods given all at once (`Object.assign`, `P[k] = M[k]`); it had missed two of them.

## O. Choosing and pointing
79. **A general is chosen with a golden star, a soldier with a green circle** (`star.js`). One look says which of the marks is the man that matters. The star is drawn by its own small shader: sharp at every zoom, on the slope of the ground, one call for all.
80. **The mouse over a soldier shows nothing.** With 200 men on the field everything flickers under the pointer otherwise. Generals, engines, gate and wall answer; a soldier can still be clicked, and the pointer still turns into a sword over an enemy. Under the mouse the star is less than half as bright as when chosen.

## P. What skills may do to soldiers (`fair.js`)
81. **Skills open a gap and finish the wounded; they never wipe out healthy men.** A soldier loses at most 45 % of his full strength to the skills of one general within four seconds, at most 65 % to one ultimate (78 % to an evolved one), after-effects such as fire included, whatever luck, a blow from behind or lying on the ground would add. *Learned:* every factor was reasonable alone; together they made 1,220 out of 590, and the soldier had 1,000.
82. **Balance a skill by its damage, never by its area.** Everybody in the way of Guan Yu's flood is hit, however many they are (*check:* `node check/skills.js reach`). A wide ultimate in a packed crowd may do far more than one that hits few: that is what it is for. Only near sixteen whole soldiers it loses force, and never below 60 % a blow.
83. **Generals have no such limit.** Between generals skills count in full: that is where the player's choice of skills should decide.
84. **The share of the killing is the measure, not the damage in the text.** Skills and ultimates together: about 15 % at level 5, rising to 40–45 % at level 20. One cast of an attacking ultimate is worth about two whole soldiers at level 5, two and a half at 10 and 15, four to five when evolved; a pure striker more, one who also throws down, frightens, shields or heals less (table `WANT` in the check). Before: 62 % of all harm at level 20. *Check:* `node check/harm.js` (levels 5, 10, 15, 20, sieges and open field; trials with `SET="…"`).
85. **Every deed carries its cause.** Whatever hurts, heals, shields or strengthens knows the cast it came from (`S.src`: general, skill, cast), also when it lands later: a wave on its way, a burning field, an arrow in the air, a trap, a bursting shield. New effects must pass it on, or limits and books are wrong. *Learned:* the first counter gave late effects to the skill that happened to be cast last.
86. **The wait follows the deed.** What a cast is worth is measured, not guessed: men struck down, healed, saved, extra damage, and 60 for each second an enemy is held. Four times the deed, not quite twice the wait. Skills wait 7-24 s, ultimates 33-66 s, and hardly two ultimates the same. An ultimate that turns out to do nothing gets a use, not a shorter wait (Dian Wei, Xiahou Dun). *Check:* `node check/worth.js`.
87. **The defenders hold about 70 %.** After every change of skills measure at two levels at least, 32 sieges each: skills serve the attacker more, because he comes in a crowd and chooses the moment. Then turn the walls, not the skills (gate, weak wall, arrows from above, fighting at home).

## Q. The books of a battle (`tally.js`, `deeds.js`)
88. **What is lost must be found again.** The damage in the books is exactly the life the other side lost, to the last man. *Check:* `node check/tally.js 4` and `node check/tally.js 2 field`.
89. **Extra damage and damage kept away belong to the one whose skill caused it,** not to the one who struck or was struck. Of several effects at once each gets its share.
90. **The report answers with pictures first:** one colour for each kind of deed (struck down, healed, struck harder, kept away, held fast), the picture of the skill with how often it was used, a bar for the whole. Exact numbers and words appear when the pointer rests on them.

## R. Great battles: twenty generals against twenty (`legion.js`, `ink.js`, `check/big.js`)
91. **Twenty generals a side are the most, everywhere:** at the start, with the reserves, with the drum and in every city. *Check:* `node check/big.js` counts them all the time.
92. **Four keys instead of twenty.** Generals stand in the bar sorted by troop (shields, horse, spears, bows), one key each; skills work by themselves, and one R releases every ultimate that is ready among those chosen.
93. **What is right for five is not right for twenty.** Trebuchets and bows add up, a gateway does not get wider. A great siege has its own weights (`RT.BIG.bal`): stronger gate and wall, and shelter for whoever stands behind the battlements. *Learned:* with the small weights the attackers won 12 of 12; stronger blows from the wall changed nothing, shelter did. In the open field every blow does 30 % less (`RT.BIG.slow`) and both armies have their own drill (`RT.BIG.drill`). Above level 12 the shelter grows with the level (`RT.BIG.rise`): twenty strong ultimates against one gate weigh more than the gate. *Learned:* the drill of the small field battle was still in force and made one army 23 % stronger; a weight tuned for one battle must never reach another one unseen. *Check:* `node check/big.js f 0 20`: 10 to 10.
94. **Never the whole garrison.** Three groups of riders and two on foot go out to burn the trebuchets; the rest holds the wall. *Learned:* half of the defenders fell in the open within one minute.

## S. Forty ultimates at once, on a weak machine
95. **Pictures behind CSS variables must be short addresses,** never the picture itself as text: with a sheet of icons written into the variable every change of a button cost 7 ms. `RT.sheet` makes the short address.
96. **Write to the page only what changed,** and never ask the page for a size in the middle of writing: `RT.sty`, `RT.cls`, `RT.spot`. Clocks in small pictures move in sixtieths.
97. **Words in the air are pictures, drawn once.** Numbers are put together from ten figures, names of ultimates are drawn ahead, one a frame. At most 7 names at once: the player's own first, then what is nearest to the middle; a name without a free place stays away.
98. **Far figures have thin bodies** (a third of the triangles; nobody sees it from there), men at rest are looked at every third step as long as nobody walks near them, the fallen keep their pose.
99. **Too slow? Give up what is seen least, in this order:** sharpness, sparks, the rhythm of far figures; then every second picture of the bars over the heads as long as the view stands still, and of generals far away; last of all time itself, which then runs a little slower. The picture never freezes. `G.load` 0, 1, 2 says how far it has come.
100. **Twenty in every list, too.** The report shows twenty generals on one screen (`.many20`), and one button lets everybody choose skills by himself: nobody wants to answer twenty questions after each battle.
101. **A city holds 8, 12, 15, 18 or 20 generals by its level** (real game, `SG.CityLimit`). Whoever is already there stays; only nobody more gets in. *Check:* `node tests/city-limit.js`.

## T. Twenty generals and one pair of hands
102. **The army knows what to do without being told** (`plans.js`). The player chooses a battle plan with a painted picture, the same plans the computer uses: four for storming a city, four for the open field, for the garrison its own mind. Every general follows it until he gets an order, and key O gives him back to the plan. With twenty generals a plan is chosen from the start, with five the player leads himself. Only the ultimates always wait for the player. *Check:* `node check/plans.js`.
103. **No dead minutes.** When nobody has fallen for a while after the storm began (seven seconds in a great battle, fourteen in a small one), everybody who stands about goes in where it is open or lays hands on the gate; engineers without a machine push the ram; a besieger who only waits runs out of patience after twenty seconds. *Check:* "quiet" in `node check/big.js`: at most half a minute.
104. **A beaten army breaks.** With less than a tenth of its men left against twice the strength the battle is over: nobody wants to hunt the last nine.
105. **No yard without a way out.** A free spot between a house and a tree that leads nowhere counts as solid. Whoever was pushed in there stood until the end of the battle. *Check:* `node check/plans.js`.
106. **The bigger the army, the slower the dying.** In the open field between great armies half the men are gone after 75 to 80 seconds, not after 45: enough for every ultimate to be used twice. Towards the end blows get their full weight back (`RT.BIG.slow`), otherwise the last generals dance round each other for minutes.
107. **Things of one kind share a picture, and only the four in the worst trouble call.** Five ladders are one picture with ×5; portraits at the edge of the picture are at most four; names over the heads never lie on top of each other: the chosen first, then one's own, for the others the bar is enough.
108. **One name, one thing.** A style name that stands for a thing of its own (a button) is never used for a state of something else as well: the skills button on the start screen was called the same as "this place is mine", and its shape lay as an orange wedge over the pictures of hill and village. Names of things and names of states are kept apart.
109. **The headline keeps its place.** Names of ultimates over the field give way to the line of text at the top, to the duels and to the goals; long names are shortened with dots (titles like King are left out in the duel list) and never run under a portrait.
110. **A plan must be seen.** The four plans of the open field once only nudged the computer's choices, and all four looked alike. Now each has an opening of its own (`roles`, `opens` in field.js): Hill, more than half of the foot goes up; Wings, riders sweep wide round both sides while the foot holds the middle; Ambush, some hide, riders draw the enemy past them; Village, it is held in strength. When the enemy is near, everybody goes by his own judgement again. The computer uses the same openings. *Check:* `node check/plans.js` (four plans, four places).
111. **No plan is simply the best.** After a change let every plan fight every other, both ways round: each should win between a third and two thirds of its battles.
112. **A blow from behind counts more** (`RT.FBAL.rear`, 30 %) in the open field: steel and hooves only, not in a duel, not for arrows and not for skills, whose damage has its own measure. It gives riding round somebody its worth. And between great armies the village sends five times as many volunteers (`many`), or it is worth nothing there.
113. **Clocks inside clocks must meet.** Something that happens "every 30th step" inside something that is only called on steps 7 and 22 never happens: the camp in the open field never healed anybody, and wounded generals stood there until the end. Whatever a place promises has a check that sees it happen. *Check:* `node check/plans.js` (the camp heals).
114. **Whoever goes the same way shares one map of ways.** Every goal needs a map of ways, and working one out takes several steps. Twenty generals with a goal of their own each threw each other's half-finished maps away; people stood there with an order and pressed against a tree. Now far goals are rounded (three steps far off, one step close by, never across a wall), 120 maps are kept instead of 40, and great armies get three times the working time (`share`, `MAPS`, `budget` in sim.js). Half a millisecond more a step, and dozens of stuck men fewer.
115. **A yard without a way out for horses is one, too.** Between two trees a man gets through, a horse does not. `main` in sim.js is the one great piece of ground everybody can reach, for people and for horses; nobody is put down anywhere else, and whoever is pushed off it is led back (`ashore`). Reserves used to arrive in the fence of their own camp.
116. **Wedged for two and a half seconds is enough.** Whoever presses on the spot though nobody stands in front of him is eased a hand's breadth along his own way (`squeeze`).
117. **Aim only as far as one can really walk straight**, even for the first three steps of a way: a point round the corner means pushing against the corner.
118. **A duel needs blows.** Two riders with a tree between them once stood opposite each other for a minute, and a whole camp waited for them. Whoever cannot get at the other one goes round (`go` instead of standing still); after four seconds without a blow both go their ways (`D.still` in combat.js). *Check:* `node check/plans.js`.
119. **Count only those who are really a threat.** Archers did not dare to come forward because four men stood right before their own gate. "The enemy is out" means at least four and a half steps in front of the wall.
120. **Every plan must be able to win.** Since the player chooses the plan, an average is not enough: small sieges stood at 75 %, but storm and camp had won none of 26 battles. The causes were blunders and not numbers: the camp stormed a minute before the gate fell; the storm let its riders wait right under the arrows and its trebuchets idle; the tower set off only when ram and ladders were already fighting. Look at one battle blow by blow before turning a number.
121. **A hidden company takes its surprise along.** In a great battle nobody walks past the wood. Whoever breaks out unseen strikes harder for the first ten seconds (`rush`), and comes out as soon as the lines have met or the enemy sits on the drum hill.
122. **Nobody waits within range.** Riders who cannot do anything yet stand at least thirteen steps before the wall.
123. **When only archers are left, they push the ram.**
124. **Every plan and every size has its own weight.** What a plan can do depends on how long the armies are out in the open; `RT.EDGE` (foe.js) weighs arrows and stones in the first ninety seconds of a storm, the garrison after a long siege, and the garrison that sees a tower coming. Judge on 64 battles or more, by plan and by size, never on one average.
125. **Whoever comes late is told at once what is going on.** A general given back to the plan, or just arrived, goes straight to where the others fight (`briefed` in foe.js). Without that he stood in the camp while the city fell.

## The battle inside the real game (real.js, calling.js)

126. **The battle knows only its letter.** The game sends plain data (who, how many, how strong, which city), the battle answers with plain data (who is left, who fell, what they learned). Neither reaches into the other; if the battle page does not open in time the computer decides the fight as before. *Check:* `node tests/battle-rt.js`.
127. **One table for levels and skills.** calling.js is loaded by the battle and copied into the game (`node tools/battle-page.js`, run it after every change to a skill). The same person has the same four skills on the sheet and in the field, whatever arms his troops carry now. *Check:* `node tests/battle-rt.js`, all people of all scenarios.
128. **One soldier stands for as many men as the biggest troop needs** (at most ten soldiers a troop). The report and the counters speak of men, never of soldiers.
129. **Nobody storms a wall on horseback.** If hardly anyone came on foot, riders get off (then archers take up spears) until two in five can carry a ram and a ladder. Armies in the game are mixed at random; every combination must be able to fight. *Check:* `ARMS=horse,bow node check/real.js 8 0 storm 1`.
130. **Plans must bear empty rows.** No climbers, no archers, one general: every list of a plan may be empty.
131. **Measure balance with twins.** Two armies made at random differ so much that 24 battles say nothing. `EQ=1 node check/real.js 16 0 storm 4` lets each army fight its own mirror image.
132. **What is not shown must still have its picture.** Aims, faces and icons that a scene leaves out (relief, difficulty, "another battle") are left out by the scene, not hidden by deleting functions others call.
133. **Names come from the letter.** The lord's family name on every banner (written as the flags on the map write it), the city's own name on the board over the gate; nothing painted into a texture may name a person or a place that is not there.
134. **The numbers on the screen are the numbers of the game.** The counters start on the men the letter sent, not on soldiers times a thousand; a soldier who stands for fewer men is born with fewer and cannot be healed beyond them.
135. **Slow pictures never hold up a battle, and never stay blank.** Faces still being painted when the battle opens are sent after it and put in place.
136. **Whatever a player has earned must count in the fight.** Weapons, armour, offices, bonds, auras, traits and troop types go into one attack and one defence factor (js/battle-math.js, the numbers on the character sheet); the letter carries them (`k` for the soldiers, `a` and `d` for the general). *Check:* `node tests/battle-rt.js`, part 2.
137. **A plain click towards the enemy is an attack.** The right click on the ground asks `S.meant()`: a goal near an enemy and no farther from him than now means "go there and fight", a goal away from him means "get out" and nobody turns round. Never let men walk into the enemy without striking back. *Why:* the user lost three field battles of three; a newcomer who clicked on the ground won 16 of 100, with the attack-move 75. *Check:* `check/newfield.sh 4 "walk some"`: both the same.
138. **Balance is measured from the player's chair, not between two computers.** Two computers were even while Wei's soldiers hit 13 % harder than Shu's, and the player led Shu: with simple, sensible orders he won 40 of 100. Every scene has a check that plays like a newcomer: open field at the equal setting "some" and "all" win 70–80 of 100, one single click for everybody not much more than half. *Check:* `check/newfield.sh 4 "some all watch"`, on either side, `LETTER=2|5|20` for battles as the real game writes them.
139. **The player's idle men think a little, too (open field).** They go to help friends who fight within six paces; who was sent to fight and finds nobody goes on to the next enemy in sight; who was never given an order joins some seconds after the fight has begun. "Hold" keeps everybody where he stands, and who was sent away by a plain click stays there. *Why:* twenty generals a side cannot be led one by one: the newcomer went from 0 to about 60 wins of 100.
140. **Whatever can be pointed at tells more, on every screen.** A window under the mouse belongs to the whole page, not to one layer of it: the old one lived inside the battle display and never showed over the report. It brings the picture, the numbers as coloured bars and what the thing does; a tap opens it on a touch screen. *Check:* hover a medal, a pin, a face and a skill on the report, and a skill in the lessons.
141. **The report tells the battle as a story, from recordings that change nothing.** `story.js` watches (men on both sides once a second, who fell to whom, every ultimate and what it did, gate, reserves, camps); it never draws a random number. New turning points are added there and get a picture and a sentence in `review.js` (MOMENT). *Check:* `node check/story.js`: the same battles end the same to the last point with and without it.
142. **A new screen uses class names of its own.** `own`, `foe`, `top` and `bd` already meant something in the battle display and hid half of the new page. Before adding a block to style.css, look for each new name in the file.
143. **Famous gear works in the real-time battle, and its words come from its numbers.** `design-v4/items/relic-rt.js` is the only table: one entry per clause of the description, the building block writes both languages and the effect. Never write a description by hand. After a change: `node design-v4/items/relic-rt.js && node tools/gen-items.js && node tools/i18n-build.js`. *Why:* 127 descriptions still spoke of days, grid squares and orders from the shelved battles in turns, and almost none of it did anything. *Check:* `tests/battle-rt.js` section 4b.
144. **A relic power needs no key.** It works by itself on cooldown like the three basic skills (rare 35 s, epic 40 s, legendary 45 s; the first time 9 to 17 s after the first clash). Only the ultimate waits for the player. It is shown small under the four skills, in the colour of its rarity, with what it does on hover.
145. **What a piece is worth is measured, not guessed.** A general's whole output in a field battle of four a side is about 15,000; one piece adds on average 430 (rare), 1,550 (epic), 1,750 (legendary). With famous gear on 60 % of the places on both sides a city still holds about two times in three. *Check:* `node check/relics.js 4` (no failure, exact books, every power used), `EQ=1 REL=0.6 node check/real.js 10 0 storm 6` against the same without `REL`.
146. **A new thing in the report gets a place of its own.** Gear stacked under the weapon made every row three times as high; more than six tiles fell behind the buttons. Lists that can grow get their own column, and the tiles get smaller, never a second row nobody sees. *Check:* a general with two pieces on "The battle" and on "All skills".
147. **Every stat on gear does something in battle, and one table says what.** `sheet.js` lists all 24 stats with name, meaning, worth and upper limit. The battle rules (`gear.js`), the item window, the general's page, the smithy and the report read the same table, so a tooltip can never promise something the battle does not do. A stat that does nothing is removed, not hidden. *Check:* `node check/gear.js books 2 5` (every point of damage added by gear is in the books), `node check/gear.js` for one stat alone.
148. **Gear scales everything a general does:** blows, arrows, skills, ultimate, healing, shields, health, defense, block, speed of the blows, waiting time of the skills, walking speed, and half of the main ones for the troops. The caps on skill damage against soldiers (rule on healthy soldiers) still hold: gear lifts them a little, never away.
149. **The worth of a stat is measured.** Six generals against the same six, one side with a set amount of that one stat, 80 to 120 battles; the weight follows from the margin. Guessing was wrong by up to three times (piercing far stronger, attack speed and movement far weaker than they look).
150. **A tier is a promise.** Strength comes from tier and rank only, and the bands do not touch: the weakest rare is about 1.6 times the best uncommon in its slot. Inside a tier ranks I to III differ by up to a fifth. *Check:* `tests/items.js` refuses the catalogue otherwise.
151. **Both sides with equal gear must not move the balance.** Health and defense grow about as much as damage, otherwise well-armed sieges would end in a minute or never. In the field that was enough (12 to 16 in 28 battles). In a siege it was not: walls, towers and gates wear no gear, and the attackers won half instead of a third. So the garrison's own gear also strengthens its walls (`RT.GARRISON`, 17 % for every 100 strength points a defender wears on average): 27 of 40 held, with gear and without. *Check:* `EQ=1 REL=0.6 GEAR=3 node check/real.js 10 0 storm 6` against the same without `GEAR`.
152. **A general's health is a stat of its own** (0 to 100), not a by-product of War. It decides 60 to 112 % of the base; levels and gear come on top.

## Battlefields that match the map (`lands.js`, `landsfx.js`, `../../js/battle-ground.js`)

| Ground | What it does |
|---|---|
| Farmland | paddies slow everybody, dikes and roads stay dry |
| River crossing | bridge dry but narrow, fords wide but slow, bows reach across |
| Mountain pass | gap for riders, saddle for whoever wants to strike from above, hidden gully on foot |
| Forest | men on foot hide, arrows fail, clearings are for bows, tracks for riders |
| Open plain | riders are faster and charge harder, shallow hollows, few places to hide |
| Desert | soft sand slows, firm ground between the dunes, crests give height |
| Shore or marsh | reeds hide, mud slows, a firm bank in the middle |

153. **One plan for rules and picture.** `RT.lands({k, seed, ...})` works out soil, height, trees, stones, houses and everything solid; the simulation and the drawing both read that plan and neither adds anything of its own. *Check:* in the browser `G.L.built` against `G.L.blocks`: nothing big on the field without a solid circle.
154. **Everything that decides a battle is mirrored, everything that only looks is not.** Ways, hills, woods, village and drum are the same for left and right (equal walking time to every place, at most 12 % apart); tufts, stones, colours and the north side differ with the place. *Check:* `node check/lands.js 0`.
155. **The road avoids what makes a ground.** Roads on the map run round mountains and woods, so points on the road alone gave farmland everywhere. The classifier also looks 1.5 units to both sides, and weighs what share of the way is river, rock, wood, sand or shore. *Check:* all roads of both maps, count the kinds: every kind that exists in the region must turn up.
156. **Both directions, one ground.** Whoever marches from A to B or from B to A fights at the same place; only a landing from the sea always takes the shore of the target. The seed comes from the two names, never from the date or the armies.
157. **Riders have ways of their own.** Woods, sand and mud cost a horse more than a man, turf less (`costH`), so riders go round and men on foot go through without anyone telling them. One shared table made riders walk through woods at half speed.
158. **"Stuck" is measured from the order, not from the last step.** The first measure counted the time a man had stood waiting on purpose, and the old ground looked as bad as the worst new one. The clock starts when he has an order and nobody to fight. *Check:* `SAY=1 PLACES=0 node check/lands.js 40` names every one.
159. **A horse in the angle of two tents is led out.** Easing it into the next cell did not help, the tents pushed it back in the same step; some stood there for half a minute. It is led from cell to cell until it is out (`u.lead`). Also right for sieges and for the old ground.
160. **An archer needs a bank, not a ford.** Whoever shoots stays on his own side of the water; only when nobody is in reach does he cross. Otherwise the bows stood in the water, slow and hit harder.
161. **The camera opens on one's own men.** Whoever rides out of his city stands on the right; opening camera and film are mirrored for him.
162. **Before the battle: one picture of this very ground, three details, at most six words each.** The pictures are taken by the running scene, so they can never show another place. If the sheet is too high for the screen, the picture gives way, never the button.
163. **The land round a city changes nothing in a siege.** Trees keep their places and only change their kind; crops can be walked through; water, farms and boats lie beyond the edge of the field. So the balance of sieges cannot move with the place. *Check:* `G.L.h` is never below zero inside the field.
164. **Snow is a colour, not a thing.** Ground, trees and roofs change their colour in the shader or use the snowy sheet of the same size; no extra triangle, no falling flakes. A kind of tree that was never painted with snow is swapped for one that was (`FROST`), otherwise green crowns stand in the snow.
165. **A white plain is an empty plain.** Under snow the grass, the paths and the soft hills vanish, and nothing is left to look at. So the snow lies thinner in long belts of dry grass, is trodden away on the tracks and blown off frozen pools; the ground swells a little (only to look at, `rise` and the rules know nothing of it).
166. **What a ground is about must be in sight when the battle opens.** The camera stands 11 fields from the middle and shows both the own men and the river, rock, wood or crops; farmland has tilled strips right before the camp, not only round the village.
167. **The small map wears the same season as the big one.** `RT.mapTint` (open field) and `RT.outTint` (siege) take grass, dryness, snow and water from the same letter as the ground.
168. **A duel without blows ends.** "Nobody moves for four seconds" was not enough: two generals circled round a stone, always moving, never near enough to strike, and the battle did not end in ten minutes. Eight seconds without a blow part them as well, and for six seconds they fight like everybody else. Only in the open: a siege has its clock, and there the same rule moved the balance (30 of 40 held instead of 27). *Check:* `node check/lands.js` reports every battle without an end.
169. **What a kind of troops is worth is measured with armies that lean on it.** The share of men left at the end always flatters riders, who can leave a fight. `check/landarms.js` lets armies meet that have two generals more of one kind: over all eight grounds the four kinds win between 47 and 52 of a hundred, and another kind is the best on another ground. *Check:* `node check/landarms.js all 3`.
170. **On a low window tables scroll inside, buttons stay free.** The tables of the report ran over the button to go on at 540 points of height. *Check:* a picture of the report at 960 × 540.
171. **Change the size of the picture before drawing, never after.** `setSize` empties the canvas; done after the draw, the empty canvas is shown for one frame, a pale flash each time a slow machine lowers its sharpness. `adapt` runs before `tick`. *Check:* record the order of `setSize` and `render` over 300 frames with `G.fa = 0.05`.

## The pirate haven (`haven.js`, `havenfx.js`, `../../js/growth-haven.js`)

A landing on an island: beach and ships on the left, the den before the cliff on the right, the lookout on the way, the captives beside it, a thicket where pirates lie in wait, a jetty where their ships come in.

172. **An enemy who waits makes a battle.** When all pirates walked to meet the landing, every battle was one crowd on the beach. Now each post is held by its own men, who stay until somebody comes near, and the den sends help only when it is attacked, when both posts are lost, or after `HV.rest` seconds. The player fights three small battles instead of one large one and chooses the order. *Check:* `SAY=1 node check/haven.js 5` lists what happened when.
173. **A clock the player can stop is better than a clock that runs out.** The fire on the lookout calls the ships at sea after `HV.signal` seconds. Take the lookout and they turn away, before your eyes. Its picture among the goals counts down and turns red for the last fifteen seconds. *Check:* the check prints how often the signal was stopped (45 to 70 of a hundred) and how often the ships came (30 to 55): neither may be rare.
174. **Whoever is set free fights at once.** Captives come out of the pen in groups of `HV.folk` and fill the companies that lost men; there is one figure less behind the bars for each that joins.
175. **A captain on foot is stronger than the same captain on a horse.** Nobody can ride him down or draw him away, and he always stands among his men. Putting the pirates' captains on foot turned eight wins in ten into three. Measure again after every change of who rides.
176. **Fair dice in every check.** Armies drawn from a weak generator (`x * 9301 % …`) came in streaks: the same setting gave 60 and 95 of a hundred with another first number. `check/haven.js` and `HavenBand` use the same good generator, and a group of forty now lands within eight points of the next.
177. **What the game promises is measured, not felt.** The panel first judged a landing by the number of men. Weak officers with enough men lost while it said "You should win". 470 battles showed what decides: how many generals sail (most of all), their war, their level, then men. `HavenBand.chance` is fitted to them, and `check/haven.js` compares the promise with the battles it plays: more than 18 points apart is BAD.
178. **Water needs depth where nothing lies under it.** The sky is drawn last and paints over everything that leaves no depth. Over open sea without ground the water showed a hard slanting edge. *Check:* a picture from low over the beach towards the sea.
179. **Men behind bars must be seen.** The first pen had a roof and nobody understood it. Bars, one small shelter, and people who raise their arms when the gate opens.
180. **Fighting it yourself has to pay, and leaving it must stay possible.** The same panel offers both: your own battle brings half as much loot again, battle experience and most of the wounded (`BattleRT.HOME`); leaving it to the officers always succeeds, costs more men than before (`Sea.Z.lossMe`), and needs the full number of men.
181. A steep rock is never a bump in the ground: the height picture is too coarse and makes cones of it. Rocks in the sea are bodies of their own (`RT.stacks`), with beds, clefts and a turf cap, inside the mesh of the ground, over a shoal just below the water.
182. Moored ships have their sails down, and a ship that lands lowers them; nothing tall may hide a place that is fought for.
183. Lists at the edge of the screen (duels) start below the strength bars at every window size.
184. What looks solid is solid. The bars of the pen were only a picture and men walked through them (`B.pen`); and who is set free comes out of the gate (`place.door`), not out of the middle of the ring.

## The bandit stronghold (`lair.js`, `lairfx.js`, `../../js/growth-lair.js`)

A stockade on a terrace of rock at the end of a valley: the log pile on a spur over the road, the yard with the stolen goods at the lower way, two thickets, three ramps up.

185. **A danger is shown on the ground before it strikes.** The road the logs will take glows for as long as the man with the axe needs (`LR.first` seconds after somebody came onto it), then the trunks roll. Run through between two volleys, go round, or take the pile, and it is over. *Check:* the check prints men lost to the logs: one to five companies' men in a battle, never the reason for a defeat.
186. **Whoever lies in wait gives himself away to those who look.** Birds circle over the thicket while somebody hides in it and fly up when he comes out. There is no message.
187. **Those who lie in wait stay there.** The rule "outnumbered, so the ambush is given up" holds in the field, where both sides may choose; bandits before a stronger army left their thicket in the first second. `A.sit` keeps them until the goods are touched or time is up.
188. **Give the enemy a wish and the player can use it.** The bandits come down for their loot. Take the yard first and you fight them below, without ramps and palisade; storm the hall at once and you fight uphill but may catch the chief alone.
189. **The living are worth something.** When the chief falls the rest give up, and a quarter of those still alive join the winner (`Lair.JOIN`). So the best battle is the short one, not the one that kills everybody.
190. **What is drawn sorted by distance needs an order.** The ground is drawn in the same pass as glass and mist. Birds, ribbons and marks without a `renderOrder` of their own were painted over from some places of the camera and not from others. *Check:* look at every such thing from three sides.
191. **The last file wins.** `real.js` is loaded last and sets `RT.leave`; what `haven.js` had wrapped around it was gone, and the reward for freed captives never arrived. A ground adds its own words with `RT.more(S)`. *Check:* `node tests/lair.js 7`.
192. **A weak enemy is few, not only feeble.** Three captains of the lowest level still beat two generals of a young realm half of the time, because captains bind captains. The weakest lair has two. *Check:* `node check/lair.js 14 0 1`.
193. **Ask rarely, and only when the answer matters.** Two generals cross blades five to ten times in a battle. The player is asked at most twice, only for rulers, famous fighters, old enemies, open fights and underdogs, and the longer nobody asked, the less it takes. *Check:* `node tests/duel-trigger.js`, part 1.
194. **A number shown to the player is measured, and measured where he meets it.** The chance to win a duel came first from strength alone and said 41 % for a war of 60 against 98: war and level count by themselves. Two generals alone in a field then gave numbers that were too sure; in whole battles, with soldiers around, the weaker one wins twice as often. *Check:* `node check/duels.js 1 40` for the order.
195. **What the player does himself pays more, what he leaves alone costs nothing.** The duel nobody takes over runs exactly as before. The extra reward is highest where the computer would lose.
196. **Losing a fight is not losing everything.** Damage dealt stays, whoever wins; whoever holds out gets away alive.
197. **Never leave the battle hanging on something else.** The page that shows the fight has to say "I have it" within six seconds, a fight that fails is replaced by the built-in one, and if that fails too the two fight on by themselves.
198. **Two worlds are joined by one picture.** Going from the battle into a duel, the page above gets the last picture of the battle and cuts it; the other world is loaded behind a full screen that is worth looking at, never behind black. The way back shows the result first, then the same spot. *Where:* `js/duel-cut.js`, independent of the fighting game.
199. **Another game is a guest: give it the machine, take only its verdict.** While the fighting game is open the map, its animations and its music rest. Only a finished match counts; walking out means no winner and no second fight. What the guest cannot be told (wounds) goes into how hard it is, and its health bar is read as a share of what the general brought along. *Where:* `js/duel-fourseas.js`. *Check:* `node tests/duel-trigger.js`, part 4b.
200. **The duel is fought where the battle is.** Every kind of battle has a background of its own, and no two share one: the card says where the armies stand, the fighting game gets the place. A siege or snow counts before the ground. New backgrounds keep to the look of the fighting game: dark frames left and right, a calm middle behind the fighters, a flat floor at the same height. *Where:* `SG.FourSeas.stage`, `tools/fourseas-stages.py`. *Check:* `node tests/duel-trigger.js`, part 4b.
201. **What a general carries counts in the duel, and the player sees it before the first blow.** Wounds, ultimate, war, intellect, level and every piece of gear go along, with the same numbers as in the battle. The transition shows piece by piece what it gives and adds it to the totals; what gives nothing in a duel is shown and says so. Nothing is shown that does not count. *Where:* `js/duel-gear.js`, `SG.DuelCut` kit, `tools/slim-fourseas.js` (edge). *Check:* `node tests/duel-trigger.js`, part 4c.
