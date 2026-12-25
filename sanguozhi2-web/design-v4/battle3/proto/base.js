'use strict';
/* ==========================================================================
   Battle prototype - shared ground: loading, small maths, uniforms and shader pieces that every mesh uses.
   window.BP is the whole prototype. Everything also works from file:// (pictures live in .js files as data addresses).
   ========================================================================== */
(function () {
  const BP = window.BP = window.BP || {};
  BP.clamp = (v, a, b) => (v < a ? a : v > b ? b : v); BP.mix = (a, b, t) => a + (b - a) * t;
  BP.ease = t => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }; BP.sm = (a, b, v) => BP.ease((v - a) / (b - a));
  BP.rng = s => { let a = s | 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  BP.wrap = a => { a = a % (2 * Math.PI); return a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a; };

  // ---- language: L(english, chinese)
  const q = new URLSearchParams(location.search); let kept = null; try { kept = localStorage.getItem('bp-lang'); } catch (e) { /* private window */ }
  BP.query = q; BP.lang = q.get('lang') || kept || (/^zh/i.test(navigator.language || '') ? 'zh' : 'en');
  BP.L = (en, zh) => (BP.lang === 'zh' ? zh : en);
  BP.save = (k, v) => { try { localStorage.setItem('bp-' + k, JSON.stringify(v)); } catch (e) { /* full or private */ } };
  BP.read = (k, d) => { try { const s = localStorage.getItem('bp-' + k); return s === null ? d : JSON.parse(s); } catch (e) { return d; } };

  // ---- loading. Figures and pictures are only fetched when a battle needs them
  const ROOT = window.BP_ROOT || '../../../', wait = {};       // the game's own folders: vendor, js, art, fonts
  BP.root = ROOT;
  BP.script = u0 => { const url = window.BP_PACK ? window.BP_PACK(u0) : u0; return wait[url] || (wait[url] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = url; s.onload = ok; s.onerror = () => { delete wait[url]; no(new Error('missing ' + url)); }; document.head.appendChild(s); })); };
  BP.figs = {}; BP.poses = {}; BP.sheets = {}; BP.arms = {};
  BP.fig = (id, tex, weap, m) => { m.id = id; m.tex = tex; m.weap = weap; BP.figs[id] = m; };
  BP.pose = (id, kind, tex, m) => { m.tex = tex; BP.poses[id + (kind === 'ride' ? '-ride' : '')] = m; };
  BP.sheet = (id, tex, m) => { m.tex = tex; BP.sheets[id] = m; };
  // the city files of the game register themselves with SG.PaintCity.put: a tiny stand-in takes them
  const SG = window.SG = window.SG || {}, F = 1.25, VH = 0.165, CH = 0.645, TL = Math.atan((0.5 - VH) / F);
  SG.PaintCity = SG.PaintCity || { store: {}, extra: {}, KEY: ['farm', 'trade', 'recruit', 'train', 'appoint', 'search', 'attack', 'build', 'smith', 'houses'], F, VH, AS: 1.5, CH, TL, KD: CH * F / Math.cos(TL), put(k, v, x) { this.store[k] = v; if (x) this.extra[k] = x; }, lean: () => BP.lean, file: k => BP.script(ROOT + 'art/city/' + k + '.js') };

  const texs = new Map();
  BP.tex = (src, o) => {
    o = o || {}; const key = src.length > 400 ? src.slice(0, 80) + src.length + src.slice(-120) : src; if (texs.has(key)) return texs.get(key);
    const t = new THREE.Texture(), im = new Image(); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = o.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = BP.lean ? 2 : 6; t.generateMipmaps = o.mip !== false; if (o.mip === false) t.minFilter = THREE.LinearFilter;
    t.ready = new Promise(ok => { im.onload = () => { t.image = im; t.needsUpdate = true; ok(t); }; im.onerror = () => ok(t); }); im.src = src; texs.set(key, t); return t;
  };

  // ---- one look for everything: sun, haze, and how much of the picture is a painting (uPm 0 = 3D, 1 = painted scroll)
  const U = BP.U = {
    uUn: { value: Array.from({ length: 14 }, () => new THREE.Vector4()) }, uT: { value: 0 }, uPm: { value: 0 }, uSun: { value: new THREE.Vector3(-0.46, 0.72, 0.52).normalize() }, uSunC: { value: new THREE.Color(1.10, 1.00, 0.80) }, uAmb: { value: new THREE.Color(0.55, 0.58, 0.66) }, uGnd: { value: new THREE.Color(0.40, 0.36, 0.32) },
    uFog: { value: new THREE.Color(0.80, 0.86, 0.90) }, uFogR: { value: new THREE.Vector2(26, 62) }, tN: { value: null }, uDim: { value: 0 }, uRes: { value: new THREE.Vector2(1280, 720) }, uPap: { value: new THREE.Vector4(0, 0, 14, 11) },
    uGl: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }, uGc: { value: Array.from({ length: 4 }, () => new THREE.Vector3()) }, uGn: { value: 0 },      // up to four lights of spells and fires: place and 1 / reach², colour; how many are lit
  };
  // a small tiling noise picture: four different clouds in one
  BP.noise = () => {
    const n = 128, d = new Uint8Array(n * n * 4), R = BP.rng(7);
    for (let c = 0; c < 4; c++) { const a = new Float32Array(n * n); for (let o = 0, s = 4, w = 1; o < 5; o++, s *= 2, w *= 0.55) { const g = Array.from({ length: s * s }, R); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n * s, v = y / n * s, i = u | 0, j = v | 0, p = BP.ease(u - i), r = BP.ease(v - j), G = (a2, b) => g[(b % s) * s + a2 % s]; a[y * n + x] += w * BP.mix(BP.mix(G(i, j), G(i + 1, j), p), BP.mix(G(i, j + 1), G(i + 1, j + 1), p), r); } } let lo = 9, hi = 0; for (const v of a) { lo = Math.min(lo, v); hi = Math.max(hi, v); } for (let i = 0; i < a.length; i++) d[i * 4 + c] = (a[i] - lo) / (hi - lo) * 255; }
    const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  };
  BP.COM = `
uniform float uT, uPm, uDim; uniform vec3 uSun, uSunC, uAmb, uGnd, uFog; uniform vec2 uFogR, uRes; uniform sampler2D tN; uniform vec4 uPap; uniform vec4 uGl[4]; uniform vec3 uGc[4]; uniform float uGn;
vec3 lite( vec3 c, vec3 n, float ao, float sh ) { float l = max( dot( n, uSun ), 0.0 ); return c * ( mix( uGnd, uAmb, n.y * 0.5 + 0.5 ) * ao + uSunC * l * sh ); }
// ink and colour wash on paper. k = how strongly the thing itself turns into a painting
vec3 wash( vec3 c, vec2 fc, float k ) {
  float l = dot( c, vec3( 0.32, 0.55, 0.13 ) ), n = texture2D( tN, fc / 230.0 ).r, g = texture2D( tN, fc / 61.0 ).b; vec3 ink = mix( vec3( 0.17, 0.145, 0.12 ), vec3( 0.975, 0.945, 0.865 ), smoothstep( 0.03, 0.78, l + ( n - 0.5 ) * 0.10 ) );
  vec3 w = mix( ink, c * 1.12 + 0.05, 0.72 ); w *= 0.955 + 0.09 * g; return mix( c, w, uPm * k );
}
vec3 tall( vec3 w, float y0 ) { vec3 f = normalize( vec3( - viewMatrix[0][2], 0.0, - viewMatrix[2][2] ) + vec3( 1e-4, 0.0, 0.0 ) ); float d = clamp( viewMatrix[1][2], 0.0, 1.0 ); return w + f * max( w.y - y0, 0.0 ) * d * d * 0.55; }      // seen from above, people lean back a little so that their faces stay in view
vec3 haze( vec3 c, vec3 w ) { float d = distance( w, cameraPosition ); if ( uGn > 0.5 ) { vec3 s = vec3( 0.0 ); for ( int i = 0; i < 4; i ++ ) { vec3 e = w - uGl[ i ].xyz; float k = max( 1.0 - dot( e, e ) * uGl[ i ].w, 0.0 ); s += uGc[ i ] * k * k; } c += ( c + 0.03 ) * s; } c = mix( c, uFog, smoothstep( uFogR.x, uFogR.y, d ) * ( 1.0 - uPm ) ); return c * ( 1.0 - uDim * 0.72 ); }
`;
  BP.mat = (vs, fs, u, o) => new THREE.ShaderMaterial(Object.assign({ vertexShader: BP.COM + vs, fragmentShader: BP.COM.replace(/vec3 tall[^\n]*\n/, '') + fs, uniforms: Object.assign({}, U, u || {}), transparent: true, blending: THREE.NoBlending }, o || {}));      // everything goes into one list, drawn strictly by renderOrder: ground, city, marks on the ground, people, air
  BP.BLEND = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation };
})();
