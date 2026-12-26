'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 四项技能（SG.Skills4）

   即时会战里每人四项技能：三项自动施放或常驻，第四项是绝技。这里让大地图与人物菜单看到、并能提升同样的四项。
     .on                    与 SG.BattleRT.on 一致（?turns=1 时为 false，仍用搁置的必杀与计策）
     .who(gen)              去信里的身份：{ key, zh, en, war, intel, sex, old, troop }；技能由它决定，同一个人永远一样
     .of(gen)               { s: [{ n:[英, 中], k:'a'|'p'|'u', t, v, cd, evo?, pic }], pref }
     .page(gen)             { xp, lv, r:[四项各几重], id }；我方武将没分配过时按推荐分到当前等级并记下（gen.rk）
     .left(gen)             还能提升几次（只对我方武将；别人为 0）
     .can(gen, i) .raise(gen, i) .auto(gen) .anew(gen)
     .icon(gen, i, cls)     图（art/skills.webp 里的一格）     .text(gen, i, next?) 说明（next：同时写出下一重）     .tip(gen, i) 悬停
   数据与等级规则来自 js/rt-skills.js（SG.RTK，由 tools/battle-page.js 从战场生成）。
   ========================================================================== */
(function () {
  const SG = window.SG, R = SG && SG.RTK; if (!R) return; const LV = R.LV, memo = new Map(), esc = t => (SG.esc ? SG.esc(t) : t);
  const isEn = () => { try { return !!(SG.I18n && SG.I18n.isEn()); } catch (e) { return false; } }, L = (en, zh) => (isEn() ? en : zh), L2 = p => (isEn() ? p[0] : p[1]);
  const SORT = { cav: 'horse', arc: 'bow' }, mine = x => !!(SG.G && x && x.faction === SG.G.player && !x.dead);
  // 天生的路数（与现在改编成什么兵无关，否则一改编技能就变了）
  const bent = x => { const A = SG.Arms; try { const d = A && A.defaultOf && A.DEFS ? A.DEFS[A.defaultOf(x)] : null; return d ? SORT[d.base] || 'spear' : x.war >= 75 ? 'horse' : 'spear'; } catch (e) { return 'spear'; } };
  const who = x => ({ key: SG.PaintChar && SG.PaintChar.WHO && SG.PaintChar.WHO[x.name] || '', zh: x.name, war: x.war | 0, intel: x.intel | 0, sex: x.sex === 'f' || x.female ? 'f' : 'm', old: 0, troop: bent(x) });
  const mixed = (mix, ult, evo) => ({ pref: R.SKILLS[mix[0]].pref, s: mix.map((q, i) => { const p = R.SKILLS[q].s[i], o = Object.assign({}, p, { n: i === 3 ? ult : R.PLAIN[q + i] || p.n, pic: q + i }); if (i === 3 && p.evo) o.evo = Object.assign({}, p.evo, { n: evo }); return o; }) });
  function of(x) {
    const w = who(x), id = w.zh + '|' + w.war + '|' + w.intel; let m = memo.get(id); if (m) return m; const P = R.PEOPLE[w.key];
    if (R.SKILLS[w.key]) m = { pref: R.SKILLS[w.key].pref, s: R.SKILLS[w.key].s.map((q, i) => Object.assign({}, q, { pic: w.key + i })) }; else if (P) m = mixed(P[0].split(' '), P[1], P[2]); else { const c = R.calling(w); m = mixed(c.m, c.ult, c.evo); }
    memo.set(id, m); return m;
  }
  const spend = (k, x) => { const id = '~'; R.SKILLS[id] = of(x); LV.spend(k, id); delete R.SKILLS[id]; return k; };   // 推荐的次序写在各人的技能页里
  function page(x) { const P = SG.Progress; if (P && P.ensure) P.ensure(x); const k = { xp: x.exp | 0, lv: Math.max(1, x.level | 0), r: P && P.ranks ? P.ranks(x) : null }; if (!k.r) { k.r = [0, 0, 0, 0]; spend(k, x); if (mine(x) && P && P.learnRanks) P.learnRanks(x, k.r); } return k; }
  const left = x => (Skills4.on && mine(x) ? (k => (LV.left(k) > 0 && [0, 1, 2, 3].some(i => LV.can(k, i)) ? LV.left(k) : 0))(page(x)) : 0), keep = (x, k) => { SG.Progress.learnRanks(x, k.r); return k; };
  // 说明里的数：小于 1.5 的 a b c e 是百分比（与战场同）
  const pct = (k, v) => v < 1.5 && (k === 'a' || k === 'b' || k === 'c' || k === 'e'), num = (k, v) => (pct(k, v) ? Math.round(v * 100) + ' %' : v < 10 && v % 1 ? v.toFixed(1) : String(Math.round(v)));
  const at = (x, i, r) => { const s = of(x).s[i]; return i === 3 && r > 4 && s.evo ? s.evo : s; };
  const html = (s, r, up) => { const a = R.skVal(s, Math.max(1, r)), b = up ? R.skVal(s, up) : null, v = k => (b && num(k, a[k]) !== num(k, b[k]) ? '<s>' + num(k, a[k]) + '</s> <b>' + num(k, b[k]) + '</b>' : '<b>' + num(k, a[k]) + '</b>'); return esc(L2(s.t)).replace(/\{(\w)\}/g, (_, k) => v(k)); };

  // 生命：vital = 天生的底子（0–100），health = 上阵时的点数（算等级与装备；bare = 不算装备）。规则：design-v4/battle4/sheet.js
  const H = R.SHEET, vital = x => H.vital({ zh: x.name, war: x.war | 0 }), kit = x => { try { return SG.Items && SG.Items.enabled !== false && SG.Gear && SG.Gear.sheet ? SG.Gear.sheet(x) : null; } catch (e) { return null; } };
  const health = (x, bare) => { const h = H.health({ zh: x.name, war: x.war | 0 }, LV.body(Math.max(1, x.level | 0))); return bare ? h : H.view(kit(x), { hp: h })[0].v; };
  const sheet = (x, st) => H.view(st === undefined ? kit(x) : st, { hp: health(x, 1) });
  const Skills4 = SG.Skills4 = { vital, health, sheet, kit,
    get on() { return !!(SG.BattleRT && SG.BattleRT.on && SG.Progress && SG.Progress.enabled !== false); }, who, of, page, left, L,
    can: (x, i) => Skills4.on && mine(x) && LV.can(page(x), i), from: (i, r) => LV.from(i, r),
    raise(x, i) { const k = page(x); if (!mine(x) || !LV.can(k, i)) return false; k.r[i]++; keep(x, k); return true; }, auto(x) { if (!mine(x)) return; const k = page(x); spend(k, x); keep(x, k); }, anew(x) { if (!mine(x)) return; const k = page(x); k.r = [0, 0, 0, 0]; keep(x, k); },
    name: (x, i) => L2(at(x, i, page(x).r[i]).n), kind: (x, i) => ({ a: L('works by itself', '自动施放'), p: L('always works', '常驻'), u: L('ultimate', '绝技') }[of(x).s[i].k]),
    // 从 r 重（默认现在的）看：next = 连同下一重的数一起写
    text(x, i, next) { const r = page(x).r[i], evo = i === 3 && r === 4 && next && of(x).s[3].evo; return evo ? html(evo, 5) : html(at(x, i, r), r, next && r > 0 && r < 5 ? r + 1 : 0); },
    wait(x, i) { const r = page(x).r[i], s = at(x, i, r); return s.cd ? Math.round(s.cd[Math.max(0, r - 1)] * 10) / 10 : 0; },
    icon(x, i, cls) { const I = R.PICS, n = Math.max(0, I.n.indexOf(of(x).s[i].pic)), h = Math.ceil(I.n.length / I.c); return '<i class="sg-sk4-i ' + (cls || '') + '" style="background-size:' + I.c * 100 + '% ' + h * 100 + '%;background-position:' + (n % I.c) / (I.c - 1) * 100 + '% ' + Math.floor(n / I.c) / (h - 1) * 100 + '%"></i>'; },
    pips: r => '<span class="sg-sk4-p">' + [0, 1, 2, 3, 4].map(j => '<u' + (j < r ? ' class="f"' : '') + '></u>').join('') + '</span>',
    tip(x, i) { const r = page(x).r[i], cd = Skills4.wait(x, i); return '<b>' + esc(Skills4.name(x, i)) + '</b> <small>' + esc(Skills4.kind(x, i)) + '</small><br>' + Skills4.text(x, i) + (cd ? '<br><small>' + L('every ' + cd + ' s', '每 ' + cd + ' 秒') + '</small>' : '') + (r ? '' : '<br><small>' + L('not learned yet', '尚未习得') + '</small>'); },
  };
})();
