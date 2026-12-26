'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世 · 寻访所得的器物（SG.Growth.finds；design-v4/PLANNED.md §3，数字 N.find）
     每一次寻访（城里派人搜索一次，或「访贤」每月一次）都可能寻得一件器物；机会与好坏都随寻访者的智力
       凡品 良品 —— 常见；珍品 —— 少见；神品 —— 罕见（神工的旧作，或有名的神兵）
       有名的神兵与天宝散在各自的来处：只在同一地域寻得到，离来处越近、寻访者越有智，越容易；世上只有一件，有主的寻不到
     odds(x, once) → { p 寻得器物的机会, epic, rare }      legends(c) → [{ id, near 0–1, city }] 本城一带寻得到的名器
     seek(c, x, once) → { item: uid, id, name, rarity } | null       telling(g) → 本月老人说起的名器 | null
   别国也寻：珍品以上归他的府库，其余折成金。本文件不碰画面。
   ========================================================================== */
(function () {
  const SG = window.SG, Gr = SG.Growth, I = SG.Items, N = Gr && Gr.N.find; if (!N || !I || !I.make || !Gr.gear) return;
  const G = () => SG.G, on = Gr.on, Ge = Gr.gear, SLOT = [['weapon', 3], ['offhand', 1], ['armour', 2], ['helmet', 1.5], ['mount', 1], ['treasure', 2]], WSUM = SLOT.reduce((s, x) => s + x[1], 0);
  // 名器的来处（城的键；第一个在这张图上的算）。写着「hidden」的以目录里的那座城为准
  const ORIGIN = {
    chitu: ['wuwei'], qinglong: ['jiangling'], fangtian: ['jinyang'], shemao: ['beiping'], wugetengjia: ['yunnan'], clava: ['roma'], kusanagi: ['yamatai', 'kuna'], jinglu: ['meiji', 'pingyang'], hundiangong: ['temu', 'oceo'],
    pishamen: ['yutian'], gorz: ['rhagae', 'ctesiphon'], lughspear: ['tara'], donar: ['marcomannia'], aressword: ['iazyges', 'tanais'], aethiopsbow: ['meroe'],
  };
  const Fi = Gr.finds = { ORIGIN, stats: {} };
  const int = x => Gr.civ(x, 'intel'), sid = g => (g.scenario === 'world' ? 'world' : 'classic'), pick = (l, k) => l[k.int(l.length)];
  const dated = (a, g) => { if (!a.from) return true; const p = String(a.from).split('-'); return g.year * 12 + g.month >= +p[0] * 12 + +p[1]; };
  // 世上还没有的名器与它们的来处
  function lost(g) {
    const out = [], wait = new Set(SG.Debuts && SG.Debuts.queue ? SG.Debuts.queue(g).map(x => x.name) : []);
    for (const it of I.all()) {
      const t = I.tier(it.id); if (t < 3 || I.count(it.id) > 0) continue; const a = (it.availability || {})[sid(g)]; if (!a || !['hidden', 'signature', 'ruler'].includes(a.kind) || !dated(a, g)) continue;
      if (a.holder && (wait.has(a.holder) || g.generals.some(y => y.name === a.holder && !y.dead))) continue;   // 原主还在世，或还没出世
      const c = (a.city ? [a.city] : ORIGIN[it.id] || []).map(k => g.cityByKey(k)).find(Boolean); if (c) out.push({ id: it.id, t, c });
    }
    return out;
  }
  let memo = null; const all = g => { if (!memo || memo.g !== g || memo.m !== g.monthIndex) memo = { g, m: g.monthIndex, l: lost(g) }; return memo.l; };
  function near(c, o) { if (Gr.info(c).region !== Gr.info(o).region) return 0; const h = SG.Trade && SG.Trade.hops ? SG.Trade.hops(o.id, c.id) : c === o ? 0 : 1; return Math.max(N.near[1], 1 - N.near[0] * h); }
  Fi.legends = c => (on() && c ? all(G()).filter(x => I.count(x.id) === 0).map(x => ({ id: x.id, t: x.t, near: near(c, x.c), city: x.c.id })).filter(x => x.near > 0) : []);
  Fi.odds = function (x, once) { const v = int(x), t = v / 100; return { p: (N.p[0] + v / N.p[1] * (once ? N.once : 1)) * (I.hunt ? I.hunt(x) : 1), epic: N.epic[0] + N.epic[1] * t * t, rare: N.rare[0] + N.rare[1] * t }; };
  // 寻宝的本事：宝物上的「寻访」与寻宝之能；孙坚与玉玺有缘
  const luck = (x, id) => (I.hunt ? I.hunt(x) : 1) * (x.name === '孙坚' && id === 'chuanguoxi' ? 2 : 1);
  const legendP = (l, x, once) => N.legend[l.t - 3] * Math.pow(int(x) / 70, 2) * l.near * luck(x, l.id) * (once ? N.once : 1);
  Fi.legendP = legendP;
  // 平常的一件：文化随城，格子随机
  function plain(c, r, k) {
    let v = k.next() * WSUM, slot = 'weapon'; for (const s of SLOT) { v -= s[1]; if (v <= 0) { slot = s[0]; break; } } const cul = c.culture || 'han', mk = g => { const l = Ge.cards(c, slot, g); return l.length ? pick(l, k).id : null; };
    if (r === 'epic') return mk(2); if (r === 'rare') { const l = k.chance(.5) ? I.pool({ rarity: 'rare', culture: cul }) : []; return l.length ? pick(l, k) : mk(1); }
    if (r === 'uncommon') return mk(0); const l = I.pool({ rarity: 'common', culture: cul, slots: [slot] }); return l.length ? pick(l, k) : null;
  }
  Fi.seek = function (c, x, once) {
    const g = G(); if (!on() || !c || !x || c.owner < 0 || x.faction !== c.owner) return null; const k = Gr.rng('find', x.id, once ? 'o' : 'm'); let id = null, legend = false;
    for (const l of Fi.legends(c)) if (k.next() < legendP(l, x, once)) { id = l.id; legend = true; break; }
    if (!id) { const o = Fi.odds(x, once); if (k.next() >= o.p) return null; const r = k.next(), t = int(x) / 100; id = plain(c, r < o.epic ? 'epic' : r < o.epic + o.rare ? 'rare' : r < o.epic + o.rare + N.good * (.4 + t) ? 'uncommon' : 'common', k); }
    return id ? give(c, x, id, legend) : null;
  };
  function give(c, x, id, legend) {
    const g = G(), f = c.owner, it = I.get(id), t = I.tier(id), mine = f === g.player, S = Fi.stats; S[it.rarity] = (S[it.rarity] || 0) + 1; if (Gr.exp) Gr.exp(x, 'find');
    if (!mine && t < 2) { Gr.fac(f).gold += Math.round((it.value || it.price || 100) * .3); return null; }
    const uid = I.make(f, id, 'found', x, c.id); if (uid === null) return null; const name = I.displayName(it);
    if (legend) { g.addLog(`${x.name}在${c.name}寻得「${name}」！`); if (SG.Engage && SG.Engage.addPrestige) SG.Engage.addPrestige(f, N.fame[t - 3], 'find'); const st = Gr.st(); if (st.lg) { delete st.lg[id]; if (!Object.keys(st.lg).length) delete st.lg; } }
    if (SG.Events) SG.Events.emit('growth:find', c, x, id, legend); return { item: uid, id, name, rarity: it.rarity, legend };
  }
  // 老人的话：每隔一阵，告诉玩家自己地界里藏着哪一件（先说近的）
  function tell(ctx) {
    const g = ctx.g; if (g.player < 0 || !on()) return; const st = Gr.st(), k = Gr.rng('tell'); if (!k.chance(N.tell)) return; let b = null;
    for (const c of g.citiesOf(g.player)) for (const l of Fi.legends(c)) if (!(st.lg || {})[l.id] && (!b || l.near > b.near)) b = Object.assign({ c }, l); if (!b) return;
    (st.lg || (st.lg = {}))[b.id] = 1; ctx.news.push(`${b.c.name}的老人说，「${I.displayName(I.get(b.id))}」就埋在${g.cities[b.city].name}一带。`); if (SG.Events) SG.Events.emit('growth:tell', b.c, b.id);
  }
  Fi.told = id => !!(Gr.st() && (Gr.st().lg || {})[id]);
  const old = SG.Commands && SG.Commands.searchItem;
  if (SG.Commands) SG.Commands.searchItem = (c, x) => (on() ? Fi.seek(c, x, true) : old ? old(c, x) : null);
  Gr.parts.push({ begin(g) { delete g.growth.lg; }, load() {}, install(A) { A.on('news', tell, { owner: 'growth', when: on, order: 40 }); } });
  Gr.reinstall();
})();
