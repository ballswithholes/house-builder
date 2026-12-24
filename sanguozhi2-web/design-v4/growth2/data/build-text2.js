'use strict';
// Texts of the screens without a wireframe and of everything the month can report.
module.exports = add => {
  add(`
job.gov|太守|Governor
job.eng|工官|Engineer
job.mer|商官|Merchant
job.sch|学士|Scholar
job.env|使者|Envoy
job.sea|访贤|Searcher
job.gen|将军|General
job.none|待命|Free
job.auto|替我安排|Assign for me
job.autoS|按才能分配，闲人优先|By talent, free officers first
job.change|改派，下月到任|Reassign, starts next month
cost.title|花费|Cost
cost.ways|怎样补足|Ways to get the rest
cost.none|不要花费|Free
cost.reserve|会动用留底|Uses what you wanted to keep
cost.auto|钱粮够时自动开工|Start by itself when paid for
bill.err|账目刚变，请再看一眼|Prices just changed. Please look again
bill.stale|库存变了，数目已重算|Stock changed, the amount was updated
order.new|新常令|New standing order
order.keep|备足|Keep in store
order.refill|补满兵员|Keep troops full
order.route|常路|Standing route
order.move|定期调运|Regular transport
order.study|研习清单|Study list
order.gift|维持交情|Keep relations up
order.wall|自动修城|Repair by itself
order.stopped|已停|Stopped
order.why.gold|金低于留底|Gold fell below your reserve
order.why.food|粮不足 {n} 个月|Food for less than {n} months
order.why.price|利钱太薄|Profit too small
order.why.road|路断了|The road is closed
order.why.lair|路上有匪|Bandits on the road
order.why.war|有战事|War nearby
order.why.done|已完成|Done
order.resume|继续|Resume
order.end|撤销|Cancel
digest.none|本月无事|A quiet month
digest.more|其余 {n} 件|{n} more
digest.level|只报要事|Only what matters
digest.full|全部|Everything
star.good|明断|Good judgement
star.why.crave|抓住了缺货|You caught a craving
star.why.great|赶上了大缺货|You caught a great craving
star.why.line|连成了供应线|You linked a supply line
star.why.call|地尽其用|You gave a city the work it is made for
star.why.wish|投其所好|You met a wish
star.why.insight|两学融会|Two arts became one insight
star.why.held|守住了城|You held a city against odds
star.why.just|师出有名|You fought a just war
star.why.lair|剿平匪寨|You cleared a bandit camp
star.boon|天助你一事，任选其一|Choose one boon
boon.gold|国库 +{n}|Treasury +{n}
boon.know|学识 +{n}|Knowledge +{n}
boon.hero|一位贤才来投|A gifted officer arrives
boon.favour|一份人情|One favour
boon.treasure|一件宝材|One treasure
hands.title|文武相济|Two hands
hands.text|武功与文治各进一步，两边都得益|Each step in war and peace lifts the other
hands.step|第 {n} 重|Step {n}
road.title|大业|Roads to victory
road.arms|一统|Conquest
road.trade|富甲天下|Merchant Realm
road.learn|文治之世|Golden Age
road.bind|王道|The Kingly Way
road.both|中兴|Restoration
road.next|下一步|Next
road.closed|此路已被 {who} 走完|{who} has finished this road
road.turn|改走此路|Take this road
road.stone|里程碑：{name}|Milestone: {name}
road.celebrate|庆贺 · {n} 金|Celebrate · {n} gold
trial.title|天下大考|Year of Trial
trial.call|昭告天下|Proclaim
trial.warn|{who}已昭告天下，{n} 个月后开考|{who} has proclaimed. The trial begins in {n} months
trial.ready|备考|Readiness
trial.t.siege|兵临城下|Siege
trial.t.roads|商路尽断|Roads cut
trial.t.embargo|诸侯绝市|Embargo
trial.t.bribe|重金挖人|Bribery
trial.t.famine|大旱|Famine
trial.t.spy|奸细|Spies
trial.t.bid|借名争位|A rival claim
trial.pass|过关|Passed
trial.fail|未过|Failed
trial.prep|派 {who} 准备|{who} prepares
trial.again|{n} 个月后可再来|You may try again in {n} months
learn.title|百家之学|Techniques
learn.ask|命题|Set the question
learn.askS|学识 +25%，指定一门|25% more knowledge, one school for certain
learn.keep|留一张，下次再看|Keep one for next time
learn.insight|融会：{name}|Insight: {name}
learn.lack|还差 {name}|Still missing {name}
deal.rel|关系|Relations
deal.wish|所求|Wish
deal.wishS|送到就欠你人情|Bring it and they owe you a favour
deal.favour|用人情|Use a favour
deal.pass|放行|Safe passage
deal.aid|出兵相助|Send help
deal.talk|说和|Make peace
deal.vote|会盟时支持你|Vote for you
deal.nature|性情|Nature
city.call|定位|Calling
city.pick|给此城定位|Choose what this city is for
city.callS|本行 +50%，主建筑可到 5 级|Its own trade +50%, main building up to level 5
city.callWait|主建筑到 3 级再定|Choose when the main building is level 3
city.raze|拆除，退回 40%|Pull down, 40% back
city.noroom|没有余地，先扩民居|No room. Enlarge the houses first
city.keep|每月维护 {n} 金|Upkeep {n} gold a month
city.like|像{name}一样照办|Run it like {name}
city.join|{city}愿意归附|{city} asks to join you
tax.chest|国库太满，赈施百姓 {n} 金|The treasury is too full, {n} gold went to the poor
work.title|伟业|Great undertakings
work.start|兴建|Begin
work.done|{name}落成|{name} is finished
gear.trait|选一种特性|Choose one trait
gear.for|给 {who}|For {who}
gear.masters|名匠要 {n} 个月|The master needs {n} months
lair.found|{city}路上有匪寨|A bandit camp near {city}
lair.hunt|剿匪|Hunt them
lair.pay|买路钱 {n}|Pay {n}
lair.escort|商队带护卫|Send guards with caravans
ref.title|流亡|Refuge
ref.text|{who}愿意收留你，拨你一城|{who} offers you shelter and one city
ref.last|这是最后一次|This is the last time
load.wait|正在算……|Working it out…
err.save|此存档较旧，已按现状补齐|This save is older. Missing parts were filled in
err.data|数据读不出来，请刷新|The data could not be read. Please reload
`);
};
