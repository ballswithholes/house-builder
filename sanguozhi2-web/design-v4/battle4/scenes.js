'use strict';
/* ==========================================================================
   Which battle is fought: storm a city, hold a city, (field.js adds the open field). A scene knows whose side the player is on, where the look begins, the flight at the start,
   the goals under the clock, the words at the end. Here also: what only the man on the wall needs (his gate, his drum, his half ring, enemy engines as targets, generals on their own judgement).
     RT.scn() the scene of now · G.stage(name) another one
   ========================================================================== */
(function () {
  const RT = window.RT, BP = window.BP, L = BP.L, { clamp } = BP, G = RT.Game.prototype, H = RT.Hud.prototype, $ = (q, e) => (e || document).querySelector(q), el = (h, c) => { const d = document.createElement('div'); d.innerHTML = h; const e = d.firstElementChild; if (c) c.append(e); return e; };
  const best = S => S.ways.reduce((a, w) => (w.broke && !a.broke || w.broke === a.broke && w.hp / w.hp0 < a.hp / a.hp0 ? w : a)), worst = S => S.ways.indexOf(best(S));
  const A = { x: -20, z: 0.6, yaw: -0.10, pit: 0.80, d: 18 }, B = { x: 0.6, z: 0.6, yaw: -0.10, pit: 0.80, d: 19 };
  const S = RT.SCENES = {
    storm: {
      me: 0, home: A, short: ['Storm the city', '攻城'], name: ['Storm Fancheng', '强攻樊城'], hard: ['The defenders are', '守军'], won: ['The city is yours', '城池已下'], lost: ['Beaten back', '攻城失利'], start() {},
      what: ['Break the gate with the ram, climb the wall with ladders and the tower, take the palace.', '冲车撞门，云梯与攻城塔登墙，攻占宫殿。'],
      goals: [
        { k: 'gate', name: ['Break in', '攻破城防'], what: ['Ram or trebuchet break the gate. Ladders and the tower lead over the wall', '冲车或投石车攻破城门；云梯与攻城塔可越墙而入'], go: S => { const w = best(S); return [w.x - 3, w.z, 15]; }, at: S => { const w = best(S); return w.broke ? 1 : 1 - w.hp / w.hp0; } },
        { k: 'palace', name: ['Take the palace', '攻占宫城'], what: ['Hold the square before it with three men or more until the bar is full. The fewer defenders are left, the faster', '至少三队占住殿前广场，直到进度填满；守军越少，占领越快'], go: S => [S.W.goal.x - 2, S.W.goal.z, 15], at: S => S.cap || 0 }
      ],
      film: [[0, { x: 24, z: 0.5, yaw: -1.15, pit: 0.30, d: 11 }], [1.5, { x: 22.5, z: 0.5, yaw: -1.15, pit: 0.36, d: 12 }], [2.7, { x: 10, z: 0.8, yaw: -1.0, pit: 0.62, d: 15 }], [3.9, { x: -0.8, z: 0.6, yaw: -1.0, pit: 0.44, d: 11 }], [4.9, { x: -1.6, z: 0.6, yaw: -0.95, pit: 0.46, d: 11.5 }], [6.6, A]], said: [[0.15, ['Take the palace', '攻占宫城']], [3.2, ['Break the gate', '攻破城门']]]
    },
    defend: {
      me: 1, home: B, short: ['Hold the city', '守城'], name: ['Hold Fancheng', '坚守樊城'], hard: ['The attackers are', '攻城军'], won: ['The city stands', '城池固守'], lost: ['The city has fallen', '城池失守'], relief: 420,
      start(S) { S.reliefT = this.relief; for (const G of S.gens) if (G.wall) G.auto = 1; },
      what: ['Hold the gate, throw them off the wall, ride out against their engines. Relief is on its way.', '守住城门，逐下城头之敌，出城毁其器械。援军正在路上。'],
      goals: [
        { k: 'gate', keep: 1, name: ['Hold the gate', '守住城门'], what: ['Men in a half ring behind it let only two enemies in at a time. Stop the ram and the trebuchets before it falls', '在门后列半环阵，敌军每次只能进两人；城破之前须毁其冲车与投石车'], go: S => { const w = best(S); return [w.x + 1, w.z, 14]; }, at: S => { const w = best(S); return w.broke ? 0 : w.hp / w.hp0; } },
        { k: 'palace', keep: 1, name: ['Keep the palace', '保住宫城'], what: ['Lost when they hold the square before it', '敌军占住殿前广场即告失守'], go: S => [S.W.goal.x - 2, S.W.goal.z, 15], at: S => 1 - (S.cap || 0) },
        { k: 'relief', name: ['Relief', '援军'], what: ['Horsemen are on their way and fall upon the enemy from behind. Hold out until then, or beat them alone', '骑兵援军正在赶来，将从敌军背后杀入。坚守待援，或独力破敌'], go: S => [-24, 0.5, 20], at: S => clamp(S.t / S.reliefT, 0, 1) }
      ],
      slow(h, S) { const v = this.goals.map(q => q.at(S)), n = v[1] < 0.995 ? 1 : v[0] < 0.75 ? 0 : 2; this.goals.forEach((q, i) => { const b = h.gl[i], s = $('i s', b); s.style.width = v[i] * 100 + '%'; b.classList.toggle('keep', !!q.keep); b.classList.toggle('low', !!q.keep && v[i] < 0.4); b.classList.toggle('gone', !!q.keep && v[i] <= 0); b.classList.toggle('done', !q.keep && v[i] >= 1); b.classList.toggle('now', i === n && !(v[i] <= 0)); b.classList.toggle('take', i === 1 && v[1] < 0.995 && v[1] < (h.gv === undefined ? 1 : h.gv) + 1e-6); }); h.gv = v[1]; const t = Math.max(0, Math.ceil(S.reliefT - S.t)); h.gl[2].dataset.sub = L(...this.goals[2].what) + (t ? `<br><b>${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}</b>` : ''); },
      film: [[0, { x: -25, z: 1.5, yaw: 0.95, pit: 0.34, d: 12 }], [1.6, { x: -22, z: 1.0, yaw: 0.85, pit: 0.40, d: 13 }], [3.0, { x: -8, z: 0.6, yaw: 0.55, pit: 0.62, d: 16 }], [4.4, { x: -0.8, z: 0.6, yaw: 0.10, pit: 0.50, d: 12 }], [6.0, B]], said: [[0.15, ['They are coming', '敌军来犯']], [3.4, ['Hold the gate', '守住城门']]]
    }
  };
  RT.scene = (q => (S[q] ? q : 'storm'))(BP.query.get('scene') || BP.read('rt-scene', 'storm')); RT.scn = () => S[RT.scene]; RT.me = RT.scn().me;
  G.stage = async function (name) { if (!S[name] || name === RT.scene && this.S) return; if (this.S && RT.levels) RT.levels.keep(this.S); const old = this.S; this.S = null; RT.scene = name; RT.me = RT.scn().me; BP.save('rt-scene', name); this.S = old; if (this.ground2) await this.ground2(); this.cheer = 0; if (this.S) this.S.t = 0; this.fresh(); Object.assign(this.g, RT.scn().home); Object.assign(this.c, RT.scn().home); if (this.hud) { this.hud.setGoals(); this.hud.dirty = 1; } };

  // ================================================================ orders only he can give ==
  const own = (q, S) => q.map(i => S.gens[S.units[i].g]).filter((g, i, a) => a.indexOf(g) === i);
  const command = G.command; G.command = function (o) {
    const S = this.S, ids = this.mine(), hud = this.hud; if (!RT.scn().auto && !RT.me) return command.call(this, o); if (!ids.length) return command.call(this, o);
    if (o.t === 'auto') { const L1 = own(ids, S), on = !L1.every(g => g.auto); for (const g of L1) { g.auto = on ? 1 : 0; g.mode = g.mode === 'relief' ? 'relief' : ''; g.up = 0; g.at = -1; g.wait = 0; g.post = [S.units[g.lead].x, S.units[g.lead].z]; if (on) S.forget(g.list); } BP.sfx('click', 1, 0.5); if (hud) { hud.dirty = 1; hud.say(on ? L('They act on their own judgement', '由其自行决断') : L('They wait for your orders', '听你号令')); } return []; }
    for (const g of own(ids, S)) if (g.auto) { g.auto = 0; g.mode = ''; g.up = 0; }
    if (o.t === 'ring') { const w = S.ways[o.way]; S.order(ids, o); this.fx.ring(w.x + 1.6, w.z, 1.9, [0.55, 1, 0.76], 0.5); BP.sfx('horn', 1, 0.4); this.acted = (this.acted || 0) + 1; if (hud) { hud.dirty = 1; hud.say(o.way ? L('A half ring behind the breach', '在缺口后列半环阵') : L('A half ring behind the gate', '在门后列半环阵')); } return []; }
    if (o.t === 'raze') { const e = S.eng[o.e]; S.order(ids, o); this.fx.ring(e.x, e.z, 1.5, [1, 0.45, 0.25], 0.5); BP.sfx('charge', 1, 0.6); this.acted = (this.acted || 0) + 1; if (hud) { hud.dirty = 1; hud.say(e.k === 'treb' ? L('Out, and burn the trebuchets!', '出城，焚其投石车！') : e.k === 'tower' ? L('At the siege tower!', '毁其攻城塔！') : L('At the men who carry it!', '击其搬运之兵！')); } return []; }
    return command.call(this, o);
  };

  // ================================================================ what the battle tells the man on the wall ==
  const T = { ladder: ['A ladder stands at the wall! Throw them down!', '敌军云梯已立，把他们打下去！'], topple: ['The ladder is pushed away', '云梯已被推倒'], bridge: ['Their tower is at the wall!', '敌军攻城塔靠上城墙！'], roll: ['Their siege tower rolls', '敌军攻城塔开动'], sally: ['The gate opens, out they ride!', '城门大开，出击！'], retreat: ['Back to the gate', '退回城门'], last: ['The last stand at the palace', '退守宫城'], break: null }, Q = { ladder: 22, topple: 20, roll: 60, retreat: 15 };
  const show = G.show; G.show = function (e) {
    const h = this.hud, S = this.S, me = RT.me === 1; if (e.k === 'gatecall') { BP.snd.play('horn', 0.3, { pitch: 1.1 }); return; }
    if (e.k === 'barred') { if (h) h.say(e.bar ? L('The gate is told to stay shut', '你已下令紧闭城门') : L('The gate cannot be opened now, they stand right before it', '敌军就在门前，此刻不可开门')); return; }
    if (e.k === 'relief') { BP.snd.play('horn', 1); setTimeout(() => BP.snd.play('horn', 0.9, { pitch: 1.15 }), 700); BP.snd.play('drum', 1); this.fx.dust(e.x, e.z - 5, 18, 2.2); this.fx.dust(e.x, e.z + 6, 18, 2.2); this.fx.ring(e.x, e.z, 3.2, [0.6, 0.9, 1], 1.4); if (h) { h.cards(); h.dirty = 1; h.say(L('The relief is here! They fall upon the enemy from behind!', '援军已到！从敌军背后杀入！')); const k = Object.keys(this.groups).length; e.g.forEach((g, i) => { if (k + 1 + i < 10) this.groups[k + 1 + i] = S.gens[g].list.slice(); }); } return; }
    if (!me || !h || !(e.k in T) && e.k !== 'treb') { show.call(this, e); if (me && e.k === 'militia' && h) h.cards(); return; }
    const say = h.say; h.say = () => 0; try { show.call(this, e); } finally { delete h.say; if (h.say !== say) h.say = say; } const q = S.eng[e.e], t = e.k === 'treb' ? ['Their trebuchets open fire. Ride out and burn them!', '敌军投石车开始轰击，可出城焚毁！'] : e.k === 'break' ? (e.w ? ['The wall is down!', '城墙塌了！'] : ['The gate is broken! Close the gap!', '城门已破，堵住缺口！']) : T[e.k];
    const M = this.tm3 && this.tm3.S === S ? this.tm3 : (this.tm3 = { S }), k = e.k; if (e.k === 'treb' && M.treb !== undefined) return; if (S.t - (M[k] === undefined ? -99 : M[k]) < (Q[k] || 0)) return; M[k] = S.t; h.say(L(...t));
  };

  // ================================================================ the panel ==
  const more = [['arc', 'arc', 'Half ring', '半环阵', 'Behind the gate or the breach: only two enemies can come in at a time', '列于门后或缺口之后，敌军每次只能进两人', 'B', G => G.command({ t: 'ring', way: worst(G.S) }), 'Ring', '半环'], ['auto', 'auto', 'On his own', '自行决断', 'He decides for himself until you give him an order again', '由其自行应战，直到你再次下令', 'O', G => G.command({ t: 'auto' }), 'Own way', '自决']];
  const build = H.build; H.build = function () {
    build.call(this); const G = this.G, cm = $('.cmd'); for (const [k, p, en, zh, d1, d2, key, fn, s1, s2] of more) { const b = el(RT.ab(`data-k="${k}"`, p, L(s1, s2), key), cm); b.dataset.tip = L(en, zh); b.dataset.sub = L(d1, d2); b.dataset.key = key; b.onclick = () => fn(G); }
  };
  const keys = H.keys; H.keys = function () { keys.call(this); const G = this.G; addEventListener('keydown', e => { if (G.menu || e.repeat || e.ctrlKey || e.metaKey) return; const q = more.find(q => 'Key' + q[6] === e.code); if (q && G.mine().length && $(`[data-k=${q[0]}]`).style.display !== 'none') q[7](G); }); };
  // his city: the gate (a click keeps it shut), the drum that calls the townsmen
  const fresh = H.fresh; H.fresh = function () {
    fresh.call(this); this.gv = undefined; const G = this.G, C = $('.engs'); this.city = null; if (!RT.me || !G.S.W.goal) return; const mk = (k, a, b, fn) => { const q = el(`<button class="cty">${RT.pic(k)}</button>`, C); q.dataset.tip = L(...a); q.dataset.sub = L(...b); q.onclick = () => { fn(q); this.dirty = 1; }; return q; };
    this.city = [mk('gate', ['The gate', '城门'], ['Opens by itself for your men and shuts behind them. Click: keep it shut', '自军出入时自动开关。点击：紧闭不开'], () => { const S = G.S; S.bar = S.bar ? 0 : 1; if (S.bar && S.ways[0].ajar) S.pass = 0; BP.snd.play('gate', 0.5); this.say(S.bar ? L('The gate stays shut', '紧闭城门') : L('The gate opens for your men again', '城门照常为自军开关')); }), mk('drum', ['The great drum', '大鼓'], ['Calls ten thousand townsmen to arms, once. Only when the enemy is on the wall or through it', '击鼓召乡勇一万，仅此一次；须待敌军登城或破城'], () => { if (G.S.drumOK()) { const q = G.S.drum(), k = Object.keys(G.groups).length + 1; if (k < 10) G.groups[k] = q.list.slice(); } else BP.sfx('click', 1, 0.25); })];
  };
  const slow = H.slow; H.slow = function () {
    slow.call(this); const G = this.G, S = G.S, ids = G.mine(), city = RT.me === 1 && !!S.W.goal, auto = city || !!RT.scn().auto; $('[data-k=arc]').style.display = city && ids.length && !ids.every(i => S.units[i].lay) ? '' : 'none'; const a = $('[data-k=auto]'); a.style.display = auto ? '' : 'none'; if (auto) { const gs = own(ids, S); a.classList.toggle('on', gs.length > 0 && gs.every(g => g.auto)); for (const [g, c] of this.cd) c.classList.toggle('self', !!g.auto); }
    if (this.city) { const [g, d] = this.city, w = S.ways[0]; g.classList.toggle('dead', !!w.broke); g.classList.toggle('on', !!S.bar); g.classList.toggle('open', !!w.ajar); d.classList.toggle('dead', (S.mil || 0) >= 1); d.classList.toggle('wait', !!S.drumOK()); }
  };
  // an enemy engine under the pointer
  const NAME = { ram: ['Their ram', '敌军冲车'], ladder: ['Their ladder', '敌军云梯'], tower: ['Their siege tower', '敌军攻城塔'], treb: ['Their trebuchet', '敌军投石车'] }, DO = { ram: ['Strike the men who push it. Men on the wall throw stones and oil', '击杀推车之兵；城上之兵会投石泼油'], ladder: ['Men on the wall push it away', '城上之兵可将其推倒'], tower: ['Strike it down, or fight them at the bridge', '将其摧毁，或在吊桥处迎战'], treb: ['Each group carries fire: it burns down unless they put it out', '每队携有火种，若不扑灭便会焚毁'] };
  const hover = H.hover; H.hover = function () {
    const G = this.G, S = G.S, h = G.hot; if (!h || h.fe === undefined) { hover.call(this); return; } const e = S.eng[h.fe], hp = e.k === 'tower' ? e.hp / RT.TOW.hp : e.k === 'treb' ? e.hp / RT.TREB.hp : 0;
    this.tip(`<b class="foe">${L(...NAME[e.k])}</b>${hp ? `<div class="bar"><s class="r" style="width:${Math.max(0, hp * 100)}%"></s></div>` : ''}<p>${L(...DO[e.k])}</p>${G.sel.size ? `<p class="do">${this.mouse()} ${e.k === 'treb' ? L('Ride out and burn it', '出城焚毁') : L('At it!', '进攻')}</p>` : ''}`, this.m.x, this.m.y + 24);
  };

  // ================================================================ which battle? ==
  const menu = H.menu; H.menu = function (first) {
    menu.call(this, first); const s = $('#screen'), G = this.G; if (first) { const f = $('.aim2', s), row = el(`<div class="scs">${Object.keys(S).map(k => `<button data-s="${k}" class="${k === RT.scene ? 'on' : ''}"><img src="${RT.PIX || ''}icons/scene-${k}.webp" alt=""><b>${L(...S[k].short)}</b></button>`).join('')}</div>`); f.replaceWith(row); row.querySelectorAll('button').forEach(b => (b.onclick = async () => { if (b.dataset.s === RT.scene) return; BP.sfx('click', 1, 0.4); row.querySelectorAll('button').forEach(q => q.classList.toggle('on', q === b)); await G.stage(b.dataset.s); this.menu(1); })); }
    const third = $('ul li:nth-child(3)', s); if (RT.me && third && first) third.innerHTML = `<span>${H.mouse ? this.mouse() : ''}${RT.pic('arc')}</span><b>${L('Hold the gate', '守门')}</b><em>${L('a half ring behind it', '门后列半环阵')}</em>`;
    else { const b = el(`<button class="btn soft">${L('Another battle', '另选战场')}</button>`, $('.sheet > .row', s)); b.onclick = () => { G.cheer = 0; this.menu(1); }; }
  };
  const result = H.result; H.result = function (win) { result.call(this, win); const s = $('#screen'), b = el(`<button class="btn soft">${L('Another battle', '另选战场')}</button>`, $('.sheet > .row', s)); b.onclick = () => { this.G.cheer = 0; this.menu(1); }; };
})();
