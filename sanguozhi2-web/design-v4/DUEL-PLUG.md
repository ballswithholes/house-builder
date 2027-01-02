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

## What the battle makes of it

- **Won:** the enemy general falls, his men lose heart, the own men nearby strike harder for 8 seconds. Experience 200 to 300.
- **Lost:** the same happens to the player's general. The wounds he dealt stay. 40 experience.
- **Time up:** both step back with the health they have left; the weaker one gets away. 100 experience for an underdog, else 40.
- Nobody comes back healthier than he went.

The numbers are in `RT.DUEL` (`design-v4/battle4/challenge.js`) and `SG.DuelPlug.K` (`js/duel-plug.js`).
`node tests/duel-trigger.js` checks all of this; `node design-v4/battle4/check/duels.js` plays duels to the end and compares them with the chance shown to the player.
