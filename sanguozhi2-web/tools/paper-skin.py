#!/usr/bin/env python3
"""由 css/ui-ink.css（与 css/ink-fx.css）生成 css/ui-paper.css：把深色的墨底面换成白纸黑字。

做法：逐条读水墨主题的规则；凡是「深色面」上的规则（不是纸面、不是深色小牌、不是浮在 3D 画面上的小标签），
照原选择器再写一条，只改颜色：纸色字 → 墨色字、浅色线 → 淡墨线、墨底 → 白纸、浅笔痕纹理去掉。
特异度相同、文件排在后面，所以覆盖原规则；原文件一字不改，删掉 ui-paper.css 的 <link> 就回到原样。
用法：python3 tools/paper-skin.py
"""
import re, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

PAPER_SEL = re.compile(r'\.(sg-paper|is-paper|sg-page|sg-say\b|sg-sheet|sg-slip|sg-cal\b|sg-ais-paper|sg-win-side)|\.sg-citylabel(?!\.is-selected)')
# 浮在 3D 画面上的小标签与单挑 / 合战的 HUD：仍用深色（压在画面上看得清）
KEEP_SEL = re.compile(r'\.sg-tm-i\.is-cur|\.primary|\.k-seal|\.sgd|\.ak-|\.sg-clash|\.sg-cv-|sg-tny-duellabel|#rotate-hint|\.sg-shop-reveal|\.sg-office-cer|\.sg-bmark|\.sg-quiver|\.sg-tny-rd|\.sg-tny-blk|\.sg-uinfo|\.sg-unitinfo|\.sg-sp-tier')
DARK_BADGE = re.compile(r'background(-color)?\s*:[^;]*(var\(--ink-ink\)|var\(--ik-black\)|var\(--ink-zhu\)|var\(--ik-zhu|var\(--zhu|var\(--ik-ink-[23]\)|#b8392a|#B8392A)', re.I)

def rgba_light(m):
    a = float(m.group(1))
    return 'rgba(30, 26, 25, %s)' % (('%.3f' % min(1, a * 1.15)).rstrip('0').rstrip('.'))

def rgba_dark_bg(m):
    a = float(m.group(2))
    return 'rgba(232, 222, 200, %s)' % m.group(2)

# 第八版：只朝一个方向换——字与线只会变深（纸色字 → 墨色），底只会变浅（墨底 → 白纸）。
# 第七版把 --ink-paper / --ink-ink 两向对调，原本就是纸面上的墨字（标题画面的菜单、大字、语言切换……）被换成了纸色字，几乎看不见
COMMON = [
    (r'var\(--ik-tx-veil\)[^,;]*,\s*', ''),                           # 浅笔痕纹理：去掉
    (r'var\(--ik-tx-wash\)', 'var(--ik-tx-paper)'),
    (r'var\(--ik-wash\)', 'var(--pp-sheet)'),
    (r'var\(--ik-line-soft\)', 'var(--ik-pline-soft)'), (r'var\(--ik-line-hi\)', 'rgba(30, 26, 25, .7)'), (r'var\(--ik-line\)', 'var(--ik-pline)'),
    (r'var\(--good-hi\)', 'var(--good)'), (r'var\(--bad-hi\)', 'var(--bad)'), (r'var\(--ik-zhu-pale\)', 'var(--ik-zhu-lo)'),
    (r'--ik-stroke-pale', '--ik-stroke-dry'), (r'--ik-stroke-short-pale', '--ik-stroke-short'), (r'--ik-stroke-v-pale', '--ik-stroke-v'),
    (r'--ik-bamboo-pale', '--ik-bamboo-faint'), (r'--ik-plum-pale', '--ik-plum'), (r'--ik-mountain-pale', '--ik-mountain-faint'),
    (r'--ik-caret-pale', '--ik-caret'), (r'var\(--ik-edge-paper\)', 'var(--ik-edge)'),
]
# 字、线、描边：浅 → 深
DARKEN = [
    (r'var\(--ink-paper2?\)', 'var(--ink-ink)'),
    (r'var\(--ik-text-hi\)|#fbf6ea|#fff8ea|#f4ecd9', 'var(--ink-ink)'),
    (r'var\(--ik-text\)', 'var(--ink-ink)'),
    (r'var\(--ik-muted\)|#b9b0a0|#b3aa9a|#cfc6b3', 'var(--ik-ink-3)'),
    (r'var\(--ik-faint\)|#8f887c', '#7a7268'),
]
# 底：深 → 浅
LIGHTEN = [
    (r'var\(--ink-ink\)', 'var(--ink-paper)'),
    (r'var\(--ik-grey-2\)|#3b3633|#38332f', '#d6cab0'), (r'var\(--ik-grey\)|#2b2725|#292523', 'var(--ink-paper2)'),
]
BG_PROPS = re.compile(r'^(background|--)')

def convert(prop, val):
    p = prop.strip().lower()
    if p == 'text-shadow':
        return 'none' if re.search(r'rgba\(0, ?0, ?0|rgba\(19|rgba\(30', val) else None
    if p in ('backdrop-filter', '-webkit-backdrop-filter'): return None
    v = val
    for a, b in COMMON: v = re.sub(a, b, v)
    if BG_PROPS.match(p):
        for a, b in LIGHTEN: v = re.sub(a, b, v)
        v = re.sub(r'rgba\((30, ?26, ?25|19, ?17, ?16|24, ?21, ?20|34, ?30, ?28|43, ?39, ?\d+|59, ?54, ?\d+), ?([\d.]+)\)', rgba_dark_bg, v)
    else:
        for a, b in DARKEN: v = re.sub(a, b, v)
        v = re.sub(r'rgba\(239, ?230, ?210, ?([\d.]+)\)', rgba_light, v)
    return v if v != val else None

def rules(css):
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
    # 只取最外层与 @media 里一层的规则
    out, i = [], 0
    for m in re.finditer(r'(@media[^{]+)\{((?:[^{}]*\{[^{}]*\})*)\s*\}|([^{}@]+)\{([^{}]*)\}', css):
        if m.group(1):
            for sel, body in re.findall(r'([^{}]+)\{([^{}]*)\}', m.group(2)): out.append((m.group(1).strip(), sel, body))
        else: out.append((None, m.group(3), m.group(4)))
    return out

def main():
    out = ['/* 由 tools/paper-skin.py 生成：白纸黑字的界面皮（覆盖 css/ui-ink.css 与 css/ink-fx.css 的深色面）。不要手改。 */', HEAD]
    for name in ('css/ui-ink.css', 'css/ink-fx.css'):
        for media, sel, body in rules(open(os.path.join(ROOT, name), encoding='utf-8').read()):
            s = ' '.join(sel.split())
            if not s or s.startswith('html.sg-ink {') or s in ('html.sg-ink', 'html.sg-ink, html.sg-ink body', 'html.sg-ink body') or s.startswith('@'): continue
            if '@keyframes' in s or re.match(r'^(from|to|\d+%)', s): continue
            if PAPER_SEL.search(s) and not re.search(r'\.sg-(lacquer|panel|tip|toast)\b', s): continue
            if KEEP_SEL.search(s): continue
            if DARK_BADGE.search(body): continue
            decls = []
            for d in body.split(';'):
                if ':' not in d: continue
                prop, val = d.split(':', 1)
                if prop.strip().startswith('--ik-') and prop.strip() not in ('--ik-text', '--ik-muted'): continue
                nv = convert(prop, val)
                if nv is not None: decls.append('%s: %s' % (prop.strip(), nv.strip()))
            if decls:
                r = '%s { %s; }' % (s, '; '.join(decls))
                out.append(media + ' { ' + r + ' }' if media else r)
    out.append(TAIL)
    open(os.path.join(ROOT, 'css/ui-paper.css'), 'w', encoding='utf-8').write('\n'.join(out) + '\n')
    print('css/ui-paper.css', len(out) - 3, 'rules')

HEAD = r'''html.sg-ink {
  /* 纸：第八版由近白（#F7F2E6）压暗成温和的米黄（玩家：太白太亮）；纹理只留极淡的纤维 */
  --pp-white: #E8DEC8; --pp-white2: #DCD0B5;
  --pp-sheet: linear-gradient(rgba(232, 222, 200, .84), rgba(232, 222, 200, .84)), var(--ik-tx-paper) 0 0 / 320px 320px repeat, var(--pp-white);
  --ik-text: var(--ink-ink); --ik-text-hi: #0e0c0b; --ik-muted: var(--ik-ink-3); --ik-faint: #7a7268;
  --ik-line: rgba(30, 26, 25, .34); --ik-line-soft: rgba(30, 26, 25, .15); --ik-line-hi: rgba(30, 26, 25, .7);
  --ik-grey: var(--ink-paper2); --ik-grey-2: #d6cab0;
  --ik-shadow: 0 14px 34px -14px rgba(0, 0, 0, .45), 0 2px 6px rgba(0, 0, 0, .2);
  --lq-0: #DCD2BB; --lq-1: #E5DBC5; --lq-2: #DFD5BE; --lq-3: #D2C6AB; --lq-rim: #a59a86;
  --gold: var(--ik-ink-2); --gold-hi: var(--ink-ink); --gold-lo: var(--ik-ink-3);
  --bronze: #8a8279; --bronze-hi: #6b655f; --bronze-lo: #d3c5a4;
  --dai: #DCD1BA; --dai-hi: #E5DBC5; --dai-lo: #CFC3A8;
  --lamp: var(--ink-ink); --lamp-glow: rgba(30, 26, 25, .14);
  --good-hi: var(--good); --bad-hi: var(--bad);
  --sg-gold: var(--ik-ink-2); --sg-gold-hi: var(--ink-ink); --sg-gold-deep: var(--ik-ink-3); --sg-gold-dim: rgba(30, 26, 25, .3);
  --sg-text: var(--ink-ink); --sg-muted: var(--ik-ink-3); --sg-muted2: var(--ik-ink-3); --sg-good: var(--good); --sg-bad: var(--bad);
  --sg-ink: rgba(232, 222, 200, .96); --sg-ink2: rgba(222, 212, 190, .97);
  --c-text: var(--ink-ink); --c-muted: var(--ik-ink-3); --c-good: var(--good); --c-bad: var(--bad); --c-strong: #0e0c0b; --c-gold: var(--ik-ink-2);
  --v6-lq-0: #DCD2BB; --v6-lq-1: #E5DBC5; --v6-lq-2: #DFD5BE; --v6-lq-3: #D2C6AB;
  /* 品级色：原来是给深底配的浅色，纸上压深一档 */
  --r-common: #636c77; --r-uncommon: #2f7a40; --r-rare: #2462ad; --r-epic: #7840ad; --r-legend: #a86200;
  --v6-gold: var(--ik-ink-3); --v6-gold-hi: var(--ink-ink); --v6-gold-lo: var(--ik-ink-2);
  --v6-line: var(--ik-pline); --v6-line-soft: var(--ik-pline-soft); --v6-line-hi: rgba(30, 26, 25, .7);
  --v6-text: var(--ink-ink); --v6-muted: var(--ik-ink-3); --v6-edge: #a59a86;
  --tx-lacquer: var(--ik-tx-paper) !important;
  --brush-line-light: var(--ik-stroke-dry) !important; --brush-under: var(--ik-stroke-short) !important;
}
html.sg-ink body { color: var(--ink-ink); }
/* 面上的字一律墨色、不加阴影 */
html.sg-ink .sg-lacquer, html.sg-ink .sg-panel, html.sg-ink .sg-dialog, html.sg-ink .sg-tip, html.sg-ink .sg-toast { text-shadow: none; }'''

TAIL = r'''/* 模态遮罩：淡一些，不压暗整个画面 */
html.sg-ink .sg-modal::before { background: radial-gradient(130% 100% at 50% 45%, rgba(30, 26, 25, .16), rgba(19, 17, 16, .42)); -webkit-backdrop-filter: blur(1.5px); backdrop-filter: blur(1.5px); }
html.sg-ink.sg-hc .sg-lacquer, html.sg-ink.sg-hc .sg-panel, html.sg-ink.sg-hc .sg-dialog { background: var(--pp-white); }
/* ---- 第八版：对比度检查（scratch contrast.mjs）找出来的字：深底小牌上的字仍用纸色，纸上的浅字压深 ---- */
html.sg-ink .sg-tm-k { color: rgba(30, 26, 25, .82); background: rgba(232, 222, 200, .8); border-color: rgba(30, 26, 25, .4); }
html.sg-ink .sg-tm-i.is-cur .sg-tm-k { color: var(--ink-ink); background: rgba(232, 222, 200, .9); border-color: rgba(30, 26, 25, .5); }
html.sg-ink .sg-scen-name { color: var(--ink-ink); }
html.sg-ink .sg-quiver-n { color: var(--ink-ink); }
html.sg-ink .sg-quiver-n small { color: var(--ik-ink-3); }
html.sg-ink .sg-btn[aria-disabled="true"], html.sg-ink .sg-btn.is-locked, html.sg-ink .sg-btn.k-tile.is-locked { color: #6f685f; }
html.sg-ink .sg-gens-bars > span { color: var(--ik-ink-3); }
html.sg-ink .sg-gens-bars > b { color: var(--ink-ink); }
html.sg-ink .sg-char-meta { color: var(--ik-ink-2); }
html.sg-ink .sg-lvseal, html.sg-ink .sg-lvseal b { color: var(--ink-paper) !important; }
html.sg-ink .sg-char-head .sg-lvseal small { color: var(--ik-ink-2); }
html.sg-ink .sg-chip-m { color: #fff8ea; }
html.sg-ink .sg-chip-m.is-combo { color: var(--ink-ink); }
html.sg-ink .sg-chip-m.is-open { color: var(--jade); }
html.sg-ink .sg-tny-vsbig .sg-tny-row .sg-btn.k-plaque:not(.primary) { color: var(--ink-paper) !important; }
html.sg-ink .sg-eng-tile.is-unk { opacity: .85; }
html.sg-ink .sg-eng-tile.is-unk .sg-eng-glyph { filter: grayscale(.7); }
html.sg-ink svg.ico.ico-prestige text { fill: #fff8ea !important; }
html.sg-ink .sg-keepc, html.sg-ink .sg-tny-vf { filter: brightness(.72) saturate(1.15); }
html.sg-ink .sg-slotcard.is-empty .sg-slot-tag { opacity: 1; }
/* 不可用的项仍是淡的，但字要看得清 */
html.sg-ink .sg-form.is-locked, html.sg-ink .sg-btn.k-ghost:disabled, html.sg-ink .sg-cand.is-off { opacity: .74; }
html.sg-ink .sg-eng-act.is-off b, html.sg-ink .sg-eng-act.is-off small { opacity: .78; }
/* 列表里不可选的条目：不再整条压到 40% 透明，字用淡墨（仍看得清）；悬停照样有说明纸签 */
html.sg-ink .sg-item:disabled, html.sg-ink .sg-item.is-disabled { opacity: 1; filter: none; background: rgba(30, 26, 25, .035); }
html.sg-ink .sg-item.is-disabled :is(.sg-item-label, .sg-item-right, .sg-item-desc, .sg-muted) { color: #6f685f; }
/* ---- 第九版：战场与交锋 ---- */
/* 交锋画面是深色底：名字、兵力、模式字都用纸色 */
html.sg-ink .sg-clash-name, html.sg-ink .sg-clash-num, html.sg-ink .sg-clash-mode { --c-strong: #fff8ea; }
html.sg-ink .sg-clash-name b, html.sg-ink .sg-clash-num b, html.sg-ink .sg-clash-mode b { color: #fff8ea !important; text-shadow: 0 2px 0 rgba(0, 0, 0, .6), 0 0 12px rgba(0, 0, 0, .55) !important; }
html.sg-ink .sg-clash-num small, html.sg-ink .sg-clash-mode small { color: rgba(255, 248, 234, .82) !important; text-shadow: 0 1px 0 rgba(0, 0, 0, .6); }
html.sg-ink .sg-clash-num.is-hit b { color: #ffb3a1 !important; }
/* 战场右下的深色牌子：字用纸色；悬停只是略亮的墨色，不翻成纸 */
html.sg-ink .sg-battle-actions .sg-btn:not(.primary), html.sg-ink .sg-battle-actions .sg-btn:not(.primary) b { color: #fff8ea !important; }
html.sg-ink .sg-battle-actions .sg-btn:not(.primary) { --c-strong: #fff8ea; text-shadow: none; }
@media (hover: hover) { html.sg-ink .sg-battle-actions .sg-btn:not(.primary):hover:not(:disabled) { background: var(--ik-tx-wash) 0 0 / 384px 384px, #3a3431; } }
html.sg-ink .sg-battle-actions .sg-btn:not(.primary):disabled { color: rgba(255, 248, 234, .6) !important; }
/* 行动力点、敌我颜色：纸上用深一档 */
html.sg-ink .sg-tokens { color: var(--ink-ink); }
html.sg-ink { --sg-side0: #1f5c9e; --sg-side1: #a8331f; }
html.sg-ink .sg-side0 { color: #1f5c9e; }
html.sg-ink .sg-side1 { color: #a8331f; }
html.sg-ink .sg-side2 { color: #7a5208; }
html.sg-ink .sg-battle-top .sg-sep { color: var(--ik-ink-3); }
html.sg-ink .sg-scout-row > b { color: #fff8ea !important; }
html.sg-ink .sg-uinfo .sg-tr, html.sg-ink .sg-unitinfo-troops { color: #f3ead6; font-weight: 600; }
/* ---- 第十版：城面板指令格 —— 毛笔字 + 小画、加高、墨边、悬停发光扫光、按下溅墨盖印 ---- */
html.sg-ink .sg-dock-grp { color: color-mix(in srgb, var(--gc, #3b3531) 40%, #1e1a19) !important; font-size: max(var(--fs-min), 1.05rem); }
/* 按钮通用的悬停笔触在格子上正好压在字上，像删除线：格子不用 */
html.sg-ink .sg-btn.k-tile::before { display: none; }
html.sg-ink .sg-btn.k-tile {
  display: grid; grid-template-columns: 1fr auto auto 1fr; grid-template-rows: 1fr auto; align-items: center; column-gap: 3px; row-gap: 4px;
  height: auto; min-height: 78px; padding: 8px 3px 9px; border-radius: 4px;
  border: 1.5px solid rgba(30, 26, 25, .58);
  background: linear-gradient(180deg, rgba(255, 252, 244, .74), rgba(238, 229, 210, .6));
  box-shadow: inset 0 0 0 2px rgba(255, 252, 244, .6), inset 0 0 0 3px rgba(30, 26, 25, .1), 0 2px 0 rgba(30, 26, 25, .28);
  transition: box-shadow .18s ease, border-color .18s ease, transform .18s ease, background .18s ease;
}
html.sg-ink .sg-btn.k-tile > .ico { position: relative; z-index: 1; filter: none; }
html.sg-ink .sg-btn.k-tile > .ico:not(.sg-pict) { grid-column: 2; grid-row: 1; width: 40px; height: 40px; }
html.sg-ink .sg-btn.k-tile > .sg-pict { grid-column: 3; grid-row: 1; width: 26px; height: 26px; align-self: end; margin-bottom: 1px; transition: transform .2s ease; }
html.sg-ink .sg-btn.k-tile > .sg-tile-lb { position: relative; z-index: 1; grid-column: 1 / -1; grid-row: 2; justify-self: center; max-width: 100%; overflow: hidden; text-overflow: ellipsis;
  color: var(--ink-ink); font-weight: 600; letter-spacing: .04em; line-height: 1.15; padding: 0 2px; }
html.sg-short.sg-ink .sg-btn.k-tile { min-height: 64px; padding: 5px 2px 6px; row-gap: 2px; }
html.sg-short.sg-ink .sg-btn.k-tile > .ico:not(.sg-pict) { width: 32px; height: 32px; }
html.sg-short.sg-ink .sg-btn.k-tile > .sg-pict { width: 20px; height: 20px; }
/* 武将列表保底：至少两行半可见。面板变矮时先缩指令格（两档），再不够就整栏滚动，不把武将挤没 */
html.sg-ink:not(.sg-short) .sg-cp-body { container-type: size; overflow-y: auto; overflow-x: hidden; scrollbar-width: thin; scrollbar-color: rgba(30, 26, 25, .35) transparent; }
html.sg-ink:not(.sg-short) .sg-cp-ledger { min-height: auto; }
html.sg-ink:not(.sg-short) .sg-gl { flex: 1 1 0px; min-height: 128px; }
@container (max-height: 760px) {
  html.sg-ink:not(.sg-short) .sg-btn.k-tile { min-height: 64px; padding: 5px 2px 6px; row-gap: 2px; }
  html.sg-ink:not(.sg-short) .sg-btn.k-tile > .ico:not(.sg-pict) { width: 32px; height: 32px; }
  html.sg-ink:not(.sg-short) .sg-btn.k-tile > .sg-pict { width: 20px; height: 20px; }
  html.sg-ink:not(.sg-short) .sg-dock { gap: 5px; padding-top: 8px; }
}
@container (max-height: 580px) {
  html.sg-ink:not(.sg-short) .sg-btn.k-tile { min-height: 54px; padding: 4px 2px 5px; row-gap: 1px; }
  html.sg-ink:not(.sg-short) .sg-btn.k-tile > .ico:not(.sg-pict) { width: 27px; height: 27px; }
  html.sg-ink:not(.sg-short) .sg-btn.k-tile > .sg-pict { width: 17px; height: 17px; }
  html.sg-ink:not(.sg-short) .sg-btn.k-tile > .sg-tile-lb { font-size: max(var(--fs-min), .8rem); line-height: 1.15; }
  html.sg-ink:not(.sg-short) .sg-dock { gap: 4px; padding-top: 6px; }
}
html.sg-ink .sg-tile-fx { position: absolute; inset: 0; overflow: hidden; border-radius: inherit; pointer-events: none; z-index: 0; }
html.sg-ink .sg-tile-sheen { position: absolute; top: -20%; bottom: -20%; left: -60%; width: 45%; opacity: 0; background: linear-gradient(100deg, transparent, rgba(255, 255, 255, .75) 50%, transparent); transform: skewX(-18deg); }
html.sg-ink .sg-tile-splash { position: absolute; pointer-events: none; color: color-mix(in srgb, var(--tc, #3b3531) 55%, #1e1a19); }
html.sg-ink .sg-tile-splash svg { display: block; width: 100%; height: 100%; overflow: visible; }
html.sg-ink .sg-tile-splash .b, html.sg-ink .sg-tile-splash .d { fill: currentColor; }
@keyframes sg-tile-sheen { 0% { transform: translateX(0) skewX(-18deg); opacity: 0; } 15% { opacity: 1; } 100% { transform: translateX(430%) skewX(-18deg); opacity: 0; } }
@keyframes sg-glyph-hover { 0% { transform: none; } 45% { transform: translateY(-3px) scale(1.1); } 100% { transform: translateY(-1px) scale(1.06); } }
@keyframes sg-glyph-stamp { 0% { transform: scale(1.4) rotate(-10deg); opacity: .6; } 40% { transform: scale(.86) rotate(2deg); opacity: 1; } 70% { transform: scale(1.07); } 100% { transform: none; } }
@keyframes sg-ring-spin { from { transform: rotate(-140deg); } to { transform: rotate(0deg); } }
@media (hover: hover) {
  html.sg-ink .sg-btn.k-tile:hover:not(:disabled):not(.is-locked):not(.primary-tile) {
    transform: translateY(-2px);
    border-color: color-mix(in srgb, var(--tc, #3b3531) 65%, #1e1a19);
    background: linear-gradient(180deg, rgba(255, 253, 247, .97), rgba(247, 240, 226, .9));
    box-shadow: inset 0 0 0 2px rgba(255, 252, 244, .85), inset 0 0 0 3px color-mix(in srgb, var(--tc, #3b3531) 40%, transparent),
      0 0 0 1px color-mix(in srgb, var(--tc, #3b3531) 55%, transparent), 0 0 20px 3px color-mix(in srgb, var(--tc, #3b3531) 50%, transparent), 0 7px 12px -6px rgba(0, 0, 0, .45);
  }
  html.sg-ink .sg-btn.k-tile:hover:not(.is-locked) > .ico:not(.sg-pict) { animation: sg-glyph-hover .45s ease-out forwards; }
  html.sg-ink .sg-btn.k-tile:hover:not(.is-locked) > .ico:not(.sg-pict) .ig-r { filter: drop-shadow(0 0 3px var(--tc, #3b3531)); }
  html.sg-ink .sg-btn.k-tile:hover:not(.is-locked) > .sg-pict { transform: translateY(-2px) rotate(-8deg) scale(1.08); }
  html.sg-ink .sg-btn.k-tile:hover:not(.is-locked) .sg-tile-sheen { animation: sg-tile-sheen .85s ease-out; }
}
html.sg-ink .sg-btn.k-tile.is-stamp > .ico:not(.sg-pict) { animation: sg-glyph-stamp .5s cubic-bezier(.2, .8, .2, 1) !important; }
html.sg-ink .sg-btn.k-tile.is-stamp > .ico:not(.sg-pict) .ig-r, html.sg-ink .sg-btn.k-tile.is-stamp > .ico:not(.sg-pict) .ig-d { transform-origin: 32px 32px; animation: sg-ring-spin .5s cubic-bezier(.2, .8, .2, 1); }
html.sg-ink .sg-btn.k-tile.is-locked { border-color: rgba(30, 26, 25, .28); background: rgba(255, 252, 244, .25); box-shadow: none; }
html.sg-ink .sg-btn.k-tile.is-locked > .ico { filter: grayscale(1); opacity: 1; }
html.sg-ink .sg-btn.k-tile.is-locked > .sg-pict { opacity: .5; }
html.sg-ink .sg-btn.k-tile.is-locked .ico-glyph .ig-g { fill: #6f685f; }
html.sg-ink .sg-btn.k-tile.is-locked .ico-glyph .ig-r, html.sg-ink .sg-btn.k-tile.is-locked .ico-glyph .ig-d { opacity: .35; }
html.sg-ink .sg-btn.k-tile.is-locked .sg-tile-lb { font-weight: 400; color: #6f685f; }
/* 出征（朱牌）：一方朱色的牌，字压在一方纸印上 */
html.sg-ink .sg-btn.k-tile.primary-tile { --tc: #e0604a; background: var(--ik-tx-veil) 0 0 / 256px 256px, linear-gradient(180deg, #b8392a, #8f2a1d); border-color: #5a170f; box-shadow: inset 0 0 0 2px rgba(255, 220, 200, .25), 0 2px 0 rgba(30, 26, 25, .35); }
@media (hover: hover) { html.sg-ink .sg-btn.k-tile.primary-tile:hover:not(:disabled) { transform: translateY(-2px); background: var(--ik-tx-veil) 0 0 / 256px 256px, linear-gradient(180deg, #cc4530, #9c2f20); border-color: #3a0d08; box-shadow: inset 0 0 0 2px rgba(255, 230, 210, .4), 0 0 22px 4px rgba(224, 96, 74, .6), 0 7px 12px -6px rgba(0, 0, 0, .5); } }
html.sg-ink .sg-btn.k-tile.primary-tile .ico-glyph .ig-w { fill: #f3ead8; opacity: .95; }
html.sg-ink .sg-btn.k-tile.primary-tile .ico-glyph .ig-r { fill: #f3ead8; }
html.sg-ink .sg-btn.k-tile.primary-tile .ico-glyph .ig-d { stroke: #f3ead8; }
html.sg-ink .sg-btn.k-tile.primary-tile > .sg-pict { filter: brightness(1.6) grayscale(.3); }
html.sg-ink .sg-btn.k-tile.primary-tile .sg-tile-lb { color: #fff8ea; }
html.sg-ink .sg-btn.k-tile.primary-tile .sg-tile-splash { color: #3a0d08; }
/* 顶梁圆钮：右下角配一个小画；悬停的名字是纸签墨字，压在城面板之上 */
html.sg-ink .sg-btn.k-icon .sg-ib-pict { position: absolute; right: -6px; bottom: -6px; z-index: 2; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; pointer-events: none;
  background: #f7f0e2; border: 1px solid rgba(30, 26, 25, .6); box-shadow: 0 1px 3px rgba(0, 0, 0, .3); }
html.sg-ink .sg-btn.k-icon .sg-ib-pict .ico { width: 17px; height: 17px; }
html.sg-ink .sg-btn.k-icon .sg-ib-lbl { top: calc(100% + 9px); z-index: 40; color: var(--ink-ink); font-weight: 600; text-shadow: none; padding: 3px 9px 4px; border-radius: 2px;
  background: #f3eddf; border: 1px solid rgba(30, 26, 25, .6); box-shadow: 0 6px 14px -6px rgba(0, 0, 0, .55); }
html.sg-ink .sg-beam:hover, html.sg-ink .sg-beam:focus-within { z-index: 6; }
@media (hover: hover) { html.sg-ink .sg-btn.k-icon:not(.k-close):hover:not(:disabled) .sg-ib-face .ig-r { filter: drop-shadow(0 0 3px rgba(184, 57, 42, .6)); } }
/* 一般按钮里的毛笔字图标旁的小画 */
html.sg-ink .sg-btn > .sg-pict.is-inline { width: 1.15em; height: 1.15em; margin: 0 .1em 0 -.2em; flex: none; }
/* 悬停键帽：纸底墨字 */
html.sg-ink .sg-btn[data-key]:hover::after { color: var(--ink-ink); background: rgba(243, 236, 222, .96); border-color: rgba(30, 26, 25, .6); font-weight: 600; }
html.sg-ink .sg-gr-off { color: var(--ik-ink-2); }
/* 顶梁的圆钮是深色漆面、结束本月是朱色圆盘：上面的毛笔字用纸色 */
html.sg-ink .sg-es-disc .ico-glyph .ig-g { fill: #f6eedc; }
html.sg-ink .sg-es-disc .ico-glyph .ig-w { opacity: 0; }
html.sg-ink .sg-es-disc .ico-glyph .ig-r { fill: #f6eedc; opacity: .75; }
html.sg-ink .sg-es-disc .ico-glyph .ig-d { stroke: #f6eedc; }
/* 顶梁圆钮：纸面圆片、墨边，字是墨色 */
html.sg-ink .sg-btn.k-icon:not(.k-close) { background: radial-gradient(circle at 45% 35%, #f7f0e2, #dcd0b6 82%); border: 1px solid rgba(30, 26, 25, .72); box-shadow: inset 0 0 0 2px rgba(255, 252, 244, .55), inset 0 0 0 3px rgba(30, 26, 25, .2), 0 2px 6px rgba(0, 0, 0, .3); }
@media (hover: hover) { html.sg-ink .sg-btn.k-icon:not(.k-close):hover:not(:disabled) { background: radial-gradient(circle at 45% 35%, #fffaf0, #e8dec8 82%); border-color: var(--ink-ink); box-shadow: inset 0 0 0 2px rgba(255, 252, 244, .7), inset 0 0 0 3px rgba(30, 26, 25, .3), 0 4px 10px rgba(0, 0, 0, .35); } }
html.sg-ink .sg-btn.k-icon:not(.k-close)::after { opacity: 0; }
html.sg-ink .sg-btn.k-icon.is-locked:not(.k-close)::after, html.sg-ink .sg-btn.k-icon[aria-disabled="true"]:not(.k-close)::after { opacity: .9; }
/* ---- 第九版：说明纸签（悬停 / 长按）改成纸底墨字：装备的品级色（深一档）在纸上才看得清 ---- */
html.sg-ink .sg-tip, html.sg-ink .sg-toast {
  --ink: var(--ink-ink); --ink-2: var(--ik-ink-2); --ink-3: var(--ik-ink-3); --zhu-lo: var(--ik-zhu-lo); --zhu: var(--ink-zhu); --zhu-ink: var(--ik-zhu-lo);
  --rt-legend: #8f5208; --rt-epic: #7a3bb0; --rt-rare: #2a62a3; --rt-uncommon: #2f6e3e; --rt-common: #555c64;
  --war-t: #a8331f; --int-t: #2a62a3; --pol-t: #2f6e3e;
  --gold: var(--ik-ink-2); --gold-hi: var(--ink-ink); --gold-lo: var(--ik-ink-3);
  --c-text: var(--ink-ink); --c-muted: var(--ik-ink-3); --c-strong: var(--ink-ink); --c-gold: var(--ik-ink-2);
  --sg-text: var(--ink-ink); --sg-muted: var(--ik-ink-3); --sg-muted2: var(--ik-ink-3); --sg-gold: var(--ik-ink-2);
  --v6-gold: var(--ik-ink-3); --v6-gold-hi: var(--ink-ink); --v6-gold-lo: var(--ik-ink-2); --v6-muted: var(--ik-ink-3); --v6-text: var(--ink-ink);
  --v6-line: var(--ik-pline); --v6-line-soft: var(--ik-pline-soft); --v6-line-hi: rgba(30, 26, 25, .7);
  --lamp-glow: rgba(30, 26, 25, .14);
  color: var(--ink-ink);
  background: linear-gradient(rgba(243, 237, 223, .9), rgba(243, 237, 223, .9)), var(--ik-tx-paper) 0 0 / 320px 320px repeat, #F3EDDF;
  border: 1px solid rgba(30, 26, 25, .55);
  box-shadow: inset 0 0 0 1px rgba(255, 252, 244, .5), 0 10px 26px -10px rgba(0, 0, 0, .55);
}
html.sg-ink .sg-tip .sg-muted, html.sg-ink .sg-toast .sg-muted { color: var(--ik-ink-3); }
html.sg-ink .sg-tip .sg-tip-h { color: var(--ink-ink); border-bottom: 1px solid rgba(30, 26, 25, .18); padding-bottom: .25em; }
html.sg-ink .sg-tip .sg-tip-b { color: var(--ik-ink-2); }
/* ---- 第九版：单挑的出招表 / 结算卡仍是深色烟墨底：在卡内把文字变量换回深底用的浅色 ---- */
html.sg-ink .sgd-card {
  --ik-text: var(--ink-paper); --ik-text-hi: #fbf6ea; --ik-muted: #c4bba9; --ik-faint: #9d958a;
  --ik-line: rgba(239, 230, 210, .3); --ik-line-soft: rgba(239, 230, 210, .13); --ik-line-hi: rgba(239, 230, 210, .8);
  --c-text: var(--ink-paper); --c-muted: #c4bba9; --c-strong: #fbf6ea; --c-gold: var(--ink-paper);
  --sg-text: var(--ink-paper); --sg-muted: #c4bba9; --sg-muted2: #b3aa9a; --sg-gold: var(--ink-paper);
  --gold: #cfc6b3; --gold-hi: var(--ink-paper); --gold-lo: #8c857a;
  color: var(--ink-paper);
}
html.sg-ink .sgd-card .ak-row .n q { color: #fbf6ea; }
html.sg-ink .sgd-card .ak-note { color: #d6cdbb; }'''

if __name__ == '__main__': main()
