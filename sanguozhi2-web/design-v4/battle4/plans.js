'use strict';
/* ==========================================================================
   Twenty generals and one pair of hands: your army can follow a battle plan, the same ones the computer knows (foe.js for sieges, field.js for the open field; whoever
   holds a city has the mind of the garrison, siege.js).
     g.auto = 1      this general obeys the plan; an order from you and he listens only to you, key O gives him back
     S.plan0         which plan; 0 = nobody moves until you say so (on the wall of a city they still defend themselves)
     S.follow = 1    storming a city: only those with g.auto follow S.scheme
   Chosen on the start screen, changed in battle with the picture on the left. Also here: at most four portraits call from the edge of the picture,
   and engines of one kind share a picture.
   ========================================================================== */
(function () {
  const RT = window.RT, BP = window.BP, L = BP.L, G = RT.Game.prototype, H = RT.Hud.prototype, SC = RT.SCENES, $ = (q, e) => (e || document).querySelector(q), el = (h, c) => { const d = document.createElement('div'); d.innerHTML = h; const e = d.firstElementChild; if (c) c.append(e); return e; };
  const ME = { n: 0, pic: 'word', name: ['My orders', '亲自指挥'], what: ['Nobody moves until you say so', '无你号令，全军不动'] }, SET = { storm: [
    { n: 3, pic: 'climb', name: ['Storm', '强攻'], what: ['Everything goes in at once: arrows hit less while they are surprised', '冲车、云梯、攻城塔一齐上，攻其不备，箭伤大减'] },
    { n: 7, pic: 'treb', name: ['Breach', '破墙'], what: ['Stones open the weak wall, then everybody goes in', '先以飞石轰开薄弱城墙，再全军突入'] },
    { n: 8, pic: 'tower', name: ['Tower', '塔攻'], what: ['Archers in the tower sweep the wall, ram and ladders follow', '塔上弓手压制城头，冲车云梯随后'] },
    { n: 9, pic: 'hold', name: ['Siege', '围攻'], what: ['Guard the trebuchets until the gate is down and the garrison worn out', '护住投石车，轰开城门，守军疲惫而战力下降'] },
    ME
  ], defend: [
    { n: 1, pic: 'auto', name: ['Own way', '自行守城'], what: ['They hold gate and wall, ride out when it pays and fall back by themselves', '自行守门守城，伺机出击，势危则退'] }, ME
  ], field: [
    { n: 1, pic: 'drum', name: ['Hill', '夺坡'], what: ['First the hill with the drum, then down on the enemy', '先夺坡上战鼓，再居高而下'] },
    { n: 2, pic: 't-horse', name: ['Wings', '两翼'], what: ['Riders sweep round the sides and strike from behind, where blows hurt most', '骑兵迂回两翼，自背后突击，杀伤更重'] },
    { n: 3, pic: 't-spear', name: ['Ambush', '伏兵'], what: ['Some hide in the woods, the others draw the enemy past them', '伏兵于林，诱敌经过而击之'] },
    { n: 4, pic: 'village', name: ['Village', '据村'], what: ['Hold the village: its volunteers fill the ranks again and again', '据守村庄，乡民源源补充兵力'] }, ME
  ] }, storm = () => RT.scene === 'storm', key = () => (storm() ? 'rt-plan' : 'rt-plan-' + RT.scene), plans = () => { const P = SET[RT.scene] || SET.defend; return RT.scene === 'field' && RT.plansHere ? RT.plansHere(P) : P; }, kept = () => { const P = plans(), v = +BP.read(key(), RT.big ? P[0].n : 0); return P.some(p => p.n === v) ? v : P[0].n; }, of = n => plans().find(p => p.n === n) || plans()[0], own = S => S.gens.filter(g => g.side === RT.me);
  SC.storm.auto = 1; for (const k in SET) { const start = SC[k].start; SC[k].start = function (S) { start.call(this, S); const n = S.plan0 = kept(); if (k === 'storm') { S.follow = 1; S.scheme = n; S.fo = { log: [] }; } if (k === 'field' && n) (S.fplan = S.fplan || [])[RT.me] = n; for (const g of own(S)) { g.auto = n ? 1 : k === 'defend' && g.wall ? 1 : 0; g.pl0 = 1; } }; }
  // another plan in the middle of the battle: whoever is on his own takes it up; if nobody is, everybody does
  G.follow = function (n) {
    const S = this.S, A = own(S), on = S.plan0 && A.some(g => g.auto); S.plan0 = n; if (storm()) { S.scheme = n; S.fo = { log: [], a: S.ways.some(w => w.broke) || S.units.some(u => u.on && !u.side && (u.lay || u.x > S.W.wallX - 2)) ? 1 : 0 }; } else if (S.F && n) { (S.fplan = S.fplan || [])[RT.me] = n; const m = S.F.mind[RT.me]; if (m) { m.plan = n; m.trap = m.role = null; } }
    for (const g of A) { const was = g.auto; g.auto = n ? on ? g.auto : 1 : RT.scene === 'defend' && g.wall ? 1 : 0; if (n && !was && g.auto) S.forget(g.list); } BP.save(key(), n); const h = this.hud; if (h) { h.dirty = 1; h.say(n ? RT.scene === 'defend' ? L('They act on their own judgement', '由其自行决断') : L('The plan: ' + of(n).name[0], '战法：' + of(n).name[1]) : L('They wait for your orders', '听你号令')); } BP.sfx('horn', 1, 0.35);
  };
  const command = G.command; G.command = function (o) { if (o.t === 'auto' && storm() && !this.S.scheme) { this.S.scheme = this.S.plan0 = 3; this.S.fo = { log: [], a: 1 }; } return command.call(this, o); };

  // ================================================================ start screen ==
  const row = (now, fn) => { const r = el(`<div class="plans">${plans().map(p => `<button data-p="${p.n}">${RT.pic(p.pic)}<em>${L(...p.name)}</em></button>`).join('')}</div>`), on = () => r.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.p === now())); r.querySelectorAll('button').forEach(b => (b.onclick = () => { fn(+b.dataset.p); on(); })); on(); return r; };
  const menu = H.menu; H.menu = function (first) {
    menu.call(this, first); if (!first || !SET[RT.scene]) return; const s = $('#screen'), h = [...s.querySelectorAll('.hard')].pop(), g = this.G; if (!h) return; s.firstElementChild.classList.add('full'); const z = $('.hard.size', s); if (z && z.nextElementSibling && z.nextElementSibling.matches('.hard')) { const w = el('<div class="pair"></div>'); z.before(w); w.append(w.nextElementSibling, w.nextElementSibling.nextElementSibling); } const box = el(`<div class="planrow"><span>${L('Your generals', '众将')}</span><div></div><p></p></div>`), say = () => ($('p', box).textContent = L(...of(kept()).what)); h.after(box); $('div', box).replaceWith(row(kept, n => { BP.save(key(), n); BP.sfx('click', 1, 0.4); g.fresh(); say(); })); say();
  };

  // ================================================================ in battle ==
  const fresh = H.fresh; H.fresh = function () {
    fresh.call(this); this.pl = null; const C = $('.engs'), g = this.G, pick = $('.pick'); if (pick) pick.remove();
    // one picture for all engines of a kind: a click chooses them all, T goes from one to the next
    this.eg = []; if (document.body.classList.contains('legion')) for (const k of ['ladder', 'tower', 'treb', 'ram']) { const Q = (this.ec || []).filter(([e]) => e.k === k); if (Q.length < 2) continue; for (const [, b] of Q.slice(1)) b.style.display = 'none'; const b = el(`<button class="kind">${RT.pic(k)}<b></b><i>${Q.map(() => '<u></u>').join('')}</i></button>`); Q[0][1].before(b); Q[0][1].style.display = 'none'; let last = 0; b.onclick = ev => { const E = Q.map(q => q[0]).filter(e => g.S.eng[e.i].st !== 'dead'), t = performance.now(); if (!E.length) return; g.select(g.crewOf(E), ev.shiftKey); if (!g.sel.size) g.selectEngine(E[0]); if (t - last < 350) g.goto(E[0].x, E[0].z); last = t; BP.sfx('click', 1, 0.4); }; b.dataset.tip = Q[0][1].dataset.tip; b.dataset.key = 'T'; this.eg.push([Q, b]); }
    if (!SET[RT.scene] || !C) return; const b = this.pl = el('<button class="cty plan"></button>'); C.prepend(b); b.dataset.tip = L('Battle plan', '战法'); b.onclick = () => { const q = $('.pick'); if (q) { q.remove(); return; } const p = el('<div class="pick"></div>', this.root); p.append(row(() => (own(g.S).some(q => q.auto) ? g.S.plan0 : 0), n => { g.follow(n); p.remove(); })); p.querySelectorAll('button').forEach((q, i) => { q.dataset.tip = L(...plans()[i].name); q.dataset.sub = L(...plans()[i].what); }); const r = b.getBoundingClientRect(); p.style.left = Math.max(8, Math.min(r.left, innerWidth - p.offsetWidth - 8)) + 'px'; p.style.top = (r.top > innerHeight / 2 ? r.top - p.offsetHeight - 8 : r.bottom + 8) + 'px'; this.tip(''); BP.sfx('click', 1, 0.4); };
    b.addEventListener('pointerover', e => { if ($('.pick')) e.stopPropagation(); });
  };
  const slow = H.slow; H.slow = function () {
    slow.call(this); const g = this.G, S = g.S; if (S.plan0) for (const q of S.gens) if (q.side === RT.me && !q.pl0) { q.pl0 = 1; q.auto = 1; }     // who arrives later takes up the plan
    if (this.pl) { const n = own(S).some(q => q.auto && !q.wall && S.units[q.lead].on) ? S.plan0 : 0, p = of(n); if (this.pl._n !== n) { this.pl._n = n; this.pl.innerHTML = RT.pic(p.pic); this.pl.dataset.sub = L(...p.what) + '<br>' + L('Click for another one. Whoever gets an order from you leaves the plan, O brings him back', '点击更换。受你号令者脱离战法，按 O 归队'); } }
    if (this.eg && this.eg.length) { const E = g.engs(); for (const [Q, b] of this.eg) { const A = Q.filter(([e]) => e.st !== 'dead'); RT.cls(b, 'dead', !A.length); RT.cls(b, 'on', Q.some(([e]) => E.includes(e))); RT.cls(b, 'burn', Q.some(([e]) => e.burn)); const t = A.length ? '×' + A.length : ''; if (b._t !== t) { b._t = t; $('b', b).textContent = t; } b.dataset.sub = (A.length ? L(`${A.filter(([e]) => e.tot).length} of ${A.length} manned`, `${A.length} 架，${A.filter(([e]) => e.tot).length} 架有人操作`) : L('Destroyed', '已损毁')) + '<br>' + L('Click: all of them. T: one after the other', '点击：全选。T：逐个选择'); b.querySelectorAll('u').forEach((u, k) => { const q = Q[k][0], c = q.st === 'dead' ? 'x' : q.tot ? 'f' : ''; if (u.className !== c) u.className = c; }); } }
  };
  addEventListener('pointerdown', e => { const q = $('.pick'); if (q && !e.target.closest('.pick,.plan')) q.remove(); }, true);

  // ================================================================ calls ==
  // twenty generals under fire: only the four in the worst trouble call from the edge; whoever calls keeps his place for a while
  const calls = H.calls; H.calls = function () {
    calls.call(this); if (!this.cl || this.G.S.gens.length < 24) return; const Q = []; for (const [g, q] of this.cl) if (q.el) Q.push([(q.heat || 0) * (g.auto ? 0.6 : 1) + (q.seen ? 900 : 0), q]); Q.sort((a, b) => b[0] - a[0]); Q.forEach(([, q], i) => { q.seen = i < 4; RT.sty(q.el, 'display', i < 4 ? '' : 'none'); });
  };
  // names and bars over the heads never lie on the pictures at the top: the drawing layer is wiped clean there
  const over = H.over2d; H.over2d = function () { over.call(this); if (this.G.menu) return; const g = this.g; for (const e of document.querySelectorAll('.goal, .duel')) { const r = RT.spot(e); if (r.width) g.clearRect(r.left - 2, r.top - 2, r.width + 4, r.height + 4); } };
})();
