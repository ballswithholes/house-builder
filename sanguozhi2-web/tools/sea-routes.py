#!/usr/bin/env python3
"""海路：从大地图的控制图（art/land/<图>.js 的水面）量出港与港之间的航线，写成 js/growth-sea-data.js。
   python3 -I tools/sea-routes.py        （要 numpy、scipy、Pillow、node；约三分钟）
   输入  design-v4/growth2/data/sea.json：哪几座城是海港、贼巢在哪（经纬度）
   输出  每张图：ports { 城: [码头 x, y, …, 锚地 x, y] } · legs [[a, b, 长, [x, y, …]]]（a < b，折线只走水面）· havens { 键: [x, y] }"""
import base64, io, json, os, re, subprocess, sys
import numpy as np
from PIL import Image
from scipy import ndimage, sparse
from scipy.sparse.csgraph import dijkstra, connected_components

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CFG = json.load(open(ROOT + '/design-v4/growth2/data/sea.json'))
DUMP = r"""
const { load } = require(process.argv[1] + '/tests/v4-load.js'); const SG = load({ v4: true, growth: true }), out = {};
for (const sc of ['classic', 'world']) { const g = SG.G = SG.GameState.newGame(SG.Scenarios[sc].Factions[0].split('|')[0], sc); out[sc] = g.cities.map(c => ({ key: c.key, lon: c.lon, lat: c.lat, x: SG.mapPos(c).x, y: SG.mapPos(c).y })); }
out.ports = SG.Places.ports; out.pos = SG.Places.pos; process.stdout.write(JSON.stringify(out));
"""
info = json.loads(subprocess.run(['node', '-e', DUMP, ROOT], capture_output=True, check=True, text=True).stdout.split('\n')[-1])

# 经纬度 → 地图：用全部城的位置做薄板样条
W = info['world']; P = np.array([[c['lon'], c['lat']] for c in W], float); Q = np.array([[c['x'], c['y']] for c in W], float)
def basis(d): return np.where(d > 0, d * d * np.log(d + 1e-9), 0)
n = len(P); A = np.zeros((n + 3, n + 3)); A[:n, :n] = basis(np.linalg.norm(P[:, None] - P[None], axis=2)) + 1e-3 * np.eye(n); A[:n, n] = 1; A[:n, n + 1:] = P; A[n, :n] = 1; A[n + 1:, :n] = P.T
C = np.linalg.solve(A, np.vstack([Q, np.zeros((3, 2))]))
def proj(lon, lat): p = np.array([lon, lat]); return basis(np.linalg.norm(P - p, axis=1)) @ C[:n] + C[n] + p @ C[n + 1:]

def land(name):
    s = open(ROOT + '/art/land/%s.js' % name).read(); m = json.JSONDecoder().raw_decode(s, re.search(r"SG\.Land\.put\('%s',\s*" % name, s).end())[0]
    b = re.search(r"SG\.Land\.put\('%s-a',\s*[\"']data:image/\w+;base64,([^'\"]+)" % name, s).group(1)
    return m, (np.asarray(Image.open(io.BytesIO(base64.b64decode(b))).convert('RGB'))[..., 0].astype(np.float32) / 255 - .5) * 8

class Sea:
    def __init__(self, name):
        m, self.wd = land(name); self.r, self.x0, self.z1 = m['r'], m['x0'], m['z1']; H, Wd = self.wd.shape; self.H, self.W = H, Wd
        ok = self.wd < -.22; self.id = -np.ones(self.wd.shape, np.int64); self.id[ok] = np.arange(ok.sum()); self.jj, self.ii = np.nonzero(ok); w = self.wd[ok]
        off = ndimage.distance_transform_edt(self.wd < 0)[ok] * self.r; cost = 1 + 1.6 * np.clip((w + 2.6) / 2.6, 0, 1) ** 1.5 + .45 * np.clip((off - 6) / 12, 0, 1); self.havens(name, ok, w, cost); rows, cols, vals = [], [], []      # 离岸一点更好走；那时的船又多半沿着岸走，远洋要费些
        for dj, di, l in ((0, 1, 1), (1, 0, 1), (1, 1, 2 ** .5), (1, -1, 2 ** .5)):
            a = self.id[:H - dj, max(0, -di):Wd - max(0, di)]; b = self.id[dj:, max(0, di):Wd - max(0, -di) if di < 0 else Wd]; k = (a >= 0) & (b >= 0); u, v = a[k], b[k]; rows.append(u); cols.append(v); vals.append(l * (cost[u] + cost[v]) / 2)
        N = len(w); r, c, v = map(np.concatenate, (rows, cols, vals)); lab = connected_components(sparse.coo_matrix((v, (r, c)), shape=(N, N)), directed=False)[1]; size = np.bincount(lab)
        for sx, sy in CFG['straits'] if name == 'world' else ():                          # 控制图上断开的海峡：在这几处把两边接起来
            x, y = self.x0 + (self.ii + .5) * self.r, self.z1 - (self.jj + .5) * self.r; k = np.nonzero((np.hypot(x - sx, y - sy) < 4) & (size[lab] > 60))[0]; q = np.c_[x[k], y[k]]; D = np.linalg.norm(q[:, None] - q[None], axis=2) + 1e9 * (lab[k][:, None] == lab[k][None]); a, b = np.unravel_index(np.argmin(D), D.shape)
            if D[a, b] > 9: print('strait', sx, sy, 'joins nothing'); continue
            r, c, v = np.r_[r, k[a]], np.r_[c, k[b]], np.r_[v, D[a, b] / self.r * 2]
        self.g = sparse.coo_matrix((np.r_[v, v], (np.r_[r, c], np.r_[c, r])), shape=(N, N)).tocsr(); self.grid = np.full(ok.shape, 9.); self.grid[ok] = cost; self.w = w
        lab = connected_components(self.g, directed=False)[1]; self.lab = lab
    def havens(self, name, ok, w, cost):                                                 # 贼巢落在近岸的水面；航线从旁边绕过去
        self.hav = {}; big = ndimage.label(ok, np.ones((3, 3)))[0][ok]; wide = np.bincount(big)[big] > 1500; sc = 'world' if name == 'world' else 'classic'; hv = CFG[sc]['havens']
        for h in list(CFG['havens']) if hv == '*' else hv:
            x, y = proj(*CFG['havens'][h]['at']); j, i = self.cell(x, y); d = np.hypot(self.jj - j, self.ii - i) * self.r; b = int(np.argmin(np.where(wide & (w < -.9) & (w > -2.6), d, 1e9))); hx, hy = self.xy(b); self.hav[h] = [round(float(hx), 1), round(float(hy), 1)]; print(sc, h, self.hav[h], 'moved %.1f' % d[b])
            q = np.hypot(self.jj - self.jj[b], self.ii - self.ii[b]) * self.r; cost += 7 * np.clip((5.2 - q) / 2.4, 0, 1)
    def cell(self, x, y): return (self.z1 - y) / self.r - .5, (x - self.x0) / self.r - .5
    def xy(self, k): return self.x0 + (self.ii[k] + .5) * self.r, self.z1 - (self.jj[k] + .5) * self.r
    def near(self, x, y, wd=-.3, far=9.0):
        j, i = self.cell(x, y); d = np.hypot(self.jj - j, self.ii - i) * self.r; d = np.where(self.w < wd, d, 1e9); k = int(np.argmin(d)); return k if d[k] < far else -1
    def wet(self, x, y):
        j, i = self.cell(x, y); j0, i0 = int(np.clip(j, 0, self.H - 2)), int(np.clip(i, 0, self.W - 2)); v, u = j - j0, i - i0; w = self.wd
        return (w[j0, i0] * (1 - u) + w[j0, i0 + 1] * u) * (1 - v) + (w[j0 + 1, i0] * (1 - u) + w[j0 + 1, i0 + 1] * u) * v
    def clear(self, a, b, lim):
        k = max(2, int(np.hypot(b[0] - a[0], b[1] - a[1]) / (self.r * .7))); return all(self.wet(a[0] + (b[0] - a[0]) * t / k, a[1] + (b[1] - a[1]) * t / k) < lim for t in range(k + 1))

def toll(S, a, b):                                                                    # 一条直线走下来的代价
    k = max(1, int(np.hypot(b[0] - a[0], b[1] - a[1]) / (S.r * 2))); t = (np.arange(k) + .5) / k; j, i = S.cell(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); return float(S.grid[np.clip(np.rint(j).astype(int), 0, S.H - 1), np.clip(np.rint(i).astype(int), 0, S.W - 1)].mean() * np.hypot(b[0] - a[0], b[1] - a[1]))

def tidy(S, pts):
    """拉直：能直着走的直着走（离岸保持一点距离），再把拐角磨圆。"""
    lim = [min(-.25, max(-1.9, S.wet(*p) + .25)) for p in pts]; out = [pts[0]]; i = 0; T = np.r_[0, np.cumsum([toll(S, a, b) for a, b in zip(pts, pts[1:])])]
    while i < len(pts) - 1:
        j = i + 1; step = 1; k = i + 1
        while k < len(pts):
            if S.clear(pts[i], pts[k], max(lim[i:k + 1])) and toll(S, pts[i], pts[k]) <= (T[k] - T[i]) * 1.015 + .05: j = k; k += step; step = min(step * 2, 40)
            elif step > 1: k = j + 1; step = 1
            else: break
        out.append(pts[j]); i = j
    for _ in range(3):
        q = [out[0]]
        for a, b, c in zip(out, out[1:], out[2:]):
            u = (b[0] + (a[0] - b[0]) * .25, b[1] + (a[1] - b[1]) * .25); v = (b[0] + (c[0] - b[0]) * .25, b[1] + (c[1] - b[1]) * .25); q += [u, v] if S.clear(u, v, -.1) else [b]
        q.append(out[-1]); out = q
    keep = [out[0]]                                                                     # 去掉几乎在一条线上的点
    for a, b, c in zip(out, out[1:], out[2:]):
        a = keep[-1]; d = np.hypot(c[0] - a[0], c[1] - a[1]) or 1; off = abs((c[0] - a[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (c[1] - a[1])) / d
        if off > .06 or not S.clear(a, c, -.05): keep.append(b)
    keep.append(out[-1]); return keep
length = lambda l: float(sum(np.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(l, l[1:])))

def net(sc):
    c = CFG[sc]; S = Sea(c['map']); size = np.bincount(S.lab); P0 = info['ports']; names = {x['key'] for x in info[sc]} | set(c['overseas'])
    keys = c['ports'] if c['ports'] != '*' else sorted(k for k in P0 if P0[k][3] == 1 and k in names) + c['river']; 
    good = [i for i in np.argsort(-size)[:9] if size[i] > 1500]; ok = np.isin(S.lab, good); S.w = np.where(ok, S.w, 9); at = {k: S.near(*P0[k][:2], -.25, 13 if k in c.get('river', ()) else 5) for k in keys}; seas = [S.lab[a] for a in at.values() if a >= 0]; node, port = {}, {}
    for k in keys:
        a = at[k]
        if a < 0 or seas.count(S.lab[a]) < 2: print(sc, k, 'no way to the sea'); continue
        # 锚地：从码头出发，最近的开阔水面
        d = dijkstra(S.g, indices=a, limit=60); lim = -2.2; q = d + np.where(S.w < lim, 0, 1e9); b = int(np.argmin(q))
        if q[b] > 40: b = a
        node[k], port[k] = b, a
    ks = list(node); dist, line = {}, {}; print(sc, len(ks), 'ports')
    for n0, k in enumerate(ks):
        d, pr = dijkstra(S.g, indices=node[k], return_predecessors=True)
        for m in ks[n0 + 1:] + ['h:' + h for h in ()]:
            if not np.isfinite(d[node[m]]): continue
            u, l = node[m], []
            while u >= 0: l.append(S.xy(u)); u = pr[u]
            line[k, m] = l[::-1]; dist[k, m] = dist[m, k] = float(d[node[m]])
        if port[k] != node[k]:
            u, l = port[k], []
            while u >= 0: l.append(S.xy(u)); u = pr[u]
            line[k, 'dock'] = l[::-1]
    legs = []
    for (a, b), l in line.items():
        if b == 'dock': continue
        D = dist[a, b]
        if any(m != a and m != b and (a, m) in dist and (m, b) in dist and dist[a, m] + dist[m, b] <= D * 1.045 + 1 for m in ks): continue
        t = tidy(S, l); legs.append([a, b, round(length(t), 1), [round(float(v), 1) for p in t for v in p]])
    ports = {}
    for k in ks:
        l = [P0[k][:2]] + (tidy(S, line[k, 'dock']) if (k, 'dock') in line else [S.xy(node[k])]); ports[k] = [round(float(v), 1) for p in l for v in p]
    pts = sum(len(l[3]) // 2 for l in legs); print(sc, len(legs), 'legs', pts, 'points'); return {'ports': ports, 'legs': legs, 'havens': S.hav}

out = {}
for sc in ('classic', 'world'): out[sc] = net(sc); out[sc]['overseas'] = CFG[sc]['overseas']
j = lambda v: json.dumps(v, ensure_ascii=False, separators=(',', ':'))
with open(ROOT + '/js/growth-sea-data.js', 'w') as f:
    f.write("'use strict';\n/* 三国志 · 海路（tools/sea-routes.py 量出来的，勿手改；规则在 js/growth-sea.js）\n   ports { 港: [码头 x, y, …, 锚地 x, y] } · legs [[甲, 乙, 长, [x, y, …]]] · havens { 贼巢: [x, y] } · overseas 图上看得见、本局没有的外洋港口 */\n(function () {\n  window.SG.SeaData = {\n")
    for sc in out:
        o = out[sc]; f.write("    %s: { overseas: %s, havens: %s,\n      ports: %s,\n      legs: [\n" % (sc, j(o['overseas']), j(o['havens']), j(o['ports']))); f.write(',\n'.join('        ' + j(l) for l in o['legs'])); f.write('\n      ] },\n')
    f.write('  };\n})();\n')
print(os.path.getsize(ROOT + '/js/growth-sea-data.js'), 'bytes')

# 查验用的水面图（tests/sea.js）：每格 0.8，有水算水；一行 = 陆、水、陆…… 交替的格数（36 进制，空格隔开）
def b36(n): s = ''; n = int(n); return '0' if not n else (lambda f: f(f, n))(lambda f, v: (f(f, v // 36) if v >= 36 else '') + '0123456789abcdefghijklmnopqrstuvwxyz'[v % 36])
mask = {}
for sc in out:
    m, wd = land(CFG[sc]['map']); H, Wd = wd.shape; w = (wd[:H // 2 * 2, :Wd // 2 * 2] < 0).reshape(H // 2, 2, Wd // 2, 2).any(axis=(1, 3)); rows = []
    for l in w: e = np.flatnonzero(np.diff(np.r_[0, l.astype(int)])); rows.append(' '.join(b36(v) for v in np.diff(np.r_[0, e])))
    mask[sc] = {'r': m['r'] * 2, 'x0': m['x0'], 'y1': m['z1'], 'rows': rows}
json.dump(mask, open(ROOT + '/tests/sea-mask.json', 'w'), separators=(',', ':'))
