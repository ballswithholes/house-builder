/* ==========================================================================
   js/fight-fx.js — 单挑模式的飞行物与特效（水墨画法，每人各有主题）
     关羽  刀气 blade      ：青龙偃月的一弯月牙刀光，青绿墨色，身后拖着飞白
     诸葛亮 风刃 wind      ：三股旋风夹着白鹤羽（羽扇），越转越快
            地雷火 fire    ：地上先画八卦阵（朱砂），再冲起朱红火舌、墨色焰梢
            八阵图 storm   ：大八卦阵旋转，外卷狂风
     黄忠  箭 arrow        ：真箭（箭杆、铁镞、朱红箭羽）+ 一道墨线
            定军一箭 bigArrow：金羽大箭，金墨长痕，出手一圈冲击
   两发飞行物相撞：墨圈炸开、墨点四溅。
   纹理都在画布上一笔一笔盖印画出（不加载图片）。

   SG.FightFx.make(fight, p)   → 视图 { update(p, t, dt), objs }
   SG.FightFx.burst(fight, x, y, kind)   墨圈（'clash' | 'shot'）
   SG.FightFx.tick(fight, dt)   推进墨圈
   ========================================================================== */
(function () {
  'use strict';
  const SG = window.SG = window.SG || {};
  const INK = '#1E1A19', VERM = '#B8392A';
  let TEX = null;

  function mulberry(seed) { let a = seed >>> 0 || 1; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  // 一笔：沿折线盖印，笔压 r0 → r1；dry：越往笔尾越容易飞白
  function stroke(g, pts, r0, r1, color, dry, R) {
    const seg = []; let len = 0;
    for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); len += d; }
    if (!len) return;
    g.fillStyle = color;
    const n = Math.max(2, Math.ceil(len / 1.1));
    let si = 0, acc = 0;
    for (let k = 0; k <= n; k++) {
      const s = k / n * len;
      while (si < seg.length - 1 && acc + seg[si] < s) { acc += seg[si]; si++; }
      const u = seg[si] ? Math.min(1, (s - acc) / seg[si]) : 0;
      const x = pts[si][0] + (pts[si + 1][0] - pts[si][0]) * u, y = pts[si][1] + (pts[si + 1][1] - pts[si][1]) * u;
      const t = k / n, r = r0 + (r1 - r0) * t;
      if (dry && R() < dry * t) continue;
      g.beginPath(); g.arc(x, y, Math.max(0.35, r * (0.82 + 0.36 * R())), 0, Math.PI * 2); g.fill();
    }
  }
  const curve = (n, fn) => { const out = []; for (let i = 0; i <= n; i++) out.push(fn(i / n)); return out; };
  function tex(c) { const t = new THREE.CanvasTexture(c); t.needsUpdate = true; return t; }

  // ---- 关羽：月牙刀光（朝 +x 飞）
  function texBlade() {
    const c = cv(256, 128), g = c.getContext('2d'), R = mulberry(7);
    // 身后的飞白
    for (let i = 0; i < 9; i++) {
      const y = 64 + (i - 4) * 7.5 + (R() - 0.5) * 3, x1 = 150 - Math.abs(i - 4) * 9, x0 = 18 + R() * 40;
      stroke(g, curve(10, t => [x1 - (x1 - x0) * t, y + Math.sin(t * 3) * 2]), 2.6, 0.4, 'rgba(32,58,46,0.55)', 0.7, R);
    }
    // 青色淡染
    const wash = g.createRadialGradient(150, 64, 4, 150, 64, 62);
    wash.addColorStop(0, 'rgba(70,150,110,0.45)'); wash.addColorStop(1, 'rgba(70,150,110,0)');
    g.fillStyle = wash; g.fillRect(60, 0, 196, 128);
    // 月牙：外弧与内弧
    g.beginPath();
    g.arc(150, 64, 56, -1.32, 1.32, false);
    g.arc(132, 64, 50, 1.2, -1.2, true);
    g.closePath();
    const lg = g.createLinearGradient(150, 0, 208, 0);
    lg.addColorStop(0, 'rgba(126,196,156,0.85)'); lg.addColorStop(0.55, 'rgba(46,125,91,0.95)'); lg.addColorStop(1, 'rgba(20,52,38,1)');
    g.fillStyle = lg; g.fill();
    // 刀口一道浓墨，两头收笔
    const edge = curve(30, t => { const a = -1.32 + 2.64 * t; return [150 + Math.cos(a) * 56, 64 + Math.sin(a) * 56]; });
    stroke(g, edge.slice(0, 16), 1.2, 4.6, INK, 0, R); stroke(g, edge.slice(15), 4.6, 1.0, INK, 0.25, R);
    // 刀光里的高光
    stroke(g, curve(14, t => { const a = -0.9 + 1.8 * t; return [150 + Math.cos(a) * 44, 64 + Math.sin(a) * 44]; }), 1.6, 0.5, 'rgba(240,250,240,0.8)', 0.3, R);
    return tex(c);
  }
  // ---- 诸葛亮：旋风夹鹤羽
  function feather(g, x, y, ang, L, R) {
    g.save(); g.translate(x, y); g.rotate(ang);
    g.beginPath(); g.moveTo(-L / 2, 0); g.quadraticCurveTo(-L * 0.1, -L * 0.2, L / 2, -1); g.quadraticCurveTo(-L * 0.05, L * 0.16, -L / 2, 0); g.closePath();
    g.fillStyle = '#F8F4EA'; g.fill(); g.lineWidth = 1.6; g.strokeStyle = INK; g.stroke();
    g.lineWidth = 1.1; g.beginPath(); g.moveTo(-L / 2 - 4, 0.5); g.lineTo(L / 2, -1); g.stroke();
    g.lineWidth = 0.7; g.strokeStyle = 'rgba(30,26,25,0.55)';
    for (let i = 1; i < 6; i++) { const u = -L / 2 + L * i / 6; g.beginPath(); g.moveTo(u, 0); g.lineTo(u + 5, -L * 0.13 + R() * 2); g.moveTo(u, 0); g.lineTo(u + 5, L * 0.1 - R() * 2); g.stroke(); }
    g.restore();
  }
  function texWind() {
    const c = cv(256, 256), g = c.getContext('2d'), R = mulberry(19);
    const wash = g.createRadialGradient(128, 128, 6, 128, 128, 118);
    wash.addColorStop(0, 'rgba(120,150,175,0.35)'); wash.addColorStop(1, 'rgba(120,150,175,0)');
    g.fillStyle = wash; g.fillRect(0, 0, 256, 256);
    for (let k = 0; k < 3; k++) {
      const arm = curve(60, t => { const a = k * 2.094 + t * 3.4, r = 10 + t * 104; return [128 + Math.cos(a) * r, 128 + Math.sin(a) * r]; });
      stroke(g, arm, 13, 1.4, 'rgba(60,80,98,0.55)', 0.4, R);
      stroke(g, arm, 5, 0.6, 'rgba(30,26,25,0.95)', 0.3, R);
    }
    for (let k = 0; k < 3; k++) { const a = k * 2.094 + 0.62 * 3.4, r = 10 + 0.62 * 104; feather(g, 128 + Math.cos(a) * r, 128 + Math.sin(a) * r, a + Math.PI / 2 + 0.2, 64, R); }
    stroke(g, curve(20, t => [128 + Math.cos(t * 6) * t * 12, 128 + Math.sin(t * 6) * t * 12]), 3, 1, INK, 0, R);
    return tex(c);
  }
  // ---- 八卦阵（朱砂）
  const TRI = ['111', '110', '101', '100', '011', '010', '001', '000'];
  function texSigil() {
    const c = cv(256, 256), g = c.getContext('2d'), R = mulberry(31), C = 128;
    const oct = (r, rot) => curve(8, t => { const a = rot + t * Math.PI * 2; return [C + Math.cos(a) * r, C + Math.sin(a) * r]; });
    g.fillStyle = 'rgba(184,57,42,0.10)'; g.beginPath(); oct(112, Math.PI / 8).forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.fill();
    stroke(g, oct(112, Math.PI / 8), 4.2, 3.0, VERM, 0.12, R);
    stroke(g, oct(80, Math.PI / 8), 2.2, 1.6, VERM, 0.1, R);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux;
      for (let b = 0; b < 3; b++) {
        const r = 88 + b * 7, hw = 15, solid = TRI[i][b] === '1';
        const seg = (s0, s1) => stroke(g, [[C + ux * r + vx * s0, C + uy * r + vy * s0], [C + ux * r + vx * s1, C + uy * r + vy * s1]], 2.4, 2.0, INK, 0.05, R);
        if (solid) seg(-hw, hw); else { seg(-hw, -4); seg(4, hw); }
      }
    }
    // 太极
    const r = 32;
    g.beginPath(); g.arc(C, C, r, 0, Math.PI * 2); g.fillStyle = '#F3EBD9'; g.fill();
    g.beginPath(); g.arc(C, C, r, -Math.PI / 2, Math.PI / 2, false); g.arc(C, C + r / 2, r / 2, Math.PI / 2, Math.PI * 1.5, false); g.arc(C, C - r / 2, r / 2, Math.PI / 2, -Math.PI / 2, true); g.fillStyle = INK; g.fill();
    g.beginPath(); g.arc(C, C - r / 2, 4.5, 0, Math.PI * 2); g.fillStyle = INK; g.fill();
    g.beginPath(); g.arc(C, C + r / 2, 4.5, 0, Math.PI * 2); g.fillStyle = '#F3EBD9'; g.fill();
    stroke(g, curve(40, t => [C + Math.cos(t * Math.PI * 2) * r, C + Math.sin(t * Math.PI * 2) * r]), 2.2, 1.6, INK, 0.08, R);
    return tex(c);
  }
  // ---- 火舌：朱红、橙心、墨色焰梢（两张交替）
  function texFlame(seed) {
    const c = cv(128, 256), g = c.getContext('2d'), R = mulberry(seed);
    const tongue = (x0, h, w0, sway, col, r1) => curve(24, t => [x0 + Math.sin(t * 3.2 + sway) * 14 * t + sway * 4 * t * t, 252 - h * t]);
    const T = [];
    for (let i = 0; i < 7; i++) T.push({ x: 26 + R() * 76, h: 110 + R() * 136, w: 13 + R() * 13, s: (R() - 0.5) * 3 });
    T.sort((a, b) => b.h - a.h);
    for (const q of T) stroke(g, tongue(q.x, q.h, q.w, q.s), q.w, 0.8, 'rgba(200,64,42,0.92)', 0.15, R);
    for (const q of T) stroke(g, tongue(q.x, q.h * 0.72, q.w, q.s).slice(0, 20), q.w * 0.55, 0.6, 'rgba(240,140,58,0.95)', 0.1, R);
    for (const q of T) { const p = tongue(q.x, q.h, q.w, q.s); stroke(g, p.slice(14), 2.2, 0.4, INK, 0.3, R); }
    for (let i = 0; i < 3; i++) { const x = 30 + R() * 68; stroke(g, curve(16, t => [x + Math.sin(t * 5 + i) * 10, 70 - t * 64]), 3, 0.5, 'rgba(30,26,25,0.45)', 0.5, R); }
    return tex(c);
  }
  // ---- 一道墨痕（右端浓、左端收）
  function texStreak(col) {
    const c = cv(256, 32), g = c.getContext('2d'), R = mulberry(43);
    stroke(g, curve(30, t => [250 - t * 246, 16 + Math.sin(t * 4) * 1.5]), 5.5, 0.4, col, 0.55, R);
    for (let i = 0; i < 3; i++) stroke(g, curve(20, t => [240 - t * (150 + R() * 80), 16 + (i - 1) * 5]), 1.2, 0.3, col, 0.7, R);
    return tex(c);
  }
  // ---- 一个墨圈（圆相）
  function texRing() {
    const c = cv(128, 128), g = c.getContext('2d'), R = mulberry(53);
    stroke(g, curve(60, t => { const a = -1.9 + t * 5.9; return [64 + Math.cos(a) * 50, 64 + Math.sin(a) * 50]; }), 7.5, 1.4, INK, 0.35, R);
    return tex(c);
  }
  function textures() {
    if (TEX) return TEX;
    TEX = { blade: texBlade(), wind: texWind(), sigil: texSigil(), flameA: texFlame(61), flameB: texFlame(67), streak: texStreak('rgba(30,26,25,0.8)'), gold: texStreak('rgba(201,162,74,0.95)'), ring: texRing() };
    return TEX;
  }

  const plane = (() => { let G = null; return () => G || (G = new THREE.PlaneGeometry(1, 1)); })();
  function quad(map, opacity) {
    return new THREE.Mesh(plane(), new THREE.MeshBasicMaterial({ map, transparent: true, opacity: opacity == null ? 1 : opacity, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  }
  let ARROW = null;
  function arrowParts() {
    if (ARROW) return ARROW;
    const shaft = new THREE.CylinderGeometry(0.011, 0.011, 0.86, 6); shaft.rotateZ(Math.PI / 2);
    const head = new THREE.ConeGeometry(0.03, 0.11, 6); head.rotateZ(-Math.PI / 2); head.translate(0.48, 0, 0);
    const fl = new THREE.Shape(); fl.moveTo(0, 0); fl.lineTo(-0.16, 0); fl.lineTo(-0.2, 0.055); fl.lineTo(-0.05, 0.02); fl.closePath();
    const fletch = new THREE.ShapeGeometry(fl); fletch.translate(-0.25, 0.004, 0);
    ARROW = { shaft, head, fletch };
    return ARROW;
  }
  function makeArrow(big) {
    const P = arrowParts(), g = new THREE.Group();
    const mb = c => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide });
    g.add(new THREE.Mesh(P.shaft, mb(big ? 0x6b4a22 : 0x7a5a32)));
    g.add(new THREE.Mesh(P.head, mb(0x2a2624)));
    const f1 = new THREE.Mesh(P.fletch, mb(big ? 0xc9a24a : 0xb8392a)), f2 = f1.clone(); f2.scale.y = -1;
    const f3 = f1.clone(); f3.rotation.x = Math.PI / 2;
    g.add(f1, f2, f3);
    const tr = quad(big ? textures().gold : textures().streak, big ? 0.95 : 0.75);
    tr.scale.set(big ? 3.2 : 1.6, big ? 0.34 : 0.12, 1); tr.position.set(big ? -1.6 : -0.82, 0, -0.01);
    g.add(tr);
    if (big) { const tr2 = quad(textures().streak, 0.8); tr2.scale.set(2.4, 0.2, 1); tr2.position.set(-1.1, 0.02, -0.02); g.add(tr2); }
    g.scale.setScalar(big ? 2.1 : 1.15);
    return g;
  }

  function make(fight, p) {
    const T = textures(), scene = fight.scene, dir = Math.sign(p.vx) || 1;
    const objs = [], add = o => { scene.add(o); objs.push(o); return o; };
    let update;
    if (p.kind === 'pillar') {
      const mark = add(quad(T.sigil, 0.9)); mark.rotation.x = -Math.PI / 2;
      const s = p.w * 4.2; mark.scale.set(s, s, 1);
      const fa = add(quad(T.flameA)), fb = add(quad(T.flameB));
      fa.visible = fb.visible = false;
      update = (p, t, dt) => {
        const on = p.t >= p.delay, k = on ? Math.min(1, (p.t - p.delay) / 4) : 0;
        mark.position.set(p.x, 0.03, 0.15); mark.rotation.z += dt * (on ? 4 : 1.2);
        mark.material.opacity = on ? Math.max(0, 0.9 - (p.t - p.delay) / p.act) : 0.45 + 0.4 * Math.abs(Math.sin(t * 9));
        const flip = (Math.floor(t * 20) & 1) === 0, H = p.hgt * k * 1.12;
        for (const [m, vis] of [[fa, flip], [fb, !flip]]) {
          m.visible = on && vis; m.scale.set(p.w * 2.7 * (0.92 + 0.16 * Math.random()), Math.max(0.01, H), 1); m.position.set(p.x, H / 2, 0.22);
          m.material.opacity = on ? Math.min(1, 1.6 - (p.t - p.delay) / p.act) : 0;
        }
        if (on && Math.random() < 0.5) fight.spark(p.x + (Math.random() - 0.5) * p.w, Math.random() * p.hgt, '#c8402a', 1, 1.4);
      };
    } else if (p.fx === 'arrow' || p.fx === 'bigArrow') {
      const big = p.fx === 'bigArrow', a = add(makeArrow(big));
      update = (p) => { a.position.set(p.x, p.y, 0.25); a.rotation.z = Math.atan2(p.vy, p.vx); };
      if (big) burst(fight, p.x, p.y, 'shot');
    } else if (p.fx === 'blade') {
      const b = add(quad(T.blade)), sw = 1.7, sh = 1.15;
      update = (p, t) => {
        b.position.set(p.x - dir * 0.35, p.y + 0.02 * Math.sin(t * 30), 0.25);
        const k = 1 + 0.06 * Math.sin(t * 40); b.scale.set(dir * sw * k, sh * k, 1);
        if (Math.random() < 0.25) fight.splat(p.x - dir * 0.5, Math.max(0.05, p.y - 0.4), 1);
      };
    } else if (p.fx === 'storm') {
      const s = add(quad(T.sigil, 0.85)), w1 = add(quad(T.wind, 0.95)), w2 = add(quad(T.wind, 0.6));
      update = (p, t, dt) => {
        s.position.set(p.x, p.y, 0.2); s.scale.set(1.9, 1.9, 1); s.rotation.z += dt * 1.6 * dir;
        w1.position.set(p.x, p.y, 0.24); w1.scale.set(2.5, 2.3, 1); w1.rotation.z -= dt * 7 * dir;
        w2.position.set(p.x - dir * 0.3, p.y + 0.1, 0.23); w2.scale.set(3.1, 2.7, 1); w2.rotation.z -= dt * 4 * dir;
        if (Math.random() < 0.5) fight.splat(p.x + (Math.random() - 0.5) * 1.4, p.y + (Math.random() - 0.5) * 1.4, 1);
      };
    } else {
      // 风刃（以及没有专门画法的飞行物）
      const w = add(quad(T.wind)), tr = add(quad(T.streak, 0.55));
      update = (p, t, dt) => {
        w.position.set(p.x, p.y, 0.25); w.scale.set(1.05, 0.95, 1); w.rotation.z -= dt * 12 * dir;
        tr.position.set(p.x - dir * 0.75, p.y - 0.04, 0.22); tr.scale.set(dir * 1.3, 0.28, 1);
      };
    }
    return { objs, update };
  }
  function dispose(fight, pv) {
    for (const o of pv.objs) {
      fight.scene.remove(o);
      o.traverse(m => { if (m.material) m.material.dispose(); });
    }
  }
  // 墨圈：两发相撞 / 大箭出手
  function burst(fight, x, y, kind) {
    const T = textures(), m = quad(T.ring, 0.95);
    m.position.set(x, y, 0.3); m.rotation.z = Math.random() * 6.28;
    fight.scene.add(m);
    (fight._fx || (fight._fx = [])).push({ m, t: 0, life: kind === 'shot' ? 0.3 : 0.45, s0: kind === 'shot' ? 0.4 : 0.7, s1: kind === 'shot' ? 2.0 : 2.4 });
    if (kind === 'clash') { fight.splat(x, y, 12); fight.spark(x, y, '#ffffff', 8, 2.2); }
  }
  function tick(fight, dt) {
    const L = fight._fx; if (!L) return;
    for (let i = L.length - 1; i >= 0; i--) {
      const e = L[i]; e.t += dt / e.life;
      const s = e.s0 + (e.s1 - e.s0) * Math.sqrt(Math.min(1, e.t));
      if (e.keepAspect) e.m.scale.set(e.keepAspect[0] * s, e.keepAspect[1] * s, 1); else e.m.scale.set(s, s, 1);
      e.m.material.opacity = 0.95 * Math.max(0, 1 - e.t * e.t);
      if (e.t >= 1) { fight.scene.remove(e.m); e.m.material.dispose(); L.splice(i, 1); }
    }
  }
  function clear(fight) { for (const e of fight._fx || []) { fight.scene.remove(e.m); e.m.material.dispose(); } fight._fx = []; }


  // ---- 挥砍的刀光（一弯浓墨，两头收笔；中间一层主题色淡染）——街机式的「刀光贴图」
  function texSlash(wash) {
    const c = cv(256, 256), g = c.getContext('2d'), R = mulberry(71);
    const arc = (r, a0, a1) => curve(40, t => { const a = a0 + (a1 - a0) * t; return [128 + Math.cos(a) * r, 128 + Math.sin(a) * r]; });
    g.globalAlpha = 0.5; stroke(g, arc(94, -2.4, 0.5), 3, 14, wash, 0.25, R); g.globalAlpha = 1;
    const main = arc(104, -2.5, 0.55);
    stroke(g, main.slice(0, 26), 1, 7, INK, 0.1, R); stroke(g, main.slice(25), 7, 1.5, INK, 0.3, R);
    for (let i = 0; i < 5; i++) stroke(g, arc(78 - i * 7, -2.2 + i * 0.12, 0.3 - i * 0.05), 2.2, 0.4, 'rgba(30,26,25,0.55)', 0.6, R);
    return tex(c);
  }
  // ---- 命中的墨花（放射的笔触 + 墨团）；朱砂版给破招 / 反击
  function texStar(col, seed) {
    const c = cv(256, 256), g = c.getContext('2d'), R = mulberry(seed);
    for (let i = 0; i < 11; i++) {
      const a = i / 11 * Math.PI * 2 + (R() - 0.5) * 0.4, L = 70 + R() * 50;
      stroke(g, curve(12, t => [128 + Math.cos(a) * (14 + L * t), 128 + Math.sin(a) * (14 + L * t)]), 9 + R() * 5, 0.6, col, 0.35, R);
    }
    g.fillStyle = col; g.beginPath(); g.arc(128, 128, 26, 0, Math.PI * 2); g.fill();
    for (let i = 0; i < 9; i++) { const a = R() * 6.28, d = 60 + R() * 60; g.beginPath(); g.arc(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 2 + R() * 6, 0, 6.28); g.fill(); }
    g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(128, 128, 12, 0, 6.28); g.fill(); g.globalCompositeOperation = 'source-over';
    return tex(c);
  }
  const slashTex = {};
  function slashTexOf(wash) { return slashTex[wash] || (slashTex[wash] = texSlash(wash)); }
  let STAR = null;
  function stars() { return STAR || (STAR = { ink: texStar('rgba(30,26,25,0.95)', 81), red: texStar('rgba(184,57,42,0.95)', 83), guard: texRing() }); }
  function push(fight, m, life, s0, s1, extra) {
    fight.scene.add(m);
    (fight._fx || (fight._fx = [])).push(Object.assign({ m, t: 0, life, s0, s1 }, extra || {}));
  }
  // 刀光：以出手的人肩部为圆心、伸手距离为半径画一弯（上撩翻转、下劈更陡、贴地或平刺压扁）
  function slash(fight, f, box, opt) {
    opt = opt || {};
    const m = quad(slashTexOf(opt.wash || 'rgba(120,130,140,0.6)'), 0.8);
    const k = f.size || 1, low = box[3] < 0.8;
    const cx = f.x + f.face * 0.15, cy = (f.y || 0) + (low ? 0.55 : 1.15 * k);
    const R = Math.min(1.7, Math.max(0.55, Math.hypot((box[0] + box[2]) / 2 - cx, (box[1] + box[3]) / 2 - cy) * 1.05));
    const S = R * 2.46;
    let sy = S, rot = 0;
    if (opt.kind === 'rise') { sy = -S; rot = -0.15; }
    else if (opt.kind === 'down') rot = -0.4;
    else if (low || box[3] - box[1] < 0.8) sy = S * 0.5;
    m.position.set(cx, cy, 0.35);
    m.rotation.z = rot * f.face;
    m.scale.set(S * f.face, sy, 1);
    push(fight, m, opt.life || 0.24, 1, 1.06, { keepAspect: [S * f.face, sy] });
  }
  function impact(fight, x, y, opt) {
    opt = opt || {};
    const S = stars(), m = quad(opt.guard ? S.guard : opt.red ? S.red : S.ink, 0.95);
    m.position.set(x, y, 0.4); m.rotation.z = Math.random() * 6.28;
    const k = opt.big ? 1.5 : 1;
    push(fight, m, opt.guard ? 0.2 : 0.3, 0.45 * k, (opt.guard ? 0.9 : 1.15) * k);
  }

  SG.FightFx = { make, dispose, burst, tick, clear, textures, slash, impact };
})();
