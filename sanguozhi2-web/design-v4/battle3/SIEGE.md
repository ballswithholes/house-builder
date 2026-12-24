# Sieges, from scratch

Two problems, two answers.

| Problem | Answer in one line |
|---|---|
| They are rare and all-or-nothing | **The Ring 围城:** you no longer need twice the men to attack a city. You surround it. Then something happens every month, for both sides |
| Nothing turns once the wall is hit | **One city, four lines 一城四守:** outside the wall time works for the city, in its streets it works for the attacker, and the gate can fall shut again |

`wire.html` shows both as pictures. The rules run in `core.js` (`kind:'siege'` and `Ring`), the numbers come from `bench.js` 2, 13 and 16.

---

# Part 1. On the campaign map

## What leads to a siege

You press **March** on an enemy city, as today. The game offers up to three intents and recommends one:

| Intent | Sensible from (your men against theirs) | What it means |
|---|---|---|
| **Raid 掠野** | about 0.6 | Ride in, burn the fields and villages outside, take what you can carry, go home. A small battle only if they come out |
| **Encircle 围城** | about 0.95 | Tents all round. A siege of up to five months begins |
| **Storm 强攻** | about 1.4 | Straight at the wall this month, without anything prepared |

This is what makes sieges more common. Today only one kind of attack exists, and it needs clear superiority. In a check with the present game (6 worlds, 10 years each), of all border pairs of cities

| strong enough to storm | also enough to encircle | only enough to raid | too weak |
|---|---|---|---|
| 33 % | + 20 % | + 20 % | 27 % |

So the usable situations grow from **33 % to 73 %**. How *often* rulers use them is then a dial and not a question of strength: in 92 % of all months a ruler has some neighbour he could at least encircle. My proposal: about one siege begun per ruler and year, one or two raids. **This frequency is an estimate; the campaign itself was not changed or simulated with it.**

## What happens around the city

One month, one picture, one card for each side. The recommended card is already chosen, so a click is enough.

```
  month ●●○○      the city's bread  ▮▯▯      white flag 45 of 50
  ┌──────────────────────────────────────────────────────────┐
  │      ▲ ▲ ▲ ▲                                             │
  │    ▲  ┌─────┐  ▲        🔥 beacon ····· relief army      │
  │    ▲  │ 城  │  ▲                       1 month away       │
  │      ▲ ▲ ▲ ▲                                             │
  └──────────────────────────────────────────────────────────┘
  besieger:  [ build ] [ close the ring ] [ storm ] [ offer terms ] [ go home ]
  city lord: [ hold  ] [ ride out ] [ light the beacon ] [ talk ] [ break out ]
```

| Card | What it does | The other side's answer |
|---|---|---|
| **Build** | One work a month: ram, ladders, engines, or a tunnel | Ride out: a won sally burns the best work |
| **Close the ring** | No bread in, no messenger out. Fully closed: no call for help either, and a harbour no longer feeds the city | Light the beacon before it closes |
| **Storm** | The siege battle, with everything that was built. A failed storm leaves a breach: next time the wall is one level weaker | Hold; the battle is part 2 below |
| **Offer terms** | The white flag shows how near they are. Reasons as small pictures: hunger, your numbers, unhappy people, your good name, hope of help | Bread, help on the way, happy people |
| **Go home** | Everybody lives | |
| **Ride out** 突击 | 3 against 3, short, at night in front of the gate | Leave good men with the works |
| **Light the beacon** 烽火 | A friend arrives in two or three months. The siege becomes a **field battle in the enemy's back**: the garrison comes out as the relief army's hidden force | Storm first, go home, or meet them |
| **Break out** 突围 | Lose the city, save men and officers | Close the ring; or leave one gate free on purpose |

**One gate left free 围师必阙** is a switch on the storm card: the city gives up sooner, but its officers escape through that gate. You decide what you want more, the city or its lord.

**After four or five months winter ends it.** No siege lasts for ever, and a besieger who is out of food loses men every month.

### What came out (each battle really played, both chairs by the simple computer player)

| Besieger against garrison | City falls | Months | Battles | Which battles, in 60 sieges |
|---|---|---|---|---|
| 1.2 to 1, nobody near | 55 % | 4.0 | 1.1 | 36 storms, 31 sallies, 1 break-out |
| 1.5 to 1, a friend two months away | 55 % | 3.5 | 1.6 | 57 relief battles, 22 storms, 16 sallies |
| 1.5 to 1, a friend three months away | 57 % | 3.6 | 1.3 | 42 relief battles, 29 storms, 7 sallies |
| 1.5 to 1, a harbour city | 82 % | 3.7 | 1.9 | 59 storms, 54 sallies |
| 2 to 1, nobody near | 97 % | 1.4 | 1.2 | 67 storms, 4 sallies |

On average **1.4 battles for one siege**, of three kinds. Two things are not good yet: a harbour city falls *more* often than others, because this simple besieger answers a full larder by storming; and with twice the men the defender has little to say.

A siege can end in nine ways: stormed, surrendered on terms, peace treaty, besieger went home, beaten at the wall, beaten by the relief army, lord escaped, lord caught, winter. Eight of them came up in these 300 sieges.

## Why defending is as good as attacking

- You have five cards of your own every month and answer **first**.
- You choose where the fight happens: before the gate (sally), in the open (relief), on the wall, or in your own streets.
- Your city fights with you. Everything you built in peace shows up in the battle (table in part 2).
- Losing is not the end: break out, or get terms that keep your officers.

## For the computer rulers

They use the same cards (`Ring.ai`): surround when at least equal, build, close the ring if you have friends near, offer terms as soon as the flag is up, storm when it looks good, go home before a relief army they cannot beat. In their own city they light the beacon first, ride out against works, and break out before they starve. A ruler's character should shift this: the hot-headed storm early, the patient starve you out, the kind offer terms. **Character is not in the code yet.**

You hear of a siege before it comes: beacons and spies give one to three months of warning, as the growth design already asks.

## Chosen and left out

| Idea | Verdict |
|---|---|
| Encirclement, relief army, sally, siege works, terms | **In.** Each is one card and leads to a different battle or a different end |
| Raids on fields and villages | **In**, as its own intent, not as part of a siege. On paper only |
| Treachery | **In**, as a sealed plan of the attacker (a friend inside opens the gate) and as a job for a spy beforehand |
| Lord comes out to meet you | **In**, as the city lord's answer in the first month: field battle before the walls. If he loses, his men flee inside and the siege begins with a smaller garrison. On paper only |
| Night attack | **Small:** sallies are always at night. A night storm would be a second siege battle to balance; later, if ever |
| Plague, flooding, several camps to manage | **Out.** More to read, no new decision |

---

# Part 2. The siege battle

## Four ideas, one choice

| | Idea | Good | Why not alone |
|---|---|---|---|
| A | **Lines to fall back to.** Suburb, wall, streets, palace. Every line lost is a new battle | Four different pictures; the defender gains when he retreats | Without a clock the first breach still decides |
| B | **Two camps.** Each side has a home that burns: a race | Most turns of all | Then it is a field battle with a wall drawn in. A siege should be uneven |
| C | **The breach you choose.** Ram, ladder, tunnel, traitor, each with its answer | Best decisions *before* and at the wall | Whoever wins the wall still wins everything |
| D | **The hours of the night.** Drums announce what will count next | Both sides see it coming | Alone it feels like a timetable |

**Chosen: A as the body, C's ways in, D's drums.** What binds them is one sentence that both sides can learn:

> **Before a closed wall, time works for the city. In its streets, time works for the attacker. Whoever shuts the gate turns the clock round.**

```
      attacker loses heart  ◄────── wall closed ──────┐
                                                       │  the gate falls open  ▼
                                                       │  the gate is shut     ▲
      city loses heart      ◄────── gate open, enemy in the streets
```

## The four lines

```
  camp     suburb 关厢            wall 城墙         streets 街巷          palace 宫城
   ⛺   ┊  smithy    ·        ║ west wall ┊   drum tower     ┊
        ┊                     ╬ gate      ┊   barricades     ┊    ♛
        ┊  market    ·        ║ east wall ┊   granary        ┊
```

| Line | Attacker decides | City lord decides | What the city gains when it falls back |
|---|---|---|---|
| **1 Suburb** | Take smithy and market while the drums call there, or go straight to the wall? | Fight outside, go home in time, or **burn your own smithy** so that nobody gets it? | A shorter line; the towers join in |
| **2 Wall** | Gate, west, east, or the tunnel? One place with everybody, or two at once? | Which way do you man? Dust rises: who stands there? Ride out against the camp? | Men behind the wall catch breath; the **townsmen 民壮** rise; the streets are barricaded |
| **3 Streets** | Who stays behind at the open gate? | Fight the men inside, or slip to the gate and **shut it behind them 关门打狗**? | A gate that is shut again turns the clock and traps whoever is inside |
| **4 Palace** | All in, or save your burning camp? | Last stand, break out, or the last pouch? | |

**Four ways in, and an answer to each**

| Way | For the attacker | Answer |
|---|---|---|
| Gate, with a **ram** | A gate broken by a ram cannot be shut again | Kill it in the suburb, hold the smithy; oil |
| Walls, with **ladders** | Panic on the wall when it falls | Man the wall; the breach can be shut again |
| **Tunnel** 地道 | Opens behind the wall | Dust rises 7 s before. A unit standing there buries it |
| **A friend inside** 内应 | The gate opens; defenders near it lose heart | A lantern swings 7 s before. A unit at the gate catches the traitor |

The city has its own pouches: the **iron gate** 千斤闸 (falls at once, holds briefly), **night riders** 劫营 (against the camp), **burning oil** 火油.

## Your city fights with you

| Building | What it does in the siege | One building alone, level 1 → 5: attacker's chance |
|---|---|---|
| Wall | Strength of gate and walls, towers; time works harder for you | −23 points |
| Houses | More townsmen, better barricades, the city loses heart more slowly | −6 points |
| Smithy | +2.5 % defence a level above 2 while you hold it; more towers' arrows | −1 point: **too little, not noticeable yet** |
| Academy | From level 4 a **second pouch** | −9 points |
| Barracks | +2.5 % attack a level; beaten units return sooner and fuller | −13 points |
| Market | A place to recover; bread for one or two months more in the Ring | (Ring) |
| Harbour | The city cannot be starved while the ring is not fully closed | (Ring) |

| Equal men, all buildings at level | 1 (village) | 2 (usual) | 4 (cared for) | 5 (great city) |
|---|---|---|---|---|
| Attacker takes the city | 49 % | 43 % | 21 % | 13 % |

(300 battles each. A single number is uncertain by about 3 points, a difference by about 4.)

So a great city can hardly be taken by storm with equal men. You have to starve it, talk to it, or find a friend inside. That is wanted.

| Works prepared (usual city) | none | ram | ladders | engines | all three | one gate left free |
|---|---|---|---|---|---|---|
| Attacker takes the city | 43 % | 52 % | 53 % | 47 % | 55 % | 47 % |

Ram and ladders are worth their month. **All three together are hardly better than one**, and engines alone may be worth nothing: the difference is within the uncertainty. In the Ring, a second month is therefore better spent on closing the ring: a garrison that has been hungry for three months loses 58 % instead of 43 %.

## Before and after

Same battles for both designs, equal men, usual city:

| | First design | Now | Wanted | |
|---|---|---|---|---|
| Attacker wins | 27 % | 40 % | 35–45 % | met |
| Clearly behind at half time and still won | 13 % | 27 % | 20–25 % or more | met |
| Walk-overs | 21 % | 3 % | 10–12 % at most | met |
| Still open at half time (played on 12 times with other dice, 60 battles) | 35 % | 58 % | more | better |
| Close at the end | 22 % | 62 % | more | better |
| The lead changes | 0.95 times | 0.97 times | twice | **missed** |
| Last change of the lead, share of the battle | 38 % | 56 % | later | better |
| Something big happens every | 3.6 s | 2.8 s | 4 s at most | met |
| The attacker's camp burns | about 10 % (first paper) | 32 % | more | better |
| An open way is shut again | never | 21 % | – | new |
| Where it ends | not measured | suburb 8, wall 37, streets 52, palace 3 % | in the city | half met |
| Battle time, 8 of 10 battles | 1:49–3:17 | 1:20–2:01 | 3–5 min at most | met, perhaps too short |

**On "the lead changes at least twice".** Missed, and after trying I advise against it. Stronger drums only brought it to about 1.2, and by then every second leader at half time lost. At that point the first half no longer matters. A siege needs **one real turn that somebody caused**. What we should aim for instead is that the battle is still open late, and that did improve (table above, "still open at half time").

**On "3 to 5 minutes at most".** A siege is now about 1:20 to 2:00 of battle time, shorter than before. In turns with some thinking I expect 4 to 7 minutes (an estimate). If it feels too short in the prototype, one number (`pace`) makes it longer.

## What the player sees

| Where | Picture | Meaning |
|---|---|---|
| Top edge, middle | Four small lamps: suburb, wall, streets, palace | Which line we are at |
| Top edge, both sides | Two hearts' bars, and beside each a pouch, tied or open | Army resolve; "something is still coming" |
| On the bar of the side the clock works against | Sand running out | "Time is against you", the most important sign of all |
| On the ground | A golden ring that pulses around a place, 10 s early | The drums call here next |
| At a way in | Ring filling up around the gate, blue | Somebody is shutting it. Red: how much is left of it |
| At a way in | Dust, or a swinging lantern | Tunnel, or traitor |
| On a unit | Banner high, half, hanging | Fresh, steady, spent |

**What the game does by itself:** units on "be careful" go back to rest, and one standing next to a free open gate shuts it. In turns the battle stops when a gate falls or shuts, when the drums name a new place, when a pouch opens, and when the camp burns. Every order can be given with one press on "Do it" (the suggested move). The computer on your side never opens a pouch without you, unless you said "at a good moment".

## Still open

- Whether the four lines *feel* like four acts, or like one long fight. Prototype question 1.
- Character of the computer rulers, raids, and meeting before the walls exist on paper only.
- **The palace is almost never reached** (3 %). The army's heart breaks in the streets before. The fourth act exists, but few will see it.
- **The city's pouches are stronger than the attacker's.** Iron gate 62 %, night riders 59 %, oil 55 % won by the city, against 48 % without a pouch. Tunnel 41 %, friend inside 43 %, third drum 39 % won by the attacker, against 37 % without. (300 battles each, uncertain by about 3 points.)
- **Turns are weaker than real time in a siege,** by 11 points. That was so before (10) and is not solved.
