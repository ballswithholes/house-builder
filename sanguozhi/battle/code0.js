/* ==== js/core.js ==== */
'use strict';
/* ==========================================================================
   三国志II 霸王的大陆 · 网页版 · 共享工具
   全局命名空间 SG。数学函数与 Unity 的 Mathf / Random 语义一致，
   以便从 C# 逐行移植。
   ========================================================================== */
(function () {
  const SG = (window.SG = window.SG || {});

  // ---------------------------------------------------------------- Mathf --
  const M = {
    PI: Math.PI,
    clamp(v, a, b) { return v < a ? a : v > b ? b : v; },
    clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; },
    lerp(a, b, t) { return a + (b - a) * M.clamp01(t); },
    lerpUnclamped(a, b, t) { return a + (b - a) * t; },
    inverseLerp(a, b, v) { return a === b ? 0 : M.clamp01((v - a) / (b - a)); },
    // Unity Mathf.SmoothStep(from, to, t)
    smoothStep(from, to, t) { t = M.clamp01(t); t = -2 * t * t * t + 3 * t * t; return to * t + from * (1 - t); },
    // Unity Mathf.RoundToInt 使用银行家舍入；这里与之一致
    roundToInt(f) {
      const r = Math.round(f);
      if (Math.abs(f % 1) === 0.5) return 2 * Math.round(f / 2);
      return r;
    },
    ceilToInt(f) { return Math.ceil(f); },
    floorToInt(f) { return Math.floor(f); },
    // C# 整数除法（向零截断）。移植 C# 的 int / int 时必须使用它。
    idiv(a, b) { return Math.trunc(a / b); },
    repeat(t, len) { return t - Math.floor(t / len) * len; },
    lerpAngle(a, b, t) {
      let d = M.repeat(b - a, 360);
      if (d > 180) d -= 360;
      return a + d * M.clamp01(t);
    },
    deg2rad: Math.PI / 180,
    rad2deg: 180 / Math.PI,
  };
  SG.M = M;

  // ---------------------------------------------------------- Perlin 噪声 --
  // 与 Unity Mathf.PerlinNoise 相同的接口与输出尺度：原始噪声按 Unity 的
  // (n + 0.69) / 1.483 归一化（整数坐标处为 0.4652731，均值约 0.465），
  // 不做截断——与 Unity 一样，返回值可能略小于 0 或略大于 1。
  // C# 中的阈值（如 BattleModel 的 0.72 / 0.6 / 0.62）都基于这一尺度。
  const perm = new Uint8Array(512);
  (function () {
    const p = [];
    for (let i = 0; i < 256; i++) p.push(i);
    let s = 1337;
    for (let i = 255; i > 0; i--) {
      s = (s * 16807) % 2147483647;
      const j = s % (i + 1);
      const t = p[i]; p[i] = p[j]; p[j] = t;
    }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  })();
  function fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
  function grad(h, x, y) {
    switch (h & 7) {
      case 0: return x + y; case 1: return -x + y; case 2: return x - y; case 3: return -x - y;
      case 4: return x; case 5: return -x; case 6: return y; default: return -y;
    }
  }
  M.perlinNoise = function (x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const X = xi & 255, Y = yi & 255;
    const xf = x - xi, yf = y - yi;
    const u = fade(xf), v = fade(yf);
    const aa = perm[perm[X] + Y], ab = perm[perm[X] + Y + 1], ba = perm[perm[X + 1] + Y], bb = perm[perm[X + 1] + Y + 1];
    const x1 = grad(aa, xf, yf) + (grad(ba, xf - 1, yf) - grad(aa, xf, yf)) * u;
    const x2 = grad(ab, xf, yf - 1) + (grad(bb, xf - 1, yf - 1) - grad(ab, xf, yf - 1)) * u;
    const n = x1 + (x2 - x1) * v; // 约 [-1, 1]
    return (n + 0.69) / 1.483;
  };

  // --------------------------------------------------------------- Random --
  // UnityEngine.Random 的语义：rangeInt(min, max) 不含 max；rangeFloat 含两端
  let rng = Math.random;
  SG.Random = {
    value() { return rng(); },
    rangeInt(min, maxExclusive) { if (maxExclusive <= min) return min; return min + Math.floor(rng() * (maxExclusive - min)); },
    rangeFloat(min, max) { return min + rng() * (max - min); },
    // 测试用：可复现的随机数
    seed(s) {
      let a = s >>> 0;
      rng = function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    },
    reset() { rng = Math.random; },
    // 武林大会等「不许惊动主随机流」的结算：swap(fn) 换成另一条流并返回原来的，restore(prev) 换回
    swap(fn) { const prev = rng; if (typeof fn === 'function') rng = fn; return prev; },
    restore(prev) { if (typeof prev === 'function') rng = prev; },
  };
  // System.Random(seed) 的替代：返回 nextDouble() / next(maxExclusive) / next(min, maxExclusive)
  SG.SeededRandom = function (seed) {
    let a = (seed | 0) ^ 0x9e3779b9;
    const f = function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    return {
      nextDouble: f,
      next(a1, b1) { if (b1 === undefined) return Math.floor(f() * a1); return a1 + Math.floor(f() * (b1 - a1)); },
    };
  };

  // ------------------------------------------------------------- 异步计时 --
  // 协程 → async/await
  SG.sleep = function (ms) { return new Promise(r => setTimeout(r, ms)); };
  SG.wait = function (seconds) { return SG.sleep(seconds * 1000); };
  SG.frame = function () { return new Promise(r => requestAnimationFrame(() => r())); };
  // 按帧推进的动画：fn(t) 其中 t 从 0 到 1，持续 seconds 秒
  SG.animate = async function (seconds, fn) {
    const start = performance.now();
    for (;;) {
      const t = Math.min(1, (performance.now() - start) / 1000 / seconds);
      fn(t);
      if (t >= 1) return;
      await SG.frame();
    }
  };

  // ------------------------------------------------------------- 颜色工具 --
  SG.hexToRgb = function (hex) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h.slice(0, 6), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  };
  SG.rgbToHex = function (r, g, b) {
    const c = v => Math.round(M.clamp01(v) * 255).toString(16).padStart(2, '0');
    return '#' + c(r) + c(g) + c(b);
  };
  SG.esc = function (s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); };

  // ------------------------------------------------------------- 文化代号 --
  // DESIGN-V2 §6 的 15 种基础文化 + 第三版新增的 india（天竺诸国）、africa（阿克苏姆、库施）、moor（毛里人 / 巴夸特）。
  // 某个模块没有某文化的专门外观时，用 SG.cultureBase(code) 取它的回退文化（唯一的回退表）：
  //   india → seasia，africa → arab，moor → arab；基础文化返回自身；未知 / 空 → han。
  // 已有专门外观的模块应先查 code 本身，查不到再查 cultureBase(code)。
  const CULTURE_BASE = {
    han: 'han', nanman: 'nanman', wa: 'wa', yi: 'yi', korea: 'korea', steppe: 'steppe', seasia: 'seasia', tarim: 'tarim', kushan: 'kushan',
    persia: 'persia', arab: 'arab', roman: 'roman', celt: 'celt', german: 'german', sarmatian: 'sarmatian',
    india: 'seasia', africa: 'arab', moor: 'arab',
  };
  SG.CULTURES = Object.keys(CULTURE_BASE);
  SG.cultureBase = function (code) { return (code && CULTURE_BASE[code]) || 'han'; };

  // ------------------------------------------------------------- 坐标约定 --
  // Unity 为左手系（z 向北）。three.js 为右手系。
  // 约定：世界坐标 three = (unityX, unityY, -unityZ)。地图坐标 (mapX, mapY) 对应 unity (x, *, z=mapY)。
  SG.U = function (x, y, z) { return new THREE.Vector3(x, y, -z); };
  // Unity 绕 y 轴旋转角（度）→ three.js rotation.y（弧度）
  SG.yawToThree = function (unityDegrees) { return -unityDegrees * M.deg2rad; };

  SG.isTouch = (typeof window !== 'undefined') && (('ontouchstart' in window) || (window.matchMedia && matchMedia('(pointer: coarse)').matches));
})();

;
/* ==== js/registry.js ==== */
'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 第四版 · 共享登记表（INTEGRATION §10）
   纯逻辑，无 THREE / DOM，Node 可测。紧接 core.js 载入：所有模块（规则、数据、界面）都可以在
   拥有者模块载入之前登记自己的条目，拥有者模块再在此基础上扩展（不要整个替换这些对象）。

   SG.Events                     事件总线（规则层的「之后」钩子：攻城、俘虏、继承、指令……）
     on(name, fn) → off()        emit(name, ...args)        has(name)
     无监听者时 emit 什么也不做；监听者不得取 SG.Random（关掉的系统不取随机数，INTEGRATION §1.2）。
     规则层发出的事件（js/model.js、js/strategy-ai.js）：
       'command'            (cmd, res)            每条指令结束、Commands.lastResult 写好之后（= Commands.onCommand）
       'faction.death'      (fid)                 势力灭亡（GameState.checkFactionDeath）
       'conquest.prepare'   (s)                   出征（Conquest.prepare 之后）
       'conquest.resolved'  (s)                   自动结算之后（Conquest.autoResolve）
       'conquest.apply'     (s, { attacker, defender, won })   归属、撤退、俘虏结算之后（Conquest.apply）
       'captive.taken'      (s, gen)              俘虏登记
       'captive.released'   (gen)                 'captive.executed' (gen, { faction, wasRuler })
       'faction.succession' (fid, heir)           继承（heir = null 表示无人继承）
       'month.phase'        (name, ctx)           月末流程每一相开始时（StrategyAI.endMonth，INTEGRATION §6.3）

   SG.Settings                   设置登记表（UI-V4 §7；第 51–53 行由 ENGAGEMENT / TOURNAMENT 登记）
     define(def) → def           def = { id, tab, order, label, sub, type: 'seg'|'slider'|'toggle'|'button',
                                         options, min, max, step, format, default, store: { key, path }, apply, when, owner, row }
     get(id) → value             set(id, v)                 on(id, fn) → off()
     rows(tab?) → [def]          reset(tab?)                export() → { id: value }      import(obj)
     tabs                        ['audio', 'video', 'game', 'camera', 'controls', 'access']（音频 画面 游戏 镜头 操作 辅助）
     每行的值存在拥有者自己的 localStorage 键（store.key，JSON 对象，store.path 为其中的字段），读写一律 try / catch，
     存不了时退回内存中的值（隐私模式）。js/settings.js（界面）在此之上登记界面自己的行并渲染，不替换本对象。

   SG.Clock                      一天一个时钟（INTEGRATION §10.7；地图光照、城池视图、界面 --night 共用）
     hour() → 0–24               玩家回合：7 + 13 × 已用令牌 / 本月令牌；电脑回合与新闻 20.5；换月 6（黎明）
                                 （新闻 / 黎明在界面 setPhase('day') 时结束；玩家用掉第一枚令牌时也自动结束）
     monthStart(g, n?)           记下本月令牌数 n（缺省 g.tokens；StrategyAI.endMonth 结束时与开局 / 读档时调用）
     setPhase('day'|'ai'|'news'|'dawn')     set(h) / restore()（自己安排时间的演出：武林大会 10:00–20:00）
     night() → 0…1               由 hour() 推出的夜色（界面 --night 用）

   SG.Reg.<name>                 其余登记表（各拥有者模块的门面在其上扩展）：
     voiceCues  (AUDIO-V4 §B2，INTEGRATION §10.2)   stings (DOMESTIC-FX §8，§10.3)   icons (UI-V4 §3.6，§10.4)
     clips (COMBAT-V4 §13.1，§10.5)                 sfx (§10.6：前缀 ui- item- duel- fx- crowd-，重复即抛错)
     cards (ENGAGEMENT §5.1 定期卡的优先级)
     每个：def(id, value) → value（重复：unique 的表抛错，其余覆盖）、get(id)、has(id)、ids()、list()、size()、
           on(fn) → off()（有新条目时通知）、remove(id)
   ========================================================================== */
(function () {
  const SG = (window.SG = window.SG || {});

  // ---------------------------------------------------------------- Events --
  if (!SG.Events) {
    const L = new Map();
    SG.Events = {
      on(name, fn) {
        if (typeof fn !== 'function') throw new Error('SG.Events.on: listener must be a function');
        if (!L.has(name)) L.set(name, []);
        L.get(name).push(fn);
        return () => { const a = L.get(name); if (!a) return; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); };
      },
      has(name) { const a = L.get(name); return !!(a && a.length); },
      emit(name, a, b, c, d) {
        const arr = L.get(name);
        if (!arr || !arr.length) return;
        for (const fn of arr.slice()) {
          try { fn(a, b, c, d); } catch (e) { if (typeof console !== 'undefined') console.error('SG.Events ' + name, e); }
        }
      },
      clear(name) { if (name) L.delete(name); else L.clear(); },
    };
  }

  // ---------------------------------------------------------------- generic registry --
  function createRegistry(name, opts) {
    opts = opts || {};
    const map = new Map();
    const subs = [];
    const R = {
      name,
      def(id, value) {
        if (typeof id !== 'string' || !id) throw new Error('SG.Reg.' + name + ': id must be a non-empty string');
        if (opts.check) opts.check(id, value);
        if (map.has(id) && opts.unique) throw new Error('SG.Reg.' + name + ': duplicate id ' + id);
        map.set(id, value === undefined ? true : value);
        for (const fn of subs.slice()) { try { fn(id, map.get(id)); } catch (e) { if (typeof console !== 'undefined') console.error(e); } }
        return map.get(id);
      },
      get(id) { return map.get(id); },
      has(id) { return map.has(id); },
      remove(id) { return map.delete(id); },
      ids() { return Array.from(map.keys()); },
      list() { return Array.from(map.values()); },
      size() { return map.size; },
      on(fn) { subs.push(fn); return () => { const i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; },
    };
    return R;
  }
  const SFX_PREFIX = ['ui-', 'item-', 'duel-', 'fx-', 'crowd-'];
  SG.Reg = SG.Reg || {};
  SG.Reg.create = createRegistry;
  const regs = {
    voiceCues: { unique: false },
    stings: { unique: false },
    icons: { unique: false },
    clips: { unique: false },
    cards: { unique: false },
    sfx: {
      unique: true,
      check(id) { if (!SFX_PREFIX.some(p => id.indexOf(p) === 0)) throw new Error('SG.Reg.sfx: id ' + id + ' must start with one of ' + SFX_PREFIX.join(' ')); },
    },
  };
  for (const k of Object.keys(regs)) if (!SG.Reg[k]) SG.Reg[k] = createRegistry(k, regs[k]);
  SG.Reg.SFX_PREFIX = SFX_PREFIX;

  // ---------------------------------------------------------------- Settings --
  function storage() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return null;
      return localStorage;
    } catch (e) { return null; }
  }
  if (!SG.Settings) {
    const defs = new Map();     // id → def
    const mem = new Map();      // id → value (in memory; the truth when storage is refused)
    const subs = new Map();     // id → [fn]
    const TABS = ['audio', 'video', 'game', 'camera', 'controls', 'access'];
    const TAB_ZH = { audio: '音频', video: '画面', game: '游戏', camera: '镜头', controls: '操作', access: '辅助' };
    const readObj = key => {
      const st = storage(); if (!st) return null;
      try { const t = st.getItem(key); if (!t) return {}; const o = JSON.parse(t); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
    };
    const writeObj = (key, o) => {
      const st = storage(); if (!st) return false;
      try { st.setItem(key, JSON.stringify(o)); return true; } catch (e) { return false; }
    };
    const valid = (d, v) => {
      if (v === undefined || v === null) return false;
      if (d.type === 'seg') return !d.options || d.options.some(o => (Array.isArray(o) ? o[0] : o) === v);
      if (d.type === 'toggle') return typeof v === 'boolean';
      if (d.type === 'slider') return typeof v === 'number' && isFinite(v) && (d.min === undefined || v >= d.min) && (d.max === undefined || v <= d.max);
      return true;
    };
    const stored = d => {
      if (!d.store || !d.store.key) return undefined;
      const o = readObj(d.store.key);
      if (!o) return undefined;
      return d.store.path ? o[d.store.path] : o.value;
    };
    const fire = (id, v) => {
      const d = defs.get(id);
      if (d && typeof d.apply === 'function') { try { d.apply(v); } catch (e) { if (typeof console !== 'undefined') console.error(e); } }
      for (const fn of (subs.get(id) || []).slice()) { try { fn(v, id); } catch (e) { if (typeof console !== 'undefined') console.error(e); } }
    };
    const Settings = {
      TABS, TAB_ZH,
      define(def) {
        if (!def || typeof def.id !== 'string' || !def.id) throw new Error('SG.Settings.define: id required');
        const d = Object.assign({ tab: 'game', order: 100, type: 'seg' }, def);
        if (TABS.indexOf(d.tab) < 0) throw new Error('SG.Settings.define: unknown tab ' + d.tab + ' for ' + d.id);
        defs.set(d.id, d);
        return d;
      },
      has(id) { return defs.has(id); },
      def(id) { return defs.get(id) || null; },
      get(id) {
        const d = defs.get(id);
        if (!d) return mem.has(id) ? mem.get(id) : undefined;
        if (d.type === 'button') return undefined;
        const s = stored(d);
        if (valid(d, s)) return s;
        if (mem.has(id) && valid(d, mem.get(id))) return mem.get(id);
        return typeof d.default === 'function' ? d.default() : d.default;
      },
      set(id, v) {
        const d = defs.get(id);
        if (d && !valid(d, v)) return false;
        mem.set(id, v);
        if (d && d.store && d.store.key) {
          const o = readObj(d.store.key) || {};
          if (d.store.path) o[d.store.path] = v; else o.value = v;
          writeObj(d.store.key, o);
        }
        fire(id, v);
        return true;
      },
      on(id, fn) {
        if (!subs.has(id)) subs.set(id, []);
        subs.get(id).push(fn);
        return () => { const a = subs.get(id); const i = a ? a.indexOf(fn) : -1; if (i >= 0) a.splice(i, 1); };
      },
      // 当前可见的行（when() 为假的行不显示），按 tab 再 order 排列
      rows(tab) {
        const out = [];
        for (const d of defs.values()) {
          if (tab && d.tab !== tab) continue;
          let show = true;
          if (typeof d.when === 'function') { try { show = !!d.when(); } catch (e) { show = false; } }
          if (show) out.push(d);
        }
        out.sort((a, b) => TABS.indexOf(a.tab) - TABS.indexOf(b.tab) || a.order - b.order || (a.row || 0) - (b.row || 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
        return out;
      },
      all() { return Array.from(defs.values()); },
      reset(tab) {
        for (const d of defs.values()) {
          if (tab && d.tab !== tab) continue;
          if (d.type === 'button' || d.default === undefined) continue;
          Settings.set(d.id, typeof d.default === 'function' ? d.default() : d.default);
        }
      },
      export() { const o = {}; for (const d of defs.values()) if (d.type !== 'button') o[d.id] = Settings.get(d.id); return o; },
      import(obj) { if (!obj) return; for (const k of Object.keys(obj)) if (defs.has(k)) Settings.set(k, obj[k]); },
    };
    SG.Settings = Settings;
  }
  SG.Reg.settings = SG.Settings;

  // ---------------------------------------------------------------- Clock --
  if (!SG.Clock) {
    let phase = 'day', total = 0, override = null;
    const stack = [];
    const Clock = {
      DAY_START: 7, DAY_LEN: 13, NIGHT: 20.5, DAWN: 6,
      monthStart(g, n) { g = g || SG.G; total = n > 0 ? n | 0 : g ? Math.max(0, g.tokens | 0) : 0; phase = 'day'; },
      setPhase(p) { if (['day', 'ai', 'news', 'dawn'].indexOf(p) < 0) throw new Error('SG.Clock.setPhase: ' + p); phase = p; },
      phase() { return phase; },
      total() { return total; },
      hour() {
        if (override !== null) return override;
        const g = SG.G;
        // the news / dawn of a new month end by themselves once the player spends a token (the screen normally calls
        // setPhase('day') when the news closes; this keeps the clock right if it does not)
        if ((phase === 'news' || phase === 'dawn') && g && total > 0 && !(SG.Growth && SG.Growth.on && SG.Growth.on()) && (g.tokens | 0) < total) phase = 'day';
        if (phase === 'ai' || phase === 'news') return Clock.NIGHT;
        if (phase === 'dawn') return Clock.DAWN;
        if (g && SG.Growth && SG.Growth.on && SG.Growth.on()) { let n = 0, m = 0; for (const x of g.generalsOf(g.player)) if (!x.dead) { n++; if (x.moved) m++; } return Clock.DAY_START + Clock.DAY_LEN * Math.min(1, m / Math.max(1, Math.min(n, 10))); }   // 治世：办了差事的武将越多，天色越晚
        if (!g || total <= 0) return Clock.DAY_START;
        const used = Math.max(0, Math.min(total, total - (g.tokens | 0)));
        return Clock.DAY_START + Clock.DAY_LEN * used / total;
      },
      // 自己安排时间的演出：set(h) 临时定住时钟，restore() 还原（可嵌套）
      set(h) { stack.push(override); override = +h; },
      restore() { override = stack.length ? stack.pop() : null; },
      // 夜色 0…1：18:00 起渐暗，19:30 全夜；黎明 5:00–7:00 渐亮
      night(h) {
        if (h === undefined) h = Clock.hour();
        if (h >= 19.5 || h < 5) return 1;
        if (h >= 18) return (h - 18) / 1.5;
        if (h < 7) return 1 - (h - 5) / 2;
        return 0;
      },
    };
    SG.Clock = Clock;
  }
})();

;
/* ==== js/settings.js ==== */
'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 第四版 · 设置（UI-V4 §7；INTEGRATION §10.1）
   SG.Settings 登记表本身在 js/registry.js（W0）；本文件：
     1. 设置的总表 SG.UISettings.TABLE —— UI-V4 §7 的 53 行（加 ITEMS 的「阵斩」）+ 第五版第 54 行「语言 Language」：行号、页、编号、拥有者、存储键。
        每行的默认值只写在这里（界面的行）或拥有者模块里（音频、单挑……）；玩家要改的默认值都在 DEFAULTS 一处。
     2. 登记界面自己的行（存于 localStorage 'sanguozhi2_ui_v4'），带即时生效的 apply；
     3. 「桥接行」：拥有者模块已载入、却没有自己登记的行（攻击画面 = SG.Clash.mode、单挑键位 = sanguozhi2_duel_v4……），
        由本文件按拥有者的存储键代为登记，界面照样能改；拥有者没载入的行不显示（UI-V4 §7：登记表即契约）。
   纯逻辑：载入时不碰 DOM（Node 测试 tests/settings.js 直接载入）；apply 里的 DOM 操作都有 typeof document 守卫。

   SG.UISettings.KEY  DEFAULTS  TABLE  TABS  TAB_ZH
   SG.UISettings.define()          登记界面的行（幂等；载入时自动执行）
   SG.UISettings.bridge()          补登已载入、未自登记的拥有者行（game.js 启动时、设置画面打开时调用；幂等）
   SG.UISettings.applyAll()        把当前值施加一遍（启动时）
   SG.UISettings.get(id) / set(id, v)   = SG.Settings.get / set（未登记时回到 DEFAULTS）
   SG.UISettings.textCps() → 每秒字数（Infinity = 即时）   longPressMs()   reducedMotion() → bool   motionLevel() → 'full'|'lite'|'off'
   SG.UISettings.rowCount() → { defined, visible, table }   tests 用
   SG.UISettings.shakeK() · aiSpeedK() · duelTimeK({ tourneyPlayer }) · duelWatch() · ceremonyShort() · noFlash()   拥有者模块读设置的一行接口
   ========================================================================== */
(function () {
  const W = typeof window !== 'undefined' ? window : globalThis;
  const SG = (W.SG = W.SG || {});
  const KEY = 'sanguozhi2_ui_v4';
  // 规则层不直接写「document.」（tests/load-order.js）：经 root() 取 <html>，Node 下为 null
  const root = () => (typeof document !== 'undefined' && document ? document['documentElement'] : null);
  const hasDoc = () => !!root();
  const isTouch = () => !!SG.isTouch;

  // ---------------------------------------------------------------- 界面行的默认值（一处）--
  const DEFAULTS = {
    'ui.sfx': true,            // 5  界面音效
    'ui.muteHidden': true,     // 10 后台静音
    'ui.pixelRatio': 'auto',   // 12 渲染精度
    'ui.fps': '60',            // 13 帧率上限
    'ui.bright': 100,          // 55 画面亮度（第七版）
    'ui.daynight': true,       // 14 昼夜光影
    'ui.motion': 'full',       // 15 界面动效
    'ui.particles': true,      // 16 季节粒子
    'ui.labels': 'all',        // 17 地图城名
    'ui.ceremony': 'full',     // 20 仪式动画（TITLES / ITEMS / 武林大会读）
    'ui.aiSpeed': 'fast',      // 21 电脑回合速度（battle-controller 读）
    'ui.duelWatch': 'highlights', // 22 单挑观战（单挑 / 武林大会读）
    'ui.textSpeed': 'fast',    // 23 文字速度
    'ui.autoAdvance': false,   // 24 对话自动推进
    'ui.autoSave': true,       // 25 月初自动记录
    'ui.endConfirm': 'ask',    // 26 结束本月确认
    'ui.tips': true,           // 27 提示与引导
    'cam.zoomSpeed': 100,      // 28 缩放速度 %
    'cam.panSpeed': 100,       // 29 平移速度 %
    'cam.invert': false,       // 30 拖动方向反转
    'cam.edgePan': false,      // 31 屏幕边缘平移（桌面）
    'cam.fly': 'smooth',       // 32 镜头飞行
    'cam.idleOrbit': true,     // 33 空闲环绕
    'cam.shake': 'normal',     // 34 画面震动
    'ui.touchSize': 'std',     // 39 触控按钮尺寸
    'ui.longPress': '0.45',    // 40 长按时长
    'ui.hand': 'right',        // 41 惯用手
    'ui.textScale': '100',     // 43 界面字号
    'ui.reduceMotion': 'system', // 44 减少动态
    'ui.contrast': false,      // 45 高对比度
    'ui.colorAid': 'off',      // 46 色觉辅助
    'ui.flash': 'normal',      // 47 闪光
    'ui.duelSpeed': '100',     // 48 单挑速度（duel-game 读；武林大会亲自出战不受影响）
    'ui.subPlate': 'clear',    // 50 字幕底板
    'ui.lang': 'zh',           // 54 界面语言（js/i18n.js）
    // 拥有者的行：拥有者模块没登记时由本文件桥接（默认值与拥有者相同）
    'fx.quality': 'auto',      // 11 画质（CITY-VIEW / DOMESTIC-FX 的键 sanguozhi2_fx_v4.quality）
    'fx.domestic': 'smart',    // 19 内政演出（DOMESTIC-FX）
    'engage.delegate': 'minor',// 51 内政委任（ENGAGEMENT）
    'tourney.entry': 'ask',    // 53 武林大会出战方式（TOURNAMENT）
  };

  const TABS = ['audio', 'video', 'game', 'camera', 'controls', 'access'];
  const TAB_ZH = { audio: '音频', video: '画面', game: '游戏', camera: '镜头', controls: '操作', access: '辅助' };
  const TAB_ICON = { audio: 'music', video: 'eye', game: 'play', camera: 'camera', controls: 'hand', access: 'access' };

  // ---------------------------------------------------------------- 总表（UI-V4 §7 + INTEGRATION §10.1）--
  // owner：'ui' 本文件登记；其余为拥有者（'audio' 'clash' 'duel' 'fx' 'domestic' 'engage' 'tourney' 'items'），id 为拥有者用的编号
  const TABLE = [
    [1, 'audio', 'audio.master', '主音量', 'audio'], [2, 'audio', 'audio.music', '音乐', 'audio'], [3, 'audio', 'audio.sfx', '音效', 'audio'],
    [4, 'audio', 'audio.voice', '语音', 'audio'], [5, 'audio', 'ui.sfx', '界面音效', 'ui'], [6, 'audio', 'audio.musicStyle', '音乐风格', 'audio'],
    [7, 'audio', 'audio.voiceLang', '语音语言', 'audio'], [8, 'audio', 'audio.voiceFreq', '语音频率', 'audio'], [9, 'audio', 'audio.subtitles', '字幕', 'audio'],
    [10, 'audio', 'ui.muteHidden', '后台静音', 'ui'],
    [11, 'video', 'fx.quality', '画质', 'fx'], [12, 'video', 'ui.pixelRatio', '渲染精度', 'ui'], [13, 'video', 'ui.fps', '帧率上限', 'ui'],
    [14, 'video', 'ui.daynight', '昼夜光影', 'ui'], [15, 'video', 'ui.motion', '界面动效', 'ui'], [16, 'video', 'ui.particles', '季节粒子', 'ui'],
    [17, 'video', 'ui.labels', '地图城名', 'ui'], [55, 'video', 'ui.bright', '画面亮度', 'ui'],
    [18, 'game', 'clash.mode', '攻击画面', 'clash'], [19, 'game', 'fx.domestic', '内政演出', 'domestic'], [20, 'game', 'ui.ceremony', '仪式动画', 'ui'],
    [21, 'game', 'ui.aiSpeed', '电脑回合速度', 'ui'], [22, 'game', 'ui.duelWatch', '单挑观战', 'ui'], [23, 'game', 'ui.textSpeed', '文字速度', 'ui'],
    [24, 'game', 'ui.autoAdvance', '对话自动推进', 'ui'], [25, 'game', 'ui.autoSave', '月初自动记录', 'ui'], [26, 'game', 'ui.endConfirm', '结束本月确认', 'ui'],
    [27, 'game', 'ui.tips', '提示与引导', 'ui'],
    [28, 'camera', 'cam.zoomSpeed', '缩放速度', 'ui'], [29, 'camera', 'cam.panSpeed', '平移速度', 'ui'], [30, 'camera', 'cam.invert', '拖动方向', 'ui'],
    [31, 'camera', 'cam.edgePan', '屏幕边缘平移', 'ui'], [32, 'camera', 'cam.fly', '镜头飞行', 'ui'], [33, 'camera', 'cam.idleOrbit', '空闲环绕', 'ui'],
    [34, 'camera', 'cam.shake', '画面震动', 'ui'],
    [35, 'controls', 'duel.keys', '单挑键位', 'duel'], [36, 'controls', 'duel.guardBtn', '格挡键', 'duel'], [37, 'controls', 'duel.hints', '招式提示', 'duel'],
    [38, 'controls', 'duel.ribbon', '招式谱条', 'duel'], [39, 'controls', 'ui.touchSize', '触控按钮尺寸', 'ui'], [40, 'controls', 'ui.longPress', '长按时长', 'ui'],
    [41, 'controls', 'ui.hand', '惯用手', 'ui'], [42, 'controls', 'ui.keymap', '快捷键一览', 'ui'],
    [43, 'access', 'ui.textScale', '界面字号', 'ui'], [44, 'access', 'ui.reduceMotion', '减少动态', 'ui'], [45, 'access', 'ui.contrast', '高对比度', 'ui'],
    [46, 'access', 'ui.colorAid', '色觉辅助', 'ui'], [47, 'access', 'ui.flash', '闪光', 'ui'], [48, 'access', 'ui.duelSpeed', '单挑速度', 'ui'],
    [49, 'access', 'audio.readAloud', '朗读', 'audio'], [50, 'access', 'ui.subPlate', '字幕底板', 'ui'],
    [51, 'game', 'engage.delegate', '内政委任', 'engage'], [52, 'game', 'engage.festivalMemory', '节庆照此办理', 'engage'], [53, 'game', 'tourney.entry', '武林大会', 'tourney'],
    [54, 'game', 'ui.lang', '语言 Language', 'ui'],
  ].map(([row, tab, id, label, owner]) => ({ row, tab, id, label, owner }));

  // 拥有者模块是否载入（未载入：该行不显示）
  const OWNER_LOADED = {
    ui: () => true,
    audio: () => !!SG.Sfx,
    fx: () => !!(SG.Gfx || SG.DomesticFx || SG.CityView),
    clash: () => !!SG.Clash,
    duel: () => !!SG.DuelGame,
    domestic: () => !!SG.DomesticFx,
    engage: () => !!(SG.Engage && SG.Engage.enabled !== false),
    tourney: () => !!(SG.Tourney && SG.Tourney.enabled !== false),
    items: () => !!(SG.Items && SG.Items.enabled !== false),
  };

  // ---------------------------------------------------------------- apply（DOM 守卫）--
  function htmlClass(cls, on) { const r = root(); if (r) r.classList.toggle(cls, !!on); }
  function htmlVar(name, v) { const r = root(); if (r) r.style.setProperty(name, v); }
  let mqReduce = null;
  function sysReduced() {
    try { if (!mqReduce && typeof matchMedia === 'function') mqReduce = matchMedia('(prefers-reduced-motion: reduce)'); return !!(mqReduce && mqReduce.matches); } catch (e) { return false; }
  }
  function applyMotion() {
    const lvl = get('ui.motion'), rm = get('ui.reduceMotion');
    const reduced = rm === 'on' || (rm === 'system' && sysReduced());
    htmlClass('sg-reduced', reduced);
    htmlClass('sg-motion-lite', lvl === 'lite');
    htmlClass('sg-motion-off', lvl === 'off' || reduced);
    if (SG.Motion) { SG.Motion.reduced = reduced; SG.Motion.level = reduced ? 'off' : lvl; }
  }
  function applyPixelRatio() {
    const Gfx = SG.Gfx;
    if (!Gfx || !Gfx.renderer || typeof W.devicePixelRatio === 'undefined') return;
    const v = get('ui.pixelRatio'), dpr = W.devicePixelRatio || 1;
    const q = get('fx.quality');
    let cap = v === 'auto' ? (q === 'low' ? 1 : SG.isTouch ? 1.5 : 2) : Math.max(0.5, dpr * (+v / 100));
    if (v !== 'auto') cap = Math.min(cap, 2);
    Gfx.maxPixelRatio = cap;
    try { if (typeof Gfx.resize === 'function') Gfx.resize(); } catch (e) { /* 忽略 */ }
  }
  function applyQuality() {
    const Gfx = SG.Gfx;
    if (!Gfx || !Gfx.renderer) return;
    const q = get('fx.quality');
    try {
      Gfx.renderer.shadowMap.enabled = q !== 'low';
      if (Gfx.sun && Gfx.sun.shadow && q === 'mid' && Gfx.sun.shadow.mapSize.x > 1024) {
        Gfx.sun.shadow.mapSize.set(1024, 1024);
        if (Gfx.sun.shadow.map) { Gfx.sun.shadow.map.dispose(); Gfx.sun.shadow.map = null; }
      }
    } catch (e) { /* 忽略 */ }
    applyPixelRatio();
  }
  const APPLY = {
    'ui.sfx': v => { if (SG.Sfx) SG.Sfx.uiOn = !!v; },
    'ui.pixelRatio': applyPixelRatio,
    'fx.quality': applyQuality,
    'ui.daynight': v => { htmlClass('sg-no-daynight', !v); },
    'ui.motion': applyMotion,
    'ui.reduceMotion': applyMotion,
    'ui.particles': v => htmlClass('sg-no-particles', !v),
    'ui.contrast': v => htmlClass('sg-hc', v),
    'ui.colorAid': v => { htmlClass('sg-cvd-rg', v === 'rg'); htmlClass('sg-cvd-by', v === 'by'); },
    'ui.flash': v => htmlClass('sg-noflash', v === 'none'),
    'ui.subPlate': v => htmlClass('sg-sub-solid', v === 'solid'),
    'ui.touchSize': v => htmlClass('sg-touch-big', v === 'big'),
    'ui.hand': v => htmlClass('sg-lefty', v === 'left'),
    'ui.lang': v => { try { if (SG.I18n) (SG.I18n.applySetting || SG.I18n.setLang)(v); } catch (e) { /* 忽略 */ } },
    'ui.bright': v => { const k = Math.max(0.4, Math.min(2, (+v || 100) / 100)); htmlVar('--sg-bright', String(k)); htmlClass('sg-bright', Math.abs(k - 1) > 0.001); },
    'ui.textScale': v => { htmlVar('--sg-text-k', String((+v || 100) / 100)); try { if (SG.UI && SG.UI.rescale) SG.UI.rescale(); } catch (e) { /* 忽略 */ } },
    'ui.labels': () => { try { const s = SG.Game && SG.Game.strategy; if (s && s.refreshAll && s.hud) s.refreshAll(); } catch (e) { /* 忽略 */ } },
  };

  // ---------------------------------------------------------------- 界面行的定义 --
  const seg = opts => opts.map(o => (Array.isArray(o) ? o : [o, o]));
  const UI_ROWS = [
    { id: 'ui.sfx', tab: 'audio', row: 5, label: '界面音效', sub: '按钮、页签、计数器的音效', type: 'toggle' },
    { id: 'ui.muteHidden', tab: 'audio', row: 10, label: '后台静音', sub: '切到别的窗口时静音', type: 'toggle' },
    { id: 'ui.pixelRatio', tab: 'video', row: 12, label: '渲染精度', sub: '像素比上限：越低越省电', type: 'seg', options: seg([['auto', '自动'], ['100', '100%'], ['75', '75%'], ['50', '50%']]) },
    { id: 'ui.bright', tab: 'video', row: 55, order: 10.5, label: '画面亮度', sub: '整个画面的明暗', type: 'slider', min: 60, max: 150, step: 5, format: v => Math.round(v) + '%' },
    { id: 'ui.fps', tab: 'video', row: 13, label: '帧率上限', type: 'seg', options: seg([['60', '60'], ['30', '30']]) },
    { id: 'ui.daynight', tab: 'video', row: 14, label: '昼夜光影', sub: '一月之中由晨至夜；夜里挂灯亮起', type: 'toggle' },
    { id: 'ui.motion', tab: 'video', row: 15, label: '界面动效', sub: '精简 = 无环境动画', type: 'seg', options: seg([['full', '完整'], ['lite', '精简'], ['off', '关']]) },
    { id: 'ui.particles', tab: 'video', row: 16, label: '季节粒子', sub: '花瓣、萤火、落叶、飞雪', type: 'toggle' },
    { id: 'ui.labels', tab: 'video', row: 17, label: '地图城名', type: 'seg', options: seg([['all', '全部'], ['near', '我方与邻近'], ['sel', '仅选中']]) },
    { id: 'ui.lang', tab: 'game', row: 54, order: 17.5, label: '语言 Language', sub: '界面文字的语言 · Interface language', type: 'seg', options: seg([['zh', '中文'], ['en', 'English']]) },
    { id: 'ui.ceremony', tab: 'game', row: 20, label: '仪式动画', sub: '授官、神兵揭晓、换月、颁奖', type: 'seg', options: seg([['full', '完整'], ['short', '简']]) },
    { id: 'ui.aiSpeed', tab: 'game', row: 21, label: '电脑回合速度', sub: '战场上电脑的行动与委任', type: 'seg', options: seg([['normal', '正常'], ['fast', '快'], ['vfast', '极快']]) },
    { id: 'ui.duelWatch', tab: 'game', row: 22, label: '单挑观战', sub: '电脑之间的单挑（战场、武林大会）', type: 'seg', options: seg([['watch', '观看'], ['highlights', '精彩片段'], ['result', '只看结果']]) },
    { id: 'ui.textSpeed', tab: 'game', row: 23, label: '文字速度', type: 'seg', options: seg([['slow', '慢'], ['mid', '中'], ['fast', '快'], ['instant', '即时']]) },
    { id: 'ui.autoAdvance', tab: 'game', row: 24, label: '对话自动推进', sub: '2.5 秒 + 每字 0.05 秒', type: 'toggle' },
    { id: 'ui.autoSave', tab: 'game', row: 25, label: '月初自动记录', sub: '记于「自动」档', type: 'toggle' },
    { id: 'ui.endConfirm', tab: 'game', row: 26, label: '结束本月确认', type: 'seg', options: seg([['ask', '有令牌时询问'], ['never', '不询问']]) },
    { id: 'ui.tips', tab: 'game', row: 27, label: '提示与引导', type: 'toggle', action: { label: '重置提示', run: resetTips } },
    { id: 'cam.zoomSpeed', tab: 'camera', row: 28, label: '缩放速度', type: 'slider', min: 50, max: 200, step: 10, format: v => Math.round(v) + '%' },
    { id: 'cam.panSpeed', tab: 'camera', row: 29, label: '平移速度', type: 'slider', min: 50, max: 200, step: 10, format: v => Math.round(v) + '%' },
    { id: 'cam.invert', tab: 'camera', row: 30, label: '拖动方向反转', type: 'toggle' },
    { id: 'cam.edgePan', tab: 'camera', row: 31, label: '屏幕边缘平移', sub: '鼠标贴近屏幕边缘时平移地图', type: 'toggle', when: () => !isTouch() },
    { id: 'cam.fly', tab: 'camera', row: 32, label: '镜头飞行', type: 'seg', options: seg([['smooth', '平滑'], ['fast', '快速'], ['cut', '直接切换']]) },
    { id: 'cam.idleOrbit', tab: 'camera', row: 33, label: '空闲环绕', sub: '标题画面、城池视图', type: 'toggle' },
    { id: 'cam.shake', tab: 'camera', row: 34, label: '画面震动', sub: '攻击画面、单挑、盖印', type: 'seg', options: seg([['normal', '正常'], ['low', '减弱'], ['off', '关']]) },
    { id: 'ui.touchSize', tab: 'controls', row: 39, label: '触控按钮尺寸', type: 'seg', options: seg([['std', '标准'], ['big', '大']]), when: isTouch },
    { id: 'ui.longPress', tab: 'controls', row: 40, label: '长按时长', type: 'seg', options: seg([['0.35', '0.35 秒'], ['0.45', '0.45 秒'], ['0.6', '0.6 秒']]), when: isTouch },
    { id: 'ui.hand', tab: 'controls', row: 41, label: '惯用手', sub: '手机：城池面板与结束本月左右互换', type: 'seg', options: seg([['right', '右手'], ['left', '左手']]) },
    { id: 'ui.keymap', tab: 'controls', row: 42, label: '快捷键一览', type: 'button', action: { label: '查看', run: () => { try { if (SG.MenuScreen && SG.MenuScreen.keyCard) SG.MenuScreen.keyCard(); } catch (e) { /* 忽略 */ } } } },
    { id: 'ui.textScale', tab: 'access', row: 43, label: '界面字号', type: 'seg', options: seg([['90', '90%'], ['100', '100%'], ['115', '115%'], ['130', '130%']]) },
    { id: 'ui.reduceMotion', tab: 'access', row: 44, label: '减少动态', type: 'seg', options: seg([['system', '跟随系统'], ['on', '开'], ['off', '关']]) },
    { id: 'ui.contrast', tab: 'access', row: 45, label: '高对比度', sub: '纸面不透明、无纹理、粗墨线、无光晕', type: 'toggle' },
    { id: 'ui.colorAid', tab: 'access', row: 46, label: '色觉辅助', sub: '旗帜与属性条加纹样，增减另加 ▲ ▼', type: 'seg', options: seg([['off', '关'], ['rg', '红绿'], ['by', '蓝黄']]) },
    { id: 'ui.flash', tab: 'access', row: 47, label: '闪光', type: 'seg', options: seg([['normal', '正常'], ['none', '无闪光']]) },
    { id: 'ui.duelSpeed', tab: 'access', row: 48, label: '单挑速度', sub: '整场单挑放慢（武林大会亲自出战时不适用）', type: 'seg', options: seg([['100', '100%'], ['85', '85%'], ['70', '70%']]) },
    { id: 'ui.subPlate', tab: 'access', row: 50, label: '字幕底板', type: 'seg', options: seg([['clear', '透明'], ['solid', '实底']]) },
  ];

  // 拥有者行的桥接定义（拥有者没登记时）
  const BRIDGES = [
    { id: 'fx.quality', owner: 'fx', tab: 'video', row: 11, label: '画质', sub: '阴影与渲染精度（城池视图、内政演出另行细分）', type: 'seg',
      options: seg([['auto', '自动'], ['high', '高'], ['mid', '中'], ['low', '低']]), store: { key: 'sanguozhi2_fx_v4', path: 'quality' } },
    { id: 'clash.mode', owner: 'clash', tab: 'game', row: 18, label: '攻击画面', sub: '军队交锋的动画', type: 'seg', options: seg([['on', '开'], ['fast', '快速'], ['off', '关']]),
      default: () => (SG.Clash ? SG.Clash.mode : 'on'), apply: v => { if (SG.Clash) SG.Clash.mode = v; } },
    { id: 'fx.domestic', owner: 'domestic', tab: 'game', row: 19, label: '内政演出', sub: '指令动画的长短', type: 'seg',
      options: seg([['smart', '智能'], ['full', '完整'], ['highlights', '精彩'], ['fast', '快速'], ['off', '关']]), store: { key: 'sanguozhi2_fx_v4', path: 'domestic' },
      apply: v => { try { if (SG.DomesticFx && SG.DomesticFx.setSetting) SG.DomesticFx.setSetting('domestic', v); } catch (e) { /* 忽略 */ } } },
    { id: 'duel.keys', owner: 'duel', tab: 'controls', row: 35, label: '单挑键位', sub: 'v4：J 轻 · K 中 · L 重；v3 习惯：K 重 · L 中', type: 'seg', options: seg([['v4', 'v4'], ['v3', 'v3习惯']]), store: { key: 'sanguozhi2_duel_v4', path: 'keys' }, defaultV: 'v4' },
    { id: 'duel.guardBtn', owner: 'duel', tab: 'controls', row: 36, label: '格挡键', sub: '另设 O 键 / 「防」按钮（后退即格挡照常）', type: 'toggle', store: { key: 'sanguozhi2_duel_v4', path: 'guardBtn' }, defaultV: false },
    { id: 'duel.hints', owner: 'duel', tab: 'controls', row: 37, label: '招式提示', type: 'toggle', store: { key: 'sanguozhi2_duel_v4', path: 'hints' }, defaultV: true },
    { id: 'duel.ribbon', owner: 'duel', tab: 'controls', row: 38, label: '招式谱条', sub: '五式进度与按键时机，默认一直显示', type: 'seg', options: seg([['auto', '自动'], ['on', '开'], ['off', '关']]), store: { key: 'sanguozhi2_duel_v4', path: 'ribbon' }, defaultV: 'auto' },
    { id: 'engage.delegate', owner: 'engage', tab: 'game', row: 51, label: '内政委任', sub: '小事委任 = 次要事件按 ★ 自动回答并列入新闻', type: 'seg', options: seg([['minor', '小事委任'], ['ask', '全部询问']]), store: { key: 'sanguozhi2_engage_v4', path: 'delegate' } },
    { id: 'engage.festivalMemory', owner: 'engage', tab: 'game', row: 52, label: '节庆照此办理', type: 'button',
      action: { label: '清除记忆', run: () => { try { const g = SG.G, f = g && g.playerFaction; if (f && f.eng) delete f.eng.festivalAuto; } catch (e) { /* 忽略 */ } } } },
    { id: 'tourney.entry', owner: 'tourney', tab: 'game', row: 53, label: '武林大会', sub: '出战方式', type: 'seg', options: seg([['ask', '每次询问'], ['auto', '自动派遣（推荐五人）'], ['result', '只看结果']]), store: { key: 'sanguozhi2_tourney_v4', path: 'entry' } },
  ];

  function resetTips() {
    try { if (typeof localStorage !== 'undefined') { localStorage.removeItem('sanguozhi2_tip_move'); localStorage.removeItem('sanguozhi2_tips_v4'); } } catch (e) { /* 忽略 */ }
    // 已载入的画面（strategy-screen.js 的「移动」提示）在内存里也记着「提示过」：一并清掉
    try { if (typeof SG.onTipsReset === 'function') SG.onTipsReset(); } catch (e) { /* 忽略 */ }
    try { if (SG.UI && SG.UI.toast) SG.UI.toast('提示已重置', 1.6); } catch (e) { /* 忽略 */ }
  }

  function S() { return SG.Settings || null; }
  function get(id) {
    const R = S();
    if (R && R.has(id)) { const v = R.get(id); if (v !== undefined) return v; }
    return DEFAULTS[id];
  }
  function set(id, v) { const R = S(); return R && R.has(id) ? R.set(id, v) : false; }

  let defined = false;
  function define() {
    const R = S();
    if (!R || defined) return defined;
    defined = true;
    for (const r of UI_ROWS) {
      if (R.has(r.id)) continue;
      R.define(Object.assign({ order: r.row, owner: 'ui', default: DEFAULTS[r.id], store: r.type === 'button' ? undefined : { key: KEY, path: r.id }, apply: APPLY[r.id] }, r));
    }
    return true;
  }
  // 补登拥有者的行（拥有者已载入、却没有自己登记时）；返回补登的编号
  function bridge() {
    const R = S();
    if (!R) return [];
    define();
    const out = [];
    for (const b of BRIDGES) {
      if (R.has(b.id)) continue;
      const loaded = OWNER_LOADED[b.owner];
      if (!loaded || !loaded()) continue;
      const d = Object.assign({ order: b.row, default: b.defaultV !== undefined ? b.defaultV : DEFAULTS[b.id], when: () => { const f = OWNER_LOADED[b.owner]; return !f || f(); } }, b);
      if (!d.apply && APPLY[b.id]) d.apply = APPLY[b.id];
      delete d.defaultV;
      R.define(d);
      out.push(b.id);
    }
    return out;
  }
  function applyAll() {
    define();
    for (const id of Object.keys(APPLY)) { try { APPLY[id](get(id)); } catch (e) { /* 忽略 */ } }
    try { if (typeof matchMedia === 'function' && !applyAll._mq) { applyAll._mq = true; const mq = matchMedia('(prefers-reduced-motion: reduce)'); const fn = () => applyMotion(); if (mq.addEventListener) mq.addEventListener('change', fn); else if (mq.addListener) mq.addListener(fn); } } catch (e) { /* 忽略 */ }
  }

  const CPS = { slow: 20, mid: 40, fast: 80, instant: Infinity };
  const AI_SPEED = { normal: 0.75, fast: 1, vfast: 1.5 };
  const UISettings = {
    KEY, DEFAULTS, TABLE, TABS, TAB_ZH, TAB_ICON, UI_ROWS, BRIDGES, OWNER_LOADED,
    define, bridge, applyAll, get, set,
    textCps() { return CPS[get('ui.textSpeed')] || 80; },
    longPressMs() { return Math.round((+get('ui.longPress') || 0.45) * 1000); },
    reducedMotion() { const rm = get('ui.reduceMotion'); return rm === 'on' || (rm === 'system' && sysReduced()); },
    motionLevel() { return UISettings.reducedMotion() ? 'off' : get('ui.motion'); },
    // 给拥有者模块的一行接口（INTEGRATION：clash.js / duel-game.js / battle-controller.js / 武林大会 读这些，不必各自解析设置）
    shakeK() { const v = get('cam.shake'); return v === 'off' ? 0 : v === 'low' ? 0.5 : 1; },                       // 34 画面震动
    aiSpeedK() { return AI_SPEED[get('ui.aiSpeed')] || 1; },                                                         // 21 电脑回合速度（快 = 现行速度）
    duelTimeK(opts) { if (opts && opts.tourneyPlayer) return 1; const v = +get('ui.duelSpeed'); return v === 85 ? 0.85 : v === 70 ? 0.7 : 1; },   // 48 单挑速度（武林大会亲自出战不受影响）
    duelWatch() { return get('ui.duelWatch') || 'highlights'; },                                                     // 22 单挑观战
    ceremonyShort() { return get('ui.ceremony') === 'short' || UISettings.reducedMotion(); },                     // 20 仪式动画
    noFlash() { return get('ui.flash') === 'none'; },                                                              // 47 闪光
    // 行数（tests/settings.js）：定义了的、当前可见的、总表
    rowCount() { const R = S(); return { defined: R ? R.all().length : 0, visible: R ? R.rows().length : 0, table: TABLE.length }; },
  };
  SG.UISettings = UISettings;
  define();
})();
