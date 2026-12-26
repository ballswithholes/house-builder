'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世 · 四方（页签 council；规则在 js/growth-diplo.js 与 js/engage.js）
     左：各国君主围着我——方位即地图上的方位，离我越近越交好；连线是盟约，头像旁的礼盒是他的所求，红心是欠我的人情
     右：选中的一国：交情 · 所求（一键送去）· 使者与礼 · 可订的约（五点成数）· 人情的用处
   ========================================================================== */
(function () {
  const SG = window.SG, U = SG && SG.GrowthUI, Dp = SG && SG.Diplo, Scr = SG && SG.GrowthScreen;
  if (!U || !Dp || !Scr) return;
  const Gr = SG.Growth, D = SG.GrowthData, G = () => SG.G, E = () => SG.Engage, { el, ic, chip, face, n0, nx, esc, sfx, KI } = U, tip = (e, h) => SG.UI.tip(e, h), me = () => G().player;
  const S = { t: -1, page: 0, kind: null, gold: 0, use: null, all: 0 };
  const ACTS = { trade: ['通商', 'caravan'], study: ['互派学士', 'gr.sch'], ally: ['同盟', 'ally'], marriage: ['联姻', 'marriage'], truce: ['停战', 'truce'], tribute: ['纳贡', 'tribute'], protect: ['求庇护', 'shield'], demand: ['索贡', 'demand'] };
  const DESC = { trade: '两国通商：卖价更好，路税全免', study: '两国每月各多 1.5 点学问，两年', ally: '互不侵犯，守城时他会遣兵来助', marriage: '三年婚盟，好感大涨，守城时遣兵来助', truce: '罢兵，互不侵犯', tribute: '每月纳金，换他不来犯', protect: '奉表称藩，每月纳金，弱于他的诸侯也不敢来攻', demand: '以兵威迫他岁岁纳贡' };
  const PK = { marriage: ['marriage', '婚盟', '#ffd66e'], ally: ['ally', '同盟', '#ffd66e'], protect: ['shield', '庇护', '#a4d8ff'], tribute: ['tribute', '岁贡', '#d9a6ff'], truce: ['truce', '停战', '#a4d8ff'], trade: ['caravan', '通商', '#7fe0a8'], study: ['gr.sch', '学士之约', '#7fe0a8'] };
  const col = r => (r >= 60 ? '#6fe3a4' : r >= 25 ? '#b9e08a' : r > -15 ? '#e9dcb4' : r > -45 ? '#ffb45e' : '#ff7a5e'), word = r => (r >= 80 ? '莫逆' : r >= 60 ? '亲厚' : r >= 25 ? '友善' : r > -15 ? '平常' : r > -45 ? '冷淡' : '敌视');
  const icon = (id, n) => ic(SG.JadeArt && SG.JadeArt.has(id) ? id : { demand: 'gold' }[id] || id, n) || ic('diplomacy', n);
  const pacts = (f, t) => { const mi = G().monthIndex, l = E().pacts(f).filter(p => p.a === t || p.b === t).map(p => [p.kind, p.until - mi, p]); const u = G().alliance ? G().alliance[f * G().factions.length + t] - mi : 0; if (u > 0 && !l.some(x => x[0] === 'marriage')) l.unshift(['ally', u]); return l; };

  // ---------------------------------------------------------------- 左：四方 --
  function ring(L) {
    const g = G(), f = me(), cap = E().capitalOf(f) || g.citiesOf(f)[0], p0 = SG.mapPos(cap), near = new Set(E().neighbors(f)), all = g.factions.filter(o => o.alive && o.id !== f && g.cityCount(o.id)).map(o => { const c = E().capitalOf(o.id) || g.citiesOf(o.id)[0], p = SG.mapPos(c), dx = p.x - p0.x, dy = p0.y - p.y; return { o, a: Math.atan2(dy, dx), d: Math.hypot(dx, dy), r: E().rel(f, o.id), n: near.has(o.id), k: pacts(f, o.id) }; });
    all.sort((a, b) => (b.n || b.k.length ? 1 : 0) - (a.n || a.k.length ? 1 : 0) || a.d - b.d); const PER = 18, pages = Math.ceil(all.length / PER); S.page = Math.min(S.page, pages - 1); if (S.t < 0 || !all.some(x => x.o.id === S.t)) S.t = all.length ? (all.find(x => Dp.known(f, x.o.id) && Dp.wish(x.o.id)) || all[0]).o.id : -1;
    const i = all.findIndex(x => x.o.id === S.t); if (S.jump && i >= 0) { S.page = Math.floor(i / PER); S.jump = 0; } const l = all.slice(S.page * PER, S.page * PER + PER), box = el('div', 'gr-co-ring', null, L);
    for (const x of l) { const q = .5 - (x.r / 100) * .34, k = .2 + .27 * Math.max(0, Math.min(1, q + .16)); x.x = .5 + Math.cos(x.a) * k * .98; x.y = .5 + Math.sin(x.a) * k; }
    for (let s = 0; s < 80; s++) { let hit = 0; const push = (x, y, m) => { const dx = (y.x - x.x) * 1.12, dy = y.y - x.y, d = Math.hypot(dx, dy) || .001; if (d >= m) return; hit = 1; const w = (m - d) / 2 / d; y.x += dx * w; y.y += dy * w; if (x.o) { x.x -= dx * w; x.y -= dy * w; } }; for (let a = 0; a < l.length; a++) { push({ x: .5, y: .5 }, l[a], .19); for (let b = a + 1; b < l.length; b++) push(l[a], l[b], .172); } for (const x of l) { x.x = Math.max(.07, Math.min(.93, x.x)); x.y = Math.max(.08, Math.min(.9, x.y)); } if (!hit) break; }
    const lines = l.map(x => { const war = E().atWar(f, x.o.id), k = x.k[0]; if (!war && !k) return ''; const c = war && !k ? '#ff6a4e' : PK[k[0]] ? PK[k[0]][2] : '#fff', mx = (x.x + .5) / 2 + (x.y - .5) * .08, my = (x.y + .5) / 2 - (x.x - .5) * .08; return '<path d="M500 500 Q' + mx * 1000 + ' ' + my * 1000 + ' ' + x.x * 1000 + ' ' + x.y * 1000 + '" stroke="' + c + '" stroke-width="' + (k && (k[0] === 'ally' || k[0] === 'marriage') ? 7 : 4) + '"' + (war && !k ? ' stroke-dasharray="4 14"' : '') + '/>'; }).join('');
    box.innerHTML = '<svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">' + lines + '</svg><span class="gr-co-me">' + face(g.ruler(f), 84, { round: true }) + '</span>';
    for (const x of l) {
      const t = x.o.id, ru = g.ruler(t), w = Dp.known(f, t) ? Dp.wish(t) : null, fv = Dp.favour(f, t), b = el('button', 'gr-co-r' + (S.t === t ? ' is-on' : '') + (E().atWar(f, t) ? ' is-war' : ''), face(ru, 62, { round: true }) + (w ? '<i class="gr-co-w">' + ic(w.k === 'goods' ? KI[w.v] : { food: 'food', doc: 'ev-staff-gourd', tre: 'gr.treasure', peace: 'gr.env' }[w.k], 26) + '</i>' : '') + (fv ? '<i class="gr-co-f">' + ic('gr.favour', 24) + (fv > 1 ? '<em class="sg-num">' + fv + '</em>' : '') + '</i>' : '') + '<b>' + esc(x.o.name) + '</b><small class="sg-num" style="color:' + col(x.r) + '">' + (x.r > 0 ? '+' : '') + x.r + '</small>', box);
      b.type = 'button'; b.style.left = (x.x * 100).toFixed(1) + '%'; b.style.top = (x.y * 100).toFixed(1) + '%'; b.setAttribute('aria-pressed', S.t === t ? 'true' : 'false');
      tip(b, '<b>' + esc(x.o.name) + '</b> ' + word(x.r) + '<br>' + g.cityCount(t) + ' 城　' + n0(E().power(t)) + ' 兵' + (x.k.length ? '<br>' + x.k.map(k => (PK[k[0]] || ['', k[0]])[1]).join(' · ') : '') + (w ? '<br>' + esc(Dp.wishText(t)) : '')); b.addEventListener('click', () => { S.t = t; S.kind = null; S.use = null; sfx('ui-tab', .8); Scr.redraw(); });
    }
    if (pages > 1) { const n = el('div', 'gr-co-pg', null, L); const go = d => { S.page = (S.page + d + pages) % pages; S.t = all[S.page * PER].o.id; sfx('ui-tab', .7); Scr.redraw(); }; SG.UI.button(n, '‹', () => go(-1), { kind: 'ghost', small: true }); el('span', 'sg-num', (S.page + 1) + ' / ' + pages, n); SG.UI.button(n, '›', () => go(1), { kind: 'ghost', small: true }); }
  }

  // ---------------------------------------------------------------- 右：一国 --
  const dots = p => '<span class="gr-dots">' + [0, 1, 2, 3, 4].map(i => '<i class="' + (p * 5 > i + .25 ? 'on' : '') + '"></i>').join('') + '</span>';
  const done = (ok, text) => { SG.UI.toast(esc(text), { seal: ok ? '成' : '否', kind: ok ? 'gold' : undefined }); sfx(ok ? 'ui-stamp' : 'ui-close'); if (SG.Shell && SG.Shell.refresh) try { SG.Shell.refresh(); } catch (e) { /* 画面未起 */ } Scr.redraw(); };
  function realm(R) {
    const g = G(), f = me(), t = S.t; if (t < 0) { el('div', 'gr-empty', '天下只剩你一家。', R); return; } const o = g.factions[t], ru = g.ruler(t), r = E().rel(f, t), my = E().power(f), his = E().power(t), k = pacts(f, t);
    el('div', 'gr-co-h', '<span class="gr-co-hf">' + face(ru, 112) + '</span><div><b>' + esc(o.name) + '</b><span class="gr-co-rel" style="color:' + col(r) + '"><em class="sg-num">' + (r > 0 ? '+' : '') + r + '</em>' + word(r) + '</span><i class="gr-co-bar"><u style="left:' + (50 + r / 2) + '%;background:' + col(r) + '"></u></i><span class="gr-co-c">' + chip('city', g.cityCount(t)) + chip('troops', n0(his), { cls: his > my * 1.3 ? 'is-bad' : '' }) + (SG.Roads && SG.Roads.league(f).includes(t) ? '<span class="gr-chip"' + SG.UI.tipAttr('同在会盟') + '>' + icon('ev-two-seals', 28) + '<b>会盟</b></span>' : '') + k.map(x => '<span class="gr-chip"' + SG.UI.tipAttr((PK[x[0]] || ['', x[0]])[1]) + '>' + icon((PK[x[0]] || ['diplomacy'])[0], 26) + '<b class="sg-num">' + x[1] + '</b><i>个月</i></span>').join('') + (E().atWar(f, t) && !k.some(x => x[0] !== 'trade') ? '<span class="gr-chip is-bad">' + ic('attack', 26) + '<b>交兵中</b></span>' : '') + '</span></div>', R);
    // 所求
    if (Dp.known(f, t)) {
      const w = Dp.wish(t); if (w) {
        const c = Dp.wishWay(f, t), b = el('div', 'gr-co-wish', '<span class="gr-co-wi">' + ic(w.k === 'goods' ? KI[w.v] : { food: 'food', doc: 'ev-staff-gourd', tre: 'gr.treasure', peace: 'gr.env' }[w.k], 74) + '</span><div><b>' + esc(Dp.wishText(t)) + '</b><small>' + (c.food ? chip('food', n0(c.food)) : c.tre ? chip('gr.treasure', 1) : w.k === 'goods' ? chip(KI[w.v], 12) : '') + chip('gold', n0(c.gold || 0)) + chip('calendar', w.l, { u: '个月' }) + '</small><span class="gr-co-get">' + chip('gr.favour', '+1') + chip('loyalty', '+15') + chip('prestige', '+6') + '</span></div>', R);
        const x = SG.UI.button(b, ic('gr.wish', 26) + '<span>' + (w.k === 'peace' ? '去说和' : '送去') + '</span>', () => { const z = Dp.grant(f, t); done(z.ok, z.ok ? `${o.name}得偿所愿，欠你一份人情。` : z.why); }, { kind: 'seal' }); if (!c.ok) { x.setEnabled(c.why); if (c.trade) { const y = SG.UI.button(b, ic('caravan', 24) + '<span>看商路</span>', () => Scr.open('trade', {}), { kind: 'paper', small: true }); void y; } }
      }
    } else el('div', 'gr-note', ic('gr.rumour', 26) + '不知他想要什么——派一位使者', R);
    // 使者与礼
    const en = Dp.envoys(f, t)[0], row = el('div', 'gr-co-en', null, R);
    if (en) {
      el('span', 'gr-co-ef', face(en, 54) + '<span><b>' + esc(en.name) + '</b><small>' + chip('loyalty', '+' + nx(Dp.gain(en, t)), { u: '月' }) + '</small></span>', row); const gl = el('div', 'gr-co-gl', null, row), now = Dp.gift(f, t);
      [['空手', 0], ['薄礼', 1], ['厚礼', 2], ['重礼', 3]].forEach(([n, v]) => { const b = el('button', 'gr-co-gb' + (now === v ? ' is-on' : ''), '<b>' + n + '</b><small>' + (v ? ic('gold', 18) + Math.round(Dp.GIFT[v] / 4) + ' 每月' : '—') + '</small>', gl); b.type = 'button'; b.setAttribute('aria-pressed', now === v ? 'true' : 'false'); tip(b, '好感每月 +' + nx(Dp.gain(en, t, v))); b.addEventListener('click', () => { Dp.setGift(f, t, v); sfx('ui-tab', .7); Scr.redraw(); }); });
    } else {
      const idle = Gr.staff(f, 'env').find(x => Dp.target(x) < 0) || g.generalsOf(f).filter(x => !x.dead && !g.isRuler(x) && !x.away && !x.moved && Gr.job(x) !== 'gov' && Gr.job(x) !== 'env' && Gr.canJob(x, 'env').ok).sort((a, b) => (Gr.job(a) === 'gen' || Gr.job(a) === 'sea' ? 0 : 1) - (Gr.job(b) === 'gen' || Gr.job(b) === 'sea' ? 0 : 1) || (b.pol - b.war * .4) - (a.pol - a.war * .4))[0], busy = Gr.staff(f, 'env').filter(x => Dp.target(x) >= 0);
      const b = SG.UI.button(row, (idle ? face(idle, 40) : ic('gr.env', 34)) + '<span>派出使者</span>', () => { const z = Gr.job(idle) === 'env' ? { ok: true } : Gr.setJob(idle, 'env', t); if (!z.ok) { SG.UI.toast(z.why); return; } Dp.aim(idle, t); sfx('ui-stamp'); Scr.redraw(); }, { kind: 'paper' }); if (!idle) b.setEnabled('没有合适的人'); else tip(b, '<b>' + esc(idle.name) + '</b><br>好感每月 +' + nx(Dp.gain(idle, t, 1)));
      for (const x of busy.slice(0, 2)) { const y = SG.UI.button(row, face(x, 40) + '<span>调来此处</span>', () => { Dp.aim(x, t); sfx('ui-stamp'); Scr.redraw(); }, { kind: 'ghost', small: true }); void y; }
    }
    // 约
    const acts = el('div', 'gr-co-acts', null, R), sp = Dp.speaker(f, t), base = { envoy: sp }; let any = null;
    for (const kd of Object.keys(ACTS)) {
      const why = Dp.why(kd, f, t, base); if ((kd === 'tribute' || kd === 'protect') && (r >= 45 || his < my * .8)) continue; if (why && !['trade', 'study', 'ally', 'marriage'].includes(kd)) continue; if (pacts(f, t).some(x => x[0] === kd)) continue; const p = why ? 0 : Dp.chance(kd, f, t, base), b = el('button', 'gr-co-a' + (why ? ' is-off' : '') + (S.kind === kd ? ' is-on' : ''), icon(ACTS[kd][1], 46) + '<b>' + ACTS[kd][0] + '</b>' + (why ? '<small>' + ic('lock', 18) + '</small>' : dots(p)), acts);
      b.type = 'button'; tip(b, '<b>' + ACTS[kd][0] + '</b><br>' + DESC[kd] + (why ? '<br><span class="gr-why">' + esc(why) + '</span>' : '')); b.addEventListener('click', () => { if (why) { SG.UI.deny(b, why); return; } S.kind = S.kind === kd ? null : kd; S.gold = 0; sfx('ui-tab', .8); Scr.redraw(); const go = document.querySelector('.gr-co-go'); if (go) go.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }); if (S.kind === kd && !why) any = kd;
    }
    // 会盟：盟友再进一步（js/growth-roads.js）
    const Rd = SG.Roads; if (Rd && Rd.on() && (k.some(x => x[0] !== 'truce' && x[0] !== 'tribute') || Rd.league(f).includes(t))) {
      const inn = Rd.league(f).includes(t), why = inn ? '' : Rd.leagueWhy(f, t), b = el('button', 'gr-co-a' + (why ? ' is-off' : '') + (inn ? ' is-on' : ''), icon('ev-two-seals', 46) + '<b>会盟</b>' + (inn ? '<small>' + ic('gr.star', 20) + '</small>' : why ? '<small>' + ic('lock', 18) + '</small>' : dots(Rd.leagueChance(f, t))), acts); b.type = 'button';
      tip(b, '<b>会盟</b><br>最多四家：互不侵犯，守城时援兵更多，天下公论里为你说话' + (why ? '<br><span class="gr-why">' + esc(why) + '</span>' : '')); b.addEventListener('click', () => { if (inn) return; if (why) { SG.UI.deny(b, why); return; } const z = Rd.askLeague(f, t); done(z.ok, z.text); });
    }
    if (any) {
      const box = el('div', 'gr-co-go', '<p>' + DESC[any] + '</p>', R), C = E().CFG, Fx = Gr.fac(f); let q = Object.assign({}, base), cost = 0; const inc = E().facInc(f);
      if (any === 'ally' || any === 'truce') { const seg = el('div', 'gr-co-gl', null, box); for (const v of [0, 100, 300, 600]) { const b = el('button', 'gr-co-gb' + (S.gold === v ? ' is-on' : ''), '<b class="sg-num">' + (v || '—') + '</b>' + dots(Dp.chance(any, f, t, { envoy: sp, gold: v })), seg); b.type = 'button'; b.addEventListener('click', () => { S.gold = v; sfx('ui-tab', .7); Scr.redraw(); }); } q.gold = S.gold; cost = S.gold; }
      if (any === 'marriage') cost = C.marriage.cost + C.marriage.costPerCity * g.cityCount(f); if (any === 'tribute' || any === 'protect') q.pay = Math.max(5, Math.round(inc * C.tribute.share));
      const b = SG.UI.button(box, (sp ? face(sp, 34) : '') + '<span>提议</span>' + (cost || q.pay ? chip('gold', n0(cost || q.pay), q.pay ? { u: '每月' } : {}) : ''), () => { const z = Dp.propose(any, f, t, q); S.kind = null; done(!!z.ok, z.text); }, { kind: 'seal' }); if (cost > Fx.gold) b.setEnabled('金不足');
    }
    // 人情
    const fv = Dp.favour(f, t); if (fv) {
      const box = el('div', 'gr-co-fv', '<div class="gr-sub"><b>他欠你的人情</b><small class="sg-num">' + fv + '</small></div>', R), l = el('div', 'gr-co-fu', null, box), others = g.factions.filter(x => x.alive && x.id !== f && x.id !== t && g.cityCount(x.id));
      const U3 = { pass: ['借道', 'caravan', '商队走他与他盟邦的地面，一年通行无阻'], word: ['美言', 'gr.favour', '他在另一国君主面前替你说话：好感 +12'], peace: ['说和', 'gr.env', '他出面，让与你交战的一国停战一年'] };
      for (const u of Dp.uses) { const can = u === 'pass' ? !Dp.useWhy(f, t, u) : others.some(x => !Dp.useWhy(f, t, u, x.id)), b = el('button', 'gr-co-a' + (can ? '' : ' is-off') + (S.use === u ? ' is-on' : ''), ic(U3[u][1], 42) + '<b>' + U3[u][0] + '</b>', l); b.type = 'button'; tip(b, '<b>' + U3[u][0] + '</b><br>' + U3[u][2]); b.addEventListener('click', () => { if (!can) { SG.UI.deny(b, '眼下用不上'); return; } if (u === 'pass') { const z = Dp.use(f, t, u); done(z.ok, z.ok ? '一年之内，商队在他的地面通行无阻。' : z.why); return; } S.use = S.use === u ? null : u; sfx('ui-tab', .8); Scr.redraw(); }); }
      el('small', 'gr-hint', '守城时，他还会为此多派一半的兵。', box);
      if (S.use) { const p = el('div', 'gr-co-pick', null, box); for (const x of others.filter(y => !Dp.useWhy(f, t, S.use, y.id)).sort((a, b) => E().rel(t, b.id) - E().rel(t, a.id)).slice(0, 10)) { const b = el('button', 'gr-co-p', face(g.ruler(x.id), 46, { round: true }) + '<small>' + esc(x.name) + '</small>', p); b.type = 'button'; b.addEventListener('click', () => { const z = Dp.use(f, t, S.use, x.id), u = S.use; S.use = null; done(z.ok, z.ok ? (u === 'word' ? `${x.name}对你另眼相看（好感 +12）。` : `${x.name}答应停战一年。`) : z.why); }); } }
    }
  }
  const at = Scr.tabs.findIndex(t => t.id === 'learn');
  Scr.tabs.splice(at < 0 ? Scr.tabs.length : at, 0, { id: 'council', icon: 'diplomacy', label: '四方', badge: () => { const f = me(), wi = Gr.st().wi || {}; return Object.keys(wi).filter(t => +t !== f && Dp.known(f, +t) && Dp.wishWay(f, +t).ok).length; }, draw(body, st) { if (st.realm !== undefined) { S.t = st.realm; S.jump = 1; delete st.realm; } const L = el('div', 'gr-left', null, body), R = el('div', 'gr-right', null, body); L.dataset.keep = 'dL'; R.dataset.keep = 'dR'; ring(L); realm(R); } });
})();
