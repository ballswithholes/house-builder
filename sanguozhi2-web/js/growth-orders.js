'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世 · 常令与月报（SG.GrowthOrders；design-v4/growth2/IMPLEMENTATION.md §6.18）
   常令：每月自己做的事，月末（snapshot 相）按次序办。永不动用留底（金 300 + 每将 5、粮 6 个月）。办不成时说一次原因，原因没了自己接着办。
     refill 征兵补员 { c 城（−1 全国）| gen 武将 }      keep 常备物料 { c, m, n 到多少, g 每月至多花多少金 }
     build  照 ★ 营建 { c（−1 全国）}                    move 定期转运 { a, b, m, n 甲城留多少 }
     learn  供养学士 { g 每月至多花多少金 }（js/growth-learn.js）
     gift   常通礼好 { t 势力, n 好感到多少, g 每月礼金 }  trade 商官自行上路（与 Trade.auto 同一开关）
     F.od = [{ id, k, …, off 停用, why 眼下的原因, did 上月所办 }]   F.rs = { g 金留底, r 粮留底月数, all 月报全看 }
   月报：F.rp = 上月的账（ctx.growth 的一份）→ digest() = { need: [≤3], went, stopped, rest, news }
     别处登记要玩家定夺的事：Od.needs.push(g => [{ id, w 分量, icon, face, title, line, go, open }])
   ========================================================================== */
(function () {
  const SG = window.SG, Gr = SG.Growth, C = SG.Cost;
  if (!Gr || !C || !SG.GrowthData) return;
  const G = () => SG.G, on = Gr.on, sum = (a, f) => { let s = 0; for (const x of a) s += f(x); return s; };
  const Od = { needs: [] }, F = f => Gr.fac(f === undefined ? G().player : f);
  Od.KINDS = ['refill', 'keep', 'build', 'move', 'gift', 'learn', 'trade'];

  // ================================================================ 常令 --
  Od.reserve = function (f) { f = f === undefined ? G().player : f; const r = F(f).rs || {}; return { gold: r.g === undefined ? 300 + 5 * G().generalsOf(f).length : r.g, food: r.r === undefined ? 6 : r.r }; };
  Od.setReserve = (f, gold, food) => { const x = F(f), r = x.rs || (x.rs = {}); if (gold !== undefined) r.g = gold; if (food !== undefined) r.r = food; };
  Od.max = f => 12 + 2 * G().cityCount(f === undefined ? G().player : f);
  const same = (a, b) => a.k === b.k && ['c', 'gen', 'm', 'a', 'b', 't'].every(k => a[k] === b[k]);
  Od.find = (f, spec) => (F(f).od || []).find(x => same(x, spec)) || null;
  Od.list = function (f) { f = f === undefined ? G().player : f; const l = (F(f).od || []).slice(); if (SG.Trade && SG.Trade.auto(f)) l.push({ id: 'trade', k: 'trade', did: F(f).trd || null }); return l; };
  Od.add = function (f, spec) {
    if (spec.k === 'trade') { SG.Trade.auto(f, true); return { ok: true, id: 'trade' }; }
    const x = F(f), l = x.od || (x.od = []), old = Od.find(f, spec);
    if (old) { Object.assign(old, spec); delete old.off; delete old.why; return { ok: true, id: old.id, old: true }; }
    if (l.length >= Od.max(f)) { if (!l.length) delete x.od; return { ok: false, why: `常令至多 ${Od.max(f)} 条` }; }
    const o = Object.assign({ id: 1 + l.reduce((m, y) => Math.max(m, y.id), 0) }, spec); l.push(o); return { ok: true, id: o.id };
  };
  Od.remove = function (f, id) { if (id === 'trade') { SG.Trade.auto(f, false); return; } const x = F(f); x.od = (x.od || []).filter(o => o.id !== id); if (!x.od.length) delete x.od; };
  Od.toggle = function (f, id) { if (id === 'trade') { SG.Trade.auto(f, !SG.Trade.auto(f)); return; } const o = (F(f).od || []).find(x => x.id === id); if (o) { if (o.off) delete o.off; else o.off = 1; delete o.why; } };
  Od.shift = function (f, id, d) { const l = F(f).od || [], i = l.findIndex(x => x.id === id), j = i + d; if (i < 0 || j < 0 || j >= l.length) return; const o = l[i]; l[i] = l[j]; l[j] = o; };

  // 花了 gold 之后还守得住留底？
  const spare = (f, extra) => Math.max(0, Math.floor(F(f).gold - Od.reserve(f).gold - (extra || 0)));
  const AL = { move: true, buy: true };
  // 账单在余钱之内的最大数
  function within(f, b, al, cap) { let q = C.most(b, al); if (!q) return null; const lim = Math.min(spare(f), cap === undefined ? 1e9 : cap), ok = n => { const p = C.solve(b, n, al); return p.state !== 'blocked' && p.gold <= lim ? p : null; }; let p = ok(q); if (p) return p; let lo = 0, hi = Math.floor(q / b.step); while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ok(m * b.step)) lo = m; else hi = m; } return lo > 0 && lo * b.step >= (b.min || 1) ? ok(lo * b.step) : null; }
  const place = c => G().cities[c];
  const DO = {
    refill(f, o) {
      const g = G(), x = o.gen !== undefined ? g.generals[o.gen] : null; if (o.gen !== undefined && (!x || x.dead || x.faction !== f)) return { gone: 1 };
      const cs = x ? [g.cities[x.city]] : o.c >= 0 ? [place(o.c)] : g.citiesOf(f); if (cs.some(c => !c || c.owner !== f)) return x ? { why: 'away' } : { gone: 1 };
      if (Gr.foodMonths(f) < Od.reserve(f).food) return { why: 'food' };
      let men = 0, full = true, poor = false;
      for (const c of cs) { const b = x ? C.recruit(c, x) : C.refill(c, { only: y => Gr.job(y) === 'gen' || Gr.job(y) === 'gov' }); if (b.max < (b.min || 1)) continue; full = false; const p = within(f, b, AL); if (!p) { if (spare(f) <= 0) poor = true; continue; } const r = C.pay(b, p, AL); if (r.ok) men += p.q; }
      return men ? { n: men } : full ? {} : { why: poor || spare(f) <= 20 ? 'gold' : 'stock' };
    },
    keep(f, o) {
      const c = place(o.c); if (!c || c.owner !== f) return { gone: 1 }; const t = Math.min(o.n, Gr.storeRoom(c)), miss = Math.ceil(t - C.stock(c, o.m)); if (miss <= 0) return {};
      let got = 0, left = Math.min(spare(f), o.g || 1e9); const g0 = F(f).gold;
      for (const e of C.linked(c)) { if (got >= miss) break; const has = Math.floor(C.stock(e.c, o.m) - Math.max(C.keepMin(e.c, o.m), held(f, e.c, o.m))); if (has < 5) continue; const n = Math.min(has, miss - got), pay = C.sendGold(e.c, c, o.m, n); if (pay > left) break; const r = C.sendNow(e.c, c, o.m, n); if (r.ok) { got += r.n === undefined ? n : r.n; left -= pay; } }
      const R = SG.GrowthData.RECIPE[o.m]; if (R && got < miss) { const b = C.craft(c, o.m), p = within(f, b, AL, left); if (p) { const q = Math.min(p.q, Math.ceil((miss - got) / b.step) * b.step), z = C.solve(b, q, AL), r = z.state !== 'blocked' ? C.pay(b, z, AL) : { ok: false }; if (r.ok) { got += q; left -= z.gold; } } }
      if (got < miss) { const n = Math.min(miss - got, Math.floor(left / Math.max(.01, C.price(o.m)))); if (n > 0) { const r = C.buyNow(c, o.m, n); if (r.ok) got += r.n; } }
      return got >= 1 ? { n: Math.round(got), g: Math.round(g0 - F(f).gold) } : { why: left <= 20 ? 'gold' : 'stock' };
    },
    build(f, o) {
      const cs = (o.c >= 0 ? [place(o.c)] : G().citiesOf(f)); if (cs.some(c => !c || c.owner !== f)) return { gone: 1 }; const out = []; let poor = false;
      for (const c of cs) { if (out.length >= 3) break; if (c.gr.site || (c.gr.next && c.gr.next.length) || !SG.GrowthAI) continue; const k = SG.GrowthAI.star(c); if (!k) continue; const b = Gr.buildBill(c, k), p = C.solve(b, 1, AL); if (p.state !== 'ok' || p.gold > spare(f)) { poor = true; continue; } if (C.pay(b, p, AL).ok) out.push([c.id, k]); }
      return out.length ? { b: out } : poor ? { why: spare(f) <= 100 ? 'gold' : 'stock' } : {};
    },
    move(f, o) {
      const a = place(o.a), b = place(o.b); if (!a || !b || a.owner !== f || b.owner !== f) return { gone: 1 }; const n = Math.floor(C.stock(a, o.m) - (o.n || 0)); if (n < 5) return {};
      const pay = C.sendGold(a, b, o.m, n); if (pay < 0) return { why: 'road' }; if (pay > spare(f)) return { why: 'gold' }; const r = C.sendNow(a, b, o.m, n); return r.ok ? { n: r.n === undefined ? n : r.n } : { why: 'room' };
    },
    gift(f, o) {
      const E = SG.Engage, g = G(), t = g.factions[o.t]; if (!t || !t.alive) return { gone: 1 }; if (!E || !E.isOn()) return { why: 'away' }; if (E.rel(f, o.t) >= o.n) return {};
      if (spare(f) < o.g) return { why: 'gold' }; const last = g.factions[f].eng && g.factions[f].eng.lastGift ? g.factions[f].eng.lastGift[o.t] : undefined; if (last !== undefined && g.monthIndex - last < 2) return {};
      const r = E.propose('gift', f, o.t, { gold: o.g, free: true }); return r && r.ok ? { g: o.g } : { why: 'away' };
    },
    learn(f, o) { const L = SG.Learn; if (!L) return {}; const most = L.patronMax(f); if (!most) return Gr.staff(f, 'sch').length ? {} : { why: 'scholar' }; const p = SG.GrowthData.N.learn.patron[0], n = Math.min(most, Math.floor(Math.min(spare(f), o.g || 1e9) / p)); if (n < 1) return { why: 'gold' }; const r = L.patron(f, n); return r.ok ? { n: r.n, g: r.gold } : {}; },
  };
  // 别的常令要求留在这座城的
  const held = (f, c, m) => (F(f).od || []).reduce((s, o) => (o.k === 'keep' && !o.off && o.c === c.id && o.m === m ? Math.max(s, o.n) : s), 0);
  Od.run = function (f, rep) {
    const x = F(f); if (!x || !x.od) return; const lines = [];
    for (const o of x.od.slice()) {
      if (o.off) continue; let r; try { r = DO[o.k] ? DO[o.k](f, o) : { gone: 1 }; } catch (e) { console.error(e); r = {}; }
      if (r.gone) { x.od = x.od.filter(y => y !== o); lines.push([o.id, 'gone', Object.assign({}, o)]); continue; }
      const was = o.why; if (r.why) { o.why = r.why; delete o.did; if (was !== r.why) lines.push([o.id, 'stop', r.why]); } else { delete o.why; if (r.n || r.b || r.g) { o.did = r; lines.push([o.id, 'did', r]); } else delete o.did; }
    }
    if (!x.od.length) delete x.od; if (rep) rep.od = lines;
  };
  Od.WHY = { gold: '余钱不够，已到留底', food: '存粮不足', stock: '物料不够', room: '对方仓库已满', road: '两城不相连', away: '眼下办不了', scholar: '还没有学士' };

  // ================================================================ 月报 --
  Od.needs.push(function war(g) { return Gr.threats ? Gr.threats().map(t => ({ id: 'war' + t.f + ':' + t.c.id, w: 100 - t.months * 5, icon: 'attack', hot: true, face: g.ruler(t.f), title: `${g.factions[t.f].name}将攻${t.c.name}`, vs: [t.men, t.def], months: t.months, city: t.c.id, go: '备战', to: ['muster', { city: t.c.id }] })) : []; });
  Od.needs.push(function leave(g) { return g.generalsOf(g.player).filter(x => !x.dead && !g.isRuler(x) && x.loyalty < 40).sort((a, b) => a.loyalty - b.loyalty).slice(0, 2).map(x => ({ id: 'leave' + x.id, w: 50 + (40 - x.loyalty) + (x.war + x.intel) / 20, icon: 'loyalty', face: x, title: `${x.name}有去意`, stat: ['loyalty', x.loyalty], go: '赏赐', open: () => SG.CharacterScreen && SG.CharacterScreen.open(x, { list: [x] }) })); });
  Od.needs.push(function crave(g) {
    const T = SG.Trade; if (!T) return []; const A = T.advise(g.player); if (!A.free || !A.best.length) return []; const t = A.best.find(b => b.cr && b.cr.g) || null; if (!t) return [];
    return [{ id: 'crave' + t.b + ':' + t.L.k, w: 45 + Math.min(20, t.net / 100), icon: 'caravan', title: `${g.cities[t.b].name}大热`, trip: t, gold: t.net, months: t.mon * 2, go: '看商路', to: ['trade', { from: t.a }] }];
  });
  Od.needs.push(function home(g) { const l = (g.growth.home || []).filter(h => h.f === g.player); return l.slice(0, 1).map(h => ({ id: 'home' + h.id, w: 30, icon: 'gr.house', title: '货已到家', n: l.length, line: '卖出，还是存起来？', go: '去看', to: ['trade', {}] })); });
  Od.needs.push(function idle(g) { const l = g.citiesOf(g.player).filter(c => !c.gr.site && !(c.gr.next && c.gr.next.length) && !Od.find(g.player, { k: 'build', c: c.id }) && !Od.find(g.player, { k: 'build', c: -1 }) && SG.GrowthAI && SG.GrowthAI.star(c)); return l.length ? [{ id: 'idle' + l[0].id, w: 12 + Math.min(8, l.length), icon: 'gr.smith', title: l.length > 1 ? `${l.length} 座城可以营建` : `${l[0].name}可以营建`, city: l[0].id, go: '去选', to: ['city', { city: l[0].id }], also: ['build', { k: 'build', c: -1 }] }] : []; });

  // → { need, more, went: [[图标, 数, 提示]], stopped: [令], rest, fresh 有没有上月没见过的急事 }
  Od.digest = function () {
    const g = G(), f = g.player, x = F(f), rp = x.rp || {}, all = [];
    for (const src of Od.needs) { try { for (const n of src(g) || []) all.push(n); } catch (e) { console.error(e); } }
    const stopped = (x.od || []).filter(o => o.why && !o.off); for (const o of stopped) all.push({ id: 'stop' + o.id + o.why, w: 25, icon: 'orders', order: o, title: '', go: '调整', to: ['month', {}] });
    all.sort((a, b) => b.w - a.w || (a.id < b.id ? -1 : 1));
    const need = all.slice(0, 3), seen = new Set(x.sn || []); return { need, more: all.length - need.length, stopped, rp, fresh: need.some(n => n.w >= 40 && !seen.has(n.id)), ids: all.map(n => n.id) };
  };
  Od.sawAll = d => { const x = F(); if (x) x.sn = d.ids.slice(0, 24); };

  // ================================================================ 接入 --
  Gr.parts.push({
    install(A) {
      A.on('snapshot', ctx => { const me = ctx.g.player; if (me < 0 || !F(me)) return; ctx.gold0 = F(me).gold; Od.run(me, ctx.odr = {}); }, { owner: 'growth', when: on, order: 8 });
      A.on('news', ctx => {
        const g = ctx.g, me = g.player, x = me >= 0 ? F(me) : null; if (!x) return; const r = ctx.growth || {};
        x.rp = { m: g.monthIndex, grew: Math.round(sum(r.grew || [], y => y[2])), built: r.built || [], up: r.up && r.up.length ? r.up.map(y => y.slice()) : undefined, gear: r.gear && r.gear.length ? r.gear.map(y => y.slice()) : undefined, found: r.found || [], know: r.know || 0, cult: r.cult || 0, alms: r.alms || 0, food: r.food || null, gold: Math.round(x.gold - (ctx.gold0 || 0)), trade: r.trade || [], od: (ctx.odr || {}).od || [], sold: Math.round(sum(ctx.surplus || [], y => y.gold)) };
        for (const k in x.rp) if (Array.isArray(x.rp[k]) && !x.rp[k].length) delete x.rp[k];
      }, { owner: 'growth', when: on, order: 95 });
    },
  });
  if (Gr.reinstall) Gr.reinstall();
  SG.GrowthOrders = Od;
})();
