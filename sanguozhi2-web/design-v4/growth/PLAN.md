# Building Growth, step by step

Every step below is playable and testable by itself, and the game stays complete after each one. The design is in `GROWTH.md`, the numbers in `sim.js`. Sizes are rough lines of new or changed code: **S** under 400, **M** 400–1,000, **L** 1,000–2,000 (art and translation not counted).

## Decisions for the owner

| # | Question | Recommendation |
|---|---|---|
| 1 | **What limits a month without orders?** Officers' time (one job each), or resources alone? | **Officers' time.** Resources alone would let a rich realm do everything, and the choice would be gone. |
| 2 | **A rival completes a peaceful victory. Is the campaign lost?** | **No.** That road closes, the rival is honoured, you play on. On Hard it may count as a defeat. |
| 3 | **May conquest end at two thirds of all cities,** with the rest submitting? | **Yes,** with a button to fight on to the last city. |
| 4 | **May computer conquerors be slowed** so that ten to twelve rulers are alive after ten years, not about five? | **Yes.** Without neighbours there is nobody to trade or ally with. War players still find strong enemies. |
| 5 | **Refuge:** after losing the last city, a friend gives you a small one, twice at most? | **Yes.** It is true to the period and makes risk bearable; Hard may switch it off. |

Taken as settled unless the owner objects: 宝物 becomes the name of the new resource, and the equipment slot of that name is shown as Relic 秘宝 (only the label changes; the inner name `treasure` in `js/items.js` stays, so saves are safe).

## Ground rules for all steps

- **New files:** `js/growth-data.js` (goods, techniques, buildings, numbers), `js/growth.js` (rules, no drawing), `js/growth-screen.js` (screens). Load them in `index.html` after `engage.js` / `engage-screen.js`; add the rules files to `RULES` in `tests/v4-load.js` and to `tests/load-order.js`.
- **Plug in, do not rewrite.** Effects go through `SG.Mods.provide(...)` (`project`, `popGrowth`, `cityDef`, `expBoost`, `order`…), month work through `StrategyAI.on(phase, …)`, computer spending through `StrategyAI.onSpend` and `SG.AIBudget`, results through `Commands.record` and `js/domestic-tiers.js`.
- **One switch:** `SG.Balance.Growth.enabled`. Off means the game as it is now. Remove it after step 12.
- **Saves.** They live in players' browsers. Keep `SAVE_VERSION` 4 and the slot names. Register one new top-level field with `GameState.addSaveKey('growth')`, and module `growth` in `ORDER`, `RANK` and `DISCOVER` of `js/migrate-v4.js` after `engage`. A save without the field then gets `migrate(G, 4)` by itself and the "new system" card (`g.systemsAdded`). Per city only small plain fields: `c.gr = { b:{…levels}, call, stock, foc }`. Never change the order or ids of cities, officers or factions. Cravings, prices and wishes come from the seeded generator wherever possible, so little is stored; aim for under 40 KB more on the world map and check it against the quota handling in `saveSlot`.
- **Growth of the save is versioned inside:** `G.growth.v = 1, 2, 3…`; each later step raises it and fills its own missing fields.
- **Text** in plain Chinese in the source with English in `js/i18n-en.js`; new terms go into `i18n/GLOSSARY.md` first.

## Steps

### 1. Wood, minerals, treasures · M
You see three new stores, camps on the map, and finds when searching.
- `js/growth.js`: realm stores, monthly output from the marks per city; `js/growth-data.js`: the table from the appendix of `GROWTH.md`.
- `js/model.js` `Commands.search` through the existing hook `Commands.searchItem`; coordinate with the finds planned in `PLANNED.md` §3 and `searchHidden` in `js/items.js`.
- `js/shell.js` top bar; `js/shop-screen.js` sells wood, minerals, treasures; camps drawn beside `js/ports.js`.
- *Old saves:* wood and minerals of twelve months, one treasure.
- *Test:* new `tests/growth.js` (stores never negative, saved and loaded alike); extend `tests/save-v4.js`.

### 2. Costs instead of orders · L, the riskiest step
Orders vanish; each officer does one job; actions show their price.
- `js/model.js`: `tokensFor`, `tokens` stay in the save but are no longer read; a price list `SG.Growth.cost(cmd, …)` checked in every command of `Commands` (`develop`, `recruit`, `train`, `search`, `hire`, `reward`, `move`, `transport`, `ally`, `discord`, `persuade`…).
- `js/strategy-screen.js`: `useToken` and its fifteen or so callers; `js/engage-screen.js` `spendToken`; `js/generals-screen.js`; "no tokens" messages in `js/character-screen.js` and `js/shell.js`.
- `js/registry.js` `SG.Clock` counts the day by orders used: let it count jobs done.
- `js/strategy-ai.js`: `planFaction` and `actCity` run on `tokens`; replace by free officers and purse, keeping the old order of business.
- Raise prices of gear and titles or cap their share (`Balance.AIBudget`), since incomes rise from step 3 on.
- *Test:* `tests/sim.js`, `tests/econ.js`, `tests/v4-all.js` must stay within their limits; compare 48 all-computer campaigns before and after.

### 3. Buildings, houses, smithy, governors · L
Eight buildings to raise, room by houses, callings, posts, a governor's focus.
- `js/city-layout.js` `stageOf`/`stages` and `SG.Econ.stageOf`/`cityLevel` in `js/econ.js`: read the new levels; the drawings already have five stages.
- `js/paint-city-view.js` `ZONES` (build, smith, houses) and `js/city-view.js` for the panel.
- `Engage.startProject` keeps the 13 one-time projects as "special works" beside the levels.
- Forging: `js/items.js` (grant, uniqueness of legendaries).
- *Old saves:* level = drawn stage + 1, never lower than what is seen now; seated governors become governors.
- *Test:* `tests/city-layout.js`; openings compared as in `sim.js` T1. **First proof of the design:** a careful player must clearly beat one who builds at random. In `sim.js` that is not yet so (GROWTH §15, weak spot 1), so callings and local gifts have to be strong; try three instead of four levels of room per houses.

### 4. Goods, cravings, caravans, trading houses · L
- Replace the inside of `caravanLimit`, `investMax`, `caravanTargets`, `sendCaravan`, `caravanReturn`, `caravanPass` in `js/engage.js`; keep the function names, the achievements and the running caravans.
- Trade map on `js/paint-map.js` and `js/map-view.js`; standing routes; profit shown before and after.
- *Old saves:* caravans under way finish by the old rule.
- *Test:* a repeated route must earn 40–70 % of chosen trips; no good may be unsellable for a year; every city of 220 has both goods.

### 5. Ships, seasons, pirates · M
- `G.seaLinks`, `SG.Ports.of`, `SG.EngageData.river`; ships as caravans with other numbers; monsoon and winter rules; tolls.
- Pirate nests: reuse the sea bandits (海寇) and postures of `js/battle-events.js`. The battle itself depends on the new battle screen; until then use automatic results.

### 6. Techniques · M
- Data for 62 cards, draw and keep, patronage, spread by treaty and spy; providers per school.
- Screen with three cards; notices when a rival masters something first.
- *Old saves:* three techniques by year, drawn by the seed.
- *Test:* over 200 campaigns no technique is taken in more than 85 % or fewer than 10 %.

### 7. Rulers' natures and the pace of war · M, needs careful measuring
- `js/strategy-ai.js`: a nature per ruler (`f.nature`), used in `planFaction` for spending, posts and attack appetite; just cause and at least two months' warning. The existing finding "bad relations must not make the computer more aggressive" stays true: relations only lower the chance.
- `js/tension.js`: ruling cost from the seventh city, pay above 20,000 men. Keep over-extension and winter losses, drop what doubles.
- *Goal:* 10–12 rulers alive after ten years on the China map (now about 5), 50–60 on the world map; no ruler above half of the map before year 15 in most campaigns.
- *Test:* `tests/tension.js` and the campaign runner used for `design-v4/integration/results/`.

### 8. Wishes, favours, league, hired men, refuge · L
- `js/engage.js`: `addPact` gets kinds `scholars` and `league`; favours beside `rel`; `submit`, `protect`, `tribute`, `aiDemand` stay. Tribute grows dearer each year.
- Hired and allied troops join in `js/strategy-ai.js` (defence) and in the attack dialog.
- Cities that ask to join; buying a border city; settling empty cities at a cost.
- Refuge in `GameState.checkFactionDeath` (`js/model.js`) and `gameOver` (`js/strategy-screen.js`).

### 9. Three peaceful victories and the Year of Trial · M
- `Engage.victoryMonth` / `victory`: the milestones and the proclaimed year as `G.growth.race`; computer rulers use the same function.
- 王道 is replaced by the new conditions; 天命 and 万国来朝 stay and gain the Year of Trial.
- World map: regions 2/5/8 of 13; votes 40 %; profit ×1.5. **These world numbers are estimates; `sim.js` only knows the China map.**
- Conquest at two thirds, if decision 3 is yes.
- *Old saves:* progress is computed from what is there; trade profit, prestige and order already exist.

### 10. Civil careers · M, after the battle side's levelling is settled
- Needs from there: shared `level`/`exp`, `Progress.gain`, skill points usable for either side, a shared skill screen.
- Until then only career experience is counted, so nobody loses anything.

### 11. Events, seasons, help · M
- About twenty cards in `js/engage-data.js`, the seasonal extras, Matters of the month, help pages, sounds, celebration moments (reuse `js/domestic-fx.js`).

### 12. Balance in the real game · M
- `tests/growth-styles.js`: the six styles of `sim.js`, but playing the real rules in Node through `tests/v4-load.js`, on both maps and in all periods (five periods are being prepared by another helper).
- *Goal:* each active style wins 45–75 % in 25 years; idle play almost never; repeated routes and undefended peace clearly worse; careful play wins at least 15 points more often than random choices. Then remove the switch.

**Order.** 1 → 2 → 3 → 4 give a new game already. 5, 6 and 7 can be done in any order; 8 needs 7; 9 needs 4, 6 and 8; 10 waits for the battle side; 12 last.

## Risks

- **Choices that do not matter enough** are the design's weakest point in the simulation. If steps 3 and 4 do not cure it in play, stop and rework them before building further.
- **Step 2 touches almost everything** the computer rulers do. Do it alone, with before-and-after campaigns.
- **Step 7 changes a tuned war.** If ten rulers cannot be reached without making war dull, lower the needs of the Kingly Way instead of weakening conquerors further.
- **Too much on one screen.** If playtests show more than about four decisions a month, cut Matters to two and let governors start at two cities.
- **Overlap.** Items found while searching (`PLANNED.md` §3), the battle redesign (hired troops, pirates) and the new periods touch the same places; agree on names before steps 1, 5 and 8.
