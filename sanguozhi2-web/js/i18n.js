'use strict';
/* ==========================================================================
   js/i18n.js — 界面语言（中文 / English）
   游戏的代码与数据一律是中文；选英文时本文件在页面上把中文换成英文：
     - 文字节点与 title / placeholder / aria-label 属性：载入时整页换一遍，之后用 MutationObserver 跟着换（换前的中文记在 WeakMap 里，切回中文时还原）
     - 画布上的字：英文时包一层 CanvasRenderingContext2D 的 fillText / strokeText / measureText（之后画的字生效；已经画好的贴图要等重画）
   查表顺序（js/i18n-en.js，由 tools/i18n-build.js 从 i18n/en/ 生成）：
     1. 整句 exact、名字 names
     2. 模板 tpl：'{0}被俘后获释，回到了{1}。' → 正则；占位处的值再各自翻译，值里还剩汉字就不算匹配
     3. 兜底：中文数字换成阿拉伯数字后再试；再按标点切段逐段查；段内按最长匹配替换已知的词与名字；中文标点换成英文标点
   结果按原文缓存。

   SG.I18n.lang → 'zh' | 'en'        SG.I18n.setLang(l)        SG.I18n.t(中文) → 当前语言的文字
   SG.I18n.isEn()                     SG.I18n.missing() → 英文界面里没能整句译出的原文（调试用：控制台 SG.I18n.missing()）
   语言存于 localStorage 'sanguozhi2_ui_v4' 的 'ui.lang'（与其他界面设置同一处，设置画面「游戏」页第 54 行）；网址 ?lang=en / ?lang=zh 可临时指定。
   ========================================================================== */
(function () {
  const W = typeof window !== 'undefined' ? window : globalThis;
  const SG = (W.SG = W.SG || {});
  const KEY = 'sanguozhi2_ui_v4';
  const HAN = /[㐀-鿿぀-ヿ]/;
  const HAN_G = /[㐀-鿿]/g;
  const PH = /\{([A-Za-z0-9_]+)\}/g;

  // ---------------------------------------------------------------- 语言 --
  const urlLang = (() => { try { const q = W.location && W.location.search ? /[?&]lang=(en|zh)\b/.exec(W.location.search) : null; return q ? q[1] : null; } catch (e) { return null; } })();
  function storedLang() {
    try {
      if (urlLang) return urlLang;
      const o = JSON.parse((W.localStorage && W.localStorage.getItem(KEY)) || '{}');
      return o && o['ui.lang'] === 'en' ? 'en' : 'zh';
    } catch (e) { return 'zh'; }
  }
  let lang = storedLang();

  // ---------------------------------------------------------------- 查表 --
  let D = null, tplIdx = null;
  const cache = new Map();
  const miss = new Set();
  function dict() {
    if (D) return D;
    D = SG.I18nEn || { exact: {}, tpl: [], names: {} };
    // 模板：编译成正则；按字面里最长的一段汉字的前两个字（只有一字时取一字）建索引
    tplIdx = new Map();
    D.tplC = D.tpl.map(([zh, en], i) => {
      const keys = [];
      const src = zh.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\?\{([A-Za-z0-9_]+)\\?\}/g, (m, k) => { keys.push(k); return '([\\s\\S]+?)'; });
      let re = null;
      try { re = new RegExp('^' + src + '$'); } catch (e) { re = null; }
      const lits = zh.split(/\{[A-Za-z0-9_]+\}/).map(s => (s.match(/[㐀-鿿]+/g) || []).sort((a, b) => b.length - a.length)[0] || '').sort((a, b) => b.length - a.length);
      const anchor = (lits[0] || '').slice(0, 2);
      const t = { i, zh, en, re, keys, anchor };
      if (re && anchor) { if (!tplIdx.has(anchor)) tplIdx.set(anchor, []); tplIdx.get(anchor).push(t); }
      return t;
    });
    // 兜底替换用的词表（整句里 ≤ 8 字、且只含汉字的条目 + 名字）
    D.words = new Map();
    const addW = (k, v) => { if (k.length <= 8 && /^[㐀-鿿·]+$/.test(k) && !/^[〇零一二两三四五六七八九十百千万]+$/.test(k) && !D.words.has(k)) D.words.set(k, v); };
    for (const [k, v] of Object.entries(D.names)) addW(k, v);
    for (const [k, v] of Object.entries(D.exact)) addW(k, v);
    return D;
  }

  // 中文数字 → 阿拉伯数字（'一九〇' → 190、'二十三' → 23、'一万二千' → 12000）
  const DIG = { 〇: 0, 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  const UNIT = { 十: 10, 百: 100, 千: 1000 };
  function cnNum(s) {
    if (!/[十百千万]/.test(s)) { let o = ''; for (const c of s) { if (!(c in DIG)) return null; o += DIG[c]; } return o; }
    let total = 0, sec = 0, cur = 0;
    for (const c of s) {
      if (c in DIG) cur = DIG[c];
      else if (c in UNIT) { sec += (cur || 1) * UNIT[c]; cur = 0; }
      else if (c === '万') { total += (sec + cur) * 10000; sec = 0; cur = 0; }
      else return null;
    }
    return String(total + sec + cur);
  }
  const PUNCT = [[/：/g, ': '], [/，/g, ', '], [/。/g, '. '], [/；/g, '; '], [/！/g, '! '], [/？/g, '? '], [/、/g, ', '], [/（/g, ' ('], [/）/g, ') '],
    [/[「『“]/g, '"'], [/[」』”]/g, '"'], [/……/g, '…'], [/——/g, ' — '], [/　/g, ' '], [/《/g, '"'], [/》/g, '"'], [/【/g, '['], [/】/g, ']'], [/～/g, '~'], [/／/g, '/']];
  function punct(s) { for (const [re, r] of PUNCT) s = s.replace(re, r); return s.replace(/ {2,}/g, ' ').replace(/ ([,.;:!?)\]])/g, '$1').replace(/\( /g, '(').trim(); }

  // 「万」：译文里的 '30×10k'、残留的 '30万' → '300k'；'1.5×10k' → '15k'；'120万' → '1.2M'
  function kfmt(n) { const f = (x, u) => (Math.round(x * 10) / 10) + u; return n >= 1e6 ? f(n / 1e6, 'M') : n >= 1e3 ? f(n / 1e3, 'k') : String(n); }
  function wan(s) { return s.replace(/(\d+(?:\.\d+)?)\s*(?:×\s*10k|万)/g, (m, x) => kfmt(parseFloat(x) * 10000)); }
  // 单段（不含首尾空白）的查表：整句 → 名字 → 模板；depth 防止占位值无限递归
  function lookup(t, depth) {
    const d = dict();
    let v = d.exact[t];
    if (v !== undefined) return v;
    v = d.names[t];
    if (v !== undefined) return v;
    if (depth > 3 || t.length > 400) return null;
    // 候选模板：t 里出现过的每个两字锚
    const cands = [];
    const seen = new Set();
    for (let i = 0; i < t.length; i++) {
      for (let n = 1; n <= 2 && i + n <= t.length; n++) {
        const L = tplIdx.get(t.substr(i, n));   // 锚：模板字面里最长一段汉字的前两个字（只有一个字的取一个字）
        if (L) for (const x of L) if (!seen.has(x.i)) { seen.add(x.i); cands.push(x); }
      }
    }
    if (cands.length) {
      cands.sort((a, b) => a.i - b.i);   // 生成时已按字面长短排好
      for (const c of cands) {
        const m = c.re.exec(t);
        if (!m) continue;
        const vals = {};
        let ok = true;
        for (let k = 0; k < c.keys.length; k++) {
          const raw = m[k + 1];
          if (raw.includes('·') && !c.zh.includes('·')) { ok = false; break; }   // 「谋臣 · 九品」不该整句套「{0}品」
          const tv = HAN.test(raw) ? tr(raw, depth + 1, true) : raw;
          if (tv === null || HAN.test(tv)) { ok = false; break; }
          vals[c.keys[k]] = tv;
        }
        if (ok) return c.en.replace(PH, (x, k) => (k in vals ? vals[k] : x));
      }
    }
    return null;
  }
  // 有结构的短句：「甲 · 乙 +8；丙」——按分隔号逐层拆开，每一小段都查得到才算数（不记缺失）
  const SEPS = [/(\s*[·›‹→|]\s*|　+)/, /([；。！]\s*)/, /([，、：]\s*)/, /(\s+)/];
  const TAGGED = /^【([^】]+)】([\s\S]+)$/;
  const cnDigits = t => t.replace(/[〇零一二两三四五六七八九十百千万]{2,}/g, s => cnNum(s) || s);
  function unit(p, depth) {
    if (!HAN.test(p)) return p;
    const s = p.trim();
    let r = lookup(s, depth + 1);
    if (r !== null) return r;
    const s2 = cnDigits(s);
    if (s2 !== s && (r = lookup(s2, depth + 1)) !== null) return r;
    let m = /^([（「『])([\s\S]+)([）」』])$/.exec(s);
    if (m && !/[（）「」『』]/.test(m[2]) && (r = unit(m[2], depth + 1)) !== null) return m[1] === '（' ? '(' + r + ')' : '"' + r + '"';
    // 词 + 数字 / 记号：「武力 +8」「攻 ×1.1」「智76」
    m = /^([\s\S]*?[㐀-鿿）])\s*([+\-−×÷≥≤]?\s*\d[\d.,%×k+\-−/ ]*)$/.exec(s);
    if (m && (r = lookup(m[1], depth + 1)) !== null) return r + ' ' + m[2].trim();
    // 句中的括号：「步速 +2%（暂未生效）」
    m = /^([^（）]+)（([^（）]+)）$/.exec(s);
    if (m) { const x = unit(m[1], depth + 1), y = x === null ? null : unit(m[2], depth + 1); if (y !== null) return x + ' (' + y + ')'; }
    return null;
  }
  function structured(t, depth) {
    if (depth > 2 || t.length > 400) return null;
    const g = TAGGED.exec(t);
    if (g) { const a = lookup(g[1], depth + 1), b = a === null ? null : lookup(g[2], depth + 1) ?? structured(g[2], depth + 1); return b === null ? null : '[' + a + '] ' + b; }
    return split(t, 0, depth);
  }
  function split(t, k, depth) {
    const u = unit(t, depth);
    if (u !== null) return u;
    for (; k < SEPS.length; k++) {
      const parts = t.split(SEPS[k]);
      if (parts.length < 2) continue;
      let out = '';
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (!p) continue;
        if (i % 2) { out += /^\s*[·›‹→|]/.test(p) ? p.replace(/\s*([·›‹→|])\s*/, ' $1 ') : p; continue; }
        const r = split(p.trim(), k + 1, depth);
        if (r === null) return null;
        out += r;
      }
      return punct(out);
    }
    return null;
  }
  // 兜底：先按句（。！？）分开逐句查；再数字、逐段、段内最长匹配
  function fallback(t, depth) {
    const sents = t.match(/[^。！？]+[。！？]+|[^。！？]+$/g);
    if (sents && sents.length > 1) return sents.map(x => { const y = x.trim(); return lookup(y, depth) ?? fallback1(y, depth); }).join(' ');
    return fallback1(t, depth);
  }
  function fallback1(t, depth) {
    // 中文数字整串换掉后再查一次
    const t2 = t.replace(/[〇零一二两三四五六七八九十百千万]{2,}/g, s => cnNum(s) || s)
      .replace(/(^|[^〇零一二两三四五六七八九十百千万])([一二两三四五六七八九十])(?=[级品阶等月日年次回人名座城路倍成])/g, (m, a, c) => a + cnNum(c));
    if (t2 !== t) { const r = lookup(t2, depth); if (r !== null) return r; }
    const d = dict();
    // 按中文标点与空白切段（保留分隔符）
    const parts = t2.split(/([：，。；！？、（）「」『』“”《》【】\s·…—]+)/);
    let out = '';
    for (const p of parts) {
      if (!p) continue;
      if (!HAN.test(p)) { out += p; continue; }
      let r = lookup(p, depth + 1);
      if (r === null) {
        // 段内最长匹配
        let s = '', i = 0;
        while (i < p.length) {
          let hit = null, len = 0;
          if (HAN.test(p[i])) for (let L = Math.min(8, p.length - i); L >= 1; L--) { const w = d.words.get(p.substr(i, L)); if (w !== undefined) { hit = w; len = L; break; } }
          if (hit !== null) {
            if (/^['’,.;:!?)]/.test(hit)) s = s.replace(/ +$/, '');   // "'s"、标点开头的词紧贴前文
            else if (s && !/[\s(]$/.test(s)) s += ' ';
            s += hit + ' '; i += len;
          }
          else { s += p[i]; i++; }
        }
        r = s.replace(/ +$/, '');
      }
      out += r;
    }
    return punct(out);
  }
  // 整串翻译：保留首尾空白；inner = 作为模板占位值翻译（不记缺失）
  function tr(s, depth, inner) {
    if (!s || !HAN.test(s)) return s;
    const c = cache.get(s);
    if (c !== undefined) return c;
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
    const lead = m[1], core = m[2], trail = m[3];
    if (/\n/.test(core)) {   // 多行：逐行翻译（新闻常把几条消息放在同一个文字节点里）
      const lines = core.split(/(\n\s*)/).map((x, i) => (i % 2 ? x : tr(x, depth, inner)));
      if (lines.some(x => x === null)) return null;
      const out = lead + lines.join('') + trail;
      cache.set(s, out);
      return out;
    }
    let r = lookup(core, depth || 0);
    if (r === null) r = structured(core, depth || 0);
    if (r === null) {
      if (inner && depth > 1) return null;
      r = fallback(core, depth || 0);
      if (!inner) miss.add(core);
    }
    const out = lead + wan(r) + trail;
    if (cache.size > 30000) cache.clear();
    cache.set(s, out);
    return out;
  }
  function t(s) { return lang === 'en' ? tr(String(s), 0, false) : s; }

  // ---------------------------------------------------------------- 页面 --
  const origText = new WeakMap(), wroteText = new WeakMap();
  const origAttr = new WeakMap();
  const ATTRS = ['title', 'placeholder', 'aria-label'];
  const SKIP_TAG = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, NOSCRIPT: 1 };
  const skipEl = el => !el || SKIP_TAG[el.nodeName] || (el.closest && el.closest('[data-no-i18n]'));
  // 印章、徽章里的单个汉字：换成英文词的首字母（整词放不进小圆章）
  const SEAL_SEL = '.sg-tag, .sg-newtag, .sg-medal, .sg-medallion, .sg-cseal, .sg-eng-glyph, .sg-eng-pseal, .sg-eng-feat-seal, .sg-sealmark, .sg-toast-seal, .sg-frame-glyph, .sg-win-seal, .sg-toggle-seal, .sg-shop-seal, .sg-office-cseal, .sg-clash-seal, .sg-badge, .sg-lvseal, .sg-eng-illo-cat, .sg-shop-icon';
  const SEAL_FIX = { 君: 'R', 守: 'G', 新: 'N' };   // 君主 Ruler、太守 Governor、新招式 New
  function sealText(v) {
    if (SEAL_FIX[v.trim()]) return v.replace(v.trim(), SEAL_FIX[v.trim()]);
    const e = tr(v.trim(), 0, true) || '';
    const m = /[A-Za-z0-9]/.exec(e);
    return m ? v.replace(v.trim(), m[0].toUpperCase()) : null;
  }
  // 句子被行内元素（<b>、<i>……）切开时，中文不用空格而英文要：与相邻的字母、数字贴在一起就补一个空格
  const INLINE = { B: 1, I: 1, EM: 1, STRONG: 1, SPAN: 1, SMALL: 1, A: 1, KBD: 1, U: 1, MARK: 1 };
  const WORDY = /[A-Za-z0-9À-ɏ㐀-鿿%)"’]/;
  function edge(n, dir) {
    const x = dir < 0 ? n.previousSibling : n.nextSibling;
    if (!x) return '';
    if (x.nodeType === 1 && !INLINE[x.nodeName]) return '';
    const s = x.textContent || '';
    return dir < 0 ? s.slice(-1) : s.charAt(0);
  }
  function glue(n, r) {
    if (!r) return r;
    if (/^[A-Za-z0-9À-ɏ("]/.test(r) && WORDY.test(edge(n, -1) || ' ')) r = ' ' + r;
    if (/[A-Za-z0-9À-ɏ%),.;:!?"]$/.test(r) && /[A-Za-z0-9À-ɏ㐀-鿿+("「『]/.test(edge(n, 1) || ' ')) r += ' ';
    return r;
  }
  const PUNCT_ONLY = /[，。；：！？、（）「」『』《》【】]/;
  function doText(n) {
    const v = n.nodeValue;
    if (!v || wroteText.get(n) === v) return;
    const han = HAN.test(v);
    if (!han && !PUNCT_ONLY.test(v)) return;
    if (skipEl(n.parentNode)) return;
    origText.set(n, v);
    let r = null;
    const pe = n.parentNode;
    if (!han) r = punct(v.replace(/^\s+|\s+$/g, ''));   // 只剩标点的小段：「。」「）」
    else if (/^\s*[㐀-鿿]\s*$/.test(v) && pe && pe.closest && pe.closest(SEAL_SEL)) r = sealText(v);
    if (r === null) r = tr(v, 0, false);
    r = glue(n, r);
    if (r !== v) { wroteText.set(n, r); n.nodeValue = r; }
  }
  function doAttrs(el) {
    if (skipEl(el)) return;   // data-no-i18n 的元素（如语言按钮）属性也不译
    for (const a of ATTRS) {
      const v = el.getAttribute && el.getAttribute(a);
      if (!v || !HAN.test(v)) continue;
      let o = origAttr.get(el); if (!o) { o = {}; origAttr.set(el, o); }
      if (o['w:' + a] === v) continue;
      o[a] = v;
      const r = tr(v, 0, false);
      o['w:' + a] = r;
      el.setAttribute(a, r);
    }
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1) { if (skipEl(root)) return; doAttrs(root); }
    const it = document.createTreeWalker(root, 5 /* SHOW_ELEMENT | SHOW_TEXT */, null);
    let n;
    while ((n = it.nextNode())) {
      if (n.nodeType === 3) doText(n);
      else if (SKIP_TAG[n.nodeName]) continue;
      else doAttrs(n);
    }
  }
  function restore(root) {
    const it = document.createTreeWalker(root, 5, null);
    let n;
    while ((n = it.nextNode())) {
      if (n.nodeType === 3) { const o = origText.get(n); if (o !== undefined && wroteText.get(n) === n.nodeValue) n.nodeValue = o; wroteText.delete(n); }
      else { const o = origAttr.get(n); if (o) { for (const a of ATTRS) if (o[a] !== undefined && n.getAttribute(a) === o['w:' + a]) n.setAttribute(a, o[a]); origAttr.delete(n); } }
    }
  }
  let mo = null, titleZh = null;
  function observe() {
    if (mo || typeof MutationObserver === 'undefined' || !document.body) return;
    mo = new MutationObserver(list => {
      if (lang !== 'en') return;
      for (const m of list) {
        if (m.type === 'childList') { for (const n of m.addedNodes) walk(n); }
        else if (m.type === 'characterData') doText(m.target);
        else if (m.type === 'attributes') doAttrs(m.target);
      }
    });
    mo.observe(document.body, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ATTRS });
  }
  // 画布上的字
  let canvasPatched = false;
  function patchCanvas() {
    if (canvasPatched || typeof CanvasRenderingContext2D === 'undefined') return;
    canvasPatched = true;
    const P = CanvasRenderingContext2D.prototype;
    for (const fn of ['fillText', 'strokeText', 'measureText']) {
      const orig = P[fn];   // canvas._han = true：这张画布上的汉字就是图案（旗上的姓），不译
      P[fn] = function (text, ...rest) { return orig.call(this, lang === 'en' && typeof text === 'string' && HAN.test(text) && !(this.canvas && this.canvas._han) ? tr(text, 0, true) || text : text, ...rest); };
    }
  }
  function applyDom() {
    if (typeof document === 'undefined' || !document.documentElement) return;
    document.documentElement.classList.toggle('sg-en', lang === 'en');
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
    if (lang === 'en') {
      patchCanvas();
      if (titleZh === null) titleZh = document.title;
      if (HAN.test(document.title)) document.title = tr(document.title, 0, false);
      if (document.body) { walk(document.body); observe(); }
    } else {
      if (titleZh !== null) document.title = titleZh;
      if (document.body) restore(document.body);
    }
  }
  function setLang(l) {
    l = l === 'en' ? 'en' : 'zh';
    if (l === lang && SG.I18n._applied) return;
    lang = l;
    SG.I18n._applied = true;
    try { applyDom(); } catch (e) { console.error(e); }
    for (const f of switches) { try { f(); } catch (e) { /* 忽略 */ } }
    try { if (SG.Events && SG.Events.emit) SG.Events.emit('lang', lang); } catch (e) { /* 忽略 */ }
  }

  // 语言开关（标题画面、菜单里用）：两个字面不译的小按钮「中文 · English」，点了存入设置并立即生效
  function langSwitch(parent) {
    if (typeof document === 'undefined') return null;
    const box = document.createElement('div');
    box.className = 'sg-lang-switch';
    box.setAttribute('data-no-i18n', '');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'Language / 语言');
    const mk = (l, label) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = label; b.dataset.lang = l;
      b.addEventListener('click', e => {
        e.stopPropagation();
        choose(l);
        sync();
        try { if (SG.Sfx && SG.Sfx.play) SG.Sfx.play('paper'); } catch (err) { /* 忽略 */ }
      });
      box.appendChild(b);
      return b;
    };
    const bz = mk('zh', '中文'), be = mk('en', 'English');
    function sync() { bz.classList.toggle('is-on', lang === 'zh'); be.classList.toggle('is-on', lang === 'en'); bz.setAttribute('aria-pressed', String(lang === 'zh')); be.setAttribute('aria-pressed', String(lang === 'en')); }
    sync();
    switches.add(sync);
    if (parent) parent.appendChild(box);
    return box;
  }
  const switches = new Set();
  // 选定语言：存进设置（与设置画面同一项）并立即生效
  function choose(l) {
    l = l === 'en' ? 'en' : 'zh';
    try { if (SG.Settings && SG.Settings.has && SG.Settings.has('ui.lang')) SG.Settings.set('ui.lang', l); else setLang(l); } catch (err) { setLang(l); }
    if (lang !== l) setLang(l);
  }
  // 第七版：随时切换（顶梁、战场按钮与 Alt+L 全局快捷键）——同一台机器轮流玩的人都能一键换成自己的语言
  function toggle(quiet) {
    choose(lang === 'en' ? 'zh' : 'en');
    try { if (SG.Sfx && SG.Sfx.play) SG.Sfx.play('paper'); } catch (err) { /* 忽略 */ }
    if (!quiet) { try { if (SG.UI && SG.UI.toast) SG.UI.toast(lang === 'en' ? 'Language: English  (Alt+L)' : '语言：中文（Alt+L）', 1.4); } catch (err) { /* 忽略 */ } }
    return lang;
  }
  // 一键切换的小按钮：显示要切换到的语言（中文时显示 EN，英文时显示 中）
  function flipButton(parent, cls) {
    if (typeof document === 'undefined') return null;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sg-lang-flip' + (cls ? ' ' + cls : '');
    b.setAttribute('data-no-i18n', '');
    const sync = () => {
      b.textContent = lang === 'en' ? '中' : 'EN';
      const tip = lang === 'en' ? '切换为中文（Alt+L）' : 'Switch to English (Alt+L)';
      b.title = tip; b.setAttribute('aria-label', tip);
    };
    b.addEventListener('click', e => { e.stopPropagation(); toggle(true); });
    sync();
    switches.add(sync);
    if (parent) parent.appendChild(b);
    return b;
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('keydown', e => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
      if (e.code !== 'KeyL' && e.key !== 'l' && e.key !== 'L') return;
      const t = e.target, tag = t && t.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (t && t.isContentEditable)) return;
      e.preventDefault();
      toggle();
    }, true);
  }

  // 人物的全名与原名：英文界面里没有译名的「（字某某）」不显示，原名只留拉丁字母一段
  function fullName(w, name) {
    const f = w && w.full;
    if (!f || f === name) return '';
    if (lang !== 'en' || !HAN.test(f)) return f;
    const e = lookup(f, 0);
    return e && !HAN.test(e) && e !== tr(String(name || ''), 0, true) ? e : '';
  }
  function origName(w) {
    const o = (w && w.orig) || '';
    return lang === 'en' ? o.replace(/[㐀-鿿぀-ヿ]+/g, ' ').replace(/[（）「」]/g, ' ').replace(/\s{2,}/g, ' ').replace(/^[\s·,;\/]+|[\s·,;\/]+$/g, '') : o;
  }
  SG.I18n = {
    fullName, origName,
    langSwitch, flipButton, toggle, choose,
    get lang() { return lang; },
    isEn: () => lang === 'en',
    setLang,
    // 设置画面的「语言」行（启动时 applyAll 也会调用）：网址里 ?lang= 指定了就以网址为准
    applySetting: v => { if (!urlLang) setLang(v); else if (!SG.I18n._applied) setLang(urlLang); },
    t,
    tr: s => tr(String(s), 0, false),
    missing: () => [...miss],
    _applied: false,
  };
  // 启动：英文时等 body 出现就换（脚本在 body 末尾载入时立即换）
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.classList.toggle('sg-en', lang === 'en');
    if (lang === 'en') {
      const go = () => { SG.I18n._applied = false; setLang('en'); };
      if (document.body) go(); else document.addEventListener('DOMContentLoaded', go, { once: true });
    }
  }
})();
