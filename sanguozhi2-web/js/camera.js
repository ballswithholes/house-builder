'use strict';
/* ==========================================================================
   三国志II 霸王的大陆 · 网页版 · 俯视相机
   ← View/CameraRig.cs：拖动平移、滚轮 / 双指缩放、点击选取、WASD / 方向键平移、Q/E 旋转
   输入只监听渲染画布（Pointer Events），DOM 界面自然会挡住画布上的操作。

   第二版（§4G 世界地图）新增：
     setBounds({ xMin, yMin, xMax, yMax })   限制镜头目标点的范围（地图坐标）
     setRegion(key | rect, pad = 0)          按 SG.World.regions[key]（或经纬度 / 地图矩形）设定范围
     useMap(mapView)                         按地图的构建范围配置镜头：'world' → 世界模式（见 setWorldMode），
                                             范围 = 整个世界；'china' → 与旧版完全相同
     setWorldMode(on)                        世界模式：可拉远到 maxDist 340 看到整个地区（俯角在 130 以内与旧版相同），
                                             远距离 focusMap / focusWorld 自动改为平滑飞行
     flyTo(mapX, mapY, dist, { duration, arc }) → Promise   平滑飞行（远距离时先拉高再降落），用户操作即中止
     fitRect({ xMin, yMin, xMax, yMax }, instant)          选择能看到整个矩形的距离并对准
     flying                                   是否正在飞行
   ========================================================================== */
(function () {
  const SG = window.SG;
  const M = SG.M;

  // Unity：Screen.dpi * 0.08 + 6（以 96 dpi 的 CSS 像素计）
  const DRAG_THRESHOLD = 96 * 0.08 + 6;
  const _ray = new THREE.Raycaster();
  const _ndc = new THREE.Vector2();
  const _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.5); // y = 0.5
  const _hit = new THREE.Vector3();
  const WORLD_MAX_DIST = 340;   // 世界模式的最远距离：可看到一整个地区（如整个欧洲或印度）

  class CameraRig {
    constructor(camera, dom) {
      this.camera = camera || SG.Gfx.camera;
      this.cam = this.camera;
      this.dom = dom || (SG.Gfx.renderer && SG.Gfx.renderer.domElement);
      this.target = new THREE.Vector3(56, 0, -50);
      this.desired = this.target.clone();
      this.distance = 70; this.desiredDistance = 70;
      this.minDist = 16; this.maxDist = 130;
      this.pitch = 52; this.yaw = 0; this.desiredYaw = 0;
      this.bounds = { xMin: 0, yMin: 0, xMax: 112, yMax: 100 }; // 地图坐标（Unity x / z）
      this.inputEnabled = true;
      this.onTap = [];
      // 世界模式（见 setWorldMode）：俯角按 pitchRefDist 以内的距离计算，autoFly 时远距离对焦改为飞行
      this.pitchRefDist = 0;
      this.autoFly = false;
      this.autoFlyMin = 60;
      this._fly = null;
      this._glide = null;             // 平滑缩放（见 _stepGlide）
      this.tilt = 0;                  // 立体地图里手动抬 / 压的俯角（度）
      this._min = this.minDist; this._max = this.maxDist; this._lim = null; this._lens = null;

      this._pointers = new Map();     // pointerId → { x, y, button, type }
      this._pressing = false; this._dragging = false;
      this._pressId = -1; this._pressX = 0; this._pressY = 0;
      this._hand = null;              // 手上的地图（见 _stepHand）
      this._lastPinch = -1;
      this._keys = new Set();
      this._handlers = [];
      if (this.dom) this._bind();
      this._applyPose();
    }

    // ------------------------------------------------------------ 公共接口 --
    focusMap(mapX, mapY, dist, instant) { this.focusWorld(SG.U(mapX, 0, mapY), dist, instant); }
    focusWorld(p, dist, instant) {
      this._glide = this._hand = null;
      if (dist === undefined) dist = -1;
      // 世界模式：远距离对焦改为平滑飞行
      if (!instant && this.autoFly) {
        const dx = p.x - this.target.x, dz = p.z - this.target.z;
        if (Math.hypot(dx, dz) > this.autoFlyMin) { this.flyTo(p.x, -p.z, dist); return; }
      }
      this._endFly();
      this.desired.set(p.x, p.y || 0, p.z);
      if (dist > 0) this.desiredDistance = dist;
      if (instant) {
        this._readLimit();
        this.distance = this.desiredDistance = M.clamp(this.desiredDistance, this._min, this._max);
        this._readLimit();
        this._clampDesired();
        this.target.copy(this.desired); this._squeeze(true);
        this._applyPose();
      }
    }
    // C# 名称兼容
    focus(p, dist, instant) { this.focusWorld(p, dist, instant); }

    // 镜头目标点的范围（地图坐标 Unity x / z）
    setBounds(b) {
      if (!b) return;
      this.bounds = { xMin: Math.min(b.xMin, b.xMax), yMin: Math.min(b.yMin, b.yMax), xMax: Math.max(b.xMin, b.xMax), yMax: Math.max(b.yMin, b.yMax) };
      this._clampDesired();
    }
    // 地区（SG.World.regions 的键，或 { lon0, lon1, lat0, lat1 } / { xMin, yMin, xMax, yMax }）→ 镜头范围；pad 为四周外扩
    setRegion(r, pad) {
      const W = SG.World;
      const rect = W && W.regionRect ? W.regionRect(r) : (r && r.xMin !== undefined ? r : null);
      if (!rect) return null;
      pad = pad || 0;
      this.setBounds({ xMin: rect.xMin - pad, yMin: rect.yMin - pad, xMax: rect.xMax + pad, yMax: rect.yMax + pad });
      return this.bounds;
    }
    // 世界模式：可拉远看到整个地区；俯角在 130 以内与旧版相同，更远时再略抬高；远距离对焦自动飞行
    setWorldMode(on) {
      if (on) { this.maxDist = WORLD_MAX_DIST; this.pitchRefDist = 130; this.autoFly = true; }
      else { this.maxDist = 130; this.pitchRefDist = 0; this.autoFly = false; }
      // 远裁剪面：世界模式拉远时远处的地区不被裁掉（旧版 700）
      const cam = this.camera;
      if (cam && cam.isPerspectiveCamera) {
        const far = on ? 1500 : 700;
        if (this._lens) this._lens.far = far;
        else if (cam.far !== far) { cam.far = far; cam.updateProjectionMatrix(); }
      }
      this.desiredDistance = M.clamp(this.desiredDistance, this.minDist, this.maxDist);
    }
    // 按 MapView 的构建范围配置：世界地图 → 世界模式 + 全图范围；中国地图 → 旧版设定
    useMap(map) {
      const world = !!(map && map.region === 'world');
      this.setWorldMode(world);
      if (map && map.bounds) this.setBounds(map.bounds);
    }
    // 平滑飞行到地图坐标（远距离时先拉高再降落）。返回 Promise（到达或被中止时完成）
    flyTo(mapX, mapY, dist, opts) {
      this._glide = this._hand = null;
      opts = opts || {};
      this._endFly();
      const b = this.bounds;
      const to = new THREE.Vector3(M.clamp(mapX, b.xMin, b.xMax), 0, -M.clamp(mapY, b.yMin, b.yMax));
      const from = this.target.clone();
      const d0 = this.distance, d1 = M.clamp(dist > 0 ? dist : this.desiredDistance, this.minDist, this.maxDist);
      const travel = Math.hypot(to.x - from.x, to.z - from.z);
      const dur = opts.duration > 0 ? opts.duration : M.clamp(0.45 + travel / 240, 0.5, 2.4);
      const arc = opts.arc === false ? 0 : Math.max(0, Math.min(this.maxDist, Math.max(d0, d1) + travel * 0.3) - Math.max(d0, d1));
      return new Promise(resolve => {
        this._fly = { from, to, d0, d1, arc, t: 0, dur, resolve };
      });
    }
    get flying() { return !!this._fly; }
    // 能看到整个矩形（地图坐标）所需的镜头距离（按当前视口宽高比与俯角估算，未按 minDist / maxDist 限制）
    fitDistance(r) {
      const cam = this.camera;
      const aspect = cam && cam.aspect > 0 ? cam.aspect : 16 / 9;
      const fov = (cam && cam.fov ? cam.fov : 34) * M.deg2rad;
      const w = Math.abs(r.xMax - r.xMin), h = Math.abs(r.yMax - r.yMin);
      const pitch = (this.pitch + 4) * M.deg2rad;
      const dH = h * Math.sin(pitch) / (2 * Math.tan(fov / 2)) * 1.05;
      const dW = w / (2 * Math.tan(fov / 2) * aspect) * 1.05;
      return Math.max(dH, dW);
    }
    // 对准矩形中心，并选择能看到整个矩形的距离（按当前视口宽高比与俯角估算）
    fitRect(r, instant) {
      const d = M.clamp(this.fitDistance(r), this.minDist, this.maxDist);
      const cx = (r.xMin + r.xMax) / 2, cy = (r.yMin + r.yMax) / 2;
      if (instant) this.focusMap(cx, cy, d, true);
      else return this.flyTo(cx, cy, d);
      return Promise.resolve();
    }
    _endFly() {
      const f = this._fly;
      if (!f) return;
      this._fly = null;
      this.desired.copy(this.target);
      this.desiredDistance = this.distance;
      try { f.resolve(); } catch (e) { /* 忽略 */ }
    }

    update(dt) {
      if (!(dt >= 0)) dt = 0;
      if (this.inputEnabled) this._keyboard(dt);
      const f = this._fly;
      if (f) {
        this._readLimit(); this._squeeze(true);
        // 飞行：目标点按缓动曲线移动，距离 = 起止距离插值 + 中途抬高
        f.t = Math.min(1, f.t + dt / f.dur);
        const t = f.t, k = t * t * t * (t * (t * 6 - 15) + 10);
        this.target.lerpVectors(f.from, f.to, k);
        this.distance = M.clamp(M.lerp(f.d0, f.d1, k) + f.arc * Math.sin(Math.PI * k), this._min, this._max);
        this.desired.copy(this.target);
        this._clampDesired(); this.target.copy(this.desired);
        this.desiredDistance = this.distance;
        this.yaw = M.lerpAngle(this.yaw, this.desiredYaw, 1 - Math.exp(-dt * 10));
        if (t >= 1) {
          this._fly = null;
          this.distance = this.desiredDistance = M.clamp(f.d1, this._min, this._max);
          try { f.resolve(); } catch (e) { /* 忽略 */ }
        }
        this._applyPose();
        return;
      }
      const k = 1 - Math.exp(-dt * 10);
      this._readLimit(); this._squeeze();
      this.desiredDistance = M.clamp(this.desiredDistance, this._min, this._max);
      if (this._hand && !this._glide) { this._stepHand(dt); this.distance = M.lerp(this.distance, this.desiredDistance, k); }
      else this._clampDesired();
      if (this._hand && !this._glide) { /* 手里拖着，或刚松手还在滑 */ }
      else if (this._glide) this._stepGlide(dt);
      else {
        this.target.lerp(this.desired, k);
        this.distance = M.lerp(this.distance, this.desiredDistance, k);
      }
      this.yaw = M.lerpAngle(this.yaw, this.desiredYaw, k);
      this._applyPose();
    }

    // 视口 CSS 像素 → 地面（y = 0.5）交点，世界坐标
    groundPoint(x, y) {
      const r = this.dom ? this.dom.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
      if (!r.width || !r.height) return null;
      _ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
      _ray.setFromCamera(_ndc, this.camera);
      if (!_ray.ray.intersectPlane(_plane, _hit)) return null;
      return _hit.clone();
    }

    dispose() {
      for (const [el, ev, fn, opt] of this._handlers) el.removeEventListener(ev, fn, opt);
      this._handlers.length = 0;
    }

    // ------------------------------------------------------------ 内部 --
    // 画中的天下（js/paint-map.js）：画里能看多近、多远，镜头不出画
    _readLimit() {
      const L = this._lim = SG.PaintMap && SG.PaintMap.active ? SG.PaintMap.limit(this) : null;
      this._min = L ? L.min : this.minDist; this._max = L ? L.max : this.maxDist;
    }
    // 越拉越远，镜头按比例往整片天下的中心靠（从很近时就极慢地开始），不等撞上边界才忽然被推走
    _squeeze(rest) {
      const L = this._lim, h = L && L.t !== undefined ? 1 - L.t : null, h0 = this._h0; this._h0 = h;
      if (rest || h === null || h0 === null || h0 === undefined || !(h < h0) || h0 <= 0) return;
      const f = h / h0 - 1, cz = -L.cy, dx = (this.desired.x - L.cx) * f, dz = (this.desired.z - cz) * f, g = this._glide, a = this._hand;
      this.desired.x += dx; this.desired.z += dz; this.target.x += (this.target.x - L.cx) * f; this.target.z += (this.target.z - cz) * f;
      if (g && g.g) { g.g.x += dx; g.g.z += dz; } if (a) { a.x += dx; a.z += dz; }
    }
    _box() {
      const b = this.bounds, L = this._lim;
      let x0 = b.xMin, x1 = b.xMax, y0 = b.yMin, y1 = b.yMax;
      if (L) { x0 = Math.min(Math.max(x0, L.x0), L.x1); x1 = Math.max(Math.min(x1, L.x1), L.x0); y0 = Math.min(Math.max(y0, L.z0), L.z1); y1 = Math.max(Math.min(y1, L.z1), L.z0); }
      return [x0, x1, -y1, -y0];
    }
    _clampDesired() {
      const b = this._box();
      this.desired.x = M.clamp(this.desired.x, b[0], b[1]);
      this.desired.z = M.clamp(this.desired.z, b[2], b[3]);
    }
    _currentPitch() {
      // 世界模式：pitchRefDist（130）以内与旧版（maxDist 130）完全相同，更远时每 10 单位再抬高约 0.8°（最多 6°）
      const ref = this.pitchRefDist > 0 ? Math.min(this.maxDist, this.pitchRefDist) : this.maxDist;
      let p = M.lerp(this.pitch - 10, this.pitch + 8, M.inverseLerp(this.minDist, ref, this.distance));
      if (this.pitchRefDist > 0 && this.distance > ref) p += Math.min(6, (this.distance - ref) * 0.08);
      return p;
    }
    // Quaternion.Euler(pitch, yaw, 0)：位置 = 目标 - 前方 × 距离
    _applyPose() {
      const P = SG.PaintMap && SG.PaintMap.active ? SG.PaintMap.pose(this) : null;
      const p = (P ? P.pitch : this._currentPitch()) * M.deg2rad, y = (P ? P.yaw : this.yaw) * M.deg2rad;
      const fx = Math.sin(y) * Math.cos(p), fy = -Math.sin(p), fz = -Math.cos(y) * Math.cos(p); // three 坐标
      const cam = this.camera, d = this.distance, D = P ? 1 / P.inv : d;
      cam.position.set(this.target.x - fx * D, this.target.y - fy * D, this.target.z - fz * D);
      cam.up.set(0, 1, 0);
      cam.lookAt(this.target);
      if (P || this._lens) {
        // 长镜头：退得越远、视角越窄，对准的平面大小不变（退到极远就是画的平行投影）
        const G = SG.Gfx, e = G.eyeCam || (G.eyeCam = new THREE.PerspectiveCamera(34, 1.78, 0.5, 700));
        if (!this._lens) this._lens = { fov: cam.fov, near: cam.near, far: cam.far };
        const L = this._lens;
        cam.fov = P ? 2 * Math.atan(Math.tan(L.fov * M.deg2rad / 2) * d / D) / M.deg2rad : L.fov;
        cam.near = P ? Math.max(L.near, D - Math.max(260, d * 0.9)) : L.near; cam.far = P ? D + Math.max(420, d * 1.6) : L.far;
        cam.updateProjectionMatrix();
        e.position.set(this.target.x - fx * d, this.target.y - fy * d, this.target.z - fz * d); e.quaternion.copy(cam.quaternion);
        e.fov = L.fov; e.aspect = cam.aspect; e.near = L.near; e.far = L.far; e.updateProjectionMatrix(); e.updateMatrixWorld();
        G.eye = e.position;
        const fog = G.scene && G.scene.fog;
        if (fog) { if (!this._fog0) this._fog0 = [fog.near, fog.far]; fog.near = this._fog0[0] + D - d; fog.far = this._fog0[1] + D - d; if (!P) this._fog0 = null; }
        if (!P) { this._lens = null; G.eyeCam = null; G.eye = null; }
      }
      cam.updateMatrixWorld();
    }

    _on(el, ev, fn, opt) { el.addEventListener(ev, fn, opt); this._handlers.push([el, ev, fn, opt]); }
    _bind() {
      const el = this.dom;
      el.style.touchAction = 'none';
      this._on(el, 'pointerdown', e => this._down(e));
      this._on(el, 'pointermove', e => this._move(e));
      this._on(el, 'pointerup', e => this._up(e, false));
      this._on(el, 'pointercancel', e => this._up(e, true));
      this._on(el, 'lostpointercapture', e => { if (this._pointers.has(e.pointerId)) this._up(e, true); });
      this._on(el, 'wheel', e => this._wheel(e), { passive: false });
      this._on(el, 'contextmenu', e => e.preventDefault());
      this._on(el, 'gesturestart', e => e.preventDefault()); // iOS Safari 原生缩放手势
      this._on(window, 'keydown', e => this._key(e, true));
      this._on(window, 'keyup', e => this._key(e, false));
      this._on(window, 'blur', () => this._keys.clear());
    }

    _down(e) {
      if (!this.inputEnabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
      this._endFly();
      try { this.dom.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
      this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button, type: e.pointerType });
      if (this._pointers.size >= 2) {
        // 双指：缩放（并以中点平移），取消点击
        this._pressing = false; this._dragging = true;
        this._lastPinch = this._pinchDist();
        const mid = this._mid();
        this._glideAt(mid.x, mid.y);
        return;
      }
      this._pressing = true; this._dragging = false; this._to = null; this._hx = undefined;
      if (this._hand) this._hand.vx = this._hand.vz = 0;                          // 滑行中按住：立刻停
      this._pressId = e.pointerId; this._pressX = e.clientX; this._pressY = e.clientY; this._rx = this._ry = undefined;
      if (e.pointerType === 'mouse') e.preventDefault();
    }

    _move(e) {
      const p = this._pointers.get(e.pointerId);
      if (!p) return;
      p.x = e.clientX; p.y = e.clientY;
      if (!this.inputEnabled) return;
      if (this._pointers.size >= 2) {
        const d = this._pinchDist();
        if (this._lastPinch > 0) this.desiredDistance *= this._lastPinch / Math.max(1, d);
        this._lastPinch = d;
        // 两指之间的那一点一直贴着手指：每帧由 _stepGlide 摆一次，不在事件里挪，快慢不一的触屏上也不抖
        const mid = this._mid(), z = this._glide; if (z) { z.x = mid.x; z.y = mid.y; } else this._glideAt(mid.x, mid.y);
        return;
      }
      if (this._pressing && e.pointerId === this._pressId) {
        // 立体地图：右键拖动 = 转动、俯仰
        if (p.button === 2 && SG.PaintMap && SG.PaintMap.active && SG.PaintMap.want > 0.5) {
          const dx = e.clientX - (this._rx === undefined ? this._pressX : this._rx), dy = e.clientY - (this._ry === undefined ? this._pressY : this._ry);
          this._dragging = true; this._rx = e.clientX; this._ry = e.clientY;
          this.desiredYaw += dx * 0.28; const [a, b] = SG.PaintMap.tilts(); this.tilt = M.clamp(this.tilt + dy * 0.16, a, b);
        } else {
          if (!this._dragging && Math.hypot(e.clientX - this._pressX, e.clientY - this._pressY) > DRAG_THRESHOLD) { this._dragging = true; this._hx = e.clientX; this._hy = e.clientY; }
          if (this._dragging) { this._grab(); this._to = { x: e.clientX, y: e.clientY };          // 一帧里来几次都只记最后一处，由 update 挪一次
          }
        }
      }
    }

    _up(e, cancelled) {
      const p = this._pointers.get(e.pointerId);
      if (!p) return;
      this._pointers.delete(e.pointerId);
      try { if (this.dom.hasPointerCapture && this.dom.hasPointerCapture(e.pointerId)) this.dom.releasePointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
      if (this._pointers.size >= 2) {
        // 三指变双指：以新的两指重新取缩放基准与中点，避免缩放 / 平移跳变
        this._lastPinch = this._pinchDist();
        const m = this._mid();
        this._glideAt(m.x, m.y);
        return;
      }
      if (this._pointers.size === 1) {
        // 双指变单指：剩下的手指继续拖动（不触发点击）
        const [id, q] = this._pointers.entries().next().value;
        this._pressing = true; this._dragging = true;
        this._pressId = id; this._pressX = this._hx = q.x; this._pressY = this._hy = q.y; this._to = null;
        this._lastPinch = -1;
        return;
      }
      if (this._pointers.size === 0) this._lastPinch = -1;
      if (!this._pressing || e.pointerId !== this._pressId) return;
      const isTap = !cancelled && !this._dragging && this.inputEnabled && !(p.type === 'mouse' && p.button !== 0);
      this._pressing = false;
      this._pressId = -1;
      if (isTap) {
        for (const cb of this.onTap.slice()) {
          try { cb(e.clientX, e.clientY); } catch (err) { console.error(err); }
        }
      }
    }

    // 手上的地图：指针走多少、地就走多少；拖过了边界越拖越沉，松手带着余势滑行，出了界便轻轻弹回来。
    // _hand = { x, z：没有受阻的位置；vx, vz：速度 }
    _grab() { this._glide = null; return this._hand || (this._hand = { x: this.target.x, z: this.target.z, vx: 0, vz: 0 }); }
    _soft(v, lo, hi) { const c = M.clamp(v, lo, hi), e = v - c, K = this.distance * 0.16; return e ? c + e * K / (Math.abs(e) + K) : v; }
    _hold() {
      const h = this._hand, b = this._box();
      this.target.x = this.desired.x = this._soft(h.x, b[0], b[1]); this.target.z = this.desired.z = this._soft(h.z, b[2], b[3]);
    }
    _pan(dx, dz) { const h = this._grab(); h.x += dx; h.z += dz; h.vx = h.vz = 0; this._hold(); this._applyPose(); }
    _stepHand(dt) {
      const h = this._hand;
      if (this._pressing && this._dragging || this._pointers.size >= 2 || this._to) {
        const t = this._to; this._to = null;
        if (t && this._hx !== undefined && dt > 0) {
          const a = this.groundPoint(this._hx, this._hy), g = this.groundPoint(t.x, t.y);
          if (a && g) {
            const dx = a.x - g.x, dz = a.z - g.z, q = 1 - Math.exp(-dt * 22); h.x += dx; h.z += dz;
            h.vx += (dx / dt - h.vx) * q; h.vz += (dz / dt - h.vz) * q;
          }
          this._hx = t.x; this._hy = t.y; h.still = 0;
        } else if ((h.still = (h.still || 0) + dt) > 0.045) { const q = Math.exp(-dt * 14); h.vx *= q; h.vz *= q; }          // 停住不动再松手：不滑
        this._hold(); return;
      }
      const b = this._box(), top = this.distance * 2.6, sp = Math.hypot(h.vx, h.vz); if (sp > top) { h.vx *= top / sp; h.vz *= top / sp; }
      const n = Math.max(1, Math.ceil(dt / 0.008)), q = dt / n, w = 10; let out = 0;
      for (let i = 0; i < n; i++) {
        const ex = h.x - M.clamp(h.x, b[0], b[1]), ez = h.z - M.clamp(h.z, b[2], b[3]);
        h.vx += (ex ? -w * w * ex - 2 * w * h.vx : -3.4 * h.vx) * q; h.vz += (ez ? -w * w * ez - 2 * w * h.vz : -3.4 * h.vz) * q;
        h.x += h.vx * q; h.z += h.vz * q; out = Math.max(Math.abs(ex), Math.abs(ez));
      }
      this._hold();
      if (Math.hypot(h.vx, h.vz) < this.distance * 0.006 && out < this.distance * 0.0006) { this._hand = null; this._clampDesired(); }
    }
    _pinchDist() {
      const it = this._pointers.values();
      const a = it.next().value, b = it.next().value;
      return Math.hypot(a.x - b.x, a.y - b.y);
    }
    _mid() {
      const it = this._pointers.values();
      const a = it.next().value, b = it.next().value;
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }

    _wheel(e) {
      e.preventDefault();
      if (!this.inputEnabled) return;
      let steps;
      if (e.deltaMode === 1) steps = -e.deltaY / 3;          // 行
      else if (e.deltaMode === 2) steps = -e.deltaY * 3;     // 页
      else steps = -e.deltaY * (e.ctrlKey ? 0.03 : 0.01);    // 像素（ctrlKey = 触控板捏合）
      steps = M.clamp(steps, -2, 2);
      this._endFly();
      this._readLimit();
      this.desiredDistance = M.clamp(this.desiredDistance * Math.pow(0.84, steps), this._min, this._max);
      this._glideAt(e.clientX, e.clientY);
    }

    // 滚轮 / 捏合缩放：距离走一根临界阻尼的弹簧（快慢都平滑），指针下的那一点不动
    _glideAt(x, y) {
      this._hand = null;
      const g = this.groundPoint(x, y);
      this._glide = { x, y, g, v: this._glide ? this._glide.v : 0 };
    }
    _stepGlide(dt) {
      const z = this._glide, two = this._pointers.size >= 2, w = two ? 26 : 11, to = Math.log(this.desiredDistance), n = Math.max(1, Math.ceil(dt / 0.008)), q = dt / n;
      let l = Math.log(this.distance);
      for (let i = 0; i < n; i++) { z.v += (w * w * (to - l) - 2 * w * z.v) * q; l += z.v * q; }
      this.distance = M.clamp(Math.exp(l), this._min, this._max);
      this._readLimit(); this._squeeze();
      this._applyPose();
      const b = z.g && this.groundPoint(z.x, z.y);
      if (b) {
        // 拉近：指着哪里就到哪里；拉远：越远越不拽着那一点，由着镜头回到正中
        const e = to > l && this._lim && this._lim.t ? 1 - this._lim.t : 1, dx = z.g.x - b.x, dz = z.g.z - b.z;
        this.desired.x += dx * e; this.desired.z += dz * e; z.g.x -= dx * (1 - e); z.g.z -= dz * (1 - e);
        this._clampDesired();
        this.target.x = this.desired.x; this.target.z = this.desired.z;
      }
      if (!two && Math.abs(to - l) < 4e-4 && Math.abs(z.v) < 2e-3) { this.distance = this.desiredDistance; this._glide = null; }
    }

    _key(e, down) {
      const k = e.code || e.key;
      if (!down) { this._keys.delete(k); return; }
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      this._keys.add(k);
    }
    _keyboard(dt) {
      if (this._keys.size === 0) return;
      if (SG.UI && typeof SG.UI.anyModal === 'function' && SG.UI.anyModal()) return;
      const K = this._keys;
      let h = 0, v = 0;
      if (K.has('KeyD') || K.has('ArrowRight') || K.has('d') || K.has('D')) h += 1;
      if (K.has('KeyA') || K.has('ArrowLeft') || K.has('a') || K.has('A')) h -= 1;
      if (K.has('KeyW') || K.has('ArrowUp') || K.has('w') || K.has('W')) v += 1;
      if (K.has('KeyS') || K.has('ArrowDown') || K.has('s') || K.has('S')) v -= 1;
      if (h !== 0 || v !== 0) {
        this._endFly(); this._glide = null; this._hand = null;
        // Quaternion.Euler(0, Yaw, 0) * (h, 0, v)，Unity → three（z 取反）
        const y = this.yaw * M.deg2rad, s = dt * this.distance * 0.9;
        const ux = h * Math.cos(y) + v * Math.sin(y), uz = -h * Math.sin(y) + v * Math.cos(y);
        this.desired.x += ux * s; this.desired.z -= uz * s;
      }
      const pm = SG.PaintMap && SG.PaintMap.active ? SG.PaintMap : null;
      if (pm && pm.want < 0.5) return;      // 画里不能转
      if (K.has('KeyQ') || K.has('q') || K.has('Q')) this.desiredYaw -= 60 * dt;
      if (K.has('KeyE') || K.has('e') || K.has('E')) this.desiredYaw += 60 * dt;
    }
  }

  SG.CameraRig = CameraRig;
})();
