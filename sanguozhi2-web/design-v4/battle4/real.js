'use strict';
/* ==========================================================================
   The battle inside the real game. The game opens the page of the battle in a frame, hands over a letter (RT.real(letter)) and gets one back.
     letter in    { scene: storm | defend | field, me: 0 | 1, men: how many one soldier stands for, set, level, season (looks of the city, also in the address of the page),
                    city: { zh, en, def }, sides: [{ zh, en }, { zh, en }], gens: [{ uid, side, key, zh, en, war, intel, sex, troop, troops, k, xp, r, face, art, ruler, late }], how: 1 = show what the keys do }
     letter out   { over: 1, win, why, t, gens: [{ uid, troops, down, xp, r, kills, gens, duels }] }   or { quit: 1 } = he gives up
   Every officer can fight: RT.enlist gives whoever has no body of his own one that is close to him, colours, and four skills by his talents. The same name always gets the same.
   Without a letter this file does nothing, so the trial battles stay as they are. Without a page (tests) only the armies are built.
   ========================================================================== */
(function () {
  const G0 = typeof window !== 'undefined' ? window : globalThis, RT = G0.RT, K = RT.SKILLS, H = RT.HEROES, LV = RT.LV, { min, max, round, ceil, abs, sqrt } = Math, cl = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t;

  // ================================================================ a body and four skills for everybody ==
  // who gets what: calling.js (the game shows the same four skills in the sheet of a character)
  RT.enlist = o => { if (K[o.id]) return o.id; const c = RT.calling(o); RT.join(o.id, [o.zh, o.en, c.body, c.hue, c.tone, c.m.join(' '), c.ult, c.evo]); if (RT.DOES) RT.DOES[o.id] = c.m.map((q, i) => RT.DOES[q][i]); return o.id; };
  RT.letters = n => { let s = ''; n = n | 0; do { s = String.fromCharCode(97 + n % 26) + s; n = Math.floor(n / 26); } while (n > 0); return 'q' + s; };

  // ================================================================ the armies of the letter ==
  const BIG = RT.BIG.bal, SMALL = { gate: RT.BAL.gate, weak: RT.BAL.weak, home: RT.BAL.home, bow: RT.BAL.bow, tower: RT.BAL.tower, shelter: 1 };
  // measured with letters of mixed armies (check/real.js), so that the city stands about seven times in ten at equal strength whatever the size: [generals a side, more at home]
  const EVEN = [[1, 0.62], [2, 0.72], [3, 1.02], [4, 1.06], [5, 1.11], [7, 1.14], [12, 1.07], [19, 0.98]]; RT.HOME = n => { let i = 0; while (i < EVEN.length - 2 && n > EVEN[i + 1][0]) i++; const [a, b] = [EVEN[i], EVEN[i + 1]]; return mix(a[1], b[1], cl((n - a[0]) / (b[0] - a[0]), 0, 1)); };
  RT.enter = Q => {
    const men = RT.MEN = Q.men || 500, all = Q.gens, count = g => cl(ceil(g.troops / men - 0.02), 1, 10), A = [0, 1].map(s => all.filter(g => g.side === s && !g.late)), N = A.map(L => L.reduce((a, g) => a + count(g), 0)), top = max(A[0].length, A[1].length), field = Q.scene === 'field';
    RT.WAR = RT.WAR || {}; RT.both = 1; RT.book = {}; RT.level = LV.start; RT.big = top > 9 ? 1 : 0; const byId = RT.byId = {};
    for (const g of all) { g.id = g.key && (K[g.key] || H[g.key]) && !byId[g.key] ? g.key : RT.letters(g.uid); RT.enlist(g); byId[g.id] = g; H[g.id] = Object.assign({}, H[g.id], { zh: g.zh, en: g.en }); if (RT.WAR) RT.WAR[g.id] = g.war; if (RT.WIT) RT.WIT[g.id] = g.intel; const k = { xp: g.xp || 0, r: (g.r || [0, 0, 0, 0]).slice() }; k.lv = LV.of(k.xp); if (g.fill || !g.r) LV.spend(k, g.id); RT.book[g.id] = { xp: k.xp, r: k.r }; }
    // the weights between a small and a great siege; a small band has a gate it can break, a strong city a better one
    const t = cl((((A[0].length + A[1].length) / 2) - 6) / 13, 0, 1), few = cl(0.30 + 0.70 * N[0] / mix(50, 200, t), 0.30, 1.1), d = Q.city && Q.city.def >= 0 ? Q.city.def : 50, wall = cl(0.62 + d / 130, 0.70, 1.55), B = {}; for (const k in SMALL) B[k] = mix(SMALL[k], BIG[k], t); B.gate *= few * wall; B.weak *= few * wall; B.home *= cl(0.955 + d / 1100, 0.97, 1.09) * RT.HOME((A[0].length + A[1].length) / 2);
    const tiny = field ? 1 : cl(((A[0].length + A[1].length) / 2 - 1) / 3, 0, 1); B.bow *= mix(0.55, 1, tiny); B.tower *= mix(0.6, 1, tiny); B.gate *= mix(0.55, 1, tiny); B.weak *= mix(0.55, 1, tiny); B.stone = 1.5 * mix(0.25, 1, tiny); B.oil = 95 * mix(0.25, 1, tiny);   // two dozen men cannot run through the arrows, stones and pots of a whole wall
    // nobody storms a wall on horseback: if hardly anyone came on foot, riders get off (then archers take up spears) until two in five can carry a ram and a ladder
    if (!field) { const walk = g => g.troop !== 'bow' && g.troop !== 'horse', need = max(1, round(A[0].length * 0.4)); for (const k of ['horse', 'bow']) for (const g of A[0].slice().reverse()) if (A[0].filter(walk).length < need && g.troop === k) g.troop = 'spear'; }
    const side = [A[0].slice(), A[1].slice()], T = g => g.troop, foot = g => T(g) !== 'bow' && T(g) !== 'horse', cut = (L, n) => { const o = []; for (let i = 0; i < L.length; i += n) o.push(L.slice(i, i + n)); return o; };
    // rows of up to seven: men on foot, bows, riders; the leader in the middle of the second row
    const rows = (L, x0, face, room) => { const R = [...cut(L.filter(foot), 7), ...cut(L.filter(g => T(g) === 'bow'), 7), ...cut(L.filter(g => T(g) === 'horse'), 7)], dx = min(3.2, room / max(1, R.length - 1)), o = []; R.forEach((r, k) => { const w = r.some(g => T(g) === 'horse') ? 5.0 : 4.0, z0 = -(r.length - 1) / 2 * w; r.forEach((g, i) => o.push([g.id, T(g), x0 - face * k * dx, 0.4 + z0 + i * w, T(g) === 'horse' ? 'wedge' : 'line', count(g)])); }); return o; };
    const E = []; let D = [];
    if (field) D = [rows(side[0], -16.4, 1, 8.5), rows(side[1], 16.4, -1, 8.5)];
    else {
      const n = N[0], small = A[0].length <= 9, x = small ? -20.6 : -17.4, far = -19.4; E.push({ k: 'ram', x: x + 0.4, z: 0.5 }, { k: 'ladder', x, z: -5.2 }, { k: 'ladder', x, z: 3.6 }); if (n >= 24) E.push({ k: 'ladder', x, z: -6.1 }, { k: 'tower', x: x + 0.2, z: -3.0 }); if (small) { E.push({ k: 'treb', x: far, z: 6.4 }); if (n >= 24) E.push({ k: 'treb', x: far, z: 8.6 }); } else E.push({ k: 'ladder', x, z: 8.4 }, { k: 'ladder', x, z: -8.2 }, { k: 'tower', x: x + 0.2, z: 6.0 }, { k: 'treb', x: far, z: 14.0 }, { k: 'treb', x: far, z: 16.4 }, { k: 'treb', x: far, z: -14.0 }, { k: 'treb', x: far, z: -16.4 });
      const tr = E.filter(e => e.k === 'treb').length, crew = ['engineer', 'crew', -21.4, small ? 7.2 : 14.6, 'line', tr * 4 + (tr > 1 ? 2 : 1)], a = rows(side[0], small ? -23.2 : -21.2, 1, small ? 5.2 : 10.4); a.push(crew);
      // the garrison: the leader before the palace, bows on the wall, two groups of riders outside, men on foot behind the gate and in the streets
      const L = side[1], c = L.find(g => g.ruler) || L.find(g => g.lead) || L[0], rest = L.filter(g => g !== c), o = [], put = (g, x, z, w) => o.push([g.id, T(g), x, z, T(g) === 'horse' && !w ? 'wedge' : 'line', count(g), w]); RT.CHIEF = c.id; const P = { bow: [[3.4, 6.6, -4.4], [3.4, -6.0, 5.6], [6.4, 0.5], [9.4, 0.5], [18.4, -4.6], [9.6, 4.2], [9.6, -3.4], [16.4, 6.6]], horse: [[-4.2, 6.2], [-4.2, -5.0], [11.5, 10.6], [11.5, -9.6], [17.6, 6.6], [17.6, -6.4], [8.2, 12.6], [8.2, -11.6]], foot: [[3.2, 2.7], [3.2, -1.8], [5.4, 0.5], [8.2, 6.6], [8.2, -5.8], [12.6, 3.6], [12.6, -2.6], [15.6, 0.5], [5.4, 9.0], [5.4, -8.2], [12.6, 8.6], [12.6, -7.6], [18.6, 3.4], [18.6, -2.4], [9.0, 10.6], [9.0, -9.6], [15.6, 6.4], [15.6, -5.4], [20.4, 6.0]] }, q = { bow: 0, horse: 0, foot: 0 };
      for (const g of rest) { const k = foot(g) ? 'foot' : T(g), p = P[k][q[k]++] || P.foot[q.foot++ % P.foot.length]; put(g, p[0], p[1], p[2]); } if (rest.length < 2) put(c, 7.0, 0.5); else put(c, 23.2, 0.5); if (q.bow < 2 && T(c) !== 'bow' || !q.bow) o.push(['captain', 'bow', 0, 0, 'line', cl(round(N[1] * 0.22), 2, 10), 'top']); D = [a, o];
    }
    RT.ARMY = D; if (RT.FARMY) RT.FARMY = field ? D : RT.FARMY; RT.ENGINES = E; RT.RELIEF = all.filter(g => g.late).map((g, i) => [g.id, [-6, 8, 1, -12, 13][i % 5], T(g), count(g)]); RT.FRES = [[], []]; RT.FDRILL = [1, 1]; if (RT.LATE) RT.LATE = { relief: [], field: [[], []] };
    RT.levy = () => { Object.assign(RT.BAL, B); if (RT.BIG) RT.BIG.bal = B; return RT.ARMY; }; RT.levy(); return D;
  };
  // strength: soldiers by drill, arms and gear (k from the game, 1 = ordinary), generals by their own arm and wits. Half of it in what they do, half in what they stand
  const lay = RT.muster; RT.muster = S => {
    if (!RT.byId) return lay(S); RT.levy(); const field = RT.ground === 'field', tops = !field && RT.tops();
    if (field) { const F0 = RT.FARMY; RT.FARMY = [[], []]; lay(S); RT.FARMY = F0; }
    for (const s of [0, 1]) for (const [id, troop, x, z, form, n, w] of RT.ARMY[s]) {
      const G = S.addGeneral({ id, side: s, x, z, yaw: s ? -Math.PI / 2 : Math.PI / 2, troop, form, wall: w === 'top' ? tops : null, n, hero: typeof w === 'number' ? Object.assign({}, H[id], { horse: 0 }) : undefined }); RT.temper(S, G); if (id === 'engineer') G.eng = 1; if (field) continue; if (id === RT.CHIEF && x > 20) G.reserve = 1e9; else if (s && troop === 'bow' && w === undefined) G.reserve = 6; if (s && troop === 'horse' && x < 0) G.zeal = 9;
      if (typeof w === 'number') { const L = G.list.slice(), at = S.wallPlaces(L.length, w, L, 1); L.forEach((i, k) => { const u = S.units[i], p = at[k]; if (!p) return; u.x = u.px = u.px0 = p[0]; u.z = u.pz = u.pz0 = p[1]; u.wall = S.W.wallH; u.lay = u.pl = 1; u.ord = { t: 'hold' }; }); G.up = 1; G.upZ = w; }
    }
    if (field) { for (const s of [0, 1]) S.F.n0[s] = S.units.filter(u => u.side === s).length; return S; }
    for (const e of RT.ENGINES) S.addEngine(Object.assign({ side: 0 }, e)); const C = S.gens.find(g => g.eng); if (C) { const t = S.eng.filter(e => e.k === 'treb'), m = C.list; t.forEach((e, i) => S.man(m.slice(1 + i * 4, 5 + i * 4), e, { put: 1 })); for (const i of m) { const u = S.units[i]; if (S.wall(u.x, u.z, 0)) { const q = S.free(u.x, u.z, 0); u.x = u.px = q[0]; u.z = u.pz = q[1]; } } } return S;
  };
  RT.temper = (S, G) => { const g = RT.byId && RT.byId[G.id]; if (!g) return; G.learn = g.learn || 1; const L = S.units[G.lead], k = cl(g.k || 1, 0.5, 1.9); G.pw = { m: sqrt(k), w: cl(0.70 + g.war / 300, 0.72, 1.06), s: cl(0.76 + max(g.war, g.intel) / 380, 0.8, 1.04) }; L.hp0 *= cl(0.72 + g.war / 320, 0.74, 1.06); L.hp = L.hp0; const M = G.list.filter(i => i !== G.lead), left = g.troops / RT.MEN - (M.length - 1); if (M.length) { const u = S.units[M[M.length - 1]]; u.hp = max(80, 1000 * cl(left, 0.08, 1)); } };
  const P = RT.Sim.prototype, hurt = P.hurt; P.hurt = function (u, t, d) { if (RT.byId) { const q = u && u.i >= 0 && this.gens[u.g], A = q && q.pw, B = t && this.gens[t.g] && this.gens[t.g].pw, k = arguments[3]; if (A) d *= u.gen ? (k === 'smite' || k === 'fire' ? A.s : A.w) : A.m; if (B && !t.gen) d /= B.m; arguments[2] = d; } return hurt.apply(this, arguments); };
  // help from the next city: the real people, with the men they have
  const add = P.addGeneral; P.addGeneral = function (o) { const r = RT.byId && this.t > 1 && RT.RELIEF.find(q => q[0] === o.id); if (r) { o.troop = r[2]; o.n = r[3]; } const G = add.call(this, o); if (r) RT.temper(this, G); return G; };
  // what is left of everybody
  RT.leave = S => ({ over: 1, win: S.over ? S.over.win : 1 - RT.me, why: S.over ? S.over.why : 'quit', t: round(S.t), gens: Object.values(RT.byId).map(g => { const G = S.gens.find(q => q.id === g.id && q.side === g.side); if (!G) return { uid: g.uid, away: 1 }; const L = S.units[G.lead], n = G.list.reduce((a, i) => a + (i !== G.lead && S.units[i].on ? S.units[i].hp : 0), 0), m = G.merit || { gens: 0, duels: 0 }, o = RT.spoils(S, G, G.sk ? G.sk.lv : LV.start), b = RT.book[g.id]; return { uid: g.uid, troops: min(g.troops, round(n * RT.MEN / 1000)), down: L.on ? 0 : 1, pay: o.xp, r: b.r.slice(), kills: o.men, gens: m.gens, duels: m.duels }; }) });

  const BP = G0.BP; if (typeof document === 'undefined' || !RT.Hud) return;
  RT.real = Q => {

  // ================================================================ on the screen ==
  const L = BP.L, HP = RT.Hud.prototype, GP = RT.Game.prototype, $ = (q, e) => (e || document).querySelector(q), el = (h, c) => { const d = document.createElement('div'); d.innerHTML = h; const e = d.firstElementChild; if (c) c.append(e); return e; }, read = BP.read, say = m => { try { parent.postMessage(Object.assign({ sgBattle: Q.no }, m), '*'); } catch (e) { /* no parent */ } };
  RT.enter(Q); BP.read = (k, d) => (k === 'rt-hard' ? (Q.hard === undefined ? 1 : Q.hard) : k === 'rt-level' ? 0 : read(k, d)); const own = RT.pict; RT.pict = (id, k) => { const g = RT.byId[id], u = g && (k === 'f' ? g.art || g.face : g.face); return u ? `background-image:url(${u.replace(/[()'"\s]/g, c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'))})` : own(id, k); };
  RT.scene = Q.scene; RT.me = Q.me; for (const k in RT.SCENES) { const s = RT.SCENES[k], c = Q.city; s.home.d = s.home.d * (RT.big ? 1.36 : 1); if (k === 'storm') s.name = [`Storm ${c.en}`, `强攻${c.zh}`]; if (k === 'defend') { s.name = [`Hold ${c.en}`, `坚守${c.zh}`]; if (!RT.RELIEF.length) { s.goals = s.goals.map(q => (q.k !== 'relief' ? q : { k: q.k, pic: q.pic, name: ['Hold out', '坚守'], what: ['When their time is up they have to leave', '敌军久攻不下，自会退兵'], go: q.go, at: S => cl(S.t / S.limit(), 0, 1), end: S => S.limit() })); s.relief = 1e9; s.what = ['Hold the gate, throw them off the wall, ride out against their engines until their time is up.', '守住城门，逐下城头之敌，出城毁其器械，坚守至敌军力竭。']; } } if (k === 'field') s.name = [`The field before ${c.en}`, `${c.zh}城外会战`]; }
  RT.chiefGoals();
  // the report counts the men of the letter: neither generals nor engineers nor the town guard are among them
  const acc = RT.account; RT.account = S => { const o = acc(S), l = RT.leave(S).gens; for (const s of [0, 1]) o[s].lost = Q.gens.filter(g => g.side === s).reduce((a, g) => { const q = l.find(p => p.uid === g.uid); return a + (q && !q.away ? max(0, g.troops - q.troops) : 0); }, 0) * 1000 / RT.MEN; return o; };
  // the generals of the letter are the book
  const page = id => { const b = RT.book[id]; return { id, xp: b.xp, lv: LV.of(b.xp), r: b.r }; }; Object.assign(RT.levels, { book: () => RT.book, page, keep: k => { RT.book[k.id] = { xp: Math.floor(k.xp), r: k.r.slice() }; }, prepare() { RT.levy(); } });

  const face = (g, n) => `<i style="${RT.pict(g.id, 's')}" data-tip="${L(g.en, g.zh)}" data-sub="${L('Level ', '')}${LV.of(g.xp || 0)}${L('', ' 级')} · ${(g.troops).toLocaleString()} ${L('men', '人')}"></i>`, army = s => { const A = Q.gens.filter(g => g.side === s && !g.late), n = A.reduce((a, g) => a + g.troops, 0); return `<div class="arm${RT.vs(s) ? ' foe' : ''}"><b>${L(Q.sides[s].en, Q.sides[s].zh)}</b><span class="fs${A.length > 10 ? ' many' : ''}">${A.map(face).join('')}</span><em>${n.toLocaleString()}</em></div>`; };
  const menu = HP.menu; HP.menu = function (first) {
    menu.call(this, first); const s = $('#screen'), G = this.G; for (const q of s.querySelectorAll('.hard, .scs, .aim2, .myskill')) q.remove(); const pair = $('.pair', s); if (pair) pair.remove(); for (const b of [...s.querySelectorAll('.sheet > .row .btn')].slice(first ? 1 : 2)) b.remove();
    if (first) { const h = $('h1', s); h.after(el(`<div class="versus">${army(Q.me)}<u>${RT.pic(RT.scene === 'field' ? 'amove' : 'gate')}</u>${army(1 - Q.me)}</div>`)); if (!Q.how) { const k = $('.k4', s); if (k) k.classList.add('tiny'); } } else { const b = $('[data-m=turn]', s); if (b) { b.onclick = null; const c = b.cloneNode(false); c.textContent = Q.me && Q.scene !== 'field' ? L('Give up the city', '弃城') : L('Retreat', '撤军'); c.removeAttribute('data-m'); b.replaceWith(c); let sure = 0; c.onclick = () => { if (!sure) { sure = 1; c.textContent = L('Really? Click again', '确定？再点一次'); return; } G.S.over = { win: 1 - RT.me, why: 'quit' }; G.menu = 0; s.className = ''; G.end(1 - RT.me); }; } }
  };
  // the way on after the report: back to the realm
  const res2 = HP.result2; HP.result2 = function (P) { res2.call(this, P); const r = $('#screen .sheet > .row'); if (!r) return; const B = [...r.querySelectorAll('.btn')], hot = B.some(b => b.classList.contains('hotb')); B.slice(-2).forEach(b => b.remove()); const b = el(`<button class="btn${hot ? ' soft' : ' big'}">${L('Continue', '继续')}</button>`, r); b.onclick = () => { b.disabled = true; BP.sfx('page', 1); const o = RT.leave(this.G.S); say(o); }; };
  const cards = HP.cards; HP.cards = function () { cards.call(this); for (const b of document.querySelectorAll('.cards .more')) b.remove(); };
  // the picture over the report is one of this very battle: taken when an ultimate of one's own strikes, or in the thick of it. The copy is made right after the frame is drawn, on the graphics card
  let shot = null, good = -1; const W = 960, H = 576, grab = (G, w) => { try { const c = G.R.domElement, k = min(c.width / W, c.height / H); if (!shot) { shot = document.createElement('canvas'); shot.width = W; shot.height = H; } shot.getContext('2d').drawImage(c, (c.width - W * k) / 2, (c.height - H * k) / 2, W * k, H * k, 0, 0, W, H); good = w; } catch (e) { /* the painted one stays */ } };
  const tick = GP.tick; GP.tick = function () { const r = tick.apply(this, arguments), c = this.cine, S = this.S; if (this.film || this.menu || !S) return r; if (c && c.id !== this.shotOf && c.t > c.T + c.w * 0.6 + 0.35) { this.shotOf = c.id; grab(this, 2); } else if (good < 1 && S.t > 20 && !c && S.units.filter(u => u.on && u.atk && Math.hypot(u.x - this.c.x, u.z - this.c.z) < 7).length > 5) grab(this, 1); return r; };
  const res = HP.result; HP.result = function (win) { if (good < 0 && RT.scene !== 'field') { try { this.G.R.render(this.G.scene, this.G.cam); grab(this.G, 0); } catch (e) { /* as painted */ } } res.call(this, win); const i = $('#screen img.bg'); if (i && shot && good >= 0) try { i.src = shot.toDataURL('image/jpeg', 0.85); } catch (e) { /* as painted */ } };
  GP.reinforce = function () { return this.S.gens[0]; };
  addEventListener('error', e => say({ err: String(e.message || e.type).slice(0, 200) })); addEventListener('unhandledrejection', e => say({ err: String(e.reason && e.reason.message || e.reason).slice(0, 200) }));
  RT.say = say; RT.place = { set: Q.set || 'c', season: Q.season | 0, level: Q.level || 3 };
  };
})();
