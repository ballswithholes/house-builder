/* ============================================================================
   tourney-data.js —— 武林大会的数据表（design-v4/TOURNAMENT.md §10.1）
   纯数据：不依赖 THREE / DOM，Node 测试可直接加载。SG.Tourney（规则）、SG.Stadium（万国擂台）、
   SG.TourneyFlow（流程）都只读这里的数值；改平衡只改这一个文件。
   ============================================================================ */
(function () {
  'use strict';
  const SG = (typeof window !== 'undefined' ? window : globalThis).SG = (typeof window !== 'undefined' ? window : globalThis).SG || {};

  // 十六个看台分区（§8.3）：phi 为方位角（0° = −Z，裁判台在决斗者身后；90° = +X 主门）。
  // col = 该分区观众的主色，col2 = 点缀色；family = 文化系（没有 family 的四格是公共建筑）。
  const SLOTS = [
    { id: 'gate',   name: '主门',     phi: 90,    family: null,     facade: '双阙·门楼·御座', crown: '十二重五采华盖', grade: 'A', col: '#b8322a', col2: '#e8c45a' },
    { id: 'hua',    name: '华夏',     phi: 67.5,  family: 'hua',    facade: '版筑城垣',       crown: '烽燧',           grade: 'A', col: '#9c3a2e', col2: '#d8c9a0' },
    { id: 'steppe', name: '草原',     phi: 45,    family: 'steppe', facade: '穹庐·鹿石',     crown: '茏城大帐',       grade: 'A', col: '#6a7f8f', col2: '#e6dfcf' },
    { id: 'oasis',  name: '绿洲',     phi: 22.5,  family: 'oasis',  facade: '交河崖城',       crown: '土塔',           grade: 'B', col: '#c9965a', col2: '#7fa66b' },
    { id: 'judge',  name: '裁判台',   phi: 0,     family: null,     facade: '汉阁·建鼓·漏壶', crown: '鼓楼',           grade: 'B', col: '#7a2a22', col2: '#e8c45a' },
    { id: 'persia', name: '安息',     phi: 337.5, family: 'persia', facade: '哈特拉大拱',     crown: '阶垛神庙',       grade: 'A', col: '#8a5aa8', col2: '#e0b85a' },
    { id: 'north',  name: '北方',     phi: 315,   family: 'north',  facade: '木栅·圆屋',     crown: '巨石阵',         grade: 'B', col: '#4f7a55', col2: '#b9a37a' },
    { id: 'roman',  name: '罗马',     phi: 292.5, family: 'roman',  facade: '斗兽场拱廊',     crown: '遮阳帆·巨像',   grade: 'A', col: '#a8242c', col2: '#f0e4c8' },
    { id: 'nations', name: '万国之门', phi: 270,  family: null,     facade: '牛首柱·人面兽', crown: '高柱',           grade: 'A', col: '#b99a62', col2: '#3f6a8a' },
    { id: 'nile',   name: '尼罗',     phi: 247.5, family: 'nile',   facade: '麦罗埃金字塔',   crown: '法罗斯灯塔',     grade: 'A', col: '#d9b25a', col2: '#2f6f8f' },
    { id: 'arabia', name: '阿拉伯',   phi: 225,   family: 'arabia', facade: '佩特拉宝库',     crown: '玫瑰岩壁',       grade: 'A', col: '#c8806a', col2: '#efe2c4' },
    { id: 'indic',  name: '天竺',     phi: 202.5, family: 'indic',  facade: '桑奇塔门',       crown: '大塔',           grade: 'A', col: '#d98a2a', col2: '#f2e6c0' },
    { id: 'podium', name: '奖台',     phi: 180,   family: null,     facade: '三级奖台·铜鼎', crown: '橄榄树·彩旗',   grade: 'A', col: '#b8322a', col2: '#e8c45a' },
    { id: 'nanhai', name: '南海',     phi: 157.5, family: 'nanhai', facade: '干栏·铜鼓',     crown: '砖祠·椰林',     grade: 'A', col: '#3f8f7a', col2: '#d9a84a' },
    { id: 'wa',     name: '倭',       phi: 135,   family: 'wa',     facade: '城栅·楼观',     crown: '高床主殿',       grade: 'A', col: '#e6e0d0', col2: '#a8322a' },
    { id: 'han3',   name: '三韩',     phi: 112.5, family: 'han3',   facade: '石城门',         crown: '积石冢·松柏',   grade: 'A', col: '#5f7fa8', col2: '#e8e2d2' },
  ];

  SG.TourneyData = {
    version: 1,
    FIRST_YEAR_OFFSET: 1,               // 首届 = 剧本起始年 + 1
    MONTH: 1, ANNOUNCE_MONTH: 12,       // 十一月结束、十二月的新闻里发英雄帖
    MAX_PER_FACTION: 5,
    MIN_WAR: 60,                        // 报名门槛（基础武力）
    AI_WAR: { classic: 72, world: 75 }, // 电脑势力的派遣门槛
    COURTESY_WAR: 65,                   // 礼节性参赛：一人都不够门槛时派最强的一位
    AI_RULER_WAR: 85,                   // 电脑君主亲自下场的门槛
    RULER_FIGHTERS: ['康茂德'],
    MIN_ENTRANTS: 4, MAX_DRAW: 128,
    SEED: { level: 0.6, title: 1.5, titleCap: 3, reigning: 10, drillHall: 5 },
    COLLISION_W: [0, 16, 8, 4, 2],
    DRAW_TRIES: 24, SWAPS: 400,
    FINAL_BEST_OF: 3,
    INJURY: { base: 0.06, crit: 0.10, finisher: 0.06, medicine: 0.5, cap: 0.22, war: 5, months: 2, healerMonths: 1, healers: ['华佗', '盖伦'] },
    PRIZES: [
      { place: 1, gold: 400, prestige: 50, fame: 1, exp: 80, loyalty: 6, item: 'rare', skillP: 0.25, skillTier: [[3, 0.7], [4, 0.3]] },
      { place: 2, gold: 200, prestige: 25, fame: 0, exp: 50, loyalty: 4, item: 'uncommon', offers: 3, skillP: 0.15, skillTier: [[2, 1]] },
      { place: 3, gold: 100, prestige: 12, fame: 0, exp: 35, loyalty: 3, item: 'common', offers: 3, skillP: 0 },
    ],
    ENTRY: { exp: 20, expPerWin: 12, loyalty: 2 },
    HOST: { prestige: 20, order: 5, noRepeatYears: 2, minCityLevel: 2 },
    FIRST_HOST_CITY: { classic: 'luoyang', world: 'roma' },   // 只用于首届（§3.2）
    PRIZE_WEIGHT: { tourneyOnly: 3, shopRare: 1, upgrade: 2 },
    PREDICT: { gold: 60, prestige: 5, opensAt: 16 },
    SPONSOR: [
      { id: 'small', name: '助兴', gold: 100, prestige: 3 },
      { id: 'mid', name: '厚赠', gold: 300, prestige: 9, relation: 5 },
      { id: 'name', name: '冠名', gold: 800, prestige: 24, banners: true },
    ],
    RELICS: { title3: 'vajra' },        // 三冠得金刚杵；经典剧本没有五冠宝物
    BONDS: { rivalWar: 85, rivalP: 0.30, sameFactionAffinity: 10 },
    ROUND_NAMES: { playIn: '预赛', first: '首轮', 64: '六十四强', 32: '三十二强', 16: '十六强', 8: '八强', 4: '四强', 2: '决赛', third: '季军战' },
    PLAY_IN_FRACTION: 1 / 8,            // 首轮真正开打的场次不足 S/8 时叫「预赛」，下一轮才是「首轮」
    WIN_SCALE: 6,                       // winChance = 1 / (1 + e^(−Δ决斗武力 / 6))
    HOURS: { first: 10, last: 18.5, final: 20 },
    SLOTS,
    HOST_GATE: { hua: 'hua', roman: 'roman', persia: 'persia', indic: 'indic', nile: 'pylon', arabia: 'pylon', steppe: 'timber', oasis: 'timber', north: 'timber', wa: 'timber', han3: 'timber', nanhai: 'timber' },
    CROWN_STYLE: { roman: 'olive', persia: 'olive', arabia: 'olive', nile: 'olive', north: 'olive' },   // 其余授印绶
    // 观众与擂台的预算（§8.10）
    CROWD: { desktop: 2400, phone: 900 },
    LANTERN_HOUR: 17.5,
    slot(id) { return SLOTS.find(s => s.id === id) || null; },
    slotOfFamily(fam) { return SLOTS.find(s => s.family === fam) || null; },
  };
})();
