'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世 · 铁匠铺的画面（规则在 js/growth-gear.js）
     Gr.smithUI(c, { slot, grade, gen, onDone })  左：六格；上：四种品级；中：三张图样，各写着配谁最合适；右：料钱
     月报：造成了一件 → 一按就给最合用的人；铺子闲着且料够 → 提醒
   ========================================================================== */
(function () {
  const SG = window.SG, U = SG && SG.GrowthUI, Od = SG && SG.GrowthOrders, Gr = SG && SG.Growth, Ge = Gr && Gr.gear; if (!U || !Od || !Ge) return;
  const G = () => SG.G, { el, ic, face, esc, sfx, pips } = U, I = SG.Items, tip = (e, h) => SG.UI.tip(e, h), me = () => G().player;
  const SI = { weapon: 'guandao', offhand: 'shield', armour: 'armour', helmet: 'helmet', mount: 'horse', treasure: 'book' }, COL = { uncommon: 'uncommon', rare: 'rare', epic: 'epic', legendary: 'legend' };
  const pic = (id, n) => (SG.ItemArt ? SG.ItemArt.icon(id, n) : ''), rc = g => 'var(--rt-' + COL[Ge.GRADES[g]] + ')', SN = { weapon: '兵器', offhand: '弓盾', armour: '铠甲', helmet: '头盔', mount: '坐骑', treasure: '秘宝' }, slotN = s => SN[s], stats = o => SG.ShopScreen.statsText({ stats: o });
  // 数值一行一个；长处加出来的那几项点亮
  function rows(it) { const p = Ge.parse(it.id), add = Ge.trait(it.slot, p.t).stats; return SG.ShopScreen.statList(it).map(q => '<span class="' + (add[q.k] ? 'is-add' : '') + '"><b>' + q.text + '</b> <span>' + esc(q.name) + '</span></span>').join(''); }

  Gr.smithUI = function (c, o) {
    o = o || {}; const S = { slot: o.slot || 'weapon', g: o.grade === undefined ? 0 : o.grade, i: -1 }; if (o.grade === undefined) for (let g = 3; g > 0; g--) if (Ge.open(c, g) && Gr.fac(me()).gold >= Ge.grade(g).gold) { S.g = g; break; }
    let live = null;
    const win = SG.UI.window('growth-smith', { title: c.name + '　铁匠铺', width: '77.5rem', height: '46.25rem', className: 'sg-gr sg-gr-sm', onClose: () => { if (live && live.stop) live.stop(); if (o.onDone) o.onDone(); if (SG.Shell && SG.Shell.refresh) SG.Shell.refresh(); if (SG.GrowthScreen && SG.GrowthScreen.redraw) SG.GrowthScreen.redraw(); } }), P = win.page;
    const cv = el('canvas', 'gr-sm-cv', null, P), box = el('div', 'gr-sm', null, P); cv.setAttribute('aria-hidden', 'true'); requestAnimationFrame(() => { try { live = SG.PaintedStage.live(cv, 'develop.industry', { who: 'forge', city: c, zoom: .95, T: 40 }); } catch (e) { /* 只留图样 */ } });
    const doors = { smith: () => { win.close(); SG.GrowthScreen.open('city', { city: c.id, build: 'smith' }); } };
    function draw() {
      box.textContent = ''; const L = Gr.level(c, 'smith'), k = c.gr.mk; box.classList.toggle('is-busy', !!k);
      if (k) { const it = I.get(k.id), done = k.n - k.left, b = el('div', 'gr-sm-now', '<div class="gr-sm-fire" style="--p:' + (done / k.n * 100).toFixed(0) + '%;--c:' + rc(it.made) + '">' + pic(k.id, 210) + '</div><b style="color:' + rc(it.made) + '">' + esc(it.name) + '</b><div class="gr-sm-st">' + rows(it) + '</div><i class="gr-sm-bar"><u style="width:' + Math.max(4, done / k.n * 100).toFixed(0) + '%"></u></i><small>还要 ' + k.left + ' 个月</small>', box); void b; return; }
      const sl = el('div', 'gr-sm-s', null, box); sl.setAttribute('role', 'tablist');
      for (const s of Ge.SLOTS) { const b = el('button', 'gr-sm-sb' + (S.slot === s ? ' is-on' : ''), ic(SI[s], 58) + '<b>' + slotN(s) + '</b>', sl); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', S.slot === s ? 'true' : 'false'); b.addEventListener('click', () => { S.slot = s; S.i = -1; sfx('ui-tab', .7); draw(); }); }
      const mid = el('div', 'gr-sm-m', null, box), gr = el('div', 'gr-sm-g', null, mid);
      Ge.GRADES.forEach((q, g) => { const w = Ge.grade(g), ok = Ge.open(c, g), b = el('button', 'gr-sm-gb' + (S.g === g ? ' is-on' : '') + (ok ? '' : ' is-lock'), '<b>' + I.data.rarities[q].name + '</b><small>' + (ok ? '' : ic('lock', 20)) + ic('gr.smith', 24) + '<em class="sg-num">' + w.smithy + '</em>' + ic('calendar', 22) + '<em class="sg-num">' + w.months + '</em></small>', gr); b.type = 'button'; b.style.setProperty('--c', rc(g)); b.setAttribute('aria-pressed', S.g === g ? 'true' : 'false'); tip(b, '<b>' + I.data.rarities[q].name + '</b><br>' + `铁匠铺需 ${w.smithy} 级` + '<br>' + w.months + ' 个月'); b.addEventListener('click', () => { S.g = g; S.i = -1; sfx('ui-tab', .7); draw(); }); });
      const cards = Ge.cards(c, S.slot, S.g).map(x => Object.assign(x, { b: o.gen ? fit(o.gen, x.id) : Ge.best(me(), x.id) })); if (S.i < 0) S.i = cards.reduce((a, x, i) => ((x.b ? x.b.d : 0) > (cards[a].b ? cards[a].b.d : 0) ? i : a), 0);
      const cs = el('div', 'gr-sm-cs', null, mid);
      cards.forEach((x, i) => {
        const t = Ge.trait(S.slot, x.trait), b = el('button', 'gr-sm-c' + (S.i === i ? ' is-on' : ''), '<div class="gr-sm-p">' + pic(x.id, 108) + '</div><b class="gr-sm-n">' + esc(x.item.name) + '</b><span class="gr-sm-t"><b>' + t.name + '</b></span><span class="gr-sm-w8"><span>强度</span> <b class="sg-num">' + I.strength(x.item) + '</b></span><div class="gr-sm-st">' + rows(x.item) + '</div><div class="gr-sm-w">' + (x.b ? face(x.b.gen, 40) + '<span><small>最合用</small><b>' + esc(x.b.gen.name) + '</b></span>' : '<span><small>眼下没有人用得上</small></span>') + '</div>', cs);
        b.type = 'button'; b.style.setProperty('--c', rc(S.g)); b.style.setProperty('--i', i); b.setAttribute('aria-pressed', S.i === i ? 'true' : 'false'); b.addEventListener('click', () => { S.i = i; sfx('ui-press-wood', .6); draw(); });
      });
      const r = el('div', 'gr-sm-r', '<div class="gr-sm-h">' + pips(L, 5) + '<small>一铺一次造一件</small></div>', box), x = cards[S.i];
      U.costPanel(el('div', null, null, r), Ge.bill(c, S.slot, S.g, x.id), { label: '打造', doors, onDone: () => { sfx('develop.hammer'); SG.UI.toast('炉火升起来了。', { seal: '造' }); draw(); } });
    }
    function fit(gen, id) { const cur = I.Gear && I.Gear.item ? I.Gear.item(gen, S.slot) : null, d = I.score(gen, id) - (cur ? I.score(gen, cur.id) : 0); return d > 0 ? { gen, d } : null; }
    draw(); return win;
  };
  // 哪座城的铺子最合适（最高的、空着的）
  Gr.smithCity = f => G().citiesOf(f).filter(c => c.gr && !c.gr.mk).sort((a, b) => Gr.level(b, 'smith') - Gr.level(a, 'smith'))[0] || null;

  // ================================================================ 月报 --
  Od.needs.push(g => {
    const f = g.player, o = [], x = Gr.fac(f), rp = x && x.rp;
    for (const [uid, cid] of (rp && rp.m === g.monthIndex - 1 && rp.gear) || []) {
      const r = g.items && g.items.inst[uid]; if (!r || r.loc !== 'arm' || r.owner !== f) continue; const it = I.get(r.id), b = Ge.best(f, r.id);
      o.push({ id: 'gear' + uid, w: 44, face: b ? b.gen : null, icon: 'gr.smith', title: it.name, line: '<span class="gr-nd-it">' + pic(r.id, 54) + '</span><span>' + esc(SG.ShopScreen.statsText(it)) + '</span>', go: b ? '给' + b.gen.name : '收进府库', open: () => { if (b) { const q = I.Gear.equip(b.gen, uid, {}); if (q && q.ok === false) { SG.UI.toast(q.why); return; } sfx('equip'); SG.UI.toast(b.gen.name + '换上了' + it.name + '。', { seal: '得' }); } rp.gear = rp.gear.filter(y => y[0] !== uid); if (SG.GrowthScreen.redraw) SG.GrowthScreen.redraw(); void cid; } });
    }
    const c = Gr.smithCity(f); if (c && Gr.level(c, 'smith') >= 2 && !o.length) { let q = -1; for (let i = 3; i >= 0; i--) if (Ge.open(c, i) && x.gold > Ge.grade(i).gold * 2.5 + 400) { q = i; break; } if (q >= 0) o.push({ id: 'smith' + c.id, w: 9, icon: 'gr.smith', title: c.name + '的铁匠铺空着', line: '', go: '去打造', open: () => Gr.smithUI(c, { grade: q }) }); }
    return o;
  });
})();
