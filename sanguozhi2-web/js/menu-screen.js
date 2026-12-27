'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 第四版 · 菜单（UI-V4 §6）
   漆框窗口，左栏书签式导航：继续 · 记录 · 读取 · 卷宗 · 设置 · 操作说明 · 返回标题；四个存档位（月初自动 + 三份手动），
   每张存档卡：地图缩略图、君主立绘、剧本 · 年月、城 · 将 · 金、记录时间 · 游玩时长；旧版（第三版 / 第二版）记录在「读取」页
   以「旧版记录」卡出现，经原有的迁移读入。Ctrl / ⌘ + S 快速记录到最近一次手动记录的档位（缺省「一」）。
   存档的读写一律经由 GameState 的存档位接口（js/model.js：saveSlot / loadSlot / listSaves / deleteSlot）。

   SG.MenuScreen.open(page?, opts?) → Promise   page: 'save' | 'load' | 'dossier' | 'help'（缺省 'save'；在标题画面打开时缺省 'load'）
       opts.fromTitle：标题画面（没有进行中的局面：只有 读取 · 设置 · 操作说明）；读取成功时 Promise 兑现为 { loaded: GameState }
   SG.MenuScreen.quickSave() → bool       SG.MenuScreen.keyCard() → Promise（快捷键一览）    SG.MenuScreen.isOpen()
   SG.MenuScreen.autoSave(g?) → { ok, error }   「自动」档（月初、返回标题前），带地图缩略图     SG.MenuScreen.thumbnail() → dataURL | null
   SG.MenuScreen.help(chapter?) → Promise （操作说明窗口）
   SG.SaveSlots（纯逻辑，tests/saves.js）：
     cards(list?) → [{ slot, label, empty, entry, legacy }]（自动 + 一二三，另有旧版记录时追加）
     save(g, slot, { thumb }) → { ok, error }   quickSlot() / setQuickSlot(slot)   label(slot)   fmtPlay(ms)   fmtTime(ts, now)
     storageOk() → bool    scenarioShort(id)
   ========================================================================== */
(function () {
  const W = typeof window !== 'undefined' ? window : globalThis;
  const SG = (W.SG = W.SG || {});
  const esc = s => (SG.esc ? SG.esc(String(s === undefined || s === null ? '' : s)) : String(s));

  // ================================================================ SG.SaveSlots（纯逻辑）==
  const UI_KEY = 'sanguozhi2_ui_v4';
  const LABEL = { auto: '自动', 1: '一', 2: '二', 3: '三', legacy: '旧版' };
  function storage() { try { return typeof localStorage !== 'undefined' && localStorage ? localStorage : null; } catch (e) { return null; } }
  function readUi() { const st = storage(); if (!st) return {}; try { const o = JSON.parse(st.getItem(UI_KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
  function writeUi(k, v) { const st = storage(); if (!st) return; try { const o = readUi(); o[k] = v; st.setItem(UI_KEY, JSON.stringify(o)); } catch (e) { /* 隐私模式 */ } }
  let quickMem = null;
  const SaveSlots = {
    SLOTS: ['auto', 1, 2, 3],
    label(slot) { return LABEL[slot] || String(slot); },
    storageOk() {
      const st = storage();
      if (!st) return false;
      try { const k = '__sg_probe'; st.setItem(k, '1'); st.removeItem(k); return true; } catch (e) { return false; }
    },
    list() { const GS = SG.GameState; try { return GS && GS.listSaves ? GS.listSaves() : []; } catch (e) { return []; } },
    // 自动 + 一二三（空档也列出），另有旧版记录时追加一张
    cards(list) {
      list = list || SaveSlots.list();
      const out = SaveSlots.SLOTS.map(s => {
        const e = list.find(x => x && String(x.slot) === String(s)) || null;
        return { slot: s, label: SaveSlots.label(s), empty: !e || !!e.broken, broken: !!(e && e.broken), entry: e };
      });
      const lg = list.find(x => x && x.slot === 'legacy');
      if (lg) out.push({ slot: 'legacy', label: '旧版', empty: false, legacy: true, entry: lg });
      return out;
    },
    quickSlot() { if (quickMem) return quickMem; const v = readUi().lastSlot; return v >= 1 && v <= 3 ? v : 1; },
    setQuickSlot(slot) { if (slot >= 1 && slot <= 3) { quickMem = slot; writeUi('lastSlot', slot); } },
    // 写入：playMs 与缩略图随索引；手动档记为「最近的手动档」（Ctrl+S 用）
    save(g, slot, opts) {
      opts = opts || {};
      const GS = SG.GameState;
      if (!g || !g.saveSlot) return { ok: false, error: '没有可记录的局面。' };
      let ok = false;
      try { ok = g.saveSlot(slot, { playMs: opts.playMs !== undefined ? opts.playMs : g.playMs | 0, thumb: opts.thumb || null }) !== false; } catch (e) { ok = false; }
      if (ok && slot !== 'auto') SaveSlots.setQuickSlot(+slot);
      return ok ? { ok: true, error: null } : { ok: false, error: (GS && GS.saveError) || '记录失败。' };
    },
    fmtPlay(ms) {
      const m = Math.max(0, Math.floor((ms || 0) / 60000));
      const h = Math.floor(m / 60);
      return h > 0 ? h + ' 小时 ' + (m % 60) + ' 分' : (m % 60) + ' 分';
    },
    fmtTime(ts, now) {
      if (!(ts > 0)) return '';
      const d = new Date(ts), n = new Date(now || Date.now());
      const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      if (d.toDateString() === n.toDateString()) return '今天 ' + hm;
      const y = new Date(n); y.setDate(n.getDate() - 1);
      if (d.toDateString() === y.toDateString()) return '昨天 ' + hm;
      return (d.getFullYear() !== n.getFullYear() ? d.getFullYear() + '年' : '') + (d.getMonth() + 1) + '月' + d.getDate() + '日';
    },
    scenarioShort(id) { const p = SG.Periods && SG.Periods.of(id); return id === 'world' ? '天下大势' : p ? p.name : '董卓专横'; },
  };
  SG.SaveSlots = SaveSlots;
  if (typeof document === 'undefined') return;     // Node（tests/saves.js）只要上面的纯逻辑

  // ================================================================ 画面 ==
  const UI = () => SG.UI;
  const icon = (id, size) => (SG.UIIcons ? SG.UIIcons.svg(id, size) : '');
  const G = () => SG.G;
  function h(tag, cls, html, parent) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined && html !== null) e.innerHTML = html;
    if (parent) parent.appendChild(e);
    return e;
  }
  // 地图缩略图：300 × 172 JPEG（质量 0.7），隐藏界面后从 WebGL 画布截取（渲染后立刻读取）
  function thumbnail() {
    try {
      const Gfx = SG.Gfx;
      if (!Gfx || !Gfx.renderer || Gfx.topScreen()) return null;
      Gfx.render();
      const src = Gfx.renderer.domElement;
      const c = document.createElement('canvas');
      c.width = 300; c.height = 172;
      const k = Math.max(300 / src.width, 172 / src.height);
      const w = src.width * k, hh = src.height * k;
      c.getContext('2d').drawImage(src, (300 - w) / 2, (172 - hh) / 2, w, hh);
      const url = c.toDataURL('image/jpeg', 0.7);
      return url.length > 40 && url.length < 40000 ? url : null;
    } catch (e) { return null; }
  }
  function adviser(g) {
    const gs = g.generalsOf(g.player).filter(x => !x.dead);
    const cap = g.ruler(g.player) ? g.ruler(g.player).city : -1;
    const pool = gs.filter(x => x.city === cap && !g.isRuler(x));
    return (pool.length ? pool.reduce((a, b) => (b.intel > a.intel ? b : a)) : g.ruler(g.player)) || null;
  }

  const NAV = [
    ['continue', '继续', 'play'], ['save', '记录', 'save'], ['load', '读取', 'load'], ['dossier', '卷宗', 'dossier'],
    ['settings', '设置', 'settings'], ['help', '操作说明', 'help'],
  ];
  let cur = null;
  const MenuScreen = {
    isOpen() { return !!(cur && !cur.win.closed); },
    open(page, opts) {
      opts = opts || {};
      if (cur && !cur.win.closed) { cur.show(page || cur.page); return cur.promise; }
      const fromTitle = !!opts.fromTitle;
      const ss = SG.Game && SG.Game.strategy;
      if (!fromTitle && ss && (ss.busy || ss.endMonth) && page !== 'help') { UI().deny(null, '指令或月末处理进行中，请稍候再打开菜单。'); return Promise.resolve(null); }
      let resolveP;
      const promise = new Promise(r => { resolveP = r; });
      const win = UI().window('menu', { title: fromTitle ? '读取记录' : '菜　单', seal: fromTitle ? '读' : '菜', info: fromTitle ? '自动记录与三份手动记录' : 'Esc 返回游戏', width: fromTitle ? 960 : 1020, height: fromTitle ? 610 : 650, side: true, foot: true, className: 'sg-menu' + (fromTitle ? ' is-solo' : ''), onClose: () => { removeEventListener('resize', moreHint); cur = null; resolveP(st.result || null); } });
      const st = cur = { win, page: null, sel: null, result: null, promise, fromTitle };
      const nav = h('nav', 'sg-menu-nav', null, win.side);
      const navBtns = {};
      for (const [id, label, ic] of NAV) {
        if (fromTitle && (id === 'continue' || id === 'save' || id === 'dossier')) continue;
        const b = UI().button(nav, label, () => {
          if (id === 'continue') { win.close(); return; }
          if (id === 'settings') { if (SG.SettingsScreen) SG.SettingsScreen.open(); return; }
          st.show(id);
        }, { kind: 'ghost', icon: ic, className: 'sg-menu-item', sound: 'paper' });
        navBtns[id] = b;
      }
      if (SG.I18n && SG.I18n.langSwitch) SG.I18n.langSwitch(nav).classList.add('sg-menu-lang');   // 第五版：界面语言（游戏中、标题画面都在）
      h('div', 'sg-menu-navsp', null, nav);
      if (!fromTitle) {
        // 第七版：单挑模式（四名武将的格斗；与本局无关，打完回到这里）
        if (SG.FightMode) UI().button(nav, '单挑模式', () => { win.close(); setTimeout(() => SG.FightMode.open(), 60); }, { kind: 'ghost', icon: 'attack', className: 'sg-menu-item', sound: 'paper' });
        UI().button(nav, '返回标题', () => MenuScreen.toTitle(), { kind: 'ghost', icon: 'gate', className: 'sg-menu-item is-exit', sound: 'paper' });
      }
      // 矮屏的侧栏放不下七个书签时可上下滑动：没滑到底时底边淡出（「返回标题」在下面）
      function moreHint() { const sd = win.side; if (sd) sd.classList.toggle('can-more', sd.scrollHeight - sd.scrollTop - sd.clientHeight > 4); }
      win.side.addEventListener('scroll', moreHint, { passive: true });
      addEventListener('resize', moreHint);
      requestAnimationFrame(moreHint);
      // 页脚：剧本 · 势力 · 年月 · 已游玩
      const g = G();
      if (!fromTitle && g && g.playerFaction) {
        const pm = SG.Shell && SG.Shell.playMs ? SG.Shell.playMs() : g.playMs | 0;
        h('div', 'sg-note', esc(SaveSlots.scenarioShort(g.scenario)) + ' · ' + esc(g.playerFaction.name) + ' · ' + g.year + '年' + g.month + '月 · 已游玩 ' + SaveSlots.fmtPlay(pm) + '　<span class="sg-muted">存档第 4 版</span>', win.foot);
      } else h('div', 'sg-note', '存档存于本机浏览器', win.foot);
      h('div', 'sg-spacer', null, win.foot);
      st.footBtns = h('div', 'sg-menu-foot', null, win.foot);
      st.show = (id) => {
        st.page = id;
        for (const k of Object.keys(navBtns)) navBtns[k].classList.toggle('is-current', k === id);
        st.footBtns.innerHTML = '';
        win.page.innerHTML = '';
        win.page.scrollTop = 0;
        if (id === 'save' || id === 'load') MenuScreen._slots(st, id);
        else if (id === 'dossier') MenuScreen._dossier(st);
        else if (id === 'help') MenuScreen._help(st, win.page);
        if (SG.Motion) SG.Motion.play(win.page, [{ opacity: 0, transform: 'translateX(8px)' }, { opacity: 1, transform: 'none' }], { dur: 140 });
      };
      st.show(page || (fromTitle ? 'load' : 'save'));
      if (fromTitle) requestAnimationFrame(() => { const c = win.page.querySelector('.sg-slotcard.is-sel'); if (c && !win.closed) c.focus({ preventScroll: true }); });
      win.onKey = k => {
        if (k === 'ArrowUp' || k === 'ArrowDown') {
          const ids = Object.keys(navBtns).filter(x => x !== 'continue' && x !== 'settings');
          const i = ids.indexOf(st.page);
          st.show(ids[(i + (k === 'ArrowDown' ? 1 : -1) + ids.length) % ids.length]);
          UI().sfx('ui-tab');
          return true;
        }
        // Enter：键盘移到的导航签 / 存档卡片上 = 按下它；否则 = 页脚的朱印钮（记录于「一」/ 读取）——由 SG.UI.window 处理
        return false;
      };
      return promise;
    },

    // ---- 记录 / 读取 ----
    _slots(st, mode) {
      const win = st.win, page = win.page;
      const g = G();
      h('div', 'sg-menu-ph', '<span class="sg-h2">' + (mode === 'save' ? '记录进度' : '读取进度') + '</span><span class="sg-muted">' + (mode === 'save' ? '每月初自动记录一份；手动记录三份' : '自动记录与三份手动记录' + '') + '</span>', page);
      if (!SaveSlots.storageOk()) { h('div', 'sg-empty', '此浏览器不允许本地存档', page); return; }
      const grid = h('div', 'sg-slots', null, page);
      const cards = SaveSlots.cards();
      const now = Date.now();
      let sel = st.sel;
      if (sel === null || sel === undefined || !cards.some(c => String(c.slot) === String(sel) && (mode === 'save' ? c.slot !== 'legacy' && c.slot !== 'auto' : !c.empty))) {
        sel = mode === 'save' ? SaveSlots.quickSlot() : (cards.filter(c => !c.empty).sort((a, b) => ((b.entry || {}).savedAt || 0) - ((a.entry || {}).savedAt || 0))[0] || {}).slot;   // 最近的一份
      }
      const els = [];
      const pick = (slot) => {
        sel = st.sel = slot;
        for (const e of els) e.classList.toggle('is-sel', String(e.dataset.slot) === String(slot));
        renderFoot();
      };
      for (const c of cards) {
        if (mode === 'save' && c.slot === 'legacy') continue;
        const e = c.entry || {};
        const card = h('div', 'sg-slotcard' + (c.empty ? ' is-empty' : '') + (c.slot === 'auto' ? ' is-auto' : '') + (c.legacy ? ' is-legacy' : ''), null, grid);
        card.dataset.slot = c.slot;
        card.tabIndex = 0;
        card.setAttribute('role', 'button');
        const usable = mode === 'save' ? (c.slot !== 'auto' && c.slot !== 'legacy') : !c.empty;
        if (!usable) card.classList.add('is-off');
        h('span', 'sg-slot-tag', esc(c.label), card);
        if (c.empty) {
          h('div', 'sg-slot-face', icon('load', 56), card); h('div', 'sg-slot-emptyl', c.broken ? '损坏的记录' : (c.label === '自动' ? '空 · 月初自动记录' : '空 · 第' + c.label + '份'), card);
        } else {
          // 底图：手动记录用当时的地图；自动记录没有截图，用剧本的画
          const bg = h('i', 'sg-slot-bg' + (e.thumb ? ' is-map' : ''), null, card);
          bg.style.backgroundImage = 'url("' + (e.thumb || 'art/scen-' + (e.scenario === 'world' ? 'world' : 'classic') + '.webp') + '")';
          const ru = e.ruler ? { name: e.ruler } : null;
          h('div', 'sg-slot-face', ru ? UI().frame(ru, { size: 92, round: true }) : icon(c.legacy ? 'load' : 'factions', 72), card);
          const when = [e.savedAt ? SaveSlots.fmtTime(e.savedAt, now) : '', e.playMs >= 60000 ? SaveSlots.fmtPlay(e.playMs) : ''].filter(Boolean);
          const n = (ic, v) => '<span>' + icon(ic, 26) + '<b class="sg-num">' + (v | 0).toLocaleString('en-US') + '</b></span>';
          h('div', 'sg-slot-info', '<b class="sg-slot-nm">' + esc(e.factionName || '') + '</b>' +
            '<span class="sg-slot-scn">' + esc(SaveSlots.scenarioShort(e.scenario)) + '</span>' +
            '<span class="sg-slot-date">' + (e.year || '?') + '年' + (e.month || '?') + '月</span>' +
            (c.legacy ? '<span class="sg-slot-when"><span>旧版记录（第' + (e.version === 2 ? '二' : '三') + '版）· 读取时升级</span></span>'
              : '<span class="sg-slot-n">' + n('city', e.cities) + n('generals', e.generals) + n('gold', e.gold) + '</span>' +
                '<span class="sg-slot-when">' + when.map(x => '<span>' + x + '</span>').join('') + '</span>'), card);
        }
        const go = () => { if (!usable) { UI().deny(card, mode === 'save' ? (c.slot === 'auto' ? '「自动」档在每月初自动写入。' : '旧版记录只能读取。') : '这一份是空的。'); return; } UI().sfx('ui-press-paper'); pick(c.slot); };
        card.addEventListener('click', go);
        card.addEventListener('dblclick', () => { if (usable && st.primary) st.primary.click(); });
        card.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(); } });
        els.push(card);
      }
      const renderFoot = () => {
        const F = st.footBtns;
        F.innerHTML = '';
        const c = cards.find(x => String(x.slot) === String(sel));
        const del = UI().button(F, '删除', async () => {
          if (!c || c.empty) return;
          const ok = await UI().confirm('删除「' + c.label + '」这份记录？', '删除', '取消', { body: '<span class="sg-bad">删除后无法恢复。</span>' });
          if (!ok) return;
          SG.GameState.deleteSlot(c.slot);
          st.show(mode);
        }, { kind: 'ghost' });
        if (!c || c.empty || (mode === 'save' && c.slot === 'auto')) del.setEnabled(false);
        if (mode === 'save') {
          st.primary = UI().button(F, '保存', () => MenuScreen._doSave(st, c), { kind: 'seal' });
          if (!c || c.slot === 'auto' || c.slot === 'legacy' || !G() || (SG.Game.strategy && SG.Game.strategy.busy)) st.primary.setEnabled(c ? (c.slot === 'auto' ? '「自动」档在每月初自动写入。' : '指令执行中，请稍候。') : false);
        } else {
          st.primary = UI().button(F, '读　取', () => MenuScreen._doLoad(st, c), { kind: 'seal' });
          if (!c || c.empty) st.primary.setEnabled(false);
        }
      };
      pick(sel);
    },
    async _doSave(st, c) {
      const g = G();
      if (!g || !c) return;
      if (!c.empty && c.entry) {
        const e = c.entry;
        const ok = await UI().confirm('覆盖第' + c.label + '份记录？', '覆　盖', '取消', {
          body: '<div class="sg-overwrite"><div><small class="sg-muted">原有</small><br>' + '<b>' + esc(e.factionName) + '</b><br><span>' + e.year + '年' + e.month + '月</span><br><span class="sg-muted">城 ' + (e.cities | 0) + ' · 将 ' + (e.generals | 0) + '</span></div><div class="sg-ow-arrow">→</div>' +
            '<div><small class="sg-muted">现在</small><br>' + '<b>' + esc(g.playerFaction.name) + '</b><br><span>' + g.year + '年' + g.month + '月</span><br><span class="sg-muted">城 ' + g.cityCount(g.player) + ' · 将 ' + g.generalsOf(g.player).length + '</span></div></div>',
        });
        if (!ok) return;
      }
      const r = MenuScreen._write(g, c.slot);
      if (r.ok) st.show('save');
    },
    _write(g, slot) {
      if (SG.Shell && SG.Shell.syncPlayMs) SG.Shell.syncPlayMs();
      const r = SaveSlots.save(g, slot, { thumb: thumbnail(), playMs: g.playMs | 0 });
      if (r.ok) {
        UI().toast('已记录于『' + SaveSlots.label(slot) + '』', { seal: '记', seconds: 2 });
        try { if (SG.Voice) SG.Voice.say(adviser(g), 'ui.save', { pri: 1, scene: 'strategy' }); } catch (e) { /* 无人声 */ }
      } else UI().toast(esc(r.error), { seal: '败', seconds: 3.4, kind: 'deny' });
      return r;
    },
    quickSave() {
      const g = G(), ss = SG.Game && SG.Game.strategy;
      if (!g || !g.playerFaction || (ss && (ss.busy || ss.endMonth))) { UI().toast('指令或月末处理进行中，稍后再记录。', { seal: '记', seconds: 2 }); return false; }
      return MenuScreen._write(g, SaveSlots.quickSlot()).ok;
    },
    async _doLoad(st, c) {
      if (!c || c.empty) return;
      if (!st.fromTitle) {
        const ok = await UI().confirm('读取「' + c.label + '」？', '读　取', '取消', { body: '当前局面中尚未记录的进度将会丢失。' });
        if (!ok) return;
        // 游戏中读档：记下要读的档位，重新载入页面（启动时直接读入，跳过标题）
        try { sessionStorage.setItem('sanguozhi2_boot_load', String(c.slot)); } catch (e) { /* 忽略 */ }
        location.reload();
        return;
      }
      let loaded = null;
      try { loaded = SG.GameState.loadSlot(c.slot); } catch (e) { loaded = null; }
      if (!loaded) { await UI().say(esc(SG.GameState.loadError || '存档无法读取。')); return; }
      st.result = { loaded, slot: c.slot };
      st.win.close();
    },
    async toTitle() {
      const ok = await UI().confirm('返回标题？', '返回标题', '取消', { body: '本月进度会先记录于「自动」。' });
      if (!ok) return;
      const g = G();
      try { if (g && g.saveSlot) MenuScreen.autoSave(g); } catch (e) { /* 忽略 */ }
      location.reload();
    },
    // 「自动」档（月初、返回标题前；UI-V4 §6）：与手动档一样带地图缩略图与游玩时长
    autoSave(g) {
      g = g || G();
      if (!g || !g.saveSlot) return { ok: false, error: '没有可记录的局面。' };
      if (SG.Shell && SG.Shell.syncPlayMs) SG.Shell.syncPlayMs();
      return SaveSlots.save(g, 'auto', { thumb: thumbnail(), playMs: g.playMs | 0 });
    },
    thumbnail() { return thumbnail(); },

    // ---- 卷宗 ----
    _dossier(st) {
      const page = st.win.page;
      h('div', 'sg-menu-ph', '<span class="sg-h2">卷　宗</span><span class="sg-muted">天下的记录与总览</span>', page);
      const grid = h('div', 'sg-dossier', null, page);
      const g = G();
      const items = SG.Items && SG.Items.enabled !== false && g && g.items;
      let book = '';
      try { if (items && SG.Items.collection) { const cl = SG.Items.collection(g.player); book = (cl.seen || 0) + ' / ' + (cl.total || 0); } } catch (e) { book = ''; }
      // 第四版 ENGAGEMENT §16：功业录 · 天下榜 · 国策 · 营建总览 · 商队探索 · 外交 由 SG.EngageScreen.dossier() 给出 [状态, 打开]
      let ES = {};
      try { ES = SG.EngageScreen && SG.EngageScreen.dossier ? SG.EngageScreen.dossier() || {} : {}; } catch (e) { ES = {}; }
      const eng = k => (ES[k] ? [ES[k][0], ES[k][1]] : [null]);
      const T = [
        ['图鉴', 'book', items ? book || '装备图鉴' : null, () => SG.ShopScreen.open({ city: g.cities[g.ruler(g.player).city], tab: 'book' })],
        ['大事记', 'chronicle', g ? (g.log || []).length + ' 条' : '', () => SG.Game.strategy.chronicle()],
        ['天下势力', 'factions', g ? g.factions.filter(f => f.alive).length + ' 家' : '', () => SG.Game.strategy.factionInfo()],
        ['年历', 'calendar', g ? g.year + '年' + g.month + '月' : '', () => UI().notice('年　历', SG.Shell ? SG.Shell._yearStrip(g) : '')],
        ['官制', 'titles', SG.TitleUI ? '官位与人选' : null, () => SG.TitleUI.open()],
        ['功业录', 'level', ...eng('功业录')], ['天下榜', 'prestige', ...eng('天下榜')], ['英雄榜', 'tourney', SG.TourneyScreen ? '历届武林大会' : null, () => SG.TourneyScreen.hall()],
        ['国策', 'missions', ...eng('国策')], ['营建总览', 'build', ...eng('营建总览')], ['商队 · 探索', 'caravan', ...eng('商队 · 探索')], ['外交', 'diplomacy', ...eng('外交')],
      ];
      for (const [name, ic, status, fn] of T) {
        const on = status !== null && status !== undefined && fn;
        const t = h('button', 'sg-dtile' + (on ? '' : ' is-off'), icon(ic, 84) + '<b class="sg-kai">' + esc(name) + '</b><span>' + esc(on ? status : '尚未开放') + '</span>', grid);
        t.type = 'button';
        t.addEventListener('click', () => {
          if (!on) { UI().deny(t, '「' + name + '」本局未开启。'); return; }
          UI().sfx('ui-press-paper');
          st.win.close();
          setTimeout(() => { try { fn(); } catch (e) { console.error(e); } }, 180);
        });
      }
    },

    // ---- 操作说明 ----
    _help(st, page, chapter) {
      const box = h('div', 'sg-help2', null, page);
      const nav = h('div', 'sg-help-nav', null, box);
      const body = h('div', 'sg-help-body', null, box);
      const show = id => {
        for (const b of nav.children) b.classList.toggle('is-on', b.dataset.ch === id);
        const c = HELP.find(x => x[0] === id) || HELP[0];
        body.innerHTML = '<div class="sg-help-h"><span class="sg-h2">' + esc(c[1]) + '</span></div>' + (typeof c[2] === 'function' ? c[2]() : c[2]);
        body.scrollTop = 0;
      };
      for (const c of HELP) {
        const b = h('button', 'sg-help-ch', esc(c[1]), nav);
        b.type = 'button';
        b.dataset.ch = c[0];
        b.addEventListener('click', () => { UI().sfx('ui-page'); show(c[0]); });
      }
      show(chapter || HELP[0][0]);
    },
    help(chapter) {
      const win = UI().window('help', { title: '操作说明', seal: '说', width: 980, height: 'min(700px, calc(100vh - 24px))', className: 'sg-menu' });
      MenuScreen._help({ win }, win.page, chapter);
      return new Promise(r => { const t = setInterval(() => { if (win.closed) { clearInterval(t); r(); } }, 200); });
    },
    keyCard() {
      return UI().notice('快捷键一览', keyTable(), { width: 760, className: 'sg-keycard' });
    },
  };

  // ---- 操作说明的章节 ----
  const P = s => '<p>' + s + '</p>';
  const kbd = s => '<kbd>' + esc(s) + '</kbd>';
  function keyTable() {
    const rows = [
      ['G · T · P · H · O', '武将 · 官制 · 势力 · 大事 · 设置'], ['Esc', '关闭最上层的窗口；没有窗口时打开菜单'], ['Enter', '窗口里的主要按钮；地图上 = 结束本月'],
      ['1–9 0 - =  Z X C V', '城池面板的十六个指令（按指令坞的行）'], ['M', '静音 / 取消静音'], ['Ctrl / ⌘ + S', '快速记录（最近一次手动记录的档位）'],
      ['← →  Ctrl + Tab', '切换页签'], ['[  ]', '人物菜单：上一位 / 下一位'], ['W A S D  Q E', '地图：平移、旋转'], ['↑ ↓  1–9  Enter  Space', '对话框中的列表'],
    ];
    return '<table class="sg-keys">' + rows.map(r => '<tr><td>' + r[0].split('  ').map(kbd).join(' ') + '</td><td>' + esc(r[1]) + '</td></tr>').join('') + '</table>';
  }
  function duelHelp() {
    const touch = !!SG.isTouch;
    let keys = { L: 'J', M: 'K', H: 'L' };
    try { if (SG.DuelGame && SG.DuelGame.keyLabels) keys = SG.DuelGame.keyLabels(SG.DuelGame.settings()); } catch (e) { /* 缺省 */ }
    return touch ? P('左下摇杆移动：<b>向后</b>即格挡，向下为蹲，向下 + 向后为下段格挡。右下按钮：<b>轻 ● · 中 ◆ · 重 ▲</b>（按住蓄力），轻 + 重同按为跃劈；<b>格开</b>在来招前一瞬轻点，成功后反击。') +
      P('每名武将有自己的五式连段（轻 · 中 · 重）：四式连打，第五式是有名字的终结技；从第三式起，对手可在受击中格开打断。')
      : P(kbd('A') + ' ' + kbd('D') + ' / ' + kbd('←') + ' ' + kbd('→') + ' 移动：<b>后退即格挡</b>，' + kbd('S') + ' 蹲，' + kbd('S') + ' + 后退为下段格挡，' + kbd('W') + ' / 空格 跳。') +
        P(kbd(keys.L) + ' 轻 ● · ' + kbd(keys.M) + ' 中 ◆ · ' + kbd(keys.H) + ' 重 ▲（按住蓄力）；' + kbd(keys.M) + ' + ' + kbd(keys.H) + ' 跃劈；' + kbd('U') + ' 格开（来招前一瞬）；' + kbd('I') + ' 绝技（怒气满）。') +
        P('每名武将有自己的五式连段：四式连打，第五式是有名字的终结技；从第三式起，对手可在受击中格开打断。会心一击伤害 ×1.5。');
  }
  // 图说：一格一画一句
  const tiles = l => '<div class="sg-help-t">' + l.map(x => '<div><i>' + (SG.UIIcons ? SG.UIIcons.svg(x[0], 58) : '') + '</i><span><b>' + x[1] + '</b><small>' + x[2] + '</small></span></div>').join('') + '</div>';
  const GON = () => !!(SG.Growth && SG.Growth.on && SG.Growth.on());
  const HELP = [
    ['intro', '入门', () => (SG.Growth && SG.Growth.on && SG.Growth.on() ? P('你是一方君主。<b>人手就是你的时间</b>：每位武将每月办一件事；给他一个<b>官职</b>，他就每月自己办，不用再管。安排好了，点右下的凤凰<b>「结束本月」</b>。') +
      P('左上是君主、年月与空闲的武将，上方正中是金 · 粮 · 城，下方是 <b>城池 · 治世 · 武将 · 官制 · 势力 · 大事 · 国策</b>，右上是设置与菜单。') +
      P('左侧的小签是本月值得做的事，点一下就到；★ 是推荐的选择，照着点也能玩得很好。') : P('你是一方君主。每月有若干枚<b>令牌</b>（城池越多越多），每下达一条指令用掉一枚；用完了就点右下的凤凰<b>「结束本月」</b>，诸侯行动，进入下个月。') +
      P('左上是君主、年月与剩余的令牌，上方正中是金 · 粮 · 城，左下是 <b>武将 · 官制 · 势力 · 大事 · 国策</b>，右上是设置与菜单。') +
      P('左侧的小签列出本月值得做的事，点一下就到。灰色的按钮点一下会说明为什么不能用。'))],
    ['peace', '治世', () => (SG.Growth && SG.Growth.on && SG.Growth.on() ? P('<b>治世</b>里是治国的全部。每一页都有一个 ★：照着点，也能玩得很好。') + tiles([
      ['calendar', '本月', '该做的事一件一行；常令每月自己办'], ['city', '治城', '六颗明珠看出它擅长什么，定一个用途'], ['gr.gov', '官职', '有职的人每月自己办，也每月长本领'], ['recruit', '军务', '兵要粮，也要枪与甲：物料要先备好'],
      ['diplomacy', '朝议', '先看他想要什么，送对了，盟约就容易'], ['gr.know', '学问', '三张里挑一张；两门相合，另得融会'], ['gr.star', '大业', '五条路，不打仗也能赢'], ['gr.house', '仓库', '货物在城里，路通才运得到'], ['trade', '贸易', '看路程、风险和赚头；缺货的城出高价'], ['gr.forge', '铁匠铺', '三张图样挑一张，造精良到传说的装备'],
    ]) : P('旧的存档仍照旧的规矩：每月若干枚令牌，每下达一条指令用掉一枚。'))],
    ['map', '地图与城池', P('拖动平移地图，滚轮或双指缩放，' + kbd('Q') + ' ' + kbd('E') + ' 旋转。点城池：城被点亮，指令环围着它展开；右侧的<b>城池面板</b>列出城级、开发度（土地 · 产业 · 町）、金粮兵防与城中武将。') +
      P('他国城池只能观看；与我方城池相邻时可从这里出征或外交。')],
    ['cmds', '指令', P('城池四周是指令环：<b>出征</b> · <b>开发</b> · <b>营建</b> · <b>征兵</b> · <b>训练</b>，以及三个小盘：<b>人事</b>、<b>后勤</b>、<b>谋划</b>。') +
      P('<b>移动 / 输送</b>：经由己方城池相连的城都可前往，不必相邻。<b>出征</b>：攻打相邻的敌城或空城，可亲自指挥或委任。')],
    ['gens', '武将与成长', () => (GON() ? P('一个人只有一个等级，做什么都长：治出来的本领与打出来的一样强。') + tiles([
      ['war', '打仗', '胜的比败的多，斗将取胜另有奖赏'], ['gr.gov', '在职', '每月都长；合适的人长得快'], ['gr.mer', '走一趟远商', '越远长得越多'], ['gr.eng', '建成一座', '大工程最长本领'], ['gr.sch', '学成一门', '学士人人有份'], ['gr.env', '立约与了愿', '使者的大功'],
      ['gr.dri', '教头与大阅', '十月分两队比试，不死人不损兵'], ['level', '升一级', '选一项技能来练；二十级时绝技蜕变'],
    ]) + P('落在后面的人学得更快；后来投奔的人，从本国的平均等级附近起步。') : P('武将参战获得经验、升级。升级后选一项技能来练，二十级时绝技蜕变。')) + P('点城池面板里的武将行，或顶梁的「武将」，打开<b>人物菜单</b>：总览 · 装备 · 武艺 · 计略 · 部队 · 官爵 · 关系 · 履历。')],
    ['gear', '装备与市场', () => P('每座城都有市场（城越大货越好）。在「市场」买卖兵器、甲胄、坐骑与宝物；在人物菜单的「装备」页为武将换装。') + (GON() ? tiles([['gr.forge', '自己造', '铁匠铺两级造精良，三级稀有，四级史诗，五级传说'], ['gr.sea', '去寻访', '访贤的人会带回宝材与隐士'], ['trophy', '比武大会', '冠军得珍品'], ['gift', '赐宝物', '能提高忠诚，每件只涨一次']]) : P('珍品以上各有不可学的「神兵之能」。')) +
      P('有名的神兵不能造，只能寻得。专属兵器只有斩杀其君主才能得到。')],
    ['titles', '官制', P('君主可以授官：官位按武将最高的属性分为武官 · 谋臣 · 文官三系，各五品。官位给战斗、内政或外交的加成，也提高忠诚。顶梁「官制」打开官制总览。')],
    ['battle', '战斗', P('即时战斗：左键点选或拖框选部队，右键移动与攻击。武将自己施展三项技能；<b>绝技</b>由你按 ' + kbd('R') + ' 发动，可以多人齐发。') + P('攻城：云梯、冲车、井阑、投石机，破门入城，夺下太守府即胜。守城：撑过时限即胜。') + P('战后论功：参战的武将得经验，升级时由你选一项技能来练；二十级时绝技蜕变。')],
    ['duel', '单挑', duelHelp],
    ['tourney', '武林大会', P('每年正月，天下诸侯各遣至多五名勇士赴会比武：单败淘汰，决赛三局两胜，另有季军战。前三名得金与奖品，冠军另得声望。')],
    ['keys', '快捷键', () => (SG.isTouch ? P('触屏：长按任何按钮显示名称与说明；左滑案头纸签可收起。') : '') + keyTable()],
  ];
  SG.MenuScreen = MenuScreen;
})();
