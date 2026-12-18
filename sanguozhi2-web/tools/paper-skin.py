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
html.sg-ink .sgd-card .ak-note { color: #d6cdbb; }
html.sg-ink { --ik-brush-frame: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 60' preserveAspectRatio='none'%3E%3Cfilter id='r' x='-2%25' y='-30%25' width='104%25' height='160%25'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='1.4 .7' numOctaves='2' seed='7'/%3E%3CfeDisplacementMap in='SourceGraphic' scale='3.2'/%3E%3C/filter%3E%3Cg filter='url%28%23r%29' fill='none' stroke='%231e1a19' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M1.5 4.8C150 2.6 450 7 598.5 3.6M596.4 1.2C598.2 20 594.6 40 596.8 58.8M598.8 55.4C450 58 150 53.8 1.2 56.8M3.6 58.8C1.8 40 5.6 20 3.2 1.2' stroke-width='5' vector-effect='non-scaling-stroke'/%3E%3Cpath d='M30 3.4C200 2.6 380 4.8 560 3M594.8 14C596 30 594 44 595.4 50M570 57.2C380 58.4 200 56 40 57.6M2.6 46C2 34 3.8 22 2.8 10' stroke-width='2.4' stroke-opacity='.55' stroke-dasharray='90 14 150 8 60 20' vector-effect='non-scaling-stroke'/%3E%3Cpath d='M10 8.6C160 7.4 430 9.8 588 7.8M590 52.6C430 54 170 51.4 14 53.2' stroke-width='1.1' stroke-opacity='.35' stroke-dasharray='50 9 110 6 34 12' vector-effect='non-scaling-stroke'/%3E%3C/g%3E%3C/svg%3E"); }
/* ---- 第十一版：选项条悬停 —— 毛笔墨框从左描到右、暖光、字加粗上浮 ---- */
html.sg-ink .sg-item { transition: background .18s ease, border-color .18s ease, transform .2s cubic-bezier(.2, .8, .2, 1), box-shadow .22s ease; }
html.sg-ink .sg-item::after { content: ""; position: absolute; inset: -4px -4px -4px -5px; pointer-events: none; background: var(--ik-brush-frame) center / 100% 100% no-repeat; opacity: 0; clip-path: inset(0 100% 0 0); transition: opacity .12s ease, clip-path .36s cubic-bezier(.3, .7, .2, 1); }
html.sg-ink .sg-item.sg-item-group::after { display: none; }
html.sg-ink .sg-item .sg-item-label, html.sg-ink .sg-item .sg-item-right { transition: transform .2s cubic-bezier(.2, .8, .2, 1), text-shadow .2s ease, color .2s ease; }
@media (hover: hover) {
  html.sg-ink .sg-item:hover:not(:disabled):not(.is-disabled) { border-color: transparent; background: linear-gradient(180deg, rgba(255, 252, 244, .78), rgba(243, 234, 214, .6)); box-shadow: 0 0 18px 2px rgba(214, 160, 60, .26), 0 9px 16px -10px rgba(30, 26, 25, .6); transform: translateY(-1px); }
  html.sg-ink .sg-item:hover:not(:disabled):not(.is-disabled)::after { opacity: 1; clip-path: inset(-4px -4px -4px -4px); }
  html.sg-ink .sg-item:hover:not(:disabled):not(.is-disabled) .sg-item-label { transform: translateY(-2px); color: #0e0c0b; -webkit-text-stroke: .5px currentColor; text-shadow: 0 2px 0 rgba(255, 252, 244, .9), 0 5px 7px rgba(30, 26, 25, .24); }
  html.sg-ink .sg-item:hover:not(:disabled):not(.is-disabled) .sg-item-right { transform: translateY(-1px); color: #2b2523; -webkit-text-stroke: .3px currentColor; }
}
html.sg-ink .sg-item:focus-visible::after { opacity: 1; clip-path: inset(-4px -4px -4px -4px); }

/* ---- 第十一版：物品图标 —— 精良以上加品级色描边与外光（史诗、传说呼吸），悬停放大、提亮、扫光 ---- */
html.sg-ink .sg-ia { transition: transform .22s cubic-bezier(.2, .8, .2, 1), filter .22s ease; }
html.sg-ink .sg-ia.r-uncommon { box-shadow: 0 0 0 1.5px #2f6e3e, 0 0 0 calc(var(--sz) * .07) rgba(95, 174, 110, .28), 0 0 calc(var(--sz) * .2) calc(var(--sz) * .02) rgba(95, 174, 110, .55); }
html.sg-ink .sg-ia.r-rare { box-shadow: 0 0 0 2px #2a62a3, 0 0 0 calc(var(--sz) * .08) rgba(74, 143, 220, .3), 0 0 calc(var(--sz) * .26) calc(var(--sz) * .04) rgba(74, 143, 220, .62); }
html.sg-ink .sg-ia.r-epic { box-shadow: 0 0 0 2px #7a3bb0, 0 0 0 calc(var(--sz) * .09) rgba(164, 100, 216, .32), 0 0 calc(var(--sz) * .3) calc(var(--sz) * .06) rgba(164, 100, 216, .7); animation: sg-ia-aura-e 2.8s ease-in-out infinite; }
html.sg-ink .sg-ia.r-legendary { box-shadow: 0 0 0 2px #8f5208, 0 0 0 calc(var(--sz) * .09) rgba(255, 214, 130, .6), 0 0 calc(var(--sz) * .34) calc(var(--sz) * .08) rgba(240, 165, 42, .8); animation: sg-ia-aura-l 2.2s ease-in-out infinite; }
@keyframes sg-ia-aura-e { 50% { box-shadow: 0 0 0 2px #7a3bb0, 0 0 0 calc(var(--sz) * .11) rgba(164, 100, 216, .5), 0 0 calc(var(--sz) * .44) calc(var(--sz) * .1) rgba(164, 100, 216, .85); } }
@keyframes sg-ia-aura-l { 50% { box-shadow: 0 0 0 2px #8f5208, 0 0 0 calc(var(--sz) * .12) rgba(255, 214, 130, .8), 0 0 calc(var(--sz) * .5) calc(var(--sz) * .13) rgba(240, 165, 42, .95); } }
html.sg-ink .sg-ia::after { content: ""; position: absolute; inset: 0; z-index: 4; border-radius: inherit; pointer-events: none; background: linear-gradient(115deg, transparent 38%, rgba(255, 255, 255, .62) 50%, transparent 62%) no-repeat; background-size: 260% 100%; background-position: 130% 0; opacity: 0; }
@media (hover: hover) {
  html.sg-ink .sg-ia:hover, html.sg-ink :is(.sg-slot, button, [role="button"]):hover > .sg-ia, html.sg-ink :is(button, [role="button"]):hover > .sg-slot > .sg-ia, html.sg-ink .sg-item:hover .sg-ia { transform: scale(1.12) rotate(-3deg); filter: brightness(1.12) saturate(1.2); z-index: 3; }
  html.sg-ink .sg-ia:hover::after, html.sg-ink :is(.sg-slot, button, [role="button"]):hover > .sg-ia::after, html.sg-ink :is(button, [role="button"]):hover > .sg-slot > .sg-ia::after, html.sg-ink .sg-item:hover .sg-ia::after { animation: sg-ia-shine .8s ease-out; }
}
@keyframes sg-ia-shine { from { background-position: 130% 0; opacity: 1; } to { background-position: -40% 0; opacity: 1; } }
html.sg-reduced .sg-ia, html.sg-motion-off .sg-ia { animation: none !important; }

/* ---- 第十一版：悬停名片（武将 / 装备）：纸签从上往下展开 ---- */
html.sg-ink .sg-tip.is-rich { max-width: none; padding: 0; border: 1.5px solid rgba(30, 26, 25, .75); border-radius: 3px; overflow: hidden;
  box-shadow: inset 0 0 0 3px rgba(255, 252, 244, .55), inset 0 0 0 4px rgba(30, 26, 25, .14), 0 16px 34px -12px rgba(0, 0, 0, .6);
  animation: sg-card-in .32s cubic-bezier(.2, .8, .2, 1) both; transform-origin: 50% 0; }
html.sg-ink .sg-tip.is-rich::before { display: none; }
@keyframes sg-card-in { from { opacity: 0; transform: translateY(10px) scale(.95); clip-path: inset(0 0 85% 0); } 55% { opacity: 1; } to { opacity: 1; transform: none; clip-path: inset(-40px); } }
html.sg-reduced .sg-tip.is-rich, html.sg-motion-off .sg-tip.is-rich, html.sg-reduced .sg-tip.is-rich *, html.sg-motion-off .sg-tip.is-rich * { animation: none !important; }
html.sg-ink .sg-tip.is-rich:has(.sg-itip.r-uncommon) { border-color: #2f6e3e; box-shadow: inset 0 0 0 3px rgba(255, 252, 244, .55), 0 0 14px 1px rgba(95, 174, 110, .35), 0 16px 34px -12px rgba(0, 0, 0, .6); }
html.sg-ink .sg-tip.is-rich:has(.sg-itip.r-rare) { border-color: #2a62a3; box-shadow: inset 0 0 0 3px rgba(255, 252, 244, .55), 0 0 18px 2px rgba(74, 143, 220, .42), 0 16px 34px -12px rgba(0, 0, 0, .6); }
html.sg-ink .sg-tip.is-rich:has(.sg-itip.r-epic) { border: 2px solid #7a3bb0; box-shadow: inset 0 0 0 3px rgba(255, 252, 244, .55), 0 0 22px 4px rgba(164, 100, 216, .5), 0 16px 34px -12px rgba(0, 0, 0, .6); }
html.sg-ink .sg-tip.is-rich:has(.sg-itip.r-legendary) { border: 2px solid #8f5208; box-shadow: inset 0 0 0 3px rgba(255, 240, 200, .7), inset 0 0 0 4px rgba(143, 82, 8, .4), 0 0 26px 6px rgba(240, 165, 42, .6), 0 16px 34px -12px rgba(0, 0, 0, .6); }

/* 武将名片 */
html.sg-ink .sg-tip .sg-gtip { width: 21rem; font-size: max(var(--fs-min), .88rem); color: #1e1a19; line-height: 1.4; }
html.sg-ink .sg-tip .sg-gtip-head { position: relative; display: flex; gap: 13px; align-items: center; padding: 13px 14px 11px; background: linear-gradient(100deg, color-mix(in srgb, var(--fc) 24%, transparent) 0%, transparent 64%); border-bottom: 1px solid rgba(30, 26, 25, .16); }
html.sg-ink .sg-tip .sg-gtip-pic { flex: none; width: 78px; height: 78px; border: 2px solid #1e1a19; border-radius: 3px; overflow: hidden; background: #e8dec8; box-shadow: 0 0 0 3px #F3EDDF, 0 0 0 5px var(--fc), 0 5px 10px -4px rgba(0, 0, 0, .5); animation: sg-gtip-pic .45s .04s cubic-bezier(.2, .9, .25, 1.2) both; }
html.sg-ink .sg-tip .sg-gtip-pic .sg-portrait { display: block; width: 78px !important; height: 78px !important; }
html.sg-ink .sg-tip .sg-gtip-pic .sg-portrait img { width: 100%; height: 100%; }
@keyframes sg-gtip-pic { from { transform: scale(.7) rotate(-6deg); opacity: 0; } to { transform: none; opacity: 1; } }
html.sg-ink .sg-tip .sg-gtip-id { min-width: 0; flex: 1; }
html.sg-ink .sg-tip .sg-gtip-name { position: relative; display: inline-flex; align-items: center; gap: 8px; font-family: var(--f-brush); font-size: 1.8rem; line-height: 1.15; color: #0e0c0b; letter-spacing: .06em; padding-bottom: 4px; }
html.sg-ink .sg-tip .sg-gtip-name::after { content: ""; position: absolute; left: -2px; right: -10px; bottom: 0; height: 4px; border-radius: 3px 1px 2px 4px; background: linear-gradient(90deg, #1e1a19 0%, #1e1a19 55%, rgba(30, 26, 25, .15) 100%); transform-origin: 0 50%; animation: sg-gtip-stroke .5s .14s cubic-bezier(.3, .7, .2, 1) both; }
@keyframes sg-gtip-stroke { from { transform: scaleX(0); } to { transform: scaleX(1); } }
html.sg-ink .sg-tip .sg-gtip-name > small { align-self: center; font-family: var(--f-num); font-size: .68rem !important; line-height: 1.4 !important; letter-spacing: .02em; color: #fff8ea; background: #1e1a19; padding: 1px 6px; border-radius: 2px; line-height: 1.5; }
html.sg-ink .sg-tip .sg-gtip-role { display: flex; flex-wrap: wrap; gap: 4px 6px; margin-top: 7px; }
html.sg-ink .sg-tip .sg-gtip-role > span { font-size: .78rem; line-height: 1.55; padding: 0 7px; border-radius: 2px; border: 1px solid rgba(30, 26, 25, .35); color: #2b2523; background: rgba(255, 252, 244, .6); white-space: nowrap; }
html.sg-ink .sg-tip .sg-gtip-role > .sg-gtip-off { background: #a8331f; border-color: #6e1f12; color: #fff8ea; font-family: var(--f-display); letter-spacing: .08em; }
html.sg-ink .sg-tip .sg-gtip-fac i { display: inline-block; width: 8px; height: 8px; margin-right: 4px; border-radius: 1px; background: var(--fc); border: 1px solid #1e1a19; }
html.sg-ink .sg-tip .sg-gtip-bio { margin-top: 6px; font-size: .78rem; color: #5a524b; line-height: 1.35; }
html.sg-ink .sg-tip .sg-gtip-stats { display: grid; gap: 7px; padding: 11px 14px 9px; }
html.sg-ink .sg-tip .sg-gtip-st { display: grid; grid-template-columns: 2.5em 2.1em 1fr 1.6em; align-items: center; gap: 9px; }
html.sg-ink .sg-tip .sg-gtip-st > i { font-style: normal; font-family: var(--f-display); color: #3b3531; font-size: .88rem; }
html.sg-ink .sg-tip .sg-gtip-st > b { font-family: var(--f-num); font-size: 1.1rem; font-weight: 700; color: var(--c); text-align: right; }
html.sg-ink .sg-tip .sg-gtip-bar { position: relative; height: 8px; border-radius: 4px; background: rgba(30, 26, 25, .1); box-shadow: inset 0 1px 1px rgba(30, 26, 25, .2); overflow: hidden; }
html.sg-ink .sg-tip .sg-gtip-bar > i { position: absolute; left: 0; top: 0; bottom: 0; width: calc(var(--v) * 100%); border-radius: inherit; background: linear-gradient(90deg, color-mix(in srgb, var(--c) 55%, #fff8ea), var(--c)); transform-origin: 0 50%; animation: sg-gtip-bar .7s .12s cubic-bezier(.2, .8, .2, 1) both; }
html.sg-ink .sg-tip .sg-gtip-st:nth-child(2) .sg-gtip-bar > i { animation-delay: .2s; }
html.sg-ink .sg-tip .sg-gtip-st:nth-child(3) .sg-gtip-bar > i { animation-delay: .28s; }
@keyframes sg-gtip-bar { from { transform: scaleX(0); } }
html.sg-ink .sg-tip .sg-gtip-st > em { font-style: normal; font-family: var(--f-display); font-size: .82rem; text-align: center; color: #fff8ea; background: var(--c); border-radius: 2px; line-height: 1.5; box-shadow: 0 0 0 1px rgba(30, 26, 25, .45); }
html.sg-ink .sg-tip .sg-gtip-meta { display: flex; flex-wrap: wrap; gap: 3px 14px; padding: 7px 14px 8px; border-top: 1px dashed rgba(30, 26, 25, .22); font-size: .8rem; color: #4a423d; }
html.sg-ink .sg-tip .sg-gtip-meta b { font-family: var(--f-num); font-weight: 700; color: #0e0c0b; font-size: .98rem; margin-left: 3px; }
html.sg-ink .sg-tip .sg-gtip-x { display: grid; gap: 6px; padding: 7px 14px 12px; border-top: 1px solid rgba(30, 26, 25, .12); }
html.sg-ink .sg-tip .sg-gtip-row { display: flex; align-items: center; gap: 8px; font-size: .82rem; color: #1e1a19; }
html.sg-ink .sg-tip .sg-gtip-row > i { flex: none; font-style: normal; font-family: var(--f-display); color: #fff8ea; background: #3b3531; padding: 0 6px; border-radius: 2px; font-size: .74rem; line-height: 1.65; }
html.sg-ink .sg-tip .sg-gtip-row em { font-style: normal; display: inline-block; margin-right: 7px; color: #1e1a19; border-bottom: 1px solid rgba(30, 26, 25, .3); }
html.sg-ink .sg-tip .sg-gtip-sp { font-family: var(--f-brush); font-size: 1.05rem; color: #a8331f; letter-spacing: .06em; }
html.sg-ink .sg-tip .sg-gtip-gear { display: inline-flex; flex-wrap: wrap; gap: 6px; padding: 2px; }

/* 装备名片 */
html.sg-ink .sg-tip .sg-itip { width: 20rem; color: #1e1a19; font-size: max(var(--fs-min), .86rem); line-height: 1.42; }
html.sg-ink .sg-tip .sg-itip-band { position: relative; overflow: hidden; display: flex; justify-content: space-between; align-items: center; padding: 3px 12px; background: var(--rc); color: #fff8ea; }
html.sg-ink .sg-tip .sg-itip-band b { font-family: var(--f-display); font-weight: 400; font-size: .86rem; letter-spacing: .4em; color: #fff8ea; }
html.sg-ink .sg-tip .sg-itip-band em { font-style: normal; font-family: var(--f-brush); font-size: .9rem; letter-spacing: .12em; color: #fff8ea; opacity: .92; }
html.sg-ink .sg-tip .sg-itip.r-common .sg-itip-band { background: #6b6f74; }
html.sg-ink .sg-tip .sg-itip.r-epic .sg-itip-band { background: linear-gradient(90deg, #4f2178, #8a49c2 50%, #4f2178); }
html.sg-ink .sg-tip .sg-itip.r-legendary .sg-itip-band { background: linear-gradient(90deg, #6e3a05, #b8730e 38%, #e9b24a 50%, #b8730e 62%, #6e3a05); background-size: 240% 100%; animation: sg-itip-sheen 2.6s linear infinite; }
html.sg-ink .sg-tip .sg-itip:not(.r-common) .sg-itip-band::after { content: ""; position: absolute; inset: 0; background: linear-gradient(100deg, transparent 30%, rgba(255, 255, 255, .5) 50%, transparent 70%); transform: translateX(-100%); animation: sg-itip-sweep .9s .18s ease-out both; }
@keyframes sg-itip-sweep { to { transform: translateX(100%); } }
@keyframes sg-itip-sheen { from { background-position: 130% 0; } to { background-position: -130% 0; } }
html.sg-ink .sg-tip .sg-itip-main { display: flex; gap: 14px; align-items: center; padding: 13px 14px 9px; }
html.sg-ink .sg-tip .sg-itip-ic { position: relative; flex: none; isolation: isolate; animation: sg-itip-pop .5s .04s cubic-bezier(.2, .9, .25, 1.25) both; }
html.sg-ink .sg-tip .sg-itip-ic::before { content: ""; position: absolute; inset: -14px; z-index: -1; border-radius: 50%; background: radial-gradient(closest-side, color-mix(in srgb, var(--rg) 55%, transparent), transparent); animation: sg-itip-halo 2.4s ease-in-out infinite; }
html.sg-ink .sg-tip .sg-itip.r-common .sg-itip-ic::before { display: none; }
@keyframes sg-itip-pop { from { transform: scale(.55) rotate(-12deg); opacity: 0; } 70% { transform: scale(1.08) rotate(2deg); opacity: 1; } to { transform: none; opacity: 1; } }
@keyframes sg-itip-halo { 50% { transform: scale(1.12); opacity: .75; } }
html.sg-ink .sg-tip .sg-itip-body { min-width: 0; flex: 1; }
html.sg-ink .sg-tip .sg-itip-name { font-family: var(--f-brush); font-weight: 400; font-size: 1.45rem; line-height: 1.2; color: var(--rc); letter-spacing: .04em; }
html.sg-ink .sg-tip .sg-itip.r-common .sg-itip-name { color: #2b2523; font-size: 1.3rem; }
html.sg-ink .sg-tip .sg-itip.r-uncommon .sg-itip-name { text-shadow: 0 0 9px rgba(95, 174, 110, .5); }
html.sg-ink .sg-tip .sg-itip.r-rare .sg-itip-name { font-size: 1.55rem; text-shadow: 0 0 11px rgba(74, 143, 220, .55), 0 1px 0 rgba(255, 252, 244, .8); }
html.sg-ink .sg-tip .sg-itip.r-epic .sg-itip-name { font-size: 1.65rem; letter-spacing: .08em; text-shadow: 0 0 13px rgba(164, 100, 216, .7), 0 1px 0 rgba(255, 252, 244, .8); }
html.sg-ink .sg-tip .sg-itip.r-legendary .sg-itip-name { font-size: 1.75rem; letter-spacing: .1em; color: transparent; background: linear-gradient(100deg, #6a3604 0%, #925208 30%, #c4801a 46%, #e0a33a 51%, #925208 68%, #6a3604 100%); background-size: 260% 100%; -webkit-background-clip: text; background-clip: text; -webkit-text-stroke: .4px #5a2e04; filter: drop-shadow(0 0 5px rgba(240, 165, 42, .7)) drop-shadow(0 1px 0 rgba(255, 248, 230, .9)); animation: sg-itip-sheen 2.6s linear infinite; }
html.sg-ink .sg-tip .sg-itip-orig { font-size: .72rem; color: #5a524b; font-style: italic; }
html.sg-ink .sg-tip .sg-itip-sub { margin-top: 3px; font-size: .78rem; color: #4a423d; }
html.sg-ink .sg-tip .sg-itip-stats { display: grid; grid-template-columns: 1fr 1fr; gap: 3px 16px; margin: 0 14px; padding: 7px 0; border-top: 1px solid rgba(30, 26, 25, .16); border-bottom: 1px solid rgba(30, 26, 25, .16); }
html.sg-ink .sg-tip .sg-itip-stats > span { display: flex; justify-content: space-between; gap: 8px; }
html.sg-ink .sg-tip .sg-itip-stats i { font-style: normal; color: #3b3531; }
html.sg-ink .sg-tip .sg-itip-stats b { font-family: var(--f-num); font-weight: 700; font-size: .95rem; color: #1e1a19; }
html.sg-ink .sg-tip .sg-itip-stats b.is-good { color: #2f6e3e; }
html.sg-ink .sg-tip .sg-itip-stats b.is-bad { color: #a8331f; }
html.sg-ink .sg-tip .sg-itip-ab { margin: 9px 14px 0; padding: 6px 10px; border-left: 3px solid var(--rc); background: color-mix(in srgb, var(--rg) 13%, transparent); color: #2b2523; }
html.sg-ink .sg-tip .sg-itip-ab b { font-family: var(--f-brush); font-weight: 400; font-size: 1.04rem; color: var(--rc); }
html.sg-ink .sg-tip .sg-itip-req, html.sg-ink .sg-tip .sg-itip-note { margin: 7px 14px 0; font-size: .78rem; }
html.sg-ink .sg-tip .sg-itip-lore { margin: 9px 14px 0; font-size: .74rem; color: #5a524b; line-height: 1.45; }
html.sg-ink .sg-tip .sg-itip > :last-child { margin-bottom: 12px; }
/* ---- 第十一版：战后升级（武将成长）—— 金边纸牌、级数金光跳出、「新」字青光；悬停毛笔墨框、字加粗上浮 ---- */
html.sg-ink .sg-lvup { gap: 10px; }
html.sg-ink .sg-lvup-row { position: relative; gap: 15px; padding: 11px 16px 11px 13px; border-radius: 4px; color: #1e1a19;
  background: radial-gradient(90% 160% at 0% 50%, rgba(242, 178, 52, .36), rgba(242, 178, 52, 0) 58%), linear-gradient(180deg, #fbf6e9, #efe4cc);
  border: 1.5px solid rgba(143, 82, 8, .6);
  box-shadow: inset 0 0 0 3px rgba(255, 252, 244, .65), inset 0 0 0 4px rgba(143, 82, 8, .2), 0 0 16px 1px rgba(240, 170, 50, .28), 0 7px 14px -9px rgba(30, 26, 25, .55);
  animation-name: sg-lvup-in2; animation-duration: .62s; animation-timing-function: cubic-bezier(.2, .9, .25, 1.15);
  transition: transform .2s cubic-bezier(.3, .7, .2, 1), box-shadow .2s ease, border-color .15s ease; }
@keyframes sg-lvup-in2 { from { opacity: 0; transform: translateX(-26px) scale(.97); } }
html.sg-ink .sg-lvup-row::before { content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none;
  background: linear-gradient(105deg, transparent 38%, rgba(255, 240, 190, .85) 49%, transparent 60%) no-repeat; background-size: 260% 100%; background-position: 140% 0;
  animation: sg-lvup-sheen 1.5s .55s ease-out both; }
@keyframes sg-lvup-sheen { from { background-position: 140% 0; } to { background-position: -40% 0; } }
html.sg-ink .sg-lvup-row::after { content: ""; position: absolute; inset: -6px -6px -6px -7px; pointer-events: none; background: var(--ik-brush-frame) center / 100% 100% no-repeat; opacity: 0; clip-path: inset(0 100% 0 0); transition: opacity .12s ease, clip-path .38s cubic-bezier(.3, .7, .2, 1); }
html.sg-ink .sg-portrait-inline.sg-lvup-face { position: relative; z-index: 1; border-radius: 3px; box-shadow: 0 0 0 2px #1e1a19, 0 0 0 4px #f3d27a, 0 0 18px 4px rgba(255, 186, 50, .65); transition: transform .2s cubic-bezier(.3, .7, .2, 1); }
html.sg-ink .sg-lvup-text { position: relative; z-index: 1; gap: 3px; transition: transform .2s cubic-bezier(.3, .7, .2, 1); }
html.sg-ink .sg-lvup-head { display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 8px; font-size: 1.08rem; color: #3b3531; }
html.sg-ink .sg-lvup-name { font-family: var(--f-brush); font-weight: 400; font-size: 1.62rem; line-height: 1.15; color: #0e0c0b; letter-spacing: .06em; text-shadow: 0 1px 0 rgba(255, 252, 244, .9); }
html.sg-ink .sg-lvup-lv { position: relative; isolation: isolate; display: inline-block; min-width: 1.1em; text-align: center; font-family: var(--f-num); font-weight: 800; font-size: 2.35rem; line-height: .95; color: #d88a10;
  -webkit-text-stroke: 1.2px #5a2e04; text-shadow: 0 0 10px rgba(255, 200, 70, .95), 0 0 24px rgba(255, 170, 40, .75), 0 2px 0 #fff3cf;
  animation: sg-lvup-lv .75s .3s cubic-bezier(.2, 1.6, .4, 1) backwards, sg-lvup-glow 1.6s 1.1s ease-in-out infinite alternate; }
html.sg-ink .sg-lvup-lv::before { content: ""; position: absolute; left: 50%; top: 50%; width: 96px; height: 96px; margin: -48px 0 0 -48px; z-index: -1; border-radius: 50%; pointer-events: none;
  background: repeating-conic-gradient(from 0deg, rgba(255, 196, 64, .6) 0 7deg, rgba(255, 196, 64, 0) 7deg 20deg);
  -webkit-mask: radial-gradient(circle, #000 18%, transparent 68%); mask: radial-gradient(circle, #000 18%, transparent 68%);
  animation: sg-lvup-rays 7s linear infinite, sg-lvup-rayin .7s .3s ease-out backwards; }
@keyframes sg-lvup-lv { from { transform: scale(2.8); opacity: 0; filter: blur(4px); } 55% { opacity: 1; filter: none; } }
@keyframes sg-lvup-glow { to { color: #f0a020; text-shadow: 0 0 14px rgba(255, 214, 96, 1), 0 0 36px rgba(255, 168, 32, .9), 0 2px 0 #fff3cf; } }
@keyframes sg-lvup-rays { to { transform: rotate(360deg); } }
@keyframes sg-lvup-rayin { from { opacity: 0; transform: scale(.2); } }
html.sg-ink .sg-lvup-head .sg-muted { color: #8f5208; font-weight: 700; }
html.sg-ink .sg-lvup-exp { color: #3b3531; }
html.sg-ink .sg-lvup-exp > span { font-family: var(--f-num); font-weight: 800; color: #8f5208; }
html.sg-ink .sg-lvup-exp .sg-muted { font-weight: 500; color: #4a423d; }
html.sg-ink .sg-lvup .sg-expbar { width: 9.5rem; height: 9px; background: rgba(30, 26, 25, .16); box-shadow: inset 0 1px 2px rgba(30, 26, 25, .35), 0 0 0 1px rgba(143, 82, 8, .35); }
html.sg-ink .sg-lvup .sg-expbar > i { background: linear-gradient(90deg, #c27a12, #f6c453 70%, #fff0c0); box-shadow: 0 0 9px rgba(255, 190, 60, .9); }
html.sg-ink .sg-lvup-new { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; margin-top: 2px; font-family: var(--f-display); font-size: max(var(--fs-min), .98rem); font-weight: 700; color: #136536; letter-spacing: .03em;
  text-shadow: 0 0 8px rgba(60, 210, 115, .6), 0 1px 0 #fffdf4; animation: sg-lvup-new 1.5s 1.2s ease-in-out infinite alternate; }
@keyframes sg-lvup-new { to { color: #0e7a3c; text-shadow: 0 0 14px rgba(60, 225, 120, .95), 0 0 3px rgba(60, 225, 120, .8), 0 1px 0 #fffdf4; } }
html.sg-ink .sg-lvup-badge { flex: none; font-style: normal; display: inline-grid; place-items: center; width: 1.5em; height: 1.5em; font-family: var(--f-brush); font-weight: 400; color: #fffaf0; background: #1d7a42; border-radius: 3px; text-shadow: none;
  box-shadow: 0 0 0 1.5px #0b3a1e, 0 0 12px 2px rgba(60, 225, 120, .8); animation: sg-lvup-badge .55s .85s cubic-bezier(.2, 1.8, .4, 1) backwards; }
@keyframes sg-lvup-badge { from { transform: scale(2.6) rotate(-24deg); opacity: 0; } }
html.sg-ink .sg-lvup-rest { color: #3b3531; padding: 2px 4px 0; }
html.sg-ink .sg-lvup-rest > .sg-muted { font-family: var(--f-display); color: #5a524b; }
html.sg-ink .sg-lvup-who { color: #1e1a19; }
html.sg-ink .sg-lvup-who b { font-family: var(--f-num); font-weight: 800; color: #8f5208; }
@media (hover: hover) {
  html.sg-ink .sg-lvup-row:hover { border-color: transparent; transform: translateY(-2px); box-shadow: inset 0 0 0 3px rgba(255, 252, 244, .65), 0 0 26px 5px rgba(242, 178, 52, .5), 0 14px 22px -12px rgba(30, 26, 25, .65); }
  html.sg-ink .sg-lvup-row:hover::after { opacity: 1; clip-path: inset(-6px); }
  html.sg-ink .sg-lvup-row:hover .sg-lvup-text { transform: translateY(-3px); }
  html.sg-ink .sg-lvup-row:hover :is(.sg-lvup-head, .sg-lvup-exp, .sg-lvup-new) { -webkit-text-stroke: .45px currentColor; }
  html.sg-ink .sg-lvup-row:hover .sg-lvup-name { -webkit-text-stroke: .8px #0e0c0b; text-shadow: 0 2px 0 rgba(255, 252, 244, .9), 0 6px 8px rgba(30, 26, 25, .28); }
  html.sg-ink .sg-lvup-row:hover .sg-lvup-face { transform: translateY(-3px) scale(1.05); }
}
html.sg-reduced .sg-lvup *, html.sg-motion-off .sg-lvup *, html.sg-reduced .sg-lvup-row, html.sg-motion-off .sg-lvup-row { animation: none !important; }

/* ---- 第十一版：登用名片（UI.genCard）—— 纸牌墨框、毛笔大名朱线、三项能力牌 ---- */
html.sg-ink .sg-gencard { position: relative; gap: 14px; padding: 12px 14px 12px 12px; border-radius: 3px; color: #1e1a19; text-align: left;
  background: linear-gradient(100deg, color-mix(in srgb, var(--fc, #8a7a5e) 22%, transparent), transparent 62%), linear-gradient(180deg, #fbf6ea, #efe5cf);
  border: 1.5px solid #1e1a19; box-shadow: inset 0 0 0 3px rgba(255, 252, 244, .65), inset 0 0 0 4px rgba(30, 26, 25, .16), 0 8px 18px -10px rgba(0, 0, 0, .55);
  animation: sg-gencard-in .4s cubic-bezier(.2, .9, .25, 1.1) both; }
@keyframes sg-gencard-in { from { opacity: 0; transform: translateY(6px) scale(.97); } }
html.sg-ink .sg-portrait-inline.sg-gencard-face { border-radius: 3px; box-shadow: 0 0 0 2px #1e1a19, 0 0 0 4px #F3EDDF, 0 0 0 6px var(--fc, #8a7a5e), 0 7px 12px -5px rgba(0, 0, 0, .5); }
html.sg-ink .sg-gencard-text { gap: 4px; }
html.sg-ink .sg-gencard-name { position: relative; align-self: flex-start; font-family: var(--f-brush); font-weight: 400; font-size: 2.15rem; line-height: 1.1; letter-spacing: .08em; color: #0e0c0b; padding: 0 4px 6px 0; text-shadow: 0 1px 0 rgba(255, 252, 244, .9); }
html.sg-ink .sg-gencard-name::after { content: ""; position: absolute; left: -2px; right: -14px; bottom: 0; height: 5px; border-radius: 3px 1px 2px 5px; background: linear-gradient(90deg, #a8331f 0%, #a8331f 58%, rgba(168, 51, 31, .08) 100%); transform-origin: 0 50%; animation: sg-gtip-stroke .55s .12s cubic-bezier(.3, .7, .2, 1) both; }
html.sg-ink .sg-gencard-sub { color: #3b3531; font-size: max(var(--fs-min), .95rem); }
html.sg-ink .sg-gencard-sub b { color: #a8331f; font-family: var(--f-num); font-weight: 800; font-size: 1.12em; }
html.sg-ink .sg-gencard-stats { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 3px; }
html.sg-ink .sg-gencard-st { display: inline-grid; grid-template-columns: auto minmax(1.6em, auto) auto; grid-template-rows: auto 5px; column-gap: 5px; row-gap: 3px; align-items: center; padding: 3px 6px 4px 3px; border: 1px solid rgba(30, 26, 25, .38); border-radius: 3px; background: rgba(255, 252, 244, .78); }
html.sg-ink .sg-gencard-st > i { grid-row: 1 / 3; font-style: normal; display: grid; place-items: center; width: 1.65em; height: 1.65em; font-family: var(--f-brush); font-size: 1rem; color: #fffaf0; background: var(--c); border-radius: 2px; box-shadow: 0 0 0 1px rgba(30, 26, 25, .55); }
html.sg-ink .sg-gencard-st > b { grid-column: 2; grid-row: 1; font-family: var(--f-num); font-weight: 800; font-size: 1.18rem; line-height: 1.05; color: var(--c); }
html.sg-ink .sg-gencard-st > em { grid-column: 3; grid-row: 1; font-style: normal; font-family: var(--f-display); font-size: .78rem; line-height: 1.35; padding: 0 4px; color: #fffaf0; background: var(--c); border-radius: 2px; opacity: .9; }
html.sg-ink .sg-gencard-bar { grid-column: 2 / 4; grid-row: 2; position: relative; height: 5px; border-radius: 3px; background: rgba(30, 26, 25, .12); overflow: hidden; }
html.sg-ink .sg-gencard-bar > span { position: absolute; left: 0; top: 0; bottom: 0; width: calc(var(--v) * 100%); border-radius: inherit; background: var(--c); transform-origin: 0 50%; animation: sg-gtip-bar .7s .2s cubic-bezier(.2, .8, .2, 1) both; }
html.sg-reduced .sg-gencard, html.sg-motion-off .sg-gencard, html.sg-reduced .sg-gencard *, html.sg-motion-off .sg-gencard * { animation: none !important; }

/* ---- 第十一版：登用结果的大场面（UI.recruitFx）---- */
html.sg-ink .sg-rfx { position: fixed; inset: 0; z-index: 80; display: grid; place-items: center; pointer-events: auto; cursor: pointer; overflow: hidden; }
html.sg-ink .sg-rfx-wash { position: absolute; inset: 0; }
html.sg-ink .sg-rfx.is-ok .sg-rfx-wash { background: radial-gradient(55% 48% at 50% 50%, rgba(255, 216, 120, .62), rgba(255, 190, 80, .22) 45%, rgba(30, 20, 8, .58) 82%); animation: sg-rfx-fade .35s ease-out both; }
html.sg-ink .sg-rfx.is-fail .sg-rfx-wash { background: rgba(36, 34, 32, .5); -webkit-backdrop-filter: grayscale(1) brightness(.72); backdrop-filter: grayscale(1) brightness(.72); animation: sg-rfx-grey 1.3s ease-out both; }
@keyframes sg-rfx-fade { from { opacity: 0; } }
@keyframes sg-rfx-grey { from { background: rgba(36, 34, 32, 0); -webkit-backdrop-filter: grayscale(0) brightness(1); backdrop-filter: grayscale(0) brightness(1); } }
html.sg-ink .sg-rfx-burst { position: absolute; left: 50%; top: 50%; width: min(118vw, 980px); height: min(118vw, 980px); transform: translate(-50%, -50%); pointer-events: none; overflow: visible; }
html.sg-ink .sg-rfx-rays { animation: sg-rfx-spin 9s linear infinite; transform-origin: 0 0; }
html.sg-ink .sg-rfx-rays path { stroke: #eaa53a; stroke-dasharray: 320; stroke-dashoffset: 320; animation: sg-rfx-ray .75s calc(.3s + var(--i) * .035s) cubic-bezier(.2, .8, .2, 1) forwards; }
html.sg-ink .sg-rfx-rays path:nth-child(3n) { stroke: #c8382c; }
html.sg-ink .sg-rfx-rays path:nth-child(4n+1) { stroke: #1e1a19; stroke-opacity: .78; }
@keyframes sg-rfx-ray { to { stroke-dashoffset: 0; } }
@keyframes sg-rfx-spin { to { transform: rotate(360deg); } }
html.sg-ink .sg-rfx-ring { stroke: #f4c04e; opacity: 0; transform-origin: 0 0; animation: sg-rfx-ring .9s 1.12s cubic-bezier(.1, .7, .3, 1) both; }
@keyframes sg-rfx-ring { 0% { opacity: .95; transform: scale(.35); stroke-width: 26; } 100% { opacity: 0; transform: scale(2.2); stroke-width: 2; } }
html.sg-ink .sg-rfx-band { position: relative; display: flex; align-items: center; gap: 28px; padding: 24px 56px 24px 34px; min-width: min(92vw, 620px); max-width: 94vw; color: #1e1a19;
  background: radial-gradient(70% 120% at 18% 50%, rgba(255, 214, 120, .45), transparent 60%), linear-gradient(180deg, #fcf7ea, #efe3c6);
  border-top: 4px solid #1e1a19; border-bottom: 4px solid #1e1a19;
  box-shadow: inset 0 0 0 2px rgba(143, 82, 8, .45), inset 0 8px 10px -8px rgba(143, 82, 8, .5), inset 0 -8px 10px -8px rgba(143, 82, 8, .5), 0 0 70px 12px rgba(255, 190, 60, .5), 0 32px 60px -22px rgba(0, 0, 0, .75);
  animation: sg-rfx-unroll .5s cubic-bezier(.2, .8, .2, 1) both, sg-rfx-shake .34s 1.13s linear; }
html.sg-ink .sg-rfx-band::before, html.sg-ink .sg-rfx-band::after { content: ""; position: absolute; top: -12px; bottom: -12px; width: 14px; border-radius: 7px; background: linear-gradient(90deg, #3a2414, #7a5232 45%, #2a180c); box-shadow: 0 0 0 1.5px #1e1a19, 0 4px 8px rgba(0, 0, 0, .5); }
html.sg-ink .sg-rfx-band::before { left: -8px; }
html.sg-ink .sg-rfx-band::after { right: -8px; }
@keyframes sg-rfx-unroll { from { clip-path: inset(-20px 50% -20px 50%); transform: scaleY(.92); } to { clip-path: inset(-120px -40px -200px -40px); transform: none; } }
@keyframes sg-rfx-shake { 0%, 100% { translate: 0 0; } 20% { translate: -7px 4px; } 40% { translate: 6px -3px; } 60% { translate: -4px 2px; } 80% { translate: 2px -1px; } }
html.sg-ink .sg-rfx-pic { flex: none; width: 150px; height: 150px; border: 3px solid #1e1a19; border-radius: 4px; overflow: hidden; background: #e8dec8;
  box-shadow: 0 0 0 4px #F3EDDF, 0 0 0 7px var(--fc), 0 0 34px 10px rgba(255, 196, 70, .75); animation: sg-rfx-pic .6s .28s cubic-bezier(.2, 1.5, .35, 1) both; }
html.sg-ink .sg-rfx-pic .sg-portrait { display: block; width: 150px !important; height: 150px !important; margin: 0 !important; }
@keyframes sg-rfx-pic { from { opacity: 0; transform: scale(.3) rotate(-14deg); } }
html.sg-ink .sg-rfx-txt { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
html.sg-ink .sg-rfx-big { font-family: var(--f-brush); font-size: clamp(2.6rem, 7vw, 4.4rem); line-height: 1.02; letter-spacing: .06em; color: #0e0c0b; white-space: nowrap; }
html.sg-ink .sg-rfx-big > span { display: inline-block; animation: sg-rfx-write .5s calc(.5s + var(--i) * .13s) cubic-bezier(.2, .9, .3, 1.1) both; }
html.sg-ink .sg-rfx.is-ok .sg-rfx-big > span { text-shadow: 0 0 16px rgba(255, 190, 60, .95), 0 0 34px rgba(255, 160, 30, .6), 0 3px 0 #fff3cf; }
@keyframes sg-rfx-write { from { opacity: 0; transform: scale(1.6) translateY(-8px); filter: blur(5px); clip-path: inset(0 0 100% 0); } 60% { opacity: 1; filter: none; clip-path: inset(0 0 0 0); } }
html.sg-ink .sg-rfx-name { font-family: var(--f-brush); font-size: 1.7rem; line-height: 1.2; color: #1e1a19; animation: sg-rfx-up .45s 1.25s ease-out both; }
html.sg-ink .sg-rfx-name small { margin-left: 12px; font-family: var(--f-display); font-size: 1rem; letter-spacing: .08em; color: #8f5208; }
html.sg-ink .sg-rfx-stats { display: flex; gap: 8px; animation: sg-rfx-up .45s 1.45s ease-out both; }
html.sg-ink .sg-rfx-st { display: inline-flex; align-items: center; gap: 5px; padding: 2px 9px 2px 3px; border: 1px solid rgba(30, 26, 25, .4); border-radius: 3px; background: rgba(255, 252, 244, .8); font-family: var(--f-num); font-weight: 800; font-size: 1.1rem; color: #1e1a19; }
html.sg-ink .sg-rfx-st > i { font-style: normal; display: grid; place-items: center; width: 1.6em; height: 1.6em; font-family: var(--f-brush); font-weight: 400; font-size: .9rem; color: #fffaf0; background: #a8331f; border-radius: 2px; }
html.sg-ink .sg-rfx-st:nth-child(2) > i { background: #2a62a3; }
html.sg-ink .sg-rfx-st:nth-child(3) > i { background: #2f6e3e; }
@keyframes sg-rfx-up { from { opacity: 0; transform: translateY(10px); } }
html.sg-ink .sg-rfx-seal { position: absolute; right: -22px; top: -34px; display: grid; place-items: center; width: 98px; height: 98px; writing-mode: vertical-rl; font-family: var(--f-brush); font-size: 2.25rem; line-height: 1; letter-spacing: .04em;
  color: #fff3e6; background: radial-gradient(circle at 30% 25%, rgba(255, 255, 255, .18), transparent 40%), #b3271a; border-radius: 7px 4px 8px 5px;
  box-shadow: inset 0 0 0 4px #b3271a, inset 0 0 0 6px rgba(255, 243, 230, .9), 0 6px 14px -4px rgba(80, 10, 0, .6); transform: rotate(-9deg);
  animation: sg-rfx-seal .36s 1.02s cubic-bezier(.5, 0, .7, 1.4) both; }
@keyframes sg-rfx-seal { 0% { opacity: 0; transform: scale(3.4) rotate(-30deg); } 70% { opacity: 1; transform: scale(.9) rotate(-8deg); } 100% { opacity: 1; transform: scale(1) rotate(-9deg); } }
html.sg-ink .sg-rfx-parts { position: absolute; left: 50%; top: 50%; width: 0; height: 0; pointer-events: none; }
html.sg-ink .sg-rfx-parts > span { position: absolute; left: 0; top: 0; opacity: 0; }
html.sg-ink .sg-rfx-parts > .is-gold { width: 10px; height: 10px; margin: -5px; background: #f6c453; box-shadow: 0 0 10px 2px rgba(255, 200, 70, .9); transform: rotate(45deg); animation: sg-rfx-fly 1.5s calc(var(--d) + .55s) cubic-bezier(.1, .7, .3, 1) both; }
html.sg-ink .sg-rfx-parts > .is-petal { width: 13px; height: 9px; margin: -4px -6px; background: #f2a4b6; border-radius: 70% 0; box-shadow: 0 0 0 1px rgba(160, 60, 80, .4); animation: sg-rfx-fly 1.8s calc(var(--d) + .55s) cubic-bezier(.1, .7, .3, 1) both; }
@keyframes sg-rfx-fly { 0% { opacity: 1; transform: translate(0, 0) rotate(0) scale(.3); } 70% { opacity: 1; } 100% { opacity: 0; transform: translate(var(--dx), calc(var(--dy) + 60px)) rotate(var(--r)) scale(1.1); } }
/* 失败 */
html.sg-ink .sg-rfx.is-fail .sg-rfx-band { background: linear-gradient(180deg, #ebe8e2, #d6d1c8); border-color: #3b3836; box-shadow: inset 0 0 0 2px rgba(30, 26, 25, .25), 0 32px 60px -22px rgba(0, 0, 0, .75);
  animation: sg-rfx-unroll .5s cubic-bezier(.2, .8, .2, 1) both, sg-rfx-sag 1.1s 1.5s cubic-bezier(.4, 0, .4, 1) both; }
@keyframes sg-rfx-sag { to { transform: translateY(10px) rotate(-1.2deg); } }
html.sg-ink .sg-rfx.is-fail .sg-rfx-band::before, html.sg-ink .sg-rfx.is-fail .sg-rfx-band::after { background: linear-gradient(90deg, #2e2b29, #5d5752 45%, #23201e); }
html.sg-ink .sg-rfx.is-fail .sg-rfx-pic { box-shadow: 0 0 0 4px #e2ded6, 0 0 0 7px #6f6862, 0 10px 20px -8px rgba(0, 0, 0, .6); animation: sg-rfx-pic .5s .25s cubic-bezier(.2, 1.3, .35, 1) both, sg-rfx-turn .9s 1.05s ease-in-out both; }
@keyframes sg-rfx-turn { to { filter: grayscale(1) brightness(.8) contrast(.9); opacity: .55; transform: scaleX(-1) translateX(6px); } }
html.sg-ink .sg-rfx.is-fail .sg-rfx-big { color: #34302d; }
html.sg-ink .sg-rfx.is-fail .sg-rfx-big > span { animation: sg-rfx-write .5s calc(.45s + var(--i) * .12s) ease-out both, sg-rfx-sink 1.2s calc(1.45s + var(--i) * .08s) cubic-bezier(.5, 0, .7, 1) both; }
html.sg-ink .sg-rfx.is-fail .sg-rfx-big > span:nth-child(2n) { --rot: 5deg; }
html.sg-ink .sg-rfx.is-fail .sg-rfx-big > span:nth-child(2n+1) { --rot: -4deg; }
@keyframes sg-rfx-sink { to { opacity: .72; transform: translateY(9px) rotate(var(--rot, 3deg)); color: #5d5752; } }
html.sg-ink .sg-rfx.is-fail .sg-rfx-name small { color: #5d5752; }
html.sg-ink .sg-rfx.is-fail .sg-rfx-st > i { background: #6f6862 !important; }
html.sg-ink .sg-rfx.is-fail .sg-rfx-seal { color: #f1eee8; background: #6f6862; box-shadow: inset 0 0 0 4px #6f6862, inset 0 0 0 6px rgba(241, 238, 232, .85), 0 6px 14px -4px rgba(0, 0, 0, .5); transform: rotate(13deg); opacity: .9;
  animation: sg-rfx-seal-f .7s 1.2s cubic-bezier(.3, 0, .5, 1) both; }
@keyframes sg-rfx-seal-f { from { opacity: 0; transform: translateY(-40px) rotate(-6deg) scale(1.15); } 70% { opacity: .9; transform: translateY(3px) rotate(15deg); } to { opacity: .9; transform: rotate(13deg); } }
html.sg-ink .sg-rfx-drips { position: absolute; left: 3%; top: calc(100% - 1px); width: 94%; height: 130px; pointer-events: none; overflow: visible; }
html.sg-ink .sg-rfx-drips path { fill: none; transform-box: fill-box; transform-origin: 50% 0; transform: scaleY(0); animation: sg-rfx-drip 1.5s calc(1.15s + var(--i) * .14s) cubic-bezier(.5, 0, .8, .6) forwards; }
@keyframes sg-rfx-drip { to { transform: scaleY(1); } }
html.sg-ink .sg-rfx-parts > .is-leaf { width: 14px; height: 8px; margin: -4px -7px; background: #8a7d6b; border-radius: 0 70%; box-shadow: 0 0 0 1px rgba(40, 34, 28, .45); animation: sg-rfx-fall 2.6s var(--d) cubic-bezier(.4, .1, .6, 1) both; }
@keyframes sg-rfx-fall { 0% { opacity: 0; transform: translate(var(--x0), -52vh) rotate(0); } 12% { opacity: .95; } 35% { transform: translate(calc(var(--x0) + 30px), calc(-52vh + var(--dy) * .35)) rotate(calc(var(--r) * .4)); } 65% { transform: translate(calc(var(--x0) - 26px), calc(-52vh + var(--dy) * .7)) rotate(calc(var(--r) * .8)); } 100% { opacity: 0; transform: translate(var(--x0), calc(-52vh + var(--dy))) rotate(var(--r)); } }
html.sg-ink .sg-rfx.is-out { animation: sg-rfx-out .38s ease-in forwards; }
@keyframes sg-rfx-out { to { opacity: 0; transform: scale(.97); } }
html.sg-ink .sg-rfx.is-lite *, html.sg-ink .sg-rfx.is-lite *::before, html.sg-ink .sg-rfx.is-lite *::after { animation: none !important; }
html.sg-ink .sg-rfx.is-lite .sg-rfx-rays path { stroke-dashoffset: 0; }
html.sg-ink .sg-rfx.is-lite .sg-rfx-drips path { transform: none; }
@media (max-width: 640px), (max-height: 480px) {
  html.sg-ink .sg-rfx-band { gap: 16px; padding: 16px 30px 16px 20px; }
  html.sg-ink .sg-rfx-pic, html.sg-ink .sg-rfx-pic .sg-portrait { width: 96px !important; height: 96px !important; }
  html.sg-ink .sg-rfx-seal { width: 70px; height: 70px; font-size: 1.6rem; right: -12px; top: -26px; }
  html.sg-ink .sg-rfx-name { font-size: 1.3rem; }
}

'''

# ---- 第十二版：缺角匾额（按钮、选项条、纸签的外形）——SVG 作 border-image：缺角、外墨线、内细线、四角钉；切片 12 ----
import urllib.parse as _up
def _notch(x0, y0, x1, y1, n):
    return f"M{x0+n} {y0}H{x1-n}V{y0+n}H{x1}V{y1-n}H{x1-n}V{y1}H{x0+n}V{y1-n}H{x0}V{y0+n}H{x0+n}Z"
def _uri(svg):
    return 'url("data:image/svg+xml,' + _up.quote(svg, safe=" =:/,.-'") + '")'
def _plaque(top, bot, line, lw, inner, iw, iop, stud, rough=0.7, fill=True, dry=False, lop=1):
    W, H = 64, 40
    o = _notch(1.5, 1.5, 62.5, 38.5, 5)
    i = _notch(4.6, 4.6, 59.4, 35.4, 5)
    svg = (f"<svg xmlns='http://www.w3.org/2000/svg' width='{W}' height='{H}' viewBox='0 0 {W} {H}'>"
           f"<defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='{top}'/><stop offset='1' stop-color='{bot}'/></linearGradient>"
           f"<filter id='r' x='-8%' y='-12%' width='116%' height='124%'><feTurbulence type='fractalNoise' baseFrequency='.75' numOctaves='2' seed='5'/><feDisplacementMap in='SourceGraphic' scale='{rough}'/></filter></defs>")
    if fill: svg += f"<path d='{o}' fill='url(#g)'/>"
    svg += f"<g filter='url(#r)' fill='none' stroke-linejoin='miter' stroke-linecap='square'><path d='{o}' stroke='{line}' stroke-width='{lw}' stroke-opacity='{lop}'/>"
    if dry: svg += f"<path d='{o}' stroke='{line}' stroke-width='{lw*0.5}' stroke-opacity='.6' stroke-dasharray='7 3 12 2 5 4' transform='translate(.6 .5)'/>"
    if iw: svg += f"<path d='{i}' stroke='{inner}' stroke-width='{iw}' stroke-opacity='{iop}'/>"
    svg += "</g>"
    if stud:
        for (x, y) in [(6.5, 6.5), (57.5, 6.5), (57.5, 33.5), (6.5, 33.5)]:
            svg += f"<rect x='{x-1.35}' y='{y-1.35}' width='2.7' height='2.7' transform='rotate(45 {x} {y})' fill='{stud}'/>"
    return _uri(svg + "</svg>")
PLAQUES = {
    'plq':       _plaque('#fbf6ea', '#ece1c8', '#2b2523', 1.5, '#2b2523', .7, .34, '#2b2523'),
    'plq-hot':   _plaque('#fffbf2', '#f5e7c6', '#1e1a19', 2.6, '#a8331f', .9, .6, '#a8331f'),
    'plq-on':    _plaque('#f7e8d0', '#ead3b0', '#a8331f', 2.2, '#a8331f', .8, .55, '#a8331f'),
    'plq-off':   _plaque('#efe9dc', '#e2dac8', '#8a8178', 1.2, '#8a8178', .6, .3, '#8a8178'),
    'plq-red':   _plaque('#cc4631', '#9a2b1d', '#3a0d08', 1.7, '#ffe9d6', .8, .62, '#f6d78a'),
    'plq-red-hot': _plaque('#dc563b', '#aa321f', '#240804', 2.6, '#fff1dc', 1.0, .85, '#ffe39a'),
    'plq-dark':  _plaque('#3d3633', '#272220', '#0e0c0b', 1.6, '#fff8ea', .7, .32, '#d9b46a'),
    'plq-dark-hot': _plaque('#4a423e', '#302a27', '#0e0c0b', 2.4, '#f3c867', .9, .7, '#f3c867'),
    'plq-soft':  _plaque('#fbf7ed', '#f0e8d5', '#2b2523', 1.2, '#2b2523', .6, .2, '#5a524b', lop=.62),
    'plq-brush': _plaque('#000', '#000', '#1e1a19', 3.6, '#1e1a19', 0, 0, None, rough=2.4, fill=False, dry=True),
}
TAIL += "\n/* ---- 第十二版：缺角匾额的图（border-image 12 fill / 12px）---- */\nhtml.sg-ink { " + " ".join(f"--ik-{k}: {v};" for k, v in PLAQUES.items()) + " }\n"
TAIL += r"""
/* ---- 第十二版：缺角匾额 —— 选项条、匾额 / 纸按钮、纸签不再是平直方框：缺角外墨线 + 内细线 + 四角钉；悬停换粗墨线、朱钉并沿外形发暖光 ---- */
html.sg-ink :is(.sg-item:not(.sg-item-group), .sg-btn.k-plaque, .sg-btn.k-paper, .sg-tip:not(.is-rich)) {
  border-style: solid; border-width: 2px; border-color: transparent; border-radius: 0;
  border-image: var(--ik-plq) 12 fill / 12px / 0 stretch; background: none; box-shadow: none;
  transition: filter .2s ease, transform .2s cubic-bezier(.2, .8, .2, 1), color .15s ease; }
html.sg-ink .sg-tip:not(.is-rich) { filter: drop-shadow(0 10px 14px rgba(30, 26, 25, .38)); }
@media (hover: hover) {
  html.sg-ink .sg-item:not(.sg-item-group):hover:not(:disabled):not(.is-disabled),
  html.sg-ink :is(.sg-btn.k-plaque, .sg-btn.k-paper):hover:not(:disabled):not([aria-disabled="true"]):not(.is-locked) {
    border-image-source: var(--ik-plq-hot); background: none; box-shadow: none;
    filter: drop-shadow(0 0 7px rgba(224, 160, 50, .55)) drop-shadow(0 7px 7px rgba(30, 26, 25, .28)); }
  html.sg-ink :is(.sg-btn.k-plaque, .sg-btn.k-paper):hover:not(:disabled):not([aria-disabled="true"]):not(.is-locked) { transform: translateY(-1px); }
}
html.sg-ink .sg-item:not(.sg-item-group):focus-visible, html.sg-ink :is(.sg-btn.k-plaque, .sg-btn.k-paper):focus-visible { border-image-source: var(--ik-plq-hot); outline: none; filter: drop-shadow(0 0 6px rgba(224, 160, 50, .6)); }
html.sg-ink :is(.sg-item, .sg-btn.k-plaque, .sg-btn.k-paper).is-on { border-image-source: var(--ik-plq-on); background: none; }
html.sg-ink :is(.sg-item.is-disabled, .sg-item:disabled, .sg-btn.k-plaque:disabled, .sg-btn.k-plaque[aria-disabled="true"], .sg-btn.k-plaque.is-locked, .sg-btn.k-paper:disabled) { border-image-source: var(--ik-plq-off); background: none; filter: none; }
html.sg-ink :is(.sg-item, .sg-btn.k-plaque, .sg-btn.k-paper):active:not(:disabled):not(.is-disabled) { border-image-source: var(--ik-plq-on); filter: none; transform: translateY(1px); }
/* 悬停的毛笔墨框改为沿缺角外形描粗 */
html.sg-ink .sg-item::after { inset: 0; border: 12px solid transparent; border-image: var(--ik-plq-brush) 12 / 12px / 0 stretch; background: none; }
/* 左边的金条改成朱色菱形小印，悬停时亮出 */
html.sg-ink .sg-item:not(.sg-item-group) { padding-left: 1.75rem; }
html.sg-ink .sg-item::before { left: 10px; top: calc(50% - 4px); bottom: auto; width: 8px; height: 8px; border-radius: 1px; background: #a8331f; transform: rotate(45deg) scale(.4); box-shadow: 0 0 0 1.5px #fbf6ea, 0 0 0 2.5px rgba(30, 26, 25, .55); z-index: 1; }
@media (hover: hover) { html.sg-ink .sg-item:hover:not(:disabled):not(.is-disabled)::before { opacity: 1; transform: rotate(45deg) scale(1); box-shadow: 0 0 0 1.5px #fbf6ea, 0 0 0 2.5px rgba(30, 26, 25, .55), 0 0 8px 2px rgba(224, 96, 74, .55); } }
html.sg-ink .sg-item:focus-visible::before { opacity: 1; transform: rotate(45deg) scale(1); }
/* 朱印钮：缺角朱匾 */
html.sg-ink .sg-btn:is(.primary, .k-seal):not(.k-tile) { border-style: solid; border-width: 2px; border-color: transparent; border-radius: 0; border-image: var(--ik-plq-red) 12 fill / 12px / 0 stretch; background: none; box-shadow: none; transition: filter .2s ease, transform .2s cubic-bezier(.2, .8, .2, 1); }
@media (hover: hover) { html.sg-ink .sg-btn:is(.primary, .k-seal):not(.k-tile):hover:not(:disabled) { border-image-source: var(--ik-plq-red-hot); background: none; box-shadow: none; transform: translateY(-1px); filter: drop-shadow(0 0 9px rgba(232, 90, 60, .6)) drop-shadow(0 7px 7px rgba(60, 10, 0, .3)); } }
html.sg-ink .sg-btn:is(.primary, .k-seal, .k-plaque, .k-paper):not(.k-tile):focus-visible { outline: none; filter: drop-shadow(0 0 2px rgba(30, 26, 25, .9)) drop-shadow(0 0 7px rgba(224, 160, 50, .65)); }
html.sg-ink .sg-btn:is(.primary, .k-seal):not(.k-tile):active:not(:disabled) { border-image-source: var(--ik-plq-red); background: none; filter: brightness(.9); transform: translateY(1px); }
/* 深色底上的按钮（战场行动条、武道会对阵）：墨色匾额、金钉 */
html.sg-ink :is(.sg-battle-actions, .sg-tny-vsbig .sg-tny-row) .sg-btn.k-plaque:not(.primary) { border-image-source: var(--ik-plq-dark); background: none; }
@media (hover: hover) { html.sg-ink :is(.sg-battle-actions, .sg-tny-vsbig .sg-tny-row) .sg-btn.k-plaque:not(.primary):hover:not(:disabled) { border-image-source: var(--ik-plq-dark-hot); background: none; filter: drop-shadow(0 0 8px rgba(243, 200, 103, .45)); } }
html.sg-ink :is(.sg-battle-actions, .sg-tny-vsbig .sg-tny-row) .sg-btn.k-plaque:not(.primary):disabled { border-image-source: var(--ik-plq-dark); filter: none; }

/* 卡片与列表行（城中武将行、武将卡、学招候选、必杀 / 计策卡、阵型、装备格、出阵行、武道会行）：浅一档的缺角匾额，不改尺寸（边宽 0，只画 border-image） */
html.sg-ink :is(.sg-genrow, .sg-gcard, .sg-cand, .sg-spcard, .sg-taccard, .sg-form, .sg-gear-slot, .sg-eng-row, .sg-eng-tile, .sg-tny-cr) {
  border: 0 solid transparent; border-radius: 0; border-image: var(--ik-plq-soft) 12 fill / 11px / 0 stretch; background: none; box-shadow: none; transition: filter .2s ease, transform .2s cubic-bezier(.2, .8, .2, 1); }
@media (hover: hover) {
  html.sg-ink :is(.sg-genrow, .sg-gcard, .sg-cand, .sg-spcard, .sg-taccard, .sg-form, .sg-gear-slot, .sg-eng-row, .sg-eng-tile, .sg-tny-cr):hover:not(.is-off):not(.is-locked) {
    border-image-source: var(--ik-plq-hot); background: none; box-shadow: none; filter: drop-shadow(0 0 6px rgba(224, 160, 50, .5)) drop-shadow(0 5px 6px rgba(30, 26, 25, .22)); }
}
html.sg-ink :is(.sg-genrow, .sg-gcard, .sg-cand, .sg-spcard, .sg-taccard, .sg-form, .sg-gear-slot, .sg-eng-row, .sg-eng-tile, .sg-tny-cr):is(.is-sel, .is-on) { border-image-source: var(--ik-plq-on); background: none; box-shadow: none; }
html.sg-ink :is(.sg-cand.is-off, .sg-form.is-locked) { border-image-source: var(--ik-plq-off); }

/* 城中指令格（k-tile）：同样的缺角匾额；悬停换粗墨线，按各指令的颜色（--tc）沿外形发光；不可用灰匾，出征朱匾 */
html.sg-ink .sg-btn.k-tile { border: 2px solid transparent; border-radius: 0; border-image: var(--ik-plq) 12 fill / 12px / 0 stretch; background: none; box-shadow: none;
  transition: filter .18s ease, transform .18s ease; }
@media (hover: hover) {
  html.sg-ink .sg-btn.k-tile:hover:not(:disabled):not(.is-locked):not(.primary-tile) { border-color: transparent; border-image-source: var(--ik-plq-hot); background: none; box-shadow: none;
    filter: drop-shadow(0 0 8px color-mix(in srgb, var(--tc, #c08a2a) 65%, transparent)) drop-shadow(0 7px 7px rgba(30, 26, 25, .3)); }
  html.sg-ink .sg-btn.k-tile.primary-tile:hover:not(:disabled) { border-image-source: var(--ik-plq-red-hot); background: none; box-shadow: none; filter: drop-shadow(0 0 10px rgba(232, 90, 60, .65)) drop-shadow(0 7px 7px rgba(60, 10, 0, .3)); }
}
html.sg-ink .sg-btn.k-tile.is-locked, html.sg-ink .sg-btn.k-tile:disabled { border-image-source: var(--ik-plq-off); background: none; box-shadow: none; filter: none; }
html.sg-ink .sg-btn.k-tile.primary-tile { border-image-source: var(--ik-plq-red); background: none; box-shadow: none; }
html.sg-ink .sg-btn.k-tile:active:not(:disabled):not(.is-locked) { filter: none; transform: translateY(1px); }

/* ---- 第十二版：选项与纸签的字 —— 短标签毛笔字、说明用楷体、数字加粗、利弊绿红发光、彩字加粗发光 ---- */
html.sg-ink .sg-n { font-family: var(--f-num); font-weight: 800; font-variant-numeric: tabular-nums; letter-spacing: .01em; }
html.sg-ink .sg-n.is-good { color: #10703a; text-shadow: 0 0 7px rgba(60, 215, 115, .6), 0 0 1px rgba(40, 190, 100, .7); }
html.sg-ink .sg-n.is-bad { color: #b3221a; text-shadow: 0 0 7px rgba(255, 86, 60, .55), 0 0 1px rgba(230, 60, 40, .6); }
html.sg-ink :is(.sg-item.is-disabled, .sg-item:disabled) .sg-n { color: inherit; text-shadow: none; }
html.sg-ink :is(.sg-item, .sg-tip) [style*="color"] { font-weight: 800; filter: saturate(1.4) brightness(.8); text-shadow: 0 0 8px color-mix(in srgb, currentColor 60%, transparent), 0 0 1px currentColor; }
html.sg-ink :is(.sg-item.is-disabled, .sg-item:disabled) [style*="color"] { filter: saturate(.6) brightness(.8); text-shadow: none; }
html.sg-ink .sg-item .sg-item-label.is-brush { font-family: var(--f-brush); font-weight: 400; font-size: 1.5rem; line-height: 1.15; letter-spacing: .08em; color: #0e0c0b; }
html.sg-ink .sg-item .sg-item-right, html.sg-ink .sg-item .sg-item-desc { font-family: var(--f-display); }
html.sg-ink .sg-item .sg-item-right { color: #2b2523; font-size: max(var(--fs-min), 1rem); }
html.sg-ink .sg-tip:not(.is-rich) { padding: 13px 18px 14px; color: #2b2523; }
html.sg-ink .sg-tip:not(.is-rich)::before { display: none; }
html.sg-ink .sg-tip .sg-tip-h { position: relative; display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 12px; padding-bottom: 7px; margin-bottom: 8px; border-bottom: 0; }
html.sg-ink .sg-tip .sg-tip-h::after { content: ""; position: absolute; left: -2px; right: 8%; bottom: 0; height: 3px; border-radius: 3px 1px 2px 3px; background: linear-gradient(90deg, #1e1a19, rgba(30, 26, 25, .6) 55%, rgba(30, 26, 25, 0)); }
html.sg-ink .sg-tip .sg-tip-k { font-family: var(--f-display); font-weight: 700; font-size: 1.08rem; color: #0e0c0b; }
html.sg-ink .sg-tip .sg-tip-k.is-brush { font-family: var(--f-brush); font-weight: 400; font-size: 1.5rem; line-height: 1.1; letter-spacing: .1em; }
html.sg-ink .sg-tip .sg-tip-r { font-family: var(--f-display); font-size: 1.02rem; color: #2b2523; }
html.sg-ink .sg-tip .sg-tip-b { font-family: var(--f-display); font-size: max(var(--fs-min), 1rem); line-height: 1.78; letter-spacing: .02em; color: #2b2523; }
"""

TAIL += r"""
/* ---- 第三十版：标题画面——放大的「三国志」、逐字落笔的标题、会呼吸的金红光、墨圈与溅墨、印落一震；
        薄雾横移、梅瓣飘落、火星上飘、暖色暗角；菜单是一列朱墨横幅（图标 + 光晕 + 金星） ---- */
html.sg-ink .sg-title.v6 { --sgz: clamp(2.6rem, min(5.7vw, 10.2vh), 5.6rem); --ttm: clamp(3rem, min(7vw, 12.6vh), 6.8rem); }
html.sg-ink:not(.sg-short) .sg-title.v6 .sg-title-hero { top: 4vh; }
html.sg-ink .sg-title.v6.is-intro .sg-title-hero { animation: sg-tt-shake .5s 1.1s linear backwards; }
@keyframes sg-tt-shake { 0%, 100% { translate: 0 0; } 14% { translate: -6px 4px; } 28% { translate: 5px -3px; } 42% { translate: -4px 2px; } 58% { translate: 3px -2px; } 74% { translate: -1px 1px; } }
/* 三国志：和主标题一体的大字，墨色，一道金光定时扫过 */
html.sg-ink .sg-title.v6 .sg-title-sub0 { justify-content: center; gap: .32em; margin: 0 0 .02em; font-size: var(--sgz); line-height: 1.08; }
html.sg-ink .sg-title.v6 .sg-title-sub0 > i { width: 1.5em; height: .13em; opacity: .9; background: var(--ik-stroke-dry) center / 100% 100% no-repeat; transform-origin: right center; }
html.sg-ink .sg-title.v6 .sg-title-sub0 > i:last-child { transform-origin: left center; transform: scaleX(-1); }
html.sg-ink .sg-title.v6 .sg-title-sgz { display: inline-flex; gap: .2em; padding: 0; font-family: var(--f-brush); font-size: 1em; letter-spacing: 0; color: #1a1412;
  background: none; -webkit-text-fill-color: currentColor; text-shadow: none; -webkit-text-stroke: .018em #1a1412;
  filter: drop-shadow(0 0 .05em rgba(255, 246, 228, .95)) drop-shadow(0 .04em .16em rgba(186, 122, 36, .5)); }
html.sg-ink .sg-title.v6 .sg-tt-c { display: inline-block; font-weight: 400; color: #1a1412;
  background: linear-gradient(100deg, #1a1412 0 40%, #a8742e 46%, #f8dc8e 50%, #a8742e 54%, #1a1412 60% 100%) 100% 0 / 340% 100% no-repeat;
  -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
  animation: sg-tt-shine 7s calc(2.6s + var(--i) * .12s) ease-in-out infinite; }
@keyframes sg-tt-shine { 0% { background-position: 100% 0; } 26%, 100% { background-position: 0 0; } }
html.sg-ink .sg-title.v6.is-intro .sg-tt-c { animation: sg-tt-drop .8s calc(.15s + var(--i) * .14s) cubic-bezier(.2, .8, .2, 1) backwards, sg-tt-shine 7s calc(2.6s + var(--i) * .12s) ease-in-out infinite; }
@keyframes sg-tt-drop { 0% { opacity: 0; scale: 1.7; filter: blur(10px); translate: 0 -.2em; } 60% { opacity: 1; filter: blur(0); } 100% { opacity: 1; scale: 1; filter: blur(0); translate: 0 0; } }
html.sg-ink .sg-title.v6.is-intro .sg-title-sub0 > i { animation: sg-tt-line .7s .8s cubic-bezier(.3, .7, .2, 1) backwards; }
@keyframes sg-tt-line { from { opacity: 0; scale: 0 1; } }
/* 霸王的世界 */
html.sg-ink .sg-title.v6 .sg-title-main { position: relative; z-index: 0; font-size: var(--ttm); color: #15110f; text-shadow: none; filter: none; }
html.sg-ink .sg-title.v6 .sg-title-main::before { display: block; content: ""; position: absolute; left: -.45em; right: -.8em; top: 34%; height: 58%; z-index: -2; pointer-events: none;
  background: linear-gradient(90deg, rgba(214, 156, 64, 0), rgba(220, 162, 70, .5) 9%, rgba(206, 146, 58, .36) 72%, rgba(206, 146, 58, 0));
  -webkit-mask: var(--ik-bar-mask) left center / 100% 100% no-repeat; mask: var(--ik-bar-mask) left center / 100% 100% no-repeat; transform-origin: left center; }
html.sg-ink .sg-title.v6.is-intro .sg-title-main::before { animation: sg-tt-sweep .8s .55s cubic-bezier(.3, .7, .2, 1) backwards; }
@keyframes sg-tt-sweep { from { transform: scaleX(0); opacity: .2; } }
html.sg-ink .sg-title.v6 .sg-title-wd { display: inline-flex; }
html.sg-ink .sg-title.v6 .sg-tt-w { display: inline-block; font-weight: 400; color: #15110f; text-shadow: 0 0 .05em rgba(255, 246, 228, .95), 0 0 .28em rgba(239, 230, 210, .9); }
html.sg-ink .sg-title.v6.is-intro .sg-tt-w { animation: sg-tt-ink .6s calc(1.05s + var(--i) * .13s) cubic-bezier(.3, .7, .2, 1) backwards; }
@keyframes sg-tt-ink { 0% { opacity: 0; clip-path: inset(-30% 100% -30% -30%); filter: blur(6px); translate: -.1em 0; } 45% { opacity: 1; } 100% { opacity: 1; clip-path: inset(-30% -30% -30% -30%); filter: blur(0); translate: 0 0; } }
/* 「霸」：朱红渐变字 + 身后会呼吸的金红光 + 墨笔圆 + 溅墨；入场时从天而降砸下 */
html.sg-ink .sg-title.v6 .sg-title-ba { position: relative; z-index: 0; text-shadow: none; }
html.sg-ink .sg-title.v6 .sg-title-ba-t { position: relative; display: inline-block;
  background: linear-gradient(180deg, #e0482e 0%, #b8291c 52%, #7a140c 100%); -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; color: #b8291c;
  filter: drop-shadow(0 0 .03em rgba(255, 244, 226, .95)) drop-shadow(0 .03em .03em rgba(70, 10, 4, .45)); }
html.sg-ink .sg-title.v6.is-intro .sg-title-ba-t { animation: sg-tt-slam .55s .7s backwards; }
@keyframes sg-tt-slam { 0% { opacity: 0; scale: 2.9; filter: blur(8px); animation-timing-function: cubic-bezier(.55, 0, .9, .4); } 62% { opacity: 1; scale: .9; filter: blur(0); animation-timing-function: ease-out; } 82% { scale: 1.05; } 100% { opacity: 1; scale: 1; } }
html.sg-ink .sg-title.v6 .sg-title-halo { position: absolute; left: 50%; top: 52%; width: 2.3em; height: 2.3em; margin: -1.15em 0 0 -1.15em; z-index: -1; border-radius: 50%; pointer-events: none;
  background: radial-gradient(circle, rgba(255, 206, 110, .8) 0%, rgba(246, 150, 64, .46) 28%, rgba(222, 92, 40, .16) 50%, rgba(222, 92, 40, 0) 68%);
  animation: sg-tt-breathe 3.8s 1.9s ease-in-out infinite; }
html.sg-ink .sg-title.v6.is-intro .sg-title-halo { animation: sg-tt-bloom .9s 1.05s ease-out backwards, sg-tt-breathe 3.8s 1.9s ease-in-out infinite; }
@keyframes sg-tt-breathe { 0%, 100% { opacity: .72; scale: .93; } 50% { opacity: 1; scale: 1.07; } }
@keyframes sg-tt-bloom { 0% { opacity: 0; scale: .2; } 40% { opacity: 1; scale: 1.25; } 100% { opacity: .72; scale: .93; } }
html.sg-ink .sg-title.v6 .sg-title-ink { position: absolute; left: 50%; top: 53%; width: 1.5em; height: 1.5em; margin: -.75em 0 0 -.75em; z-index: -1; overflow: visible; pointer-events: none; }
html.sg-ink .sg-title.v6 .sg-title-enso { fill: none; stroke: rgba(30, 26, 25, .5); stroke-width: 8; stroke-linecap: round; stroke-dasharray: 100; stroke-dashoffset: 0; }
html.sg-ink .sg-title.v6.is-intro .sg-title-enso { animation: sg-tt-enso 1s 1.15s cubic-bezier(.45, 0, .2, 1) backwards; }
@keyframes sg-tt-enso { from { stroke-dashoffset: 100; } }
html.sg-ink .sg-title.v6 .sg-title-drops circle { fill: rgba(30, 26, 25, .74); transform-box: fill-box; transform-origin: center; }
html.sg-ink .sg-title.v6 .sg-title-drops circle.is-zhu { fill: #b8291c; }
html.sg-ink .sg-title.v6.is-intro .sg-title-drops circle { animation: sg-tt-pop .4s 1.12s cubic-bezier(.2, 1.7, .4, 1) backwards; }
html.sg-ink .sg-title.v6.is-intro .sg-title-drops circle:nth-child(2n) { animation-delay: 1.2s; }
@keyframes sg-tt-pop { from { opacity: 0; scale: 0; } }
/* 印：落下一震 */
html.sg-ink .sg-title.v6 .sg-title-seal { top: calc(var(--sgz) * 1.08 + .2rem); right: -5rem;
  box-shadow: inset 0 0 0 2px var(--ink-zhu), inset 0 0 0 3.5px rgba(255, 244, 228, .6), 0 6px 16px rgba(0, 0, 0, .25), 0 0 22px rgba(214, 70, 40, .35); }
html.sg-ink .sg-title.v6.is-intro .sg-title-seal { animation: sg-tt-stamp .5s 1.62s backwards; }
@keyframes sg-tt-stamp { 0% { opacity: 0; scale: 2.7; rotate: -16deg; animation-timing-function: cubic-bezier(.6, 0, .9, .5); } 64% { opacity: 1; scale: .88; rotate: 0deg; animation-timing-function: ease-out; } 82% { scale: 1.06; } 100% { opacity: 1; scale: 1; rotate: 0deg; } }
/* 副题与英文名：居中，字距收拢着淡入 */
html.sg-ink .sg-title.v6 .sg-title-sub { justify-content: center; text-align: center; margin: .8rem 0 0; padding-left: .55em; font-family: var(--f-brush); font-size: clamp(1.05rem, min(1.8vw, 3.2vh), 1.6rem); letter-spacing: .55em; color: #3a2e28; text-shadow: 0 0 6px rgba(239, 230, 210, .95), 0 0 2px rgba(239, 230, 210, .95); }
html.sg-ink .sg-title.v6.is-intro .sg-title-sub { animation: sg-tt-sub 1.1s 1.9s cubic-bezier(.2, .7, .2, 1) backwards; }
@keyframes sg-tt-sub { from { opacity: 0; letter-spacing: 1.2em; filter: blur(4px); } }
html.sg-ink.sg-en .sg-title.v6 .sg-title-en { text-align: center; margin: .45rem 0 0; }
/* 墨气层 */
html.sg-ink .sg-title-fx { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
html.sg-ink .sg-title-fx::after { content: ""; position: absolute; inset: 0; background: radial-gradient(ellipse 74% 70% at 44% 46%, rgba(70, 40, 20, 0) 56%, rgba(70, 40, 20, .14) 84%, rgba(48, 24, 10, .32) 100%); }
html.sg-ink .sg-tfx-mist { position: absolute; width: 70vw; height: 30vh; border-radius: 50%; background: radial-gradient(ellipse at center, rgba(246, 238, 220, .66) 0%, rgba(246, 238, 220, .3) 42%, rgba(246, 238, 220, 0) 70%); }
html.sg-ink .sg-tfx-mist.m1 { left: -22vw; bottom: 2vh; animation: sg-tfx-drift 46s ease-in-out infinite alternate; }
html.sg-ink .sg-tfx-mist.m2 { left: 34vw; bottom: 14vh; width: 62vw; height: 22vh; opacity: .7; animation: sg-tfx-drift 62s -20s ease-in-out infinite alternate-reverse; }
html.sg-ink .sg-tfx-mist.m3 { left: 18vw; top: 36vh; width: 52vw; height: 16vh; opacity: .45; animation: sg-tfx-drift 38s -9s ease-in-out infinite alternate; }
@keyframes sg-tfx-drift { from { translate: -8vw 0; } to { translate: 14vw -2vh; } }
html.sg-ink .sg-tfx-petal { position: absolute; top: -3vh; left: var(--x); width: 12px; height: 9px; border-radius: 80% 8% 80% 8%; opacity: 0; scale: var(--s);
  background: linear-gradient(135deg, #f6b4ac, #d6493e 70%, #a82a22); box-shadow: 0 0 4px rgba(214, 73, 62, .35); animation: sg-tfx-fall var(--t) var(--d) linear infinite; }
@keyframes sg-tfx-fall { 0% { opacity: 0; transform: translate(0, 0) rotate(0deg); } 8% { opacity: .95; } 50% { transform: translate(calc(var(--w) - 10vw), 52vh) rotate(280deg); } 88% { opacity: .85; } 100% { opacity: 0; transform: translate(calc(var(--w) * -1 - 26vw), 106vh) rotate(560deg); } }
html.sg-ink .sg-tfx-ember { position: absolute; bottom: -2vh; left: var(--x); width: 6px; height: 6px; border-radius: 50%; opacity: 0; scale: var(--s);
  background: radial-gradient(circle, #fff4c8 0 24%, #ffb54a 46%, rgba(232, 96, 32, 0) 74%); box-shadow: 0 0 9px 2px rgba(255, 140, 40, .55); animation: sg-tfx-rise var(--t) var(--d) ease-out infinite; }
@keyframes sg-tfx-rise { 0% { opacity: 0; transform: translate(0, 0); } 10% { opacity: 1; } 55% { opacity: .9; transform: translate(calc(var(--w) * .5 + 1vw), -34vh); } 100% { opacity: 0; transform: translate(var(--w), -66vh); } }
html.sg-no-particles .sg-tfx-petal, html.sg-no-particles .sg-tfx-ember { display: none; }
/* 菜单：一列朱墨横幅 */
html.sg-ink:not(.sg-short) .sg-title.v6 .sg-tm { top: 43vh; gap: 0; }
html.sg-ink .sg-title.v6.is-intro .sg-tm { animation: none; }
html.sg-ink .sg-tm::before { left: -16px; width: 2px; background: linear-gradient(180deg, transparent, rgba(30, 26, 25, .32) 12%, rgba(184, 57, 42, .55) 50%, rgba(30, 26, 25, .32) 88%, transparent); }
html.sg-ink .sg-tm .sg-btn.sg-tm-i { padding: .24rem .2rem .24rem .7rem; gap: .55rem; color: #1e1a19; text-shadow: 0 0 6px rgba(239, 230, 210, .95), 0 0 2px rgba(239, 230, 210, .95);
  transition: translate .26s cubic-bezier(.2, .8, .2, 1), color .2s, letter-spacing .26s cubic-bezier(.2, .8, .2, 1); }
html.sg-ink .sg-title.v6.is-intro .sg-tm .sg-btn.sg-tm-i { animation: sg-tm-row .55s calc(1.3s + var(--n, 0) * .08s) cubic-bezier(.2, .8, .2, 1) backwards; }
@keyframes sg-tm-row { from { opacity: 0; translate: -30px 0; clip-path: inset(-30% 100% -30% -60px); } to { opacity: 1; translate: 0 0; clip-path: inset(-30% -60% -30% -60px); } }
html.sg-ink .sg-tm .sg-btn.sg-tm-i::before { background: linear-gradient(90deg, #8a1f14, #c23824 26%, #d6502e 66%, #b83322);
  filter: drop-shadow(0 0 7px rgba(255, 128, 56, .5)) drop-shadow(0 2px 2px rgba(80, 16, 8, .3)); }
html.sg-ink .sg-tm .sg-btn.sg-tm-i.is-cur { color: #fff8ea; translate: 8px 0; letter-spacing: .17em; text-shadow: 0 1px 0 rgba(80, 16, 8, .65), 0 0 12px rgba(255, 196, 130, .6); }
html.sg-ink .sg-tm .sg-btn.sg-tm-i.is-cur::before { animation: sg-tm-glow 2.4s ease-in-out infinite; }
@keyframes sg-tm-glow { 0%, 100% { filter: drop-shadow(0 0 6px rgba(255, 128, 56, .45)) drop-shadow(0 2px 2px rgba(80, 16, 8, .3)); } 50% { filter: drop-shadow(0 0 14px rgba(255, 150, 70, .85)) drop-shadow(0 2px 2px rgba(80, 16, 8, .3)); } }
html.sg-ink .sg-tm .sg-btn.sg-tm-i.is-hit::before { animation: sg-tm-hit .5s ease-out; }
@keyframes sg-tm-hit { 0% { filter: brightness(1.7) drop-shadow(0 0 22px rgba(255, 190, 90, 1)); } 100% { filter: drop-shadow(0 0 7px rgba(255, 128, 56, .5)); } }
html.sg-ink .sg-tm .sg-btn.sg-tm-i.is-cur[aria-disabled="true"] { color: #1e1a19; text-shadow: 0 0 6px rgba(239, 230, 210, .95); }
html.sg-ink .sg-tm .sg-btn.sg-tm-i.is-cur[aria-disabled="true"]::before { background: rgba(30, 26, 25, .16); filter: none; animation: none; }
html.sg-ink .sg-tm-i .sg-tm-t { position: relative; }
html.sg-ink .sg-tm-i .sg-tm-t::after { content: ""; position: absolute; right: -1.05em; top: 50%; width: .8em; height: .8em; margin-top: -.4em; opacity: 0; pointer-events: none;
  background: radial-gradient(circle, #fffbe6 0 14%, #ffd77e 30%, rgba(255, 196, 90, 0) 66%);
  clip-path: polygon(50% 0, 60% 40%, 100% 50%, 60% 60%, 50% 100%, 40% 60%, 0 50%, 40% 40%); }
html.sg-ink .sg-tm-i.is-cur:not([aria-disabled="true"]) .sg-tm-t::after { animation: sg-tm-star 1.8s ease-in-out infinite; }
@keyframes sg-tm-star { 0%, 100% { opacity: .55; scale: .6; rotate: 0deg; } 50% { opacity: 1; scale: 1.15; rotate: 45deg; } }
html.sg-ink .sg-tm-ic { display: inline-grid; place-items: center; flex: none; width: 34px; height: 34px; margin-left: -.1rem; filter: drop-shadow(0 0 3px rgba(239, 230, 210, .9)); transition: transform .26s cubic-bezier(.2, 1.4, .4, 1), filter .2s; }
html.sg-ink .sg-tm-ic svg { width: 30px; height: 30px; }
html.sg-ink .sg-tm-i.is-cur .sg-tm-ic { transform: scale(1.16) rotate(-6deg); filter: drop-shadow(0 0 5px rgba(255, 226, 170, .95)) drop-shadow(0 1px 1px rgba(60, 10, 4, .5)); }
html.sg-ink .sg-tm-i[aria-disabled="true"] .sg-tm-ic, html.sg-ink .sg-tm-i.is-locked .sg-tm-ic { filter: grayscale(1) opacity(.5); }
html.sg-ink .sg-tm-k { opacity: 0; transition: opacity .2s; }
html.sg-ink .sg-tm-i.is-cur .sg-tm-k { opacity: .75; border-radius: 50%; min-width: 1.35rem; text-align: center; }
html.sg-ink .sg-tm-desc { position: relative; padding-left: 1.1rem; font-size: max(var(--fs-min), 1rem); color: #3a2e28; }
html.sg-ink .sg-tm-desc::before { content: ""; position: absolute; left: 0; top: .62em; width: .7rem; height: 3px; border-radius: 2px 1px 2px 1px; background: var(--ink-zhu); }
/* 页脚：一句开篇，右下角小字 */
html.sg-ink .sg-title.v6 .sg-title-foot { left: auto; right: calc(var(--sg-sar, 0px) + 2.4vw); bottom: .9rem; text-align: right; font-family: var(--f-brush); font-size: max(var(--fs-min), 1.02rem); letter-spacing: .32em;
  color: rgba(42, 34, 30, .78); text-shadow: 0 0 6px var(--ink-paper), 0 0 12px var(--ink-paper), 0 0 18px var(--ink-paper); }
html.sg-ink .sg-title.v6.is-intro .sg-title-foot { animation: sg-fade-in 1.2s 2.2s ease-out backwards; }
/* 减少动态：全部静止（薄雾留着，不动） */
html.sg-motion-off .sg-title.v6 *, html.sg-motion-off .sg-title-fx *, html.sg-motion-off .sg-title.v6 *::before, html.sg-motion-off .sg-title.v6 *::after { animation: none !important; }
html.sg-motion-off .sg-tfx-petal, html.sg-motion-off .sg-tfx-ember { display: none; }
"""

if __name__ == '__main__': main()
