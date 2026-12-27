'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 启动与主循环（第三版改名，DESIGN-V3 §7）
   ← Core/Game.cs：创建世界、标题画面（地图缓慢环绕）、操作说明、选择君主、战略循环
   SG.Game.boot() 由 index.html 调用。?seed=N 可复现随机数（截图 / 测试用）。
   第二版 §4G：
     新的征程 → 选择剧本（「董卓专横 · 中原」经典 38 城 / 「天下大势 · 世界」）→ 开场白 → 选择君主。
       经典：单一列表（与旧版相同）；世界：先选地域（势力数与几位君主的头像），再选该地域的君主，
       悬停 / 选中时镜头飞往其都城，确认卡片显示势力介绍与「游戏取舍」。
     地图按剧本分片构建（map.buildAsync），载入画面（#loading）显示进度；镜头范围按剧本（useMap）。
     Game.buildMap(region, title) → Promise    Game.ensureMap(scenarioId) → Promise
     Game.lastBuildMs                          最近一次地图构建耗时（毫秒）
   第三版：
     Game.TITLE = '三国志-霸王的世界'；标题画面「三国志」「霸王的世界」两行排版（css .sg-title-*）。
     战斗动画默认开启：启动时一次性清除旧存的攻击画面设定（localStorage 'sanguozhi2_clash'，见 migrateV3），
       标记键 'sanguozhi2_v3_clash_reset'；之后玩家在战场上改的设定照常保存。
     头像预生成尺寸按 SG.UI.faceSizes()（列表行 / 城池面板、对话说话人）。
   ========================================================================== */
(function () {
  const SG = window.SG;

  const TITLE = '三国志-霸王的世界';
  const HelpText = '【操作】拖动平移地图，滚轮或双指缩放，点击城池查看情报。\n【令牌】每月可下达的指令数量取决于所领城池数。灰色指令点按可查看原因。\n【出征】选择相邻的敌城与至多五名武将；可亲自指挥战斗或委任电脑。\n【移动 / 输送】调动武将、调拨金粮：经由己方城池相连的城都可前往，不必相邻（列表注明经过几城），每次 1 枚令牌。己方两城相连即可使用。\n【战斗】点选部队移动，相邻时可攻击、施展策略或单挑。击败敌军主将或攻入本城即可获胜，三十日内未能攻下则撤退。\n【单挑】J 轻击（连按三段）· K 重击（按住蓄力，满蓄破防）· L 格挡 · U 格开（来招前一瞬轻按，成功后反击 ×1.5 不可挡；冷却 2.5 秒，按空露出破绽）· I 绝技（怒气满）。\n【成长】武将参战获得经验、升级；武力越高可学越多、越强的必杀，智力越高可学越多、越强的计策。升级后从 3 个候选中选择，也可在城池面板点选武将「习得新招」。';

  // 触屏版：单挑一节改说右下角的按钮（键盘键位对手机无用；正文也短一些，横屏手机一屏放得下）
  const HelpDuelTouch = '【单挑】右下按钮：轻击（连按三段）· 重击（按住蓄力，满蓄破防）· 格挡 · 格开（来招前一瞬轻点，成功后反击 ×1.5 不可挡；冷却 2.5 秒，点空露出破绽）· 绝技（怒气满）。';
  // 即时战斗（js/battle-rt.js）：出征、战斗、成长三节
  const HelpRT = {
    出征: '选择相邻的敌城与至多二十名武将；可亲自指挥战斗或委任电脑。',
    战斗: '即时战斗：左键点选或拖框选择部队，右键移动与攻击，G 集合。武将自行施展三项技能，绝技由你按 R 发动，可多人齐发。攻城须破门入城、夺下太守府；守城撑过时限即胜。',
    成长: '武将参战获得经验，战后升级，至多二十级。每名武将有四项技能，每项五阶；每升一级得一点，由你决定练哪一项。',
  };
  function helpText() {
    let t = SG.isTouch ? HelpText.replace(/【单挑】[^\n]*/, HelpDuelTouch) : HelpText;
    if (SG.BattleRT && SG.BattleRT.on) for (const k in HelpRT) t = t.replace(new RegExp('【' + k + '】[^\\n]*'), '【' + k + '】' + HelpRT[k]);
    if (SG.Growth && SG.Growth.on && SG.Growth.on()) t = t.replace(/【令牌】[^\n]*/, '【人手】每位武将每月办一件事；给他官职，他就每月自己办。灰色指令点按可查看原因。').replace('，每次 1 枚令牌', '');
    return t;
  }
  function UI() { return SG.UI; }
  // 剧本（SG.Scenarios 的键）
  const SCENARIOS = [
    { id: 'classic', name: '三国风云 · 中原', desc: '从诸侯讨董到三国末年，五个时期任选，逐鹿中原。' },
    { id: 'world', name: '天下大势 · 世界', desc: '东起倭国、西至罗马：欧亚大陆各国群雄并起，先选地域再选君主。' },
  ];
  function scenarioName(id) { const p = SG.Periods && SG.Periods.of(id), s = SCENARIOS.find(x => x.id === id); return p ? p.name : s ? s.name : id; }
  // 网址 ?period=190|200|208|221|257（或 c200 …）→ 中国剧本的那个时期；没有或不认得时 null
  function urlPeriod() { try { const p = SG.Periods && SG.Periods.of(new URLSearchParams(location.search).get('period')); return p ? p.scenario : null; } catch (e) { return null; } }
  // 标题画面的画：旌旗与披风（两小块裁出来的画）按竖条错位摆动；指针的远近错位
  function titleArt(root) {
    const fr = root.querySelector('.sg-ta-fr'), W = 1536, H = 1024;
    const bits = [{ src: 'art/title-flag.webp', x: 746, y: 34, w: 416, h: 232, amp: 15, k: 0.021, sp: 2.6, pw: 1.25 }, { src: 'art/title-cloak.webp', x: 704, y: 349, w: 234, h: 333, amp: 9, k: 0.02, sp: 1.9, pw: 1.7 },
      { src: 'art/title-cloak.webp', x: 816, y: 683, w: 130, h: 120, sy: 336, rows: true, amp: 9, k: 0.026, sp: 1.6, pw: 1.5 }];   // 马尾：按横行摆，越往下摆得越开（画在披风那张图的下面）
    for (const b of bits) {
      b.cv = document.createElement('canvas'); b.cv.width = b.w; b.cv.height = b.h + 32;
      b.cv.style.cssText = 'left:' + (b.x / W * 100) + '%;top:' + ((b.y - 16) / H * 100) + '%;width:' + (b.w / W * 100) + '%;height:' + ((b.h + 32) / H * 100) + '%';
      fr.appendChild(b.cv); b.g = b.cv.getContext('2d');
      b.im = new Image(); b.im.onload = () => { b.ok = true; draw(b, 0); }; b.im.src = b.src;
    }
    function draw(b, t) {
      const g = b.g, st = 3; g.clearRect(0, 0, b.w, b.h + 32);
      if (b.rows) { for (let y = 0; y < b.h; y += st) { const p = y * b.k - t * b.sp; g.drawImage(b.im, 0, b.sy + y, b.w, st, (Math.sin(p) * 0.7 + Math.sin(p * 1.7 + 0.8) * 0.3 - 0.25) * b.amp * Math.pow(y / b.h, b.pw), 16 + y, b.w, st); } return; }
      for (let x = 0; x < b.w; x += st) {
        const d = (b.w - x) / b.w, a = b.amp * Math.pow(d, b.pw), p = (b.w - x) * b.k - t * b.sp;
        g.drawImage(b.im, x, 0, st, b.h, x, 16 + (Math.sin(p) * 0.7 + Math.sin(p * 1.9 + 1.3) * 0.3) * a, st, b.h);
      }
    }
    const still = () => !!(SG.UISettings && SG.UISettings.reducedMotion && SG.UISettings.reducedMotion()) || matchMedia('(prefers-reduced-motion: reduce)').matches;
    let on = true, px = 0, py = 0, tx = 0, ty = 0, last = 0;
    const move = e => { tx = e.clientX / innerWidth * 2 - 1; ty = e.clientY / innerHeight * 2 - 1; };
    addEventListener('pointermove', move, { passive: true });
    const tick = ts => {
      if (!on) return;
      requestAnimationFrame(tick);
      if (ts - last < 30 || root.offsetParent === null || still()) return;
      last = ts;
      px += (tx - px) * 0.06; py += (ty - py) * 0.06;
      root.style.setProperty('--px', px.toFixed(4)); root.style.setProperty('--py', py.toFixed(4));
      for (const b of bits) if (b.ok) draw(b, ts / 1000);
    };
    requestAnimationFrame(tick);
    return () => { on = false; removeEventListener('pointermove', move); };
  }
  // 难度：电脑各家的章法相同（不作弊），只调它们对玩家的手松手紧与扩张的快慢（StrategyAI：graceMonths、rest、sprawl、用计）
  const DIFFS = [
    { id: 'easy', name: '从容', sub: '开局两年无人来犯', desc: '诸侯扩张较慢，不对你用离间、拉拢之计，没有十足把握不来攻城；来攻一次之后半年内各家都不再犯。只有一座城时保护再延长一年。适合初次上手。' },
    { id: 'normal', name: '寻常', sub: '开局一年无人来犯', desc: '诸侯各按性格用兵：会集结、合围、结盟、纳贡，也会离间拉拢你麾下忠诚不高的武将。这一年里邻国照样壮大——趁早征兵、结盟、扩张。只有一座城时保护再延长一年。' },
    { id: 'hard', name: '争霸', sub: '开局三个月后即可能被攻', desc: '诸侯连战不休、扩张不设限，更敢于攻打你的城池，几家可以轮番来攻。只有一座城时保护延长半年。' },
  ];
  function scenarioOf(id) { return SG.Scenarios && SG.Scenarios[id] ? SG.Scenarios[id] : SG.ScenarioData; }
  // 载入画面：index.html 的 #loading；淡出移除后再次需要时按同样结构重建
  function loadingOverlay(title) {
    let el = document.getElementById('loading');
    if (el && el.classList.contains('sg-done')) { el.removeAttribute('id'); el = null; }
    if (!el) {
      el = document.createElement('div');
      el.id = 'loading';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      el.innerHTML = '<div class="sg-loading-seal" data-no-i18n>霸</div><div class="sg-loading-title"></div>' +
        '<div class="sg-loading-text"></div><div class="sg-loading-bar"><i></i></div>';
      el.style.opacity = '0';
      document.body.appendChild(el);
      void el.offsetWidth;
      el.style.opacity = '1';
    }
    const t = el.querySelector('.sg-loading-title');
    if (t && title) {
      // 游戏名分两段排版（「三国志」小字 +「霸王的世界」），与 index.html 的载入画面一致
      const m = /^(三国志)-(.+)$/.exec(title);
      if (m) { t.innerHTML = `<span class="sg-lt-pre">${m[1]}</span><span class="sg-lt-dash">-</span>${SG.esc(m[2])}`; t.setAttribute('aria-label', title); }
      else { t.textContent = title; t.removeAttribute('aria-label'); }
    }
    return el;
  }
  // 进度：阶段名 + 百分比；进度条改为确定进度
  function setLoading(el, frac, label) {
    if (!el) return;
    const pct = Math.round(Math.max(0, Math.min(1, frac || 0)) * 100);
    const t = el.querySelector('.sg-loading-text');
    if (t) t.textContent = (label ? label + '…… ' : '正在绘制山河…… ') + pct + '%';
    const bar = el.querySelector('.sg-loading-bar');
    if (bar) {
      bar.classList.add('is-det');
      const i = bar.querySelector('i');
      if (i) i.style.width = pct + '%';
    }
  }
  // 空闲时分片预生成全部在世武将的头像（城池面板 40px、对话 96 参考像素）
  function preloadPortraits() {
    try { if (SG.Portrait && SG.G) SG.Portrait.preloadState(SG.G, SG.UI.faceSizes ? SG.UI.faceSizes() : [40, Math.round(96 * SG.UI.scale())]); } catch (e) { console.warn(e); }
  }
  // 第三版：战斗动画（攻击画面）默认开启。旧版本存下的「关」作废一次——清除 clash.js 的设定键，
  // 并把已按旧设定初始化的 SG.Clash 改回默认（「快」仍是开启动画，予以保留）。只执行一次（标记键）。
  const CLASH_KEY = 'sanguozhi2_clash', V3_MARK = 'sanguozhi2_v3_clash_reset';
  function migrateV3() {
    let ls = null;
    try { ls = window.localStorage; } catch (e) { ls = null; }
    if (!ls) return;
    try {
      if (ls.getItem(V3_MARK)) return;
      const old = ls.getItem(CLASH_KEY);
      if (old !== 'fast') {
        ls.removeItem(CLASH_KEY);
        if (SG.Clash) { SG.Clash.enabled = true; SG.Clash.speed = 1; }
      }
      ls.setItem(V3_MARK, '1');
    } catch (e) { /* 无存储：沿用默认 */ }
  }
  function music(kind) { try { if (SG.Sfx) SG.Sfx.music(kind); } catch (e) { /* 无音频 */ } }
  function h(tag, cls, html, parent) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    if (parent) parent.appendChild(e);
    return e;
  }
  function layer(name) {
    const ui = SG.UI;
    if (ui) {
      if (typeof ui.layer === 'function') { try { const l = ui.layer(name); if (l) return l; } catch (e) { /* 继续 */ } }
      if (ui.layers && ui.layers[name]) return ui.layers[name];
      if (ui[name] && ui[name].nodeType === 1) return ui[name];
    }
    const root = document.getElementById('ui') || document.body;
    return root.querySelector('[data-layer="' + name + '"], .sg-layer-' + name + ', #sg-' + name + ', .sg-' + name) || root;
  }

  // ------------------------------------------------------------ 页面行为 --
  // iOS：阻止页面滚动 / 缩放手势（可滚动的列表除外）
  function scrollableAncestor(el) {
    for (let e = el; e && e !== document.body && e.nodeType === 1; e = e.parentElement) {
      const tag = e.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return e;   // 滑块等需要原生拖动
      const cs = getComputedStyle(e);
      const oy = cs.overflowY, ox = cs.overflowX;
      if ((oy === 'auto' || oy === 'scroll') && e.scrollHeight > e.clientHeight + 1) return e;
      if ((ox === 'auto' || ox === 'scroll') && e.scrollWidth > e.clientWidth + 1) return e;
      if (cs.touchAction && cs.touchAction.indexOf('pan') >= 0) return e;
    }
    return null;
  }
  function installGestureGuards(canvas) {
    const opts = { passive: false };
    if (canvas) {
      canvas.addEventListener('touchmove', e => e.preventDefault(), opts);
      canvas.addEventListener('touchstart', e => { if (e.touches && e.touches.length > 1) e.preventDefault(); }, opts);
    }
    document.addEventListener('touchmove', e => {
      if (e.touches && e.touches.length > 1) { e.preventDefault(); return; }
      if (!scrollableAncestor(e.target)) e.preventDefault();
    }, opts);
    for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, e => e.preventDefault(), opts);
    document.addEventListener('dblclick', e => e.preventDefault(), opts);
    // 画布只用 pointer 事件：始于画布的触摸一律取消 touchend，
    // 不再生成兼容的 mouse / click 事件。否则点城池后弹出的面板会在手指下
    // 收到同一次点击（幽灵点击），也顺带阻止 iOS 旧版的双击缩放。
    if (canvas) canvas.addEventListener('touchend', e => { if (e.cancelable) e.preventDefault(); }, opts);
  }
  // 矮屏（手机横屏）：html.sg-short（UI-V4 §15.1；CSS 主要用媒体查询，JS 用这个类判断）
  // 第五版：可见区域被裁小时（见 installViewportFit）按可见高度判断
  let fitH = 0;
  let shortFn = null;
  function installShortClass() {
    try {
      const mq = matchMedia('(max-height: 559px)');
      shortFn = () => document.documentElement.classList.toggle('sg-short', mq.matches || (fitH > 0 && fitH < 560));
      shortFn();
      if (mq.addEventListener) mq.addEventListener('change', shortFn); else if (mq.addListener) mq.addListener(shortFn);
      document.documentElement.classList.toggle('sg-touch', !!SG.isTouch);
    } catch (e) { /* 忽略 */ }
  }
  // 第五版：界面收进真正看得见的那块矩形。
  // 页面被捏合放大（visualViewport.scale > 1），或嵌在比可见范围大的框里只露出一部分（父页面把 iframe 裁掉了右边、下边）时，
  // 布局视口比看得见的大，贴右、贴底的城池面板与指令栏就被切掉。做法：把裁掉的四边加进安全区变量（--sg-crop-*，
  // style.css 里 --sg-sat/sar/sab/sal 已经含它），界面层、提示与模态窗随之收进可见区；地图画布与世界标签不动（与镜头对齐）。
  // 可见区由 visualViewport（缩放）与 IntersectionObserver（被父页面裁掉的部分；跨源 iframe 也给得出）求交得出。
  // 另外：发布时外壳换掉了 index.html 的 viewport 设置，这里补回（禁止缩放、刘海屏铺满）。
  function installViewportFit() {
    const de = document.documentElement;
    try {
      let m = document.querySelector('meta[name="viewport"]');
      if (!m) { m = document.createElement('meta'); m.setAttribute('name', 'viewport'); (document.head || de).appendChild(m); }
      const want = 'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover, user-scalable=no';
      if (m.getAttribute('content') !== want) m.setAttribute('content', want);
    } catch (e) { /* 忽略 */ }
    let ioRect = null, io = null, probe = null, applied = '', timer = 0;
    const apply = () => {
      timer = 0;
      const W = innerWidth, H = innerHeight;
      if (!(W > 0 && H > 0)) return;
      let x = 0, y = 0, w = W, h = H;
      const vv = window.visualViewport;
      if (vv && vv.scale > 1.01 && vv.width > 0 && vv.height > 0) { x = vv.offsetLeft; y = vv.offsetTop; w = vv.width; h = vv.height; }
      if (ioRect && ioRect.width > 0 && ioRect.height > 0) {
        const l = Math.max(x, ioRect.left), t = Math.max(y, ioRect.top), r = Math.min(x + w, ioRect.right), b = Math.min(y + h, ioRect.bottom);
        if (r - l >= 320 && b - t >= 240) { x = l; y = t; w = r - l; h = b - t; }
      }
      const crop = [Math.max(0, y), Math.max(0, W - x - w), Math.max(0, H - y - h), Math.max(0, x)].map(v => Math.round(v));
      const fit = crop.some(v => v > 6);
      const key = fit ? crop.join(',') : '';
      if (key === applied) return;
      applied = key;
      de.classList.toggle('sg-fit', fit);
      const names = ['--sg-crop-t', '--sg-crop-r', '--sg-crop-b', '--sg-crop-l'];
      names.forEach((n, i) => { if (fit) de.style.setProperty(n, crop[i] + 'px'); else de.style.removeProperty(n); });
      if (fit) { de.style.setProperty('--sg-fit-w', Math.round(w) + 'px'); de.style.setProperty('--sg-fit-h', Math.round(h) + 'px'); }
      else { de.style.removeProperty('--sg-fit-w'); de.style.removeProperty('--sg-fit-h'); }
      fitH = fit ? h : 0;
      if (shortFn) shortFn();
      SG.viewFit = fit ? { x, y, w, h } : null;
      try { window.dispatchEvent(new Event('resize')); } catch (e) { /* 忽略 */ }
    };
    const later = () => { if (!timer) timer = setTimeout(apply, 120); };
    try {
      const vv = window.visualViewport;
      if (vv) { vv.addEventListener('resize', later); vv.addEventListener('scroll', later); }
    } catch (e) { /* 忽略 */ }
    try {
      if (window.IntersectionObserver && window.top !== window) {   // 只有嵌在别的页面里才可能被裁
        const s = document.createElement('div');
        s.setAttribute('aria-hidden', 'true');
        s.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;opacity:0;z-index:-1';
        document.body.appendChild(s);
        const th = []; for (let i = 0; i <= 50; i++) th.push(i / 50);
        probe = s;
        io = new IntersectionObserver(es => {
          const e = es[es.length - 1];
          ioRect = e && e.isIntersecting && e.intersectionRatio < 0.995 ? e.intersectionRect : null;   // 全看得见就不裁
          later();
        }, { threshold: th });
        io.observe(s);
      }
    } catch (e) { /* 忽略 */ }
    // 窗口一变，先前量到的可见范围就作废：比例没变时观察者不会再报，要重新量一次
    let vw = innerWidth, vh = innerHeight;
    addEventListener('resize', () => {
      if (innerWidth !== vw || innerHeight !== vh) { vw = innerWidth; vh = innerHeight; ioRect = null; if (io) { io.unobserve(probe); io.observe(probe); } }
      if (!timer) timer = setTimeout(apply, 160);
    });
    apply();
  }
  // 镜头设置（UI-V4 §7 第 28–33 行）施加到这一台 CameraRig 上：camera.js 不改，只在实例上包一层
  //（缩放速度 → 滚轮与双指的倍率；平移速度 / 拖动反转 → _pan；镜头飞行 平滑 · 快速 · 直接切换 → flyTo / focusWorld；
  //  屏幕边缘平移 → Game.frame 里 edgePan(dt)）。读设置时缓存，改了经 SG.Settings.on 更新。
  const CAM = { zoom: 1, pan: 1, invert: false, edge: false, fly: 'smooth' };
  function readCam() {
    const U = SG.UISettings;
    if (!U) return;
    CAM.zoom = Math.max(0.5, Math.min(2, (+U.get('cam.zoomSpeed') || 100) / 100));
    CAM.pan = Math.max(0.5, Math.min(2, (+U.get('cam.panSpeed') || 100) / 100));
    CAM.invert = !!U.get('cam.invert');
    CAM.edge = !!U.get('cam.edgePan') && !SG.isTouch;
    CAM.fly = U.get('cam.fly') || 'smooth';
  }
  function installCamSettings(rig) {
    if (!rig || rig._sgCam) return;
    rig._sgCam = true;
    readCam();
    try { if (SG.Settings && SG.Settings.on) for (const id of ['cam.zoomSpeed', 'cam.panSpeed', 'cam.invert', 'cam.edgePan', 'cam.fly']) SG.Settings.on(id, readCam); } catch (e) { /* 忽略 */ }
    const wheel = rig._wheel, move = rig._move, pan = rig._pan, fly = rig.flyTo, focus = rig.focusWorld;
    // 缩放速度：一次滚轮 / 一段双指的距离倍率按 CAM.zoom 次方放大或减小
    const zoomed = (fn, self, args) => { const d0 = self.desiredDistance; const r = fn.apply(self, args); if (CAM.zoom !== 1 && d0 > 0 && self.desiredDistance !== d0) self.desiredDistance = d0 * Math.pow(self.desiredDistance / d0, CAM.zoom); return r; };
    rig._wheel = function (e) { return zoomed(wheel, this, [e]); };
    rig._move = function (e) { return this._pointers && this._pointers.size >= 2 ? zoomed(move, this, [e]) : move.call(this, e); };
    rig._pan = function (dx, dz) { const k = CAM.pan * (CAM.invert ? -1 : 1); return pan.call(this, dx * k, dz * k); };
    rig.flyTo = function (x, y, dist, opts) {
      if (CAM.fly === 'cut') { this._endFly(); this.focusMap(x, y, dist, true); return Promise.resolve(); }
      const p = fly.call(this, x, y, dist, opts);
      if (CAM.fly === 'fast' && this._fly && !(opts && opts.duration > 0)) this._fly.dur *= 0.5;
      return p;
    };
    rig.focusWorld = function (p, dist, instant) { return focus.call(this, p, dist, instant || CAM.fly === 'cut'); };
    // 屏幕边缘平移（桌面，鼠标贴近边缘 12 px；窗口打开时不动）
    let mx = -1, my = -1;
    window.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { mx = e.clientX; my = e.clientY; } }, { passive: true });
    document.addEventListener('pointerleave', () => { mx = my = -1; });
    window.addEventListener('blur', () => { mx = my = -1; });
    rig.edgePan = function (dt) {
      if (!CAM.edge || !this.inputEnabled || mx < 0 || this._pressing || (SG.UI && SG.UI.anyModal && SG.UI.anyModal())) return;
      const W = innerWidth, H = innerHeight, m = 12;
      const h = mx <= m ? -1 : mx >= W - 1 - m ? 1 : 0, v = my <= m ? 1 : my >= H - 1 - m ? -1 : 0;
      if (!h && !v) return;
      this._endFly();
      const y = this.yaw * Math.PI / 180, s = dt * this.distance * 0.9 * CAM.pan;
      const ux = h * Math.cos(y) + v * Math.sin(y), uz = -h * Math.sin(y) + v * Math.cos(y);
      this.desired.x += ux * s; this.desired.z -= uz * s;
    };
  }
  // 帧率上限（第 13 行）每帧都要读：缓存，改了再更新（设置的 get 每次都读 localStorage）
  let fpsCap = 60;
  function readFps() { try { fpsCap = SG.UISettings && SG.UISettings.get('ui.fps') === '30' ? 30 : 60; } catch (e) { fpsCap = 60; } }

  // 后台静音（设置第 10 行）：audio.js 在页面隐藏时挂起音频；设为「关」时在它之后再恢复（继续在后台播放）
  function installBackgroundAudio() {
    document.addEventListener('visibilitychange', () => {
      try {
        if (!document.hidden || !SG.Sfx || !SG.Sfx.unlocked || !SG.UISettings || SG.UISettings.get('ui.muteHidden') !== false) return;
        const bus = SG.Sfx.voiceBus ? SG.Sfx.voiceBus() : null;
        if (bus && bus.ctx && bus.ctx.state === 'suspended') bus.ctx.resume().catch(() => {});
      } catch (e) { /* 无音频 */ }
    });
  }

  // 首次用户手势：解锁音频
  function installAudioUnlock() {
    const evs = ['pointerdown', 'pointerup', 'touchend', 'mousedown', 'click', 'keydown'];
    const finals = { pointerup: 1, touchend: 1, click: 1, keydown: 1 };
    const fn = e => {
      try { if (SG.Sfx && SG.Sfx.unlock) SG.Sfx.unlock(); } catch (err) { /* 忽略 */ }
      if (finals[e.type]) for (const ev of evs) window.removeEventListener(ev, fn, true);
    };
    for (const ev of evs) window.addEventListener(ev, fn, true);
  }

  // ---------------------------------------------------------------- Game --
  const Game = {
    rig: null,
    map: null,
    battleView: null,
    strategy: null,
    HelpText,
    SCENARIOS,
    TITLE,
    lastBuildMs: 0,
    _last: 0,
    _running: false,
    _errors: 0,

    async boot() {
      if (this._booted) return;
      this._booted = true;
      const loading = document.getElementById('loading');
      try {
        const q = new URLSearchParams(location.search);
        if (q.has('seed')) {
          const n = parseInt(q.get('seed'), 10);
          if (!isNaN(n)) SG.Random.seed(n);
        }
        // 测试钩子（tests/ui-layout.html）：?insets=47 模拟左右安全区（px）；?start=liubei 跳过标题直接开局（经典剧本）
        if (q.has('insets')) {
          const px = Math.max(0, Math.min(80, parseInt(q.get('insets'), 10) || 0)) + 'px';
          document.documentElement.style.setProperty('--sg-sal', px);
          document.documentElement.style.setProperty('--sg-sar', px);
        }
        migrateV3();
        try { document.title = TITLE; } catch (e) { /* 忽略 */ }
        const app = document.getElementById('app') || document.body;
        SG.Gfx.init(app);
        try { SG.Sfx.init(); } catch (e) { console.warn(e); }
        SG.UI.init();
        // 第四版界面：程序化材质（空闲分片）、设置（登记拥有者的行并施加一遍）、矮屏标记（UI-V4 §15.1）
        try { if (SG.UIArt) SG.UIArt.init(); } catch (e) { console.warn(e); }
        try { if (SG.UISettings) { SG.UISettings.bridge(); SG.UISettings.applyAll(); } } catch (e) { console.warn(e); }
        installShortClass();
        installViewportFit();
        installGestureGuards(SG.Gfx.renderer.domElement);
        installAudioUnlock();
        installBackgroundAudio();

        // CameraRig.Create + Focus(60, 0, 50), 95, instant
        this.rig = new SG.CameraRig(SG.Gfx.camera, SG.Gfx.renderer.domElement);
        installCamSettings(this.rig);
        this.rig.focusMap(90, 80, 95, true);

        // 先用一份临时的经典剧本生成地图，作为标题背景
        if (SG.Scenarios && SG.Scenarios.classic) SG.ScenarioData = SG.Scenarios.classic;
        SG.G = SG.GameState.newGame('liubei');
        this.map = new SG.MapView();
        // 让载入画面先绘制出来；地图上的匾额是画布贴图，等本地字体载入后再画（最多等 2.5 秒）
        await SG.frame(); await SG.frame();
        if (SG.Fonts) await SG.Fonts.ready(2500);
        const t0 = performance.now();
        await this.map.buildAsync(SG.G, { region: 'china', onProgress: (p, label) => setLoading(loading, p, label) });
        this.lastBuildMs = performance.now() - t0;
        this.rig.useMap(this.map);
        this.strategy = new SG.StrategyScreen();
        this.startLoop();
        await SG.frame();
        this._hideLoading(loading);
      } catch (e) {
        console.error(e);
        if (loading) {
          loading.classList.add('sg-error');
          const msg = loading.querySelector('.sg-loading-text') || loading;
          msg.textContent = '无法启动：' + (e && e.message ? e.message : e);
        }
        return;
      }
      await this.titleFlow();
    },

    _hideLoading(el) {
      if (!el) return;
      el.classList.add('sg-done');
      el.style.opacity = '0';
      el.style.pointerEvents = 'none';
      setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 700);
    },

    // 按 SG.G 重建地图（region 'china' | 'world'），载入画面显示进度；完成后镜头范围随地图
    async buildMap(region, title) {
      const el = loadingOverlay(title || TITLE);
      setLoading(el, 0, '准备');
      this.map.select(-1);
      try {
        await SG.frame(); await SG.frame();
        const t0 = performance.now();
        await this.map.buildAsync(SG.G, { region, onProgress: (p, label) => setLoading(el, p, label) });
        this.lastBuildMs = performance.now() - t0;
        this.rig.useMap(this.map);
      } finally {
        await SG.frame();
        this._hideLoading(el);
      }
    },
    // 地图与剧本一致（经典 → 中国地图；世界 → 欧亚大陆），不一致时重建
    async ensureMap(sid) {
      const want = sid === 'world' ? 'world' : 'china';
      if (this.map.root && this.map.region === want) { this.rig.useMap(this.map); return; }
      await this.buildMap(want, sid === 'world' ? '天下大势' : TITLE);
    },

    // ------------------------------------------------------------ 渲染循环 --
    startLoop() {
      if (this._running) return;
      this._running = true;
      this._last = performance.now();
      readFps();
      try { if (SG.Settings && SG.Settings.on) SG.Settings.on('ui.fps', readFps); } catch (e) { /* 忽略 */ }
      const loop = now => {
        requestAnimationFrame(loop);
        // 帧率上限 30（设置第 13 行）：隔帧渲染
        if (fpsCap === 30 && now - this._last < 1000 / 31) return;
        const dt = Math.min(0.1, Math.max(0, (now - this._last) / 1000));
        this._last = now;
        this.frame(dt);
      };
      requestAnimationFrame(loop);
    },

    frame(dt) {
      try {
        if (this.hold) return;               // 即时会战在自己的页面里打（js/battle-rt.js）：地图停笔，显卡让给战场
        const rig = this.rig;
        // 标题的画盖住整个画面时，后面的三维地图不必画（省电、不抢按钮的反应）
        if (this._title && this._title.isConnected && this._title.offsetParent !== null && !(SG.Gfx.topScreen && SG.Gfx.topScreen()) && this._titleN++ > 20) return;
        if (rig.edgePan) rig.edgePan(dt);
        if (SG.PaintMap) SG.PaintMap.update(dt, this);
        rig.update(dt);
        if (this.map) this.map.update(dt);
        if (this.battleView) this.battleView.update(dt);
        if (SG.SeasonFx) SG.SeasonFx.tick(dt, this);
        const top = SG.Gfx.topScreen && SG.Gfx.topScreen();
        if (top && typeof top.update === 'function') top.update(dt);
        SG.Gfx.setShadowFocus(rig.target, rig.distance * 0.85 + 8);
        SG.UI.updateFollowers(SG.Gfx.camera);
        SG.Gfx.render();
      } catch (e) {
        // 每帧都会重复的错误只打印前几次
        if (this._errors++ < 5) console.error(e);
      }
    },

    // ------------------------------------------------------------ 标题 --
    async titleFlow() {
      const rig = this.rig;
      music('title');
      // 标题画面用地图自己的黄昏（不跟随一局里的时钟）：明确告诉地图（MapView.setMood('title')；离开标题时 setMood(null)，
      // 进入战略画面后由 StrategyScreen 按「昼夜光影」改为跟随时钟）
      try { if (this.map && this.map.setMood) this.map.setMood('title'); } catch (e) { /* 地图无氛围 */ }
      rig.inputEnabled = false;
      // ?start=<势力键>：直接开局（测试 / 版式检查用）；&scen=world 用世界剧本；&period=208 用中国剧本的那个时期（见 js/periods-data.js）
      let quick = null, quickScen = 'classic';
      try { const q = new URLSearchParams(location.search); quick = q.get('start'); if (q.get('scen') === 'world') quickScen = 'world'; else quickScen = urlPeriod() || 'classic'; } catch (e) { quick = null; }
      if (quick) {
        try {
          SG.ScenarioData = scenarioOf(quickScen);
          SG.G = SG.GameState.newGame(quick, quickScen);   // 先有这一局的城池，再建地图（否则世界地图上只有标题那一局的 38 城）
          await this.ensureMap(quickScen);
          { const d = new URLSearchParams(location.search).get('diff'); if (d === 'easy' || d === 'hard') SG.G.difficulty = d; }
          preloadPortraits();
          rig.desiredYaw = 0;
          rig.inputEnabled = true;
          this.map.refresh(SG.G);
          await this.strategy.run();
          return;
        } catch (e) { console.warn('start=' + quick + ' failed', e); }
      }
      // 第四版标题（UI-V4 §5.11）：左上墨书大字（「霸」放大为朱色）+ 朱印，右侧挂在横梁上的漆木牌；
      // 「继续征程」是一张纸卡（最近一份记录的君主立绘 + 剧本 · 势力 · 年月 · 城数）
      const title = h('div', 'sg-title v4', null, layer('screens'));
      this._title = title; this._titleN = 0;
      // 背景是一幅画：远处的山河宫阙、近处崖上立马的将军（art/title-*.webp）；旌旗与披风在小画布上一格一格随风摆动，
      // 云气横移，指针移动时远近两层错开一点（换成地图的 3D 场景由 hideArt 控制：选剧本、选君主时画收起、露出地图）
      const art = h('div', 'sg-ta', '<div class="sg-ta-bg"></div><i class="sg-ta-glow"></i><i class="sg-tfx-mist m1"></i><i class="sg-tfx-mist m2"></i><div class="sg-ta-fg"><div class="sg-ta-fr"><img alt="" src="art/title-fg.webp"></div></div><i class="sg-ta-shade"></i>', title);
      art.setAttribute('aria-hidden', 'true');
      const stopArt = titleArt(art);
      const hero = h('div', 'sg-title-hero', null, title);
      hero.setAttribute('role', 'heading');
      hero.setAttribute('aria-level', '1');
      hero.setAttribute('aria-label', TITLE);
      {
        const w = t => Array.from(t).map((c, i) => (c === ' ' ? '<b class="sp"> </b>' : '<b style="--i:' + i + '">' + c + '</b>')).join('');
        const part = (cls, a, b) => '<span class="sg-tl-' + cls + '"><span class="sg-tl-big">' + w(a) + '</span><span class="sg-tl-sub"><span>' + b + '</span><em>霸</em></span></span>';
        const logo = h('div', 'sg-title-logo', part('en', 'Three Kingdoms', 'World of the Overlord') + part('zh', '三国志', '霸王的世界'), hero);   // 中 / 英各一幅，按 html.sg-en 显示
        logo.setAttribute('aria-hidden', 'true'); logo.setAttribute('data-no-i18n', '');
      }
      // 第六版菜单（UI-V6）：标题下一列墨书；悬停 / 方向键选中时朱墨一笔扫过，下方一行说明这一项做什么；
      // ↑ ↓ 选择、Enter 确认、数字键直达（不可用的项照样可选中，只在确认时说明原因）
      title.classList.add('v6');
      const menu = h('div', 'sg-tm', null, title);
      menu.setAttribute('role', 'menu');
      let choice = -1;
      const GS = SG.GameState;
      const legacy = !!(GS.hasLegacySave && GS.hasLegacySave());
      // 最近的一份记录（自动 / 手动，按记录时间）
      let newest = null;
      try { for (const e of (GS.listSaves ? GS.listSaves() : [])) if (e && e.slot !== 'legacy' && !e.broken && (!newest || (e.savedAt || 0) > (newest.savedAt || 0))) newest = e; } catch (e) { newest = null; }
      const info = GS.saveInfo ? GS.saveInfo() : null;
      const hasAny = !!(newest || info || (GS.listSaves && GS.listSaves().length));
      const items = [];
      const desc = h('div', 'sg-tm-desc', '', null);
      const item = (label, pick, o) => {
        o = o || {};
        const b = SG.UI.button(menu, '', () => { choice = pick; b.classList.add('is-hit'); }, { kind: 'ghost', className: 'sg-tm-i' + (o.cls ? ' ' + o.cls : ''), why: o.why, sound: o.sound });
        b.setAttribute('role', 'menuitem');
        b.style.setProperty('--n', items.length);
        const ico = !o.lead && o.icon && SG.UIIcons ? '<span class="sg-tm-ic" aria-hidden="true">' + SG.UIIcons.svg(o.icon, 44) + '</span>' : '';
        b.innerHTML = (o.lead || '') + ico + '<span class="sg-tm-lb"><span class="sg-tm-t">' + label + '</span>' + (o.sub ? '<span class="sg-tm-sub">' + o.sub + '</span>' : '') + '</span>' +
          '';
        b._desc = o.desc || '';
        items.push(b);
        return b;
      };
      item('新的征程', 0, { desc: '选择剧本与君主，开始一局新的天下', cls: 'sg-tm-new', icon: 'attack' });
      {
        let sub = '', lead = '', why;
        if (newest || info) {
          const e = newest || { scenario: info.scenario, factionName: info.faction, year: info.year, month: info.month };
          lead = e.ruler ? (SG.UI.frame ? SG.UI.frame({ name: e.ruler }, { size: 40 }) : '') : '';
          sub = SG.esc(scenarioName(e.scenario).split(' · ')[0] + ' · ' + (e.factionName || '') + ' · ' + e.year + '年' + e.month + '月' + (e.cities ? ' · 城 ' + e.cities : ''));
        } else {
          sub = legacy ? '旧版存档（新版本无法读取）' : '尚无记录';
          why = legacy ? '旧版（第一版）存档无法读取。' : '还没有记录——先开始新的征程。';
        }
        item('继续征程', 1, { desc: '从最近的一份记录接着打下去', sub, lead, why, cls: 'sg-tm-cont', icon: 'play' });
      }
      item('读取记录', 3, { desc: '从自动记录与三份手动记录里挑一份读取', why: hasAny || legacy ? null : '还没有记录。', icon: 'load' });
      item('功业 · 图鉴', 4, { desc: '看看已达成的功业、见过的名将与宝物', cls: 'sg-tb-dossier', icon: 'dossier', why: SG.EngageScreen && SG.EngageScreen.hall ? undefined : '开局之后在「菜单 → 卷宗」查看功业与图鉴。' });
      item('单挑模式', 7, { desc: '四名武将，按格斗规则一对一：选将、看出招表、与电脑过招', icon: 'tourney', why: SG.FightMode ? undefined : '单挑模式未载入。' });
      item('设置', 5, { desc: '画面、声音、操作习惯与界面语言', icon: 'settings' });
      item('操作说明', 2, { desc: '镜头、指令、快捷键与一局的流程', icon: 'help' });
      menu.appendChild(desc);
      if (SG.I18n && SG.I18n.langSwitch) SG.I18n.langSwitch(title).classList.add('sg-title-lang');   // 第五版：界面语言
      let cur = -1;
      const setCur = (i, quiet) => {
        if (i === cur || !items[i]) return;
        if (cur >= 0 && items[cur]) items[cur].classList.remove('is-cur');
        cur = i;
        const b = items[i];
        b.classList.add('is-cur');
        const why = b.getAttribute('aria-disabled') === 'true' ? (b.dataset.why || b._why || '') : '';
        const html = SG.esc(b._desc || '') + (why ? '<span class="sg-tm-why">' + SG.esc(why) + '</span>' : '');
        desc.classList.add('is-swap');
        clearTimeout(desc._t);
        desc._t = setTimeout(() => { desc.innerHTML = html; desc.classList.remove('is-swap'); }, quiet ? 0 : 110);
        if (!quiet) { try { SG.Sfx && SG.Sfx.play && SG.Sfx.play('ui-hover'); } catch (e) { /* 忽略 */ } }
      };
      items.forEach((b, i) => {
        b.addEventListener('pointerenter', () => setCur(i));
        b.addEventListener('focus', () => setCur(i, true));
      });
      setCur(newest || info ? 1 : 0, true);
      const onKey = e => {
        if (!title.isConnected || title.style.display === 'none') return;
        if (document.querySelector('.sg-modal')) return;          // 设置 / 读取等窗口开着时不抢键
        const k = e.key;
        if (k === 'ArrowDown' || k === 'ArrowUp' || k === 's' || k === 'w') {
          e.preventDefault();
          const d = (k === 'ArrowDown' || k === 's') ? 1 : -1;
          const i = ((cur < 0 ? 0 : cur + d) + items.length) % items.length;
          setCur(i); items[i].focus({ preventScroll: true });
        } else if (k === 'Enter' || k === ' ') {
          if (document.activeElement && items.includes(document.activeElement)) return;   // 按钮自己处理
          if (cur >= 0) { e.preventDefault(); items[cur].click(); }
        } else if (/^[1-9]$/.test(k)) {
          const i = +k - 1;
          if (items[i]) { e.preventDefault(); setCur(i); items[i].click(); }
        }
      };
      window.addEventListener('keydown', onKey);
      const unhookKeys = () => { window.removeEventListener('keydown', onKey); stopArt(); };
      // 入场：印落下时响一声（浏览器未许可声音时静默）；入场动画放完后去掉 is-intro
      title.classList.add('is-intro');
      setTimeout(() => { try { SG.Sfx && SG.Sfx.play && SG.Sfx.play('fx-seal'); } catch (e) { /* 忽略 */ } }, 1750);
      setTimeout(() => title.classList.remove('is-intro'), 3200);
      // 第三十一版：入场动画放完、玩家看菜单的这几秒里，先把本剧本诸君主（与简介里提到的武将）的头像画好——存盘里有的直接取用——
      // 再把他们的语音包下载下来：进「选择君主」时头像立即可见，悬停试听不必等包
      setTimeout(() => {
        if (!title.isConnected || title.style.display === 'none' || !SG.G || !SG.G.factions) return;
        const g = SG.G, rulers = g.factions.filter(f => f.alive).map(f => g.ruler(f.id)).filter(Boolean);
        try {
          if (SG.Portrait && SG.UI.facePx && SG.UI.FACE_REM) {
            const F = SG.UI.FACE_REM, item = SG.UI.facePx(F.item), say = SG.UI.facePx(F.say), card = SG.UI.facePx(F.card);
            // 人在外层：同一人的几种尺寸连着画（三维胸像只渲染一次）
            for (const ru of rulers) {
              SG.Portrait.preload([ru], { size: item });
              SG.Portrait.preload([ru], { size: card, mood: 'win' });
              SG.Portrait.preload([ru], { size: 112 });
            }
            const intro = String((SG.ScenarioData && SG.ScenarioData.Intro) || '');
            const named = g.generals.filter(x => !x.dead && x.name && x.name.length > 1 && intro.includes(x.name)).slice(0, 10);
            for (const x of named) SG.Portrait.preload([x], { size: say });
          }
        } catch (e) { /* 只是预热 */ }
        try { if (SG.Voice && SG.Voice.warm) SG.Voice.warm(rulers); } catch (e) { /* 只是预热 */ }
      }, 3400);
      // 游戏中「读取」：菜单记下档位后重新载入页面，这里直接读入，跳过标题
      let bootSlot = null;
      try { bootSlot = sessionStorage.getItem('sanguozhi2_boot_load'); if (bootSlot) sessionStorage.removeItem('sanguozhi2_boot_load'); } catch (e) { bootSlot = null; }
      if (bootSlot) choice = 6;
      const loadInto = async (loaded) => {
        title.style.display = 'none';
        leaveTitle();
        SG.G = loaded;
        await this.ensureMap(loaded.scenario);
        preloadPortraits();
        unhookKeys(); title.remove();
        UI().toast('读取进度：' + SG.esc(scenarioName(loaded.scenario)) + '　' + loaded.year + '年' + loaded.month + '月', 2.4);
        if (loaded.migratedFrom === 2) UI().toast('存档已升级：众将从 1 级起步，征战可获经验、习得新招', 3.2);
      };
      // 标题的镜头：压低俯角，停在洛阳宫城前的田野上——宫阙在画面右侧，左侧的山坡给题字与菜单（离开标题时还原俯角）
      const pitch0 = rig.pitch;
      const view = (() => {
        const c = SG.G && SG.G.cities && SG.G.cities.find(x => x.key === 'luoyang'), m = this.map;
        const p = c ? SG.mapPos(c) : { x: 94, y: 98 }, x = p.x, y = p.y; void m;
        const wide = innerWidth / Math.max(1, innerHeight);
        return { x: x - (wide > 1.9 ? 4.6 : 3.7), y: y + 1.2, d: 17.5, yaw: -13, pitch: 34 };
      })();
      const lookTitle = instant => { rig.pitch = view.pitch; rig.desiredYaw = view.yaw; if (instant) rig.yaw = view.yaw; rig.focusMap(view.x, view.y, view.d, !!instant); };
      const leaveTitle = () => { rig.pitch = pitch0; rig.desiredYaw = 0; rig.yaw = 0; };
      let ang = 0, last = performance.now();
      if (!bootSlot) lookTitle(true);
      for (;;) {
        while (choice < 0) {
          const now = performance.now();
          const dt = Math.min(0.1, (now - last) / 1000);
          last = now;
          // 空闲环绕（设置第 33 行；减少动态时也停）
          const orbit = !(SG.UISettings && (SG.UISettings.get('cam.idleOrbit') === false || SG.UISettings.reducedMotion()));
          ang += dt * (orbit ? 2.5 : 0);
          rig.pitch = view.pitch;
          rig.desiredYaw = view.yaw + Math.sin(ang * 0.05) * 3.2;
          rig.focusMap(view.x + Math.sin(ang * 0.03) * 0.7, view.y + Math.cos(ang * 0.04) * 0.4, view.d + Math.sin(ang * 0.025) * 1.1);
          await SG.frame();
        }
        if (choice === 2) {
          choice = -1;
          if (SG.MenuScreen && SG.MenuScreen.help) await SG.MenuScreen.help();
          else await UI().say(helpText(), null, null, { className: 'sg-help' });   // 字略小：七节一屏放得下
          last = performance.now();
          continue;
        }
        if (choice === 7) {
          choice = -1;
          if (SG.FightMode) { try { await SG.FightMode.open({ fromTitle: true }); } catch (e) { console.error(e); } }
          last = performance.now();
          continue;
        }
        if (choice === 4 || choice === 5) {
          if (choice === 5 && SG.SettingsScreen) await SG.SettingsScreen.open();
          if (choice === 4 && SG.EngageScreen && SG.EngageScreen.hall) { try { await SG.EngageScreen.hall('feats', { fromTitle: true }); } catch (e) { console.error(e); } }   // 功业 · 图鉴（ENGAGEMENT §16.5）
          choice = -1;
          last = performance.now();
          continue;
        }
        if (choice === 3 || choice === 6) {
          let res = null;
          if (choice === 6) {
            let loaded = null;
            try { loaded = GS.loadSlot(/^\d$/.test(bootSlot) ? +bootSlot : bootSlot); } catch (e) { loaded = null; }
            if (loaded) res = { loaded };
            else { choice = -1; await UI().say(SG.esc(GS.loadError || '存档无法读取。')); last = performance.now(); continue; }
          } else if (SG.MenuScreen) res = await SG.MenuScreen.open('load', { fromTitle: true });
          if (!res || !res.loaded) { choice = -1; last = performance.now(); continue; }
          await loadInto(res.loaded);
          break;
        }
        if (choice === 1) {
          let loaded = null;
          try { loaded = newest && GS.loadSlot ? GS.loadSlot(newest.slot) : GS.load(); } catch (e) { console.warn(e); loaded = null; }
          if (!loaded) { try { loaded = GS.load(); } catch (e) { loaded = null; } }
          if (!loaded) {
            choice = -1;
            await UI().say(GS.loadError || '存档无法读取。');
            last = performance.now();
            continue;
          }
          await loadInto(loaded);
          break;
        }
        // 新的征程：选择剧本 → 选择君主；中途返回则回到标题
        const sid = await this.chooseScenario();
        if (sid) {
          title.style.display = 'none';
          leaveTitle();
          if (await this.selectRuler(sid)) { unhookKeys(); title.remove(); break; }
          title.style.display = '';
          lookTitle(true);
        }
        choice = -1;
        last = performance.now();
      }
      leaveTitle();
      rig.inputEnabled = true;
      try { if (this.map && this.map.setMood) this.map.setMood(null); } catch (e) { /* 地图无氛围 */ }
      this.map.refresh(SG.G);
      await this.strategy.run();
    },

    // ---------------------------------------------------------- 选择剧本 --
    // → 'classic' | 'world' | null（取消）
    async chooseScenario() {
      const list = SCENARIOS.filter(s => s.id === 'classic' || (SG.Scenarios && SG.Scenarios[s.id]));
      if (list.length === 1) return list[0].id;
      const r = await SG.StartScreen.scenario(list.map(s => {
        const d = scenarioOf(s.id), alive = new Set(d.Generals.map(l => l.split('|')[4]).filter(k => k !== '-'));
        const P = s.id === 'classic' && SG.Periods ? SG.Periods.list : null;
        return { name: s.name, desc: s.desc, art: 'art/scen-' + s.id + '.webp', year: P ? P[0].year + '–' + P[P.length - 1].year + '年' : d.StartYear + '年', cities: d.Cities.length, factions: P ? 0 : d.Factions.filter(l => alive.has(l.split('|')[0])).length };
      }));
      return r >= 0 ? list[r].id : null;
    },

    // ---------------------------------------------------------- 选择君主 --
    // 中国：先选时期（190 年即经典剧本）再选君主；世界：先选地域再选君主。→ true（已开局）/ false（返回标题）
    async selectRuler(sid) {
      SG.ScenarioData = scenarioOf(sid);
      // 临时局面：供地图与列表显示（经典剧本沿用标题背景的那一份，随机数序列与旧版相同）
      if (!SG.G || SG.G.scenario !== sid) SG.G = SG.GameState.newGame(SG.ScenarioData.Factions[0].split('|')[0], sid);
      await this.ensureMap(sid);
      const g = SG.G, bySize = (a, b) => (g.cityCount(b.id) - g.cityCount(a.id)) || (a.id - b.id);
      const groups = sid === 'world' && SG.ScenarioData.Regions
        ? SG.ScenarioData.Regions.map(r => ({ name: r.name, fs: r.factions.map(k => g.factionByKey(k)).filter(f => f && f.alive).sort(bySize) })).filter(o => o.fs.length)
        : SG.Periods ? SG.Periods.list.map(p => ({
          name: p.name, year: p.year, scene: p.scene, scenario: p.scenario,
          // 各时期的临时局面：点到那一签才生成
          open() { if (!this.g) this.g = p.scenario === sid ? g : SG.GameState.newGame(SG.Scenarios[p.scenario].Factions[0].split('|')[0], p.scenario); this.fs = this.g.factions.filter(f => f.alive).sort((a, b) => (this.g.cityCount(b.id) - this.g.cityCount(a.id)) || (a.id - b.id)); SG.G = this.g; SG.ScenarioData = SG.Scenarios[p.scenario]; },
        }))
        : [{ name: '', fs: g.factions.filter(f => f.alive).sort(bySize) }];
      const at = Math.max(0, groups.findIndex(o => o.scenario && o.scenario === urlPeriod()));
      if (groups[at].open) groups[at].open();
      try { if (SG.Voice && SG.Voice.warm) SG.Voice.warm(groups[at].fs.map(f => SG.G.ruler(f.id))); } catch (e) { /* 只是预热 */ }
      let last = 'normal';
      try { const v = window.localStorage.getItem('sg2.difficulty'); if (v === 'easy' || v === 'hard') last = v; } catch (e) { /* 忽略 */ }
      const r = await SG.StartScreen.ruler({ g, groups, at, diffs: DIFFS, diff: last });
      if (!r) return false;
      try { window.localStorage.setItem('sg2.difficulty', r.diff); } catch (e) { /* 忽略 */ }
      SG.G = SG.GameState.newGame(r.f.key, r.scenario || sid);
      SG.G.difficulty = r.diff;
      this._focusCapital(SG.G, SG.G.factionByKey(r.f.key), 45);
      this.map.select(-1);
      preloadPortraits();
      return true;
    },

    _focusCapital(g, f, dist) {
      const cap = g.cities[g.ruler(f.id).city] || g.citiesOf(f.id)[0];
      if (!cap) return null;
      const p = SG.mapPos(cap);
      this.rig.focusMap(p.x, p.y, dist);
      this.map.select(cap.id);
      return cap;
    },
  };

  SG.Game = Game;
})();
