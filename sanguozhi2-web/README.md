# 三国志-霸王的世界 · 网页版

A 3D browser remake of Namco's Famicom strategy game 三国志II 霸王的大陆
(1992), in Chinese, grown into a world game. The 3D world, characters, portraits,
music and sound are generated in code; the painted map, painted cities, title
picture, icons and officer backgrounds are picture files in `art/`. Open
`index.html`; there is no build step and no network access.

The interface can be switched to **English**: the 中文 · English switch on the
title screen and in the in-game menu, the 语言 Language row in 设置 → 游戏, or
`index.html?lang=en`. The game itself stays in Chinese; `js/i18n.js` swaps the
text on the page and on canvases using the dictionary in `js/i18n-en.js`.

## Scenarios

- **董卓专横 · 中原** — the original 190 AD campaign: 38 cities, 18 warlords,
  about 160 generals, with the original's rules (rebuilt from memory; every
  number is in `Balance` in `js/data.js`).
- **天下大势 · 世界** — the same year across Eurasia: China plus Liaodong and
  Korea (高句丽, 百济, 新罗, 伽倻), Japan (邪马台, 狗奴), Taiwan (夷洲, neutral),
  the steppe (鲜卑, 拓跋, 乌桓, 南匈奴), the Tarim city-states, 交州, 林邑 and 扶南,
  the Kushan Empire, the Deccan and Tamil kingdoms and Sri Lanka, Parthia and
  its vassal kings, Arabia, Aksum and Kush, and Rome under 康茂德 with the
  peoples beyond its frontier — 70 factions, 220 cities and 850 generals
  (62 of them women)
  linked by land and sea routes. The research behind it, with sources and the
  liberties taken for gameplay, is in `research/` (start with `WORLD.md`;
  the v3 additions are in `research/v3/`, the v6 generals for the cultures
  outside China in `research/v6/`, the v7 additions — 58 generals, 28 of them
  women — in section 九 of `WORLD.md`).

## Features

- **Computer rulers that plan** (v5): each ruler budgets its command tokens across
  the whole realm every month — it defends threatened cities, masses officers and gold
  at the front, attacks in waves only when the expected battle is worth it, besieges
  what it cannot storm, allies against a runaway leader, buys peace when weak, and
  lures away wavering enemy officers. Three difficulty levels (从容 / 寻常 / 争霸)
  change how hard they press you, not the rules: nobody attacks you for the first
  two years / one year / three months, and after an attack the others hold off for
  six / three / zero months — while the rulers fight each other from the start, so
  the quiet year is for recruiting, allying and expanding. A player with only one city
  gets a year more of quiet (half a year on 争霸), and a realm of one or two cities can
  求庇护 in 外交: pay a bordering power with twice its troops each month, and neither
  that power nor anyone weaker than it will attack. Everyone starts with full armies
  and enough gold and food; 全城征兵 / 全城操练 recruit or drill a whole city with one token.
- **A world to govern, not only to conquer** (v5): 营建 projects, 通商 caravans, 探索
  expeditions, 邦交 (gifts, alliances, marriages, trade pacts, tribute), event cards
  with choices, festivals and 文会, 国策 missions, bonds between officers, and a
  records hall with achievements, rankings, annals and an item codex. Four peaceful
  victories exist beside conquest.
- **入城** (v5): every city opens as a zoomable living diorama in its own culture's
  architecture (twelve families from 华夏 to Rome). Sixteen buildings grow through
  five stages with the city's real numbers; tap one to see what drives it and run
  its command.
- **武林大会** (v5): each January the realm's best duelists meet in a stadium; enter
  your generals, fight or watch the bracket, and win gold, items and renown.
- **Battlefield AI** (v5): the computer plans its whole side each action — it
  focuses targets, guards its commander, holds gates and pulls back mauled units;
  warriors attack and duel, strategists use tactics. When an enemy officer
  challenges a unit you command in person, you choose whether to accept the duel;
  under 委任 your officers only accept duels they are clearly favoured in (a ruler
  needs 5 more 武力 than the challenger, a commander 2). 火计 and 落石 do about 1.3×
  a normal attack on average (`Balance.Tactic1K`) and weaken when the caster's own
  unit is small. In a watched clash, the third and later attacks of an enemy phase
  play 1.6× faster.
- **Smooth 3D models** (`js/figure.js`): skinned generals, soldiers and horses
  in a Dynasty Warriors-like style, with layered armour, capes, plumes and
  signature weapons (青龙偃月刀, 丈八蛇矛, 方天画戟 …); faces match the portraits;
  every culture has its own outfits.
- **Smooth world map** with blended terrain, farmland, villages, bridges,
  mountain passes, snow peaks, beaches and several kinds of trees.
- **Battles** are 18×13 and drawn from the real surroundings of each city on
  the world map, turned so the attacker enters from the direction it marched
  in (sea attacks land on the beach). Lakes and sea are impassable water.
- **攻击** cuts to a clash of the two armies with troop counters, like the
  original. Animation is on by default; the 动画 button switches it
  on / fast / off. The losing line visibly gives ground, and an army crit
  (会心一击) gets its own beat: the general strikes from the front rank.
- **必杀**: every general has a unique special attack. Generals gain experience
  and levels (1–10) from fighting; with higher 武力 they learn more and stronger
  special attacks, and with higher 智力 more and stronger 计策 (18 tactics in
  4 tiers). At each level-up the player picks from three choices. Veterans
  also hit harder in battle: each level above 1 adds 4% to attack, defence and
  tactic power (老练, shown on the battle card and in the general's details).
  Under 委任 the AI casts learned tactics such as 伪报 and 挑拨.
- **Battlefield strategies and events** (v6, `js/battle-events.js`): defenders no
  longer always wait behind the walls. They pick a strategy from their strength,
  food and the terrain on the attacker's road — 据城死守 hold the city, 出城迎击 sally
  out, 扼守要隘 hold a pass or bridge, 半渡而击 strike at the ford, 依山布阵 take the
  hills, 设伏 hidden ambushers in woods or hills, 内外夹击 a flank force that charges
  when you reach the gates, 劫粮 a raid on your supply depot — and change it as the
  fight turns. The computer attacker varies its approach too. Defending, you choose
  the strategy (your advisor recommends one); attacking, a scout's report tells you
  what they are doing, as accurately as your officers' intelligence allows, and
  never where the ambush is. In about one battle in six a bandit band (山贼, 马贼,
  海寇, 沙盗, 流寇 by terrain) joins as a third side that preys on both armies and pays
  food, gold, morale, horses and now and then an item when routed. About one in 25
  brings a rare encounter — a hermit warrior, a caravan, a hidden cache, a wild horse
  herd — that awards a rare, epic or legendary item to whoever claims it first.
  Position counts: flanking (夹击 ×1.15), adjacent allies (合击 ×1.05), high ground
  ×1.1, a target in a river ×1.15, an ambush ×1.35, dug-in posts take ×0.8, and a
  rout shakes nearby allies; the attack preview lists every modifier.
- **单挑** is a side-view fighting game (keyboard: ←→ move, hold away from the foe to
  guard, ↑ jump, ↓ crouch, J light, K medium, L heavy (hold to charge), K+L leaping
  chop, U parry, I special, Q / E skills; touch: on-screen pad and buttons).
  Every general has two cooldown skills from their weapon and style, and famous
  warriors a signature one; heavy blows that meet lock blades (拼刀, mash to win).
  Each general's own combo is five steps — four strikes and a named finisher — shown
  with the full move list on an arcade-style 出招表 before the fight. A parry
  staggers the opponent and opens an unblockable counter. Computer opponents fight
  as 猛攻, 稳守 or 诡变. Damage and speed come from 武力, but a well-played general
  10 war weaker still wins about half the time.
- **Interface** (v8, `css/jade.css`, on top of `style.css` and `ui-v6.css`): deep jade panels
  with thin carved frames, painted icons, and officers standing in front of a living ink
  splash. Stats run from 0 to 100 and take their colour from how good they are, next to a
  glowing pentagon. Item names and edge glow follow the rarity. Hover cards carry the detail,
  so pages show less text. Only the button you point at or have selected lights up gold.
- **Officers in living ink** (v8, `js/paint-char.js`, `art/ch/`): painted portraits and a full
  figure whose hair, cape and ribbons move in the wind while face, armour and weapon stay
  still. One picture per officer, loaded only when needed; no 3D scene is built for them. The
  33 officers of Shu are done, everybody else still has the drawn portrait and the 3D figure.
  Their model sheets (four sides, parts, eight battle poses, colours and measures) are in
  `design-v4/characters/`. What comes next is in `design-v4/PLANNED.md`.
- **Painted maps with a 3D switch** (v8, `js/paint-map.js`, `js/ink-post.js`): both scenarios
  open on a painted map, one painting per season, with drifting clouds, boats, birds and
  marching troops. The World painting comes in 12 × 5 tiles per season (`art/world/`), loaded
  only where you look. Names sit beside the towns, never on them; your own towns have a golden
  edge, and each town looks like its region. The switch turns it into live 3D and back without a cut: the
  camera first turns the shortest way back to the painting's angle, then the two pictures
  line up point for point. `?paint=0` starts without the paintings.
- **City list and ruler button** (v8, `js/city-list.js`): the Cities button (B) opens your
  cities as painted cards; click one and the map flies there. The Ruler button (R) goes to
  the city your ruler is in.
- **Painted cities** (v8, `js/paint-city.js`, `js/paint-city-view.js`): every city is a
  living painting in four seasons, in twelve regional styles from Rome to Japan, with
  townsfolk dressed to match (`art/city/`). Troops drill and spar at the barracks, farmers work the
  fields, a blacksmith hammers, guards walk the walls. Click a building to run its command;
  buildings and houses visibly grow, with a level-up scene.
- **Type** (v6): self-hosted open fonts (SIL OFL, `fonts/`, licences in `fonts/licenses/`):
  马善政毛笔楷书 (Ma Shan Zheng) for titles and seals, 霞鹜文楷 (LXGW WenKai) for text and
  names, EB Garamond for Latin letters and numbers. `python3 tools/fonts-build.py <dir>`
  re-cuts them to the characters the game uses (run it after adding text with new characters).
  In English, items, officers and cities have their own readable faces (see `css/fonts.css`).
- **Item icons** (v6, `js/item-art.js`): all 602 weapons, armour, helmets, mounts,
  shields and treasures have their own drawn icon (no two alike), on a dark lacquer
  tile edged in the rarity colour. The better the rarity, the stronger the edge glow
  (green, blue, purple, gold). They show in the market, the codex, the armoury and the
  general's gear slots. `tests/item-icons.html` is a gallery with filters.
- **Portraits everywhere**: every list of generals, report and news line shows
  the general's portrait.
- **Music**: newly composed pieces in the spirit of the original, synthesized
  with guzheng, erhu, dizi, taiko and strings, with regional variants.
- **移动 / 输送** reach any own city connected through own territory; tapping a
  grey command explains why it is unavailable.
- **Formation counters** (v7, 阵型相克): the eight formations sit on a ring and each
  beats the next two (×1.10 damage, ×0.92 counter). Open formations (鱼鳞, 鹤翼, 雁行)
  fight worse in forest, hills and mountains. The formation menu and the unit card
  show what a formation beats and fears; the battle AI deploys, attacks and switches
  formations with counters in mind.
- **Officer traits** (v7, 特技, `js/traits.js`): every general has one or two of 22
  traits for life. Famous generals have hand-picked ones; everyone else gets them
  by fit, with per-trait quotas. Domestic traits (屯田, 商才, 筑城, 仁政, 征募, 练兵,
  寻访, 辩才, 诡计) feed the city formulas. Military traits (勇猛, 铁壁, 神速, 鬼谋,
  火攻, 鼓舞, 统率, 斗将, 水战, 山战, 突击, 威名, 不屈) feed battles and duels. They
  appear on hover cards, the generals list, the character sheet and unit cards.
- **Late-game tension** (v7, 盛极而衰, `js/tension.js`): once a realm holds more
  than about a fifth of the map, distant cities pay a strain tax and their
  governors' loyalty slowly drifts. An ambitious, disloyal governor far from the
  capital may revolt and take the city to the smallest neighbour. Campaigns into
  cold regions in winter (Dec–Feb) lose 6% of the troops, and the AI avoids them.
  January news warns which governors are at risk.
- **Troop types** (v7, 兵种, `js/arms.js`): every unit is 步兵, 骑兵 or 弓兵 — infantry
  beats cavalry, cavalry beats archers, archers beat infantry (×1.12 / ×0.9).
  Cavalry moves one tile further but fights 10% worse in forest, mountains and
  rivers; archers take 40% less counter-damage. Each region adds its own unit with
  its own strengths and weaknesses: 弩兵 (Han), 象兵 (India, Southeast Asia), 藤甲兵
  (南中), 军团 (Rome), 骑射 (steppe), 重骑 (Persia, Kushan), 驼骑 (Arabia, Africa),
  猛士 (Germania, Gaul) and 貊弓手 (Korea, Wa). Change a unit's type in 训练 (改编:
  −20 training, and horses cost 1 gold per 10 troops). Neighbouring AI rulers
  re-arm their front line each January to counter the player's main troop type.
- **Five periods** (`js/periods-data.js`): the China mode starts in 190, 200, 208, 221 or
  257, each with its own rulers, borders, officers and relations.
- **New generations** (`js/people-data.js`, `js/debuts.js`): 429 more officers. In a new game
  they appear in the year they really entered service and join their family or lord, or wait
  at home to be found.
- **Ruler difficulty** (`js/difficulty.js`): five steps with a reason on the ruler screen.
  Sources, stat scale and formula: `design-v4/GENERALS.md`.

## Tests

- `node tests/sim.js` — rules, AI and progression balance (classic scenario).
- `node tests/move.js` — moving generals between cities.
- `node tests/world.js` — world scenario data and all-AI balance runs.
- `node tests/duel-bots.js` — duel AI, parry and button-mashing bots.
- `node tests/battle-ai.js` — battlefield AI against the previous AI.
- `node tests/traits.js`, `tests/tension.js`, `tests/arms.js` — the v7 traits, late-game
  tension and troop types (`battle-ai.js --form=0 --traits=0 --arms=0` switches them off).
- `node tests/periods.js` — the five China periods, officers who enter later, ruler difficulty
  (`--table` prints every rating).
- `node tests/engage.js`, `tests/tourney.js`, `tests/city-layout.js`, `tests/titles.js`,
  `tests/items.js`, `tests/econ.js`, `tests/save-v4.js` — the v4/v5 systems;
  `node tests/v4-all.js` runs their cross-system gates.
- `node tests/run-all.js` runs every Node suite (`-j N` in parallel, `--only a,b`).
- Browser test pages in `tests/*.html` (figures, portraits, clash, specials,
  duel, music, world map, battle view, UI). `node tests/gen-world-cities.js`
  refreshes the world map page's city list from `js/world-data.js`.

Design notes: `DESIGN-V3.md` (v3 features), `DESIGN-V2.md` (v2 features),
`CONTRACT.md` (module APIs), `UI-CLASSES.md` (UI classes).

## English translation

The English text lives in `i18n/` (format, style and glossary in
`i18n/GLOSSARY.md`). After changing Chinese text in the game:

1. `node tools/i18n-extract.js` — collect every Chinese string into `i18n/strings.json`
   (needs `acorn`; set `I18N_NODE_MODULES` to a folder that has it).
2. `node tools/i18n-chunks.js` — put untranslated strings into new `i18n/src/chunk-NN.json` batches.
3. Translate each batch into `i18n/en/chunk-NN-*.json`; `node tools/i18n-check.js NN`
   reports missing keys, broken placeholders and leftover Chinese. Hand fixes go in
   `i18n/en/extra.json`; names are in `names-han.json` (`tools/i18n-names.js`) and `names-world.json`.
4. `node tools/i18n-build.js` — regenerate `js/i18n-en.js`.

In the English interface, `SG.I18n.missing()` in the browser console lists text that
had no full translation and was pieced together word by word.
