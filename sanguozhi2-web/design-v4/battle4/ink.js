'use strict';
/* ==========================================================================
   Words over the field: every word is written once on a small sheet of its own and from then on only stamped. Writing (with its dark edge) is some thirty times dearer than stamping, and in a great battle forty names stand there.
     RT.ink(g, text, st, x, y, k)   st = { id, px, font: '600 # "SG Read"', fill, edge, lw (part of the height), glow, blur, mid }   k = size compared with px. x, y: middle, foot of the letters (mid: middle of the letters)
   ========================================================================== */
// a sheet of pictures for the page: given by a short address. As one long line of text (a megabyte) it would be read anew for every picture whose look changes, 7 ms each time
window.RT.sheet = (name, src) => {
  const r = document.documentElement.style; r.setProperty(name, `url(${src})`); const m = /^data:([^;]+);base64,(.*)$/.exec(src); if (!m) return;
  try { const b = atob(m[2]), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); const u = URL.createObjectURL(new Blob([a], { type: m[1] })), im = new Image(); im.onload = () => r.setProperty(name, `url(${u})`); im.src = u; } catch (e) { /* stays as it is */ }
};
(function () {
  const RT = window.RT, M = new Map(), MAX = 420; let D = 0;
  const make = (s, st, d) => {
    const c = document.createElement('canvas'), g = c.getContext('2d'), px = st.px * d, f = st.font.replace('#', px + 'px'); g.font = f; const pad = Math.ceil(px * (st.lw || 0) + (st.blur || 0) * px * 1.6 + 2), wide = g.measureText(s).width, w = Math.ceil(wide) + pad * 2, h = Math.ceil(px * 1.42) + pad * 2; c.width = w; c.height = h; const y = pad + (st.mid ? h / 2 - pad : px * 1.02); g.font = f; g.textAlign = 'center'; g.textBaseline = st.mid ? 'middle' : 'alphabetic'; g.lineJoin = 'round';
    if (st.blur) { g.shadowColor = st.glow; g.shadowBlur = px * st.blur; } if (st.lw) { g.lineWidth = px * st.lw; g.strokeStyle = st.edge; g.strokeText(s, w / 2, y); } if (st.blur) g.shadowBlur = px * st.blur * 0.45; g.fillStyle = st.fill; g.fillText(s, w / 2, y); let ok = true; try { ok = document.fonts.check(f, s); } catch (e) { /* old browser */ } return { c, a: wide / d, w: w / d, h: h / d, y: y / d, ok, t: performance.now() };
  };
  // words that will be needed later are written ahead, one per frame
  let Q = []; RT.inkSoon = L => { Q = L; }; RT.inkStep = () => { const q = Q.pop(); if (!q || !D) return; const key = q[1].id + q[1].fill + (q[1].glow || '') + q[0]; if (!M.has(key)) M.set(key, make(q[0], q[1], D)); };
  // what is in use stays, what has not been needed for longest goes
  const get = (s, st) => { const d = RT.game && RT.game.dpr || 1; if (d > D) { D = d; M.clear(); } const key = st.id + st.fill + (st.glow || '') + s, now = performance.now(); let q = M.get(key); if (!q || !q.ok && now - q.t > 400) { M.set(key, q = make(s, st, D)); if (M.size > MAX) M.delete(M.keys().next().value); q.u = now; } else if (now - q.u > 1000) { q.u = now; M.delete(key); M.set(key, q); } return q; };
  RT.ink = (g, s, st, x, y, k) => { const q = get(s, st); k = k || 1; g.drawImage(q.c, x - q.w * k / 2, y - q.y * k, q.w * k, q.h * k); return q.w * k; };
  // numbers: figure by figure, so that ten figures are enough for all of them
  RT.inkRun = (g, s, st, x, y, k) => { let w = 0; for (let i = 0; i < s.length; i++) w += get(s[i], st).a; x -= w * k / 2; for (let i = 0; i < s.length; i++) { const q = get(s[i], st), a = q.a * k; g.drawImage(q.c, x + a / 2 - q.w * k / 2, y - q.y * k, q.w * k, q.h * k); x += a; } };
})();
