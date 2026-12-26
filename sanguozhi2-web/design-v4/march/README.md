# Marching armies on the map

What the player sees: every army that moves is seen on its road. The rules did not change: an order still arrives within the month, nothing here is saved, and the computer rulers play exactly as before (`tests/march.js`, section 4 plays 14 months with and without it and compares the two worlds).

## What walks

| Who | When | What is seen |
| --- | --- | --- |
| The player's attack | after choosing officers and food | the camera frames the road; the column leaves the city, walks the real road and stops in front of the walls; a click, Space, Enter or Escape speeds it up. After the battle the winner marches in, the loser turns round and goes home |
| An attack on the player | before the alarm | the same, with the attacker's real officers |
| Moving officers, sending supplies | at once, and the player goes on playing | a column with its flag; a train of carts with guards |
| Wars between computer rulers | at the start of the player's month, as soon as no window is open; nothing waits for them | march, a fight before the gate (losses fall out of the column), then the winner marches in and only then the flag on the city changes; defenders who got away walk to the city they fled to. At most 8 wars, 5 moves and 2 supply trains, those nearest to the player first; the others simply change the flag |
| Patrols | always | five or six men from cities with 2,500 men or more, up and down the road; they step aside while an army uses it |

- **The column:** the ruler (if he rides along) or the first officer leads, with the flag of his ruler. Each of the first six officers is seen, with his own body from the battles, his own men behind him in their real kind (spear, shield, bow, horse). About one figure for 600 men, 3 to 30. A ram (from 3,000 men, against a defended city) and carts at the end. On a short road the column is shorter, so its tail is out of the gate before the head arrives.
- **Sizes:** a soldier is about one unit of the map. Zooming out, figures keep a least size; soldiers fade when they would be specks, officers and flags stay; all fade towards the war room.
- **Pointing at an army** shows a card: flag, leader, what for, from and to, the other officers, and men by kind. On a touch screen a tap shows it for five seconds.
- **Settings:** with motion "lite" the player's attacks take half the time; with motion off (or "reduce motion") the wars are not replayed and flags change at once.

## Files

- `js/march-map.js` the whole thing (`SG.MarchMap`, described at its top). `js/paint-map.js` calls `frame` and `update`; `js/strategy-screen.js` calls `go` (through `map.march`), `after` and `play`; the recording wraps `Conquest.apply`, `Commands.move` and `Commands.transport` and only looks.
- `art/land/march.js` (soldiers, ram, cart) and `art/land/march-g.js` (13 officers): photographs of the battle's own 3D figures in five directions (the other three are mirrored), eight steps (officers six). A second, half-size picture says how much of the ruler's colour each point takes.
- Drawing: one call for all figures and dust, one for the flags, one for each ink stroke. 0.3 ms of script a frame with 100 figures.

## Taking the pictures again

1. `studio.js` builds the scene inside the battle page; `run.js` drives it through a browser driver: `node run.js <port> <folder> base`, and `WHO=guanyu,zhangfei,... node run.js <port> <folder> great`. Every figure is taken twice, with black and with white cloth.
2. `python3 -I pack.py <folder> march 8` and `python3 -I pack.py <folder> march-g 6` cut them out, add the thin outline and the shadow, work out the dye and write `art/land/*.js`.
3. A new body in the battle: add its name to `OWN` (or, if it borrows one, to `AS`) in `js/march-map.js` and photograph it.
