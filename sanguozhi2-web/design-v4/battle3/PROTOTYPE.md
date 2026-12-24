# What only playing can tell: a small prototype

The tests can show that battles are short, eventful, open and decided by play. They cannot show whether they are **exciting, readable and yours**. So the prototype asks exactly those questions, in this order.

**Size:** one HTML page, four scenes, simple drawings (flat discs with banners, like `wire.html`), the real rules (`core.js`) underneath. No campaign, no portraits, no 3D city. The 3D view in scene 1 is a plain tilted field with blocks; it only has to answer question 3.
**Your time:** about 25 to 30 minutes. Each scene restarts with one key, and "again, but from the other side" is always offered.

## The questions, most important first

| # | Question | Why no test can answer it | Scene |
|---|---|---|---|
| 1 | **Does the siege tell a story?** Do you feel four different moments, and does your heart beat when the gate falls shut? | The computer sees numbers turn, not hopes | 2, 3 |
| 2 | **Are you the general, or a spectator?** The officers act by themselves. Is what remains for you (rest, go around, open the pouch, hold the gate) enough and fun? | The stand-in player thinks like the officers themselves | 1 |
| 3 | **Turns or real time: do you really use both?** Does the switch in the middle feel natural, and which one do you reach for? | In the tests turns win 9 to 11 points less often. With a person who takes time to think that may vanish, or not | 1, 2 |
| 4 | **Do you see it without reading?** Banner heights, the drum ring, the closing gate, the dust | Nobody measures what an eye overlooks | all |
| 5 | **How loud should the drums be?** When you lose a lead, do you know why, and what you could have done? Is there still doubt after half time? | One number decides it. The tests can show what it does, not what feels fair | 1 |
| 6 | **Is defending as exciting as attacking?** | Equal chances are not equal fun | 3 |
| 7 | **Does a siege of several months build tension, or is it a waiting room?** | Needs a person who wants the city | 4 |
| 8 | **Breath: one mark too many?** If you never look at the banners, the rule goes or runs by itself | The tests found no gain from resting at the right moment. It stays only if you enjoy it | 1 |

## The four scenes

| Scene | What happens | Try this | Minutes |
|---|---|---|---|
| **1 The ford** (3 against 3, then 5 against 5) | An open field, one sealed plan each, the drums call | First game: only ultimates. Second game: let tired units rest, attack from behind, open the pouch late. Third game: turn the drums from "quiet" to "loud" (a slider). Switch between turns and real time whenever you like | 7 |
| **2 Take the city** | You attack with equal men. You start with ladders and one plan | Once rush in with everybody. Once leave a guard at the gate. Once give up in good order | 6 |
| **3 Hold the city** | The same city, you are inside | Fight outside or stay in? Burn your own smithy? Let them in and shut the gate behind them | 6 |
| **4 The ring** | Three months on one card, both chairs, ending in the battle you brought about | Besiege once, be besieged once. Light the beacon; ride out; offer terms | 6 |

## Good or bad?

| Question | Good sign | Bad sign | What we do then |
|---|---|---|---|
| 1 Siege story | You tell it afterwards ("then the gate fell shut and I had only Guan Yu inside") | You say who won | Fewer places, a bigger moment at the gate; if that fails, the siege with two camps (SIEGE.md, idea B) |
| 2 General or spectator | You win clearly more in your second game, and you know why | You put your hands in your lap and win anyway | Officers do less by themselves: first no abilities of their own, then no movement |
| 3 Two clocks | You switch at least once a battle without thinking | One of the two is never used after scene 1 | That view becomes the small one: a replay or a planning pause |
| 4 Seen without reading | You answer "who is tired? where will they come from?" at a glance | You read the bottom line, or ask | Remove marks before making them bigger |
| 5 Drums | "My fault" or "well done, them" | "That was unfair", or: "I knew it after a minute" | Quieter, or louder: the slider position you liked goes into the game |
| 6 Defending | You choose scene 3 a second time | You wait behind the wall and watch | More reasons to ride out, less time at the closed gate |
| 7 The ring | You hesitate over a card | You press the suggested card three times | Two months instead of four |
| 8 Breath | You pull a unit back unasked | You notice the banners only when told | Resting becomes a habit of the officers, the banners stay as decoration |

**Three things I would ask you after every scene:** What was the best moment? When were you bored? Would you press "again"?

## What the prototype does not decide

Balance of single kits, numbers on the campaign map, sound, final pictures, speed on old computers. The rules cost almost nothing (see DESIGN.md), the drawing will cost more; it must be measured on a weak computer once real figures are on the field.

## Work

| Part | Exists | To build |
|---|---|---|
| Rules, computer player, both clocks, saving, the ring | yes (`core.js`, `kits.js`) | nothing |
| Pictures of the marks | sketch (`wire.html`) | make them move |
| Painted field, pointing and dragging | no | the main part of the work |
| Tilted 3D field with simple blocks | no | small; reuses the figures of the game only later |
| Card of the ring | sketch | connect it to the rules |
