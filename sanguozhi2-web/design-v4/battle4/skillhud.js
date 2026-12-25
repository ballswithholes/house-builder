'use strict';
/* ==========================================================================
   Storm the City - the generals' skills in the hands of the player.
     panel       the four skills of the chosen general: picture, ranks, time until ready, a "+" when a point can be spent; several generals chosen: all their ultimates
     R           holds the ultimates of all chosen generals over the field (the ground shows where they will strike), letting go casts them all; a short press does it at once
     cards       level, a sign for open points, the ultimate that is ready (a click casts it)
     levels      stay from battle to battle in this browser (RT.book); the start screen may set another level for both sides
   Adds to RT.Game and RT.Hud. The rules are in skills.js, what one sees on the field in skillfx.js.
   ========================================================================== */
(function () {
  const RT = window.RT, BP = window.BP, L = BP.L, { clamp } = BP, { sin, cos, PI, max, min, ceil, round, hypot } = Math, G = RT.Game.prototype, H = RT.Hud.prototype, K = RT.SKILLS, LV = RT.LV, F = BP.FXT, $ = (q, e) => (e || document).querySelector(q), el = (h, c) => { const d = document.createElement('div'); d.innerHTML = h; const e = d.firstElementChild; if (c) c.append(e); return e; };

  // ================================================================ what is kept from battle to battle ==
  const KEEP = 'rt-gens', LEVEL = 'rt-level', AUTO = 'rt-points', MIN = 1;
  const book = () => { const b = BP.read(KEEP, null); if (!b || typeof b !== 'object') return {}; const o = {}; for (const id in b) { const q = b[id]; if (!K[id] || !q || !(q.xp >= 0) || !Array.isArray(q.r) || q.r.length !== 4) continue; const k = { xp: +q.xp, lv: LV.of(+q.xp), r: q.r.map(v => clamp(v | 0, 0, 5)) }; if (LV.left(k) < 0 || k.r.some((r, i) => r && k.lv < LV.from(i, r - 1))) k.r = [0, 0, 0, 0]; o[id] = { xp: k.xp, r: k.r }; } return o; };
  const keep = S => { if (RT.pick || !S || S.t < 1) return; const b = book(); for (const g of S.gens) if (!RT.vs(g.side) && g.sk) b[g.id] = { xp: Math.floor(g.sk.xp), r: g.sk.r.slice() }; BP.save(KEEP, b); };
  // the level both sides start with: my own generals as they are (and the enemy just as strong), or the one chosen
  const prepare = () => { const v = +BP.read(LEVEL, 0); RT.pick = v >= MIN && v <= LV.max ? v : 0; if (RT.pick) { RT.level = RT.pick; RT.book = null; return; } const b = RT.book = book(), A = RT.ARMY[RT.me].map(q => q[0]).filter(id => K[id]), l = A.map(id => (b[id] ? LV.of(b[id].xp) : LV.start)); RT.level = clamp(round(l.reduce((a, v) => a + v, 0) / l.length), 1, LV.max); for (const id of A) if (!b[id]) b[id] = { xp: LV.xp(LV.start), r: LV.spend({ lv: LV.start, r: [0, 0, 0, 0] }, id).r }; };
  const fresh = G.fresh; G.fresh = function () { if (this.S && this.S.t > 5) keep(this.S); prepare(); fresh.call(this); const S = this.S; S.auto[RT.me] = 0; for (const g of S.gens) if (!RT.vs(g.side) && g.sk) g.sk.auto = +BP.read(AUTO, 0); this.lv0 = {}; for (const g of S.gens) if (!RT.vs(g.side) && g.sk) this.lv0[g.id] = g.sk.lv; if (this.hud) this.hud.dirty = 1; };
  const more = G.reinforce; G.reinforce = function (side) { const g = more.call(this, side); if (side === RT.me && g.sk) { g.sk.auto = +BP.read(AUTO, 0); this.lv0[g.id] = g.sk.lv; } return g; };
  const end = G.end; G.end = function (win) { if (!this.over) keep(this.S); end.call(this, win); }; addEventListener('pagehide', () => { if (RT.game && RT.game.S && RT.game.S.t > 5) keep(RT.game.S); });

  // ================================================================ words ==
  const pct = k => k === 'a' || k === 'b' || k === 'c', num = (k, v) => (pct(k) ? round(v * 100) + ' %' : v < 10 && v % 1 ? v.toFixed(1) : round(v).toLocaleString()), lock = (k, i) => (LV.left(k) >= 0 && k.r[i] < 5 ? LV.from(i, k.r[i]) : 0);
  // the text of a skill with the numbers of this rank, and in green those of the next one
  const words = (id, i, k) => {
    const s = K[id].s[i], r = k.r[i], a = RT.skVal(s, max(1, r)), b = r && r < 5 ? RT.skVal(s, r + 1) : null, t = L(...s.t).replace(/\{(\w)\}/g, (_, n) => `<b class="n">${num(n, a[n])}</b>${b && b[n] !== a[n] ? `<b class="n2">${num(n, b[n])}</b>` : ''}`), cd = s.cd ? `<em class="cd">${L('every ', '每 ')}<b class="n">${round(s.cd[max(0, r - 1)] * 10) / 10}</b>${b && s.cd[r] !== s.cd[r - 1] ? `<b class="n2">${round(s.cd[r] * 10) / 10}</b>` : ''}${L(' s', ' 秒')}</em>` : '', from = lock(k, i);
    return `<span class="kind k${s.k}">${{ a: L('by itself', '自动施放'), p: L('always', '被动'), u: L('ultimate', '绝技') }[s.k]}</span>${cd}</p><p>${t}</p><p class="rk">${r < 5 ? (LV.can(k, i) ? `<b class="can">${L('Click + for the next rank', '点击 + 提升一级')}</b>` : k.lv < from ? L(`Rank ${r + 1} from level ${from}`, `第 ${r + 1} 级需武将 ${from} 级`) : L(`Rank ${r} of 5`, `${r} / 5 级`)) : L('Highest rank', '已满级')}`; };

  // ================================================================ the panel ==
  const build = H.build; H.build = function () {
    const I = RT.ICONS_SK, r = document.documentElement.style; if (I) { r.setProperty('--sheet-sk', `url(${I.sheet})`); const m = RT.ICON2 = new Image(); m.src = I.sheet; } if (document.fonts && document.fonts.load) { document.fonts.load('40px "SG Brush"', Object.values(K).map(q => q.s[3].n[1]).join('')).catch(() => 0); document.fonts.load('600 16px "SG Read"', 'Ultimate').catch(() => 0); } build.call(this); el('<div class="lvl"><b></b><i><s></s></i><button class="rst"></button></div>', $('.hd')); const b = $('.rst'); b.innerHTML = '<svg viewBox="0 0 28 28"><path d="M7 9.500a9 9 0 1 1-1.700 6M7 4v5.800h5.800"/></svg>'; b.dataset.tip = L('Take the points back', '重置技能点'); b.dataset.sub = L('Spend them anew. In a battle the skills then need 8 seconds', '重新分配；战斗中技能需等待 8 秒'); b.onclick = () => { const g = this.one(); if (g) { this.G.S.unlearn(g); g.sk.auto = 0; BP.sfx('page', 1); this.dirty = 1; } };
  };
  // the only chosen general of ours, if it is one
  H.one = function () { const G = this.G, S = G.S, ids = G.mine(); if (!ids.length) return null; const g = S.units[ids[0]].g; return ids.every(i => S.units[i].g === g) && S.gens[g].sk ? S.gens[g] : null; };
  H.gens = function () { const S = this.G.S; return [...new Set(this.G.mine().map(i => S.units[i].g))].map(g => S.gens[g]).filter(g => g.sk); };
  const pips = r => `<i class="rp">${[0, 1, 2, 3, 4].map(i => `<u${i < r ? ' class="f"' : ''}></u>`).join('')}</i>`;
  const button = (g, i, name) => { const s = RT.kit(g).s[i]; return `<button class="ab sk k${s.k}" data-g="${g.i}" data-i="${i}">${RT.pic((g.sid || g.id) + i)}<i class="cdn"></i><b class="sec"></b><i class="fr"></i>${pips(0)}${s.k === 'u' ? '<kbd>R</kbd>' : ''}${name ? '' : '<b class="up">+</b>'}</button>`; };
  const who = H.who; H.who = function (ids) {
    who.call(this, ids); const G = this.G, S = G.S, A = this.gens(), one = this.one(), O = $('.own'), key = one ? 'one' + one.i + (one.sid || '') : A.length ? 'all' + A.map(g => g.i + (g.sid || '')).join() : ''; $('.lvl').classList.toggle('on', !!one); if (!ids.length) return; if (O.dataset.k !== key || key && !O.childElementCount) {
      O.dataset.k = key; O.innerHTML = ''; O.classList.toggle('on', !!key); O.classList.toggle('all', !one); O.classList.toggle('n5', !one && A.length > 4); if (one) O.innerHTML = [0, 1, 2, 3].map(i => button(one, i)).join(''); else if (key) O.innerHTML = A.slice(0, 8).map(g => button(g, 3, 1)).join('');
      O.querySelectorAll('.sk').forEach(b => { const i = +b.dataset.i; b.onclick = e => { const S = this.G.S, g = S.gens[+b.dataset.g]; if (e.target.closest('.up') || i < 3) { if (LV.can(g.sk, i)) { S.raise(g, i); this.look(); } else if (i < 3) this.shake2(b); return; } this.cast([g.lead], null); }; });
    } this.look();
  };
  H.shake2 = b => { b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); };
  // ranks, open points, words: when something has changed
  H.look = function () {
    const S = this.G.S, one = this.one(); $('.own').querySelectorAll('.sk').forEach(b => { const g = S.gens[+b.dataset.g], k = g.sk, i = +b.dataset.i, s = RT.kit(g).s[i], can = LV.can(k, i) && !!one, u = b.querySelectorAll('.rp u'); u.forEach((e, j) => (e.className = j < k.r[i] ? 'f' : '')); b.classList.toggle('can', can); b.classList.toggle('new', !k.r[i]); b.dataset.tip = L(...s.n); b.dataset.sub = words(g.sid || g.id, i, k); if (s.k === 'u') b.dataset.key = 'R'; if (this.tipOn === b) b.dispatchEvent(new Event('pointerover', { bubbles: true })); });
    if (one) { const k = one.sk, p = LV.left(k); $('.lvl b').innerHTML = L('Level ', '') + k.lv + L('', ' 级') + (p > 0 ? ` <em title="${L('points to spend', '可用技能点')}">+${p}</em>` : ''); $('.lvl i s').style.width = LV.part(k.xp) * 100 + '%'; $('.rst').style.display = k.r.some(Boolean) ? '' : 'none'; }
  };
  const pic = (b, S, g, i) => { const k = g.sk, on = S.units[g.lead].on, c = k.r[i] ? S.cool(k, i) : 0, p = c > 0 ? c / max(0.1, k.len[i]) : 0, q = round(p * 500) / 500, t = c > 0 ? ceil(c) : ''; if (b.p !== q) { b.p = q; $('.cdn', b).style.setProperty('--p', q); } if (b.t !== t) { b.t = t; const e = $('.sec', b); if (e) e.textContent = t; } const rd = RT.kit(g).s[i].k !== 'p' && on && k.r[i] && c <= 0; if (b.rd !== rd) { if (rd && b.rd === false && RT.kit(g).s[i].k === 'u') { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); } b.rd = rd; b.classList.toggle('ready', !!rd); } };
  const draw = H.draw; H.draw = function (dt, gd) { draw.call(this, dt, gd); const S = this.G.S; if ($('.right').classList.contains('on')) $('.own').querySelectorAll('.sk').forEach(b => { const g = S.gens[+b.dataset.g]; if (g && g.sk) pic(b, S, g, +b.dataset.i); }); for (const [g, c] of this.cd || []) if (c.ul) pic(c.ul, S, g, 3); };

  // ================================================================ the cards ==
  const cards = H.cards; H.cards = function () { cards.call(this); const S = this.G.S; for (const [g, c] of this.cd) { if (!g.sk) continue; c.lv = el('<b class="lv"></b>', c); c.ul = el(`<span class="ul">${RT.pic((g.sid || g.id) + 3)}<i class="cdn"></i></span>`, c); c.ul.dataset.tip = L(...RT.kit(g).s[3].n); c.ul.dataset.key = 'R'; c.ul.onclick = e => { e.stopPropagation(); this.cast([g.lead], null); }; } };
  const slow = H.slow; H.slow = function () { slow.call(this); const S = this.G.S; for (const [g, c] of this.cd || []) if (c.lv) { const k = g.sk, p = LV.left(k) > 0 && [0, 1, 2, 3].some(i => LV.can(k, i)), t = k.lv + (p ? '+' : ''); if (c.lt !== t) { c.lt = t; c.lv.innerHTML = k.lv + (p ? '<i>+</i>' : ''); c.lv.classList.toggle('pt', p); } c.ul.classList.toggle('off', !k.r[3]); c.ul.dataset.sub = words(g.sid || g.id, 3, k); } if (S.t > 5 && (this.kp = (this.kp || 0) + 1) % 50 === 0) keep(S); };

  // ================================================================ casting ==
  const WHY = { dead: ['has fallen', '已阵亡'], rank: ['no ultimate yet: from level 5', '尚无绝技：需 5 级'], cd: ['not ready', '尚未就绪'], busy: ['has his hands full', '无法施放'], none: ['nobody in reach', '范围内没有目标'] };
  H.cast = function (ids, at) {
    const G = this.G, S = G.S; if (!ids.length || G.over) return; const q = S.order(ids, Object.assign({ t: 'ult' }, at || {})); this.did('ult'); if (q.go.length) { if (q.go.length > 1) BP.snd.play('drum', 0.9); return q; } if (!q.no.length) { this.say(L('Choose generals first', '请先选中武将')); return q; } BP.sfx('page', 1, 0.4);
    const [g, w] = q.no.sort((a, b) => (a[1] === 'cd' ? S.cool(a[0].sk, 3) : 99) - (b[1] === 'cd' ? S.cool(b[0].sk, 3) : 99))[0]; this.say(w === 'cd' ? L(`${this.name(g)}: ready in ${ceil(S.cool(g.sk, 3))} s`, `${this.name(g)}：${ceil(S.cool(g.sk, 3))} 秒后就绪`) : L(`${this.name(g)}: ${WHY[w][0]}`, `${this.name(g)}${WHY[w][1]}`)); return q;
  };
  const keys = H.keys; H.keys = function () {
    keys.call(this); const G = this.G, off = () => { this.aimU = 0; };
    addEventListener('keydown', e => { if (G.menu || G.film || e.ctrlKey || e.metaKey) return; if (e.code === 'KeyR' && !e.repeat) { if (!this.pool().length) { this.say(L('No ultimate is charged yet', '尚无蓄满的绝技')); BP.sfx('page', 1, 0.4); return; } this.aimU = 1; } else if (e.code === 'Escape') off(); });
    addEventListener('keyup', e => { if (e.code !== 'KeyR' || !this.aimU) return; off(); const p = this.m.in ? G.ground(this.m.x, this.m.y) : null; this.cast(this.pool().map(g => g.lead), p ? { x: p.x, z: p.z } : null); }); addEventListener('blur', off);
  };
  // while R is held: where each one will strike, and whom
  const marks = G.marks; G.marks = function (dt) {
    marks.call(this, dt); const H = this.hud, S = this.S; if (!H || !H.aimU || this.menu) return; const p = H.m.in ? this.ground(H.m.x, H.m.y) : null, fx = this.fx, L = this.L, t = this.t, set = new Set();
    for (const g of H.pool()) {
      const u = S.units[g.lead], v = this.fig[g.lead]; if (!S.armed(g) || !u.on) continue; const s = RT.kit(g).s[3], q = s.shape, c = RT.kit(g).col, a = S.target(u, s, p ? { x: p.x, z: p.z } : null); if (!a) { if (v.vis) fx.now(1, v.x, v.y + 0.05, v.z, 2.4, 1, 0.35, 0.28, 0.6, 0, F.ring, 1, 1, 0.4); continue; } for (const e of a.L) set.add(e.i);
      const ring = (x, z, r) => { fx.now(1, x, L.h(x, z) + 0.05, z, r * 2.2, c[0], c[1], c[2], 0.85, t * 0.3, F.dash, 1, 1, 0.55); fx.now(1, x, L.h(x, z) + 0.04, z, r * 2.7, c[0], c[1], c[2], 0.20, 0, F.puff, 1, 1, 0.4); };
      if (q.k === 'line' || q.k === 'dash' || q.k === 'cone') fx.stroke('ult' + g.i, [v.x, v.z], [v.x + sin(a.yaw) * q.l, v.z + cos(a.yaw) * q.l], c, { w: (q.w || 0.6) * 1.6, a: 0.75 }); else if (q.k === 'spot') { ring(a.x, a.z, q.r); fx.stroke('ult' + g.i, [v.x, v.z], [a.x, a.z], c, { w: 0.28, a: 0.6 }); } else ring(v.x, v.z, q.r || q.near || 1.2);
    }
    for (const i of set) { const v = this.fig[i]; if (v && v.vis) fx.now(1, v.x, v.y + 0.06, v.z, v.u.r * 3.2, 1, RT.vs(v.u.side) ? 0.45 : 0.95, RT.vs(v.u.side) ? 0.3 : 0.7, 0.95, 0, F.ring, 1, 1, 0.5); }
  };

  // ================================================================ start and end ==
  const menu = H.menu; H.menu = function (first) {
    menu.call(this, first); const G = this.G, s = $('#screen'), h = $('.hard', s), v = +BP.read(LEVEL, 0), b = book(), A = RT.ARMY[RT.me].map(q => q[0]).filter(id => K[id]), own = round(A.reduce((a, id) => a + (b[id] ? LV.of(b[id].xp) : LV.start), 0) / A.length), some = A.some(id => b[id]);
    const row = el(`<div class="hard lvs"><span>${L('Generals\' level', '武将等级')}</span><div class="seg"><button data-l="0" class="${v ? '' : 'on'}">${some ? L(`mine (${own})`, `沿用（${own}）`) : L('mine', '沿用')}</button>${[1, 5, 10, 15, 20].map(l => `<button data-l="${l}" class="${v === l ? 'on' : ''}">${l}</button>`).join('')}</div><button class="apt${+BP.read(AUTO, 0) ? ' on' : ''}"><i></i>${L('Spend points for me', '自动加点')}</button></div>`); h.after(row); $('[data-l="0"]', row).dataset.t = 1;
    row.querySelectorAll('[data-l]').forEach(q => (q.onclick = () => { BP.save(LEVEL, +q.dataset.l); row.querySelectorAll('[data-l]').forEach(e => e.classList.toggle('on', e === q)); BP.sfx('click', 1, 0.4); if (first) G.fresh(); else this.note = 1; })); $('.apt', row).onclick = e => { const on = +BP.read(AUTO, 0) ? 0 : 1; BP.save(AUTO, on); e.currentTarget.classList.toggle('on', !!on); for (const g of G.S.gens) if (!RT.vs(g.side) && g.sk) { g.sk.auto = on; if (on) LV.spend(g.sk, g.id); } this.dirty = 1; BP.sfx('click', 1, 0.4); };
    const ul = $('ul', s); if (first) { el(`<li><span><kbd>R</kbd>${RT.pic('guanyu3')}</span><b>${L('Ultimates', '绝技')}</b><em>${L('of all chosen generals', '所选武将齐发')}</em></li>`, ul); ul.classList.add('k5'); } else el(`<li><span><kbd>R</kbd></span><b>${L('Ultimates of all chosen generals', '所选武将绝技齐发')}</b><em>${L('hold to aim, let go to cast; the other skills work by themselves', '按住瞄准，松开施放；其余技能自动施放')}</em></li>`, ul);
  };
  const result = H.result; H.result = function (win) { result.call(this, win); const G = this.G, S = G.S, A = S.gens.filter(g => !RT.vs(g.side) && g.sk), r = $('.sheet .row', $('#screen')); if (!A.length || !r) return; const d = document.createElement('div'); d.className = 'ups'; d.innerHTML = A.map(g => { const a = G.lv0[g.id] || g.sk.lv, b = g.sk.lv; return `<span class="${b > a ? 'up' : ''}"><i style="${this.face(g.id)}"></i><b>${b > a ? `${a} <em>→ ${b}</em>` : b}</b></span>`; }).join(''); r.before(d); };
  RT.levels = { book, keep, prepare, words };
})();
