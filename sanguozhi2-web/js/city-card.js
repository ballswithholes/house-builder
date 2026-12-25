'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 指着的城（SG.CityCard）

   地图上鼠标指着一座城：城亮起、微微浮起，旁边出一张小名片——
   主君的旗、城名与等级、君主、太守；人口、兵、金、粮、武将。选中的城有账册，不出名片。

   SG.CityCard.at(id, dt)      每帧（paint-map.js）：指着哪座城，-1 = 没有
   ========================================================================== */
(function () {
  const SG = window.SG;
  if (!SG || typeof document === 'undefined') return;
  const G = () => SG.G, esc = s => SG.esc(String(s == null ? '' : s)), n0 = v => Math.round(v).toLocaleString('en-US');
  const icon = n => (SG.UIIcons ? SG.UIIcons.svg(n) : '');
  let el = null, cur = -1, wait = 0, key = '', W = 0, H = 0, hint = '';

  function html(c) {
    const g = G(), f = c.owner >= 0 ? g.factions[c.owner] : null, ru = f ? g.ruler(f.id) : null, gov = c.governor >= 0 ? g.generals[c.governor] : null, off = g.officersIn(c);
    let lvl = ''; try { const lv = SG.Econ.cityLevel(c); lvl = SG.Econ.levelName(lv) + ' · ' + '一二三四五'[lv] + '级'; } catch (e) { lvl = ''; }
    const who = (gen, role, big) => '<div class="sg-cc-who' + (big ? ' is-big' : '') + '">' + SG.UI.frame(gen, { size: big ? 54 : 38, round: true }) + '<span><small>' + role + '</small><b>' + esc(gen.name) + '</b></span></div>';
    const it = (i, l, v) => '<span class="sg-cc-i">' + i + '<span><small>' + l + '</small><b>' + v + '</b></span></span>';
    return '<div class="sg-cc-h">' + (f ? '<i class="sg-cc-flag" style="--fc:' + f.color + '" lang="zh" data-no-i18n>' + esc(SG.PaintMap.charOf(f, g)) + '</i>' : '') + '<div><b class="sg-cc-n">' + esc(c.name) + '</b><small class="sg-cc-lv">' + esc(lvl) + '</small></div></div>' +
      '<div class="sg-cc-p">' + (ru ? who(ru, '君主', true) : '<div class="sg-cc-who"><b>空城</b></div>') + (gov && gov !== ru ? who(gov, '太守', false) : '') + '</div>' +
      '<div class="sg-cc-g">' + it(icon('develop.town') || icon('city'), '人口', Math.round(c.population / 10000) + '万人') + it(icon('troops'), '兵', n0(g.troopsIn(c))) + it(icon('gold'), '金', n0(c.gold)) + it(icon('food'), '粮', n0(c.food)) + it(icon("generals"), "众将", off.length + (f ? '<small class="sg-cap' + (g.roomIn(c) <= 0 ? ' is-full' : '') + '"> / ' + g.officerCap(c) + '</small>' : '')) + it(icon('shield'), '防', SG.cityDefense ? SG.cityDefense(c) : 0) + '</div>';
  }
  function at(id, dt) {
    const g = G(), hud = SG.Shell && SG.Shell.hud;
    if (id < 0 || !g || !hud || !hud.isConnected || (SG.UI.anyModal && SG.UI.anyModal())) { if (cur >= 0) { cur = -1; el.classList.remove('is-on'); } wait = 0; return; }
    const c = g.cities[id];
    if (id !== cur) {
      // 稍停一下才出；已经开着时立刻换
      if (cur < 0 && (wait += dt) < 0.09) return;
      wait = 0; cur = id;
      if (!el) { el = document.createElement('div'); el.className = 'sg-cc'; el.setAttribute('aria-hidden', 'true'); }
      if (el.parentNode !== hud) hud.appendChild(el);
      key = '';
    }
    const k = [id, c.owner, c.governor, n0(c.gold), c.food, g.troopsIn(c), g.month].join();
    if (k !== key) {
      key = k; const f = c.owner >= 0 ? g.factions[c.owner] : null;
      el.style.setProperty('--fc', f ? f.color : '#8f8a78'); el.innerHTML = html(c); el.classList.toggle('is-own', c.owner === g.player);
      W = el.offsetWidth; H = el.offsetHeight; el.classList.add('is-on');
    }
    // 摆在城的右边；右边不够就左边，不压住城
    const t = SG.PaintMap.townOf(id); if (!t) return;
    const p = SG.Gfx.worldToScreen(t.pos), r = t.px, x = p.x + r + 14 + W < innerWidth - 8 ? p.x + r + 14 : p.x - r - 14 - W, y = Math.max(86, Math.min(innerHeight - H - 8, p.y - H * 0.55)), h = Math.max(8, x) + ',' + y;
    if (h !== hint) { hint = h; el.style.transform = 'translate(' + Math.round(Math.max(8, x)) + 'px,' + Math.round(y) + 'px)'; }
  }
  SG.CityCard = { at, get el() { return el; } };
})();
