'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 第四版 · 非战斗玩法的画面（ENGAGEMENT.md §5–§16、§21；规则全在 js/engage.js，本文件只有 DOM）
   用现有的 SG.UI 部件（window / button / tabs / slider / frame / toast）与「漆 · 纸 · 铜 · 灯」的画法；样式由本文件注入
   （<style id="sg-engage-style">，类名前缀 .sg-eng-；矮屏 = html.sg-short）。事件的小画（33 个事件 + 节庆 / 文会 / 来使）
   是登记在 SG.UIIcons 里的图标数据（组 'event'，id = 'ev-' + 目录里的 icon 名）加一幅按类别着色的水墨小景。

   月初（strategy-screen.js 在本月消息、晋位仪式之后调用）
     SG.EngageScreen.monthStart(ss?, opts?) → Promise     功业朱印 → 胜利 → 本月的卡（≤ 1 随机 + ≤ 1 定期）；opts.first = 开局 / 读档
     SG.EngageScreen.card(card) → Promise<结果 | null>      一张卡：小画、文案、2–3 个选项（花费 · 预报 · 成算环）、结果；× / Esc = 免费的安全项
   指令（登记在 SG.StrategyScreen.extraCmds；各耗 1 枚令牌，成功才扣）
     SG.EngageScreen.build(c, ss?) · caravan(c, ss?) · explore(c, ss?) → Promise<是否下达>
     SG.EngageScreen.diplomacy(opts?) → Promise             外交：邦交表 + 赠礼 · 结盟 · 联姻 · 通商 · 纳贡 · 索贡 · 停战
       opts：{ target: 势力, city: 出使的城, ss }；每个动作 1 枚令牌 + 一名使者，成算与花费都写在钮上
   总览（不耗令牌）
     SG.EngageScreen.missions() → Promise                   国策：朝议（可受命）、进行中（进度 · 期限 · 报酬）
     SG.EngageScreen.hall(tab?, opts?) → Promise            功业 · 天下榜 · 年鉴 · 图鉴 · 胜利之路（tab：feats board review codex victory）
       opts.fromTitle：标题画面（没有局面）时只有「功业」的跨局勋章与说明
     SG.EngageScreen.overview(tab?) → Promise               营建总览 · 商队 · 探索（tab：projects caravans expeditions）
     SG.EngageScreen.touhu(opts?) → Promise<0–9>            投壶     SG.EngageScreen.debate(me, rival) → Promise<加分>   论辩
     SG.EngageScreen.victory(kind) → Promise                王道 · 天命 · 万国来朝的画面
   外壳用的小件
     SG.EngageScreen.ledgerLine(c) → HTML                    城池面板的「营建中」一行（js/shell.js _ledger）
     SG.EngageScreen.festivalThing(g) → [月, 名字, 图标] | null   年历签的节庆（js/shell.js _nextThing）
     SG.EngageScreen.diplomacyOn() → bool                    外交新约是否开启（js/strategy-screen.js cmdDiplomacy）
     SG.EngageScreen.dossier() → { 名字: [状态, 打开] }      菜单「卷宗」的几格（js/menu-screen.js）
     SG.EngageScreen.medals() → [{ id, name, at }]           跨局勋章（localStorage 'sanguozhi2_feats_v4'）
     SG.EngageScreen.preview(view, opts?) → Promise<bool>    测试页 / 版式检查：用当前局面（必要时补上样例）打开某个画面
       view：card card-result festival wenhui demand build caravan explore missions diplomacy bonds feats board review codex
             victory-path victory touhu debate overview
   人物菜单的「关系」页：SG.CharacterScreen.registerTab('bonds', …)（ENGAGEMENT §11.4）
   载入：ui.js、engage.js 之后，strategy-screen.js 之前（INTEGRATION §11）；挂接在 DOMContentLoaded 之后做（那时 StrategyScreen / Shell 都在）。
   ========================================================================== */
(function () {
  const SG = window.SG;
  const esc = s => (SG.esc ? SG.esc(s) : String(s));
  // 印章小字：名字的第一个字；英文界面取译名的首字母
  const glyph = name => { name = String(name || ''); if (SG.I18n && SG.I18n.isEn && SG.I18n.isEn()) { const e = SG.I18n.tr(name).replace(/^[^A-Za-z0-9]+/, ''); if (e && !/[㐀-鿿]/.test(e[0])) return e[0].toUpperCase(); } return name.charAt(0); };
  const G = () => SG.G, E = () => SG.Engage, UI = () => SG.UI, D = () => SG.EngageData;
  const live = () => { const g = G(); return !!(E() && E().enabled !== false && g && g.engage && g.player >= 0 && g.playerFaction); };
  const isShort = () => document.documentElement.classList.contains('sg-short');
  const icon = (id, size, opts) => { try { return SG.UIIcons.svg(id, size || 24, opts); } catch (e) { return ''; } };
  const frame = (x, size, opts) => { try { return UI().frame(x, Object.assign({ size: size || 40 }, opts || {})); } catch (e) { return ''; } };
  const n0 = v => Math.round(v || 0).toLocaleString('en-US');
  const sgn = v => (v > 0 ? '+' : v < 0 ? '−' : '±') + n0(Math.abs(v));
  const pc = v => Math.round((v || 0) * 100) + '%';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function h(tag, cls, html, parent) { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined && html !== null) e.innerHTML = html; if (parent) parent.appendChild(e); return e; }
  const ymOf = mi => ({ y: Math.floor((mi - 1) / 12), m: (mi - 1) % 12 + 1 });
  const ymText = mi => { const t = ymOf(mi); return t.y + '年' + t.m + '月'; };
  const MONTH_ZH = ['', '正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '腊月'];
  const gen = id => (typeof id === 'number' && id >= 0 && G().generals[id]) || null;
  const fac = id => (typeof id === 'number' && id >= 0 && G().factions[id]) || null;
  const cityOf = id => (typeof id === 'number' && id >= 0 && G().cities[id]) || null;
  const sfx = (name, vol) => { try { UI().sfx(name, vol); } catch (e) { /* 无音频 */ } };
  const reduced = () => !!(SG.Motion && (SG.Motion.reduced || SG.Motion.level === 'off'));
  const facName = f => { const F = fac(f); return F ? F.name : '—'; };
  const flag = f => { const F = fac(f); return F ? UI().flag(F) : ''; };
  // 画面自己记的东西（已看过的胜利、见过的人与城）：存在 G.engage.ui 里，随存档走；规则不读它
  function uiState() { const s = G().engage; if (!s.ui || typeof s.ui !== 'object') s.ui = {}; const u = s.ui; u.vic = u.vic || {}; u.met = u.met || []; u.held = u.held || []; return u; }

  // ================================================================ 样式 ==
  const CSS = [];
  CSS.push(`
/* ---- 通用：列表行、详情栏、数据小块 ---- */
.sg-eng .sg-page { display: flex; flex-direction: column; gap: 10px; }
.sg-eng-cols { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1.12fr) minmax(0, 1fr); gap: 12px; }
.sg-eng-list { min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 6px; padding: 2px 4px 4px 2px; scrollbar-width: thin; scrollbar-color: rgba(110, 93, 83, .5) transparent; }
.sg-eng-detail { min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: 6px;
  background: rgba(14, 35, 32, .9); box-shadow: inset 0 0 0 1.5px rgba(124, 116, 80, .36); scrollbar-width: thin; }
.sg-eng-row { flex: none; position: relative; display: flex; align-items: center; gap: 10px; min-height: 54px; padding: 6px 10px; border: 0; border-radius: 6px; cursor: pointer; text-align: left; font: inherit; color: var(--ink);
  background: rgba(14, 35, 32, .9); box-shadow: inset 0 0 0 1.5px rgba(124, 116, 80, .36), 0 2px 0 rgba(14, 47, 45, .2); transition: transform var(--t-quick) var(--e-out), box-shadow var(--t-quick); }
@media (hover: hover) { .sg-eng-row:hover { transform: translateX(2px); } }
.sg-eng-row:focus-visible { outline: 2px solid var(--zhu); outline-offset: 1px; }
.sg-eng-row.is-sel { background: rgba(15, 39, 36, .96); box-shadow: inset 0 0 0 2px var(--zhu), 0 2px 0 rgba(14, 47, 45, .3); }
.sg-eng-row.is-off > :not(.sg-eng-row-right) { opacity: .6; }
.sg-eng-row.is-static { cursor: default; }
.sg-eng-row.is-static:hover { transform: none; }
.sg-eng-glyph { flex: none; width: 40px; height: 40px; border-radius: 8px; display: grid; place-items: center; font-family: var(--f-display); font-size: 1.3rem; line-height: 1; color: #fff3e2;
  background: var(--gc, var(--ochre)); border: 1.5px solid var(--jd-rim); box-shadow: inset 0 -3px 0 rgba(0, 0, 0, .22), inset 0 1px 0 rgba(255, 255, 255, .25); text-shadow: 0 1px 0 rgba(0, 0, 0, .35); }
.sg-eng-glyph.is-done { background: var(--jade); }
.sg-eng-glyph.is-lock { background: #29706b; }
.sg-eng-glyph .ico { width: 28px; height: 28px; }
.sg-eng-row-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.sg-eng-row-main > b { font-family: var(--f-display); font-size: 1.1rem; font-weight: 400; letter-spacing: .04em; line-height: 1.25; }
.sg-eng-row-main > small, .sg-eng-sub { font-size: max(var(--fs-min), .8rem); color: var(--ink-3); line-height: 1.35; }
.sg-eng-row-right { flex: none; display: flex; flex-direction: column; align-items: flex-end; gap: 1px; font-size: max(var(--fs-min), .85rem); color: var(--ink-2); white-space: nowrap; }
.sg-eng-row-right b { font-family: var(--f-num); font-size: 1.05rem; font-variant-numeric: tabular-nums; }
.sg-eng-num { font-family: var(--f-num); font-variant-numeric: tabular-nums; }
.sg-eng-good { color: var(--good); } .sg-eng-bad { color: var(--bad); } .sg-eng-mut { color: var(--ink-3); }
.sg-eng-chips { display: flex; flex-wrap: wrap; gap: 5px 6px; align-items: center; }
.sg-eng-chip { display: inline-flex; align-items: center; gap: 4px; padding: 1px 8px; border-radius: 99px; font-size: max(var(--fs-min), .82rem); line-height: 1.5; background: rgba(150, 180, 160, .048); color: var(--ink-2); white-space: nowrap; }
.sg-eng-chip.is-cost { background: rgba(178, 59, 42, .13); color: var(--zhu-lo); }
.sg-eng-chip.is-gain { background: rgba(46, 110, 58, .15); color: var(--good); }
.sg-eng-chip.is-gold { background: rgba(232, 181, 74, .3); color: #e9c17c; }
.sg-eng-chip .ico { width: 16px; height: 16px; flex: none; }
.sg-eng-chip b { font-family: var(--f-num); font-variant-numeric: tabular-nums; font-weight: 600; }
.sg-eng-h { display: flex; align-items: baseline; gap: 8px; font-family: var(--f-display); font-size: 1.3rem; letter-spacing: .05em; line-height: 1.25; }
.sg-eng-h small { font-family: var(--f-body); font-size: max(var(--fs-min), .8rem); color: var(--ink-3); letter-spacing: 0; }
.sg-eng-p { font-size: max(var(--fs-min), .92rem); line-height: 1.55; color: var(--ink-2); }
.sg-eng-kv { display: grid; grid-template-columns: auto 1fr; gap: 3px 12px; font-size: max(var(--fs-min), .9rem); line-height: 1.45; }
.sg-eng-kv > i { font-style: normal; color: var(--ink-3); white-space: nowrap; }
.sg-eng-kv > span { min-width: 0; }
.sg-eng-acts { margin-top: auto; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: flex-end; padding-top: 4px; }
.sg-eng-acts .sg-btn { min-height: 44px; }
/* 详情栏内容长过一屏时（手机），落款的按钮钉在栏底，不必先滚到底 */
.sg-eng-detail > .sg-eng-acts { position: sticky; bottom: -10px; z-index: 2; margin-bottom: -10px; padding: 8px 0 10px; background: linear-gradient(180deg, rgba(150, 190, 170, 0), rgba(16, 42, 39, .97) 7px); }
.sg-eng-why { flex: 1; min-width: 8em; font-size: max(var(--fs-min), .85rem); color: var(--bad); }
.sg-eng-strip { flex: none; display: flex; align-items: center; gap: 10px; padding: 6px 12px; border-radius: 6px; background: rgba(150, 180, 160, .036); box-shadow: inset 0 0 0 1px rgba(124, 116, 80, .288); font-size: max(var(--fs-min), .9rem); min-height: 44px; }
.sg-eng-strip > b { font-family: var(--f-display); font-weight: 400; font-size: 1.08rem; white-space: nowrap; }
.sg-eng-strip .sg-bbar { flex: 1; min-width: 60px; width: auto; height: 8px; }
.sg-eng-strip .sg-eng-sub { white-space: nowrap; }
.sg-eng-bar { position: relative; display: block; height: 8px; border-radius: 99px; background: rgba(150, 180, 160, .084); overflow: hidden; }
.sg-eng-bar > i { position: absolute; left: 0; top: 0; bottom: 0; width: calc(var(--v, 0) * 100%); border-radius: 99px; background: var(--c, var(--jade)); }
.sg-eng-empty { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 1.4rem 1rem; text-align: center; font-family: var(--f-display); font-size: 1.1rem; color: var(--ink-3); }
.sg-eng-empty small { font-family: var(--f-body); font-size: max(var(--fs-min), .85rem); max-width: 30em; line-height: 1.5; }
.sg-eng-pick { display: flex; flex-wrap: wrap; gap: 6px; }
.sg-eng-pick .sg-eng-who { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 2px 10px 2px 3px; border: 0; border-radius: 22px; cursor: pointer; font: inherit; color: var(--ink);
  background: rgba(14, 35, 32, .9); box-shadow: inset 0 0 0 1.5px rgba(124, 116, 80, .396); }
.sg-eng-pick .sg-eng-who.is-on { background: #102926; box-shadow: inset 0 0 0 2px var(--zhu); }
.sg-eng-pick .sg-eng-who.is-off { opacity: .5; cursor: not-allowed; }
.sg-eng-who small { font-size: max(var(--fs-min), .78rem); color: var(--ink-3); }
.sg-eng-who b { font-weight: 600; font-size: max(var(--fs-min), .92rem); }
.sg-eng-tag { display: inline-block; padding: 0 5px; border-radius: 4px; font-family: var(--f-display); font-size: max(var(--fs-min), .78rem); line-height: 1.45; color: #fff3e2; background: var(--tc, var(--zhu)); border: 1px solid var(--jd-rim); vertical-align: .08em; white-space: nowrap; }
.sg-eng-seals { display: inline-flex; gap: 3px; }
.sg-eng-pseal { display: inline-grid; place-items: center; width: 22px; height: 22px; border-radius: 4px; font-family: var(--f-display); font-size: max(var(--fs-min), .8rem); line-height: 1; color: #fff3e2; background: var(--tc, var(--zhu)); border: 1.5px solid var(--jd-rim); }
html.sg-short .sg-eng .sg-page { gap: 6px; }
html.sg-short .sg-eng-cols { gap: 8px; }
html.sg-short .sg-eng-row { min-height: 48px; padding: 4px 8px; gap: 8px; }
html.sg-short .sg-eng-glyph { width: 36px; height: 36px; font-size: 1.2rem; }
html.sg-short .sg-eng-detail { padding: 6px 8px; gap: 5px; }
html.sg-short .sg-eng-detail > .sg-eng-acts { bottom: -6px; margin-bottom: -6px; padding: 7px 0 6px; }
html.sg-short .sg-eng-h { font-size: 1.15rem; }
html.sg-short .sg-eng-strip { padding: 3px 8px; }
`);
  function ensureCss() {
    if (typeof document === 'undefined' || document.getElementById('sg-engage-style')) return;
    const st = document.createElement('style');
    st.id = 'sg-engage-style';
    st.textContent = CSS.join('\n');
    document.head.appendChild(st);
  }

  // ================================================================ 小画：事件图标（数据）与水墨小景 ==
  // 图元与 js/ui-icons.js 相同：64 × 64、墨线 2.5、平涂。id = 'ev-' + 目录里的 icon 名。
  const INK = 'ink';
  const EV_ICONS = {
    'wave-breach': { n: '水灾', a: 'indigo', p: [['rect', 5, 16, 16, 26, 2, 'wood', INK, 2.5], ['rect', 43, 18, 16, 24, 2, 'woodHi', INK, 2.5], ['path', 'M21 24 Q32 30 43 24 V44 H21Z', 'sky', INK, 2.5],
      ['path', 'M2 42 Q10 34 18 42 T34 42 T50 42 T62 42 V60 H2Z', 'indigoHi', INK, 2.5], ['path', 'M6 52 Q12 47 18 52 T30 52 M36 53 Q42 48 48 53 T58 52', null, 'paper', 2]] },
    'cracked-sun': { n: '旱灾', a: 'ember', p: [['circle', 32, 22, 12, 'amber', INK, 2.5], ['path', 'M32 3 V7 M13 22 H9 M55 22 H51 M18 8 L21 11 M46 8 L43 11', null, INK, 2.5],
      ['path', 'M3 44 H61 V60 H3Z', 'ochreHi', INK, 2.5], ['path', 'M14 44 L20 51 L15 60 M33 44 L29 52 L37 60 M50 44 L46 53 L52 60 M20 51 L28 52', null, INK, 2]] },
    'locust-cloud': { n: '蝗灾', a: 'ochre', p: [['path', 'M18 60 V30', null, INK, 3], ['ellipse', 18, 24, 4, 8, 'gold', INK, 2], ['ellipse', 11, 32, 3.5, 7, 'goldHi', INK, 2, { t: 'rotate(-25 11 32)' }], ['ellipse', 25, 32, 3.5, 7, 'goldHi', INK, 2],
      ['path', 'M34 16 l5 4 l5 -4 M46 28 l5 4 l5 -4 M30 34 l5 4 l5 -4 M50 10 l4 3 l4 -3 M40 44 l5 4 l5 -4', null, INK, 2.5], ['circle', 39, 21, 2.2, 'green', INK, 1.2], ['circle', 51, 33, 2.2, 'green', INK, 1.2], ['circle', 35, 39, 2.2, 'green', INK, 1.2], ['circle', 45, 49, 2.2, 'green', INK, 1.2]] },
    miasma: { n: '疫病', a: 'plum', p: [['path', 'M10 34 Q6 22 18 20 Q22 8 34 14 Q46 6 50 20 Q62 24 54 36 Q46 44 34 38 Q22 46 10 34Z', 'plumHi', INK, 2.5], ['path', 'M20 28 Q26 22 32 28 Q38 34 44 26', null, 'plum', 2.5],
      ['path', 'M20 60 V50 L32 42 L44 50 V60Z', 'cream', INK, 2.5], ['path', 'M29 60 V53 H35 V60', 'lq', INK, 1.5]] },
    'split-ground': { n: '地震', a: 'bronze', p: [['path', 'M3 38 H28 L23 46 L30 52 L25 60 H3Z', 'ochre', INK, 2.5], ['path', 'M36 38 H61 V60 H31 L36 52 L29 46Z', 'ochreHi', INK, 2.5],
      ['g', null, [['path', 'M38 38 V26 L47 19 L56 26 V38Z', 'cream', INK, 2.5], ['path', 'M35 27 L47 17 L59 27', null, INK, 3], ['path', 'M35 27 L47 17 L59 27', null, 'tile', 1.5]], { t: 'rotate(-10 47 30)' }], ['path', 'M12 28 L8 20 M20 26 L20 16', null, INK, 2]] },
    'golden-sheaf': { n: '丰收', a: 'gold', p: [['path', 'M21 60 L28 30 Q32 25 36 30 L43 60Z', 'ochre', INK, 2.5], ['path', 'M31 30 Q20 15 11 18 Q15 29 29 33Z', 'goldHi', INK, 2], ['path', 'M33 30 Q44 15 53 18 Q49 29 35 33Z', 'goldHi', INK, 2],
      ['path', 'M32 30 Q28 13 32 4 Q37 14 33 30Z', 'gold', INK, 2], ['path', 'M24 46 H40', null, 'zhu', 4.5], ['path', 'M24 46 H40', null, INK, 1]] },
    'snow-skull': { n: '白灾', a: 'tile', p: [['path', 'M10 56 V42 Q32 20 54 42 V56Z', 'cream', INK, 2.5], ['path', 'M27 56 V46 Q32 42 37 46 V56', 'woodLo', INK, 2], ['path', 'M10 42 Q32 34 54 42', null, 'zhu', 2.5], ['path', 'M2 58 Q16 52 32 57 Q48 52 62 58', null, 'steelHi', 4],
      ['path', 'M14 8 v10 M9 13 h10 M10.5 9.5 l7 7 M17.5 9.5 l-7 7 M48 6 v8 M44 10 h8 M45 7 l6 6 M51 7 l-6 6 M32 4 v6 M29 7 h6', null, 'tile', 2]] },
    nilometer: { n: '水位', a: 'teal', p: [['rect', 26, 6, 12, 44, 2, 'cream', INK, 2.5], ['path', 'M26 14 H32 M26 22 H34 M26 30 H32 M26 38 H34', null, INK, 2], ['path', 'M22 6 H42', null, INK, 4], ['circle', 52, 14, 6, 'amber', INK, 2],
      ['path', 'M2 46 Q10 40 18 46 T34 46 T50 46 T62 46 V60 H2Z', 'teal', INK, 2.5], ['path', 'M8 54 Q14 50 20 54 M40 54 Q46 50 52 54', null, 'paper', 2]] },
    snowflake: { n: '瑞雪', a: 'tile', p: [['path', 'M32 6 V58 M9.5 19 L54.5 45 M9.5 45 L54.5 19', null, INK, 5], ['path', 'M32 6 V58 M9.5 19 L54.5 45 M9.5 45 L54.5 19', null, 'steelHi', 2.4],
      ['path', 'M26 12 L32 18 L38 12 M26 52 L32 46 L38 52 M12 27 L20 25 L18 17 M52 37 L44 39 L46 47 M12 37 L20 39 L18 47 M52 27 L44 25 L46 17', null, 'tile', 2.5], ['circle', 32, 32, 4, 'sky', INK, 2]] },
    'masked-blade': { n: '盗匪', a: 'lq', p: [['path', 'M10 50 Q30 40 50 8 L55 13 Q40 46 16 57Z', 'steelHi', INK, 2.5], ['path', 'M7 48 L19 60', null, INK, 6], ['path', 'M7 48 L19 60', null, 'wood', 3],
      ['path', 'M30 40 Q44 33 60 40 Q58 54 45 54 Q32 54 30 40Z', 'lq', INK, 2.5], ['ellipse', 40, 45, 3.4, 2.2, 'paper', INK, 1.2], ['ellipse', 51, 45, 3.4, 2.2, 'paper', INK, 1.2]] },
    'bundle-road': { n: '流民', a: 'bronze', p: [['path', 'M2 58 Q32 42 62 52', null, INK, 9], ['path', 'M2 58 Q32 42 62 52', null, 'ochreHi', 6], ['path', 'M20 26 L46 14', null, INK, 5], ['path', 'M20 26 L46 14', null, 'woodHi', 2.4],
      ['circle', 47, 13, 7.5, 'indigoHi', INK, 2.5], ['circle', 26, 21, 5.5, 'cream', INK, 2.5], ['path', 'M21 28 Q18 40 22 50 H32 Q35 38 31 28Z', 'bronze', INK, 2.5], ['path', 'M24 50 L21 58 M30 50 L34 57', null, INK, 3]] },
    'two-seals': { n: '豪族', a: 'zhu', p: [['rect', 6, 32, 22, 16, 3, 'zhu', INK, 2.5], ['path', 'M10 32 Q10 18 17 18 Q24 18 24 32Z', 'zhuHi', INK, 2.5], ['rect', 36, 32, 22, 16, 3, 'teal', INK, 2.5], ['path', 'M40 32 Q40 18 47 18 Q54 18 54 32Z', '#6cc5bf', INK, 2.5],
      ['path', 'M6 54 H28 M36 54 H58', null, INK, 3], ['path', 'M30 10 L34 14 M34 10 L30 14', null, INK, 2]] },
    'raised-spears': { n: '义勇', a: 'zhu', p: [['path', 'M14 60 L20 14 M32 60 V10 M50 60 L44 14', null, INK, 5], ['path', 'M14 60 L20 14 M32 60 V10 M50 60 L44 14', null, 'woodHi', 2.2],
      ['path', 'M20 14 L16 6 L24 5Z M32 10 L28 2 L36 2Z M44 14 L40 5 L48 6Z', 'steelHi', INK, 2], ['circle', 19.5, 18, 3.4, 'zhu', INK, 1.5], ['circle', 32, 14, 3.4, 'zhu', INK, 1.5], ['circle', 44.5, 18, 3.4, 'zhu', INK, 1.5],
      ['path', 'M32 22 Q46 20 54 28 Q46 32 50 40 Q40 36 32 38Z', 'zhuHi', INK, 2.5]] },
    'roof-flame': { n: '火灾', a: 'ember', p: [['rect', 13, 44, 38, 16, 0, 'cream', INK, 2.5], ['path', 'M5 46 L32 28 L59 46Z', 'tile', INK, 2.5], ['path', 'M27 60 V51 H37 V60', 'woodLo', INK, 2],
      ['path', 'M32 3 Q43 13 39 22 Q46 20 46 29 Q46 39 32 39 Q18 39 18 29 Q18 21 25 23 Q21 12 32 3Z', 'ember', INK, 2.5], ['path', 'M32 17 Q38 24 35 30 Q36 35 32 35 Q27 35 28 29 Q28 24 32 17Z', 'goldHi', INK, 1.5]] },
    'singing-scroll': { n: '颂声', a: 'jade', p: [['rect', 12, 24, 40, 26, 2, 'paper', INK, 2.5], ['ellipse', 12, 37, 4.5, 14, 'woodHi', INK, 2.5], ['ellipse', 52, 37, 4.5, 14, 'wood', INK, 2.5], ['path', 'M21 31 V43 M28 31 V43 M35 31 V43 M42 31 V40', null, INK, 1.8],
      ['path', 'M16 14 q5 -8 10 0 q5 8 10 0 q5 -8 10 0', null, 'zhu', 3], ['circle', 50, 10, 2.5, 'jade', INK, 1.2]] },
    'staff-gourd': { n: '高士', a: 'jade', p: [['path', 'M22 62 L29 6', null, INK, 6], ['path', 'M22 62 L29 6', null, 'woodHi', 3], ['path', 'M29 6 Q41 0 44 11', null, INK, 3], ['path', 'M44 11 V16', null, 'zhu', 2],
      ['circle', 44, 22, 5, 'ochreHi', INK, 2.5], ['circle', 44, 35, 9, 'ochreHi', INK, 2.5], ['path', 'M39 28 H49', null, 'zhu', 2.5], ['path', 'M4 60 Q8 42 18 40', null, 'jade', 4], ['path', 'M50 58 Q54 50 60 52', null, 'jadeHi', 3]] },
    'yellow-edict': { n: '诏书', a: 'gold', p: [['rect', 17, 10, 30, 44, 1, 'goldHi', INK, 2.5], ['path', 'M12 10 H52 M12 54 H52', null, INK, 6.5], ['path', 'M12 10 H52 M12 54 H52', null, 'wood', 3.5],
      ['path', 'M24 18 V40 M31 18 V44 M38 18 V34', null, INK, 2], ['rect', 34, 38, 9, 9, 1, 'zhu', INK, 1.5], ['path', 'M32 54 V61', null, 'zhu', 3]] },
    'broom-star': { n: '彗星', a: 'plum', p: [['path', 'M48 18 Q28 26 4 56 Q30 40 52 24Z', 'goldHi', INK, 2.5], ['path', 'M44 22 Q30 30 16 46', null, 'paper', 2], ['circle', 50, 17, 7, 'gold', INK, 2.5], ['circle', 48, 15, 2, 'paper'],
      ['path', 'M12 12 l1.5 4 l4 1.5 l-4 1.5 l-1.5 4 l-1.5 -4 l-4 -1.5 l4 -1.5z M30 6 l1 3 l3 1 l-3 1 l-1 3 l-1 -3 l-3 -1 l3 -1z', 'paper', INK, 1.2], ['path', 'M2 60 L20 48 L32 56 L46 44 L62 60Z', 'indigo', INK, 2.5]] },
    qilin: { n: '祥瑞', a: 'jade', p: [['path', 'M12 40 Q16 30 30 30 Q42 30 45 21 L49 13 L55 19 Q57 28 50 33 L50 52 H45 L43 41 H26 L24 52 H19 L19 43Z', 'steelHi', INK, 2.5], ['path', 'M49 13 L46 4 M49 13 L56 6 M46 4 L42 6', null, INK, 2.5],
      ['circle', 51, 21, 1.5, INK], ['path', 'M12 40 Q6 36 6 28', null, 'gold', 3], ['path', 'M28 34 Q32 30 38 34', null, 'jadeHi', 3], ['path', 'M6 58 Q13 51 20 58 Q27 51 34 58 Q41 51 48 58 Q55 51 60 58', null, 'gold', 3]] },
    'turned-banner': { n: '降将', a: 'zhu', p: [['path', 'M18 62 V6', null, INK, 4.4], ['path', 'M18 62 V6', null, 'woodHi', 2], ['path', 'M19 8 Q38 4 54 13 Q45 20 52 29 Q36 24 19 28Z', 'fc', INK, 2.5], ['path', 'M27 15 Q36 14 43 17', null, 'paper', 2, { op: 0.7 }],
      ['path', 'M30 40 Q50 38 50 52', null, INK, 5.5], ['path', 'M30 40 Q50 38 50 52', null, 'gold', 3], ['path', 'M43 50 L50 60 L57 50Z', 'gold', INK, 2]] },
    whisper: { n: '谗言', a: 'plum', p: [['path', 'M8 16 Q8 6 18 6 H38 Q48 6 48 16 V24 Q48 34 38 34 H27 L17 43 V34 Q8 34 8 24Z', 'paper', INK, 2.5], ['circle', 19, 20, 2.4, INK], ['circle', 28, 20, 2.4, INK], ['circle', 37, 20, 2.4, INK],
      ['circle', 47, 42, 8, 'lqHi', INK, 2.5], ['path', 'M33 62 Q35 50 47 51 Q59 50 61 62Z', 'lq', INK, 2.5]] },
    'crossed-spears': { n: '切磋', a: 'bronze', p: [['path', 'M10 58 L50 12 M54 58 L14 12', null, INK, 5], ['path', 'M10 58 L50 12 M54 58 L14 12', null, 'woodHi', 2.2], ['path', 'M50 12 L46 3 L57 5Z M14 12 L7 5 L18 3Z', 'steelHi', INK, 2],
      ['circle', 46.5, 16, 3.2, 'zhu', INK, 1.5], ['circle', 17.5, 16, 3.2, 'teal', INK, 1.5], ['path', 'M32 22 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2z', 'goldHi', INK, 1.5]] },
    'wine-jue': { n: '宴饮', a: 'bronze', p: [['path', 'M12 24 H48 L58 16 L52 28 L45 42 H19Z', 'bronze', INK, 2.5], ['path', 'M16 30 H48', null, 'bronzeHi', 2.5], ['path', 'M22 42 L17 60 M42 42 L47 60 M32 42 V60', null, INK, 4],
      ['path', 'M20 24 V17 M27 24 V15', null, INK, 3], ['path', 'M34 14 q4 -5 0 -10 M43 12 q4 -5 0 -9', null, 'zhu', 2.2]] },
    'book-bundle': { n: '游学', a: 'indigo', p: [['rect', 10, 38, 44, 10, 2, 'indigoHi', INK, 2.5], ['rect', 13, 28, 38, 10, 2, 'paper2', INK, 2.5], ['rect', 16, 18, 32, 10, 2, 'jade', INK, 2.5], ['path', 'M30 18 V48', null, 'zhu', 4],
      ['path', 'M30 18 Q24 8 32 6 Q40 8 34 18', null, 'zhu', 2.5], ['path', 'M8 54 H56', null, INK, 3]] },
    'far-moon': { n: '思乡', a: 'indigo', p: [['path', 'M44 6 A15 15 0 1 0 58 30 A12 12 0 1 1 44 6Z', 'goldHi', INK, 2.5], ['path', 'M2 60 L18 38 L30 50 L44 34 L62 60Z', 'indigoHi', INK, 2.5], ['path', 'M18 38 L22 44 L16 43Z M44 34 L48 41 L41 40Z', 'paper'],
      ['path', 'M8 20 q4 -4 8 0 q4 -4 8 0', null, INK, 2.2]] },
    gauntlet: { n: '请战', a: 'steel', p: [['path', 'M20 60 V36 Q20 29 26 29 V23 Q26 18 30.5 18 Q35 18 35 23 V20 Q35 15 39.5 15 Q44 15 44 20 V27 Q49 27 49 32 V47 Q49 60 37 60Z', 'steel', INK, 2.5],
      ['path', 'M26 29 V38 M35 23 V36 M44 27 V37', null, INK, 2], ['path', 'M20 50 H49', null, 'zhu', 4.5], ['path', 'M10 10 L14 16 M54 8 L50 14 M6 24 H12', null, 'gold', 2.5]] },
    'peach-blossom': { n: '结义', a: 'zhu', p: [['path', 'M4 58 Q24 46 42 16', null, INK, 5], ['path', 'M4 58 Q24 46 42 16', null, 'wood', 2.5], ['path', 'M24 44 Q34 44 40 50', null, INK, 3],
      ['g', null, [['circle', 42, 8, 5.5, '#f6b9c6', INK, 2], ['circle', 50, 14, 5.5, '#f6b9c6', INK, 2], ['circle', 47, 23, 5.5, '#f6b9c6', INK, 2], ['circle', 37, 23, 5.5, '#f6b9c6', INK, 2], ['circle', 34, 14, 5.5, '#f6b9c6', INK, 2], ['circle', 42, 16, 3.5, 'gold', INK, 1.5]]],
      ['g', null, [['circle', 16, 30, 4, '#f6b9c6', INK, 1.8], ['circle', 22, 34, 4, '#f6b9c6', INK, 1.8], ['circle', 14, 37, 4, '#f6b9c6', INK, 1.8], ['circle', 18, 34, 2.2, 'gold', INK, 1.2]]], ['circle', 44, 52, 3.5, '#f6b9c6', INK, 1.8]] },
    'brush-stand': { n: '拜师', a: 'wood', p: [['path', 'M10 12 H54 M15 12 V58 M49 12 V58 M8 58 H56', null, INK, 5], ['path', 'M10 12 H54 M15 12 V58 M49 12 V58 M8 58 H56', null, 'woodHi', 2.2],
      ['path', 'M26 12 V36', null, INK, 4.4], ['path', 'M26 12 V36', null, 'jade', 2], ['path', 'M22.5 36 H29.5 L26 49Z', 'lq', INK, 2], ['path', 'M38 12 V30', null, INK, 4.4], ['path', 'M38 12 V30', null, 'zhu', 2], ['path', 'M34.5 30 H41.5 L38 43Z', 'lq', INK, 2]] },
    'broken-tally': { n: '争执', a: 'bronze', p: [['path', 'M5 18 H27 L22 27 L29 35 L23 46 H5Z', 'bronze', INK, 2.5], ['path', 'M59 18 H39 L34 27 L41 35 L35 46 H59Z', 'bronzeHi', INK, 2.5], ['path', 'M10 26 H17 M10 34 H19 M47 26 H54 M49 34 H54', null, INK, 2],
      ['path', 'M29 8 L33 14 M36 6 L34 13 M30 54 L32 49 M37 56 L35 50', null, 'zhu', 2.5]] },
    'scroll-map': { n: '献策', a: 'ochre', p: [['rect', 9, 16, 46, 32, 1, 'paper', INK, 2.5], ['path', 'M9 12 V52 M55 12 V52', null, INK, 6.5], ['path', 'M9 12 V52 M55 12 V52', null, 'wood', 3.5],
      ['path', 'M16 40 Q24 28 32 34 T46 24', null, INK, 2, { dash: '3 4' }], ['path', 'M15 26 L21 20 L25 26 L30 22', null, 'jade', 2.2], ['path', 'M43 21 L49 27 M49 21 L43 27', null, 'zhu', 3]] },
    lantern: { n: '节庆', a: 'zhu', p: [['path', 'M32 2 V10', null, INK, 2.5], ['rect', 24, 9, 16, 5, 1, 'gold', INK, 2], ['ellipse', 32, 30, 17, 17, 'zhu', INK, 2.5], ['path', 'M32 14 V46 M24 15 Q18 30 24 45 M40 15 Q46 30 40 45', null, 'zhuLo', 2],
      ['path', 'M22 24 Q26 18 32 18', null, 'zhuHi', 3], ['rect', 25, 46, 14, 5, 1, 'gold', INK, 2], ['path', 'M28 51 V60 M32 51 V62 M36 51 V60', null, 'gold', 2.2]] },
    'wen-hall': { n: '文会', a: 'teal', p: [['path', 'M4 28 Q32 6 60 28 L54 32 H10Z', 'tile', INK, 2.5], ['path', 'M12 32 V56 M52 32 V56', null, INK, 5], ['path', 'M12 32 V56 M52 32 V56', null, 'zhu', 2.4], ['path', 'M6 56 H58', null, INK, 4],
      ['rect', 22, 38, 20, 13, 1, 'paper', INK, 2], ['path', 'M26 42 H38 M26 46 H35', null, INK, 1.6], ['path', 'M44 36 L50 50', null, INK, 3.5], ['path', 'M44 36 L50 50', null, 'woodHi', 1.6], ['path', 'M49 48 L52 55 L47 52Z', 'lq', INK, 1.2]] },
    'envoy-gate': { n: '来使', a: 'plum', p: [['path', 'M6 58 V28 H58 V58', 'cream', INK, 2.5], ['path', 'M2 30 Q32 12 62 30 L56 34 H8Z', 'tile', INK, 2.5], ['path', 'M24 58 V42 Q32 34 40 42 V58Z', 'woodLo', INK, 2.5],
      ['path', 'M14 28 V10', null, INK, 2.5], ['path', 'M14 10 Q24 8 30 13 Q24 16 28 21 Q20 19 14 21Z', 'fc', INK, 2], ['path', 'M50 28 V12', null, INK, 2.5], ['path', 'M50 12 Q42 10 36 15 Q42 18 38 23 Q46 21 50 23Z', 'gold', INK, 2]] },
  };
  const EV_ALIAS = { 'camel-bale': 'caravan', 'hand-scroll': 'hire', 'tribute-box': 'gift' };
  let iconsDone = false;
  function ensureIcons() {
    if (iconsDone || !SG.UIIcons || !SG.UIIcons.def) return;
    iconsDone = true;
    for (const k of Object.keys(EV_ICONS)) { const d = EV_ICONS[k]; try { if (!SG.UIIcons.has('ev-' + k)) SG.UIIcons.def('ev-' + k, { n: d.n, g: 'event', a: d.a, h: 'sway', p: d.p }); } catch (e) { /* 忽略 */ } }
  }
  function evIcon(name, size) {
    ensureIcons();
    const U = SG.UIIcons;
    const id = name && U.has('ev-' + name) ? 'ev-' + name : EV_ALIAS[name] ? EV_ALIAS[name] : name && U.has(name) ? name : 'chronicle';
    return icon(id, size || 64);
  }
  // 小景：400 × 150 的水墨底（.c1 类别色 · .c2 淡色 · .ik 墨 · .pp 纸），按类别换一幅
  CSS.push(`
/* ---- 小画 ---- */
.sg-eng-illo { position: relative; overflow: hidden; border-radius: 5px; background: linear-gradient(180deg, #102926, #14332f); box-shadow: inset 0 0 0 2px var(--jd-0), inset 0 0 0 4px rgba(124, 116, 80, .432), 0 2px 0 rgba(14, 47, 45, .3); }
.sg-eng-illo > svg.sg-eng-scene { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.sg-eng-scene .c1 { fill: var(--cc, #e28f83); } .sg-eng-scene .c2 { fill: var(--cc2, #e8927c); } .sg-eng-scene .ik { fill: var(--ink); stroke: var(--ink); } .sg-eng-scene .pp { fill: #fbf3df; }
.sg-eng-scene path[fill="none"] { fill: none; stroke: var(--ink); }
.sg-eng-scene path.c1[fill="none"], .sg-eng-scene path.c2[fill="none"] { stroke: var(--cc, #b23b2a); }
.sg-eng-illo-ic { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: var(--is, 96px); height: var(--is, 96px); display: grid; place-items: center; border-radius: 50%;
  background: radial-gradient(circle at 40% 35%, #0d2220, #122f2c 70%); box-shadow: 0 0 0 2px var(--jd-0), 0 0 0 5px rgba(124, 116, 80, .54), 0 0 0 6.5px var(--cc, #b23b2a), 0 6px 14px rgba(6, 22, 21, .35); }
.sg-eng-illo-ic .ico { width: 72%; height: 72%; }
.sg-eng-illo-cap { position: absolute; left: 8px; bottom: 6px; padding: 0 8px; border-radius: 3px; font-family: var(--f-display); font-size: max(var(--fs-min), .85rem); letter-spacing: .08em; color: #fff3e2; background: rgba(14, 39, 37, .72); }
.sg-eng-illo-cat { position: absolute; right: 8px; top: 8px; width: 30px; height: 30px; display: grid; place-items: center; border-radius: 5px; font-family: var(--f-display); font-size: 1.1rem; line-height: 1; color: #fff3e2; background: var(--cc, #b23b2a); border: 1.5px solid var(--jd-rim); transform: rotate(4deg); box-shadow: 0 2px 0 rgba(6, 22, 21, .35); }
`);
  // 小画：当季的城景（art/scene0–3.webp）染上这类事的颜色，前面是画出来的大图标
  const ACH_ICO = { cityStat999: 'develop.land', cityLevel: 'stageUp', cityPop: 'develop.town', allOrder: 'loyalty', cityOrder: 'loyalty', harvestTotal: 'harvest', projects: 'build', wonder: 'stageUp', reliefs: 'food', goldTotal: 'gold', caravans: 'caravan', caravanFamilies: 'caravan', tradeProfit: 'trade', pacts: 'ally', marriages: 'marriage', tributaries: 'tribute', relAll: 'diplomacy', truces: 'truce', farRel: 'x-foreign', wenhuiWin: 'ev-wen-hall', grandFestivals: 'ev-lantern', sages: 'book', event: 'chronicle', itemsOwned: 'guandao', rareOwned: 'guandao', epicOwned: 'special', codexPct: 'book', item: 'special', sworn: 'bonds', mentors: 'book', gens: 'generals', level: 'level', titleTier: 'title', hiddenFound: 'search', tourneyWin: 'trophy', defenses: 'shield', cities: 'city', expeditions: 'explore', sitesVisited: 'ev-scroll-map', mythSites: 'ev-qilin', clueFound: 'ev-scroll-map' };
  const CAT_ICO = { dom: 'develop', eco: 'gold', dip: 'diplomacy', cul: 'book', col: 'guandao', ppl: 'generals', mil: 'war', exp: 'explore' };
  // 每桩事在哪里演、谁来演、什么天候（js/painted-stage.js 的画）；没有画台时退回当季的城景加一枚大图标
  const EV_SCENE = {
    flood: ['develop.town', 'street', 'rain'], drought: ['develop.land', 'farm', 'heat'], locust: ['develop.land', 'farm', 'locust'], plague: ['develop.town', 'street', 'miasma'], quake: ['develop.town', 'street', 'quake'], bumper: ['harvest', 'reap', 'gold'], dzud: ['move', 'supply', 'snow'], nile: ['develop.land', 'farm', 'rain'], snow: ['festival', 'party', 'snow'],
    bandits: ['move', 'riders', 'dust', .2], refugees: ['hire', 'gifts', 'dust'], clan: ['discord', 'spy'], volunteers: ['recruit', 'muster'], merchant: ['trade', 'caravan'], fire: ['develop.town', 'street', 'fire', .5], praise: ['festival', 'festival', 'gold'],
    sage: ['hire', 'welcome', 'gold'], talent: ['hire', 'welcome'], envoy: ['ally', 'envoy'], omen: ['wenhui', 'scholars', 'gold'], deserter: ['move', 'riders'], gift: ['gift', 'gifts'], proposal: ['wenhui', 'scholars'], comet: ['hire', 'crowd', 'comet', .3],
    slander: ['discord', 'spy'], spar: ['arena', 'arena'], banquet: ['festival', 'party'], study: ['wenhui', 'scholars'], homesick: ['move', 'riders', '', .3], restless: ['train', 'drill'], oath: ['festival', 'party', 'gold'], mentor: ['wenhui', 'scholars'], quarrel: ['arena', 'arena'],
  };
  const cardScene = card => (card.scene ? card.scene : card.kind === 'wenhui' ? ['wenhui', 'scholars'] : card.kind === 'festival' ? ['festival', 'festival'] : EV_SCENE[card.ev] || ['mission', 'scholars']);
  // 在 host（.sg-eng-illo）里把画演起来；窗口关了自己停
  function playScene(host, sc, city) {
    const S = SG.PaintedStage; if (!host || !sc || !S || !S.live) return;
    requestAnimationFrame(() => { try { if (!host.isConnected) return; const cv = h('canvas', null, null, null); cv.setAttribute('aria-hidden', 'true'); host.insertBefore(cv, host.firstChild); host.classList.add('is-live'); S.live(cv, sc[0], { who: sc[1], wx: sc[2] || '', night: sc[3], city, zoom: .92, T: 30 }); } catch (e) { /* 留着城景 */ } });
  }
  function illoHtml(o) {
    const C = o.C || CAT.court, g = G(), sn = g ? Math.floor((g.month - 1) / 3) : 0;
    return '<div class="sg-eng-illo" style="--cc:' + C.c + ';--cc2:' + C.c2 + (o.size ? ';--is:' + o.size + 'px' : '') + '"><i class="sg-eng-scn" style="background-image:url(art/scene' + sn + '.webp)"></i>' +
      '<span class="sg-eng-illo-ic">' + evIcon(o.icon) + '</span>' + (o.cap ? '<span class="sg-eng-illo-cap">' + esc(o.cap) + '</span>' : '') + '</div>';
  }

  // ================================================================ 卡（§5、§6.5）==
  const CAT = {
    nature: { zh: '天时', seal: '天', c: '#3f6fa3', c2: '#9fc0df', scene: 'hills' },
    society: { zh: '民情', seal: '民', c: '#b0782c', c2: '#e6c58c', scene: 'town' },
    court: { zh: '朝堂', seal: '朝', c: '#b23b2a', c2: '#e8a08c', scene: 'court' },
    people: { zh: '人物', seal: '人', c: '#3f8f63', c2: '#a8d6b6', scene: 'yard' },
    global: { zh: '天象', seal: '象', c: '#4a3a78', c2: '#a99bd0', scene: 'night' },
    festival: { zh: '节庆', seal: '节', c: '#c0392b', c2: '#f0b44c', scene: 'fest' },
    wenhui: { zh: '文会', seal: '文', c: '#2f7f86', c2: '#a5d5d2', scene: 'hall' },
    demand: { zh: '来使', seal: '贡', c: '#7a4a8c', c2: '#c9a8d6', scene: 'gate' },
    submit: { zh: '归附', seal: '附', c: '#3f8f63', c2: '#c9dba0', scene: 'gate' },
    offer: { zh: '来使', seal: '使', c: '#3f6fa3', c2: '#b9cfe6', scene: 'gate' },
  };
  const TIER = { great: ['大吉', 'var(--jade)'], good: ['顺遂', 'var(--ochre)'], miss: ['不利', 'var(--zhu)'], normal: ['已办', 'var(--ink-2)'] };
  const cardCat = card => (card.kind === 'event' ? CAT[card.cat] || CAT.court : CAT[card.kind] || CAT.offer);
  const cardIcon = card => (card.kind === 'wenhui' ? 'wen-hall' : card.kind === 'festival' ? 'lantern' : card.kind === 'event' ? card.icon : SG.UIIcons.has(card.icon) ? card.icon : 'envoy-gate');
  const FX_ZH = { gold: '金', food: '粮', land: '土地', industry: '产业', town: '町', population: '人口', order: '民心', troops: '兵', gtroops: '兵', prestige: '声望', fame: '人望', virtue: '德',
    exp: '经验', expLater: '经验', loyalty: '忠诚', 'officers.loyalty': '诸将忠诚', loyalty3: '诸将忠诚', training: '训练', rel: '好感', bond: '亲密' };
  const BOND_ZH = { sworn: '义兄弟', friend: '知交', spouse: '夫妇', kin: '亲族', mentor: '师徒', rival: '宿敌', feud: '仇隙' };
  function fxText(e) {
    if (FX_ZH[e.k]) { const v = Math.round(e.v); return v ? FX_ZH[e.k] + ' ' + sgn(v) : null; }
    switch (e.k) {
      case 'item': return '得宝物';
      case 'reveal': return '访得隐士';
      case 'defect': return '来投';
      case 'bondKind': return '结为' + (BOND_ZH[e.v] || '知交');
      case 'plan': return '献上一策';
      case 'away': return '远行数月';
      case 'separate': return '分驻两地';
      case 'buff:harvest': return '收成 ' + (e.v > 0 ? '+' : '−') + Math.round(Math.abs(e.v) * 100) + '%';
      case 'buff:income': return '收入 ' + (e.v > 0 ? '+' : '−') + Math.round(Math.abs(e.v) * 100) + '%';
      default: return null;
    }
  }
  // 机会项的两头：成 / 败 各会怎样（预报的一行只写确定的部分）
  function rollText(o) {
    if (o.chance === null || o.chance === undefined || !o.fx) return null;
    const near = (a, b) => Math.abs(a - b) < 1e-6;
    const okL = [], failL = [];
    for (const e of o.fx) {
      if (near(e.p, 1)) continue;
      const t = fxText(e); if (!t) continue;
      if (near(e.p, o.chance) && !near(o.chance, 0.5)) okL.push(t);
      else if (near(e.p, 1 - o.chance) && !near(o.chance, 0.5)) failL.push(t);
      else okL.push(t);
    }
    if (!okL.length && !failL.length) return null;
    return (okL.length ? '<span class="sg-eng-good">成：' + esc(okL.join('、')) + '</span>' : '') + (okL.length && failL.length ? '　' : '') + (failL.length ? '<span class="sg-eng-bad">败：' + esc(failL.join('、')) + '</span>' : '');
  }
  function ring(p, size) {
    const s = size || 44, r = 16, c = 2 * Math.PI * r, v = clamp(p, 0, 1);
    const col = v >= 0.66 ? 'var(--good)' : v >= 0.4 ? 'var(--ochre)' : 'var(--bad)';
    return '<span class="sg-eng-ring" style="--s:' + s + 'px" title="成算"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="' + r + '" fill="rgba(8,30,28,.8)" stroke="rgba(36,26,33,.18)" stroke-width="4"/>' +
      '<circle cx="20" cy="20" r="' + r + '" fill="none" stroke="' + col + '" stroke-width="4" stroke-linecap="round" stroke-dasharray="' + (c * v).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 20 20)"/></svg><b>' + Math.round(v * 100) + '<small>%</small></b></span>';
  }
  const costChips = cost => {
    const out = [];
    if (cost && cost.gold > 0) out.push('<span class="sg-eng-chip is-cost">' + icon('gold', 16) + '<b>−' + n0(cost.gold) + '</b></span>');
    if (cost && cost.food > 0) out.push('<span class="sg-eng-chip is-cost">' + icon('food', 16) + '<b>−' + n0(cost.food) + '</b></span>');
    return out.join('');
  };
  CSS.push(`
/* ---- 卡 ---- */
.sg-eng-card .sg-page { display: grid; grid-template-columns: minmax(0, .86fr) minmax(0, 1fr); gap: 12px; overflow: hidden; }
.sg-eng-card-l, .sg-eng-card-r { min-height: 0; display: flex; flex-direction: column; gap: 8px; }
.sg-eng-card-l .sg-eng-illo { flex: none; height: 150px; }
.sg-eng-card-story { flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 6px; padding-right: 4px; scrollbar-width: thin; }
.sg-eng-card-where { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; font-size: max(var(--fs-min), .85rem); color: var(--ink-3); }
.sg-eng-card-text { font-size: 1.02rem; line-height: 1.7; color: var(--ink); text-indent: 2em; }
.sg-eng-card-hist { font-size: max(var(--fs-min), .82rem); line-height: 1.5; color: var(--ink-3); padding: 4px 8px; border-left: 3px solid var(--cc, var(--zhu)); background: rgba(150, 180, 160, .03); border-radius: 0 4px 4px 0; }
.sg-eng-card-ppl { display: flex; flex-wrap: wrap; gap: 8px; }
.sg-eng-card-ppl > span { display: inline-flex; align-items: center; gap: 5px; font-size: max(var(--fs-min), .85rem); }
.sg-eng-card-ppl small { display: block; font-size: max(var(--fs-min), .76rem); color: var(--ink-3); }
.sg-eng-card-r { overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; padding: 2px 4px 2px 2px; scrollbar-width: thin; }
.sg-eng-card-q { flex: none; font-family: var(--f-display); font-size: 1.05rem; letter-spacing: .1em; color: var(--ink-2); display: flex; align-items: baseline; gap: 8px; }
.sg-eng-card-q small { font-family: var(--f-body); font-size: max(var(--fs-min), .78rem); color: var(--ink-3); letter-spacing: 0; }
.sg-eng-opt { flex: none; position: relative; display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 4px 10px; min-height: 64px; padding: 8px 10px; border: 0; border-radius: 8px; cursor: pointer; text-align: left; font: inherit; color: var(--ink);
  background: linear-gradient(180deg, #0d2220, #112b28); box-shadow: inset 0 0 0 1.5px var(--jd-0), 0 3px 0 rgba(14, 47, 45, .35); transition: transform var(--t-quick) var(--e-out), box-shadow var(--t-quick); }
@media (hover: hover) { .sg-eng-opt:not(.is-off):hover { transform: translateY(-2px); box-shadow: inset 0 0 0 2px var(--zhu), 0 5px 0 rgba(14, 47, 45, .35); } }
.sg-eng-opt:active:not(.is-off) { transform: translateY(2px); box-shadow: inset 0 0 0 2px var(--zhu), 0 1px 0 rgba(14, 47, 45, .35); }
.sg-eng-opt:focus-visible { outline: 3px solid var(--zhu); outline-offset: 1px; }
.sg-eng-opt.is-rec { background: linear-gradient(180deg, #0f2724, #14322f); }
.sg-eng-opt.is-off { cursor: not-allowed; background: #122f2c; box-shadow: inset 0 0 0 1.5px rgba(8, 29, 27, .4); }
.sg-eng-opt.is-off > :not(.sg-eng-opt-why) { opacity: .55; }
.sg-eng-opt-key { grid-row: 1 / span 2; width: 30px; height: 30px; display: grid; place-items: center; border-radius: 6px; font-family: var(--f-display); font-size: 1.1rem; color: #fff3e2; background: var(--cc, var(--zhu)); border: 1.5px solid var(--jd-rim); box-shadow: inset 0 -2px 0 rgba(0, 0, 0, .25); }
.sg-eng-opt-main { min-width: 0; display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; }
.sg-eng-opt-main > b { font-family: var(--f-display); font-weight: 400; font-size: 1.14rem; letter-spacing: .04em; line-height: 1.25; }
.sg-eng-opt-rec { display: inline-flex; align-items: center; padding: 0 6px; border-radius: 4px; font-size: max(var(--fs-min), .76rem); line-height: 1.5; color: #6b4a12; background: var(--gold); border: 1px solid var(--gold-lo); white-space: nowrap; }
.sg-eng-opt-sub { grid-column: 2; min-width: 0; display: flex; align-items: center; flex-wrap: wrap; gap: 3px 6px; font-size: max(var(--fs-min), .84rem); line-height: 1.4; color: var(--ink-2); }
.sg-eng-opt-ring { grid-column: 3; grid-row: 1 / span 2; display: flex; flex-direction: column; align-items: center; gap: 0; font-size: max(var(--fs-min), .74rem); color: var(--ink-3); }
.sg-eng-opt-why { grid-column: 2 / span 2; font-size: max(var(--fs-min), .8rem); color: var(--bad); }
.sg-eng-ring { position: relative; display: inline-grid; place-items: center; width: var(--s, 44px); height: var(--s, 44px); flex: none; }
.sg-eng-ring svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.sg-eng-ring b { position: relative; font-family: var(--f-num); font-size: max(var(--fs-min), .82rem); font-weight: 700; font-variant-numeric: tabular-nums; color: var(--ink); line-height: 1; }
.sg-eng-ring small { font-size: .7em; font-weight: 400; }
.sg-eng-remember { flex: none; display: flex; align-items: center; gap: 8px; min-height: 44px; font-size: max(var(--fs-min), .86rem); color: var(--ink-2); }
/* 结果 */
.sg-eng-res { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; padding: 4px 2px; }
.sg-eng-res-stamp { flex: none; position: relative; width: 92px; height: 92px; display: flex; flex-direction: column; align-items: center; justify-content: center; border-radius: 12px; font-family: var(--f-display); font-size: 2.1rem; line-height: 1.05; letter-spacing: .04em; color: var(--tc, var(--zhu)); border: 4px solid var(--tc, var(--zhu)); transform: rotate(-6deg);
  background: rgba(14, 35, 32, .9); box-shadow: inset 0 0 0 2px rgba(255, 250, 238, .7), inset 0 0 0 4px var(--tc, var(--zhu)); }
.sg-eng-res-stamp > span { display: block; }
.sg-eng-res-stamp.is-in { animation: sgEngStamp .42s var(--e-spring) both; }
@keyframes sgEngStamp { from { opacity: 0; transform: rotate(-16deg) scale(1.9); } to { opacity: 1; transform: rotate(-6deg) scale(1); } }
.sg-eng-res-what { font-family: var(--f-display); font-size: 1.25rem; letter-spacing: .06em; }
.sg-eng-res-line { font-size: max(var(--fs-min), .95rem); line-height: 1.6; color: var(--ink-2); max-width: 30em; }
.sg-eng-res-fx { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; }
.sg-eng-res-fx .sg-eng-chip { font-size: max(var(--fs-min), .92rem); padding: 2px 10px; }
.sg-eng-res .sg-eng-acts { align-self: stretch; justify-content: center; }
.sg-eng-res .sg-eng-acts .sg-btn { min-width: 9em; }
html.sg-short .sg-eng-card .sg-page { gap: 10px; padding: 6px 8px; }
html.sg-short .sg-eng-card-l .sg-eng-illo { height: 96px; --is: 70px; }
html.sg-short .sg-eng-card-text { font-size: 1rem; line-height: 1.55; }
html.sg-short .sg-eng-opt { min-height: 56px; padding: 5px 8px; }
html.sg-short .sg-eng-res-stamp { width: 68px; height: 68px; font-size: 1.6rem; border-width: 3px; }
html.sg-short .sg-eng-res { gap: 5px; }
`);
  // 卡上出场的人
  function cardPeople(card) {
    const out = [], seen = new Set();
    const add = (id, role) => { const x = gen(id); if (x && !x.dead && !seen.has(x.id)) { seen.add(x.id); out.push([x, role]); } };
    if (card.kind === 'event') {
      const w = card.who || {};
      add(w.a, ''); add(w.b, ''); add(w.subject, '');
      if (!out.length) add(w.gov, '太守');
    } else if (card.kind === 'wenhui') { for (const id of card.entrants || []) add(id, '文士'); }
    else if (card.from !== undefined && fac(card.from)) { const r = G().ruler(card.from); if (r) add(r.id, facName(card.from)); }
    else { const r = G().ruler(card.f); if (r) add(r.id, '主公'); }
    return out.slice(0, 3);
  }
  // 结算前后的账（定期卡没有 effects：自己比一比）
  function ledgerOf(f) {
    const g = G(), cs = g.citiesOf(f);
    return { gold: SG.goldOf(f), food: SG.foodOf(f), prestige: E().prestige(f), cities: cs.length, gens: g.generalsOf(f).length,
      order: cs.length ? Math.round(cs.reduce((s, c) => s + (c.order || 0), 0) / cs.length) : 0 };
  }
  const LEDGER_ZH = { gold: '金', food: '粮', order: '民心', prestige: '声望', cities: '城', gens: '武将' };
  const LEDGER_IC = { gold: 'gold', food: 'food', prestige: 'prestige', cities: 'city' };
  function fxChips(list) {
    return list.map(e => {
      const d = e.to - e.from; if (!d) return '';
      return '<span class="sg-eng-chip ' + (d > 0 ? 'is-gain' : 'is-cost') + '">' + (LEDGER_IC[e.k] ? icon(LEDGER_IC[e.k], 16) : '') + esc(LEDGER_ZH[e.k] || e.k) + ' <b>' + n0(e.from) + ' → ' + n0(e.to) + '</b>（' + sgn(d) + '）</span>';
    }).join('');
  }
  function ledgerDiff(a, b) { const out = []; for (const k of Object.keys(LEDGER_ZH)) if (a[k] !== b[k]) out.push({ k, from: a[k], to: b[k] }); return out; }
  // 定期卡结算之后的一句话
  function scheduledLine(card, id, res) {
    const g = G(), C = E().CFG;
    switch (card.kind) {
      case 'festival': return res.choice === 'grand' ? card.name + '盛大举行，万民同乐，各城民心大悦。' : res.choice === 'modest' ? card.name + '从简举行，百姓也得了一日之欢。' : res.why ? esc(res.why) + '——今年的' + card.name + '只得免了。' : '今年的' + card.name + '免了。';
      case 'wenhui': return id === 'skip' ? '今年不遣文士赴会。' : '文士已启程赴会，月末便有消息。';
      case 'demand': return id === 'accept' ? '忍一时之辱：岁贡之约成立，' + facName(card.from) + ' ' + C.tribute.months + ' 个月内不犯我境（每月金 −' + n0(card.pay) + '）。' : '使者被逐出城门。' + facName(card.from) + '怀恨在心（好感 ' + C.aiDemand.refuseRel + '），一年之内更易来犯。';
      case 'submit': return id === 'accept' ? (res.ok ? facName(card.from) + '举州归附，其城池与诸将尽归我有。' : '事有变故，归附未成。') : '婉言谢绝，两家和好如初（好感 +' + C.submit.declineRel + '）。';
      case 'offer': return id !== 'accept' ? '婉言谢绝了来使。' : card.sub === 'ally' ? '与' + facName(card.from) + '结为同盟（' + SG.Balance.AllianceMonths + ' 个月）。' : card.sub === 'marriage' ? '与' + facName(card.from) + '结为秦晋之好（婚盟 ' + C.marriage.months + ' 个月）。' : '与' + facName(card.from) + '订立通商协定（' + C.trade.months + ' 个月）。';
      default: return '';
    }
  }
  // 观战的切磋（事件里的 duel 选项）：按武力掷一次，交给规则
  function sparOutcome(card) {
    const a = gen(card.who.a), b = gen(card.who.b);
    if (!a || !b) return null;
    const pa = clamp(0.5 + (a.war - b.war) / 60, 0.12, 0.88);
    const aw = Math.random() < pa;
    return { winner: aw ? a.id : b.id, loser: aw ? b.id : a.id };
  }
  // 一张卡 → Promise<结果 | null>
  function showCard(card, o) {
    o = o || {};
    ensureCss(); ensureIcons();
    return new Promise(resolve => {
      if (!card || (card.done && !o.demo)) { resolve(null); return; }
      const C = cardCat(card), g = G();
      const where = cityOf(card.city);
      let step = 'ask', result = null, remember = false, finished = false;
      const win = UI().window('engage-card', {
        title: esc(card.name), seal: C.seal, info: esc((where && card.kind === 'event' ? where.name : C.zh) + ' · ' + g.year + '年' + g.month + '月'),
        width: 'min(1120px, calc(100vw - 16px))', height: card.kind === 'event' && (card.options || []).length < 4 ? 'min(600px, calc(100vh - 16px))' : 'min(700px, calc(100vh - 16px))', className: 'sg-eng sg-eng-card',
        onClose: () => { if (finished) return; finished = true; if (step === 'ask' && !card.done && !o.demo) { const r = E().dismiss(card); toastSafe(card, r); resolve(r); } else resolve(result); after(); },
      });
      win.el.style.setProperty('--cc', C.c); win.el.style.setProperty('--cc2', C.c2);
      const L = h('div', 'sg-eng-card-l', null, win.page), R = h('div', 'sg-eng-card-r', null, win.page);
      L.innerHTML = illoHtml({ C, icon: cardIcon(card), cap: where ? where.name : '' });
      playScene(L.firstChild, cardScene(card), where || undefined);
      const story = h('div', 'sg-eng-card-story', null, L);
      const ppl = cardPeople(card);
      if (ppl.length) h('div', 'sg-eng-card-ppl', ppl.map(([x, role]) => '<span>' + frame(x, isShort() ? 34 : 40, { round: true }) + '<span><b>' + esc(x.name) + '</b>' + (role ? '<small>' + esc(role) + '</small>' : '') + '</span></span>').join(''), story);
      h('div', 'sg-eng-card-text', esc(card.text), story);
      if (card.hist) h('div', 'sg-eng-card-hist', '史事：' + esc(card.hist), story);
      if (card.foot) h('div', 'sg-eng-card-hist', esc(card.foot), story);
      const after = () => { try { if (SG.Shell && SG.Shell.refresh) SG.Shell.refresh(); } catch (e) { /* 忽略 */ } };
      const opts = card.options || [];
      const safe = opts.find(x => x.safe) || opts[opts.length - 1];

      async function choose(op) {
        if (step !== 'ask' || !op) return;
        if (!op.ok) { UI().deny(R.querySelector('[data-opt="' + op.id + '"]'), card.grow ? '眼下办不到' : '金粮不足，办不了这件事。'); return; }
        const ex = {};
        if (card.kind === 'wenhui' && op.id === 'send') { step = 'pick'; wenhuiPick(); return; }
        step = 'busy';
        if (op.miniGame === 'touhu') { const sc = await touhu({ title: card.name + ' · 投壶' }); ex.touhu = sc; }
        if (op.duel && card.who) { const d = sparOutcome(card); if (d) ex.duel = d; }
        if (card.kind === 'festival') ex.remember = remember;
        finish(op, ex);
      }
      function finish(op, ex) {
        if (win.closed) return;
        const before = ledgerOf(card.f);
        let res;
        if (o.demo) res = o.demoResult || { ok: true, tier: 'good', roll: op.chance != null ? { p: op.chance, ok: true } : undefined, effects: [{ k: 'gold', from: 1500, to: 1500 - (op.cost.gold || 0) }, { k: 'order', from: 62, to: 68 }], option: op.id };
        else res = E().resolve(card, op.id, ex);
        result = res;
        const usedOp = opts.find(x => x.id === res.option) || op;
        const fx = res.effects && res.effects.length ? res.effects : o.demo ? [] : ledgerDiff(before, ledgerOf(card.f));
        step = 'done';
        showResult(usedOp, res, fx, ex);
        after();
      }
      function showResult(op, res, fx, ex) {
        R.innerHTML = '';
        const tier = res.wenhui ? null : card.kind === 'event' ? res.tier || 'normal' : res.ok === false ? 'miss' : (op.safe ? 'normal' : 'good');
        const box = h('div', 'sg-eng-res', null, R);
        if (res.wenhui) { wenhuiResult(box, res.wenhui); }
        else {
          const T = TIER[tier] || TIER.normal;
          const stamp = h('div', 'sg-eng-res-stamp' + (reduced() ? '' : ' is-in'), SG.I18n && SG.I18n.isEn() ? '<span class="is-word">' + esc(SG.I18n.t(T[0])) + '</span>' : Array.from(T[0]).map(ch => '<span>' + esc(ch) + '</span>').join(''), box); stamp.style.setProperty('--tc', T[1]);
          sfx(tier === 'miss' ? 'ui-deny' : 'ui-stamp');
          h('div', 'sg-eng-res-what', '「' + esc(op.label) + '」', box);
          const lines = [];
          if (res.roll) lines.push('成算 ' + pc(res.roll.p) + '——' + (res.roll.ok ? '<b class="sg-eng-good">事成</b>' : '<b class="sg-eng-bad">未成</b>'));
          if (ex && ex.duel) { const wn = gen(ex.duel.winner), ls = gen(ex.duel.loser); if (wn && ls) lines.push('校场之上，' + esc(wn.name) + '胜了' + esc(ls.name) + '一筹。'); }
          if (ex && ex.touhu !== undefined) lines.push('投壶得 ' + ex.touhu + ' 筹' + (ex.touhu >= 7 ? '，满堂喝彩。' : ex.touhu >= 4 ? '，宾主尽欢。' : '。'));
          if (card.kind !== 'event') lines.push(scheduledLine(card, op.id, res));
          else if (!res.roll && op.forecast) lines.push(esc(op.forecast));
          if (lines.length) h('div', 'sg-eng-res-line', lines.join('<br>'), box);
          if (res.got && SG.Growth.cards.got) { const q = SG.Growth.cards.got(res.got); if (q) h('div', 'sg-eng-res-fx', q, box); } else if (fx.length) h('div', 'sg-eng-res-fx', fxChips(fx), box);
        }
        const acts = h('div', 'sg-eng-acts', null, box);
        const b = UI().button(acts, '继　续', () => win.close(), { kind: 'seal' });
        try { b.focus({ preventScroll: true }); } catch (e) { /* 忽略 */ }
      }
      // 文会：挑人 + 论辩
      function wenhuiPick() {
        R.innerHTML = '';
        const el = E().wenhuiEligible(card.f), W = E().CFG.wenhui;
        let ids = (card.entrants || []).filter(id => el.some(x => x.id === id)).slice(0, W.n);
        if (!ids.length) ids = el.slice(0, W.n).map(x => x.id);
        h('div', 'sg-eng-card-q', '遣谁赴会<small>至多 ' + W.n + ' 人（智力或政治 ≥ ' + W.min + '）</small>', R);
        const pick = h('div', 'sg-eng-pick', null, R);
        const P = W.prizes[0];
        h('div', 'sg-eng-sub', '三场：经义（政 · 智各半）、辞赋（智为主）、策论（智六政四）。魁首得珍品典籍、金 ' + P.gold + '、声望 ' + P.prestige + '。', R);
        let mode = 'auto';
        const rowM = h('div', 'sg-eng-remember', '<span>策论一场：</span>', R);
        UI().segmented(rowM, [['auto', '照常应对'], ['play', '亲自论辩']], mode, v => { mode = v; });
        const acts = h('div', 'sg-eng-acts', null, R);
        UI().button(acts, '返回', () => { step = 'ask'; drawAsk(); }, { kind: 'paper' });
        const go = UI().button(acts, '赴　会', async () => {
          if (!ids.length || step !== 'pick') return;
          step = 'busy';
          let bonus;
          if (mode === 'play') { const rv = debateRival(card.f); const me = ids.map(gen).sort((a, b) => (b.intel + b.pol) - (a.intel + a.pol))[0]; if (rv && me) bonus = await debate(me, rv); }
          const ex = { ids: ids.slice(), run: true }; if (bonus !== undefined) ex.debate = bonus;
          finish(opts.find(x => x.id === 'send'), ex);
        }, { kind: 'seal' });
        const draw = () => {
          pick.innerHTML = '';
          for (const x of el) {
            const on = ids.indexOf(x.id) >= 0;
            const b = h('button', 'sg-eng-who' + (on ? ' is-on' : ''), frame(x, 36, { round: true }) + '<span><b>' + esc(x.name) + '</b><br><small>智 ' + x.intel + ' · 政 ' + x.pol + '</small></span>', pick);
            b.type = 'button';
            b.addEventListener('click', () => { const i = ids.indexOf(x.id); if (i >= 0) ids.splice(i, 1); else if (ids.length < W.n) ids.push(x.id); else { UI().deny(b, '至多 ' + W.n + ' 人。'); return; } sfx('ui-press-paper'); draw(); });
          }
          go.setEnabled(ids.length ? true : '至少遣一人。');
        };
        draw();
      }
      function wenhuiResult(box, w) {
        const g2 = G();
        h('div', 'sg-eng-res-what', esc(w.name) + ' · 榜', box);
        const list = h('div', 'sg-eng-list', null, box); list.style.alignSelf = 'stretch'; list.style.textAlign = 'left';
        w.top.forEach((e, i) => {
          const x = gen(e.gen), mine = e.f === g2.player;
          const it = e.item && SG.Items && SG.Items.get ? SG.Items.get(e.item) : null;
          h('div', 'sg-eng-row is-static' + (mine ? ' is-sel' : ''), '<span class="sg-eng-glyph" style="--gc:' + ['var(--gold)', '#9aa3ad', 'var(--bronze)'][i] + '">' + ['魁', '亚', '季'][i] + '</span>' + frame(x, 36, { round: true }) +
            '<span class="sg-eng-row-main"><b>' + esc(x ? x.name : '—') + '</b><small>' + flag(e.f) + ' ' + esc(facName(e.f)) + (it ? ' · 得' + esc(it.name) : '') + '</small></span><span class="sg-eng-row-right"><b>' + e.s + '</b><span>' + e.r.join(' · ') + '</span></span>', list);
        });
        const mine = (w.mine || []).filter(m => m.place > 3);
        if (mine.length) h('div', 'sg-eng-sub', '我方其余：' + mine.map(m => esc((gen(m.gen) || {}).name || '') + ' 第 ' + m.place + ' 名').join('、') + '（共 ' + w.n + ' 人与会）', box);
        else if (!(w.mine || []).length) h('div', 'sg-eng-sub', '我方无人与会。', box);
        sfx('ui-stamp');
      }
      function drawAsk() {
        R.innerHTML = '';
        h('div', 'sg-eng-card-q', '如何处置<small>' + (isShort() ? '' : '数字键选择 · ') + '关闭 = 「' + esc(safe.label) + '」</small>', R);
        opts.forEach((op, i) => {
          const b = h('button', 'sg-eng-opt' + (op.rec ? ' is-rec' : '') + (op.ok ? '' : ' is-off'), null, R);
          b.type = 'button'; b.dataset.opt = op.id;
          const chips = costChips(op.cost);
          const rt = rollText(op);
          // 花费已在筹码上：预告里重复的「金 −N」「粮 −N」不再写一遍
          let fc = op.forecast && op.forecast !== '无' ? String(op.forecast) : '';
          if (fc && chips) fc = fc.split('、').filter(t => !/^\s*[金粮]\s*[−-]\s*[\d,]+\s*$/.test(t)).join('、');
          b.innerHTML = '<span class="sg-eng-opt-key">' + (i + 1) + '</span>' +
            '<span class="sg-eng-opt-main"><b>' + esc(op.label) + '</b>' + (op.rec ? '<span class="sg-eng-opt-rec">★ 推荐</span>' : '') + (op.miniGame === 'touhu' ? '<span class="sg-eng-tag" style="--tc:var(--teal)">投壶</span>' : '') + (op.duel ? '<span class="sg-eng-tag" style="--tc:var(--bronze)">观战</span>' : '') + '</span>' +
            (op.chance !== null && op.chance !== undefined ? '<span class="sg-eng-opt-ring">' + ring(op.chance, isShort() ? 42 : 46) + '</span>' : '') +
            '<span class="sg-eng-opt-sub">' + (card.grow && SG.Growth.cards.chips ? SG.Growth.cards.chips(op) : chips || '<span class="sg-eng-chip">不花钱粮</span>') + (fc ? '<span>' + esc(fc) + '</span>' : '') + (rt ? '<span>' + rt + '</span>' : '') + '</span>' +
            (op.ok ? '' : '<span class="sg-eng-opt-why">' + (card.grow ? '眼下办不到' : '金粮不足') + '</span>');
          b.addEventListener('click', () => choose(op));
        });
        if (card.kind === 'festival') {
          const row = h('label', 'sg-eng-remember', null, R);
          UI().toggle(row, remember, v => { remember = v; }, { label: '以后照此办理' });
          h('span', null, '以后每年照此办理（不再询问）', row);
        }
      }
      win.onKey = (k, e) => {
        if (step === 'ask') {
          const n = '123'.indexOf(e && e.key);
          if (n >= 0 && opts[n]) { choose(opts[n]); return true; }
          if (k === 'Enter') { const r = opts.find(x => x.rec && x.ok) || opts.find(x => x.ok); if (r) { choose(r); return true; } }
        } else if (step === 'done' && k === 'Enter') { win.close(); return true; }
        else if (step === 'busy') return true;
        return false;
      };
      if (o.demo === 'result') { step = 'busy'; finish(opts.find(x => x.rec) || opts[0], {}); }
      else if (o.demo === 'pick' && card.kind === 'wenhui') { step = 'pick'; wenhuiPick(); }
      else drawAsk();
    });
  }
  function toastSafe(card, r) {
    const op = (card.options || []).find(x => x.id === (r && r.option));
    try { UI().toast('<b>' + esc(card.name) + '</b>：' + esc(op ? op.label : '搁置'), { seal: cardCat(card).seal, seconds: 2.6 }); } catch (e) { /* 忽略 */ }
  }
  // 论辩的对手：别家最强的文士
  function debateRival(f) {
    const g = G(); let best = null;
    for (const F of g.factions) { if (!F.alive || F.id === f) continue; const x = E().wenhuiEligible(F.id)[0]; if (x && (!best || x.intel + x.pol > best.intel + best.pol)) best = x; }
    return best;
  }

  // ================================================================ 小游戏：投壶（§13.3）==
  CSS.push(`
/* ---- 投壶 ---- */
.sg-eng-touhu .sg-page { display: flex; flex-direction: column; gap: 8px; overflow: hidden; }
.sg-eng-th-stage { flex: 1; min-height: 110px; width: 100%; position: relative; overflow: hidden; border-radius: 16px; cursor: pointer; background: linear-gradient(#3a2430, #15302f); box-shadow: 0 10px 30px rgba(0, 0, 0, .5); touch-action: manipulation; }
.sg-eng-th-stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; } .sg-eng-th-stage .shade { position: absolute; inset: 0; background: radial-gradient(70% 90% at 66% 46%, rgba(4, 16, 17, 0), rgba(4, 16, 17, .72)), linear-gradient(0deg, rgba(4, 16, 17, .66), rgba(4, 16, 17, 0) 46%); }
.sg-eng-th-stage .who { position: absolute; left: -4%; bottom: 0; top: 4%; width: 38%; background: 50% 0 / cover no-repeat; -webkit-mask: linear-gradient(90deg, #000 50%, transparent 98%), linear-gradient(0deg, transparent, #000 22%, #000 90%, transparent); mask: linear-gradient(90deg, #000 50%, transparent 98%), linear-gradient(0deg, transparent, #000 22%, #000 90%, transparent); -webkit-mask-composite: source-in; mask-composite: intersect; } .sg-eng-th-stage .who.is-f { display: grid; place-items: center; -webkit-mask: none; mask: none; }
.sg-eng-th-stage .pot { position: absolute; left: 78%; bottom: 6%; height: 47%; aspect-ratio: 34 / 64; transform: translateX(-50%); } .pot svg { position: relative; width: 100%; height: 100%; clip-path: polygon(-20% -10%, 120% -10%, 120% 58%, 82% 68%, 70% 82%, 70% 100%, 0 110%); filter: drop-shadow(0 8px 10px rgba(0, 0, 0, .6)); } .pot .sh { position: absolute; left: -30%; right: -30%; bottom: 3%; height: 15%; border-radius: 50%; background: radial-gradient(rgba(0, 0, 0, .7), transparent 70%); } .pot .halo { position: absolute; inset: -30% -70%; background: radial-gradient(rgba(255, 210, 120, .75), transparent 62%); opacity: 0; } .pot.is-hit .halo { animation: sg-th-halo .9s ease-out; } .pot.is-hit svg { animation: sg-th-pot .5s ease-out; }
@keyframes sg-th-halo { 0% { opacity: 0; transform: scale(.5); } 25% { opacity: 1; } 100% { opacity: 0; transform: scale(1.25); } } @keyframes sg-th-pot { 20% { transform: rotate(3deg); } 50% { transform: rotate(-2.4deg); } 75% { transform: rotate(1.2deg); } }
.sg-eng-th-stage .bit { position: absolute; width: 7px; height: 7px; border-radius: 50%; background: radial-gradient(#fff4cf, #ffb63e 60%, rgba(255, 140, 30, 0)); pointer-events: none; }
.sg-eng-th-arrow { position: absolute; left: 0; top: 0; width: min(13vw, 128px); aspect-ratio: 1; margin: calc(min(13vw, 128px) / -2) 0 0 calc(min(13vw, 128px) / -2); pointer-events: none; will-change: transform; } .sg-eng-th-arrow svg { width: 100%; height: 100%; display: block; filter: drop-shadow(0 4px 5px rgba(0, 0, 0, .55)); }
.sg-eng-th-call { position: absolute; left: 50%; top: 12%; transform: translateX(-50%) scale(.7); font: 400 clamp(2rem, 6vw, 4rem)/1 var(--f-title); color: #ffe39a; text-shadow: 0 3px 0 #3a1c08, 0 0 30px rgba(255, 170, 60, .8); pointer-events: none; opacity: 0; transition: opacity .2s, transform .25s cubic-bezier(.2, 1.6, .4, 1); white-space: nowrap; } .sg-eng-th-call.is-on { transform: translateX(-50%); }
.sg-eng-th-call.is-on { opacity: 1; }
.sg-eng-th-meters { flex: none; display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px 10px; align-items: center; font-size: max(var(--fs-min), .88rem); color: var(--ink-2); }
.sg-eng-th-meter { position: relative; height: 18px; border-radius: 9px; background: rgba(150, 180, 160, .096); box-shadow: inset 0 1px 2px rgba(8, 29, 27, .4); overflow: hidden; }
.sg-eng-th-meter::before { content: ""; position: absolute; top: 0; bottom: 0; left: 34.5%; width: 31%; background: rgba(232, 181, 74, .55); }
.sg-eng-th-meter::after { content: ""; position: absolute; top: 0; bottom: 0; left: 43.5%; width: 13%; background: var(--jade); }
.sg-eng-th-meter > i { position: absolute; top: -2px; bottom: -2px; left: calc(var(--p, .5) * 100%); width: 5px; margin-left: -2.5px; border-radius: 3px; background: var(--jd-0); box-shadow: 0 0 0 1.5px rgba(124, 116, 80, .72); z-index: 1; }
.sg-eng-th-meter.is-live { box-shadow: inset 0 1px 2px rgba(8, 29, 27, .4), 0 0 0 2px var(--zhu); }
.sg-eng-th-meter.is-lock > i { background: var(--zhu); }
.sg-eng-th-foot { flex: none; display: flex; align-items: center; gap: 10px; min-height: 48px; }
.sg-eng-th-foot .sg-btn { min-height: 44px; }
.sg-eng-th-score { flex: 1; display: flex; align-items: center; gap: 8px; font-size: max(var(--fs-min), .95rem); }
.sg-eng-th-score b { font-family: var(--f-num); font-size: 1.3rem; }
.sg-eng-th-pips { display: inline-flex; gap: 4px; }
.sg-eng-th-pips i { width: 26px; height: 8px; border-radius: 2px; background: rgba(150, 180, 160, .108); box-shadow: inset 0 0 0 1px rgba(8, 29, 27, .35); }
.sg-eng-th-pips i.is-left { background: var(--zhu); }
`);
  const TH_ZH = ['不中', '依竿', '中壶', '贯耳'];
  function touhu(o) {
    o = o || {};
    ensureCss();
    return new Promise(resolve => {
      const AUTO = 4, N = 3;
      const throws = [], pts = [];
      let phase = 0, angle = 0, power = 0, raf = 0, t0 = performance.now(), done = false, closed = false, busy = false;
      const total = () => Math.min(9, pts.reduce((a, b) => a + b, 0));
      const win = UI().window('engage-touhu', { title: esc(o.title || '投壶'), seal: '壶', info: '三矢投壶：先定方向，再定力道', width: 'min(980px, calc(100vw - 16px))', height: 'min(690px, calc(100vh - 16px))', className: 'sg-eng sg-eng-touhu',
        onClose: () => { closed = true; cancelAnimationFrame(raf); if (live) live.stop(); resolve(done ? total() : throws.length ? total() + (N - throws.length) : AUTO); } });
      const stage = h('div', 'sg-eng-th-stage', null, win.page);
      // 园中夜宴：底是都城的画（灯笼、看客），左边是投壶的人，右边一只细颈瓷壶；箭是画好的那一支
      const me = G() && G().ruler && G().player >= 0 ? G().ruler(G().player) : null, art = me && SG.PaintChar && SG.PaintChar.face(me, 400);
      stage.innerHTML = '<canvas aria-hidden="true"></canvas><i class="shade"></i>' + (art ? '<i class="who" style="background-image:url(' + esc(art) + ')"></i>' : me ? '<div class="who is-f">' + frame(me, 150) + '</div>' : '') +
        '<div class="pot"><i class="sh"></i><i class="halo"></i><svg viewBox="7 0 34 64" aria-hidden="true">' + SG.JadeArt.inner('gr.g.ware') + '</svg></div>';
      let live = null; requestAnimationFrame(() => { try { if (SG.PaintedStage && SG.PaintedStage.live && !closed) live = SG.PaintedStage.live(stage.querySelector('canvas'), 'festival', { who: 'party', night: .4, st: 3, zoom: .8, dy: -2 }); } catch (e) { /* 只有底色 */ } });
      const pot = stage.querySelector('.pot'), arrow = h('div', 'sg-eng-th-arrow', '<svg viewBox="0 0 64 64" aria-hidden="true">' + SG.JadeArt.inner('truce') + '</svg>', stage);
      const call = h('div', 'sg-eng-th-call', '', stage);
      const meters = h('div', 'sg-eng-th-meters', null, win.page);
      h('span', null, '方向', meters); const mA = h('div', 'sg-eng-th-meter', '<i></i>', meters);
      h('span', null, '力道', meters); const mP = h('div', 'sg-eng-th-meter', '<i></i>', meters);
      const foot = h('div', 'sg-eng-th-foot', null, win.page);
      const score = h('div', 'sg-eng-th-score', null, foot);
      const autoB = UI().button(foot, '自动（' + AUTO + ' 筹）', () => { if (busy || done) return; done = true; pts.length = 0; pts.push(AUTO); cancelAnimationFrame(raf); win.close(); }, { kind: 'paper' });
      const actB = UI().button(foot, '定方向', () => act(), { kind: 'seal' });
      const place = (x, y, rot) => { const r = stage.getBoundingClientRect(); arrow.style.transform = 'translate(' + (x * r.width).toFixed(1) + 'px,' + (y * r.height).toFixed(1) + 'px) rotate(' + (rot - 147).toFixed(1) + 'deg)'; };
      const tri = (t, T) => { const u = (t / T) % 2; return u < 1 ? u : 2 - u; };
      const drawScore = () => { score.innerHTML = '<span class="sg-eng-th-pips">' + [0, 1, 2].map(i => '<i class="' + (i >= throws.length ? 'is-left' : '') + '"></i>').join('') + '</span><span>得筹 <b>' + total() + '</b></span>' + (pts.length ? '<span class="sg-eng-sub">' + pts.map(p => TH_ZH[p]).join(' · ') + '</span>' : ''); };
      const rest = () => place(0.3, 0.55, -24);
      function tick(now) {
        if (closed) return;
        const t = (now - t0) / 1000;
        if (phase === 0) { angle = tri(t + 0.31, 1.05); mA.style.setProperty('--p', angle.toFixed(3)); place(0.3, 0.55, -24 - (angle - 0.5) * 40); }
        else if (phase === 1) { power = tri(t + 0.17, 0.86); mP.style.setProperty('--p', power.toFixed(3)); }
        raf = requestAnimationFrame(tick);
      }
      function act() {
        if (closed || busy) return;
        if (done) { win.close(); return; }
        if (phase === 0) { phase = 1; t0 = performance.now(); mA.classList.remove('is-live'); mA.classList.add('is-lock'); mP.classList.add('is-live'); actB.setLabel('定力道'); sfx('ui-press-paper'); return; }
        if (phase === 1) { phase = 2; mP.classList.remove('is-live'); mP.classList.add('is-lock'); fly(); }
      }
      function fly() {
        busy = true; cancelAnimationFrame(raf);
        const ea = (angle - 0.5) * 0.9, ep = (power - 0.5) * 0.9;
        const pt = E() && E().touhuScore ? E().touhuScore([{ angle: ea, power: ep }]) : 0;
        throws.push({ angle: ea, power: ep }); pts.push(pt);
        // 抛物线：落点随力道偏移，弧高随方向
        const x0 = 0.3, y0 = 0.55, x1 = pt >= 2 ? 0.78 : pt === 1 ? 0.78 + (ep >= 0 ? 0.045 : -0.045) : clamp(0.78 + ep * 1.1 + (ep >= 0 ? 0.07 : -0.07), 0.45, 0.97), y1 = pt >= 2 ? 0.5 : pt === 1 ? 0.5 : 0.84;
        const hgt = 0.42 + ea * 0.5;
        const dur = reduced() ? 10 : 620, s = performance.now();
        const step = now => {
          if (closed) return;
          const u = clamp((now - s) / dur, 0, 1);
          const x = x0 + (x1 - x0) * u, y = y0 + (y1 - y0) * u - hgt * 4 * u * (1 - u) * 0.5;
          const dy = (y1 - y0) - hgt * 2 * (1 - 2 * u), dx = (x1 - x0) * 2.4;
          place(x, y, Math.atan2(dy, dx) * 180 / Math.PI);
          if (u < 1) { raf = requestAnimationFrame(step); return; }
          if (pt === 1) place(x1, 0.5, ep >= 0 ? 62 : 118); else if (pt >= 2) place(x1, 0.47, 82 + throws.length * 5);
          { const k = arrow.cloneNode(true); k.classList.add('is-stay'); stage.insertBefore(k, pt >= 2 ? pot : arrow); arrow.style.visibility = 'hidden'; } if (pt && !reduced()) { pot.classList.remove('is-hit'); void pot.offsetWidth; pot.classList.add('is-hit'); burst(pt); }
          call.textContent = TH_ZH[pt]; call.classList.add('is-on');
          sfx(pt >= 2 ? 'ui-stamp' : pt === 1 ? 'ui-press-paper' : 'ui-deny');
          drawScore();
          setTimeout(next, reduced() ? 300 : 900);
        };
        raf = requestAnimationFrame(step);
      }
      function next() {
        if (closed) return;
        call.classList.remove('is-on');
        busy = false;
        if (throws.length >= N) { done = true; autoB.style.display = 'none'; actB.setLabel('收　筹'); win.setInfo('共得 ' + total() + ' 筹'); return; }
        arrow.style.visibility = ''; phase = 0; t0 = performance.now(); mA.classList.remove('is-lock'); mP.classList.remove('is-lock'); mA.classList.add('is-live'); mP.style.setProperty('--p', '.5');
        actB.setLabel('定方向');
        rest(); raf = requestAnimationFrame(tick);
      }
      // 中了：金屑从壶口溅起
      function burst(n) { for (let i = 0; i < 10 + n * 8; i++) { const d = h('i', 'bit', '', stage), a = -Math.PI * (.1 + .8 * Math.random()), v = 60 + Math.random() * 120; d.style.left = '78%'; d.style.top = '50%'; d.animate([{ transform: 'translate(0, 0) scale(1)', opacity: 1 }, { transform: 'translate(' + (Math.cos(a) * v).toFixed(0) + 'px,' + (Math.sin(a) * v).toFixed(0) + 'px) scale(.9)', opacity: 1, offset: .5 }, { transform: 'translate(' + (Math.cos(a) * v * 1.5).toFixed(0) + 'px,' + (Math.sin(a) * v * .7 + 90).toFixed(0) + 'px) scale(.2)', opacity: 0 }], { duration: 700 + Math.random() * 500, easing: 'cubic-bezier(.2,.6,.4,1)' }).onfinish = () => d.remove(); } }
      stage.addEventListener('click', () => act());
      win.onKey = k => { if (k === 'Enter' || k === 'Space') { act(); return true; } return false; };
      mA.classList.add('is-live'); drawScore(); rest();
      raf = requestAnimationFrame(tick);
    });
  }

  // ================================================================ 小游戏：论辩（§13.2）==
  CSS.push(`
/* ---- 论辩 ---- */
.sg-eng-debate .sg-page { position: relative; padding: 0; overflow: hidden; border-radius: 14px; }
.sg-eng-debate canvas { position: absolute; inset: 0; width: 100%; height: 100%; } .db-sh { position: absolute; inset: 0; background: radial-gradient(60% 70% at 50% 40%, rgba(4, 18, 19, .5), rgba(4, 18, 19, .74)), linear-gradient(0deg, rgba(4, 18, 19, .96) 8%, rgba(4, 18, 19, 0) 50%); }
.db-who { position: absolute; top: 0; bottom: 0; width: 36%; transition: filter .3s; } .db-who.is-l { left: 0; } .db-who.is-r { right: 0; } .db-art { position: absolute; inset: 0; background: 50% 0 / cover no-repeat; } .is-l .db-art { -webkit-mask: linear-gradient(90deg, #000 55%, transparent), linear-gradient(0deg, transparent 12%, #000 46%); mask: linear-gradient(90deg, #000 55%, transparent), linear-gradient(0deg, transparent 12%, #000 46%); -webkit-mask-composite: source-in; mask-composite: intersect; } .is-r .db-art { -webkit-mask: linear-gradient(270deg, #000 55%, transparent), linear-gradient(0deg, transparent 12%, #000 46%); mask: linear-gradient(270deg, #000 55%, transparent), linear-gradient(0deg, transparent 12%, #000 46%); -webkit-mask-composite: source-in; mask-composite: intersect; } .db-face { position: absolute; left: 0; right: 0; top: 16%; display: grid; place-items: center; }
.db-nm { position: absolute; bottom: 31%; left: 22px; right: 22px; text-shadow: 0 2px 4px #000, 0 0 16px #000; } .is-r .db-nm { text-align: right; } .db-nm b { display: block; font: 400 2.2rem/1 var(--f-title); color: #fff3d2; white-space: nowrap; } .db-nm span { display: inline-flex; gap: .8rem; margin-top: .4rem; align-items: center; font: 600 1.1rem/1 var(--f-item, var(--f-body)); } .db-nm span i { display: inline-flex; align-items: center; gap: .3rem; font-style: normal; }
.db-who.is-hurt { animation: sg-db-hurt .45s; filter: brightness(.6) saturate(.5); } .db-who.is-up { filter: brightness(1.16) drop-shadow(0 0 26px rgba(255, 196, 100, .6)); } @keyframes sg-db-hurt { 25% { transform: translateX(-9px); } 55% { transform: translateX(8px); } 80% { transform: translateX(-4px); } }
.db-mid { position: absolute; left: 32%; right: 32%; top: 4%; bottom: 31%; display: flex; flex-direction: column; align-items: center; gap: 12px; } .db-score { display: flex; align-items: baseline; gap: 1.1rem; font: 700 3.4rem/1 var(--f-num); text-shadow: 0 3px 8px #000; } .db-score b:first-child { color: #8fe0c0; } .db-score b:last-child { color: #ffab8c; } .db-score small { font: 400 1.05rem/1 var(--f-title); color: #ffe9b8; }
.db-rounds { display: flex; gap: 8px; } .db-rd { width: 54px; padding: 5px 0; border-radius: 12px; display: grid; justify-items: center; gap: 2px; background: rgba(8, 32, 33, .82); box-shadow: inset 0 0 0 1px rgba(200, 190, 140, .25); } .db-rd .ico { width: 34px; height: 34px; } .db-rd.is-win { box-shadow: inset 0 0 0 2px #63d9a4, 0 0 14px rgba(99, 217, 164, .45); } .db-rd.is-lose { box-shadow: inset 0 0 0 2px #ff8f6b, 0 0 14px rgba(255, 120, 80, .4); } .db-rd.is-now { box-shadow: inset 0 0 0 2px #ffd98a; } .db-rd.is-now::before { content: "?"; grid-row: 1 / 3; font: 400 2.2rem/72px var(--f-title); color: #ffe9b8; } .db-rd.is-to { opacity: .5; min-height: 74px; } .db-rd.is-new { animation: sg-db-pop .45s cubic-bezier(.2, 1.7, .4, 1); } @keyframes sg-db-pop { from { transform: scale(2.1); opacity: 0; } }
.db-tell { position: relative; margin-top: auto; padding: 12px 16px; border-radius: 16px; background: rgba(250, 240, 214, .95); color: #2a2012; font: 500 1.08rem/1.35 var(--f-item, var(--f-body)); text-align: center; box-shadow: 0 8px 22px rgba(0, 0, 0, .5); } .db-tell::after { content: ""; position: absolute; right: -11px; top: 45%; border: 6px solid transparent; border-left-color: rgba(250, 240, 214, .95); } .db-tell small { display: block; opacity: .66; font-size: .88rem; } .db-boost { padding: 5px 16px; border-radius: 99px; font: 600 1rem/1.2 var(--f-item, var(--f-body)); color: #3a2204; background: linear-gradient(#ffe49a, #f0b040); box-shadow: 0 0 22px rgba(255, 180, 70, .6); } .db-end { margin: auto; font: 400 2.2rem/1.2 var(--f-title); color: #ffe39a; text-align: center; text-shadow: 0 3px 6px #000; }
.db-cards { position: absolute; left: 0; right: 0; bottom: 0; height: 30%; padding: 0 20px 16px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; align-items: stretch; } .db-c { position: relative; display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 0 12px; padding: 8px 14px; border: 0; border-radius: 16px; cursor: pointer; text-align: left; color: #f3ead0; background: linear-gradient(160deg, rgba(30, 78, 78, .95), rgba(10, 36, 38, .97)); box-shadow: inset 0 0 0 1px rgba(214, 200, 150, .32), 0 8px 20px rgba(0, 0, 0, .45); transition: transform .18s, box-shadow .18s, filter .18s; }
.db-c:hover { transform: translateY(-6px); box-shadow: inset 0 0 0 1.5px #ffd98a, 0 0 24px rgba(255, 196, 100, .4), 0 14px 26px rgba(0, 0, 0, .5); filter: brightness(1.12); } .db-c:active { transform: scale(.98); } .db-c:focus-visible { outline: 3px solid #ffd98a; outline-offset: 2px; } .db-c > .ico { width: min(10vh, 84px); height: min(10vh, 84px); filter: drop-shadow(0 5px 8px rgba(0, 0, 0, .55)); } .db-c b { display: block; font: 400 clamp(1.5rem, 2.3vw, 2.1rem)/1.05 var(--f-title); } .db-c small { display: flex; align-items: center; gap: .5rem; margin-top: .35rem; font: 600 1rem/1 var(--f-item, var(--f-body)); color: #d5dccb; white-space: nowrap; } .db-c small .ico { width: 24px; height: 24px; }
html.sg-short .db-nm b { font-size: 1.3rem; } html.sg-short .db-nm span { font-size: .85rem; } html.sg-short .db-score { font-size: 2rem; } html.sg-short .db-mid { gap: 5px; top: 2%; } html.sg-short .db-rd { width: 34px; padding: 2px 0; } html.sg-short .db-rd .ico { width: 20px; height: 20px; } html.sg-short .db-rd.is-now::before { font-size: 1.2rem; line-height: 42px; } html.sg-short .db-rd.is-to { min-height: 44px; } html.sg-short .db-tell { padding: 4px 10px; font-size: .86rem; } html.sg-short .db-tell small { display: none; } html.sg-short .db-c { padding: 4px 8px; } html.sg-short .db-c > .ico { width: 40px; height: 40px; } html.sg-short .db-c b { font-size: 1.1rem; } html.sg-short .db-c small { font-size: .78rem; } html.sg-short .db-cards { padding: 0 8px 8px; gap: 8px; }
`);
  const ST_ORDER = ['yin', 'yu', 'bo'];
  const ST_STAT = { yin: x => '政 ' + x.pol, yu: x => '智政均 ' + Math.round((x.intel + x.pol) / 2), bo: x => '智 ' + x.intel };
  function debate(me, rival) {
    ensureCss();
    return new Promise(resolve => {
      const S = E().STANCES;
      let st = E().debate({ me: me.id, rival: rival.id });
      const win = UI().window('engage-debate', { title: '论辩', seal: '辩', info: '五合：引经克设喻，设喻克驳难，驳难克引经', width: 'min(1080px, calc(100vw - 16px))', height: 'min(720px, calc(100vh - 16px))', className: 'sg-eng sg-eng-debate',
        onClose: () => { if (live) live.stop(); resolve(st.bonus !== undefined ? st.bonus : 0); } });
      // 左右两幅大像相对，底是文会的画；五合一合一格：上我下敌，赢的绿框、输的红框
      const big = x => { const u = SG.PaintChar && SG.PaintChar.face(x, 400); return u ? '<i class="db-art" style="background-image:url(' + esc(u) + ')"></i>' : '<div class="db-face">' + frame(x, isShort() ? 90 : 170) + '</div>'; }, q = v => (UI().quality ? UI().quality(v) : 'inherit');
      const who = (x, k) => '<div class="db-who is-' + k + '">' + big(x) + '<div class="db-nm"><b>' + esc(x.name) + '</b><span><i>' + icon('intel', 26) + '<em style="font-style:normal;color:' + q(x.intel) + '">' + x.intel + '</em></i><i>' + icon('pol', 26) + '<em style="font-style:normal;color:' + q(x.pol) + '">' + x.pol + '</em></i></span></div></div>';
      win.page.innerHTML = '<canvas aria-hidden="true"></canvas><div class="db-sh"></div>' + who(me, 'l') + who(rival, 'r') + '<div class="db-mid"></div><div class="db-cards"></div>';
      let live = null; requestAnimationFrame(() => { try { if (SG.PaintedStage && SG.PaintedStage.live && win.page.isConnected) live = SG.PaintedStage.live(win.page.querySelector('canvas'), 'wenhui', { st: 3, zoom: .8, dy: -1 }); } catch (e) { /* 只有底色 */ } });
      const $ = c => win.page.querySelector(c), mid = $('.db-mid'), bot = $('.db-cards'), L = $('.db-who.is-l'), R = $('.db-who.is-r');
      [[L, me], [R, rival]].forEach(([el, x]) => { try { if (UI().genTip) UI().tip(el, () => UI().genTip(x)); } catch (e) { /* 无提示 */ } });
      const ICO = { yin: 'book', yu: 'ev-singing-scroll', bo: 'discord' }, val = { yin: x => x.pol, yu: x => Math.round((x.intel + x.pol) / 2), bo: x => x.intel };
      function pick(k) {
        st = E().debate(st, k); const r = st.log[st.log.length - 1]; sfx(r.won > 0 ? 'ui-stamp' : 'ui-press-paper');
        for (const [el, s] of [[L, r.won], [R, -r.won]]) { el.classList.remove('is-hurt', 'is-up'); void el.offsetWidth; if (s) el.classList.add(s > 0 ? 'is-up' : 'is-hurt'); } setTimeout(() => { L.classList.remove('is-hurt', 'is-up'); R.classList.remove('is-hurt', 'is-up'); }, 800); draw(true);
      }
      function draw(fresh) {
        mid.innerHTML = '<div class="db-score"><b>' + st.pts[0] + '</b><small>' + (st.round >= 5 ? '五合已毕' : '第 ' + (st.round + 1) + ' 合 / 5') + '</small><b>' + st.pts[1] + '</b></div><div class="db-rounds">' + [0, 1, 2, 3, 4].map(i => { const r = st.log[i]; return r ? '<div class="db-rd ' + (r.won > 0 ? 'is-win' : r.won < 0 ? 'is-lose' : '') + (fresh && i === st.log.length - 1 ? ' is-new' : '') + '"' + UI().tipAttr('<b>' + S[r.mine].zh + '</b> +' + r.a + '<br><b>' + S[r.rival].zh + '</b> +' + r.b) + '>' + icon(ICO[r.mine], 34) + icon(ICO[r.rival], 34) + '</div>' : '<div class="db-rd ' + (i === st.round ? 'is-now' : 'is-to') + '"></div>'; }).join('') + '</div>';
        if (st.round < 5) {
          if (st.boost) h('div', 'db-boost', '气势已成：下一次克制对手，得分加倍', mid);
          if (st.tell) h('div', 'db-tell', esc(st.tell.text) + '……<small>察言观色，十中六七</small>', mid);
        } else { const b = st.bonus || 0; h('div', 'db-end', b > 0 ? '辩才无碍：策论 +' + b + ' 分' : b < 0 ? '理屈词穷：策论 ' + b + ' 分' : '旗鼓相当：策论不增不减', mid); }
        bot.innerHTML = '';
        if (st.round >= 5) { bot.style.cssText = 'display:grid;grid-template-columns:auto;place-content:center'; UI().button(bot, '继　续', () => win.close(), { kind: 'seal', size: 'big' }); return; }
        ST_ORDER.forEach((k, i) => {
          const b = h('button', 'db-c', icon(ICO[k], 84) + '<span><b>' + S[k].zh + '</b><small><em style="font-style:normal;color:' + q(val[k](me)) + '">' + val[k](me) + '</em><span>克</span>' + icon(ICO[S[k].beats], 24) + S[S[k].beats].zh + '</small></span>', bot);
          b.type = 'button'; b.title = ST_STAT[k](me); b.addEventListener('click', () => pick(k)); b.dataset.key = String(i + 1);
        });
      }
      win.onKey = (k, e) => {
        if (st.round >= 5) { if (k === 'Enter') { win.close(); return true; } return false; }
        const n = '123'.indexOf(e && e.key);
        if (n >= 0) { pick(ST_ORDER[n]); return true; }
        return false;
      };
      draw();
    });
  }

  // ================================================================ 指令：营建 · 通商 · 探索（§8、§9、§12）==
  const strat = ss => ss || (SG.Game && SG.Game.strategy) || null;
  const noTokWhy = () => SG.noHands();
  function spendToken(ss) { const s = strat(ss); if (s && typeof s.useToken === 'function') s.useToken(); else G().tokens = Math.max(0, G().tokens - 1); }
  function refreshAll(ss) { const s = strat(ss); try { if (s && s.refreshAll) s.refreshAll(); else if (SG.Shell && SG.Shell.refresh) SG.Shell.refresh(); } catch (e) { /* 忽略 */ } }
  const PROJ_ICO = { irrigation: 'ev-wave-breach', tuntian: 'harvest', market: 'market', roads: 'caravan', academy: 'book', drill: 'train', walls: 'gate', temple: 'ev-lantern', granary: 'food', forge: 'develop.industry', harbour: 'transport', beacons: 'ev-roof-flame', wonder: 'stageUp' };
  const PROJ_COL = { farms: 'var(--jade)', market: 'var(--ochre)', walls: 'var(--bronze)', academy: 'var(--indigo)', drill: 'var(--zhu)', temple: 'var(--plum)', granary: 'var(--amber)', workshop: 'var(--ember)', harbour: 'var(--teal)', palace: 'var(--gold-lo)' };
  const projDef = id => D().projects.find(p => p.id === id) || null;
  function projFxLines(p) {
    const f = p.fx || {}, L = [], C = E().CFG;
    if (f.harvest) L.push('收成 +' + pc(f.harvest));
    if (f.disasterK) L.push('水旱之灾损失减至 ' + pc(f.disasterK.flood));
    if (f.troopFood) L.push('驻军耗粮 −' + pc(-f.troopFood));
    if (f.income) L.push('金收入 +' + pc(f.income));
    if (f.shopTier) L.push('市场货品高 ' + f.shopTier + ' 档');
    if (f.caravan) L.push('商队利润 +' + pc(f.caravan));
    if (f.caravanRisk) L.push('商队风险减半');
    if (f.caravanTime) L.push('商队往返少 1 个月');
    if (f.intelExp) L.push('智力 ≥ ' + C.exp.academyIntel + ' 的驻将每月经验 +' + f.intelExp);
    if (f.search) L.push('搜索成功率 +' + pc(f.search));
    if (f.revealP) L.push('隐士自来（每月 ' + pc(f.revealP) + '）');
    if (f.wenhui) L.push('文会得分 +' + f.wenhui);
    if (f.train) L.push('训练效果 +' + f.train);
    if (f.recruitTraining) L.push('新兵训练度 +' + f.recruitTraining);
    if (f.tourney) L.push('武林大会加成 +' + f.tourney);
    if (f.defense) L.push('城防 +' + f.defense);
    if (f.defK) L.push('城防 +' + C.projects.beaconsDef);
    if (f.warning) L.push('敌军来犯预先示警');
    if (f.orderTarget) L.push('民心 +' + f.orderTarget + '（长期）');
    if (f.plagueK) L.push('疫病损失减半');
    if (f.festival) L.push('节庆效果 +' + pc(f.festival));
    if (f.disasterFoodK) L.push('灾年粮食损失减半');
    if (f.buyK) L.push('买粮便宜 ' + pc(-f.buyK));
    if (f.sellK) L.push('卖粮多得 ' + pc(f.sellK));
    if (f.devIndustry) L.push('产业开发 +' + pc(f.devIndustry));
    if (f.shopUncommon) L.push('市场多 ' + f.shopUncommon + ' 件良品');
    if (f.recruitCost) L.push('每金得兵 +' + pc(-f.recruitCost));
    if (f.seaCaravan) L.push('海路商队利润 +' + pc(f.seaCaravan));
    if (f.prestigeMonthly) L.push('每月声望 +' + f.prestigeMonthly);
    if (f.wenhuiHost) L.push('可主办文会');
    return L;
  }
  function projMonths(p, x, c, done) {
    const C = E().CFG.projects;
    const rate = x && x.city === c.id && !G().absent(x) ? C.base + x.pol / C.polDiv : C.absent;
    return Math.max(1, Math.ceil((p.work - (done || 0)) / rate));
  }
  // 城里正在营建的那一项 → { p, name, v, months, sup }
  function projNow(c) {
    const pr = E().project(c); if (!pr) return null;
    const p = projDef(pr.id); if (!p) return null;
    const sup = gen(pr.sup);
    return { p, pr, name: E().projectName(pr.id, famOf(c)), v: clamp(pr.work / p.work, 0, 1), months: projMonths(p, sup, c, pr.work), sup };
  }
  const famOf = c => { const d = D(); return (d && d.family[c.culture]) || 'hua'; };
  const leadersIn = c => G().officersIn(c).filter(x => !G().isRuler(x) && !x.moved);
  const leaderWhy = c => { const g = G(), os = g.officersIn(c); if (os.length < 2) return '城中只有一员武将——须留一人守城，无人可领队。'; if (!os.some(x => !g.isRuler(x))) return '君主不能离城，城中没有可领队的部将。'; if (!leadersIn(c).length) return '城中的部将本月都已行动过。'; return null; };
  function whoPick(parent, list, cur, sub, onPick) {
    const box = h('div', 'sg-eng-pick', null, parent);
    const draw = () => {
      box.innerHTML = '';
      for (const x of list) {
        const b = h('button', 'sg-eng-who' + (cur && cur.id === x.id ? ' is-on' : ''), frame(x, 34, { round: true }) + '<span><b>' + esc(x.name) + '</b><br><small>' + sub(x) + '</small></span>', box);
        b.type = 'button';
        b.addEventListener('click', () => { if (cur && cur.id === x.id) return; cur = x; sfx('ui-press-paper'); draw(); onPick(x); });
      }
    };
    draw();
    return box;
  }
  function underWayStrip(parent, label, items) {
    if (!items.length) return null;
    const s = h('div', 'sg-eng-strip', '<b>' + esc(label) + '</b><span class="sg-eng-chips">' + items.join('') + '</span>', parent);
    return s;
  }
  const leftText = until => { const n = until - G().monthIndex; return n <= 1 ? '本月末归' : n + ' 个月后归'; };

  // ---- 营建 ----
  function buildWhy(c) {
    const EE = E();
    if (!EE.projects) return '营建未开启。';
    const now = projNow(c);
    if (now) return '本城正在营建「' + now.name + '」（约 ' + now.months + ' 个月后完工）——一城同时只能有一项工程。';
    const b = EE.buildable(c);
    if (b.length && b.every(x => x.why === '已建成')) return '此城的工程都已建成。';
    if (!G().officersIn(c).length) return '城中无人主持营建。';
    return null;
  }
  function build(c, ssArg, o) {
    o = o || {};
    ensureCss();
    return new Promise(resolve => {
      const g = G(), EE = E();
      let did = false, sel = null, sup = null;
      const win = UI().window('engage-build', { title: '营建', seal: '营', info: '', width: 'min(1160px, calc(100vw - 16px))', height: 'min(740px, calc(100vh - 16px))', className: 'sg-eng sg-eng-build', onClose: () => resolve(did) });
      const setInfo = () => win.setInfo(esc(c.name) + ' · 金 ' + n0(c.gold) + ' · 已建 ' + EE.projects(c).length + ' / ' + D().projects.length + (oneMan() ? '' : ' · 开工耗 1 枚令牌'));
      const now = projNow(c);
      if (now) h('div', 'sg-eng-strip', '<b>营建中</b><span>' + esc(now.name) + '</span>' + UI().brushBar(now.v, 'var(--jade)') + '<span class="sg-eng-sub">' + Math.round(now.pr.work) + ' / ' + now.p.work + ' · 约 ' + now.months + ' 个月' + (now.sup ? ' · 监工 ' + esc(now.sup.name) : '') + '</span>', win.page);
      const cols = h('div', 'sg-eng-cols', null, win.page), list = h('div', 'sg-eng-list', null, cols), det = h('div', 'sg-eng-detail', null, cols);
      const sups = g.officersIn(c).slice().sort((a, b) => b.pol - a.pol || a.id - b.id);
      sup = sups[0] || null;
      const rank = x => (x.ok ? 0 : x.why === '已建成' ? 3 : now && now.p.id === x.id ? 1 : 2);
      const rows = EE.buildable(c).slice().sort((a, b) => rank(a) - rank(b));
      function drawList() {
        list.innerHTML = '';
        for (const x of rows) {
          const p = projDef(x.id), done = x.why === '已建成', cur = now && now.p.id === x.id;
          const b = h('button', 'sg-eng-row' + (sel && sel.id === x.id ? ' is-sel' : '') + (x.ok ? '' : ' is-off'), null, list);
          b.type = 'button';
          b.innerHTML = '<span class="sg-eng-med' + (done ? ' is-done' : '') + '">' + icon(PROJ_ICO[p.id] || 'build', 44) + '</span>' +
            '<span class="sg-eng-row-main"><b>' + esc(x.name) + '</b><small>' + esc(projFxLines(p).slice(0, 2).join('、')) + '</small></span>' +
            '<span class="sg-eng-row-right">' + (done ? '<span class="sg-eng-good">已建成</span>' : cur ? '<span>营建中</span>' : '<b>' + icon('gold', 16) + ' ' + n0(x.cost) + '</b><span>约 ' + x.months + ' 个月</span>') + '</span>';
          b.addEventListener('click', () => { sel = x; sfx('ui-press-paper'); drawList(); drawDet(); });
        }
      }
      function drawDet() {
        det.innerHTML = '';
        if (!sel) { h('div', 'sg-eng-empty', '选一项工程<small>工程完工后长期有效；一城同时只能营建一项。监工的政治越高，工期越短。</small>', det); return; }
        const p = projDef(sel.id), done = sel.why === '已建成';
        h('div', 'sg-eng-hero', '<span class="sg-eng-med is-big">' + icon(PROJ_ICO[p.id] || 'build', 92) + '</span><span><b>' + esc(sel.name) + '</b><small>' + (sel.name !== p.name ? esc(p.name) : '') + '</small></span>', det);
        h('div', 'sg-eng-chips', projFxLines(p).map(t => '<span class="sg-eng-chip is-gain">' + esc(t) + '</span>').join(''), det);
        const months = sup ? projMonths(p, sup, c, 0) : sel.months;
        h('div', 'sg-eng-kv', '<i>花费</i><span>' + icon('gold', 16) + ' <b class="sg-eng-num">' + n0(sel.cost) + '</b>' + (sel.cost < p.cost ? ' <span class="sg-eng-good">（献策减免，原价 ' + n0(p.cost) + '）</span>' : '') + '</span>' +
          '<i>工期</i><span>约 <b class="sg-eng-num">' + months + '</b> 个月（工程量 ' + p.work + '）</span>' +
          (done ? '<i>状态</i><span class="sg-eng-good">已建成</span>' : ''), det);
        if (!done && sups.length) {
          h('div', 'sg-eng-sub', '监工（政治高者快；监工离城则进度减半）', det);
          whoPick(det, sups.slice(0, 6), sup, x => '政 ' + x.pol + ' · ' + projMonths(p, x, c, 0) + ' 月', x => { sup = x; drawDet(); });
        }
        const acts = h('div', 'sg-eng-acts', null, det);
        const why = done ? null : sel.why || noTokWhy();
        if (why && !done) h('span', 'sg-eng-why', esc(why), acts);
        if (!done) {
          const go = UI().button(acts, '开　工', () => {
            const r = EE.startProject(c, sel.id, sup ? sup.id : -1);
            if (!r.ok) { UI().deny(go, esc(r.why || '开不了工。')); return; }
            did = true; spendToken(ssArg);
            UI().toast('<b>' + esc(c.name) + '</b>开始营建「' + esc(sel.name) + '」，约 ' + months + ' 个月完工。', { seal: '营', seconds: 3 });
            refreshAll(ssArg); win.close();
          }, { kind: 'seal' });
          if (why) go.setEnabled(esc(why));
        }
      }
      sel = rows.find(x => x.id === o.select) || rows.find(x => x.ok) || rows[0] || null;
      setInfo(); drawList(); drawDet();
    });
  }

  // ---- 通商 ----
  // 治世：没有令牌，办事的人就是花费
  const oneMan = () => !!(SG.Growth && SG.Growth.on && SG.Growth.on());
  const byTrade = () => !!(SG.GrowthScreen && SG.Trade && SG.Growth.on());
  function caravanWhy(c) {
    if (byTrade()) return null;
    const EE = E(), g = G(), f = c.owner;
    if (!EE.trade) return '商队未开启。';
    const n = EE.caravans(f).length, lim = EE.caravanLimit(f);
    if (n >= lim) return '商队已达上限 ' + lim + ' 支（每 ' + EE.CFG.caravan.perCities + ' 城多 1 支）——等在途的商队归来。';
    const lw = leaderWhy(c); if (lw) return lw;
    if (c.gold < EE.CFG.caravan.investMin) return '本金至少 ' + EE.CFG.caravan.investMin + ' 金，城中金不足。';
    if (!EE.caravanTargets(c).length) return '没有可通商的去处（同文化的己方城之间无利可图，交战之国不通）。';
    return null;
  }
  function caravanChip(cv) { const L = gen(cv.leader), t = cityOf(cv.to); return '<span class="sg-eng-chip">' + icon('caravan', 16) + esc((cityOf(cv.from) || {}).name || '') + ' → ' + esc(t ? t.name : '') + (L ? ' · ' + esc(L.name) : '') + ' · 本金 <b>' + n0(cv.inv) + '</b> · ' + leftText(cv.until) + '</span>'; }
  function caravan(c, ssArg, o) {
    if (byTrade()) return SG.GrowthScreen.open('trade', { from: c.id }).then(() => false);
    o = o || {};
    ensureCss();
    return new Promise(resolve => {
      const g = G(), EE = E(), f = c.owner, C = EE.CFG.caravan;
      let did = false, sel = null, invest = 0;
      const leaders = leadersIn(c).sort((a, b) => b.pol - a.pol || a.id - b.id);
      let leader = leaders[0] || null;
      const win = UI().window('engage-caravan', { title: '通商', seal: '商', info: '', width: 'min(1160px, calc(100vw - 16px))', height: 'min(740px, calc(100vh - 16px))', className: 'sg-eng sg-eng-caravan', onClose: () => resolve(did) });
      win.setInfo(esc(c.name) + ' · 金 ' + n0(c.gold) + ' · 商队 ' + EE.caravans(f).length + ' / ' + EE.caravanLimit(f) + (oneMan() ? '' : ' · 发队耗 1 枚令牌'));
      const way = EE.caravans(f), pacts = EE.pacts(f).filter(p => p.kind === 'trade');
      underWayStrip(win.page, '在途', way.map(caravanChip).concat(pacts.map(p => '<span class="sg-eng-chip is-gold">' + icon('tradepact', 16) + '通商协定：' + esc(facName(p.a === f ? p.b : p.a)) + '（余 ' + (p.until - g.monthIndex) + ' 月，利润 +' + pc(C.pact) + '）</span>')));
      const cols = h('div', 'sg-eng-cols', null, win.page), list = h('div', 'sg-eng-list', null, cols), det = h('div', 'sg-eng-detail', null, cols);
      let targets = [];
      const invMax = () => Math.max(C.investMin, Math.min(EE.investMax(c), Math.floor(c.gold / 10) * 10));
      const expect = (t, inv) => Math.round(inv * ((1 - t.risk) * t.margin - t.risk * C.lostK));
      function reload() { targets = EE.caravanTargets(c, leader); if (sel) sel = targets.find(t => t.city === sel.city) || null; if (!sel) sel = targets[0] || null; }
      function drawList() {
        list.innerHTML = '';
        if (!targets.length) { h('div', 'sg-eng-empty', '无处可去<small>同文化的己方城之间无利可图；交战之国的城不通商旅。</small>', list); return; }
        for (const t of targets) {
          const tc = cityOf(t.city);
          const b = h('button', 'sg-eng-row' + (sel && sel.city === t.city ? ' is-sel' : ''), null, list);
          b.type = 'button';
          b.innerHTML = '<span class="sg-eng-med is-town" style="--gc:' + (fac(t.owner) ? fac(t.owner).color : 'var(--ochre)') + '">' + icon('city', 44) + '</span>' +
            '<span class="sg-eng-row-main"><b>' + esc(tc.name) + (t.foreign ? ' <span class="sg-eng-tag" style="--tc:var(--teal)">异域</span>' : '') + (t.own ? ' <span class="sg-eng-tag" style="--tc:var(--jade)">己城</span>' : '') + '</b><small>' + esc(facName(t.owner)) + ' · ' + t.hops + ' 程' + (t.sea ? ' · 海路' : '') + ' · 利 ' + pc(t.margin) + ' · 险 ' + pc(t.risk) + '</small></span>' +
            '<span class="sg-eng-row-right"><b class="' + (t.expected >= 0 ? 'sg-eng-good' : 'sg-eng-bad') + '">' + sgn(expect(t, Math.min(t.invest, invMax()))) + '</b><span>' + t.months + ' 个月</span></span>';
          b.addEventListener('click', () => { sel = t; sfx('ui-press-paper'); drawList(); drawDet(); });
        }
      }
      function drawDet() {
        det.innerHTML = '';
        h('div', 'sg-eng-sub', '领队（政治高者利厚，武力高者路上稳；领队离城至商队归来）', det);
        if (leaders.length) whoPick(det, leaders.slice(0, 6), leader, x => '政 ' + x.pol + ' · 武 ' + x.war, x => { leader = x; reload(); drawList(); drawDet(); });
        else h('div', 'sg-eng-why', esc(leaderWhy(c) || '无人可领队。'), det);
        if (!sel) return;
        const tc = cityOf(sel.city);
        h('div', 'sg-eng-h', '往 ' + esc(tc.name) + '<small>' + flag(sel.owner) + ' ' + esc(facName(sel.owner)) + '</small>', det);
        const mx = invMax();
        if (!invest || invest > mx) invest = mx;
        const kv = h('div', 'sg-eng-kv', null, det);
        const fill = () => {
          const win2 = Math.round(invest * (1 + sel.margin)), lose = Math.round(invest * C.lostK);
          kv.innerHTML = '<i>路程</i><span>' + sel.hops + ' 程' + (sel.sea ? '（含海路）' : '') + '，往返 <b class="sg-eng-num">' + sel.months + '</b> 个月</span>' +
            '<i>顺利</i><span>得金 <b class="sg-eng-num">' + n0(win2) + '</b> <span class="sg-eng-good">（利 +' + n0(win2 - invest) + '，' + pc(sel.margin) + '）</span></span>' +
            '<i>遇险</i><span>' + pc(sel.risk) + ' 的机会只收回 <b class="sg-eng-num">' + n0(lose) + '</b></span>' +
            '<i>预期</i><span><b class="sg-eng-num ' + (expect(sel, invest) >= 0 ? 'sg-eng-good' : 'sg-eng-bad') + '">' + sgn(expect(sel, invest)) + '</b> 金 · 每月 ' + sgn(Math.round(expect(sel, invest) / sel.months)) + '</span>' +
            '<i>另有</i><span>' + pc(Math.min(1, C.itemP + C.itemHop * sel.hops)) + ' 的机会带回方物' + (sel.foreign ? '；异域归来声望 +' + C.foreignPrestige : '') + (!sel.own ? '；好感 +' + EE.CFG.rel.caravan : '') + '</span>';
        };
        fill();
        const row = h('div', 'sg-eng-remember', '<span>本金</span>', det);
        if (mx > C.investMin) UI().slider(row, { min: C.investMin, max: mx, step: 10, value: invest, label: '本金', format: v => n0(v) + ' 金', onInput: v => { invest = v; fill(); } });
        else h('b', 'sg-eng-num', n0(invest) + ' 金', row);
        const acts = h('div', 'sg-eng-acts', null, det);
        const why = !leader ? leaderWhy(c) || '无人可领队。' : c.gold < C.investMin ? '金不足（本金至少 ' + C.investMin + '）' : EE.caravans(f).length >= EE.caravanLimit(f) ? '商队已达上限 ' + EE.caravanLimit(f) + ' 支。' : noTokWhy();
        if (why) h('span', 'sg-eng-why', esc(why), acts);
        const go = UI().button(acts, '发　队', () => {
          const r = EE.sendCaravan(c, leader, sel.city, invest);
          if (!r.ok) { UI().deny(go, esc(r.why || '发不了队。')); return; }
          did = true; spendToken(ssArg);
          UI().toast('<b>' + esc(leader.name) + '</b>领商队前往' + esc(tc.name) + '，' + sel.months + ' 个月后归来。', { seal: '商', seconds: 3 });
          refreshAll(ssArg); win.close();
        }, { kind: 'seal' });
        if (why) go.setEnabled(esc(why));
      }
      reload();
      if (o.select !== undefined) sel = targets.find(t => t.city === o.select) || sel;
      drawList(); drawDet();
    });
  }

  // ---- 探索 ----
  const SITE_ICO = { mountain: 'develop.land', ruin: 'gate', wild: 'explore', sea: 'transport', holy: 'ev-lantern', mine: 'develop.industry' };
  const SITE_T = { mountain: ['名山', '山', 'var(--jade)'], ruin: ['古迹', '墟', 'var(--bronze)'], wild: ['荒野', '野', 'var(--ochre)'], sea: ['海岛', '海', 'var(--teal)'], holy: ['圣地', '圣', 'var(--plum)'], mine: ['矿山', '矿', 'var(--ember)'] };
  const POOL_ZH = { medicine: '药石', amulet: '护符', music: '乐器', relic: '古器', milbook: '兵书', civbook: '典籍', seal: '印玺', weapon: '兵器', mount: '良马', jewel: '珠玉', armour: '甲胄' };
  const STAT_ZH = { war: '武力', intel: '智力', pol: '政治' };
  function exploreWhy(c) {
    const EE = E(), f = c.owner;
    if (!EE.exped) return '探索未开启。';
    const n = EE.expeditions(f).length, lim = EE.expedLimit(f);
    if (n >= lim) return '探索队已在途（同时至多 ' + lim + ' 支' + (lim < 2 ? '，满 ' + EE.CFG.exped.two + ' 城可派两支' : '') + '）。';
    const lw = leaderWhy(c); if (lw) return lw;
    const ss = EE.sites(f, c);
    if (!ss.some(x => x.hops >= 0)) return '从' + c.name + '出发，' + EE.CFG.exped.maxHops + ' 程之内没有可探访的去处。';
    if (!ss.some(x => x.ok)) { const near = ss.filter(x => x.hops >= 0 && x.why).sort((a, b) => a.cost - b.cost)[0]; return near ? '眼下无处可去：' + near.site.name + '——' + near.why + '。' : '眼下无处可去。'; }
    return null;
  }
  function expedChip(ex) { const L = gen(ex.leader), s = D().sites.find(x => x.id === ex.site); return '<span class="sg-eng-chip">' + icon('explore', 16) + esc(s ? s.name : '') + (L ? ' · ' + esc(L.name) : '') + ' · ' + leftText(ex.until) + '</span>'; }
  function explore(c, ssArg, o) {
    o = o || {};
    ensureCss();
    return new Promise(resolve => {
      const g = G(), EE = E(), f = c.owner, X = EE.CFG.exped;
      let did = false, sel = null;
      const leaders = leadersIn(c).sort((a, b) => (b.intel + b.war) - (a.intel + a.war) || a.id - b.id);
      let leader = leaders[0] || null;
      const win = UI().window('engage-explore', { title: '探索', seal: '探', info: '', width: 'min(1160px, calc(100vw - 16px))', height: 'min(740px, calc(100vh - 16px))', className: 'sg-eng sg-eng-explore', onClose: () => resolve(did) });
      win.setInfo(esc(c.name) + ' · 金 ' + n0(c.gold) + ' · 探索队 ' + EE.expeditions(f).length + ' / ' + EE.expedLimit(f) + ' · 已访 ' + (g.engage.visited || []).length + ' / ' + D().sites.filter(s => g.cityByKey(s.near)).length + (oneMan() ? '' : ' · 出发耗 1 枚令牌'));
      underWayStrip(win.page, '在途', EE.expeditions(f).map(expedChip));
      const cols = h('div', 'sg-eng-cols', null, win.page), list = h('div', 'sg-eng-list', null, cols), det = h('div', 'sg-eng-detail', null, cols);
      const all = EE.sites(f, c).filter(x => x.hops >= 0).sort((a, b) => (a.ok ? 0 : 1) - (b.ok ? 0 : 1) || a.hops - b.hops || (a.site.id < b.site.id ? -1 : 1));
      function drawList() {
        list.innerHTML = '';
        if (!all.length) { h('div', 'sg-eng-empty', '四野茫茫<small>' + X.maxHops + ' 程之内没有可探访的去处。</small>', list); return; }
        for (const x of all) {
          const T = SITE_T[x.site.type] || SITE_T.wild, nc = g.cityByKey(x.site.near);
          const b = h('button', 'sg-eng-row' + (sel && sel.site.id === x.site.id ? ' is-sel' : '') + (x.ok ? '' : ' is-off'), null, list);
          b.type = 'button';
          b.innerHTML = '<span class="sg-eng-med">' + icon(SITE_ICO[x.site.type] || 'explore', 44) + '</span>' +
            '<span class="sg-eng-row-main"><b>' + esc(x.site.name) + (x.site.myth ? ' <span class="sg-eng-tag" style="--tc:var(--plum)">仙</span>' : '') + (x.visited ? ' <span class="sg-eng-tag" style="--tc:var(--ink-3)">已访</span>' : '') + '</b><small>' + T[0] + ' · ' + esc(nc ? nc.name : '') + '附近 · ' + x.hops + ' 程' + (x.why ? ' · <span class="sg-eng-bad">' + esc(x.why) + '</span>' : '') + '</small></span>' +
            '<span class="sg-eng-row-right"><b>' + icon('gold', 16) + ' ' + n0(x.cost) + '</b><span>' + x.months + ' 个月</span></span>';
          b.addEventListener('click', () => { sel = x; sfx('ui-press-paper'); drawList(); drawDet(); });
        }
      }
      function drawDet() {
        det.innerHTML = '';
        h('div', 'sg-eng-sub', '领队（离城至归来；途中或有闪失）', det);
        if (leaders.length) whoPick(det, leaders.slice(0, 6), leader, x => '武 ' + x.war + ' · 智 ' + x.intel, x => { leader = x; drawDet(); });
        else h('div', 'sg-eng-why', esc(leaderWhy(c) || '无人可领队。'), det);
        if (!sel) return;
        const T = SITE_T[sel.site.type] || SITE_T.wild, ty = sel.type, nc = g.cityByKey(sel.site.near);
        h('div', 'sg-eng-h', esc(sel.site.name) + '<small>' + T[0] + ' · ' + esc(nc ? nc.name : '') + '附近</small>', det);
        const it = ty.item || {};
        const rare = Math.min(X.rareMax, (it.rare || 0) + X.rareHop * sel.hops);
        h('div', 'sg-eng-kv', '<i>路程</i><span>' + sel.hops + ' 程，往返 <b class="sg-eng-num">' + sel.months + '</b> 个月，盘缠 ' + icon('gold', 16) + ' <b class="sg-eng-num">' + n0(sel.cost) + '</b></span>' +
          '<i>或得</i><span>金 ' + ty.gold[0] + '–' + ty.gold[1] + '、声望 +' + ty.prestige + (sel.site.myth ? '（仙山再 +' + X.myth + '）' : '') + (ty.virtue ? '、德 +' + ty.virtue : '') + '</span>' +
          '<i>宝物</i><span>' + (ty.pool || []).map(k => POOL_ZH[k] || k).join('、') + '：凡品 ' + pc(it.common) + ' · 良品 ' + pc(it.uncommon) + ' · 珍品 ' + pc(rare) + '</span>' +
          (ty.clue ? '<i>线索</i><span>' + pc(ty.clue * X.clueK) + ' 的机会得藏宝图</span>' : '') +
          '<i>历练</i><span>领队经验 +' + (X.exp + X.expHop * sel.hops) + '（' + (STAT_ZH[ty.exp] || '') + '见长）</span>' +
          '<i>风险</i><span>' + pc(ty.mishap) + ' 的机会途中受伤，无功而返（休养 ' + X.mishapMonths + ' 个月）</span>' +
          (sel.visited ? '<i>旧地</i><span class="sg-eng-mut">已探访过（每 ' + X.revisit + ' 个月可再访）</span>' : ''), det);
        const acts = h('div', 'sg-eng-acts', null, det);
        const why = sel.why || (!leader ? leaderWhy(c) || '无人可领队。' : EE.expeditions(f).length >= EE.expedLimit(f) ? '已有探索队在途。' : noTokWhy());
        if (why) h('span', 'sg-eng-why', esc(why), acts);
        const go = UI().button(acts, '出　发', () => {
          const r = EE.sendExpedition(c, leader, sel.site.id);
          if (!r.ok) { UI().deny(go, esc(r.why || '去不了。')); return; }
          did = true; spendToken(ssArg);
          UI().toast('<b>' + esc(leader.name) + '</b>启程探访' + esc(sel.site.name) + '，' + sel.months + ' 个月后归来。', { seal: '探', seconds: 3 });
          refreshAll(ssArg); win.close();
        }, { kind: 'seal' });
        if (why) go.setEnabled(esc(why));
      }
      sel = all.find(x => x.site.id === o.select) || all.find(x => x.ok) || all[0] || null;
      drawList(); drawDet();
    });
  }

  // ---- 总览：营建 · 商队 · 探索（不耗令牌）----
  function overview(tab) {
    if (tab === 'caravans' && byTrade()) return SG.GrowthScreen.open('trade');
    ensureCss();
    return new Promise(resolve => {
      const g = G(), EE = E(), f = g.player;
      const win = UI().window('engage-overview', { title: '营建 · 商旅', seal: '览', info: esc(g.playerFaction.name) + ' · ' + g.year + '年' + g.month + '月', width: 'min(1160px, calc(100vw - 16px))', height: 'min(740px, calc(100vh - 16px))', className: 'sg-eng sg-eng-over',
        tabs: [{ id: 'projects', label: '营建', icon: 'build' }, { id: 'caravans', label: '商队', icon: 'caravan' }, { id: 'expeditions', label: '探索', icon: 'explore' }], tabValue: tab || 'projects', onTab: t => draw(t), onClose: () => resolve() });
      function draw(t) {
        const P = win.page; P.innerHTML = '';
        const list = h('div', 'sg-eng-list', null, P); list.style.flex = '1';
        if (t === 'projects') {
          for (const c of g.citiesOf(f)) {
            const now = projNow(c), done = EE.projects(c);
            h('div', 'sg-eng-row is-static', '<span class="sg-eng-med">' + icon('city', 44) + '</span><span class="sg-eng-row-main"><b>' + esc(c.name) + '</b><small>' +
              (now ? '营建中：' + esc(now.name) + '（' + Math.round(now.v * 100) + '%，约 ' + now.months + ' 个月' + (now.sup ? '，监工 ' + esc(now.sup.name) : '') + '）' : '眼下没有工程') + '</small>' +
              (now ? '<span class="sg-eng-bar" style="--v:' + now.v.toFixed(3) + '"><i></i></span>' : '') + '</span>' +
              '<span class="sg-eng-row-right"><span class="sg-eng-seals">' + done.map(id => { const p = projDef(id); return '<span class="sg-eng-pseal" title="' + esc(EE.projectName(id, famOf(c))) + '" style="--tc:' + (PROJ_COL[p.anchor] || 'var(--ochre)') + '">' + icon(PROJ_ICO[id] || 'build', 30) + '</span>'; }).join('') + '</span><span>已建 ' + done.length + ' 项</span></span>', list);
          }
        } else if (t === 'caravans') {
          const way = EE.caravans(f), back = g.engage.caravans.filter(x => x.back && x.f === f).slice(-10).reverse();
          if (!way.length && !back.length) h('div', 'sg-eng-empty', '还没有派出过商队<small>在自己的城里用「通商」指令，派一员部将带本金去远方的城——路越远、文化越异，利越厚。</small>', list);
          for (const cv of way) { const L = gen(cv.leader); h('div', 'sg-eng-row is-static', '<span class="sg-eng-med">' + icon('caravan', 44) + '</span><span class="sg-eng-row-main"><b>' + esc((cityOf(cv.from) || {}).name) + ' → ' + esc((cityOf(cv.to) || {}).name) + '</b><small>' + (L ? '领队 ' + esc(L.name) + ' · ' : '') + '本金 ' + n0(cv.inv) + ' · 利 ' + pc(cv.m) + ' · 险 ' + pc(cv.risk) + '</small></span><span class="sg-eng-row-right"><b>' + leftText(cv.until) + '</b><span>' + ymText(cv.until) + '</span></span>', list); }
          for (const cv of back) { const it = cv.item && SG.Items && SG.Items.get ? SG.Items.get(cv.item) : null; h('div', 'sg-eng-row is-static', '<span class="sg-eng-glyph ' + (cv.lost ? 'is-lock' : 'is-done') + '">' + (cv.lost ? '险' : '归') + '</span><span class="sg-eng-row-main"><b>' + esc((cityOf(cv.to) || {}).name) + '</b><small>' + ymText(cv.until) + '归 · 本金 ' + n0(cv.inv) + (it ? ' · 带回' + esc(it.name) : '') + '</small></span><span class="sg-eng-row-right"><b class="' + (cv.ret - cv.inv >= 0 ? 'sg-eng-good' : 'sg-eng-bad') + '">' + sgn(cv.ret - cv.inv) + '</b><span>收回 ' + n0(cv.ret) + '</span></span>', list); }
        } else {
          const way = EE.expeditions(f), back = g.engage.exped.filter(x => x.back && x.f === f && x.res).slice(-10).reverse();
          if (!way.length && !back.length) h('div', 'sg-eng-empty', '还没有派出过探索队<small>用「探索」指令，派一员部将去探访名山、古迹、海岛——带回金、宝物、藏宝图与声望。</small>', list);
          for (const ex of way) { const L = gen(ex.leader), s = D().sites.find(x => x.id === ex.site), T = SITE_T[s.type] || SITE_T.wild; h('div', 'sg-eng-row is-static', '<span class="sg-eng-med">' + icon(SITE_ICO[s.type] || 'explore', 44) + '</span><span class="sg-eng-row-main"><b>' + esc(s.name) + '</b><small>' + (L ? '领队 ' + esc(L.name) + ' · ' : '') + '自' + esc((cityOf(ex.from) || {}).name) + '出发</small></span><span class="sg-eng-row-right"><b>' + leftText(ex.until) + '</b><span>' + ymText(ex.until) + '</span></span>', list); }
          for (const ex of back) { const s = D().sites.find(x => x.id === ex.site), r = ex.res, it = r.item && SG.Items && SG.Items.get ? SG.Items.get(r.item) : null; h('div', 'sg-eng-row is-static', '<span class="sg-eng-glyph ' + (r.mishap ? 'is-lock' : 'is-done') + '">' + (r.mishap ? '伤' : '归') + '</span><span class="sg-eng-row-main"><b>' + esc(s ? s.name : '') + '</b><small>' + ymText(ex.until) + '归 · ' + (r.mishap ? '途中受伤，无功而返' : '金 +' + n0(r.gold) + (it ? ' · 得' + esc(it.name) : '') + (r.clue ? ' · 得藏宝图（' + esc((cityOf(r.clue.city) || {}).name || '') + '）' : '') + (r.prestige ? ' · 声望 +' + r.prestige : '')) + '</small></span>', list); }
        }
      }
      draw(tab || 'projects');
    });
  }

  // ================================================================ 国策（§7）==
  CSS.push(`
/* ---- 国策 ---- */
.sg-eng-slip { flex: none; position: relative; display: flex; flex-direction: column; gap: 5px; padding: 8px 12px 8px 16px; border-radius: 6px; background: linear-gradient(90deg, #14322f, #112b28 12%, #112b28); box-shadow: inset 0 0 0 1.5px rgba(124, 116, 80, .432), inset 5px 0 0 var(--tc, var(--jade)), 0 2px 0 rgba(14, 47, 45, .25); }
.sg-eng-slip-h { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.sg-eng-slip-h > b { font-family: var(--f-display); font-weight: 400; font-size: 1.18rem; letter-spacing: .06em; }
.sg-eng-slip-h > span:last-child { margin-left: auto; font-size: max(var(--fs-min), .84rem); color: var(--ink-3); white-space: nowrap; }
.sg-eng-slip-t { font-size: max(var(--fs-min), .95rem); line-height: 1.45; color: var(--ink); }
.sg-eng-slip-p { display: flex; align-items: center; gap: 8px; font-size: max(var(--fs-min), .84rem); color: var(--ink-2); }
.sg-eng-slip-p .sg-eng-bar { flex: 1; }
.sg-eng-slip-f { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.sg-eng-slip-f .sg-btn { margin-left: auto; min-height: 44px; }
.sg-eng-slip.is-done { background: linear-gradient(90deg, #1f6f55, #15493d 30%, #113a34); }
.sg-eng-slip.is-done::after { content: "功成"; position: absolute; right: 10px; top: 6px; padding: 1px 5px; border-radius: 4px; font-family: var(--f-display); font-size: max(var(--fs-min), .9rem); color: var(--zhu); border: 2px solid var(--zhu); transform: rotate(6deg); }
.sg-eng-colh { flex: none; display: flex; align-items: baseline; gap: 8px; font-family: var(--f-display); font-size: 1.1rem; letter-spacing: .12em; color: var(--ink-2); padding: 0 2px; }
.sg-eng-colh small { font-family: var(--f-body); font-size: max(var(--fs-min), .78rem); letter-spacing: 0; color: var(--ink-3); }
.sg-eng-col { min-height: 0; display: flex; flex-direction: column; gap: 6px; }
/* 顶梁的三枚竹签 */
.sg-eng-mp { position: absolute; left: 50%; bottom: -.1rem; translate: -50% 0; display: flex; gap: .4rem; z-index: 2; }
.sg-eng-mp > i { width: .6rem; height: .6rem; rotate: 45deg; background: linear-gradient(0deg, #5ff0c0 calc(var(--v, 0) * 100%), #0a2628 0); box-shadow: 0 0 0 1.5px #6b6446; }
.sg-eng-mp > i.is-on { box-shadow: 0 0 0 1.5px #6b6446, 0 0 8px rgba(95, 240, 192, .7); }
`);
  const GOAL_ICO = { cityStatGain: 'develop', foodMonths: 'food', hires: 'hire', drilled: 'train', minOrder: 'loyalty', caravans: 'caravan', relation: 'diplomacy', project: 'build', expeditions: 'explore', wenhuiPlace: 'ev-wen-hall', tourneyPlace: 'trophy', items: 'guandao', titled: 'title', levels: 'level', cityLevel: 'stageUp', defense: 'shield', conquer: 'attack' };
  const misIcon = id => { const t = (D().missions || []).find(x => x.id === id); return '<span class="sg-eng-med">' + icon((t && GOAL_ICO[t.goal]) || 'missions', 60) + '</span>'; };
  const TIER_ZH = ['', '易', '中', '难'], TIER_C = ['', 'var(--jade)', 'var(--ochre)', 'var(--zhu)'];
  function rewardChips(R) {
    const out = [];
    if (R.gold) out.push('<span class="sg-eng-chip is-gold">' + icon('gold', 16) + '<b>+' + n0(R.gold) + '</b></span>');
    if (R.prestige) out.push('<span class="sg-eng-chip is-gain">' + icon('prestige', 16) + '声望 <b>+' + R.prestige + '</b></span>');
    if (R.exp) out.push('<span class="sg-eng-chip">经验 <b>+' + R.exp + '</b></span>');
    if (R.item) out.push('<span class="sg-eng-chip">' + (R.item.rare ? '珍品 ' + pc(R.item.rare) + ' · ' : '') + '良品 ' + pc(R.item.uncommon || 0) + '</span>');
    if (R.fame) out.push('<span class="sg-eng-chip is-gain">人望 <b>+' + R.fame + '</b></span>');
    return out.join('');
  }
  function missions() {
    ensureCss();
    return new Promise(resolve => {
      const g = G(), EE = E(), f = g.player, slots = EE.CFG.missions.slots;
      const win = UI().window('engage-missions', { title: '国策', seal: '策', info: '', width: 'min(1160px, calc(100vw - 16px))', height: 'min(740px, calc(100vh - 16px))', className: 'sg-eng sg-eng-missions', onClose: () => { resolve(); refreshAll(); } });
      const cols = h('div', 'sg-eng-cols', null, win.page);
      const colA = h('div', 'sg-eng-col', null, cols), colB = h('div', 'sg-eng-col', null, cols);
      function draw() {
        const act = EE.missions(f), offers = EE.missionOffers(f), done = (g.engage.missions || []).filter(m => m.done).slice(-3).reverse();
        win.setInfo('受命 ' + act.length + ' / ' + slots + ' · 朝议 ' + offers.length + ' 项' + (oneMan() ? '' : ' · 受命不耗令牌'));
        colA.innerHTML = ''; colB.innerHTML = '';
        h('div', 'sg-eng-colh', '受命在身', colA);
        const la = h('div', 'sg-eng-list', null, colA); la.style.flex = '1';
        if (!act.length && !done.length) h('div', 'sg-eng-empty', '眼下没有国策<small>朝廷每三个月提两项建议，取其一（或都不取）。同时至多 ' + slots + ' 项。</small>', la);
        for (const m of act) {
          const p = m.progress || { cur: 0, need: 1 }, v = clamp(p.need ? p.cur / p.need : 0, 0, 1);
          const s = h('div', 'sg-eng-slip', null, la); s.style.setProperty('--tc', TIER_C[m.tier]);
          s.innerHTML = misIcon(m.id) + '<div class="sg-eng-slip-h"><b>' + esc(m.name) + '</b><span class="sg-eng-tag" style="--tc:' + TIER_C[m.tier] + '">' + TIER_ZH[m.tier] + '</span><span>' + (m.left <= 2 ? '<b class="sg-eng-bad">余 ' + m.left + ' 个月</b>' : '余 ' + m.left + ' 个月') + '</span></div>' +
            '<div class="sg-eng-slip-t">' + esc(m.text) + '</div>' +
            '<div class="sg-eng-slip-p"><span class="sg-eng-bar" style="--v:' + v.toFixed(3) + ';--c:' + (v >= 1 ? 'var(--good)' : 'var(--ochre)') + '"><i></i></span><span class="sg-eng-num">' + n0(Math.max(0, p.cur)) + ' / ' + n0(p.need) + '</span>' + (p.fail ? '<span class="sg-eng-bad">已不可成</span>' : v >= 1 ? '<span class="sg-eng-good">月末结算</span>' : '') + '</div>';
          const ft = h('div', 'sg-eng-slip-f', rewardChips(m.reward), s);
          UI().button(ft, '作罢', async () => { if (await UI().confirm('放弃「' + m.name + '」？', '作　罢', '再想想')) { EE.cancelMission(f, m.mid); draw(); } }, { kind: 'ghost', size: 'small' });
        }
        for (const m of done) {
          const s = h('div', 'sg-eng-slip is-done', null, la); s.style.setProperty('--tc', 'var(--good)');
          let name = m.id, text = '';
          try { name = (D().missions.find(x => x.id === m.id) || {}).name || m.id; text = EE.missionText(m); } catch (e) { /* 忽略 */ }
          s.innerHTML = misIcon(m.id) + '<div class="sg-eng-slip-h"><b>' + esc(name) + '</b><span class="sg-eng-tag" style="--tc:' + TIER_C[m.tier] + '">' + TIER_ZH[m.tier] + '</span><span>' + ymText(m.doneAt) + '</span></div><div class="sg-eng-slip-t">' + esc(text) + '</div>';
        }
        h('div', 'sg-eng-colh', '朝议<small>取其一，另一项撤回</small>', colB);
        const lb = h('div', 'sg-eng-list', null, colB); lb.style.flex = '1';
        if (!offers.length) h('div', 'sg-eng-empty', '朝中暂无建议<small>每三个月、或有一席空出时，会有新的提议。</small>', lb);
        const full = act.length >= slots;
        for (const of of offers) {
          const by = gen(of.by);
          const s = h('div', 'sg-eng-slip', null, lb); s.style.setProperty('--tc', TIER_C[of.tier]);
          s.innerHTML = misIcon(of.id) + '<div class="sg-eng-slip-h"><b>' + esc(of.name) + '</b><span class="sg-eng-tag" style="--tc:' + TIER_C[of.tier] + '">' + TIER_ZH[of.tier] + '</span><span>期限 ' + of.months + ' 个月</span></div>' +
            '<div class="sg-eng-slip-t">' + esc(of.text) + '</div>';
          const ft = h('div', 'sg-eng-slip-f', rewardChips(of.reward), s);
          if (by) { const w = h('span', 'sg-eng-by', frame(by, 34, { round: true }), s.querySelector('.sg-eng-slip-h')); s.querySelector('.sg-eng-slip-h').insertBefore(w, s.querySelector('.sg-eng-slip-h').lastChild === w ? s.querySelector('.sg-eng-slip-h').children[2] : null); UI().tip(w, () => '<b>' + esc(by.name) + '</b><br>此议留至 ' + ymOf(of.until).m + ' 月'); }
          const b = UI().button(ft, '受　命', () => { const r = EE.acceptMission(f, of.oid); if (!r.ok) { UI().deny(b, esc(r.why)); return; } sfx('ui-stamp'); UI().toast('受命：<b>' + esc(of.name) + '</b>——' + esc(of.text), { seal: '策', seconds: 3 }); draw(); }, { kind: 'seal', size: 'small' });
          if (full) b.setEnabled('国策已满 ' + slots + ' 项——办成或放弃一项再受命。');
        }
      }
      draw();
    });
  }
  // 顶梁的三枚竹签（桌面）；有提议等着时带角标
  function drawPips() {
    if (typeof document === 'undefined') return;
    const slot = document.querySelector('.sg-missions'); if (!slot) return;
    if (!live()) { if (slot.firstChild) { slot.innerHTML = ''; slot.classList.add('sg-hidden'); } return; }
    const EE = E(), act = EE.missions(), offers = EE.missionOffers().length;
    const key = act.map(m => m.mid + ':' + Math.round(clamp(m.progress.need ? m.progress.cur / m.progress.need : 0, 0, 1) * 10)).join(',') + '|' + offers;
    if (slot._k === key) return;
    const first = slot._k === undefined;
    slot._k = key;
    slot.innerHTML = '';
    const b = h('button', 'sg-btn k-icon sg-eng-mpips', '<span class="sg-ib-face">' + SG.UIIcons.svg('missions') + '</span><span class="sg-ib-lbl">国策</span><span class="sg-eng-mp"></span>', slot); b.type = 'button'; b.setAttribute('aria-label', '国策');
    for (let i = 0; i < EE.CFG.missions.slots; i++) { const m = act[i]; const p = h('i', m ? 'is-on' : '', null, b.lastChild); if (m) p.style.setProperty('--v', clamp(m.progress.need ? m.progress.cur / m.progress.need : 0, 0.12, 1).toFixed(2)); }
    if (offers) h('span', 'sg-badge', String(offers), b);
    b.addEventListener('click', () => { const s = strat(); if (s && s.busy) return; if (s && s.do) s.do(() => missions()); else missions(); });
    try { UI().tip(b, () => '<b>国策</b>　受命 ' + act.length + ' / ' + EE.CFG.missions.slots + (offers ? '<br>朝议有 ' + offers + ' 项建议' : '') + act.map(m => '<br>' + esc(m.name) + '：' + esc(m.text) + '（余 ' + m.left + ' 月）').join('')); } catch (e) { /* 忽略 */ }
    slot.classList.remove('sg-hidden');
    if (first) { try { if (SG.Shell && SG.Shell.fitBeam) SG.Shell.fitBeam(); } catch (e) { /* 忽略 */ } }
  }

  // ================================================================ 外交（§10）==
  CSS.push(`
/* ---- 外交 ---- */
.sg-eng-dip .sg-eng-cols { grid-template-columns: minmax(0, .9fr) minmax(0, 1.1fr); }
.sg-eng-dip-l { min-height: 0; display: flex; flex-direction: column; gap: 6px; }
.sg-eng-dip-l .sg-seg { align-self: flex-start; }
.sg-eng-dip-l .sg-eng-list { flex: 1; }
.sg-eng-rel { display: inline-flex; align-items: center; gap: 6px; }
.sg-eng-relbar { position: relative; display: inline-block; width: 64px; height: 8px; border-radius: 4px; background: rgba(150, 180, 160, .096); }
.sg-eng-relbar::after { content: ""; position: absolute; left: 50%; top: -2px; bottom: -2px; width: 1.5px; background: var(--jd-0); }
.sg-eng-relbar > i { position: absolute; top: 0; bottom: 0; border-radius: 4px; background: var(--c); left: var(--l); width: var(--w); }
.sg-eng-dip-head { display: flex; align-items: center; gap: 10px; }
.sg-eng-dip-head > span:nth-child(2) { flex: 1; min-width: 0; }
.sg-eng-dip-head b { font-family: var(--f-display); font-weight: 400; font-size: 1.3rem; letter-spacing: .05em; }
.sg-eng-dip-head small { display: block; font-size: max(var(--fs-min), .82rem); color: var(--ink-3); }
.sg-eng-dip-rel { text-align: right; font-family: var(--f-num); font-size: 1.6rem; font-weight: 700; line-height: 1; }
.sg-eng-dip-rel small { display: block; font-family: var(--f-body); font-size: max(var(--fs-min), .8rem); font-weight: 400; margin-top: 2px; }
.sg-eng-mood { font-size: max(var(--fs-min), .92rem); color: var(--ink-2); font-style: italic; }
.sg-eng-acts-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.sg-eng-act { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0; min-height: 56px; padding: 3px 4px; border: 0; border-radius: 8px; cursor: pointer; font: inherit; color: var(--ink); background: linear-gradient(180deg, #0d2220, #112b28); box-shadow: inset 0 0 0 1.5px rgba(8, 29, 27, .7), 0 2px 0 rgba(14, 47, 45, .3); }
.sg-eng-act b { font-family: var(--f-display); font-weight: 400; font-size: 1.05rem; letter-spacing: .04em; display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.sg-eng-act b .ico { width: 20px; height: 20px; }
html.sg-en .sg-eng-act b { font-size: .92rem; white-space: normal; text-align: center; line-height: 1.1; }
html.sg-en .sg-eng-act b .ico { flex: none; }
.sg-eng-act small { font-size: max(var(--fs-min), .76rem); color: var(--ink-3); white-space: nowrap; }
.sg-eng-act.is-on { background: #102926; box-shadow: inset 0 0 0 2.5px var(--zhu), 0 2px 0 rgba(14, 47, 45, .3); }
.sg-eng-act.is-off b, .sg-eng-act.is-off small { opacity: .55; }
.sg-eng-act:focus-visible { outline: 3px solid var(--zhu); outline-offset: 1px; }
.sg-eng-cfg { display: flex; flex-direction: column; gap: 5px; padding: 6px 8px; border-radius: 6px; background: rgba(150, 180, 160, .03); }
.sg-eng-cfg .sg-eng-remember { min-height: 40px; }
.sg-eng-cfg .sg-slider { flex: 1; }
.sg-eng-dip-res { padding: 5px 10px; border-radius: 6px; font-size: max(var(--fs-min), .95rem); line-height: 1.5; background: rgba(46, 110, 58, .14); box-shadow: inset 3px 0 0 var(--good); }
.sg-eng-dip-res.is-bad { background: rgba(178, 59, 42, .12); box-shadow: inset 3px 0 0 var(--bad); }
html.sg-short .sg-eng-act { min-height: 48px; }
html.sg-short .sg-eng-dip-rel { font-size: 1.3rem; }
`);
  const PACT_ZH = { marriage: ['婚', 'var(--zhu)', '婚盟'], tribute: ['贡', 'var(--plum)', '岁贡'], protect: ['庇', 'var(--jade)', '庇护'], truce: ['停', 'var(--indigo)', '停战'], trade: ['商', 'var(--ochre)', '通商'], study: ['学', 'var(--indigo)', '学士之约'] };
  const relCol = r => (r >= 30 ? 'var(--good)' : r >= 0 ? 'var(--ochre)' : r > -40 ? 'var(--ember)' : 'var(--bad)');
  const relWord = r => (r >= 60 ? '亲善' : r >= 30 ? '友好' : r >= 0 ? '平平' : r > -40 ? '冷淡' : '敌视');
  function relBar(r) { const w = Math.abs(r) / 2, l = r >= 0 ? 50 : 50 - w; return '<span class="sg-eng-relbar" style="--c:' + relCol(r) + ';--l:' + l + '%;--w:' + w + '%"><i></i></span>'; }
  function pactSeals(f, t) {
    const g = G(), EE = E(), out = [];
    if (g.allied(f, t)) out.push('<span class="sg-eng-pseal" title="同盟" style="--tc:var(--jade)">盟</span>');
    for (const p of EE.pacts(f)) { if (p.a !== t && p.b !== t) continue; const z = PACT_ZH[p.kind]; if (z) out.push('<span class="sg-eng-pseal" title="' + z[2] + '" style="--tc:' + z[1] + '">' + z[0] + '</span>'); }
    if (EE.atWar(f, t)) out.push('<span class="sg-eng-pseal" title="交战" style="--tc:var(--ink)">战</span>');
    return out.length ? '<span class="sg-eng-seals">' + out.join('') + '</span>' : '';
  }
  function moodLine(f, t) {
    const g = G(), EE = E(), r = EE.rel(f, t), n = facName(t), mine = EE.power(f) + 1, theirs = EE.power(t) + 1;
    if (g.allied(f, t) || EE.pactOf(f, t, 'marriage')) return n + '与我军同气连枝。';
    if (EE.atWar(f, t)) return n + '与我军兵戎相见，余怒未消。';
    if (r >= 60) return n + '对我军推心置腹。';
    if (theirs >= 2.5 * mine && r <= 20) return n + '视我军如囊中之物。';
    if (mine >= 2 * theirs && r < 30) return n + '对我军颇为忌惮。';
    if (r >= 30) return n + '对我军颇有好感。';
    if (r >= -10) return n + '对我军不冷不热。';
    if (r > -50) return n + '对我军心存芥蒂。';
    return n + '与我军势同水火。';
  }
  const DIP_ACTS = [['gift', '赠礼', 'gift'], ['ally', '结盟', 'ally'], ['marriage', '联姻', 'marriage'], ['trade', '通商', 'tradepact'], ['tribute', '纳贡', 'tribute'], ['protect', '求庇护', 'shield'], ['demand', '索贡', 'tribute'], ['truce', '停战', 'truce']];
  const diplomacyOn = () => live() && E().diplomacy !== false;
  function diplomacy(o) {
    o = o || {};
    ensureCss();
    return new Promise(resolve => {
      const g = G(), EE = E(), f = g.player, C = EE.CFG, Bal = SG.Balance;
      const from = o.city && o.city.owner === f ? o.city : EE.capitalOf(f) || g.citiesOf(f)[0];
      let did = false, filter = 'near', sel = null, act = 'gift', envoy = null, hostage = null, last = null;
      const P = { gift: 150, ally: Math.min(from.gold, Bal.AllianceGift || 100), tribute: 0, protect: 0, truce: 0 };
      const win = UI().window('engage-diplomacy', { title: '外交', seal: '交', info: '', width: 'min(1160px, calc(100vw - 16px))', height: 'min(740px, calc(100vh - 16px))', className: 'sg-eng sg-eng-dip', onClose: () => resolve(did) });
      const setInfo = () => win.setInfo('自' + esc(from.name) + '遣使 · 金 ' + n0(from.gold) + ' · 声望 ' + n0(EE.prestige(f)) + (oneMan() ? '' : ' · 每次出使耗 1 枚令牌'));
      const cols = h('div', 'sg-eng-cols', null, win.page), Lc = h('div', 'sg-eng-dip-l', null, cols), det = h('div', 'sg-eng-detail', null, cols);
      const near = new Set(EE.neighbors(f));
      const others = g.factions.filter(F => F.alive && F.id !== f);
      const hasPact = t => g.allied(f, t) || EE.pacts(f).some(p => p.a === t || p.b === t);
      if (!others.some(F => near.has(F.id))) filter = 'all';
      const seg = UI().segmented(Lc, [['near', '接壤'], ['pact', '有约'], ['all', '全部 ' + others.length]], filter, v => { filter = v; drawList(); });
      const list = h('div', 'sg-eng-list', null, Lc);
      const envoys = () => [g.ruler(f)].concat(leadersIn(from).sort((a, b) => Math.max(b.intel, b.pol) - Math.max(a.intel, a.pol)).slice(0, 5));
      const params = kind => { const p = { envoy, city: from }; if (kind === 'gift' || kind === 'ally' || kind === 'truce') p.gold = P[kind]; if (kind === 'tribute') p.pay = P.tribute || Math.max(5, Math.round(EE.facInc(f) * C.tribute.share)); if (kind === 'protect') p.pay = P.protect || Math.max(5, Math.round(EE.facInc(f) * C.protect.share)); if (hostage && kind !== 'gift' && kind !== 'trade' && kind !== 'demand') p.hostage = hostage; return p; };
      function rowsOf() {
        let xs = others.filter(F => (filter === 'near' ? near.has(F.id) : filter === 'pact' ? hasPact(F.id) : true));
        xs = xs.slice().sort((a, b) => (near.has(b.id) ? 1 : 0) - (near.has(a.id) ? 1 : 0) || EE.rel(f, b.id) - EE.rel(f, a.id) || a.id - b.id);
        return xs;
      }
      function drawList() {
        list.innerHTML = '';
        const xs = rowsOf();
        if (!xs.length) { h('div', 'sg-eng-empty', filter === 'pact' ? '尚未与任何势力订约' : '没有接壤的势力', list); return; }
        if (!sel || !xs.some(F => F.id === sel.id)) { sel = xs[0]; }
        for (const F of xs) {
          const r = EE.rel(f, F.id), ru = g.ruler(F.id);
          const b = h('button', 'sg-eng-row' + (sel && sel.id === F.id ? ' is-sel' : ''), null, list);
          b.type = 'button';
          b.innerHTML = frame(ru, 38, { round: true }) + '<span class="sg-eng-row-main"><b>' + flag(F.id) + ' ' + esc(F.name) + ' ' + pactSeals(f, F.id) + '</b><small>' + (ru && ru.name !== F.name ? esc(ru.name) + ' · ' : '') + '城 ' + g.cityCount(F.id) + ' · 兵 ' + n0(EE.power(F.id)) + (near.has(F.id) ? ' · 接壤' : '') + '</small></span>' +
            '<span class="sg-eng-row-right"><b style="color:' + relCol(r) + '" class="sg-keepc">' + (r > 0 ? '+' : '') + r + '</b>' + relBar(r) + '</span>';
          b.addEventListener('click', () => { sel = F; last = null; sfx('ui-press-paper'); drawList(); drawDet(); });
        }
      }
      function drawDet() {
        det.innerHTML = ''; setInfo();
        if (!sel) { h('div', 'sg-eng-empty', '选一个势力', det); return; }
        const t = sel.id, r = EE.rel(f, t), ru = g.ruler(t);
        h('div', 'sg-eng-dip-head', frame(ru, isShort() ? 40 : 52) + '<span><b>' + flag(t) + ' ' + esc(sel.name) + '</b><small>' + (ru ? esc(ru.name) + ' · ' : '') + '城 ' + g.cityCount(t) + ' · 兵 ' + n0(EE.power(t)) + '（我 ' + n0(EE.power(f)) + '）</small></span>' +
          '<span class="sg-eng-dip-rel sg-keepc" style="color:' + relCol(r) + '">' + (r > 0 ? '+' : '') + r + '<small>' + relWord(r) + '</small></span>', det);
        const pl = [];
        if (g.allied(f, t)) { const u = g.alliance ? g.alliance[f * g.factions.length + t] : 0; pl.push('<span class="sg-eng-chip is-gain">同盟' + (u > g.monthIndex ? '（余 ' + (u - g.monthIndex) + ' 月）' : '') + '</span>'); }
        for (const p of EE.pacts(f)) { if (p.a !== t && p.b !== t) continue; const z = PACT_ZH[p.kind]; pl.push('<span class="sg-eng-chip is-gold">' + (z ? z[2] : p.kind) + (p.kind === 'tribute' || p.kind === 'protect' ? (p.payer === f ? '：我每月付 ' : '：彼每月付 ') + n0(p.pay) : '') + '（余 ' + (p.until - g.monthIndex) + ' 月）</span>'); }
        if (EE.atWar(f, t)) pl.push('<span class="sg-eng-chip is-cost">交战之余（' + C.rel.warMonths + ' 个月内动过刀兵）</span>');
        h('div', 'sg-eng-chips', '<span class="sg-eng-mood">' + esc(moodLine(f, t)) + '</span>' + pl.join(''), det);
        if (last) h('div', 'sg-eng-dip-res' + (last.ok ? '' : ' is-bad'), (last.p !== undefined && last.p !== null && last.kind !== 'gift' ? '成算 ' + pc(last.p) + '——' : '') + esc(last.text), det);
        // 使者
        const es = envoys();
        if (envoy && !es.some(x => x.id === envoy.id)) envoy = null;
        whoPick(det, es, envoy || es[0], x => (g.isRuler(x) ? '君主亲书' : '智 ' + x.intel + ' · 政 ' + x.pol), x => { envoy = g.isRuler(x) ? null : x; if (hostage && envoy && hostage.id === envoy.id) hostage = null; drawDet(); });
        // 动作
        const grid = h('div', 'sg-eng-acts-grid', null, det);
        for (const [kind, zh, ic] of DIP_ACTS) {
          const why = EE.canPropose(kind, f, t, params(kind));
          const p = kind === 'gift' ? null : EE.chance(kind, f, t, params(kind));
          const b = h('button', 'sg-eng-act' + (act === kind ? ' is-on' : '') + (why ? ' is-off' : ''), '<b>' + icon(ic, 20) + zh + '</b><small>' + (why ? '不可' : kind === 'gift' ? '好感 +' + EE.giftDelta(f, t, P.gift, envoy) : '成算 ' + pc(p)) + '</small>', grid);
          b.type = 'button';
          b.addEventListener('click', () => { act = kind; sfx('ui-press-paper'); drawDet(); });
        }
        // 所选动作
        const cfg = h('div', 'sg-eng-cfg', null, det);
        const kind = act, why0 = EE.canPropose(kind, f, t, params(kind));
        const line = h('div', 'sg-eng-p', null, cfg);
        let cost = 0;
        const say = () => {
          const pp = params(kind), p = kind === 'gift' ? 1 : EE.chance(kind, f, t, pp);
          let s = '';
          if (kind === 'gift') { cost = P.gift; s = '送礼金 <b>' + n0(P.gift) + '</b>：好感 <b class="sg-eng-good">+' + EE.giftDelta(f, t, P.gift, envoy) + '</b>（半年内再送减半；对方城越多，所需越厚）。'; }
          else if (kind === 'ally') { cost = P.ally; s = '礼金 <b>' + n0(P.ally) + '</b>，成算 <b>' + pc(p) + '</b>。事成：同盟 ' + Bal.AllianceMonths + ' 个月，好感 +' + C.rel.ally + '、声望 +' + C.prestige.alliance + '。'; }
          else if (kind === 'marriage') { cost = C.marriage.cost + C.marriage.costPerCity * g.cityCount(f); s = '聘礼 <b>' + n0(cost) + '</b>（不成不退），成算 <b>' + pc(p) + '</b>。事成：婚盟 ' + C.marriage.months + ' 个月（互不侵犯并同盟），好感 +' + C.rel.marriage + '、两家声望 +' + C.prestige.marriage + '。一局至多联姻 ' + C.marriage.max + ' 次。'; }
          else if (kind === 'trade') { cost = 0; s = '不花钱，成算 <b>' + pc(p) + '</b>。事成：通商协定 ' + C.trade.months + ' 个月——往其城的商队利润 +' + pc(C.caravan.pact) + '，相邻之城收入 +' + pc(C.trade.income) + '，好感 +' + C.rel.trade + '。'; }
          else if (kind === 'tribute') { cost = 0; s = '每月纳金 <b>' + n0(pp.pay) + '</b>，共 ' + C.tribute.months + ' 个月，换对方不犯我境。成算 <b>' + pc(p) + '</b>。付不出则约废、好感 ' + C.tribute.breakRel + '。'; }
          else if (kind === 'protect') { cost = 0; s = '奉表称藩，每月纳金 <b>' + n0(pp.pay) + '</b>，共 ' + C.protect.months + ' 个月。事成：' + esc(sel.name) + '不犯我境，<b>兵力不及' + esc(sel.name) + '的诸侯也不敢来攻</b>。成算 <b>' + pc(p) + '</b>。只有不超过 ' + C.protect.maxCities + ' 座城的小国、向兵力 ' + C.protect.ratio + ' 倍于己的接壤强国才能求；期满前 ' + C.protect.renew + ' 个月可续约；付不出则约废、好感 ' + C.protect.breakRel + '。'; }
          else if (kind === 'demand') { cost = 0; s = '以兵威迫其岁岁纳贡（约其收入的 ' + pc(C.tribute.share) + '，' + C.tribute.months + ' 个月，期间互不侵犯）。成算 <b>' + pc(p) + '</b>；被拒则好感 ' + C.demand.refuseRel + '。'; }
          else if (kind === 'truce') { cost = P.truce; s = '罢兵休战' + (P.truce ? '，另赠金 <b>' + n0(P.truce) + '</b>（不成不退）' : '') + '。成算 <b>' + pc(p) + '</b>。事成：' + C.truce.months + ' 个月互不侵犯，好感 +' + C.rel.truce + '、声望 +' + C.prestige.truce + '。'; }
          line.innerHTML = s;
        };
        say();
        const slide = (key, min, max, step, label) => { if (max <= min) return; const row = h('div', 'sg-eng-remember', '<span>' + label + '</span>', cfg); UI().slider(row, { min, max, step, value: clamp(P[key], min, max), label, format: v => n0(v) + ' 金', onInput: v => { P[key] = v; say(); }, onCommit: () => drawDet() }); };
        if (kind === 'gift') { P.gift = clamp(P.gift, C.gift.min, Math.max(C.gift.min, from.gold)); slide('gift', C.gift.min, Math.max(C.gift.min, Math.min(from.gold, 600)), 10, '礼金'); }
        if (kind === 'ally') slide('ally', 0, Math.min(from.gold, 600), 10, '礼金');
        if (kind === 'truce') slide('truce', 0, Math.min(from.gold, 800), 10, '赠金');
        if (kind === 'tribute') { const inc = EE.facInc(f), lo = Math.max(5, Math.round(inc * C.tribute.shareLo)), hi = Math.max(lo + 5, Math.round(inc * C.tribute.shareHi)); if (!P.tribute) P.tribute = clamp(Math.round(inc * C.tribute.share), lo, hi); slide('tribute', lo, hi, 1, '月贡'); }
        if (kind === 'protect') { const inc = EE.facInc(f), lo = Math.max(5, Math.round(inc * C.protect.shareLo)), hi = Math.max(lo + 5, Math.round(inc * C.protect.shareHi)); if (!P.protect) P.protect = clamp(Math.round(inc * C.protect.share), lo, hi); slide('protect', lo, hi, 1, '月金'); }
        if (kind === 'ally' || kind === 'marriage' || kind === 'tribute' || kind === 'protect' || kind === 'truce') {
          const hs = leadersIn(from).filter(x => !envoy || x.id !== envoy.id);
          if (hs.length && g.officersIn(from).length >= 2) {
            const row = h('div', 'sg-eng-remember', '<span>质子（成算 +' + pc(C.hostage.base) + ' 起；约满归来）</span>', cfg);
            UI().segmented(row, [['', '不遣']].concat(hs.slice(0, 3).map(x => [String(x.id), x.name])), hostage ? String(hostage.id) : '', v => { hostage = v === '' ? null : gen(+v); drawDet(); });
          }
        }
        const acts = h('div', 'sg-eng-acts', null, det);
        const why = why0 || (cost > from.gold ? '金不足（' + from.name + '有金 ' + n0(from.gold) + '）。' : noTokWhy());
        if (why) h('span', 'sg-eng-why', esc(why), acts);
        const go = UI().button(acts, '遣　使', () => {
          const res = EE.propose(kind, f, t, params(kind));
          if (res.ok === false && res.p === undefined && res.d === undefined) { UI().deny(go, esc(res.text || '办不成。')); return; }
          did = true; spendToken(o.ss);
          if (hostage && res.ok) hostage = null;
          last = { ok: !!res.ok, text: res.text || '', p: res.p, kind };
          refreshAll(o.ss);
          drawList(); drawDet();
        }, { kind: 'seal' });
        if (why) go.setEnabled(esc(why));
      }
      if (o.target !== undefined && fac(o.target) && o.target !== f) { sel = fac(o.target); if (!near.has(sel.id)) { filter = 'all'; seg.set('all'); } }
      if (o.act) act = o.act;
      drawList(); drawDet();
    });
  }

  // ================================================================ 人物关系（§11.4；人物菜单的「关系」页）==
  CSS.push(`
/* ---- 关系 ---- */
.sg-eng-bonds { display: flex; flex-direction: column; gap: 8px; }
.sg-eng-bond { display: grid; grid-template-columns: 54px auto minmax(0, 1fr) auto; align-items: center; gap: 4px 10px; min-height: 56px; padding: 6px 10px; border-radius: 6px; background: rgba(14, 35, 32, .9); box-shadow: inset 0 0 0 1.5px rgba(124, 116, 80, .36), 0 2px 0 rgba(14, 47, 45, .2); }
.sg-eng-bond svg.ln { width: 54px; height: 22px; display: block; }
.sg-eng-bond-main { min-width: 0; }
.sg-eng-bond-main b { font-family: var(--f-display); font-weight: 400; font-size: 1.12rem; }
.sg-eng-bond-main small { display: block; font-size: max(var(--fs-min), .82rem); color: var(--ink-3); line-height: 1.4; }
.sg-eng-bond-aff { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; font-size: max(var(--fs-min), .8rem); color: var(--ink-3); white-space: nowrap; }
.sg-eng-bond-aff .sg-eng-relbar { width: 72px; }
.sg-eng-bondkey { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 12px; padding-top: 8px; border-top: 1px dashed rgba(124, 116, 80, .324); font-size: max(var(--fs-min), .8rem); color: var(--ink-3); }
.sg-eng-bondkey span { display: inline-flex; align-items: center; gap: 4px; }
.sg-eng-bondkey svg { width: 30px; height: 12px; }
`);
  const BOND_LINE = {
    sworn: s => '<path d="M2 8 H' + (s - 2) + ' M2 14 H' + (s - 2) + '" stroke="#b23b2a" stroke-width="2.5"/>',
    spouse: s => '<path d="M2 11 H' + (s - 2) + '" stroke="#c9952c" stroke-width="3.5"/><circle cx="' + s / 2 + '" cy="11" r="4" fill="#f2c45c" stroke="#1d1418" stroke-width="1.2"/>',
    friend: s => '<path d="M2 11 Q' + s / 4 + ' 3 ' + s / 2 + ' 11 T' + (s - 2) + ' 11" fill="none" stroke="#3f8f63" stroke-width="2.5"/>',
    mentor: s => '<path d="M2 11 H' + (s - 9) + '" stroke="#3f6fa3" stroke-width="2.5" stroke-dasharray="5 3"/><path d="M' + (s - 10) + ' 6 L' + (s - 2) + ' 11 L' + (s - 10) + ' 16Z" fill="#3f6fa3"/>',
    kin: s => '<path d="M2 11 H' + (s - 2) + '" stroke="#7d7468" stroke-width="2.5"/>',
    rival: s => '<path d="M2 11 H' + (s - 2) + '" stroke="#7a4a8c" stroke-width="2.5"/><path d="M' + (s / 2 - 5) + ' 5 L' + (s / 2 + 5) + ' 17 M' + (s / 2 + 5) + ' 5 L' + (s / 2 - 5) + ' 17" stroke="#7a4a8c" stroke-width="2.2"/>',
    feud: s => '<path d="M2 11 L' + s * 0.2 + ' 5 L' + s * 0.35 + ' 17 L' + s * 0.5 + ' 5 L' + s * 0.65 + ' 17 L' + s * 0.8 + ' 5 L' + (s - 2) + ' 11" fill="none" stroke="#1d1418" stroke-width="2.2"/>',
  };
  const bondLine = (k, w) => '<svg class="ln" viewBox="0 0 ' + (w || 54) + ' 22" aria-hidden="true">' + (BOND_LINE[k] || BOND_LINE.kin)(w || 54) + '</svg>';
  const BOND_COL = { sworn: 'var(--zhu)', spouse: 'var(--gold-lo)', friend: 'var(--jade)', mentor: 'var(--indigo)', kin: '#7d7468', rival: 'var(--plum)', feud: 'var(--ink)' };
  function bondEffect(b, x) {
    const B = E().CFG.bonds, X = E().CFG.exp;
    switch (b.kind) {
      case 'sworn': return '同阵：攻 +' + pc(B.atk.sworn) + '、守 +' + pc(B.def.sworn) + '；兄弟有失则义愤 +' + pc(B.yifen) + '；忠诚难动摇';
      case 'spouse': return '同阵：攻 +' + pc(B.atk.spouse) + '；忠诚难动摇';
      case 'friend': return '同阵：攻 +' + pc(B.atk.friend);
      case 'kin': return '血脉相连：不易被拉拢';
      case 'mentor': return (b.mentor === x.id ? '为师' : '为徒') + '：同城时弟子每月经验 +' + X.mentor;
      case 'rival': return '对阵时：攻 +' + pc(B.atk.rival) + '，彼此伤得更重';
      case 'feud': return '同阵：攻 −' + pc(-B.atk.feud) + '、守 −' + pc(-B.def.feud);
      default: return '';
    }
  }
  function bondsTab(page, x) {
    ensureCss();
    const g = G(), EE = E(), isR = g.isRuler(x);
    h('div', 'sg-sec', '忠　诚', page);
    h('div', 'sg-ov-loy', '<span class="sg-heart' + (!isR && x.loyalty < 60 ? ' is-low' : '') + '">' + icon('loyalty', 26) + '<b class="sg-num">' + (isR ? 100 : x.loyalty) + '</b></span>' +
      '<span class="sg-muted">' + (isR ? '君主' : x.loyalty >= 90 ? '忠心耿耿' : x.loyalty >= 70 ? '尚称忠诚' : x.loyalty >= 60 ? '心有动摇' : '恐生异心') + '</span>', page);
    h('div', 'sg-sec', '羁　绊', page);
    const bonds = live() && EE.bonds !== false ? EE.bondsOf(x) : [];
    const box = h('div', 'sg-eng-bonds', null, page);
    if (!bonds.length) h('div', 'sg-eng-empty', icon('bonds', 40) + '<div>尚无羁绊</div><small>同城共事日久、并肩得胜、切磋宴饮，情谊渐生：亲密 ' + EE.CFG.bonds.friendAt + ' 成知交，结义须 ' + EE.CFG.bonds.oathAt + '。</small>', box);
    for (const b of bonds) {
      const y = b.gen; if (!y) continue;
      const other = y.faction !== x.faction && y.faction >= 0;
      h('div', 'sg-eng-bond', bondLine(b.kind) + frame(y, 40, { round: true }) +
        '<span class="sg-eng-bond-main"><b>' + esc(y.name) + '</b> <span class="sg-eng-tag" style="--tc:' + BOND_COL[b.kind] + '">' + (BOND_ZH[b.kind] || b.kind) + '</span>' + (y.dead ? ' <span class="sg-eng-mut">（已故）</span>' : other ? ' ' + flag(y.faction) + '<span class="sg-eng-mut">' + (facName(y.faction) !== y.name ? esc(facName(y.faction)) : '君主') + '</span>' : '') +
        '<small>' + esc(bondEffect(b, x)) + (b.since ? ' · ' + ymText(b.since) + '结缘' : '') + '</small></span>' +
        '<span class="sg-eng-bond-aff"><span>亲密 <b class="sg-eng-num">' + (b.aff > 0 ? '+' : '') + Math.round(b.aff || 0) + '</b></span>' + relBar(clamp(b.aff || 0, -100, 100)) + '</span>', box);
    }
    const rest = live() && EE.bonds !== false ? EE.affinitiesOf(x).filter(a => !a.kind && Math.abs(a.aff) >= 10).slice(0, 5) : [];
    if (rest.length) {
      h('div', 'sg-sec', '交　情', page);
      const box2 = h('div', 'sg-eng-bonds', null, page);
      for (const a of rest) h('div', 'sg-eng-bond', '<span></span>' + frame(a.gen, 36, { round: true }) + '<span class="sg-eng-bond-main"><b>' + esc(a.gen.name) + '</b><small>' + (a.aff > 0 ? '日渐亲近（' + EE.CFG.bonds.friendAt + ' 成知交）' : '渐生嫌隙（' + EE.CFG.bonds.feudAt + ' 成仇隙）') + '</small></span>' +
        '<span class="sg-eng-bond-aff"><span>亲密 <b class="sg-eng-num">' + (a.aff > 0 ? '+' : '') + Math.round(a.aff) + '</b></span>' + relBar(clamp(a.aff, -100, 100)) + '</span>', box2);
    }
    h('div', 'sg-eng-bondkey', Object.keys(BOND_LINE).map(k => '<span>' + bondLine(k, 30).replace('class="ln"', '') + BOND_ZH[k] + '</span>').join('') + '<span>同阵加成合计至多 ' + pc(EE.CFG.bonds.cap) + '</span>', page);
  }

  // ================================================================ 功业 · 天下榜 · 年鉴 · 图鉴 · 胜利之路（§14–§16）==
  CSS.push(`
/* ---- 功业堂 ---- */
.sg-eng-hall .sg-page { display: flex; flex-direction: column; gap: 8px; }
.sg-eng-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 6px; }
.sg-eng-feat { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px 8px; align-items: center; padding: 6px 8px; border-radius: 6px; background: rgba(14, 35, 32, .9); box-shadow: inset 0 0 0 1.5px rgba(124, 116, 80, .288); }
.sg-eng-feat.is-done { background: rgba(15, 39, 36, .95); box-shadow: inset 0 0 0 1.5px var(--zhu), 0 2px 0 rgba(14, 47, 45, .2); }
.sg-eng-feat-seal { grid-row: 1 / span 2; width: 38px; height: 38px; display: grid; place-items: center; border-radius: 7px; font-family: var(--f-display); font-size: 1.25rem; line-height: 1; color: rgba(246, 236, 214, .75); border: 2px dashed rgba(8, 29, 27, .3); }
.sg-eng-feat.is-done .sg-eng-feat-seal { color: #fff3e2; background: var(--zhu); border: 2px solid var(--zhu-lo); transform: rotate(-4deg); box-shadow: inset 0 0 0 1.5px rgba(124, 116, 80, .36); }
.sg-eng-feat.is-medal:not(.is-done) .sg-eng-feat-seal { color: var(--gold-lo); border: 2px solid var(--gold-lo); }
.sg-eng-feat b { font-family: var(--f-display); font-weight: 400; font-size: 1.06rem; letter-spacing: .04em; line-height: 1.2; }
.sg-eng-feat small { grid-column: 2; font-size: max(var(--fs-min), .78rem); color: var(--ink-3); line-height: 1.35; }
.sg-eng-sech { display: flex; align-items: baseline; gap: 8px; margin-top: 4px; font-family: var(--f-display); font-size: 1.12rem; letter-spacing: .14em; color: var(--ink-2); border-bottom: 1.5px solid rgba(124, 116, 80, .324); padding-bottom: 2px; }
.sg-eng-sech small { font-family: var(--f-body); font-size: max(var(--fs-min), .8rem); letter-spacing: 0; color: var(--ink-3); }
.sg-eng-rank { flex: none; width: 34px; height: 34px; display: grid; place-items: center; border-radius: 50%; font-family: var(--f-num); font-size: 1.05rem; font-weight: 700; color: var(--ink); background: rgba(150, 180, 160, .06); }
.sg-eng-rank.r1, .sg-eng-rank.r2, .sg-eng-rank.r3 { background: none; font: 400 2rem/1 var(--f-title); color: #ffd766; text-shadow: 0 2px 0 #5a3408, 0 0 14px rgba(255, 190, 70, .7); } .sg-eng-rank.r2 { color: #e2ecf2; text-shadow: 0 2px 0 #34434c, 0 0 12px rgba(200, 224, 240, .5); } .sg-eng-rank.r3 { color: #f0a672; text-shadow: 0 2px 0 #5a2c10, 0 0 12px rgba(240, 150, 90, .5); }
.sg-eng-spark { width: 72px; height: 26px; flex: none; }
.sg-eng-tiles { display: flex; flex-wrap: wrap; gap: 6px; }
.sg-eng-tile { display: flex; flex-direction: column; align-items: center; gap: 2px; width: 74px; padding: 5px 2px 3px; border-radius: 6px; background: rgba(14, 35, 32, .9); box-shadow: inset 0 0 0 1.5px rgba(124, 116, 80, .324); font-size: max(var(--fs-min), .78rem); text-align: center; line-height: 1.25; }
.sg-eng-tile .ico, .sg-eng-tile .sg-frame { width: 40px; height: 40px; }
.sg-eng-tile.is-unk { opacity: .5; }
.sg-eng-tile.is-unk .ico { filter: grayscale(1) brightness(.6); }
.sg-eng-nums { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
.sg-eng-nums > div { display: flex; flex-direction: column; align-items: center; gap: 1px; padding: 6px 4px; border-radius: 6px; background: rgba(14, 35, 32, .9); box-shadow: inset 0 0 0 1.5px rgba(124, 116, 80, .324); font-size: max(var(--fs-min), .8rem); color: var(--ink-3); }
.sg-eng-nums b { font-family: var(--f-num); font-size: 1.35rem; color: var(--ink); line-height: 1.1; }
.sg-eng-cal { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 3px; }
.sg-eng-cal > span { display: flex; flex-direction: column; align-items: center; justify-content: flex-start; gap: 1px; min-height: 44px; padding: 3px 1px; border-radius: 5px; background: rgba(150, 180, 160, .036); font-size: max(var(--fs-min), .74rem); color: var(--ink-3); text-align: center; line-height: 1.2; }
.sg-eng-cal > span.is-on { background: rgba(232, 181, 74, .35); color: var(--ink); box-shadow: inset 0 0 0 1.5px var(--gold-lo); }
.sg-eng-cal > span.is-now { box-shadow: inset 0 0 0 2px var(--zhu); }
.sg-eng-cal b { font-family: var(--f-num); font-size: max(var(--fs-min), .85rem); }
.sg-eng-conds { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px; }
.sg-eng-cond { position: relative; display: flex; align-items: center; gap: 12px; padding: 10px 14px; border-radius: 14px; background: linear-gradient(160deg, rgba(20, 62, 58, .7), rgba(8, 30, 30, .75)); box-shadow: inset 0 0 0 1px rgba(150, 160, 120, .22); font: 600 max(var(--fs-min), 1rem)/1.3 var(--f-item, var(--f-body)); }
.sg-eng-cond .ico { flex: none; width: 60px; height: 60px; filter: grayscale(.85) brightness(.62) drop-shadow(0 4px 6px rgba(0, 0, 0, .5)); } .sg-eng-cond.is-ok .ico { filter: drop-shadow(0 4px 6px rgba(0, 0, 0, .5)) drop-shadow(0 0 10px rgba(110, 230, 170, .55)); } .sg-eng-cond.is-ok { background: linear-gradient(160deg, rgba(38, 118, 92, .75), rgba(12, 46, 42, .8)); box-shadow: inset 0 0 0 1.5px rgba(120, 226, 172, .6), 0 0 18px rgba(80, 210, 150, .22); }
.sg-eng-cond small { display: block; margin-top: 3px; color: var(--ink-3); font-size: max(var(--fs-min), .86rem); font-weight: 400; } html.sg-short .sg-eng-cond { padding: 6px 8px; gap: 8px; } html.sg-short .sg-eng-cond .ico { width: 38px; height: 38px; }
html.sg-short .sg-eng-grid { grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); }
html.sg-short .sg-eng-nums b { font-size: 1.15rem; }
/* ---- 胜利 ---- */
.sg-eng-vic .sg-page { display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center; overflow-y: auto; }
.sg-eng-vic .sg-eng-illo { flex: 1 1 auto; align-self: stretch; min-height: 210px; --is: 120px; } .sg-eng-vic .sg-eng-illo-ic { display: none; }
.sg-eng-vic-t { position: absolute; left: 4%; right: 4%; top: 12%; z-index: 3; font: 400 clamp(2.4rem, 6.4vw, 5.6rem)/1.05 var(--f-ink, var(--f-title)); color: #ffe39a; text-shadow: 0 4px 0 #4a1408, 0 0 34px rgba(255, 150, 50, .75), 0 0 70px rgba(0, 0, 0, .8); animation: sg-vic-in .9s cubic-bezier(.2, 1.4, .4, 1) both; } @keyframes sg-vic-in { from { opacity: 0; transform: scale(1.7); filter: blur(8px); } }
.sg-eng-vic .sg-eng-p { max-width: 36em; font-size: 1.02rem; }
html.sg-short .sg-eng-vic .sg-eng-illo { min-height: 120px; }
`);
  const ACH_CAT = { dom: '内政', eco: '货殖', dip: '邦交', cul: '文教', col: '珍藏', ppl: '人物', mil: '武功', exp: '游历' };
  function achDesc(a) {
    const [k, v] = String(a.cond).split(':'), n = v === undefined ? 1 : v;
    const lv = i => (SG.Econ && SG.Econ.levelName ? SG.Econ.levelName(+i) : '名城');
    switch (k) {
      case 'cityStat999': return '一城的土地、产业或町达到 999';
      case 'cityLevel': return '一城升为' + lv(n);
      case 'cityPop': return '一城人口达 ' + n0(+n);
      case 'allOrder': return '所有城池民心 ≥ ' + n;
      case 'cityOrder': return '一城民心 ≥ ' + n;
      case 'harvestTotal': return '累计收粮 ' + n0(+n);
      case 'projects': return '建成工程 ' + n + ' 项';
      case 'wonder': return '建成奇观';
      case 'reliefs': return '赈济灾民 ' + n + ' 次';
      case 'goldTotal': return '累计收金 ' + n0(+n);
      case 'caravans': return '商队归来 ' + n + ' 次';
      case 'caravanFamilies': return '商队到过 ' + n + ' 种异域';
      case 'tradeProfit': return '商队累计获利 ' + n0(+n);
      case 'pacts': return '同时与 ' + n + ' 家有约';
      case 'marriages': return '联姻 ' + n + ' 次';
      case 'tributaries': return n + ' 家向我纳贡';
      case 'relAll': return '与天下诸侯好感皆 ≥ ' + n + '（或有约）';
      case 'truces': return '订立停战 ' + n + ' 次';
      case 'farRel': return '与万里之外的势力好感 ≥ ' + n;
      case 'wenhuiWin': return '文会夺魁 ' + n + ' 次';
      case 'grandFestivals': return '盛大节庆 ' + n + ' 次';
      case 'sages': return '礼遇高士 ' + n + ' 次';
      case 'event': return v === 'yuedan' ? '得月旦评品题' : v === 'shuijing' ? '得水镜先生荐才' : '遇见奇事';
      case 'itemsOwned': return '拥有宝物 ' + n + ' 件';
      case 'rareOwned': return '拥有珍品 ' + n + ' 件';
      case 'epicOwned': return '拥有神品 ' + n + ' 件';
      case 'codexPct': return '宝物图鉴过半';
      case 'item': return '得传国玉玺';
      case 'sworn': return '麾下有人结义';
      case 'mentors': return '结成师徒 ' + n + ' 对';
      case 'gens': return '麾下武将 ' + n + ' 人';
      case 'level': return '一将升至 ' + n + ' 级';
      case 'titleTier': return '一人官至一品';
      case 'hiddenFound': return '访得隐士 ' + n + ' 人';
      case 'tourneyWin': return '武林大会夺冠';
      case 'defenses': return '守城退敌 ' + n + ' 次';
      case 'cities': return '据有 ' + n + ' 城';
      case 'expeditions': return '探索归来 ' + n + ' 次';
      case 'sitesVisited': return '探访 ' + n + ' 处名胜';
      case 'mythSites': return '探访 ' + n + ' 处仙山';
      case 'clueFound': return '得藏宝图';
      default: return '';
    }
  }
  // 跨局勋章（§14.4）
  const MEDAL_KEY = 'sanguozhi2_feats_v4';
  function medalStore() { try { const s = JSON.parse(localStorage.getItem(MEDAL_KEY) || '{}'); return { ach: s.ach || {}, vic: s.vic || {}, codex: s.codex && typeof s.codex === 'object' ? s.codex : {} }; } catch (e) { return { ach: {}, vic: {}, codex: {} }; } }
  // 跨局图鉴：把本局所见并入同一份记录（标题画面的「功业 · 图鉴」翻的就是它）。名将与城池记名字——各剧本的编号不同。
  function codexSync() {
    if (!live()) return;
    try {
      const g = G(), f = g.player, u = uiState(), st0 = medalStore(), cx = st0.codex;
      let ch = false;
      const add = (k, vals) => { const cur = Array.isArray(cx[k]) ? cx[k] : (cx[k] = []), set = new Set(cur); for (const v of vals) if (v !== undefined && v !== null && v !== '' && !set.has(v)) { set.add(v); cur.push(v); ch = true; } };
      add('ev', Object.keys((g.factions[f].eng && g.factions[f].eng.recent) || {}));
      add('sites', g.engage.visited || []);
      add('cities', u.held.map(id => (cityOf(id) || {}).name));
      add('gens', u.met.map(id => (gen(id) || {}).name));
      const items = [];
      try { const col = SG.Items && SG.Items.enabled !== false && g.items && SG.Items.collection ? SG.Items.collection(f) : null; if (col) for (const pg of col.pages) for (const it of pg.items) if (it.seen) items.push(it.id); } catch (e) { /* 无宝物系统 */ }
      add('items', items);
      if (ch) localStorage.setItem(MEDAL_KEY, JSON.stringify(st0));
    } catch (e) { /* 无存储 */ }
  }
  function medalAdd(group, id) {
    try {
      const s = medalStore(), g = G(), o = s[group][id] || { n: 0 };
      o.n = (o.n | 0) + 1; if (!o.who && g && g.playerFaction) { o.who = g.ruler(g.player).name; o.year = g.year; }
      s[group][id] = o; localStorage.setItem(MEDAL_KEY, JSON.stringify(s));
    } catch (e) { /* 无存储 */ }
  }
  const medals = () => { const s = medalStore(), all = (D() && D().achievements) || []; return Object.keys(s.ach).map(id => { const a = all.find(x => x.id === id); return { id, name: a ? a.name : id, n: s.ach[id].n | 0, who: s.ach[id].who || '' }; }); };
  const VIC = {
    wangdao: { name: '王道', title: '王道既成', icon: 'singing-scroll', C: CAT.people, text: '不恃兵威而天下归心：四境晏然，百姓安乐，诸侯遣使来朝，共尊{ruler}为天下之主。' },
    tianming: { name: '天命', title: '天命所归', icon: 'yellow-edict', C: CAT.court, text: '玉玺在握，旧都在手，德望并隆。汉帝筑坛禅位，{ruler}受命于天，改元称制。' },
    wanguo: { name: '万国来朝', title: '万国来朝', icon: 'camel-bale', C: CAT.offer, text: '驼铃与海舶络绎于途，四方之国皆与{faction}有约。万国衣冠会于一堂，共奉{ruler}为盟主。' },
    'road.arms': { name: '一统', title: '一统天下', icon: 'raised-spears', C: CAT.court, text: '天下三分，{faction}已有其二。余者望风而降，四海之内，再无二主。' },
    'road.trade': { name: '富甲天下', title: '富甲天下', icon: 'camel-bale', C: CAT.offer, text: '驼铃帆影不绝于道，四方之货汇于{faction}。百姓丰足，诸侯仰给，天下的财路都从{ruler}手中过。' },
    'road.learn': { name: '文治之世', title: '文治之世', icon: 'singing-scroll', C: CAT.people, text: '学宫弦歌不辍，技艺日新。后人说起这一代，都称它是{ruler}的文治之世。' },
    'road.bind': { name: '王道', title: '王道既成', icon: 'two-seals', C: CAT.people, text: '不恃兵威而天下归心：四境晏然，诸侯会盟，共推{ruler}为天下之主。' },
    'road.both': { name: '中兴', title: '中兴之业', icon: 'yellow-edict', C: CAT.court, text: '武能定乱，文能安邦。乱世将尽，天下人都说：{ruler}中兴了这片山河。' },
    'road.heaven': { name: '天命', title: '天命所归', icon: 'yellow-edict', C: CAT.court, text: '玉玺在握，旧都在手，德望并隆。汉帝筑坛禅位，{ruler}受命于天，改元称制。' },
    'road.tribute': { name: '万国来朝', title: '万国来朝', icon: 'camel-bale', C: CAT.offer, text: '驼铃与海舶络绎于途，四方之国皆与{faction}有约。万国衣冠会于一堂，共奉{ruler}为盟主。' },
    scoreGame: { name: '三十年之约', title: '三十年之约', icon: 'scroll-map', C: CAT.society, text: '三十年期满，史官论定功过。' },
  };
  function condRows(kind, v) {
    const g = G(), EE = E(), f = g.player, V = EE.CFG.victory, Dd = (SG.Balance && SG.Balance.Decisions) || {}, c = v.conds, rows = [];
    const cs = g.citiesOf(f), avgOrder = cs.length ? Math.round(cs.reduce((s, x) => s + (x.order || 0), 0) / cs.length) : 0;
    if (kind === 'wangdao') {
      rows.push([c.prestige, '声望 ≥ ' + n0(Dd.wangdaoPrestige || 1500), '现 ' + n0(EE.prestige(f)), 'prestige']);
      rows.push([c.order, '各城民心平均 ≥ ' + (Dd.wangdaoOrder || 75), '现 ' + avgOrder, 'loyalty']);
      rows.push([c.prosper, '两座大城，或一座名都', '以开发与营建养城', 'city']);
      rows.push([c.friends, '邻国皆友，且至少 ' + V.friendsMin + ' 家交好', '好感 ≥ ' + V.friendRel + ' 或有约', 'ally']);
      rows.push([c.peace, V.peaceMonths + ' 个月不兴兵', '不主动出征', 'ev-singing-scroll']);
    } else if (kind === 'tianming') {
      rows.push([c.seal, '君主佩传国玉玺', '探索、藏宝图或战利', 'title']);
      rows.push([c.capital, '据有洛阳或长安', '', 'gate']);
      rows.push([c.prestige, '声望 ≥ ' + n0(V.tianmingPrestige), '现 ' + n0(EE.prestige(f)), 'prestige']);
      rows.push([c.fame, '人望 ≥ ' + V.tianmingFame, '', 'level']);
    } else if (kind === 'wanguo') {
      rows.push([c.pacts, '与 ' + V.wanguoPacts + ' 家有约（同盟、婚盟、通商、受贡）', '', 'tradepact']);
      rows.push([c.regions, '盟友遍及 ' + V.wanguoRegions + ' 个地域', '', 'explore']);
      rows.push([c.profit, '商队累计获利 ≥ ' + n0(V.wanguoProfit), '', 'caravan']);
      rows.push([c.prestige, '声望 ≥ ' + n0(V.wanguoPrestige), '现 ' + n0(EE.prestige(f)), 'prestige']);
    }
    return rows;
  }
  function momentText(e) {
    const g = G(), EE = E(), d = D();
    switch (e.kind) {
      case 'victory': return (VIC[e.ref] ? VIC[e.ref].title : '大业告成');
      case 'ach': { const a = d.achievements.find(x => x.id === e.ref); return '功业「' + (a ? a.name : e.ref) + '」'; }
      case 'built': { const c = cityOf(e.ref && e.ref[0]); return (c ? c.name : '') + '建成「' + (c ? EE.projectName(e.ref[1], famOf(c)) : e.ref) + '」'; }
      case 'marriage': return '与' + facName(e.ref) + '结为秦晋之好';
      case 'submit': return facName(e.ref) + '举州归附';
      case 'wenhui': return '文会名列第 ' + e.ref;
      case 'tourney': return '武林大会' + (e.ref === 1 ? '夺冠' : '第 ' + e.ref + ' 名') + (gen(e.v) ? '（' + gen(e.v).name + '）' : '');
      case 'sworn': return (e.ref || []).map(i => (gen(i) || {}).name).filter(Boolean).join('、') + '结为兄弟';
      case 'mission': { const m = d.missions.find(x => x.id === e.ref); return '国策「' + (m ? m.name : e.ref) + '」功成'; }
      case 'exped': { const s = d.sites.find(x => x.id === e.ref); return '探访' + (s ? s.name : '') + (e.v ? '，得金 ' + n0(e.v) : ''); }
      case 'caravan': return '商队自' + ((cityOf(e.ref) || {}).name || '') + '归来' + (e.v ? '，获利 ' + n0(e.v) : '');
      default: return e.kind;
    }
  }
  function spark(hist) {
    if (!hist || hist.length < 2) return '<span class="sg-eng-spark"></span>';
    const mx = Math.max.apply(null, hist), mn = Math.min.apply(null, hist), w = 72, hh = 26;
    const pts = hist.map((v, i) => (2 + i * (w - 4) / (hist.length - 1)).toFixed(1) + ',' + (hh - 3 - (mx > mn ? (v - mn) / (mx - mn) : 0.5) * (hh - 6)).toFixed(1)).join(' ');
    return '<svg class="sg-eng-spark" viewBox="0 0 ' + w + ' ' + hh + '" aria-hidden="true"><polyline points="' + pts + '" fill="none" stroke="var(--zhu)" stroke-width="2" stroke-linejoin="round"/></svg>';
  }
  function hall(tab, o) {
    o = o || {}; if (tab === 'victory' && live() && SG.Roads && SG.Roads.on() && SG.GrowthScreen) return SG.GrowthScreen.open('roads');
    ensureCss(); ensureIcons();
    return new Promise(resolve => {
      const inGame = live() && !o.fromTitle;
      const tabs = inGame ? [{ id: 'feats', label: '功业', icon: 'level' }, { id: 'board', label: '天下榜', icon: 'prestige' }, { id: 'review', label: '年鉴', icon: 'calendar' }, { id: 'codex', label: '图鉴', icon: 'dossier' }].concat(SG.Roads && SG.Roads.on() ? [] : [{ id: 'victory', label: '胜利之路', icon: 'trophy' }])   // 治世：大业在治世窗口里（js/growth-roads-ui.js）
        : [{ id: 'feats', label: '功业', icon: 'level' }, { id: 'codex', label: '图鉴', icon: 'dossier' }];
      if (!tabs.some(t => t.id === tab)) tab = 'feats';
      const win = UI().window('engage-hall', { title: '功业堂', seal: '功', info: '', width: 'min(1160px, calc(100vw - 16px))', height: 'min(740px, calc(100vh - 16px))', className: 'sg-eng sg-eng-hall', tabs, tabValue: tab, onTab: t => draw(t), onClose: () => resolve() });
      const g = inGame ? G() : null, EE = E(), f = g ? g.player : -1, d = D();
      const sech = (t, small, P) => h('div', 'sg-eng-sech', esc(t) + (small ? '<small>' + small + '</small>' : ''), P);
      function draw(t) {
        const P = win.page; P.innerHTML = ''; P.scrollTop = 0;
        if (t === 'feats') return feats(P);
        if (t === 'board') return board(P);
        if (t === 'review') return review(P);
        if (t === 'codex') return codex(P);
        return path(P);
      }
      function feats(P) {
        const md = medalStore().ach;
        const list = inGame ? EE.achievements(f) : d.achievements.map(a => ({ id: a.id, name: a.name, cat: a.cat, prestige: a.prestige, done: false, month: null }));
        const nDone = list.filter(a => a.done).length, nMedal = Object.keys(md).length;
        win.setInfo(inGame ? '本局已成 ' + nDone + ' / ' + list.length + ' · 历局勋章 ' + nMedal : '历局勋章 ' + nMedal + ' / ' + list.length + ' · 开局之后逐项达成');
        for (const cat of Object.keys(ACH_CAT)) {
          const xs = list.filter(a => a.cat === cat); if (!xs.length) continue;
          sech(ACH_CAT[cat], xs.filter(a => a.done || (!inGame && md[a.id])).length + ' / ' + xs.length, P);
          const grid = h('div', 'sg-eng-grid', null, P);
          for (const a of xs) {
            const def = d.achievements.find(x => x.id === a.id) || {}, m = md[a.id];
            h('div', 'sg-eng-feat' + (a.done ? ' is-done' : '') + (m ? ' is-medal' : ''), '<span class="sg-eng-med">' + icon(ACH_ICO[String(def.cond || '').split(':')[0]] || CAT_ICO[a.cat] || 'trophy', 52) + '</span><b>' + esc(a.name) + '</b>' +
              '<small>' + esc(achDesc(def)) + ' · 声望 +' + a.prestige + (a.done && a.month ? ' · ' + ymText(a.month) : '') + (m ? ' · <span style="color:var(--gold-lo)" class="sg-keepc">勋章 ×' + (m.n | 0) + '</span>' : '') + '</small>', grid);
          }
        }
      }
      function board(P) {
        const rows = EE.leaderboard(), S = EE.CFG.score;
        const me = rows.find(r => r.f === f);
        win.setInfo('评分 = 城 × ' + S.city + ' + 开发 ÷ ' + S.devDiv + ' + 声望 ÷ ' + S.prestigeDiv + ' + 诸将等级 + 盟约 × ' + S.pact + (me ? ' · 我方第 ' + me.rank + ' 名' : ''));
        const sg = g.engage.scoreGame;
        if (sg) h('div', 'sg-eng-strip', '<b>三十年之约</b><span>' + (sg.done ? '期满：第 ' + sg.done.rank + ' 名，等第「' + esc(sg.done.grade) + '」' : '至 ' + ymText(sg.end) + ' 论定') + '</span>', P);
        const list = h('div', 'sg-eng-list', null, P); list.style.flex = '1';
        for (const r of rows) {
          const ru = g.ruler(r.f);
          h('div', 'sg-eng-row is-static' + (r.f === f ? ' is-sel' : ''), '<span class="sg-eng-rank r' + r.rank + '">' + r.rank + '</span>' + frame(ru, 36, { round: true }) +
            '<span class="sg-eng-row-main"><b>' + flag(r.f) + ' ' + esc(r.name) + '</b><small>城 ' + r.cities + ' · 声望 ' + n0(r.prestige) + '「' + esc(r.title) + '」</small></span>' + spark(r.hist) +
            '<span class="sg-eng-row-right"><b>' + n0(r.score) + '</b><span>评分</span></span>', list);
        }
      }
      function review(P) {
        const y = EE.yearReview(f); if (!y) return;
        const fresh = y.prestigeGained === null && !y.moments.length;
        win.setInfo(y.year + ' 年回顾 · 每年正月更新');
        sech(y.year + ' 年', fresh ? '开局之年，尚无旧事' : '岁入、府库与声望', P);
        h('div', 'sg-eng-nums', '<div><b>' + y.cities + '</b>城池</div><div><b>' + n0(y.income) + '</b>月入金</div><div><b>' + n0(y.food) + '</b>存粮</div><div><b>' + n0(y.prestige) + (y.prestigeGained ? '<small class="sg-eng-good"> +' + n0(y.prestigeGained) + '</small>' : '') + '</b>声望</div><div><b>' + y.order + '</b>民心</div>', P);
        sech('大事', y.missionsDone ? '国策功成 ' + y.missionsDone + ' 项' : '', P);
        if (y.moments.length) { const l = h('div', 'sg-eng-chips', null, P); for (const e of y.moments) h('span', 'sg-eng-chip is-gold', '<b>' + ymOf(e.m).m + ' 月</b> ' + esc(momentText(e)), l); }
        else h('div', 'sg-eng-sub', '这一年平平静静——营建、通商、探索与文会都会在这里留名。', P);
        if (y.genOfYear && gen(y.genOfYear.gen) && y.genOfYear.exp > 0) { const x = gen(y.genOfYear.gen); sech('年度之将', '', P); h('div', 'sg-eng-row is-static', frame(x, 44) + '<span class="sg-eng-row-main"><b>' + esc(x.name) + '</b><small>这一年历练最多</small></span><span class="sg-eng-row-right"><b>+' + n0(y.genOfYear.exp) + '</b><span>经验</span></span>', P); }
        sech('今年的日子', y.offers ? '朝议有 ' + y.offers + ' 项国策待取' : '', P);
        const cal = h('div', 'sg-eng-cal', null, P);
        for (let m = 1; m <= 12; m++) { const ev = y.calendar.filter(c => c.month === m && c.on); h('span', (ev.length ? 'is-on' : '') + (m === g.month ? ' is-now' : ''), '<b>' + m + '月</b>' + ev.map(c => esc(c.what)).join('<br>'), cal); }
      }
      function codex(P) {
        if (!inGame) {
          // 标题画面：历局所见（codexSync 每月并入）
          const cx = medalStore().codex || {}, L = k => (Array.isArray(cx[k]) ? cx[k] : []);
          if (!L('ev').length && !L('sites').length && !L('cities').length && !L('gens').length && !L('items').length) {
            win.setInfo('开局之后，所见所得都收在这里');
            h('div', 'sg-eng-empty', icon('dossier', 48) + '<div>图鉴还是空的</div><small>麾下名将、到手的宝物、据有的城池、遇过的奇事、探访过的名胜——开一局，所见所得逐月记入，历局累积。</small>', P);
            return;
          }
          win.setInfo('历局所见 · 名将 ' + L('gens').length + ' · 宝物 ' + L('items').length + ' · 城池 ' + L('cities').length + ' · 奇事 ' + L('ev').length + ' / ' + d.events.length + ' · 名胜 ' + L('sites').length + ' / ' + d.sites.length);
          sech('奇事', L('ev').length + ' / ' + d.events.length, P);
          const te = h('div', 'sg-eng-tiles', null, P), evs = new Set(L('ev'));
          for (const ev of d.events) { const seen = evs.has(ev.id); h('span', 'sg-eng-tile' + (seen ? '' : ' is-unk'), evIcon(ev.icon, 40) + '<span>' + (seen ? esc(ev.name) : '？？') + '</span>', te); }
          sech('名胜', L('sites').length + ' / ' + d.sites.length, P);
          const ts = h('div', 'sg-eng-tiles', null, P), sts = new Set(L('sites'));
          for (const s of d.sites) { const seen = sts.has(s.id), T = SITE_T[s.type] || SITE_T.wild; h('span', 'sg-eng-tile' + (seen ? '' : ' is-unk'), '<span class="sg-eng-med">' + icon(SITE_ICO[s.type] || 'explore', 44) + '</span><span>' + (seen ? esc(s.name) : '？？') + '</span>', ts); }
          if (L('items').length && SG.Items && SG.Items.get) {
            sech('宝物', '见过 ' + L('items').length + ' 件', P);
            const ti = h('div', 'sg-eng-tiles', null, P);
            for (const id of L('items').slice(0, 160)) { const def = SG.Items.get(id); if (!def) continue; let ic = ''; try { ic = SG.ShopScreen && SG.ShopScreen.icon ? SG.ShopScreen.icon(id, 40) : ''; } catch (e) { ic = ''; } h('span', 'sg-eng-tile', (ic || icon('dossier', 40)) + '<span>' + esc(SG.Items.displayName ? SG.Items.displayName(def) : def.name) + '</span>', ti); }
          }
          if (L('cities').length) { sech('城池', '曾据有 ' + L('cities').length + ' 座', P); h('div', 'sg-eng-chips', L('cities').map(nm => '<span class="sg-eng-chip">' + esc(nm) + '</span>').join(''), P); }
          if (L('gens').length) { sech('名将', '曾在麾下 ' + L('gens').length + ' 人', P); h('div', 'sg-eng-chips', L('gens').slice(0, 240).map(nm => '<span class="sg-eng-chip">' + esc(nm) + '</span>').join(''), P); }
          return;
        }
        const u = uiState(); track();
        const metN = u.met.length, totalG = g.generals.length;
        const evSeen = (g.factions[f].eng && g.factions[f].eng.recent) || {};
        const col = SG.Items && SG.Items.enabled !== false && g.items && SG.Items.collection ? SG.Items.collection(f) : null;
        const sitesHere = d.sites.filter(s => g.cityByKey(s.near));
        win.setInfo('名将 ' + metN + ' · 宝物 ' + (col ? col.seen + ' / ' + col.total : '—') + ' · 城池 ' + u.held.length + ' / ' + g.cities.length + ' · 奇事 ' + Object.keys(evSeen).length + ' / ' + d.events.length + ' · 名胜 ' + g.engage.visited.length + ' / ' + sitesHere.length);
        sech('奇事', Object.keys(evSeen).length + ' / ' + d.events.length, P);
        const te = h('div', 'sg-eng-tiles', null, P);
        for (const ev of d.events) { const seen = evSeen[ev.id] !== undefined; h('span', 'sg-eng-tile' + (seen ? '' : ' is-unk'), evIcon(ev.icon, 40) + '<span>' + (seen ? esc(ev.name) : '？？') + '</span>', te); }
        sech('名胜', g.engage.visited.length + ' / ' + sitesHere.length, P);
        const ts = h('div', 'sg-eng-tiles', null, P);
        for (const s of sitesHere) { const seen = g.engage.visited.indexOf(s.id) >= 0, T = SITE_T[s.type] || SITE_T.wild; h('span', 'sg-eng-tile' + (seen ? '' : ' is-unk'), '<span class="sg-eng-med">' + icon(SITE_ICO[s.type] || 'explore', 44) + '</span><span>' + esc(s.name) + '</span>', ts); }
        if (col) {
          sech('宝物', col.seen + ' / ' + col.total + ' · 已有 ' + col.owned, P);
          const ti = h('div', 'sg-eng-tiles', null, P);
          let n = 0;
          for (const pg of col.pages) for (const it of pg.items) { if (!it.seen) continue; n++; const def = SG.Items.get ? SG.Items.get(it.id) : null; let ic = ''; try { ic = SG.ShopScreen && SG.ShopScreen.icon ? SG.ShopScreen.icon(it.id, 40) : ''; } catch (e) { ic = ''; } h('span', 'sg-eng-tile' + (it.owned ? '' : ' is-unk'), (ic || icon('dossier', 40)) + '<span>' + esc(def ? (SG.Items.displayName ? SG.Items.displayName(def) : def.name) : it.id) + '</span>', ti); }
          if (!n) h('div', 'sg-eng-sub', '还没有见过宝物——市场、搜索、商队与探索都可能遇到。', ti);
        }
        sech('城池', '曾据有 ' + u.held.length + ' / ' + g.cities.length, P);
        h('div', 'sg-eng-chips', u.held.map(id => cityOf(id)).filter(Boolean).map(c => '<span class="sg-eng-chip' + (c.owner === f ? ' is-gain' : '') + '">' + esc(c.name) + '</span>').join(''), P);
        sech('名将', '曾在麾下 ' + metN + ' / ' + totalG, P);
        const tg = h('div', 'sg-eng-tiles', null, P);
        const ms = u.met.map(gen).filter(Boolean).sort((a, b) => (b.war + b.intel + b.pol) - (a.war + a.intel + a.pol)).slice(0, 60);
        for (const x of ms) h('span', 'sg-eng-tile' + (x.faction === f && !x.dead ? '' : ' is-unk'), frame(x, 40, { round: true }) + '<span>' + esc(x.name) + '</span>', tg);
        if (metN > ms.length) h('div', 'sg-eng-sub', '……另有 ' + (metN - ms.length) + ' 人。', P);
      }
      function path(P) {
        const v = EE.victory(f);
        win.setInfo('统一天下之外的几条路 · 条件齐备并保持 ' + v.hold + ' 个月即成');
        sech('霸业', '据有天下所有城池', P);
        h('div', 'sg-eng-conds', '<div class="sg-eng-cond' + (g.cityCount(f) === g.cities.length ? ' is-ok' : '') + '">' + icon('war', 60) + '<span>城池 ' + g.cityCount(f) + ' / ' + g.cities.length + '</span></div>', P);
        for (const kind of ['wangdao', 'tianming', 'wanguo']) {
          const x = v[kind]; if (!x) continue;
          const rows = condRows(kind, x), ok = rows.filter(r => r[0]).length;
          sech(VIC[kind].name, x.done !== null ? '已成（' + ymText(x.done) + '）' : ok + ' / ' + rows.length + (x.run ? ' · 已保持 ' + x.run + ' / ' + v.hold + ' 个月' : ''), P);
          h('div', 'sg-eng-conds', rows.map(r => '<div class="sg-eng-cond' + (r[0] ? ' is-ok' : '') + '">' + icon(r[3], 60) + '<span>' + esc(r[1]) + (r[2] ? '<small>' + esc(r[2]) + '</small>' : '') + '</span></div>').join(''), P);
        }
      }
      draw(tab);
    });
  }
  // 胜利的画面（王道 · 天命 · 万国来朝 · 三十年之约）
  function victory(kind) {
    ensureCss(); ensureIcons();
    return new Promise(resolve => {
      const V = VIC[kind] || VIC.wangdao, g = G(), EE = E(), f = g.player, ru = g.ruler(f);
      const win = UI().window('engage-victory', { title: esc(V.title), seal: '胜', info: g.year + '年' + g.month + '月', width: 'min(1040px, calc(100vw - 16px))', height: 'min(740px, calc(100vh - 16px))', className: 'sg-eng sg-eng-vic', foot: true, onClose: () => resolve() });
      const P = win.page;
      P.innerHTML = illoHtml({ C: V.C, icon: V.icon, cap: g.playerFaction.name });
      playScene(P.firstChild, ['laurels', 'laurels']); h('div', 'sg-eng-vic-t', esc(V.title), P.firstChild);
      let text = V.text.replace('{ruler}', ru ? ru.name : '').replace('{faction}', g.playerFaction.name);
      if (kind === 'scoreGame') { const r = g.engage.scoreGame && g.engage.scoreGame.done; if (r) text += '天下榜第 ' + r.rank + ' 名（共 ' + r.n + ' 家），等第「' + r.grade + '」。'; }
      h('div', 'sg-eng-p', esc(text), P);
      const rows = EE.leaderboard(), me = rows.find(r => r.f === f);
      h('div', 'sg-eng-nums', '<div><b>' + g.cityCount(f) + '</b>城池</div><div><b>' + g.generalsOf(f).length + '</b>武将</div><div><b>' + n0(EE.prestige(f)) + '</b>声望</div><div><b>' + (me ? me.rank : '—') + '</b>天下榜</div><div><b>' + EE.achievements(f).filter(a => a.done).length + '</b>功业</div>', P).style.alignSelf = 'stretch';
      h('div', 'sg-eng-sub', '大业已成，仍可继续治世；这枚勋章已记入「功业堂」。', P);
      h('span', 'sg-spacer', null, win.foot);
      UI().button(win.foot, '功业堂', () => { hall('feats'); }, { kind: 'paper' });
      UI().button(win.foot, '继续治世', () => win.close(), { kind: 'seal' });
      sfx('win');
    });
  }

  // ================================================================ 月初、案头、外壳的小件、挂接 ==
  // 图鉴用的两份名单：到过麾下的人、据有过的城
  function track() {
    if (!live()) return;
    const g = G(), u = uiState(), f = g.player;
    const ms = new Set(u.met); for (const x of g.generalsOf(f)) if (!ms.has(x.id)) { ms.add(x.id); u.met.push(x.id); }
    const hs = new Set(u.held); for (const c of g.citiesOf(f)) if (!hs.has(c.id)) { hs.add(c.id); u.held.push(c.id); }
    codexSync();
  }
  // 功业：达成时记勋章；朱印提示在玩家的回合里出（月末达成的留到月初）
  let achQ = [], vicQ = [];
  function flushAch() {
    if (!achQ.length) return;
    const ids = achQ; achQ = [];
    if (!live()) return;
    const all = D().achievements;
    ids.slice(0, 3).forEach((id, i) => {
      const a = all.find(x => x.id === id); if (!a) return;
      setTimeout(() => { try { UI().toast('<b>功业「' + esc(a.name) + '」</b><br>' + esc(achDesc(a)) + ' · 声望 +' + a.prestige, { seal: '功', seconds: 4.5 }); sfx('ui-stamp', 0.7); } catch (e) { /* 忽略 */ } }, 300 + i * 1200);
    });
    if (ids.length > 3) setTimeout(() => { try { UI().toast('另有 ' + (ids.length - 3) + ' 项功业达成——「菜单 → 卷宗 → 功业录」', { seal: '功', seconds: 3.5 }); } catch (e) { /* 忽略 */ } }, 300 + 3 * 1200);
  }
  async function monthStart(ss, o) {
    if (!live()) return;
    ensureCss(); ensureIcons();
    track();
    flushAch();
    // 胜利（规则报告的 + 读档后还没看过的）
    const u = uiState(), v = E().victory();
    const kinds = vicQ.slice(); vicQ = [];
    for (const k of ['wangdao', 'tianming', 'wanguo']) if (v && v[k] && v[k].done !== null && kinds.indexOf(k) < 0) kinds.push(k);
    for (const k of kinds) {
      if (u.vic[k] !== undefined) continue;
      u.vic[k] = G().monthIndex;
      medalAdd('vic', k);
      try { await victory(k); } catch (e) { console.error(e); }
    }
    // 本月的卡：≤ 1 随机 + ≤ 1 定期（R1）
    for (const card of E().monthStartCards()) {
      if (card.done) continue;
      try { await showCard(card); } catch (e) { console.error(e); if (!card.done) E().dismiss(card); }
      await new Promise(r => setTimeout(r, 180));
    }
    refreshAll(ss);
  }
  // 案头：待决的卡、朝议、将届的国策、月末归来的商队与探索队、将成的营建、下月的节庆与文会、正月的年鉴
  function agendaSource(g) {
    try { drawPips(); } catch (e) { /* 忽略 */ }
    if (!live()) return null;
    const EE = E(), f = g.player, mi = g.monthIndex, out = [];
    const busy = () => { const s = strat(); return !!(s && s.busy); };
    for (const card of EE.pendingCards(f)) {
      if (card.due > mi || card.kind === 'tourney') continue;
      out.push({ id: 'eng-card' + card.uid, pri: 1, cls: 'hot', icon: card.kind === 'event' ? 'chronicle' : card.kind === 'festival' || card.kind === 'wenhui' ? 'calendar' : 'diplomacy', title: esc(card.name), line: '有事待决（月末按推荐处理）', go: '处置', open: () => { if (!busy()) showCard(card); } });
    }
    const act = EE.missions(f), offers = EE.missionOffers(f);
    const due = act.filter(m => m.left <= 2 && m.progress.cur < m.progress.need);
    if (due.length) out.push({ id: 'eng-mdue' + due[0].mid, pri: 2, cls: 'warn', icon: 'missions', title: '国策将届', line: esc(due[0].name) + ' · 余 ' + due[0].left + ' 个月', go: '国策', open: () => missions() });
    if (offers.length && act.length < EE.CFG.missions.slots) out.push({ id: 'eng-moffer' + offers[0].oid, pri: 4, cls: 'jade', icon: 'missions', title: '朝议 ' + offers.length + ' 项', line: offers.map(x => esc(x.name)).join(' · '), go: '国策', open: () => missions() });
    const cvs = EE.caravans(f).filter(x => x.until - mi <= 1), exs = EE.expeditions(f).filter(x => x.until - mi <= 1);
    if (cvs.length) out.push({ id: 'eng-cv' + cvs[0].id, pri: 6, cls: '', icon: 'caravan', title: '商队将归', line: '月末自' + esc((cityOf(cvs[0].to) || {}).name || '') + '归来' + (cvs.length > 1 ? ' 等 ' + cvs.length + ' 支' : ''), go: '查看', open: () => overview('caravans') });
    if (exs.length) { const s = D().sites.find(x => x.id === exs[0].site); out.push({ id: 'eng-ex' + exs[0].id, pri: 6, cls: '', icon: 'explore', title: '探索队将归', line: '月末自' + esc(s ? s.name : '') + '归来', go: '查看', open: () => overview('expeditions') }); }
    for (const c of g.citiesOf(f)) { const now = projNow(c); if (now && now.months <= 1) { out.push({ id: 'eng-pj' + c.id, pri: 6, cls: 'jade', icon: 'build', title: '营建将成', line: esc(c.name) + ' · ' + esc(now.name), go: '查看', open: () => overview('projects') }); break; } }
    const next = g.month % 12 + 1;
    const fe = EE.festivals !== false ? EE.festivalOf(f) : null;
    if (fe && fe.month === next && !(g.factions[f].eng && g.factions[f].eng.festivalAuto)) out.push({ id: 'eng-fest', pri: 5, cls: 'plum', icon: 'calendar', title: '下月 · ' + esc(fe.name), line: '盛大需金 ' + n0(EE.festivalCost(f)) + '（都城现有 ' + n0((EE.capitalOf(f) || { gold: 0 }).gold) + '）', go: '年历', open: () => hall('review') });
    if (EE.wenhui !== false && next === EE.CFG.wenhui.month) { const n = EE.wenhuiEligible(f).length; out.push({ id: 'eng-wenhui', pri: 5, cls: 'plum', icon: 'calendar', title: '下月 · 文会', line: n ? '可遣文士 ' + Math.min(n, EE.CFG.wenhui.n) + ' 人' : '麾下尚无智政 ' + EE.CFG.wenhui.min + ' 以上的文士', go: '年历', open: () => hall('review') }); }
    if (g.month === 1 && (g.engage.log || []).some(e => e.f === f && e.m < g.year * 12 + 1)) out.push({ id: 'eng-review', pri: 3, cls: 'jade', icon: 'calendar', title: (g.year - 1) + ' 年年鉴', line: '回顾去岁的大事与今年的日子', go: '翻看', open: () => hall('review') });
    return out;
  }
  // 年历签（js/shell.js _nextThing）：本势力的节庆 → [月, 名字, 图标]
  function festivalThing(g) {
    if (!live() || E().festivals === false) return null;
    const fe = E().festivalOf(g.player); if (!fe) return null;
    ensureIcons();
    return [fe.month, fe.name.split('·')[0], SG.UIIcons.has('ev-lantern') ? 'ev-lantern' : 'calendar'];
  }
  // 城池面板的一行（js/shell.js _ledger）：营建中的工程、建成的牌子、外出的商队与探索队
  CSS.push(`
.sg-eng-ledger { display: flex; align-items: center; gap: 6px; min-height: 24px; margin: 2px 0; font-size: max(var(--fs-min), .8rem); color: var(--ink-2); white-space: nowrap; overflow: hidden; }
.sg-eng-ledger > b { flex: none; font-weight: 400; font-family: var(--f-display); color: var(--ink); }
.sg-eng-ledger .sg-bbar { flex: 1; min-width: 30px; max-width: 90px; height: 7px; }
.sg-eng-ledger .sg-eng-pseal { width: 20px; height: 20px; font-size: 13px; flex: none; }
.sg-eng-ledger .ico { width: 18px; height: 18px; flex: none; }
.sg-eng-ledger > span.t { overflow: hidden; text-overflow: ellipsis; min-width: 3em; }
.sg-eng-ledger > span { flex: none; }
.sg-eng-ledger > span.t { flex: 0 1 auto; }
html.sg-short .sg-eng-ledger { gap: 4px; }
html.sg-short .sg-eng-ledger .w { display: none; }
html.sg-short .sg-eng-ledger .sg-bbar { min-width: 20px; }
`);
  function ledgerLine(c, mine) {
    if (!live() || !c || c.owner < 0 || !c.eng) return '';
    ensureCss();
    const EE = E(), g = G(), parts = [];
    const now = mine ? projNow(c) : null;
    if (now) parts.push('<b>营建</b><span class="t">' + esc(now.name) + '</span>' + UI().brushBar(now.v, 'var(--jade)') + '<span>' + now.months + ' 月</span>');
    const done = EE.projects(c);
    if (done.length) parts.push((now ? '' : '<b>营建</b>') + '<span class="sg-eng-seals">' + done.slice(0, now ? 4 : 9).map(id => { const p = projDef(id); return p ? '<span class="sg-eng-pseal" title="' + esc(EE.projectName(id, famOf(c))) + '" style="--tc:' + (PROJ_COL[p.anchor] || 'var(--ochre)') + '">' + icon(PROJ_ICO[id] || 'build', 30) + '</span>' : ''; }).join('') + '</span>');
    if (mine) {
      const cv = EE.caravans(c.owner).filter(x => x.from === c.id && !x.back).length, ex = EE.expeditions(c.owner).filter(x => x.from === c.id && !x.back).length;
      if (cv) parts.push(icon('caravan', 18) + '<span title="在途的商队"><span class="w">商队 </span>' + cv + '</span>');
      if (ex) parts.push(icon('explore', 18) + '<span title="在途的探索队"><span class="w">探索 </span>' + ex + '</span>');
    }
    return parts.length ? '<div class="sg-eng-ledger">' + parts.join('') + '</div>' : '';
  }
  const viaDo = fn => { const s = strat(); if (s && typeof s.do === 'function') s.do(fn); else fn(); };
  // 菜单「卷宗」的几格：{ 名字: [状态, 打开] }
  function dossier() {
    if (!live()) { const off = ['本局未开启', () => { try { UI().toast('本局未开启这一玩法。'); } catch (e) { /* 忽略 */ } }]; return { 功业录: off, 天下榜: off, 国策: off, 营建总览: off, '商队 · 探索': off, 外交: off }; }
    const g = G(), EE = E(), f = g.player;
    const ach = EE.achievements(f), rows = EE.leaderboard(), me = rows.find(r => r.f === f);
    const building = g.citiesOf(f).filter(c => EE.project(c)).length;
    const out = EE.caravans(f).length + EE.expeditions(f).length;
    const partners = g.factions.filter(F => F.alive && F.id !== f && (g.allied(f, F.id) || EE.pactOf(f, F.id))).length;
    return {
      功业录: [ach.filter(a => a.done).length + ' / ' + ach.length + ' · 图鉴', () => hall('feats')],
      天下榜: [me ? '第 ' + me.rank + ' 名 · 声望 ' + n0(EE.prestige(f)) : '评分', () => hall('board')],
      国策: ['受命 ' + EE.missions(f).length + ' / ' + EE.CFG.missions.slots + (EE.missionOffers(f).length ? ' · 朝议 ' + EE.missionOffers(f).length : ''), () => viaDo(() => missions())],
      营建总览: [building ? '营建中 ' + building + ' 城' : '各城的工程', () => overview('projects')],
      '商队 · 探索': [out ? '在途 ' + out + ' 支' : '行商与访胜', () => overview('caravans')],
      外交: [partners ? '有约 ' + partners + ' 家' : '邦交表', () => viaDo(() => diplomacy({ ss: strat() }))],
    };
  }
  // 指令坞：营建 · 通商 · 探索（由 strategy-screen.js 的 refreshCityPanel 读取）
  function extraCmds(ss, c) {
    if (!live()) return [{ name: '营建', why: '营建未开启。', run: () => {} }, { name: '通商', why: '商队未开启。', run: () => {} }, { name: '探索', why: '探索未开启。', run: () => {} }];
    return [
      { name: '营建', why: buildWhy(c), run: () => build(c, ss) },
      { name: '通商', why: caravanWhy(c), run: () => caravan(c, ss) },
      { name: '探索', why: exploreWhy(c), run: () => explore(c, ss) },
    ];
  }

  // ================================================================ 样例与预览（tests/engage.html、tests/ui-layout.html）==
  function sampleCard(kind) {
    const g = G(), EE = E(), f = g.player, cap = EE.capitalOf(f) || g.citiesOf(f)[0], gov = g.officersIn(cap)[0] || g.ruler(f);
    const base = { uid: -1, f, city: cap.id, due: g.monthIndex, made: g.monthIndex, slot: kind === 'event' ? 'random' : 'scheduled' };
    if (kind === 'festival') {
      const fe = EE.festivalOf(f), cost = EE.festivalCost(f), R = D().festivalRule;
      return Object.assign(base, { kind: 'festival', name: fe.name, icon: 'lantern', text: fe.text, fam: fe.fam, foot: '同一文化、他时他地之俗', options: [
        { id: 'grand', label: '盛大', cost: { gold: cost, food: 0 }, forecast: '各城民心 +' + R.grand.order + '、都城诸将忠诚 +' + R.grand.capitalLoyalty + '、声望 +' + R.grand.prestige, rec: true, ok: true, miniGame: 'touhu' },
        { id: 'modest', label: '从简', cost: { gold: Math.round(cost * R.modest.costK), food: 0 }, forecast: '民心 +' + R.modest.order + '、声望 +' + R.modest.prestige, ok: true },
        { id: 'skip', label: '免', cost: { gold: 0, food: 0 }, forecast: '无', ok: true, safe: true }] });
    }
    if (kind === 'wenhui') {
      const ents = EE.wenhuiEligible(f).slice(0, 3), P = EE.CFG.wenhui.prizes[0];
      return Object.assign(base, { kind: 'wenhui', name: EE.wenhuiName(EE.wenhuiHost()), icon: 'book', text: '天下文士会于都城，诸国各遣文士三人，比试经义、辞赋与策论。', entrants: ents.map(x => x.id), options: [
        { id: 'send', label: ents.length ? '遣' + ents.map(x => x.name).join('、') + '赴会' : '无人可遣', cost: { gold: 0, food: 0 }, forecast: '魁首：珍品典籍 + ' + P.gold + ' 金 + 声望 ' + P.prestige, rec: ents.length > 0, ok: ents.length > 0 },
        { id: 'skip', label: '不赴会', cost: { gold: 0, food: 0 }, forecast: '无', ok: true, safe: true }] });
    }
    if (kind === 'demand') {
      const h2 = EE.neighbors(f)[0] !== undefined ? EE.neighbors(f)[0] : g.factions.find(F => F.alive && F.id !== f).id, pay = Math.max(5, Math.round(EE.facInc(f) * EE.CFG.aiDemand.share));
      return Object.assign(base, { kind: 'demand', from: h2, name: '索贡', icon: 'tribute', pay, text: g.ruler(h2).name + '遣使来书：「岁贡金 ' + pay + '，否则兵戎相见。」', options: [
        { id: 'accept', label: '忍辱纳贡', cost: { gold: pay, food: 0 }, forecast: '每月金 −' + pay + '，12 个月互不侵犯', ok: true },
        { id: 'refuse', label: '严词拒绝', cost: { gold: 0, food: 0 }, forecast: '好感 ' + EE.CFG.aiDemand.refuseRel + '，对方一年内更易来犯', rec: true, ok: true, safe: true }] });
    }
    return Object.assign(base, { kind: 'event', ev: 'flood', cat: 'nature', icon: 'wave-breach', name: '水灾', text: '连日暴雨，' + cap.name + '外河水决堤，田庐漂没。太守' + gov.name + '急报：灾民数千，露宿堤上。', hist: null, foot: '《后汉书·五行志》多载大水；赈济与筑堤是常用之策。',
      who: { gov: gov.id, ruler: g.ruler(f).id, a: -1, b: -1, subject: -1 }, ctx: {}, options: [
        { id: 'relief', label: '开仓赈济', cost: { gold: 0, food: 1080 }, forecast: '民心 +8、德 +1、声望 +4', fx: [], chance: null, rec: true, ok: true },
        { id: 'levee', label: '征发民夫，修筑堤防', cost: { gold: 160, food: 0 }, forecast: '土地 +18、民心 −2', fx: [{ k: 'prestige', v: 6, p: 0.62 }, { k: 'order', v: -4, p: 0.38 }], chance: 0.62, ok: true },
        { id: 'none', label: '听天由命', cost: { gold: 0, food: 0 }, forecast: '民心 −4', fx: [], chance: null, ok: true, safe: true }] });
  }
  // 给当前局面补一点样例（只在测试页用）：朝议、受命一项、开一项工程、派一支商队与探索队
  function sampleState() {
    if (!live()) return;
    const g = G(), EE = E(), f = g.player, cap = EE.capitalOf(f);
    const u = uiState(); if (u.sampled) return; u.sampled = true;
    const C = SG.Commands, rec = C && C.record;
    if (rec) C.record = () => {};   // 样例局面只为画面有东西可看：不放内政结果动画
    try {
      if (!EE.missionOffers(f).length) EE.offerMissions(f, 2);
      if (!EE.missions(f).length && EE.missionOffers(f).length) { EE.acceptMission(f, EE.missionOffers(f)[0].oid); EE.offerMissions(f, 2); }
      cap.gold = Math.max(cap.gold, 3000);
      const b = EE.buildable(cap).find(x => x.ok && x.id !== 'wonder'); if (b && !EE.project(cap)) { EE.startProject(cap, b.id, -1); cap.eng.proj.work = 42; }
      if (cap.eng.done.indexOf('granary') < 0) cap.eng.done.push('granary');
      const ls = leadersIn(cap);
      const t = EE.caravanTargets(cap, ls[0])[0]; if (t && ls[0] && g.officersIn(cap).length > 2) EE.sendCaravan(cap, ls[0], t.city, 300);
      for (const F of g.factions) if (F.alive && F.id !== f) { if (EE.rel(f, F.id) === 0) EE.setRel(f, F.id, ((F.id * 37) % 120) - 50); }
    } catch (e) { console.error(e); }
    if (rec) C.record = rec;
    track(); refreshAll();
  }
  function preview(view, o) {
    o = o || {};
    if (!live()) return Promise.resolve(false);
    ensureCss(); ensureIcons();
    if (o.sample !== false) sampleState();
    const g = G(), EE = E(), f = g.player, cap = EE.capitalOf(f) || g.citiesOf(f)[0];
    const real = kind => EE.pendingCards(f).find(c => c.kind === kind && c.due <= g.monthIndex);
    switch (view) {
      case 'card': showCard(real('event') || sampleCard('event'), { demo: !real('event') }); break;
      case 'card-result': showCard(sampleCard('event'), { demo: 'result', demoResult: { ok: true, tier: 'great', roll: { p: 0.62, ok: true }, option: 'levee', effects: [{ k: 'gold', from: 3000, to: 2840 }, { k: 'order', from: 62, to: 60 }, { k: 'prestige', from: 120, to: 126 }] } }); break;
      case 'festival': showCard(real('festival') || sampleCard('festival'), { demo: !real('festival') }); break;
      case 'wenhui': showCard(sampleCard('wenhui'), { demo: 'pick' }); break;
      case 'demand': showCard(sampleCard('demand'), { demo: true }); break;
      case 'build': build(cap, null, o); break;
      case 'caravan': caravan(cap, null, o); break;
      case 'explore': explore(cap, null, o); break;
      case 'overview': overview(o.tab); break;
      case 'missions': missions(); break;
      case 'diplomacy': diplomacy(o); break;
      case 'bonds': if (SG.CharacterScreen) SG.CharacterScreen.open(o.gen || g.ruler(f), { tab: 'bonds' }); break;
      case 'feats': case 'board': case 'review': case 'codex': hall(view); break;
      case 'victory-path': hall('victory'); break;
      case 'victory': victory(o.kind || 'wangdao'); break;
      case 'touhu': touhu({}); break;
      case 'debate': { const me = EE.wenhuiEligible(f)[0] || g.ruler(f), rv = debateRival(f) || g.generals.find(x => x.faction >= 0 && x.faction !== f && !x.dead); debate(me, rv); break; }
      default: return Promise.resolve(false);
    }
    return Promise.resolve(true);
  }

  // ================================================================ 出口与挂接 ==
  SG.EngageScreen = {
    monthStart, card: showCard, build, caravan, explore, overview, diplomacy, diplomacyOn, missions, hall, victory, touhu, debate,
    ledgerLine, dossier, medals, festivalThing, preview, sampleCard, bondsTab,
    PREVIEWS: ['card', 'card-result', 'festival', 'wenhui', 'demand', 'build', 'caravan', 'explore', 'overview', 'missions', 'diplomacy', 'bonds', 'feats', 'board', 'review', 'codex', 'victory-path', 'victory', 'touhu', 'debate'],
    _css: () => CSS.join('\n'),
  };
  let hooked = false;
  function hook() {
    if (hooked) return;
    if (!SG.StrategyScreen || !SG.StrategyScreen.extraCmds || !SG.Shell || !SG.Shell.agendaSources) return;
    hooked = true;
    SG.StrategyScreen.extraCmds.push(extraCmds);
    SG.Shell.agendaSources.push(agendaSource);
    if (SG.CharacterScreen && SG.CharacterScreen.registerTab) SG.CharacterScreen.registerTab('bonds', { label: '关系', icon: 'bonds', build: bondsTab, readOnly: true });
    if (SG.Events && SG.Events.on) {
      SG.Events.on('engage.achievement', id => { try { medalAdd('ach', id); achQ.push(id); const s = strat(); if (!(s && s.endMonth)) setTimeout(flushAch, 500); } catch (e) { /* 忽略 */ } });
      SG.Events.on('engage.victory', kind => { vicQ.push(kind); });
    }
    try { ensureIcons(); } catch (e) { /* 忽略 */ }
    // tests/engage.html：index.html?start=…&engage=<画面> 开局后直接打开那个画面
    try {
      const view = new URLSearchParams(location.search).get('engage');
      if (view) {
        const t0 = Date.now();
        const wait = () => { const s = strat(); if (s && SG.Shell.el && SG.Shell.el.beam && live() && !s.busy && !UI().anyModal()) { setTimeout(() => preview(view, {}), 600); return; } if (Date.now() - t0 < 120000) setTimeout(wait, 300); };
        wait();
      }
    } catch (e) { /* 无地址栏 */ }
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook); else setTimeout(hook, 0);
    if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('load', hook);
  }
})();
