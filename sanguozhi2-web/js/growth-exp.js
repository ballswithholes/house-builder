'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世 · 人才成长（SG.Growth.exp；design-v4/growth2/LEVELS.md）
     一个人只有一个等级、一份经验：做什么都长，治出来的等级与打出来的一样强。
     Gr.exp(gen, why, k, n)  唯一的门：why 是 N.exp 里的一项（post build trip crave treaty favour insight tech lair review find teach test …），k 倍数；n 直接给数
                             落后的人学得快（比本国最好三人每低一级多 8 %，至多 80 %）；电脑按开局难易 ±10 %
     每月：在职 40 ×（合适的程度）；无职的将军一半；教头与学士带着低三级以上的人，另有 25
     教头 dri：每城一位；操练守军，剿近旁的匪寨，主持一年一度的大阅
     大阅：十月起，城中有教头、在家的武将满两人即可（两人 = 单挑）；分两队比试，不死人、不损兵；打一场（SG.BattleRT.review）或直接看结果
     后来的人：从本国的平均等级低三级起，不低于他自己的
   状态：F.xt = { 势力: 月 }（立约的经验一年一次）· F.rv = 上次大阅的年份。月报：ctx.growth.up = [[人, 从, 到]]
   本文件不碰画面。
   ========================================================================== */
(function () {
  const SG = window.SG, Gr = SG.Growth, P = SG.Progress; if (!Gr || !P || !SG.GrowthData) return;
  const X = Gr.N.exp, G = () => SG.G, on = Gr.on, F = f => Gr.fac(f), E = () => SG.Engage, cl = (x, a, b) => (x < a ? a : x > b ? b : x), sum = (a, f) => { let s = 0; for (const x of a) s += f(x); return s; };
  const lv = x => x.level | 0 || 1, home = x => !x.dead && !(x.away && x.away.until > G().monthIndex) && !(x.injury && x.injury.away && x.injury.until > G().monthIndex);
  let ups = null, tops = {}, topsAt = '', seen = null, seenG = null;

  // 本国最好三人的平均等级
  function top(f) { const g = G(), key = g.seed + ':' + g.monthIndex; if (topsAt !== key) { topsAt = key; tops = {}; } if (tops[f] === undefined) { const l = g.generalsOf(f).map(lv).sort((a, b) => b - a).slice(0, 3); tops[f] = l.length ? sum(l, v => v) / l.length : 0; } return tops[f]; }
  Gr.expK = function (gen) { const f = gen.faction; if (f < 0) return 1; const x = F(f), d = top(f) - lv(gen); return (1 + cl(d * X.behind[0], 0, X.behind[1])) * (f === G().player || !x ? 1 : 1 + ((x.step || 3) - 3) * X.step / 2); };
  Gr.expOf = why => (Array.isArray(X[why]) ? X[why][0] : X[why]) || 0;
  Gr.exp = function (gen, why, k, n) {
    if (!gen || gen.dead || !on() || P.enabled === false) return 0; const a = (n === undefined ? Gr.expOf(why) : n) * (k === undefined ? 1 : k) * Gr.expK(gen); if (!(a > 0)) return 0;
    const max = P.EXP[P.MAX_LEVEL]; if (!(gen.exp >= 0) || !(gen.level >= 1)) P.ensure(gen); if (gen.exp >= max) return 0;
    const v = Math.max(1, Math.round(a)), from = lv(gen); if (P.levelFor(gen.exp + v) === from) { gen.exp += v; return v; }   // 不升级的只加数（世界剧本每月上千人）
    P.gain(gen, v, 'field'); if (gen.faction === G().player && gen.level > from) { if (ups) ups.push([gen.id, from, gen.level]); if (SG.Events) SG.Events.emit('growth:level', gen, from, gen.level); } return v;
  };

  // ================================================================ 每月 --
  const KEY = { gov: 'pol', eng: 'pol', mer: 'intel', sch: 'intel', env: 'pol', sea: 'intel', dri: 'war', gen: 'war' };
  Gr.JOBKEY = KEY;
  function month(ctx) {
    const g = ctx.g, old = seenG === g ? seen : null; ups = []; const now = {};
    for (const fa of g.factions) {
      if (!fa.alive || !F(fa.id)) continue; const f = fa.id, L = g.generalsOf(f).filter(x => !x.dead), avg = L.length ? sum(L, lv) / L.length : 0, by = {};
      for (const x of L) (by[x.city] || (by[x.city] = [])).push(x);
      for (const x of L) {
        now[x.id] = f; if (old && old[x.id] !== f) join(x, Math.floor(avg) - X.join);
        const j = Gr.job(x), q = Math.min(100, x[KEY[j]] || 50); Gr.exp(x, 'post', (j === 'gen' ? X.idle : 1) * (X.fit[0] + q / X.fit[1]));
        if ((j === 'sch' || j === 'dri') && home(x) && by[x.city].some(y => lv(y) <= lv(x) - X.teach[1])) Gr.exp(x, 'teach');
        if (j === 'dri' && home(x) && !x.moved) drill(ctx, f, x);
      }
      if (f !== g.player && g.month === 11) { const l = L.filter(home); if (l.length >= 4 && l.some(x => Gr.job(x) === 'dri')) { const b = l.sort((a, c) => c.war - a.war).slice(0, 8); b.forEach((x, i) => Gr.exp(x, 'review', 1, i < b.length / 2 ? X.review[1] * .75 : X.review[0])); } }
    }
    seen = now; seenG = g; if (ctx.growth) ctx.growth.up = ups;
  }
  function snap(ctx) { ups = []; if (seenG !== ctx.g) begin(ctx.g); }
  function begin(g) { seen = {}; seenG = g; for (const x of g.generals) if (x.faction >= 0 && !x.dead) seen[x.id] = x.faction; }
  // 后来的人：直接补到那一级（技能由他自己按本性配好）
  function join(x, L) { L = Math.min(P.MAX_LEVEL, L); if (L <= lv(x)) return; P.ensure(x); if (x.rk) { P.gain(x, P.EXP[L] - x.exp, 'field'); return; } x.exp = P.EXP[L]; x.level = L; }
  Gr.joinLevel = join;

  // ================================================================ 教头 --
  function drill(ctx, f, x) {
    const g = ctx.g, c = g.cities[x.city]; if (!c || c.owner !== f) return; const n = Math.round(X.drill[0] + x.war / X.drill[1]);
    for (const y of g.officersIn(c)) if (y.troops > 0 && y.training < 100) y.training = Math.min(100, (y.training || 0) + n);
    const T = SG.Trade; if (T && T.hunters) for (const d of [c].concat(c.links.map(i => g.cities[i]))) if (d.gr && d.gr.la && !T.huntWhy(f, d, x)) { const r = T.hunt(x, d); if (r.ok) { x.moved = false; if (f === g.player) ctx.news.push(`${x.name}剿平了${d.name}的匪寨。`); } break; }
  }
  Gr.drillGain = x => Math.round(X.drill[0] + x.war / X.drill[1]);

  // ================================================================ 大阅 --
  // 谁能上场：在家的将军，强的在前，至多八人，分成两队（一强一弱地排）
  const pow = x => (SG.Mods && SG.Mods.eff ? SG.Mods.eff(x, 'war') + SG.Mods.eff(x, 'intel') * .35 : x.war + x.intel * .35) + lv(x) * 6;
  Gr.reviewWhy = function (f) { const g = G(), x = F(f); if (g.month < 10) return '大阅在十月'; if (x.rv === g.year) return '今年已经阅过'; const m = Gr.staff(f, 'dri').filter(home); if (!m.length) return '须有一位教头'; if (Gr.reviewers(f).length < 2) return '在家的武将不足两人'; return ''; };
  Gr.reviewers = f => { const g = G(), l = g.generalsOf(f).filter(x => home(x) && !g.isRuler(x)); return l.sort((a, b) => pow(b) - pow(a)).slice(0, 8); };
  Gr.reviewTeams = function (f) { const A = [], B = []; let a = 0, b = 0; const l = Gr.reviewers(f); if (l.length % 2) l.pop(); for (const x of l) if ((a <= b || B.length >= l.length / 2) && A.length < l.length / 2) { A.push(x); a += pow(x); } else { B.push(x); b += pow(x); } return [A, B]; };
  // 不打，直接看结果：照本领，带些运气
  Gr.reviewGuess = function (T) { const k = Gr.rng('review', 0), s = T.map(L => sum(L, pow) * (.85 + k.next() * .3)), w = s[0] >= s[1] ? 0 : 1, best = T[w].slice().sort((a, b) => pow(b) * (.8 + k.next() * .4) - pow(a) * (.8 + k.next() * .4))[0]; return { win: w, best: best.id }; };
  // 记下结果：上场的都有所得，胜的一队更多，夺魁的最多。gave = 打过一场，经验已在战场里给了
  Gr.reviewEnd = function (f, T, r, gave) {
    const x = F(f), g = G(), out = []; x.rv = g.year; ups = []; T.forEach((L, i) => { for (const y of L) { const from = lv(y), n = gave ? gave[y.id] | 0 : Gr.exp(y, 'review', 1, y.id === r.best ? X.review[1] : i === r.win ? (X.review[0] + X.review[1]) / 2 : X.review[0]); y.loyalty = Math.min(100, (y.loyalty || 0) + (y.id === r.best ? 4 : 1)); out.push({ gen: y, n, from, to: lv(y), team: i, best: y.id === r.best }); } });
    if (E() && E().isOn()) E().addPrestige(f, 8, 'review'); Gr.stat(f, 'reviews'); const h = T[r.win].concat(T[1 - r.win]).find(y => y.id === r.best); if (h) g.addLog(`大阅：${h.name}夺魁。`); return out;
  };

  // ================================================================ 高光时刻 --
  function install(A) {
    if (SG.Events) {
      SG.Events.on('growth:built', (c, b, L) => { if (!on() || c.owner < 0) return; const l = Gr.staff(c.owner, 'eng'), y = l.find(x => x.city === c.id) || Gr.governor(c); if (y) Gr.exp(y, 'build', 1, X.build[L >= 4 ? 1 : 0]); });
      SG.Events.on('growth:tech', (f, id, ins) => { if (!on()) return; const l = Gr.staff(f, 'sch'); if (l.length) for (const y of l) { Gr.exp(y, 'tech', Math.min(1, 2 / l.length)); if (ins) Gr.exp(y, 'insight', Math.min(1, 2 / l.length)); } });
      SG.Events.on('growth:wish', (f, t) => { if (on()) { const y = voice(f, t); if (y) Gr.exp(y, 'favour'); } });
      SG.Events.on('engage.pact', (a, b, kind) => { if (!on()) return; for (const [f, t] of [[a, b], [b, a]]) { const x = F(f); if (!x) continue; const q = x.xt || (x.xt = {}), mi = G().monthIndex; for (const i in q) if (q[i] < mi - 12) delete q[i]; if (q[t] !== undefined) continue; q[t] = mi; const y = voice(f, t); if (y) Gr.exp(y, 'treaty', kind === 'truce' ? .5 : 1); } });
    }
    A.on('snapshot', snap, { owner: 'growth-exp', when: on, order: 1 }); A.on('income', month, { owner: 'growth-exp', when: on, order: 90 });
  }
  // 谁去谈的：派在那边的使者，否则任一使者
  const voice = (f, t) => { const l = Gr.staff(f, 'env'); return l.find(y => Gr.jobTo(y) === t) || l[0] || null; };
  Gr.parts.push({ begin, load: begin, install }); Gr.reinstall();
})();
