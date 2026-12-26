'use strict';
/* Writes balance.json: every number of the growth design in one place. The simulation (../sim.js) and the game read the same file,
   the table in IMPLEMENTATION.md is printed from it (node build-balance.js --md). Line: key | value | meaning */
const fs = require('fs'), path = require('path');
const G = {
tax: `Taxes and harvest
industry | 0.075 | gold a month per point of industry (today 0.12)
town | 0.03 | gold a month per point of town (today 0.05)
land | 9 | food in July per point of land (as today)
govPol | 0.22 | governor with Pol 100 adds this share to taxes
noGov | -0.15 | a city without a governor
order | 500 | taxes +1/500 per point of order above 60
rule | [6, 0.03, 0.42] | ruling costs: from the 7th city on, share of all taxes lost per city, at most
salary | 2 | gold a month per officer (as today)
foodSell | 0.10 | gold for one food sold, by itself, when the stores are full
foodBuy | 0.14 | gold for one food bought
chest | [2500, 1500, 0.65] | gold a city can keep: base, per market level; what is above flows away as alms
alms | [0.004, 0.0015] | prestige and order one gold of alms gives`,
fit: `How well a city suits a trade (stars from data/cities.json)
stars | [0.6, 0.9, 1.25, 1.6] | output of a building at 0, 1, 2, 3 stars
calling | 1.5 | output of the calling's own building group
line | 0.25 | per supply line that feeds the calling
lineMax | 2 | supply lines that count per city
change | 18 | months without a calling after giving one up; its main building loses 2 levels`,
build: `Buildings (levels 1–5)
cost2 | [240, 60, 20] | gold, wood, ore for level 2
cost3 | [700, 150, 70] | level 3
cost4 | [1600, 320, 170] | level 4
cost5 | [3500, 600, 380] | level 5
work | [0, 0, 40, 80, 140, 220] | engineer work per level
workRate | [8, 9] | an engineer does 8 + Pol/9 work a month
room | [3, 2, 2] | levels a city can hold: base, per level of houses, when fully grown
cap | [3, 4, 5] | highest level: other buildings, kin of the calling, main building of the calling (houses 5)
houseDear | 1.3 | houses cost more
keep | 4 | gold a month to keep each building level above 1 (houses free)
raze | 0.4 | wood and ore that come back when a level is taken down (one month, frees its room)
farm | 0.17 | harvest per level × fit
market | 0.13 | taxes per level × fit
crates | [2, 300, 0.9] | crates a month: base, industry/300, per market level × fit
house | 0.03 | taxes per level of houses
militia | 500 | men per level of houses who fight only at home
acad | 2.6 | knowledge a month per level × fit
students | 5 | gold a month per academy level × fit
temple | 1.6 | culture a month per level × fit
templeOrder | 2.5 | order per level
smithBase | 1.5 | equipment sets a month of a level-1 smithy
smith | 6 | more per further level × fit
smithCost | 0.04 | building cost per level
camp | 0.55 | wood and ore per level × fit
wood | 7 | wood a month per mark
ore | 4 | ore a month per mark
wall | 0.13 | defence per level × (0.5 + fit/2)
port | 9 | gold a month per level × fit
pass | 11 | gold a month per wall level × fit in a Stronghold: tolls of the pass`,
officer: `Officers
grow | [2.2, 22, 15] | governor raises a value by 2.2 + Pol/22 a month for 15 gold
level | 0.02 | civil ability per level
know | 13 | knowledge a month of a scholar in post: Int/13
envoy | [3.5, 22] | relation a month: 3.5 + Pol/22
search | [15, 0.03, 1500] | cost, base chance, Int divisor for finding an officer
room | [5, 2.6] | officers a realm can keep: base, per city`,
trade: `Goods, prices, caravans
value | [0, 8, 11, 15, 20] | gold per crate at home by value 1–4
distance | [0.09, 12] | price per road from home, roads that count
plain | 0.65 | price where nobody is short of the good: you barely earn
crave | [1.9, 3] | price multiplier of a craving
craveLen | [5, 13] | months it lasts
craveP | 0.035 | chance a month per city
great | [3.4, 5, 5, 9, 0.008] | great craving: multiplier from, to, months from, to, chance a month per city
glut | [0.006, 0.86, 0.65] | price lost per crate sold, what remains of it a month later, most
home | 0.5 | price of a good in a city that makes the same kind
load | [15, 6, 5, 6] | crates: base, per market level, per port level by water, Emporium or Harbour
slots | [1, 3, 2, 1] | caravans per city: base, +1 from this market level, +1 from this port level, +1 Emporium
road | 0.3 | months per road
river | 100 | map units a barge makes in a month
sea | 115 | map units a ship makes in a month (plus 0.3 loading)
wages | 30 | gold per trip
toll | 0.05 | of the load's value per foreign city passed without a trade pact
block | -12 | relations below this close the road (trade pact opens it)
risk | [0.012, 0.09, 0.6] | loss chance per road, per bandit lair on the way, share of the load lost
escort | [45, 0.45] | gold, risk that remains
lairs | [0.10, 24] | new lair chance a month per 38 cities, months until it leaves by itself
info | 3 | roads within which cravings are seen for sure
house | [300, 60, 7, 0.10, 3, 14] | trading house: gold, wood, gold a month, better sale price, houses per city, most per realm
houseRel | 10 | relations needed
start | 14 | crates in store at the start
store | [24, 12] | storehouse for goods: base, per market level
minNet | 25 | the adviser hides trips below this profit
keep | [30, 24, 3] | the warehouse: crates of foreign goods a realm can hold back, more per market level, roads over which own cities pool their goods
hold | 1.05 | in the sim a careful player holds goods back when waiting should pay this much more`,
rumour: `Rumours
perMonth | 3 | new rumours a month (38 cities)
first | 1.4 | price for the first caravan that serves a craving only heard of
suits | 0.5 | share of rumours about goods the player can bring
sources | [0.25, 0.4, 0.55, 0.7, 0.85] | hidden reliability of the five kinds of source, dealt anew each campaign
life | [4, 7] | months a rumour is told
check | [40, 1] | gold and months to have one checked by an informant
lead | 0.3 | share of rumours that lead to a treasure, an officer or a place of legend instead of a market`,
learn: `Techniques
cost | [55, 15] | knowledge: 55 + 15 per technique known
wide | 0.08 | dearer per city beyond the third
base | 1.5 | knowledge a month every realm gets
pact | 1.5 | per treaty partner, up to 4
patron | [9, 6] | gold per knowledge bought, most a month per scholar in post
school | [0.035, 0.022, 0.025, 0.05, 0.022] | worth of one technique in the sim: harvest, sale price, taxes and prices, relations and order, troop quality
ask | [1.25, 0.5] | setting the question 命题: the three cards come from one school of your choice; the technique then costs this much more; in the sim, how often a careful player uses it to finish a pair (experts always)
insight | [1.6, 25] | an insight counts as this many techniques in both schools; culture
away | 24 | months until a card you let go can come back`,
deal: `Diplomacy
fade | 0.975 | relations keep this much a month
gift | [70, 220, 600] | gold of the three gifts
giftK | [1, 1.5, 2] | their effect
trade | 10 | relations for a trade pact
pact | [45, 24] | relations and months of an alliance
league | [60, 220] | relations and prestige for the league
wish | [15, 1, 170, 0.09] | wish fulfilled: relations, favours, gold it costs in goods, chance a month that a ruler has a new one
tradeGold | 8 | gold a month from each trade pact
aid | [0.10, 0.16, 2, 4, 0.6] | share of an ally's army that comes, in a league, helpers, helpers in a league, together at most this share of the defender's own force
favourAid | 0.5 | one favour spent when attacked: helpers send half as much again
hire | [12, 7000, 1200] | gold per 100 hired men, most, more per trading house
tribute | [12, 0.10, 0.4] | months, share of a year's income, dearer each time`,
army: `Soldiers
men | [900, 34] | men an officer leads: 900 + 34 × War (the battle design has its own formula)
banners | [8, 0.14] | officers who may lead troops: base, per city; the rest lead nobody
civil | 0.35 | share led by an officer in a civil post
guard | [1300, 0.3] | town guard per city, more per wall level
set | [1, 1, 5] | one equipment set for 100 men in the sim: wood, ore; gold to draft them
elite | [3, 0.30] | sets to turn 100 men into heavy troops, quality when all are heavy
march | 12 | gold for every 1,000 men who march to attack
pay | [9000, 1500, 12] | men free of pay: base, per city; gold per 1,000 beyond
pin | [900, 1500, 24] | men tied down per city beyond the 3rd, per freshly taken city, months
food | 40 | men per food a month (as today)
far | [0.03, 0.25] | attack strength lost per city beyond the 6th (long supply), at most
wear | [0.22, 0.45] | losses of an attack: won, lost
home | [0.93, 0.12, 21000] | defender behind walls: base factor, more for the last two cities, most men in one city
war | [0.105, 0.021, 0.28, 0.10] | chance a month to look for a war: conquering ruler, others, conquering player, balanced player
tactics | [1, 0.9, 1.1, 1.34, 1.48] | in the sim only: how well the player fights the battles (idle, random, casual, careful, expert); half of it when defending
submit | [0.08, 2.2, 0.03] | from the second milestone of arms on, a neighbour with one or two cities gives in: chance a month, how much stronger you must be, chance at the first milestone
hate | 12 | relations lost with everybody after an attack without just cause`,
work: `Great undertakings 伟业, where a rich realm puts its gold
cost | [1500, 1.3, 180, 110] | gold, dearer each time, wood, ore
months | 8 | months
gain | [90, 45, 5, 0.012, 8] | culture, prestige, order in the city, yield of the realm for each, works that add yield
gear | [0.25, 60000, 0.20] | share of spare gold a threatened or warlike realm puts into arms and horses, gold for the full effect, troop quality at the full effect`,
start: `Fair start by difficulty step 1–5 (js/difficulty.js)
grace | [3, 8, 14, 22, 30] | months without attack
envy | [1.5, 1.2, 1.0, 0.8, 0.65] | envy and raids
fear | [0.85, 0.95, 1.05, 1.2, 1.35] | how much stronger an attacker wants to be before it comes
patron | [0, 0, 0, 1, 1] | a friendly ruler offers shelter at the start (relation +40, truce)
gift | [0, 0, 0, 300, 600] | gold the patron sends`,
danger: `Envy and mishaps
envy | [0.012, 0.045] | chance a month of a raid: base, per 100 % richer than the average neighbour
hit | [0.20, 0.10, 0.04] | gold lost: undefended, less by guard, least
luck | 0.028 | chance a month of a chance event`,
star: `Good judgement 明断
need | 7 | stars for one boon
boon | [0.05, 0.02, 6] | a boon that fits the realm, one that does not, most boons
crave | 0.35 | a craving served in time
great | 1.5 | a great craving served
built | 0.6 | building of level 3+ at 2 or 3 stars
call | [0, 0, 1, 2] | a calling by its stars
line | 1 | a supply line completed
insight | 2 | an insight
wish | 0.8 | a wish fulfilled
held | 1.5 | an attack beaten off
just | 1.5 | a just war won
lair | 0.8 | a lair cleared`,
hands: `Two hands 文武相济
step | 4 | civil and martial stars needed on both sides for each step
gain | 0.07 | everything the realm yields, per step
max | [1, 3, 5, 5] | most steps by the best milestone reached on a road of peace (none, first, second, third)`,
road: `Roads to victory
arms | [0.16, 0.40, 0.6667] | share of the cities of the known world
trade | [3000, 22000, 125000] | trade profit
tradeHouses | [2, 5, 8] | trading houses
tradeRegions | [2, 4, 6] | regions reached
tradeStake | [6000, 4] | the Great Fair: gold, treasures
learn | [7, 13, 19] | techniques
learnInsight | [1, 2, 4] | insights
learnCulture | [200, 550, 900] | culture
learnStake | [4000, 800, 500] | the Great Work: gold, wood, ore
bind | [2, 4, 5] | treaties
bindFavour | [1, 8, 18] | favours earned in total
bindVotes | [0, 0.45, 0.7] | share of votes
bindOrder | [0, 70, 78] | mean order
bindPrestige | [0, 650, 1500] | prestige
join | [200, 62, 50, 0.012] | a neighbouring city asks to join: prestige, own order, its order below, chance a month (twice for one taken by force in the last three years)
bindStake | 4000 | the Assembly: gold
both | [0.27, 2, 0.5] | Restoration: share of the known world's cities that follow you, milestone of one peaceful road, how much a treaty partner's city counts
bothWide | [0.35, 0.55] | strong starts: the share asked grows by this much of what the world expects above 1, up to this most
large | 1.65 | where the world expects more than this, trade profit and merits are asked by (expects ÷ this) times more again: large realms gather both faster
bothMerit | [8, 14] | merits of war and of peace needed (merits are the stars of good judgement, counted by side)
bothStake | 6000 | the Restoration: gold
hold | [12, 15, 12, 12] | months of trial: trade, learning, kingly, restoration
expect | [3.4, 2.7, 1.65, 1.22, 0.9] | what the world expects by difficulty step 1–5: profit, culture, favours and prestige asked are multiplied by it
quiet | [24, 6] | months without an unjust attack, after a just war
perk | 0.05 | each milestone: more of what the road lives from
stake | [0, 2500, 7000] | gold each milestone costs when it is celebrated (from the first to the third)
single | 0.04 | third milestone of a road whose holder never attacked without cause: one more step`,
trial: `The Year of Trial
tests | 4 | tests in the year
need | [1.22, 0.5] | readiness asked: least, spread
warn | 3 | months of warning before each
favour | 0.2 | readiness one favour adds
gold | [2.5, 0.15] | months of income for one purchase, readiness it adds
prep | [0.35, 0, 0.1, 0.3, 0.6, 1] | readiness a fitting officer adds by preparing an announced test for its three months; in the sim, share of it the five players reach
treasure | 0.2 | readiness a treasure adds
delay | 3 | months lost by a failed test
fails | 2 | failed tests that end the trial
spokes | [0, 0, 0, 4, 5] | in the sim: spokes of the readiness wheel (of 7) a player waits for before proclaiming (idle, random, casual, careful, expert)
again | 18 | months before another try`,
find: `Weapons and gear found while searching (js/growth-finds.js)
p | [0.02, 2600] | chance of a find each month of a searcher: base, plus Int over this
once | 3 | an officer who searches for the whole month himself: his Int counts this many times (legends too)
epic | [0.03, 0.07] | share of finds that are epic: base, plus this × (Int/100)²
rare | [0.16, 0.2] | share that are rare: base, plus this × Int/100
good | 0.7 | of the rest: share that is uncommon, × (0.4 + Int/100); what remains is common
legend | [0.007, 0.0025] | chance to find one named epic or legendary piece that lies in this region, × (Int/70)² × nearness
near | [0.3, 0.1] | nearness lost per road from its place of origin; least inside the region (outside it: nothing)
fame | [40, 100] | prestige for a named epic, for a legend
tell | 0.06 | chance a month that old people tell the player of a piece that lies in his lands`,
gearmake: `Making gear in a smithy (grades and parts in materials.json: gear)
mult | [1, 1.5, 2.4, 3.2] | stats of the design × this for Uncommon, Rare, Epic, Legendary
trait | [1, 1.5, 2.5, 4] | the chosen trait × this
value | [200, 800, 4000, 9000] | what it is worth as a gift or at the market
exp | [0.25, 0.5, 1, 1.5] | experience of the engineer, in shares of a finished building
ai | [3, 2.5, 1500] | computer rulers look every this many months, have this × the price, and this much gold besides`,
card: `Event cards (events.json), for the player only
p | [0.2, 0.02, 0.36] | chance a month: base, per city, at most; never beside another random card
gap | 36 | months before the same card may come again
first | 2 | none in the first months
keep | 1100 | food saved by the stone footings
craft | 14 | iron bars and shafts from a borrowed master
sea | 220 | gold from the early monsoon
lose | 70 | gold lost when the wind does not come
price | -6 | prestige lost by false seals
road | 12 | months the neighbours leave the roads open
crave | [1.9, 6] | price factor and months of a craving made by a card`,
exp: `Generals grow: one level, one purse of experience (../../LEVELS.md, ../levels.js; the battle has its own table in battle4/skills.js)
post | 40 | every month in any post × fit
fit | [0.75, 200] | fit = this + talent / that
idle | 0.5 | share for a general without a post
build | [130, 300] | a building reaches a level / level 4 or 5: engineer of the city, else the governor
trip | 45 | a month on the road with a caravan
crave | 150 | a great craving satisfied
treaty | 200 | a treaty (once a year with the same ruler)
favour | 120 | a wish fulfilled
tech | 70 | a technique learned, for every scholar (three and more share two shares)
insight | 240 | an insight, the same
lair | 170 | bandits driven off
find | 90 | an officer or a treasure found
test | 170 | a test of the Year of Trial passed (half if failed)
review | [130, 340] | grand review: taking part / best of all
teach | [25, 3] | a month as scholar or drill master with somebody this many levels below in the city
behind | [0.08, 0.8] | more for every level behind the three best of the realm, at most
step | 0.1 | computer rulers: ± this at the ends of the five steps of difficulty
join | 3 | who joins late starts at the average of the realm less this
drill | [5, 20] | drill master: training a month for the garrison = this + War / that`,
rival: `Rivals (Normal)
turn | [96, 0.12] | in the sim: from this month on an expert changes to another road that is this much nearer
first | 90 | months before any rival may proclaim
dither | 0.035 | chance a month that a ready rival proclaims
hold | 1.5 | length of its trial
hinder | [300, 0.55, 3] | gold of hindering it once a season, chance it works, months it costs the rival
eager | [0, 0.2, 0.5, 0.8, 1] | in the sim: how often a player hinders when possible`,
};
const LV = { easy: 'dither .02, hold 2, envy ×0.6, grace ×1.6, warnings +1 month', hard: 'dither .08, hold 1.1, envy ×1.4, grace ×0.5, warnings −1 month' };
const out = {}, md = []; let n = 0;
for (const g in G) { const [title, ...ls] = G[g].split('\n'); out[g] = {}; md.push(`\n**${title}** — \`${g}\`\n\n| Key | Default | Meaning |\n|---|---|---|`); for (const l of ls) { const [k, v, note] = l.split('|').map(s => s.trim()); out[g][k] = JSON.parse(v); md.push(`| \`${g}.${k}\` | ${v} | ${note} |`); n++; } }
if (process.argv.includes('--md')) console.log(md.join('\n')); else { fs.writeFileSync(path.join(__dirname, 'balance.json'), '{\n' + Object.keys(out).map(g => JSON.stringify(g) + ': ' + JSON.stringify(out[g])).join(',\n') + '\n}\n'); console.log('balance.json', n, 'constants'); }
