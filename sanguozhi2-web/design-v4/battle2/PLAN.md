# Plan: from the present battle to the new one

Size: **S** = small, one file; **M** = several files; **L** = a large piece. No calendar times: nothing here has been built yet, so I have no honest basis for them.

Ground rules
- After every step the game is complete and playable. The old battle stays available until step 7.
- One switch, `SG.Battle2.enabled` (setting "New battles"), chooses the battle. Off = exactly today's game.
- Another helper is changing officers, stats and periods, another the peaceful side. Steps 3–5 touch the same places as `design-v4/growth/PLAN.md` step 10; agree on the civil choices before step 4.

---

## Step 0 · The prototype (M) – decides the camera

A page of its own, `battle-proto.html`. It changes nothing in the game.

**Must show**
1. **The same fight, two cameras:** (a) free 3D camera (turn, tilt, zoom), (b) fixed view from above that follows the chosen officer. One button changes between them **in the middle of the fight**.
2. **The painted turn view** on a second button, simple but real: arrows, marked areas, Go. This proves the seamless switch to the eye, not only in the test.
3. **Officers of Shu in living ink:** Guan Yu, Zhang Fei, Zhao Yun, Zhuge Liang, Huang Zhong, with Liu Bei and Ma Chao to swap in. All seven have art in `design-v4/characters/shu/` and a hand-made kit. Against them Cao Cao, Xiahou Dun, Zhang Liao, Dian Wei, Sima Yi, as simple figures in Wei colours.
4. **Two battles:** 3 against 3 (about 1½ minutes) and 5 against 5 at a river.
5. A result card with "pick one of three", so that the feeling of a whole battle is there.
6. A small meter: pictures per second, draw calls, step time; and a switch "weak computer".

**New files:** `js/battle2/kits.js`, `js/battle2/core.js` (copied from here), `view3d.js` (three.js r158 from `vendor/`; both cameras), `view2d.js` (canvas), `input.js` (mouse, keys, touch → orders), `hud.js`.
**Look and learn from:** `js/battle-view.js` (ground, castle, arrows), `js/clash.js` (figures), `js/avatar3d.js`, `js/lowpoly.js`.

**Questions for the players** (at least five people, three fights each, both cameras in changing order)
- Which camera would you play twenty battles with? Did you lose sight of your officer?
- After a lost fight: do you know *why* you lost? Do you want to try again at once?
- Did your officers do too much on their own, or too little?
- Did you ever change between turns and real time in the middle of a fight, and why?
- Watch without asking: how long do they think per turn? How often do they use Quick March?

**Go on if** most players want another fight without being asked, can tell why they lost, and a weak laptop holds 30 pictures a second. Otherwise change the design first; that is what the prototype is for.

---

## Step 1 · The core inside the game, invisible (S)

- Add `js/battle2/kits.js` and `core.js` to `index.html` after `js/combos.js`, and to `tests/load-order.js`.
- New `js/battle2/bridge.js`: `toSetup(s)` turns the setup of `Conquest.prepare` (`js/strategy-ai.js`) into `create(...)`: officers with `SG.Arms.of`, `SG.Traits.of`, `SG.Specials.of`, gear from `SG.Gear.battle`, bonds from `G.bonds`, the map from `SG.BattleTerrain.generate`. `fromResult(S, s)` writes back exactly what `Conquest.apply` expects: `attackerWon`, troops, `routed`, `captives`, `progress`, `summary`.
- `bench.js` becomes `tests/battle2.js` in `tests/run-all.js` (short version, under a minute).
- *Playable:* the player notices nothing. A test plays 500 old setups through the bridge.

## Step 2 · Delegate 委任 and quick resolve use the new core (S)

- In `StrategyScreen.fight` (`js/strategy-screen.js`) "委任" calls `forecast` and shows chance, losses and reasons; `Conquest.autoResolve` stays as the fallback, also if an error occurs (as today).
- Battles between computer rulers can follow (`js/strategy-ai.js`, where `autoResolve` is called). Compare 25-year campaigns before and after: how fast realms grow must not change by more than a tenth.
- *Playable:* fairer, explained automatic results.

## Step 3 · The new battle, one view (L)

- The view chosen in step 0 plus the 2D turn view, called in `StrategyScreen.fight` at `SG.BattleController.run(s, playerSide)` → `SG.Battle2.run(s, playerSide)` with the same promise, so everything after the battle (captives, report, growth) works unchanged.
- **Keep:** `js/battle-terrain.js`, `js/arms.js`, `js/traits.js`, `js/specials-data.js`, `js/items.js`, `js/voice.js` (battle cries), `js/audio.js`, the encounters and postures of `js/battle-events.js` (as starting situations).
- **Not used any more by the new battle:** `js/battle-model.js`, `js/battle-controller.js`, `js/battle-math.js` (its `SG.Mods` stays; others use it), most of `js/battle-view.js`, `js/tension.js`, the battle part of `js/tactics-data.js`.
- **Duel:** `duelOk` opens the existing mode through `SG.DuelGame.perform(bc, a, b, extra)`; only the winner comes back as `{t:'duel', win}`. `perform` expects today's battle controller as `bc`, so `bridge.js` hands it a small stand-in with the same few functions. `fight-mode.js`, `fight-core.js`, `fight-chars.js`, `duel-game.js` are not changed.
- Help pages and a three-minute first battle that teaches one thing at a time.

## Step 4 · Levels 11–20, choices, starting levels (M)

- `SG.Progress` in `js/model.js`: `MAX_LEVEL` 20, `EXP` extended by 2600, 3080, 3600, 4160, 4760, 5400, 6080, 6800, 7560, 8360. Outside `model.js` only `js/engage.js` reads `MAX_LEVEL` directly; also check the level bars, `VET_PER_LEVEL` (level 20 would otherwise give +76 % in the old battle) and titles.
- New officer fields: `tal` (battle choices, a short text such as `"abaab"`), `civ` (civil choices, belongs to growth), `scars`.
- Troop limit: `SG.maxTroops` in `js/model.js` → 1900 + 17 × War + 13 × best stat. This changes the whole campaign: recruiting, food, sieges. Do it alone, with campaigns before and after.
- Screen: choices in `js/character-screen.js`; the present `growth(s, playerSide)` in `js/strategy-screen.js` shows level-ups and becomes the end card.

## Step 5 · Stakes and bonds (M)

- Scars, capture by encirclement (`u.sur`), ransom; duo attacks from `js/combos.js` and `G.bonds`; feats and "one of three"; deputies in the choice of the army (`SG.StrategyScreen`, sortie dialog).

## Step 6 · Second view complete, weak computers, touch (L)

- The other view gets the same finish; detail that lowers itself; portrait and landscape phones; colour patterns.

## Step 7 · Balance with the real officers, then remove the old battle (M)

- After the other helper's new stats and periods: `node bench.js --tune`, set the legends by hand (section 11 of `BATTLE.md`), 25-year campaigns on all maps.
- Remove the switch and the files that nobody uses.

**Order.** 0 → 1 → 2 → 3 is a new game already. 4 and 5 can change places. 6 before 7.

---

## Old saves

Saves live in the players' browsers. **None may break.**

- Battles are never saved half-way today, and that stays so. No conversion of running battles is needed. (The new state could be saved, 12 KB. That can come later.)
- `SAVE_VERSION` stays 4. Officers are saved as whole objects, so new fields survive. Missing fields get their defaults in `Progress.ensure`: no `tal` → recommended choices for the level, with a free new choice once.
- `exp` stays. Thresholds 1–10 are the same, so everyone keeps their level. An officer whose starting level by fame would be higher is raised to it: `exp = max(exp, start)`. Nobody loses anything.
- Today `Progress.ensure` caps `exp` at 2160. Officers at level 10 therefore start exactly at 10 and grow from there.
- Learned tactics (`tactics`) and specials (`specials`) stay in the save. The officer's own signature becomes the ultimate. Specials learned later become a *second ultimate to choose from* before a battle. This is not in the core yet.
- An old game file that opens a new save: `ensure` cuts `exp` to level 10 there. Therefore the previous version must not be offered beside the new one, or it needs its own save slot.
- Module `battle2` registers with `SG.MigrateV4.register`, after `combat`. Top-level field `battle2` (settings, statistics) through `GameState.addSaveKey`.
- Test: `tests/saves.js` and `tests/save-v4.js` with real old saves of versions 2, 3 and 4.

---

## Risks

- **Fun is not proven.** Hence step 0 before everything else.
- **Own initiative may feel like watching.** Three settings per officer (off, abilities, everything). If players miss control, leave dodging to them first.
- **Two views are twice the work.** Both only draw; they know no rules. If time gets short, the 2D view stays simple, never the rules.
- **The troop limit** changes the campaign. If it becomes too much, the battle also works with today's limit; scholars then fight as deputies.
- **`core.js` and the real map.** The tests use generated maps. Real maps from `BattleTerrain` may block roads; step 1 must test all of them.

---

## Decisions for the owner

1. **Camera of the real-time view.** *Recommendation:* decide after the prototype, not on paper. My guess is the fixed view from above for playing, with a free camera on a held key and in replays.
2. **May officers act on their own initiative by default?** Without it turns lose hopelessly against real time (5 % to 55 % in the test). *Recommendation:* yes, on by default, can be switched off for every officer.
3. **Level cap 20 instead of 10,** with choices at every second level, alternating between war and peace. *Recommendation:* yes. Old levels stay the same.
4. **A fairer troop limit** (1900 + 17 × War + 13 × best stat), so that Zhuge Liang leads about 3,800 instead of 2,500 men. *Recommendation:* yes, as a separate step, because it touches the whole campaign.
5. **Can officers die in battle?** *Recommendation:* normally no: wounds, scars, capture. A setting "Death in battle" when starting a new game, for players who want the full drama.
