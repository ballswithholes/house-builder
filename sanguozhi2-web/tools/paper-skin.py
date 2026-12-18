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
KEEP_SEL = re.compile(r'\.primary|\.k-seal|\.sgd|\.ak-|\.sg-clash|\.sg-cv-|sg-tny-duellabel|#rotate-hint|\.sg-shop-reveal|\.sg-office-cer|\.sg-bmark|\.sg-quiver|\.sg-tny-rd|\.sg-tny-blk|\.sg-uinfo|\.sg-unitinfo|\.sg-sp-tier')
DARK_BADGE = re.compile(r'background(-color)?\s*:[^;]*(var\(--ink-ink\)|var\(--ik-black\)|var\(--ink-zhu\)|var\(--ik-zhu|var\(--zhu|var\(--ik-ink-[23]\)|#b8392a|#B8392A)', re.I)

def rgba_light(m):
    a = float(m.group(1))
    return 'rgba(30, 26, 25, %s)' % (('%.3f' % min(1, a * 1.15)).rstrip('0').rstrip('.'))

def rgba_dark_bg(m):
    a = float(m.group(2))
    return 'rgba(246, 240, 226, %s)' % m.group(2)

SUBS = [
    (r'var\(--ik-tx-veil\)[^,;]*,\s*', ''),                           # 浅笔痕纹理：去掉
    (r'var\(--ik-tx-wash\)', 'var(--ik-tx-paper)'),
    (r'var\(--ik-wash\)', 'var(--pp-sheet)'),
    (r'var\(--ink-paper\)', '\x00INK\x00'), (r'var\(--ink-ink\)', 'var(--ink-paper)'), ('\x00INK\x00', 'var(--ink-ink)'),
    (r'var\(--ik-text-hi\)|#fbf6ea|#fff8ea|#f4ecd9', 'var(--ink-ink)'),
    (r'var\(--ik-text\)', 'var(--ink-ink)'),
    (r'var\(--ik-muted\)|#b9b0a0|#b3aa9a|#cfc6b3', 'var(--ik-ink-3)'),
    (r'var\(--ik-faint\)|#8f887c', '#7a7268'),
    (r'var\(--ik-line-soft\)', 'var(--ik-pline-soft)'), (r'var\(--ik-line-hi\)', 'rgba(30, 26, 25, .7)'), (r'var\(--ik-line\)', 'var(--ik-pline)'),
    (r'var\(--ik-grey-2\)|#3b3633|#38332f', '#d6cab0'), (r'var\(--ik-grey\)|#2b2725|#292523', 'var(--ink-paper2)'),
    (r'var\(--good-hi\)', 'var(--good)'), (r'var\(--bad-hi\)', 'var(--bad)'), (r'var\(--ik-zhu-pale\)', 'var(--ik-zhu-lo)'),
    (r'--ik-stroke-pale', '--ik-stroke-dry'), (r'--ik-stroke-short-pale', '--ik-stroke-short'), (r'--ik-stroke-v-pale', '--ik-stroke-v'),
    (r'--ik-bamboo-pale', '--ik-bamboo-faint'), (r'--ik-plum-pale', '--ik-plum'), (r'--ik-mountain-pale', '--ik-mountain-faint'),
    (r'--ik-caret-pale', '--ik-caret'), (r'var\(--ik-edge-paper\)', 'var(--ik-edge)'),
]

def convert(prop, val):
    p = prop.strip().lower()
    if p == 'text-shadow':
        return 'none' if re.search(r'rgba\(0, ?0, ?0|rgba\(19|rgba\(30', val) else None
    v = val
    for a, b in SUBS: v = re.sub(a, b, v)
    v = re.sub(r'rgba\(239, ?230, ?210, ?([\d.]+)\)', rgba_light, v)
    if p.startswith('background') or p.startswith('--'):
        v = re.sub(r'rgba\((30, ?26, ?25|19, ?17, ?16|24, ?21, ?20|34, ?30, ?28|43, ?39, ?\d+|59, ?54, ?\d+), ?([\d.]+)\)', rgba_dark_bg, v)
    if p in ('backdrop-filter', '-webkit-backdrop-filter'): return None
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
  /* 纸：比原来的宣纸更白、更干净；纹理只留极淡的纤维 */
  --pp-white: #F7F2E6; --pp-white2: #EDE5D3;
  --pp-sheet: linear-gradient(rgba(247, 242, 230, .82), rgba(247, 242, 230, .82)), var(--ik-tx-paper) 0 0 / 320px 320px repeat, var(--pp-white);
  --ik-text: var(--ink-ink); --ik-text-hi: #0e0c0b; --ik-muted: var(--ik-ink-3); --ik-faint: #7a7268;
  --ik-line: rgba(30, 26, 25, .34); --ik-line-soft: rgba(30, 26, 25, .15); --ik-line-hi: rgba(30, 26, 25, .7);
  --ik-grey: var(--ink-paper2); --ik-grey-2: #d6cab0;
  --ik-shadow: 0 14px 34px -14px rgba(0, 0, 0, .45), 0 2px 6px rgba(0, 0, 0, .2);
  --lq-0: #E7DEC9; --lq-1: #F2ECDD; --lq-2: #E9E0CB; --lq-3: #DDD1B7; --lq-rim: #a59a86;
  --gold: var(--ik-ink-2); --gold-hi: var(--ink-ink); --gold-lo: var(--ik-ink-3);
  --bronze: #8a8279; --bronze-hi: #6b655f; --bronze-lo: #d3c5a4;
  --dai: #E6DCC6; --dai-hi: #EFE7D5; --dai-lo: #D8CCB2;
  --lamp: var(--ink-ink); --lamp-glow: rgba(30, 26, 25, .14);
  --good-hi: var(--good); --bad-hi: var(--bad);
  --sg-gold: var(--ik-ink-2); --sg-gold-hi: var(--ink-ink); --sg-gold-deep: var(--ik-ink-3); --sg-gold-dim: rgba(30, 26, 25, .3);
  --sg-text: var(--ink-ink); --sg-muted: var(--ik-ink-3); --sg-muted2: var(--ik-ink-3); --sg-good: var(--good); --sg-bad: var(--bad);
  --sg-ink: rgba(247, 242, 230, .96); --sg-ink2: rgba(237, 229, 211, .97);
  --c-text: var(--ink-ink); --c-muted: var(--ik-ink-3); --c-good: var(--good); --c-bad: var(--bad); --c-strong: #0e0c0b; --c-gold: var(--ik-ink-2);
  --v6-lq-0: #E7DEC9; --v6-lq-1: #F2ECDD; --v6-lq-2: #E9E0CB; --v6-lq-3: #DDD1B7;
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
html.sg-ink.sg-hc .sg-lacquer, html.sg-ink.sg-hc .sg-panel, html.sg-ink.sg-hc .sg-dialog { background: var(--pp-white); }'''

if __name__ == '__main__': main()
