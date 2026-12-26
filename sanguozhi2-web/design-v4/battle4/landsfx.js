'use strict';
/* ==========================================================================
   What the player is told about the ground (lands.js): its name, one picture of it before the battle with three details and a few words each, the colours of the small map, what lies under the pointer, the names of the places in the goals, the plans and the film.
   The pictures are taken from the battlefield itself, so they always show this very place.
     RT.dress()             after RT.terrain: the texts of the scene follow the ground
     ?scene=field&land=river&seed=5&season=3&snow=1&dry=0.3&trees=0,9,18   any ground on the trial page
   ========================================================================== */
(function () {
  const RT = window.RT, BP = window.BP, L = BP.L, F = RT.FLD, H = RT.Hud.prototype, $ = (q, e) => (e || document).querySelector(q), el = (h, c) => { const d = document.createElement('div'); d.innerHTML = h; const e = d.firstElementChild; if (c) c.append(e); return e; }, SC = RT.SCENES.field, cap = t => t[0].toUpperCase() + t.slice(1);
  const Q = k => BP.query.get(k); if (Q('land') && RT.LANDS[Q('land')]) { RT.scene = 'field'; RT.me = 0; RT.terrain({ k: Q('land'), seed: +(Q('seed') || 1), dry: +(Q('dry') || (Q('land') === 'desert' ? 0.8 : 0)), snow: +(Q('snow') || 0), wet: +(Q('wet') || 1), lake: +(Q('lake') || 0), yurts: +(Q('yurts') || 0), n: +(Q('n') || 3), trees: (Q('trees') || '0,1,2,9').split(',').map(Number) }); }
  if (Q('out')) try { RT.outside = JSON.parse(Q('out')); } catch (e) { /* ?scene=storm&out={"dry":0.8,"trees":[10,19],"hills":2,"water":"river"}: the land round the city */ }

  // ================================================================ names ==
  const IN = { forest: ['in', ''] }, old = { name: SC.name, goals: SC.goals, film: SC.film, said: SC.said, what: SC.what }, land = () => (F.land ? RT.LANDS[F.k] : null);
  RT.landName = () => { const l = land(); return !l ? null : F.land.lake && l.lake ? l.lake : l.name; };
  RT.dress = () => {
    // whoever rides out of his city stands on the right: the camera opens there, and the film begins with the enemy on the left
    const A = SC.home, m = RT.me ? -1 : 1; A.x = -14.5 * m; A.yaw = -0.10 * m; if (!F.land) { Object.assign(SC, old); if (RT.me) SC.film = old.film.map(([t, c], i) => [t, i < 2 ? Object.assign({}, c, { x: -c.x, yaw: -c.yaw }) : c]); return; } const [d, v] = RT.SPOTS[F.k], on = (IN[F.k] || ['on'])[0], D = F.places[0], V = F.places[1]; Object.assign(A, { x: -11 * m, z: -0.4, yaw: -0.12 * m, pit: 0.74, d: 21.5 * (RT.big && RT.byId ? 1.25 : 1) });      // far enough into the field that one sees at once what ground it is
    SC.name = RT.landName(); SC.goals = old.goals.map((g, i) => (i === 0 ? Object.assign({}, g, { name: [`The drum ${on} ${d[0]}`, `${d[1]}战鼓`] }) : i === 1 ? Object.assign({}, g, { name: [cap(v[0]), v[1]] }) : g));
    SC.film = [[0, { x: 18 * m, z: 0, yaw: -0.95 * m, pit: 0.34, d: 12 }], [1.7, { x: 14 * m, z: 0, yaw: -0.85 * m, pit: 0.40, d: 13 }], [3.0, { x: D.x + 0.5 * m, z: D.z + 0.4, yaw: -0.45 * m, pit: 0.40, d: 12 }], [4.4, { x: V.x, z: V.z - (V.z > 0 ? 1.6 : -0.6), yaw: -0.05, pit: 0.50, d: 13 }], [6.4, A]];
    SC.said = [[0.15, ['The enemy stands ready', '敌军列阵以待']], [2.3, [`Take the drum ${on} ${d[0]}`, `夺取${d[1]}战鼓`]], [4.0, [`and ${v[0]}`, `并占据${v[1]}`]]]; SC.what = [`Beat the enemy army. ${cap(d[0])}, ${v[0]} and the ground itself decide who does it.`, `击溃敌军。${d[1]}、${v[1]}与地形决定胜负。`];
  };
  // the battle plans, in the words of this ground; no ambush where nobody can hide
  RT.plansHere = P => { if (!F.land) return P; const [d, v] = RT.SPOTS[F.k], short = d[0].replace(/^the (great )?/, ''), reeds = F.k === 'shore'; return P.filter(p => p.n !== 3 || F.traps.length).map(p => (p.n === 1 ? Object.assign({}, p, { name: [cap(short), F.k === 'fields' ? '夺坡' : '夺鼓'], what: [`First ${d[0]} with the drum, then down on the enemy`, `先夺${d[1]}战鼓，再居高而下`] }) : p.n === 4 ? Object.assign({}, p, { what: [`Hold ${v[0]}: volunteers fill the ranks again and again`, `据守${v[1]}，乡民源源补充兵力`] }) : p.n === 3 && reeds ? Object.assign({}, p, { what: ['Some hide in the reeds, the others draw the enemy past them', '伏兵于芦苇，诱敌经过而击之'] }) : p)); };

  // ================================================================ under the pointer ==
  const HIDE = 'Men on foot who stand here are hidden, and strike much harder when they break out. ', TIP = {
    1: [['Wood', '树林'], [HIDE + 'Riders are slow here and strike weakly', '步卒立于林中可隐蔽，突袭时伤害大增；骑兵迟缓而无力']], 2: [['High ground', '高处'], ['From above blows hit harder. Too steep for riders to charge well', '居高临下，攻势更猛；坡陡，骑兵冲锋无力']], 3: [['Shallow water', '浅水'], ['Whoever wades is slow and is hit harder', '涉水者行动迟缓，更易受创']],
    5: [['Soft sand', '软沙'], ['Slow going, worst for riders', '行动迟缓，骑兵尤甚']], 6: [['Reeds', '芦苇'], [HIDE + 'Riders are slow here and strike weakly', '步卒立于其中可隐蔽，突袭时伤害大增；骑兵迟缓而无力']], 7: [['Mud', '泥地'], ['Slow going, worst for riders', '行动迟缓，骑兵尤甚']], 8: [['Open ground', '旷野'], ['Riders are faster here and charge harder', '骑兵在此更快，冲锋更猛']]
  }, DEEP = [['Deep water', '深水'], ['Nobody gets through. Arrows fly across', '人马不能通过，箭矢可越']], ROCK = [['Rock', '山岩'], ['No way over it', '无路可越']], PADDY = [['Paddy', '水田'], TIP[7][1]];
  RT.soilTip = (x, z, k) => (F.crag && F.crag(x, z) > 0.6 ? ROCK : k === 3 && F.wet(x, z) > 0.55 ? DEEP : k === 7 && F.k === 'fields' ? PADDY : k === 2 && F.rise(x, z) < 0.35 ? null : TIP[k] || null);

  // ================================================================ the small map ==
  const MAP = { 0: [118, 146, 88], 1: [62, 98, 58], 2: [118, 146, 88], 3: [84, 140, 160], 5: [214, 184, 128], 6: [150, 156, 92], 7: [122, 112, 82], 8: [138, 158, 92] };
  // the small map wears the colours of the season and of the country: the tones of grass and leaves, round a besieged city as well
  const WEAR = [[1, 1, 1], [0.94, 1.0, 0.90], [1.40, 1.04, 0.80], [1.20, 1.0, 1.06]], when = () => (RT.place ? RT.place.season : +(BP.query.get('season') || 0)) | 0, worn = c => c.map((v, i) => v * WEAR[when() & 3][i]), blend = (c, t, a) => c.map((v, i) => v + (t[i] - v) * a), ink = (c, n) => `rgb(${c.map(v => Math.max(0, Math.min(255, v + n)) | 0)})`;
  RT.outTint = (x, z, h, n, tree, inn, house) => { const q = RT.outside || {}, snow = q.snow > 0.05 || !RT.outside && when() === 3; if (inn) return ink(house ? blend([125, 106, 85], [214, 220, 230], snow ? 0.5 : 0) : blend([205, 184, 146], [226, 232, 240], snow ? 0.6 : 0), 0); if (h < -0.08) return ink(h < -0.5 ? [58, 106, 134] : [104, 156, 168], n); let c = tree ? worn([76, 112, 69]) : worn([116, 146, 88]); if (!tree) c = blend(c, [204, 172, 118], Math.min(1, (q.dry || 0) * 1.3)); if (snow) c = blend(c, [226, 232, 240], tree ? 0.45 : 0.8); return ink(c, n + (tree ? 0 : h * 22)); };
  RT.mapTint = (x, z, k, e, n) => { let c = MAP[k] || MAP[0]; if (k !== 3 && k !== 4 && k !== 5 && k !== 7) c = worn(c); const q = F.land, w = F.wet(x, z), dry = Math.min(1, (q.dry || 0) * 1.3); if (k === 3) c = w > 0.55 ? [52, 98, 128] : [104, 156, 168]; else if (F.crag && F.crag(x, z) > 0.6) c = [128, 122, 114]; else { if (k !== 1 && k !== 5 && dry > 0) c = c.map((v, i) => v + ([204, 172, 118][i] - v) * dry); if (F.coast && F.sands && k !== 6) { const s = F.sands(x, z) * 0.8; c = c.map((v, i) => v + ([212, 190, 140][i] - v) * s); } if (q.snow > 0.05) c = c.map((v, i) => v + ([226, 232, 240][i] - v) * (k === 1 ? 0.45 : 0.8)); } const h = e * 16; if (F.crag && F.crag(x, z) > 0.6) n = Math.max(-34, Math.min(34, n * 0.35)); return `rgb(${c.map(v => Math.max(0, Math.min(255, v + n + h)) | 0)})`; };

  // ================================================================ one picture before the battle ==
  // from a view of the battlefield straight into a small canvas; the picture on the screen is put back at once
  const snap = (G, w, h, cam) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const keep = Object.assign({}, G.c), kg = Object.assign({}, G.g); try { Object.assign(G.c, cam); Object.assign(G.g, cam); G.tick(0.0001); const s = G.R.domElement, k = Math.min(s.width / w, s.height / h); c.getContext('2d').drawImage(s, (s.width - w * k) / 2, (s.height - h * k) / 2, w * k, h * k, 0, 0, w, h); } catch (e) { /* no picture, then only the words */ } Object.assign(G.c, keep); Object.assign(G.g, kg); return c; };
  RT.landCard = G => {
    const l = land(); if (!l) return null; const T = l.tell.map(t => (F.k === 'fields' && t[0] === 'mud' && !F.land.wet ? RT.LANDS.fields.dry : t)), box = el(`<div class="ground"><figure class="wide"><figcaption>${L(...RT.landName())}</figcaption></figure><div class="three">${T.map(t => `<figure><span><b>${L(...t[1])}</b></span><em>${L(...t[2])}</em></figure>`).join('')}</div></div>`);
    const A = innerWidth / innerHeight, all = snap(G, 1100, 330, { x: 0, z: 0.6, yaw: 0, pit: 0.62, d: Math.min(58, 40 * Math.max(1, 1.78 / A)) }); $('.wide', box).prepend(all); box.querySelectorAll('.three span').forEach((s, i) => { const q = F.look[T[i][0]] || [0, 0, 12]; s.append(snap(G, 420, 170, { x: q[0], z: q[1], yaw: i % 2 ? -0.35 : 0.3, pit: 0.62, d: q[2] * 1.15 })); s.prepend(s.lastChild); }); return box;
  };
  const menu = H.menu; H.menu = function (first) { menu.call(this, first); if (!first || RT.scene !== 'field' || !F.land || !this.G.L || !this.G.L.land) return; const s = $('#screen'), at = $('.versus', s) || $('.scs', s) || $('h1', s), c = RT.landCard(this.G); if (c && at) { at.after(c); const q = s.firstElementChild, w = $('.wide', c); q.classList.add('full', 'withground'); requestAnimationFrame(() => { const o = q.scrollHeight - q.clientHeight; if (o > 0) w.style.height = Math.max(innerHeight < 480 ? 60 : 90, w.clientHeight - o - 2) + 'px'; }); } };
  RT.dress();
})();
