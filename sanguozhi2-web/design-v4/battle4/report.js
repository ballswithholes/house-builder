'use strict';
/* ==========================================================================
   After the battle: what everybody did, the experience it brings, and the lessons.
     G.end      pays the experience (RT.spoils) into the player's own generals, kept in the browser. Trials at a fixed level count for them too
     H.result   the report: each general with his picture, his deeds, a bar that fills
     H.school   a general who has risen steps forward and learns: four skills, what the next rank brings, keys 1 to 4. Also reached before a battle ("My generals")
   Levels never change during a battle, so nobody has to stop fighting to choose.
   ========================================================================== */
(function () {
  const RT = window.RT, BP = window.BP, L = BP.L, { max, min, round, random } = Math, G = RT.Game.prototype, H = RT.Hud.prototype, K = RT.SKILLS, LV = RT.LV, B = RT.levels, $ = (q, e) => (e || document).querySelector(q), $$ = (q, e) => [...(e || document).querySelectorAll(q)], el = (h, c) => { const d = document.createElement('div'); d.innerHTML = h; const e = d.firstElementChild; if (c) c.append(e); return e; };
  const title = id => L(RT.HEROES[id].en, RT.HEROES[id].zh), art = id => `background-image:url(${BP.root}art/ch/${id}-f.webp)`, open = k => LV.left(k) > 0 && [0, 1, 2, 3].some(i => LV.can(k, i)), nf = n => round(n).toLocaleString();

  // ================================================================ the pay ==
  const end = G.end; G.end = function (win) {
    if (!this.over) { const S = this.S; this.pay = S.gens.filter(g => !RT.vs(g.side) && g.sk).map(g => { const k = B.page(g.id), o = RT.spoils(S, g, g.sk.lv), x0 = k.xp, l0 = k.lv; k.xp = min(LV.xp(LV.max), k.xp + o.xp); k.lv = LV.of(k.xp); B.keep(k); return { id: g.id, o, x0, l0, x1: k.xp, l1: k.lv }; }); }
    end.call(this, win);
  };

  // ================================================================ the report ==
  H.result = function (win) {
    const G = this.G, S = G.S, s = $('#screen'), me = RT.me, won = win === me, P = G.pay || [], lost = q => RT.account(S)[q].lost, best = P.reduce((a, p) => (!a || p.o.men + p.o.gens * 4 > a.o.men + a.o.gens * 4 ? p : a), null), why = RT.why(S); G.menu = 1;
    s.className = 'on end rep' + (won ? ' won' : ' lost') + (P.length > 8 ? ' many20' : ''); s.innerHTML = `<div class="sheet"><img class="bg" src="${RT.PIX || ''}icons/scene-${RT.scene}.webp" alt=""><h1>${L(...RT.scn()[won ? 'won' : 'lost'])}</h1><p>${why ? why + ' · ' : ''}${Math.floor(S.t / 60)}:${String(Math.floor(S.t % 60)).padStart(2, '0')}</p>
<div class="toll"><b>${lost(me) >= 50 ? nf(lost(me)) : 0}</b><em>${L('men lost', '我军折损')}</em><i>${RT.pic('amove')}</i><em>${L('enemies beaten', '歼敌')}</em><b>${nf(lost(1 - me))}</b></div>
<div class="merits${P.length > 8 ? ' many' : ''}">${P.map((p, n) => `<button class="merit${best === p && p.o.men ? ' best' : ''}" data-n="${n}" style="--n:${n}"><i class="art" style="${art(p.id)}"></i><b class="lv">${p.l0}</b><b class="nm">${title(p.id)}</b><span class="deeds"><u>${RT.pic('amove')}${nf(p.o.men * 1000)}</u>${p.o.duels ? `<u class="g">${RT.pic('duel')}${p.o.duels}</u>` : ''}${p.o.gens - p.o.duels > 0 ? `<u>${RT.pic('captain')}${p.o.gens - p.o.duels}</u>` : ''}</span><i class="xb"><s style="width:${LV.part(p.x0) * 100}%"></s></i><em>+<q>0</q></em>${best === p && p.o.men ? `<span class="rib">${L('Hero of the battle', '首功')}</span>` : ''}</button>`).join('')}</div><div class="row"></div></div>`;
    $$('.merit', s).forEach(c => { const p = P[+c.dataset.n], o = p.o; c.dataset.tip = title(p.id); c.dataset.sub = [[o.won ? L('Victory', '胜利') : L('Defeat', '战败'), o.was], [L('Struck down by his troops', '本部歼敌'), o.forMen], [L('Generals beaten', '击败敌将'), o.forGens], [L('Beaten in a duel', '单挑取胜'), o.forDuels]].filter(q => q[1]).map(q => `${q[0]} <b class="n">+${nf(q[1])}</b>`).join('<br>') + (abs1(o.f) ? `<br>${o.f > 1 ? L('Stronger enemy', '敌强我弱') : L('Weaker enemy', '敌弱我强')} ×${o.f.toFixed(1)}` : ''); c.onclick = () => { if (open(B.page(p.id))) this.school(P.map(q => q.id), p.id, () => this.result2(P)); }; });
    this.result2(P); const T0 = performance.now(), T = this.G.manual ? 1 : 1500, step = () => { if (!s.classList.contains('rep')) return; const t = min(1, max(0, performance.now() - T0 - (T > 1 ? 650 : 0)) / T), e = 1 - (1 - t) * (1 - t); $$('.merit', s).forEach(c => { const p = P[+c.dataset.n], x = p.x0 + (p.x1 - p.x0) * e, l = LV.of(x); $('q', c).textContent = nf(p.o.xp * e); $('.xb s', c).style.width = LV.part(x) * 100 + '%'; const b = $('.lv', c); if (+b.textContent !== l) { b.textContent = l; c.classList.remove('rise'); void c.offsetWidth; c.classList.add('rise', 'up'); BP.snd.play('great', 0.7); } }); if (t < 1) requestAnimationFrame(step); }; step();
  };
  const abs1 = f => Math.abs(f - 1) > 0.04;
  // what is still to be learned, and the way on
  H.result2 = function (P) {
    const G = this.G, s = $('#screen'), r = $('.sheet > .row', s), A = P.filter(p => open(B.page(p.id))), n = A.reduce((a, p) => a + LV.left(B.page(p.id)), 0); if (!r) return; s.classList.add('on'); r.innerHTML = '';
    if (n) { const b = el(`<button class="btn big hotb"><span>${L('Choose skills', '修习技能')}${n > 1 ? ' ×' + n : ''}</span></button>`, r); b.onclick = () => this.school(P.map(q => q.id), A[0].id, () => this.result2(P)); }
    const a = el(`<button class="btn${n ? ' soft' : ' big'}">${L('Again', '再来一次')}</button>`, r), o = el(`<button class="btn soft">${L('Another battle', '另选战场')}</button>`, r); a.onclick = () => { G.menu = 0; G.cheer = 0; s.className = ''; G.fresh(); Object.assign(G.g, RT.scn().home); G.setMode(G.mode); }; o.onclick = () => { G.cheer = 0; G.fresh(); this.menu(1); };
    $$('.merit', s).forEach(c => c.classList.toggle('pt', open(B.page(P[+c.dataset.n].id))));
  };

  // ================================================================ the lessons ==
  const pct = (k, v) => v < 1.5 && (k === 'a' || k === 'b' || k === 'c' || k === 'e'), num = (k, v) => (pct(k, v) ? round(v * 100) + ' %' : v < 10 && v % 1 ? v.toFixed(1) : nf(v));
  // the skill as it is with the next rank: at rank five the ultimate is another one
  const next = (id, i, r) => { const s = K[id].s[i]; return i === 3 && r > 3 && s.evo || s; };
  const text = (id, i, r) => { const s = next(id, i, r), full = r > 4, a = r ? RT.skVal(s, r) : null, b = full ? a : RT.skVal(s, r + 1), same = s === K[id].s[i], was = (k, u) => (a && !full && same && num(k, a[k]) !== num(k, b[k]) ? `<s>${num(k, a[k])}</s>` : '') + `<b>${num(k, b[k])}</b>`, cd = s.cd ? s.cd[full ? 4 : r] : 0, c0 = s.cd && r && !full && same ? s.cd[r - 1] : 0; return `<p>${L(...s.t).replace(/\{(\w)\}/g, (_, k) => was(k))}</p>${cd ? `<p class="cd">${L('every ', '每 ')}${c0 && c0 !== cd ? `<s>${round(c0 * 10) / 10}</s>` : ''}<b>${round(cd * 10) / 10}</b>${L(' s', ' 秒')}</p>` : ''}`; };
  H.school = function (ids, at, done) {
    let q = $('#school'); if (q) q.remove(); q = el('<div id="school"></div>', document.body); let id = at || ids[0], busy = 0; const G = this.G, leave = () => { q.classList.add('off'); setTimeout(() => q.remove(), 260); removeEventListener('keydown', key, true); cancelAnimationFrame(raf); this.tip(''); if (done) done(); };
    // an evolved ultimate burns at the edge of its card
    const H1 = new RT.Hearth(q, '.les.evo', { r: 0.06, s: 1.35 }); let raf = 0, t0 = performance.now(); const burn = t => { raf = requestAnimationFrame(burn); H1.draw(min(0.05, max(0, t - t0) / 1000)); t0 = t; }; raf = requestAnimationFrame(burn);
    const draw = pop => {
      const k = B.page(id), n = open(k) ? LV.left(k) : 0; q.innerHTML = `<div class="sch"><div class="strip${ids.length > 8 ? ' many' : ''}">${ids.map(d => { const p = B.page(d); return `<button data-id="${d}" class="${d === id ? 'on' : ''}"><i style="${this.face(d)}"></i><b>${p.lv}</b>${open(p) ? '<u>+</u>' : ''}</button>`; }).join('')}</div>
<div class="body"><div class="fig"><i style="${art(id)}"></i><h2>${title(id)}</h2><span><b>${L('Level ', '')}${k.lv}${L('', ' 级')}</b><i class="xb"><s style="width:${LV.part(k.xp) * 100}%"></s></i></span></div>
<div class="less"><h3>${n ? L(n > 1 ? `Choose ${n} skills to raise` : 'Choose a skill to raise', n > 1 ? `可提升 ${n} 次技能` : '选择一项技能提升') : L('Everything learned for now', '暂无可提升的技能')}</h3><div class="four">${[0, 1, 2, 3].map(i => { const r = k.r[i], can = n && LV.can(k, i), s = next(id, i, r), ev = i === 3 && r > 3 || i === 3 && r === 4; return `<button class="les k${s.k}${can ? ' can' : ''}${ev && (r > 4 || can) && s !== K[id].s[3] ? ' evo' : ''}${pop === i ? ' got' : ''}" data-i="${i}"><span class="ic">${RT.pic(id + i)}${can ? `<kbd>${i + 1}</kbd>` : ''}</span><span class="tx"><b>${L(...s.n)}</b><em class="kind k${s.k}">${{ a: L('works by itself', '自动施放'), p: L('always works', '被动'), u: L('ultimate, key R', '绝技 · R') }[s.k]}</em>${text(id, i, r)}</span><span class="pp"><i class="rp">${[0, 1, 2, 3, 4].map(j => `<u class="${j < r ? 'f' : j === r && can ? 'n' : ''}"></u>`).join('')}</i><em>${r > 4 ? s.evolved ? L('Evolved', '已化境') : L('Highest rank', '已满级') : can && s.evolved ? L('Evolve', '化境') : can ? L(`Rank ${r + 1}`, `升至 ${r + 1} 级`) : LV.from(i, r) > k.lv ? L(`from level ${LV.from(i, r)}`, `${LV.from(i, r)} 级开启`) : L(`Rank ${r}`, `${r} 级`)}</em></span>${pop === i ? '<span class="sparks">' + Array.from({ length: 14 }, (_, j) => `<i style="--a:${j * 26 + random() * 14}deg;--d:${4 + random() * 5}"></i>`).join('') + '</span>' : ''}</button>`; }).join('')}</div>
<div class="row">${n ? `<button class="btn soft" data-k="auto">${L('Choose for me', '自动选择')}</button>` : ''}${ids.filter(d => open(B.page(d))).length > 1 ? `<button class="btn soft" data-k="all">${L('Choose for everybody', '全员自动')}</button>` : ''}${k.r.some(Boolean) ? `<button class="btn soft" data-k="anew">${L('Learn anew', '重新修习')}</button>` : ''}<button class="btn big" data-k="ok">${n ? L('Later', '稍后') : L('Done', '完成')}</button></div></div></div></div>`;
      H1.box = $('.four', q); H1.at = 0; $$('.strip button', q).forEach(b => (b.onclick = () => { id = b.dataset.id; BP.sfx('page', 1, 0.5); draw(); })); $$('.les', q).forEach(b => (b.onclick = () => learn(+b.dataset.i)));
      $('[data-k=ok]', q).onclick = leave; const a = $('[data-k=auto]', q), c = $('[data-k=anew]', q), w = $('[data-k=all]', q); if (w) w.onclick = () => { for (const d of ids) { const k = B.page(d); if (open(k)) { LV.spend(k, d); B.keep(k); } } BP.snd.play('great', 0.9); draw(); }; if (a) a.onclick = () => { const k = B.page(id); LV.spend(k, id); B.keep(k); BP.snd.play('great', 0.7); draw(); go(); }; if (c) c.onclick = () => { const k = B.page(id); k.r = [0, 0, 0, 0]; B.keep(k); BP.sfx('page', 1); draw(); };
    };
    // the next one who has something to learn
    const go = () => { const d = ids.find(d => open(B.page(d))); if (open(B.page(id))) return; busy = 1; setTimeout(() => { busy = 0; if (!q.isConnected || q.classList.contains('off')) return; if (d) { id = d; q.classList.remove('turn'); void q.offsetWidth; q.classList.add('turn'); draw(); } }, 950); };
    const learn = i => { if (busy) return; const k = B.page(id); if (!LV.can(k, i)) { const b = $$('.les', q)[i]; b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); return; } k.r[i]++; B.keep(k); const ev = i === 3 && k.r[3] > 4; BP.snd.play(ev ? 'ult' : 'spark', 1); if (ev) BP.snd.play('great', 1); draw(i); go(); };
    const key = e => { if (e.ctrlKey || e.metaKey) return; const i = +e.key - 1; if (i >= 0 && i < 4) learn(i); else if (e.code === 'Escape' || e.code === 'Enter' || e.code === 'Space') leave(); else return; e.preventDefault(); e.stopImmediatePropagation(); }; addEventListener('keydown', key, true); draw(); requestAnimationFrame(() => q.classList.add('on')); G.menu = 1;
  };

  // ================================================================ before a battle: my generals ==
  const menu = H.menu; H.menu = function (first) {
    menu.call(this, first); if (!first) return; const G = this.G, row = $('.lvs', $('#screen')), A = RT.ARMY[RT.me].map(q => q[0]).filter(id => K[id]); if (!row) return; const b = el(`<button class="myskill">${A.slice(0, 5).map(id => `<i style="${this.face(id)}"></i>`).join('')}<b>${L('Skills', '技能')}</b>${A.some(id => open(B.page(id))) ? '<u>+</u>' : ''}</button>`, row); b.onclick = () => { BP.sfx('click', 1, 0.4); this.school(A, (A.find(id => open(B.page(id))) || A[0]), () => { G.fresh(); this.menu(1); }); };
  };
})();
