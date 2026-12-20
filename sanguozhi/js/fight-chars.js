'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 单挑模式（第七版）· 四名武将的招式（SG.FightChars）

   每人一种打法（先做四人，手感好了再扩展）：
     关羽   猛将（近战）：青龙偃月刀够得远，普通技稳、拖刀计突进、偃月升龙对空挑空，另有一招刀气（智力 78，远程不弱）
     诸葛亮 智将（远程）：近身弱（武力 38），以八阵风刃（飞行物）、地雷火（远处画阵）、借东风（对空）牵制；
            术法起手看得见、收招长，跳、翻滚、蹲（风刃够不着蹲下的人）都能近身——近了就怕
     黄忠   弓将（远近兼备）：刀法中距离，穿杨箭快而高（蹲下躲得过）、抛射从天而降（须站防）、空中落雁箭
     许褚   力士（投技）：走得慢、出手重，重斩带一次霸体；虎痴摔（命令投，不能防不能拆）、猛虎冲（霸体突进）、擒天手（抓空中的人）、
            裸衣（下一击加重、多一次霸体）
   帧数：s = 第一帧判定（起手 s − 1 帧）、a = 判定帧数、r = 收招帧数（命中 / 被挡后的有利帧 ≈ 硬直 − (a − 1) − r）。
   判定框 box = [前沿后端 x0, 下 y0, 前端 x1, 上 y1]（米，人物脚下为原点、x 朝前；空中招相对人物当时的高度）。
   动作：anim = [片段名, 判定时刻（片段秒）, 片段结尾（秒）]——起手映射到片段的 0 → 判定时刻，判定与收招映射到之后。
   指令（数字键盘记法，朝右时）：236 ↓↘→ · 214 ↓↙← · 623 →↓↘ · 63214 →↘↓↙← · 22 ↓↓ · 236236 两次 ↓↘→；
   键 L 轻 / M 中 / H 重（键盘 J / K / L）。简易键 S1 / S2 / S3（键盘 U / I / O）一键放出第一、二式必杀与超必杀。
   ========================================================================== */
(function () {
  const ROOT = typeof window !== 'undefined' ? window : globalThis;
  const SG = (ROOT.SG = ROOT.SG || {});

  // 一招：缺省值 + 判定帧（f0 / f1 缺省 = 判定段）
  function mv(id, o) {
    const m = Object.assign({ id, kind: 'normal', s: 6, a: 3, r: 10, hits: [] }, o);
    for (const h of m.hits) {
      if (h.f0 == null) h.f0 = m.s;
      if (h.f1 == null) h.f1 = m.s + m.a - 1;
      if (h.hs0 == null) h.hs0 = h.dmg >= 80 ? 11 : h.dmg >= 45 ? 8 : 6;
      if (h.guard == null) h.guard = 'mid';
      if (h.type == null) h.type = 'phys';
    }
    if (m.proj && m.proj.hit) { const h = m.proj.hit; if (h.hs0 == null) h.hs0 = 9; if (h.guard == null) h.guard = 'mid'; if (h.box == null) h.box = [0, 0.8, 0.3, 1.2]; }
    if (m.reach == null) m.reach = m.hits.reduce((x, h) => Math.max(x, h.box ? h.box[2] : 0), m.proj ? 6 : 0);
    return m;
  }
  // 一式必杀 / 超必杀：L / M / H 三个版本（fn(键, 序号 0–2) → 招）
  function sp(id, name, cmd, fn, o) {
    o = o || {};
    const btns = o.btns || ['L', 'M', 'H'];
    const ver = {};
    btns.forEach((b, i) => { ver[b] = fn(b, i); ver[b].id = id + (btns.length > 1 ? b : ''); ver[b].name = name; ver[b].kind = o.super ? 'super' : 'special'; ver[b].super = !!o.super; });
    return Object.assign({ id, name, cmd, btns, ver, air: !!o.air, super: !!o.super, cost: o.cost, key: o.key, proj: !!o.proj, desc: o.desc || '', tip: o.tip || '' }, o.extra || {});
  }
  const pick = (i, a) => a[Math.min(i, a.length - 1)];
  // 电脑的输入宏
  const QCF = b => [[2, '', 2], [3, '', 2], [6, b, 1]];
  const QCB = b => [[2, '', 2], [1, '', 2], [4, b, 1]];
  const DP = b => [[6, '', 2], [2, '', 2], [3, b, 1]];
  const HCB = b => [[6, '', 2], [3, '', 2], [2, '', 2], [1, '', 2], [4, b, 1]];
  const DD = b => [[2, '', 2], [5, '', 2], [2, b, 1]];
  const QCF2 = b => [[2, '', 2], [3, '', 2], [6, '', 2], [2, '', 2], [3, '', 2], [6, b, 1]];
  const W = n => [[5, '', n]];
  const HOP = b => [[9, '', 2], [5, '', 13], [5, b, 1], [5, '', 22]];

  // ================================================================ 关羽 --
  const GUAN = {
    id: 'guan', name: '关羽', war: 98, intel: 78, kind: 'melee', kindName: '猛将 · 近战', size: 1.04,
    blurb: '青龙偃月刀够得远，出手稳重。中距离以平刺、低扫压住对手，抓到破绽就拖刀计突进；对空有偃月升龙。智力不低，刀气也能远攻。',
    moves: {
      '5L': mv('5L', { name: '刀柄撞', s: 5, a: 3, r: 9, chain: true, cancel: 'sp', hits: [{ box: [0.2, 1.0, 1.15, 1.5], dmg: 28, hs: 13, bs: 10, push: 0.06 }], anim: ['l_jab', 0.12, 0.4] }),
      '5M': mv('5M', { name: '平刺', s: 8, a: 3, r: 15, cancel: 'sp', hits: [{ box: [0.3, 1.0, 1.95, 1.4], dmg: 52, hs: 16, bs: 12, push: 0.09 }], anim: ['h_lunge', 0.25, 0.74] }),
      '5H': mv('5H', { name: '偃月劈', s: 13, a: 4, r: 22, cancel: 'sp', hits: [{ box: [0.3, 0.4, 2.25, 1.95], dmg: 88, hs: 19, bs: 14, push: 0.12 }], anim: ['heavy', 0.5, 0.9] }),
      '2L': mv('2L', { name: '刀尾扫足', s: 5, a: 3, r: 10, crouch: true, chain: true, cancel: 'sp', hits: [{ box: [0.2, 0, 1.2, 0.45], dmg: 24, hs: 12, bs: 9, push: 0.06, guard: 'low' }], anim: ['light1', 0.17, 0.42] }),
      '2M': mv('2M', { name: '低扫', s: 9, a: 4, r: 18, crouch: true, cancel: 'sp', hits: [{ box: [0.3, 0, 1.85, 0.42], dmg: 48, hs: 15, bs: 11, push: 0.09, guard: 'low' }], anim: ['h_sweep', 0.26, 0.74] }),
      '2H': mv('2H', { name: '挑刀', s: 9, a: 5, r: 24, crouch: true, cancel: 'sp', hurtK: 0.3, hits: [{ box: [0.1, 0.8, 1.4, 2.6], dmg: 70, launch: [0.02, 0.15], jug: 1, jugMax: 3, hs0: 10 }], anim: ['h_rise', 0.25, 0.72] }),
      '6M': mv('6M', { name: '跃步劈（中段）', s: 20, a: 3, r: 16, motion: [[4, 18, 0.03]], hits: [{ box: [0.3, 0.3, 1.7, 1.9], dmg: 60, hs: 17, bs: 12, push: 0.09, guard: 'high' }], anim: ['f_cleave', 0.26, 0.95] }),
      'jL': mv('jL', { name: '空中刀柄', s: 4, a: 7, r: 6, hits: [{ box: [0.1, -0.3, 1.0, 0.7], dmg: 30, hs: 13, bs: 10, push: 0.05, guard: 'high' }], anim: ['light2', 0.18, 0.42] }),
      'jM': mv('jM', { name: '空中斜劈', s: 6, a: 5, r: 8, hits: [{ box: [0.2, -0.5, 1.45, 0.7], dmg: 50, hs: 15, bs: 11, push: 0.07, guard: 'high' }], anim: ['m_diag', 0.22, 0.56] }),
      'jH': mv('jH', { name: '空中劈月', s: 8, a: 5, r: 10, hits: [{ box: [0.2, -0.75, 1.65, 0.6], dmg: 72, hs: 17, bs: 13, push: 0.09, guard: 'high' }], anim: ['f_cleave', 0.26, 0.6] }),
      throw: mv('throw', { name: '摔', kind: 'throw', s: 1, a: 1, r: 18, hits: [{ box: [0, 0, 1, 1.8], dmg: 100, launch: [0.08, 0.1] }], anim: ['m_bash', 0.22, 0.56] }),
      gcStrike: mv('gcStrike', { name: '防反一击', s: 4, a: 3, r: 22, inv: { strike: [1, 6] }, hits: [{ box: [0.2, 0.5, 1.6, 1.8], dmg: 10, kd: true }], anim: ['light3', 0.26, 0.6] }),
    },
    specials: [
      sp('tuodao', '拖刀计', '236', (b, i) => mv('', { s: pick(i, [14, 15, 17]), a: 4, r: pick(i, [22, 24, 26]), motion: [[5, pick(i, [13, 14, 16]), pick(i, [0.11, 0.14, 0.17])]],
        hits: [{ box: [0.2, 0.4, 1.6, 1.85], dmg: pick(i, [95, 105, 118]), kd: true, hs0: 12, push: 0.1 }], anim: ['f_pierce', 0.25, 0.9] }),
        { key: 'S1', desc: '拖刀前冲一斩（击倒）。轻：近，重：远而重；被挡吃亏', tip: '普通技命中后接上' }),
      sp('shenglong', '偃月升龙', '623', (b, i) => mv('', { s: pick(i, [4, 5, 6]), a: 9, r: pick(i, [26, 28, 32]), inv: i === 2 ? { strike: [1, 7] } : i === 1 ? { strike: [1, 3] } : null, motion: [[3, 10, 0.02, pick(i, [0.1, 0.12, 0.14])]],
        hits: [{ box: [0, 0.7, 1.25, 2.9], dmg: pick(i, [80, 92, 105]), launch: [0.03, 0.16], kd: true, jug: 1, jugMax: 5, hs0: 11 }], landLag: 12, anim: ['f_launch', 0.26, 0.9] }),
        { key: 'S2', desc: '挑刀升空（对空，可追击挑空的对手）。重：起手无敌', tip: '对手跳过来时用' }),
      sp('daoqi', '刀气', '214', (b, i) => mv('', { s: 16, a: 2, r: pick(i, [26, 28, 30]),
        proj: { kind: 'ball', fx: 'blade', spd: pick(i, [0.07, 0.09, 0.115]), y: 0.7, h: 0.4, w: 0.35, life: 120, color: '#bfe8c8', hit: { box: [0, 0.3, 0.35, 1.1], dmg: 66, type: 'magic', hs: 16, bs: 12, push: 0.08, jug: 1, jugMax: 3 } },
        anim: ['h_sweep', 0.26, 0.74] }),
        { proj: true, desc: '贴地的一道刀气（远程，看智力）', tip: '远处牵制' }),
      sp('qinglong', '青龙偃月斩', '236236', (b, i) => mv('', { s: 10, a: 22, r: 30, inv: { strike: [1, 14], proj: [1, 14] }, motion: [[2, 9, 0.24], [10, 20, 0.02]],
        hits: [
          { box: [0.1, 0.4, 1.5, 1.9], dmg: 68, hs: 30, f0: 10, f1: 11, hs0: 6, push: 0.02, jugMax: 9 },
          { box: [0.1, 0.4, 1.5, 1.9], dmg: 68, hs: 30, f0: 15, f1: 16, hs0: 6, push: 0.02, jugMax: 9 },
          { box: [0.1, 0.4, 1.5, 1.9], dmg: 68, hs: 30, f0: 20, f1: 21, hs0: 6, push: 0.02, jugMax: 9 },
          { box: [0.1, 0.4, 1.7, 2.4], dmg: 170, launch: [0.06, 0.17], kd: true, f0: 26, f1: 31, hs0: 16, jugMax: 9 },
        ], anim: ['special', 0.6, 1.4] }),
        { super: true, cost: 1000, key: 'S3', btns: ['L', 'H'], desc: '超必杀：突进四连斩（一格气）', tip: '连段的最后接上' }),
    ],
    combos: [
      { name: '目押三连', keys: '2L → 2L → 5M', note: '每一招做完再按下一招：轻招打中后对手一时动不了，正好接上' },
      { name: '跳入', keys: 'j.H → 2L → 5M', note: '跳入劈月，落地接扫足、平刺' },
      { name: '中接轻', keys: '5M → 5L', note: '平刺打中后再补一下刀柄撞' },
      { name: '对空', keys: '623H', note: '他跳过来，用偃月升龙打下来' },
    ],
    ai: {
      range: 1.8, close: 1.2, mid: 2.6, punishR: 2.2, projAnswer: ['jump', 'roll', 'guard', 'shoot'], counterProj: 'daoqi',
      antiAir: DP('H'),
      punish: ['c1', 'c2', 'su'],
      near: ['c1', 'c1', 'throw', '2M', 'back', 'c3'],
      midPlan: ['5M', '2M', '5H', '6M', 'walk', 'run', 'daoqi'],
      far: ['walk', 'run', 'daoqi', 'hop', 'run', 'roll'],
      macros: {
        c1: [[2, 'L', 1], ...W(9), [2, 'L', 1], ...W(8), ...QCF('L')], c2: [[5, 'M', 1], ...W(8), ...QCF('M')], c3: [[2, 'H', 1], ...W(10), ...DP('H')],
        su: { super: true, seq: [[2, 'L', 1], ...W(9), [5, 'M', 1], ...W(8), ...QCF2('L')] },
        '5M': [[5, 'M', 1]], '2M': [[2, 'M', 1]], '5H': [[5, 'H', 1]], '6M': [[6, 'M', 1]], daoqi: { proj: true, seq: QCB('M') },
        hop: HOP('H'), run: [[6, '', 2], [5, '', 2], [6, '', 22]], roll: [[6, 'LM', 1], [5, '', 6]],
      },
    },
  };

  // ================================================================ 诸葛亮 --
  const ZHUGE = {
    id: 'zhuge', name: '诸葛亮', war: 38, intel: 100, kind: 'caster', kindName: '智将 · 远程', size: 1.0, caster: true, walkK: 0.95,
    blurb: '以术法牵制：八阵风刃远放，地雷火在远处画阵，借东风对空。近身的刀扇很弱（武力 38），被逼到身前就用借东风、缩地、翻滚脱身。'
      + '风刃飞得不低，蹲下的人够不着；术法收招长，跳过来、翻滚过来都能近身。',
    moves: {
      '5L': mv('5L', { name: '扇点', s: 4, a: 3, r: 8, chain: true, cancel: 'sp', hits: [{ box: [0.2, 1.1, 0.85, 1.5], dmg: 22, hs: 12, bs: 9, push: 0.06 }], anim: ['l_pommel', 0.14, 0.42] }),
      '5M': mv('5M', { name: '扇拂', s: 7, a: 3, r: 13, cancel: 'sp', hits: [{ box: [0.2, 0.9, 1.05, 1.5], dmg: 40, hs: 15, bs: 11, push: 0.08 }], anim: ['m_diag', 0.22, 0.56] }),
      '5H': mv('5H', { name: '风扇', s: 11, a: 6, r: 18, cancel: 'sp', hits: [{ box: [0.3, 0.6, 1.6, 1.7], dmg: 66, type: 'magic', hs: 17, bs: 13, push: 0.17 }], anim: ['m_bash', 0.22, 0.56] }),
      '2L': mv('2L', { name: '扇扫足', s: 4, a: 3, r: 9, crouch: true, chain: true, cancel: 'sp', hits: [{ box: [0.2, 0, 0.9, 0.4], dmg: 20, hs: 12, bs: 9, push: 0.06, guard: 'low' }], anim: ['light1', 0.17, 0.42] }),
      '2M': mv('2M', { name: '低拂', s: 7, a: 3, r: 15, crouch: true, cancel: 'sp', hits: [{ box: [0.2, 0, 1.15, 0.42], dmg: 36, hs: 14, bs: 10, push: 0.08, guard: 'low' }], anim: ['h_sweep', 0.26, 0.74] }),
      '2H': mv('2H', { name: '扇上挑', s: 7, a: 6, r: 20, crouch: true, cancel: 'sp', hurtK: 0.2, hits: [{ box: [0, 1.0, 1.1, 2.55], dmg: 58, type: 'magic', launch: [0.02, 0.14], jug: 1, jugMax: 3 }], anim: ['h_rise', 0.25, 0.72] }),
      'jL': mv('jL', { name: '空中扇点', s: 4, a: 6, r: 6, hits: [{ box: [0.1, -0.3, 0.85, 0.6], dmg: 24, hs: 12, bs: 9, push: 0.05, guard: 'high' }], anim: ['light2', 0.18, 0.42] }),
      'jM': mv('jM', { name: '空中扇拂', s: 6, a: 5, r: 8, hits: [{ box: [0.1, -0.5, 1.05, 0.5], dmg: 40, hs: 14, bs: 10, push: 0.06, guard: 'high' }], anim: ['m_diag', 0.22, 0.56] }),
      'jH': mv('jH', { name: '空中风扇', s: 8, a: 6, r: 10, hits: [{ box: [0.1, -0.8, 1.3, 0.4], dmg: 56, type: 'magic', hs: 16, bs: 12, push: 0.1, guard: 'high' }], anim: ['m_bash', 0.22, 0.56] }),
      throw: mv('throw', { name: '推', kind: 'throw', s: 1, a: 1, r: 18, hits: [{ box: [0, 0, 1, 1.8], dmg: 80, launch: [0.11, 0.08] }], anim: ['m_bash', 0.22, 0.56] }),
      gcStrike: mv('gcStrike', { name: '防反风', s: 4, a: 4, r: 22, inv: { strike: [1, 6] }, hits: [{ box: [0.2, 0.4, 1.6, 1.9], dmg: 10, kd: true, type: 'magic' }], anim: ['m_bash', 0.22, 0.56] }),
    },
    specials: [
      sp('fengren', '八阵风刃', '236', (b, i) => mv('', { s: 16, a: 2, r: pick(i, [34, 36, 39]),
        proj: { kind: 'ball', fx: 'wind', spd: pick(i, [0.055, 0.07, 0.09]), y: 1.42, h: 0.24, w: 0.38, life: 200, color: '#c8ecff', hit: { box: [0, 1.18, 0.4, 1.66], dmg: 68, type: 'magic', hs: 17, bs: 13, push: 0.09, jug: 1, jugMax: 3 } },
        anim: ['m_bash', 0.22, 0.56] }),
        { key: 'S1', proj: true, desc: '一道风刃（术法，看智力）。轻：慢，压着它走；重：快。飞得不低，蹲下躲得过', tip: '远处放' }),
      sp('dilei', '地雷火', '214', (b, i) => mv('', { s: 18, a: 1, r: 30,
        proj: { kind: 'pillar', fx: 'fire', at: pick(i, [1.8, 3.2, 4.6]), delay: 34, act: 12, h: 2.4, w: 0.55, life: 64, color: '#ff7a40', hit: { box: [0, 0, 0.5, 2.4], dmg: 78, type: 'magic', launch: [0.01, 0.15], kd: true, jug: 1, jugMax: 4 } },
        anim: ['l_pommel', 0.14, 0.42] }),
        { key: 'S2', proj: true, desc: '在前方画阵，半秒后火柱冲起（轻：近 1.8 米，中：3.2 米，重：4.6 米）', tip: '对手站在远处时' }),
      sp('dongfeng', '借东风', '623', (b, i) => mv('', { s: pick(i, [5, 6, 7]), a: 8, r: pick(i, [28, 30, 34]), inv: i === 2 ? { strike: [1, 8] } : i === 1 ? { strike: [1, 4] } : null,
        hits: [{ box: [-0.4, 0.3, 1.15, 2.5], dmg: pick(i, [62, 70, 80]), type: 'magic', launch: [0.07, 0.15], kd: true, jug: 1, jugMax: 5, hs0: 10 }], anim: ['h_rise', 0.25, 0.72] }),
        { desc: '身周卷起一阵风，把人吹开（对空、近身脱困）。重：起手无敌', tip: '被逼近时' }),
      sp('suodi', '缩地', '22', (b, i) => mv('', { s: 6, a: 1, r: 18, inv: { strike: [2, 14], proj: [2, 14], throw: [2, 14] }, motion: [[2, 13, b === 'L' ? -0.2 : b === 'M' ? -0.1 : 0.2]],
        hits: [], anim: ['dash', 0.1, 0.5] }),
        { desc: '缩地成寸：轻向后、中稍后、重向前（途中刀枪不入）；落地有破绽', tip: '被压在墙边时' }),
      sp('bazhen', '八阵图', '236236', (b, i) => mv('', { s: 12, a: 2, r: 34, inv: { strike: [1, 12] },
        proj: { kind: 'ball', fx: 'storm', spd: 0.06, y: 1.0, h: 0.85, w: 0.7, life: 200, hits: 5, gap: 7, dur: 9, color: '#9fdcff', hit: { box: [0, 0.2, 0.7, 1.9], dmg: 62, type: 'magic', hs: 22, bs: 10, push: 0.03, jug: 1, jugMax: 9 } },
        anim: ['special', 0.6, 1.4] }),
        { super: true, cost: 1000, key: 'S3', btns: ['L', 'H'], proj: true, desc: '超必杀：一团旋风阵，连打五下，压过对手的飞行物（一格气）', tip: '远近都能用' }),
    ],
    combos: [
      { name: '扇点扇拂', keys: '5L → 5M', note: '扇点打中，等收回扇子再按扇拂' },
      { name: '跳入', keys: 'j.M → 5L → 5M', note: '空中扇拂落地，接扇点、扇拂' },
      { name: '牵制', keys: '236L → 跟着走 → 236H', note: '慢风刃掩护，近一步再放快的' },
      { name: '远处画阵', keys: '214H', note: '他远远站着、或在等你出手时' },
    ],
    ai: {
      range: 3.8, close: 1.5, mid: 3.0, keepAway: true, punishR: 1.6, projAnswer: ['shoot', 'roll', 'jump', 'shoot'], counterProj: 'fengM',
      antiAir: DP('H'), punish: ['c1'], jumpProj: false,
      near: ['dongfeng', 'back', 'suodi', 'c1', '5H', 'roll'],
      midPlan: ['fengL', 'dilei2', 'back', '5H', 'fengH'],
      far: ['fengL', 'fengM', 'dilei3', 'fengH', 'wait', 'su'],
      macros: {
        c1: [[2, 'L', 1], ...W(8), [2, 'L', 1], ...W(8), ...DP('L')], '5H': [[5, 'H', 1]], dongfeng: DP('M'), suodi: DD('L'),
        roll: [[4, 'LM', 1], ...W(4)], back: [[4, '', 14]],
        fengL: { proj: true, seq: QCF('L') }, fengM: { proj: true, seq: QCF('M') }, fengH: { proj: true, seq: QCF('H') },
        dilei2: { proj: true, seq: QCB('M') }, dilei3: { proj: true, seq: QCB('H') },
        su: { super: true, proj: true, seq: QCF2('L') },
      },
    },
  };

  // ================================================================ 黄忠 --
  const HUANG = {
    id: 'huang', name: '黄忠', war: 94, intel: 66, kind: 'archer', kindName: '弓将 · 远近兼备', size: 1.0, bow: true,
    blurb: '刀弓兼备。穿杨箭快而平（蹲下躲得过），抛射从天而降（只能站防），空中还能射落雁箭；近身刀法也重。'
      + '箭是兵器的远程：攻守按武力、智力之半算。',
    moves: {
      '5L': mv('5L', { name: '刀背点', s: 5, a: 3, r: 9, chain: true, cancel: 'sp', hits: [{ box: [0.2, 1.0, 1.2, 1.5], dmg: 26, hs: 13, bs: 10, push: 0.06 }], anim: ['l_jab', 0.12, 0.4] }),
      '5M': mv('5M', { name: '斜劈', s: 8, a: 3, r: 15, cancel: 'sp', hits: [{ box: [0.3, 0.9, 1.75, 1.6], dmg: 50, hs: 16, bs: 12, push: 0.09 }], anim: ['m_diag', 0.22, 0.56] }),
      '5H': mv('5H', { name: '凤嘴大劈', s: 12, a: 4, r: 20, cancel: 'sp', hits: [{ box: [0.3, 0.4, 2.05, 1.95], dmg: 84, hs: 19, bs: 14, push: 0.12 }], anim: ['heavy', 0.5, 0.9] }),
      '2L': mv('2L', { name: '扫足', s: 5, a: 3, r: 10, crouch: true, chain: true, cancel: 'sp', hits: [{ box: [0.2, 0, 1.15, 0.45], dmg: 22, hs: 12, bs: 9, push: 0.06, guard: 'low' }], anim: ['light1', 0.17, 0.42] }),
      '2M': mv('2M', { name: '低斩', s: 8, a: 4, r: 17, crouch: true, cancel: 'sp', hits: [{ box: [0.3, 0, 1.7, 0.42], dmg: 46, hs: 15, bs: 11, push: 0.09, guard: 'low' }], anim: ['h_sweep', 0.26, 0.74] }),
      '2H': mv('2H', { name: '上撩', s: 9, a: 5, r: 23, crouch: true, cancel: 'sp', hurtK: 0.3, hits: [{ box: [0.1, 0.8, 1.35, 2.55], dmg: 66, launch: [0.02, 0.15], jug: 1, jugMax: 3 }], anim: ['h_rise', 0.25, 0.72] }),
      'jL': mv('jL', { name: '空中点', s: 4, a: 7, r: 6, hits: [{ box: [0.1, -0.3, 1.0, 0.7], dmg: 28, hs: 13, bs: 10, push: 0.05, guard: 'high' }], anim: ['light2', 0.18, 0.42] }),
      'jM': mv('jM', { name: '空中斩', s: 6, a: 5, r: 8, hits: [{ box: [0.2, -0.5, 1.4, 0.7], dmg: 48, hs: 15, bs: 11, push: 0.07, guard: 'high' }], anim: ['m_diag', 0.22, 0.56] }),
      'jH': mv('jH', { name: '空中劈', s: 8, a: 5, r: 10, hits: [{ box: [0.2, -0.75, 1.55, 0.6], dmg: 70, hs: 17, bs: 13, push: 0.09, guard: 'high' }], anim: ['f_cleave', 0.26, 0.6] }),
      throw: mv('throw', { name: '摔', kind: 'throw', s: 1, a: 1, r: 18, hits: [{ box: [0, 0, 1, 1.8], dmg: 96, launch: [0.08, 0.1] }], anim: ['m_bash', 0.22, 0.56] }),
      gcStrike: mv('gcStrike', { name: '防反一击', s: 4, a: 3, r: 22, inv: { strike: [1, 6] }, hits: [{ box: [0.2, 0.5, 1.6, 1.8], dmg: 10, kd: true }], anim: ['light3', 0.26, 0.6] }),
    },
    specials: [
      sp('chuanyang', '穿杨箭', '236', (b, i) => mv('', { s: 15, a: 2, r: pick(i, [30, 32, 35]), bowAnim: true,
        proj: { kind: 'ball', fx: 'arrow', spd: pick(i, [0.105, 0.125, 0.15]), y: 1.38, h: 0.1, w: 0.32, life: 120, color: '#fff0c8', hit: { box: [0, 1.25, 0.3, 1.5], dmg: 62, type: 'ranged', hs: 16, bs: 12, push: 0.08, jug: 1, jugMax: 3 } },
        anim: ['bowShoot', 0.18, 0.5] }),
        { key: 'S1', proj: true, desc: '平射一箭（快）。蹲下的人躲得过', tip: '远处、对手起跳时' }),
      sp('paoshe', '抛射', '214', (b, i) => mv('', { s: 18, a: 2, r: 30, bowAnim: true,
        proj: { kind: 'ball', fx: 'arrow', spd: pick(i, [0.04, 0.06, 0.08]), vy: 0.17, grav: 0.0075, y: 1.6, h: 0.18, w: 0.24, life: 120, color: '#fff0c8', hit: { box: [0, 0, 0.3, 1.8], dmg: 60, type: 'ranged', guard: 'high', hs: 16, bs: 12, push: 0.06, jug: 1, jugMax: 3 } },
        anim: ['bowDraw', 0.6, 0.8] }),
        { key: 'S2', proj: true, desc: '一箭射上天，从对手头上落下（只能站防）。轻：近，重：远', tip: '对手蹲着防时' }),
      sp('luoyan', '落雁箭', '236', (b, i) => mv('', { s: 9, a: 2, r: 14, bowAnim: true, landLag: 10,
        proj: { kind: 'ball', fx: 'arrow', spd: 0.15, vy: -0.08, y: 0.6, h: 0.14, w: 0.3, life: 60, color: '#fff0c8', hit: { box: [0, 0, 0.3, 1.8], dmg: 56, type: 'ranged', guard: 'high', hs: 15, bs: 11, push: 0.06, jug: 1, jugMax: 3 } },
        anim: ['bowShoot', 0.18, 0.5] }),
        { air: true, proj: true, desc: '空中斜射一箭（站防）', tip: '跳起后' }),
      sp('laodang', '老当益壮', '623', (b, i) => mv('', { s: pick(i, [5, 6, 7]), a: 7, r: pick(i, [26, 28, 31]), inv: i === 2 ? { strike: [1, 7] } : i === 1 ? { strike: [1, 3] } : null, motion: [[3, 9, 0.03, pick(i, [0.09, 0.11, 0.13])]],
        hits: [{ box: [0, 0.7, 1.25, 2.8], dmg: pick(i, [78, 90, 100]), launch: [0.03, 0.16], kd: true, jug: 1, jugMax: 5, hs0: 11 }], landLag: 12, anim: ['f_launch', 0.26, 0.9] }),
        { desc: '回身上撩（对空）。重：起手无敌', tip: '对手跳过来时' }),
      sp('dingjun', '定军一箭', '236236', (b, i) => mv('', { s: 14, a: 2, r: 30, inv: { strike: [1, 13] }, bowAnim: true,
        proj: { kind: 'ball', fx: 'bigArrow', spd: 0.3, y: 1.25, h: 0.3, w: 0.45, life: 70, dur: 9, color: '#ffd860', hit: { box: [0, 0.8, 0.45, 1.7], dmg: 300, type: 'ranged', launch: [0.09, 0.13], kd: true, jugMax: 9, hs0: 16 } },
        anim: ['bowDraw', 0.6, 0.8] }),
        { super: true, cost: 1000, key: 'S3', btns: ['L', 'H'], proj: true, desc: '超必杀：一箭穿阵，射穿对手的飞行物（一格气）', tip: '对手放飞行物时' }),
    ],
    combos: [
      { name: '目押三连', keys: '2L → 2L → 5M', note: '近身确认命中，再接斜劈' },
      { name: '跳入', keys: 'j.H → 2L → 5M', note: '空中劈落地，接扫足、斜劈' },
      { name: '低接轻', keys: '2M → 5L', note: '低斩打中后补一下刀背点' },
      { name: '上下二择', keys: '214M ↔ 236M', note: '抛射逼他站防，平射逼他蹲' },
    ],
    ai: {
      range: 3.0, close: 1.3, mid: 2.7, punishR: 2.0, projAnswer: ['jump', 'shoot', 'roll', 'shoot'], counterProj: 'arrowH',
      antiAir: DP('H'), punish: ['c1', 'c2'],
      near: ['c1', 'throw', '2M', 'laodang', 'back'],
      midPlan: ['5H', '2M', 'arrowH', 'lobM', 'walk'],
      far: ['arrowM', 'arrowL', 'lobH', 'air', 'su'],
      macros: {
        c1: [[2, 'L', 1], ...W(9), [2, 'L', 1], ...W(8), ...QCF('L')], c2: [[5, 'H', 1], ...W(10), ...QCF('H')], '5H': [[5, 'H', 1]], '2M': [[2, 'M', 1]],
        laodang: DP('L'), back: [[4, '', 12]],
        arrowL: { proj: true, seq: QCF('L') }, arrowM: { proj: true, seq: QCF('M') }, arrowH: { proj: true, seq: QCF('H') },
        lobM: { proj: true, seq: QCB('M') }, lobH: { proj: true, seq: QCB('H') },
        air: { proj: true, seq: [[8, '', 2], [5, '', 10], ...QCF('H'), ...W(30)] },
        su: { super: true, proj: true, seq: QCF2('L') },
      },
    },
  };

  // ================================================================ 许褚 --
  const XU = {
    id: 'xu', name: '许褚', war: 96, intel: 34, kind: 'grappler', kindName: '力士 · 投技', size: 1.1, walkK: 0.86, runK: 0.92, hpK: 1.05,
    blurb: '走得慢、挨得起、出手重。重斩起手带一次霸体（挨一下不退）；贴身就是虎痴摔（命令投：不能防、不能拆）。'
      + '猛虎冲带霸体突进，擒天手抓跳过来的人，裸衣之后下一击更重。远处的飞行物是他的难处——智力 34，术法打在身上格外重。',
    moves: {
      '5L': mv('5L', { name: '肘击', s: 5, a: 3, r: 10, chain: true, cancel: 'sp', hits: [{ box: [0.2, 1.0, 0.95, 1.55], dmg: 34, hs: 13, bs: 10, push: 0.06 }], anim: ['l_jab', 0.12, 0.4] }),
      '5M': mv('5M', { name: '刀柄顶', s: 9, a: 3, r: 16, cancel: 'sp', hits: [{ box: [0.3, 0.9, 1.55, 1.55], dmg: 60, hs: 16, bs: 12, push: 0.09 }], anim: ['m_bash', 0.22, 0.56] }),
      '5H': mv('5H', { name: '斩马劈（霸体）', s: 15, a: 5, r: 22, cancel: 'sp', armor: [4, 14, 1], hits: [{ box: [0.3, 0.3, 1.95, 1.95], dmg: 100, hs: 19, bs: 14, push: 0.13, hs0: 12 }], anim: ['heavy', 0.5, 0.9] }),
      '2L': mv('2L', { name: '蹬足', s: 5, a: 3, r: 10, crouch: true, chain: true, cancel: 'sp', hits: [{ box: [0.2, 0, 1.0, 0.45], dmg: 30, hs: 12, bs: 9, push: 0.06, guard: 'low' }], anim: ['light1', 0.17, 0.42] }),
      '2M': mv('2M', { name: '扫腿', s: 9, a: 4, r: 18, crouch: true, cancel: 'sp', hits: [{ box: [0.3, 0, 1.6, 0.42], dmg: 55, hs: 15, bs: 11, push: 0.09, guard: 'low' }], anim: ['h_sweep', 0.26, 0.74] }),
      '2H': mv('2H', { name: '上撩', s: 10, a: 5, r: 24, crouch: true, cancel: 'sp', hurtK: 0.3, hits: [{ box: [0.1, 0.8, 1.3, 2.6], dmg: 76, launch: [0.02, 0.15], jug: 1, jugMax: 3 }], anim: ['h_rise', 0.25, 0.72] }),
      '6M': mv('6M', { name: '泰山压顶（中段）', s: 22, a: 4, r: 18, motion: [[4, 20, 0.04]], hits: [{ box: [0.2, 0.2, 1.4, 1.9], dmg: 70, hs: 18, bs: 12, push: 0.1, guard: 'high' }], anim: ['f_cleave', 0.26, 0.95] }),
      'jL': mv('jL', { name: '空中肘', s: 4, a: 7, r: 6, hits: [{ box: [0.1, -0.3, 0.9, 0.7], dmg: 34, hs: 13, bs: 10, push: 0.05, guard: 'high' }], anim: ['light2', 0.18, 0.42] }),
      'jM': mv('jM', { name: '空中膝', s: 6, a: 5, r: 8, hits: [{ box: [0.1, -0.5, 1.2, 0.6], dmg: 56, hs: 15, bs: 11, push: 0.07, guard: 'high' }], anim: ['m_bash', 0.22, 0.56] }),
      'jH': mv('jH', { name: '空中大劈', s: 9, a: 5, r: 10, hits: [{ box: [0.2, -0.75, 1.5, 0.6], dmg: 82, hs: 17, bs: 13, push: 0.09, guard: 'high' }], anim: ['f_cleave', 0.26, 0.6] }),
      throw: mv('throw', { name: '抱摔', kind: 'throw', s: 1, a: 1, r: 18, hits: [{ box: [0, 0, 1, 1.8], dmg: 120, launch: [0.06, 0.12] }], anim: ['f_launch', 0.26, 0.9] }),
      gcStrike: mv('gcStrike', { name: '防反一撞', s: 4, a: 3, r: 22, inv: { strike: [1, 6] }, hits: [{ box: [0.2, 0.5, 1.4, 1.8], dmg: 10, kd: true }], anim: ['m_bash', 0.22, 0.56] }),
    },
    specials: [
      sp('huchi', '虎痴摔', '63214', (b, i) => mv('', { s: pick(i, [5, 6, 7]), a: 2, r: 42,
        hits: [{ box: [0.1, 0, pick(i, [0.82, 0.9, 1.0]), 1.8], dmg: pick(i, [150, 162, 176]), grab: true, guard: 'unblock', launch: [-0.03, 0.14], hs0: 16 }], anim: ['f_launch', 0.26, 0.9] }),
        { key: 'S1', desc: '命令投：贴身抓起摔下（不能防、不能拆）。轻：快，重：抓得远、摔得重。挥空破绽大', tip: '对手贴身防御时' }),
      sp('menghu', '猛虎冲', '236', (b, i) => mv('', { s: 16, a: 6, r: 24, armor: [1, 21, 1], motion: [[6, 21, pick(i, [0.1, 0.13, 0.16])]],
        hits: [{ box: [0.1, 0.5, 1.15, 1.8], dmg: pick(i, [88, 96, 106]), kd: true, push: 0.12, hs0: 12 }], anim: ['m_bash', 0.22, 0.56] }),
        { key: 'S2', desc: '带霸体的冲撞（挨一下不退），击倒', tip: '对手放飞行物、或在远处出招时' }),
      sp('qintian', '擒天手', '623', (b, i) => mv('', { s: pick(i, [5, 6, 7]), a: 9, r: 28, motion: [[3, 10, 0, pick(i, [0.07, 0.09, 0.11])]], landLag: 12,
        hits: [{ box: [0, 1.0, 1.15, 2.7], dmg: 140, antiAirGrab: true, guard: 'unblock', launch: [-0.02, 0.12], hs0: 14 }], anim: ['h_rise', 0.25, 0.72] }),
        { desc: '跃起抓住空中的对手摔下（对空，只抓空中的人）', tip: '对手跳过来时' }),
      sp('luoyi', '裸衣', '214', (b, i) => mv('', { s: 20, a: 1, r: 10, buff: { k: 1.3, frames: 240, armor: 1 }, hits: [], anim: ['charge', 0.5, 1.0] }),
        { desc: '裸衣：四秒内下一击加重三成、多一次霸体', tip: '把对手打倒之后' }),
      sp('dashuai', '虎痴大摔', '236236', (b, i) => mv('', { s: 4, a: 3, r: 36, inv: { strike: [1, 4] },
        hits: [{ box: [0.1, 0, 1.25, 1.8], dmg: 360, grab: true, guard: 'unblock', launch: [-0.02, 0.18], hs0: 20 }], anim: ['special', 0.6, 1.4] }),
        { super: true, cost: 1000, key: 'S3', btns: ['L', 'H'], desc: '超必杀：命令投，举起砸下（一格气）', tip: '贴身时' }),
    ],
    combos: [
      { name: '目押三连', keys: '2L → 5L → 5M', note: '蹬足、肘击、刀柄顶，一招做完再按下一招' },
      { name: '跳入', keys: 'j.H → 5L → 5M', note: '空中大劈落地接肘击、刀柄顶' },
      { name: '贴身', keys: '2L → 63214H', note: '蹬足被挡下后，趁他刚放下防按虎痴摔' },
      { name: '对空', keys: '623H', note: '他跳过来就抓' },
    ],
    ai: {
      range: 1.0, close: 1.1, mid: 2.4, punishR: 1.6, projAnswer: ['rush', 'rush', 'jump', 'roll', 'guard'],
      antiAir: DP('H'), punish: ['c1', 'grabH'],
      near: ['grabH', 'throw', 'c1', '5H', 'su', 'wait', 'c1'],
      midPlan: ['run', 'rush', '5H', 'walk', 'walk', '6M'],
      far: ['run', 'run', 'rush', 'luoyi', 'hop'],
      macros: {
        c1: [[2, 'L', 1], ...W(9), ...HCB('M')], grabH: HCB('H'), grabL: HCB('L'), '5H': [[5, 'H', 1]], '6M': [[6, 'M', 1]],
        rush: QCF('H'), luoyi: QCB('L'), hop: HOP('H'), run: [[6, '', 2], [5, '', 2], [6, '', 26]],
        su: { super: true, seq: QCF2('H') },
      },
    },
  };

  const LIST = [GUAN, ZHUGE, HUANG, XU];
  // 第七版（玩家：「出招要更长、每一击要打得实、不要动作取消」）：所有招的起手 / 判定 / 收招 ×ANIM_K，受击 / 防御硬直同比加长，
  // 命中定格 ×1.25；招式之间不再取消（js/fight-core.js 的 C.CANCEL = false），连段改成目押：
  // 地面的轻 / 中普通技命中后，守方硬直比攻方收招多 LINK 帧，刚好接得上轻 / 中普通技。
  const ANIM_K = 1.3, LINK = { L: 14, M: 10 };
  function slow(m) {
    if (!m || m._slow) return;
    m._slow = true;
    const S = x => Math.round(x * ANIM_K);
    m.s = S(m.s); m.a = Math.max(1, S(m.a)); m.r = S(m.r);
    if (m.inv) for (const k in m.inv) m.inv[k] = [S(m.inv[k][0]), S(m.inv[k][1])];
    if (m.armor) m.armor = [S(m.armor[0]), S(m.armor[1]), m.armor[2]];
    if (m.motion) m.motion = m.motion.map(g => [S(g[0]), S(g[1]), g[2] / ANIM_K, g[3]]);
    if (m.landLag != null) m.landLag = S(m.landLag);
    const str = /^[25]([LM])$/.exec(m.id || '');
    for (const h of m.hits) {
      h.f0 = S(h.f0); h.f1 = Math.max(h.f0, S(h.f1 + 1) - 1);
      h.hs = S(h.hs != null ? h.hs : 16); if (h.bs != null) h.bs = S(h.bs);
      h.hs0 = Math.round(h.hs0 * 1.25);
      if (str && !h.launch && !h.kd) h.hs = Math.max(h.hs, m.s + m.a + m.r - h.f0 + LINK[str[1]]);
    }
  }
  for (const c of LIST) {
    for (const k in c.moves) slow(c.moves[k]);
    for (const sp of c.specials || []) for (const b in sp.ver) slow(sp.ver[b]);
  }
  // 指令的显示（朝右时）：数字 → 方向符号
  const ARROW = { 1: '↙', 2: '↓', 3: '↘', 4: '←', 5: '·', 6: '→', 7: '↖', 8: '↑', 9: '↗' };
  const cmdText = cmd => (cmd || '').split('').map(d => ARROW[d] || d).join('');
  SG.FightChars = {
    list: LIST, byId: Object.fromEntries(LIST.map(c => [c.id, c])), byName: Object.fromEntries(LIST.map(c => [c.name, c])),
    cmdText, ARROW,
  };
})();
