'use strict';
/* ==========================================================================
   Words over the field: every word is written once on a small sheet of its own and from then on only stamped. Writing (with its dark edge) is some thirty times dearer than stamping, and in a great battle forty names stand there.
     RT.ink(g, text, st, x, y, k)   st = { id, px, font: '600 # "SG Read"', fill, edge, lw (part of the height), glow, blur, mid }   k = size compared with px. x, y: middle, foot of the letters (mid: middle of the letters)
   ========================================================================== */
(function () {
  const RT = window.RT, M = new Map(), MAX = 420; let D = 0;
  const make = (s, st, d) => {
    const c = document.createElement('canvas'), g = c.getContext('2d'), px = st.px * d, f = st.font.replace('#', px + 'px'); g.font = f; const pad = Math.ceil(px * (st.lw || 0) + (st.blur || 0) * px * 1.6 + 2), w = Math.ceil(g.measureText(s).width) + pad * 2, h = Math.ceil(px * 1.42) + pad * 2; c.width = w; c.height = h; const y = pad + (st.mid ? h / 2 - pad : px * 1.02); g.font = f; g.textAlign = 'center'; g.textBaseline = st.mid ? 'middle' : 'alphabetic'; g.lineJoin = 'round';
    if (st.blur) { g.shadowColor = st.glow; g.shadowBlur = px * st.blur; } if (st.lw) { g.lineWidth = px * st.lw; g.strokeStyle = st.edge; g.strokeText(s, w / 2, y); } if (st.blur) g.shadowBlur = px * st.blur * 0.45; g.fillStyle = st.fill; g.fillText(s, w / 2, y); let ok = true; try { ok = document.fonts.check(f, s); } catch (e) { /* old browser */ } return { c, w: w / d, h: h / d, y: y / d, ok, t: performance.now() };
  };
  RT.ink = (g, s, st, x, y, k) => {
    const d = RT.game && RT.game.dpr || 1; if (d !== D) { D = d; M.clear(); } const key = st.id + st.fill + (st.glow || '') + s; let q = M.get(key); if (!q || !q.ok && performance.now() - q.t > 400) { if (M.size > MAX) M.delete(M.keys().next().value); M.set(key, q = make(s, st, d)); } k = k || 1; g.drawImage(q.c, x - q.w * k / 2, y - q.y * k, q.w * k, q.h * k); return q.w * k; };
})();
