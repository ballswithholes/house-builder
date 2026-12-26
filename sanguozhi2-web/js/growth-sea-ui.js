'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 海路的画面（SG.SeaUI；规则 js/growth-sea.js，大地图上的船 js/growth-sea-map.js，样式 css/growth.css .gr-sea-*）
     raid(v) / raids()   商船被海寇围住：镜头飞到船边，三条路选一条（迎战 / 弃货脱身 / 交买路钱），当场见分晓
     haven(box, k)       商路页右栏：一处贼巢 —— 声势、来历、出兵剿平、买路钱
     peril(box, t)       这一趟的风险：会经过谁的猎场、遇上的机会、真遇上时三条路各要多少
     ships(box, …) · guards(box, …)   挑船、挑护送（每一样都写着换了它机会变成多少）
   ========================================================================== */
(function () {
  const SG = window.SG, U = SG && SG.GrowthUI, Scr = SG && SG.GrowthScreen, Sea = SG && SG.Sea, Map = SG && SG.SeaMap, T = SG && SG.Trade;
  if (!U || !Scr || !Sea || !Map) return;
  const D = SG.GrowthData, Gr = SG.Growth, G = () => SG.G, me = () => G().player, { el, ic, chip, face, n0, nx, esc, sfx, KI, KN } = U, Z = Sea.Z, tip = (e, h) => SG.UI.tip(e, h), pc = v => Math.round(v * 100) + '%', wait = ms => new Promise(r => setTimeout(r, ms));
  const still = () => !!(SG.Motion && (SG.Motion.reduced || SG.Motion.level === 'off'));
  const sails = (k, n, w) => '<span class="gr-sails" aria-label="' + n + '">' + Map.img('pir-' + Map.look(k), w).repeat(n) + '</span>';
  const UI = {};

  // ================================================================ 遇袭 --
  let open = null;
  UI.raids = async function () { for (const v of Sea.waiting()) await UI.raid(v); };
  UI.raid = function (v) { if (open) return open; document.documentElement.classList.add('gr-raiding'); open = scene(v).catch(e => { console.error(e); }).then(() => { open = null; document.documentElement.classList.remove('gr-raiding'); if (SG.Shell && SG.Shell.refresh) SG.Shell.refresh(); }); return open; };
  async function scene(v) {
    if (!v.hit) return; if (Scr.S.win && !Scr.S.win.closed) Scr.close(); const h = Sea.haven(v.hit.h), rig = SG.Game && SG.Game.rig, p = Map.where(v), was = rig && rig.target ? [rig.target.x, -rig.target.z, rig.distance] : null, wide = innerWidth > 900;
    if (rig && p) { Map.near(v); const d = 19; const go = rig.flyTo(p[0], p[1] - d * (wide ? .13 : .2), d); await Promise.race([go, wait(2600)]); }
    if (!v.hit) return; const c = Sea.cargo(v), a = T.at(v.out ? v.a : v.b), b = T.at(v.out ? v.b : v.a), x = v.gn !== undefined ? G().generals[v.gn] : null, m = SG.UI.openModal('gr-raid', { dim: false, blockerClass: 'gr-raid-m' }), box = m.panel; sfx('drum', .7);
    const head = el('div', 'gr-raid-h', '<span class="gr-raid-p">' + Map.img('pir-' + Map.look(v.hit.h), 92) + '</span><div><b>' + esc(h.name) + '的海寇围住了商船</b><small>' + esc(a.name) + '<i class="gr-arrow"></i>' + esc(b.name) + '</small></div>' + sails(v.hit.h, v.hit.n, 30) + '<span class="gr-raid-c">' + ic(KI[c.k], 50) + '<span><b class="sg-num">' + Math.round(c.q) + '<small> 箱</small></b><small class="sg-num">' + ic('gold', 20) + n0(c.gold) + '</small></span></span>', box);
    const row = el('div', 'gr-raid-o', null, box); let done; const end = new Promise(r => { done = r; });
    const say = { fight: ['迎战', x ? face(x, 72) : ic('attack', 72)], drop: ['弃货脱身', ic(KI[c.k], 72)], pay: ['交买路钱', ic('gold', 72)] }, L = Sea.choices(v), bs = L.map(o => {
      const g = o.id === 'fight' ? '<em class="gr-raid-n ' + tone(o.p) + '">' + pc(o.p) + '</em><small class="up">' + ic('gold', 20) + '+' + n0(o.gold) + '</small><small class="down">' + ic(KI[c.k], 20) + '−100%</small>' : o.id === 'drop' ? '<em class="gr-raid-n is-lose">−' + pc(1 - o.keep) + '</em><small class="down">' + ic('gold', 20) + '−' + n0(c.gold * (1 - o.keep)) + '</small>' : '<em class="gr-raid-n is-lose">−' + n0(o.pay) + '</em><small>' + ic('gold', 20) + '货物保全</small>';
      const e = el('button', 'gr-raid-b is-' + o.id + (o.rec ? ' is-rec' : ''), '<span class="gr-raid-i">' + say[o.id][1] + '</span><span class="gr-raid-t"><b>' + say[o.id][0] + '</b><span>' + g + '</span></span>' + (o.rec ? '<i class="gr-best">' + ic('gr.star', 34) + '</i>' : ''), row); e.type = 'button';
      tip(e, { fight: '胜了，货物无损，还能缴获 ' + o.gold + ' 金，海寇的声势也弱了。败了，这一船全丢。', drop: '丢下 ' + pc(1 - o.keep) + ' 的货，船保得住。', pay: '货物全保住。海寇拿了钱，声势会涨。' }[o.id]); if (!o.ok) { e.classList.add('is-off'); e.disabled = true; } else e.addEventListener('click', () => pickOne(o)); return e;
    });
    let busy = false; m.onKey = k => { if (busy) return true; const i = +k - 1; if (i >= 0 && i < 3 && !bs[i].disabled) { bs[i].click(); return true; } if (k === 'Enter' || k === ' ') { const e = document.activeElement; if (bs.includes(e)) return false; const r = L.findIndex(o => o.rec); bs[r].click(); return true; } return k === 'Escape'; };
    async function pickOne(o) {
      if (busy) return; busy = true; row.classList.add('is-done'); bs[L.indexOf(o)].classList.add('is-on'); if (o.id === 'fight') { sfx('clash', .7); Map.clash(v.id); await wait(still() ? 200 : 1500); } else sfx(o.id === 'pay' ? 'ui-coins' : 'ui-press-paper', .7);
      const r = Sea.answer(v.id, o.id); Map.away(r, p); row.remove(); const good = r.ok && o.id === 'fight';
      const own = Map.img(Map.ship(T.at(v.a), v.sk), 104), foe = Map.img('pir-' + Map.look(v.hit ? v.hit.h : r.h || h.k), 104); head.className = 'gr-raid-h is-end ' + (good ? 'is-win' : r.id === 'fight' ? 'is-loss' : '');
      head.innerHTML = '<span class="gr-raid-p' + (r.id === 'fight' ? ' is-sunk' : '') + '">' + (good ? foe : own) + '</span><div><b>' + (good ? '海寇败走，货物无损。' : r.id === 'fight' ? '寡不敌众，这一船全丢了。' : r.id === 'drop' ? '丢下一批货，船脱身了。' : '付了买路钱，船继续前行。') + '</b><span class="gr-raid-g">' + (r.gold ? chip('gold', (r.gold > 0 ? '+' : '−') + n0(Math.abs(r.gold)), { cls: r.gold > 0 ? 'is-hot' : 'is-bad' }) : '') + (r.lost ? chip(KI[c.k], '−' + n0(r.lost), { u: '金', cls: 'is-bad' }) : '') + (r.men ? chip('troops', '−' + n0(r.men), { cls: 'is-bad' }) : '') + '</span></div>'; sfx(good ? 'ui-stamp' : r.id === 'fight' ? 'ui-deny' : 'ui-close', .7);
      const f = el('div', 'gr-raid-f', null, box); SG.UI.button(f, '<span>继续</span>', done, { kind: 'seal' }); if (!(r.id === 'fight' && r.ok) && Sea.level(r.h)) SG.UI.button(f, Map.img(Map.haven(r.h), 40) + '<span>对付' + esc(h.name) + '</span>', () => { done('hv'); }, { kind: 'paper' });
      m.onKey = k => { if (k === 'Enter' || k === ' ' || k === 'Escape') { done(); return true; } return false; };
    }
    const next = await end; m.close(); if (next === 'hv') await Scr.open('trade', { hv: v.h || h.k }); else if (rig && was && was[2] > 19) rig.flyTo(was[0], was[1], was[2]);
  }
  const tone = p => (p >= .6 ? 'is-good' : p >= .4 ? 'is-even' : 'is-poor');

  // ================================================================ 商路页的几块 --
  // 风险：一眼看清会遇上谁、几成、真遇上要丢多少
  UI.peril = function (box, t) {
    const s = t.sea, w = el('div', 'gr-peril', null, box); if (!s.by.length) { w.classList.add('is-calm'); w.innerHTML = ic('gr.harbour', 40) + '<b>海路太平</b>'; return w; }
    const gen = s.g === 2 ? s.gen : null, n = Math.max(1, ...s.by.map(b => Sea.level(b[0]))), val = t.rev, odd = Sea.fight(s.g, gen, n, s.k), top = el('div', 'gr-peril-t', '<span class="gr-peril-p ' + (s.P < .12 ? 'is-good' : s.P < .3 ? 'is-even' : 'is-poor') + '"><b class="sg-num">' + pc(s.P) + '</b><small>来回遇袭</small></span>', w); tip(top.firstChild, '出发时就定下的机会：船开出去以后，海寇再坐大也不会变。');
    for (const [k, p] of s.by) { const b = el('button', 'gr-peril-h', Map.img(Map.haven(k), 62) + (s.by.length < 3 ? '<b>' + esc(Sea.HAVEN[k].name) + '</b>' : '') + '<small class="sg-num">' + pc(p) + '</small>', top); b.type = 'button'; tip(b, '<b>' + esc(Sea.HAVEN[k].name) + '</b><br>点开看怎么对付'); b.addEventListener('click', () => { Scr.S.hv = k; sfx('ui-press-paper', .6); Scr.redraw(); }); }
    el('div', 'gr-peril-l', '<small>真遇上时</small><span' + SG.UI.tipAttr('迎战的胜算') + '>' + ic('attack', 26) + '<b class="sg-num ' + (odd >= .5 ? 'up' : odd >= .3 ? 'mid' : 'down') + '">' + pc(odd) + '</b></span><span' + SG.UI.tipAttr('弃货脱身') + '>' + ic(KI[t.L.k], 26) + '<b class="sg-num down">−' + n0(val * Z.ship[s.k].drop) + '</b></span><span' + SG.UI.tipAttr('交买路钱') + '>' + ic('gold', 26) + '<b class="sg-num down">−' + n0(val * Sea.share(n)) + '</b></span>', w); return w;
  };
  // 两种船
  UI.ships = function (box, a, cur, trip, pick) {
    const f = me(), w = el('div', 'gr-ships', null, box); Z.ship.forEach((s, i) => { const ok = Sea.kinds(f, a).includes(i), t = trip(i), b = el('button', 'gr-ship' + (i === cur ? ' is-on' : '') + (ok && t ? '' : ' is-off'), Map.img(Map.ship(a, i), i ? 50 : 42) + '<span><b>' + s.name + '</b><small>' + ic('gr.g.ware', 18) + '<b class="sg-num">' + Sea.load(a, i) + '</b>' + (t ? ic('month', 18) + '<b class="sg-num">' + 2 * t.mon + '</b>' + (t.sea.P ? '<b class="gr-ship-p sg-num ' + (t.sea.P < .12 ? 'up' : t.sea.P < .3 ? 'mid' : 'down') + '">' + pc(t.sea.P) + '</b>' : '') : '') + '</small></span>' + (ok ? '' : ic('lock', 26)), w); b.type = 'button'; b.setAttribute('aria-pressed', i === cur ? 'true' : 'false');
      tip(b, '<b>' + s.name + '</b> · ' + ['轻快，海寇难追', '装得多、人手足；走得慢，海寇最爱'][i] + '<span class="gr-tip-r"><span>' + ic('gr.g.ware', 24) + '<b class="sg-num">' + Sea.load(a, i) + '</b></span><span>' + ic('gold', 24) + '<b class="sg-num">' + s.cost + '</b></span></span>' + (ok ? t ? '' : '<br>太远，走不到' : '<span class="gr-tip-w">' + esc(a.name) + '的港口升到二级，就能造大舶</span><br>点开去扩建')); b.addEventListener('click', () => { if (!ok) { const S = Scr.S; S.tab = 'city'; S.city = a.id; S.build = 'port'; S.call = null; S.win.tabs.set('city', true); sfx('ui-press-paper'); return Scr.redraw(); } if (t) pick(i); }); }); return w;
  };
  // 护送：无 / 护兵 / 武将随船
  UI.guards = function (box, a, cur, gen, trip, pick, swap) {
    const f = me(), M = Sea.mates(f, a), w = el('div', 'gr-guards', null, box), P = g => { const t = trip(g, M[0]); return t ? '<small class="sg-num ' + (t.sea.P < .12 ? 'up' : t.sea.P < .3 ? 'mid' : 'down') + '">' + pc(t.sea.P) + '</small>' : ''; }, one = (g, pic, name, sub, note, off) => { const b = el('button', 'gr-guard' + (cur === g ? ' is-on' : '') + (off ? ' is-off' : ''), pic + '<b>' + name + '</b><span>' + sub + (off ? '' : P(g)) + '</span>', w); b.type = 'button'; b.setAttribute('aria-pressed', cur === g ? 'true' : 'false'); tip(b, note); b.addEventListener('click', () => (off ? 0 : cur === g && g === 2 && M.length > 1 ? swap(M[(M.indexOf(gen) + 1) % M.length]) : pick(g, M[0]))); };
    one(0, ic('gr.ship', 46), '不带人', '', '省钱。遇上海寇时胜算最低。'); one(1, ic('shield', 46), '护兵', '<i>' + ic('gold', 18) + T.escortGold(f) + '</i>', '遇袭少四五成，迎战的胜算也高。');
    const x = cur === 2 && gen ? gen : M[0]; one(2, x ? face(x, 46) : ic('generals', 46), x ? esc(x.name) : '武将随船', x ? '<i>' + ic('war', 18) + Math.round(x.war) + '</i>' : '', x ? '武将亲自押船：遇袭最少，胜算看他的武力。来回这几个月他都在海上。' + (cur === 2 && M.length > 1 ? '<br>再点一下换人' : '') : '这座城里没有闲着的武将。', !x); return w;
  };
  // 陆路还是海路：两张并排，点一下就换
  UI.ways = function (box, land, sea, on, pick) {
    const w = el('div', 'gr-modes', null, box), top = land.v >= sea.v ? 0 : 1, best = T.pays(top ? sea : land) ? top : -1; [[land, ic('caravan', 58), '陆路'], [sea, Map.img(Map.ship(T.at(sea.a), sea.sea.k), 60), '海路']].forEach(([t, pic, n], i) => { const b = el('button', 'gr-mode' + (on === i ? ' is-on' : ''), pic + '<span><b>' + n + '</b><small>' + ic('gold', 20) + '<b class="sg-num' + (t.net > 0 ? '' : ' down') + '">' + (t.v > 0 ? '+' : '') + n0(t.v) + '</b>/月</small></span>' + (best === i ? '<i class="gr-best">' + ic('gr.star', 24) + '</i>' : ''), w); b.type = 'button'; b.setAttribute('aria-pressed', on === i ? 'true' : 'false'); tip(b, '<b>' + n + '</b><span class="gr-tip-r"><span>' + ic('month', 24) + '<b class="sg-num">' + 2 * t.mon + '</b></span><span>' + ic('gr.g.ware', 24) + '<b class="sg-num">' + nx(t.q) + '</b></span><span>' + ic('gold', 24) + '<b class="sg-num">' + (t.net > 0 ? '+' : '') + n0(t.net) + '</b></span><span>' + ic('gr.lair', 24) + '<b class="sg-num">' + pc(t.risk) + '</b></span></span>'); b.addEventListener('click', () => pick(t)); }); return w;
  };

  // ================================================================ 贼巢 --
  // 交给众将：当场见分晓
  const leave = k => { const f = me(), nm = Sea.haven(k).name, r = Sea.clear(f, k); if (!r.ok) return SG.UI.toast(r.why, { kind: 'deny', seal: '锁' }); UI.fresh = k; sfx('clash', .7); SG.UI.toast(esc(r.gens.map(x => x.name).join('、')) + '扫平了' + esc(nm) + '。' + chip('gold', '+' + n0(r.gold)) + ' ' + chip('troops', '−' + n0(r.lost)), { seal: '捷', face: r.gens[0] }); Scr.redraw(); };
  // 挑人出战：头像点亮的上场；一条胜算尺随着人选长短变色；亲自出战，或者派人去。海上的贼巢与山里的匪寨（js/growth-lair-ui.js）合用
  //   o = { key, pool, pick, room, full 坐满了怎么说, busy 出发时怎么说, hope(L), why(L), gold: [亲自, 派人], loss 派人折多少兵, easy 派人那一颗怎么写, easyWhy, foes 对面的人（先把头像画好）, tips: [亲自, 派人, 胜算], leave(), fight(L) }
  const HOPE = { good: ['稳操胜券', 'is-good'], even: ['旗鼓相当', 'is-even'], poor: ['胜算不大', 'is-poor'], lose: ['难以取胜', 'is-lose'] }; let pick = null, sail = 0;
  UI.muster = function (c, o) {
    if (!pick || pick.key !== o.key) { pick = { key: o.key, on: new Set(o.pick.map(x => x.id)) }; if (o.foes && SG.Portrait && SG.Portrait.preload) setTimeout(() => { try { SG.Portrait.preload(o.foes, { size: 176 }); } catch (e) { /* 到时再画 */ } }, 600); } const pool = o.pool.slice(0, 12), sel = () => pool.filter(x => pick.on.has(x.id)), Q = [], row = el('div', 'gr-hv-c', null, c);
    for (const x of pool) { const b = el('button', 'gr-hv-f', face(x, 43) + '<small class="sg-num">' + n0(x.troops) + '</small><i>' + ic('check', 22) + '</i>', row); b.type = 'button'; if (SG.UI.genTip) tip(b, SG.UI.genTip(x)); b.setAttribute('aria-label', x.name); b.addEventListener('click', () => { if (sail) return; if (pick.on.has(x.id)) pick.on.delete(x.id); else { if (sel().length >= o.room) return SG.UI.toast(o.full, { kind: 'deny' }); pick.on.add(x.id); } sfx('ui-tab', .8); draw(); }); Q.push([x, b]); }
    const bar = el('div', 'gr-hv-b', '<u><s></s></u><b class="sg-num"></b><em></em><span>' + ic('troops', 22) + '<b class="sg-num"></b></span>', c), two = el('div', 'gr-hv-2', null, c), go = SG.UI.button(two, '<span>亲自出战</span><small>' + ic('gold', 22) + '<b class="sg-num">+' + n0(o.gold[0]) + '</b></small>', async () => {
      const L = sel(), w = o.why(L); if (sail) return; if (w) return SG.UI.toast(w, { kind: 'deny', seal: '锁' }); sail = 1; go.setEnabled(o.busy); lazy.setEnabled(o.busy); sfx('horn', .7);
      try { await o.fight(L); } catch (e) { console.warn(e); sail = 0; SG.UI.toast('战场打不开，改由众将自己去。'); if (o.easyWhy) Scr.redraw(); else o.leave(); return; }
      sail = 0; pick = null; Scr.redraw(); if (SG.Shell && SG.Shell.refresh) SG.Shell.refresh();
    }, { kind: 'seal', className: 'gr-send' }), lazy = SG.UI.button(two, '<span>' + o.easy + '</span><small>' + ic('gold', 22) + '<b class="sg-num">+' + n0(o.gold[1]) + '</b></small>' + (o.loss ? '<small>' + ic('troops', 22) + '<b class="sg-num">−' + n0(o.loss) + '</b></small>' : ''), () => { if (!sail) o.leave(); }, { kind: 'paper' });
    tip(go, o.tips[0]); if (o.easyWhy) lazy.setEnabled(o.easyWhy); tip(lazy, o.easyWhy || o.tips[1]);
    const draw = () => { const L = sel(), men = L.reduce((m, x) => m + x.troops, 0), [q, w1] = o.hope(L), h = L.length ? HOPE[w1] : ['请选出战的武将', 'is-lose']; for (const [x, b] of Q) { b.classList.toggle('is-on', pick.on.has(x.id)); b.setAttribute('aria-pressed', pick.on.has(x.id)); } bar.className = 'gr-hv-b ' + h[1]; bar.querySelector('s').style.width = (q * 100).toFixed(1) + '%'; bar.querySelector('b').textContent = L.length ? pc(q) : ''; bar.querySelector('span b').textContent = n0(men); bar.querySelector('em').textContent = h[0]; go.setEnabled(o.why(L) || true); };
    tip(bar, o.tips[2]); draw();
  };
  const storm = (c, k, crew, h) => { const f = me(); UI.muster(c, { key: k + ':' + crew.a.id, foes: Sea.band(k), pool: crew.pool, pick: crew.pick, room: Sea.ROOM, full: '船上只坐得下 ' + Sea.ROOM + ' 位武将', busy: '扬帆出海', hope: L => Sea.hope(k, L), why: L => Sea.stormWhy(f, k, L), gold: [Sea.spoils(k, Sea.MORE), Sea.spoils(k)], loss: Sea.clearLoss(f, k), easy: '交给众将', easyWhy: Sea.clearWhy(f, k), leave: () => leave(k),
    tips: ['在岛上亲自指挥这一仗：财货多五成，武将得到战场经验，伤兵大多能带回来。', '不必亲自动手，一定能剿平。', '胜算看几位武将、武力、等级与兵力。指挥得当还能更高。'],
    async fight(L) { const nm = h.name, r = await SG.BattleRT.haven(k, crew.a, L); if (r.win) UI.fresh = k; sfx(r.win ? 'win' : 'lose', .8); SG.UI.toast(r.win ? '贼巢已破！' + esc(nm) + '从此太平。' + chip('gold', '+' + n0(r.gold)) + ' ' + chip('troops', '−' + n0(r.lost)) : esc(L[0].name) + '等人退回' + esc(crew.a.name) + '。' + chip('troops', '−' + n0(r.lost)) + (r.now < r.n ? '海寇也折了元气。' : ''), { seal: r.win ? '捷' : '退', face: L[0] }); } }); };
  UI.haven = function (box, k) {
    const f = me(), h = Sea.haven(k); if (!h) return; const n = Sea.threat(f, k).length, paid = Sea.paid(f, k);
    const top = el('div', 'gr-hv-top', null, box); el('div', 'gr-hv-p' + (UI.fresh === k ? ' is-fresh' : ''), Map.img(Map.haven(k, !h.n), 200) + (UI.fresh === k ? '<i class="gr-hv-s">' + Map.img('puff', 120) + Map.img('puff', 90) + '</i>' : ''), top); UI.fresh = null;
    el('div', 'gr-hv-h', '<b>' + esc(h.name) + '</b>' + (h.chief ? '<small>' + esc(h.chief) + '</small>' : '') + (h.n ? sails(k, h.n, 34) : '<small class="ok">太平 · 还有 ' + h.quiet + ' 个月</small>'), top); el('p', 'gr-hv-t', h.say, box); if (n) { const w = el('small', 'gr-hv-w', Map.img(Map.ship(G().citiesOf(f).find(Sea.port), 1), 34) + '<b class="sg-num">×' + n + '</b>', top.lastChild); tip(w, '我方有 ' + n + ' 条船要从这里过'); } if (!h.n) return;
    // 剿：点头像挑人；亲自出战（大按钮），或者交给众将
    const p = Sea.party(f, k), why = Sea.clearWhy(f, k), need = Sea.need(h.n), rt = !!(Sea.crew && SG.BattleRT && SG.BattleRT.on), crew = rt && Sea.crew(f, k), mine = crew && crew.pool.length && !(why && !/需有兵/.test(why)), c = el('div', 'gr-hv-a', '<div class="gr-hv-ah">' + ic('attack', 44) + '<span><b>出兵剿平</b><small>太平 ' + Z.calm + ' 个月</small></span>' + (mine ? '' : '<span class="gr-hv-g">' + ic('gold', 24) + '<b class="sg-num">+' + n0(Sea.spoils(k)) + '</b></span>') + '</div>', box);
    if (mine) storm(c, k, crew, h);
    else {
      if (p && p.gens.length) el('div', 'gr-hv-m', p.gens.map(x => '<span>' + face(x, 46) + '<small class="sg-num">' + n0(x.troops) + '</small></span>').join('') + '<span class="gr-hv-q ' + (p.ok ? 'up' : 'down') + '">' + ic('troops', 26) + '<b class="sg-num">' + n0(p.men) + '<small>/' + n0(need) + '</small></b></span>', c);
      const go = SG.UI.button(c, '<span>' + (p && p.ok ? '从' + esc(p.a.name) + '出海' : '出兵') + '</span>', () => leave(k), { kind: 'seal', className: 'gr-send' }); if (why) go.setEnabled(why);
    }
    if (why && !/需有兵/.test(why)) { const l = el('div', 'gr-note is-lock', ic('lock', 24) + esc(why), c); if (/港口/.test(why)) { const e = G().citiesOf(f).find(x => Sea.port(x) && Sea.reach(x.id, k) <= Z.near); if (e) SG.UI.button(l, '<span>扩建</span>', () => { const S = Scr.S; S.hv = null; S.tab = 'city'; S.city = e.id; S.build = 'port'; S.call = null; S.win.tabs.set('city', true); Scr.redraw(); }, { kind: 'paper', small: true }); } }
    // 买路钱
    const d = el('div', 'gr-hv-a is-pay', '<div class="gr-hv-ah">' + ic('gold', 44) + '<span><b>买路钱</b><small>' + (paid ? '还有 ' + paid + ' 个月' : Z.toll[2] + ' 个月不动我方的船') + '</small></span></div>', box).firstChild; if (!paid) { const w = Sea.payWhy(f, k), b = SG.UI.button(d, '<span>付 ' + n0(Sea.tollGold(k)) + ' 金</span>', () => { const r = Sea.pay(f, k); if (!r.ok) return SG.UI.toast(r.why, { kind: 'deny', seal: '锁' }); sfx('ui-coins'); SG.UI.toast(esc(h.name) + '收了钱，' + r.months + ' 个月不动我方的船。', { seal: '约' }); Scr.redraw(); }, { kind: 'paper', small: true }); if (w) b.setEnabled(w); tip(d, '海寇拿了钱会更壮大。已在路上的船也一并放过。'); }
  };

  // 案头与月报：还有船被围着
  if (SG.GrowthOrders) SG.GrowthOrders.needs.push(() => Sea.waiting().map(v => ({ id: 'raid' + v.id, w: 98, hot: true, icon: 'attack', title: Sea.haven(v.hit.h).name + '的海寇围住了商船', line: '', go: '拿主意', open: () => UI.raid(v) })));
  if (SG.Shell && SG.Shell.agendaSources) SG.Shell.agendaSources.push(g => { if (!Gr.on() || g.player < 0) return null; return Sea.waiting().map(v => ({ id: 'raid' + v.id, pri: 0, cls: 'warn', icon: 'attack', title: Sea.haven(v.hit.h).name + '的海寇围住了商船', line: '等你拿主意', go: '去看', open: () => UI.raid(v) })); });
  void KN; void D; SG.SeaUI = UI;
})();
