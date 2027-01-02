# Plugging a fighting game into the battles

When two generals lock blades in a battle, the player can press **F** and fight the duel in person.
The battle stops, a fighting game opens, and the battle goes on where it stopped with the result.
The game's own duel (`js/duel-game.js`) is the stand-in. Any other fighting game can take its place.

## What the fighting game has to do

1. Run in a browser, on the same page (a canvas or an iframe of its own is fine).
2. Take two fighters with their numbers.
3. Say who won and how much health both have left.

```js
SG.DuelPlug.use({
  name: 'My fighting game',
  async play(card) {
    const box = document.createElement('div');            // cover the page yourself
    box.style.cssText = 'position:fixed;inset:0;z-index:100';
    document.body.append(box);
    const game = await startMyGame(box, card);
    await card.ready();                                   // your picture is up: the face-off is cut open; start the clock after this
    const r = await game.finished;
    box.remove();                                         // tidy up before you answer
    return { win: r.iWon ? 1 : r.timeUp ? -1 : 0, me: r.myHealth, foe: r.foeHealth };
  }
});
```

Load that file after `js/duel-plug.js`. `use()` returns a function that unplugs it again.

## The way in and the way out

The game does both by itself, whatever fighting game is plugged in (`js/duel-cut.js`, above everything else on the page):

- **In:** the camera dives at the two generals, a blade cuts the battle in two, the two portraits face each other. This covers your loading time.
  Call `card.ready()` when your first picture is up. It returns a promise that is kept when the screen is free: start the round then.
  If you never call it, the face-off opens after 2.5 seconds. A game that needs longer to load adds `wait: 30000` (milliseconds) next to `name`.
- **Out:** as soon as `play()` answers, one flash covers the screen with the result, and the battle appears behind it, at the same spot.
  Keep your own win screen short, or leave it out.

## The card

| Field | Meaning |
|---|---|
| `me`, `foe` | the two fighters; the player is always `me` |
| `.id .name .en` | number, Chinese name, English name |
| `.war .intel .lv` | 1–100 (a little more with gear), 1–100, level 1–20 |
| `.hp` | health at the start, 0 to 1. A wounded general starts wounded |
| `.rage` | how far his ultimate is charged, 0 to 1 |
| `.power` | multiply his damage by this. It carries the difference in strength from the battle, softened so that skill matters |
| `.color .culture .art` | colour of his side, his culture (`han`, `rome` …), his portrait (may be empty) |
| `.gen` | the officer himself, with his gear |
| `chance` | how likely the player wins if the computer fights it out, 0 to 1 |
| `under` | the player is much weaker (below 35 %) |
| `limit` | seconds: 60, or 30 if one side is much stronger |
| `skill` | how clever the computer opponent should be, 0 to 100 (his war and the difficulty) |
| `terrain` | `Plain`, `Forest`, `Hill` or `River` |

## The answer

`{ win, me, foe }`: `win` is `1` (player), `0` (enemy) or `-1` (time is up); `me` and `foe` are the health left, 0 to 1.
`null` or an error means "it did not take place": the built-in duel takes over, and if that fails too the battle goes on by itself.
`{ off: 1 }` means the player walked out: no winner, no second fight, the two generals go on by themselves.

## What the battle makes of it

- **Won:** the enemy general falls, his men lose heart, the own men nearby strike harder for 8 seconds. Experience 200 to 300.
- **Lost:** the same happens to the player's general. The wounds he dealt stay. 40 experience.
- **Time up:** both step back with the health they have left; the weaker one gets away. 100 experience for an underdog, else 40.
- Nobody comes back healthier than he went.

The numbers are in `RT.DUEL` (`design-v4/battle4/challenge.js`) and `SG.DuelPlug.K` (`js/duel-plug.js`).
`node tests/duel-trigger.js` checks all of this; `node design-v4/battle4/check/duels.js` plays duels to the end and compares them with the chance shown to the player.

## Four Seas, the fighting game in use

`js/duel-fourseas.js` plugs in Four Seas 1.0 (1,281 fighters, every officer of every scenario among them) through its own `launch()`.

- **Where it lives.** The package is about 1 GB and is **not in this repository** (`games/` is ignored by git). Copy the contents of its `public/` and its `notices/` folder to `games/four-seas/`, or make the smaller copy described under Loading.
- **Try it.** `node tools/play.js "/path/to/FourSeas"` plays the whole game at http://127.0.0.1:8130/ with the package where it is, nothing is copied.
- **Without it** (package missing, `index.html` opened by double-click, an officer without a fighter) the built-in duel is used as before.
- **Who fights.** Officers are found by their Chinese name; results are read by number.
- **How hard.** `SG.FourSeas.level`: the opponent's `skill` gives easy, normal or hard.
- **What they bring** (`js/duel-gear.js`, `launch({ edge })`, needs the copy made by `tools/slim-fourseas.js`):
  - wounds: every round starts with the share of health he had in the battle; ultimate: charged as far as it was, in the first round;
  - strength: war and intellect of the save, gear included, replace those of the fighting game; 1 % more damage for each level;
  - gear: every number on a piece means the same as in the battle (attack +12% = damage +12%), with the limits of the sheet. Lasting powers of famous gear are turned into the same numbers.
    What helps only troops or cities, and powers that go off by themselves every so many seconds, stay outside. All together a blow is never below 0.4 or above 2.5 times its normal strength (3.2 if critical);
  - shown in the transition: `cut.kit(a, b)` lands the pieces one by one and adds them to the totals, a key or a click skips it. Every picture sits in a square frame in the colour of its rarity; the paintings fill their halves and are darkened only behind text. Epic gear gets rays and a running shine, legendary gear sparks, a longer moment and a flash as well. The numbers use the fonts of the fighting game (`SG Fight`, `SG Cond`, both OFL); everything shrinks a little when there is a lot to show. Only when it really counts: the built-in duel and an untouched package do not show it.
  - An untouched package starts every match at full health; there wounds count through the level: one easier if he comes with less than half of the player's health, one harder the other way round.
- **What comes back.** The share of full health left in the last round (untouched package: times the health brought along). Only `type: "result"` counts. Leaving the match is `{ off: 1 }`.
- **Meanwhile** the map, its animations and the music of the main game rest.
- **Where they fight.** `SG.FourSeas.stage(card)` gives every kind of battle its own background, from `card.place` (`scene`, `land`, `snow`, `dry`, `season`):

  | Battle | Background | Battle | Background |
  |---|---|---|---|
  | attacking a city | `siege`, the city in flames | forest | `forest` |
  | defending a city | `walls`, the city in a storm | open plain | `plain` |
  | snow on the ground | `plum` (Four Seas) | desert | `desert` |
  | river crossing | Red Cliffs (Four Seas) | farmland | `fields` |
  | shore, lake | `crimson` (Four Seas) | bandit stronghold | `hills` |
  | mountain pass | `jade` (Four Seas) | pirate haven | `harbour` |

  The eight new ones are composed from this game's own paintings: `python3 tools/fourseas-stages.py <copy>/assets/stages`.
- **Not used:** `limit`, `power` and `terrain`; a match is always the best of three rounds.
- **Loading.** As delivered, each match fetches about 280 files, 650 MB, and paints the small portraits of all hundred fighters of its page first.
  `python3 tools/shrink-fourseas.py <FourSeas> <new folder>` makes a copy for `games/four-seas/`: 164 MB a match, and ready in 7 seconds instead of 24 on the same slow machine.
  The fighters drawn from both were compared (121 of 1,281, one pose each; no visible difference). 
  `node tools/slim-fourseas.js <new folder>` then makes a match load the pictures of its own two fighters only: about 60 MB, ready in about 3.5 seconds on that machine. It also teaches the copy the new backgrounds, so it is needed for them; an untouched package always fights at Red Cliffs.
