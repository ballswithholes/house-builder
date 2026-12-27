'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 开局的两页：选剧本（两张大画）与选君主（名册 + 立像 + 难度）
     SG.StartScreen.scenario(list) → Promise<序号 | -1>      list：[{ name, desc, art, year, cities, factions（0 = 不写：各时期不同） }]
     SG.StartScreen.ruler({ g, groups, at, title, diffs, diff }) → Promise<{ f, diff, scenario } | null>
        groups：[{ name, fs: [势力] }]（一组以上时顶上出现签：世界剧本是地域，中国剧本是时期）；at：先打开第几组
          时期一组另有 { year, scene, scenario, g, open() }：点到时先 open()（生成那一期的临时局面 g、填好 fs），签下方写一句局面
        diffs：[{ id, name, sub, desc }]；君主的难度（五级）与一句缘由来自 SG.Difficulty（js/difficulty.js；没有时不显示）
   样式在 css/jade.css「开局」一节。
   ========================================================================== */
(function () {
  const SG = window.SG;
  const UI = () => SG.UI;
  const esc = s => SG.esc(s);
  const icon = (id, s) => SG.UIIcons.svg(id, s || 40);
  const h = (tag, cls, html, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== null && html !== undefined) e.innerHTML = html; if (parent) parent.appendChild(e); return e; };
  const sfx = id => { try { SG.Sfx.play(id); } catch (e) { /* 无声音 */ } };

  function page(cls, title, onClose) {
    const m = UI().openModal('sg-start ' + cls, { blockerClass: 'sg-start-bk' });
    const head = h('header', 'sg-start-h', null, m.panel);
    h('h2', 'sg-start-t', esc(title), head);
    const tools = h('div', 'sg-start-tools', null, head);
    UI().button(head, '×', onClose, { className: 'sg-close', ariaLabel: '返回' });
    return { m, head, tools, body: h('div', 'sg-start-b', null, m.panel) };
  }

  const StartScreen = {
    scenario(list) {
      return new Promise(resolve => {
        let done = false;
        const end = v => { if (done) return; done = true; p.m.close(); resolve(v); };
        const p = page('is-scen', '选择剧本', () => end(-1));
        const cards = list.map((s, i) => {
          const b = h('button', 'sg-scard', '<span class="sg-scard-art"><i style="background-image:url(' + s.art + ')"></i></span><span class="sg-scard-tx"><b>' + esc(s.name) + '</b><span class="sg-scard-f">' +
            '<span>' + icon('calendar', 34) + '<b>' + s.year + '</b></span><span>' + icon('city', 34) + '<b>' + s.cities + ' 座城池</b></span>' + (s.factions ? '<span>' + icon('factions', 34) + '<b>' + s.factions + ' 家势力</b></span>' : '') + '</span><span class="sg-scard-d">' + esc(s.desc) + '</span></span>', p.body);
          b.type = 'button'; b.style.setProperty('--n', i);
          b.addEventListener('click', () => { sfx('ui-stamp'); end(i); });
          return b;
        });
        p.m.onKey = k => {
          const i = cards.indexOf(document.activeElement);
          if (k === 'Escape') { end(-1); return true; }
          if (k === 'Enter' || k === 'Space') { end(i < 0 ? 0 : i); return true; }
          if (k === 'ArrowLeft' || k === 'ArrowRight') { cards[(Math.max(0, i) + (i < 0 ? 0 : k === 'ArrowRight' ? 1 : cards.length - 1)) % cards.length].focus({ preventScroll: true }); return true; }
          return false;
        };
        try { cards[0].focus({ preventScroll: true }); } catch (e) { /* 忽略 */ }
      });
    },

    ruler(o) {
      let g = o.g;
      const info0 = f => { const n = SG.ScenarioData && SG.ScenarioData.Notes; return n ? { note: n[f.key] } : (SG.FactionInfo || {})[f.key] || {}; };
      return new Promise(resolve => {
        let done = false, stage = null, sel = null, diff = o.diff || 'normal', gi = o.at || 0, cells = [];
        const end = v => { if (done) return; done = true; if (stage) { try { stage.dispose(); } catch (e) { /* 忽略 */ } } try { if (SG.Sfx && SG.Sfx.stopPreview) SG.Sfx.stopPreview(); } catch (e) { /* 忽略 */ } p.m.close(); resolve(v); };
        const res = f => ({ f, diff, scenario: o.groups[gi].scenario });
        const p = page('is-ruler', '选择君主', () => end(null));
        let scene = null;
        if (o.groups.length > 1) {
          const tb = h('div', 'sg-start-regs', null, p.tools);
          o.groups.forEach((r, i) => {
            const b = h('button', 'sg-start-reg' + (r.year ? ' is-year' : ''), (r.year ? '<small>' + r.year + '</small>' : '') + esc(r.name) + (r.year ? '' : '<small>' + r.fs.length + '</small>'), tb); b.type = 'button';
            b.addEventListener('click', () => { if (gi === i) return; gi = i; sfx('ui-tab'); [...tb.children].forEach((x, k) => x.classList.toggle('is-on', k === gi)); if (r.open) r.open(); grid(); });
            b.classList.toggle('is-on', i === gi);
          });
          try { tb.children[gi].scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) { /* 忽略 */ }
        }
        const L = h('div', 'sg-start-l', null, p.body);
        if (o.groups[gi].scene) scene = h('p', 'sg-start-scene', null, L);
        const G = h('div', 'sg-start-grid', null, L), S = h('aside', 'sg-start-side', null, p.body);
        const stand = h('div', 'sg-start-stage', '<div class="sg-char-wash"><i class="p"></i><i class="b"></i></div>', S), info = h('div', 'sg-start-info', null, S);
        const foot = h('div', 'sg-start-foot', null, S);
        const seg = UI().segmented(foot, o.diffs.map(d => [d.id, d.name]), diff, v => { diff = v; paintDiff(); });
        const dsub = h('div', 'sg-start-dsub', null, foot);
        const paintDiff = () => { dsub.textContent = o.diffs.find(d => d.id === diff).sub; };
        UI().tip(seg, () => { const d = o.diffs.find(x => x.id === diff); return '<b>' + esc(d.name) + '</b><br>' + esc(d.desc); });
        UI().button(foot, '出　阵', () => { if (sel) { sfx('ui-stamp'); end(res(sel)); } }, { kind: 'seal', className: 'sg-start-go' });
        paintDiff();

        // 难度：五粒 + 一个词 + 一句缘由
        const pips = n => '<i class="sg-pips" style="--k:' + n + '">' + '<u></u>'.repeat(n) + '<s></s>'.repeat(5 - n) + '</i>';
        // 治世：开局越有利，天下期望越高（大业门槛的倍数，js/growth-roads.js）
        const expect = r => { const q = SG.GrowthData && SG.Growth && SG.Growth.enabled !== false && !(o.tutorial) ? SG.GrowthData.N.road.expect : null; return q ? '<span class="sg-start-ex">' + icon('eye', 22) + '天下期望 <b class="sg-num">×' + q[r.step - 1] + '</b></span>' : ''; };
        function rate(f) {
          const r = SG.Difficulty && SG.Difficulty.of(g, f.id);
          return r ? '<div class="sg-start-rate" data-step="' + r.step + '">' + pips(r.step) + '<b>' + esc(r.name) + '</b><span>' + esc(r.reason) + '</span>' + expect(r) + '</div>' : '';
        }

        function pick(f, quiet) {
          if (sel === f) return;
          sel = f;
          for (const c of cells) c.classList.toggle('is-on', c._f === f);
          const ru = g.ruler(f.id), fi = info0(f), full = fi.full || f.name, pol = ru.pol, V = [['war', ru.war, '武力'], ['intel', ru.intel, '智力'], ['pol', pol, '政治']];
          info.innerHTML = '<div class="sg-start-nm"><b>' + esc(ru.name) + '</b><span><i style="background:' + f.color + '"></i>' + esc(full !== ru.name ? full : g.cities[ru.city] ? g.cities[ru.city].name : '') + '</span></div>' +
            '<div class="sg-start-st">' + V.map(v => '<span class="sg-hp-st is-mini" style="--tc:' + UI().quality(v[1]) + ';--v:' + v[1] + '%"><span class="sg-hp-ring">' + icon(v[0]) + '</span><b>' + v[1] + '</b><em>' + v[2] + '</em></span>').join('') + '</div>' +
            '<div class="sg-start-ct"><span>' + icon('city', 30) + '<b>' + g.cityCount(f.id) + '</b></span><span>' + icon('generals', 30) + '<b>' + g.generalsOf(f.id).length + '</b></span><span>' + icon('loyalty', 30) + '<b>' + f.virtue + '</b></span><span>' + icon('prestige', 30) + '<b>' + f.fame + '</b></span></div>' +
            rate(f) + (fi.note ? '<p class="sg-start-note">' + esc(fi.note) + '</p>' : '');
          const rt = info.querySelector('.sg-start-rate');
          if (rt) UI().tip(rt, () => '难度：由这位君主的武将、城池、钱粮、四邻的强弱与好恶推算' + (rt.querySelector('.sg-start-ex') ? '<br><br><b>天下期望</b><br>开局越有利，天下期望越高：通商、文化、人情、声望的门槛都乘以这个数。' : ''));
          const ct = info.querySelector('.sg-start-ct').children, tips = ['城池', '武将', '德：越高越易登用人才', '人望：决定战场上的行动力'];
          for (let i = 0; i < 4; i++) UI().tip(ct[i], () => tips[i]);
          const nt = info.querySelector('.sg-start-note');
          if (nt) UI().tip(nt, () => esc(fi.note) + (fi.liberty && !(SG.I18n && SG.I18n.isEn()) ? '<br><br><b>游戏取舍</b><br>' + esc(fi.liberty) : ''));
          try { if (!stage) stage = SG.CharStage.create(stand, ru, { poses: false, controls: false, compact: true }); else stage.setGen(ru); } catch (e) { console.warn(e); }
          if (!quiet) { sfx('ui-press-paper'); try { if (SG.Sfx && SG.Sfx.previewRuler) SG.Sfx.previewRuler(ru); } catch (e) { /* 无人声 */ } }
        }
        function grid() {
          G.innerHTML = ''; G.scrollTop = 0; cells = [];
          if (o.groups[gi].g) g = o.groups[gi].g;
          if (scene) scene.textContent = o.groups[gi].scene;
          o.groups[gi].fs.forEach((f, i) => {
            const ru = g.ruler(f.id);
            const c = h('button', 'sg-start-c', UI().frame(ru, { size: 92, round: true }) + '<b>' + esc(ru.name) + '</b><small>' + icon('city', 18) + g.cityCount(f.id) + icon('generals', 18) + g.generalsOf(f.id).length + '</small>', G);
            c.type = 'button'; c._f = f; c.style.setProperty('--fc', f.color); c.style.setProperty('--n', i);
            c.addEventListener('click', () => pick(f));
            c.addEventListener('dblclick', () => end(res(f)));
            c.addEventListener('focus', () => { if (document.activeElement === c && !c.matches(':hover')) pick(f, true); });
            cells.push(c);
          });
          // 先选中的一位：有画的君主里开局最从容的（没有画的就取第一位）
          const fs = o.groups[gi].fs, step = f => { const r = SG.Difficulty && SG.Difficulty.of(g, f.id); return r ? r.step : 3; };
          const art = fs.filter(f => SG.PaintChar && SG.PaintChar.has(g.ruler(f.id))).sort((a, b) => step(a) - step(b));
          sel = null; pick(art[0] || fs[0], true);
          const c0 = cells.find(c => c._f === sel); if (c0) { G.scrollTop = Math.max(0, c0.offsetTop + c0.offsetHeight - G.clientHeight); G.scrollLeft = Math.max(0, c0.offsetLeft + c0.offsetWidth / 2 - G.clientWidth / 2); }
        }
        grid();
        p.m.onKey = k => {
          if (k === 'Escape') { end(null); return true; }
          if (k === 'Enter') { if (sel) end(res(sel)); return true; }
          const i = cells.findIndex(c => c._f === sel), cols = Math.max(1, getComputedStyle(G).gridTemplateColumns.split(' ').length);
          const j = k === 'ArrowRight' ? i + 1 : k === 'ArrowLeft' ? i - 1 : k === 'ArrowDown' ? i + cols : k === 'ArrowUp' ? i - cols : null;
          if (j === null) return false;
          if (cells[j]) { cells[j].focus({ preventScroll: true }); cells[j].scrollIntoView({ block: 'nearest' }); pick(cells[j]._f, true); }
          return true;
        };
      });
    },
  };
  SG.StartScreen = StartScreen;
})();
