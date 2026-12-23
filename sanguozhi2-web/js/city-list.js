'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 我的城（SG.CityList）

   左边滑出一列画着城的牌子：指着哪张，地图上那座城就亮起来；点一下，地图飞过去；再点「指令」或「入城」。
   列开着也能接着看地图、换城；君主所在的城排在最前。

   SG.CityList.toggle(on?) · open · refresh()
   SG.CityList.home()          飞到君主所在的城（右下角的君主小像、快捷键 R）
   SG.CityList.go(id, close)   飞到一座城
   ========================================================================== */
(function () {
  const SG = window.SG;
  if (!SG || typeof document === 'undefined') return;
  const G = () => SG.G, Sh = () => SG.Shell, esc = s => SG.esc(String(s == null ? '' : s));
  const icon = n => (SG.UIIcons ? SG.UIIcons.svg(n) : '');
  const sfx = (n, v) => { try { SG.UI.sfx(n, v); } catch (e) { /* 无声 */ } };
  let el = null, list = null, sel = -1, key = '';

  const seat = () => { const g = G(), r = g && g.ruler(g.player); return r && r.city >= 0 ? g.cities[r.city] : null; };
  function threat(c) {
    const g = G(), mine = g.troopsIn(c); let t = 0;
    for (const i of c.links) { const o = g.cities[i]; if (o.owner >= 0 && o.owner !== g.player && !g.allied(o.owner, g.player)) t = Math.max(t, g.troopsIn(o)); }
    return t > mine * 1.2;
  }
  function row(c) {
    const g = G(), off = g.officersIn(c), gov = c.governor >= 0 ? g.generals[c.governor] : null, ru = g.ruler(g.player), free = off.filter(x => !x.moved).length, home = ru && ru.city === c.id;
    const face = home ? ru : gov, o = typeof c.order === 'number' ? c.order : null;
    return '<canvas class="sg-ct-pic" width="150" height="150" data-pic="' + c.id + '"></canvas>' +
      '<span class="sg-ct-main"><b>' + esc(c.name) + '</b><span class="sg-ct-st"><span>' + icon('troops') + '<i>' + g.troopsIn(c).toLocaleString('en-US') + '</i></span>' +
      (o === null ? '' : '<span>' + icon('loyalty') + '<i style="color:' + (SG.UI.quality ? SG.UI.quality(o) : '#fff') + '">' + o + '</i></span>') +
      '<span' + (free ? '' : ' class="is-0"') + '>' + icon('generals') + '<i>' + free + '</i></span></span></span>' +
      (threat(c) ? '<span class="sg-ct-war">' + icon('attack') + '</span>' : '') +
      (face ? '<span class="sg-ct-face' + (home ? ' is-ruler' : '') + '">' + SG.UI.frame(face, { size: 44, round: true }) + '</span>' : '');
  }
  function build() {
    const hud = Sh().hud;
    el = document.createElement('div'); el.className = 'sg-ctl'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', '我的城池');
    el.innerHTML = '<div class="sg-ctl-h"><b>我的城池</b><span class="sg-ctl-n"></span></div><div class="sg-ctl-l"></div>';
    SG.UI.button(el.firstChild, '', () => toggle(false), { className: 'sg-close', ariaLabel: '收起' });
    list = el.lastChild; hud.appendChild(el);
    const cityAt = e => { const b = e.target.closest && e.target.closest('.sg-ct'); return b ? +b.dataset.id : -1; };
    list.addEventListener('pointerover', e => { const id = cityAt(e); if (SG.PaintMap && e.pointerType !== 'touch') SG.PaintMap.hover(id); });
    list.addEventListener('pointerleave', () => { if (SG.PaintMap) SG.PaintMap.hover(-1); });
    list.addEventListener('focusin', e => { const id = cityAt(e); if (id >= 0 && SG.PaintMap) SG.PaintMap.hover(id); });
    list.addEventListener('click', e => {
      const id = cityAt(e); if (id < 0) return;
      const act = e.target.closest('[data-act]');
      if (act) { const c = G().cities[id]; toggle(false); Sh().ss.selectCity(id); if (act.dataset.act === 'in' && SG.CityView) Sh().ss.do(() => SG.CityView.open(c)); return; }
      go(id);
    });
    list.addEventListener('keydown', e => {
      const L = [...list.querySelectorAll('.sg-ct-b')], i = L.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = L[Math.max(0, Math.min(L.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]; if (n) n.focus(); }
    });
  }
  function draw() {
    const g = G(); if (!el || !g) return;
    const at = seat(), C = g.citiesOf(g.player).slice().sort((a, b) => (b === at) - (a === at) || g.troopsIn(b) - g.troopsIn(a));
    const k = C.map(c => [c.id, c.name, g.troopsIn(c), c.order, c.governor, g.officersIn(c).filter(x => !x.moved).length, threat(c)].join()).join('|') + sel;
    if (k === key) return; key = k;
    el.classList.toggle('is-many', C.length > 7);
    el.querySelector('.sg-ctl-n').textContent = C.length;
    const top = list.scrollTop;
    list.innerHTML = C.map((c, i) => '<div class="sg-ct' + (c.id === sel ? ' is-on' : '') + (c === at ? ' is-home' : '') + '" data-id="' + c.id + '" style="--n:' + Math.min(i, 12) + '"><button type="button" class="sg-ct-b" aria-label="' + esc(c.name) + '">' + row(c) + '</button>' +
      (c.id === sel ? '<div class="sg-ct-go"><button type="button" data-act="cmd">' + icon('appoint') + '<span>指令</span></button><button type="button" data-act="in">' + icon('gate') + '<span>入城</span></button></div>' : '') + '</div>').join('');
    list.scrollTop = top;
    if (SG.PaintMap && SG.PaintMap.pics) SG.PaintMap.pics(C.map(c => c.id)).then(P => { for (const cv of list.querySelectorAll('canvas[data-pic]')) { const s = P.get(+cv.dataset.pic); if (s) { cv.getContext('2d').drawImage(s, 0, 0, 150, 150); cv.classList.add('is-in'); } } }, () => {});
  }
  // 飞过去：列占着左边，城落在余下的空处正中
  function fly(id) {
    const g = G(), c = g.cities[id], rig = SG.Game.rig; if (!c || !rig) return;
    const p = SG.mapPos(c), d = Math.min(rig.desiredDistance || rig.distance, 46), wide = el && el.classList.contains('is-open') && innerWidth > 700 ? el.offsetWidth + el.offsetLeft : 0;
    const u = 2 * Math.tan(17 * Math.PI / 180) * d / innerHeight, dx = wide / 2 * u, y = rig.yaw * Math.PI / 180;
    rig.flyTo(p.x - dx * Math.cos(y), p.y + dx * Math.sin(y), d);
    if (SG.PaintMap) SG.PaintMap.hover(id);
  }
  function go(id) {
    const ss = Sh().ss; if (!ss) return;
    if (ss.selected >= 0) ss.selectCity(-1);
    sfx('ui-press-paper', 0.6);
    sel = id; draw(); fly(id);
    const b = list && list.querySelector('.sg-ct.is-on'); if (b) b.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    if (innerWidth <= 700) toggle(false);
  }
  function toggle(on) {
    if (!el || !el.isConnected) { if (on === false) return; build(); key = ''; }
    const is = el.classList.contains('is-open'), to = on === undefined ? !is : !!on;
    if (to === is) return;
    if (to) { const ss = Sh().ss; if (ss && ss.selected >= 0) ss.selectCity(-1); sel = -1; key = ''; draw(); void el.offsetWidth; } else if (SG.PaintMap) SG.PaintMap.hover(-1);
    el.classList.toggle('is-open', to); sfx('ui-page', 0.6);
    document.documentElement.classList.toggle('sg-ctl-open', to);
    const b = Sh().el.bCities; if (b) b.classList.toggle('is-on', to);
    if (Sh().ss) Sh().ss._occDirty = true;
  }
  function home() {
    const c = seat(), ss = Sh().ss; if (!c || !ss) return;
    sfx('ui-press-paper', 0.6);
    if (api.open) { go(c.id); return; }
    const rig = SG.Game.rig, far = rig.distance > 60;
    if (ss.selected === c.id) ss.selectCity(-1);
    if (far) rig.flyTo(SG.mapPos(c).x, SG.mapPos(c).y, 46).then(() => { if (ss.selected < 0 && !ss.busy) ss.selectCity(c.id); }); else ss.selectCity(c.id);
  }
  const api = SG.CityList = { toggle, home, go, seat, get open() { return !!(el && el.isConnected && el.classList.contains('is-open')); }, get el() { return el; }, refresh() { if (this.open) draw(); else key = ''; } };
})();
