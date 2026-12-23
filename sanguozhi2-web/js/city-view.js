'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 城池视图「入城」（SG.CityView）—— design-v4/CITY-VIEW.md

   依赖 js/city-layout.js（阶段与布局）、js/city-kit.js（建模）、js/city-life.js（行人牲口）、js/lowpoly.js、js/art.js（SG.Gfx）。
   一座城 = 一个独立的 THREE.Scene（SG.Gfx.pushScreen）：地形、城墙、十几座官民建筑、民居、田、树、人；建筑的阶段全部由城的
   当前数值推出（不存任何新字段），数值过了门槛，建筑当场换成下一阶并庆祝一下。

   SG.CityView.open(city) → Promise（画面推上去就返回，不等关闭）· close() · isOpen(city?) · canBuild(city) · toggle(city)
   SG.CityView.Scene     城的三维场景（tests/city-view.html 也用它）：new Scene({ ctx, tier, hour }) .buildAll() / .steps()
                         .refresh(ctx) → 升阶列表 · .update(dt, camera) · .pick(ray) · .anchor(id) · .select(id) · .dispose()
   SG.CityView.Camera    §10 的镜头：拖动平移（带惯性）、滚轮 / 双指缩放、右键 / 双指旋转、QE 转、RF 俯仰、WASD、Home、闲置慢转
   SG.CityView.info(scene, id) → 信息签的内容
   ========================================================================== */
(function () {
  const SG = window.SG;
  if (!SG || !SG.LP || !SG.CityKit || !SG.CityLayout || !SG.CityLife) return;
  const LP = SG.LP, Kit = SG.CityKit, CL = SG.CityLayout;
  const D2R = Math.PI / 180;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const INK = { distance: [45, 160, 0.4] };
  const hsh = s => CL.hash(String(s)) | 0;
  const h01 = (a, b) => { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const TILE_HALF = 3.8;
  const mat4 = (x, z, rotDeg, y, sc) => { const m = new THREE.Matrix4().makeRotationY((rotDeg || 0) * D2R); if (sc && sc !== 1) m.scale(new THREE.Vector3(sc, sc, sc)); return m.setPosition(x, y || 0, -z); };
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const CIVIC = ['palace', 'market', 'shop', 'granary', 'workshop', 'barracks', 'drill', 'stables', 'academy', 'temple', 'tavern', 'treasury', 'harbour'];
  const PROJ_ZH = { irrigation: '水利', tuntian: '屯田', market: '市门', roads: '驿亭', academy: '碑亭', drill: '鼓楼', walls: '瓮城', temple: '钟亭', granary: '常平仓', forge: '高炉', harbour: '灯塔', beacons: '烽燧', wonder: '奇观' };

  // ====================================================================== 场景 ==
  class CityScene {
    /** o: { ctx（SG.CityLayout.ctxFor 的结果，或同形的对象）, tier: 'desktop' | 'phone', hour, stages（缺省按 ctx 算） } */
    constructor(o) {
      const ctx = this.ctx = o.ctx, c = ctx.c;
      this.tier = o.tier === 'phone' ? 'phone' : 'desktop';
      this.key = c.key || c.name || 'city'; this.seed = hsh(this.key) & 0x7fffffff;
      this.family = ctx.family; this.S = Kit.style(ctx.family, ctx.skin);
      this.lm = CL.LANDMARKS[c.key] || null;
      this.layout = CL.layout(this.family, { key: this.key, waterSide: ctx.waterSide, coastal: ctx.coastal, river: ctx.river });
      this.counts = CL.counts(this.tier);
      this.stages = o.stages || CL.stages(ctx);
      this.level = CL.cityLevel(this.stages);
      this.projects = (ctx.projects || []).slice(); this.building = ctx.building || null; this.free = ctx.free | 0;
      this.color = ctx.color || this.S.accent;
      const scene = this.scene = new THREE.Scene(), fog = new THREE.Color(this.S.fog);
      scene.background = fog.clone(); scene.fog = new THREE.Fog(fog.clone(), 130, 560);
      this.root = new THREE.Group(); this.root.name = 'city'; scene.add(this.root);
      const fc = LP.toRGB(this.S.fog);
      this.mood = new LP.Mood(scene, { center: [0, 0, 0], extent: 88, shadow: true, shadowSize: this.tier === 'phone' ? 1024 : 2048, shadowStrength: 0.62, fog: { base: fc, background: true }, fogMax: 0.82, maxLamps: this.tier === 'phone' ? 4 : 8 });
      this.hour = o.hour != null ? o.hour : 10; this.mood.set(this.hour);
      this.parts = {}; this.mesh = {}; this.extra = []; this.sites = {}; this.lampRecs = []; this.fx = []; this.anim = []; this.pickBoxes = [];
      this.life = null; this.selected = null; this.t = 0; this.buildMs = 0; this.built = false;
    }

    // ---------------------------------------------------------------- 小工具 --
    _add(name, mesh) { this._drop(name); this.mesh[name] = mesh; mesh.name = 'city ' + name; this.root.add(mesh); return mesh; }
    _drop(name) { const m = this.mesh[name]; if (!m) return; this.root.remove(m); if (m.geometry) m.geometry.dispose(); this.mesh[name] = null; if (this.sel && this.sel.userData.of === name) this._clearSel(); }
    _scenePt(p, m) { const v = new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(m); return [v.x, v.y, v.z]; }
    _streetDir(x, z) {        // 布局坐标里指向最近的街的方向 → 朝向（0 = 朝南）
      let bd = 1e9, dx = 0, dz = -1;
      for (const line of this.layout.streets) for (let i = 0; i + 1 < line.length; i++) {
        const a = line[i], b = line[i + 1], ex = b[0] - a[0], ez = b[1] - a[1], ll = ex * ex + ez * ez || 1, t = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / ll, 0, 1), px = a[0] + ex * t - x, pz = a[1] + ez * t - z, d = px * px + pz * pz;
        if (d < bd) { bd = d; dx = px; dz = pz; }
      }
      return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 90 : 270) : (dz > 0 ? 180 : 0);
    }

    // ---------------------------------------------------------------- 营建的落位 --
    _computeSites() {
      const L = this.layout, want = this.projects.slice();
      if (this.building && want.indexOf(this.building) < 0) want.push(this.building);
      const loc = (b, lx, lz) => { const a = b.rot * D2R; return [b.x + lx * Math.cos(a) + lz * Math.sin(a), b.z + lx * Math.sin(a) - lz * Math.cos(a)]; };
      const sites = {}, lotKey = p => p[0] + ',' + p[1], lotSet = new Set(L.lots.map(lotKey)), usedLots = new Set(), usedTiles = new Set();
      const rects = L.buildings.map(b => CL.aabb(b)).concat([CL.aabb(L.landmarkSlot), CL.aabb(L.cottage)]);
      const free = (x, z, r) => Math.abs(x) < 74 - r && Math.abs(z) < 74 - r && !CL.insideWalls(L.walls, x, z, -(r + 5)) && !rects.some(q => x + r > q.x0 && x - r < q.x1 && z + r > q.z0 && z - r < q.z1) &&
        !(L.waterSide && L.water && (x * CL.SIDE_VEC[L.waterSide][0] + z * CL.SIDE_VEC[L.waterSide][1]) > L.shore - r - 3) && !L.walls.gates.some(g => { const v = CL.SIDE_VEC[g.side]; return Math.abs((x - g.x) * v[1] - (z - g.z) * v[0]) < r + 3 && (x - g.x) * v[0] + (z - g.z) * v[1] > -2; });
      const tileNear = (x, z, skip) => { let best = -1, bd = 1e9; for (let i = 0; i < L.tiles.length; i++) { if (usedTiles.has(i) || i < skip) continue; const d = Math.hypot(L.tiles[i][0] - x, L.tiles[i][1] - z); if (d < bd) { bd = d; best = i; } } return best; };
      for (const pid of want) {
        const an = CL.PROJECT_ANCHOR[pid], b = L.buildings.find(q => q.id === an);
        let s = null;
        if (pid === 'walls') s = { gate: 0 };
        else if (an === 'gate') { const g = L.walls.gates[0], v = CL.SIDE_VEC[g.side], px = -v[1], pz = v[0]; s = { x: g.x + v[0] * 17 + px * 8.5, z: g.z + v[1] * 17 + pz * 8.5, rot: (Math.round(Math.atan2(-px, pz) / D2R) + 360) % 360 }; }
        else if (an === 'landmark') { const q = L.landmarkSlot; s = this.lm ? { x: -q.x, z: q.z, rot: q.rot, alt: true } : { x: q.x, z: q.z, rot: q.rot }; if (this.lm && !free(s.x, s.z, 8)) { const i = tileNear(s.x, s.z, 0); if (i >= 0) { usedTiles.add(i); s = { x: L.tiles[i][0], z: L.tiles[i][1], rot: 0, sc: 0.5 }; } } }
        else if (an === 'field' || an === 'farms' || !b) { const i = an === 'farms' ? Math.min(2, L.tiles.length - 1) : tileNear(L.cottage.x * -0.9, L.cottage.z * 0.9, 6); if (i >= 0 && !usedTiles.has(i)) { usedTiles.add(i); s = { x: L.tiles[i][0], z: L.tiles[i][1], rot: 0, sc: pid === 'tuntian' ? 0.6 : 1 }; } }
        else if (an === 'harbour') { const q = loc(b, -(b.w / 2 + 4), 0); s = { x: q[0], z: q[1], rot: b.rot }; }
        else if (b.inside) {
          // 城里：离依附的建筑最近的 2 × 2 屋基
          let best = null, bd = 1e9;
          for (const p of L.lots) { const q = [[p[0], p[1]], [p[0] + 5, p[1]], [p[0], p[1] + 5], [p[0] + 5, p[1] + 5]]; if (!q.every(t => lotSet.has(lotKey(t)) && !usedLots.has(lotKey(t)))) continue; const d = Math.hypot(p[0] + 2.5 - b.x, p[1] + 2.5 - b.z); if (d < bd) { bd = d; best = q; } }
          if (best) { best.forEach(t => usedLots.add(lotKey(t))); s = { x: best[0][0] + 2.5, z: best[0][1] + 2.5, rot: this._streetDir(best[0][0] + 2.5, best[0][1] + 2.5), sc: 0.9 }; }
          else { let p1 = null; bd = 1e9; for (const p of L.lots) { if (usedLots.has(lotKey(p))) continue; const d = Math.hypot(p[0] - b.x, p[1] - b.z); if (d < bd) { bd = d; p1 = p; } } if (p1) { usedLots.add(lotKey(p1)); s = { x: p1[0], z: p1[1], rot: this._streetDir(p1[0], p1[1]), sc: 0.5 }; } }
        } else {
          // 城外：挨着依附的建筑找一块空地
          const r = 6;
          for (const [lx, lz] of [[b.w / 2 + r + 1.5, 0], [-(b.w / 2 + r + 1.5), 0], [0, -(b.d / 2 + r + 1.5)], [b.w / 2 + r + 1.5, b.d / 2 + r], [-(b.w / 2 + r + 1.5), b.d / 2 + r]]) {
            const q = loc(b, lx, lz), x = q[0], z = q[1];
            if (free(x, z, r) && !Object.keys(sites).some(k => sites[k].x != null && Math.hypot(sites[k].x - x, sites[k].z - z) < 13)) { s = { x, z, rot: b.rot }; break; }
          }
          if (!s) { const i = tileNear(b.x, b.z, 4); if (i >= 0) { usedTiles.add(i); s = { x: L.tiles[i][0], z: L.tiles[i][1], rot: b.rot, sc: 0.6 }; } }
        }
        if (s) sites[pid] = s;
      }
      // 城外的营建压到的田块让出来
      for (const k of Object.keys(sites)) { const s = sites[k]; if (s.x == null || CL.insideWalls(L.walls, s.x, s.z, 0)) continue; for (let i = 0; i < L.tiles.length; i++) if (Math.abs(L.tiles[i][0] - s.x) < 9 && Math.abs(L.tiles[i][1] - s.z) < 9) usedTiles.add(i); }
      this.sites = sites; this.usedLots = usedLots; this.usedTiles = usedTiles;
      this.lots = L.lots.filter(p => !usedLots.has(lotKey(p)));
      // 护城河要占的那一圈不种田（按最高阶的河宽留，免得河挖出来时田块换位置）
      const reach = Kit.moatReach(this.S, L.walls), W = L.walls, rectW = CL.isRect(W.shape);
      const inMoat = p => reach > 0 && (rectW ? Math.max(Math.abs(p[0]) - W.rx, Math.abs(p[1]) - W.rz) : Math.hypot(p[0], p[1]) * (1 - 1 / Math.max(1e-6, Math.hypot(p[0] / W.rx, p[1] / W.rz)))) - TILE_HALF < reach;
      this.tiles = L.tiles.filter((p, i) => !usedTiles.has(i) && !inMoat(p));
    }

    // ---------------------------------------------------------------- 各部分 --
    _buildTerrain() {
      const T = this.terrain = Kit.terrain(this.S, this.layout, { seed: this.seed, level: this.level, roads: this.projects.indexOf('roads') >= 0 });
      this._add('ground', LP.mesh(T.ground, { outline: false, castShadow: false }));
      this._add('paving', LP.mesh(T.paving, { outline: false, castShadow: false, polygonOffset: -1 }));
      if (T.water) this._add('water', LP.mesh(T.water, { outline: false, castShadow: false, receiveShadow: false }));
      const bd = this._add('backdrop', LP.mesh(T.backdrop, { outline: false, castShadow: false, receiveShadow: false })); bd.frustumCulled = false;
    }
    _buildPaving() {
      const T = Kit.terrain(this.S, this.layout, { seed: this.seed, level: this.level, roads: this.projects.indexOf('roads') >= 0 });
      T.ground.dispose(); T.backdrop.dispose(); if (T.water) T.water.dispose();
      this.terrain.roads = T.roads;
      this._add('paving', LP.mesh(T.paving, { outline: false, castShadow: false, polygonOffset: -1 }));
    }
    _buildWalls() {
      const W = this.wallInfo = Kit.walls(this.S, this.layout.walls, Math.max(0, this.stages.walls), { seed: this.seed, color: this.color });
      this._add('walls', LP.mesh(W.geo, { outlineOpts: INK }));
      const g = W.gates[0] || { x: 0, z: this.layout.walls.rz, h: W.h, yaw: 0, w: 8, t: 3 };
      this.parts.walls = { id: 'walls', stage: this.stages.walls, lamps: W.lamps, smoke: [], anchor: { x: g.x, z: g.z, h: W.h + 1, r: 8, yaw: g.yaw } };
    }
    _makePart(id) {
      const b = this.layout.buildings.find(q => q.id === id), st = this.stages[id];
      if (!b || st == null || st < 0) { delete this.parts[id]; return null; }
      const old = this.parts[id]; if (old && old.geo) old.geo.dispose();
      const r = Kit.building(id, st, this.S, { w: b.w, d: b.d }, { seed: this.seed, capital: !!this.ctx.capital || !!this.ctx.rulerHere, color: this.color, hub: CL.hubTier(this.ctx.c), coastal: !!this.ctx.coastal });
      const m = mat4(b.x, b.z, b.rot);
      return (this.parts[id] = { id, b, stage: st, geo: r.geo, matrix: m, h: r.h, tris: r.tris, lamps: r.lamps.map(p => this._scenePt(p, m)), smoke: r.smoke.map(p => this._scenePt(p, m)), anchor: { x: b.x, z: -b.z, h: r.h, r: Math.max(b.w, b.d) / 2, yaw: b.rot * D2R, w: b.w, d: b.d } });
    }
    _mergeCivic() {
      const list = [];
      for (const id of CIVIC) { const p = this.parts[id]; if (p && p.geo && !p.animating) list.push({ geo: p.geo, matrix: p.matrix }); }
      if (!list.length) { this._drop('civic'); return; }
      this._add('civic', LP.mesh(LP.mergeGeometries(list), { outlineOpts: INK }));
    }
    _buildHouses() {
      const st = Math.max(0, this.stages.houses), n = Math.min(this.lots.length, this.counts.houses[st]), list = [], doors = [], spots = [];
      for (let i = 0; i < n; i++) {
        const p = this.lots[i], tier = Kit.houseTier(st, i, this.seed & 7), v = Math.floor(h01(i, this.seed) * 3), rot = this._streetDir(p[0], p[1]) + (h01(i, this.seed + 3) - 0.5) * 10;
        const x = p[0] + (h01(i, this.seed + 5) - 0.5) * 0.7, z = p[1] + (h01(i, this.seed + 7) - 0.5) * 0.7;
        list.push({ geo: Kit.house(this.S, tier, v), matrix: mat4(x, z, rot) });
        const a = rot * D2R; doors.push({ x: x + Math.sin(a) * 2.6, z: -(z - Math.cos(a) * 2.6), tier }); spots.push([x, z]);
      }
      this.houseDoors = doors; this.houseSpots = spots; this.houseN = n;
      if (list.length) this._add('houses', LP.mesh(LP.mergeGeometries(list), { outlineOpts: INK })); else this._drop('houses');
      let cx = 0, cz = 0; const k = Math.min(n, 10); for (let i = 0; i < k; i++) { cx += spots[i][0]; cz += spots[i][1]; }
      this.parts.houses = { id: 'houses', stage: this.stages.houses, lamps: doors.filter((d, i) => d.tier >= 2 && i % 3 === 0).map(d => [d.x, 1.9, d.z]), smoke: doors.filter((d, i) => i % 7 === 2).map(d => [d.x, 3.6, d.z]), anchor: { x: k ? cx / k : 0, z: k ? -cz / k : 0, h: 5.5, r: 12, yaw: 0 } };
    }
    _buildFields() {
      const st = Math.max(0, this.stages.farms), n = Math.min(this.tiles.length, this.counts.tiles[st]), crops = this.S.crops, list = [];
      for (let i = 0; i < n; i++) {
        const p = this.tiles[i], kind = crops[(Math.floor(i / 3) + (this.seed & 3)) % crops.length], v = Math.floor(h01(i, this.seed + 11) * 3);
        list.push({ geo: Kit.fieldTile(this.S, kind, v), matrix: mat4(p[0], p[1], Math.floor(h01(i, this.seed + 13) * 4) * 90) });
      }
      this.fieldN = n;
      if (list.length) this._add('fields', LP.mesh(LP.mergeGeometries(list), { outline: false, castShadow: false })); else this._drop('fields');
      let cx = 0, cz = 0; const k = Math.min(n, 6); for (let i = 0; i < k; i++) { cx += this.tiles[i][0]; cz += this.tiles[i][1]; }
      this.parts.farms = { id: 'farms', stage: this.stages.farms, lamps: [], smoke: [], anchor: { x: k ? cx / k : 60, z: k ? -cz / k : 0, h: 3.5, r: 12, yaw: 0 } };
    }
    /** 城里城外的零碎：树、田舍与草垛、街灯、草庐、地标、营建的项目（合成一个描线的网格）。 */
    _buildProps() { for (const f of this._propSteps()) f(); }
    /** 同一件事分三片做（进城时一帧一片）：树与零碎 → 草庐、地标、营建 → 合并上传。 */
    _propSteps() {
      const S = this.S, L = this.layout, list = [], lamps = [], smoke = [], extra = [], P = (name, o) => Kit.prop(name, o || {});
      // 修订：配方名可带变体（'tree_blossom:peach'、'stele:plain'——皮肤里的花木与小景，见 city-kit.js）
      const addProp = (name, x, z, rot, sc, o) => { const q = String(name).split(':'); if (q[1]) o = Object.assign({}, o, { variant: q[1] }); let g; try { g = P(q[0], o); } catch (e) { return; } const m = mat4(x, z, rot, 0, sc); if (g.ink) list.push({ geo: g.ink, matrix: m }); if (g.plain) list.push({ geo: g.plain, matrix: m }); };
      const farm = Math.max(0, this.stages.farms), phone = this.tier === 'phone';
      const stepA = () => {
      // ---- 树：没开垦的田块上、地块外的一圈、城里空着的屋基 ----
      const trees = S.trees || [], cap = phone ? 24 : 50; let nt = 0;
      const tree = (x, z, i, pool, sc) => { if (nt >= cap || !pool.length) return; nt++; addProp(pool[Math.floor(h01(i, this.seed + 21) * pool.length)], x, z, h01(i, this.seed + 23) * 360, (sc || 1) * (0.8 + h01(i, this.seed + 25) * 0.45), { lod: 'far' }); };
      const wv = L.waterSide && L.water ? CL.SIDE_VEC[L.waterSide] : null, wet = (x, z) => wv && x * wv[0] + z * wv[1] > L.shore - 5;
      const onRoad = (x, z) => L.walls.gates.some(g => { const v = CL.SIDE_VEC[g.side]; return Math.abs((x - g.x) * v[1] - (z - g.z) * v[0]) < 5 && (x - g.x) * v[0] + (z - g.z) * v[1] > -2; });
      for (let i = this.fieldN + 2; i < this.tiles.length && nt < cap * 0.45; i += (phone ? 2 : 1)) { const p = this.tiles[i]; tree(p[0] + (h01(i, 1) - 0.5) * 4, p[1] + (h01(i, 2) - 0.5) * 4, i, trees); if (h01(i, 9) < 0.5) addProp('bush', p[0] + (h01(i, 3) - 0.5) * 6, p[1] + (h01(i, 4) - 0.5) * 6, h01(i, 5) * 360, 1.4, { lod: 'far' }); }
      for (let i = 0, tries = 0; nt < cap * 0.85 && tries < 200; tries++, i++) { const a = h01(i, this.seed + 31) * Math.PI * 2, r = 84 + h01(i, this.seed + 33) * 46, x = Math.cos(a) * r * 1.1, z = Math.sin(a) * r * 1.1; if (wet(x, z) || onRoad(x, z) || Math.max(Math.abs(x), Math.abs(z)) < 83) continue; tree(x, z, 1000 + i, trees, 1.15); }
      const inPool = S.treeIn || [];
      // ---- 城里的空地：还没盖房的屋基种菜长树（町涨了，房子盖上来，菜畦就让出去）；墙根与空场上的树和灌木 ----
      {
        const maxIn = phone ? 6 : 13, spots = this.houseSpots || []; let k = 0;
        for (let i = this.houseN | 0; i < this.lots.length && i <= this.counts.houses[4] && k < maxIn; i++) {
          const p = this.lots[i], r = h01(i, this.seed + 41), rot = this._streetDir(p[0], p[1]);
          if (r < 0.38) { list.push({ geo: Kit.fieldTile(S, 'veg', i), matrix: mat4(p[0], p[1], rot, 0, 0.56) }); k++; }
          else if (r < 0.62 && inPool.length) { addProp(inPool[Math.floor(h01(i, this.seed + 43) * inPool.length)], p[0], p[1], r * 3600, 0.72 + h01(i, this.seed + 45) * 0.25, { lod: 'far' }); k++; }
          else if (r < 0.8) { addProp('bush', p[0] - 0.9, p[1] + 0.6, r * 900, 1.5, { lod: 'far' }); addProp('bush', p[0] + 1.1, p[1] - 0.7, r * 500, 1.1, { lod: 'far' }); k++; }
        }
        // 空场：避开建筑、屋基、街、城门与营建的工地
        const boxes = [];
        for (const b of L.buildings) { if (b.inside === false) continue; const q = CL.aabb(b); boxes.push([(q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2, (q.x1 - q.x0) / 2 + 2.4, (q.z1 - q.z0) / 2 + 2.4]); }
        for (const p of this.lots) boxes.push([p[0], p[1], 3.9, 3.9]);
        for (const q of [L.landmarkSlot, L.cottage]) if (q) boxes.push([q.x, q.z, 10, 10]);
        for (const id of Object.keys(this.sites || {})) { const q = this.sites[id]; if (q && q.x != null) boxes.push([q.x, q.z, 8, 8]); }
        for (const g of L.walls.gates) boxes.push([g.x, g.z, 9, 9]);
        const segs = [];
        for (const line of L.streets) for (let i = 0; i + 1 < line.length; i++) segs.push([line[i][0], line[i][1], line[i + 1][0], line[i + 1][1]]);
        for (const g of L.walls.gates) { let near = null, nd = 1e9; for (const line of L.streets) for (const q of line) { const d = Math.hypot(q[0] - g.x, q[1] - g.z); if (d < nd) { nd = d; near = q; } } if (near) segs.push([g.x, g.z, near[0], near[1]]); }
        const offStreet = (x, z) => segs.every(q => { const dx = q[2] - q[0], dz = q[3] - q[1], t = Math.max(0, Math.min(1, ((x - q[0]) * dx + (z - q[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - q[0] - dx * t, z - q[1] - dz * t) > L.streetW / 2 + 2.6; });
        const open = (x, z) => CL.insideWalls(L.walls, x, z, 6.5) && offStreet(x, z) && !boxes.some(u => Math.abs(x - u[0]) < u[2] && Math.abs(z - u[1]) < u[3]);
        const cand = [], step = 7.5, R = Math.max(L.walls.rx, L.walls.rz);
        for (let gx = -R, i = 0; gx <= R; gx += step) for (let gz = -R; gz <= R; gz += step, i++) { const x = gx + (h01(i, this.seed + 51) - 0.5) * 4.5, z = gz + (h01(i, this.seed + 53) - 0.5) * 4.5; if (open(x, z)) cand.push([x, z, h01(i, this.seed + 55), i]); }
        cand.sort((u, v) => u[2] - v[2]);
        let nTree = 0, nBush = 0; const capT = inPool.length ? (phone ? 5 : 12) : 0, capB = phone ? 4 : 10;
        // 城里的小景（皮肤的 decor：石灯、园石、园池、神屋……）：空场上先留三四处，朝南摆正
        const decor = S.decor || [], capD = decor.length ? (phone ? 2 : 4) : 0; let nDec = 0;
        for (const c of cand) {
          const r = h01(c[3], this.seed + 57);
          if (nDec < capD && h01(c[3], this.seed + 65) < 0.3) { addProp(decor[(nDec + (this.seed & 3)) % decor.length], c[0], c[1], (h01(c[3], this.seed + 67) - 0.5) * 30, 1.25); nDec++; boxes.push([c[0], c[1], 5, 5]); continue; }
          if (r < 0.55 && nTree < capT) { addProp(inPool[Math.floor(h01(c[3], this.seed + 59) * inPool.length)], c[0], c[1], r * 4000, 0.85 + h01(c[3], this.seed + 61) * 0.4, { lod: 'far' }); nTree++; boxes.push([c[0], c[1], 5, 5]); }
          else if (nBush < capB) { addProp('bush', c[0], c[1], r * 2000, 1.3 + h01(c[3], this.seed + 63) * 0.7, { lod: 'far' }); if (r > 0.8) addProp('bush', c[0] + 1.4, c[1] + 0.8, r * 700, 1.0, { lod: 'far' }); nBush++; }
          if (nTree >= capT && nBush >= capB) break;
        }
      }
      // ---- 城门外路旁的小景（皮肤的 decorOut：阙、碑、鸟居、敖包、石人、里程碑、断柱……）：每座城门外一两处，
      // 离门 13–27、偏路一侧；不进水边、不压已开垦的田块 ----
      {
        const out = S.decorOut || [];
        if (out.length) L.walls.gates.forEach((g, gi) => {
          const v = CL.SIDE_VEC[g.side]; if (!v) return;
          for (let k = 0; k < (phone ? 1 : 2); k++) {
            const hk = gi * 7 + k, d = 13 + k * 9 + h01(hk, this.seed + 71) * 5, off = (k % 2 ? -1 : 1) * (gi % 2 ? -1 : 1) * (6.5 + h01(hk, this.seed + 73) * 2.5);
            const x = g.x + v[0] * d - v[1] * off, z = g.z + v[1] * d + v[0] * off;
            if (wet(x, z) || this.tiles.some((p, ti) => ti < this.fieldN + 2 && Math.abs(p[0] - x) < 6 && Math.abs(p[1] - z) < 6)) continue;
            // 朝着走来的人（正面向外）
            const rot = Math.atan2(v[0], -v[1]) / D2R + (h01(hk, this.seed + 75) - 0.5) * 24;
            addProp(out[(gi + k + (this.seed & 3)) % out.length], x, z, rot, 1.3);
          }
        });
      }
      // ---- 田舍、草垛、井 ----
      const spare = this.tiles.slice(this.fieldN);
      if (spare.length) {
        const p = spare[0]; list.push({ geo: Kit.house(S, farm >= 3 ? 1 : 0, 1), matrix: mat4(p[0], p[1], 180) }); smoke.push([p[0] + 0.5, 3.2, -p[1]]);
        addProp('haystack', p[0] + 3, p[1] - 2.2, 0, 1.1); if (farm >= 1) addProp('haystack', p[0] - 3, p[1] - 2.6, 40, 0.9); if (farm >= 2) addProp('well', p[0] - 2.6, p[1] + 2.6, 0, 1); if (farm >= 4) addProp('cart', p[0] + 2.6, p[1] + 2.6, 30, 0.9);
        if (farm >= 2 && spare[1]) { const q = spare[1]; list.push({ geo: Kit.house(S, 0, 2), matrix: mat4(q[0], q[1], 90) }); addProp('haystack', q[0] + 2.4, q[1] + 2.8, 0, 1.2); if (farm >= 4) addProp('haystack', q[0] - 2.6, q[1] - 2.8, 0, 1.0); }
      }
      // ---- 街灯（城级 ≥ 3）----
      if (this.level >= 2) for (const line of L.streets) for (let i = 0; i + 1 < line.length; i++) {
        const a = line[i], b = line[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(len / (phone ? 26 : 16)), ux = (b[0] - a[0]) / (len || 1), uz = (b[1] - a[1]) / (len || 1);
        for (let k = 1; k <= n; k++) { const s = k % 2 ? 1 : -1, x = a[0] + ux * len * k / (n + 1) - uz * s * (L.streetW / 2 + 0.4), z = a[1] + uz * len * k / (n + 1) + ux * s * (L.streetW / 2 + 0.4); addProp(S.family === 'hua' || S.family === 'han3' || S.family === 'wa' ? 'stone_lantern' : 'lamp_post', x, z, 0, 1.1); lamps.push([x, 1.5, -z]); }
      }
      };
      const stepB = () => {
      // ---- 草庐、地标、营建 ----
      const place = (id, r, x, z, rot, sc, label, sub) => {
        if (!r || !r.geo) return;
        const m = mat4(x, z, rot, 0, sc || 1); list.push({ geo: r.geo, matrix: m }); if (!r.geo.userData.cached) this._tmpGeos.push(r.geo);
        for (const p of r.lamps || []) lamps.push(this._scenePt(p, m)); for (const p of r.smoke || []) smoke.push(this._scenePt(p, m));
        extra.push({ id, label, sub, x, z: -z, h: (r.h || 4) * (sc || 1), r: (r.r || 6) * (sc || 1), yaw: (rot || 0) * D2R, w: (r.r || 6) * 2 * (sc || 1), d: (r.r || 6) * 2 * (sc || 1) });
      };
      this._tmpGeos = [];
      if (this.free > 0) { const q = L.cottage; place('cottage', Kit.cottage(S), q.x, q.z, q.rot, 1, '草庐', '在野之士'); }
      if (this.lm && (this.level >= 2 || this.ctx.capital || this.ctx.rulerHere)) { const q = L.landmarkSlot; place('landmark', Kit.landmark(this.lm.id, S, { seed: this.seed, color: this.color }), q.x, q.z, q.rot, 1, this.lm.name, '名胜'); }
      for (const pid of this.projects) {
        const s = this.sites[pid]; if (!s) continue;
        if (pid === 'walls') { const g = this.wallInfo && this.wallInfo.gates[0]; if (!g) continue; const r = Kit.project('walls', S, { seed: this.seed, color: this.color, gw: g.w, wallH: this.wallInfo.wallH, wallT: g.t - 2 }); const m = new THREE.Matrix4().makeRotationY(g.yaw).setPosition(g.x, 0, g.z); list.push({ geo: r.geo, matrix: m }); this._tmpGeos.push(r.geo); for (const p of r.lamps) lamps.push(this._scenePt(p, m)); extra.push({ id: 'proj:walls', label: PROJ_ZH.walls, sub: '营建', x: g.x + Math.sin(g.yaw) * 9, z: g.z + Math.cos(g.yaw) * 9, h: r.h, r: 8, yaw: g.yaw, w: 14, d: 12 }); continue; }
        const r = pid === 'wonder' ? Kit.landmark('wonder', S, { seed: this.seed, color: this.color }) : Kit.project(pid, S, { seed: this.seed, color: this.color });
        place('proj:' + pid, r, s.x, s.z, s.rot, s.sc || 1, PROJ_ZH[pid] || pid, '营建');
      }
      };
      const stepC = () => {
      this.extra = extra; this.propLamps = lamps; this.propSmoke = smoke;
      if (list.length) this._add('props', LP.mesh(LP.mergeGeometries(list), { outlineOpts: INK })); else this._drop('props');
      for (const g of this._tmpGeos) g.dispose(); this._tmpGeos = [];
      };
      return [stepA, stepB, stepC];
    }
    /** 「将成」的脚手架（数值到了下一阶门槛的 92%）与正在营建的工地。 */
    _buildScaffolds() {
      const list = [], near = {}, tmp = [];
      const put = (x, z, w, d, h, rot) => { const g = Kit.scaffold(w, d, h); tmp.push(g); list.push({ geo: g, matrix: mat4(x, z, rot || 0) }); };
      for (const b of CL.BUILDINGS) {
        const st = this.stages[b.id]; if (st == null || st < 0 || st >= 4) continue;
        let pr = null; try { pr = CL.progress(b.id, this.ctx, st); } catch (e) { pr = null; }
        if (!pr || !pr.near) continue;
        near[b.id] = true;
        const p = this.parts[b.id]; if (!p) continue;
        if (b.id === 'walls') { const g = this.wallInfo.gates[0]; if (g) { const m = new THREE.Matrix4().makeRotationY(g.yaw).setPosition(g.x + Math.cos(g.yaw) * (g.w / 2 + 4), 0, g.z - Math.sin(g.yaw) * (g.w / 2 + 4)); const sg = Kit.scaffold(5, 2.4, this.wallInfo.wallH + 1.5); tmp.push(sg); list.push({ geo: sg, matrix: m.multiply(new THREE.Matrix4().makeTranslation(0, 0, 3)) }); } }
        else if (b.id === 'houses') { const q = this.lots[this.houseN]; if (q) put(q[0], q[1], 3.6, 3, 3.2, 0); }
        else if (b.id === 'farms') { const q = this.tiles[this.fieldN]; if (q) put(q[0] - 2, q[1] - 2, 3, 3, 2.4, 0); }
        else if (p.b) { const sg = Kit.scaffold(3.6, 2.6, Math.min(6, Math.max(3, p.h * 0.6))); tmp.push(sg); list.push({ geo: sg, matrix: p.matrix.clone().multiply(new THREE.Matrix4().makeTranslation(p.b.w / 2 - 2.2, 0, p.b.d / 2 - 1.6)) }); }
      }
      if (this.building && this.sites[this.building]) { const s = this.sites[this.building]; if (s.x != null) put(s.x, s.z, 7, 6, 4.5, s.rot); else { const g = this.wallInfo.gates[0]; if (g) { const sg = Kit.scaffold(8, 4, 5); tmp.push(sg); list.push({ geo: sg, matrix: new THREE.Matrix4().makeRotationY(g.yaw).setPosition(g.x + Math.sin(g.yaw) * 9, 0, g.z + Math.cos(g.yaw) * 9) }); } } }
      this.near = near;
      if (list.length) this._add('scaffold', LP.mesh(LP.mergeGeometries(list), { outlineOpts: INK, castShadow: false })); else this._drop('scaffold');
      for (const g of tmp) g.dispose();
    }
    _buildLamps() {
      for (const L of this.lampRecs) this.mood.removeLamp(L);
      this.lampRecs = [];
      const all = [];
      for (const id of Object.keys(this.parts)) for (const p of this.parts[id].lamps || []) all.push(p);
      for (const p of this.propLamps || []) all.push(p);
      const cap = this.tier === 'phone' ? 36 : 90, step = Math.max(1, Math.ceil(all.length / cap));
      for (let i = 0; i < all.length; i += step) this.lampRecs.push(this.mood.addLamp(all[i], { color: '#ffb667', intensity: 1.0, range: 9, nightOnly: true, haloSize: 1.9, flicker: 0.1 }));
    }
    _configLife() {
      const L = this.layout, S = this.S, sc = p => [p[0], -p[1]];
      if (!this.life) this.life = new SG.CityLife(this.scene, { S, tier: this.tier, seed: this.seed, color: this.color });
      const doors = [];
      for (const id of CIVIC) { const p = this.parts[id]; if (!p || !p.b || !p.b.inside) continue; const a = p.b.rot * D2R, d = p.b.d / 2 + 1.2; doors.push({ id, x: p.b.x + Math.sin(a) * d, z: -(p.b.z - Math.cos(a) * d), busy: id === 'market' || id === 'tavern' || id === 'shop' || id === 'palace' || id === 'temple' }); }
      for (let i = 0; i < (this.houseDoors || []).length; i += 2) doors.push({ id: 'house', x: this.houseDoors[i].x, z: this.houseDoors[i].z, busy: false });
      const gates = (this.wallInfo ? this.wallInfo.gates : []).map(g => ({ x: g.x, z: g.z, yaw: g.yaw, t: g.t }));
      for (const g of gates.slice(0, 2)) { doors.push({ id: 'gate', x: g.x + Math.sin(g.yaw) * 14, z: g.z + Math.cos(g.yaw) * 14, busy: true }); }
      const dr = this.parts.drill && this.parts.drill.b, stb = this.parts.stables && this.parts.stables.b, pens = [], an = S.animals || ['ox'];
      if (stb) pens.push({ x: stb.x + Math.sin(stb.rot * D2R) * (stb.d / 2 + 2.5), z: -(stb.z - Math.cos(stb.rot * D2R) * (stb.d / 2 + 2.5)), r: 3.5, kind: an.indexOf('horse') >= 0 ? 'horse' : an[0], n: 1 + Math.max(0, this.stages.stables) });
      const fa = this.parts.farms && this.parts.farms.anchor, steppe = S.family === 'steppe';
      if (fa && this.fieldN > 0) { pens.push({ x: fa.x, z: fa.z, r: steppe ? 16 : 9, kind: an[an.length - 1], n: steppe ? 3 + this.stages.farms * 2 : 1 + Math.floor(Math.max(0, this.stages.farms) / 2) }); if (steppe || this.stages.farms >= 3) { const q = this.tiles[Math.min(this.fieldN - 1, 8)]; if (q) pens.push({ x: q[0], z: -q[1], r: steppe ? 12 : 5, kind: an[0], n: steppe ? 3 + this.stages.farms : 2 }); } }
      const smoke = [];
      for (const id of Object.keys(this.parts)) for (const p of this.parts[id].smoke || []) smoke.push(p);
      for (const p of this.propSmoke || []) smoke.push(p);
      const wv = L.waterSide && L.water ? CL.SIDE_VEC[L.waterSide] : null;
      const troops = this.ctx.troops | 0;
      this.life.configure({
        streets: L.streets.map(l => l.map(sc)), doors, gates, roads: (this.terrain.roads || []).map(r => ({ ax: r.ax, az: -r.az, bx: r.bx, bz: -r.bz })),
        drill: dr ? { x: dr.x, z: -dr.z, w: dr.w, d: dr.d, yaw: dr.rot * D2R } : null, pens, smoke,
        water: wv ? { dir: [wv[0], -wv[1]], shore: L.shore, sea: L.water === 'sea', y: Kit.WATER_Y } : null, boats: wv ? 1 + Math.max(0, this.stages.harbour || 0) : 0,
        crowd: this.counts.crowd[this.level], soldiers: troops <= 0 ? 0 : Math.min(this.counts.soldiers, 4 + Math.max(0, this.stages.barracks) * 4 + Math.max(0, this.stages.drill) * 2), heightAt: this.terrain.heightAt,
      });
    }
    _buildPickBoxes() {
      const B = [];
      for (const id of CIVIC) { const p = this.parts[id]; if (p && p.b) B.push({ id, x: p.b.x, z: -p.b.z, yaw: p.b.rot * D2R, w: p.b.w, d: p.b.d, h: Math.max(3, p.h) }); }
      for (const e of this.extra) B.push({ id: e.id, x: e.x, z: e.z, yaw: e.yaw, w: e.w, d: e.d, h: e.h });
      if (this.wallInfo) { for (const s of this.wallInfo.segs) B.push({ id: 'walls', x: s.x, z: s.z, yaw: s.yaw, w: s.len, d: s.t + 1, h: s.h }); for (const g of this.wallInfo.gates) B.push({ id: 'walls', x: g.x, z: g.z, yaw: g.yaw, w: g.w, d: g.t + 1, h: g.h }); }
      for (let i = 0; i < (this.houseSpots || []).length; i++) B.push({ id: 'houses', x: this.houseSpots[i][0], z: -this.houseSpots[i][1], yaw: 0, w: 4.6, d: 4.6, h: 4.2 });
      for (let i = 0; i < this.fieldN; i++) B.push({ id: 'farms', x: this.tiles[i][0], z: -this.tiles[i][1], yaw: 0, w: 7.6, d: 7.6, h: 0.8 });
      this.pickBoxes = B;
    }
    _finish() { this._buildScaffolds(); this._buildLamps(); this._configLife(); this._buildPickBoxes(); this.level = CL.cityLevel(this.stages); }

    /** 分片：每一步做一小块，进城时每帧跑一两步（不卡住页面）。 */
    steps() {
      const st = [() => { this._computeSites(); this._buildTerrain(); }, () => this._buildWalls()];
      for (const id of CIVIC) st.push(() => this._makePart(id));
      let ps = null;
      st.push(() => this._mergeCivic(), () => this._buildHouses(), () => this._buildFields(), () => { ps = this._propSteps(); ps[0](); }, () => ps[1](), () => ps[2](), () => { this._finish(); this.built = true; });
      return st;
    }
    buildAll() { const t0 = now(); for (const f of this.steps()) f(); this.buildMs = now() - t0; return this; }

    // ---------------------------------------------------------------- 数值变了 --
    /**
     * 按新的上下文重算阶段，只重建变了的部分。返回升了阶的建筑 [{ id, from, to }]（降阶也重建，但不在列表里）。
     * o: { celebrate（默认 true：升阶的建筑长出来 + 金光） }
     */
    refresh(ctx, o) {
      o = o || {};
      const old = this.stages, nu = o.stages || CL.stages(ctx, old), ups = [], changed = [];
      this.ctx = ctx;
      const projCh = (ctx.projects || []).join() !== this.projects.join() || (ctx.building || null) !== this.building, freeCh = (ctx.free | 0) > 0 !== this.free > 0;
      const colCh = (ctx.color || this.S.accent) !== this.color;
      for (const b of CL.BUILDINGS) if (nu[b.id] !== old[b.id]) { changed.push(b.id); if (nu[b.id] > old[b.id]) ups.push({ id: b.id, from: old[b.id], to: nu[b.id] }); }
      if (!changed.length && !projCh && !freeCh && !colCh) { this._refreshNear(); return ups; }
      const lvl0 = this.level;
      this.stages = nu; this.level = CL.cityLevel(nu); this.projects = (ctx.projects || []).slice(); this.building = ctx.building || null; this.free = ctx.free | 0; this.color = ctx.color || this.S.accent;
      const has = id => changed.indexOf(id) >= 0;
      if (projCh) this._computeSites();
      if (lvl0 !== this.level || projCh) this._buildPaving();
      if (has('walls') || colCh) this._buildWalls();
      let civic = false;
      for (const id of CIVIC) if (has(id) || colCh) {
        const p = this._makePart(id); civic = true;
        if (p && o.celebrate !== false && nu[id] > old[id]) this._grow(p);
      }
      if (civic) this._mergeCivic();
      if (has('houses') || projCh) this._buildHouses();
      if (has('farms') || projCh) this._buildFields();
      if (has('farms') || has('houses') || has('walls') || projCh || freeCh || colCh || (lvl0 !== this.level)) this._buildProps();
      this._finish();
      if (o.celebrate !== false) for (const u of ups) { const a = this.anchor(u.id); if (a) this.burst(a.x, a.z, a.h, a.r); }
      if (this.selected) this.select(this.selected);
      return ups;
    }
    _refreshNear() {
      const was = Object.keys(this.near || {}).join();
      const near = {};
      for (const b of CL.BUILDINGS) { const st = this.stages[b.id]; if (st == null || st < 0 || st >= 4) continue; try { const pr = CL.progress(b.id, this.ctx, st); if (pr && pr.near) near[b.id] = true; } catch (e) { /* 无进度 */ } }
      if (Object.keys(near).join() !== was) { this._buildScaffolds(); }
    }

    // ---------------------------------------------------------------- 庆祝 --
    /** 新一阶的建筑单独画一会儿：从地里「长」出来，带一下金光，然后并回大网格。 */
    _grow(p) {
      p.animating = true;
      const m = LP.mesh(p.geo, { outlineOpts: INK });
      m.matrixAutoUpdate = false; m.matrix.copy(p.matrix); this.root.add(m);
      this.anim.push({ p, mesh: m, t: 0, dur: 1.1 });
    }
    /** 金色的光点 + 地上扩开的一圈。 */
    burst(x, z, h, r) {
      const n = 26, geo = this._sparkGeo || (this._sparkGeo = new THREE.OctahedronGeometry(0.22, 0));
      const mat = new THREE.MeshBasicMaterial({ color: 0xffd266, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
      const im = new THREE.InstancedMesh(geo, mat, n); im.frustumCulled = false;
      const ringG = new THREE.RingGeometry(0.955, 1, 48); ringG.rotateX(-Math.PI / 2);
      const ringM = new THREE.MeshBasicMaterial({ color: 0xf0b030, transparent: true, opacity: 0.85, depthWrite: false, fog: false, side: THREE.DoubleSide });
      const ring = new THREE.Mesh(ringG, ringM); ring.position.set(x, 0.12, z);
      this.root.add(im, ring);
      const sp = []; for (let i = 0; i < n; i++) sp.push({ a: i / n * 6.283 + h01(i, 77) * 0.6, r: (r || 5) * (0.35 + h01(i, 78) * 0.75), v: 2.2 + h01(i, 79) * 3.2, s: 0.6 + h01(i, 80) * 0.9, d: h01(i, 81) * 0.5 });
      this.fx.push({ im, mat, ring, ringG, ringM, sp, x, z, h: h || 5, r: r || 5, t: 0, dur: 2.4 });
    }
    _tickFx(dt) {
      const m4 = new THREE.Matrix4();
      for (let i = this.fx.length - 1; i >= 0; i--) {
        const f = this.fx[i]; f.t += dt; const k = f.t / f.dur;
        if (k >= 1) { this.root.remove(f.im, f.ring); f.im.dispose(); f.mat.dispose(); f.ringG.dispose(); f.ringM.dispose(); this.fx.splice(i, 1); continue; }
        for (let j = 0; j < f.sp.length; j++) { const s = f.sp[j], tt = Math.max(0, f.t - s.d), a = s.a + tt * 1.4, y = 0.4 + tt * s.v, sc = s.s * Math.max(0, 1 - tt / (f.dur - s.d)) * (tt > 0 ? 1 : 0); m4.makeScale(sc, sc * 1.6, sc); m4.setPosition(f.x + Math.cos(a) * s.r, y, f.z + Math.sin(a) * s.r); f.im.setMatrixAt(j, m4); }
        f.im.instanceMatrix.needsUpdate = true;
        const rr = f.r * (0.4 + 1.5 * (1 - Math.pow(1 - k, 3))); f.ring.scale.set(rr, 1, rr); f.ringM.opacity = 0.85 * (1 - k) * (1 - k); f.mat.opacity = k > 0.7 ? (1 - k) / 0.3 : 1;
      }
      for (let i = this.anim.length - 1; i >= 0; i--) {
        const a = this.anim[i]; a.t += dt; const k = Math.min(1, a.t / a.dur);
        // 回弹：0.25 → 1.06 → 1
        const e = k < 0.7 ? lerp(0.25, 1.07, 1 - Math.pow(1 - k / 0.7, 3)) : lerp(1.07, 1, (k - 0.7) / 0.3);
        a.mesh.matrix.copy(a.p.matrix).multiply(m4.makeScale(lerp(0.92, 1, k), e, lerp(0.92, 1, k)));
        LP.setLook(a.mesh, { flash: [1, 0.86, 0.45, 0.55 * (1 - k)] });
        if (k >= 1) { this.root.remove(a.mesh); LP.setLook(a.mesh, null); a.p.animating = false; this.anim.splice(i, 1); if (this.parts[a.p.id] === a.p) this._mergeCivic(); }
      }
    }

    // ---------------------------------------------------------------- 每帧 --
    setHour(h) { if (Math.abs(h - this.hour) > 0.004) { this.hour = h; this.mood.set(h); } }
    update(dt, camera) {
      this.t += dt;
      const st = this.mood.state || {}, night = st.night || 0;
      if (this.life) this.life.update(dt, this.t, night);
      this._tickFx(dt);
      if (this.sel) { const k = 0.5 + 0.5 * Math.sin(this.t * 4); this.sel.material.uniforms && this.sel.material.uniforms.uWidth && (this.sel.material.uniforms.uWidth.value = 3.6 + k * 1.6); }
      if (camera && this.focus) this.mood.focus = this.focus;
    }

    // ---------------------------------------------------------------- 拾取与选中 --
    anchor(id) {
      const p = this.parts[id]; if (p) return p.anchor;
      const e = this.extra.find(q => q.id === id); return e || null;
    }
    ids() { return Object.keys(this.parts).concat(this.extra.map(e => e.id)); }
    /** ray: THREE.Ray（场景坐标）→ 最近的一座建筑的 id，或 null。 */
    pick(ray) {
      let best = null, bt = 1e9;
      const o = new THREE.Vector3(), d = new THREE.Vector3();
      for (const b of this.pickBoxes) {
        const c = Math.cos(-b.yaw), s = Math.sin(-b.yaw), ox = ray.origin.x - b.x, oz = ray.origin.z - b.z;
        o.set(ox * c + oz * s, ray.origin.y, -ox * s + oz * c); d.set(ray.direction.x * c + ray.direction.z * s, ray.direction.y, -ray.direction.x * s + ray.direction.z * c);
        let t0 = 0, t1 = 1e9, ok = true;
        for (const [oo, dd, lo, hi] of [[o.x, d.x, -b.w / 2, b.w / 2], [o.y, d.y, 0, b.h], [o.z, d.z, -b.d / 2, b.d / 2]]) {
          if (Math.abs(dd) < 1e-9) { if (oo < lo || oo > hi) { ok = false; break; } continue; }
          let a = (lo - oo) / dd, bb = (hi - oo) / dd; if (a > bb) { const q = a; a = bb; bb = q; }
          t0 = Math.max(t0, a); t1 = Math.min(t1, bb); if (t0 > t1) { ok = false; break; }
        }
        // 田与民居让位给压在上面的建筑：略微推后
        const tt = t0 + (b.id === 'farms' ? 0.6 : 0);
        if (ok && tt < bt) { bt = tt; best = b.id; }
      }
      return best;
    }
    _clearSel() { if (this.sel) { this.root.remove(this.sel); this.sel = null; } }
    /** 选中：金色的描边（共用几何体，只多一次绘制）。 */
    select(id) {
      this._clearSel(); this.selected = id || null;
      if (!id) return;
      const mk = (geo, matrix, of) => { const m = new THREE.Mesh(geo, LP.outlineMaterial({ color: LP.INK_GOLD || [1, 0.82, 0.3], width: 4.4 })); m.castShadow = false; m.receiveShadow = false; m.raycast = () => {}; if (matrix) { m.matrixAutoUpdate = false; m.matrix.copy(matrix); } m.userData.of = of; m.renderOrder = 2; this.root.add(m); this.sel = m; };
      const p = this.parts[id];
      if (p && p.geo) mk(p.geo, p.matrix, 'civic');
      else if (id === 'walls' && this.mesh.walls) mk(this.mesh.walls.geometry, null, 'walls');
      else if (id === 'houses' && this.mesh.houses) mk(this.mesh.houses.geometry, null, 'houses');
    }

    // ---------------------------------------------------------------- 统计与收尾 --
    stats() {
      let geoTris = 0; const by = {};
      for (const k of Object.keys(this.mesh)) { const m = this.mesh[k]; if (!m) continue; const t = LP.trisOf(m); by[k] = t; geoTris += t; }
      const life = this.life ? this.life.tris() : 0; by.life = life;
      return { tris: geoTris + life, by, lamps: this.lampRecs.length, houses: this.houseN, tiles: this.fieldN, level: this.level };
    }
    dispose() {
      for (const k of Object.keys(this.mesh)) this._drop(k);
      this._clearSel();
      for (const id of Object.keys(this.parts)) { const p = this.parts[id]; if (p.geo) p.geo.dispose(); }
      for (const a of this.anim) this.root.remove(a.mesh);
      for (const f of this.fx) { this.root.remove(f.im, f.ring); f.im.dispose(); f.mat.dispose(); f.ringG.dispose(); f.ringM.dispose(); }
      if (this._sparkGeo) this._sparkGeo.dispose();
      if (this.life) this.life.dispose();
      this.mood.dispose();
      // 套件缓存的几何体（民居、田块、人）：只放掉显存，下次再用会重新上传
      Kit.disposeCache();
      this.parts = {}; this.anim = []; this.fx = []; this.life = null; this.scene.remove(this.root);
    }
  }

  // ====================================================================== 镜头（§10） ==
  const _ray = new THREE.Raycaster(), _ndc = new THREE.Vector2(), _pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), _v = new THREE.Vector3();
  class CityCamera {
    constructor(o) {
      o = o || {};
      this.cam = new THREE.PerspectiveCamera(34, 16 / 9, 0.5, 900);
      this.minD = o.phone ? 20 : 16; this.maxD = 190; this.bound = 70;       // 规格写 150 m：右栏占去三分之一屏时那只看得到城心，放到 190 m
      this.home = { tx: 0, tz: 2, dist: o.phone ? 132 : 150, yaw: 0.44 };
      this.tx = 0; this.tz = this.home.tz; this.dist = this.home.dist; this.yaw = this.home.yaw; this.tilt = 0;
      this.vx = 0; this.vz = 0; this.goal = null; this.idle = 0; this.w = 1; this.h = 1; this.panelPx = 0; this.autoOrbit = true;
      this.keys = new Set();
      this.apply();
    }
    pitch() { const t = clamp(Math.log(this.dist / 16) / Math.log(150 / 16), 0, 1); return (lerp(30, 58, t) + this.tilt) * D2R; }
    apply() {
      const p = this.pitch(), cp = Math.cos(p), sp = Math.sin(p), c = this.cam;
      c.position.set(this.tx + Math.sin(this.yaw) * cp * this.dist, sp * this.dist, this.tz + Math.cos(this.yaw) * cp * this.dist);
      c.lookAt(this.tx, 0, this.tz); c.updateMatrixWorld();
    }
    resize(w, h, panelPx) {
      this.w = Math.max(1, w); this.h = Math.max(1, h); this.panelPx = panelPx || 0;
      const c = this.cam; c.aspect = this.w / this.h;
      if (this.panelPx > 0) c.setViewOffset(this.w, this.h, this.panelPx / 2, 0, this.w, this.h); else if (c.view) c.clearViewOffset();
      c.updateProjectionMatrix();
    }
    ray(px, py) { _ndc.set(px / this.w * 2 - 1, -(py / this.h) * 2 + 1); _ray.setFromCamera(_ndc, this.cam); return _ray.ray; }
    ground(px, py) { const r = this.ray(px, py); return r.intersectPlane(_pl, _v) ? [_v.x, _v.z] : null; }
    touch() { this.idle = 0; this.goal = null; this.glide = null; }
    // 滚轮缩放：弹簧推着距离走，指针下的那一点不动
    wheel(f, px, py) {
      const z = this.glide, to = clamp((z ? z.to : this.dist) * f, this.minD, this.maxD), g = this.ground(px, py);
      this.goal = null; this.idle = 0; this.vx = this.vz = 0; this.glide = { to, px, py, g, v: z ? z.v : 0 };
    }
    _glideStep(dt) {
      const z = this.glide, w = 11, L = Math.log(z.to), n = Math.max(1, Math.ceil(dt / 0.008)), q = dt / n;
      let l = Math.log(this.dist);
      for (let i = 0; i < n; i++) { z.v += (w * w * (L - l) - 2 * w * z.v) * q; l += z.v * q; }
      this.dist = clamp(Math.exp(l), this.minD, this.maxD); this.apply();
      const b = z.g && this.ground(z.px, z.py); if (b) { this.tx += z.g[0] - b[0]; this.tz += z.g[1] - b[1]; this._clamp(); }
      if (Math.abs(L - l) < 4e-4 && Math.abs(z.v) < 2e-3) this.glide = null;
    }
    pan(dx, dy, dt) {            // 屏幕上拖了 (dx, dy) 像素：地面跟着手指走
      const k = 2 * this.dist * Math.tan(17 * D2R) / this.h, sp = Math.max(0.35, Math.sin(this.pitch())), cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
      const mx = (-cy * dx - sy * dy / sp) * k, mz = (sy * dx - cy * dy / sp) * k;
      this.tx += mx; this.tz += mz; this._clamp();
      if (dt > 0) { const a = Math.min(1, dt / 0.06); this.vx = lerp(this.vx, mx / dt, a); this.vz = lerp(this.vz, mz / dt, a); }
      this.touch();
    }
    zoom(f, px, py) {
      const before = px != null ? this.ground(px, py) : null;
      this.dist = clamp(this.dist * f, this.minD, this.maxD); this.apply();
      if (before) { const after = this.ground(px, py); if (after) { this.tx += before[0] - after[0]; this.tz += before[1] - after[1]; this._clamp(); } }
      this.touch();
    }
    rotate(dyaw, dtilt) { this.yaw += dyaw; if (dtilt) this.tilt = clamp(this.tilt + dtilt, -10, 10); this.touch(); }
    focus(x, z, dist) { this.glide = null; this.goal = { tx: clamp(x, -this.bound, this.bound), tz: clamp(z, -this.bound, this.bound), dist: dist != null ? clamp(dist, this.minD, this.maxD) : this.dist, yaw: this.yaw }; this.idle = 0; this.vx = this.vz = 0; }
    reset() { this.glide = null; this.goal = Object.assign({}, this.home); this.tilt = 0; this.idle = 0; this.vx = this.vz = 0; }
    _clamp() { this.tx = clamp(this.tx, -this.bound, this.bound); this.tz = clamp(this.tz, -this.bound, this.bound); }
    update(dt, dragging) {
      const K = this.keys;
      if (K.size) {
        const sp = this.dist * 0.9 * dt, cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
        let fx = 0, fz = 0;
        if (K.has('w') || K.has('arrowup')) fz -= 1; if (K.has('s') || K.has('arrowdown')) fz += 1; if (K.has('a') || K.has('arrowleft')) fx -= 1; if (K.has('d') || K.has('arrowright')) fx += 1;
        if (fx || fz) { this.tx += (cy * fx + sy * fz) * sp; this.tz += (-sy * fx + cy * fz) * sp; this._clamp(); this.touch(); }
        if (K.has('q')) this.rotate(-1.1 * dt); if (K.has('e')) this.rotate(1.1 * dt);
        if (K.has('r')) this.rotate(0, 24 * dt); if (K.has('f')) this.rotate(0, -24 * dt);
        if (K.has('=') || K.has('+')) this.zoom(Math.pow(0.4, dt)); if (K.has('-')) this.zoom(Math.pow(2.5, dt));
      }
      if (this.glide) this._glideStep(dt);
      if (this.goal) {
        const g = this.goal, a = 1 - Math.exp(-dt / 0.22);
        this.tx = lerp(this.tx, g.tx, a); this.tz = lerp(this.tz, g.tz, a); this.dist = lerp(this.dist, g.dist, a);
        let dy = g.yaw - this.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI; this.yaw += dy * a;
        if (Math.abs(this.tx - g.tx) + Math.abs(this.tz - g.tz) < 0.05 && Math.abs(this.dist - g.dist) < 0.1 && Math.abs(dy) < 0.004) this.goal = null;
      } else if (!dragging && (Math.abs(this.vx) > 0.02 || Math.abs(this.vz) > 0.02)) {
        // 惯性：τ = 0.18 s
        this.tx += this.vx * dt; this.tz += this.vz * dt; this._clamp();
        const k = Math.exp(-dt / 0.18); this.vx *= k; this.vz *= k;
      }
      this.idle += dt;
      if (this.autoOrbit && this.idle > 25 && !dragging) this.yaw += 3 * D2R * dt;
      this.apply();
    }
  }

  // ====================================================================== 信息签的内容 ==
  function info(scene, id) {
    const fam = scene.family, ctx = scene.ctx;
    const e = scene.extra.find(q => q.id === id);
    if (e) return { id, title: e.label, stageName: e.sub, stage: -1, text: id === 'cottage' ? '城中有尚未出仕的人才：用「搜索」「登用」招揽。' : id === 'landmark' ? '本城的名胜（城级到三级或都城时出现）。' : '「营建」建成的工程。', cmds: id === 'cottage' ? ['搜索', '登用'] : id.indexOf('proj:') === 0 ? ['营建'] : [], pct: null };
    const b = CL.BY_ID[id]; if (!b) return null;
    const st = scene.stages[id]; if (st == null || st < 0) return null;
    let pr = null; try { pr = CL.progress(id, ctx, st); } catch (err) { pr = null; }
    return {
      id, title: CL.nameOf(id, fam), stageName: CL.stageName(id, fam, st), stage: st, text: b.effect || '', cmds: CL.cmdsOf(id),
      driver: pr ? pr.text : '', next: pr && pr.next != null ? pr.nextText : null, pct: pr ? pr.pct : null, near: !!(pr && pr.near), bonus: pr ? pr.bonus : 0,
    };
  }

  // ====================================================================== 画面 ==
  const CSS = `
.sg-cv { position: absolute; inset: 0; pointer-events: auto; touch-action: none; user-select: none; -webkit-user-select: none; overflow: hidden; cursor: grab; }
.sg-cv.is-drag { cursor: grabbing; }
.sg-cv-labels { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
.sg-cv-label { position: absolute; left: 0; top: 0; transform: translate(-50%, -100%); pointer-events: auto; cursor: pointer; white-space: nowrap; padding: .12rem .5rem .16rem; border-radius: .3rem;
  background: rgba(13, 36, 35, .78); color: #f3e6c8; font-family: var(--f-display, serif); font-size: .82rem; line-height: 1.15; border: 1px solid rgba(124, 116, 80, .396); box-shadow: 0 2px 6px rgba(0,0,0,.35); text-align: center; will-change: transform; }
.sg-cv-label small { display: block; font-size: .64rem; opacity: .78; font-family: inherit; letter-spacing: .04em; }
.sg-cv-label::after { content: ''; position: absolute; left: 50%; top: 100%; width: 1px; height: .5rem; background: rgba(214, 170, 90, .7); }
.sg-cv-label.is-sel { background: rgba(120, 34, 24, .92); border-color: rgba(124, 116, 80, .72); color: #fff3d0; z-index: 3; }
.sg-cv-label.is-near { border-color: rgba(124, 116, 80, .72); }
.sg-cv-label.is-near b { color: #ffd870; font-weight: normal; margin-left: .3em; font-size: .7rem; }
.sg-cv-label.is-up { animation: sg-cv-pop .9s ease-out; }
.sg-cv-label.is-minor { font-size: .7rem; opacity: .9; }
@keyframes sg-cv-pop { 0% { box-shadow: 0 0 0 0 rgba(124, 116, 80, .684); } 100% { box-shadow: 0 0 0 1.4rem rgba(124, 116, 80, 0); } }
.sg-cv-head { position: absolute; left: var(--sg-edge, .6rem); top: 4.9rem; display: flex; align-items: center; gap: .6rem; padding: .4rem .7rem .45rem .8rem; border-radius: .5rem; pointer-events: auto; cursor: default; max-width: calc(100% - 2 * var(--sg-edge, .6rem)); }
.sg-cv-title { font-family: var(--f-display, serif); font-size: 1.25rem; color: var(--gold-hi, #f0d9a0); line-height: 1.1; white-space: nowrap; }
.sg-cv-title small { display: block; font-size: .72rem; opacity: .8; color: #e8dcc0; margin-top: .1rem; }
.sg-cv-clock { font-size: .78rem; color: #e8dcc0; opacity: .85; white-space: nowrap; }
.sg-cv-tools { position: absolute; left: var(--sg-edge, .6rem); top: 8.6rem; display: flex; flex-direction: column; gap: .35rem; pointer-events: auto; }
.sg-cv-chip { position: absolute; left: var(--sg-edge, .6rem); bottom: var(--sg-edge, .6rem); width: min(21rem, calc(100% - 2 * var(--sg-edge, .6rem))); padding: .7rem .85rem .75rem; border-radius: .5rem; pointer-events: auto; cursor: default; color: #ded2b6; box-shadow: 0 6px 18px rgba(0,0,0,.4); animation: sg-cv-in .18s ease-out; }
@keyframes sg-cv-in { from { opacity: 0; transform: translateY(.6rem); } to { opacity: 1; transform: none; } }
.sg-cv-chip.is-same { animation: none; }
.sg-cv-chip h4 { margin: 0 1.6rem .25rem 0; font-family: var(--f-display, serif); font-size: 1.12rem; font-weight: normal; color: #e38d82; display: flex; align-items: baseline; gap: .5rem; flex-wrap: wrap; }
.sg-cv-chip h4 em { font-style: normal; font-size: .8rem; color: #ceb297; }
.sg-cv-pips { display: inline-flex; gap: .16rem; margin-left: auto; }
.sg-cv-pips i { width: .5rem; height: .5rem; border-radius: 50%; border: 1px solid rgba(124, 116, 80, .72); background: transparent; }
.sg-cv-pips i.on { background: #b8452f; border-color: #7a2a1a; }
.sg-cv-drv { font-size: .82rem; display: flex; justify-content: space-between; gap: .6rem; margin: .1rem 0 .2rem; }
.sg-cv-bar { height: .42rem; border-radius: .3rem; background: rgba(150, 180, 160, .132); overflow: hidden; margin-bottom: .4rem; }
.sg-cv-bar i { display: block; height: 100%; background: linear-gradient(90deg, #b8452f, #d8a838); border-radius: .3rem; transition: width .5s ease; }
.sg-cv-bar.is-near i { background: linear-gradient(90deg, #d8a838, #ffe08a); }
.sg-cv-txt { font-size: .74rem; line-height: 1.4; color: #ded2b6; margin: 0 0 .5rem; }
.sg-cv-cmds { display: flex; flex-wrap: wrap; gap: .4rem; }
.sg-cv-cmds .sg-btn.is-off { opacity: .55; }
.sg-cv-x { position: absolute; right: .45rem; top: .4rem; width: 1.5rem; height: 1.5rem; border: 0; background: transparent; color: #ceb297; font-size: 1.1rem; line-height: 1; cursor: pointer; }
.sg-cv-hint { position: absolute; left: 34%; bottom: .5rem; transform: translateX(-50%); font-size: .72rem; color: #f3e6c8; background: rgba(11, 29, 28, .55); padding: .2rem .7rem; border-radius: 1rem; pointer-events: none; transition: opacity .8s; white-space: nowrap; }
.sg-cv-veil { position: absolute; inset: 0; background: #0b1d1c; display: flex; align-items: center; justify-content: center; color: #f0d9a0; font-family: var(--f-display, serif); font-size: 1.6rem; letter-spacing: .4em; transition: opacity .5s ease; pointer-events: none; }
.sg-cv-veil.is-off { opacity: 0; }
html.sg-cityview .sg-agenda, html.sg-cityview .sg-lantern, html.sg-cityview .sg-missions { display: none !important; }
html.sg-cityview.sg-cv-nodock .sg-citypanel { display: none !important; }
html.sg-cityview .sg-citypanel .sg-cp-enter { outline: 2px solid rgba(124, 116, 80, .72); }
@media (max-height: 480px) {
  .sg-cv-head { top: 3.9rem; left: calc(var(--sg-edge, .6rem) + 4.3rem); padding: .25rem .5rem .3rem .6rem; gap: .4rem; }
  .sg-cv-title { font-size: 1rem; } #ui .sg-cv-title small { font-size: max(var(--fs-min, 13px), .62rem); }
  .sg-cv-tools { top: 5.4rem; }
  .sg-cv-chip { width: min(18.5rem, 62%); padding: .5rem .65rem .55rem; }
  .sg-cv-chip h4 { font-size: 1rem; } .sg-cv-txt { display: none; } .sg-cv-hint { display: none; }
  .sg-cv-label { font-size: max(var(--fs-min, 13px), .74rem); padding: .06rem .4rem .1rem; } .sg-cv-label small, #ui .sg-cv-label small { display: none; }
}
html.sg-short.sg-cityview .sg-endseal { display: none !important; }
}
`;
  let cssDone = false;
  function ensureCss() { if (cssDone || typeof document === 'undefined') return; cssDone = true; const s = document.createElement('style'); s.id = 'sg-cityview-css'; s.textContent = CSS; document.head.appendChild(s); }
  const esc = s => (SG.esc ? SG.esc(s) : String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch])));
  const HOURS = [[5, '黎明'], [7, '清晨'], [10, '上午'], [13, '午后'], [16, '傍晚'], [18.5, '黄昏'], [19.5, '入夜'], [24, '夜']];
  const hourName = h => { let n = '夜'; for (const [t, s] of HOURS) if (h >= t) n = s; return h < 5 ? '夜' : n; };
  const SEEN = new Map();      // 城键 → 上次离开时的阶段（只在本次游戏会话里记，不存档）
  const isPhone = () => { try { const q = new URLSearchParams(location.search).get('cvtier'); if (q === 'phone') return true; if (q === 'desktop') return false; } catch (e) { /* 无地址栏 */ } return Math.min(window.innerWidth, window.innerHeight) < 500 || (SG.isTouch && Math.max(window.innerWidth, window.innerHeight) < 1000); };

  /**
   * 画面：场景 + 镜头 + 标签 / 信息签 / 手势。游戏里由 SG.CityView.open 建；测试页直接 new。
   * o: { ctxOf: () => ctx（每次轮询重算）, name, tier, host（放界面的元素）, standalone（测试页：不动游戏的 HUD）, commands: (name, btn) => void, mine, hourOf: () => 小时, onClose }
   */
  class CityScreen {
    constructor(o) {
      this.inkParams = { sat: 0.8, gain: 0.9, contrast: 0.4, toneS: 0.45, glow: 0.1, line: 0.7, stroke: 0.06, cline: 0.32, vignette: 0.42 };   // 与画里的城同一个调子
      ensureCss();
      this.o = o; this.tier = o.tier || (isPhone() ? 'phone' : 'desktop'); this.phone = this.tier === 'phone';
      const ctx = o.ctxOf();
      this.keyName = ctx.c.key || ctx.c.name;
      // 上次见到的阶段：先按旧的建，建完再升上去（让玩家看见变化）
      const seen = o.remember !== false ? SEEN.get(this.keyName) : null, nowSt = CL.stages(ctx);
      let start = nowSt; this.pendingUps = false;
      if (seen && seen.family === ctx.family) { start = Object.assign({}, nowSt); for (const k of Object.keys(nowSt)) if (seen.stages[k] != null && seen.stages[k] >= 0 && nowSt[k] > seen.stages[k]) { start[k] = seen.stages[k]; this.pendingUps = true; } }
      const hour = o.hourOf ? o.hourOf() : 10;
      this.world = new CityScene({ ctx, tier: this.tier, hour, stages: start });
      this.scene = this.world.scene;
      this.rig = new CityCamera({ phone: this.phone }); this.camera = this.rig.cam;
      this.rig.dist = this.rig.maxD; this.rig.goal = Object.assign({}, this.rig.home);
      this.queue = this.world.steps(); this.total = this.queue.length; this.ready = false; this.buildMs = 0; this.slices = 0; this.maxSlice = 0; this.stepMs = [];
      this.pollT = 0; this.sel = null; this.labels = new Map(); this.closed = false; this.hourShown = hour; this.t = 0;
      this._dom(); this._input();
    }

    // ---------------------------------------------------------------- 界面 --
    _dom() {
      const o = this.o, el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
      const root = this.root = el('div', 'sg-screen sg-cv');
      this.labelBox = root.appendChild(el('div', 'sg-cv-labels'));
      const head = this.head = root.appendChild(el('div', 'sg-cv-head sg-lacquer'));
      this.title = head.appendChild(el('div', 'sg-cv-title'));
      this.clock = head.appendChild(el('div', 'sg-cv-clock'));
      const mkBtn = (parent, label, fn, opts) => { if (SG.UI && SG.UI.button) return SG.UI.button(parent, label, fn, opts || { size: 'small' }); const b = el('button', 'sg-btn', label); b.type = 'button'; b.addEventListener('click', fn); parent.appendChild(b); return b; };
      this.mkBtn = mkBtn;
      this.exitBtn = mkBtn(head, '出城', () => this.close(), { size: 'small', kind: 'primary', className: 'sg-cv-exit' });
      this.exitBtn.setAttribute('aria-label', '出城');
      this.tools = root.appendChild(el('div', 'sg-cv-tools'));
      if (!o.standalone && this.phone && o.mine) this.dockBtn = mkBtn(this.tools, '指令', () => this.toggleDock(), { size: 'small', className: 'sg-cv-dock' });
      this.homeBtn = mkBtn(this.tools, '全景', () => { this.rig.reset(); }, { size: 'small', className: 'sg-cv-home' });
      this.hint = root.appendChild(el('div', 'sg-cv-hint', this.phone || SG.isTouch ? '拖动平移 · 双指缩放 / 旋转 · 点建筑看详情' : '拖动平移 · 滚轮缩放 · 右键拖动旋转 · 点建筑看详情 · Esc 出城'));
      this.veil = root.appendChild(el('div', 'sg-cv-veil', '入 城'));
      for (const e of [head, this.tools]) for (const t of ['pointerdown', 'pointerup', 'wheel', 'dblclick']) e.addEventListener(t, ev => ev.stopPropagation());
      const host = o.host || (SG.UI && SG.UI.layer && SG.UI.layer('screens')) || document.body;
      if (o.standalone) host.appendChild(root); else host.insertBefore(root, host.firstChild);
      this._title();
      setTimeout(() => { if (this.hint) this.hint.style.opacity = '0'; }, 9000);
    }
    _title() {
      const w = this.world, lv = w.level, fam = CL.FAMILY_ZH && CL.FAMILY_ZH[w.family] ? CL.FAMILY_ZH[w.family] : w.S.zh;
      this.title.innerHTML = esc(this.o.name || w.ctx.c.name || '') + '<small>' + esc(CL.LEVEL_NAMES[lv]) + ' · ' + '一二三四五'[lv] + '级 · ' + esc(fam) + (this.o.mine === false ? ' · 他国之城（只可观看）' : '') + '</small>';
      this.clock.textContent = hourName(this.hourShown);
    }
    toggleDock(show) {
      const cl = document.documentElement.classList, hide = show != null ? !show : !cl.contains('sg-cv-nodock');
      cl.toggle('sg-cv-nodock', hide); this._layout();
    }
    _layout() {
      const w = (SG.Gfx && SG.Gfx.width) || window.innerWidth, h = (SG.Gfx && SG.Gfx.height) || window.innerHeight;
      let panel = 0;
      if (!this.o.standalone) { const p = document.querySelector('.sg-citypanel'); if (p && p.offsetParent !== null) { const r = p.getBoundingClientRect(); if (r.width > 0 && r.width < w * 0.62) panel = Math.max(0, w - r.left); } }
      this.panelPx = panel; this.rig.resize(this.o.w || w, this.o.h || h, panel);
    }
    resize(w, h) { this.o.w = null; this.o.h = null; this._layout(); }

    // ---------------------------------------------------------------- 手势 --
    _input() {
      const root = this.root, P = this.ptr = new Map();
      let moved = 0, downAt = 0, lastTap = 0, lastTapPos = [0, 0], pinch = null, lastT = 0;
      const pos = e => { const r = root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      this._on = (t, type, fn, opt) => { t.addEventListener(type, fn, opt); (this._offs || (this._offs = [])).push(() => t.removeEventListener(type, fn, opt)); };
      this._on(root, 'contextmenu', e => e.preventDefault());
      this._on(root, 'pointerdown', e => {
        if (e.target.closest && e.target.closest('.sg-cv-chip, .sg-cv-head, .sg-cv-tools')) return;
        try { root.setPointerCapture(e.pointerId); } catch (err) { /* 合成事件 */ }
        const p = pos(e); P.set(e.pointerId, { x: p[0], y: p[1], sx: p[0], sy: p[1], btn: e.button, type: e.pointerType, label: e.target.closest ? e.target.closest('.sg-cv-label') : null });
        if (P.size === 1) { moved = 0; downAt = now(); lastT = now(); }
        if (P.size === 2) { const a = [...P.values()]; pinch = { d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), a: Math.atan2(a[1].y - a[0].y, a[1].x - a[0].x), cx: (a[0].x + a[1].x) / 2, cy: (a[0].y + a[1].y) / 2 }; moved = 99; }
        this.rig.touch(); this.rig.vx = this.rig.vz = 0;
      });
      this._on(root, 'pointermove', e => {
        const q = P.get(e.pointerId); if (!q) return;
        const p = pos(e), dx = p[0] - q.x, dy = p[1] - q.y; q.x = p[0]; q.y = p[1];
        const t = now(), dt = Math.max(0.001, (t - lastT) / 1000); lastT = t;
        if (P.size === 1) {
          moved += Math.abs(dx) + Math.abs(dy);
          if (moved < 6) return;
          root.classList.add('is-drag');
          if (q.type === 'mouse' && (q.btn === 2 || q.btn === 1)) this.rig.rotate(-dx * 0.006, dy * 0.12);
          else this.rig.pan(dx, dy, dt);
        } else if (P.size === 2 && pinch) {
          const a = [...P.values()], d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), an = Math.atan2(a[1].y - a[0].y, a[1].x - a[0].x), cx = (a[0].x + a[1].x) / 2, cy = (a[0].y + a[1].y) / 2;
          if (pinch.d > 8 && d > 8) this.rig.zoom(pinch.d / d, cx, cy);
          let da = an - pinch.a; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
          if (Math.abs(da) < 0.5) this.rig.rotate(da);
          this.rig.pan(cx - pinch.cx, cy - pinch.cy, 0);
          pinch = { d, a: an, cx, cy };
        }
      });
      const up = e => {
        const q = P.get(e.pointerId); if (!q) return;
        P.delete(e.pointerId); if (P.size < 2) pinch = null;
        if (P.size === 0) root.classList.remove('is-drag');
        if (P.size > 0 || e.type === 'pointercancel') return;
        if (moved >= 6 || now() - downAt > 600 || (q.type === 'mouse' && q.btn !== 0)) return;
        // 点按：选中；双击 / 双点：拉近
        const t = now(), dbl = t - lastTap < 340 && Math.hypot(q.x - lastTapPos[0], q.y - lastTapPos[1]) < 28;
        lastTap = t; lastTapPos = [q.x, q.y];
        if (!this.ready) return;
        const id = q.label ? q.label.dataset.id : this.world.pick(this.rig.ray(q.x, q.y));
        if (dbl) { const a = id ? this.world.anchor(id) : null, g = a ? [a.x, a.z] : this.rig.ground(q.x, q.y); if (g) this.rig.focus(g[0], g[1], a ? clamp((a.r || 8) * 4.2, this.rig.minD + 6, 60) : Math.max(this.rig.minD + 8, this.rig.dist * 0.55)); lastTap = 0; }
        this.select(id || null);
      };
      this._on(root, 'pointerup', up); this._on(root, 'pointercancel', up);
      this._on(root, 'wheel', e => { e.preventDefault(); if (e.target.closest && e.target.closest('.sg-cv-chip')) return; const p = pos(e); this.rig.wheel(Math.exp(clamp(e.deltaY * (e.deltaMode ? 30 : 1), -140, 140) * (e.ctrlKey ? 0.008 : 0.0018)), p[0], p[1]); }, { passive: false });
      const typing = e => { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable); };
      const blocked = () => this.closed || (!this.o.standalone && ((SG.UI && SG.UI.anyModal && SG.UI.anyModal()) || (SG.Gfx && SG.Gfx.topScreen && SG.Gfx.topScreen() !== this)));
      this._on(window, 'keydown', e => {
        if (typing(e) || blocked() || e.ctrlKey || e.metaKey || e.altKey) return;
        const k = e.key.length === 1 ? e.key.toLowerCase() : e.key.toLowerCase();
        if (k === 'escape') { e.preventDefault(); e.stopPropagation(); if (this.sel) this.select(null); else this.close(); return; }
        if (k === 'home') { e.preventDefault(); this.rig.reset(); return; }
        if ('wasdqerf=+-'.indexOf(k) >= 0 || k.indexOf('arrow') === 0) { this.rig.keys.add(k); e.preventDefault(); }
      });
      this._on(window, 'keyup', e => { const k = e.key.toLowerCase(); this.rig.keys.delete(k); });
      this._on(window, 'blur', () => this.rig.keys.clear());
    }

    // ---------------------------------------------------------------- 选中与信息签 --
    select(id) {
      this.sel = id; this.world.select(id);
      for (const [k, l] of this.labels) l.el.classList.toggle('is-sel', k === id);
      this._chip();
    }
    _chip() {
      const id = this.sel, I = id ? info(this.world, id) : null;
      if (!I) { if (this.chip) { this.chip.remove(); this.chip = null; } return; }
      // 内容没变就不动它（轮询每半秒来一次：重建会打断正在按下的按钮，也会让入场动画闪）
      const states = this.o.mine !== false && this.o.commands ? I.cmds.map(n => { const st = this.o.cmdState ? this.o.cmdState(n) : { ok: true }; return st ? (st.ok ? 1 : 0) : -1; }) : [];
      const sig = JSON.stringify([id, I.title, I.stageName, I.stage, I.driver, I.bonus, I.next, I.near, I.pct == null ? 1 : Math.round(I.pct * 100), I.text, I.cmds, states]);
      if (this.chip && this.chip._sig === sig) return;
      const fresh = !this.chip || this.chip._id !== id;
      if (this.chip) { this.chip.remove(); this.chip = null; }
      const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
      const chip = this.chip = el('div', 'sg-cv-chip sg-paper' + (fresh ? '' : ' is-same'));
      chip._sig = sig; chip._id = id;
      let pips = ''; if (I.stage >= 0) { pips = '<span class="sg-cv-pips" aria-label="第 ' + (I.stage + 1) + ' 阶，共 5 阶">'; for (let i = 0; i < 5; i++) pips += '<i' + (i <= I.stage ? ' class="on"' : '') + '></i>'; pips += '</span>'; }
      chip.appendChild(el('h4', null, esc(I.title) + '<em>' + esc(I.stageName || '') + '</em>' + pips));
      if (I.driver) {
        chip.appendChild(el('div', 'sg-cv-drv', '<span>' + esc(I.driver) + (I.bonus ? '（另 +' + I.bonus + ' 阶）' : '') + '</span><span>' + (I.next != null ? (I.near ? '<b style="color:#a8641a">将成</b> · ' : '') + '下一阶 ' + esc(I.next) : '已至鼎盛') + '</span>'));
        const bar = chip.appendChild(el('div', 'sg-cv-bar' + (I.near ? ' is-near' : ''), '<i style="width:' + Math.round((I.pct == null ? 1 : I.pct) * 100) + '%"></i>')); bar.setAttribute('role', 'progressbar');
      }
      if (I.text) chip.appendChild(el('p', 'sg-cv-txt', esc(I.text)));
      const cmds = chip.appendChild(el('div', 'sg-cv-cmds'));
      if (this.o.mine !== false && this.o.commands) for (const name of I.cmds) {
        const st = this.o.cmdState ? this.o.cmdState(name) : { ok: true };
        if (!st) continue;
        const b = this.mkBtn(cmds, esc(name), () => this.o.commands(name, b), { size: 'small', kind: st.ok ? 'primary' : undefined });
        b.dataset.cmd = name; if (!st.ok) b.classList.add('is-off');
      } else if (this.o.mine === false) cmds.appendChild(el('span', 'sg-cv-txt', '他国之城：只可观看。'));
      const x = chip.appendChild(el('button', 'sg-cv-x', '×')); x.type = 'button'; x.setAttribute('aria-label', '关闭'); x.addEventListener('click', () => this.select(null));
      for (const t of ['pointerdown', 'pointerup', 'dblclick']) chip.addEventListener(t, ev => ev.stopPropagation());
      this.root.appendChild(chip);
    }

    // ---------------------------------------------------------------- 标签 --
    _syncLabels() {
      const w = this.world, want = new Map();
      for (const id of Object.keys(w.parts)) { const st = w.stages[id]; if (st == null || st < 0) continue; want.set(id, { name: CL.nameOf(id, w.family), sub: CL.stageName(id, w.family, st), near: !!(w.near && w.near[id]) }); }
      for (const e of w.extra) want.set(e.id, { name: e.label, sub: e.sub, minor: true });
      if (w.building && w.sites[w.building] && !want.has('proj:' + w.building)) { /* 工地的标签由脚手架代表 */ }
      for (const [id, l] of this.labels) if (!want.has(id)) { l.el.remove(); this.labels.delete(id); }
      for (const [id, v] of want) {
        let l = this.labels.get(id);
        if (!l) { const e = document.createElement('div'); e.className = 'sg-cv-label'; e.dataset.id = id; this.labelBox.appendChild(e); l = { el: e, key: '' }; this.labels.set(id, l); }
        const key = v.name + '|' + v.sub + '|' + (v.near ? 1 : 0);
        if (key !== l.key) { l.key = key; l.el.innerHTML = esc(v.name) + (v.near ? '<b>将成</b>' : '') + '<small>' + esc(v.sub || '') + '</small>'; l.el.classList.toggle('is-near', !!v.near); l.el.classList.toggle('is-minor', !!v.minor); }
        l.el.classList.toggle('is-sel', id === this.sel);
      }
    }
    _placeLabels() {
      const w = this.world, cam = this.camera, W = this.rig.w, H = this.rig.h, far = this.rig.dist > 132, used = [];
      const order = ['palace', 'market', 'walls', 'workshop', 'houses', 'farms', 'barracks', 'temple', 'granary', 'harbour', 'drill', 'academy', 'stables', 'shop', 'tavern', 'treasury'];
      const ids = [...this.labels.keys()].sort((a, b) => (a === this.sel ? -1 : b === this.sel ? 1 : 0) || ((order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99)));
      for (const id of ids) {
        const l = this.labels.get(id), a = w.anchor(id);
        if (!a) { l.el.style.display = 'none'; continue; }
        _v.set(a.x, (a.h || 4) + 1.2, a.z).project(cam);
        const x = (_v.x * 0.5 + 0.5) * W, y = (-_v.y * 0.5 + 0.5) * H;
        let show = _v.z < 1 && x > 20 && x < W - 20 - (this.panelPx || 0) && y > 60 && y < H - 6 && !(far && l.el.classList.contains('is-minor'));
        const bw = (l.el.offsetWidth || 70) / 2 + 3, bh = (l.el.offsetHeight || 30) + 4;
        // 名牌占 [x ± bw] × [y − bh, y]：与已放的相交就让位（选中的那块永远显示）
        if (show && id !== this.sel) for (const u of used) if (Math.abs(u[0] - x) < u[2] + bw && y - bh < u[1] && u[1] - u[3] < y) { show = false; break; }
        if (!show) { l.el.style.display = 'none'; continue; }
        used.push([x, y, bw, bh]);
        l.el.style.display = ''; l.el.style.transform = 'translate(-50%, -100%) translate(' + x.toFixed(1) + 'px,' + (y - 6).toFixed(1) + 'px)';
      }
    }

    // ---------------------------------------------------------------- 每帧 --
    update(dt) {
      if (this.closed) return;
      this.t += dt;
      // 分片建造：每帧至多 ~14 ms
      if (this.queue.length) {
        const t0 = now(); let n = 0;
        while (this.queue.length && (n === 0 || now() - t0 < 10)) { const s0 = now(); this.queue.shift()(); const d = now() - s0; this.maxSlice = Math.max(this.maxSlice, d); this.buildMs += d; this.stepMs.push(Math.round(d)); n++; }
        this.slices++;
        if (!this.queue.length) this._ready();
      }
      this.rig.update(dt, this.ptr && this.ptr.size > 0);
      this.world.focus = { x: this.rig.tx, y: 2, z: this.rig.tz };
      // 时辰：跟着游戏里的钟慢慢走
      if (this.o.hourOf) { const want = this.o.hourOf(); let d = want - this.hourShown; if (Math.abs(d) > 12) d -= Math.sign(d) * 24; this.hourShown = Math.abs(d) < 0.01 ? want : (this.hourShown + d * Math.min(1, dt * 0.9) + 24) % 24; this.world.setHour(this.hourShown); }
      this.world.update(dt, this.camera);
      if (this.ready) {
        this.pollT -= dt;
        if (this.pollT <= 0) { this.pollT = 0.5; this._poll(); }
        this._placeLabels();
      }
    }
    render(renderer) { renderer.render(this.scene, this.camera); this.frames = (this.frames || 0) + 1; }
    _ready() {
      this.ready = true; this._layout(); this._syncLabels(); this._title();
      this.veil.classList.add('is-off');
      try { if (SG.Gfx && SG.Gfx.renderer) this.world.mood.prewarm(SG.Gfx.renderer, this.camera); } catch (e) { /* 预热只是优化 */ }
      if (this.pendingUps) { this.upAt = this.t + 1.4; }
    }
    /** 轮询：数值过了门槛就当场升级（升了阶的建筑长出来、放金光、横幅报喜）。 */
    _poll(force) {
      if (this.o.shouldClose && this.o.shouldClose()) { this.close(); return; }
      if (this.upAt && this.t < this.upAt && !force) return;
      this.upAt = 0;
      let ctx; try { ctx = this.o.ctxOf(); } catch (e) { return; }
      const ups = this.world.refresh(ctx);
      const hr = hourName(this.o.clockOf ? this.o.clockOf() : this.hourShown); if (this.clock.textContent !== hr) this.clock.textContent = hr;
      if (ups.length || this.world.level !== this._lvl) { this._lvl = this.world.level; this._title(); }
      this._syncLabels();
      if (ups.length) {
        const w = this.world, names = ups.map(u => CL.nameOf(u.id, w.family) + '「' + CL.stageName(u.id, w.family, u.to) + '」');
        for (const u of ups) { const l = this.labels.get(u.id); if (l) { l.el.classList.remove('is-up'); void l.el.offsetWidth; l.el.classList.add('is-up'); } }
        try { if (SG.UI && SG.UI.toast) SG.UI.toast('城中新貌：' + names.slice(0, 3).join('、') + (names.length > 3 ? ' 等 ' + names.length + ' 处' : '')); } catch (e) { /* 无界面 */ }
        try { if (SG.UI && SG.UI.sfx) SG.UI.sfx('ui-coins', 0.5); } catch (e) { /* 无声 */ }
        if (ups.length === 1 && !this.ptr.size) { const a = w.anchor(ups[0].id); if (a) this.rig.focus(a.x, a.z, clamp(Math.max(this.rig.dist * 0.8, 40), 30, 80)); }
        this.lastUps = ups;
      }
      if (this.sel) { if (!info(this.world, this.sel)) this.select(null); else this._chip(); }
    }

    close() {
      if (this.closed) return;
      this.closed = true;
      if (this.o.remember !== false) SEEN.set(this.keyName, { family: this.world.family, stages: Object.assign({}, this.world.stages) });
      for (const f of this._offs || []) f();
      this.root.remove();
      this.world.dispose();
      if (this.o.onClose) this.o.onClose(this);
    }
  }

  // ====================================================================== 游戏里的入口 ==
  let live = null, marchWrapped = false;
  const View = {
    Scene: CityScene, Camera: CityCamera, Screen: CityScreen, info, SEEN,
    get current() { return live; },
    isOpen(city) { return !!live && (city == null || live.city === city || (city && live.city && live.city.id === city.id)); },
    canBuild(city) { return !!(city && SG.Gfx && SG.Gfx.renderer); },
    /** 进城。画面推上去就返回（不等关闭）：指令坞照常可用。再按一次「入城」= 出城。 */
    open(city) {
      const g = SG.G;
      if (!g || !city || !SG.Gfx || !SG.Gfx.pushScreen) return Promise.resolve(false);
      if (live) { const same = live.city === city; View.close(); if (same) return Promise.resolve(false); }
      const ss = SG.Game && SG.Game.strategy, shell = SG.Shell, mine = city.owner === g.player;
      let first; try { first = CL.ctxFor(g, city); } catch (e) { console.warn('CityView: ' + e.message); return Promise.resolve(false); }
      const fixed = { coastal: first.coastal, river: first.river, waterSide: first.waterSide };
      const tile = name => (shell && shell.tile ? shell.tile(name) : null);
      const PV = SG.PaintCityView, painted = !!(PV && PV.can(first)), Cls = painted ? PV.Screen : CityScreen;      // 有画的进画里；取不到画才用三维
      const scr = new Cls({
        name: city.name, mine,
        develop: kind => { if (ss && ss.do) ss.do(() => ss.cmdDevelop(city, kind)); },
        busy: () => !!(ss && ss.busy),
        onFail: () => { PV.dead = true; View.close(); View.open(city); },
        ctxOf: () => CL.ctxFor(g, city, fixed),
        clockOf: () => (SG.Clock && SG.Clock.hour ? SG.Clock.hour() : 10),      // 题头写的是游戏里的时辰
        // 游戏里的一天从 07:00 走到 20:00（令牌用完入暮）：清晨那段压到 09:20 以后，免得一进城总是灰蒙蒙的晨色
        hourOf: () => { const h = SG.Clock && SG.Clock.hour ? SG.Clock.hour() : 10; return h >= 7 && h < 13.5 ? 9.35 + (h - 7) * (13.5 - 9.35) / 6.5 : h; },
        cmdState: name => { const b = tile(name); return b ? { ok: !b._why } : null; },
        commands: (name, btn) => {
          const b = tile(name);
          if (!b) { if (SG.UI && SG.UI.toast) SG.UI.toast('「' + name + '」此刻不可用。'); return; }
          if (b._why) { if (SG.UI && SG.UI.deny) SG.UI.deny(btn, '<span class="sg-cmd-name">' + esc(name) + '</span>' + b._why); return; }
          if (b._action) b._action();
        },
        shouldClose: () => !!(ss && (ss.endMonth || ss.selected !== city.id)) || SG.G !== g || (SG.Gfx.topScreen && SG.Gfx.topScreen() !== scr),
        onClose: () => View._closed(scr),
      });
      scr.city = city; live = scr;
      // 画面被别的全屏场景盖住时收不到 update：另设一只看门的钟，月末 / 换了城 / 被盖住都照样出城
      scr._watch = setInterval(() => { if (scr.closed) { clearInterval(scr._watch); return; } try { if (scr.o.shouldClose()) scr.close(); } catch (e) { scr.close(); } }, 300);
      const html = document.documentElement;
      html.classList.add('sg-cityview'); html.classList.toggle('sg-cv-nodock', painted || !!scr.phone); html.classList.toggle('sg-cv-paint', painted);
      SG.Gfx.pushScreen(scr);
      scr._layout();
      const rig = SG.Game && SG.Game.rig; if (rig) { scr._rigWas = rig.inputEnabled; rig.inputEnabled = false; }
      // 出征 / 移动要用大地图：行军开始前先出城
      const map = SG.Game && SG.Game.map;
      if (map && map.march && !marchWrapped) { marchWrapped = true; const orig = map.march; map.march = function () { if (live) View.close(); return orig.apply(this, arguments); }; }
      return Promise.resolve(true);
    },
    toggle(city) { return View.open(city); },
    close() { if (live) live.close(); },
    _closed(scr) {
      if (live === scr) live = null;
      if (scr._watch) { clearInterval(scr._watch); scr._watch = 0; }
      try { SG.Gfx.popScreen(scr); } catch (e) { /* 已出栈 */ }
      const html = document.documentElement; html.classList.remove('sg-cityview', 'sg-cv-nodock', 'sg-cv-paint');
      const rig = SG.Game && SG.Game.rig; if (rig && scr._rigWas != null) rig.inputEnabled = scr._rigWas;
      try { const ss = SG.Game && SG.Game.strategy; if (ss && ss.refreshAll && !ss.busy) ss.refreshAll(); } catch (e) { /* 界面未就绪 */ }
    },
  };
  SG.CityView = View;
})();
