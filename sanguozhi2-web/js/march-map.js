'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 大地图上行军的人马（SG.MarchMap）
     规则一点不变：队伍照旧当月就到。这里只管让人看见——
     出征、来犯、移驻、输送：主将骑马打着君主的旗走在前头，各将带着自己的兵（枪、盾、弓、骑照他真正的兵种），冲车与粮车殿后；人越多队伍越长。
     诸侯之间的仗：月末算完，月初在地图上走一遍；城头的旗等得胜的一方进了城才换。
     平日：兵多的城派小队在大路上来回巡逻。指着哪支队伍，就出一张小名片。
   画：art/land/march.js（兵与车）、march-g.js（将），design-v4/march 照下来的；衣甲旗鞍按势力染色。走的是 paint-map.js 的大路与航线。
   SG.MarchMap.go({ path:[城号…], gens, kind:'attack'|'move'|'van', s, f }) → Promise    出征：等它走到城下（点一下快进）；移驻、输送：自己走，不等
     .after(s)          打完了：胜的进城，败的回头      .stand(s) 还停在城下吗
     .watch(fn)         fn 里诸侯的攻城、调动、输送都记下来       .play()  月初：把记下的走一遍     .clear()  都撤了
     .ownerOf(城)       城头该挂谁的旗                 .frame(o) .update(dt, rig, 指针, 城) .drop()   paint-map.js 每帧来叫
     .column(gens, o) .route(land, 路) .bodyOf(将) .kindOf(将)    不碰画面的部分（tests/march.js）
   ========================================================================== */
(function () {
  const SG = window.SG; if (!SG) return;
  const G = () => SG.G, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); }, mix = (a, b, t) => a + (b - a) * t, PI = Math.PI;
  const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };

  // ---------------------------------------------------------------- 谁骑什么马、带什么兵 --
  const OWN = 'guanyu zhangfei zhaoyun machao huangzhong liubei zhugeliang caocao xiahoudun zhangliao simayi dianwei lubu'.split(' ');
  const AS = { weiyan: 'zhangliao', jiangwei: 'zhaoyun', madai: 'machao', guanping: 'zhaoyun', zhoucang: 'dianwei', yanyan: 'huangzhong', wangping: 'caocao', pangtong: 'simayi', xushu: 'liubei', fazheng: 'simayi', huojun: 'xiahoudun', shamoke: 'dianwei', wuyi: 'zhangfei', sunquan: 'caocao', severus: 'xiahoudun', ardashir: 'zhangliao', gogukcheon: 'xiahoudun', yamatotakeru: 'lubu', karikala: 'machao', fionn: 'machao', kebineng: 'zhangliao', huvishka: 'caocao', fanshiman: 'lubu', gadarat: 'zhangliao', amgoka: 'simayi', sakara: 'machao', eulpaso: 'liubei' };   // 战场上借谁的身形（legion.js）
  const kindOf = x => { let t = ''; try { t = SG.BattleRT && SG.BattleRT.troopOf ? SG.BattleRT.troopOf(x) : ''; } catch (e) { /* 没有兵种 */ } return /^(horse|spear|shield|bow)$/.test(t) ? t : x.war >= 75 ? 'horse' : 'spear'; };
  function bodyOf(x) {
    const w = SG.PaintChar && SG.PaintChar.WHO ? SG.PaintChar.WHO[x.name] : ''; if (w) { if (OWN.includes(w)) return w; if (AS[w]) return AS[w]; }
    let b = 'caocao'; try { b = SG.RTK.calling({ zh: x.name, war: x.war | 0, intel: x.intel | 0, sex: x.sex === 'f' || x.female ? 'f' : 'm', troop: kindOf(x) }).body; } catch (e) { /* 没有战场的表 */ } return OWN.includes(b) ? b : 'zhangliao';
  }
  // 一支队伍：[{ k 画, b 在队头后面多远, l 偏左偏右, r 第几个将的人 }]。主将在前，各将领着自己的兵，车在后
  function column(gens, o) {
    o = o || {}; const men = gens.reduce((a, x) => a + (x.troops | 0), 0), n = o.n || clamp(Math.round(men / 600), gens.length ? 3 : 0, 30), w = n > 13 ? 3 : 2, U = []; let b = 0, k = 0;
    const at = (kind, back, l, r, big) => U.push({ k: kind, b: back, l, r, big: big || 0, p: hash(kind + k++) });
    gens.forEach((x, i) => {
      const lead = i < 6, kind = kindOf(x); let left = Math.max(lead ? 1 : 0, Math.round(n * (x.troops | 0) / Math.max(1, men))); if (o.lone) left = 0;
      if (lead) { if (i) b += .35; at(bodyOf(x), b, i ? (i & 1 ? .16 : -.16) : 0, i, 1); b += kind === 'horse' ? 1.5 : 1.3; }
      const gap = kind === 'horse' ? 1.3 : .74, side = kind === 'horse' ? .5 : .42;
      while (left > 0) { const m = Math.min(w, left); for (let j = 0; j < m; j++) at(kind, b + hash(i + 'b' + b + j) * .16, (j - (m - 1) / 2) * side * (1 + .12 * hash('l' + b + j)), i); left -= m; b += gap; }
    });
    for (let i = 0; i < (o.ram || 0); i++) { b += 1.1; at('ram', b, 0, -1); b += 1.5; }
    for (let i = 0; i < (o.carts || 0); i++) { b += 1.2; at('cart', b, 0, -1); b += 1.2; if (o.guard) { at('spear', b, -.2, -1); at('spear', b + .1, .24, -1); b += .8; } }
    return { U, long: b, men };
  }
  // 一段一段的大路或航线接成一条：{ P 点, S 这一段是不是水路, D 里程, all }
  function route(land, ids, xy) {
    const P = [], S = [];
    for (let i = 1; i < ids.length; i++) {
      const a = ids[i - 1], b = ids[i], key = Math.min(a, b) + '-' + Math.max(a, b), lane = land.lanes && land.lanes[key], road = land.roads && land.roads[key]; let L = lane || road; L = L && L.length > 1 ? L.map(p => [p[0], p[1]]) : [xy(a), xy(b)];
      const A = xy(a), d0 = Math.hypot(L[0][0] - A[0], L[0][1] - A[1]), d1 = Math.hypot(L[L.length - 1][0] - A[0], L[L.length - 1][1] - A[1]); if (d1 < d0) L.reverse();
      L.forEach((p, j) => { if (P.length && !j && Math.hypot(P[P.length - 1][0] - p[0], P[P.length - 1][1] - p[1]) < .02) return; if (P.length) S.push(!!lane && j > 0); P.push(p); });
    }
    const D = [0]; for (let i = 1; i < P.length; i++) D.push(D[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); return { P, S, D, all: D[D.length - 1] };
  }
  const _s = [0, 0, 0, 0, false];
  function raw(R, s) { const { P, D } = R; s = clamp(s, 0, R.all); let a = 1, b = D.length - 1; while (a < b) { const m = (a + b) >> 1; if (D[m] < s) a = m + 1; else b = m; } const f = (s - D[a - 1]) / (D[a] - D[a - 1] || 1); _s[0] = mix(P[a - 1][0], P[a][0], f); _s[1] = mix(P[a - 1][1], P[a][1], f); _s[4] = R.S[a - 1]; return _s; }
  function spot(R, s) { let q = raw(R, s - .45); const x = q[0], y = q[1]; q = raw(R, s + .45); const u = q[0] - x, v = q[1] - y, l = Math.hypot(u, v) || 1; q = raw(R, s); q[2] = u / l; q[3] = v / l; return q; }

  // ---------------------------------------------------------------- 诸侯的行动：月末记下，月初走一遍 --
  let REC = [], rec = 0, plan = [], hold = new Map(), army = new Map();
  const xyOf = i => { const p = SG.mapPos(G().cities[i]); return [p.x, p.y]; }, sum = L => L.reduce((a, x) => a + (x.troops | 0), 0);
  const ownerOf = c => (hold.has(c.id) ? hold.get(c.id) : c.owner);
  // 己方城池相连的路
  const way = (a, b, f) => { const g = G(); try { const p = g.routeBetween(g.cities[a], g.cities[b], f); if (p && p.length > 1) return p.map(c => (typeof c === 'number' ? c : c.id)); } catch (e) { /* 走直路 */ } return g.cities[a].links.includes(b) ? [a, b] : null; };
  // 君主出征，君主走在最前
  const front = L => { const i = L.findIndex(x => G().isRuler(x)); return i > 0 ? [L[i]].concat(L.filter((x, j) => j !== i)) : L.slice(); };
  function hook() {
    const C = SG.Conquest, M = SG.Commands, A = SG.StrategyAI; if (!C || !M || !A || C._march) return; C._march = true;
    const res = C.autoResolve, app = C.apply, mv = M.move, tr = M.transport;
    C.autoResolve = function (s) { if (rec) try { s._was = { a: sum(s.atk), d: sum(s.def) }; } catch (e) { /* 只是画面 */ } return res.apply(this, arguments); };
    C.apply = function (s) {
      let r = null; if (rec) try { r = { k: 'war', from: s.src.id, to: s.target.id, f: s.attacker, d: s.target.owner, gens: s.atk.slice(), def: s.def.slice(), was: s._was || { a: sum(s.atk), d: sum(s.def) }, at: s.def.map(x => x.city) }; } catch (e) { r = null; }
      const out = app.apply(this, arguments);
      if (r) try { r.won = !!s.attackerWon; r.left = { a: sum(r.gens), d: sum(r.def) }; const e = r.def.find((x, i) => x.city !== r.at[i] && !x.dead && x.faction === r.d); r.back = e ? e.city : -1; r.gens = front(r.gens); r.col = column(r.gens.map((x, i) => ({ name: x.name, war: x.war, intel: x.intel, sex: x.sex, arm: x.arm, troops: Math.max(1, x.troops) })), { n: clamp(Math.round(r.was.a / 600), 3, 24), ram: r.def.length && r.was.a > 4000 ? 1 : 0, carts: 1 }); REC.push(r); } catch (e) { /* 只是画面 */ }
      return out;
    };
    M.move = function (x, to) { const a = x && x.city; const out = mv.apply(this, arguments); if (rec) try { if (x.city === to.id && a !== to.id) { let r = REC.find(q => q.k === 'move' && q.from === a && q.to === to.id && q.f === x.faction); if (!r) REC.push(r = { k: 'move', from: a, to: to.id, f: x.faction, gens: [] }); r.gens.push(x); } } catch (e) { /* 只是画面 */ } return out; };
    M.transport = function (from, to) { const out = tr.apply(this, arguments); if (rec) try { REC.push({ k: 'van', from: from.id, to: to.id, f: from.owner, gens: [] }); } catch (e) { /* 只是画面 */ } return out; };
    const run = A.runAI, chk = A.recheckBattle; A.runAI = function () { clear(); return watch(() => run.apply(this, arguments)); }; A.recheckBattle = function () { return watch(() => chk.apply(this, arguments)); };
  }
  function watch(fn) { rec++; try { return fn(); } finally { if (!--rec) choose(); } }
  // 挑出要走的：仗都走（离我方近的在前，至多八场），调动与输送至多七支；没挑上的，旗当场就换
  function choose() {
    const g = G(); if (!g || !REC.length) return; const mine = g.cities.filter(c => c.owner === g.player).map(c => xyOf(c.id)), far = r => { const p = xyOf(r.to); return mine.reduce((d, q) => Math.min(d, Math.hypot(p[0] - q[0], p[1] - q[1])), 1e9); };
    const L = REC.map(r => { r.far = r.far === undefined ? far(r) : r.far; r.path = r.path || (r.k === 'war' ? [r.from, r.to] : way(r.from, r.to, r.f)); return r; }).filter(r => r.path), near = (a, b) => a.far - b.far;
    plan = L.filter(r => r.k === 'war').sort(near).slice(0, 8).concat(L.filter(r => r.k === 'move' && sum(r.gens) >= 1500).sort(near).slice(0, 5), L.filter(r => r.k === 'van').sort(near).slice(0, 2));
    hold.clear(); const wars = plan.filter(r => r.k === 'war' && r.won).sort((a, b) => REC.indexOf(a) - REC.indexOf(b)); for (const r of wars) { if (!hold.has(r.to)) hold.set(r.to, r.d); r.last = !wars.some(q => q !== r && q.to === r.to && REC.indexOf(q) > REC.indexOf(r)); }
  }
  // 城头的旗与城名旁的小旗一起换
  function fly(ids) { if (SG.PaintMap && SG.PaintMap.owners && G()) SG.PaintMap.owners(G()); const S = SG.Game && SG.Game.strategy; if (S && S.labels && G()) for (const id of ids) { const l = S.labels.get(id); if (l) S.renderLabel(id, l); } }
  function flip(r) { if (!hold.has(r.to)) return; if (r.last) hold.delete(r.to); else hold.set(r.to, r.f); fly([r.to]); }
  let playing = false; const play = () => { playing = plan.length > 0 && calm() < 2; if (!playing) letGo(); };
  const letGo = () => { plan = []; REC = []; if (hold.size) { const ids = [...hold.keys()]; hold.clear(); fly(ids); } };
  function clear() { playing = false; REC = []; letGo(); for (const a of [...army.values()]) kill(a); army.clear(); }
  // 减少动态：1 = 短一些，2 = 不重演
  const calm = () => { const U = SG.UISettings, v = U && U.motionLevel ? U.motionLevel() : 'full'; return v === 'off' ? 2 : v === 'lite' ? 1 : 0; };

  SG.MarchMap = { column, route, spot, bodyOf, kindOf, ownerOf, watch, play, clear, get plan() { return plan; }, get rec() { return REC; }, get armies() { return army; }, OWN, AS };
  hook(); if (typeof document === 'undefined' || typeof THREE === 'undefined' || !SG.Land) return;

  // ---------------------------------------------------------------- 画 --
  const F = 8, GF = 6, MAX = 640, BUF = new Float32Array(MAX * 16), UPX = .0125, FLAGS = 40; let at = null, ag = null, tex = null, wait = null, mesh = null, flags = null, map = null, now = 0, last = 0, nid = 0, asked = false, game = null;
  const load = () => wait || (wait = (async () => {
    const L = SG.Land; await Promise.all([L.file('march'), L.file('march-g')]); const o = { alpha: true }, t = {}; await Promise.all([['tA', 'march', o], ['dA', 'march-d', 0], ['tB', 'march-g', o], ['dB', 'march-g-d', 0]].map(async ([k, n, q]) => { t[k] = await L.picture(n, q || undefined); }));
    at = L.store['march-at']; ag = L.store['march-g-at']; tex = t; return t;
  })().catch(e => { wait = null; console.warn('march: ' + (e && e.message)); return null; }));
  function figures(group) {
    const { shader, BLEND } = SG.Land, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
    const ib = new THREE.InstancedInterleavedBuffer(BUF, 16, 1); ib.setUsage(THREE.DynamicDrawUsage); ['at', 'rc', 'op', 'tn'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(ib, 4, i * 4))); g.instanceCount = 0;
    const m = new THREE.Mesh(g, shader(`
attribute vec4 at, rc, op, tn; varying vec2 vUv, vQ; varying vec4 vT; varying float vA; varying vec3 vW;
void main() {
  float s = step( 9.5, tn.w ); vUv = ( rc.xy + vec2( position.x, 1.0 - position.y ) * rc.zw ) / vec2( 2048.0, mix( ${at.h.toFixed(1)}, ${ag.h.toFixed(1)}, s ) ); vT = tn; vA = op.x; vQ = position.xy;
  vec3 R = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ), V = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] );
  vW = at.xyz + at.w * ( ( position.x * rc.z - op.z ) * op.y * R + ( op.w - ( 1.0 - position.y ) * rc.w ) * V );
  gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 ); gl_Position.z -= 0.003 * gl_Position.w;
}`, `
uniform sampler2D tA, tB, dA, dB; varying vec2 vUv, vQ; varying vec4 vT; varying float vA; varying vec3 vW;
void main() {
  if ( vT.w > 19.5 ) {   // 尘土：一团一团翻着的黄土，不用图
    vec2 u = vQ - 0.5; float n1 = texture2D( lZ, vQ * 0.10 + vT.xy ).r, n2 = texture2D( lZ, vQ * 0.27 + vT.yx * 1.7 ).g, k = smoothstep( 0.98, 0.12, length( u * vec2( 2.0, 2.2 ) ) + ( n1 - 0.5 ) * 0.95 + ( n2 - 0.5 ) * 0.45 );
    vec3 g = mix( vec3( 0.60, 0.50, 0.36 ), vec3( 0.93, 0.87, 0.74 ), clamp( vQ.y * 0.75 + ( n2 - 0.4 ) * 0.9, 0.0, 1.0 ) ); gl_FragColor = vec4( pmDim( g * pmTint, pmG( vW ) ), 1.0 ) * k * vA; return;
  }
  vec4 c, a = texture2D( tA, vUv ), b = texture2D( tB, vUv ); float d, p = texture2D( dA, vUv ).r, q = texture2D( dB, vUv ).r, s = step( 9.5, vT.w ), up = vT.w - 10.0 * s; c = mix( a, b, s ); d = mix( p, q, s );
  vec3 e = c.rgb / max( c.a, 0.004 ); e = mix( e, pow( e, vec3( 0.72 ) ), smoothstep( 0.03, 0.16, dot( e, vec3( 0.34 ) ) ) ) * 1.10 + d * vT.rgb * 1.22;   // 画里的光比战场上亮些
  c.rgb = min( e * ( 1.0 + 0.28 * up ), vec3( 1.0 ) ) * c.a;
  c.rgb = pmDim( c.rgb * pmTint, pmG( vW ) ); gl_FragColor = c * vA;
}`, Object.assign({}, BLEND), { tA: { value: tex.tA }, dA: { value: tex.dA }, tB: { value: tex.tB }, dB: { value: tex.dB } }));
    m.name = 'PmMarch'; m.frustumCulled = false; m.renderOrder = 6.3; m.userData.ib = ib; group.add(m); return m;
  }
  // 路上的一道墨：按势力的颜色，一笔扫到目的地，队伍走过就淡去
  function stroke(R, col) {
    const n = Math.max(8, Math.ceil(R.all / .4)), p = new Float32Array((n + 1) * 6), q = new Float32Array((n + 1) * 4), ix = [];
    for (let i = 0; i <= n; i++) { const s = R.all * i / n, [x, y, u, v] = spot(R, s), w = .56 * (.72 + .28 * Math.sin(i * .37 + 1)) * Math.min(1, .35 + s / 1.6); for (let j = 0; j < 2; j++) { const e = j ? 1 : -1, X = x - v * w * e, Y = y + u * w * e, o = i * 2 + j; p[o * 3] = X; p[o * 3 + 1] = Math.max(.12, map.surfaceY(X, Y)) + .07; p[o * 3 + 2] = -Y; q[o * 2] = s; q[o * 2 + 1] = e; } if (i) { const a = i * 2 - 2; ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('q', new THREE.BufferAttribute(q, 2)); g.setIndex(ix); const { shader, BLEND } = SG.Land;
    const m = new THREE.Mesh(g, shader('attribute vec2 q; varying vec2 vQ; varying vec3 vW; void main() { vQ = q; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); gl_Position.z -= 0.0012 * gl_Position.w; }', `
uniform vec4 k; uniform vec3 col; varying vec2 vQ; varying vec3 vW;
void main() {
  float s = vQ.x, e = abs( vQ.y ), n = texture2D( lZ, vec2( s * 0.012, vQ.y * 0.13 + 0.31 ) ).r, f = texture2D( lZ, vec2( s * 0.075, vQ.y * 0.21 + 0.7 ) ).g;
  // 干笔：顺着笔势一丝一丝的飞白，两边毛
  float h = texture2D( lZ, vec2( s * 0.0045 + 0.2, vQ.y * 0.34 ) ).b, body = smoothstep( 1.0, 0.52, e + ( f - 0.5 ) * 1.1 ), dry = mix( 0.80, smoothstep( 0.36, 0.60, h * 0.65 + n * 0.35 ), smoothstep( 0.05, 0.85, e ) * 0.9 );
  float a = body * dry * smoothstep( k.x + 0.1, k.x - 1.3 - 1.2 * n, s ) * smoothstep( k.y - 1.6, k.y + 0.6, s ) * k.z;
  if ( a < 0.004 ) discard;
  float w = smoothstep( 0.72, 1.0, sin( s * 0.9 - pmT * 3.2 ) ) * ( 1.0 - e );
  vec3 c = mix( mix( col, vec3( 0.10, 0.09, 0.08 ), 0.55 ), col * 0.92 + 0.04, smoothstep( 0.9, 0.1, e + ( h - 0.5 ) * 0.9 ) ) + w * 0.16 * vec3( 1.0, 0.86, 0.55 );
  gl_FragColor = vec4( pmDim( c * pmTint, pmG( vW ) ), 1.0 ) * a;
}`, Object.assign({}, BLEND), { k: { value: new THREE.Vector4(0, -9, 0, 0) }, col: { value: col } }));
    m.name = 'PmRoute'; m.frustumCulled = false; m.renderOrder = 5.4; return m;
  }

  // ---------------------------------------------------------------- 一支队伍 --
  const facOf = f => (f >= 0 && G() ? G().factions[f] : null), colOf = f => { const x = facOf(f), c = SG.Gfx.color(x ? x.color : '#8f8a78'); return { r: c.r, g: c.g, b: c.b }; };
  function add(o) {   // { path, f, gens, kind, col 队伍, s 战事, t0 晚多久出发, ink }
    const R = route(map.land, o.path, xyOf), a = Object.assign({ id: 'a' + nid++, R, c: colOf(o.f), ch: SG.PaintMap.charOf(facOf(o.f), G()), at: 0, w: 0, r0: Math.min(R.all * .3, girth(o.path[0])), r1: Math.min(R.all * .3, girth(o.path[o.path.length - 1])), q: [], fast: 1, t0: 0, al: 1, lost: 0, back: 1, dirs: [] }, o); a.men = o.men === undefined ? a.col.men : o.men; a.at = a.r0 * .5; a.k = mix(.80, 1, smooth(6, 13, R.all)); fit(a);
    if (o.ink) { a.rib = stroke(R, new THREE.Color(a.c.r, a.c.g, a.c.b)); map.root && SG.PaintMap.group.add(a.rib); a.ink = 0; } army.set(a.id, a); return a;
  }
  // 路短的，队伍也短些：不让队尾还在城里、队头已到城下
  function fit(a) { const room = Math.max(2.6, (a.R.all - a.r0 - a.r1) * 1.05), c = a.col; if (c.long <= room) return; const k = Math.max(.5, room / c.long), U = []; let cut = room / k; for (const u of c.U) { if (u.b > cut && !u.big && !/ram|cart/.test(u.k)) continue; U.push(Object.assign({}, u, { b: Math.min(u.b, cut + (u.k === 'ram' ? .9 : u.k === 'cart' ? 2.6 : 0)) * Math.max(k, .82) })); } a.col = { U, long: Math.min(c.long, cut + 2.6) * Math.max(k, .82), men: c.men }; }
  // 邻城就在眼前时，出发那座城的旗跟着队伍走（不然正好挡住这段短路）
  const took = new Set(), carry = (a, on) => { if (on === took.has(a.from)) return; if (on) took.add(a.from); else took.delete(a.from); if (SG.PaintMap.owners && G()) SG.PaintMap.owners(G()); };
  function kill(a) { if (a.dead) return; a.dead = 1; army.delete(a.id); if (a.near) carry(a, false); if (a.rib) { if (a.rib.parent) a.rib.parent.remove(a.rib); a.rib.geometry.dispose(); a.rib.material.dispose(); a.rib = null; } const Q = a.q; a.q = []; for (const q of Q) if (q.res) q.res(); }
  const then = (a, q) => { q.t = 0; a.q.push(q); return a; }, walk = (a, to, sec, o) => then(a, Object.assign({ to, sec }, o)), end = a => new Promise(r => then(a, { res: r, sec: 0 }));
  // 城有多大：队伍在城墙外现身，也停在城墙外
  const girth = id => { const t = SG.PaintMap.townOf && SG.PaintMap.townOf(id); return t && t.size ? t.size * 1.02 : 1.5; };
  const gate = a => Math.max(a.R.all * .5, a.R.all - a.r1 - (a.dn || a.s && a.s.def && a.s.def.length ? mix(.7, 1.9, smooth(7, 13, a.R.all)) : .7));
  // 这一步：走到 to、打 fight 秒、或等 sec 秒
  function step(a, dt) {
    if (a.t0 > 0) { a.t0 -= dt; return; } dt *= a.fast; a.v = 0; if (a.rib) { a.ink += dt * Math.max(9, a.R.all / 1.1); }
    const q = a.q[0]; if (!q) return; if (!q.t) { q.from = a.at; if (q.on) q.on(); } q.t += dt; const k = q.sec > 0 ? clamp(q.t / q.sec, 0, 1) : 1;
    if (q.to !== undefined) { const e = q.flat ? k : k < .12 ? k * k / .12 / 2 * 1.075 : k > .93 && !q.go ? 1 - (1 - k) * (1 - k) / .07 / 2 * .97 : clamp((k - .06) * 1.075, 0, 1), s = mix(q.from, q.to, clamp(e, 0, 1)); a.v = Math.abs(s - a.at) / Math.max(dt, .001); a.w += Math.min(Math.abs(s - a.at) / 1.05, dt * 1.75 / a.fast ** .5); a.at = s; }
    if (q.fight) { a.war = Math.min(k * 5, (1 - k) * 5, 1); a.w += dt * .6; if (q.lost !== undefined) a.lost = q.lost * smooth(.15, 1, k); if (q.dl !== undefined) a.dl = q.dl * smooth(.15, 1, k); } else a.war = 0;
    if (k >= 1) { a.q.shift(); if (q.ok) q.ok(); if (q.res) q.res(); }
  }
  // 诸侯的一仗：走到城下，打一阵；胜的进城换旗、败的守军退往邻城；没打下来就掉头回去
  function war(r, t0) {
    const T = route(map.land, r.path, xyOf).all, a = add({ path: r.path, f: r.f, gens: r.gens, kind: 'attack', col: r.col, men: r.was.a, t0, ink: 1, to: r.to, from: r.from, foe: r.d, dn: r.def.length ? clamp(Math.round(r.was.d / 900), 2, 9) : 0 }), lost = 1 - r.left.a / Math.max(1, r.was.a);
    walk(a, gate(a), clamp(T / 3.4, 4.5, 11)); if (a.dn) then(a, { sec: 3, fight: 1, lost, dl: 1 - r.left.d / Math.max(1, r.was.d) }); then(a, { sec: 0, ok: () => { a.men = r.left.a; a.war = 0; } });
    if (r.won) { then(a, { sec: 0, ok: () => { flip(r); if (r.back >= 0 && r.left.d > 0 && G().cities[r.to].links.includes(r.back)) { const d = r.def.filter(x => x.troops > 0 && x.faction === r.d), l = add({ path: [r.to, r.back], f: r.d, gens: d, kind: 'flee', col: column(d, {}), to: r.back, from: r.to }); walk(l, l.R.all + l.col.long, clamp(l.R.all / 3, 3, 9), { go: 1 }); then(l, { sec: 0, ok: () => kill(l) }); } } }); walk(a, a.R.all + a.col.long, 2.6 + a.col.long * .22, { go: 1 }); }
    else walk(a, 0, clamp(T / 3, 4, 10), { on: () => { a.back = -1; a.kind = 'home'; }, go: 1 });
    then(a, { sec: 0, ok: () => { flip(r); kill(a); } });
  }
  function trip(r, t0) { const c = r.k === 'van' ? column([], { carts: 2, guard: 1 }) : column(r.gens, {}), a = add({ path: r.path, f: r.f, gens: r.gens, kind: r.k, col: c, t0, to: r.to, from: r.from }); walk(a, a.R.all + c.long, clamp((a.R.all + c.long) / 3, 4, 14), { go: 1 }); then(a, { sec: 0, ok: () => kill(a) }); }

  // 移驻与输送：自己上路，不耽误玩家下别的令。出征与来犯：镜头框住这条路，点一下就快进
  async function go(o) {
    if (!SG.PaintMap.active || !SG.Game.map) return; map = SG.Game.map; if (o.kind !== 'attack') { if (tex && calm() < 2 && o.path.length > 1) trip({ path: o.path, f: o.f, gens: front(o.gens || []), k: o.kind, from: o.path[0], to: o.path[o.path.length - 1] }, 0); return; } letGo(); const R = route(map.land, o.path, xyOf), X = R.P.map(p => p[0]), Y = R.P.map(p => p[1]), w = Math.max(...X) - Math.min(...X), h = Math.max(...Y) - Math.min(...Y), rig = SG.Game.rig, asp = SG.Gfx.camera.aspect || 1.7;
    const D = clamp(Math.max((w + 9) / (.44 * asp), (h + 6) / .42, 28), 28, Math.max(60, rig.maxDist || 60)); rig.focusMap((Math.max(...X) + Math.min(...X)) / 2, (Math.max(...Y) + Math.min(...Y)) / 2, D); if (!tex) await Promise.race([load(), new Promise(r => setTimeout(r, 2500))]); if (!tex) return;
    const g = G(), gens = front(o.gens || []), foe = o.s ? o.s.def || [] : [], c = column(gens, { ram: foe.length && sum(gens) > 3000 ? 1 : 0, carts: clamp(Math.round(sum(gens) / 12000), 1, 2) });
    const a = add({ path: o.path, f: o.f, gens, kind: o.kind, col: c, s: o.s, ink: 1, to: o.path[o.path.length - 1], from: o.path[0] });
    if (a.near = a.R.all < 10) carry(a, true); const k = calm(), sec = (k ? .5 : 1) * clamp(1.6 + a.R.all / 8, 2.6, 5.2), skip = e => { if (e.type === 'keydown' && !/^(Escape|Enter| )$/.test(e.key)) return; a.fast = 9; }; let tip = null; const tt = setTimeout(() => { const H = SG.Shell && SG.Shell.hud; if (H && army.has(a.id)) { tip = document.createElement('div'); tip.className = 'sg-mar-tip'; tip.textContent = '点一下快进'; H.appendChild(tip); } }, 900);
    addEventListener('pointerdown', skip, true); addEventListener('keydown', skip, true);
    try { walk(a, gate(a), sec); let done = false; end(a).then(() => { done = true; }); const t = performance.now(); while (!done && army.has(a.id) && SG.PaintMap.active && performance.now() - t < 12000) await SG.frame(); }
    finally { removeEventListener('pointerdown', skip, true); removeEventListener('keydown', skip, true); clearTimeout(tt); if (tip) tip.remove(); a.fast = 1; }
    a.wait = 1;
  }
  const standing = s => [...army.values()].find(a => a.wait && a.s === s);
  // 打完了：胜的进城，败的掉头回去
  function after(s) { const a = standing(s); if (!a) return; a.wait = 0; if (!map || !SG.PaintMap.active) return kill(a); const left = sum(a.gens); a.lost = clamp(1 - left / Math.max(1, a.men), 0, .9); a.men = left; if (s.attackerWon) walk(a, a.R.all + a.col.long, 2.2 + a.col.long * .2, { go: 1 }); else walk(a, 0, clamp(a.R.all / 3, 3, 8), { on: () => { a.back = -1; a.kind = 'home'; }, go: 1 }); then(a, { sec: 0, ok: () => kill(a) }); }

  // ---------------------------------------------------------------- 巡逻：兵多的城派小队在大路上来回走 --
  let pats = new Map(), pkey = '';
  function patrols() {
    const g = G(); if (!g || !map) return; const k = g.monthIndex + '|' + g.cities.map(c => c.owner).join(); if (k === pkey) return; pkey = k; const L = [];
    for (const key in map.land.roads) { const [a, b] = key.split('-').map(Number), A = g.cities[a], B = g.cities[b]; if (!A || !B || (map.land.lanes && map.land.lanes[key])) continue; const same = A.owner >= 0 && A.owner === B.owner, me = !same && B.owner >= 0 && (A.owner < 0 || g.troopsIn(B) > g.troopsIn(A)) ? B : A, f = me.owner; if (f < 0 || g.troopsIn(me) < 2500) continue; L.push({ key, id: key + '|' + f + '|' + me.id + (same ? '=' : ''), f, me, to: me === A ? B : A, same, r: hash(key + 'patrol') - (f === g.player ? .35 : 0) }); }
    L.sort((a, b) => a.r - b.r); const seen = new Set(), at = new Map(), out = new Map(); for (const p of L) { if (out.size >= (map.cities.size > 60 ? 44 : 20)) break; if ((at.get(p.me.id) || 0) >= 1) continue; at.set(p.me.id, 1); seen.add(p.id); out.set(p.id, pats.get(p.id) || make(p)); } pats = out;
  }
  function make(p) { const R = route(map.land, [p.me.id, p.to.id], xyOf), h = hash(p.id), n = 3 + Math.floor(h * 3), U = [{ k: 'horse', b: 0, l: 0, p: .1 }]; for (let i = 0; i < n; i++) U.push({ k: h > .5 ? 'spear' : i & 1 ? 'bow' : 'shield', b: 1.25 + (i >> 1) * .74, l: n - (i & ~1) < 2 ? 0 : i & 1 ? .22 : -.22, p: hash(p.id + i) }); return { id: p.id, road: p.key, pat: 1, R, f: p.f, c: colOf(p.f), ch: SG.PaintMap.charOf(facOf(p.f), G()), col: { U, long: 3 }, far: p.same ? R.all : R.all * .44, v: .52 + h * .14, s0: h * 90, kind: 'patrol', from: p.me.id, to: p.to.id, gens: [], dirs: [], back: 1 }; }

  // ---------------------------------------------------------------- 每帧 --
  const L = [], seen = []; let boats = [], hov = null;
  function frame(o) {   // { map, group, t, D, fog, on, ry 镜头转了多少, m 立体, war, cam, sm }
    map = o.map; const n1 = performance.now(), dt = clamp((n1 - last) / 1000, 0, .4); last = n1; now = o.t; if (game !== G()) { if (game) { clear(); pats.clear(); pkey = ''; } game = G(); }      // 读了别的进度：旧局的队伍都撤了
    L.length = 0; seen.length = 0; boats = [];
    if (!tex) { if (!asked) { asked = true; setTimeout(load, 900); } return hide(); } if (!mesh) { mesh = figures(o.group); const z = []; for (let i = 0; i < FLAGS; i++) z.push({ x: 0, y: 0, z: 0, s: 0 }); flags = SG.PaintMap.kit.flagMesh(z); flags.name = 'PmMarchFlags'; flags.renderOrder = 7.1; o.group.add(flags); }
    if (playing && !(SG.UI.anyModal && SG.UI.anyModal())) { playing = false; let t = .3; for (const r of plan) { if (r.k === 'war') war(r, t); else trip(r, t + .8); t += r.k === 'war' ? .7 : .35; } plan = []; REC = []; }
    const vis = 1 - smooth(0, .2, o.war); if (vis <= 0) { for (const a of army.values()) step(a, dt); return hide(); }
    const p = innerHeight / (.611 * o.D), K = clamp(17 / p, 1, 2.3), KG = clamp(20 / p, 1, 4.2), thin = smooth(5, 7.5, p), cs = Math.cos(o.ry), sn = Math.sin(o.ry), fl = []; let nf = 0;
    const sprite = (k, x, y, w, al, u, v, ph, c, big, a, i) => {
      // 朝哪边：镜头里往右 / 往远，五张画加左右翻；差得不多时不换，免得来回跳
      const r = u * cs - v * sn, f = u * sn + v * cs, g = Math.atan2(r, f), q = a.dirs[i]; let e = q; if (q === undefined || Math.abs(Math.atan2(Math.sin(g - q * PI / 4), Math.cos(g - q * PI / 4))) > .56) e = a.dirs[i] = Math.round(g / (PI / 4));
      e = ((e + 4) % 8 + 8) % 8 - 4; const d = Math.min(4, Math.abs(e)), G1 = ag.at[k], A = (G1 || at.at[k]), n = G1 ? GF : F, z = A[d * n + (Math.floor(ph * n) % n + n) % n]; if (!z || L.length >= MAX) return;
      const h = Math.max(.12, map.surfaceY(x, y)) + .03; L.push({ x, y, h, w: w * UPX * (k === 'ram' || k === 'cart' ? 1.12 : 1), z, al, fl: e < 0 ? -1 : 1, c, s: G1 ? 10 : 0, up: a === hov ? 1 : 0, d: 0 });
    };
    const PF = [0, 0, 80, 64, 40, 46], puff = (x, y, h, w, al, sd) => { if (L.length < MAX && al > .01) L.push({ x, y, h: h0(x, y) + h, w: w / 80, z: PF, al, fl: 1, c: { r: sd % 1, g: (sd * 3.7) % 1, b: 0 }, s: 20, up: 0, d: 0 }); };
    const flag = (x, y, s, al, a) => { if (nf < FLAGS) fl[nf++] = [x, Math.max(.12, map.surfaceY(x, y)), y, s * al, a]; };
    // 队伍（它走的大路上，巡逻的小队先让开）
    const busyRoad = new Set(); for (const a of army.values()) if (!(a.t0 > 1)) for (let i = 1; i < a.path.length; i++) busyRoad.add(Math.min(a.path[i - 1], a.path[i]) + '-' + Math.max(a.path[i - 1], a.path[i]));
    for (const a of [...army.values()]) {
      step(a, dt); if (!army.has(a.id)) continue;
      const T = a.R.all, U = a.col.U, n = U.length, keep = n - Math.round((a.lost || 0) * (n - 1) * .85), box = []; if (a.rib) { const k = a.rib.material.uniforms.k.value, tail = a.back < 0 ? 1e4 : a.at - a.col.long * K; k.x = Math.min(a.ink, T + 3); k.y = a.back < 0 ? Math.max(0, k.y + dt * 14) : a.wait ? k.y + dt * 6 : tail - 1; k.z = (a.s ? .74 : .5) * a.al * vis * (a.t0 > 0 ? 0 : 1); a.rib.visible = k.z > .01 && k.y < T; a.rib.material.depthTest = o.m > 0; }
      if (a.t0 > 0) continue; let shown = 0, bn = 0; const kg = KG * a.k, K1 = K * a.k;
      for (let i = 0; i < n; i++) {
        const u = U[i], s = a.at - u.b * K, big = u.big; if (s < -.2 || s > T + .1) continue; if (!big && i && hash(a.id + i) * n > keep) continue; const q = spot(a.R, s), sea = q[4]; let x = q[0], y = q[1], vx = q[2] * a.back, vy = q[3] * a.back, al = a.al * vis * smooth(a.r0 * .55, a.r0 * 1.05, s) * (1 - smooth(T - a.r1 * .95, T - a.r1 * .5, s)) * o.fog(x, y, big ? 4 : 2); if (al < .02 || !o.on(x, y, 2)) continue;
        if (sea) { if (i % 5 === 0) { boats.push([x, y, vx, vy, al, i]); if (!i) flag(x, y, .8 * kg, al, a); box.push(x, y); } continue; }
        if (!big) { al *= thin; if (al < .02) continue; } const l = u.l * K; x += -q[3] * l; y += q[2] * l; let ph = a.w + u.p;
        if (a.war && !big) { const j = smooth(5 * K, .5, u.b * K); x += Math.sin(o.t * 5 + i * 2) * .10 * j * a.war + q[2] * .3 * j * a.war; y += Math.cos(o.t * 4.3 + i) * .08 * j * a.war + q[3] * .3 * j * a.war; ph += o.t * 1.2 * j * a.war; } else if (a.v < .05) ph = u.p * .06 + .02;
        sprite(u.k, x, y, big ? 1.32 * kg : K1, al, vx, vy, ph, a.c, big, a, i); box.push(x, y); shown++; if (big && !bn) { bn = 1; const rr = Math.abs(q[2] * cs - q[3] * sn), e = .5 * kg * a.back * (.3 + .7 * rr), d = .62 * kg * (1 - rr); flag(x - q[2] * e + cs * d, y - q[3] * e - sn * d, .80 * kg, al, a); }
        if (a.v > .4 && i % 4 === 3 && u.b > 1) { const f = (o.t * .9 + u.p) % 1; puff(x - vx * (.3 + f * .8), y - vy * (.3 + f * .8), .05 + f * .3, (.55 + f * 1.0) * K, Math.sin(f * PI) * .34 * al, u.p + i * .13); }
      }
      if (a.war > 0) brawl(a, T, K, o, sprite, puff);
      if (box.length) seen.push({ a, box });
    }
    // 巡逻
    if (o.sm > 0) { patrols(); const host = []; for (const a of army.values()) if (a.t0 <= 0) for (const k of [0, .5, 1]) host.push([...raw(a.R, clamp(a.at - a.col.long * k, 0, a.R.all))]); for (const a of pats.values()) {
      const T = a.R.all, P = a.far * 2, s1 = o.t * a.v + a.s0, h = ((s1 % P) + P) % P, q0 = raw(a.R, h > a.far ? P - h : h); if (!o.on(q0[0], q0[1], 5)) continue; const box = [], away = busyRoad.has(a.road) || host.some(z => (z[0] - q0[0]) ** 2 + (z[1] - q0[1]) ** 2 < 16); a.al = clamp((a.al === undefined ? 1 : a.al) + (away ? -dt : dt) * 1.4, 0, 1); if (a.al <= 0) continue;
      a.col.U.forEach((u, i) => { const e = (((s1 - u.b) % P) + P) % P, bk = e > a.far, s = bk ? P - e : e, q = spot(a.R, s), g = bk ? -1 : 1, x = q[0] - q[3] * u.l * g, y = q[1] + q[2] * u.l * g, al = a.al * vis * o.sm * (i ? thin : 1) * smooth(.9, 2.1, s) * (a.far < T ? 1 : 1 - smooth(T - 2.1, T - .9, s)) * o.fog(x, y, 2); if (al < .02) return; sprite(u.k, x, y, i ? 1 : 1.08, al, q[2] * g, q[3] * g, s1 / 1.05 + u.p, a.c, 0, a, i); box.push(x, y); if (!i) flag(x - q[2] * .3 * g, y - q[3] * .3 * g, .55, al, a); }); if (box.length) seen.push({ a, box });
    } }
    const C = o.cam; for (const l of L) l.d = C[2] * l.x + C[6] * l.h - C[10] * l.y; L.sort((a, b) => a.d - b.d);
    L.forEach((l, i) => { const b = i * 16, z = l.z; BUF[b] = l.x; BUF[b + 1] = l.h; BUF[b + 2] = -l.y; BUF[b + 3] = l.w; BUF[b + 4] = z[0]; BUF[b + 5] = z[1]; BUF[b + 6] = z[2]; BUF[b + 7] = z[3]; BUF[b + 8] = l.al; BUF[b + 9] = l.fl; BUF[b + 10] = z[4]; BUF[b + 11] = z[5]; BUF[b + 12] = l.c.r; BUF[b + 13] = l.c.g; BUF[b + 14] = l.c.b; BUF[b + 15] = l.s + l.up; });
    mesh.visible = L.length > 0; mesh.geometry.instanceCount = L.length; mesh.userData.ib.needsUpdate = true; mesh.material.depthTest = o.m > 0;
    const A = flags.geometry.attributes.at; for (let i = 0; i < nf; i++) { const f = fl[i], a = f[4]; A.array.set([f[0], f[1], -f[2], f[3]], i * 4); if (flags.userData['k' + i] !== a.id + a.ch) { flags.userData['k' + i] = a.id + a.ch; SG.PaintMap.kit.dye(flags, i, a.c, a.ch); } } flags.geometry.instanceCount = nf; flags.visible = nf > 0; A.needsUpdate = true; flags.material.uniforms.a.value = 1; flags.material.depthTest = o.m > 0;
  }
  const h0 = (x, y) => Math.max(.12, map.surfaceY(x, y));
  // 城下的厮杀：守军迎出来，尘土飞扬
  function brawl(a, T, K, o, sprite, puff) {
    const d = facOf(a.foe), c = d ? colOf(a.foe) : { r: .55, g: .53, b: .46 }, n = a.dn || 0, D = a.foes = a.foes || { dirs: [] }, w = a.war;
    for (let i = 0; i < n; i++) { if (hash(a.id + 'd' + i) < (a.dl || 0) * .85) continue; const s = a.at + (.95 + (i % 3) * .1 + (i / 3 | 0) * .7) * K, q = spot(a.R, Math.min(T, s)), l = ((i % 3) - 1) * .46 * K, j = Math.sin(o.t * 5.5 + i * 2.4) * .12; sprite(i % 3 === 1 ? 'spear' : 'shield', q[0] - q[3] * l - q[2] * j, q[1] + q[2] * l - q[3] * j, K, w, -q[2], -q[3], o.t * 1.4 + i * .3, c, 0, D, i); }
    const q = spot(a.R, a.at + .75 * K), x = q[0], y = q[1]; for (let i = 0; i < 9; i++) { const f = (o.t * .7 + i * .111) % 1, g = i * 2.4; puff(x + Math.cos(g) * (.4 + f * .8) * K, y + Math.sin(g) * .5 * K - .1, f * .7 * K, (1.2 + f * 1.7) * K, Math.sin(f * PI) * .50 * w, i * .173); }
  }
  function hide() { if (mesh) mesh.visible = false; if (flags) flags.visible = false; for (const a of army.values()) if (a.rib) a.rib.visible = false; }
  function drop() { for (const a of [...army.values()]) kill(a); army.clear(); pats.clear(); pkey = ''; for (const m of [mesh, flags]) if (m) { if (m.parent) m.parent.remove(m); m.geometry.dispose(); m.material.dispose(); } mesh = flags = null; if (card) { card.remove(); card = null; held = ''; } hov = null; map = null; }

  // ---------------------------------------------------------------- 指着一支队伍：小名片 --
  let card = null, held = '', cut = null; const _p = new THREE.Vector3(), esc = s => SG.esc(String(s == null ? '' : s)), n0 = v => Math.round(v).toLocaleString('en-US');
  const NAME = { spear: '枪兵', shield: '盾兵', bow: '弓兵', horse: '骑兵' }, WHY = { attack: '出征中', move: '移驻中', van: '输送金粮', patrol: '巡逻', flee: '败退', home: '撤兵回城' };
  function pick(x, y) { let best = null, low = 26; for (const e of seen) for (let i = 0; i < e.box.length; i += 2) { _p.set(e.box[i], h0(e.box[i], e.box[i + 1]) + .5, -e.box[i + 1]); const q = SG.Gfx.worldToScreen(_p), d = Math.hypot(x - q.x, (y - q.y) * .8); if (d < low) { low = d; best = { a: e.a, x: q.x, y: q.y }; } } return best; }
  // 名片上的小人：从图集里剪下来，染成他主君的颜色
  function pic(k, c, id) { const cv = document.createElement('canvas'), z = at.at[k][2 * F + 1]; cv.width = z[2]; cv.height = z[3]; cut = cut || Promise.all(['march', 'march-d'].map(n => SG.Land.bitmap(n))); cut.then(([m, d]) => { const x = cv.getContext('2d'), w = z[2], h = z[3]; x.drawImage(d, z[0] / 2, z[1] / 2, w / 2, h / 2, 0, 0, w, h); const D = x.getImageData(0, 0, w, h).data.slice(); x.clearRect(0, 0, w, h); x.drawImage(m, z[0], z[1], w, h, 0, 0, w, h); const I = x.getImageData(0, 0, w, h), P = I.data; for (let i = 0; i < P.length; i += 4) { P[i] += D[i] * c.r; P[i + 1] += D[i] * c.g; P[i + 2] += D[i] * c.b; } x.putImageData(I, 0, 0); }).catch(() => {}); cv.className = 'mar-pic'; cv.dataset.k = id; return cv; }
  function face(a) {
    const g = G(), f = facOf(a.f), x = a.gens[0], C = i => g.cities[i], by = {}; for (const y of a.gens) { const k = kindOf(y); by[k] = (by[k] || 0) + (y.troops | 0); }
    const el = document.createElement('div'); el.innerHTML = '<div class="sg-cc-h"><i class="sg-cc-flag" style="--fc:' + (f ? f.color : '#8f8a78') + '" lang="zh" data-no-i18n>' + esc(a.ch) + '</i><div><b class="sg-cc-n">' + esc(x ? x.name : f ? f.name : '') + '</b><small class="sg-cc-lv mar-' + a.kind + '">' + WHY[a.kind] + '</small></div></div>' +
      '<div class="mar-way"><b>' + esc(C(a.from).name) + '</b><i class="gr-arrow"></i><b>' + esc(C(a.to).name) + '</b></div>' + (a.gens.length > 1 ? '<div class="mar-face">' + a.gens.slice(1, 7).map(y => '<span>' + SG.UI.frame(y, { size: 40, round: true }) + '</span>').join('') + (a.gens.length > 7 ? '<b class="sg-num">+' + (a.gens.length - 7) + '</b>' : '') + '</div>' : '') +
      '<div class="mar-men">' + Object.keys(by).filter(k => by[k] > 0).sort((p, q) => by[q] - by[p]).map(k => '<span data-k="' + k + '"><span><small>' + NAME[k] + '</small><b class="sg-num">' + n0(by[k]) + '</b></span></span>').join('') + (a.kind === 'van' ? '<span data-k="cart"></span>' : a.pat ? '<span data-k="horse"></span><span data-k="' + a.col.U[1].k + '"></span>' : '') + '</div>';
    if (x && el.querySelector('.sg-cc-h')) el.querySelector('.sg-cc-h').insertAdjacentHTML('beforeend', '<span class="mar-lead">' + SG.UI.frame(x, { size: 58, round: true }) + '</span>'); for (const s of el.querySelectorAll('.mar-men > [data-k]')) s.insertBefore(pic(s.dataset.k, a.c, a.id), s.firstChild); return el;
  }
  function show(e) {
    const H = SG.Shell && SG.Shell.hud; if (!e || !H || !H.isConnected || (SG.UI.anyModal && SG.UI.anyModal())) { if (held && card) { card.classList.remove('is-on'); held = ''; } return; } if (!card) { card = document.createElement('div'); card.className = 'sg-cc sg-mar'; card.setAttribute('aria-hidden', 'true'); } if (card.parentNode !== H) H.appendChild(card);
    const k = e.a.id + e.a.kind + Math.round(e.a.men || 0); if (held !== k) { held = k; card.textContent = ''; card.appendChild(face(e.a)); card.style.setProperty('--fc', (facOf(e.a.f) || { color: '#8f8a78' }).color); card.classList.add('is-on'); }
    const W = card.offsetWidth, h = card.offsetHeight, E = SG.Shell.el && SG.Shell.el.panel, b = E && E.isConnected ? E.getBoundingClientRect() : null, R = b && b.width && b.left > innerWidth * .5 && getComputedStyle(E).visibility !== 'hidden' ? b.left : innerWidth, x = e.x + 46 + W < R - 8 ? e.x + 46 : e.x - 46 - W, y = clamp(e.y - h * .55, 86, Math.max(86, innerHeight - h - 8)); card.style.transform = 'translate(' + Math.round(clamp(x, 8, innerWidth - W - 8)) + 'px,' + Math.round(y) + 'px)';
  }
  let pin = null, was = false;
  function update(dt, rig, ptr, city) {
    if (!mesh) return; let e = ptr && ptr.on && city < 0 && !rig._dragging && rig.inputEnabled !== false && !(SG.SeaMap && SG.SeaMap.live() && SG.SeaMap.pick(ptr.x, ptr.y)) ? pick(ptr.x, ptr.y) : null;
    if (pin && !e) { if (now - pin.t > 5 || !seen.some(s => s.a === pin.a)) pin = null; else { const s = seen.find(q => q.a === pin.a); _p.set(s.box[0], h0(s.box[0], s.box[1]) + .5, -s.box[1]); const q = SG.Gfx.worldToScreen(_p); e = { a: pin.a, x: q.x, y: q.y }; } } hov = e ? e.a : null; show(e);
  }
  const tap = (x, y) => { const e = pick(x, y); pin = e ? { a: e.a, t: now } : null; return !!e; };
  Object.defineProperties(SG.MarchMap, Object.getOwnPropertyDescriptors({ load, go, after, stand: standing, frame, update, tap, pick, drop, get boats() { return boats; }, bare: id => took.has(id), get ready() { return !!tex; }, get mesh() { return mesh; }, get pats() { return pats; } }));
})();
