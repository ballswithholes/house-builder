'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 战斗流程
   ← Battle/BattleController.cs：玩家操作、电脑行动、动画与界面
   协程 → async 函数。SG.BattleController.run(setup, playerSide) → Promise。
   第三版 §4 成长（规则见 battle-model.js / model.js 的 SG.Progress，计策目录见 tactics-data.js）：
     行动菜单「必杀」→ 列出该部队会的全部必杀（专属在前，每招每战一次；已施展 / 无目标的灰显并注明原因）→
       选目标 → 特写 + SG.Specials.perform（special = 所选招式）；只会一招时直接选目标。
     「策略」→ 列出已会的计策（原四计按智力 + 习得的新计策，SG.Tactics.menuItems）；新计策经 SG.Tactics.perform
       播放各自的 V.specialFx 风格；电脑的 'special' / 'tactic' 计划走同一条路径（plan.special / plan.tactic）。
     子菜单（必杀 / 策略 / 目标 / 阵型）取消时回到行动菜单；行动菜单本身取消时与旧版相同（移动过则待机）。
     情报卡：姓名旁显示等级（Lv）与经验进度条（SG.Progress.expInfo）。
   第六版（js/battle-events.js，Mdl.ev）：开战时斥候回报（E.report，伏兵不点破）；玩家亲自守城时先挑方略（E.setPosture）；
     移动一律先 Mdl.move 再按 Mdl.lastMove.path 播放（伏兵让部队停在半路：现身、伏击、本次行动作废）；
     syncEvents() 在每一手之后：伏兵现身（V.syncHidden / appear）、迟到的贼寇杀入（ev.arrived）、逃走的离场、
     Mdl.ev.news 逐条提示（奇遇所得的宝物用 SG.ItemArt.icon 弹窗）、地图标记（秘藏 / 野马群 / 粮草）。
     第三方（side 2：贼寇、隐士、商队）在顶栏另列兵力，行动阶段显示「贼寇」；攻击目标的预览列出地利（夹击、居高临下……）。
   ========================================================================== */
(function () {
  const SG = window.SG;
  const M = SG.M;

  // ------------------------------------------------------------ 小工具 --
  const GOLD = '#f3c969';
  const MUTED = '#a8a194';
  const GOOD = '#73d98c';                       // UIKit.Good (0.45,0.85,0.55)
  // C# SideColor：攻方 (0.45,0.75,1)，守方 (1,0.5,0.42)
  function sideColor(s) { return s === 0 ? '#73bfff' : s === 2 ? '#e0a040' : '#ff806b'; }   // 第六版：side 2 = 贼寇 / 奇遇
  // 第六版：第三方部队的称呼（贼寇按种类；奇遇的隐士 / 商队）
  function bandLabel(u) {
    if (!u || u.side !== 2) return '';
    if (u.enc) return u.enc === 'hermit' ? '隐士' : '商队';
    const B = SG.BattleEvents && SG.BattleEvents.BANDS && SG.BattleEvents.BANDS[u.band];
    return B ? B.name : '贼寇';
  }
  // 小方块里的一个字：英文界面换成字母（元素带 data-no-i18n）
  const glyph = (zh, en) => (SG.I18n && typeof SG.I18n.isEn === 'function' && SG.I18n.isEn() ? en : zh);
  const ROLE_NAME = { field: '城前列阵', pass: '扼守要隘', ford: '沿河列阵', hill: '依山布阵', ambush: '埋伏', flank: '屯于侧翼', raid: '劫粮' };
  function G() { return SG.G; }
  function UI() { return SG.UI; }
  function sfx(name, vol) { try { if (SG.Sfx) SG.Sfx.play(name, vol === undefined ? 0.8 : vol); } catch (e) { /* 无音频 */ } }
  function click() { try { if (SG.Sfx) SG.Sfx.click(); } catch (e) { /* 无音频 */ } }
  function music(kind) { try { if (SG.Sfx) SG.Sfx.music(kind); } catch (e) { /* 无音频 */ } }
  // 背景音乐引擎是否在用（有曲库、音乐开、音频已解锁）：此时胜负由乐曲表现，不再叠旧的 win / lose 音效
  function musicLive() {
    try {
      const S = SG.Sfx, ctx = S && S.context;
      return !!(S && S.musicOn && ctx && ctx.state === 'running' && SG.Music && SG.Music.resolve && SG.Music.resolve('victory'));
    } catch (e) { return false; }
  }
  // 敌方势力的地域文化（world-data 的 cultureOfFaction / cultureOfCity；缺少时为 null）
  function cultureOfFoe(s, playerSide) {
    try {
      const W = SG.WorldData;
      if (!W) return null;
      const foe = playerSide === 1 ? s.attacker : s.defender;
      const f = foe >= 0 && G().factions ? G().factions[foe] : null;
      if (f && f.key && typeof W.cultureOfFaction === 'function') return W.cultureOfFaction(f.key) || null;
      const c = s.target;                               // 无主城：按城市所在地域
      if (c && c.key && typeof W.cultureOfCity === 'function') return W.cultureOfCity(c.key) || null;
    } catch (e) { /* 无地域资料 */ }
    return null;
  }
  const ANIM_NAME = { on: '开', fast: '快', off: '关' };
  function item(label, right, enabled, desc) {
    if (SG.UI && SG.UI.item) return SG.UI.item(label, right === undefined ? null : right, enabled === undefined ? true : enabled, desc === undefined ? null : desc);
    return { label, right: right === undefined ? null : right, enabled: enabled === undefined ? true : enabled, desc: desc === undefined ? null : desc, selected: false };
  }
  function h(tag, cls, html, parent) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    if (parent) parent.appendChild(e);
    return e;
  }
  function setLabel(btn, html) {
    if (typeof btn.setLabel === 'function') btn.setLabel(html); else btn.innerHTML = html;
  }
  // 全屏 HUD 容器（screens 层，自身不拦截指针）
  function screen(cls) {
    if (SG.UI && typeof SG.UI.screen === 'function') return SG.UI.screen(cls);
    const s = h('div', 'sg-screen ' + cls, null, layer('screens'));
    s.style.pointerEvents = 'none';
    return s;
  }
  // 模态面板（计入 UI.anyModal()）
  function openModal(cls, width, height) {
    if (SG.UI && typeof SG.UI.openModal === 'function') return SG.UI.openModal(cls, { width, height });
    const blocker = h('div', 'sg-modal', null, layer('modals'));
    const panel = h('div', 'sg-panel sg-dialog ' + cls, null, blocker);
    return { blocker, panel, close() { if (blocker.parentNode) blocker.parentNode.removeChild(blocker); } };
  }
  function setBar(bar, v) {
    v = M.clamp01(v);
    if (bar && typeof bar.setValue === 'function') bar.setValue(v);
    else if (bar) bar.style.setProperty('--v', String(v));
  }
  // 重新触发一次性动画类
  function pulse(el, cls) {
    if (SG.UI && typeof SG.UI.pulse === 'function') { try { SG.UI.pulse(el, cls); return; } catch (e) { /* 后备 */ } }
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }
  function progressOn() { return !!(SG.Progress && SG.Progress.enabled !== false && typeof SG.Progress.expInfo === 'function'); }
  // 窄高（横屏手机）：菜单说明只留一行
  function shortScreen() { return typeof window !== 'undefined' && window.innerHeight > 0 && window.innerHeight < 560; }
  function sumTroops(list) { let s = 0; for (const u of list) s += u.troops; return s; }
  function up(v, k) { return v.clone().add(new THREE.Vector3(0, k, 0)); }
  function samePoint(a, b) { return a.x === b.x && a.y === b.y; }

  // UI 图层（ui.js 建立的 labels / screens / modals / toasts）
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

  // ======================================================== BattleController --
  class BattleController {
    constructor(playerSide) {
      this.playerSide = playerSide;
      this.autoPlayer = false;
      this.endTurn = false;
      this.tap = null;
      this.M = null; this.V = null;
      this.hud = null; this.top = null; this.card = null; this.actions = null;
      this.autoBtn = null; this.endBtn = null; this._cardUnit = null;
      this.awaitingInput = false;
      this._aiMovedCam = false;
      this._onTap = (x, y) => { this.tap = { x, y }; };
    }

    static async run(s, playerSide) {
      const bc = new BattleController(playerSide);
      BattleController.current = bc;            // 测试 / 调试用
      try { await bc.main(s); } finally { if (BattleController.current === bc) BattleController.current = null; }
    }

    async main(s) {
      const Mdl = this.M = new SG.BattleModel(s);
      const V = this.V = new SG.BattleView(Mdl);
      // 攻击画面预热本战双方文化的士兵模板与动作（汉军已在启动后预热；其余文化在开场横幅期间后台分片生成）
      try {
        if (SG.Clash && SG.Clash.prepare && SG.Clash.enabled) SG.Clash.prepare({ cultures: Mdl.units.map(u => (u.gen && u.gen.culture) || 'han') });
      } catch (e) { console.warn(e); }
      const game = SG.Game;
      const rig = game.rig;
      const oldBounds = Object.assign({}, rig.bounds);
      const oldTarget = rig.desired.clone();
      const oldDist = rig.desiredDistance, oldMin = rig.minDist, oldMax = rig.maxDist;
      game.battleView = V;
      if (game.map && game.map.root) game.map.root.visible = false;
      if (SG.InkPost && SG.InkPost.wipe) SG.InkPost.wipe(0.8);          // 进战场：墨色转场
      const O = SG.BattleView.Origin, T = SG.BattleView.T;
      // Unity Rect(Origin.x, Origin.z, W*T, H*T)，地图坐标（Unity x / z）
      rig.bounds = { xMin: O.x, yMin: O.z, xMax: O.x + Mdl.W * T, yMax: O.z + Mdl.H * T };
      rig.minDist = 12; rig.maxDist = Math.max(72, Math.round(4 * Mdl.W));        // 战场 22×16：可拉到看全整块棋盘
      rig.focusWorld(V.boardCenter.clone().sub(SG.U(0, 0, 2)), (SG.isTouch ? 40 : 38) * Math.max(1, Mdl.W / 18) * 0.94, true);
      this.portraitOpening(rig, V, Mdl);
      rig.onTap.push(this._onTap);
      // 战斗音乐：守城用「孤城」（battle-defend），进攻用「出阵」；地域取敌方势力的文化
      const oldCulture = SG.Sfx ? SG.Sfx.culture : null;
      try {
        const cul = cultureOfFoe(s, this.playerSide);
        if (cul && SG.Sfx && typeof SG.Sfx.setCulture === 'function' && cul !== SG.Sfx.culture) SG.Sfx.culture = cul;
      } catch (e) { /* 无音频 */ }
      music(this.playerSide === 1 ? 'battle-defend' : 'battle');
      this._onKey = e => this.onKey(e);
      window.addEventListener('keydown', this._onKey);
      this.buildHud();
      this.updateHud();                          // 开场横幅期间顶栏即显示日数 / 兵力 / 粮草
      V.viewer = this.playerSide;                // 第六版：敌方的伏兵对玩家不可见（观战时都看得到）
      try { V.syncHidden(); this.syncMarks(); } catch (e) { console.error(e); }
      try {
        const an = G().factions[s.attacker].name;
        const dn = s.defender >= 0 ? G().factions[s.defender].name : '守军';
        UI().banner(s.target.name + '之战', an + '军 进攻 ' + dn + '军', 2.2);
        sfx('horn');
        await SG.wait(1.6);
        // 人物模型分片就绪后再开始第一回合（最多再等 4 秒；没有 figure.js 时 V.ready 立即兑现）
        if (V.ready) await Promise.race([V.ready, SG.wait(4)]);
        try { await this.openingEvents(); } catch (e) { console.error(e); }

        while (Mdl.result === 0) {
          this.updateHud();
          const human = !this.autoPlayer && Mdl.side === this.playerSide;
          if (human) await this.playerPhase(); else await this.aiPhase();
          if (Mdl.result !== 0) break;
          V.clearHighlights(); V.setCursor(null);
          const newDay = Mdl.endSide();
          for (const u of Mdl.units) V.refresh(u);
          await this.syncEvents();                 // 第六版：贼寇杀到 / 逃散、方略变化、伏兵撤回
          for (const u of Mdl.units.filter(x => !x.alive && V.isShown(x))) await V.rout(u);
          if (newDay) {
            for (const l of Mdl.dayLog) UI().toast(l, 2.5);
            if (Mdl.result === 0) UI().toast('第 ' + Mdl.day + ' 日', 1.2);
          }
        }
        V.clearHighlights(); V.setCursor(null);
        this.updateHud();
        s.attackerWon = Mdl.result === 1;
        const playerWon = this.playerSide >= 0 && (Mdl.result === 1) === (this.playerSide === 0);
        // 胜负乐曲（凯旋 / 残阳）：一次性短曲，回到地图后继续播完再接地图曲；没有音乐引擎时用旧音效
        if (this.playerSide >= 0 && musicLive()) music(playerWon ? 'victory' : 'defeat');
        else sfx(this.playerSide < 0 ? 'horn' : playerWon ? 'win' : 'lose');
        UI().banner(Mdl.result === 1 ? '攻方胜利' : '守方胜利', Mdl.resultReason, 3);
        await SG.wait(2.6);
      } finally {
        if (this._onKey) { window.removeEventListener('keydown', this._onKey); this._onKey = null; }
        const i = rig.onTap.indexOf(this._onTap);
        if (i >= 0) rig.onTap.splice(i, 1);
        if (this.hud && this.hud.parentNode) this.hud.parentNode.removeChild(this.hud);
        if (game.battleView === V) game.battleView = null;
        try { V.dispose(); } catch (e) { console.error(e); }
        if (game.map && game.map.root) game.map.root.visible = true;
        if (SG.InkPost && SG.InkPost.wipe) SG.InkPost.wipe(0.7);        // 回地图：墨色转场
        rig.bounds = oldBounds; rig.minDist = oldMin; rig.maxDist = oldMax;
        rig.focusWorld(oldTarget, oldDist, true);
        try { if (SG.Sfx && oldCulture) SG.Sfx.culture = oldCulture; } catch (e) { /* 无音频 */ }
        music('map');   // 胜负短曲未奏完时由 audio.js 暂缓（HOLD_AFTER_ONE_SHOT），曲终再接地图曲
      }
    }

    // 竖屏（视口高大于宽）开场镜头：横向视野窄，全局视角只看得到战场中段（往往只有敌军）。
    // 两军能一起框进来（距离不太远）就框两军，否则先框住玩家自己的部队（观战时为攻方），余下视野朝向敌军
    portraitOpening(rig, V, Mdl) {
      const cam = SG.Gfx && SG.Gfx.camera;
      const aspect = cam && cam.aspect > 0 ? cam.aspect : window.innerWidth / Math.max(1, window.innerHeight);
      if (aspect >= 1 || typeof rig.fitRect !== 'function' || typeof rig.fitDistance !== 'function') return false;
      const T = SG.BattleView.T;
      const rectOf = units => {
        const r = { xMin: Infinity, yMin: Infinity, xMax: -Infinity, yMax: -Infinity };
        for (const u of units) {
          const p = V.tile(u.x, u.y);                       // three 坐标 → 地图坐标（x, −z）
          r.xMin = Math.min(r.xMin, p.x); r.xMax = Math.max(r.xMax, p.x);
          r.yMin = Math.min(r.yMin, -p.z); r.yMax = Math.max(r.yMax, -p.z);
        }
        // 留出一格边距；竖屏上下有顶栏与按钮，纵向再多留一些
        r.xMin -= T * 1.3; r.xMax += T * 1.3; r.yMin -= T * 1.4; r.yMax += T * 1.1;
        return r;
      };
      const all = Mdl.alive(0).concat(Mdl.alive(1));
      if (!all.length) return false;
      const both = rectOf(all);
      if (rig.fitDistance(both) <= rig.maxDist * 0.85) { rig.fitRect(both, true); return true; }
      const mine = Mdl.alive(this.playerSide === 1 ? 1 : 0), foes = Mdl.alive(this.playerSide === 1 ? 0 : 1);
      if (!mine.length) return false;
      // 框住我军，距离不近于横屏开场（40），我军靠在画面一侧、其余视野朝向敌军
      const own = rectOf(mine);
      const d = M.clamp(Math.max(40, rig.fitDistance(own)), rig.minDist, rig.maxDist);
      const fov = (cam && cam.fov ? cam.fov : 34) * M.deg2rad;
      const wVis = d * 2 * Math.tan(fov / 2) * aspect / 1.05;
      const ox = (own.xMin + own.xMax) / 2, bx = (both.xMin + both.xMax) / 2;
      let ex = ox;
      if (foes.length) { ex = 0; for (const u of foes) ex += V.tile(u.x, u.y).x; ex /= foes.length; }
      const dir = ex >= ox ? 1 : -1;
      let cx = (dir > 0 ? own.xMin : own.xMax) + dir * wVis / 2;
      cx = dir > 0 ? M.clamp(cx, ox, Math.max(ox, bx)) : M.clamp(cx, Math.min(ox, bx), ox);
      rig.focusMap(cx, (own.yMin + own.yMax) / 2, d, true);
      return true;
    }

    // ---------------------------------------------------------- 界面 --
    buildHud() {
      const hud = this.hud = screen('sg-battle-hud');
      this.top = SG.UI.panel(hud, 'sg-battle-top');
      const actions = this.actions = h('div', 'sg-battle-actions', null, hud);
      // 攻击画面 开 / 快 / 关（SG.Clash.mode；快捷键 V）
      if (SG.Clash && typeof SG.Clash.cycleMode === 'function') {
        this.animBtn = SG.UI.button(actions, '', () => this.cycleAnim(), { className: 'sg-battle-anim', ariaLabel: '攻击动画：开 / 快 / 关（V）' });
        if (SG.I18n && SG.I18n.flipButton) SG.I18n.flipButton(actions, 'sg-battle-lang');   // 第七版：中 / EN 一键切换
        this.animBtn.title = '攻击动画：开 / 快 / 关（快捷键 V）';
        this.syncAnimBtn();
      }
      const auto = SG.UI.button(actions, '委任作战', () => {
        this.autoPlayer = !this.autoPlayer;
        this.endTurn = true;
        setLabel(auto, this.autoPlayer ? '亲自指挥' : '委任作战');
        auto.classList.toggle('is-on', this.autoPlayer);
      });
      const end = SG.UI.button(actions, '结束回合', () => { this.endTurn = true; }, { primary: true });
      this.autoBtn = auto; this.endBtn = end;
      if (this.playerSide < 0) actions.style.display = 'none';
      this.card = SG.UI.panel(hud, 'sg-battle-card');
      this.card.style.display = 'none';
      this.card.style.pointerEvents = 'none';     // 仅显示情报：点击穿透到棋盘
      this._cardUnit = null;
    }

    updateHud() {
      const Mdl = this.M, B = SG.Balance, n0 = v => (v | 0).toLocaleString('en-US');
      const side = Mdl.side === 0 ? '<span class="sg-side0">攻方</span>' : Mdl.side === 2 ? '<span class="sg-side2">贼寇</span>' : '<span class="sg-side1">守方</span>';
      const dots = '●'.repeat(Math.max(0, Mdl.ap)) + '○'.repeat(Math.max(0, Mdl.actionPoints(Mdl.side) - Mdl.ap));
      const t0 = sumTroops(Mdl.alive(0)), t1 = sumTroops(Mdl.alive(1));
      // 第六版：场上的第三方（贼寇 / 隐士 / 商队）另列；伏兵不计入敌方兵力（玩家看不见）
      const third = Mdl.units.filter(u => u.side === 2 && u.alive);
      const hidT = s => (this.playerSide >= 0 && s !== this.playerSide ? sumTroops(Mdl.units.filter(u => u.side === s && u.alive && u.hidden)) : 0);
      const lb = third.length ? (third.every(u => u.enc) ? bandLabel(third[0]) : '贼') : '';
      // 两组：窄屏换行时在分隔符处断开
      this.top.innerHTML =
        `<span class="sg-bt-day">${SG.I18n && SG.I18n.isEn() ? '<span data-no-i18n>Day <b>' + Math.min(Mdl.day, B.BattleDays) + '</b> / ' + B.BattleDays + '</span>' : '第 <b>' + Math.min(Mdl.day, B.BattleDays) + '</b> / ' + B.BattleDays + ' 日'}${side}<span class="sg-tokens" title="行动力">${dots}</span></span>` +
        `<span class="sg-sep">｜</span>` +
        `<span class="sg-bt-force"><span class="sg-side0">攻</span>${UI().icon('troops')}<b>${n0(t0 - hidT(0))}</b>${UI().icon('food')}${n0(Mdl.food[0])}<i></i><span class="sg-side1">守</span>${UI().icon('troops')}<b>${n0(t1 - hidT(1))}</b>${UI().icon('food')}${n0(Mdl.food[1])}` +
        (third.length ? `<i></i><span class="sg-side2">${lb}</span>${UI().icon('troops')}<b>${n0(sumTroops(third))}</b>` : '') + `</span>`;
      const sep = this.top.querySelector('.sg-sep');
      if (sep && sep.previousElementSibling && sep.nextElementSibling) {
        sep.style.display = '';
        if (sep.nextElementSibling.offsetTop > sep.previousElementSibling.offsetTop + 2) sep.style.display = 'none';
      }
      if (this.endBtn) this.endBtn.disabled = !(Mdl.side === this.playerSide && !this.autoPlayer);
      this.syncAnimBtn();
    }

    // ---------------------------------------------------------- 动画开关 --
    animMode() { return SG.Clash && SG.Clash.mode ? SG.Clash.mode : 'off'; }
    syncAnimBtn() {
      const b = this.animBtn;
      if (!b || !SG.Clash) return;
      const m = this.animMode();
      if (b._mode === m) return;
      b._mode = m;
      setLabel(b, '动画<b>' + ANIM_NAME[m] + '</b>');
      b.dataset.mode = m;
    }
    cycleAnim() {
      if (!SG.Clash || typeof SG.Clash.cycleMode !== 'function') return;
      const m = SG.Clash.cycleMode();
      this.syncAnimBtn();
      UI().toast('攻击动画：' + ANIM_NAME[m] + (m === 'fast' ? '（加速播放）' : m === 'off' ? '（直接显示结果）' : ''), 1.4);
      click();
    }
    // 键盘：V 切换攻击动画（对话框、单挑格斗、攻击画面进行中时不响应）
    onKey(e) {
      if (!e || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!(e.code === 'KeyV' || e.key === 'v' || e.key === 'V')) return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (SG.UI && typeof SG.UI.anyModal === 'function' && SG.UI.anyModal()) return;
      if ((SG.DuelGame && SG.DuelGame.active) || (SG.Clash && (SG.Clash.active || SG.Clash._cut))) return;
      if (this.playerSide < 0) return;
      e.preventDefault();
      this.cycleAnim();
    }

    showCard(u) {
      if (!u) { this.card.style.display = 'none'; this._cardUnit = null; return; }
      const f = u.form;
      const max = Math.max(1, SG.maxTroops(u.gen));
      // 换了部队时重播滑入动画
      if (this._cardUnit !== u || this.card.style.display === 'none') {
        this.card.style.display = 'none'; void this.card.offsetWidth; this.card.style.display = '';
      }
      this._cardUnit = u;
      // 头像、名字在上；兵力一条；四个圈（武、智、训练、士气）；阵型与兵种各一行，克 ▲ 畏 ▼ 用色与箭头说话
      const ring = (lab, ic, v) => `<span class="sg-gtip-st" title="${lab}" style="--v:${Math.max(0.03, M.clamp01(v / 100)).toFixed(3)};--tc:${UI().quality(v)}"><i>${UI().icon(ic)}</i><b class="sg-num">${v}</b><small>${lab}</small></span>`;
      const pct = k => (k >= 1 ? '+' : '−') + Math.abs(Math.round((k - 1) * 100)) + '%';
      this.card.innerHTML =
        `<div class="sg-bc-head"><div class="sg-bc-id"><div><span class="sg-card-name">${SG.esc(u.gen.name)}</span>${u.side === 2 ? '' : this.levelChip(u.gen)}</div>` +
        `<span class="sg-card-sub">${u.side === 0 ? '攻方' : u.side === 2 ? bandLabel(u) : '守方'}${u.commander ? ' · 主将' : ''} · ${SG.Defs.terrainName(this.M.map[u.x][u.y])}</span></div></div>` +
        `<div class="sg-bc-tr">${UI().icon('troops')}<div class="sg-bar" style="--c:${sideColor(u.side)};--v:${M.clamp01(u.troops / max).toFixed(3)}"><i class="sg-bar-fill"></i></div><b class="sg-num">${u.troops.toLocaleString('en-US')}</b></div>` +
        `<div class="sg-gtip-stats">${ring('武力', 'war', u.gen.war)}${ring('智力', 'intel', u.gen.intel)}${ring('训练', 'training', u.gen.training | 0)}${ring('士气', 'morale', u.morale | 0)}</div>` +
        `<div class="sg-bc-form"><b>${f.name}</b><span class="sg-bc-mod">${UI().icon('attack')}<em class="${f.atk >= 1 ? 'sg-good' : 'sg-bad'}">${pct(f.atk)}</em></span><span class="sg-bc-mod">${UI().icon('defense')}<em class="${f.def >= 1 ? 'sg-good' : 'sg-bad'}">${pct(f.def)}</em></span>${this.critText(u)}</div>${this.formText(u)}` +
        (u.confused > 0 || this.roleText(u) || this.vetText(u.gen) ? `<div>${u.confused > 0 ? '<span style="color:#c79bff">混乱中</span>' : ''}${this.roleText(u)}${this.vetText(u.gen)}</div>` : '') +
        this.traitLine(u) +
        this.armLine(u) +
        this.specialLine(u) +
        this.titleLine(u);
      if (SG.Portrait) this.card.firstElementChild.prepend(SG.Portrait.el(u.gen, { size: 66, className: u.alive ? '' : 'is-dead' }));
    }

    // 第四版：军队会心率（COMBAT-V4 §2.5，情报卡「会心率 7%」；会心关闭或未载入时为空）
    critText(u) {
      try {
        const Mo = SG.Mods;
        if (!Mo || typeof Mo.critChance !== 'function' || (typeof Mo.critEnabled === 'function' && !Mo.critEnabled()) || SG.BattleModel.critEnabled === false) return '';
        const p = Mo.critChance(u);
        return p > 0 ? `<span class="sg-bc-crit">会心 ${Math.round(p * 100)}%</span>` : '';
      } catch (e) { return ''; }
    }

    // 情报卡姓名旁的等级与经验进度（第三版成长；未载入成长规则时为空）
    levelChip(gen) {
      if (!progressOn() || !gen) return '';
      try {
        const e = SG.Progress.expInfo(gen);
        const tip = e.max ? '等级 ' + e.level + '（已满级）' : '等级 ' + e.level + ' · 经验 ' + e.exp + ' / ' + e.next;
        return `<span class="sg-card-lv" title="${tip}">Lv<b>${e.level}</b><i class="sg-card-exp" style="--v:${e.pct.toFixed(3)}"></i></span>`;
      } catch (e) { console.error(e); return ''; }
    }

    // 老练加成（每高 1 级攻防与计策威力 +4%，SG.Progress.vetK）：1 级时为空
    vetText(gen) {
      if (!progressOn() || !gen || typeof SG.Progress.vetK !== 'function') return '';
      const k = SG.Progress.vetK(gen);
      return k > 1.0001 ? `　<span class="sg-goldc" title="老练：攻击、防御与计策威力 +${Math.round((k - 1) * 100)}%（每级 +${Math.round(SG.Progress.VET_PER_LEVEL * 100)}%）">老练 +${Math.round((k - 1) * 100)}%</span>` : '';
    }

    // 第四版：情报卡的官职一行（TITLES §9.6：小印信、官名、战斗效果，主将的统率加成；官爵未载入或无官职时为空）
    titleLine(u) {
      try { return SG.TitleUI && typeof SG.TitleUI.cardLine === 'function' ? SG.TitleUI.cardLine(u, this.M) : ''; } catch (e) { console.error(e); return ''; }
    }

    // 情报卡的必杀一行：招式名 + 未施展 / 已施展（「可用」留给行动菜单：此刻是否有目标）
    specialLine(u) {
      try { return SG.Specials && typeof SG.Specials.cardLine === 'function' ? SG.Specials.cardLine(u) : ''; } catch (e) { console.error(e); return ''; }
    }

    // ---------------------------------------------------------- 玩家 --
    async playerPhase() {
      const Mdl = this.M, V = this.V;
      this.endTurn = false; this.tap = null;
      let sel = null;
      this.updateHud();
      // 镜头回到我军（仅当电脑行动时镜头跟随了敌军；开战首回合保持 Unity 的全局视角）
      if (this._aiMovedCam) {
        this._aiMovedCam = false;
        const lead = Mdl.commander(Mdl.side);
        const focusU = lead && lead.alive ? lead : Mdl.alive(Mdl.side).find(u => Mdl.canAct(u));
        if (focusU) SG.Game.rig.focusWorld(V.tile(focusU.x, focusU.y));
      }
      UI().toast('我军行动：点选部队', 1.4);
      while (!this.endTurn && Mdl.result === 0 && Mdl.ap > 0 && Mdl.alive(Mdl.side).some(u => Mdl.canAct(u))) {
        this.updateHud();
        if (sel) { V.setCursor(sel); this.showCard(sel); }
        this.tap = null;
        this.awaitingInput = true;               // 测试 / 调试用：正在等待玩家点选
        while (this.tap == null && !this.endTurn) await SG.frame();
        this.awaitingInput = false;
        if (this.endTurn) break;
        const tp = this.tap;
        // 先看是否点在部队头顶的名牌上（窄屏上名牌比部队本身更显眼，常被当作点选目标），否则按地面取格
        const lu = this.unitFromLabel(tp.x, tp.y);
        const t = lu ? { x: lu.x, y: lu.y } : V.tileFromScreen(tp.x, tp.y);
        if (!t) continue;
        const at = this.visibleUnitAt(t.x, t.y);   // 第六版：敌方藏着的伏兵当作空地
        if (sel == null) {
          if (at) this.showCard(at);
          if (at && at.side === Mdl.side && Mdl.canAct(at)) { sel = at; this.showRange(sel); click(); }
          continue;
        }
        if (at === sel) { V.clearHighlights(); await this.actionMenu(sel); sel = null; V.setCursor(null); continue; }
        const moves = Mdl.moveTargets(sel);
        if (at == null && moves.some(p => samePoint(p, t))) {
          V.clearHighlights();
          await this.moveTo(sel, t);
          if (Mdl.result !== 0) break;
          // 第六版：中了埋伏（行动作废）或溃散
          if (!sel.alive || !Mdl.canAct(sel)) { sel = null; V.setCursor(null); continue; }
          V.setCursor(sel);
          await this.actionMenu(sel, true);
          sel = null; V.setCursor(null);
          continue;
        }
        if (at && at.side !== Mdl.side && SG.BattleModel.dist(at, sel) === 1) {
          V.clearHighlights();
          await this.doAttack(sel, at);
          Mdl.spend(sel); sel = null; V.setCursor(null);
          await this.syncEvents();
          continue;
        }
        if (at && at.side === Mdl.side && Mdl.canAct(at)) { sel = at; this.showRange(sel); continue; }
        if (at) this.showCard(at);
        sel = null; V.clearHighlights(); V.setCursor(null);
      }
      V.clearHighlights(); V.setCursor(null); this.showCard(null);
    }

    // 屏幕点 (x, y) 落在哪支部队的名牌（.sg-uinfo）上：按名牌当前层级从上往下找
    // （与 BattleView._layoutLabels 的排布一致：选中部队 > 主将 > 其他），只认清晰显示的名牌——
    // 因避让失败而淡化压到下层的名牌不拦截点击，免得挡住它下面的地块。没有命中返回 null。
    unitFromLabel(x, y) {
      const Mdl = this.M, V = this.V;
      if (!V || !V.visuals || typeof document === 'undefined') return null;
      const cands = [];
      for (const v of V.visuals.values()) {
        const I = v.info, L = v.lbl, u = v.u;
        if (!I || !I.card || !L || !L.shown || !v.follow || !u || !u.alive) continue;
        if (Mdl.unitAt(u.x, u.y) !== u) continue;
        if (!(v.labelAlpha * L.fade >= 0.45)) continue;
        if (I.anchor && (I.anchor.style.visibility === 'hidden' || !I.anchor.isConnected)) continue;
        cands.push({ u, z: typeof L.z === 'number' ? L.z : -1e9 });
      }
      cands.sort((a, b) => b.z - a.z);
      for (const c of cands) {
        const r = V.visuals.get(c.u).info.card.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return c.u;
      }
      return null;
    }

    showRange(u) {
      const Mdl = this.M, V = this.V;
      V.clearHighlights();
      V.highlight(Mdl.moveTargets(u).filter(p => p.x !== u.x || p.y !== u.y), '#59b3ff', 0.55);   // (0.35,0.7,1,0.55)
      V.highlight(Mdl.adjacentEnemies(u).map(e => ({ x: e.x, y: e.y })), '#ff4d40', 0.7);           // (1,0.3,0.25,0.7)
    }

    // 部队会的计策（原四计按智力 + 习得；规则层旧版时只看原四计）
    tacticsOf(u) {
      const Mdl = this.M;
      try { if (typeof Mdl.knownTactics === 'function') return Mdl.knownTactics(u); } catch (e) { console.error(e); }
      return SG.Defs.tactics.filter(t => u.gen.intel >= t.reqInt);
    }
    // 部队会的必杀（专属在前）
    specialsOf(u) {
      const Mdl = this.M, SP = SG.Specials;
      try {
        if (typeof Mdl.knownSpecials === 'function') return Mdl.knownSpecials(u);
        const sp = SP && SP.of ? SP.of(u.gen) : null;
        return sp ? [sp] : [];
      } catch (e) { console.error(e); return []; }
    }
    spUsable(u, sp) {
      const Mdl = this.M;
      return typeof Mdl.knownSpecials === 'function' ? Mdl.specialUsable(u, sp ? sp.id : undefined) : Mdl.specialUsable(u);
    }

    // 行动菜单。子菜单（必杀 / 策略 / 选目标 / 阵型）取消时回到本菜单；本菜单取消时：移动过的部队待机
    async actionMenu(u, moved) {
      const Mdl = this.M;
      moved = !!moved;
      const SP = this.specialsOn() ? 1 : 0;
      for (let guard = 0; guard < 40; guard++) {
        if (!u.alive || Mdl.result !== 0) break;
        const adj = Mdl.adjacentEnemies(u);
        const tacs = this.tacticsOf(u);
        const tacOk = tacs.filter(t => { try { return Mdl.tacticUsable(u, t).ok && Mdl.tacticTargets(u, t).length > 0; } catch (e) { return false; } }).length;
        const items = [
          item('攻击', adj.length === 1 ? SG.esc(adj[0].gen.name) + this.attackPreview(u, adj[0]) : adj.length > 0 ? adj.length + ' 支敌军相邻' : '无相邻敌军', adj.length > 0),
          item('策略', tacs.length ? '智力 ' + u.gen.intel + '<span class="sg-muted"> · ' + tacs.length + ' 计' + (tacOk < tacs.length ? ' · 可用 ' + tacOk : '') + '</span>' : '<span class="sg-muted">未习计策</span>', tacs.length > 0),
          item('单挑', '武力 ' + u.gen.war, adj.length > 0),
          item('阵型', u.form.name),
          item('待机'),
        ];
        // 必杀：插在「策略」之后，显示招式名；已施展 / 无目标时灰显并注明原因
        if (SP) {
          let it = null;
          try { it = SG.Specials.menuItem(this, u); } catch (e) { console.error(e); }
          items.splice(2, 0, it || item('必杀', '无', false));
        }
        let r = await UI().choose(u.gen.name + ' 的行动', items, null, 520);
        if (r < 0) { if (moved) Mdl.spend(u); break; }
        if (SP && r === 2) { if (await this.specialMenu(u)) break; continue; }
        if (SP && r > 2) r--;
        let done = true;
        switch (r) {
          case 0: {
            const tgt = await this.pickEnemy(adj, '攻击目标', u);
            if (tgt) { await this.doAttack(u, tgt); Mdl.spend(u); } else done = false;
            break;
          }
          case 1: done = await this.tacticMenu(u); break;
          case 2: {
            const tgt = await this.pickEnemy(adj, '单挑对手');
            if (tgt) { await this.doDuel(u, tgt); Mdl.spend(u); } else done = false;
            break;
          }
          case 3: done = await this.formationMenu(u); break;
          case 4: Mdl.spend(u); break;
          default: if (moved) Mdl.spend(u); break;
        }
        if (done) break;
      }
      for (const x of Mdl.units) this.V.refresh(x);
      await this.syncEvents();
    }

    // attacker（可缺省）：攻击目标的预览「预计 1100–1500（会心 ×1.5 · 7%）」（COMBAT-V4 §2.5）
    async pickEnemy(list, title, attacker) {
      if (list.length === 1) return list[0];
      const r = await UI().choose(title, list.map(e => item(e.gen.name, '兵 ' + e.troops + '　武 ' + e.gen.war + '　智 ' + e.gen.intel + (attacker ? this.attackPreview(attacker, e) : ''))), null, 560);
      return r >= 0 ? list[r] : null;
    }
    // 第七版：部队卡上的阵型相克（克 / 畏）
    // 第七版：特技（此刻生效的条件加成另标出来：地利、统率、威名、不屈）
    // 第七版：兵种（克 / 畏的基本兵种；悬停看全部效果）
    armLine(u) {
      const A = SG.Arms;
      if (!A || A.enabled === false || !u.gen || u.side === 2) return '';
      const id = A.of(u.gen);
      if (!id) return '';
      const vs = r => A.BASES.filter(b => A.match(id, b) === r).map(b => A.BASE_NAME[b]).join('、') || '—';
      return `<div class="sg-bc-vs">${A.chip(u.gen, { small: true })}<span class="is-up" title="克制">${vs(1)}</span><span class="is-dn" title="被克">${vs(-1)}</span></div>`;
    }
    traitLine(u) {
      const T = SG.Traits;
      if (!T || T.enabled === false || !u.gen || u.side === 2) return '';
      const ch = T.chips(u.gen, { small: true });
      if (!ch) return '';
      const a = T.atk(u, this.M), d = T.def(u, this.M);
      const pc = v => (v > 0 ? '+' : '') + Math.round(v * 100) + '%';
      const now = a || d ? `　<span class="${a + d >= 0 ? 'sg-good' : 'sg-bad'}">此刻 攻${pc(a)} 防${pc(d)}</span>` : '';
      return `<div>${ch}${now}</div>`;
    }
    formText(u) {
      const BM = SG.BattleModel;
      if (!BM || !BM.formEnabled || !BM.formBeats) return '';
      const names = l => l.map(j => SG.Defs.formations[j].name).join('、');
      return `<div class="sg-bc-vs"><span class="is-up" title="克制">${names(BM.formBeats(u.formation))}</span><span class="is-dn" title="被克">${names(BM.formBeatenBy(u.formation))}</span></div>`;
    }
    // 普通攻击的伤害预览：atkExpect × 0.85–1.15（不含会心），另注会心倍率与会心率
    attackPreview(a, t) {
      try {
        const Mdl = this.M;
        if (typeof Mdl.atkExpect !== 'function') return '';
        const pk = typeof Mdl.posMods === 'function' ? Mdl.posMods(a, t).k : 1;
        const e = Mdl.atkExpect(a, t) * pk, lo = Math.max(10, Math.round(e * 0.85)), hi = Math.min(t.troops, Math.max(10, Math.round(e * 1.15)));
        const Mo = SG.Mods, on = Mo && typeof Mo.critChance === 'function' && !(typeof Mo.critEnabled === 'function' && !Mo.critEnabled()) && SG.BattleModel.critEnabled !== false;
        const p = on ? Mo.critChance(a) : 0, k = on && typeof Mo.critK === 'function' ? Mo.critK(a) : 1.5;
        return '　预计 ' + Math.min(lo, hi) + '–' + hi + (p > 0 ? `<span style="color:#e8c25a">（会心 ×${k.toFixed(1)} · ${Math.round(p * 100)}%）</span>` : '') + this.posText(a, t);
      } catch (e) { return ''; }
    }
    // 第六版：这一击的地利（夹击、合击、居高临下、半渡而击、伏击、据险）
    posText(a, t) {
      try {
        const Mdl = this.M;
        if (typeof Mdl.posMods !== 'function') return '';
        const pm = Mdl.posMods(a, t);
        if (!pm.tags.length) return '';
        return '　<span class="sg-postag">' + pm.tags.map(g => SG.esc(g.name) + ' ×' + g.k.toFixed(2).replace(/0$/, '')).join(' · ') + '</span>';
      } catch (e) { return ''; }
    }

    // 「必杀」：列出全部已会的必杀（专属在前），每招一行：名称、等阶、机制 / 不可用的原因、数值摘要。
    // 只会一招时直接选目标。施展后 spend → true；取消（回到行动菜单）→ false
    async specialMenu(u) {
      const Mdl = this.M, SP = SG.Specials;
      const list = this.specialsOf(u);
      if (!list.length) { UI().toast('无必杀技'); return false; }
      let sp = list[0];
      if (list.length > 1) {
        const rows = list.map(x => this.specialItem(u, x));
        const nUsed = list.filter(x => Mdl.spWasUsed ? Mdl.spWasUsed(u, x) : false).length;
        const info = '<span class="sg-muted">每招每战限一次' + (nUsed ? ' · 已施展 ' + nUsed + ' / ' + list.length : '') + '</span>';
        const r = await UI().choose(SG.esc(u.gen.name) + ' 的必杀', rows, info, 700);
        if (r < 0) { u.spPick = null; return false; }
        sp = list[r];
      }
      const us = this.spUsable(u, sp);
      if (!us.ok) { UI().toast(SG.esc(us.why || '无法施展')); return false; }
      let tgt = null;
      try { tgt = await SP.pickTarget(this, u, sp); } catch (e) { console.error(e); tgt = null; }
      if (!tgt) { u.spPick = null; return false; }
      await this.doSpecial(u, tgt, false, sp.id);
      Mdl.spend(u);
      return true;
    }
    // 必杀列表的一行
    specialItem(u, sp) {
      const SP = SG.Specials;
      const us = this.spUsable(u, sp);
      let col = sp.color || GOLD;
      try { if (SP.uiColor) col = SP.uiColor(sp); } catch (e) { /* 原色 */ }
      const tier = sp.pool ? (SP.tierName ? SP.tierName(sp.tier) : sp.tier + '阶') : '专属';
      const label = `<span class="sg-sp-tier${sp.pool ? '' : ' is-sig'}">${tier}</span><span style="color:${col}">${SG.esc(sp.name)}</span>`;
      const kind = SP.kindName ? SP.kindName(sp.kind) : '';
      const right = us.ok ? `<span class="sg-muted">${SG.esc(kind)}</span>` : `<span class="sg-muted">${SG.esc(us.why || '不可用')}</span>`;
      let rules = '';
      try { rules = SP.rules ? SP.rules(sp) : ''; } catch (e) { rules = ''; }
      // 去掉开头的机制名（右栏已有）
      if (kind && rules.indexOf(kind + ' · ') === 0) rules = rules.slice(kind.length + 3);
      // 矮屏（横屏手机）：只留数值摘要，去掉末尾的「依武力 / 依智力」
      const desc = shortScreen() ? SG.esc(rules.replace(/ · 依(武力|智力|政治)$/, '')) : SG.esc(rules) + (sp.lore ? '<span class="sg-sp-lore">' + SG.esc(sp.lore) + '</span>' : '');
      return item(label, right, us.ok, desc);
    }

    // 「策略」：已会的计策（原四计按智力 + 习得的新计策）。施展后 spend → true；取消 → false
    async tacticMenu(u) {
      const Mdl = this.M, T = SG.Tactics;
      let rows;
      if (T && typeof T.menuItems === 'function') {
        try { rows = T.menuItems(this, u); } catch (e) { console.error(e); rows = null; }
      }
      if (!rows) {
        rows = this.tacticsOf(u).map(t => {
          const us = Mdl.tacticUsable(u, t);
          let why = us.why || '';
          const ok = us.ok && Mdl.tacticTargets(u, t).length > 0;
          if (why === '' && !ok) why = '范围内无目标';
          return { tactic: t, item: item(t.name, ok ? t.desc : why, ok) };
        });
      }
      if (!rows.length) { UI().toast('尚未掌握计策'); return false; }
      const r = await UI().choose(SG.esc(u.gen.name) + ' 的策略', rows.map(x => x.item), null, 680);
      if (r < 0) return false;
      const tac = rows[r].tactic;
      const tgt = await this.pickTacticTarget(u, tac);
      if (!tgt) return false;
      await this.doTactic(u, tac, tgt);
      Mdl.spend(u);
      return true;
    }
    // 计策目标：自身为中心 → 自身；否则在棋盘上标出射程与可选目标后沿用 pickEnemy
    async pickTacticTarget(u, tac) {
      const Mdl = this.M, V = this.V, T = SG.Tactics;
      const targets = Mdl.tacticTargets(u, tac);
      if (!targets.length) return null;
      if (tac.kind === SG.TacticKind.Inspire || tac.target === 'self') return u;
      if (targets.length === 1) return targets[0];
      const ally = tac.target === 'ally';
      try {
        V.clearHighlights();
        V.highlight(targets.map(o => ({ x: o.x, y: o.y })), ally ? '#73d98c' : '#ff4d40', 0.75);
      } catch (e) { console.error(e); }
      try {
        if (T && typeof T.pickTarget === 'function') return (await T.pickTarget(this, u, tac)) || null;
        return await this.pickEnemy(targets, tac.name + '的目标');
      } finally { try { V.clearHighlights(); } catch (e) { /* 忽略 */ } }
    }

    async formationMenu(u) {
      const Mdl = this.M, V = this.V;
      const sign = v => (v > 0 ? '+' + v : v < 0 ? '-' + Math.abs(v) : '0');
      // 第四版（COMBAT-V4 §2.1）：阵型的会心增减「会心±n%」（军队会心关闭时不显示）
      const Mo = SG.Mods, critOn = Mo && typeof Mo.critChance === 'function' && !(typeof Mo.critEnabled === 'function' && !Mo.critEnabled()) && SG.BattleModel.critEnabled !== false;
      const critOf = f => (critOn && f.crit ? ` 会心${f.crit > 0 ? '+' : '−'}${Math.round(Math.abs(f.crit) * 100)}%` : '');
      // 第七版：阵型相克（克 / 畏）与对附近敌军（4 格内）的相克
      const BM = SG.BattleModel, formOn = !!(BM && BM.formEnabled && BM.formMatch);
      const names = l => l.map(j => SG.Defs.formations[j].name).join('、');
      const nearFoes = formOn ? Mdl.units.filter(e => e.alive && e.side !== u.side && !e.hidden && BM.dist(e, u) <= 4) : [];
      const vsNear = i => {
        if (!nearFoes.length) return '';
        const w = nearFoes.filter(e => BM.formMatch(i, e.formation) > 0).length, l = nearFoes.filter(e => BM.formMatch(i, e.formation) < 0).length;
        return (w ? ` <span style="color:#7fd07a">克近敌 ${w}</span>` : '') + (l ? ` <span style="color:#e07a6a">被近敌克 ${l}</span>` : '');
      };
      const items = SG.Defs.formations.map((f, i) => item(
        f.name + (i === u.formation ? '（当前）' : ''),
        (Mdl.formationAllowed(u, i) ? `攻×${f.atk.toFixed(2)} 防×${f.def.toFixed(2)} 机动${sign(f.move)}${critOf(f)}` : (f.reqInt > 0 ? '需智力 ' + f.reqInt : '需武力 ' + f.reqWar)) + vsNear(i),
        Mdl.formationAllowed(u, i), f.desc + (formOn ? `　克 ${names(BM.formBeats(i))} · 畏 ${names(BM.formBeatenBy(i))}` + (BM.formOpen(i) ? ' · 林地、山丘、山地中难展（攻 ×0.9）' : '') : '')));
      const r = await UI().choose('变换阵型（消耗本回合行动）', items, null, 760);
      if (r < 0 || r === u.formation) return false;
      Mdl.changeFormation(u, r);
      V.floatText(up(V.tile(u.x, u.y), 1.8), SG.Defs.formations[r].name + '之阵', GOLD, 34);
      sfx('horn', 0.4);
      Mdl.spend(u);
      return true;
    }

    // ---------------------------------------------------------- 动作 --
    // 当前是否在「看」电脑行动（敌方回合、委任或旁观）：攻击画面 / 必杀特写加速
    watching() { return this.autoPlayer || this.playerSide < 0 || this.M.side !== this.playerSide; }
    specialsOn() {
      return !!(SG.Specials && typeof SG.Specials.perform === 'function' && SG.BattleModel.specialsEnabled !== false &&
        this.M && typeof this.M.specialUsable === 'function');
    }

    async doAttack(a, t) {
      const Mdl = this.M, V = this.V;
      this.showCard(a);
      await V.lunge(a, t);
      const beforeA = a.troops, beforeT = t.troops;
      const r = Mdl.attack(a, t);
      await this.showAttack(a, t, beforeA, beforeT, r);
    }
    // 演出一次已结算的普通攻击（攻击画面、受击、会心、溃散）；第六版：伏兵在移动中杀出时也走这里
    async showAttack(a, t, beforeA, beforeT, r) {
      const Mdl = this.M, V = this.V;
      // 第六版：地利（夹击、伏击……）的小字
      if (r && r.pos && r.pos.tags && r.pos.tags.length) {
        try { V.floatText(up(V.tile(t.x, t.y), 2.4), r.pos.tags.map(g => g.name).join(' · '), r.pos.ambush ? '#ff9a4d' : GOLD, 30); } catch (e) { /* 忽略 */ }
      }
      // 攻击画面（SG.Clash：开 / 快 / 关）。电脑行动时 ×1.5，委任时 ×1.8（再乘「快」的 ×2；第五版：一轮里第三次起再 ×1.6）。
      // 第四版（COMBAT-V4 §1.3–§1.4）：攻击画面放慢到 4.86 秒后，电脑行动 ×1.7、委任 ×2.0；clash.js 换上第四版时间轴（有 tlMap）之前仍用第三版的倍率
      if (SG.Clash && SG.Clash.enabled && typeof SG.Clash.play === 'function') {
        try {
          const v4tl = typeof SG.Clash.tlMap === 'function';
          let speed = this.autoPlayer ? (v4tl ? 2.0 : 1.8) : this.watching() ? (v4tl ? 1.7 : 1.5) : 1;
          // 第五版：观看（电脑行动 / 委任）时，同一轮里头两次攻击照常，其后的再快 1.6 倍——电脑一轮攻击多时不至于拖上半分钟
          if (this.watching()) {
            const ph = Mdl.day + ':' + Mdl.side;
            if (this._clashPh !== ph) { this._clashPh = ph; this._clashN = 0; }
            if (this._clashN++ >= 2) speed *= 1.6;
          }
          await SG.Clash.play(SG.Clash.fromBattle(Mdl, a, t, beforeA, beforeT, {
            playerSide: this.playerSide >= 0 ? this.playerSide : null,
            speed,
            crit: r.crit ? { side: 0, k: r.critK || 1.5 } : null,     // 会心一击（§2.6：攻击画面里的会心一拍）
          }));
        } catch (e) { console.error(e); }
        this.syncAnimBtn();                      // 攻击画面里的「动画」按钮也能切换
      }
      // 会心一击（§2.5）：棋盘上金色飘字与墨溅（V.critHit，battle-view.js 尚未提供时退回 V.hit）、提示、音效
      if (r.crit) {
        sfx('hit'); sfx('crit', 0.9);          // 'crit'（太鼓 + 金属亮音）由音频任务提供；未提供时是静音，'hit' 兜底
        if (typeof V.critHit === 'function') { try { V.critHit(t, r.dmg); } catch (e) { console.error(e); V.hit(t, r.dmg); } } else V.hit(t, r.dmg);
        UI().toast(a.gen.name + '部会心一击！', 1.2);
      } else {
        sfx('hit');
        V.hit(t, r.dmg);
      }
      if (r.counter > 0) { await SG.wait(0.15); V.hit(a, r.counter); }
      V.refresh(a); V.refresh(t);
      await SG.wait(0.35);
      // 第四版 ITEMS §8.2：会心击溃君主时可能阵斩（r.slain，BattleModel.attack 判定）
      if (!t.alive) { UI().toast(t.gen.name + (r.slain ? '阵亡！' : '部溃散！'), r.slain ? 2.2 : undefined); await V.rout(t); }
      if (!a.alive) { UI().toast(a.gen.name + '部溃散！'); await V.rout(a); }
    }

    async doTactic(u, tac, t) {
      const Mdl = this.M, V = this.V, K = SG.TacticKind;
      // 第三版新计策：各自的 V.specialFx 风格与飘字（SG.Tactics.perform；不 spend）
      if (SG.Tactics && typeof SG.Tactics.isNew === 'function' && SG.Tactics.isNew(tac)) {
        let res = null;
        try { res = await SG.Tactics.perform(this, u, tac, t); } catch (e) { console.error(e); }
        for (const x of Mdl.units) V.refresh(x);
        this.updateHud();
        return res;
      }
      UI().toast(u.gen.name + '施展「' + tac.name + '」！', 1.5);
      const res = Mdl.useTactic(u, tac, t);
      switch (tac.kind) {
        case K.Fire: await V.fireFx(t); break;
        case K.Rockfall: await V.rockFx(t); break;
        case K.Confuse: await V.magicFx(t, '#bf80ff'); break;        // (0.75,0.5,1)
        case K.Inspire: await V.magicFx(u, '#ffd966'); break;        // (1,0.85,0.4)
      }
      if (!res.success) V.floatText(up(V.tile(t.x, t.y), 1.6), '识破', MUTED, 34);
      else if (res.dmg > 0) V.hit(t, res.dmg, true);
      else if (tac.kind === K.Confuse) V.floatText(up(V.tile(t.x, t.y), 1.6), '混乱', '#cc99ff', 38);
      else if (tac.kind === K.Inspire) V.floatText(up(V.tile(u.x, u.y), 1.6), '士气高涨', GOOD, 34);
      for (const x of Mdl.units) V.refresh(x);
      await SG.wait(0.4);
      if (!t.alive) { UI().toast(t.gen.name + '部溃散！'); await V.rout(t); }
    }

    // 必杀技：特写（由控制器按动画设定播放）→ SG.Specials.perform（结算、特效、伤害、溃散）。不消耗行动（调用方 spend）
    // id：招式编号（缺省 = u.spPick → 第一招可施展的；电脑的计划带 plan.special）
    async doSpecial(u, target, ai, id) {
      const Mdl = this.M, V = this.V, SP = SG.Specials;
      const multi = typeof Mdl.knownSpecials === 'function' && typeof Mdl.specialOf === 'function';
      const sp = multi ? Mdl.specialOf(u, id) : SP.of(u.gen);
      const us = sp ? (multi ? Mdl.specialUsable(u, sp.id) : Mdl.specialUsable(u)) : { ok: false, why: '无必杀技' };
      if (!sp || !us.ok) { UI().toast(SG.esc(us.why || '无法施展')); return null; }
      if (multi) u.spPick = sp.id;
      this.showCard(u); V.setCursor(u);
      await this.specialCutIn(u, sp, ai);
      let res = null;
      try { res = await SP.perform(this, u, target, { cutIn: false, fast: !!ai, special: sp.id }); } catch (e) { console.error(e); }
      for (const x of Mdl.units) V.refresh(x);
      this.updateHud();
      return res;
    }
    // 特写时长：「开」1.1 秒（电脑 / 委任 0.85 秒），「快」0.75 秒；「关」不播。
    // SG.Clash.cutIn 自己会再除以 SG.Clash.speed，这里换算成最终时长，避免「快」时被加速两次。
    async specialCutIn(u, sp, ai) {
      const SP = SG.Specials, C = SG.Clash;
      const quick = !!ai || this.autoPlayer;
      let color = sp.color;
      try { if (typeof SP.uiColor === 'function') color = SP.uiColor(sp); } catch (e) { /* 原色 */ }
      try {
        if (C && typeof C.cutIn === 'function') {
          if (!C.enabled) return;
          const k = Math.max(0.1, +C.speed || 1);
          const dur = k > 1.01 ? 0.75 : quick ? 0.85 : 1.1;
          await C.cutIn({ gen: u.gen, name: sp.name, color, side: u.side, cry: sp.cry, special: sp, speed: 1.1 / (dur * k) });
        } else if (typeof SP.cutIn === 'function') {
          await SP.cutIn({ gen: u.gen, name: sp.name, color, side: u.side, cry: sp.cry, fast: quick });
        }
      } catch (e) { console.error(e); }
    }

    // 单挑：玩家一方参与且未委任时进入格斗画面（SG.DuelGame.perform：应战判定 → 格斗 → Mdl.duelFinish → 溃散）；
    // 电脑对电脑 / 委任时照旧 Mdl.duel() + 单挑对话框。格斗画面出错时退回脚本单挑 + 旧对话框。
    // 敌将向玩家亲自指挥的部队挑战：由玩家决定是否应战（关掉窗口 = 拒绝）
    async askDuel(a, b) {
      const wa = a.gen.war, wb = b.gen.war;
      const odds = wb >= wa + 8 ? '我方武力占优' : wb >= wa - 8 ? '双方旗鼓相当' : '敌将武力占优';
      const info = SG.esc(a.gen.name) + '（武 ' + wa + '）向 ' + SG.esc(b.gen.name) + '（武 ' + wb + '）挑战——' + odds + '。'
        + '<br><span class="sg-muted">落败的一方部队溃散' + (b.commander ? '；' + SG.esc(b.gen.name) + '是主将，落败则此战告负' : '') + '。</span>';
      const r = await UI().choose('敌将挑战', [
        item('应战', '单挑定胜负', true, '胜者士气大振，败者部队溃散。'),
        item('拒绝', '本部士气 −12', true, '不与之战：本部士气下降 12，敌部士气上升 8。'),
      ], info, 560);
      return r === 0;
    }
    async doDuel(a, b) {
      const Mdl = this.M, V = this.V, DG = SG.DuelGame;
      // 第五版：应战只判定一次，格斗画面、速算与配音共用这个结果（此前配音的钩子会把应战规则另掷一遍：拒绝时士气扣两次，台词也可能与结果不符）。
      // 被挑战的是玩家亲自指挥的部队时由玩家决定（必须应战的挑战除外）；委任时按 Mdl.duelCautious 稳妥代答（不掷骰），电脑照旧按规则。
      let answer;
      if (b.side === this.playerSide && !this.autoPlayer && !(Mdl.duelMustAccept && Mdl.duelMustAccept(a, b))) {
        try { answer = await this.askDuel(a, b); } catch (e) { console.error(e); answer = undefined; }
      }
      const accepted = Mdl.duelAccepts(a, b, answer);
      try { if (typeof this.onDuelAnswer === 'function') this.onDuelAnswer(a, b, accepted); } catch (e) { console.error(e); }
      let fight = false;
      try { fight = !!(DG && typeof DG.perform === 'function' && typeof DG.shouldPlay === 'function' && DG.shouldPlay(this, a, b)); } catch (e) { console.error(e); }
      if (fight) {
        try {
          await DG.perform(this, a, b, { accepted });
          for (const x of Mdl.units) V.refresh(x);
          this.updateHud();
          return;
        } catch (e) {
          console.error(e);
          for (const x of Mdl.units) V.refresh(x);
          if (!a.alive || !b.alive || Mdl.result !== 0) {   // 已结算：只补溃散
            for (const x of [a, b]) if (!x.alive && V.isShown(x)) await V.rout(x);
            return;
          }
          UI().toast('单挑画面出错，改为简易单挑', 1.6);
          await this.duelDialog(a, b, this.scriptedDuel(a, b), false);
          return;
        }
      }
      const res = Mdl.duel(a, b, accepted); b.duelForced = false;
      if (!res.accepted) {
        await UI().say(b.gen.name + '：哼，匹夫之勇，不足与战！\n（' + b.gen.name + '拒绝单挑，其部士气下降）\n士气还剩 ' + Math.round(b.morale) + '，降到 0 便不得不应战。', b.gen.name, sideColor(b.side));
        for (const x of Mdl.units) V.refresh(x);
        return;
      }
      await this.duelDialog(a, b, res, true);
    }

    // 格斗画面失败时的后备：第一版的回合制单挑（不再做应战判定），并结算后果
    scriptedDuel(a, b) {
      const Mdl = this.M;
      let hpA = 100, hpB = 100;
      const rounds = [];
      for (let i = 0; i < 30 && hpA > 0 && hpB > 0; i++) {
        const who = SG.Random.value() < a.gen.war / (a.gen.war + b.gen.war) ? 0 : 1;
        const striker = who === 0 ? a : b;
        const dmg = M.roundToInt(SG.Random.rangeInt(6, 16) * (0.6 + striker.gen.war / 120));
        if (who === 0) hpB = Math.max(0, hpB - dmg); else hpA = Math.max(0, hpA - dmg);
        rounds.push({ who, dmg, hpA, hpB });
      }
      return Mdl.duelFinish(a, b, hpA >= hpB, rounds);
    }

    // 旧单挑对话框：按 res.rounds 播放（胜负已由模型结算），最后败者溃散
    async duelDialog(a, b, res, challenge) {
      const Mdl = this.M, V = this.V;
      const winner = res.winner === 0 ? a : b, loser = res.winner === 0 ? b : a;
      // Mdl.duel 已判定胜负（败者 alive = false）；单挑画面播完前保留败者头顶标签，免得提前泄露结果
      const lv = V.vis(loser);
      if (lv) lv.holdLabel = true;
      let modal = null;
      try {
        if (challenge) await UI().say(a.gen.name + '：' + b.gen.name + '，可敢与我一战？', a.gen.name, sideColor(a.side));

        // 单挑画面
        modal = openModal('sg-duel', 980, 420);
        const panel = modal.panel;
        h('div', 'sg-duel-title', '单　挑', panel);
        const arena = h('div', 'sg-duel-arena', null, panel);
        const side = u => {
          const col = h('div', 'sg-duel-side sg-side-' + u.side, null, arena);
          // 头像（v2）：与单挑画面、切入特写同一套肖像；无肖像模块时退回单字徽章
          let pic = null;
          try {
            if (SG.Portrait && typeof SG.Portrait.el === 'function') {
              const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;   // 与 .sg-duel-side .sg-medal（6.5rem）同大
              pic = SG.Portrait.el(u.gen, { size: Math.round(6.5 * rem), color: sideColor(u.side), mood: 'angry', flip: u === b });
            }
          } catch (e) { pic = null; }
          col.appendChild(pic || SG.UI.medal(u.gen.name.substring(0, 1), sideColor(u.side), 130));
          h('div', 'sg-duel-name', SG.esc(u.gen.name) + '<small>武力 ' + u.gen.war + '</small>', col);
          const bar = SG.UI.bar(1, sideColor(u.side));
          col.appendChild(bar);
          return { col, bar };
        };
        const sa = side(a);
        const vs = h('div', 'sg-duel-vs', 'VS', arena);
        const sb = side(b);
        const log = h('div', 'sg-duel-log', '', panel);
        await SG.wait(0.6);
        let round = 0;
        for (const rd of res.rounds) {
          round++;
          sfx('duel');
          setBar(sa.bar, rd.hpA / 100); setBar(sb.bar, rd.hpB / 100);
          const striker = rd.who === 0 ? a : b;
          log.innerHTML = `第 ${round} 合　${SG.esc(striker.gen.name)}一击，造成 ${rd.dmg} 伤害`;
          pulse((rd.who === 0 ? sb : sa).col, 'is-struck');
          pulse(vs, 'is-hit');
          await SG.wait(0.32);
        }
        (res.winner === 0 ? sb : sa).col.style.opacity = '0.55';
        log.innerHTML = `<b>${SG.esc(winner.gen.name)}</b>击败了${SG.esc(loser.gen.name)}！`;
        sfx('win', 0.5);
        await SG.wait(1.4);
      } finally {
        if (modal) modal.close();
        for (const x of Mdl.units) V.refresh(x);
        if (lv) lv.holdLabel = false;          // 单挑结束：标签随溃散动画一起消失
      }
      await V.rout(loser);
    }

    // ---------------------------------------------------------- 第六版：战场事件 --
    // 情报卡的「据守 / 埋伏」一行（守方出城的部队；敌方看不见的伏兵本就不显示）
    roleText(u) {
      if (!u || u.side !== 1 || !u.role || u.role === 'garrison' || !ROLE_NAME[u.role]) return '';
      if (u.hidden && this.playerSide >= 0 && this.playerSide !== 1) return '';
      const dug = SG.BattleModel.dug && SG.BattleModel.dug(u);
      return '　<span class="sg-goldc">' + ROLE_NAME[u.role] + (dug ? '（据险）' : '') + '</span>';
    }
    // 玩家看得见的部队（敌方藏着的伏兵当作空地）
    visibleUnitAt(x, y) {
      const u = this.M.unitAt(x, y);
      if (u && u.hidden && this.playerSide >= 0 && u.side !== this.playerSide) return null;
      return u;
    }
    // 移动：先结算（伏兵、奇遇、劫粮，见 battle-events.js 的 onMove），再按实际走到的路播放，然后演出途中发生的事
    async moveTo(u, t) {
      const Mdl = this.M, V = this.V;
      const path = Mdl.pathTo(u, t);
      const ambushed = [];
      const r = Mdl.move(u, t);
      await V.moveUnit(u, r && r.path ? r.path : path);
      if (!r) return null;
      // 识破的伏兵现身
      for (const h of r.spotted || []) { await V.appear(h, { text: '识破', color: '#9fd3ff', wait: 0.3 }); }
      // 伏兵杀出：现身后逐一演出这一轮伏击
      if (r.ambush && r.ambush.length) {
        sfx('horn', 0.7);
        UI().banner('伏兵四起！', r.ambush.map(x => x.unit.gen.name).join('、') + '部杀出', 1.4);
        for (const x of r.ambush) if (!V.isShown(x.unit)) { ambushed.push(x.unit); await V.appear(x.unit, { text: '伏兵', color: '#ff9a4d', wait: 0.25 }); }
        for (const x of r.ambush) {
          if (!x.res) continue;
          await this.showAttack(x.unit, u, x.beforeA, x.beforeT, x.res);
          if (!u.alive || Mdl.result !== 0) break;
        }
      }
      await this.syncEvents();
      return r;
    }
    // 每一手之后：伏兵现身、贼寇杀到 / 离场、消息、地图标记、顶栏
    async syncEvents() {
      const Mdl = this.M, V = this.V, ev = Mdl.ev;
      if (!ev || !V || V.disposed) return;
      try {
        for (const u of V.syncHidden()) await V.appear(u, { wait: 0.25 });
        // 迟到的贼寇从边缘杀入
        if (ev.arrived.length) {
          const list = ev.arrived.splice(0);
          const lead = list[0];
          if (lead) { SG.Game.rig.focusWorld(V.tile(lead.x, lead.y)); this._aiMovedCam = true; }
          sfx('horn', 0.6);
          for (const u of list) await V.appear(u, { wait: 0.15 });
        }
        // 逃走的贼寇、走远的商队离场
        for (const u of Mdl.units) if (u.left && V.isShown(u)) { V.vis(u).group.visible = false; V.smoke && V.smoke(V.tile(u.x, u.y)); }
        await this.flushNews();
        this.syncMarks();
        this.updateHud();
      } catch (e) { console.error(e); }
    }
    // 消息（battle-events.js 的 news）：逐条提示；本方夺得奇遇宝物时弹窗（宝物图标）
    async flushNews() {
      const ev = this.M.ev;
      if (!ev) return;
      const n0 = this._newsN | 0;
      const list = ev.news.slice(n0);
      this._newsN = ev.news.length;
      for (const n of list) {
        if (n.kind === 'ambush' || n.kind === 'spot') continue;   // 移动时已演出
        if (n.kind === 'posture' && this.playerSide === n.side && !this.autoPlayer) continue;   // 自己的方略不必报
        const mine = this.playerSide >= 0 && n.side === this.playerSide;
        if (n.kind === 'enc' && n.item && mine) { await this.rewardPanel(n); continue; }
        if ((n.kind === 'enc' || n.kind === 'loot') && n.at) {
          try { this.V.floatText(up(this.V.tile(n.at.x, n.at.y), 2.2), n.kind === 'enc' ? '奇遇' : '战利品', '#f3c969', 34); } catch (e) { /* 忽略 */ }
        }
        if (n.kind === 'raid') sfx('horn', 0.5);
        UI().toast(SG.esc(n.text), n.kind === 'enc' || n.kind === 'raid' || n.kind === 'band' ? 3 : 2.2);
      }
    }
    // 夺得奇遇的宝物
    async rewardPanel(n) {
      const it = n.item;
      let icon = '';
      try { if (SG.ItemArt && typeof SG.ItemArt.icon === 'function') { const h = SG.ItemArt.icon(it.id, 72); icon = typeof h === 'string' ? h : (h && h.outerHTML) || ''; } } catch (e) { icon = ''; }
      const rar = { legendary: '传说', epic: '史诗', rare: '珍品', uncommon: '良品' }[it.rarity] || '';
      const encName = { hermit: '隐世豪杰', caravan: '商队', cache: '秘藏', herd: '野马群' }[n.enc] || '奇遇';
      const body = '<div class="sg-reward">' + (icon ? '<div class="sg-reward-icon">' + icon + '</div>' : '') +
        '<div class="sg-reward-text"><div class="sg-reward-name r-' + SG.esc(it.rarity || 'rare') + '">「' + SG.esc(it.name) + '」' + (rar ? '<small>' + rar + '</small>' : '') + '</div>' +
        '<div>' + SG.esc(n.text) + '</div>' + (n.gold ? '<div class="sg-muted">另得金 ' + n.gold + '（入府库）</div>' : '') +
        '<div class="sg-muted">宝物已收入府库，战后可在「宝物」中赐予武将。</div></div></div>';
      sfx('win', 0.5);
      await UI().notice('奇遇 · ' + encName, body, { ok: '收下', width: 620, className: 'sg-reward-dlg' });
    }
    // 地图标记：奇遇（秘藏 / 野马群）、攻方的粮草
    syncMarks() {
      const Mdl = this.M, V = this.V, ev = Mdl.ev;
      if (!ev || !V || typeof V.mark !== 'function') return;
      const enc = ev.enc;
      if (enc && enc.tile && !enc.done) V.mark('enc', enc.tile.x, enc.tile.y, enc.kind === 'herd' ? glyph('马', 'H') : glyph('宝', 'T'), '#c9a227', enc.kind === 'herd' ? '野马群' : '秘藏');
      else V.unmark('enc');
      if (ev.depot && !ev.raided) V.mark('depot', ev.depot.x, ev.depot.y, glyph('粮', 'F'), '#6f8f3a', '攻方粮草');
      else if (ev.depot && ev.raided) V.mark('depot', ev.depot.x, ev.depot.y, glyph('焚', 'X'), '#a3301e', '粮草被劫');
    }
    // 开战：玩家亲自守城时先挑方略；随后斥候回报（观战时只提示守方的方略）
    async openingEvents() {
      const Mdl = this.M, E = SG.BattleEvents, ev = Mdl.ev;
      if (!ev || !E) return;
      if (this.playerSide < 0) {
        if (ev.posture) UI().toast('守方方略：' + ev.posture.name, 2.4);
        return;
      }
      if (this.playerSide === 1 && !this.autoPlayer) await this.postureMenu();
      const lines = E.report(Mdl, this.playerSide);
      if (lines.length) await this.reportPanel(lines);
      this._newsN = ev.news.length;
      await this.syncEvents();
    }
    async postureMenu() {
      const Mdl = this.M, V = this.V, E = SG.BattleEvents, ev = Mdl.ev;
      const opts = E.postureOptions(Mdl);
      if (!opts) return;
      const list = opts.list;
      const rows = list.map(o => {
        const rec = o.id === ev.pick;
        const right = !o.geo ? '<span class="sg-muted">' + SG.esc(o.why) + '</span>' : rec ? '<span class="sg-goldc">军师推荐</span>' : !o.ok ? '<span class="sg-muted">' + SG.esc(o.why) + '（仍可选）</span>' : '';
        return item((rec ? '★ ' : '') + o.name, right, o.geo, SG.esc(E.postureTip(Mdl, o.id)));
      });
      const mine = Mdl.alive(1), foes = Mdl.alive(0);
      const fd = Math.floor(opts.fA);
      const info = `<span>我军 ${sumTroops(mine)} 人 · 敌军约 ${Math.round(sumTroops(foes) / 100) * 100} 人</span>` +
        (fd >= SG.Balance.BattleDays ? `<span class="sg-muted">　敌军粮草充足（期限 ${SG.Balance.BattleDays} 日）</span>` : `<span class="sg-muted">　敌军粮草约可支撑 ${Math.max(1, fd)} 日（期限 ${SG.Balance.BattleDays} 日）</span>`) +
        `<br><span class="sg-muted sg-post-note">主将坐镇本城；其余诸将按方略出城或守门。出城之军折损四成即退回城中。</span>`;
      const r = await UI().choose('守城方略', rows, info, 760);
      const id = r >= 0 && list[r].geo ? list[r].id : ev.pick;
      if (!ev.posture || ev.posture.id !== id || ev.posture.by !== 'player') E.setPosture(Mdl, id);
      for (const u of Mdl.units) V.place(u);
      V.syncHidden();
      for (const u of Mdl.units) V.refresh(u);
      this.syncMarks();
      this.updateHud();
      UI().toast('方略：' + ev.posture.name, 1.6);
    }
    async reportPanel(lines) {
      const ico = { posture: glyph('探', 'S'), hint: glyph('疑', '?'), force: glyph('兵', 'T'), food: glyph('粮', 'F'), band: glyph('贼', 'B'), enc: glyph('奇', '!') };
      const body = '<div class="sg-scout">' + lines.map(l => '<div class="sg-scout-row k-' + l.kind + '"><b data-no-i18n>' + (ico[l.kind] || ico.posture) + '</b><span>' + SG.esc(l.text) + '</span></div>').join('') + '</div>';
      await UI().notice('斥候回报', body, { ok: '出阵', width: 640, className: 'sg-scout-dlg' });
    }

    // ---------------------------------------------------------- 电脑 --
    async aiPhase() {
      const Mdl = this.M, V = this.V, dist = SG.BattleModel.dist;
      await SG.wait(0.3);
      // 第五版：整方规划——每次向模型要全军此刻最好的一手（Mdl.aiNext：哪支部队、走到哪、做什么），演出后再要下一手，
      // 直到行动点用完或没有值得走的。电脑与玩家一样可以先移动再变阵。BattleModel.aiLegacy = true 时走下面第四版的逐个单位次序
      if (!SG.BattleModel.aiLegacy && typeof Mdl.aiNext === 'function') {
        for (let guard = 0; guard < 64 && Mdl.result === 0 && Mdl.ap > 0; guard++) {
          if (this.endTurn && this.playerSide >= 0 && Mdl.side === this.playerSide && !this.autoPlayer) break;
          const plan = Mdl.aiNext();
          if (!plan) break;
          const u = plan.unit;
          SG.Game.rig.focusWorld(V.tile(u.x, u.y));
          this._aiMovedCam = true;
          this.showCard(u); V.setCursor(u);
          if (plan.move) {
            const mv = await this.moveTo(u, plan.move);
            V.setCursor(u);
            if (Mdl.result !== 0) break;
            // 第六版：中伏（行动作废）、溃散，或被伏兵拦在半路
            if (!u.alive || !Mdl.canAct(u) || (mv && mv.stopped)) { if (u.alive && Mdl.canAct(u)) Mdl.spend(u); this.updateHud(); await SG.wait(0.2); continue; }
          }
          if (plan.kind === 'attack') await this.doAttack(u, plan.target);
          else if (plan.kind === 'tactic') await this.doTactic(u, plan.tactic, plan.target);
          else if (plan.kind === 'duel') await this.doDuel(u, plan.target);
          else if (plan.kind === 'special' && this.specialsOn()) await this.doSpecial(u, plan.target, true, plan.special ? plan.special.id : undefined);
          else if (plan.kind === 'formation') {
            Mdl.changeFormation(u, plan.formation);
            V.floatText(up(V.tile(u.x, u.y), 1.8), SG.Defs.formations[plan.formation].name + '之阵', GOLD, 34);
            sfx('horn', 0.4);
          }
          Mdl.spend(u);
          this.updateHud();
          await this.syncEvents();
          await SG.wait(0.2);
        }
        V.setCursor(null); this.showCard(null);
        return;
      }
      const enemyDist = u => {
        const es = Mdl.units.filter(o => o.alive && o.side !== Mdl.side && !o.hidden);
        if (es.length === 0) return 99;
        let m = Infinity;
        for (const e of es) m = Math.min(m, dist(e, u));
        return m;
      };
      // OrderBy(主将 ? 1 : 0).ThenBy(与最近敌军的距离)，稳定排序
      const order = Mdl.alive(Mdl.side).filter(u => Mdl.canAct(u))
        .map((u, i) => ({ u, k1: u.commander ? 1 : 0, k2: enemyDist(u), i }))
        .sort((p, q) => (p.k1 - q.k1) || (p.k2 - q.k2) || (p.i - q.i))
        .map(o => o.u);
      for (const u of order) {
        if (Mdl.result !== 0 || Mdl.ap <= 0) break;
        if (!Mdl.canAct(u)) continue;
        if (this.endTurn && this.playerSide >= 0 && Mdl.side === this.playerSide && !this.autoPlayer) break;
        const plan = Mdl.planFor(u);
        SG.Game.rig.focusWorld(V.tile(u.x, u.y));
        this._aiMovedCam = true;
        this.showCard(u); V.setCursor(u);
        if (plan.move) {
          const mv = await this.moveTo(u, plan.move);
          V.setCursor(u);
          if (Mdl.result !== 0) break;
          if (!u.alive || !Mdl.canAct(u) || (mv && mv.stopped)) { if (u.alive && Mdl.canAct(u)) Mdl.spend(u); continue; }
        }
        const act = Mdl.planAction(u);
        if (act.kind === 'attack') await this.doAttack(u, act.target);
        else if (act.kind === 'tactic') await this.doTactic(u, act.tactic, act.target);
        else if (act.kind === 'duel') await this.doDuel(u, act.target);
        else if (act.kind === 'special' && this.specialsOn()) {
          const res = await this.doSpecial(u, act.target, true, act.special ? act.special.id : undefined);
          if (res && res.refreshed) for (const x of res.refreshed) order.push(x);   // 疾行：再动的友军排到队尾（canAct 防止重复行动）
        }
        Mdl.spend(u);
        this.updateHud();
        await SG.wait(0.2);
      }
      V.setCursor(null); this.showCard(null);
    }
  }

  BattleController.sideColor = sideColor;
  BattleController.cultureOfFoe = cultureOfFoe;     // 测试用：战斗音乐的地域
  BattleController.current = null;
  SG.BattleController = BattleController;
})();
