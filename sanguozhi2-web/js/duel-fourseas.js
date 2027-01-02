'use strict';
/* ==========================================================================
   Four Seas 四海 —— 会战中途「亲自应战」时打开的格斗游戏，插在 SG.DuelPlug 上（约定见 design-v4/DUEL-PLUG.md）。
     游戏本体是另一个包，不在这个仓库里：把它的 public/ 与 notices/ 放进 games/four-seas/（怎么放、怎么试见 DUEL-PLUG.md 末节）
     没有这个包、直接双击打开网页、或名将册里查无此人：自带的单挑照旧上场
     SG.FourSeas.key(roster, fighter)   武将 → 名将册里的数字编号（先按中文名，再按英文键）
     SG.FourSeas.level(card, plain)     电脑难度 0–3：看对手的本领；plain（原装的包，带不进伤势）时再看谁带伤上阵
     SG.FourSeas.stage(card)            在哪里打 → 格斗的布景，每种战场各有一处
     SG.FourSeas.read(card, result)     比赛结果 → 战场要的 { win, me, foe }；中途退出 = { off: 1 }，不算胜负
   ========================================================================== */
(function (SG) {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), LIFE = 1500;
  const F = SG.FourSeas = {
    base: 'games/four-seas/', slow: 75000, step: [45, 60, 75], hurt: 0.5,
    key(rows, f) { const r = rows.find(x => x.zh === f.name) || rows.find(x => x.sourceId !== null && x.sourceId === f.key); return r ? r.id : 0; },
    // 改过的副本（tools/slim-fourseas.js）认得 edge：伤势、强弱、怒气与装备都带进去。原装的包每场都满血开打，伤势改由难度承担，打完再按原来的体力折算
    level(c, plain) { let n = F.step.filter(s => c.skill >= s).length; if (!plain) return n; if (c.foe.hp < c.me.hp * F.hurt) n--; else if (c.me.hp < c.foe.hp * F.hurt) n++; return clamp(n, 0, 3); },
    // 攻城、守城、雪地先看，其余按战场的地。'' = 赤壁落日（江上渡口）
    LAND: { river: '', shore: 'crimson', haven: 'harbour', pass: 'jade', lair: 'hills', forest: 'forest', plain: 'plain', desert: 'desert', fields: 'fields' },
    stage(c) { const p = c.place || {}; if (p.scene === 'storm') return 'siege'; if (p.scene === 'defend') return 'walls'; if (p.snow > 0.35) return 'plum'; return F.LAND[p.land] === undefined ? 'fields' : F.LAND[p.land]; },
    read(c, r) {
      if (!r || r.type !== 'result' || !Array.isArray(r.ids) || !r.ids.includes(r.winner)) return r && r.type === 'cancelled' ? { off: 1 } : null;
      const won = r.winner === r.ids[0]; if (Array.isArray(r.max)) { const at = i => clamp((+r.hp[i] || 0) / (+r.max[i] || LIFE), 0.02, 1); return { win: won ? 1 : 0, me: won ? at(0) : 0, foe: won ? 0 : at(1) }; }
      const left = i => clamp((r.hp && +r.hp[i] || 0) / LIFE, 0.05, 1); return { win: won ? 1 : 0, me: won ? c.me.hp * left(0) : 0, foe: won ? 0 : c.foe.hp * left(1) };
    }
  };
  let lib = null, none = false;
  const engine = () => lib || (lib = import(new URL(F.base + 'engine.js', document.baseURI).href).catch(() => { none = true; return null; }));
  async function play(c) {
    if (none) return null; const E = await engine(); if (!E) return null;
    const rows = await E.roster(), p1 = F.key(rows, c.me), p2 = F.key(rows, c.foe); if (!p1 || !p2 || p1 === p2) return null;
    const plain = !(E.edge && SG.DuelGear), kits = plain ? null : [c.me, c.foe].map(SG.DuelGear.of); if (kits && c.show) c.show(kits[0], kits[1]);      // 转场上亮出家底：只在真的算数时
    const html = document.documentElement, S = SG.Sfx, music = !!(S && S.musicOn), hold = SG.Game ? SG.Game.hold : 0, box = document.createElement('div'), stop = new AbortController(); let late = false, up = false;
    box.style.cssText = 'position:fixed;inset:0;z-index:100;background:#170e18'; document.body.append(box);
    // 主游戏歇着：画面、动画、音乐都停，机器留给格斗
    html.classList.add('sg-in-battle'); if (SG.Game) SG.Game.hold = 1; if (music) S.setMusic(false);
    const t = setTimeout(() => { if (!up) { late = true; stop.abort(); } }, F.slow);
    try {
      const r = await E.launch(box, { p1, p2, mode: 'cpu', level: F.level(c, plain), stage: F.stage(c), edge: kits && kits.map(SG.DuelGear.edge), lang: SG.I18n && SG.I18n.isEn && SG.I18n.isEn() ? 'en' : 'zh', signal: stop.signal, onStart() { up = true; clearTimeout(t); c.ready(); } });
      return late ? null : F.read(c, r);
    } finally { clearTimeout(t); box.remove(); html.classList.remove('sg-in-battle'); if (SG.Game) SG.Game.hold = hold; if (music) S.setMusic(true); }
  }
  F.plug = { name: 'Four Seas', wait: 60000, play };
  if (typeof location !== 'undefined' && /^https?:$/.test(location.protocol)) SG.DuelPlug.use(F.plug);
})(window.SG = window.SG || {});
