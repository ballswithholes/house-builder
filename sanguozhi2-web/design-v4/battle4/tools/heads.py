#!/usr/bin/env python3
"""The head of a general as one picture that goes once around: front, profile and back of the painted sheet laid on the same rounded shape and faded into each other.
     python3 heads.py [id ...] [--png dir]     writes ../skin/<id>-h.js: RT.skinHead(id, colours, mask, {t: height of the top, r: rows [y, Wf, Zf, Wb, Zb, middle z]})
   Picture 512 x 512: across the angle (middle = nose, 90 degrees to each side take 160 points, the back the rest), down the height (0..t above, below the chin the last 150 rows = 0.40)."""
import sys, os, re, io, json, base64
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from skin import HERE, CH, ART, SHU, cut, spread, tune, tight, alpha
RIGHT = {'guanyu', 'huangzhong'}; BEARD = {'guanyu', 'zhangfei', 'huangzhong'}; N = 512; LOW = 150; DEEP = 0.40
HEAD = np.array([[-0.012, 0.040, 0.050, 0.055], [0.000, 0.046, 0.074, 0.062], [0.014, 0.053, 0.086, 0.070], [0.030, 0.060, 0.090, 0.079], [0.046, 0.066, 0.092, 0.087], [0.058, 0.0695, 0.093, 0.092], [0.070, 0.0725, 0.093, 0.096], [0.084, 0.0755, 0.092, 0.099], [0.098, 0.078, 0.090, 0.102], [0.110, 0.0785, 0.088, 0.104], [0.121, 0.0785, 0.087, 0.105], [0.132, 0.079, 0.0885, 0.106], [0.144, 0.079, 0.091, 0.106], [0.160, 0.0785, 0.090, 0.104], [0.180, 0.075, 0.084, 0.099], [0.200, 0.066, 0.072, 0.088], [0.218, 0.050, 0.053, 0.066], [0.230, 0.028, 0.030, 0.038], [0.235, 0.004, 0.004, 0.004]])
SRC = open(os.path.join(HERE, '../heroes.js')).read()
# top: height where the closed shape ends (above it plumes and knots are modelled) - pony: hair that stands off behind, kept out of the shape above this height
OPT = dict(guanyu={}, zhangfei={}, zhaoyun={'zb': .150}, machao={'top': .305, 'zf': .122}, huangzhong={}, liubei={}, zhugeliang={}, lubu={'top': .262}, wangping={'top': .258, 'w': .125}, huojun={'top': .292, 'w': .115}, xushu={'top': .30, 'w': .12}, wuyi={'top': .245, 'w': .108})

def marks(i):
    s = SRC[SRC.index(f'\n    {i}: {{'):]; h = re.search(r'h: \{([^}]*)\}', s).group(1); g = lambda k: float(re.search(rf'\b{k}: (-?[\d.]+)', h).group(1)); e = re.search(r'eye: \[([\d.]+), ([\d.]+)\]', h); b = re.search(r'beard: (\[\[.*?\]\])', s[:s.index('\n    ', 40 + s.index('h: {'))] if 0 else s.split('\n    }')[0][:4000]); return dict(c=g('c'), eye=(float(e.group(1)), float(e.group(2))), brow=g('brow'), nose=g('nose'), mouth=g('mouth'), chin=g('chin'), hair=g('hair'), hw=g('hw'))

def run(m, x0):
    """the painted piece of every row that hangs together with the middle"""
    H, W = m.shape; L = np.full(H, np.nan); R = np.full(H, np.nan)
    for y in range(H):
        r = m[y]
        if not r.any(): continue
        x = int(np.clip(x0, 0, W - 1))
        if not r[x]:
            k = np.where(r)[0]; x = k[np.argmin(np.abs(k - x))]
            if abs(x - x0) > 40: continue
        a = x
        while a > 0 and r[a - 1]: a -= 1
        b = x
        while b < W - 1 and r[b + 1]: b += 1
        L[y], R[y] = a, b
    return L, R

# the officers whose sheets dress the common soldiers: places on their own front head
MEN = dict(wangping=dict(c=152.5, eye=(29, 188), brow=171, nose=223, mouth=243.6, chin=279, hair=160, hw=62), huojun=dict(c=143.5, eye=(26, 190.6), brow=180, nose=223, mouth=239, chin=272, hair=156, hw=60), xushu=dict(c=160, eye=(29, 169), brow=157, nose=208.5, mouth=229, chin=270, hair=124, hw=63), wuyi=dict(c=108, eye=(26, 196), brow=184, nose=234, mouth=245.5, chin=281, hair=168, hw=54))
def head(i, png=None, raw=None):
    D = os.path.join(CH, 'world/design' if i == 'lubu' else 'shu'); q = alpha(f'{D}/{i}-parts.webp'); q = q if q[..., 3].min() < 10 and (q[..., 3] > 128).mean() < 0.9 else cut(Image.open(f'{D}/{i}-parts.webp'))
    m = q[..., 3] > 128; lab, n = ndi.label(ndi.binary_dilation(m, iterations=2)); ob = [(s, k + 1) for k, s in enumerate(ndi.find_objects(lab)) if (s[0].stop - s[0].start) * (s[1].stop - s[1].start) > 4000]
    hs = sorted([o for o in ob if o[0][0].start < 120 and o[0][0].stop - o[0][0].start > 200 and o[0][1].stop - o[0][1].start < 560], key=lambda o: o[0][1].start)[:3]; V = []
    for s, k in hs: r = q[s].copy(); r[..., 3] = np.where(lab[s] == k, r[..., 3], 0); r, x, y = tight(r); V.append((r, y + s[0].start))
    F, oF = V[0]; M = MEN[i] if raw else marks(i); k = 1 if raw else min(224 / F.shape[1], 300 / F.shape[0]); off = -800 if raw else (224 - round(F.shape[1] * k)) // 2; fx = lambda x: (x - 800 - off) / k; c = fx(M['c']); kv = (M['mouth'] - M['eye'][1]) / 0.069 / k; hw = M['hw'] / k / kv                       # points for one unit of height, half the width of the face
    ay = lambda cell: cell / k + oF; T = np.array([[-0.5, ay(M['chin']) + 0.5 * kv], [0, ay(M['chin'])], [.0515, ay(M['mouth'])], [.080, ay(M['nose'])], [.1205, ay(M['eye'][1])], [.140, ay(M['brow'])], [.166, ay(M['hair'])], [.566, ay(M['hair']) - 0.4 * kv]]); PY = lambda y: np.interp(y, T[:, 0], T[:, 1])
    S, oS = V[1]; S = S if i in RIGHT else S[:, ::-1]; K, oK = V[2]
    rad = max(3, int(0.017 * kv)); disk = np.hypot(*np.mgrid[-rad:rad + 1, -rad:rad + 1]) <= rad; op = lambda p: ndi.binary_opening(np.pad(p[..., 3] > 128, rad), structure=disk)[rad:-rad, rad:-rad]
    mF, mS, mK = op(F), op(S), op(K); ys = np.arange(-0.40, 0.42, 0.01); row = lambda y, o, h: int(np.clip(round(PY(y) - o), 0, h - 1)); hit = lambda y, o, h: 0 <= PY(y) - o < h
    # z = 0 in the profile: the bridge of the nose lies at 0.094
    e = [np.where(S[row(y, oS, S.shape[0]), :, 3] > 128)[0].max() for y in (.121, .124, .127, .130)]; p0 = float(np.median(e)) - 0.094 * kv; cb = np.nanmean([np.nanmean(run(mK[max(0, row(y, oK, K.shape[0]) - 1):][:1], K.shape[1] / 2)) for y in (.10, .12, .14, .16)])
    top = OPT[i].get('top') or max(y for y in ys if hit(y, oF, F.shape[0]) and mF[row(y, oF, F.shape[0])].any()) ; R = []
    for y in ys:
        if y > top + 0.011: break
        h = np.array([np.interp(y, HEAD[:, 0], HEAD[:, j]) for j in (1, 2, 3)]); wf = hw * h[0] / 0.079; Lf, Rf = run(mF[row(y, oF, F.shape[0])][None], c) if hit(y, oF, F.shape[0]) else ([np.nan], [np.nan]); Ls, Rs = run(mS[row(y, oS, S.shape[0])][None], p0) if hit(y, oS, S.shape[0]) else ([np.nan], [np.nan]); Lb, Rb = run(mK[row(y, oK, K.shape[0])][None], cb) if hit(y, oK, K.shape[0]) else ([np.nan], [np.nan])
        sw = min(c - Lf[0], Rf[0] - c, OPT[i].get('w', 9) * kv) / kv; zf = min((Rs[0] - p0) / kv, OPT[i].get('zf', 9)); zb = (p0 - Ls[0]) / kv; bw = min(cb - Lb[0], Rb[0] - cb) / kv; t = np.clip((y - 0.158) / 0.022, 0, 1); lo = np.clip((0.030 - y) / 0.03, 0, 1) if i in BEARD else 0; zm = np.clip((y - 0.19) / 0.05, 0, 1) * (zf - min(zb, OPT[i].get('zb', 9))) / 2; ne = 0 if i in BEARD else np.clip((0.012 - y) / 0.02, 0, 1)
        W = wf * (1 - t) + sw * t; Zf = h[1] * (1 - t) + zf * t
        if lo > 0: W = wf * (1 - lo) + (sw if np.isfinite(sw) else wf) * lo; Zf = h[1] * (1 - lo) + (zf if np.isfinite(zf) else h[1]) * lo
        W = W * (1 - ne) + 0.050 * ne; Zf = Zf * (1 - ne) + 0.052 * ne
        R.append([y, W, Zf - zm, bw, (min(zb, OPT[i].get('zb', 9)) if y > 0.02 else zb) + zm, zm])
    R = np.array(R, float)
    for j in range(1, 6): c1 = R[:, j]; g = np.isfinite(c1); c1[~g] = np.interp(R[~g, 0], R[g, 0], c1[g]); R[:, j] = ndi.gaussian_filter1d(ndi.median_filter(c1, 3), 0.7, mode='nearest')
    # ---- the picture that goes round
    tf = lambda p, g: tune(spread(p)) ; F, S, K = tf(F, 0), tf(S, 0), tf(K, 0); u = (np.arange(N) + 0.5) / N * 2 - 1; au = np.abs(u); th = np.where(au < 0.625, au / 0.625 * 90, 90 + (au - 0.625) / 0.375 * 90) * np.pi / 180; sg = np.sign(u); r = np.arange(N) + 0.5; y = np.where(r < N - LOW, top * (1 - r / (N - LOW)), -(r - (N - LOW)) / LOW * DEEP)
    TH, YY = np.meshgrid(th, y); SG = np.sign(u)[None]; tb = lambda j: np.interp(YY, R[:, 0], R[:, j]); sn, cs = np.sin(TH), np.cos(TH); up = np.clip((YY - 0.16) / 0.02, 0, 1); ex, ez = 0.86 + 0.10 * up, 0.80 + 0.16 * up; PYY = PY(YY)
    def take(p, X, o): return np.dstack([ndi.map_coordinates(p[..., j], [PYY - o, X], order=1, cval=0, mode='constant' if j == 3 else 'nearest') for j in range(4)])
    vF = take(F, c + SG * tb(1) * sn ** ex * kv * 0.985, oF); zz = tb(5) + np.where(cs >= 0, tb(2) * np.abs(cs) ** ez, -tb(4) * np.abs(cs) ** 0.9); vS = take(S, p0 + zz * kv * 0.985, oS); vK = take(K, cb - SG * tb(3) * sn ** 0.9 * kv * 0.985, oK)
    d = np.degrees(TH); s = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1)); a0, a1 = np.where(YY > .17, 48, 50), np.where(YY > .17, 70, 72); wf = 1 - s(a0, a1, d); wk = s(118, 142, d); ws = 1 - wf - wk; al = [v[..., 3:] / 255 for v in (vF, vS, vK)]; w = [x[..., None] for x in (wf, ws, wk)]; A = sum(a * b for a, b in zip(al, w)); C = sum(v[..., :3] * b * (a + 1e-3) for v, a, b in zip((vF, vS, vK), al, w)) / np.maximum(sum((a + 1e-3) * b for a, b in zip(al, w)), 1e-6)
    P = np.dstack([C, A[..., 0] * 255]); P = np.where((P[..., 3] > 40)[..., None], P, np.dstack([P[..., :3], P[..., 3] * 0])); P2 = spread(P)
    # the tone of the skin: the middle of the cheeks
    ck = P2[(np.abs(d) < 48) & (np.abs(d) > 22) & (YY > .072) & (YY < .104)][:, :3]; sk = np.median(ck, 0) / 255; sk = sk * .28 + sk * sk * .72; col = int(round(sk[0] * 255)) * 65536 + int(round(sk[1] * 255)) * 256 + int(round(sk[2] * 255))
    if raw: return P2, np.clip(P[..., 3], 0, 255), dict(t=round(float(top), 4), hw=round(hw, 4), sk=col, r=[[round(float(v), 3) for v in x] for x in R]), d, YY
    im = np.clip(P2, 0, 255).astype(np.uint8)
    if png:
        o = Image.new('RGBA', (N, N), (120, 150, 200, 255)); o.alpha_composite(Image.fromarray(np.dstack([im[..., :3], np.clip(P[..., 3], 0, 255).astype(np.uint8)]), 'RGBA')); o.convert('RGB').save(f'{png}/head-{i}.png')
    web = lambda x, q: base64.b64encode((lambda b: (x.save(b, 'WEBP', method=6, quality=q), b.getvalue())[1])(io.BytesIO())).decode(); a, b = web(Image.fromarray(im[..., :3]), 84), web(Image.fromarray(np.clip(P[..., 3], 0, 255).astype(np.uint8)).resize((256, 256), Image.LANCZOS).convert('RGB'), 40)
    o = dict(t=round(float(top), 4), hw=round(hw, 4), sk=col, r=[[round(float(v), 3) for v in x] for x in R]); open(os.path.join(HERE, f'../skin/{i}-h.js'), 'w').write(f'RT.skinHead("{i}", "data:image/webp;base64,{a}", "data:image/webp;base64,{b}", {json.dumps(o, separators=(",", ":"))});\n'); print(i, len(a) // 1365, '+', len(b) // 1365, 'KB top', round(top, 3), 'hw', round(hw, 4), hex(col)); return R

# ---- the five with a portrait only: the face of the portrait, ears, hair and band of a related head in the tone of the portrait
WEI = dict(caocao='liubei', xiahoudun='zhangfei', zhangliao='lubu', simayi='zhugeliang', dianwei='liubei')
def wei(i, png=None):
    q = json.loads(re.search(r'\{.*\}', open(os.path.join(HERE, f'../skin/{WEI[i]}-h.js')).read()).group(0)); u8 = lambda b: np.asarray(Image.open(io.BytesIO(base64.b64decode(b))).convert('RGB')).astype(np.float32); f = re.findall(r'base64,([^"]+)', open(os.path.join(HERE, f'../skin/{WEI[i]}-h.js')).read()); D, DA = u8(f[0]), np.asarray(Image.open(io.BytesIO(base64.b64decode(f[1]))).convert('L').resize((N, N), Image.BILINEAR)).astype(np.float32)
    s = SRC[SRC.index(f'\n    {i}: {{'):]; h = re.search(r'h: (\{ eye.*?\]\] \})', s).group(1); h = json.loads(re.sub(r'(\w+):', r'"\1":', re.sub(r'(?<![\d])\.(\d)', r'0.\1', h))); cl, gg = np.array(h['cl']), np.array(h['g']); T = np.array([[0, h['chin']], [.0515, h['mouth']], [.080, h['nose']], [.1205, h['eye'][1]], [.140, h['brow']], [.166, h['hair']], [.266, h['hair'] - .1 * h['ky']]])
    P0 = np.asarray(Image.open(f'{ART}/{i}-f.webp').convert('RGB')).astype(np.float32); P0 = tune(np.dstack([P0, np.full(P0.shape[:2], 255.)]))[..., :3]; own = i == 'xiahoudun'; top = q['t'] if own else .235
    u = (np.arange(N) + 0.5) / N * 2 - 1; au = np.abs(u); th = np.where(au < 0.625, au / 0.625 * 90, 90 + (au - 0.625) / 0.375 * 90) * np.pi / 180; r = np.arange(N) + 0.5; y = np.where(r < N - LOW, top * (1 - r / (N - LOW)), -(r - (N - LOW)) / LOW * DEEP); TH, YY = np.meshgrid(th, y); d = np.degrees(TH); s1 = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
    # the related head at the same places
    y2 = YY if own else np.where(YY > .170, .170 + (YY - .170) / .065 * (.012 if i == 'simayi' else .030), YY); t2 = np.where((YY > .15) & (d < 26), 52 - d, d) if own else d; col = np.where(t2 <= 90, t2 / 90 * .625, .625 + (t2 - 90) / 90 * .375); cx = (col * np.sign(u)[None] + 1) / 2 * N - .5; ry = np.where(y2 >= 0, (N - LOW) * (1 - y2 / q['t']), (N - LOW) - y2 / DEEP * LOW) - .5; tk = lambda p: ndi.map_coordinates(p, [ry, cx], order=1, mode='nearest'); B = np.dstack([tk(D[..., j]) for j in range(3)]); BA = tk(DA)
    # the face of the portrait
    H = [np.interp(YY, HEAD[:, 0], HEAD[:, j]) for j in (1, 2, 3)]; x = H[0] * np.sin(TH) ** .86; z = np.where(d < 90, H[1] * np.abs(np.cos(TH)) ** .8, -H[2] * np.abs(np.cos(TH)) ** .86); ps = .78; dd = np.maximum(0, (.092 * np.sin(ps) - (-x * np.cos(ps) + z * np.sin(ps))) * h['ky']); px = np.interp(YY, cl[:, 0], cl[:, 1]) - np.interp(dd, gg[:, 0], gg[:, 1]); py = np.interp(YY, T[:, 0], T[:, 1]); py = np.maximum(py, h['top'] + 16 * np.minimum(1, dd / 45)) if 'top' in h else py; k = P0.shape[0] / 324; F = np.dstack([ndi.map_coordinates(P0[..., j], [py * k, (px - 700) * k], order=1, mode='nearest') for j in range(3)])
    ck = (d < 48) & (d > 20) & (YY > .070) & (YY < .104); lum = lambda p: p @ np.array([.3, .59, .11]); md = lambda p, m: np.median(p[m & (lum(p) > np.percentile(lum(p)[m], 45))], 0); fs = md(F, ck); ds = md(B, (d > 55) & (d < 80) & (YY > .06) & (YY < .11))
    # skin of the related head in the tone of the portrait; the red band turns blue
    isk = np.clip((B[..., 0] - B[..., 2] - 34) / 40, 0, 1) * np.clip((B[..., 0] - 95) / 50, 0, 1) * (YY < .165) * (YY > -.3) * (d < 135); B = B * (1 - isk[..., None]) + np.clip(B * fs / ds, 0, 255) * isk[..., None]
    if own: red = np.clip((B[..., 0] - np.maximum(B[..., 1], B[..., 2]) - 45) / 45, 0, 1) * np.clip((YY > .150) + (d > 112), 0, 1); L = B[..., 0:1]; blue = L * np.array([.30, .36, .80]) + 6; B = B * (1 - red[..., None]) + blue * red[..., None]
    if i == 'dianwei':                                                             # shaved: skin with stubble, only the ear of the related head
        rn = np.random.RandomState(3); g = ndi.gaussian_filter(rn.randn(N, N), 1.1); g /= g.std(); g2 = ndi.gaussian_filter(rn.randn(N, N), 14); g2 /= g2.std(); st = s1(.085, .135, YY + .03 * s1(120, 170, d)); base = fs[None, None] * (.93 + .035 * g2[..., None] + .02 * g[..., None]) * (1 - .34 * st * (1 + .30 * g))[..., None]; e = s1(76, 84, d) * (1 - s1(112, 120, d)) * s1(.045, .062, YY) * (1 - s1(.128, .142, YY)); hairy = np.clip((92 - lum(B)) / 40, 0, 1); e = e * (1 - hairy * .8); B = B * e[..., None] + base * (1 - e[..., None]); BA = np.where(YY > -.05, 255., 0); F = F * (1 - s1(.150, .168, YY))[..., None] + base * s1(.150, .168, YY)[..., None]
    lim = {'caocao': (50, 66), 'zhangliao': (46, 62), 'simayi': (48, 64), 'xiahoudun': (50, 68), 'dianwei': (56, 74)}[i]; wf = (1 - s1(*lim, d)) * s1(-.012, .004, YY) * (1 - s1(*((.146, .152) if own else (.158, .167)), YY) * (i != 'dianwei')); C = F * wf[..., None] + B * (1 - wf[..., None]); A = np.maximum(BA, wf * 255)
    # the hue at the seam runs together
    im = np.clip(C, 0, 255).astype(np.uint8); w0 = .0758; R = np.array([v + [0] * (6 - len(v)) for v in q['r']], float); R[:, [1, 3]] *= w0 / q['hw']
    if not own:
        for v in R:
            if v[0] > .16: t = min(1, (v[0] - .16) / .015); hh = [np.interp(v[0], HEAD[:, 0], HEAD[:, j]) for j in (1, 2, 3)]; v[1] = hh[0] * .96 + .004; v[2] = hh[1] + .005 * (v[0] < .225); v[4] = v[4] * (1 - t) + (hh[2] + .012 * min(1, (.236 - v[0]) / .03)) * t; v[5] *= 1 - t
        R = R[R[:, 0] <= .236]
    sk = fs / 255; sk = sk * .28 + sk * sk * .72; col = int(round(sk[0] * 255)) * 65536 + int(round(sk[1] * 255)) * 256 + int(round(sk[2] * 255))
    if png: o = Image.new('RGBA', (N, N), (120, 150, 200, 255)); o.alpha_composite(Image.fromarray(np.dstack([im, np.clip(A, 0, 255).astype(np.uint8)]), 'RGBA')); o.convert('RGB').save(f'{png}/head-{i}.png')
    web = lambda x, q: base64.b64encode((lambda b: (x.save(b, 'WEBP', method=6, quality=q), b.getvalue())[1])(io.BytesIO())).decode(); a, b = web(Image.fromarray(im), 84), web(Image.fromarray(np.clip(A, 0, 255).astype(np.uint8)).resize((256, 256), Image.LANCZOS).convert('RGB'), 40)
    o = dict(t=round(float(top), 4), hw=w0, sk=col, r=[[round(float(v), 3) for v in x] for x in R]); open(os.path.join(HERE, f'../skin/{i}-h.js'), 'w').write(f'RT.skinHead("{i}", "data:image/webp;base64,{a}", "data:image/webp;base64,{b}", {json.dumps(o, separators=(",", ":"))});\n'); print(i, len(a) // 1365, 'KB', hex(col))

if __name__ == '__main__':
    a = sys.argv[1:]; png = a[a.index('--png') + 1] if '--png' in a else None
    ids = [x for x in a if x in SHU or x in WEI] or SHU + list(WEI)
    for i in ids: (head if i in SHU else wei)(i, png)
