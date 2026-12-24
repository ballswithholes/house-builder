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
