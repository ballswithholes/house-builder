'use strict';
/* Character reference export (runs inside export.html, which loads every game module but never boots the game).
   window.CE.list()            → [{ id, name }] every character of both scenarios (world order first, then classic-only)
   window.CE.exportOne(id, o)  → { slug, data, files: { 'model.glb': base64, 'portrait.png': dataURL, 'view-*.png': dataURL } }
   The game's own code builds each figure (SG.Figure.general), so the looks are exactly what the game shows. */
(function () {
  const CE = (window.CE = {});
  const PX_PER_M = 230;            // all turnaround views share one scale, so heights compare across characters
  const VIEW = 820;                // square view, feet on a fixed baseline
  const BASE_Y = 34;               // px from the bottom edge to the ground line
  const CULTURE_EN = {
    han: 'Han Chinese', nanman: 'Nanman (southern tribes)', wa: 'Wa (ancient Japan)', yi: 'Yi / southwest tribes', korea: 'Korean kingdoms',
    steppe: 'Steppe nomads', seasia: 'Southeast Asia', tarim: 'Tarim Basin city-states', kushan: 'Kushan', persia: 'Parthia / Persia',
    arab: 'Arabia', roman: 'Rome', celt: 'Celtic', german: 'Germanic', sarmatian: 'Sarmatian', india: 'India', africa: 'Africa (Aksum / Kush)', moor: 'Mauretania (Moors)',
  };
  let games = null, roster = null, R = null;

  function newGame(sid) {
    const S = SG.Scenarios[sid];
    SG.ScenarioData = S;
    return SG.GameState.newGame(S.Factions[0].split('|')[0], sid);
  }
  function ensure() {
    if (games) return games;
    games = { world: newGame('world'), classic: newGame('classic') };
    const seen = new Map();
    roster = [];
    for (const sid of ['world', 'classic']) for (const g of games[sid].generals) {
      if (seen.has(g.name)) continue;
      seen.set(g.name, roster.length);
      roster.push({ id: roster.length + 1, name: g.name });
    }
    return games;
  }
  CE.list = () => { ensure(); return roster.slice(); };

  // ------------------------------------------------------------------ data --
  const hex = c => (typeof c === 'string' ? c : c && c.isColor ? '#' + c.getHexString() : Array.isArray(c) ? null : c == null ? null : String(c));
  function plain(o, depth) {
    depth = depth || 0;
    if (o == null || typeof o === 'number' || typeof o === 'boolean') return o;
    if (typeof o === 'string') return o;
    if (typeof o === 'function') return undefined;
    if (o.isColor) return '#' + o.getHexString();
    if (o.isVector3) return [o.x, o.y, o.z].map(v => +v.toFixed(4));
    if (depth > 6) return undefined;
    if (Array.isArray(o)) return o.map(v => plain(v, depth + 1));
    const r = {};
    for (const [k, v] of Object.entries(o)) { const p = plain(v, depth + 1); if (p !== undefined) r[k] = p; }
    return r;
  }
  const round = (v, n) => (typeof v === 'number' ? +v.toFixed(n == null ? 3 : n) : v);
  function scenarioRow(sid, name) {
    const G = games[sid], g = G.generals.find(x => x.name === name);
    if (!g) return null;
    const f = G.factions[g.faction], c = G.cities[g.city];
    const ruler = f && typeof G.ruler === 'function' && G.ruler(f.id) === g;
    let gear = {};
    try {
      SG.G = G;
      for (const sl of ['weapon', 'offhand', 'armour', 'helmet', 'mount', 'treasure']) {
        const it = SG.Gear.item(g, sl);
        if (it) gear[sl] = { id: it.id, name: it.name, nameEn: tr(it.name), rarity: it.rarity, kind: it.kind || it.type || null, stats: plain(it.stats || it.mods || null), desc: it.desc || null };
      }
    } catch (e) { gear = { error: String(e) }; }
    return {
      scenario: sid, scenarioTitle: G === games.world ? SG.Scenarios.world.Title : SG.Scenarios.classic.Title,
      faction: f ? { key: f.key, name: f.name, color: f.color, isRuler: !!ruler } : null,
      city: c ? c.name : null,
      stats: { war: g.war, intel: g.intel, pol: g.pol, loyalty: g.loyalty, troops: g.troops, training: g.training, level: g.level },
      tactics: g.tactics || [], specials: g.specials || [], gear,
      _g: g, _G: G,
    };
  }
  function tr(s) { try { const D = SG.I18nEn || {}; const t = (D.exact && D.exact[s]) || (D.names && D.names[s]); return t || null; } catch (e) { return null; } }

  function charData(name) {
    ensure();
    const rows = ['world', 'classic'].map(sid => scenarioRow(sid, name)).filter(Boolean);
    const main = rows[0], g = main._g;
    SG.G = main._G;
    const color = (main.faction && main.faction.color) || '#8a2a24';
    const look = SG.Figure.lookOf(g, { color });
    const W = (SG.WorldInfo || {})[name] || (window.CE_BIOS || {})[name] || {};
    let voice = null;
    try { const p = SG.Voice.profile(g); voice = { language: p.lingua, voicePack: p.pack, voice: p.voice, sex: p.sex, age: p.age, band: p.band, temper: p.temper }; } catch (e) { voice = null; }
    const sig = SG.VoiceData && SG.VoiceData.SIGNATURE && SG.VoiceData.SIGNATURE[name];
    const sp = SG.SpecialsData && SG.SpecialsData.get ? SG.SpecialsData.get(name) : null;
    let duelLook = null;
    try { duelLook = SG.DuelGame && SG.DuelGame.lookOf ? plain(SG.DuelGame.lookOf(g)) : null; } catch (e) { duelLook = null; }
    let weaponInfo = null;
    try {
      if (look.weapon) { const m = SG.Figure.weapon(look.weapon, { lod: 'mid', shadow: false }); const w = m.userData.weapon; weaponInfo = { id: w.id, name: w.name, nameEn: tr(w.name), style: w.style, length_m: round(w.len, 2) }; m.userData.dispose(); }
    } catch (e) { weaponInfo = { id: look.weapon }; }
    const fc = SG.FightChars ? Object.values(SG.FightChars).find(c => c && c.name === name) : null;
    const of = (look.spec && look.spec.outfit) || {};
    const data = {
      name, nameEn: tr(name), fullName: W.full || null, nativeName: W.orig || null, role: W.role || null,
      history: W.note || null, gameLiberties: W.liberty || null,
      historicity: W.attested === 'yes' ? 'historical' : W.attested === 'novel' ? 'Romance of the Three Kingdoms (fiction)' : W.attested === 'game' ? 'original game character' : (W.attested || null),
      bioSource: W.note ? (W.source === 'export' ? 'written for this export' : 'game (SG.WorldInfo)') : null,
      sex: look.sex === 'f' ? 'female' : 'male', born: W.born != null ? W.born : (SG.GeneralBorn && SG.GeneralBorn[name]) || null, died: W.died != null ? W.died : null, ageAtStart: look.age,
      culture: look.culture, cultureEn: CULTURE_EN[look.culture] || CULTURE_EN[SG.cultureBase ? SG.cultureBase(look.culture) : 'han'] || look.culture,
      body: { height_m: null, heightScale: round(look.height), build: round(look.build), fat: round(look.fat), skin: look.skin },
      appearance: {
        headStyle: look.headStyle, hair: plain(look.hair), beard: plain(look.beard), mustache: plain(look.mus), headwear: plain(look.hat),
        accessories: plain(look.acc), marks: plain(look.marks),
        outfit: { type: of.type || null, layers: plain(look.L) },
        colors: Object.assign({}, plain(look.C), { faction: color }),
        backBow: !!look.backBow, quiver: !!look.quiver, ribbons: plain(look.ribbons),
      },
      weapon: weaponInfo, shield: plain(look.shield),
      duelLook,
      signatureLine: sig ? { language: sig.lingua, text: sig.text, zh: sig.zh || null } : null,
      signatureSpecial: sp ? plain(sp) : null,
      voice,
      scenarios: rows.map(r => { const o = Object.assign({}, r); delete o._g; delete o._G; return o; }),
      duelMode: fc ? plain({ id: fc.id, kind: fc.kind, kindName: fc.kindName, size: fc.size, war: fc.war, intel: fc.intel, fps: 60, moves: fc.moves }) : null,
    };
    return { data, g, look, color };
  }

  // ------------------------------------------------------------------ render --
  function renderer() {
    if (R) return R;
    const cv = document.createElement('canvas');
    cv.width = cv.height = VIEW;
    const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1); r.setSize(VIEW, VIEW, false);
    r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    const MO = (SG.DuelInk && SG.DuelInk.MOODS && SG.DuelInk.MOODS.day) || { hemiS: '#f6efe0', hemiG: '#8f8270', hemiI: 0.62, key: '#fff3dc', keyI: 0.95, rim: '#ffffff', rimI: 0.35 };
    const hemi = new THREE.HemisphereLight(new THREE.Color(MO.hemiS), new THREE.Color(MO.hemiG), Math.PI * MO.hemiI);
    const key = new THREE.DirectionalLight(new THREE.Color(MO.key), Math.PI * MO.keyI);
    const rim = new THREE.DirectionalLight(new THREE.Color(MO.rim), Math.PI * MO.rimI);
    key.position.set(-6, 10, 9); rim.position.set(5, 5, -9); rim.target.position.set(0, 1, 0);
    scene.add(hemi, key, key.target, rim, rim.target);
    const half = VIEW / 2 / PX_PER_M;
    const cam = new THREE.OrthographicCamera(-half, half, VIEW / PX_PER_M - BASE_Y / PX_PER_M, -BASE_Y / PX_PER_M, 0.1, 100);
    cam.position.set(0, 0, 30); cam.lookAt(0, 0, 0);
    R = { cv, r, scene, cam, key };
    return R;
  }
  const VIEWS = [['front', 0], ['three-quarter', -32], ['side', -90], ['back', 180]];
  function snapshot() { const c = document.createElement('canvas'); c.width = c.height = VIEW; c.getContext('2d').drawImage(R.cv, 0, 0); return c.toDataURL('image/png'); }

  function renderViews(g, color) {
    renderer();
    const fig = SG.Figure.general(g, { lod: 'high', color, shadow: false });
    const out = {};
    let height = null, extent = null;
    try {
      fig.setPose('idle', 0, { lean: false });
      if (SG.DuelStyle && SG.DuelStyle.styleFigure) SG.DuelStyle.styleFigure(fig, 'ink2d');
      R.scene.add(fig.root);
      const LP = SG.LP;
      if (LP && LP.setViewport) LP.setViewport(VIEW, VIEW, 300 * VIEW / 820, 1.4);
      for (const [nm, deg] of VIEWS) {
        fig.root.rotation.y = deg * Math.PI / 180;
        fig.root.updateMatrixWorld(true);
        R.r.render(R.scene, R.cam);
        out['view-' + nm + '.png'] = snapshot();
      }
      // body height: top of the head (headTop socket sits 0.55 head-heights above the head centre; the skull top ≈ there) to the soles
      fig.root.rotation.y = 0; fig.root.updateMatrixWorld(true);
      const v = new THREE.Vector3();
      if (fig.sockets && fig.sockets.headTop) { fig.sockets.headTop.getWorldPosition(v); height = v.y; }
      const box = new THREE.Box3().setFromObject(fig.root, true);
      extent = { minY: round(box.min.y, 3), maxY: round(box.max.y, 3), width: round(box.max.x - box.min.x, 3) };
    } finally {
      R.scene.remove(fig.root);
      fig.dispose();
    }
    return { out, height, extent };
  }

  // ------------------------------------------------------------------ model --
  const KEEP_ATTR = new Set(['position', 'normal', 'color', 'skinIndex', 'skinWeight', 'uv']);
  function plainMaterial(m) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.0, flatShading: false });
    mat.name = (m && m.name) || 'vertex-colour';
    return mat;
  }
  function exportGlb(g, color) {
    const fig = SG.Figure.general(g, { lod: 'high', color, shadow: false });
    const root = new THREE.Group();
    root.name = 'Character';
    const made = [];
    try {
      // drop the ink-outline shells; give every mesh a fresh geometry (the template is shared) with the standard attributes only
      const drop = [];
      fig.root.traverse(o => { if (o.isMesh && (o.name === 'outline' || (o.material && o.material.side === THREE.BackSide && /outline/i.test(o.material.name || o.name)))) drop.push(o); });
      for (const o of drop) o.parent && o.parent.remove(o);
      fig.root.traverse(o => {
        if (!o.isMesh) return;
        const geo = o.geometry.clone();
        for (const k of Object.keys(geo.attributes)) if (!KEEP_ATTR.has(k)) geo.deleteAttribute(k);
        if (geo.attributes.color && geo.attributes.color.itemSize === 4) {
          const c = geo.attributes.color, a = new Float32Array(c.count * 3);
          for (let i = 0; i < c.count; i++) { a[3 * i] = c.getX(i); a[3 * i + 1] = c.getY(i); a[3 * i + 2] = c.getZ(i); }
          geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
        }
        o.geometry = geo; made.push(geo);
        o.material = Array.isArray(o.material) ? o.material.map(plainMaterial) : plainMaterial(o.material);
        o.frustumCulled = false;
      });
      fig.root.rotation.set(0, 0, 0);
      root.add(fig.root);
      root.updateMatrixWorld(true);
      return new Promise((ok, fail) => {
        new window.GLTFExporter().parse(root, buf => {
          const u = new Uint8Array(buf); let s = '';
          for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
          ok(btoa(s));
        }, err => fail(err), { binary: true, onlyVisible: true });
      });
    } finally {
      setTimeout(() => { for (const geo of made) geo.dispose(); try { fig.dispose(); } catch (e) { /* ok */ } }, 0);
    }
  }

  async function portrait(g, color) {
    if (!SG.Portrait) return null;
    const c = await SG.Portrait.canvas(g, { size: 256, scale: 1, color });
    return c.toDataURL('image/png');
  }

  CE.exportOne = async function (id, opts) {
    ensure();
    opts = opts || {};
    const ent = roster[id - 1];
    const { data, g, color } = charData(ent.name);
    const files = {};
    const rv = renderViews(g, color);
    Object.assign(files, rv.out);
    data.body.height_m = rv.height != null ? round(rv.height, 2) : null;
    data.body.extent_m = rv.extent;
    try { files['portrait.png'] = await portrait(g, color); } catch (e) { data._portraitError = String(e); }
    if (opts.glb !== false) { try { files['model.glb'] = await exportGlb(g, color); } catch (e) { data._modelError = String(e && e.message || e); } }
    const slug = String(id).padStart(4, '0') + '_' + ent.name;
    data.id = id;
    data.files = {
      model: files['model.glb'] ? 'model.glb' : null, portrait: files['portrait.png'] ? 'portrait.png' : null,
      views: VIEWS.map(v => 'view-' + v[0] + '.png'), viewScale: { pxPerMeter: PX_PER_M, size: VIEW, groundFromBottomPx: BASE_Y, camera: 'orthographic', pose: 'idle' },
    };
    return { slug, data, files };
  };
})();
