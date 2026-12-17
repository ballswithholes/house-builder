import urllib.parse
def uri(svg):
    return 'url("data:image/svg+xml,' + urllib.parse.quote(svg, safe="/:=;,' ()-_.!*~") + '")'
def stroke(fill, seed=3, gaps=True):
    g = "<feColorMatrix in='n' type='matrix' values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -8 4.9' result='m'/><feComposite in='d' in2='m' operator='in'/>" if gaps else ''
    return ("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 120' preserveAspectRatio='none'>"
            "<filter id='b' x='-4%' y='-40%' width='108%' height='180%'><feTurbulence type='fractalNoise' baseFrequency='0.012 0.5' numOctaves='2' seed='" + str(seed) + "' result='n'/>"
            "<feDisplacementMap in='SourceGraphic' in2='n' scale='24' xChannelSelector='R' yChannelSelector='G' result='d'/>" + g + "</filter>"
            "<path filter='url(#b)' fill='" + fill + "' d='M14,66 C70,34 180,46 300,50 C420,54 520,40 588,56 C566,86 440,90 300,86 C170,82 66,98 14,66Z'/></svg>")
def blot(fill, seed=5):
    return ("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 200'>"
            "<filter id='b' x='-20%' y='-20%' width='140%' height='140%'><feTurbulence type='fractalNoise' baseFrequency='0.035' numOctaves='3' seed='" + str(seed) + "' result='n'/>"
            "<feDisplacementMap in='SourceGraphic' in2='n' scale='34' xChannelSelector='R' yChannelSelector='G'/></filter>"
            "<circle filter='url(#b)' cx='100' cy='100' r='72' fill='" + fill + "'/></svg>")
INK, ZHU, PAPER = '#1E1A19', '#B8392A', '#EFE6D2'
V = dict(STROKE=uri(stroke(INK, 3)), STROKE_RED=uri(stroke(ZHU, 11)), STROKE_PAPER=uri(stroke(PAPER, 7, gaps=False)), STROKE_SOLID=uri(stroke(INK, 5, gaps=False)), BLOT=uri(blot(INK)), BLOT_RED=uri(blot(ZHU, 9)))
css = open('tools/ink-fx.tpl.css', encoding='utf-8').read()
for k, v in V.items(): css = css.replace('@@' + k + '@@', v)
assert '@@' not in css
open('css/ink-fx.css', 'w', encoding='utf-8').write(css)
print('ink-fx.css', len(css))
