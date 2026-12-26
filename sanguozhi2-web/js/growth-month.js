'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世 · 月报页与常令（SG.GrowthMonth；规则在 js/growth-orders.js）
     页签 month：左 = 要你定夺的（至多三件，按钮就在上面）· 照常办的（一行图标与数目）· 各地消息；右 = 常令（开关、上月所办、停下的原因）
     start(news, text) 月初由战略画面调用：有没见过的急事（或设了「全看」）才打开窗口，否则一句「平静的一月」
     repeat(bill, q)   费用面板的「每月照办」：把眼前的选择变成常令
   ========================================================================== */
(function () {
  const SG = window.SG, U = SG && SG.GrowthUI, Od = SG && SG.GrowthOrders, Scr = SG && SG.GrowthScreen;
  if (!U || !Od || !Scr) return;
  const Gr = SG.Growth, C = SG.Cost, D = SG.GrowthData, G = () => SG.G, { el, ic, matIc, chip, face, n0, nx, esc, sfx } = U, tip = (e, h) => SG.UI.tip(e, h);
  const cn = id => ((SG.Trade ? SG.Trade.at(id) : G().cities[id]) || {}).name || '', me = () => G().player;
  const M = { news: '' };

  // ---------------------------------------------------------------- 常令的样子 --
  function look(o) {
    const g = G(), mat = m => C.name(m);
    switch (o.k) {
      case 'refill': { const x = o.gen !== undefined ? g.generals[o.gen] : null; return { ic: x ? face(x, 46) : ic('recruit', 46), t: x ? `${x.name}所部补员` : o.c >= 0 ? `${cn(o.c)}补员` : '各城补员' }; }
      case 'keep': return { ic: matIc(o.m, 46), t: `${cn(o.c)}常备${mat(o.m)}`, n: n0(o.n) };
      case 'build': return { ic: ic('gr.smith', 46), t: o.c >= 0 ? `${cn(o.c)}照星营建` : '各城照星营建' };
      case 'move': return { ic: matIc(o.m, 46), t: `${cn(o.a)}运${mat(o.m)}往${cn(o.b)}` };
      case 'gift': return { ic: g.ruler(o.t) ? face(g.ruler(o.t), 46) : ic('gift', 46), t: `与${g.factions[o.t].name}交好`, n: '♥ ' + o.n };
      case 'learn': return { ic: ic('gr.know', 46), t: '供养学士' };
      default: return { ic: ic('caravan', 46), t: '商官自行上路' };
    }
  }
  function didOf(o) {
    const r = o.did; if (!r) return ''; if (r.b) return r.b.map(x => ic('gr.' + x[1], 24)).join('') + '<small>动工</small>';
    if (o.k === 'refill') return ic('troops', 22) + '<b class="sg-num">+' + n0(r.n) + '</b>'; if (o.k === 'gift') return ic('gold', 20) + '<b class="sg-num">−' + n0(r.g) + '</b>';
    return r.n ? '<b class="sg-num">+' + n0(r.n) + '</b>' : '';
  }
  M.repeat = function (b, q) {
    const spec = b.kind === 'refill' ? { k: 'refill', c: b.city.id } : b.kind === 'recruit' ? { k: 'refill', gen: b.gen.id } : b.kind === 'craft' ? { k: 'keep', c: b.city.id, m: b.m, n: q, g: 400 } : null; if (!spec || b.city.owner !== me()) return null;
    const has = Od.find(me(), spec); return { on: !!(has && !has.off), has, spec };
  };

  // ---------------------------------------------------------------- 三件事 --
  function go(n) { if (n.open) { n.open(); return; } const [t, o] = n.to; Scr.open(t, o); }
  function card(p, n) {
    const g = G(), b = el('div', 'gr-need' + (n.hot ? ' is-hot' : ''), null, p); let pic = n.face ? face(n.face, 84) : ic(n.icon, 78), title = n.title, body = '';
    if (n.order) { const L = look(n.order); pic = L.ic.replace(/46/g, '70'); title = L.t; body = '<span class="gr-why">' + Od.WHY[n.order.why] + '</span>'; }
    if (n.vs) { const s = n.vs[0] + n.vs[1] || 1; body = '<span class="gr-vs"><b class="sg-num">' + ic('attack', 24) + n0(n.vs[0]) + '</b><i style="--v:' + (n.vs[0] / s * 100).toFixed(0) + '%"></i><b class="sg-num">' + n0(n.vs[1]) + ic('shield', 24) + '</b></span>'; }
    if (n.stat) body = '<span class="gr-need-s">' + ic(n.stat[0], 28) + '<b class="sg-num" style="color:' + SG.UI.quality(n.stat[1]) + '">' + n.stat[1] + '</b></span>';
    if (n.trip) { const t = n.trip; body = '<span class="gr-need-s">' + ic(U.KI[t.L.k], 34) + '<b>' + esc(cn(t.a)) + '</b><i class="gr-arrow"></i><b>' + esc(cn(t.b)) + '</b></span>'; }
    if (n.line) body += '<small>' + n.line + '</small>';
    b.innerHTML = '<span class="gr-need-p">' + pic + '</span><span class="gr-need-t"><b>' + esc(title) + '</b>' + body + '</span>' + (n.months !== undefined ? '<span class="gr-need-m">' + (n.months ? '<b class="sg-num">' + n.months + '</b><small>个月</small>' : '<b>本月</b>') + '</span>' : '') + (n.gold ? '<span class="gr-need-m">' + ic('gold', 26) + '<b class="sg-num">+' + n0(n.gold) + '</b></span>' : '');
    const f = el('span', 'gr-need-f', null, b); SG.UI.button(f, n.go, () => go(n), { kind: n.hot ? 'seal' : 'plaque', small: true });
    if (n.also) SG.UI.button(f, '每月照星办', () => { Od.add(me(), n.also[1]); sfx('ui-stamp'); Scr.redraw(); }, { kind: 'paper', small: true });
  }
  function went(p, r) {
    const add = (id, v, t, cls) => { const e = el('span', 'gr-went' + (cls ? ' ' + cls : ''), ic(id, 34) + '<b class="sg-num">' + v + '</b>', p); tip(e, t); }, sg = v => (v > 0 ? '+' : v < 0 ? '−' : '') + n0(Math.abs(v));
    if (r.gold) add('gold', sg(r.gold), '国库增减', r.gold < 0 ? 'is-down' : ''); if (r.know) add('gr.know', '+' + nx(r.know), '学问'); if (r.cult) add('gr.cult', '+' + nx(r.cult), '文化'); if (r.grew) add('develop', '+' + r.grew, '太守们的治理');
    for (const x of r.up || []) { const y = G().generals[x[0]]; if (!y || y.dead || y.faction !== me()) continue; const e = el('button', 'gr-went is-up', face(y, 42) + '<b>' + esc(y.name) + '</b><small class="sg-num">' + x[2] + ' 级</small>', p); e.type = 'button'; tip(e, `${y.name}升到 ${x[2]} 级`); e.addEventListener('click', () => { if (SG.CharacterScreen) SG.CharacterScreen.open(y, { tab: 'skills' }); }); }
    for (const x of r.built || []) { const e = el('span', 'gr-went', ic('gr.' + x[1], 34) + '<b>' + esc(cn(x[0])) + '</b><small class="sg-num">' + x[2] + '</small>', p); tip(e, `${cn(x[0])}的${D.BUILDING[x[1]].name}扩建至 ${x[2]} 级。`); }
    const tr = (r.trade || []).filter(x => x[0] === 'out' || x[0] === 'home' || x[0] === 'back' || x[0] === 'sold'), won = tr.filter(x => x[0] !== 'out').reduce((s, x) => s + (+x[3] || 0), 0); if (tr.length) add('caravan', tr.length + (won ? '<small> ' + sg(Math.round(won)) + '</small>' : ''), tr.filter(x => x[0] === 'out').map(x => `在${cn(x[1])}卖得 ${n0(x[3])} 金`).concat(won ? ['到家的净得 ' + n0(Math.round(won)) + ' 金'] : []).join('<br>'), won < 0 ? 'is-down' : '');
    for (const x of (r.trade || []).filter(y => y[0] === 'raided')) { const h = SG.Sea && SG.Sea.HAVEN[x[2]]; if (!h) continue; const e = el('span', 'gr-went' + (x[5] ? ' is-down' : ''), SG.SeaMap.img('pir-' + SG.SeaMap.look(x[2]), 38) + '<b>' + esc(h.name) + '</b>' + (x[5] ? '<b class="sg-num">−' + n0(x[5]) + '</b>' : ''), p); tip(e, { fight: x[4] ? '海寇败走，货物无损。' : '寡不敌众，这一船全丢了。', drop: '丢下一批货，船脱身了。', pay: '付了买路钱，船继续前行。' }[x[3]]); }
    const men = (r.od || []).filter(x => x[1] === 'did').reduce((s, x) => { const o = (Gr.fac(me()).od || []).find(y => y.id === x[0]); return s + (o && o.k === 'refill' ? x[2].n : 0); }, 0); if (men) add('recruit', '+' + n0(men), '补充的兵');
    if (r.alms) add('gift', n0(r.alms), '国库已满，散作赈施', 'is-down'); for (const x of r.found || []) { const y = G().generals[x[2] !== undefined ? x[2] : x[1]]; if (x[0] === 'tre') add('gr.treasure', '+1', '访得宝材'); else if (x[0] === 'item') { const it = SG.Items.get(x[2]); if (it) { const e = el('span', 'gr-went', (SG.ShopScreen ? SG.ShopScreen.icon(x[2], 38) : '') + '<b style="color:' + SG.ItemsData.rarities[it.rarity].color + '">' + esc(SG.Items.displayName(it)) + '</b>', p); tip(e, SG.ShopScreen && SG.ShopScreen.tipCard ? SG.ShopScreen.tipCard(x[2]) : '寻得'); } } else if (y) { const e = el('span', 'gr-went', face(y, 38) + '<b>' + esc(y.name) + '</b>', p); tip(e, x[0] === 'gen' ? '来投' : '在野，可去登用'); } }
  }

  // ---------------------------------------------------------------- 页 --
  Scr.tabs.unshift({
    id: 'month', icon: 'month', label: '月报', badge: () => { const n = Od.digest().need.filter(x => x.w >= 25).length; return n || 0; },
    draw(body) {
      const f = me(), d = Od.digest(), L = el('div', 'gr-left', null, body), R = el('div', 'gr-right', null, body); L.dataset.keep = 'mL'; R.dataset.keep = 'mR'; Od.sawAll(d);
      if (d.need.length) for (const n of d.need) card(L, n); else el('div', 'gr-quiet', ic('month', 96) + '<b>平静的一月</b>', L);
      const r = d.rp; if (r.m !== undefined) { const w = el('div', 'gr-wents', null, L); el('span', 'gr-sub', '<b>照常办了</b>', w); went(w, r); }
      if (M.news) { const nb = el('div', 'gr-news', null, L); el('div', 'gr-sub', '<b>各地消息</b>', nb); for (const x of M.news.split('\n').slice(0, 7)) el('p', null, x, nb); }
      // 常令
      const lt = Od.list(f), h = el('div', 'gr-sub is-od', '<b>常令</b><small class="sg-num">' + lt.length + ' / ' + Od.max(f) + '</small>', R); void h;
      for (const o of lt) {
        const k = look(o), b = el('div', 'gr-od' + (o.off ? ' is-off' : o.why ? ' is-stop' : ''), '<span class="gr-od-i">' + k.ic + '</span><span class="gr-od-t"><b>' + esc(k.t) + (k.n ? ' <em class="sg-num">' + k.n + '</em>' : '') + '</b>' + (o.off ? '<small>停用</small>' : o.why ? '<small class="gr-why">' + Od.WHY[o.why] + '</small>' : '<small class="gr-od-d">' + (didOf(o) || '没有要办的') + '</small>') + '</span>', R);
        const sw = el('button', 'gr-auto' + (o.off ? '' : ' is-on'), '<i></i>', b); sw.type = 'button'; sw.setAttribute('aria-label', k.t); sw.setAttribute('aria-pressed', o.off ? 'false' : 'true'); sw.addEventListener('click', () => { Od.toggle(f, o.id); sfx('ui-tab', .7); Scr.redraw(); });
        const x = el('button', 'gr-od-x', '×', b); x.type = 'button'; x.setAttribute('aria-label', '撤去这条常令'); tip(x, '撤去这条常令'); x.addEventListener('click', () => { Od.remove(f, o.id); sfx('ui-close', .6); Scr.redraw(); });
      }
      const quick = [['recruit', '各城补员', '每月把各城的兵补满', { k: 'refill', c: -1 }], ['gr.smith', '各城照星营建', '城中没有工地时，照星号动工', { k: 'build', c: -1 }], ['caravan', '商官自行上路', '闲着的商官自己挑一条好路', { k: 'trade' }]].filter(q => (q[3].k === 'trade' ? SG.Trade && !SG.Trade.auto(f) : !Od.find(f, q[3])));
      if (quick.length) { const q = el('div', 'gr-od-new', null, R); for (const x of quick) { const b = el('button', 'gr-od-add', ic(x[0], 54) + '<b>' + x[1] + '</b><i>+</i>', q); b.type = 'button'; tip(b, x[2]); b.addEventListener('click', () => { const z = Od.add(f, x[3]); if (!z.ok) { SG.UI.deny(b, z.why); return; } sfx('ui-stamp'); Scr.redraw(); }); } }
      el('p', 'gr-hint', '别的常令在费用面板里点「每月照办」。', R);
      const rs = Od.reserve(f), box = el('div', 'gr-reserve', null, R); el('div', 'gr-sub', '<b>留底</b><small>常令不动用</small>', box);
      const top = Math.max(1000, Math.ceil(Gr.chest(f) * .6 / 50) * 50), row = (id, o) => { const w = el('div', 'gr-rs', ic(id, 34), box); return SG.UI.slider(w, o); };
      row('gold', { min: 0, max: top, step: 50, value: Math.min(top, rs.gold), format: v => n0(v), label: '金', onInput: v => Od.setReserve(f, v) }); row('food', { min: 0, max: 24, step: 1, value: rs.food, format: v => v + ' 个月', label: '粮', onInput: v => Od.setReserve(f, undefined, v) });
      const F = Gr.fac(f), a = el('button', 'gr-auto' + (F.rs && F.rs.all ? ' is-on' : ''), '<i></i><span>每月都打开月报</span>', box); a.type = 'button'; a.setAttribute('aria-pressed', F.rs && F.rs.all ? 'true' : 'false'); a.addEventListener('click', () => { const s = F.rs || (F.rs = {}); if (s.all) delete s.all; else s.all = 1; sfx('ui-tab', .7); Scr.redraw(); });
    },
  });

  // ---------------------------------------------------------------- 月初 --
  M.on = () => Gr.on() && me() >= 0;
  M.start = async function (news, text) {
    M.news = text || ''; if (SG.SeaUI) await SG.SeaUI.raids(); const d = Od.digest(), F = Gr.fac(me()), r = d.rp;
    if (d.fresh || (F.rs && F.rs.all)) { await Scr.open('month'); return; }
    Od.sawAll(d); SG.UI.toast('<b>' + (d.need.length ? '无事惊扰' : '平静的一月') + '</b>' + (r.gold ? ' ' + chip('gold', (r.gold > 0 ? '+' : '−') + n0(Math.abs(r.gold))) : '') + (news.length ? ' <small>各地消息 ' + news.length + '</small>' : ''), { seal: '月' });
  };
  // 案头：要来攻城的、大热的
  if (SG.Shell && SG.Shell.agendaSources) SG.Shell.agendaSources.push(g => {
    if (!M.on()) return null; const out = [];
    for (const t of Gr.threats()) out.push({ id: 'war' + t.f + t.c.id, pri: 0, cls: 'warn', icon: 'attack', title: `${g.factions[t.f].name}将攻${t.c.name}`, line: `${t.months} 个月 · ${n0(t.men)}`, go: '备战', open: () => Scr.open('muster', { city: t.c.id }) });
    const s = (Gr.fac(g.player).od || []).filter(o => o.why && !o.off); if (s.length) out.push({ id: 'od' + s.map(o => o.id + o.why).join(), pri: 6, cls: 'warn', icon: 'mission', title: `${s.length} 条常令停下了`, line: Od.WHY[s[0].why], go: '查看', open: () => Scr.open('month') });
    return out;
  });
  SG.GrowthMonth = M;
})();
