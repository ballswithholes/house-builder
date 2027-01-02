'use strict';
/* ==========================================================================
   SG.DuelPlug —— 会战中途「亲自应战」的插座：战场（design-v4/battle4/challenge.js）递来一张名帖，这里请出格斗游戏打一场，把结果送回去。
   换一款格斗游戏：SG.DuelPlug.use({ name, play(card) → Promise<result> })。约定全文见 design-v4/DUEL-PLUG.md
     card    { me, foe, chance, under, limit, terrain, skill }
             me / foe { id, name, en, war, intel, lv, hp 0–1, rage 0–1, color, culture, art, power 每击倍率, gen 本局武将 }
             skill 0–100 电脑对手的本领；limit 秒数；ready() 画面备好时叫一声，对峙图才被斩开，兑现时再开打（不叫则两秒半后自开，插件可用 wait 毫秒数放宽；转场见 js/duel-cut.js）
     result  { win: 1 我胜 | 0 我败 | -1 时间到, me: 剩余体力 0–1, foe: 剩余体力 0–1 }；返回 null 或抛错 = 没打成，换自带的单挑；{ off: 1 } = 玩家自己退出，不再换，战场照旧自己打
   没有另装时用自带的单挑（js/duel-game.js）。
   ========================================================================== */
(function (SG) {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
  const K = { stat: 0.3, foe: { easy: 0.25, normal: 0.4, hard: 0.6 } };   // stat：战场上的强弱有几成带进格斗；foe：电脑本领放宽到几成（按难度）
  // 战场的地 → 格斗场地
  const LAND = { forest: 'Forest', pass: 'Hill', river: 'River', shore: 'River', lair: 'Forest', haven: 'River' };
  const war = g => clamp(num(g && g.war, 50), 1, 120);
  // 格斗里两人每击之比 × 体力之比，凑成战场强弱比的 e^(stat·r)：强者仍强，弱者有得打
  function powers(card) {
    const D = SG.DuelGame, a = war(card.me.gen), b = war(card.foe.gen), have = D && D.damage ? D.damage(1, a, b) / D.damage(1, b, a) * clamp(card.me.hp, 0.05, 1) / clamp(card.foe.hp, 0.05, 1) : 1, q = Math.sqrt(Math.exp(K.stat * num(card.r, 0)) / have);
    return [clamp(q, 0.4, 2.5), clamp(1 / q, 0.4, 2.5)];
  }
  const skillOf = (w, diff) => Math.round(35 + (w - 35) * (K.foe[diff] || K.foe.normal));
  const en = zh => { try { return SG.I18n && SG.I18n.isEn() ? SG.I18n.t(zh) : zh; } catch (e) { return zh; } };
  // 战场的名帖 → 给格斗游戏的名帖
  function card(c, find, L) {
    const g = SG.G, one = q => { const gen = find(q.uid); if (!gen) throw new Error('duel: nobody with number ' + q.uid); const f = g && g.factions ? g.factions[gen.faction] : null; let cul = 'han', art = ''; try { cul = gen.culture || (SG.WorldData && SG.WorldData.cultureOfGeneral ? SG.WorldData.cultureOfGeneral(gen.name) : '') || 'han'; } catch (e) { /* 汉式 */ } try { art = SG.PaintChar && SG.PaintChar.has(gen) ? SG.PaintChar.face(gen, 512) : ''; } catch (e) { /* 没有画像 */ } return { id: gen.id, name: gen.name, en: en(gen.name), war: num(q.war, gen.war | 0), intel: num(q.intel, gen.intel | 0), lv: q.lv | 0, hp: clamp(num(q.hp, 1), 0.02, 1), rage: clamp(num(q.rage, 0), 0, 1), side: q.side, color: f && f.color || '', culture: cul, art, gen }; };
    const o = { me: one(c.me), foe: one(c.foe), chance: c.p, r: c.r, under: !!c.under, limit: c.limit || 60, terrain: LAND[L && L.land && L.land.k] || 'Plain', place: { scene: L && L.scene || 'field', land: L && L.land && L.land.k || '', snow: num(L && L.land && L.land.snow, 0), dry: num(L && L.land && L.land.dry, 0), season: num(L && L.season, 0) } }; [o.me.power, o.foe.power] = powers(o); o.skill = skillOf(war(o.foe.gen), g && g.difficulty); return o;
  }
  // ---- 自带的单挑 ----
  const own = {
    name: 'built-in',
    options(c) { const T = SG.Terrain || {}, sp = x => (SG.Specials ? SG.Specials.of(x.gen) : null), who = x => ({ gen: x.gen, side: x.side, color: x.color || (x === c.me ? '#73bfff' : '#ff806b'), culture: x.culture }); return { a: who(c.me), b: who(c.foe), playerSide: 0, terrain: T[c.terrain] !== undefined ? T[c.terrain] : T.Plain, special: { a: sp(c.me), b: sp(c.foe) }, start: [c.me.hp, c.foe.hp], power: [c.me.power, c.foe.power], rage: [c.me.rage * 50, c.foe.rage * 50], wit: [0, c.skill], limit: c.limit, aiKnow: new Map(), onReady: c.ready, brief: true }; },
    async play(c) { return this.read(await SG.DuelGame.play(this.options(c))); },
    read(r) { if (!r || r.kind === 'skip') return null; const f = (v, m) => clamp(num(v, 0) / (m || 100), 0, 1); return { win: r.kind === 'time' ? -1 : r.winner === 0 ? 1 : 0, me: f(r.hpA, r.maxA), foe: f(r.hpB, r.maxB) }; }
  };
  let plug = own;
  const tidy = r => { if (!r || ![1, 0, -1].includes(r.win)) return null; const o = { win: r.win, me: clamp(num(r.me, r.win === 0 ? 0 : 1), 0, 1), foe: clamp(num(r.foe, r.win === 1 ? 0 : 1), 0, 1) }; if (o.win === 1) o.foe = 0; if (o.win === 0) o.me = 0; return o; };
  SG.DuelPlug = {
    K, own, card, powers, skillOf, tidy,
    get name() { return plug.name; },
    get wait() { return plug === own ? 60000 : clamp(num(plug.wait, 2500), 0, 60000); },   // 对峙图最多等多久（毫秒）：会叫 ready() 的游戏请报上自己的加载上限 wait
    use(p) { if (!p || typeof p.play !== 'function') throw new Error('DuelPlug.use needs { name, play(card) }'); plug = p; return () => { if (plug === p) plug = own; }; },
    // 打一场。另装的游戏出错就换自带的；自带的也不成便是 null（战场自己打完）
    async play(c) { for (const p of plug === own ? [own] : [plug, own]) { try { const a = await p.play(c); if (a && a.off) return null; const r = tidy(a); if (r) return r; } catch (e) { console.error('duel (' + p.name + '):', e); } } return null; }
  };
})(window.SG = window.SG || {});
