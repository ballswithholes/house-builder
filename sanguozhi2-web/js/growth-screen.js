'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世窗口（SG.GrowthScreen）：左下「治世」圆牌或快捷键 Y 打开，城池面板也能直达
     open(tab, { city, gen, build })    tab：city 治城 · posts 官职 · muster 整军 · store 仓库（后文各步再登记：SG.GrowthScreen.tabs.push）
   页签一页一个对象：{ id, icon, label, cities（要不要城条）, draw(page, S) , badge(S), key(k, S) }
   画面只读规则、只调用规则（SG.Growth / SG.Cost / SG.Arms），自己不改数字。
   ========================================================================== */
(function () {
  const SG = window.SG, U = SG && SG.GrowthUI;
  if (!U || !SG.Growth || !SG.Growth.assign) return;
  const D = SG.GrowthData, Gr = SG.Growth, Cost = SG.Cost, G = () => SG.G;
  const { el, ic, matIc, chip, delta, pips, stars, face, stat, n0, nx, esc, sfx, costPanel, costLine } = U;
  const S = { win: null, tab: 'city', city: -1, gen: -1, build: null, call: null, job: 'gov', jobCity: -1, mat: null, all: true, view: null };
  const Screen = { tabs: [], S };
  const mine = () => G().citiesOf(G().player);
  const cityNow = () => { const c = G().cities[S.city]; return c && c.owner === G().player ? c : null; };
  const btn = (p, id, label, fn, o) => SG.UI.button(p, (id ? ic(id, 24) : '') + '<span>' + label + '</span>', fn, Object.assign({ kind: 'paper', small: true }, o || {}));
  const tip = (e, h) => SG.UI.tip(e, h);
  const callName = k => D.CALLING[k].name, bName = b => D.BUILDING[b].name;
  const redraw = () => { if (S.win && !S.win.closed) draw(); };
  Screen.redraw = redraw;

  // ================================================================ 窗口 --
  Screen.open = function (tab, o) {
    o = o || {}; if (!Gr.on()) { SG.UI.toast('本局没有开启治世。'); return Promise.resolve(); }
    if (tab) S.tab = tab; if (o.gen !== undefined) { S.gen = o.gen; const x = G().generals[o.gen]; if (x && o.city === undefined) o.city = x.city; }
    if (o.city !== undefined) S.city = o.city; if (!cityNow()) { const sel = SG.Shell && SG.Shell._city >= 0 ? G().cities[SG.Shell._city] : null, r = G().ruler(G().player); S.city = sel && sel.owner === G().player ? sel.id : r ? r.city : (mine()[0] || {}).id; }
    if (o.realm !== undefined) S.realm = o.realm; for (const k of ['road', 'test', 'boon', 'join']) if (o[k]) S[k] = o[k]; if (o.build) S.build = o.build; if (o.job) S.job = o.job; if (o.mat) S.mat = o.mat; if (o.from !== undefined) { S.from = o.from; S.tr = null; S.rum = 0; } if (o.hv !== undefined) { S.hv = o.hv; S.lr = null; } if (o.lr !== undefined) { S.lr = o.lr; S.hv = null; } if (o.rum !== undefined) { S.rum = o.rum; S.tr = null; }
    if (S.win && !S.win.closed) { S.win.tabs.set(S.tab, true); draw(); return S.done; }
    if (!mine().length) return Promise.resolve();
    let end; S.done = new Promise(r => { end = r; });
    S.win = SG.UI.window('growth', { title: '治世', className: 'sg-gr', width: '77.5rem', height: '47.5rem', tabs: Screen.tabs.map(t => ({ id: t.id, icon: t.icon, label: t.label })), tabValue: S.tab, onTab: id => { S.tab = id; draw(); }, onClose: () => { S.win = null; end(); } });
    S.win.onKey = (k, e) => { const t = Screen.tabs.find(x => x.id === S.tab); if (t && t.key && t.key(k, S, e)) return true; if (k === 'PageDown' || k === 'PageUp') { const l = mine(), i = l.indexOf(cityNow()); S.city = l[(i + (k === 'PageDown' ? 1 : -1) + l.length) % l.length].id; S.build = S.call = null; draw(); return true; } return false; };
    draw(); return S.done;
  };
  Screen.close = () => { if (S.win) S.win.close(); };
  // 树大招风：富过四邻又守备空虚，就有眼睛盯着（安稳时不显示）
  function envy(f) { const Rd = SG.Roads, v = Rd && Rd.on() ? Rd.envy(f) : null; if (!v || v.p < .03) return ''; const hot = v.p >= .06; return '<span class="gr-chip gr-envy' + (hot ? ' is-bad' : '') + '"' + SG.UI.tipAttr('<b>' + (hot ? '很多人盯着你的钱' : '有人留意你的富庶') + '</b><br>每月 ' + Math.round(v.p * 100) + '% 会遭盗匪夜劫。多驻兵、修城墙，盯的人就少。') + '>' + ic('eye', hot ? 30 : 26) + '</span>'; }
  function head() {
    const g = G(), f = g.player, F = Gr.fac(f), inc = Gr.income(f), idle = Gr.idle(f).length;
    S.win.setInfo(chip('gold', n0(F.gold) + (inc ? ' <small class="' + (inc >= 0 ? 'up' : 'down') + '">' + (inc > 0 ? '+' : '') + n0(inc) + '</small>' : ''), { tip: '国库 · 每月净收入' }) + envy(f) + chip('food', Math.min(99, Math.round(Gr.foodMonths(f))), { u: '个月', tip: '存粮够吃多久' }) + chip('gr.know', F.know || 0, { tip: '学问' }) + chip('gr.cult', F.cult || 0, { tip: '文化' }) + (F.tre ? chip('gr.treasure', F.tre, { tip: '宝材' }) : '') + chip('generals', idle, { tip: '空闲的武将', cls: idle ? 'is-hot' : '' }));
    for (const t of Screen.tabs) if (t.badge) S.win.tabs.setBadge(t.id, t.badge(S));
  }
  function draw() {
    const t = Screen.tabs.find(x => x.id === S.tab) || Screen.tabs[0], page = S.win.page, keep = {}; for (const e of page.querySelectorAll('[data-keep]')) keep[e.dataset.keep] = [e.scrollTop, e.scrollLeft];
    head(); page.textContent = ''; page.className = 'sg-page has-tabs gr-page is-' + t.id; if (t.cities && mine().length > 1) cityBar(page);
    if (S.realm && (t.id !== 'city' || mine().length < 4)) S.realm = 0;
    try { if (S.realm) realm(el('div', 'gr-realm', null, page)); else t.draw(el('div', 'gr-body', null, page), S); } catch (e) { console.error(e); el('div', 'gr-empty', '这一页读不出来。', page); }
    for (const e of page.querySelectorAll('[data-keep]')) if (keep[e.dataset.keep]) { e.scrollTop = keep[e.dataset.keep][0]; e.scrollLeft = keep[e.dataset.keep][1]; }
  }
  function cityBar(page) {
    const bar = el('div', 'gr-cities', null, page); bar.dataset.keep = 'cities'; bar.setAttribute('role', 'tablist');
    if (S.tab === 'city' && mine().length > 3) { const a = el('button', 'gr-city is-all' + (S.realm ? ' is-on' : ''), ic('city', 28) + '<b>全境</b>', bar); a.type = 'button'; a.setAttribute('aria-pressed', S.realm ? 'true' : 'false'); a.addEventListener('click', () => { S.realm = S.realm ? 0 : 1; sfx('ui-tab', .7); draw(); }); }
    for (const c of mine()) {
      const free = c.gr.site || !SG.GrowthAI ? 0 : SG.GrowthAI.star(c) ? 1 : 0, b = el('button', 'gr-city' + (c.id === S.city && !S.realm ? ' is-on' : ''), (c.gr.call ? ic('gr.' + c.gr.call, 30) : ic('city', 28)) + '<b>' + esc(c.name) + '</b>' + (c.gr.site ? '<i class="gr-dot is-work"></i>' : free ? '<i class="gr-dot"></i>' : ''), bar);
      b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', c.id === S.city ? 'true' : 'false'); b.addEventListener('click', () => { S.city = c.id; S.realm = 0; S.build = S.call = null; S.gen = -1; sfx('ui-tab', .7); draw(); });
      if (c.id === S.city) requestAnimationFrame(() => { if (b.isConnected && (b.offsetLeft < bar.scrollLeft || b.offsetLeft + b.offsetWidth > bar.scrollLeft + bar.clientWidth)) bar.scrollLeft = b.offsetLeft - bar.clientWidth / 2; });
    }
  }
  // 全境一览（第四座城起）：一城一张画，只挂一件最要紧的事
  function worry(c, T) {
    const t = T.find(x => x.c === c); if (t) return ['attack', `${G().factions[t.f].name}将攻${c.name}`, 1];
    if (c.governor < 0) return ['gr.gov', '没有太守']; if (c.order < 55) return ['loyalty', '民心不稳'];
    if (!c.gr.call) return ['gr.star', '尚未定位']; if (!c.gr.site && SG.GrowthAI && SG.GrowthAI.star(c)) return ['gr.eng', '可以动工']; return null;
  }
  function realm(box) {
    box.dataset.keep = 'realm'; const g = G(), T = Gr.threats ? Gr.threats() : [], l = mine().map(c => ({ c, w: worry(c, T) })).sort((a, b) => (b.w ? b.w[2] ? 2 : 1 : 0) - (a.w ? a.w[2] ? 2 : 1 : 0));
    l.forEach(({ c, w }, i) => {
      const s = c.gr.site, gov = c.governor >= 0 ? g.generals[c.governor] : null, b = el('button', 'gr-rc' + (w && w[2] ? ' is-hot' : ''), '<span class="gr-rc-p"><canvas width="220" height="220"></canvas>' + (c.gr.call ? '<i class="gr-rc-c">' + ic('gr.' + c.gr.call, 46) + '</i>' : '') + (w ? '<i class="gr-rc-w">' + ic(w[0], 40) + '</i>' : '') + (gov ? '<i class="gr-rc-g">' + face(gov, 46, { round: true }) + '</i>' : '') + '</span><b>' + esc(c.name) + '</b><small>' + (w ? w[1] : c.gr.call ? callName(c.gr.call) : '') + '</small><span class="gr-rc-s">' + (s ? ic('gr.' + s.b, 28) + '<u><i style="width:' + Math.round(100 * Math.max(.04, 1 - s.left / Math.max(1, s.all))) + '%"></i></u><em class="sg-num">' + Gr.siteMonths(c, s.left) + '</em>' : ic('generals', 26) + '<em class="sg-num">' + n0(g.troopsIn(c)) + '</em>') + '</span>', box);
      b.type = 'button'; b.style.setProperty('--i', i); cityPic(b.querySelector('canvas'), c); b.addEventListener('click', () => { S.city = c.id; S.realm = 0; S.build = s ? s.b : null; S.call = null; sfx('ui-press-paper', .7); draw(); });
    });
  }
  const cityPic = (cv, c) => { if (SG.PaintMap && SG.PaintMap.pics) SG.PaintMap.pics([c.id]).then(P => { const s = P.get(c.id); if (s && cv.isConnected) { cv.getContext('2d').drawImage(s, 0, 0, cv.width, cv.height); cv.classList.add('is-in'); } }).catch(() => {}); };

  // ================================================================ 治城 --
  const YI = { gold: 'gold', food: 'food', know: 'gr.know', cult: 'gr.cult', work: 'gr.forge', wood: 'gr.wood', ore: 'gr.ore', crates: 'gr.g.ware', def: 'shield', order: 'loyalty' };
  function flower(box, c) {
    const fl = el('div', 'gr-flower', null, box), cur = c.gr.call, sel = S.call || cur, cv = el('canvas', 'gr-fl-city', null, fl); cv.width = cv.height = 300; cityPic(cv, c);
    el('div', 'gr-fl-name', '<b>' + esc(c.name) + '</b><span>' + (cur ? callName(cur) : '尚未定位') + '</span>', fl);
    Gr.CALLS.forEach((k, i) => {
      const s = Gr.stars(c, k), can = Gr.canCall(c, k), b = el('button', 'gr-petal s' + s + (k === cur ? ' is-cur' : '') + (k === sel && k !== cur ? ' is-sel' : '') + (can.ok ? ' is-open' : ''), ic('gr.' + k, 84) + stars(s, 20) + '<em>' + callName(k) + '</em>', fl);
      b.type = 'button'; b.style.setProperty('--i', i); b.addEventListener('click', () => { S.call = k; S.build = null; sfx('ui-press-paper', .6); draw(); });
      tip(b, '<b>' + callName(k) + '</b><br>' + ic('gr.' + Gr.MAIN[k], 26) + bName(Gr.MAIN[k]) + ' ' + ic('gr.' + Gr.KIN[k], 26) + bName(Gr.KIN[k]) + '<br><span class="sg-muted">邻城为 ' + Gr.FED[k].map(x => callName(x)).join('、') + ' 时成效更高</span>');
    });
    // 邻城：谁在供应本城
    const near = c.links.map(j => G().cities[j]).filter(n => n.owner === c.owner || G().allied(n.owner, c.owner)), fed = new Set(sel ? Gr.linesOf(c, sel).map(n => n.id) : []);
    if (near.length) { const nb = el('div', 'gr-near', null, fl); for (const n of near.slice(0, 5)) { const x = el('span', 'gr-nb' + (fed.has(n.id) ? ' is-fed' : ''), (n.gr.call ? ic('gr.' + n.gr.call, 26) : ic('city', 22)) + '<b>' + esc(n.name) + '</b>', nb); tip(x, fed.has(n.id) ? '<b>供应线</b><br>所长的成效 +' + Math.round(D.N.fit.line * 100) + '%' : esc(n.name) + (n.gr.call ? ' · ' + callName(n.gr.call) : ' · 尚未定位')); } }
  }
  function callBox(box, c, k) {
    const t = Gr.tryCall(c, k), can = Gr.canCall(c, k), d = el('div', 'gr-detail', null, box);
    el('div', 'gr-d-h', ic('gr.' + k, 64) + '<div><b>' + callName(k) + '</b>' + stars(Gr.stars(c, k), 22) + '</div>', d);
    const l = []; for (const x of ['gold', 'food', 'know', 'cult', 'work', 'wood', 'ore', 'crates', 'def']) { const a = t.before[x] || 0, z = t.after[x] || 0; if (Math.abs(z - a) > .15) l.push({ icon: YI[x], from: Math.round(a * 10) / 10, to: Math.round(z * 10) / 10 }); }
    el('div', 'gr-d-g', delta(l) + (t.lines.length ? '<span class="gr-delta up">' + ic('transport', 30) + '<b>' + t.lines.map(n => esc(n.name)).join('、') + '</b></span>' : ''), d);
    const f = el('div', 'gr-d-f', null, d);
    if (c.gr.call === k) { el('span', 'gr-note', '主建筑可到 5 级，成效 ×1.5', f); btn(f, 'x', '放弃所长', async () => { const ok = await SG.UI.confirm(bName(Gr.MAIN[k]) + '降两级，十八个月内不能另选。', '放弃', '留着'); if (ok) { Gr.dropCall(c); S.call = null; draw(); } }); }
    else {
      const b = SG.UI.button(f, '定为' + callName(k), () => { Gr.setCall(c, k); sfx('ui-stamp'); S.call = null; draw(); SG.UI.toast(esc(c.name) + '定为' + callName(k) + '。', { seal: '成' }); }, { kind: 'seal' });
      if (!can.ok) { b.setEnabled(can.why); if (can.need) btn(f, 'gr.' + can.need, '先扩建' + bName(can.need), () => { S.build = can.need; S.call = null; draw(); }); }
    }
  }
  function buildBox(box, c, k) {
    const L = Gr.level(c, k), can = Gr.canBuild(c, k), d = el('div', 'gr-detail', null, box), site = c.gr.site;
    el('div', 'gr-d-h', ic('gr.' + k, 64) + '<div><b>' + bName(k) + '</b>' + pips(L, Gr.topLevel(c, k)) + '</div>' + (D.BUILDING[k].call ? '<span class="gr-d-s">' + ic('gr.' + D.BUILDING[k].call, 30) + stars(Gr.stars(c, D.BUILDING[k].call), 18) + '</span>' : ''), d);
    if (L < 5) el('div', 'gr-d-g', delta(Gr.gains(c, k, L + 1)), d);
    const f = el('div', 'gr-d-f', null, d); if (k === 'smith' && Gr.smithUI) btn(f, 'gr.forge', c.gr.mk ? '看看炉火' : '打造装备', () => Gr.smithUI(c), { className: 'gr-forge' });
    if (site && site.b === k) { el('span', 'gr-note', '施工中 · 还要 ' + Gr.siteMonths(c, site.left) + ' 个月', f); btn(f, 'x', '停工', () => { Gr.stopSite(c); draw(); }); return; }
    if (can.ok) costLine(f, Gr.buildBill(c, k), { label: '扩建', onDone: () => { sfx('develop.hammer'); draw(); } });
    else {
      el('span', 'gr-note is-lock', ic('lock', 22) + can.why, f);
      if (site && !(c.gr.next || []).includes(k) && (c.gr.next || []).length < 3 && L < Gr.topLevel(c, k)) btn(f, 'calendar', '排在后面', () => { (c.gr.next = c.gr.next || []).push(k); draw(); });
      if (!site && can.why.indexOf('余地') >= 0) btn(f, 'gr.house', '扩建民居', () => { S.build = 'house'; draw(); });
    }
    if (L > 1 && !site) btn(f, 'gr.wood', '拆一级', async () => { if (await SG.UI.confirm('拆去一级，收回四成木石，腾出一处余地。', '拆', '留着')) { Gr.raze(c, k); draw(); } }, { className: 'gr-raze' });
  }
  const FOCUS = [['', '自动', 'gr.gov'], ['land', '土地', 'develop.land'], ['industry', '产业', 'develop.industry'], ['town', '町', 'develop.town']];
  Screen.tabs.push({
    id: 'city', icon: 'city', label: '治城', cities: true,
    badge: () => mine().filter(c => !c.gr.call && Gr.CALLS.some(k => Gr.canCall(c, k).ok)).length || null,
    draw(body) {
      const c = cityNow(), left = el('div', 'gr-left', null, body), right = el('div', 'gr-right', null, body), best = SG.GrowthAI ? SG.GrowthAI.star(c) : null;
      flower(left, c);
      // 太守与用心
      const gov = Gr.governor(c), gv = el('div', 'gr-gov', null, left), gb = el('button', 'gr-gov-f', gov ? face(gov, 58) + '<span><b>' + esc(gov.name) + '</b>' + stat('pol', gov.pol) + '</span>' : '<span class="gr-hole">' + ic('gr.gov', 44) + '</span><span><b>没有太守</b><small>税收 −15%</small></span>', gv);
      gb.type = 'button'; gb.addEventListener('click', () => { S.job = 'gov'; S.jobCity = c.id; S.tab = 'posts'; S.win.tabs.set('posts', true); draw(); }); tip(gb, gov ? '<b>太守</b><br>每月 +' + nx(D.N.officer.grow[0] + Gr.civ(gov, 'pol') / D.N.officer.grow[1]) + ' · 税收 +' + Math.round(D.N.tax.govPol * Gr.civ(gov, 'pol')) + '%' : '选一位太守');
      const fo = el('div', 'gr-focus', null, gv), ff = c.gr.focus || ''; for (const [v, n, i] of FOCUS) { const val = v ? c[v] : null, b = el('button', 'gr-fo' + (v === ff ? ' is-on' : ''), ic(i, 34) + (val === null ? '<b>' + n + '</b>' : '<b class="sg-num" style="color:' + U.q100(val / 9.99) + '">' + Math.round(val / 9.99) + '</b>'), fo); b.type = 'button'; b.setAttribute('aria-pressed', v === ff ? 'true' : 'false'); b.addEventListener('click', () => { if (v) c.gr.focus = v; else delete c.gr.focus; sfx('ui-tab', .7); draw(); }); tip(b, v ? '<b>' + n + ' ' + val + ' / 999</b><br>太守专心办这一项' : '<b>自动</b><br>太守办最有用的一项'); }
      // 亲自督办：一位空闲的武将办一次差事
      const who = G().officersIn(c).filter(x => !x.moved && Gr.job(x) === 'gen').sort((a, b) => b.pol - a.pol)[0], K = SG.DevKind, best0 = ['land', 'industry', 'town'].sort((a, b) => c[a] - c[b])[0], key = ff || best0;
      if (who && c[key] < SG.Balance.StatMax) { const b = SG.UI.button(gv, face(who, 34) + '<span>督办' + { land: '土地', industry: '产业', town: '町' }[key] + '</span><b class="sg-num">−' + SG.Balance.DevelopCost + '</b>' + ic('gold', 20), () => { const m = SG.Commands.develop(c, who, { land: K.Land, industry: K.Industry, town: K.Town }[key]); sfx('coin'); SG.UI.toast(m, { face: who, seal: '成' }); draw(); }, { kind: 'paper', small: true }); b.classList.add('gr-push'); if (SG.goldOf(c.owner) < SG.Balance.DevelopCost) b.setEnabled('金不足。'); }
      // 九座建筑
      const room = Gr.room(c), rh = el('div', 'gr-room', ic('gr.house', 28) + '<span class="gr-room-d">' + Array.from({ length: room.all }, (_, i) => '<i class="' + (i < room.used ? 'on' : '') + '"></i>').join('') + '</span><b class="sg-num">' + room.used + '<small>/' + room.all + '</small></b>', right); tip(rh, '<b>城中余地</b><br>每升一级占一处；扩建民居可多两处');
      const grid = el('div', 'gr-builds', null, right);
      for (const k of Gr.BUILDS) {
        const L = Gr.level(c, k), none = k === 'port' && !L, site = c.gr.site && c.gr.site.b === k ? c.gr.site : null, can = Gr.canBuild(c, k), main = c.gr.call && Gr.MAIN[c.gr.call] === k, nxt = (c.gr.next || []).indexOf(k);
        const b = el('button', 'gr-b' + (S.build === k ? ' is-on' : '') + (none ? ' is-none' : '') + (main ? ' is-main' : '') + (site ? ' is-site' : '') + (!can.ok && !site ? ' is-lock' : ''), '<span class="gr-b-i">' + ic('gr.' + k, 72) + (site ? '<svg class="gr-ring" viewBox="0 0 80 80"><circle cx="40" cy="40" r="36" pathLength="100" stroke-dasharray="' + Math.round((1 - site.left / site.all) * 100) + ' 100"/></svg><em>' + Gr.siteMonths(c, site.left) + '</em>' : '') + (k === best && !site ? '<i class="gr-best">' + ic('gr.star', 26) + '</i>' : '') + '</span><b>' + bName(k) + '</b>' + (none ? '<small>没有水路</small>' : pips(L, Gr.topLevel(c, k))) + (nxt >= 0 ? '<i class="gr-next">' + (nxt + 1) + '</i>' : ''), grid);
        b.type = 'button'; b.disabled = none; b.addEventListener('click', () => { S.build = k; S.call = null; sfx('ui-press-wood', .6); draw(); });
        tip(b, '<b>' + bName(k) + '</b> <span class="sg-muted">' + L + ' 级</span><br>' + D.BUILDING[k].gives + (k === best ? '<br><span class="sg-muted">眼下最划算</span>' : ''));
      }
      const pick = S.call ? null : S.build || (c.gr.site ? c.gr.site.b : best) || 'market';
      if (S.call) callBox(right, c, S.call); else buildBox(right, c, pick);
    },
  });

  // ================================================================ 官职 --
  const JOBI = { gov: 'gr.gov', eng: 'gr.eng', mer: 'gr.mer', sch: 'gr.sch', env: 'gr.env', sea: 'gr.sea', dri: 'gr.dri', gen: 'gr.gen' };
  const JOBN = { gov: '太守', eng: '工官', mer: '商官', sch: '学士', env: '使者', sea: '访贤', dri: '教头', gen: '将军' };
  const JOBK = { gov: ['pol'], eng: ['pol'], mer: ['intel', 'pol'], sch: ['intel'], env: ['pol'], sea: ['intel'], dri: ['war'], gen: ['war'] };
  const JOBT = { gov: '税收与地力', eng: '城中的营建', mer: '带一支商队', sch: '学问与文化', env: '与别国往来', sea: '寻访人才宝材', dri: '操练守军，剿近旁的匪寨，主持十月的大阅', gen: '带满兵马，也可办差事' };
  const yieldOf = (x, j) => { const c = Gr.civ(x, 'pol'), i = Gr.civ(x, 'intel'), O = D.N.officer; return j === 'dri' ? ['training', Gr.drillGain(x)] : j === 'gov' ? ['develop', O.grow[0] + c / O.grow[1]] : j === 'eng' ? ['gr.work', D.N.build.workRate[0] + c / D.N.build.workRate[1]] : j === 'sch' ? ['gr.know', i / O.know] : j === 'env' ? ['loyalty', O.envoy[0] + c / O.envoy[1]] : j === 'sea' ? ['gr.sea', Math.round((O.search[1] + i / O.search[2]) * 100) + '%'] : j === 'mer' ? ['gold', Math.round((i + c - 120) / 6) + '%'] : ['troops', SG.Balance.GeneralTroopBase + x.war * SG.Balance.GeneralTroopPerWar]; };
  Screen.JOBN = JOBN; Screen.JOBI = JOBI; Screen.jobYield = yieldOf;
  function seat(box, x, o) {   // 一个位子：有人 = 头像与所出，没人 = 空框
    const b = el('button', 'gr-seat' + (o.on ? ' is-on' : '') + (x ? x.moved ? ' is-moved' : '' : ' is-empty'), (x ? face(x, 62) : '<span class="gr-hole">' + ic(JOBI[o.job], 46) + '</span>') + '<b>' + (o.name || (x ? esc(x.name) : '空缺')) + '</b>' + (x ? (() => { const y = yieldOf(x, o.job); return '<small>' + ic(y[0], 18) + (typeof y[1] === 'number' ? (o.job === 'gen' ? '' : '+') + nx(y[1]) : y[1]) + '</small>'; })() : ''), box);
    b.type = 'button'; b.addEventListener('click', o.go); return b;
  }
  Screen.tabs.push({
    id: 'posts', icon: 'gr.gov', label: '官职',
    badge: () => Gr.idle(G().player).length || null,
    draw(body) {
      const g = G(), f = g.player, all = g.generalsOf(f).filter(x => !x.dead), left = el('div', 'gr-left is-wide', null, body), right = el('div', 'gr-right is-pick', null, body); left.dataset.keep = 'posts';
      const top = el('div', 'gr-acts', null, left);
      btn(top, 'gr.star', '替我安排', () => { const n = Gr.assign(f, {}); sfx('ui-stamp'); SG.UI.toast(n ? n + ' 位武将换了职务。' : '眼下的安排已经很好。', { seal: '成' }); draw(); }, { kind: 'plaque', small: false });
      btn(top, 'generals', '只安排空闲的', () => { const n = Gr.assign(f, { keep: true }); SG.UI.toast(n ? n + ' 位武将有了职务。' : '没有可安排的空缺。', { seal: '成' }); draw(); });
      const gs = el('div', 'gr-seats is-gov', null, left);
      for (const c of mine()) seat(gs, Gr.governor(c), { job: 'gov', name: esc(c.name), on: S.job === 'gov' && S.jobCity === c.id, go: () => { S.job = 'gov'; S.jobCity = c.id; draw(); } });
      for (const j of ['eng', 'mer', 'sch', 'env', 'sea', 'dri', 'gen']) {
        const l = all.filter(x => Gr.job(x) === j), m = Gr.seats(f, j), row = el('div', 'gr-job' + (S.job === j ? ' is-on' : ''), null, left);
        const h = el('button', 'gr-job-h', ic(JOBI[j], 54) + '<b>' + JOBN[j] + '</b><small>' + l.length + (m < 99 ? ' / ' + m : '') + '</small>', row); h.type = 'button'; h.addEventListener('click', () => { S.job = j; S.jobCity = -1; draw(); }); tip(h, '<b>' + JOBN[j] + '</b><br>' + JOBT[j]);
        const ss = el('div', 'gr-seats', null, row);
        for (const x of l) seat(ss, x, { job: j, go: () => { S.job = j; S.jobCity = -1; if (j !== 'gen') { Gr.setJob(x, 'gen'); sfx('ui-press-paper', .7); } draw(); } });
        if (j !== 'gen' && l.length < m) seat(ss, null, { job: j, on: false, name: '添一位', go: () => { S.job = j; S.jobCity = -1; draw(); } });
      }
      // 右：谁最合适
      const j = S.job, jc = j === 'gov' ? g.cities[S.jobCity] && g.cities[S.jobCity].owner === f ? g.cities[S.jobCity] : mine()[0] : null, K = JOBK[j];
      el('div', 'gr-pick-h', ic(JOBI[j], 52) + '<div><b>' + (jc ? esc(jc.name) + ' · ' : '') + JOBN[j] + '</b><small>' + JOBT[j] + '</small></div>', right);
      const list = el('div', 'gr-pick', null, right), score = x => K.reduce((s, k) => s + Gr.civ(x, k), 0); list.dataset.keep = 'pick';
      for (const x of all.filter(y => (!jc || y.city === jc.id) && (j === 'gov' ? Gr.governor(jc) !== y : Gr.job(y) !== j)).sort((a, b) => score(b) - score(a)).slice(0, 40)) {
        const y = yieldOf(x, j), now = Gr.job(x), away = !(!x.away || x.away.until <= g.monthIndex), b = el('button', 'gr-cand' + (away ? ' is-off' : ''), face(x, 50) + '<span class="gr-cand-n"><b>' + esc(x.name) + '</b><small>' + ic(JOBI[now], 20) + (now === 'gen' ? (x.moved ? '已行动' : '空闲') : JOBN[now]) + '</small></span>' + K.map(k => stat(k, Gr.civ(x, k))).join('') + '<span class="gr-cand-y">' + ic(y[0], 24) + '<b class="sg-num">' + (typeof y[1] === 'number' ? '+' + nx(y[1]) : y[1]) + '</b></span>', list);
        b.type = 'button'; b.addEventListener('click', () => { if (j === 'gov') { const o = Gr.governor(jc); if (o) Gr.setJob(o, 'gen'); } const r = Gr.setJob(x, j); if (!r.ok) { SG.UI.deny(b, r.why); return; } sfx('ui-stamp', .8); draw(); });
      }
      if (!list.childElementCount) el('div', 'gr-empty', jc ? '城中没有别的武将。' : '没有别的人选。', list);
    },
  });

  // ================================================================ 整军 --
  const doors = c => ({ smith: () => { S.tab = 'city'; S.build = 'smith'; S.call = null; S.win.tabs.set('city', true); draw(); } });
  Screen.tabs.push({
    id: 'muster', icon: 'recruit', label: '整军', cities: true,
    draw(body) {
      const g = G(), c = cityNow(), left = el('div', 'gr-left', null, body), right = el('div', 'gr-right', null, body), offs = g.officersIn(c).slice().sort((a, b) => b.war - a.war), A = SG.Arms;
      let x = offs.find(o => o.id === S.gen) || null; if (!x) S.gen = -1;
      const list = el('div', 'gr-men', null, left); list.dataset.keep = 'men';
      const men = g.troopsIn(c), room = offs.reduce((s, o) => s + SG.maxTroops(o), 0);
      const all = el('button', 'gr-man is-all' + (!x ? ' is-on' : ''), ic('recruit', 58) + '<span class="gr-man-n"><b>全城</b><span class="gr-tbar"><i style="width:' + Math.min(100, men / Math.max(1, room) * 100).toFixed(0) + '%"></i></span><small class="sg-num">' + n0(men) + ' / ' + n0(room) + '</small></span>', list); all.type = 'button'; all.addEventListener('click', () => { S.gen = -1; S.arm = null; draw(); });
      for (const o of offs) { const mx = SG.maxTroops(o), arm = A && A.of(o), b = el('button', 'gr-man' + (x === o ? ' is-on' : ''), face(o, 54) + '<span class="gr-man-n"><b>' + esc(o.name) + '</b><span class="gr-tbar"><i style="width:' + Math.min(100, o.troops / Math.max(1, mx) * 100).toFixed(0) + '%"></i></span><small class="sg-num">' + n0(o.troops) + ' / ' + n0(mx) + '</small></span>' + (A ? A.chip(o, { small: true }) : '') + (o.eq ? '<i class="gr-eq">' + ic('gr.armour', 22) + Math.round(o.eq * 100) + '%</i>' : ''), list); b.type = 'button'; b.addEventListener('click', () => { S.gen = o.id; S.arm = null; draw(); }); void arm; }
      if (!offs.length) { el('div', 'gr-empty', '城中没有武将。', right); return; }
      const done = (msg) => { SG.UI.toast(msg, { seal: '成', face: x || offs[0] }); draw(); };
      if (!x) {
        el('div', 'gr-pick-h', ic('recruit', 56) + '<div><b>全城征兵</b><small>先补武力高的；空缺的兵器从库中取</small></div>', right);
        const b = Cost.refill(c, {}); if (b.max <= 0) el('div', 'gr-empty', '全军已满员。', right); else costPanel(el('div', null, null, right), b, { label: '征兵', doors: doors(c), onDone: r => done('征得新兵 ' + n0(r.troops) + ' 人。') });
        const dr = offs.filter(o => o.troops > 0 && o.training < 100); if (dr.length) { const t = Math.round(offs.reduce((s, o) => s + o.training * o.troops, 0) / Math.max(1, men)), row = el('div', 'gr-drill', ic('train', 48) + '<span><b>全城操练</b><small>训练 ' + t + '</small></span>' + chip('gold', SG.goldOf(g.player), { need: SG.Commands.COSTS.drill }) + chip('food', SG.foodOf(g.player), { need: SG.Commands.COSTS.drillFood }), right), lead = offs.find(o => !o.moved); const bt = SG.UI.button(row, '操练', () => { const r = SG.Commands.trainCity(c); sfx('march', .5); done(r.text); }, { kind: 'seal' }); if (!lead) bt.setEnabled('城中没有空闲的武将可主持。'); }
        if (SG.Diplo) { const H = SG.Diplo.hirePlan(c), row = el('div', 'gr-drill', ic('gr.camp', 48) + '<span><b>雇兵</b><small>六个月后散去</small></span>' + chip('troops', '+' + n0(H.n)) + chip('gold', H.gold), right), bt = SG.UI.button(row, '雇来', () => { SG.Diplo.hireCity(c); sfx('march', .5); done('雇得 ' + n0(H.n) + ' 人。'); }, { kind: 'paper' }); if (H.n < 100) bt.setEnabled('雇不到人'); }
        return;
      }
      // 一位武将：兵种一排，当前的 = 征兵，别的 = 改编
      const cur = A.of(x), arms = [cur].concat(A.available(x, c).filter(i => i !== cur)), rest = Object.keys(A.DEFS).filter(i => arms.indexOf(i) < 0 && D.UNIT[i]), arm = S.arm && arms.indexOf(S.arm) >= 0 ? S.arm : cur;
      const row = el('div', 'gr-arms', null, right);
      for (const id of arms.concat(rest)) { const no = rest.indexOf(id) >= 0, u = D.UNIT[id] || D.UNIT.inf, b = el('button', 'gr-arm' + (id === arm ? ' is-on' : '') + (no ? ' is-no' : ''), '<span class="gr-arm-i">' + Object.keys(u.needs).map(m => matIc(m, 30)).join('') + '</span><b>' + A.DEFS[id].name + '</b>' + (id === cur ? '<i class="gr-now">今</i>' : ''), row); b.type = 'button'; if (no) b.setAttribute('aria-disabled', 'true'); b.addEventListener('click', () => { if (no) { SG.UI.deny(b, '此地招不到' + A.DEFS[id].name); return; } S.arm = id; draw(); }); tip(b, '<b>' + A.DEFS[id].name + '</b><br>' + A.DEFS[id].desc); }
      const box = el('div', null, null, right);
      if (arm === cur) {
        const b = Cost.recruit(c, x); if (b.max <= 0) el('div', 'gr-empty', x.troops >= SG.maxTroops(x) ? '已满员。' : '人口不足。', box); else costPanel(box, b, { label: '征兵', doors: doors(c), onDone: () => done(esc(x.name) + '征得新兵。') });
        const e = Cost.elite(c, x); if (x.troops >= 100 && e.max > 0) { el('div', 'gr-sub', '<b>精装</b>', right); costPanel(el('div', null, null, right), e, { label: '配发', doors: doors(c), onDone: () => done(esc(x.name) + '所部换了精装。') }); }
      } else costPanel(box, Cost.convert(c, x, arm), { label: '改编', doors: doors(c), onDone: () => done(esc(x.name) + '所部改为' + A.DEFS[arm].name + '。') });
    },
  });

  // ================================================================ 仓库 --
  const FAR = { from: 0 };
  Screen.tabs.push({
    id: 'store', icon: 'gr.house', label: '仓库', cities: true,
    draw(body) {
      const g = G(), c = cityNow(), cs = mine(), left = el('div', 'gr-left is-wide', null, body), right = el('div', 'gr-right', null, body), out = Gr.matOut(c), room = Gr.storeRoom(c);
      const grid = el('div', 'gr-shelf', null, left); if (!S.mat) S.mat = 'wood';
      for (const m of Gr.MAT) {
        const n = Cost.stock(c, m), all = cs.reduce((s, x) => s + Cost.stock(x, m), 0), mk = out[m] || 0; if (!all && !mk && !D.RECIPE[m] && m !== 'wood' && m !== 'ore') continue;
        const b = el('button', 'gr-jar' + (S.mat === m ? ' is-on' : '') + (all ? '' : ' is-0'), '<span class="gr-jar-i" style="--f:' + Math.min(1, n / room).toFixed(2) + '">' + matIc(m, 78) + '</span><b>' + Cost.name(m) + '</b><span class="sg-num">' + n0(n) + (cs.length > 1 && all > n ? '<small> · ' + n0(all) + '</small>' : '') + '</span>' + (mk ? '<em>+' + nx(mk) + '</em>' : ''), grid);
        b.type = 'button'; b.addEventListener('click', () => { S.mat = m; sfx('ui-press-paper', .6); draw(); }); tip(b, '<b>' + Cost.name(m) + '</b><br>本城 ' + n0(n) + ' / ' + room + (cs.length > 1 ? '<br>全国 ' + n0(all) : '') + (mk ? '<br>每月 +' + nx(mk) : ''));
      }
      const m = S.mat, r = D.RECIPE[m], n = Cost.stock(c, m);
      el('div', 'gr-pick-h', matIc(m, 72) + '<div><b>' + Cost.name(m) + '</b><small class="sg-num">' + n0(n) + ' / ' + room + (out[m] ? ' · 每月 +' + nx(out[m]) : '') + '</small></div>', right);
      const uses = Object.keys(D.RECIPE).filter(x => D.RECIPE[x].from[m]), arms = Object.keys(D.UNIT).filter(u => D.UNIT[u].needs[m]);
      const us = el('div', 'gr-uses', null, right); for (const x of uses) { const b = el('button', 'gr-use', matIc(x, 40) + '<b>' + Cost.name(x) + '</b>', us); b.type = 'button'; b.addEventListener('click', () => { S.mat = x; draw(); }); } for (const u of arms) if (SG.Arms && SG.Arms.DEFS[u]) el('span', 'gr-use is-arm', ic('troops', 30) + '<b>' + SG.Arms.DEFS[u].name + '</b>', us);
      if (r) { el('div', 'gr-sub', '<b>打造</b><small>' + ic('gr.forge', 24) + nx(Cost.workFree(c)) + ' / ' + nx(Cost.workOf(c)) + ' 工</small>', right); costPanel(el('div', null, null, right), Cost.craft(c, m), { label: '打造', doors: doors(c), onDone: (q) => { SG.UI.toast('打成' + Cost.name(m) + ' ' + n0(q) + '。', { seal: '成' }); draw(); } }); }
      const f = el('div', 'gr-d-f', null, right), buy = k => btn(f, 'gold', '买入 ' + k + ' <b class="sg-num">−' + n0(Math.ceil(k * Cost.price(m))) + '</b>', () => { const q = Cost.buyNow(c, m, k); if (!q.ok) SG.UI.toast(q.why, { kind: 'deny', seal: '锁' }); else { sfx('ui-coins'); draw(); } });
      buy(10); buy(50); if (n >= 10) btn(f, 'trade.sell', '卖 ' + Math.min(50, Math.floor(n)) + ' <b class="sg-num">+' + n0(Math.floor(Math.min(50, Math.floor(n)) * Cost.sellPrice(m))) + '</b>', () => { const q = Cost.sellNow(c, m, 50); if (q.ok) { sfx('ui-coins'); draw(); } });
      const far = Cost.linked(c).map(o => ({ o, n: Math.floor(Cost.stock(o.c, m)) })).filter(x => x.n >= 10).sort((a, b) => b.n - a.n).slice(0, 4);
      if (far.length) { el('div', 'gr-sub', '<b>从别城调来</b>', right); const fr = el('div', 'gr-d-f', null, right); for (const x of far) { const k = Math.min(x.n, 100), cost = Cost.sendGold(x.o.c, c, m, k); btn(fr, 'transport', esc(x.o.c.name) + ' <b class="sg-num">' + n0(x.n) + '</b> <small>−' + cost + '</small>', () => { const q = Cost.sendNow(x.o.c, c, m, k); if (!q.ok) SG.UI.toast(q.why, { kind: 'deny', seal: '锁' }); else { sfx('march', .4); draw(); } }); } }
      const H = Gr.fac(g.player).hoard || [], T = SG.Trade; if (T && H.length) { const r2 = T.room(g.player); el('div', 'gr-sub', '<b>外邦货</b><small class="sg-num">' + ic('gr.house', 24) + r2.used + ' / ' + r2.all + '</small>', left); const sh = el('div', 'gr-shelf', null, left); for (const h of H) { const o = g.cities[h.o], t = T.good(o), v = T.hoardPrice(h), b = el('button', 'gr-jar', '<span class="gr-jar-i">' + ic(U.KI[t.k], 72) + '</span><b>' + esc(t.name) + '</b><span class="sg-num">' + nx(h.q) + '</span><em>' + ic('gold', 18) + '+' + n0(v.gold) + '</em>', sh); b.type = 'button'; tip(b, '<b>' + esc(t.name) + '</b><br>' + esc(o.name) + '<br>在' + esc(v.city.name) + '卖出'); b.addEventListener('click', () => SG.UI.confirm('在' + v.city.name + '卖出 ' + t.name + '，得 ' + n0(v.gold) + ' 金？', '卖出', '留着').then(y => { if (y) { T.sellHoard(h.o); sfx('ui-coins'); draw(); } })); } }
    },
  });

  SG.GrowthScreen = Screen;
  // 改了状态的事（派人、动工……）别处发生时也重画
  if (SG.Events) for (const e of ['growth:site', 'growth:job']) SG.Events.on(e, () => { if (S.win && !S.win.closed && !S._t) S._t = requestAnimationFrame(() => { S._t = 0; redraw(); }); });
})();
