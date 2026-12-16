'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 城池视图里的「活物」（SG.CityLife）—— design-v4/CITY-VIEW.md §8

   街上的行人、校场上操练的兵、城门的卫兵、田里与厩里的牲口、水上的船、出入城的车、炊烟、飞鸟。
   全部是实例化网格（每类一次绘制 + 一次墨线），位置每帧由这里推进；影子是一批贴地的圆斑。
   只做装饰：随机数用 SG.SeededRandom，不读也不改任何规则状态。

   new SG.CityLife(scene, { S, tier, seed, color })
     .configure({ streets, doors, gates, roads, drill, stables, fields, smoke, water, crowd, soldiers, herd, heightAt })
     .update(dt, time, night)（night 0–1：入夜后街上人少）· .tris() · .dispose()
   坐标都是场景坐标（x, y, z）= 布局的（x, 0, −z）。
   ========================================================================== */
(function () {
  const SG = window.SG;
  if (!SG || !SG.LP || !SG.CityKit) return;
  const LP = SG.LP, Kit = SG.CityKit;
  const lerp = (a, b, t) => a + (b - a) * t;
  const CAP = { desktop: { people: 64, soldiers: 30, animals: 14, smoke: 40, birds: 9, boats: 3 }, phone: { people: 28, soldiers: 14, animals: 8, smoke: 20, birds: 5, boats: 2 } };
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
  function put(im, i, x, y, z, yaw, sx, sy, sz) { _e.set(0, yaw, 0); _q.setFromEuler(_e); _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy == null ? sx : sy, sz == null ? sx : sz)); im.setMatrixAt(i, _m); }

  class CityLife {
    constructor(scene, o) {
      this.scene = scene; this.o = o; this.S = o.S;
      this.tier = o.tier === 'phone' ? 'phone' : 'desktop';
      const cap = this.cap = CAP[this.tier], S = o.S, phone = this.tier === 'phone';
      this.group = new THREE.Group(); this.group.name = 'city life'; scene.add(this.group);
      this.rnd = SG.SeededRandom((o.seed | 0) ^ 0x5bd1);
      const inkOpts = { distance: [30, 110, 0.35] };
      // 行人：身体吃逐实例颜色，头共用同一批矩阵
      const pg = Kit.person(S);
      this.body = LP.instances(pg.body, cap.people, { tints: true, dynamic: true, castShadow: false, outline: !phone, outlineOpts: inkOpts });
      this.head = LP.instances(pg.head, cap.people, { dynamic: true, castShadow: false, outline: false });
      this.head.instanceMatrix = this.body.instanceMatrix;
      this.soldiers = LP.instances(Kit.soldier(S, o.color || S.accent), cap.soldiers, { dynamic: true, castShadow: false, outline: !phone, outlineOpts: inkOpts });
      const kinds = (S.animals || ['ox']).slice(0, 2);
      this.animalKinds = kinds;
      this.animals = kinds.map(k => LP.instances(Kit.animal(k), cap.animals, { dynamic: true, castShadow: false, outline: !phone, outlineOpts: inkOpts }));
      this.boats = LP.instances(Kit.boat(S), cap.boats, { dynamic: true, castShadow: false, outlineOpts: inkOpts });
      this.blobs = new LP.BlobShadows(cap.people + cap.soldiers + cap.animals * 2 + 2);
      // 炊烟、飞鸟：自带的小材质（半透明 / 纯色），各一次绘制
      this.smokeGeo = new THREE.IcosahedronGeometry(1, 1);      // 细分一次：轮廓是圆的，不是六边形的片
      this.smokeMat = new THREE.MeshBasicMaterial({ color: 0xf2eee6, transparent: true, opacity: 0.34, depthWrite: false, fog: true });
      this.smoke = new THREE.InstancedMesh(this.smokeGeo, this.smokeMat, cap.smoke); this.smoke.count = 0; this.smoke.frustumCulled = false; this.smoke.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const bg = new THREE.BufferGeometry();
      // 细长的两翼 + 一条身子（从上往下看是一只「人」字，不是一块黑瓦片）
      bg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.1, -0.95, 0.12, -0.16, 0, 0, -0.1, 0, 0, 0.1, 0, 0, -0.1, 0.95, 0.12, -0.16, 0, 0, 0.34, -0.07, 0, 0, 0.07, 0, 0, -0.07, 0, 0, 0, 0, -0.36, 0.07, 0, 0], 3));
      this.birdGeo = bg;
      this.birdMat = new THREE.MeshBasicMaterial({ color: 0xf1ede2, side: THREE.DoubleSide, fog: true });
      this.birds = new THREE.InstancedMesh(bg, this.birdMat, cap.birds); this.birds.count = 0; this.birds.frustumCulled = false; this.birds.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (const m of [this.body, this.head, this.soldiers, ...this.animals, this.boats, this.blobs.mesh, this.smoke, this.birds]) { m.frustumCulled = false; this.group.add(m); }
      // 出入城的车（只在桌面档）
      this.cart = null;
      if (!phone) { try { const g = Kit.prop('cart', {}); this.cartGeo = LP.mergeGeometries([{ geo: g.ink }].concat(g.plain ? [{ geo: g.plain }] : [])); this.cart = LP.mesh(this.cartGeo, { castShadow: false, outlineOpts: inkOpts }); this.cart.visible = false; this.group.add(this.cart); } catch (e) { this.cart = null; } }
      this.walkers = []; this.squad = []; this.guards = []; this.herd = []; this.fleet = []; this.puffs = []; this.flock = [];
      this.cfg = null; this.t = 0;
    }

    /** 街网上离 (x, z) 最近的点：{ line, seg, t, x, z }。 */
    _snap(x, z) {
      let best = null, bd = 1e9;
      const L = this.cfg.streets;
      for (let li = 0; li < L.length; li++) for (let i = 0; i + 1 < L[li].length; i++) {
        const a = L[li][i], b = L[li][i + 1], dx = b[0] - a[0], dz = b[1] - a[1], ll = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / ll)), px = a[0] + dx * t, pz = a[1] + dz * t, d = (px - x) * (px - x) + (pz - z) * (pz - z);
        if (d < bd) { bd = d; best = { line: li, seg: i, t, x: px, z: pz }; }
      }
      return best;
    }
    /** 从 A 到 B 的路：门口 → 上街 → 沿街 → 下街 → 门口（两条街之间经它们最近的一对顶点）。 */
    _route(A, B) {
      const pts = [[A.x, A.z]], L = this.cfg.streets;
      if (!L.length) { pts.push([B.x, B.z]); return pts; }
      const a = this._snap(A.x, A.z), b = this._snap(B.x, B.z);
      const side = (this.rnd.nextDouble() - 0.5) * 3.2;
      const along = (li, s0, s1) => {       // 沿折线从参数 s0 到 s1（参数 = 段号 + t）
        const line = L[li]; const out = [];
        if (s1 > s0) for (let i = Math.floor(s0) + 1; i <= Math.floor(s1 - 1e-6); i++) out.push(line[i]);
        else for (let i = Math.ceil(s0) - 1; i >= Math.ceil(s1 + 1e-6); i--) out.push(line[i]);
        return out;
      };
      pts.push([a.x, a.z]);
      if (a.line === b.line) pts.push(...along(a.line, a.seg + a.t, b.seg + b.t));
      else {
        // 换街：找两条折线最近的一对顶点
        let bi = 0, bj = 0, bd = 1e9; const la = L[a.line], lb = L[b.line];
        for (let i = 0; i < la.length; i++) for (let j = 0; j < lb.length; j++) { const d = Math.hypot(la[i][0] - lb[j][0], la[i][1] - lb[j][1]); if (d < bd) { bd = d; bi = i; bj = j; } }
        // 也可能两条街相交在某一段中间：用 B 的落点在 A 街上的投影
        pts.push(...along(a.line, a.seg + a.t, bi)); pts.push(la[bi]); pts.push(lb[bj]); pts.push(...along(b.line, bj, b.seg + b.t));
      }
      pts.push([b.x, b.z]); pts.push([B.x, B.z]);
      // 靠一侧走，别都踩在街心
      for (let i = 1; i < pts.length - 1; i++) { const p = pts[i - 1], n = pts[i + 1], dx = n[0] - p[0], dz = n[1] - p[1], l = Math.hypot(dx, dz) || 1; pts[i] = [pts[i][0] - dz / l * side, pts[i][1] + dx / l * side]; }
      return pts;
    }
    _newTrip(w, first) {
      const D = this.cfg.doors;
      if (D.length < 2) { w.path = null; return; }
      const from = first ? D[this.rnd.next(D.length)] : w.at, pool = this.cfg.busy.length && this.rnd.nextDouble() < 0.6 ? this.cfg.busy : D;
      let to = pool[this.rnd.next(pool.length)], guard = 0;
      while (to === from && guard++ < 6) to = D[this.rnd.next(D.length)];
      w.path = this._route(from, to); w.seg = 0; w.k = 0; w.at = to; w.wait = 0;
      w.x = w.path[0][0]; w.z = w.path[0][1];
      if (first) { // 开场时散在路上
        const n = this.rnd.next(w.path.length - 1); w.seg = n; w.k = this.rnd.nextDouble(); const a = w.path[n], b = w.path[n + 1]; w.x = lerp(a[0], b[0], w.k); w.z = lerp(a[1], b[1], w.k);
      }
    }

    /**
     * 布置。cfg: { streets: [[[x, z]…]], doors: [{ id, x, z, busy }], gates: [{ x, z, yaw }], roads: [{ ax, az, bx, bz }], drill: { x, z, w, d, yaw } | null,
     *   pens: [{ x, z, r, kind }]（厩与田里放牲口的地方）, smoke: [[x, y, z]…], water: { dir: [x, z], shore, sea, y } | null, crowd, soldiers, herd, heightAt }
     */
    configure(cfg) {
      this.cfg = cfg; cfg.busy = cfg.doors.filter(d => d.busy);
      const cap = this.cap, S = this.S, rnd = this.rnd = SG.SeededRandom((this.o.seed | 0) ^ 0x5bd1);
      // 行人
      const n = Math.min(cap.people, cfg.crowd | 0);
      this.walkers = [];
      for (let i = 0; i < n; i++) {
        const w = { speed: 1.0 + rnd.nextDouble() * 0.7, scale: 0.92 + rnd.nextDouble() * 0.16, phase: rnd.nextDouble() * 6.28, tint: S.cloth[rnd.next(S.cloth.length)], yaw: 0, x: 0, z: 0, late: rnd.nextDouble() };
        this._newTrip(w, true);
        if (w.path) this.walkers.push(w);
      }
      for (let i = 0; i < this.walkers.length; i++) { const t = LP.toRGB(this.walkers[i].tint); this.body.instanceColor.setXYZ(i, t[0], t[1], t[2]); }
      this.body.instanceColor.needsUpdate = true;
      // 兵：校场上的方阵 + 城门的卫兵
      this.squad = []; this.guards = [];
      const ns = Math.min(cap.soldiers - 4, cfg.drill ? cfg.soldiers | 0 : 0);
      if (cfg.drill && ns > 0) { const cols = Math.min(ns, ns > 12 ? 6 : 4), rows = Math.ceil(ns / cols); for (let i = 0; i < ns; i++) this.squad.push({ c: (i % cols) - (cols - 1) / 2, r: Math.floor(i / cols) - (rows - 1) / 2 }); }
      for (const g of (cfg.gates || []).slice(0, 2)) for (const sx of [-1, 1]) this.guards.push({ x: g.x + Math.cos(g.yaw) * sx * 3.4 + Math.sin(g.yaw) * (g.t / 2 + 1.6), z: g.z - Math.sin(g.yaw) * sx * 3.4 + Math.cos(g.yaw) * (g.t / 2 + 1.6), yaw: g.yaw });
      // 牲口
      this.herd = [];
      const perKind = [0, 0];
      for (const pen of cfg.pens || []) {
        const ki = Math.max(0, this.animalKinds.indexOf(pen.kind)); const nn = pen.n | 0;
        for (let i = 0; i < nn && perKind[ki] < cap.animals; i++) { const a = rnd.nextDouble() * 6.28, r = Math.sqrt(rnd.nextDouble()) * pen.r; this.herd.push({ kind: ki, i: perKind[ki]++, cx: pen.x, cz: pen.z, r: pen.r, x: pen.x + Math.cos(a) * r, z: pen.z + Math.sin(a) * r, yaw: rnd.nextDouble() * 6.28, tx: 0, tz: 0, wait: rnd.nextDouble() * 6, moving: false, scale: 0.9 + rnd.nextDouble() * 0.2 }); }
      }
      this.perKind = perKind;
      // 船
      this.fleet = [];
      if (cfg.water) for (let i = 0; i < Math.min(cap.boats, cfg.boats | 0); i++) this.fleet.push({ off: (cfg.water.sea ? 14 : 8) + rnd.nextDouble() * (cfg.water.sea ? 30 : 12), t: (rnd.nextDouble() * 2 - 1) * 60, v: (rnd.nextDouble() < 0.5 ? -1 : 1) * (1.2 + rnd.nextDouble()), phase: rnd.nextDouble() * 6 });
      // 炊烟
      this.puffs = [];
      const src = (cfg.smoke || []).slice(0, Math.floor(cap.smoke / 4));
      for (const p of src) for (let k = 0; k < 4; k++) this.puffs.push({ x: p[0], y: p[1], z: p[2], age: k / 4 + rnd.nextDouble() * 0.1, sway: rnd.nextDouble() * 6 });
      // 鸟
      this.flock = [];
      for (let i = 0; i < cap.birds; i++) this.flock.push({ a: rnd.nextDouble() * 6.28, r: 16 + rnd.nextDouble() * 14, h: 15 + rnd.nextDouble() * 6, v: 0.2 + rnd.nextDouble() * 0.06, phase: rnd.nextDouble() * 6 });
      this.flockC = [(rnd.nextDouble() - 0.5) * 50, (rnd.nextDouble() - 0.5) * 50];
      this.cartT = rnd.nextDouble();
      return this;
    }

    update(dt, time, night) {
      const cfg = this.cfg; if (!cfg) return;
      dt = Math.min(dt, 0.1); this.t += dt;
      const hy = cfg.heightAt || (() => 0);
      let nb = 0;
      // ---- 行人 ----
      const W = this.walkers; let shown = 0;
      for (let i = 0; i < W.length; i++) {
        const w = W[i];
        if (w.wait > 0) { w.wait -= dt; if (w.wait <= 0) this._newTrip(w, false); }
        else if (w.path) {
          const a = w.path[w.seg], b = w.path[w.seg + 1];
          if (!b) { w.wait = 1.5 + this.rnd.nextDouble() * 5; }
          else {
            const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 0.01;
            w.k += w.speed * dt / len;
            if (w.k >= 1) { w.k = 0; w.seg++; w.x = b[0]; w.z = b[1]; if (w.seg >= w.path.length - 1) w.wait = 1.5 + this.rnd.nextDouble() * 5; }
            else { w.x = a[0] + dx * w.k; w.z = a[1] + dz * w.k; const yaw = Math.atan2(dx, dz); let d = yaw - w.yaw; while (d > Math.PI) d -= 6.2832; while (d < -Math.PI) d += 6.2832; w.yaw += d * Math.min(1, dt * 8); }
          }
        }
        // 入夜：晚归的人先回家（缩到 0）
        const home = night > 0.5 && w.late < (night - 0.5) * 1.5;
        const walking = w.wait <= 0, bob = walking ? Math.abs(Math.sin(this.t * w.speed * 5.2 + w.phase)) * 0.06 : 0, sc = home ? 0.0001 : w.scale;
        put(this.body, i, w.x, bob, w.z, w.yaw + (walking ? Math.sin(this.t * w.speed * 5.2 + w.phase) * 0.06 : 0), sc);
        if (!home) { this.blobs.set(nb++, w.x, 0.02, w.z, 0.34, 0.34, 0.3); shown++; }
      }
      this.body.count = this.head.count = W.length; this.body.instanceMatrix.needsUpdate = true;
      if (this.body.userData.outline) this.body.userData.outline.count = W.length;
      // ---- 兵 ----
      let ns = 0;
      if (cfg.drill && this.squad.length) {
        const d = cfg.drill, c = Math.cos(d.yaw), s = Math.sin(d.yaw), span = Math.max(0, d.w / 2 - 6), ph = this.t * 0.22, tri = Math.abs(((ph % 2) + 2) % 2 - 1) * 2 - 1, off = tri * span, dir = ((ph % 2) + 2) % 2 < 1 ? 1 : -1;
        for (const m of this.squad) {
          const lx = off + m.c * 1.5, lz = m.r * 1.5 + 0.5, x = d.x + c * lx + s * lz, z = d.z - s * lx + c * lz;
          put(this.soldiers, ns++, x, Math.abs(Math.sin(this.t * 5 + m.c)) * 0.05, z, d.yaw + dir * Math.PI / 2, 1);
          this.blobs.set(nb++, x, 0.03, z, 0.36, 0.36, 0.3);
        }
      }
      for (const g of this.guards) { put(this.soldiers, ns++, g.x, 0, g.z, g.yaw, 1); this.blobs.set(nb++, g.x, 0.03, g.z, 0.36, 0.36, 0.3); }
      LP.commitInstances(this.soldiers, ns);
      // ---- 牲口 ----
      for (const h of this.herd) {
        if (h.moving) {
          const dx = h.tx - h.x, dz = h.tz - h.z, l = Math.hypot(dx, dz);
          if (l < 0.15) { h.moving = false; h.wait = 3 + this.rnd.nextDouble() * 8; }
          else { const v = 0.5 * dt; h.x += dx / l * v; h.z += dz / l * v; const yaw = Math.atan2(dx, dz); let d = yaw - h.yaw; while (d > Math.PI) d -= 6.2832; while (d < -Math.PI) d += 6.2832; h.yaw += d * Math.min(1, dt * 3); }
        } else { h.wait -= dt; if (h.wait <= 0) { const a = this.rnd.nextDouble() * 6.28, r = Math.sqrt(this.rnd.nextDouble()) * h.r; h.tx = h.cx + Math.cos(a) * r; h.tz = h.cz + Math.sin(a) * r; h.moving = true; } }
        put(this.animals[h.kind], h.i, h.x, hy(h.x, -h.z), h.z, h.yaw, h.scale);
        this.blobs.set(nb++, h.x, 0.03, h.z, 0.7, 0.9, 0.3);
      }
      for (let k = 0; k < this.animals.length; k++) LP.commitInstances(this.animals[k], this.perKind ? this.perKind[k] : 0);
      // ---- 车 ----
      if (this.cart) {
        const r = cfg.roads && cfg.roads[0];
        if (!r) this.cart.visible = false;
        else {
          this.cartT = (this.cartT + dt * 0.012) % 1;
          const u = this.cartT < 0.5 ? this.cartT * 2 : 2 - this.cartT * 2, dirv = this.cartT < 0.5 ? 1 : -1, len = Math.min(62, Math.hypot(r.bx - r.ax, r.bz - r.az)), ux = (r.bx - r.ax), uz = (r.bz - r.az), ul = Math.hypot(ux, uz) || 1;
          const x = r.ax + ux / ul * (6 + u * (len - 6)) + uz / ul * 1.1 * dirv, z = r.az + uz / ul * (6 + u * (len - 6)) - ux / ul * 1.1 * dirv;
          this.cart.visible = night < 0.7;
          this.cart.position.set(x, 0, z); this.cart.rotation.y = Math.atan2(ux * dirv, uz * dirv) - Math.PI / 2; this.cart.scale.setScalar(0.85);
          if (this.cart.visible) this.blobs.set(nb++, x, 0.03, z, 1.2, 1.2, 0.3);
        }
      }
      this.blobs.commit(nb);
      // ---- 船 ----
      if (cfg.water && this.fleet.length) {
        const w = cfg.water, dx = w.dir[0], dz = w.dir[1];
        for (let i = 0; i < this.fleet.length; i++) {
          const b = this.fleet[i]; b.t += b.v * dt; if (b.t > 90) b.v = -Math.abs(b.v); if (b.t < -90) b.v = Math.abs(b.v);
          const s = w.shore + b.off, x = dx * s - dz * b.t, z = dz * s + dx * b.t;
          put(this.boats, i, x, w.y + 0.08 + Math.sin(this.t * 1.1 + b.phase) * 0.06, z, this._boatYaw(dx, dz, b.v), 1);
        }
        LP.commitInstances(this.boats, this.fleet.length);
      } else LP.commitInstances(this.boats, 0);
      // ---- 炊烟 ----
      const P = this.puffs;
      for (let i = 0; i < P.length; i++) {
        const p = P[i]; p.age += dt * 0.16; if (p.age > 1) p.age -= 1;
        const a = p.age, s = 0.35 + a * 1.5, fade = a < 0.1 ? a * 10 : 1 - Math.max(0, (a - 0.6) / 0.4);
        put(this.smoke, i, p.x + a * 3.2 + Math.sin(this.t * 0.6 + p.sway) * 0.3 * a, p.y + a * 6.5, p.z + Math.sin(p.sway) * a * 0.8, a * 3, s * Math.max(0.05, fade));
      }
      this.smoke.count = P.length; this.smoke.instanceMatrix.needsUpdate = true;
      this.smokeMat.opacity = 0.34 * (1 - 0.55 * night);
      // ---- 鸟 ----
      const F = this.flock, quiet = night > 0.75;
      for (let i = 0; i < F.length; i++) {
        const b = F[i]; b.a += b.v * dt;
        const x = this.flockC[0] + Math.cos(b.a) * b.r, z = this.flockC[1] + Math.sin(b.a) * b.r, flap = 0.55 + 0.45 * Math.sin(this.t * 7 + b.phase);
        put(this.birds, i, x, b.h + Math.sin(this.t * 0.5 + b.phase) * 1.2, z, -b.a, quiet ? 0.0001 : 0.95, quiet ? 0.0001 : flap * 3, quiet ? 0.0001 : 0.95);
      }
      this.birds.count = F.length; this.birds.instanceMatrix.needsUpdate = true;
      this.shown = shown;
    }
    _boatYaw(dx, dz, v) { const vx = -dz * v, vz = dx * v; return Math.atan2(-vz, vx); }

    tris() { return LP.trisOf(this.group); }
    dispose() {
      this.scene.remove(this.group);
      for (const m of [this.body, this.head, this.soldiers, ...this.animals, this.boats]) { m.dispose && m.dispose(); const o = m.userData.outline; if (o && o.dispose) o.dispose(); }
      this.blobs.dispose();
      this.smoke.dispose(); this.smokeGeo.dispose(); this.smokeMat.dispose();
      this.birds.dispose(); this.birdGeo.dispose(); this.birdMat.dispose();
      if (this.cartGeo) this.cartGeo.dispose();
      this.cfg = null; this.walkers = []; this.herd = [];
    }
  }
  SG.CityLife = CityLife;
})();
