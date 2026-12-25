'use strict';
/* ==========================================================================
   Huang Zhong's two ways to fight as one sees them: the bow goes on his back and the great blade comes out in a turn, the skills of the blade, the button (V). Rules: stance.js.
   ========================================================================== */
(function () {
  const RT = window.RT, BP = window.BP, L = BP.L, { sin, cos, min, max, random, PI, hypot } = Math, G = RT.Game.prototype, H = RT.Hud.prototype, { NOW, SOUND, POSE, F, lit, rnd } = RT.SKFX, $ = (q, e) => (e || document).querySelector(q), el = (h, c) => { const d = document.createElement('div'); d.innerHTML = h; const e = d.firstElementChild; if (c) c.append(e); return e; };
  POSE.huangdao = [{ c: 'a1' }, { c: 'a2' }, 0, { c: 'a2' }]; SOUND.huangdao = ['slash', 'dash', 0, 'dash'];
  NOW.huangdao = [
    (g, u, e, c) => { g.sweep(u, { r: 2.45, a0: 1.7, a1: -1.7, col: c, T: 0.30, tilt: 0.12 }); g.sweep(u, { r: 1.9, a0: 1.5, a1: -1.8, col: [1, 0.9, 0.66], T: 0.30, tilt: 0.20, delay: 0.05 }); g.fx.burst(u.x + sin(u.cy) * 1.3, g.gy(u) + 0.5, u.z + cos(u.cy) * 1.3, 14, c, { v: 3.4, up: 1, g: 6, size: [0.12, 0.02], life: 0.4 }); },
    (g, u, e, c) => { g.wind(u, 18, c, 14); g.lance(u, { l: 4.6, w: 0.9, col: c, T: 0.30 }); },
    0,
    (g, u, e, c) => { g.fx.dust(u.x, u.z, 14, 1.4); g.fx.ring(u.x, u.z, 1.2, c, 0.4); g.wind(u, 14, c, 10); }
  ];
  // which body and which weapon he shows
  const LEN = 2.06; G.arms = function (v, G1) { const blade = G1.sid === 'huangdao', look = G1.hero.look; v.bow = v.bow || v.K; if (blade && !v.dao) v.dao = this.kind('g-huangdao', Object.assign({}, look, { weapon: 'dadao', off: 0, blade: 1 }), 0, 3); v.K = blade ? v.dao : v.bow; v.f.style = v.u.role; v.f.len = blade ? LEN : 0; v.f.tip = v.f.mid = null; v.tr = []; v.f.atk = null; v.f.aw = 0; v.f.old = null; v.f.ow = 0; };
  // built when the battle begins, so that the first change does not stop the picture
  const enter = G.enter; G.enter = function (u) { const v = enter.call(this, u), g = this.S.gens[u.g]; if (u.gen && RT.KITS[g.id] && g.hero.look && !v.dao) { v.bow = v.K; v.dao = this.kind('g-huangdao', Object.assign({}, g.hero.look, { weapon: 'dadao', off: 0, blade: 1 }), 0, 3); } return v; };
  const show = G.show; G.show = function (e) {
    if (e.k !== 'stance' && e.k !== 'slam') { show.call(this, e); return; } const S = this.S, u = S.units[e.u], g = S.gens[u.g], c = RT.kit(g).col, fx = this.fx, v = this.loud(e.x, e.z), y = this.gy(u);
    if (e.k === 'slam') { this.quake(e.x, e.z, 2.7, c); fx.ring(e.x, e.z, 2.6, c, 0.5); this.spread({ x: e.x, z: e.z, y: u.wall, r: 3.0, T: 0.6, c }); u.cy = u.yaw; this.sweep(u, { r: 2.6, a0: 0, a1: 6.6, col: c, T: 0.34, tilt: 0.06 }); this.sweep(u, { r: 2.0, a0: 3.2, a1: 9.6, col: [1, 0.86, 0.6], T: 0.36, tilt: 0.12, delay: 0.06 }); fx.dust(e.x, e.z, 20, 2.4); fx.burst(e.x, y + 0.2, e.z, 26, c, { v: 5, up: 3, g: 8, size: [0.16, 0.02], life: 0.6 }); this.shake = min(1, this.shake + 0.75 * v); BP.snd.play('gate', 0.9 * v, { pitch: 0.8 }); BP.snd.play('crit', 0.6 * v); const f = this.fig[e.u]; f.sk = { clip: RT.CLIPS['glaive.a2'], w: 0.02, t0: S.t - 0.02, spin: 0, turn: 0 }; return; }
    const f = this.fig[e.u], blade = e.to === 1; this.arms(f, g); f.sk = { clip: RT.CLIPS[blade ? 'glaive.cheer' : 'bow.cheer'], w: 0.42, t0: S.t, spin: 1, turn: 0 }; f.yell = 0.7;
    this.spread({ x: u.x, z: u.z, y: u.wall, r: 1.7, T: 0.55, c }); fx.ring(u.x, u.z, 1.4, c, 0.45); for (let i = 0; i < 2; i++) this.stroke3({ x: u.x, y: y + 0.32 + i * 0.42, z: u.z, yaw: u.yaw, u: u.i, r0: 0.50 - i * 0.08, r1: 0.74 - i * 0.10, a0: i * 3.1, a1: i * 3.1 + (blade ? 5.4 : -5.4), col: c, T: 0.40, tilt: 0.16 - i * 0.32, delay: i * 0.06 });
    for (let i = 0; i < 26; i++) { const a = random() * 2 * PI, r = 0.35 + random() * 0.4; fx.p({ x: u.x + cos(a) * r, y: y + random() * 0.9, z: u.z + sin(a) * r, vx: -sin(a) * 2.2, vy: rnd(0.8, 2.4), vz: cos(a) * 2.2, drag: 1.5, life: rnd(0.4, 0.8), size: [0.09, 0.01], col: lit(c, random() * 0.5), tile: F.star, add: 1 }); }
    if (v > 0.05) { BP.snd.play(blade ? 'slash' : 'arrow', 0.8 * v, { pitch: blade ? 0.7 : 0.8 }); BP.snd.play('spark', 0.5 * v); }
    if (!RT.vs(u.side)) this.pops.push({ x: u.x, y: y + 1.1, z: u.z, s: blade ? L('Blade', '大刀') : L('Bow', '强弓'), c: blade ? '#ffb46a' : '#ffe08a', t: this.t, k: 1 }); if (this.hud) { this.hud.cards(); this.hud.dirty = 1; }
  };
  // ================================================================ the button ==
  const two = S => ids => [...new Set(ids.map(i => S.units[i].g))].map(g => S.gens[g]).filter(g => RT.KITS[g.id] && g.sk && S.units[g.lead].on);
  H.turn = function () { const S = this.G.S, A = two(S)(this.G.mine()); if (!A.length) return; const q = S.order(A.map(g => g.lead), { t: 'stance' }); if (!q.length) BP.sfx('click', 1, 0.3); this.dirty = 1; };
  const build = H.build; H.build = function () { build.call(this); const cm = $('.cmd'), b = el(RT.ab('data-k="stance"', 'st-blade', L('Blade', '大刀'), 'V'), cm); cm.prepend(b); b.dataset.key = 'V'; b.onclick = () => this.turn(); };
  const keys = H.keys; H.keys = function () { keys.call(this); const G = this.G; addEventListener('keydown', e => { if (e.code === 'KeyV' && !e.repeat && !G.menu && !G.film && !e.ctrlKey && !e.metaKey) this.turn(); }); };
  const slow = H.slow; H.slow = function () {
    slow.call(this); const S = this.G.S, A = two(S)(this.G.mine()), b = $('[data-k=stance]'); b.style.display = A.length ? '' : 'none'; if (!A.length) return; const blade = A[0].sid !== 'huangdao'; b.classList.toggle('wait', S.t < (A[0].swT || 0)); if (b.now === blade) return; b.now = blade; const i = $('.pic', b); if (i) i.outerHTML = RT.pic(blade ? 'st-blade' : 'st-bow'); const w = $('em', b); if (w) w.textContent = blade ? L('Blade', '大刀') : L('Bow', '强弓'); b.dataset.tip = blade ? L('Draw the great blade', '换用大刀') : L('Take up the bow', '换用强弓'); b.dataset.sub = blade ? L('For close fighting: other skills, and he can duel. Each weapon\'s skills rest by themselves', '近战：技能随之改变，并可单挑；两套技能各自冷却') : L('For the distance: other skills. Each weapon\'s skills rest by themselves', '远射：技能随之改变；两套技能各自冷却');
  };
})();
