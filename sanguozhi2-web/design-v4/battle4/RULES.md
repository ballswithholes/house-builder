# Storm the City: the rules in short

One field = 2.5 metres. The game runs 30 steps a second. A figure stands for 1,000 men.

## The ground
- 20 fields of open ground, the wall, then 30 x 34 fields of city (74 x 85 m, open ground about 4,800 square metres; before: 2,000).
- Behind the gate a drill ground (`RT.AVENUE.yard`), from there a paved avenue to the palace, two paved cross streets, lanes at least three fields wide between the house blocks. Six stairs lead up to the wall.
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

## Balance
All numbers in `RT.BAL` (`world.js`), measured with `node test.js 1 <plan>`; plans: 3 ram, ladders and tower at once; 7 everything one after the other; 8 stones first, then a manned tower; 9 the guarded trebuchets.

Result with 60,000 men a side, scripted attackers (not a person), four plans, 18 battles each: defenders win 51 of 72 (71 %, measured after the gateway fix). Weaker defenders (0.78): 5 of 16. Stronger (1.25): 16 of 16.
