'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 贼巢里有谁（SG.HavenBand；design-v4/battle4/haven.js 是那座岛的规矩）
     SG.HavenBand(n, 种子) → 头目们 [{ name, war, intel, troops, troop, k, a, d, xp, late 在海上的船里, lead }]
   只算数字、不碰存档：战场测试（design-v4/battle4/check/haven.js）也读这一份。
   人是绰号，寇首的名字由贼巢给（史书上有名字的用史书上的）。后半是亲自出海去打：Sea.band / crew / hope / stormWhy / stormed。
   ========================================================================== */
(function () {
  const SG = (typeof window !== 'undefined' ? window : globalThis).SG; if (!SG) return;
  const NICK = ['独眼', '黑帆', '铁锚', '断桅', '海夜叉', '老鲨', '红巾', '浪里蛟', '翻江鳄', '夜潮'];
  const LOOKS = { 独眼: 4, 黑帆: 2, 铁锚: 3, 断桅: 1, 海夜叉: 1, 老鲨: 1, 红巾: 2, 浪里蛟: 4, 翻江鳄: 3, 夜潮: 2 };          // 战场上的模样（havenfx.js 的 HEAD）与头像相配
  // 声势 1–5：岸上几名头目、海上还有几名；一共多少兵（剿平所需的几倍：人多，但是乌合之众）；一兵的强弱、头目的攻与防、等级
  const B = SG.HavenBand = function (n, seed) {
    let q = 2166136261; for (const c of String(seed)) { q ^= c.charCodeAt(0); q = Math.imul(q, 16777619) >>> 0; } const R = () => { q = (q + 0x6D2B79F5) >>> 0; let t = Math.imul(q ^ q >>> 15, 1 | q); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    n = Math.max(1, Math.min(5, n | 0)); const T = B.T, home = T.home[n - 1], sea = T.sea[n - 1], m = home + sea, all = T.need(n) * T.share[n - 1], pool = NICK.slice(), sorts = ['shield', 'spear', 'bow', 'spear', 'shield', 'bow', 'shield', 'spear'], w = Array.from({ length: m }, (_, i) => (i ? 0.85 + 0.3 * R() : 1.45)), W = w.reduce((a, b) => a + b, 0);
    return w.map((v, i) => { const lead = !i, war = Math.round((lead ? 64 + 5 * n : 48 + 4 * n) + 9 * R()), nick = lead ? '寇首' : pool.splice(Math.floor(R() * pool.length), 1)[0]; return { name: nick, look: lead ? 0 : LOOKS[nick] || 1, war, intel: Math.round((lead ? 48 : 34) + 3 * n + 8 * R()), sex: 'm', troops: Math.round(all * v / W / 10) * 10, troop: lead ? 'shield' : sorts[i % sorts.length], k: T.k[n - 1], a: T.arm[n - 1], d: T.arm[n - 1], xp: T.xp(T.level[n - 1] + (lead ? 2 : 0)), r: (lead ? T.boss : T.mate)[n - 1].slice(), late: i >= home, lead }; });
  };
  B.NICK = NICK; B.T = { need: n => 2000 + 2000 * n, home: [3, 3, 5, 5, 5], sea: [1, 1, 1, 1, 2], share: [1.2, 1.2, 1.16, 1.15, 0.92], k: [.5, .5, .5, .5, .5], arm: [.70, .68, .66, .66, .68], level: [2, 3, 4, 5, 7],
    // 头目只会粗浅的几手，绝招只有寇首使得出
    mate: [[1, 0, 0, 0], [1, 1, 0, 0], [2, 1, 0, 0], [2, 1, 1, 0], [3, 1, 1, 0]], boss: [[2, 1, 1, 1], [2, 2, 1, 1], [3, 2, 1, 1], [3, 3, 2, 2], [4, 3, 3, 2]],
    xp: l => { let s = 0; for (let i = 1; i < l; i++) s += 200 + 40 * i; return s; } };

  // 胜算（0.05–0.97）：由四百七十场电脑对打量出来的 —— 每多一位武将、多三级、武力高十二、声势低一级，都比多带两成兵管用。L = [{ war, level, troops }]
  B.chance = function (n, L) {
    const m = L.length, men = L.reduce((a, x) => a + x.troops, 0); if (!m || !(men > 0)) return 0; const mean = f => L.reduce((a, x) => a + f(x) * x.troops, 0) / men, z = -.37 + 1.19 * 2 * Math.log(men / B.T.need(n)) + .87 * (mean(x => x.war) - 70) / 12 + .91 * (mean(x => x.level || 1) - 7) / 3 + 1.49 * (m - 3) - 1.16 * (n - 3);
    return Math.max(.05, Math.min(.97, 1 / (1 + Math.exp(-z))));
  };

  // ================================================================ 亲自去打（js/battle-rt.js 的 BattleRT.haven 开战；面板在 js/growth-sea-ui.js）==
  const Sea = SG.Sea; if (!Sea) return;
  const Gr = SG.Growth, G = () => SG.G, CUL = { haixia: 'wa', yilou: 'yi', lestai: 'seasia', malacca: 'seasia', nitrias: 'india', hormuz: 'arab', arabia: 'arab', coracesium: 'roman', crete: 'roman', kamara: 'sarmatian', rif: 'moor', chauci: 'german' };
  // 头像：独眼的蒙一只眼，红巾的扎红头巾 …（字段见 js/portrait-data.js）；没有列出的按姓名与文化生成
  const wild = { shape: 'bushy', thick: 1.3 }, LOOK = {
    寇首: { build: 1.18, skin: '#a87048', expr: 'fierce', face: { jaw: 1.18, brow: 1.1 }, eyes: 'sharp', brows: wild, beard: { style: 'full', len: 1.1 }, mustache: 'thick', hat: { type: 'turban', color: '#17141a' }, acc: ['earring'], marks: ['scar'], outfit: { type: 'robearmor', color: '#1d1a20', trim: '#c89a3e' } },
    独眼: { build: 1.12, skin: '#b07c52', expr: 'stern', brows: wild, beard: { style: 'short' }, mustache: 'droop', hat: 'none', hair: { style: 'wild' }, acc: ['eyepatch'], outfit: { type: 'jacket', color: '#4a3a30' } },
    黑帆: { build: 1.0, skin: '#a4754e', expr: 'sly', eyes: 'narrow', beard: { style: 'goatee' }, mustache: 'thin', hat: { type: 'turban', color: '#23262e' }, outfit: { type: 'jacket', color: '#2b2f3a' } },
    铁锚: { build: 1.2, neck: 1.35, skin: '#9a6a44', expr: 'stern', face: { w: 1.08, jaw: 1.22 }, brows: wild, beard: { style: 'bristle' }, mustache: 'bristle', hat: 'none', hair: { style: 'bald' }, acc: ['hoops'], outfit: { type: 'bare' } },
    断桅: { age: 52, skin: '#a87850', expr: 'stern', beard: { style: 'long', color: '#8e8880' }, mustache: 'droop', hat: { type: 'headband', color: '#6a5334' }, hair: { style: 'wild', color: '#8e8880' }, marks: ['scars'], outfit: { type: 'jacket', color: '#5a4a36' } },
    海夜叉: { build: 1.14, skin: '#8c6246', expr: 'fierce', eyes: 'round', brows: wild, beard: { style: 'bristle', color: '#7a3a22' }, mustache: 'bristle', hat: 'none', hair: { style: 'wild', color: '#6a3220' }, marks: ['warpaint'], outfit: { type: 'pelt', color: '#3a4a4a' } },
    老鲨: { age: 58, build: 1.06, skin: '#a06e4a', expr: 'sly', face: { hollow: .6, cheek: .7 }, beard: { style: 'goatee', color: '#d8d2c6' }, mustache: 'droop', hat: { type: 'headband', color: '#2e4a56' }, hair: { color: '#cfc8bc' }, marks: ['scar'], outfit: { type: 'jacket', color: '#3a5058' } },
    红巾: { age: 26, skin: '#c08a60', expr: 'smile', eyes: 'sharp', beard: 'none', mustache: 'none', hat: { type: 'turban', color: '#a8322a' }, acc: ['earring'], outfit: { type: 'jacket', color: '#7a2c24' } },
    浪里蛟: { age: 24, build: .96, skin: '#b88058', expr: 'calm', eyes: 'narrow', beard: 'none', mustache: 'thin', hat: { type: 'headband', color: '#24606a' }, hair: { locks: 2 }, marks: ['tattoo-yi'], outfit: { type: 'bare' } },
    翻江鳄: { build: 1.2, fat: .5, skin: '#8a5e3e', expr: 'fierce', face: { w: 1.1, jaw: 1.2 }, eyes: 'round', brows: wild, beard: { style: 'full' }, mustache: 'thick', hat: 'none', hair: { style: 'short' }, marks: ['scars'], outfit: { type: 'pelt', color: '#4a4430' } },
    夜潮: { age: 34, skin: '#a87a54', expr: 'calm', eyes: 'sleepy', beard: { style: 'stubble' }, mustache: 'thin', hat: { type: 'turban', color: '#3a3458' }, outfit: { type: 'jacket', color: '#2c2a44' } },
  };
  Sea.ROOM = 6; Sea.LEAST = 800; Sea.MORE = 1.5; Sea.FREED = 2;                   // 船上坐得下几位武将；最少多少兵；亲自打下来财货多五成；救出俘虏另得的声望
  // 岸上等着的是谁（同一处、同一回太平之间不变）→ [{ id, name, foe: 战场上的数值 }]
  Sea.band = function (k) {
    const n = Sea.level(k), h = Sea.haven(k); if (!n) return []; const L = B(n, k + ':' + (Gr.st().sea.h[k].q || 0)); if (h.chief) L[0].name = h.chief;
    return L.map((c, j) => ({ id: 900001 + j, name: c.name, war: c.war, intel: c.intel, pol: 20, cha: 30, sex: 'm', born: (G().year || 200) - 30 - (j * 7 + c.war) % 18, troops: c.troops, culture: CUL[k] || 'han', faction: -1, portrait: LOOK[c.lead ? '寇首' : c.name], foe: c }));
  };
  // 从哪座港出海、谁能上船 → { a, pool, pick 建议的人, need } 或 null。建议：每次添上最管用的一位，直到胜算过得去或船坐满
  Sea.crew = function (f, k) {
    const p = Sea.party(f, k); if (!p) return null; const pool = Sea.idle(f, p.a), pick = [];
    while (pick.length < Sea.ROOM && (!pick.length || Sea.hope(k, pick)[0] < .8)) { let e = null, v = -1; for (const x of pool) if (!pick.includes(x)) { const q = Sea.hope(k, pick.concat(x))[0] + x.troops * 1e-9; if (q > v) { v = q; e = x; } } if (!e) break; pick.push(e); }
    return { a: p.a, pool, pick, need: p.need };
  };
  Sea.stormWhy = function (f, k, L) {
    const w = Sea.clearWhy(f, k); if (w && !/需有兵/.test(w)) return w; if (!L || !L.length) return '请选出战的武将'; if (L.length > Sea.ROOM) return `船上只坐得下 ${Sea.ROOM} 位武将`;
    const p = Sea.crew(f, k), ok = p && new Set(p.pool.map(x => x.id)); return !ok || L.some(x => !ok.has(x.id)) ? '港中没有空闲的武将' : L.reduce((m, x) => m + x.troops, 0) < Sea.LEAST ? `至少带兵 ${Sea.LEAST}` : null;
  };
  // 胜算与它的说法 → [0–1, 'good' | 'even' | 'poor' | 'lose']
  Sea.hope = (k, L) => { const p = L.length ? B.chance(Sea.level(k), L) : 0; return [p, p >= .72 ? 'good' : p >= .45 ? 'even' : p >= .2 ? 'poor' : 'lose']; };
  // 打完：r = { win, killed 杀了几成, freed }；各人的兵与经验已由战场那边写好
  Sea.stormed = function (f, k, a, L, r) {
    const n = Sea.level(k); for (const x of L) x.moved = true; Sea.stats.storms = (Sea.stats.storms || 0) + 1;
    if (r.win) return Object.assign(Sea.razed(f, k, a, Sea.MORE, r.freed ? Sea.FREED : 0), { win: true, gens: L });
    const h = Gr.st().sea.h[k]; if (h) h.s = Math.max(.5, Math.round(h.s * (1 - .7 * Math.min(1, r.killed || 0)) * 100) / 100); if (SG.Events) SG.Events.emit('growth:sea', 'repelled', { h: k, f, a: a.id }); return { ok: true, win: false, gens: L, n, now: Sea.level(k) };
  };
})();
