'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世 · 百家之学的画面（页签 learn；规则在 js/growth-learn.js）
     左：三张大画牌挑一门（选中的学，另一张可留到下回）；没有牌时是一圈学问的进度、五派命题、学士与供养
     右：各派已学的技艺（悬停看规矩）· 融会：两门相合，差哪一门一看便知
   ========================================================================== */
(function () {
  const SG = window.SG, U = SG && SG.GrowthUI, L = SG && SG.Learn, Scr = SG && SG.GrowthScreen;
  if (!U || !L || !Scr) return;
  const Gr = SG.Growth, D = SG.GrowthData, N = D.N.learn, Od = SG.GrowthOrders, G = () => SG.G, { el, ic, chip, face, n0, nx, esc, sfx } = U, tip = (e, h) => SG.UI.tip(e, h);
  const SN = [0, 1, 2, 3, 4, 5].map(i => (D.SCHOOL || {})[L.SCH[i]] || ['农学', '工学', '商学', '政学', '兵学', '方技'][i]), SI = ['gr.farm', 'gr.smith', 'gr.market', 'gr.gov', 'gr.fgt', 'gr.book'];
  const GAIN = [['收成', N.school[0]], ['营建省 2 %，货价', N.school[1]], ['税与货价', N.school[2]], ['民心 +1.3，治理费更省', 0], ['兵力', N.school[4]], ['各地的绝活', 0]];
  const pic = (id, size, cls) => { const u = SG.JadeArt && SG.JadeArt.techUrl ? SG.JadeArt.techUrl(id) : ''; return u ? '<img class="ico' + (cls ? ' ' + cls : '') + '" src="' + u + '" width="' + size + '" height="' + size + '" alt="" draggable="false">' : ic('gr.t.' + id, size, cls); };
  L.pic = pic;
  const gain = s => (GAIN[s][1] ? GAIN[s][0] + ' +' + Math.round(GAIN[s][1] * 1000) / 10 + ' %' : GAIN[s][0]);
  const about = t => '<b>' + esc(t.name) + '</b><br>' + esc(t.rule) + '<br><small>' + SN[t.s] + ' · ' + gain(t.s) + '</small>';
  let S = { pick: null, keep: null, key: '' };

  function hand(box, h) {
    const f = G().player, x = Gr.fac(f), key = h.map(t => t.id).join(); if (S.key !== key) S = { key, pick: null, keep: null };
    const best = L.best(f), kn = x.kn || {}; el('div', 'gr-ln-t', '<b>学成一门技艺</b><small>选一门来学，另一门可以留到下回</small>', box);
    const row = el('div', 'gr-ln-hand n' + h.length, null, box), pick = S.pick && h.find(t => t.id === S.pick);
    h.forEach((t, i) => {
      const p = L.pairOf(t.id), pt = p ? L.tech(p.o) : null, whole = p && kn[p.o], c = el('button', 'gr-tk s' + t.s + (pick === t ? ' is-pick' : pick ? ' is-rest' : ''), '<span class="gr-tk-s">' + ic(SI[t.s], 24) + SN[t.s] + '</span>' + (best === t ? '<span class="gr-tk-b">' + ic('gr.star', 26) + '</span>' : '') + '<span class="gr-tk-p">' + pic(t.id, 132) + '</span><b class="gr-tk-n">' + esc(t.name) + '</b><span class="gr-tk-r">' + esc(t.rule) + '</span><small>' + gain(t.s) + '</small>' +
        (p ? '<span class="gr-tk-i' + (whole ? ' is-on' : '') + '"' + SG.UI.tipAttr('<b>融会 · ' + esc(L.insight(p.id).name) + '</b><br>' + esc(L.insight(p.id).rule) + '<br><small>' + esc(t.name) + ' ＋ ' + esc(pt.name) + '</small>') + '>' + pic(pt.id, 34) + '<em>' + (whole ? '凑成融会' : '相合') + '</em></span>' : ''), row);
      c.type = 'button'; c.style.setProperty('--i', i); if (best === t) tip(c.querySelector('.gr-tk-b'), '眼下最合用'); c.setAttribute('aria-pressed', pick === t ? 'true' : 'false');
      c.addEventListener('click', () => { S.pick = t.id; if (S.keep === t.id || !S.keep) { const r = h.filter(y => y !== t).sort((a, b) => L.worth(f, b, h) - L.worth(f, a, h))[0]; S.keep = r ? r.id : null; } sfx('ui-tab', .8); Scr.redraw(); });
    });
    const ft = el('div', 'gr-ln-f', null, box); if (!pick) { el('span', 'gr-hint', '点一张牌。', ft); return; }
    const kp = el('div', 'gr-ln-k', '<small>留下</small>', ft); for (const t of h) if (t !== pick) { const b = el('button', 'gr-ln-kb' + (S.keep === t.id ? ' is-on' : ''), pic(t.id, 34) + '<span>' + esc(t.name) + '</span>', kp); b.type = 'button'; b.setAttribute('aria-pressed', S.keep === t.id ? 'true' : 'false'); tip(b, about(t)); b.addEventListener('click', () => { S.keep = S.keep === t.id ? null : t.id; sfx('ui-tab', .6); Scr.redraw(); }); }
    SG.UI.button(ft, pic(pick.id, 34) + '<span>学 · ' + esc(pick.name) + '</span>', () => {
      const r = L.take(f, pick.id, S.keep); if (!r.ok) { SG.UI.toast(r.why); return; } sfx('ui-stamp');
      SG.UI.toast(r.insight ? '<b>融会贯通 · ' + esc(r.insight.name) + '</b> ' + esc(r.insight.rule) : '<b>' + esc(r.tech.name) + '</b> ' + esc(r.tech.rule), { seal: r.insight ? '通' : '学', kind: r.insight ? 'gold' : undefined }); S = { key: '' }; Scr.redraw();
    }, { kind: 'seal' });
  }

  function progress(box) {
    const f = G().player, x = Gr.fac(f), cost = L.cost(f), have = x.know || 0, rate = x.kr || 0, k = Math.min(1, have / cost), left = Math.max(1, Math.ceil((cost - have) / Math.max(.1, rate))), sch = Gr.staff(f, 'sch');
    const w = el('div', 'gr-ln-w', '<div class="gr-ln-ring" style="--k:' + (k * 360).toFixed(1) + 'deg">' + ic('gr.know', 128) + '</div><div class="gr-ln-wt"><b class="sg-num">' + nx(Math.floor(have)) + '<small> / ' + n0(cost) + '</small></b><span>' + (rate ? chip('gr.know', '+' + nx(rate), { u: '月' }) + (left < 200 ? chip('month', left, { u: '个月' }) : '') : '<em class="gr-why">还没有人做学问</em>') + '</span></div>', box); void w;
    const kept = x.kp && L.tech(x.kp); if (kept) { const b = el('div', 'gr-ln-kept', '<small>留着</small>' + pic(kept.id, 40) + '<span>' + esc(kept.name) + '</span>', box); tip(b, about(kept)); }
    el('div', 'gr-sub', '<b>命题</b><small>指明学派，多花四分之一学问</small>', box);
    const a = el('div', 'gr-ln-ask', null, box); for (let i = 0; i < 5; i++) { const b = el('button', 'gr-ln-q s' + i + (x.ask === i ? ' is-on' : ''), ic(SI[i], 54) + '<b>' + SN[i] + '</b>', a); b.type = 'button'; b.setAttribute('aria-pressed', x.ask === i ? 'true' : 'false'); tip(b, '<b>' + SN[i] + '</b><br>每学一门：' + gain(i)); b.addEventListener('click', () => { L.ask(f, i); sfx('ui-tab', .8); Scr.redraw(); }); }
    el('div', 'gr-sub', '<b>学士</b>', box); const r = el('div', 'gr-ln-s', null, box);
    for (const y of sch) el('span', 'gr-ln-sf', face(y, 58) + '<small class="sg-num">+' + nx(Gr.civ(y, 'intel') / D.N.officer.know) + '</small>', r);
    const add = el('button', 'gr-ln-add', ic('gr.sch', 44) + '<b>' + (sch.length ? '再任一位' : '任命学士') + '</b>', r); add.type = 'button'; add.addEventListener('click', () => { sfx('ui-tab', .8); Scr.open('posts', { job: 'sch' }); });
    if (sch.length) {
      const most = L.patronMax(f), o = Od && Od.find(f, { k: 'learn' }), p = el('div', 'gr-ln-p', '<span>' + ic('gold', 30) + '<b>供养学士</b><small>' + N.patron[0] + ' 金换一点学问，每人每月至多 ' + N.patron[1] + ' 点</small></span>', box), n = Math.min(most, Math.floor(x.gold / N.patron[0]));
      const b = SG.UI.button(p, ic('gr.know', 26) + '<span>+' + n + ' · ' + n0(n * N.patron[0]) + ' 金</span>', () => { const q = L.patron(f, n); if (q.ok) { sfx('ui-coin'); Scr.redraw(); } }, { kind: 'paper' }); b.setEnabled(n > 0 ? true : most ? '金不足' : '这个月供养已足');
      if (Od) { const s = el('button', 'gr-auto' + (o && !o.off ? ' is-on' : ''), '<i></i><span>每月照办</span>', p); s.type = 'button'; s.setAttribute('aria-pressed', o && !o.off ? 'true' : 'false'); s.addEventListener('click', () => { if (o) Od.remove(f, o.id); else Od.add(f, { k: 'learn' }); sfx('ui-tab', .7); Scr.redraw(); }); }
    }
  }

  function known(R) {
    const f = G().player, kn = Gr.fac(f).kn || {}, l = L.known(f);
    el('div', 'gr-sub', '<b>已学</b><small class="sg-num">' + l.length + ' / ' + L.all.length + '</small>', R);
    const g = el('div', 'gr-ln-g', null, R);
    for (let s = 0; s < 6; s++) { const m = l.filter(t => t.s === s), r = el('div', 'gr-ln-r s' + s, '<span class="gr-ln-h">' + ic(SI[s], 36) + '<b>' + SN[s] + '</b></span>', g); tip(r.firstChild, '<b>' + SN[s] + '</b><br>每学一门：' + gain(s)); const b = el('div', 'gr-ln-i', null, r); for (const t of m) { const e = el('span', 'gr-ln-x', pic(t.id, 46), b); e.tabIndex = 0; tip(e, about(t)); } if (!m.length) el('small', 'gr-hint', '还没有', b); }
    const P = L.insights.map(p => ({ p, a: !!kn[p.of[0]], b: !!kn[p.of[1]], on: !!kn[p.id] })).sort((x, y) => y.on * 4 + y.a + y.b - (x.on * 4 + x.a + x.b)), got = P.filter(x => x.on).length;
    el('div', 'gr-sub', '<b>融会</b><small class="sg-num">' + got + ' / ' + P.length + '</small>', R);
    const q = el('div', 'gr-ln-ins', null, R); for (const { p, a, b, on } of P) { const [x, y] = p.of.map(L.tech), e = el('span', 'gr-ins' + (on ? ' is-on' : a || b ? ' is-half' : ''), '<i class="' + (a ? 'on' : '') + '">' + pic(x.id, 42) + '</i><i class="' + (b ? 'on' : '') + '">' + pic(y.id, 42) + '</i><b>' + esc(p.name) + '</b>', q); e.tabIndex = 0; tip(e, '<b>' + esc(p.name) + '</b><br>' + esc(p.rule) + '<br><small>' + esc(x.name) + (a ? ' ✓' : '') + ' ＋ ' + esc(y.name) + (b ? ' ✓' : '') + '</small>'); }
  }
  const at = Scr.tabs.findIndex(t => t.id === 'store');
  Scr.tabs.splice(at < 0 ? Scr.tabs.length : at, 0, { id: 'learn', icon: 'gr.know', label: '学问', badge: () => (L.hand(G().player).length ? 1 : 0), draw(body) { const A = el('div', 'gr-left', null, body), R = el('div', 'gr-right', null, body), h = L.hand(G().player); A.dataset.keep = 'lL'; R.dataset.keep = 'lR'; if (h.length) hand(A, h); else progress(A); known(R); } });
})();
