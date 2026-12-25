'use strict';
/* ==========================================================================
   Battle, third version - the fighting: blows in a row, parries, side-steps, throws; generals man to man; horsemen who ride through and come round again;
   the battering ram; stones and burning oil from the wall; and the plans of the enemy. Adds to RT.Sim (sim.js). No pictures in here.
   A blow is decided when it starts (u.fate), so that the other one lifts his weapon in time.
   ========================================================================== */
(function () {
  const RT = (typeof window !== 'undefined' ? window : globalThis).RT, { sin, cos, abs, min, max, atan2, sqrt, floor, PI, exp } = Math, hypot = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c), P = RT.Sim.prototype, DT = RT.STEP, wrap = RT.wrap, cl = (v, a, b) => (v < a ? a : v > b ? b : v);
  const WAR = RT.WAR = { lubu: 100, zhangfei: 98, guanyu: 97, machao: 97, zhaoyun: 96, dianwei: 95, huangzhong: 93, zhangliao: 92, xiahoudun: 90, liubei: 76, caocao: 74, simayi: 60, zhugeliang: 40 };
  // how often a blow from the front is caught with the weapon
  const PAR = { spear: 0.16, glaive: 0.20, sword: 0.20, dual: 0.24, bow: 0, fan: 0 }, GCD = 0.95;
  // places of the ram's crew: along it, beside it. And the swing of its log in metres, p = seconds in a swing
  const SLOT = [0, 1, 2, 3].map(k => [[0.46, -0.52][k >> 1], k & 1 ? -0.47 : 0.47]); RT.SLOTS = { ram: SLOT }; RT.RAM = { T: 2.4, hit: 1.55, dmg: 2150 }; RT.ramLog = p => { if (p < 1.25) { const u = p / 1.25; return -0.90 * u * u * (3 - 2 * u); } if (p < 1.55) { const u = (p - 1.25) / 0.30; return -0.90 + 1.55 * u * u; } const u = (p - 1.55) / 0.85; return 0.65 * (1 - u) * (1 - u) * cos(u * 5); };
  const M = {
    war(u) { return u.gen ? WAR[this.gens[u.g].id] || 70 : 40; },

    // what somebody hews at: a gate or a weak wall, from 100 on an engine
    thing(k) { return k >= 100 ? this.eng[k - 100] : k >= 0 ? this.ways[k] : null; },

    // ================================================================ one fighter ==
    // a rider turns in the saddle instead of turning the horse. Returns how far he is still off the mark
    twist(u, want) { const e = wrap(want - u.yaw); if (!u.mount) return abs(e); const g = cl(e, -1.75, 1.75); u.tw = (u.tw || 0) + cl(g - (u.tw || 0), -7 * DT, 7 * DT); return abs(e - u.tw); },
    // a horse comes at him: a man with a spear or a shield stands still, turns to it and sets his weapon, whatever he was about to do
    brace(u) {
      if (u.cl || u.ride || u.lay || u.duel || u.at > 0 || u.stun > 0 || u.ord.t === 'crew' || u.ord.t === 'board') return false; if ((u.i + this.n) % 4 === 0) { let b = null, bd = 9; this.around(u.x, u.z, 3.4, q => { if (!q.mount || q.side === u.side || q.v < 1.5 || q.duel) return; const x = u.x - q.x, z = u.z - q.z, d = hypot(x, z), l = abs(x * cos(q.yaw) - z * sin(q.yaw)); if (d < 3.4 && x * sin(q.yaw) + z * cos(q.yaw) > 0.3 && l < 0.75 && d < bd) { bd = d; b = q; } }); if (b) { u.set = this.t + 0.40; u.hz = b.i; } }
      if (!(u.set > this.t)) return false; const q = this.units[u.hz]; if (!q.on || hypot(q.x - u.x, q.z - u.z) < u.r + q.r + u.R.reach + 0.2 && q.v < 1.2) { u.set = 0; u.tgt = q.on ? q.i : -1; return false; } this.move(u, 0, 0, 0, atan2(q.x - u.x, q.z - u.z)); return true;
    },
    // who is good against whom: spear beats horse, horse beats bow, bow beats spear, shield holds off bow and spear
    sort(u) { return u.mount ? 'horse' : u.R.far ? 'bow' : u.R.block ? 'shield' : 'spear'; },
    edge(u, t) { const k = (RT.BAL.vs[this.sort(u)] || {})[this.sort(t)] || 1; return u.gen || t.gen ? 1 + (k - 1) * 0.5 : k; },
    fight(u, t) {
      const dx = t.x - u.x, dz = t.z - u.z, d = hypot(dx, dz) || 0.001, want = atan2(dx, dz), R = u.R, body = u.r + t.r;
      const same = this.same(u, t); if (R.far && (d > body + 0.45 || !same)) { if (this.across(u, t)) { if (u.ord.t === 'attack' && !u.lay) { this.go(u, t.x, t.z, d, u.run, undefined, t.lay); if (u.lost) this.noWay(u, t); } else { u.tgt = -1; this.move(u, 0, 0, 0, u.face); } return; }
        const far = R.far * (u.wall ? 1.3 : 1); if (d > far) { if (u.lay && u.ord.t !== 'attack' || u.ord.t === 'hold') { u.tgt = -1; this.move(u, 0, 0, 0, u.face); return; } this.go(u, t.x, t.z, d, u.run, undefined, t.lay); if (u.lost) this.noWay(u, t); return; }
        const e = this.twist(u, want); this.move(u, 0, 0, 0, u.mount && abs(wrap(want - u.yaw)) < 1.2 ? u.yaw : want); if (e < 0.25 && u.cd <= 0 && u.v < 0.3) { if (!R.shot || u.role === 'fan' || this.arc(u, t, d).ok) this.start(u, t); else { (u.nos = u.nos || {})[t.i] = this.t + 2.5; if (u.ord.t === 'attack') { this.go(u, t.x, t.z, d, u.run, undefined, t.lay); u.cd = 0.25; } else u.tgt = -1; } } return;
      }
      if (!same || t.cl && d > body + R.reach) { if (u.mount || u.ord.t === 'hold' || t.cl && u.ord.t !== 'attack') { this.noWay(u, t); return; } this.go(u, t.x, t.z, max(d, 1.5), u.run, undefined, t.lay); if (u.lost) this.noWay(u, t); return; } if (u.duel) { this.duel(u, t, u.duel, d, dx, dz, want); return; }
      if (u.gen && t.gen && !t.duel && !R.far && !t.R.far && d < 2.5 && t.ord.t !== 'move') { this.meet(u, t); return; }
      if (u.mount && this.ride(u, t, d, dx, dz, want)) return;
      const reach = body + R.reach + (u.mount ? 0.11 : 0) + (t.mount ? 0.11 : 0), e = this.twist(u, want);
      if (d > reach * 0.96) {
        if (u.ord.t === 'hold' && d > reach + 0.6 || u.wait > 0) { this.move(u, 0, 0, 0, want); return; }
        const run = d > reach + 0.7, q = this.ringPlace(u, t, d, dx, dz, reach); this.go(u, q[0], q[1], max(d - reach * 0.86, 0.10), run ? u.run : u.B.walk * 1.7, d < reach + 0.5 ? want : undefined); if (u.lost) { this.noWay(u, t); return; }
        // no room beside him: stand ready behind the others instead of running about
        this.gain(u, u.dir ? d : u.fd, t.i); if (u.bt > 0.8) { u.wait = 0.8 + this.rnd() * 0.8; u.bt = 0; u.bd = 1e9; if (u.ord.t !== 'attack') { u.tgt = -1; u.think = u.wait * 0.6; u.face = want; if (u.ord.t === 'idle') { u.px0 = u.x; u.pz0 = u.z; } } } return;
      }
      if (e < 0.32 && u.cd <= 0) { u.cmb = u.gen ? 2 : this.rnd() < 0.28 ? 1 : 0; this.start(u, t); return; }
      if (u.mount) { this.move(u, 0, 0, 0, abs(wrap(want - u.yaw)) > 1.5 ? want : u.yaw); return; }
      // between two blows: keep the distance, sway round the enemy
      const s = sin(this.t * (0.7 + u.seed * 0.6) + u.seed * 40), side = abs(s) > 0.45 ? (s > 0 ? 1 : -1) * 0.30 : 0, back = d < reach * 0.66 ? -0.45 : d > reach * 0.88 ? 0.25 : 0, nx = dx / d, nz = dz / d, vx = nx * back + nz * side, vz = nz * back - nx * side, l = hypot(vx, vz); if (l > 0.05) this.move(u, vx / l, vz / l, l, want); else this.move(u, 0, 0, 0, want);
    },
    ringPlace(u, t, d, dx, dz, reach) { let a = atan2(-dx, -dz); if (d < reach + 1.4 && t.foes > 1) { let sx = 0; this.around(t.x, t.z, 1.3, q => { if (q !== u && q.side === u.side && q.tgt === t.i) { const e = wrap(a - atan2(q.x - t.x, q.z - t.z)); if (abs(e) < 0.85) sx += (e >= 0 ? 1 : -1) * (0.85 - abs(e)); } }, u.lay); a += cl(sx, -0.9, 0.9); } return [t.x + sin(a) * reach * 0.86, t.z + cos(a) * reach * 0.86]; },
    // nobody can walk to him: open a way first if he sits behind the wall, else stand and face him
    noWay(u, t) {
      u.lost = 0; u.tgt = -1; if (u.ord.t !== 'attack') { u.face = atan2(t.x - u.x, t.z - u.z); u.think = 0.8; this.move(u, 0, 0, 0, u.face); return; } if (t.lay && !u.mount && !u.lay) { this.scale([u.i], { z: t.z, more: 1 }); return; }
      const inside = x => x > this.W.wallX; if (!t.wall && inside(t.x) !== inside(u.x) && !u.lay && !this.ways.some(w => w.open)) { let b = 0; this.ways.forEach((w, i) => { const v = q => hypot(q.x - u.x, q.z - u.z) + (q.hp / q.hp0) * 6 + (q.k === 'gate' ? 0 : 3); if (v(w) < v(this.ways[b])) b = i; }); u.ord = { t: 'break', way: b, then: t.i }; u.wk = undefined; u.f = null; this.manRam(b, u.side, [u.i], 1); return; }
      u.ord = { t: 'idle' }; u.px0 = u.x; u.pz0 = u.z; u.face = atan2(t.x - u.x, t.z - u.z); this.move(u, 0, 0, 0, u.face);
    },

    // ---- a blow
    start(u, t, fin) {
      const C = RT.CLIPS || {}, pre = (u.mount ? 'r' : '') + u.role, L = C[pre + '.hits'], near = u.R.far && hypot(t.x - u.x, t.z - u.z) < u.r + t.r + 0.45 && this.same(u, t); let c; if (near) c = !u.mount && u.role === 'bow' ? C['bow.stab'] : L && L[0]; else if (fin && C[pre + '.f']) c = C[pre + '.f']; else if (L) { let i = floor(this.rnd() * L.length); if (L.length > 1 && L[i] === u.last) i = (i + 1) % L.length; c = L[i]; }
      u.atk = u.last = c || { T: 0.9, hit: 0.4 }; u.at = 1e-6; u.aim = t.i; u.fin = fin ? 1 : 0; u.pitch = 0; u.sw = 0; u.brk = -1; if (u.atk.shoot) { const y = u.yaw; u.yaw = wrap(y + (u.tw || 0)); const q = this.arc(u, t, hypot(t.x - u.x, t.z - u.z)); u.yaw = y; u.pitch = atan2(q.v[1], hypot(q.v[0], q.v[2])); }
      u.fast = u.gen ? 1.10 : 0.94 + this.rnd() * 0.12; u.fate = u.atk.shoot || u.atk.cast ? 'hit' : this.fate(u, t);
    },
    fate(u, t) {
      if (t === u || t.down > 0 || t.stun > 0 || t.cl || t.sw || t.chg || cos(wrap(atan2(u.x - t.x, u.z - t.z) - t.yaw - (t.tw || 0))) < 0.2) return 'hit';
      let p = t.gen ? (u.gen ? cl(0.52 + (this.war(t) - this.war(u)) * 0.012, 0.25, 0.75) : 0.60) : t.R.block || PAR[t.role] || 0; if (u.gen && !t.gen) p *= 0.4; const r = this.rnd(); if (r < p) return !t.gen && t.R.block ? 'block' : 'parry'; return r < p + (t.mount ? 0 : t.gen ? 0.12 : 0.08) ? 'dodge' : 'hit';
    },
    // the other one sees it coming
    ready(u, t) { if (t.down > 0 || t.stun > 0 || t.at > 0 && (!t.gen || t.at > (t.atk ? t.atk.hit : 0) * 0.55)) { if (t.at > 0 && t.gen && u.gen) u.fate = 'clash'; else u.fate = 'hit'; return; } if (t.at > 0) { t.at = 0; t.atk = 0; t.sw = 0; t.cd = 0.25; } t.prep = 0.42; t.pk = u.fate === 'dodge' ? 2 : 1; if (u.fate === 'dodge') { const a = atan2(t.x - u.x, t.z - u.z) + (this.rnd() < 0.5 ? 0.9 : -0.9); t.kx = (t.kx || 0) + sin(a) * 1.9; t.kz = (t.kz || 0) + cos(a) * 1.9; } },
    blow(u) {
      const c = u.atk, t = u.aim >= 0 ? this.units[u.aim] : null, w = this.thing(u.brk), dx = (w ? w.x : t ? t.x : u.x) - u.x, dz = (w ? w.z : t ? t.z : u.z) - u.z, d = hypot(dx, dz) || 0.001, want = w && u.brk < 100 ? PI / 2 * (dx > 0 ? 1 : -1) : atan2(dx, dz);
      if (u.at < c.hit && !c.toss) { const lunge = !c.shoot && !c.toss && !u.mount && t && d > (u.r + t.r + u.R.reach) * 0.72 && u.at > c.hit * 0.55 ? (u.fin ? 1.3 : 0.9) : 0; this.twist(u, want); this.move(u, dx / d, dz / d, lunge, u.mount && abs(wrap(want - u.yaw)) < 1.6 ? u.yaw : want); } else this.move(u, 0, 0, 0, u.at < c.hit ? want : u.yaw); this.swing(u);
    },
    swing(u) {
      const c = u.atk, t = u.aim >= 0 ? this.units[u.aim] : null, w = this.thing(u.brk), a0 = u.at; if (!c) { u.at = 0; u.sw = 0; return; } u.at += DT * u.fast; const dx = (w ? w.x : t ? t.x : u.x) - u.x, dz = (w ? w.z : t ? t.z : u.z) - u.z, d = hypot(dx, dz) || 0.001, aim = u.yaw + (u.tw || 0);
      if (t && u.fate !== 'hit' && a0 < c.hit - 0.20 && u.at >= c.hit - 0.20) this.ready(u, t);
      const ex = (u.mount ? 0.11 : 0) + (u.sw ? 0.35 : 0) + (u.fin ? 0.15 : 0);
      for (const [h, n] of [[c.hit, 1], [c.hit2, 2]]) if (h && a0 < h && u.at >= h) {
        if (c.toss) { if (u.toss) { this.drops.push(u.toss); this.ev.push({ k: 'toss', x: u.x, z: u.z }); u.toss = null; } continue; }
        if (w && u.brk >= 100) { const x = u.dmg * (u.gen ? 1.4 : 1) * (w.k === 'treb' ? 0.40 : 0.55) * (u.side === this.aiSide ? this.hard : 1), G = this.gens[u.g]; w.hp -= x; G.raz = (G.raz || 0) + x; w.fl = 0.5; if (w.k === 'treb' && !w.burn && w.hp < RT.TREB.hp * 0.62) { w.burn = 1; this.ev.push({ k: 'alight', x: w.x, z: w.z, e: w.i }); } this.ev.push({ k: 'chop', x: u.x + sin(u.yaw) * 0.5, z: u.z + cos(u.yaw) * 0.5, y: 0.5, u: u.i }); continue; }
        if (w) { const x = u.dmg * (u.gen ? 1.4 : 1) * 0.55 * (dx < 0 ? 5 : 1), G = this.gens[u.g]; w.hp -= x; G.raz = (G.raz || 0) + x; this.ev.push({ k: 'chop', x: u.x + (dx > 0 ? 0.5 : -0.5), z: u.z, y: 0.4, u: u.i, w: u.brk }); if (w.hp <= 0 && !w.broke) this.break(u.brk); continue; }
        if ((c.shoot || c.cast) && (d > u.r + t.r + 0.45 || !this.same(u, t))) { const y = u.yaw; u.yaw = wrap(aim); this.shoot(u, t, d, c.cast); u.yaw = y; continue; }
        const reach = u.R.reach + 0.24 + ex, hits = []; if (t && t.on && this.same(u, t) && d < reach + u.r + t.r + (t.mount ? 0.11 : 0)) hits.push(t); const most = u.gen ? (u.fin ? 5 : 3) : c.arc ? 2 : 1, wide = c.arc === 2 ? PI : c.arc || u.fin ? 1.25 : 0.6;
        if (most > 1) this.around(u.x, u.z, reach + 0.8, q => { if (q === t || q.side === u.side || hits.length >= most || q.duel && q.duel !== u.duel || u.duel && q.gen) return; const x = q.x - u.x, z = q.z - u.z; if (hypot(x, z) < reach + u.r + q.r + (q.mount ? 0.11 : 0) && abs(wrap(atan2(x, z) - aim)) < wide) hits.push(q); }, u.wall > 1.06);
        if (!hits.length) { this.ev.push({ k: 'miss', x: u.x, z: u.z, u: u.i }); continue; }
        for (const q of hits) {
          const f = q === t ? u.fate : 'hit'; if (f === 'parry' || f === 'clash') { this.caught(u, q, f); continue; } if (f === 'dodge') { this.ev.push({ k: 'miss', x: q.x, z: q.z, u: u.i }); continue; }
          this.hurt(u, q, u.dmg * (q === t ? 1 : 0.6) * (u.fin ? 1.5 : 1) * (u.sw ? 1.25 : 1) * (u.duel && q === t ? 2.0 : 1), u.role === 'spear' && !c.arc ? 'stab' : 'cut', u.fin ? 2.2 : u.gen ? 1.5 : 0.7, f === 'block' ? 1 : 0);
          if (!q.on) continue; if (u.fin && !q.gen && f !== 'block') this.fling(q, u, 1.7); else if (u.fin && q.gen && f === 'hit') { if (!q.mount && this.rnd() < 0.5) this.fell(q, u); else { q.stun = 0.55; q.at = 0; q.atk = 0; q.sw = 0; } u.fz = 0.07; q.fz = 0.09; } else if (u.gen && q === t) u.fz = 0.035;
        }
      }
      // the next blow grows out of the last one
      if (u.cmb > 0 && !w && !c.shoot && !c.cast && !c.toss && t && t.on && t.down <= 0 && this.same(u, t) && u.at > max(c.hit, c.hit2 || 0) + (u.gen ? 0.17 : 0.22) && d < u.r + t.r + u.R.reach + 0.45 + ex) { const n = --u.cmb, sw = u.sw; this.start(u, t, u.gen && !n); u.sw = sw; u.at = 0.05; return; }
      if (u.at >= c.T) { const D = u.duel; u.at = 0; u.atk = 0; u.brk = -1; u.sw = 0; u.fin = 0; u.cd = (u.R.cd * (u.gen ? GCD : 1)) * (0.7 + this.rnd() * 0.6); u.think = min(u.think, 0.05); if (D) { u.cd = 0.1; if (D.turn === u.i && D.mode === 'ring' && this.rnd() < 0.85) D.turn = D.a === u.i ? D.b : D.a; D.gap = 0.10 + this.rnd() * 0.45; D.idle = 0; } }
    },
    // steel on steel
    caught(u, q, f) { const a = atan2(q.x - u.x, q.z - u.z), k = f === 'clash' ? 1.5 : u.gen ? 0.9 : 0.5, y = (u.mount || q.mount ? 0.86 : 0.52); q.kx = (q.kx || 0) + sin(a) * k / (q.mount ? 2.2 : 1); q.kz = (q.kz || 0) + cos(a) * k / (q.mount ? 2.2 : 1); u.kx = (u.kx || 0) - sin(a) * k * 0.6 / (u.mount ? 2.2 : 1); u.kz = (u.kz || 0) - cos(a) * k * 0.6 / (u.mount ? 2.2 : 1); q.jolt = [0.10, 0.10 * (this.rnd() < 0.5 ? 1 : -1), 0, 1]; if (f === 'clash') { u.jolt = [0.35, 0, 0, 0]; q.jolt = [0.35, 0, 0, 0]; for (const z of [u, q]) { z.at = 0; z.atk = 0; z.sw = 0; z.cmb = 0; z.stun = 0.35; } } if (u.gen && q.gen) { u.fz = 0.05; q.fz = 0.05; } this.ev.push({ k: 'parry', x: (u.x + q.x) / 2, z: (u.z + q.z) / 2, y, u: u.i, t: q.i, big: u.gen && q.gen ? 1 : 0 }); },
    hurt(u, t, dmg, k, kick, block) {
      if (!t.on) return; const a = k === 'fire' ? 0 : atan2(t.x - u.x, t.z - u.z), far = k === 'arrow' || k === 'stone' || k === 'fire' || k === 'fall' || k === 'boulder', back = !far && cos(t.yaw + (t.tw || 0) - a) > 0.3; dmg *= (k === 'arrow' ? 0.55 : k === 'charge' || k === 'brace' ? 0.85 : far ? 1 : 0.62) * (0.82 + this.rnd() * 0.36) * (u.side === this.aiSide ? this.hard : 1) * (this.W.goal && u.side === this.W.goal.own && t.x > this.W.wallX - 0.5 && k !== 'stone' && k !== 'fire' ? RT.BAL.home : 1) * (u.shk > this.t ? 0.72 : 1) * (u.R && t.R && (!far || k === 'arrow') ? this.edge(u, t) : 1); if (back) dmg *= 1.35; else if (t.ord.t === 'hold' && t.v < 0.5 && !t.lay && !t.ride && k !== 'stone' && k !== 'fire' && k !== 'boulder' && k !== 'fall') dmg *= RT.BAL.firm; if (t.down > 0 && !far) dmg *= 1.3; if (far && t.ord.t === 'crew' && t.inp) dmg *= this.eng[t.ord.e].k === 'ram' ? 0.25 : 0.5; if (far && t.ride) dmg *= t.ride && t.ride.a < 0.5 ? RT.BAL.tower : 0.50; // the roof of the ram, the breastwork of the tower (best while its bridge is up)
      const bl = block || k === 'arrow' && t.R.block && t.down <= 0 && this.rnd() < t.R.block + 0.25; if (bl) dmg *= 0.22; if (t.lay && !t.cl && !t.ride && k === 'arrow' && !(this.units[u.i] || u).lay && !this.bare(t.z)) dmg *= this.level() > 1 && t.side === this.aiSide ? 0.55 : RT.BAL.cover; if (t.lim !== undefined && dmg > t.lim) dmg = t.lim; t.hp -= dmg; const f = min(1.6, dmg / 105) * (t.gen ? 0.4 : 1) * (bl ? 0.5 : 1), h = kick * 0.42 * (t.gen ? 0.35 : 1) / (t.mount ? 2.2 : 1);
      if (!t.cl && kick) { t.kx = (t.kx || 0) + sin(a) * h; t.kz = (t.kz || 0) + cos(a) * h; } const rel = wrap(a - t.yaw - (t.tw || 0)); if (k !== 'fire') { t.jolt = [cos(rel) * 0.55 * f, sin(rel) * 0.6 * f, -sin(rel) * 0.35 * f, bl ? 1 : 0]; t.flash = bl ? 0.25 : 0.6; }
      if (!t.gen && !bl && dmg > 120 && t.at < (t.atk ? t.atk.hit : 0)) { t.at = 0; t.atk = 0; t.sw = 0; t.stun = 0.30; } if (k !== 'fire') this.ev.push({ k: bl ? 'block' : k, x: t.x - sin(a) * t.r * 0.8, z: t.z - cos(a) * t.r * 0.8, y: (t.wall || 0) + (t.mount ? 0.76 : 0.48), a, d: dmg, u: u.i, t: t.i }); if (t.hp <= 0) this.die(t, u, k, kick); else if (t.cl && t.cl.l.k !== 'stair' && k !== 'fall' && !bl && this.rnd() < (k === 'stone' || k === 'boulder' ? 1 : k === 'arrow' ? 0.07 : k === 'fire' ? 0.1 : 0.4)) this.plunge(t, u);
      else if (t.tgt < 0 && t.ord.t === 'idle' && !t.R.far && !far) { t.tgt = u.i; for (const i of this.gens[t.g].list) { const q = this.units[i]; if (q.on && q.ord.t === 'idle' && q.tgt < 0 && !q.R.far && hypot(q.x - u.x, q.z - u.z) < 5) q.tgt = u.i; } }
    },
    die(t, by, k, kick) {
      t.on = 0; t.hp = 0; t.dead = 0; t.atk = 0; t.at = 0; t.sw = 0; t.v0 = t.v; if (t.duel) this.part(t.duel, by && this.units[by.i]); const a = by ? atan2(t.x - by.x, t.z - by.z) : t.yaw + PI, rel = cos(a - t.yaw); t.fall = this.rnd() < 0.25 ? 2 : rel > 0 ? 1 : 0; t.fs = this.rnd() < 0.5 ? 1 : -1; const B = by && this.units[by.i]; if (B) B.kills = (B.kills || 0) + 1; this.ev.push({ k: 'die', x: t.x, z: t.z, t: t.i, gen: t.gen, by: B ? B.i : -1 });
      if (t.ride) this.drop(t, by); else if (t.cl) this.plunge(t, by); else if (k !== 'fire' && k !== 'arrow' && k !== 'fall') { const p = k === 'charge' ? 1.5 : k === 'stone' ? 1.0 : k === 'boulder' ? 2.0 : kick > 2 ? 1.5 : kick > 1 ? 0.8 : 0.4; t.kx = sin(a) * p; t.kz = cos(a) * p; if (p > 0.7) t.vh = 0.5 + p * 0.7; } else t.kx = t.kz = 0;
      // the men of a fallen general step back and lose heart for a while
      if (t.gen) for (const i of this.gens[t.g].list) { const q = this.units[i]; if (q.on && !q.cl) { q.shk = this.t + 12; q.stun = max(q.stun, 0.3 + this.rnd() * 0.5); if (B) { const b = atan2(q.x - B.x, q.z - B.z); q.kx = (q.kx || 0) + sin(b) * 1.6; q.kz = (q.kz || 0) + cos(b) * 1.6; } } }
    },
    fell(q, by) { q.down = 1.7 + this.rnd() * 0.5; q.down0 = q.down; q.at = 0; q.atk = 0; q.sw = 0; q.cmb = 0; q.side0 = by ? (cos(atan2(q.x - by.x, q.z - by.z) - q.yaw) > 0 ? 1 : 0) : 0; q.v = 0; },
    // thrown through the air. Horses only stagger
    fling(q, by, p) { const a = atan2(q.x - by.x, q.z - by.z); if (q.mount) { q.kx = (q.kx || 0) + sin(a) * p * 0.5; q.kz = (q.kz || 0) + cos(a) * p * 0.5; q.stun = 0.5; return; } this.fell(q, by); q.kx = sin(a) * p; q.kz = cos(a) * p; q.vh = 1.2 + this.rnd() * 0.6; },
    air(u) { u.vh = (u.vh || 0) - 7.5 * DT; u.hy = (u.hy || 0) + u.vh * DT; if (u.hy <= 0) { if (u.fh) { const h = u.fh; u.fh = 0; u.hy = 0; u.vh = 0; u.kx = u.kz = 0; this.ev.push({ k: 'thud', x: u.x, z: u.z, big: 1 }); if (u.on) this.hurt({ x: u.x, z: u.z + 0.01, yaw: 0, i: u.fb === undefined ? -1 : u.fb, side: 1 - u.side, gen: 0 }, u, 215 * h, 'fall', 0); return; } if (u.vh < -0.8) this.ev.push({ k: 'thud', x: u.x, z: u.z }); u.hy = 0; u.vh = 0; } },
    tumble(u) { if (u.vh || u.hy > 0) this.air(u); this.slide(u, u.kx * DT, u.kz * DT); const k = exp(-DT * (u.hy > 0 ? 0.4 : 6)); u.kx *= k; u.kz *= k; if (abs(u.kx) + abs(u.kz) < 0.02) u.kx = u.kz = 0; },

    // ================================================================ horsemen: through, round, and again ==
    ride(u, t, d, dx, dz, want) {
      if (u.ord.t === 'hold') return false; if (u.out && this.away(u)) return true; const e = abs(wrap(want - u.yaw));
      if (!u.chg && d > 1.7 && u.v > 1.5 && e < 0.5 && u.dir !== 0) { u.chg = 1; u.hit = []; u.pass = 0; } if (u.chg) { this.charge(u, t, d); return true; }
      if (d > 2.4) { this.go(u, t.x, t.z, d + 1, u.run, undefined); if (u.lost) this.noWay(u, t); this.twist(u, u.yaw); u.mel = 0; return true; }
      u.mel = (u.mel || 0) + DT; if (u.mel > 1.8 + u.seed * 1.6 && u.at <= 0) { u.mel = 0; if (this.outlet(u)) return this.away(u); } return false;
    },
    // room to ride on into: straight ahead first, then to the sides
    outlet(u, dir, far) { const A = dir === undefined ? [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4] : [0, 0.35, -0.35, 0.7, -0.7], l = far || 3.8; for (const k of A) { const a = (dir === undefined ? u.yaw : dir) + k, x = u.x + sin(a) * l, z = u.z + cos(a) * l; if (!this.clear(u.x, u.z, x, z, 3)) continue; let n = 0; this.around(x, z, 1.2, q => { if (q.side !== u.side) n++; }); if (n < 3) { u.out = [x, z]; u.outT = 2.2; return true; } } return false; },
    away(u) { if (!u.out) return false; u.outT -= DT; const l = hypot(u.out[0] - u.x, u.out[1] - u.z); if (l < 0.8 || u.outT <= 0 || u.v < 0.4 && u.outT < 1.2) { u.out = null; if (!u.duel) { u.tgt = -1; u.think = 0; } return false; } this.twist(u, u.yaw); this.go(u, u.out[0], u.out[1], l + 1, u.run, undefined); return true; },
    charge(u, t, d) {
      const s = sin(u.yaw), c = cos(u.yaw); if (u.pass > 0 || d < 1.0) { if (!u.pass) { u.pass = 0.75; u.ox = s; u.oz = c; } u.pass -= DT; this.move(u, u.ox, u.oz, u.run, undefined); } else this.go(u, t.x, t.z, d + 1, u.run, undefined);
      // the rider strikes at whoever comes up beside him
      if (u.at <= 0 && !u.atk && !u.R.far) { let b = null, bf = 9; const C = RT.CLIPS && RT.CLIPS['r' + u.role + '.a1'], lead = u.v * (C ? C.hit : 0.4) + 0.12; this.around(u.x + s, u.z + c, 1.4, q => { if (q.side === u.side || q.down > 0 || q.duel) return; const x = q.x - u.x, z = q.z - u.z, f = x * s + z * c, l = abs(x * c - z * s); if (f > 0.35 && f < lead && l < 1.0 && f < bf) { bf = f; b = q; } }); if (b) { u.cmb = 0; this.start(u, b); u.sw = 1; } } if (u.at > 0 && u.sw && u.aim >= 0) { const q = this.units[u.aim]; this.twist(u, atan2(q.x - u.x, q.z - u.z)); } else this.twist(u, u.yaw);
      // and the horse runs people down; spears stop it, a standing shield wall takes most of the shock
      if (u.v > 1.9) this.around(u.x + s * 0.35, u.z + c * 0.35, 1.0, q => { if (q.side === u.side || q.down > 0 || q.duel || u.hit.includes(q.i)) return; const x = q.x - u.x, z = q.z - u.z, f = x * s + z * c, l = x * c - z * s; if (f < -0.1 || f > 0.75 || abs(l) > u.r + q.r + 0.10) return; u.hit.push(q.i); const front = !q.mount && q.v < 0.5 && cos(q.yaw - u.yaw) < -0.35 && !(q.stun > 0), brace = front && q.role === 'spear'; if (brace) { this.hurt(q, u, RT.BAL.brace, 'brace', 1.4); this.hurt(u, q, 90, 'charge', 1.2); u.v *= 0.35; u.chg = 0; u.pass = 0; u.cd = 0.4; } else if (front && q.R.block && q.at <= 0) { this.hurt(u, q, 130 * (u.gen ? 1.7 : 1), 'charge', 1.8, 0); u.v *= 0.42; if (this.rnd() < 0.3) u.chg = 0; } else { this.hurt(u, q, (q.mount ? 170 : 290) * (u.gen ? 1.7 : 1), 'charge', q.mount ? 1.4 : 2.6); u.v *= q.mount ? 0.62 : 0.88; if (q.on && !q.mount && !q.gen) this.fling(q, u, 1.1); } });
      if (u.chg && (u.pass < 0 || u.v < 1.2 && d < 1.4)) { const on = u.v > 1.2; u.chg = 0; u.pass = 0; u.mel = 0; u.cd = min(u.cd, 0.25); if (on) this.outlet(u, u.yaw); }
    },

    // ================================================================ general against general ==
    // a general looks for his equal; soldiers leave the two alone and make room
    rival(u) { if (!u.gen || this.t < (u.shy || 0) || u.R.far || u.cl || u.hp < u.hp0 * 0.25) return null; let b = null, bd = u.ord.t === 'hold' ? 1.6 : 3.6; for (const G of this.gens) { if (G.side === u.side) continue; const t = this.units[G.lead]; if (!t.on || t.cl || t.lay !== u.lay || t.duel || t.R.far) continue; const d = hypot(t.x - u.x, t.z - u.z); if (d < bd && this.clear(u.x, u.z, t.x, t.z, 0, u.lay)) { bd = d; b = t; } } return b; },
    meet(a, b) { const D = { a: a.i, b: b.i, mode: 'ring', turn: this.rnd() < 0.5 ? a.i : b.i, gap: 0.3, t: 0, idle: 0, next: 0.6, pass: 0, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }; for (const [u, t] of [[a, b], [b, a]]) { u.duel = D; u.tgt = t.i; u.chg = 0; u.pass = 0; u.out = null; u.at = 0; u.atk = 0; u.sw = 0; u.cmb = 0; u.wait = 0; } this.duels.push(D); this.ev.push({ k: 'duel', x: D.x, z: D.z, a: a.i, b: b.i }); },
    part(D, win) { const i = this.duels.indexOf(D); if (i < 0) return; this.duels.splice(i, 1); for (const k of [D.a, D.b]) { const u = this.units[k]; u.duel = null; u.out = null; u.js = 0; u.tgt = -1; u.think = 0; } this.ev.push({ k: 'part', x: D.x, z: D.z, a: D.a, b: D.b, win: win ? win.i : -1 }); },
    // nobody comes to blows for four seconds (a tree between them): they go their ways, and for six seconds nobody challenges them again
    referee(D) {
      const a = this.units[D.a], b = this.units[D.b], d = hypot(a.x - b.x, a.z - b.z); D.t += DT; D.gap -= DT; D.idle += DT; D.x += ((a.x + b.x) / 2 - D.x) * 0.1; D.z += ((a.z + b.z) / 2 - D.z) * 0.1; if (d > 9 || !a.on || !b.on) { this.part(D); return; } D.still = a.at > 0 || b.at > 0 || a.v > 0.3 || b.v > 0.3 || a.down > 0 || b.down > 0 || a.stun > 0 || b.stun > 0 ? 0 : (D.still || 0) + DT; if (D.still > 4) { a.shy = b.shy = this.t + 6; this.part(D); return; } if (D.idle > 2.2) { D.idle = 0; D.turn = D.turn === D.a ? D.b : D.a; }
      const R = D.mode === 'ring' ? (a.mount || b.mount ? 1.75 : 1.35) : 1.1; this.around(D.x, D.z, R + 0.3, q => { if (q.duel || q.ord.t === 'crew') return; const x = q.x - D.x, z = q.z - D.z, l = hypot(x, z) || 0.01; if (l < R) this.slide(q, x / l * DT * 1.1, z / l * DT * 1.1); }, a.lay);
      // two riders: apart, and at each other at full speed; twice, then blade to blade again
      if (a.mount && b.mount && D.mode === 'ring' && D.t > D.next && a.at <= 0 && b.at <= 0) { const w = atan2(b.x - a.x, b.z - a.z); if (this.outlet(a, w + PI, 3.0) && this.outlet(b, w, 3.0)) { D.mode = 'joust'; D.pass = 0; a.js = b.js = 1; a.outT = b.outT = 2.4; } else D.next = D.t + 4; }
      if (D.mode === 'joust') { D.jt = (D.jt || 0) + DT; if (D.pass >= 2 || D.jt > 13) { D.mode = 'ring'; D.jt = 0; D.next = D.t + 7 + this.rnd() * 4; a.js = b.js = 0; a.out = b.out = null; } }
    },
    duel(u, t, D, d, dx, dz, want) {
      if (D.mode === 'joust') { this.joust(u, t, D, d, dx, dz, want); return; } const body = u.r + t.r, dist = body + (u.mount && t.mount ? 0.44 : u.mount || t.mount ? 0.58 : 0.56), e = this.twist(u, want), reach = body + u.R.reach + (u.mount ? 0.11 : 0) + (t.mount ? 0.11 : 0) + 0.10, mine = D.turn === u.i;
      if (u.mount) { // rides round the other one with the enemy on his sword side
        const off = d - dist, h = want + PI / 2 * cl(1 - off * 1.1, 0, 1.35), sp = off > 1 ? u.run * 0.8 : 0.85, x = u.x + sin(h) * 0.9, z = u.z + cos(h) * 0.9; if (this.wall(x, z, u.lay) || this.near[this.cell(x, z, u.lay)] < 2) { if (d > reach) this.go(u, t.x, t.z, d + 1, u.run * 0.5, undefined); else this.move(u, 0, 0, 0, u.yaw); } else this.move(u, sin(h), cos(h), sp, undefined);
      } else { const side = 0.34, back = cl((d - dist) * 2.2, -0.8, d > reach + 0.8 ? 1.6 : 0.8), nx = dx / d, nz = dz / d, vx = nx * back + nz * side, vz = nz * back - nx * side, l = hypot(vx, vz); this.move(u, vx / l, vz / l, l, want); }
      if (mine && D.gap <= 0 && u.cd <= 0 && e < 0.45 && d < reach) { u.cmb = 1 + floor(this.rnd() * 2); this.start(u, t); if (u.mount) u.sw = 1; }
    },
    joust(u, t, D, d, dx, dz, want) {
      if (u.js === 1) { if (u.out) { if (this.away(u)) return; u.out = null; } if (d > 3.4 || D.jt > 2.6) u.js = 2; else { this.go(u, t.x, t.z, d + 1, u.B.walk, undefined); return; } }
      const s = sin(u.yaw), c = cos(u.yaw); if (u.js === 2) { // at him, passing on his left
        const x = t.x + sin(want + PI / 2) * 0.66, z = t.z + cos(want + PI / 2) * 0.66; this.go(u, x, z, d + 1.5, u.run, undefined); this.twist(u, want); const C = u.atk || RT.CLIPS && RT.CLIPS['r' + u.role + '.a1'] || { hit: 0.4 }; if (u.at <= 0 && !u.atk && d > 0.8 && d / max(1.5, u.v + t.v) < C.hit / 1.1 + 0.03) { u.cmb = 0; this.start(u, t, 1); u.sw = 1; } if (dx * s + dz * c < -0.3 && d > 0.7) { u.js = 3; if (!this.outlet(u, u.yaw, 3.0)) D.pass = 9; } return; }
      this.twist(u, d < 1.6 ? want : u.yaw); if (u.out && this.away(u)) return; u.out = null; if (u.js === 3) { u.js = 2; D.pass += 0.5; } this.go(u, t.x, t.z, d + 1, u.run, undefined);
    },

    // ================================================================ gate and wall: the ram, stones, burning oil ==
    addRam(o) { const e = Object.assign({ k: 'ram', i: this.eng.length, side: 0, yaw: PI / 2, v: 0, way: -1, crew: SLOT.map(() => -1), st: 'rest', sw: 0, roll: 0, n: 0 }, o); e.px = e.x; e.pz = e.z; e.pyaw = e.yaw; this.eng.push(e); return e; },
    // whoever is told to break a wall takes the ram, if there is one
    manRam(way, side, ids, more) {
      const U = this.units, w = this.ways[way]; if (w.broke) return; if (!more) { for (const i of ids) U[i].wk = undefined; w.kn = {}; } const has = e => e.crew.some(i => i >= 0); if (!more) { const q = this.eng.find(e => e.k === 'ram' && e.side === side && e.way !== way && (e.st === 'rest' || e.st === 'move') && !e.hush && has(e)); if (q && !this.eng.some(e => e.k === 'ram' && e.side === side && e.way === way && has(e))) { this.ramTo(q, way); return; } } let e = this.eng.find(e => e.k === 'ram' && e.side === side && e.way === way && e.st !== 'back') || this.eng.filter(e => e.k === 'ram' && e.side === side && e.st !== 'back' && !has(e)).sort((a, b) => hypot(a.x - w.x, a.z - w.z) - hypot(b.x - w.x, b.z - w.z))[0]; if (!e) return;
      const fit = far => ids.map(i => U[i]).filter(u => u.on && !u.mount && !u.gen && !!u.R.far === far && !u.lay && !u.cl && u.ord.t === 'break' && u.ord.way === way), foot = fit(false), can = (foot.length ? foot : fit(true)).sort((a, b) => hypot(a.x - e.x, a.z - e.z) - hypot(b.x - e.x, b.z - e.z)); if (!can.length) return; if (e.way !== way || e.st === 'rest') { e.way = way; e.st = 'go'; e.sw = 0; }
      for (let k = 0; k < e.crew.length && can.length; k++) if (e.crew[k] < 0) { const s = this.slotAt(e, k); let b = 0; can.forEach((u, i) => { if (hypot(u.x - s[0], u.z - s[1]) < hypot(can[b].x - s[0], can[b].z - s[1])) b = i; }); const u = can.splice(b, 1)[0]; e.crew[k] = u.i; u.ord = { t: 'crew', e: e.i, k, way, then: u.ord.then }; u.f = null; u.tgt = -1; u.inp = 0; } if (!more) this.callUp(e);
    },
    slotAt(e, k) { const s = sin(e.yaw), c = cos(e.yaw), q = RT.SLOTS[e.k][k]; return [e.x + s * q[0] + c * q[1], e.z + c * q[0] - s * q[1]]; },
    crew(u, e, k) { const p = this.slotAt(e, k), dx = p[0] - u.x, dz = p[1] - u.z, d = hypot(dx, dz); u.inp = d < 0.35 ? 1 : 0; if (d > 0.9) { // the ram itself is in the way: round its end, not through it
      const s = sin(e.yaw), c = cos(e.yaw), rx = u.x - e.x, rz = u.z - e.z, f = rx * s + rz * c, l = rx * c - rz * s, side = RT.SLOTS[e.k][k][1] > 0 ? 1 : -1; let q = p; if (e.k === 'ram' && l * side < 0.2 && f < 1.5) { const F = -1.45, Lt = f < -1.15 ? side * 0.6 : (l < 0 ? -1 : 1) * 0.72; q = [e.x + s * F + c * Lt, e.z + c * F - s * Lt]; if (this.wall(q[0], q[1])) q = p; } this.go(u, q[0], q[1], d + 0.6, u.run, undefined); return; } const vx = dx * 5 + sin(e.yaw) * e.v, vz = dz * 5 + cos(e.yaw) * e.v, l = hypot(vx, vz); const fy = e.k === 'treb' && e.v < 0.1 ? wrap(e.yaw + PI) : e.yaw; if (l < 0.05) this.move(u, 0, 0, 0, fy); else this.move(u, vx / l, vz / l, min(l, e.clr ? 2.4 : 1.6), fy); },
    rams() {
      // e.clr: the way behind it is open, so it rolls straight back and is parked beside the lane, with or without its men
      const U = this.units; for (const e of this.eng) {
        if (e.k !== 'ram') continue; e.px = e.x; e.pz = e.z; e.pyaw = e.yaw; let n = 0, tot = 0; e.crew.forEach((i, k) => { const u = U[i]; if (!u || !u.on || u.ord.t !== 'crew' || u.ord.e !== e.i) { e.crew[k] = -1; return; } tot++; if (u.inp && u.tgt < 0 && u.down <= 0) n++; }); e.n = n; if (!e.clr && (e.st !== 'move' || !tot)) this.clearWay(e); if (e.clr) { this.rollOff(e, tot); continue; } if (e.st === 'rest') { e.v = 0; continue; } if (e.st === 'move') { if (!tot || this.drive(e, e.to[0], e.to[1], n, 0.86, 0.85, 2)) { e.st = 'rest'; e.to = null; e.v = 0; } continue; } const w = this.ways[e.way];
        if (tot < e.crew.length && this.n % 20 === 0 && !w.broke) { const ids = U.filter(u => u.on && u.side === e.side && u.ord.t === 'break' && u.ord.way === e.way).map(u => u.i); if (ids.length) this.manRam(e.way, e.side, ids, 1); } if (!tot) { e.v *= 0.8; e.lone = (e.lone || 0) + DT; if (e.lone > 4 ) { e.st = 'rest'; e.way = -1; e.lone = 0; } continue; } e.lone = 0;
        if (w.broke) { e.st = 'rest'; e.way = -1; e.v = 0; for (const i of e.crew) if (i >= 0) this.inside(U[i], w); e.crew.fill(-1); continue; }
        const tx = w.x - 0.45 - 1.24, al = abs(e.z - w.z) < 0.14 && e.x < tx + 0.1 && e.x > tx - 2.6, X = al ? tx : tx - 1.7, d = hypot(X - e.x, w.z - e.z);
        if (e.st === 'go') { if (al && d < 0.07 && abs(wrap(PI / 2 - e.yaw)) < 0.12) { e.st = 'hit'; e.v = 0; continue; } let q = [X, w.z]; if (!this.clear(e.x, e.z, X, w.z, 2)) { const f = this.field(X, w.z, 0, 0, e); if (f && this.dist(e, f) < 1e8) q = this.aim(e, f); } const want = al && d < 0.5 ? PI / 2 : atan2(q[0] - e.x, q[1] - e.z), er = wrap(want - e.yaw); e.yaw = wrap(e.yaw + cl(er, -0.85 * DT, 0.85 * DT)); const sp = n < 2 || e.hold > this.t ? 0 : 0.86 * (0.35 + 0.65 * n / 4) * cl(1.25 - abs(er) * 1.8, 0, 1) * cl(d * 2.5 + 0.1, 0.1, 1); e.v += (sp - e.v) * 0.10; this.roll(e); }
        else { e.yaw = wrap(e.yaw + cl(wrap(PI / 2 - e.yaw), -0.3 * DT, 0.3 * DT)); if ((n < 2 || e.hush) && e.sw < 0.05) continue; const a = e.sw; e.sw += DT * (n < 2 ? 1 : 0.55 + 0.45 * n / 4); if (a < RT.RAM.hit && e.sw >= RT.RAM.hit) { const x = RT.RAM.dmg * (0.4 + 0.6 * n / 4); w.hp -= x; e.wall = (e.wall || 0) + x; this.ev.push({ k: 'ram', x: w.x - 0.5, z: w.z, y: 0.46, w: e.way }); if (w.hp <= 0 && !w.broke) this.break(e.way); } if (e.sw >= RT.RAM.T) e.sw = 0; }
      }
    },
    // is there an open way right behind it? Then out of there, to the side with more room
    clearWay(e) {
      const w = this.ways.find(w => w.open && (w.broke || !e.crew.some(i => i >= 0)) && abs(e.z - w.z) < 1.9 && e.x > w.x - 5.2 && e.x < w.x); if (!w) return; const room = s => this.eng.reduce((a, q) => (q === e || q.st === 'dead' ? a : min(a, hypot(q.x - w.x + 5, q.z - w.z - s * 3))), 9) - this.units.filter(u => u.on && abs(u.x - w.x + 4.6) < 1.8 && abs(u.z - w.z - s * 2.6) < 1.6).length * 0.15 + (s > 0 === e.z > w.z ? 0.3 : 0);
      e.clr = { x: w.x - 3.75, z: w.z, w, s: room(1) >= room(-1) ? 1 : -1, t: 8 }; e.st = 'back'; e.sw = 0; e.to = null; e.call = null; e.hush = 0;
    },
    rollOff(e, tot) {
      const c = e.clr, off = e.x < c.x, vz = c.s * (e.z - c.z); c.t -= DT; e.v += (-1.9 - e.v) * 0.09; if (off) e.yaw = wrap(e.yaw + cl(wrap(PI / 2 + c.s * 1.35 - e.yaw), -1.1 * DT, 1.1 * DT)); else e.yaw = wrap(e.yaw + cl(wrap(PI / 2 - e.yaw), -0.8 * DT, 0.8 * DT)); this.roll(e);
      if (vz > 2.8 || c.t <= 0 || off && this.wall(e.x - sin(e.yaw) * 1.1, e.z - cos(e.yaw) * 1.1)) { e.clr = null; e.st = 'rest'; e.way = -1; e.v = 0; if (c.w.broke) { for (const i of e.crew) if (i >= 0) this.inside(this.units[i], c.w); } e.crew.fill(-1); }
    },
    roll(e) { e.x += sin(e.yaw) * e.v * DT; e.z += cos(e.yaw) * e.v * DT; e.roll += e.v * DT; },
    // told to break a way: a few strike if there is no ram; everybody else stands ready left and right of the lane
    hack(u, w) {
      const wi = this.ways.indexOf(w), dir = u.x > w.x ? -1 : 1, fc = dir * PI / 2, ram = this.eng.some(e => e.k === 'ram' && e.side === u.side && e.way === wi && e.crew.some(i => i >= 0)); if (w.open) { this.move(u, 0, 0, 0, fc); return; } if (!w.fr || this.t > w.frT) { w.frT = this.t + 1; w.fr = new Set(this.units.filter(q => q.on && q.ord.t === 'break' && q.ord.way === wi && !q.R.far).sort((a, b) => hypot(a.x - w.x, a.z - w.z) + a.mount * 2 - hypot(b.x - w.x, b.z - w.z) - b.mount * 2).slice(0, 4).map(q => q.i)); }
      if (!ram && w.fr.has(u.i)) { const X = w.x - dir * (0.55 + u.r + (u.mount ? 0.3 : 0) + u.R.reach * 0.55), k = [...w.fr].indexOf(u.i), Z = w.z + (k - 1.5) * 0.36, d = hypot(X - u.x, Z - u.z); if (d < 0.45) { this.move(u, 0, 0, 0, fc); if (u.cd <= 0 && abs(wrap(fc - u.yaw)) < 0.4) { u.cmb = 0; this.start(u, u); u.aim = -1; u.brk = wi; } return; } this.go(u, X, Z, d, d > 1.2 ? u.run : u.B.walk * 1.7, fc); return; }
      if (u.wk === undefined || u.ww !== wi) { const kn = w.kn || (w.kn = {}), c = u.R.far ? 'b' : u.mount ? 'h' : 'f', k = kn[c] = (kn[c] === undefined ? 0 : kn[c] + 1), s = k & 1 ? -1 : 1, j = k >> 1, p = c === 'f' ? [1.9 + floor(j / 3) * 0.62, 1.20 + (j % 3) * 0.56] : c === 'b' ? [4.1 + floor(j / 3) * 0.66, 1.10 + (j % 3) * 0.60] : [5.8 + floor(j / 3) * 1.40, 0.70 + (j % 3) * 0.90]; u.wk = this.free(w.x - dir * p[0], w.z + s * p[1]); u.ww = wi; u.bd = 1e9; u.bt = 0; }
      const d = hypot(u.wk[0] - u.x, u.wk[1] - u.z); if (d < (u.mount ? 0.45 : 0.15) || d < 1.6 && u.bt > 1.0) { this.move(u, 0, 0, 0, fc); return; } if (u.bt > 2.2) { u.wk = [u.x, u.z]; return; } this.go(u, u.wk[0], u.wk[1], d, u.run, fc); this.gain(u, u.dir || !u.f ? d : u.fd, -2);
    },
    // the way is open: not all at once, the nearest first
    enter(i) { const w = this.ways[i], L = this.units.filter(u => u.on && (u.ord.t === 'break' || u.ord.t === 'crew') && u.ord.way === i).sort((a, b) => hypot(a.x - w.x, a.z - w.z) + (a.gen ? 1 : 0) - hypot(b.x - w.x, b.z - w.z) - (b.gen ? 1 : 0)); L.forEach((u, k) => { u.goK = k; u.goT = this.t + 0.2 + k * 0.17; }); w.oT = this.t; },
    inside(u, w) { u.brk0 = this.ways.indexOf(w); if (this.t < (u.goT || 0)) { u.tgt = -1; u.think = 0.05; return; } const th = u.ord.then; if (th >= 0 && this.units[th].on) { u.ord = { t: 'attack', tgt: th }; u.tgt = th; u.f = null; return; } const k = u.goK || 0, dir = u.x > w.x ? -1 : 1, p = this.free(w.x + dir * (6.2 - (floor(k / 7) % 5) * 1.0), w.z + (((k * 3) % 7) / 6 - 0.5) * (dir > 0 ? 8.4 : 5.6), 0, u.mount); u.ord = { t: 'amove' }; u.gx = p[0]; u.gz = p[1]; u.goal = p; u.px0 = p[0]; u.pz0 = p[1]; u.face = dir * PI / 2; u.pace = u.run; u.f = null; u.bd = 1e9; u.bt = 0; },
    falling() {
      for (const s of this.drops) { s.t += DT; if (s.t < s.T) continue; s.done = 1; if (s.tow !== undefined) { const e = this.eng[s.tow]; if (e && e.st !== 'dead' && e.k === 'treb') { e.hp -= RT.BAL.pot; e.fire = this.t + 3; if (!e.burn && e.hp < RT.TREB.hp * 0.62) { e.burn = 1; this.ev.push({ k: 'alight', x: e.x, z: e.z, e: e.i }); } this.ev.push({ k: 'oil', x: s.x, z: s.z, y: 0.7 }); continue; } if (e && e.st !== 'dead') { e.hp -= 2300; e.fire = this.t + 5; for (const i of e.crew.slice()) if (i >= 0 && this.units[i].ride) this.hurt({ x: s.x, z: s.z, yaw: 0, i: s.u, side: s.side, gen: 0 }, this.units[i], 220, 'fire', 0); this.ev.push({ k: 'oil', x: s.x, z: s.z, y: 1.6 }); } continue; } if (s.hit >= 0) { const q = this.units[s.hit]; if (q.on && q.cl && hypot(q.x - s.x, q.z - s.z) < 0.5 && abs(q.wall + 0.45 - (s.p0[1] + s.v[1] * s.T - s.g * s.T * s.T / 2)) < 0.8) { this.ev.push({ k: 'stone', x: q.x, z: q.z, y: q.wall + 0.4 }); this.hurt({ x: s.x + 0.01, z: s.z, yaw: 0, i: s.u, side: s.side, gen: 0 }, q, 430 * RT.BAL.stone, 'stone', 0); continue; } } const by = { x: s.x + 0.01, z: s.z, yaw: 0, i: s.u, side: s.side, gen: 0 }; if (s.k === 'stone') { this.ev.push({ k: 'stone', x: s.x, z: s.z }); this.around(s.x, s.z, 0.95, q => { if (q.side === s.side || q.cl || hypot(q.x - s.x, q.z - s.z) > 0.42 + q.r) return; const roof = q.ord.t === 'crew' && q.inp; this.hurt(by, q, (s.big ? 560 : 430) * RT.BAL.stone, 'stone', 1.2); if (q.on && !roof && !q.gen) this.fling(q, by, 0.7); }); } else { this.fires.push({ x: s.x, z: s.z, r: 0.95, t: 0, T: 6.5, side: s.side, u: s.u }); this.ev.push({ k: 'oil', x: s.x, z: s.z }); } } if (this.drops.length) this.drops = this.drops.filter(s => !s.done);
      for (const f of this.fires) { f.t += DT; if (this.n % 9 === 0) this.around(f.x, f.z, f.r + 0.3, q => { if (q.side !== f.side && hypot(q.x - f.x, q.z - f.z) < f.r) { this.hurt({ x: f.x, z: f.z, yaw: 0, i: f.u, side: f.side, gen: 0 }, q, RT.BAL.oil, 'fire', 0); if (q.on && !q.duel && q.ord.t !== 'crew' && q.at <= 0) { const a = atan2(q.x - f.x, q.z - f.z); q.kx = (q.kx || 0) + sin(a) * 0.5; q.kz = (q.kz || 0) + cos(a) * 0.5; } } }); } if (this.n % 30 === 0) this.fires = this.fires.filter(f => f.t < f.T);
    },
    fightStep() { this.rams(); for (const D of this.duels.slice()) this.referee(D); this.falling(); },

    // ================================================================ the other side ==
    // a half ring behind a way: whoever comes through is met from three sides
    pocket(a, w, r, back) { const U = this.units, men = a.filter(i => !U[i].gen).sort((i, j) => U[i].z - U[j].z), n = men.length, lead = a.find(i => U[i].gen), set = (u, x, z, face) => { const p = this.free(x, z, 0, u.mount); u.ord = { t: 'amove', keep: 1 }; u.gx = u.px0 = p[0]; u.gz = u.pz0 = p[1]; u.goal = p; u.face = face; u.pace = u.run; u.f = null; u.tgt = -1; u.bd = 1e9; u.bt = 0; u.out = null; }; men.forEach((i, k) => { const q = (n > 1 ? k / (n - 1) - 0.5 : 0) * 2.5, x = w.x + 0.55 + cos(q) * r, z = w.z + sin(q) * r; set(U[i], x, z, atan2(w.x - x, w.z - z)); }); if (lead !== undefined) set(U[lead], w.x + 0.55 + r + (back || 0.8), w.z, -PI / 2); },
    // who thinks for whom: the garrison and the besiegers have a plan each (foe.js), in the open field both the same one (field.js)
    brain() { if (this.over) return; const q = this.W.goal; if (!q) { if (this.field1) this.field1(); return; } if (this.aiSide === q.own || this.gens.some(G => G.auto && G.side === q.own)) this.guard(q.own); if (this.aiSide === 1 - q.own || this.scheme && (!this.follow || this.gens.some(G => G.auto && G.side !== q.own))) this.foe(1 - q.own); },
    guard(s) {
      const U = this.units, W = this.W, foes = U.filter(u => u.on && u.side !== s && !u.wall); if (!foes.length) return; const inC = x => x > W.wallX + 0.4, gl = W.goal, all = U.filter(u => u.on && u.side === s && !u.wall), near = (L, x, z, r) => { let b = null, bd = r; for (const f of L) { const d = hypot(f.x - x, f.z - z); if (d < bd) { bd = d; b = f; } } return b; }, count = (L, x, z, r) => { let n = 0; for (const f of L) if (hypot(f.x - x, f.z - z) < r) n++; return n; };
      let dan = null; this.ways.forEach((w, i) => { const v = w.broke ? 2 : 1 - w.hp / w.hp0 + (this.eng.some(e => e.side !== s && e.way === i && e.st === 'hit') ? 0.4 : 0); if (v > 0.2 && (!dan || v > dan.v)) dan = { w, v, i }; }); const rams = this.eng.filter(e => e.side !== s && e.crew.some(i => i >= 0) && !inC(e.x)), open = this.ways.some(w => w.broke), foeIn = foes.filter(f => inC(f.x)), arms = foes.filter(f => !this.gens[f.g].eng), hunt = open && (arms.length < 9 || arms.length < 16 && all.length > arms.length * 2.2);   // hunt: few are left who can fight, engineers not counted: out and finish them
      this.tactic(s, foes, dan); const inside = all.filter(u => inC(u.x)).length; if (!this.last && open && foeIn.length > 6 && inside < 16) { this.last = 1; this.ev.push({ k: 'last' }); }
      for (const G of this.gens) {
        if (G.side !== s || G.wall || !this.led(G)) continue; this.settle(G); if (G.up) continue; const a = this.alive(G).filter(i => !U[i].duel); if (!a.length) continue; const L = U[G.lead].on ? U[G.lead] : U[a[0]], busy = a.filter(i => U[i].tgt >= 0).length, out = !inC(L.x);
        // a badly wounded general leaves the front rank
        if (U[G.lead].on && L.hp < L.hp0 * 0.26 && !L.duel && !G.fled) { G.fled = 1; const q = !out || open ? [gl.x + 0.9, gl.z] : [W.wallX - 1.2, L.z > gl.z ? 3.9 : -2.9]; this.order([G.lead], { t: 'move', x: q[0], z: q[1], face: -PI / 2 }); } if (this.t < (G.wait || 0)) continue; let men = a.filter(i => !(G.fled && i === G.lead && G.mode !== 'home')); if (!men.length) continue;
        // the gate shut behind the others: who is still inside guards it instead of walking against it
        if (out && !this.ways.some(w => w.open)) { const left = men.filter(i => inC(U[i].x)); if (left.length) { const go = left.filter(i => U[i].tgt < 0 && (U[i].ord.t === 'amove' || U[i].ord.t === 'move') && !inC(U[i].gx)); if (go.length) this.pocket(go, this.ways[0], 2.3); men = men.filter(i => !inC(U[i].x)); if (!men.length) continue; } }
        if (G.mode === 'raid') { this.raider(G, men, L); continue; }
        if (out) {
          if (G.mode === 'home') { this.homeward(G, men, L); continue; }
          // whom to hit: riders go for archers and the ram's crew and keep clear of spears; spears guard the lane to the gate
          const ride = U[a[0]].mount && U[a[a.length - 1]].mount, zeal = G.mode === 'sally' ? 14 : ride ? (this.t > 12 ? 11 : G.zeal || 8) : 7; let b = null, bs = -99; for (const F of this.gens) { if (F.side === s) continue; const m = this.alive(F).map(i => U[i]).filter(u => !inC(u.x)); if (!m.length) continue; const x = m.reduce((p, u) => p + u.x, 0) / m.length, z = m.reduce((p, u) => p + u.z, 0) / m.length, d = hypot(x - L.x, z - L.z); if (d > zeal) continue; const tr = U[F.list[F.list.length - 1]], v = (ride ? (tr.R.far ? 3.4 : tr.mount ? 1.0 : tr.role === 'spear' ? -0.4 : 1.4) : tr.mount ? 1.6 : 1) - d * 0.24 - (ride ? count(foes.filter(q => q.role === 'spear' && !q.mount), x, z, 2.4) * 0.12 : 0); if (v > bs) { bs = v; b = [x, z, m]; } }
          const ram = rams.length ? rams.reduce((a, e) => (hypot(e.x - L.x, e.z - L.z) < hypot(a.x - L.x, a.z - L.z) ? e : a)) : null; if (ram && hypot(ram.x - L.x, ram.z - L.z) < (ride ? 12 : 8)) { const v = (ride ? 2.6 : 3.4) - hypot(ram.x - L.x, ram.z - L.z) * 0.2; if (v > bs) { bs = v; b = [ram.x, ram.z, null]; } }
          if (b) { if (busy < men.length * 0.35) { const e = b[2] ? near(b[2], L.x, L.z, 99) : { x: b[0], z: b[1] }; this.order(men, { t: 'amove', x: (b[0] + e.x) / 2, z: (b[1] + e.z) / 2, face: atan2(e.x - L.x, e.z - L.z) }); G.wait = this.t + 2.6; } } else if (hypot(L.x - G.post[0], L.z - G.post[1]) > 1.8 && !busy) { this.order(men, { t: 'amove', x: G.post[0], z: G.post[1], face: G.yaw }); G.wait = this.t + 4; } continue;
        }
        if (G.mode === 'home') { this.homeward(G, men, L); continue; } if (G.mode === 'sally') { if (this.t > G.sT + 12) G.mode = 'in'; continue; }
        // inside: first the ring behind the threatened way, at the end round the palace
        const tr = U[G.list[G.list.length - 1]], home0 = G.reserve > 100, home = home0 && !(this.keen() && dan && (dan.w.broke || dan.v > RT.BAL.call) && !foeIn.some(f => hypot(f.x - gl.x, f.z - gl.z) < 6.5)); if (this.last || hunt) { const e = near(foeIn.length ? foeIn : hunt ? (arms.length ? arms : foes) : [], gl.x, gl.z, hunt ? 40 : home0 ? 5 : 4.4); if (e) { if (busy < men.length * 0.35) { this.order(men, { t: 'amove', x: e.x, z: e.z, face: atan2(e.x - L.x, e.z - L.z) }); G.wait = this.t + 2; } } else if (!G.held) { G.held = 1; this.order(men, { t: 'amove', x: gl.x - (home0 ? 0.2 : tr.R.far ? -0.6 : 1.5), z: gl.z, face: -PI / 2, form: 'line' }); G.wait = this.t + 4; } continue; }
        if (!home0 && !hunt && inC(L.x) && count(foeIn, gl.x, gl.z, 4.5) >= 3) { if (busy < men.length * 0.35) { const e = near(foeIn, gl.x, gl.z, 5) || gl; this.order(men, { t: 'amove', x: e.x, z: e.z, face: atan2(gl.x - L.x, gl.z - L.z) }); G.wait = this.t + 2.4; } continue; }   // the palace is about to fall: everybody there
        if (home) { const e = near(foeIn, gl.x, gl.z, 5.5); if (e && busy < men.length * 0.35) { this.order(men, { t: 'amove', x: e.x, z: e.z, face: atan2(e.x - L.x, e.z - L.z) }); G.wait = this.t + 2.2; } else if (!e && !busy && hypot(L.x - G.post[0], L.z - G.post[1]) > 1.6) { this.order(men, { t: 'amove', x: G.post[0], z: G.post[1], face: G.yaw }); G.wait = this.t + 4; } continue; }
        if (G.ring && !dan && !this.ways[0].open && !U[a[a.length - 1]].mount) { G.ring = 0; this.pocket(men, this.ways[0], 1.95); G.wait = this.t + 4; continue; }
        if (dan && G.at !== dan.i) { G.at = dan.i; if (tr.R.far) { this.order(men, { t: 'move', x: dan.w.x + 5.0, z: dan.w.z, face: -PI / 2, form: 'line' }); } else this.pocket(men, dan.w, home0 ? 2.9 : G.town ? 2.45 : 1.95); G.wait = this.t + 5; continue; }
        if (!tr.R.far && foeIn.length && busy < men.length * 0.5) { const e = near(foeIn, L.x, L.z, 4.2); if (e && dan && hypot(e.x - dan.w.x, e.z - dan.w.z) > 2.3) { this.order(men.filter(i => U[i].tgt < 0), { t: 'amove', x: e.x, z: e.z }); G.at = -1; G.wait = this.t + 2.5; } }
      }
    }
  };
  for (const k in M) P[k] = M[k];
})();
