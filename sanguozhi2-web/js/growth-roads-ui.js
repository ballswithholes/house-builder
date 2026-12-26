'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世 · 大业（页签 roads；规则在 js/growth-roads.js）
     左：一座画里的山，几条路各自盘上金顶，每条三座里程碑；我的旗插在走到的地方，别国的旗也在；大考进行中（或想先看看）换成备考的七辐
     右：选中的一条：下一座里程碑还差什么 · 庆贺 · 走这条路（各处的 ★ 都照它来）· 昭告天下；下面是明断的七盏灯与文武相济
     天助（三选一）、里程碑的庆典、归附的答复各是一个小窗
   ========================================================================== */
(function () {
  const SG = window.SG, U = SG && SG.GrowthUI, Rd = SG && SG.Roads, Scr = SG && SG.GrowthScreen;
  if (!U || !Rd || !Scr) return;
  const Gr = SG.Growth, D = SG.GrowthData, N = D.N, G = () => SG.G, { el, ic, chip, face, n0, nx, esc, sfx } = U, tip = (e, h) => SG.UI.tip(e, h), me = () => G().player;
  const S = { r: null, wheel: false, test: null };
  const COL = { arms: '#f08a63', trade: '#ffd06a', learn: '#8fe0d8', bind: '#b7e58f', both: '#e3b0f2', heaven: '#ffe6a0', tribute: '#f0c69a' };
  const SAY = { arms: '据有所知天下的三分之二', trade: '商队与商号遍及四方', learn: '技艺、融会与学宫照耀一代', bind: '盟约、人情与民心，天下公推', both: '文治武功并行，半个天下归心', heaven: '玉玺在握，旧都在手，汉帝禅位', tribute: '四方之国皆来订约' };
  const PERK = { arms: ['attack', '出征战力'], trade: ['gr.emporium', '商路与商号所得'], learn: ['gr.know', '学问与文化'], bind: ['gr.favour', '使者的成效'] };
  const cfg = () => SG.Engage.CFG.victory, COND = { seal: ['gr.treasure', () => '君主佩着传国玉玺'], capital: ['city', () => '据有洛阳或长安'], prestige: ['prestige', r => `声望 ${r === 'heaven' ? cfg().tianmingPrestige : cfg().wanguoPrestige}`], fame: ['ruler', () => `人望 ${cfg().tianmingFame}`], pacts: ['diplomacy', () => `与 ${cfg().wanguoPacts} 国有约`], regions: ['map', () => `遍及 ${cfg().wanguoRegions} 方`], profit: ['gold', () => `通商所得 ${n0(cfg().wanguoProfit)}`] };
  const pct = v => (v >= 0 ? '+' : '−') + Math.round(Math.abs(v) * 100) + '%';

  // ================================================================ 山 --
  const TOP = [470, 105], AT = [.27, .51, .74];
  const pt = (i, n, t) => { const x0 = 85 + i * (830 / Math.max(1, n - 1)), e = Math.pow(t, 2.3); return [x0 + (TOP[0] - x0) * e + Math.sin(t * 7 + i * 1.7) * 34 * (1 - t) * (t > .04 ? 1 : t / .04), 850 + (TOP[1] - 850) * t]; };
  const line = (i, n, a, b) => { let d = ''; for (let k = 0; k <= 40; k++) { const p = pt(i, n, a + (b - a) * k / 40); d += (k ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); } return d; };
  const single = r => r === 'both' || r === 'heaven' || r === 'tribute';
  const part = (f, r, s) => { const l = Rd.goals(f, r, s) || []; return l.length ? l.reduce((a, g) => a + Math.min(1, g.v / Math.max(1e-9, g.n)), 0) / l.length : 0; };
  // 走到哪儿了（0–1 的路程）
  function where(f, r) { const s = single(r) ? 0 : Rd.stage(f, r), a = s ? AT[s - 1] : 0, b = single(r) ? AT[2] : s < 3 ? AT[s] : .97; return Math.min(.97, a + (b - a) * .92 * Math.max(0, Math.min(1, part(f, r, Math.min(3, s + 1))))); }
  function mountain(L) {
    const g = G(), f = me(), l = Rd.roads(), n = l.length, ripe = Rd.ripe(f), box = el('div', 'gr-rd-mt', '<i class="gr-rd-pic"></i><i class="gr-rd-sun"></i>', L), svg = l.map((r, i) => {
      const shut = Rd.shut(r) && Rd.shut(r)[0] !== f, w = where(f, r), on = S.r === r; return '<g class="' + (on ? 'is-on' : '') + (shut ? ' is-shut' : '') + '" style="--rc:' + COL[r] + '"><path class="bed" d="' + line(i, n, 0, .985) + '"/><path class="way" d="' + line(i, n, 0, .985) + '"/>' + (w > .01 ? '<path class="done" d="' + line(i, n, 0, w) + '"/>' : '') + '</g>'; }).join('');
    box.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">' + svg + '</svg>');
    // 列国的旗：每条路上走得最远的几家
    const lead = {}; for (const r of l) lead[r] = []; for (const o of g.factions) { if (!o.alive || o.id === f || !Gr.fac(o.id)) continue; const x = Gr.fac(o.id); for (const r of l) { const s = x.tl && x.tl.r === r ? 4 : Rd.stage(o.id, r); if (s) lead[r].push([s, o.id]); } }
    l.forEach((r, i) => {
      const shut = Rd.shut(r), lost = shut && shut[0] !== f, won = ((Gr.fac(f).wn || {})[r]) !== undefined, st = single(r) ? 0 : Rd.stage(f, r), rp = ripe.find(p => p.r === r), T = SG.UI.tip;
      const pick = () => { S.r = r; S.wheel = false; sfx('ui-tab', .8); Scr.redraw(); };
      const pos = (e, t, k) => { const p = pt(i, n, t); e.style.left = (p[0] / 10).toFixed(2) + '%'; e.style.top = (p[1] / 10).toFixed(2) + '%'; if (k) e.style.setProperty('--s', k); };
      for (const [k, t] of single(r) ? [[3, AT[2]]] : [[1, AT[0]], [2, AT[1]], [3, AT[2]]]) {
        const got = single(r) ? won : st >= k, hot = rp && rp.s === k, b = el('button', 'gr-rd-st' + (got ? ' is-got' : '') + (hot ? ' is-hot' : '') + (S.r === r ? ' is-on' : '') + (lost ? ' is-shut' : ''), '<span>' + ic(Rd.ICON[r], [0, 44, 50, 56][k]) + '</span>', box); b.type = 'button'; b.style.setProperty('--rc', COL[r]); pos(b, t); b.setAttribute('aria-label', Rd.NAME[r] + ' ' + k); b.addEventListener('click', pick);
        const q = Rd.goals(f, r, k) || []; T(b, '<b>' + Rd.NAME[r] + (single(r) ? '' : ' · 第 ' + k + ' 座里程碑') + '</b><br>' + q.map(x => (x.ok ? '✓ ' : '') + (x.flag ? COND[x.id][1](r) : x.t + ' ' + n0(x.v) + ' / ' + n0(x.n) + (x.pc ? '%' : ''))).join('<br>'));
      }
      const fl = lead[r].sort((a, b) => b[0] - a[0]).slice(0, 3); fl.forEach((x, k) => { const t = x[0] === 4 ? .93 : AT[x[0] - 1], b = el('span', 'gr-rd-fl' + (x[0] === 4 ? ' is-trial' : ''), SG.UI.flag(x[1]), box); pos(b, t); b.style.setProperty('--dx', (1.9 + k * 1.25) + 'rem'); tip(b, '<b>' + esc(g.factions[x[1]].name) + '</b><br>' + (x[0] === 4 ? '正在天下大考' : '第 ' + x[0] + ' 座里程碑')); });
      const w = where(f, r); if (w > .02 && !lost) { const b = el('span', 'gr-rd-me', SG.UI.flag(f), box); pos(b, w); }
      const h = el('button', 'gr-rd-h' + (S.r === r ? ' is-on' : '') + (lost ? ' is-shut' : ''), ic(Rd.ICON[r], 50) + '<b>' + Rd.NAME[r] + '</b>' + (Gr.fac(f).goal === r ? '<i>' + ic('gr.star', 22) + '</i>' : '') + (lost ? '<em>' + SG.UI.flag(shut[0]) + '</em>' : ''), box); h.type = 'button'; h.style.setProperty('--rc', COL[r]); pos(h, 0); h.setAttribute('aria-pressed', S.r === r ? 'true' : 'false'); h.addEventListener('click', pick); tip(h, '<b>' + Rd.NAME[r] + '</b><br>' + SAY[r] + (lost ? '<br>此路已被' + esc(g.factions[shut[0]].name) + '走完' : ''));
    });
  }

  // ================================================================ 右：一条路 --
  const bar = (v, n) => '<i class="gr-rd-b"><u style="width:' + Math.min(100, v / Math.max(1e-9, n) * 100).toFixed(1) + '%"></u></i>';
  const goal = (g, r) => { const c = g.flag ? COND[g.id] : null; return '<div class="gr-rd-g' + (g.ok ? ' is-ok' : '') + '">' + ic(c ? c[0] : g.id === 'peace' ? 'truce' : g.id, 36) + '<span><b>' + (c ? c[1](r) : esc(g.t)) + '</b>' + (g.flag || g.quiet ? '' : bar(g.v, g.n)) + '</span><em class="sg-num">' + (g.ok && (g.flag || g.quiet) ? '✓' : g.quiet ? '<small>还差 ' + g.left + ' 个月</small>' : g.flag ? '—' : n0(g.v) + (g.pc ? '%' : '') + '<small> / ' + n0(g.n) + (g.pc ? '%' : '') + '</small>') + '</em></div>'; };
  function road(R) {
    const g = G(), f = me(), r = S.r, x = Gr.fac(f), shut = Rd.shut(r), lost = shut && shut[0] !== f, won = (x.wn || {})[r] !== undefined, st = single(r) ? 0 : Rd.stage(f, r), high = (x.mh || {})[r] || 0, rp = Rd.ripe(f).find(p => p.r === r);
    const h = el('div', 'gr-rd-t', '<span>' + ic(Rd.ICON[r], 84) + '</span><div><b>' + Rd.NAME[r] + '</b><small>' + SAY[r] + '</small>' + (PERK[r] ? '<span class="gr-rd-k">' + ic(PERK[r][0], 24) + PERK[r][1] + ' <em class="sg-num">' + pct(Gr.perk(f, r) * (r === 'arms' ? .5 : 1)) + '</em></span>' : '') + '</div>', R); h.style.setProperty('--rc', COL[r]);
    if (won) { el('div', 'gr-rd-won', SG.UI.flag(f) + '<b>大业已成</b>', R); return; }
    if (lost) { el('div', 'gr-rd-won is-lost', SG.UI.flag(shut[0]) + '<b>' + esc(g.factions[shut[0]].name) + '先走完了</b><small>走过的里程碑与好处都还在</small>', R); }
    else if (!single(r) && (st < 3 || r === 'arms')) {
      const s = rp ? rp.s : Math.min(3, Math.max(st, Rd.stageOf(f, r)) + 1), l = Rd.goals(f, r, s) || [];
      el('div', 'gr-sub', '<b>' + (r === 'arms' && s === 3 ? '一统天下' : '第 ' + s + ' 座里程碑') + '</b>', R); el('div', 'gr-rd-gs', l.map(q => goal(q, r)).join(''), R);
      if (rp) { const b = SG.UI.button(el('div', 'gr-rd-go', null, R), ic(Rd.ICON[r], 30) + '<span>' + (rp.gold ? '摆庆典' : '昭示众人') + '</span>' + (rp.gold ? chip('gold', x.gold, { need: rp.gold }) : '') + chip('prestige', '+' + 25 * rp.s), () => { const z = Rd.celebrate(f, r); if (!z.ok) { SG.UI.deny(b, z.why); return; } ceremony(r, z.s); }, { kind: 'seal' }); if (x.gold < rp.gold) b.setEnabled('金不足'); }
      else if (high > st) el('p', 'gr-hint', '退下来了一步：补上所缺，庆典不必重摆。', R);
    } else callFor(R, r);
    // 走这条路
    if (!lost && ['arms', 'trade', 'learn', 'bind'].includes(r)) { const on = x.goal === r, b = el('button', 'gr-auto gr-rd-walk' + (on ? ' is-on' : ''), '<i></i><span>' + '各处的 ★ 都照这条路来</span>', R); b.type = 'button'; b.setAttribute('aria-pressed', on ? 'true' : 'false'); tip(b, '营建、技艺、官职的推荐都以此为先'); b.addEventListener('click', () => { if (on) delete x.goal; else x.goal = r; sfx('ui-stamp', .8); Scr.redraw(); }); }
    for (const v of Rd.rivals().filter(v => v.r === r)) rival(R, v);
  }
  // 昭告天下
  function callFor(R, r) {
    const f = me(), x = Gr.fac(f), l = Rd.asks(f, r), why = Rd.trialWhy(f, r); if (x.tl) return;
    el('div', 'gr-sub', '<b>昭告天下</b><small>' + ic('calendar', 22) + Rd.hold(r) + ' 个月</small>', R); el('div', 'gr-rd-gs', l.filter(q => q.id !== 'gr.star' || !q.ok).map(q => goal(q, r)).join(''), R);
    const w = el('div', 'gr-rd-go', null, R); SG.UI.button(w, ic('eye', 26) + '<span>先看大考</span>', () => { S.wheel = !S.wheel; S.test = null; sfx('ui-tab', .8); Scr.redraw(); }, { kind: 'paper', small: true });
    const b = SG.UI.button(w, '<span>昭告天下</span>', async () => { const z = Rd.proclaim(f, r); if (!z.ok) { SG.UI.deny(b, z.why); return; } sfx('win', .8); S.wheel = true; S.test = null; Scr.redraw(); SG.UI.toast('<b>天下大考开始</b><br>七样考验里会来四样，各提前三个月有信。', { seal: '考', seconds: 5 }); }, { kind: 'seal' }); if (why) b.setEnabled(why);
  }
  function rival(R, v) {
    const f = me(), why = Rd.hinderWhy(f, v.f), b = el('div', 'gr-rd-rv', face(G().ruler(v.f), 54) + '<span><b>' + esc(G().factions[v.f].name) + '</b><small>大考还剩 <em class="sg-num">' + v.left + '</em> 个月</small></span>', R), y = SG.UI.button(b, ic('discord', 26) + '<span>阻挠</span>' + chip('gold', N.rival.hinder[0]), () => { const z = Rd.hinder(f, v.f); if (!z.ok) { SG.UI.deny(y, z.why); return; } SG.UI.toast(z.hit ? '他的大考又拖了三个月。' : '没有得手，反惹他记恨。', { seal: z.hit ? '成' : '否', kind: z.hit ? 'gold' : undefined }); sfx(z.hit ? 'ui-stamp' : 'ui-close'); Scr.redraw(); }, { kind: 'paper', small: true }); if (why) y.setEnabled(why); tip(y, '一季一次，五成五的把握拖他三个月');
  }

  // ================================================================ 明断、文武 --
  const WHY = { crave: '供上大热的货', great: '供上奇货', built: '因地而建', call: '定下所长', line: '城城相济', insight: '融会贯通', wish: '遂人所愿', just: '义战而胜', won: '攻下一城', lair: '剿平匪巢', held: '击退来敌', test: '过了一关' };
  function judge(R) {
    const f = me(), x = Gr.fac(f), Y = Gr.yieldOf(f), st = Rd.steps(f), ms = x.ms || {}, best = Math.max(0, ...Rd.PEACE.map(r => ms[r] || 0)), top = N.hands.max[best], w = Math.min(N.work.gain[4], x.gw || 0) * N.work.gain[3], full = (x.nb || 0) >= N.star.boon[2], sr = x.sr || 0, box = el('div', 'gr-rd-j', null, R);
    el('div', 'gr-sub', '<b>明断</b><small>' + (full ? '六份天助都已得到' : '七星得一份天助 · ' + (x.nb || 0) + ' / ' + N.star.boon[2]) + '</small>', box);
    const l = el('div', 'gr-rd-ls', Array.from({ length: N.star.need }, (_, i) => { const v = full ? 1 : Math.max(0, Math.min(1, sr - i)); return '<i style="--v:' + (v * 100).toFixed(0) + '%"' + (v >= 1 ? ' class="on"' : '') + '>' + ic('gr.star', 38) + '<u>' + ic('gr.star', 38) + '</u></i>'; }).join(''), box);
    tip(l, (x.sl || []).slice(0, 6).map(s => '<b class="sg-num">+' + nx(s[1]) + '</b> ' + (WHY[s[0]] || '') + (s[3] >= 0 ? '　' + esc(G().cities[s[3]].name) : '')).join('<br>') || '合乎时势的决断得星：供上大热的货、因地而建、遂人所愿、守住城池……');
    if (x.pb && x.pb.length) SG.UI.button(el('div', 'gr-rd-go', null, box), ic('gr.star', 28) + '<span>领受天助</span>', () => boon(), { kind: 'seal' });
    const c = Math.min(100, (x.cv || 0) / (4 * Math.max(1, top)) * 100), m = Math.min(100, (x.mr || 0) / (4 * Math.max(1, top)) * 100);
    const y = el('div', 'gr-rd-y', '<span class="gr-rd-ys">' + ic('gr.cult', 30) + '<i class="gr-rd-b"><u style="width:' + c.toFixed(0) + '%"></u></i><b class="sg-num">' + Math.floor(x.cv || 0) + '</b></span><span class="gr-rd-ys">' + ic('war', 30) + '<i class="gr-rd-b is-war"><u style="width:' + m.toFixed(0) + '%"></u></i><b class="sg-num">' + Math.floor(x.mr || 0) + '</b></span><span class="gr-rd-yy"><small>各项所得</small><b class="sg-num">' + pct(Y - 1) + '</b></span>', box);
    tip(y, '<b>各项所得</b><br>天助 ' + pct(x.yb || 0) + '<br>大工落成 ' + (x.gw || 0) + ' 件 ' + pct(w) + '<br>文武相济 ' + st + ' / ' + top + ' 步 ' + pct(st * N.hands.gain) + '<br><small>文功与武功各有四分，便得一步；里程碑越高，步数越多</small>');
  }

  // ================================================================ 大考的七辐 --
  const TS = { siege: '有强敌来围首都', roads: '商路上盗匪蜂起', embargo: '诸侯约定不与你通商', bribe: '有人重金来挖你的人', famine: '一年不雨', spy: '奸细潜入城中', bid: '有人假借名义争位' };
  function wheel(L) {
    const f = me(), x = Gr.fac(f), tl = x.tl, box = el('div', 'gr-rd-wh', '<i class="gr-rd-ink"></i>', L), K = Rd.TESTS, V = 1.8, R0 = 105, R1 = 345, at = (i, r) => { const a = -Math.PI / 2 + i * 2 * Math.PI / K.length; return [500 + Math.cos(a) * r, 500 + Math.sin(a) * r, a]; };
    const rad = v => R0 + (R1 - R0) * Math.min(1, v / V), need = N.trial.need, inf = K.map(k => { const t = tl ? tl.t.find(y => y.k === k) : null, vis = t && (t.res !== undefined || Rd.warned(tl, t)); return { k, t: vis ? t : null, v: vis ? (t.res !== undefined ? t.got : Rd.score(f, tl, t, true)) : Rd.ready(f, k).v }; });
    const wedge = (i, v, cls) => { const r = rad(v), a = .2, P = [], c = -Math.PI / 2 + i * 2 * Math.PI / K.length; for (const [d, q] of [[-.2, R0 * .8], [-a * 1.15, r * .5 + R0 * .5], [-a * .95, r * .9], [-.02, r * 1.04], [a * .55, r * .93], [a * .8, r * .5 + R0 * .5], [.2, R0 * .8]]) P.push([500 + Math.cos(c + d) * q, 500 + Math.sin(c + d) * q]); return '<path class="' + cls + '" d="M' + P[0].map(z => z.toFixed(1)).join(' ') + ' Q' + P[1].map(z => z.toFixed(1)).join(' ') + ' ' + P[2].map(z => z.toFixed(1)).join(' ') + ' Q' + P[3].map(z => z.toFixed(1)).join(' ') + ' ' + P[4].map(z => z.toFixed(1)).join(' ') + ' Q' + P[5].map(z => z.toFixed(1)).join(' ') + ' ' + P[6].map(z => z.toFixed(1)).join(' ') + 'Z"/>'; };
    const cls = o => (o.t ? o.t.res === 1 ? 'is-pass' : o.t.res === 0 ? 'is-fail' : o.v >= o.t.need ? 'is-ok' : 'is-low' : o.v >= need[0] + need[1] ? 'is-ok' : o.v >= need[0] ? 'is-mid' : 'is-low');
    box.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 1000 1000" aria-hidden="true"><defs><filter id="grRdB" x="-8%" y="-8%" width="116%" height="116%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="3" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="30" result="d"/><feTurbulence type="fractalNoise" baseFrequency=".012 .09" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -7 4.6" result="f"/><feComposite in="d" in2="f" operator="in" result="w"/><feColorMatrix in="d" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 .62 0" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="w"/></feMerge></filter><radialGradient id="grRdJ" gradientUnits="userSpaceOnUse" cx="500" cy="500" r="345"><stop offset=".25" stop-color="#1b5a49"/><stop offset="1" stop-color="#8ff0be"/></radialGradient><radialGradient id="grRdA" gradientUnits="userSpaceOnUse" cx="500" cy="500" r="345"><stop offset=".25" stop-color="#6a3417"/><stop offset="1" stop-color="#ffb45e"/></radialGradient><radialGradient id="grRdM" gradientUnits="userSpaceOnUse" cx="500" cy="500" r="345"><stop offset=".25" stop-color="#5c4a1c"/><stop offset="1" stop-color="#ffe08a"/></radialGradient></defs>' + '<circle class="band" cx="500" cy="500" r="' + rad(need[0] + need[1] / 2).toFixed(0) + '" style="stroke-width:' + (rad(need[0] + need[1]) - rad(need[0])).toFixed(0) + '"/><circle class="rim" cx="500" cy="500" r="' + rad(need[0]).toFixed(0) + '"/>' + '<g filter="url(#grRdB)">' + inf.map((o, i) => wedge(i, o.v, 'sp ' + cls(o))).join('') + '</g>' + inf.map((o, i) => { if (!o.t || o.t.res !== undefined) return ''; const c = -Math.PI / 2 + i * 2 * Math.PI / K.length, r = rad(o.t.need), A = [500 + Math.cos(c - .26) * r, 500 + Math.sin(c - .26) * r], B = [500 + Math.cos(c + .26) * r, 500 + Math.sin(c + .26) * r]; return '<path class="need" d="M' + A.map(z => z.toFixed(1)).join(' ') + ' A' + r.toFixed(1) + ' ' + r.toFixed(1) + ' 0 0 1 ' + B.map(z => z.toFixed(1)).join(' ') + '"/>'; }).join('') + '</svg>');
    el('div', 'gr-rd-c', face(G().ruler(f), 96, { round: true }) + (tl ? '<b class="sg-num">' + Math.max(0, tl.left) + '</b><small>个月</small>' : ''), box);
    inf.forEach((o, i) => {
      const p = at(i, 405), b = el('button', 'gr-rd-sp ' + cls(o) + (o.t && o.t.res === undefined ? ' is-now' : '') + (S.test === o.k ? ' is-on' : ''), '<span>' + ic(Rd.TICON[o.k], 74) + '</span><b>' + Rd.TEST[o.k] + '</b>' + (o.t ? o.t.res === undefined ? '<em class="sg-num">' + Math.max(0, o.t.at - tl.age) + '<small> 个月</small></em>' : '<em>' + (o.t.res ? '过关' : '未过') + '</em>' : ''), box); b.type = 'button'; b.style.left = p[0] / 10 + '%'; b.style.top = p[1] / 10 + '%'; b.setAttribute('aria-pressed', S.test === o.k ? 'true' : 'false');
      tip(b, '<b>' + Rd.TEST[o.k] + '</b><br>' + TS[o.k]); b.addEventListener('click', () => { S.test = o.k; sfx('ui-tab', .8); Scr.redraw(); });
    });
  }
  function test(R) {
    const g = G(), f = me(), x = Gr.fac(f), tl = x.tl, k = S.test; if (tl) { const h = Rd.holds(f, tl.r), tw = tl.t.filter(t => t.res !== undefined).length; el('div', 'gr-rd-t', '<span>' + ic(Rd.ICON[tl.r], 74) + '</span><div><b>' + Rd.NAME[tl.r] + '</b><small>已考 ' + tw + ' / ' + tl.t.length + (tl.fails ? ' · 未过 ' + tl.fails : '') + '</small></div>', R).style.setProperty('--rc', COL[tl.r]); if (!h.ok) el('div', 'gr-rd-gs is-warn', goal(h, tl.r), R); }
    if (!k) { el('p', 'gr-hint', tl ? '点一根辐条，看看怎么准备。' : '七样考验里会来四样，各提前三个月有信。辐条越长越有把握；过了金色的一圈，多半能过。', R); return; }
    const t = tl ? tl.t.find(y => y.k === k && (y.res !== undefined || Rd.warned(tl, y))) : null, rd = Rd.ready(f, k), max = 1.9, need = t ? t.need : N.trial.need[0], sc = t ? (t.res !== undefined ? t.got : Rd.score(f, tl, t, true)) : rd.v;
    const seg = [[ic('gr.star', 22), '本来就有', rd.base]].concat(rd.parts.map(p => [ic(p[0], 26), p[1], p[2]])); if (t && t.plus) seg.push([ic('gr.favour', 26), '临时相助', t.plus]); const pr = t && t.res === undefined && t.by !== undefined ? Math.max(0, sc - rd.v - t.plus) : 0; if (pr > .001) seg.push([ic('generals', 26), '备考的人', pr]);
    el('div', 'gr-rd-tt', '<span>' + ic(Rd.TICON[k], 88) + '</span><div><b>' + Rd.TEST[k] + '</b><small>' + TS[k] + '</small></div>', R);
    el('div', 'gr-rd-sum', '<i class="gr-rd-sb">' + seg.map((s, i) => '<u class="c' + i % 5 + '" style="width:' + (Math.max(0, s[2]) / max * 100).toFixed(1) + '%"></u>').join('') + '<s style="left:' + (need / max * 100).toFixed(1) + '%"></s></i><em class="' + (sc >= need ? 'is-ok' : 'is-low') + '">' + (t && t.res !== undefined ? (t.res ? '过关' : '未过') : sc >= need ? t ? '有把握' : '多半能过' : '还差 ' + Math.ceil((need - sc) * 100)) + '</em>', R);
    el('div', 'gr-rd-pt', seg.map((s, i) => '<span class="c' + i % 5 + '">' + s[0] + s[1] + ' <b class="sg-num">' + Math.round(s[2] * 100) + '</b></span>').join(''), R);
    if (!t) { if (tl) el('p', 'gr-hint', '还没有这一样的消息，也许不会来。', R); return; } if (t.res !== undefined) return;
    // 谁去准备
    const key = Rd.SKILL[k], taken = new Set(Rd.busy(f).filter(id => id !== t.by)), l = g.generalsOf(f).filter(y => !y.dead && !g.isRuler(y) && !taken.has(y.id) && !(y.away && y.away.until > g.monthIndex)).sort((a, b) => Gr.civ(b, key) - Gr.civ(a, key)).slice(0, 8);
    el('div', 'gr-sub', '<b>谁来准备</b><small>' + ic(key, 24) + '</small>', R); const p = el('div', 'gr-rd-ps', null, R);
    l.forEach((y, i) => { const v = Math.round(Gr.civ(y, key)), b = el('button', 'gr-rd-p' + (t.by === y.id ? ' is-on' : ''), face(y, 64) + (i === 0 ? '<i>' + ic('gr.star', 22) + '</i>' : '') + '<b class="sg-num" style="color:' + SG.UI.quality(v) + '">' + v + '</b><small>' + esc(y.name) + '</small>', p); b.type = 'button'; b.setAttribute('aria-pressed', t.by === y.id ? 'true' : 'false'); tip(b, SG.UI.genTip ? SG.UI.genTip(y) : esc(y.name)); b.addEventListener('click', () => { const z = Rd.setPrep(f, t, t.by === y.id ? -1 : y.id); if (!z.ok) { SG.UI.deny(b, z.why); return; } sfx('ui-stamp'); Scr.redraw(); }); });
    // 临时相助
    const w = el('div', 'gr-rd-hp', null, R); for (const [id, i, n, v, c] of [['favour', 'gr.favour', '用一份人情', N.trial.favour, ''], ['gold', 'gold', '花钱打点', N.trial.gold[1], n0(Rd.helpCost(f))], ['tre', 'gr.treasure', '献一件宝材', N.trial.treasure, '']]) { const why = Rd.helpWhy(f, t, id), used = why === '已经用过', b = el('button', 'gr-co-a' + (why ? ' is-off' : '') + (used ? ' is-on' : ''), ic(i, 46) + '<b>' + n + '</b><small class="sg-num">' + (used ? '✓' : '+' + Math.round(v * 100) + (c ? ' · ' + c : '')) + '</small>', w); b.type = 'button'; tip(b, '<b>' + n + '</b>' + (why ? '<br>' + why : '')); b.addEventListener('click', () => { const z = Rd.help(f, t, id); if (!z.ok) { SG.UI.deny(b, z.why); return; } sfx('ui-coins'); Scr.redraw(); }); }
  }

  // ================================================================ 小窗：天助、庆典、归附 --
  function boon() {
    const f = me(), x = Gr.fac(f), p = (x.pb || [])[0]; if (!p) return Promise.resolve(); const g = G();
    return new Promise(done => {
      const win = SG.UI.window('growth-boon', { title: '天助', width: 940, height: 500, className: 'sg-gr sg-gr-boon', onClose: done }), P = win.page; el('p', 'gr-rd-bs', '七次明断，天助你一事', P); const row = el('div', 'gr-rd-bc', null, P);
      p.forEach((o, i) => {
        const [k, v] = o, y = k === 'hero' ? g.generals[v] : null, ok = Rd.boonOk(o), b = el('button', 'gr-rd-bo' + (ok ? '' : ' is-off'), null, row); b.type = 'button';
        b.innerHTML = '<span class="gr-rd-bp">' + (y ? face(y, 150) : ic(k === 'all' ? 'gr.star' : k === 'gold' ? 'gold' : k === 'know' ? 'gr.know' : 'gr.treasure', 150)) + '</span><b>' + (y ? esc(y.name) : k === 'all' ? '长久之福' : k === 'gold' ? '一笔横财' : k === 'know' ? '满室奇书' : '稀世之宝') + '</b>' + (y ? '<span class="gr-rd-bn">' + U.stat('war', y.war) + U.stat('intel', y.intel) + U.stat('pol', y.pol) + '</span><small>来投你帐下</small>' : k === 'all' ? '<em class="sg-num">' + pct(v) + '</em><small>各项所得，永久</small>' : '<em class="sg-num">+' + n0(v) + '</em><small>' + (k === 'gold' ? '金' : k === 'know' ? '学识' : '宝材') + '</small>') + (k === 'all' ? '' : '<span class="gr-rd-bx">各项所得 ' + pct(N.star.boon[1]) + '</span>');
        if (y && SG.UI.genTip) tip(b, SG.UI.genTip(y)); b.addEventListener('click', () => { const z = Rd.takeBoon(f, i); if (!z.ok) { SG.UI.deny(b, '他已有了去处'); return; } sfx('win', .7); win.close(); if (SG.Shell && SG.Shell.refresh) SG.Shell.refresh(); Scr.redraw(); SG.UI.toast('<b>' + (y ? esc(y.name) + '来投' : '天助已领') + '</b>', { seal: '天', kind: 'gold' }); });
      });
    });
  }
  const SCN = { arms: ['attack', 'army'], trade: ['caravan', 'caravan'], learn: ['wenhui', 'scholars'], bind: ['ally', 'envoy'] };
  function ceremony(r, s) {
    const g = G(), f = me(), c = SG.Engage.capitalOf(f) || g.citiesOf(f)[0], win = SG.UI.window('growth-mile', { title: Rd.NAME[r], width: 980, height: 620, className: 'sg-gr sg-gr-mile', foot: true, onClose: () => { Scr.redraw(); if (SG.Shell && SG.Shell.refresh) SG.Shell.refresh(); } }), P = win.page, cv = el('canvas', 'gr-rd-cv', null, P); let live = null; cv.setAttribute('aria-hidden', 'true');
    requestAnimationFrame(() => { try { live = SG.PaintedStage.live(cv, SCN[r][0], { who: SCN[r][1], city: c, zoom: .92, T: 30 }); } catch (e) { /* 只留题字 */ } });
    el('div', 'gr-rd-ct', '<b>第 ' + s + ' 座里程碑</b><span>' + ic(Rd.ICON[r], 96) + '</span>', P); const k = PERK[r]; el('div', 'gr-rd-cg', chip('prestige', '+' + 25 * s, { size: 34 }) + (k ? '<span class="gr-chip">' + ic(k[0], 34) + '<b class="sg-num">' + pct(Gr.perk(f, r) * (r === 'arms' ? .5 : 1)) + '</b><i>' + k[1] + '</i></span>' : ''), P);
    SG.UI.button(win.foot, '继续前行', () => win.close(), { kind: 'seal' }); sfx('win'); void live;
  }
  async function join() {
    const f = me(), x = Gr.fac(f), j = x.jo; if (!j) return; const c = G().cities[j.c], o = c.owner, ok = await SG.UI.confirm(`${c.name}的父老不堪${G().factions[o].name}之治，愿归附于你。\n收下这座城，${G().factions[o].name}对你的好感 −18。`, '开门纳之', '婉言谢绝'); if (!x.jo) return; const z = Rd.accept(f, !!ok); if (z.ok) SG.UI.toast(ok ? `${c.name}归附。` : `已婉谢${c.name}的父老。`, { seal: ok ? '城' : '谢' }); if (ok) sfx('win', .7); if (SG.Shell && SG.Shell.refresh) SG.Shell.refresh(); try { SG.game.map.refresh(G()); } catch (e) { /* 地图未起 */ } Scr.redraw();
  }
  Object.assign(Rd, { boonUI: boon, joinUI: join, ceremony });

  // ================================================================ 页 --
  const at = Scr.tabs.findIndex(t => t.id === 'learn');
  Scr.tabs.splice(at < 0 ? Scr.tabs.length : at + 1, 0, {
    id: 'roads', icon: 'trophy', label: '大业', badge: () => { if (!Rd.on()) return 0; const f = me(), x = Gr.fac(f); return Rd.ripe(f).length + (x.pb ? x.pb.length : 0) + (x.jo ? 1 : 0) + (x.tl ? x.tl.t.filter(t => Rd.warned(x.tl, t) && Rd.score(f, x.tl, t, true) < t.need).length : 0); },
    draw(body, st) {
      const f = me(), x = Gr.fac(f), l = Rd.roads(); if (st.road) { S.r = st.road; S.wheel = false; delete st.road; if (x.tl && x.tl.r === S.r) S.wheel = true; } if (st.test) { S.wheel = true; S.test = st.test; delete st.test; } const wantBoon = st.boon, wantJoin = st.join; delete st.boon; delete st.join;
      if (x.sw && S.r === x.sw[0]) delete x.sw; if (!S.r || !l.includes(S.r)) { S.r = x.goal || l.filter(r => !Rd.shut(r) && r !== 'heaven' && r !== 'tribute').sort((a, b) => Rd.near(f, b) + Rd.stage(f, b) - Rd.near(f, a) - Rd.stage(f, a))[0] || 'arms'; if (x.tl) S.wheel = true; } if (S.wheel && !x.tl && Rd.shut(S.r)) S.wheel = false;
      const L = el('div', 'gr-left', null, body), R = el('div', 'gr-right', null, body); R.dataset.keep = 'rR'; if (S.wheel) wheel(L); else mountain(L);
      if (x.tl || S.wheel) { const b = SG.UI.button(L, ic(S.wheel ? Rd.ICON[S.r] : 'trophy', 26) + '<span>' + (S.wheel ? '回到山路' : '看大考') + '</span>', () => { S.wheel = !S.wheel; S.test = null; sfx('ui-tab', .8); Scr.redraw(); }, { kind: 'paper', small: true }); b.classList.add('gr-rd-sw'); }
      const e = Rd.expect(f); if (!S.wheel) { const c = el('span', 'gr-rd-e', ic('eye', 26) + '<small>天下对你的期望</small><b class="sg-num">×' + e + '</b>', L); tip(c, '开局越有利，天下期望越高：通商、文化、人情、声望的门槛都乘以这个数。'); }
      if (S.wheel) test(R); else { road(R); judge(R); }
      if (wantBoon) setTimeout(boon, 60); if (wantJoin) setTimeout(join, 60);
    },
  });
  // 得星：一笔写成的小星，不打断
  if (SG.Events) SG.Events.on('growth:star', (f, n, why) => { try { if (f !== me() || !SG.UI || !SG.UI.toast || SG.G.busy) return; const s = document.querySelector('.sg-modal .sg-gr, .sg-hud'); if (!s || document.hidden) return; SG.UI.toast(ic('gr.star', 30) + ' <b>明断 +' + nx(n) + '</b> <small>' + (WHY[why] || '') + '</small>', { seal: '明', seconds: 2.4 }); } catch (e) { /* 无画面 */ } });
})();
