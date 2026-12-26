'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 第四版 · 市场与府库画面（ITEMS.md §5.5、§6.6、§6.7、§14.2）
   第一版界面：用现有的 SG.UI 部件（.sg-panel / .sg-btn / openModal）与文字图标（类型的一个字 + 稀有度边框 + 装备配色），
   不需要新美术。每件装备的图标都经过 SG.ShopScreen.icon(id, size)：美术推广做出 SG.ItemArt.icon 之后自动换成正式图标
   （或设 SG.ShopScreen.iconHook = (id, size) => html）。

   SG.ShopScreen.open({ city, gen?, f?, tab? }) → Promise（关闭时 resolve）
       tab: 'buy' 购买 | 'sell' 出售 | 'armoury' 府库 | 'book' 图鉴；f 缺省 = 玩家势力；gen 缺省 = 该城太守
       城不对 f 开放时（他国 / 不相邻的同盟城）只能看不能买（ITEMS §6.1）
   SG.ShopScreen.armoury({ f?, gen? })     直接打开府库页（人物菜单、顶梁的入口用）
   SG.ShopScreen.gift(gen) → Promise<结果 | null>   赏赐的「赐宝物」：从府库挑一件赐给 gen（每件实物只涨一次忠诚）
   SG.ShopScreen.reveal({ id, from, how }) → Promise  神品 / 天宝的揭示（战利品、寻宝、奖品；SG.Items.takeReveals() 的条目）
   SG.ShopScreen.icon(id, size) → HTML      SG.ShopScreen.card(id, opts) → HTML（详情卡）    SG.ShopScreen.statsText(item) → 文字
   SG.ShopScreen.giftMsg(gen, result, html) → 文字      SG.ShopScreen.shieldOff(gen, weaponId) → 会被卸下的盾 | null
   SG.ShopScreen.current → 打开中的画面状态（测试用：{ city, f, gen, tab, sel, el }）；SG.ShopScreen.close()
   载入：ui.js、items.js 之后（INTEGRATION §11：… character-screen.js, shop-screen.js, engage-screen.js …）。
   类名（本文件注入的样式，前缀 .sg-shop-）：.sg-shop（对话框）、-head、-tabs、-body、-keeper、-grid、-tile（.is-sel / .is-sold / .r-<稀有度>）、
     -icon、-side、-gens、-slots、-slot、-card、-stats、-delta（.up / .down）、-actions、-book、-page、-reveal
   ========================================================================== */
(function () {
  const SG = window.SG;
  const esc = s => (SG.esc ? SG.esc(s) : String(s));
  const I = () => SG.Items, Gr = () => SG.Gear, UI = () => SG.UI;
  const D = () => (SG.Items && SG.Items.data) || SG.ItemsData;

  // 类型的一个字（文字图标；美术之前的占位）
  const TYPE_GLYPH = {
    spear: '枪', lance: '槊', ji: '戟', ge: '戈', poleblade: '刀', bigblade: '斩', axe: '斧', trident: '叉', falx: '镰', staff: '杖', sword: '剑', dao: '刀',
    gladius: '剑', spatha: '剑', tachi: '刀', khanda: '剑', mace: '锤', club: '棍', handaxe: '斧', shortji: '戟', bian: '鞭', ankusha: '钩', vajra: '杵', fan: '扇',
    twinsword: '双', twindao: '双', twinji: '双', bow: '弓', longbow: '弓', crossbow: '弩', throw: '镖', shield: '盾', bigshield: '盾', buckler: '盾',
    lamellar: '甲', scale: '鳞', mail: '锁', segmentata: '甲', cuirass: '甲', leather: '革', rattan: '藤', cloth: '衣', robe: '袍', cataphract: '铠', hide: '皮',
    helm: '盔', crest: '盔', mask: '面', capInt: '巾', capPol: '冠', crown: '冕', horse: '马', warhorse: '骑', pony: '驹', camel: '驼', elephant: '象', chariot: '车',
    milbook: '兵', civbook: '书', seal: '印', tool: '器', banner: '旗', drum: '鼓', music: '琴', jewel: '珍', medicine: '药', amulet: '符', relic: '圣',
  };
  const SLOT_GLYPH = { weapon: '兵', offhand: '副', armour: '甲', helmet: '盔', mount: '骑', treasure: '宝' };
  // 英文界面：空格子与市集印用小画（不用单个汉字）
  const EN = () => !!(SG.I18n && SG.I18n.isEn());
  const SLOT_ICON = { weapon: 'guandao', offhand: 'shield', armour: 'armour', helmet: 'helmet', mount: 'horse', treasure: 'book' };
  const TABS = [['buy', '购买'], ['sell', '出售'], ['armoury', '府库'], ['book', '图鉴']];
  const TIER_NAME = ['', '村市', '市集', '大市', '都会'];
  const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ------------------------------------------------------------------ 样式（只注入一次）--
  const CSS = `
.sg-shop-icon { --sz: 44px; flex: none; position: relative; width: var(--sz); height: var(--sz); border-radius: 14%; display: inline-grid; place-items: center; background: radial-gradient(circle at 50% 40%, #16413e, #061a1b); box-shadow: 0 0 0 1.5px var(--rc, #5b5740); font: 400 calc(var(--sz) * .5)/1 var(--f-display); color: #fff7e8; }
.sg-shop-icon.is-unseen { background: rgba(4, 16, 16, .7); color: rgba(255,255,255,.22); box-shadow: inset 0 0 0 1px rgba(255,255,255,.1); }
.sg-shop-reveal { position: fixed; inset: 0; z-index: 1500; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1rem; pointer-events: auto; background: radial-gradient(ellipse at 50% 45%, rgba(16, 44, 42, .92), rgba(5, 13, 13, .97)); color: #f5eddb; animation: sg-shop-ink .5s ease-out both; }
.sg-shop-reveal .sg-shop-rname { font: 700 2.6rem/1.15 var(--f-item); color: var(--rc); text-shadow: 0 0 22px var(--rc), 0 3px 6px #000; text-align: center; padding: 0 1rem; }
.sg-shop-reveal .sg-shop-rstamp { position: absolute; right: max(6%, calc(50% - 21rem)); top: 18%; padding: .2rem .6rem; border: 3px solid var(--rc); border-radius: 6px; color: var(--rc); font: 400 1.9rem/1.2 var(--f-brush); transform: rotate(-12deg); animation: sg-shop-stamp .4s .7s cubic-bezier(.2,.8,.2,1.2) both; }
.sg-shop-reveal .sg-shop-rline { font: 700 1.15rem/1.45 var(--f-item); color: #4be36b; max-width: 40rem; text-align: center; padding: 0 1rem; } .sg-shop-reveal .sg-shop-rline > b { display: block; margin-bottom: .35rem; font-size: 1.35rem; } .sg-shop-reveal .sg-shop-rline > span { font-weight: 400; color: #e9dfc6; } .sg-shop-reveal .sg-shop-rline.sg-muted { color: #ffd45a; font-weight: 400; }
.sg-shop-rpic { position: relative; animation: sg-shop-pic .7s cubic-bezier(.2,1.3,.35,1) both; } .sg-shop-reveal.is-grand .sg-shop-rpic::before { content: ''; position: absolute; inset: -6%; border-radius: 18%; box-shadow: 0 0 60px 14px var(--rc), 0 0 150px 50px color-mix(in srgb, var(--rc) 45%, transparent); animation: sg-shop-glow 2.4s ease-in-out infinite alternate; }
.sg-shop-reveal.is-grand .sg-shop-rname { font-size: 3.2rem; } .sg-shop-reveal.is-legend .sg-shop-rname { font-size: 3.8rem; } .sg-shop-rwho { display: flex; align-items: center; gap: .7rem; font: 400 1.3rem/1.2 var(--f-item); color: #ffe6ac; }
.sg-shop-em { position: absolute; left: calc(50% + var(--x)); bottom: 12%; width: var(--s); height: var(--s); border-radius: 50%; background: var(--rc); filter: blur(1px); opacity: 0; animation: sg-shop-em var(--d) var(--w) ease-out infinite; }
@keyframes sg-shop-pic { from { opacity: 0; transform: scale(.55); } to { opacity: 1; transform: none; } } @keyframes sg-shop-glow { from { opacity: .45; } to { opacity: .95; } } @keyframes sg-shop-em { 0% { opacity: 0; transform: none; } 15% { opacity: .95; } 100% { opacity: 0; transform: translate(calc(var(--x) * .18), -68vh) scale(.4); } }
@keyframes sg-shop-ink { from { opacity: 0; filter: blur(8px); } to { opacity: 1; filter: none; } }
@keyframes sg-shop-stamp { from { opacity: 0; transform: rotate(-12deg) scale(2.4); } to { opacity: 1; transform: rotate(-12deg) scale(1); } }
@media (prefers-reduced-motion: reduce) { .sg-shop-card.is-bought, .sg-shop-reveal, .sg-shop-reveal .sg-shop-rstamp, .sg-shop-rpic, .sg-shop-reveal.is-grand .sg-shop-rpic::before { animation: none !important; } }`;
  function injectCss() {
    if (typeof document === 'undefined' || document.getElementById('sg-shop-style')) return;
    const st = document.createElement('style');
    st.id = 'sg-shop-style';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  // ------------------------------------------------------------------ 图标与文字 --
  const rarityColor = r => 'var(--rt-' + (r === 'legendary' ? 'legend' : r || 'common') + ')';
  function icon(id, size, opts) {
    opts = opts || {};
    const it = I() && I().get(id);
    if (!it) return '<span class="sg-shop-icon is-unseen" style="--sz:' + (size || 44) + 'px">？</span>';
    if (typeof ShopScreen.iconHook === 'function') { try { const h = ShopScreen.iconHook(id, size); if (h) return h; } catch (e) { /* 占位 */ } }
    if (!opts.unseen && SG.ItemArt && typeof SG.ItemArt.icon === 'function') {
      try { const h = SG.ItemArt.icon(id, size || 44); if (typeof h === 'string') return h; if (h && h.outerHTML) return h.outerHTML; } catch (e) { /* 占位 */ }
    }
    const ic = (it.visual && it.visual.icon) || {};
    const c = ic.colors || ['#8e939c', '#5a5f68', '#3a3a44'];
    const glyph = TYPE_GLYPH[it.type] || SLOT_GLYPH[it.slot] || it.name.charAt(0);
    if (opts.unseen) return '<span class="sg-shop-icon is-unseen" style="--sz:' + (size || 44) + 'px" data-item="' + esc(id) + '">？</span>';
    return '<span class="sg-shop-icon r-' + it.rarity + '" data-item="' + esc(id) + '" style="--sz:' + (size || 44) + 'px;--c1:' + c[0] + ';--c2:' + (c[2] || c[1] || c[0]) +
      ';--rc:' + rarityColor(it.rarity) + (ic.glow ? ';--glow:' + ic.glow : '') + '">' + esc(glyph) + '</span>';
  }
  // 一样属性写成一行：名字、带正负号的数（等待时间越短越好，写成减号）
  const amount = (k, v) => { const q = D().statKeys[k] || {}, less = q.less ? -v : v; return (less > 0 ? '+' : '−') + Math.abs(Math.round(v * 10) / 10) + (q.unit === '%' ? '%' : ''); };
  const statList = it => Object.entries(it.stats || {}).filter(([k, v]) => typeof v === 'number' && v && D().statKeys[k]).map(([k, v]) => ({ k, v, name: D().statKeys[k].name, text: amount(k, v), note: D().statKeys[k].note }));
  function statsText(it, opts) { return statList(it).map(q => q.name + ' ' + q.text).join(opts && opts.sep ? opts.sep : ' · ') || '—'; }
  const statsHtml = it => statList(it).map(q => '<span class="sg-nw"><b>' + esc(q.text) + '</b> <span>' + esc(q.name) + '</span></span>').join(' ');
  // 品级一行：品级 + 阶位（Ⅰ–Ⅲ），右边是强度（10–120，一眼比高下）
  const RANK = ['', 'I', 'II', 'III'];
  const gradeHtml = it => { const w = I().strength ? I().strength(it) : 0; return '<span class="sg-gr-n" style="color:' + rarityColor(it.rarity) + '"><span>' + esc((D().rarities[it.rarity] || {}).name || '') + '</span>' + (it.rank ? '<b data-no-i18n> ' + RANK[it.rank] + '</b>' : '') + '</span>' + (w ? '<span class="sg-gr-w"><span>强度</span> <b class="sg-num">' + w + '</b></span>' : ''); };
  function reqText(gen, it) {
    const r = it.req; if (!r) return '';
    const nm = { war: '武力', intel: '智力', pol: '政治' };
    const out = [];
    for (const k of ['war', 'intel', 'pol']) if (r[k]) {
      const okv = gen ? (gen[k] | 0) >= r[k] : true;
      out.push('<span class="' + (okv ? 'sg-good' : 'sg-bad') + '">需' + nm[k] + ' ' + r[k] + (r.below === 'half' ? '（不足时减半）' : '') + '</span>');
    }
    if (r.weaponStyle === 'one') out.push('<span class="sg-muted">须配单手兵器</span>');
    if (r.ruler) out.push('<span class="' + (gen && SG.G && SG.G.isRuler(gen) ? 'sg-good' : 'sg-bad') + '">须君主佩持</span>');
    return out.join(' · ');
  }
  const SRC = { history: '史实', archaeology: '考古', myth: '神话', novel: '演义', game: '游戏取舍', legend: '传说' };
  function card(id, opts) {
    opts = opts || {};
    const it = I().get(id); if (!it) return '';
    const R = D().rarities[it.rarity], T = D().types[it.type] || {};
    const sub = R.name + '（' + R.alias + '）· ' + (D().slots[it.slot] || {}).name + '·' + (T.name || it.type) + ' · ' + ((D().cultures[it.culture] || {}).name || it.culture);
    let h = '<div class="sg-shop-card r-' + it.rarity + (opts.bought ? ' is-bought' : '') + '" style="--rc:' + R.color + '">';
    h += '<div class="sg-shop-chead">' + icon(id, 56) + '<div><div class="sg-shop-cname">' + esc(I().displayName(it)) + (it.orig ? ' <small class="sg-muted" style="font-size:.7em">' + esc(it.orig) + '</small>' : '') +
      '</div><div class="sg-shop-csub">' + esc(sub) + '</div></div></div>';
    h += '<div class="sg-shop-grade">' + gradeHtml(it) + '</div><div class="sg-shop-stats">' + statsHtml(it) + '</div>';
    const rq = reqText(opts.gen, it); if (rq) h += '<div class="sg-shop-req">' + rq + '</div>';
    if (opts.gen && opts.compare !== false) h += compareHtml(opts.gen, it);
    if (it.ability) h += '<div class="sg-shop-ability"><b>「' + esc(it.ability.name) + '」</b>' + esc(it.ability.desc) + '</div>';
    const pend = I().pendingEffects ? I().pendingEffects(it) : [];
    if (pend.length) h += '<div class="sg-shop-pending">注：' + esc(pend.join('、')) + (pend.length > 1 ? '这几项' : '一项') + '本版尚未接入，暂不生效。</div>';
    if (it.source) h += '<div class="sg-shop-lore">' + (SRC[it.source.kind] ? '<i class="sg-lore-k">【' + SRC[it.source.kind] + '】</i>' : '') + esc(it.source.note || '') + (!EN() && it.source.refs && it.source.refs.length ? '（' + esc(it.source.refs.slice(0, 2).join('；')) + '）' : '') + '</div>';
    if (opts.extra) h += opts.extra;
    h += '</div>';
    return h;
  }
  // ---- 第十一版：悬停装备名片（UI 的纸签，is-rich）：品级色带、大图标、名字按品级加重、属性逐行、特技、典故 ----
  // x = 物品编号或装备条目（带强化后的 stats）；opts：{ gen（比较 / 需求）, note }
  const RT_GLOW = { common: '#9aa3ad', uncommon: '#5fae6e', rare: '#4a8fdc', epic: '#a464d8', legendary: '#f0a52a' };
  function tipCard(x, opts) {
    opts = opts || {};
    const id = typeof x === 'string' ? x : x && x.id;
    const def = id && I() && I().get(id);
    if (!def) return '';
    const it = x && typeof x === 'object' && x.stats ? x : def;
    const rar = def.rarity in RT_GLOW ? def.rarity : 'common';
    const T = D().types[def.type] || {};
    const sub = [(D().slots[def.slot] || {}).name, T.name, (D().cultures[def.culture] || {}).name].filter(Boolean).join(' · ');
    const rows = statList(it).map(q => '<span><b class="is-good">' + esc(q.text) + '</b><i>' + esc(q.name) + '</i></span>'); if ((def.gift || 1) > 1) rows.push('<span><b class="is-good">×' + def.gift + '</b><i>馈赠价值</i></span>');
    let h = '<div class="sg-itip r-' + rar + '" style="--rc:' + rarityColor(rar) + ';--rg:' + RT_GLOW[rar] + '">';
    h += '<div class="sg-itip-main"><div class="sg-itip-ic">' + icon(id, 68) + '</div><div class="sg-itip-body">' +
      '<div class="sg-itip-name">' + esc(I().displayName ? I().displayName(it) : def.name) + '</div>' +
      '<div class="sg-itip-rar">' + gradeHtml(it) + '</div>' +
      '<div class="sg-itip-sub">' + esc(sub) + '</div></div></div>';
    if (rows.length) h += '<div class="sg-itip-stats">' + rows.join('') + '</div>';
    if (def.ability) h += '<div class="sg-itip-ab"><b>「' + esc(def.ability.name) + '」</b>' + esc(def.ability.desc) + '</div>';
    const rq = reqText(opts.gen, def); if (rq) h += '<div class="sg-itip-req">' + rq + '</div>';
    if (opts.gen && Gr()) { try { const c0 = Gr().item(opts.gen, def.slot); if (!c0 || c0.id !== def.id) h += compareHtml(opts.gen, it); } catch (e) { /* 不比 */ } }
    if (opts.note) h += '<div class="sg-itip-note">' + opts.note + '</div>';
    if (def.source && def.source.note) { const n = String(def.source.note); h += '<div class="sg-itip-lore">' + (SRC[def.source.kind] ? '【' + SRC[def.source.kind] + '】' : '') + esc(n.length > 64 ? n.slice(0, 63) + '…' : n) + '</div>'; }
    return h + '</div>';
  }
  // 与该武将同一部位现有装备的比较（属性差：绿 / 红）
  function compareHtml(gen, it) {
    const cur = Gr().item(gen, it.slot);
    if (cur && cur.id === it.id) return '<div class="sg-shop-delta sg-muted">' + esc(gen.name) + '正佩着此物</div>';
    const keys = new Set(Object.keys(it.stats || {}).concat(Object.keys((cur && cur.stats) || {}))), up = I().score ? I().score(gen, it.id) - (cur ? I().score(gen, cur.id) : 0) : 0;
    const out = [];
    for (const k of keys) {
      const a = (cur && cur.stats && typeof cur.stats[k] === 'number') ? cur.stats[k] : 0, b = typeof it.stats[k] === 'number' ? it.stats[k] : 0;
      const d = Math.round((b - a) * 10) / 10, sk = D().statKeys[k];
      if (!d || !sk) continue;
      out.push([d * sk.w, '<span class="' + (d > 0 ? 'up' : 'down') + '"><b>' + amount(k, d) + '</b> <em>' + esc(sk.name) + '</em></span>']);
    }
    out.sort((a, b) => b[0] - a[0]); for (let i = 0; i < out.length; i++) out[i] = out[i][1];
    if (Math.abs(up) > 1) out.unshift('<span class="sg-shop-vd ' + (up > 0 ? 'up' : 'down') + '">' + (up > 0 ? '更适合他' : '不如现在这件') + '</span>');
    return '<div class="sg-shop-delta"><span class="sg-shop-vs">对比 ' + (cur ? esc(I().displayName(cur)) : '空位') + '</span>' + (out.length ? out.join('') : '<span class="sg-muted">数值相同</span>') + '</div>';
  }

  // ------------------------------------------------------------------ 画面 --
  const ShopScreen = { iconHook: null, current: null };
  function officersOf(st) {
    const g = SG.G;
    let list = st.city && st.city.owner === st.f ? g.officersIn(st.city) : [];
    if (!list.length) list = g.generalsOf(st.f);
    return list.slice(0, 24);
  }
  function genOk(st) { const g = SG.G; if (!st.gen || st.gen.faction !== st.f || st.gen.dead) { const l = officersOf(st); st.gen = l.length ? l.find(x => x.id === (st.city ? st.city.governor : -1)) || l[0] : null; } }
  function goldOf(st) { const pay = st.city ? SG.Items.payCityFor(st.f, st.city) : null; return pay ? pay.gold : 0; }
  const TAB_ICON = { buy: 'market', sell: 'gold', armoury: 'guandao', book: 'book' };
  const pic = (id, px) => (SG.UIIcons ? SG.UIIcons.svg(id, px) : '');
  function render(st) {
    const g = SG.G, el = st.el, Iv = I();
    genOk(st);
    const keep = el.querySelector('.sg-shop-grid, .sg-shop-book'), top = keep && st.shown === st.tab ? keep.scrollTop : 0;
    const fresh = st.shown !== st.tab; st.shown = st.tab;
    el.innerHTML = '';
    el.classList.toggle('is-fresh', fresh);
    const c = st.city;
    const tier = c ? Iv.shopTier(c) : 0;
    // 头：城名 · 四块页签 · 钱与府库
    const head = UI().el('div', 'sg-shop-head');
    head.innerHTML = '<span class="sg-shop-title">' + (c ? esc(c.name) : '府库') + '</span>' + (g.month === 3 && c ? '<span class="sg-pill">' + pic('x-fireworks', 22) + '庙会</span>' : '');
    if (c) UI().tip(head.firstChild, () => '<b>' + esc(c.name) + ' · ' + TIER_NAME[tier] + '</b><br><b>' + Iv.slots(c) + '</b> 格 · 城价 ×' + Iv.cityK(c).toFixed(2) + '<br><span class="sg-muted">' + esc(keeperLine(st)) + '</span>');
    const tabs = UI().el('div', 'sg-shop-tabs');
    for (const [k, name] of TABS) { const b = UI().button(tabs, name, () => { st.tab = k; st.sel = null; st.msg = ''; render(st); }, { icon: TAB_ICON[k], className: st.tab === k ? 'is-on' : '' }); b.dataset.tab = k; }
    head.appendChild(tabs);
    head.appendChild(UI().el('span', 'sg-spacer'));
    const purse = UI().el('div', 'sg-shop-purse', '<span class="sg-chip sg-shop-gold">' + pic('gold', 30) + '<b>' + goldOf(st).toLocaleString('en-US') + '</b></span><span class="sg-chip">' + pic('save', 30) + '<b>' + Iv.armoury(st.f, { vault: false }).length + '<small>/' + Iv.CFG.armouryCap + '</small></b></span>');
    UI().tip(purse.lastChild, () => '府库');
    head.appendChild(purse);
    const close = UI().button(head, '×', () => ShopScreen.close(), { className: 'sg-close', ariaLabel: '关闭' });
    close.style.minWidth = '44px'; close.style.minHeight = '44px';
    el.appendChild(head);
    const body = UI().el('div', 'sg-shop-body');
    el.appendChild(body);
    const side = UI().el('div', 'sg-shop-side');
    body.appendChild(side);
    const main = UI().el('div', 'sg-shop-main');
    body.appendChild(main);
    if (!st.sel) st.sel = firstOf(st);
    const why = st.tab === 'buy' && c ? Iv.canTrade(st.f, c) : '';
    if (st.msg || why) main.appendChild(UI().el('div', 'sg-shop-note' + (why && !st.msg ? ' is-no' : ''), st.msg ? '<b class="sg-goldc">' + st.msg + '</b>' : esc(why)));
    if (st.tab === 'buy') renderBuy(st, main);
    else if (st.tab === 'sell') renderSell(st, main);
    else if (st.tab === 'armoury') renderArmoury(st, main);
    else renderBook(st, main);
    renderSide(st, side);
    const gr = el.querySelector('.sg-shop-grid, .sg-shop-book'); if (gr && top) gr.scrollTop = top;
  }
  // 一进页就有一件摆在台上
  function firstOf(st) {
    const Iv = I(), g = SG.G, c = st.city;
    try {
      if (st.tab === 'buy') {
        if (!c) return null;
        const m = c.shop.merchant && c.shop.merchant.until > g.monthIndex ? c.shop.merchant.stock : [];
        let b = null;
        c.shop.stock.forEach((e, i) => { const t = Iv.tier(Iv.get(e.id)); if (!b || t > b.t) b = { t, s: { kind: 'stock', i, merch: false, id: e.id } }; });
        m.forEach((e, i) => { const t = Iv.tier(Iv.get(e.id)); if (!b || t > b.t) b = { t, s: { kind: 'stock', i, merch: true, id: e.id } }; });
        return b && b.s;
      }
      if (st.tab === 'book') return null;
      const u = Iv.armoury(st.f, st.tab === 'sell' ? { vault: false } : undefined).filter(u => st.tab === 'sell' || !st.slotFilter || Iv.get(Iv.inst(u).id).slot === st.slotFilter)[0];
      return u == null ? null : { kind: 'inst', uid: u, id: Iv.inst(u).id };
    } catch (e) { return null; }
  }
  function keeperLine(st) {
    const c = st.city;
    if (st.tab === 'book') return '天下兵器甲胄，见过的、得过的都记在这里。';
    if (st.tab === 'armoury') return '府库里的东西，可以装备、赏赐，也可以变卖。';
    if (!c) return '';
    const why = I().canTrade(st.f, c);
    if (why) return why;
    if (c.shop.merchant && c.shop.merchant.until > SG.G.monthIndex) return '远方的商人带来了货物，价钱高些，东西稀罕。';
    return c.owner === st.f ? '客官看看，新到的货色都在这里了。' : '同盟的商人：价钱高一成五。';
  }
  function tile(parent, id, sub, sel, onClick, extra) {
    const it = I().get(id);
    const b = UI().el('button', 'sg-shop-tile sg-gcell r-' + it.rarity + (sel ? ' is-sel' : '') + (extra && extra.off ? ' is-off' : ''));
    b.type = 'button';
    b.style.setProperty('--n', Math.min(14, parent.childElementCount));
    b.innerHTML = icon(id, 112) + '<span class="sg-gcell-n sg-shop-tname">' + esc(I().displayName(it)) + '</span><span class="sg-shop-tsub">' + sub + '</span>' + (extra && extra.tag ? '<span class="sg-shop-tag">' + extra.tag + '</span>' : '');
    const st = ShopScreen.current;
    UI().tip(b, () => tipCard(id, { gen: st && st.gen }));
    b.addEventListener('click', () => onClick());
    parent.appendChild(b);
    return b;
  }
  const coin = n => '<span class="sg-shop-price">' + pic('gold', 20) + n.toLocaleString('en-US') + '<span class="sg-shop-u"> 金</span></span>';
  const empty = (grid, ic, t) => grid.appendChild(UI().el('div', 'sg-shop-empty', pic(ic, 96) + '<b>' + t + '</b>'));
  function renderBuy(st, main) {
    const c = st.city, Iv = I(), g = SG.G;
    if (!c) { main.innerHTML = '<div class="sg-shop-note">没有市场。</div>'; return; }
    const why = Iv.canTrade(st.f, c);
    const grid = UI().el('div', 'sg-shop-grid');
    main.appendChild(grid);
    const add = (list, merch) => list.forEach((e, i) => {
      Iv.markSeen && st.f === g.player && Iv.markSeen(e.id);
      const price = why ? e.price : Iv.entryPrice(c, merch ? Object.assign({ merchant: true }, e) : e, st.f);
      const sel = st.sel && st.sel.kind === 'stock' && st.sel.i === i && !!st.sel.merch === merch;
      tile(grid, e.id, coin(price) + (e.qty > 1 ? '<i>×' + e.qty + '</i>' : ''), sel, () => { st.sel = { kind: 'stock', i, merch, id: e.id }; st.msg = ''; render(st); },
        { tag: merch ? '胡商' : e.foreign ? '舶来' : '' });
    });
    add(c.shop.stock, false);
    if (c.shop.merchant && c.shop.merchant.until > g.monthIndex) add(c.shop.merchant.stock, true);
    if (!c.shop.stock.length) empty(grid, 'market', '货已卖空，下月再来。');
  }
  function renderSell(st, main) {
    const Iv = I(), c = st.city;
    const grid = UI().el('div', 'sg-shop-grid');
    main.appendChild(grid);
    const list = Iv.armoury(st.f, { vault: false });
    if (!list.length) empty(grid, 'save', '府库是空的。');
    for (const u of list) {
      const r = Iv.inst(u), it = Iv.get(r.id);
      const ok = Iv.sellable(r.id, u).ok;
      const price = ok ? Iv.sellPrice(u, c && c.owner === st.f ? c : null) : 0;
      tile(grid, r.id, ok ? coin(price) : '<span class="sg-muted">不可变卖</span>', st.sel && st.sel.uid === u, () => { st.sel = { kind: 'inst', uid: u, id: r.id }; st.msg = ''; render(st); }, { off: !ok });
    }
  }
  function renderArmoury(st, main) {
    const Iv = I();
    const grid = UI().el('div', 'sg-shop-grid');
    main.appendChild(grid);
    const list = Iv.armoury(st.f);
    if (!list.length) empty(grid, 'save', '府库是空的。');
    const slotF = st.slotFilter;
    for (const u of list) {
      const r = Iv.inst(u), it = Iv.get(r.id);
      if (slotF && it.slot !== slotF) continue;
      const tag = r.loc === 'city' ? '镇' : '';
      const ce = st.gen ? SG.Gear.canEquip(st.gen, u) : { ok: true };
      tile(grid, r.id, ce.ok ? '' : '<span class="sg-bad">' + esc(ce.why || '') + '</span>', st.sel && st.sel.uid === u, () => { st.sel = { kind: 'inst', uid: u, id: r.id }; st.msg = ''; render(st); }, { tag, off: !ce.ok });
    }
  }
  function renderBook(st, main) {
    const col = I().collection(st.f);
    const meter = (ic, a, b, t) => '<span class="sg-pill" data-t="' + t + '">' + pic(ic, 24) + '<b>' + a + '</b>/' + b + '</span>';
    const nb = UI().el('div', 'sg-shop-bookbar', meter('book', col.seen, col.total, '见过') + meter('trophy', col.owned, col.total, '得过') + meter('prestige', '+' + col.fame, I().CFG.collection.fameMax, '集齐一种文化的凡品与良品，君主人望 +1'));
    nb.querySelectorAll('.sg-pill').forEach(p => UI().tip(p, () => p.dataset.t));
    main.appendChild(nb);
    const book = UI().el('div', 'sg-shop-book');
    main.appendChild(book);
    for (const p of col.pages) {
      const sec = UI().el('div', 'sg-shop-page');
      sec.innerHTML = '<h4>' + esc(p.name) + '<small>见过 ' + p.seen + ' / ' + p.total + (p.complete ? ' · 集齐' : '') + '</small></h4>';
      const pg = UI().el('div', 'sg-shop-pgrid');
      for (const x of p.items) {
        const span = UI().el('span', '', icon(x.id, 58, { unseen: !x.seen }));
        const ic = span.firstChild;
        if (x.seen && ic) { UI().tip(ic, () => tipCard(x.id, { gen: st.gen })); ic.addEventListener('click', () => { st.sel = { kind: 'book', id: x.id }; render(st); }); }
        pg.appendChild(ic || span);
      }
      sec.appendChild(pg);
      book.appendChild(sec);
    }
  }
  // 左边：选中的那件摆在台上（光随品级），下面是操作与「给谁」
  function renderSide(st, side) {
    const Iv = I(), Gv = Gr(), gen = st.gen;
    if (st.sel) {
      const id = st.sel.id, it = Iv.get(id);
      const wrap = UI().el('div', '');
      wrap.innerHTML = showcase(id, { gen, bought: st.justBought === st.sel.uid && st.sel.uid != null });
      const cardEl = wrap.firstChild;
      UI().tip(cardEl.querySelector('.sg-shop-big'), () => tipCard(id, { gen }));
      const acts = UI().el('div', 'sg-shop-actions');
      actionsFor(st, acts);
      cardEl.appendChild(acts);
      side.appendChild(cardEl);
      if (st.justBought != null && st.sel.uid === st.justBought) st.justBought = null;   // 购买的翻牌只播一次
      side.style.setProperty('--rc', rarityColor(it.rarity));
    } else side.appendChild(UI().el('div', 'sg-shop-empty', pic(TAB_ICON[st.tab], 120)));
    if (!gen) return;
    // 给谁：头像一排，点哪位就与哪位比较
    const gens = UI().el('div', 'sg-shop-gens');
    for (const x of officersOf(st)) {
      const b = UI().el('button', 'sg-crew' + (gen === x ? ' is-on' : ''), UI().frame(x, { size: 46, round: true }));
      b.type = 'button'; b.setAttribute('aria-label', x.name); b.dataset.gen = x.id;
      UI().tip(b, () => '<b>' + esc(x.name) + '</b><br>武 ' + x.war + '　智 ' + x.intel + '　政 ' + x.pol);
      b.addEventListener('click', () => { st.gen = x; UI().sfx && UI().sfx('ui-press-paper', .6); render(st); });
      gens.appendChild(b);
    }
    side.appendChild(gens);
    const sm = Gv.summary(gen), sv = Gv.slots(gen), locks = new Set(sm.locks.map(l => l.slot));
    const slots = UI().el('div', 'sg-shop-slots');
    slots.appendChild(UI().el('b', 'sg-shop-whoname', esc(gen.name)));
    const line = UI().el('span', 'sg-shop-sl');
    for (const sl of Iv.SLOTS) {
      const v = sv[sl];
      const b = UI().el('button', 'sg-shop-slot' + (st.slotFilter === sl ? ' is-sel' : '') + (locks.has(sl) ? ' is-lock' : ''));
      b.type = 'button'; b.setAttribute('aria-label', v ? Iv.displayName(v.item) : Iv.SLOT_NAME[sl]);
      b.innerHTML = v ? icon(v.id, 44) : '<span class="sg-ia is-ghost" style="--sz:44px">' + pic(SLOT_ICON[sl], 30) + '</span>';
      UI().tip(b, () => v ? tipCard(v.item) : '<b>' + Iv.SLOT_NAME[sl] + '</b>');
      b.addEventListener('click', () => {
        if (v) { st.sel = { kind: 'inst', uid: v.uid, id: v.id, equipped: true }; } else st.sel = null;
        st.slotFilter = st.slotFilter === sl ? null : sl;
        if (st.tab !== 'armoury' && !v) st.tab = 'armoury';
        render(st);
      });
      line.appendChild(b);
    }
    slots.appendChild(line);
    side.appendChild(slots);
  }
  // 台上的那件：大图、名字、几行属性、与现有的差别
  function showcase(id, opts) {
    const it = I().get(id), T = D().types[it.type] || {};
    const rq = reqText(opts.gen, it), pend = I().pendingEffects ? I().pendingEffects(it) : [];
    return '<div class="sg-shop-card r-' + it.rarity + (opts.bought ? ' is-bought' : '') + '" style="--rc:' + rarityColor(it.rarity) + '">' +
      '<div class="sg-shop-big"><i class="halo"></i><i class="floor"></i>' + icon(id, 230) + '</div>' +
      '<div class="sg-shop-cname">' + esc(I().displayName(it)) + '</div><div class="sg-shop-grade">' + gradeHtml(it) + '</div><div class="sg-shop-csub">' + esc(T.name || it.type) + '</div>' +
      '<div class="sg-shop-stats">' + statsHtml(it) + '</div>' +
      (it.ability ? '<div class="sg-shop-ability"><b>' + esc(it.ability.name) + '</b></div>' : '') +
      (opts.gen ? compareHtml(opts.gen, it) : '') +
      (rq && /sg-bad/.test(rq) ? '<div class="sg-shop-req">' + rq + '</div>' : '') +
      (pend.length ? '<div class="sg-shop-pending">注：' + esc(pend.join('、')) + (pend.length > 1 ? '这几项' : '一项') + '本版尚未接入，暂不生效。</div>' : '') + '</div>';
  }
  // 赐宝物的结果：换装的代价与赏赐所得分开写（忠诚 100 → 99（替换「青龙偃月刀」−15，赏赐 +14））
  function giftMsg(gen, r, html) {
    const e = html ? esc : (x => x);
    if (!r || !r.ok) return e(r ? r.why : '');
    let m = gen.name + '受赐「' + I().displayName(r.item) + '」，忠诚 ' + r.before + ' → ' + r.after;
    if (r.eqDelta) m += '（替换「' + (r.displaced || []).map(id => I().displayName(id)).join('、') + '」−' + Math.abs(r.eqDelta) + '，赏赐 +' + r.loy + '）';
    else if (r.loy === 0) m += '（此物赐过，不再涨忠诚）';
    return e(m) + (r.line ? (html ? '<br>' : ' ') + e(r.line) : '');
  }
  // 会顶掉名将旧物或更好的东西时先问（ITEMS §2.6；赐出的东西总是装备上）
  async function giftFlow(gen, uid) {
    const Iv = I();
    let r = Iv.gift(gen, uid);
    if (r && r.needConfirm) {
      const yes = SG.UI && SG.UI.confirm ? await SG.UI.confirm(esc(r.why) + '<br>仍要赐出吗？', '赐出', '再想想') : true;
      if (!yes) return null;
      r = Iv.gift(gen, uid, { confirm: true });
    }
    return r;
  }
  // 换上双手 / 双持 / 扇时，盾要收回府库（ITEMS §2.2「UI asks」）：返回会被卸下的盾（没有则 null）
  function shieldOff(gen, id) {
    const Iv = I(), it = Iv.get(id);
    if (!gen || !it || it.slot !== 'weapon' || Iv.styleOf(it) === 'one') return null;
    const sh = SG.Gear.item(gen, 'offhand'), u = gen.gear ? gen.gear.offhand : null;
    if (!sh || !Iv.isShield(sh) || (u != null && Iv.inst(u) && Iv.inst(u).bound)) return null;
    return sh;
  }
  async function shieldOk(gen, id) {
    const sh = shieldOff(gen, id);
    if (!sh || !SG.UI || !SG.UI.confirm) return true;
    return SG.UI.confirm('「' + esc(I().displayName(id)) + '」须双手持握，' + esc(gen.name) + '的盾「' + esc(I().displayName(sh)) + '」将收回府库。', '换上', '取消');
  }
  function actionsFor(st, acts) {
    const Iv = I(), Gv = Gr(), g = SG.G, gen = st.gen, s = st.sel, c = st.city;
    const done = (m) => { st.msg = m; render(st); };
    if (s.kind === 'stock') {
      const why = Iv.canTrade(st.f, c);
      const list = s.merch ? (c.shop.merchant ? c.shop.merchant.stock : []) : c.shop.stock;
      const e = list[s.i];
      if (!e) return;
      const price = Iv.entryPrice(c, s.merch ? Object.assign({ merchant: true }, e) : e, st.f);
      const buyAnd = async equipTo => {
        if (equipTo && !(await shieldOk(equipTo, s.id))) return;
        const r = Iv.buy(st.f, c, s.i, { merchant: !!s.merch });
        if (!r.ok) { done(r.why || '买不成。'); return; }
        playSfx('coins');
        let m = '购得「' + Iv.displayName(r.item) + '」（−' + r.price + ' 金）';
        if (equipTo) { const q = Gv.equip(equipTo, r.uid); m += q.ok ? '，' + equipTo.name + '装备上了' + (q.loyaltyDelta ? '（忠诚 ' + q.loyaltyDelta + '）' : '') : '，存入府库（' + q.why + '）'; }
        else m += '，存入府库';
        st.justBought = r.uid; st.sel = { kind: 'inst', uid: r.uid, id: r.item.id };
        if (SG.UI && SG.UI.toast) SG.UI.toast(esc(m));
        done(esc(m));
      };
      UI().button(acts, '购买 ' + coin(price), () => buyAnd(null), { primary: true, disabled: !!why });
      if (gen) UI().button(acts, '买下装备给' + esc(gen.name), () => buyAnd(gen), { disabled: !!why || !Gv.canEquipItem(gen, s.id).ok });
      return;
    }
    if (s.kind === 'inst') {
      const r = Iv.inst(s.uid);
      if (!r) return;
      const holder = Iv.genOf(s.uid);
      if (holder && gen && holder === gen) {
        UI().button(acts, '卸下', () => { const q = Gv.unequip(gen, Iv.get(r.id).slot); done(q.ok ? '已卸下' + (q.loyaltyDelta ? '（忠诚 ' + q.loyaltyDelta + '）' : '') : q.why); }, { disabled: r.bound });
        return;
      }
      if (gen) {
        const ce = Gv.canEquip(gen, s.uid);
        UI().button(acts, '装备给' + esc(gen.name), async () => {
          if (!(await shieldOk(gen, r.id))) return;
          const q = Gv.equip(gen, s.uid); playSfx('equip');
          done(q.ok ? esc(gen.name + '装备上了「' + Iv.displayName(Iv.get(r.id)) + '」' + (q.loyaltyDelta ? '（忠诚 ' + q.loyaltyDelta + '）' : '')) : esc(q.why));
        }, { primary: true, disabled: !ce.ok });
        if (!g.isRuler(gen)) UI().button(acts, r.gifted == null ? '赐给' + esc(gen.name) : '赐给' + esc(gen.name) + '（已赐过）', async () => {
          const q = await giftFlow(gen, s.uid);
          if (q) done(giftMsg(gen, q, true));
        }, { disabled: !ce.ok });
      }
      if (!holder) {
        const ok = Iv.sellable(r.id, s.uid).ok && c && c.owner === st.f;
        UI().button(acts, '变卖 ' + (ok ? coin(Iv.sellPrice(s.uid, c)) : ''), async () => {
          const it = Iv.get(r.id);
          if (Iv.tier(it) >= 1 && SG.UI && SG.UI.confirm && !(await SG.UI.confirm('变卖「' + esc(Iv.displayName(it)) + '」，得 ' + Iv.sellPrice(s.uid, c) + ' 金？'))) return;
          const q = Iv.sell(st.f, s.uid, c);
          st.sel = null;
          done(q.ok ? '卖得 ' + q.gold + ' 金' : q.why);
        }, { disabled: !ok });
      }
    }
  }
  // 音效：SG.Audio.play（coin / hit）；ITEMS 的 item-* 音效登记之后（AUDIO 工作流）换成各自的
  function playSfx(kind) { const A = SG.Audio; try { if (A && typeof A.play === 'function') A.play(kind === 'coins' ? 'coin' : 'hit', 0.6); } catch (e) { /* 无音效 */ } }

  ShopScreen.open = function (opts) {
    opts = opts || {};
    const g = SG.G;
    if (!g || !SG.Items || !SG.Items.enabled || !g.items) { if (SG.UI && SG.UI.toast) SG.UI.toast('装备系统未开启。'); return Promise.resolve(); }
    injectCss();
    if (ShopScreen.current) ShopScreen.close();
    const m = UI().openModal('sg-shop', { width: 1280 });
    const st = { city: opts.city || null, f: opts.f !== undefined ? opts.f : g.player, gen: opts.gen || null, tab: opts.tab || (opts.city ? 'buy' : 'armoury'), sel: null, msg: '', slotFilter: null, el: m.panel, modal: m };
    ShopScreen.current = st;
    m.onKey = k => { if (k === 'Escape') { ShopScreen.close(); return true; } return false; };
    render(st);
    return new Promise(res => { st.resolve = res; });
  };
  ShopScreen.close = function () {
    const st = ShopScreen.current;
    if (!st) return;
    ShopScreen.current = null;
    st.modal.close();
    if (st.resolve) st.resolve();
  };
  ShopScreen.refresh = function () { if (ShopScreen.current) render(ShopScreen.current); };
  ShopScreen.armoury = function (opts) { opts = opts || {}; return ShopScreen.open({ f: opts.f, gen: opts.gen, tab: 'armoury', city: opts.city || null }); };
  // 赏赐「赐宝物」：从府库挑一件
  ShopScreen.gift = async function (gen) {
    const Iv = I(), g = SG.G;
    if (!gen || !Iv || !Iv.enabled) return null;
    const list = Iv.armoury(gen.faction).filter(u => SG.Gear.canEquip(gen, u).ok);
    if (!list.length) { if (SG.UI.notice) await SG.UI.notice('赐宝物', '府库里没有' + esc(gen.name) + '能用的装备。'); return null; }
    // 每件写明会替换掉什么（赐 = 给他装上；替换名将旧物要扣忠诚，ITEMS §2.6），空位或估值更高的排在前面
    const rows = list.map(u => {
      const r = Iv.inst(u), it = Iv.get(r.id), cur = SG.Gear.item(gen, it.slot), curU = gen.gear ? gen.gear[it.slot] : null;
      const tc = curU != null && Iv.takeCost ? Iv.takeCost(gen, curU, u) : { cost: 0 };
      const d = Iv.score(gen, it.id) - (cur ? Iv.score(gen, cur.id) : 0);
      const rep = cur ? ' · <span class="' + (tc.cost ? 'sg-bad' : 'sg-muted') + '">替换「' + esc(Iv.displayName(cur)) + '」' + (tc.cost ? '（忠诚 −' + tc.cost + '）' : '') + '</span>' : ' · <span class="sg-good">空位</span>';
      return { u, r, it, d: d - (tc.cost || 0) * 2 + (cur ? 0 : 5), rep };
    }).sort((a, b) => b.d - a.d);
    list.length = 0; for (const x of rows) list.push(x.u);
    const items = rows.map(({ r, it, rep }) => SG.UI.item(icon(r.id, 28) + ' <span style="color:' + rarityColor(it.rarity) + '">' + esc(Iv.displayName(it)) + '</span>', r.gifted != null ? '<span class="sg-muted">已赐过</span>' : '', true, esc(statsText(it)) + rep));
    injectCss();
    const k = await SG.UI.choose('赐给' + gen.name + '哪一件？', items, '每件实物只涨一次忠诚；收回时扣回同样多。', 720);
    if (k < 0) return null;
    const r = await giftFlow(gen, list[k]);
    if (!r) return null;
    if (SG.UI.notice) await SG.UI.notice('赐宝物', giftMsg(gen, r, true));
    return r;
  };
  // 神品 / 天宝的揭示（ITEMS §5.5；占位：墨晕 + 图标 + 朱印）
  ShopScreen.reveal = function (rv) {
    injectCss();
    const it = I().get(rv.id);
    if (!it || typeof document === 'undefined') return Promise.resolve();
    const R = D().rarities[it.rarity];
    const root = document.createElement('div');
    const tier = I().tier(it.id), who = rv.who >= 0 && SG.G ? SG.G.generals[rv.who] : null, at = rv.at >= 0 && SG.G ? SG.G.cities[rv.at] : null, snd = (n, v) => { try { SG.UI.sfx(n, v); } catch (e) { /* 无声 */ } };
    root.className = 'sg-shop-reveal' + (tier >= 3 ? ' is-grand' : '') + (tier >= 4 ? ' is-legend' : '');
    root.style.setProperty('--rc', rarityColor(it.rarity));
    let em = ''; if (tier >= 3 && !reduced()) for (let i = 0; i < (tier >= 4 ? 34 : 20); i++) em += '<i class="sg-shop-em" style="--x:' + Math.round((Math.random() - .5) * 46) + 'vw;--s:' + (3 + Math.random() * 6).toFixed(1) + 'px;--d:' + (2.6 + Math.random() * 2.6).toFixed(1) + 's;--w:' + (Math.random() * 2.4).toFixed(1) + 's"></i>';
    root.innerHTML = em + '<div class="sg-shop-rpic">' + icon(it.id, tier >= 4 ? 250 : tier >= 3 ? 210 : 150) + '</div><div class="sg-shop-rname">' + esc(I().displayName(it)) + '</div>' +
      '<div class="sg-shop-rline">' + (it.ability ? '<b>' + esc(it.ability.name) + '</b><span>' + esc(it.ability.desc) + '</span>' : '<b>' + esc(statsText(it)) + '</b>') + (I().pendingEffects && I().pendingEffects(it).length ? '<span class="sg-muted">（部分暂未生效）</span>' : '') + '</div>' +
      (who && at ? '<div class="sg-shop-rwho">' + SG.UI.frame(who, { size: 56, round: true }) + '<span>' + esc(`${who.name}在${at.name}寻得`) + '</span></div>' : rv.from ? '<div class="sg-shop-rline sg-muted">' + esc(rv.from) + (rv.how === 'hidden' ? '寻得' : rv.how === 'executed' || rv.how === 'slain' ? '处得来' : '') + '</div>' : '') +
      '<div class="sg-shop-rstamp">' + esc(R.alias) + '</div>';
    const host = (SG.UI && SG.UI.layer && SG.UI.layer('modals')) || document.body;
    host.appendChild(root);
    if (tier >= 3) { snd('item-bell', .9); setTimeout(() => snd(tier >= 4 ? 'win' : 'fx-great', .9), 450); } else snd('fx-good', .7);
    return new Promise(res => {
      const done = () => { root.removeEventListener('pointerdown', done); window.removeEventListener('keydown', key, true); if (root.parentNode) root.parentNode.removeChild(root); res(); };
      const key = e => { e.preventDefault(); done(); };
      setTimeout(() => { root.addEventListener('pointerdown', done); window.addEventListener('keydown', key, true); }, reduced() ? 0 : 400);
      setTimeout(done, tier >= 3 ? 9000 : 6000);
    });
  };
  ShopScreen.icon = icon;
  ShopScreen.card = card;
  ShopScreen.statsText = statsText; ShopScreen.statList = statList; ShopScreen.amount = amount; ShopScreen.gradeHtml = gradeHtml;
  ShopScreen.tipCard = tipCard;
  ShopScreen.giftMsg = giftMsg;      // 测试与人物菜单用：赐宝物结果的文字（换装代价与赏赐所得分开）
  ShopScreen.shieldOff = shieldOff;  // 换上双手兵器会卸下的盾（没有则 null）
  ShopScreen.TYPE_GLYPH = TYPE_GLYPH;
  SG.ShopScreen = ShopScreen;

  // Gear.canEquipItem：按物品编号判断（买下之前就能告诉玩家能不能装备）
  if (SG.Gear && !SG.Gear.canEquipItem) {
    SG.Gear.canEquipItem = function (gen, id) {
      const it = SG.Items.get(id); if (!it) return { ok: false, why: '无此物' };
      const r = it.req || {};
      for (const k of ['war', 'intel', 'pol']) if (r[k] && (gen[k] | 0) < r[k] && r.below !== 'half') return { ok: false, why: '需' + { war: '武力', intel: '智力', pol: '政治' }[k] + ' ' + r[k] };
      const w = SG.Gear.item(gen, 'weapon');
      if (SG.Items.isShield(it) && SG.Items.styleOf(w) !== 'one') return { ok: false, why: '盾须配单手兵器' };
      const cur = gen.gear && gen.gear[it.slot] != null ? SG.Items.inst(gen.gear[it.slot]) : null;
      if (cur && cur.bound) return { ok: false, why: '此位已有专属兵器' };
      return { ok: true };
    };
  }
})();
