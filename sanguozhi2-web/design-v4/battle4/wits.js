'use strict';
/* ==========================================================================
   Common sense for everybody the computer leads, in every kind of battle (city held, city stormed, open field). The plans (combat.js, siege.js, foe.js, field.js) say where a group goes; this looks after its skin:
     shot at from out of reach   whoever is hit by arrows and cannot strike back does not stand there: he charges the archers (riders first, neighbours with him) if they are weak enough,
                                 goes home through the gate, or moves to a place where fewer bows reach him. Archers shoot back, or give way to more archers
     burning ground              nobody stays in fire, storm or a rain of arrows; only who is in the middle of a fight is held there. The player's idle men step out too
   S.wits(side) twice a second. How quick they are depends on the strength of the opponent.
   ========================================================================== */
(function () {
  const G0 = typeof window !== 'undefined' ? window : globalThis, RT = G0.RT, P = RT.Sim.prototype, { sin, cos, atan2, max, min, PI, abs, floor } = Math, hypot = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c);
  // ---- who was hit from afar, and by whom. What is handed over may be the arrow itself, so ask where the archer stands
  const note = (S, u, t) => { const s = u && S.units[u.i]; if (!s || !t || !t.on || !s.R.far || s.side === t.side || hypot(s.x - t.x, s.z - t.z) < 3.4) return; const G = S.gens[t.g]; if (S.minded(G)) (G.hit || (G.hit = [])).push([S.t, u.i, t.i]); };
  const hurt = P.hurt; P.hurt = function (u, t, d, k, kick, block) { if (k === 'arrow') note(this, u, t); return hurt.call(this, u, t, d, k, kick, block); };
  const smite = P.smite; if (smite) P.smite = function (u, t) { note(this, this.units[u.i], t); return smite.apply(this, arguments); };

  const M = {
    // led by the computer: his own side, whoever is left to his own judgement, and the besiegers when a plan leads them
    minded(G) { return this.led(G) || this.scheme > 0 && !this.follow && !!this.W.goal && G.side !== this.W.goal.own && G.mode !== 'relief'; },
    // 0 slow, 1 equal, 2 sharp
    sharp(s) { return s !== this.aiSide ? 1 : this.hard > 1.05 ? 2 : this.hard > 0.9 ? 1 : 0; },
    might(L) { let p = 0; for (const u of L) p += u.hp / 1000 * (u.gen ? 2 : 1) * (u.mount ? 1.3 : 1) * (u.R.far ? 0.55 : 1) * (this.gens[u.g].eng ? 0.2 : 1); return p; },
    // how many bows of the enemy reach this place
    bows(s, x, z) { let n = 0; const q = { x, z, wall: 0 }; for (const u of this.units) if (u.on && u.side !== s && u.R.far && !u.hid) { const R = u.R.far * (u.wall ? 1.3 : 1) + 0.4; if (hypot(u.x - x, u.z - z) < R && !this.across(u, q)) n += u.gen ? 2 : 1; } return n; },
    // a place near by where fewer of them reach
    cover(s, l) {
      const W = this.W, inn = this.W.goal ? l.x > W.wallX : 0, now = this.bows(s, l.x, l.z), foes = this.units.filter(u => u.on && u.side !== s && !u.lay && !u.R.far && !u.hid); let b = null, bs = now * 0.62; if (!now) return null;
      for (const r of [2.4, 4.4, 6.8, 9.5]) for (let k = 0; k < 12; k++) { const a = k / 12 * 2 * PI + r, x = l.x + sin(a) * r, z = l.z + cos(a) * r; if (x < W.x0 + 2.5 || x > (W.x1 || 33) - 2.5 || abs(z) > 17 || W.goal && (x > W.wallX - 0.8) !== !!inn && abs(x - W.wallX) < 60) continue; const p = this.free(x, z, 0, l.mount); if (hypot(p[0] - x, p[1] - z) > 0.8) continue; let v = this.bows(s, x, z) + r * 0.22; for (const f of foes) { const d = hypot(f.x - x, f.z - z); if (d < 5) v += (5 - d) * 0.30; } if (v < bs) { bs = v; b = p; } } return b;
    },
    wits(s) {
      const U = this.units, t = this.t, lv = this.sharp(s), W = this.W, X = W.wallX, city = !!W.goal, hold = city && W.goal.own === s, D = (a, b) => hypot(a.x - b.x, a.z - b.z), job = u => ['break', 'attack', 'scale', 'crew', 'board'].includes(u.ord.t), ground = G => this.alive(G).map(i => U[i]).filter(u => !u.lay && !u.cl && !u.ride && !u.duel && u.ord.t !== 'crew');
      for (const G of this.gens) {
        if (G.side !== s || G.eng || !G.hit || !G.hit.length || !this.minded(G)) continue; const H = G.hit = G.hit.filter(h => t - h[0] < 6 && U[h[1]].on); if (H.length < [4, 3, 2][lv] || t < (G.witT || 0)) continue; const all = ground(G), hurt1 = U[H[H.length - 1][2]], v0 = hurt1.on && all.includes(hurt1) ? hurt1 : all[0], A = v0 ? all.filter(u => D(u, v0) < 7 && (!city || (u.x > X) === (v0.x > X))) : all; if (!A.length) continue;
        const l = A.find(u => u.gen) || A[0], stray = city && A.length < all.length * 0.6 || G.wall && !l.lay, bow = A[A.length - 1].R.far, idle = A.filter(u => !job(u) && (u.tgt < 0 || u.tgt >= 0 && !bow && D(u, U[u.tgt]) > 3.2) && u.v < 0.9).length; if (idle < A.length * 0.5) continue;
        // who shoots: the group with most hits
        const n = {}; for (const h of H) n[U[h[1]].g] = (n[U[h[1]].g] || 0) + 1; const F = this.gens[+Object.keys(n).reduce((a, b) => (n[b] > n[a] ? b : a))], Q = this.alive(F).map(i => U[i]).filter(u => u.R.far), low = Q.filter(u => !u.lay && !u.ride); if (!Q.length) continue; G.hit = [];
        if (G.mode === 'raid' && !G.ph) { for (const q of this.gens) if (q.side === s && q.mode === 'raid' && !q.ph && !q.cov) { q.ph = 1; q.oT = 0; q.pT = t; } if (!G.cov) { G.witT = t + 5; continue; } }          // gathered for a raid and already under fire: go now
        const c = low.length ? low.reduce((a, u) => (D(u, l) < D(a, l) ? u : a)) : null, open = !city || c && ((c.x > X) === (l.x > X) || this.ways.some(w => w.broke)), reach = c && open; let go = null;
        if (reach && !bow) {
          const g = this.might(U.filter(u => u.on && u.side !== s && !u.ride && (!u.lay && D(u, c) < 5.5 || u.lay && u.R.far && D(u, c) < 8))), need = g * [1.25, 1.0, 0.88][lv]; let p = this.might(A); go = [[G, A]];
          const N = this.gens.filter(q => q !== G && q.side === s && !q.eng && this.minded(q) && !(q.reserve > 100) && q.mode !== 'home' && q.mode !== 'raid' && t >= (q.witT || 0)).map(q => [q, ground(q).filter(u => !job(u))]).filter(([q, L]) => L.length && !L[L.length - 1].R.far && L.filter(u => u.tgt >= 0).length < L.length * 0.3 && D(L[0], l) < 11 && (!city || (L[0].x > X) === (l.x > X))).sort((a, b) => (b[1][b[1].length - 1].mount || 0) - (a[1][a[1].length - 1].mount || 0) || D(a[1][0], c) - D(b[1][0], c));
          for (const q of N) { if (p >= need * 1.25) break; p += this.might(q[1]); go.push(q); } if (p < need && !(G.shyN > 1 && t < G.shyT + 30 && p > need * 0.62)) go = null; }
        if (go) { for (const [q, L] of go) { const e = low.reduce((a, u) => (D(u, L[0]) < D(a, L[0]) ? u : a)); this.order(L.map(u => u.i), { t: 'amove', x: e.x, z: e.z, face: atan2(e.x - L[0].x, e.z - L[0].z) }); q.wait = t + 3.2; q.witT = t + 3.5; q.hit = []; if (hold && L[0].x < X && q.mode !== 'raid') { q.mode = 'sally'; q.sT = q.sT || t; q.at = -1; } if (q.oT !== undefined) q.oT = t + 4; if (!city) q.job = { k: 'hit', id: F.i, x: e.x, z: e.z }; } this.ev.push({ k: 'wits', a: 'charge', g: G.i }); continue; }
        const w0 = this.ways[0], shut = hold && (w0.broke || this.eng.some(e => e.side !== s && e.k === 'ram' && e.x > X - 3.4 && abs(e.z - w0.z) < 1.2));
        // a few who were shut out, or fell from the wall, while the rest of the group is inside: the gate opens for them if nobody is there to slip in
        if (hold && l.x < X - 0.3 && (stray || G.mode === 'in') && !shut && G.mode !== 'home' && G.mode !== 'raid') { if (this.might(U.filter(u => u.on && u.side !== s && !u.lay && hypot(u.x - w0.x + 1.5, u.z - w0.z) < 3.6)) < 2.5) { this.order(A.map(u => u.i), { t: 'move', x: 4.6, z: w0.z, face: -PI / 2 }); this.pass = 1; this.passT = t + 5; this.doors(1); G.witT = t + 5; this.ev.push({ k: 'wits', a: 'home', g: G.i }); continue; } }
        // home, if there is a gate to go through
        if (hold && l.x < X - 0.3 && G.mode !== 'home' && (G.mode !== 'raid' || G.cov) && !stray && !shut) { G.mode = 'home'; G.sT = 0; G.hT = 0; G.witT = t + 8; this.ev.push({ k: 'retreat', g: G.i }, { k: 'wits', a: 'home', g: G.i }); continue; }
        if (bow && low.length && this.might(low) < this.might(A) * 1.5 && A.some(u => u.tgt >= 0)) continue; const p = this.cover(s, l); G.witT = t + 3; if (!p) continue; G.shyN = t < (G.shyT || -99) + 30 ? (G.shyN || 0) + 1 : 1; G.shyT = t; G.shy = t + 16; if (!stray) { G.wait = t + 5; G.post = [p[0], p[1]]; } if (!city) G.job = null; this.order(A.filter(u => !job(u)).map(u => u.i), { t: 'move', x: p[0], z: p[1], face: atan2(Q[0].x - p[0], Q[0].z - p[1]) }); this.ev.push({ k: 'wits', a: 'cover', g: G.i });
      }
    },
    // nobody looks on while a friend fights beside him: whoever stands idle within reach of the fight goes in, as long as there is room at the enemy
    // (in the open field the player's men do so too, unless he told them to hold: he has five groups to look after, and nobody understands why his spearmen watch their friends die)
    help(s) {
      const own = !!this.F && s !== this.aiSide && !G0.NOHELP;
      const U = this.units, W = this.W, X = W.wallX, city = !!W.goal, hold = city && W.goal.own === s, can = u => u.on && !u.lay && !u.cl && !u.ride && !u.duel && !(u.down > 0), F = U.filter(u => can(u) && u.side === s && u.at > 0 && u.tgt >= 0 && !u.R.far && can(U[u.tgt]) && hypot(U[u.tgt].x - u.x, U[u.tgt].z - u.z) < 1.8).map(u => U[u.tgt]); if (!F.length && !own) return;
      for (const G of this.gens) {
        if (G.side !== s || G.eng || G.up || !(own || this.minded(G)) || G.mode === 'home' || G.mode === 'raid' || this.t < (G.hlT || 0)) continue; const men = this.alive(G), L = men.map(i => U[i]).filter(u => can(u) && (!u.R.far || own) && u.tgt < 0 && !u.esc && !u.lull && u.v < 0.3 && (u.ord.t === 'idle' || u.ord.t === 'hold' && !own) && !(G.fled !== undefined && u.gen)); if (!L.length) continue; const l = L[0]; let b = null, bd = G.reserve > 100 ? 3.4 : 5.6;
        for (const e of F) { if (e.foes >= (e.mount ? 5 : e.gen ? 6 : 3) || city && (e.x > X) !== (l.x > X)) continue; const d = hypot(e.x - l.x, e.z - l.z); if (d < bd && (G.reserve <= 100 || !G.reserve || hypot(e.x - W.goal.x, e.z - W.goal.z) < 4.5)) { bd = d; b = e; } } 
        // sent to fight, arrived, nobody there: on to the next enemy in sight. Never given an order at all: some seconds after the fight has begun he goes too
        const none = !G.said && F.length > 2; if (!b && own && (none || G.said === 'amove' || G.said === 'attack') && L.length >= men.length * 0.6) { if (!G.rest) G.rest = this.t; bd = RT.big ? 16 : 10; if (this.t > G.rest + (none ? 6 : 1.5)) for (const e of U) { if (!e.on || e.side === s || e.hid) continue; const d = hypot(e.x - l.x, e.z - l.z); if (d < bd) { bd = d; b = e; } } } else if (own) G.rest = 0; if (!b) continue; G.rest = 0;
        if (hold && l.x < X && this.might(U.filter(u => can(u) && u.side !== s && hypot(u.x - b.x, u.z - b.z) < 5)) > this.might(U.filter(u => can(u) && u.side === s && hypot(u.x - b.x, u.z - b.z) < 6)) * 1.6) continue; G.hlT = this.t + 2; this.order(L.map(u => u.i), { t: 'amove', x: b.x, z: b.z, face: atan2(b.x - l.x, b.z - l.z) }); G.wait = max(G.wait || 0, this.t + 1.5); G.at = -1; }
    },
    // out of the fire. How long it takes them to notice: by the opponent's strength, every man a little different
    heat() {
      if (!this.zones || !this.zones.length) return; for (const q of this.zones) { if (!(q.d > 0) || q.T - q.t < 0.7) continue; const o = this.units[q.u].side; for (const u of this.units) {
        if (!u.on || u.side === o || u.esc || u.lay || u.cl || u.ride || u.duel || u.down > 0 || u.ord.t === 'crew' || hypot(u.x - q.x, u.z - q.z) > q.r + 0.1) continue; const led = this.minded(this.gens[u.g]), t = u.tgt >= 0 ? this.units[u.tgt] : null, fight = t && (u.at > 0 || hypot(t.x - u.x, t.z - u.z) < 1.5); if (fight || !led && (u.ord.t !== 'idle' || t)) continue; const lv = led ? this.sharp(u.side) : 1; if (q.t < [1.5, 1.0, 0.7][lv] + (u.i * 7 % 10) * 0.07) continue;
        let b = null, bs = 1e9; const a0 = atan2(u.x - q.x, u.z - q.z); for (let k = 0; k < 8; k++) { const a = a0 + (k & 1 ? -1 : 1) * ((k + 1) >> 1) * PI / 4, x = q.x + sin(a) * (q.r + 0.75), z = q.z + cos(a) * (q.r + 0.75); if (this.wall(x, z, 0) || !this.clear(u.x, u.z, x, z, 1, 0)) continue; const v = hypot(x - u.x, z - u.z) + (this.zones.some(w => w !== q && w.d > 0 && this.units[w.u].side === o && hypot(w.x - x, w.z - z) < w.r) ? 5 : 0); if (v < bs) { bs = v; b = [x, z]; } } if (b) u.esc = [b[0], b[1], t ? 0 : this.t + q.T - q.t, q, this.t + 2.5]; } }
    }
  };
  // what a plain click on the ground means: towards the enemy "go there and fight", away from him "get out". (To walk into the enemy without striking back was never meant by anybody: with it a newcomer won 16 battles of 100, with the attack-move 75)
  M.meant = function (ids, o) {
    if (o.t !== 'move' || o.x === undefined || !ids.length) return o; let x = 0, z = 0; for (const i of ids) { x += this.units[i].x / ids.length; z += this.units[i].z / ids.length; } const s = this.units[ids[0]].side, at = { x: o.x, z: o.z, wall: 0 }; let g = 99, n = 99;
    for (const u of this.units) if (u.on && u.side !== s && !u.hid && !u.lay && !this.across(u, at)) { g = min(g, hypot(u.x - o.x, u.z - o.z)); n = min(n, hypot(u.x - x, u.z - z)); } return g < 5.5 && g < n + 1 ? Object.assign({}, o, { t: 'amove' }) : o; };
  for (const k in M) P[k] = M[k];
  // ---- on the way out he does nothing else; outside he waits until the flames are gone, if his way leads through them
  const act = P.act; P.act = function (u) {
    const e = u.esc; if (e) { const q = e[3], d = hypot(e[0] - u.x, e[1] - u.z); if (u.down > 0 || u.stun > 0 || u.duel || u.cl || u.ride || this.t > e[4] + 3 || q.t >= q.T - 0.15) u.esc = null; else if (d > 0.22 && this.t < e[4]) { u.tgt = -1; u.at = 0; u.atk = 0; u.sw = 0; this.move(u, (e[0] - u.x) / d, (e[1] - u.z) / d, u.run, undefined); return; } else { u.esc = null; if (u.ord.t === 'idle') { u.px0 = u.x; u.pz0 = u.z; } else if (u.gx !== undefined) { const gx = u.gx - u.x, gz = u.gz - u.z, l = hypot(gx, gz) || 1, k = max(0, min(l, ((q.x - u.x) * gx + (q.z - u.z) * gz) / l)); if (hypot(u.x + gx / l * k - q.x, u.z + gz / l * k - q.z) < q.r) u.lull = q; } } }
    else if (u.lull) { const q = u.lull; if (q.t >= q.T - 0.15 || u.tgt >= 0 || u.duel || u.down > 0 || u.stun > 0 || u.cl) u.lull = null; else { u.think -= RT.STEP; if (u.think <= 0) { u.think = 0.3; this.think1(u); } this.move(u, 0, 0, 0, atan2(q.x - u.x, q.z - u.z)); return; } }
    act.call(this, u);
  };
  const order = P.order; P.order = function (ids, o) { for (const i of ids) { const u = this.units[i]; if (u && u.lull) u.lull = null; if (u && o.t !== 'ult') { const G = this.gens[u.g]; G.said = o.t; G.rest = 0; } } return order.call(this, ids, o); };
  const step = P.step; P.step = function () { const e = step.call(this); if (!this.over) { if (this.n % 15 === 9) for (const s of [0, 1]) if (s === this.aiSide || this.gens.some(G => G.auto && G.side === s) || this.scheme > 0 && this.W.goal && s !== this.W.goal.own) { this.wits(s); if (this.n % 30 === 9) this.help(s); } if (this.F && this.n % 30 === 24 && this.aiSide < 2) this.help(1 - this.aiSide); if (this.n % 6 === 2) this.heat(); } return e; };
})();
