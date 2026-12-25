'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 后起之秀（新一代武将按年登场）

   新开的一局里，js/people-data.js 的人物到了出仕年就会出现：
     投奔名单里第一位仍在任的人 → 加入那一家（在家乡城，或那人所在的城）；人已太多的一家只收亲属，其余的人在家乡在野；
     名单上的人都不在了，或本来就是隐士 → 在家乡在野，可以寻访。
   出仕的月份由姓名决定（同一人每局都一样）；全程不取随机数，所以同一份种子的结果不变。
   只对新开的局有效：g.debuts = { v, m }（m = 已处理到的月序号）随存档保存；没有这个字段的旧存档照旧，名单不变。

   SG.Debuts.enabled（缺省 true）
   SG.Debuts.start(g)            GameState.newGame 末尾调用
   SG.Debuts.queue(g)            → 还没登场的人 [{ name, at: 月序号, year, city, join }]（按时间）
   SG.Debuts.due(g, news)        把到期的人放进这一局（月末 news 相调用）→ 新武将数组
   ========================================================================== */
(function () {
  const SG = window.SG;
  const Debuts = { enabled: true };
  const CFG = { base: 8, perCity: 4, maxNews: 3 };
  const hash = str => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
  const monthOf = name => 2 + Math.floor(hash(name + '#debut') * 11);   // 二月至十二月

  let roster = null;
  function all() {
    if (roster) return roster;
    roster = [];
    if (SG.People) for (const x of SG.People.list) roster.push({ name: x.name, at: x.year * 12 + monthOf(x.name), year: x.year, city: x.city, join: x.join, died: x.died });
    const late = (SG.Periods && SG.Periods.late) || {};
    for (const n of Object.keys(late)) { const v = late[n]; roster.push({ name: n, at: v[0] * 12 + monthOf(n), year: v[0], city: v[1], join: v[2] ? v[2].split(',') : [], died: SG.Periods.died(n) }); }
    roster.sort((a, b) => a.at - b.at || (a.name < b.name ? -1 : 1));
    return roster;
  }
  function start(g) {
    if (Debuts.enabled === false || !SG.People) return;
    // 200 年以后的时期：开局那一年之前出仕的都已列在名单里
    const s = SG.Scenarios && SG.Scenarios[g.scenario];
    g.debuts = { v: 1, m: s && s.period ? g.year * 12 + 12 : g.monthIndex };
  }
  const live = g => !!(g && g.debuts && Debuts.enabled !== false && SG.People);
  function queue(g) {
    if (!live(g)) return [];
    const have = new Set(g.generals.map(x => x.name));
    return all().filter(e => e.at > g.debuts.m && !have.has(e.name) && g.cityByKey(e.city) && !(e.died && e.died < e.year));
  }

  // 亲属：同姓投奔，或两人有「亲属 / 夫妻」羁绊
  let kinSet = null;
  function isKin(a, b) {
    if (!kinSet) { kinSet = new Set(); for (const x of (SG.People.bonds || [])) if (x[2] === 'kin' || x[2] === 'spouse') { kinSet.add(x[0] + '/' + x[1]); kinSet.add(x[1] + '/' + x[0]); } }
    return kinSet.has(a + '/' + b);
  }
  function place(g, e, byName) {
    const home = g.cityByKey(e.city);
    for (const n of e.join) {
      const o = byName.get(n);
      if (!o || o.dead || o.faction < 0 || !g.factions[o.faction].alive) continue;
      const f = o.faction, kin = e.join.some(j => isKin(e.name, j) && byName.has(j) && byName.get(j).faction === f);
      if (!kin && g.generalsOf(f).length >= CFG.base + CFG.perCity * g.cityCount(f)) continue;
      const at = home.owner === f ? home : g.cities[o.city] && g.cities[o.city].owner === f ? g.cities[o.city] : g.citiesOf(f)[0];
      const room = at && (g.placeFor(f, at.id) || (kin ? at : null)); if (room) return { f, city: room.id, kin };   // 住得下才来；亲属总有一席
    }
    return { f: -1, city: home.id, kin: false };
  }
  function enter(g, e, byName) {
    const x = SG.People.row(e.name), p = place(g, e, byName);
    const gen = {
      id: g.generals.length, name: e.name, war: x.war, intel: x.intel, pol: x.pol, faction: p.f, city: p.city,
      loyalty: p.f < 0 ? 0 : p.kin ? 92 : 74 + Math.round(hash(e.name + '#loy') * 14), troops: 0, training: 50, hidden: p.f < 0, dead: false,
      formation: 0, moved: false, exp: 0, level: 1, specials: [], tactics: null, record: null,
    };
    if (SG.Progress) SG.Progress.ensure(gen);
    g.generals.push(gen);
    g.deriveGeneral(gen);
    if (g.engage && !(gen.dexp >= 0)) gen.dexp = 0;
    if (SG.Items && SG.Items.outfit) SG.Items.outfit(gen);
    if (SG.Engage && SG.Engage.seedBonds) SG.Engage.seedBonds(g, gen);
    byName.set(gen.name, gen);
    return gen;
  }
  function due(g, news) {
    if (!live(g)) return [];
    const now = g.monthIndex, out = [];
    if (now <= g.debuts.m) return out;
    const have = new Map(g.generals.map(x => [x.name, x]));
    for (const e of all()) {
      if (e.at > now) break;
      if (e.at <= g.debuts.m || have.has(e.name) || !g.cityByKey(e.city) || (e.died && e.died < g.year)) continue;
      out.push(enter(g, e, have));
    }
    g.debuts.m = now;
    if (news && g.player >= 0) {
      let n = 0;
      for (const x of out) {
        const c = g.cities[x.city];
        if (n >= CFG.maxNews) break;
        if (x.faction === g.player) { news.push(x.name + '长成出仕，现在' + c.name + '。'); n++; }
        else if (x.faction < 0 && c.owner === g.player) { news.push(c.name + '传闻有贤才隐居乡里，可以寻访。'); n++; }
      }
    }
    if (out.length && SG.Events) SG.Events.emit('debuts', out);
    return out;
  }

  Object.assign(Debuts, { CFG, start, queue, due });
  SG.Debuts = Debuts;
  if (SG.GameState && SG.GameState.addSaveKey) SG.GameState.addSaveKey('debuts');
  const A = SG.StrategyAI;
  if (A && typeof A.on === 'function') A.on('news', ctx => due(ctx.g || SG.G, ctx.news), { owner: 'debuts', when: () => live(SG.G), order: 40 });
})();
