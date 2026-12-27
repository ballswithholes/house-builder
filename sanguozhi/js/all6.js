/* ==== js/camera.js ==== */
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

;
/* ==== js/ports.js ==== */
'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 码头与海港的模型
     临河的城有码头，临海的城有港。六种样式 = 河 / 海 × 东（木栈桥、乌篷、帆船）/ 西（石岸、方帆、灯塔）/ 南（石阶河坛、三角帆、椰棚）。
     本地坐标：1 = 地图一个单位；+Z 朝岸（城），−Z 朝水；y = 0 是水面；水下的部分由水面盖住。
     SG.Ports.model(kind) → { pos, nor, col } 平面着色的三角形（paint-map.js 用；画面取自 art/map/ports*.js）
     SG.Ports.KINDS       SG.Ports.kindOf(文化, 'sea' | 'river') → 0…5       SG.Ports.of(city) → { x, y, dir, sea, kind } | null
   ========================================================================== */
(function () {
  const SG = window.SG;
  if (!SG || SG.Ports) return;
  const PI = Math.PI, hex = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  const mul = (c, k) => c.map(v => Math.min(1, v * k)), lerp = (a, b, t) => a + (b - a) * t;
  const W = hex('#8A6240'), W2 = hex('#6B4A30'), DECK = hex('#BC9262'), DK2 = hex('#A67E52'), ST = hex('#D6C8A8'), ST2 = hex('#B9A98A'), SLATE = hex('#5C7A88'), RED = hex('#B85C40'), THATCH = hex('#C2A268'), PLASTER = hex('#EFE4CC'),
    SAIL = hex('#EFE0BC'), SAILR = hex('#C96A44'), GOLD = hex('#E2B24A'), LANT = hex('#E8553A'), GREEN = hex('#5F8F4C'), SACK = hex('#D9C08E'), CLAY = hex('#C4754C'), BLUE = hex('#4E86A0');

  function Mesh() {
    const pos = [], nor = [], col = [];
    let O = [0, 0, 0, 0, 1];                                   // 位移 x y z、转角、比例
    const T = p => { const c = Math.cos(O[3]), s = Math.sin(O[3]), x = p[0] * O[4], z = p[2] * O[4]; return [O[0] + x * c + z * s, O[1] + p[1] * O[4], O[2] - x * s + z * c]; };
    const M = {
      pos, nor, col,
      at(x, y, z, yaw, k, fn) { const o = O, q = T([x, y, z]); O = [q[0], q[1], q[2], o[3] + (yaw || 0), o[4] * (k || 1)]; fn(); O = o; },
      tri(a, b, c, k) {
        a = T(a); b = T(b); c = T(c);
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(n[0], n[1], n[2]);
        if (l < 1e-9) return;
        for (const p of [a, b, c]) { pos.push(p[0], p[1], p[2]); nor.push(n[0] / l, n[1] / l, n[2] / l); col.push(k[0], k[1], k[2]); }
      },
      quad(a, b, c, d, k) { M.tri(a, b, c, k); M.tri(a, c, d, k); },
      box(x, y, z, w, h, d, k, yaw) {
        M.at(x, y, z, yaw || 0, 1, () => {
          const a = w / 2, b = d / 2, s = mul(k, 0.86);
          M.quad([-a, h, b], [a, h, b], [a, h, -b], [-a, h, -b], mul(k, 1.06));
          M.quad([-a, 0, b], [a, 0, b], [a, h, b], [-a, h, b], k); M.quad([a, 0, -b], [-a, 0, -b], [-a, h, -b], [a, h, -b], s);
          M.quad([a, 0, b], [a, 0, -b], [a, h, -b], [a, h, b], s); M.quad([-a, 0, -b], [-a, 0, b], [-a, h, b], [-a, h, -b], k);
        });
      },
      beam(a, b, t, k) {
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]) || 1, u = Math.abs(d[1]) > 0.9 * l ? [1, 0, 0] : [0, 1, 0];
        let p = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]]; const q0 = Math.hypot(p[0], p[1], p[2]); p = p.map(v => v / q0 * t / 2);
        let q = [d[1] * p[2] - d[2] * p[1], d[2] * p[0] - d[0] * p[2], d[0] * p[1] - d[1] * p[0]]; const q1 = Math.hypot(q[0], q[1], q[2]); q = q.map(v => v / q1 * t / 2);
        const r = (o, i) => { const s = [[1, 1], [-1, 1], [-1, -1], [1, -1]][i & 3]; return [o[0] + p[0] * s[0] + q[0] * s[1], o[1] + p[1] * s[0] + q[1] * s[1], o[2] + p[2] * s[0] + q[2] * s[1]]; };
        for (let i = 0; i < 4; i++) M.quad(r(a, i + 1), r(a, i), r(b, i), r(b, i + 1), mul(k, 0.88 + 0.08 * (i & 1)));
        M.quad(r(b, 0), r(b, 1), r(b, 2), r(b, 3), k);
      },
      cyl(x, y, z, r0, r1, h, n, k, cap) {
        for (let i = 0; i < n; i++) { const a = i / n * 2 * PI, b = (i + 1) / n * 2 * PI, p = (r, t, yy) => [x + Math.cos(t) * r, yy, z + Math.sin(t) * r]; M.quad(p(r0, b, y), p(r0, a, y), p(r1, a, y + h), p(r1, b, y + h), k); if (cap !== false && r1 > 0.001) M.tri([x, y + h, z], p(r1, b, y + h), p(r1, a, y + h), mul(k, 1.08)); }
      },
      // 人字屋顶（脊沿 X）：瓦垄一道深一道浅，檐口挑出、檐角微翘
      gable(x, y, z, w, d, h, k, o) {
        o = o || {}; const e = o.eave || 0.05, a = w / 2 + e, b = d / 2 + e, n = o.n || 7, lift = o.lift || 0;
        for (const s of [1, -1]) for (let i = 0; i < n; i++) {
          const u0 = lerp(-a, a, i / n), u1 = lerp(-a, a, (i + 1) / n), l0 = lift * Math.pow(Math.abs(u0 / a), 3), l1 = lift * Math.pow(Math.abs(u1 / a), 3), c = mul(k, i & 1 ? 0.9 : 1.05), m = b * 0.5, hm = h * 0.40;
          const A = [x + u0, y + l0, z + s * b], B = [x + u1, y + l1, z + s * b], C = [x + u1, y + hm + l1 * 0.4, z + s * m], D = [x + u0, y + hm + l0 * 0.4, z + s * m], E = [x + u1, y + h, z], F = [x + u0, y + h, z];
          if (s > 0) { M.quad(A, B, C, D, c); M.quad(D, C, E, F, mul(c, 1.06)); } else { M.quad(B, A, D, C, c); M.quad(C, D, F, E, mul(c, 1.06)); }
        }
        M.box(x, y + h - 0.01, z, w + e, 0.03, 0.035, mul(k, 0.7));
        for (const s of [1, -1]) M.tri([x + s * (w / 2), y, z + s * d / 2], [x + s * (w / 2), y, z - s * d / 2], [x + s * (w / 2), y + h * 0.9, z], o.wall || PLASTER);
      },
      pyr(x, y, z, r, h, n, k, off) { for (let i = 0; i < n; i++) { const a = (i + (off || 0)) / n * 2 * PI, b = (i + 1 + (off || 0)) / n * 2 * PI; M.tri([x + Math.cos(b) * r, y, z + Math.sin(b) * r], [x + Math.cos(a) * r, y, z + Math.sin(a) * r], [x, y + h, z], mul(k, i & 1 ? 0.92 : 1.05)); } },
    };
    return M;
  }

  // ------------------------------------------------------------ 船：船头朝 −X … 沿 X 放样 --
  function hull(M, L, B, H, k, o) {
    o = o || {}; const n = 9, S = [], bow = o.bow === undefined ? 0.7 : o.bow, st = o.stern === undefined ? 0.7 : o.stern, full = o.full || 0.6;
    for (let i = 0; i <= n; i++) {
      const t = i / n, q = 2 * t - 1, w = B / 2 * Math.max(0.05, Math.pow(Math.max(0, 1 - Math.pow(Math.abs(q), 2.6)), full)) * (q > 0 && o.square ? 1 + 0.4 * q : 1), y = H * (1 + (q < 0 ? bow : st) * Math.pow(Math.abs(q), 2.2)), x = q * L / 2;
      S.push([[x, y, w], [x, y * 0.42, w * 0.92], [x * 0.94, -0.06, w * 0.5]]);
    }
    const f = p => [p[0], p[1], -p[2]];
    for (let i = 0; i < n; i++) { const a = S[i], b = S[i + 1];
      M.quad(a[1], b[1], b[0], a[0], k); M.quad(a[2], b[2], b[1], a[1], mul(k, 0.8)); M.quad(f(b[1]), f(a[1]), f(a[0]), f(b[0]), mul(k, 0.9)); M.quad(f(b[2]), f(a[2]), f(a[1]), f(b[1]), mul(k, 0.75));
      const d = 0.72, g = (p, s) => [p[0][0], p[0][1] * d, p[0][2] * s * 0.94]; M.quad(g(a, 1), g(b, 1), g(b, -1), g(a, -1), i & 1 ? DECK : DK2);
      M.beam([a[0][0], a[0][1], a[0][2]], [b[0][0], b[0][1], b[0][2]], 0.022, mul(k, 1.25)); M.beam([a[0][0], a[0][1], -a[0][2]], [b[0][0], b[0][1], -b[0][2]], 0.022, mul(k, 1.25)); }
    const e = S[n]; M.quad(e[1], f(e[1]), f(e[0]), e[0], mul(k, 0.95));
  }
  function sampan(M, x, z, yaw, L, cover) {
    M.at(x, 0, z, yaw, 1, () => { hull(M, L, L * 0.27, 0.055, W, { bow: 1.3, stern: 1.1 });
      if (cover) for (let i = 0; i < 6; i++) { const a = i / 6 * PI, b = (i + 1) / 6 * PI, r = L * 0.125, y = 0.05, p = (t, u) => [u, y + Math.sin(t) * r * 1.15, Math.cos(t) * r]; M.quad(p(a, L * 0.24), p(b, L * 0.24), p(b, -L * 0.14), p(a, -L * 0.14), mul(THATCH, 0.8 + 0.09 * i)); }
      M.beam([L * 0.3, 0.08, 0.02], [L * 0.62, 0.01, 0.12], 0.014, W2); });
  }
  // 帆：竹骨硬帆（一格一格）、方帆、三角帆；微微鼓起
  function battenSail(M, x, y, w, h, k, yaw) { M.at(x, y, 0, yaw, 1, () => { const n = 6; for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, c = mul(k, i & 1 ? 0.93 : 1.05), P = (v, u) => [u * w * (1 - 0.22 * v * v) - w * 0.36 + v * w * 0.12, v * h, 0.05 * Math.sin((u) * PI) * w]; for (const [u0, u1] of [[0, 0.5], [0.5, 1]]) { M.quad(P(a, u0), P(a, u1), P(b, u1), P(b, u0), c); M.quad(P(a, u1), P(a, u0), P(b, u0), P(b, u1), c); } M.beam(P(a, 0), P(a, 1), 0.014, W2); } M.beam([-w * 0.24, h, 0], [w * 0.54, h, 0], 0.016, W2); }); }
  function squareSail(M, x, y, w, h, k) { const n = 5; for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const P = (u, v) => [x - 0.16 * h * Math.sin(v * PI) * Math.sin(u * PI) - 0.012, y + v * h, (u - 0.5) * w], c = mul(i & 1 ? SAIL : k, 0.94 + j * 0.05), a = i / n, b = (i + 1) / n, c0 = j / 3, d = (j + 1) / 3; M.quad(P(a, c0), P(b, c0), P(b, d), P(a, d), c); M.quad(P(b, c0), P(a, c0), P(a, d), P(b, d), c); } M.beam([x, y + h, -w * 0.56], [x, y + h, w * 0.56], 0.022, W2); }
  function lateen(M, x, y, w, h, k) { const n = 5, A = [x - w * 0.62, y + h * 0.06, 0], B = [x + w * 0.42, y + h, 0], C = [x + w * 0.5, y + h * 0.06, 0]; for (let i = 0; i < n; i++) { const t = (a, b, u) => a.map((v, q) => lerp(v, b[q], u)), bul = (p, u) => [p[0], p[1], p[2] + 0.07 * w * Math.sin(u * PI)], a = i / n, b = (i + 1) / n, c = mul(k, i & 1 ? 0.95 : 1.05); const p0 = bul(t(A, C, a), a), p1 = bul(t(A, C, b), b), q0 = t(A, B, a), q1 = t(A, B, b); M.quad(p0, p1, q1, q0, c); M.quad(p1, p0, q0, q1, c); } M.beam(A, B, 0.02, W2); }
  function junk(M, x, z, yaw, L, k) {
    M.at(x, 0, z, yaw, 1, () => { hull(M, L, L * 0.28, 0.12, mul(W, 0.92), { bow: 0.9, stern: 1.5, full: 0.42, square: true });
      M.box(L * 0.31, 0.14, 0, L * 0.24, 0.10, L * 0.2, mul(W, 1.1)); M.gable(L * 0.31, 0.24, 0, L * 0.24, L * 0.2, 0.05, THATCH, { eave: 0.02, n: 4 });
      M.beam([-L * 0.02, 0.05, 0], [-L * 0.02, L * 0.92, 0], 0.028, W2); battenSail(M, -L * 0.02, 0.2, L * 0.44, L * 0.62, k, 0.42);
      M.beam([-L * 0.34, 0.05, 0], [-L * 0.37, L * 0.66, 0], 0.022, W2); battenSail(M, -L * 0.36, 0.2, L * 0.28, L * 0.42, k, 0.42);
      M.box(-L * 0.18, 0.09, 0.02, 0.08, 0.07, 0.08, SACK); M.box(L * 0.14, 0.09, -0.03, 0.09, 0.07, 0.07, DECK);
      M.beam([L * 0.46, 0.2, 0], [L * 0.46, 0.4, 0], 0.012, W2); M.quad([L * 0.46, 0.4, 0], [L * 0.6, 0.38, 0.03], [L * 0.6, 0.31, 0.03], [L * 0.46, 0.32, 0], LANT); M.quad([L * 0.6, 0.38, 0.03], [L * 0.46, 0.4, 0], [L * 0.46, 0.32, 0], [L * 0.6, 0.31, 0.03], LANT); });
  }
  function roundship(M, x, z, yaw, L) {
    M.at(x, 0, z, yaw, 1, () => { hull(M, L, L * 0.32, 0.12, mul(W, 1.05), { bow: 1.2, stern: 1.6, full: 0.5 });
      for (const s of [1, -1]) M.beam([-L * 0.3, 0.125, s * L * 0.15], [L * 0.3, 0.13, s * L * 0.15], 0.02, RED);
      M.box(L * 0.32, 0.13, 0, L * 0.14, 0.08, L * 0.16, PLASTER); M.gable(L * 0.32, 0.21, 0, L * 0.14, L * 0.16, 0.04, RED, { eave: 0.015, n: 4 });
      M.beam([L * 0.47, 0.26, 0], [L * 0.52, 0.42, 0], 0.03, GOLD); M.beam([L * 0.52, 0.42, 0], [L * 0.44, 0.46, 0], 0.024, GOLD);
      M.beam([-L * 0.04, 0.05, 0], [-L * 0.04, L * 0.86, 0], 0.03, W2); squareSail(M, -L * 0.05, 0.26, L * 0.62, L * 0.5, SAILR);
      M.beam([-L * 0.42, 0.16, 0], [-L * 0.66, 0.36, 0], 0.018, W2);
      for (let i = 0; i < 4; i++) M.cyl(L * (0.06 + 0.05 * i), 0.09, (i & 1 ? 1 : -1) * 0.04, 0.022, 0.012, 0.075, 6, CLAY); });
  }
  function galley(M, x, z, yaw, L) {
    M.at(x, 0, z, yaw, 1, () => { hull(M, L, L * 0.17, 0.09, mul(RED, 0.8), { bow: 0.8, stern: 2.4, full: 0.4 });
      M.beam([-L * 0.46, 0.03, 0], [-L * 0.6, 0.03, 0], 0.03, GOLD);
      for (let i = 0; i < 9; i++) for (const s of [1, -1]) M.beam([lerp(-L * 0.3, L * 0.26, i / 8), 0.10, s * L * 0.07], [lerp(-L * 0.3, L * 0.26, i / 8) + 0.04, 0.005, s * L * 0.19], 0.011, DECK);
      M.beam([0, 0.05, 0], [0, 0.44, 0], 0.02, W2); M.beam([0, 0.42, -0.17], [0, 0.42, 0.17], 0.035, SAIL); });
  }
  function dhow(M, x, z, yaw, L, k) {
    M.at(x, 0, z, yaw, 1, () => { hull(M, L, L * 0.25, 0.10, mul(W, 0.95), { bow: 1.9, stern: 1.2, full: 0.5 });
      for (const s of [1, -1]) M.beam([-L * 0.32, 0.11, s * L * 0.115], [L * 0.32, 0.12, s * L * 0.115], 0.018, BLUE);
      M.beam([-L * 0.08, 0.05, 0], [-L * 0.13, L * 0.62, 0], 0.024, W2); lateen(M, -L * 0.08, 0.16, L * 0.72, L * 0.74, k);
      M.beam([L * 0.27, 0.05, 0], [L * 0.25, L * 0.4, 0], 0.02, W2); lateen(M, L * 0.27, 0.15, L * 0.38, L * 0.42, k);
      M.box(L * 0.06, 0.08, 0.03, 0.09, 0.06, 0.08, SACK); });
  }
  // ------------------------------------------------------------ 岸上 --
  const goods = (M, x, z, s) => { const y = s.y || 0.1; M.box(x, y, z, 0.07, 0.07, 0.07, DECK, 0.3); M.box(x + 0.09, y, z + 0.02, 0.06, 0.055, 0.06, DK2, -0.2); M.box(x + 0.02, y + 0.07, z, 0.055, 0.05, 0.055, SACK, 0.7); M.cyl(x - 0.075, y, z + 0.03, 0.028, 0.028, 0.065, 7, W); M.cyl(x - 0.06, y, z - 0.045, 0.028, 0.028, 0.065, 7, mul(W, 1.15)); };
  const post = (M, x, z, y, h, k) => { M.beam([x, y, z], [x, y + h, z], 0.018, W2); M.box(x, y + h - 0.01, z, 0.045, 0.055, 0.045, k || LANT); M.pyr(x, y + h + 0.045, z, 0.04, 0.025, 4, W2, 0.5); };
  function pier(M, x, z0, z1, w, y, k, pile) { const n = Math.max(3, Math.round(Math.abs(z1 - z0) / 0.07)); for (let i = 0; i < n; i++) M.box(x, y - 0.025, lerp(z0, z1, (i + 0.5) / n), w, 0.025, Math.abs(z1 - z0) / n * 0.9, mul(k, i % 3 ? 1 : 0.88)); const m = Math.max(2, Math.round(Math.abs(z1 - z0) / 0.2)); for (let i = 0; i <= m; i++) for (const s of [1, -1]) M.cyl(x + s * w * 0.48, -0.12, lerp(z0, z1, i / m), 0.02, 0.018, 0.12 + y + 0.05, 6, pile || W2); }
  function crane(M, x, z, y, yaw) { M.at(x, y, z, yaw, 1, () => { M.beam([-0.05, 0, 0], [0, 0.34, 0], 0.024, W2); M.beam([0.05, 0, 0], [0, 0.34, 0], 0.024, W2); M.beam([0, 0.10, 0.1], [0, 0.42, -0.2], 0.026, W); M.beam([0, 0.42, -0.2], [0, 0.2, -0.2], 0.007, W2); M.box(0, 0.14, -0.2, 0.06, 0.055, 0.06, SACK); }); }
  function house(M, x, z, y, w, d, h, wall, roof, yaw, o) { M.at(x, y, z, yaw || 0, 1, () => { M.box(0, 0, 0, w, h, d, wall); for (const s of [1, -1]) { M.quad([-w * 0.13, 0, s * (d / 2 + 0.004)], [w * 0.13, 0, s * (d / 2 + 0.004)], [w * 0.13, h * 0.66, s * (d / 2 + 0.004)], [-w * 0.13, h * 0.66, s * (d / 2 + 0.004)], W2); for (const q of [-0.33, 0.33]) M.quad([w * q - 0.022, h * 0.38, s * (d / 2 + 0.004)], [w * q + 0.022, h * 0.38, s * (d / 2 + 0.004)], [w * q + 0.022, h * 0.66, s * (d / 2 + 0.004)], [w * q - 0.022, h * 0.66, s * (d / 2 + 0.004)], W2); } M.gable(0, h, 0, w, d, h * 0.62, roof, Object.assign({ wall }, o || {})); }); }
  function palm(M, x, z, y, h, lean) { let p = [x, y, z]; for (let i = 1; i <= 4; i++) { const t = i / 4, q = [x + lean * t * t, y + h * t, z]; M.beam(p, q, 0.03 - 0.012 * t, mul(W, 1.1)); p = q; } for (let i = 0; i < 9; i++) { const a = i / 9 * 2 * PI, c = Math.cos(a), s = Math.sin(a), r = 0.17, w = 0.035, m = [p[0] + c * r * 0.55, p[1] + 0.045, p[2] + s * r * 0.55], e = [p[0] + c * r, p[1] - 0.05, p[2] + s * r]; const g = mul(GREEN, 0.85 + 0.08 * (i % 4)); for (const o of [1, -1]) { M.tri(p, [m[0] - s * w * o, m[1] - 0.012, m[2] + c * w * o], m, g); M.tri(m, [m[0] - s * w * o, m[1] - 0.012, m[2] + c * w * o], e, g); M.tri(p, m, [m[0] - s * w * o, m[1] - 0.012, m[2] + c * w * o], g); M.tri(m, e, [m[0] - s * w * o, m[1] - 0.012, m[2] + c * w * o], g); } } }

  const BUILD = [
    // 0 江河·东：木栈桥、青瓦货栈、乌篷船
    M => {
      pier(M, 0, 0.30, -0.04, 1.5, 0.10, DECK); for (let i = 0; i < 6; i++) M.beam([-0.75 + i * 0.3, 0.1, 0.3], [-0.75 + i * 0.3, 0.21, 0.3], 0.016, W2); M.beam([-0.75, 0.2, 0.3], [-0.12, 0.2, 0.3], 0.014, W); M.beam([0.2, 0.2, 0.3], [0.75, 0.2, 0.3], 0.014, W);
      pier(M, -0.12, -0.02, -0.52, 0.16, 0.09, DK2); pier(M, 0.55, -0.02, -0.34, 0.13, 0.09, DK2);
      house(M, -0.5, 0.17, 0.1, 0.42, 0.24, 0.17, PLASTER, SLATE, 0, { lift: 0.04 }); house(M, 0.52, 0.19, 0.1, 0.26, 0.2, 0.13, mul(W, 1.2), SLATE, 0, { lift: 0.03, n: 5 });
      goods(M, 0.12, 0.17, {}); goods(M, -0.13, 0.05, {}); crane(M, 0.24, 0.02, 0.1, 0); post(M, -0.2, -0.48, 0.09, 0.2); post(M, 0.72, 0.03, 0.1, 0.22); post(M, -0.72, 0.03, 0.1, 0.22);
      sampan(M, -0.33, -0.28, PI / 2 + 0.08, 0.46, true); sampan(M, 0.12, -0.32, PI / 2 - 0.1, 0.42, false); sampan(M, 0.80, -0.16, PI / 2 + 0.3, 0.36, true);
    },
    // 1 江河·西：石砌河岸、红瓦仓、运货驳船
    M => {
      M.box(0, -0.15, 0.16, 1.5, 0.27, 0.34, ST); for (let i = 0; i < 10; i++) M.box(-0.675 + i * 0.15, 0.115, 0.012, 0.14, 0.018, 0.05, i & 1 ? ST2 : ST); for (let i = 0; i < 3; i++) M.box(0.1, -0.15, -0.04 - i * 0.05, 0.36, 0.22 - i * 0.055, 0.055, i & 1 ? ST2 : ST);
      M.box(-0.42, -0.15, -0.20, 0.2, 0.25, 0.42, ST2);
      house(M, -0.45, 0.19, 0.12, 0.5, 0.24, 0.17, PLASTER, RED, 0); for (let i = 0; i < 4; i++) M.cyl(0.28 + i * 0.13, 0.12, 0.10, 0.018, 0.016, 0.15, 7, ST); M.box(0.475, 0.12, 0.25, 0.48, 0.15, 0.06, PLASTER); M.gable(0.475, 0.27, 0.17, 0.48, 0.2, 0.08, RED, { eave: 0.03 });
      for (let i = 0; i < 5; i++) M.cyl(-0.10 + i * 0.05, 0.12, 0.2 + (i & 1) * 0.045, 0.022, 0.012, 0.08, 6, CLAY); goods(M, 0.08, 0.10, { y: 0.12 }); crane(M, -0.42, -0.16, 0.1, 0.6); for (const x of [-0.72, 0.36, 0.72]) M.cyl(x, 0.12, 0.03, 0.02, 0.026, 0.05, 7, ST2);
      M.at(0.42, 0, -0.24, 0.06, 1, () => { hull(M, 0.62, 0.2, 0.07, mul(W, 1.05), { bow: 0.6, stern: 0.8, full: 0.35 }); goods(M, -0.08, 0, { y: 0.06 }); for (let i = 0; i < 3; i++) M.cyl(0.1 + i * 0.05, 0.05, 0, 0.022, 0.012, 0.07, 6, CLAY); M.beam([-0.02, 0.05, 0], [-0.02, 0.5, 0], 0.02, W2); M.beam([-0.02, 0.44, -0.14], [-0.02, 0.44, 0.14], 0.032, SAIL); });
      sampan(M, -0.68, -0.24, PI / 2 - 0.12, 0.4, false); sampan(M, -0.18, -0.36, PI / 2 + 0.1, 0.34, false);
    },
    // 2 江河·南：入水的石阶、小亭、独木舟
    M => {
      for (let i = 0; i < 6; i++) M.box(0, -0.15, 0.27 - i * 0.075, 1.5 - (i > 3 ? 0.1 * (i - 3) : 0), 0.33 - i * 0.05, 0.08, i & 1 ? ST2 : mul(ST, 1.02)); M.box(0, -0.15, 0.36, 1.5, 0.35, 0.14, ST);
      for (const x of [-0.72, 0.72]) { M.box(x, -0.15, 0.06, 0.14, 0.35, 0.44, mul(ST, 0.95)); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) M.cyl(x + a * 0.045, 0.2, 0.02 + b * 0.045, 0.012, 0.012, 0.13, 6, RED); M.cyl(x, 0.33, 0.02, 0.085, 0.07, 0.02, 10, ST); for (let i = 0; i < 4; i++) M.cyl(x, 0.35 + i * 0.022, 0.02, 0.07 * Math.cos(i * 0.36), 0.07 * Math.cos((i + 1) * 0.36), 0.022, 10, PLASTER); M.beam([x, 0.43, 0.02], [x, 0.49, 0.02], 0.012, GOLD); }
      house(M, -0.32, 0.4, 0.2, 0.34, 0.16, 0.12, hex('#E0B27C'), THATCH, 0); palm(M, 0.36, 0.4, 0.18, 0.46, 0.09); palm(M, 0.52, 0.42, 0.18, 0.36, -0.05);
      goods(M, 0.05, 0.36, { y: 0.2 }); for (let i = 0; i < 5; i++) M.cyl(-0.3 + i * 0.16, 0.03, -0.055, 0.016, 0.022, 0.03, 6, [GOLD, LANT, SAIL][i % 3]);
      sampan(M, -0.42, -0.30, 0.12, 0.5, true); sampan(M, 0.25, -0.28, -0.1, 0.44, false); sampan(M, 0.62, -0.40, 0.25, 0.38, false);
    },
    // 3 海港·东：长木桥、望楼、两桅海船
    M => {
      pier(M, 0, 0.36, -0.06, 1.9, 0.12, DECK); pier(M, -0.35, -0.04, -1.05, 0.2, 0.11, DK2); pier(M, -0.35, -0.9, -1.08, 0.5, 0.11, DECK); pier(M, 0.62, -0.04, -0.62, 0.17, 0.11, DK2);
      house(M, -0.62, 0.18, 0.12, 0.5, 0.26, 0.19, PLASTER, SLATE, 0, { lift: 0.05 }); house(M, 0.25, 0.22, 0.12, 0.36, 0.22, 0.16, mul(W, 1.2), SLATE, 0, { lift: 0.04, n: 6 });
      M.at(0.78, 0.12, 0.2, 0, 1, () => { M.box(0, 0, 0, 0.24, 0.22, 0.24, ST); M.box(0, 0.22, 0, 0.18, 0.14, 0.18, RED); M.pyr(0, 0.35, 0, 0.21, 0.07, 4, SLATE, 0.5); M.box(0, 0.40, 0, 0.12, 0.12, 0.12, RED); M.pyr(0, 0.51, 0, 0.16, 0.11, 4, SLATE, 0.5); M.beam([0, 0.6, 0], [0, 0.68, 0], 0.014, GOLD); });
      goods(M, -0.18, 0.12, { y: 0.12 }); goods(M, 0.02, 0.05, { y: 0.12 }); goods(M, -0.47, -0.98, { y: 0.11 }); crane(M, 0.45, 0.0, 0.12, 0); post(M, -0.16, -1.02, 0.11, 0.22); post(M, -0.54, -1.02, 0.11, 0.22); post(M, 0.68, -0.58, 0.11, 0.2);
      junk(M, 0.10, -0.52, PI / 2 + 0.05, 0.86, SAIL); junk(M, -0.80, -0.55, PI / 2 - 0.06, 0.66, SAILR); sampan(M, 0.84, -0.32, PI / 2 + 0.15, 0.4, true); sampan(M, 0.45, -1.02, 0.5, 0.36, false);
    },
    // 4 海港·西：曲尺石堤、灯塔、方帆商船与长桨船
    M => {
      M.box(0, -0.15, 0.18, 1.9, 0.28, 0.4, ST); for (let i = 0; i < 12; i++) M.box(-0.87 + i * 0.158, 0.125, 0.0, 0.148, 0.018, 0.05, i & 1 ? ST2 : ST);
      M.box(-0.78, -0.15, -0.48, 0.24, 0.27, 0.96, ST2); M.box(-0.50, -0.15, -1.02, 0.8, 0.27, 0.24, ST2); for (let i = 0; i < 6; i++) M.box(-0.885, 0.12, -0.08 - i * 0.16, 0.03, 0.05, 0.1, ST);
      M.at(-0.22, 0.12, -1.02, 0, 1, () => { M.box(0, 0, 0, 0.26, 0.1, 0.26, ST); M.box(0, 0.1, 0, 0.19, 0.30, 0.19, PLASTER); M.box(0, 0.40, 0, 0.23, 0.025, 0.23, ST2); M.cyl(0, 0.425, 0, 0.075, 0.065, 0.22, 8, PLASTER); M.cyl(0, 0.645, 0, 0.09, 0.09, 0.02, 8, ST2); for (let i = 0; i < 4; i++) M.cyl(Math.cos(i * PI / 2 + 0.78) * 0.05, 0.665, Math.sin(i * PI / 2 + 0.78) * 0.05, 0.01, 0.01, 0.09, 5, ST); M.pyr(0, 0.67, 0, 0.032, 0.09, 6, GOLD); M.pyr(0, 0.755, 0, 0.085, 0.07, 8, RED); });
      house(M, -0.42, 0.24, 0.13, 0.56, 0.24, 0.2, PLASTER, RED, 0); for (let i = 0; i < 6; i++) M.cyl(0.18 + i * 0.13, 0.13, 0.12, 0.02, 0.017, 0.17, 7, ST); M.box(0.5, 0.13, 0.3, 0.72, 0.17, 0.05, PLASTER); M.gable(0.5, 0.3, 0.21, 0.72, 0.24, 0.09, RED, { eave: 0.03, n: 9 });
      goods(M, 0.02, 0.06, { y: 0.13 }); for (let i = 0; i < 6; i++) M.cyl(-0.12 + (i % 3) * 0.05, 0.13, 0.17 + (i > 2 ? 0.05 : 0), 0.022, 0.012, 0.08, 6, CLAY); crane(M, 0.28, 0.03, 0.13, 0); for (const x of [0.5, 0.75, 0.92]) M.cyl(x, 0.13, 0.03, 0.02, 0.026, 0.05, 7, ST2);
      roundship(M, -0.32, -0.46, PI / 2 + 0.04, 0.78); galley(M, 0.34, -0.50, PI / 2 - 0.05, 0.88); sampan(M, 0.80, -0.30, PI / 2 + 0.3, 0.4, false); sampan(M, 0.55, -1.12, 0.4, 0.34, false);
    },
    // 5 海港·南：木桩长桥、椰棚、三角帆船
    M => {
      M.box(0, -0.15, 0.24, 1.8, 0.25, 0.3, mul(ST, 1.02)); pier(M, 0, 0.1, -0.1, 1.7, 0.1, DECK); pier(M, 0.05, -0.08, -1.0, 0.2, 0.1, DK2); pier(M, 0.05, -0.86, -1.04, 0.62, 0.1, DECK);
      house(M, -0.55, 0.25, 0.1, 0.5, 0.24, 0.16, hex('#E4C493'), THATCH, 0, { eave: 0.07 }); house(M, 0.38, 0.26, 0.1, 0.34, 0.2, 0.13, PLASTER, THATCH, 0, { eave: 0.06, n: 5 });
      M.at(0.76, 0.1, 0.2, 0, 1, () => { M.box(0, 0, 0, 0.2, 0.34, 0.2, hex('#E4C493')); M.box(0, 0.34, 0, 0.25, 0.03, 0.25, ST2); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) M.box(a * 0.095, 0.37, b * 0.095, 0.05, 0.05, 0.05, ST); M.pyr(0, 0.37, 0, 0.05, 0.13, 6, GOLD); });
      palm(M, -0.88, 0.3, 0.1, 0.5, 0.08); palm(M, -0.18, 0.33, 0.1, 0.56, -0.08); palm(M, 0.58, 0.36, 0.1, 0.44, 0.06);
      goods(M, 0.14, 0.14, {}); goods(M, -0.18, 0.05, {}); goods(M, 0.22, -0.95, {}); for (let i = 0; i < 5; i++) M.cyl(-0.05 + i * 0.05, 0.1, 0.24, 0.022, 0.012, 0.08, 6, CLAY); post(M, -0.22, -1.0, 0.1, 0.2, GOLD); post(M, 0.32, -1.0, 0.1, 0.2, GOLD);
      dhow(M, -0.36, -0.50, PI / 2 + 0.05, 0.84, SAIL); dhow(M, 0.46, -0.48, PI / 2 - 0.08, 0.66, SAILR); sampan(M, -0.78, -0.30, PI / 2 - 0.25, 0.42, false); sampan(M, 0.85, -0.34, PI / 2 + 0.3, 0.36, true);
    },
  ];
  const cache = [];
  const STYLE = { han: 0, korea: 0, wa: 0, steppe: 0, village: 0, tarim: 0, india: 2, seasia: 2, nanhai: 2, kushan: 2, arab: 3, aksum: 3 };   // 3 = 河用石岸、海用三角帆；其余 = 西
  const Ports = {
    KINDS: ['river-east', 'river-west', 'river-south', 'sea-east', 'sea-west', 'sea-south'],
    CELL: 3, CX: 1.5, CY: 1.2, COLS: 8, ROWS: 6,
    model(k) { if (!cache[k]) { const M = Mesh(); BUILD[k](M); cache[k] = { pos: new Float32Array(M.pos), nor: new Float32Array(M.nor), col: new Float32Array(M.col) }; } return cache[k]; },
    kindOf(culture, sea) { const s = STYLE[String(culture || '').split(':')[0]]; return s === 0 ? (sea ? 3 : 0) : s === 2 ? (sea ? 5 : 2) : s === 3 ? (sea ? 5 : 1) : (sea ? 4 : 1); },
    of(c) {
      const d = SG.Places && c && SG.Places.ports[c.key]; if (!d) return null;
      return { x: d[0], y: d[1], dir: d[2], sea: !!d[3], kind: Ports.kindOf(SG.CultureArt ? SG.CultureArt.cultureOfCity(c) : 'han', !!d[3]) };
    },
  };
  SG.Ports = Ports;
})();

;
/* ==== js/land.js ==== */
'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 大地
     海岸、江河、山势、气候取自真实的地理资料，预先烘成几张控制图；画面由十几种手绘的地面（草地、田、林、岩、沙、雪、水……）
     按控制图现场拼成，所以拉到多近岸线都是圆滑的，换季只换几张画，平视与俯视是同一片地。

     SG.Land.put(key, value)          art/land/*.js 用它交数据（file:// 下 WebGL 只能用内嵌的图）
     SG.Land.load(region)             → Promise<L>   'china' | 'world'；L：控制图、道路、航线、桥、江河
     SG.Land.materials(q)             → Promise      手绘地面（q = 0…3 春夏秋冬）
     L.surfaceY(x, y) L.waterDist(x, y) L.at(图, 通道, x, y) L.info(x, y)
     SG.Land.build(L)                 → { group, update(dt), season(q, instant), dispose() }
     SG.Land.U / PARS / shader()      地图上各种画法共用的变量与函数（paint-map.js 也用）
   控制图（每格 0.4；b、c、h 每格 0.8）：a = 到水边的有号距离、城基、水深；b = 林、田、岩；c = 干湿、寒热（0 寒 … 1 热）、冬雪（> 0.5 终年）；
   n = 法线与山谷的明暗；h = 高度（16 位）
   ========================================================================== */
(function () {
  const SG = window.SG, M = SG.M;
  const P0 = 52 * Math.PI / 180, SP = Math.sin(P0), CP = Math.cos(P0), CT = CP / SP;   // 画家的角度
  const store = {}, files = {}, lands = {};
  const clamp = M.clamp, smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  const lean = () => SG.isTouch || (navigator.deviceMemory && navigator.deviceMemory <= 4) || SG.Gfx.renderer.capabilities.maxTextureSize < 8192;

  // ---------------------------------------------------------------- 取图 --
  function put(k, v) { store[k] = v; }
  function file(name, dir) {
    let p = (dir || 'art/land/') + name;
    p = (SG.BUNDLE && SG.BUNDLE[p]) || p;                                // 有的发布方式限制文件数：几块并成一份（SG.BUNDLE = { 原路径: 合并后的路径 }）
    if (!files[p]) files[p] = new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = p + '.js'; s.async = true;
      s.onload = () => { s.remove(); ok(true); }; s.onerror = () => { s.remove(); delete files[p]; no(new Error(p)); };
      document.head.appendChild(s);
    });
    return files[p];
  }
  const bytes = b64 => { const s = atob(b64), a = new Uint8Array(s.length); for (let i = 0; i < a.length; i++) a[i] = s.charCodeAt(i); return a; };
  function bitmap(key, alpha) {
    const d = store[key], i = d.indexOf(',');
    return createImageBitmap(new Blob([bytes(d.slice(i + 1))], { type: d.slice(5, d.indexOf(';')) }), { premultiplyAlpha: alpha ? 'premultiply' : 'none', colorSpaceConversion: 'none' });
  }
  async function picture(key, o) {
    o = o || {};
    const bm = await bitmap(key, o.alpha), t = new THREE.Texture(bm);
    t.flipY = false; t.premultiplyAlpha = false; t.generateMipmaps = o.mip !== false;
    t.minFilter = o.mip === false ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = Math.min(o.aniso || 1, SG.Gfx.renderer.capabilities.getMaxAnisotropy());
    t.needsUpdate = true;
    SG.Gfx.renderer.initTexture(t);
    if (bm.close) bm.close();
    return t;
  }

  // ---------------------------------------------------------------- 纹理噪声：着色器与摆放树木用同一张，林的边与树才对得上 --
  const NZ = 256, noiseA = new Uint8Array(NZ * NZ * 4);
  (function () {
    let s = 20011; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    [16, 8, 4, 2].forEach((c, k) => {
      const n = NZ / c, g = Float32Array.from({ length: n * n }, rnd);
      for (let j = 0; j < NZ; j++) for (let i = 0; i < NZ; i++) {
        const x = i / c, y = j / c, a = Math.floor(x), b = Math.floor(y); let u = x - a, v = y - b; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
        const p = (q, r) => g[(r % n) * n + q % n], top = p(a, b) * (1 - u) + p(a + 1, b) * u, bot = p(a, b + 1) * (1 - u) + p(a + 1, b + 1) * u;
        noiseA[(j * NZ + i) * 4 + k] = Math.round((top * (1 - v) + bot * v) * 255);
      }
    });
  })();
  const ZK = 1 / 36;                                                     // 噪声图铺满 36 个单位
  function nz(x, y, k) {
    let u = x * ZK * NZ - 0.5, v = y * ZK * NZ - 0.5; const a = Math.floor(u), b = Math.floor(v); u -= a; v -= b;
    const g = (i, j) => noiseA[((j & 255) * NZ + (i & 255)) * 4 + k];
    return ((g(a, b) * (1 - u) + g(a + 1, b) * u) * (1 - v) + (g(a, b + 1) * (1 - u) + g(a + 1, b + 1) * u) * v) / 255;
  }
  const nMix = (x, y) => nz(x, y, 0) * 0.45 + nz(x, y, 1) * 0.35 + nz(x, y, 2) * 0.2 - 0.5;

  // ---------------------------------------------------------------- 共用的变量与函数 --
  const dot1 = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); dot1.needsUpdate = true;
  const nTex = new THREE.DataTexture(noiseA, NZ, NZ); nTex.wrapS = nTex.wrapT = THREE.RepeatWrapping; nTex.magFilter = THREE.LinearFilter; nTex.minFilter = THREE.LinearMipmapLinearFilter; nTex.generateMipmaps = true; nTex.needsUpdate = true;
  const U = {
    pmK: { value: 1 }, pmT: { value: 0 }, pmWin: { value: 0 }, pmTint: { value: new THREE.Vector3(1, 1, 1) }, pmSel: { value: new THREE.Vector4(0, 0, 3, 0) },
    pmMist: { value: new THREE.Vector3(0.6, 0.7, 0.7) }, pmEye: { value: new THREE.Vector3() }, pmFog: { value: new THREE.Vector3(1e5, 2e5, 0) }, pmNit: { value: 0 }, pmWar: { value: 0 }, pmSun: { value: new THREE.Vector4(-0.857, -0.357, 1, 0) }, pmSunC: { value: new THREE.Vector3(1, 0.86, 0.6) },
    lZ: { value: nTex }, lC: { value: dot1 }, lR: { value: new THREE.Vector4(0, 0, 1, 1) },
  };
  const PARS = `
uniform sampler2D lZ, lC;
uniform vec4 lR, pmSel, pmSun;
uniform vec3 pmTint, pmMist, pmEye, pmFog, pmSunC;
uniform float pmK, pmT, pmWin, pmNit, pmWar;
// 一个点在画家眼里落在哪里（地图坐标，已抹平高度）
vec2 pmG( vec3 p ) { return vec2( p.x, - p.z + ( p.y - 1.0 ) * ${CT.toFixed(6)} ); }
vec2 lU( vec2 g ) { return vec2( ( g.x - lR.x ) * lR.z, ( lR.y - g.y ) * lR.w ); }
// 沙盘：天下之外离边多远、四周的云散开了多少、盘里的细沙（耙出浅浅的纹）
float pmOut( vec2 g ) { vec2 u = lU( g ); return length( max( max( - u, u - 1.0 ), 0.0 ) / lR.zw ); }
float pmPart( vec2 g ) { if ( pmWar <= 0.0 ) return 0.0; vec4 n = texture2D( lZ, g * 0.0021 + vec2( pmT * 0.002, 0.0 ) ); return smoothstep( 0.0, 0.62, pmWar * 2.25 - ( n.r * 0.6 + n.g * 0.4 ) * 0.62 - 1.0 * min( 1.0, pmOut( g ) * 0.0042 ) ); }
vec3 pmSand( vec2 g ) { vec4 n = texture2D( lZ, g * 0.031 ), f = texture2D( lZ, g * 0.21 ); vec2 u = lU( g ), q = min( u, 1.0 - u ) / lR.zw; float e = min( q.x, q.y ) + ( texture2D( lZ, g * 0.0063 ).r - 0.5 ) * 9.0; return vec3( 0.80, 0.63, 0.40 ) * ( 0.86 + 0.16 * n.r + 0.10 * ( f.r - 0.5 ) + 0.075 * sin( e * 1.55 ) * smoothstep( 26.0, 9.0, e ) ); }
float pmNs( vec2 p ) { return texture2D( lZ, p * 0.0625 ).r; }
// 冬天这里雪有多厚
float pmWn( vec2 g ) { return pmWin <= 0.0 ? 0.0 : pmWin * smoothstep( 0.25, 0.75, min( 1.0, texture2D( lC, lU( g ) ).b * 2.0 ) ); }
// 云影慢慢移过大地
vec3 pmDrift( vec3 c, vec2 g ) { vec4 n = texture2D( lZ, g * 0.0036 + vec2( pmT * 0.0019, pmT * 0.0008 ) ); return c * mix( 0.87, 1.04, smoothstep( 0.30, 0.60, n.r * 0.65 + n.g * 0.35 ) ); }
// 选中一座城时四周稍暗
vec3 pmDim( vec3 c, vec2 g ) { return c * ( 1.0 - 0.26 * pmSel.w * smoothstep( pmSel.z, pmSel.z + 13.0, distance( g, pmSel.xy ) ) ); }
// 夜里城中灯火：一团一团暖光
vec3 pmLamp( vec3 c, vec2 uv, vec3 t ) {
  if ( pmNit <= 0.01 ) return c * t;
  vec2 q = uv * vec2( 120.0, 96.0 ); float n = pmNs( q ), l = dot( c, vec3( 0.3, 0.55, 0.15 ) ), k = smoothstep( 0.52, 0.86, n ) * ( 0.9 + 0.1 * sin( pmT * 3.0 + floor( n * 9.0 ) ) );
  vec3 w = c * vec3( 1.22, 0.92, 0.58 ) + vec3( 0.34, 0.19, 0.06 ) * k * smoothstep( 0.18, 0.5, l );
  return mix( c * t, w, pmNit * ( 0.16 + 0.72 * k ) );
}
vec3 pmFar( vec3 c, vec3 w ) { return mix( c, pmMist, clamp( ( distance( w, pmEye ) - pmFog.x ) / ( pmFog.y - pmFog.x ), 0.0, 1.0 ) * pmFog.z ); }
`;
  const shader = (vs, fs, o, extra) => new THREE.ShaderMaterial(Object.assign({ uniforms: Object.assign({}, U, extra || {}), vertexShader: vs, fragmentShader: PARS + fs, fog: false, lights: false, toneMapped: false }, o));
  const BLEND = { transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthWrite: false, side: THREE.DoubleSide };

  // ---------------------------------------------------------------- 控制图 --
  async function load(region) {
    if (lands[region]) return lands[region];
    const p = lands[region] = (async () => {
      await file(region);
      const meta = store[region], L = { region, meta, r: meta.r, x0: meta.x0, z1: meta.z1, nx: meta.nx, nz: meta.nz }, cv = document.createElement('canvas');
      L.x1 = L.x0 + L.nx * L.r; L.z0 = L.z1 - L.nz * L.r;
      for (const k of ['a', 'b', 'c', 'n', 'h']) {
        const bm = await bitmap(region + '-' + k); cv.width = bm.width; cv.height = bm.height;
        const x = cv.getContext('2d', { willReadFrequently: true }); x.globalCompositeOperation = 'copy'; x.drawImage(bm, 0, 0);
        const d = x.getImageData(0, 0, bm.width, bm.height).data; L[k] = { w: bm.width, h: bm.height, d };
        if (k === 'h') {
          const f = new Float32Array(bm.width * bm.height), hf = new Uint16Array(f.length); let top = 0;
          for (let i = 0; i < f.length; i++) { f[i] = ((d[i * 4] << 8) + d[i * 4 + 1]) / 65535 * 16 - 4; hf[i] = THREE.DataUtils.toHalfFloat(f[i]); if (f[i] > top) top = f[i]; }
          L.H = f; L.top = top; L.h.d = null;
          L.tH = new THREE.DataTexture(hf, bm.width, bm.height, THREE.RedFormat, THREE.HalfFloatType);
        } else L['t' + k] = new THREE.DataTexture(d, bm.width, bm.height);
        const t = k === 'h' ? L.tH : L['t' + k]; t.magFilter = THREE.LinearFilter; t.minFilter = k === 'h' ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter; t.generateMipmaps = k !== 'h'; t.needsUpdate = true;
        delete store[region + '-' + k]; if (bm.close) bm.close();
      }
      Object.assign(L, SAMPLE);
      return L;
    })().catch(e => { delete lands[region]; throw e; });
    return p;
  }
  const SAMPLE = {
    at(m, k, x, y) {
      const g = this[m]; let u = (x - this.x0) / (this.nx * this.r) * g.w - 0.5, v = (this.z1 - y) / (this.nz * this.r) * g.h - 0.5;
      u = clamp(u, 0, g.w - 1.001); v = clamp(v, 0, g.h - 1.001); const i = u | 0, j = v | 0, o = (j * g.w + i) * 4 + k, w = g.w * 4, d = g.d; u -= i; v -= j;
      return ((d[o] * (1 - u) + d[o + 4] * u) * (1 - v) + (d[o + w] * (1 - u) + d[o + w + 4] * u) * v) / 255;
    },
    surfaceY(x, y) {
      const W = this.h.w, N = this.h.h, H = this.H; let u = clamp((x - this.x0) / (this.r * 2) - 0.5, 0, W - 1.001), v = clamp((this.z1 - y) / (this.r * 2) - 0.5, 0, N - 1.001);
      const i = u | 0, j = v | 0, o = j * W + i; u -= i; v -= j;
      return (H[o] * (1 - u) + H[o + 1] * u) * (1 - v) + (H[o + W] * (1 - u) + H[o + W + 1] * u) * v;
    },
    waterDist(x, y) { return (this.at('a', 0, x, y) - 0.5) * 8; },
    // 离海岸多远：粗格上的距离变换，第一次问时才算
    coast(x, y) {
      if (!this._cd) {
        const q = 4, W = Math.ceil(this.nx / q), N = Math.ceil(this.nz / q), f = this._cd = new Float32Array(W * N), s = this.r * q; this._cw = W; this._cn = N; this._cs = s;
        for (let j = 0; j < N; j++) for (let i = 0; i < W; i++) { const X = this.x0 + (i + 0.5) * s, Y = this.z1 - (j + 0.5) * s; f[j * W + i] = this.at('a', 2, X, Y) > 0.12 && !this.inLake(X, Y) ? 0 : 1e4; }
        const D = s * Math.SQRT2, go = (o, p, c) => { if (f[p] + c < f[o]) f[o] = f[p] + c; };
        for (let j = 0; j < N; j++) for (let i = 0; i < W; i++) { const o = j * W + i; if (i) go(o, o - 1, s); if (j) { go(o, o - W, s); if (i) go(o, o - W - 1, D); if (i < W - 1) go(o, o - W + 1, D); } }
        for (let j = N - 1; j >= 0; j--) for (let i = W - 1; i >= 0; i--) { const o = j * W + i; if (i < W - 1) go(o, o + 1, s); if (j < N - 1) { go(o, o + W, s); if (i) go(o, o + W - 1, D); if (i < W - 1) go(o, o + W + 1, D); } }
      }
      const i = clamp(Math.floor((x - this.x0) / this._cs), 0, this._cw - 1), j = clamp(Math.floor((this.z1 - y) / this._cs), 0, this._cn - 1);
      return this._cd[j * this._cw + i];
    },
    inLake(x, y) { for (const l of this.meta.lakes) if (Math.hypot(x - l[0], y - l[1]) < l[2]) return true; return false; },
    // 一处的地形：{ h, slope, water, depth, forest, farm, sand, snow, rock, biome, river, coast }（战场取材用）
    info(x, y) {
      const h = this.surfaceY(x, y), e = 0.6, hx = (this.surfaceY(x + e, y) - this.surfaceY(x - e, y)) / (2 * e), hy = (this.surfaceY(x, y + e) - this.surfaceY(x, y - e)) / (2 * e);
      const slope = 1 - 1 / Math.sqrt(1 + hx * hx + hy * hy), w = this.waterDist(x, y), deep = Math.pow(this.at('a', 2, x, y), 1 / 0.6) * 16, lake = this.inLake(x, y), n = nMix(x, y);
      const dry = this.at('c', 0, x, y), typ = this.at('c', 1, x, y), sn = this.at('c', 2, x, y), rock = this.at('b', 2, x, y), coast = this.coast(x, y);
      const water = w < 0 ? (lake ? 'lake' : deep > 0.02 && coast < 3 ? 'sea' : 'river') : null;
      const biome = dry > 0.66 ? 'desert' : rock > 0.55 && h > 3 ? 'alpine' : typ > 0.68 ? 'tropical' : dry > 0.24 ? (typ > 0.55 ? (y < 45 ? 'savanna' : 'med') : 'steppe') : typ < 0.28 ? 'boreal' : 'temperate';
      return { h, slope, water, depth: w < 0 ? Math.max(0.1, deep) : 0, forest: smooth(0.34, 0.6, this.at('b', 0, x, y) + n * 0.7), farm: smooth(0.35, 0.62, this.at('b', 1, x, y) + n * 0.55), sand: smooth(0.6, 0.85, dry), snow: Math.max(0, sn * 2 - 1),
        rock: slope > 0.42 || h > 4.2, biome, river: water === 'sea' || lake || (coast < 3 && deep > 0) ? 99 : Math.max(0, (w + 0.55) / 0.75), coast: water === 'sea' ? -Math.max(0.2, deep) : coast };
    },
  };

  // ---------------------------------------------------------------- 手绘的地面：一叠图 --
  const FIX = ['meadow', 'steppe', 'scrub', 'loess', 'desert', 'rock', 'snow', 'earth', 'water', 'pine', 'jungle'], N0 = FIX.length;
  const SEAS = [['wood', 'wood-1', 'field', 'field-1'], ['wood-1', 'wood-1', 'field-1', 'field-1'], ['wood-2', 'wood-1', 'field-2', 'field'], ['wood-3', 'wood-1', 'field-3', 'field']];   // 寒处的林、暖处的林、寒处的田、暖处的田
  const need = q => [...new Set(SEAS[q].map(n => 'm' + (+(n.split('-')[1] || 0))))];
  const MT = { tex: null, px: 0, q: -1, side: 0, raw: null };
  U.lT = { value: null }; U.lS = { value: 0 }; U.lPx = { value: 1024 }; U.lQ = { value: 0 };
  const stub = new THREE.DataArrayTexture(new Uint8Array([120, 130, 90, 255]), 1, 1, 1); stub.needsUpdate = true; U.lT.value = stub;
  async function layer(name, i) {
    const bm = await bitmap('m-' + name), gl = SG.Gfx.renderer.getContext(), S = SG.Gfx.renderer.state;
    S.activeTexture(gl.TEXTURE0); S.bindTexture(gl.TEXTURE_2D_ARRAY, MT.raw);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, MT.px, MT.px, 1, gl.RGBA, gl.UNSIGNED_BYTE, bm);
    if (bm.close) bm.close();
  }
  const mips = () => { const gl = SG.Gfx.renderer.getContext(), S = SG.Gfx.renderer.state; S.activeTexture(gl.TEXTURE0); S.bindTexture(gl.TEXTURE_2D_ARRAY, MT.raw); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); };
  async function materials(q) {
    const dir = 'art/land/' + (lean() ? 'lo/' : 'hi/');
    if (!MT.tex) {
      await Promise.all([file('m', dir)].concat(need(q).map(n => file(n, dir))));
      const R = SG.Gfx.renderer, gl = R.getContext(), px = U.lPx.value = MT.px = lean() ? 512 : 1024, h = MT.raw = gl.createTexture(), t = MT.tex = new THREE.DataArrayTexture(null, 1, 1, 1);
      R.state.activeTexture(gl.TEXTURE0); R.state.bindTexture(gl.TEXTURE_2D_ARRAY, h);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(px) + 1, gl.RGBA8, px, px, N0 + 8);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
      const af = gl.getExtension('EXT_texture_filter_anisotropic'); if (af && !lean()) gl.texParameterf(gl.TEXTURE_2D_ARRAY, af.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      const p = R.properties.get(t); p.__webglTexture = h; p.__webglInit = true;      // 版本号保持 0：three 只绑定，不再上传
      U.lT.value = t;
      for (let i = 0; i < N0; i++) { await layer(FIX[i], i); delete store['m-' + FIX[i]]; }
      for (let i = 0; i < 4; i++) await layer(SEAS[q][i], N0 + i);
      mips(); MT.q = q; MT.side = 0; U.lS.value = 0;
      return true;
    }
    if (q === MT.q) return true;
    await Promise.all(need(q).map(n => file(n, dir)));
    // 新的一季画进空着的那一组，再由 U.lS 慢慢交叠过去
    const side = 1 - MT.side; for (let i = 0; i < 4; i++) await layer(SEAS[q][i], N0 + side * 4 + i);
    mips(); MT.side = side; MT.q = q;
    return true;
  }

  // ---------------------------------------------------------------- 地面的画法 --
  const GRID = 32;
  const GROUND_VS = `
attribute vec4 nd; uniform sampler2D lH; uniform vec4 lR; uniform vec3 pmEye; varying vec3 vW;
float hAt( vec2 g ) { return max( textureLod( lH, vec2( ( g.x - lR.x ) * lR.z, ( lR.y - g.y ) * lR.w ), 0.0 ).r, 0.0 ); }
void main() {
  vec2 p = position.xy, g = nd.xy + p / ${GRID}.0 * nd.z;
  float k = smoothstep( 0.68, 0.98, distance( vec3( g.x, hAt( g ), - g.y ), pmEye ) / nd.w );
  p -= fract( p * 0.5 ) * 2.0 * k; g = nd.xy + p / ${GRID}.0 * nd.z;     // 奇数的格点滑到偶数的上：细块与粗块之间没有缝、换块时不跳
  vW = vec3( g.x, hAt( g ), - g.y );
  gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 );
}`;
  // 一种地面的取样：同一张画错开两处，沿画里的暗纹接起来，看不出重复
  const TAKE = `
#ifndef LSC
#define LSC 1.0
#endif
uniform highp sampler2DArray lT; uniform float lS, lPx, lQ;
vec2 tP, tX, tY; float tV, tB = 99.0, tG = 0.0;
// 迎面看去（画里、近乎正对的地方）层级一次算好；只有斜得厉害的才按方向取样（慢几倍）；慢的机器一律从简
vec3 smp( vec2 q, float i, float l, float s ) { return tG < 0.5 ? textureLod( lT, vec3( q, i ), tB - l ).rgb : textureGrad( lT, vec3( q, i ), vec2( tX.x, - tX.y ) * 0.66 / s, vec2( tY.x, - tY.y ) * 0.66 / s ).rgb; }
vec3 take( float i, float s ) {
  s *= LSC; if ( tB > 98.0 ) { float a = dot( tX, tX ), b = dot( tY, tY ), h = max( a, b ), r = log2( h / max( min( a, b ), h / 64.0 ) ); tB = 0.5 * log2( max( h, 1e-12 ) ) + log2( 0.66 * lPx ) - 0.25 * r; tG = lQ > 0.5 || r < 1.4 ? 0.0 : 1.0; }
  vec2 q = vec2( tP.x, - tP.y ) / s; float l = log2( s ), k = tV * 7.0, f = fract( k ), n = floor( k );
  if ( f < 0.81 ) { vec3 c = smp( q + fract( sin( vec2( 3.1, 7.7 ) * n ) * 43.5 ), i, l, s ); if ( f < 0.33 ) return c; vec3 d = smp( q + fract( sin( vec2( 3.1, 7.7 ) * ( n + 1.0 ) ) * 43.5 ), i, l, s ); return mix( c, d, smoothstep( 0.52, 0.62, f + dot( d - c, vec3( 0.25 ) ) ) ); }
  return smp( q + fract( sin( vec2( 3.1, 7.7 ) * ( n + 1.0 ) ) * 43.5 ), i, l, s );
}
vec3 two( float i, float s ) { return lS <= 0.0 ? take( i, s ) : lS >= 1.0 ? take( i + 4.0, s ) : mix( take( i, s ), take( i + 4.0, s ), lS ); }
`;
  // 城里看出去的地（CITY：js/city-scene.js）用同一套画法：场景里的点先换算成地图坐标，纹理按城的大小缩小，再加细一层纹样
  const GROUND_FS = TAKE + `
#ifndef SHORE
#define SHORE 1.0
#endif
uniform sampler2D lA, lB, lN; uniform vec2 lP; varying vec3 vW;
#ifdef CITY
CITY_PARS
#endif
const vec3 Y3 = vec3( 0.30, 0.55, 0.15 );
// 圆滑地读岸线（三次样条，四次取样）
vec3 cub( vec2 u ) {
  vec2 p = u * lP - 0.5, f = fract( p ), i = floor( p ), f2 = f * f, f3 = f2 * f;
  vec2 w0 = ( 1.0 - f ) * ( 1.0 - f ) * ( 1.0 - f ) / 6.0, w1 = ( 4.0 - 6.0 * f2 + 3.0 * f3 ) / 6.0, w3 = f3 / 6.0, w2 = 1.0 - w0 - w1 - w3, g0 = w0 + w1, g1 = w2 + w3;
  vec2 a = ( i - 0.5 + w1 / g0 ) / lP, b = ( i + 1.5 + w3 / g1 ) / lP;
  return ( textureLod( lA, a, 0.0 ).rgb * g0.x + textureLod( lA, vec2( b.x, a.y ), 0.0 ).rgb * g1.x ) * g0.y + ( textureLod( lA, vec2( a.x, b.y ), 0.0 ).rgb * g0.x + textureLod( lA, b, 0.0 ).rgb * g1.x ) * g1.y;
}
void main() {
#ifdef CITY
  vec2 sc = vec2( vW.x, - vW.z ), g = toMap( sc ), u = lU( g );
#else
  vec2 g = vec2( vW.x, - vW.z ), u = lU( g );
#endif
  vec3 A = vec3( 0.0 ), B = texture2D( lB, u ).rgb, C = texture2D( lC, u ).rgb, E = texture2D( lN, u ).rgb;
  vec3 N = vec3( E.r * 2.0 - 1.0, 0.0, 1.0 - E.g * 2.0 ); N.y = sqrt( max( 0.05, 1.0 - dot( N, N ) ) );
  // 背着画家的山坡（朝北）用镜像的投影，纹理才不会拉长；两种投影在平地上重合，接缝落在山脊
  vec2 pA = vec2( vW.x, vW.y * ${CP.toFixed(5)} - vW.z * ${SP.toFixed(5)} ), pB = vec2( vW.x, - vW.y * ${CP.toFixed(5)} - vW.z * ${SP.toFixed(5)} ), aX = dFdx( pA ), aY = dFdy( pA ), bX = dFdx( pB ), bY = dFdy( pB );
  bool back = N.z < -0.16; tP = back ? pB : pA; tX = back ? bX : aX; tY = back ? bY : aY;
  float px = length( fwidth( g ) );
  if ( px < 0.75 ) A = cub( u ); if ( px > 0.4 ) A = mix( A, texture2D( lA, u ).rgb, smoothstep( 0.4, 0.75, px ) );
#ifdef CITY
  vec4 z = texture2D( lZ, sc * ${(ZK * 3).toFixed(6)} ), zz = texture2D( lZ, sc * 0.021 + 0.37 );
#else
  vec4 z = texture2D( lZ, g * ${ZK.toFixed(6)} ), zz = texture2D( lZ, g * 0.0061 + 0.37 );
#endif
  float afar = smoothstep( 0.28, 0.95, px ); zz = mix( zz, vec4( 0.5 ), 0.72 * afar );   // 拉得很远时斑驳淡去，不成一格一格
  float n = ( z.r * 0.45 + z.g * 0.35 + z.b * 0.2 - 0.5 ) * ( 1.0 - 0.7 * afar ); tV = zz.g * 0.6 + z.r * 0.4;
  float sd = ( A.r - 0.5 ) * 8.0; sd += ( ( z.b - 0.5 ) * 0.14 + ( z.a - 0.5 ) * 0.07 + ( z.g - 0.5 ) * 0.10 ) * SHORE;
  float deep = pow( A.b, 1.6667 ) * 16.0, wet = 1.0 - smoothstep( - max( px, 0.03 ), max( px, 0.03 ), sd );
  float cold = min( 1.0, C.b * 2.0 ), ever = max( 0.0, C.b * 2.0 - 1.0 ), d = C.r + n * 0.18, ty = C.g + n * 0.12;
  vec3 c = vec3( 0.0 ), w = vec3( 0.0 );
#ifdef CITY
  N = vec3( N.x * 0.35, 1.0, N.z * 0.35 ); N /= length( N ); E.b = mix( 0.5, E.b, 0.5 );
#endif
#ifdef CITY
  float lit = clamp( 0.40 + 0.60 * dot( N, vec3( -0.857, 1.0, -0.357 ) ), 0.42, 1.34 ) * ( 0.70 + 0.60 * E.b );
#else
  float lit = clamp( 0.40 + 0.60 * dot( N, vec3( pmSun.x, 1.0, pmSun.y ) ), 0.42, 1.34 ) * ( 0.70 + 0.60 * E.b );      // 日头走到哪边，山就亮哪边
#endif
  if ( wet < 0.999 ) {
    // 底：草地 → 草原 / 灌丛 → 旱塬 → 沙漠
    float a = smoothstep( 0.22, 0.36, d ), b = smoothstep( 0.48, 0.60, d ), e = smoothstep( 0.68, 0.80, d ), warm = smoothstep( 0.50, 0.62, ty );
    if ( a < 0.99 ) c += take( 0.0, 9.0 ) * ( 1.0 - a );
    float m = a * ( 1.0 - b ); if ( m > 0.01 ) { if ( warm < 0.99 ) c += take( 1.0, 10.0 ) * m * ( 1.0 - warm ); if ( warm > 0.01 ) c += take( 2.0, 11.0 ) * m * warm; }
    m = b * ( 1.0 - e ); if ( m > 0.01 ) c += take( 3.0, 10.0 ) * m;
    if ( e > 0.01 ) c += take( 4.0, 15.0 ) * e;
    c *= 0.90 + 0.20 * zz.b; c = mix( c, c * mix( vec3( 0.90, 1.0, 0.98 ), vec3( 1.10, 1.03, 0.86 ), zz.r ), 0.7 );
    // 秋草转黄
    c = mix( c, dot( c, Y3 ) * vec3( 1.22, 1.02, 0.52 ), lG.x * 0.62 * ( 1.0 - a ) * smoothstep( 0.2, 0.6, cold + n * 0.4 ) ); c *= mix( vec3( 1.0 ), vec3( 0.92, 1.02, 0.86 ), lG.y );
    // 田
    float far = smoothstep( 0.35, 0.62, B.g + n * 0.55 );
    if ( far > 0.01 ) { float k = smoothstep( 0.2, 0.5, cold + n * 0.3 ); vec3 f = vec3( 0.0 ); if ( k > 0.01 ) f += two( ${N0 + 2}.0, 7.5 ) * k; if ( k < 0.99 ) f += two( ${N0 + 3}.0, 7.5 ) * ( 1.0 - k ); c = mix( c, f, far ); }
    // 林：寒处松杉，热处雨林
    float wd = B.r + n * 0.7, wo = smoothstep( 0.42 - 0.16 * afar, 0.54 + 0.22 * afar, wd );
    c *= 1.0 - 0.30 * smoothstep( 0.26, 0.44, wd ) * ( 1.0 - wo );
    if ( wo > 0.01 ) {
      float p = smoothstep( 0.36, 0.26, ty ), j = smoothstep( 0.62, 0.74, ty ), r = 1.0 - p - j, k = smoothstep( 0.2, 0.5, cold + n * 0.3 ); vec3 f = vec3( 0.0 );
      if ( p > 0.01 ) f += take( 9.0, 11.0 ) * p; if ( j > 0.01 ) f += take( 10.0, 12.0 ) * j;
      if ( r > 0.01 ) { if ( k > 0.01 ) f += two( ${N0}.0, 12.0 ) * r * k; if ( k < 0.99 ) f += two( ${N0 + 1}.0, 12.0 ) * r * ( 1.0 - k ); }
      c = mix( c, f * ( 0.92 + 0.22 * zz.b ), wo );
    }
    // 岩
    float ro = smoothstep( 0.40, 0.62, B.b + n * 0.5 + ( 1.0 - N.y ) * 0.7 - 0.10 );
    if ( ro > 0.01 ) { vec3 f = take( 5.0, 9.0 ); f = mix( f, dot( f, Y3 ) * vec3( 1.42, 1.06, 0.70 ), smoothstep( 0.35, 0.62, d ) ); c = mix( c, f, ro ); }
    // 雪：高山终年，冬天由北往南
#ifdef CITY
    cold = mix( cold, 1.0, smoothstep( 0.42, 0.62, cold ) * 0.85 );
#endif
    float sn = max( smoothstep( 0.30, 0.62, ever + n * 0.5 ), smoothstep( 0.30, 0.70, cold * pmWin + n * 0.6 * pmWin ) * ( 0.88 - 0.62 * wo * ( 1.0 - ro ) - 0.42 * far ) );
    if ( sn > 0.01 ) c = mix( c, take( 6.0, 12.0 ), sn * ( 1.0 - 0.35 * ro * smoothstep( 0.9, 0.5, N.y ) ) );
    // 城基
    float pv = smoothstep( 0.34, 0.60, A.g + n * 0.35 ); if ( pv > 0.01 ) c = mix( c, mix( take( 7.0, 6.0 ), take( 6.0, 12.0 ), 0.6 * cold * pmWin ), pv * 0.92 );
    c *= lit;
    // 岸：海边一带沙滩，河边一线卵石与湿泥
    float sea = smoothstep( 0.02, 0.10, A.b ), bw = mix( 0.16 + 0.22 * z.g, 0.42 + 0.60 * z.r, sea ), be = 1.0 - smoothstep( bw * 0.45, bw, sd );
    if ( be > 0.01 ) c = mix( c, mix( take( 4.0, 9.0 ) * vec3( 1.02, 1.02, 1.0 ), vec3( 0.93, 0.95, 0.98 ), 0.6 * cold * pmWin ) * mix( 0.86, 1.04, sea ), be * 0.88 );
    c *= 1.0 - 0.34 * ( 1.0 - smoothstep( 0.0, 0.16, sd ) ) * smoothstep( 0.10, 0.03, px );
  }
  if ( wet > 0.001 ) {
    // 水：两层波纹相错流动，浅处透出沙色，岸边一道一道细浪
    float s = max( - sd, 0.0 ); vec2 kp = tP; tP = kp + vec2( pmT * 0.10, pmT * 0.05 ); vec3 a = take( 8.0, 10.0 ); tP = vec2( kp.y, - kp.x ) * 0.0 + kp * 1.27 - vec2( pmT * 0.09, - pmT * 0.07 ); vec3 b = take( 8.0, 10.0 ); tP = kp;
    w = mix( a, b, 0.5 ); w = mix( w, vec3( 0.30, 0.53, 0.64 ), 0.30 ); 
    w *= mix( vec3( 1.14, 1.08, 1.00 ), vec3( 0.70, 0.80, 0.90 ), smoothstep( 0.2, 7.0, deep + zz.r * 1.5 - 0.7 ) );
    w = mix( w, vec3( 0.66, 0.74, 0.62 ) * ( 0.7 + 0.5 * dot( a, Y3 ) ), 0.62 * exp( - s * 3.2 ) );
    float wa = sin( s * 7.0 - pmT * 0.9 + z.r * 9.0 + zz.g * 14.0 ), fo = smoothstep( 0.72, 1.0, wa ) * exp( - s * 1.5 ) * smoothstep( 0.03, 0.12, s ) * ( 0.35 + 0.65 * z.g ) * 0.55 + ( 1.0 - smoothstep( 0.02, 0.09, abs( s - 0.05 ) ) ) * 0.35;
    w = mix( w, vec3( 0.93, 0.96, 0.92 ), fo * smoothstep( 0.22, 0.08, px ) );
    vec3 v = normalize( pmEye - vW ); float fr = pow( 1.0 - max( v.y, 0.0 ), 3.0 ) * ( 1.0 - pmK ), gl = smoothstep( 0.60, 0.92, texture2D( lZ, g * 0.21 + pmT * vec2( 0.021, 0.014 ) ).g * 0.6 + texture2D( lZ, g * 0.33 - pmT * vec2( 0.017, 0.022 ) ).b * 0.4 );
    w = mix( w, pmMist * vec3( 0.92, 1.0, 1.06 ), fr * 0.5 ) + gl * ( 0.05 + 0.28 * fr );
    c = mix( c, w, wet );
  }
#ifdef CITY
  c = cityTone( c, sc ); c = pmFar( pmDrift( c, sc * 11.0 ) * pmTint, vW );
#else
  c = pmDim( pmFar( mix( pmDrift( c, pmG( vW ) ), c * 0.98, 0.85 * afar ) * pmTint, vW ), pmG( vW ) );
#endif
  // 图的尽头隐在雾里
  vec2 q = min( u, 1.0 - u ) / lR.zw; float ed = min( q.x, q.y );
#ifdef CITY
  ed = smoothstep( 0.0, 9.0, ed + n * 6.0 );
#else
  vec2 cr = max( 70.0 - q, 0.0 ); ed = min( ed, 70.0 - length( cr ) );
  if ( ed < 46.0 ) { vec4 y = texture2D( lZ, g * 0.0047 + 0.11 ); ed = smoothstep( 0.0, 24.0, ed - ( y.r * 0.5 + y.g * 0.3 + z.r * 0.2 ) * 21.0 ); } else ed = 1.0;
#endif
  if ( ed <= 0.0 ) discard; c = mix( pmWar > 0.0 ? mix( pmMist, pmSand( pmG( vW ) ), smoothstep( 0.0, 0.07, pmWar ) ) : pmMist, c, ed );
  gl_FragColor = vec4( c, 1.0 );
}`;

  const _pm = new THREE.Matrix4(), _fr = new THREE.Frustum(), _bx = new THREE.Box3();
  class Ground {
    constructor(L) {
      this.L = L; const n = GRID, P = [], I = [];
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) P.push(i, j, 0);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; if ((i + j) & 1) I.push(a, b, d, a, d, c); else I.push(a, b, c, b, d, c); }
      const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
      this.max = 420; this.nd = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); this.nd.setUsage(THREE.DynamicDrawUsage); g.setAttribute('nd', this.nd); g.instanceCount = 0;
      const mat = this.mat = shader(GROUND_VS, 'uniform vec2 lG;\n' + GROUND_FS, {}, { lH: { value: L.tH }, lA: { value: L.ta }, lB: { value: L.tb }, lN: { value: L.tn }, lP: { value: new THREE.Vector2(L.nx, L.nz) }, lG: { value: new THREE.Vector2() } });
      const m = this.mesh = new THREE.Mesh(g, mat); m.name = 'Ground'; m.frustumCulled = false; m.renderOrder = -10;
      this.leaf = GRID * L.r * 2; this.top = 0; while (this.leaf * (1 << this.top) < Math.max(L.nx, L.nz) * L.r) this.top++;
      this.key = '';
    }
    update(eye) {
      const L = this.L, cam = SG.Gfx.camera, out = this.nd.array; let n = 0;
      _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm);
      const K = 2.5, walk = (l, x, y) => {
        const s = this.leaf * (1 << l); if (x >= L.x1 || y >= L.z1 || x + s <= L.x0 || y + s <= L.z0) return;
        _bx.min.set(x, 0, -y - s); _bx.max.set(x + s, L.top, -y); if (!_fr.intersectsBox(_bx)) return;
        if (l > 0 && _bx.distanceToPoint(eye) < s * 0.5 * K) { const h = s / 2; walk(l - 1, x, y); walk(l - 1, x + h, y); walk(l - 1, x, y + h); walk(l - 1, x + h, y + h); return; }
        if (n < this.max) { const o = n++ * 4; out[o] = x; out[o + 1] = y; out[o + 2] = s; out[o + 3] = s * K; }
      };
      walk(this.top, L.x0, L.z0);
      this.geo.instanceCount = n; this.nd.needsUpdate = true;
    }
    dispose() { this.geo.dispose(); this.mat.dispose(); }
  }

  // ---------------------------------------------------------------- 树：林边、河边、田间一棵一棵立着的画 --
  const KIND = [   // 春夏秋冬的色调（四季的树共用一张图）：[r, g, b, 花 / 叶子去色]
    [[1, 1, 1, 0], [1.02, 1.16, 0.92, 0], [0.94, 0.94, 0.9, 0], [1, 1, 1, 0]],
    [[1.06, 1.12, 0.92, 0], [0.86, 1.08, 0.72, 0], [1.55, 0.86, 0.34, 0.75], [1, 1, 1, 0]],
    [[1.02, 1.08, 0.9, 0], [0.86, 1.06, 0.76, 0], [1.3, 1.04, 0.5, 0.5], [1, 1, 1, 0]],
    [[1, 1, 1, 0], [0.54, 0.80, 0.40, 1], [1.25, 0.56, 0.36, 1], [1, 1, 1, 0]],
    [[0.74, 0.92, 0.52, 0.95], [0.60, 0.86, 0.42, 1], [1, 1, 1, 0], [1, 1, 1, 0]],
    [[1, 1, 1, 0], [0.96, 1.1, 0.86, 0], [1.1, 1.0, 0.72, 0], [1, 1, 1, 0]],
    [[0.74, 0.92, 0.52, 0.95], [0.60, 0.86, 0.42, 1], [1, 1, 1, 0], [1, 1, 1, 0]],
    [[1, 1, 1, 0], [1, 1.12, 0.92, 0], [0.96, 0.96, 0.88, 0], [1, 1, 1, 0]],
    [[1, 1.05, 0.9, 0], [0.9, 1.08, 0.78, 0], [1.3, 0.92, 0.5, 0.5], [1, 1, 1, 0]],
    [[1, 1, 1, 0], [1, 1.1, 0.92, 0], [0.96, 0.96, 0.88, 0], [1, 1, 1, 0]],
    // 枣椰、椰子、金合欢、猴面包树、雨林大树、橄榄、伞松、白桦、北方冷杉、旱地灌木
    [[1, 1, 1, 0], [0.95, 1.05, 0.86, 0], [1.08, 1, 0.82, 0], [1, 1, 0.92, 0]],
    [[1, 1, 1, 0], [0.95, 1.06, 0.88, 0], [1.04, 1, 0.86, 0], [1, 1, 0.94, 0]],
    [[1, 1.05, 0.9, 0], [0.94, 1.08, 0.8, 0], [1.2, 1, 0.6, 0.25], [1.14, 1, 0.68, 0.2]],
    [[1, 1.04, 0.92, 0], [0.94, 1.08, 0.82, 0], [1.16, 1, 0.66, 0.2], [1.1, 1, 0.74, 0.15]],
    [[1, 1, 1, 0], [0.92, 1.08, 0.86, 0], [1, 1.02, 0.86, 0], [0.95, 1, 0.9, 0]],
    [[1, 1, 1, 0], [0.98, 1.06, 0.9, 0], [1.05, 1, 0.84, 0], [0.95, 0.97, 0.92, 0]],
    [[1, 1, 1, 0], [1, 1.1, 0.92, 0], [1, 0.97, 0.86, 0], [0.96, 0.98, 0.94, 0]],
    [[1.05, 1.12, 0.9, 0], [0.86, 1.06, 0.74, 0], [1.5, 1.1, 0.42, 0.6], [1, 1, 1, 0]],
    [[1, 1, 1, 0], [1, 1.12, 0.92, 0], [0.94, 0.94, 0.9, 0], [1, 1, 1, 0]],
    [[1, 1.06, 0.88, 0], [1, 1, 0.82, 0], [1.2, 0.95, 0.62, 0.2], [1, 1, 1, 0]],
  ];
  const tintU = { value: KIND.map(() => new THREE.Vector4(1, 1, 1, 0)) };
  const TREE_AT = `
attribute vec4 at; attribute float kd; uniform vec4 lE;
float grow() { return 1.0 - smoothstep( lE.w * 0.72, lE.w, distance( at.xyz, lE.xyz ) ); }`;
  const TREE_VS = `uniform float pmK, pmT; uniform vec4 kt[20];` + TREE_AT + `
varying vec2 vUv; varying vec3 vW; varying float vS; varying vec4 vT;
void main() {
  float fx = fract( at.x * 7.31 ) < 0.5 ? position.x : 1.0 - position.x, k = at.w * grow();
  vUv = vec2( ( mod( kd, 5.0 ) + fx * 0.98 + 0.01 ) / 5.0, ( floor( kd / 5.0 ) + 1.0 - position.y * 0.985 ) / 4.0 );
  vec3 R = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ), V = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] ), up = normalize( mix( vec3( 0.0, 1.0, 0.0 ), V, 0.45 ) );
  float sw = sin( pmT * 1.3 + at.x + at.z ) * 0.035 * position.y;
  vW = at.xyz + k * ( ( position.x - 0.5 + sw ) * R + ( position.y - 0.03 ) * up );
  vS = 0.90 + 0.22 * fract( at.z * 5.17 ); vT = kt[ int( kd + 0.5 ) ];
  gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 );
}`, TREE_FS = `
uniform sampler2D tA, tB; varying vec2 vUv; varying vec3 vW; varying float vS; varying vec4 vT;
void main() {
  vec2 g = pmG( vW ); vec4 c = texture2D( tA, vUv ); if ( pmWin > 0.0 ) c = mix( c, texture2D( tB, vUv ), pmWn( g ) );
  if ( c.a < 0.42 ) discard;
  c.rgb /= max( c.a, 0.01 );
  float l = dot( c.rgb, vec3( 0.36, 0.50, 0.14 ) ), leaf = 1.0 - smoothstep( 0.80, 0.92, fract( vUv.y * 4.0 ) );
  vec3 t = mix( c.rgb, vec3( l ) * 1.05, vT.a * leaf ) * mix( vec3( 1.0 ), vT.rgb, leaf ) * vS;
  gl_FragColor = vec4( pmDim( pmFar( pmDrift( t, g ) * pmTint * 1.10, vW ), g ), 1.0 );
}`, SHADE_VS = TREE_AT + `
uniform vec4 pmSun; varying vec2 q;
void main() { q = position.xy * 2.0 - 1.0; vec3 w = at.xyz + vec3( q.x * 0.46 - 0.187 * pmSun.x, 0.05, q.y * 0.26 + 0.05 ) * at.w * grow(); gl_Position = projectionMatrix * viewMatrix * vec4( w, 1.0 ); vec4 d = projectionMatrix * viewMatrix * vec4( w + normalize( cameraPosition - w ) * 0.5, 1.0 ); gl_Position.z = d.z / d.w * gl_Position.w; }`,
    SHADE_FS = 'varying vec2 q; void main() { float a = 1.0 - smoothstep( 0.2, 1.0, length( q ) ); if ( a < 0.01 ) discard; gl_FragColor = vec4( 0.0, 0.0, 0.0, a * 0.34 ); }';
  // 一处长什么树：[多密 0…1, 哪一种, 多高]（k = 0…1 的随机数）
  function flora(L, x, y, k, sd) {
    const m = nMix(x, y), wd = L.at('b', 0, x, y) + m * 0.7, farm = L.at('b', 1, x, y) + m * 0.55, rock = L.at('b', 2, x, y), dry = L.at('c', 0, x, y), typ = L.at('c', 1, x, y);
    let p = wd > 0.62 ? 0.34 : wd > 0.40 ? 0.74 : wd > 0.28 ? 0.20 : 0.028;
    if (farm > 0.5) p = 0.035; if (rock > 0.5) p *= 0.4; if (dry > 0.6) p = sd < 1.6 ? 0.16 : 0.012; else if (dry > 0.3 && wd < 0.4) p = typ > 0.55 ? 0.07 : 0.02;
    const bank = sd < 1.5 && dry < 0.6; if (bank) p = Math.max(p, 0.13);
    let kd, sz = 1.15;
    if (dry > 0.6) { kd = sd < 1.8 ? 10 : 19; sz = kd === 10 ? 1.3 : 0.6; }
    else if (dry > 0.27 && typ > 0.52) { kd = y < 40 ? (k < 0.62 ? 12 : k < 0.74 ? 13 : 19) : (k < 0.36 ? 15 : k < 0.58 ? 16 : k < 0.8 ? 7 : 8); sz = kd === 13 ? 1.5 : kd === 8 || kd === 19 ? 0.7 : 1.15; }
    else if (dry > 0.27) { kd = k < 0.6 ? 19 : k < 0.8 ? 8 : 17; sz = kd === 17 ? 1.1 : 0.62; }
    else if (typ > 0.66) { kd = L.coast(x, y) < 5 && k < 0.7 ? 11 : k < 0.62 ? 14 : k < 0.78 ? 5 : 11; sz = 1.32; }
    else if (typ < 0.31) { kd = k < 0.45 ? 0 : k < 0.86 ? 18 : 17; sz = 1.25; }
    else if (bank && k < 0.5) { kd = 2; sz = 1.25; }
    else if (rock > 0.45) { kd = k < 0.6 ? 9 : 0; sz = 1.05; }
    else if (typ > 0.52 && k < 0.34) { kd = 5; sz = 1.15; }
    else { kd = k < 0.42 ? 1 : k < 0.54 ? 3 : k < 0.62 ? 6 : k < 0.68 ? 4 : k < 0.82 ? 14 : k < 0.92 ? 9 : 8; sz = kd === 14 ? 1.35 : kd === 8 ? 0.7 : 1.15; }
    return [p, kd, sz];
  }
  const CHUNK = 24, STEP = 1.05;
  class Trees {
    constructor(L, tA, tB, clear) {
      this.L = L; this.clear = clear; this.at = new Map(); this.group = new THREE.Group(); this.group.name = 'Trees';
      this.lE = { value: new THREE.Vector4(0, 0, 0, 150) };
      this.mat = shader(TREE_VS, TREE_FS, { side: THREE.DoubleSide }, { tA: { value: tA }, tB: { value: tB || tA }, kt: tintU, lE: this.lE });
      this.shade = shader(SHADE_VS, SHADE_FS, Object.assign({}, BLEND), { lE: this.lE });
      this.quad = new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3); this.idx = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 2, 1, 3]), 1);
    }
    // 一块地上的树（只取决于地图，每次都一样）
    make(ci, cj) {
      const L = this.L, X0 = ci * CHUNK, Y0 = cj * CHUNK, A = [], K = []; let s = ((ci * 73856093) ^ (cj * 19349663)) >>> 0 || 1;
      const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296), n = Math.round(CHUNK / STEP); let lo = 99, hi = 0;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = X0 + (i + 0.1 + rnd() * 0.8) * CHUNK / n, y = Y0 + (j + 0.1 + rnd() * 0.8) * CHUNK / n, r = rnd(), k = rnd(), z = rnd();
        if (x < L.x0 + 3 || x > L.x1 - 3 || y < L.z0 + 3 || y > L.z1 - 3) continue;
        const sd = L.waterDist(x, y); if (sd < 0.42) continue;
        const f = flora(L, x, y, k, sd); if (r > f[0] || this.clear(x, y) < 0.55) continue;
        const h = L.surfaceY(x, y); if (h > 6.2) continue;
        const kd = f[1], sz = f[2];
        A.push(x, h - 0.03, -y, sz * (0.78 + 0.44 * z)); K.push(kd); if (h < lo) lo = h; if (h > hi) hi = h;
      }
      if (!K.length) return { t: null };
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', this.quad); g.setIndex(this.idx);
      g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); g.setAttribute('kd', new THREE.InstancedBufferAttribute(new Float32Array(K), 1)); g.instanceCount = K.length;
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(X0 + CHUNK / 2, (lo + hi) / 2 + 0.6, -Y0 - CHUNK / 2), CHUNK * 0.75 + (hi - lo) / 2);
      const t = new THREE.Mesh(g, this.mat), sh = new THREE.Mesh(g, this.shade); t.renderOrder = -6; sh.renderOrder = -7; this.group.add(sh); this.group.add(t);
      return { t, sh, g, n: K.length };
    }
    update(eye, now) {
      const E = this.lE.value, F = _fr, L = this.L, far = E.w = lean() ? 125 : 165; E.set(eye.x, eye.y, eye.z, far); if (eye.y > far) { this.group.visible = false; return; } this.group.visible = true;
      // 由近及远：看得见的块没有就补，每帧至多几块
      const c0 = Math.floor((eye.x - far) / CHUNK), c1 = Math.floor((eye.x + far) / CHUNK), d0 = Math.floor((-eye.z - far) / CHUNK), d1 = Math.floor((-eye.z + far) / CHUNK), want = [];
      for (let j = d0; j <= d1; j++) for (let i = c0; i <= c1; i++) {
        const X = i * CHUNK, Y = j * CHUNK; if (X >= L.x1 || Y >= L.z1 || X + CHUNK <= L.x0 || Y + CHUNK <= L.z0) continue;
        _bx.min.set(X, 0, -Y - CHUNK); _bx.max.set(X + CHUNK, 7, -Y); const d = _bx.distanceToPoint(eye); if (d > far || !F.intersectsBox(_bx)) continue;
        const k = i + ',' + j, c = this.at.get(k); if (c) c.used = now; else want.push([d, i, j, k]);
      }
      if (want.length) { want.sort((a, b) => a[0] - b[0]); const t0 = performance.now(); for (const [, i, j, k] of want) { const c = this.make(i, j); c.used = now; this.at.set(k, c); if (!this.all && performance.now() - t0 > 3) break; } }
      if (this.at.size > 260) for (const [k, c] of this.at) if (now - c.used > 20) { if (c.g) { this.group.remove(c.t); this.group.remove(c.sh); c.g.dispose(); } this.at.delete(k); }
    }
    dispose() { for (const c of this.at.values()) if (c.g) c.g.dispose(); this.mat.dispose(); this.shade.dispose(); }
  }

  // ---------------------------------------------------------------- 路、航线、桥 --
  // 折线 → 圆滑的点列（Catmull-Rom，每 step 一点）
  function curve(a, step) {
    const n = a.length / 2, P = i => { i = clamp(i, 0, n - 1); return [a[i * 2], a[i * 2 + 1]]; }, out = [];
    for (let i = 0; i < n - 1; i++) {
      const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2), m = Math.max(1, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
      for (let k = 0; k < m; k++) { const t = k / m, t2 = t * t, t3 = t2 * t; out.push([0, 1].map(c => 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t3))); }
    }
    out.push(P(n - 1)); return out;
  }
  const RIBBON_VS = `
attribute vec2 rb; varying vec2 vR; varying vec3 vW;
void main() { vR = rb; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); vec4 d = projectionMatrix * viewMatrix * vec4( position + normalize( cameraPosition - position ) * 0.55, 1.0 ); gl_Position.z = d.z / d.w * gl_Position.w; }`;
  function ribbon(lines, half, y, mat) {
    const P = [], R = [], I = [];
    for (const L of lines) {
      let s = 0; const o = P.length / 3;
      L.forEach((p, i) => { const a = L[Math.max(0, i - 1)], b = L[Math.min(L.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l * half, ny = (b[0] - a[0]) / l * half; if (i) s += Math.hypot(p[0] - a[0], p[1] - a[1]);
        for (const k of [-1, 1]) { P.push(p[0] + nx * k, y(p[0], p[1]), -(p[1] + ny * k)); R.push(k, s); } if (i) { const q = o + i * 2; I.push(q - 2, q - 1, q, q, q - 1, q + 1); } });
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('rb', new THREE.Float32BufferAttribute(R, 2)); g.setIndex(I);
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; return m;
  }
  const roadMat = () => shader(RIBBON_VS, TAKE + `
varying vec2 vR; varying vec3 vW;
void main() {
  tP = vec2( vW.x, vW.y * ${CP.toFixed(5)} - vW.z * ${SP.toFixed(5)} ); tX = dFdx( tP ); tY = dFdy( tP ); vec2 g = vec2( vW.x, - vW.z ); vec4 z = texture2D( lZ, g * ${ZK.toFixed(6)} * 1.7 ); tV = z.r;
  float e = abs( vR.x ) + ( z.b - 0.5 ) * 0.42 + ( z.a - 0.5 ) * 0.22, a = 1.0 - smoothstep( 0.62, 0.86, e ); if ( a < 0.01 ) discard;
  vec3 c = take( 7.0, 6.0 ) * vec3( 1.02, 0.98, 0.90 ); c *= 1.0 - 0.20 * smoothstep( 0.34, 0.66, e ) + 0.07 * smoothstep( 0.4, 0.0, abs( abs( vR.x ) - 0.28 ) * 6.0 ) * -1.0; c = mix( c, vec3( 0.86, 0.88, 0.92 ), 0.55 * pmWn( g ) );
  c = pmDim( pmFar( pmDrift( c, pmG( vW ) ) * pmTint, vW ), pmG( vW ) ); a *= 0.94; gl_FragColor = vec4( c * a, a );
}`, Object.assign({}, BLEND));
  const laneMat = () => shader(RIBBON_VS, `
varying vec2 vR; varying vec3 vW;
void main() { float d = fract( vR.y * 0.62 - pmT * 0.10 ), a = smoothstep( 0.0, 0.08, d ) * smoothstep( 0.52, 0.44, d ) * ( 1.0 - smoothstep( 0.5, 1.0, abs( vR.x ) ) ) * 0.46; if ( a < 0.01 ) discard; gl_FragColor = vec4( pmDim( vec3( 0.96, 0.97, 0.90 ) * pmTint, pmG( vW ) ) * a, a ); }`, Object.assign({}, BLEND));
  function bridges(list) {
    const P = [], N = [], C = [], tri = (a, b, c, k) => { const u = [0, 1, 2].map(i => b[i] - a[i]), v = [0, 1, 2].map(i => c[i] - a[i]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1; for (const p of [a, b, c]) { P.push(...p); N.push(n[0] / l, n[1] / l, n[2] / l); C.push(...k); } }, quad = (a, b, c, d, k) => { tri(a, b, c, k); tri(a, c, d, k); };
    const W = 0.27, col = [[0.71, 0.53, 0.34], [0.63, 0.46, 0.29], [0.77, 0.59, 0.39]], rail = [0.47, 0.31, 0.19], post = [0.40, 0.26, 0.16];
    for (const [ax, ay, bx, by] of list) {
      let dx = bx - ax, dy = by - ay; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; const T = l + 0.7, n = Math.max(6, Math.round(T / 0.13)), arc = 0.16 + Math.min(0.26, l * 0.09), Y = t => 0.12 + arc * Math.sin(Math.PI * clamp(t, 0, 1));
      const at = (t, s, y) => { const d = -0.35 + t * T; return [ax + dx * d - dy * s, y, -(ay + dy * d + dx * s)]; };
      for (let i = 0; i < n; i++) {
        const a = (i + 0.06) / n, b = (i + 0.94) / n, k = col[i % 3], y0 = Y(a), y1 = Y(b);
        quad(at(a, -W, y0), at(b, -W, y1), at(b, W, y1), at(a, W, y0), k); for (const s of [-W, W]) quad(at(a, s, y0 - 0.07), at(b, s, y1 - 0.07), at(b, s, y1), at(a, s, y0), rail);
      }
      const m = Math.max(3, Math.round(T / 0.45));
      for (const s of [-W, W]) for (let i = 0; i <= m; i++) {
        const t = i / m, y = Y(t), r = 0.022; quad(at(t, s - r, -0.3), at(t, s + r, -0.3), at(t, s + r, y + 0.17), at(t, s - r, y + 0.17), post); quad(at(t - r / T, s, -0.3), at(t + r / T, s, -0.3), at(t + r / T, s, y + 0.17), at(t - r / T, s, y + 0.17), post);
        if (i < m) { const q = (i + 1) / m; for (const h of [0.10, 0.155]) quad(at(t, s, y + h - 0.018), at(q, s, Y(q) + h - 0.018), at(q, s, Y(q) + h + 0.012), at(t, s, y + h + 0.012), rail); }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('tone', new THREE.Float32BufferAttribute(C, 3));
    const m = new THREE.Mesh(g, shader('attribute vec3 tone; varying vec3 vC, vW, vN; void main() { vC = tone; vN = normal; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }', `
varying vec3 vC, vW, vN;
void main() { vec3 n = normalize( vN ); n *= n.y < 0.0 ? -1.0 : 1.0; vec2 g = pmG( vW ); vec3 c = vC * mix( vec3( 0.66, 0.68, 0.74 ), vec3( 1.22, 1.12, 0.96 ), max( 0.0, dot( n, normalize( vec3( -0.52, 0.72, 0.46 ) ) ) ) ); c = mix( c, vec3( 0.88, 0.91, 0.97 ), 0.7 * pmWn( g ) * smoothstep( 0.5, 0.9, n.y ) );
  gl_FragColor = vec4( pmDim( pmFar( pmDrift( c, g ) * pmTint, vW ), g ), 1.0 ); }`, { side: THREE.DoubleSide })); m.name = 'Bridges'; m.frustumCulled = false; m.renderOrder = -5; return m;
  }

  // ---------------------------------------------------------------- 一片天下 --
  function build(L, o) {
    U.lC.value = L.tc; U.lR.value.set(L.x0, L.z1, 1 / (L.nx * L.r), 1 / (L.nz * L.r));
    const group = new THREE.Group(); group.name = 'Land';
    const ground = new Ground(L), trees = new Trees(L, o.trees, o.treesW, o.clear || (() => 9)); group.add(ground.mesh); group.add(trees.group);
    const up = (x, y) => Math.max(0.02, L.surfaceY(x, y)) + 0.03, R = L.roads || (L.roads = Object.fromEntries(Object.entries(L.meta.roads).map(([k, a]) => [k, curve(a, 0.45)])));
    const road = ribbon(Object.values(R), 0.25, up, roadMat()); road.name = 'Roads'; road.renderOrder = -9; group.add(road);
    const lanes = L.lanes || (L.lanes = Object.fromEntries(Object.entries(L.meta.lanes).map(([k, a]) => [k, curve(a, 1.2)]))), ln = Object.values(lanes);
    if (ln.length) { const m = ribbon(ln, 0.07, () => 0.05, laneMat()); m.name = 'SeaLanes'; m.renderOrder = -8; group.add(m); }
    if (L.meta.bridges.length) group.add(bridges(L.meta.bridges));
    const G = ground.mat.uniforms.lG.value; let t = 0, q0 = MT.q, q1 = MT.q, mixT = 1;
    const tone = () => {
      const k = mixT, f = (q, i) => (i ? (q === 1 ? 1 : 0) : q === 2 ? 1 : q === 3 ? 0.55 : 0), lerp = (a, b) => a + (b - a) * k;
      G.set(lerp(f(q0, 0), f(q1, 0)), lerp(f(q0, 1), f(q1, 1))); U.pmWin.value = lerp(q0 === 3 ? 1 : 0, q1 === 3 ? 1 : 0); U.lS.value = MT.side ? k : 1 - k; if (k >= 1) U.lS.value = MT.side;
      tintU.value.forEach((v, i) => { const a = KIND[i][q0], b = KIND[i][q1]; v.set(lerp(a[0], b[0]), lerp(a[1], b[1]), lerp(a[2], b[2]), lerp(a[3], b[3])); });
    };
    tone();
    return {
      group, ground, trees, L, get q() { return q1; }, get q0() { return q0; }, get k() { return mixT; },
      // 换季：新的一季已在 materials(q) 里画好
      turn(q, instant) { if (q === q1) return; q0 = q1; q1 = q; mixT = instant ? 1 : 0; if (instant) q0 = q; tone(); },
      snow(tex) { trees.mat.uniforms.tB.value = tex; },
      update(dt, eye) { t += dt; if (mixT < 1) { mixT = Math.min(1, mixT + dt / 3); if (mixT >= 1) q0 = q1; tone(); } U.lQ.value = lean() || SG.Gfx.renderer.getPixelRatio() < 0.99 ? 1 : 0; ground.update(eye); trees.update(eye, t); },
      dispose() { ground.dispose(); trees.dispose(); group.traverse(m => { if (m.isMesh) { m.geometry.dispose(); if (m.material.dispose) m.material.dispose(); } }); },
    };
  }

  SG.Land = { TAKE, GROUND_FS, flora, nMix, tint: tintU, noise: nTex, put, store, file, bytes, bitmap, picture, load, materials, build, curve, U, PARS, BLEND, shader, lean, P0, SP, CP, CT, get season() { return MT.q; } };
})();

;
/* ==== js/isles.js ==== */
'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 传说之地（SG.Isles）
     天涯海角的十六处秘境：海上仙山、沉没的古城、沉睡的龙……现在只能远望；日后的副本、秘藏与奇遇都落在这里。
     位置来自地图的控制图（art/land/<地区>.js 的 isles：键 → [x, y, 地基半径]），画在 art/land/isles.js（一处一幅）。
     SG.Isles.LIST[key]         { name, tale, tag, glow }
     SG.Isles.state(key)        'sealed'（日后：G.isles[key]）
     SG.Isles.ready()           画已备好？  SG.Isles.load() → Promise
     SG.Isles.mesh(land)        立着的画（paint-map.js 挂上）；SG.Isles.places(land) → [{ key, x, y, z, w, h }]
     SG.Isles.update(dt, rig)   每帧：名牌、指着的一处；SG.Isles.tap(x, y) → 点中了一处吗
   ========================================================================== */
(function () {
  const SG = window.SG;
  if (!SG || SG.Isles) return;
  const LIST = {
    penglai: { name: '蓬莱', tale: '海上仙山，不死药生于此。', glow: [0.55, 1.0, 0.80] },
    fangzhang: { name: '方丈', tale: '群龙所聚，铜门千年未开。', glow: [0.45, 1.0, 0.70] },
    yingzhou: { name: '瀛洲', tale: '玉泉如酒，饮者忘忧。', glow: [0.45, 0.95, 1.0] },
    fusang: { name: '扶桑', tale: '日出之处，金乌栖于神木。', glow: [1.0, 0.80, 0.35] },
    guixu: { name: '归墟', tale: '众水所归，无底之谷。', glow: [0.62, 0.50, 1.0] },
    yanzhou: { name: '炎洲', tale: '山火不灭，古兵铸于其中。', glow: [1.0, 0.48, 0.22] },
    jiaoren: { name: '鲛人宫', tale: '鲛人泣泪成珠，夜织水绡。', glow: [1.0, 0.58, 0.62] },
    xuangui: { name: '玄龟', tale: '背负灵山，漂流四海。', glow: [0.55, 0.95, 0.60], swim: true },
    atlantis: { name: '亚特兰蒂斯', tale: '一日一夜之间，沉于西海。', glow: [0.55, 0.90, 0.95] },
    hesperides: { name: '金苹果园', tale: '巨蟒盘树而眠，守着金苹果。', glow: [1.0, 0.86, 0.40] },
    thule: { name: '图勒', tale: '极北之地，半年为昼，半年为夜。', glow: [0.60, 0.86, 1.0] },
    zhulong: { name: '烛龙', tale: '睁眼为昼，闭眼为夜。', glow: [1.0, 0.45, 0.32] },
    pengchao: { name: '大鹏巢', tale: '翼若垂天之云，一卵大如屋。', glow: [1.0, 0.88, 0.62] },
    luocha: { name: '罗刹国', tale: '夜叉所居，商船莫近。', glow: [1.0, 0.36, 0.26] },
    chenzhou: { name: '沉船墓场', tale: '一盏鬼灯，引船触礁。', glow: [0.52, 1.0, 0.60] },
    kunlun: { name: '昆仑', tale: '西王母之国，仙桃三千年一熟。', glow: [1.0, 0.78, 0.60] },
  };
  const SPREAD = 11.8, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  let tex = null, at = null, wait = null, now = null, hov = null, pin = null, card = null, layer = null, tags = null, held = '';

  const load = () => wait || (wait = (async () => { await SG.Land.file('isles'); at = SG.Land.store['isles-at']; tex = await SG.Land.picture('isles', { alpha: true }); })().catch(e => { wait = null; console.warn('isles: ' + (e && e.message)); }));
  const ready = () => !!tex;
  function places(L) {
    const I = L.meta.isles || {}, out = [];
    for (const k in I) if (LIST[k] && at && at.at[k]) { const r = at.at[k], w = SPREAD * r[2] / 500, h = w * r[3] / r[2]; out.push({ key: k, x: I[k][0], y: LIST[k].swim ? 0 : Math.max(0, L.surfaceY(I[k][0], I[k][1])), z: -I[k][1], w, h, swim: !!LIST[k].swim }); }
    return out;
  }
  // 每处两张：身下一团光、立着的画。一律正对镜头，深浅取它前面一点的地方，不会被自己的地面吃掉
  function mesh(L) {
    now = null; const P = places(L); if (!P.length || !tex) return null;
    const c = [], q = [], uv = [], gl = [], I = [], S = at.size, pad = 1.5;
    P.forEach((p, i) => { const r = at.at[p.key], g = LIST[p.key].glow; for (let t = 0; t < 2; t++) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const o = c.length / 3; if (!a && !b) I.push(o, o + 1, o + 2, o + 2, o + 1, o + 3);
      c.push(p.x, p.y, p.z); if (t) { q.push((a - 0.5) * p.w, (b - 0.36) * p.h); uv.push((r[0] + a * r[2]) / S[0], (r[1] + (1 - b) * r[3]) / S[1]); } else { q.push((a - 0.5) * p.w * pad, (b - 0.5) * p.h * pad * 1.1); uv.push(a, b); }
      gl.push(g[0], g[1], g[2], (i + 1) * (t ? 1 : -1));
    } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('q', new THREE.Float32BufferAttribute(q, 2)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('gl', new THREE.Float32BufferAttribute(gl, 4)); g.setIndex(I);
    const mat = SG.Land.shader(`attribute vec2 q; attribute vec4 gl; uniform vec4 io; uniform float pmT; varying vec2 vUv; varying vec4 vG; varying vec3 vW; varying float vH;
void main() {
  float id = abs( gl.w ); vUv = uv; vG = gl; vH = abs( id - io.x ) < 0.5 ? io.y : 0.0; vec3 c = position;
  if ( abs( id - io.w ) < 0.5 ) c += vec3( - 5.0 * sin( pmT * 0.045 ), 0.06 * sin( pmT * 1.1 ), 1.8 * sin( pmT * 0.09 ) );    // 玄龟慢慢地游
  vec3 r = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ), u = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] ), n = vec3( viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2] );
  float k = io.z * ( 1.0 + 0.05 * vH ); vec3 p = c + ( r * q.x + u * q.y ) * k; vW = c; gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
  vec4 d = projectionMatrix * viewMatrix * vec4( c + n * ( gl.w > 0.0 ? 5.2 : 13.0 ) * k, 1.0 ); gl_Position.z = d.z / d.w * gl_Position.w;
}`, `
uniform sampler2D tI; varying vec2 vUv; varying vec4 vG; varying vec3 vW; varying float vH;
void main() {
  float s = 0.5 + 0.5 * sin( pmT * 0.8 + vG.w * 2.1 );
  if ( vG.w < 0.0 ) { vec2 d = ( vUv - 0.5 ) * 2.0; float a = pow( max( 0.0, 1.0 - dot( d, d ) ), 2.0 ) * ( 0.20 + 0.10 * s + 0.28 * vH + 0.16 * pmNit ); vec3 g = mix( vG.rgb, vec3( 1.0 ), 0.12 ); gl_FragColor = vec4( g * a, a * 0.35 ); return; }
  vec4 c = texture2D( tI, vUv, -0.4 ); if ( c.a < 0.01 ) discard;
  vec3 k = c.rgb / max( c.a, 0.001 ); k = pmDrift( k, pmG( vW ) ) * mix( pmTint, vec3( 1.0 ), 0.25 * pmNit ) * ( 1.0 + 0.16 * vH ) + vG.rgb * k * ( 0.05 * s + 0.30 * pmNit ); k = pmFar( k, vW );
  gl_FragColor = vec4( k * c.a, c.a );
}`, Object.assign({}, SG.Land.BLEND), { tI: { value: tex }, io: { value: new THREE.Vector4(-1, 0, 1, P.findIndex(p => p.swim) + 1 || -9) } });
    const m = new THREE.Mesh(g, mat); m.name = 'PmIsles'; m.frustumCulled = false; m.renderOrder = 4; now = { P, m, glow: 0 }; hov = pin = null; drop(); return m;
  }

  // ---------------------------------------------------------------- 名牌与小卡 --
  function drop() { if (layer) { layer.remove(); layer = null; tags = null; } if (card) { card.remove(); card = null; held = ''; } }
  const px = rig => innerHeight / (2 * Math.tan(17 * Math.PI / 180) * rig.distance), _p = new THREE.Vector3();
  function spot(p, rig) {
    const t = SG.Land.U.pmT.value, k = now.m.material.uniforms.io.value.z; _p.set(p.x, p.y, p.z); if (p.swim) { _p.x -= 5 * Math.sin(t * 0.045); _p.z += 1.8 * Math.sin(t * 0.09); }
    const s = SG.Gfx.worldToScreen(_p), u = px(rig) * k; return { x: s.x, y: s.y - 0.14 * p.h * u, w: p.w * u / 2, h: p.h * u / 2, on: s.visible !== false && s.z !== undefined ? s.z < 1 : true };
  }
  function pick(x, y) {
    const rig = SG.Game && SG.Game.rig; if (!now || !rig || !SG.PaintMap || !SG.PaintMap.active) return null; let best = null, low = 1;
    for (const p of now.P) { const s = spot(p, rig), a = (x - s.x) / Math.max(16, s.w * 0.95), b = (y - s.y) / Math.max(16, s.h * 0.95), d = a * a + b * b; if (s.on && d < low) { low = d; best = p; } }
    return best;
  }
  // 小卡上的画：从整幅里裁出来
  const shots = new Map();
  function pic(k) {
    if (!shots.has(k)) shots.set(k, (async () => {
      const d = SG.Land.store.isles, r = at.at[k]; if (!d) return null;
      const bm = await createImageBitmap(new Blob([SG.Land.bytes(d.slice(d.indexOf(',') + 1))], { type: 'image/webp' }), r[0], r[1], r[2], r[3]), c = document.createElement('canvas');
      c.width = r[2]; c.height = r[3]; c.getContext('2d').drawImage(bm, 0, 0); if (bm.close) bm.close(); return c;
    })().catch(() => null));
    return shots.get(k);
  }
  const state = k => (SG.G && SG.G.isles && SG.G.isles[k]) || 'sealed';
  function show(p, rig) {
    const hud = SG.Shell && SG.Shell.hud; if (!p || !hud || !hud.isConnected || (SG.UI.anyModal && SG.UI.anyModal())) { if (card) card.classList.remove('is-on'); held = ''; return; }
    const d = LIST[p.key];
    if (!card) { card = document.createElement('div'); card.className = 'sg-cc sg-isle'; }
    if (card.parentNode !== hud) hud.appendChild(card);
    if (held !== p.key) {
      held = p.key; card.style.setProperty('--fc', 'rgb(' + d.glow.map(v => Math.round(v * 205)).join() + ')');
      card.innerHTML = '<div class="sg-isle-pic"></div><b class="sg-cc-n">' + d.name + '</b><p>' + d.tale + '</p><small>' + (state(p.key) === 'sealed' ? '传说之地 · 尚未开启' : '传说之地') + '</small>';
      pic(p.key).then(c => { if (c && held === p.key) card.firstChild.replaceChildren(c); });
    }
    card.classList.add('is-on');
    const s = spot(p, rig); if (!s.on || s.x < -20 || s.x > innerWidth + 20 || s.y < -20 || s.y > innerHeight + 20) { card.classList.remove('is-on'); held = ''; if (p === pin) pin = null; return; }
    const W = card.offsetWidth, H = card.offsetHeight, g = Math.max(18, s.w) + 14, x = s.x + g + W < innerWidth - 8 ? s.x + g : s.x - g - W, y = clamp(s.y - H * 0.5, 86, Math.max(86, innerHeight - H - 8));
    card.style.transform = 'translate(' + Math.round(clamp(x, 8, innerWidth - W - 8)) + 'px,' + Math.round(y) + 'px)';
  }
  function names(rig) {
    const hud = SG.Shell && SG.Shell.hud; if (!hud) return;
    if (!layer) { layer = document.createElement('div'); layer.className = 'sg-isle-names'; tags = now.P.map(p => { const e = document.createElement('span'); e.textContent = LIST[p.key].name; layer.appendChild(e); return { e, k: '' }; }); }
    if (layer.parentNode !== hud) hud.insertBefore(layer, hud.firstChild);
    const a = 1 - smooth(250, 420, rig.distance);
    now.P.forEach((p, i) => { const s = spot(p, rig), v = a > 0.02 && s.on && s.x > -80 && s.x < innerWidth + 80 && s.y > -80 && s.y < innerHeight + 60, T = tags[i], k = v ? Math.round(s.x) + ',' + Math.round(s.y + s.h * 1.13) + ',' + a.toFixed(2) : ''; if (k === T.k) return; T.k = k; T.e.style.display = v ? 'block' : 'none'; if (v) { const q = k.split(','); T.e.style.transform = 'translate(' + q[0] + 'px,' + q[1] + 'px) translate(-50%,0)'; T.e.style.opacity = a; } });
  }
  function update(dt, rig, ptr, city) {
    if (!now) return;
    const u = now.m.material.uniforms.io.value; u.z = 1 + 1.3 * smooth(240, 900, rig.distance);
    if (ptr) { if (ptr.move) { const p = ptr.on && city < 0 && !rig._dragging && rig.inputEnabled ? pick(ptr.x, ptr.y) : null; if (p !== hov) { hov = p; SG.Gfx.renderer.domElement.style.cursor = p ? 'pointer' : city >= 0 ? 'pointer' : ''; } } }
    if (pin && (rig._dragging || rig._hand)) pin = null;
    const f = pin || hov; if (f) { const id = now.P.indexOf(f) + 1; if (u.x !== id) { u.x = id; now.glow = Math.min(now.glow, 0.2); } }
    now.glow += ((f ? 1 : 0) - now.glow) * (1 - Math.exp(-dt * 8)); u.y = now.glow; if (!f && now.glow < 0.01) u.x = -1;
    names(rig); show(f, rig);
  }
  function tap(x, y) { const p = pick(x, y); if (!p) { pin = null; return false; } pin = p; const rig = SG.Game.rig; if (rig.distance > 75) rig.flyTo(p.x, -p.z, 58); return true; }
  SG.Isles = { LIST, load, ready, mesh, places, state, update, tap, pick, drop, get list() { return now ? now.P : []; } };
})();

;
/* ==== js/war-room.js ==== */
/* ==========================================================================
   三国志 · 霸王的大陆 —— js/war-room.js  沙盘与军帐
   天下拉到最远：四边的云慢慢散开，原来这片天下是一座沙盘，摆在烛光下的漆案上，
   几位英雄围着案子俯身看图，各怀心思。再拉近，云又合上，还是原来的山河。
   画里与三维用的是同一套东西：案子是真的立体，人物与器物是立在原处的画，
   对面的画正面，两旁的画侧面，近处的画背面；都朝着案子，不跟着镜头转。
   镜头左右各能走三十度，也能压低到几乎与案面平齐；从背后拉远过来时，各人换上那一面的画，随镜头转回正面。
     SG.WarRoom.load(region)        取图（地图好了以后，闲下来再取）
     SG.WarRoom.build(L, region)    → { group, need(asp), update(dt, rig, m, k) }
   图：art/war/war-c.js（中原八人）、war-w.js（天下八人）、war-room.js（案、毯、器物）
   ========================================================================== */
(function () {
  const SG = window.SG, M = SG.M, { U, BLEND, shader, store, file, picture, SP } = SG.Land;
  const mix = (a, b, t) => a + (b - a) * t, clamp = M.clamp, smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  const tex = {}, dot = () => { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); t.needsUpdate = true; return t; };
  // 谁坐在哪一边：[边, 沿边的位置 -0.5 … 0.5, 图里第几人, 大小]
  const SEAT = {
    china: { art: 'c', who: [['n', -0.29, 1, 1.06], ['n', 0.01, 0, 1.0], ['n', 0.32, 7, 1.26], ['w', -0.27, 3, 1.06], ['w', 0.20, 2, 1.0], ['e', -0.27, 5, 1.0], ['e', 0.16, 4, 1.02], ['s', -0.25, 6, 1.06]] },
    world: { art: 'w', who: [['n', -0.33, 3, 1.06], ['n', -0.01, 7, 1.04], ['n', 0.31, 0, 1.02], ['w', -0.27, 1, 1.12], ['w', 0.20, 2, 1.04], ['e', -0.27, 6, 1.0], ['e', 0.16, 4, 1.12], ['s', -0.25, 5, 1.12]] },
  };
  // 案上案边的器物：[边, 位置, 哪一件, 大小, 往里外挪]。哪一件 = 图里第几格（一行六格）：
  //   0 鹤烛台 1 莲灯 2 群烛 3 博山炉 4 竹简 5 笔墨 6 虎符玉玺 7 军阵盘 8 蓝骑 9 绿骑 10 楼船 11 步卒 12 云梯 13 投石车
  //   14 盔 15 剑 16 酒 17 地图 18 令箭 19 图筒 20 棋 21 匕首书信 22 兵器架 23 甲 24 鼓 25 灯树 26 赤旗 27 青旗 28 编钟 29 屏风
  // 烛火只有案上这几盏，帐里别处都暗
  const THINGS = [['n', -0.145, 0, 1.8, 0], ['n', 0.165, 0, 1.8, 0], ['w', -0.035, 1, 1.35, 0], ['e', -0.035, 1, 1.35, 0], ['s', 0.405, 2, 1.35, 0],
    ['n', -0.385, 21, 1.35, -0.30], ['n', 0.40, 15, 1.75, -0.30], ['n', -0.055, 16, 1.35, -0.35], ['n', 0.495, 6, 1.45, 0], ['n', -0.495, 19, 1.7, 0.05], ['w', 0.44, 14, 1.75, 0], ['e', 0.43, 3, 1.45, 0],
    ['s', -0.455, 16, 1.5, 0], ['s', -0.055, 4, 1.7, 0.05], ['s', 0.065, 5, 1.55, 0], ['s', 0.185, 18, 1.75, 0], ['s', 0.300, 7, 1.75, 0],
    ['e', 0.30, 10, 1.15, -1.1], ['e', -0.38, 8, 0.95, -1.0], ['w', -0.38, 9, 0.95, -1.0], ['s', 0.20, 11, 0.95, -1.1], ['s', -0.37, 12, 1.0, -1.0], ['w', 0.32, 13, 0.95, -1.0], ['s', 0.415, 17, 1.8, -1.35], ['n', -0.235, 20, 1.35, -1.35]];
  // 帐里四周立着的：[边, 位置, 哪一件, 大小（× F）, 离案多远（× F）]
  const STANDS = [['w', -0.66, 22, 2.0, 0.95], ['w', -0.34, 26, 2.7, 1.72], ['w', 0.08, 23, 1.9, 1.62], ['w', 0.42, 24, 1.7, 1.78], ['w', -0.05, 29, 2.0, 2.6], ['e', -0.66, 23, 2.0, 0.95], ['e', -0.34, 27, 2.7, 1.72], ['e', 0.08, 22, 1.95, 1.66], ['e', 0.42, 28, 1.8, 1.95], ['e', -0.05, 29, 2.0, 2.6],
    ['n', -0.16, 26, 2.6, 1.75], ['n', 0.17, 27, 2.6, 1.75], ['s', -0.40, 24, 1.7, 1.5], ['s', 0.0, 29, 2.2, 1.7], ['s', 0.40, 23, 2.0, 1.5]];
  const FLAME = [[[0.50, 0.07, 1], [0.28, 0.17, 0.8], [0.715, 0.20, 0.8]], [[0.515, 0.22, 1.5]], [[0.53, 0.11, 1.1], [0.24, 0.37, 0.8], [0.765, 0.45, 0.8], [0.42, 0.60, 0.7], [0.695, 0.70, 0.6]]];
  const BIG = [1.30, 1.80, 1.42];                                        // 正、侧、背三面各画多大：两旁空处大，就画得大

  let loading = null;
  /** 军帐的图：只在要用时取一次。 */
  function load(region) {
    const a = (SEAT[region] || SEAT.china).art;
    return (loading = (loading || Promise.resolve()).catch(() => 0).then(async () => {
      if (tex[a] && tex.rim) return;
      await Promise.all([file('war-' + a, 'art/war/'), file('war-room', 'art/war/')]);
      const wait = () => new Promise(r => setTimeout(r, 30));
      if (!tex.rim) { const rep = t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = false; return t; }; tex.rim = await repeat('war-rim'); await wait(); tex.floor = await repeat('war-floor'); await wait(); tex.prop = await picture('war-prop', { alpha: true }); await wait(); }
      if (!tex[a]) tex[a] = await picture('war-fig-' + a, { alpha: true });
      for (const k of ['war-rim', 'war-floor', 'war-prop', 'war-fig-' + a]) store[k] = null;
    }));
  }
  async function repeat(k) { const d = store[k], bm = await SG.Land.bitmap(k), t = new THREE.Texture(bm); t.flipY = false; t.premultiplyAlpha = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = Math.min(4, SG.Gfx.renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; SG.Gfx.renderer.initTexture(t); if (bm.close) bm.close(); return t; }

  // ---------------------------------------------------------------- 案：一圈漆木边框，往下是案身 --
  const RIM_VS = `attribute vec3 q; varying vec3 vq; varying vec3 vW; void main() { vq = q; vW = ( modelMatrix * vec4( position, 1.0 ) ).xyz; gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 ); }`;
  const RIM_FS = `
uniform sampler2D tR; uniform vec4 box; uniform float rw; varying vec3 vq; varying vec3 vW;
void main() {
  vec3 k = texture2D( tR, vq.xy ).rgb * vec3( 1.10, 0.98, 0.92 ); vec2 a = abs( vW.xz - box.xy ) - box.zw;
  if ( vq.z < 1.5 && a.x > 0.0 && a.y > 0.0 ) {                         // 四角包铜
    float m = max( a.x, a.y ) / rw, n = min( a.x, a.y ) / rw, w = fwidth( m ) + 0.004; vec4 z = texture2D( lZ, vW.xz * 0.021 );
    vec3 b = mix( vec3( 0.30, 0.19, 0.08 ), vec3( 0.62, 0.43, 0.17 ), z.r * 0.8 + 0.25 * m ); float r = length( a / rw - 0.5 );
    float l = min( min( abs( m - 0.93 ), abs( n - 0.07 ) ), min( abs( r - 0.30 ), abs( r - 0.24 ) ) ); b *= mix( 0.45, 1.0, smoothstep( 0.010, 0.010 + w, l ) ); b += vec3( 0.42, 0.28, 0.10 ) * smoothstep( 0.012 + w, 0.0, abs( l - 0.022 ) ) * 0.7;
    b *= 0.92 + 0.45 * smoothstep( 0.20, 0.0, r ) ; k = mix( k, b, smoothstep( 0.0, 0.02, n ) );
  }
  gl_FragColor = vec4( k * vq.z / max( 1.0, floor( vq.z ) ), 1.0 );
}`;
  function frameMesh(B, rw, H, deep) {
    // 剖面：[往外多远, 高, 图里的位置, 明暗]
    const P = [[0, -1.2, 0.00, 0.30], [0, H * 0.80, 0.00, 0.55], [0.02, H * 0.94, 0.03, 0.85], [0.10, H, 0.115, 1.0], [0.79, H, 0.795, 1.0], [0.84, H * 0.97, 0.83, 1.05], [0.97, H * 0.88, 0.94, 0.95], [1.0, H * 0.70, 0.99, 0.75], [1.0, H * 0.70, 0.12, 0.62], [1.0, -H * 1.9, 0.78, 0.50], [0.975, -H * 2.1, 0.80, 0.30], [0.975, -H * 5, 0.95, 0.10], [0.975, -deep, 0.95, 0.02]];
    const pos = [], q = [], I = [], per = rw * 3.0; let o = 0;
    for (let s = 0; s < 4; s++) for (let i = 0; i < P.length; i++) {
      const p = P[i], d = p[0] * rw + 0.8, x0 = B.x0 - d, x1 = B.x1 + d, z0 = B.z0 - d, z1 = B.z1 + d, A = [[x1, z0, x0, z0], [x0, z1, x1, z1], [x0, z0, x0, z1], [x1, z1, x1, z0]][s], l = Math.hypot(A[2] - A[0], A[3] - A[1]);
      pos.push(A[0], p[1], A[1], A[2], p[1], A[3]); q.push(-l / 2 / per, p[2], p[3], l / 2 / per, p[2], p[3]);
      if (i) I.push(o - 2, o, o - 1, o - 1, o, o + 1); o += 2;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('q', new THREE.Float32BufferAttribute(q, 3)); g.setIndex(I);
    const m = new THREE.Mesh(g, shader(RIM_VS, RIM_FS, { side: THREE.DoubleSide }, { tR: { value: tex.rim }, rw: { value: rw }, box: { value: new THREE.Vector4((B.x0 + B.x1) / 2, (B.z0 + B.z1) / 2, (B.x1 - B.x0) / 2, (B.z1 - B.z0) / 2) } })); m.renderOrder = -12; m.name = 'WarTable'; return m;
  }

  // ---------------------------------------------------------------- 人与器物：立着的画，一次画完 --
  // kind：0 人，1 器物，2 地上的影，3 光晕，4 火苗，5 香烟
  const CAST_VS = `
attribute vec4 at, size, uvr, fx; varying vec2 vUv, vq; varying vec4 vf; varying float vk;
attribute float an; uniform float pmT;
void main() {
  vk = at.w; vq = position.xy; vf = fx; vec2 q = vec2( position.x - 0.5, position.y ); vUv = vec2( mix( uvr.x, uvr.z, fx.w > 0.5 ? 1.0 - position.x : position.x ), mix( uvr.w, uvr.y, position.y ) );
  // 人与器物都定在原处，朝着案子（an：这张画立着的方向）；镜头绕过去时画不跟着转，只跟着俯仰；光与火苗朝着镜头
  float up = viewMatrix[1][1], wd = pow( max( 0.5, cos( atan( viewMatrix[2][0], viewMatrix[0][0] ) - an ) ), - 0.5 );
  vec3 cr = normalize( vec3( viewMatrix[0][0], 0.0, viewMatrix[2][0] ) ), fw = vec3( cr.z, 0.0, - cr.x ), r = vec3( cos( an ), 0.0, sin( an ) ) * wd, u = vec3( 0.0, up, 0.0 ) + fw * sqrt( max( 0.0, 1.0 - up * up ) ), w = at.xyz;
  if ( vk < 0.5 ) { float t = pmT + fx.z * 7.0; q.x += q.y * q.y * ( 0.010 * sin( t * 0.43 ) + 0.004 * sin( t * 1.1 + 1.0 ) ); q.y *= 1.0 + 0.0055 * sin( t * 1.5 ) + 0.010 * sin( t * 0.31 + 2.0 ); }
  if ( vk > 2.5 && vk < 3.5 ) q.y -= 0.5;
  if ( vk > 3.5 && vk < 4.5 ) { float t = pmT * 6.0 + fx.z * 40.0; q.x += q.y * q.y * 0.35 * sin( t * 0.9 ) * sin( t * 0.37 ); q.y *= 1.0 + 0.16 * sin( t ) * sin( t * 0.61 + 1.0 ); }
  if ( vk > 1.5 && vk < 2.5 ) w += cr * q.x * size.x + fw * ( position.y - 0.5 ) * size.y; else w += ( vk > 2.5 ? cr : r ) * q.x * size.x + r * size.z + u * ( q.y * size.y + size.w );
  gl_Position = projectionMatrix * viewMatrix * vec4( w, 1.0 );
}`;
  const CAST_FS = `
uniform sampler2D tF, tP; varying vec2 vUv, vq; varying vec4 vf; varying float vk;
float fl( float s ) { float t = pmT * 1.7 + s * 31.0; return 0.94 + 0.05 * sin( t * 3.1 ) * sin( t * 1.3 ) + 0.05 * texture2D( lZ, vec2( t * 0.031, s ) ).r; }
void main() {
  float a = vf.x; vec4 c = vec4( 0.0 );
  if ( vk < 0.5 ) { c = texture2D( tF, vUv ); float fw = step( 0.5, vf.w ); vec2 o = vk < 0.1 ? vec2( 0.5, 0.20 ) : vk < 0.25 ? vec2( fw > 0.5 ? 0.02 : 0.98, 0.34 ) : vec2( 0.5, 1.05 ), e = ( vq - o ) * vec2( 0.80, 1.0 );
    float g = exp( - dot( e, e ) * ( vk < 0.1 ? 1.05 : vk < 0.25 ? 1.55 : 4.2 ) ), li = mix( 0.13, 1.22, g ) * ( vk > 0.25 ? 0.62 : 1.0 ) * fl( vf.z ); c.rgb *= mix( 0.07, li, vf.y ) * mix( vec3( 0.72, 0.78, 1.0 ), vec3( 1.14, 0.97, 0.80 ), vf.y * smoothstep( 0.0, 0.6, g ) ); float b = fract( vf.w ) * 2.0; if ( b > 0.01 ) { float e = smoothstep( 0.0, b, vq.y ); c.rgb *= mix( 0.12, 1.0, e ); c *= smoothstep( 0.0, b * 0.55, vq.y ); } }
  else if ( vk < 1.5 ) { c = texture2D( tP, vUv ); c.rgb *= vf.y < 0.35 ? vf.y * mix( vec3( 1.0, 0.62, 0.42 ), vec3( 0.72, 0.62, 0.70 ), vq.y ) : vec3( mix( 0.15, fl( vf.z ), vf.y ) ); }
  else if ( vk < 2.5 ) { vec2 q = vq * 2.0 - 1.0; c = vec4( 0.0, 0.0, 0.0, 0.62 * pow( max( 0.0, 1.0 - dot( q, q ) ), 1.4 ) ); }
  else if ( vk < 3.5 ) { vec2 q = vq * 2.0 - 1.0; float d = length( q ), g = exp( - d * d * 5.0 ) * 0.30 + exp( - d * d * 60.0 ) * 0.42; c = vec4( vec3( 1.0, 0.56, 0.20 ) * g * smoothstep( 1.0, 0.75, d ) * fl( vf.z ) * vf.y, 0.0 ); }
  else if ( vk < 4.5 ) { vec2 q = vec2( vq.x * 2.0 - 1.0, vq.y ); float w = 0.62 * sqrt( max( 0.0, q.y ) ) * ( 1.0 - q.y ) * 1.7, d = 1.0 - smoothstep( w * 0.35, w + 0.02, abs( q.x ) ); c = vec4( mix( vec3( 1.0, 0.93, 0.66 ), vec3( 1.0, 0.52, 0.12 ), smoothstep( 0.15, 0.9, q.y ) ) * d, d * 0.35 ) * ( 0.75 * vf.y ); }
  else { float y = vq.y, x = vq.x * 2.0 - 1.0, t = pmT * 0.12 + vf.z; x += ( texture2D( lZ, vec2( y * 0.21 - t, vf.z ) ).r - 0.5 ) * 2.2 * y + 0.25 * sin( y * 7.0 - pmT * 0.6 ) * y; float w = mix( 0.05, 0.42, y ), d = exp( - x * x / ( w * w ) ) * smoothstep( 0.0, 0.05, y ) * pow( 1.0 - y, 1.3 ) * ( 0.55 + 0.6 * texture2D( lZ, vec2( x * 0.08, y * 0.35 - t * 1.6 ) ).g ); c = vec4( vec3( 0.80, 0.72, 0.62 ), 1.0 ) * d * 0.34; }
  c *= a; if ( c.a < 0.003 && c.r < 0.003 ) discard; gl_FragColor = c;
}`;
  const N = 256;
  function castMesh(T) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]); g.instanceCount = 0;
    for (const k of ['at', 'size', 'uvr', 'fx']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    { const a = new THREE.InstancedBufferAttribute(new Float32Array(N), 1); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('an', a); }
    const m = new THREE.Mesh(g, shader(CAST_VS, CAST_FS, Object.assign({}, BLEND, { depthTest: false }), { tF: { value: T.fig }, tP: { value: T.prop } })); m.frustumCulled = false; m.renderOrder = 9; m.name = 'WarCast'; return m;
  }

  // ---------------------------------------------------------------- 整座军帐 --
  function build(L, region) {
    const S = SEAT[region] || SEAT.china, x0 = L.x0, x1 = L.x0 + L.nx * L.r, zt = -L.z1, zb = -L.z1 + L.nz * L.r, W = x1 - x0, D = zb - zt, h = D * SP, B = { x0, x1, z0: zt, z1: zb };
    const F = 0.42 * Math.min(h, W / 1.45), rw = 0.235 * F, H = F * 0.055, pr = rw * 1.06, deep = F * 0.62;
    const group = new THREE.Group(); group.name = 'WarRoom'; group.visible = false; let cast = null, table = null, built = false, ready = false, k = 0, on = 0; const seats = [], fixed = [];
    // 一边上的一点：沿边 t，往外 o
    const side = { n: [0, 1], s: [0, -1], w: [1, 0], e: [-1, 0] }, spot = (e, t, o) => e === 'n' ? [(x0 + x1) / 2 + t * W, zt - o] : e === 's' ? [(x0 + x1) / 2 + t * W, zb + o] : e === 'w' ? [x0 - o, (zt + zb) / 2 + t * D] : [x1 + o, (zt + zb) / 2 + t * D];
    for (const [e, t, i, s] of S.who) seats.push({ e, t, i, s, ph: (i * 0.37 + 0.13) % 1 });
    const light = [], cand = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 1, 0));
    THINGS.concat(STANDS).forEach(([e, t, c, s, o], n) => {
      const floor = n >= THINGS.length, [x, z] = spot(e, t, floor ? rw + F * o : rw * (0.50 + o)), on = o > -0.55, y = floor ? 0 : on ? H : 0.4, w = floor ? F * s : pr * s, ph = (n * 0.317) % 1, f = floor ? side[e] : null;
      fixed.push({ kind: 2, x, y: y + 0.1, z: z + w * 0.02, w: w * 1.15, h: w * 0.55, ph, f }); fixed.push({ kind: 1, x, y, z, w, h: w, c, ph, f, far: floor });
      if (FLAME[c]) { for (const [u, v, q] of FLAME[c]) { fixed.push({ kind: 3, x, y, z, w: w * 1.7 * q, h: w * 1.7 * q, ox: (u - 0.5) * w, oy: (1 - v) * w, ph: ph + u }); fixed.push({ kind: 4, x, y, z, w: w * 0.085 * q, h: w * 0.21 * q, ox: (u - 0.5) * w, oy: (1 - v - 0.075 * q) * w, ph: ph + u }); } const r = FLAME[c][0]; fixed.push({ kind: 3, x, y, z, w: pr * 9, h: pr * 9, ox: 0, oy: (1 - r[1]) * w, ph, dim: 0.46 }); light.push([x, z, F * 0.80, ph]); }
      if (c === 3) fixed.push({ kind: 5, x, y, z, w: w * 1.1, h: w * 3.6, oy: w * 0.82, ph });
    });
    light.forEach((l, i) => { if (i < 8) cand[i].set(...l); });
    // 烛光：案上近处亮，四周沉进黑暗（乘在底下的画上）
    const veil = new THREE.Mesh(new THREE.PlaneGeometry(W * 9, D * 9), shader('varying vec3 vW; void main() { vW = ( modelMatrix * vec4( position, 1.0 ) ).xyz; gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 ); }', `
uniform vec4 cand[8]; uniform vec4 box; uniform float rf; varying vec3 vW;
void main() {
  vec2 g = vW.xz, a = max( abs( g - box.xy ) - box.zw, 0.0 ); float e = length( a ), L = 0.07 + 0.04 * pmSun.w, s = 0.0;
  for ( int i = 0; i < 8; i++ ) { vec4 c = cand[i]; vec2 d = ( g - c.xy ) / c.z; float t = pmT * 5.0 + c.w * 40.0, f = 1.0 + 0.07 * sin( t ) * sin( t * 0.43 + 1.0 ), q = f / ( 1.0 + dot( d, d ) * 3.2 ); s += q * q * step( 0.001, c.z - 1.0 ); }
  L += 0.62 * s; vec2 m = ( g - box.xy ) / box.zw; float mid = 0.84 - 0.20 * smoothstep( 0.2, 1.4, dot( m, m ) ); L = mix( max( L, mid ), L * 0.92, smoothstep( 0.0, rf * 0.16, e ) ); L *= mix( 1.0, 0.22, smoothstep( rf * 0.25, rf * 1.4, e ) );
  gl_FragColor = vec4( vec3( 1.0, 0.52, 0.18 ) * 0.055 * min( s, 1.4 ) * pmWar, mix( 1.0, clamp( L, 0.03, 1.04 ), pmWar ) );
}`, { transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }, { cand: { value: cand }, rf: { value: F }, box: { value: new THREE.Vector4((x0 + x1) / 2, (zt + zb) / 2, W / 2, D / 2) } }));
    veil.rotation.x = -Math.PI / 2; veil.position.set((x0 + x1) / 2, 0, (zt + zb) / 2); veil.renderOrder = 5.2; veil.frustumCulled = false; veil.name = 'WarLight'; group.add(veil);
    function furnish() {
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(W * 9, D * 9), shader('varying vec3 vW; void main() { vW = ( modelMatrix * vec4( position, 1.0 ) ).xyz; gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 ); }', `uniform sampler2D tL; uniform vec4 q; varying vec3 vW; void main() { vec2 p = ( vW.xz - q.xy ) * q.z; gl_FragColor = vec4( texture2D( tL, p + 0.5 ).rgb * vec3( 2.2, 1.7, 1.5 ) * mix( 0.14, 1.0, pmWar * pmWar ), 1.0 ); }`, { side: THREE.DoubleSide }, { tL: { value: tex.floor }, q: { value: new THREE.Vector4((x0 + x1) / 2, (zt + zb) / 2, 1 / (F * 1.55), 0) } }));
      fl.rotation.x = -Math.PI / 2; fl.position.set((x0 + x1) / 2, -deep, (zt + zb) / 2); fl.renderOrder = -14; fl.frustumCulled = false; fl.name = 'WarFloor'; group.add(fl);
      // 镜头压得很低时，地面尽头以外也是黑的
      const bk = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shader('void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }', 'void main() { gl_FragColor = vec4( 0.010, 0.006, 0.007, 1.0 ); }', { depthTest: false, depthWrite: false })); bk.renderOrder = -14.5; bk.frustumCulled = false; bk.name = 'WarDark'; group.add(bk);
      const fr = frameMesh(B, rw, H, deep); fr.frustumCulled = false; group.add(fr); table = fr; cast = castMesh({ fig: tex[S.art], prop: tex.prop }); group.add(cast);
    }
    // 镜头绕着案子走：每走过四分之一圈，人就换一张画（正、侧、背），总朝着案子。换画各有先后，新画先盖上，旧画再褪去
    const RING = ['n', 'e', 's', 'w'], quad = (o, deg, dt) => {
      const n = Math.round(deg / 90) & 3; if (o.q === undefined || k < 0.05) { o.q = n; o.fd = 1; }
      const off = Math.abs(((deg - o.q * 90) % 360 + 540) % 360 - 180); if (off > 47 + o.ph % 1 * 7) { o.old = o.q; o.q = n; o.fd = 0; } else if (o.fd < 1) o.fd = Math.min(1, o.fd + dt / 0.32);
      return o.fd < 1 ? [[o.old, 1 - smooth(0.45, 1, o.fd)], [o.q, smooth(0, 0.55, o.fd)]] : [[o.q, 1]];
    }, lean = (q, deg) => (q * 90 + (((deg - q * 90) % 360 + 540) % 360 - 180) * 0.30) * M.deg2rad;
    function stage(dt, rig, m) {
      const A = cast.geometry.attributes, deg = ((rig.yaw * m) % 360 + 360) % 360, yaw = deg * M.deg2rad, list = [], c = Math.sin(yaw), d = -Math.cos(yaw), dim = Math.min(1, k * 1.1), low = 0.16 * smooth(-8, -30, (rig.tilt || 0) * m);      // 镜头越低，近处的人越往下让，不挡图
      for (const s of seats) for (const [q, vis] of quad(s, deg, dt)) {
        const far = (RING.indexOf(s.e) - q + 4) & 3, v = far === 0 ? 0 : far === 2 ? 2 : 1, flip = far === 1;      // 这一边眼下在对面、右手、近处还是左手
        const a = vis * smooth(0.40 + s.ph * 0.14, 0.58 + s.ph * 0.14, k), lit = smooth(0.50 + s.ph * 0.16, 0.98, k); if (a <= 0) continue;
        const sz = F * s.s * BIG[v], sh = spot(s.e, s.t, rw + sz * 0.25); list.push({ d: 1e6, an: 0, at: [sh[0], -deep * 0.35, sh[1], 2], size: [sz * 1.5, sz * 1.25, 0, 0], uvr: [0, 0, 1, 1], fx: [a, 1, s.ph, 0] });
        const o = v === 0 ? rw * 0.78 : v === 1 ? rw * 0.34 + sz * 0.31 : rw * 1.05, [x, z] = spot(s.e, s.t, o), cell = s.i * 3 + v, cx = cell % 6, cy = Math.floor(cell / 6), e = 0.0012;
        list.push({ d: x * c + z * d - (v === 2 ? F * 2 : 0), an: lean(q, deg), at: [x, v === 0 ? H : 0, z, v * 0.15], size: [sz * 0.8, sz, 0, v === 0 ? -sz * 0.055 : v === 1 ? -sz * 0.12 : -sz * (0.60 + low)], uvr: [cx / 6 + e, cy / 4 + e, (cx + 1) / 6 - e, (cy + 1) / 4 - e], fx: [a, lit, s.ph, (flip ? 1 : 0) + (v === 0 ? 0.012 : v === 1 ? 0.13 : 0.10)] });
      }
      const up = smooth(0.15, 0.6, k);
      for (const p of fixed) {
        // 立在近处这一边的大件挡着案子，隐去
        const v = p.f ? 1 - smooth(-0.10, 0.45, p.f[0] * c + p.f[1] * d) : 1, qs = quad(p, deg, dt); if (v < 0.01) continue; const cc = p.c | 0, cx = cc % 6, cy = Math.floor(cc / 6);
        for (const [q, vis] of qs) list.push({ d: p.x * c + p.z * d + (p.far ? F * 3 : 0) - (p.kind > 2 ? 0.02 : p.kind === 2 ? -0.02 : 0), an: lean(q, deg), at: [p.x, p.y, p.z, p.kind], size: [p.w, p.h, p.ox || 0, p.oy || 0], uvr: [cx / 6, cy / 5, (cx + 1) / 6, (cy + 1) / 5], fx: [v * vis * (p.kind === 3 ? (p.dim || 1) : 1) * up, p.kind > 2 ? smooth(0.3, 1, k) : p.far ? dim * 0.30 : dim, p.ph % 1, 0] });
      }
      list.sort((a, b) => b.d - a.d); const n = Math.min(N, list.length);
      for (let i = 0; i < n; i++) { const l = list[i]; A.at.array.set(l.at, i * 4); A.size.array.set(l.size, i * 4); A.uvr.array.set(l.uvr, i * 4); A.fx.array.set(l.fx, i * 4); A.an.array[i] = l.an; }
      cast.geometry.instanceCount = n; for (const q of ['at', 'size', 'uvr', 'fx', 'an']) A[q].needsUpdate = true;
    }
    return {
      group, F, rw, warm: [], get ready() { return ready; }, get k() { return k; },
      /** 要把整座军帐收进画面，镜头横竖各要看多宽（地图单位，画里的高） */
      need: (deg = 0) => { const c = Math.abs(Math.cos(deg * M.deg2rad)), n = Math.abs(Math.sin(deg * M.deg2rad)); return [W * c + D * n + 2 * (rw + F * 0.85), (D * c + W * n) * SP + F * 2.22 + rw * 2 * SP]; }, lift: F * 0.61, box: B,
      /** v：拉远的程度 0 … 1；图没取到时留在云里 */
      update(dt, rig, m, v) {
        if (!built && tex.rim && tex[S.art] && tex.prop) { built = true; furnish(); const go = () => { ready = true; }, R = SG.Gfx.renderer; try { Promise.all([group].concat(this.warm).map(o => R.compileAsync(o, SG.Gfx.camera))).then(go, go); } catch (e) { go(); } }      // 着色器在后台编好了，才许露面
        on = ready ? Math.min(1, on + dt / 1.2) : 0; k = v * smooth(0, 1, on); group.visible = k > 0 && ready; U.pmWar.value = k; if (group.visible) { table.scale.y = Math.max(0.001, smooth(0.10, 0.60, k)); stage(dt, rig, m); } return k;
      },
      dispose() { U.pmWar.value = 0; group.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); },
    };
  }
  SG.WarRoom = { load, build, SEAT, THINGS, STANDS };
})();

;
/* ==== js/paint-map.js ==== */
'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 画中的天下
     大地（js/land.js）上的城池、码头、旗、行旅、云鸟，以及平视的画与立体的山河之间的切换。
     两种视图是同一个场景：画是从固定的角度（俯角 52°、正北朝上、平行投影）看的；镜头退到极远、视角收到极窄就是画，
     走近、放开视角就是立体，中间没有任何跳变。

     SG.PaintMap.prepare(region, month) → Promise   下载、解码
     SG.PaintMap.attach(map) detach()   接到 MapView 上（map-view.js 调）
     SG.PaintMap.update(dt, game)       每帧，在 rig.update 之前；draw(dt)：之后（镜头已就位）
     SG.PaintMap.active                 地图显示着、画已就绪
     SG.PaintMap.m                      0 = 画，1 = 立体；go(to3d, instant)、toggle()、onMode(fn)
     SG.PaintMap.select(id) hover(id)   城的光晕    owners(state) 旗与归属    pics(ids) 城的小像
     SG.PaintMap.pose(rig)              → { pitch, yaw, inv }：镜头（camera.js）
   图：art/land/things.js（树、行旅）、towns0/1.js（各地城池，平日 / 雪）、ports0/1.js（码头）
   ========================================================================== */
(function () {
  const SG = window.SG, M = SG.M, { U, PARS, BLEND, shader, store, file, bytes, picture, SP, CP, CT } = SG.Land;
  // town = 城画得多大，min / max3 = 最近、立体时最远，many = 行旅云鸟的多少
  const REG = { china: { many: 1.7, town: 1.42, min: 33 }, world: { many: 8, town: 1.42, min: 36, big: true } };
  let SHEET = null;
  // 画面的范围取自控制图（四边留一条隐在雾里）
  function frame(R, L) { const e = 5; return Object.assign(R, { x0: L.x0 + e, x1: L.x1 - e, z0: L.z0 + e, z1: L.z1 - e, w: L.x1 - L.x0 - 2 * e, h: (L.z1 - L.z0 - 2 * e) * SP, cx: (L.x0 + L.x1) / 2, zc: (L.z0 + L.z1) / 2 }); }
  const LIFE = {"foot0":[6,6,204,220],"foot1":[218,6,204,220],"junk":[430,6,236,202],"cloud5":[674,6,420,191],"cloud2":[1102,6,420,187],"cloud1":[1530,6,420,182],"horse0":[6,234,236,168],"horse1":[250,234,236,168],"rider0":[494,234,190,155],"rider1":[692,234,190,155],"cloud4":[890,234,420,147],"boat":[1318,234,190,145],"cloud3":[1516,234,420,141],"flock0":[6,410,236,134],"flock1":[250,410,236,134],"ship":[494,410,190,127],"fisher":[692,410,190,114],"cloud0":[890,410,420,110],"van0":[1318,410,236,109],"van1":[1562,410,236,109],"cart0":[1806,410,190,104],"net":[6,552,190,97],"raft":[204,552,190,92],"plow0":[402,552,190,79],"plow1":[600,552,190,79]};
  const _eye = new THREE.Vector3(), _tp = new THREE.Vector3(), _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sp = new THREE.Sphere();
  const mix = (a, b, t) => a + (b - a) * t, clamp = M.clamp;
  const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  const ease = v => (v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, rr = (a, b) => a + rnd() * (b - a);

  const seasonOf = m => Math.floor(((m || 1) - 1) / 3) & 3;


  // ---------------------------------------------------------------- 城 --
  const CELL = 3.0, CX = 1.5, CY = 1.15;   // 一格画 = 3 × 3 个城的单位，城心在 (1.5, 1.15)（从左下）
  const townU = { tC: { value: null }, tC2: { value: null }, tD: { value: null }, hot: { value: new THREE.Vector4(-1, 0, -1, 0) } };
  // 码头与海港：8 个朝向 × 6 种样式，另一张图；画法与城相同（模型见 js/ports.js）
  const portU = { tC: { value: null }, tC2: { value: null }, tD: { value: null }, hot: townU.hot };
  const TOWNS = { U: townU, nx: 10, ny: 8, cx: CX, cy: CY, px: 160 }, DOCKS = SG.Ports ? { U: portU, nx: SG.Ports.COLS, ny: SG.Ports.ROWS, cx: SG.Ports.CX, cy: SG.Ports.CY, px: 144 } : null;
  // 这座城用哪张画：先找同样档次的，没有就用本地样式里最近的一档（模型跟着画走，二维三维才对得上；不借别处的城）
  function lookOf(cu, cap, city, size) {
    const CA = SG.CultureArt, L = store.towns || [], t0 = CA.tierOf(size, cap, city), v0 = t0 === 2 ? 0 : CA.variantOf(city);
    for (const [t, v] of t0 === 2 ? [[2, 0]] : [[t0, v0], [t0, 1 - v0], [1 - t0, v0], [1 - t0, 1 - v0], [2, 0]]) {
      const key = CA.modelKey(cu, city, cap || t === 2) + '|' + t + '|' + v, i = L.indexOf(key);
      if (i >= 0) return { cell: i, cap: t === 2, opts: { size: t ? 1.3 : 1, variant: v } };
    }
    return { cell: Math.max(0, L.indexOf('han|0|0')), cap, opts: { size, variant: v0 } };
  }
  // 画着的城：每座一张朝着画家的画
  function townSprites(list, S) {
    S = S || TOWNS;
    const P = [], T = [], I = [], X = [], O = [], C = [];
    list.forEach((c, i) => {
      const s = c.size, cx = c.cell % S.nx, cy = Math.floor(c.cell / S.nx);
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const u = (a * CELL - S.cx) * s, v = (b * CELL - S.cy) * s;
        P.push(c.x + u, c.y + v * CP, c.z - v * SP); T.push((cx + a) / S.nx, (cy + 1 - b) / S.ny); X.push(c.id); O.push(0); C.push(u, v);
      }
      I.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setAttribute('cid', new THREE.Float32BufferAttribute(X, 1)); g.setIndex(I);
    g.setAttribute('own', new THREE.Float32BufferAttribute(O, 1)); g.setAttribute('cuv', new THREE.Float32BufferAttribute(C, 2));
    const mat = shader(`attribute float cid, own; attribute vec2 cuv; uniform vec4 hot; varying vec2 vUv; varying vec3 vW; varying float vId, vOwn;
void main() {
  vUv = uv; vId = cid; vOwn = own; vW = position; float up = abs( cid - hot.z ) < 0.5 ? hot.w : 0.0;   // 指着的城：微微浮起、略大一点
  vec3 p = position + ( cuv.x * vec3( 1.0, 0.0, 0.0 ) + ( cuv.y + 1.6 ) * vec3( 0.0, ${CP.toFixed(5)}, ${(-SP).toFixed(5)} ) ) * 0.055 * up;
  gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
}`, `
uniform sampler2D tC, tC2; uniform vec4 hot; uniform float fade; varying vec2 vUv; varying vec3 vW; varying float vId, vOwn;
vec4 get( float b ) { vec4 c = texture2D( tC, vUv, b ); if ( pmWin > 0.0 ) c = mix( c, texture2D( tC2, vUv, b ), pmWn( pmG( vW ) ) ); return c; }
void main() {
  vec4 c = get( -0.3 ); vec2 g = pmG( vW );
  float me = abs( vId - hot.x ) < 0.5 ? hot.y : abs( vId - hot.z ) < 0.5 ? hot.w : 0.0;
  float hv = abs( vId - hot.z ) < 0.5 ? hot.w : 0.0;
  c.rgb = pmLamp( pmDrift( c.rgb, g ), vUv, pmTint ) * ( 1.0 + 0.10 * me + 0.10 * hv );
  if ( pmNit > 0.01 ) { float h = smoothstep( 0.05, 0.9, get( 4.6 ).a ) * ( 1.0 - c.a ) * pmNit; c = vec4( c.rgb + vec3( 0.80, 0.46, 0.18 ) * h * 0.34, c.a + h * 0.12 ); }
  if ( me < 0.01 || abs( vId - hot.x ) > 0.5 ) c.rgb = pmDim( c.rgb, g );
  if ( vOwn > 0.0 ) {
    // 自己的城：沿轮廓一道金边，外面一层缓缓呼吸的金光
    float o = 1.0 - c.a, w = get( 2.4 ).a, rim = smoothstep( 0.10, 0.42, w ) * o, halo = smoothstep( 0.03, 0.8, get( 3.4 ).a * 0.55 + get( 4.6 ).a * 0.75 ) * o, br = 0.88 + 0.12 * sin( pmT * 1.1 + vId );
    c = vec4( c.rgb + ( vec3( 0.96, 0.78, 0.40 ) * rim * 0.62 + vec3( 0.98, 0.68, 0.28 ) * halo * 0.34 ) * br, c.a + rim * 0.42 + halo * 0.10 );
  }
  if ( hv > 0.0 ) {
    // 指着的城：沿轮廓一道亮边，外面一圈象牙色的光
    float o = 1.0 - c.a, rim = smoothstep( 0.06, 0.30, get( 2.6 ).a ) * o, gl = smoothstep( 0.02, 0.75, get( 3.6 ).a * 0.55 + get( 4.8 ).a * 0.8 ) * o;
    c = vec4( c.rgb + ( vec3( 1.0, 0.95, 0.78 ) * rim * 0.95 + vec3( 1.0, 0.86, 0.52 ) * gl * 0.75 ) * hv, c.a + ( rim * 0.6 + gl * 0.25 ) * hv );
  } else if ( me > 0.0 ) {
    // 沿着城墙的一圈柔光
    float w = get( 3.2 ).a * 0.6 + get( 4.4 ).a * 0.7, q = smoothstep( 0.06, 0.75, w ) * ( 1.0 - c.a ) * me * ( 0.86 + 0.14 * sin( pmT * 2.2 ) );
    c = vec4( c.rgb + vec3( 0.98, 0.84, 0.46 ) * q * 0.8, c.a + q * 0.42 );
  }
  gl_FragColor = c * fade;
}`, Object.assign({ depthTest: false }, BLEND),
      Object.assign({ fade: { value: 1 } }, S.U));
    const m = new THREE.Mesh(g, mat); m.name = S === TOWNS ? 'PmTowns' : 'PmPorts'; m.frustumCulled = false; m.renderOrder = S === TOWNS ? 3 : 2.6;
    return m;
  }
  // 三维里自己的城背后的金光：同一张城画的外缘，朝着镜头
  function haloMesh(sprites) {
    const s = sprites.geometry, g = new THREE.BufferGeometry(), n = s.attributes.cid.count, C = s.attributes.cuv, P = s.attributes.position.array.slice();
    for (let i = 0; i < n; i++) { const u = C.array[i * 2], v = C.array[i * 2 + 1]; P[i * 3] -= u; P[i * 3 + 1] -= v * CP; P[i * 3 + 2] += v * SP; }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); for (const k of ['uv', 'cid', 'own', 'cuv']) g.setAttribute(k, s.attributes[k]); g.setIndex(s.index);
    const m = new THREE.Mesh(g, shader(`
attribute float cid, own; attribute vec2 cuv; uniform vec4 hot; varying vec2 vUv; varying float vId, vH, vO;
void main() {
  vUv = uv; vId = cid; vO = own; vH = abs( cid - hot.z ) < 0.5 ? hot.w : 0.0; vec3 R = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ), V = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] );
  if ( own < 0.5 && vH < 0.001 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
  // 光铺在城四周的地上：深浅按地面算，城挡得住它，地挡不住它
  vec3 B = vec3( viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2] ), p = position + ( cuv.x * R + cuv.y * V ) * ( 1.0 + 0.10 * vH );
  vec4 d = projectionMatrix * viewMatrix * vec4( p + B * ( ( 0.15 - ( p.y - position.y ) ) / max( B.y, 0.25 ) + 0.7 ), 1.0 );
  gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); gl_Position.z = d.z / d.w * gl_Position.w;
}`, `
uniform sampler2D tC; uniform float fade; varying vec2 vUv; varying float vId, vH, vO;
void main() {
  float a = texture2D( tC, vUv, 3.0 ).a * 0.5 + texture2D( tC, vUv, 4.6 ).a * 0.8, o = 1.0 - texture2D( tC, vUv, 1.6 ).a, br = 0.88 + 0.12 * sin( pmT * 1.1 + vId );
  vec3 c = vec3( 1.0, 0.72, 0.30 ) * smoothstep( 0.04, 0.9, a ) * o * 0.75 * br * step( 0.5, vO );
  c = mix( c, ( vec3( 1.0, 0.95, 0.78 ) * smoothstep( 0.06, 0.30, texture2D( tC, vUv, 2.6 ).a ) * 0.9 + vec3( 1.0, 0.86, 0.52 ) * smoothstep( 0.02, 0.75, a ) * 0.8 ) * o, vH );
  gl_FragColor = vec4( c * fade, max( c.r, 0.0 ) * 0.35 * fade * vH );
}`,
      Object.assign({}, BLEND), Object.assign({ fade: { value: 0 } }, townU)));
    m.name = 'PmHalo'; m.frustumCulled = false; m.renderOrder = 2; m.visible = false;
    return m;
  }
  // 去掉模型的裙边（画里城外就是大地）
  function trimmed(p) {
    const a = p.attributes.position.array, k = [];
    for (let t = 0; t < a.length; t += 9) if (Math.min(a[t + 1], a[t + 4], a[t + 7]) >= 0.07) k.push(t / 9);
    return k;
  }
  function townGeometry(m) {
    const parts = [m.ink, m.plain].filter(Boolean).map(p => (p.index ? p.toNonIndexed() : p)), keep = parts.map(trimmed), n = keep.reduce((s, k) => s + k.length, 0);
    const P = new Float32Array(n * 9), N = new Float32Array(n * 9), C = new Float32Array(n * 9);
    let o = 0;
    const A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3();
    parts.forEach((p, q) => {
      const pa = p.attributes.position, ca = p.attributes.color, nk = ca.normalized ? 1 / (ca.array instanceof Uint8Array ? 255 : 65535) : 1;
      for (const t of keep[q]) {
        A.fromBufferAttribute(pa, t * 3); B.fromBufferAttribute(pa, t * 3 + 1).sub(A); D.fromBufferAttribute(pa, t * 3 + 2).sub(A); B.cross(D).normalize();
        for (let v = 0; v < 3; v++) {
          const s = t * 3 + v;
          P[o] = pa.getX(s); P[o + 1] = pa.getY(s); P[o + 2] = pa.getZ(s); N[o] = B.x; N[o + 1] = B.y; N[o + 2] = B.z;
          for (let c = 0; c < 3; c++) C[o + c] = ca.array[s * ca.itemSize + c] * nk;
          o += 3;
        }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('tone', new THREE.BufferAttribute(C, 3));
    return g;
  }
  const TOWN_VS = `
attribute vec3 tone; attribute float cid; uniform vec2 cell; uniform vec4 hot; varying vec2 vUv; varying vec3 vW, vN, vTone; varying float vD, vId;
void main() {
  vec3 q = position; vec4 w = modelMatrix * instanceMatrix * vec4( q, 1.0 );
  vUv = vec2( ( cell.x + ( q.x + ${CX.toFixed(2)} ) / ${CELL.toFixed(2)} ) / 10.0, ( cell.y + 1.0 - ( q.y * ${CP.toFixed(6)} - q.z * ${SP.toFixed(6)} + ${CY.toFixed(2)} ) / ${CELL.toFixed(2)} ) / 8.0 );
  vD = ( q.y * ${SP.toFixed(6)} + q.z * ${CP.toFixed(6)} ) * 0.2 + 0.4;
  vW = w.xyz; vN = normalize( mat3( modelMatrix ) * mat3( instanceMatrix ) * normal ); vTone = tone; vId = cid;
  if ( abs( cid - hot.z ) < 0.5 ) { w.xyz += ( w.xyz - instanceMatrix[3].xyz ) * 0.055 * hot.w; w.y += 0.12 * hot.w; }
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
  // 码头：样式相同的共用一个模型，朝向与画格随实例走
  const PORT_VS = DOCKS && `
attribute vec3 tone; attribute float cid; attribute vec4 icell; varying vec2 vUv; varying vec3 vW, vN, vTone; varying float vD, vId;
vec3 tn( vec3 p ) { return vec3( p.x * icell.z + p.z * icell.w, p.y, p.z * icell.z - p.x * icell.w ); }
void main() {
  vec3 q = tn( position ); vec4 w = modelMatrix * instanceMatrix * vec4( q, 1.0 );
  vUv = vec2( ( icell.x + ( q.x + ${DOCKS.cx.toFixed(2)} ) / ${CELL.toFixed(2)} ) / ${DOCKS.nx.toFixed(1)}, ( icell.y + 1.0 - ( q.y * ${CP.toFixed(6)} - q.z * ${SP.toFixed(6)} + ${DOCKS.cy.toFixed(2)} ) / ${CELL.toFixed(2)} ) / ${DOCKS.ny.toFixed(1)} );
  vD = ( q.y * ${SP.toFixed(6)} + q.z * ${CP.toFixed(6)} ) * 0.2 + 0.4;
  vW = w.xyz; vN = normalize( tn( normal ) ); vTone = tone; vId = cid;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
  function portGeometry(m, most) {
    let P = m.pos, N = m.nor, C = m.col;
    if (most && P.length / 9 > most) {
      // 远处：只留大块的面
      const n = P.length / 9, ar = Array.from({ length: n }, (_, t) => { const o = t * 9, a = P[o + 3] - P[o], b = P[o + 4] - P[o + 1], c = P[o + 5] - P[o + 2], d = P[o + 6] - P[o], e = P[o + 7] - P[o + 1], f = P[o + 8] - P[o + 2]; return [Math.hypot(b * f - c * e, c * d - a * f, a * e - b * d), t]; }).sort((x, y) => y[0] - x[0]).slice(0, most).map(x => x[1]);
      const pick = A => { const o = new Float32Array(ar.length * 9); ar.forEach((t, i) => o.set(A.subarray(t * 9, t * 9 + 9), i * 9)); return o; }; P = pick(P); N = pick(N); C = pick(C);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('tone', new THREE.BufferAttribute(C, 3));
    return g;
  }
  const TOWN_FS = `
uniform sampler2D tC, tC2, tD; uniform vec4 hot; varying vec2 vUv; varying vec3 vW, vN, vTone; varying float vD, vId;
vec4 get( float b ) { vec4 c = texture2D( tC, vUv, b ); if ( pmWin > 0.0 ) c = mix( c, texture2D( tC2, vUv, b ), pmWn( pmG( vW ) ) ); return c; }
void main() {
  vec3 N = normalize( vN ); vec2 g = pmG( vW );
  vec4 c = get( -0.3 ); vec3 paint = c.rgb / max( c.a, 0.02 );
  // 画家看得见的面用画；看不见的（背面、被挡住的）用自己的颜色与明暗
  vec2 d2 = texture2D( tD, vUv ).rg; float d0 = d2.r + d2.g / 255.0, face = dot( N, vec3( 0.0, ${SP.toFixed(5)}, ${CP.toFixed(5)} ) );
  float see = smoothstep( 0.05, 0.28, face ) * smoothstep( -0.018, -0.006, vD - d0 ) * smoothstep( 0.35, 0.8, c.a );
  if ( pmK > 0.5 && c.a < 0.35 ) discard;
  float sun = max( 0.0, dot( N, normalize( vec3( -0.52, 0.72, 0.46 ) ) ) ), sn = pmWn( g ) * smoothstep( 0.35, 0.8, N.y );
  vec3 own = vTone * mix( vec3( 0.50, 0.54, 0.62 ), vec3( 1.02, 0.96, 0.84 ), 0.25 + 0.75 * sun );
  own *= 0.90 + 0.2 * step( 0.5, fract( vW.y * 9.0 + pmNs( vW.xz * 6.0 ) * 0.5 ) ) * ( 1.0 - smoothstep( 0.5, 0.8, N.y ) );
  own = mix( own, vec3( 0.84, 0.89, 0.97 ) * ( 0.74 + 0.3 * sun ), sn * 0.75 );
  vec3 o = pmFar( mix( own, paint * mix( 1.0, 0.86 + 0.2 * sun, 0.6 * ( 1.0 - pmK ) ), max( see, pmK ) ), vW );
  o = pmLamp( o, vUv, pmTint );
  float me = abs( vId - hot.x ) < 0.5 ? hot.y : abs( vId - hot.z ) < 0.5 ? hot.w : 0.0;
  o = pmDrift( o, g ) * ( 1.0 + 0.10 * me + ( abs( vId - hot.z ) < 0.5 ? 0.12 * hot.w : 0.0 ) ); if ( abs( vId - hot.x ) > 0.5 ) o = pmDim( o, g );
  gl_FragColor = vec4( o, 1.0 );
}`;
  // 每种城的模型各画一遍「画家看到的最前面」：三维时判断哪一面画得到
  function depthAtlas(models, S) {
    S = S || TOWNS;
    const R = SG.Gfx.renderer, C = S.px, rt = new THREE.WebGLRenderTarget(C * S.nx, C * S.ny, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-S.cx, CELL - S.cx, CELL - S.cy, -S.cy, -50, 50);
    cam.position.set(0, SP * 10, CP * 10); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true);
    const mat = new THREE.ShaderMaterial({ vertexShader: `varying float vD; void main() { vec4 q = modelMatrix * vec4( position, 1.0 ); vD = ( q.y * ${SP.toFixed(6)} + q.z * ${CP.toFixed(6)} ) * 0.2 + 0.4; gl_Position = projectionMatrix * viewMatrix * q; }`,
      fragmentShader: 'varying float vD; void main() { float a = clamp( vD, 0.0, 0.9999 ) * 255.0; gl_FragColor = vec4( floor( a ) / 255.0, fract( a ), 0.0, 1.0 ); }', side: THREE.DoubleSide });
    const keepT = R.getRenderTarget(), auto = R.autoClear, col = new THREE.Color(), al = R.getClearAlpha(), sh = R.shadowMap.enabled; R.getClearColor(col);
    R.setRenderTarget(rt); R.setClearColor(0, 0); R.clear(); R.autoClear = false; R.shadowMap.enabled = false;
    for (const [cell, geo, ry] of models) {
      const me = new THREE.Mesh(geo, mat); me.rotation.y = ry || 0; sc.add(me);
      // 纹理从上往下数（flipY = false）：第 0 行在 v = 0
      rt.viewport.set((cell % S.nx) * C, Math.floor(cell / S.nx) * C, C, C); cam.top = -S.cy; cam.bottom = CELL - S.cy; cam.updateProjectionMatrix();
      R.setRenderTarget(rt); R.render(sc, cam); sc.remove(me);
    }
    R.setRenderTarget(keepT); R.autoClear = auto; R.setClearColor(col, al); R.shadowMap.enabled = sh; mat.dispose();
    return rt;
  }

  // 城比实景大一圈（画上一眼看得见，正好坐满城下的空地）；挨得近的小一些，彼此不压住
  function townScale(map) {
    const L = [...map.cities.values()], out = new Map();
    for (const a of L) { let d = 1e9; for (const b of L) if (b !== a) d = Math.min(d, Math.hypot(a.mapX - b.mapX, (a.mapY - b.mapY) * 0.92) * a.size / (a.size + b.size)); out.set(a, clamp(d * 1.06, a.size, a.size * SHEET.town)); }
    return out;
  }

  // ---------------------------------------------------------------- 行旅、舟船、飞鸟、云 --
  const MAXS = 760, LBUF = new Float32Array(MAXS * 12), SEAS = 360;
  let list = [];
  const len = L => { const o = [0]; for (let i = 1; i < L.length; i++) o.push(o[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1])); return o; };
  function along(L, D, s) {
    const T = D[D.length - 1]; s = ((s % (2 * T)) + 2 * T) % (2 * T);
    const bk = s > T; if (bk) s = 2 * T - s;
    let i = 1; while (i < D.length - 1 && D[i] < s) i++;
    const f = (s - D[i - 1]) / (D[i] - D[i - 1] || 1), a = L[i - 1], b = L[i], g = bk ? -1 : 1;
    return [mix(a[0], b[0], f), mix(a[1], b[1], f), (b[0] - a[0]) * g, (b[1] - a[1]) * g];
  }
  function lifeMesh(tex, o) {   // o：另一张图集（海上的船与贼巢，js/growth-sea-map.js）{ buf 自己的缓冲, h 图集的高, name, order }
    o = o || {}; const sbuf = o.buf || LBUF;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
    const ib = new THREE.InstancedInterleavedBuffer(sbuf, 12, 1); ib.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('at', new THREE.InterleavedBufferAttribute(ib, 4, 0)); g.setAttribute('rc', new THREE.InterleavedBufferAttribute(ib, 4, 4)); g.setAttribute('op', new THREE.InterleavedBufferAttribute(ib, 4, 8)); g.instanceCount = 0;
    const mat = shader(`
attribute vec4 at, rc, op; varying vec2 vUv; varying float vA; varying vec3 vW;
void main() {
  float fx = op.y > 0.0 ? position.x : 1.0 - position.x; vUv = ( rc.xy + vec2( fx, 1.0 - position.y ) * rc.zw ) / vec2( 2048.0, ${ (o.h || 1024).toFixed(1) } ); vA = op.x;
  vec3 R = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ), V = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] );
  vW = at.xyz + at.w * ( ( position.x - 0.5 ) * R + ( position.y - op.z ) * rc.w / rc.z * V );
  if ( op.x < 0.0 ) vW = at.xyz + at.w * vec3( position.x - 0.5, 0.0, ( 0.5 - position.y ) * rc.w / rc.z * 1.2 );
  gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 ); gl_Position.z -= op.w * gl_Position.w;
}`, 'uniform sampler2D tA; uniform float dim; varying vec2 vUv; varying float vA; varying vec3 vW; void main() { vec4 c = texture2D( tA, vUv ); if ( vA < 0.0 ) { gl_FragColor = vec4( 0.0, 0.0, 0.0, - vA * c.a * c.a * dim ); return; } c.rgb = pmDim( c.rgb * pmTint, pmG( vW ) ); gl_FragColor = c * vA * dim; }',
      Object.assign({}, BLEND), { tA: { value: tex }, dim: { value: 1 } });
    const m = new THREE.Mesh(g, mat); m.name = o.name || 'PmLife'; m.frustumCulled = false; m.renderOrder = o.order || 6; m.userData.ib = ib;
    return m;
  }
  // 旗：旗杆 + 随风的旗面（势力色）+ 一个汉字（主君的姓，照他的汉名），朝着镜头，哪个角度都看得清。城上与行军的旗同一种画法
  // 字都出自主君的汉名：姓在前的取第一个字（复姓也取头一字：公孙 → 公）；姓在后的取姓（尤·莱图斯 → 莱，室利那伽 → 那）；
  // 只有名的取名里头一个字，「阿」太多，取下一字；史书里有姓而名里没写的，用史书里的姓（於夫罗 → 栾提氏）
  const CLAN = {}; for (const [c, L] of Object.entries({ 高: '故国川王 延优 发歧 罽须 优居 然弗 药卢 达贾', 余: '肖古王 仇首 古尔', 昔: '伐休 奈解 助贲 沾解 利音', 金: '首露王 居登 麻品 味邹', 栾: '於夫罗 呼厨泉 去卑', 拓: '诘汾 悉鹿 沙漠汗', 慕: '木延 莫护跋', 弥: '卑弥呼', 弓: '卑弥弓呼' })) for (const n of L.split(' ')) CLAN[n] = c;
  function charOf(f, G) {
    if (!f) return '';
    const r = G && G.generals && G.generals[f.ruler], n = String((r && r.name) || f.name || ''); if (CLAN[n]) return CLAN[n];
    const m = /(那)伽$|(切)(?:拉尔|利扬)$/.exec(n); if (m) return m[1] || m[2];
    const w = n.split(/[·・]/).pop().trim(); return (w.length > 3 && /^[小老]/.test(w)) || (w.length > 2 && w[0] === '阿' && w[1] !== '会') ? w.charAt(1) === '阿' ? w.charAt(2) : w.charAt(1) : w.charAt(0);
  }
  // 字帖：用到一个写一个（16 × 16 格，末格空着）；写满了，先擦最久没用的
  const GN = 16, GP = 72, NONE = GN * GN - 1; let glyphs = null;
  function glyph(ch) {
    if (!glyphs) {
      const cv = document.createElement('canvas'); cv.width = cv.height = GN * GP;
      const t = new THREE.CanvasTexture(cv); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4;
      glyphs = { cv, t, at: new Map(), x: cv.getContext('2d') }; glyphs.x.noI18n = true;
      const F = document.fonts; if (F && F.load) F.load('700 80px "SG Kai"', '刘曹孙').then(() => { const L = [...glyphs.at.entries()]; glyphs.x.clearRect(0, 0, cv.width, cv.height); for (const [c, i] of L) ink(c, i); }, () => {});
    }
    if (!ch) return NONE; const A = glyphs.at;
    let i = A.get(ch); if (i != null) { A.delete(ch); A.set(ch, i); return i; }
    if (A.size < NONE) i = A.size; else { const old = A.keys().next().value; i = A.get(old); A.delete(old); }
    A.set(ch, i); ink(ch, i); return i;
  }
  function ink(ch, i) {
    const x = glyphs.x, u = (i % GN) * GP, v = Math.floor(i / GN) * GP;
    x.save(); x.beginPath(); x.rect(u, v, GP, GP); x.clip(); x.clearRect(u, v, GP, GP); x.font = '700 ' + (GP * 0.84) + 'px "SG Kai", "KaiTi", "STKaiti", serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = x.strokeStyle = '#fff'; x.lineWidth = GP * 0.035; x.lineJoin = 'round'; x.fillText(ch, u + GP / 2, v + GP * 0.53); x.strokeText(ch, u + GP / 2, v + GP * 0.53); x.restore();
    glyphs.t.needsUpdate = true;
  }
  const FLAG_VS = `
uniform float pmT; attribute vec4 at, tint; attribute float cell; varying vec2 q; varying vec4 vT; varying float vC, vP; varying vec3 vW;
void main() {
  q = uv; vT = tint; vC = cell; vP = at.x * 1.7 + at.z;
  vec3 R = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ), V = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] );
  vW = at.xyz + at.w * ( R * ( uv.x * 1.7 - 0.06 ) + V * ( uv.y * 3.0 + sin( uv.x * 6.0 - pmT * 5.0 + vP ) * 0.07 * uv.x ) );
  gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 ); gl_Position.z -= 0.004 * gl_Position.w;
}`, FLAG_FS = `
uniform float a; uniform sampler2D tG; varying vec2 q; varying vec4 vT; varying float vC, vP; varying vec3 vW;
void main() {
  if ( vT.a < 0.01 ) discard;
  vec2 p = vec2( q.x * 1.7 - 0.06, q.y * 3.0 ); float s = 0.0; vec3 c = vec3( 0.0 ); float sw = sin( q.x * 6.0 - pmT * 5.0 + vP );
  if ( abs( p.x ) < 0.045 ) { s = 1.0; c = vec3( 0.36, 0.22, 0.12 ) * ( 1.0 - p.x * 8.0 ); if ( p.y > 2.86 ) c = vec3( 0.95, 0.76, 0.32 ); }
  else if ( p.x > 0.0 && p.y > 1.40 && p.y < 2.76 && p.x < 1.58 - 0.26 * ( 1.0 - abs( ( p.y - 2.08 ) / 0.68 ) ) ) {
    s = 1.0; float e = min( min( p.y - 1.40, 2.76 - p.y ), p.x ), l = dot( vT.rgb, vec3( 0.3, 0.59, 0.11 ) );
    c = vT.rgb * ( 0.90 + 0.16 * sw ) * ( 0.94 + 0.10 * ( p.y - 1.4 ) );
    if ( e < 0.07 ) c = mix( c, l > 0.62 ? vec3( 0.42, 0.30, 0.16 ) : vec3( 0.96, 0.84, 0.52 ), 0.6 );
    vec2 g = ( p - vec2( 0.09, 1.47 ) ) / 1.22; g.y = 1.0 - g.y;
    if ( g.x > 0.0 && g.x < 1.0 && g.y > 0.0 && g.y < 1.0 ) {
      float m = texture2D( tG, ( vec2( mod( floor( vC + 0.5 ), ${GN}.0 ), floor( floor( vC + 0.5 ) / ${GN}.0 ) ) + g ) / ${GN}.0 ).a;
      c = mix( c, l > 0.62 ? vec3( 0.13, 0.09, 0.07 ) : vec3( 1.0, 0.96, 0.86 ), m );
    }
  }
  if ( s < 0.5 ) discard;
  gl_FragColor = vec4( pmDim( c * mix( vec3( 1.0 ), pmTint, 0.7 ), pmG( vW ) ), 1.0 ) * a;
}`;
  // list：[{ x, y, z, s }]，每面旗一个实例
  function flagMesh(list) {
    const b = new THREE.PlaneGeometry(1, 1, 10, 1), g = new THREE.InstancedBufferGeometry(), n = list.length; g.index = b.index; g.attributes.position = b.attributes.position; g.attributes.uv = b.attributes.uv; g.instanceCount = n;
    const at = new Float32Array(n * 4); list.forEach((f, i) => at.set([f.x, f.y, f.z, f.s], i * 4));
    for (const [k, a] of [['at', at], ['tint', new Float32Array(n * 4)], ['cell', new Float32Array(n)]]) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, k === 'cell' ? 1 : 4));
    glyph('');
    const m = new THREE.Mesh(g, shader(FLAG_VS, FLAG_FS, Object.assign({}, BLEND), { a: { value: 1 }, tG: { value: glyphs.t } }));
    m.frustumCulled = false; m.renderOrder = 7; m.name = 'PmFlags'; return m;
  }
  function dye(m, i, col, ch) { const g = m.geometry.attributes; g.tint.array.set(col ? [col.r, col.g, col.b, 1] : [0, 0, 0, 0], i * 4); g.cell.array[i] = col ? glyph(ch) : NONE; g.tint.needsUpdate = g.cell.needsUpdate = true; }
  // 拉到极远看整片天下时：城缩成一颗颗点，颜色是占着它的势力，自己的带金圈；大小按屏幕像素算
  function dotMesh(list) {
    const g = new THREE.InstancedBufferGeometry(), n = list.length; g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]); g.instanceCount = n;
    g.setAttribute('at', new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap(t => [t.x, t.y + 0.2, t.z])), 3)); g.setAttribute('tint', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
    const m = new THREE.Mesh(g, shader(`attribute vec3 at; attribute vec4 tint; uniform float px; varying vec2 q; varying vec4 c;
void main() { q = position.xy * 1.15; c = tint; vec4 v = viewMatrix * vec4( at, 1.0 ); v.xy += q * px * ( tint.a > 1.5 ? 7.5 : tint.a > 0.5 ? 5.2 : 3.6 ); gl_Position = projectionMatrix * v; }`, `
uniform float a; varying vec2 q; varying vec4 c;
void main() { float r = length( q ), w = fwidth( r ), o = 1.0 - smoothstep( 1.0 - w, 1.0 + w, r ); if ( o < 0.01 ) discard; float own = step( 1.5, c.a );
  vec3 k = c.rgb * ( 0.86 + 0.34 * smoothstep( 0.9, -0.6, q.y * -1.0 + q.x * 0.4 ) ); k = mix( k, own > 0.5 ? vec3( 1.0, 0.84, 0.42 ) : vec3( 0.05, 0.10, 0.10 ), smoothstep( 0.66 - w, 0.66 + w, r ) ); if ( own > 0.5 ) k = mix( k, vec3( 0.05, 0.10, 0.10 ), smoothstep( 0.86 - w, 0.86 + w, r ) );
  gl_FragColor = vec4( k * o * a, o * a ); }`, Object.assign({}, BLEND, { depthTest: false }), { a: { value: 0 }, px: { value: 1 } }));
    m.frustumCulled = false; m.renderOrder = 8; m.name = 'PmDots'; m.visible = false; return m;
  }
  // 天下之外：一片云雾
  function beyond(over) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), shader('varying vec3 vW; void main() { vW = ( modelMatrix * vec4( position, 1.0 ) ).xyz; gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 ); }', `
varying vec3 vW;
float nb( vec2 p ) { return texture2D( lZ, p ).r; }
// 云海：几层起伏，向光的一面亮，低处微青
float sea( vec2 g ) { vec2 d = vec2( pmT * 0.0007, 0.0 ); mat2 r = mat2( 0.8, 0.6, -0.6, 0.8 ); return nb( g * 0.00037 + d ) * 0.34 + nb( r * g * 0.00081 - d ) * 0.28 + nb( r * r * g * 0.0017 + d.yx ) * 0.21 + nb( r * r * r * g * 0.0036 ) * 0.12 + nb( g * 0.0081 + d * 2.0 ) * 0.05; }
void main() {
  vec2 g = vW.xz; float n = sea( g ), l = clamp( 0.5 + ( n - sea( g + vec2( 9.0, 11.0 ) ) ) * 7.0, 0.0, 1.0 );
  float e = length( vec2( max( max( lR.x - g.x, g.x - lR.x - 1.0 / lR.z ), 0.0 ), max( max( - lR.y - g.y, g.y + lR.y - 1.0 / lR.w ), 0.0 ) ) );
  vec3 c = pmMist * mix( vec3( 0.80, 0.88, 0.94 ), vec3( 1.24, 1.17, 1.13 ), smoothstep( 0.36, 0.64, n ) * 0.55 + l * 0.45 );
  c = mix( pmMist, c, smoothstep( 0.0, 10.0, e ) ); c = min( c, vec3( 0.97 ) ) * mix( 1.0, 0.80, smoothstep( 80.0, 700.0, e ) );
#ifdef OVER
  // 拉远：云先变薄变暗，透出军帐，再散开
  float th = smoothstep( 0.0, 0.16, pmWar ), a = ( 1.0 - pmPart( pmG( vW ) ) ) * step( 0.0001, e ) * mix( 1.0, 0.16 + 0.34 * smoothstep( 0.34, 0.62, n ), th ); if ( a < 0.004 ) discard; c *= mix( vec3( 1.0 ), vec3( 0.50, 0.44, 0.40 ), th ); gl_FragColor = vec4( c * a, a );
#else
  if ( pmWar > 0.0 ) { if ( e > 3.0 ) discard; c = mix( c, pmSand( pmG( vW ) ), smoothstep( 0.0, 0.07, pmWar ) ); } gl_FragColor = vec4( c, 1.0 );
#endif
}`, over ? Object.assign({}, BLEND, { depthTest: false, defines: { OVER: 1 } }) : { side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.y = -0.6; m.renderOrder = over ? 5.4 : -11; m.frustumCulled = false; m.name = over ? 'PmCloudCover' : 'PmBeyond'; return m;
  }
  function plan(map) {
    seed = 11;
    const roads = Object.values(map.land.roads);
    const inside = p => p[0] > SHEET.x0 + 4 && p[0] < SHEET.x1 - 4 && p[1] > SHEET.z0 + 4 && p[1] < SHEET.z1 - 4;
    const RL = roads.map(len), kinds = [['cart0', 0.78, 0.42], ['van', 1.25, 0.4], ['foot', 1.1, 0.36], ['horse', 1.2, 0.8], ['rider', 0.8, 1.3]];
    const road = [], K = SHEET.many, many = n => Math.round(n * K), X0 = SHEET.x0, X1 = SHEET.x1, big = !!SHEET.big;
    const N = Math.min(many(26), roads.length);
    for (let i = 0; i < N; i++) { const l = Math.floor(rnd() * roads.length), k = kinds[i % 5]; if (RL[l][RL[l].length - 1] < 5 || !inside(roads[l][0])) continue; road.push({ n: k[0], w: k[1], v: k[2] * rr(0.9, 1.1), L: roads[l], D: RL[l], s: rnd() * 60 }); }
    // 河：只取水面真正连着的一段
    const boats = [];
    for (const [, hw, a] of map.land.meta.rivers) {
      let run = []; const end = () => { if (run.length > 9) boats.push(run); run = []; };
      for (const p of SG.Land.curve(a, 0.8)) { if (hw > 0.45 && inside(p) && map.surfaceY(p[0], p[1]) < -0.06) run.push(p); else end(); }
      end();
    }
    const river = [];
    boats.sort((a, b) => b.length - a.length).slice(0, many(14)).forEach((L, i) => { const D = len(L); for (let k = 0; k < (L.length > 40 ? 2 : 1); k++) river.push({ L, D, s: rnd() * 50, v: rr(0.25, 0.5), n: ['boat', 'raft', 'fisher', 'boat', 'net'][(i + k) % 5], w: 0.95 }); });
    const ships = [], sea = (x, z) => map.surfaceY(x, z) < -1.2;
    for (let i = 0; i < many(400) && ships.length < many(11); i++) { const x = rr(SHEET.x0 + 6, SHEET.x1 - 6), z = rr(SHEET.z0 + 6, SHEET.z1 - 6), a = rr(2, 5), b = rr(1.5, 3.5); if (!sea(x, z) || !sea(x + a, z) || !sea(x - a, z) || !sea(x, z + b) || !sea(x, z - b) || ships.some(s => Math.hypot(s[0] - x, s[1] - z) < 9)) continue; const n = ['junk', 'ship', 'fisher', 'junk', 'boat'][ships.length % 5]; ships.push([x, z, a, b, rr(0.05, 0.09), n, n === 'junk' ? 2.1 : n === 'ship' ? 1.9 : 1.2]); }
    // 海港外：进进出出的船
    for (const d of (PM._docks || [])) if (d.sea) {
      const a = d.dir * Math.PI / 4, ux = -Math.sin(a), uz = Math.cos(a);
      for (const r of [3.6, 2.8]) { const x = d.x + ux * r, z = -d.z + uz * r; if (sea(x, z) && sea(x + 1.6, z) && sea(x - 1.6, z) && sea(x, z + 1) && sea(x, z - 1)) { ships.push([x, z, 1.5, 0.9, rr(0.05, 0.09) * (rnd() < 0.5 ? -1 : 1), d.kind === 3 ? 'junk' : 'ship', rr(1.0, 1.25)]); break; } }
    }
    const farm = [];
    for (let i = 0; i < many(700) * (big ? 3 : 1) && farm.length < many(22); i++) { const x = rr(X0 + 23, X1 - 19), z = rr(SHEET.z0 + 15, SHEET.z1 - 15), t = map.terrainInfo(x, z); if ((t.farm || 0) > 0.6 && !t.water && map.cityDist(x, z) > 3.6 && !farm.some(f => Math.hypot(f[0] - x, f[1] - z) < 4)) farm.push([x, z]); }
    const cloud = Array.from({ length: many(12) }, (_, i) => [rnd() * (SHEET.w + 40), rr(SHEET.z0 + 4, SHEET.z1 - 4), rr(9, 13), rr(12, 22), rr(0.30, 0.7), [1, 3, 0, 2, 3, 1, 0, 3, 2, 1, 0, 3][i % 12]]);
    const flock = Array.from({ length: many(7) }, () => [rr(X0 + 19, X1 - 15), rr(SHEET.z0 + 20, SHEET.z1 - 18), rr(5, 9), rr(4, 6.5), rr(2.2, 3.1)]);
    const mist = [];
    for (let i = 0; i < many(500) && mist.length < many(10); i++) { const x = rr(X0 + 7, X1 - 11), z = rr(SHEET.z0 + 8, SHEET.z1 - 10); if (map.surfaceY(x, z) > 3.4 && !mist.some(m => Math.hypot(m[0] - x, m[1] - z) < 14)) mist.push([x, z, map.surfaceY(x, z) * 0.7 + 0.6, rr(8, 14)]); }
    const veil = []; for (const p of (SG.Isles ? SG.Isles.list : [])) for (let i = 0; i < 3; i++) veil.push([p, i / 3 * 6.28 + p.x, rr(4.6, 6.4), rr(6.5, 9.5), i & 1 ? 4 : 0]);
    const smoke = [];
    for (const c of map.cities.values()) smoke.push([c.mapX - 0.7 * c.size, c.pos.y + 0.9, c.mapY - 0.1, c.mapX % 7], [c.mapX + 0.6 * c.size, c.pos.y + 0.9, c.mapY - 0.35, c.mapY % 5]);
    // 三维时画的四边隐在云里
    const edge = Array.from({ length: big ? 230 : 100 }, (_, i, _n) => {
      const W = SHEET.w, H = SHEET.z1 - SHEET.z0, p = i / (big ? 230 : 100) * 2 * (W + H), o = rr(-4, 12) + Math.pow(rnd(), 1.6) * 62, q = p % (W + H), f = p >= W + H;
      const x = q < W ? (f ? X1 - q : X0 + q) : f ? X0 - o : X1 + o, z = q < W ? (f ? SHEET.z1 + o : SHEET.z0 - o) : f ? SHEET.z1 - (q - W) : SHEET.z0 + (q - W);
      return [x + rr(-6, 6), z + rr(-6, 6), rr(1, 5), rr(22, 46), i % 5];
    });
    return { road, river, ships, farm, cloud, flock, mist, smoke, edge, veil };
  }

  // ================================================================ 主体 ==
  // 春夏秋冬：日头多斜、日光什么颜色、空气什么调子
  const SLANT = [[1.0], [0.88], [1.04], [1.16]], SUNC = [[1, 0.87, 0.62], [1, 0.91, 0.68], [1, 0.77, 0.44], [1, 0.92, 0.80]], AIR = [[1.0, 1.01, 0.985], [1.02, 1.01, 0.965], [1.03, 0.99, 0.93], [0.97, 1.0, 1.045]];
  const PM = {
    U, ready: false, m: 0, want: 0, _map: null, _turn: null, _h: 45, _sel: -1, _hov: -1, _glow: 0, _hg: 0, _cbs: [], REG,
    get active() { const r = this._map && this._map.root; return !!(this.ready && r && r.visible && r.parent); },
    get flat() { return this.m === 0; },
    async prepare(region, month) {
      this.ready = false;
      const q = seasonOf(month), T = this._tx || (this._tx = {});
      await Promise.all([SG.Land.materials(q), file('things'), SG.Isles && SG.Isles.load()].concat(T.towns ? [] : [file('towns0')], T.towns || !DOCKS ? [] : [file('ports0')]));
      SHEET = REG[region];
      if (!T.towns) {
        [T.life, T.trees, T.towns] = await Promise.all([picture('life', { alpha: true }), picture('wtrees', { alpha: true }), picture('towns0', { alpha: true })]); townU.tC.value = townU.tC2.value = T.towns;
        if (DOCKS) portU.tC.value = portU.tC2.value = T.ports = await picture('ports0', { alpha: true });
      }
      if (q === 3) await this._snow();
      this._q = q; return true;
    },
    async _snow() {
      const T = this._tx; if (T.snow) return;
      await Promise.all([file('towns1'), file('things-w')].concat(DOCKS ? [file('ports1')] : []));
      [T.snow, T.treesW] = await Promise.all([picture('towns1', { alpha: true }), picture('wtrees-w', { alpha: true })]); townU.tC2.value = T.snow;
      if (DOCKS) portU.tC2.value = await picture('ports1', { alpha: true });
      if (this.scene) this.scene.snow(T.treesW);
    },
    attach(map) {
      this.detach();
      const g = this.group = new THREE.Group(), L = map.land; g.name = 'Painting';
      this._map = map; frame(SHEET, L);
      this.scene = SG.Land.build(L, { trees: this._tx.trees, treesW: this._tx.treesW, clear: (x, y) => { let d = 9; for (const t of this._near(x, y)) d = Math.min(d, Math.hypot(t[0] - x, (t[1] - y) * 0.9) / t[2]); return d; } });
      g.add(this.scene.group);
      // 城
      const CA = SG.CultureArt, towns = [], kinds = new Map(), sizes = townScale(map);
      for (const cv of map.cities.values()) {
        const cu = CA.cultureOfCity(cv.city), cap = CA.isCapital(cv.city, cu), lk = lookOf(cu, cap, cv.city, cv.size), mo = CA.model(cu, lk.cap, cv.city, Object.assign({ lod: 'near' }, lk.opts)), cell = lk.cell;
        const t = { cv: { cu, cap: lk.cap, city: cv.city, opts: lk.opts }, id: cv.city.id, x: cv.mapX, y: cv.pos.y, z: -cv.mapY, size: sizes.get(cv), cell };
        towns.push(t);
        const k = mo.key; if (!kinds.has(k)) kinds.set(k, { mo, cell, list: [] }); kinds.get(k).list.push(t);
      }
      towns.sort((p, q) => p.z - q.z);
      this._towns = new Map(towns.map(t => [t.id, t]));
      this.sprites = townSprites(towns); g.add(this.sprites); this.halo = haloMesh(this.sprites); g.add(this.halo);
      this._tagAt = null;
      // 码头与海港
      this._docks = []; this._ports = []; this.portSprites = null; if (this._portDepth) { this._portDepth.dispose(); this._portDepth = null; }
      if (DOCKS) for (const cv of map.cities.values()) { const p = SG.Ports.of(cv.city); if (p) this._docks.push({ id: cv.city.id, x: p.x, y: 0.02, z: -p.y, size: p.sea ? 1.75 : 1.4, dir: p.dir, sea: p.sea, kind: p.kind, cell: p.kind * DOCKS.nx + p.dir }); }
      if (this._docks.length) { this._docks.sort((p, q) => p.z - q.z); this.portSprites = townSprites(this._docks, DOCKS); g.add(this.portSprites); }
      this.isles = SG.Isles && SG.Isles.ready() ? SG.Isles.mesh(L) : null; if (this.isles) g.add(this.isles);
      this._order = towns.map(t => t.id); if (SG.G) this.owners(SG.G);
      const solid = this.solid = new THREE.Group(); solid.name = 'PmSolid'; g.add(solid);
      const seen = [], mt = new THREE.Matrix4(), qt = new THREE.Quaternion();
      this._kinds = [];
      for (const k of kinds.values()) {
        const n = k.list.length, c0 = k.list[0].cv, geo = townGeometry(k.mo), far = townGeometry(CA.model(c0.cu, c0.cap, c0.city, Object.assign({}, c0.opts, { lod: 'far' })));
        const mat = shader(TOWN_VS, TOWN_FS, { side: THREE.DoubleSide }, Object.assign({ cell: { value: new THREE.Vector2(k.cell % 10, Math.floor(k.cell / 10)) } }, townU));
        const mk = g => { const im = new THREE.InstancedMesh(g, mat, n); g.setAttribute('cid', new THREE.InstancedBufferAttribute(new Float32Array(n), 1)); im.frustumCulled = false; im.receiveShadow = false; solid.add(im); return im; };
        const near = mk(geo), fm = mk(far);
        // 远处用简模；影子一律由简模投（主画面里只画排在前面的远城）
        fm.castShadow = true; fm.userData.far = 0;
        fm.onBeforeRender = function () { this.userData.all = this.count; this.count = this.userData.far; };
        fm.onAfterRender = function () { this.count = this.userData.all; };
        this._kinds.push({ near, far: fm, list: k.list.map(t => ({ t, m: mt.compose(new THREE.Vector3(t.x, t.y, t.z), qt, new THREE.Vector3(t.size, t.size, t.size)).clone(), far: false })), key: '' });
        seen.push([k.cell, geo]);
      }
      this._depth = depthAtlas(seen); townU.tD.value = this._depth.texture;
      if (this._docks.length) {
        const cells = new Map(), mat = shader(PORT_VS, TOWN_FS, { side: THREE.DoubleSide }, portU), byKind = new Map();
        for (const d of this._docks) { if (!byKind.has(d.kind)) byKind.set(d.kind, []); byKind.get(d.kind).push(d); }
        for (const [kind, L] of byKind) {
          const m = SG.Ports.model(kind), n = L.length, near = portGeometry(m), mk = geo => { const im = new THREE.InstancedMesh(geo, mat, n); geo.setAttribute('cid', new THREE.InstancedBufferAttribute(new Float32Array(n), 1)); geo.setAttribute('icell', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); im.frustumCulled = false; im.count = 0; solid.add(im); return im; };
          for (const d of L) if (!cells.has(d.cell)) cells.set(d.cell, [d.cell, near, d.dir * Math.PI / 4]);
          this._ports.push({ near: mk(near), far: mk(portGeometry(m, 460)), key: '', list: L.map(d => ({ d, far: false, m: new THREE.Matrix4().makeScale(d.size, d.size, d.size).setPosition(d.x, d.y, d.z), c: [d.cell % DOCKS.nx, Math.floor(d.cell / DOCKS.nx), Math.cos(d.dir * Math.PI / 4), Math.sin(d.dir * Math.PI / 4)] })) });
        }
        this._portDepth = depthAtlas([...cells.values()], DOCKS); portU.tD.value = this._portDepth.texture;
      }
      this._plan = plan(map); this.life = lifeMesh(this._tx.life); g.add(this.life);
      // 旗：立在城的右后角
      this.flags = flagMesh(this._order.map(id => { const t = this._towns.get(id); return { x: t.x + t.size * 0.78, y: t.y, z: t.z - t.size * 0.62, s: t.size * 0.62 }; })); g.add(this.flags);
      this.dots = dotMesh(this._order.map(id => this._towns.get(id))); g.add(this.dots); g.add(beyond()); this._sun = null;
      // 拉到最远：云散开，露出摆着这座沙盘的军帐
      if (SG.WarRoom) { this.war = SG.WarRoom.build(L, SHEET.big ? 'world' : 'china'); this.cover = beyond(true); this.cover.visible = false; this.war.warm.push(this.cover); g.add(this.war.group, this.cover); this._warT = 0; }
      if (SG.G) this.owners(SG.G);
      map.root.add(g); this._cells = null;
      this.ready = true; this.m = this.want = this._pref3() ? 1 : 0; this._turn = null; this._tone(0); this._show();
    },
    detach() {
      if (!this._map) return;
      this.ready = false; this._map = null; this.flags = this.dots = null; this.war = this.cover = null; this._warAsk = false; U.pmWar.value = 0; if (this.scene) { this.scene.dispose(); this.scene = null; }
      if (this._depth) { this._depth.dispose(); this._depth = null; } if (this._portDepth) { this._portDepth.dispose(); this._portDepth = null; }
      if (this.group) { if (this.group.parent) this.group.parent.remove(this.group); this.group.traverse(o => { if (o.isMesh) { o.geometry.dispose(); if (o.material.dispose) o.material.dispose(); } }); this.group = null; } this.sea = null; if (SG.SeaMap) SG.SeaMap.drop(); if (SG.MarchMap && SG.MarchMap.drop) SG.MarchMap.drop();
    },
    // 这一带的城与码头（种树时留出空地）：[x, y, 半径]
    _near(x, y) {
      if (!this._cells) {
        const C = this._cells = new Map(), add = (a, b, r) => { for (let j = Math.floor((b - 4) / 8); j <= Math.floor((b + 4) / 8); j++) for (let i = Math.floor((a - 4) / 8); i <= Math.floor((a + 4) / 8); i++) { const k = i + ',' + j; if (!C.has(k)) C.set(k, []); C.get(k).push([a, b, r]); } };
        for (const t of this._towns.values()) add(t.x, -t.z, t.size * 1.9); for (const d of this._docks) add(d.x, -d.z, 1.9);
        for (const L of Object.values(this._map.land.roads)) for (let i = 0; i < L.length; i += 2) { const k = Math.floor(L[i][0] / 8) + ',' + Math.floor(L[i][1] / 8); if (!C.has(k)) C.set(k, []); C.get(k).push([L[i][0], L[i][1], 0.85]); }
      }
      return this._cells.get(Math.floor(x / 8) + ',' + Math.floor(y / 8)) || [];
    },
    look: lookOf, charOf,
    _pref3() { try { return localStorage.getItem('sg2.map3d') === '1'; } catch (e) { return false; } },
    onMode(fn) { this._cbs.push(fn); },
    toggle() { this.go(!(this.want > 0.5)); },
    go(to3, instant) {
      if (!this.ready) return;
      const rig = SG.Game && SG.Game.rig;
      this.want = to3 ? 1 : 0;
      try { localStorage.setItem('sg2.map3d', to3 ? '1' : '0'); } catch (e) { /* 忽略 */ }
      if (rig && rig._endFly) rig._endFly();
      this._turn = null;
      if (!to3 && rig) {
        // 回到画里：先朝近的那一边转正、转平，再躺下
        const y = ((rig.yaw % 360) + 540) % 360 - 180; rig.yaw = y; rig.desiredYaw = 0;
        this._turn = { t: 0, d: Math.abs(y) > 0.5 || Math.abs(rig.tilt || 0) > 0.5 ? 0.35 + Math.abs(y) / 180 * 0.75 : 0.01, y, p: rig.tilt || 0 };
      }
      if (instant) { this.m = this.want; this._turn = null; if (rig) { rig.tilt = 0; if (!to3) rig.yaw = rig.desiredYaw = 0; } this._show(); }
      for (const f of this._cbs) { try { f(!!to3); } catch (e) { console.warn(e); } }
    },
    select(id) { this._sel = id; },
    hover(id) { this._hov = id == null ? -1 : id; },
    get moving() { return this.m !== this.want; },
    // 镜头：m = 0 时退到极远、视角极窄（与画的平行投影重合），m = 1 时是普通的三维镜头
    pose(rig) {
      if (!this.active) return null;
      const s = ease(this.m), D = rig.distance;
      const p3 = clamp(mix(27, 50, smooth(14, 105, D)) + (rig.tilt || 0) + this._rise, 18, 68);
      return { s, pitch: mix(52, p3, s), yaw: rig.yaw * s, inv: mix(1 / (D * 46), 1 / D, s) };
    },
    // 画里能看多远、多近；最远能看全整片天下还有余
    limit(rig) {
      if (!this.active) return null;
      const cam = SG.Gfx.camera, k = 2 * Math.tan(17 * M.deg2rad), asp = cam.aspect || 1.78, s = ease(this.m);
      // 近看时哪座城、哪处仙山都能摆到正中；越拉远越往整片天下的中心收，拉到底时四周是云海
      const fit = Math.max(SHEET.h, SHEET.w / asp) / k, nd = this.war && this.war.need(), max0 = nd ? Math.max(fit * 1.5, nd[1] / k, nd[0] / asp / k) : fit * 1.42, ny = nd && s > 0 && rig.yaw ? this.war.need(rig.yaw * s) : null, max = ny ? Math.max(max0, ny[1] / k, ny[0] / asp / k) : max0, min = mix(SHEET.min, 15, s), b = this._map.bounds, x = Math.min(1, rig.distance / max), t = x * smooth(0, 0.6, x);
      this._fit = [fit, max0]; const pd = clamp(50 + (rig.tilt || 0) * s, 18, 68) * M.deg2rad, lift = nd ? this.war.lift * smooth(0.55, 1, x) * Math.min(2.2, 0.766 / Math.sin(pd)) : 0, ya = rig.yaw * s * M.deg2rad, xc = SHEET.cx + lift * Math.sin(ya), zc = SHEET.zc + lift * Math.cos(ya);
      if (this._max && rig.desiredDistance > this._max * 0.985) rig.desiredDistance = max; this._max = max;      // 已经拉到底：绕着案子走时跟着退远一点，整张案子总在画面里
      return { min, max, t, cx: xc, cy: zc, x0: mix(b.xMin, xc, t), x1: mix(b.xMax, xc, t), z0: mix(b.yMin, zc, t), z1: mix(b.yMax, zc, t) };
    },
    _rise: 0, _afar: 0,
    // 拉得很远：城化成点，旗隐去
    _distant(rig) {
      const k = smooth(150, 225, rig.distance), D = this.dots; D.visible = k > 0.01; D.material.uniforms.a.value = k; D.material.uniforms.px.value = 2 * Math.tan(17 * M.deg2rad) * rig.distance / innerHeight; if (this.flags) { this.flags.visible = k < 0.99; this.flags.material.uniforms.a.value = 1 - k; }
      if ((k < 0.99) !== (this._afar < 0.99)) { this._afar = k; this._show(); } this._afar = k;
    },
    // 军帐：近看时没有它；要拉远了才去取图
    _warT: 0,
    _room(dt, rig, s) {
      const W = this.war, f = this._fit; if (!W || !f) return; const r = rig.distance / f[0], R = f[1] / f[0];
      if (!this._warAsk && (r > 0.36 || (this._warT += dt) > (SG.Land.lean() ? 20 : 6))) { this._warAsk = true; SG.WarRoom.load(SHEET.big ? 'world' : 'china').catch(e => { this._warAsk = false; this._warT = 0; console.warn('war-room: ' + (e && e.message)); }); }
      const k = W.update(dt, rig, s, smooth(0.70, mix(1.04, R, 0.90), r)); this.cover.visible = k > 0 && k < 0.999;
    },
    // 军帐里：左右各能侧看三十度，低能低到只比案面高二十度；从别的方向拉远过来，先走近路转回案子的正面
    tilts() { const w = smooth(0, 0.30, U.pmWar.value); return [mix(-14, -30, w), mix(26, 14, w)]; },
    _square(rig, dt) {
      const w = smooth(0, 0.30, U.pmWar.value), y = ((rig.yaw % 360) + 540) % 360 - 180, d = y + M.lerpAngle(rig.yaw, rig.desiredYaw, 1) - rig.yaw; rig.yaw = y;
      const over = Math.max(0, Math.abs(d) - mix(180, 30, w)), step = this._sq ? over : Math.min(over * (1 - Math.exp(-dt * 3.2)), 150 * dt); this._sq = over - step < 0.5 && w >= 1;      // 转正之后，边界是硬的
      rig.desiredYaw = d - Math.sign(d) * step; const [a, b] = this.tilts(); rig.tilt += (clamp(rig.tilt || 0, a, b) - (rig.tilt || 0)) * (1 - Math.exp(-dt * 5));
    },
    _clear(rig, dt) {
      // 三维时镜头不钻进山里、山不挡住城：俯角抬到看得见为止
      let e = 0;
      if (this.m > 0.02) {
        const D = rig.distance, T = rig.target, y0 = rig.yaw * M.deg2rad, base = mix(27, 50, smooth(14, 105, D)) + (rig.tilt || 0);
        for (; e < 32; e += 2) {
          const p = clamp(base + e, 18, 68) * M.deg2rad, c = Math.cos(p), s = Math.sin(p); let ok = true;
          for (let i = 2; i <= 9 && ok; i++) { const d = D * i / 9, x = T.x - Math.sin(y0) * c * d, z = -(T.z + Math.cos(y0) * c * d); if (this._map.surfaceY(x, z) + (i > 6 ? 1.4 : 0.35) > 1 + s * d) ok = false; }
          if (ok) break;
        }
      }
      this._rise += (e - this._rise) * (1 - Math.exp(-dt * 4)); if (Math.abs(this._rise - e) < 0.02) this._rise = e;
    },
    // 行旅的画、旗与字、路上取点：行军的人马（js/march-map.js）也用
    kit: { LIFE, flagMesh, dye },
    // 指着哪座城：微微亮起
    _point(rig) {
      if (!this._ptr) {
        const el = SG.Gfx.renderer.domElement, p = this._ptr = { x: 0, y: 0, on: false, new: false };
        el.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; p.x = e.clientX; p.y = e.clientY; p.on = p.new = true; }, { passive: true });
        el.addEventListener('pointerleave', () => { p.on = false; p.new = true; });
      }
      const p = this._ptr;
      if (!p.new) return;
      p.new = false;
      const id = p.on && !rig._dragging && rig.inputEnabled ? this._map.pick(p.x, p.y) : -1;
      if (id !== this._hov) { this._hov = id; this._mouse = id; SG.Gfx.renderer.domElement.style.cursor = id >= 0 ? 'pointer' : ''; }
    },
    // 城的实体：画面外的不画，远的用简模
    _lod(e) {
      _pm.multiplyMatrices(SG.Gfx.camera.projectionMatrix, SG.Gfx.camera.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm);
      for (const k of this._kinds) {
        const a = [], b = [], c = [];
        for (const o of k.list) {
          const t = o.t; _sp.center.set(t.x, t.y + 0.8, t.z); _sp.radius = 1.9 * t.size;
          const d = _sp.center.distanceTo(e); o.far = d > (o.far ? 50 : 54);
          if (!_fr.intersectsSphere(_sp)) c.push(o); else (o.far ? b : a).push(o);
        }
        const key = a.map(o => o.t.id).join() + '|' + b.map(o => o.t.id).join();
        if (key === k.key) continue;
        k.key = key;
        const fill = (im, L) => { L.forEach((o, i) => { im.setMatrixAt(i, o.m); im.geometry.attributes.cid.array[i] = o.t.id; }); im.count = L.length; im.instanceMatrix.needsUpdate = true; im.geometry.attributes.cid.needsUpdate = true; im.visible = L.length > 0; };
        fill(k.near, a); fill(k.far, b.concat(a, c)); k.far.userData.far = b.length;
      }
      for (const k of this._ports) {
        const a = [], b = [];
        for (const o of k.list) { _sp.center.set(o.d.x, 0.4, o.d.z); _sp.radius = 1.6; if (!_fr.intersectsSphere(_sp)) continue; const d = _sp.center.distanceTo(e); o.far = d > (o.far ? 44 : 48); (o.far ? b : a).push(o); }
        const key = a.map(o => o.d.id).join() + '|' + b.map(o => o.d.id).join(); if (key === k.key) continue; k.key = key;
        for (const [im, L] of [[k.near, a], [k.far, b]]) { const A = im.geometry.attributes; L.forEach((o, i) => { im.setMatrixAt(i, o.m); A.cid.array[i] = o.d.id; A.icell.array.set(o.c, i * 4); }); im.count = L.length; im.visible = L.length > 0; im.instanceMatrix.needsUpdate = A.cid.needsUpdate = A.icell.needsUpdate = true; }
      }
    },
    // 哪些城是自己的（沿轮廓有金光）
    owners(state) {
      if (!this.sprites) return;
      const a = this.sprites.geometry.attributes.own, own = c => (!c ? -1 : SG.MarchMap ? SG.MarchMap.ownerOf(c) : c.owner);      // 打下来的城，等队伍进了城才换旗
     
      this._order.forEach((id, i) => { const c = state.cities[id], w = own(c), v = w === state.player ? 1 : 0; for (let k = 0; k < 4; k++) a.array[i * 4 + k] = v;
        if (this.dots) { const f = w >= 0 ? SG.Gfx.color(state.factions[w].color) : { r: 0.80, g: 0.78, b: 0.70 }, A = this.dots.geometry.attributes.tint; A.array.set([f.r, f.g, f.b, v ? 2 : w >= 0 ? 1 : 0], i * 4); A.needsUpdate = true; }
        if (this.flags) { const f = w >= 0 && !(SG.MarchMap && SG.MarchMap.bare && SG.MarchMap.bare(id)) ? state.factions[w] : null; dye(this.flags, i, f && SG.Gfx.color(f.color), charOf(f, state)); } });
      a.needsUpdate = true;
    },
    // 城脚下紧挨着别的城、上方却空着：城名改写在城的上方
    // 每座城的名牌写在哪一边：0 城脚下、1 城上方、2 左、3 右——不压着邻城，也不让人看错是谁的名字（大城先挑）
    _tags() {
      const en = !!(SG.I18n && SG.I18n.isEn && SG.I18n.isEn()), T = [...this._towns.values()], own = SG.G ? SG.G.player : -1, done = [], out = new Map();
      const hit = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
      const box = T.map(t => [t.x - t.size * 1.05, t.z * SP - t.size * 1.0, t.x + t.size * 1.05, t.z * SP + t.size * 0.86]);
      const dk = (this._docks || []).map(d => [d.x - 0.95, d.z * SP - 0.95, d.x + 0.95, d.z * SP + 0.75]);
      const at = (t, k) => {
        const n = String(t.cv.city.name), w = (en ? SG.I18n.t(n).length * 0.34 + 1.0 : n.length * 0.62 + 1.0) + (t.cv.city.owner === own ? 1.6 : 0), h = 1.0, y = t.z * SP, z = t.size;
        return k === 0 ? [t.x - w / 2, y + z * 0.86, t.x + w / 2, y + z * 0.86 + h] : k === 1 ? [t.x - w / 2, y - z - h, t.x + w / 2, y - z] : k === 2 ? [t.x - z * 1.02 - w, y - h / 2, t.x - z * 1.02, y + h / 2] : [t.x + z * 1.02, y - h / 2, t.x + z * 1.02 + w, y + h / 2];
      };
      const order = T.map((t, i) => i).sort((a, b) => T[b].cv.city.population - T[a].cv.city.population || a - b);
      for (let pass = 0; pass < 2; pass++) for (const i of order) {
        const t = T[i]; let best = 0, low = 1e9;
        for (let k = 0; k < 4; k++) {
          const b = at(t, k); let c = [0, 0.35, 0.55, 0.5][k];
          for (let j = 0; j < T.length; j++) if (j !== i) { if (Math.abs(T[j].x - t.x) > 14) continue; c += hit(b, box[j]) * 1.5; if (done[j]) c += hit(b, done[j]) * 2; }
          for (const q of dk) if (Math.abs(q[0] + 0.95 - t.x) < 14) c += hit(b, q) * 1.4;
          if (c < low) { low = c; best = k; }
        }
        done[i] = at(t, best); out.set(t.id, best);
      }
      return out;
    },
    // 名牌的落点（朝着镜头的那一边是「下」）
    _feet(rig, s) {
      const y = rig.yaw * M.deg2rad * s, a = -Math.sin(y), b = Math.cos(y), tags = this._tagAt || (this._tagAt = this._tags());
      for (const cv of this._map.cities.values()) {
        const t = this._towns.get(cv.city.id), k = cv.tagAt = tags.get(t.id) | 0;
        if (k > 1) { const r = t.size * (k === 2 ? -1.02 : 1.02); cv.labelPos.set(t.x + b * r, t.y + s * t.size * 0.3, t.z - a * r); continue; }
        const r = t.size * (k ? -mix(0.98 / SP, 1.0, s) : mix(0.86 / SP, 1.22, s)); cv.labelPos.set(t.x + a * r, t.y + (k ? s * t.size * 0.9 : 0), t.z + b * r);
      }
    },
    // 几座城的小像（城池列表用）：从城画里裁出来
    async pics(ids) {
      const P = this._pics || (this._pics = new Map()), out = new Map(), need = ids.filter(id => this._towns && this._towns.has(id) && !P.has(this._towns.get(id).cell));
      if (need.length && store.towns0) {
        const d = store.towns0, bm = await createImageBitmap(new Blob([bytes(d.slice(d.indexOf(',') + 1))], { type: 'image/webp' })), w = bm.width / 10, h = bm.height / 8;
        for (const id of need) { const c = this._towns.get(id).cell, cv = document.createElement('canvas'); cv.width = cv.height = 180; const x = cv.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bm, (c % 10 + 0.04) * w, (Math.floor(c / 10) + 0.04) * h, w * 0.92, h * 0.92, 0, 0, 180, 180); P.set(c, cv); }
        if (bm.close) bm.close();
      }
      for (const id of ids) { const t = this._towns && this._towns.get(id); if (t && P.has(t.cell)) out.set(id, P.get(t.cell)); }
      return out;
    },
    // 城在哪里、画出来有多宽（像素，半宽）
    townOf(id) {
      const t = this._towns && this._towns.get(id), rig = SG.Game && SG.Game.rig; if (!t || !rig) return null;
      return { size: t.size, pos: _tp.set(t.x, t.y + 0.5 * t.size, t.z), px: 1.15 * t.size * innerHeight / (2 * Math.tan(17 * M.deg2rad) * rig.distance) };
    },
    // 选中的城的下沿离城心多少像素（城名牌放在它下面）
    footPx(id) {
      const t = this._towns && this._towns.get(id), rig = SG.Game && SG.Game.rig;
      return t && rig ? 0.92 * t.size * innerHeight / (2 * Math.tan(17 * M.deg2rad) * rig.distance) : 0;
    },
    _show() {
      const flat = this.m === 0; this.solid.visible = !flat && this._afar < 0.99;
      const f = 1 - smooth(0.0, 0.10, this.m); for (const o of [this.sprites, this.portSprites]) if (o) { o.visible = f > 0.002; o.material.uniforms.fade.value = f; }
      this.halo.visible = !flat && this._afar < 0.99; this.halo.material.uniforms.fade.value = 1 - f;
      U.pmK.value = 1 - smooth(0.05, 0.62, this.m);
    },
    season(month) {
      const q = seasonOf(month); if (q === this._q || this._busy || this.scene.k < 1) return;
      this._busy = true;
      Promise.all([SG.Land.materials(q), q === 3 ? this._snow() : null]).then(() => { this._q = q; if (this.scene) this.scene.turn(q); }, e => console.warn('paint-map: ' + (e && e.message))).then(() => { this._busy = false; });
    },
    _tone() {
      const S = this.scene, k = S.k, st = SG.Gfx.moodState && SG.Gfx.moodState(), n = st ? clamp(st.night || 0, 0, 1) : 0; U.pmNit.value = n;
      // 时辰：午后为本色，黄昏偏金，夜里转青蓝
      const h = this._map ? this._map.moodHour : 14, g = Math.max(0, 1 - Math.abs(h - 18) / 2.2, 1 - Math.abs(h - 6) / 1.6) * (1 - 0.6 * n), T = U.pmTint.value;
      // 四季的天光：春清、夏明、秋暖、冬冷
      const Q = this.sky(h, n, S.q0, S.q, k), E = Q.tint; T.set(mix(mix(1, 1.09, g) * E[0], 0.40, n), mix(mix(1, 0.93, g) * E[1], 0.50, n), mix(mix(1, 0.75, g) * E[2], 0.76, n));
      const mi = [[0.66, 0.76, 0.70], [0.60, 0.75, 0.74], [0.78, 0.70, 0.58], [0.78, 0.84, 0.90]], A = mi[S.q0], B = mi[S.q];
      // 军帐里烛光为主，也还看得出时辰
      const w = U.pmWar.value * 0.72; if (w > 0) { U.pmNit.value = n * (1 - 0.8 * w); T.set(mix(T.x, 1.05, w), mix(T.y, 0.97, w), mix(T.z, 0.86, w)); }
      U.pmMist.value.set(mix(A[0], B[0], k) * T.x, mix(A[1], B[1], k) * T.y, mix(A[2], B[2], k) * T.z);
    },
    // 日头：早上在东、中午当顶、傍晚在西；四季的高低与颜色不同，下雨下雪时淡。城里也用它（q0 → q1 季，k 换季的进度）
    sky(h, n, q0, q1, k) {
      const C = this._skyC || (this._skyC = { wet: 0, tint: [1, 1, 1], str: 0, low: 0, el: 1 }), of = (L, i) => mix(L[q0][i], L[q1][i], k), g = Math.max(0, 1 - Math.abs(h - 18) / 2.2, 1 - Math.abs(h - 6) / 1.6) * (1 - 0.6 * n);
      const t = clamp((h - 6) / 13, 0, 1), th = Math.PI * t, el = Math.sin(th), slant = of(SLANT, 0), x = Math.cos(th);
      const low = Math.max(g, 1 - smooth(0.25, 0.75, el)), day = 1 - n, c = [of(SUNC, 0), mix(of(SUNC, 1), 0.60, low * 0.6) * 0.95, mix(of(SUNC, 2), 0.24, low * 0.65) * 0.88];
      for (let i = 0; i < 3; i++) C.tint[i] = of(AIR, i); U.pmSunC.value.set(mix(c[0], 0.46, n), mix(c[1], 0.63, n), mix(c[2], 1.0, n));
      const W = SG.SeasonFx ? SG.SeasonFx.current : null, wt = W && W.weather === 'rain' ? 0.72 : W && W.weather === 'snow' ? 0.42 : 0; C.wet += (wt - C.wet) * 0.03; C.low = low; C.el = el; C.gold = g; C.str = (day * mix(1, 0.62, smooth(0.6, 1, el)) + n * 0.42) * (1 - C.wet);
      U.pmSun.value.set(x * (x > 0 ? 0.80 : 1.085) * slant, -0.585 * el * slant - 0.02, 1, C.str * day); return C;
    },
    // 沙盘在画面上的四角（天气只落在盘上）：[[x, y] × 4]，像素
    tray() {
      const w = U.pmWar.value, W = this.war; if (!this.active || !W || w <= 0.02) return null; const c = SG.Gfx.camera, B = W.box, v = this._tv || (this._tv = new THREE.Vector3());
      return { w, q: [[B.x0, B.z0], [B.x1, B.z0], [B.x1, B.z1], [B.x0, B.z1]].map(p => { v.set(p[0], 0, p[1]).project(c); return [(v.x + 1) / 2, (1 - v.y) / 2]; }) };
    },
    // 镜头就位之后：挑出看得见的地块与树
    draw(dt) {
      if (!this.active) return;
      const cam = SG.Gfx.camera, e = SG.Gfx.eye || cam.position; U.pmEye.value.copy(e);
      this.scene.update(dt, e); if (this.m > 0) this._lod(e);
    },
    update(dt, game) {
      if (!this.active) return;
      const rig = game.rig;
      if (!(dt >= 0)) dt = 0;
      U.pmT.value += dt;
      // 换季
      const mo = SG.SeasonFx ? SG.SeasonFx.month() : SG.G && SG.G.month;
      if (mo) this.season(mo);
      if (this._turn) {
        const t = this._turn; t.t = Math.min(1, t.t + dt / t.d); const e = t.t * t.t * (3 - 2 * t.t);
        rig.yaw = rig.desiredYaw = t.y * (1 - e); rig.tilt = t.p * (1 - e);
        if (t.t >= 1) { this._turn = null; rig.tilt = 0; rig.yaw = rig.desiredYaw = 0; }
      } else if (this.m !== this.want) { const v = dt / 1.7; this.m = this.want > this.m ? Math.min(this.want, this.m + v) : Math.max(this.want, this.m - v); this._show(); }
      if (this.m === 0 && !this._turn) { rig.yaw = rig.desiredYaw = 0; rig.tilt = 0; }
      else if (!this._turn && U.pmWar.value > 0) this._square(rig, dt);
      this._clear(rig, dt);
      this._tone();
      this._point(rig);
      // 选中与指着的城
      const sel = this._towns.has(this._sel) ? this._sel : -1, hov = this._hov !== sel && this._towns.has(this._hov) ? this._hov : -1, H = townU.hot.value;
      if (sel >= 0 && H.x !== sel) { H.x = sel; this._glow = Math.min(this._glow, 0.25); }
      if (hov >= 0 && H.z !== hov) { H.z = hov; this._hg = 0; }
      this._glow += ((sel >= 0 ? 1 : 0) - this._glow) * (1 - Math.exp(-dt * 6)); this._hg += ((hov >= 0 ? 1 : 0) - this._hg) * (1 - Math.exp(-dt * 10));
      if (sel < 0 && this._glow < 0.004) { this._glow = 0; H.x = -1; } if (hov < 0 && this._hg < 0.004) { this._hg = 0; H.z = -1; }
      H.y = this._glow; H.w = this._hg;
      if (SG.CityCard) SG.CityCard.at(this._ptr && this._ptr.on && hov >= 0 && hov === this._mouse ? hov : -1, dt);
      const S = this._towns.get(H.x); if (S) U.pmSel.value.set(S.x, -S.z + (S.y - 1) * CT, 3.4 * S.size, this._glow); else U.pmSel.value.w = 0;
      // 雾：按镜头在三维视图里该在的位置算（画里镜头其实退到很远）
      const s = ease(this.m);
      U.pmFog.value.set(rig.distance * 1.5 + 14, rig.distance * 3.2 + 90, 0.85 * smooth(0.25, 1, s));
{ const w = (this.snowAt(rig.target.x, -rig.target.z) + this.snowAt(rig.target.x, -rig.target.z + rig.distance * 0.2)) / 2; this.balmy = w < (this.balmy ? 0.4 : 0.2); }
      this._distant(rig); this._room(dt, rig, s);
      this._feet(rig, s);
      if (SG.Isles) { const p = this._ptr; SG.Isles.update(dt, rig, p && { x: p.x, y: p.y, on: p.on, move: true }, this._hov); }
      if (SG.SeaMap) SG.SeaMap.update(dt, rig, this._ptr, this._hov); if (SG.MarchMap && SG.MarchMap.update) SG.MarchMap.update(dt, rig, this._ptr, this._hov);
      this._life(rig, s);
    },
    // 冬天这里下不下雪（0 … 1）
    snowAt(x, z) { return this._map ? smooth(0.25, 0.75, Math.min(1, this._map.land.at('c', 2, x, z) * 2)) : 1; },
    _life(rig, s) {
      const t = U.pmT.value, P = this._plan, map = this._map, near = smooth(30, 62, rig.distance), glow = this._glow, win = U.pmWin.value;
      const ry = rig.yaw * M.deg2rad * s, rx = Math.cos(ry), rz = -Math.sin(ry), dir = (x, z) => (x * rx + z * rz >= 0 ? 1 : -1);
      const HX = rig.distance * 0.62 * (SG.Gfx.camera.aspect || 1.7) * 0.5 + 8, HZ = rig.distance * 0.62 + 10, cx = rig.target.x, cz = -rig.target.z, on = (x, z, r) => s > 0.1 || (Math.abs(x - cx) < HX + (r || 0) && Math.abs(z - cz) < HZ + (r || 0));
      // 世界很大：三维时远处的行旅云鸟渐渐隐去，拉远时细小的也隐去
      const big = !!SHEET.big, D = rig.distance, FR = D * 2.4 + 60, fog = (x, z, w) => { if (!big || s <= 0.1) return 1; const r = w < 3 ? FR * 0.5 : FR; return mix(1, 1 - smooth(r * 0.72, r, Math.hypot(x - cx, z - cz)), smooth(0.1, 0.3, s)); }, sm = big ? 1 - smooth(95, 150, D) : 1, sm2 = big ? 1 - smooth(150, 230, D) : 1, wide = big ? 1 + 0.9 * smooth(110, 330, D) : 1;
      const war = U.pmWar.value, sun = U.pmSun.value, far = 1 + (big ? 0.5 : 1.1) * smooth(120, 420, D); list = [];
      const put1 = (x, y, z, w, n, al, f, an, bias) => { al *= fog(x, z, w); if (list.length < MAXS && al > 0.01 && on(x, z, w)) list.push([x, y, z, w, LIFE[n], al, f || 1, an === undefined ? 0.06 : an, bias === undefined ? 0.0006 : bias]); };
      const town = (x, z) => { const d = map.cityDist(x, z); return smooth(1.9, 2.9, d); };
      // 云、雾、鸟先占位，炊烟最后：位子不够时少的是烟，云不会一闪一闪
      P.flock.forEach(([x, z, r, h, w], i) => { const a = t * 0.16 * (i & 1 ? -1 : 1) + x, g = i & 1 ? -1 : 1, u = -Math.sin(a) * g, v = Math.cos(a) * g; put1(x + Math.cos(a) * r, h + Math.sin(t * 0.7 + i) * 0.3, z + Math.sin(a) * r, w, 'flock' + ((t * 2.1 + i * 0.3) % 1 < 0.5 ? 0 : 1), 0.96 * sm2, dir(u, v), 0.4, 0.004); });
      P.mist.forEach(([x, z, y, w], i) => put1(x + Math.sin(t * 0.05 + i) * 2, y, z, w, 'cloud' + (i & 1 ? 4 : 0), (0.26 + 0.14 * Math.sin(t * 0.21 + i * 2)) * (1 - 0.5 * glow), i & 1 ? 1 : -1, 0.35, 0.002));
      for (const [p, a, r, w, n] of P.veil) { const q = a + t * 0.035; put1(p.x + Math.cos(q) * r, 0.7 + p.y, -p.z + Math.sin(q) * r * 0.72, w * wide, 'cloud' + n, 0.50 + 0.12 * Math.sin(t * 0.3 + a), Math.cos(a) > 0 ? 1 : -1, 0.3, 0.004); }
      for (const [x, z, y, w, v, n] of P.cloud) { const X = (x + t * v) % (SHEET.w + 40) + SHEET.x0 - 20; const al = mix(0.20, 0.66, near) * (1 - glow * 0.7) * Math.min(1, (SHEET.x1 + 20 - X) / 18, (X - SHEET.x0 + 20) / 18) * (1 - smooth(0, 0.22, war) * (1 - smooth(-2, 16, Math.min(X - SHEET.x0, SHEET.x1 - X)))), W = w * wide * far; if (al <= 0) continue; put1(X, y, z, W, 'cloud' + n, al, n & 1 ? 1 : -1, 0.3, 0);
        // 云影随日头的方向落在地上
        if (this.m === 0 || near > 0.5) { const sx = X - sun.x * y * 0.8, sz = z + sun.y * y * 0.8 - y * 0.25; put1(sx, 0.6 + 0.9 * Math.max(0, map.surfaceY(sx, sz)), sz, W * 0.94, 'cloud' + n, al * 0.5, n & 1 ? 1 : -1, 0.3, 0.006); const q = list[list.length - 1]; if (q && q[0] === sx) { q[5] = -Math.max(0.01, q[5]); q.sh = 1; } } }
      // 军帐露出来时，四边的云往外散
      if (war < 0.98) for (const [x, z, y, w, n] of P.edge) put1(x + Math.sin(t * 0.1 + x) * 2 + (x - SHEET.cx) * war * 0.5, y, z + (z - SHEET.zc) * war * 0.5, w * (1 + war * 0.8), 'cloud' + n, mix(0.62 * (1 - 0.7 * smooth(260, 620, D)), 0.9, s) * (1 - smooth(0, 0.22, war)), x > SHEET.cx ? 1 : -1, 0.3, 0);
      if (sm > 0) for (const c of P.road) { const [x, z, u, v] = along(c.L, c.D, c.s + t * c.v), fr = (t * (c.v > 0.7 ? 5.2 : 2.6) + c.s) % 2 < 1 ? 0 : 1, one = c.n === 'cart0'; put1(x, Math.max(0.2, map.surfaceY(x, z)) + 0.02 + (one && fr ? 0.015 : 0), z, c.w, one ? 'cart0' : c.n + fr, town(x, z) * sm, dir(u, v)); }
      if (sm > 0) for (const b of P.river) { const [x, z, u, v] = along(b.L, b.D, b.s + t * b.v); put1(x, 0.02 + Math.sin(t * 1.7 + b.s) * 0.02, z, b.w, b.n, town(x, z) * sm, dir(u, v)); }
      if (sm2 > 0) for (const [x, z, a, b, v, n, w] of P.ships) { const q = t * v + x; put1(x + Math.cos(q) * a, Math.sin(t * 1.4 + z) * 0.04, z + Math.sin(q) * b, w, n, sm2, dir(-Math.sin(q) * a, Math.cos(q) * b)); }
      if ((win < 1 || big) && sm > 0) P.farm.forEach(([x, z], i) => { const w1 = win * (big && win ? this.snowAt(x, z) : 1); if (w1 >= 1) return; const q = (t * 0.22 + i * 3.1) % 5, b = q > 2.5, p = x + (b ? 5 - q : q) - 1.25; put1(p, map.surfaceY(p, z), z, 0.85, 'plow' + ((t * 1.6 + i) % 2 < 1 ? 0 : 1), (1 - w1) * sm, dir(b ? -1 : 1, 0)); });
      if (near < 0.98) for (const [x, y, z, i] of P.smoke) for (let j = 0; j < 2; j++) { const f = (t * 0.09 + i * 0.37 + j * 0.5) % 1; put1(x + f * 0.9, y + f * 2.0, z, 0.3 + f * 1.5, 'cloud' + (j ? 2 : 5), Math.sin(f * 3.14) * 0.32 * (1 - near), j ? 1 : -1, 0.3, 0.003); }
      const cam = SG.Gfx.camera.matrixWorldInverse.elements, MA = SG.MarchMap;
      if (MA && MA.frame) MA.frame({ map, group: this.group, t, D, fog, on, ry, m: this.m, war, cam, sm });      // 行军的人马（js/march-map.js）
      for (const l of list) l.d = l.sh ? -1e9 : cam[2] * l[0] + cam[6] * l[1] - cam[10] * l[2];
      this._fill(this.life, LBUF, list);
      // 海上：商船、海寇与贼巢（js/growth-sea-map.js；治世关着或没有海港时什么也没有）
      const Q = SG.SeaMap; if (!Q) return; const sea = this._seaList, B = MA && MA.boats || []; sea.length = 0; if (Q.live() || B.length) { if (!Q.ready) Q.load(); else { for (const l of Q.frame({ map, t, D, fog, on, dir, boats: B })) if (sea.length < SEAS) { l.d = cam[2] * l[0] + cam[6] * l[1] - cam[10] * l[2] - l.back; sea.push(l); } if (!this.sea) { this.sea = lifeMesh(Q.tex, { buf: this._seaBuf, h: Q.H, name: 'PmSea', order: 5.6 }); this.group.add(this.sea); } } } if (this.sea) this._fill(this.sea, this._seaBuf, sea);
    },
    _seaList: [], _seaBuf: new Float32Array(SEAS * 12),
    _fill(L, buf, l) {
      l.sort((a, b) => a.d - b.d);
      l.forEach((l, i) => { const o = i * 12, R = l[4]; buf[o] = l[0]; buf[o + 1] = l[1]; buf[o + 2] = -l[2]; buf[o + 3] = l[3]; buf[o + 4] = R[0]; buf[o + 5] = R[1]; buf[o + 6] = R[2]; buf[o + 7] = R[3]; buf[o + 8] = l[5]; buf[o + 9] = l[6]; buf[o + 10] = l[7]; buf[o + 11] = l[8]; });
      L.visible = l.length > 0; L.geometry.instanceCount = l.length; L.userData.ib.needsUpdate = true; L.material.depthTest = this.m > 0;
    },
  };
  SG.PaintMap = PM;
})();

;
/* ==== js/march-map.js ==== */
'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 大地图上行军的人马（SG.MarchMap）
     规则一点不变：队伍照旧当月就到。这里只管让人看见——
     出征、来犯、移驻、输送：主将骑马打着君主的旗走在前头，各将带着自己的兵（枪、盾、弓、骑照他真正的兵种），冲车与粮车殿后；人越多队伍越长。
     诸侯之间的仗：月末算完，月初在地图上走一遍；城头的旗等得胜的一方进了城才换。
     平日：兵多的城派小队在大路上来回巡逻。指着哪支队伍，就出一张小名片。
   画：art/land/march.js（兵与车）、march-g.js（将），design-v4/march 照下来的；衣甲旗鞍按势力染色。走的是 paint-map.js 的大路与航线。
   SG.MarchMap.go({ path:[城号…], gens, kind:'attack'|'move'|'van', s, f }) → Promise    出征：等它走到城下（点一下快进）；移驻、输送：自己走，不等
     .after(s)          打完了：胜的进城，败的回头      .stand(s) 还停在城下吗
     .watch(fn)         fn 里诸侯的攻城、调动、输送都记下来       .play()  月初：把记下的走一遍     .clear()  都撤了
     .ownerOf(城)       城头该挂谁的旗                 .frame(o) .update(dt, rig, 指针, 城) .drop()   paint-map.js 每帧来叫
     .column(gens, o) .route(land, 路) .bodyOf(将) .kindOf(将)    不碰画面的部分（tests/march.js）
   ========================================================================== */
(function () {
  const SG = window.SG; if (!SG) return;
  const G = () => SG.G, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); }, mix = (a, b, t) => a + (b - a) * t, PI = Math.PI;
  const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };

  // ---------------------------------------------------------------- 谁骑什么马、带什么兵 --
  const OWN = 'guanyu zhangfei zhaoyun machao huangzhong liubei zhugeliang caocao xiahoudun zhangliao simayi dianwei lubu'.split(' ');
  const AS = { weiyan: 'zhangliao', jiangwei: 'zhaoyun', madai: 'machao', guanping: 'zhaoyun', zhoucang: 'dianwei', yanyan: 'huangzhong', wangping: 'caocao', pangtong: 'simayi', xushu: 'liubei', fazheng: 'simayi', huojun: 'xiahoudun', shamoke: 'dianwei', wuyi: 'zhangfei', sunquan: 'caocao', severus: 'xiahoudun', ardashir: 'zhangliao', gogukcheon: 'xiahoudun', yamatotakeru: 'lubu', karikala: 'machao', fionn: 'machao', kebineng: 'zhangliao', huvishka: 'caocao', fanshiman: 'lubu', gadarat: 'zhangliao', amgoka: 'simayi', sakara: 'machao', eulpaso: 'liubei' };   // 战场上借谁的身形（legion.js）
  const kindOf = x => { let t = ''; try { t = SG.BattleRT && SG.BattleRT.troopOf ? SG.BattleRT.troopOf(x) : ''; } catch (e) { /* 没有兵种 */ } return /^(horse|spear|shield|bow)$/.test(t) ? t : x.war >= 75 ? 'horse' : 'spear'; };
  function bodyOf(x) {
    const w = SG.PaintChar && SG.PaintChar.WHO ? SG.PaintChar.WHO[x.name] : ''; if (w) { if (OWN.includes(w)) return w; if (AS[w]) return AS[w]; }
    let b = 'caocao'; try { b = SG.RTK.calling({ zh: x.name, war: x.war | 0, intel: x.intel | 0, sex: x.sex === 'f' || x.female ? 'f' : 'm', troop: kindOf(x) }).body; } catch (e) { /* 没有战场的表 */ } return OWN.includes(b) ? b : 'zhangliao';
  }
  // 一支队伍：[{ k 画, b 在队头后面多远, l 偏左偏右, r 第几个将的人 }]。主将在前，各将领着自己的兵，车在后
  function column(gens, o) {
    o = o || {}; const men = gens.reduce((a, x) => a + (x.troops | 0), 0), n = o.n || clamp(Math.round(men / 600), gens.length ? 3 : 0, 30), w = n > 13 ? 3 : 2, U = []; let b = 0, k = 0;
    const at = (kind, back, l, r, big) => U.push({ k: kind, b: back, l, r, big: big || 0, p: hash(kind + k++) });
    gens.forEach((x, i) => {
      const lead = i < 6, kind = kindOf(x); let left = Math.max(lead ? 1 : 0, Math.round(n * (x.troops | 0) / Math.max(1, men))); if (o.lone) left = 0;
      if (lead) { if (i) b += .35; at(bodyOf(x), b, i ? (i & 1 ? .16 : -.16) : 0, i, 1); b += kind === 'horse' ? 1.5 : 1.3; }
      const gap = kind === 'horse' ? 1.3 : .74, side = kind === 'horse' ? .5 : .42;
      while (left > 0) { const m = Math.min(w, left); for (let j = 0; j < m; j++) at(kind, b + hash(i + 'b' + b + j) * .16, (j - (m - 1) / 2) * side * (1 + .12 * hash('l' + b + j)), i); left -= m; b += gap; }
    });
    for (let i = 0; i < (o.ram || 0); i++) { b += 1.1; at('ram', b, 0, -1); b += 1.5; }
    for (let i = 0; i < (o.carts || 0); i++) { b += 1.2; at('cart', b, 0, -1); b += 1.2; if (o.guard) { at('spear', b, -.2, -1); at('spear', b + .1, .24, -1); b += .8; } }
    return { U, long: b, men };
  }
  // 一段一段的大路或航线接成一条：{ P 点, S 这一段是不是水路, D 里程, all }
  function route(land, ids, xy) {
    const P = [], S = [];
    for (let i = 1; i < ids.length; i++) {
      const a = ids[i - 1], b = ids[i], key = Math.min(a, b) + '-' + Math.max(a, b), lane = land.lanes && land.lanes[key], road = land.roads && land.roads[key]; let L = lane || road; L = L && L.length > 1 ? L.map(p => [p[0], p[1]]) : [xy(a), xy(b)];
      const A = xy(a), d0 = Math.hypot(L[0][0] - A[0], L[0][1] - A[1]), d1 = Math.hypot(L[L.length - 1][0] - A[0], L[L.length - 1][1] - A[1]); if (d1 < d0) L.reverse();
      L.forEach((p, j) => { if (P.length && !j && Math.hypot(P[P.length - 1][0] - p[0], P[P.length - 1][1] - p[1]) < .02) return; if (P.length) S.push(!!lane && j > 0); P.push(p); });
    }
    const D = [0]; for (let i = 1; i < P.length; i++) D.push(D[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); return { P, S, D, all: D[D.length - 1] };
  }
  const _s = [0, 0, 0, 0, false];
  function raw(R, s) { const { P, D } = R; s = clamp(s, 0, R.all); let a = 1, b = D.length - 1; while (a < b) { const m = (a + b) >> 1; if (D[m] < s) a = m + 1; else b = m; } const f = (s - D[a - 1]) / (D[a] - D[a - 1] || 1); _s[0] = mix(P[a - 1][0], P[a][0], f); _s[1] = mix(P[a - 1][1], P[a][1], f); _s[4] = R.S[a - 1]; return _s; }
  function spot(R, s) { let q = raw(R, s - .45); const x = q[0], y = q[1]; q = raw(R, s + .45); const u = q[0] - x, v = q[1] - y, l = Math.hypot(u, v) || 1; q = raw(R, s); q[2] = u / l; q[3] = v / l; return q; }

  // ---------------------------------------------------------------- 诸侯的行动：月末记下，月初走一遍 --
  let REC = [], rec = 0, plan = [], hold = new Map(), army = new Map();
  const xyOf = i => { const p = SG.mapPos(G().cities[i]); return [p.x, p.y]; }, sum = L => L.reduce((a, x) => a + (x.troops | 0), 0);
  const ownerOf = c => (hold.has(c.id) ? hold.get(c.id) : c.owner);
  // 己方城池相连的路
  const way = (a, b, f) => { const g = G(); try { const p = g.routeBetween(g.cities[a], g.cities[b], f); if (p && p.length > 1) return p.map(c => (typeof c === 'number' ? c : c.id)); } catch (e) { /* 走直路 */ } return g.cities[a].links.includes(b) ? [a, b] : null; };
  // 君主出征，君主走在最前
  const front = L => { const i = L.findIndex(x => G().isRuler(x)); return i > 0 ? [L[i]].concat(L.filter((x, j) => j !== i)) : L.slice(); };
  function hook() {
    const C = SG.Conquest, M = SG.Commands, A = SG.StrategyAI; if (!C || !M || !A || C._march) return; C._march = true;
    const res = C.autoResolve, app = C.apply, mv = M.move, tr = M.transport;
    C.autoResolve = function (s) { if (rec) try { s._was = { a: sum(s.atk), d: sum(s.def) }; } catch (e) { /* 只是画面 */ } return res.apply(this, arguments); };
    C.apply = function (s) {
      let r = null; if (rec) try { r = { k: 'war', from: s.src.id, to: s.target.id, f: s.attacker, d: s.target.owner, gens: s.atk.slice(), def: s.def.slice(), was: s._was || { a: sum(s.atk), d: sum(s.def) }, at: s.def.map(x => x.city) }; } catch (e) { r = null; }
      const out = app.apply(this, arguments);
      if (r) try { r.won = !!s.attackerWon; r.left = { a: sum(r.gens), d: sum(r.def) }; const e = r.def.find((x, i) => x.city !== r.at[i] && !x.dead && x.faction === r.d); r.back = e ? e.city : -1; r.gens = front(r.gens); r.col = column(r.gens.map((x, i) => ({ name: x.name, war: x.war, intel: x.intel, sex: x.sex, arm: x.arm, troops: Math.max(1, x.troops) })), { n: clamp(Math.round(r.was.a / 600), 3, 24), ram: r.def.length && r.was.a > 4000 ? 1 : 0, carts: 1 }); REC.push(r); } catch (e) { /* 只是画面 */ }
      return out;
    };
    M.move = function (x, to) { const a = x && x.city; const out = mv.apply(this, arguments); if (rec) try { if (x.city === to.id && a !== to.id) { let r = REC.find(q => q.k === 'move' && q.from === a && q.to === to.id && q.f === x.faction); if (!r) REC.push(r = { k: 'move', from: a, to: to.id, f: x.faction, gens: [] }); r.gens.push(x); } } catch (e) { /* 只是画面 */ } return out; };
    M.transport = function (from, to) { const out = tr.apply(this, arguments); if (rec) try { REC.push({ k: 'van', from: from.id, to: to.id, f: from.owner, gens: [] }); } catch (e) { /* 只是画面 */ } return out; };
    const run = A.runAI, chk = A.recheckBattle; A.runAI = function () { clear(); return watch(() => run.apply(this, arguments)); }; A.recheckBattle = function () { return watch(() => chk.apply(this, arguments)); };
  }
  function watch(fn) { rec++; try { return fn(); } finally { if (!--rec) choose(); } }
  // 挑出要走的：仗都走（离我方近的在前，至多八场），调动与输送至多七支；没挑上的，旗当场就换
  function choose() {
    const g = G(); if (!g || !REC.length) return; const mine = g.cities.filter(c => c.owner === g.player).map(c => xyOf(c.id)), far = r => { const p = xyOf(r.to); return mine.reduce((d, q) => Math.min(d, Math.hypot(p[0] - q[0], p[1] - q[1])), 1e9); };
    const L = REC.map(r => { r.far = r.far === undefined ? far(r) : r.far; r.path = r.path || (r.k === 'war' ? [r.from, r.to] : way(r.from, r.to, r.f)); return r; }).filter(r => r.path), near = (a, b) => a.far - b.far;
    plan = L.filter(r => r.k === 'war').sort(near).slice(0, 8).concat(L.filter(r => r.k === 'move' && sum(r.gens) >= 1500).sort(near).slice(0, 5), L.filter(r => r.k === 'van').sort(near).slice(0, 2));
    hold.clear(); const wars = plan.filter(r => r.k === 'war' && r.won).sort((a, b) => REC.indexOf(a) - REC.indexOf(b)); for (const r of wars) { if (!hold.has(r.to)) hold.set(r.to, r.d); r.last = !wars.some(q => q !== r && q.to === r.to && REC.indexOf(q) > REC.indexOf(r)); }
  }
  // 城头的旗与城名旁的小旗一起换
  function fly(ids) { if (SG.PaintMap && SG.PaintMap.owners && G()) SG.PaintMap.owners(G()); const S = SG.Game && SG.Game.strategy; if (S && S.labels && G()) for (const id of ids) { const l = S.labels.get(id); if (l) S.renderLabel(id, l); } }
  function flip(r) { if (!hold.has(r.to)) return; if (r.last) hold.delete(r.to); else hold.set(r.to, r.f); fly([r.to]); }
  let playing = false; const play = () => { playing = plan.length > 0 && calm() < 2; if (!playing) letGo(); };
  const letGo = () => { plan = []; REC = []; if (hold.size) { const ids = [...hold.keys()]; hold.clear(); fly(ids); } };
  function clear() { playing = false; REC = []; letGo(); for (const a of [...army.values()]) kill(a); army.clear(); }
  // 减少动态：1 = 短一些，2 = 不重演
  const calm = () => { const U = SG.UISettings, v = U && U.motionLevel ? U.motionLevel() : 'full'; return v === 'off' ? 2 : v === 'lite' ? 1 : 0; };

  SG.MarchMap = { column, route, spot, bodyOf, kindOf, ownerOf, watch, play, clear, get plan() { return plan; }, get rec() { return REC; }, get armies() { return army; }, OWN, AS };
  hook(); if (typeof document === 'undefined' || typeof THREE === 'undefined' || !SG.Land) return;

  // ---------------------------------------------------------------- 画 --
  const F = 8, GF = 6, MAX = 640, BUF = new Float32Array(MAX * 16), UPX = .0125, FLAGS = 40; let at = null, ag = null, tex = null, wait = null, mesh = null, flags = null, map = null, now = 0, last = 0, nid = 0, asked = false, game = null;
  const load = () => wait || (wait = (async () => {
    const L = SG.Land; await Promise.all([L.file('march'), L.file('march-g')]); const o = { alpha: true }, t = {}; await Promise.all([['tA', 'march', o], ['dA', 'march-d', 0], ['tB', 'march-g', o], ['dB', 'march-g-d', 0]].map(async ([k, n, q]) => { t[k] = await L.picture(n, q || undefined); }));
    at = L.store['march-at']; ag = L.store['march-g-at']; tex = t; return t;
  })().catch(e => { wait = null; console.warn('march: ' + (e && e.message)); return null; }));
  function figures(group) {
    const { shader, BLEND } = SG.Land, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
    const ib = new THREE.InstancedInterleavedBuffer(BUF, 16, 1); ib.setUsage(THREE.DynamicDrawUsage); ['at', 'rc', 'op', 'tn'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(ib, 4, i * 4))); g.instanceCount = 0;
    const m = new THREE.Mesh(g, shader(`
attribute vec4 at, rc, op, tn; varying vec2 vUv, vQ; varying vec4 vT; varying float vA; varying vec3 vW;
void main() {
  float s = step( 9.5, tn.w ); vUv = ( rc.xy + vec2( position.x, 1.0 - position.y ) * rc.zw ) / vec2( 2048.0, mix( ${at.h.toFixed(1)}, ${ag.h.toFixed(1)}, s ) ); vT = tn; vA = op.x; vQ = position.xy;
  vec3 R = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ), V = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] );
  vW = at.xyz + at.w * ( ( position.x * rc.z - op.z ) * op.y * R + ( op.w - ( 1.0 - position.y ) * rc.w ) * V );
  gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 ); gl_Position.z -= 0.003 * gl_Position.w;
}`, `
uniform sampler2D tA, tB, dA, dB; varying vec2 vUv, vQ; varying vec4 vT; varying float vA; varying vec3 vW;
void main() {
  if ( vT.w > 19.5 ) {   // 尘土：一团一团翻着的黄土，不用图
    vec2 u = vQ - 0.5; float n1 = texture2D( lZ, vQ * 0.10 + vT.xy ).r, n2 = texture2D( lZ, vQ * 0.27 + vT.yx * 1.7 ).g, k = smoothstep( 0.98, 0.12, length( u * vec2( 2.0, 2.2 ) ) + ( n1 - 0.5 ) * 0.95 + ( n2 - 0.5 ) * 0.45 );
    vec3 g = mix( vec3( 0.60, 0.50, 0.36 ), vec3( 0.93, 0.87, 0.74 ), clamp( vQ.y * 0.75 + ( n2 - 0.4 ) * 0.9, 0.0, 1.0 ) ); gl_FragColor = vec4( pmDim( g * pmTint, pmG( vW ) ), 1.0 ) * k * vA; return;
  }
  vec4 c, a = texture2D( tA, vUv ), b = texture2D( tB, vUv ); float d, p = texture2D( dA, vUv ).r, q = texture2D( dB, vUv ).r, s = step( 9.5, vT.w ), up = vT.w - 10.0 * s; c = mix( a, b, s ); d = mix( p, q, s );
  vec3 e = c.rgb / max( c.a, 0.004 ); e = mix( e, pow( e, vec3( 0.72 ) ), smoothstep( 0.03, 0.16, dot( e, vec3( 0.34 ) ) ) ) * 1.10 + d * vT.rgb * 1.22;   // 画里的光比战场上亮些
  c.rgb = min( e * ( 1.0 + 0.28 * up ), vec3( 1.0 ) ) * c.a;
  c.rgb = pmDim( c.rgb * pmTint, pmG( vW ) ); gl_FragColor = c * vA;
}`, Object.assign({}, BLEND), { tA: { value: tex.tA }, dA: { value: tex.dA }, tB: { value: tex.tB }, dB: { value: tex.dB } }));
    m.name = 'PmMarch'; m.frustumCulled = false; m.renderOrder = 6.3; m.userData.ib = ib; group.add(m); return m;
  }
  // 路上的一道墨：按势力的颜色，一笔扫到目的地，队伍走过就淡去
  function stroke(R, col) {
    const n = Math.max(8, Math.ceil(R.all / .4)), p = new Float32Array((n + 1) * 6), q = new Float32Array((n + 1) * 4), ix = [];
    for (let i = 0; i <= n; i++) { const s = R.all * i / n, [x, y, u, v] = spot(R, s), w = .56 * (.72 + .28 * Math.sin(i * .37 + 1)) * Math.min(1, .35 + s / 1.6); for (let j = 0; j < 2; j++) { const e = j ? 1 : -1, X = x - v * w * e, Y = y + u * w * e, o = i * 2 + j; p[o * 3] = X; p[o * 3 + 1] = Math.max(.12, map.surfaceY(X, Y)) + .07; p[o * 3 + 2] = -Y; q[o * 2] = s; q[o * 2 + 1] = e; } if (i) { const a = i * 2 - 2; ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('q', new THREE.BufferAttribute(q, 2)); g.setIndex(ix); const { shader, BLEND } = SG.Land;
    const m = new THREE.Mesh(g, shader('attribute vec2 q; varying vec2 vQ; varying vec3 vW; void main() { vQ = q; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); gl_Position.z -= 0.0012 * gl_Position.w; }', `
uniform vec4 k; uniform vec3 col; varying vec2 vQ; varying vec3 vW;
void main() {
  float s = vQ.x, e = abs( vQ.y ), n = texture2D( lZ, vec2( s * 0.012, vQ.y * 0.13 + 0.31 ) ).r, f = texture2D( lZ, vec2( s * 0.075, vQ.y * 0.21 + 0.7 ) ).g;
  // 干笔：顺着笔势一丝一丝的飞白，两边毛
  float h = texture2D( lZ, vec2( s * 0.0045 + 0.2, vQ.y * 0.34 ) ).b, body = smoothstep( 1.0, 0.52, e + ( f - 0.5 ) * 1.1 ), dry = mix( 0.80, smoothstep( 0.36, 0.60, h * 0.65 + n * 0.35 ), smoothstep( 0.05, 0.85, e ) * 0.9 );
  float a = body * dry * smoothstep( k.x + 0.1, k.x - 1.3 - 1.2 * n, s ) * smoothstep( k.y - 1.6, k.y + 0.6, s ) * k.z;
  if ( a < 0.004 ) discard;
  float w = smoothstep( 0.72, 1.0, sin( s * 0.9 - pmT * 3.2 ) ) * ( 1.0 - e );
  vec3 c = mix( mix( col, vec3( 0.10, 0.09, 0.08 ), 0.55 ), col * 0.92 + 0.04, smoothstep( 0.9, 0.1, e + ( h - 0.5 ) * 0.9 ) ) + w * 0.16 * vec3( 1.0, 0.86, 0.55 );
  gl_FragColor = vec4( pmDim( c * pmTint, pmG( vW ) ), 1.0 ) * a;
}`, Object.assign({}, BLEND), { k: { value: new THREE.Vector4(0, -9, 0, 0) }, col: { value: col } }));
    m.name = 'PmRoute'; m.frustumCulled = false; m.renderOrder = 5.4; return m;
  }

  // ---------------------------------------------------------------- 一支队伍 --
  const facOf = f => (f >= 0 && G() ? G().factions[f] : null), colOf = f => { const x = facOf(f), c = SG.Gfx.color(x ? x.color : '#8f8a78'); return { r: c.r, g: c.g, b: c.b }; };
  function add(o) {   // { path, f, gens, kind, col 队伍, s 战事, t0 晚多久出发, ink }
    const R = route(map.land, o.path, xyOf), a = Object.assign({ id: 'a' + nid++, R, c: colOf(o.f), ch: SG.PaintMap.charOf(facOf(o.f), G()), at: 0, w: 0, r0: Math.min(R.all * .3, girth(o.path[0])), r1: Math.min(R.all * .3, girth(o.path[o.path.length - 1])), q: [], fast: 1, t0: 0, al: 1, lost: 0, back: 1, dirs: [] }, o); a.men = o.men === undefined ? a.col.men : o.men; a.at = a.r0 * .5; a.k = mix(.80, 1, smooth(6, 13, R.all)); fit(a);
    if (o.ink) { a.rib = stroke(R, new THREE.Color(a.c.r, a.c.g, a.c.b)); map.root && SG.PaintMap.group.add(a.rib); a.ink = 0; } army.set(a.id, a); return a;
  }
  // 路短的，队伍也短些：不让队尾还在城里、队头已到城下
  function fit(a) { const room = Math.max(2.6, (a.R.all - a.r0 - a.r1) * 1.05), c = a.col; if (c.long <= room) return; const k = Math.max(.5, room / c.long), U = []; let cut = room / k; for (const u of c.U) { if (u.b > cut && !u.big && !/ram|cart/.test(u.k)) continue; U.push(Object.assign({}, u, { b: Math.min(u.b, cut + (u.k === 'ram' ? .9 : u.k === 'cart' ? 2.6 : 0)) * Math.max(k, .82) })); } a.col = { U, long: Math.min(c.long, cut + 2.6) * Math.max(k, .82), men: c.men }; }
  // 邻城就在眼前时，出发那座城的旗跟着队伍走（不然正好挡住这段短路）
  const took = new Set(), carry = (a, on) => { if (on === took.has(a.from)) return; if (on) took.add(a.from); else took.delete(a.from); if (SG.PaintMap.owners && G()) SG.PaintMap.owners(G()); };
  function kill(a) { if (a.dead) return; a.dead = 1; army.delete(a.id); if (a.near) carry(a, false); if (a.rib) { if (a.rib.parent) a.rib.parent.remove(a.rib); a.rib.geometry.dispose(); a.rib.material.dispose(); a.rib = null; } const Q = a.q; a.q = []; for (const q of Q) if (q.res) q.res(); }
  const then = (a, q) => { q.t = 0; a.q.push(q); return a; }, walk = (a, to, sec, o) => then(a, Object.assign({ to, sec }, o)), end = a => new Promise(r => then(a, { res: r, sec: 0 }));
  // 城有多大：队伍在城墙外现身，也停在城墙外
  const girth = id => { const t = SG.PaintMap.townOf && SG.PaintMap.townOf(id); return t && t.size ? t.size * 1.02 : 1.5; };
  const gate = a => Math.max(a.R.all * .5, a.R.all - a.r1 - (a.dn || a.s && a.s.def && a.s.def.length ? mix(.7, 1.9, smooth(7, 13, a.R.all)) : .7));
  // 这一步：走到 to、打 fight 秒、或等 sec 秒
  function step(a, dt) {
    if (a.t0 > 0) { a.t0 -= dt; return; } dt *= a.fast; a.v = 0; if (a.rib) { a.ink += dt * Math.max(9, a.R.all / 1.1); }
    const q = a.q[0]; if (!q) return; if (!q.t) { q.from = a.at; if (q.on) q.on(); } q.t += dt; const k = q.sec > 0 ? clamp(q.t / q.sec, 0, 1) : 1;
    if (q.to !== undefined) { const e = q.flat ? k : k < .12 ? k * k / .12 / 2 * 1.075 : k > .93 && !q.go ? 1 - (1 - k) * (1 - k) / .07 / 2 * .97 : clamp((k - .06) * 1.075, 0, 1), s = mix(q.from, q.to, clamp(e, 0, 1)); a.v = Math.abs(s - a.at) / Math.max(dt, .001); a.w += Math.min(Math.abs(s - a.at) / 1.05, dt * 1.75 / a.fast ** .5); a.at = s; }
    if (q.fight) { a.war = Math.min(k * 5, (1 - k) * 5, 1); a.w += dt * .6; if (q.lost !== undefined) a.lost = q.lost * smooth(.15, 1, k); if (q.dl !== undefined) a.dl = q.dl * smooth(.15, 1, k); } else a.war = 0;
    if (k >= 1) { a.q.shift(); if (q.ok) q.ok(); if (q.res) q.res(); }
  }
  // 诸侯的一仗：走到城下，打一阵；胜的进城换旗、败的守军退往邻城；没打下来就掉头回去
  function war(r, t0) {
    const T = route(map.land, r.path, xyOf).all, a = add({ path: r.path, f: r.f, gens: r.gens, kind: 'attack', col: r.col, men: r.was.a, t0, ink: 1, to: r.to, from: r.from, foe: r.d, dn: r.def.length ? clamp(Math.round(r.was.d / 900), 2, 9) : 0 }), lost = 1 - r.left.a / Math.max(1, r.was.a);
    walk(a, gate(a), clamp(T / 3.4, 4.5, 11)); if (a.dn) then(a, { sec: 3, fight: 1, lost, dl: 1 - r.left.d / Math.max(1, r.was.d) }); then(a, { sec: 0, ok: () => { a.men = r.left.a; a.war = 0; } });
    if (r.won) { then(a, { sec: 0, ok: () => { flip(r); if (r.back >= 0 && r.left.d > 0 && G().cities[r.to].links.includes(r.back)) { const d = r.def.filter(x => x.troops > 0 && x.faction === r.d), l = add({ path: [r.to, r.back], f: r.d, gens: d, kind: 'flee', col: column(d, {}), to: r.back, from: r.to }); walk(l, l.R.all + l.col.long, clamp(l.R.all / 3, 3, 9), { go: 1 }); then(l, { sec: 0, ok: () => kill(l) }); } } }); walk(a, a.R.all + a.col.long, 2.6 + a.col.long * .22, { go: 1 }); }
    else walk(a, 0, clamp(T / 3, 4, 10), { on: () => { a.back = -1; a.kind = 'home'; }, go: 1 });
    then(a, { sec: 0, ok: () => { flip(r); kill(a); } });
  }
  function trip(r, t0) { const c = r.k === 'van' ? column([], { carts: 2, guard: 1 }) : column(r.gens, {}), a = add({ path: r.path, f: r.f, gens: r.gens, kind: r.k, col: c, t0, to: r.to, from: r.from }); walk(a, a.R.all + c.long, clamp((a.R.all + c.long) / 3, 4, 14), { go: 1 }); then(a, { sec: 0, ok: () => kill(a) }); }

  // 移驻与输送：自己上路，不耽误玩家下别的令。出征与来犯：镜头框住这条路，点一下就快进
  async function go(o) {
    if (!SG.PaintMap.active || !SG.Game.map) return; map = SG.Game.map; if (o.kind !== 'attack') { if (tex && calm() < 2 && o.path.length > 1) trip({ path: o.path, f: o.f, gens: front(o.gens || []), k: o.kind, from: o.path[0], to: o.path[o.path.length - 1] }, 0); return; } letGo(); const R = route(map.land, o.path, xyOf), X = R.P.map(p => p[0]), Y = R.P.map(p => p[1]), w = Math.max(...X) - Math.min(...X), h = Math.max(...Y) - Math.min(...Y), rig = SG.Game.rig, asp = SG.Gfx.camera.aspect || 1.7;
    const D = clamp(Math.max((w + 9) / (.44 * asp), (h + 6) / .42, 28), 28, Math.max(60, rig.maxDist || 60)); rig.focusMap((Math.max(...X) + Math.min(...X)) / 2, (Math.max(...Y) + Math.min(...Y)) / 2, D); if (!tex) await Promise.race([load(), new Promise(r => setTimeout(r, 2500))]); if (!tex) return;
    const g = G(), gens = front(o.gens || []), foe = o.s ? o.s.def || [] : [], c = column(gens, { ram: foe.length && sum(gens) > 3000 ? 1 : 0, carts: clamp(Math.round(sum(gens) / 12000), 1, 2) });
    const a = add({ path: o.path, f: o.f, gens, kind: o.kind, col: c, s: o.s, ink: 1, to: o.path[o.path.length - 1], from: o.path[0] });
    if (a.near = a.R.all < 10) carry(a, true); const k = calm(), sec = (k ? .5 : 1) * clamp(1.6 + a.R.all / 8, 2.6, 5.2), skip = e => { if (e.type === 'keydown' && !/^(Escape|Enter| )$/.test(e.key)) return; a.fast = 9; }; let tip = null; const tt = setTimeout(() => { const H = SG.Shell && SG.Shell.hud; if (H && army.has(a.id)) { tip = document.createElement('div'); tip.className = 'sg-mar-tip'; tip.textContent = '点一下快进'; H.appendChild(tip); } }, 900);
    addEventListener('pointerdown', skip, true); addEventListener('keydown', skip, true);
    try { walk(a, gate(a), sec); let done = false; end(a).then(() => { done = true; }); const t = performance.now(); while (!done && army.has(a.id) && SG.PaintMap.active && performance.now() - t < 12000) await SG.frame(); }
    finally { removeEventListener('pointerdown', skip, true); removeEventListener('keydown', skip, true); clearTimeout(tt); if (tip) tip.remove(); a.fast = 1; }
    a.wait = 1;
  }
  const standing = s => [...army.values()].find(a => a.wait && a.s === s);
  // 打完了：胜的进城，败的掉头回去
  function after(s) { const a = standing(s); if (!a) return; a.wait = 0; if (!map || !SG.PaintMap.active) return kill(a); const left = sum(a.gens); a.lost = clamp(1 - left / Math.max(1, a.men), 0, .9); a.men = left; if (s.attackerWon) walk(a, a.R.all + a.col.long, 2.2 + a.col.long * .2, { go: 1 }); else walk(a, 0, clamp(a.R.all / 3, 3, 8), { on: () => { a.back = -1; a.kind = 'home'; }, go: 1 }); then(a, { sec: 0, ok: () => kill(a) }); }

  // ---------------------------------------------------------------- 巡逻：兵多的城派小队在大路上来回走 --
  let pats = new Map(), pkey = '';
  function patrols() {
    const g = G(); if (!g || !map) return; const k = g.monthIndex + '|' + g.cities.map(c => c.owner).join(); if (k === pkey) return; pkey = k; const L = [];
    for (const key in map.land.roads) { const [a, b] = key.split('-').map(Number), A = g.cities[a], B = g.cities[b]; if (!A || !B || (map.land.lanes && map.land.lanes[key])) continue; const same = A.owner >= 0 && A.owner === B.owner, me = !same && B.owner >= 0 && (A.owner < 0 || g.troopsIn(B) > g.troopsIn(A)) ? B : A, f = me.owner; if (f < 0 || g.troopsIn(me) < 2500) continue; L.push({ key, id: key + '|' + f + '|' + me.id + (same ? '=' : ''), f, me, to: me === A ? B : A, same, r: hash(key + 'patrol') - (f === g.player ? .35 : 0) }); }
    L.sort((a, b) => a.r - b.r); const seen = new Set(), at = new Map(), out = new Map(); for (const p of L) { if (out.size >= (map.cities.size > 60 ? 44 : 20)) break; if ((at.get(p.me.id) || 0) >= 1) continue; at.set(p.me.id, 1); seen.add(p.id); out.set(p.id, pats.get(p.id) || make(p)); } pats = out;
  }
  function make(p) { const R = route(map.land, [p.me.id, p.to.id], xyOf), h = hash(p.id), n = 3 + Math.floor(h * 3), U = [{ k: 'horse', b: 0, l: 0, p: .1 }]; for (let i = 0; i < n; i++) U.push({ k: h > .5 ? 'spear' : i & 1 ? 'bow' : 'shield', b: 1.25 + (i >> 1) * .74, l: n - (i & ~1) < 2 ? 0 : i & 1 ? .22 : -.22, p: hash(p.id + i) }); return { id: p.id, road: p.key, pat: 1, R, f: p.f, c: colOf(p.f), ch: SG.PaintMap.charOf(facOf(p.f), G()), col: { U, long: 3 }, far: p.same ? R.all : R.all * .44, v: .52 + h * .14, s0: h * 90, kind: 'patrol', from: p.me.id, to: p.to.id, gens: [], dirs: [], back: 1 }; }

  // ---------------------------------------------------------------- 每帧 --
  const L = [], seen = []; let boats = [], hov = null;
  function frame(o) {   // { map, group, t, D, fog, on, ry 镜头转了多少, m 立体, war, cam, sm }
    map = o.map; const n1 = performance.now(), dt = clamp((n1 - last) / 1000, 0, .4); last = n1; now = o.t; if (game !== G()) { if (game) { clear(); pats.clear(); pkey = ''; } game = G(); }      // 读了别的进度：旧局的队伍都撤了
    L.length = 0; seen.length = 0; boats = [];
    if (!tex) { if (!asked) { asked = true; setTimeout(load, 900); } return hide(); } if (!mesh) { mesh = figures(o.group); const z = []; for (let i = 0; i < FLAGS; i++) z.push({ x: 0, y: 0, z: 0, s: 0 }); flags = SG.PaintMap.kit.flagMesh(z); flags.name = 'PmMarchFlags'; flags.renderOrder = 7.1; o.group.add(flags); }
    if (playing && !(SG.UI.anyModal && SG.UI.anyModal())) { playing = false; let t = .3; for (const r of plan) { if (r.k === 'war') war(r, t); else trip(r, t + .8); t += r.k === 'war' ? .7 : .35; } plan = []; REC = []; }
    const vis = 1 - smooth(0, .2, o.war); if (vis <= 0) { for (const a of army.values()) step(a, dt); return hide(); }
    const p = innerHeight / (.611 * o.D), K = clamp(17 / p, 1, 2.3), KG = clamp(20 / p, 1, 4.2), thin = smooth(5, 7.5, p), cs = Math.cos(o.ry), sn = Math.sin(o.ry), fl = []; let nf = 0;
    const sprite = (k, x, y, w, al, u, v, ph, c, big, a, i) => {
      // 朝哪边：镜头里往右 / 往远，五张画加左右翻；差得不多时不换，免得来回跳
      const r = u * cs - v * sn, f = u * sn + v * cs, g = Math.atan2(r, f), q = a.dirs[i]; let e = q; if (q === undefined || Math.abs(Math.atan2(Math.sin(g - q * PI / 4), Math.cos(g - q * PI / 4))) > .56) e = a.dirs[i] = Math.round(g / (PI / 4));
      e = ((e + 4) % 8 + 8) % 8 - 4; const d = Math.min(4, Math.abs(e)), G1 = ag.at[k], A = (G1 || at.at[k]), n = G1 ? GF : F, z = A[d * n + (Math.floor(ph * n) % n + n) % n]; if (!z || L.length >= MAX) return;
      const h = Math.max(.12, map.surfaceY(x, y)) + .03; L.push({ x, y, h, w: w * UPX * (k === 'ram' || k === 'cart' ? 1.12 : 1), z, al, fl: e < 0 ? -1 : 1, c, s: G1 ? 10 : 0, up: a === hov ? 1 : 0, d: 0 });
    };
    const PF = [0, 0, 80, 64, 40, 46], puff = (x, y, h, w, al, sd) => { if (L.length < MAX && al > .01) L.push({ x, y, h: h0(x, y) + h, w: w / 80, z: PF, al, fl: 1, c: { r: sd % 1, g: (sd * 3.7) % 1, b: 0 }, s: 20, up: 0, d: 0 }); };
    const flag = (x, y, s, al, a) => { if (nf < FLAGS) fl[nf++] = [x, Math.max(.12, map.surfaceY(x, y)), y, s * al, a]; };
    // 队伍（它走的大路上，巡逻的小队先让开）
    const busyRoad = new Set(); for (const a of army.values()) if (!(a.t0 > 1)) for (let i = 1; i < a.path.length; i++) busyRoad.add(Math.min(a.path[i - 1], a.path[i]) + '-' + Math.max(a.path[i - 1], a.path[i]));
    for (const a of [...army.values()]) {
      step(a, dt); if (!army.has(a.id)) continue;
      const T = a.R.all, U = a.col.U, n = U.length, keep = n - Math.round((a.lost || 0) * (n - 1) * .85), box = []; if (a.rib) { const k = a.rib.material.uniforms.k.value, tail = a.back < 0 ? 1e4 : a.at - a.col.long * K; k.x = Math.min(a.ink, T + 3); k.y = a.back < 0 ? Math.max(0, k.y + dt * 14) : a.wait ? k.y + dt * 6 : tail - 1; k.z = (a.s ? .74 : .5) * a.al * vis * (a.t0 > 0 ? 0 : 1); a.rib.visible = k.z > .01 && k.y < T; a.rib.material.depthTest = o.m > 0; }
      if (a.t0 > 0) continue; let shown = 0, bn = 0; const kg = KG * a.k, K1 = K * a.k;
      for (let i = 0; i < n; i++) {
        const u = U[i], s = a.at - u.b * K, big = u.big; if (s < -.2 || s > T + .1) continue; if (!big && i && hash(a.id + i) * n > keep) continue; const q = spot(a.R, s), sea = q[4]; let x = q[0], y = q[1], vx = q[2] * a.back, vy = q[3] * a.back, al = a.al * vis * smooth(a.r0 * .55, a.r0 * 1.05, s) * (1 - smooth(T - a.r1 * .95, T - a.r1 * .5, s)) * o.fog(x, y, big ? 4 : 2); if (al < .02 || !o.on(x, y, 2)) continue;
        if (sea) { if (i % 5 === 0) { boats.push([x, y, vx, vy, al, i]); if (!i) flag(x, y, .8 * kg, al, a); box.push(x, y); } continue; }
        if (!big) { al *= thin; if (al < .02) continue; } const l = u.l * K; x += -q[3] * l; y += q[2] * l; let ph = a.w + u.p;
        if (a.war && !big) { const j = smooth(5 * K, .5, u.b * K); x += Math.sin(o.t * 5 + i * 2) * .10 * j * a.war + q[2] * .3 * j * a.war; y += Math.cos(o.t * 4.3 + i) * .08 * j * a.war + q[3] * .3 * j * a.war; ph += o.t * 1.2 * j * a.war; } else if (a.v < .05) ph = u.p * .06 + .02;
        sprite(u.k, x, y, big ? 1.32 * kg : K1, al, vx, vy, ph, a.c, big, a, i); box.push(x, y); shown++; if (big && !bn) { bn = 1; const rr = Math.abs(q[2] * cs - q[3] * sn), e = .5 * kg * a.back * (.3 + .7 * rr), d = .62 * kg * (1 - rr); flag(x - q[2] * e + cs * d, y - q[3] * e - sn * d, .80 * kg, al, a); }
        if (a.v > .4 && i % 4 === 3 && u.b > 1) { const f = (o.t * .9 + u.p) % 1; puff(x - vx * (.3 + f * .8), y - vy * (.3 + f * .8), .05 + f * .3, (.55 + f * 1.0) * K, Math.sin(f * PI) * .34 * al, u.p + i * .13); }
      }
      if (a.war > 0) brawl(a, T, K, o, sprite, puff);
      if (box.length) seen.push({ a, box });
    }
    // 巡逻
    if (o.sm > 0) { patrols(); const host = []; for (const a of army.values()) if (a.t0 <= 0) for (const k of [0, .5, 1]) host.push([...raw(a.R, clamp(a.at - a.col.long * k, 0, a.R.all))]); for (const a of pats.values()) {
      const T = a.R.all, P = a.far * 2, s1 = o.t * a.v + a.s0, h = ((s1 % P) + P) % P, q0 = raw(a.R, h > a.far ? P - h : h); if (!o.on(q0[0], q0[1], 5)) continue; const box = [], away = busyRoad.has(a.road) || host.some(z => (z[0] - q0[0]) ** 2 + (z[1] - q0[1]) ** 2 < 16); a.al = clamp((a.al === undefined ? 1 : a.al) + (away ? -dt : dt) * 1.4, 0, 1); if (a.al <= 0) continue;
      a.col.U.forEach((u, i) => { const e = (((s1 - u.b) % P) + P) % P, bk = e > a.far, s = bk ? P - e : e, q = spot(a.R, s), g = bk ? -1 : 1, x = q[0] - q[3] * u.l * g, y = q[1] + q[2] * u.l * g, al = a.al * vis * o.sm * (i ? thin : 1) * smooth(.9, 2.1, s) * (a.far < T ? 1 : 1 - smooth(T - 2.1, T - .9, s)) * o.fog(x, y, 2); if (al < .02) return; sprite(u.k, x, y, i ? 1 : 1.08, al, q[2] * g, q[3] * g, s1 / 1.05 + u.p, a.c, 0, a, i); box.push(x, y); if (!i) flag(x - q[2] * .3 * g, y - q[3] * .3 * g, .55, al, a); }); if (box.length) seen.push({ a, box });
    } }
    const C = o.cam; for (const l of L) l.d = C[2] * l.x + C[6] * l.h - C[10] * l.y; L.sort((a, b) => a.d - b.d);
    L.forEach((l, i) => { const b = i * 16, z = l.z; BUF[b] = l.x; BUF[b + 1] = l.h; BUF[b + 2] = -l.y; BUF[b + 3] = l.w; BUF[b + 4] = z[0]; BUF[b + 5] = z[1]; BUF[b + 6] = z[2]; BUF[b + 7] = z[3]; BUF[b + 8] = l.al; BUF[b + 9] = l.fl; BUF[b + 10] = z[4]; BUF[b + 11] = z[5]; BUF[b + 12] = l.c.r; BUF[b + 13] = l.c.g; BUF[b + 14] = l.c.b; BUF[b + 15] = l.s + l.up; });
    mesh.visible = L.length > 0; mesh.geometry.instanceCount = L.length; mesh.userData.ib.needsUpdate = true; mesh.material.depthTest = o.m > 0;
    const A = flags.geometry.attributes.at; for (let i = 0; i < nf; i++) { const f = fl[i], a = f[4]; A.array.set([f[0], f[1], -f[2], f[3]], i * 4); if (flags.userData['k' + i] !== a.id + a.ch) { flags.userData['k' + i] = a.id + a.ch; SG.PaintMap.kit.dye(flags, i, a.c, a.ch); } } flags.geometry.instanceCount = nf; flags.visible = nf > 0; A.needsUpdate = true; flags.material.uniforms.a.value = 1; flags.material.depthTest = o.m > 0;
  }
  const h0 = (x, y) => Math.max(.12, map.surfaceY(x, y));
  // 城下的厮杀：守军迎出来，尘土飞扬
  function brawl(a, T, K, o, sprite, puff) {
    const d = facOf(a.foe), c = d ? colOf(a.foe) : { r: .55, g: .53, b: .46 }, n = a.dn || 0, D = a.foes = a.foes || { dirs: [] }, w = a.war;
    for (let i = 0; i < n; i++) { if (hash(a.id + 'd' + i) < (a.dl || 0) * .85) continue; const s = a.at + (.95 + (i % 3) * .1 + (i / 3 | 0) * .7) * K, q = spot(a.R, Math.min(T, s)), l = ((i % 3) - 1) * .46 * K, j = Math.sin(o.t * 5.5 + i * 2.4) * .12; sprite(i % 3 === 1 ? 'spear' : 'shield', q[0] - q[3] * l - q[2] * j, q[1] + q[2] * l - q[3] * j, K, w, -q[2], -q[3], o.t * 1.4 + i * .3, c, 0, D, i); }
    const q = spot(a.R, a.at + .75 * K), x = q[0], y = q[1]; for (let i = 0; i < 9; i++) { const f = (o.t * .7 + i * .111) % 1, g = i * 2.4; puff(x + Math.cos(g) * (.4 + f * .8) * K, y + Math.sin(g) * .5 * K - .1, f * .7 * K, (1.2 + f * 1.7) * K, Math.sin(f * PI) * .50 * w, i * .173); }
  }
  function hide() { if (mesh) mesh.visible = false; if (flags) flags.visible = false; for (const a of army.values()) if (a.rib) a.rib.visible = false; }
  function drop() { for (const a of [...army.values()]) kill(a); army.clear(); pats.clear(); pkey = ''; for (const m of [mesh, flags]) if (m) { if (m.parent) m.parent.remove(m); m.geometry.dispose(); m.material.dispose(); } mesh = flags = null; if (card) { card.remove(); card = null; held = ''; } hov = null; map = null; }

  // ---------------------------------------------------------------- 指着一支队伍：小名片 --
  let card = null, held = '', cut = null; const _p = new THREE.Vector3(), esc = s => SG.esc(String(s == null ? '' : s)), n0 = v => Math.round(v).toLocaleString('en-US');
  const NAME = { spear: '枪兵', shield: '盾兵', bow: '弓兵', horse: '骑兵' }, WHY = { attack: '出征中', move: '移驻中', van: '输送金粮', patrol: '巡逻', flee: '败退', home: '撤兵回城' };
  function pick(x, y) { let best = null, low = 26; for (const e of seen) for (let i = 0; i < e.box.length; i += 2) { _p.set(e.box[i], h0(e.box[i], e.box[i + 1]) + .5, -e.box[i + 1]); const q = SG.Gfx.worldToScreen(_p), d = Math.hypot(x - q.x, (y - q.y) * .8); if (d < low) { low = d; best = { a: e.a, x: q.x, y: q.y }; } } return best; }
  // 名片上的小人：从图集里剪下来，染成他主君的颜色
  function pic(k, c, id) { const cv = document.createElement('canvas'), z = at.at[k][2 * F + 1]; cv.width = z[2]; cv.height = z[3]; cut = cut || Promise.all(['march', 'march-d'].map(n => SG.Land.bitmap(n))); cut.then(([m, d]) => { const x = cv.getContext('2d'), w = z[2], h = z[3]; x.drawImage(d, z[0] / 2, z[1] / 2, w / 2, h / 2, 0, 0, w, h); const D = x.getImageData(0, 0, w, h).data.slice(); x.clearRect(0, 0, w, h); x.drawImage(m, z[0], z[1], w, h, 0, 0, w, h); const I = x.getImageData(0, 0, w, h), P = I.data; for (let i = 0; i < P.length; i += 4) { P[i] += D[i] * c.r; P[i + 1] += D[i] * c.g; P[i + 2] += D[i] * c.b; } x.putImageData(I, 0, 0); }).catch(() => {}); cv.className = 'mar-pic'; cv.dataset.k = id; return cv; }
  function face(a) {
    const g = G(), f = facOf(a.f), x = a.gens[0], C = i => g.cities[i], by = {}; for (const y of a.gens) { const k = kindOf(y); by[k] = (by[k] || 0) + (y.troops | 0); }
    const el = document.createElement('div'); el.innerHTML = '<div class="sg-cc-h"><i class="sg-cc-flag" style="--fc:' + (f ? f.color : '#8f8a78') + '" lang="zh" data-no-i18n>' + esc(a.ch) + '</i><div><b class="sg-cc-n">' + esc(x ? x.name : f ? f.name : '') + '</b><small class="sg-cc-lv mar-' + a.kind + '">' + WHY[a.kind] + '</small></div></div>' +
      '<div class="mar-way"><b>' + esc(C(a.from).name) + '</b><i class="gr-arrow"></i><b>' + esc(C(a.to).name) + '</b></div>' + (a.gens.length > 1 ? '<div class="mar-face">' + a.gens.slice(1, 7).map(y => '<span>' + SG.UI.frame(y, { size: 40, round: true }) + '</span>').join('') + (a.gens.length > 7 ? '<b class="sg-num">+' + (a.gens.length - 7) + '</b>' : '') + '</div>' : '') +
      '<div class="mar-men">' + Object.keys(by).filter(k => by[k] > 0).sort((p, q) => by[q] - by[p]).map(k => '<span data-k="' + k + '"><span><small>' + NAME[k] + '</small><b class="sg-num">' + n0(by[k]) + '</b></span></span>').join('') + (a.kind === 'van' ? '<span data-k="cart"></span>' : a.pat ? '<span data-k="horse"></span><span data-k="' + a.col.U[1].k + '"></span>' : '') + '</div>';
    if (x && el.querySelector('.sg-cc-h')) el.querySelector('.sg-cc-h').insertAdjacentHTML('beforeend', '<span class="mar-lead">' + SG.UI.frame(x, { size: 58, round: true }) + '</span>'); for (const s of el.querySelectorAll('.mar-men > [data-k]')) s.insertBefore(pic(s.dataset.k, a.c, a.id), s.firstChild); return el;
  }
  function show(e) {
    const H = SG.Shell && SG.Shell.hud; if (!e || !H || !H.isConnected || (SG.UI.anyModal && SG.UI.anyModal())) { if (held && card) { card.classList.remove('is-on'); held = ''; } return; } if (!card) { card = document.createElement('div'); card.className = 'sg-cc sg-mar'; card.setAttribute('aria-hidden', 'true'); } if (card.parentNode !== H) H.appendChild(card);
    const k = e.a.id + e.a.kind + Math.round(e.a.men || 0); if (held !== k) { held = k; card.textContent = ''; card.appendChild(face(e.a)); card.style.setProperty('--fc', (facOf(e.a.f) || { color: '#8f8a78' }).color); card.classList.add('is-on'); }
    const W = card.offsetWidth, h = card.offsetHeight, E = SG.Shell.el && SG.Shell.el.panel, b = E && E.isConnected ? E.getBoundingClientRect() : null, R = b && b.width && b.left > innerWidth * .5 && getComputedStyle(E).visibility !== 'hidden' ? b.left : innerWidth, x = e.x + 46 + W < R - 8 ? e.x + 46 : e.x - 46 - W, y = clamp(e.y - h * .55, 86, Math.max(86, innerHeight - h - 8)); card.style.transform = 'translate(' + Math.round(clamp(x, 8, innerWidth - W - 8)) + 'px,' + Math.round(y) + 'px)';
  }
  let pin = null, was = false;
  function update(dt, rig, ptr, city) {
    if (!mesh) return; let e = ptr && ptr.on && city < 0 && !rig._dragging && rig.inputEnabled !== false && !(SG.SeaMap && SG.SeaMap.live() && SG.SeaMap.pick(ptr.x, ptr.y)) ? pick(ptr.x, ptr.y) : null;
    if (pin && !e) { if (now - pin.t > 5 || !seen.some(s => s.a === pin.a)) pin = null; else { const s = seen.find(q => q.a === pin.a); _p.set(s.box[0], h0(s.box[0], s.box[1]) + .5, -s.box[1]); const q = SG.Gfx.worldToScreen(_p); e = { a: pin.a, x: q.x, y: q.y }; } } hov = e ? e.a : null; show(e);
  }
  const tap = (x, y) => { const e = pick(x, y); pin = e ? { a: e.a, t: now } : null; return !!e; };
  Object.defineProperties(SG.MarchMap, Object.getOwnPropertyDescriptors({ load, go, after, stand: standing, frame, update, tap, pick, drop, get boats() { return boats; }, bare: id => took.has(id), get ready() { return !!tex; }, get mesh() { return mesh; }, get pats() { return pats; } }));
})();

;
/* ==== js/map-view.js ==== */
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
    // 一趟行军：o = { path 城号, gens, kind, f, s }（js/march-map.js）
    async march(o) {
      if (this.root && SG.MarchMap && SG.MarchMap.go) try { await SG.MarchMap.go(o); } catch (e) { console.error(e); }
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

;
/* ==== js/season-fx.js ==== */
/* 三国志 · 四季：地图上的季节色与天气
 *
 *   SG.SeasonFx.params(month)        → [秋, 冬, 春, 夏]（0–1）：草地、田、树冠的颜色（art.js 地形着色器、map-view.js 树 / 草 / 远景树）
 *   SG.SeasonFx.weatherFor(year, m)  → 'none' | 'petals' | 'rain' | 'leaves' | 'snow'（按年月确定，读档后不变）
 *   SG.SeasonFx.tick(dt, game)       ← game.js 每帧：季节色向当月平滑过渡；地图 / 战场显示时画天气层
 *   SG.SeasonFx.force(kind | null)   测试：固定天气；SG.SeasonFx.forceMonth(m | null) 固定月份
 *
 * 游戏的季节：正月–三月春，四–六月夏，七–九月秋，十–十二月冬（shell.js SEASON）。
 * 天气层是 #app 里 3D 画布之上的一张 2D 画布（不接收指针），水墨笔意：花瓣带淡红描边、雨是斜的淡墨线、
 * 落叶是赤 / 金的叶形带叶脉、雪是柔边的白点（近的大而虚，远的小而淡）。设置「季节粒子」关、界面动效「精简 / 关」或减少动态时不画。
 */
(function () {
  'use strict';
  const SG = window.SG = window.SG || {};

  // 每月的季节色权重 [秋, 冬, 春, 夏]
  const PARAMS = [
    null,
    [0, 0.2, 0.75, 0], [0, 0, 1, 0], [0, 0, 0.7, 0.3],
    [0, 0, 0.3, 0.7], [0, 0, 0, 1], [0.1, 0, 0, 0.95],
    [0.45, 0, 0, 0.5], [0.85, 0, 0, 0.1], [1, 0.1, 0, 0],
    [0.55, 0.55, 0, 0], [0.15, 0.9, 0, 0], [0, 1, 0, 0],
  ];
  // 每月的天气概率 { kind: 权重 }（余下为无天气）
  const WEATHER = [
    null,
    { petals: 0.6 }, { petals: 0.7, rain: 0.15 }, { petals: 0.45, rain: 0.3 },
    { rain: 0.45, petals: 0.15 }, { rain: 0.55 }, { rain: 0.5 },
    { rain: 0.2, leaves: 0.45 }, { leaves: 0.6, rain: 0.15 }, { leaves: 0.7 },
    { snow: 0.6 }, { snow: 0.7 }, { snow: 0.8 },
  ];
  const COUNT = { petals: 48, rain: 150, leaves: 36, snow: 140 };

  function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
  const G = () => SG.G || null;

  let _force = null, _forceMonth = null;
  let _cv = null, _cx = null, _parts = [], _kind = 'none', _want = 'none', _alpha = 0, _shown = false, _key = -1, _offT = 0;
  const _cur = [0, 0, 0, 0];
  let _init = false;

  function monthNow() {
    if (_forceMonth) return _forceMonth;
    const g = G();
    return g && g.month >= 1 && g.month <= 12 ? g.month : 0;
  }
  function allowed() {
    try {
      if (SG.UISettings && SG.UISettings.get('ui.particles') === false) return false;
    } catch (e) { /* 缺省开 */ }
    const M = SG.Motion;
    if (M && (M.reduced || M.level === 'off' || M.level === 'lite')) return false;
    return true;
  }

  function canvas() {
    if (_cv) return _cv;
    const app = document.getElementById('app');
    if (!app) return null;
    _cv = document.createElement('canvas');
    _cv.className = 'sg-weather';
    _cv.setAttribute('aria-hidden', 'true');
    _cv.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:1;opacity:0;transition:opacity .6s ease;';
    app.appendChild(_cv);
    _cx = _cv.getContext('2d');
    return _cv;
  }
  function resize() {
    const cv = _cv; if (!cv) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.max(1, Math.round(cv.clientHeight * dpr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    return dpr;
  }

  // ------------------------------------------------------------ 粒子 --
  function spawn(kind, w, h, r, fresh) {
    const p = { x: r() * w, y: fresh ? r() * h : -20 - r() * h * 0.3, s: 0.6 + r() * 0.8, a: r() * Math.PI * 2, va: (r() - 0.5) * 3, ph: r() * 10, c: 0 };
    if (kind === 'rain') { p.vy = 620 + r() * 260; p.vx = -110 - r() * 40; p.len = 20 + r() * 18; }
    else if (kind === 'snow') { p.vy = 26 + r() * 34; p.vx = -8 + r() * 16; p.s = 0.7 + r() * 1.1; }
    else if (kind === 'petals') { p.vy = 30 + r() * 26; p.vx = 18 + r() * 26; p.c = r() < 0.7 ? 0 : 1; }
    else { p.vy = 38 + r() * 30; p.vx = -20 + r() * 50; p.c = r() < 0.45 ? 0 : r() < 0.75 ? 1 : 2; }
    return p;
  }
  const PETAL = ['#f4b9c7', '#fadbe3'], LEAF = ['#b8432a', '#d9962c', '#9a6a2e'];
  function drawPart(cx, kind, p, k) {
    if (kind === 'rain') {
      cx.strokeStyle = 'rgba(34, 40, 54, .5)';
      cx.lineWidth = 1.4 * k;
      cx.beginPath(); cx.moveTo(p.x, p.y); cx.lineTo(p.x - p.vx / p.vy * p.len * k, p.y - p.len * k); cx.stroke();
      return;
    }
    if (kind === 'snow') {
      // 柔边的雪：远（小）的淡而小，近（大）的大而虚；不描边（描边的白点像撒了一地珠子）
      const near = Math.max(0, p.s - 1.25) / 0.55, r = (1.0 + p.s * 0.75 + near * 1.8) * k, a0 = 0.34 + p.s * 0.26 - near * 0.28;
      const g = cx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 1.7);
      g.addColorStop(0, 'rgba(255, 255, 255, ' + a0.toFixed(2) + ')'); g.addColorStop(0.45, 'rgba(255, 255, 255, ' + (a0 * 0.8).toFixed(2) + ')'); g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      cx.fillStyle = g; cx.beginPath(); cx.arc(p.x, p.y, r * 1.7, 0, Math.PI * 2); cx.fill();
      return;
    }
    cx.save();
    cx.translate(p.x, p.y);
    cx.rotate(p.a);
    const flip = Math.cos(p.ph * 1.7);
    if (kind === 'petals') {
      cx.scale(p.s * k * 1.7, p.s * k * 1.7 * (0.35 + 0.65 * Math.abs(flip)));
      cx.fillStyle = PETAL[p.c];
      cx.strokeStyle = 'rgba(140, 46, 72, .6)';
      cx.lineWidth = 0.7;
      cx.beginPath(); cx.moveTo(0, -5); cx.quadraticCurveTo(4.6, -1.5, 0, 5); cx.quadraticCurveTo(-4.6, -1.5, 0, -5); cx.fill(); cx.stroke();
    } else {
      cx.scale(p.s * k * 2.1, p.s * k * 2.1 * (0.3 + 0.7 * Math.abs(flip)));
      cx.fillStyle = LEAF[p.c];
      cx.strokeStyle = 'rgba(40, 26, 18, .7)';
      cx.lineWidth = 0.6;
      cx.beginPath();
      cx.moveTo(0, -7); cx.quadraticCurveTo(6, -4, 5, 1); cx.quadraticCurveTo(3, 5, 0, 7); cx.quadraticCurveTo(-3, 5, -5, 1); cx.quadraticCurveTo(-6, -4, 0, -7);
      cx.fill(); cx.stroke();
      cx.beginPath(); cx.moveTo(0, -6); cx.lineTo(0, 8); cx.stroke();
    }
    cx.restore();
  }

  // 拉到最远、露出军帐时：天气只落在沙盘上，盘外只零星飘过
  function inTray(T, x, y, asp, off) {
    let d = 9; const q = T.q; for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) & 3], ex = (b[0] - a[0]) * asp, ey = b[1] - a[1]; d = Math.min(d, (ex * (y - a[1]) - ey * (x - a[0]) * asp) / (Math.hypot(ex, ey) || 1)); }
    let t = Math.max(0, Math.min(1, (d + 0.05) / 0.09)); t = t * t * (3 - 2 * t); return 1 - T.w * (1 - off) * (1 - t);
  }

  function step(dt, visible) {
    const cv = canvas(); if (!cv) return;
    const on = visible && _want !== 'none' && allowed() && !(_want === 'snow' && SG.PaintMap && SG.PaintMap.active && SG.PaintMap.balmy);
    if (on !== _shown) { _shown = on; cv.style.opacity = on ? '1' : '0'; _offT = 0; }
    if (!on) {
      // 关掉后再画 0.7 秒（CSS 淡出），然后清空、停画
      _offT += dt;
      if (_offT > 0.7) { if (_parts.length) { _parts = []; _alpha = 0; if (_cx) _cx.clearRect(0, 0, cv.width, cv.height); } return; }
    }
    // 换天气：先淡出旧的再换
    if (_kind !== _want) {
      _alpha = Math.max(0, _alpha - dt * 1.6);
      if (_alpha <= 0) { _kind = _want; _parts = []; }
    } else if (on) _alpha = Math.min(1, _alpha + dt * 0.8);
    const dpr = resize();
    const w = cv.width, h = cv.height, cx = _cx, kind = _kind;
    cx.clearRect(0, 0, w, h);
    if (kind === 'none') return;
    const r = Math.random;
    const area = (w * h) / (dpr * dpr) / (1280 * 720);
    const n = Math.round(COUNT[kind] * Math.max(0.45, Math.min(1.6, area)));
    while (_parts.length < n) _parts.push(spawn(kind, w, h, r, _parts.length < n * 0.9 && _alpha < 0.05));
    if (_parts.length > n) _parts.length = n;
    // 雨天整体压一层淡墨灰，雪天一层冷白薄雾
    const dim = 1 - 0.7 * (SG.Land ? SG.Land.U.pmWar.value : 0);
    if (kind === 'rain' || kind === 'snow') { cx.fillStyle = kind === 'rain' ? 'rgba(52, 60, 76, ' + (0.09 * _alpha * dim).toFixed(3) + ')' : 'rgba(236, 240, 248, ' + (0.08 * _alpha * dim).toFixed(3) + ')'; cx.fillRect(0, 0, w, h); }
    cx.globalAlpha = _alpha;
    const k = dpr, tray = SG.PaintMap && SG.PaintMap.tray ? SG.PaintMap.tray() : null, off = kind === 'rain' ? 0.05 : kind === 'snow' ? 0.14 : 0.40;
    for (let i = 0; i < _parts.length; i++) {
      const p = _parts[i];
      p.ph += dt;
      if (kind === 'petals' || kind === 'leaves') { p.a += p.va * dt; p.x += (p.vx + Math.sin(p.ph * 1.3) * 26) * dt * k; p.y += (p.vy + Math.cos(p.ph * 2.1) * 10) * dt * k; }
      else if (kind === 'snow') { p.x += (p.vx + Math.sin(p.ph * 0.9 + p.s) * 12) * dt * k; p.y += p.vy * p.s * dt * k; }
      else { p.x += p.vx * dt * k; p.y += p.vy * dt * k; }
      if (p.y > h + 20 || p.x < -40 || p.x > w + 40) { _parts[i] = spawn(kind, w, h, r, false); if (kind === 'rain' || kind === 'petals') _parts[i].x = r() * (w + 160) - (kind === 'petals' ? 120 : -40); continue; }
      if (tray) { const a = _alpha * inTray(tray, p.x / w, p.y / h, w / h, off); if (a < 0.02) continue; cx.globalAlpha = a; }
      drawPart(cx, kind, p, k);
    }
    cx.globalAlpha = 1;
  }

  const SeasonFx = {
    PARAMS, WEATHER,
    params(month) { return (PARAMS[month] || [0, 0, 0, 0]).slice(); },
    weatherFor(year, month) {
      const t = WEATHER[month];
      if (!t) return 'none';
      const v = rng((year || 0) * 12 + month + 7)();
      let acc = 0;
      for (const k in t) { acc += t[k]; if (v < acc) return k; }
      return 'none';
    },
    force(kind) { _force = kind || null; _key = -1; },
    forceMonth(m) { _forceMonth = m || null; _key = -1; },
    month: () => monthNow(),
    get current() { return { weather: _want, season: _cur.slice(), shown: _shown }; },
    tick(dt, game) {
      const S = SG.Gfx && SG.Gfx.season;
      const m = monthNow();
      const g = G();
      const key = m ? (g ? g.year * 12 : 0) + m : -1;
      if (key !== _key) { _key = key; _want = _force || (m ? SeasonFx.weatherFor(g ? g.year : 0, m) : 'none'); if (!_init && m) { const t = PARAMS[m]; for (let i = 0; i < 4; i++) _cur[i] = t[i]; _init = true; } }
      if (_force && _want !== _force) _want = _force;
      // 季节色：约 1.5 秒过渡到当月
      const tgt = m ? PARAMS[m] : [0, 0, 0, 0];
      const a = Math.min(1, dt * 1.5);
      for (let i = 0; i < 4; i++) _cur[i] += (tgt[i] - _cur[i]) * a;
      if (S) S.u.value.set(_cur[0], _cur[1], _cur[2], _cur[3]);
      // 地图（战略画面）或战场显示时才画天气
      const map = game && game.map, bv = game && game.battleView;
      const visible = !!(m && ((map && map.root && map.root.visible) || (bv && !bv.disposed)) && !document.documentElement.classList.contains('sg-cityview'));
      step(dt, visible);
    },
  };
  SG.SeasonFx = SeasonFx;
})();

;
/* ==== js/battle-terrain.js ==== */
'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 战场地形（DESIGN-V3 §2）
   战场地形取自城池在世界地图上的真实周边：以城池为中心，在地图坐标中取一个窗口，采样战略地图
   （js/map-view.js 的 MapView.terrainInfo：高度、坡度、群落、河流、湖海、海岸、道路、林地、农田），
   换算为战场地块。窗口按进攻方来向旋转：出发城 → 目标城的方向对准攻方的布阵边（棋盘 x = 0 的西边），
   攻方从那一边进入，本城在 (W − 3, ⌊H / 2⌋)（与 BattleModel 旧版布局相同：城墙 x = W−5 … W−1、
   y = cy−2 … cy+2，三座城门在西、南、北）。
   可复现：结果只取决于 (剧本的世界地图, 城池, 来向)。取样时高度取程序化的 view.height（在主网格同样的格点上、同样的三角形插值），
     而不是渲染出的地表——后者在建图时按各城当时的规模压平城址、在镜头一侧限高，会随游戏状态与建图时机而变。

   棋盘坐标 → 地图坐标：P = C + (x − cx)·s·d + (y − cy)·s·p
     C 城池地图坐标，d 进攻方向（出发城 → 目标城，单位向量），p = (−d.y, d.x)（d 逆时针 90°，
     棋盘不镜像：自西向东进攻时棋盘 x = 地图东、棋盘 y = 地图北），s = 每格 0.5 地图单位（约 10 公里）。

   地块（SG.Terrain 的原有值，规则不变）+ 新增 Water = 8（深水：湖、海；不可通行，规则上等同山岳，
   Defs.terrainCost 的 default 分支已返回 99；外观为水面）。
     湖海占格子一半以上 → 水域；
     河川：取样栅格上河流中心线经过的格子连成四连通的河道（世界地图上宽于约 1.5 格的大河再加横向一格，河宽 ≤ 2）；
       流到城下的河沿城外一圈（护城河）绕城、从城池背后的东边出棋盘；河道在棋盘中间断头时 3 格内接上河、水或棋盘边；
     桥：道路过河处，按转换前的地图判定——桥面横跨河道（两端陆地、两侧是河或水），长 ≤ 2 格，相距 2 格以内不重复架桥；
       城门前的护城河上必有桥（规则为平原，T.bridges）；
     坡度 + 相对城池的高差 → 山岳 / 山丘（山岳不超过陆地的 28%、山丘不超过 40%）；林地 → 森林；道路上的山岳降为山丘（山口）。
   可玩性保证：城外一圈无山无水、城门前通畅；攻方布阵边（x ≤ 1）山岳降为山丘，至少 6 个可布阵格（不足时把水域改为
   浅滩 = 河川，即「登陆」）；从布阵边、以及前 8 个布阵格各自到城门必有通路（按代价最小的路线把山岳改为山丘、
   水域改为浅滩）；被山岭 / 水域整个围住的谷地（≥ 4 格）开出山口。
   渡海进攻（opts.sea = 海路相连，或来向一侧大半是湖海）：攻方在城前的海岸登陆——海路时来向取最近岸的方向
   （每 10° 试一次，近岸与转角加权，可转到背面：T.turned 最大 ±180°）；陆路而来向一侧大半是水时窗口在 ±100° 内转向。
   攻方一侧沿进攻方向压缩（T.kAtt = max(0.3, 所需)），使布阵边落在岸边；压缩到 0.3 仍不够时，海岸以西的海面改为浅滩（'shallows'）。

   公开接口
     SG.BattleTerrain.Water                       = 8（新增的深水地块）
     SG.BattleTerrain.generate(opts) → T | null   opts：{ city（城池对象或 {x, y} 地图坐标）, fromCity | fromDir, sea, W, H, view }
         fromCity：出发城（城池对象或 {x, y}）；fromDir：攻方来自的方位（度数，地图坐标 0 = 东、90 = 北；或向量 {x, y}，
         由城池指向攻方）。都缺省时视为自西而来。view：MapView 实例（缺省 SG.Game.map）；没有已建成的战略地图时返回 null
         （调用方沿用旧的随机地形）。
     SG.BattleTerrain.applyTo(model, setup) → T | null
         用 setup.target / setup.src（sea = SG.linkIsSea(src, target)）生成并写入 model.map / height / burning / castle / terrain；
         返回 null 时什么也不改。
     SG.BattleTerrain.ascii(T, opts?) → string   调试用的字符图（上 = 棋盘 y 大的一侧）。
     SG.BattleTerrain.rawAscii(view, city, opts?) → string   世界地图窗口（北在上、不旋转）的同一套分类，对照用。
     SG.BattleTerrain.isWater(t) / name(t)       水域判断 / 地块名（含「水域」）
   T = { version, W, H, s, map[x][y], height[x][y]（旧版 model.height 的语义，供旧画面）, castle, gates, atkEdge: 'west',
         atkTiles, defTiles, bridges: [{x, y}], road[x][y]（布尔）, farm[x][y]（0..1）, dir {x, y}, angle（进攻方向，度）, turned,
         city { id, name, x, y }, from { id, name, x, y } | null, h0（城池地面高度，地图单位）, biome（主要群落）, culture,
         grid：画面用的取样栅格（棋盘外各延伸 MX = 16 / MY = 14 格）{ nu, nv, u0, v0, step（格）, h（相对 h0 的高度，地图单位）, slope, water（0 无 1 河 2 湖 3 海）,
                 forest, farm, sand, snow, biome（BIOMES 下标）, road（到道路的距离）, river（到河流的距离，按河宽归一）},
         kAtt, kNeed（所需的压缩，< kAtt 时有浅滩）, notes: ['ford' | 'pass' | 'landing' | 'shallows' | 'moat' | 'joined' | 'turned:…'], ms, seed }
     SG.BattleTerrain.BIOMES                      群落名表（grid.biome 的下标）
   ========================================================================== */
(function () {
  const SG = (window.SG = window.SG || {});

  const WATER = 8;
  const BIOMES = ['temperate', 'steppe', 'desert', 'tropical', 'savanna', 'med', 'boreal', 'alpine'];
  const BIOME_IDX = {};
  BIOMES.forEach((b, i) => { BIOME_IDX[b] = i; });
  const S_TILE = 0.75;         // 每格的地图单位
  const MX = 16, MY = 14;      // 棋盘外的取样边距（格）：战场画面的远景（js/battle-view.js 的 EXT_X / EXT_Y）
  const STEP = 0.5;            // 取样间距（格）
  const RIV_T = 0.4;           // 河流中心线距离（按河宽归一）小于此值 → 河川
  const D2R = Math.PI / 180;
  const K_MIN = 0.3;           // 渡海登陆时攻方一侧的最大压缩（1 / 0.3 ≈ 3.3 倍）

  function TR() { return SG.Terrain || { Plain: 0, Forest: 1, Hill: 2, Mountain: 3, River: 4, Wall: 5, Gate: 6, Castle: 7 }; }
  function now() { return typeof performance !== 'undefined' ? performance.now() : Date.now(); }
  function grid(w, h, v) { const a = new Array(w); for (let x = 0; x < w; x++) { a[x] = new Array(h); for (let y = 0; y < h; y++) a[x][y] = v; } return a; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function hash(a, b) {
    let h = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x7f4a7c15, 0x85ebca6b)) >>> 0;
    h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12;
    return h >>> 0;
  }

  function findView(opts) {
    const v = (opts && opts.view) || (SG.Game && SG.Game.map) || null;
    if (!v || typeof v.terrainInfo !== 'function') return null;
    return v;
  }
  function posOf(c) {
    if (!c) return null;
    if (typeof c.lon === 'number' && typeof c.lat === 'number') {
      if (SG.mapPos) return SG.mapPos(c);
      if (SG.project) return SG.project(c.lon, c.lat);
      return { x: (c.lon - 100) * 5, y: (c.lat - 23) * 5.6 };
    }
    if (typeof c.x === 'number' && typeof c.y === 'number') return { x: c.x, y: c.y };
    return null;
  }
  // 进攻方向（单位向量，出发 → 目标），取整到 1°
  function approach(C, opts) {
    let dx = 1, dy = 0;
    const f = posOf(opts.fromCity);
    if (f && (f.x !== C.x || f.y !== C.y)) { dx = C.x - f.x; dy = C.y - f.y; }
    else if (typeof opts.fromDir === 'number' && isFinite(opts.fromDir)) { dx = -Math.cos(opts.fromDir * D2R); dy = -Math.sin(opts.fromDir * D2R); }
    else if (opts.fromDir && typeof opts.fromDir.x === 'number' && (opts.fromDir.x || opts.fromDir.y)) { dx = -opts.fromDir.x; dy = -opts.fromDir.y; }
    const a = Math.round(Math.atan2(dy, dx) / D2R);
    return ((a % 360) + 360) % 360;
  }

  // 取样栅格：棋盘坐标 u（0 … W−1 为格子中心）∈ [−MX − 0.5, W − 0.5 + MX]，步长 STEP
  // k：攻方一侧（u < cx）沿进攻方向的压缩系数（渡海登陆时 < 1，见 coastDist）
  function sampleGrid(view, C, ang, W, H, cx, cy, k) {
    const d = { x: Math.cos(ang * D2R), y: Math.sin(ang * D2R) }, p = { x: -d.y, y: d.x };
    if (!(k > 0)) k = 1;
    const nu = Math.round((W + 2 * MX) / STEP) + 1, nv = Math.round((H + 2 * MY) / STEP) + 1;
    const u0 = -MX - 0.5, v0 = -MY - 0.5, N = nu * nv;
    const G = {
      nu, nv, u0, v0, step: STEP,
      h: new Float32Array(N), slope: new Float32Array(N), water: new Uint8Array(N), forest: new Float32Array(N),
      farm: new Float32Array(N), sand: new Float32Array(N), snow: new Float32Array(N), biome: new Uint8Array(N),
      road: new Float32Array(N), river: new Float32Array(N), coast: new Float32Array(N),
    };
    for (let j = 0; j < nv; j++) {
      const v = v0 + j * STEP;
      for (let i = 0; i < nu; i++) {
        const u = u0 + i * STEP, a = (u - cx) * S_TILE * (u < cx ? k : 1);
        const mx = C.x + a * d.x + (v - cy) * S_TILE * p.x;
        const my = C.y + a * d.y + (v - cy) * S_TILE * p.y;
        const ti = view.terrainInfo(mx, my);
        if (!ti) return null;
        const o = j * nu + i;
        G.h[o] = ti.h; G.slope[o] = ti.slope;
        G.water[o] = ti.water === 'sea' ? 3 : ti.water === 'lake' ? 2 : ti.water === 'river' ? 1 : 0;
        G.forest[o] = ti.forest || 0; G.farm[o] = ti.farm || 0; G.sand[o] = ti.sand || 0; G.snow[o] = ti.snow || 0;
        G.biome[o] = BIOME_IDX[ti.biome] !== undefined ? BIOME_IDX[ti.biome] : 0;
        G.road[o] = Math.min(ti.road === undefined ? 999 : ti.road, 999); G.river[o] = Math.min(ti.river === undefined ? 99 : ti.river, 99);
        G.coast[o] = ti.coast || 0;
      }
    }
    return G;
  }
  // 渡海进攻：从城池沿来向回溯，第一处连续 0.4 单位以上的湖海的距离（找不到 → −1）
  function coastDist(view, C, ang, maxD, seaOnly) {
    const d = { x: Math.cos(ang * D2R), y: Math.sin(ang * D2R) };
    const wet = t => { const ti = view.terrainInfo(C.x - d.x * t, C.y - d.y * t); return !!ti && (ti.water === 'sea' || (!seaOnly && ti.water === 'lake')); };
    for (let t = 0.4; t <= maxD; t += 0.2) if (wet(t) && wet(t + 0.2) && wet(t + 0.4)) return t;
    return -1;
  }
  // 只看来向一侧（x ≤ 6）的格子中心有多少是湖海：渡海进攻时用来转向
  function attackSideWater(view, C, ang, W, H, cx, cy) {
    const d = { x: Math.cos(ang * D2R), y: Math.sin(ang * D2R) }, p = { x: -d.y, y: d.x };
    let n = 0, w = 0;
    for (let x = 0; x <= 6; x++) for (let y = 0; y < H; y++) {
      const mx = C.x + (x - cx) * S_TILE * d.x + (y - cy) * S_TILE * p.x, my = C.y + (x - cx) * S_TILE * d.y + (y - cy) * S_TILE * p.y;
      const ti = view.terrainInfo(mx, my);
      if (!ti) return 0;
      n++;
      if (ti.water === 'sea' || ti.water === 'lake') w += x <= 1 ? 2 : 1;
      if (x <= 1) n++;
    }
    return n ? w / n : 0;
  }

  // 格子 (x, y) 的 3×3 取样（中心权重 4、边 2、角 1）
  function tileStats(G, x, y) {
    const ci = Math.round((x - G.u0) / G.step), cj = Math.round((y - G.v0) / G.step), nu = G.nu;
    let h = 0, sl = 0, fo = 0, fa = 0, sea = 0, riv = 0, rdMin = 99, road = 999;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const o = (cj + b) * nu + ci + a, w = (a ? 1 : 2) * (b ? 1 : 2) / 16;
      h += G.h[o] * w; sl += G.slope[o] * w; fo += G.forest[o] * w; fa += G.farm[o] * w;
      if (G.water[o] >= 2) sea += w; else if (G.water[o] === 1) riv += w;
      if (G.river[o] < rdMin) rdMin = G.river[o];
      if (!a || !b) road = Math.min(road, G.road[o]);
    }
    const oc = cj * nu + ci;
    return { h, slope: sl, forest: fo, farm: fa, sea, riv, rdC: G.river[oc], rdMin, road, biome: G.biome[oc] };
  }

  // 河流中心线经过的格子：取样点到河流的距离（按河宽归一）沿 u 或 v 呈 V 形的局部极小（二阶差 > 0.04，排除与该轴平行的河段），
  // 且在河道内（< 0.75）。axis[x][y]：1 = 横跨方向为 x（河大致沿 y 流）、2 = 横跨方向为 y；0 = 不在中心线上
  function riverCourse(G, W, H) {
    const nu = G.nu, nv = G.nv, R = G.river, Wt = G.water;
    const axis = grid(W, H, 0), best = grid(W, H, 0), on = grid(W, H, 0);
    for (let j = 1; j < nv - 1; j++) for (let i = 1; i < nu - 1; i++) {
      const o = j * nu + i, r = R[o];
      if (r >= 0.75 || Wt[o] >= 2) continue;
      const x = Math.round(G.u0 + i * G.step), y = Math.round(G.v0 + j * G.step);
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const a = R[o - 1], b = R[o + 1], c = R[o - nu], d = R[o + nu];
      const cu = r <= a && r < b ? a + b - 2 * r : 0, cv = r <= c && r < d ? c + d - 2 * r : 0;
      const k = Math.max(cu, cv);
      if (k <= 0.04 || k <= best[x][y]) continue;
      best[x][y] = k;
      axis[x][y] = cu >= cv ? 1 : 2;
    }
    return { axis, on };
  }

  function classify(G, W, H, h0) {
    const Tn = TR();
    const map = grid(W, H, Tn.Plain), st = grid(W, H, null), rug = grid(W, H, 0);
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
      const s = st[x][y] = tileStats(G, x, y);
      const rel = s.h - h0;
      const r = rug[x][y] = s.slope + 0.1 * Math.max(0, rel - 0.3);
      let t = Tn.Plain;
      if (s.sea >= 0.5) t = WATER;
      else if (s.rdC < RIV_T || s.riv >= 0.45) t = Tn.River;
      else if (r >= 0.36) t = Tn.Mountain;
      else if (r >= 0.2) t = (s.forest > 0.6 && r < 0.25) ? Tn.Forest : Tn.Hill;
      else if (s.forest >= 0.4) t = Tn.Forest;
      map[x][y] = t;
    }
    // 山岳不超过陆地格的 32%：只保留最陡的，其余降为山丘
    const land = [], mts = [];
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
      if (map[x][y] !== WATER) land.push(1);
      if (map[x][y] === Tn.Mountain) mts.push({ x, y, r: rug[x][y] });
    }
    const cap = Math.floor(land.length * 0.28);
    if (mts.length > cap) {
      mts.sort((a, b) => b.r - a.r);
      for (let i = cap; i < mts.length; i++) map[mts[i].x][mts[i].y] = Tn.Hill;
    }
    // 山丘不超过陆地格的 40%：最平缓的降为平原（林地仍为森林）
    const hills = [];
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) if (map[x][y] === Tn.Hill) hills.push({ x, y, r: rug[x][y] });
    const capH = Math.floor(land.length * 0.4);
    if (hills.length > capH) {
      hills.sort((a, b) => b.r - a.r);
      for (let i = capH; i < hills.length; i++) { const q = hills[i]; map[q.x][q.y] = st[q.x][q.y].forest >= 0.4 ? Tn.Forest : Tn.Plain; }
    }
    // 河道：取样栅格上的河流中心线（到河流距离沿某一轴呈 V 形的局部极小）经过的格子连成一条四连通的河道；
    // 世界地图上宽于约 1.5 格的大河再加上横向离中心线较近的一格（河宽 ≤ 2）。中心线以外的河边格子按陆地分类
    // （不出现山岳 / 山丘：河岸）。这样河道不会因为按行 / 列截宽而断成一个个水塘。
    const course = riverCourse(G, W, H);
    const band = (x, y) => x >= 0 && y >= 0 && x < W && y < H && map[x][y] === Tn.River;
    const isR = (x, y) => x >= 0 && y >= 0 && x < W && y < H && course.on[x][y] === 1;
    const wide = [];
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
      const ax = course.axis[x][y];
      if (!ax || map[x][y] === WATER) { course.on[x][y] = 0; continue; }
      course.on[x][y] = 1;
      const dx = ax === 1 ? 1 : 0, dy = ax === 1 ? 0 : 1;
      let run = 1;
      for (let k = 1; band(x + dx * k, y + dy * k); k++) run++;
      for (let k = 1; band(x - dx * k, y - dy * k); k++) run++;
      if (run >= 3) {
        const a = band(x + dx, y + dy) ? st[x + dx][y + dy].rdC : 99, b = band(x - dx, y - dy) ? st[x - dx][y - dy].rdC : 99;
        if (Math.min(a, b) < 99) wide.push(a <= b ? [x + dx, y + dy] : [x - dx, y - dy]);
      }
    }
    for (const [x, y] of wide) course.on[x][y] = 1;
    // 斜向相接的河格补成四连通（补离中心线较近的那一格）
    for (let x = 0; x < W - 1; x++) for (let y = 0; y < H - 1; y++) {
      const a = isR(x, y), b = isR(x + 1, y + 1), c = isR(x + 1, y), d = isR(x, y + 1);
      let k = null;
      if (a && b && !c && !d) k = st[x + 1][y].rdC <= st[x][y + 1].rdC ? [x + 1, y] : [x, y + 1];
      else if (c && d && !a && !b) k = st[x][y].rdC <= st[x + 1][y + 1].rdC ? [x, y] : [x + 1, y + 1];
      if (k && map[k[0]][k[1]] !== WATER) course.on[k[0]][k[1]] = 1;
    }
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
      if (course.on[x][y]) { map[x][y] = Tn.River; continue; }
      if (map[x][y] !== Tn.River) continue;
      // 河边（原河带内、不在河道上）：平原或森林
      map[x][y] = st[x][y].forest >= 0.4 ? Tn.Forest : Tn.Plain;
    }
    return { map, st, rug };
  }

  // 代价最小的通路：从布阵边（x = 0）到任一城门；返回路线（含两端）
  // starts：起点格（缺省为 x = 0 整列）
  function cheapestPath(map, W, H, goals, starts) {
    const Tn = TR();
    const cost = t => t === Tn.Plain || t === Tn.Gate ? 1 : t === Tn.Forest || t === Tn.Hill ? 2 : t === Tn.River ? 3 : t === Tn.Mountain ? 10 : t === WATER ? 14 : Infinity;
    const D = new Float64Array(W * H).fill(Infinity), prev = new Int32Array(W * H).fill(-1), done = new Uint8Array(W * H);
    if (starts) for (const q of starts) { const c = cost(map[q.x][q.y]); if (c < Infinity) D[q.y * W + q.x] = c; }
    else for (let y = 0; y < H; y++) { const c = cost(map[0][y]); if (c < Infinity) D[y * W] = c; }
    const goalSet = new Set(goals.map(g => g.y * W + g.x));
    for (;;) {
      let bi = -1, bd = Infinity;
      for (let i = 0; i < W * H; i++) if (!done[i] && D[i] < bd) { bd = D[i]; bi = i; }
      if (bi < 0) return null;
      done[bi] = 1;
      if (goalSet.has(bi)) {
        const path = [];
        for (let k = bi; k >= 0; k = prev[k]) path.push({ x: k % W, y: (k / W) | 0 });
        return path.reverse();
      }
      const x = bi % W, y = (bi / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const ni = ny * W + nx;
        if (done[ni]) continue;
        const c = cost(map[nx][ny]);
        if (c === Infinity) continue;
        if (bd + c < D[ni]) { D[ni] = bd + c; prev[ni] = bi; }
      }
    }
  }

  // 与游戏状态无关的地表：MapView 的主网格在建图时按各城当时的规模压平城址（_fitCities）、并在镜头一侧限高，
  // 若直接取渲染出的地表，同一 (城池, 来向) 的战场会随建图时的状态（城池规模、何时建图）而变。
  // 这里在主网格同样的格点上取程序化高度 view.height（只含与状态无关的城址平整），按同样的三角形插值；
  // 取样期间临时以它替换 view.surfaceY（terrainInfo 的高度、坡度、林地、水域都由它导出）。
  function rawSurface(view, C, R) {
    if (typeof view.height !== 'function') return null;
    const m = view._master, res = m && m.res > 0 ? m.res : 0.625, x0 = m ? m.x0 : 0, z0 = m ? m.z0 : 0;
    const i0 = Math.floor((C.x - R - x0) / res), j0 = Math.floor((C.y - R - z0) / res);
    const nx = Math.ceil((C.x + R - x0) / res) - i0 + 1, nz = Math.ceil((C.y + R - z0) / res) - j0 + 1;
    const h = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = view.height(x0 + (i0 + i) * res, z0 + (j0 + j) * res);
    return function rawSurfaceY(x, z) {
      const fx0 = (x - x0) / res - i0, fz0 = (z - z0) / res - j0;
      const i = Math.floor(fx0), j = Math.floor(fz0);
      if (i < 0 || j < 0 || i >= nx - 1 || j >= nz - 1) return view.height(x, z);
      const fx = fx0 - i, fz = fz0 - j, o = j * nx + i;
      const ha = h[o], hb = h[o + nx], hc = h[o + nx + 1], hd = h[o + 1];
      if (((i + i0 + j + j0) & 1) === 0) {
        if (fz >= fx) return ha + fz * (hb - ha) + fx * (hc - hb);
        return ha + fx * (hd - ha) + fz * (hc - hd);
      }
      if (fx + fz <= 1) return ha + fx * (hd - ha) + fz * (hb - ha);
      return hc + (1 - fx) * (hb - hc) + (1 - fz) * (hd - hc);
    };
  }
  function withSurface(view, surf, fn) {
    if (!surf) return fn();
    const own = Object.prototype.hasOwnProperty.call(view, 'surfaceY'), prev = view.surfaceY;
    view.surfaceY = surf;
    try { return fn(); }
    finally { if (own) view.surfaceY = prev; else delete view.surfaceY; }
  }

  function generate(opts) {
    opts = opts || {};
    const t0 = now();
    const Tn = TR();
    const B = SG.Balance || {};
    const W = opts.W || B.BattleW || 18, H = opts.H || B.BattleH || 13;
    const view = findView(opts);
    const C = posOf(opts.city);
    if (!view || !C || W < 10 || H < 7) return null;
    const cx = W - 3, cy = H >> 1;
    const R = Math.hypot((cx + MX + 2) * S_TILE, (Math.max(cy, H - cy) + MY + 2) * S_TILE) + 1;
    const surf = rawSurface(view, C, R);
    return withSurface(view, surf, () => generateIn(opts, t0, Tn, W, H, view, C, cx, cy));
  }
  function generateIn(opts, t0, Tn, W, H, view, C, cx, cy) {
    let ang = approach(C, opts), kAtt = 1, kNeed = 1, xCoast = -1;
    const ang0 = ang, notes = [];
    // 渡海进攻：来向一侧大半是湖海时，攻方在城前的海岸登陆——攻方一侧沿进攻方向压缩，使布阵边落在岸边；
    // 来向上找不到海岸时，转向最近的可登陆海岸（±100° 内）
    try {
      // 海路（opts.sea）：攻方从海上来，取与名义来向最接近的近岸方向（每 10° 试一次，近岸与转角加权）
      if (opts.sea) {
        let best = null;
        for (let k = 0; k < 36; k++) {
          const a = (ang0 + k * 10) % 360, da = Math.min(k * 10, 360 - k * 10);
          const dc = coastDist(view, C, a, (cx + 1) * S_TILE, true);
          if (dc <= 0) continue;
          const score = dc + da * 0.025;
          if (!best || score < best.score) best = { a, score };
        }
        if (best && best.a !== ang) { ang = best.a; notes.push('turned:' + (((ang - ang0 + 540) % 360) - 180)); }
      }
      const w0 = attackSideWater(view, C, ang, W, H, cx, cy);
      const dc = w0 > 0.5 || opts.sea ? coastDist(view, C, ang, (cx + 1) * S_TILE, !!opts.sea) : -1;
      if (dc > 0) {
        // 压缩不超过 1 / K_MIN 倍（地形不至于被拉得面目全非）；海岸仍在布阵边以内时，岸前的海面改为浅滩（见下）
        kNeed = dc / ((cx - 1) * S_TILE);
        kAtt = clamp(kNeed, K_MIN, 1);
        xCoast = cx - dc / (S_TILE * kAtt);
        notes.push('landing');
      } else if (w0 > 0.55 && !opts.sea) {
        let best = { a: ang, w: w0 };
        for (const k of [20, 40, 60, 80, 100]) {
          for (const sgn of [1, -1]) {
            const a = (ang0 + sgn * k + 360) % 360, w = attackSideWater(view, C, a, W, H, cx, cy);
            if (w < best.w - 0.05) best = { a, w };
          }
          if (best.w < 0.4) break;
        }
        if (best.a !== ang) { ang = best.a; notes.push('turned:' + (((ang - ang0 + 540) % 360) - 180)); }
      }
    } catch (e) { /* 取样失败时按原方向 */ }
    const G = sampleGrid(view, C, ang, W, H, cx, cy, kAtt);
    if (!G) return null;
    const oc = Math.round((cy - G.v0) / STEP) * G.nu + Math.round((cx - G.u0) / STEP);
    const h0 = G.h[oc];
    const { map, st } = classify(G, W, H, h0);

    // 登陆：压缩到 K_MIN 仍不够时，海岸（xCoast）以西的海面为浅滩（河川：可涉水通行）
    if (xCoast > 0.5) {
      let n = 0;
      for (let x = 0; x < W && x < xCoast; x++) for (let y = 0; y < H; y++) if (map[x][y] === WATER) { map[x][y] = Tn.River; n++; }
      if (n) notes.push('shallows');
    }
    // 登陆（续）：岸线弯曲时只按中线算的 xCoast 会在其余各行留下深水，全军只能挤过一格渡口。逐行找第一块陆地 coast(y)，
    // 其前的海面改为浅滩——中间 cy ± 3 行一律如此（整行是水则铺到城前），其余行在 coast(y) ≤ W − 6 时同样处理
    if (notes.indexOf('landing') >= 0) {
      let n = 0;
      for (let y = 0; y < H; y++) {
        let coast = -1;
        for (let x = 0; x < W; x++) if (map[x][y] !== WATER && map[x][y] !== Tn.River) { coast = x; break; }
        if (coast < 0) coast = W - 5;
        if (Math.abs(y - cy) > 3 && coast > W - 6) continue;
        for (let x = 0; x < coast; x++) if (map[x][y] === WATER) { map[x][y] = Tn.River; n++; }
      }
      if (n && notes.indexOf('shallows') < 0) notes.push('shallows');
    }

    // 城池（与 BattleModel 旧版相同的布局）
    const inC = (x, y) => x >= W - 5 && y >= cy - 2 && y <= cy + 2;
    let cutRiver = false, cutEast = false;
    for (let x = W - 5; x < W; x++) for (let y = cy - 2; y <= cy + 2; y++) if (map[x][y] === Tn.River) { cutRiver = true; if (x === W - 1) cutEast = true; }
    for (let x = W - 5; x < W; x++)
      for (let y = cy - 2; y <= cy + 2; y++) {
        const edge = x === W - 5 || y === cy - 2 || y === cy + 2 || x === W - 1;
        map[x][y] = edge ? Tn.Wall : Tn.Plain;
      }
    const gates = [{ x: W - 5, y: cy }, { x: W - 3, y: cy - 2 }, { x: W - 3, y: cy + 2 }];
    for (const g of gates) map[g.x][g.y] = Tn.Gate;
    map[cx][cy] = Tn.Castle;
    // 城外一圈：无山、无深水；西门外的通道
    for (let x = W - 6; x < W; x++)
      for (let y = cy - 3; y <= cy + 3; y++) {
        if (y < 0 || y >= H || inC(x, y)) continue;
        if (map[x][y] === Tn.Mountain) map[x][y] = Tn.Hill;
        else if (map[x][y] === WATER) map[x][y] = Tn.Plain;
      }
    for (let x = W - 8; x < W - 5; x++) if (map[x][cy] === Tn.Mountain) map[x][cy] = Tn.Hill;
    for (const [gx, gy] of [[W - 6, cy], [W - 3, cy - 3], [W - 3, cy + 3]]) if (gy >= 0 && gy < H && (map[gx][gy] === Tn.Mountain || map[gx][gy] === WATER)) map[gx][gy] = Tn.Plain;
    // 流到城下的河：沿城外一圈（护城河）绕城，从东边（城池背后的棋盘边）流出，不在城墙下断成水塘
    const ring = [];
    for (let x = W - 1; x >= W - 6; x--) ring.push({ x, y: cy - 3, along: 'x' });
    for (let y = cy - 2; y <= cy + 2; y++) ring.push({ x: W - 6, y, along: 'y' });
    for (let x = W - 6; x < W; x++) ring.push({ x, y: cy + 3, along: 'x' });
    const isRiv = (x, y) => x < 0 || y < 0 || x >= W || y >= H || map[x][y] === Tn.River || map[x][y] === WATER;
    const ringIdx = [];
    ring.forEach((q, k) => { if (map[q.x][q.y] === Tn.River) ringIdx.push(k); });
    // 环上的河格是河的尽头（城下断流）：城外的河邻 ≤ 1；或两格宽的河头（两格互为河邻、各自另有至多一个河邻）
    const rivN = (x, y, skip) => {
      const out = [];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = x + dx, b = y + dy;
        if (skip && a === skip.x && b === skip.y) continue;
        if (!inC(a, b) && isRiv(a, b)) out.push({ x: a, y: b });
      }
      return out;
    };
    const deadEnd = k => {
      const q = ring[k], N = rivN(q.x, q.y);
      if (N.length <= 1) return true;
      if (N.length !== 2) return false;
      return N.some(r => ring.some(e => e.x === r.x && e.y === r.y) && rivN(r.x, r.y, q).length <= 1);
    };
    if (ringIdx.length && (cutRiver || ringIdx.some(deadEnd))) {
      let a = ringIdx[0], b = ringIdx[ringIdx.length - 1];
      // 只有一处入口（或河本来从城池背后流出）：引到较近的东端出棋盘
      if (a === b || cutEast || deadEnd(a) && deadEnd(b) && b - a < 3) { if (a < ring.length - 1 - b) a = 0; else b = ring.length - 1; }
      for (let k = a; k <= b; k++) { const q = ring[k]; if (map[q.x][q.y] !== WATER) map[q.x][q.y] = Tn.River; }
      notes.push('moat');
    }
    // 河道在棋盘中间断头（世界地图的河在取样时偶有缺口、或被压缩 / 截宽）：沿来向延伸，3 格内接上河、水或棋盘边就补上
    {
      const wetT = (x, y) => x < 0 || y < 0 || x >= W || y >= H || map[x][y] === Tn.River || map[x][y] === WATER;
      const solid = (x, y) => inC(x, y) || map[x][y] === Tn.Wall || map[x][y] === Tn.Gate || map[x][y] === Tn.Castle;
      const D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
        if (map[x][y] !== Tn.River || x === 0 || y === 0 || x === W - 1 || y === H - 1) continue;
        const nb = D4.filter(([dx, dy]) => wetT(x + dx, y + dy));
        if (nb.length !== 1 || map[x + nb[0][0]][y + nb[0][1]] === WATER) continue;
        const dx = -nb[0][0], dy = -nb[0][1];
        let best = null;
        // 直行，或先直行再向两侧偏一格（取到河流中心线较近的一路）
        for (const side of [0, 1, -1]) {
          const path = [];
          let px = x, py = y, ok = false;
          for (let k = 1; k <= 3; k++) {
            if (side && k === 2) { px += dy * side; py += dx * side; } else { px += dx; py += dy; }
            if (px < 0 || py < 0 || px >= W || py >= H) { ok = path.length > 0 || k === 1; break; }
            if (solid(px, py)) break;
            if (map[px][py] === Tn.River || map[px][py] === WATER) { ok = true; break; }
            path.push({ x: px, y: py });
            if (D4.some(([ex, ey]) => { const a = px + ex, b = py + ey; return !(a === x && b === y) && !path.some(q => q.x === a && q.y === b) && a >= 0 && b >= 0 && a < W && b < H && (map[a][b] === Tn.River || map[a][b] === WATER) && !(Math.abs(a - x) + Math.abs(b - y) <= 1); })) { ok = true; break; }
          }
          if (!ok || !path.length) continue;
          const d = path.reduce((a, q) => a + st[q.x][q.y].rdC, 0) / path.length;
          if (!best || path.length < best.path.length || (path.length === best.path.length && d < best.d)) best = { path, d };
        }
        if (best) { for (const q of best.path) map[q.x][q.y] = Tn.River; if (notes.indexOf('joined') < 0) notes.push('joined'); }
      }
    }

    // 道路：山岳降为山丘（山口），过河处架桥
    const road = grid(W, H, false), farm = grid(W, H, 0), bridges = [];
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
      if (inC(x, y)) continue;
      const s = st[x][y];
      farm[x][y] = s.farm;
      if (s.road < 0.2) {
        road[x][y] = true;
        if (map[x][y] === Tn.Mountain) { map[x][y] = Tn.Hill; if (notes.indexOf('pass') < 0) notes.push('pass'); }
      }
    }
    // 桥：按转换前的地图判定（新建的桥不当作陆地），桥面沿一轴横跨河道：两端是陆地、两侧（垂直于桥面）仍是河或水，
    // 桥长 ≤ 2 格（河宽）；离已有的桥 2 格以内不再架桥（每处过河只一座，不会沿河连成长堤或 L 形）。
    // 城门前的护城河上必有桥（西门、南门、北门）。
    const pre = map.map(col => col.slice());
    const wetP = (x, y) => x < 0 || y < 0 || x >= W || y >= H || pre[x][y] === Tn.River || pre[x][y] === WATER;
    const landP = (x, y) => x >= 0 && y >= 0 && x < W && y < H && pre[x][y] !== Tn.River && pre[x][y] !== WATER && pre[x][y] !== Tn.Mountain && pre[x][y] !== Tn.Wall;
    const near = (x, y) => bridges.some(b => Math.max(Math.abs(b.x - x), Math.abs(b.y - y)) <= 2);
    const span = (x, y, axis) => {
      const dx = axis === 'x' ? 1 : 0, dy = 1 - dx, flank = (a, b) => wetP(a - dy, b - dx) && wetP(a + dy, b + dx);
      if (pre[x][y] !== Tn.River || !flank(x, y)) return null;
      if (landP(x - dx, y - dy) && landP(x + dx, y + dy)) return [{ x, y }];
      if (landP(x - dx, y - dy) && x + dx < W && y + dy < H && pre[x + dx][y + dy] === Tn.River && flank(x + dx, y + dy) && landP(x + 2 * dx, y + 2 * dy)) return [{ x, y }, { x: x + dx, y: y + dy }];
      return null;
    };
    const build = (deck, axis) => { for (const q of deck) { map[q.x][q.y] = Tn.Plain; bridges.push({ x: q.x, y: q.y, axis }); } };
    for (const [gx, gy, axis] of [[W - 6, cy, 'x'], [W - 3, cy - 3, 'y'], [W - 3, cy + 3, 'y']]) {
      if (gy < 0 || gy >= H || pre[gx][gy] !== Tn.River) continue;
      build([{ x: gx, y: gy }], axis);
    }
    const cand = [];
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) if (pre[x][y] === Tn.River && road[x][y] && st[x][y].road <= 0.14) cand.push({ x, y, d: st[x][y].road });
    cand.sort((a, b) => a.d - b.d);
    for (const q of cand) {
      if (near(q.x, q.y)) continue;
      const sx = span(q.x, q.y, 'x'), sy = span(q.x, q.y, 'y');
      const deck = sx && sy ? (sx.length <= sy.length ? sx : sy) : sx || sy;
      if (!deck || deck.some(e => near(e.x, e.y))) continue;
      build(deck, deck === sx ? 'x' : 'y');
    }

    // 攻方布阵边
    for (let y = 0; y < H; y++) for (let x = 0; x < 2; x++) if (map[x][y] === Tn.Mountain) map[x][y] = Tn.Hill;
    const spots0 = [];
    for (let i = 0; i < H; i++) {
      const y = (H >> 1) + ((i % 2 === 0) ? (i >> 1) : -((i + 1) >> 1));
      if (y >= 0 && y < H) { spots0.push({ x: 1, y }); spots0.push({ x: 0, y }); }
    }
    const pass = t => t === Tn.Plain || t === Tn.Forest || t === Tn.Hill || t === Tn.River || t === Tn.Gate || t === Tn.Castle;
    let okSpots = spots0.filter(q => pass(map[q.x][q.y])).length;
    for (const q of spots0) {
      if (okSpots >= 6) break;
      if (map[q.x][q.y] === WATER) { map[q.x][q.y] = Tn.River; okSpots++; if (notes.indexOf('landing') < 0) notes.push('landing'); }
    }
    // 通路：从整条布阵边、再从前 8 个布阵格各自出发，代价最小的路线上山岳 → 山丘、水域 → 浅滩（河川）
    const carve = path => {
      if (path) for (const q of path) {
        if (map[q.x][q.y] === Tn.Mountain) { map[q.x][q.y] = Tn.Hill; if (notes.indexOf('pass') < 0) notes.push('pass'); }
        else if (map[q.x][q.y] === WATER) { map[q.x][q.y] = Tn.River; if (notes.indexOf('ford') < 0) notes.push('ford'); }
      }
    };
    carve(cheapestPath(map, W, H, gates));
    for (const q of spots0.filter(q => pass(map[q.x][q.y])).slice(0, 8)) carve(cheapestPath(map, W, H, gates, [q]));
    // 被山岭 / 水域整个围住的谷地（≥ 4 格、到不了城门）：开一条最省的山口或浅滩连出来
    for (let iter = 0; iter < 4; iter++) {
      const reach = new Uint8Array(W * H), st2 = gates.map(g => g);
      for (const g of gates) reach[g.y * W + g.x] = 1;
      while (st2.length) {
        const a = st2.pop();
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const x = a.x + dx, y = a.y + dy;
          if (x < 0 || y < 0 || x >= W || y >= H || reach[y * W + x] || !pass(map[x][y])) continue;
          reach[y * W + x] = 1; st2.push({ x, y });
        }
      }
      let comp = null;
      const seen = new Uint8Array(W * H);
      for (let x = 0; x < W && !comp; x++) for (let y = 0; y < H && !comp; y++) {
        if (reach[y * W + x] || seen[y * W + x] || !pass(map[x][y]) || inC(x, y)) continue;
        const c = [{ x, y }], q = [{ x, y }];
        seen[y * W + x] = 1;
        while (q.length) {
          const a = q.pop();
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const xx = a.x + dx, yy = a.y + dy;
            if (xx < 0 || yy < 0 || xx >= W || yy >= H || seen[yy * W + xx] || !pass(map[xx][yy]) || inC(xx, yy)) continue;
            seen[yy * W + xx] = 1; c.push({ x: xx, y: yy }); q.push({ x: xx, y: yy });
          }
        }
        if (c.length >= 4) comp = c;
      }
      if (!comp) break;
      carve(cheapestPath(map, W, H, gates, comp));
    }

    // 旧版 model.height 的语义（平原的微起伏、丘陵 0.45、山岳 1.1、河 −0.15）
    const height = grid(W, H, 0);
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
      const t = map[x][y];
      height[x][y] = t === Tn.Mountain ? 1.1 : t === Tn.Hill ? 0.45 : t === Tn.River || t === WATER ? -0.15 : inC(x, y) ? 0.05 : clamp((st[x][y].h - h0) * 0.12, -0.05, 0.12);
    }
    const atkTiles = spots0.filter(q => pass(map[q.x][q.y]));
    const defTiles = [{ x: cx, y: cy }, { x: W - 4, y: cy }, { x: W - 6, y: cy }, { x: W - 4, y: cy - 1 }, { x: W - 4, y: cy + 1 }, { x: W - 2, y: cy - 1 }, { x: W - 2, y: cy + 1 }]
      .filter(q => pass(map[q.x][q.y]));
    // 主要群落
    const bc = new Array(BIOMES.length).fill(0);
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) bc[st[x][y].biome]++;
    let bi = 0; for (let i = 1; i < bc.length; i++) if (bc[i] > bc[bi]) bi = i;
    const city = opts.city || {}, from = opts.fromCity || null, fp = posOf(from);
    let culture = 'han';
    try { if (SG.CultureArt && SG.CultureArt.cultureOfCity && city.name) culture = SG.CultureArt.cultureOfCity(city) || 'han'; } catch (e) { /* 无文化数据 */ }
    const seed = hash(typeof city.id === 'number' ? city.id : Math.round(C.x * 7 + C.y * 13), ang);
    return {
      version: 1, W, H, s: S_TILE, map, height, castle: { x: cx, y: cy }, gates, atkEdge: 'west', atkTiles, defTiles, bridges, road, farm,
      dir: { x: Math.cos(ang * D2R), y: Math.sin(ang * D2R) }, angle: ang, kAtt, kNeed, turned: ang !== ang0 ? (((ang - ang0 + 540) % 360) - 180) : 0,
      city: { id: city.id, name: city.name, x: C.x, y: C.y }, from: fp ? { id: from.id, name: from.name, x: fp.x, y: fp.y } : null,
      h0, biome: BIOMES[bi], culture, grid: G, notes, ms: now() - t0, seed,
    };
  }

  function applyTo(model, setup) {
    if (!model || !setup || !setup.target) return null;
    let T = null;
    const src = setup.src || setup.from || null;
    let sea = false;
    try { sea = !!(src && typeof SG.linkIsSea === 'function' && SG.linkIsSea(src.id, setup.target.id)); } catch (e) { sea = false; }
    try { T = generate({ city: setup.target, fromCity: src, sea, W: model.W, H: model.H }); }
    catch (e) { if (typeof console !== 'undefined') console.warn('BattleTerrain.generate', e); T = null; }
    if (!T) return null;
    model.map = T.map;
    model.height = T.height;
    model.burning = grid(T.W, T.H, 0);
    model.castle = { x: T.castle.x, y: T.castle.y };
    model.terrain = T;
    return T;
  }

  const CH = {};
  function ascii(T, opts) {
    const Tn = TR();
    if (!CH.ok) Object.assign(CH, { ok: 1, [Tn.Plain]: '.', [Tn.Forest]: 'f', [Tn.Hill]: 'h', [Tn.Mountain]: 'M', [Tn.River]: '=', [Tn.Wall]: '#', [Tn.Gate]: 'G', [Tn.Castle]: 'C', [WATER]: '~' });
    const rows = [];
    const br = new Set((T.bridges || []).map(b => b.x + ',' + b.y));
    for (let y = T.H - 1; y >= 0; y--) {
      let s = '';
      for (let x = 0; x < T.W; x++) {
        const t = T.map[x][y];
        let c = CH[t] || '?';
        if (br.has(x + ',' + y)) c = 'b';
        else if (t === Tn.Plain && T.road && T.road[x][y]) c = '+';
        s += c;
      }
      rows.push(s);
    }
    return rows.join('\n');
  }
  // 世界地图窗口（北在上，不旋转），同一套分类；dx0 / dx1：城池以西 / 以东的格数
  function rawAscii(view, city, o) {
    o = o || {};
    const C = posOf(city);
    if (!view || !C) return '';
    const W = o.W || 18, H = o.H || 13, cx = W - 3, cy = H >> 1;
    const G = sampleGrid(view, C, 0, W, H, cx, cy);
    const oc = Math.round((cy - G.v0) / STEP) * G.nu + Math.round((cx - G.u0) / STEP);
    const { map } = classify(G, W, H, G.h[oc]);
    return ascii({ W, H, map, road: null, bridges: [] });
  }

  SG.BattleTerrain = {
    Water: WATER, BIOMES, S_TILE, MX, MY,
    generate, applyTo, ascii, rawAscii,
    isWater(t) { return t === WATER; },
    name(t) { return t === WATER ? '水域' : (SG.Defs && SG.Defs.terrainName ? SG.Defs.terrainName(t) : ''); },
  };
})();

;
/* ==== js/battle-view.js ==== */
'use strict';
/* ==========================================================================
   三国志II 霸王的大陆 · 网页版 · 战场三维表现
   ← Battle/BattleView.cs（BattleView、UnitVisual、FloatUp）

   棋盘建在 Unity 原点 (400, 0, 0)，每格 T = 2。网格用 SG.MeshBuilder 以
   Unity 坐标构建（与 C# 数字一致），对外的世界坐标均为 three 坐标
   （SG.U(x, y, z) = (x, y, -z)）。
   动画（移动、冲锋、溃散、计策特效）为 async 函数，按帧推进，返回 Promise。
   粒子：自带的轻量系统（THREE.Points + 自定义着色器），在 update(dt) 中推进；
   火焰带点光源闪烁。
   第二版新增：specialFx(u, targets, fx, info) → Promise —— 必杀技特效（风格列表见文件末尾「必杀技特效」一节），
   UnitVisual.tint(color, k) 着色光，以及限时加成的光环与名牌小字。
   第三版（DESIGN-V3 §1、§2）：战场 18 × 13；地形取自城池周边（js/battle-terrain.js 写入 model.terrain，没有时按地块类型合成），
   平滑的连续地形网格（地形着色器按群落 / 坡度 / 高度混合草地、泥土、农田、沙、岩石、雪，叠加淡格线与棋盘边框；
   棋盘外延伸 16 × 14 格的真实远景，再外为陆地 / 海面的裙边），水面、实例化的圆润树木 / 石块 / 草丛、道路、桥、渡海登陆的船；
   平滑细致的城墙、城门、角楼、本阵（各文化样式，砖石材质）；部队为 js/figure.js 的骑马主将（中精度）+ 实例化士兵
   （低精度、势力色），有待机、行军、攻击、受击、必杀、溃散动作。新增接口：V.groundY(x, z)、V.cultureOf(side)、
   V.stats（构建耗时、三角形数）、UnitVisual.act(kind)、UnitVisual.ghostGeometry()；原有接口与特效不变。
   第四版（DESIGN-V4 §2 美术推广 · 战场）：布景按试点批准的 Lanternvale 画风重画（SG.LP / SG.LPProps；见「第四版：Lanternvale 风格的
   战场布景」一节）——绘制式地面、各群落 / 文化的配方树木与道具（实例化 + 实例化墨线，棋盘上的树按镜头远近换近 / 远景模型）、
   各文化的 LP 城池、桥、登陆船，部队脚下的柔和圆影，夜里城门与本阵的灯。新增接口（可选）：V.setMood('afternoon' | 'golden' | 'dusk' |
   'night' | 小时数 | null)（主场景 SG.Gfx 的时刻，缺省 BattleView.MOOD_HOUR 午后；释放时还原），BattleView.TREE_LOD_DIST / TREE_LOD。
   修订（美术评审）：格线加深加宽；田块、道路、河岸沙改在地形着色器里画；栅栏只沿田边路边、顺格边；挡住部队的树按屏幕投影确认后
   才溶解；近景树按约 5 格见方的块分组（各自视锥剔除、按块切换远近模型；BattleView.PROP_CHUNK_TILES，TREE_LOD_DIST 改为镜头到
   块中心的距离，缺省 20），远景树整片一组。
   第三轮修订：被树挡住的部队周围在树上挖柔和的圆洞（Lanternvale 的 cut-outs；树不再整棵溶解，墨线与影子都在；
   BattleView.TREE_CUTOUTS = false 退回整棵抖动溶解）；城上小亭矮一些、本阵缩小后移（城里的守将看得见）；棋盘外远处的树
   逐棵视锥剔除；石块 / 草垛 / 远景树少几个变体、士兵不投实时阴影（脚下有圆影），绘制次数回到约 180。
   没有载入 js/lowpoly.js / js/lp-props.js 时照旧是第三版的画法。
   ========================================================================== */
(function () {
  const SG = window.SG;
  const M = SG.M;

  const T = 2;
  const ORIGIN = { x: 400, y: 0, z: 0 };   // Unity 坐标
  const GRAVITY = 9.81;
  const SIDE_BAR = ['#73bfff', '#ff806b', '#e0a040'];  // C#：攻方 (0.45,0.75,1)，守方 (1,0.5,0.42)；第六版：第三方（贼寇 / 奇遇）赭黄
  const sideIx = u => (u.side > 1 ? 2 : u.side === 1 ? 1 : 0);
  // 第六版：第三方部队的旗色（贼寇褐、隐士灰绿、商队土黄）与名牌上的小字
  const BAND_HEX = { band: '#8a5a2b', hermit: '#7d8a6a', caravan: '#b08a3e' };
  const bandKey = u => (u.enc === 'hermit' ? 'hermit' : u.enc === 'caravan' ? 'caravan' : 'band');
  // 名牌前的小方块字（英文界面换成一个字母，data-no-i18n 不再翻译）
  const isEn = () => !!(SG.I18n && typeof SG.I18n.isEn === 'function' && SG.I18n.isEn());
  const BAND_TAG = { band: ['贼', 'B'], hermit: ['隐', 'H'], caravan: ['商', 'C'] };
  const FIRE_LIGHT = 4;                       // 点光源强度（three，decay 1；C# intensity 3 / range 6 略降以免过曝）
  const FIRE_FLARE = 1.8;                     // 火计起火的第一秒：光源与地面火光加强的倍数
  const HEAT_TINT = new THREE.Color(1, 0.42, 0.1);   // 被火计灼烧的部队染成橙色
  const WHITE = new THREE.Color(1, 1, 1);

  function TR() {
    const t = SG.Terrain;
    return t || { Plain: 0, Forest: 1, Hill: 2, Mountain: 3, River: 4, Wall: 5, Gate: 6, Castle: 7 };
  }
  // Unity 坐标的向量（给 MeshBuilder 用）
  function V(x, y, z) { return new THREE.Vector3(x, y, z); }
  function C(r, g, b) { return new THREE.Color(r, g, b); }
  function shade(c, k) { return SG.Gfx.shade(c, k); }
  function lerpColor(a, b, t) {
    t = M.clamp01(t);
    return C(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t);
  }
  function sfx(name, vol) {
    try { if (SG.Sfx && SG.Sfx.play) SG.Sfx.play(name, vol === undefined ? 0.8 : vol); } catch (e) { /* 无音频时忽略 */ }
  }
  function now() { return performance.now() / 1000; }
  function cssHex(c) { return SG.rgbToHex(c.r, c.g, c.b); }
  // 解析 css 颜色（含 rgba 的透明度）
  function parseColor(c) {
    if (c && c.isColor) return { color: c.clone(), a: 1 };
    if (typeof c === 'string') {
      const m = /^\s*rgba?\(([^)]+)\)\s*$/i.exec(c);
      if (m) {
        const p = m[1].split(/[\s,\/]+/).filter(s => s.length).map(parseFloat);
        return { color: C(p[0] / 255, p[1] / 255, p[2] / 255), a: p.length > 3 ? p[3] : 1 };
      }
      if (/^#[0-9a-f]{8}$/i.test(c)) return { color: new THREE.Color(c.slice(0, 7)), a: parseInt(c.slice(7, 9), 16) / 255 };
      return { color: new THREE.Color(c), a: 1 };
    }
    if (Array.isArray(c)) return { color: C(c[0], c[1], c[2]), a: c.length > 3 ? c[3] : 1 };
    if (c && typeof c.r === 'number') return { color: C(c.r, c.g, c.b), a: typeof c.a === 'number' ? c.a : 1 };
    return { color: C(1, 1, 1), a: 1 };
  }
  // ===================================================== 战场的文化外观 --
  // DESIGN-V2 §4「各文化的城池模型、战场城墙与士兵外观」：战场所在城池（setup.target，攻守双方都在此城下交战）
  // 的文化决定城墙、城门、本阵的样式与地表色调。汉地（han）及未知文化保持原样（中式门楼、金顶本阵、温带草地）。
  // 只改装饰几何与顶点色（每场战斗构建一次），不改地形、规则或随机数序列。
  const BattleLook = (function () {
    const STYLE = {
      roman: 'roman', persia: 'persia', arab: 'arab', tarim: 'tarim', kushan: 'kushan', korea: 'korea', wa: 'wa',
      seasia: 'stilt', yi: 'stilt', nanman: 'stilt', celt: 'celt', german: 'german', steppe: 'steppe', sarmatian: 'steppe',
      // 第三版：天竺用贵霜式的砖城与窣堵波本阵；阿克苏姆 / 库施与毛里用阿拉伯式的石 / 土坯城（没有更贴切的现成城墙）
      india: 'kushan', africa: 'arab', moor: 'arab',
    };
    const GROUND_OF = { persia: 'arid', arab: 'arid', tarim: 'arid', kushan: 'arid', steppe: 'steppe', sarmatian: 'steppe', seasia: 'tropic', yi: 'tropic', nanman: 'tropic',
      india: 'tropic', africa: 'arid', moor: 'arid' };
    // 表中没有的文化按 SG.cultureBase（core.js）回退
    const baseOf = c => (SG.cultureBase ? SG.cultureBase(c) : 'han');
    let grounds = null;
    function ground(kind) {
      if (!grounds) grounds = {
        // temperate 与 v1 完全相同
        temperate: { plain: C(0.47, 0.68, 0.36), forest: C(0.33, 0.55, 0.3), hill: C(0.6, 0.62, 0.38), hillBlob: C(0.55, 0.6, 0.35),
          mountain: [C(0.55, 0.53, 0.5), C(0.5, 0.48, 0.45)], snow: true, leaf: C(0.25, 0.5, 0.27), tuft: C(0.34, 0.56, 0.25), flowers: 0.35,
          sur: [C(0.42, 0.6, 0.32), C(0.55, 0.55, 0.45)], surLeaf: C(0.24, 0.46, 0.26), under: C(0.17, 0.2, 0.12), palm: 0 },
        // 沙漠 / 绿洲：沙土地、赭色丘陵、椰枣林
        arid: { plain: C(0.8, 0.7, 0.5), forest: C(0.66, 0.62, 0.42), hill: C(0.76, 0.6, 0.42), hillBlob: C(0.72, 0.56, 0.38),
          mountain: [C(0.64, 0.52, 0.42), C(0.58, 0.47, 0.38)], snow: false, leaf: C(0.3, 0.5, 0.26), tuft: C(0.62, 0.58, 0.34), flowers: 0.06,
          sur: [C(0.78, 0.66, 0.47), C(0.68, 0.56, 0.42)], surLeaf: C(0.32, 0.48, 0.26), under: C(0.3, 0.24, 0.16), palm: 1 },
        // 草原：枯黄的草地
        steppe: { plain: C(0.62, 0.67, 0.4), forest: C(0.42, 0.55, 0.32), hill: C(0.66, 0.64, 0.42), hillBlob: C(0.6, 0.6, 0.38),
          mountain: [C(0.55, 0.53, 0.5), C(0.5, 0.48, 0.45)], snow: true, leaf: C(0.3, 0.48, 0.28), tuft: C(0.58, 0.58, 0.32), flowers: 0.2,
          sur: [C(0.58, 0.62, 0.38), C(0.6, 0.58, 0.46)], surLeaf: C(0.28, 0.44, 0.26), under: C(0.2, 0.2, 0.12), palm: 0 },
        // 南方湿热：深绿，林中夹椰树
        tropic: { plain: C(0.4, 0.66, 0.32), forest: C(0.27, 0.52, 0.26), hill: C(0.52, 0.62, 0.34), hillBlob: C(0.45, 0.6, 0.3),
          mountain: [C(0.5, 0.52, 0.46), C(0.46, 0.48, 0.42)], snow: false, leaf: C(0.2, 0.48, 0.22), tuft: C(0.3, 0.56, 0.22), flowers: 0.4,
          sur: [C(0.36, 0.58, 0.28), C(0.48, 0.55, 0.4)], surLeaf: C(0.2, 0.44, 0.22), under: C(0.15, 0.2, 0.1), palm: 0.4 },
      };
      return grounds[kind] || grounds.temperate;
    }
    function cultureOf(setup) {
      const city = setup && setup.target;
      try { if (SG.CultureArt && SG.CultureArt.cultureOfCity) return SG.CultureArt.cultureOfCity(city) || 'han'; } catch (e) { /* 无文化数据 */ }
      return (city && typeof city.culture === 'string' && city.culture) || 'han';
    }
    function of(setup) {
      const culture = cultureOf(setup);
      const gk = GROUND_OF[culture] || GROUND_OF[baseOf(culture)] || 'temperate';
      return { culture, style: STYLE[culture] || STYLE[baseOf(culture)] || 'han', ground: ground(gk), groundKind: gk };
    }

    // ---- 基本形体（与 culture-art.js 同一约定：Unity 坐标，face 按外向 hint 定正反） --
    function face(mb, pts, c, hint) {
      const a = pts[0], b = pts[1], d = pts[2];
      const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, wx = d.x - a.x, wy = d.y - a.y, wz = d.z - a.z;
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      if (nx * hint.x + ny * hint.y + nz * hint.z < 0) pts = pts.slice().reverse();
      for (let i = 1; i + 1 < pts.length; i++) mb.tri(pts[0], pts[i], pts[i + 1], c);
    }
    function sheet(mb, pts, c) {
      for (let i = 1; i + 1 < pts.length; i++) { mb.tri(pts[0], pts[i], pts[i + 1], c); mb.tri(pts[0], pts[i + 1], pts[i], c); }
    }
    // 双坡顶：中心 (x, y, z)，sx × sz 的底，脊高 h；alongZ = 脊沿 z（山墙朝南北，即朝镜头）
    function gable(mb, x, y, z, sx, sz, h, c, alongZ) {
      const hx = sx / 2, hz = sz / 2;
      if (alongZ) {
        const r0 = V(x, y + h, z - hz), r1 = V(x, y + h, z + hz);
        face(mb, [V(x - hx, y, z - hz), V(x - hx, y, z + hz), r1, r0], shade(c, -0.1), V(-1, 0.6, 0));
        face(mb, [V(x + hx, y, z - hz), r0, r1, V(x + hx, y, z + hz)], c, V(1, 0.6, 0));
        face(mb, [V(x - hx, y, z - hz), r0, V(x + hx, y, z - hz)], shade(c, -0.2), V(0, 0, -1));
        face(mb, [V(x - hx, y, z + hz), V(x + hx, y, z + hz), r1], shade(c, -0.2), V(0, 0, 1));
      } else {
        const r0 = V(x - hx, y + h, z), r1 = V(x + hx, y + h, z);
        face(mb, [V(x - hx, y, z - hz), V(x + hx, y, z - hz), r1, r0], c, V(0, 0.6, -1));
        face(mb, [V(x - hx, y, z + hz), r0, r1, V(x + hx, y, z + hz)], shade(c, -0.12), V(0, 0.6, 1));
        face(mb, [V(x - hx, y, z - hz), r0, V(x - hx, y, z + hz)], shade(c, -0.22), V(-1, 0, 0));
        face(mb, [V(x + hx, y, z - hz), V(x + hx, y, z + hz), r1], shade(c, -0.22), V(1, 0, 0));
      }
    }
    function dome(mb, x, y, z, r, c) {
      const rings = [[1, 0], [0.92, 0.38], [0.7, 0.72], [0.38, 0.93]];
      for (let i = 0; i < rings.length - 1; i++) {
        const [r0, y0] = rings[i], [r1, y1] = rings[i + 1];
        mb.cylinder(V(x, y + y0 * r, z), r0 * r, r1 * r, (y1 - y0) * r, 10, shade(c, i * 0.04), false);
      }
      mb.cone(V(x, y + 0.93 * r, z), 0.38 * r, 0.07 * r + 0.02, 10, shade(c, 0.12));
    }
    function palm(mb, x, y, z, s, seed) {
      const rnd = SG.SeededRandom(seed | 0);
      const h = s * (0.75 + rnd.nextDouble() * 0.3);
      mb.cylinder(V(x, y, z), 0.035 * s, 0.025 * s, h, 4, C(0.54, 0.42, 0.27), false);
      const top = V(x, y + h, z), leaf = C(0.25, 0.48, 0.2);
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3 + rnd.nextDouble() * 0.4, ca = Math.cos(a), sa = Math.sin(a), L = 0.34 * s;
        sheet(mb, [top, V(x + ca * L * 0.5 - sa * 0.06 * s, y + h + 0.05 * s, z + sa * L * 0.5 + ca * 0.06 * s),
          V(x + ca * L, y + h - 0.13 * s, z + sa * L), V(x + ca * L * 0.5 + sa * 0.06 * s, y + h + 0.05 * s, z + sa * L * 0.5 - ca * 0.06 * s)], shade(leaf, (i % 2) * 0.08));
      }
    }
    // 尖木桩
    function stake(mb, x, y, z, h, c) {
      mb.cylinder(V(x, y, z), 0.06, 0.06, h, 5, c, false);
      mb.cone(V(x, y + h, z), 0.06, 0.16, 5, shade(c, 0.06));
    }
    // 阶梯垛口（西亚土坯城）
    function stepMerlon(mb, x, y, z, s, c) {
      mb.box(V(x, y + 0.11 * s, z), V(0.46 * s, 0.22 * s, 0.46 * s), shade(c, 0.04));
      mb.box(V(x, y + 0.3 * s, z), V(0.26 * s, 0.18 * s, 0.26 * s), shade(c, 0.06));
    }
    // 马尾纛
    function standard(mb, x, y, z, h, c) {
      mb.box(V(x, y + h / 2, z), V(0.05, h, 0.05), C(0.36, 0.26, 0.15));
      mb.cone(V(x, y + h, z), 0.05, 0.16, 5, C(0.85, 0.7, 0.3));
      mb.cylinder(V(x, y + h - 0.55, z), 0.16, 0.03, 0.5, 6, c, false);
    }
    function yurt(mb, x, y, z, r, felt, crown) {
      mb.cylinder(V(x, y, z), r, r, r * 0.7, 10, felt, false);
      mb.cylinder(V(x, y + r * 0.7, z), r * 1.04, r * 0.18, r * 0.45, 10, shade(felt, -0.08), true);
      if (crown) mb.cone(V(x, y + r * 1.15, z), r * 0.2, r * 0.3, 8, crown);
      mb.box(V(x, y + r * 0.27, z - r * 0.98), V(r * 0.38, r * 0.54, 0.04), C(0.66, 0.26, 0.16));   // 门（朝南，朝镜头）
    }

    const COL = {};
    function col(style) {
      if (COL[style]) return COL[style];
      const k = {
        roman: { wall: C(0.82, 0.78, 0.68), roof: C(0.74, 0.33, 0.21), marble: C(0.93, 0.91, 0.86), door: C(0.38, 0.24, 0.14) },
        persia: { wall: C(0.78, 0.64, 0.46), dome: C(0.84, 0.78, 0.66), door: C(0.3, 0.2, 0.13), trim: C(0.24, 0.5, 0.56) },
        arab: { wall: C(0.87, 0.8, 0.63), dome: C(0.95, 0.93, 0.88), door: C(0.34, 0.22, 0.13), trim: C(0.72, 0.56, 0.3) },
        tarim: { wall: C(0.74, 0.62, 0.47), dome: C(0.8, 0.7, 0.53), door: C(0.32, 0.22, 0.14), trim: C(0.6, 0.48, 0.34) },
        kushan: { wall: C(0.7, 0.47, 0.36), dome: C(0.94, 0.92, 0.86), door: C(0.32, 0.2, 0.12), trim: C(0.88, 0.7, 0.3) },
        korea: { wall: C(0.6, 0.6, 0.57), roof: C(0.25, 0.26, 0.29), timber: C(0.56, 0.24, 0.18), door: C(0.3, 0.2, 0.14) },
        wa: { wall: C(0.5, 0.42, 0.3), wood: C(0.52, 0.38, 0.24), thatch: C(0.66, 0.56, 0.36), grass: C(0.42, 0.56, 0.3) },
        stilt: { wall: C(0.48, 0.4, 0.28), wood: C(0.5, 0.38, 0.24), thatch: C(0.5, 0.4, 0.24), grass: C(0.36, 0.56, 0.26) },
        celt: { wall: C(0.46, 0.42, 0.3), wood: C(0.48, 0.35, 0.22), thatch: C(0.68, 0.58, 0.36), grass: C(0.4, 0.56, 0.3), wattle: C(0.64, 0.55, 0.4) },
        german: { wall: C(0.46, 0.42, 0.3), wood: C(0.45, 0.33, 0.21), thatch: C(0.62, 0.54, 0.34), grass: C(0.4, 0.56, 0.3) },
        steppe: { wall: C(0.6, 0.54, 0.38), wood: C(0.5, 0.38, 0.24), felt: C(0.92, 0.9, 0.84), gold: C(0.9, 0.72, 0.3), hair: C(0.16, 0.13, 0.12), grass: C(0.56, 0.6, 0.34) },
      }[style];
      COL[style] = k;
      return k;
    }
    const MUD = { persia: 1, arab: 1, tarim: 1, kushan: 1 };
    const TIMBER = { wa: 1, stilt: 1, celt: 1, german: 1, steppe: 1 };

    // 城墙格：顶面在 h + 0.2（与原模型同高，部队站位不变）。ctx = { run: {x, z} 城墙沿哪个方向延续, out: {x, z} 城外方向（±1 / 0） }
    function wall(mb, style, cx, h, cz, ctx) {
      const k = col(style);
      if (style === 'roman') {
        mb.box(V(cx, h - 0.6, cz), V(T, 1.6, T), k.wall);
        mb.box(V(cx, h - 0.75, cz), V(T + 0.04, 0.08, T + 0.04), shade(k.wall, -0.12));   // 腰线
        for (const [dx, dz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) mb.box(V(cx + dx, h + 0.36, cz + dz), V(0.34, 0.32, 0.34), shade(k.wall, 0.05));
      } else if (MUD[style]) {
        mb.box(V(cx, h - 0.6, cz), V(T, 1.6, T), k.wall);
        for (let s = -1; s <= 1; s += 2) stepMerlon(mb, cx + s * 0.55, h + 0.2, cz + s * 0.55, 1, k.wall);
      } else if (style === 'korea') {
        // 不规则石块的山城墙 + 黑瓦压顶的女墙
        mb.box(V(cx, h - 0.6, cz), V(T, 1.6, T), k.wall);
        mb.box(V(cx - 0.4, h - 0.95, cz - 0.02), V(0.9, 0.35, T + 0.03), shade(k.wall, -0.08));
        mb.box(V(cx + 0.45, h - 0.35, cz + 0.02), V(0.8, 0.3, T + 0.03), shade(k.wall, 0.06));
        for (let s = -1; s <= 1; s += 2) {
          mb.box(V(cx + s * 0.55, h + 0.36, cz + s * 0.55), V(0.48, 0.32, 0.48), shade(k.wall, 0.04));
          mb.box(V(cx + s * 0.55, h + 0.56, cz + s * 0.55), V(0.58, 0.08, 0.58), k.roof);
        }
      } else if (TIMBER[style]) {
        // 夯土垣 + 外沿一道尖木栅（沿城墙走向，立在朝城外的一侧，不挡站在墙上的部队）
        mb.box(V(cx, h - 0.6, cz), V(T, 1.6, T), k.wall);
        mb.box(V(cx, h - 1.1, cz), V(T + 0.03, 0.5, T + 0.03), k.grass);   // 墙脚草皮
        const run = (ctx && ctx.run) || { x: true, z: false }, out = (ctx && ctx.out) || { x: 0, z: -1 };
        const n = 6, sh = 0.5;
        if (run.x || !run.z) { const z = cz + (out.z || -1) * 0.8; for (let i = 0; i < n; i++) stake(mb, cx - T / 2 + (i + 0.5) * T / n, h + 0.2, z, sh + (i % 2) * 0.08, k.wood); }
        if (run.z) { const x = cx + (out.x || -1) * 0.8; for (let i = 0; i < n; i++) stake(mb, x, h + 0.2, cz - T / 2 + (i + 0.5) * T / n, sh + (i % 2) * 0.08, k.wood); }
      } else return false;
      return true;
    }
    // 城门格：门洞沿 x 摆放、正面朝镜头（与 C# 一致）
    function gate(mb, style, cx, h, cz) {
      const k = col(style);
      if (style === 'roman') {
        // 两座圆塔夹拱门
        for (let s = -1; s <= 1; s += 2) {
          const x = cx + s * 0.72;
          mb.cylinder(V(x, h - 0.2, cz), 0.42, 0.42, 2.0, 10, k.wall, false);
          mb.cylinder(V(x, h + 1.8, cz), 0.47, 0.47, 0.14, 10, shade(k.wall, 0.05), true);
          for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; mb.box(V(x + Math.cos(a) * 0.36, h + 2.04, cz + Math.sin(a) * 0.36), V(0.17, 0.2, 0.17), shade(k.wall, 0.05)); }
        }
        mb.box(V(cx, h + 1.38, cz), V(1.05, 0.56, 0.62), k.wall);
        mb.box(V(cx, h + 1.08, cz), V(0.9, 0.06, 0.64), shade(k.wall, -0.15));
        mb.box(V(cx, h + 0.55, cz), V(0.86, 1.05, 0.3), k.door);
        return true;
      }
      if (MUD[style]) {
        // 伊万式门楼：两座（arab 为圆）塔楼 + 门上的高拱框，顶上阶梯垛口
        for (let s = -1; s <= 1; s += 2) {
          const x = cx + s * 0.74;
          if (style === 'arab') {
            mb.cylinder(V(x, h - 0.2, cz), 0.4, 0.36, 2.0, 8, k.wall, true);
            mb.box(V(x, h + 1.84, cz), V(0.5, 0.08, 0.5), k.trim);
          } else {
            mb.box(V(x, h + 0.75, cz), V(0.6, 1.9, 0.78), k.wall);
            if (style !== 'tarim') stepMerlon(mb, x, h + 1.7, cz, 0.85, k.wall);
          }
        }
        mb.box(V(cx, h + 1.25, cz), V(0.95, 0.9, 0.64), shade(k.wall, 0.03));
        mb.box(V(cx, h + 1.25, cz - 0.33), V(0.62, 0.62, 0.04), k.trim);   // 拱框
        mb.box(V(cx, h + 0.55, cz), V(0.82, 1.1, 0.34), k.door);
        if (style !== 'tarim') for (let i = -1; i <= 1; i++) stepMerlon(mb, cx + i * 0.3, h + 1.7, cz, 0.55, k.wall);
        return true;
      }
      if (style === 'korea') {
        // 石砌门台 + 小门楼（红木柱、黑瓦）
        mb.box(V(cx, h + 0.35, cz), V(T * 0.96, 1.1, 0.8), k.wall);
        mb.box(V(cx, h + 0.36, cz), V(0.7, 0.86, 0.84), k.door);
        mb.box(V(cx, h + 1.15, cz), V(1.25, 0.5, 0.5), k.timber);
        mb.chineseRoof(V(cx, h + 1.38, cz), 1.9, 1.0, 0.62, k.roof);
        return true;
      }
      if (style === 'wa' || style === 'stilt') {
        // 木门：两柱两横梁，上覆茅草双坡顶（南海为鞍形翘脊）
        for (let s = -1; s <= 1; s += 2) mb.box(V(cx + s * 0.62, h + 0.8, cz), V(0.16, 1.6, 0.16), k.wood);
        mb.box(V(cx, h + 1.5, cz), V(1.7, 0.12, 0.16), shade(k.wood, 0.05));
        mb.box(V(cx, h + 1.22, cz), V(1.4, 0.09, 0.12), k.wood);
        mb.box(V(cx, h + 0.55, cz), V(1.08, 1.0, 0.1), shade(k.wood, -0.12));
        gable(mb, cx, h + 1.56, cz, 1.9, 0.86, 0.68, k.thatch, false);
        if (style === 'stilt') for (let s = -1; s <= 1; s += 2) sheet(mb, [V(cx + s * 0.95, h + 2.24, cz - 0.05), V(cx + s * 1.25, h + 2.5, cz), V(cx + s * 0.95, h + 2.24, cz + 0.05), V(cx + s * 0.8, h + 2.18, cz)], shade(k.thatch, -0.1));
        else for (let s = -1; s <= 1; s += 2) stake(mb, cx + s * 0.86, h - 0.1, cz, 1.0, k.wood);
        return true;
      }
      if (style === 'celt' || style === 'german') {
        // 木构门塔：两座方木塔 + 门上的走道与护栏
        for (let s = -1; s <= 1; s += 2) {
          const x = cx + s * 0.72;
          mb.box(V(x, h + 0.85, cz), V(0.5, 1.9, 0.56), k.wood);
          for (let i = -1; i <= 1; i += 2) stake(mb, x + i * 0.16, h + 1.8, cz, 0.2, shade(k.wood, 0.05));
        }
        mb.box(V(cx, h + 1.4, cz), V(1.0, 0.12, 0.6), shade(k.wood, 0.06));
        mb.box(V(cx, h + 1.62, cz - 0.27), V(1.0, 0.3, 0.05), k.wood);
        mb.box(V(cx, h + 0.6, cz), V(0.94, 1.1, 0.1), shade(k.wood, -0.12));
        return true;
      }
      if (style === 'steppe') {
        // 车阵口：两辆篷车 + 两杆马尾纛
        for (let s = -1; s <= 1; s += 2) {
          const x = cx + s * 0.62;
          mb.box(V(x, h + 0.32, cz), V(0.56, 0.3, 0.9), k.wood);
          mb.box(V(x, h + 0.15, cz - 0.3), V(0.6, 0.3, 0.06), shade(k.wood, -0.2));
          mb.box(V(x, h + 0.15, cz + 0.3), V(0.6, 0.3, 0.06), shade(k.wood, -0.2));
          mb.blob(V(x, h + 0.5, cz), V(0.3, 0.32, 0.46), k.felt, 3 + s);
          standard(mb, x + s * 0.2, h, cz - 0.42, 2.0, k.hair);
        }
        return true;
      }
      return false;
    }
    // 本阵格（城中央）：主体偏北 0.55，部队站在南侧前方；旗帜由调用方照旧插在东北角
    function keep(mb, style, cx, h, cz) {
      const k = col(style), z = cz + 0.55;
      if (style === 'roman') {
        // 列柱神庙：台基、前后两排柱、红瓦三角山墙朝南
        mb.box(V(cx, h + 0.12, z), V(1.7, 0.24, 1.0), shade(k.marble, -0.06));
        mb.box(V(cx, h + 0.28, z), V(1.55, 0.1, 0.9), k.marble);
        mb.box(V(cx, h + 0.7, z + 0.12), V(1.0, 0.75, 0.5), shade(k.marble, -0.04));
        for (let i = 0; i < 4; i++) for (const dz of [-0.36, 0.36]) {
          const x = cx - 0.6 + i * 0.4;
          mb.cylinder(V(x, h + 0.33, z + dz), 0.075, 0.066, 0.76, 6, k.marble, true);
        }
        mb.box(V(cx, h + 1.16, z), V(1.6, 0.16, 0.96), k.marble);
        gable(mb, cx, h + 1.24, z, 1.7, 1.05, 0.42, k.roof, true);
        return true;
      }
      if (style === 'persia' || style === 'arab') {
        // 平顶宫殿 + 正面伊万 + 穹顶
        mb.box(V(cx, h + 0.5, z + 0.05), V(1.45, 0.9, 0.85), k.wall);
        mb.box(V(cx, h + 0.68, z - 0.38), V(0.8, 1.26, 0.14), shade(k.wall, 0.04));
        mb.box(V(cx, h + 0.55, z - 0.455), V(0.46, 0.78, 0.03), k.door);
        mb.box(V(cx, h + 1.33, z - 0.38), V(0.86, 0.06, 0.16), k.trim);
        mb.cylinder(V(cx, h + 0.95, z + 0.12), 0.42, 0.42, 0.14, 10, shade(k.wall, 0.04), false);
        dome(mb, cx, h + 1.09, z + 0.12, 0.42, k.dome);
        for (let s = -1; s <= 1; s += 2) stepMerlon(mb, cx + s * 0.6, h + 0.95, z - 0.26, 0.5, k.wall);
        if (style === 'arab') mb.cone(V(cx, h + 1.5, z + 0.12), 0.04, 0.22, 5, k.trim);
        return true;
      }
      if (style === 'kushan' || style === 'tarim') {
        // 窣堵波（佛塔）：方台、鼓座、覆钵、平头、相轮
        const dc = style === 'kushan' ? k.dome : k.dome;
        mb.box(V(cx, h + 0.15, z), V(1.3, 0.3, 1.1), k.wall);
        mb.box(V(cx, h + 0.36, z), V(1.0, 0.12, 0.9), shade(k.wall, 0.05));
        mb.cylinder(V(cx, h + 0.42, z), 0.44, 0.44, 0.24, 12, shade(dc, -0.05), false);
        dome(mb, cx, h + 0.66, z, 0.44, dc);
        mb.box(V(cx, h + 1.15, z), V(0.2, 0.14, 0.2), k.trim);
        mb.cylinder(V(cx, h + 1.2, z), 0.025, 0.025, 0.55, 4, k.trim, false);
        for (let i = 0; i < 3; i++) mb.cylinder(V(cx, h + 1.32 + i * 0.13, z), 0.15 - i * 0.035, 0.15 - i * 0.035, 0.03, 8, k.trim, true);
        return true;
      }
      if (style === 'korea') {
        mb.box(V(cx, h + 0.18, z), V(1.6, 0.36, 0.8), k.wall);
        mb.box(V(cx, h + 0.75, z + 0.05), V(1.2, 0.8, 0.5), k.timber);
        mb.chineseRoof(V(cx, h + 1.15, z + 0.05), 1.9, 1.0, 0.75, k.roof);
        return true;
      }
      if (style === 'wa' || style === 'stilt') {
        // 高床殿：柱脚、地板、木壁、陡峭的茅草双坡顶（倭：脊端千木交叉；南海：鞍形翘脊）
        for (const dx of [-0.55, 0, 0.55]) for (const dz of [-0.3, 0.3]) mb.box(V(cx + dx, h + 0.3, z + dz), V(0.09, 0.6, 0.09), k.wood);
        mb.box(V(cx, h + 0.64, z), V(1.35, 0.08, 0.8), shade(k.wood, 0.05));
        mb.box(V(cx, h + 0.92, z), V(1.1, 0.5, 0.6), shade(k.wood, 0.12));
        gable(mb, cx, h + 1.15, z, 1.6, 1.0, 0.9, k.thatch, false);
        for (let s = -1; s <= 1; s += 2) {
          const x = cx + s * 0.8;
          if (style === 'wa') {
            sheet(mb, [V(x, h + 2.02, z - 0.02), V(x - 0.02 * s, h + 2.4, z - 0.22), V(x + 0.02 * s, h + 2.4, z - 0.18), V(x, h + 2.02, z + 0.02)], shade(k.wood, -0.05));
            sheet(mb, [V(x, h + 2.02, z + 0.02), V(x - 0.02 * s, h + 2.4, z + 0.22), V(x + 0.02 * s, h + 2.4, z + 0.18), V(x, h + 2.02, z - 0.02)], shade(k.wood, -0.05));
          } else sheet(mb, [V(x, h + 2.05, z - 0.06), V(x + s * 0.36, h + 2.4, z), V(x, h + 2.05, z + 0.06), V(x - s * 0.15, h + 1.99, z)], shade(k.thatch, -0.1));
        }
        return true;
      }
      if (style === 'celt') {
        // 圆形茅屋
        mb.cylinder(V(cx, h, z), 0.62, 0.62, 0.55, 12, k.wattle, false);
        mb.cylinder(V(cx, h + 0.5, z), 0.8, 0.06, 0.9, 12, k.thatch, false);
        mb.box(V(cx, h + 0.24, z - 0.6), V(0.3, 0.48, 0.06), shade(k.wood, -0.1));
        return true;
      }
      if (style === 'german') {
        // 长屋大厅
        mb.box(V(cx, h + 0.35, z), V(1.6, 0.7, 0.8), k.wood);
        gable(mb, cx, h + 0.7, z, 1.75, 0.95, 0.7, k.thatch, false);
        mb.box(V(cx, h + 0.3, z - 0.41), V(0.3, 0.55, 0.04), shade(k.wood, -0.18));
        return true;
      }
      if (style === 'steppe') {
        // 金顶大帐 + 两杆马尾纛
        yurt(mb, cx, h, z, 0.66, k.felt, k.gold);
        for (let s = -1; s <= 1; s += 2) standard(mb, cx + s * 0.7, h, z - 0.4, 1.8, k.hair);
        return true;
      }
      return false;
    }
    return { of, wall, gate, keep, palm, col, stepMerlon, stake, standard, gable, MUD, TIMBER };
  })();

  // Unity CanvasScaler（参考 1600×900，match 0.6）对应的界面缩放
  function uiScale() {
    const w = Math.max(1, window.innerWidth || 1600), h = Math.max(1, window.innerHeight || 900);
    return Math.exp(0.4 * Math.log(w / 1600) + 0.6 * Math.log(h / 900));
  }

  // MapView.FlatDisc：带 UV 的水平方片（贴图决定形状）
  const discCache = new Map();
  function flatDisc(r) {
    let g = discCache.get(r);
    if (g) return g;
    const mb = new SG.MeshBuilder();
    mb.flatQuad(V(-r, 0, -r), V(-r, 0, r), V(r, 0, r), V(r, 0, -r), C(1, 1, 1));
    g = mb.toGeometry();
    discCache.set(r, g);
    return g;
  }

  // 移动 / 攻击范围的格子贴图：圆角方块，内部半透明、边缘发亮、外缘柔光
  let tileTex = null;
  function tileTexture() {
    if (tileTex) return tileTex;
    const n = 64, data = new Uint8Array(n * n * 4);
    const half = 0.84, rad = 0.24;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const u = (x + 0.5) / n * 2 - 1, v = (y + 0.5) / n * 2 - 1;
        const qx = Math.abs(u) - (half - rad), qy = Math.abs(v) - (half - rad);
        const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rad;
        let a;
        // 内部填充接近 Unity SoftDot 中心的不透明度（高亮在草地上需清晰可辨）
        if (d < 0) a = 0.62 + 0.3 * M.smoothStep(0, 1, 1 + d / 0.35);
        else a = 0.75 * Math.exp(-d / 0.05);
        a = Math.max(a, Math.exp(-(d / 0.04) * (d / 0.04)));
        const i = (y * n + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = 255;
        data[i + 3] = Math.round(M.clamp01(a) * 255);
      }
    tileTex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
    tileTex.wrapS = tileTex.wrapT = THREE.ClampToEdgeWrapping;
    tileTex.magFilter = THREE.LinearFilter;
    tileTex.minFilter = THREE.LinearMipmapLinearFilter;
    tileTex.generateMipmaps = true;
    tileTex.needsUpdate = true;
    return tileTex;
  }

  // GLSL 式 smoothstep（注意 M.smoothStep 是 Unity 语义：在 from..to 间平滑插值）
  function sstep(e0, e1, x) { const t = M.clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); }

  // 火舌贴图：上尖下圆的水滴形（第 0 行 = 点精灵顶部，gl_PointCoord 原点在左上）
  let flameTex = null;
  function flameTexture() {
    if (flameTex) return flameTex;
    const n = 64, data = new Uint8Array(n * n * 4);
    const yc = 0.63, r = 0.31, yt = 0.02;
    for (let py = 0; py < n; py++)
      for (let px = 0; px < n; px++) {
        const x = (px + 0.5) / n - 0.5, y = (py + 0.5) / n;
        let d;
        if (y >= yc) d = Math.hypot(x, (y - yc) * 1.08) / r;
        else if (y > yt) d = Math.abs(x) / Math.max(1e-4, r * Math.pow((y - yt) / (yc - yt), 0.8));
        else d = 9;
        let a = 1 - sstep(0.42, 1, d);
        a *= sstep(yt, yt + 0.32, y);           // 火舌尖端渐隐
        const i = (py * n + px) * 4;
        data[i] = data[i + 1] = data[i + 2] = 255;
        data[i + 3] = Math.round(M.clamp01(a) * 255);
      }
    flameTex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
    flameTex.wrapS = flameTex.wrapT = THREE.ClampToEdgeWrapping;
    flameTex.magFilter = THREE.LinearFilter;
    flameTex.minFilter = THREE.LinearMipmapLinearFilter;
    flameTex.generateMipmaps = true;
    flameTex.needsUpdate = true;
    return flameTex;
  }

  // ------------------------------------------------------------- 样式 --
  function injectStyle() {
    if (typeof document === 'undefined' || document.getElementById('sg-battle-view-style')) return;
    const s = document.createElement('style');
    s.id = 'sg-battle-view-style';
    // 层级：部队标签用负 z-index（标签层自身是层叠上下文），伤害飘字（z auto）始终压在最上面；
    // 选中部队 > 主将 > 其他。避让排布每帧再按优先级细排（见 BattleView._layoutLabels）。
    s.textContent = `
.sg-uinfo-anchor{position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;z-index:-30;}
.sg-uinfo-anchor.cmd{z-index:-20;}
.sg-uinfo-anchor.sel{z-index:-10;}
.sg-uinfo-anchor .sg-stem{position:absolute;left:-1px;bottom:0;width:2px;height:0;opacity:0;border-radius:1px;
  background:linear-gradient(0deg,rgba(243,201,105,.25),rgba(243,201,105,.75));box-shadow:0 0 2px rgba(0,0,0,.6);}
.sg-uinfo-anchor .sg-stem::after{content:"";position:absolute;left:-2px;bottom:-3px;width:6px;height:6px;border-radius:50%;
  background:#f3c969;box-shadow:0 0 3px rgba(0,0,0,.7);}
.sg-uinfo{position:absolute;left:0;bottom:.35em;transform:translateX(-50%);box-sizing:border-box;
  font:600 clamp(11px,calc(1.0vmin + .45vmax),16px)/1.2 "SG Latin","SG Kai","PingFang SC","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif,"WenQuanYi Zen Hei";
  color:#f5eddb;white-space:nowrap;min-width:6.6em;padding:.3em .6em .45em 1.0em;text-align:center;
  background:linear-gradient(180deg,rgba(17, 46, 44, .88),rgba(6, 16, 16, .82));
  border:1px solid rgba(124, 116, 80, .302);border-radius:.55em;
  box-shadow:0 .3em .9em rgba(0,0,0,.38),inset 0 1px 0 rgba(255,255,255,.09);
  -webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);text-shadow:0 1px 2px rgba(0,0,0,.7);
  transition:opacity .2s ease;}
.sg-uinfo.cmd{border-color:rgba(124, 116, 80, .612);}
.sg-uinfo .sg-stripe{position:absolute;left:.25em;top:.25em;bottom:.25em;width:.34em;border-radius:.2em;
  box-shadow:0 0 .4em rgba(255,255,255,.18);}
.sg-uinfo .sg-star{color:#f3c969;margin-right:.18em;}
.sg-uinfo .sg-tr{font-size:.8em;font-weight:500;color:#d8cfbb;margin-left:.5em;font-variant-numeric:tabular-nums;}
.sg-uinfo .sg-bar{height:.36em;margin-top:.26em;background:rgba(0,0,0,.5);border-radius:.2em;overflow:hidden;
  box-shadow:inset 0 0 0 1px rgba(255,255,255,.05);}
.sg-uinfo .sg-bar>i{display:block;height:100%;border-radius:.2em;transition:width .35s ease;}
.sg-uinfo.sel{border-color:rgba(124, 116, 80, .684);box-shadow:0 .3em .9em rgba(0,0,0,.38),0 0 0 1px rgba(124, 116, 80, .252),inset 0 1px 0 rgba(255,255,255,.09);}
/* 第六版：第三方（贼寇 / 隐士 / 商队）与伏兵的名牌、地图标记 */
.sg-uinfo .sg-utag{display:inline-block;font-size:.72em;line-height:1.25;padding:0 .28em;margin-right:.3em;border-radius:.25em;vertical-align:.08em;
  color:#1b130a;background:#e0a040;box-shadow:0 0 0 1px rgba(0,0,0,.35);font-family:var(--f-brush,inherit);}
.sg-uinfo .sg-utag.hid{background:#5e7a5a;color:#eef3e4;}
.sg-uinfo.side2{border-color:rgba(124, 116, 80, .432);}
.sg-uinfo.hid{opacity:.78;border-style:dashed;}
.sg-bmark{position:absolute;left:0;top:0;transform:translate(-50%,-100%);pointer-events:none;z-index:-25;display:flex;align-items:center;gap:.3em;
  font:600 clamp(11px,calc(.9vmin + .4vmax),15px)/1.1 "SG Kai","PingFang SC","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif;color:#f5eddb;white-space:nowrap;
  text-shadow:0 1px 2px rgba(0,0,0,.8);}
.sg-bmark b{display:inline-grid;place-items:center;width:1.7em;height:1.7em;border-radius:.3em;font-family:var(--f-brush,inherit);font-size:1.15em;
  color:#fff7e6;background:var(--c);border:1px solid rgba(124, 116, 80, .504);box-shadow:0 .2em .6em rgba(0,0,0,.45),inset 0 0 .4em rgba(0,0,0,.35);
  animation:sgBmark 1.6s ease-in-out infinite;}
.sg-bmark span{padding:.12em .4em;border-radius:.3em;background:rgba(5, 13, 12, .72);border:1px solid rgba(124, 116, 80, .252);}
@keyframes sgBmark{0%,100%{transform:translateY(0)}50%{transform:translateY(-.18em)}}
.sg-side2{color:#e0a040;}
.sg-postag{color:#e8c25a;}
.sg-scout{display:flex;flex-direction:column;gap:.5em;text-align:left;}
.sg-scout-row{display:flex;gap:.65em;align-items:flex-start;line-height:1.45;}
.sg-scout-row>b{flex:none;display:inline-grid;place-items:center;width:1.75em;height:1.75em;margin-top:-.1em;border-radius:.3em;
  font-family:var(--f-brush,inherit);font-weight:400;color:#fff3dc;background:var(--v6-zhu,#a3301e);box-shadow:inset 0 0 0 1px rgba(124, 116, 80, .252),0 .1em .3em rgba(0,0,0,.4);}
.sg-scout-row.k-band>b{background:#8a5a2b;}
.sg-scout-row.k-enc>b{background:var(--v6-gold,#d6b26a);color:#1b130a;}
.sg-scout-row.k-hint>b{background:#5e7a5a;}
.sg-scout-row.k-force>b,.sg-scout-row.k-food>b{background:#3d4a5c;}
.sg-scout-row.k-hint>span{color:#b9c9b0;font-style:italic;}
.sg-reward{display:flex;gap:1em;align-items:center;text-align:left;}
.sg-reward-icon{flex:none;filter:drop-shadow(0 .2em .5em rgba(0,0,0,.5));}
.sg-reward-text{display:flex;flex-direction:column;gap:.3em;line-height:1.45;}
.sg-reward-name{font-family:var(--f-brush,inherit);font-size:1.4em;color:var(--v6-gold-hi,#ecd39a);}
.sg-reward-name small{font-family:inherit;font-size:.6em;margin-left:.5em;padding:.05em .4em;border-radius:.3em;border:1px solid currentColor;vertical-align:.2em;}
.sg-reward-name.r-epic{color:#d2a8ff;}
.sg-reward-name.r-legendary{color:#ffb75e;}
.sg-reward-name.r-rare{color:#8cc4ff;}
@media (max-height:540px){
  .sg-scout{gap:.3em;font-size:.92em;}
  .sg-reward-text{font-size:.92em;}
  .sg-post-note,.sg-post-note+br{display:none;}
}
@media (max-height:540px){
  .sg-bmark span{display:none;}
  .sg-uinfo{font-size:11px;min-width:0;padding:.22em .5em .34em .9em;border-radius:.45em;
    box-shadow:0 .2em .5em rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.08);}
  .sg-uinfo .sg-stripe{left:.22em;top:.22em;bottom:.22em;width:.3em;}
  .sg-uinfo .sg-star{margin-right:.08em;}
  .sg-uinfo .sg-tr{display:none;margin-left:.35em;}
  .sg-uinfo.sel .sg-tr{display:inline;}
  .sg-uinfo .sg-bar{height:.32em;margin-top:.2em;}
}
`;
    (document.head || document.documentElement).appendChild(s);
  }

  // ============================================================ 粒子系统 --
  const PARTICLE_VS = `
attribute vec4 aColor;
attribute float aSize;
uniform float uScale;
varying vec4 vColor;
void main() {
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4( position, 1.0 );
  gl_PointSize = max( 1.0, aSize * uScale / max( 0.05, - mv.z ) );
  gl_Position = projectionMatrix * mv;
}`;
  const PARTICLE_FS = `
uniform sampler2D uMap;
uniform float uSoft;
varying vec4 vColor;
void main() {
  float a = pow( texture2D( uMap, gl_PointCoord ).a, uSoft ) * vColor.a;
  if ( a < 0.004 ) discard;
  gl_FragColor = vec4( vColor.rgb, a );
}`;

  class ParticlePool {
    // blending：THREE.AdditiveBlending（火焰、火花）或 THREE.NormalBlending（烟尘）；map 缺省为柔光点
    constructor(max, blending, soft, renderOrder, map) {
      this.max = max;
      this.parts = [];
      this.pos = new Float32Array(max * 3);
      this.col = new Float32Array(max * 4);
      this.size = new Float32Array(max);
      const g = new THREE.BufferGeometry();
      this.aPos = new THREE.BufferAttribute(this.pos, 3); this.aPos.setUsage(THREE.DynamicDrawUsage);
      this.aCol = new THREE.BufferAttribute(this.col, 4); this.aCol.setUsage(THREE.DynamicDrawUsage);
      this.aSize = new THREE.BufferAttribute(this.size, 1); this.aSize.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('position', this.aPos);
      g.setAttribute('aColor', this.aCol);
      g.setAttribute('aSize', this.aSize);
      g.setDrawRange(0, 0);
      this.geometry = g;
      this.material = new THREE.ShaderMaterial({
        uniforms: { uMap: { value: map || SG.Gfx.softDotTexture }, uScale: { value: 600 }, uSoft: { value: soft } },
        vertexShader: PARTICLE_VS, fragmentShader: PARTICLE_FS,
        transparent: true, depthWrite: false, depthTest: true, blending, fog: false,
      });
      this.points = new THREE.Points(g, this.material);
      this.points.frustumCulled = false;
      this.points.renderOrder = renderOrder;
    }
    add(p) {
      if (this.parts.length >= this.max) this.parts.shift();
      this.parts.push(p);
    }
    update(dt, scale) {
      this.material.uniforms.uScale.value = scale;
      const P = this.parts;
      let n = 0;
      for (let i = 0; i < P.length; i++) {
        const p = P[i];
        p.age += dt;
        if (p.age >= p.life) continue;
        p.vy -= p.grav * GRAVITY * dt;
        if (p.drag) { const k = Math.max(0, 1 - p.drag * dt); p.vx *= k; p.vy *= k; p.vz *= k; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        P[n++] = p;
      }
      P.length = n;
      for (let i = 0; i < n; i++) {
        const p = P[i];
        const t = p.age / p.life;
        const fade = p.fadeIn > 0 ? Math.min(1, t / p.fadeIn) : 1;
        this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
        this.col[i * 4] = p.r + (p.r1 - p.r) * t; this.col[i * 4 + 1] = p.g + (p.g1 - p.g) * t; this.col[i * 4 + 2] = p.b + (p.b1 - p.b) * t;
        // 透明度 1 → 0（C# 渐变为线性；ac > 1 时前半段保持不透明，如火舌 a·(1−t²)）
        this.col[i * 4 + 3] = p.a * (p.ac === 1 ? 1 - t : 1 - Math.pow(t, p.ac)) * fade;
        this.size[i] = p.size * M.lerpUnclamped(1, p.sizeEnd, t);          // 尺寸 1 → sizeEnd
      }
      this.geometry.setDrawRange(0, n);
      if (n > 0) { this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.aSize.needsUpdate = true; }
    }
    clear() { this.parts.length = 0; this.geometry.setDrawRange(0, 0); }
    dispose() { this.geometry.dispose(); this.material.dispose(); }
  }

  // 球内随机点
  function inSphere() {
    for (;;) {
      const x = Math.random() * 2 - 1, y = Math.random() * 2 - 1, z = Math.random() * 2 - 1;
      const d = x * x + y * y + z * z;
      if (d <= 1 && d > 1e-6) return { x, y, z, d: Math.sqrt(d) };
    }
  }

  // ==================================================== 第三版：平滑战场 --
  // DESIGN-V3 §1 / §2：地块不再是平涂的方块，而是一张连续的平滑地形——高度取自 js/battle-terrain.js 对世界地图的取样
  // （model.terrain.grid；没有时由地块类型合成），按地块类型塑形（山岳为圆润的峰群、山丘为缓丘、河川为河道、水域为湖海），
  // 地形着色器（SG.Gfx.terrainMaterial 顶点版）按群落 / 坡度 / 高度混合草地、泥土、农田、沙、岩石、雪，
  // 着色器里再叠加淡淡的格线与棋盘边框（棋盘外的远景略暗）。水面、圆润的树、石块、草丛为实例化网格；
  // 城墙、城门、本阵为平滑细致的模型（砖石材质）。部队用 js/figure.js 的人物模型（骑马的主将 + 实例化的士兵）。
  const BASE_Y = 0.6;              // 平原地面高度（世界坐标；地形着色器在 y < 0.48 处铺沙滩，水边因而是沙岸）
  const WATER_Y = 0.12;            // 水面高度
  const WADE_Y = WATER_Y - 0.08;   // 河川格中部队站立的高度（涉水）
  const SUB_IN = 5, SUB_OUT = 2, SUB_FAR = 1;   // 每格网格分段：棋盘内（含一格外缘）/ 棋盘外 7 格 / 更远
  const EXT_X = 16, EXT_Y = 14;    // 棋盘外延伸的格数（远景，与 battle-terrain 的取样边距一致）
  const MID_EXT = 7;
  const FIG_S = 0.7;               // 人物模型（米）→ 战场（世界单位）：骑马的主将约 1.6、步兵约 1.3（第三版修订：0.6 → 0.7，默认镜头下更易辨认）
  const BIOME_TINT = [[0.38, 0.6, 0.3], [0.6, 0.6, 0.37], [0.8, 0.69, 0.47], [0.25, 0.55, 0.24], [0.6, 0.6, 0.34], [0.5, 0.57, 0.33], [0.3, 0.47, 0.32], [0.55, 0.53, 0.4]];
  const BIOME_ARID = [0, 0.35, 1, 0, 0.3, 0.15, 0, 0.1];       // 各群落的干旱度（草丛、林木的多少）
  const FOREST_TINT = [0.21, 0.4, 0.21], DIRT_TINT = [0.55, 0.45, 0.32];
  const TERRAIN_WATER = 8;          // SG.BattleTerrain.Water（深水：湖、海）
  const COLD = [0.85, 0.85, 0.45, 0, 0, 0.6, 1, 1];               // 各群落山顶积雪的程度（BIOMES 顺序）
  // 平原上的村舍样式（按战场所在城池的文化；表中没有的按 SG.cultureBase 回退）
  const HUT_OF = { han: 'han', korea: 'han', wa: 'han', roman: 'tile', persia: 'flat', arab: 'flat', africa: 'flat', moor: 'flat', tarim: 'flat', kushan: 'flat', india: 'thatch',
    seasia: 'stilt', nanman: 'stilt', yi: 'stilt', celt: 'round', german: 'long', steppe: 'yurt', sarmatian: 'yurt' };
  const FLOWER_COLS = [[1, 0.97, 0.88], [1, 0.84, 0.32], [0.98, 0.6, 0.66], [0.76, 0.64, 0.98], [1, 0.5, 0.36]];

  function sm(e0, e1, x) { const t = M.clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); }
  function crw(t, w) { const t2 = t * t, t3 = t2 * t; w[0] = (-t3 + 2 * t2 - t) / 2; w[1] = (3 * t3 - 5 * t2 + 2) / 2; w[2] = (-3 * t3 + 4 * t2 + t) / 2; w[3] = (t3 - t2) / 2; return w; }
  const _wa = [0, 0, 0, 0], _wb = [0, 0, 0, 0];
  // 规则栅格（nx × ny，a[j * nx + i]）的 Catmull-Rom 双三次插值 / 双线性插值；fi, fj 为栅格坐标（越界取边）
  function bicubic(a, nx, ny, fi, fj) {
    fi = fi < 0 ? 0 : fi > nx - 1 ? nx - 1 : fi; fj = fj < 0 ? 0 : fj > ny - 1 ? ny - 1 : fj;
    const i = Math.min(nx - 2, Math.floor(fi)), j = Math.min(ny - 2, Math.floor(fj));
    const wx = crw(fi - i, _wa), wy = crw(fj - j, _wb);
    let s = 0;
    for (let b = 0; b < 4; b++) {
      const jj = Math.max(0, Math.min(ny - 1, j - 1 + b)) * nx;
      let r = 0;
      for (let q = 0; q < 4; q++) r += wx[q] * a[jj + Math.max(0, Math.min(nx - 1, i - 1 + q))];
      s += wy[b] * r;
    }
    return s;
  }
  function bilinear(a, nx, ny, fi, fj) {
    fi = fi < 0 ? 0 : fi > nx - 1.0001 ? nx - 1.0001 : fi; fj = fj < 0 ? 0 : fj > ny - 1.0001 ? ny - 1.0001 : fj;
    const i = Math.floor(fi), j = Math.floor(fj), tx = fi - i, ty = fj - j, o = j * nx + i;
    return (a[o] * (1 - tx) + a[o + 1] * tx) * (1 - ty) + (a[o + nx] * (1 - tx) + a[o + nx + 1] * tx) * ty;
  }
  function fbm2(x, y) { return M.perlinNoise(x, y) * 0.6 + M.perlinNoise(x * 2.03 + 17.1, y * 2.03 + 5.3) * 0.3 + M.perlinNoise(x * 4.1 + 3.7, y * 4.1 + 29.9) * 0.1; }

  // 没有世界地图取样时（旧版随机地形、测试用的假模型）：按地块类型与噪声合成同样格式的取样栅格
  function synthGrid(m, kind) {
    const Tn = TR(), W = m.W, H = m.H, step = 0.5;
    const nu = Math.round((W + 2 * EXT_X) / step) + 1, nv = Math.round((H + 2 * EXT_Y) / step) + 1, N = nu * nv;
    const G = {
      nu, nv, u0: -EXT_X - 0.5, v0: -EXT_Y - 0.5, step, synth: true,
      h: new Float32Array(N), slope: new Float32Array(N), water: new Uint8Array(N), forest: new Float32Array(N), farm: new Float32Array(N),
      sand: new Float32Array(N), snow: new Float32Array(N), biome: new Uint8Array(N), road: new Float32Array(N).fill(999), river: new Float32Array(N).fill(99), coast: new Float32Array(N),
    };
    const bi = { arid: 2, steppe: 1, tropic: 3 }[kind] || 0;
    const sd = (((m.setup && m.setup.target ? m.setup.target.id : 0) | 0) * 13.37) % 100;
    const ca = m.castle || { x: W - 3, y: H >> 1 };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const u = G.u0 + i * step, v = G.v0 + j * step, o = j * nu + i;
      const de = Math.max(-0.5 - u, u - (W - 0.5), -0.5 - v, v - (H - 0.5), 0);
      const n = fbm2(u * 0.11 + sd, v * 0.11 + sd * 0.7);
      G.h[o] = (n - 0.42) * 1.2 + Math.max(0, de - 3) * 0.16 * (0.5 + n);
      G.forest[o] = sm(0.55, 0.68, fbm2(u * 0.16 + 40 + sd, v * 0.16 + 11)) * (bi === 2 ? 0.15 : 1);
      G.biome[o] = bi; G.sand[o] = bi === 2 ? 0.7 : 0;
      G.farm[o] = bi === 2 ? 0 : sm(0.5, 0.62, fbm2(u * 0.2 + 70, v * 0.2 + sd)) * sm(9, 3, Math.hypot(u - ca.x, v - ca.y));
    }
    // 棋盘边上的河格向外延伸成河（远景里河流不在棋盘边缘戛然而止）
    const carve = (x, y, dx, dy) => {
      for (let k = 0; k <= EXT_X * 2 + 2; k++) {
        const u = x + dx * k * 0.5, v = y + dy * k * 0.5 + Math.sin(k * 0.7 + x) * 0.15 * k * 0.1;
        const i = Math.round((u - G.u0) / step), jj = Math.round((v - G.v0) / step);
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
          const ii = i + a, j2 = jj + b;
          if (ii < 0 || j2 < 0 || ii >= nu || j2 >= nv) continue;
          const d = Math.hypot(a, b) * 0.5;
          const o = j2 * nu + ii;
          G.river[o] = Math.min(G.river[o], d * 0.9);
          if (d < 0.3) G.water[o] = 1;
        }
      }
    };
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
      if (m.map[x][y] !== Tn.River) continue;
      if (y === 0) carve(x, y, 0, -1);
      if (y === H - 1) carve(x, y, 0, 1);
      if (x === 0) carve(x, y, -1, 0);
    }
    return G;
  }

  // 战场地形模型：高度函数（格坐标 u, v；格子中心为整数）、取样场、地块遮罩
  function terrainModel(view) {
    const m = view.model, Tn = TR(), W = m.W, H = m.H;
    const Tr = (m.terrain && m.terrain.grid && m.terrain.W === W && m.terrain.H === H) ? m.terrain : null;
    const G = Tr ? Tr.grid : synthGrid(m, view.look.groundKind);
    const h0 = Tr ? Tr.h0 : 0;
    const nu = G.nu, nv = G.nv;
    const gi = u => (u - G.u0) / G.step, gj = v => (v - G.v0) / G.step;
    const ca = m.castle || { x: W - 3, y: H >> 1 };
    const inFort = (x, y) => x >= ca.x - 2 && x <= ca.x + 2 && y >= ca.y - 2 && y <= ca.y + 2;
    const bridges = new Map();
    if (Tr && Tr.bridges) for (const b of Tr.bridges) bridges.set(b.x + ',' + b.y, b);
    // 取样场的世界高度（棋盘外的远景）
    const Hs = new Float32Array(nu * nv);
    for (let o = 0; o < Hs.length; o++) {
      const w = G.water[o], ha = G.h[o], rel = ha - h0, rv = G.river[o];
      let y;
      if (w >= 2) y = WATER_Y - 0.42 - Math.min(1.1, Math.max(0, -ha) * 0.35);
      else if (w === 1 || rv < 0.36) y = WATER_Y - 0.36;
      else {
        // 相对城池地面的起伏；低地（世界地图的海滩带，绝对高度 < 0.5）保持绝对高度，沙滩只出现在真正的海岸 / 河岸
        y = BASE_Y + (rel > 0 ? 3.0 * Math.tanh(rel / 3.0) : Math.max(rel, -0.1));
        const habs = G.synth ? ha + 0.9 : ha;   // 合成的栅格没有绝对高度：视同内陆
        y = M.lerp(Math.max(habs, WATER_Y + 0.02), Math.max(y, 0.5), sm(0.3, 0.6, habs));
        if (rv < 1.1) y = Math.min(y, M.lerp(WATER_Y + 0.1, y, sm(0.36, 1.1, rv)));
      }
      Hs[o] = y;
    }
    // 地块目标高度与遮罩（格子中心为栅格点）
    const N = W * H, tgt = new Float32Array(N), relA = new Float32Array(N);
    const mk = () => new Float32Array(N);
    const mask = { forest: mk(), mountain: mk(), hill: mk(), wet: mk(), plain: mk(), fort: mk(), shoal: mk() };
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
      const t = m.map[x][y], o = y * W + x;
      const rel = bilinear(G.h, nu, nv, gi(x), gj(y)) - h0;
      relA[y * W + x] = rel;
      let h;
      if (inFort(x, y)) { h = BASE_Y + 0.06; mask.fort[o] = 1; }
      else if (bridges.has(x + ',' + y)) { h = WATER_Y - 0.4; mask.wet[o] = 1; }
      else switch (t) {
        case Tn.Mountain: h = BASE_Y + 1.3 + M.clamp(rel * 0.15, 0, 0.35); mask.mountain[o] = 1; break;
        case Tn.Hill: h = BASE_Y + 0.32 + M.clamp(rel * 0.1, 0, 0.16); mask.hill[o] = 1; break;
        // 河川；在湖海里的河川格是浅滩（登陆、涉渡）：水浅、看得见沙底
        case Tn.River: { const sea = (G.water[Math.round(gj(y)) * nu + Math.round(gi(x))] | 0) >= 2; h = sea ? WATER_Y - 0.2 : WATER_Y - 0.4; mask.wet[o] = 1; if (sea) mask.shoal[o] = 1; break; }
        case TERRAIN_WATER: h = WATER_Y - 0.9; mask.wet[o] = 1; break;
        case Tn.Forest: h = BASE_Y + M.clamp(rel * 0.45, -0.07, 0.3); mask.forest[o] = 1; break;
        default: h = BASE_Y + M.clamp(rel * 0.45, -0.07, 0.3); mask.plain[o] = 1;
      }
      tgt[o] = h;
    }
    // 第三版修订：水下的地面连续——深水（湖、海）按离岸距离逐格加深（岸边一格浅、三格外最深），再在水格之间做一次 3×3 平滑，
    // 不再是一格一个台阶的深浅方块；河川格保持原深度
    {
      const wetT = (x, y) => x >= 0 && y >= 0 && x < W && y < H && mask.wet[y * W + x] > 0;
      const dist = new Float32Array(N).fill(99);
      for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
        if (!wetT(x, y)) continue;
        let best = 99;
        for (let yy = Math.max(0, y - 4); yy <= Math.min(H - 1, y + 4); yy++) for (let xx = Math.max(0, x - 4); xx <= Math.min(W - 1, x + 4); xx++)
          if (!wetT(xx, yy)) best = Math.min(best, Math.hypot(xx - x, yy - y));
        dist[y * W + x] = best;
      }
      for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
        const o = y * W + x;
        if (m.map[x][y] === TERRAIN_WATER) tgt[o] = WATER_Y - 0.38 - 0.52 * sm(1, 3.2, dist[o]);
      }
      const t2 = tgt.slice();
      for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
        const o = y * W + x;
        if (!wetT(x, y) || m.map[x][y] !== TERRAIN_WATER) continue;
        let sw = 0, sv = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!wetT(x + dx, y + dy)) continue;
          const w = dx || dy ? 0.6 : 1;
          sw += w; sv += w * t2[(y + dy) * W + x + dx];
        }
        tgt[o] = sv / sw;
      }
    }
    // 山峰与丘顶的隆起：山岳是陡峭的尖峰（主峰 + 副峰，峰顶高出平原约 2.4–3 个单位，雪线以上积雪），
    // 山丘是每格一座圆润的小丘（丘顶高出平原约 0.9，相邻的丘之间有约 0.3 深的鞍部），一眼看得出一格一格的丘陵
    const seed = (Tr ? Tr.seed : ((m.setup && m.setup.target ? m.setup.target.id : 0) | 0) * 7919) | 0;
    const rnd = SG.SeededRandom(seed ^ 0x2b7e1516);
    const bumpAt = new Array(N).fill(null);
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
      const o = y * W + x, L = [];
      if (mask.mountain[o]) {
        // 第三版修订：峰高按世界地图上的相对起伏缩放（中原、两河的低山不再是高耸的雪峰）
        const ka = G.synth ? 1 : M.lerp(0.55, 1, sm(0.6, 2.2, relA[o]));
        L.push({ u: x + (rnd.nextDouble() - 0.5) * 0.36, v: y + (rnd.nextDouble() - 0.5) * 0.36, r: 0.92, a: (1.15 + rnd.nextDouble() * 0.55) * ka, peak: true });
        const a = rnd.nextDouble() * Math.PI * 2;
        L.push({ u: x + Math.cos(a) * 0.48, v: y + Math.sin(a) * 0.48, r: 0.58, a: (0.35 + rnd.nextDouble() * 0.35) * ka, peak: true });
      } else if (mask.hill[o]) {
        // 第三版修订：丘更低、位置与大小更随机，相邻的丘连成起伏的岗地（不再是一格一个的「棉被格」）
        const rr = rnd.nextDouble();
        L.push({ u: x + (rnd.nextDouble() - 0.5) * 0.5, v: y + (rnd.nextDouble() - 0.5) * 0.5, r: 0.75 + rr * 0.25, a: 0.26 + rnd.nextDouble() * 0.12 });
      }
      if (L.length) bumpAt[o] = L;
    }
    function heightAt(u, v) {
      let h = bicubic(Hs, nu, nv, gi(u), gj(v));
      const dx = Math.max(-0.5 - u, u - (W - 0.5), 0), dy = Math.max(-0.5 - v, v - (H - 0.5), 0), d = Math.sqrt(dx * dx + dy * dy);
      // 棋盘外的过渡：水面（浅滩 / 深水）只延伸约一格（攻方边的浅滩不再一路伸到画面外）
      const dB = 2.4 - 1.4 * bilinear(mask.wet, W, H, u, v);
      if (d < dB) {
        // 第三版修订：水岸与山脚附近对取样坐标做域扭曲（±0.3 格），岸线与山体轮廓不再沿着格线走；
        // 扭曲量在格子中心为 0（中心的地块类型不变）
        let su = u, sv = v;
        if (d <= 0) {
          const mw = bilinear(mask.wet, W, H, u, v), mm = bilinear(mask.mountain, W, H, u, v), ms = bilinear(mask.shoal, W, H, u, v);
          const k = Math.max(4 * mw * (1 - mw), 4 * mm * (1 - mm), 4 * ms * (1 - ms));
          if (k > 0.01) { su = u + 0.32 * k * (fbm2(u * 0.8 + 3.1, v * 0.8 + 0.7) - 0.5) * 2; sv = v + 0.32 * k * (fbm2(u * 0.8 + 0.3, v * 0.8 + 9.2) - 0.5) * 2; }
        }
        let b = bicubic(tgt, W, H, su, sv);
        const xi = Math.round(u), yi = Math.round(v);
        for (let yy = yi - 1; yy <= yi + 1; yy++) {
          if (yy < 0 || yy >= H) continue;
          for (let xx = xi - 1; xx <= xi + 1; xx++) {
            if (xx < 0 || xx >= W) continue;
            const L = bumpAt[yy * W + xx];
            if (!L) continue;
            for (let k = 0; k < L.length; k++) {
              const q = L[k], e = ((u - q.u) * (u - q.u) + (v - q.v) * (v - q.v)) / (q.r * q.r);
              if (e < 1) { if (q.peak) { const d = Math.max(0, 1 - Math.sqrt(e + 0.006)); b += q.a * Math.pow(d, 1.25) * (1.12 - 0.12 * d); } else b += q.a * (1 - e) * (1 - e); }
            }
          }
        }
        h = d <= 0 ? b : M.lerp(h, b, 1 - sm(0, dB, d));
      }
      // 丘陵：低频起伏把相邻的丘连成岗地
      if (d < 1) {
        const hk = bilinear(mask.hill, W, H, u, v);
        if (hk > 0.02) h += hk * (fbm2(u * 0.35 + 21.7, v * 0.35 + 4.1) - 0.45) * 0.5;
      }
      const amp = 0.05 + 0.24 * sm(BASE_Y + 0.45, BASE_Y + 1.8, h);
      h += (fbm2(u * 0.85 + 13.1, v * 0.85 + 7.7) - 0.5) * amp;
      // 山岳：脊状噪声（山脊、沟壑、岩棱）
      if (d < 1.2 && h > BASE_Y + 0.9) {
        const mk = bilinear(mask.mountain, W, H, u, v);
        if (mk > 0.02) { const r = 1 - Math.abs(M.perlinNoise(u * 1.7 + 5.3, v * 1.7 + 1.9) * 2 - 1); h += mk * (r * r - 0.4) * 0.42 * sm(BASE_Y + 0.9, BASE_Y + 1.8, h); }
      }
      return h;
    }
    const maskAt = (a, u, v) => bilinear(a, W, H, u, v);
    return { m, G, Tr, h0, W, H, gi, gj, Hs, tgt, mask, maskAt, heightAt, inFort, bridges, castle: ca, seed };
  }

  // 非均匀的网格轴：棋盘内（含一格外缘）每格 SUB_IN 段，其外 MID_EXT 格每格 SUB_OUT 段，更远每格 SUB_FAR 段
  function axisSegs(n, ext) {
    const lo = -ext - 0.5, in0 = -1.5, in1 = n + 0.5, hi = n - 0.5 + ext, m0 = Math.max(lo, in0 - MID_EXT), m1 = Math.min(hi, in1 + MID_EXT);
    const segs = [[lo, m0, SUB_FAR], [m0, in0, SUB_OUT], [in0, in1, SUB_IN], [in1, m1, SUB_OUT], [m1, hi, SUB_FAR]];
    let k = 0;
    return segs.filter(q => q[1] > q[0] + 1e-6).map(q => { const n1 = Math.round((q[1] - q[0]) * q[2]); const o = { a: q[0], b: q[1], sub: q[2], k0: k, n: n1 }; k += n1; return o; });
  }
  function terrainAxis(n, ext) {
    const a = [], S = axisSegs(n, ext);
    for (const q of S) for (let k = 0; k < q.n; k++) a.push(q.a + k / q.sub);
    a.push(S[S.length - 1].b);
    return a;
  }
  // 轴上的连续下标（格坐标 → 栅格坐标）
  function axisIndex(S, w) {
    for (const q of S) if (w < q.b || q === S[S.length - 1]) return q.k0 + (w - q.a) * q.sub;
    return -1;
  }

  // 格线与棋盘边框（注入地形着色器；sgBoard = (原点 x, 原点 z, W, H)，格坐标 = (世界 x − 原点, −世界 z − 原点) / 2）
  const GRID_PARS = 'uniform vec4 sgBoard;\nuniform float sgGridK;\n';
  const GRID_GLSL = `
	{
		vec2 bt = ( vec2( vSgW.x, - vSgW.z ) - sgBoard.xy ) * 0.5;
		vec2 dOut = max( max( - bt, bt - sgBoard.zw ), vec2( 0.0 ) );
		float outD = length( dOut );
		float ins = 1.0 - step( 1e-4, outD );
		vec2 g = abs( fract( bt ) - 0.5 );
		vec2 fw = max( fwidth( bt ), vec2( 1e-4 ) );
		vec2 ln2 = 1.0 - smoothstep( vec2( 0.0 ), fw * 1.3 + 0.012, vec2( 0.5 ) - g );
		float ln = max( ln2.x, ln2.y ) * ins;
		float far = 1.0 - smoothstep( 0.35, 0.9, max( fw.x, fw.y ) );
		diffuseColor.rgb *= 1.0 - sgGridK * ln * far;
		// 棋盘外：略暗、略褪色（可玩范围一目了然）；棋盘边缘一道细的暗边
		float o = smoothstep( 0.0, 1.6, outD );
		float lum = dot( diffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) );
		diffuseColor.rgb = mix( diffuseColor.rgb, mix( diffuseColor.rgb, vec3( lum ), 0.25 ) * 0.84, o );
		vec2 e = min( bt, sgBoard.zw - bt );
		float edge = ( 1.0 - smoothstep( 0.0, fw.x * 1.5 + 0.035, abs( min( e.x, e.y ) ) ) ) * step( - 0.05, min( e.x, e.y ) );
		diffuseColor.rgb *= 1.0 - 0.35 * edge;
	}
`;
  // 棋盘内的地块外观（aBt = (山丘, 山岳, 寒冷度, 0)）：山丘为干草色的赭黄草坡（丘顶亮、坡脚暗），
  // 山岳为三平面投影的岩石（带层理）、坡脚的碎石，雪线以上积雪（寒冷度按群落：热带无雪）
  const BT_GLSL = `
	{
		float sgHl = clamp( vSgBt.x, 0.0, 1.0 ), sgMt = clamp( vSgBt.y, 0.0, 1.0 );
		vec3 c = diffuseColor.rgb;
		if ( sgHl > 0.01 ) {
			float lum = dot( c, vec3( 0.3, 0.59, 0.11 ) );
			vec3 dry = vec3( 0.74, 0.69, 0.43 ) * ( 0.55 + 0.8 * lum ) * ( 0.86 + 0.28 * sgDF.r ) * ( 0.9 + 0.16 * smoothstep( 0.95, 1.45, sgH ) );
			c = mix( c, dry, sgHl * ( 0.3 + 0.3 * sgDM.g ) );
		}
		if ( sgMt > 0.01 ) {
			vec3 bw = sgN * sgN; bw *= bw; bw /= ( bw.x + bw.y + bw.z );
			float r = texture2D( sgDetB, vSgW.zy * 0.31 ).r * bw.x + texture2D( sgDetB, vSgW.xz * 0.31 ).r * bw.y + texture2D( sgDetB, vSgW.xy * 0.31 ).r * bw.z;
			float strata = 0.9 + 0.12 * sin( sgH * 7.0 + r * 4.0 );
			vec3 rock = mix( vec3( 0.36, 0.34, 0.32 ), vec3( 0.47, 0.42, 0.36 ), sgDM.r ) * ( 0.55 + 0.7 * r ) * strata;
			vec3 scree = vec3( 0.52, 0.48, 0.42 ) * ( 0.75 + 0.4 * sgDA.g );
			float base = 1.0 - smoothstep( 1.05, 1.7, sgH + ( sgDA.b - 0.5 ) * 0.3 );
			rock = mix( rock, scree, base * 0.6 );
			c = mix( c, rock, sgMt * ( 0.62 + 0.38 * smoothstep( 1.0, 1.9, sgH ) ) );
			float snow = smoothstep( 0.3, 0.6, vSgBt.z + ( sgDA.a - 0.5 ) * 0.35 + ( r - 0.5 ) * 0.3 ) * ( 1.0 - smoothstep( 0.6, 0.88, sgSlope ) );
			c = mix( c, vec3( 0.86, 0.88, 0.92 ) * ( 0.9 + 0.12 * sgDA.a ), snow );
		}
		diffuseColor.rgb = c;
	}
`;
  function battleTerrainMaterial(W, H) {
    const mat = SG.Gfx.terrainMaterial();
    const base = mat.onBeforeCompile;
    const u = { sgBoard: { value: new THREE.Vector4(ORIGIN.x, ORIGIN.z, W, H) }, sgGridK: { value: 0.16 } };
    mat.userData.boardUniforms = u;
    mat.onBeforeCompile = function battleTerrainCompile(shader, renderer) {
      base.call(this, shader, renderer);
      Object.assign(shader.uniforms, u);
      const key = 'diffuseColor.rgb = sgCol;';
      if (shader.fragmentShader.indexOf(key) >= 0) shader.fragmentShader = GRID_PARS + 'varying vec4 vSgBt;\n' + shader.fragmentShader.replace(key, key + BT_GLSL + GRID_GLSL);
      shader.vertexShader = 'attribute vec4 aBt;\nvarying vec4 vSgBt;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvSgBt = aBt;');
    };
    mat.customProgramCacheKey = () => 'sgBattleTerrain';
    mat.name = 'BattleTerrain';
    return mat;
  }

  // 登陆的船（MeshBuilder 坐标：x 东、z 北）：平滑的船壳（12 个横截面 × 8 段，首尾上翘、尖首），甲板、
  // 桅杆与鼓起的帆（阵营色）、两舷各三支桨；yaw 为船首相对正东的偏角
  function boatInto(mb, x0, y0, z0, yaw, sc, team, rnd) {
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const P = (lx, ly, lz) => V(x0 + (lx * cs - lz * sn) * sc, y0 + ly * sc, z0 + (lx * sn + lz * cs) * sc);
    const N = (nx, ny, nz) => V(nx * cs - nz * sn, ny, nx * sn + nz * cs);
    const L = 2.1, NS = 12, NA = 8;
    const beam = s => 0.36 * Math.pow(Math.max(0.02, Math.sin(Math.PI * s)), 0.55) + 0.015;
    const depth = s => 0.24 * (0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(Math.PI * s)), 0.5));
    const top = s => 0.1 + 0.22 * Math.pow(2 * s - 1, 2) * (s > 0.5 ? 1.25 : 1);
    const hp = (s, a) => [(s - 0.5) * L, top(s) - depth(s) * Math.sin(a), beam(s) * Math.cos(a)];
    const grid = [];
    for (let i = 0; i <= NS; i++) { const row = []; for (let j = 0; j <= NA; j++) row.push(hp(i / NS, Math.PI * j / NA)); grid.push(row); }
    const nrm = (i, j) => {
      const a = grid[Math.min(NS, i + 1)][j], b = grid[Math.max(0, i - 1)][j], c = grid[i][Math.min(NA, j + 1)], d = grid[i][Math.max(0, j - 1)];
      const ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2], vx = c[0] - d[0], vy = c[1] - d[1], vz = c[2] - d[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const p = grid[i][j], cxl = (p[0]) * 0.6, out = (p[0] - cxl) * nx + (p[1] - 0.05) * ny + p[2] * nz;
      const l = Math.hypot(nx, ny, nz) || 1, sg = out < 0 ? -1 : 1;
      return N(nx / l * sg, ny / l * sg, nz / l * sg);
    };
    const wood = C(0.42, 0.29, 0.17), woodD = C(0.3, 0.2, 0.12), deck = C(0.6, 0.47, 0.31);
    for (let i = 0; i < NS; i++) for (let j = 0; j < NA; j++) {
      const a = grid[i][j], b = grid[i + 1][j], c = grid[i + 1][j + 1], d = grid[i][j + 1];
      const k = j === 0 || j === NA - 1 ? woodD : wood;
      mb.triN(P(...a), P(...b), P(...c), nrm(i, j), nrm(i + 1, j), nrm(i + 1, j + 1), k);
      mb.triN(P(...a), P(...c), P(...d), nrm(i, j), nrm(i + 1, j + 1), nrm(i, j + 1), k);
    }
    const up = N(0, 1, 0);
    for (let i = 0; i < NS; i++) {
      const a = grid[i][0], b = grid[i + 1][0], c = grid[i + 1][NA], d = grid[i][NA], dy = -0.03;
      mb.triN(P(a[0], a[1] + dy, a[2]), P(b[0], b[1] + dy, b[2]), P(c[0], c[1] + dy, c[2]), up, up, up, deck);
      mb.triN(P(a[0], a[1] + dy, a[2]), P(c[0], c[1] + dy, c[2]), P(d[0], d[1] + dy, d[2]), up, up, up, deck);
    }
    // 桅杆、横桁与鼓帆（双面）
    const mx = 0.12, mh = 1.55;
    mb.tube([P(mx, 0.06, 0), P(mx, mh, 0)], [0.035, 0.025], 6, woodD, true);
    mb.tube([P(mx + 0.02, mh - 0.08, -0.55), P(mx + 0.02, mh - 0.08, 0.55)], [0.022, 0.022], 5, woodD, true);
    const sail = shade(team, 0.18), sailB = shade(team, -0.05), SU = 4, SV = 4;
    const sp = (a, b) => [mx + 0.05 + 0.22 * Math.sin(Math.PI * a) * (0.55 + 0.45 * Math.sin(Math.PI * b)), mh - 0.1 - b * 0.95, (a - 0.5) * 1.05 * (1 - 0.12 * b)];
    const sn2 = (a, b) => { const e = 0.01, p0 = sp(a, b), pa = sp(a + e, b), pb = sp(a, b + e);
      const ux = pa[0] - p0[0], uy = pa[1] - p0[1], uz = pa[2] - p0[2], vx = pb[0] - p0[0], vy = pb[1] - p0[1], vz = pb[2] - p0[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; return [nx / l, ny / l, nz / l]; };
    for (let i = 0; i < SU; i++) for (let j = 0; j < SV; j++) {
      const q = [[i / SU, j / SV], [(i + 1) / SU, j / SV], [(i + 1) / SU, (j + 1) / SV], [i / SU, (j + 1) / SV]];
      const pts = q.map(e => P(...sp(e[0], e[1]))), ns = q.map(e => sn2(e[0], e[1]));
      for (const sg of [1, -1]) {
        const nn = ns.map(e => N(e[0] * sg, e[1] * sg, e[2] * sg)), c = sg > 0 ? sail : sailB;
        mb.triN(pts[0], pts[1], pts[2], nn[0], nn[1], nn[2], c);
        mb.triN(pts[0], pts[2], pts[3], nn[0], nn[2], nn[3], c);
      }
    }
    // 桨：两舷各三支，略有参差
    for (const side of [1, -1]) for (let k = 0; k < 3; k++) {
      const s = 0.3 + k * 0.17, g = hp(s, side > 0 ? 0 : Math.PI), sw = (rnd.nextDouble() - 0.5) * 0.25;
      const a = P(g[0], g[1] + 0.02, g[2]), b = P(g[0] - 0.12 + sw, -0.04, g[2] + side * 0.62);
      mb.tube([a, b], [0.016, 0.016], 4, woodD, true);
      const t = P(g[0] - 0.12 + sw, -0.02, g[2] + side * 0.62), bl = P(g[0] - 0.12 + sw, -0.06, g[2] + side * 0.78);
      mb.tube([t, bl], [0.05, 0.035], 4, wood, true);
    }
  }

  // 棋盘内的树：逐实例的淡出（aFade 0 – 1 → 不透明度 1 – 0.75·aFade），挡住部队时变得半透明。
  // 材质为透明（写深度，renderOrder 5：在水面、高亮、光环之后绘制，透过淡去的树看得见它们与部队）
  function propFadeMaterial() {
    const mat = SG.Gfx.newLowPoly ? SG.Gfx.newLowPoly() : new SG.LowPolyMaterial();
    const base = mat.onBeforeCompile;
    mat.transparent = true;
    mat.depthWrite = true;
    mat.onBeforeCompile = function propFadeCompile(shader, renderer) {
      base.call(this, shader, renderer);
      shader.vertexShader = 'attribute float aFade;\nvarying float vSgFade;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvSgFade = aFade;');
      shader.fragmentShader = 'varying float vSgFade;\n' + shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n\tdiffuseColor.a *= 1.0 - 0.75 * vSgFade;');
    };
    mat.customProgramCacheKey = () => 'sgPropFade';
    mat.name = 'PropFade';
    return mat;
  }

  // ---- 实例化的树、石、草（模板几何体按种类缓存，各场战斗共用） --
  const PROP_TPL = {};
  // 小件点缀：不随「挡住部队时淡去」处理（本来就矮小）
  const SMALL_PROP = { rock: 1, tuft: 1, bush: 1, scrub: 1, hay: 1, fence: 1, flowers: 1, cairn: 1 };
  function propTemplate(kind) {
    if (PROP_TPL[kind]) return PROP_TPL[kind];
    const mb = new SG.MeshBuilder();
    const bark = C(0.4, 0.29, 0.18);
    switch (kind) {
      // 第三版修订：树冠一律平滑明暗（smoothN：法线向未起伏的椭球法线混合，轮廓仍有起伏），近景二级细分、
      // 远景（棋盘外）一级细分；杨（poplar）与云杉（spruce）不另建模板，用阔叶树 / 松的模板非等比缩放（不增加绘制次数）
      case 'broad':      // 阔叶树：平滑树干 + 圆润树冠（二级细分）+ 顶上一小团
        mb.lathe(V(0, 0, 0), [[0.09, 0], [0.06, 0.55], [0.035, 0.85]], 8, bark);
        mb.sphere(V(0, 0.98, 0), V(0.52, 0.46, 0.52), C(0.36, 0.56, 0.28), 2, { seed: 3, rough: 0.06, bottomShade: 0.3, smoothN: 0.6 });
        mb.sphere(V(0.18, 1.3, -0.08), V(0.28, 0.25, 0.28), C(0.42, 0.62, 0.32), 1, { seed: 7, rough: 0.03, bottomShade: 0.2, smoothN: 0.7 });
        break;
      case 'broadLo':    // 远景阔叶树
        mb.lathe(V(0, 0, 0), [[0.09, 0], [0.05, 0.6]], 5, bark);
        mb.sphere(V(0, 1.0, 0), V(0.55, 0.5, 0.55), C(0.38, 0.58, 0.29), 1, { seed: 5, rough: 0.05, bottomShade: 0.3, smoothN: 0.85 });
        break;
      case 'pine':       // 松：三层圆锥树冠（平滑法线）
      case 'pineLo':
        mb.lathe(V(0, 0, 0), [[0.08, 0], [0.04, 0.6]], 6, bark);
        for (const [y0, r0, h0, c] of [[0.3, 0.52, 0.8, C(0.22, 0.42, 0.26)], [0.72, 0.4, 0.7, C(0.26, 0.47, 0.29)], [1.1, 0.27, 0.58, C(0.3, 0.52, 0.32)]])
          mb.lathe(V(0, y0, 0), [[0, -0.02], [r0 * 0.96, 0.02], [r0, 0.07], [r0 * 0.45, h0 * 0.55], [0, h0]], kind === 'pine' ? 14 : 9, c);
        break;
      case 'palm': {     // 椰枣 / 椰树：弯曲树干 + 弧形羽叶
        const pts = [], rad = [];
        for (let i = 0; i <= 5; i++) { const t = i / 5; pts.push(V(Math.sin(t * 1.3) * 0.22, t * 1.75, 0)); rad.push(0.075 - t * 0.03); }
        mb.tube(pts, rad, 6, C(0.55, 0.43, 0.28), true);
        const top = pts[5];
        for (let i = 0; i < 7; i++) {
          const a = i * Math.PI * 2 / 7, ca = Math.cos(a), sa = Math.sin(a);
          const L = 0.72, mid = V(top.x + ca * L * 0.5, top.y + 0.12, top.z + sa * L * 0.5), tip = V(top.x + ca * L, top.y - 0.28, top.z + sa * L);
          const sx = -sa * 0.13, sz = ca * 0.13, leaf = shade(C(0.27, 0.5, 0.22), (i % 2) * 0.07);
          // 第三版修订：羽叶用平滑的朝上 / 朝下法线（同样的三角形数），不再一片片折面分明；叶基略暗、叶尖略亮
          const nU = V(ca * 0.3, 1, sa * 0.3), nD = V(-ca * 0.3, -1, -sa * 0.3), cB = shade(leaf, -0.14), cT = shade(leaf, 0.08);
          for (const f of [1, -1]) {
            const sd = V(mid.x + sx * f, mid.y - 0.03, mid.z + sz * f);
            for (const n of [nU, nD]) { mb.triN(top, sd, mid, n, n, n, cB, leaf, leaf); mb.triN(mid, sd, tip, n, n, n, leaf, leaf, cT); }
          }
        }
        break;
      }
      case 'cypress':    // 地中海柏：细高的尖塔形（平滑的旋转体，与攻击画面一致）
        mb.lathe(V(0, 0, 0), [[0.07, 0], [0.04, 0.3]], 6, bark);
        mb.lathe(V(0, 0.16, 0), [[0.03, 0], [0.24, 0.12], [0.3, 0.45], [0.26, 0.85], [0.16, 1.18], [0.06, 1.38], [0, 1.44]], 12, C(0.22, 0.4, 0.24));
        break;
      case 'acacia':     // 稀树草原：斜干分叉 + 伞形平顶
      case 'acaciaLo':
        mb.tube([V(0, 0, 0), V(0.05, 0.55, 0), V(0.12, 0.95, 0.03)], [0.07, 0.05, 0.035], 6, bark);
        if (kind === 'acacia') mb.tube([V(0.03, 0.45, 0), V(-0.22, 0.88, 0.06)], [0.035, 0.025], 5, bark);
        // 树冠一级细分（稀树草原一场可有两三百棵近景金合欢，二级细分会多出十几万三角形），明暗靠 smoothN 圆润
        mb.sphere(V(0.1, 1.05, 0), V(0.64, 0.22, 0.58), C(0.4, 0.52, 0.26), 1, { seed: 13, rough: 0.05, bottomShade: 0.4, smoothN: 0.85 });
        break;
      case 'olive':      // 橄榄：扭曲的矮干、灰绿的宽冠（两团）
      case 'oliveLo':
        mb.tube([V(0, 0, 0), V(0.07, 0.24, 0.02), V(-0.02, 0.44, 0.05), V(0.03, 0.56, 0)], [0.085, 0.065, 0.05, 0.04], kind === 'olive' ? 7 : 5, C(0.42, 0.36, 0.28));
        mb.sphere(V(0.02, 0.72, 0), V(0.5, 0.3, 0.46), C(0.45, 0.52, 0.36), kind === 'olive' ? 2 : 1, { seed: 19, rough: 0.1, bottomShade: 0.32, smoothN: kind === 'olive' ? 0.6 : 0.85 });
        if (kind === 'olive') mb.sphere(V(-0.24, 0.66, 0.12), V(0.3, 0.22, 0.28), C(0.48, 0.55, 0.38), 1, { seed: 20, rough: 0.08, bottomShade: 0.3, smoothN: 0.7 });
        break;
      case 'umbrella':   // 石松（地中海伞松）：高直的干、扁平的伞冠
      case 'umbrellaLo':
        mb.tube([V(0, 0, 0), V(0.05, 0.62, 0), V(0.1, 1.18, 0.02)], [0.07, 0.05, 0.035], kind === 'umbrella' ? 6 : 5, bark);
        mb.sphere(V(0.1, 1.28, 0), V(0.6, 0.2, 0.56), C(0.24, 0.42, 0.24), kind === 'umbrella' ? 2 : 1, { seed: 15, rough: 0.06, bottomShade: 0.4, smoothN: kind === 'umbrella' ? 0.65 : 0.9, flat: -0.4 });
        break;
      case 'rock':       // 圆润的石块（单位半径）
        mb.sphere(V(0, 0.35, 0), V(1, 0.72, 0.9), C(0.47, 0.46, 0.43), 1, { seed: 17, rough: 0.16, flat: -0.45, bottomShade: 0.3, top: 0.12 });
        break;
      // ---- 第三版修订：平原格的点缀（不挡格子中心）与偶见的村舍、水井、大车 --
      case 'bush':       // 灌木：两团平滑的叶簇
        mb.sphere(V(0, 0.13, 0), V(0.24, 0.17, 0.21), C(0.36, 0.54, 0.27), 1, { seed: 21, rough: 0.12, bottomShade: 0.35, flat: -0.5, smoothN: 0.6 });
        mb.sphere(V(0.15, 0.1, 0.06), V(0.15, 0.12, 0.14), C(0.4, 0.58, 0.3), 1, { seed: 22, rough: 0.1, bottomShade: 0.3, flat: -0.5, smoothN: 0.6 });
        break;
      case 'scrub':      // 荒漠 / 草原的矮灌丛
        mb.sphere(V(0, 0.07, 0), V(0.2, 0.1, 0.18), C(0.5, 0.52, 0.32), 1, { seed: 23, rough: 0.22, bottomShade: 0.3, flat: -0.4, smoothN: 0.4 });
        break;
      case 'hay':        // 草垛
        mb.lathe(V(0, 0, 0), [[0.15, 0], [0.16, 0.1], [0.14, 0.26], [0.07, 0.38], [0.012, 0.42], [0, 0.43]], 12, C(0.7, 0.62, 0.42));
        mb.lathe(V(0, 0.17, 0), [[0.15, 0], [0.145, 0.03]], 12, C(0.52, 0.44, 0.3));
        break;
      case 'fence': {    // 一段木栅栏：三根桩、两道横杆
        const wd = C(0.47, 0.35, 0.22);
        for (const x of [-0.4, 0, 0.4]) mb.tube([V(x, 0, 0), V(x, 0.26, 0)], [0.022, 0.02], 5, wd, true);
        for (const y of [0.1, 0.2]) mb.tube([V(-0.42, y, 0), V(0.42, y, 0)], [0.013, 0.013], 4, shade(wd, 0.06), false);
        break;
      }
      case 'flowers': {  // 一片野花（白色花瓣，实例色着色）
        const up = V(0, 1, 0);
        for (let k = 0; k < 9; k++) {
          const a = k * 2.4, r = 0.05 + (k % 4) * 0.045, x = Math.cos(a) * r, z = Math.sin(a) * r, y = 0.04 + (k % 3) * 0.025, pr = 0.028;
          for (let q = 0; q < 5; q++) {
            const a0 = q * Math.PI * 2 / 5, a1 = a0 + Math.PI * 2 / 5;
            mb.triN(V(x, y + 0.004, z), V(x + Math.cos(a0) * pr, y, z + Math.sin(a0) * pr), V(x + Math.cos(a1) * pr, y, z + Math.sin(a1) * pr), up, up, up, C(1, 1, 1));
          }
          mb.tube([V(x, 0, z), V(x, y, z)], [0.004, 0.004], 3, C(0.45, 0.62, 0.32), false);
        }
        break;
      }
      case 'cairn':      // 草原上的石堆（敖包）
        mb.sphere(V(0, 0.08, 0), V(0.2, 0.1, 0.18), C(0.56, 0.54, 0.5), 1, { seed: 31, rough: 0.12, flat: -0.4, smoothN: 0.4 });
        mb.sphere(V(0.02, 0.2, 0), V(0.13, 0.08, 0.12), C(0.6, 0.58, 0.54), 1, { seed: 32, rough: 0.12, smoothN: 0.4 });
        mb.sphere(V(0, 0.29, 0.01), V(0.07, 0.06, 0.07), C(0.62, 0.6, 0.56), 1, { seed: 33, rough: 0.1, smoothN: 0.4 });
        mb.tube([V(0, 0.3, 0), V(0, 0.55, 0)], [0.01, 0.008], 4, C(0.45, 0.35, 0.22), false);
        break;
      case 'well': {     // 水井：石砌井圈、两根井柱与小顶
        const st = C(0.62, 0.6, 0.55), wd = C(0.42, 0.3, 0.2);
        mb.lathe(V(0, 0, 0), [[0.17, 0], [0.17, 0.15, null, true], [0.12, 0.15, null, true], [0.12, 0.03]], 12, st);
        for (const x of [-0.15, 0.15]) mb.tube([V(x, 0.1, 0), V(x, 0.45, 0)], [0.016, 0.015], 5, wd, false);
        mb.tube([V(-0.18, 0.43, 0), V(0.18, 0.43, 0)], [0.014, 0.014], 5, wd, false);
        BattleLook.gable(mb, 0, 0.45, 0, 0.44, 0.3, 0.12, C(0.38, 0.34, 0.32), false);
        break;
      }
      case 'cart': {     // 大车：车厢、两只轮子、辕杆
        const wd = C(0.5, 0.37, 0.23);
        mb.box(V(0, 0.2, 0), V(0.46, 0.06, 0.26), wd);
        for (const sz of [-1, 1]) mb.box(V(0, 0.27, sz * 0.13), V(0.46, 0.09, 0.025), shade(wd, -0.08));
        const M0 = mb.M;
        for (const sz of [-1, 1]) {
          mb.M = new THREE.Matrix4().makeTranslation(0, 0.15, sz * 0.16).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
          mb.lathe(V(0, -0.015, 0), [[0.15, 0, null, true], [0.15, 0.03, null, true], [0.04, 0.03], [0.04, 0.05]], 12, shade(wd, -0.15));
        }
        mb.M = M0;
        mb.tube([V(0.22, 0.2, 0.06), V(0.6, 0.06, 0.06)], [0.012, 0.012], 4, wd, false);
        mb.tube([V(0.22, 0.2, -0.06), V(0.6, 0.06, -0.06)], [0.012, 0.012], 4, wd, false);
        mb.box(V(-0.05, 0.3, 0), V(0.3, 0.08, 0.2), C(0.78, 0.68, 0.4));
        break;
      }
      case 'hut_han': case 'hut_tile': case 'hut_flat': case 'hut_yurt': case 'hut_thatch': case 'hut_long': case 'hut_round': case 'hut_stilt': {
        // 村舍（按战场所在城池的文化）：约 0.9 × 0.6 单位，高约 0.8
        const st = kind.slice(4);
        if (st === 'yurt') {
          mb.lathe(V(0, 0, 0), [[0.34, 0], [0.34, 0.24], [0.31, 0.29], [0.14, 0.44], [0.04, 0.48], [0, 0.49]], 14, C(0.88, 0.84, 0.74));
          mb.lathe(V(0, 0.18, 0), [[0.345, 0], [0.345, 0.035]], 14, C(0.62, 0.28, 0.18));
          mb.box(V(0, 0.12, -0.33), V(0.14, 0.24, 0.04), C(0.72, 0.32, 0.14));
        } else if (st === 'round') {
          mb.lathe(V(0, 0, 0), [[0.34, 0], [0.34, 0.3]], 14, C(0.64, 0.54, 0.4));
          mb.lathe(V(0, 0.25, 0), [[0.44, 0], [0.22, 0.24], [0.03, 0.5], [0, 0.52]], 14, C(0.68, 0.57, 0.36));
          mb.box(V(0, 0.13, -0.34), V(0.13, 0.26, 0.03), C(0.3, 0.2, 0.13));
        } else if (st === 'flat') {
          const c = C(0.8, 0.66, 0.48);
          mb.box(V(0, 0.24, 0), V(0.8, 0.48, 0.55), c);
          mb.box(V(-0.18, 0.62, 0.05), V(0.36, 0.28, 0.36), shade(c, 0.03));
          for (const [x, z, w, d] of [[0, -0.265, 0.8, 0.04], [0, 0.265, 0.8, 0.04], [-0.39, 0, 0.04, 0.55], [0.39, 0, 0.04, 0.55]]) mb.box(V(x, 0.52, z), V(w, 0.07, d), shade(c, 0.05));
          mb.box(V(0.2, 0.14, -0.28), V(0.13, 0.28, 0.02), C(0.3, 0.2, 0.13));
        } else if (st === 'long') {
          mb.box(V(0, 0.13, 0), V(1.0, 0.26, 0.5), C(0.46, 0.34, 0.22));
          BattleLook.gable(mb, 0, 0.24, 0, 1.1, 0.78, 0.5, C(0.68, 0.57, 0.36), false);
        } else if (st === 'stilt') {
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) mb.tube([V(sx * 0.3, 0, sz * 0.2), V(sx * 0.3, 0.24, sz * 0.2)], [0.02, 0.02], 4, C(0.4, 0.3, 0.2), false);
          mb.box(V(0, 0.4, 0), V(0.7, 0.3, 0.46), C(0.66, 0.56, 0.38));
          BattleLook.gable(mb, 0, 0.54, 0, 0.9, 0.74, 0.4, C(0.68, 0.57, 0.36), false);
        } else {
          const tile = st === 'tile', th = st === 'thatch';
          const wallC = tile ? C(0.88, 0.84, 0.76) : th ? C(0.74, 0.58, 0.42) : C(0.86, 0.8, 0.68);
          mb.box(V(0, 0.22, 0), V(0.78, 0.44, 0.5), wallC);
          mb.box(V(0.18, 0.14, -0.255), V(0.13, 0.28, 0.02), C(0.3, 0.2, 0.13));
          if (st === 'han') mb.chineseRoof(V(0, 0.42, 0), 0.98, 0.68, 0.3, C(0.3, 0.32, 0.36));
          else BattleLook.gable(mb, 0, 0.42, 0, 0.92, 0.66, th ? 0.36 : 0.24, th ? C(0.68, 0.57, 0.36) : C(0.72, 0.36, 0.24), false);
        }
        break;
      }
      case 'tuft': {     // 草丛：一簇向外弯的宽草叶（双面，每片两节）
        const g = C(0.5, 0.68, 0.34);
        for (let k = 0; k < 5; k++) {
          const a = k * Math.PI * 2 / 5 + (k % 2) * 0.3, ca = Math.cos(a), sa = Math.sin(a), w = 0.055;
          const h = 0.17 + (k % 3) * 0.05, lean = 0.1 + (k % 2) * 0.05;
          const p0 = V(-sa * w, 0, ca * w), p1 = V(sa * w, 0, -ca * w), tp = V(ca * lean, h, sa * lean);
          const c0 = shade(g, -0.12 + (k % 3) * 0.07);
          mb.tri(p0, tp, p1, c0); mb.tri(p0, p1, tp, c0);
        }
        break;
      }
    }
    const geo = mb.toGeometry();
    // 草叶、椰叶：法线朝上（像草片一样整体受光，不显出一片片的折面）
    if (kind === 'tuft' || kind === 'flowers') { const n = geo.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); }
    geo.userData.sharedGeometry = true;
    PROP_TPL[kind] = geo;
    return geo;
  }
  // 第三版修订：树种按「战场群落 + 防守城池的文化」选（与 js/clash.js 的布景一致）：
  // 沙漠 / 地中海：椰枣、橄榄、柏、灌丛（沙漠格不长松）；温带：阔叶、松、杨；热带：椰、阔叶；寒带：云杉 / 松；稀树草原：金合欢。
  // 干旱文化（安息、阿拉伯、西域）的城池落在世界地图的温带 / 草原格（河谷绿洲，如泰西封）时，按沙漠绿洲种树（西域是胡杨）；
  // 阿克苏姆 / 库施按稀树草原；天竺、东南亚的温带格按热带。spruce / poplar 是 pine / broad 模板的非等比缩放。
  // 安息、阿拉伯的改写只在北纬 39° 以南：高加索的姆茨赫塔、加巴拉、阿尔塔沙特（文化归安息）是湿润的温带林，按世界地图的群落种树。
  const CULT_TREE_BIOME = { persia: 2, arab: 2, tarim: 2, moor: 5, africa: 4, india: 3, seasia: 3 };
  const ARID_LAT_MAX = 39;
  function treeBiome(bi, cult, lat) {
    const d = CULT_TREE_BIOME[cult] != null ? CULT_TREE_BIOME[cult] : CULT_TREE_BIOME[SG.cultureBase ? SG.cultureBase(cult) : 'han'];
    if (d === 2 && cult !== 'tarim' && lat != null && lat >= ARID_LAT_MAX) return bi;
    if ((d === 2 || d === 4) && (bi === 0 || bi === 1)) return d;
    if (d === 2 && cult !== 'tarim' && (bi === 6 || bi === 7)) return 5;      // 扎格罗斯等干旱山地：橄榄、柏（不是云杉）
    if (d === 3 && bi === 0) return 3;
    if (d === 5 && (bi === 0 || bi === 1)) return 5;
    return bi;
  }
  function treeKinds(biome, near, cult) {
    const B = near ? 'broad' : 'broadLo', O = near ? 'olive' : 'oliveLo', P = near ? 'pine' : 'pineLo', A = near ? 'acacia' : 'acaciaLo', U = near ? 'umbrella' : 'umbrellaLo';
    switch (biome) {
      case 1: return [['poplar', 0.45], [B, 0.4], [P, 0.15]];                                     // 草原：杨、阔叶，偶有松
      case 2: return cult === 'tarim' ? [['poplar', 0.7], [B, 0.3]]                                // 西域绿洲：胡杨（不种橄榄）
        : cult === 'africa' ? [['palm', 0.55], [A, 0.45]]                                           // 努比亚的尼罗河谷：椰枣、金合欢
        : [['palm', 0.6], [O, 0.3], ['cypress', 0.1]];                                             // 沙漠绿洲：椰枣、橄榄、柏
      case 3: return [[B, 0.55], ['palm', 0.45]];                                                 // 热带
      case 4: return cult === 'india' || cult === 'seasia' ? [[A, 0.5], ['palm', 0.3], [B, 0.2]]    // 天竺的干热林：金合欢、椰、阔叶
        : [[A, 0.8], ['palm', 0.2]];                                                                // 稀树草原
      case 5: return [[O, 0.35], ['cypress', 0.2], [U, 0.2], [B, 0.25]];                          // 地中海
      case 6: return [['spruce', 0.6], [P, 0.3], ['poplar', 0.1]];                                 // 寒带
      case 7: return [[P, 0.6], ['spruce', 0.3], [B, 0.1]];                                        // 高山
      default: return [[B, 0.5], [P, 0.3], ['poplar', 0.2]];                                       // 温带
    }
  }
  // 山岳格上的树（沙漠不种）
  const MOUNTAIN_TREE = ['pine', 'pine', null, 'broad', 'acacia', 'olive', 'spruce', 'spruce'];
  // 别名 → [模板（近 / 远）, 横向缩放, 纵向缩放]
  const TREE_ALIAS = { spruce: ['pine', 'pineLo', 0.72, 1.32], poplar: ['broad', 'broadLo', 0.55, 1.45] };
  function pickW(list, r) { let s = 0; for (const e of list) s += e[1]; r *= s; for (const e of list) { r -= e[1]; if (r <= 0) return e[0]; } return list[list.length - 1][0]; }
  // 树冠的群落色（乘在模板顶点色上）
  const LEAF_MUL = [[1, 1, 1], [1.08, 1.02, 0.86], [1.05, 1.0, 0.9], [0.86, 1.04, 0.84], [1.1, 1.02, 0.84], [1.0, 0.97, 0.9], [0.86, 0.94, 0.95], [0.9, 0.92, 0.92]];

  // ---- 城池（城墙、城门、角楼、本阵）：连续的平滑城墙，按文化换样式；砖石材质 --
  // 城墙沿城池外圈格子的中心线（距本阵格中心 2 格）；城门格是城墙上的缺口（两侧门楼，部队站在缺口里，镜头看得见）。
  // 风格族：汉 / 高句丽（灰砖、方垛口、方角楼 + 歇山顶门楼）、罗马（浅石、方垛口、圆塔 + 锥顶红瓦）、
  // 西亚土坯（安息、阿拉伯、西域、贵霜：阶梯垛口、圆塔）、木栅（倭、南海、夷、凯尔特、日耳曼、草原：土垒 + 木栅 + 望楼）。
  function fortFamily(style) {
    if (style === 'roman') return 'roman';
    if (style === 'persia' || style === 'arab' || style === 'tarim' || style === 'kushan') return 'mud';
    if (style === 'wa' || style === 'stilt' || style === 'celt' || style === 'german' || style === 'steppe') return 'timber';
    return 'han';
  }
  function fortColors(style) {
    const k = BattleLook.col(style) || {};
    const fam = fortFamily(style);
    if (fam === 'han') return { stone: style === 'korea' ? C(0.6, 0.6, 0.57) : C(0.6, 0.58, 0.54), cap: C(0.5, 0.48, 0.45), roof: style === 'korea' ? C(0.25, 0.26, 0.29) : C(0.24, 0.27, 0.33), timber: C(0.6, 0.2, 0.15), gold: C(0.86, 0.66, 0.24) };
    if (fam === 'roman') return { stone: k.wall || C(0.82, 0.78, 0.68), cap: shade(k.wall || C(0.82, 0.78, 0.68), -0.1), roof: k.roof || C(0.74, 0.33, 0.21), timber: k.door || C(0.38, 0.24, 0.14), gold: C(0.86, 0.7, 0.36) };
    if (fam === 'mud') return { stone: k.wall || C(0.78, 0.64, 0.46), cap: shade(k.wall || C(0.78, 0.64, 0.46), 0.05), roof: k.dome || C(0.84, 0.78, 0.66), timber: k.door || C(0.3, 0.2, 0.13), gold: k.trim || C(0.24, 0.5, 0.56) };
    return { stone: C(0.44, 0.4, 0.3), cap: C(0.5, 0.42, 0.3), roof: k.thatch || C(0.62, 0.54, 0.34), timber: k.wood || C(0.48, 0.35, 0.22), gold: C(0.8, 0.66, 0.3) };
  }
  // 四边形（Unity 坐标），按 hint（大致的外向法线）自动定正反（MeshBuilder 的材质为单面）
  function qd(mb, a, b, c, d, col, hint) {
    const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, wx = c.x - a.x, wy = c.y - a.y, wz = c.z - a.z;
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    if (nx * hint.x + ny * hint.y + nz * hint.z < 0) mb.quad(d, c, b, a, col); else mb.quad(a, b, c, d, col);
  }
  // 墙段：从 a 到 b（Unity 坐标的地面点），截面梯形（下宽 w0、上宽 w1、高 h），外侧方向 out（单位向量，xz）
  function fortWallRun(mb, a, b, h, w0, w1, out, fam, k, gy) {
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
    if (L < 0.05) return;
    const tx = dx / L, tz = dz / L, ox = out.x, oz = out.z;
    const P = (s, o, y) => V(a.x + tx * s + ox * o, gy + y, a.z + tz * s + oz * o);
    const OUT = { x: ox, y: 0.15, z: oz }, IN = { x: -ox, y: 0.15, z: -oz }, UP = { x: 0, y: 1, z: 0 }, T0 = { x: -tx, y: 0, z: -tz }, T1 = { x: tx, y: 0, z: tz };
    if (fam === 'timber') {
      // 土垒 + 木栅（尖桩）
      const bank = shade(k.stone, 0.02), bh = h * 0.45;
      qd(mb, P(0, -w0 / 2, 0), P(0, -w1 / 2, bh), P(L, -w1 / 2, bh), P(L, -w0 / 2, 0), shade(bank, -0.06), IN);
      qd(mb, P(0, w0 / 2, 0), P(0, w1 / 2, bh), P(L, w1 / 2, bh), P(L, w0 / 2, 0), bank, OUT);
      qd(mb, P(0, -w1 / 2, bh), P(0, w1 / 2, bh), P(L, w1 / 2, bh), P(L, -w1 / 2, bh), shade(bank, 0.04), UP);
      for (const [s, hn] of [[0, T0], [L, T1]]) { mb.tri(P(s, -w0 / 2, 0), P(s, -w1 / 2, bh), P(s, w0 / 2, 0), bank); mb.tri(P(s, -w0 / 2, 0), P(s, w0 / 2, 0), P(s, -w1 / 2, bh), bank); qd(mb, P(s, -w1 / 2, bh), P(s, w1 / 2, bh), P(s, w0 / 2, 0), P(s, -w0 / 2, 0), bank, hn); }
      const n = Math.max(2, Math.round(L / 0.19));
      for (let i = 0; i <= n; i++) {
        const s = i * L / n, ph = h * (0.95 + ((i * 7) % 5) * 0.025);
        const base = P(s, w1 * 0.25, bh - 0.05);
        mb.smoothCylinder(base, 0.075, 0.07, ph * 0.55, 6, shade(k.timber, ((i * 3) % 4) * 0.03), false);
        mb.lathe(V(base.x, base.y + ph * 0.55, base.z), [[0.07, 0], [0, 0.16]], 6, shade(k.timber, 0.08));
      }
      return;
    }
    // 石 / 砖 / 土坯：墙身（外侧略有收分）、勒脚、墙顶、垛口、内侧女墙
    const cs = k.stone, cap = k.cap;
    qd(mb, P(0, w0 / 2, 0), P(0, w1 / 2, h), P(L, w1 / 2, h), P(L, w0 / 2, 0), cs, OUT);
    qd(mb, P(0, -w0 / 2, 0), P(0, -w1 / 2, h), P(L, -w1 / 2, h), P(L, -w0 / 2, 0), shade(cs, -0.08), IN);
    qd(mb, P(0, -w1 / 2, h), P(0, w1 / 2, h), P(L, w1 / 2, h), P(L, -w1 / 2, h), shade(cap, 0.02), UP);
    qd(mb, P(0, -w0 / 2, 0), P(0, -w1 / 2, h), P(0, w1 / 2, h), P(0, w0 / 2, 0), shade(cs, -0.12), T0);
    qd(mb, P(L, -w0 / 2, 0), P(L, -w1 / 2, h), P(L, w1 / 2, h), P(L, w0 / 2, 0), shade(cs, -0.12), T1);
    qd(mb, P(0, w0 / 2 + 0.05, 0), P(0, w0 / 2 + 0.03, 0.16), P(L, w0 / 2 + 0.03, 0.16), P(L, w0 / 2 + 0.05, 0), shade(cs, -0.16), OUT);   // 勒脚
    qd(mb, P(0, w1 / 2 + 0.04, h - 0.06), P(0, w1 / 2 + 0.04, h), P(L, w1 / 2 + 0.04, h), P(L, w1 / 2 + 0.04, h - 0.06), shade(cap, -0.05), OUT);  // 檐线
    // 垛口
    const n = Math.max(2, Math.round(L / 0.42));
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * L / n, c = P(s, w1 / 2 - 0.07, h);
      if (fam === 'mud') BattleLook.stepMerlon(mb, c.x, c.y, c.z, 0.62, cs);
      else mb.box(V(c.x, c.y + 0.13, c.z), V(Math.abs(tx) * 0.24 + Math.abs(tz) * 0.13 + 0.02, 0.26, Math.abs(tz) * 0.24 + Math.abs(tx) * 0.13 + 0.02), shade(cs, 0.04), 0.06);
    }
    // 内侧矮女墙
    const q0 = P(0, -w1 / 2 + 0.05, h), q1 = P(L, -w1 / 2 + 0.05, h);
    mb.box(V((q0.x + q1.x) / 2, gy + h + 0.06, (q0.z + q1.z) / 2), V(Math.abs(tx) * L + 0.1 * Math.abs(tz), 0.12, Math.abs(tz) * L + 0.1 * Math.abs(tx)), shade(cs, -0.04), 0.05);
  }
  // 塔：中心 (x, z)，地面 gy；方塔（汉）带歇山顶亭，圆塔（罗马 / 土坯）带垛口环与锥顶 / 平顶，木望楼
  function fortTower(mb, fam, k, x, z, gy, h, r, roof) {
    if (fam === 'han') {
      mb.box(V(x, gy + h / 2, z), V(r * 2, h, r * 2), k.stone, 0.05);
      mb.box(V(x, gy + 0.08, z), V(r * 2 + 0.12, 0.16, r * 2 + 0.12), shade(k.stone, -0.15));
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2;
        for (const s of [-0.55, 0, 0.55]) {
          const px = x + Math.cos(a) * (r - 0.06) - Math.sin(a) * s * r, pz = z + Math.sin(a) * (r - 0.06) + Math.cos(a) * s * r;
          mb.box(V(px, gy + h + 0.12, pz), V(0.2, 0.24, 0.2), shade(k.stone, 0.05), 0.06);
        }
      }
      if (roof) {
        // 亭：四根红柱 + 曲面屋顶
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) mb.smoothCylinder(V(x + sx * r * 0.55, gy + h, z + sz * r * 0.55), 0.06, 0.06, 0.55, 6, k.timber, false);
        mb.box(V(x, gy + h + 0.56, z), V(r * 1.25, 0.08, r * 1.25), shade(k.timber, -0.2));
        mb.chineseRoof(V(x, gy + h + 0.6, z), r * 2.2, r * 2.2, 0.6, k.roof);
      }
      return;
    }
    if (fam === 'timber') {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) mb.smoothCylinder(V(x + sx * r * 0.6, gy, z + sz * r * 0.6), 0.07, 0.06, h + 0.4, 6, k.timber, false);
      mb.box(V(x, gy + h + 0.4, z), V(r * 1.6, 0.1, r * 1.6), shade(k.timber, 0.05));
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; mb.box(V(x + Math.cos(a) * r * 0.78, gy + h + 0.62, z + Math.sin(a) * r * 0.78), V(Math.abs(Math.sin(a)) * r * 1.5 + 0.06, 0.34, Math.abs(Math.cos(a)) * r * 1.5 + 0.06), shade(k.timber, -0.06)); }
      mb.lathe(V(x, gy + h + 0.8, z), [[r * 1.15, 0, null, true], [r * 0.3, 0.55], [0, 0.72]], 10, k.roof);
      return;
    }
    // 圆塔
    mb.lathe(V(x, gy, z), [[r * 1.1, 0], [r * 1.02, 0.25], [r, h], [r * 1.08, h + 0.04, null, true], [r * 1.08, h + 0.12]], 14, k.stone, { capTop: true });
    const n = 10;
    for (let i = 0; i < n; i++) {
      const a = i * Math.PI * 2 / n, px = x + Math.cos(a) * r * 0.95, pz = z + Math.sin(a) * r * 0.95;
      if (fam === 'mud') BattleLook.stepMerlon(mb, px, gy + h + 0.12, pz, 0.5, k.stone);
      else mb.box(V(px, gy + h + 0.24, pz), V(0.2, 0.24, 0.2), shade(k.stone, 0.05), 0.06);
    }
    if (roof && fam === 'roman') mb.lathe(V(x, gy + h + 0.12, z), [[r * 0.82, 0, null, true], [r * 0.35, 0.5], [0, 0.78]], 14, k.roof);
    else if (roof && fam === 'mud') mb.sphere(V(x, gy + h + 0.14, z), V(r * 0.55, r * 0.5, r * 0.55), k.roof, 1, { flat: 0, top: 0.1 });
  }
  // 门楼：城门格上的缺口，两侧门楼 + 门扇（敞开，向内）
  function fortGate(mb, fam, k, gx, gz, along, out, gy, h, style) {
    const tx = along.x, tz = along.z;
    const gap = 0.75;   // 缺口半宽
    const r = fam === 'han' ? 0.5 : fam === 'timber' ? 0.45 : 0.55;
    for (const s of [-1, 1]) {
      const cx = gx + tx * (gap + r * 0.9) * s, cz = gz + tz * (gap + r * 0.9) * s;
      fortTower(mb, fam, k, cx, cz, gy, h + 0.45, r, true);
      // 门扇（敞开、贴在门洞内侧）
      const hx = gx + tx * gap * s - out.x * 0.15, hz = gz + tz * gap * s - out.z * 0.15;
      const lx = hx - out.x * 0.5 - tx * 0.1 * s, lz = hz - out.z * 0.5 - tz * 0.1 * s;
      mb.quad(V(hx, gy, hz), V(hx, gy + h * 0.78, hz), V(lx, gy + h * 0.78, lz), V(lx, gy, lz), shade(k.timber, -0.05));
      mb.quad(V(lx, gy, lz), V(lx, gy + h * 0.78, lz), V(hx, gy + h * 0.78, hz), V(hx, gy, hz), shade(k.timber, -0.18));
    }
    // 门洞两侧的门框与门槛
    mb.box(V(gx, gy + 0.03, gz), V(Math.abs(tx) * gap * 2 + Math.abs(out.x) * 0.9, 0.06, Math.abs(tz) * gap * 2 + Math.abs(out.z) * 0.9), shade(k.cap || k.stone, -0.1));
    if (fam === 'roman' || fam === 'mud') {
      // 拱门上方的拱楣（高处，不挡住门洞里的部队）
      const yb = gy + h + 0.2;
      mb.box(V(gx, yb + 0.12, gz), V(Math.abs(tx) * (gap * 2 + 0.2) + Math.abs(out.x) * 0.5, 0.24, Math.abs(tz) * (gap * 2 + 0.2) + Math.abs(out.z) * 0.5), shade(k.stone, 0.04), 0.05);
    } else if (fam === 'han') {
      // 门额（匾）
      mb.box(V(gx + out.x * 0.3, gy + h + 0.32, gz + out.z * 0.3), V(Math.abs(tx) * 0.62 + Math.abs(out.x) * 0.06, 0.26, Math.abs(tz) * 0.62 + Math.abs(out.z) * 0.06), C(0.2, 0.18, 0.2), 0);
    }
  }
  // 汉式本阵：三层台基、红柱殿身、重檐金顶
  function fortKeepHan(mb, k, cx, gy, cz, capital) {
    const z = cz + 0.45;
    mb.box(V(cx, gy + 0.09, z), V(1.9, 0.18, 1.1), shade(k.stone, 0.12));
    mb.box(V(cx, gy + 0.24, z + 0.02), V(1.66, 0.14, 0.94), shade(k.stone, 0.18));
    mb.box(V(cx, gy + 0.08, z - 0.66), V(0.5, 0.16, 0.3), shade(k.stone, 0.1));   // 前阶
    for (let i = -2; i <= 2; i++) mb.smoothCylinder(V(cx + i * 0.34, gy + 0.31, z - 0.36), 0.045, 0.045, 0.62, 6, k.timber, false);
    mb.box(V(cx, gy + 0.62, z + 0.08), V(1.38, 0.62, 0.6), C(0.66, 0.22, 0.18));
    mb.box(V(cx, gy + 0.6, z - 0.235), V(0.34, 0.5, 0.02), C(0.32, 0.18, 0.12));
    const gold = capital ? C(0.9, 0.7, 0.24) : C(0.85, 0.65, 0.2);
    mb.chineseRoof(V(cx, gy + 0.93, z), 2.1, 1.25, 0.42, gold);
    mb.box(V(cx, gy + 1.15, z), V(1.0, 0.24, 0.48), C(0.62, 0.2, 0.16));
    mb.chineseRoof(V(cx, gy + 1.3, z), 1.55, 0.95, 0.55, gold);
  }
  function buildFort(view, mb, Tm, look, defCol) {
    const m = view.model, ca = Tm.castle, st = look.style, fam = fortFamily(st), k = fortColors(st);
    const gy = BASE_Y + 0.06;
    const cxU = ORIGIN.x + ca.x * T + T / 2, czU = ORIGIN.z + ca.y * T + T / 2, R = 2 * T;
    const h = fam === 'timber' ? 1.25 : 1.45, w0 = fam === 'timber' ? 1.3 : 1.12, w1 = fam === 'timber' ? 0.8 : 0.9;
    // 内院铺地
    const pv = fam === 'timber' ? C(0.5, 0.44, 0.32) : fam === 'mud' ? shade(k.stone, 0.06) : C(0.6, 0.58, 0.53);
    const ir = R - w0 / 2 + 0.05;
    mb.flatQuad(V(cxU - ir, gy + 0.012, czU - ir), V(cxU - ir, gy + 0.012, czU + ir), V(cxU + ir, gy + 0.012, czU + ir), V(cxU + ir, gy + 0.012, czU - ir), pv);
    // 城墙（四边；城门处留缺口）
    const isGate = (x, y) => x >= 0 && y >= 0 && x < m.W && y < m.H && m.map[x][y] === TR().Gate;
    const sides = [
      { a: V(cxU - R, 0, czU - R), b: V(cxU + R, 0, czU - R), out: { x: 0, z: -1 }, gate: isGate(ca.x, ca.y - 2) ? V(cxU, 0, czU - R) : null },
      { a: V(cxU + R, 0, czU - R), b: V(cxU + R, 0, czU + R), out: { x: 1, z: 0 }, gate: isGate(ca.x + 2, ca.y) ? V(cxU + R, 0, czU) : null },
      { a: V(cxU + R, 0, czU + R), b: V(cxU - R, 0, czU + R), out: { x: 0, z: 1 }, gate: isGate(ca.x, ca.y + 2) ? V(cxU, 0, czU + R) : null },
      { a: V(cxU - R, 0, czU + R), b: V(cxU - R, 0, czU - R), out: { x: -1, z: 0 }, gate: isGate(ca.x - 2, ca.y) ? V(cxU - R, 0, czU) : null },
    ];
    const cr = fam === 'han' ? 0.62 : fam === 'timber' ? 0.5 : 0.7;   // 角楼半径（墙段在角楼处收短）
    for (const s of sides) {
      const L = s.a.distanceTo(s.b), tx = (s.b.x - s.a.x) / L, tz = (s.b.z - s.a.z) / L;
      const A = V(s.a.x + tx * cr * 0.6, 0, s.a.z + tz * cr * 0.6), B = V(s.b.x - tx * cr * 0.6, 0, s.b.z - tz * cr * 0.6);
      if (s.gate) {
        const gw = 0.75 + (fam === 'han' ? 0.5 : 0.55) * 1.8;
        const g1 = V(s.gate.x - tx * gw, 0, s.gate.z - tz * gw), g2 = V(s.gate.x + tx * gw, 0, s.gate.z + tz * gw);
        fortWallRun(mb, A, g1, h, w0, w1, s.out, fam, k, gy);
        fortWallRun(mb, g2, B, h, w0, w1, s.out, fam, k, gy);
        fortGate(mb, fam, k, s.gate.x, s.gate.z, { x: tx, z: tz }, s.out, gy, h, st);
      } else fortWallRun(mb, A, B, h, w0, w1, s.out, fam, k, gy);
      // 墙段中间的马面（汉式）
      if (fam === 'han' && !s.gate) {
        const mx = (s.a.x + s.b.x) / 2 + s.out.x * 0.55, mz = (s.a.z + s.b.z) / 2 + s.out.z * 0.55;
        mb.box(V(mx, gy + h / 2, mz), V(Math.abs(s.out.x) * 0.5 + Math.abs(tx) * 0.9, h, Math.abs(s.out.z) * 0.5 + Math.abs(tz) * 0.9), shade(k.stone, -0.03), 0.05);
      }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) fortTower(mb, fam, k, cxU + sx * R, czU + sz * R, gy, h + 0.3, cr, true);
    // 本阵
    const kh = gy;
    if (st === 'han' || !BattleLook.keep(mb, st, cxU, kh, czU)) fortKeepHan(mb, k, cxU, kh, czU, false);
    mb.flag(V(cxU + 0.85, kh, czU + 0.85), 2.4, 0.8, 0.55, defCol);
  }

  // =========================================== 第四版：Lanternvale 风格的战场布景 --
  // DESIGN-V4 §2（美术推广 · 战场）：按试点批准的画风（SG.LP / SG.LPProps）重画布景——
  //   地面：绘制式的顶点色（各群落的草地四色斑块、森林地面、赭黄的丘坡、拼布般的田块、泥土路、沙岸、按面着色的岩石与积雪）
  //         + LP 的笔触细节纹理；坡地按面平面着色并逐面抖动亮度（Lanternvale 的「手切」山坡），地形不描墨线；
  //         格线、棋盘边框与棋盘外的略暗照旧画在着色器里（LP 光照：午后的暖光、黄金时刻提亮、夜色调、灯池、雾）。
  //   景物：树按群落 / 纬度 / 文化取 SG.LPProps 的配方（槐 · 栎 · 榆 · 柳 · 杨 · 松 · 云杉 · 柏 · 海枣 · 椰 · 橄榄 · 金合欢 · 黄山松 · 竹），
  //         石、灌木、草垛、栅栏（按文化：木栅 / 篱笆 / 石垣 / 竹篱）、水井、大车、村舍（按文化）同样取配方；每种配方一个实例化网格 +
  //         一个实例化墨线；挡在部队与镜头之间的树抖动溶解（换成单独的淡出副本）。草丛、野花、卵石、落叶合成一个不描墨线、随风摆的网格。
  //   城池：SG.LPProps.parts 的夯土（汉）/ 石（罗马、高句丽）/ 土坯（西亚）墙、垛口、勒脚与歇山 / 攒尖顶的角楼、门楼，各文化的本阵；
  //         按米建模，缩放到棋盘（城墙走道 4.1 米 = 1.45 单位，与部队站立的墙顶同高）。桥、登陆的船同样改为 LP。
  //   部队：脚下柔和的圆影（LP.BlobShadows，全部部队一次绘制）。
  // 没有载入 js/lowpoly.js / js/lp-props.js 时（旧测试页）一律退回第三版的画法。
  const LPOK = () => !!(SG.LP && SG.LP.MeshBuilder && SG.LP.material && SG.LP.instances && SG.LPProps && SG.LPProps.geometry);
  const _hx = {};
  const hx = h => _hx[h] || (_hx[h] = SG.LP.Paint.hex(h));
  const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  // 值噪声（0..1，按整数格点哈希，平滑插值）
  function vnoise(x, z, s) {
    const f = (i, j) => SG.LP.hash01([i, j, s], 17);
    const ix = Math.floor(x), iz = Math.floor(z), tx = x - ix, tz = z - iz, sx = tx * tx * (3 - 2 * tx), sz = tz * tz * (3 - 2 * tz);
    const a = f(ix, iz), b = f(ix + 1, iz), c = f(ix, iz + 1), d = f(ix + 1, iz + 1);
    return (a + (b - a) * sx) * (1 - sz) + (c + (d - c) * sx) * sz;
  }
  // 各群落的草地四色（亮 · 次亮 · 暗 · 最暗；BIOMES 顺序：温带、草原、沙漠、热带、稀树草原、地中海、寒带、高山），
  // 与试点地面一样向 #D2D294 混 16%（暖、柔）
  const MEADOW_HEX = [
    ['#98AE5C', '#AABD68', '#7E9A4C', '#6E8C46'],
    ['#B4AC64', '#C2B870', '#A09A56', '#8E8C4C'],
    ['#D4BE8A', '#DEC896', '#C6AE7A', '#B89E6C'],
    ['#84A852', '#94B65E', '#6C9446', '#5E8640'],
    ['#C2AE66', '#CEBC74', '#AE9C58', '#9E8E50'],
    ['#A6AA62', '#B4B66E', '#929858', '#848A4E'],
    ['#84A060', '#92AC6A', '#728E54', '#64804C'],
    ['#90A666', '#9EB270', '#7E9458', '#70864E'],
  ];
  let MEADOW = null;
  function meadowPal() {
    if (!MEADOW) MEADOW = MEADOW_HEX.map(p => p.map(h => mix3(hx(h), hx('#D2D294'), 0.16)));
    return MEADOW;
  }
  const CROPS_HEX = ['#D8BE6C', '#C9B060', '#B8C46A', '#9EB45E', '#C8A464', '#A8875A', '#D0C484'];
  // 地面一点的绘制色：pal = 群落四色（已按四角混合），n1 / n2 / n3 = 低 / 中 / 高频噪声
  function paintMeadow(pal, n1, n2, n3) {
    let c = mix3(mix3(pal[2], pal[0], sm(0.25, 0.75, n1)), pal[1], sm(0.55, 0.85, n2) * 0.7);
    c = mix3(c, pal[3], sm(0.32, 0.12, n2) * 0.6);
    return mul3(c, 0.93 + n3 * 0.12);
  }

  // ---- 棋盘的 LP 地形材质：SG.LP.material 的着色器（同一套光照）+ 坡地按面着色、逐面抖动 + 格线 / 棋盘边框 / 棋盘外略暗 --
  const BOARD_PLANAR = 0.55, BOARD_DETAIL_K = 0.6;   // 修订：笔触纹理弱一些，不把格线「迷彩」掉
  // 修订：田块、道路与河岸沙在着色器里画（棋盘外的网格稀疏，顶点色会把田块、道路糊成一片锈色的污迹）——
  //   田块：格坐标按 1.35 × 0.95 格分块（逐行错开），块色取 CROPS 的哈希；权重 = 顶点的农田权重（aMat.w 的补数）。
  //   道路：世界地图的道路距离场（G.road，每 0.5 格一个取样）做成一张小贴图，双线性取样后按距离画出边缘清楚的土路。
  //   河岸：水面上方 0.06–0.34 的高度带铺沙色（第三版地形的沙岸）。都在 lpLin 之前、按 sRGB 改写地面色，笔触细节照旧叠上。
  const BOARD_FS_PARS = `uniform vec4 sgBoard;
uniform float sgGridK;
uniform vec4 sgFacet;
uniform sampler2D sgRoadTex;
uniform vec4 sgRoadMap;
uniform vec2 sgRoadInv;
varying vec3 vSgW;
varying vec2 vSgFR;
float sgH21( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float sgN2( vec2 p ) {
  vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( sgH21( i ), sgH21( i + vec2( 1.0, 0.0 ) ), f.x ), mix( sgH21( i + vec2( 0.0, 1.0 ) ), sgH21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
vec3 sgCrop( float h ) {
    if ( h < 0.1429 ) return vec3( 0.847, 0.745, 0.424 );
    if ( h < 0.2857 ) return vec3( 0.788, 0.690, 0.376 );
    if ( h < 0.4286 ) return vec3( 0.722, 0.769, 0.416 );
    if ( h < 0.5714 ) return vec3( 0.620, 0.706, 0.369 );
    if ( h < 0.7143 ) return vec3( 0.784, 0.643, 0.392 );
    if ( h < 0.8571 ) return vec3( 0.659, 0.529, 0.353 );
    return vec3( 0.816, 0.769, 0.518 );
}
`;
  const BOARD_FS_PAINT = `vec3 sgC = vColor.rgb;
  {
    vec2 tp = ( vec2( vSgW.x, - vSgW.z ) - sgBoard.xy ) * 0.5 - 0.5;
    float n2 = sgN2( tp * 1.6 + 11.0 ), n3 = sgN2( tp * 2.7 + 5.0 );
    if ( vSgFR.x > 0.01 ) {
      vec2 fp = tp / vec2( 1.35, 0.95 );
      float row = floor( fp.y + 0.25 * sgN2( vec2( tp.x * 0.4, 7.3 ) ) );
      fp.x += sgH21( vec2( row, 5.0 ) ) * 0.9 + 0.35 * sgN2( vec2( tp.y * 0.4, 3.1 ) );
      vec2 cell = vec2( floor( fp.x ), row );
      vec3 crop = sgCrop( sgH21( cell ) ) * ( 0.95 + 0.1 * n3 );
      // 棋盘内的淡田块边缘柔和（直边的田块会和格线混淆），棋盘外边缘清楚
      vec2 fe = min( fract( vec2( fp.x, fp.y + 0.25 * sgN2( vec2( tp.x * 0.4, 7.3 ) ) ) ), 1.0 - fract( vec2( fp.x, fp.y + 0.25 * sgN2( vec2( tp.x * 0.4, 7.3 ) ) ) ) );
      vec2 bIn = step( vec2( -0.5 ), tp ) * step( tp, sgBoard.zw - 0.5 );
      float soft = mix( 1.0, smoothstep( 0.0, 0.3, min( fe.x, fe.y ) ), bIn.x * bIn.y );
      // 第三轮修订：坡上不画田块（朝镜头的坡把一行行田压扁，只剩一道道竖边，像条形码）；棋盘内的田块也淡一些
      float sgFlat = smoothstep( 0.82, 0.95, dot( normalize( vNormalV ), normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) ) );
      sgC = mix( sgC, crop, clamp( vSgFR.x * 0.95 * soft * sgFlat * mix( 1.0, 0.75, bIn.x * bIn.y ), 0.0, 1.0 ) );
    }
    if ( sgRoadMap.w > 0.5 && vSgFR.y > 0.01 ) {
      float rd = texture2D( sgRoadTex, ( ( tp - sgRoadMap.xy ) * sgRoadMap.z + 0.5 ) * sgRoadInv ).r * 0.5;
      // 距离场每 0.5 格（0.25 地图单位）一个取样：双线性插值在两取样之间会把路心「抬高」最多约 0.125，阈值放在其上，路才连续
      float rk = ( 1.0 - smoothstep( 0.1, 0.14, rd + ( n3 - 0.5 ) * 0.03 ) ) * vSgFR.y;
      vec3 d = mix( vec3( 0.749, 0.588, 0.365 ), vec3( 0.796, 0.647, 0.435 ), smoothstep( 0.45, 0.85, n2 ) * 0.6 );
      d = mix( d, vec3( 0.635, 0.478, 0.298 ), smoothstep( 0.62, 0.92, n3 ) * 0.4 );
      sgC = mix( sgC, d, rk );
    }
    float bank = smoothstep( 0.46, 0.2, vSgW.y + ( n2 - 0.5 ) * 0.06 ) * step( 0.1, vSgW.y );
    sgC = mix( sgC, vec3( 0.847, 0.784, 0.604 ) * ( 0.95 + 0.08 * n2 ), bank * 0.85 );
  }
  vec3 albedo = lpLin( sgC ) * uTint;`;
  const BOARD_FS_NORMAL = `vec3 n = normalize( vNormalV );
  // 坡地：屏幕导数求出的面法线（低多边形的「手切」坡面），按坡度从平滑法线过渡过去；逐面的亮度抖动按世界面法线取哈希
  vec3 sgUpV = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
  vec3 sgFN = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );
  if ( dot( sgFN, n ) < 0.0 ) sgFN = - sgFN;
  float sgFK = smoothstep( sgFacet.x, sgFacet.y, 1.0 - clamp( dot( n, sgUpV ), 0.0, 1.0 ) );
  // 缓坡的光照放平一些（起伏的田野不出现大片暗斑），陡坡保留手切的明暗
  n = normalize( mix( mix( n, sgUpV, sgFacet.w * ( 1.0 - sgFK ) ), sgFN, sgFK ) );
  vec3 sgFW = ( vec4( sgFN, 0.0 ) * viewMatrix ).xyz;
  float sgFJ = fract( sin( dot( floor( sgFW * 23.0 + 0.5 ), vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 ) - 0.5;`;
  const BOARD_FS_ALBEDO = `  albedo *= 1.0 + sgFJ * sgFacet.z * sgFK;
  {
    // 格线与棋盘边框（格坐标 = (世界 x − 原点 x, −世界 z − 原点 z) / 2）；棋盘外略暗、略褪色
    vec2 bt = ( vec2( vSgW.x, - vSgW.z ) - sgBoard.xy ) * 0.5;
    vec2 dOut = max( max( - bt, bt - sgBoard.zw ), vec2( 0.0 ) );
    float outD = length( dOut );
    float ins = 1.0 - step( 1e-4, outD );
    vec2 g = abs( fract( bt ) - 0.5 );
    vec2 fw = max( fwidth( bt ), vec2( 1e-4 ) );
    // 修订：格线加宽、远处晚一些才淡出（暖色草地上格线须清楚可读：这是走格子的战棋盘）
    vec2 ln2 = 1.0 - smoothstep( vec2( 0.0 ), fw * 1.6 + 0.016, vec2( 0.5 ) - g );
    float ln = max( ln2.x, ln2.y ) * ins;
    float sgFar = 1.0 - smoothstep( 0.6, 1.4, max( fw.x, fw.y ) );
    albedo *= 1.0 - sgGridK * ln * sgFar;
    float o = smoothstep( 0.0, 1.6, outD );
    float lum = dot( albedo, vec3( 0.3, 0.59, 0.11 ) );
    albedo = mix( albedo, mix( albedo, vec3( lum ), 0.22 ) * 0.86, o );
    vec2 e = min( bt, sgBoard.zw - bt );
    float edge = ( 1.0 - smoothstep( 0.0, fw.x * 1.5 + 0.035, abs( min( e.x, e.y ) ) ) ) * step( - 0.05, min( e.x, e.y ) );
    albedo *= 1.0 - 0.42 * edge;
  }
`;
  let _boardSrc;
  function boardSource() {
    if (_boardSrc !== undefined) return _boardSrc;
    _boardSrc = null;
    const LP = SG.LP;
    const base = LP.material({ detail: LP.grassDetail(), planar: BOARD_PLANAR, detailK: BOARD_DETAIL_K });
    let vs = base.vertexShader, fs = base.fragmentShader;
    const rep = (s, a, b) => (s && s.indexOf(a) >= 0 ? s.replace(a, b) : null);
    const sway = 'worldPosition.xyz = lpWindSway( worldPosition.xyz, lpWind * uWindScale );';
    vs = rep(vs, sway, sway + '\n  vSgW = worldPosition.xyz;');
    vs = rep(vs, sway, sway + '\n  vSgFR = vec2( 1.0 - aMat.w, aBt.w );');
    vs = rep(vs, 'void main() {', 'attribute vec4 aMat;\nattribute vec4 aBt;\nvarying vec3 vSgW;\nvarying vec2 vSgFR;\nvoid main() {');
    fs = rep(fs, 'vec3 albedo = lpLin( vColor.rgb ) * uTint;', BOARD_FS_PAINT);
    fs = rep(fs, 'vec3 n = normalize( vNormalV );', BOARD_FS_NORMAL);
    fs = rep(fs, '  // emission code (LP.EMIT)', BOARD_FS_ALBEDO + '  // emission code (LP.EMIT)');
    fs = rep(fs, 'void main() {', BOARD_FS_PARS + 'void main() {');
    if (!vs || !fs) { console.warn('BattleView: LP shader anchors not found; using the classic board material'); return null; }
    // 地形不加边缘光（Lanternvale 的地形 rim = 0）
    const rimLine = fs.match(/float rim = pow\([^;]*;/);
    if (rimLine) fs = fs.replace(rimLine[0], 'float rim = 0.0;');
    _boardSrc = { vs, fs, defines: Object.assign({}, base.defines || {}) };
    return _boardSrc;
  }
  // 道路距离场贴图（G.road：地图单位，编码 0..0.5 → 0..255）；没有道路时为 null
  function roadTextureLP(Tm) {
    const G = Tm && Tm.G;
    if (!G || !Tm.Tr || !G.road) return null;
    const nu = G.nu, nv = G.nv, d = new Uint8Array(nu * nv * 4);
    let any = false;
    for (let o = 0; o < nu * nv; o++) { const r = G.road[o]; if (r < 0.3) any = true; const b = Math.round(Math.min(1, Math.max(0, r / 0.5)) * 255); d[o * 4] = d[o * 4 + 1] = d[o * 4 + 2] = b; d[o * 4 + 3] = 255; }
    if (!any) return null;
    const tex = new THREE.DataTexture(d, nu, nv, THREE.RGBAFormat);
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return { tex, map: new THREE.Vector4(G.u0, G.v0, 1 / G.step, 1), inv: new THREE.Vector2(1 / nu, 1 / nv) };
  }
  let _noRoadTex = null;
  function boardMaterialLP(W, H, road) {
    const src = boardSource();
    if (!src) return null;
    const LP = SG.LP;
    const u = THREE.UniformsUtils.merge([THREE.UniformsLib.lights, THREE.UniformsLib.fog, {
      uRimBoost: { value: 0 }, uFogScale: { value: 1 }, uWindScale: { value: 0 }, uFade: { value: 1 }, uLit: { value: -1 }, uPlanar: { value: BOARD_PLANAR }, uDetailK: { value: BOARD_DETAIL_K },
      sgGridK: { value: 0.36 },
    }]);
    // 向量 / 贴图在合并之后再放（UniformsUtils.merge 会复制贴图对象，造成重复上传）
    u.uTint = { value: new THREE.Vector3(1, 1, 1) };
    u.uFlash = { value: new THREE.Vector4(1, 1, 1, 0) };
    u.uDetail = { value: LP.grassDetail() };
    u.sgBoard = { value: new THREE.Vector4(ORIGIN.x, ORIGIN.z, W, H) };
    // 第三轮修订：面法线晚一点接管、逐面亮度抖动减半（规则网格上 ±8% 的逐面抖动在坡上排成一道道竖条，像条形码）
    u.sgFacet = { value: new THREE.Vector4(0.1, 0.34, 0.08, 0.5) };
    if (!road && !_noRoadTex) { _noRoadTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat); _noRoadTex.needsUpdate = true; }
    u.sgRoadTex = { value: road ? road.tex : _noRoadTex };
    u.sgRoadMap = { value: road ? road.map : new THREE.Vector4(0, 0, 1, 0) };
    u.sgRoadInv = { value: road ? road.inv : new THREE.Vector2(1, 1) };
    for (const k in LP.globals) u[k] = LP.globals[k];
    const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: src.vs, fragmentShader: src.fs, lights: true, fog: true, vertexColors: true });
    m.defines = Object.assign({}, src.defines);
    m.extensions = { derivatives: true };
    m.name = 'BattleBoardLP';
    m.userData.boardUniforms = { sgBoard: u.sgBoard, sgGridK: u.sgGridK };
    return m;
  }

  // ---- 景物配方 --
  // 树：种类 → [[配方, 目标高（棋盘单位，再乘实例的 s）], …]（同种多个配方按位置哈希轮换）
  const LP_TREE = {
    broad: [['tree_huai', 1.62], ['tree_oak', 1.55], ['tree_elm', 1.72]],
    broadT: [['tree_huai', 1.6], ['tree_oak', 1.55]],
    pine: [['tree_pine', 1.95]], spruce: [['tree_spruce', 2.05]], poplar: [['tree_poplar', 2.25]],
    palm: [['palm_date', 1.95]], palmT: [['palm_coconut', 1.9]], cypress: [['tree_cypress', 1.85]], acacia: [['tree_acacia', 1.42]],
    olive: [['tree_olive', 1.2]], umbrella: [['tree_stonepine', 1.75]], willow: [['tree_willow', 1.7]], bamboo: [['bamboo', 1.55]],
    snowpine: [['pine_snow', 1.95]],
  };
  // 修订：伞形树（只出现在地中海群落）缺省是伞松；东亚诸文化在花木表里另换成黄山松（见 lpPropSpec 的 FT）
  const LP_FENCE = { han: 'fence_wood', korea: 'fence_wood', wa: 'fence_bamboo', roman: 'wall_stone', persia: 'wall_stone', arab: 'wall_stone', africa: 'wall_stone', moor: 'wall_stone',
    tarim: 'wall_stone', kushan: 'wall_stone', india: 'fence_bamboo', seasia: 'fence_bamboo', nanman: 'fence_bamboo', yi: 'fence_bamboo', celt: 'fence_wattle', german: 'fence_wattle',
    steppe: 'fence_wattle', sarmatian: 'fence_wattle' };
  const LP_HUT = { han: ['house_han', 0], tile: ['house_med', 0], flat: ['house_mud', 0], yurt: ['yurt', 0], thatch: ['house_thatch', 1], long: ['house_thatch', 0], round: ['house_thatch', 1], stilt: ['house_thatch', 2] };   // 修订：干栏用两坡顶（圆顶在棋盘上像一只只草垛 / 木桶）
  const _lpH = {};
  // 配方的模型高度 / 宽度（近景几何体，按配方 + 种子缓存）
  function lpSize(name, seed, opts) {
    const k = name + '|' + seed + (opts ? '|' + JSON.stringify(opts) : '');
    if (_lpH[k]) return _lpH[k];
    const g = SG.LPProps.geometry(name, opts ? Object.assign({ seed }, opts) : { seed });
    return (_lpH[k] = { w: Math.max(0.01, g.size[0]), h: Math.max(0.01, g.size[1]), d: Math.max(0.01, g.size[2]) });
  }
  // ---- 各文化的花木与小景（SG.LPProps.flora：防守城池的文化 + 纬度 → 每个树位换成的树、路边的小物件）--
  // 花木表里的树在棋盘上的目标高度：LP_TREE 里已有的配方沿用原数，其余按模型高度折算（花树、芭蕉矮，悬铃木高）
  const LP_TREE_H = {};
  for (const k in LP_TREE) for (const [n, h] of LP_TREE[k]) if (LP_TREE_H[n] == null) LP_TREE_H[n] = h;
  const floraTreeH = (name, opts) => (LP_TREE_H[name] != null && !opts ? LP_TREE_H[name] : 0.34 + 0.155 * lpSize(name, 0, opts).h);
  // 花、红叶、金叶不乘群落的叶色（乘了就发灰、发绿）
  const FLORA_SHOWY = { tree_blossom: 1, tree_autumn: 1, tree_huyang: 1, tree_pomegranate: 1, tamarisk: 1 };
  // 小物件（石灯、碑、鸟居、敖包、断柱……）与矮植物：模型 → 棋盘的缩放（矮的略放大些才看得见，宽的不超过约半格）
  function lpFloraProp(it, e, small) {
    const seed = Math.floor(phash(e.x, e.z, 67) * 2), sz = lpSize(it[0], seed, it[2]);
    const k = small ? (0.3 + 0.17 * sz.h) * e.s / sz.h : Math.min(0.24 + 0.1 * M.clamp01(1 - sz.h / 4), 1.15 / Math.max(sz.w, sz.d));
    return { name: it[0], seed, opts: it[2] || undefined, lod: 'near', sc: k, tint: [1, 1, 1], ink: true, inkW: small ? 0 : 1.1, cast: !small };
  }
  const phash = (x, z, s) => SG.LP.hash01([x, s, z], 29);
  const HIDE_M = new THREE.Matrix4().makeScale(0, 0, 0), _fm = new THREE.Matrix4(), _lodV = new THREE.Vector3(), _fv = new THREE.Vector3();
  const _lodF = new THREE.Frustum(), _lodM = new THREE.Matrix4(), _lodS = new THREE.Sphere();
  // 景物墨线宽度（1080p 像素；LP 缺省 2.2）：战场镜头远，物件小，墨线细一些（近景 / 远景模型）
  const INK_W = 1.5, INK_FAR_W = 1.15;
  // ---- 树的「挖洞」（第三轮修订；Lanternvale 的 cut-outs，ThreeD.md §2 / LanternvaleCommon.cginc LV_CutCoverage）--
  // 被树挡住的部队周围开一个柔和的圆洞：屏幕上是圆，半径一半以内全空，往外抖动渐实；树干等明显在部队身后的面保留
  // （墨线不论深浅一起挖，免得掏空的树冠里透出整片墨色）。树不再整棵抖动溶到 35%（也不再换成单独的副本、不丢影子），
  // 体量与墨线都在。所有树的实例化网格用 LP 材质派生的「挖洞」材质（同一套光照与全局量），洞的列表全场共用
  // （最多 CUT_N 个，按挡得最多的部队排）；派生失败时退回原来的整棵溶解。
  const CUT_N = 8;
  const CUT_GLSL = `uniform vec4 uSgCut[ ${CUT_N} ];
float sgCutCov( vec3 p, bool keepBehind ) {
  float cov = 1.0;
  for ( int i = 0; i < ${CUT_N}; i ++ ) {
    vec4 c = uSgCut[ i ];
    if ( c.w <= 0.0 ) continue;
    float dc = max( length( c.xyz ), 1e-4 );
    vec3 dir = c.xyz / dc;
    float along = dot( p, dir );
    if ( along <= 1e-4 ) continue;
    if ( keepBehind && along > dc + 0.35 * c.w ) continue;
    float r = length( p - dir * along ) / along * dc / c.w;
    cov = min( cov, smoothstep( 0.55, 0.85, r ) );
  }
  return cov;
}
`;
  // 洞（视空间：xyz 洞心，w 半径；w = 0 无洞）——所有挖洞材质共用这一个 uniform 对象
  const CUT_U = { value: [] };
  for (let i = 0; i < CUT_N; i++) CUT_U.value.push(new THREE.Vector4(0, 0, 0, 0));
  // 世界坐标的洞（当前棋盘每帧写入）：[{ x, y, z, w }]
  const CUT_STATE = { list: [], gen: 0, seen: -1, cam: new THREE.Matrix4() };
  const _cutMats = new Map(), _cutMatList = [];
  function cutMaterial(src) {
    if (!src || !src.isShaderMaterial) return null;
    if (_cutMats.has(src)) return _cutMats.get(src);
    let m = null;
    try {
      const ink = src.userData && src.userData.lpKind === 'outline';
      let vs = src.vertexShader, fs = src.fragmentShader;
      if (ink) {
        vs = vs.replace('varying float vDist;', 'varying float vDist;\nvarying vec3 vSgV;').replace('vDist = length( mvPosition.xyz );', 'vDist = length( mvPosition.xyz );\n  vSgV = mvPosition.xyz;');
        fs = fs.replace('varying float vDist;', 'varying float vDist;\nvarying vec3 vSgV;');
      }
      const at = fs.indexOf('void main() {');
      if (at >= 0 && (!ink || (vs.indexOf('vSgV = mvPosition.xyz') >= 0 && fs.indexOf('varying vec3 vSgV') >= 0)) && (ink || fs.indexOf('varying vec3 vViewPosition') >= 0)) {
        fs = fs.slice(0, at) + CUT_GLSL + 'void main() {\n  { float sgCv = sgCutCov( ' + (ink ? 'vSgV, false' : '- vViewPosition, true') + ' ); if ( sgCv < 0.999 && sgCv <= lpBayer( gl_FragCoord.xy ) ) discard; }' + fs.slice(at + 13);
        // 与源材质共用同一批 uniform 对象（灯光、雾、LP 全局量、外观的缺省值），另加共用的洞
        const u = Object.assign({}, src.uniforms, { uSgCut: CUT_U });
        m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: vs, fragmentShader: fs, lights: src.lights, fog: src.fog, vertexColors: src.vertexColors, side: src.side });
        m.defines = Object.assign({}, src.defines || {});
        m.name = (src.name || 'LP') + ' cut';
        _cutMatList.push(m);
      }
    } catch (e) { console.warn('BattleView: cut-out material unavailable', e); m = null; }
    _cutMats.set(src, m);
    return m;
  }
  const _cutV = new THREE.Vector3();
  // 画树之前（每帧第一棵、或相机变了时）：把世界坐标的洞换到当前相机的视空间
  function cutBefore(r, s, cam) {
    const S = CUT_STATE;
    if (S.seen === S.gen && S.cam.equals(cam.matrixWorldInverse)) return;
    S.seen = S.gen; S.cam.copy(cam.matrixWorldInverse);
    const arr = CUT_U.value;
    for (let i = 0; i < CUT_N; i++) {
      const c = S.list[i];
      if (c && c.w > 0.01) { _cutV.set(c.x, c.y, c.z).applyMatrix4(cam.matrixWorldInverse); arr[i].set(_cutV.x, _cutV.y, _cutV.z, c.w); } else arr[i].set(0, 0, 0, 0);
    }
    for (const m of _cutMatList) m.uniformsNeedUpdate = true;
  }
  // 树的实例化网格（及其墨线）换成挖洞材质；不可用时返回 false（退回整棵溶解）
  function useCut(im) {
    const lit = cutMaterial(im.material), ol = im.userData.outline, ink = ol ? cutMaterial(ol.material) : null;
    if (!lit || (ol && !ink)) return false;
    im.material = lit; im.onBeforeRender = cutBefore;
    if (ol) { ol.material = ink; ol.onBeforeRender = cutBefore; }
    return true;
  }
  // 部队周围洞的半径（世界单位，洞心在部队半身高处）：一半半径以内全空，盖得住主将、旗与身边的兵
  const CUT_R = 1.8, CUT_Y = 0.85;
  // 一个景物条目（_buildProps 的 lists）→ LP 配方与变换：{ name, seed, lod, opts, sc: 数 | [x, y, z], tint, ink, cast, fade, dy }
  function lpPropSpec(kind, e, ctx) {
    const near = e.near || e.hi, h0 = phash(e.x, e.z, 3);
    const far = !(e.near || e.hi) || /Lo$/.test(kind);
    let base = kind.replace(/Lo$/, '');
    const T = (list, s) => {
      const [name, tH, opts] = list[Math.floor(h0 * list.length) % list.length];
      // 棋盘外远处的树只用一个变体；修订：近景树每块（ctx.chunk）一个变体，相邻块交替（块多了也不多出绘制）
      const seed = far ? 0 : ctx.chunkSeed ? ctx.chunkSeed(e) : Math.floor(phash(e.x, e.z, 7) * 2);
      const sz = lpSize(name, seed, opts), k = tH * s / sz.h;
      return { name, seed, opts: opts || undefined, lod: far ? 'far' : 'near', sc: [k * e.ax, k * e.ay, k * e.ax], tint: FLORA_SHOWY[name] ? [1, 1, 1] : e.c, ink: !!near, cast: !!near, fade: !!e.near, tree: true };
    };
    // 花木表：本文化在这个树位上换成的树。同一块（ctx.cell，约 5 格见方）里只取表中两种——成片的竹林、桃林，
    // 而不是一棵一样；也少一些绘制批次。只按位置哈希，_buildProps 的随机数序列不变
    const F = ctx.flora, FP = SG.LPProps.floraPick;
    const FT = (slot, s) => {
      const list = F && F.slots[slot];
      if (!list || !list.length) return null;
      const c = ctx.cell ? ctx.cell(e) : [0, 0];
      const a = FP(list, phash(c[0], c[1], 51));
      let b2 = a;
      for (let i = 0; i < 4 && b2 === a && list.length > 1; i++) b2 = FP(list, phash(c[0], c[1], 53 + i * 7));
      const it = phash(e.x, e.z, 57) < 0.6 ? a : b2;
      return T([[it[0], floraTreeH(it[0], it[2]), it[2]]], s);
    };
    // 灌木 / 矮灌的替身（针茅、红柳、蕨）：表中的 'bush' 表示保留原来的灌木
    const FS = slot => {
      const list = F && F.slots[slot];
      if (!list || !list.length) return null;
      const it = FP(list, phash(e.x, e.z, 61));
      return it[0] === 'bush' ? null : lpFloraProp(it, e, true);
    };
    switch (base) {
      case 'broad': {
        const bi = e.bi | 0;
        if (ctx.wet && ctx.wet(e) && (bi === 0 || bi === 5) && h0 < 0.35) {
          // 水边：东亚是垂柳，别处按花木表（杨、桦、椰枣、气根树……）
          if (!F) return T(LP_TREE.willow, e.s);
          if (F.wet && F.wet.length) { const w = FP(F.wet, phash(e.x, e.z, 59)); return T([[w[0], floraTreeH(w[0], w[2]), w[2]]], e.s); }
        }
        const ft = FT('broad', e.s);
        if (ft) return ft;
        if ((bi === 3 || ctx.south) && h0 > 0.78) return T(LP_TREE.bamboo, e.s);
        return T(bi === 3 ? LP_TREE.broadT : LP_TREE.broad, e.s);
      }
      case 'pine': return (e.bi === 6 || e.bi === 7) && e.y > BASE_Y + 1.6 ? T(LP_TREE.snowpine, e.s) : FT('pine', e.s) || T(LP_TREE.pine, e.s);
      case 'spruce': return T(LP_TREE.spruce, e.s);
      case 'poplar': case 'cypress': case 'acacia': case 'olive': case 'umbrella': return FT(base, e.s) || T(LP_TREE[base], e.s);
      case 'palm': return FT('palm', e.s) || T(e.bi === 3 || ctx.south ? LP_TREE.palmT : LP_TREE.palm, e.s);
      case 'rock': {
        // 修订：每种石头一个变体（随机朝向、高矮已够变化），只有巨石投影（第三轮：石头原来分成九组、二十多次绘制）
        const name = e.s < 0.17 ? 'rock_small' : e.s < 0.3 ? 'rock_large' : 'boulder', seed = 0;
        const sz = lpSize(name, seed), k = 1.9 * e.s / sz.w;
        return { name, seed, lod: 'near', sc: [k, k * (0.85 + phash(e.x, e.z, 11) * 0.3), k], tint: e.c, ink: true, cast: name === 'boulder', dy: -0.05 * e.s };
      }
      case 'bush': { const fs = FS('bush'); if (fs) return fs; const v = h0 < 0.5 ? 'pilot' : h0 < 0.8 ? 'round' : 'flowering'; const k = 0.62 * e.s / lpSize('bush', 0).w; return { name: 'bush', seed: 0, opts: { variant: v }, lod: 'near', sc: k, tint: e.c, ink: true, cast: false }; }
      case 'scrub': { const fs = FS('scrub'); if (fs) return fs; const k = 0.5 * e.s / lpSize('bush', 0).w; return { name: 'bush', seed: 1, opts: { variant: 'round' }, lod: 'near', sc: [k, k * 0.6, k], tint: [e.c[0] * 1.05, e.c[1] * 0.98, e.c[2] * 0.72], ink: true, cast: false }; }
      case 'hay': { const k = 0.4 * e.s / lpSize('haystack', 0).h; return { name: 'haystack', seed: 0, lod: 'near', sc: k, ink: true, cast: true }; }
      // 修订：墨线细一些（栅栏 / 石垣是点缀，不要比树还醒目）
      case 'fence': { const name = ctx.fence; const k = 0.84 * e.s / lpSize(name, 0).w; return { name, seed: 0, lod: 'near', sc: k, ink: true, inkW: 0.9, cast: false }; }
      case 'flora': return lpFloraProp(e.it, e, false);                       // 文化小景（_buildPropsLP 另加的一遍）
      case 'cairn': { if (F && F.cairn && F.cairn.length) return lpFloraProp(FP(F.cairn, h0), e, false); const k = 0.34 / lpSize('rock_small', 1).w; return { name: 'rock_small', seed: 1, lod: 'near', sc: [k, k * 1.4, k], tint: [1.08, 1.06, 1.02], ink: true, cast: false }; }
      case 'well': return { name: 'well', seed: 0, lod: 'near', sc: 0.5 / lpSize('well', 0).w, ink: true, cast: true };
      case 'cart': return { name: 'cart', seed: 0, opts: { color: '#B89A66' }, lod: 'near', sc: 1.0 / lpSize('cart', 0).d, ink: true, cast: true };
      default:
        if (/^hut_/.test(base)) { const [name, seed] = LP_HUT[base.slice(4)] || LP_HUT.han, k = 0.95 * e.s / lpSize(name, seed).w; return { name, seed, lod: 'near', sc: k, ink: true, cast: true }; }
        return null;
    }
  }

  // ---- 草丛 / 野花 / 卵石 / 落叶（合成一个不描墨线、随风摆的网格；与试点的 grassField 相同的做法）--
  const GRASS_HEX = [['#8DB45A', '#A6C46A', '#7AA44E', '#B4C878'], ['#B8B46A', '#C8C078', '#A6A25C', '#D0C888'], ['#C8B47A', '#D4C088', '#B8A46C', '#DCCB94'],
    ['#7EAE50', '#96C060', '#6A9A44', '#A8C870'], ['#C2B468', '#D0C276', '#B0A45C', '#D8CC84'], ['#A8B266', '#B8C072', '#96A05A', '#C4C880'], ['#86A85E', '#98B66A', '#749654', '#A8C078'], ['#90AE66', '#A2BC72', '#80A05A', '#B0C67E']];
  const FLOWER_HEX = ['#F5F0E6', '#F2B8C6', '#F4D35E', '#C9A8FF', '#F08C6C'];
  function grassMeshLP(items, seed) {
    const LP = SG.LP, P = LP.Paint;
    const M = new LP.MeshBuilder(seed || 811);
    M.jitter = 0.08;
    M.windGradient = true; M.wind = 0.5;
    const flowers = FLOWER_HEX.map(hx);
    for (const it of items) {
      const k = it.k;
      if (it.t === 'tuft') {
        const greens = (GRASS_HEX[it.bi | 0] || GRASS_HEX[0]).map(hx);
        M.windY0 = it.y; M.windY1 = it.y + 0.35 * k;
        M.tuft([it.x, it.y, it.z], (0.2 + M.random01() * 0.18) * k, 4 + ((M.random01() * 3) | 0), P.shade(greens[(M.random01() * 4) | 0], it.dim || 1));
      } else if (it.t === 'flowers') {
        M.windY0 = it.y; M.windY1 = it.y + 0.3;
        const fc = it.c || flowers[(M.random01() * flowers.length) | 0];
        for (let i = 0; i < 4; i++) {
          const a = M.random01() * Math.PI * 2, d = Math.sqrt(M.random01()) * 0.22 * k, x = it.x + Math.cos(a) * d, z = it.z + Math.sin(a) * d, fy = (0.12 + M.random01() * 0.12) * k;
          M.color = hx('#5E8E42'); M.segment([x, it.y, z], [x, it.y + fy, z], 0.008, 0.006, 3, false, false);
          M.color = fc; M.emission = 0.06;
          M.push().translate(x, it.y + fy, z).rotate(-20 + M.random01() * 40, M.random01() * 360, 0);
          M.disc([0, 0, 0], 0.05 * k, 5); M.disc([0, -0.003, 0], 0.05 * k, 5, true);
          M.color = hx('#F4D35E'); M.sphere([0, 0.008, 0], 0.016 * k, 4, 2, false);
          M.pop(); M.emission = 0;
        }
      } else if (it.t === 'speck') {
        M.wind = 0;
        M.color = it.c || flowers[(M.random01() * flowers.length) | 0]; M.emission = 0.05;
        M.disc([it.x, it.y + 0.02, it.z], (0.025 + M.random01() * 0.018) * k, 5);
        M.emission = 0; M.wind = 0.5;
      } else if (it.t === 'pebble') {
        M.wind = 0;
        const greys = [hx('#9C948A'), hx('#B3AB9E'), hx('#7F786F')], r = (0.04 + M.random01() * 0.04) * k;
        M.color = P.shade(greys[(M.random01() * 3) | 0], 0.92 + M.random01() * 0.14);
        M.push().translate(it.x, it.y, it.z).rotate(0, M.random01() * 360, 0).scale(1, 1, 0.7 + M.random01() * 0.3);
        M.lathe([[r, 0.004], [r * 0.75, r * 0.45], [0, r * 0.62]], 5, false, false, false);
        M.pop(); M.wind = 0.5;
      } else if (it.t === 'leaf') {
        M.wind = 0;
        const leaves = [hx('#9A6A3A'), hx('#B48A48'), hx('#7E5A36'), hx('#A87F3E')];
        M.color = P.shade(leaves[(M.random01() * 4) | 0], 0.92 + M.random01() * 0.16);
        M.push().translate(it.x, it.y + 0.018, it.z).rotate(0, M.random01() * 360, 0);
        M.disc([0, 0, 0], (0.035 + M.random01() * 0.02) * k, 4);
        M.pop(); M.wind = 0.5;
      }
    }
    if (M.isEmpty) return null;
    const mesh = LP.mesh(M.toGeometry(), { outline: false, castShadow: false });
    mesh.name = 'LP grass';
    return mesh;
  }

  // ---- 城池（LP）：按米建模（城心为原点，+Z 朝镜头），整体缩放 FORT_FS 到棋盘单位 --
  const FORT_FS = 0.35;          // 1 米 = 0.35 单位：城墙走道 4.14 米 = 1.45 单位（部队站立的墙顶）
  // 城上小亭与本阵的尺寸（米）：over 檐口出挑、ch 柱高、gw 门楼亭比墩台宽多少、cw 角楼亭宽 / 角楼半宽、keepZ 本阵中心在城心北多少（单位）、keepS 本阵缩放
  const FORT_TOPS = { over: 0.3, ch: 1.3, gw: -0.4, cw: 1.35, keepZ: 1.05, keepS: 0.85, nearCorner: true };
  function fortStyleLP(style) {
    if (style === 'roman') return { fam: 'roman', wall: 'stone', merlon: hx('#C8BEA8') };
    if (style === 'persia' || style === 'arab' || style === 'tarim' || style === 'kushan') return { fam: 'mud', wall: style === 'kushan' ? 'brick' : 'mud', merlon: hx(style === 'kushan' ? '#B07A5E' : '#C8A47A') };
    if (style === 'korea') return { fam: 'korea', wall: 'stone', merlon: hx('#A8A49A') };
    if (style === 'wa' || style === 'stilt' || style === 'celt' || style === 'german' || style === 'steppe') return { fam: 'timber', wall: 'rammed', merlon: null };
    return { fam: 'han', wall: 'rammed', merlon: PAL_LP().rammed };
  }
  const PAL_LP = () => SG.LP.PAL;
  // 方形的夯土 / 石砌墩台（四面都有层理）：中心 (x, z)，边长 s，高 h
  function lpBlock(M, kind, x, z, s, h, merl, rot) {
    const parts = SG.LPProps.parts;
    M.push().translate(x, 0, z).rotate(0, rot || 0, 0);
    parts.wall(M, { len: s, h, thick: s, kind, batter: 0.04, faces: 'fk' });
    M.push().rotate(0, 90, 0);
    parts.wall(M, { len: s - 0.02, h: h - 0.01, thick: s - 0.02, kind, batter: 0.04, faces: 'fk' });
    M.pop();
    if (merl) {
      const n = Math.max(2, Math.round(s / 1.15)), xs = [];
      for (let i = 0; i < n; i++) xs.push(-s / 2 + (i + 0.5) * s / n);
      for (let k = 0; k < 4; k++) { M.push().rotate(0, k * 90, 0); parts.merlons(M, xs, h, s / 2 - 0.2 - 0.04 * h, [s / n * 0.55, 0.7, 0.4], merl); M.pop(); }
    }
    M.pop();
  }
  // 歇山 / 攒尖的小亭（城楼、角楼）：四柱 + 栏额 + 屋顶，立在 y 高处
  // o：{ over 屋檐出挑（缺省 0.7 米）, ch 柱高（缺省 2.0 米）}
  function lpPavilion(M, x, y, z, w, d, style, pal, lanterns, o) {
    const LP = SG.LP, P = LP.Paint, parts = SG.LPProps.parts, PAL = PAL_LP();
    const hw = w / 2 - 0.25, hd = d / 2 - 0.25, ch = (o && o.ch) || 2.0, over = o && o.over != null ? o.over : 0.7;
    M.color = P.shade(PAL.stone, 0.95); M.box([x, y + 0.08, z], [w, 0.16, d], null, 'tfkrl');
    parts.columns(M, [[x - hw, z - hd], [x + hw, z - hd], [x - hw, z + hd], [x + hw, z + hd]], y + 0.16, y + 0.16 + ch, { r: 0.13 });
    M.color = PAL.hanRedDark; M.box([x, y + ch + 0.05, z + hd], [w - 0.3, 0.22, 0.16], null, 'fbt'); M.box([x, y + ch + 0.05, z - hd], [w - 0.3, 0.22, 0.16], null, 'kbt');
    M.color = P.shade(PAL.hanRed, 0.9); M.box([x, y + 0.75, z], [w - 0.7, 1.15, d - 0.7], null, 'fkrl');
    parts.hanRoof(M, { style, w: w - 0.2, d: d - 0.2, y: y + 0.16 + ch + 0.12, palette: pal || 'slate', detail: 'low', cx: x, cz: z, over });
    if (lanterns) for (const s of [-1, 1]) M.ribLantern([x + s * (hw - 0.1), y + ch - 0.35, z + hd + 0.12], 0.17, 0.4, PAL.vermilion, 'night', PAL.iron, true, 6);
  }
  // 圆塔（罗马石塔 / 西亚土坯塔）：中心 (x, z)，半径 r，高 h；roof：'cone' 瓦锥顶 / 'flat' 垛口平顶 / 'dome'
  function lpRoundTower(M, x, z, r, h, wallC, roof, merl) {
    const LP = SG.LP, P = LP.Paint, PAL = PAL_LP();
    M.push().translate(x, 0, z);
    // 修订：抹泥 / 砖砌的塔身是一整片平静的墙面（不再逐行换色、逐面抖动成马赛克）：两米以上一段，层理画成细的暗环
    const j0 = M.jitter;
    M.jitter = 0.025;
    M.color = P.shade(wallC, 0.86); M.cylinder([0, 0, 0], r * 1.08, r * 1.04, 0.5, 10, false, false, false);
    const rows = Math.max(1, Math.round((h - 0.5) / 2.2));
    M.color = P.shade(wallC, 0.98);
    for (let i = 0; i < rows; i++) M.cylinder([0, 0.5 + (h - 0.5) * i / rows, 0], r, r, (h - 0.5) / rows, 10, false, false, i === rows - 1);
    M.color = P.shade(wallC, 0.9);
    for (let y = 1.25; y < h - 0.6; y += 1.25) M.band([0, 0, 0], r + 0.02, r + 0.02, y - 0.05, y + 0.05, 10);
    M.jitter = j0;
    M.color = P.shade(wallC, 1.05); M.band([0, 0, 0], r + 0.08, r + 0.08, h - 0.12, h + 0.08, 10);
    if (roof === 'cone') { M.color = PAL.terracotta; M.cylinder([0, h + 0.08, 0], r + 0.35, 0, r * 1.25, 10, false, true, false); }
    else if (roof === 'dome') SG.LPProps.parts.dome(M, { c: [0, h + 0.08, 0], r: r * 0.7, drumH: 0.25, color: '#E8E0D0', sides: 10 });
    if (roof !== 'cone' && merl) { for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; M.color = P.shade(merl, 0.95 + 0.1 * (i % 2)); M.box([Math.cos(a) * (r - 0.2), h + 0.43, Math.sin(a) * (r - 0.2)], [0.5, 0.7, 0.5], null, 'tfkrl'); } }
    M.pop();
  }
  // 木望楼：四柱、平台、护栏与茅草攒尖顶
  function lpWatchtower(M, x, z, s, h) {
    const LP = SG.LP, P = LP.Paint, PAL = PAL_LP(), hs = s / 2 - 0.2;
    M.color = PAL.timber;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) M.segment([x + sx * hs, 0, z + sz * hs], [x + sx * hs * 0.9, h + 1.3, z + sz * hs * 0.9], 0.16, 0.13, 5);
    M.color = PAL.wood; M.box([x, h, z], [s + 0.3, 0.22, s + 0.3], P.shade(PAL.woodLight, 0.95), 'tbfkrl');
    M.color = P.shade(PAL.wood, 0.9);
    for (let k = 0; k < 4; k++) { M.push().translate(x, 0, z).rotate(0, k * 90, 0); M.box([0, h + 0.55, hs + 0.1], [s + 0.2, 0.7, 0.12], null, 'fkt'); M.pop(); }
    SG.LPProps.parts.thatchRoof(M, { w: s, d: s, y: h + 1.3, style: 'hip', over: 0.45, rise: s * 0.75, cx: x, cz: z });
  }
  // 木栅：一排削尖的木桩（沿 X，中心在原点，前方 +Z）
  function lpPalisade(M, len, h) {
    const PAL = PAL_LP(), P = SG.LP.Paint;
    const n = Math.max(3, Math.round(len / 0.42));
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + (i + 0.5) * len / n, hh = h * (0.92 + 0.08 * ((i * 7) % 3));
      M.color = P.shade(i % 2 ? PAL.wood : PAL.timber, 0.95 + 0.1 * ((i * 5) % 3) / 2);
      M.cylinder([x, 0, 0], 0.2, 0.19, hh, 5, false, false, false);
      M.color = P.shade(PAL.woodLight, 0.95); M.cone([x, hh, 0], 0.19, 0.42, 5);
    }
    M.color = PAL.timberDark; M.box([0, h * 0.62, -0.18], [len, 0.16, 0.12], null, 'tfkb');
  }
  /**
   * 城池（LP 版）：城墙、城门（缺口两侧门楼）、角楼、本阵。返回 { geo（描墨线）, plain（地面铺装，不描）, flag: 世界坐标, lamps }
   * 版式与第三版一致（墙沿城池外圈格中心线、墙顶 1.45 单位、门格是缺口），只换画风。
   */
  function buildFortLP(view, Tm, look, defHex) {
    const LP = SG.LP, P = LP.Paint, parts = SG.LPProps.parts, PAL = PAL_LP();
    const m = view.model, ca = Tm.castle, st = look.style, S = fortStyleLP(st);
    const gy = BASE_Y + 0.06;
    const cx = ORIGIN.x + ca.x * T + T / 2, cz = -(ORIGIN.z + ca.y * T + T / 2);
    const FS = FORT_FS, Rm = 2 * T / FS, Hm = 1.45 / FS, w0 = 1.12 / FS, timber = S.fam === 'timber';
    const M = new LP.MeshBuilder(((ca.x * 31 + ca.y) | 0) + 77), Pv = new LP.MeshBuilder(78);
    M.jitter = 0.06; M.aoStrength = 0.22; M.aoHeight = 1.4;
    // 修订：城楼 / 角楼的小亭矮一些、檐口出挑短一些（门楼亭与墩台同宽），本阵缩小并后移——城里的守将不再被屋顶遮住
    // （与第三版同样看得见：tests/battle-view.html?dist=38 的曹仁、夏侯惇，南皮的袁绍、颜良）
    const FT = FORT_TOPS, PAV = { over: FT.over, ch: FT.ch };
    Pv.jitter = 0.05;
    M.push().translate(cx, gy, cz).scale(FS);
    Pv.push().translate(cx, gy + 0.012, cz).scale(FS);
    // 内院铺地（不描墨线）：石板 / 夯土 / 草地
    {
      const ir = Rm - w0 / 2 + 0.2, n = 9, cell = 2 * ir / n;
      const tones = timber ? [hx('#A08A62'), hx('#968058'), hx('#AA9468')] : S.fam === 'mud' ? [hx('#D8C094'), hx('#CEB488'), hx('#E0C89C')] : [hx('#B8B0A0'), hx('#AAA294'), hx('#C4BCAC')];
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const x0 = -ir + i * cell, z0 = -ir + j * cell, c = P.shade(tones[(i * 3 + j * 5) % 3], 0.94 + 0.1 * SG.LP.hash01([i, j, 5], 3));
        Pv.quad([x0 + 0.03, 0, z0 + 0.03], [x0 + cell - 0.03, 0, z0 + 0.03], [x0 + cell - 0.03, 0, z0 + cell - 0.03], [x0 + 0.03, 0, z0 + cell - 0.03], [0, 1, 0], c);
      }
      Pv.color = P.shade(tones[1], 0.72);
      Pv.quad([-ir, -0.01, -ir], [ir, -0.01, -ir], [ir, -0.01, ir], [-ir, -0.01, ir], [0, 1, 0]);
    }
    const isGate = (x, y) => x >= 0 && y >= 0 && x < m.W && y < m.H && m.map[x][y] === TR().Gate;
    // 四边：out 为三维坐标的外向（+Z 朝镜头），yaw 把局部 +Z 转到外向
    const sides = [
      { ox: 0, oz: 1, yaw: 0, gate: isGate(ca.x, ca.y - 2) },
      { ox: 1, oz: 0, yaw: 90, gate: isGate(ca.x + 2, ca.y) },
      { ox: 0, oz: -1, yaw: 180, gate: isGate(ca.x, ca.y + 2) },
      { ox: -1, oz: 0, yaw: -90, gate: isGate(ca.x - 2, ca.y) },
    ];
    const cr = (timber ? 0.5 : S.fam === 'han' || S.fam === 'korea' ? 0.62 : 0.7) / FS;   // 角楼半宽
    const gap = 0.75 / FS, gr = (timber ? 0.45 : S.fam === 'han' || S.fam === 'korea' ? 0.5 : 0.55) / FS;   // 门洞半宽、门楼半宽
    const run = (x0, x1) => {
      const len = x1 - x0, xm = (x0 + x1) / 2;
      if (len < 0.2) return;
      M.push().translate(xm, 0, 0);
      if (timber) {
        // 土垒（梯形断面的草坡）+ 外沿木栅
        const bh = Hm * 0.45, b0 = w0 / 2 + 0.6, b1 = w0 / 2 - 0.4;
        M.color = hx('#8A7A52');
        M.quad([-len / 2, 0, b0], [len / 2, 0, b0], [len / 2, bh, b1], [-len / 2, bh, b1], [0, 0.6, 1], hx('#8E9A58'));
        M.quad([-len / 2, 0, -b0], [-len / 2, bh, -b1], [len / 2, bh, -b1], [len / 2, 0, -b0], [0, 0.6, -1], hx('#7E8A50'));
        M.quad([-len / 2, bh, -b1], [-len / 2, bh, b1], [len / 2, bh, b1], [len / 2, bh, -b1], [0, 1, 0], hx('#9AA462'));
        M.push().translate(0, bh - 0.1, b1 * 0.55);
        lpPalisade(M, len, Hm * 0.62);
        M.pop();
        // 走道：木板（部队站在墙顶 = Hm）
        M.color = PAL.wood; M.box([0, Hm - 0.12, -0.6], [len, 0.24, 2.0], P.shade(PAL.woodLight, 0.92), 'tfkb');
        for (let i = 0; i < Math.max(2, Math.round(len / 2.4)); i++) { const x = -len / 2 + (i + 0.5) * len / Math.max(2, Math.round(len / 2.4)); M.color = PAL.timber; M.segment([x, bh, -0.6], [x, Hm - 0.2, -0.6], 0.14, 0.12, 5); }
      } else {
        parts.wall(M, { len, h: Hm, thick: w0, kind: S.wall, batter: 0.07 });
        // 外侧垛口、内侧矮女墙、外脚勒脚
        const n = Math.max(2, Math.round(len / 1.25)), xs = [];
        for (let i = 0; i < n; i++) xs.push(-len / 2 + (i + 0.5) * len / n);
        if (S.fam === 'mud') { for (const x of xs) { M.color = P.shade(S.merlon, 0.95 + 0.08 * ((x * 13 | 0) % 2)); M.box([x, Hm + 0.3, w0 / 2 - 0.55], [0.75, 0.6, 0.5], null, 'tfkrl'); M.box([x, Hm + 0.78, w0 / 2 - 0.55], [0.42, 0.36, 0.4], null, 'tfkrl'); } }
        else parts.merlons(M, xs, Hm, w0 / 2 - 0.6, [len / n * 0.55, 0.78, 0.42], S.merlon);
        M.color = P.shade(S.merlon || PAL.stone, 0.9); M.box([0, Hm + 0.17, -w0 / 2 + 0.6], [len, 0.34, 0.3], null, 'tfkb');
        if (S.fam === 'han' || S.fam === 'korea') parts.plinth(M, -len / 2, len / 2, w0 / 2 - 0.05, 0.55);
      }
      M.pop();
    };
    const L = Rm;   // 半边长（墙中心线到城心）
    let flagAt = null;
    // 夜里的灯（世界坐标）：城门外侧门楼下各一盏、本阵门前一盏（SG.Gfx 的灯池，白天不亮）
    const lamps = [];
    const lampAt = (lx, ly, lz, sd) => {
      const r = (sd ? sd.yaw : 0) * Math.PI / 180, x = lx * Math.cos(r) + lz * Math.sin(r) + (sd ? sd.ox * Rm : 0), z = -lx * Math.sin(r) + lz * Math.cos(r) + (sd ? sd.oz * Rm : 0);
      lamps.push([cx + x * FS, gy + ly * FS, cz + z * FS]);
    };
    for (const sd of sides) {
      M.push().translate(sd.ox * Rm, 0, sd.oz * Rm).rotate(0, sd.yaw, 0);
      const a = -L + cr * 0.6, b = L - cr * 0.6;
      if (sd.gate) {
        const gw = gap + gr * 1.8;
        run(a, -gw); run(gw, b);
        // 门楼：缺口两侧的墩台 + 城楼小亭；门扇敞开贴在门洞内侧；缺口上方一道额枋与匾
        for (const s of [-1, 1]) {
          const tx = s * (gap + gr * 0.9), th = (1.45 + 0.45) / FS;
          if (timber) lpWatchtower(M, tx, 0, gr * 2, th - 1.2);
          else if (S.fam === 'han' || S.fam === 'korea') { lpBlock(M, S.wall, tx, 0, gr * 2, th, S.merlon && null, 0); lpPavilion(M, tx, th, 0, gr * 2 + FT.gw, gr * 2 + FT.gw, 'xieshan', S.fam === 'korea' ? 'grey' : 'slate', true, PAV); }
          else lpRoundTower(M, tx, 0, gr * 1.05, th, S.fam === 'roman' ? hx('#C8BEA8') : S.merlon, S.fam === 'roman' ? 'cone' : st === 'arab' ? 'dome' : 'flat', S.merlon);
          // 门扇（敞开、向内）
          M.color = timber ? PAL.timber : hx('#A83E2E');
          M.push().translate(s * gap, 0, -0.4).rotate(0, s * 70, 0);
          M.box([-s * 0.85, 1.55, 0], [1.7, 3.1, 0.14], null, 'tbfkrl');
          M.pop();
        }
        const ly = (1.45 + 0.25) / FS;
        lampAt(0, ly + 0.6, w0 / 2 + 2.2, sd);
        M.color = timber ? PAL.timberDark : PAL.hanRedDark;
        M.box([0, ly, w0 / 2 - 0.4], [2 * gap + 0.6, 0.42, 0.42], null, 'tbfkrl');
        M.color = PAL.lacquer; M.box([0, ly + 0.55, w0 / 2 - 0.25], [2.0, 0.75, 0.12], null, 'tfkrl');
        M.color = P.shade(PAL.stone, 0.9); M.box([0, 0.06, 0], [2 * gap + 0.4, 0.12, w0 * 0.9], null, 'tfkrl');
      } else {
        run(a, b);
        // 汉式墙段中间的马面
        if (S.fam === 'han') { lpBlock(M, S.wall, 0, w0 / 2 + 0.75, 2.6, Hm, null, 0); }
      }
      M.pop();
    }
    // 角楼
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * Rm, z = sz * Rm, th = (1.45 + 0.3) / FS;
      if (timber) lpWatchtower(M, x, z, cr * 2, th - 1.0);
      else if (S.fam === 'han' || S.fam === 'korea') { lpBlock(M, S.wall, x, z, cr * 2, th, S.merlon, 0); if (sz < 0 || FT.nearCorner) lpPavilion(M, x, th, z, cr * FT.cw, cr * FT.cw, 'pyramid', S.fam === 'korea' ? 'grey' : 'slate', false, PAV); }
      else lpRoundTower(M, x, z, cr, th, S.fam === 'roman' ? hx('#C8BEA8') : S.merlon, S.fam === 'roman' ? 'cone' : 'flat', S.merlon);
    }
    // 本阵（城心偏北 0.45 单位，部队站在南侧前方）
    M.push().translate(0, 0, -FT.keepZ / FS).scale(FT.keepS);
    lpKeep(M, st, S);
    M.pop();
    lampAt(0, 2.6 * FT.keepS, -FT.keepZ / FS + 3.2 * FT.keepS, null);
    // 帅旗位置（与第三版同：东北角 (0.85, 0.85) 单位，Unity 北 = 三维 −Z）
    flagAt = { x: cx + 0.85, y: gy, z: cz - 0.85 };
    M.pop(); Pv.pop();
    return { geo: M.isEmpty ? null : M.toGeometry(), plain: Pv.isEmpty ? null : Pv.toGeometry(), flag: flagAt, lamps, tris: M.triangleCount + Pv.triangleCount };
  }
  // 各文化的本阵（米，原点为本阵中心地面，正面朝 +Z）
  function lpKeep(M, st, S) {
    const LP = SG.LP, P = LP.Paint, parts = SG.LPProps.parts, PAL = PAL_LP();
    if (S.fam === 'han' || S.fam === 'korea') {
      const korea = S.fam === 'korea';
      // 三层台基、朱柱殿身、重檐（金顶 / 高句丽灰瓦）
      M.color = PAL.stoneLight; M.box([0, 0.3, 0], [5.6, 0.6, 3.4], P.shade(PAL.stoneLight, 1.04), 'tfkrl');
      M.color = PAL.stone; M.box([0, 0.75, 0.05], [4.9, 0.3, 2.9], P.shade(PAL.stoneLight, 1.0), 'tfkrl');
      M.color = PAL.stone; M.box([0, 0.3, 1.95], [1.5, 0.6, 0.6], null, 'tfrl');
      const y0 = 0.9;
      M.color = korea ? hx('#8E5A44') : PAL.hanRed; M.box([0, y0 + 1.0, -0.15], [3.8, 2.0, 1.8], null, 'fkrl');
      parts.columns(M, [[-1.8, 1.0], [-0.6, 1.0], [0.6, 1.0], [1.8, 1.0]], y0, y0 + 2.0, { r: 0.13 });
      M.color = PAL.lacquer; M.box([0, y0 + 0.8, 0.76], [0.9, 1.6, 0.06], null, 'f');
      parts.window(M, { x: -1.2, y: y0 + 1.2, z: 0.75, w: 0.7, h: 0.7 }); parts.window(M, { x: 1.2, y: y0 + 1.2, z: 0.75, w: 0.7, h: 0.7 });
      const r1 = parts.hanRoof(M, { style: 'hip', w: 4.4, d: 2.6, y: y0 + 2.05, palette: korea ? 'grey' : 'gold', detail: 'mid', over: 0.75, rise: 1.0 });
      M.color = korea ? hx('#8E5A44') : PAL.hanRed; M.box([0, r1.ridgeY - 0.15, 0], [2.6, 1.0, 1.3], null, 'fkrl');
      parts.hanRoof(M, { style: korea ? 'xieshan' : 'hip', w: 3.0, d: 1.6, y: r1.ridgeY + 0.35, palette: korea ? 'grey' : 'gold', detail: 'mid', over: 0.6 });
      return;
    }
    if (S.fam === 'roman') {
      // 列柱神庙：台基、前后两排柱、赤陶瓦三角山墙朝前
      M.color = PAL.stoneLight; M.box([0, 0.35, 0], [5.0, 0.7, 3.4], hx('#E8E2D4'), 'tfkrl');
      const cols = []; for (let i = 0; i < 5; i++) for (const z of [1.25, -1.25]) cols.push([-1.9 + i * 0.95, z]);
      parts.columns(M, cols, 0.7, 3.0, { r: 0.17, color: '#ECE6D8', base: '#D8D0C0', sides: 8 });
      M.color = hx('#E4DCCC'); M.box([0, 1.85, 0], [3.2, 2.3, 1.6], null, 'fkrl');
      M.color = hx('#E8E2D4'); M.box([0, 3.12, 0], [4.9, 0.3, 3.2], null, 'tbfkrl');
      M.push().rotate(0, 90, 0); parts.terracottaRoof(M, { style: 'gable', w: 3.1, d: 4.6, y: 3.27, over: 0.25, rise: 1.0, detail: 'low' }); M.pop();
      return;
    }
    if (S.fam === 'mud') {
      if (st === 'kushan' || st === 'tarim') {
        M.push().scale(0.62); parts.stupa(M, { r: 2.2 }); M.pop();
        return;
      }
      // 平顶宫殿 + 正面伊万 + 穹顶（阿拉伯加尖塔）
      const wc = hx(st === 'arab' ? '#E4D4B0' : '#D8B88A');
      M.color = wc; M.box([0, 1.4, 0.1], [4.6, 2.8, 2.6], null, 'fkrl');
      parts.flatRoof(M, { w: 4.6, d: 2.6, y: 2.8, color: st === 'arab' ? '#E4D4B0' : '#D8B88A', cz: 0.1 });
      M.color = P.shade(wc, 1.05); M.box([0, 2.0, 1.45], [2.4, 4.0, 0.5], null, 'tfrl');
      M.color = hx('#3A2E28'); M.box([0, 1.25, 1.71], [1.3, 2.5, 0.04], null, 'f');
      M.color = hx(st === 'arab' ? '#C9A04A' : '#4E8E96'); M.box([0, 3.6, 1.72], [2.2, 0.3, 0.06], null, 'f');
      parts.dome(M, { c: [0, 3.25, -0.2], r: 1.25, drumH: 0.5, shape: st === 'arab' ? 'hemi' : 'onion', color: st === 'arab' ? '#F0EAE0' : '#5E9C94', drum: '#D8CBB4' });
      return;
    }
    // 木构文化
    if (st === 'steppe') {
      const felt = hx('#EEE6D6');
      M.color = felt; M.cylinder([0, 0, 0], 2.0, 2.0, 1.5, 12, false, false, false);
      M.color = hx('#B8442E'); M.band([0, 0, 0], 2.02, 2.02, 1.0, 1.2, 12);
      M.color = P.shade(felt, 0.95); M.cylinder([0, 1.5, 0], 2.1, 0.5, 1.2, 12, false, true, false);
      M.color = PAL.gold; M.cylinder([0, 2.7, 0], 0.5, 0.15, 0.35, 10, false, true, true);
      M.color = hx('#B8442E'); M.box([0, 0.65, 2.0], [0.8, 1.3, 0.12], null, 'f');
      for (const s of [-1, 1]) { M.color = PAL.timber; M.segment([s * 2.3, 0, 1.4], [s * 2.3, 5.0, 1.4], 0.08, 0.06, 5); M.color = hx('#3A2E28'); M.cylinder([s * 2.3, 3.6, 1.4], 0.12, 0.45, 1.2, 6, false, false, false); }
      return;
    }
    if (st === 'celt') {
      M.color = hx('#A88A62'); M.cylinder([0, 0, 0], 2.0, 2.0, 1.6, 12, false, false, false);
      M.color = hx('#C8A868'); M.cylinder([0, 1.5, 0], 2.6, 0.1, 2.6, 12, false, true, false);
      M.color = PAL.timberDark; M.box([0, 0.75, 1.98], [0.9, 1.5, 0.1], null, 'f');
      return;
    }
    // 倭 / 南海：高床殿；日耳曼：长屋
    if (st === 'german') {
      M.color = PAL.timber; M.box([0, 1.1, 0], [5.4, 2.2, 2.6], null, 'fkrl');
      parts.thatchRoof(M, { w: 5.6, d: 2.6, y: 2.2, style: 'gable', rise: 2.0 });
      M.color = PAL.timberDark; M.box([0, 0.9, 1.32], [1.0, 1.8, 0.06], null, 'f');
      return;
    }
    for (const x of [-2.0, 0, 2.0]) for (const z of [-0.9, 0.9]) { M.color = PAL.timber; M.segment([x, 0, z], [x, 1.8, z], 0.14, 0.12, 5); }
    M.color = PAL.wood; M.box([0, 1.85, 0], [4.8, 0.2, 2.6], P.shade(PAL.woodLight, 0.95), 'tbfkrl');
    M.color = P.shade(PAL.woodLight, 0.92); M.box([0, 2.65, 0], [3.8, 1.4, 1.9], null, 'fkrl');
    parts.thatchRoof(M, { w: 4.0, d: 2.1, y: 3.3, style: 'gable', rise: 2.3, over: 0.55 });
    if (st === 'wa') for (const s of [-1, 1]) { M.color = PAL.timberDark; M.segment([s * 2.5, 5.4, -0.3], [s * 2.9, 6.6, 0.3], 0.07, 0.05, 4); M.segment([s * 2.5, 5.4, 0.3], [s * 2.9, 6.6, -0.3], 0.07, 0.05, 4); }
  }

  // ---- 桥（LP）：木桥（汉、木构文化）/ 石桥（罗马、西亚）；桥面与第三版同高（部队站在桥面上）--
  function bridgeInto(M, b, stone) {
    const LP = SG.LP, P = LP.Paint, PAL = PAL_LP();
    const cx = ORIGIN.x + b.x * T + T / 2, cz = -(ORIGIN.z + b.y * T + T / 2), y = WATER_Y + 0.34;
    const ax = b.axis === 'x', L = T + 0.6, Wd = 1.0;
    M.push().translate(cx, y, cz).rotate(0, ax ? 0 : 90, 0);
    if (stone) {
      M.color = PAL.stoneLight; M.box([0, -0.07, 0], [L, 0.14, Wd], P.shade(PAL.stoneLight, 1.04), 'tbfkrl');
      for (const s of [-1, 1]) { M.color = PAL.stone; M.box([0, 0.09, s * (Wd / 2 - 0.05)], [L, 0.2, 0.1], null, 'tfkrl'); }
      for (const s of [-1, 1]) { M.color = PAL.stoneDark; M.box([s * 0.55, -0.42, 0], [0.3, 0.62, Wd * 0.9], null, 'fkrl'); }
    } else {
      const n = 9;
      for (let i = 0; i < n; i++) { const x = -L / 2 + (i + 0.5) * L / n; M.color = P.shade(i % 2 ? PAL.wood : PAL.woodLight, 0.92 + 0.08 * ((i * 7) % 3) / 2); M.box([x, -0.04, 0], [L / n - 0.02, 0.08, Wd], null, 'tbfkrl'); }
      for (const s of [-1, 1]) {
        M.color = PAL.timber; M.box([0, 0.2, s * (Wd / 2 - 0.04)], [L, 0.06, 0.07], null, 'tbfk');
        for (let i = 0; i < 4; i++) { const x = -L / 2 + 0.15 + i * (L - 0.3) / 3; M.color = PAL.timberDark; M.box([x, 0.08, s * (Wd / 2 - 0.04)], [0.08, 0.26, 0.08], null, 'tfkrl'); }
        M.color = PAL.timberDark; M.segment([s * 0.55, -0.7, -Wd * 0.3], [s * 0.55, -0.05, -Wd * 0.3], 0.07, 0.07, 5); M.segment([s * 0.55, -0.7, Wd * 0.3], [s * 0.55, -0.05, Wd * 0.3], 0.07, 0.07, 5);
      }
    }
    M.pop();
  }

  // ============================================================ UnitVisual --
  // 一支部队：骑马的主将（js/figure.js 中精度模型）+ 若干实例化士兵（BattleView.crowd，低精度、势力色）+ 头顶信息。
  // 动作：待机、行军（沿路径行走 / 小跑）、攻击（突进 + 挥击）、受击、必杀（蓄势）、溃散（倒地）。
  // 没有载入 figure.js 时退回旧版低多边形模型（SG.Models.commander / soldier）。
  const FIG_CULTS = { han: 1, nanman: 1, wa: 1, yi: 1, korea: 1, steppe: 1, seasia: 1, tarim: 1, kushan: 1, persia: 1, arab: 1, roman: 1, celt: 1, german: 1, sarmatian: 1, india: 1, africa: 1, moor: 1 };
  const figCult = c => (FIG_CULTS[c] ? c : SG.cultureBase && FIG_CULTS[SG.cultureBase(c)] ? SG.cultureBase(c) : 'han');
  const MOUNTED_CULTS = { steppe: 1, sarmatian: 1 };
  const _bv = new THREE.Vector3(), _bm = new THREE.Matrix4(), _bi = new THREE.Matrix4();
  class UnitVisual {
    constructor(view, unit, col) {
      this.view = view; this.u = unit; this.col = col;
      this.group = new THREE.Group();
      this.group.name = 'Unit_' + unit.gen.name;
      view.group.add(this.group);
      // 兼容旧接口：受击闪白 / 火计灼烧 / 必杀着色写到 material.flash / flashColor，每帧转给人物模型
      this.material = { flash: 0, flashColor: new THREE.Color(1, 1, 1) };
      this._mesh = null;
      this.ring = SG.Gfx.mesh(flatDisc(0.95), view.sideRing[sideIx(unit)], { castShadow: false, receiveShadow: false });
      this.ring.position.y = 0.04;
      this.ring.renderOrder = 2;
      this.group.add(this.ring);
      this.bucket = -1;
      this.pos = view.tile(unit.x, unit.y);      // 逻辑位置（动画写这里）
      this.facing = unit.side === 0 ? 90 : -90;  // Unity 偏航角（度）
      this.yaw = this.facing;
      this.flash = 0;
      this.heat = 0;                             // 火计灼烧的橙色发光（1 → 0）
      this.heatSeed = Math.random() * 10;
      this.confuseRing = null;
      this.labelPos = new THREE.Vector3();
      this.labelAlpha = 1;                       // C# WorldFollow.alphaMul
      this.holdLabel = false;                    // 控制器置 true 时，阵亡部队的标签暂不隐藏（单挑画面播完前）
      this.lbl = { dx: 0, dy: 0, fade: 1, tdx: 0, tdy: 0, tfade: 1, z: -30, shown: false };
      this.info = null; this.follow = null;
      // 第三版：人物模型与动作
      this.fig = null; this.horse = null; this.figRoot = null; this.sold = [];
      this.anim = { t: Math.random() * 4, act: null, actT: 0, moving: 0, gait: 'walk', last: new THREE.Vector3(), routing: false, tintKey: '' };
      this.culture = unit.side > 1 && unit.gen && unit.gen.culture ? unit.gen.culture : view.cultureOf(unit.side);   // 第六版：贼寇 / 奇遇按其本地文化
      this.group.position.copy(this.pos);
      this.group.rotation.y = SG.yawToThree(this.yaw);
      this.anim.last.copy(this.pos);
      // 人物模型：BattleView 预载（分片生成面部贴图、士兵动作烘焙）完成后由 figuresReady() 建立；在此之前只显示光环与名牌
      this.figMode = !!(view.crowd && SG.Figure);
      if (!this.figMode) this._useLowPoly();
      this._buildLabel();
      this.refresh();
    }
    _useLowPoly() {
      this.figMode = false;
      this._mesh = SG.Gfx.mesh(new THREE.BufferGeometry(), this._lp = SG.Gfx.newLowPoly(), { castShadow: true, receiveShadow: true });
      this.group.add(this._mesh);
      this.material = this._lp;
      this.bucket = -1;
    }
    figuresReady() {
      if (!this.figMode || this.fig) return;
      try { this._buildFigures(); }
      catch (e) {
        console.error(e);
        if (this.figRoot && this.figRoot.parent) this.figRoot.parent.remove(this.figRoot);
        this.fig = this.horse = this.figRoot = null;
        this._useLowPoly();
      }
      this.bucket = -1;
      this.refresh();
    }

    get active() { return this.group.visible; }
    // 兼容 C# 写法 V.Vis(u).gameObject.activeSelf
    get gameObject() { const self = this; return { get activeSelf() { return self.group.visible; } }; }
    get transform() { return this.group; }
    // 残影等特效用的网格：旧版为部队的合并网格；第三版为主将与战马当前姿势的烘焙几何体（部队局部坐标）
    get mesh() { return this._mesh || { geometry: this.ghostGeometry() }; }

    _buildFigures() {
      const u = this.u, hex = cssHex(this.col);
      const g = this.fig = SG.Figure.general(u.gen, { color: hex, lod: 'mid', mounted: true });
      const h = this.horse = SG.Figure.horse({ color: hex, lod: 'mid', seed: Math.abs(u.gen.id | 0) % 5, culture: this.culture, general: true,
        armor: this.culture === 'persia' || this.culture === 'sarmatian' ? 'scale' : 'cloth' });
      h.mount(g);
      const root = this.figRoot = new THREE.Group();
      root.name = 'Figures';
      root.add(h.root);
      h.root.rotation.y = Math.PI;              // 模型面朝 +Z，部队前方为局部 −Z
      h.root.position.set(0, 0, -0.36);
      root.scale.setScalar(FIG_S);
      h.root.position.multiplyScalar(1 / FIG_S);
      this.group.add(root);
      // 墨线外壳（名为 outline 或 LP 墨线材质）不投影、不接收影子（figure.js 的请求：外壳投影会把影子撑胖一圈）
      root.traverse(o => { if (o.isMesh && o.name !== 'outline' && !(o.material && o.material.userData && o.material.userData.lpKind === 'outline')) { o.castShadow = true; o.receiveShadow = true; } });
    }
    // 士兵的兵种与队形（部队局部坐标，前方为 −Z）
    _soldierSlots(n) {
      // 第七版：按兵种（SG.Arms）——骑兵类全骑、弓兵类多弓手、步兵类多枪刀；兵种关掉时照旧按文化
      const A = SG.Arms, ad = A && this.u && this.u.gen && this.u.side < 2 ? A.def(this.u.gen) : null;
      const mounted = ad ? ad.base === 'cav' : !!MOUNTED_CULTS[this.culture];
      const S = [];
      if (mounted) {
        const P = [[-0.5, 0.45], [0.5, 0.45], [-0.5, 1.05], [0.5, 1.05]];
        for (let i = 0; i < n && i < 4; i++) S.push({ x: P[i][0], z: P[i][1], type: 'cavalry', mounted: true });
        return S;
      }
      const P = [[-0.52, 0.22], [0.52, 0.22], [0, 0.4], [-0.6, 0.72], [0.6, 0.72], [0, 0.86]];
      const T6 = ad && ad.base === 'arc' ? ['archer', 'archer', 'spear', 'archer', 'archer', 'sword'] : ad ? ['spear', 'spear', 'sword', 'spear', 'sword', 'archer'] : ['spear', 'spear', 'sword', 'archer', 'archer', 'sword'];
      for (let i = 0; i < n && i < 6; i++) S.push({ x: P[i][0] + ((i * 37) % 7 - 3) * 0.012, z: P[i][1], type: T6[i], mounted: false });
      return S;
    }
    _syncSoldiers(n) {
      const cr = this.view.crowd;
      if (!cr) return;
      const want = this._soldierSlots(n);
      while (this.sold.length > want.length) { const s = this.sold.pop(); cr.remove(s.id); }
      const hex = cssHex(this.col), cul = figCult(this.culture);
      for (let i = this.sold.length; i < want.length; i++) {
        const w = want[i];
        const id = cr.add({ type: w.type, culture: cul, color: hex, seed: ((this.u.gen.id | 0) + i) % 2, mounted: w.mounted });
        this.sold.push({ id, x: w.x, z: w.z, type: w.type, mounted: w.mounted, clip: '', jitter: (i * 0.37) % 1 });
      }
      this._placeSoldiers(true);
    }
    _placeSoldiers(force) {
      const cr = this.view.crowd;
      if (!cr || !this.sold.length) return;
      const gp = this.group.position, ry = this.group.rotation.y, c = Math.cos(ry), s = Math.sin(ry);
      const key = gp.x.toFixed(3) + ',' + gp.y.toFixed(3) + ',' + gp.z.toFixed(3) + ',' + ry.toFixed(3);
      if (!force && key === this._placeKey) return;
      this._placeKey = key;
      const lift = gp.y - this.view.groundY(gp.x, gp.z);
      for (const q of this.sold) {
        const wx = gp.x + q.x * c + q.z * s, wz = gp.z - q.x * s + q.z * c;
        const wy = this.view.groundY(wx, wz) + Math.max(0, lift);
        cr.setTransform(q.id, wx, wy, wz, ry + Math.PI, FIG_S);
        q.wx = wx; q.wy = wy; q.wz = wz;     // 第四版：脚下圆影的位置
      }
    }
    // 动作：clip ∈ attack | hit | special | rout；dur 秒
    act(kind, dur) {
      const A = this.anim;
      if (A.routing && kind !== 'rout') return;
      if (kind === 'hit' && A.act && (A.act.kind === 'attack' || A.act.kind === 'special') && A.actT < A.act.dur * 0.7) return;
      const style = this.fig ? this.fig.style : 'pole';
      const heavy = Math.random() < 0.4;
      const D = {
        attack: { dur: 0.75, rider: heavy ? 'heavy' : (Math.random() < 0.5 ? 'light1' : 'light2'), horse: 'gallop', sold: q => q.mounted ? 'attack' : q.type === 'archer' ? 'bowShoot' : (Math.random() < 0.5 ? 'light1' : 'heavy') },
        hit: { dur: 0.5, rider: Math.random() < 0.5 ? 'hit' : 'hitB', horse: 'idle', sold: q => q.mounted ? 'hit' : (Math.random() < 0.6 ? 'hit' : 'block') },
        special: { dur: 1.2, rider: 'special', horse: 'rear', sold: q => q.mounted ? 'charge' : 'cheer' },
        rout: { dur: 1.1, rider: 'hit', horse: 'rear', sold: q => q.mounted ? 'die' : (Math.random() < 0.5 ? 'die' : 'knockdown') },
      }[kind];
      if (!D) return;
      if (style === 'bow' && kind === 'attack') D.rider = 'bowShoot';
      A.act = { kind, dur: dur || D.dur, rider: D.rider, horse: D.horse };
      A.actT = 0;
      if (kind === 'rout') A.routing = true;
      const cr = this.view.crowd;
      if (cr) for (const q of this.sold) {
        if (kind === 'hit' && Math.random() < 0.35) continue;
        const clip = D.sold(q);
        q.clip = clip;
        cr.play(q.id, clip, { t0: cr.time - q.jitter * 0.12 });
      }
    }
    _buildLabel() {
      if (typeof document === 'undefined' || !SG.UI || !SG.UI.follow) return;
      injectStyle();
      const u = this.u;
      const anchor = document.createElement('div');
      anchor.className = 'sg-uinfo-anchor';
      const card = document.createElement('div');
      card.className = 'sg-uinfo side' + u.side;
      const stripe = document.createElement('i');
      stripe.className = 'sg-stripe';
      stripe.style.background = cssHex(this.col);
      const name = document.createElement('div');
      name.className = 'sg-nm';
      const bar = document.createElement('div');
      bar.className = 'sg-bar';
      const fill = document.createElement('i');
      fill.style.background = `linear-gradient(90deg, ${SIDE_BAR[sideIx(u)]}, ${SG.Gfx.shade(SIDE_BAR[sideIx(u)], 0.35).getStyle()})`;
      bar.appendChild(fill);
      card.appendChild(stripe); card.appendChild(name); card.appendChild(bar);
      const stem = document.createElement('i');   // 标签被挤开时连回部队的引线
      stem.className = 'sg-stem';
      anchor.appendChild(stem);
      anchor.appendChild(card);
      this.info = {
        anchor, card, name, fill, stem, lastText: '', lastW: -1, sel: false,
        w: 0, h: 0, gap: 0, dirty: true, tf: '', stemH: -1, z: null,
      };
      this.follow = SG.UI.follow(anchor, () => this.labelPos, { offsetY: 0, hideBeyond: 90 });
      this._updateLabelPos();
    }
    _updateLabelPos() {
      // C#：WorldFollow 偏移 74（参考分辨率像素）≈ 旗顶之上
      this.labelPos.copy(this.group.position);
      this.labelPos.y += 2.3;
    }

    refresh() {
      const u = this.u;
      if (this.figMode) {
        const b = !u.alive && !this.anim.routing ? 0 : M.clamp(Math.ceil(u.troops / 900), u.alive ? 1 : 0, 6);
        if (this.fig && b !== this.bucket && !this.anim.routing && this.group.visible) { this.bucket = b; this._syncSoldiers(MOUNTED_CULTS[this.culture] ? Math.ceil(b * 4 / 6) : b); }
      } else {
        const b = M.clamp(Math.ceil(u.troops / 350), u.alive ? 1 : 0, 12);
        if (b !== this.bucket) {
          this.bucket = b;
          const mb = new SG.MeshBuilder();
          SG.Models.commander(mb, V(0, 0, 0.35), this.col, 1.5);
          for (let i = 0; i < b; i++) {
            const row = M.idiv(i, 4), cIdx = i % 4;
            const p = V((cIdx - 1.5) * 0.38 + (row % 2) * 0.1, 0, -0.25 - row * 0.36);
            SG.Models.soldier(mb, p, this.col, true, 1.3);
          }
          const old = this._mesh.geometry;
          this._mesh.geometry = mb.toGeometry();
          if (old) old.dispose();
        }
      }
      if (this.info) {
        const I = this.info;
        // 第六版：第三方的小字（贼 / 隐 / 商）、藏着的伏兵（本方与观战时才看得到）标「伏」
        const en = isEn() ? 1 : 0;
        const tag = (u.side > 1 ? '<span class="sg-utag" data-no-i18n>' + BAND_TAG[bandKey(u)][en] + '</span>' : '') + (u.hidden ? '<span class="sg-utag hid" data-no-i18n>' + (u.stealth ? ['潜', 'S'] : ['伏', 'A'])[en] + '</span>' : '');
        const text = tag + (u.commander ? '<span class="sg-star">★</span>' : '') + SG.esc(u.gen.name) + '<span class="sg-tr">' + u.troops + '</span>';
        if (text !== I.lastText) { I.name.innerHTML = text; I.lastText = text; I.dirty = true; }
        const max = Math.max(1, SG.maxTroops ? SG.maxTroops(u.gen) : (u.gen.maxTroops || u.troops || 1));
        const w = M.clamp01(u.troops / max);
        if (w !== I.lastW) { I.fill.style.width = (w * 100).toFixed(1) + '%'; I.lastW = w; }
        I.card.classList.toggle('cmd', !!u.commander);
        I.card.classList.toggle('hid', !!u.hidden);
        I.anchor.classList.toggle('cmd', !!u.commander);
        I.card.style.visibility = u.alive ? '' : 'hidden';
      }
      if (u.confused > 0 && !this.confuseRing) {
        this.confuseRing = SG.Gfx.mesh(flatDisc(0.6), SG.Gfx.unlit(C(0.75, 0.5, 1), SG.Gfx.ringTexture, 0.9), { castShadow: false, receiveShadow: false });
        this.confuseRing.position.y = 1.75;
        this.confuseRing.renderOrder = 5;
        this.group.add(this.confuseRing);
      }
      if (u.confused <= 0 && this.confuseRing) {
        this.group.remove(this.confuseRing);
        this.confuseRing.material.dispose();
        this.confuseRing = null;
      }
      this._spRefresh();          // 必杀技的限时加成（光环 + 名牌小字）
    }

    // dir 为 three 世界向量
    face(dir) {
      if (dir.x * dir.x + dir.z * dir.z > 0.001) this.facing = Math.atan2(dir.x, -dir.z) * M.rad2deg;
    }
    rest() { this.anim.moving = 0; }
    flashHit() { this.flash = 1; this.act('hit'); }
    burn() { this.heat = 1; }
    // 选中（光标所在）部队：标签置顶、描边加亮，窄屏时也显示兵力
    setSelected(on) {
      const I = this.info;
      if (!I || I.sel === on) return;
      I.sel = on;
      I.card.classList.toggle('sel', on);
      I.anchor.classList.toggle('sel', on);
      I.dirty = true;
    }

    update(dt, time) {
      const u = this.u, A = this.anim;
      this.yaw = M.lerpAngle(this.yaw, this.facing, dt * 10);
      this.group.rotation.y = SG.yawToThree(this.yaw);
      let shake = 0;
      if (this.flash > 0) {
        this.flash = Math.max(0, this.flash - dt * 4);
        shake = Math.sin(time * 80) * 0.03 * this.flash;
      }
      // 受击闪白（C# _Flash）与火计灼烧的橙色闪烁合成到同一个 flash / flashColor 上
      const burn = this.heat > 0 ? M.smoothStep(0, 1, this.heat) * 0.55 * (0.86 + 0.14 * Math.sin(time * 26 + this.heatSeed)) : 0;
      if (this.heat > 0) this.heat = Math.max(0, this.heat - dt * 0.42);
      const mat = this.material;
      const fc = mat.flashColor;
      if (fc && fc.isColor) {
        if (burn > 0) fc.copy(HEAT_TINT).lerp(WHITE, this.flash / (this.flash + burn));
        else if (fc.r !== 1 || fc.g !== 1 || fc.b !== 1) fc.copy(WHITE);
      }
      mat.flash = Math.max(this.flash, burn);
      this._spUpdate(dt, time);   // 必杀技：加成光环、着色光（可能盖过 flash）
      // 位置：贴地（动画只写 pos；跳跃等抬高的部分保留）
      const gy = this.view.groundY(this.pos.x, this.pos.z);
      this.group.position.set(this.pos.x + shake, Math.max(this.pos.y, gy), this.pos.z);
      if (this.confuseRing) this.confuseRing.rotation.y -= 200 * M.deg2rad * dt;
      // 行进速度 → 步态
      const sp = dt > 0 ? Math.hypot(this.pos.x - A.last.x, this.pos.z - A.last.z) / dt : 0;
      A.last.copy(this.pos);
      if (sp > 0.6) A.moving = 0.15; else if (A.moving > 0) A.moving = Math.max(0, A.moving - dt);
      A.t += dt;
      // 阵营光环抬到格子周围的地表之上（坡地上不被地面遮住）
      const tk = u.x + ',' + u.y;
      if (tk !== this._ringKey && A.moving <= 0) { this._ringKey = tk; this.ring.position.y = 0.04 + Math.min(0.45, Math.max(0, this.view._ringY(u.x, u.y, 0.9))); }
      if (this.fig) this._animate(dt, sp, mat);
      this.labelAlpha = ((u.alive || this.holdLabel) && this.group.visible) ? (u.acted && u.side === this.view.model.side ? 0.55 : 1) : 0;
      if (this.follow) {
        this._updateLabelPos();
        this.follow.alpha = this.labelAlpha * this.lbl.fade;   // BattleView._layoutLabels 随后按避让结果再设
      }
    }
    _animate(dt, sp, mat) {
      const A = this.anim, cr = this.view.crowd;
      if (!this.group.visible) { if (this.sold.length) { for (const q of this.sold) cr.remove(q.id); this.sold.length = 0; } return; }
      const moving = A.moving > 0 && !A.routing;
      const gait = sp > 7 ? 'gallop' : sp > 3.2 ? 'trot' : 'walk';
      if (moving) A.gait = gait;
      let act = A.act;
      if (act) { A.actT += dt; if (A.actT >= act.dur && !A.routing) { A.act = act = null; } }
      // 主将与战马
      let hc = 'idle', rc = 'idle', rt = A.t, ht = A.t;
      if (act) { rc = act.rider; rt = Math.min(A.actT, act.dur); hc = act.horse; ht = A.actT; if (act.kind === 'rout') { rt = Math.min(A.actT, 0.45); } }
      else if (moving) { hc = A.gait; }
      if (hc === 'rear' && A.actT > 1.1) hc = 'idle';
      try {
        this.horse.setPose(hc, ht);
        this.fig.setPose(SG.Figure.clips[rc] ? rc : 'idle', rt, { gallop: hc === 'gallop' });
        if (this.fig.update) this.fig.update(dt);
      } catch (e) { /* 片段缺失时保持上一姿势 */ }
      // 着色（受击闪白 / 灼烧 / 必杀光）
      const k = mat.flash > 0.01 ? Math.round(mat.flash * 20) / 20 : 0;
      const key = k ? cssHex(mat.flashColor) + k : '';
      if (key !== A.tintKey) {
        A.tintKey = key;
        try { this.fig.setTint(k ? cssHex(mat.flashColor) : '#ffffff', k * 0.8); this.horse.setTint(k ? cssHex(mat.flashColor) : '#ffffff', k * 0.6); } catch (e) { /* 忽略 */ }
      }
      // 士兵：动作结束后回到待机 / 行军片段
      if (cr && this.sold.length) {
        const base = (q) => q.mounted ? (moving ? (A.gait === 'walk' ? 'walk' : A.gait) : 'idle') : (moving ? (A.gait === 'walk' ? 'walk' : 'run') : 'idle');
        for (const q of this.sold) {
          if (A.routing) continue;
          if (act && q.clip && q.clip !== 'idle' && q.clip !== 'walk' && q.clip !== 'run' && q.clip !== 'trot' && q.clip !== 'gallop') continue;
          const b = base(q);
          if (q.clip !== b) { q.clip = b; cr.play(q.id, b, { phase: q.jitter }); }
        }
        this._placeSoldiers(false);
      }
    }
    // 主将 + 战马当前姿势烘焙为静态几何体（部队局部坐标；残影特效用，调用方负责释放）
    ghostGeometry() {
      const pos = [], idx = [];
      if (this.fig) {
        this.group.updateMatrixWorld(true);
        _bi.copy(this.group.matrixWorld).invert();
        const meshes = [];
        this.figRoot.traverse(o => { if (o.isMesh && o.visible && o.geometry && o.geometry.attributes.position) meshes.push(o); });
        for (const ms of meshes) {
          const g = ms.geometry, P = g.attributes.position, base = pos.length / 3;
          _bm.multiplyMatrices(_bi, ms.matrixWorld);
          const skinned = ms.isSkinnedMesh && typeof ms.applyBoneTransform === 'function';
          if (skinned && ms.skeleton) ms.skeleton.update();
          const n = P.count;
          for (let i = 0; i < n; i++) {
            _bv.fromBufferAttribute(P, i);
            if (skinned) ms.applyBoneTransform(i, _bv);
            _bv.applyMatrix4(_bm);
            pos.push(_bv.x, _bv.y, _bv.z);
          }
          if (g.index) { const I = g.index.array; for (let i = 0; i < I.length; i++) idx.push(I[i] + base); }
          else for (let i = 0; i < n; i++) idx.push(i + base);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      if (idx.length) geo.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
      return geo;
    }

    dispose() {
      if (this.follow) { try { this.follow.remove(); } catch (e) { /* 忽略 */ } this.follow = null; }
      if (this.info && this.info.anchor.parentNode) this.info.anchor.parentNode.removeChild(this.info.anchor);
      this.info = null;
      if (this._mesh && this._mesh.geometry) this._mesh.geometry.dispose();
      if (this._lp) this._lp.dispose();
      if (this.confuseRing) this.confuseRing.material.dispose();
      this._spDispose();
      const cr = this.view.crowd;
      if (cr) for (const q of this.sold) cr.remove(q.id);
      this.sold.length = 0;
      if (this.figRoot && this.figRoot.parent) this.figRoot.parent.remove(this.figRoot);
      try { if (this.fig) this.fig.dispose(); if (this.horse) this.horse.dispose(); } catch (e) { console.error(e); }
      this.fig = this.horse = this.figRoot = null;
      if (this.group.parent) this.group.parent.remove(this.group);
    }
  }

  // ============================================================ BattleView --
  class BattleView {
    constructor(model) {
      this.model = model;
      this.M = model;                 // C# 字段名
      this.T = T;
      this.group = new THREE.Group();
      this.group.name = 'BattleView';
      this.visuals = new Map();       // BUnit → UnitVisual
      this.highlights = [];
      this.hlMats = new Map();
      this.hlGeos = new Map();        // "x,y" → 贴合地形的高亮网格
      this.time = 0;
      this.disposed = false;
      this.emitters = [];
      this.burnFx = new Map();        // "x,y" → { emitters }
      this.temp = [];                 // 临时网格（特效）
      this.cursorUnit = null;
      this._lblKey = '';              // 视口尺寸变化时重新量标签
      this._lblMeasureT = 0;
      this.stats = { buildMs: 0, terrainTris: 0, propTris: 0, fortTris: 0, trees: 0, rocks: 0, tufts: 0 };
      const t0 = performance.now();
      this.build();
      this.stats.buildMs = performance.now() - t0;
      if (SG.Gfx && SG.Gfx.scene) SG.Gfx.scene.add(this.group);
      // 第四版：战场的时刻（主场景的 SG.Gfx.mood；缺省为温暖的午后 BattleView.MOOD_HOUR）。战略地图隐藏时会把氛围还原成它构建前的
      // 时刻，所以每帧在 update 里确认一次；释放时还原为开战前的时刻
      const st = SG.Gfx && SG.Gfx.moodState ? SG.Gfx.moodState() : null;
      this._moodPrev = st ? st.hour : null;
      this._moodHour = BattleView.MOOD_HOUR;
      this._applyMood();
    }
    get root() { return this.group; }
    // setMood('dawn' | 'morning' | 'noon' | 'afternoon' | 'golden' | 'dusk' | 'night' | 小时数 | null)：战场的时刻（null = 缺省的午后）
    setMood(what) {
      const H = SG.LP && SG.LP.MOOD_HOURS;
      this._moodHour = what == null ? BattleView.MOOD_HOUR : typeof what === 'number' ? what : (H && H[what] != null ? H[what] : BattleView.MOOD_HOUR);
      this._applyMood();
      return SG.Gfx && SG.Gfx.moodState ? SG.Gfx.moodState() : null;
    }
    _applyMood() {
      const G = SG.Gfx;
      if (this.disposed || !G || !G.mood || !G.setMood || this._moodHour == null) return;
      const st = G.moodState();
      if (!st || Math.abs(st.hour - this._moodHour) > 1e-3) G.setMood(this._moodHour);
    }

    get boardCenter() { return SG.U(ORIGIN.x + this.model.W * T / 2, 0, ORIGIN.z + this.model.H * T / 2); }

    // 格坐标（u, v；格子中心为整数）↔ 世界坐标
    _uv(wx, wz) { return { u: (wx - ORIGIN.x) / T - 0.5, v: (-wz - ORIGIN.z) / T - 0.5 }; }
    // 地表高度（世界坐标 x, z → y）；水面以下的地方取涉水高度（部队、士兵站在水里而不是河底）
    groundY(wx, wz) {
      if (!this.ter) return 0.08;
      const u = (wx - ORIGIN.x) / T - 0.5, v = (-wz - ORIGIN.z) / T - 0.5;
      const xi = Math.round(u), yi = Math.round(v);
      if (this._bridgeY && xi >= 0 && yi >= 0 && xi < this.model.W && yi < this.model.H) {
        const b = this._bridgeY[yi * this.model.W + xi];
        if (b && Math.abs(u - xi) < 0.55 && Math.abs(v - yi) < 0.55) return b;
      }
      return Math.max(this._gridH(u, v), WADE_Y);
    }
    // 格子中心的地表高度（旧接口名）
    topH(x, y) {
      if (this._tileY) return this._tileY[y * this.model.W + x];
      return 0.08;
    }
    // 格子中心（three 世界坐标）：部队站立处（河川为涉水高度、桥为桥面、城墙为墙顶）
    tile(x, y) {
      const h = this._tileY ? this._tileY[M.clamp(y, 0, this.model.H - 1) * this.model.W + M.clamp(x, 0, this.model.W - 1)] : 0.08;
      return SG.U(ORIGIN.x + x * T + T / 2, h, ORIGIN.z + y * T + T / 2);
    }
    cultureOf(side) {
      const setup = this.model.setup || {};
      let c = null;
      try {
        const city = side === 1 ? setup.target : (setup.src || null);
        if (city && SG.CultureArt && SG.CultureArt.cultureOfCity) c = SG.CultureArt.cultureOfCity(city);
      } catch (e) { c = null; }
      return c || (this.look && this.look.culture) || 'han';
    }

    // ---------------------------------------------------------- 构建 --
    build() {
      const m = this.model, Tn = TR();
      const setup = m.setup || {};
      const look = this.look = BattleLook.of(setup);
      const atkCol = this._factionColor(setup.attacker);
      const defCol = this._factionColor(setup.defender);
      const ph = this.stats.phases = {};
      let tp = performance.now();
      const lap = k => { const n = performance.now(); ph[k] = Math.round(n - tp); tp = n; };
      // 第四版：有 SG.LP / SG.LPProps 时按 Lanternvale 风格画布景（否则第三版）
      this._lp = LPOK();
      const Tm = this.ter = terrainModel(this);
      const W = m.W, H = m.H;
      lap('model');
      this._buildTerrainMesh(); lap('terrain');
      // 各格的站立高度（取渲染出的地表，与网格三角形一致）
      this._tileY = new Float32Array(W * H);
      this._bridgeY = new Float32Array(W * H);
      for (const k of Tm.bridges.keys()) { const [x, y] = k.split(',').map(Number); this._bridgeY[y * W + x] = WATER_Y + 0.34; }
      for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
        const t = m.map[x][y], o = y * W + x;
        let h = this._gridH(x, y);
        if (this._bridgeY[o]) h = this._bridgeY[o];
        else if (t === Tn.River || t === TERRAIN_WATER) h = WADE_Y;
        else if (t === Tn.Wall) h = BASE_Y + 0.06 + 1.45;
        else if (Tm.inFort(x, y)) h = BASE_Y + 0.06;
        this._tileY[o] = Math.max(h, WADE_Y);
      }
      this._buildWater(); lap('water');
      this._buildProps(); lap('props');
      // 城池
      if (this._lp) this._buildFortLP(look, defCol);
      else {
        const fb = new SG.MeshBuilder();
        buildFort(this, fb, Tm, look, defCol);
        this._buildBridges(fb);
        const fortMat = SG.Gfx.masonryMaterial ? SG.Gfx.masonryMaterial(36, 90) : SG.Gfx.lowPoly();
        this._fortMat = fortMat;
        const fort = SG.Gfx.mesh(fb.toGeometry(), fortMat, { castShadow: true, receiveShadow: true });
        fort.name = 'Fort';
        this.stats.fortTris = fb.count / 3;
        this.group.add(fort);
      }
      lap('fort');
      // 光标
      this.cursor = SG.Gfx.mesh(flatDisc(T * 0.62), SG.Gfx.unlit(C(1, 0.85, 0.35), SG.Gfx.ringTexture, 1), { castShadow: false, receiveShadow: false });
      this.cursor.name = 'Cursor';
      this.cursor.renderOrder = 4;
      this.cursor.visible = false;
      this.group.add(this.cursor);
      this.cursorGlow = SG.Gfx.mesh(flatDisc(T * 0.62), SG.Gfx.additive(C(1, 0.78, 0.35)), { castShadow: false, receiveShadow: false });
      this.cursorGlow.material.opacity = 0.32;
      this.cursorGlow.renderOrder = 3;
      this.cursorGlow.visible = false;
      this.group.add(this.cursorGlow);
      this.hlGeo = flatDisc(T * 0.5);
      // 部队脚下的阵营光环（攻方蓝、守方红，与兵力条同色）
      this.sideRing = [0, 1, 2].map(i => SG.Gfx.unlit(SIDE_BAR[i], SG.Gfx.ringTexture, 0.7));
      // 粒子与光（绘制顺序：烟尘 → 火底热光 → 火舌 → 火花 / 炽热火芯）
      this.glow = new ParticlePool(1200, THREE.AdditiveBlending, 1.0, 14);   // 火花、法术光点、火芯
      this.flame = new ParticlePool(1400, THREE.NormalBlending, 1.0, 13, flameTexture());
      this.heat = new ParticlePool(500, THREE.AdditiveBlending, 1.0, 12);
      this.dust = new ParticlePool(900, THREE.NormalBlending, 0.6, 11);      // 烟尘
      this.group.add(this.dust.points);
      this.group.add(this.heat.points);
      this.group.add(this.flame.points);
      this.group.add(this.glow.points);
      this.lights = [];
      for (let i = 0; i < 2; i++) {
        const l = new THREE.PointLight(C(1, 0.5, 0.2), 0, 6, 1);
        l.castShadow = false;
        l.userData = { busy: false, base: 0, cur: 0, seed: i * 17.3, glow: null };
        this.group.add(l);
        this.lights.push(l);
      }
      // 部队：人物模型（figure.js）的士兵为同一个实例化士兵群
      this.crowd = null;
      if (SG.Figure && typeof SG.Figure.crowd === 'function') {
        // 第三轮修订：LP 版的士兵脚下已有柔和的圆影（UnitShadows），不再另投实时阴影
        try { this.crowd = SG.Figure.crowd({ lod: 'low', shadow: !this._lp }); this.crowd.root.name = 'Soldiers'; this.group.add(this.crowd.root); }
        catch (e) { console.error(e); this.crowd = null; }
      }
      // 第四版：部队（主将、战马、士兵）脚下柔和的圆影，全部部队一次绘制（每帧在 update 里摆放）
      this._blobs = null;
      if (this._lp && SG.LP.BlobShadows) {
        this._blobs = new SG.LP.BlobShadows(Math.max(16, m.units.length * 8));
        this._blobs.mesh.name = 'UnitShadows';
        this.group.add(this._blobs.mesh);
      }
      lap('fx');
      for (const u of m.units) {
        const v = this.createUnit(u, u.side === 0 ? atkCol : u.side === 1 ? defCol : SG.Gfx.color(BAND_HEX[bandKey(u)]));
        if (u.pending || !u.alive) v.group.visible = false;   // 第六版：迟到的贼寇在杀到之前不出现
      }
      this.viewer = -1;   // 第六版：看棋盘的一方（控制器设定；−1 = 观战，伏兵也看得到）
      this.syncHidden();
      lap('units');
      // 人物模型：分片预载（面部贴图、模板、士兵群动作烘焙）后再建，不卡住开场；this.ready 在部队模型就绪后兑现
      this.ready = this.crowd ? this._prepareFigures() : Promise.resolve(this);
    }
    _prepareFigures() {
      const t0 = performance.now();
      const vis = [...this.visuals.values()];
      const fc = c => (SG.Figure.cultures && SG.Figure.cultures.indexOf(c) >= 0 ? c : 'han');
      const cults = [...new Set(vis.map(v => fc(v.culture)))];
      const specs = [];
      for (const v of vis) for (const q of v._soldierSlots(6)) {
        const sp = { type: q.type, culture: fc(v.culture), seed: ((v.u.gen.id | 0)) % 2, mounted: q.mounted };
        for (const sd of [0, 1]) { const o = Object.assign({}, sp, { seed: sd }); if (!specs.some(e => e.type === o.type && e.culture === o.culture && e.seed === o.seed && e.mounted === o.mounted)) specs.push(o); }
      }
      let p;
      try { p = SG.Figure.preload({ cultures: cults, types: ['spear'], generals: vis.map(v => v.u.gen), generalLod: 'mid', crowd: specs }); }
      catch (e) { console.error(e); p = Promise.resolve(); }
      return p.catch(e => { console.error(e); }).then(() => {
        if (this.disposed) return this;
        const t1 = performance.now();
        for (const v of this.visuals.values()) v.figuresReady();
        this.stats.phases.preload = Math.round(t1 - t0);
        this.stats.phases.figures = Math.round(performance.now() - t1);
        return this._warmShaders();
      });
    }
    // 第三版修订：人物建好后先编译着色器（compileAsync，最多等 1.5 秒）并渲染两帧再兑现 ready——
    // 慢的 GPU 上第一回合开始时人物已经画出来（不再只有光环与名牌）
    async _warmShaders() {
      const t0 = performance.now();
      try {
        const r = SG.Gfx.renderer, sc = SG.Gfx.scene, cam = SG.Gfx.camera;
        if (r && sc && cam) {
          // 没有 KHR_parallel_shader_compile 时 compileAsync 只会告警并退化为同步编译：直接同步编译
          const par = r.extensions && r.extensions.has && r.extensions.has('KHR_parallel_shader_compile');
          if (r.compileAsync && par) await Promise.race([r.compileAsync(sc, cam), SG.wait(1.5)]);
          else r.compile(sc, cam);
        }
      } catch (e) { /* 首帧再编译 */ }
      if (SG.frame) { await SG.frame(); await SG.frame(); }
      this.stats.phases.warm = Math.round(performance.now() - t0);
      return this;
    }

    // 平滑地形网格（非均匀栅格：棋盘内细、棋盘外粗），顶点色 = 群落底色，aMat = (沙, 岩石倾向, 雪, 1 − 农田)
    _buildTerrainMesh() {
      const Tm = this.ter, G = Tm.G, m = this.model, W = m.W, H = m.H;
      const xs = terrainAxis(W, EXT_X), ys = terrainAxis(H, EXT_Y), nx = xs.length, ny = ys.length, N = nx * ny;
      const P = new Float32Array(N * 3), Nn = new Float32Array(N * 3), Cc = new Float32Array(N * 3), Am = new Float32Array(N * 4), Bt = new Float32Array(N * 4);
      const hh = new Float32Array(N);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) hh[j * nx + i] = Tm.heightAt(xs[i], ys[j]);
      // 网格外缘：最外 3 格逐渐压平到外圈「裙边」的高度（远景不露出网格的断面；裙边为陆地或海面，取外缘多数）
      const uMin = xs[0], uMax = xs[nx - 1], vMin = ys[0], vMax = ys[ny - 1];
      const edgeD = (u, v) => Math.min(u - uMin, uMax - u, v - vMin, vMax - v);
      let wet = 0, tot = 0;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (edgeD(xs[i], ys[j]) < 1.01) { tot++; if (hh[j * nx + i] < WATER_Y) wet++; }
      const seaSkirt = wet > tot * 0.5, skirtY = seaSkirt ? WATER_Y - 0.7 : BASE_Y - 0.05;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = sm(0, 3, edgeD(xs[i], ys[j])); if (k < 1) hh[j * nx + i] = M.lerp(skirtY, hh[j * nx + i], k); }
      const nu = G.nu, nv = G.nv, tint = [0, 0, 0], edgeTint = [0, 0, 0];
      let edgeN = 0;
      // 第四版：LP 地形材质与绘制式的顶点色（vec4：sRGB 反照率 + alpha 里的自发光编码 0）
      this._roadTex = this._lp ? roadTextureLP(Tm) : null;
      const lpMat = this._lp ? boardMaterialLP(W, H, this._roadTex) : null;
      const C4 = lpMat ? new Float32Array(N * 4) : null, edge4 = [0, 0, 0];
      const pal = C4 ? meadowPal() : null, pw = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const o = j * nx + i, u = xs[i], v = ys[j], h = hh[o];
        P[o * 3] = ORIGIN.x + (u + 0.5) * T; P[o * 3 + 1] = h; P[o * 3 + 2] = -(ORIGIN.z + (v + 0.5) * T);
        // 法线：栅格差分（非均匀间距）
        const i0 = Math.max(0, i - 1), i1 = Math.min(nx - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(ny - 1, j + 1);
        const dhdx = (hh[j * nx + i1] - hh[j * nx + i0]) / ((xs[i1] - xs[i0]) * T), dhdz = (hh[j1 * nx + i] - hh[j0 * nx + i]) / ((ys[j1] - ys[j0]) * T);
        const nl = Math.sqrt(dhdx * dhdx + 1 + dhdz * dhdz);
        Nn[o * 3] = -dhdx / nl; Nn[o * 3 + 1] = 1 / nl; Nn[o * 3 + 2] = dhdz / nl;
        // 群落底色（四角群落色的双线性混合）
        const fi = Tm.gi(u), fj = Tm.gj(v);
        const ci = Math.max(0, Math.min(nu - 2, Math.floor(fi))), cj = Math.max(0, Math.min(nv - 2, Math.floor(fj))), tx = M.clamp01(fi - ci), ty = M.clamp01(fj - cj);
        tint[0] = tint[1] = tint[2] = 0;
        for (const [a, b, w] of [[0, 0, (1 - tx) * (1 - ty)], [1, 0, tx * (1 - ty)], [0, 1, (1 - tx) * ty], [1, 1, tx * ty]]) {
          const bc = BIOME_TINT[G.biome[(cj + b) * nu + ci + a]] || BIOME_TINT[0];
          tint[0] += bc[0] * w; tint[1] += bc[1] * w; tint[2] += bc[2] * w;
        }
        const inB = u > -0.5 && u < W - 0.5 && v > -0.5 && v < H - 0.5;
        const fo = inB ? Tm.maskAt(Tm.mask.forest, u, v) : sm(0.3, 0.7, bilinear(G.forest, nu, nv, fi, fj));
        const mt = inB ? Tm.maskAt(Tm.mask.mountain, u, v) : 0;
        const pl = inB ? Tm.maskAt(Tm.mask.plain, u, v) + Tm.maskAt(Tm.mask.forest, u, v) * 0.3 : 1;
        // 农田：棋盘外照世界地图；棋盘内只在城外两三格内淡淡地出现（田块的田埂会和格线混淆）
        const dCa = Math.hypot(u - Tm.castle.x, v - Tm.castle.y);
        const dOut = Math.max(-0.5 - u, u - (W - 0.5), -0.5 - v, v - (H - 0.5), 0);
        // 第三版修订：棋盘内保留约 35% 的淡淡田色（不再是一块与周围农田硬接的绿毯），棋盘边的过渡加宽到 3 格；
        // 草原、沙漠群落不画农田（不再出现台阶状的田块）
        const biF = G.biome[M.clamp(Math.round(fj), 0, nv - 1) * nu + M.clamp(Math.round(fi), 0, nu - 1)] | 0;
        const farm = bilinear(G.farm, nu, nv, fi, fj) * M.clamp01(pl) * (1 - fo) * M.lerp(Math.max(0.35, 0.75 * sm(6.5, 3.2, dCa)), 1, sm(0, 3, dOut)) * (biF === 1 || biF === 2 ? 0.1 : 1);
        const road = Tm.Tr ? 1 - sm(0.05, 0.12, bilinear(G.road, nu, nv, fi, fj)) : 0;
        const fortK = inB ? Tm.maskAt(Tm.mask.fort, u, v) : 0;
        let r = tint[0], g = tint[1], b = tint[2];
        r += (FOREST_TINT[0] - r) * fo * 0.55; g += (FOREST_TINT[1] - g) * fo * 0.55; b += (FOREST_TINT[2] - b) * fo * 0.55;
        // 山岳：荒芜的灰褐（高处、陡处更明显）；山丘：略带赭黄的草坡
        const hl = inB ? Tm.maskAt(Tm.mask.hill, u, v) : 0;
        const bare = Math.max(mt * 0.75, sm(BASE_Y + 1.3, BASE_Y + 2.6, h) * 0.6);
        r += (0.56 - r) * bare; g += (0.52 - g) * bare; b += (0.42 - b) * bare;
        r += (0.58 - r) * hl * 0.25; g += (0.6 - g) * hl * 0.25; b += (0.34 - b) * hl * 0.25;
        const rk = road * (1 - fortK) * (h > WATER_Y + 0.15 ? 1 : 0);
        r += (DIRT_TINT[0] - r) * rk * 0.8; g += (DIRT_TINT[1] - g) * rk * 0.8; b += (DIRT_TINT[2] - b) * rk * 0.8;
        Cc[o * 3] = r; Cc[o * 3 + 1] = g; Cc[o * 3 + 2] = b;
        const ed = edgeD(u, v);
        if (ed < 3.01) { if (ed > 2.5) { edgeTint[0] += r; edgeTint[1] += g; edgeTint[2] += b; edgeN++; } }
        const sand = bilinear(G.sand, nu, nv, fi, fj);
        const bi = G.biome[Math.round(fj) * nu + Math.round(fi)] | 0;
        // 第三版修订：积雪按世界地图的绝对海拔（世界雪线约 6–7.8）：低地战场（中原、两河）的山上不再有雪
        const gSnow = bilinear(G.snow, nu, nv, fi, fj);
        const coldW = G.synth ? 1 : Math.max(gSnow > 0.05 ? 1 : 0, sm(3.4, 5.8, bilinear(G.h, nu, nv, fi, fj)));
        const cold = (bi === 6 || bi === 7 ? 1 : bi === 0 || bi === 1 ? 0.6 : 0) * coldW;
        const snow = Math.max(gSnow, sm(BASE_Y + 3.0, BASE_Y + 3.7, h) * cold);
        Am[o * 4] = sand; Am[o * 4 + 1] = mt * 0.5 + sm(BASE_Y + 1.4, BASE_Y + 2.6, h) * 0.3; Am[o * 4 + 2] = snow * (1 - mt); Am[o * 4 + 3] = 1 - M.clamp01(farm * (1 - rk) * (1 - fortK));
        // 积雪：山岳上高出本格山基约 1.4–1.85 以上的峰顶（寒冷度按群落）
        const peakH = inB && mt > 0.01 ? h - bilinear(Tm.tgt, W, H, u, v) : 0;
        Bt[o * 4] = hl * (1 - rk * 0.6); Bt[o * 4 + 1] = mt; Bt[o * 4 + 2] = (COLD[bi] || 0) * coldW * sm(1.4, 1.85, peakH) * mt;
        if (C4) {
          // 绘制式地面：群落四色（四角混合）的草地斑块 → 森林地面 / 丘坡的赭黄 / 田块 / 泥土路 / 岩石 / 沙 / 雪
          for (const q of pw) q[0] = q[1] = q[2] = 0;
          for (const [a, b, w] of [[0, 0, (1 - tx) * (1 - ty)], [1, 0, tx * (1 - ty)], [0, 1, (1 - tx) * ty], [1, 1, tx * ty]]) {
            const P4 = pal[G.biome[(cj + b) * nu + ci + a]] || pal[0];
            for (let q = 0; q < 4; q++) { pw[q][0] += P4[q][0] * w; pw[q][1] += P4[q][1] * w; pw[q][2] += P4[q][2] * w; }
          }
          const n1 = vnoise(u * 0.5, v * 0.5, 1), n2 = vnoise(u * 1.6, v * 1.6, 2), n3 = vnoise(u * 2.7, v * 2.7, 3);
          let c = paintMeadow(pw, n1, n2, n3);
          if (fo > 0.01) c = mix3(c, mix3(mul3(pw[3], 0.84), hx('#6E6A3C'), 0.12 + 0.22 * n3), fo * 0.62);
          if (hl > 0.01) c = mix3(c, mix3(pw[0], hx('#C8B878'), 0.5), hl * (0.32 + 0.3 * n2) * (1 - rk));
          // 修订：田块（权重 aMat.w）与道路（距离场贴图，Bt.w = 可铺路的权重）改在着色器里画，边缘在任何网格疏密下都清楚
          Bt[o * 4 + 3] = (1 - fortK) * sm(WATER_Y + 0.1, WATER_Y + 0.2, h);
          if (bare > 0.01) c = mix3(c, mul3(mix3(hx('#8E877C'), hx('#AAA294'), n2), 0.92 + 0.12 * n3), M.clamp01(bare * 1.2));
          if (sand > 0.01) c = mix3(c, mul3(hx('#E2CFA0'), 0.95 + 0.08 * n2), M.clamp01(sand));
          const snowK = Math.max(Am[o * 4 + 2], Bt[o * 4 + 2]);
          if (snowK > 0.01) c = mix3(c, mul3(hx('#EEF1F5'), 0.95 + 0.06 * n3), M.clamp01(snowK));
          if (h < WATER_Y) c = mix3(c, mul3(hx('#B4A27C'), 1 - 0.25 * M.clamp01((WATER_Y - h) / 0.9)), M.clamp01((WATER_Y - h) / 0.2));
          C4[o * 4] = M.clamp01(c[0]); C4[o * 4 + 1] = M.clamp01(c[1]); C4[o * 4 + 2] = M.clamp01(c[2]); C4[o * 4 + 3] = 0;
          if (ed > 2.5 && ed < 3.01) { edge4[0] += C4[o * 4]; edge4[1] += C4[o * 4 + 1]; edge4[2] += C4[o * 4 + 2]; }
        }
      }
      const idx = new (N > 65535 ? Uint32Array : Uint16Array)((nx - 1) * (ny - 1) * 6);
      const split = new Uint8Array((nx - 1) * (ny - 1));   // 1：沿 a–d 对角线切分
      let q = 0;
      for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
        // 沿较短的对角线切分（起伏处更平滑）
        if (Math.abs(hh[a] - hh[d]) <= Math.abs(hh[b] - hh[c])) { idx[q++] = a; idx[q++] = b; idx[q++] = d; idx[q++] = a; idx[q++] = d; idx[q++] = c; split[j * (nx - 1) + i] = 1; }
        else { idx[q++] = a; idx[q++] = b; idx[q++] = c; idx[q++] = b; idx[q++] = d; idx[q++] = c; }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
      geo.setAttribute('color', C4 ? new THREE.BufferAttribute(C4, 4) : new THREE.BufferAttribute(Cc, 3));
      geo.setAttribute('aMat', new THREE.BufferAttribute(Am, 4));
      geo.setAttribute('aBt', new THREE.BufferAttribute(Bt, 4));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.computeBoundingSphere();
      // 外缘 3 格的顶点色渐变到外缘平均色（与裙边一致）
      if (edgeN) { edgeTint[0] /= edgeN; edgeTint[1] /= edgeN; edgeTint[2] /= edgeN; }
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const k = sm(0, 3, edgeD(xs[i], ys[j]));
        if (k >= 1) continue;
        const o = j * nx + i;
        for (let c = 0; c < 3; c++) Cc[o * 3 + c] = M.lerp(edgeTint[c], Cc[o * 3 + c], k);
        if (C4 && edgeN) for (let c = 0; c < 3; c++) C4[o * 4 + c] = M.lerp(edge4[c] / edgeN, C4[o * 4 + c], k);
        Am[o * 4] *= k; Am[o * 4 + 1] *= k; Am[o * 4 + 2] *= k; Am[o * 4 + 3] = M.lerp(1, Am[o * 4 + 3], k); Bt[o * 4 + 3] *= k;
      }
      if (C4 && edgeN) { edge4[0] /= edgeN; edge4[1] /= edgeN; edge4[2] /= edgeN; }
      const mat = this._terrainMat = lpMat || battleTerrainMaterial(W, H);
      const mesh = SG.Gfx.mesh(geo, mat, { castShadow: false, receiveShadow: true });
      mesh.name = 'Board';
      this.group.add(mesh);
      // 裙边：网格外的一圈大平面（陆地用同一地形材质、外缘平均色；海面用水面材质）
      {
        const X0 = ORIGIN.x + (uMin + 0.5) * T, X1 = ORIGIN.x + (uMax + 0.5) * T, Z0 = ORIGIN.z + (vMin + 0.5) * T, Z1 = ORIGIN.z + (vMax + 0.5) * T, R = 260;
        const y = seaSkirt ? WATER_Y : skirtY;
        const pos = [], col = [], nor = [], ix = [];
        const pts = [[X0, Z0], [X1, Z0], [X1, Z1], [X0, Z1], [X0 - R, Z0 - R], [X1 + R, Z0 - R], [X1 + R, Z1 + R], [X0 - R, Z1 + R]];
        for (const [x, z] of pts) { pos.push(x, y, -z); nor.push(0, 1, 0); if (seaSkirt) col.push(0, 0, 0); else if (C4) col.push(edge4[0], edge4[1], edge4[2], 0); else col.push(edgeTint[0], edgeTint[1], edgeTint[2]); }
        for (let k = 0; k < 4; k++) { const a = k, b = (k + 1) % 4, c = 4 + k, d = 4 + (k + 1) % 4; ix.push(a, c, d, a, d, b); }
        const sg = new THREE.BufferGeometry();
        sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        sg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        sg.setAttribute('color', new THREE.Float32BufferAttribute(col, C4 && !seaSkirt ? 4 : 3));
        if (!seaSkirt) sg.setAttribute('aMat', new THREE.Float32BufferAttribute(new Float32Array(8 * 4).map((_, i) => (i % 4 === 3 ? 1 : 0)), 4));
        if (!seaSkirt) sg.setAttribute('aBt', new THREE.Float32BufferAttribute(new Float32Array(8 * 4), 4));
        sg.setIndex(ix);
        sg.computeBoundingSphere();
        const skirt = SG.Gfx.mesh(sg, seaSkirt ? SG.Gfx.water() : mat, { castShadow: false, receiveShadow: !seaSkirt });
        skirt.name = 'Skirt';
        if (seaSkirt) skirt.renderOrder = 1;
        this.group.add(skirt);
        this.stats.skirt = seaSkirt ? 'sea' : 'land';
      }
      this.stats.terrainTris = idx.length / 3;
      this._grid = { xs, ys, nx, ny, hh, split, W, H, sx: axisSegs(W, EXT_X), sy: axisSegs(H, EXT_Y) };
    }
    // 渲染出的地表高度（格坐标 u, v）：在网格三角形上插值（与画面完全一致）；网格外退回高度函数
    _gridH(u, v) {
      const g = this._grid;
      if (!g) return this.ter.heightAt(u, v);
      const fi = axisIndex(g.sx, u), fj = axisIndex(g.sy, v);
      if (!(fi >= 0 && fj >= 0 && fi <= g.nx - 1 && fj <= g.ny - 1)) return this.ter.heightAt(u, v);
      const i = Math.min(g.nx - 2, Math.floor(fi)), j = Math.min(g.ny - 2, Math.floor(fj)), tx = fi - i, ty = fj - j;
      const nx = g.nx, hh = g.hh, a = hh[j * nx + i], b = hh[j * nx + i + 1], c = hh[(j + 1) * nx + i], d = hh[(j + 1) * nx + i + 1];
      if (g.split[j * (nx - 1) + i]) return ty <= tx ? a + (b - a) * tx + (d - b) * ty : a + (c - a) * ty + (d - c) * tx;
      return tx + ty <= 1 ? a + (b - a) * tx + (c - a) * ty : d + (c - d) * (1 - tx) + (b - d) * (1 - ty);
    }

    // 水面：取样栅格（每 0.5 格）上，凡有角点低于水面的方格铺一块水面；顶点色 r = 浅水（岸边浪花）
    _buildWater() {
      const Tm = this.ter, G = Tm.G, nu = G.nu, nv = G.nv;
      const hw = new Float32Array(nu * nv);
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) hw[j * nu + i] = this._gridH(G.u0 + i * G.step, G.v0 + j * G.step);
      const pos = [], col = [], idx = [], vid = new Int32Array(nu * nv).fill(-1);
      const vert = o => {
        if (vid[o] >= 0) return vid[o];
        const i = o % nu, j = (o / nu) | 0, u = G.u0 + i * G.step, v = G.v0 + j * G.step;
        pos.push(ORIGIN.x + (u + 0.5) * T, WATER_Y, -(ORIGIN.z + (v + 0.5) * T));
        const depth = WATER_Y - hw[o];
        col.push(1 - M.clamp01(depth / 0.9), 0, 0);
        return (vid[o] = pos.length / 3 - 1);
      };
      for (let j = 0; j < nv - 1; j++) for (let i = 0; i < nu - 1; i++) {
        const a = j * nu + i, b = a + 1, c = a + nu, d = c + 1;
        if (Math.min(hw[a], hw[b], hw[c], hw[d]) >= WATER_Y + 0.02) continue;
        const A = vert(a), B = vert(b), Cq = vert(c), D = vert(d);
        idx.push(A, B, D, A, D, Cq);
      }
      if (!idx.length) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.setIndex(idx);
      geo.computeBoundingSphere();
      const water = SG.Gfx.mesh(geo, SG.Gfx.water(), { castShadow: false, receiveShadow: false });
      water.name = 'Water';
      water.renderOrder = 1;
      this.group.add(water);
      this.stats.waterTris = idx.length / 3;
    }

    // 树、石、草丛（实例化；种类按群落）
    _buildProps() {
      const Tm = this.ter, G = Tm.G, m = this.model, Tn = TR(), W = m.W, H = m.H, nu = G.nu, nv = G.nv;
      const rnd = SG.SeededRandom((Tm.seed ^ 0x5bd1e995) | 0);
      const R = () => rnd.nextDouble();
      const lists = {};                // kind → [{ x, y, z, s, yaw, c: [r,g,b], near }]
      // hi：棋盘外、镜头一侧离棋盘边 3 格以内的树也用近景模板（镜头下方近在眼前，不再露出一级细分的多边形树冠）
      const lp = this._lp;
      const put = (kind, u, v, s, cm, near, sink, hi) => {
        const wx = ORIGIN.x + (u + 0.5) * T, wz = -(ORIGIN.z + (v + 0.5) * T);
        const y = this._gridH(u, v) - (sink || 0.04) * s;
        // 第四版：杨、云杉有自己的 LP 配方（不借阔叶 / 松的模板非等比缩放）
        const al = lp ? null : TREE_ALIAS[kind];
        if (al) kind = near || hi ? al[0] : al[1];
        (lists[kind] || (lists[kind] = [])).push({ x: wx, y, z: wz, s, yaw: R() * Math.PI * 2, c: cm, near, hi: !!hi, u, v, ax: al ? al[2] : 1, ay: al ? al[3] : 1, bi: lp ? biomeAt(u, v) : 0 });
      };
      const cult = (this.look && this.look.culture) || 'han';
      const tgt = (m.setup || {}).target, lat = tgt && typeof tgt.lat === 'number' ? tgt.lat : null;
      const tb = bi => treeBiome(bi, cult, lat);
      const biomeAt = (u, v) => G.biome[M.clamp(Math.round(Tm.gj(v)), 0, nv - 1) * nu + M.clamp(Math.round(Tm.gi(u)), 0, nu - 1)] | 0;
      const leaf = (bi) => { const L = LEAF_MUL[bi] || LEAF_MUL[0], k = 0.86 + R() * 0.28; return [L[0] * k, L[1] * k, L[2] * k]; };
      const occupied = (x, y) => m.units.some(u => u.alive && u.x === x && u.y === y);
      // 棋盘内：森林格的树围成一圈（格子中心留给部队），山岳的石块与松，山丘偶有孤树
      for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
        const t = m.map[x][y];
        if (Tm.inFort(x, y)) continue;
        const bi = biomeAt(x, y);
        if (t === Tn.Forest) {
          const n = 5, a0 = R() * Math.PI;
          for (let k = 0; k < n; k++) {
            const a = a0 + k * Math.PI * 2 / n + (R() - 0.5) * 0.5, r = 0.66 + R() * 0.26;
            put(pickW(treeKinds(tb(bi), true, cult), R()), x + Math.cos(a) * r, y + Math.sin(a) * r, 0.85 + R() * 0.4, leaf(bi), true);
          }
          if (!occupied(x, y) && R() < 0.2) put(pickW(treeKinds(tb(bi), true, cult), R()), x + (R() - 0.5) * 0.3, y + (R() - 0.5) * 0.3, 0.8 + R() * 0.3, leaf(bi), true);
        } else if (t === Tn.Mountain) {
          const n = R() < 0.6 ? 1 : 0;
          for (let k = 0; k < n; k++) { const g = 0.88 + R() * 0.24; put('rock', x + (R() - 0.5) * 0.9, y + (R() - 0.5) * 0.9, 0.2 + R() * 0.22, [g, g * 0.98, g * 0.95], true, 0.25); }
          const mk = MOUNTAIN_TREE[tb(bi)];
          if (mk && R() < 0.6) put(mk, x + (R() - 0.5) * 1.1, y + (R() - 0.5) * 1.1, 0.6 + R() * 0.3, leaf(bi), true);
        } else if (t === Tn.Hill) {
          if (R() < 0.3) put('rock', x + (R() - 0.5) * 1.2, y + (R() - 0.5) * 1.2, 0.12 + R() * 0.12, [1, 0.98, 0.95], true, 0.25);
          // 孤树只种在格子靠北（远离镜头）的一半，部队起始格及其南邻不种（免得挡住主将）
          if (R() < 0.3 && tb(bi) !== 2 && !occupied(x, y) && !occupied(x, y + 1)) { const a = (0.2 + R() * 0.6) * Math.PI; put(pickW(treeKinds(tb(bi), true, cult), R()), x + Math.cos(a) * 0.72, y + Math.sin(a) * 0.72, 0.75 + R() * 0.3, leaf(bi), true); }
        }
        // 草丛（平原、山丘、森林；沙漠稀少）。第三版修订：平原格更密（7 簇、略小）
        if (t === Tn.Plain || t === Tn.Hill || t === Tn.Forest) {
          if (Tm.bridges.has(x + ',' + y)) continue;
          const arid = BIOME_ARID[bi] || 0, n = Math.round((t === Tn.Plain ? 7 : 3) * (1 - arid * 0.7));
          for (let k = 0; k < n; k++) {
            let du = (R() - 0.5) * 1.8, dv = (R() - 0.5) * 1.8;
            if (Math.abs(du) < 0.42 && Math.abs(dv) < 0.42) du = du < 0 ? -0.5 - R() * 0.3 : 0.5 + R() * 0.3;
            const g = arid > 0.5 ? [1.18, 1.05, 0.72] : arid > 0.2 ? [1.08, 1.02, 0.78] : [0.9 + R() * 0.15, 1, 0.85];
            const sc = t === Tn.Plain ? 0.6 + R() * 0.45 : 0.9 + R() * 0.6;
            if (this._gridH(x + du, y + dv) < WATER_Y + 0.12) continue;   // 不长在河里、塘里
            put('tuft', x + du, y + dv, sc, g, true, 0);
          }
        }
        // 第三版修订：平原格的点缀（离格子中心 0.5 格以外，不挡部队）——温带 / 地中海 / 热带：灌木、栅栏、野花、草垛；
        // 草原：石堆、矮灌、碎石；沙漠：矮灌、碎石、水边的椰枣。约 5% 的空格另有一处村舍（按城池文化）、水井或大车
        if (t === Tn.Plain && !Tm.bridges.has(x + ',' + y)) {
          const arid = BIOME_ARID[bi] || 0, o = M.clamp(Math.round(Tm.gj(y)), 0, nv - 1) * nu + M.clamp(Math.round(Tm.gi(x)), 0, nu - 1);
          const onRoad = Tm.Tr && G.road[o] < 0.14;
          const spot = (r0, r1) => { const a = R() * Math.PI * 2, r = r0 + R() * (r1 - r0); return [x + Math.cos(a) * r, y + Math.sin(a) * r]; };
          const dryAt = (u, v) => this._gridH(u, v) > WATER_Y + 0.16;
          const nItems = onRoad ? 1 : 1 + (R() < 0.55 ? 1 : 0) + (R() < 0.25 ? 1 : 0);
          for (let k = 0; k < nItems; k++) {
            const [u, v] = spot(0.52, 0.86);
            if (!dryAt(u, v)) continue;
            const r = R(), db = tb(bi);              // 点缀与树种同按「群落 + 文化」（泰西封的河谷按沙漠绿洲）
            if (db === 1 || db === 4) {              // 草原 / 稀树草原
              if (r < 0.06) put('cairn', u, v, 1, [1, 1, 1], true, 0.02);
              else if (r < 0.5) put('scrub', u, v, 0.8 + R() * 0.5, [1.05, 1.0, 0.8], true, 0.02);
              else if (r < 0.75) { const g = 0.92 + R() * 0.16; put('rock', u, v, 0.07 + R() * 0.07, [g, g, g * 0.97], true, 0.25); }
              else put('tuft', u, v, 1.1 + R() * 0.4, [1.1, 1.03, 0.76], true, 0);
            } else if (db === 2) {                   // 沙漠
              const wetNear = (G.river[o] < 2.2) || (G.water[o] | 0) > 0;
              if (wetNear && r < 0.18) put(cult === 'tarim' ? 'poplar' : 'palm', u, v, (cult === 'tarim' ? 0.75 : 0.55) + R() * 0.25, leaf(bi), true);   // 西域水边是胡杨
              else if (r < 0.6) put('scrub', u, v, 0.7 + R() * 0.5, [1.15, 1.05, 0.78], true, 0.02);
              else { const g = 0.95 + R() * 0.12; put('rock', u, v, 0.06 + R() * 0.07, [g * 1.05, g, g * 0.9], true, 0.25); }
            } else {                                 // 温带、地中海、热带、北方
              if (r < 0.34) put('bush', u, v, 0.75 + R() * 0.5, leaf(bi), true, 0.02);
              else if (r < 0.52 && !onRoad) put('fence', u, v, 0.9 + R() * 0.3, [1, 1, 1], true, 0);
              else if (r < 0.78) { const F = FLOWER_COLS[(R() * FLOWER_COLS.length) | 0]; put('flowers', u, v, 0.9 + R() * 0.5, F, true, 0); }
              else if (r < 0.88 && (G.farm[o] > 0.15 || bi === 0)) put('hay', u, v, 0.65 + R() * 0.3, [1, 1, 1], true, 0.02);
              else { const g = 0.9 + R() * 0.15; put('rock', u, v, 0.06 + R() * 0.07, [g, g, g * 0.97], true, 0.25); }
            }
          }
          // 偶见的较大点缀：放在格角（离中心约 0.65 格），起始时附近一格内无部队
          if (!onRoad && R() < 0.06 && !m.units.some(q => q.alive && Math.abs(q.x - x) <= 1 && Math.abs(q.y - y) <= 1)) {
            const a = (Math.floor(R() * 4) + 0.5) * Math.PI / 2, u = x + Math.cos(a) * 0.66, v = y + Math.sin(a) * 0.66;
            if (dryAt(u, v)) {
              const rr = R(), hutK = 'hut_' + (HUT_OF[this.look.culture] || HUT_OF[SG.cultureBase ? SG.cultureBase(this.look.culture) : 'han'] || 'han');
              if (rr < 0.55) put(hutK, u, v, 0.9 + R() * 0.2, [1, 1, 1], true, 0.02);
              else if (rr < 0.78) put('well', u, v, 1, [1, 1, 1], true, 0.02);
              else put('cart', u, v, 1, [1, 1, 1], true, 0.01);
            }
          }
        }
      }
      // 棋盘外：按世界地图的林地分布种树；陡坡与高处散布石块
      const hw = (u, v) => this._gridH(u, v);
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const u = G.u0 + i * G.step + (R() - 0.5) * 0.45, v = G.v0 + j * G.step + (R() - 0.5) * 0.45;
        if (u > -1.0 && u < W && v > -1.0 && v < H) continue;
        const o = j * nu + i, h = hw(u, v);
        if (h < WATER_Y + 0.18) continue;
        const bi = G.biome[o] | 0, f = G.forest[o];
        const sl = G.slope[o] || 0;
        const dOut = Math.max(-0.5 - u, u - (W - 0.5), -0.5 - v, v - (H - 0.5));
        const p = (f > 0.25 ? f * 0.7 : (BIOME_ARID[bi] > 0.5 ? 0.004 : 0.03)) * (dOut > 8 ? 0.45 : 1);
        // 近景模板只给镜头一侧（南边，v < 0）3 格内的树：北、东、西三边离镜头远，用远景模板（森林大城少 3 至 6 万三角形）
        const hiT = dOut < 3 && v < 0;
        if (R() < p && sl < 0.5) put(pickW(treeKinds(tb(bi), hiT, cult), R()), u, v, 0.9 + R() * 0.55, leaf(bi), false, undefined, hiT);
        else if ((sl > 0.32 || h > BASE_Y + 1.6) && R() < 0.035) { const g = 0.9 + R() * 0.2; put('rock', u, v, 0.25 + R() * 0.35, [g, g * 0.98, g * 0.95], false, 0.3); }
        else if (Math.max(Math.abs(u - (W - 1) / 2) - W / 2, Math.abs(v - (H - 1) / 2) - H / 2) < 3 && R() < 0.5 * (1 - BIOME_ARID[bi] * 0.7)) put('tuft', u, v, 1 + R() * 0.5, BIOME_ARID[bi] > 0.3 ? [1.12, 1.04, 0.74] : [0.92, 1, 0.86], false, 0);
      }
      if (lp) {
        this._buildPropsLP(lists, R);
        const Tr0 = Tm.Tr;
        if (Tr0 && Tr0.notes && Tr0.notes.indexOf('landing') >= 0) this._buildBoats();
        return;
      }
      // 实例化网格（棋盘内的树用带抖动淡出的材质：挡在部队与镜头之间时淡去，见 _updatePropFade）
      const mat = SG.Gfx.lowPoly();
      const fadeMat = this._propFadeMat = propFadeMaterial();
      this._fade = { items: [], byTile: new Map() };
      const q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), mm = new THREE.Matrix4(), cc = new THREE.Color();
      let tris = 0;
      this._props = [];
      for (const kind of Object.keys(lists)) {
        for (const near of [true, false]) {
          const L = lists[kind].filter(e => e.near === near);
          if (!L.length) continue;
          const tpl = propTemplate(kind);
          const fade = near && !SMALL_PROP[kind];
          let geo = tpl;
          if (fade) {
            geo = new THREE.BufferGeometry();
            for (const k of Object.keys(tpl.attributes)) geo.setAttribute(k, tpl.attributes[k]);
            if (tpl.index) geo.setIndex(tpl.index);
            const fa = new THREE.InstancedBufferAttribute(new Float32Array(L.length), 1);
            if (fa.setUsage) fa.setUsage(THREE.DynamicDrawUsage);
            geo.setAttribute('aFade', fa);
            for (let k = 0; k < L.length; k++) {
              const e = L[k], it = { attr: fa, k, x: e.x, z: e.z, s: e.s * e.ay, t: 0, cur: 0 };
              this._fade.items.push(it);
              const key = Math.round(e.u) + ',' + Math.round(e.v);
              (this._fade.byTile.get(key) || this._fade.byTile.set(key, []).get(key)).push(it);
            }
          }
          const im = new THREE.InstancedMesh(geo, fade ? fadeMat : mat, L.length);
          im.name = 'Props_' + kind + (near ? '' : '_far');
          if (fade) im.renderOrder = 5;
          for (let k = 0; k < L.length; k++) {
            const e = L[k];
            q.setFromAxisAngle(Y, e.yaw);
            mm.compose(pv.set(e.x, e.y, e.z), q, sv.set(e.s * e.ax, e.s * e.ay * (kind === 'rock' ? 0.8 + (k % 3) * 0.15 : 1), e.s * e.ax));
            im.setMatrixAt(k, mm);
            im.setColorAt(k, cc.setRGB(e.c[0], e.c[1], e.c[2]));
          }
          im.instanceMatrix.needsUpdate = true;
          if (im.instanceColor) im.instanceColor.needsUpdate = true;
          im.castShadow = kind !== 'tuft' && kind !== 'flowers' && near;
          im.receiveShadow = kind !== 'tuft' && kind !== 'flowers';
          im.computeBoundingSphere && im.computeBoundingSphere();
          this.group.add(im);
          this._props.push(im);
          tris += (geo.attributes.position.count / 3) * L.length;
          if (kind === 'rock') this.stats.rocks += L.length; else if (kind === 'tuft') this.stats.tufts += L.length; else if (SMALL_PROP[kind] || /^hut_|well|cart/.test(kind)) this.stats.dress = (this.stats.dress || 0) + L.length; else this.stats.trees += L.length;
        }
      }
      this.stats.propTris = tris;
      // 渡海登陆：布阵边外的海面上泊着攻方的船
      const Tr = Tm.Tr;
      if (Tr && Tr.notes && Tr.notes.indexOf('landing') >= 0) this._buildBoats();
    }
    // 修订：LP 版的栅栏 / 石垣只立在田边、路边（世界地图的农田或道路附近），顺着格边（格内、离格边约 0.08 格）摆放，
    // 不再以随机角度散落在草地上（像一地垃圾）；按位置哈希约留一半。只改摆放，_buildProps 的随机数序列不变
    _lpFenceAt(e, gIdx) {
      const m = this.model, Tm = this.ter, G = Tm.G, Tn = TR();
      if (phash(e.x, e.z, 41) > 0.5) return null;
      const tx = Math.round(e.u), ty = Math.round(e.v);
      if (tx < 0 || ty < 0 || tx >= m.W || ty >= m.H || m.map[tx][ty] !== Tn.Plain || Tm.inFort(tx, ty) || Tm.bridges.has(tx + ',' + ty)) return null;
      const o = gIdx(tx, ty), farm = G.farm[o] || 0, road = Tm.Tr ? G.road[o] : 99;
      if (!(farm > 0.2 || road < 0.4)) return null;
      const du = e.u - tx, dv = e.v - ty, alongV = Math.abs(du) >= Math.abs(dv);
      const u = alongV ? tx + (du < 0 ? -0.42 : 0.42) : tx + M.clamp(du, -0.2, 0.2);
      const v = alongV ? ty + M.clamp(dv, -0.2, 0.2) : ty + (dv < 0 ? -0.42 : 0.42);
      if (this._gridH(u, v) < WATER_Y + 0.16) return null;
      return Object.assign({}, e, { u, v, x: ORIGIN.x + (u + 0.5) * T, z: -(ORIGIN.z + (v + 0.5) * T), y: this._gridH(u, v), yaw: alongV ? Math.PI / 2 : 0 });
    }
    // 第四版：景物用 SG.LPProps 的配方（每个配方 / 种子 / 远近一个实例化网格 + 实例化墨线），草丛等合成一个网格
    _buildPropsLP(lists, R) {
      const LP = SG.LP, Props = SG.LPProps, Tm = this.ter, G = Tm.G, m = this.model, Tn = TR(), W = m.W, H = m.H, nu = G.nu, nv = G.nv;
      const cult = (this.look && this.look.culture) || 'han', base = SG.cultureBase ? SG.cultureBase(cult) : cult;
      const gIdx = (u, v) => M.clamp(Math.round(Tm.gj(v)), 0, nv - 1) * nu + M.clamp(Math.round(Tm.gi(u)), 0, nu - 1);
      const tgt0 = (m.setup || {}).target, lat0 = tgt0 && typeof tgt0.lat === 'number' ? tgt0.lat : undefined;
      const ctx = {
        fence: LP_FENCE[cult] || LP_FENCE[base] || 'fence_wood',
        south: cult === 'seasia' || cult === 'nanman' || cult === 'yi' || base === 'seasia',
        wet: e => { const o = gIdx(e.u, e.v); return G.river[o] < 1.6 || (G.water[o] | 0) > 0; },
        // 本城文化（+ 纬度）的花木表：树位换成的树、路边的小物件（BattleView.FLORA = false 时照旧）
        flora: BattleView.FLORA !== false && Props.flora ? Props.flora(cult, lat0) : null,
      };
      // 修订：近景树按棋盘上的方块分组（BattleView.PROP_CHUNK_TILES 格见方；棋盘外镜头一侧的近景树自成几块）
      const CT = Math.max(2, BattleView.PROP_CHUNK_TILES || 5);
      const chunkXY = e => [Math.floor((e.u + 0.5) / CT), Math.floor((e.v + 0.5) / CT)];
      ctx.chunk = e => chunkXY(e).join(',');
      ctx.chunkSeed = e => { const c = chunkXY(e); return (((c[0] + c[1]) % 2) + 2) % 2; };
      ctx.cell = chunkXY;
      // 文化小景（路口、田头、村边的石灯、碑、鸟居、敖包、断柱……）：约 BattleView.FLORA_PROP_RATE 的平原空格，摆在格内靠角处
      // （离格心约 0.66 格：不占部队站的位置，纯装饰）；起始时近旁一格内有部队、道路格、桥、城内、水边都不放。
      // 取舍与选样只按格坐标的哈希，不动随机数序列
      if (ctx.flora && ctx.flora.props && ctx.flora.props.length) {
        const rate = BattleView.FLORA_PROP_RATE == null ? 0.07 : BattleView.FLORA_PROP_RATE, extra = [];
        const taken = [];
        for (const k of Object.keys(lists)) if (/^hut_|^well$|^cart$/.test(k)) for (const q of lists[k]) taken.push(q);
        for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
          if (m.map[x][y] !== Tn.Plain || Tm.inFort(x, y) || Tm.bridges.has(x + ',' + y)) continue;
          if (phash(x * 3.7 + 1.3, y * 5.3 + 2.1, 71) > rate) continue;
          if (Tm.Tr && G.road[gIdx(x, y)] < 0.14) continue;
          if (m.units.some(q => q.alive && Math.abs(q.x - x) <= 1 && Math.abs(q.y - y) <= 1)) continue;
          const a = (Math.floor(phash(x + 0.5, y + 0.5, 73) * 4) + 0.5) * Math.PI / 2, u = x + Math.cos(a) * 0.66, v = y + Math.sin(a) * 0.66;
          const gy = this._gridH(u, v);
          if (gy < WATER_Y + 0.16) continue;
          if (taken.some(q => Math.abs(q.u - u) < 0.6 && Math.abs(q.v - v) < 0.6)) continue;
          const wx = ORIGIN.x + (u + 0.5) * T, wz = -(ORIGIN.z + (v + 0.5) * T);
          const it = Props.floraPick(ctx.flora.props, phash(x + 0.5, y + 0.5, 79));
          extra.push({ x: wx, y: gy - 0.02, z: wz, s: 1, yaw: (phash(x + 0.5, y + 0.5, 83) - 0.5) * 0.7, c: [1, 1, 1], near: true, hi: false, u, v, ax: 1, ay: 1, bi: 0, it });
        }
        if (extra.length) lists.flora = extra;
      }
      const groups = new Map(), grass = [];
      for (const kind of Object.keys(lists)) for (let e of lists[kind]) {
        if (kind === 'tuft') { grass.push({ t: 'tuft', x: e.x, y: e.y, z: e.z, k: e.s, bi: e.bi, dim: e.near ? 1 : 0.94 }); continue; }
        if (kind === 'flowers') { grass.push({ t: 'flowers', x: e.x, y: e.y, z: e.z, k: e.s, c: e.c }); continue; }
        if (kind === 'fence') { e = this._lpFenceAt(e, gIdx); if (!e) continue; }
        const sp = lpPropSpec(kind, e, ctx);
        if (!sp) continue;
        // 修订：淡出与否不再分组（淡出按实例处理），同一配方少一组绘制
        const key = sp.name + '|' + sp.seed + '|' + sp.lod + '|' + (sp.opts ? JSON.stringify(sp.opts) : '') + '|' + (sp.ink ? 1 : 0) + (sp.cast ? 1 : 0) + '|' + (sp.inkW || 0);
        let g = groups.get(key);
        if (!g) groups.set(key, (g = { sp, items: [] }));
        g.items.push({ e, sp });
        // 树下的落叶（棋盘内）
        if (sp.tree && e.near) for (let k = 0; k < 4; k++) { const a = R() * Math.PI * 2, d = 0.12 + R() * 0.5; const lx = e.x + Math.cos(a) * d, lz = e.z + Math.sin(a) * d; grass.push({ t: 'leaf', x: lx, y: this.groundY(lx, lz), z: lz, k: 1 }); }
      }
      // 平原格上的小花点、道路上的卵石
      for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
        const t = m.map[x][y];
        if (Tm.inFort(x, y) || t !== Tn.Plain) continue;
        const o = gIdx(x, y), arid = BIOME_ARID[G.biome[o] | 0] || 0, road = Tm.Tr && G.road[o] < 0.14;
        const n = road ? 0 : Math.round(5 * (1 - arid * 0.8));
        for (let k = 0; k < n; k++) {
          const u = x + (R() - 0.5) * 1.9, v = y + (R() - 0.5) * 1.9;
          const wx = ORIGIN.x + (u + 0.5) * T, wz = -(ORIGIN.z + (v + 0.5) * T), gy = this._gridH(u, v);
          if (gy < WATER_Y + 0.14) continue;
          grass.push({ t: 'speck', x: wx, y: gy, z: wz, k: 1 });
        }
        if (road) for (let k = 0; k < 6; k++) {
          const u = x + (R() - 0.5) * 1.6, v = y + (R() - 0.5) * 1.6;
          const wx = ORIGIN.x + (u + 0.5) * T, wz = -(ORIGIN.z + (v + 0.5) * T), gy = this._gridH(u, v);
          if (gy < WATER_Y + 0.14) continue;
          grass.push({ t: 'pebble', x: wx, y: gy, z: wz, k: 1 });
        }
      }
      this._fade = { items: [], byTile: new Map() };
      this._props = [];
      this._lodSets = []; this._farGroups = []; this._treeFar = null; this._farCull = []; this._farCullCam = null;
      // 第三轮：树用挖洞材质（被挡的部队周围开洞，见 _updatePropFade）；派生不了时退回整棵溶解的副本
      this._cut = BattleView.TREE_CUTOUTS !== false && !!(cutMaterial(LP.material({})) && cutMaterial(LP.outlineMaterial({ width: INK_W })) && cutMaterial(LP.outlineMaterial({ width: INK_FAR_W })));
      const cutTree = x => { if (x && this._cut && !useCut(x)) this._cut = false; return x; };
      const q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), mm = new THREE.Matrix4();
      const chunkRec = new Map();
      const addMesh = x => {
        if (!x) return;
        LP.commitInstances(x, x.count || x.instanceMatrix.count);
        x.computeBoundingSphere();
        if (x.userData.outline) x.userData.outline.boundingSphere = x.boundingSphere;
        this.group.add(x);
        this._props.push(x);
      };
      let tris = 0;
      // 第三轮修订：近景树两个变体（种子）共用一套远景网格（远景只用种子 0 的模型：远看分不出变体），每种树少三次绘制
      const farKey = sp => sp.name + '|' + (sp.opts ? JSON.stringify(sp.opts) : '') + '|' + (sp.cast ? 1 : 0);
      const farCap = new Map(), farSets = new Map();
      for (const { sp, items } of groups.values()) if (sp.tree && sp.lod === 'near') farCap.set(farKey(sp), (farCap.get(farKey(sp)) || 0) + items.length);
      for (const { sp, items } of groups.values()) {
        let gg;
        try { gg = Props.geometry(sp.name, Object.assign({ seed: sp.seed, lod: sp.lod }, sp.opts || {})); } catch (e) { console.error(e); continue; }
        for (const geo of [gg.ink, gg.plain]) if (geo) geo.userData.sharedGeometry = true;
        // 棋盘上（及镜头一侧棋盘外近处）的树另备一套远景（同一组实例变换）
        let fg = null, fs = null;
        if (sp.tree && sp.lod === 'near') {
          const fk = farKey(sp);
          fs = farSets.get(fk);
          if (fs === undefined) {
            let g0 = null;
            try { g0 = Props.geometry(sp.name, Object.assign({ seed: 0, lod: 'far' }, sp.opts || {})); } catch (e) { g0 = null; }
            if (g0 && !(g0.tris < gg.tris * 0.75)) g0 = null;
            fs = null;
            if (g0) {
              for (const geo of [g0.ink, g0.plain]) if (geo) geo.userData.sharedGeometry = true;
              const cap = farCap.get(fk) || items.length;
              const fims = [g0.ink ? cutTree(LP.instances(g0.ink, cap, { tints: true, castShadow: sp.cast, receiveShadow: true, outline: true, outlineOpts: { width: INK_FAR_W }, name: 'LP_' + sp.name + '_lod' })) : null,
                g0.plain ? cutTree(LP.instances(g0.plain, cap, { tints: true, castShadow: false, receiveShadow: true, outline: false, name: 'LP_' + sp.name + '_lodplain' })) : null];
              fs = { fg: g0, fims, fgp: { ims: fims.filter(Boolean), recs: [], dirty: false }, kf: 0 };
              this._farGroups.push(fs.fgp);
            }
            farSets.set(fk, fs);
          }
          if (fs) fg = fs.fg;
        }
        const n = items.length, tint0 = sp.tint || [1, 1, 1];
        const ink = sp.ink ? { width: sp.inkW || (sp.lod === 'far' ? INK_FAR_W : INK_W) } : null;
        const tc = sp.tree ? cutTree : (x => x);
        const mkNear = cnt => [gg.ink ? tc(LP.instances(gg.ink, cnt, { tints: true, castShadow: sp.cast, receiveShadow: true, outline: !!ink, outlineOpts: ink || undefined, name: 'LP_' + sp.name + (sp.lod === 'far' ? '_far' : '') })) : null,
          gg.plain ? tc(LP.instances(gg.plain, cnt, { tints: true, castShadow: false, receiveShadow: true, outline: false, name: 'LP_' + sp.name + '_plain' })) : null];
        const place = (it, k, ims) => {
          const e = it.e, s = sp.sc;
          q.setFromAxisAngle(Y, e.yaw);
          if (Array.isArray(s)) sv.set(s[0], s[1], s[2]); else sv.set(s, s, s);
          mm.compose(pv.set(e.x, e.y + (sp.dy || 0), e.z), q, sv);
          for (const x of ims) if (x) LP.setInstanceMatrix(x, k, mm, tint0);
          return mm.elements.slice();
        };
        const fadeItem = (it, el, refs, chunk) => {
          if (!it.sp.fade) return null;
          const f = { lp: true, refs, chunk, el, tint: sp.tint || null, gg, fg, x: it.e.x, z: it.e.z, s: lpSize(sp.name, sp.seed, sp.opts).h * sv.y / 1.55, t: 0, cur: 0, proxy: null, look: null };
          this._fade.items.push(f);
          const key = Math.round(it.e.u) + ',' + Math.round(it.e.v);
          (this._fade.byTile.get(key) || this._fade.byTile.set(key, []).get(key)).push(f);
          return f;
        };
        if (!fg) {
          // 不分远近：一个实例化网格（+ 墨线）。第三轮修订：棋盘外远处的树不再按方位分四组（常用的镜头距离四边都在画面里，
          // 分组只多出绘制）
          const ims = mkNear(n);
          // 第三轮：棋盘外远处的树按棵做视锥剔除（常用的镜头距离下大多在画面外：只把画面里的几十棵排进实例网格，见 _updateFarCull）
          const cull = sp.tree && sp.lod === 'far' ? { ims: ims.filter(Boolean), els: [], sph: [] } : null;
          items.forEach((it, k) => {
            const el = place(it, k, ims);
            fadeItem(it, el, [{ ims: ims.filter(Boolean), k }], null);
            if (cull) { const h = sv.y * lpSize(sp.name, sp.seed, sp.opts).h; cull.els.push(el); cull.sph.push(el[12], el[13] + h * 0.5, el[14], h * 0.75 + 0.2); }
          });
          for (const x of ims) if (x) { x.count = n; addMesh(x); }
          if (cull) this._farCull.push(cull);
        } else {
          // 修订：远景模型一组网格画整片（拉远看全棋盘时与原来一样少的绘制）；近景模型按棋盘上的方块（ctx.chunk，约 5 格见方）
          // 各一组网格（各有包围球，镜头外、阴影相机外的块不画）。块离镜头近于 BattleView.TREE_LOD_DIST 时显示该块的近景网格，
          // 并把该块的树在远景网格里藏起来（_updateTreeLod）。远近按块各自切换：拉近时只有眼前几块是精细的树
          const fims = fs.fims;
          // 远景网格里的树按块连续存放；有块换成近景时重新紧排（count 变小，近景块的树不再占远景网格的顶点）
          const fgp = fs.fgp;
          const byChunk = new Map();
          items.forEach((it, i) => { const ck = ctx.chunk(it.e); (byChunk.get(ck) || byChunk.set(ck, []).get(ck)).push(i); });
          let kf = fs.kf;
          for (const [ck, idx] of byChunk) {
            let rec = chunkRec.get(ck);
            if (!rec) chunkRec.set(ck, (rec = { center: new THREE.Vector3(), cn: 0, r: 0, pts: [], isFar: true, near: [], farGroups: new Set(), cast: true }));
            rec.farGroups.add(fgp);
            const nims = mkNear(idx.length);
            idx.forEach((i, kn) => {
              const it = items[i];
              const fr = { el: place(it, kf, fims), chunk: rec, f: null, idx: kf++ };
              const el = place(it, kn, nims);
              rec.center.x += it.e.x; rec.center.y += it.e.y; rec.center.z += it.e.z; rec.cn++;
              rec.pts.push(it.e.x, it.e.z, sv.y * lpSize(sp.name, sp.seed, sp.opts).h);
              fr.f = fadeItem(it, el, [{ ims: nims.filter(Boolean), k: kn }, { far: fr, ims: fgp.ims }], rec);
              fgp.recs.push(fr);
            });
            for (const x of nims) if (x) { x.count = idx.length; x.visible = false; x.userData.castShadow0 = x.castShadow; addMesh(x); rec.near.push(x); }
          }
          fs.kf = kf;
        }
        tris += gg.tris * n;
        if (sp.tree) this.stats.trees += n; else if (/^rock|boulder/.test(sp.name)) this.stats.rocks += n; else this.stats.dress = (this.stats.dress || 0) + n;
      }
      // 共用的远景网格：所有变体的树都放好以后再提交
      for (const fs of farSets.values()) if (fs) for (const x of fs.fims) if (x) { x.count = fs.kf; addMesh(x); }
      for (const rec of chunkRec.values()) {
        rec.center.multiplyScalar(1 / Math.max(1, rec.cn));
        for (let i = 0; i < rec.pts.length; i += 3) rec.r = Math.max(rec.r, Math.hypot(rec.pts[i] - rec.center.x, rec.pts[i + 1] - rec.center.z) + rec.pts[i + 2]);
        rec.pts = null;
        this._lodSets.push(rec);
      }
      this.stats.tufts = grass.filter(g => g.t === 'tuft').length;
      // 修订：草丛按棋盘的四个象限分成四个网格（各有包围球，拉近时镜头外的不画）
      const gcx = ORIGIN.x + W / 2 * T, gcz = -(ORIGIN.z + H / 2 * T), gq = [[], [], [], []];
      for (const g of grass) gq[(g.x < gcx ? 0 : 1) + (g.z < gcz ? 0 : 2)].push(g);
      this.stats.grassTris = 0;
      gq.forEach((list, qi) => {
        const gm = list.length ? grassMeshLP(list, ((Tm.seed ^ 0x2545f491) + qi * 7919) | 0) : null;
        if (gm) { gm.name = 'Grass'; this.group.add(gm); tris += gm.geometry.userData.tris || 0; this.stats.grassTris += gm.geometry.userData.tris || 0; }
      });
      this.stats.propTris = tris;
      this.stats.propSets = groups.size;
    }
    // 挡住部队的树：把它的实例藏起来，换成一棵单独的、按 look.fade 抖动溶解的副本（几何体与材质共用，不重编译）。
    // 第三轮修订：只在挖洞材质不可用时（this._cut 为假）才走这条路；平常是在部队周围挖洞（_updatePropFade / cutBefore）
    _lpFade(it) {
      const on = it.cur > 0.01;
      if (on && !it.proxy) {
        // 淡出的副本：用它所在块当前的远近模型，不描墨线（抖动溶解的墨线只是一片噪点，还多一次绘制）
        const LP = SG.LP, g = new THREE.Group(), src = (!it.chunk || it.chunk.isFar) && it.fg ? it.fg : it.gg;
        if (src.ink) g.add(LP.mesh(src.ink, { outline: false, castShadow: false }));
        if (src.plain) g.add(LP.mesh(src.plain, { outline: false, castShadow: false }));
        g.matrixAutoUpdate = false;
        g.matrix.fromArray(it.el);
        g.name = 'FadedTree';
        it.look = LP.setLook(g, { fade: 1, tint: it.tint || undefined });
        this.group.add(g);
        it.proxy = g;
        for (const r of it.refs) {
          const k = r.far ? r.far.idx : r.k;
          if (k >= 0) for (const x of r.ims) { x.setMatrixAt(k, HIDE_M); x.instanceMatrix.needsUpdate = true; }
        }
      }
      // 修订：溶到 35%（Lanternvale 的 OccluderFadeAlpha），树冠的体量还在，抖动的点子不那么碎
      if (it.proxy) it.look.fade = 1 - 0.65 * M.clamp01(it.cur);
      if (!on && it.proxy) {
        this.group.remove(it.proxy);
        it.proxy = null; it.look = null;
        _fm.fromArray(it.el);
        for (const r of it.refs) {
          const k = r.far ? r.far.idx : r.k;     // 近景块里的树不在远景网格里（idx = -1）
          if (k >= 0) for (const x of r.ims) { x.setMatrixAt(k, _fm); x.instanceMatrix.needsUpdate = true; }
        }
      }
    }
    // 第三轮：棋盘外远处的树逐棵视锥剔除——镜头动了才重排（画面里的排在前面，count = 画面里的棵数；网格的包围球仍是整片）
    _updateFarCull() {
      const L = this._farCull, cam = SG.Gfx && SG.Gfx.camera;
      if (!L || !L.length || !cam) return;
      cam.updateMatrixWorld();
      _lodM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      if (this._farCullCam && this._farCullCam.equals(_lodM)) return;
      (this._farCullCam || (this._farCullCam = new THREE.Matrix4())).copy(_lodM);
      _lodF.setFromProjectionMatrix(_lodM);
      for (const c of L) {
        let k = 0;
        for (let i = 0, n = c.els.length; i < n; i++) {
          _lodS.center.set(c.sph[i * 4], c.sph[i * 4 + 1], c.sph[i * 4 + 2]); _lodS.radius = c.sph[i * 4 + 3];
          if (!_lodF.intersectsSphere(_lodS)) continue;
          _fm.fromArray(c.els[i]);
          for (const x of c.ims) x.setMatrixAt(k, _fm);
          k++;
        }
        for (const x of c.ims) { x.count = k; if (x.userData.outline) x.userData.outline.count = k; x.instanceMatrix.needsUpdate = true; }
      }
    }
    // 棋盘上的树（修订：按块）：块中心到镜头的距离小于 BattleView.TREE_LOD_DIST 时该块用近景网格，远景网格只放其余块的树
    // （有块切换时重新紧排），否则用远景（带回差，不来回跳）。近景块不在镜头视野（含约 3 单位的影子余量）里时不投影
    _updateTreeLod() {
      const sets = this._lodSets, cam = SG.Gfx && SG.Gfx.camera;
      if (!sets || !sets.length || !cam) return;
      const force = BattleView.TREE_LOD, lim = BattleView.TREE_LOD_DIST, cp = cam.position;
      let nFar = 0, changed = false;
      for (const c of sets) {
        let far;
        if (force === 'near' || force === 'far') far = force === 'far';
        else { const d = cp.distanceTo(c.center); far = c.isFar ? d > lim - 2 : d > lim + 2; }
        if (far) nFar++;
        if (far === c.isFar) continue;
        c.isFar = far; changed = true;
        for (const x of c.near) x.visible = !far;
        for (const g of c.farGroups) g.dirty = true;
      }
      if (changed) {
        for (const g of this._farGroups) {
          if (!g.dirty) continue;
          g.dirty = false;
          let k = 0;
          for (const r of g.recs) {
            if (!r.chunk.isFar) { r.idx = -1; continue; }
            r.idx = k;
            const hide = r.f && r.f.proxy;
            if (!hide) _fm.fromArray(r.el);
            for (const x of g.ims) x.setMatrixAt(k, hide ? HIDE_M : _fm);
            k++;
          }
          for (const x of g.ims) { x.count = k; if (x.userData.outline) x.userData.outline.count = k; x.instanceMatrix.needsUpdate = true; }
        }
        // 正在淡出的树换成它所在块的新模型
        for (const it of this._fade.items) if (it.proxy && it.chunk) { this.group.remove(it.proxy); it.proxy = null; it.look = null; this._lpFade(it); }
      }
      this._treeFar = nFar === sets.length;
      // 近景块：视野外（含影子余量）的不投影
      cam.updateMatrixWorld();
      _lodF.setFromProjectionMatrix(_lodM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      for (const c of sets) {
        if (c.isFar) continue;
        _lodS.center.copy(c.center); _lodS.radius = c.r + 3;
        const cast = _lodF.intersectsSphere(_lodS);
        if (cast === c.cast) continue;
        c.cast = cast;
        for (const x of c.near) if (x.userData.castShadow0 !== false) x.castShadow = cast && x.userData.castShadow0;
      }
    }
    // 第四版：城池、桥、帅旗（LP）
    _buildFortLP(look, defCol) {
      const LP = SG.LP, Tm = this.ter;
      let fort;
      try { fort = buildFortLP(this, Tm, look, cssHex(defCol)); } catch (e) { console.error(e); fort = null; }
      if (fort && fort.geo) {
        const fm = LP.mesh(fort.geo, { castShadow: true });
        fm.name = 'Fort';
        this.group.add(fm);
      }
      if (fort && fort.plain) {
        const pm = LP.mesh(fort.plain, { outline: false, castShadow: false });
        pm.name = 'FortPaving';
        this.group.add(pm);
      }
      this.stats.fortTris = fort ? fort.tris : 0;
      // 夜里城门与本阵的灯（主场景氛围的灯池；构建时加好，之后不重编译着色器；释放时移除）
      this._lamps = [];
      if (fort && fort.lamps && SG.Gfx && SG.Gfx.addLamp && SG.Gfx.mood) {
        for (const p of fort.lamps) { const L = SG.Gfx.addLamp(p, { color: '#ffd08a', intensity: 0.75, range: 3.2, nightOnly: true, haloSize: 0.8, flicker: 0.06 }); if (L) this._lamps.push(L); }
      }
      // 帅旗（守方势力色）
      if (fort && fort.flag) {
        try {
          const fl = SG.LPProps.make('banner', { color: cssHex(defCol), seed: 0 });
          const k = 2.4 / Math.max(0.1, lpSize('banner', 0).h);
          fl.position.set(fort.flag.x, fort.flag.y, fort.flag.z);
          fl.scale.setScalar(k);
          fl.traverse(o => { if (o.geometry) o.geometry.userData.sharedGeometry = true; });
          fl.name = 'FortBanner';
          this.group.add(fl);
        } catch (e) { console.error(e); }
      }
      // 桥（木桥 / 石桥按文化）
      if (Tm.bridges.size) {
        const fam = fortStyleLP(look.style).fam, stone = fam === 'roman' || fam === 'mud';
        const Mb = new LP.MeshBuilder(91);
        Mb.jitter = 0.06;
        for (const b of Tm.bridges.values()) bridgeInto(Mb, b, stone);
        if (!Mb.isEmpty) { const bm = LP.mesh(Mb.toGeometry(), { castShadow: true }); bm.name = 'Bridges'; this.group.add(bm); }
      }
    }
    // 挡在部队与镜头之间的树淡去（地面投影上：部队往镜头方向、树高 / tan(俯角) 以内，横向约 0.8 格以内）
    _updatePropFade(dt) {
      const F = this._fade, cam = SG.Gfx && SG.Gfx.camera;
      if (!F || !F.items.length || !cam) return;
      for (const it of F.items) it.t = 0;
      // 修订：走廊只作粗筛（树在部队与镜头之间、横向约 0.4 格以内），再在屏幕上确认树冠真的盖住部队（投影框相交的比例），
      // 免得部队旁边、河边的树也一起溶掉
      const me = cam.matrixWorld.elements, rx = me[0], rz = me[2];
      const ndc = (x, y, z, o) => { _fv.set(x, y, z).project(cam); o[0] = _fv.x; o[1] = _fv.y; o[2] = _fv.z; return o; };
      const ua = [0, 0, 0], ub = [0, 0, 0], uc = [0, 0, 0], ta = [0, 0, 0], tb = [0, 0, 0], tc = [0, 0, 0];
      for (const v of this.visuals.values()) {
        if (!v.group.visible || (v.u && v.u.alive === false)) continue;
        const p = v.group.position;
        let cx = cam.position.x - p.x, cz = cam.position.z - p.z;
        const l = Math.hypot(cx, cz) || 1; cx /= l; cz /= l;
        // 镜头俯角越大，挡得住部队的树离部队越近：树高 / tan(俯角)
        const tanEl = Math.max(0.3, (cam.position.y - p.y) / l);
        const ti = Math.round((p.x - ORIGIN.x) / T - 0.5), tj = Math.round((-p.z - ORIGIN.z) / T - 0.5);
        let uRect = null;
        v._cutT = 0;
        for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) {
          const L = F.byTile.get((ti + di) + ',' + (tj + dj));
          if (!L) continue;
          for (const it of L) {
            const ox = it.x - p.x, oz = it.z - p.z, along = ox * cx + oz * cz, perp = Math.abs(ox * cz - oz * cx);
            // 修订（第三轮）：紧挨部队身旁的树（along 略小于 0）也可能盖住部队——屏幕上的重叠与深度测试会把不挡的树筛掉
            if (along < -0.1 * T || along > (2.3 * it.s + 0.5) / tanEl + 0.3 * T) continue;
            const w = 0.4 * T * Math.max(0.8, it.s) + 0.2;
            if (perp >= w) continue;
            if (!uRect) {
              // 部队的屏幕框（宽约 1.4、高约 1.9 单位：骑马的主将与旗）；深度取半身高处
              ndc(p.x - rx * 0.7, p.y, p.z - rz * 0.7, ua); ndc(p.x + rx * 0.7, p.y, p.z + rz * 0.7, ub); ndc(p.x, p.y + 1.9, p.z, uc);
              uRect = { x0: Math.min(ua[0], ub[0]), x1: Math.max(ua[0], ub[0]), y0: Math.min(ua[1], ub[1]), y1: uc[1], d: ndc(p.x, p.y + 0.8, p.z, tc)[2] };
              uRect.area = Math.max(1e-6, (uRect.x1 - uRect.x0) * (uRect.y1 - uRect.y0));
            }
            // 树的屏幕框（树冠：离地 35% 到树顶，宽约树高的 0.8）
            const gy = it.el ? it.el[13] : this.groundY(it.x, it.z), h = it.s * 1.55, hw = 0.4 * h;
            // 深度：树冠朝镜头一侧的点（比树干更靠近镜头）与部队半身处比较
            if (ndc(it.x + cx * 0.4 * h, gy + 0.6 * h, it.z + cz * 0.4 * h, tc)[2] >= uRect.d) continue;
            ndc(it.x - rx * hw, gy + h * 0.35, it.z - rz * hw, ta); ndc(it.x + rx * hw, gy + h * 0.35, it.z + rz * hw, tb); ndc(it.x, gy + h, it.z, tc);
            const ox0 = Math.max(Math.min(ta[0], tb[0]), uRect.x0), ox1 = Math.min(Math.max(ta[0], tb[0]), uRect.x1);
            const oy0 = Math.max(Math.min(ta[1], tb[1]), uRect.y0), oy1 = Math.min(tc[1], uRect.y1);
            if (ox1 <= ox0 || oy1 <= oy0) continue;
            const ov = (ox1 - ox0) * (oy1 - oy0) / uRect.area;
            if (ov > 0.04) {
              const a = M.clamp01((ov - 0.04) / 0.12);
              it.t = Math.max(it.t, a);
              v._cutT = Math.max(v._cutT, a);      // 第三轮：这个部队周围要挖洞
            }
          }
        }
      }
      const k = Math.min(1, (dt || 0.016) * 7);
      // 第三轮：挖洞——被挡住的部队（洞随 _cutCur 张开 / 合上），最多 CUT_N 个，按挡得多的排；树本身不再淡出
      if (this._cut) {
        const L = [];
        for (const v of this.visuals.values()) {
          const tgt = v.group.visible && !(v.u && v.u.alive === false) ? v._cutT || 0 : 0;
          v._cutCur = (v._cutCur || 0) + (tgt - (v._cutCur || 0)) * k;
          if (Math.abs(tgt - v._cutCur) < 0.01) v._cutCur = tgt;
          if (v._cutCur > 0.01) L.push(v);
        }
        L.sort((a, b) => b._cutCur - a._cutCur);
        const list = CUT_STATE.list = [];
        for (let i = 0; i < Math.min(CUT_N, L.length); i++) {
          const v = L[i], e = M.clamp01(v._cutCur), p = v.group.position;
          list.push({ x: p.x, y: p.y + CUT_Y, z: p.z, w: CUT_R * e * e * (3 - 2 * e) });
        }
        CUT_STATE.gen++;
      }
      let dirty = null;
      for (const it of F.items) {
        if (Math.abs(it.t - it.cur) < 0.004) continue;
        it.cur += (it.t - it.cur) * k;
        if (Math.abs(it.t - it.cur) < 0.01) it.cur = it.t;
        if (it.lp) { if (!this._cut) this._lpFade(it); continue; }
        it.attr.array[it.k] = it.cur;
        (dirty || (dirty = new Set())).add(it.attr);
      }
      if (dirty) for (const a of dirty) a.needsUpdate = true;
    }
    _buildBoats() {
      const m = this.model, mb = new SG.MeshBuilder(), col = this._factionColor((m.setup || {}).attacker);
      const rnd = SG.SeededRandom((this.ter.seed ^ 0x51ed270b) | 0);
      let n = 0;
      const placed = [];
      for (let k = 0; k < 18 && n < 4; k++) {
        const u = -1.5 - rnd.nextDouble() * 2.8, v = (m.H >> 1) + (rnd.nextDouble() - 0.5) * (m.H - 3);
        if (this.ter.heightAt(u, v) > WATER_Y - 0.25 || placed.some(q => Math.hypot(q.u - u, q.v - v) < 1.6)) continue;
        placed.push({ u, v });
        const yaw = (rnd.nextDouble() - 0.5) * 0.9 + (v < m.H / 2 ? 0.12 : -0.12);
        const sc = 0.95 + rnd.nextDouble() * 0.2;
        if (this._lp) {
          // 第四版：攻方文化的船（汉 / 东方：沙船；罗马：桨帆船，帆为势力色；西亚、天竺、非洲：三角帆船）
          try {
            const c0 = this.cultureOf(0), b0 = SG.cultureBase ? SG.cultureBase(c0) : c0;
            const name = c0 === 'roman' ? 'galley' : /^(persia|arab|africa|moor|india|kushan)$/.test(c0) || /^(persia|arab|africa|india)$/.test(b0) ? 'dhow' : 'junk';
            const boat = SG.LPProps.make(name, { color: cssHex(col), seed: n });
            const len = Math.max(0.1, lpSize(name, n & 3).w);
            boat.scale.setScalar(2.5 * sc / len);
            boat.position.set(ORIGIN.x + (u + 0.5) * T, WATER_Y - 0.02, -(ORIGIN.z + (v + 0.5) * T));
            boat.rotation.y = -yaw;
            boat.traverse(o => { if (o.geometry) o.geometry.userData.sharedGeometry = true; });
            boat.name = 'Boat';
            this.group.add(boat);
          } catch (e) { console.error(e); }
        } else boatInto(mb, ORIGIN.x + (u + 0.5) * T, WATER_Y, ORIGIN.z + (v + 0.5) * T, yaw, sc, col, rnd);
        n++;
      }
      if (this._lp) { this.stats.boats = n; return; }
      if (!n) return;
      const boats = SG.Gfx.mesh(mb.toGeometry(), SG.Gfx.lowPoly(), { castShadow: true, receiveShadow: true });
      boats.name = 'Boats';
      this.group.add(boats);
      this.stats.boats = n;
    }
    // 桥：道路过河处（规则上是平原格）
    _buildBridges(mb) {
      const Tm = this.ter;
      for (const b of Tm.bridges.values()) {
        const cx = ORIGIN.x + b.x * T + T / 2, cz = ORIGIN.z + b.y * T + T / 2, y = WATER_Y + 0.34;
        const ax = b.axis === 'x';
        const L = T + 0.6, Wd = 1.0;
        const sx = ax ? L : Wd, sz = ax ? Wd : L;
        mb.box(V(cx, y - 0.06, cz), V(sx, 0.12, sz), C(0.62, 0.6, 0.55), 0.04);
        for (const s of [-1, 1]) {
          mb.box(V(cx + (ax ? 0 : s * (Wd / 2 - 0.05)), y + 0.1, cz + (ax ? s * (Wd / 2 - 0.05) : 0)), V(ax ? L : 0.1, 0.2, ax ? 0.1 : L), C(0.56, 0.54, 0.5), 0.06);
          // 桥墩
          mb.box(V(cx + (ax ? s * 0.55 : 0), WATER_Y - 0.3, cz + (ax ? 0 : s * 0.55)), V(ax ? 0.3 : Wd * 0.9, 0.62, ax ? Wd * 0.9 : 0.3), C(0.5, 0.48, 0.44), 0.02);
        }
      }
    }

    _factionColor(idx) {
      const g = SG.G;
      const f = (g && idx !== undefined && idx >= 0 && g.factions) ? g.factions[idx] : null;
      if (!f) return C(0.5, 0.5, 0.5); // Color.gray
      const hex = SG.factionColor ? SG.factionColor(f) : f.color;
      return SG.Gfx.color(hex || '#808080');
    }

    static tileColor(t, r, gr) {
      const Tn = TR();
      let c;
      switch (t) {
        case Tn.Forest: c = gr ? gr.forest : C(0.33, 0.55, 0.3); break;
        case Tn.Hill: c = gr ? gr.hill : C(0.6, 0.62, 0.38); break;
        case Tn.Mountain: c = C(0.52, 0.5, 0.46); break;
        case Tn.River: c = C(0.55, 0.5, 0.38); break;
        case Tn.Wall: c = C(0.62, 0.6, 0.55); break;
        case Tn.Gate: c = C(0.62, 0.58, 0.5); break;
        case Tn.Castle: c = C(0.7, 0.66, 0.56); break;
        default: c = gr ? gr.plain : C(0.47, 0.68, 0.36); break;
      }
      return shade(c, (r - 0.5) * 0.08);
    }

    createUnit(u, col) {
      const uv = new UnitVisual(this, u, col);
      this.visuals.set(u, uv);
      return uv;
    }
    vis(u) { return this.visuals.get(u) || null; }
    isShown(u) { const v = this.visuals.get(u); return !!(v && v.group.visible); }

    // ---------------------------------------------------------- 高亮 --
    clearHighlights() {
      for (const h of this.highlights) this.group.remove(h);
      this.highlights.length = 0;
    }
    // 贴合地形的高亮格（每格一个 5×5 的小网格，缓存）
    _hlGeoAt(x, y) {
      const key = x + ',' + y;
      let g = this.hlGeos.get(key);
      if (g) return g;
      const n = 4, pos = [], uv = [], idx = [];
      const c = this.tile(x, y);
      const onWater = c.y <= WADE_Y + 0.001;
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
        const lx = -1 + 2 * i / n, lz = -1 + 2 * j / n;
        const wx = c.x + lx * T * 0.5, wz = c.z - lz * T * 0.5;
        const gy = onWater ? WATER_Y : this.groundY(wx, wz);
        pos.push(lx * T * 0.5, Math.max(gy, WATER_Y) - c.y + 0.07, -lz * T * 0.5);
        uv.push(i / n, j / n);
      }
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i, b = a + 1, cc = a + n + 1, d = cc + 1;
        idx.push(a, b, d, a, d, cc);
      }
      g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeBoundingSphere();
      this.hlGeos.set(key, g);
      return g;
    }
    highlight(tiles, cssColor, alpha) {
      if (!tiles) return;
      const pc = parseColor(cssColor);
      const a = alpha === undefined || alpha === null ? pc.a : alpha;
      const key = cssHex(pc.color) + '|' + a.toFixed(3);
      let mat = this.hlMats.get(key);
      if (!mat) {
        mat = SG.Gfx.unlit(pc.color, tileTexture(), a);
        mat.userData.baseOpacity = a;
        this.hlMats.set(key, mat);
      }
      for (const t of tiles) {
        if (!t || !this._inBounds(t.x, t.y)) continue;
        const hl = new THREE.Mesh(this._hlGeoAt(t.x, t.y), mat);
        hl.position.copy(this.tile(t.x, t.y));
        hl.renderOrder = 2;
        this.group.add(hl);
        this.highlights.push(hl);
      }
    }
    // 格子周围（半径 r 世界单位）的最高地表：光标、光环放在它之上，不被坡面挡住
    _ringY(x, y, r) {
      const c = this.tile(x, y);
      let h = c.y;
      for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; h = Math.max(h, this.groundY(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r)); }
      return h - c.y;
    }
    setCursor(u) {
      const on = !!u;
      if (this.cursorUnit !== (u || null)) {
        this.cursorUnit = u || null;
        for (const v of this.visuals.values()) v.setSelected(v.u === this.cursorUnit);
      }
      this.cursor.visible = on;
      this.cursorGlow.visible = on;
      if (on) {
        this.cursor.position.copy(this.tile(u.x, u.y));
        this.cursor.position.y += 0.08 + Math.min(0.5, this._ringY(u.x, u.y, T * 0.55));
        this.cursorGlow.position.copy(this.cursor.position);
        this.cursorGlow.position.y -= 0.01;
      }
    }

    _inBounds(x, y) { return x >= 0 && y >= 0 && x < this.model.W && y < this.model.H; }

    // 屏幕点 → 格子：沿视线步进到地表（起伏的地形上点到的就是看到的那一格）
    // 点选用的表面：地表、水面（点到的是水面而不是河底）、城墙格的墙顶
    _pickY(wx, wz) {
      const g = Math.max(this.groundY(wx, wz), WATER_Y), m = this.model;
      const xi = Math.round((wx - ORIGIN.x) / T - 0.5), yi = Math.round((-wz - ORIGIN.z) / T - 0.5);
      if (this._tileY && xi >= 0 && yi >= 0 && xi < m.W && yi < m.H && m.map[xi][yi] === TR().Wall) return Math.max(g, this._tileY[yi * m.W + xi]);
      return g;
    }
    tileFromScreen(screenX, screenY) {
      if (!SG.Gfx || !SG.Gfx.camera) return null;
      const ray = SG.Gfx.screenRay(screenX, screenY);
      const o = ray.origin, d = ray.direction;
      if (d.y > -1e-4) return null;
      const top = 5.5, t0 = Math.max(0, (o.y - top) / -d.y), t1 = (o.y - (WADE_Y - 0.5)) / -d.y;
      const p = new THREE.Vector3();
      let prev = t0, hit = null;
      const step = 0.35;
      for (let t = t0; t <= t1; t += step) {
        p.copy(o).addScaledVector(d, t);
        if (p.y <= this._pickY(p.x, p.z)) {
          let a = prev, b = t;
          for (let k = 0; k < 10; k++) { const mid = (a + b) / 2; p.copy(o).addScaledVector(d, mid); if (p.y <= this._pickY(p.x, p.z)) b = mid; else a = mid; }
          hit = p.copy(o).addScaledVector(d, b);
          break;
        }
        prev = t;
      }
      if (!hit) return null;
      const ux = hit.x - ORIGIN.x, uz = -hit.z - ORIGIN.z;
      const x = Math.floor(ux / T), y = Math.floor(uz / T);
      if (!this._inBounds(x, y)) return null;
      return { x, y };
    }

    // ---------------------------------------------------------- 每帧 --
    update(dt) {
      if (this.disposed) return;
      if (!(dt >= 0)) dt = 0;
      dt = Math.min(dt, 0.1);
      this.time += dt;
      const time = this.time;
      if (this.cursor.visible) {
        this.cursor.rotation.y -= 40 * M.deg2rad * dt;
        const s = 1 + Math.sin(time * 4) * 0.035;
        this.cursorGlow.scale.set(s, 1, s);
        this.cursorGlow.material.opacity = 0.26 + Math.sin(time * 4) * 0.08;
      }
      // 高亮轻微呼吸
      if (this.highlights.length) {
        const k = 0.88 + Math.sin(time * 3.2) * 0.12;
        for (const mat of this.hlMats.values()) mat.opacity = mat.userData.baseOpacity * k;
      }
      if (this.crowd) this.crowd.setTime(time);
      for (const v of this.visuals.values()) v.update(dt, time);
      this._applyMood();
      this._updateBlobs();
      this._layoutLabels(dt);
      this._updateBurning();
      this._updateEmitters(dt);
      this._updateTreeLod();
      this._updateFarCull();
      this._updatePropFade(dt);
      this._updateLights(dt, time);
      const scale = this._pointScale();
      this.glow.update(dt, scale);
      this.flame.update(dt, scale);
      this.heat.update(dt, scale);
      this.dust.update(dt, scale);
      this._spUpdate(dt);         // 必杀技：镜头震动、花瓣粒子
    }

    // 第四版：部队脚下的圆影（主将与战马一团、每名士兵一团；随部队移动、溃散后随模型隐去）
    _updateBlobs() {
      const B = this._blobs;
      if (!B) return;
      let n = 0;
      const cap = B.capacity;
      for (const v of this.visuals.values()) {
        if (!v.group.visible || n >= cap) continue;
        const p = v.group.position;
        if (v.fig || v._mesh) B.set(n++, p.x, p.y, p.z, 0.62, 0.62, 0.5);
        for (const q of v.sold) if (q.wx !== undefined && n < cap) B.set(n++, q.wx, q.wy, q.wz, 0.24, 0.24, 0.42);
      }
      B.commit(n);
    }
    // ------------------------------------------------------ 标签避让 --
    // 部队头顶标签互相遮挡时（窄屏上格距只有约 30px）按优先级排布：选中部队 > 主将 > 靠近镜头的部队。
    // 先放的标签留在原位；后放的若与已放的重叠，就在小范围内上移 / 下移 / 左右平移到最近的空位
    // （上移时显示一根引线连回部队），实在放不下则淡化并压到下层。层级同样按优先级排列。
    _layoutLabels(dt) {
      if (typeof document === 'undefined' || !SG.Gfx || typeof SG.Gfx.worldToScreen !== 'function') return;
      const key = (window.innerWidth | 0) + 'x' + (window.innerHeight | 0);
      let remeasure = false;
      if (key !== this._lblKey) { this._lblKey = key; remeasure = true; }
      if (this.time - this._lblMeasureT > 2) { this._lblMeasureT = this.time; remeasure = true; }   // 字体加载后的宽度变化
      const items = [];
      let order = 0;
      for (const v of this.visuals.values()) {
        const I = v.info, L = v.lbl;
        order++;
        if (!I || !v.follow) continue;
        if (!(v.labelAlpha > 0.001)) { L.shown = false; continue; }
        const s = SG.Gfx.worldToScreen(v.labelPos);
        if (!s || !s.visible || !(s.dist < 90) || !isFinite(s.x) || !isFinite(s.y)) { L.shown = false; continue; }
        if (I.dirty || remeasure) {
          I.w = I.card.offsetWidth; I.h = I.card.offsetHeight;
          I.gap = (parseFloat(getComputedStyle(I.card).fontSize) || 12) * 0.35;   // .sg-uinfo 的 bottom:.35em
          I.dirty = false;
        }
        const pr = (v.u === this.cursorUnit ? 2 : 0) + (v.u.commander ? 1 : 0);
        items.push({ v, x: s.x, y: s.y, pr, order });
      }
      // 优先级高的先放；同级时靠近镜头（屏幕上更低）的先放，后面的部队标签自然向上让开
      items.sort((a, b) => (b.pr - a.pr) || (b.y - a.y) || (a.order - b.order));
      const placed = [];
      const m = 2;   // 标签之间至少留 2px
      const hits = (list, l, t, r, b) => {
        for (const p of list) if (l < p.r + m && r > p.l - m && t < p.b + m && b > p.t - m) return true;
        return false;
      };
      const k = Math.min(1, dt * 14), kf = Math.min(1, dt * 8);
      for (let rank = 0; rank < items.length; rank++) {
        const it = items[rank], v = it.v, I = v.info, L = v.lbl;
        const w = I.w, h = I.h;
        const l0 = it.x - w / 2, r0 = it.x + w / 2, b0 = it.y - I.gap, t0 = b0 - h;
        let best = null;
        if (!hits(placed, l0, t0, r0, b0)) best = { dx: 0, dy: 0 };
        else {
          // 第三版修订：先在近处找位置；找不到（布阵边上挤着 4–5 支部队）再放宽到上移 2.6 个标签高、左右各 0.9 个标签宽
          for (const [kUp, kSide] of [[1.6, 0.42], [2.6, 0.9]]) {
            const maxUp = h * kUp + 4, maxDown = h * 0.45, maxSide = w * kSide;
            // 只看附近的标签：候选偏移取“贴着它们的边”的位置
            const near = placed.filter(p => p.l < r0 + maxSide + m && p.r > l0 - maxSide - m && p.t < b0 + maxDown + m && p.b > t0 - maxUp - m);
            const dys = [0], dxs = [0];
            for (const p of near) {
              const up = b0 - p.t + m, down = p.b + m - t0, left = p.l - m - r0, right = p.r + m - l0;
              if (up > 0 && up <= maxUp) dys.push(up);
              if (down > 0 && down <= maxDown) dys.push(-down);
              if (left < 0 && -left <= maxSide) dxs.push(left);
              if (right > 0 && right <= maxSide) dxs.push(right);
            }
            // 组合偏移：贴着两个标签的边（向上再横移）
            const n0 = dys.length;
            for (let a = 1; a < n0; a++) for (let b = 1; b < n0; b++) { const sum = dys[a] + dys[b]; if (dys[a] > 0 && dys[b] > 0 && sum <= maxUp) dys.push(sum); }
            let bestCost = Infinity;
            for (const dy of dys)
              for (const dx of dxs) {
                if (hits(near, l0 + dx, t0 - dy, r0 + dx, b0 - dy)) continue;
                // 上移最自然，下移会挡住自己的部队，平移次之；与上一帧的目标接近者优先（防抖）
                const cost = (dy >= 0 ? dy : -dy * 1.8) + Math.abs(dx) * 1.25
                  + (Math.abs(dx - L.tdx) + Math.abs(dy - L.tdy)) * 0.3;
                if (cost < bestCost) { bestCost = cost; best = { dx, dy }; }
              }
            if (best) break;
          }
        }
        if (best) {
          it.rect = { l: l0 + best.dx, r: r0 + best.dx, t: t0 - best.dy, b: b0 - best.dy };
          placed.push(it.rect);
          L.tdx = best.dx; L.tdy = best.dy; L.tfade = 1; L.z = -(1 + rank);
        } else {
          it.rect = null;
          L.tdx = 0; L.tdy = 0; L.tfade = 0.3; L.z = -(1 + items.length + rank);
        }
      }
      for (const it of items) {
        const v = it.v, I = v.info, L = v.lbl;
        if (!L.shown) { L.dx = L.tdx; L.dy = L.tdy; L.fade = L.tfade; L.shown = true; }
        else {
          L.dx += (L.tdx - L.dx) * k; L.dy += (L.tdy - L.dy) * k; L.fade += (L.tfade - L.fade) * kf;
        }
        const tf = 'translate(-50%,0) translate3d(' + L.dx.toFixed(1) + 'px,' + (-L.dy).toFixed(1) + 'px,0)';
        if (tf !== I.tf) { I.card.style.transform = tf; I.tf = tf; }
        // 引线的落点（部队上方）若被别的标签盖住，就不画，免得看起来连到了别人的标签
        let stemOk = L.dy > 2;
        if (stemOk) for (const p of placed) if (p !== it.rect && it.x > p.l && it.x < p.r && it.y > p.t && it.y - I.gap < p.b) { stemOk = false; break; }
        const stemH = stemOk ? Math.round(L.dy + I.gap) : 0;
        if (stemH !== I.stemH) {
          I.stemH = stemH;
          I.stem.style.height = stemH + 'px';
          I.stem.style.opacity = stemH ? M.clamp01((L.dy - 2) / 6).toFixed(2) : '0';
        }
        if (L.z !== I.z) { I.anchor.style.zIndex = String(L.z); I.z = L.z; }
        v.follow.alpha = v.labelAlpha * L.fade;
      }
    }

    _pointScale() {
      const r = SG.Gfx.renderer, cam = SG.Gfx.camera;
      if (!r || !cam) return 600;
      const h = r.domElement.height || 720;
      return h / (2 * Math.tan(cam.fov * M.deg2rad / 2));
    }

    // ---------------------------------------------------------- 动画 --
    // 按帧推进：fn(t)，t 从 0 递增，最后一帧不一定为 1（与 C# for 循环一致）
    async _loop(seconds, fn) {
      let t = 0, last = now();
      while (t < 1) {
        if (this.disposed) return;
        fn(t);
        await SG.frame();
        const n = now();
        t += Math.min(0.1, n - last) / seconds;
        last = n;
      }
    }
    async _sleep(seconds) {
      const end = now() + seconds;
      while (now() < end) {
        if (this.disposed) return;
        await SG.frame();
      }
    }

    // 行军：沿路径（格子中心的 Catharine-Rom 平滑曲线）匀速行进，贴地、按速度换步态，扬尘
    async moveUnit(u, path) {
      const v = this.vis(u);
      if (!v || !path) return;
      sfx('march', 0.4);
      if (path.length < 2) { v.rest(); return; }
      const pts = path.map(p => this.tile(p.x, p.y));
      const n = pts.length - 1, per = 0.21;
      const at = (s, out) => {   // s ∈ [0, n]
        const i = Math.min(n - 1, Math.floor(s)), t = s - i;
        const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n, i + 2)];
        const t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        return out.set(f(p0.x, p1.x, p2.x, p3.x), 0, f(p0.z, p1.z, p2.z, p3.z));
      };
      const cur = new THREE.Vector3(), ahead = new THREE.Vector3();
      let t = 0, last = now();
      while (t < 1) {
        if (this.disposed) return;
        const s = t * n;
        at(s, cur); at(Math.min(n, s + 0.12), ahead);
        if (ahead.distanceToSquared(cur) > 1e-5) v.face(ahead.clone().sub(cur));
        const gy = this.groundY(cur.x, cur.z);
        const ti = Math.min(n, Math.round(s)), ty = pts[ti].y;
        v.pos.set(cur.x, Math.max(gy, ty <= WADE_Y + 0.001 ? WADE_Y : gy) + Math.abs(Math.sin(s * Math.PI * 2)) * 0.03, cur.z);
        if (Math.random() < 0.3) this._dustPuff(v.pos, 0.6);
        await SG.frame();
        const nw = now();
        t += Math.min(0.1, nw - last) / (per * n);
        last = nw;
      }
      v.pos.copy(pts[n]);
      v.rest();
    }

    async lunge(a, t) {
      const v = this.vis(a);
      if (!v) return;
      const from = this.tile(a.x, a.y), to = this.tile(t.x, t.y);
      v.face(to.clone().sub(from));
      if (v.act) v.act('attack');
      await this._loop(0.36, k => { v.pos.lerpVectors(from, to, Math.sin(k * Math.PI) * 0.38); });
      v.pos.copy(from);
    }

    hit(u, dmg, big) {
      const v = this.vis(u);
      if (!v) return;
      v.flashHit();
      const p = this.tile(u.x, u.y);
      this.burst(p.clone().add(new THREE.Vector3(0, 0.6, 0)), C(1, 0.9, 0.6), 14, 2.5);
      this.floatText(p.clone().add(new THREE.Vector3(0, 1.6, 0)), '-' + dmg, big ? '#ffd14d' : '#ff8c73', big ? 44 : 34);
    }
    // 会心一击（第四版 COMBAT §2.5）：金色飘字「会心 −N」（1.3 倍字号、墨色描边）、格子上一记笔触墨溅
    // （0.6 秒：朱砂芯、金边）、部队抖动 0.25 秒、镜头轻震（幅度 0.08、0.2 秒）。
    // 音效 'crit' 由调用方（battle-controller.js doAttack）播放；普通受击仍走 hit()。
    critHit(u, dmg) {
      const v = this.vis(u);
      if (!v) return;
      v.flashHit();                                   // flash 以 4/s 衰减：抖动正好 0.25 秒
      const p = this.tile(u.x, u.y);
      const calm = !!(SG.Motion && SG.Motion.reduced);
      this.burst(p.clone().add(new THREE.Vector3(0, 0.6, 0)), C(1, 0.82, 0.38), 18, 3.0);
      if (!calm) this._spShake(0.08, 0.2);
      // 金色飘字：比普通伤害数字大 1.3 倍，墨色描边压住金色
      if (SG.UI && SG.UI.floatText) {
        try {
          const px = Math.max(15, Math.round(34 * 1.3 * uiScale()));
          const h = SG.UI.floatText(p.clone().add(new THREE.Vector3(0, 1.7, 0)), '会心 −' + dmg, '#ffd24a', px);
          const tx = h && h.el && h.el.querySelector ? h.el.querySelector('.sg-float-text') : null;
          if (tx) {
            const ink = 'rgba(30,18,10,.95)';
            tx.style.letterSpacing = '.04em';
            tx.style.textShadow = `2px 2px 0 ${ink},-2px 2px 0 ${ink},2px -2px 0 ${ink},-2px -2px 0 ${ink},` +
              `0 3px 0 ${ink},0 -2px 0 ${ink},3px 0 0 ${ink},-3px 0 0 ${ink},0 0 .4em rgba(120,40,12,.7)`;
          }
        } catch (e) { console.error(e); }
      }
      // 墨溅：贴图常驻缓存（spCanvasTex），几何体取 flatDisc 缓存，材质用完即释放
      if (typeof document === 'undefined') return;
      const tex = spCanvasTex('critSplash', 256, 256, (g, w, h) => {
        const rnd = SG.SeededRandom(0x5c17);
        const R = () => rnd.nextDouble();
        const cx = w / 2, cy = h / 2, N = 44, rad = [];
        // 不规则的溅痕轮廓：几根甩出去的尖 + 细碎起伏
        const spikes = [];
        for (let i = 0; i < 7; i++) spikes.push({ a: (i + R() * 0.7) / 7 * Math.PI * 2, w: 0.1 + R() * 0.1, k: 0.3 + R() * 0.5 });
        for (let i = 0; i < N; i++) {
          const a = i / N * Math.PI * 2;
          let r = 0.46 + (R() - 0.5) * 0.07;
          for (const s of spikes) {
            let d = Math.abs(a - s.a); if (d > Math.PI) d = Math.PI * 2 - d;
            r += s.k * 0.38 * Math.exp(-(d / s.w) * (d / s.w));
          }
          rad.push(r);
        }
        const blob = (k, col) => {
          g.fillStyle = col;
          g.beginPath();
          for (let i = 0; i <= N; i++) {
            const a0 = (i % N) / N * Math.PI * 2, a1 = ((i + 1) % N) / N * Math.PI * 2;
            const r0 = Math.min(rad[i % N], 0.95) * k * cx, r1 = Math.min(rad[(i + 1) % N], 0.95) * k * cx;
            const x0 = cx + Math.cos(a0) * r0, y0 = cy + Math.sin(a0) * r0;
            const mx = (x0 + cx + Math.cos(a1) * r1) / 2, my = (y0 + cy + Math.sin(a1) * r1) / 2;
            if (i === 0) g.moveTo(mx, my); else g.quadraticCurveTo(x0, y0, mx, my);
          }
          g.closePath(); g.fill();
        };
        blob(1, 'rgba(238,186,84,.95)');              // 金边
        blob(0.86, 'rgba(196,58,36,.96)');            // 朱砂
        blob(0.6, 'rgba(214,84,46,.9)');              // 暖一点的芯
        // 甩出去的墨点
        for (let i = 0; i < 16; i++) {
          const a = R() * Math.PI * 2, d = (0.6 + R() * 0.34) * cx, r = 2.2 + R() * 5.5;
          g.fillStyle = R() < 0.45 ? 'rgba(238,186,84,.9)' : 'rgba(196,58,36,.92)';
          g.beginPath(); g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r, 0, Math.PI * 2); g.fill();
        }
        // 干笔飞白：斜向擦掉几道细缝
        g.globalCompositeOperation = 'destination-out';
        g.lineCap = 'round';
        for (let i = 0; i < 9; i++) {
          const o = (R() - 0.5) * w * 0.8, l = (0.22 + R() * 0.34) * w, s = (R() - 0.5) * w * 0.4;
          g.strokeStyle = `rgba(0,0,0,${0.35 + R() * 0.45})`;
          g.lineWidth = 1 + R() * 2.2;
          g.beginPath();
          g.moveTo(cx + s - l / 2 + o * 0.5, cy - o * 0.8 + (s - l / 2) * 0.28);
          g.lineTo(cx + s + l / 2 + o * 0.5, cy - o * 0.8 + (s + l / 2) * 0.28);
          g.stroke();
        }
        g.globalCompositeOperation = 'source-over';
      });
      const mesh = SG.Gfx.mesh(flatDisc(1.7), SG.Gfx.unlit(C(1, 1, 1), tex, 0), { castShadow: false, receiveShadow: false });
      mesh.position.copy(p).add(new THREE.Vector3(0, 0.1, 0));
      mesh.rotation.y = ((u.x * 7 + u.y * 13 + (dmg | 0)) % 12) / 12 * Math.PI * 2;      // 每次方向不同（纯装饰，不动规则随机数）
      this._spAdd(mesh, 4);
      this._spAnim(0.6, k => {
        // 落笔：先急后缓地铺开，随后淡去
        const grow = 1 - Math.pow(1 - Math.min(1, k / 0.22), 3);
        const s = calm ? 1 : 0.55 + 0.45 * grow + 0.06 * k;
        mesh.scale.set(s, 1, s);
        const f = M.clamp01((k - 0.5) / 0.5);
        mesh.material.opacity = 0.82 * Math.min(1, k / 0.08) * (1 - f * f * (3 - 2 * f));
      }).then(() => this._spFree(mesh), e => { console.error(e); this._spFree(mesh); });
    }
    refresh(u) { const v = this.vis(u); if (v) v.refresh(); }

    // ---------------------------------------------------------- 第六版：伏兵、迟到的贼寇、奇遇标记 --
    // 按模型同步各部队的显隐：敌方藏着的伏兵（u.hidden）对 this.viewer 一方不可见；本方与观战时照常显示（名牌标「伏」）。
    // 返回此刻由隐转显的部队（调用方播 appear）
    syncHidden() {
      const out = [];
      for (const v of this.visuals.values()) {
        const u = v.u;
        if (!u.alive) continue;
        const cloak = !!u.hidden && this.viewer >= 0 && u.side !== this.viewer;
        if (cloak && v.group.visible) { v.group.visible = false; v.cloaked = true; }
        else if (!cloak && v.cloaked) { v.cloaked = false; out.push(u); }
        v.refresh();
      }
      return out;
    }
    // 部队现身（伏兵杀出、贼寇从边缘杀入）：摆到所在格、扬起烟尘
    async appear(u, opt) {
      const v = this.vis(u);
      if (!v || this.disposed) return;
      v.cloaked = false;
      this.place(u);
      v.group.visible = true;
      v.bucket = -1;
      v.refresh();
      if (v.info) v.info.card.style.visibility = '';
      const p = this.tile(u.x, u.y);
      this._emit(this.dust, p.clone().add(new THREE.Vector3(0, 0.4, 0)), 22, { color: C(0.55, 0.48, 0.36), alpha: 0.75, life: 0.9, speed: 1.6, size: 0.9, sizeEnd: 2.2, gravity: -0.05, radius: 0.7, drag: 1.6 });
      if (v.act) v.act('special');
      if (opt && opt.text) this.floatText(p.clone().add(new THREE.Vector3(0, 2.2, 0)), opt.text, opt.color || '#f3c969', 36);
      await this._sleep(opt && opt.wait !== undefined ? opt.wait : 0.45);
    }
    // 把部队的画面摆回模型所在的格子（守方改了方略、重新布阵之后）
    place(u) {
      const v = this.vis(u);
      if (!v) return;
      if (u.x < 0 || u.y < 0) { v.group.visible = false; return; }
      v.pos.copy(this.tile(u.x, u.y));
      v.group.position.copy(v.pos);
      v.anim.last.copy(v.pos);
      v._ringKey = null;
      v.facing = u.side === 0 ? 90 : -90;
    }
    // 地图上的标记（奇遇的秘藏 / 野马群、攻方的粮草）：印章式的小牌，跟随格子
    mark(key, x, y, glyph, color, title) {
      if (typeof document === 'undefined' || !SG.UI || !SG.UI.follow) return;
      injectStyle();
      this._marks = this._marks || new Map();
      const old = this._marks.get(key);
      if (old && old.x === x && old.y === y && old.glyph === glyph) return;
      this.unmark(key);
      const el = document.createElement('div');
      el.className = 'sg-bmark';
      el.style.setProperty('--c', color || '#f3c969');
      el.innerHTML = '<b data-no-i18n>' + SG.esc(glyph) + '</b>' + (title ? '<span>' + SG.esc(title) + '</span>' : '');
      const pos = this.tile(x, y).add(new THREE.Vector3(0, 1.25, 0));
      const f = SG.UI.follow(el, () => pos, { offsetY: 0, hideBeyond: 90 });
      this._marks.set(key, { el, f, x, y, glyph });
      const p = this.tile(x, y);
      this._emit(this.glow, p.clone().add(new THREE.Vector3(0, 0.5, 0)), 10, { color: SG.Gfx.color(color || '#f3c969'), alpha: 0.9, life: 0.8, speed: 0.8, size: 0.4, sizeEnd: 0.1, gravity: -0.3, radius: 0.5, drag: 1 });
    }
    unmark(key) {
      const k = this._marks && this._marks.get(key);
      if (!k) return;
      try { k.f.remove(); } catch (e) { /* 忽略 */ }
      if (k.el.parentNode) k.el.parentNode.removeChild(k.el);
      this._marks.delete(key);
    }

    // 溃散：士兵倒地、战马人立，随后沉入地下消失
    async rout(u) {
      const v = this.vis(u);
      if (!v) return;
      sfx('lose', 0.25);
      this.smoke(this.tile(u.x, u.y).add(new THREE.Vector3(0, 0.3, 0)));
      const p = v.pos.clone();
      if (v.fig) {
        v.act('rout');
        await this._loop(0.75, () => { });
        await this._loop(0.45, t => { v.pos.set(p.x, p.y - t * t * 0.9, p.z); });
      } else await this._loop(0.6, t => { v.pos.set(p.x, p.y - t * 0.8, p.z); });
      v.group.visible = false;
      if (v.info) v.info.card.style.visibility = 'hidden';
      if (v.follow) v.follow.alpha = 0;
    }

    floatText(worldPos, text, cssColor, size) {
      if (!SG.UI || !SG.UI.floatText) return;
      if (size === undefined) size = 34;
      const col = (cssColor && cssColor.isColor) ? cssHex(cssColor) : cssColor;
      const px = Math.max(15, Math.round(size * uiScale()));
      const p = new THREE.Vector3(worldPos.x, worldPos.y, worldPos.z);
      try { SG.UI.floatText(p, text, col, px); } catch (e) { console.error(e); }
    }

    // ---------------------------------------------------------- 粒子 --
    // C# MakeParticles 的一次性爆发：球形发射、寿命 life、初速 speed、大小 size、重力系数 gravity、半径 radius
    _emit(pool, pos, n, o) {
      const col = o.color;
      for (let i = 0; i < n; i++) {
        let px, py, pz, vx, vy, vz;
        if (o.box) {
          px = pos.x + (Math.random() - 0.5) * o.box.x;
          py = pos.y + (Math.random() - 0.5) * o.box.y;
          pz = pos.z + (Math.random() - 0.5) * o.box.z;
          const sp = o.speed * (0.55 + Math.random() * 0.6);
          const j = o.jitter === undefined ? 0.25 : o.jitter;
          vx = (Math.random() - 0.5) * 2 * j; vz = (Math.random() - 0.5) * 2 * j; vy = sp;
        } else {
          const s = inSphere();
          px = pos.x + s.x * o.radius; py = pos.y + s.y * o.radius; pz = pos.z + s.z * o.radius;
          const sp = o.speed * (o.speedVar ? 1 - o.speedVar * Math.random() : 1);
          vx = s.x / s.d * sp; vy = s.y / s.d * sp; vz = s.z / s.d * sp;
        }
        let r = col.r, g = col.g, b = col.b;
        if (o.color2 && Math.random() < (o.mix === undefined ? 0.35 : o.mix)) { r = o.color2.r; g = o.color2.g; b = o.color2.b; }
        const ce = o.colorEnd;
        pool.add({
          x: px, y: py, z: pz, vx, vy, vz, age: 0,
          r1: ce ? ce.r : r, g1: ce ? ce.g : g, b1: ce ? ce.b : b,
          life: o.life * (o.lifeVar ? 1 - o.lifeVar * Math.random() : 1),
          size: o.size * (o.sizeVar ? 1 - o.sizeVar * Math.random() : 1), sizeEnd: o.sizeEnd === undefined ? 0.3 : o.sizeEnd,
          r, g, b, a: o.alpha === undefined ? 1 : o.alpha, grav: o.gravity || 0, drag: o.drag || 0, fadeIn: o.fadeIn || 0,
          ac: o.alphaCurve || 1,
        });
      }
    }
    // 持续发射器（C# loop 粒子）
    _emitter(pool, pos, rate, o, duration) {
      const e = { pool, pos: pos.clone(), rate, o, acc: 0, end: this.time + duration, dead: false };
      this.emitters.push(e);
      return e;
    }
    _updateEmitters(dt) {
      for (let i = this.emitters.length - 1; i >= 0; i--) {
        const e = this.emitters[i];
        if (e.dead || this.time >= e.end) { this.emitters.splice(i, 1); continue; }
        e.acc += e.rate * dt;
        const n = Math.floor(e.acc);
        if (n > 0) { e.acc -= n; this._emit(e.pool, e.pos, n, e.o); }
      }
    }

    burst(worldPos, cssColor, n, speed) {
      const pc = parseColor(cssColor === undefined ? '#ffffff' : cssColor);
      this._emit(this.glow, worldPos, n === undefined ? 14 : n, {
        color: pc.color, alpha: pc.a, life: 0.5, speed: speed === undefined ? 2.5 : speed, size: 0.25, gravity: 0.6, radius: 0.3,
        lifeVar: 0.3, speedVar: 0.35,
      });
      // 中心一闪
      this._emit(this.glow, worldPos, 2, { color: pc.color, alpha: pc.a * 0.8, life: 0.22, speed: 0, size: 1.3, sizeEnd: 0.4, gravity: 0, radius: 0.05 });
    }
    smoke(worldPos) {
      // C#：颜色 (0.5,0.45,0.4,0.6)、寿命 1.4、30 粒、初速 0.8、大小 0.9、重力 -0.05、半径 0.6
      this._emit(this.dust, worldPos, 30, {
        color: C(0.5, 0.45, 0.4), alpha: 0.6, life: 1.4, speed: 0.8, size: 0.9, sizeEnd: 1.7, gravity: -0.05, radius: 0.6,
        lifeVar: 0.25, sizeVar: 0.3, drag: 0.8, fadeIn: 0.08,
      });
    }
    _dustPuff(pos, k) {
      this._emit(this.dust, pos, 1, {
        color: C(0.62, 0.56, 0.45), alpha: 0.35 * k, life: 0.7, speed: 0.35, size: 0.55, sizeEnd: 1.6, gravity: -0.02, radius: 0.45,
        lifeVar: 0.3, drag: 1.2, fadeIn: 0.1,
      });
    }

    _acquireLight() {
      for (const l of this.lights) if (!l.userData.busy) { l.userData.busy = true; l.userData.token = null; return l; }
      const l = this.lights[0];
      l.userData.busy = true; l.userData.token = null;
      return l;
    }
    _updateLights(dt, time) {
      for (const l of this.lights) {
        const d = l.userData;
        const target = d.busy ? d.base : 0;
        d.cur += (target - d.cur) * Math.min(1, dt * (d.busy ? 12 : 3));
        const flicker = 1 + Math.sin(time * 23 + d.seed) * 0.12 + Math.sin(time * 37.7 + d.seed * 2) * 0.08;
        l.intensity = Math.max(0, d.cur * flicker);
        if (d.glow) {
          // 地面火光：常态 0.32，起火第一秒（光源加强时）约 0.58
          d.glow.material.opacity = M.clamp(d.cur / FIRE_LIGHT, 0, FIRE_FLARE) * 0.32 * flicker;
          const s = 1 + Math.sin(time * 9 + d.seed) * 0.05;
          d.glow.scale.set(s, 1, s);
          if (!d.busy && d.cur < 0.02) {
            this.group.remove(d.glow);
            d.glow.material.dispose();
            d.glow = null;
          }
        }
      }
    }

    // 燃烧中的格子：持续的小火苗与烟（model.burning > 0）
    _updateBurning() {
      const m = this.model;
      if (!m.burning) return;
      const seen = new Set();
      for (let x = 0; x < m.W; x++) for (let y = 0; y < m.H; y++) {
        if (!(m.burning[x][y] > 0)) continue;
        const key = x + ',' + y;
        seen.add(key);
        if (this.burnFx.has(key)) continue;
        const p = this.tile(x, y);
        const flame = this._emitter(this.flame, p.clone().add(new THREE.Vector3(0, 0.15, 0)), 16, {
          color: C(1, 0.66, 0.2), colorEnd: C(0.7, 0.14, 0.04), alpha: 0.9, life: 0.75, speed: 1.1, size: 0.55, sizeEnd: 0.35, gravity: -0.2,
          box: { x: 1.5, y: 0.1, z: 1.5 }, jitter: 0.15, lifeVar: 0.4, sizeVar: 0.4, alphaCurve: 2,
        }, 1e9);
        const smk = this._emitter(this.dust, p.clone().add(new THREE.Vector3(0, 0.9, 0)), 3, {
          color: C(0.24, 0.22, 0.2), alpha: 0.32, life: 2.2, speed: 0.7, size: 0.9, sizeEnd: 2.2, gravity: -0.02,
          box: { x: 1.2, y: 0.2, z: 1.2 }, jitter: 0.2, lifeVar: 0.3, drag: 0.4, fadeIn: 0.15,
        }, 1e9);
        this.burnFx.set(key, [flame, smk]);
      }
      for (const [key, es] of this.burnFx) if (!seen.has(key)) { for (const e of es) e.dead = true; this.burnFx.delete(key); }
    }

    async fireFx(t) {
      sfx('fire');
      const p = this.tile(t.x, t.y);
      const base = p.clone().add(new THREE.Vector3(0, 0.2, 0));
      const up = (y) => p.clone().add(new THREE.Vector3(0, y, 0));
      // 起火的一瞬：橙色闪光 + 火星四溅
      this._emit(this.glow, up(0.6), 2, { color: C(1, 0.55, 0.18), alpha: 0.75, life: 0.32, speed: 0, size: 2.6, sizeEnd: 0.6, gravity: 0, radius: 0.1 });
      this._emit(this.glow, up(0.4), 26, {
        color: C(1, 0.85, 0.45), colorEnd: C(1, 0.35, 0.08), alpha: 1, life: 0.7, speed: 3.6, size: 0.16, sizeEnd: 0.5, gravity: 0.5, radius: 0.5,
        lifeVar: 0.4, speedVar: 0.5,
      });
      // 火底热光（叠加，垫在火舌之下）：让火团有亮度、在黄衣部队和亮草地上也能分辨
      const heat = this._emitter(this.heat, base, 30, {
        color: C(1, 0.56, 0.16), colorEnd: C(0.95, 0.24, 0.04), alpha: 0.9, life: 0.6, speed: 0.9, size: 1.3, sizeEnd: 0.7, gravity: -0.1,
        box: { x: 1.3, y: 0.15, z: 1.3 }, jitter: 0.15, lifeVar: 0.3, alphaCurve: 2,
      }, 3.5);
      // 火舌（普通混合、水滴形）。C#：循环粒子 90/秒、寿命 0.9、初速 1.6、大小 0.7、重力 -0.25、盒形 1.6×0.2×1.6、颜色 (1,0.55,0.15)
      // 这里加大火舌并让它在前半生保持不透明 a·(1−t²)，颜色由黄经橙到暗红
      const flames = this._emitter(this.flame, base, 90, {
        color: C(1, 0.66, 0.16), color2: C(1, 0.84, 0.36), mix: 0.3, colorEnd: C(0.72, 0.12, 0.03), alpha: 1,
        life: 0.9, speed: 1.6, size: 1.15, sizeEnd: 0.3, gravity: -0.25, box: { x: 1.6, y: 0.2, z: 1.6 }, jitter: 0.3, lifeVar: 0.35, sizeVar: 0.3,
        alphaCurve: 2,
      }, 3.5);
      // 炽热火芯（叠加，压在火舌之上，贴近地面）
      const core = this._emitter(this.glow, up(0.35), 36, {
        color: C(1, 0.9, 0.55), colorEnd: C(1, 0.45, 0.08), alpha: 0.85, life: 0.45, speed: 1.0, size: 0.8, sizeEnd: 0.35, gravity: -0.2,
        box: { x: 1.2, y: 0.15, z: 1.2 }, jitter: 0.2, lifeVar: 0.3, alphaCurve: 2,
      }, 3.5);
      const embers = this._emitter(this.glow, base, 16, {
        color: C(1, 0.8, 0.4), colorEnd: C(1, 0.35, 0.1), alpha: 1, life: 1.2, speed: 2.6, size: 0.14, sizeEnd: 0.4, gravity: -0.1,
        box: { x: 1.4, y: 0.2, z: 1.4 }, jitter: 0.6, lifeVar: 0.4,
      }, 3.5);
      // 浓烟柱：从火头上方升起，由黑褐渐淡、越升越大
      const smk = this._emitter(this.dust, up(1.3), 16, {
        color: C(0.15, 0.13, 0.12), colorEnd: C(0.4, 0.38, 0.36), alpha: 0.6, life: 2.4, speed: 1.3, size: 1.0, sizeEnd: 3.0, gravity: -0.03,
        box: { x: 1.0, y: 0.3, z: 1.0 }, jitter: 0.25, lifeVar: 0.3, drag: 0.3, fadeIn: 0.12,
      }, 3.5);
      const tv = this.vis(t);
      if (tv) tv.burn();
      const light = this._acquireLight();
      const own = light.userData.token = {};          // 1 秒内若被别的火计借走，就不再改它
      light.position.copy(p).add(new THREE.Vector3(0, 1, 0));
      light.userData.base = FIRE_LIGHT * FIRE_FLARE;
      if (!light.userData.glow) {
        const g = SG.Gfx.mesh(flatDisc(1.7), SG.Gfx.additive(C(1, 0.44, 0.14)), { castShadow: false, receiveShadow: false });
        g.material.opacity = 0;
        g.renderOrder = 3;
        this.group.add(g);
        light.userData.glow = g;
      }
      light.userData.glow.position.copy(p).add(new THREE.Vector3(0, 0.1, 0));
      await this._sleep(1.0);
      // C#：1 秒后 rateOverTime = 25
      flames.rate = 25; heat.rate = 9; core.rate = 10; embers.rate = 5; smk.rate = 6;
      if (light.userData.token !== own) return;
      light.userData.base = FIRE_LIGHT;
      // C#：Destroy(ps.gameObject, 2.5f) —— 2.5 秒后熄灭
      const token = light.userData.token = {};
      setTimeout(() => { if (light.userData.token === token) light.userData.busy = false; }, 2500);
    }

    async rockFx(t) {
      const p = this.tile(t.x, t.y);
      const rocks = [];
      const mat = SG.Gfx.lowPoly();
      for (let i = 0; i < 6; i++) {
        const mb = new SG.MeshBuilder();
        const r = 0.25 + Math.random() * 0.2;
        mb.blob(V(0, 0, 0), V(r, r, r), C(0.55, 0.52, 0.48), i);
        const go = SG.Gfx.mesh(mb.toGeometry(), mat, { castShadow: true, receiveShadow: true });
        go.position.set(p.x + (Math.random() - 0.5) * 1.4, p.y + 7 + i * 0.8, p.z + (Math.random() - 0.5) * 1.4);
        go.userData.landed = false;
        this.group.add(go);
        this.temp.push(go);
        rocks.push(go);
      }
      let t0 = 0, last = now();
      while (t0 < 0.9) {
        if (this.disposed) return;
        const dt = Math.min(0.1, now() - last);
        last = now();
        for (const r of rocks) {
          if (r.position.y > p.y + 0.2) {
            r.position.y -= dt * 14;
            if (r.position.y <= p.y + 0.2) {
              r.position.y = p.y + 0.2;
              if (!r.userData.landed) { r.userData.landed = true; this._rockImpact(r.position); }
            }
          }
          r.rotation.x += 200 * M.deg2rad * dt;
          r.rotation.y -= 90 * M.deg2rad * dt;
        }
        await SG.frame();
        t0 += dt;
      }
      sfx('rock');
      this.smoke(p);
      await this._sleep(0.3);
      for (const r of rocks) {
        this.group.remove(r);
        r.geometry.dispose();
        const k = this.temp.indexOf(r);
        if (k >= 0) this.temp.splice(k, 1);
      }
    }
    _rockImpact(pos) {
      this._emit(this.dust, pos, 6, {
        color: C(0.58, 0.52, 0.44), alpha: 0.5, life: 0.8, speed: 1.6, size: 0.5, sizeEnd: 1.5, gravity: 0.15, radius: 0.25,
        lifeVar: 0.3, drag: 2.0,
      });
      this._emit(this.glow, pos, 4, { color: C(1, 0.85, 0.6), alpha: 0.7, life: 0.3, speed: 2.4, size: 0.14, gravity: 0.8, radius: 0.1 });
    }

    async magicFx(t, cssColor) {
      sfx('magic', 0.6);
      const pc = parseColor(cssColor === undefined ? '#bf80ff' : cssColor);
      const p = this.tile(t.x, t.y);
      const ring = SG.Gfx.mesh(flatDisc(1.2), SG.Gfx.unlit(pc.color, SG.Gfx.ringTexture, pc.a), { castShadow: false, receiveShadow: false });
      ring.position.copy(p).add(new THREE.Vector3(0, 0.15, 0));
      ring.renderOrder = 4;
      const halo = SG.Gfx.mesh(flatDisc(1.2), SG.Gfx.additive(pc.color), { castShadow: false, receiveShadow: false });
      halo.position.copy(ring.position);
      halo.renderOrder = 3;
      this.group.add(ring); this.group.add(halo);
      this.temp.push(ring, halo);
      // C#：寿命 0.9、40 粒、初速 1.4、大小 0.3、重力 -0.4、半径 0.6
      this._emit(this.glow, p.clone().add(new THREE.Vector3(0, 0.5, 0)), 40, {
        color: pc.color, color2: shade(pc.color, 0.5), mix: 0.3, alpha: 1, life: 0.9, speed: 1.4, size: 0.3, gravity: -0.4, radius: 0.6, lifeVar: 0.3,
      });
      await this._loop(0.9, k => {
        const s = 0.5 + k * 1.4;
        ring.scale.set(s, 1, s);
        ring.rotation.y = -300 * M.deg2rad * k * 0.9;
        halo.scale.set(s * 0.9, 1, s * 0.9);
        halo.material.opacity = 0.5 * (1 - k);
      });
      for (const o of [ring, halo]) {
        this.group.remove(o);
        o.material.dispose();
        const i = this.temp.indexOf(o);
        if (i >= 0) this.temp.splice(i, 1);
      }
    }

    // ---------------------------------------------------------- 释放 --
    dispose() {
      if (this.disposed) return;
      this.disposed = true;
      for (const v of this.visuals.values()) v.dispose();
      this.visuals.clear();
      if (this._marks) for (const k of [...this._marks.keys()]) this.unmark(k);
      if (this.crowd) { try { this.crowd.dispose(); } catch (e) { console.error(e); } this.crowd = null; }
      this.clearHighlights();
      for (const mat of this.hlMats.values()) mat.dispose();
      for (const g of this.hlGeos.values()) g.dispose();
      this.hlGeos.clear();
      for (const mat of this.sideRing) mat.dispose();
      this.hlMats.clear();
      this.emitters.length = 0;
      this.burnFx.clear();
      this.glow.dispose(); this.flame.dispose(); this.heat.dispose(); this.dust.dispose();
      if (this._petals) { this._petals.dispose(); this._petals = null; }
      for (const el of [this._flashEl, this._dimEl]) if (el && el.parentNode) el.parentNode.removeChild(el);
      this._flashEl = this._dimEl = null;
      if (this._shkLast && SG.Gfx && SG.Gfx.camera && SG.Gfx.camera.position.equals(this._shkLast.pos)) SG.Gfx.camera.position.sub(this._shkLast.off);
      this._shk = this._shkLast = null;
      for (const l of this.lights) { l.intensity = 0; if (l.dispose) l.dispose(); }
      const shared = new Set([SG.Gfx.lowPoly(), SG.Gfx.water()]);
      if (this._fortMat) shared.add(this._fortMat);
      for (const im of this._props || []) { if (im.dispose) im.dispose(); if (im.userData && im.userData.outline) im.userData.outline.dispose(); }
      if (this._fade) for (const it of this._fade.items) if (it.proxy) { this.group.remove(it.proxy); it.proxy = null; }
      if (this._blobs) { this._blobs.dispose(); this._blobs = null; }
      CUT_STATE.list = []; CUT_STATE.gen++;      // 第三轮：树上的洞清空（挖洞材质跨棋盘常驻）
      if (this._lamps) { for (const L of this._lamps) SG.Gfx.removeLamp(L); this._lamps = null; }
      if (this._roadTex) { this._roadTex.tex.dispose(); this._roadTex = null; }
      // 第四版：SG.LP 的共用材质（LP LowPoly / Outline / blob shadow，按选项缓存）与 SG.LPProps 的缓存几何体不释放
      const lpShared = mt => !!(mt && mt.userData && (mt.userData.lpKind || /^LP /.test(mt.name || '')));
      this.group.traverse(o => {
        if (o.geometry && !discCacheHas(o.geometry) && o.geometry !== this.hlGeo && !(o.geometry.userData && o.geometry.userData.sharedGeometry)) o.geometry.dispose();
        if (o.material && !shared.has(o.material) && !lpShared(o.material) && !(o.isPoints)) {
          if (Array.isArray(o.material)) o.material.forEach(mm => mm.dispose()); else o.material.dispose();
        }
      });
      if (this.group.parent) this.group.parent.remove(this.group);
      // 还原开战前的时刻（战略地图再显示时会套用它自己的时刻）
      if (this._moodPrev != null && SG.Gfx && SG.Gfx.mood && SG.Gfx.setMood) { try { SG.Gfx.setMood(this._moodPrev); } catch (e) { /* 忽略 */ } }
    }
  }

  function discCacheHas(g) { for (const v of discCache.values()) if (v === g) return true; return false; }


  // ======================================================== 必杀技特效 --
  // 第二版新增（DESIGN-V2 §4D），只增不改：
  //   V.specialFx(u, targets, fx, info) → Promise（约 1–1.5 秒）
  //     u：施展者；targets：受影响的部队（主目标在前）；fx：风格名或 { style, color }；
  //     info（可省略）：{ sp, res（Mdl.useSpecial 的结果）, color, target, onHit(i) }。
  //     命中瞬间调用 info.onHit(i)（i 为 res.hits 的下标）——控制层借此在命中时显示伤害数字；
  //     突击 / 击退的位移按 res.moved / res.pushed 播放，结束时部队已在新格。
  //   风格：slash 斩击弧光 · dragon 青龙 · havoc 无双 · sweep 横扫 · dash 突击残影 · whirl 往来连斩 ·
  //         arrows 箭雨 · arrow 一箭穿杨 · fire 火海 · wind 风助火势 · lightning 雷击 · water 水淹 ·
  //         shock 怒吼冲击波 · aura 金光 · blossom 桃花 · spirit 符咒 · shield 护盾 · heal 治愈之光 ·
  //         poison 毒雾 · shadow 暗影刺杀 · drain 吸魂 · haste 疾风 · claw 猛虎爪痕 · rock 落石（未知风格按 slash）
  //   UnitVisual 另显示限时加成：脚下彩色光环 + 名牌上的小字（守 / 攻 / 毒 / 疾）。
  const SP_GLYPH = {
    slash: '斩', dragon: '龙', havoc: '霸', sweep: '扫', dash: '突', whirl: '闪', arrows: '箭', arrow: '穿', fire: '火', wind: '风',
    lightning: '雷', water: '水', shock: '喝', aura: '令', blossom: '义', spirit: '谋', shield: '守', heal: '愈', poison: '毒',
    shadow: '杀', drain: '收', haste: '疾', claw: '虎', rock: '石',
  };
  const SP_FONT = (SG.Fonts && SG.Fonts.brush) || '"STKaiti","KaiTi","Kaiti SC","Songti SC","Noto Serif SC",serif,"WenQuanYi Zen Hei"';
  const spTexCache = {};
  function spCanvasTex(key, w, h, draw) {
    if (spTexCache[key]) return spTexCache[key];
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    spTexCache[key] = t;
    return t;
  }
  // 书法大字：墨色描边 + 白色字芯（材质颜色着色）
  function spGlyphTex(ch) {
    return spCanvasTex('glyph:' + ch, 256, 256, (g, w, h) => {
      g.font = '700 196px ' + SP_FONT;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.strokeStyle = 'rgba(20,10,6,0.92)'; g.lineWidth = 22;
      g.strokeText(ch, w / 2, h / 2 + 8);
      g.fillStyle = '#ffffff';
      g.fillText(ch, w / 2, h / 2 + 8);
    });
  }
  function spGlyphGlowTex(ch) {
    return spCanvasTex('glow:' + ch, 256, 256, (g, w, h) => {
      g.font = '700 196px ' + SP_FONT;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.shadowColor = '#ffffff'; g.shadowBlur = 34;
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 3; i++) g.fillText(ch, w / 2, h / 2 + 8);
    });
  }
  // 符纸：黄纸朱框，竖写「敕令」，下接曲折符脚
  function spTalismanTex() {
    return spCanvasTex('talisman', 64, 160, (g, w, h) => {
      g.fillStyle = '#f2df9a'; g.fillRect(4, 2, w - 8, h - 4);
      g.strokeStyle = '#c3261c'; g.lineWidth = 3; g.strokeRect(9, 7, w - 18, h - 14);
      g.fillStyle = '#c3261c'; g.font = '700 30px ' + SP_FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('敕', w / 2, 32); g.fillText('令', w / 2, 68);
      g.lineWidth = 3.5; g.lineJoin = 'round'; g.beginPath(); g.moveTo(w / 2, 90);
      for (let i = 0; i < 6; i++) g.lineTo(w / 2 + (i % 2 ? 10 : -10), 96 + i * 9);
      g.stroke();
    });
  }
  // 漩涡：三条渐粗的螺旋臂
  function spSwirlTex() {
    return spCanvasTex('swirl', 256, 256, (g, w) => {
      const c = w / 2;
      g.strokeStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = 6; g.lineCap = 'round';
      for (let arm = 0; arm < 3; arm++) {
        for (let i = 0; i < 48; i++) {
          const t0 = i / 48, t1 = (i + 1) / 48;
          const p = t => { const a = arm * 2.094 + t * 5.2, r = 10 + t * 112; return [c + Math.cos(a) * r, c + Math.sin(a) * r]; };
          const [x0, y0] = p(t0), [x1, y1] = p(t1);
          g.lineWidth = 2 + t0 * 9; g.globalAlpha = 0.35 + t0 * 0.65;
          g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
        }
      }
    });
  }
  // 风痕：两端透明、中段明亮的细长光带
  function spStreakTex() {
    return spCanvasTex('streak', 128, 16, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 3, w, h - 6);
    });
  }
  // 符阵：同心圆 + 八卦短划 + 星形
  function spCircleTex() {
    return spCanvasTex('circle', 512, 512, (g, w) => {
      const c = w / 2;
      g.strokeStyle = '#fff'; g.fillStyle = '#fff';
      g.shadowColor = '#fff'; g.shadowBlur = 8;
      const ring = (r, lw) => { g.lineWidth = lw; g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.stroke(); };
      ring(240, 6); ring(222, 2.5); ring(150, 4); ring(92, 2.5);
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2;
        for (let k = 0; k < 3; k++) {
          const r0 = 168 + k * 16, broken = ((i >> k) & 1) === 1;
          const half = broken ? 0.07 : 0.16;
          g.lineWidth = 7;
          g.beginPath(); g.arc(c, c, r0, a - 0.16, a - 0.16 + (broken ? half : half * 2)); g.stroke();
          if (broken) { g.beginPath(); g.arc(c, c, r0, a + 0.16 - half, a + 0.16); g.stroke(); }
        }
      }
      g.lineWidth = 3;
      g.beginPath();
      for (let i = 0; i <= 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 4 / 5; const x = c + Math.cos(a) * 140, y = c + Math.sin(a) * 140; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke();
    });
  }
  // 花瓣（点精灵）
  function spPetalTex() {
    return spCanvasTex('petal', 64, 64, (g) => {
      g.fillStyle = '#fff';
      g.beginPath();
      g.moveTo(32, 6);
      g.bezierCurveTo(56, 18, 54, 46, 32, 58);
      g.bezierCurveTo(10, 46, 8, 18, 32, 6);
      g.fill();
      g.globalCompositeOperation = 'destination-out';
      g.beginPath(); g.moveTo(32, 4); g.lineTo(27, 14); g.lineTo(37, 14); g.fill();
    });
  }
  // 十字光（治愈）
  function spPlusTex() {
    return spCanvasTex('plus', 64, 64, (g) => {
      const grd = g.createRadialGradient(32, 32, 2, 32, 32, 30);
      grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(26, 6, 12, 52); g.fillRect(6, 26, 52, 12);
    });
  }

  const SP_RIBBON_VS = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  // 弧光：月牙形刀光（两端尖、中段厚），外缘白热；uSoft > 0 时为柔和的外层辉光
  const SP_ARC_FS = `
uniform vec3 uColor; uniform float uHead; uniform float uLen; uniform float uOpacity; uniform float uSoft;
varying vec2 vUv;
void main() {
  float d = uHead - vUv.x;
  if (d < 0.0 || d > uLen) discard;
  float rel = 1.0 - d / uLen;
  float th = pow(sin(rel * 3.14159), 0.75) * 0.92;
  float y = vUv.y;
  float e = 0.04 + uSoft * 0.35;
  float inside = smoothstep(1.0 - th - e, 1.0 - th + e * 0.5, y) * smoothstep(1.0, 1.0 - e - 0.02, y);
  float hot = smoothstep(1.0 - th * 0.4, 1.0, y) * (1.0 - uSoft);
  float a = inside * uOpacity * (0.6 + 0.4 * rel);
  gl_FragColor = vec4(mix(uColor, vec3(1.0), hot * 0.9), a);
}`;
  // 闪电 / 拖尾：横向高斯，芯白
  const SP_BOLT_FS = `
uniform vec3 uColor; uniform float uOpacity;
varying vec2 vUv;
void main() {
  float x = (vUv.y - 0.5) * 2.0;
  float core = exp(-x * x * 26.0);
  float glow = exp(-x * x * 3.0) * 0.55;
  float along = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
  float a = (core + glow) * uOpacity * mix(0.6, 1.0, along);
  gl_FragColor = vec4(mix(uColor, vec3(1.0), core), a);
}`;
  // 光柱：自下而上渐隐，螺旋条纹流动
  const SP_PILLAR_FS = `
uniform vec3 uColor; uniform float uOpacity; uniform float uTime;
varying vec2 vUv;
void main() {
  float fade = pow(1.0 - vUv.y, 1.5) * smoothstep(0.0, 0.05, vUv.y);
  float st = 0.6 + 0.4 * sin(vUv.x * 6.2831 * 5.0 + vUv.y * 9.0 - uTime * 7.0);
  float a = fade * st * uOpacity;
  gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.45 * fade), a);
}`;
  // 水墙：浪身半透明、浪尖泛白
  const SP_WAVE_FS = `
uniform vec3 uColor; uniform float uOpacity; uniform float uTime;
varying vec2 vUv;
void main() {
  float y = vUv.y + 0.06 * sin(vUv.x * 40.0 + uTime * 9.0);
  float crest = smoothstep(0.62, 0.9, y) * (1.0 - smoothstep(0.93, 1.0, y));
  float body = smoothstep(0.0, 0.2, y) * (1.0 - smoothstep(0.85, 1.0, y)) * (0.55 + 0.25 * sin(vUv.x * 70.0 - uTime * 6.0));
  float edge = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159);
  float a = (body * 0.85 + crest) * edge * uOpacity;
  gl_FragColor = vec4(mix(uColor, vec3(1.0), crest * 0.85), a);
}`;
  // 护盾：菲涅耳边缘 + 上升扫描环 + 六角网格
  const SP_DOME_VS = `
varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vP = position;
  gl_Position = projectionMatrix * mv;
}`;
  const SP_DOME_FS = `
uniform vec3 uColor; uniform float uOpacity; uniform float uScan;
varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main() {
  float f = pow(1.0 - abs(dot(vN, vV)), 2.0);
  float band = exp(-pow((vP.y - uScan) * 10.0, 2.0));
  float ang = atan(vP.z, vP.x) * 6.0 / 3.14159;
  float lat = vP.y * 9.0;
  float hex = max(smoothstep(0.86, 1.0, abs(fract(ang + floor(lat) * 0.5) * 2.0 - 1.0)), smoothstep(0.82, 1.0, abs(fract(lat) * 2.0 - 1.0)));
  float a = (0.08 + f * 0.85 + band * 0.9 + hex * 0.22 * (0.4 + f)) * uOpacity;
  gl_FragColor = vec4(mix(uColor, vec3(1.0), clamp(band * 0.7 + f * 0.3, 0.0, 1.0)), a);
}`;

  // normal = true 时用普通混合：白天明亮的草地上，纯叠加的光会被洗成一片白，实色笔触才看得清
  function spShader(fs, color, extra, vs, normal) {
    const uniforms = Object.assign({ uColor: { value: color.clone() }, uOpacity: { value: 1 }, uTime: { value: 0 } }, extra || {});
    return new THREE.ShaderMaterial({
      uniforms, vertexShader: vs || SP_RIBBON_VS, fragmentShader: fs,
      transparent: true, depthWrite: false, blending: normal ? THREE.NormalBlending : THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    });
  }
  // 弧形带（局部 XY 平面，法线 +z；uv.x 沿弧 0..1，uv.y 内缘 0 → 外缘 1）
  function spArcGeometry(radius, width, start, sweep, segs) {
    const n = segs || 40;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, a = start + sweep * t;
      const ca = Math.cos(a), sa = Math.sin(a);
      const r0 = radius - width * 0.5, r1 = radius + width * 0.5;
      pos.push(ca * r0, sa * r0, 0, ca * r1, sa * r1, 0);
      uv.push(t, 0, t, 1);
      if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }
  // 竖直的弧形墙（局部 XZ 平面上的弧向上拉伸；uv.x 沿弧，uv.y 自下而上）
  function spWallGeometry(radius, height, start, sweep, segs) {
    const n = segs || 40;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, a = start + sweep * t;
      const x = Math.cos(a) * radius, z = Math.sin(a) * radius;
      pos.push(x, 0, z, x, height, z);
      uv.push(t, 0, t, 1);
      if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }
  // 沿折线的带子，朝向镜头（uv.x 沿线，uv.y 横向）
  function spRibbonGeometry(points, width, taper) {
    const cam = SG.Gfx && SG.Gfx.camera ? SG.Gfx.camera.position : new THREE.Vector3(0, 40, 40);
    const pos = [], uv = [], idx = [];
    let len = 0;
    const L = [0];
    for (let i = 1; i < points.length; i++) { len += points[i].distanceTo(points[i - 1]); L.push(len); }
    const tan = new THREE.Vector3(), view = new THREE.Vector3(), side = new THREE.Vector3();
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      tan.subVectors(points[Math.min(points.length - 1, i + 1)], points[Math.max(0, i - 1)]).normalize();
      view.subVectors(cam, p).normalize();
      side.crossVectors(tan, view).normalize().multiplyScalar(width * 0.5 * (taper ? taper(points.length > 1 ? i / (points.length - 1) : 1) : 1));
      pos.push(p.x - side.x, p.y - side.y, p.z - side.z, p.x + side.x, p.y + side.y, p.z + side.z);
      const t = len > 0 ? L[i] / len : 0;
      uv.push(t, 0, t, 1);
      if (i < points.length - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }
  function spEase(t) { t = M.clamp01(t); return 1 - Math.pow(1 - t, 3); }
  function spBezier(a, b, c, t) {
    const u = 1 - t;
    return new THREE.Vector3(u * u * a.x + 2 * u * t * b.x + t * t * c.x, u * u * a.y + 2 * u * t * b.y + t * t * c.y, u * u * a.z + 2 * u * t * b.z + t * t * c.z);
  }
  function spInjectStyle() {
    if (typeof document === 'undefined' || document.getElementById('sg-spfx-style')) return;
    const s = document.createElement('style');
    s.id = 'sg-spfx-style';
    s.textContent = `
.sg-spfx-flash{position:fixed;inset:0;z-index:5;pointer-events:none;opacity:0;}
.sg-uinfo .sg-spbs{position:absolute;right:-.45em;top:-.62em;display:flex;gap:.12em;pointer-events:none;}
.sg-uinfo .sg-spb{display:block;padding:0 .26em;border-radius:.3em;font-size:.7em;line-height:1.35;font-weight:700;
  color:#f6ecd6;text-shadow:none;box-shadow:0 0 .35em rgba(0,0,0,.55);}
`;
    (document.head || document.documentElement).appendChild(s);
  }

  // ---------------------------------------------------- UnitVisual：加成显示 --
  const SP_BUFF = {      // 加成种类 → 名牌小字与光环颜色
    def: { ch: '守', col: '#8cc8ff' }, atk: { ch: '攻', col: '#ffcf5a' }, dot: { ch: '毒', col: '#9be06a' }, move: { ch: '疾', col: '#7affd9' },
  };
  function spBuffKinds(u) {
    const out = [];
    for (const m of u.mods || []) {
      if (m.dot > 0 && out.indexOf('dot') < 0) out.push('dot');
      if ((m.def > 1 || m.counter > 1) && out.indexOf('def') < 0) out.push('def');
      if (m.atk > 1 && out.indexOf('atk') < 0) out.push('atk');
      if (m.move > 0 && out.indexOf('move') < 0) out.push('move');
    }
    return out;
  }
  UnitVisual.prototype._spRefresh = function () {
    const u = this.u;
    const kinds = u.alive ? spBuffKinds(u) : [];
    const key = kinds.join(',');
    if (key === (this._spKey || '')) return;
    this._spKey = key;
    if (this.info) {
      spInjectStyle();
      const I = this.info;
      if (!I.spb) { I.spb = document.createElement('span'); I.spb.className = 'sg-spbs'; I.card.appendChild(I.spb); }
      I.spb.innerHTML = kinds.map(k => '<span class="sg-spb" style="background:' + SP_BUFF[k].col + '">' + SP_BUFF[k].ch + '</span>').join('');
      I.spb.style.display = kinds.length ? '' : 'none';
    }
    if (this.buffRing) {
      this.group.remove(this.buffRing);
      this.buffRing.material.dispose();
      this.buffRing = null;
    }
    if (kinds.length) {
      const col = new THREE.Color(SP_BUFF[kinds[0]].col);
      const ring = SG.Gfx.mesh(flatDisc(1.05), SG.Gfx.unlit(col, SG.Gfx.ringTexture, 0.85), { castShadow: false, receiveShadow: false });
      ring.position.y = 0.07;
      ring.renderOrder = 3;
      this.group.add(ring);
      this.buffRing = ring;
    }
  };
  UnitVisual.prototype._spUpdate = function (dt, time) {
    if (this.buffRing) {
      this.buffRing.rotation.y += 60 * M.deg2rad * dt;
      const s = 1 + Math.sin(time * 3 + this.heatSeed) * 0.05;
      this.buffRing.scale.set(s, 1, s);
    }
    // 必杀技的着色光（金光、护盾等）：1 → 0 渐退，盖过受击闪白
    if (this.spTint > 0) {
      this.spTint = Math.max(0, this.spTint - dt * 1.1);
      const k = M.smoothStep(0, 1, this.spTint) * 0.6;
      const fc = this.material.flashColor;
      if (k > this.material.flash && fc && fc.isColor && this.spTintColor) { fc.copy(this.spTintColor); this.material.flash = k; }
    }
  };
  UnitVisual.prototype.tint = function (cssColor, k) {
    this.spTintColor = parseColor(cssColor).color;
    this.spTint = k === undefined ? 1 : k;
  };
  UnitVisual.prototype._spDispose = function () {
    if (this.buffRing) { this.buffRing.material.dispose(); this.buffRing = null; }
  };

  // ---------------------------------------------------- BattleView：工具 --
  const BV = BattleView.prototype;
  BV._spAdd = function (obj, order) {
    if (order !== undefined) obj.renderOrder = order;
    this.group.add(obj);
    this.temp.push(obj);
    return obj;
  };
  BV._spFree = function (obj) {
    if (!obj) return;
    if (obj.parent) obj.parent.remove(obj);
    const i = this.temp.indexOf(obj);
    if (i >= 0) this.temp.splice(i, 1);
    if (obj.geometry && !obj.userData.keepGeo && !discCacheHas(obj.geometry)) obj.geometry.dispose();
    if (obj.material && !obj.userData.keepMat) obj.material.dispose();
  };
  // 按帧推进（与 _loop 相同，但保证最后一帧 fn(1)）
  BV._spAnim = async function (seconds, fn) {
    await this._loop(seconds, fn);
    if (!this.disposed) fn(1);
  };
  BV._spPos = function (u, y) {
    const v = this.vis(u);
    const p = v ? v.pos.clone() : this.tile(u.x, u.y);
    if (y) p.y += y;
    return p;
  };
  BV._spColor = function (c) { return parseColor(c).color; };
  // 镜头震动（在 update 里叠加到相机位置上；相机由 CameraRig 每帧重新摆位）
  BV._spShake = function (amp, dur) {
    if (!this._shk || this._shk.amp * (1 - this._shk.t / this._shk.dur) < amp) this._shk = { amp, dur, t: 0 };
  };
  // 全屏闪光（画布之上、界面之下）
  BV._spFlash = function (cssColor, alpha, dur) {
    if (typeof document === 'undefined') return;
    spInjectStyle();
    if (!this._flashEl) {
      this._flashEl = document.createElement('div');
      this._flashEl.className = 'sg-spfx-flash';
      document.body.appendChild(this._flashEl);
    }
    const el = this._flashEl;
    el.style.background = cssColor;
    if (el.animate) el.animate([{ opacity: alpha }, { opacity: 0 }], { duration: (dur || 0.3) * 1000, easing: 'ease-out' });
  };
  // 场景压暗（雷击、暗杀）：hold 秒后恢复
  BV._spDim = function (alpha, hold) {
    if (typeof document === 'undefined') return;
    spInjectStyle();
    if (!this._dimEl) {
      this._dimEl = document.createElement('div');
      this._dimEl.className = 'sg-spfx-flash';
      this._dimEl.style.background = 'radial-gradient(ellipse at 50% 45%, rgba(10,12,30,.55), rgba(4,4,12,.92))';
      document.body.appendChild(this._dimEl);
    }
    const el = this._dimEl;
    if (el.animate) el.animate([{ opacity: 0 }, { opacity: alpha, offset: 0.15 }, { opacity: alpha, offset: 0.8 }, { opacity: 0 }], { duration: (hold || 1) * 1000, easing: 'ease-in-out' });
  };
  // 点光源一闪（借用空闲的火光灯；没有空闲的就不闪）
  BV._spLight = function (pos, cssColor, peak, dur) {
    const l = this.lights.find(x => !x.userData.busy);
    if (!l) return;
    l.userData.busy = true;
    const token = l.userData.token = {};
    const old = l.color.clone();
    l.color.copy(this._spColor(cssColor));
    l.position.copy(pos);
    l.userData.base = peak;
    l.userData.cur = peak;
    setTimeout(() => {
      if (l.userData.token !== token) return;
      l.userData.busy = false;
      l.color.copy(old);          // 立即还原颜色：随后若被火计借用，火光仍是橙色
    }, (dur || 0.3) * 1000);
  };
  BV._spGlyph = function (pos, ch, cssColor, size) {
    if (typeof document === 'undefined' || !ch) return;
    const col = this._spColor(cssColor);
    const s = (size || 3.4) * 0.56;
    pos = pos.clone();
    pos.y += 0.9;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: spGlyphGlowTex(ch), color: col, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, fog: false }));
    const ink = new THREE.Sprite(new THREE.SpriteMaterial({ map: spGlyphTex(ch), color: SG.Gfx.shade(col, 0.35), transparent: true, depthTest: false, depthWrite: false, fog: false }));
    glow.position.copy(pos); ink.position.copy(pos);
    this._spAdd(glow, 30); this._spAdd(ink, 31);
    // 目标在棋盘上方几排时，字的上沿可能出画：每帧把字的上沿投影到屏幕，超出 y≈0.86（NDC）就整体下移
    // （镜头此时仍在缓动对焦，故逐帧检查；只下移不回弹，最低不压到目标头顶以下）
    const cam = SG.Gfx && SG.Gfx.camera;
    const tmp = new THREE.Vector3(), up = new THREE.Vector3(), fwd = new THREE.Vector3();
    const minY = pos.y - 2.3;
    let drop = 0;
    const fit = (y, sc) => {
      if (!cam || !cam.isPerspectiveCamera) return 0;
      cam.updateMatrixWorld();
      up.set(0, 1, 0).applyQuaternion(cam.quaternion);
      fwd.set(0, 0, -1).applyQuaternion(cam.quaternion);
      tmp.set(pos.x, y, pos.z).addScaledVector(up, sc * 0.42);
      const depth = tmp.clone().sub(cam.position).dot(fwd);
      if (depth <= 0.1) return 0;
      const over = tmp.project(cam).y - 0.86;
      if (over <= 0 || up.y < 0.2) return 0;
      return over * depth * Math.tan(cam.fov * Math.PI / 360) / up.y;
    };
    this._spAnim(1.0, t => {
      const pop = t < 0.14 ? 1.5 - 0.5 * spEase(t / 0.14) : 1 + (t - 0.14) * 0.12;
      glow.scale.set(s * pop * 1.15, s * pop * 1.15, 1); ink.scale.set(s * pop, s * pop, 1);
      const a = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
      ink.material.opacity = a * 0.95; glow.material.opacity = a * 0.55 * (t < 0.14 ? 1 : 0.6);
      const y0 = pos.y + t * 0.5;
      drop = Math.min(drop + fit(y0 - drop, s * pop), y0 - minY);
      glow.position.y = ink.position.y = y0 - drop;
    }).then(() => { this._spFree(glow); this._spFree(ink); });
  };
  // 地面光环：r0 → r1 扩散并淡出
  BV._spRing = function (pos, cssColor, r0, r1, dur, opts) {
    const o = opts || {};
    const col = this._spColor(cssColor);
    const ring = SG.Gfx.mesh(flatDisc(1), o.additive ? SG.Gfx.additive(col) : SG.Gfx.unlit(col, o.tex || SG.Gfx.ringTexture, 1), { castShadow: false, receiveShadow: false });
    // normal：普通混合（深色 / 冷色的符阵在明亮草地上保持本色），否则叠加发光
    ring.material.blending = o.normal ? THREE.NormalBlending : THREE.AdditiveBlending;
    ring.position.copy(pos);
    ring.position.y += o.y === undefined ? 0.12 : o.y;
    if (o.vertical) { ring.rotation.x = Math.PI / 2 - 0.85; }
    this._spAdd(ring, 6);
    return this._spAnim(dur || 0.5, t => {
      const k = spEase(t);
      const r = r0 + (r1 - r0) * k;
      ring.scale.set(r, 1, r);
      if (o.spin) ring.rotation.y = t * o.spin;
      ring.material.opacity = (o.alpha === undefined ? 1 : o.alpha) * (1 - Math.pow(t, o.hold ? 3 : 1.4));
    }).then(() => this._spFree(ring));
  };
  // 斩击弧光：在 pos 处、绕镜头方向的平面内扫过（tilt 为弧面倾角，弧度）
  BV._spArc = function (pos, cssColor, o) {
    o = o || {};
    const col = this._spColor(cssColor);
    const r = o.radius || 1.4, w = o.width || 0.5, st = o.start === undefined ? -0.4 : o.start, sw = o.sweep || 2.6;
    // 实色刀光（普通混合）+ 外层叠加辉光
    const mat = spShader(SP_ARC_FS, col, { uHead: { value: 0 }, uLen: { value: o.len || 0.75 }, uSoft: { value: 0 } }, null, !o.glowOnly);
    const m = new THREE.Mesh(spArcGeometry(r, w, st, sw, 48), mat);
    // 外层：深色墨晕（普通混合）——明亮的草地上也能衬出刀光；glowOnly 时改为叠加辉光
    const gmat = o.glowOnly ? spShader(SP_ARC_FS, SG.Gfx.shade(col, 0.25), { uHead: { value: 0 }, uLen: { value: o.len || 0.75 }, uSoft: { value: 1 } })
      : spShader(SP_ARC_FS, SG.Gfx.shade(col, -0.62), { uHead: { value: 0 }, uLen: { value: o.len || 0.75 }, uSoft: { value: 1 } }, null, true);
    const gm = new THREE.Mesh(spArcGeometry(r + w * 0.3, w * 1.9, st, sw, 48), gmat);
    const cam = SG.Gfx.camera;
    for (const x of [m, gm]) {
      x.position.copy(pos);
      if (o.flat) { x.rotation.x = -Math.PI / 2; x.rotation.z = o.tilt || 0; }
      else {
        if (cam) x.lookAt(cam.position);
        x.rotateZ(o.tilt || 0);
        if (o.lean) x.rotateX(o.lean);
      }
    }
    // mid：把弧心挪开，使半径为 mid 的弧的中点正好落在 pos 上（同一 mid 的几道弧同心 → 平行的爪痕）
    if (o.mid) {
      const ma = st + sw / 2;
      const off = new THREE.Vector3(Math.cos(ma) * o.mid, Math.sin(ma) * o.mid, 0).applyQuaternion(m.quaternion);
      m.position.sub(off); gm.position.sub(off);
    }
    // 刀光压在部队之上（不做深度测试），像画面上的一笔
    mat.depthTest = gmat.depthTest = false;
    this._spAdd(gm, 32);
    this._spAdd(m, 33);
    const dur = o.dur || 0.42;
    // stay：笔画画完后整道留在原处再淡出（爪痕）；否则刀光如彗星般扫过
    const draw = o.stay ? 0.3 : 0.55;
    return this._spAnim(dur, t => {
      const head = o.stay ? Math.min(1, t / draw) * Math.max(1, mat.uniforms.uLen.value) : Math.min(1, t / draw) * (1 + mat.uniforms.uLen.value);
      mat.uniforms.uHead.value = head;
      gmat.uniforms.uHead.value = head;
      const a = t < draw ? 1 : 1 - Math.pow((t - draw) / (1 - draw), o.stay ? 2 : 1);
      mat.uniforms.uOpacity.value = a;
      gmat.uniforms.uOpacity.value = a * (o.glowOnly ? 0.55 : 0.42);
      if (o.grow) { const s = 1 + t * o.grow; m.scale.set(s, s, s); gm.scale.set(s, s, s); }
    }).then(() => { this._spFree(m); this._spFree(gm); });
  };
  // 闪电：从 a 到 b 的折线（每 0.06 秒重新生成一次形状）
  BV._spBolt = function (a, b, cssColor, dur, width) {
    const col = this._spColor(cssColor);
    const mat = spShader(SP_BOLT_FS, col);
    const mk = () => {
      const pts = [a.clone()];
      const n = 12;
      const dir = b.clone().sub(a);
      const perp = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
      for (let i = 1; i < n; i++) {
        const t = i / n;
        const p = a.clone().lerp(b, t);
        const j = (1 - Math.abs(t - 0.5) * 1.2) * 0.9;
        p.addScaledVector(perp, (Math.random() - 0.5) * j);
        p.x += (Math.random() - 0.5) * 0.25 * j; p.z += (Math.random() - 0.5) * 0.25 * j;
        pts.push(p);
      }
      pts.push(b.clone());
      return spRibbonGeometry(pts, width || 0.55);
    };
    const m = new THREE.Mesh(mk(), mat);
    this._spAdd(m, 26);
    let lastSwap = 0;
    return this._spAnim(dur || 0.32, t => {
      if (t - lastSwap > 0.18) { lastSwap = t; const old = m.geometry; m.geometry = mk(); old.dispose(); }
      mat.uniforms.uOpacity.value = (t < 0.15 ? 1.4 : 1 - (t - 0.15) / 0.85) * (0.75 + Math.random() * 0.5);
    }).then(() => this._spFree(m));
  };
  // 光柱
  BV._spPillar = function (pos, cssColor, r, h, dur, alpha) {
    const col = this._spColor(cssColor);
    const g = new THREE.CylinderGeometry(r, r * 1.15, h, 28, 1, true);
    g.translate(0, h / 2, 0);
    const mat = spShader(SP_PILLAR_FS, col);
    const m = new THREE.Mesh(g, mat);
    m.position.copy(pos);
    this._spAdd(m, 22);
    const a0 = alpha === undefined ? 1 : alpha;
    return this._spAnim(dur || 1, t => {
      mat.uniforms.uTime.value = t * (dur || 1);
      const k = t < 0.2 ? spEase(t / 0.2) : 1;
      m.scale.set(0.4 + 0.6 * k + t * 0.15, k, 0.4 + 0.6 * k + t * 0.15);
      mat.uniforms.uOpacity.value = a0 * (t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35);
    }).then(() => this._spFree(m));
  };
  // 残影（共享部队网格，只建一个叠加材质）
  BV._spGhost = function (v, cssColor, life, alpha) {
    if (!v) return;
    const mat = new THREE.MeshBasicMaterial({ color: this._spColor(cssColor), transparent: true, opacity: alpha || 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const own = !v._mesh;   // 第三版：人物模型的残影为当前姿势的烘焙几何体（随残影释放）
    const m = new THREE.Mesh(own ? v.ghostGeometry() : v._mesh.geometry, mat);
    m.userData.keepGeo = !own;
    m.position.copy(v.group.position);
    m.rotation.copy(v.group.rotation);
    this._spAdd(m, 9);
    const a0 = mat.opacity;
    this._spAnim(life || 0.4, t => { mat.opacity = a0 * (1 - t); }).then(() => this._spFree(m));
  };
  // 沿路径移动的发射头：path(t) → 位置；每帧在头部喷粒子
  BV._spTrail = function (path, dur, perFrame, o) {
    const pool = o.pool || this.glow;
    return this._spAnim(dur, t => {
      const p = path(o.linear ? t : spEase(t));
      this._emit(pool, p, perFrame, o);
      if (o.head) this._emit(this.glow, p, 1, { color: o.headColor || o.color, alpha: 0.9, life: 0.12, speed: 0, size: o.head, sizeEnd: 0.6, gravity: 0, radius: 0.02 });
    });
  };
  // 地面范围格子发光
  BV._spTiles = function (tiles, cssColor, dur, alpha) {
    if (!tiles || !tiles.length) return Promise.resolve();
    const col = this._spColor(cssColor);
    const mat = SG.Gfx.unlit(col, tileTexture(), 0);
    mat.blending = THREE.AdditiveBlending;
    const ms = [];
    for (const t of tiles) {
      if (!this._inBounds(t.x, t.y)) continue;
      // 贴合地形的格子网格（与 highlight 相同，缓存共用）：山坡、山丘上的光不再一半埋进地里
      const m = new THREE.Mesh(this._hlGeoAt ? this._hlGeoAt(t.x, t.y) : this.hlGeo, mat);
      m.userData.keepGeo = true; m.userData.keepMat = true;
      m.position.copy(this.tile(t.x, t.y)); m.position.y += 0.03;
      this._spAdd(m, 5);
      ms.push(m);
    }
    const a0 = alpha === undefined ? 0.7 : alpha;
    return this._spAnim(dur || 1, t => { mat.opacity = a0 * (t < 0.15 ? t / 0.15 : t > 0.7 ? (1 - t) / 0.3 : 1); })
      .then(() => { for (const m of ms) this._spFree(m); mat.dispose(); });
  };
  BV._spSparks = function (pos, cssColor, n, speed, size) {
    const col = this._spColor(cssColor);
    this._emit(this.glow, pos, n || 24, { color: col, color2: C(1, 1, 1), mix: 0.35, colorEnd: SG.Gfx.shade(col, -0.2), alpha: 1, life: 0.6, speed: speed || 4, size: size || 0.2, sizeEnd: 0.2, gravity: 0.7, radius: 0.25, lifeVar: 0.4, speedVar: 0.5 });
    this._emit(this.glow, pos, 2, { color: col, alpha: 0.9, life: 0.22, speed: 0, size: 2.2, sizeEnd: 0.4, gravity: 0, radius: 0.05 });
  };
  BV._spDust = function (pos, n, speed, col) {
    this._emit(this.dust, pos, n || 12, {
      color: col || C(0.62, 0.56, 0.45), alpha: 0.5, life: 0.9, speed: speed || 2.2, size: 0.7, sizeEnd: 2.2, gravity: 0.05, radius: 0.4,
      lifeVar: 0.3, drag: 2.2, fadeIn: 0.05,
    });
  };
  BV._spUpdate = function (dt) {
    if (this._petals) this._petals.update(dt, this._pointScale());
    const cam = SG.Gfx && SG.Gfx.camera;
    if (!cam) return;
    // 上一帧的震动偏移若没被相机控制器覆盖，先撤回，避免累积
    if (this._shkLast && cam.position.equals(this._shkLast.pos)) cam.position.sub(this._shkLast.off);
    this._shkLast = null;
    const s = this._shk;
    if (s) {
      s.t += dt;
      if (s.t >= s.dur) { this._shk = null; return; }
      const k = s.amp * Math.pow(1 - s.t / s.dur, 2);
      const tt = this.time;
      const off = new THREE.Vector3(Math.sin(tt * 61) * k, Math.sin(tt * 47 + 1.3) * k * 0.6, Math.cos(tt * 53) * k);
      cam.position.add(off);
      this._shkLast = { pos: cam.position.clone(), off };
    }
  };
  BV._spPetalPool = function () {
    if (!this._petals) {
      this._petals = new ParticlePool(500, THREE.NormalBlending, 1.0, 16, spPetalTex());
      this.group.add(this._petals.points);
    }
    return this._petals;
  };

  // ---------------------------------------------------- 必杀技特效：入口 --
  BV.specialFx = async function (u, targets, fx, info) {
    if (this.disposed) return;
    info = info || {};
    const style = typeof fx === 'string' ? fx : (fx && fx.style) || (info.sp && info.sp.fx) || 'slash';
    const color = (fx && typeof fx === 'object' && fx.color) || info.color || (info.sp && info.sp.color) || '#ffd36b';
    const res = info.res || null;
    targets = (targets || []).filter(Boolean);
    const hits = res ? res.hits : [];
    const ctx = {
      u, v: this.vis(u), style, color, res, info, targets,
      target: info.target || targets[0] || u,
      hits,
      hit: i => { if (typeof info.onHit === 'function') { try { info.onHit(i); } catch (e) { console.error(e); } } },
      hitUnit: x => { for (let i = 0; i < hits.length; i++) if (hits[i].unit === x) ctx.hit(i); },
      hitAll: () => { for (let i = 0; i < hits.length; i++) ctx.hit(i); },
      glyph: SP_GLYPH[style] || '斩',
    };
    if (res && res.kind === 'rally' && style === 'aura') ctx.glyph = '励';
    if (res && res.kind === 'command' && style === 'aura') ctx.glyph = '令';
    const fn = this['_sp_' + style] || this._sp_slash;
    if (ctx.v && ctx.v.act) ctx.v.act('special');   // 第三版：施展者的必杀动作
    try { await fn.call(this, ctx); }
    catch (e) { console.error(e); }
    finally {
      // 位移收尾：突击者与被击退者落到模型所在的格子
      if (res && !this.disposed) {
        const fixPos = x => { const v = this.vis(x); if (v) { v.pos.copy(this.tile(x.x, x.y)); } };
        if (res.moved) fixPos(u);
        for (const p of res.pushed || []) fixPos(p.unit);
      }
    }
  };

  // 受击的通用表现：闪白、火花、轻微震动
  BV._spImpact = function (x, cssColor, big) {
    const v = this.vis(x);
    if (v) v.flashHit();
    const p = this._spPos(x, 0.7);
    this._spSparks(p, cssColor, big ? 34 : 20, big ? 5 : 3.5, big ? 0.26 : 0.2);
    if (big) this._spDust(this._spPos(x, 0.2), 10, 2.6);
  };
  // 施展者的蓄势：脚下光环收缩 + 光点向内聚集
  BV._spCharge = async function (ctx, dur) {
    const p = this._spPos(ctx.u);
    const col = this._spColor(ctx.color);
    if (ctx.v) ctx.v.tint(ctx.color, 0.9);
    this._spRing(p, ctx.color, 2.4, 0.6, dur || 0.3, { alpha: 0.9 });
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * Math.PI * 2, r = 1.6 + Math.random() * 0.8;
      const sp = 1 / (dur || 0.3);
      this.glow.add({
        x: p.x + Math.cos(a) * r, y: p.y + 0.3 + Math.random() * 1.2, z: p.z + Math.sin(a) * r,
        vx: -Math.cos(a) * r * sp, vy: 0.2, vz: -Math.sin(a) * r * sp, age: 0, life: dur || 0.3,
        r: col.r, g: col.g, b: col.b, r1: 1, g1: 1, b1: 1, a: 1, size: 0.22, sizeEnd: 0.5, grav: 0, drag: 0, fadeIn: 0.2, ac: 1,
      });
    }
    await this._sleep(dur || 0.3);
  };
  // 冲向目标再回位（返回命中时刻的 Promise）
  BV._spLunge = async function (ctx, k, dur) {
    const v = ctx.v;
    if (!v || !ctx.target || ctx.target === ctx.u) return;
    const from = v.pos.clone(), to = this._spPos(ctx.target);
    v.face(to.clone().sub(from));
    if (v.act) v.act('attack');
    await this._spAnim(dur || 0.16, t => { v.pos.lerpVectors(from, to, spEase(t) * (k || 0.45)); });
    this._spAnim(0.22, t => { v.pos.lerpVectors(from, to, (1 - t) * (k || 0.45)); }).then(() => v.pos.copy(from));
  };

  // ---- slash 斩击弧光（单体重击）：两道交叉的巨大刀痕（十字斩）留在敌阵上，随后崩散 ----
  BV._sp_slash = async function (ctx) {
    const t = ctx.target;
    await this._spCharge(ctx, 0.22);
    await this._spLunge(ctx, 0.5, 0.14);
    const p = this._spPos(t, 0.9);
    const R = 2.3, sw = 1.25, st = Math.PI / 2 - sw / 2;
    sfx('hit', 0.9);
    this._spArc(p, ctx.color, { radius: R, width: 0.6, start: st, sweep: sw, tilt: -0.85, mid: R, dur: 0.62, len: 1, stay: true });
    this._spArc(p, '#ffffff', { radius: R + 0.1, width: 0.16, start: st, sweep: sw, tilt: -0.85, mid: R, dur: 0.45, len: 1, stay: true });
    this._spImpact(t, ctx.color, false);
    await this._sleep(0.12);
    sfx('hit', 1);
    this._spArc(p, ctx.color, { radius: R, width: 0.6, start: st, sweep: sw, tilt: 0.85, mid: R, dur: 0.6, len: 1, stay: true });
    this._spArc(p, '#ffffff', { radius: R + 0.1, width: 0.16, start: st, sweep: sw, tilt: 0.85, mid: R, dur: 0.43, len: 1, stay: true });
    await this._sleep(0.06);
    this._spImpact(t, ctx.color, true);
    this._spRing(this._spPos(t), ctx.color, 0.4, 2.8, 0.5);
    this._spRing(this._spPos(t), '#ffffff', 0.3, 1.6, 0.3);
    this._spLight(p, ctx.color, 7, 0.3);
    this._spShake(0.26, 0.32);
    this._spFlash('rgba(255,255,255,1)', 0.2, 0.18);
    ctx.hitAll();
    // 刀痕崩散成碎光
    this._emit(this.glow, p, 26, { color: this._spColor(ctx.color), color2: C(1, 1, 1), mix: 0.5, alpha: 1, life: 0.5, speed: 4.5, size: 0.18, sizeEnd: 0.05, gravity: 0.4, radius: 0.6, speedVar: 0.5 });
    this._spGlyph(this._spPos(t, 3.0), ctx.glyph, ctx.color);
    await this._sleep(0.55);
  };

  // ---- dragon 青龙：盘旋的龙气自施展者升起扑向敌军，再一记巨大的弧光 ----
  BV._sp_dragon = async function (ctx) {
    const t = ctx.target;
    const col = this._spColor(ctx.color);
    const a = this._spPos(ctx.u, 0.4), b = this._spPos(t, 1.0);
    if (ctx.v) ctx.v.tint(ctx.color, 1);
    this._spRing(this._spPos(ctx.u), ctx.color, 0.5, 2.4, 0.5);
    this._spPillar(this._spPos(ctx.u), ctx.color, 0.7, 4.5, 0.9, 0.55);
    sfx('magic', 0.5);
    // 龙气：先绕施展者盘旋升空（一圈半），再自高空俯冲扑向敌军
    const top = a.clone().add(new THREE.Vector3(-0.9, 3.4, 0));
    const ctrl = top.clone().lerp(b, 0.5); ctrl.y += 2.4;
    const path = k => {
      if (k < 0.5) {
        const q = k / 0.5, ang = q * Math.PI * 3, r = 0.95 * (1 - q * 0.15);
        return a.clone().add(new THREE.Vector3(Math.cos(ang) * r, 0.2 + q * 3.2, Math.sin(ang) * r));
      }
      return spBezier(top, ctrl, b, spEase((k - 0.5) / 0.5) * 0.85 + ((k - 0.5) / 0.5) * 0.15);
    };
    // 龙身：沿路径生长的发光长带（头粗尾细），身后洒落龙鳞光点
    const taper = q => 0.2 + 0.8 * Math.pow(q, 0.7);
    const body = new THREE.Mesh(new THREE.BufferGeometry(), spShader(SP_BOLT_FS, col, null, null, true));
    this._spAdd(body, 24);
    const glowBody = new THREE.Mesh(new THREE.BufferGeometry(), spShader(SP_BOLT_FS, C(0.85, 1, 0.92)));
    this._spAdd(glowBody, 25);
    await this._spAnim(0.7, k => {
      const head = k, tail = Math.max(0, head - 0.42);
      const pts = [];
      for (let i = 0; i <= 36; i++) pts.push(path(tail + (head - tail) * i / 36));
      const og = body.geometry, og2 = glowBody.geometry;
      body.geometry = spRibbonGeometry(pts, 1.1, taper); glowBody.geometry = spRibbonGeometry(pts, 0.4, taper);
      og.dispose(); og2.dispose();
      body.material.uniforms.uOpacity.value = 1.1; glowBody.material.uniforms.uOpacity.value = 0.95;
      const hp = path(head);
      this._emit(this.glow, hp, 5, { color: col, color2: C(0.85, 1, 0.9), mix: 0.3, colorEnd: SG.Gfx.shade(col, -0.3), alpha: 1, life: 0.55, speed: 1.0, size: 0.4, sizeEnd: 0.12, gravity: 0.25, radius: 0.3, lifeVar: 0.3 });
      this._emit(this.glow, hp, 1, { color: C(0.9, 1, 0.95), alpha: 1, life: 0.12, speed: 0, size: 2.4, sizeEnd: 0.6, gravity: 0, radius: 0.02 });
    });
    this._spAnim(0.3, k => { body.material.uniforms.uOpacity.value = 1.1 * (1 - k); glowBody.material.uniforms.uOpacity.value = 0.95 * (1 - k); })
      .then(() => { this._spFree(body); this._spFree(glowBody); });
    sfx('hit', 1);
    this._spArc(b, ctx.color, { radius: 2.1, width: 0.95, tilt: -0.6, sweep: 2.9, start: -0.5, dur: 0.5, len: 0.9 });
    this._spArc(b, '#ffffff', { radius: 1.9, width: 0.25, tilt: -0.6, sweep: 2.7, start: -0.45, dur: 0.38, len: 0.5 });
    this._spImpact(t, ctx.color, true);
    this._spRing(this._spPos(t), ctx.color, 0.5, 3.2, 0.6);
    this._spRing(this._spPos(t), '#ffffff', 0.3, 1.8, 0.35);
    this._spLight(b, ctx.color, 8, 0.35);
    this._spShake(0.3, 0.4);
    this._spFlash('rgba(200,255,220,1)', 0.22, 0.22);
    ctx.hitAll();
    this._spGlyph(this._spPos(t, 3.2), ctx.glyph, ctx.color, 3.8);
    await this._sleep(0.6);
  };

  // ---- havoc 无双：血色巨刃 + 双重冲击波 ----
  BV._sp_havoc = async function (ctx) {
    const t = ctx.target;
    await this._spCharge(ctx, 0.32);
    this._spBolt(this._spPos(ctx.u, 0.2), this._spPos(ctx.u, 3.4), ctx.color, 0.3, 0.5);
    await this._spLunge(ctx, 0.55, 0.12);
    const p = this._spPos(t, 0.9);
    sfx('hit', 1); sfx('rock', 0.5);
    this._spArc(p, ctx.color, { radius: 2.5, width: 1.1, tilt: 0.25, sweep: 3.4, start: -0.9, dur: 0.55, len: 1.0 });
    this._spArc(p, '#ffffff', { radius: 2.3, width: 0.25, tilt: 0.25, sweep: 3.1, start: -0.85, dur: 0.4, len: 0.6 });
    await this._sleep(0.07);
    this._spArc(p, ctx.color, { radius: 1.6, width: 0.6, tilt: -1.2, sweep: 2.4, start: 0.2, dur: 0.45 });
    this._spImpact(t, ctx.color, true);
    const g = this._spPos(t);
    this._spRing(g, ctx.color, 0.4, 3.6, 0.6);
    setTimeout(() => { if (!this.disposed) this._spRing(g, '#ffd0d8', 0.4, 2.6, 0.5); }, 120);
    this._spDust(this._spPos(t, 0.2), 22, 4);
    this._spLight(p, ctx.color, 9, 0.4);
    this._spShake(0.42, 0.55);
    this._spFlash('rgba(255,40,60,1)', 0.3, 0.35);
    ctx.hitAll();
    this._spGlyph(this._spPos(t, 3.3), ctx.glyph, ctx.color, 4.2);
    await this._sleep(0.65);
  };

  // ---- sweep 横扫：贴地的一圈回旋刀光，扫到谁打谁 ----
  BV._sp_sweep = async function (ctx) {
    const c = this._spPos(ctx.u, 0.6);
    await this._spCharge(ctx, 0.2);
    sfx('hit', 0.8);
    const others = ctx.targets.filter(x => x !== ctx.u);
    // 每个目标相对施展者的角度（弧面平躺，绕 y 轴扫过）
    const angle = x => { const p = this._spPos(x); return Math.atan2(-(p.z - c.z), p.x - c.x); };
    const start = others.length ? angle(others[0]) - 0.9 : 0;
    this._spArc(c, ctx.color, { flat: true, radius: 1.7, width: 0.9, start, sweep: Math.PI * 2, dur: 0.6, len: 0.5, grow: 0.25 });
    this._spArc(c, '#ffffff', { flat: true, radius: 1.75, width: 0.25, start, sweep: Math.PI * 2, dur: 0.5, len: 0.3, grow: 0.25 });
    this._spDust(this._spPos(ctx.u, 0.2), 16, 3.4);
    const done = new Set();
    await this._spAnim(0.36, k => {
      const head = start + k * Math.PI * 2;
      for (const x of others) {
        if (done.has(x)) continue;
        let d = angle(x) - start; while (d < 0) d += Math.PI * 2;
        if (head - start >= d) { done.add(x); this._spImpact(x, ctx.color, false); ctx.hitUnit(x); }
      }
    });
    for (const x of others) if (!done.has(x)) { this._spImpact(x, ctx.color, false); ctx.hitUnit(x); }
    ctx.hitAll();
    this._spRing(this._spPos(ctx.u), ctx.color, 0.6, 3.4, 0.5);
    this._spShake(0.2, 0.3);
    this._spGlyph(this._spPos(ctx.u, 3.0), ctx.glyph, ctx.color);
    await this._sleep(0.5);
  };

  // ---- dash 突击：残影 + 冲击 + 击退 ----
  BV._sp_dash = async function (ctx) {
    const v = ctx.v, t = ctx.target, res = ctx.res;
    await this._spCharge(ctx, 0.22);
    const from = v ? v.pos.clone() : this._spPos(ctx.u);
    const to = res && res.moved ? this.tile(res.moved.to.x, res.moved.to.y) : from.clone();
    const tp = this._spPos(t);
    if (v) v.face(tp.clone().sub(from));
    sfx('march', 0.7);
    const trail = [];
    let lastGhost = -1;
    await this._spAnim(0.3, k => {
      const e = k * k;
      if (v) v.pos.lerpVectors(from, to, e);
      const cur = v ? v.pos.clone() : from.clone().lerp(to, e);
      trail.push(cur.clone().add(new THREE.Vector3(0, 0.5, 0)));
      if (k - lastGhost > 0.12 && v) { lastGhost = k; this._spGhost(v, ctx.color, 0.45, 0.55); }
      this._spDust(cur.clone().add(new THREE.Vector3(0, 0.15, 0)), 2, 1.2);
      this._emit(this.glow, cur.clone().add(new THREE.Vector3(0, 0.6, 0)), 3, { color: this._spColor(ctx.color), alpha: 0.9, life: 0.35, speed: 0.6, size: 0.35, sizeEnd: 0.1, gravity: 0, radius: 0.35 });
    });
    if (trail.length > 1) {
      const m = new THREE.Mesh(spRibbonGeometry(trail, 1.1), spShader(SP_BOLT_FS, this._spColor(ctx.color)));
      this._spAdd(m, 24);
      this._spAnim(0.4, k => { m.material.uniforms.uOpacity.value = 0.9 * (1 - k); }).then(() => this._spFree(m));
    }
    // 冲击
    const tv = this.vis(t);
    const hitP = from.clone().lerp(tp, 0.5).lerp(tp, 0.5);
    if (v) { const back = v.pos.clone(); await this._spAnim(0.08, k => { v.pos.lerpVectors(back, tp, k * 0.35); }); this._spAnim(0.18, k => { v.pos.lerpVectors(tp, back, 0.65 + 0.35 * k); }).then(() => v.pos.copy(back)); }
    sfx('hit', 1); sfx('rock', 0.4);
    this._spImpact(t, ctx.color, true);
    this._spRing(tp, ctx.color, 0.4, 3, 0.55);
    this._spRing(hitP.setY(tp.y), '#ffffff', 0.3, 1.6, 0.3);
    this._spLight(this._spPos(t, 1), ctx.color, 7, 0.3);
    this._spShake(0.35, 0.4);
    this._spFlash('rgba(255,255,255,1)', 0.18, 0.2);
    ctx.hitAll();
    this._spGlyph(this._spPos(t, 3.1), ctx.glyph, ctx.color);
    const push = res && res.pushed && res.pushed.find(p => p.unit === t);
    if (push && tv) {
      const a = tv.pos.clone(), b = this.tile(push.to.x, push.to.y);
      await this._spAnim(0.25, k => { tv.pos.lerpVectors(a, b, spEase(k)); tv.pos.y += Math.sin(k * Math.PI) * 0.35; this._spDust(tv.pos.clone().add(new THREE.Vector3(0, 0.1, 0)), 1, 1); });
      tv.pos.copy(b);
    } else if (res && res.blocked && tv) {
      this._spSparks(this._spPos(t, 0.5), '#ffb04a', 26, 4.5);
    }
    await this._sleep(0.45);
  };

  // ---- whirl 往来连斩：在敌军之间瞬移连斩，最后回到原位 ----
  BV._sp_whirl = async function (ctx) {
    const v = ctx.v;
    const home = v ? v.pos.clone() : this._spPos(ctx.u);
    await this._spCharge(ctx, 0.2);
    const n = ctx.hits.length || 1;
    const step = M.clamp(0.95 / n, 0.1, 0.22);
    let cur = home.clone();
    for (let i = 0; i < n; i++) {
      const x = ctx.hits[i] ? ctx.hits[i].unit : ctx.target;
      const tp = this._spPos(x);
      const dir = tp.clone().sub(cur); dir.y = 0;
      const off = dir.lengthSq() > 0.01 ? dir.clone().normalize().multiplyScalar(-0.75) : new THREE.Vector3(0.75, 0, 0);
      const side = new THREE.Vector3(-off.z, 0, off.x).multiplyScalar(i % 2 ? 0.7 : -0.7);
      const dest = tp.clone().add(off).add(side);
      const a = cur.clone();
      if (v) { this._spGhost(v, ctx.color, 0.35, 0.5); v.face(tp.clone().sub(dest)); }
      await this._spAnim(step * 0.45, k => {
        const p = a.clone().lerp(dest, spEase(k));
        if (v) v.pos.copy(p);
        this._emit(this.glow, p.clone().add(new THREE.Vector3(0, 0.6, 0)), 2, { color: this._spColor(ctx.color), alpha: 0.9, life: 0.3, speed: 0.3, size: 0.3, sizeEnd: 0.1, gravity: 0, radius: 0.2 });
      });
      cur = dest;
      sfx('hit', 0.7);
      const tl = (i % 2 ? 0.8 : -0.8) + (Math.random() - 0.5) * 0.4;
      this._spArc(this._spPos(x, 0.9), ctx.color, { radius: 1.9, width: 0.42, start: Math.PI / 2 - 0.55, sweep: 1.1, tilt: tl, mid: 1.9, dur: 0.42, len: 1, stay: true });
      this._spArc(this._spPos(x, 0.9), '#ffffff', { radius: 1.97, width: 0.12, start: Math.PI / 2 - 0.55, sweep: 1.1, tilt: tl, mid: 1.9, dur: 0.3, len: 1, stay: true });
      this._spImpact(x, ctx.color, false);
      this._spShake(0.12, 0.15);
      ctx.hit(i);
      await this._sleep(step * 0.55);
    }
    if (v) {
      this._spGhost(v, ctx.color, 0.35, 0.5);
      const a = v.pos.clone();
      await this._spAnim(0.18, k => { v.pos.lerpVectors(a, home, spEase(k)); });
      v.pos.copy(home);
      v.face(this._spPos(ctx.target).sub(home));
    }
    this._spRing(this._spPos(ctx.u), ctx.color, 0.5, 2.6, 0.45);
    this._spGlyph(this._spPos(ctx.u, 3.0), ctx.glyph, ctx.color);
    await this._sleep(0.4);
  };

  // ---- arrows 箭雨：扇形齐射，抛物线落入范围 ----
  BV._sp_arrows = async function (ctx) {
    const src = this._spPos(ctx.u, 1.0);
    const col = this._spColor(ctx.color);
    const area = ctx.res && ctx.res.area && ctx.res.area.length ? ctx.res.area : [{ x: ctx.target.x, y: ctx.target.y }];
    this._spTiles(area, ctx.color, 1.2, 0.45);
    await this._spCharge(ctx, 0.18);
    sfx('march', 0.5);
    const N = 42;
    // 箭杆：深色实体（普通混合），箭头：发光的招式色（叠加）——两组实例共用同一套矩阵
    const geo = new THREE.BoxGeometry(0.05, 0.05, 0.9);
    const mat = new THREE.MeshBasicMaterial({ color: 0x2a2018, transparent: true, opacity: 0.95, depthWrite: false, fog: false });
    const inst = new THREE.InstancedMesh(geo, mat, N);
    inst.frustumCulled = false;
    this._spAdd(inst, 24);
    const hgeo = new THREE.BoxGeometry(0.12, 0.12, 0.3); hgeo.translate(0, 0, 0.5);
    const hmat = new THREE.MeshBasicMaterial({ color: SG.Gfx.shade(col, 0.35), transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const heads = new THREE.InstancedMesh(hgeo, hmat, N);
    heads.frustumCulled = false;
    this._spAdd(heads, 25);
    const arrows = [];
    for (let i = 0; i < N; i++) {
      const tl = area[i % area.length];
      const dst = this.tile(tl.x, tl.y).add(new THREE.Vector3((Math.random() - 0.5) * 1.5, 0.15, (Math.random() - 0.5) * 1.5));
      const s = src.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, Math.random() * 0.4, (Math.random() - 0.5) * 1.2));
      arrows.push({ s, d: dst, t0: Math.random() * 0.3, dur: 0.5 + Math.random() * 0.15, h: 2.6 + Math.random() * 1.1, landed: false });
    }
    const dummy = new THREE.Object3D();
    const firstHit = new Set();
    let elapsed = 0;
    await this._loop(1.15, k => {
      elapsed = k * 1.15;
      for (let i = 0; i < N; i++) {
        const a = arrows[i];
        const q = M.clamp01((elapsed - a.t0) / a.dur);
        const p = a.s.clone().lerp(a.d, q); p.y += Math.sin(q * Math.PI) * a.h;
        const q2 = Math.min(1, q + 0.02);
        const p2 = a.s.clone().lerp(a.d, q2); p2.y += Math.sin(q2 * Math.PI) * a.h;
        dummy.position.copy(p);
        if (q > 0 && q < 1) dummy.lookAt(p2);
        dummy.scale.setScalar(q <= 0 ? 0.0001 : q >= 1 ? 0.0001 : 1);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        heads.setMatrixAt(i, dummy.matrix);
        if (q > 0 && q < 1 && Math.random() < 0.3) this._emit(this.glow, p, 1, { color: col, alpha: 0.6, life: 0.2, speed: 0, size: 0.18, sizeEnd: 0.2, gravity: 0, radius: 0.02 });
        if (q >= 1 && !a.landed) {
          a.landed = true;
          this._emit(this.glow, a.d, 3, { color: col, color2: C(1, 1, 1), mix: 0.4, alpha: 1, life: 0.3, speed: 1.6, size: 0.14, gravity: 0.6, radius: 0.1 });
          if (Math.random() < 0.4) this._dustPuff(a.d, 0.8);
          for (const h of ctx.hits) {
            if (firstHit.has(h.unit)) continue;
            if (Math.abs(h.unit.x * T - (a.d.x - ORIGIN.x - T / 2)) < T && Math.abs(h.unit.y * T - (-a.d.z - ORIGIN.z - T / 2)) < T) {
              firstHit.add(h.unit); const vv = this.vis(h.unit); if (vv) vv.flashHit(); ctx.hitUnit(h.unit); sfx('hit', 0.5);
            }
          }
        }
      }
      inst.instanceMatrix.needsUpdate = true;
      heads.instanceMatrix.needsUpdate = true;
    });
    this._spFree(inst); this._spFree(heads);
    ctx.hitAll();
    this._spShake(0.12, 0.2);
    this._spGlyph(this._spPos(ctx.target, 3.0), ctx.glyph, ctx.color);
    await this._sleep(0.35);
  };

  // ---- arrow 一箭穿杨：蓄力、一道金光直贯敌阵 ----
  BV._sp_arrow = async function (ctx) {
    const v = ctx.v, t = ctx.target;
    const a = this._spPos(ctx.u, 1.0), b = this._spPos(t, 0.8);
    if (v) v.face(b.clone().sub(a));
    await this._spCharge(ctx, 0.4);
    sfx('duel', 0.6);
    const col = this._spColor(ctx.color);
    const mid = a.clone().lerp(b, 0.5); mid.y += 0.8;
    const pts = [];
    for (let i = 0; i <= 20; i++) pts.push(spBezier(a, mid, b, i / 20));
    const m = new THREE.Mesh(spRibbonGeometry(pts, 0.42), spShader(SP_BOLT_FS, col));
    const mat = m.material;
    mat.uniforms.uOpacity.value = 0;
    this._spAdd(m, 24);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.3), new THREE.MeshBasicMaterial({ color: SG.Gfx.shade(col, 0.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this._spAdd(head, 25);
    await this._spAnim(0.22, k => {
      const p = spBezier(a, mid, b, k), p2 = spBezier(a, mid, b, Math.min(1, k + 0.05));
      head.position.copy(p); head.lookAt(p2);
      mat.uniforms.uOpacity.value = 1.2 * k;
      this._emit(this.glow, p, 4, { color: col, color2: C(1, 1, 1), mix: 0.5, alpha: 1, life: 0.35, speed: 0.5, size: 0.3, sizeEnd: 0.1, gravity: 0, radius: 0.08 });
    });
    this._spFree(head);
    this._spAnim(0.5, k => { mat.uniforms.uOpacity.value = 1.2 * (1 - k); }).then(() => this._spFree(m));
    sfx('hit', 1);
    const dir = b.clone().sub(a).normalize();
    this._emit(this.glow, b, 30, { color: col, color2: C(1, 1, 1), mix: 0.4, alpha: 1, life: 0.5, speed: 5, size: 0.2, gravity: 0.3, radius: 0.15, speedVar: 0.6 });
    this._emit(this.glow, b.clone().addScaledVector(dir, 0.8), 12, { color: C(1, 1, 1), alpha: 1, life: 0.3, speed: 6, size: 0.16, gravity: 0, radius: 0.05 });
    const tv = this.vis(t); if (tv) tv.flashHit();
    this._spRing(this._spPos(t), ctx.color, 0.3, 2.4, 0.45);
    this._spLight(b, ctx.color, 7, 0.25);
    this._spShake(0.22, 0.3);
    this._spFlash('rgba(255,240,200,1)', 0.16, 0.18);
    ctx.hitAll();
    this._spGlyph(this._spPos(t, 3.0), ctx.glyph, ctx.color);
    await this._sleep(0.55);
  };

  // 火海（blaze / wind 共用）：范围内各格同时起火
  BV._spFireField = function (tiles, cssColor, big) {
    const col = this._spColor(cssColor);
    for (const tl of tiles) {
      if (!this._inBounds(tl.x, tl.y)) continue;
      const p = this.tile(tl.x, tl.y);
      const base = p.clone().add(new THREE.Vector3(0, 0.2, 0));
      this._emit(this.glow, p.clone().add(new THREE.Vector3(0, 0.6, 0)), 1, { color: col, alpha: 0.75, life: 0.35, speed: 0, size: 2.6, sizeEnd: 0.7, gravity: 0, radius: 0.1 });
      this._emitter(this.flame, base, big ? 70 : 50, {
        color: C(1, 0.66, 0.16), color2: C(1, 0.84, 0.36), mix: 0.3, colorEnd: C(0.72, 0.12, 0.03), alpha: 1,
        life: 0.8, speed: 1.8, size: 1.1, sizeEnd: 0.3, gravity: -0.25, box: { x: 1.6, y: 0.2, z: 1.6 }, jitter: 0.3, lifeVar: 0.35, sizeVar: 0.3, alphaCurve: 2,
      }, 1.1);
      this._emitter(this.heat, base, 20, {
        color: C(1, 0.56, 0.16), colorEnd: C(0.95, 0.24, 0.04), alpha: 0.9, life: 0.6, speed: 0.9, size: 1.4, sizeEnd: 0.7, gravity: -0.1,
        box: { x: 1.4, y: 0.15, z: 1.4 }, jitter: 0.15, lifeVar: 0.3, alphaCurve: 2,
      }, 1.1);
      this._emitter(this.glow, base, 10, {
        color: C(1, 0.8, 0.4), colorEnd: C(1, 0.35, 0.1), alpha: 1, life: 1.0, speed: 2.8, size: 0.14, sizeEnd: 0.4, gravity: -0.1,
        box: { x: 1.4, y: 0.2, z: 1.4 }, jitter: 0.6, lifeVar: 0.4,
      }, 1.1);
      this._emitter(this.dust, p.clone().add(new THREE.Vector3(0, 1.4, 0)), 7, {
        color: C(0.15, 0.13, 0.12), colorEnd: C(0.4, 0.38, 0.36), alpha: 0.5, life: 2.0, speed: 1.3, size: 1.0, sizeEnd: 3.0, gravity: -0.03,
        box: { x: 1.0, y: 0.3, z: 1.0 }, jitter: 0.25, lifeVar: 0.3, drag: 0.3, fadeIn: 0.12,
      }, 1.1);
    }
  };
  BV._spAreaTiles = function (ctx, r) {
    if (ctx.res && ctx.res.area && ctx.res.area.length) return ctx.res.area;
    const c = ctx.target, out = [];
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) if (Math.abs(dx) + Math.abs(dy) <= r && this._inBounds(c.x + dx, c.y + dy)) out.push({ x: c.x + dx, y: c.y + dy });
    return out;
  };

  // ---- fire 火海：火球抛射 → 爆燃 → 范围火海 ----
  BV._sp_fire = async function (ctx) {
    const a = this._spPos(ctx.u, 1.2), b = this._spPos(ctx.target, 0.5);
    const area = this._spAreaTiles(ctx, 1);
    this._spTiles(area, ctx.color, 1.4, 0.55);
    await this._spCharge(ctx, 0.25);
    sfx('fire', 0.8);
    const mid = a.clone().lerp(b, 0.5); mid.y += 4;
    await this._spTrail(k => spBezier(a, mid, b, k), 0.42, 6, {
      pool: this.flame, color: C(1, 0.7, 0.2), color2: C(1, 0.9, 0.5), mix: 0.4, colorEnd: C(0.8, 0.15, 0.03), alpha: 1, life: 0.45, speed: 0.6,
      size: 0.9, sizeEnd: 0.2, gravity: -0.2, radius: 0.2, lifeVar: 0.3, alphaCurve: 2, head: 1.5, headColor: C(1, 0.85, 0.5),
    });
    sfx('rock', 0.6); sfx('fire', 0.8);
    this._spSparks(b, '#ffb347', 40, 6, 0.24);
    this._spRing(this._spPos(ctx.target), '#ff9a3c', 0.5, 4, 0.6);
    this._spLight(b, '#ff8030', 10, 0.6);
    this._spShake(0.3, 0.45);
    this._spFlash('rgba(255,140,40,1)', 0.25, 0.35);
    this._spFireField(area, ctx.color, true);
    for (const x of ctx.targets) { const vv = this.vis(x); if (vv && x.side !== ctx.u.side) { vv.burn(); vv.flashHit(); } }
    ctx.hitAll();
    this._spGlyph(this._spPos(ctx.target, 3.2), ctx.glyph, ctx.color, 3.8);
    await this._sleep(0.75);
  };

  // ---- wind 风助火势（借东风）：东风卷过战场，敌阵燃起大火 ----
  BV._sp_wind = async function (ctx) {
    const c = this._spPos(ctx.target, 0.6);
    const area = this._spAreaTiles(ctx, 2);
    this._spTiles(area, '#bfe8ff', 1.6, 0.4);
    if (ctx.v) ctx.v.tint('#bfe8ff', 1);
    this._spPillar(this._spPos(ctx.u), '#bfe8ff', 0.8, 5, 0.9, 0.7);
    sfx('magic', 0.6);
    // 风：自东南向目标的流线
    const wcol = C(0.85, 0.95, 1);
    const from = c.clone().add(new THREE.Vector3(9, 1.5, 5));
    await this._spAnim(0.55, k => {
      for (let i = 0; i < 6; i++) {
        const s = from.clone().add(new THREE.Vector3((Math.random() - 0.5) * 6, Math.random() * 2.5, (Math.random() - 0.5) * 8));
        const vel = c.clone().sub(s).normalize().multiplyScalar(14 + Math.random() * 6);
        this.glow.add({ x: s.x, y: s.y, z: s.z, vx: vel.x, vy: vel.y * 0.3, vz: vel.z, age: 0, life: 0.55, r: wcol.r, g: wcol.g, b: wcol.b, r1: 1, g1: 0.8, b1: 0.5, a: 0.75, size: 0.28, sizeEnd: 0.9, grav: 0, drag: 0.3, fadeIn: 0.1, ac: 1 });
      }
      // 漩涡
      for (let i = 0; i < 3; i++) {
        const ang = k * 18 + i * 2.1, r = 2.6 - k * 1.4;
        this._emit(this.glow, c.clone().add(new THREE.Vector3(Math.cos(ang) * r, k * 2.2, Math.sin(ang) * r)), 1, { color: wcol, alpha: 0.8, life: 0.4, speed: 0.4, size: 0.4, sizeEnd: 0.2, gravity: 0, radius: 0.1 });
      }
    });
    sfx('fire', 0.9); sfx('rock', 0.5);
    this._spRing(this._spPos(ctx.target), '#ffae42', 0.6, 5.5, 0.7);
    this._spRing(this._spPos(ctx.target), '#ffffff', 0.4, 3.0, 0.4);
    this._spLight(c, '#ff8030', 12, 0.7);
    this._spShake(0.32, 0.5);
    this._spFlash('rgba(255,150,50,1)', 0.28, 0.4);
    const fireTiles = ctx.res && ctx.res.burned && ctx.res.burned.length ? ctx.res.burned : ctx.targets.filter(x => x.side !== ctx.u.side).map(x => ({ x: x.x, y: x.y }));
    this._spFireField(fireTiles, ctx.color, true);
    for (const x of ctx.targets) { const vv = this.vis(x); if (vv && x.side !== ctx.u.side) { vv.burn(); vv.flashHit(); } }
    ctx.hitAll();
    this._spGlyph(c.clone().add(new THREE.Vector3(0, 2.8, 0)), ctx.glyph, '#bfe8ff', 4.2);
    await this._sleep(0.8);
  };

  // ---- lightning 雷击：天色骤暗，乌云压顶，雷霆逐一劈落 ----
  BV._sp_lightning = async function (ctx) {
    const area = this._spAreaTiles(ctx, 2);
    const c = this._spPos(ctx.target);
    this._spDim(0.5, 1.5);
    this._spTiles(area, ctx.color, 1.4, 0.4);
    if (ctx.v) ctx.v.tint(ctx.color, 1);
    for (let i = 0; i < 26; i++) {
      this._emit(this.dust, c.clone().add(new THREE.Vector3((Math.random() - 0.5) * 9, 5.2 + Math.random() * 1.2, (Math.random() - 0.5) * 7)), 1, {
        color: C(0.16, 0.17, 0.24), colorEnd: C(0.3, 0.32, 0.4), alpha: 0.75, life: 1.6, speed: 0.4, size: 3.2, sizeEnd: 4.5, gravity: 0, radius: 0.5, fadeIn: 0.25, drag: 1,
      });
    }
    sfx('magic', 0.5);
    await this._sleep(0.3);
    const strike = ctx.targets.filter(x => x.side !== ctx.u.side);
    if (!strike.length) strike.push(ctx.target);
    for (const x of strike) {
      const g = this._spPos(x, 0.3);
      const top = g.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, 6.5, (Math.random() - 0.5) * 2));
      sfx('rock', 0.7);
      this._spBolt(top, g, ctx.color, 0.36, 0.7);
      this._spBolt(top.clone().add(new THREE.Vector3(0.5, 0, 0.3)), g, '#ffffff', 0.22, 0.32);
      this._spSparks(g, ctx.color, 26, 5, 0.22);
      this._spRing(this._spPos(x), ctx.color, 0.3, 2.4, 0.45);
      this._spLight(g.clone().add(new THREE.Vector3(0, 1.5, 0)), '#cfe6ff', 12, 0.18);
      this._spFlash('rgba(225,240,255,1)', 0.35, 0.16);
      this._spShake(0.25, 0.25);
      const vv = this.vis(x); if (vv) vv.flashHit();
      ctx.hitUnit(x);
      await this._sleep(0.16);
    }
    ctx.hitAll();
    this._spGlyph(c.clone().add(new THREE.Vector3(0, 3.2, 0)), ctx.glyph, ctx.color, 4);
    await this._sleep(0.55);
  };

  // ---- water 水淹：洪水漫过范围（水面 + 涟漪），浪墙席卷，目标处水柱冲天 ----
  BV._sp_water = async function (ctx) {
    const area = this._spAreaTiles(ctx, 1);
    const c = this._spPos(ctx.target);
    const col = this._spColor(ctx.color);
    const deep = SG.Gfx.shade(col, -0.35);
    this._spTiles(area, ctx.color, 1.7, 0.5);
    await this._spCharge(ctx, 0.25);
    sfx('fire', 0.4);
    const geo = spWallGeometry(1, 1, 0, Math.PI * 2, 72);
    const mat = spShader(SP_WAVE_FS, col);
    mat.blending = THREE.NormalBlending;
    const wall = new THREE.Mesh(geo, mat);
    wall.position.copy(c);
    this._spAdd(wall, 20);
    // 水面：深色半透明圆盘，随浪扩张、随后退去
    const pmat = new THREE.MeshBasicMaterial({ color: deep, transparent: true, opacity: 0, depthWrite: false, fog: false, map: SG.Gfx.softDotTexture });
    const pool = new THREE.Mesh(flatDisc(1), pmat);
    pool.position.copy(c); pool.position.y += 0.14;
    this._spAdd(pool, 19);
    const R = (ctx.res && ctx.res.sp ? ctx.res.sp.radius : 1) * T + 1.4;
    const done = new Set();
    let lastRipple = 0;
    await this._spAnim(0.95, k => {
      const r = 0.3 + spEase(k) * R;
      const h = 2.1 * Math.sin(Math.min(1, k * 1.3) * Math.PI) + 0.25;
      wall.scale.set(r, h, r);
      mat.uniforms.uTime.value = k * 2.4;
      mat.uniforms.uOpacity.value = k < 0.7 ? 1 : (1 - k) / 0.3;
      pool.scale.set(r * 1.25, 1, r * 1.25);
      pmat.opacity = 0.75 * Math.min(1, k * 3) * (k < 0.75 ? 1 : (1 - k) / 0.25);
      for (let i = 0; i < 2; i++) {
        const ang = Math.random() * Math.PI * 2;
        const p = c.clone().add(new THREE.Vector3(Math.cos(ang) * r, h * 0.85, Math.sin(ang) * r));
        this._emit(this.glow, p, 3, { color: C(0.85, 0.95, 1), alpha: 0.9, life: 0.55, speed: 2.6, size: 0.24, gravity: 1.3, radius: 0.2 });
      }
      if (k - lastRipple > 0.12) {
        lastRipple = k;
        const ang = Math.random() * Math.PI * 2, rr = Math.random() * r * 0.8;
        this._spRing(c.clone().add(new THREE.Vector3(Math.cos(ang) * rr, 0.06, Math.sin(ang) * rr)), '#e8f6ff', 0.2, 1.3, 0.5, { alpha: 0.7 });
      }
      for (const x of ctx.targets) {
        if (done.has(x) || x.side === ctx.u.side) continue;
        if (this._spPos(x).distanceTo(c) <= r) {
          done.add(x);
          const xp = this._spPos(x);
          this._emit(this.glow, xp.clone().add(new THREE.Vector3(0, 0.4, 0)), 30, { color: C(0.82, 0.93, 1), color2: col, mix: 0.3, alpha: 1, life: 0.75, speed: 4.6, size: 0.3, gravity: 1.6, radius: 0.35, speedVar: 0.4 });
          this._spPillar(xp, ctx.color, 0.55, 2.6, 0.55, 0.8);
          const vv = this.vis(x); if (vv) { vv.flashHit(); vv.tint(ctx.color, 0.8); }
          ctx.hitUnit(x); sfx('hit', 0.5);
        }
      }
    });
    this._spFree(wall); this._spFree(pool);
    ctx.hitAll();
    this._spShake(0.2, 0.3);
    this._spGlyph(c.clone().add(new THREE.Vector3(0, 3.0, 0)), ctx.glyph, ctx.color);
    await this._sleep(0.4);
  };

  // ---- shock 怒吼：吸气 → 三重冲击波 + 竖直声浪，扬尘四散 ----
  BV._sp_shock = async function (ctx) {
    const c = this._spPos(ctx.u);
    const R = (ctx.res && ctx.res.sp ? ctx.res.sp.radius : 2) * T + 1;
    await this._spCharge(ctx, 0.28);
    sfx('horn', 0.9); sfx('rock', 0.6);
    this._spFlash('rgba(255,170,90,1)', 0.22, 0.3);
    this._spShake(0.5, 0.7);
    for (let i = 0; i < 3; i++) setTimeout(() => {
      if (this.disposed) return;
      this._spRing(c, i === 1 ? '#ffffff' : ctx.color, 0.6, R + i * 0.6, 0.6, { alpha: 1 });
      this._spRing(c.clone().add(new THREE.Vector3(0, 1.2, 0)), ctx.color, 0.4, R * 0.7 + i * 0.4, 0.5, { vertical: true, y: 0, alpha: 0.7 });
    }, i * 110);
    for (let i = 0; i < 36; i++) {
      const a = i / 36 * Math.PI * 2;
      this.dust.add({
        x: c.x + Math.cos(a) * 0.8, y: c.y + 0.25, z: c.z + Math.sin(a) * 0.8, vx: Math.cos(a) * 7, vy: 0.4, vz: Math.sin(a) * 7, age: 0, life: 0.9,
        r: 0.66, g: 0.58, b: 0.46, r1: 0.7, g1: 0.65, b1: 0.58, a: 0.55, size: 0.9, sizeEnd: 2.4, grav: 0, drag: 2.6, fadeIn: 0.05, ac: 1,
      });
    }
    const done = new Set();
    await this._spAnim(0.55, k => {
      const r = 0.6 + spEase(k) * R;
      for (const x of ctx.targets) {
        if (done.has(x) || x === ctx.u) continue;
        if (this._spPos(x).distanceTo(c) <= r) { done.add(x); const vv = this.vis(x); if (vv) vv.flashHit(); this._spSparks(this._spPos(x, 0.7), ctx.color, 12, 2.5, 0.18); ctx.hitUnit(x); }
      }
    });
    ctx.hitAll();
    this._spGlyph(this._spPos(ctx.u, 3.1), ctx.glyph, ctx.color, 4);
    await this._sleep(0.55);
  };

  // ---- aura 金光：光柱冲天，脚下光阵展开，友军金光加身 ----
  BV._sp_aura = async function (ctx) {
    const c = this._spPos(ctx.u);
    const col = this._spColor(ctx.color);
    const R = (ctx.res && ctx.res.sp ? ctx.res.sp.radius || 1 : 2) * T + 0.6;
    sfx('horn', 0.7); sfx('magic', 0.5);
    this._spPillar(c, ctx.color, 0.9, 7, 1.2, 1);
    this._spRing(c, ctx.color, 0.5, R, 1.1, { tex: spCircleTex(), spin: 2.2, hold: true, alpha: 0.85 });
    this._spRing(c, ctx.color, 0.3, R + 0.8, 0.7);
    this._spLight(c.clone().add(new THREE.Vector3(0, 2, 0)), ctx.color, 7, 0.8);
    this._spFlash('rgba(255,230,150,1)', 0.15, 0.4);
    if (ctx.v) ctx.v.tint(ctx.color, 1);
    await this._sleep(0.25);
    const allies = ctx.targets.filter(x => x.side === ctx.u.side);
    for (const x of allies) {
      const p = this._spPos(x);
      const vv = this.vis(x); if (vv) vv.tint(ctx.color, 1);
      if (x !== ctx.u) this._spPillar(p, ctx.color, 0.55, 3.2, 0.8, 0.7);
      this._spRing(p, ctx.color, 0.2, 1.6, 0.5);
      this._emitter(this.glow, p.clone().add(new THREE.Vector3(0, 0.2, 0)), 30, { color: col, color2: C(1, 1, 0.9), mix: 0.4, alpha: 1, life: 0.9, speed: 1.6, size: 0.2, sizeEnd: 0.4, gravity: -0.15, box: { x: 1.2, y: 0.2, z: 1.2 }, jitter: 0.2, lifeVar: 0.3 }, 0.7);
    }
    ctx.hitAll();
    this._spGlyph(c.clone().add(new THREE.Vector3(0, 3.4, 0)), ctx.glyph, ctx.color, 4);
    await this._sleep(0.85);
  };

  // ---- blossom 桃花（桃园结义）：桃花纷飞，金光加身 ----
  BV._sp_blossom = async function (ctx) {
    const c = this._spPos(ctx.u);
    const petals = this._spPetalPool();
    const pink = this._spColor(ctx.color);
    sfx('magic', 0.6);
    this._spPillar(c, '#ffe7a8', 0.9, 6, 1.2, 0.7);
    this._spRing(c, ctx.color, 0.5, (ctx.res && ctx.res.sp ? ctx.res.sp.radius : 2) * T + 0.6, 1.1, { tex: spCircleTex(), spin: 1.6, hold: true, alpha: 0.7 });
    this._spLight(c.clone().add(new THREE.Vector3(0, 2, 0)), '#ffc0d8', 6, 0.9);
    if (ctx.v) ctx.v.tint('#ffd0e0', 1);
    await this._spAnim(0.6, k => {
      for (let i = 0; i < 6; i++) {
        const a = Math.random() * Math.PI * 2, r = 0.5 + Math.random() * 3.5;
        const sw = 2.2;
        const shade = Math.random();
        petals.add({
          x: c.x + Math.cos(a) * r, y: c.y + 0.3 + Math.random() * 3, z: c.z + Math.sin(a) * r,
          vx: -Math.sin(a) * sw + (Math.random() - 0.5), vy: 0.6 + Math.random() * 0.8, vz: Math.cos(a) * sw + (Math.random() - 0.5),
          age: 0, life: 1.4 + Math.random() * 0.6, r: M.lerp(pink.r, 1, shade * 0.6), g: M.lerp(pink.g, 1, shade * 0.6), b: M.lerp(pink.b, 1, shade * 0.6),
          r1: 1, g1: 0.75, b1: 0.85, a: 1, size: 0.34 + Math.random() * 0.18, sizeEnd: 0.8, grav: 0.05, drag: 0.6, fadeIn: 0.15, ac: 3,
        });
      }
    });
    const allies = ctx.targets.filter(x => x.side === ctx.u.side);
    for (const x of allies) {
      const p = this._spPos(x);
      const vv = this.vis(x); if (vv) vv.tint('#ffe0a0', 1);
      this._spRing(p, '#ffe0a0', 0.2, 1.6, 0.5);
      this._emit(this.glow, p.clone().add(new THREE.Vector3(0, 0.8, 0)), 16, { color: C(1, 0.88, 0.6), alpha: 1, life: 0.8, speed: 1.4, size: 0.22, gravity: -0.3, radius: 0.5 });
    }
    ctx.hitAll();
    this._spGlyph(c.clone().add(new THREE.Vector3(0, 3.4, 0)), ctx.glyph, ctx.color, 4);
    await this._sleep(0.7);
  };

  // ---- spirit 符咒（奇谋 / 混乱）：朱砂符纸从施展者袖中飞出，每支敌军三张绕身旋转，脚下暗紫漩涡，符燃中术 ----
  BV._sp_spirit = async function (ctx) {
    const col = this._spColor(ctx.color);
    const deep = '#' + SG.Gfx.shade(col, -0.3).getHexString();
    const foes = ctx.targets.filter(x => x.side !== ctx.u.side);
    const list = foes.length ? foes : [ctx.target];
    const src = this._spPos(ctx.u, 1.5);
    if (ctx.v) ctx.v.tint(ctx.color, 1);
    sfx('magic', 0.7);
    this._spRing(this._spPos(ctx.u), ctx.color, 1.4, 0.4, 0.35, { alpha: 0.8 });
    for (const x of list) this._spRing(this._spPos(x), deep, 0.3, 1.75, 1.35, { tex: spSwirlTex(), spin: -8, hold: true, alpha: 0.85, normal: true });
    const tex = spTalismanTex();
    const papers = [];
    for (const x of list) for (let j = 0; j < 3; j++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
      m.userData.keepGeo = true;
      m.scale.set(0.34, 0.82, 1);
      m.position.copy(src);
      m.material.opacity = 0;
      this._spAdd(m, 22);
      papers.push({ m, x, j, ph: Math.random() * 6, lift: 0.8 + Math.random() * 1.2, side: Math.random() - 0.5 });
    }
    // 1. 飞出：二次曲线弧线，纸片翻飞（scale.x 随正弦翻面），身后拖紫色光点
    await this._spAnim(0.5, t => {
      for (const p of papers) {
        const k = M.clamp01(t * 1.3 - p.j * 0.12), e = spEase(k);
        const dst = this._spPos(p.x, 1.1);
        const mid = src.clone().lerp(dst, 0.5);
        mid.y += 1.4 + p.lift; mid.x += p.side * 1.6; mid.z -= p.side * 1.2;
        const a0 = (1 - e) * (1 - e), a1 = 2 * (1 - e) * e, a2 = e * e;
        p.m.position.set(src.x * a0 + mid.x * a1 + dst.x * a2, src.y * a0 + mid.y * a1 + dst.y * a2, src.z * a0 + mid.z * a1 + dst.z * a2);
        p.m.scale.x = 0.34 * Math.cos(t * 16 + p.ph);
        p.m.material.opacity = Math.min(1, k * 5);
        if (k > 0 && k < 1) this._emit(this.glow, p.m.position, 1, { color: col, alpha: 0.75, life: 0.3, speed: 0.15, size: 0.2, sizeEnd: 0.04, gravity: 0, radius: 0.03 });
      }
    });
    // 2. 绕身：三张符纸绕敌军旋转、缓缓收紧上升
    sfx('magic', 0.4);
    await this._spAnim(0.55, t => {
      for (const p of papers) {
        const c = this._spPos(p.x);
        const a = p.j * 2.094 + t * 10 + p.ph * 0.2, r = 1.0 - t * 0.4;
        p.m.position.set(c.x + Math.cos(a) * r, c.y + 1.1 + t * 0.5 + Math.sin(t * 7 + p.j * 2) * 0.12, c.z + Math.sin(a) * r);
        p.m.scale.x = 0.34 * Math.cos(t * 12 + p.ph);
      }
      for (const x of list) if (Math.random() < 0.6) this._emit(this.glow, this._spPos(x, 0.3 + Math.random() * 1.2), 1, { color: col, color2: C(1, 1, 1), mix: 0.25, alpha: 0.9, life: 0.5, speed: 0.5, size: 0.24, sizeEnd: 0.08, gravity: -0.4, radius: 0.5 });
    });
    // 3. 符燃：纸片化作紫焰与金屑，敌军中术
    for (const p of papers) {
      this._emit(this.glow, p.m.position, 10, { color: col, color2: C(1, 0.85, 0.45), mix: 0.45, alpha: 1, life: 0.55, speed: 1.8, size: 0.26, sizeEnd: 0.05, gravity: -0.3, radius: 0.12, lifeVar: 0.3 });
      this._spFree(p.m);
    }
    for (const x of list) {
      const vv = this.vis(x); if (vv) { vv.flashHit(); vv.tint(ctx.color, 1); }
      this._spRing(this._spPos(x), ctx.color, 0.4, 1.5, 0.45, { alpha: 0.9 });
    }
    this._spFlash('rgba(190,140,255,1)', 0.16, 0.3);
    ctx.hitAll();
    this._spGlyph(this._spPos(ctx.target).add(new THREE.Vector3(0, 3.0, 0)), ctx.glyph, ctx.color);
    await this._sleep(0.55);
  };

  // ---- shield 护盾：每支受益部队升起六角光罩 ----
  BV._sp_shield = async function (ctx) {
    const col = this._spColor(ctx.color);
    sfx('horn', 0.5); sfx('duel', 0.5);
    await this._spCharge(ctx, 0.2);
    const allies = ctx.targets.filter(x => x.side === ctx.u.side);
    if (!allies.length) allies.push(ctx.u);
    const domes = [];
    for (const x of allies) {
      const g = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2);
      const mat = spShader(SP_DOME_FS, col, { uScan: { value: 0 } }, SP_DOME_VS);
      mat.side = THREE.FrontSide;
      const d = new THREE.Mesh(g, mat);
      d.position.copy(this._spPos(x, 0.05));
      this._spAdd(d, 21);
      domes.push(d);
      this._spRing(this._spPos(x), ctx.color, 0.4, 1.9, 0.5);
      const vv = this.vis(x); if (vv) vv.tint(ctx.color, 0.9);
    }
    await this._spAnim(1.0, k => {
      const s = (k < 0.2 ? spEase(k / 0.2) : 1) * 1.45;
      for (const d of domes) {
        d.scale.set(s, s * 0.95, s);
        d.material.uniforms.uScan.value = (k * 1.6) % 1.1;
        d.material.uniforms.uOpacity.value = k < 0.65 ? 1 : (1 - k) / 0.35;
      }
      if (k > 0.15 && k < 0.2) { for (const x of allies) this._spSparks(this._spPos(x, 1.3), '#ffffff', 10, 2, 0.15); }
    });
    for (const d of domes) this._spFree(d);
    ctx.hitAll();
    this._spGlyph(this._spPos(ctx.u, 3.2), ctx.glyph, ctx.color, 3.8);
    await this._sleep(0.3);
  };

  // ---- heal 治愈之光：柔和光柱与上升的十字光点 ----
  BV._sp_heal = async function (ctx) {
    const col = this._spColor(ctx.color);
    const area = this._spAreaTiles(ctx, 1);
    this._spTiles(area, ctx.color, 1.4, 0.4);
    sfx('magic', 0.6);
    if (ctx.v) ctx.v.tint(ctx.color, 0.8);
    // 施展者撒出一道药光飞向目标
    const a = this._spPos(ctx.u, 1), b = this._spPos(ctx.target, 1);
    if (ctx.target !== ctx.u) {
      const mid = a.clone().lerp(b, 0.5); mid.y += 2.2;
      await this._spTrail(k => spBezier(a, mid, b, k), 0.35, 4, { color: col, color2: C(1, 1, 1), mix: 0.4, alpha: 1, life: 0.45, speed: 0.3, size: 0.32, sizeEnd: 0.1, gravity: 0, radius: 0.08, head: 0.9 });
    }
    const allies = ctx.targets.filter(x => x.side === ctx.u.side);
    if (!allies.length) allies.push(ctx.target);
    for (const x of allies) {
      const p = this._spPos(x);
      this._spPillar(p, ctx.color, 0.7, 4, 1.0, 0.6);
      this._spRing(p, ctx.color, 0.3, 1.7, 0.7);
      const vv = this.vis(x); if (vv) vv.tint(ctx.color, 1);
      this._emitter(this.glow, p.clone().add(new THREE.Vector3(0, 0.2, 0)), 18, { color: col, color2: C(1, 1, 1), mix: 0.5, alpha: 1, life: 1.0, speed: 1.3, size: 0.3, sizeEnd: 0.5, gravity: -0.15, box: { x: 1.2, y: 0.2, z: 1.2 }, jitter: 0.15, lifeVar: 0.3 }, 0.8);
    }
    this._spLight(b, ctx.color, 5, 0.8);
    ctx.hitAll();
    this._spGlyph(b.clone().add(new THREE.Vector3(0, 2.4, 0)), ctx.glyph, ctx.color);
    await this._sleep(0.95);
  };

  // ---- poison 毒雾：毒瓶抛出，绿雾翻滚 ----
  BV._sp_poison = async function (ctx) {
    const area = this._spAreaTiles(ctx, 1);
    const col = this._spColor(ctx.color);
    const a = this._spPos(ctx.u, 1.1), b = this._spPos(ctx.target, 0.4);
    const mid = a.clone().lerp(b, 0.5); mid.y += 3.2;
    await this._spCharge(ctx, 0.2);
    await this._spTrail(k => spBezier(a, mid, b, k), 0.4, 3, { color: col, alpha: 1, life: 0.4, speed: 0.2, size: 0.3, sizeEnd: 0.1, gravity: 0, radius: 0.05, head: 0.8, headColor: C(0.75, 1, 0.5) });
    sfx('fire', 0.4);
    this._spTiles(area, ctx.color, 1.3, 0.5);
    this._spRing(this._spPos(ctx.target), ctx.color, 0.4, 3.4, 0.7);
    for (const tl of area) {
      const p = this.tile(tl.x, tl.y);
      this._emitter(this.dust, p.clone().add(new THREE.Vector3(0, 0.4, 0)), 14, {
        color: C(0.42, 0.75, 0.25), color2: C(0.5, 0.32, 0.6), mix: 0.3, colorEnd: C(0.25, 0.4, 0.18), alpha: 0.55, life: 1.3, speed: 0.7, size: 1.2, sizeEnd: 2.6, gravity: -0.02,
        box: { x: 1.6, y: 0.3, z: 1.6 }, jitter: 0.5, lifeVar: 0.3, drag: 0.6, fadeIn: 0.15,
      }, 0.9);
      this._emitter(this.glow, p.clone().add(new THREE.Vector3(0, 0.2, 0)), 10, { color: C(0.7, 1, 0.4), alpha: 0.9, life: 0.8, speed: 1.0, size: 0.16, sizeEnd: 0.4, gravity: -0.2, box: { x: 1.4, y: 0.2, z: 1.4 }, jitter: 0.1 }, 0.9);
    }
    for (const x of ctx.targets) { if (x.side === ctx.u.side) continue; const vv = this.vis(x); if (vv) { vv.flashHit(); vv.tint(ctx.color, 1); } }
    ctx.hitAll();
    this._spGlyph(this._spPos(ctx.target, 3.0), ctx.glyph, ctx.color);
    await this._sleep(0.85);
  };

  // ---- shadow 暗影刺杀：施展者化作黑烟，一道暗光掠过，血色十字 ----
  BV._sp_shadow = async function (ctx) {
    const v = ctx.v, t = ctx.target, res = ctx.res;
    const a = this._spPos(ctx.u, 0.6), b = this._spPos(t, 0.8);
    this._spDim(0.45, 1.3);
    sfx('magic', 0.5);
    const dark = C(0.12, 0.08, 0.16);
    this._emit(this.dust, a, 26, { color: dark, colorEnd: C(0.25, 0.2, 0.3), alpha: 0.8, life: 0.9, speed: 1.4, size: 0.9, sizeEnd: 2.0, gravity: -0.05, radius: 0.6, drag: 1.6 });
    if (v) v.group.visible = false;
    const killed = !!(res && res.killed === t);
    try {
    await this._sleep(0.18);
    await this._spTrail(k => a.clone().lerp(b, k), 0.16, 5, { color: this._spColor(ctx.color), alpha: 1, life: 0.3, speed: 0.2, size: 0.45, sizeEnd: 0.1, gravity: 0, radius: 0.1, head: 1.0, headColor: C(1, 0.5, 0.7), linear: true });
    sfx('hit', 1);
    this._spArc(b, '#ff2a4a', { radius: 1.2, width: 0.3, tilt: -0.8, sweep: 2.2, start: -0.1, dur: 0.35, len: 0.5 });
    this._spArc(b, '#ff2a4a', { radius: 1.2, width: 0.3, tilt: 0.8, sweep: 2.2, start: 0.9, dur: 0.35, len: 0.5 });
    if (killed) {
      this._emit(this.dust, this._spPos(t, 0.6), 30, { color: C(0.15, 0.05, 0.08), colorEnd: C(0.3, 0.2, 0.25), alpha: 0.8, life: 1.2, speed: 2, size: 1, sizeEnd: 2.4, gravity: -0.05, radius: 0.5, drag: 1.4 });
      this._spFlash('rgba(255,20,40,1)', 0.35, 0.4);
      this._spShake(0.35, 0.45);
    } else {
      this._spSparks(b, '#ffffff', 18, 3, 0.16);
      this._spShake(0.15, 0.2);
    }
    const tv = this.vis(t); if (tv) tv.flashHit();
    this._spRing(this._spPos(t), ctx.color, 0.3, 2.2, 0.45);
    ctx.hitAll();
    await this._sleep(0.22);
    } finally {
      if (v && !this.disposed) { v.group.visible = true; this._spGhost(v, ctx.color, 0.4, 0.6); this._emit(this.dust, a, 14, { color: dark, alpha: 0.7, life: 0.6, speed: 1, size: 0.7, sizeEnd: 1.6, gravity: 0, radius: 0.5, drag: 2 }); }
    }
    this._spGlyph(this._spPos(t, 3.0), ctx.glyph, killed ? '#ff3355' : ctx.color, killed ? 4 : 3.2);
    await this._sleep(0.5);
  };

  // ---- drain 吸魂：重击后，敌军的魂光汇入施展者 ----
  BV._sp_drain = async function (ctx) {
    const t = ctx.target;
    const col = this._spColor(ctx.color);
    await this._spCharge(ctx, 0.2);
    await this._spLunge(ctx, 0.45, 0.13);
    const b = this._spPos(t, 0.9);
    sfx('hit', 0.9);
    this._spArc(b, ctx.color, { radius: 1.3, width: 0.5, tilt: -0.7, sweep: 2.4, start: -0.2, dur: 0.4 });
    this._spImpact(t, ctx.color, true);
    this._spShake(0.2, 0.25);
    ctx.hitAll();
    await this._sleep(0.15);
    const a = this._spPos(ctx.u, 0.9);
    sfx('magic', 0.6);
    for (let s = 0; s < 3; s++) {
      const mid = a.clone().lerp(b, 0.5); mid.y += 1.5 + s * 0.6; mid.x += (s - 1) * 1.2;
      this._spTrail(k => spBezier(b, mid, a, k), 0.45, 3, { color: col, color2: C(1, 0.85, 0.9), mix: 0.4, alpha: 1, life: 0.4, speed: 0.2, size: 0.32, sizeEnd: 0.1, gravity: 0, radius: 0.06, head: 0.7 });
    }
    await this._sleep(0.45);
    if (ctx.v) ctx.v.tint(ctx.color, 1);
    this._spRing(this._spPos(ctx.u), ctx.color, 1.8, 0.4, 0.35);
    this._spPillar(this._spPos(ctx.u), ctx.color, 0.6, 3, 0.6, 0.6);
    this._spGlyph(this._spPos(ctx.u, 3.0), ctx.glyph, ctx.color);
    await this._sleep(0.4);
  };

  // ---- haste 疾风：脚下青色旋风；受令友军身上风痕沿前进方向疾掠而过，身后拖出三重残影 ----
  BV._sp_haste = async function (ctx) {
    const c = this._spPos(ctx.u);
    const col = this._spColor(ctx.color);
    sfx('march', 0.6); sfx('magic', 0.4);
    const R = ((ctx.res && ctx.res.sp ? ctx.res.sp.radius : 2) * T) + 0.6;
    this._spRing(c, ctx.color, 0.5, R, 0.7);
    this._spRing(c, ctx.color, 0.4, 2.2, 1.0, { tex: spSwirlTex(), spin: 10, hold: true, alpha: 0.75 });
    if (ctx.v) ctx.v.tint(ctx.color, 1);
    const allies = ctx.targets.filter(x => x.side === ctx.u.side && x !== ctx.u);
    const list = allies.length ? allies : [ctx.u];
    // 前进方向：朝最近的敌军（没有则朝对方阵地）
    const units = this.model && this.model.units ? this.model.units : [];
    const dirOf = x => {
      let best = null, bd = 1e9;
      for (const e of units) if (e.alive && e.side !== x.side) { const d = Math.abs(e.x - x.x) + Math.abs(e.y - x.y); if (d < bd) { bd = d; best = e; } }
      const p = this._spPos(x);
      const d = best ? this._spPos(best).sub(p) : new THREE.Vector3(x.side === 0 ? 1 : -1, 0, 0);
      d.y = 0;
      if (d.lengthSq() < 1e-6) d.set(1, 0, 0);
      return d.normalize();
    };
    // 风痕：细长的发光带（平躺、长轴沿前进方向），从身后掠到身前
    const geo = new THREE.PlaneGeometry(1.5, 0.07);
    const tex = spStreakTex();
    const streaks = [], dirs = new Map();
    for (const x of list) {
      const d = dirOf(x), side = new THREE.Vector3(d.z, 0, -d.x), up = new THREE.Vector3(0, 1, 0);
      const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(d, side, up));
      for (let i = 0; i < 9; i++) {
        const mat = new THREE.MeshBasicMaterial({ map: tex, color: i % 3 === 0 ? C(1, 1, 1) : col, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
        const m = new THREE.Mesh(geo, mat);
        m.userData.keepGeo = true;
        m.quaternion.copy(q);
        this._spAdd(m, 20);
        streaks.push({ m, x, d, side, t0: i * 0.07 + Math.random() * 0.04, off: (Math.random() - 0.5) * 1.5, h: 0.25 + Math.random() * 1.3 });
      }
      dirs.set(x, d);
    }
    let ghosted = false;
    await this._spAnim(0.95, k => {
      const t = k * 0.95;
      for (const s of streaks) {
        const u = M.clamp01((t - s.t0) / 0.3);
        const p = this._spPos(s.x);
        s.m.position.copy(p).addScaledVector(s.d, -2.0 + u * 4.0).addScaledVector(s.side, s.off);
        s.m.position.y = p.y + s.h;
        s.m.material.opacity = u <= 0 || u >= 1 ? 0 : Math.sin(u * Math.PI) * 0.95;
      }
      if (!ghosted && t > 0.25) {
        ghosted = true;
        for (const x of list) {
          const vv = this.vis(x);
          if (vv) { vv.tint(ctx.color, 1); for (let j = 1; j <= 3; j++) this._spGhostAt(vv, ctx.color, 0.6, 0.5 - j * 0.12, dirs.get(x).clone().multiplyScalar(-0.45 * j)); }
          this._spRing(this._spPos(x), ctx.color, 0.3, 1.8, 0.45);
          this._spDust(this._spPos(x, 0.15), 6, 2.4);
        }
      }
    });
    for (const s of streaks) this._spFree(s.m);
    geo.dispose();
    ctx.hitAll();
    this._spGlyph(c.clone().add(new THREE.Vector3(0, 3.1, 0)), ctx.glyph, ctx.color);
    await this._sleep(0.45);
  };
  // 残影：在部队位置偏移 off 处放一具半透明的同形网格，life 秒内淡出
  BV._spGhostAt = function (v, cssColor, life, alpha, off) {
    if (!v) return;
    const mat = new THREE.MeshBasicMaterial({ color: this._spColor(cssColor), transparent: true, opacity: alpha, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const own = !v._mesh;
    const m = new THREE.Mesh(own ? v.ghostGeometry() : v._mesh.geometry, mat);
    m.userData.keepGeo = !own;
    m.position.copy(v.group.position).add(off);
    m.rotation.copy(v.group.rotation);
    this._spAdd(m, 9);
    this._spAnim(life, t => { mat.opacity = alpha * (1 - t); }).then(() => this._spFree(m));
  };

  // ---- claw 猛虎爪痕：三道平行爪痕撕裂敌阵；以自身为中心的招式（威吓）则兽影扑向周围每支敌军 ----
  BV._spClawMarks = function (pos, cssColor, s) {
    s = s || 1;
    const R = 2.6 * s, sweep = 0.9, tilt = -0.65 + (Math.random() - 0.5) * 0.35;
    const start = Math.PI / 2 - sweep / 2;
    for (let i = 0; i < 3; i++) {
      const r = R + (i - 1) * 0.4 * s;
      setTimeout(() => {
        if (this.disposed) return;
        this._spArc(pos, cssColor, { radius: r, width: 0.42 * s, start, sweep, tilt, mid: R, dur: 0.6, len: 1.0, stay: true });
        this._spArc(pos, '#ffffff', { radius: r + 0.07 * s, width: 0.14 * s, start, sweep, tilt, mid: R, dur: 0.45, len: 1.0, stay: true });
      }, i * 45);
    }
  };
  BV._sp_claw = async function (ctx) {
    const col = this._spColor(ctx.color);
    const selfCentered = !ctx.target || ctx.target === ctx.u;
    if (selfCentered) {
      const c = this._spPos(ctx.u);
      const R = (ctx.res && ctx.res.sp ? ctx.res.sp.radius || 1 : 1) * T + 1;
      await this._spCharge(ctx, 0.3);
      sfx('horn', 0.8); sfx('rock', 0.5);
      this._spRing(c, ctx.color, 0.6, R, 0.55);
      this._spRing(c, '#ffffff', 0.4, R * 0.7, 0.4);
      this._spShake(0.35, 0.5);
      this._spDust(this._spPos(ctx.u, 0.2), 18, 3.5);
      const foes = ctx.targets.filter(x => x.side !== ctx.u.side);
      for (const x of foes) {
        const a = this._spPos(ctx.u, 0.7), b = this._spPos(x, 0.8);
        const mid = a.clone().lerp(b, 0.5); mid.y += 1.2;
        await this._spTrail(k => spBezier(a, mid, b, k), 0.15, 5, { color: col, color2: C(1, 1, 1), mix: 0.3, alpha: 1, life: 0.35, speed: 0.4, size: 0.42, sizeEnd: 0.1, gravity: 0, radius: 0.12, head: 1.6 });
        sfx('hit', 0.7);
        this._spClawMarks(this._spPos(x, 0.9), ctx.color, 0.8);
        this._spImpact(x, ctx.color, false);
        ctx.hitUnit(x);
      }
      ctx.hitAll();
      this._spGlyph(this._spPos(ctx.u, 3.1), ctx.glyph, ctx.color, 4);
      await this._sleep(0.6);
      return;
    }
    const t = ctx.target;
    await this._spCharge(ctx, 0.26);
    sfx('horn', 0.5);
    await this._spLunge(ctx, 0.55, 0.13);
    const p = this._spPos(t, 0.9);
    sfx('hit', 1); sfx('rock', 0.4);
    this._spClawMarks(p, ctx.color, 1.15);
    await this._sleep(0.1);
    this._spImpact(t, ctx.color, true);
    this._spRing(this._spPos(t), ctx.color, 0.4, 3.0, 0.55);
    this._spLight(p, ctx.color, 7, 0.3);
    this._spShake(0.3, 0.4);
    this._spFlash('rgba(255,190,120,1)', 0.2, 0.22);
    ctx.hitAll();
    this._spGlyph(this._spPos(t, 3.2), ctx.glyph, ctx.color, 4);
    await this._sleep(0.6);
  };

  // ---- rock 落石：巨石自山头滚落，砸进范围内各格，尘土飞扬 ----
  BV._sp_rock = async function (ctx) {
    const area = this._spAreaTiles(ctx, 1);
    const col = this._spColor(ctx.color);
    this._spTiles(area, ctx.color, 1.6, 0.45);
    await this._spCharge(ctx, 0.22);
    sfx('rock', 0.5);
    const mat = SG.Gfx.lowPoly();
    const rocks = [];
    const main = ctx.target || area[0];
    const tiles = [main].concat(area.filter(q => q.x !== main.x || q.y !== main.y));
    const n = M.clamp(tiles.length * 2 + 2, 6, 16);
    for (let i = 0; i < n; i++) {
      const tl = tiles[i < 3 ? 0 : (i - 2) % tiles.length];
      const g = this.tile(tl.x, tl.y);
      const r = (i < 3 ? 0.42 : 0.28) + Math.random() * 0.22;
      const mb = new SG.MeshBuilder();
      const sh = 0.45 + Math.random() * 0.15;
      mb.blob(V(0, 0, 0), V(r, r * 0.85, r), C(sh * 1.05, sh, sh * 0.9), i * 7 + 3);
      const go = SG.Gfx.mesh(mb.toGeometry(), mat, { castShadow: true, receiveShadow: false });
      go.userData.keepMat = true;
      const land = g.clone().add(V((Math.random() - 0.5) * 1.3, r * 0.6, (Math.random() - 0.5) * 1.3));
      // 自镜头一侧的高处斜落
      const from = land.clone().add(V(-1.5 + Math.random() * 3, 8 + Math.random() * 2, -2 - Math.random() * 1.5));
      go.position.copy(from);
      go.visible = false;
      this._spAdd(go);
      rocks.push({ go, from, land, tile: tl, delay: i * 0.045 + (i < 3 ? 0 : 0.12), dur: 0.42 + Math.random() * 0.08, landed: false, spin: V(Math.random() * 9, Math.random() * 6, Math.random() * 9) });
    }
    const hitTiles = new Set();
    await this._spAnim(1.15, k => {
      const el = k * 1.15;
      for (const rk of rocks) {
        const q = (el - rk.delay) / rk.dur;
        if (q <= 0) continue;
        rk.go.visible = true;
        if (q < 1) {
          const e = q * q;   // 自由落体：加速
          rk.go.position.lerpVectors(rk.from, rk.land, e);
          rk.go.rotation.set(rk.spin.x * q, rk.spin.y * q, rk.spin.z * q);
          if (Math.random() < 0.6) this._emit(this.dust, rk.go.position, 1, { color: C(0.55, 0.5, 0.44), alpha: 0.35, life: 0.4, speed: 0.1, size: 0.5, sizeEnd: 1.1, gravity: 0, radius: 0.1 });
        } else if (!rk.landed) {
          rk.landed = true;
          rk.go.position.copy(rk.land);
          this._rockImpact(rk.land);
          this._spDust(rk.land, 6, 2.4);
          this._emit(this.glow, rk.land, 6, { color: col, color2: C(1, 0.9, 0.7), mix: 0.5, alpha: 1, life: 0.35, speed: 3, size: 0.16, gravity: 0.8, radius: 0.15 });
          this._spShake(0.16, 0.18);
          const key = rk.tile.x + ',' + rk.tile.y;
          if (!hitTiles.has(key)) {
            hitTiles.add(key);
            sfx('rock', 0.6);
            this._spRing(this.tile(rk.tile.x, rk.tile.y), ctx.color, 0.3, 2.0, 0.4);
            for (const h of ctx.hits) if (h.unit.x === rk.tile.x && h.unit.y === rk.tile.y) { const vv = this.vis(h.unit); if (vv) vv.flashHit(); ctx.hitUnit(h.unit); }
          }
        } else {
          // 落地后略微下沉、渐隐
          const s = M.clamp01(1 - (q - 1) * 1.6);
          rk.go.scale.setScalar(Math.max(0.001, s));
        }
      }
    });
    for (const rk of rocks) this._spFree(rk.go);
    this.smoke(this._spPos(main));
    ctx.hitAll();
    this._spGlyph(this._spPos(main, 3.0), ctx.glyph, ctx.color);
    await this._sleep(0.4);
  };

  BattleView.Origin = ORIGIN;
  BattleView.T = T;
  // 第四版：战场的缺省时刻（温暖的午后，与战略地图的 16.3 时相近；SG.LP.Mood 的小时数）
  BattleView.MOOD_HOUR = 16.0;
  // 第四版：棋盘上的树换用远景模型的镜头距离（游戏缺省 38、可拉近到 12）；TREE_LOD = 'near' | 'far' 强制（测试用）
  // 修订：按块切换——块中心到镜头的距离（世界单位）；BattleView.PROP_CHUNK_TILES：近景树的分块边长（格）
  BattleView.TREE_LOD_DIST = 20;
  // 第三轮：被树挡住的部队周围在树上挖洞（Lanternvale 的 cut-outs）；false = 退回整棵树抖动溶到 35%（构建棋盘时读取）
  BattleView.TREE_CUTOUTS = true;
  BattleView.PROP_CHUNK_TILES = 5;
  // 各文化的花木与小景（SG.LPProps.flora）：FLORA = false 关掉（一律按群落种原来的树）；FLORA_PROP_RATE：平原空格里摆小景的比例
  BattleView.FLORA = true;
  BattleView.FLORA_PROP_RATE = 0.07;
  BattleView.TREE_LOD = null;

  SG.BattleView = BattleView;
  SG.UnitVisual = UnitVisual;
})();
