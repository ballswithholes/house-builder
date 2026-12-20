'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 单挑模式（第七版）· 格斗内核（SG.Fight）

   玩家：要一套有深度的格斗——判定框、出招帧数、连段、浮空追击、平衡都按一款成熟的街机格斗来做；
   武力管刀枪的攻防，智力管术法（远程）的攻防，兵器、甲胄、宝物也算进去。先只在独立的「单挑模式」里用四名武将，
   游戏里原有的单挑不动。

   本文件只有规则（固定 60 帧 / 秒，Node 可测，不碰 DOM / three.js）：
     · 每一招按帧：起手 s、判定 a、收招 r；判定框 / 受击框以人物脚下为原点（x 朝前、y 朝上，米），逐帧可变；
       出招时受击框随兵器前伸（挥空会被打到手）；无敌（打击 / 飞行物 / 投技）与霸体按帧给。
     · 命中：定格（hitstop）、受击硬直 / 防御硬直（帧）、推开；被打在起手中 = 反击（硬直与伤害略增）。
     · 取消：普通技在命中 / 被挡后的取消窗口内接必杀技，必杀技可接超必杀（花一格气）；轻攻击可自连（chain）。
     · 浮空：挑空的招把对手打上天，空中每挨一击加「浮空点」，一招只在对手的浮空点不超过它的上限时打得到（追击有限，不能无限连）；
       落地倒地，起身有几帧无敌。空中被打到的（没有挑空）落地站起（不倒地）。
     · 防御：按住后方 = 站防（挡中段、上段），按住后下 = 蹲防（挡中段、下段）；跳攻、中段技（上段）蹲防挡不住，下段站防挡不住。
       必杀技被挡削血（1/8），超必杀削血 1/5。防御值打空 = 破防硬直。
     · 投技：贴身 前 / 后 + 重，对手在地面且不在硬直中；对手同时按 前 / 后 + 重 拆投。命令投（许褚）不能拆、不能防。
     · 移动：走、跑（双击前）、后跳步（双击后，起手无敌）、大跳 / 小跳（轻点上）、翻滚（轻 + 中：前 / 后翻，打击与飞行物无敌，可被投）、
       防御中翻滚 / 防御中反击（花一格气）。
     · 气：命中、被打、被挡都攒，至多三格；超必杀花一格。
     · 回合：三局两胜，每局 60 秒；时间到按剩余体力的比例。
     · 伤害：基础 × 攻方系数 × 守方系数 × 连段递减。刀枪：攻 = 武力、守 = 武力；术法：攻 = 智力、守 = 智力；
       弓箭（兵器的远程）攻守取武力、智力之半。攻方系数 0.8 + 能力 / 250（武力 100 → 1.20），守方系数 1.15 − 能力 / 400
       （100 → 0.90）：能力差一截的两人，伤害差约三成，各人都打得赢。装备：兵器的伤害加成（羽扇、杖这类法器也加术法，其余只加一半）、
       甲胄与宝物的体力（每点 +10）、格挡（削血减少），都在单挑预算之内（SG.DuelGame.duelModsOf）。
   输入：每帧一个方向（数字键盘记法，相对朝向：6 前、4 后、2 下、8 上……）与三个攻击键 L（轻）M（中）H（重）的按下 / 按住，
   另有简易键 S1 / S2 / S3（一键放出第一、二式必杀与超必杀，学招用）。指令判定宽松：236 的每一步相隔至多 10 帧，键在最后一步后 8 帧内。

   公开接口
     SG.Fight.Sim(charA, charB, opts) → sim   charX = SG.FightChars 的角色定义；opts { genA, genB, modsA, modsB, rounds: 2, time: 60, seed }
       sim.step(inA, inB)      推进一帧（inX = { dir, L, M, H, S1, S2, S3, hL, hM, hH }：按下（本帧新按）与 hX 按住）
       sim.f[0|1]              武将：x, y, face, state, mv（当前招）, mf（招内帧）, hp, hpMax, gauge, combo, …
       sim.projs · sim.events（本帧产生的事件，下一帧清空）· sim.round · sim.wins · sim.timer · sim.result
     SG.Fight.AI(sim, idx, opts) → ai           ai.input() → 本帧的输入（电脑，按角色的打法；opts.level 0–1）
     SG.Fight.motion(hist, seq)                  指令判定（测试用）
     SG.Fight.CONST · SG.Fight.damage(base, atk, def)
   ========================================================================== */
(function () {
  const ROOT = typeof window !== 'undefined' ? window : globalThis;
  const SG = (ROOT.SG = ROOT.SG || {});
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // ================================================================ 常数 --
  const C = {
    FPS: 60, HALF: 6.2, WALL: 5.85, BODY: 0.36,
    GRAV: 0.0078, JUMP_V: 0.152, HOP_V: 0.118, JUMP_X: 0.046, HOP_X: 0.052, JUMP_SQUAT: 4, LAND: 4, HOP_TAP: 5,
    WALK_F: 0.038, WALK_B: 0.031, RUN: 0.092, BACKDASH: { f: 20, d: 1.7, inv: [1, 9] },
    ROLL: { f: 26, d: 2.3, inv: [1, 20] }, GC_COST: 1000,
    HP: 1000, GAUGE_MAX: 3000, STOCK: 1000,
    THROW_R: 0.95, THROW_TECH: 9, THROW_INV: 7, WAKE: 26, WAKE_INV: 26, KD_FALL_VY: 0.06,
    JUG_MAX: 6, SCALE: [1, 1, 0.92, 0.84, 0.76, 0.68, 0.6, 0.54, 0.5],
    CANCEL: false,   // 第七版：招与招之间不再取消（每一招都做完整个动作）；连段靠目押（见 js/fight-chars.js 的 LINK）
    COUNTER_HS: 4, COUNTER_DMG: 1.15, GUARD_MAX: 100, GUARD_REGEN: 0.35, CRUSH: 40,
    PUSH_DECAY: 0.82, CHIP_SP: 0.125, CHIP_SU: 0.2, TIME: 60, ROUNDS: 2,
    MOTION_GAP: 10, MOTION_END: 8, BUF: 6,
  };

  // ================================================================ 伤害 --
  // 攻方系数 0.8 + 能力 / 250，守方系数 1.15 − 能力 / 400（见文件头）
  function damage(base, atk, def) { return base * (0.8 + clamp(atk, 1, 120) / 250) * (1.15 - clamp(def, 1, 120) / 400); }

  // ================================================================ 指令 --
  // 方向（数字键盘，相对朝向）的宽松匹配：2 含 1 / 3，6 含 3 / 9，4 含 1 / 7，8 含 7 / 9
  const LOOSE = { 1: [1], 2: [1, 2, 3], 3: [3], 4: [1, 4, 7], 5: [5], 6: [3, 6, 9], 7: [7], 8: [7, 8, 9], 9: [9] };
  // hist：最近若干帧的方向（末尾最新）；seq：如 '236'、'623'、'214'、'41236'、'236236'。最后一步须在末尾 MOTION_END 帧内
  // 相邻两步须是「换了方向」：同一个方向按住不放不算两步（按住 ↘ 不会变成 ↓↘→），中间松开过（如 ↓ · ↓）才算
  function motion(hist, seq) {
    const n = hist.length;
    let k = seq.length - 1, last = -1, lastV = 0, broke = false;
    for (let i = n - 1; i >= 0 && k >= 0; i--) {
      const v = hist[i];
      if (last < 0 && n - 1 - i > C.MOTION_END) return false;
      if (last >= 0 && last - i > C.MOTION_GAP) return false;
      if (LOOSE[seq[k]].indexOf(v) >= 0 && (last < 0 || v !== lastV || broke)) { last = i; lastV = v; broke = false; k--; continue; }
      if (last >= 0 && v !== lastV) broke = true;
    }
    return k < 0;
  }

  // ================================================================ 招式 --
  // 招式定义（SG.FightChars 里用 move() 建）：见文件末尾的 normalize
  function totalOf(m) { return m.s + m.a + m.r; }

  // ================================================================ 武将 --
  class F {
    constructor(sim, idx, ch, gen, mods) {
      this.sim = sim; this.idx = idx; this.ch = ch; this.gen = gen || { name: ch.name, war: ch.war, intel: ch.intel };
      const dm = mods || {};
      this.war = clamp(dm.war != null ? dm.war : (gen && gen.war != null ? +gen.war : ch.war), 1, 120);
      this.intel = clamp(gen && gen.intel != null ? +gen.intel : ch.intel, 1, 120);
      const caster = /^(fan|staff|vajra)$/.test(String(dm.weaponKey || ''));
      this.physK = 1 + (dm.dmg || 0) / 100;
      this.magK = 1 + (dm.dmg || 0) / 100 * (caster || ch.caster ? 1 : 0.5);
      this.chipRed = clamp((dm.guard || 0) / 100, 0, 0.3);
      this.hpMax = Math.round(C.HP * (ch.hpK || 1)) + Math.round((dm.hp || 0) * 10);   // 体力：魁梧的人挨得起（角色的 hpK）+ 装备
      this.size = ch.size || 1;
      this.hist = [];
      this.gauge = 0;
      this.reset(idx === 0 ? -2.0 : 2.0);
    }
    reset(x) {
      this.x = x; this.y = 0; this.vx = 0; this.vy = 0; this.face = x < 0 ? 1 : -1;
      this.hp = this.hpMax; this.state = 'stand'; this.sf = 0; this.mv = null; this.mf = 0; this.hitIds = new Set();
      this.stun = 0; this.push = 0; this.jug = 0; this.air = false; this.kd = false; this.combo = 0; this.comboDmg = 0; this.scaleN = 0;
      this.guardPts = C.GUARD_MAX; this.throwInv = 0; this.wakeInv = 0; this.moveHit = false; this.moveBlocked = false; this.moveWhiff = false;
      this.projOut = 0; this.techUntil = -1; this.landLag = 0; this.counterable = false; this.armorUsed = 0; this.ko = false; this.chain = 0;
      this.hist.length = 0; this.inp = null; this.buf = { L: -99, M: -99, H: -99 }; this.lastF = -99; this.lastB = -99; this.runOn = false;
      this.stats = this.stats || { hits: 0, blocked: 0, specials: 0, supers: 0, throws: 0, techs: 0, maxCombo: 0, juggles: 0, projHits: 0, counters: 0, rolls: 0, dmg: 0 };
    }
    get grounded() { return this.y <= 0 && !this.air; }
    get actionable() { return (this.state === 'stand' || this.state === 'crouch' || this.state === 'walk' || this.state === 'run' || this.state === 'land') && !(this.state === 'land' && this.landLag > 0); }
    get airActionable() { return this.state === 'jump' && !this.mv; }
    get inMove() { return this.state === 'move' || (this.state === 'jump' && !!this.mv); }
    // 当前招的阶段
    phase() {
      const m = this.mv; if (!m) return '';
      return this.mf < m.s ? 'startup' : this.mf < m.s + m.a ? 'active' : 'recovery';
    }
    // 受击框（世界坐标的若干矩形 [x0, y0, x1, y1]）
    hurtboxes(out) {
      out.length = 0;
      const k = this.size, st = this.state, m = this.mv;
      if (st === 'down' || st === 'ko') return out;
      let b;
      if (st === 'launch' || st === 'jump' || st === 'fall') b = [-0.28 * k, this.y + 0.15, 0.28 * k, this.y + 1.6 * k];
      else if (this.crouching()) b = [-0.36 * k, 0, 0.36 * k, 1.08 * k];
      else if (st === 'roll') b = [-0.4 * k, 0, 0.4 * k, 0.9 * k];
      else b = [-0.3 * k, this.y, 0.3 * k, this.y + 1.76 * k];
      out.push(this.world(b));
      // 出招：兵器前伸，受击框也跟着伸出（判定开始到收招结束，伸出判定的 60%）
      if (m && m.hits && this.mf >= m.s && this.mf < m.s + m.a + Math.round(m.r * 0.7)) {
        for (const h of m.hits) if (!h.proj && !h.grab && h.box[2] > 0.5) out.push(this.world([0.2, h.box[1], 0.2 + (h.box[2] - 0.2) * (m.hurtK != null ? m.hurtK : 0.6), h.box[3]]));
      }
      return out;
    }
    crouching() { return this.state === 'crouch' || (this.state === 'guard' && this.guardLow) || (this.state === 'move' && this.mv && this.mv.crouch) || (this.state === 'hit' && this.hitLow); }
    world(b) {
      const f = this.face;
      const xa = this.x + b[0] * f, xb = this.x + b[2] * f;
      return [Math.min(xa, xb), b[1] + (b === this ? 0 : 0), Math.max(xa, xb), b[3]];
    }
    // 无敌：'strike' | 'proj' | 'throw'
    inv(kind) {
      const st = this.state, m = this.mv;
      if (st === 'ko' || st === 'down') return true;
      if (this.wakeInv > 0) return true;
      if (kind === 'throw') {
        if (this.throwInv > 0 || !this.grounded || st === 'hit' || st === 'guard' || st === 'launch' || st === 'fall' || st === 'thrown' || st === 'throw') return true;
      }
      if (st === 'roll') { const R = C.ROLL.inv; return kind !== 'throw' && this.sf >= R[0] && this.sf <= R[1]; }
      if (st === 'backdash') { const R = C.BACKDASH.inv; return kind !== 'throw' && this.sf >= R[0] && this.sf <= R[1]; }
      if (m && m.inv && m.inv[kind]) { const R = m.inv[kind]; return this.mf >= R[0] && this.mf <= R[1]; }
      return false;
    }
  }

  // ================================================================ 对战 --
  class Sim {
    constructor(chA, chB, opts) {
      opts = opts || {};
      this.opts = opts;
      // 指令长的先认（↓↘→↓↘→ 的末尾也是 ↓↘→；→↘↓↙← 的末尾也是 ↓↙←）：超必杀在前，同类按指令长短
      for (const ch of [chA, chB]) if (!ch._order) ch._order = ch.specials.slice().sort((x, y) => (y.super - x.super) || ((y.cmd || '').length - (x.cmd || '').length));
      this.f = [new F(this, 0, chA, opts.genA, opts.modsA), new F(this, 1, chB, opts.genB, opts.modsB)];
      this.projs = []; this.events = []; this.frame = 0; this.hitstop = 0; this.flash = 0; this.pid = 0;
      this.roundsToWin = opts.rounds || C.ROUNDS; this.wins = [0, 0]; this.round = 1; this.timeLimit = (opts.time || C.TIME) * C.FPS;
      this.result = null; this.roundOver = null; this.introF = opts.intro != null ? opts.intro : 60; this.endF = 0;
      this.timer = this.timeLimit; this.log = [];
      this._hb = [[], []]; this._box = [];
    }
    other(f) { return this.f[1 - f.idx]; }
    emit(e) { e.frame = this.frame; this.events.push(e); }
    newRound() {
      this.round++;
      this.f[0].reset(-2.0); this.f[1].reset(2.0);
      this.projs.length = 0; this.timer = this.timeLimit; this.roundOver = null; this.introF = 50; this.endF = 0;
      this.emit({ type: 'round', round: this.round });
    }

    // ---------------------------------------------------------- 一帧 --
    step(inA, inB) {
      this.events.length = 0;
      this.frame++;
      const [a, b] = this.f;
      const ins = [inA || {}, inB || {}];
      if (this.result) return;
      for (const f of this.f) this.readInput(f, ins[f.idx]);
      if (this.introF > 0) { this.introF--; if (this.introF === 0) this.emit({ type: 'fight', round: this.round }); return; }
      if (this.roundOver) { this.endRoundTick(); return; }
      if (this.hitstop > 0) { this.hitstop--; return; }
      if (this.flash > 0) { this.flash--; this.tickFlash(); return; }
      for (const f of this.f) this.think(f);
      for (const f of this.f) this.advance(f);
      this.physics();
      this.collide();
      this.projectiles();
      for (const f of this.f) { if (f.throwInv > 0) f.throwInv--; if (f.wakeInv > 0) f.wakeInv--; if (f.guardPts < C.GUARD_MAX && f.state !== 'guard') f.guardPts = Math.min(C.GUARD_MAX, f.guardPts + C.GUARD_REGEN); }
      if (this.timer > 0) this.timer--;
      this.checkEnd();
    }

    // ---------------------------------------------------------- 输入 --
    readInput(f, inp) {
      const d = inp.dir || 5;
      // 方向按朝向换算：传入的是「绝对」方向（4 = 画面左、6 = 画面右），转成相对（6 = 朝向前方）
      const rel = f.face > 0 ? d : (d % 3 === 1 ? d + 2 : d % 3 === 0 ? d - 2 : d);
      f.hist.push(rel); if (f.hist.length > 40) f.hist.shift();
      f.inp = { dir: rel, L: !!inp.L, M: !!inp.M, H: !!inp.H, S1: !!inp.S1, S2: !!inp.S2, S3: !!inp.S3, hL: !!inp.hL, hM: !!inp.hM, hH: !!inp.hH };
      for (const k of ['L', 'M', 'H']) if (inp[k]) f.buf[k] = this.frame;
      // 双击前 / 后（跑 / 后跳步）
      const prev = f.hist.length > 1 ? f.hist[f.hist.length - 2] : 5;
      if (rel === 6 && prev !== 6 && prev !== 3 && prev !== 9) { f.dash = this.frame - f.lastF <= 12 ? 1 : 0; f.lastF = this.frame; } else if (rel !== 6) f.dash = f.dash === 1 && rel === 6 ? 1 : 0;
      if (rel === 4 && prev !== 4 && prev !== 1 && prev !== 7) { if (this.frame - f.lastB <= 12) f.dash = -1; f.lastB = this.frame; }
    }
    pressed(f, k) { return this.frame - f.buf[k] <= C.BUF; }
    consume(f, k) { f.buf[k] = -99; }
    anyPressed(f) { return this.pressed(f, 'L') ? 'L' : this.pressed(f, 'M') ? 'M' : this.pressed(f, 'H') ? 'H' : ''; }

    // ---------------------------------------------------------- 决定 --
    think(f) {
      const o = this.other(f), I = f.inp, ch = f.ch;
      if (f.state === 'ko' || this.roundOver) return;
      // 防御中：翻滚 / 反击（花一格气）
      if (f.state === 'guard' && f.gauge >= C.GC_COST) {
        if (I.L && I.M || (this.pressed(f, 'L') && this.pressed(f, 'M'))) { f.gauge -= C.GC_COST; this.consume(f, 'L'); this.consume(f, 'M'); this.startRoll(f, I.dir === 4 || I.dir === 1 || I.dir === 7 ? -1 : 1, true); return; }
        if (this.pressed(f, 'M') && this.pressed(f, 'H') && ch.moves.gcStrike) { f.gauge -= C.GC_COST; this.consume(f, 'M'); this.consume(f, 'H'); this.startMove(f, ch.moves.gcStrike); this.emit({ type: 'gc', who: f.idx }); return; }
      }
      // 出招中：取消
      if (f.state === 'move' && f.mv) { this.tryCancel(f); return; }
      if (f.state === 'jump') { if (!f.mv) this.tryAir(f); return; }
      if (!f.actionable) return;
      if (this.trySpecial(f, false)) return;
      // 投技：贴身 前 / 后 + 重
      if (this.pressed(f, 'H') && (I.dir === 6 || I.dir === 4) && Math.abs(o.x - f.x) <= C.THROW_R * (f.size + o.size) / 2 + 0.1 && o.grounded && !o.inv('throw') && ch.moves.throw) {
        this.consume(f, 'H'); this.startThrow(f, o, I.dir === 4); return;
      }
      // 翻滚：轻 + 中
      if (this.pressed(f, 'L') && this.pressed(f, 'M')) { this.consume(f, 'L'); this.consume(f, 'M'); this.startRoll(f, I.dir === 4 || I.dir === 1 || I.dir === 7 ? -1 : 1, false); return; }
      // 普通技（站 / 蹲；6 + 键的特殊技）
      const k = this.anyPressed(f);
      if (k) {
        const low = I.dir === 1 || I.dir === 2 || I.dir === 3;
        const m = (I.dir === 6 && ch.moves['6' + k]) || (low ? ch.moves['2' + k] : null) || ch.moves['5' + k];
        if (m) { this.consume(f, k); this.startMove(f, m); return; }
      }
      // 跳（小跳：轻点）
      if (I.dir === 7 || I.dir === 8 || I.dir === 9) {
        if (f.state !== 'jumpsquat') { f.state = 'jumpsquat'; f.sf = 0; f.jdir = I.dir === 9 ? 1 : I.dir === 7 ? -1 : 0; f.hop = false; f.jRun = f.state === 'run'; }
        return;
      }
      // 跑 / 后跳步
      if (f.dash === -1 && f.grounded) { f.dash = 0; f.state = 'backdash'; f.sf = 0; this.emit({ type: 'backdash', who: f.idx }); return; }
      if (I.dir === 6 && (f.dash === 1 || f.state === 'run')) { f.state = 'run'; return; }
      if (I.dir === 1 || I.dir === 2 || I.dir === 3) { if (f.state !== 'crouch') { f.state = 'crouch'; f.sf = 0; } return; }
      if (I.dir === 6 || I.dir === 4) { if (f.state !== 'walk') { f.state = 'walk'; f.sf = 0; } return; }
      if (f.state !== 'stand') { f.state = 'stand'; f.sf = 0; }
    }
    // 必杀技 / 超必杀（指令或简易键）。cancel：取消时只认必杀 / 超必杀
    trySpecial(f, cancel, superOnly) {
      const ch = f.ch, I = f.inp, air = f.state === 'jump';
      for (const sp of ch._order || ch.specials) {
        if (!!sp.air !== air) continue;
        if (superOnly && !sp.super) continue;
        if (sp.super && f.gauge < (sp.cost || C.STOCK)) continue;
        if (sp.proj && f.projOut > 0) continue;            // 一次只能有一发自己的飞行物
        let btn = '';
        if (sp.key && I[sp.key]) btn = sp.btns[sp.btns.length - 1];
        else if (sp.cmd) {
          for (const k of sp.btns) if (this.pressed(f, k)) { btn = k; break; }
          if (!btn || !motion(f.hist, sp.cmd)) btn = '';
        }
        if (!btn) continue;
        const m = sp.ver[btn] || sp.ver[sp.btns[0]];
        this.consume(f, btn);
        if (sp.super) { f.gauge -= sp.cost || C.STOCK; f.stats.supers++; this.flash = 30; this.emit({ type: 'super', who: f.idx, name: sp.name, id: sp.id }); }
        else { f.stats.specials++; f.gauge = Math.min(C.GAUGE_MAX, f.gauge + 15); this.emit({ type: 'special', who: f.idx, name: sp.name, id: sp.id }); }
        if (cancel) this.emit({ type: 'cancel', who: f.idx, from: f.mv && f.mv.id, to: m.id });
        this.startMove(f, m, air);
        return true;
      }
      return false;
    }
    tryCancel(f) {
      const m = f.mv;
      if (!C.CANCEL || !m || !m.cancel || f.mf < m.s) return;
      const conf = f.moveHit || f.moveBlocked;
      if (!conf || f.mf > m.s + m.a + (m.cWin != null ? m.cWin : 8)) return;
      if (m.cancel === 'su') { this.trySpecial(f, true, true); return; }
      if (this.trySpecial(f, true)) return;
      // 轻攻击自连（chain）：命中 / 被挡后再按轻
      if (m.chain && f.chain < 3) {
        const k = this.anyPressed(f);
        if (k === 'L') {
          const I = f.inp, low = I.dir === 1 || I.dir === 2 || I.dir === 3;
          const n = (low ? f.ch.moves['2L'] : f.ch.moves['5L']);
          if (n) { this.consume(f, 'L'); f.chain++; this.startMove(f, n, false, true); }
        }
      }
    }
    tryAir(f) {
      if (this.trySpecial(f, false)) return;
      const k = this.anyPressed(f);
      if (k && f.ch.moves['j' + k] && !f.airUsed) { this.consume(f, k); f.airUsed = true; this.startMove(f, f.ch.moves['j' + k], true); }
    }
    startMove(f, m, air, keepChain) {
      f.mv = m; f.mf = 0; f.hitIds.clear(); f.moveHit = false; f.moveBlocked = false; f.moveWhiff = false; f.armorUsed = 0; f.projDone = false;
      if (!keepChain) f.chain = 0;
      if (!air) { f.state = 'move'; f.vx = m.keepVel ? f.vx : 0; }
      if (m.selfJump) { f.vy = m.selfJump; f.air = true; }
      if (m.buff) { f.buff = { k: m.buff.k, until: this.frame + m.buff.frames, armor: m.buff.armor || 0 }; this.emit({ type: 'buff', who: f.idx }); }
      this.emit({ type: 'move', who: f.idx, id: m.id, kind: m.kind });
    }
    startRoll(f, dir, gc) { f.state = 'roll'; f.sf = 0; f.rollDir = dir; f.stats.rolls++; f.mv = null; this.emit({ type: 'roll', who: f.idx, gc: !!gc }); }
    startThrow(f, o, back) {
      // 对方同时按 前 / 后 + 重：拆投
      f.state = 'throw'; f.sf = 0; f.mv = f.ch.moves.throw; f.mf = 0; f.throwBack = back;
      o.techUntil = this.frame + C.THROW_TECH; o.techBy = f;
      f.stats.throws++;
      this.emit({ type: 'throwStart', who: f.idx });
    }

    // ---------------------------------------------------------- 推进 --
    advance(f) {
      const o = this.other(f);
      f.sf++;
      switch (f.state) {
        case 'stand': case 'crouch': f.vx = 0; this.faceTo(f, o); break;
        case 'walk': {
          this.faceTo(f, o);
          const back = f.inp.dir === 4;
          // 后退时对手出招 / 飞行物来袭：举防（不再后退）
          if (back && this.threat(f, o)) { f.vx = 0; f.guardPose = true; }
          else { f.guardPose = false; f.vx = (back ? -C.WALK_B : C.WALK_F) * f.face * (f.ch.walkK || 1); }
          break;
        }
        case 'run': f.vx = C.RUN * f.face * (f.ch.runK || 1); if (f.inp.dir !== 6) { f.state = 'stand'; f.vx = 0; } break;
        case 'backdash': {
          const B = C.BACKDASH;
          f.vx = -f.face * B.d / B.f * (f.sf < B.f * 0.7 ? 1.25 : 0.4);
          f.y = Math.sin(Math.PI * Math.min(1, f.sf / B.f)) * 0.18;
          if (f.sf >= B.f) { f.state = 'stand'; f.y = 0; f.vx = 0; }
          break;
        }
        case 'jumpsquat': {
          if (f.inp.dir !== 7 && f.inp.dir !== 8 && f.inp.dir !== 9 && f.sf <= C.HOP_TAP) f.hop = true;
          if (f.sf >= C.JUMP_SQUAT) {
            const hop = f.hop;
            f.state = 'jump'; f.sf = 0; f.air = true; f.airUsed = false; f.mv = null;
            f.vy = hop ? C.HOP_V : C.JUMP_V;
            f.vx = f.jdir * f.face * (hop ? C.HOP_X : C.JUMP_X) * (f.jRun ? 1.3 : 1);
            this.emit({ type: 'jump', who: f.idx, hop });
          }
          break;
        }
        case 'roll': {
          const R = C.ROLL;
          f.vx = f.rollDir * f.face * R.d / R.f * (f.sf < R.f * 0.8 ? 1.2 : 0.2);
          if (f.sf >= R.f) { f.state = 'stand'; f.vx = 0; this.faceTo(f, o); }
          break;
        }
        case 'move': case 'jump': {
          if (f.mv) this.moveTick(f, o);
          break;
        }
        case 'throw': {
          const m = f.mv;
          if (f.sf === 2) {
            // 拆投：对手在窗口内按了 前 / 后 + 重
            if (o.techUntil >= this.frame - C.THROW_TECH && o.inp && o.inp.H && (o.inp.dir === 4 || o.inp.dir === 6) && !m.noTech) {
              f.state = 'stand'; f.mv = null; o.state = 'stand';
              f.push = -0.12 * f.face; o.push = 0.12 * f.face; f.stats.techs++;
              this.emit({ type: 'tech', who: o.idx });
              break;
            }
            this.landThrow(f, o, m);
          }
          if (f.sf >= (m ? m.r + 10 : 30)) { f.state = 'stand'; f.mv = null; }
          break;
        }
        case 'thrown': break;
        case 'hit': case 'guard': {
          if (--f.stun <= 0) { f.state = f.state === 'guard' && f.guardLow ? 'crouch' : 'stand'; f.combo = 0; f.scaleN = 0; f.jug = 0; if (o.combo) o.combo = 0; }
          break;
        }
        case 'launch': case 'fall': break;
        case 'down': {
          if (f.sf >= C.WAKE) { f.state = 'stand'; f.wakeInv = 4; f.kd = false; f.combo = 0; f.scaleN = 0; f.jug = 0; this.emit({ type: 'wake', who: f.idx }); }
          break;
        }
        case 'land': if (f.landLag > 0) f.landLag--; else { f.state = 'stand'; } f.vx = 0; break;
        default: break;
      }
    }
    faceTo(f, o) { const s = o.x >= f.x ? 1 : -1; if (s !== f.face && f.grounded) f.face = s; }
    // 是否有威胁（后退自动举防的依据）：对手出招在起手 / 判定中且距离够近，或飞行物飞来
    threat(f, o) {
      if (o.mv && (o.state === 'move' || o.state === 'jump') && o.phase() !== 'recovery' && Math.abs(o.x - f.x) < 2.8) return true;
      for (const p of this.projs) if (p.owner !== f.idx && Math.abs(p.x - f.x) < 3.2 && Math.sign(f.x - p.x) === Math.sign(p.vx)) return true;
      return false;
    }
    moveTick(f, o) {
      const m = f.mv;
      f.mf++;
      // 自身位移（按帧段）
      if (m.motion) for (const seg of m.motion) if (f.mf >= seg[0] && f.mf <= seg[1]) {
        if (seg[2] != null) f.vx = seg[2] * f.face;
        if (seg[3] != null && f.mf === seg[0]) { f.vy = seg[3]; f.air = true; }
      }
      // 飞行物
      if (m.proj && !f.projDone && f.mf >= m.s) { f.projDone = true; this.spawnProj(f, o, m.proj, m); }
      // 落地即止的空中招
      if (f.state === 'jump' && f.y <= 0 && f.vy <= 0 && f.mf > 2) { this.land(f); return; }
      const total = m.s + m.a + m.r;
      if (f.mf >= total) {
        if (f.state === 'move') {
          if (f.air || f.y > 0) { f.mv = null; f.state = 'jump'; f.airUsed = true; }
          else { f.mv = null; f.state = m.crouch ? 'crouch' : 'stand'; f.vx = 0; if (!f.moveHit && !f.moveBlocked && m.hits && m.hits.length) f.stats.whiffs = (f.stats.whiffs || 0) + 1; }
        } else f.mv = null;
      }
    }
    land(f) {
      const wasMove = !!f.mv;
      f.y = 0; f.vy = 0; f.air = false; f.vx = 0;
      f.state = 'land'; f.landLag = wasMove ? (f.mv.landLag != null ? f.mv.landLag : /^j/.test(f.mv.id || '') ? 3 : 6) : C.LAND; f.mv = null; f.sf = 0;
      // 落地当场转身面向对手（跳过对手头顶后从另一边落下）
      this.faceTo(f, this.other(f));
      this.emit({ type: 'land', who: f.idx });
    }

    // ---------------------------------------------------------- 物理 --
    physics() {
      // 推挤盒：记下这一帧移动前两人的左右关系与重叠量
      const [a, b] = this.f;
      const minD = C.BODY * (a.size + b.size);
      const side0 = Math.sign(b.x - a.x) || (a.face > 0 ? 1 : -1), over0 = minD - Math.abs(b.x - a.x);
      for (const f of this.f) {
        if (f.state === 'thrown') continue;
        const airborne = f.air || f.y > 0;
        if (airborne) {
          f.vy -= C.GRAV * (f.state === 'launch' ? 0.92 : 1);
          f.y += f.vy;
          if (f.y <= 0 && f.vy <= 0) {
            f.y = 0;
            if (f.state === 'launch') {
              if (f.kd) { f.state = 'down'; f.sf = 0; f.air = false; f.vy = 0; f.vx = 0; f.jug = 0; this.emit({ type: 'down', who: f.idx }); }
              else { f.air = false; f.vy = 0; f.vx = 0; f.state = 'land'; f.landLag = 8; f.jug = 0; f.combo = 0; f.scaleN = 0; }
            } else if (f.state === 'jump' && !f.mv) this.land(f);
            else if (f.state === 'move' && f.air) this.land(f);   // 空中招落地即收（跳攻落地只有几帧硬直）
          }
        }
        f.x += f.vx + f.push;
        f.push *= C.PUSH_DECAY; if (Math.abs(f.push) < 0.002) f.push = 0;
      }
      // 推挤（地面）：走 / 冲进对方时当场挡住（不能穿身而过）；落在对方身上、起身时已有的重叠每帧最多分开 12 厘米
      for (const f of this.f) f.x = clamp(f.x, -C.WALL, C.WALL);
      const both = a.state !== 'down' && b.state !== 'down' && a.state !== 'thrown' && b.state !== 'thrown';
      // 只在两人都贴近地面时互相挤：跳起来就能从对方头顶越过，落到另一边
      if (both && a.y < 0.4 && b.y < 0.4) {
        const over = minD - (b.x - a.x) * side0, allow = Math.max(0, Math.min(over0, minD) - 0.12);
        if (over > allow) {
          const fix = (over - allow) / 2;
          a.x -= side0 * fix; b.x += side0 * fix;
          // 墙边：贴墙的一方不动，另一方让开
          if (Math.abs(a.x) > C.WALL) { const e = Math.abs(a.x) - C.WALL; a.x = Math.sign(a.x) * C.WALL; b.x += side0 * e; }
          if (Math.abs(b.x) > C.WALL) { const e = Math.abs(b.x) - C.WALL; b.x = Math.sign(b.x) * C.WALL; a.x -= side0 * e; }
        }
      }
    }

    // ---------------------------------------------------------- 判定 --
    collide() {
      const hits = [];
      for (const f of this.f) {
        const m = f.mv, o = this.other(f);
        if (!m || !m.hits || (f.state !== 'move' && f.state !== 'jump')) continue;
        for (const h of m.hits) {
          if (h.proj || f.mf < h.f0 || f.mf > h.f1 || f.hitIds.has(h)) continue;
          const box = f.world(h.box.slice(0, 2).concat(h.box.slice(2)).map((v, i) => (i % 2 ? v + (f.air || f.y > 0 ? f.y : 0) : v)));
          if (h.grab) {
            // 命令投：只抓地面上、不在硬直中的对手
            if (o.grounded && !o.inv('throw') && o.state !== 'hit' && o.state !== 'guard' && overlap(box, o.hurtboxes(this._hb[o.idx])[0])) hits.push({ f, o, h, m, grab: true });
            continue;
          }
          if (h.antiAirGrab) {
            if ((o.air || o.y > 0.2) && !o.inv('strike') && overlap(box, o.hurtboxes(this._hb[o.idx])[0])) hits.push({ f, o, h, m, grab: true });
            continue;
          }
          if (o.inv('strike')) continue;
          const hb = o.hurtboxes(this._hb[o.idx]);
          let ok = false;
          for (const r of hb) if (overlap(box, r)) { ok = true; break; }
          if (!ok) continue;
          // 浮空：对方在空中挨打，按浮空点限制
          if ((o.state === 'launch' || o.state === 'fall') && o.jug + (h.jug || 1) > (h.jugMax != null ? h.jugMax : 2)) continue;
          hits.push({ f, o, h, m });
        }
      }
      // 同一帧互相打中：两边都算（相杀）
      for (const x of hits) { x.f.hitIds.add(x.h); }
      for (const x of hits) this.resolve(x.f, x.o, x.h, x.m, x);
    }
    projectiles() {
      const P = this.projs;
      // 飞行物互相抵消（按耐久）
      for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
        const p = P[i], q = P[j];
        if (p.dead || q.dead || p.owner === q.owner || p.t < p.delay || q.t < q.delay) continue;
        // 高低不同的两发也会对消（只要横向碰上、竖向相距不到 0.6 米）：贴地刀气照样能抵掉风刃、平射箭
        const a = p.box(), b = q.box();
        if (a[0] < b[2] && b[0] < a[2] && a[1] - 0.6 < b[3] && b[1] - 0.6 < a[3]) {
          const d = Math.min(p.dur, q.dur); p.dur -= d; q.dur -= d;
          if (p.dur <= 0) p.dead = true; if (q.dur <= 0) q.dead = true;
          this.emit({ type: 'projClash', x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
        }
      }
      for (const p of P) {
        if (p.dead) continue;
        const f = this.f[p.owner], o = this.f[1 - p.owner];
        p.t++;
        if (p.t < p.delay) continue;
        if (p.kind === 'pillar') {
          // 法阵：画好后 delay 帧爆发，判定持续 p.act 帧
          if (p.t >= p.delay + p.act) { p.dead = true; continue; }
        } else {
          p.x += p.vx; p.y += p.vy; p.vy -= p.grav || 0;
          if (Math.abs(p.x) > C.HALF + 1 || p.y < -0.2 || p.t > p.life) { p.dead = true; continue; }
        }
        if (p.hitCount >= p.hits || o.inv('proj')) continue;
        if (p.cool > 0) { p.cool--; continue; }
        const hb = o.hurtboxes(this._hb[o.idx]);
        let ok = false;
        for (const r of hb) if (overlap(p.box(), r)) { ok = true; break; }
        if (!ok) continue;
        if ((o.state === 'launch' || o.state === 'fall') && o.jug + (p.h.jug || 1) > (p.h.jugMax != null ? p.h.jugMax : 3)) continue;
        p.hitCount++; p.cool = p.gap || 8;
        this.resolve(f, o, p.h, p.m, { proj: p });
        if (p.hitCount >= p.hits && p.kind !== 'pillar') p.dead = true;
      }
      for (let i = P.length - 1; i >= 0; i--) if (P[i].dead) {
        const p = P[i]; this.f[p.owner].projOut = Math.max(0, this.f[p.owner].projOut - 1);
        this.emit({ type: 'projEnd', id: p.id, x: p.x, y: p.y, hit: p.hitCount > 0 }); P.splice(i, 1);
      }
    }
    spawnProj(f, o, d, m) {
      const id = ++this.pid;
      const p = {
        id, owner: f.idx, kind: d.kind || 'ball', fx: d.fx || 'orb', t: 0, delay: d.delay || 0, act: d.act || 10, life: d.life || 150,
        x: d.kind === 'pillar' ? clamp(o.x + (d.lead || 0) * o.vx * 20, -C.WALL, C.WALL) : f.x + f.face * (d.x || 0.6),
        y: d.kind === 'pillar' ? 0 : (f.y + (d.y || 1.0)), vx: d.kind === 'pillar' ? 0 : f.face * (d.spd || 0.1), vy: d.vy || 0, grav: d.grav || 0,
        w: d.w || 0.3, hgt: d.h || 0.3, hits: d.hits || 1, gap: d.gap || 8, hitCount: 0, cool: 0, dur: d.dur || 1, h: d.hit, m, color: d.color,
        box() { return this.kind === 'pillar' ? [this.x - this.w, 0, this.x + this.w, this.hgt] : [this.x - this.w, this.y - this.hgt, this.x + this.w, this.y + this.hgt]; },
      };
      if (d.kind === 'pillar' && d.at != null) p.x = clamp(f.x + f.face * d.at, -C.WALL, C.WALL);
      this.projs.push(p); f.projOut++;
      this.emit({ type: 'proj', who: f.idx, id, kind: p.kind, fx: p.fx, x: p.x, y: p.y, color: d.color, delay: p.delay });
    }

    // ---------------------------------------------------------- 结算 --
    resolve(f, o, h, m, ctx) {
      if (o.state === 'ko') return;
      const proj = ctx && ctx.proj;
      // 投 / 命令投
      if (ctx && ctx.grab) { this.landGrab(f, o, h, m); return; }
      // 霸体（按帧、按次数）：挨一击不退
      const om = o.mv;
      let armored = om && om.armor && o.mf >= om.armor[0] && o.mf <= om.armor[1] && o.armorUsed < (om.armor[2] || 1) && h.guard !== 'unblock';
      // 裸衣的霸体：挨一下不退（用掉即止）
      if (!armored && o.buff && o.buff.armor > 0 && o.buff.until >= this.frame && h.guard !== 'unblock' && !this.canGuard(o, f, h)) { o.buff.armor--; armored = true; o.armorUsed--; }
      const bk = f.buff && f.buff.until >= this.frame ? f.buff.k : 1;
      // 防御
      const guarding = this.canGuard(o, f, h);
      const type = h.type || 'phys';
      const atkS = type === 'magic' ? f.intel : type === 'ranged' ? (f.war + f.intel) / 2 : f.war;
      const defS = type === 'magic' ? o.intel : type === 'ranged' ? (o.war + o.intel) / 2 : o.war;
      const gk = type === 'magic' ? f.magK : f.physK;
      if (guarding) {
        const chip = m.super ? C.CHIP_SU : m.kind === 'special' ? C.CHIP_SP : 0;
        const dmg = Math.round(damage(h.dmg, atkS, defS) * gk * chip * (1 - o.chipRed));
        o.hp = Math.max(m.super ? 0 : 1, o.hp - dmg);
        o.state = 'guard'; o.sf = 0; o.stun = h.bs || 12; o.guardLow = o.inp && (o.inp.dir === 1);
        o.guardPts -= h.gp || (m.kind === 'special' ? 14 : m.kind === 'super' ? 20 : 8);
        const pushK = proj ? 0.5 : 1;
        this.pushPair(f, o, (h.push || 0.1) * 0.9 * pushK, !!proj);
        f.moveBlocked = true; f.stats.blocked++;
        o.gauge = Math.min(C.GAUGE_MAX, o.gauge + 12); f.gauge = Math.min(C.GAUGE_MAX, f.gauge + 6);
        this.hitstop = Math.max(this.hitstop, Math.round((h.hs0 || 8) * 0.8));
        this.emit({ type: 'block', who: o.idx, by: f.idx, x: o.x - o.face * 0.25, y: (h.box[1] + h.box[3]) / 2 + (o.y || 0), dmg, low: o.guardLow, proj: !!proj, kind: m.kind });
        if (o.guardPts <= 0) {
          o.guardPts = C.GUARD_MAX; o.state = 'hit'; o.stun = C.CRUSH; o.hitLow = false;
          this.emit({ type: 'crush', who: o.idx });
        }
        return;
      }
      if (armored) {
        o.armorUsed++;
        const dmg = Math.round(damage(h.dmg, atkS, defS) * gk * 0.7);
        o.hp = Math.max(0, o.hp - dmg);
        this.hitstop = Math.max(this.hitstop, 6);
        f.moveHit = true;
        this.emit({ type: 'armor', who: o.idx, by: f.idx, x: o.x, y: 1.1, dmg });
        if (o.hp <= 0) this.ko(o, f);
        return;
      }
      // 命中
      const counter = o.mv && o.phase() === 'startup' && o.state === 'move';
      const airHit = o.air || o.y > 0.05;
      o.scaleN++;
      const sc = C.SCALE[Math.min(C.SCALE.length - 1, o.scaleN - 1)];
      let dmg = damage(h.dmg, atkS, defS) * gk * sc * (counter ? C.COUNTER_DMG : 1) * bk;
      if (bk > 1) { f.buff.k = 1; this.emit({ type: 'buffUsed', who: f.idx }); }
      dmg = Math.max(1, Math.round(dmg));
      o.hp = Math.max(0, o.hp - dmg);
      o.combo++; f.combo = o.combo; o.comboDmg = (o.combo === 1 ? 0 : o.comboDmg) + dmg;
      f.stats.hits++; f.stats.dmg += dmg; if (proj) f.stats.projHits++; if (counter) f.stats.counters++;
      if (o.combo > f.stats.maxCombo) f.stats.maxCombo = o.combo;
      f.moveHit = true;
      f.gauge = Math.min(C.GAUGE_MAX, f.gauge + (m.super ? 0 : m.kind === 'special' ? 70 : 40));
      o.gauge = Math.min(C.GAUGE_MAX, o.gauge + 25);
      o.mv = null; o.hitLow = o.crouching();
      this.hitstop = Math.max(this.hitstop, h.hs0 || 8);
      if (h.launch || airHit || h.kd) {
        // 挑空 / 空中挨打 / 击倒
        o.state = 'launch'; o.air = true; o.sf = 0;
        o.jug += h.jug || 1; if (airHit) f.stats.juggles++;
        const L = h.launch || (h.kd ? [0.05, 0.08] : [0.04, 0.06]);
        o.vy = Math.max(L[1], airHit ? 0.05 : 0); o.vx = L[0] * f.face; o.y = Math.max(o.y, 0.02);
        o.kd = !!(h.kd || h.launch || o.kd);
      } else {
        o.state = 'hit'; o.sf = 0; o.stun = (h.hs || 16) + (counter ? C.COUNTER_HS : 0);
        this.pushPair(f, o, h.push || 0.1, !!proj);
      }
      this.emit({ type: 'hit', who: o.idx, by: f.idx, x: o.x - o.face * 0.22, y: clamp((h.box[1] + h.box[3]) / 2 + (o.y || 0), 0.4, 2.2), dmg, combo: o.combo, counter, launch: !!h.launch, kd: !!h.kd, proj: !!proj, dtype: type, kind: m.kind, heavy: (h.hs0 || 8) >= 11, moveId: m.id });
      this.log.push({ f: this.frame, who: f.idx, dmg, move: m.id, combo: o.combo });
      if (o.hp <= 0) this.ko(o, f);
    }
    canGuard(o, f, h) {
      if (h.guard === 'unblock') return false;
      if (!o.grounded || o.mv || o.state === 'hit' || o.state === 'launch' || o.state === 'down' || o.state === 'roll' || o.state === 'throw' || o.state === 'jumpsquat') return false;
      if (o.state === 'run' || o.state === 'backdash') return false;
      const d = o.inp ? o.inp.dir : 5;
      // 防御方向：朝向背离攻击者（越身攻击按攻击者所在的一侧）
      const side = Math.sign(f.x - o.x) || o.face;
      const backAbs = o.face === side ? (d === 4 || d === 1) : false;
      const holdBack = o.state === 'guard' ? true : backAbs;
      if (!holdBack && !(o.state === 'guard')) return false;
      const low = o.state === 'guard' ? (o.inp && o.inp.dir === 1) || o.guardLow : d === 1;
      if (h.guard === 'low' && !low) return false;
      if (h.guard === 'high' && low) return false;
      return true;
    }
    pushPair(f, o, push, proj) {
      // 推开：守方后退；守方贴墙时，攻方被推回（飞行物不推攻方）
      const dir = Math.sign(o.x - f.x) || f.face;
      const atWall = Math.abs(o.x) > C.WALL - 0.3 && Math.sign(o.x) === dir;
      if (atWall && !proj) f.push = -dir * push * 0.9;
      else o.push = dir * push;
    }
    landThrow(f, o, m) {
      const h = m.hits[0];
      const dmg = Math.round(damage(h.dmg, f.war, o.war) * f.physK);
      o.hp = Math.max(0, o.hp - dmg);
      o.state = 'launch'; o.air = true; o.kd = true; o.jug = C.JUG_MAX; o.mv = null;
      const back = f.throwBack;
      if (back) { const t = f.x; f.x = o.x; o.x = t; f.face = -f.face; }
      o.vx = (h.launch ? h.launch[0] : 0.05) * f.face; o.vy = (h.launch ? h.launch[1] : 0.09) + 0.03; o.y = Math.max(o.y, 0.06);
      f.stats.hits++; f.stats.dmg += dmg; f.gauge = Math.min(C.GAUGE_MAX, f.gauge + 50);
      this.hitstop = 10;
      this.emit({ type: 'throw', who: o.idx, by: f.idx, x: o.x, y: 1.0, dmg, back });
      if (o.hp <= 0) this.ko(o, f);
    }
    landGrab(f, o, h, m) {
      const bk = f.buff && f.buff.until >= this.frame ? f.buff.k : 1;
      if (bk > 1) f.buff.k = 1;
      const dmg = Math.round(damage(h.dmg, f.war, o.war) * f.physK * bk);
      o.hp = Math.max(0, o.hp - dmg);
      o.state = 'launch'; o.air = true; o.kd = true; o.jug = C.JUG_MAX; o.mv = null; o.scaleN++;
      o.vx = (h.launch ? h.launch[0] : -0.02) * f.face; o.vy = (h.launch ? h.launch[1] : 0.12) + 0.035; o.y = Math.max(o.y, 0.08);
      f.moveHit = true; f.stats.hits++; f.stats.dmg += dmg; f.gauge = Math.min(C.GAUGE_MAX, f.gauge + (m.super ? 0 : 80));
      this.hitstop = h.hs0 || 14;
      this.emit({ type: 'grab', who: o.idx, by: f.idx, x: o.x, y: 1.1, dmg, moveId: m.id, super: !!m.super });
      if (o.hp <= 0) this.ko(o, f);
    }
    ko(o, f) {
      if (o.state === 'ko' && o.ko) return;
      o.ko = true; o.kd = true;
      if (o.state !== 'launch') { o.state = 'launch'; o.air = true; o.vy = 0.09; o.vx = 0.05 * f.face; o.y = Math.max(o.y, 0.05); }
      this.hitstop = 30;
      this.emit({ type: 'ko', who: o.idx, by: f.idx });
    }
    tickFlash() { /* 超必杀的定格：只在此期间累加画面效果（规则不动） */ }

    // ---------------------------------------------------------- 回合 --
    checkEnd() {
      if (this.roundOver) return;
      const [a, b] = this.f;
      const ka = a.hp <= 0, kb = b.hp <= 0;
      if (ka || kb) {
        // 等倒下的人落地
        const down = x => x.hp > 0 || (x.y <= 0 && x.state !== 'launch');
        if (!down(a) || !down(b)) return;
        if (ka && kb) this.endRound(-1, 'double');
        else this.endRound(ka ? 1 : 0, 'ko');
        return;
      }
      if (this.timer <= 0) {
        const ra = a.hp / a.hpMax, rb = b.hp / b.hpMax;
        this.endRound(Math.abs(ra - rb) < 1e-6 ? -1 : ra > rb ? 0 : 1, 'time');
      }
    }
    endRound(winner, kind) {
      this.roundOver = { winner, kind };
      if (winner >= 0) this.wins[winner]++;
      else { this.wins[0]++; this.wins[1]++; }
      for (const f of this.f) if (f.hp > 0) { f.state = 'stand'; f.mv = null; }
      this.endF = 0;
      this.emit({ type: 'roundEnd', round: this.round, winner, kind, wins: this.wins.slice() });
    }
    endRoundTick() {
      this.endF++;
      for (const f of this.f) { if (f.air || f.y > 0) { f.vy -= C.GRAV; f.y = Math.max(0, f.y + f.vy); f.x = clamp(f.x + f.vx, -C.WALL, C.WALL); if (f.y <= 0) { f.air = false; f.vx = 0; f.state = f.hp > 0 ? 'stand' : 'down'; } } }
      if (this.endF < 150) return;
      const [wa, wb] = this.wins, N = this.roundsToWin;
      if (wa >= N || wb >= N) {
        const winner = wa === wb ? (this.f[0].hp >= this.f[1].hp ? 0 : 1) : wa > wb ? 0 : 1;
        this.result = { winner, wins: this.wins.slice(), rounds: this.round };
        this.emit({ type: 'end', winner });
      } else this.newRound();
    }
    // 不渲染地跑完（测试 / 电脑对电脑）
    runToEnd(ctlA, ctlB, maxF) {
      maxF = maxF || 60 * 60 * 8;
      for (let i = 0; i < maxF && !this.result; i++) this.step(ctlA ? ctlA.input() : null, ctlB ? ctlB.input() : null);
      return this.result;
    }
  }
  function overlap(a, b) { return a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]; }

  // ================================================================ 电脑 --
  // 按角色的打法（ch.ai）：zone 远程牵制 / rush 近身压制 / grab 投技 / mix 均衡。电脑也按同一套输入走（方向 + 键，必杀技按指令逐帧输入）。
  // level 0–1：反应时间 22 → 9 帧、防御率、对空率、确认连段率随之提高
  class AI {
    constructor(sim, idx, opts) {
      opts = opts || {};
      this.sim = sim; this.idx = idx; this.level = clamp(opts.level != null ? opts.level : 0.6, 0, 1);
      this.rnd = mulberry(opts.seed || (idx + 1) * 7919);
      this.queue = []; this.hold = 5; this.holdUntil = 0; this.react = Math.round(22 - 13 * this.level); this.nextThink = 0; this.seen = [];
    }
    me() { return this.sim.f[this.idx]; }
    foe() { return this.sim.f[1 - this.idx]; }
    // 一条输入宏：[ [方向（相对朝向）, 键, 帧数], … ]
    push(seq) { this.queue = seq.map(x => ({ dir: x[0], btn: x[1] || '', n: x[2] || 1 })); }
    rel2abs(d, face) { return face > 0 ? d : (d % 3 === 1 ? d + 2 : d % 3 === 0 ? d - 2 : d); }
    // 记住对手「反应时间之前」的样子
    look() {
      const o = this.foe();
      this.seen.push({ state: o.state, x: o.x, y: o.y, vy: o.vy, air: o.air || o.y > 0.05, mv: o.mv, ph: o.phase(), mf: o.mf, gauge: o.gauge });
      if (this.seen.length > 40) this.seen.shift();
      return this.seen[Math.max(0, this.seen.length - 1 - this.react)];
    }
    input() {
      const sim = this.sim, me = this.me(), o = this.foe(), r = this.rnd, L = this.level, ch = me.ch, A = ch.ai || {};
      const seen = this.look();
      const out = { dir: 5 };
      if (sim.introF > 0 || sim.roundOver || sim.result) return out;
      // 宏在播
      if (this.queue.length) {
        const q = this.queue[0];
        out.dir = this.rel2abs(q.dir, me.face);
        if (q.btn) for (const k of q.btn.split('')) { out[k] = true; out['h' + k] = true; }
        if (--q.n <= 0) this.queue.shift();
        return out;
      }
      const dist = Math.abs(o.x - me.x), F = sim.frame;
      // 防御：看见对手出招（起手 / 判定）且够得着，或飞行物飞来
      const projNear = sim.projs.some(p => p.owner !== me.idx && Math.abs(p.x - me.x) < 2.6 + p.vx * p.vx * 40 && Math.sign(me.x - p.x) === Math.sign(p.vx || (me.x - p.x)));
      const threat = seen && seen.mv && (seen.ph === 'startup' || seen.ph === 'active') && dist < (seen.mv.reach || 2) + 0.6;
      if (me.state === 'guard') { out.dir = this.guardDir(seen, me); return out; }
      if (!me.actionable && me.state !== 'jump') return out;
      // 对空
      if (seen && seen.air && o.vy < 0.04 && dist < 2.6 && dist > 0.5 && A.antiAir && r() < 0.35 + 0.55 * L && me.actionable) { this.push(A.antiAir); return this.input(); }
      if (projNear && me.actionable && F >= (this.projDecided || 0)) {
        // 飞行物：按角色的偏好应对（跳过去顺势逼近 / 翻滚穿过 / 蹲下躲开高飞的 / 霸体冲过去 / 防）；每发只想一次
        const p = sim.projs.find(q => q.owner !== me.idx);
        this.projDecided = F + 20;
        const top = 1.08 * me.size, low = p && p.kind === 'ball' && p.y - p.hgt > top && !p.vy;
        const opts = (A.projAnswer || ['jump', 'guard', 'roll']).slice();
        if (low) opts.push('crouch', 'crouch');
        const pick = r() < 0.3 + 0.6 * L ? opts[Math.floor(r() * opts.length)] : 'guard';
        if (pick === 'jump' && dist > 2.2) { this.push([[9, '', 6]]); return this.input(); }
        if (pick === 'roll' && p && Math.abs(p.x - me.x) < 2.0) { this.push([[6, 'LM', 1], [5, '', 4]]); return this.input(); }
        if (pick === 'crouch' && low) { this.crouchUntil = F + 30; }
        else if (pick === 'rush' && A.macros && A.macros.rush) { this.push(A.macros.rush.seq || A.macros.rush); return this.input(); }
        else if (pick === 'shoot' && A.counterProj && me.projOut === 0) { const m = A.macros[A.counterProj]; this.push(m.seq || m); return this.input(); }
        else { out.dir = this.guardDir(seen, me); this.holdUntil = F + 12; return out; }
      }
      if (F < (this.crouchUntil || 0)) { out.dir = this.rel2abs(2, me.face); return out; }
      if (threat && me.actionable) {
        if (r() < 0.25 + 0.65 * L) { out.dir = this.guardDir(seen, me); this.holdUntil = F + 10; return out; }
      }
      if (F < this.holdUntil) { out.dir = this.guardDir(seen, me); return out; }
      // 抓破绽：对手收招中、够得着
      if (seen && seen.mv && seen.ph === 'recovery' && dist < (A.punishR || 1.8) && A.punish && r() < 0.2 + 0.6 * L) { this.push(this.pick(A.punish, me)); return this.input(); }
      if (F < this.nextThink) { out.dir = this.wantDir(me, o, dist, A); return out; }
      this.nextThink = F + 6 + Math.round(r() * (14 - 8 * L));
      // 按距离选打法
      const plan = dist < (A.close || 1.3) ? A.near : dist < (A.mid || 2.8) ? A.midPlan : A.far;
      if (plan && plan.length) {
        const opt = plan[Math.floor(r() * plan.length)];
        if (opt === 'walk') { out.dir = this.rel2abs(6, me.face); return out; }
        if (opt === 'back') { out.dir = this.rel2abs(4, me.face); return out; }
        if (opt === 'wait') return out;
        if (opt === 'throw') { if (dist < C.THROW_R && o.grounded) { this.push([[6, 'H', 1]]); return this.input(); } out.dir = this.rel2abs(6, me.face); return out; }
        const macro = typeof opt === 'string' ? (A.macros && A.macros[opt]) : opt;
        if (macro) {
          const needSuper = macro.super;
          if (needSuper && me.gauge < C.STOCK) { out.dir = this.rel2abs(6, me.face); return out; }
          if (macro.proj && me.projOut > 0) return out;
          // 飞行物有冷却：放完一发要等一会儿（难度越低等得越久），给对手走近、跳进的机会
          if (macro.proj && F < (this.projReady || 0)) { out.dir = this.wantDir(me, o, dist, A); return out; }
          if (macro.proj) this.projReady = F + Math.round(26 + (1 - L) * 60 + r() * 20);
          this.push(macro.seq || macro); return this.input();
        }
      }
      out.dir = this.wantDir(me, o, dist, A);
      return out;
    }
    pick(list, me) { const x = list[Math.floor(this.rnd() * list.length)]; const m = typeof x === 'string' ? me.ch.ai.macros[x] : x; return (m && (m.seq || m)) || [[5, '', 1]]; }
    guardDir(seen, me) {
      // 看见的招是下段 → 蹲防；跳攻 / 中段 → 站防
      const low = seen && seen.mv && seen.mv.hits && seen.mv.hits[0] && seen.mv.hits[0].guard === 'low';
      return this.rel2abs(low ? 1 : 4, me.face);
    }
    wantDir(me, o, dist, A) {
      const want = A.range || 2.0, F = this.sim.frame;
      let d = 5;
      if (dist > want + 0.5) d = this.rel2abs(6, me.face);
      else if (dist < want - 0.6 && A.keepAway) d = this.rel2abs(4, me.face);
      // 走 / 停的决定至少保持 10 帧，免得一帧走一帧停（看起来一抽一抽）
      if (d !== this.lastWant && F < (this.wantHold || 0) && this.lastFace === me.face) return this.lastWant;
      if (d !== this.lastWant) { this.lastWant = d; this.wantHold = F + 10; }
      this.lastFace = me.face;
      return d;
    }
  }
  function mulberry(seed) { let a = seed >>> 0 || 1; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  SG.Fight = { Sim, AI, C, CONST: C, damage, motion, overlap, totalOf };
})();
