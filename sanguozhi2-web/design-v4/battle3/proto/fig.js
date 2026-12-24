'use strict';
/* ==========================================================================
   Battle prototype - people and horses.
   A figure is a small mesh made from the painted turnaround sheet (front, side, back) with 11 bones. All movements are worked out ONCE for a figure and written
   into a small picture ("bake"); afterwards a soldier on the field is eleven numbers. So 300 soldiers cost a handful of draw calls and no work per bone.

     BP.crew(id, style, cap)   -> Crew: up to `cap` copies of the same figure that hold the same weapon
        crew.n = 0; crew.add(x, y, z, yaw, size, r0, r1, mix, tint, fade); crew.flush()
     BP.row(clip, t)           -> [row, next row, mix] of a clip at time t (seconds), looped or held
   styles: pole · blade · bow · staff · spear (soldier, spear and shield) · sword (soldier, sword and shield) · archer · with 'ride:' in front for riders · horse
   ========================================================================== */
(function () {
  const BP = window.BP, { clamp, mix, ease } = BP, PI = Math.PI, NB = 11, NR = 13, PAR = [-1, 0, 1, 1, 3, 1, 5, 0, 7, 0, 9], sin = Math.sin, cos = Math.cos;
  const HIP = 0, CH = 1, HD = 2, UL = 3, FL = 4, UR = 5, FR = 6, TL = 7, SL = 8, TR = 9, SR = 10;

  // ---------------------------------------------------------------- clips --
  const F = 20, CLIP = {};                              // frames a clip; name -> { i, s seconds, loop }
  [['idle', 2.6, 1], ['run', 0.62, 1], ['walk', 0.95, 1], ['a', 0.66, 0], ['b', 0.72, 0], ['shoot', 1.1, 0], ['cast', 1.0, 0], ['hit', 0.42, 0], ['fall', 0.9, 0], ['cheer', 1.1, 1], ['ult', 1.05, 0], ['guard', 2.2, 1]].forEach((c, i) => { CLIP[c[0]] = { i, s: c[1], loop: c[2] }; });
  const NC = Object.keys(CLIP).length; BP.CLIP = CLIP;
  const _r = [0, 0, 0];
  BP.row = (name, t) => {
    const c = CLIP[name]; let u = t / c.s; u = c.loop ? u - Math.floor(u) : clamp(u, 0, 0.9999); const f = u * (c.loop ? F : F - 1), i = f | 0; _r[0] = c.i * F + i; _r[1] = c.i * F + (c.loop ? (i + 1) % F : Math.min(F - 1, i + 1)); _r[2] = f - i; return _r;
  };

  // P: angles of the bones, O: sway of the body, K: how the thing in the right hand points, Q: the left hand
  const P = new Float32Array(NB * 3), O = [0, 0, 0], K = { rx: 0, ry: 0, rz: 0 }, Q = { rx: 0, ry: 0, rz: 0 }; let DN = 0.4;
  const R = (b, x, y, z) => { P[b * 3] = x; P[b * 3 + 1] = y || 0; P[b * 3 + 2] = z || 0; };
  const rest = () => { P.fill(0); O[0] = O[1] = O[2] = 0; K.rx = K.ry = K.rz = Q.rx = Q.ry = Q.rz = 0; R(UL, 0, 0, -DN); R(UR, 0, 0, DN); };
  function legs(u, a) { const s = sin(u * 2 * PI), c = cos(u * 2 * PI); R(TL, -s * a); R(TR, s * a); R(SL, Math.max(0, c) * a * 1.35 + 0.05); R(SR, Math.max(0, -c) * a * 1.35 + 0.05); O[1] = Math.abs(c) * 0.030 * a - 0.014 * a; P[HIP * 3 + 1] = s * 0.10; P[CH * 3 + 1] = -s * 0.17; return s; }
  const stance = w => { R(TL, -0.30 * w, 0.0, 0.05); R(TR, 0.30 * w, 0, -0.06); R(SL, 0.24 * w); R(SR, 0.10 * w); O[1] -= 0.018 * w; };
  const key = (u, L) => { for (let i = 0; i < L.length - 1; i++) if (u <= L[i + 1][0]) { const t = ease((u - L[i][0]) / (L[i + 1][0] - L[i][0] || 1)); return L[i].slice(1).map((v, j) => mix(v, L[i + 1][j + 1], t)); } return L[L.length - 1].slice(1); };
  // the ways to hold a weapon: arms for each clip. u = 0..1 through the clip
  const HOLD = {
    pole: {
      ready() { R(UR, -0.55, 0, DN * 0.9); R(FR, -1.05); R(UL, -0.85, 0, -DN * 0.75); R(FL, -0.75); K.rx = 0.95; K.ry = 0.35; P[HIP * 3 + 1] = -0.25; },
      run(s) { R(UR, -0.35 + 0.12 * s, 0, DN); R(FR, -0.95); R(UL, -0.5 - 0.2 * s, 0, -DN); R(FL, -0.8); K.rx = 1.18 + 0.05 * s; K.ry = 0.2; },
      a(u) { const [k, c, z] = key(u, [[0, 0, 0, 0], [0.30, -0.55, 0.35, -0.04], [0.46, 1, -0.45, 0.16], [0.70, 0.9, -0.40, 0.14], [1, 0, 0, 0]]); P[CH * 3 + 1] = c; P[CH * 3] = 0.16 * k; O[2] = z; R(UR, -0.55 - 0.75 * k, 0, DN * 0.9); R(FR, -1.05 + 0.72 * k); R(UL, -0.95 - 0.45 * k, 0, -DN * 0.7); R(FL, -0.75 + 0.5 * k); R(TL, -0.3 - 0.35 * Math.max(0, k)); R(SL, 0.24 + 0.3 * Math.max(0, k)); K.rx = 1.35 + 0.17 * k; K.ry = 0.25 - 0.25 * k; },
      b(u) { const [c, x, ry, rx] = key(u, [[0, 0, -0.6, 0.35, 0.95], [0.32, 0.85, -1.5, 1.55, 1.15], [0.58, -0.75, -1.15, -1.35, 1.50], [1, 0, -0.6, 0.35, 0.95]]); P[CH * 3 + 1] = -c; P[HIP * 3 + 1] = -c * 0.45; R(UR, x, 0, DN); R(FR, -0.55); R(UL, x + 0.1, 0, -DN * 0.7); R(FL, -0.7); K.ry = ry; K.rx = rx; },
      ult(u) { const [c, x, ry, rx, y] = key(u, [[0, 0, -0.6, 0.35, 0.95, 0], [0.34, 0.9, -2.7, 0.5, -0.55, 0.10], [0.52, -0.55, -0.95, 0.0, 1.75, 0.0], [0.80, -0.5, -0.95, 0.0, 1.75, -0.03], [1, 0, -0.6, 0.35, 0.95, 0]]); P[CH * 3 + 1] = -c * 0.6; P[CH * 3] = u > 0.36 && u < 0.86 ? 0.34 : -0.12; O[1] += y; O[2] = u > 0.36 && u < 0.86 ? 0.14 : 0; R(UR, x, 0, DN * 0.7); R(FR, -0.45); R(UL, x, 0, -DN * 0.7); R(FL, -0.5); K.ry = ry; K.rx = rx; },
      cheer(u) { const s = sin(u * 2 * PI); R(UR, -2.75 + 0.18 * s, 0, 0.15); R(FR, -0.25); R(UL, -0.3, 0, -DN); R(FL, -0.7); K.rx = 0.1; O[1] += 0.03 * Math.max(0, s); },
    },
    blade: {
      ready() { R(UR, -0.5, 0, DN * 1.1); R(FR, -1.0); R(UL, -0.35, 0, -DN * 1.15); R(FL, -0.75); K.rx = 0.55; P[HIP * 3 + 1] = -0.2; },
      run(s) { R(UR, 0.25 + 0.3 * s, 0, DN * 1.1); R(FR, -0.6); R(UL, -s * 0.6, 0, -DN); R(FL, -0.7); K.rx = 1.9; },
      a(u) { const [x, f, rx, c, z] = key(u, [[0, -0.5, -1.0, 0.55, 0, 0], [0.32, -2.75, -1.0, -0.75, 0.45, 0], [0.50, -0.75, -0.15, 1.85, -0.40, 0.12], [0.72, -0.6, -0.15, 2.0, -0.42, 0.11], [1, -0.5, -1.0, 0.55, 0, 0]]); R(UR, x, 0, DN * 0.8); R(FR, f); R(UL, -0.45, 0, -DN * 1.2); R(FL, -0.9); K.rx = rx; P[CH * 3 + 1] = -c; P[CH * 3] = Math.max(0, -c) * 0.55; O[2] = z; },
      b(u) { const [c, x, ry] = key(u, [[0, 0, -0.5, 0], [0.32, 0.95, -1.2, 1.7], [0.56, -0.75, -1.3, -1.2], [1, 0, -0.5, 0]]); P[CH * 3 + 1] = -c; P[HIP * 3 + 1] = -c * 0.4; R(UR, x, 0, DN); R(FR, -0.35); R(UL, -0.3, 0, -DN * 1.2); R(FL, -0.8); K.rx = 1.45; K.ry = ry; },
      ult(u) { const [x, f, rx, c, y] = key(u, [[0, -0.5, -1.0, 0.55, 0, 0], [0.34, -2.9, -0.6, -0.9, 0.6, 0.16], [0.52, -0.6, -0.1, 2.05, -0.5, 0], [0.82, -0.6, -0.1, 2.05, -0.5, -0.04], [1, -0.5, -1.0, 0.55, 0, 0]]); R(UR, x, 0, DN * 0.7); R(FR, f); R(UL, x * 0.6, 0, -DN); R(FL, -0.8); K.rx = rx; P[CH * 3 + 1] = -c; P[CH * 3] = Math.max(0, -c) * 0.7; O[1] += y; O[2] = Math.max(0, -c) * 0.3; },
      cheer(u) { const s = sin(u * 2 * PI); R(UR, -2.8 + 0.18 * s, 0, 0.12); R(FR, -0.2); R(UL, -0.2, 0, -DN); R(FL, -0.7); K.rx = -0.1; O[1] += 0.03 * Math.max(0, s); },
    },
    bow: {
      ready() { R(UL, -0.55, 0, -DN); R(FL, -0.6); R(UR, -0.3, 0, DN); R(FR, -0.9); Q.rx = 0.25; },
      run(s) { R(UL, -0.4 - 0.2 * s, 0, -DN); R(FL, -0.7); R(UR, 0.4 * s, 0, DN); R(FR, -0.8); Q.rx = 0.5; },
      shoot(u) { const [up, k] = key(u, [[0, 0, 0], [0.22, 1, 0.15], [0.52, 1, 1], [0.66, 1, 1], [0.70, 1, 0], [0.86, 0.9, 0], [1, 0, 0]]); P[HIP * 3 + 1] = -1.15 * up; P[CH * 3 + 1] = -0.25 * up; P[HD * 3 + 1] = 1.25 * up; R(UL, -0.25 * up - 0.4 * (1 - up), 0, mix(-DN, 0.98, up)); R(FL, -0.6 * (1 - up)); R(UR, -0.95 * up, 0, DN * 0.6 - 0.35 * up); R(FR, -1.0 * up - 0.95 * k); Q.ry = -1.15 * up; Q.rx = 0.1; },
      cheer(u) { const s = sin(u * 2 * PI); R(UL, -2.8 + 0.18 * s, 0, -0.12); R(FL, -0.2); R(UR, -0.2, 0, DN); R(FR, -0.7); O[1] += 0.03 * Math.max(0, s); },
    },
    staff: {
      ready() { R(UR, -0.75, 0, DN * 0.75); R(FR, -1.15); R(UL, -0.35, 0, -DN); R(FL, -0.85); K.rx = 0.10; K.rz = -0.12; },
      run(s) { R(UR, -0.6 + 0.12 * s, 0, DN * 0.8); R(FR, -1.0); R(UL, -s * 0.4, 0, -DN); R(FL, -0.6); K.rx = 0.35; },
      a(u) { HOLD.staff.cast(u); },
      cast(u) { const [k, z] = key(u, [[0, 0, 0], [0.38, 1, 0], [0.60, 1, 1], [0.80, 0.8, 0.8], [1, 0, 0]]); R(UR, mix(-0.75, mix(-2.55, -1.35, z), k), 0, DN * 0.5); R(FR, mix(-1.15, mix(-0.5, -0.12, z), k)); R(UL, mix(-0.35, -1.5, k), 0, -DN * 1.15); R(FL, mix(-0.85, -0.35, k)); K.rx = mix(0.10, mix(-0.35, 1.15, z), k); P[CH * 3] = mix(0, mix(-0.10, 0.20, z), k); },
      cheer(u) { HOLD.blade.cheer(u); K.rx = 0; },
    },
    spear: {
      ready() { R(UR, -0.55, 0, DN * 0.8); R(FR, -0.95); R(UL, -0.75, 0, -DN * 0.9); R(FL, -1.15); K.rx = 0.62; K.ry = 0.0; Q.ry = 0.15; },
      run(s) { R(UR, -0.4 + 0.1 * s, 0, DN); R(FR, -1.0); R(UL, -0.6, 0, -DN); R(FL, -1.1); K.rx = 1.15 + 0.05 * s; Q.ry = 0.2; },
      a(u) { const [k] = key(u, [[0, 0], [0.30, -0.6], [0.46, 1], [0.66, 0.9], [1, 0]]); R(UR, -0.75 - 0.55 * k, 0, DN * 0.7); R(FR, -1.05 + 0.75 * k); R(UL, -0.75, 0, -DN * 0.9); R(FL, -1.15); P[CH * 3] = 0.12 * k; P[CH * 3 + 1] = -0.25 * k; O[2] = 0.10 * Math.max(0, k); K.rx = 1.42 + 0.10 * k; Q.ry = 0.15; },
      cheer(u) { HOLD.pole.cheer(u); R(FL, -1.1); },
    },
    sword: {
      ready() { R(UR, -0.5, 0, DN); R(FR, -1.1); R(UL, -0.8, 0, -DN * 0.9); R(FL, -1.15); K.rx = 0.35; Q.ry = 0.1; },
      run(s) { R(UR, 0.2 + 0.35 * s, 0, DN); R(FR, -0.7); R(UL, -0.65, 0, -DN); R(FL, -1.1); K.rx = 1.4; Q.ry = 0.2; },
      a(u) { HOLD.blade.a(u); R(UL, -0.8, 0, -DN * 0.9); R(FL, -1.15); Q.ry = 0.1; },
      cheer(u) { HOLD.blade.cheer(u); R(FL, -1.1); },
    },
  };
  HOLD.archer = HOLD.bow; for (const k in HOLD) { const h = HOLD[k]; h.a = h.a || h.shoot || HOLD.blade.a; h.b = h.b || h.a; h.shoot = h.shoot || h.a; h.cast = h.cast || HOLD.staff.cast; h.ult = h.ult || (k === 'staff' ? HOLD.staff.cast : k === 'bow' || k === 'archer' ? h.shoot : HOLD.blade.ult); }
  function pose(hold, name, u, ride) {
    rest(); const H = HOLD[hold], b = sin(u * 2 * PI);
    if (name === 'idle' || name === 'guard') { stance(name === 'guard' ? 1.3 : 0.9); H.ready(u); P[CH * 3] += 0.03 + 0.018 * b; P[HD * 3 + 1] = 0.10 * sin(u * 2 * PI + 1); O[1] += 0.004 * b; }
    else if (name === 'run' || name === 'walk') { const s = legs(u, name === 'run' ? 0.95 : 0.5); H.run(s); P[CH * 3] += name === 'run' ? 0.22 : 0.07; P[HD * 3] = name === 'run' ? -0.10 : 0; if (name === 'run') O[1] += 0.012; }
    else if (name === 'hit') { const k = sin(Math.min(1, u * 1.6) * PI) * (1 - u * 0.4); stance(1); H.ready(u); P[CH * 3] = -0.42 * k; P[HD * 3] = -0.30 * k; O[2] = -0.07 * k; R(TR, 0.45 * k + 0.2); }
    else if (name === 'fall') { const k = ease(Math.min(1, u * 1.25)), q = u > 0.62 ? sin((u - 0.62) / 0.38 * PI) * 0.03 : 0; H.ready(u); P[HIP * 3] = -1.48 * k; O[1] = -0.39 * k + q + 0.08 * sin(k * PI); O[2] = -0.10 * k; R(TL, -0.35 * k); R(TR, 0.15 * k); R(SL, 0.6 * k); R(UL, -0.4 * k, 0, -DN - 0.8 * k); R(UR, -0.5 * k, 0, DN + 0.9 * k); K.rx = mix(K.rx, 1.5, k); K.ry = 0.8 * k; }
    else if (name === 'cheer') { stance(0.5); H.cheer(u); P[HD * 3] = -0.15; }
    else { stance(1.05); H[name](u); }
    if (ride) {
      const y = O[1], z = O[2], g = name === 'run' ? 1 : name === 'walk' ? 0.4 : 0; P[HIP * 3] = 0.10 * g; P[HIP * 3 + 1] *= 0.3; O[0] = 0;
      if (name === 'fall') { O[1] = mix(RIDE, 0, ease(Math.min(1, u * 1.4))) + y; O[2] = z - 0.35 * u; } else { O[1] = RIDE + (g ? 0.045 * g * sin(u * 2 * PI + 0.6) : 0.004 * b); O[2] = -0.02 + z * 0.3; R(TL, -1.12, 0.0, 0.42); R(TR, -1.12, 0.0, -0.42); R(SL, 1.22); R(SR, 1.22); P[CH * 3] += 0.12 * g; }
    }
  }
  const RIDE = 0.485;                                       // how high a rider sits (share of a man's height)
  function poseHorse(name, u) {
    P.fill(0); O[0] = O[1] = O[2] = 0; const t = u * 2 * PI, L = (a, b, x, k) => { P[a * 3] = x; P[b * 3] = k; };
    if (name === 'run') { const f = (q, a, b, ph) => { const s = sin(t + ph); L(a, b, -s * 0.75 * q, Math.max(0, cos(t + ph)) * 1.25 + 0.05); }; f(1, 3, 4, 0); f(1, 5, 6, 0.7); f(-1 * -1, 7, 8, PI * 0.95); f(1, 9, 10, PI * 0.95 + 0.7); P[8 * 3] *= -0.8; P[10 * 3] *= -0.8; O[1] = 0.05 * sin(t + 0.4); P[0] = 0.085 * sin(t + 1.3); P[1 * 3] = -0.12 * sin(t + 1.0) + 0.10; P[2 * 3] = -0.65 + 0.12 * sin(t); }
    else if (name === 'walk') { const f = (a, b, ph, s2) => { L(a, b, -sin(t + ph) * 0.42, Math.max(0, cos(t + ph)) * 0.7 * s2); }; f(3, 4, 0, 1); f(5, 6, PI, 1); f(7, 8, PI * 1.2, -0.8); f(9, 10, PI * 0.2, -0.8); O[1] = 0.012 * sin(2 * t); P[1 * 3] = 0.05 * sin(2 * t); P[2 * 3] = -0.15; }
    else if (name === 'a' || name === 'b' || name === 'ult') { const k = sin(ease(Math.min(1, u * 1.35)) * PI); P[0] = -0.34 * k; O[1] = 0.07 * k; L(3, 4, -0.95 * k, 1.35 * k); L(5, 6, -0.70 * k, 1.15 * k); L(7, 8, 0.32 * k, 0); L(9, 10, 0.32 * k, 0); P[1 * 3] = -0.15 * k; P[2 * 3] = -0.3 * k; }
    else if (name === 'hit') { const k = sin(u * PI); P[0] = -0.12 * k; P[1 * 3] = -0.3 * k; }
    else if (name === 'fall') { const k = ease(Math.min(1, u * 1.2)); P[2] = 1.45 * k; O[1] = -0.36 * k; L(3, 4, -0.6 * k, 0.9 * k); L(7, 8, 0.4 * k, -0.5 * k); }
    else { P[1 * 3] = 0.06 * sin(t); P[2 * 3 + 2] = 0.18 * sin(t * 1); P[2 * 3] = -0.05; if (name === 'cheer') { P[1 * 3] = -0.2 + 0.1 * sin(t); } }
  }
  // the bones as 3 x 4 matrices, parents multiplied in; then two hands
  const mul = (o, oi, a, ai, b, bi) => { for (let r = 0; r < 3; r++) { const x = a[ai + r * 4], y = a[ai + r * 4 + 1], z = a[ai + r * 4 + 2]; for (let c = 0; c < 4; c++) o[oi + r * 4 + c] = x * b[bi + c] + y * b[bi + 4 + c] + z * b[bi + 8 + c] + (c === 3 ? a[ai + r * 4 + 3] : 0); } };
  const rot = (o, i, x, y, z, px, py, pz, qx, qy, qz) => { const a = cos(x), b = sin(x), c = cos(y), d = sin(y), e = cos(z), f = sin(z), de = d * e, df = d * f, ce = c * e, cf = c * f, m = [ce + df * b, de * b - cf, a * d, a * f, a * e, -b, cf * b - de, df + ce * b, a * c]; for (let r = 0; r < 3; r++) { o[i + r * 4] = m[r * 3]; o[i + r * 4 + 1] = m[r * 3 + 1]; o[i + r * 4 + 2] = m[r * 3 + 2]; } o[i + 3] = qx - (m[0] * px + m[1] * py + m[2] * pz); o[i + 7] = qy - (m[3] * px + m[4] * py + m[5] * pz); o[i + 11] = qz - (m[6] * px + m[7] * py + m[8] * pz); };
  const HPIV = [[0, 0.52, 0], [0, 0.60, 0.17], [0, 0.66, -0.33], [0.07, 0.44, 0.20], [0.07, 0.235, 0.21], [-0.07, 0.44, 0.20], [-0.07, 0.235, 0.21], [0.07, 0.46, -0.24], [0.07, 0.24, -0.27], [-0.07, 0.46, -0.24], [-0.07, 0.24, -0.27]], HPAR = [-1, 0, 0, 0, 3, 0, 5, 0, 7, 0, 9];
  const baked = {};
  function bake(D, style) {
    const k = D.id + '|' + style; if (baked[k]) return baked[k];
    const ride = style.startsWith('ride:'), hold = ride ? style.slice(5) : style, horse = D.horse, rows = NC * F, data = new Float32Array(NR * 3 * rows * 4), B = new Float32Array(NR * 12), tm = new Float32Array(12), piv = horse ? HPIV : D.piv, par = horse ? HPAR : PAR; DN = D.down || 0.4;
    for (const name in CLIP) for (let f = 0; f < F; f++) {
      const c = CLIP[name], u = c.loop ? f / F : f / (F - 1); if (horse) poseHorse(name, u); else pose(hold, name, u, ride);
      for (let b = 0; b < NB; b++) { const v = piv[b], q = b * 3; if (b) { rot(tm, 0, P[q], P[q + 1], P[q + 2], v[0], v[1], v[2], v[0], v[1], v[2]); mul(B, b * 12, B, par[b] * 12, tm, 0); } else rot(B, 0, P[0], P[1], P[2], 0, v[1], 0, O[0], v[1] + O[1], O[2]); }
      if (!horse) for (const [i, bone, s, W] of [[11, FR, -1, K], [12, FL, 1, Q]]) { const o = bone * 12, hx = s * D.j.ha[0], hy = D.j.ha[1] - 0.012; rot(B, i * 12, W.rx + P[0] * 0.8, W.ry + P[1], W.rz, 0, 0, 0, B[o] * hx + B[o + 1] * hy + B[o + 3], B[o + 4] * hx + B[o + 5] * hy + B[o + 7], B[o + 8] * hx + B[o + 9] * hy + B[o + 11] + 0.01); }
      data.set(B, (c.i * F + f) * NR * 12);
    }
    const t = new THREE.DataTexture(data, NR * 3, rows, THREE.RGBAFormat, THREE.FloatType); t.magFilter = t.minFilter = THREE.NearestFilter; t.needsUpdate = true; return (baked[k] = t);
  }

  // ---------------------------------------------------------------- meshes --
  function open(D) {                                        // the numbers of a figure -> geometry (once)
    if (D.g) return D; const s = atob(D.bin), a = new Uint8Array(s.length); for (let i = 0; i < a.length; i++) a[i] = s.charCodeAt(i);
    const b = a.buffer, n = D.n, g = new THREE.BufferGeometry(), p = new Int16Array(b, 0, n * 3), f = new Float32Array(n * 3); for (let i = 0; i < f.length; i++) f[i] = p[i] / 30000;
    g.setAttribute('position', new THREE.BufferAttribute(f, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b.slice(n * 6, n * 9)), 3, true)); const B = new Uint8Array(n * 4), q = n * 9; for (let i = 0; i < n; i++) { B[i * 4] = a[q + i * 2]; B[i * 4 + 1] = a[q + i * 2 + 1]; B[i * 4 + 2] = a[q + n * 2 + i]; B[i * 4 + 3] = a[q + n * 3 + i]; }
    g.setAttribute('bn', new THREE.BufferAttribute(B, 4)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b.slice(q + n * 4, q + n * 4 + D.t * 6)), 1)); D.g = g; D.bin = null;
    const j = D.j; if (j) { D.piv = [[0, j.hip, 0], [0, j.waist, 0], [0, j.neck, 0], [j.sh[0], j.sh[1], 0], [j.el[0], j.el[1], 0], [-j.sh[0], j.sh[1], 0], [-j.el[0], j.el[1], 0], [0.05, j.hip - 0.02, 0], [0.05, j.knee, 0], [-0.05, j.hip - 0.02, 0], [-0.05, j.knee, 0]]; D.down = Math.atan2(j.ha[0] - j.sh[0], j.sh[1] - j.ha[1]) * 0.86; }
    return D;
  }
  const BONES = `
attribute vec4 iA, iB; attribute vec4 iC; uniform highp sampler2D tB;       // iA place and size · iB direction, two rows, mix · iC tint, fade
vec4 r0, r1, r2; void grab( int b ) { int a = int( iB.y + 0.5 ), c = int( iB.z + 0.5 ); b *= 3; r0 = mix( texelFetch( tB, ivec2( b, a ), 0 ), texelFetch( tB, ivec2( b, c ), 0 ), iB.w ); r1 = mix( texelFetch( tB, ivec2( b + 1, a ), 0 ), texelFetch( tB, ivec2( b + 1, c ), 0 ), iB.w ); r2 = mix( texelFetch( tB, ivec2( b + 2, a ), 0 ), texelFetch( tB, ivec2( b + 2, c ), 0 ), iB.w ); }
vec3 turn( vec3 p ) { float c = cos( iB.x ), s = sin( iB.x ); return vec3( c * p.x + s * p.z, p.y, - s * p.x + c * p.z ); }
`;
  const VS = BONES + `
attribute vec4 bn; varying vec3 vP, vN, vW, vR; varying float vU; varying vec4 vC; uniform float swell, flatY;
void main() {
  grab( int( bn.x + 0.5 ) ); vec4 a0 = r0, a1 = r1, a2 = r2; grab( int( bn.y + 0.5 ) ); float k = bn.z / 255.0; r0 = mix( r0, a0, k ); r1 = mix( r1, a1, k ); r2 = mix( r2, a2, k ); vec4 p = vec4( position, 1.0 );
  vec3 q = vec3( dot( r0, p ), dot( r1, p ), dot( r2, p ) ), n = normalize( vec3( dot( r0.xyz, normal ), dot( r1.xyz, normal ), dot( r2.xyz, normal ) ) ); vR = turn( n );
  vW = iA.xyz + turn( q ) * iA.w; if ( flatY > 0.5 ) { float h = max( vW.y - iA.y, 0.0 ); vW = vec3( vW.x - uSun.x / uSun.y * h, iA.y + 0.03, vW.z - uSun.z / uSun.y * h ); } else vW = tall( vW, iA.y );
  vec4 e = viewMatrix * vec4( vW, 1.0 ); if ( swell > 0.0 ) { vec3 m = mat3( viewMatrix ) * vR; e.xy += normalize( m.xy + 1e-5 ) * swell * ( - e.z ); e.z -= swell * 4.0; }
  vP = position; vN = normal; vU = bn.w / 255.0; vC = iC; gl_Position = projectionMatrix * e;
}`, FS = `
varying vec3 vP, vN, vW, vR; varying float vU; varying vec4 vC; uniform sampler2D tA; uniform vec2 uF, uS, uB, vK; uniform vec3 team; uniform float ink, coat, mount;
void main() {
  if ( vC.a < 0.99 ) { float d = fract( sin( dot( floor( gl_FragCoord.xy ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); if ( d > vC.a ) discard; }
  if ( ink > 0.5 ) { gl_FragColor = vec4( haze( mix( vec3( 0.085, 0.07, 0.06 ), team * 0.30, 0.35 ), vW ), 1.0 ); return; }
  vec3 n = normalize( vN ), w = vec3( pow( abs( n.z ), 3.0 ), pow( abs( n.x ), 3.0 ) * vU, 0.0 ); w /= w.x + w.y + 1e-4; float v = vK.y - vP.y * vK.x;
  vec3 c = ( n.z > 0.0 ? texture2D( tA, vec2( uF.x * vP.x + uF.y, v ) ).rgb : texture2D( tA, vec2( uB.x * vP.x + uB.y, v ) ).rgb ) * w.x + texture2D( tA, vec2( uS.x * vP.z + uS.y, v ) ).rgb * w.y;
  float l = dot( c, vec3( 0.33, 0.55, 0.12 ) ); if ( coat > 0.01 ) { float s = max( c.r, max( c.g, c.b ) ) - min( c.r, min( c.g, c.b ) ), sk = smoothstep( 0.03, 0.10, c.r - c.b ) * smoothstep( 0.35, 0.5, l ); c = mix( c, team * ( l * 1.55 + 0.04 ), coat * ( 1.0 - sk ) * ( 1.0 - 0.55 * smoothstep( 0.25, 0.5, s ) ) ); }
  vec3 N = normalize( vR ); float d = smoothstep( -0.45, 0.85, dot( N, uSun ) ); vec3 k = c * mix( vec3( 0.60, 0.62, 0.72 ), vec3( 1.28, 1.17, 0.98 ), d ) * mix( 0.72, 1.0, smoothstep( 0.0, 0.45, vP.y ) );
  float rim = pow( 1.0 - max( dot( N, normalize( cameraPosition - vW ) ), 0.0 ), 3.0 ); k += c * vec3( 1.0, 0.93, 0.78 ) * rim * 0.45 * d; k = mix( k, c * 1.12, uPm * 0.6 ); if ( mount < 0.5 ) k = mix( k, vec3( 1.0, 0.95, 0.86 ), clamp( vC.r - 1.0, 0.0, 0.8 ) ); if ( mount > 0.5 ) { float g = dot( k, vec3( 0.33, 0.55, 0.12 ) ); k = mix( vC.rgb * g * 1.35, k, 0.12 ); } else k *= min( vC.rgb, vec3( 1.0 ) ); k = mix( k, pow( max( k, vec3( 0.0 ) ), vec3( 0.74 ) ) * 1.06, uPm );
  gl_FragColor = vec4( haze( wash( k, gl_FragCoord.xy, 0.35 ), vW ), 1.0 );
}`, SH = 'varying vec4 vC; void main() { if ( vC.a < 0.5 ) discard; gl_FragColor = vec4( 0.0, 0.0, 0.02, 0.27 * ( 1.0 - uPm * 0.35 ) ); }';
  // a painted weapon: a card that turns round its own long axis, so the painted side is always seen
  const WV = BONES + `
uniform vec4 dim; uniform float hand, flat3; varying vec2 vQ; varying vec3 vW; varying vec4 vC;      // dim: length, width, where it is held, mirrored
void main() {
  grab( int( hand + 0.5 ) ); vec4 o = vec4( 0.0, 0.0, 0.0, 1.0 ); vec3 q = vec3( dot( r0, o ), dot( r1, o ), dot( r2, o ) ), ax = vec3( r0.y, r1.y, r2.y ), fw = vec3( r0.z, r1.z, r2.z ), rt = vec3( r0.x, r1.x, r2.x ); q = turn( q ); ax = normalize( turn( ax ) ); fw = turn( fw ); rt = turn( rt );
  vec3 c = iA.xyz + q * iA.w, sd = flat3 > 0.5 ? rt : cross( ax, normalize( cameraPosition - c ) ); float L = length( sd ); sd = L > 0.12 ? sd / L : normalize( fw + vec3( 1e-4 ) ); if ( flat3 < 0.5 && dot( sd, fw ) < 0.0 ) sd = - sd;
  vW = c + ( ax * ( position.y - dim.z ) * dim.x + sd * position.x * dim.y ) * iA.w + ( flat3 > 0.5 ? fw * 0.05 * iA.w : vec3( 0.0 ) ); vQ = vec2( mix( position.y, 1.0 - position.y, dim.w ), 0.5 - position.x ); vC = iC; vW = tall( vW, iA.y ); gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 );
}`, WF = `
varying vec2 vQ; varying vec3 vW; varying vec4 vC; uniform sampler2D tA; void main() { vec4 t = texture2D( tA, vQ ); if ( t.a < 0.35 || vC.a < 0.5 ) discard; vec3 c = t.rgb * 1.16 + 0.02; c = mix( c, vec3( 1.0, 0.95, 0.86 ), max( vC.r - 1.0, 0.0 ) ); gl_FragColor = vec4( haze( wash( c, gl_FragCoord.xy, 0.3 ), vW ), 1.0 ); }`;
  const V2 = a => new THREE.Vector2(a[0], a[1]);
  class Crew {
    constructor(id, style, cap, o) {
      o = o || {}; const D = this.D = open(BP.figs[id]), tb = bake(D, style); this.cap = cap; this.n = 0; this.group = new THREE.Group(); this.A = new Float32Array(cap * 4); this.B = new Float32Array(cap * 4); this.C = new Float32Array(cap * 4);
      this.at = [this.A, this.B, this.C].map(a => { const b = new THREE.InstancedBufferAttribute(a, 4); b.setUsage(THREE.DynamicDrawUsage); return b; }); this.geos = [];
      const geo = src => { const g = new THREE.InstancedBufferGeometry(); for (const k of ['position', 'normal', 'bn']) if (src.attributes[k]) g.setAttribute(k, src.attributes[k]); g.setIndex(src.index); ['iA', 'iB', 'iC'].forEach((k, i) => g.setAttribute(k, this.at[i])); g.instanceCount = 0; this.geos.push(g); return g; };
      const u = { tB: { value: tb }, tA: { value: BP.tex(D.tex) }, uF: { value: V2(D.uv[0]) }, uS: { value: V2(D.uv[1]) }, uB: { value: V2(D.uv[2]) }, vK: { value: V2(D.v) }, team: { value: new THREE.Color(o.team || 0xffffff) }, ink: { value: 0 }, swell: { value: 0 }, flatY: { value: 0 }, coat: { value: o.coat || 0 }, mount: { value: o.mount ? 1 : 0 } };
      const add = (g, m, ord) => { const x = new THREE.Mesh(g, m); x.frustumCulled = false; x.matrixAutoUpdate = false; x.renderOrder = ord; this.group.add(x); return x; }, body = geo(D.g);
      this.body = add(body, BP.mat(VS, FS, u), 10);
      if (o.line) this.line = add(body, BP.mat(VS, FS, Object.assign({}, u, { ink: { value: 1 }, swell: { value: o.line } }), { side: THREE.BackSide }), 9);
      if (!o.noShadow) this.shade = add(body, BP.mat(VS, SH, Object.assign({}, u, { flatY: { value: 1 } }), { blending: THREE.NormalBlending, depthWrite: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 }), 5);
      const W = o.weapon || []; for (const w of W) { const p = new THREE.BufferGeometry(); p.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); p.setIndex([0, 1, 2, 0, 2, 3]); add(geo(p), BP.mat(WV, WF, { tB: { value: tb }, tA: { value: BP.tex(w.src) }, dim: { value: new THREE.Vector4(w.len, w.len * w.h / w.w, w.grip, w.flip ? 1 : 0) }, hand: { value: w.left ? 12 : 11 }, flat3: { value: w.flat ? 1 : 0 } }, { side: THREE.DoubleSide }), 11); }
    }
    add(x, y, z, yaw, size, r0, r1, m, r, g, b, fade) { const i = this.n; if (i >= this.cap) return; this.n++; const k = i * 4, A = this.A, B = this.B, C = this.C; A[k] = x; A[k + 1] = y; A[k + 2] = z; A[k + 3] = size; B[k] = yaw; B[k + 1] = r0; B[k + 2] = r1; B[k + 3] = m; C[k] = r; C[k + 1] = g; C[k + 2] = b; C[k + 3] = fade; }
    flush() { for (const a of this.at) { a.updateRange.offset = 0; a.updateRange.count = Math.max(4, this.n * 4); a.needsUpdate = true; } for (const g of this.geos) g.instanceCount = this.n; this.group.visible = this.n > 0; }
    dispose() { for (const g of this.geos) g.dispose(); for (const m of this.group.children) m.material.dispose(); }
  }
  BP.Crew = Crew;

  // ---------------------------------------------------------------- who holds what --
  // kind, length (in body heights: larger than life), where it is held, points left in the painting
  const W = (style, len, grip, flip) => ({ style, len, grip, flip: flip || 0 });
  const POLE = (flip, len) => W('pole', len || 1.62, 0.36, flip), BLADE = (flip, len, g) => W('blade', len || 0.92, g || 0.13, flip), STAFF = (flip, len) => W('staff', len || 1.35, 0.42, flip);
  BP.WEAPON = {
    amanikhalika: STAFF(1), amgoka: STAFF(1, 1.15), ardashir: POLE(0, 1.7), bardaisan: W('bow', 1.0, 0.5), caiyan: W('staff', 0.72, 0.5), caocao: BLADE(0, 0.95), dianwei: BLADE(0, 0.92, 0.2), eulpaso: POLE(1, 1.3), fanshiman: BLADE(1, 0.95), fazheng: BLADE(0, 0.72, 0.2), fionn: POLE(0, 1.75), gadarat: POLE(0, 1.6), gogukcheon: POLE(0, 1.5),
    guanping: BLADE(0, 0.98), guanyu: POLE(0, 1.85), himiko: STAFF(0, 0.95), huangquan: BLADE(0, 0.8), huangzhong: W('bow', 1.12, 0.5), huojun: BLADE(1, 0.95, 0.25), huvishka: BLADE(1, 0.85, 0.2), jiangwan: W('staff', 0.42, 0.15, 1), jiangwei: POLE(0, 1.7), jianyong: W('staff', 0.36, 0.7, 1), karikala: POLE(0, 1.65), kartir: STAFF(1, 1.25), kebineng: POLE(0, 1.55), laigong: W('staff', 0.42, 0.6), liuba: W('staff', 0.40, 0.4), liubei: BLADE(0, 0.95),
    lubu: POLE(1, 1.95), machao: POLE(0, 1.8), madai: BLADE(0, 0.95, 0.22), maliang: W('staff', 0.62, 0.85), masu: BLADE(1, 0.85, 0.35), mengda: BLADE(0, 0.95), mifang: BLADE(0, 0.95, 0.26), mizhu: W('staff', 0.55, 0.05), nagarjuna: STAFF(1), pangtong: STAFF(1, 1.3), rudrabhuti: BLADE(1, 1.0, 0.25), sakara: POLE(0, 1.2), severus: BLADE(0, 0.85), shairum: BLADE(0, 0.85), shamoke: BLADE(0, 1.1, 0.25),
    simayi: W('staff', 0.62, 0.12), sunqian: STAFF(1, 1.4), sunquan: BLADE(0, 0.95), trieu: POLE(0, 1.65), waluburg: STAFF(1, 1.3), wangping: POLE(1, 1.25), weiyan: BLADE(0, 1.25, 0.28), wuyi: POLE(1, 1.65), xiahoudun: POLE(0, 1.65), xuci: W('staff', 0.42, 0.4), xujing: STAFF(1, 1.3), xushu: BLADE(1, 1.0, 0.38), yamatotakeru: BLADE(0, 0.92, 0.16), yanyan: POLE(1, 1.65), zenobia: BLADE(0, 0.92), zhangfei: POLE(0, 1.9), zhangliao: POLE(0, 1.8), zhaoyun: POLE(0, 1.8), zhoucang: BLADE(0, 1.15, 0.2), zhugeliang: W('staff', 0.55, 0.12),
  };
  BP.hero = (id, o) => { const w = BP.WEAPON[id], D = BP.figs[id]; o = o || {}; return new Crew(id, (o.ride ? 'ride:' : '') + w.style, 1, Object.assign({ line: 0.0011, weapon: [{ src: D.weap, len: w.len, w: D.w[0], h: D.w[1], grip: w.grip, flip: w.flip, left: w.style === 'bow' }] }, o)); };
  // the men of a people: folk-<set> has eight people, number 4 is the soldier and 5 the guard
  BP.folk = async set => { const k = 'folk-' + set, A = SG.PaintCity; if (!BP.figs[k + '-4']) { await A.file(k); A.extra[k].forEach((d, i) => { d.id = k + '-' + i; d.tex = A.store[k]; BP.figs[d.id] = d; }); } };
  BP.men = (set, who, kind, cap, o) => { const a = BP.arms, w = (k, len, grip, x) => Object.assign({ src: a[k].d, w: a[k].w, h: a[k].h, len, grip }, x), S = { spear: [w('spear', 1.45, 0.38)], sword: [w('sword', 0.66, 0.12)], archer: [w('bow', 0.85, 0.5, { left: 1 })] }[kind]; return new Crew('folk-' + set + '-' + who, (o && o.ride ? 'ride:' : '') + kind, cap, Object.assign({ weapon: S }, o)); };
})();
