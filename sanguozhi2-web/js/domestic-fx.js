'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 第四版 · 内政演出（DOMESTIC-FX §3、§5、§9、§10；第二阶段：二维牌面）
   每条指令的结果先由规则算好（js/model.js 写 Commands.lastResult），再由本文件把「发生了什么」演给玩家看：
   普通 ≈ 2 秒、好 ≈ 3 秒、大成 ≈ 4 秒（上限 4.5 秒），长度就是它的短乐（js/music-stings.js）；任意键 100 ms 内跳到结果。

   舞台（§3.3）：'card' = js/painted-stage.js（画好的城、画好的人）；本文件只留一张没有人的城景作退路。城池视图（CITY-VIEW §7）落地后
   以 registerStage('city' | 'diorama', factory) 换上三维舞台：导演（本文件）照旧负责时间轴、短乐、结果条、
   数字滚动、印、竖幅、跳过与设置，舞台只负责「动作」。舞台接口：
     factory(ctx) → { el?, hud, open(), beat(name, info), skip(), close() }
       ctx = { fx, res, tier, id, script, T, A, R, fast, rng, root, city, gen, fc }
       beat 名：'cue' 'action' 'reveal' 'good' 'great' 'miss' 'settle'；hud = 结果条 / 印 / 竖幅挂在其上的元素
   演出脚本登记表（§10.1）：define(id, { icon, sting, stage, anchor, shot, chips, forecast, stageBar, banner, miss,
     action(d, res), good(d, res), great(d, res), missFx(d, res) })。action / good / great 留给三维舞台（d = SG.CityView.director，CITY-VIEW §7.3）；
     二维的动作在 js/painted-stage.js 的 SCENES / CAST。

   接口（§10.2）
     SG.DomesticFx.play(res, tierInfo?) → Promise<void>   不抛错；tierInfo 缺省 = SG.DomesticTiers.tier(res)
     SG.DomesticFx.skip()                 跳到结果（再按一次立即关闭）        SG.DomesticFx.busy
     SG.DomesticFx.settings / setSetting(k, v)          localStorage 'sanguozhi2_fx_v4'（try / catch）
       { domestic: 'smart'|'full'|'highlights'|'fast'|'off', cityView, quality, plays: { [id]: 次数 } }
     SG.DomesticFx.harvest(records) → Promise   秋收（§9.1）      stageUps(list) → Promise   城池升阶（§9.2）
     SG.DomesticFx.moment(id, res) → Promise    营建落成、商队归来、归附、国策、节庆、文会等时刻（§5.18–§5.28）
     SG.DomesticFx.monthStart(g?) → { harvests, stageUps }   月初要演的东西（G.fxStages 比较；不重复庆祝）
     SG.DomesticFx.define(id, script) · scripts · registerStage(name, factory) · stageFor(res) · formFor(id, tier)
     SG.DomesticFx.timeMap(id, tier, form) → { T, A, R, fast }（不放音乐时的缺省长度）
     SG.DomesticFx.auto（缺省 true）：strategy-screen.js 还没有自己调用 play() 时，从 SG.Events 'command' 与
       'month.phase' 自动演出玩家的指令与月初时刻（同一条记录若已由 play() 演过就不再演；把 auto 设为 false 即关）
     SG.DomesticFx.CFG                    全部时长与预算（一处定义）          SG.DomesticFx.stats   最近一次演出的计时
   ========================================================================== */
(function () {
  const W = typeof window !== 'undefined' ? window : globalThis;
  const SG = (W.SG = W.SG || {});
  const hasDoc = typeof document !== 'undefined';
  const G = () => SG.G || null;
  const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) / 1000;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------------------------------------------------------------- 一处定义的数 --
  const CFG = Object.freeze({
    defaults: Object.freeze({ normal: [2.0, 1.1], good: [3.0, 2.0], great: [4.0, 2.0], miss: [2.2, 1.1] }),   // 不放音乐时 [T, A]（§3.4）
    fastT: Object.freeze({ normal: 1.0, good: 1.3, great: 1.8, miss: 1.0 }),                                 // 快速档（§3.5）
    fastAction: 0.4, actionStart: 0.15, normalRevealK: 0.55, cue: 0.18,
    countUp: 0.7, countUpFast: 0.35, ticksMax: 18, tickSemitones: 1.5,
    ribbonUp: 0.22, settle: 0.35, close: 0.25, closeAfterSkip: 0.4, ignoreInput: 0.15, skipFinalMs: 100,
    maxT: 4.5, smartPlays: 10,
    particlesMax: 400, goodBurst: 100, greatBurst: 140,
    sealGood: 0.14, sealGreat: 0.16, bannerUnroll: 0.3, shakePx: 3, shakeSec: 0.12, lightPulse: 1.2,
    harvestPerCity: 1.1, harvestMaxCities: 4, stageUpsMax: 3, monthBudget: 8,
    card: Object.freeze({ w: 640, h: 360, phoneW: 0.92, maxScale: 1.35 }),
    storeKey: 'sanguozhi2_fx_v4',
    safetyExtra: 3.0,
  });

  // 华夏的建筑阶段名（CITY-VIEW §4.3；结果条的「阶段条」与大成竖幅用）
  const STAGE_NAMES = Object.freeze({
    farms: ['垦荒', '阡陌', '沟渠灌溉', '水碓', '沃野千里'], workshop: ['小冶', '冶坊', '水排鼓铸', '铁官', '百炼'],
    houses: ['茅舍', '闾里', '市楼', '坊市', '阛阓'], walls: ['土垣', '夯土城', '砖城', '马面', '瓮城'], market: ['草市', '市集', '大市', '都会', '万国之市'],
  });
  const BLDG_ZH = Object.freeze({ farms: '农田', workshop: '工坊', houses: '民居', walls: '城墙', market: '市' });
  const DEV_BLDG = Object.freeze({ land: 'farms', industry: 'workshop', town: 'houses' });
  const STAGE_ORD = ['第一阶段', '第二阶段', '第三阶段', '第四阶段', '第五阶段'];
  const NUM_ZH = ['', '一', '两', '三', '四', '五', '六', '七', '八', '九', '十'];

  // ---------------------------------------------------------------- 设置 --
  const DEF_SET = { domestic: 'smart', cityView: true, quality: 'auto', plays: {} };
  let settings = null;
  function loadSettings() {
    let o = null;
    try { if (typeof localStorage !== 'undefined') o = JSON.parse(localStorage.getItem(CFG.storeKey) || 'null'); } catch (e) { o = null; }
    settings = Object.assign({}, DEF_SET, o && typeof o === 'object' ? o : {});
    if (!settings.plays || typeof settings.plays !== 'object') settings.plays = {};
    if (['smart', 'full', 'highlights', 'fast', 'off'].indexOf(settings.domestic) < 0) settings.domestic = 'smart';
    return settings;
  }
  function saveSettings() {
    try {
      if (typeof localStorage === 'undefined') return;
      // 同一个键里还有画质（设置画面的「画质」行写 quality）：先读再合并
      let o = null;
      try { o = JSON.parse(localStorage.getItem(CFG.storeKey) || 'null'); } catch (e) { o = null; }
      localStorage.setItem(CFG.storeKey, JSON.stringify(Object.assign({}, o || {}, settings)));
    } catch (e) { /* 隐私模式：只留在内存 */ }
  }
  loadSettings();
  function setSetting(k, v) {
    if (!settings) loadSettings();
    if (k === 'domestic' && ['smart', 'full', 'highlights', 'fast', 'off'].indexOf(v) < 0) return false;
    settings[k] = v;
    saveSettings();
    return true;
  }
  const reduced = () => {
    try {
      if (SG.Motion && (SG.Motion.reduced || SG.Motion.level === 'off')) return true;
      return hasDoc && W.matchMedia ? W.matchMedia('(prefers-reduced-motion: reduce)').matches : false;
    } catch (e) { return false; }
  };
  const noFlash = () => { try { return !!(SG.UISettings && SG.UISettings.get('ui.flash') === 'none') || reduced(); } catch (e) { return reduced(); } };

  // 每条指令演了几次（智能档：前 10 次完整，之后普通 / 失手只放快速）
  function countPlay(id) {
    if (!settings) loadSettings();
    settings.plays[id] = (settings.plays[id] | 0) + 1;
    saveSettings();
  }
  // → 'full' | 'fast' | 'none'（§3.5 的表）
  function formFor(id, tier) {
    if (!settings) loadSettings();
    let mode = settings.domestic;
    if (mode === 'smart' && reduced()) mode = 'fast';
    const plain = tier === 'normal' || tier === 'miss';
    switch (mode) {
      case 'off': return 'none';
      case 'full': return 'full';
      case 'highlights': return plain ? 'fast' : 'full';
      case 'fast': return 'fast';
      default: return plain && (settings.plays[id] | 0) >= CFG.smartPlays ? 'fast' : 'full';
    }
  }

  // ---------------------------------------------------------------- 小工具 --
  function hashStr(s) { let h = 2166136261 >>> 0; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h | 0; }
  function genOf(x) { if (x && typeof x === 'object') return x; const g = G(); return g && x !== null && x !== undefined && x >= 0 && g.generals ? g.generals[x] || null : null; }
  function cityOf(x) { if (x && typeof x === 'object') return x; const g = G(); return g && x !== null && x !== undefined && x >= 0 && g.cities ? g.cities[x] || null : null; }
  function facOf(f) { const g = G(); return g && f !== null && f !== undefined && f >= 0 && g.factions ? g.factions[f] || null : null; }
  function facColor(f, dflt) { const F = facOf(f); return (F && typeof F.color === 'string' && F.color) || dflt || '#3f7f4a'; }
  function rulerOf(f) { const g = G(); try { return g && f >= 0 ? g.ruler(f) : null; } catch (e) { return null; } }
  function fmt(v) {
    v = Math.round(v);
    const a = Math.abs(v);
    if (a > 100000) return (v / 10000).toFixed(a >= 1000000 ? 0 : 1) + '万';
    return v.toLocaleString('en-US');
  }
  const signed = v => (v > 0 ? '+' : v < 0 ? '−' : '±') + fmt(Math.abs(v));
  const ease3 = u => 1 - Math.pow(1 - u, 3);
  const maxStat = g => (g ? Math.max(g.war | 0, g.intel | 0, g.pol | 0) : 0);
  const sfx = (n, v, o) => { try { if (SG.Sfx && SG.Sfx.play && n) SG.Sfx.play(n, v === undefined ? 0.9 : v, o); } catch (e) { /* 无音频 */ } };
  let warned = 0;
  function warnOnce(e) { if (warned++ < 3) console.warn('DomesticFx:', e && e.message ? e.message : e); }
  function playerF() { const g = G(); return g ? g.player : -1; }
  function familyOfPlayer() {
    try {
      const MS = SG.MusicStings;
      if (SG.MusicSuites && SG.MusicSuites.suiteOf) {
        const g = G(), name = (SG.Sfx && SG.Sfx.suite) || (g && g.player >= 0 ? g.ruler(g.player).name : null);
        const s = name ? SG.MusicSuites.suiteOf(name) : null;
        if (s && s.family) return s.family;
      }
      const F = facOf(playerF());
      return MS && F ? MS.familyOf(F.culture) : 'hua';
    } catch (e) { return 'hua'; }
  }
  function stageOf(bldg, c, prev) {
    try { if (SG.Econ && SG.Econ.stageOf) return SG.Econ.stageOf(bldg, c, prev); } catch (e) { /* 无 Econ */ }
    const T = (SG.Balance && SG.Balance.CityLevel && SG.Balance.CityLevel.T[bldg]) || [300, 450, 600, 800];
    const v = bldg === 'farms' ? c.land : bldg === 'workshop' ? c.industry : bldg === 'houses' ? c.town : 0;
    return T.filter(x => v >= x).length;
  }
  function stageThr(bldg) { return (SG.Balance && SG.Balance.CityLevel && SG.Balance.CityLevel.T[bldg]) || [300, 450, 600, 800]; }
  const CORE = () => (SG.Balance && SG.Balance.CityLevel && SG.Balance.CityLevel.CORE) || ['farms', 'workshop', 'houses', 'walls', 'market'];
  // G.fxStages（§10.3）：每城最近一次演给玩家看的阶段（CityLevel.CORE 的次序，一位一阶）
  function shownStages(c) {
    const g = G();
    if (!g || !c) return null;
    const s = g.fxStages && g.fxStages[c.id];
    if (typeof s !== 'string' || s.length < CORE().length) return null;
    const o = {};
    CORE().forEach((k, i) => { o[k] = +s.charAt(i) || 0; });
    return o;
  }
  function rememberStages(c, st) {
    const g = G();
    if (!g || !c || !st) return;
    if (!g.fxStages || typeof g.fxStages !== 'object') g.fxStages = {};
    g.fxStages[c.id] = CORE().map(k => String(clamp(st[k] | 0, 0, 4))).join('');
  }
  function currentStages(c) {
    const prev = shownStages(c) || undefined;
    const o = {};
    for (const k of CORE()) o[k] = stageOf(k, c, prev ? prev[k] : undefined);
    return o;
  }

  // ================================================================ timeline ==
  // 演出时钟：at(t, fn) 定时回调 · anim(el, keyframes, at, dur, opts) Web Animations · count(...) 数字滚动；
  // skip() 立即执行全部待办、结束全部动画、数字到终值（≤ 100 ms 到达最终画面）
  function Timeline() {
    this.t0 = now(); this.items = []; this.anims = []; this.counters = []; this.skipped = false; this.frames = []; this.maxFrame = 0;
  }
  Timeline.prototype.time = function () { return now() - this.t0; };
  Timeline.prototype.at = function (t, fn) {
    if (this.skipped) { try { fn(); } catch (e) { warnOnce(e); } return; }
    this.items.push({ t, fn });
    this.items.sort((a, b) => a.t - b.t);
  };
  Timeline.prototype.anim = function (el, kf, at, dur, o) {
    if (!el || typeof el.animate !== 'function') return null;
    o = o || {};
    const delay = Math.max(0, (at || 0) - this.time());
    let a = null;
    try {
      a = el.animate(kf, { duration: Math.max(1, (dur || 0.3) * 1000), delay: delay * 1000, easing: o.ease || 'cubic-bezier(.2,.8,.2,1)', fill: o.fill || 'both', iterations: o.iter || 1, direction: o.dir || 'normal' });
    } catch (e) { warnOnce(e); return null; }
    this.anims.push(a);
    if (this.skipped) { try { a.finish(); } catch (e) { /* 忽略 */ } }
    return a;
  };
  // 数字滚动：从 from 到 to，easing 1 − (1 − u)³，整数步；每显示一步一声 fx-tick（至多 18 声、每声升 1.5 半音），终值 fx-land
  Timeline.prototype.count = function (el, from, to, at, dur, o) {
    o = o || {};
    const c = { el, from, to, at, dur: Math.max(0.05, dur), fmt: o.fmt || fmt, last: null, ticks: 0, sound: o.sound !== false, done: false, onDone: o.onDone, onStep: o.onStep };
    const steps = Math.abs(Math.round(to) - Math.round(from));
    c.nTicks = Math.min(CFG.ticksMax, steps);
    if (el) el.textContent = c.fmt(from);
    this.counters.push(c);
    if (this.skipped) this.finishCounter(c);
    return c;
  };
  Timeline.prototype.finishCounter = function (c) {
    if (c.done) return;
    c.done = true;
    if (c.el) c.el.textContent = c.fmt(c.to);
    if (c.onStep) try { c.onStep(1); } catch (e) { /* 忽略 */ }
    if (c.sound && !this.skipped) sfx('fx-land', 0.6);
    if (c.onDone) try { c.onDone(); } catch (e) { /* 忽略 */ }
  };
  Timeline.prototype.tick = function () {
    const t = this.time();
    while (this.items.length && this.items[0].t <= t) { const it = this.items.shift(); try { it.fn(); } catch (e) { warnOnce(e); } }
    for (const c of this.counters) {
      if (c.done || t < c.at) continue;
      const u = clamp((t - c.at) / c.dur, 0, 1);
      const v = Math.round(c.from + (c.to - c.from) * ease3(u));
      if (v !== c.last) {
        c.last = v;
        if (c.el) c.el.textContent = c.fmt(v);
        if (c.onStep) try { c.onStep(u); } catch (e) { /* 忽略 */ }
        const k = c.nTicks ? Math.floor(u * c.nTicks) : 0;
        if (c.sound && k > c.ticks && c.ticks < CFG.ticksMax) { c.ticks = k; sfx('fx-tick', 0.35, { pitch: Math.pow(2, c.ticks * CFG.tickSemitones / 12) }); }
      }
      if (u >= 1) this.finishCounter(c);
    }
  };
  Timeline.prototype.skip = function () {
    if (this.skipped) return;
    this.skipped = true;
    const items = this.items; this.items = [];
    for (const it of items) { try { it.fn(); } catch (e) { warnOnce(e); } }
    for (const a of this.anims) { try { a.finish(); } catch (e) { /* 无限循环的动画：取消 */ try { a.cancel(); } catch (e2) { /* 忽略 */ } } }
    for (const c of this.counters) this.finishCounter(c);
  };
  Timeline.prototype.dispose = function () {
    for (const a of this.anims) { try { a.cancel(); } catch (e) { /* 忽略 */ } }
    this.anims = []; this.items = []; this.counters = [];
  };

  // ================================================================ particles ==
  // 一张画布、一批粒子（≤ 400）：火星、纸屑、金箔、花瓣、尘、墨点、落叶、铜钱、乌鸦……（墨、纸、金、朱，不用霓虹）
  const PRESET = {
    spark: { col: ['#ffd27a', '#ff9a3c', '#ffe9b0'], v: [60, 220], g: 380, life: [0.25, 0.5], size: [1.5, 3], shape: 'dot', up: 0.7 },
    confetti: { col: ['#c8382c', '#e8b54a', '#f3e7cc'], v: [80, 220], g: 220, life: [0.9, 1.6], size: [3, 6], shape: 'rect', up: 0.9, drag: 1.6 },
    gold: { col: ['#f8dc8e', '#e8b54a', '#fff1c8'], v: [40, 140], g: 120, life: [0.8, 1.5], size: [1.4, 3.0], shape: 'leaf', up: 0.6, drag: 1.4 },
    petal: { col: ['#f2b8c6', '#f7d3dc', '#fff1c8'], v: [20, 70], g: 30, life: [1.2, 2.2], size: [2.5, 4.5], shape: 'leaf', up: 0.2, drag: 0.8, wind: 40 },
    dust: { col: ['#cdb48a', '#b89a68', '#e3d0a8'], v: [20, 80], g: -10, life: [0.5, 1.0], size: [3, 7], shape: 'puff', up: 0.4, drag: 2 },
    ink: { col: ['#241a21', '#3a2a24'], v: [80, 260], g: 300, life: [0.3, 0.6], size: [1.5, 4], shape: 'dot', up: 0.5 },
    seal: { col: ['#c8382c', '#8a2418'], v: [90, 240], g: 260, life: [0.25, 0.5], size: [1.5, 3.5], shape: 'dot', up: 0.4 },
    leaf: { col: ['#c99a2e', '#a0703f', '#8fa65e'], v: [40, 120], g: 40, life: [1.0, 1.8], size: [3, 5], shape: 'leaf', up: 0.2, drag: 0.6, wind: 120 },
    coin: { col: ['#e8b54a', '#f8dc8e'], v: [60, 160], g: 420, life: [0.6, 1.0], size: [3, 4.5], shape: 'coin', up: 0.8 },
    grain: { col: ['#e8c25a', '#d9a53a', '#f3e1a0'], v: [30, 110], g: 160, life: [0.7, 1.3], size: [1.5, 3], shape: 'dot', up: 0.7 },
    crow: { col: ['#241a21'], v: [60, 120], g: -40, life: [1.2, 1.8], size: [4, 6], shape: 'bird', up: 1, drag: 0.2 },
    water: { col: ['#8fb6d0', '#cfe4ef'], v: [30, 90], g: 200, life: [0.4, 0.8], size: [1.5, 3], shape: 'dot', up: 0.8 },
    bell: { col: ['#f3c969', '#fff1c8'], v: [20, 60], g: -20, life: [0.8, 1.2], size: [2, 3.5], shape: 'ring', up: 0.5, drag: 1 },
  };
  function Particles(cv, scale, rng) { this.cv = cv; this.ctx = cv ? cv.getContext('2d') : null; this.k = scale; this.list = []; this.rng = rng; this.spawned = 0; }
  Particles.prototype.burst = function (x, y, preset, n, o) {
    const P = PRESET[preset] || PRESET.spark;
    o = o || {};
    const R = this.rng;
    n = Math.max(0, Math.min(n | 0, CFG.particlesMax - this.list.length));
    for (let i = 0; i < n; i++) {
      const ang = o.dir !== undefined ? o.dir + (R() - 0.5) * (o.spread || 1.2) : -Math.PI / 2 + (R() - 0.5) * Math.PI * 2 * (1 - (P.up || 0) * 0.6);
      const v = P.v[0] + R() * (P.v[1] - P.v[0]);
      this.list.push({ x: x + (R() - 0.5) * (o.w || 0), y: y + (R() - 0.5) * (o.h || 0), vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, age: 0, life: P.life[0] + R() * (P.life[1] - P.life[0]),
        s: P.size[0] + R() * (P.size[1] - P.size[0]), col: P.col[Math.floor(R() * P.col.length)], P, rot: R() * 6.28, vr: (R() - 0.5) * 8 });
    }
    this.spawned += n;
  };
  Particles.prototype.step = function (dt) {
    const c = this.ctx;
    if (!c) return;
    c.clearRect(0, 0, this.cv.width, this.cv.height);
    if (!this.list.length) return;
    const k = this.k;
    const out = [];
    for (const p of this.list) {
      p.age += dt;
      if (p.age >= p.life) continue;
      const P = p.P;
      if (P.stopAt && p.age >= P.stopAt) { p.vx = 0; p.vy = 0; }
      p.vy += (P.g || 0) * dt;
      if (P.drag) { p.vx *= 1 - Math.min(0.9, P.drag * dt); p.vy *= 1 - Math.min(0.9, P.drag * dt * 0.5); }
      if (P.wind) p.vx += P.wind * dt * 0.5;
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      const a = 1 - Math.pow(p.age / p.life, 2);
      c.globalAlpha = clamp(a, 0, 1);
      c.fillStyle = p.col; c.strokeStyle = p.col;
      const x = p.x * k, y = p.y * k, s = p.s * k;
      switch (P.shape) {
        case 'rect': c.save(); c.translate(x, y); c.rotate(p.rot); c.fillRect(-s, -s * 0.5, s * 2, s); c.restore(); break;
        case 'leaf': c.save(); c.translate(x, y); c.rotate(p.rot); c.beginPath(); c.ellipse(0, 0, s * 1.4, s * 0.6, 0, 0, 6.283); c.fill(); c.restore(); break;
        case 'puff': c.globalAlpha *= 0.5; c.beginPath(); c.arc(x, y, s * (1 + p.age / p.life), 0, 6.283); c.fill(); break;
        case 'coin': c.beginPath(); c.arc(x, y, s, 0, 6.283); c.fill(); c.fillStyle = '#5e3f22'; c.fillRect(x - s * 0.3, y - s * 0.3, s * 0.6, s * 0.6); break;
        case 'ring': c.lineWidth = 1.2 * k; c.beginPath(); c.arc(x, y, s * (1 + 2 * p.age / p.life), 0, 6.283); c.stroke(); break;
        case 'bird': c.lineWidth = 1.6 * k; c.beginPath(); const f = Math.sin(p.age * 18) * 0.6; c.moveTo(x - s, y - s * f); c.quadraticCurveTo(x - s * 0.4, y, x, y + s * 0.2); c.quadraticCurveTo(x + s * 0.4, y, x + s, y - s * f); c.stroke(); break;
        default: c.beginPath(); c.arc(x, y, s, 0, 6.283); c.fill();
      }
      out.push(p);
    }
    c.globalAlpha = 1;
    this.list = out;
  };
  Particles.prototype.fade = function () { for (const p of this.list) p.life = Math.min(p.life, p.age + 0.15); };

  // ================================================================ 样式 ==
  const CSS = `
.dfx-root { position: fixed; inset: 0; z-index: 70; display: grid; place-items: center; pointer-events: auto; cursor: pointer; -webkit-tap-highlight-color: transparent; user-select: none; }
.dfx-dim { position: absolute; inset: 0; background: radial-gradient(120% 90% at 50% 45%, rgba(8, 23, 22, .35), rgba(4, 11, 11, .62)); opacity: 0; transition: opacity .25s ease; }
.dfx-root.is-on .dfx-dim { opacity: 1; }
.dfx-root.is-out { pointer-events: none; }
.dfx-root.is-out .dfx-dim { opacity: 0; }
.dfx-card { position: relative; width: 640px; height: 360px; flex: none; border-radius: 14px; overflow: hidden; transform-origin: 50% 50%;
  background: #112d2a linear-gradient(180deg, #102a27, #14332f); box-shadow: 0 0 0 2px #081d1b, 0 0 0 5px #0e2f2d, 0 0 0 6px rgba(124, 116, 80, .72), 0 22px 50px -12px rgba(0,0,0,.75);
  font-family: var(--f-display, "STKaiti","Kaiti SC","KaiTi",serif); color: #f6ecd6; }
.dfx-chip b.is-gain { color: #93d29f; } .dfx-chip b.is-cost { color: #e7907e; }
.dfx-pcv { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.dfx-ribbon { position: absolute; left: 50%; bottom: 12px; width: 64%; min-width: 410px; transform: translateX(-50%); padding: 8px 16px 9px; color: #f6ecd6;
  background: #112d2a linear-gradient(180deg, #0f2724, #143431); box-shadow: 0 6px 14px -6px rgba(6, 22, 21, .6), 0 0 0 1px rgba(8, 29, 27, .35);
  clip-path: polygon(1% 8%, 4% 0, 30% 5%, 60% 0, 97% 4%, 100% 14%, 99% 50%, 100% 88%, 96% 100%, 70% 95%, 40% 100%, 3% 96%, 0 84%, 1.4% 50%); font-family: var(--f-body, sans-serif); }
.dfx-chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 18px; align-items: baseline; }
.dfx-chip { display: inline-flex; align-items: baseline; gap: 6px; font-size: 15px; white-space: nowrap; }
.dfx-chip > .ico { width: 20px; height: 20px; align-self: center; }
.dfx-chip b { font: 600 22px/1.1 var(--f-num, Georgia, serif); font-variant-numeric: tabular-nums; }
.dfx-chip i { font-style: normal; font: 600 17px/1 var(--f-num, Georgia, serif); color: #93d29f; }
.dfx-chip i.is-cost { color: #e7907e; }
.dfx-chip i.is-amber { color: #eab87b; }
.dfx-chip.is-small { font-size: 13px; } .dfx-chip.is-small b { font-size: 16px; }
.dfx-fore { margin-top: 3px; text-align: center; font-size: 14px; color: #ded2b6; opacity: 0; }
.dfx-sbar { position: relative; height: 7px; margin: 5px 6% 0; border-radius: 4px; background: rgba(150, 180, 160, .084); overflow: hidden; }
.dfx-sbar > i { position: absolute; left: 0; top: 0; bottom: 0; width: 0; border-radius: 4px; background: linear-gradient(90deg, #a8742e, #e8b54a); }
.dfx-sbar.is-up > i { background: linear-gradient(90deg, #c8382c, #f8dc8e); }
.dfx-slbl { text-align: center; font-size: 12.5px; color: #b8ae92; margin-top: 2px; }
.dfx-ribbon.is-miss { filter: grayscale(.85); }
.dfx-miss { text-align: center; font: 24px/1.2 var(--f-display, serif); color: #ded2b6; letter-spacing: .1em; }
.dfx-hint { text-align: center; font-size: 14px; color: #b8ae92; margin-top: 2px; }
.dfx-caption { text-align: center; font-size: 13.5px; color: #ded2b6; margin-top: 2px; }
.dfx-good { position: absolute; right: calc(18% - 30px); bottom: 70px; z-index: 3; width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; font: 26px/1 var(--f-display, serif);
  color: #f3c969; background: radial-gradient(circle at 35% 30%, #4a3a44, #143533); box-shadow: 0 0 0 2px rgba(124, 116, 80, .72), 0 0 0 4px #0b2725, 0 4px 8px rgba(0,0,0,.4); }
.dfx-seal { position: absolute; right: 22px; top: 76px; width: 72px; height: 72px; display: grid; place-items: center; background: #c8382c; color: #fff4e0;
  font: 30px/1 var(--f-display, serif); letter-spacing: -.02em; writing-mode: vertical-rl; text-orientation: upright; border-radius: 4px 6px 3px 7px;
  box-shadow: inset 0 0 0 3px rgba(124, 116, 80, .72), inset 0 0 0 5px #c8382c, 0 2px 0 rgba(90,26,18,.6); filter: url(#dfx-rough); }
.dfx-banner { position: absolute; top: 0; left: 70px; width: 64px; height: 252px; z-index: 2; transform-origin: 50% 0; display: grid; place-items: start center; padding-top: 20px;
  background: linear-gradient(90deg, #0b1f1d, #133331 45%, #0b1f1d); color: #f8dc8e; box-shadow: 0 8px 18px rgba(0,0,0,.45);
  clip-path: polygon(0 0, 100% 0, 100% 94%, 88% 97%, 72% 93%, 50% 100%, 30% 94%, 12% 98%, 0 93%); }
.dfx-banner span { writing-mode: vertical-rl; text-orientation: upright; font: 30px/1.05 var(--f-display, serif); letter-spacing: .08em; text-shadow: 0 2px 0 #000; max-height: 216px; overflow: hidden; white-space: nowrap; }
.dfx-light { position: absolute; inset: 0; pointer-events: none; background: linear-gradient(105deg, transparent 30%, rgba(18, 45, 42, .9) 50%, transparent 70%); opacity: 0; }
.dfx-warm { position: absolute; inset: 0; pointer-events: none; background: radial-gradient(80% 70% at 50% 40%, rgba(255,196,110,.38), rgba(255,160,60,.12) 60%, transparent); opacity: 0; mix-blend-mode: screen; }
.dfx-vig { position: absolute; inset: 0; pointer-events: none; box-shadow: inset 0 0 60px 18px rgba(8, 29, 27, .55); opacity: 0; }
.dfx-skiphint { position: absolute; right: 14px; bottom: -26px; font: 12.5px/1 var(--f-body, sans-serif); color: rgba(243,231,204,.78); letter-spacing: .1em; }
.dfx-hd { position: absolute; left: 22px; top: 14px; color: #fff0c4; font: 400 30px/1.1 var(--f-title, serif); text-shadow: 0 2px 4px #000; }
html.sg-short .dfx-skiphint, .dfx-root.is-phone .dfx-skiphint { display: none; }
@media (prefers-reduced-motion: reduce) { .dfx-root * { transition: none !important; } }
`;
  function injectCss() {
    if (!hasDoc || document.getElementById('sg-dfx-css')) return;
    const s = document.createElement('style');
    s.id = 'sg-dfx-css';
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
    // 印面的粗糙边（3 % 噪声）
    const f = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    f.setAttribute('width', '0'); f.setAttribute('height', '0'); f.setAttribute('aria-hidden', 'true');
    f.style.position = 'absolute';
    f.innerHTML = '<filter id="dfx-rough"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7"/><feDisplacementMap in="SourceGraphic" scale="2.2"/></filter>';
    (document.body || document.documentElement).appendChild(f);
  }

  // ================================================================ 脚本登记表 ==
  const SCRIPTS = {};
  function define(id, s) { SCRIPTS[id] = Object.assign({ id, icon: id, sting: id, stage: 'city' }, s); return SCRIPTS[id]; }

  // ================================================================ 舞台 ==
  const STAGES = {};
  function registerStage(name, factory) { if (typeof factory === 'function') STAGES[name] = factory; return () => { if (STAGES[name] === factory) delete STAGES[name]; }; }
  function stageFor(res, script) {
    if (formFor(script ? script.id : SG.DomesticTiers ? SG.DomesticTiers.subId(res) : res.cmd, 'great') === 'none') return 'none';
    const s = script || SCRIPTS[SG.DomesticTiers ? SG.DomesticTiers.subId(res) : res.cmd] || {};
    if (s.stage === 'card') return 'card';
    try {
      const CV = SG.CityView;
      if (CV && STAGES.city && settings.cityView !== false && CV.isOpen && CV.isOpen(res.city)) return 'city';
      const q = (SG.Quality && SG.Quality.tier) || 'low';
      if (CV && STAGES.diorama && settings.cityView !== false && q !== 'low' && CV.canBuild && CV.canBuild(res.city)) return 'diorama';
    } catch (e) { /* 退回牌面 */ }
    return 'card';
  }

  // 缺省长度（不放音乐时；放音乐时 T / A 来自短乐）
  function timeMap(id, tier, form) {
    if (form === 'fast') {
      const T = CFG.fastT[tier] || 1.0;
      const R = Math.min(T - 0.5, 0.1 + CFG.fastAction);
      return { T, A: R, R, fast: true, a0: Math.max(0.05, R - CFG.fastAction), a1: R };
    }
    const d = CFG.defaults[tier] || CFG.defaults.normal;
    return finishMap(d[0], d[1], tier, id);
  }
  function finishMap(T, A, tier, id, chance) {
    T = Math.min(CFG.maxT, T);
    let R = A;
    // 确定的指令的普通档只有 A 段：结果在 0.55 T 揭示（§3.4）
    if (tier === 'normal' && A >= T - 1e-6) R = CFG.normalRevealK * T;
    R = clamp(R, 0.5, T - 0.4);
    return { T, A: Math.min(A, T), R, fast: false, a0: CFG.actionStart, a1: R };
  }

  // ================================================================ 短乐 ==
  function startSting(id, tier, fast, opts) {
    try {
      const Sfx = SG.Sfx, MS = SG.MusicStings;
      if (!Sfx || typeof Sfx.cmdSting !== 'function' || !Sfx.musicOn) return null;
      const family = (opts && opts.family) || familyOfPlayer();
      if (MS) {
        MS.ensure(id, family);
        if (fast) MS.tagKey(id, tier, family);
      }
      const r = Sfx.cmdSting(fast ? id + '~tag' : id, tier, { family, answerFamily: opts && opts.answerFamily, fast: !!fast });
      if (!r || !(r.duration > 0)) return null;
      const secs = r.sections || {};
      const offs = Object.keys(secs).map(k => secs[k]).filter(v => v > 0).sort((a, b) => a - b);
      const A = offs.length ? offs[0] : r.duration;
      return { key: r.key, T: r.duration, A };
    } catch (e) { warnOnce(e); return null; }
  }
  function tierSfx(tier) {
    if (tier === 'great') sfx('fx-great', 0.8); else if (tier === 'good') sfx('fx-good', 0.8); else if (tier === 'miss') sfx('fx-miss', 0.7);
  }

  // ================================================================ 记录的整理 ==
  // 一次「移动」会对每名武将写一条记录：合成一条（gens、troops、ids 合计）；拉拢 / 搜索等原样
  function coalesce(list) {
    const out = [];
    for (const r of list) {
      const last = out[out.length - 1];
      if (last && r.cmd === 'move' && last.cmd === 'move' && r.ok !== false && last.ok !== false && r.to === last.to && r.city === last.city && r.month === last.month) {
        last.gens = (last.gens | 0) + (r.gens | 0);
        last.troops = (last.troops | 0) + (r.troops | 0);
        last.ids = (last.ids || []).concat(r.ids || []);
        last.ruler = last.ruler || r.ruler;
        last.frontline = last.frontline || r.frontline;
        last._merged = (last._merged || [last._orig || last]).concat([r]);
        continue;
      }
      out.push(r.cmd === 'move' ? Object.assign({}, r, { _orig: r }) : r);
    }
    return out;
  }
  // 开发：阶段之前 / 之后（G.fxStages 是玩家上次看到的阶段，含回落滞后；§3.2）
  function fillStages(res) {
    if (res.cmd !== 'develop' || res.reason || typeof res.stBefore === 'number') return;
    const c = cityOf(res.city);
    if (!c) return;
    const b = DEV_BLDG[res.kind] || 'farms';
    const shown = shownStages(c);
    const thr = stageThr(b);
    const stB = shown ? shown[b] : thr.filter(x => res.before >= x).length;
    const stA = stageOf(b, c, stB);
    res.stBefore = stB; res.stAfter = stA;
    const cur = shown || currentStages(c);
    cur[b] = stA;
    rememberStages(c, cur);
  }

  // ================================================================ 结果条：每条指令的数字 ==
  // chip：{ icon, label, from, to } 滚动 · { label, delta } 只显示增减 · cost：花费（红、小号）· amber：琥珀色（稀释等）
  function chipsFor(script, res, ctx) {
    try { return (script.chips ? script.chips(res, ctx) : []) || []; } catch (e) { warnOnce(e); return []; }
  }

  // ================================================================ 导演 ==
  let queue = Promise.resolve();
  let current = null;
  const Fx = {
    CFG, STAGE_NAMES, BLDG_ZH, SCRIPTS, STAGES, PRESET,
    busy: false, auto: true, stats: null,
    get settings() { return settings || loadSettings(); },
    setSetting, loadSettings, formFor, stageFor, timeMap, define, registerStage, coalesce,
    get mode() { return (settings || loadSettings()).domestic; }, Particles,
    play(res, tierInfo, opts) {
      if (res && typeof res === 'object') { res._fxPlayed = true; if (res._orig) res._orig._fxPlayed = true; }
      const p = queue.then(() => run(res, tierInfo, opts || {})).catch(e => { warnOnce(e); });
      queue = p;
      return p;
    },
    skip() { if (current) current.skip(); },
    moment(id, res, opts) { return Fx.play(Object.assign({ cmd: id }, res || {}), null, opts); },
    harvest(records, opts) {
      if (records && typeof records === 'object') try { records._fxPlayed = true; } catch (e) { /* 忽略 */ }
      const g = G();
      const mine = (records || []).filter(h => { const c = g && g.cities ? g.cities[h.city] : null; return !c || !g || c.owner === g.player || (opts && opts.all); });
      if (!mine.length) return Promise.resolve();
      return Fx.play({ cmd: 'harvest', records: mine, _moment: true }, null, opts);
    },
    stageUps(list, opts) {
      if (list && typeof list === 'object') try { list._fxPlayed = true; } catch (e) { /* 忽略 */ }
      list = (list || []).filter(Boolean);
      if (!list.length) return Promise.resolve();
      // 每城一张（至多 3 城），同城的几座建筑列在一起
      const by = new Map();
      for (const s of list) { const k = s.city; if (!by.has(k)) by.set(k, []); by.get(k).push(s); }
      let p = Promise.resolve();
      let n = 0;
      for (const [cid, ups] of by) { if (n++ >= CFG.stageUpsMax) break; p = p.then(() => Fx.play({ cmd: 'stageUp', city: cid, ups, _moment: true }, null, opts)); }
      return p;
    },
    // 月初：比较 G.fxStages，列出这一个月里升阶的建筑（降阶不庆祝，只更新）
    monthStart(g) {
      g = g || G();
      const out = { stageUps: [] };
      if (!g || g.player < 0) return out;
      for (const c of g.citiesOf(g.player)) {
        const shown = shownStages(c);
        const now2 = currentStages(c);
        if (shown) for (const k of CORE()) if (now2[k] > shown[k]) out.stageUps.push({ city: c.id, building: k, from: shown[k], to: now2[k] });
        rememberStages(c, now2);
      }
      return out;
    },
    // 测试页：不经过规则，直接演一条记录（tests/domestic-fx.html）
    preview(res, tierInfo, opts) { return Fx.play(res, tierInfo, Object.assign({ preview: true }, opts || {})); },
  };

  async function run(res, tierInfo, opts) {
    if (!res || !hasDoc || !SG.DomesticTiers) return;
    const DT = SG.DomesticTiers;
    fillStages(res);
    const id = res.cmd === 'search' ? 'search' : DT.subId(res);
    const script = SCRIPTS[id] || SCRIPTS[res.cmd];
    if (!script) return;
    let ti = tierInfo || (res.cmd === 'harvest' && res.records ? harvestTier(res.records) : res.cmd === 'stageUp' ? { tier: 'great', why: ['stage'], stamp: DT.STAMPS.stageUp } : DT.tier(res));
    if (!ti || !ti.tier) return;
    const tier = ti.tier;
    const form = opts.form || formFor(id, tier);
    if (!opts.preview) countPlay(id);
    if (form === 'none') { tierSfx(tier); return; }
    const stageName = opts.stage || stageFor(res, script);
    if (stageName === 'none') { tierSfx(tier); return; }
    Fx.busy = true;
    try { if (SG.PaintedStage && stageName === 'card') await SG.PaintedStage.ready(id, res); await vignette(res, ti, script, id, form, stageName, opts); }
    catch (e) { warnOnce(e); }
    finally { Fx.busy = false; current = null; }
  }

  function harvestTier(records) {
    const DT = SG.DomesticTiers;
    let best = null;
    for (const h of records) {
      const t = DT.tier(Object.assign({ cmd: 'harvest' }, h));
      h._t = t;
      if (!best || DT.RANK[t.tier] > DT.RANK[best.tier]) best = t;
    }
    return best;
  }

  function vignette(res, ti, script, id, form, stageName, opts) {
    return new Promise(resolve => {
      injectCss();
      if (SG.CmdIcons) SG.CmdIcons.injectCss();
      const tier = ti.tier;
      const g = G();
      const fast = form === 'fast';
      // 时间：短乐就是时钟（§3.4）
      const sting = opts.silent ? null : startSting(script.sting || id, tier, fast, { answerFamily: answerFamilyOf(res) });
      let tm = timeMap(id, tier, form);
      if (sting && !fast) tm = finishMap(sting.T, sting.A, tier, id);
      if (res.cmd === 'harvest' && res.records && !fast) {
        // 秋收的蒙太奇：每城 1.1 秒（至多 4 城），不短于短乐、不长于 4.5 秒
        const n = Math.min(CFG.harvestMaxCities, res.records.length);
        const T = clamp(Math.max(tm.T, n * CFG.harvestPerCity + 1.1), 1.5, CFG.maxT);
        tm = { T, A: T - 1.1, R: T - 1.1, fast: false, a0: CFG.actionStart, a1: T - 1.1 };
      }
      if (opts.T) tm = Object.assign({}, tm, { T: opts.T });
      const T = tm.T, R = tm.R, settleAt = T - CFG.settle;
      const seed = hashStr(res.cmd + '|' + (g ? g.monthIndex : 0) + '|' + (res.city === undefined ? -1 : res.city) + '|' + (g ? (g.tokensFor ? g.tokensFor(g.player) - g.tokens : g.tokens) : 0) + '|' + (res.gen || 0));
      const rnd = SG.SeededRandom ? SG.SeededRandom(seed) : null;
      const rng = rnd ? () => rnd.nextDouble() : Math.random;
      const tl = new Timeline();
      const root = document.createElement('div');
      root.className = 'dfx-root';
      root.setAttribute('role', 'dialog');
      root.setAttribute('aria-label', (SG.CmdIcons ? SG.CmdIcons.label(id) : id) + '：' + ({ great: '大成', good: '佳', normal: '完成', miss: '未果' }[tier] || ''));
      root.innerHTML = '<div class="dfx-dim"></div>';
      document.body.appendChild(root);
      const ctx = { fx: Fx, res, tier, ti, id, script, T, A: tm.A, R, a0: tm.a0, a1: tm.a1, settle: settleAt, fast, rng, root, tl, g,
        city: cityOf(res.city), gen: genOf(res.gen), fc: facColor(res.f !== undefined ? res.f : playerF()), sting, opts };
      // 结果条与竖幅的内容在开场时算好（揭示的那一帧只建 DOM，不查表；§12 每帧 ≤ 1.5 ms）
      ctx.data = {
        chips: chipsFor(script, res, ctx),
        stageBar: script.stageBar && tier !== 'miss' ? safe(() => script.stageBar(res, ctx)) : null,
        forecast: script.forecast && tier !== 'miss' ? safe(() => script.forecast(res, ctx)) : null,
        caption: script.caption && tier !== 'miss' ? safe(() => script.caption(res, ctx)) : null,
        banner: script.banner && tier === 'great' ? safe(() => script.banner(res, ctx)) : null,
        miss: tier === 'miss' ? (script.miss ? safe(() => script.miss(res, ctx)) : null) || {} : null,
      };
      const factory = STAGES[stageName] || STAGES.card;
      let stage = null;
      try { stage = factory(ctx); } catch (e) { warnOnce(e); stage = STAGES.card(ctx); }
      ctx.stage = stage;
      let closed = false, skipped = false;
      const t0 = now();
      const stats = { id, tier, form, stage: stageName, T, R, key: sting ? sting.key : null, start: t0, maxFrameMs: 0, frames: 0, jsMs: 0, skippedAt: null, finalAt: null, closedAt: null, nodes: 0, particles: 0 };
      Fx.stats = stats;
      const cleanup = () => {
        if (closed) return;
        closed = true;
        W.removeEventListener('keydown', onKey, true);
        root.removeEventListener('pointerdown', onPointer);
        root.classList.add('is-out');
        try { if (stage && stage.close) stage.close(); } catch (e) { warnOnce(e); }
        stats.closedAt = now() - t0;
        stats.nodes = root.querySelectorAll('*').length;
        if (ctx.P) stats.particles = ctx.P.spawned;
        setTimeout(() => { tl.dispose(); if (root.parentNode) root.parentNode.removeChild(root); }, CFG.close * 1000);
        if (tier === 'great') { try { if (SG.Shell && SG.Shell.echo && SG.CmdIcons) { const m = SG.CmdIcons.META[id]; if (m && m.dock) SG.Shell.echo(m.dock, 'great'); } } catch (e) { /* 忽略 */ } }
        clearTimeout(safety);
        resolve();
      };
      const skip = () => {
        if (closed) return;
        if (skipped) { cleanup(); return; }
        skipped = true;
        stats.skippedAt = now() - t0;
        tl.skip();
        try { if (stage.skip) stage.skip(); } catch (e) { warnOnce(e); }
        if (ctx.P) ctx.P.fade();
        stats.finalAt = now() - t0;
        setTimeout(cleanup, CFG.closeAfterSkip * 1000);
      };
      current = { skip, ctx };
      const onPointer = e => { if (now() - t0 < CFG.ignoreInput) return; e.preventDefault(); e.stopPropagation(); skip(); };
      const onKey = e => {
        const k = e.key;
        if (k !== 'Enter' && k !== ' ' && k !== 'Escape' && k !== 'Spacebar' && e.code !== 'Space') return;
        e.preventDefault(); e.stopImmediatePropagation();
        if (e.repeat || now() - t0 < CFG.ignoreInput) return;
        skip();
      };
      root.addEventListener('pointerdown', onPointer);
      W.addEventListener('keydown', onKey, true);
      const safety = setTimeout(cleanup, (T + CFG.safetyExtra) * 1000);

      try { stage.open(); } catch (e) { warnOnce(e); }
      requestAnimationFrame(() => root.classList.add('is-on'));
      // ---- 四拍 ----
      try { stage.beat('cue', {}); } catch (e) { warnOnce(e); }
      tl.at(fast ? 0.05 : CFG.actionStart, () => stage.beat('action', { a0: tm.a0, a1: tm.a1 }));
      tl.at(R, () => { stage.beat('reveal', {}); reveal(ctx); });
      if (tier === 'good') tl.at(R + 0.05, () => { stage.beat('good', {}); flourish(ctx); });
      if (tier === 'great') tl.at(R + 0.05, () => { stage.beat('great', {}); spectacle(ctx); });
      if (tier === 'miss') tl.at(R, () => { stage.beat('miss', {}); missFx(ctx); });
      tl.at(settleAt, () => { try { stage.beat('settle', {}); } catch (e) { /* 忽略 */ } });
      tl.at(T, () => { if (!skipped) cleanup(); });
      // ---- 帧循环 ----
      let last = now();
      const frame = () => {
        if (closed) return;
        const a = now();
        tl.tick();
        if (ctx.P) ctx.P.step(Math.min(0.05, a - last));
        last = a;
        const ms = (now() - a) * 1000;
        stats.jsMs += ms; stats.frames++; if (ms > stats.maxFrameMs) { stats.maxFrameMs = ms; stats.maxFrameAt = +(a - t0).toFixed(2); }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  }
  function answerFamilyOf(res) {
    try {
      if (res.cmd !== 'ally' && res.cmd !== 'marriage') return null;
      const F = facOf(res.target);
      return F && SG.MusicStings ? SG.MusicStings.familyOf(F.culture) : null;
    } catch (e) { return null; }
  }

  // ---- 揭示：结果条滑入、数字滚动、预报、阶段条 ----
  function reveal(ctx) {
    const { tl, res, script, tier, fast } = ctx;
    const hud = ctx.stage.hud;
    if (!hud) return;
    const rb = document.createElement('div');
    rb.className = 'dfx-ribbon' + (tier === 'miss' ? ' is-miss' : '');
    hud.appendChild(rb);
    ctx.ribbon = rb;
    const t = tl.time();
    tl.anim(rb, [{ transform: 'translate(-50%, 120%)', opacity: 0 }, { transform: 'translate(-50%, 0)', opacity: 1 }], t, CFG.ribbonUp, { ease: 'cubic-bezier(.2,.9,.3,1.1)' });
    const cu = fast ? CFG.countUpFast : CFG.countUp;
    const D0 = ctx.data;
    if (tier === 'miss') {
      const m = D0.miss || {};
      rb.innerHTML = '<div class="dfx-miss">' + esc(m.title || '未果') + '</div>' + (m.hint ? '<div class="dfx-hint">' + esc(m.hint) + '</div>' : '');
      if (D0.chips.length) appendChips(ctx, rb, D0.chips, t + 0.1, cu, true);
      return;
    }
    appendChips(ctx, rb, D0.chips, t + 0.12, cu);
    // 阶段条（与城市相连的指令）
    const sb = D0.stageBar;
    if (sb) {
      const bar = document.createElement('div'); bar.className = 'dfx-sbar'; bar.innerHTML = '<i></i>';
      const lbl = document.createElement('div'); lbl.className = 'dfx-slbl';
      rb.appendChild(bar); rb.appendChild(lbl);
      const fill = bar.firstChild;
      const pct = v => clamp(v, 0, 1) * 100 + '%';
      fill.style.width = pct(sb.from);
      lbl.textContent = sb.startLabel || sb.label;
      tl.anim(fill, [{ width: pct(sb.from) }, { width: pct(sb.up ? 1 : sb.to) }], t + 0.12, cu, { ease: 'cubic-bezier(.2,.8,.2,1)' });
      tl.at(t + 0.12 + cu, () => {
        if (!sb.up) { lbl.textContent = sb.label; return; }
        bar.classList.add('is-up'); lbl.textContent = sb.upLabel;
        tl.anim(bar, [{ filter: 'brightness(1.8)' }, { filter: 'brightness(1)' }], tl.time(), 0.4);
      });
    }
    const fc = D0.forecast;
    const cap = D0.caption;
    if (cap) { const c = document.createElement('div'); c.className = 'dfx-caption'; c.innerHTML = cap; rb.appendChild(c); }
    if (fc) {
      const f = document.createElement('div'); f.className = 'dfx-fore'; f.innerHTML = fc;
      rb.appendChild(f);
      tl.anim(f, [{ opacity: 0 }, { opacity: 1 }], t + 0.3, 0.3);
    }
  }
  function safe(fn) { try { return fn(); } catch (e) { warnOnce(e); return null; } }
  function appendChips(ctx, rb, chips, at, cu, small) {
    const { tl } = ctx;
    const box = document.createElement('div'); box.className = 'dfx-chips';
    rb.appendChild(box);
    for (const c of chips.slice(0, 4)) {
      const el = document.createElement('span');
      el.className = 'dfx-chip' + (c.cost || small || c.small ? ' is-small' : '');
      const ic = c.icon && SG.UIIcons ? SG.UIIcons.svg(c.icon, 20) : '';
      const hasFT = typeof c.from === 'number' && typeof c.to === 'number';
      const d = hasFT ? c.to - c.from : c.delta;
      el.innerHTML = ic + '<span>' + esc(c.label || '') + '</span>' + (hasFT ? '<span class="dfx-from">' + esc(c.fmt ? c.fmt(c.from) : fmt(c.from)) + '</span><span>→</span><b></b>' : '<b></b>') +
        (c.text !== undefined ? '' : (typeof d === 'number' && (hasFT || c.delta !== undefined) ? '<i class="' + (c.cost || d < 0 ? 'is-cost' : '') + (c.amber ? ' is-amber' : '') + '"></i>' : ''));
      box.appendChild(el);
      const b = el.querySelector('b'), i = el.querySelector('i');
      if (c.text !== undefined) { b.textContent = c.text; continue; }
      if (hasFT) tl.count(b, c.from, c.to, at, cu, { fmt: c.fmt, sound: !c.cost && !c.quiet });
      else if (typeof c.delta === 'number') { b.className = c.cost || c.delta < 0 ? 'is-cost' : 'is-gain'; tl.count(b, 0, c.delta, at, cu, { fmt: v => (c.fmt ? c.fmt(v) : signed(v)), sound: !c.cost && !c.quiet }); }
      if (i && typeof d === 'number') { i.textContent = c.fmt && !hasFT ? '' : signed(d); if (!hasFT) i.remove(); }
    }
  }

  // ---- 好：一小节的光扫、一次粒子、「佳」圆印 ----
  function flourish(ctx) {
    const { tl, stage } = ctx;
    const t = tl.time() + 0.15;
    const hud = stage.hud;
    if (stage.light) tl.anim(stage.light, [{ opacity: 0, transform: 'translateX(-60%)' }, { opacity: 1, offset: 0.4 }, { opacity: 0, transform: 'translateX(60%)' }], t, 0.9, { ease: 'ease-in-out' });
    if (ctx.P && !reduced()) tl.at(t + 0.1, () => ctx.P.burst(CFG.card.w * 0.62, CFG.card.h * 0.5, ctx.goodPreset || 'gold', CFG.goodBurst, { w: 220, h: 60 }));
    tl.at(t + 0.35, () => {
      if (!ctx.ribbon || !hud) return;
      const s = document.createElement('div'); s.className = 'dfx-good'; s.textContent = '佳';
      hud.appendChild(s);
      tl.anim(s, [{ transform: 'scale(1.4)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], tl.time(), CFG.sealGood, { ease: 'cubic-bezier(.3,1.6,.5,1)' });
      if (!reduced()) tl.anim(ctx.ribbon, [{ transform: 'translate(-50%, 0)' }, { transform: 'translate(calc(-50% + 2px), 1px)' }, { transform: 'translate(-50%, 0)' }], tl.time() + CFG.sealGood, 0.1);
      sfx('fx-good', 0.7);
    });
  }
  // ---- 大成：竖幅、朱印、暖光、粒子、墨晕 ----
  function spectacle(ctx) {
    const { tl, stage, ti, res, script } = ctx;
    const t = tl.time() + 0.1;
    const hud = stage.hud;
    const bannerText = ctx.data ? ctx.data.banner : null;
    if (bannerText && hud) {
      const bn = document.createElement('div'); bn.className = 'dfx-banner'; bn.innerHTML = '<span>' + esc(bannerText) + '</span>';
      // 竖幅一行写完：字多时缩小字号（216 px 高的书写区）
      const n = Array.from(String(bannerText)).length;
      if (n > 6) { bn.firstChild.style.fontSize = Math.max(16, Math.floor(196 / n)) + 'px'; bn.firstChild.style.letterSpacing = '0'; }
      hud.appendChild(bn);
      tl.anim(bn, [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], t, CFG.bannerUnroll, { ease: 'cubic-bezier(.2,.8,.2,1)' });
      tl.at(ctx.settle, () => tl.anim(bn, [{ transform: 'scaleY(1)', opacity: 1 }, { transform: 'scaleY(0.05)', opacity: 0.2 }], tl.time(), 0.3, { fill: 'forwards' }));
    }
    if (stage.warm && !noFlash()) tl.anim(stage.warm, [{ opacity: 0 }, { opacity: 0.6, offset: 0.35 }, { opacity: 0.15 }], t, CFG.lightPulse, { ease: 'ease-out' });
    if (stage.vig) tl.anim(stage.vig, [{ opacity: 0 }, { opacity: 1 }], t, 0.4);
    tl.at(t + 0.3, () => {
      if (!hud) return;
      const s = document.createElement('div'); s.className = 'dfx-seal'; s.textContent = ti.stamp || '大成';
      hud.appendChild(s);
      const red = reduced();
      if (!red) tl.anim(s, [{ transform: 'scale(1.8) rotate(-8deg)', opacity: 0 }, { transform: 'scale(1) rotate(-4deg)', opacity: 1 }], tl.time(), CFG.sealGreat, { ease: 'cubic-bezier(.3,1.6,.5,1)' });
      else s.style.transform = 'rotate(-4deg)';
      if (ctx.P && !red) ctx.P.burst(CFG.card.w - 58, 112, 'seal', 14);
      if (!red && !noFlash() && stage.card) tl.anim(stage.card, [{ transform: stage.cardTransform() }, { transform: stage.cardTransform(CFG.shakePx, -CFG.shakePx * 0.6) }, { transform: stage.cardTransform(-CFG.shakePx * 0.6, CFG.shakePx * 0.4) }, { transform: stage.cardTransform() }], tl.time() + CFG.sealGreat, CFG.shakeSec, { fill: 'none' });
      sfx('fx-seal', 0.9);
      if (!ctx.sting) sfx('fx-great', 0.8);
    });
    if (ctx.P && !reduced()) tl.at(t + 0.5, () => ctx.P.burst(CFG.card.w * 0.62, CFG.card.h * 0.28, ctx.greatPreset || 'gold', CFG.greatBurst, { w: 400, h: 50 }));
  }
  // ---- 失手：去色 0.6 秒、灰色结果条（「未果」与下一步的建议）----
  function missFx(ctx) {
    const { tl, stage } = ctx;
    if (stage.card) tl.anim(stage.card, [{ filter: 'saturate(1)' }, { filter: 'saturate(.8) brightness(.95)', offset: 0.3 }, { filter: 'saturate(1)' }], tl.time(), 0.6, { fill: 'none' });
    if (!ctx.sting) sfx('fx-miss', 0.7);
  }

  // 演出在画好的城里（js/painted-stage.js 登记为 'card'）；这里只留一张没有人物的城景，画没到或出错时用
  STAGES.card = ctx => {
    const { root, res, id, tl, script } = ctx, card = document.createElement('div'), m = ctx.g ? ctx.g.month : 1;
    card.className = 'dfx-card';
    card.innerHTML = '<div class="dfx-light"></div><div class="dfx-warm"></div><div class="dfx-vig"></div><div class="dfx-hd"><b>' + esc((script.title ? safe(() => script.title(res, ctx)) : null) || (SG.CmdIcons ? SG.CmdIcons.label(id) : id)) + '</b></div><canvas class="dfx-pcv"></canvas><div class="dfx-skiphint">点击跳过</div>';
    card.style.background = '#112d2a url(' + ((SG.BUNDLE && SG.BUNDLE['art/scene' + ((((m - 1) / 3) | 0) % 4) + '.webp']) || 'art/scene' + ((((m - 1) / 3) | 0) % 4) + '.webp') + ') center/cover';
    root.appendChild(card);
    const cv = card.querySelector('canvas'), dpr = Math.min(2, W.devicePixelRatio || 1), k = Math.min(CFG.card.maxScale, (W.innerWidth || 1280) * 0.9 / CFG.card.w, (W.innerHeight || 720) * 0.85 / CFG.card.h);
    cv.width = CFG.card.w * dpr; cv.height = CFG.card.h * dpr; card.style.transform = 'scale(' + k + ')'; ctx.P = new Particles(cv, dpr, ctx.rng);
    return { el: card, card, hud: card, light: card.querySelector('.dfx-light'), warm: card.querySelector('.dfx-warm'), vig: card.querySelector('.dfx-vig'), cardTransform: () => 'scale(' + k + ')', open() {}, beat() {}, skip() {}, close() { tl.anim(card, [{ opacity: 1 }, { opacity: 0 }], tl.time(), CFG.close, { fill: 'forwards' }); } };
  };

  const factionName = f => { const F = facOf(f); return F ? F.name : ''; };

  // ================================================================ 各条指令（§5）==
  const nm = x => (x && x.name ? x.name : '');
  const cityName = id => { const c = cityOf(id); return c ? c.name : ''; };
  const stageNameOf = (b, s) => (STAGE_NAMES[b] || [])[clamp(s | 0, 0, 4)] || '';

  // ---- 开发（三项共用的结果条）----
  function devChips(res) {
    const lbl = { land: '土地', industry: '产业', town: '町' }[res.kind] || '开发';
    const out = [{ icon: res.kind === 'land' ? 'food' : res.kind === 'industry' ? 'gold' : 'city', label: lbl, from: res.before, to: res.after }];
    const mods = res.mods || {};
    const ZH = { gear: '装备', title: '官职', project: '营建', order: '民心', pact: '盟约', events: '时令' };
    const parts = Object.keys(ZH).filter(k => typeof mods[k] === 'number' && Math.abs(mods[k]) >= 0.005).map(k => ZH[k] + ' ' + (mods[k] > 0 ? '+' : '') + Math.round(mods[k] * 100) + '%');
    out.push({ label: '金', delta: -(res.cost || (SG.Balance ? SG.Balance.DevelopCost : 50)), cost: true });
    if (parts.length) out.push({ label: parts.join('　'), text: '', small: true });
    return out;
  }
  function devStageBar(res) {
    const b = DEV_BLDG[res.kind] || 'farms';
    const t = stageThr(b);
    const stB = typeof res.stBefore === 'number' ? res.stBefore : t.filter(x => res.before >= x).length;
    const stA = typeof res.stAfter === 'number' ? res.stAfter : t.filter(x => res.after >= x).length;
    const lo = stB > 0 ? t[stB - 1] : 0, hi = stB < 4 ? t[stB] : (SG.Balance ? SG.Balance.StatMax : 999);
    const k = v => (v - lo) / Math.max(1, hi - lo);
    const nextNm = stB < 4 ? STAGE_ORD[stB + 1] + '「' + stageNameOf(b, stB + 1) + '」' : '「' + stageNameOf(b, 4) + '」';
    return { from: k(res.before), to: k(res.after), up: stA > stB, label: BLDG_ZH[b] + '　' + Math.round(res.after) + ' / ' + hi + ' → ' + nextNm,
      startLabel: BLDG_ZH[b] + '　' + Math.round(res.before) + ' / ' + hi + ' → ' + nextNm,
      upLabel: BLDG_ZH[b] + ' 升至' + STAGE_ORD[stA] + '「' + stageNameOf(b, stA) + '」' };
  }
  function devBanner(res) {
    const b = DEV_BLDG[res.kind] || 'farms';
    if (res.after >= (SG.Balance ? SG.Balance.StatMax : 999)) return { land: '沃野千里', industry: '百炼成钢', town: '万家灯火' }[res.kind] || '鼎盛';
    return BLDG_ZH[b] + '　' + stageNameOf(b, res.stAfter);
  }
  const gold1 = v => (Math.floor(v * 10) / 10).toFixed(1);
  define('develop.land', {
    anchor: 'farms', shot: { kind: 'bldg', pitch: 38, distK: 3.2, yawFrom: 'gate' }, stageBar: devStageBar, chips: devChips, banner: devBanner,
    forecast(res) {
      const d = res.after - res.before, m = G() ? G().month : 1;
      return (m >= 8 ? '明年秋收' : '秋收') + '预计 <b>+' + Math.floor(d * (SG.Balance ? SG.Balance.FoodPerLand : 2.2)) + '</b> 粮（7 月）';
    },
    voice: { start: 'cmd.develop.start', great: 'cmd.develop.great' },
  });
  define('develop.industry', {
    anchor: 'workshop', shot: { kind: 'close', pitch: 30 }, stageBar: devStageBar, chips: devChips, banner: devBanner,
    forecast(res) { return '每月金 <b>+' + gold1((res.after - res.before) * (SG.Balance ? SG.Balance.GoldPerIndustry : 0.12)) + '</b>'; },
    voice: { start: 'cmd.industry.start', great: 'cmd.industry.great' },
  });
  define('develop.town', {
    anchor: 'houses', shot: { kind: 'bldg', pitch: 44 }, stageBar: devStageBar, chips: devChips, banner: devBanner,
    forecast(res) {
      const d = res.after - res.before;
      const def = Math.floor(res.after / 12) - Math.floor(res.before / 12);
      return '每月金 <b>+' + gold1(d * (SG.Balance ? SG.Balance.GoldPerTown : 0.05)) + '</b>' + (def > 0 ? '　城防 <b>+' + def + '</b>' : '') + '　人口增长加快';
    },
    voice: { start: 'cmd.town.start', great: 'cmd.town.great' },
  });

  // ---- 征兵 ----
  const WAN = ['', '兵满万人', '兵逾两万', '兵逾三万', '兵逾四万', '兵逾五万', '兵逾六万', '兵逾七万', '兵逾八万', '兵逾九万', '兵满十万'];
  define('recruit', {
    anchor: 'barracks', shot: { kind: 'gate.in' },
    chips(res) {
      const out = [{ icon: 'troops', label: '兵', from: res.before, to: res.after }, { icon: 'gold', label: '金', delta: -(res.cost || 0), cost: true }, { label: '人口', delta: -(res.n || 0), cost: true, quiet: true }];
      return out;
    },
    forecast(res) {
      const need = Math.ceil((res.n || 0) / (SG.Balance ? SG.Balance.TroopsPerFood : 40));
      const dil = typeof res.trainingBefore === 'number' && res.trainingAfter < res.trainingBefore ? '　<span style="color:#b36b12">训练 ' + res.trainingBefore + ' → ' + res.trainingAfter + '</span>' : '';
      return '每月耗粮 <b>+' + need + '</b>' + dil;
    },
    banner(res) { const m = Math.floor((res.cityAfter || 0) / 10000); return (res.cityAfter || 0) > (res.cityBefore || 0) && Math.floor((res.cityBefore || 0) / 10000) < m ? WAN[clamp(m, 1, 10)] : nm(genOf(res.gen)) + '部　满员'; },
    voice: { start: 'cmd.recruit.start', great: 'cmd.recruit.great' },
  });

  // ---- 训练 ----
  define('train', {
    anchor: 'drill', shot: { kind: 'bldg', pitch: 40, orbit: 8 },
    chips(res) {
      const DT = SG.DomesticTiers;
      const rb = DT.trainRank(res.before), ra = DT.trainRank(res.after);
      return [{ icon: 'training', label: '训练', from: res.before, to: res.after }, { label: rb !== ra ? rb + ' → ' + ra : ra, text: '', small: true }];
    },
    forecast(res) {
      const nx = SG.DomesticTiers.nextRank(res.after);
      return nx ? '再练 <b>' + nx.need + '</b> 点升为「' + nx.name + '」' : '已是百战之师';
    },
    banner() { return '百战之师'; },
    voice: { start: 'cmd.train.start', great: 'cmd.train.great' },
  });

  // ---- 搜索（唯一有分支的一幕）----
  define('search', {
    anchor: 'tavern', shot: { kind: 'bldg', pitch: 24 },
    title(res) { return res.outcome === 'talent' ? '搜索·得贤' : res.outcome === 'item' ? '搜索·宝现' : '搜索'; },
    chips(res) {
      if (res.outcome === 'gold') return [{ icon: 'gold', label: '金', delta: res.value }];
      if (res.outcome === 'food') return [{ icon: 'food', label: '粮', delta: res.value }];
      if (res.outcome === 'talent') { const f = genOf(res.found); return f ? [{ label: f.name, text: '', small: false }, { label: '武', text: String(f.war) }, { label: '智', text: String(f.intel) }, { label: '政', text: String(f.pol) }] : []; }
      if (res.outcome === 'item') { const it = itemOf(res.item); return [{ label: it ? it.name : '宝物', text: '' }]; }
      return [];
    },
    forecast(res) {
      if (res.outcome === 'talent') {
        const f = genOf(res.found), g = G();
        let p = null;
        try { const who = genOf(res.gen); if (f && who && g) p = SG.Commands.hireChance(f, who, g.player); } catch (e) { p = null; }
        return f ? '最高能力 <b>' + maxStat(f) + '</b>' + (p !== null ? '　可登用，成功率约 <b>' + Math.round(p * 100) + '%</b>' : '') : null;
      }
      if (res.outcome === 'item') { const it = itemOf(res.item); return it ? rarityZh(it.rarity) + (it.slot ? ' · ' + it.slot : '') : null; }
      const c = cityOf(res.city), g = G();
      if (res.outcome === 'food' && c && g) { const need = Math.max(1, Math.trunc(g.troopsIn(c) / (SG.Balance ? SG.Balance.TroopsPerFood : 40))); return '可支用约 <b>' + Math.max(1, Math.round(res.value / need)) + '</b> 月'; }
      if (res.outcome === 'gold') return '可再开发 <b>' + Math.floor(res.value / (SG.Balance ? SG.Balance.DevelopCost : 50)) + '</b> 次';
      return null;
    },
    miss() { return { title: '一无所获', hint: '人才往往藏于名城：多寻访几次，或换智力高的武将' }; },
    banner(res) { if (res.outcome === 'item') { const it = itemOf(res.item); return '宝现　' + (it ? it.name : ''); } const f = genOf(res.found); return '得遇贤才　' + nm(f); },
    voice: { start: 'cmd.search.start', none: 'cmd.search.none', talent: 'cmd.search.talent' },
  });
  function itemOf(id) { try { if (SG.Items && SG.Items.get && id !== null && id !== undefined) return SG.Items.get(id) || null; } catch (e) { /* 无装备 */ } return null; }
  function rarityZh(r) { try { const R = SG.Items && SG.Items.rarityInfo ? SG.Items.rarityInfo(r) : null; if (R && (R.zh || R.name)) return R.zh || R.name; } catch (e) { /* 忽略 */ } return { common: '普通', uncommon: '精良', rare: '稀有', epic: '史诗', legendary: '传说' }[r] || r || ''; }

  // ---- 登用 ----
  define('hire', {
    anchor: 'palace', shot: { kind: 'close' },
    chips(res) { const t = genOf(res.target); return t ? [{ label: t.name, text: '' }, { label: '武', text: String(t.war) }, { label: '智', text: String(t.intel) }, { label: '政', text: String(t.pol) }] : []; },
    forecast(res) {
      const t = genOf(res.target);
      let sp = null;
      try { const s = SG.Specials && SG.Specials.of ? SG.Specials.of(t) : null; sp = s && (s.name || (s[0] && s[0].name)); } catch (e) { sp = null; }
      return (typeof res.p === 'number' ? '成功率 ' + Math.round(res.p * 100) + '%' : '') + (t && typeof t.loyalty === 'number' && res.ok ? '　忠诚 <b>' + t.loyalty + '</b>' : '') + (sp ? '　必杀「' + esc(sp) + '」' : '');
    },
    miss(res) { const t = genOf(res.target); return { title: nm(t) + ' 婉拒', hint: '德高者更易得人：提高德或换智力高的使者' }; },
    banner(res) { return nm(genOf(res.target)) + '　归心'; },
    voice: { ask: 'cmd.hire.ask', yes: 'cmd.hire.yes', no: 'cmd.hire.no' },
  });

  // ---- 移动 ----
  define('move', {
    anchor: 'gate.out', shot: { kind: 'gate.out' },
    chips(res) {
      const c = cityOf(res.to), g = G();
      if (!c || !g) return [{ label: '→ ' + cityName(res.to), text: '' }];
      const now2 = g.troopsIn(c);
      return [{ label: '→ ' + c.name + '　兵', from: Math.max(0, now2 - (res.troops || 0)), to: now2, icon: 'troops' }, { label: '武将', text: String(res.gens || 1), small: true }];
    },
    forecast(res) { return res.frontline ? '<span style="color:#a8371f">前线</span>：' + esc(cityName(res.to)) + ' 与敌接壤' : (res.hops > 1 ? '途经 ' + (res.hops - 1) + ' 城' : null); },
    banner(res) { return '大军星驰　' + cityName(res.to); },
    voice: { start: 'cmd.move.start' },
  });

  // ---- 输送 ----
  define('transport', {
    anchor: 'granary', shot: { kind: 'bldg' },
    chips(res) {
      const out = [];
      if (res.gold > 0) out.push({ icon: 'gold', label: '金', delta: -res.gold, cost: true });
      if (res.food > 0) out.push({ icon: 'food', label: '粮', delta: -res.food, cost: true });
      const need = Math.max(1, res.destNeed || 0);
      if (res.destNeed > 0) out.push({ label: cityName(res.to) + ' 粮可支', from: Math.floor(res.destFoodBefore / need), to: Math.floor((res.destFoodBefore + res.food) / need), fmt: v => fmt(v) + ' 月' });
      else out.push({ label: '→ ' + cityName(res.to), text: '' });
      return out;
    },
    forecast(res) { return '自 ' + esc(cityName(res.city)) + ' 送往 ' + esc(cityName(res.to)); },
    banner(res) { const need = res.destNeed || 0; const rescue = need > 0 && res.destFoodBefore < 2 * need && res.destFoodBefore + res.food >= 6 * need; return rescue ? '转输' + cityName(res.to) + '　解燃眉之急' : '辎重如山'; },
    voice: { start: 'cmd.transport.start' },
  });

  // ---- 外交·同盟 ----
  define('ally', {
    anchor: 'palace', shot: { kind: 'close' },
    title() { return '外交·同盟'; },
    sub(res) { return (cityName(res.city) || '') + ' → ' + factionName(res.target); },
    chips(res) {
      const out = [];
      if (res.gift > 0) out.push({ icon: 'gold', label: '礼金', delta: -res.gift, cost: true });
      if (typeof res.p === 'number') out.push({ label: '成功率', text: Math.round(res.p * 100) + '%', small: true });
      return out;
    },
    forecast(res) {
      const g = G();
      if (!res.ok || !g) return null;
      const n = res.months || (SG.Balance ? SG.Balance.AllianceMonths : 12);
      return '同盟至 <b>' + (g.year + Math.floor((g.month - 1 + n) / 12)) + '</b> 年 <b>' + ((g.month - 1 + n) % 12 + 1) + '</b> 月';
    },
    miss(res) { return { title: factionName(res.target) + ' 拒绝', hint: '礼金越厚、人望越高越易成功' }; },
    banner(res) { return '与' + factionName(res.target) + '结盟'; },
    voice: { yes: 'cmd.ally.yes', no: 'cmd.ally.no' },
  });

  // ---- 外交·离间（牌面，夜色）----
  define('discord', {
    stage: 'card',
    title() { return '外交·离间'; },
    sub(res) { const t = genOf(res.target); return t ? factionName(t.faction) + '·' + t.name : ''; },
    chips(res) { return res.ok ? [{ label: '忠诚', from: (res.loyaltyAfter || 0) + (res.d || 0), to: res.loyaltyAfter || 0, icon: 'loyalty' }] : []; },
    forecast(res) { return res.ok && res.loyaltyAfter < 40 ? '<span style="color:#a8371f">忠诚低于 40，可能出奔</span>' : null; },
    miss(res) { return { title: nm(genOf(res.target)) + ' 识破了离间之计', hint: '智力高于对方时更易成功' }; },
    banner(res) { return nm(genOf(res.target)) + '　离心'; },
    voice: { ok: 'cmd.discord.ok' },
  });

  // ---- 外交·拉拢（牌面）----
  define('persuade', {
    stage: 'card',
    title() { return '外交·拉拢'; },
    sub(res) { const t = genOf(res.target); return t ? nm(t) : ''; },
    chips(res) {
      const t = genOf(res.target);
      if (!res.ok || !t) return [];
      return res.surrendered ? [{ icon: 'city', label: cityName(res.cityId) + ' 归入我方', text: '' }] : [{ icon: 'troops', label: t.name + ' 率兵', text: fmt(t.troops || 0) }];
    },
    forecast(res) { return res.ok ? (res.surrendered ? esc(cityName(res.cityId)) + ' 城归附' : esc(nm(genOf(res.target))) + ' 来投') : null; },
    miss(res) { return { title: nm(genOf(res.target)) + ' 不为所动', hint: '对方忠诚越低越易劝降；派智力高的使者' }; },
    banner(res) { return res.surrendered ? cityName(res.cityId) + '　献城' : nm(genOf(res.target)) + '　倒戈'; },
    voice: { yes: 'cmd.persuade.yes' },
  });

  // ---- 出征 ----
  define('attack', {
    anchor: 'gate.out', shot: { kind: 'gate.out' },
    sub(res) { return (cityName(res.city) || '') + ' → ' + cityName(res.to); },
    chips(res) {
      const days = res.troops > 0 ? Math.floor((res.food || 0) / Math.max(1, Math.floor(res.troops / (SG.Balance ? SG.Balance.BattleFoodPerTroops : 250)))) : 0;
      return [{ icon: 'troops', label: '兵', text: fmt(res.troops || 0) }, { label: '武将', text: String(res.gens || 1), small: true }, { icon: 'food', label: '军粮', text: fmt(res.food || 0) + '（约 ' + days + ' 日）', small: true }];
    },
    forecast(res) { return '攻打 <b>' + esc(cityName(res.to)) + '</b>'; },
    banner(res) {
      const g = G();
      if (res.ruler && g) return rulerOf(g.player).name + '　亲征';
      const w = Math.floor((res.troops || 0) / 10000);
      return '大军' + (w >= 1 && w <= 10 ? NUM_ZH[w] + '万' : '') + '　出师';
    },
    voice: { start: 'cmd.attack.start' },
  });

  // ---- 赏赐 ----
  define('reward', {
    anchor: 'palace', shot: { kind: 'close' },
    chips(res) {
      const out = [{ label: '忠诚', from: res.before, to: res.after, icon: 'loyalty' }];
      if (res.gift !== null && res.gift !== undefined) { const it = itemOf(res.gift); out.push({ label: '赐 ' + (it ? it.name : '宝物'), text: '', small: true }); }
      else out.push({ icon: 'gold', label: '金', delta: -(res.cost || (SG.Balance ? SG.Balance.RewardGold : 100)), cost: true });
      return out;
    },
    forecast(res) { return res.after >= 100 ? '<b>誓死效忠</b>' : '距满忠诚 ' + (100 - res.after); },
    banner(res) { return nm(genOf(res.gen)) + '　誓死效忠'; },
    voice: { thanks: 'cmd.reward.thanks' },
  });

  // ---- 交易 ----
  define('trade', {
    anchor: 'market', shot: { kind: 'close' },
    title(res) { return res.side === 'sell' ? '交易·卖粮' : '交易·买粮'; },
    chips(res) {
      return res.side === 'sell' ? [{ icon: 'food', label: '粮', delta: -res.food, cost: true }, { icon: 'gold', label: '金', delta: res.goldOut || res.gold }]
        : [{ icon: 'gold', label: '金', delta: -res.gold, cost: true }, { icon: 'food', label: '粮', delta: res.food }];
    },
    forecast(res) {
      const g = G(), m = g ? g.month : 1;
      return '本月粮价 <b>' + res.price + '</b> / 100' + (res.side === 'buy' && !(m >= 7 && m <= 9) ? '　<span style="color:#6e5d53">秋后粮价最低（7–9 月）</span>' : '');
    },
    banner(res) { return res.side === 'sell' ? '高价售粮' : '丰年购粮'; },
  });

  // ---- 任命 ----
  define('appoint', {
    anchor: 'palace', shot: { kind: 'close' },
    chips(res) { return [{ label: '太守 ' + nm(sc0(res)), text: '' }, { label: '政治', text: String(res.pol) }].concat(res.prevPol ? [{ label: '前任', text: String(res.prevPol), small: true }] : []); },
    forecast(res) { const c = cityOf(res.city); return c ? esc(c.name) + ' 的开发由太守主持　政治 <b>' + res.pol + '</b>' : null; },
    banner(res) { return nm(genOf(res.gen)) + ' 治 ' + cityName(res.city); },
  });
  function sc0(res) { return genOf(res.gen); }

  // ---- 市场（ITEMS 自己揭示；这里是城池视图 / 牌面的购入一幕）----
  define('market', {
    anchor: 'shop', shot: { kind: 'close' },
    chips(res) { const it = itemOf(res.item); return [{ label: it ? it.name : '装备', text: '' }, { label: rarityZh(res.rarity), text: '', small: true }].concat(res.price ? [{ icon: 'gold', label: '金', delta: -res.price, cost: true }] : []); },
    banner(res) { const it = itemOf(res.item); return '神兵　' + (it ? it.name : ''); },
  });

  // ---- 授官（TITLES 有自己的仪式；这里是缺省的一幕）----
  define('title', {
    anchor: 'palace', shot: { kind: 'close' },
    chips(res) { return [{ label: (res.titleName || '官职'), text: '' }, { label: '品阶', text: '★'.repeat(clamp(res.titleTier | 0, 1, 5)), small: true }]; },
    banner(res) { return '册封　' + (res.titleName || ''); },
  });

  // ---- 秋收（时刻 §9.1）----
  define('harvest', {
    anchor: 'farms', shot: { kind: 'bldg' },
    title() { return '秋收'; },
    sub() { const g = G(); return g ? g.year + '年 七月' : ''; },
    chips(res) {
      const recs = res.records || [];
      const tot = recs.reduce((a, h) => a + (h.harvest || 0), 0);
      const out = [{ icon: 'food', label: '粮', delta: tot }];
      if (recs.length > CFG.harvestMaxCities) out.push({ label: '另有 ' + (recs.length - CFG.harvestMaxCities) + ' 城', text: '', small: true });
      return out;
    },
    forecast(res) { const recs = res.records || []; return recs.length ? recs.slice().sort((a, b) => b.harvest - a.harvest).slice(0, 3).map(h => esc(cityName(h.city)) + ' +' + fmt(h.harvest)).join('　') : null; },
    miss() { return { title: '收成不佳', hint: '储粮以备：冬春之交粮价最高' }; },
    banner() { return '大有之年'; },
  });

  // ---- 城池升阶（时刻 §9.2）----
  define('stageUp', {
    title() { return '城池升阶'; },
    sub(res) { return cityName(res.city); },
    chips(res) { return (res.ups || []).slice(0, 3).map(u => ({ label: (BLDG_ZH[u.building] || u.building) + '　' + stageNameOf(u.building, u.from) + ' → ' + stageNameOf(u.building, u.to), text: '' })); },
    banner(res) { const u = (res.ups || [])[0]; return u ? (BLDG_ZH[u.building] || '') + '　' + stageNameOf(u.building, u.to) : '升格'; },
  });

  // ---- 月初（只有短乐；牌面保留给测试页）----
  define('month', { stage: 'card', chips() { return []; },});

  // ---- ENGAGEMENT 的新指令与时刻（§5.18–§5.28）----
  define('build', {
    anchor: 'project', shot: { kind: 'bldg' },
    title(res) { return res.done || res.sub === 'done' ? '营建·落成' : '营建'; },
    sub(res) { return [cityName(res.city), res.projectName || res.project || ''].filter(Boolean).join(' · '); },
    chips(res) { return res.done || res.sub === 'done' ? [{ label: res.projectName || '工程', text: '落成' }] : [{ icon: 'gold', label: '金', delta: -(res.cost || 0), cost: true }].concat(res.months ? [{ label: '工期', text: res.months + ' 月', small: true }] : []); },
    banner(res) { return (res.projectName || '工程') + '　落成'; },
  });
  const caravanBack = res => res.sub === 'return' || (res.sub !== 'depart' && res.profit !== undefined && res.profit !== null) || !!res.lost;
  define('caravan', {
    anchor: 'market', shot: { kind: 'gate.out' },
    title(res) { return caravanBack(res) ? '通商·归来' : '通商'; },
    chips(res) {
      const items = Array.isArray(res.items) ? res.items : res.item !== undefined && res.item !== null ? [res.item] : [];
      return caravanBack(res) ? [{ icon: 'gold', label: '利', delta: res.profit || 0 }].concat(items.length ? [{ label: '带回 ' + items.length + ' 件', text: '', small: true }] : [])
        : [{ icon: 'gold', label: '本金', delta: -(res.gold || res.invest || 0), cost: true }];
    },
    miss() { return { title: '商队失散', hint: '路途越远越险：派智力高的领队，或走商路枢纽' }; },
    banner() { return '商队满载而归'; },
  });
  define('explore', {
    anchor: 'gate.out', shot: { kind: 'gate.out' },
    title(res) { return res.outcome || res.sub === 'return' ? '探索·归来' : '探索'; },
    chips(res) {
      const out = [];
      if (res.outcome === 'clue' || res.clue) out.push({ label: '藏宝图 · 线索', text: '' });
      if ((res.outcome === 'item' || res.sub === 'return') && res.item !== undefined && res.item !== null) out.push({ label: (itemOf(res.item) || {}).name || '古物', text: '' });
      if (res.prestige) out.push({ icon: 'prestige', label: '声望', delta: res.prestige });
      if (res.gold) out.push({ icon: 'gold', label: '金', delta: res.gold });
      if (!res.outcome && res.sub !== 'return') out.push({ label: '前往 ' + (res.siteName || '名胜'), text: '' });
      return out;
    },
    miss() { return { title: '出师不利', hint: '领队受了点伤，休养几月便好：带上智力或武力高的随从' }; },
    banner(res) { return res.outcome === 'clue' ? '藏宝图　得一线索' : '探幽得宝'; },
  });
  define('gift', {
    anchor: 'palace', shot: { kind: 'gate.out' },
    sub(res) { return '→ ' + factionName(res.target); },
    chips(res) { return [res.gold ? { icon: 'gold', label: '礼金', delta: -res.gold, cost: true } : null, typeof res.dRel === 'number' ? { label: '邦交', delta: res.dRel } : null].filter(Boolean); },
    banner(res) { return '厚礼交欢　' + factionName(res.target); },
  });
  define('marriage', {
    anchor: 'palace', shot: { kind: 'est' },
    sub(res) { return '→ ' + factionName(res.target); },
    chips(res) { return res.cost ? [{ icon: 'gold', label: '聘礼', delta: -res.cost, cost: true }] : []; },
    miss(res) { return { title: factionName(res.target) + ' 婉拒联姻', hint: '邦交越好、国势相当时越易成功' }; },
    banner(res) { return '秦晋之好　' + factionName(res.target); },
  });
  define('tribute', {
    anchor: 'treasury', shot: { kind: 'bldg' },
    title(res) { return res.mode === 'demand' ? '外交·索贡' : '外交·纳贡'; },
    sub(res) { return factionName(res.target); },
    chips(res) { return res.pay ? [{ icon: 'gold', label: res.mode === 'demand' ? '贡金' : '纳金', delta: res.mode === 'demand' ? res.pay : -res.pay, cost: res.mode !== 'demand' }] : []; },
    miss(res) { return { title: factionName(res.target) + ' 拒绝', hint: res.mode === 'demand' ? '对方越弱、我方兵势越盛越易应允' : '对方不屑：先改善邦交' }; },
    banner(res) { return factionName(res.target) + '　来朝'; },
  });
  define('hostage', {
    anchor: 'gate', shot: { kind: 'gate.out' },
    title(res) { return res.back ? '质子·归来' : '质子'; },
    sub(res) { return nm(genOf(res.gen)) + (res.target !== undefined ? ' · ' + factionName(res.target) : ''); },
    chips(res) { return res.back && res.exp ? [{ label: '经验', delta: res.exp }] : []; },
    banner(res) { return nm(genOf(res.gen)) + '　归国'; },
  });
  define('truce', {
    anchor: 'walls', shot: { kind: 'gate.in' },
    sub(res) { return factionName(res.target); },
    chips(res) { return res.gold ? [{ icon: 'gold', label: '金', delta: -res.gold, cost: true }] : []; },
    miss(res) { return { title: factionName(res.target) + ' 不允停战', hint: '礼金已作馈赠；双方兵力相当时更易议和' }; },
    banner() { return '息兵罢战'; },
  });
  define('tradepact', {
    anchor: 'market', shot: { kind: 'close' },
    sub(res) { return factionName(res.target); },
    chips() { return []; },
    miss(res) { return { title: factionName(res.target) + ' 拒绝互市', hint: '先赠礼改善邦交' }; },
    banner() { return '互市通商'; },
  });
  define('submit', {
    anchor: 'palace', shot: { kind: 'gate.in' },
    sub(res) { return factionName(res.from); },
    chips(res) { return [{ icon: 'city', label: '城', delta: res.cities || 0 }, { label: '武将', delta: res.gens || 0 }]; },
    banner(res) { return factionName(res.from) + '　归附'; },
  });
  define('mission', {
    anchor: 'palace', shot: { kind: 'close' },
    title() { return '国策·功成'; },
    sub(res) { return res.name || res.id || ''; },
    chips(res) { return res.reward && typeof res.reward === 'object' ? Object.keys(res.reward).slice(0, 3).map(k => ({ label: { gold: '金', prestige: '声望', food: '粮' }[k] || k, delta: +res.reward[k] || 0 })) : []; },
    banner() { return '国策功成'; },
  });
  define('festival', {
    anchor: 'capital', shot: { kind: 'est' },
    title(res) { return (res.grade || res.sub) === 'grand' ? '节庆·盛大' : '节庆'; },
    chips(res) { return res.cost ? [{ icon: 'gold', label: '金', delta: -res.cost, cost: true }] : []; },
    banner() { return '与民同乐'; },
  });
  define('wenhui', {
    anchor: 'academy', shot: { kind: 'close' },
    title() { return '文会'; },
    chips(res) { return [{ label: '名次', text: '第' + (NUM_ZH[res.place] || res.place) + '名' }]; },
    banner() { return '文会魁首'; },
  });

  // ================================================================ 自动接线 ==
  // strategy-screen.js 还没有自己调用 play() 时：玩家势力的指令记录（SG.Events 'command'）在下一拍合并后演出；
  // 同一条记录若已经由 play() 演过（W8 接上之后）就不再演。秋收与城池升阶在换月动画结束之后演。
  const AUTO_SKIP = { market: 1, title: 1 };     // 这两样由 ITEMS / TITLES 自己的画面揭示
  let pend = [], pendTimer = 0;
  let inMonthEnd = false;          // StrategyAI.endMonth 正在跑（'month.phase' snapshot … news）：这时写的记录（营建落成、商队归来……）留到换月之后
  function onCommandEvt(cmd, res) {
    if (!Fx.auto || !hasDoc || !res || res.delegated) return;
    const g = G();
    if (!g || res.f !== g.player || g.player < 0 || AUTO_SKIP[cmd]) return;
    if (Fx.mute && Fx.mute[cmd]) return;          // 调用方自己演（如登用结果的大场面 UI.recruitFx）
    if (cmd === 'recruit' && SG.Growth && SG.Growth.on()) return;   // 治世：在整军页、常令里征兵，窗口自己有回话，不再盖一幕
    if (inMonthEnd) { (monthMoments = monthMoments || []).push(res); return; }
    pend.push(res);
    if (!pendTimer) pendTimer = setTimeout(flushPending, 0);
  }
  let monthMoments = null;
  function flushPending() {
    pendTimer = 0;
    const list = coalesce(pend.filter(r => !r._fxPlayed));
    pend = [];
    for (const r of list) {
      if (r._fxPlayed || (r._orig && r._orig._fxPlayed)) continue;
      Fx.play(r);
    }
  }
  let monthPend = null;
  function onPhase(name, ctx) {
    if (!Fx.auto || !hasDoc || !ctx || !ctx.g) return;
    if (name === 'snapshot') { inMonthEnd = true; return; }
    if (name !== 'news') return;
    const g = ctx.g;
    if (g.player < 0) { inMonthEnd = false; return; }
    const harvests = (ctx.harvests || []).filter(h => { const c = g.cities[h.city]; return c && c.owner === g.player; });
    const ms = Fx.monthStart(g);
    if (ctx.stageUps && Array.isArray(ctx.stageUps)) for (const s of ms.stageUps) ctx.stageUps.push(s);
    monthPend = { harvests, stageUps: ms.stageUps, src: ctx.harvests, srcUps: ctx.stageUps, at: now(), month: ctx.next ? ctx.next.monthIndex : g.monthIndex, moments: null };
    // news 是最后一相：之后（同一任务里）还有记录也算这一月的；下一拍再收
    // 换月动画在 endMonth 返回之后才建（同一任务内）：下一拍再看
    setTimeout(waitMonth, 50);
  }
  function waitMonth() {
    const p = monthPend;
    if (!p) return;
    const busy = document.querySelector('.sg-monthfx') || (SG.BattleController && SG.BattleController.current);
    if (busy && now() - p.at < 20) { setTimeout(waitMonth, 120); return; }
    monthPend = null;
    inMonthEnd = false;
    const moments = coalesce((monthMoments || []).filter(r => !r._fxPlayed));
    monthMoments = null;
    let q = Promise.resolve();
    if (p.harvests.length && !(p.src && p.src._fxPlayed)) q = q.then(() => (p.src && p.src._fxPlayed ? null : Fx.harvest(p.harvests)));
    if (p.stageUps.length && !(p.srcUps && p.srcUps._fxPlayed)) q = q.then(() => (p.srcUps && p.srcUps._fxPlayed ? null : Fx.stageUps(p.stageUps)));
    // 月末写下的时刻（营建落成、商队 / 探索归来、归附、国策、节庆、文会），总长守 8 秒的月初预算（INTEGRATION §6.6）：至多 2 段
    for (const r of moments.slice(0, 2)) q = q.then(() => (r._fxPlayed ? null : Fx.play(r)));
  }
  function attach() {
    try {
      if (SG.Events && SG.Events.on && !Fx._attached) {
        Fx._attached = true;
        SG.Events.on('command', onCommandEvt);
        SG.Events.on('month.phase', onPhase);
      }
    } catch (e) { warnOnce(e); }
  }
  attach();
  // 音乐的预热（§8.1）：开局之后在空闲时把常用的 6 段 A 段采样先渲染好
  let warmed = false;
  function prewarm() {
    if (warmed || !hasDoc) return;
    const MS = SG.MusicStings, Mu = SG.Music;
    if (!G() || !MS || !Mu || !Mu.prepare || !(SG.Sfx && SG.Sfx.musicOn)) { setTimeout(prewarm, 5000); return; }
    warmed = true;
    const fam = familyOfPlayer();
    const ids = ['develop.land', 'develop.industry', 'develop.town', 'train', 'recruit', 'search'];
    let i = 0;
    const next = () => { if (i >= ids.length) return; const k = MS.key(ids[i++], 'normal', fam); try { const pr = Mu.prepare(k); if (pr && pr.then) pr.then(() => setTimeout(next, 200)); else setTimeout(next, 200); } catch (e) { /* 忽略 */ } };
    (W.requestIdleCallback || (f => setTimeout(f, 300)))(next);
  }
  if (hasDoc) setTimeout(prewarm, 4000);
  // 音效的 PCM 第一次用时才合成（fx-great 等要 5–15 ms）：载入后在空闲时以 0 音量各放一次，演出时不再卡一帧
  const WARM_SFX = ['fx-tick', 'fx-land', 'fx-good', 'fx-great', 'fx-seal', 'fx-miss', 'fx-wind', 'fx-build'];
  function warmSfx() {
    const ric = W.requestIdleCallback ? (f => W.requestIdleCallback(f, { timeout: 3000 })) : (f => setTimeout(f, 200));
    let i = 0;
    const next = () => { if (i >= WARM_SFX.length) return; try { if (SG.Sfx && SG.Sfx.play) SG.Sfx.play(WARM_SFX[i], 0); } catch (e) { /* 无音频 */ } i++; ric(next); };
    ric(next);
  }
  if (hasDoc) setTimeout(warmSfx, 1500);

  // 设置画面的「内政演出」行写的是同一个键：读档后同步
  if (hasDoc) W.addEventListener('storage', e => { if (e.key === CFG.storeKey) loadSettings(); });
  Fx.harvestTier = harvestTier;
  Fx.fillStages = fillStages;
  Fx.shownStages = shownStages;
  Fx.currentStages = currentStages;
  Fx.Timeline = Timeline;
  SG.DomesticFx = Fx;
})();
