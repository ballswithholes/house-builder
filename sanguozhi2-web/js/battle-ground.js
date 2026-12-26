'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 战场的地形（SG.BattleGround）

   两军在哪里相遇，就在哪里打：从天下图上两城之间的那条路取材（江河、山、林、田、草原、沙漠、海岸、气候），
   选出一种战场和一个编号；同一条路总是同一处战场，换一条路就是另一处。战场本身由 design-v4/battle4/lands.js 按编号造出。

     SG.BattleGround.field(s)  → Promise<{ k, seed, trees, dry, snow, wet, lake, yurts, place, kind }>   野战；s 同 SG.Conquest.prepare
     SG.BattleGround.outside(c) → Promise<{ dry, snow, trees, lush, hills, wood, farm, water }>          攻守城：城外的样子（城里的规则不变）
     SG.BattleGround.read(L, pts, seed) → { k, i, … }                                                     只看一串取样点（测试用）
   ========================================================================== */
(function () {
  const SG = window.SG; if (!SG) return;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), G = () => SG.G, hyp = Math.hypot;
  // 出城野战时，选择框里说一句在哪里打：[我军出城, 守军出城]
  const SAY = {
    fields: ['田野间决战，得胜则敌军溃散', '守军出城列阵，决战于田野'], river: ['渡口决战，得胜则敌军溃散', '守军出城列阵，决战于渡口'], pass: ['山口决战，得胜则敌军溃散', '守军出城列阵，决战于山口'], forest: ['密林中决战，得胜则敌军溃散', '守军出城列阵，决战于密林'],
    plain: ['旷原上决战，得胜则敌军溃散', '守军出城列阵，决战于旷原'], desert: ['沙漠中决战，得胜则敌军溃散', '守军出城列阵，决战于沙漠'], shore: ['海岸边决战，得胜则敌军溃散', '守军出城列阵，决战于海岸'], lake: ['湖沼间决战，得胜则敌军溃散', '守军出城列阵，决战于湖沼'],
  };
  const hash = (...v) => { let h = 2166136261; for (const x of v) { h ^= x | 0; h = Math.imul(h, 16777619); h ^= h >>> 13; } return h >>> 0; };
  const region = () => { const m = SG.Game && SG.Game.map; if (m && m.land) return m.land; return SG.Land.load(G().cities.some(c => { const p = SG.mapPos(c); return p.x < -30 || p.x > 198 || p.y < -30 || p.y > 180; }) ? 'world' : 'china'); };
  const season = () => (((G().month || 1) - 1) / 3 | 0) % 4;

  // 图上一处的气候：多干、长什么树、眼下有没有雪
  function clime(L, x, y, sd, q) {
    const n = {}, T = []; for (let i = 0; i < 12; i++) { let k; try { k = SG.Land.flora(L, x, y, (i + 0.5) / 12, i % 4 === 0 ? Math.min(sd, 1.4) : 5)[1]; } catch (e) { k = [0, 1, 2, 9][i % 4]; } n[k] = (n[k] || 0) + 1; T.push(k); }
    const dry = clamp(L.at('c', 0, x, y), 0, 1), typ = L.at('c', 1, x, y), sn = L.at('c', 2, x, y), tall = T.filter(k => k !== 8 && k !== 19 && !(k === 14 && sn > 0.42));      // no evergreen giants of the south where it freezes
    return { trees: (tall.length ? tall : T).sort((a, b) => a - b), dry: +dry.toFixed(2), typ, cold: sn, snow: +(sn > 0.56 ? 1 : q === 3 ? clamp((sn - 0.13) * 3.4, 0, 1) : 0).toFixed(2) };
  }

  // 一条路上的取样（路本身会绕开山与水，所以左右也各看一眼）→ 哪一种战场、在路的哪一处。每样按占了多少来比，编号给一点偏好，相近时不总是同一种
  function read(L, pts, seed) {
    const one = (x, y) => { const q = L.info(x, y); return { q, dry: L.at('c', 0, x, y), typ: L.at('c', 1, x, y), cold: L.at('c', 2, x, y), river: q.water === 'river' || !q.water && L.waterDist(x, y) < 0.10 && q.coast > 1.5 && !L.inLake(x, y) ? 1 : 0, shore: q.water === 'sea' || q.water === 'lake' || q.coast < 1.3 ? 1 : 0, lake: q.water === 'lake' ? 1 : 0, rock: L.at('b', 2, x, y) > 0.5 || q.slope > 0.38 || q.h > 3.4 ? 1 : 0, wood: q.forest > 0.5 ? 1 : 0, farm: q.farm > 0.45 ? 1 : 0 }; };
    const n = pts.length, P = pts.map(([x, y], i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = hyp(b[0] - a[0], b[1] - a[1]) || 1, u = -(b[1] - a[1]) / l * 1.5, v = (b[0] - a[0]) / l * 1.5, Q = [one(x, y), one(x + u, y + v), one(x - u, y - v)], m = k => Q[0][k] * 0.4 + (Q[1][k] + Q[2][k]) * 0.3, o = { x, y, q: Q[0].q }; for (const k of ['dry', 'typ', 'cold', 'rock', 'wood', 'farm', 'lake']) o[k] = m(k); o.river = Math.max(Q[0].river, (Q[1].river + Q[2].river) * 0.45); o.shore = Math.max(Q[0].shore, (Q[1].shore + Q[2].shore) * 0.45); o.tame = Math.max(0, 1 - o.rock - o.wood * 0.8 - o.shore); return o; });
    const mean = f => P.reduce((a, p) => a + f(p), 0) / n, r = i => (hash(seed, i) % 1000) / 1000 * 0.12, hot = mean(p => p.typ) > 0.66;
    const V = {
      river: mean(p => p.river) * 1.15 + (P.some(p => p.river > 0.9) ? 0.20 : 0), shore: mean(p => p.shore) * 1.8 + (P.some(p => p.shore > 0.4) ? 0.20 : 0), desert: mean(p => (p.dry > 0.62 ? 1 : 0)) * 1.2, pass: mean(p => p.rock) * 1.38 + mean(p => Math.max(0, p.q.h - 1.6)) * 0.10, forest: mean(p => p.wood * (p.dry > 0.5 ? 0.4 : 1)) * 1.12 + (hot ? 0.18 : 0),
      plain: mean(p => p.tame * (p.dry > 0.24 ? 0.80 : p.cold > 0.40 ? 0.46 : 0.12)), fields: mean(p => p.tame * (p.dry > 0.24 ? 0.12 : p.cold > 0.40 ? 0.36 : 0.44)) + 0.05
    }, raw = Object.assign({}, V);
    Object.keys(V).forEach((k, i) => { V[k] += r(i); }); const k = Object.keys(V).reduce((a, b) => (V[b] > V[a] ? b : a)), fit = p => (k === 'desert' ? p.dry : k === 'pass' ? p.rock : k === 'forest' ? p.wood : k === 'plain' ? p.tame : k === 'fields' ? p.tame + p.farm : p[k]);
    let i = 0, d = -9; P.forEach((p, j) => { const e = fit(p) - Math.abs(j - (n - 1) / 2) / n * 0.6; if (e > d) { d = e; i = j; } }); return { k, i, V: raw, at: P[i] };
  }

  // 两城之间的路（图上画着的那一条；没有就直着走），中间一段取样。从哪头出发都一样
  function road(L, a, b) {
    const A = SG.mapPos(a), B = SG.mapPos(b); let l = L.roads && L.roads[Math.min(a.id, b.id) + '-' + Math.max(a.id, b.id)] || (() => { const M = L.meta && L.meta.roads, q = M && M[Math.min(a.id, b.id) + '-' + Math.max(a.id, b.id)]; return q && q.length > 1 ? SG.Land.curve(q, 0.8) : null; })();
    if (!l || l.length < 2 || Math.min(hyp(l[0][0] - A.x, l[0][1] - A.y), hyp(l[l.length - 1][0] - A.x, l[l.length - 1][1] - A.y)) > 6) l = [[A.x, A.y], [B.x, B.y]]; l = l.map(p => [p[0], p[1]]); const X = a.id < b.id ? A : B, d = p => hyp(p[0] - X.x, p[1] - X.y); if (d(l[0]) > d(l[l.length - 1])) l.reverse();
    const S = [0]; for (let i = 1; i < l.length; i++) S.push(S[i - 1] + hyp(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1])); const at = t => { const s = t * S[S.length - 1]; let i = 1; while (i < l.length - 1 && S[i] < s) i++; const u = (s - S[i - 1]) / (S[i] - S[i - 1] || 1); return [l[i - 1][0] + (l[i][0] - l[i - 1][0]) * u, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * u]; };
    return Array.from({ length: 11 }, (_, i) => at(0.2 + 0.06 * i));
  }
  const near = (c, r) => { const p = SG.mapPos(c); return Array.from({ length: 11 }, (_, i) => { const a = i / 11 * Math.PI * 2, d = r * (0.7 + 0.3 * (i % 3)); return [p.x + Math.cos(a) * d, p.y + Math.sin(a) * d]; }); };
  const setOf = c => { try { return SG.PaintCityView.setOf(SG.CityLayout.ctxFor(G(), c, { coastal: false, river: false })); } catch (e) { return 'c'; } };

  async function field(s) {
    const L = await region(), c = s.target, a = s.src && s.src.id !== c.id ? s.src : null, sea = !!(a && SG.linkIsSea && SG.linkIsSea(a.id, c.id)), q = season(), pts = !a ? near(c, 2.6) : sea ? near(c, 2.2) : road(L, a, c), p0 = SG.mapPos(c);
    const m = pts[pts.length >> 1], seed = 1 + hash(Math.round((a && !sea ? m[0] : p0.x) * 4), Math.round((a && !sea ? m[1] : p0.y) * 4), a ? Math.min(a.id, c.id) : 0) % 9973, R = read(L, pts, seed); let k = R.k; if (sea) k = 'shore';
    const [x, y] = pts[R.i], C = clime(L, x, y, k === 'river' || k === 'shore' ? 1 : 5, q), lake = k === 'shore' && !sea && (R.at.lake > 0.1 || L.inLake(x, y)) ? 1 : 0;
    if (k === 'forest' && C.trees.length) C.trees = C.trees.filter(t => t !== 10 && t !== 13).concat(C.trees.some(t => t !== 10 && t !== 13) ? [] : [1, 9]); if (k === 'desert') C.dry = Math.max(C.dry, 0.7);
    return { k, seed, trees: C.trees, dry: C.dry, snow: C.snow, wet: C.cold < 0.37 && C.dry < 0.24 ? 1 : 0, lake, yurts: k === 'plain' && setOf(a && a.id < c.id ? a : c) === 'steppe' ? 1 : 0, kind: lake ? 'lake' : k, V: SG.BattleGround.debug ? R.V : undefined, place: a && !sea ? [a.name, c.name] : [c.name] };
  }

  async function outside(c) {
    const L = await region(), p = SG.mapPos(c), q = season(), ring = [1.4, 2.4, 3.6, 5].flatMap(r => Array.from({ length: 12 }, (_, i) => [p.x + Math.cos(i * 0.5236 + r) * r, p.y + Math.sin(i * 0.5236 + r) * r])), I = ring.map(([x, y]) => L.info(x, y)), land = I.filter(v => !v.water), mean = f => land.reduce((a, v) => a + f(v), 0) / Math.max(1, land.length), C = clime(L, p.x, p.y, 5, q);
    let water = ''; try { const B = SG.CityLand.chart(L, p.x, p.y, false).best; if (B && B.r < 3.4) water = B.kind === 'sea' ? (L.inLake(p.x + B.x * B.r, p.y + B.y * B.r) || I.some(v => v.water === 'lake') ? 'lake' : 'sea') : 'river'; } catch (e) { /* 旱地 */ }
    const dry = +(C.dry * 0.6 + mean(v => v.sand) * 0.4).toFixed(2); return { seed: hash(p.x * 4, p.y * 4) % 997, dry, snow: C.snow, trees: C.trees, lush: C.dry < 0.2 && C.cold < 0.42 ? 1 : 0, hills: +clamp(0.3 + mean(v => Math.max(0, v.h - 0.7)) * 0.75 + mean(v => v.slope) * 2.2, 0.3, 2.6).toFixed(2), wood: +clamp(0.35 + mean(v => v.forest) * 1.5 - C.dry * 0.5, 0.12, 1.7).toFixed(2), farm: C.dry < 0.45 && mean(v => v.farm) > 0.12 ? 1 : 0, paddy: C.cold < 0.37 && C.dry < 0.24 ? 1 : 0, water };
  }

  // 海寇的岛：图上那一处的草木、干湿与雪
  async function haven(v, n) { const L = await region(), C = clime(L, v.x, v.y, 1, season()); return { k: 'haven', n, seed: 1 + hash(Math.round(v.x * 4), Math.round(v.y * 4)) % 9973, trees: C.trees, dry: C.dry, snow: C.snow, wet: C.cold < 0.37 && C.dry < 0.24 ? 1 : 0, kind: 'haven' }; }

  // 匪寨：城外那座山的草木、干湿与雪；同一座城总是同一座山
  async function lair(c, n) { const L = await region(), p = SG.mapPos(c), C = clime(L, p.x, p.y, 5, season()); return { k: 'lair', n, seed: 1 + hash(Math.round(p.x * 4), Math.round(p.y * 4), 31) % 9973, trees: C.trees, dry: C.dry, snow: C.snow, wet: C.cold < 0.37 && C.dry < 0.24 ? 1 : 0, kind: 'lair' }; }

  SG.BattleGround = { field, outside, haven, lair, read, road, clime, SAY, region };
})();
