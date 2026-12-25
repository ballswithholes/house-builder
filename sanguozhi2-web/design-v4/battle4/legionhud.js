'use strict';
/* ==========================================================================
   Great battles on the screen: twenty generals in a bar one still takes in at a glance. Small portraits, sorted by troop, one picture a troop that chooses all of them (keys 1 to 4).
   Also: the choice of 5 or 20 generals a side on the start screen, a wider look at the field, pictures and words for the skills one general shares with another (legion.js).
   ========================================================================== */
(function () {
  const RT = window.RT, BP = window.BP, L = BP.L, G = RT.Game.prototype, H = RT.Hud.prototype, K = RT.SKILLS, $ = (q, e) => (e || document).querySelector(q), el = (h, c) => { const d = document.createElement('div'); d.innerHTML = h; const e = d.firstElementChild; if (c) c.append(e); return e; };
  // the picture of a skill hangs with whom it comes from
  const pic = RT.pic; RT.pic = (k, c) => { const m = /^([a-z]+)([0-3])$/.exec(k), q = m && RT.MIX[m[1]]; return pic(q ? q[+m[2]] + m[2] : k, c); };
  for (const id in RT.MIX) RT.DOES[id] = RT.MIX[id].map((q, i) => RT.DOES[q][i]);

  // ================================================================ five or twenty ==
  const near = {}; const levy = RT.levy; RT.levy = () => { for (const k in RT.SCENES) { const h = RT.SCENES[k].home; if (near[k] === undefined) near[k] = h.d; h.d = near[k] * (RT.big ? 1.36 : 1); } return levy(); }; RT.levy();
  const menu = H.menu; H.menu = function (first) {
    RT.levy(); menu.call(this, first); if (!first) return; const s = $('#screen'), g = this.G, h = $('.hard', s); if (!h) return; const row = el(`<div class="hard size"><span>${L('Each side has', '每方出战')}</span><div class="seg"><button data-n="0">${L('5 generals', '五将')}</button><button data-n="1">${L('20 generals', '二十将')}</button></div></div>`); h.before(row); const on = () => row.querySelectorAll('[data-n]').forEach(q => q.classList.toggle('on', +q.dataset.n === (RT.big ? 1 : 0))); on();
    row.querySelectorAll('[data-n]').forEach(q => (q.onclick = () => { if (+q.dataset.n === (RT.big ? 1 : 0)) return; RT.big = +q.dataset.n; BP.save('rt-big', RT.big); BP.sfx('click', 1, 0.4); g.fresh(); Object.assign(g.g, RT.scn().home); this.menu(1); }));
  };

  // ================================================================ the bar ==
  const T = { shield: ['Shields', '刀盾'], horse: ['Horse', '骑兵'], spear: ['Spears', '枪兵'], bow: ['Bows', '弓兵'] }, ORD = Object.keys(T);
  const cards = H.cards; H.cards = function () {
    cards.call(this); const g = this.G, S = g.S, C = $('.cards'), many = this.cd.length > 9; C.classList.toggle('many', many); document.body.classList.toggle('legion', many); this.sq = []; if (!many) return;
    const old = this.sqn === S; this.sqn = S; if (!old) g.groups = {}; const box = el('<div class="squads"></div>'); $('.cue', C).after(box); let n = 0;
    for (const t of ORD) {
      const L1 = this.cd.filter(([q]) => q.troop === t); if (!L1.length) continue; n++; const ids = () => S.gens.filter(q => !RT.vs(q.side) && q.troop === t).flatMap(q => q.list), sq = el(`<div class="squad"><button class="all">${pic('t-' + t)}<kbd>${n}</kbd></button></div>`, box), b = $('.all', sq); b.dataset.tip = L('All ', '全部') + L(...T[t]); b.dataset.key = n; g.groups[n] = ids(); let last = 0;
      b.onclick = e => { const now = performance.now(); g.select(ids(), e.shiftKey); if (now - last < 350) this.jump(ids()); last = now; BP.sfx('click', 1, 0.4); }; for (const [, c] of L1) { sq.append(c); const k = $('kbd', c); if (k) k.remove(); } this.sq.push([sq, L1]);
    }
    this.crewT = this.cd.filter(([q]) => !ORD.includes(q.troop)); for (const [q, c] of this.crewT) { c.classList.add('mini'); box.append(c); const k = $('kbd', c); if (k) k.remove(); g.groups[++n] = q.list.slice(); }
    for (const b of C.querySelectorAll('.more')) b.remove();
  };
  // the engineers stand with their engines
  const fresh = H.fresh; H.fresh = function () { fresh.call(this); const E = $('.engs'); if (this.crewT && this.sq && this.sq.length && E) for (const [, c] of this.crewT) E.append(c); };
  // the bar makes room for the panel on the right
  const slow = H.slow; H.slow = function () { slow.call(this); if (this.sq && this.sq.length) $('.cards').classList.toggle('tight', $('.right').classList.contains('on')); };
  // nobody may bring more than twenty
  const re = G.reinforce; G.reinforce = function (side) { if (this.S.gens.filter(g => g.side === side && g.sk).length >= RT.MOST) { this.hud.say(L('Twenty generals are the most', '每方最多二十名武将')); return this.S.gens.find(g => g.side === side); } return re.call(this, side); };
})();
