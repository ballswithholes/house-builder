# Generals grow in peace too

*Design for the main game. It uses the levels, skills and pay of the real-time battles (`battle4/skills.js`) and the posts of the peaceful game (`IMPLEMENTATION.md` §6). Check: `node growth2/levels.js`.*

## The rule in one sentence

**A general has one level and one purse of experience. Whatever he does fills it, and a level earned as a governor makes him just as strong in battle as a level earned with the sword.**

A player who never attacks anybody has generals of the same level, with the same skills and the same evolved ultimates, when one day somebody comes for his cities.

## How it feels

- **No new work.** Every general has a post, and the game fills posts by talent with one button (*Assign for me*). He learns by doing his post. Nothing to click every month.
- **Moments pay, not months.** A month in a post gives a little. What gives much is what the player is proud of anyway: the academy is finished, the ship from the south is home, the treaty is signed. The picture of the moment shows the general with his "+170".
- **Rising is the same celebration.** After the monthly report the page known from battles opens: the general, his four skills, choose one. *Choose for me* and *Later* are there too. Several generals wait together, never one window after the other.
- **Level 20 comes in year 9 to 11** of a campaign of 25 years for the best five generals, whatever the way to play: middle to early late game.

## What pays what

One level costs 200 + 40 × level. From level 5 to 20 that is 10,200 in all.

| In battle | Experience |
|---|---|
| Battle won / lost | 320 / 160 |
| For every 1,000 enemies his men beat | 12 |
| Enemy general beaten / in a duel | 60 / 150 more |
| *Compared with a stronger or weaker enemy* | × 0.4 to 1.6 |

| Every month | Experience |
|---|---|
| Any post (governor, engineer, merchant, scholar, envoy, searcher, drill master) | 40 × how well it suits him (0.9 to 1.25) |
| In the field without a post (marching, resting) | half of that |

| Moments | Who | Experience |
|---|---|---|
| A building reaches a new level / level 4 or 5 | governor or engineer | 130 / 300 |
| A month on the road with a caravan or a ship | merchant | 45 |
| A great craving satisfied far away | merchant | 150 |
| Treaty or alliance signed / a favour earned | envoy | 200 / 120 |
| A technique learned / an insight 融会 | scholars, shared | 70 / 240 |
| Bandits, pirates or tigers driven off | drill master | 170 |
| Grand review 大阅 (once a year, contest of the generals at home) | drill master | 130 to 340 |
| An officer or a treasure found | searcher | 90 |
| Festival held | governor | 90 |
| Teaching: somebody at least 3 levels below learns with him | teacher | 25 a month |

## Drill master 教头: the post for warriors in peace

Zhang Fei is no governor. Every city has room for one drill master: he trains the garrison (as *Drill a city* does today, without the monthly click), rides out against bandits by himself and leads the grand review. This is the way of peaceful players to keep their fighters even.

**The grand review** is once a year: the generals at home meet on the drill ground, two at a time, a battle of one minute in real time that can be played or watched or skipped. Nobody dies, nothing is lost, the winner gets most. It is also the place where a peaceful player tries out new skills.

## Nobody is left behind

- **The young learn from the experienced:** +8 % experience for every level somebody is behind the three best of the realm, at most +80 %.
- **Who joins late** starts at the average of the realm less 3 levels, never below his own history.
- **Skills can be learned anew** at any time without cost, outside a battle.

## Against tricks

- Moments count only for something real: the same gift to the same ruler, pulling down and building again, or trading in a circle inside the own realm give the month's 40 and nothing more.
- Bandits come by themselves; they cannot be bred.
- One general, one post: whoever is on the road with a caravan does not stand on the wall. That is the price of peace, not less experience.

## The computer's rulers

They use the same table. A ruler on the step 绝境 gets a tenth more, 坦途 a tenth less. No free levels: a neighbour whose generals are strong has done something for it, and the city card shows what.

## Measured (`levels.js`, 40 campaigns of 25 years for every way, twelve generals)

| Way to play | Best five at level 10 / 15 / 20 | All twelve after 5 / 10 / 15 years |
|---|---|---|
| Conqueror | year 2.0 / 5.1 / 9.1 | level 12.9 / 19.3 / 20.0 |
| Trader | year 2.2 / 5.3 / 9.3 | level 12.7 / 19.5 / 20.0 |
| Builder | year 2.3 / 5.6 / 9.8 | level 12.3 / 19.2 / 20.0 |
| Scholar and envoy | year 2.3 / 5.5 / 9.7 | level 12.8 / 19.4 / 20.0 |
| A little of everything | year 2.1 / 5.0 / 9.1 | level 13.0 / 19.4 / 20.0 |

A fighting general is in one battle every eight months here. Who fights more often rises faster and also loses more: that is right, as long as the peaceful ways stay within 15 % in an ordinary game. The figure to watch when the real-time battles come into the main game is how often generals really fight.

## Putting it in

1. `SG.Progress`: levels 1–10 of today become 1–20. Old saves: new level = 2 × old, experience inside the level in proportion; civil and war experience are added into the one purse.
2. `Progress.gain(gen, n, why)` stays the only door; `why` is a key of the table above, so the report can say what it was for.
3. The table lives in one place, `SG.GrowthData.LEARN`; `growth2/levels.js` and the game read the same numbers.
4. Post *drill master* beside the seven others; *Assign for me* gives it to the best fighters that lead no troops this month.
5. The page for choosing a skill is `H.school` of `battle4/report.js`; the monthly report opens it with all generals who have a point.
