'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 「入城」的门（SG.CityView）

   城景由 js/paint-city.js（画与镜头）、js/city3d.js（立体的城）、js/paint-city-view.js（界面）来演；这里只管进出：
   开哪座城、指令怎么接到指令坞、月末 / 换城 / 被别的画面盖住时照样出城。

   SG.CityView.open(city) → Promise（画面推上去就返回，不等关闭）· close() · isOpen(city?) · canBuild(city) · toggle(city)
   SG.CityView.info(scene, id) → 信息签的内容        SG.CityView.SEEN → 各城上次离开时的阶段（只在本次会话里记）
   ========================================================================== */
(function () {
  const SG = window.SG;
  if (!SG || !SG.CityLayout) return;
  const CL = SG.CityLayout, SEEN = new Map();
  const esc = s => (SG.esc ? SG.esc(s) : String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch])));

  function info(scene, id) {
    const fam = scene.family, ctx = scene.ctx;
    const e = scene.extra.find(q => q.id === id);
    if (e) return { id, title: e.label, stageName: e.sub, stage: -1, text: id === 'cottage' ? '城中有尚未出仕的人才：用「搜索」「登用」招揽。' : id === 'landmark' ? '本城的名胜（城级到三级或都城时出现）。' : '「营建」建成的工程。', cmds: id === 'cottage' ? ['搜索', '登用'] : id.indexOf('proj:') === 0 ? ['营建'] : [], pct: null };
    const b = CL.BY_ID[id]; if (!b) return null;
    const st = scene.stages[id]; if (st == null || st < 0) return null;
    let pr = null; try { pr = CL.progress(id, ctx, st); } catch (err) { pr = null; }
    return {
      id, title: CL.nameOf(id, fam), stageName: CL.stageName(id, fam, st), stage: st, text: b.effect || '', cmds: CL.cmdsOf(id),
      driver: pr ? pr.text : '', next: pr && pr.next != null ? pr.nextText : null, pct: pr ? pr.pct : null, near: !!(pr && pr.near), bonus: pr ? pr.bonus : 0,
    };
  }

  // ====================================================================== 游戏里的入口 ==
  let live = null, marchWrapped = false;
  const View = {
    info, SEEN,
    get current() { return live; },
    isOpen(city) { return !!live && (city == null || live.city === city || (city && live.city && live.city.id === city.id)); },
    canBuild(city) { return !!(city && SG.Gfx && SG.Gfx.renderer); },
    /** 进城。画面推上去就返回（不等关闭）：指令坞照常可用。再按一次「入城」= 出城。 */
    open(city) {
      const g = SG.G;
      if (!g || !city || !SG.Gfx || !SG.Gfx.pushScreen) return Promise.resolve(false);
      if (live) { const same = live.city === city; View.close(); if (same) return Promise.resolve(false); }
      const ss = SG.Game && SG.Game.strategy, shell = SG.Shell, mine = city.owner === g.player;
      let first; try { first = CL.ctxFor(g, city); } catch (e) { console.warn('CityView: ' + e.message); return Promise.resolve(false); }
      const fixed = { coastal: first.coastal, river: first.river, waterSide: first.waterSide };
      const tile = name => (shell && shell.tile ? shell.tile(name) : null);
      const PV = SG.PaintCityView; if (!PV || !PV.can(first)) return Promise.resolve(false);
      const scr = new PV.Screen({
        name: city.name, mine,
        develop: kind => { if (ss && ss.do) ss.do(() => ss.cmdDevelop(city, kind)); },
        busy: () => !!(ss && ss.busy),
        onFail: () => { View.close(); if (SG.UI && SG.UI.toast) SG.UI.toast('城景没能打开，请再试一次。'); },
        ctxOf: () => CL.ctxFor(g, city, fixed),
        clockOf: () => (SG.Clock && SG.Clock.hour ? SG.Clock.hour() : 10),      // 题头写的是游戏里的时辰
        // 游戏里的一天从 07:00 走到 20:00（令牌用完入暮）：清晨那段压到 09:20 以后，免得一进城总是灰蒙蒙的晨色
        hourOf: () => { const h = SG.Clock && SG.Clock.hour ? SG.Clock.hour() : 10; return h >= 7 && h < 13.5 ? 9.35 + (h - 7) * (13.5 - 9.35) / 6.5 : h; },
        cmdState: name => { const b = tile(name); return b ? { ok: !b._why } : null; },
        commands: (name, btn) => {
          const b = tile(name);
          if (!b) { if (SG.UI && SG.UI.toast) SG.UI.toast('「' + name + '」此刻不可用。'); return; }
          if (b._why) { if (SG.UI && SG.UI.deny) SG.UI.deny(btn, '<span class="sg-cmd-name">' + esc(name) + '</span>' + b._why); return; }
          if (b._action) b._action();
        },
        shouldClose: () => !!(ss && (ss.endMonth || ss.selected !== city.id)) || SG.G !== g || (SG.Gfx.topScreen && SG.Gfx.topScreen() !== scr),
        onClose: () => View._closed(scr),
      });
      scr.city = city; live = scr;
      // 画面被别的全屏场景盖住时收不到 update：另设一只看门的钟，月末 / 换了城 / 被盖住都照样出城
      scr._watch = setInterval(() => { if (scr.closed) { clearInterval(scr._watch); return; } try { if (scr.o.shouldClose()) scr.close(); } catch (e) { scr.close(); } }, 300);
      const html = document.documentElement;
      html.classList.add('sg-cityview', 'sg-cv-nodock', 'sg-cv-paint');
      SG.Gfx.pushScreen(scr);
      scr._layout();
      const rig = SG.Game && SG.Game.rig; if (rig) { scr._rigWas = rig.inputEnabled; rig.inputEnabled = false; }
      // 出征 / 移动要用大地图：行军开始前先出城
      const map = SG.Game && SG.Game.map;
      if (map && map.march && !marchWrapped) { marchWrapped = true; const orig = map.march; map.march = function () { if (live) View.close(); return orig.apply(this, arguments); }; }
      return Promise.resolve(true);
    },
    toggle(city) { return View.open(city); },
    close() { if (live) live.close(); },
    _closed(scr) {
      if (live === scr) live = null;
      if (scr._watch) { clearInterval(scr._watch); scr._watch = 0; }
      try { SG.Gfx.popScreen(scr); } catch (e) { /* 已出栈 */ }
      const html = document.documentElement; html.classList.remove('sg-cityview', 'sg-cv-nodock', 'sg-cv-paint');
      const rig = SG.Game && SG.Game.rig; if (rig && scr._rigWas != null) rig.inputEnabled = scr._rigWas;
      try { const ss = SG.Game && SG.Game.strategy; if (ss && ss.refreshAll && !ss.busy) ss.refreshAll(); } catch (e) { /* 界面未就绪 */ }
    },
  };
  SG.CityView = View;
})();
