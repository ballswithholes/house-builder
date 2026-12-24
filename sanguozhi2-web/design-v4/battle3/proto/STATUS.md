# Battle prototype: where it stands

Play it: open `index.html` (works straight from the folder) or build a stand-alone page with `node pack.js <folder>`.
`?lang=en|zh`, `?scene=1..4&round=1..3`, `?road=1` jump straight in.

## What is in it
- **One battle, two worlds.** Turns on the painting (ten seconds of battle a turn) and real time in 3D run the same rules; switch at any moment.
- **Four scenes.** The Ford (three short lessons), Take the City, Hold the City, The Ring (a siege month by month, up to five months, with the battles it brings about). Every scene can be replayed from the other side.
- **Road of Legends.** Eight battles with a growing band: recruit, treasures, training, sealed plans, one second chance, Lü Bu at the end.
- **People.** Only the 64 with new paintings. Soldiers and city buildings follow the leader's region (12 styles).
- **Learning.** One short sentence and a guiding hand at a time; "Advice" draws good orders; ▲ good match, ▼ bad match.
- **Feedback.** Four buttons after each battle; "My notes" in the menu collects them as text to copy.

## Files
`base` loading, language, shaders · `people` the 64 · `ui`, `style.css` · `sound` · `fig` figures and soldiers · `maps`, `land`, `city`, `fx`, `post`, `view` the picture · `play` one battle · `scenes` · `road` · `sim.js` win rates · `pack.js` stand-alone page · `gallery.html`, `viewtest.html` checks

## Measured (Normal, `node sim.js scene 20`, `node sim.js road 20`)
Three kinds of player: only finishing moves / follows the advice / plays like the computer.
- First clash 100/100/100 · The pouch 70/75/95 · The island 75/85/85 · Take the city 90/95/85 · Hold the city 75/90/100
- Other side: 95/100/90 · 75/70/85 · 65/75/90 · 90/40/70 · 30/20/40 (holding from the attacker's chair is the hard one)
- Road, battles 1 to 8 for the player who follows the advice: 100, 93, 85, 100, 70, 80, 85, 60 (Lü Bu)
- One frame: 0.3 ms of rules and interface, about 80 draw calls, 640,000 to 750,000 triangles, shadows and ink lines included. Not yet measured on a real graphics card; the picture lowers its own sharpness when a computer is slow.

## Open
- Try it on a weak computer and on a phone.
- Seat 3 "other side" is meant for experts; softer numbers if players say so.
- The user's answers decide what goes into the real game.
