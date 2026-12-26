'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世 · 铁匠铺打造兵器（SG.Growth.gear；IMPLEMENTATION §6.10，数字 GrowthData.GEAR 与 N.gearmake）
     造出来的一件 = 一张图样（目录里的良品）+ 品级（精工 百炼 神工 天工）+ 一样长处。编号本身就写明了：mk:品级:长处:图样
       —— 存档里仍只有编号；SG.Items 见到 mk: 就到这里来问（Items.maker），名字、数值、品级、画像都由编号推出来
     cards(c, slot, g) → 三张 { id, item, trait }：同一城同一格在造成之前不变；三张各有不同的长处，尽量不同的样式
     bill(c, slot, g, id) → SG.Cost 的账单；动工后 city.gr.mk = { id, f, n 总月数, left }，一铺一次一件
     电脑：每季看一次，铺子够高、金有余就造一件（见 ai）
   有名的神兵不能造，只能寻得。本文件不碰画面。
   ========================================================================== */
(function () {
  const SG = window.SG, Gr = SG.Growth, I = SG.Items, D = SG.GrowthData; if (!Gr || !I || !D || !D.GEAR) return;
  const W = D.GEAR, N = Gr.N.gearmake, G = () => SG.G, on = Gr.on, C = () => SG.Cost, F = f => Gr.fac(f);
  const GRADES = ['uncommon', 'rare', 'epic', 'legendary'], MARK = ['精工', '百炼', '神工', '天工'], SLOTS = ['weapon', 'offhand', 'armour', 'helmet', 'mount', 'treasure'];
  // 长处：名字与它加的数（× N.trait[品级]）
  const TRAIT = {
    weapon: { sharp: ['锋利', { atk: 2 }], keen: ['会心', { crit: 1.5 }], pierce: ['破甲', { armorBreak: 4 }], answer: ['反击', { counter: 4 }], dash: ['冲阵', { charge: 3 }], fit: ['趁手', { war: 1 }] },
    offhand: { first: ['先发', { first: 3 }], guard: ['护身', { counterGuard: 4 }], hard: ['坚实', { def: 3 }], keen: ['会心', { crit: 1.5 }] },
    armour: { hard: ['坚实', { def: 3 }], broad: ['厚重', { dHp: 3 }], awe: ['威仪', { awe: 3 }], calm: ['沉稳', { critRes: 3 }] },
    helmet: { hard: ['坚实', { def: 2 }], heart: ['鼓气', { morale: 3 }], awe: ['威仪', { awe: 2 }], wise: ['明慧', { intel: 1 }] },
    mount: { dash: ['冲阵', { charge: 4 }], away: ['脱身', { escape: 8 }], swift: ['疾驰', { dMove: 2 }], hard: ['坚实', { def: 2 }] },
    treasure: { wise: ['智略', { intel: 1, tac: 1 }], rule: ['治理', { pol: 1.5 }], fame: ['声望', { fame: 3 }], voice: ['口才', { dip: 3 }], heart: ['鼓气', { morale: 3 }], teach: ['教习', { train: 2 }] },
  };
  const KEEP = new Set(['mob', 'ease', 'hard', 'fireWeak', 'reward']);   // 不随品级放大的
  const Ge = Gr.gear = { GRADES, SLOTS, TRAIT, MARK, stats: {} };
  Ge.parse = id => { const p = String(id).split(':'); return p[0] === 'mk' && p.length === 4 ? { g: +p[1], t: p[2], base: p[3] } : null; };
  Ge.id = (g, t, base) => 'mk:' + g + ':' + t + ':' + base;
  // 由编号推出一件
  function make(id) {
    const p = Ge.parse(id), b = p && I.get(p.base); if (!b || !(p.g >= 0 && p.g < 4)) return null; const tr = (TRAIT[b.slot] || {})[p.t]; if (!tr) return null;
    const st = {}, r = v => (v > 0 ? Math.max(1, Math.round(v)) : Math.round(v)); for (const k in b.stats || {}) { const v = b.stats[k]; st[k] = typeof v !== 'number' || KEEP.has(k) || v < 0 || Math.abs(v) < 1 ? v : r(v * N.mult[p.g]); }
    for (const k in tr[1]) st[k] = (typeof st[k] === 'number' ? st[k] : 0) + r(tr[1][k] * N.trait[p.g]);
    return Object.assign({}, b, { id, name: MARK[p.g] + '·' + b.name, rarity: GRADES[p.g], stats: st, req: null, unique: false, bound: false, price: null, value: N.value[p.g], ability: null, availability: {}, made: p.g, base: p.base, trait: p.t });
  }
  I.maker(make);
  Ge.trait = (slot, t) => { const x = (TRAIT[slot] || {})[t]; return x ? { name: x[0], stats: x[1] } : null; };
  Ge.grade = g => W.grades[GRADES[g]];
  Ge.open = (c, g) => Gr.level(c, 'smith') + (Gr.knows(c.owner, 'bailian') ? 1 : 0) >= Ge.grade(g).smithy;

  const sid = () => (G().scenario === 'world' ? 'world' : 'classic'); let base = null, baseSid = '';
  const designs = () => { if (!base || baseSid !== sid()) { baseSid = sid(); base = I.all().filter(x => x.rarity === 'uncommon' && !x.bound && x.availability && x.availability[baseSid] && x.availability[baseSid].kind === 'shop'); } return base; };
  Ge.cards = function (c, slot, g) {
    const tag = [G().growth.seed, c.id, slot, g, c.gr.mn || 0].join('|'), h = s => Gr.hash(tag + '|' + s), cul = c.culture || 'han', all = designs().filter(x => x.slot === slot);
    let l = all.filter(x => x.culture === cul); if (!l.length) l = all;
    l = l.slice().sort((a, b) => h(a.id) - h(b.id)); const out = [], seen = new Set(); for (const pass of [0, 1]) for (const x of l) { if (out.length >= 3) break; if (out.includes(x) || !pass && seen.has(x.type)) continue; out.push(x); seen.add(x.type); }
    const T = Object.keys(TRAIT[slot]).sort((a, b) => h(a) - h(b)); let k = 0; while (out.length && out.length < 3) out.push(out[k++]);   // 图样不足三张时换长处
    return out.map((x, i) => { const id = Ge.id(g, T[i], x.id); return { id, item: I.get(id), trait: T[i] }; });
  };
  // 本国谁拿着最合用 → { gen, d }
  Ge.best = function (f, id) { let b = null; const it = I.get(id); for (const x of G().generalsOf(f)) { if (x.dead) continue; const cur = I.Gear && I.Gear.item ? I.Gear.item(x, it.slot) : null, d = I.score(x, id) - (cur ? I.score(x, cur.id) : 0); if (!b || d > b.d) b = { gen: x, d }; } return b && b.d > 0 ? b : null; };
  Ge.parts = (slot, g) => { const n = {}, w = Ge.grade(g); for (const m in W.slots[slot]) n[m] = W.slots[slot][m] * w.times; if (w.treasures) n.treasure = w.treasures; return n; };
  Ge.bill = function (c, slot, g, id) {
    const w = Ge.grade(g), need = Ge.parts(slot, g);
    return { kind: 'gear', title: '打造', icon: 'gr.forge', city: c, step: 1, min: 1, max: 1, noRepeat: true, need: q => (q ? need : {}), gold: q => (q ? w.gold : 0), months: q => (q ? w.months : 0),
      limits: () => [{ ok: Ge.open(c, g), text: `铁匠铺需 ${w.smithy} 级`, way: 'smith' }, { ok: !c.gr.mk, text: '铺子正忙着' }],
      run: () => { c.gr.mk = { id, f: c.owner, n: w.months, left: w.months }; c.gr.mn = (c.gr.mn || 0) + 1; Ge.stats.begun = (Ge.stats.begun || 0) + 1; if (SG.Events) SG.Events.emit('growth:gear', c, id, 'begin'); return true; } };
  };

  // ================================================================ 每月 --
  function month(ctx) {
    const g = ctx.g, mi = g.monthIndex;
    for (const c of g.cities) {
      const k = c.gr && c.gr.mk; if (!k) continue; if (c.owner !== k.f) { delete c.gr.mk; continue; } if (--k.left > 0) continue; delete c.gr.mk;
      const p = Ge.parse(k.id), uid = I.make ? I.make(k.f, k.id) : null; if (uid === null) continue; Ge.stats.made = (Ge.stats.made || 0) + 1;
      const y = Gr.staff(k.f, 'eng').find(x => x.city === c.id) || Gr.governor(c); if (y && Gr.exp) Gr.exp(y, 'build', N.exp[p.g]);
      if (k.f === g.player) { if (ctx.growth) (ctx.growth.gear || (ctx.growth.gear = [])).push([uid, c.id]); ctx.news.push(`${c.name}的铁匠铺造成了${I.get(k.id).name}。`); }
      if (SG.Events) SG.Events.emit('growth:gear', c, k.id, 'done', uid);
    }
    for (const fa of g.factions) if (fa.alive && fa.id !== g.player && F(fa.id) && (mi + fa.id) % N.ai[0] === 0) ai(g, fa.id);
  }
  // 电脑：金有余、铺子空着就造；先给最缺的那一格
  function ai(g, f) {
    const x = F(f), c = g.citiesOf(f).filter(y => !y.gr.mk).sort((a, b) => Gr.level(b, 'smith') - Gr.level(a, 'smith'))[0]; if (!c) return; let q = -1; for (let i = 3; i >= 0; i--) if (Ge.open(c, i) && x.gold > Ge.grade(i).gold * N.ai[1] + N.ai[2] && (x.tre || 0) >= Ge.grade(i).treasures * 2) { q = i; break; } if (q < 0) return;
    const k = Gr.rng('gear', f), slot = SLOTS[[0, 0, 0, 1, 2, 2, 3, 4, 4, 5][k.int(10)]], l = Ge.cards(c, slot, q).map(y => ({ y, b: Ge.best(f, y.id) })).filter(y => y.b).sort((a, b) => b.b.d - a.b.d)[0]; if (!l) return;
    const b = Ge.bill(c, slot, q, l.y.id), al = { move: true, buy: true }; C().pay(b, C().solve(b, 1, al), al);
  }
  Gr.parts.push({ install(A) { A.on('income', month, { owner: 'growth-gear', when: on, order: 92 }); } }); Gr.reinstall();
})();
