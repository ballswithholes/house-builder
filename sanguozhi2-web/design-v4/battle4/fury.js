'use strict';
/* ==========================================================================
   Skills one can read, and the great moment of an ultimate.
     tiles      one word that says what a skill does, "Rank 3", the shortcut key in big letters
     fire       a general whose ultimate is charged burns: his picture, the sign above it and he himself on the field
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

  // ================================================================ a wreath of fire, painted once, sixteen pictures that run for ever ==
  const NF = 16, FW = 96, FH = 136;
  const paint = () => {
    const c = document.createElement('canvas'); c.width = FW * NF; c.height = FH; const g = c.getContext('2d'), I = g.createImageData(c.width, FH), D = I.data, P = 4, hash = (x, y) => { const s = sin(x * 127.1 + y * 311.7) * 43758.5453; return s - floor(s); };
    const T = [0, 1].map(o => { const p = P << o, w = 24, a = new Float32Array(w * p); for (let y = 0; y < p; y++) for (let x = 0; x < w; x++) a[y * w + x] = hash(x + o * 57, y + o * 13); return { p, w, a }; }), noise = (o, x, y) => { const { p, w, a } = T[o], X = floor(x), Y = floor(y), fx = x - X, fy = y - Y, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), at = (i, j) => a[(((j % p) + p) % p) * w + (((i % w) + w) % w)]; return (at(X, Y) * (1 - u) + at(X + 1, Y) * u) * (1 - v) + (at(X, Y + 1) * (1 - u) + at(X + 1, Y + 1) * u) * v; };
    for (let f = 0; f < NF; f++) { const t = f / NF; for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) {
      const x = (i + 0.5) / FW * 2 - 1, y = -((j + 0.5) / FH * 2 - 1) * (FH / FW) - 0.30, up = max(0, y), sway = (noise(0, x * 2 + 9, y * 1.6 - t * P) - 0.5) * 0.34 * up, X = x + sway, r = hypot(X, y > 0 ? y / 1.34 : y), d = r - 0.60; if (d < -0.24 || d > 0.42) continue;
      const n = noise(0, X * 3.4 + 5, y * 2.0 - t * P) * 0.62 + noise(1, X * 7.0, y * 4.0 - t * P * 2) * 0.38, h = (d < 0 ? 1 + d * 1.9 : 1 - d / (0.16 + 0.26 * ss(-0.7, 0.9, y))) * 0.92 + (n - 0.5) * 1.35 - 0.18, a = ss(0.10, 0.42, h) * ss(-0.24, -0.06, d) * ss(1.0, 0.80, Math.abs(x)) * ss(1.10, 0.72, y + (n - 0.5) * 0.5); if (a <= 0) continue;
      const k = clamp(h, 0, 1), q = (j * c.width + f * FW + i) * 4; D[q] = 255 * min(1, 0.72 + k * 0.7); D[q + 1] = 255 * clamp(-0.02 + k * 0.96, 0.08, 0.95); D[q + 2] = 255 * clamp((k - 0.55) * 1.25, 0.02, 0.62); D[q + 3] = 255 * a; } }
    g.putImageData(I, 0, 0); c.toBlob(b => { const u = URL.createObjectURL(b); document.documentElement.style.setProperty('--fire', `url(${u})`); });
  };
  const fire = c => `<i class="fire ${c || ''}"><s></s></i>`;

  // ================================================================ the tiles ==
  const build = H.build; H.build = function () { paint(); build.call(this); };
  const look = H.look; H.look = function () {
    const S = this.G.S; $('.own').querySelectorAll('.sk').forEach(b => { if (b.fy) return; b.fy = 1; const g = S.gens[+b.dataset.g], i = +b.dataset.i, w = DOES[g.sid || g.id]; if (w) el(`<em>${L(...w[i])}</em>`, b); const r = $('.rp', b), k = el('<span class="rank"></span>'); r.before(k); if (i === 3) b.prepend(el(fire())); });
    look.call(this); const A = this.gens(), one = A.length === 1; $('.own').querySelectorAll('.sk').forEach(b => { const g = S.gens[+b.dataset.g], k = g.sk, i = +b.dataset.i, r = k.r[i], from = LV.from(i, r), t = r ? L(`Rank ${r}`, `${r} 级`) : LV.can(k, i) ? L('New', '可学') : L(`Level ${from}`, `${from} 级开启`), e = $('.rank', b); if (e.textContent !== t) e.textContent = t; e.classList.toggle('no', !r); e.classList.toggle('max', r > 4); });
  };

  // ================================================================ the cards, the burning sign, the big R ==
  const live = (S, g) => g.sk && g.sk.r[3] > 0 && S.units[g.lead].on, hot = (S, g) => live(S, g) && S.cool(g.sk, 3) <= 0;
  // whom R commands: the chosen generals; nobody chosen = everybody whose ultimate is charged
  H.pool = function () { const A = this.gens(); if (A.length) return A; const S = this.G.S; return S.gens.filter(g => !RT.vs(g.side) && hot(S, g)); };
  const cards = H.cards; H.cards = function () {
    cards.call(this); for (const [g, c] of this.cd) if (c.ul) { c.prepend(el(fire('body'))); c.ul.before(el(fire('sign'))); el('<b class="rr">R</b>', c); }
    const q = this.cue = el(`<button class="cue">${fire()}<kbd>R</kbd><b></b></button>`); $('.cards').prepend(q); q.dataset.tip = L('Ultimates', '绝技'); q.dataset.key = 'R'; q.dataset.sub = L('Sets off the ultimates of the chosen generals; with nobody chosen, of all who burn. Hold to aim, let go to cast', '所选武将施放绝技；未选武将时，所有蓄满者齐发。按住瞄准，松开施放'); q.onclick = () => { this.cast(this.pool().map(g => g.lead), null); };
  };
  const slow = H.slow; H.slow = function () {
    slow.call(this); const S = this.G.S; let any = 0; for (const [g, c] of this.cd || []) if (c.ul) { const h = hot(S, g); c.classList.toggle('hot', h); if (live(S, g)) any = 1; if (h && c.wh === false && S.t > 1 && (this.told = this.told || 0) < 3) { this.told++; this.say(L(`${this.name(g)} is charged! Press R`, `${this.name(g)}绝技已蓄满！按 R 施放`)); } c.wh = h; }
    const q = this.cue; if (!q) return; const A = this.gens(), P = (A.length ? A : S.gens.filter(g => !RT.vs(g.side))).filter(g => live(S, g)), R = P.filter(g => hot(S, g)), n = R.length, now = n && R.some(g => { const u = S.units[g.lead], s = RT.kit(g).s[3], a = S.target(u, s); return a && S.good(u, s, a); }), t = n ? L('Ultimate', '绝技') + (n > 1 ? ` ×${n}` : '') : P.length ? ceil(min(...P.map(g => S.cool(g.sk, 3)))) + L(' s', ' 秒') : ''; q.classList.toggle('on', !!any); q.classList.toggle('hot', !!n); q.classList.toggle('now', !!now); const b = $('b', q); if (b.textContent !== t) b.textContent = t;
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
    for (const g of S.gens) {
      if (RT.vs(g.side) || !g.sk) continue; const v = this.fig[g.lead], u = v.u; if (!u) continue; const want = v.lit && C ? 1.55 : hot(S, g) ? 1 : 0; v.hot = v.hot === undefined ? want : v.hot + (want - v.hot) * min(1, dt * 5); if (v.hot < 0.03 || !v.vis || !u.on) continue;
      const a = v.hot, yaw = v.yaw || 0, s = sin(yaw), c = cos(yaw), M = u.mount, n = M ? 22 : 15, rx = M ? 0.50 : 0.42, rz = M ? 1.02 : 0.42, y = v.y + (v.hop || 0), fl = 0.90 + 0.10 * sin(t * 13 + u.i) * sin(t * 7.3);
      fx.now(1, v.x, y + 0.05, v.z, (M ? 4.4 : 3.0) * fl, 1, 0.34, 0.07, 0.80 * min(1.25, a), 0, F.sun, 1, 1, 0.8);
      fx.now(0, v.x, y + (M ? 0.75 : 0.5), v.z, (M ? 3.4 : 2.3) * fl, 1, 0.42, 0.10, 0.34 * min(1.4, a), 0, F.sun, 0, 1, 1);
      for (let i = 0; i < n; i++) { const p = t * (1.25 + 0.4 * sin(i * 7.3)) + i * 0.618, m = floor(p), q = p - m, b = (i / n + 0.13 * sin(m * 3.7 + i)) * 2 * PI, w = 1 - 0.34 * q, X = sin(b) * rx * w, Z = cos(b) * rz * w, h = q * (1.05 + 0.5 * sin(i * 2.1 + m)) * (M ? 1.35 : 1.05) * (0.7 + 0.3 * a), z = (1.02 - 0.62 * q) * (M ? 1 : 0.72) * (0.75 + 0.3 * a), o = min(1, q * 6) * (1 - q * q) * min(1, a);
        fx.now(0, v.x + X * c + Z * s, y + 0.22 + h, v.z - X * s + Z * c, z, 1, 0.78 - 0.56 * q, 0.26 - 0.22 * q, o, 0.35 * sin(p * 9 + i), F.flame, 0, 1.35, 0.62);
        if (i % 3 === 0) fx.now(0, v.x + X * c * 1.5 + 0.12 * sin(p * 11), y + 0.4 + q * 2.1, v.z - X * s * 1.5 + Z * c, 0.09 * (1 - q * 0.6), 1, 0.70, 0.30, o, 0, F.star, 0, 1, 1); }
      // while the world stands still he draws the fire to himself
      if (v.lit && C && C.t < C.T) for (let i = 0; i < 16; i++) { const q = (C.t * 1.7 + i * 0.381) % 1, b = i * 2.4 + 0.6 * q, r = 2.6 * (1 - q) * (1 - q) + 0.25, o = min(1, q * 3) * k; fx.now(0, v.x + sin(b) * r, y + 0.35 + 0.9 * q * (0.6 + 0.5 * sin(i)), v.z + cos(b) * r, 0.10 + 0.22 * (1 - q), 1, 0.66, 0.26, o, b, F.star, 0, 1, 0.9); }
    }
  };
  const fresh = G.fresh; G.fresh = function () { this.cine = null; this.pend = null; document.body.classList.remove('cine'); BP.U.uDim.value = 0; return fresh.apply(this, arguments); };
})();
