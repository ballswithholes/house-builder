'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世的画面零件（SG.GrowthUI；样式 css/growth.css，全部以 .gr- 开头）
     ic(id, size)            画出来的图标（SG.UIIcons；gr.* 见 js/jade-art.js）
     chip(id, 数, {need, tip})  图标 + 数字；need 给定时够 = 绿、不够 = 红
     delta(gains)            前 → 后（SG.Growth.gains / 账单的 after）
     pips(n, cap)            等级五格（到不了的格子暗）
     stars(n)                〇–三星
     face(gen, size, opt)    带框的头像
     costPanel(parent, bill, {q, onDone, label})   一张账单：滑杆、每样料一行、哪来的、花多少、一个按钮
     costLine(parent, bill, {onDone, label})       同一张账单的一行版（营建、约定、事件里用）
   滑杆三段颜色：本城就够 → 要从别城调 → 要去买；拖到哪段就自动用到哪段，不必另点开关。
   ========================================================================== */
(function () {
  const SG = window.SG;
  if (!SG || typeof document === 'undefined' || !SG.GrowthData || !SG.Cost) return;
  const D = SG.GrowthData, Gr = SG.Growth, Cost = SG.Cost, G = () => SG.G;
  const esc = s => SG.esc(String(s == null ? '' : s)), n0 = v => Math.round(v).toLocaleString('en-US');
  const nx = v => (Math.abs(v) >= 100 || v === Math.round(v) ? n0(v) : (Math.round(v * 10) / 10).toString());
  const el = (tag, cls, html, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; if (parent) parent.appendChild(e); return e; };
  const sfx = (n, v) => { try { SG.UI.sfx(n, v); } catch (e) { /* 无声 */ } };
  const ic = (id, size, cls) => { try { return SG.UIIcons.svg(id, size || 28, cls ? { cls } : undefined); } catch (e) { return ''; } };
  const matIc = (m, size) => ic(m === 'gold' || m === 'food' || m === 'troops' ? m : m === 'treasure' ? 'gr.treasure' : 'gr.' + m, size);

  const chip = (id, v, o) => { o = o || {}; const bad = o.need !== undefined && v < o.need; return '<span class="gr-chip' + (o.need !== undefined ? bad ? ' is-bad' : ' is-ok' : '') + (o.cls ? ' ' + o.cls : '') + '"' + (o.tip ? SG.UI.tipAttr(esc(o.tip)) : '') + '>' + (id.indexOf('<') === 0 ? id : ic(id, o.size || 26)) + '<b class="sg-num">' + (o.need !== undefined ? n0(o.need) : typeof v === 'number' ? (o.sign && v > 0 ? '+' : '') + nx(v) : v) + '</b>' + (o.u ? '<i>' + o.u + '</i>' : '') + '</span>'; };
  const delta = l => l.map(x => { const num = typeof x.to === 'number' && typeof x.from === 'number', up = !num || x.to >= x.from; return '<span class="gr-delta ' + (up ? 'up' : 'down') + '">' + ic(x.icon, 30) + '<b class="sg-num">' + (num ? nx(x.from) : x.from) + '</b><i class="gr-arrow"></i><b class="sg-num to">' + (num ? nx(x.to) : x.to) + '</b>' + (x.u ? '<em>' + x.u + '</em>' : '') + '</span>'; }).join('');
  const pips = (n, cap, max) => '<span class="gr-pips">' + Array.from({ length: max || 5 }, (_, i) => '<i class="' + (i < n ? 'on' : i < cap ? '' : 'no') + '"></i>').join('') + '</span>';
  const stars = (n, size) => '<span class="gr-stars">' + [0, 1, 2].map(i => '<i class="' + (i < n ? 'on' : '') + '">' + ic('gr.star', size || 18) + '</i>').join('') + '</span>';
  const face = (gen, size, o) => SG.UI.frame(gen, Object.assign({ size: size || 48 }, o || {}));
  const q100 = v => (SG.UI.quality ? SG.UI.quality(v) : '#fff');
  const stat = (k, v) => '<span class="gr-stat">' + ic(k, 20) + '<b class="sg-num" style="color:' + q100(v) + '">' + Math.round(v) + '</b></span>';

  // ================================================================ 账单 --
  const STEPS = [{}, { move: true }, { move: true, buy: true }];
  // 用得最少的办法凑齐 q：本城 → 调 → 买；都不行时给出最宽的一种
  const solve = (b, q, keep) => { let p = null; for (const a of STEPS) { const al = keep ? Object.assign({ keep: true }, a) : a; p = Cost.solve(b, q, al); p.allow = al; if (p.state === 'ok' || p.state === 'blocked') return p; if (!p.short && p.state !== 'ok') return p; } return p; };
  const status = (b, p) => {
    if (p.state === 'ok') { if (p.buyGold) return ['buy', '缺的已从市面补上']; if (p.moves.length) return ['move', '缺的从别城调来']; return ['ok', '样样齐备']; }
    return [p.state === 'blocked' ? 'lock' : 'bad', Cost.why(b, p)];
  };
  const ST_IC = { ok: 'gr.star', move: 'transport', buy: 'gold', bad: 'x', lock: 'lock' };
  const tag = (id, n, tip) => (n ? '<span class="gr-tag"' + SG.UI.tipAttr(tip) + '>' + ic(id, 20) + '<b class="sg-num">' + n0(n) + '</b></span>' : '');
  function rowHtml(r) {
    const w = n => (n / r.need * 100).toFixed(1) + '%';
    return '<div class="gr-row' + (r.short ? ' is-short' : '') + '">' + matIc(r.m, 38) + '<span class="gr-row-n">' + esc(Cost.name(r.m)) + '</span>' +
      '<span class="gr-bar3"><i class="have" style="width:' + w(r.have + r.back) + '"></i><i class="make" style="width:' + w(r.make) + '"></i><i class="move" style="width:' + w(r.move) + '"></i><i class="buy" style="width:' + w(r.buy) + '"></i></span>' +
      '<b class="gr-row-q sg-num">' + n0(r.need - r.short) + '<small>/' + n0(r.need) + '</small></b>' +
      '<span class="gr-row-t">' + tag('gr.forge', r.make, '本城铺子现打') + tag('transport', r.move, '从别城调来') + tag('gold', r.buy, '市面上买') + tag('gr.back', 0) + '</span></div>';
  }
  function bump(btn) { try { if (!(SG.Motion && SG.Motion.reduced)) btn.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.05)' }, { transform: 'scale(1)' }], { duration: 260 }); } catch (e) { /* 无动画 */ } }

  const tipRep = b => SG.UI.tip(b, '变成常令：每月自己办，留底的金粮不动用。再点一次撤去。');
  // onDone(res, p)：付清之后；doors：{ smith() , market() } 缺铺子 / 缺金时的去处
  function costPanel(parent, bill, o) {
    o = o || {}; parent.textContent = '';
    const box = el('div', 'gr-cost', null, parent), multi = bill.max > (bill.step || 1);
    let keep = false, q = 0, p = null;
    const st = bill.step || 1, top = bill.max;
    const zones = [0, 1, 2].map(i => Cost.most(bill, STEPS[i]));
    q = o.q !== undefined ? Math.min(o.q, top) : zones[0] || zones[1] || zones[2] || Math.min(top, bill.min || st);
    const head = el('div', 'gr-cost-q', null, box); let slider = null;
    if (multi) {
      SG.UI.button(head, '−', () => step(-1), { kind: 'ghost', small: true, ariaLabel: '少一些' });
      slider = SG.UI.slider(head, { min: 0, max: top, step: st, value: q, format: v => n0(v), label: bill.title, onInput: v => { q = Math.min(v, top); draw(); } });
      const z = i => (zones[i] / Math.max(1, top) * 100).toFixed(1) + '%';
      slider.style.setProperty('--a', z(0)); slider.style.setProperty('--b', z(1)); slider.style.setProperty('--c', z(2)); slider.classList.add('gr-zones');
      SG.UI.button(head, '+', () => step(1), { kind: 'ghost', small: true, ariaLabel: '多一些' });
      const quick = el('div', 'gr-cost-quick', null, box);
      const qk = (id, label, v) => { if (v > 0) { const b = SG.UI.button(quick, ic(id, 22) + '<span>' + label + '</span><b class="sg-num">' + n0(v) + '</b>', () => set(v), { kind: 'paper', small: true }); b.classList.add('gr-quick'); } };
      qk('gr.star', '本城就够', zones[0]); if (zones[1] > zones[0]) qk('transport', '各城凑齐', zones[1]); if (zones[2] > zones[1]) qk('gold', '再买些', zones[2]);
    }
    const say = el('div', 'gr-cost-say', null, box); say.setAttribute('aria-live', 'polite');
    const rows = el('div', 'gr-rows', null, box), ways = el('div', 'gr-ways', null, box), foot = el('div', 'gr-cost-foot', null, box), info = el('div', 'gr-cost-info', null, foot);
    const go = SG.UI.button(foot, '', confirm, { kind: 'seal' }); go.classList.add('gr-go');
    const rep = el('button', 'gr-rep', ic('month', 26) + '<span>每月照办</span>', foot); rep.type = 'button'; tipRep(rep); rep.addEventListener('click', () => { const R = SG.GrowthMonth && SG.GrowthMonth.repeat(bill, q); if (!R) return; if (R.on) SG.GrowthOrders.remove(G().player, R.has.id); else { const z = SG.GrowthOrders.add(G().player, R.spec); if (!z.ok) { SG.UI.deny(rep, z.why); return; } } sfx('ui-stamp'); draw(); });
    function set(v) { q = Math.max(0, Math.min(top, v)); if (slider) slider.set(q); draw(); }
    function step(d) { set(d > 0 && q % st ? Math.ceil(q / st) * st : q + d * st); }
    function draw() {
      p = solve(bill, q, keep); const s = status(bill, p);
      say.className = 'gr-cost-say is-' + s[0]; say.innerHTML = ic(ST_IC[s[0]], 26) + '<span>' + esc(s[1]) + '</span>';
      rows.innerHTML = p.rows.map(rowHtml).join('') + (p.treasure ? rowHtml({ m: 'treasure', need: p.treasure, have: Math.min(p.treasure, (Gr.fac(bill.city ? bill.city.owner : G().player) || {}).tre || 0), back: 0, make: 0, move: 0, buy: 0, short: Math.max(0, p.treasure - ((Gr.fac(bill.city ? bill.city.owner : G().player) || {}).tre || 0)) }) : '');
      info.innerHTML = (bill.after && q ? delta(bill.after(q)) : '') + (p.gold ? chip('gold', p.purse, { need: p.gold }) : '') + (p.food ? chip('food', SG.foodOf(G().player), { need: p.food }) : '') + (p.months ? chip('calendar', p.months, { u: '个月' }) : '');
      ways.textContent = '';
      if (p.state !== 'ok') for (const w of Cost.ways(bill, q, p.allow)) {
        if (w.k === 'fewer') SG.UI.button(ways, ic('gr.star', 22) + '<span>先办 ' + n0(w.q) + '</span>', () => set(w.q), { kind: 'paper', small: true });
        else if (w.k === 'smith' && o.doors && o.doors.smith) SG.UI.button(ways, ic('gr.smith', 24) + '<span>扩建铁匠铺</span>', o.doors.smith, { kind: 'paper', small: true });
        else if (w.k === 'keep') SG.UI.button(ways, ic('gr.house', 22) + '<span>动用留存</span>', () => { keep = true; draw(); }, { kind: 'paper', small: true });
        else if (w.k === 'wait') el('span', 'gr-wait', ic('calendar', 22) + '<span>再等 ' + w.months + ' 个月就够</span>', ways);
      }
      go.setLabel((o.label || bill.title || '办理') + (multi && q ? ' <b class="sg-num">' + n0(q) + '</b>' : ''));
      const R = SG.GrowthMonth && SG.GrowthMonth.repeat(bill, q); rep.hidden = !R || (bill.kind === 'craft' && !q); rep.classList.toggle('is-on', !!(R && R.on)); rep.setAttribute('aria-pressed', R && R.on ? 'true' : 'false');
      go.setEnabled(q > 0 && p.state === 'ok' ? true : q > 0 ? Cost.why(bill, p) || '还办不了' : '先选个数');
    }
    function confirm() {
      const r = Cost.pay(bill, p, p.allow);
      if (!r.ok) { SG.UI.deny(go, r.why); draw(); return; }
      sfx(p.gold > 400 ? 'ui-coins' : 'ui-stamp'); bump(go); if (SG.Shell && SG.Shell.refresh) SG.Shell.refresh();
      if (o.onDone) o.onDone(r.res, p);
    }
    draw();
    return { el: box, set, redraw: draw, confirm, get q() { return q; }, get plan() { return p; }, key(k) { if (k === 'ArrowRight') { step(1); return true; } if (k === 'ArrowLeft') { step(-1); return true; } if (k === 'Enter') { go.click(); return true; } return false; } };
  }
  // 一行版：料与钱的小签 + 按钮
  function costLine(parent, bill, o) {
    o = o || {}; const box = el('div', 'gr-cline', null, parent), p = solve(bill, 1), chips = el('div', 'gr-cline-c', null, box);
    const c = bill.city;
    chips.innerHTML = (p.gold ? chip('gold', p.purse, { need: p.gold, tip: '金' }) : '') + p.rows.map(r => '<span class="gr-chip ' + (r.short ? 'is-bad' : 'is-ok') + '"' + SG.UI.tipAttr(esc(Cost.name(r.m)) + (c ? '　' + n0(Cost.stock(c, r.m)) + ' / ' + r.need : '') + (r.move ? '<br>从别城调来 ' + r.move : '') + (r.buy ? '<br>市面上买 ' + r.buy : '')) + '>' + matIc(r.m, 28) + '<b class="sg-num">' + n0(r.need) + '</b>' + (r.buy ? ic('gold', 16) : r.move ? ic('transport', 16) : '') + '</span>').join('') + (p.food ? chip('food', SG.foodOf(G().player), { need: p.food }) : '') + (p.treasure ? chip('gr.treasure', (Gr.fac(G().player) || {}).tre || 0, { need: p.treasure }) : '') + (p.months ? chip('calendar', p.months, { u: '个月' }) : '');
    const go = SG.UI.button(box, o.label || bill.title || '办理', () => { const r = Cost.pay(bill, p, p.allow); if (!r.ok) { SG.UI.deny(go, r.why); return; } sfx('ui-coins'); if (SG.Shell && SG.Shell.refresh) SG.Shell.refresh(); if (o.onDone) o.onDone(r.res, p); }, { kind: 'seal' });
    if (p.state !== 'ok') go.setEnabled(Cost.why(bill, p) || '还办不了');
    return { el: box, plan: p, go };
  }

  SG.GrowthUI = { KI: ['cloth', 'food', 'metal', 'beast', 'spice', 'jewel', 'letters', 'ware'].map(k => 'gr.g.' + k), KN: ['布帛', '酒食', '金铁', '牲畜', '香药', '珠玉', '文房', '器皿'], el, ic, matIc, chip, delta, pips, stars, face, stat, q100, n0, nx, esc, sfx, solve, costPanel, costLine };
})();
