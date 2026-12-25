'use strict';
/* ==========================================================================
   Skills one can read, and the great moment of an ultimate.
     tiles      one word that says what a skill does, "Rank 3", the shortcut key in big letters
     fire       a general whose ultimate is charged: thin smooth fire round his picture and the sign above it (flame.js), small flames at his feet on the field
     R          a big burning key beside the generals' pictures: how many ultimates it sets off now, or the seconds until the next one. A click does the same
     the pause  R stops the battle for one second, everything becomes half as bright except those who cast, then the blow falls. Several at once share one pause
   The computer's ultimates do not stop the battle.
   ========================================================================== */
(function () {
  const RT = window.RT, BP = window.BP, L = BP.L, { clamp } = BP, { sin, cos, PI, max, min, ceil, hypot, floor, random } = Math, G = RT.Game.prototype, H = RT.Hud.prototype, LV = RT.LV, F = BP.FXT, $ = (q, e) => (e || document).querySelector(q), el = (h, c) => { const d = document.createElement('div'); d.innerHTML = h; const e = d.firstElementChild; if (c) c.append(e); return e; }, ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

  // ================================================================ what each one does, in a word ==
  const DOES = RT.DOES = {
    guanyu: [['Sweep', '横扫'], ['Strike', '斩将'], ['Guard', '护军'], ['Flood', '水淹']], zhangfei: [['Stun', '震慑'], ['Pierce', '贯穿'], ['Rage', '狂怒'], ['Quake', '震地']], liubei: [['Heal', '治疗'], ['Whirl', '旋斩'], ['Mend', '抚恤'], ['Heal all', '同心']],
    zhaoyun: [['Charge', '突进'], ['Shield', '护体'], ['Tough', '坚韧'], ['Dragon', '龙突']], huangzhong: [['Volley', '连射'], ['Snipe', '狙击'], ['Power', '强弓'], ['Arrows', '箭雨']], huangdao: [['Cleave', '劈斩'], ['Charge', '猛冲'], ['Guard', '护军'], ['Leap', '跃斩']],
    machao: [['Charge', '冲锋'], ['Thrusts', '连刺'], ['Speed', '疾驰'], ['Riders', '铁骑']], zhugeliang: [['Fire', '火攻'], ['Maze', '迷阵'], ['Recharge', '速备'], ['Firestorm', '火风']], caocao: [['Haste', '激励'], ['Heal', '恢复'], ['Power', '强军'], ['Shields', '护盾']],
    xiahoudun: [['Charge', '猛冲'], ['Taunt', '嘲讽'], ['Thorns', '反伤'], ['Fury', '狂怒']], dianwei: [['Whirl', '旋斩'], ['Throw', '飞戟'], ['Guard', '护军'], ['Unbroken', '不倒']], zhangliao: [['Dash', '突袭'], ['Haste', '疾行'], ['Weaken', '削弱'], ['Terror', '震恐']],
    simayi: [['Frost', '冰冻'], ['Drain', '吸取'], ['Recharge', '速备'], ['Thunder', '天雷']], lubu: [['Cleave', '横扫'], ['Leap', '飞跃'], ['Life drain', '吸血'], ['Ruin', '天崩']]
  };

  // ================================================================ the tiles ==
  const look = H.look; H.look = function () {
    const S = this.G.S; $('.own').querySelectorAll('.sk').forEach(b => { if (b.fy) return; b.fy = 1; const g = S.gens[+b.dataset.g], i = +b.dataset.i, w = DOES[g.sid || g.id]; if (w) el(`<em>${L(...w[i])}</em>`, b); const r = $('.rp', b), k = el('<span class="rank"></span>'); r.before(k); });
    look.call(this); const A = this.gens(), one = A.length === 1; $('.own').querySelectorAll('.sk').forEach(b => { const g = S.gens[+b.dataset.g], k = g.sk, i = +b.dataset.i, r = k.r[i], from = LV.from(i, r), t = r ? L(`Rank ${r}`, `${r} 级`) : LV.can(k, i) ? L('New', '可学') : L(`Level ${from}`, `${from} 级开启`), e = $('.rank', b); if (e.textContent !== t) e.textContent = t; e.classList.toggle('no', !r); e.classList.toggle('max', r > 4); });
  };

  // ================================================================ the cards, the burning sign, the big R ==
  const live = (S, g) => g.sk && g.sk.r[3] > 0 && S.units[g.lead].on, hot = (S, g) => live(S, g) && S.cool(g.sk, 3) <= 0;
  // whom R commands: the chosen generals; nobody chosen = everybody whose ultimate is charged
  H.pool = function () { const A = this.gens(); if (A.length) return A; const S = this.G.S; return S.gens.filter(g => !RT.vs(g.side) && hot(S, g)); };
  const cards = H.cards; H.cards = function () {
    cards.call(this); for (const [g, c] of this.cd) if (c.ul) { el('<b class="rr">R</b>', c); }
    const q = this.cue = el(`<button class="cue"><kbd>R</kbd><b></b></button>`); $('.cards').prepend(q); q.dataset.tip = L('Ultimates', '绝技'); q.dataset.key = 'R'; q.dataset.sub = L('Sets off the ultimates of the chosen generals; with nobody chosen, of all who burn. Hold to aim, let go to cast', '所选武将施放绝技；未选武将时，所有蓄满者齐发。按住瞄准，松开施放'); q.onclick = () => { this.cast(this.pool().map(g => g.lead), null); };
  };
  const slow = H.slow; H.slow = function () {
    slow.call(this); const S = this.G.S; let any = 0; for (const [g, c] of this.cd || []) if (c.ul) { const h = hot(S, g); c.classList.toggle('hot', h); if (live(S, g)) any = 1; if (h && c.wh === false && S.t > 1 && (this.told = this.told || 0) < (RT.big ? 1 : 3)) { this.told++; this.say(L(`${this.name(g)} is charged! Press R`, `${this.name(g)}绝技已蓄满！按 R 施放`)); } c.wh = h; }
    const q = this.cue; if (!q) return; const A = this.gens(), P = (A.length ? A : S.gens.filter(g => !RT.vs(g.side))).filter(g => live(S, g)), R = P.filter(g => hot(S, g)), n = R.length, now = n && R.some(g => { const u = S.units[g.lead], s = RT.kit(g).s[3], a = S.target(u, s); return a && S.good(u, s, a); }), t = n ? L('Ultimate', '绝技') + (n > 1 ? ` ×${n}` : '') : P.length ? ceil(min(...P.map(g => S.cool(g.sk, 3)))) + L(' s', ' 秒') : ''; q.classList.toggle('on', !!any); q.classList.toggle('hot', !!n); q.classList.toggle('now', !!now); const b = $('b', q); if (b.textContent !== t) b.textContent = t;
  };

  // the fire behind the pictures: the charged general's card, the sign above it, the big R; the ultimate in the panel (flame.js)
  const draw = H.draw; H.draw = function (dt, gd) {
    draw.call(this, dt, gd); if (!this.hth) this.hth = [new RT.Hearth($('.cards'), '.cards:not(.many) .card.hot:not(.dead):not(.gone),.cards:not(.many) .card.hot:not(.dead):not(.gone) .ul,.cue.hot kbd', e => (e.className === 'ul' || e.classList.contains('ul') ? { r: 0.5, s: 0.95 } : e.tagName === 'KBD' ? { r: 0.22, s: 1.5 } : { r: 0.10, s: 0.8, k: 0.8 })), new RT.Hearth($('.own'), '.ab.sk.ku.ready .pic', { r: 0.10, s: 1.0 })]; for (const q of this.hth) q.draw(min(0.05, dt));
  };

  // ================================================================ one second in which the world holds its breath ==
  const HOLD = 1.0, DARK = 0.5; RT.HOLD = HOLD;
  const cast = H.cast; H.cast = function () { const q = cast.apply(this, arguments), G = this.G; if (q && q.go && q.go.length) { G.pend = new Set(q.go.map(g => g.lead)); G.pid = (G.pid || 0) + 1; } return q; };
  const show = G.show; G.show = function (e) {
    if (e.k === 'spell' && e.i === 3 && this.pend && this.pend.has(e.u) && !this.over) {
      this.pend.delete(e.u); let c = this.cine; const v = this.fig[e.u], see = v && v.vis, same = c && c.id === this.pid; if (!same && see) { for (const q of this.fig) q.lit = 0; c = this.cine = { id: this.pid, t: 0, T: HOLD, w: 0, L: [] }; BP.snd.play('drum', 1); BP.snd.play('great', 0.7); }
      if (c && c.id === this.pid) { c.L.push(e.u); c.w = max(c.w, e.w); v.lit = 1; const h = this.hud; if (h) { document.body.classList.add('cine'); for (const [g, k] of h.cd || []) k.classList.toggle('cast', c.L.includes(g.lead)); } }
    }
    show.call(this, e);
  };
  // the wind-up of the blow is stretched over the pause, so that he draws back slowly and strikes at full speed
  const skpose = G.skpose; G.skpose = function (v, u, f) { const q = v.sk, c = this.cine; if (!v.lit || !c) return skpose.call(this, v, u, f); const k = this.S.t + this.acc - q.t0, w = q.w; if (k >= w) return skpose.call(this, v, u, f); const t0 = q.t0, l = q.last; q.t0 = this.S.t + this.acc - (0.6 * w * ss(0, 1, c.t / c.T) + 0.4 * k); q.last = undefined; const r = skpose.call(this, v, u, f); q.t0 = t0; q.last = l === undefined ? undefined : k; return r; };
  const marks = G.marks; G.marks = function (dt) {
    marks.call(this, dt); const S = this.S, C = this.cine; let k = 0;
    if (C) { if (!this.menu && !(this.paused && C.t >= C.T)) C.t += dt; const e = C.T + C.w * 0.6; k = ss(0, 0.10, C.t) * (1 - ss(e, e + 0.6, C.t)); const d = max(this.dk || 0, DARK * k); BP.U.uDim.value = d / 0.72; this.C.U.dim.value = d; if (C.t >= C.T && C.ui !== 1) { C.ui = 1; document.body.classList.remove('cine'); } if (C.t > e + 0.6) { for (const i of C.L) this.fig[i].lit = 0; this.cine = null; if (this.hud) for (const [, c] of this.hud.cd || []) c.classList.remove('cast'); } }
    if (this.film || this.menu) return; const fx = this.fx, t = this.t;
    // many fires at once: fewer flames each
    let fires = 0; for (const g of S.gens) if (!RT.vs(g.side) && g.sk && this.fig[g.lead] && this.fig[g.lead].hot > 0.03) fires++; const thin = this.load > 1 ? 0.35 : fires > 6 ? 0.6 : 1;
    for (const g of S.gens) {
      if (RT.vs(g.side) || !g.sk) continue; const v = this.fig[g.lead], u = v.u; if (!u) continue; const want = v.lit && C ? 1.55 : hot(S, g) ? 1 : 0; v.hot = v.hot === undefined ? want : v.hot + (want - v.hot) * min(1, dt * 5); if (v.hot < 0.03 || !v.vis || !u.on) continue;
      const a = v.hot, big = max(0, a - 1) * 1.8, yaw = v.yaw || 0, s = sin(yaw), c = cos(yaw), M = u.mount, n = ceil((M ? 16 : 9) * thin), rx = M ? 0.30 : 0.27, rz = M ? 0.66 : 0.27, y = v.y + (v.hop || 0), fl = 0.94 + 0.06 * sin(t * 9 + u.i) * sin(t * 5.3);
      fx.now(1, v.x, y + 0.045, v.z, (M ? 3.0 : 2.0) * fl * (1 + big * 0.4), 1, 0.34, 0.05, 0.85 * min(1, a), 0, F.puff, 1, 1, 0.45);
      for (let i = 0; i < n; i++) { const p = t * (1.05 + 0.25 * sin(i * 7.3)) + i * 0.618, m = floor(p), q = p - m, b = (i + 0.35 * sin(m * 3.7 + i)) / n * 2 * PI, w = 1 - 0.15 * q, X = sin(b) * rx * w, Z = cos(b) * rz * w, z = (0.40 + 0.09 * sin(i * 3.3 + m)) * (1 - 0.45 * q) * (1 + big), h = z * 0.42 + q * 0.26 * (1 + big * 1.6), o = min(1, q * 6) * min(1, (1 - q) * 1.8) * min(1, a);
        fx.now(0, v.x + X * c + Z * s, y + h, v.z - X * s + Z * c, z, 1, 0.66 - 0.42 * q, 0.18 - 0.14 * q, o, 0.22 * sin(p * 7 + i), F.flame, 0, 1.5, 0.4);
        if (i % 4 === 0) fx.now(0, v.x + X * c * 1.2 + 0.08 * sin(p * 6), y + 0.25 + q * 1.0, v.z - X * s * 1.2 + Z * c, 0.055 * (1 - q * 0.6), 1, 0.66, 0.28, o, 0, F.star, 0, 1, 1); }
      // while the world stands still he draws the fire to himself
      if (v.lit && C && C.t < C.T) for (let i = 0; i < 16; i++) { const q = (C.t * 1.7 + i * 0.381) % 1, b = i * 2.4 + 0.6 * q, r = 2.6 * (1 - q) * (1 - q) + 0.25, o = min(1, q * 3) * k; fx.now(0, v.x + sin(b) * r, y + 0.35 + 0.9 * q * (0.6 + 0.5 * sin(i)), v.z + cos(b) * r, 0.10 + 0.22 * (1 - q), 1, 0.66, 0.26, o, b, F.star, 0, 1, 0.9); }
    }
  };
  const fresh = G.fresh; G.fresh = function () { this.cine = null; this.pend = null; document.body.classList.remove('cine'); BP.U.uDim.value = 0; return fresh.apply(this, arguments); };
})();
