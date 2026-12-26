'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 匪寨里有谁（SG.LairBand；design-v4/battle4/lair.js 是那座山的规矩）
     SG.LairBand(n, 种子) → 头目们 [{ name, look, war, intel, troops, troop, k, a, d, xp, r, lead }]
   只算数字、不碰存档：战场测试（design-v4/battle4/check/lair.js）也读这一份。
   绰号取自黑山诸部：声音大的叫雷公，骑白马的叫白骑，眼睛大的叫大目。后半是亲自带兵上山：SG.Lair.level / band / crew / hope / why / stormed。
   存档只多一格 city.gr.lw（吃过败仗，弱了几级）；寨子散了就没有了。立寨的月份由余月反推，不另存。
   ========================================================================== */
(function () {
  const SG = (typeof window !== 'undefined' ? window : globalThis).SG; if (!SG) return;
  const NICK = ['雷公', '白骑', '大目', '羝根', '浮云', '白雀', '青牛角', '黄龙', '五鹿'], LOOKS = { 雷公: 1, 白骑: 2, 大目: 3, 羝根: 4, 浮云: 2, 白雀: 3, 青牛角: 1, 黄龙: 4, 五鹿: 3 };        // 战场上的模样（lairfx.js 的 HEAD）与头像相配
  // 声势 1–5：几名头目、一共多少兵（剿平所需的几倍）；一兵的强弱、头目的攻与防、等级
  const B = SG.LairBand = function (n, seed) {
    let q = 2166136261; for (const c of String(seed)) { q ^= c.charCodeAt(0); q = Math.imul(q, 16777619) >>> 0; } const R = () => { q = (q + 0x6D2B79F5) >>> 0; let t = Math.imul(q ^ q >>> 15, 1 | q); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    n = Math.max(1, Math.min(5, n | 0)); const T = B.T, m = T.men[n - 1], all = T.need(n) * T.share[n - 1], pool = NICK.slice(), sorts = ['shield', 'bow', 'spear', 'spear', 'shield', 'spear', 'bow'], w = Array.from({ length: m }, (_, i) => (i ? 0.85 + 0.3 * R() : 1.4)), W = w.reduce((a, b) => a + b, 0);
    return w.map((v, i) => { const lead = !i, war = Math.round((lead ? 64 + 5 * n : 48 + 4 * n) + 9 * R()), nick = lead ? '寨主' : pool.splice(Math.floor(R() * pool.length), 1)[0]; return { name: nick, look: lead ? 0 : LOOKS[nick] || 1, war, intel: Math.round((lead ? 46 : 34) + 3 * n + 8 * R()), sex: 'm', troops: Math.round(all * v / W / 10) * 10, troop: sorts[i % sorts.length], k: T.k[n - 1], a: T.arm[n - 1], d: T.arm[n - 1], xp: T.xp(T.level[n - 1] + (lead ? 2 : 0)), r: (lead ? T.boss : T.mate)[n - 1].slice(), lead }; });
  };
  B.NICK = NICK; B.T = { need: n => 2000 + 1500 * n, men: [2, 3, 4, 5, 6], share: [.85, .88, .92, .82, .66], k: [.42, .43, .43, .42, .42], arm: [.58, .60, .62, .60, .58], level: [2, 3, 4, 5, 7],
    mate: [[1, 0, 0, 0], [1, 1, 0, 0], [2, 1, 0, 0], [2, 1, 1, 0], [3, 1, 1, 0]], boss: [[2, 1, 1, 1], [2, 2, 1, 1], [3, 2, 1, 1], [3, 3, 2, 2], [4, 3, 3, 2]],
    xp: l => { let s = 0; for (let i = 1; i < l; i++) s += 200 + 40 * i; return s; } };
  // 胜算（0.05–0.97）：由两千五百场电脑对打量出来的 —— 说七成八的，打下来七成六。最管用的是多一位武将，其次是兵；声势几级，约要几加一到几加二位武将。L = [{ war, level, troops }]
  B.chance = function (n, L) {
    const m = L.length, men = L.reduce((a, x) => a + x.troops, 0); if (!m || !(men > 0)) return 0; const mean = f => L.reduce((a, x) => a + f(x) * x.troops, 0) / men, z = (n < 2 ? -.45 : -.99) + 1.25 * 2 * Math.log(men / B.T.need(n)) + 1.10 * (mean(x => x.war) - 70) / 12 + 1.02 * (mean(x => x.level || 1) - 7) / 3 + 2.31 * (m - 3) - 2.22 * (n - 3);
    return Math.max(.05, Math.min(.97, 1 / (1 + Math.exp(-z))));
  };

  // ================================================================ 亲自去打（js/battle-rt.js 的 BattleRT.lair 开战；面板在 js/growth-lair-ui.js）==
  const T = SG.Trade, Gr = SG.Growth; if (!T || !Gr) return;
  const G = () => SG.G, LIFE = 24, born = c => G().monthIndex + (c.gr.la || 0), hash = (a, b) => { let h = Math.imul(a + 17, 73856093) ^ Math.imul(b + 5, 19349663); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  // 头像：雷公一脸怒容，白骑系白巾，大目圆睁双眼 …（字段见 js/portrait-data.js）；衣着与战场上的一样：皮裘、粗布、旧甲
  const wild = { shape: 'bushy', thick: 1.3 }, LOOK = {
    寨主: { build: 1.2, skin: '#a87850', expr: 'fierce', face: { jaw: 1.2, brow: 1.1 }, eyes: 'sharp', brows: wild, beard: { style: 'full', len: 1.15 }, mustache: 'thick', hat: { type: 'headband', color: '#8a2a20' }, hair: { style: 'wild' }, marks: ['scar'], outfit: { type: 'pelt', color: '#4a3a2a', trim: '#c89a3e' } },
    雷公: { build: 1.16, skin: '#b07c54', expr: 'fierce', eyes: 'round', brows: wild, beard: { style: 'bristle' }, mustache: 'bristle', hat: 'none', hair: { style: 'wild' }, outfit: { type: 'pelt', color: '#5a4630' } },
    白骑: { build: 1.0, skin: '#c89870', expr: 'calm', eyes: 'narrow', beard: 'none', mustache: 'thin', hat: { type: 'headband', color: '#e6e0d0' }, outfit: { type: 'jacket', color: '#6a6a62' } },
    大目: { build: 1.08, skin: '#b8865c', expr: 'stern', eyes: 'round', brows: wild, beard: { style: 'short' }, mustache: 'droop', hat: { type: 'headband', color: '#4a5a34' }, outfit: { type: 'jacket', color: '#4e5236' } },
    羝根: { age: 50, build: 1.05, skin: '#a87a52', expr: 'sly', face: { hollow: .5 }, beard: { style: 'long', color: '#8a8478' }, mustache: 'droop', hat: 'none', hair: { style: 'wild', color: '#8a8478' }, outfit: { type: 'pelt', color: '#6a5a44' } },
    浮云: { age: 25, build: .95, skin: '#c4946a', expr: 'smile', eyes: 'sharp', beard: 'none', mustache: 'none', hat: { type: 'headband', color: '#5a7a8a' }, hair: { locks: 2 }, outfit: { type: 'jacket', color: '#4a5a62' } },
    白雀: { age: 28, build: .98, skin: '#c89a72', expr: 'sly', eyes: 'narrow', beard: { style: 'goatee' }, mustache: 'thin', hat: { type: 'headband', color: '#d8d2c0' }, outfit: { type: 'jacket', color: '#7a6a50' } },
    青牛角: { build: 1.22, neck: 1.3, skin: '#9c6c46', expr: 'stern', face: { w: 1.08, jaw: 1.22 }, brows: wild, beard: { style: 'full' }, mustache: 'thick', hat: 'none', hair: { style: 'short' }, marks: ['scars'], outfit: { type: 'pelt', color: '#3e463a' } },
    黄龙: { build: 1.12, skin: '#b48258', expr: 'fierce', eyes: 'sharp', brows: wild, beard: { style: 'short' }, mustache: 'thick', hat: { type: 'headband', color: '#c89a2e' }, outfit: { type: 'jacket', color: '#7a5a24' } },
    五鹿: { age: 40, build: 1.02, skin: '#ac7c56', expr: 'calm', beard: { style: 'stubble' }, mustache: 'droop', hat: 'none', hair: { style: 'wild' }, marks: ['scar'], outfit: { type: 'pelt', color: '#6e5636' } },
  };
  const Lair = SG.Lair = { ROOM: 6, LEAST: 800, MORE: 1.5, JOIN: .25, stats: { storms: 0, won: 0 } };          // 山路窄，最多几位武将；一人最少多少兵；赃物夺回来财货多五成；降了的寨兵几成跟着走
  // 声势 1–5：立得越久、天下被剿散的匪寨越多（残匪都来投奔），人越多；吃过败仗就弱下去
  Lair.level = function (c) { if (!c || !c.gr || !c.gr.la) return 0; const f = G().player, F = f >= 0 ? Gr.fac(f) : null, won = F && F.st ? F.st.lairs || 0 : 0; return Math.max(1, Math.min(5, Math.floor(1 + hash(c.id, born(c)) * 1.2 + Math.max(0, LIFE - c.gr.la) / 9 + Math.min(1.8, won / 5) - (c.gr.lw || 0)))); };
  // 寨里是谁（同一座寨子一直是这些人）→ [{ id, name, foe: 战场上的数值 }]
  Lair.band = function (c) {
    const n = Lair.level(c); if (!n) return []; let cul = 'han'; try { cul = SG.CultureArt && SG.CultureArt.cultureOfCity ? SG.CultureArt.cultureOfCity(c) : SG.WorldData && c.key && G().scenario === 'world' ? SG.WorldData.cultureOfCity(c.key) || 'han' : 'han'; } catch (e) { /* 汉人 */ }
    return B(n, 'l' + c.id + ':' + born(c)).map((b, j) => ({ id: 900001 + j, name: b.name, war: b.war, intel: b.intel, pol: 20, cha: 30, sex: 'm', born: (G().year || 200) - 28 - (j * 7 + b.war) % 18, troops: b.troops, culture: cul, faction: -1, portrait: LOOK[b.name], foe: b }));
  };
  // 谁能去（本城与相邻各城的闲将）、建议哪几位：每次添上最管用的一位，直到胜算过得去或坐满
  Lair.crew = function (f, c) {
    const g = G(), m = g.monthIndex, near = x => x.city === c.id && c.owner === f || c.links.includes(x.city), pool = g.generalsOf(f).filter(x => !x.dead && !x.moved && near(x) && x.troops >= Lair.LEAST && !(x.away && x.away.until > m) && !(x.injury && x.injury.away && x.injury.until > m)).sort((x, y) => y.troops - x.troops || y.war - x.war), pick = [];
    while (pick.length < Lair.ROOM && (!pick.length || Lair.hope(c, pick)[0] < .8)) { let e = null, v = -1; for (const x of pool) if (!pick.includes(x)) { const q = Lair.hope(c, pick.concat(x))[0] + x.troops * 1e-9; if (q > v) { v = q; e = x; } } if (!e) break; pick.push(e); }
    return { pool, pick, need: B.T.need(Lair.level(c)) };
  };
  Lair.why = function (f, c, L) {
    if (!c.gr.la) return '这里没有匪寨'; if (!L || !L.length) return '请选出战的武将'; if (L.length > Lair.ROOM) return `山路窄，最多带 ${Lair.ROOM} 位武将`; const ok = new Set(Lair.crew(f, c).pool.map(x => x.id)); return L.some(x => !ok.has(x.id)) ? '近旁没有空闲的武将' : null;
  };
  // 胜算与它的说法 → [0–1, 'good' | 'even' | 'poor' | 'lose']
  Lair.hope = (c, L) => { const p = L.length ? B.chance(Lair.level(c), L) : 0; return [p, p >= .72 ? 'good' : p >= .45 ? 'even' : p >= .2 ? 'poor' : 'lose']; };
  Lair.gold = (c, goods) => Math.round((60 + 60 * Lair.level(c)) * (goods ? Lair.MORE : 1));
  // 打完：r = { win, killed 杀了几成, left 还活着多少寨兵, goods 赃物夺回来没有, yield 寨主倒下、众人放下兵器 }；各人的兵与经验已由战场那边写好
  Lair.stormed = function (f, c, L, r) {
    const n = Lair.level(c); for (const x of L) x.moved = true; Lair.stats.storms++;
    if (!r.win) { c.gr.lw = Math.round(((c.gr.lw || 0) + .4 + 1.6 * Math.min(1, r.killed || 0)) * 100) / 100; Gr.st().rv = (Gr.st().rv || 0) + 1; return { ok: true, win: false, gens: L, n, now: Lair.level(c) }; }
    const gold = Lair.gold(c, r.goods); let join = Math.round((r.left || 0) * Lair.JOIN), in0 = join; for (const x of L.slice().sort((a, b) => a.troops - b.troops)) { const k = Math.max(0, Math.min(join, SG.maxTroops(x) - x.troops)); x.troops += k; join -= k; } T.broken(f, c, gold, n - 1); Lair.stats.won++;
    return { ok: true, win: true, gens: L, n, gold, join: in0 - join, goods: !!r.goods };
  };
})();
