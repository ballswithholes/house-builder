'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世窗口里的小地图（SG.GrowthMap）
     const m = SG.GrowthMap.make(parent, { onCity(id), mark(c) → { ic, hot, cls } | null })
     m.show(legs, { focus: [城编号…], ghost: [legs…] })     legs = SG.Trade.path 的一程一程
     m.vans([{ legs, t 0…1, ic, pic? }])  在路上的商队与船    m.fit([城编号…])      m.destroy()
     海路：onHaven(巢)、hv 选中的贼巢；猎场是一团只染水面的暗红，航线穿过猎场的那一段画成橙色
   底图是把游戏里画成的大地照相缩成的一张图（art/map-china.webp、art/map-world.webp；范围见 PIC）；路用地图自己的路与航线。
   拖动平移、滚轮 / 双指缩放；静止时不重画。
   ========================================================================== */
(function () {
  const SG = window.SG; if (!SG || typeof document === 'undefined' || !SG.GrowthUI) return;
  // 图的范围（地图单位；y 向北为正）
  const PIC = { china: { src: 'art/map-china.webp', x0: -41.08, x1: 265.05, y0: -32.38, y1: 165.36 }, world: { src: 'art/map-world.webp', x0: -556, x1: 376, y0: -199, y1: 233 } };
  const imgs = {}, { ic, esc } = SG.GrowthUI, G = () => SG.G, cl = (x, a, b) => (x < a ? a : x > b ? b : x);
  const at = id => (SG.Trade ? SG.Trade.at(id) : G().cities[id]), Sea = () => SG.Sea, pathOf = q => (q.line ? q.line.map(p => [p[0], p[1]]) : curve(q.a, q.b, q.way));   // 编号 ≥ 1000 是外洋港；海路的折线由规则给（js/growth-sea.js）
  const reduced = () => !!(SG.Motion && (SG.Motion.reduced || SG.Motion.level === 'off'));
  function pic(k) { if (!imgs[k]) { const P = PIC[k], im = new Image(); im.decoding = 'async'; im.src = (SG.BUNDLE && SG.BUNDLE[P.src]) || P.src; imgs[k] = im; } return imgs[k]; }
  // 沿河：找一条离两城都近的河，取中间那一段
  function river(A, B) {
    const M = SG.Game && SG.Game.map && SG.Game.map.land && SG.Game.map.land.meta; if (!M || !M.rivers || !SG.Land || !SG.Land.curve) return null; let e = null;
    for (const [, , a] of M.rivers) { const l = SG.Land.curve(a, 1.2).map(p => [p[0], -p[1]]), near = P => { let k = 0, d = 1e9; l.forEach((p, i) => { const q = Math.hypot(p[0] - P.x, p[1] - P.y); if (q < d) { d = q; k = i; } }); return [k, d]; }, u = near(A), v = near(B), d = Math.max(u[1], v[1]); if (d < 7 && u[0] !== v[0] && (!e || d < e.d)) e = { d, l: l.slice(Math.min(u[0], v[0]), Math.max(u[0], v[0]) + 1), back: u[0] > v[0] }; }
    if (!e) return null; if (e.back) e.l.reverse(); return [[A.x, A.y], ...e.l, [B.x, B.y]];
  }
  function curve(a, b, way) {   // 一程的折线：路、航线；没有就直接连
    const L = SG.Game && SG.Game.map && SG.Game.map.land, key = Math.min(a, b) + '-' + Math.max(a, b), A = SG.mapPos(at(a)), B = SG.mapPos(at(b)); let l = L && (way ? L.lanes && L.lanes[key] : L.roads && L.roads[key]);
    if (way === 1) l = river(A, B) || l;
    if (!l || l.length < 2) { const mx = (A.x + B.x) / 2 - (B.y - A.y) * .1, my = (A.y + B.y) / 2 + (B.x - A.x) * .1; l = []; for (let i = 0; i <= 12; i++) { const t = i / 12, u = 1 - t; l.push([u * u * A.x + 2 * u * t * mx + t * t * B.x, u * u * A.y + 2 * u * t * my + t * t * B.y]); } return l; }
    l = l.map(p => [p[0], p[1]]); const d = p => Math.hypot(p[0] - A.x, p[1] - A.y); if (d(l[0]) > d(l[l.length - 1])) l.reverse(); return l;
  }
  // 海寇出没的水面：一团暗红的雾，只染水，不染岸（每处算一次）
  const mists = new Map();
  function mist(h) {
    const id = (G().scenario === 'world' ? 'w' : 'c') + h.k; let c = mists.get(id); if (c) return c; const N = 56, L = SG.Game && SG.Game.map && SG.Game.map.land; c = document.createElement('canvas'); c.width = c.height = N; const q = c.getContext('2d'), I = q.createImageData(N, N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = (i + .5) / N * 2 - 1, v = 1 - (j + .5) / N * 2, d = Math.hypot(u, v), wet = L ? Math.max(0, Math.min(1, .5 - L.waterDist(h.x + u * h.r, h.y + v * h.r) * .9)) : 1, a = d >= 1 ? 0 : Math.min(1, (1 - d) * 2.6) * (.62 - .22 * d) * wet, o = (j * N + i) * 4; I.data[o] = 104; I.data[o + 1] = 16; I.data[o + 2] = 12; I.data[o + 3] = a * 255; }
    q.putImageData(I, 0, 0); mists.set(id, c); return c;
  }
  function make(parent, o) {
    o = o || {}; const box = SG.GrowthUI.el('div', 'gr-map', null, parent), cv = SG.GrowthUI.el('canvas', '', null, box), over = SG.GrowthUI.el('div', 'gr-map-o', null, box), x = cv.getContext('2d'), k = G().scenario === 'world' ? 'world' : 'china', P = PIC[k], im = pic(k), near = k === 'world' ? pic('china') : null;   // 走近中原时盖上细的一张
    const S = { cx: (P.x0 + P.x1) / 2, cy: (P.y0 + P.y1) / 2, z: 4, legs: [], ghost: [], vans: [], hv: [], raf: 0, dead: false, t: 0 }, SP = .788; let W = 0, H = 0, dpr = 1, nodes = new Map();
    const X = v => (v - S.cx) * S.z + W / 2, Y = v => (S.cy - v) * SP * S.z + H / 2;
    const minZ = () => Math.max(W / (P.x1 - P.x0), H / ((P.y1 - P.y0) * SP));
    function clampView() { S.z = cl(S.z, minZ(), 18); const hw = W / 2 / S.z, hh = H / 2 / S.z / SP; S.cx = cl(S.cx, P.x0 + hw, P.x1 - hw); S.cy = cl(S.cy, P.y0 + hh, P.y1 - hh); }
    function size() { const r = box.getBoundingClientRect(); if (!r.width) return false; dpr = Math.min(2, window.devicePixelRatio || 1); W = box.clientWidth; H = box.clientHeight; if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); } return true; }
    const COL = { ok: '#9dffce', lair: '#ffc24f', shut: '#ff6a4d', war: '#ff6a4d', port: '#ff6a4d' };
    function line(l, col, w, dash, al, off) { x.beginPath(); l.forEach((p, i) => (i ? x.lineTo(X(p[0]), Y(p[1])) : x.moveTo(X(p[0]), Y(p[1])))); x.globalAlpha = al; x.lineJoin = x.lineCap = 'round'; x.setLineDash([]); x.strokeStyle = 'rgba(8,16,16,.75)'; x.lineWidth = w + 4; x.stroke(); x.setLineDash(dash || []); x.lineDashOffset = off || 0; x.strokeStyle = col; x.lineWidth = w; x.stroke(); x.setLineDash([]); x.globalAlpha = 1; }
    function draw() {
      if (S.dead || !size()) return; clampView(); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.fillStyle = '#123236'; x.fillRect(0, 0, W, H);
      if (im.complete && im.naturalWidth) { const sx = im.naturalWidth / (P.x1 - P.x0), sy = im.naturalHeight / (P.y1 - P.y0); x.imageSmoothingQuality = 'high'; const a = S.cx - W / 2 / S.z, b = S.cy + H / 2 / S.z / SP; x.drawImage(im, (a - P.x0) * sx, (P.y1 - b) * sy, W / S.z * sx, H / S.z / SP * sy, 0, 0, W, H); if (near && near.complete && near.naturalWidth) { const Q = PIC.china; x.drawImage(near, X(Q.x0), Y(Q.y1), (Q.x1 - Q.x0) * S.z, (Q.y1 - Q.y0) * SP * S.z); } x.fillStyle = 'rgba(4,18,20,.24)'; x.fillRect(0, 0, W, H); }
      for (const g of S.ghost) for (const q of g) line(q.l, '#e8f4d8', 1.6, null, .4);
      for (const h of S.hv) { const a = X(h.x), b = Y(h.y), R = h.r * S.z; if (a < -R || a > W + R || b < -R || b > H + R) continue; x.save(); x.globalAlpha = h.on ? 1 : .36; x.imageSmoothingEnabled = true; x.drawImage(mist(h), a - R, b - R * SP, 2 * R, 2 * R * SP); x.restore(); }
      for (const q of S.legs) line(q.l, COL[q.why || 'ok'], q.why && q.why !== 'lair' ? 3.4 : 4, q.why && q.why !== 'lair' ? [3, 9] : [16, 8], 1, q.why && q.why !== 'lair' ? 0 : -S.t * 24);
      for (const q of S.legs) for (const l of q.cut || []) line(l, '#ff8a5c', 4, [16, 8], 1, -S.t * 24);
      for (const v of S.vans) { const p = spot(v.path, v.t); v.el.style.transform = 'translate(' + X(p[0]).toFixed(1) + 'px,' + Y(p[1]).toFixed(1) + 'px) translate(-50%,-70%)'; }
      for (const [id, n] of nodes) { const p = n._at, a = X(p.x), b = Y(p.y), on = a > -30 && a < W + 30 && b > -30 && b < H + 30; if (n._on !== on) { n._on = on; n.style.display = on ? '' : 'none'; } if (on) n.style.transform = 'translate(' + a.toFixed(1) + 'px,' + b.toFixed(1) + 'px) translate(-50%,-50%)'; }
      over.classList.toggle('is-far', S.z < 5.2);
    }
    const spot = (l, t) => { let d = 0; const D = [0]; for (let i = 1; i < l.length; i++) D.push(d += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1])); const w = t * d; for (let i = 1; i < l.length; i++) if (D[i] >= w) { const u = (w - D[i - 1]) / Math.max(1e-6, D[i] - D[i - 1]); return [l[i - 1][0] + (l[i][0] - l[i - 1][0]) * u, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * u]; } return l[l.length - 1]; };
    // 只有选中一条通着的路时才让虚线流动
    let last = 0; const loop = now => { S.raf = 0; if (S.dead || !box.isConnected) return; if (now - last > 40) { S.t += Math.min(.1, (now - last) / 1000); last = now; draw(); } if (S.legs.length && !S.legs.some(q => q.why && q.why !== 'lair') && !reduced()) S.raf = requestAnimationFrame(loop); };
    const kick = () => { draw(); if (!S.raf) { last = performance.now(); S.raf = requestAnimationFrame(loop); } };
    // 贼巢：黑帆与声势；点开是「怎么对付」
    function havens() { S.hv = []; if (!o.onHaven || !Sea() || !Sea().any()) return; for (const k of Sea().havens()) { const h = Sea().haven(k), use = S.legs.some(l => (l.ex || []).includes(k)), on = o.hv === k; if (!h.n && !on) continue; if (h.n) S.hv.push({ k, x: h.x, y: h.y, r: h.r, on: use || on }); const b = document.createElement('button'); b.type = 'button'; b.className = 'gr-node is-hav' + (use || on ? ' is-path' : ''); b.innerHTML = SG.SeaMap.img(SG.SeaMap.haven(k, !h.n), use || on ? 78 : 54) + (h.n ? '<span class="gr-node-l">' + SG.SeaMap.img('pir-' + SG.SeaMap.look(k), 18).repeat(h.n) + '</span>' : '') + '<b>' + esc(h.name) + '</b>'; b.setAttribute('aria-label', h.name); b.addEventListener('click', () => { if (!S.moved) o.onHaven(k); }); if (o.tip) SG.UI.tip(b, '<b>' + esc(h.name) + '</b><br>' + esc(h.say)); over.appendChild(b); b._at = { x: h.x, y: h.y }; nodes.set('h' + k, b); } }
    // 航线在猎场里的那几段
    function cuts(l) { if (!l.ex || !l.ex.length) return null; const out = [], H = l.ex.map(k => Sea().haven(k)); let c = null; const p = l.line; for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]))); for (let j = 0; j < m; j++) { const at = u => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], q = at((j + .5) / m), inn = H.some(h => Math.hypot(h.x - q[0], h.y - q[1]) < h.r); if (inn) { if (!c) out.push(c = [at(j / m)]); c.push(at((j + 1) / m)); } else c = null; } } return out; }
    function cities() {
      const g = G(), me = g.player; for (const n of nodes.values()) n.remove(); nodes = new Map();
      for (const c of g.cities.concat(o.onHaven && Sea() && Sea().sees(me) ? Sea().overs() : [])) { const m = o.mark ? o.mark(c) : null, b = document.createElement('button'), own = c.owner === me; if (!m && !own && c.owner < 0 && !S.keep.has(c.id)) { if (k === 'world') continue; } b.type = 'button'; b.className = 'gr-node' + (own ? ' is-own' : '') + (m && m.cls ? ' ' + m.cls : '') + (S.keep.has(c.id) ? ' is-path' : ''); b.innerHTML = '<i style="--fc:' + (c.owner >= 0 ? g.factions[c.owner].color : '#9a9484') + '"></i>' + (m && m.ic ? '<span class="gr-node-m">' + ic(m.ic, m.hot ? 34 : 28) + (m.hot ? '<em>' + ic('gr.hot', 18) + '</em>' : '') + '</span>' : '') + '<b>' + esc(c.name) + '</b>'; b.setAttribute('aria-label', c.name); b.addEventListener('click', () => { if (!S.moved && o.onCity) o.onCity(c.id); }); if (o.tip) SG.UI.tip(b, () => o.tip(c)); over.appendChild(b); b._at = SG.mapPos(c); nodes.set(c.id, b); }
      havens();
    }
    S.keep = new Set();
    const api = {
      el: box,
      show(legs, q) { q = q || {}; S.legs = (legs || []).map(l => ({ l: pathOf(l), why: l.why, ex: l.ex, cut: l.line ? cuts(l) : null })); S.ghost = (q.ghost || []).map(g => g.map(l => ({ l: pathOf(l) }))); if (q.hv !== undefined) o.hv = q.hv; S.keep = new Set((legs || []).flatMap(l => [l.a, l.b]).concat(q.focus || [])); cities(); const sl = (legs || []).filter(l => l.line); if (q.at) api.look(q.at); else if (q.fit !== false) api.fit(S.keep.size ? [...S.keep] : G().citiesOf(G().player).map(c => c.id), [].concat(...sl.map(l => l.line))); kick(); },
      look(p) { if (!size()) { requestAnimationFrame(() => { if (!S.dead && size()) api.look(p); }); return; } S.cx = p[0]; S.cy = p[1]; S.z = cl(p[2] || 6.5, minZ(), 10.5); draw(); },
      vans(l) { for (const v of S.vans) v.el.remove(); S.vans = l.map(v => { const e = SG.GrowthUI.el('span', 'gr-map-van', v.pic || ic(v.ic, 40), over), path = v.legs.flatMap(pathOf); return { el: e, path, t: cl(v.t, .02, .98) }; }).filter(v => v.path.length > 1); draw(); },
      fit(ids, more) { if (!size()) { requestAnimationFrame(() => { if (!S.dead && size()) api.fit(ids, more); }); return; } const p = ids.map(i => SG.mapPos(at(i))).concat((more || []).map(q => ({ x: q[0], y: q[1] }))), a = Math.min(...p.map(q => q.x)), b = Math.max(...p.map(q => q.x)), c = Math.min(...p.map(q => q.y)), d = Math.max(...p.map(q => q.y)); S.cx = (a + b) / 2; S.cy = (c + d) / 2; S.z = cl(Math.min((W - 150) / Math.max(18, b - a), (H - 110) / Math.max(10, (d - c) * SP)), minZ(), 10.5); draw(); },
      draw, destroy() { S.dead = true; if (S.raf) cancelAnimationFrame(S.raf); box.remove(); },
    };
    const pts = new Map(); let d0 = 0;
    box.addEventListener('pointerdown', e => { pts.set(e.pointerId, [e.clientX, e.clientY]); S.moved = false; S.down = [e.clientX, e.clientY]; });
    box.addEventListener('pointermove', e => { const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; pts.set(e.pointerId, [e.clientX, e.clientY]); if (!S.moved && Math.hypot(e.clientX - S.down[0], e.clientY - S.down[1]) < 5) return; if (!S.moved) { S.moved = true; try { box.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ } } if (pts.size === 2) { const l = [...pts.values()], d = Math.hypot(l[0][0] - l[1][0], l[0][1] - l[1][1]); if (d0) S.z *= d / d0; d0 = d; } else { S.cx -= dx / S.z; S.cy += dy / S.z / SP; } draw(); });
    const up = e => { pts.delete(e.pointerId); d0 = 0; }; box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up); box.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') up(e); });
    box.addEventListener('wheel', e => { e.preventDefault(); const r = box.getBoundingClientRect(), mx = e.clientX - r.left - W / 2, my = e.clientY - r.top - H / 2, z0 = S.z; S.z = cl(S.z * Math.exp(-e.deltaY * .0014), minZ(), 18); S.cx += mx / z0 - mx / S.z; S.cy -= my / z0 / SP - my / S.z / SP; draw(); }, { passive: false });
    for (const i of [im, near]) if (i && !i.complete) i.addEventListener('load', () => draw(), { once: true });
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (!S.dead) draw(); }).observe(box);
    return api;
  }
  SG.GrowthMap = { make, PIC };
})();
