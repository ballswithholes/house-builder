'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 毛笔书写与墨色转场（SG.Brush）

   （玩家：文字出现、文字动画的时候，要像中国书法、毛笔写出来的。）
   · 落墨：大字（横幅、窗口标题、月初大字、单挑 / 合战 / 必杀的喊字、内政演出的题字、标题画面……）出现时逐字写出——
     每个字自左上向右下一笔扫出（遮罩斜向推进），起笔略重略大、墨色微微化开，随即收紧定形；英文按词不拆行、逐字母写。
     写完把文字还原成原来的文字节点（不留下额外的元素，别处改写文字照常）。
   · 对话的打字机：新出的字不是一下子跳出来，而是墨色化开地淡入（js/ui.js 的 typewriter 调 SG.Brush.tail）。
   · 转场：三维场景切换（进出战场、合战、单挑、城景）时，画面先被一片墨盖住，墨再化开露出新场景
     （SG.InkPost.wipe：就在全屏水墨化的那一遍着色器里做，不另铺一层）。
   样式在 css/ink-fx.css（全部以 html.sg-ink 开头）。减少动态（prefers-reduced-motion）时都不做。

   公开接口
     SG.Brush.write(el, opts) → 毫秒（写完要多久；0 = 没写）   opts：{ step 每字间隔 ms, dur 每字 ms, delay, keep 不还原 }
     SG.Brush.tail(char) → <span>（打字机用：一枚淡入的字）
     SG.Brush.SELECTORS      自动落墨的选择器表（元素进入文档、或它的文字被换掉时写一遍）
     SG.Brush.auto(on)       开 / 关自动落墨（载入时自动开）
     SG.Brush.reveal(sec)    墨色转场（= SG.InkPost.wipe）
   ========================================================================== */
(function () {
  const SG = (window.SG = window.SG || {});
  const hasDom = typeof document !== 'undefined';
  const reduced = () => { try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } };
  const SELECTORS = [
    // 通用界面
    '.sg-banner-text', '.sg-banner-sub', '.sg-dlg-title', '.sg-win-title', '.sg-mfx-m', '.sg-mfx-s', '.sg-h2',
    // 标题画面
    '.sg-title-main', '.sg-title-sgz', '.sg-title-sub',
    // 单挑
    '.sgd-ann>div', '.sgd-persona', '.ak-hd>b', '.ak-fin b', '.sgd-cut .t b', '.sgd-win .g', '.sgd-win .n', '.sgd-vs .p .n', '.sgd-fin strong', '.sgd-dmg.lbl',
    // 合战 / 必杀 / 战场
    '.sg-clash-pop.big span', '.sg-clash-stamp', '.sg-spcut-name', '.sg-spcut-cry', '.sg-spcut-text', '.sg-reward-name',
    // 内政演出、武林大会、事件、授官
    '.dfx-title', '.dfx-banner', '.dfx-caption', '.sg-tny-vn', '.sg-tny-bigvs', '.sg-tny-tianxia', '.sg-eng-vic-t', '.sg-eng-res-stamp', '.sg-office-cname',
  ];
  const SKIP = '.bw-c, .bw-w, .sg-portrait, .sg-tw-hide, svg, script, style';
  const LATIN = /^[A-Za-z\u00C0-\u024F0-9'’]+$/;

  function unwrap(rec) {
    for (const r of rec.runs) {
      const first = r.nodes[0];
      if (!first || !first.parentNode) continue;
      const par = first.parentNode;
      if (r.nodes.some(n => n.parentNode !== par)) continue;           // 别处已经改写了内容
      par.insertBefore(document.createTextNode(r.text), first);
      for (const n of r.nodes) par.removeChild(n);
    }
    rec.el.__bw = null; rec.el.__bwDone = performance.now();
  }

  function write(el, o) {
    o = o || {};
    if (!hasDom || !el || el.nodeType !== 1 || el.__bw || reduced()) return 0;
    const texts = [], tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let t;
    while ((t = tw.nextNode())) { if (!/\S/.test(t.data)) continue; const pe = t.parentElement; if (pe && pe.closest(SKIP)) continue; texts.push(t); }
    let count = 0;
    for (const x of texts) count += Array.from(x.data.replace(/\s+/g, '')).length;
    if (!count || count > (o.max || 90)) return 0;
    const dur = o.dur || 360, step = o.step || Math.max(24, Math.min(86, 560 / count)), d0 = o.delay || 0;
    const rec = { el, runs: [] };
    let i = 0;
    const mk = (ch, k) => { const s = document.createElement('span'); s.className = 'bw-c'; s.textContent = ch; s.style.setProperty('--bw-i', k.toFixed(2)); return s; };
    for (const x of texts) {
      const parts = x.data.match(/[A-Za-z\u00C0-\u024F0-9'’]+|\s+|[\s\S]/gu) || [];
      const frag = document.createDocumentFragment(), nodes = [];
      for (const p of parts) {
        let n;
        if (/^\s+$/.test(p)) n = document.createTextNode(p);
        else if (p.length > 1 && LATIN.test(p)) {
          n = document.createElement('span'); n.className = 'bw-w';
          for (const ch of Array.from(p)) { n.appendChild(mk(ch, i)); i += 0.4; }      // 英文：一词之内连笔，写得快
          i = Math.ceil(i);
        } else { n = mk(p, i); i += 1; }
        frag.appendChild(n); nodes.push(n);
      }
      rec.runs.push({ text: x.data, nodes });
      x.parentNode.replaceChild(frag, x);
    }
    el.style.setProperty('--bw-step', step + 'ms'); el.style.setProperty('--bw-dur', dur + 'ms'); el.style.setProperty('--bw-d0', d0 + 'ms');
    el.__bw = rec;
    const total = d0 + i * step + dur + 60;
    if (!o.keep) setTimeout(() => { if (el.__bw === rec) unwrap(rec); }, total);
    return total;
  }

  // ---- 自动落墨：元素进入文档 / 文字被换掉时写一遍
  let obs = null, sel = '';
  function consider(el) {
    if (!el || el.nodeType !== 1 || el.__bw) return;
    if (el.__bwDone && performance.now() - el.__bwDone < 80) return;       // 刚还原的文字：不是新出现的
    if (el.closest('.sg-no-brush')) return;
    write(el);
  }
  function onMut(list) {
    if (!sel) return;
    for (const m of list) {
      for (const n of m.addedNodes) {
        if (n.nodeType === 1) {
          if (n.classList.contains('bw-c') || n.classList.contains('bw-w')) continue;
          if (n.matches(sel)) consider(n);
          if (n.firstElementChild) for (const e of n.querySelectorAll(sel)) consider(e);
        } else if (n.nodeType === 3 && m.target && m.target.nodeType === 1 && /\S/.test(n.data)) {
          const host = m.target.matches(sel) ? m.target : null;            // 文字节点被换掉（textContent = …）
          if (host) consider(host);
        }
      }
    }
  }
  function auto(on) {
    if (!hasDom || typeof MutationObserver === 'undefined') return;
    if (obs) { obs.disconnect(); obs = null; }
    if (on === false) return;
    sel = Brush.SELECTORS.join(',');
    obs = new MutationObserver(onMut);
    obs.observe(document.documentElement, { childList: true, subtree: true });
  }

  const Brush = {
    SELECTORS, write, auto,
    tail(ch) { const s = document.createElement('span'); s.className = 'bw-t'; s.textContent = ch; return s; },
    get reduced() { return reduced(); },
    reveal(sec, opts) { if (SG.InkPost && SG.InkPost.wipe) SG.InkPost.wipe(sec, opts); },
  };
  SG.Brush = Brush;
  if (hasDom) {
    try { document.documentElement.classList.add('sg-ink'); } catch (e) { /* 忽略 */ }
    auto(true);
  }
})();
