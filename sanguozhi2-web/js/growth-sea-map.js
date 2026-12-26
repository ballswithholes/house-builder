'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 大地图上的船、海寇与贼巢（SG.SeaMap；规则在 js/growth-sea.js）
     在路上的商船沿着自己的航线走：月份到了多少，船就到了哪里；一个月里慢慢地挪，月末也不跳。
     贼巢画在它的岛上，几艘黑帆船在近海转：声势几级就有几艘。被围住的船停在那里，黑帆绕着它转。
     画：art/land/sea.js（tools/sea-art.py）。画法与行旅、云鸟同一种（paint-map.js 的 lifeMesh），平面与立体的地图共用。
   SG.SeaMap.load()            画（与地图一起备好）      .H  图集的高
     .frame(o) → [[x, 高, y, 宽, 画, 透明, 朝向, 脚, 深浅]]    paint-map.js 每帧来取
     .update(dt, rig, 指针, 城)  名牌与小卡                 .tap(x, y) → 点中了贼巢或自己的船吗
     .img(画, 宽) → HTML 小图（窗口里用；还没备好就先空着）    .ship(城, 船) → 画的名字
   ========================================================================== */
(function () {
  const SG = window.SG, Sea = SG && SG.Sea, Gr = SG && SG.Growth; if (!Sea || typeof document === 'undefined') return;
  const G = () => SG.G, T = SG.Trade, on = () => !!(G() && Gr.on()), clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); }, mix = (a, b, t) => a + (b - a) * t;
  const LOOK = { donglai: 'east', yuzhou: 'east', yongdong: 'east', haixia: 'east', zhanghai: 'south', lestai: 'south', malacca: 'south', nitrias: 'south', hormuz: 'south', arabia: 'south', coracesium: 'med', crete: 'med', rif: 'med', yilou: 'north', kamara: 'north', chauci: 'north' };
  const FLEET = { roman: 1, moor: 1, sarmatian: 1, arab: 2, persia: 2, india: 2, kushan: 2, tarim: 2, africa: 2, seasia: 3, celt: 4, german: 4 };
  let at = null, tex = null, wait = null, urls = null;
  const load = () => wait || (wait = (async () => { await SG.Land.file('sea'); at = SG.Land.store['sea-at']; tex = await SG.Land.picture('sea', { alpha: true }); return tex; })().catch(e => { wait = null; console.warn('sea: ' + (e && e.message)); return null; }));
  const ship = (c, k) => { const i = FLEET[c ? Gr.info(c).culture : 'han'] || 0; return k ? 'ship' + i : i < 2 ? 'swift' + i : 'ship' + i; }, look = k => LOOK[k] || 'east', haven = (k, quiet) => (quiet ? 'ruin' : 'haven-' + look(k));

  // ---------------------------------------------------------------- 窗口里用的小图 --
  function cut() { return urls || (urls = (async () => { await SG.Land.file('sea'); at = SG.Land.store['sea-at']; const bm = await SG.Land.bitmap('sea'), out = {}; for (const k in at) { const r = at[k], c = document.createElement('canvas'); c.width = r[2]; c.height = r[3]; c.getContext('2d').drawImage(bm, -r[0], -r[1]); out[k] = c; } if (bm.close) bm.close(); return out; })()); }
  let src = null;
  function fill(root) { if (src) for (const e of (root || document).querySelectorAll('img[data-sea]')) { e.src = src[e.dataset.sea]; e.removeAttribute('data-sea'); } }
  function img(k, w, cls) { const a = ' class="gr-sea-i' + (cls ? ' ' + cls : '') + '" alt="" draggable="false" style="width:' + w + 'px"'; if (src) return '<img src="' + src[k] + '"' + a + '>'; cut().then(o => { if (!src) { src = {}; for (const n in o) src[n] = o[n].toDataURL('image/webp', .9); } fill(); }).catch(() => {}); return '<img data-sea="' + k + '"' + a + '>'; }

  // ---------------------------------------------------------------- 船在哪里 --
  let S = null;   // 这一局的画面状态
  function state(o) {
    const g = G(); if (S && S.g === g && S.map === o.map) return S; S = { g, map: o.map, pos: new Map(), month: -1, t0: o.t, loops: {}, now: o.t, tags: new Map() };
    const L = o.map.land, wet = (x, y) => L.waterDist(x, y) < -.55; let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const k of Sea.havens()) { const h = Sea.haven(k), l = S.loops[k] = []; for (let i = 0; i < 260 && l.length < 5; i++) { const a = rnd() * 6.283, r = 3.2 + rnd() * 6, x = h.x + Math.cos(a) * r, y = h.y + Math.sin(a) * r * .8, A = 1.1 + rnd() * 1.9, B = .7 + rnd() * 1.1; let ok = l.every(q => Math.hypot(q[0] - x, q[1] - y) > 2.4); for (let j = 0; j < 10 && ok; j++) ok = wet(x + Math.cos(j * .628) * A, y + Math.sin(j * .628) * B); if (ok) l.push([x, y, A, B, (.16 + rnd() * .12) * (rnd() < .5 ? 1 : -1), rnd() * 6.28]); } }
    return S;
  }
  const line = v => { const r = Sea.route(v.a, v.b); if (!r) return null; if (!r.pts) { r.pts = r.line(); r.acc = [0]; for (let i = 1; i < r.pts.length; i++) r.acc.push(r.acc[i - 1] + Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1])); r.all = r.acc[r.acc.length - 1]; } return r; };
  function spotOf(r, d) { const A = r.acc, P = r.pts; d = clamp(d, 0, r.all); let a = 1, b = A.length - 1; while (a < b) { const m = (a + b) >> 1; if (A[m] < d) a = m + 1; else b = m; } const f = (d - A[a - 1]) / (A[a] - A[a - 1] || 1), p = P[a - 1], q = P[a]; return [mix(p[0], q[0], f), mix(p[1], q[1], f), q[0] - p[0], q[1] - p[1]]; }
  const nearest = (r, h) => { let e = 1e9, d = r.all / 2; r.pts.forEach((p, i) => { const q = Math.hypot(p[0] - h.x, p[1] - h.y); if (q < e) { e = q; d = r.acc[i]; } }); return clamp(d, r.all * .12, r.all * .88); };

  // 这条船眼下该在哪一点：被围住的在离贼巢最近的水面上
  const goal = (v, r, u) => { const h = v.hit && Sea.haven(v.hit.h), d = h ? nearest(r, h) : 0; return h ? (v.out ? d : 2 * r.all - d) : (v.out ? 0 : r.all) + u * r.all; };
  // 追上该在的地方：起步与收步都是慢慢来的（临界阻尼，一秒至多 25 格），月末目标一跳，船也不跳
  const glide = (q, go, dt, time) => { const w = 2 / time, x = w * dt, e = 1 / (1 + x + .48 * x * x + .235 * x * x * x), c = clamp(q.d - go, -25 * time, 25 * time), to = q.d - c, k = ((q.v || 0) + w * c) * dt; q.v = ((q.v || 0) - w * k) * e; q.d = to + (c + k) * e; };
  // 遇袭的场面：船已在近旁，最后一小段驶进埋伏
  const near = v => { const r = line(v), q = S && S.pos.get(v.id); if (!r || !q) return; const d = goal(v, r, 1), e = d - q.d; if (Math.abs(e) > 2.5) q.d = d - Math.sign(e) * 2.5; };
  const where = v => { const r = line(v); if (!r) return null; const d = goal(v, r, clamp((v.mon - v.left + .3) / v.mon, 0, 1)); return spotOf(r, d > r.all ? 2 * r.all - d : d); };
  let brawl = null, gone = [];   // 正在厮杀的船 · 散去的海寇
  const clash = id => { brawl = { id, t: S ? S.now : 0 }; }, away = (r, p) => { brawl = null; if (S && p) gone.push({ x: p[0], y: p[1], lk: look(r.h), n: Math.min(3, 1 + (r.n >> 1)), t: S.now, hard: r.id === 'fight' }); };
  const list = []; let ships = [];
  // 走水路的军队（js/march-map.js）：几个人一条大船
  function fleet(o) { const px = innerHeight / (.611 * o.D), w = Math.max(2.3, 24 / px); for (const [x, y, u, v, al, i] of o.boats) { const f = o.dir(u, v), a = al * .98; for (const [z, k, h, an, bias, back, al1] of [[y - w * .02, 'wake', .01, .42, .001, .02, a * .6], [y, i % 10 ? 'swift0' : 'ship0', .03 + Math.sin(o.t * 1.4 + i) * .035, .05, .002, 0, a]]) { const l = [x, h, z, w * (k === 'wake' ? 1.12 : 1), at[k], al1, f, an, bias]; l.back = back; if (al1 > .01) list.push(l); } } }
  function frame(o) {
    list.length = 0; ships = []; if (!at) return list; if (o.boats && o.boats.length) fleet(o); if (!on() || !Sea.any()) return list; const s = state(o), g = G(), me = g.player, t = o.t, D = o.D, px = innerHeight / (.611 * D), dt = clamp(t - s.now, 0, .1); s.now = t;
    if (s.month !== g.monthIndex) { s.month = g.monthIndex; s.t0 = t; }
    const put = (x, y, z, w, n, al, f, an, bias, back) => { al *= o.fog(x, z, w * 2.4); if (al > .01 && o.on(x, z, w)) { const l = [x, y, z, w, at[n], al, f, an, bias]; l.back = back || 0; list.push(l); } };
    const size = (w, min) => Math.max(w, min / px), far = 1 - smooth(260, 420, D) * .5, crawl = 1 - Math.exp(-(t - s.t0) / 45);
    // 贼巢与近海的黑帆
    for (const k of Sea.havens()) {
      const h = Sea.haven(k); if (!h) continue; const w = size(h.n ? 4.6 + .28 * h.n : 4.2, h.n ? 44 : 30), pic = haven(k, !h.n); put(h.x, .05, h.y - w * .13, w, pic, 1, 1, .02, .004);
      if (h.n) { const lk = look(k), n = h.n, W = size(1.55, 17); s.loops[k].slice(0, n).forEach((q, i) => { const a = t * q[4] + q[5], x = q[0] + Math.cos(a) * q[2], y = q[1] + Math.sin(a) * q[3]; boat(x, y, W, i % 2 && (lk === 'east' || lk === 'south') ? 'pir-boat' : 'pir-' + lk, .95 * far, o.dir(-Math.sin(a) * q[2] * q[4], Math.cos(a) * q[3] * q[4]), i * 1.7); }); }
      else for (let i = 0; i < 2; i++) { const f = (t * .08 + i * .5) % 1; put(h.x + f * 1.2 - .3, .3 + f * 2.2, h.y, w * (.2 + f * .4), 'puff', Math.sin(f * 3.14) * .34, 1, .3, .006); }
    }
    function boat(x, y, w, n, al, f, p) { put(x, .01, y - w * .02, w * 1.12, 'wake', al * (.5 + .1 * Math.sin(t * 1.3 + p)), f, .42, .001, .02); put(x, .03 + Math.sin(t * 1.4 + p) * .035, y, w, n, al, f, .05, .002); }
    // 商船
    const seen = new Set();
    for (const v of g.growth.van || []) {
      if (!v.w) continue; const r = line(v); if (!r) continue; seen.add(v.id); const mine = v.f === me, go = goal(v, r, clamp((v.mon - v.left + crawl * .94) / v.mon, 0, 1));
      let q = s.pos.get(v.id); if (!q) s.pos.set(v.id, q = { d: go, a: 0 }); glide(q, go, dt, v.hit && busy() ? .7 : 1.7); q.a = Math.min(1, q.a + dt * 1.6); const back = q.d > r.all, d = back ? 2 * r.all - q.d : q.d, p = spotOf(r, d), sg = back ? -1 : 1, W0 = size(v.sk ? 2.15 : 1.6, mine ? 30 : 17), e0 = spotOf(r, d - 2 - W0), e1 = spotOf(r, d + 2 + W0); p[2] = e1[0] - e0[0]; p[3] = e1[1] - e0[1]; const f = o.dir(p[2] * sg, p[3] * sg);
      if (q.f === undefined) q.f = f; else if (q.f !== f) { q.w = (q.w || 0) + dt; if (q.w > .5) { q.f = f; q.w = 0; } } else q.w = 0;   // 航向稍稍摆动时不来回翻面
      const w = W0, hl = 4 + 2 * W0, off = ((v.id * 7) % 5 - 2) * .2 * w * Math.min(1, d / 6, (r.all - d) / 6); p[0] -= p[3] / hl * off; p[1] += p[2] / hl * off; const al = q.a * Math.min(1, d / 1.4 + .15, (r.all - d) / 1.4 + .15) * (mine ? 1 : .92 * far); boat(p[0], p[1], w, ship(T.at(v.a), v.sk), al, q.f, v.id * 2.1);
      if (mine) ships.push({ v, x: p[0], y: p[1], w });
      if (v.hit) { const lk = look(v.hit.h), n = Math.min(3, 1 + (v.hit.n >> 1)), hot = brawl && brawl.id === v.id ? smooth(0, .8, t - brawl.t) : 0; for (let i = 0; i < n; i++) { const a = t * .34 + i * 6.283 / n + .6, R = w * (1.4 - .6 * hot) + Math.sin(t * 9 + i * 2) * .05 * w * hot; boat(p[0] + Math.cos(a) * R, p[1] + Math.sin(a) * R * .66, w * .8, 'pir-' + lk, al, o.dir(-Math.sin(a), Math.cos(a)), i * 2 + 1); if (hot) puffs(p[0] + Math.cos(a) * R * .6, p[1] + Math.sin(a) * R * .4, w, hot, i); } }
    }
    function puffs(x, y, w, al, i) { for (let j = 0; j < 2; j++) { const f = (t * 1.1 + i * .37 + j * .5) % 1; put(x + (j - .5) * w * .3, .2 + f * w * .6, y, w * (.35 + f * .55), 'puff', Math.sin(f * 3.14) * .75 * al, j ? 1 : -1, .3, .008, -.5); } }
    gone = gone.filter(q => t - q.t < 5); for (const q of gone) { const f = (t - q.t) / 5; for (let i = 0; i < q.n; i++) { const a = i * 6.283 / q.n + .9, R = 1.9 + f * 5; boat(q.x + Math.cos(a) * R, q.y + Math.sin(a) * R * .62, 1.7, 'pir-' + q.lk, 1 - smooth(.35, 1, f), o.dir(Math.cos(a), Math.sin(a)), i); } if (q.hard) puffs(q.x, q.y, 2.2, 1 - smooth(0, .6, f), 1); }
    for (const id of s.pos.keys()) if (!seen.has(id)) s.pos.delete(id); return list;
  }

  // ---------------------------------------------------------------- 名牌与小卡 --
  const _p = typeof THREE !== 'undefined' ? new THREE.Vector3() : null; let layer = null, card = null, held = '', hov = null;
  const drop = () => { if (layer) { layer.remove(); layer = null; if (S) S.tags.clear(); } if (card) { card.remove(); card = null; held = ''; } hov = null; };
  const scr = (x, y, h) => { _p.set(x, h || 0, -y); return SG.Gfx.worldToScreen(_p); }, hud = () => SG.Shell && SG.Shell.hud, unit = rig => innerHeight / (.611 * rig.distance), busy = () => SG.UI.anyModal && SG.UI.anyModal();
  function pick(x, y) {
    const rig = SG.Game && SG.Game.rig; if (!on() || !S || !at || !rig || !SG.PaintMap || !SG.PaintMap.active) return null; const u = unit(rig); let e = null, low = 1;
    for (const s of ships) { const p = scr(s.x, s.y, s.w * .35), R = Math.max(18, s.w * u * .5), d = Math.hypot(x - p.x, y - p.y) / R; if (d < low) { low = d; e = { ship: s.v, x: p.x, y: p.y, w: R, s }; } }
    for (const k of Sea.havens()) { const h = Sea.haven(k), w = Math.max(h.n ? 4.6 + .28 * h.n : 4.2, (h.n ? 44 : 30) / u) * u, p = scr(h.x, h.y); p.y -= w * .22; const d = Math.hypot((x - p.x) / Math.max(20, w * .5), (y - p.y) / Math.max(18, w * .4)); if (d < low) { low = d; e = { haven: k, x: p.x, y: p.y, w: w * .5 }; } }
    return e;
  }
  const esc = SG.UI.esc || (s => String(s)), ic = (id, n) => SG.GrowthUI.ic(id, n);
  function face(e) {   // 小卡：贼巢 / 自己的船
    if (e.haven) {
      const h = Sea.haven(e.haven), paid = Sea.paid(G().player, e.haven), n = Sea.threat(G().player, e.haven).length, lk = look(e.haven);
      return '<div class="gr-hav-p">' + img(haven(e.haven, !h.n), 230) + '</div><b class="sg-cc-n">' + h.name + '</b>' + (h.chief ? '<em class="gr-hav-c">' + h.chief + '</em>' : '') + (h.n ? '<div class="gr-hav-n" aria-label="声势">' + img('pir-' + lk, 34).repeat(h.n) + '</div>' : '<small class="ok">已平定 · 还有 ' + h.quiet + ' 个月</small>') + '<p>' + h.say + '</p>' + (paid ? '<small class="ok">已交买路钱 · 还有 ' + paid + ' 个月</small>' : n ? '<small class="bad">我方有 ' + n + ' 条船要从这里过</small>' : '');
    }
    const v = e.ship, c = Sea.cargo(v), a = T.at(v.out ? v.a : v.b), b = T.at(v.out ? v.b : v.a), x = G().generals[v.o], P = 1 - Sea.danger(v);
    return '<div class="gr-hav-p is-ship">' + img(ship(T.at(v.a), v.sk), 120) + '</div><b class="sg-cc-n">' + esc(a.name) + '<i class="gr-arrow"></i>' + esc(b.name) + '</b><div class="gr-hav-r"><span>' + ic(SG.GrowthUI.KI[c.k], 30) + '<b class="sg-num">' + Math.round(c.q) + '</b></span><span>' + ic('gold', 26) + '<b class="sg-num">' + SG.GrowthUI.n0(c.gold) + '</b></span><span>' + ic('month', 24) + '<b class="sg-num">' + v.left + '</b></span>' + (P < 1 ? '<span class="bad">' + img('pir-east', 26) + '<b class="sg-num">' + Math.round((1 - P) * 100) + '%</b></span>' : '') + '</div>' + (x ? '<small>' + esc(x.name) + '</small>' : '') + (v.hit ? '<small class="bad">被海寇围住了</small>' : '');
  }
  function show(e) {
    const H = hud(); if (!e || !H || !H.isConnected || busy()) { if (card) card.classList.remove('is-on'); held = ''; return; } if (!card) { card = document.createElement('div'); card.className = 'sg-cc gr-hav'; } if (card.parentNode !== H) H.appendChild(card);
    const k = e.haven ? 'h' + e.haven + Sea.level(e.haven) : 'v' + e.ship.id + (e.ship.hit ? 'x' : ''); if (held !== k) { held = k; card.innerHTML = face(e); card.classList.toggle('is-bad', !!e.haven && Sea.level(e.haven) > 0); } card.classList.add('is-on');
    const W = card.offsetWidth, h = card.offsetHeight, g = Math.max(18, e.w) + 14, x = e.x + g + W < innerWidth - 8 ? e.x + g : e.x - g - W, y = clamp(e.y - h / 2, 86, Math.max(86, innerHeight - h - 8)); card.style.transform = 'translate(' + Math.round(clamp(x, 8, innerWidth - W - 8)) + 'px,' + Math.round(y) + 'px)';
  }
  function names(rig) {
    const H = hud(); if (!H || !S) return; if (!layer) { layer = document.createElement('div'); layer.className = 'sg-isle-names gr-sea-names'; S.tags.clear(); } if (layer.parentNode !== H) H.insertBefore(layer, H.firstChild);
    const u = unit(rig), D = rig.distance, live = new Set(), tag = (id, x, y, a, html, cls) => { live.add(id); let e = S.tags.get(id); if (!e) { e = { el: document.createElement('span'), k: '', h: '' }; layer.appendChild(e.el); S.tags.set(id, e); } if (e.h !== html) { e.h = html; e.el.innerHTML = html; e.el.className = cls; } const v = a > .03 && x > -80 && x < innerWidth + 80 && y > -60 && y < innerHeight + 60, k = v ? Math.round(x) + ',' + Math.round(y) + ',' + a.toFixed(2) : ''; if (k === e.k) return; e.k = k; e.el.style.display = v ? 'block' : 'none'; if (v) { e.el.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px) translate(-50%,0)'; e.el.style.opacity = a; } };
    const a1 = 1 - smooth(200, 330, D); for (const k of Sea.havens()) { const h = Sea.haven(k), p = scr(h.x, h.y), w = Math.max(h.n ? 4.6 + .28 * h.n : 4.2, (h.n ? 44 : 30) / u) * u; tag('h' + k, p.x, p.y + w * .13, a1 * (h.n ? 1 : .7), h.name, h.n ? 'is-pir' : 'is-calm'); }
    const a2 = 1 - smooth(170, 300, D); for (const s of ships) { const c = s.v.out ? s.v.k : T.good(T.at(s.v.b)).k, p = scr(s.x, s.y), h = s.w * u * 1.12; tag('v' + s.v.id, p.x, p.y - h - 30, s.v.hit ? 1 : a2, s.v.hit ? '<i class="gr-sea-sos">' + ic('attack', 34) + '</i>' : ic(SG.GrowthUI.KI[c], 28), 'is-ship'); }
    for (const [id, e] of S.tags) if (!live.has(id)) { e.el.remove(); S.tags.delete(id); }
  }
  function update(dt, rig, ptr, city) {
    if (!on() || !at || !S || !Sea.any()) { if (layer || card) drop(); return; }
    const p = ptr && ptr.on && city < 0 && !rig._dragging && rig.inputEnabled !== false ? pick(ptr.x, ptr.y) : null; if (!!p !== !!hov) SG.Gfx.renderer.domElement.style.cursor = p || city >= 0 ? 'pointer' : ''; hov = p; names(rig); show(p);
  }
  function tap(x, y) { const e = pick(x, y); if (!e) return false; SG.UI.sfx && SG.UI.sfx('ui-press-paper'); show(null); if (e.ship && e.ship.hit && SG.SeaUI) SG.SeaUI.raid(e.ship); else SG.GrowthScreen.open('trade', e.haven ? { hv: e.haven } : { tr: null, rum: -1, hv: null }); return true; }
  SG.SeaMap = { live: () => on() && Sea.any(), load, get tex() { return tex; }, frame, update, tap, pick, drop, img, cut, ship, haven, look, where, near, clash, away, H: 840, get ready() { return !!tex; }, get ships() { return ships; } };
})();
