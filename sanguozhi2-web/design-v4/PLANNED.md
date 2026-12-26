# Planned updates

Agreed with the player, not built yet. The order below is the working order; each block gets its own design pass before any code.

## 0. Next: city screens true to their place, with a 2D ↔ 3D switch

- Every city's foreground and background are worked out from what really surrounds it on the map, in the direction the player looks: rivers, coast, mountains, desert, forest, fields, neighbouring land.
- Towns with a river dock or a sea port on the map show it in the city screen too: water, quays and boats on the side where they really are.
- (dropped by the user, 24 December 2026: no unique landmarks) **Every city gets something of its own**: a signature drawn from its real place and history (a landmark, a local trade, its boats, its street life), so visiting each one feels different.
- City screens get the same seamless switch between painting and 3D as the map, with no loss of detail.
- Sunlight, clouds, weather and the present colour vibrancy stay in both views.

## 1. Characters in living ink (in progress)

- Every officer on both maps gets the painted avatar and the moving full figure. Shu is done first and waits for the player's review (`design-v4/characters/shu/`).
- The model sheets (four sides, separate parts, colours, height, weapon) are the source for the 3D models; the eight side-view poses are the source for the 2D battle figures.

## 2. New battle screen: 2D turns and 3D real time in one fight

> **Decision (25 December 2026): fighting in turns is shelved.** It is true to the original, but boring. Battles are fought in real time. The mode is kept for later, in case an idea turns up that makes going back and forth between real time and turns seamless *and* fun.
> - Where it is: `battle4`, switched off by `RT.TURNS` (`game.js`). `index.html?turns=1` brings everything back: the switch, the button on the start screen, the eight-second turns. Both modes run on the same rules (`sim.js`), so whatever is improved in real time is there in turns too.
> - The real game still fights in turns until the real-time battle replaces it: `js/battle-*.js` stays until then and is then switched off, not deleted.
> - What a new idea would have to answer: why does the player *want* to stop the clock at that moment, and what can be done then that cannot be done while it runs?

- **First step: a small playable prototype**, before the real screen is built. The same fight, the same Shu officers in living ink, in two versions to compare: (a) full 3D with a camera the player turns freely, (b) a fixed view from above, in the manner of arena and classic real-time strategy games. The player tries both and picks the one that feels better.
- One battle, two ways to play it. The player can switch at any moment between the painted 2D view with turns and a 3D real-time view played like a real-time strategy or arena game.
- The switch must be seamless: same units, places, health, morale and facing on both sides, no loading, no jump.
- It must stay smooth on weak computers and in a browser: small pictures loaded when needed, light 3D models with simpler versions at a distance, everything for the other view prepared before the player presses the button, detail that lowers itself when frames get slow.

## 3. Finds while searching

**Built** (`js/growth-finds.js`, numbers in `N.find`; see `design-v4/growth2/IMPLEMENTATION.md` §18). The wish was:

- Every search has a chance to find an item or a piece of gear.
- The officer's **intellect** drives both the chance and the quality of the find.
- **Epic**: a rare event. It must feel exciting: its own moment on screen, with sound and glow in the epic colour.
- **Legendary**: extremely rare. Legendaries lie scattered in the regions of their historical origin and can only be found in cities of that region. The nearer the city is to the place of origin, the higher the chance, multiplied by the officer's intellect.
- Settled: about 11–14 % for a whole month of searching by an officer of Intellect 75–95, 5–6 % a month for a standing searcher; 7–10 % of the finds are epic. Every famous piece exists once; it is only found while nobody owns it and its historic owner is dead. Rivals search by the same rule. The old fixed hidden pieces use the same system.

## 4. Wood, minerals and treasures

- Three new things to own next to gold and food: **wood** (木材), **minerals** (矿石) and **treasures** (宝物).
- Treasures are found while searching. They can be exchanged for a large sum of gold, or used to craft certain epic and legendary items.
- Actions no longer cost orders. Each action uses up different resources instead, so developing the economy is what lets a ruler do more.
- To settle: where wood and minerals come from (terrain, buildings, region), the cost of every action, what limits a turn once orders are gone, how rivals pay, how old saves are carried over.

## 5. Economy, city building and trade (later, one large design)

The whole economy, city building and resource balance is designed anew: deeper, more fun, and with much more to do on the map itself.

- **Products**: every region and city makes common goods and its own special goods.
- **Demand**: the people of a city or region take a sudden liking to something at random, and its price there rises a lot. That rewards long trade routes, which carry a higher risk.
- **Sea trade**: ocean routes with ports and ships, and **pirates** who hunt them. The river docks and sea ports now standing on the maps are the starting points.
  **Built.** Rules, numbers and files: `growth2/IMPLEMENTATION.md`, "Sea trade". There is no battle between ships; that was left out on purpose.

## New 3D figures (battle4): match every general to the painted character art
Once movement and combat of the real-time prototype are approved: shape and colour each general's model after the character art (face, beard, hat, armour, outfit, weapon), used as a guide and never pasted onto the model. Order: the 13 generals of the prototype first, then all others with finished art. Special abilities also come back after that.
