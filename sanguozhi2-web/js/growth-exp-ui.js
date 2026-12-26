'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世 · 大阅与升级（画面；规则在 js/growth-exp.js）
     Gr.reviewUI()  两队面对面，点两边各一人便对调；自己下场（即时会战）或让他们自己比，结果一人一行
     月报里的两件事：有人可提升技能 · 大阅可以开始了
   ========================================================================== */
(function () {
  const SG = window.SG, U = SG && SG.GrowthUI, Od = SG && SG.GrowthOrders, Gr = SG && SG.Growth; if (!U || !Od || !Gr || !Gr.exp) return;
  const G = () => SG.G, { el, ic, face, esc, sfx } = U, tip = (e, h) => SG.UI.tip(e, h), me = () => G().player;
  const learners = () => { try { return SG.Progress.pending(me()).filter(x => !x.dead); } catch (e) { return []; } };
  const choose = l => { if (l.length && SG.CharacterScreen) return SG.CharacterScreen.open(l[0], { list: l, tab: 'skills' }); };
  const power = L => L.reduce((s, x) => s + x.war + x.intel * .35 + (x.level | 0) * 6, 0);

  Gr.reviewUI = function () {
    const f = me(), why = Gr.reviewWhy(f); if (why) { SG.UI.toast(why); return Promise.resolve(); }
    const T = Gr.reviewTeams(f), g = G(), c = SG.Engage.capitalOf(f) || g.citiesOf(f)[0]; let pick = null, busy = 0, live = null;
    return new Promise(done => {
      const win = SG.UI.window('growth-review', { title: '大阅', width: 1080, height: 690, className: 'sg-gr sg-gr-rev', foot: true, onClose: () => { if (live && live.stop) live.stop(); done(); if (SG.Shell && SG.Shell.refresh) SG.Shell.refresh(); if (SG.GrowthScreen && SG.GrowthScreen.redraw) SG.GrowthScreen.redraw(); } }), P = win.page;
      const cv = el('canvas', 'gr-rv-cv', null, P), box = el('div', 'gr-rv', null, P); cv.setAttribute('aria-hidden', 'true'); requestAnimationFrame(() => { try { live = SG.PaintedStage.live(cv, 'laurels', { who: 'drill', city: c, zoom: .92, T: 40 }); } catch (e) { /* 只留名单 */ } });
      const side = i => {
        const s = el('div', 'gr-rv-t is-' + i, '<b class="gr-rv-n">' + (i ? '朱雀队' : '青龙队') + '</b>', box), l = el('div', 'gr-rv-l', null, s);
        for (const x of T[i]) { const b = el('button', 'gr-rv-p' + (pick === x ? ' is-on' : ''), face(x, 86) + '<b>' + esc(x.name) + '</b><small>' + x.level + ' 级</small>', l); b.type = 'button'; if (SG.UI.genTip) tip(b, SG.UI.genTip(x)); b.addEventListener('click', () => { if (busy) return; if (!pick || pick === x || T[i].includes(pick)) { pick = pick === x ? null : x; sfx('ui-tab', .8); } else { const j = 1 - i, a = T[j].indexOf(pick), d = T[i].indexOf(x); T[j][a] = x; T[i][d] = pick; pick = null; sfx('ui-stamp', .8); } draw(); }); }
      };
      function draw() {
        box.textContent = ''; const a = power(T[0]), b = power(T[1]); side(0); el('div', 'gr-rv-m', ic('attack', 92) + '<i class="gr-rv-b"><u style="width:' + (a / (a + b) * 100).toFixed(1) + '%"></u></i><small>不死人，不损兵。点两边各一人对调。</small>', box); side(1);
      }
      draw();
      const end = (r, gave) => { busy = 1; const out = Gr.reviewEnd(f, T, r, gave); result(out, r); };
      const go = SG.UI.button(win.foot, ic('attack', 28) + '<span>我来带青龙队</span>', async () => {
        if (busy) return; busy = 1; go.setEnabled('比试中'); let r; try { r = await SG.BattleRT.review(T, c); } catch (e) { console.warn(e); busy = 0; go.setEnabled(true); SG.UI.toast('战场打不开，让他们自己比。'); end(Gr.reviewGuess(T)); return; }
        if (r.quit) { busy = 0; go.setEnabled(true); SG.UI.toast('这一场没有打完，不算。'); return; }
        const gave = {}; for (const q of r.gens) { const x = G().generals[q.uid]; if (!x || q.away) continue; gave[x.id] = Math.round(q.pay || 0); const w = SG.Progress.earn(x, gave[x.id]); void w; if (q.r && T[0].includes(x)) SG.Progress.learnRanks(x, q.r); } end(r, gave);
      }, { kind: 'seal' }); if (!(SG.BattleRT && SG.BattleRT.on)) go.setEnabled('这台机器打不开战场');
      const lazy = SG.UI.button(win.foot, '<span>让他们自己比</span>', () => { if (!busy) end(Gr.reviewGuess(T)); }, { kind: 'paper' });
      function result(out, r) {
        go.remove(); lazy.remove(); box.textContent = ''; box.classList.add('is-end'); sfx('win'); const h = out.find(o => o.best) || out[0];
        el('div', 'gr-rv-w', '<i>' + ic('trophy', 76) + '</i>' + face(h.gen, 170) + '<b>' + esc(h.gen.name) + '</b><small>夺魁</small>', box); const l = el('div', 'gr-rv-r', '<b class="gr-rv-n">' + (r.win ? '朱雀队' : '青龙队') + '得胜</b>', box);
        for (const o of out.slice().sort((a, b) => (b.best ? 1 : 0) - (a.best ? 1 : 0) || b.n - a.n)) el('div', 'gr-rv-x is-' + o.team, face(o.gen, 48) + '<b>' + esc(o.gen.name) + '</b><span class="sg-num">+' + o.n + '</span><em class="sg-num' + (o.to > o.from ? ' is-up' : '') + '">' + (o.to > o.from ? o.from + ' → ' + o.to : o.to) + '</em>', l);
        const ls = learners(); if (ls.length) SG.UI.button(win.foot, ic('level', 26) + '<span>提升技能</span>', () => { win.close(); choose(ls); }, { kind: 'seal' }); SG.UI.button(win.foot, '收队', () => win.close(), { kind: ls.length ? 'paper' : 'seal' });
      }
    });
  };

  Od.needs.push(g => {
    const f = g.player, l = learners(), o = [];
    if (l.length) o.push({ id: 'lv' + l.map(x => x.id + ':' + x.level).slice(0, 6).join(), w: 24 + Math.min(20, l.length * 3), face: l[0], title: l.length > 1 ? `${l.length} 位武将可提升技能` : `${l[0].name}可提升技能`, line: l.slice(1, 6).map(x => face(x, 34)).join(''), go: '选技能', open: () => choose(l) });
    if (!Gr.reviewWhy(f)) o.push({ id: 'review' + g.year, w: 38, icon: 'gr.dri', title: '一年一度的大阅', line: '分两队比试：不死人，不损兵，人人长本领', go: '去看', open: () => Gr.reviewUI() });
    return o;
  });
})();
