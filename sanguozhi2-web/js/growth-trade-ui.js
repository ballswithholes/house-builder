'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世窗口「商路」一页（规则 js/growth-trade.js，地图 js/growth-map.js）
     左：到家的货 · 眼下几条好路 · 打通了更赚 · 传闻     中：商路图与一程一程     右：这一趟的账、货、人、护送、发车；不通时是打通的办法
     走海的一趟（S.tr.sea）：右栏多出风险、两种船、三种护送（js/growth-sea-ui.js）；点图上的贼巢（S.hv）右栏换成怎么对付它
   ========================================================================== */
(function () {
  const SG = window.SG, U = SG && SG.GrowthUI, Screen = SG && SG.GrowthScreen, T = SG && SG.Trade;
  if (!U || !Screen || !T || !SG.GrowthMap) return;
  const D = SG.GrowthData, Gr = SG.Growth, G = () => SG.G, N = D.N.trade, E = () => SG.Engage;
  const { el, ic, chip, face, stat, n0, nx, esc, sfx, costLine } = U, S = Screen.S, me = () => G().player, C = i => T.at(i), SU = () => SG.SeaUI, tip = (e, h) => SG.UI.tip(e, h);
  const { KN, KI } = U, gk = k => ic(KI[k], 44);
  const SRC = { boat: ['船家', 'gr.harbour'], tavern: ['酒肆', 'tavern'], monk: ['游方僧', 'gr.temple'], pedlar: ['货郎', 'gr.mer'], soldier: ['逃兵', 'troops'] };
  const btn = (p, id, label, fn, o) => SG.UI.button(p, (id ? ic(id, 24) : '') + '<span>' + label + '</span>', fn, Object.assign({ kind: 'paper', small: true }, o || {}));
  const deny = w => SG.UI.toast(w, { kind: 'deny', seal: '锁' }), done = (w, seal, o) => SG.UI.toast(w, Object.assign({ seal: seal || '商' }, o || {}));
  const redraw = () => Screen.redraw();
  const same = (a, b) => a && b && a.a === b.a && a.b === b.b && a.src === b.src && a.from === b.from && !a.sea === !b.sea, keyOf = t => ({ a: t.a, b: t.b, src: t.L.src, from: t.L.from, sea: t.sea ? 1 : 0 });
  const pathTo = (c, open) => (c.sea ? T.sea.path(me(), C(c.a), C(c.b), open ? {} : { k: S.sk || 0 }) : T.path(me(), C(c.a), C(c.b), open ? 1 : 0)), tripPath = t => (t.sea ? T.sea.path(me(), C(t.a), C(t.b)) : T.path(me(), C(t.a), C(t.b)));
  // 估一个范围：中间 −16% −风险 … +14%
  const range = t => [Math.round(t.net - Math.abs(t.net) * (.16 + (t.sea ? 0 : t.risk * .5))), Math.round(t.net + Math.abs(t.net) * .14)];
  const dots = r => { const n = r < .06 ? 1 : r < .2 ? 2 : 3; return '<span class="gr-risk r' + n + '">' + '<i></i>'.repeat(n) + '</span>'; };
  const cityMark = c => '<b>' + esc(c.name) + '</b>';

  function pick(t, o) { S.tr = keyOf(t); S.hv = S.lr = null; if (t.sea) { S.sk = t.sea.k; S.sg = t.sea.g; S.sm = undefined; } S.trOpen = !!(o && o.open); S.rum = o && o.rum ? o.rum : 0; S.esc = !o || o.esc === undefined ? T.escortWorth(t) : o.esc; S.mer = -1; sfx('ui-press-paper', .6); redraw(); }
  // 去一座城：从哪座城、带什么货最合算
  function bestTo(id, rum) {
    const f = me(), b = C(id); let e = null, open = null; const q = r => ({ only: b, rum: r });
    for (const a of G().citiesOf(f)) { if (a.id === id) continue; for (const t of T.goals(f, a, q(rum))) { const k = (rum && t.L.k !== rum.k ? t.v - 1e6 : t.v) * (T.free(a) > 0 ? 1 : t.v > 0 ? .6 : 1.4); if (!e || k > e.k) e = { k, t }; } if (!e) for (const t of T.goals(f, a, Object.assign({ open: 1 }, q(rum)))) if (!open || (rum && t.L.k === rum.k && open.L.k !== rum.k) || (t.v > open.v && !(rum && open.L.k === rum.k && t.L.k !== rum.k))) open = t; }
    return e ? { t: e.t } : open ? { t: open, open: true } : null;
  }

  function card(p, t, on, open) {
    const c = el('button', 'gr-rt' + (on ? ' is-on' : '') + (open ? ' is-shut' : ''), '<span class="gr-rt-g">' + gk(t.L.k) + (t.cr ? '<em class="' + (t.cr.g ? 'hot' : '') + '">×' + nx(t.cr.m) + '</em>' : '') + '</span><span class="gr-rt-n"><span class="gr-rt-w">' + cityMark(C(t.a)) + (t.sea ? ic('gr.ship', 26, 'gr-rt-sea') : '<i class="gr-arrow"></i>') + cityMark(C(t.b)) + '</span><span class="gr-rt-s">' + ic('gold', 20) + '<b class="sg-num">+' + n0(range(t)[0]) + '–' + n0(range(t)[1]) + '</b><small>' + 2 * t.mon + ' 个月</small>' + (open ? ic('lock', 18) : dots(t.risk)) + '</span></span>' + (t.going ? '<i class="gr-rt-go" ' + SG.UI.tipAttr('已有商队往那里去') + '>' + ic('gr.mer', 22) + t.going + '</i>' : ''), p);
    c.type = 'button'; return c;
  }
  const sec = (p, t, extra) => el('div', 'gr-tsec', '<b>' + t + '</b>' + (extra || ''), p);

  // ---------------------------------------------------------------- 左 --
  function left(box, A, cur) {
    const st = Gr.st(), f = me();
    for (const v of T.sea ? T.sea.waiting() : []) { const h = T.sea.haven(v.hit.h), r = el('button', 'gr-rum is-raid', SG.SeaMap.img('pir-' + SG.SeaMap.look(v.hit.h), 50) + '<span><b>' + esc(h.name) + '的海寇围住了商船</b><small>' + esc(C(v.a).name) + '<i class="gr-arrow"></i>' + esc(C(v.b).name) + '</small></span>', box); r.type = 'button'; r.addEventListener('click', () => SU().raid(v)); }
    const h = T.homeOffers(); if (h.length) {
      sec(box, '货到家了'); for (const x of h) {
        const k = T.good(C(x.o)).k, r = el('div', 'gr-home', gk(k) + '<span><b>' + esc(T.good(C(x.o)).name) + '</b><small>' + esc(C(x.o).name) + ' · ' + nx(x.q) + ' 箱</small></span>', box), g = el('span', 'gr-home-b', null, r);
        btn(g, 'gold', '卖 <b class="sg-num">+' + n0(x.gold) + '</b>', () => { const q = T.settle(x.id, false); if (!q.ok) return deny(q.why); sfx('ui-coins'); redraw(); }, { kind: 'seal' }); btn(g, 'gr.house', '存', () => { const q = T.settle(x.id, true); if (!q.ok) return deny(q.why); sfx('ui-press-paper'); redraw(); });
      }
    }
    if (A.best.length) { sec(box, '眼下几条好路'); A.best.forEach((t, i) => { const c = card(box, t, same(cur, keyOf(t)) && !S.trOpen && !S.rum); if (!i) c.insertAdjacentHTML('beforeend', '<i class="gr-best">' + ic('gr.star', 28) + '</i>'); c.addEventListener('click', () => pick(t)); }); }
    else if (!A.free && !T.vans(f).length) { const b = el('div', 'gr-tnone', ic('gr.mer', 72) + '<b>还没有商官</b>', box); btn(b, null, '派一位', () => { S.tab = 'posts'; S.job = 'mer'; S.win.tabs.set('posts', true); redraw(); }, { kind: 'seal' }); }
    else el('div', 'gr-tnone', ic('gr.mer', 72) + '<b>' + (A.start ? '眼下没有赚钱的路' : '商队都在路上') + '</b>', box);
    if (A.open.length) { sec(box, '打通了更赚'); for (const t of A.open) card(box, t, same(cur, keyOf(t)) && S.trOpen, true).addEventListener('click', () => pick(t, { open: true })); }
    const R = T.rumours(); if (R.length) {
      sec(box, '传闻'); for (const r of R) {
        const k = D.N.rumour.sources && T.SOURCES[r.s], s = SRC[k], n = r.track[0] + r.track[1], c = el('div', 'gr-rum' + (S.rum === r.id ? ' is-on' : '') + (r.sure ? ' is-sure' : ''), null, box), b = el('button', 'gr-rum-b', (r.lead ? ic(r.lead === 'tre' ? 'gr.treasure' : 'generals', 44) : gk(r.k)) + '<span><b>' + esc(C(r.c).name) + (r.lead ? '' : ' <em class="' + (r.g ? 'hot' : '') + '">×' + nx(r.m) + '</em>') + '</b><small>' + ic(s[1], 20) + s[0] + '<span class="gr-trk" ' + SG.UI.tipAttr('以往说得准不准：' + r.track[0] + ' / ' + n) + '>' + '<i class="ok"></i>'.repeat(Math.min(4, r.track[0])) + '<i class="no"></i>'.repeat(Math.min(4, r.track[1])) + '</span></small></span>', c); b.type = 'button';
        b.addEventListener('click', () => { if (r.lead) { S.rum = r.id; S.tr = null; sfx('ui-press-paper', .6); return redraw(); } const e = bestTo(r.c, r); if (!e) return deny('我方的货到不了那里'); pick(e.t, { open: e.open, rum: r.id }); });
        if (r.sure) c.insertAdjacentHTML('beforeend', '<i class="gr-sure">' + ic('check', 24) + '</i>'); else { const q = btn(c, 'gold', '打听 <b class="sg-num">' + D.N.rumour.check[0] + '</b>', () => check(r)); if (Gr.fac(f).gold < D.N.rumour.check[0]) q.setEnabled('金不足'); }
      }
    }
    void st;
  }
  function check(r) {
    const q = T.check(r.id); if (!q.ok) return deny(q.why); sfx('ui-press-paper');
    if (!q.real) done('打听清楚了：没有这回事。', '虚'); else if (q.gift === 'gen') { const x = G().generals[q.gen]; done(esc(x.name) + '愿意来投。', '贤', { face: x }); } else if (q.gift) done('传闻属实：得了一份宝材。', '宝'); else done('传闻属实，还缺 ' + q.left + ' 个月。', '实');
    if (S.rum === r.id && !q.left) S.rum = 0; redraw();
  }

  // ---------------------------------------------------------------- 右 --
  function parts(p, t, cr) {
    const o = C(t.L.src), x = T.priceParts(o, C(t.b), t.L.k, t.L.v, me(), cr), w = [[ic(KI[t.L.k], 34), nx(x.base), '底价'], [ic('caravan', 34), '×' + x.far.toFixed(2), '路远'], [ic(x.hit ? 'gr.fair' : 'market', 34), '×' + x.need.toFixed(2), x.hit ? '正缺' : x.need < .6 ? '当地也产' : '平常'], [ic('trade.sell', 34), '×' + x.sold.toFixed(2), '近来卖过']]; if (Math.abs(x.own - 1) > .005) w.push([ic('gr.know', 34), '×' + x.own.toFixed(2), '我方所长']);
    el('div', 'gr-why', w.map(y => '<span class="' + (/^×[2-9]/.test(y[1]) ? 'up' : /^×0/.test(y[1]) ? 'down' : '') + '">' + y[0] + '<b class="sg-num">' + y[1] + '</b><small>' + y[2] + '</small></span>').join('<i></i>') + '<span class="is-sum">' + ic('gold', 34) + '<b class="sg-num">' + nx(x.price) + '</b><small>一箱</small></span>', p);
  }
  const ledger = (p, t, cls, h) => { const r = range(t); return el('div', 'gr-led' + (cls ? ' ' + cls : ''), (h ? '<em>' + h + '</em>' : '') + '<span class="gr-led-g ' + (t.net > 0 ? 'up' : 'down') + '">' + ic('gold', 40) + '<b class="sg-num">' + (r[0] > 0 ? '+' : '') + n0(r[0]) + ' … ' + (r[1] > 0 ? '+' : '') + n0(r[1]) + '</b></span><span class="gr-led-s">' + chip('month', 2 * t.mon, { u: '个月', tip: '来回' }) + (t.v > 0 ? chip('gold', nx(Math.round(t.v)), { u: '每月' }) : '') + '<span class="gr-chip"' + SG.UI.tipAttr('路上出事的可能 ' + Math.round(t.risk * 100) + '%') + '>' + dots(t.risk) + '</span>' + (t.net <= 0 ? '<span class="gr-loss">' + '多半赔钱</span>' : '') + (t.toll ? chip('tradepact', Math.round(t.toll * 100) + '%', { tip: '过路税', cls: 'is-bad' }) : '') + '</span>', p); };
  function right(box, cur, legs) {
    const f = me(), g = G();
    const lr = lairOf(S.lr); if (S.hv && SU() || lr) { const b = el('button', 'gr-back', '<i class="gr-arrow is-back"></i><span>' + (cur ? esc(C(cur.a).name) + ' → ' + esc(C(cur.b).name) : '商路') + '</span>', box); b.type = 'button'; b.addEventListener('click', () => { S.hv = S.lr = null; sfx('ui-press-paper', .5); redraw(); }); if (lr) SG.LairUI.lair(box, lr); else SU().haven(box, S.hv); return; }
    if (S.rum && !cur) {   // 线索
      const r = T.rumours().find(x => x.id === S.rum); if (r) { el('div', 'gr-tnone', ic(r.lead === 'tre' ? 'gr.treasure' : 'generals', 110) + '<b>' + (r.lead === 'tre' ? '听说藏有异宝' : '听说有贤才隐居') + '</b><small>' + esc(C(r.c).name) + '</small>', box); const b = el('div', 'gr-d-f', null, box); btn(b, 'gold', '派人打听 <b class="sg-num">' + D.N.rumour.check[0] + '</b>', () => check(r), { kind: 'seal' }); return; }
    }
    if (!cur) { const l = T.vans(f); if (l.length) roadList(box, l); else el('div', 'gr-empty', '点一条路，或点图上一座城。', box); return; }
    const a = C(cur.a), b = C(cur.b), rum = S.rum ? T.rumours().find(x => x.id === S.rum && x.c === cur.b) : null, open = S.trOpen, all = open ? null : T.loads(f, a), sea = !!cur.sea, q = { only: b, open: open ? 1 : 0, way: sea ? 'sea' : 'land' };
    if (sea && !open && S.sk !== undefined) q.ship = S.sk; let base = T.goals(f, a, q); if (sea && !base.length && q.ship !== undefined) { delete q.ship; base = T.goals(f, a, q); }
    let t = base.find(x => x.L.src === cur.src && x.L.from === cur.from) || base.sort((x, y) => y.v - x.v)[0]; const crOf = L => (rum && rum.k === L.k ? null : T.sees(f, b) ? b.gr.cr : null), voyage = (L, k, g, x) => (T.sea.months(f, a.id, b.id, k) > T.sea.Z.max ? null : T.sea.trip(f, a, b, L, crOf(L), 1, { k, g, gen: x }));
    let mate = null; if (sea && t && !open) { const M = T.sea.mates(f, a); if (S.sg === undefined) S.sg = t.sea.g; if (S.sg === 2) { mate = M.find(x => x.id === S.sm) || M[0]; if (!mate) S.sg = 1; } S.sk = t.sea.k; t = voyage(t.L, S.sk, S.sg, mate); t.sea.gen = mate; t.see = T.sees(f, b); }
    const many = sea && all && all.length > 2, hd = el('div', 'gr-tr-h' + (sea ? ' is-sea' : ''), sea && all && all.length > 1 ? '<div>' + '<b>' + esc(a.name) + ic('gr.ship', 28) + esc(b.name) + '</b>' + (many ? '<div class="gr-loads is-line"></div>' : '<small>' + (t ? KN[t.L.k] + ' ' + nx(t.q) + ' 箱' : '') + '</small>') + '</div>' : gk(t ? t.L.k : 0) + '<div><b>' + esc(a.name) + (sea ? ic('gr.ship', 28) : '<i class="gr-arrow"></i>') + esc(b.name) + '</b><small>' + (t ? KN[t.L.k] + ' ' + nx(t.q) + ' 箱' : b.over ? '外洋港' : '') + '</small></div>' + (b.owner >= 0 ? '<span class="gr-own" style="--fc:' + g.factions[b.owner].color + '">' + esc(SG.UI.sealChar ? SG.UI.sealChar(g.factions[b.owner]) : (g.ruler(b.owner) || {}).name.charAt(0)) + '</span>' : ''), box);
    if (!t) { el('div', 'gr-empty', '路途不通。', box); return; }
    if (!open && !rum) { const o = T.goals(f, a, { only: b, way: sea ? 'land' : 'sea', loads: all.filter(L => L.src === t.L.src && L.from === t.L.from) })[0]; if (o && SU()) SU().ways(box, sea ? o : t, sea ? t : o, sea ? 1 : 0, x => { if (!!x.sea !== sea) pick(x); }); }
    if (rum && rum.k !== t.L.k) { ledger(box, t); el('div', 'gr-note is-lock', ic(KI[rum.k], 30) + '手上没有' + KN[rum.k], box); } else if (rum) { const y = T.goals(f, a, Object.assign({}, q, { rum })).find(x => x.L.src === t.L.src && x.L.from === t.L.from) || t, w = el('div', 'gr-two', null, box); ledger(w, y, 'is-yes', '若是真的'); ledger(w, t, 'is-no', '若是假的'); } else ledger(box, t, sea ? 'is-sea' : '');
    if (!sea || open) parts(box, t, rum && rum.k === t.L.k ? rum : T.sees(f, b) ? b.gr.cr : null);
    if (!T.sees(f, b) && !rum) el('div', 'gr-note', ic('gr.rumour', 24) + '那边缺什么，还不知道', box);
    if (open || legs.some(x => x.why && x.why !== 'lair')) { ways(box, t, legs); return; }
    if (sea) { SU().peril(box, t); SU().ships(box, a, S.sk, k => voyage(t.L, k, S.sg === 2 && !mate ? 1 : S.sg, mate), k => { S.sk = k; sfx('ui-press-paper', .5); redraw(); }); }
    const l2 = legs.find(x => x.why === 'lair'); if (l2) { const ho = T.hunters(f, C(l2.b))[0], w = el('div', 'gr-d-f', null, box); el('span', 'gr-note is-lock', ic('gr.lair', 30) + esc(C(l2.b).name) + '有匪', w); if (SG.LairUI) btn(w, 'attack', '剿匪', () => toLair(l2.b)); else if (ho) btn(w, 'attack', '剿匪：' + esc(ho.name), () => hunt(ho, C(l2.b))); }
    // 货
    const ls = many ? hd.querySelector('.gr-loads') : el('div', 'gr-loads' + (sea ? ' is-head' : ''), null, sea ? hd : box); if (!sea || all.length > 1) for (const L of all) { const v = base.find(x => x.L.src === L.src && x.L.from === L.from), x = el('button', 'gr-load' + (L === t.L || (L.src === t.L.src && L.from === t.L.from) ? ' is-on' : ''), gk(L.k) + '<b class="sg-num">' + nx(L.own) + '<small>/' + nx(L.q) + '</small></b>', ls); x.type = 'button'; tip(x, '<b>' + esc(T.good(C(L.src)).name) + '</b><br>' + KN[L.k] + ' · ' + (L.from < 0 ? '仓中存货' : esc(C(L.from).name)) + (v ? '<br>' + ic('gold', 22) + (v.net > 0 ? '+' : '') + n0(v.net) : '')); x.addEventListener('click', () => { S.tr = { a: a.id, b: b.id, src: L.src, from: L.from, sea: sea ? 1 : 0 }; sfx('ui-press-paper', .5); redraw(); }); }
    if (sea) for (const x of [...hd.querySelectorAll('.gr-own')]) hd.appendChild(x);
    // 人与护送
    if (sea) SU().guards(box, a, S.sg, mate, (g, x) => voyage(t.L, S.sk, g, x), (g, x) => { S.sg = g; S.sm = g === 2 && x ? x.id : undefined; sfx('ui-press-paper', .5); redraw(); }, x => { S.sm = x.id; sfx('ui-press-paper', .5); redraw(); });
    const M = T.merchants(f).sort((x, y) => T.skill(y) - T.skill(x)), x = M.find(y => y.id === S.mer) || M[0], row = el('div', 'gr-crew', null, box);
    if (x) { const m = el('button', 'gr-crew-m', face(x, 58) + '<span><b>' + esc(x.name) + '</b><small>' + stat('intel', Gr.civ(x, 'intel')) + stat('pol', Gr.civ(x, 'pol')) + '</small></span>' + (M.length > 1 ? '<i class="gr-swap">' + (M.indexOf(x) + 1) + '/' + M.length + '</i>' : ''), row); m.type = 'button'; m.addEventListener('click', () => { if (M.length > 1) { S.mer = M[(M.indexOf(x) + 1) % M.length].id; sfx('ui-press-paper', .5); redraw(); } }); }
    else if (!T.vans(f).length) { const m = el('button', 'gr-crew-m is-call', '<span class="gr-hole">' + ic('gr.mer', 44) + '</span><span><b>任命商官</b></span>', row); m.type = 'button'; tip(m, '还没有商官。派一位，商队就能上路。'); m.addEventListener('click', () => { sfx('ui-press-paper', .5); SG.GrowthScreen.open('posts', { job: 'mer' }); }); }
    if (!sea) { const e = el('button', 'gr-esc' + (S.esc ? ' is-on' : ''), ic('shield', 44) + '<span><b>护送</b><small>' + ic('gold', 18) + T.escortGold(f) + '</small></span>', row); e.type = 'button'; e.setAttribute('aria-pressed', S.esc ? 'true' : 'false'); tip(e, '路上出事的可能减半以上'); e.addEventListener('click', () => { S.esc = !S.esc; sfx('ui-press-paper', .5); redraw(); }); }
    const ft = el('div', 'gr-tr-f' + (sea ? ' is-sea' : ''), null, box); if (sea) ft.appendChild(row); const go = { a: a.id, b: b.id, L: t.L, gen: x, escort: !sea && S.esc, rum: rum ? rum.id : 0, sea: sea ? { k: S.sk, g: S.sg, gen: mate } : null }, why = T.sendWhy(f, go), s = SG.UI.button(ft, (sea ? ic('gr.ship', 30) + '<span>启航 · ' + n0(t.cost) : ic('gr.mer', 30) + '<span>发车 · ' + n0(t.cost + (S.esc ? T.escortGold(f) : 0))) + ' 金</span>', () => { const r = T.send(f, go); if (!r.ok) return deny(r.why); sfx('march', .6); done(sea ? `${esc(a.name)}的船启航了，${2 * t.mon} 个月后回来。` : esc(a.name) + '的商队出发了，' + 2 * t.mon + ' 个月后回来。', '商', { face: x }); S.tr = null; S.rum = 0; redraw(); }, { kind: t.net > 0 ? 'seal' : 'paper', className: 'gr-send' }); if (why) { s.setEnabled(why); if (x || T.vans(f).length) el('div', 'gr-note is-lock', ic('lock', 24) + why, ft); }
    house(box, b);
  }
  function house(box, b) {
    const f = me(); if (b.owner < 0 || b.owner === f || (b.gr.po || []).includes(f)) return; const w = T.houseWhy(f, b), h = el('div', 'gr-sub', '<b>商号</b><small' + SG.UI.tipAttr('那座城的行情从此看得见；卖价 +' + Math.round(N.house[3] * 100) + '%') + '>' + ic('gold', 24) + '+' + nx(T.houseGold(f)) + ' 每月</small>', box); void h; if (w) el('div', 'gr-note is-lock', ic('lock', 24) + w, box); else costLine(el('div', null, null, box), T.houseBill(f, b), { label: '开设', onDone: () => { sfx('ui-stamp'); done(esc(b.name) + '有了我方的商号。', '商'); redraw(); } });
  }
  // 匪寨：右栏换成那座寨子（js/growth-lair-ui.js）
  const lairOf = id => (SG.LairUI && id !== undefined && id !== null && C(id) && (C(id).gr.la || SG.LairUI.fresh === id) ? C(id) : null), toLair = id => { S.lr = id; S.hv = null; sfx('ui-press-paper', .6); redraw(); };
  function hunt(x, c) { const r = T.hunt(x, c); if (!r.ok) return deny(r.why); sfx('clash', .5); done(esc(x.name) + '扫平了' + esc(c.name) + '的匪寨。', '捷', { face: x }); redraw(); }
  const pct = v => Math.round(v * 100) + '%', cur0 = () => S.tr || {};
  function ways(box, t, legs) {
    const f = me(), l = T.ways(f, Object.assign({}, t, { legs })), bad = legs.find(x => x.why), g = G(); if (!bad) return;
    const o = C(bad.b).owner, SAY = { shut: () => esc(g.factions[o].name) + '不让过' + esc(C(bad.b).name), war: () => '正与' + esc(g.factions[o].name) + '交战', port: () => (cur0().sea ? '出海要有像样的港口' : '走水路要二级港口'), lair: () => esc(C(bad.b).name) + '有匪' };
    el('div', 'gr-note is-lock', ic('lock', 28) + SAY[bad.why](), box); const w = el('div', 'gr-ways2', null, box), way = (id, label, sub, fn, no) => { const b = SG.UI.button(w, ic(id, 40) + '<span><b>' + label + '</b><small>' + sub + '</small></span>', fn, { kind: 'paper', className: 'gr-way' }); if (no) b.setEnabled(no); return b; };
    const env = (Gr.staff(f, 'env') || [])[0] || null;
    for (const y of l) {
      if (y.k === 'port') way('gr.harbour', '扩建' + esc(C(y.city).name) + '港口', '开通水路', () => { S.tab = 'city'; S.city = y.city; S.build = 'port'; S.call = null; S.win.tabs.set('city', true); redraw(); });
      if (y.k === 'gift') { const gold = 100, d = E().giftDelta(f, y.f, gold, env); way('gift', '送礼 · ' + gold + ' 金', '交情 ' + Math.round(y.rel) + ' → ' + Math.round(y.rel + d), () => prop('gift', y.f, { gold, envoy: env }), Gr.fac(f).gold < gold ? '金不足' : null); }
      if (y.k === 'pact') way('tradepact', '订商约', y.why ? '交情要到 ' + N.houseRel : pct(E().chance('trade', f, y.f, { envoy: env })) + ' · 免税', () => prop('trade', y.f, { envoy: env }), y.why);
      if (y.k === 'truce') way('gr.league', '停战', pct(E().chance('truce', f, y.f, { gold: 200, envoy: env })) + ' · 200 金', () => prop('truce', y.f, { gold: 200, envoy: env }), E().canPropose('truce', f, y.f, { gold: 200 }) || (Gr.fac(f).gold < 200 ? '金不足' : null));
      if (y.k === 'hunt') { const x = T.hunters(f, C(y.city))[0]; way('attack', '剿匪', x ? esc(x.name) : '派一位武将', () => (SG.LairUI ? toLair(y.city) : hunt(x, C(y.city))), SG.LairUI ? null : y.why); }
      if (y.k === 'around') way('caravan', '绕路', '单程 ' + y.trip.mon + ' 个月 · ' + (y.trip.net > 0 ? '+' : '') + n0(y.trip.net), () => pick(y.trip));
    }
  }
  function prop(kind, o, q) { const r = E().propose(kind, me(), o, q); sfx(r.ok ? 'ui-stamp' : 'ui-deny', .7); SG.UI.toast(r.text, { seal: r.ok ? '成' : '拒', kind: r.ok ? undefined : 'deny' }); Gr.st().rv = (Gr.st().rv || 0) + 1; redraw(); }
  function roadList(box, l) { sec(box, '已在路上'); for (const v of l) { const x = G().generals[v.o], k = v.out ? v.k : T.good(C(v.b)).k, e = el('div', 'gr-vrow' + (v.w ? ' is-sea' : ''), face(x, 50) + (v.w ? SG.SeaMap.img(SG.SeaMap.ship(C(v.a), v.sk), 46) : '') + gk(k) + '<span class="gr-vrow-n"><b>' + esc(C(v.out ? v.a : v.b).name) + '<i class="gr-arrow"></i>' + esc(C(v.out ? v.b : v.a).name) + '</b><span class="gr-tbar"><i style="width:' + Math.round((1 - v.left / v.mon) * 100) + '%"></i></span></span><small>' + (v.left + (v.out ? v.mon : 0)) + ' 个月</small>', box); void e; } }

  // ---------------------------------------------------------------- 中 --
  function strip(p, legs) {
    const s = el('div', 'gr-strip', null, p); s.dataset.keep = 'strip'; if (!legs.length) return s; const node = i => '<span class="gr-st-c" style="--fc:' + (C(i).owner >= 0 ? G().factions[C(i).owner].color : '#9a9484') + '"><i></i>' + esc(C(i).name) + '</span>'; let h = node(legs[0].a);
    for (const l of legs) { const w = l.why; if (l.sea) { h += '<span class="gr-st-l' + (w ? ' is-shut' : '') + '">' + ic(w ? 'lock' : 'gr.ship', 28) + '</span>' + (l.ex || []).map(k => '<span class="gr-st-h">' + SG.SeaMap.img(SG.SeaMap.haven(k), 46) + (legs.reduce((s, y) => s + (y.ex || []).length, 0) < 2 ? esc(T.sea.HAVEN[k].name) : '') + '</span><span class="gr-st-l">' + ic('gr.ship', 28) + '</span>').join('') + node(l.b); continue; } h += '<span class="gr-st-l' + (w ? w === 'lair' ? ' is-risk' : ' is-shut' : '') + '">' + ic(w ? w === 'lair' ? 'gr.lair' : 'lock' : l.way ? 'gr.harbour' : 'caravan', 26) + '</span>' + node(l.b); } s.innerHTML = h; return s;
  }
  const mark = c => { if (c.gr.la) return { ic: 'gr.lair', cls: 'is-lair' }; const s = T.sees(me(), c); if (s && c.gr.cr) return { ic: KI[c.gr.cr.k], hot: !!c.gr.cr.g, cls: 'is-crave' }; const r = (Gr.st().rum || []).find(x => x.c === c.id); if (r) return { ic: r.lead ? 'gr.rumour' : KI[r.k], cls: 'is-hear' }; if ((c.gr.po || []).includes(me())) return { ic: 'gr.emporium', cls: 'is-house' }; return null; };
  function mapTip(c) { const x = T.good(c), s = T.sees(me(), c), o = c.over ? '外洋港' : c.owner >= 0 ? G().factions[c.owner].name : '空城'; return '<b>' + esc(c.name) + '</b> <span class="sg-muted">' + esc(o) + '</span><br>' + ic(KI[x.k], 28) + esc(x.name) + ' ' + '★'.repeat(x.v) + (s ? c.gr.cr ? '<br>' + ic(KI[c.gr.cr.k], 28) + '正缺' + KN[c.gr.cr.k] + ' ×' + nx(c.gr.cr.m) + ' · 还有 ' + c.gr.cr.l + ' 个月' : '' : '<br><span class="sg-muted">行情不明</span>') + (c.gr.la ? '<br>' + ic('gr.lair', 28) + '有匪' : ''); }
  let map = null;
  Screen.tabs.push({
    id: 'trade', icon: 'gr.mer', label: '商路',
    badge() { return (Gr.st().home || []).length || 0; },
    draw(body) {
      const f = me(), A = T.advise(f), L = el('div', 'gr-left gr-tl', null, body), M = el('div', 'gr-tm', null, body), R = el('div', 'gr-right gr-tr', null, body); L.dataset.keep = 'tl';
      if (S.tr && (!C(S.tr.a) || C(S.tr.a).owner !== f)) S.tr = null; if (!S.tr && !S.rum && A.best.length) { const t = A.best.find(x => x.a === S.from) || A.best[0]; S.tr = keyOf(t); if (t.sea) { S.sk = t.sea.k; S.sg = t.sea.g; S.sm = undefined; } S.trOpen = false; S.esc = T.escortWorth(t); } else if (!S.tr && !S.rum && A.open.length && !T.vans(f).length) { S.tr = keyOf(A.open[0]); S.trOpen = true; S.esc = false; }
      const cur = S.tr, legs = cur ? pathTo(cur, S.trOpen) : []; left(L, A, cur); right(R, cur, legs);
      const bar = el('div', 'gr-tm-h', null, M); el('span', 'gr-tm-n', ic('gr.mer', 30) + '<b class="sg-num">' + (A.slots - A.used) + '<small>/' + A.slots + '</small></b>', bar).setAttribute('aria-label', '空闲的商队'); tip(bar.firstChild, '空闲的商队 ' + (A.slots - A.used) + ' / ' + A.slots + '<br>空闲的商官 ' + A.free);
      const au = el('button', 'gr-auto' + (T.auto(f) ? ' is-on' : ''), '<i></i><span>商官自行上路</span>', bar); au.type = 'button'; au.setAttribute('aria-pressed', T.auto(f) ? 'true' : 'false'); tip(au, '闲着的商官每月自己挑一条好路。传闻与大热的缺货，仍要你来抓。'); au.addEventListener('click', () => { T.auto(f, !T.auto(f)); sfx('ui-tab', .7); redraw(); });
      const l = T.vans(f); if (l.length) { const b = el('button', 'gr-onroad', ic('caravan', 26) + l.length, bar); b.type = 'button'; b.setAttribute('aria-label', '已在路上'); tip(b, '已在路上'); b.addEventListener('click', () => { S.tr = null; S.rum = -1; redraw(); }); }
      if (map) map.destroy(); const box = el('div', 'gr-tm-m', null, M); map = SG.GrowthMap.make(box, { mark, tip: mapTip, hv: S.hv, onHaven: SU() ? k => { S.hv = k; S.lr = null; sfx('ui-press-paper', .6); redraw(); } : null, onCity: id => { if (C(id).gr.la && SG.LairUI && (C(id).owner === f || S.lr !== undefined && S.lr !== null)) return toLair(id); if (C(id).owner === f && !S.tr) return; const e = bestTo(id); if (e) pick(e.t, { open: e.open }); else if (C(id).gr.la && SG.LairUI) toLair(id); else deny('我方的货到不了那里'); } });
      const key = cur ? cur.a + ':' + cur.b + ':' + S.trOpen : 'r' + S.rum; const hv = S.hv && T.sea ? T.sea.haven(S.hv) : null; const lr = lairOf(S.lr), lp = lr && SG.mapPos(lr); map.show(legs, { at: hv ? [hv.x, hv.y, 7] : lp ? [lp.x, lp.y, 7] : null, focus: S.rum > 0 && !cur ? [(T.rumours().find(x => x.id === S.rum) || {}).c].filter(x => x !== undefined).concat(G().citiesOf(f).map(c => c.id).slice(0, 1)) : [], ghost: hv || lr ? [] : A.best.filter(t => !same(keyOf(t), cur)).map(tripPath) }); void key;
      map.vans(l.map(v => { const p = v.w ? T.sea.path(f, C(v.a), C(v.b)) : T.path(f, C(v.a), C(v.b), 1); const u = 1 - (v.left - .5) / v.mon; return { legs: p, t: v.out ? u : 1 - u, ic: 'caravan', pic: v.w ? SG.SeaMap.img(SG.SeaMap.ship(C(v.a), v.sk), 52) : null }; }));
      strip(M, legs);
    },
    key(k) { if (k === 'Enter') { const b = S.win.page.querySelector('.gr-send'); if (b) { b.click(); return true; } } if (k === 'e' || k === 'E') { S.esc = !S.esc; redraw(); return true; } if (k === 'ArrowDown' || k === 'ArrowUp') { const l = [...S.win.page.querySelectorAll('.gr-rt')], i = l.findIndex(x => x.classList.contains('is-on')); if (l.length) { l[(i + (k === 'ArrowDown' ? 1 : -1) + l.length) % l.length].click(); return true; } } return false; },
  });
})();
