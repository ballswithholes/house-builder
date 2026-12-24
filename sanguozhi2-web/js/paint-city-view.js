'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 画中的城：界面（SG.PaintCityView）

   js/paint-city.js 管画；这里管看与点：十处建筑各挂一枚小圆牌，指着报名字，点下去镜头推近、出一张签（几阶、差多少、能下的指令）。
   指令办完回来，数值过了门槛的建筑当场起造（搭架 → 墨线 → 上色 → 焰火）；城级升了，整幅换新并贺一声。
   规则一概不碰：阶段由 js/city-layout.js 从城的当前数值推出，指令走指令环上原来的那一条。

   SG.PaintCityView.can(ctx, city) → 这座城有没有画（各地文化各有一套；取不到画时用三维的 js/city-view.js）
   SG.PaintCityView.setOf(ctx)     → 用哪一套画
   SG.PaintCityView.Screen         与 CityView.Screen 同一套接口（SG.CityView.open 里二选一）
   SG.PaintCityView.warm(city)     选中自己的城时先把画备好，进城不等
   ========================================================================== */
(function () {
  const SG = window.SG;
  if (!SG || !SG.PaintCity || !SG.CityLayout) return;
  const PC = SG.PaintCity, CL = SG.CityLayout;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const R = (a, b) => a + Math.random() * (b - a), any = a => a[(Math.random() * a.length) | 0];
  const esc = s => (SG.esc ? SG.esc(s) : String(s));
  const icon = (n, z) => (SG.UI && SG.UI.icon ? SG.UI.icon(n, z) : '');
  const sfx = (n, v) => { try { SG.UI.sfx(n, v); } catch (e) { /* 无声 */ } };
  const calm = () => { try { return !!(SG.Motion && (SG.Motion.reduced || SG.Motion.level === 'off')) || matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
  const lean = () => SG.isTouch || (navigator.deviceMemory && navigator.deviceMemory <= 4);
  const el = (t, c, h, p) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; if (p) p.appendChild(e); return e; };

  // 画上的十处 → 规则里的建筑（b）、图标、指令。dev = 开发哪一项（DevKind）
  const ZONES = {
    farm: { b: 'farms', ic: 'develop.land', cmds: ['dev:Land', '输送'] },
    trade: { b: 'market', ic: 'market', cmds: ['市场', '交易', '通商'] },
    recruit: { b: 'barracks', ic: 'recruit', cmds: ['征兵', '移动'] },
    train: { b: 'drill', ic: 'train', cmds: ['训练'] },
    appoint: { b: 'palace', ic: 'appoint', cmds: ['任命', '赏赐', '外交'] },
    search: { b: 'academy', ic: 'search', cmds: ['搜索', '登用', '探索'] },
    attack: { b: 'walls', ic: 'attack', name: '城门', cmds: ['出征', '移动'] },
    build: { b: 'walls', ic: 'build', name: '城墙', cmds: ['营建'] },
    smith: { b: 'workshop', ic: 'develop.industry', name: '铁匠铺', cmds: ['dev:Industry'] },
    houses: { b: 'houses', ic: 'develop.town', cmds: ['dev:Town'] },
  };
  const KEYS = Object.keys(ZONES), CORE = CL.CORE;
  const pic = s => (s >= 3 ? 3 : s >= 1 ? 2 : 1);                       // 五阶 → 三幅画
  const seasonOf = m => (((m - 1) / 3) | 0) % 4;
  const GRADE = { jiangnan: [0.97, 1.02, 1.0], nanzhong: [0.99, 1.02, 0.95] }, DUSTY = { tianshui: 1, wuwei: 1, dunhuang: 1, jincheng: 1, anding: 1 };
  const GOLD = ['#ffd36a', '#fff0b8', '#4fd6b0'], INK = ['#15120f', '#15120f', '#15120f', '#c4301f'];
  const nightAt = h => (h < 5 ? 0.85 : h < 6.5 ? 0.85 * (6.5 - h) / 1.5 : h < 17.4 ? 0 : h < 19.6 ? 0.8 * (h - 17.4) / 2.2 : 0.82);
  const FAM = { roman: 'rome', persia: 'persia', arabia: 'arab', nile: 'africa', oasis: 'silk', indic: 'india', steppe: 'steppe', north: 'north', nanhai: 'seasia', han3: 'korea', wa: 'wa', hua: 'c' }, CUL = { nanman: 'seasia', kushan: 'silk' };
  const setOf = ctx => (ctx.c && ctx.c.culture && CUL[ctx.c.culture]) || CUL[ctx.culture] || FAM[ctx.family] || 'c';
  const dots = (n, of) => { let s = ''; for (let i = 0; i < of; i++) s += '<i' + (i < n ? ' class="on"' : '') + '></i>'; return '<span class="sg-pc-pips">' + s + '</span>'; };

  class PaintCityScreen {
    constructor(o) {
      this.o = o; this.inkPost = false; this.closed = false; this.phone = Math.min(innerWidth, innerHeight) < 500;
      const ctx = this.ctx = o.ctxOf();
      this.keyName = ctx.c.key || ctx.c.name; this.family = ctx.family; this.set = setOf(ctx); this.extra = [];
      const now = CL.stages(ctx), seen = SG.CityView && SG.CityView.SEEN.get(this.keyName);
      // 上次离开时的样子：先照旧画，再当着面长上去
      this.stages = seen && seen.family === ctx.family ? Object.assign({}, now, ...KEYS.map(k => ZONES[k].b).filter(b => seen.stages[b] >= 0 && seen.stages[b] < now[b]).map(b => ({ [b]: seen.stages[b] }))) : now;
      this.level = CL.cityLevel(this.stages);
      this.season = seasonOf(ctx.g.month); this.t = 0; this.pollT = 1.2; this.rev = 0; this.ready = false; this.zone = null; this.over = null; this.act = 0; this.P = []; this.scale = 1; this.slow = 0;
      this.ptr = new Map(); this.timers = new Set();
      this._dom(); this._input();
      PC.dress({ night: nightAt(this._hour()), mirror: (CL.hash(String(this.keyName)) >>> 3) & 1, grade: DUSTY[this.keyName] ? [1.05, 1.0, 0.92] : GRADE[ctx.skin] || [1, 1, 1], reveal: 0 });
      PC.start().then(() => { if (this.closed) return; this._layout(); PC.home(true); return this._show(); })
        .then(ok => { if (this.closed || ok === false) return; PC.still(); this.ready = true; this.root.classList.add('is-in'); if (calm()) this.rev = 1; if (SG.City3D && (PC.pref3d != null ? PC.pref3d : SG.PaintMap && SG.PaintMap.want > 0.5)) { PC.solid(true); this._viewFace(); } })
        .catch(e => { console.warn('PaintCity: ' + e.message); if (!this.closed && o.onFail) o.onFail(); });
    }
    _hour() { return this.o.clockOf ? this.o.clockOf() : 10; }
    _later(ms, f) { const t = setTimeout(() => { this.timers.delete(t); if (!this.closed) f(); }, ms); this.timers.add(t); return t; }
    /** 现在该画哪一幅；比整城先长成的建筑从下一幅里取。 */
    _show() { this.shown = pic(this.level); return PC.show(this.shown, this.season, KEYS.filter(k => pic(this.stages[ZONES[k].b]) > this.shown), this.set, this._where()); }
    /** 这座城在天下图上的位置（城外的山川由此而来）。 */
    _where() { const c = this.city || this.ctx.c, m = SG.Game && SG.Game.map; if (!c || !SG.mapPos) return null; let p; try { p = SG.mapPos(c); } catch (e) { return null; } return p && isFinite(p.x) ? { region: this.o.region || (m && m.region) || (SG.G && SG.G.scenario === 'world' ? 'world' : 'china'), x: p.x, y: p.y, key: String(this.keyName), dock: SG.Ports && SG.Ports.of ? SG.Ports.of(c) : null } : null; }

    // ---------------------------------------------------------------- 界面 --
    _dom() {
      const o = this.o, root = this.root = el('div', 'sg-screen sg-cv sg-pc');
      el('div', 'sg-pc-shade', null, root);
      this.fx = el('canvas', 'sg-pc-fx', null, root); this.g2 = this.fx.getContext('2d');
      this.marks = el('div', 'sg-pc-marks', null, root);
      this.signs = {};
      KEYS.forEach((k, i) => {
        const z = ZONES[k], b = el('button', 'sg-pc-sign', icon(z.ic) + '<span class="sg-pc-tag"><b></b><span></span></span>', this.marks);
        b.type = 'button'; b.dataset.zone = k; b.style.setProperty('--n', i); this.signs[k] = b;
      });
      const bar = this.bar = el('div', 'sg-pc-bar', null, root);
      const round = (cls, ic, label, fn) => { const b = el('button', 'sg-pc-round ' + cls, icon(ic) + '<span>' + label + '</span>', bar); b.type = 'button'; b.addEventListener('click', fn); return b; };
      this.exitBtn = round('sg-cv-exit', 'explore', '地图', () => this.close());
      this.plate = el('div', 'sg-pc-plate', '<b class="sg-pc-name">' + esc(o.name || this.ctx.c.name) + '</b><span class="sg-pc-rank"></span>', bar);
      if (!o.standalone) this.offBtn = round('sg-pc-off', 'generals', '驻将', () => this.toggleDock());
      const vb = this.viewBtn = el('button', 'sg-pc-round sg-pc-view', '<img class="ico v3" src="art/v3d.webp" alt=""><img class="ico v2" src="art/v2d.webp" alt=""><span></span>', bar); vb.type = 'button'; vb.addEventListener('click', e => { if (e.detail > 0) vb.blur(); this.turn3d(); }); this._viewFace();
      this.gauges = el('div', 'sg-pc-gauges sg-dv', null, bar);
      this.fest = el('div', 'sg-pc-fest', null, root);
      this.cry = el('div', 'sg-pc-cry', null, root);
      const host = o.host || (SG.UI && SG.UI.layer && SG.UI.layer('screens')) || document.body;
      if (o.standalone) host.appendChild(root); else host.insertBefore(root, host.firstChild);
      this._fill();
    }
    /** 画 ⇄ 立体：同一座城，镜头绕开或转正，中间没有任何跳变。 */
    turn3d(v) { if (this.act || !this.ready || !SG.City3D) return; const on = v != null ? v : !PC.is3d; if (this.zone) this.leave(); PC.solid(on); PC.pref3d = on; sfx('ui-press-paper', 0.6); this._viewFace(); }
    _viewFace() { const b = this.viewBtn, on = PC.is3d; if (!b) return; b.hidden = !SG.City3D; b.style.display = SG.City3D ? '' : 'none'; b.classList.toggle('is-3d', on); b.lastChild.textContent = on ? '画卷' : '立体'; b.setAttribute('aria-label', on ? '画卷' : '立体'); b.dataset.key = 'L'; }
    /** 牌上的名字与阶、城名下的进度、四项民政。 */
    _fill() {
      const c = this.ctx.c, B = SG.Balance;
      for (const k of KEYS) {
        const s = this.signs[k], st = this.stages[ZONES[k].b], key = this._name(k) + st;
        if (s._k !== key) { s._k = key; s.querySelector('b').textContent = this._name(k); s.querySelector('.sg-pc-tag > span').innerHTML = dots(st + 1, 5); s.setAttribute('aria-label', this._name(k)); }
      }
      const lv = this.level; let sum = 0; for (const b of CORE) sum += Math.max(0, this.stages[b]);
      const a = lv ? Math.ceil(5 * (lv - 0.5)) : 0, z = Math.ceil(5 * (lv + 0.5));
      this.plate.lastChild.innerHTML = '<em>' + CL.LEVEL_NAMES[lv] + '</em>' + (lv < 4 ? dots(sum - a, z - a) + '<em class="is-next">' + CL.LEVEL_NAMES[lv + 1] + '</em>' : '');
      const max = B.StatMax || 999, V = [['土地', c.land, max, 'develop.land'], ['产业', c.industry, max, 'develop.industry'], ['町', c.town, max, 'develop.town']];
      if (typeof c.order === 'number') V.push(['民心', c.order, 100, 'loyalty']);
      const h = V.map(([n, v, m, ic]) => { const p = Math.round(v / m * 100); return '<span class="sg-dv-i" data-k="' + n + '" style="--v:' + (v / m).toFixed(3) + ';--tc:' + (SG.UI && SG.UI.quality ? SG.UI.quality(p) : '#fff') + '"><i class="sg-dv-ring">' + icon(ic) + '</i><b class="sg-num">' + p + '</b></span>'; }).join('');
      if (h !== this._gh) { this._gh = h; this.gauges.innerHTML = h; if (SG.UI && SG.UI.tip) this.gauges.querySelectorAll('.sg-dv-i').forEach((x, i) => SG.UI.tip(x, '<b>' + V[i][0] + '</b>　' + V[i][1] + ' / ' + V[i][2])); }
    }
    _name(k) { return ZONES[k].name || CL.nameOf(ZONES[k].b, this.family); }
    toggleDock(show) { document.documentElement.classList.toggle('sg-cv-nodock', show != null ? !show : !document.documentElement.classList.contains('sg-cv-nodock')); this.offBtn && this.offBtn.classList.toggle('is-on', !document.documentElement.classList.contains('sg-cv-nodock')); }

    // ---------------------------------------------------------------- 建筑的签 --
    visit(k) {
      if (!this.ready || this.act || !k) return;
      if (this.card) this.card.remove();
      this.zone = k; this.toggleDock(false); this._over(k); this.root.classList.add('is-near'); sfx('ui-page', 0.5);
      const [x, y] = PC.mark(k), sx = PC.is3d ? PC.sign(k)[0] * 100 : PC.mirrored ? 100 - x : x, side = sx < 50 ? -1 : 1, z = 1.45;      // side：建筑让到哪一边，签在另一边
      const f = side * 0.17 * (PC.mirrored ? -1 : 1);
      if (PC.is3d) PC.focus(k, side); else PC.look(x / 100 - f * Math.min(1, innerWidth / innerHeight / 1.5) * 0.97 / z, y / 100, z);
      this.card = el('div', 'sg-pc-card ' + (side < 0 ? 'is-r' : 'is-l'), null, this.root); this._cardKey = '';
      this._card();
    }
    leave() {
      if (!this.zone) return;
      this.zone = null; if (this.card) { const c = this.card; this.card = null; c.classList.add('is-out'); setTimeout(() => c.remove(), 180); }
      this._over(null); this.root.classList.remove('is-near'); PC.home();
    }
    _card() {
      const k = this.zone, C = this.card; if (!k || !C) return;
      const z = ZONES[k], o = this.o, I = SG.CityView.info(this, z.b); if (!I) return;
      const mine = o.mine !== false, L = [];
      if (mine) for (const c of z.cmds) {
        const dev = c.startsWith('dev:') ? c.slice(4) : null, name = dev ? '开发' : c, st = o.cmdState ? o.cmdState(name) : { ok: true };
        if (st) L.push({ dev, name, ok: st.ok });
      }
      const key = JSON.stringify([k, I.stage, I.driver, I.next, L]);
      if (key === this._cardKey) return; this._cardKey = key;
      const cost = l => (l.dev ? '<small>' + icon('token') + '1 ' + icon('gold') + (SG.Balance.DevelopCost || 50) + '</small>' : '');
      C.innerHTML = '<div class="sg-pc-ch">' + icon(z.ic) + '<div><h3>' + esc(this._name(k)) + '</h3><p><em>' + esc(I.stageName || '') + '</em>' + dots(I.stage + 1, 5) + '</p></div></div>' +
        (I.driver ? '<div class="sg-pc-drv"><span>' + esc(I.driver) + '</span>' + (I.next != null ? '<b>' + esc(I.next) + '</b>' : '<b>已至鼎盛</b>') + '</div><div class="sg-pc-prog"><i style="width:' + Math.round((I.pct == null ? 1 : I.pct) * 100) + '%"></i></div>' : '') +
        (mine ? '' : '<p class="sg-pc-foe">他国之城：只可观看。</p>');
      L.forEach((l, i) => {
        const b = el('button', 'sg-pc-cmd' + (i ? '' : ' is-main') + (l.ok ? '' : ' is-off'), icon(l.dev ? z.ic : SG.UIIcons && SG.Shell ? this._cmdIcon(l.name) : '') + '<span>' + l.name + '</span>' + cost(l), C);
        b.type = 'button'; b.dataset.cmd = l.name;
        b.addEventListener('click', () => { if (l.dev && l.ok && o.develop) o.develop(SG.DevKind[l.dev]); else if (o.commands) o.commands(l.name, b); });
      });
      const x = el('button', 'sg-pc-x', '×', C); x.type = 'button'; x.setAttribute('aria-label', '关闭'); x.addEventListener('click', () => this.leave());
    }
    _cmdIcon(name) { for (const g of SG.Shell.DOCK) for (const c of g[2]) if (c[0] === name) return c[1]; return 'city'; }
    /** 指着哪一处。 */
    _over(k) {
      if (k === this.over) return;
      if (this.over) this.signs[this.over].classList.remove('is-lit');
      this.over = k; if (k) this.signs[k].classList.add('is-lit');
      PC.hover(k); this.root.classList.toggle('is-hot', !!k && !this.zone);
    }

    // ---------------------------------------------------------------- 手势 --
    _input() {
      const root = this.root, P = this.ptr; let moved = 0, pinch = null;
      this._offs = [];
      const on = (t, type, fn, opt) => { t.addEventListener(type, fn, opt); this._offs.push(() => t.removeEventListener(type, fn, opt)); };
      const pos = e => [e.clientX, e.clientY], ui = e => e.target.closest && e.target.closest('.sg-pc-card, .sg-pc-bar'), sign = e => { const s = e.target.closest && e.target.closest('.sg-pc-sign'); return s ? s.dataset.zone : null; };
      const at = (x, y) => PC.pick(x / this.w, y / this.h);
      this.par = [0, 0]; this.parG = [0, 0];
      on(root, 'contextmenu', e => e.preventDefault());
      on(root, 'pointerdown', e => {
        if (this._skip) { this._skip(); return; }
        if (ui(e)) return;
        const [x, y] = pos(e); P.set(e.pointerId, { x, y, z: sign(e) });
        if (P.size === 1) moved = 0; else { const a = [...P.values()]; pinch = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y); moved = 99; }
      });
      on(window, 'pointermove', e => {
        const [x, y] = pos(e), q = P.get(e.pointerId);
        this.parG = [x / this.w - 0.5, y / this.h - 0.5];
        if (!q) { if (e.pointerType !== 'touch' && !this.zone && this.ready && !this.act) this._over(root.contains(e.target) && !ui(e) ? sign(e) || at(x, y) : null); return; }
        const dx = x - q.x, dy = y - q.y; q.x = x; q.y = y; moved += Math.abs(dx) + Math.abs(dy);
        if (moved < 6 || this.act) return;
        if (P.size === 1) { if (!this.zone) { if (PC.is3d && !(e.buttons & 2) && !e.shiftKey) PC.orbit(-dx / this.w, dy / this.h); else PC.pan(dx / this.w, dy / this.h); } root.classList.add('is-drag'); }
        else if (P.size === 2 && !this.zone) { const a = [...P.values()], d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y); if (d > 8 && pinch > 8) PC.zoom(pinch / d, (a[0].x + a[1].x) / 2 / this.w, (a[0].y + a[1].y) / 2 / this.h); PC.pan(dx / 2 / this.w, dy / 2 / this.h); pinch = d; }
      });
      const up = e => {
        const q = P.get(e.pointerId); if (!q) return; P.delete(e.pointerId); if (!P.size) root.classList.remove('is-drag');
        if (e.type === 'pointercancel' || P.size || moved >= 6 || e.button > 0 || this.act) return;
        const k = q.z || at(q.x, q.y);
        if (this.zone) { const was = this.zone; this.leave(); if (k && k !== was) this.visit(k); } else this.visit(k);
      };
      on(window, 'pointerup', up); on(window, 'pointercancel', up);
      on(root, 'wheel', e => { e.preventDefault(); if (ui(e) || this.act || !this.ready) return; if (this.zone) this.leave(); PC.zoom(Math.exp(clamp(e.deltaY * (e.deltaMode ? 30 : 1), -140, 140) * (e.ctrlKey ? 0.008 : 0.0016)), e.clientX / this.w, e.clientY / this.h); }, { passive: false });
      this.marks.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) this._over(sign(e)); });
      this.marks.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.visit(sign(e)); } });
      on(window, 'keydown', e => {
        const t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
        if (typing || this.closed || e.ctrlKey || e.metaKey || e.altKey || this._covered()) return;
        const k = e.key;
        if (this._skip && /^(Escape|Enter| )$/.test(k)) { e.preventDefault(); e.stopPropagation(); this._skip(); return; }
        if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); if (this.zone) this.leave(); else this.close(); return; }
        if (this.zone || this.act) return;
        const m = { ArrowLeft: [1, 0], a: [1, 0], ArrowRight: [-1, 0], d: [-1, 0], ArrowUp: [0, 1], w: [0, 1], ArrowDown: [0, -1], s: [0, -1] }[k.length === 1 ? k.toLowerCase() : k];
        if (k === 'l' || k === 'L') { this.turn3d(); return; }
        if (m) { e.preventDefault(); if (PC.is3d) PC.orbit(-m[0] * 0.05, m[1] * 0.05); else PC.pan(m[0] * 0.09, m[1] * 0.12); } else if (k === '+' || k === '=') PC.zoom(0.8, 0.5, 0.5); else if (k === '-') PC.zoom(1.25, 0.5, 0.5); else if (k === 'Home') PC.home();
      });
    }
    _covered() { return !!((SG.UI && SG.UI.anyModal && SG.UI.anyModal()) || (!this.o.standalone && SG.Gfx && SG.Gfx.topScreen && SG.Gfx.topScreen() !== this)); }

    // ---------------------------------------------------------------- 尺寸 --
    _layout() { this.resize(innerWidth, innerHeight); }
    resize(w, h) {
      this.w = w; this.h = h; PC.size(w, h);
      const f = Math.min(1.5, window.devicePixelRatio || 1); this.fx.width = w * f | 0; this.fx.height = h * f | 0; this.fk = f;
    }

    // ---------------------------------------------------------------- 每帧 --
    render(R) { PC.render(R); }
    update(dt) {
      if (this.closed || !this.ready) return;
      this.t += dt; const e = 1 - Math.exp(-dt * 3), C = calm();
      for (const i of [0, 1]) this.par[i] += (this.parG[i] - this.par[i]) * e;
      PC.parallax(this.par[0], this.par[1], C || PC.zoomed ? 0 : 1);
      if (this.rev < 1) this.rev = Math.min(1, this.rev + dt / 1.25);
      const n = nightAt(this._hour()); this.night = this.night === undefined ? n : this.night + (n - this.night) * (1 - Math.exp(-dt * 1.2));
      PC.dress({ night: this.night, hour: this._hour(), reveal: this.rev });
      if (!PC.step(C ? 3 : this.t, C ? 1 : Math.min(dt, 0.3)) && !PC.ok) { if (this.o.onFail) this.o.onFail(); return; }
      this._place(); this._particles(Math.min(dt, 0.05));
      this.pollT -= dt; if (this.pollT <= 0) { this.pollT = 0.4; this._poll(); }
    }
    _place() {
      const W = this.w, H = this.h, u = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16, short = H < 560, top = short ? 70 : 6.6 * u, put = [];
      const bottom = H - (short ? 84 : 9.2 * u);
      for (const k of KEYS) {
        const b = this.signs[k], [x0, y0, seen] = PC.sign(k), x = clamp(x0 * W, 30, W - 30), y = clamp(y0 * H, top, bottom);
        const no = !seen || Math.abs(x - x0 * W) > 60 || Math.abs(y - y0 * H) > 70 || put.some(q => Math.hypot(q[0] - x, q[1] - y) < (short ? 40 : 48));
        if (!no) put.push([x, y]);
        b.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-50%)'; b.style.visibility = no ? 'hidden' : '';
      }
    }
    _mid(k) { const [x, y] = PC.sign(k); return [x * this.w, y * this.h]; }

    // ---------------------------------------------------------------- 火花 --
    burst(x, y, n, f, tone, t) {
      if (calm()) return; n = n || 34; f = f || 1; tone = tone || GOLD;
      for (let i = 0; i < n; i++) { const a = R(0, 6.3), v = R(60, 360) * f; this.P.push({ t: t || 'spark', c: any(tone), x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, g: 240, s: R(5, 13), life: R(0.5, 1.25), max: 1.25 }); }
      if (n > 30) this.P.push({ t: 'ring', c: tone[0], x, y, vx: 0, vy: 0, g: 0, life: 0.7, max: 0.7, s: 140 * f });
    }
    firework() {
      const W = this.w, H = this.h, x = R(W * 0.12, W * 0.88), y = R(H * 0.08, H * 0.42), c = any([['#ffd36a', '#fff0b8'], ['#ff6d5c', '#ffd36a'], ['#5ff0c0', '#fff'], ['#cb8cff', '#fff'], ['#5cb0ff', '#fff']]), n = 46;
      this.P.push({ t: 'spark', c: '#ffe9a8', x, y: H * 0.7, vx: 0, vy: -(H * 0.7 - y) / 0.5, g: 0, s: 9, life: 0.5, max: 0.5 });
      this._later(480, () => { for (let i = 0; i < n; i++) { const a = i / n * 6.283, v = R(230, 300) * (i % 2 ? 1 : 0.62); this.P.push({ t: 'star', c: any(c), x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 70, dr: 1.7, s: R(7, 13), life: R(1, 1.6), max: 1.6 }); } });
    }
    _glow(c) {
      const m = PaintCityScreen._spr || (PaintCityScreen._spr = {});
      if (!m[c]) { const v = m[c] = document.createElement('canvas'); v.width = v.height = 32; const g = v.getContext('2d'), q = g.createRadialGradient(16, 16, 0, 16, 16, 16); q.addColorStop(0, '#fff'); q.addColorStop(0.25, c); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, 32, 32); }
      return m[c];
    }
    _particles(d) {
      const g = this.g2, P = this.P; if (!P.length && !this._dirty) return;
      g.setTransform(this.fk, 0, 0, this.fk, 0, 0); g.clearRect(0, 0, this.w, this.h); this._dirty = P.length > 0;
      for (let i = P.length - 1; i >= 0; i--) {
        const p = P[i]; p.life -= d; if (p.life <= 0) { P.splice(i, 1); continue; }
        p.vy += p.g * d; if (p.dr) { const k = Math.exp(-p.dr * d); p.vx *= k; p.vy *= k; } p.x += p.vx * d; p.y += p.vy * d;
        const k = Math.min(1, p.life / p.max * 1.6);
        if (p.t === 'ring') { const u = 1 - p.life / p.max; g.globalCompositeOperation = 'lighter'; g.globalAlpha = (1 - u) * 0.34; g.strokeStyle = p.c; g.lineWidth = 3 * (1 - u) + 0.6; g.beginPath(); g.arc(p.x, p.y, p.s * (0.2 + u), 0, 6.283); g.stroke(); }
        else if (p.t === 'drop') { g.globalCompositeOperation = 'source-over'; g.globalAlpha = k; g.fillStyle = p.c; g.beginPath(); g.ellipse(p.x, p.y, p.s * 0.5, p.s * 0.7, Math.atan2(p.vy, p.vx), 0, 6.283); g.fill(); }
        else if (p.t === 'star') {                                       // 焰火：拖尾的星，起先暗、散开了才亮，免得挤成一团白
          const a = p.a = (p.a || 0) + d, q = k * Math.min(1, 0.05 + a * a * 9), l = Math.min(0.11, a * 0.7), z = p.s * 0.62;
          g.globalCompositeOperation = 'lighter'; g.globalAlpha = q * 0.55; g.strokeStyle = p.c; g.lineCap = 'round'; g.lineWidth = p.s * 0.2; g.beginPath(); g.moveTo(p.x - p.vx * l, p.y - p.vy * l); g.lineTo(p.x, p.y); g.stroke();
          g.globalAlpha = q; g.drawImage(this._glow(p.c), p.x - z, p.y - z, z * 2, z * 2);
        }
        else { g.globalCompositeOperation = 'lighter'; g.globalAlpha = k; g.drawImage(this._glow(p.c), p.x - p.s, p.y - p.s, p.s * 2, p.s * 2); }
      }
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    }
    shake(k) { if (!calm()) this.root.animate([0, 1, 2, 3, 4, 5, 6].map(i => ({ translate: (i % 6 ? R(-8, 8) * (1 - i / 7) * k : 0) + 'px ' + (i % 6 ? R(-6, 6) * (1 - i / 7) * k : 0) + 'px' })), { duration: 420 }); }
    _cry(html, ms) { this.cry.innerHTML = html; this.cry.classList.remove('is-on'); void this.cry.offsetWidth; this.cry.classList.add('is-on'); clearTimeout(this._cryT); this._cryT = this._later(ms, () => this.cry.classList.remove('is-on')); }

    // ---------------------------------------------------------------- 长大 --
    /** 数值变了就看看：谁升了阶、整城升没升。指令没办完、有窗开着，都等一等。 */
    _poll() {
      const o = this.o; if (o.shouldClose && o.shouldClose()) { this.close(); return; }
      if (this.act) return;
      const q = o.ctxOf().g; if (q && seasonOf(q.month) !== this.season) { this._turn(seasonOf(q.month)); return; }
      if (this._covered() || (o.busy && o.busy()) || document.hidden || PC.turning) return;       // 画与模型正在互换：等换好了再演
      let ctx; try { ctx = o.ctxOf(); } catch (e) { return; }
      const was = this.stages, now = CL.stages(ctx, was), lv = CL.cityLevel(now), ups = KEYS.filter(k => now[ZONES[k].b] > was[ZONES[k].b] && k !== 'attack'), lvUp = lv > this.level;
      const less = KEYS.some(k => now[ZONES[k].b] < was[ZONES[k].b]) || lv < this.level;
      this.ctx = ctx; this.stages = now;
      if (!ups.length && !lvUp) { this.level = lv; if (less) this._show(); this._fill(); this._card(); return; }
      this._celebrate(ups, lvUp, lv);
    }
    /** 换季：旧景化进纸里，新景从墨里长出来（新画先备好，不空等）。 */
    async _turn(season) {
      this.act = 1; this.season = season;
      try { await PC.load(this.shown, season, this.set); if (this.closed) return; if (!calm()) PC.still(); await this._show(); this.rev = calm() ? 1 : 0; } catch (e) { /* 仍用旧画 */ } finally { this.act = 0; }
    }
    async _celebrate(ups, lvUp, lv) {
      this.act = 1; this.leave(); this.toggleDock(false); this.root.classList.add('is-show');
      const wait = ms => new Promise(ok => this._later(ms, ok));
      try {
        // 先演画面真要变的，最多两处；其余的一起亮一下
        const big = ups.filter(k => pic(this.stages[ZONES[k].b]) > this.shown && !PC.grown(k)).slice(0, 2), small = ups.filter(k => big.indexOf(k) < 0);
        for (const k of big) { await this._raise(k); await wait(calm() ? 200 : 1700); }
        if (!big.length && small.length) { const k = small[0]; await this._note(k); await wait(calm() ? 200 : 1500); }
        for (const k of small) { const [x, y] = this._mid(k); this.burst(x, y, 40, 1.1); }
        if (lvUp) await this._glory(lv); else await this._show();
      } finally {
        if (!this.closed) { this.level = lv; this.act = 0; this.root.classList.remove('is-show'); PC.hover(null); PC.home(); this._fill(); }
      }
    }
    _shout(k) { const st = this.stages[ZONES[k].b]; this._cry(icon(ZONES[k].ic) + '<div><small>' + esc(this._name(k)) + '</small><b>' + esc(CL.stageName(ZONES[k].b, this.family, st)) + '</b>' + dots(st + 1, 5) + '</div>', 2300); }
    /** 一处建筑起造：镜头推近，搭架、墨线、上色，末了一声。 */
    _raise(k) {
      return new Promise(ok => {
        const three = PC.is3d, D = calm() ? 0.05 : three ? 5 : 4.4, t0 = this.t, [x, y] = PC.mark(k), W = three ? 110 : 190;
        if (three) { PC.focus(k, 0); if (!calm()) PC.drift(0.11); } else PC.look(x / 100, y / 100 + 0.02, 1.8); PC.hover(k); sfx('ui-press-paper', 0.6);
        let n = 0; const chips = setInterval(() => { if (this.closed) { clearInterval(chips); return; } const u = (this.t - t0) / D, [X, Y] = this._mid(k); this.burst(X + R(-W, W), Y + (three ? 150 - 130 * u : 130 - 250 * u) + R(-20, 20), three ? 4 : 6, 0.5); if (++n % 6 === 0) this.shake(0.3); }, 150);
        PC.grow(k, D, () => {
          clearInterval(chips); if (this.closed) return ok();
          const [X, Y] = this._mid(k); this.burst(X, Y, 90, 2.1); this.shake(0.9); sfx('ui-coins', 0.7); if (!calm()) for (let i = 0; i < 4; i++) this._later(i * 230, () => this.firework());
          this._shout(k); this._fill(); ok();
        });
      });
    }
    /** 画面不变的升阶：推近，亮一亮。 */
    _note(k) { const [x, y] = PC.mark(k); if (PC.is3d) PC.focus(k, 0); else PC.look(x / 100, y / 100, 1.5); PC.hover(k); return new Promise(ok => this._later(calm() ? 50 : 700, () => { const [X, Y] = this._mid(k); this.burst(X, Y, 70, 1.5); sfx('ui-coins', 0.6); this._shout(k); this._fill(); ok(); })); }
    /** 整城升格：画面从城中向外换新，焰火，大字。点一下跳过。 */
    _glory(lv) {
      return new Promise(ok => {
        const fast = calm(), change = pic(lv) > this.shown && pic(lv) <= this.shown + 1, D = fast ? 0.1 : PC.is3d ? 5.4 : 3.4, W = this.w, H = this.h; let end = false, shows = 0, sparks = 0;
        const three = PC.is3d; this.root.classList.add('is-fest'); PC.hover(null); if (three) PC.survey(calm() ? 0 : 0.07); else PC.look(0.6, 0.42, 1.13);
        const close = () => { if (end) return; end = true; this._skip = null; clearInterval(shows); this.fest.classList.remove('is-on'); this.root.classList.remove('is-fest'); this._later(500, () => { this.fest.innerHTML = ''; }); ok(); };
        const title = () => {
          clearInterval(sparks); if (this.closed) return ok();
          this.level = lv; this._show(); PC.flash(0.22); this.shake(1.3); sfx('ui-stamp', 0.9); sfx('ui-coins', 0.7); this.burst(W / 2, H * 0.46, 90, 2.4); this._later(90, () => this.burst(W / 2, H * 0.46, 70, 1.7, INK, 'drop'));
          const E = SG.Engage && SG.Engage.CFG && SG.Engage.CFG.prestige, fame = (E && E.cityLevel || 10) * lv, G = [];
          if (this.o.mine !== false && fame > 0 && SG.Engage) G.push(icon('prestige') + '<b>人望</b><b>+' + fame + '</b>');
          G.push(icon('build') + '<b>街市一新</b>');
          this.fest.innerHTML = '<span class="sg-pc-rays"></span><span class="sg-pc-dab"></span><p><b>' + esc(this.o.name || this.ctx.c.name) + '</b> <span>升为</span></p><h2>' + CL.LEVEL_NAMES[lv] + '</h2><ul>' + G.map((x, i) => '<li style="--n:' + i + '">' + x + '</li>').join('') + '</ul>';
          this.fest.classList.add('is-on');
          if (!fast) { for (let i = 0; i < 4; i++) this._later(i * 170, () => this.firework()); shows = setInterval(() => { if (this.closed) { clearInterval(shows); return; } this.firework(); }, 360); }
          this._skip = close; this._later(fast ? 2500 : 5000, close);
        };
        this._later(fast ? 0 : 600, () => {
          if (!change || !PC.ok) { title(); return; }
          const t0 = this.t; PC.rise(D, title); sfx('ui-press-paper', 0.6);
          if (!fast) sparks = setInterval(() => { if (this.closed) { clearInterval(sparks); return; } const u = (this.t - t0) / D; if (u < 0 || u > 1) return; if (three) { const [X, Y] = this._mid(KEYS[Math.floor(Math.random() * KEYS.length)]); this.burst(X + R(-50, 50), Y + R(0, 50), 3, 0.45); return; } const [cx, cy] = PC.spot(62, 42), r = u * 1.45 * W * 0.78; for (let i = 0; i < 7; i++) { const a = R(0, 6.283), x = cx * W + Math.cos(a) * r, y = cy * H + Math.sin(a) * r; if (x > -20 && x < W + 20 && y > -20 && y < H + 20) this.burst(x, y, 4, 0.4); } }, 70);
        });
      });
    }

    close() {
      if (this.closed) return; this.closed = true;
      if (this.o.remember !== false && SG.CityView) SG.CityView.SEEN.set(this.keyName, { family: this.family, stages: Object.assign({}, this.stages) });
      for (const f of this._offs) f(); for (const t of this.timers) clearTimeout(t); this.timers.clear();
      PC.hide(); this.root.remove();
      if (this.o.onClose) this.o.onClose(this);
    }
  }

  let warmT = 0;
  SG.PaintCityView = {
    Screen: PaintCityScreen, ZONES, pic, dead: false,
    can(ctx) { return !this.dead && !!ctx && !!FAM[ctx.family] && !SG.noPaint; },
    setOf,
    warm(city) {
      clearTimeout(warmT); if (this.dead || lean() || !city || !SG.G || city.owner !== SG.G.player) return;
      warmT = setTimeout(() => { try { const x = CL.ctxFor(SG.G, city, { coastal: false, river: false }); if (this.can(x)) PC.start().then(() => PC.load(pic(CL.cityLevel(CL.stages(x))), seasonOf(SG.G.month), setOf(x))).catch(() => {}); } catch (e) { /* 备画只是优化 */ } }, 1500);
    },
  };
})();
