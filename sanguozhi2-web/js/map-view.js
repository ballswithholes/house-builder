'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 战略地图
     大地（js/land.js）＋ 城池、旗、行旅（js/paint-map.js）的外壳：建图、选城、行军、时刻。

   const map = new SG.MapView();
     await map.buildAsync(state, { region: 'china' | 'world' | 'auto', onProgress(p, label) })
     map.root  cities: Map<cityId, { city, pos, labelPos, mapX, mapY, size }>  bounds  region
     map.refresh(state)  select(cityId)  pick(sx, sy) → cityId | -1  march(from, to, color, seconds)  update(dt)
     map.setMood(what)   'title' | 时刻名 | 小时数 | null；followClock(on)：跟随 SG.Clock.hour()
     map.surfaceY(x, y)  terrainInfo(x, y) → 战场取材用的地形摘要
   ========================================================================== */
(function () {
  const SG = window.SG, M = SG.M;
  const MAP_HOUR = 16.3, TITLE_HOUR = 19.2;
  const _sphere = new THREE.Sphere(), _hit = new THREE.Vector3(), _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.5);
  const now = () => performance.now();
  let _titleT = -1, _titleUp = false, _titleForce = false;
  // 标题画面在不在（每半秒查一次）
  function titleUp() {
    if (_titleForce) return true;
    const t = now();
    if (t - _titleT > 500) { _titleT = t; _titleUp = !!(SG.Game && document.querySelector('.sg-title > .sg-title-hero')); }
    return _titleUp;
  }
  const defaultHour = () => (titleUp() ? TITLE_HOUR : MAP_HOUR);

  class MapView {
    constructor() {
      this.root = null; this.cities = new Map(); this.region = 'china'; this.time = 0; this.land = null;
      this.bounds = { xMin: 0, yMin: 0, xMax: 168, yMax: 150 };
      this._marchers = new Set(); this._selected = -1; this._token = null;
    }
    _regionOf(state, opts) {
      const r = opts && opts.region; if (r === 'china' || r === 'world') return r;
      return state.cities.some(c => { const p = SG.mapPos(c); return p.x < -30 || p.x > 198 || p.y < -30 || p.y > 180; }) ? 'world' : 'china';
    }
    async buildAsync(state, opts) {
      opts = opts || {};
      const token = this._token = { cancelled: false }, t0 = now(), say = (p, l) => { if (opts.onProgress) { try { opts.onProgress(p, l); } catch (e) { console.warn(e); } } };
      if (this.root) this._dispose();
      const region = this._regionOf(state, opts);
      say(0.08, '描绘山河');
      const L = await SG.Land.load(region); say(0.4, '描绘山河');
      await SG.PaintMap.prepare(region, state.month); say(0.75, '安置城池');
      if (this._token !== token) return null;
      this.region = region; this.land = L; this.cities.clear();
      const root = this.root = new THREE.Group(); root.name = 'MapView'; SG.Gfx.scene.add(root);
      const b = { xMin: 1e9, yMin: 1e9, xMax: -1e9, yMax: -1e9 };
      for (const c of state.cities) {
        const p = SG.mapPos(c), y = Math.max(0.05, L.surfaceY(p.x, p.y)), size = 0.8 + 0.5 * M.clamp01((c.population - 100000) / 600000);
        this.cities.set(c.id, { city: c, size, mapX: p.x, mapY: p.y, pos: SG.U(p.x, y, p.y), labelPos: SG.U(p.x, y + size * 1.6 + 0.6, p.y) });
        b.xMin = Math.min(b.xMin, p.x - 9); b.xMax = Math.max(b.xMax, p.x + 9); b.yMin = Math.min(b.yMin, p.y - 9); b.yMax = Math.max(b.yMax, p.y + 9);
      }
      for (const k in L.meta.isles || {}) { const [x, y] = L.meta.isles[k]; b.xMin = Math.min(b.xMin, x); b.xMax = Math.max(b.xMax, x); b.yMin = Math.min(b.yMin, y); b.yMax = Math.max(b.yMax, y); }
      this.bounds = b;
      SG.PaintMap.attach(this); this.refresh(state);
      this._moodVis = undefined; this.buildStats = { totalMs: now() - t0 }; say(1, '');
      return root;
    }
    _dispose() {
      for (const m of this._marchers) m.cancelled = true;
      SG.PaintMap.detach();
      if (this.root && this.root.parent) this.root.parent.remove(this.root);
      this.root = null; this.cities.clear();
    }
    dispose() { this._token = null; this._dispose(); }

    // ------------------------------------------------------------ 地形 --
    surfaceY(x, y) { return this.land ? this.land.surfaceY(x, y) : 0; }
    height(x, y) { return this.surfaceY(x, y); }
    terrainInfo(x, y) { return this.land ? Object.assign(this.land.info(x, y), { road: this.roadDist(x, y) }) : null; }
    // 离最近的大路多远（4 单位以外算 999）
    roadDist(x, y) {
      const L = this.land; if (!L || !L.roads) return 999;
      if (!L.roadIdx) {
        const I = L.roadIdx = new Map();
        for (const p of Object.values(L.roads)) for (let i = 1; i < p.length; i++) { const s = [p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]], k = Math.floor(s[0] / 4) + ',' + Math.floor(s[1] / 4); if (!I.has(k)) I.set(k, []); I.get(k).push(s); }
      }
      let d = 999; const a = Math.floor(x / 4), b = Math.floor(y / 4);
      for (let j = b - 1; j <= b + 1; j++) for (let i = a - 1; i <= a + 1; i++) for (const s of L.roadIdx.get(i + ',' + j) || []) {
        const ux = s[2] - s[0], uy = s[3] - s[1], t = M.clamp01(((x - s[0]) * ux + (y - s[1]) * uy) / (ux * ux + uy * uy || 1)); d = Math.min(d, Math.hypot(x - s[0] - ux * t, y - s[1] - uy * t));
      }
      return d;
    }
    cityDist(x, y) { let d = 1e9; for (const c of this.cities.values()) d = Math.min(d, Math.hypot(c.mapX - x, c.mapY - y)); return d; }

    // ------------------------------------------------------------ 时刻 --
    // 标题画面是灯笼亮起的黄昏，开局后是温暖的午后；followClock 跟随一局里的时钟。地图隐藏时（战斗借用主场景）还原
    setMood(what) {
      this._follow = false; _titleForce = what === 'title'; if (_titleForce) what = null;
      this._moodWant = what == null ? null : typeof what === 'number' ? what : (SG.LP && SG.LP.MOOD_HOURS && SG.LP.MOOD_HOURS[what] != null ? SG.LP.MOOD_HOURS[what] : MAP_HOUR);
      return this._applyMood(this._moodWant != null ? this._moodWant : defaultHour());
    }
    followClock(on) {
      _titleForce = false; this._follow = on !== false;
      if (this._follow && SG.Clock && typeof SG.Clock.hour === 'function') { this._moodWant = SG.Clock.hour(); this._applyMood(this._moodWant); }
      return this._follow;
    }
    get moodHour() { return this._moodHour != null ? this._moodHour : defaultHour(); }
    _applyMood(h) {
      const G = SG.Gfx; if (!G || !G.setMood || !G.mood) return null;
      if (this._moodPrev === undefined) { const st = G.moodState(); this._moodPrev = st ? st.hour : 12.5; }
      this._moodHour = h; if (!this.root || this.root.visible) G.setMood(h);
      return G.moodState();
    }
    _updateMood(dt) {
      const G = SG.Gfx; if (!G || !G.mood || !this.root) return;
      const vis = this.root.visible;
      if (vis !== this._moodVis) { this._moodVis = vis; if (vis) this._applyMood(this.moodHour); else if (this._moodPrev !== undefined) G.setMood(this._moodPrev); }
      if (!vis) return;
      const follow = this._follow && SG.Clock && typeof SG.Clock.hour === 'function';
      if (!follow && this._moodWant != null) return;
      const want = follow ? SG.Clock.hour() : defaultHour(), cur = this.moodHour; let d = want - cur; if (d > 12) d -= 24; else if (d < -12) d += 24;
      if (Math.abs(d) < 0.01) return;
      // 进入标题画面直接是黄昏；其余平滑过渡（一个月的白天看得见地走过）
      this._moodHour = !follow && want === TITLE_HOUR ? want : ((cur + Math.sign(d) * Math.min(Math.abs(d), Math.max(0.02, (follow ? 2 : 5) * dt))) % 24 + 24) % 24;
      G.setMood(this._moodHour);
    }

    // ------------------------------------------------------------ 城 --
    refresh(state) { for (const cv of this.cities.values()) cv.city = state.cities[cv.city.id] || cv.city; SG.PaintMap.owners(state); }
    select(id) { this._selected = id; SG.PaintMap.select(id); }
    // 视口像素 → 城（离射线最近的；没有点中就取附近的一座）
    pick(sx, sy) {
      if (!this.root) return -1;
      const ray = SG.Gfx.screenRay(sx, sy), px = SG.Game.rig ? 2 * Math.tan(17 * Math.PI / 180) * SG.Game.rig.distance / innerHeight : 0; let best = -1, bd = 1e9;      // 拉远时按像素放宽
      for (const cv of this.cities.values()) { _sphere.center.set(cv.pos.x, cv.pos.y + 0.8, cv.pos.z); _sphere.radius = Math.max(2.3, px * 9); if (!ray.intersectSphere(_sphere, _hit)) continue; const d = ray.distanceSqToPoint(_sphere.center); if (d < bd) { bd = d; best = cv.city.id; } }
      if (best >= 0 || !ray.intersectPlane(_plane, _hit)) return best;
      bd = Math.max(3.6, px * 14); for (const cv of this.cities.values()) { const d = cv.pos.distanceTo(_hit); if (d < bd) { bd = d; best = cv.city.id; } }
      return best;
    }
    async march(from, to, color, seconds) {
      const a = this.cities.get(typeof from === 'number' ? from : from.id), b = this.cities.get(typeof to === 'number' ? to : to.id);
      if (a && b && this.root) return SG.PaintMap.march(this, a, b, color, seconds === undefined ? 1.6 : seconds);
    }
    update(dt) {
      if (!this.root) return;
      if (!(dt >= 0)) dt = 0; this.time += dt;
      if (this.root.visible) SG.PaintMap.draw(dt);
      this._updateMood(dt);
    }
  }
  SG.MapView = MapView;
})();
