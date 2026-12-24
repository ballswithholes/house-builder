'use strict';
/* ==========================================================================
   Storm the City - what helps a player to find the way: the two goals under the clock (a click flies there), the flight over the city before the first battle, orders given one after the other
   (Shift) drawn as a path, and a call when an engine stands without its crew or burns. Adds to RT.Game and RT.Hud.
   ========================================================================== */
(function () {
  const RT = window.RT, BP = window.BP, L = BP.L, { clamp } = BP, PI = Math.PI, G = RT.Game.prototype, H = RT.Hud.prototype, $ = (q, e) => (e || document).querySelector(q);
  const HOME = { x: -20, z: 0.6, yaw: -0.10, pit: 0.80, d: 18 }, best = S => S.ways.reduce((a, w) => (w.broke && !a.broke || w.broke === a.broke && w.hp / w.hp0 < a.hp / a.hp0 ? w : a));

  // ================================================================ the goals ==
  const GOALS = [
    { k: 'gate', name: ['Break in', '攻破城防'], what: ['Ram or trebuchet break the gate. Ladders and the tower lead over the wall', '冲车或投石车攻破城门；云梯与攻城塔可越墙而入'], go: S => { const w = best(S); return [w.x - 3, w.z, 15]; }, at: S => { const w = best(S); return w.broke ? 1 : 1 - w.hp / w.hp0; } },
    { k: 'palace', name: ['Take the palace', '攻占宫城'], what: ['Hold the square before it with three men or more until the bar is full. The fewer defenders are left, the faster', '至少三队占住殿前广场，直到进度填满；守军越少，占领越快'], go: S => [S.W.goal.x - 2, S.W.goal.z, 15], at: S => S.cap || 0 }
  ];
  const build = H.build; H.build = function () {
    build.call(this); const G = this.G, box = document.createElement('div'); box.className = 'goals'; $('.mid').append(box);
    this.gl = GOALS.map((q, i) => { const b = document.createElement('button'); b.className = 'goal'; b.innerHTML = `${RT.pic(q.k)}<i><s></s></i>`; b.dataset.tip = L(...q.name); b.dataset.sub = L(...q.what); b.onclick = () => { const [x, z, d] = q.go(G.S); G.goto(x, z, Math.min(G.g.d, d)); BP.sfx('click', 1, 0.4); }; box.append(b); return b; });
  };
  const slow = H.slow; H.slow = function () {
    slow.call(this); const S = this.G.S; let open = 0; GOALS.forEach((q, i) => { const v = q.at(S), b = this.gl[i], done = v >= 1 || i === 0 && S.units.some(u => u.on && !u.side && !u.lay && u.x > 0.5); if (!i) open = done; $('i s', b).style.width = (done ? 100 : v * 100) + '%'; b.classList.toggle('done', done); b.classList.toggle('now', i ? !!open : !done); b.classList.toggle('take', i === 1 && v > 0.01 && v > (this.gv || 0) - 1e-6); if (i) this.gv = v; });
  };

  // ================================================================ the flight over the city ==
  const FILM = [[0, { x: 24, z: 0.5, yaw: -1.15, pit: 0.30, d: 11 }], [1.5, { x: 22.5, z: 0.5, yaw: -1.15, pit: 0.36, d: 12 }], [2.7, { x: 10, z: 0.8, yaw: -1.0, pit: 0.62, d: 15 }], [3.9, { x: -0.8, z: 0.6, yaw: -1.0, pit: 0.44, d: 11 }], [4.9, { x: -1.6, z: 0.6, yaw: -0.95, pit: 0.46, d: 11.5 }], [6.6, HOME]];
  // a smooth curve through all the points, without a halt at any of them
  const pose = t => { let i = 0; while (i < FILM.length - 2 && t > FILM[i + 1][0]) i++; const [a, A] = FILM[i], [b, B] = FILM[i + 1], h = b - a, k = clamp((t - a) / h, 0, 1), P = FILM[i - 1], N = FILM[i + 2], o = {}, k2 = k * k, k3 = k2 * k; for (const q in A) { const m0 = P ? (B[q] - P[1][q]) / (b - P[0]) * h : 0, m1 = N ? (N[1][q] - A[q]) / (N[0] - a) * h : 0; o[q] = (2 * k3 - 3 * k2 + 1) * A[q] + (k3 - 2 * k2 + k) * m0 + (3 * k2 - 2 * k3) * B[q] + (k3 - k2) * m1; } return o; };
  G.fly = function () { this.film = { t: 0, said: 0 }; document.body.classList.add('film'); Object.assign(this.g, pose(0)); Object.assign(this.c, pose(0)); };
  G.land = function () { if (!this.film) return; this.film = null; document.body.classList.remove('film'); Object.assign(this.g, HOME); BP.sfx('drum', 1); };
  const camera = G.camera; G.camera = function (dt) {
    const F = this.film; if (F) { F.t += Math.min(dt, 0.05); const p = pose(F.t); Object.assign(this.g, p); Object.assign(this.c, p); const say = (n, t, a) => { if (F.said < n && F.t > t) { F.said = n; if (this.hud) this.hud.say(L(...a)); } }; say(1, 0.15, ['Take the palace', '攻占宫城']); say(2, 3.2, ['Break the gate', '攻破城门']); if (F.t >= FILM[FILM.length - 1][0]) this.land(); }
    camera.call(this, dt);
  };
  addEventListener('pointerdown', e => { const G = RT.game; if (G && G.film) { G.land(); e.stopPropagation(); e.preventDefault(); } }, true); addEventListener('keydown', e => { const G = RT.game; if (G && G.film) { G.land(); e.stopPropagation(); e.preventDefault(); } }, true);

  // ================================================================ orders one after the other ==
  const over = H.over2d; H.over2d = function () {
    over.call(this); const G = this.G, S = G.S, g = this.g; if (G.menu || !S.plans.length || !G.sel.size) return; const at = o => { if (o.way !== undefined) { const w = S.ways[o.way]; return [w.x - 0.8, w.z]; } if (o.tgt !== undefined) { const u = S.units[o.tgt]; return [u.x, u.z]; } return [o.x, o.z]; };
    for (const p of S.plans) {
      const ids = [...p.ids].filter(i => G.sel.has(i) && S.units[i].on); if (!ids.length) continue; let x = 0, z = 0; for (const i of ids) { const u = S.units[i], mv = u.ord.t === 'move' || u.ord.t === 'amove'; x += mv ? u.gx : u.x; z += mv ? u.gz : u.z; } const P = [[x / ids.length, z / ids.length]].concat(p.list.map(at)).map(([x, z]) => G.proj(x, G.L.h(x, z) + 0.05, z)); g.save(); g.lineCap = 'round'; g.setLineDash([2, 9]); g.lineDashOffset = -G.t * 14; for (const [w, c] of [[5, 'rgba(8,16,16,.55)'], [2.6, '#d9ffe9']]) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); let pen = 0; for (const q of P) { if (!(q.w > 0)) { pen = 0; continue; } g[pen ? 'lineTo' : 'moveTo'](q.x, q.y); pen = 1; } g.stroke(); } g.setLineDash([]);
      P.slice(1).forEach((q, i) => { if (!q.on) return; const o = p.list[i], red = o.t !== 'move'; g.beginPath(); g.arc(q.x, q.y, 10, 0, 7); g.fillStyle = red ? '#a8382b' : '#1c7f62'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fbf7ea'; g.stroke(); g.fillStyle = '#fff'; g.font = '700 12px "SG Read", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(i + 1, q.x, q.y + 0.5); g.textBaseline = 'alphabetic'; }); g.restore();
    }
  };

  // ================================================================ an engine needs somebody ==
  const WHY = { ram: ['The ram has no crew', '冲车无人推动'], tower: ['The tower has no crew', '攻城塔无人操作'], treb: ['The trebuchet has no crew', '投石车无人操作'] };
  const calls = H.calls; H.calls = function () {
    calls.call(this); const G = this.G, S = G.S, W = this.ce && this.ceS === S ? this.ce : (this.ceS = S, this.ce = new Map()), open = S.ways.some(w => w.broke);
    for (const e of S.eng) {
      if (e.side || e.k === 'ladder') continue; let q = W.get(e.i); if (!q) W.set(e.i, q = { had: 0, till: 0 }); const n = e.crew.filter(i => i >= 0).length, dead = e.st === 'dead' || e.st === 'up' || e.k === 'ram' && open; if (n) q.had = 1; else if (q.had && !dead) { q.had = 0; q.till = S.t + 25; q.why = WHY[e.k]; this.say(L(...q.why)); } if (n || dead) q.till = 0; if (e.burn && !dead) { q.till = S.t + 1; q.why = ['The trebuchet burns! Drive them off, the crew puts it out', '投石车起火！击退敌兵即可扑灭']; }
      const p = G.proj(e.x, 0.8, e.z), out = !(p.w > 0 && p.x > G.w * 0.03 && p.x < G.w * 0.97 && p.y > G.h * 0.04 && p.y < G.h * 0.96), show = out && S.t < q.till && !G.menu && !S.over; if (!show) { if (q.el) { q.el.remove(); q.el = null; } continue; }
      if (!q.el || !q.el.isConnected) { const b = q.el = document.createElement('button'); b.className = 'call eng'; b.innerHTML = `<span class="fc">${RT.pic(e.k)}</span><s></s>`; $('.calls').append(b); b.onclick = () => { G.selectEngine(e); G.goto(e.x, e.z); BP.sfx('click', 1, 0.4); }; } q.el.dataset.tip = L(...q.why); this.rim(q.el, e.x, e.z);
    }
    // two calls never lie on top of each other: the lower one makes room along the edge
    const B = [...$('.calls').children].filter(b => b.at).sort((a, b) => a.at[1] - b.at[1] || a.at[0] - b.at[0]), r = this.unit() * 4.2; if (B.length > 1) B.forEach((b, i) => { for (const a of B.slice(0, i)) if (Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) < r) { if (b.at[0] < G.w * 0.2 || b.at[0] > G.w * 0.8) b.at[1] = a.at[1] + r; else b.at[0] = a.at[0] + r; } b.style.transform = `translate(${b.at[0]}px,${b.at[1]}px)`; });
  };

  // what the battle tells us
  const show = G.show; G.show = function (e) {
    if (e.k === 'shut') { if (this.hud) { this.hud.say(e.storm ? L('First the gate, then inside!', '先破城门，再杀入城！') : L('The gate is shut. They wait out of bowshot', '城门紧闭，部队在射程外待命')); const b = this.hud.gl[0]; b.classList.remove('hint'); void b.offsetWidth; b.classList.add('hint'); } return; } if (e.k === 'next') { for (const i of e.ids.slice(0, 1)) { const u = this.S.units[i]; this.fx.ring(u.x, u.z, 0.9, [0.55, 1, 0.75], 0.4); } return; }
    show.call(this, e);
  };
})();
