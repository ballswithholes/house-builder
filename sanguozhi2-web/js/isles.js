'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 传说之地（SG.Isles）
     天涯海角的十六处秘境：海上仙山、沉没的古城、沉睡的龙……现在只能远望；日后的副本、秘藏与奇遇都落在这里。
     位置来自地图的控制图（art/land/<地区>.js 的 isles：键 → [x, y, 地基半径]），画在 art/land/isles.js（一处一幅）。
     SG.Isles.LIST[key]         { name, tale, tag, glow }
     SG.Isles.state(key)        'sealed'（日后：G.isles[key]）
     SG.Isles.ready()           画已备好？  SG.Isles.load() → Promise
     SG.Isles.mesh(land)        立着的画（paint-map.js 挂上）；SG.Isles.places(land) → [{ key, x, y, z, w, h }]
     SG.Isles.update(dt, rig)   每帧：名牌、指着的一处；SG.Isles.tap(x, y) → 点中了一处吗
   ========================================================================== */
(function () {
  const SG = window.SG;
  if (!SG || SG.Isles) return;
  const LIST = {
    penglai: { name: '蓬莱', tale: '海上仙山，不死药生于此。', glow: [0.55, 1.0, 0.80] },
    fangzhang: { name: '方丈', tale: '群龙所聚，铜门千年未开。', glow: [0.45, 1.0, 0.70] },
    yingzhou: { name: '瀛洲', tale: '玉泉如酒，饮者忘忧。', glow: [0.45, 0.95, 1.0] },
    fusang: { name: '扶桑', tale: '日出之处，金乌栖于神木。', glow: [1.0, 0.80, 0.35] },
    guixu: { name: '归墟', tale: '众水所归，无底之谷。', glow: [0.62, 0.50, 1.0] },
    yanzhou: { name: '炎洲', tale: '山火不灭，古兵铸于其中。', glow: [1.0, 0.48, 0.22] },
    jiaoren: { name: '鲛人宫', tale: '鲛人泣泪成珠，夜织水绡。', glow: [1.0, 0.58, 0.62] },
    xuangui: { name: '玄龟', tale: '背负灵山，漂流四海。', glow: [0.55, 0.95, 0.60], swim: true },
    atlantis: { name: '亚特兰蒂斯', tale: '一日一夜之间，沉于西海。', glow: [0.55, 0.90, 0.95] },
    hesperides: { name: '金苹果园', tale: '巨蟒盘树而眠，守着金苹果。', glow: [1.0, 0.86, 0.40] },
    thule: { name: '图勒', tale: '极北之地，半年为昼，半年为夜。', glow: [0.60, 0.86, 1.0] },
    zhulong: { name: '烛龙', tale: '睁眼为昼，闭眼为夜。', glow: [1.0, 0.45, 0.32] },
    pengchao: { name: '大鹏巢', tale: '翼若垂天之云，一卵大如屋。', glow: [1.0, 0.88, 0.62] },
    luocha: { name: '罗刹国', tale: '夜叉所居，商船莫近。', glow: [1.0, 0.36, 0.26] },
    chenzhou: { name: '沉船墓场', tale: '一盏鬼灯，引船触礁。', glow: [0.52, 1.0, 0.60] },
    kunlun: { name: '昆仑', tale: '西王母之国，仙桃三千年一熟。', glow: [1.0, 0.78, 0.60] },
  };
  const SPREAD = 11.8, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  let tex = null, at = null, wait = null, now = null, hov = null, pin = null, card = null, layer = null, tags = null, held = '';

  const load = () => wait || (wait = (async () => { await SG.Land.file('isles'); at = SG.Land.store['isles-at']; tex = await SG.Land.picture('isles', { alpha: true }); })().catch(e => { wait = null; console.warn('isles: ' + (e && e.message)); }));
  const ready = () => !!tex;
  function places(L) {
    const I = L.meta.isles || {}, out = [];
    for (const k in I) if (LIST[k] && at && at.at[k]) { const r = at.at[k], w = SPREAD * r[2] / 500, h = w * r[3] / r[2]; out.push({ key: k, x: I[k][0], y: LIST[k].swim ? 0 : Math.max(0, L.surfaceY(I[k][0], I[k][1])), z: -I[k][1], w, h, swim: !!LIST[k].swim }); }
    return out;
  }
  // 每处两张：身下一团光、立着的画。一律正对镜头，深浅取它前面一点的地方，不会被自己的地面吃掉
  function mesh(L) {
    now = null; const P = places(L); if (!P.length || !tex) return null;
    const c = [], q = [], uv = [], gl = [], I = [], S = at.size, pad = 1.5;
    P.forEach((p, i) => { const r = at.at[p.key], g = LIST[p.key].glow; for (let t = 0; t < 2; t++) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const o = c.length / 3; if (!a && !b) I.push(o, o + 1, o + 2, o + 2, o + 1, o + 3);
      c.push(p.x, p.y, p.z); if (t) { q.push((a - 0.5) * p.w, (b - 0.36) * p.h); uv.push((r[0] + a * r[2]) / S[0], (r[1] + (1 - b) * r[3]) / S[1]); } else { q.push((a - 0.5) * p.w * pad, (b - 0.5) * p.h * pad * 1.1); uv.push(a, b); }
      gl.push(g[0], g[1], g[2], (i + 1) * (t ? 1 : -1));
    } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('q', new THREE.Float32BufferAttribute(q, 2)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('gl', new THREE.Float32BufferAttribute(gl, 4)); g.setIndex(I);
    const mat = SG.Land.shader(`attribute vec2 q; attribute vec4 gl; uniform vec4 io; uniform float pmT; varying vec2 vUv; varying vec4 vG; varying vec3 vW; varying float vH;
void main() {
  float id = abs( gl.w ); vUv = uv; vG = gl; vH = abs( id - io.x ) < 0.5 ? io.y : 0.0; vec3 c = position;
  if ( abs( id - io.w ) < 0.5 ) c += vec3( - 5.0 * sin( pmT * 0.045 ), 0.06 * sin( pmT * 1.1 ), 1.8 * sin( pmT * 0.09 ) );    // 玄龟慢慢地游
  vec3 r = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ), u = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] ), n = vec3( viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2] );
  float k = io.z * ( 1.0 + 0.05 * vH ); vec3 p = c + ( r * q.x + u * q.y ) * k; vW = c; gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
  vec4 d = projectionMatrix * viewMatrix * vec4( c + n * ( gl.w > 0.0 ? 5.2 : 13.0 ) * k, 1.0 ); gl_Position.z = d.z / d.w * gl_Position.w;
}`, `
uniform sampler2D tI; varying vec2 vUv; varying vec4 vG; varying vec3 vW; varying float vH;
void main() {
  float s = 0.5 + 0.5 * sin( pmT * 0.8 + vG.w * 2.1 );
  if ( vG.w < 0.0 ) { vec2 d = ( vUv - 0.5 ) * 2.0; float a = pow( max( 0.0, 1.0 - dot( d, d ) ), 2.0 ) * ( 0.20 + 0.10 * s + 0.28 * vH + 0.16 * pmNit ); vec3 g = mix( vG.rgb, vec3( 1.0 ), 0.12 ); gl_FragColor = vec4( g * a, a * 0.35 ); return; }
  vec4 c = texture2D( tI, vUv, -0.4 ); if ( c.a < 0.01 ) discard;
  vec3 k = c.rgb / max( c.a, 0.001 ); k = pmDrift( k, pmG( vW ) ) * mix( pmTint, vec3( 1.0 ), 0.25 * pmNit ) * ( 1.0 + 0.16 * vH ) + vG.rgb * k * ( 0.05 * s + 0.30 * pmNit ); k = pmFar( k, vW );
  gl_FragColor = vec4( k * c.a, c.a );
}`, Object.assign({}, SG.Land.BLEND), { tI: { value: tex }, io: { value: new THREE.Vector4(-1, 0, 1, P.findIndex(p => p.swim) + 1 || -9) } });
    const m = new THREE.Mesh(g, mat); m.name = 'PmIsles'; m.frustumCulled = false; m.renderOrder = 4; now = { P, m, glow: 0 }; hov = pin = null; drop(); return m;
  }

  // ---------------------------------------------------------------- 名牌与小卡 --
  function drop() { if (layer) { layer.remove(); layer = null; tags = null; } if (card) { card.remove(); card = null; held = ''; } }
  const px = rig => innerHeight / (2 * Math.tan(17 * Math.PI / 180) * rig.distance), _p = new THREE.Vector3();
  function spot(p, rig) {
    const t = SG.Land.U.pmT.value, k = now.m.material.uniforms.io.value.z; _p.set(p.x, p.y, p.z); if (p.swim) { _p.x -= 5 * Math.sin(t * 0.045); _p.z += 1.8 * Math.sin(t * 0.09); }
    const s = SG.Gfx.worldToScreen(_p), u = px(rig) * k; return { x: s.x, y: s.y - 0.14 * p.h * u, w: p.w * u / 2, h: p.h * u / 2, on: s.visible !== false && s.z !== undefined ? s.z < 1 : true };
  }
  function pick(x, y) {
    const rig = SG.Game && SG.Game.rig; if (!now || !rig || !SG.PaintMap || !SG.PaintMap.active) return null; let best = null, low = 1;
    for (const p of now.P) { const s = spot(p, rig), a = (x - s.x) / Math.max(16, s.w * 0.95), b = (y - s.y) / Math.max(16, s.h * 0.95), d = a * a + b * b; if (s.on && d < low) { low = d; best = p; } }
    return best;
  }
  // 小卡上的画：从整幅里裁出来
  const shots = new Map();
  function pic(k) {
    if (!shots.has(k)) shots.set(k, (async () => {
      const d = SG.Land.store.isles, r = at.at[k]; if (!d) return null;
      const bm = await createImageBitmap(new Blob([SG.Land.bytes(d.slice(d.indexOf(',') + 1))], { type: 'image/webp' }), r[0], r[1], r[2], r[3]), c = document.createElement('canvas');
      c.width = r[2]; c.height = r[3]; c.getContext('2d').drawImage(bm, 0, 0); if (bm.close) bm.close(); return c;
    })().catch(() => null));
    return shots.get(k);
  }
  const state = k => (SG.G && SG.G.isles && SG.G.isles[k]) || 'sealed';
  function show(p, rig) {
    const hud = SG.Shell && SG.Shell.hud; if (!p || !hud || !hud.isConnected || (SG.UI.anyModal && SG.UI.anyModal())) { if (card) card.classList.remove('is-on'); held = ''; return; }
    const d = LIST[p.key];
    if (!card) { card = document.createElement('div'); card.className = 'sg-cc sg-isle'; }
    if (card.parentNode !== hud) hud.appendChild(card);
    if (held !== p.key) {
      held = p.key; card.style.setProperty('--fc', 'rgb(' + d.glow.map(v => Math.round(v * 205)).join() + ')');
      card.innerHTML = '<div class="sg-isle-pic"></div><b class="sg-cc-n">' + d.name + '</b><p>' + d.tale + '</p><small>' + (state(p.key) === 'sealed' ? '传说之地 · 尚未开启' : '传说之地') + '</small>';
      pic(p.key).then(c => { if (c && held === p.key) card.firstChild.replaceChildren(c); });
    }
    card.classList.add('is-on');
    const s = spot(p, rig); if (!s.on || s.x < -20 || s.x > innerWidth + 20 || s.y < -20 || s.y > innerHeight + 20) { card.classList.remove('is-on'); held = ''; if (p === pin) pin = null; return; }
    const W = card.offsetWidth, H = card.offsetHeight, g = Math.max(18, s.w) + 14, x = s.x + g + W < innerWidth - 8 ? s.x + g : s.x - g - W, y = clamp(s.y - H * 0.5, 86, Math.max(86, innerHeight - H - 8));
    card.style.transform = 'translate(' + Math.round(clamp(x, 8, innerWidth - W - 8)) + 'px,' + Math.round(y) + 'px)';
  }
  function names(rig) {
    const hud = SG.Shell && SG.Shell.hud; if (!hud) return;
    if (!layer) { layer = document.createElement('div'); layer.className = 'sg-isle-names'; tags = now.P.map(p => { const e = document.createElement('span'); e.textContent = LIST[p.key].name; layer.appendChild(e); return { e, k: '' }; }); }
    if (layer.parentNode !== hud) hud.insertBefore(layer, hud.firstChild);
    const a = 1 - smooth(250, 420, rig.distance);
    now.P.forEach((p, i) => { const s = spot(p, rig), v = a > 0.02 && s.on && s.x > -80 && s.x < innerWidth + 80 && s.y > -80 && s.y < innerHeight + 60, T = tags[i], k = v ? Math.round(s.x) + ',' + Math.round(s.y + s.h * 1.13) + ',' + a.toFixed(2) : ''; if (k === T.k) return; T.k = k; T.e.style.display = v ? 'block' : 'none'; if (v) { const q = k.split(','); T.e.style.transform = 'translate(' + q[0] + 'px,' + q[1] + 'px) translate(-50%,0)'; T.e.style.opacity = a; } });
  }
  function update(dt, rig, ptr, city) {
    if (!now) return;
    const u = now.m.material.uniforms.io.value; u.z = 1 + 1.3 * smooth(240, 900, rig.distance);
    if (ptr) { if (ptr.move) { const p = ptr.on && city < 0 && !rig._dragging && rig.inputEnabled ? pick(ptr.x, ptr.y) : null; if (p !== hov) { hov = p; SG.Gfx.renderer.domElement.style.cursor = p ? 'pointer' : city >= 0 ? 'pointer' : ''; } } }
    if (pin && (rig._dragging || rig._hand)) pin = null;
    const f = pin || hov; if (f) { const id = now.P.indexOf(f) + 1; if (u.x !== id) { u.x = id; now.glow = Math.min(now.glow, 0.2); } }
    now.glow += ((f ? 1 : 0) - now.glow) * (1 - Math.exp(-dt * 8)); u.y = now.glow; if (!f && now.glow < 0.01) u.x = -1;
    names(rig); show(f, rig);
  }
  function tap(x, y) { const p = pick(x, y); if (!p) { pin = null; return false; } pin = p; const rig = SG.Game.rig; if (rig.distance > 75) rig.flyTo(p.x, -p.z, 58); return true; }
  SG.Isles = { LIST, load, ready, mesh, places, state, update, tap, pick, drop, get list() { return now ? now.P : []; } };
})();
