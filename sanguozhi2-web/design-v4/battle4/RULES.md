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

Result with 60,000 men a side, scripted attackers (not a person), four plans, 8 battles each: **defenders win 22 of 32 (69 %)**. A battle lasts 2 to 8 minutes; 1 of 32 reached the 9-minute limit. The easier and the harder setting were last measured just before the final small change: weaker defenders (0.78) won 0 of 4, stronger (1.25) 4 of 4.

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
9. **A gate is passed in file.** Riders keep a horse's length, whoever is nearer to the gate goes first; after 1.2 seconds without progress the rule gives way so that nobody blocks for ever. *Check:* "bodies overlap". Known limit: 22 riders charging one gate at once still squeeze.
10. **Nobody rests in a gateway**, engines leave it at once.
11. **No order that cannot be carried out.** If the gate shuts behind a sally, those still inside guard it instead of walking against it. *Check:* "stuck".

## C. Seeing
12. **Nobody disappears behind a building.** Whoever is hidden shows as an outline in the colour of his side; the building stays whole. Only an open gateway lets the eye in. *Why:* cutting holes into houses looked like a fault.
13. **Trouble out of sight calls.** A general attacked outside the picture shows his portrait at the edge, on the side where he is; a click goes there.
14. **Say it with pictures.** No plain lines or shapes as signs: they are photographed from the game's own models (`icons/`). Text only for names and one short line.
15. **The pointer says what the click will do**, and whether it is a good idea.

## D. Fighting
16. **Every sort of troops has something it beats and something it fears**, and the player can see both. *Check:* `check/match.js`.
17. **An arrow meets what stands in its way, no more.** An open gate is free up to its arch, a breach up to the sky; a shut wall stops everything between two men on the ground. *Why:* a part of the open gateway counted as stone; archers shot at the gatehouse for minutes. *Check:* `check/win.sh`, battles that never end.
18. **Whoever cannot hit looks for somebody else.** No free curve to the target: forget him for 2.5 seconds, or go nearer if that was the order.
19. **The stronger side ends it.** When the attackers have few fighters left (crews of engines not counted), the defenders come out and finish them. *Why:* they stood still while three archers shot them down one by one.
20. **Every wall attack has an answer, every answer a price**: oil and stones against ladders, a sally against trebuchets (the gate is open meanwhile), a retreat to the choke point.

## E. Working on it
21. **Measure, change one thing, measure again.** With 32 battles the share of wins still swings by about 8 points; never tune on fewer than 24.
22. **Before every release:** `node check/ground.js` · `node check/audit.js . 0,1 3` (and 7, 8, 9) · `node check/match.js` · `check/win.sh 1 4 "3 7 8 9"`. Together about four minutes.
23. **A step of the rules stays under 1 ms on average** (now 0.7 ms with 126 figures), so that weak computers keep up. *Check:* `node test.js 1 3`.
