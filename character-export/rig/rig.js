// Rig test: a static character GLB, rebound to the game's own 32-bone skeleton and driven by the game's clips.
// Nothing here touches the game; its scripts are only loaded to build the matching general's figure and sample clips.
// URL: rig.html?glb=<path to .glb>&general=<game name, e.g. 吕布>&weapon=<node-name regex>&skin=<material-name regex>
// Assumes the model is in the game's frame (metres, Y up, facing +Z, feet at y=0) with a pole weapon in the right fist.
import { GLTFLoader } from './GLTFLoader.js';
const THREE = window.THREE;
const V = 720, W = 1200, PPM = 225, FLOOR = 40;          // canvas size, pixels per metre, floor line from the bottom
const st = {};
const Q = new URLSearchParams(location.search);
const OPT = { glb: Q.get('glb') || '../out/rigtest/LuBu-T3.glb', general: Q.get('general') || '吕布', weapon: new RegExp(Q.get('weapon') || 'Sky.?Piercer|weapon', 'i'), skin: new RegExp(Q.get('skin') || 'skin', 'i') };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const r3 = v => Math.round(v * 1000) / 1000;
const vec = o => { const v = new THREE.Vector3(); o.getWorldPosition(v); return [r3(v.x), r3(v.y), r3(v.z)]; };

async function waitSG() {
  for (let i = 0; i < 600; i++) { if (window.SG && SG.Figure && SG.Scenarios && SG.GameState && SG.LP) return; await sleep(50); }
  throw new Error('game scripts not ready');
}

function mkRenderer() {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = V; document.body.appendChild(cv);
  const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: false, preserveDrawingBuffer: true });
  r.setPixelRatio(1); r.setSize(W, V, false);
  r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.setClearColor(0xf1ece2, 1);
  const scene = new THREE.Scene();
  const MO = (SG.DuelInk && SG.DuelInk.MOODS && SG.DuelInk.MOODS.day) || { hemiS: '#f6efe0', hemiG: '#8f8270', hemiI: 0.62, key: '#fff3dc', keyI: 0.95, rim: '#ffffff', rimI: 0.35 };
  const hemi = new THREE.HemisphereLight(new THREE.Color(MO.hemiS), new THREE.Color(MO.hemiG), Math.PI * MO.hemiI);
  const key = new THREE.DirectionalLight(new THREE.Color(MO.key), Math.PI * MO.keyI);
  const rim = new THREE.DirectionalLight(new THREE.Color(MO.rim), Math.PI * MO.rimI);
  key.position.set(-6, 10, 9); rim.position.set(5, 5, -9); rim.target.position.set(0, 1, 0);
  scene.add(hemi, key, key.target, rim, rim.target);
  const half = W / 2 / PPM;
  const cam = new THREE.OrthographicCamera(-half, half, (V - FLOOR) / PPM, -FLOOR / PPM, 0.1, 100);
  cam.position.set(0, 0, 30); cam.lookAt(0, 0, 0);
  // ground line
  const gl = new THREE.Mesh(new THREE.PlaneGeometry(40, 0.012), new THREE.MeshBasicMaterial({ color: 0x9a8f80 }));
  gl.position.set(0, -0.006, -5); scene.add(gl);
  if (SG.LP && SG.LP.setViewport) SG.LP.setViewport(W, V, 1080, 1.0);   // the game's own full-screen ink width
  Object.assign(st, { cv, r, scene, cam });
}

function shot() { st.r.render(st.scene, st.cam); return st.cv.toDataURL('image/png'); }

async function setup() {
  await waitSG();
  mkRenderer();
  const S = SG.Scenarios.classic; SG.ScenarioData = S;
  const G = SG.GameState.newGame(S.Factions[0].split('|')[0], 'classic'); SG.G = G;
  const g = G.generals.find(x => x.name === OPT.general);
  if (!g) throw new Error('no general named ' + OPT.general);
  const f = (G.factions || []).find(x => x.key === g.faction || x.id === g.faction || x.name === g.faction);
  st.g = g; st.color = (f && f.color) || '#8a2a24';
  const gltf = await new GLTFLoader().loadAsync(OPT.glb);
  st.gltf = gltf;
  return { faction: f ? f.name : g.faction, color: st.color };
}

function gameFig(pose) {
  const fig = SG.Figure.general(st.g, { lod: 'high', color: st.color, shadow: false });
  fig.setPose(pose || 'idle', 0, { lean: false });
  fig.root.updateMatrixWorld(true);
  return fig;
}

// the user's materials as authored, shown unlit (the textures are painted, light included)
function userMaterial(m) {
  const o = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, name: m.name });
  if (m.map) { o.map = m.map; o.map.colorSpace = THREE.NoColorSpace; o.map.needsUpdate = true; o.color.setRGB(1, 1, 1); }
  else { o.color.copy(m.color).convertLinearToSRGB(); }
  if (m.map && m.color) { const c = m.color.clone().convertLinearToSRGB(); o.color.copy(c); }
  return o;
}

function userParts() {
  const body = [], weapon = [];
  st.gltf.scene.updateMatrixWorld(true);
  st.gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    let p = o, isW = false;
    while (p) { if (OPT.weapon.test(p.name)) isW = true; p = p.parent; }
    (isW ? weapon : body).push(o);
  });
  if (!weapon.length) {
    const tops = st.gltf.scene.children.length === 1 ? st.gltf.scene.children[0].children : st.gltf.scene.children;
    const size = o => { let n = 0; o.traverse(m => { if (m.isMesh) n += m.geometry.attributes.position.count; }); return n; };
    const cand = tops.filter(o => size(o) > 0).sort((p, q) => size(p) - size(q));
    if (cand.length >= 2) { const w = new Set(); cand[0].traverse(m => { if (m.isMesh) w.add(m); }); return { body: body.filter(m => !w.has(m)), weapon: [...w] }; }
  }
  return { body, weapon };
}


function snap() { st.r.render(st.scene, st.cam); const c = document.createElement('canvas'); c.width = W; c.height = V; c.getContext('2d').drawImage(st.cv, 0, 0); return c; }
function pair(cs, scale, crop) { scale = scale || 0.75; crop = crop || [0, W]; const cw = crop[1] - crop[0], w = Math.round(cw * scale), h = Math.round(V * scale); const c = document.createElement('canvas'); c.width = w * cs.length; c.height = h; const x = c.getContext('2d'); cs.forEach((s, i) => x.drawImage(s, crop[0], 0, cw, V, i * w, 0, w, h)); return c.toDataURL('image/png'); }
// game skeleton as lines (drawn on top), joints as dots
function boneLines(fig) {
  const pts = [], g = new THREE.Group();
  const lineMat = new THREE.LineBasicMaterial({ color: 0x0050ff, depthTest: false, transparent: true });
  const live = [];
  for (const b of fig._bones) if (b.parent && b.parent.isBone && !/^(sh|dl)[LR]$/.test(b.name)) live.push(b);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(live.length * 6), 3));
  const ls = new THREE.LineSegments(geo, lineMat); ls.renderOrder = 10; ls.frustumCulled = false;
  ls.onBeforeRender = () => { const a = geo.attributes.position.array, v = new THREE.Vector3(), inv = new THREE.Matrix4().copy(ls.matrixWorld).invert(); live.forEach((b, i) => { b.getWorldPosition(v).applyMatrix4(inv); a.set([v.x, v.y, v.z], i * 6); b.parent.getWorldPosition(v).applyMatrix4(inv); a.set([v.x, v.y, v.z], i * 6 + 3); }); geo.attributes.position.needsUpdate = true; };
  g.add(ls);
  return g;
}

// ---------------------------------------------------------------- stage 1: where things are
function diag() {
  const fig = gameFig('idle');
  const B = fig.bones, out = { rootScale: fig.root.scale.toArray().map(r3), bones: {}, sockets: {} };
  for (const k of Object.keys(B)) out.bones[k] = vec(B[k]);
  for (const k of Object.keys(fig.sockets)) out.sockets[k] = vec(fig.sockets[k]);
  const gb = new THREE.Box3().setFromObject(fig.mesh, true);
  out.gameBody = { min: gb.min.toArray().map(r3), max: gb.max.toArray().map(r3) };
  out.gameMeshes = []; fig.root.traverse(o => { if (o.isMesh) out.gameMeshes.push([o.name, o.isSkinnedMesh ? 'skinned' : 'mesh', o.geometry.attributes.position.count, o.visible]); });
  const { body, weapon } = userParts();
  const per = {};
  const v = new THREE.Vector3();
  for (const m of body.concat(weapon)) {
    const nm = (m.material && m.material.name) || m.name, pos = m.geometry.attributes.position;
    const e = per[nm] || (per[nm] = { n: 0, min: [9, 9, 9], max: [-9, -9, -9], sum: [0, 0, 0], tex: !!(m.material && m.material.map), w: weapon.includes(m) });
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      const a = v.toArray();
      for (let j = 0; j < 3; j++) { e.min[j] = Math.min(e.min[j], a[j]); e.max[j] = Math.max(e.max[j], a[j]); e.sum[j] += a[j]; }
      e.n++;
    }
  }
  for (const k in per) { const e = per[k]; e.min = e.min.map(r3); e.max = e.max.map(r3); e.c = e.sum.map(s => r3(s / e.n)); delete e.sum; }
  out.user = per;
  // skin clusters: hands and face
  const cl = { R: [], L: [], F: [] };
  for (const m of body) {
    if (!OPT.skin.test(m.material.name)) continue;
    const pos = m.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      if (v.y > 1.45) cl.F.push(v.clone()); else if (v.x < -0.15) cl.R.push(v.clone()); else if (v.x > 0.15) cl.L.push(v.clone());
    }
  }
  out.skin = {};
  for (const k in cl) { const a = cl[k]; if (!a.length) continue; const b = new THREE.Box3().setFromPoints(a), c = new THREE.Vector3(); a.forEach(p => c.add(p)); c.divideScalar(a.length); out.skin[k] = { n: a.length, c: c.toArray().map(r3), min: b.min.toArray().map(r3), max: b.max.toArray().map(r3) }; }
  fig.dispose();
  return out;
}

// overlay: game figure solid, the user's model translucent on top, front and side
function overlay() {
  const fig = gameFig('idle');
  const holder = new THREE.Group(); st.scene.add(holder);
  holder.add(fig.root);
  const um = st.gltf.scene.clone(true);
  um.traverse(o => { if (o.isMesh) { const m = userMaterial(o.material); m.transparent = true; m.opacity = 0.45; m.depthWrite = false; m.depthTest = false; o.material = m; o.renderOrder = 5; } });
  holder.add(um);
  holder.add(boneLines(fig));
  const out = { pair: pair([0, -90].map(deg => { holder.rotation.y = deg * Math.PI / 180; holder.updateMatrixWorld(true); return snap(); })) };
  st.scene.remove(holder); fig.dispose();
  return out;
}


// ---------------------------------------------------------------- stage 2: retarget
const wp = o => { const v = new THREE.Vector3(); o.getWorldPosition(v); return v; };
const wq = o => { const q = new THREE.Quaternion(); o.getWorldQuaternion(q); return q; };
function rotWorld(b, dq) { const qp = wq(b.parent); b.quaternion.premultiply(qp.clone().invert().multiply(dq).multiply(qp)); b.updateMatrixWorld(true); }
function setWorldQuat(b, q) { b.quaternion.copy(wq(b.parent).invert().multiply(q)); b.updateMatrixWorld(true); }
function twoBone(up, fore, hand, T, pole) {
  const S = wp(up), E = wp(fore), W = wp(hand);
  const l1 = S.distanceTo(E), l2 = E.distanceTo(W);
  const dRaw = S.distanceTo(T), d = Math.min(Math.max(dRaw, Math.abs(l1 - l2) + 1e-3), l1 + l2 - 1e-3);
  const dir = T.clone().sub(S).normalize();
  const cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const perp = p => { const v = p.clone().sub(S); return v.sub(dir.clone().multiplyScalar(v.dot(dir))); };
  let pv = perp(pole); if (pv.lengthSq() < 1e-8) pv = perp(E); pv.normalize();
  const E2 = S.clone().addScaledVector(dir, l1 * cosA).addScaledVector(pv, l1 * sinA);
  rotWorld(up, new THREE.Quaternion().setFromUnitVectors(E.clone().sub(S).normalize(), E2.clone().sub(S).normalize()));
  const E3 = wp(fore), W3 = wp(hand);
  rotWorld(fore, new THREE.Quaternion().setFromUnitVectors(W3.clone().sub(E3).normalize(), T.clone().sub(E3).normalize()));
  return { reach: r3(l1 + l2), need: r3(dRaw), miss: r3(wp(hand).distanceTo(T)) };
}
// long axis of a pole weapon: a = shaft direction (toward the wider, bladed end), c = a point on the shaft line, s = blade spread direction
function poleFrame(pts) {
  const n = pts.length, m = new THREE.Vector3(); pts.forEach(p => m.add(p)); m.divideScalar(n);
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of pts) { const d = [p.x - m.x, p.y - m.y, p.z - m.z]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i][j] += d[i] * d[j]; }
  let a = new THREE.Vector3(0.3, 1, 0.2).normalize();
  for (let it = 0; it < 60; it++) { const x = [a.x, a.y, a.z], y = [0, 1, 2].map(i => C[i][0] * x[0] + C[i][1] * x[1] + C[i][2] * x[2]); a.set(y[0], y[1], y[2]).normalize(); }
  const ts = pts.map(p => p.clone().sub(m).dot(a)); let t0 = Math.min(...ts), t1 = Math.max(...ts);
  const L = t1 - t0, perpOf = (p, t) => p.clone().sub(m).addScaledVector(a, -t);
  const spread = (lo, hi) => { let s = 0, k = 0; pts.forEach((p, i) => { if (ts[i] >= lo && ts[i] <= hi) { s += perpOf(p, ts[i]).lengthSq(); k++; } }); return k ? s / k : 0; };
  if (spread(t0, t0 + 0.2 * L) > spread(t1 - 0.2 * L, t1)) { a.negate(); for (let i = 0; i < n; i++) ts[i] = -ts[i]; [t0, t1] = [-t1, -t0]; }
  // shaft line through the middle section
  const c = new THREE.Vector3(); let k = 0;
  pts.forEach((p, i) => { if (ts[i] > t0 + 0.3 * L && ts[i] < t0 + 0.6 * L) { c.add(perpOf(p, ts[i])); k++; } });
  c.divideScalar(Math.max(1, k)).add(m);
  // blade spread at the top end
  const R = []; pts.forEach((p, i) => { if (ts[i] > t1 - 0.22 * L) R.push(p.clone().sub(c).addScaledVector(a, -p.clone().sub(c).dot(a))); });
  const D = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const r of R) { const d = [r.x, r.y, r.z]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) D[i][j] += d[i] * d[j]; }
  let s = new THREE.Vector3(1, 0.1, 0.1); s.addScaledVector(a, -s.dot(a)).normalize();
  for (let it = 0; it < 60; it++) { const x = [s.x, s.y, s.z], y = [0, 1, 2].map(i => D[i][0] * x[0] + D[i][1] * x[1] + D[i][2] * x[2]); s.set(y[0], y[1], y[2]); s.addScaledVector(a, -s.dot(a)).normalize(); }
  let sk = 0; for (const r of R) sk += Math.pow(r.dot(s), 3); if (sk < 0) s.negate();
  return { a, c, s, t0, t1, len: r3(L) };
}
function frameQuat(a, s) { const b = new THREE.Vector3().crossVectors(a, s); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(a, s, b)); }

function bakePts(meshes, M) { const out = [], v = new THREE.Vector3(); for (const m of meshes) { const pos = m.geometry.attributes.position, T = M ? new THREE.Matrix4().multiplyMatrices(M, m.matrixWorld) : m.matrixWorld; for (let i = 0; i < pos.count; i++) out.push(v.fromBufferAttribute(pos, i).clone().applyMatrix4(T)); } return out; }
function centroid(a) { const c = new THREE.Vector3(); a.forEach(p => c.add(p)); return c.divideScalar(Math.max(1, a.length)); }

function build(opt) {
  opt = opt || {};
  const log = {};
  const holder = new THREE.Group(); st.scene.add(holder);
  const fig = SG.Figure.general(st.g, { lod: 'high', color: st.color, shadow: false });
  fig.setPose('idle', 0, { lean: false });
  holder.add(fig.root); holder.updateMatrixWorld(true);
  const B = fig.bones, gripR = fig.sockets.gripR, gripL = fig.sockets.gripL;
  log.boneScales = fig._bones.filter(b => Math.abs(b.scale.x - 1) + Math.abs(b.scale.y - 1) + Math.abs(b.scale.z - 1) > 1e-3).map(b => [b.name, b.scale.toArray().map(r3)]);
  const { body, weapon } = userParts();

  // 1. the user's halberd: shaft line, up direction, blade plane; grip = right fist centre projected on the shaft
  const UP = poleFrame(bakePts(weapon));
  const skin = bakePts(body.filter(m => OPT.skin.test(m.material.name)));
  const fistR = centroid(skin.filter(p => p.y < 1.6 && p.x < -0.3)), fistL = centroid(skin.filter(p => p.y < 1.3 && p.x > 0.2));
  const gripPt = UP.c.clone().addScaledVector(UP.a, fistR.clone().sub(UP.c).dot(UP.a));
  log.user = { axis: UP.a.toArray().map(r3), blade: UP.s.toArray().map(r3), shaftPt: UP.c.toArray().map(r3), len: UP.len, fistR: fistR.toArray().map(r3), fistL: fistL.toArray().map(r3), grip: gripPt.toArray().map(r3) };

  // 2. the game's weapon in the grip's own frame
  const gInv = new THREE.Matrix4().copy(gripR.matrixWorld).invert();
  const GP = poleFrame(bakePts([fig.weaponMesh], gInv));
  const qg = GP.c.clone().addScaledVector(GP.a, -GP.c.dot(GP.a));          // nearest shaft point to the grip origin
  log.game = { axisInGrip: GP.a.toArray().map(r3), bladeInGrip: GP.s.toArray().map(r3), shaftOffset: r3(qg.length()), len: GP.len, gripWorld: wp(gripR).toArray().map(r3) };

  // desired grip pose: game shaft on the user's shaft, blade planes matched
  const Rg = frameQuat(UP.a, UP.s).multiply(frameQuat(GP.a, GP.s).invert());
  const Pg = gripPt.clone().sub(qg.clone().applyQuaternion(Rg));
  const Gw = new THREE.Matrix4().compose(Pg, Rg, new THREE.Vector3(1, 1, 1));
  const Lgrip = new THREE.Matrix4().copy(B.handR.matrixWorld).invert().multiply(gripR.matrixWorld);
  const Hw = Gw.clone().multiply(Lgrip.clone().invert());
  const Hpos = new THREE.Vector3(), Hq = new THREE.Quaternion(), Hs = new THREE.Vector3(); Hw.decompose(Hpos, Hq, Hs);
  // keep the game's idle wrist angle: ideal elbow = hand − forearm length along the wrist's forearm direction
  const fLocal = wp(B.handR).sub(wp(B.foreArmR)).applyQuaternion(wq(B.handR).invert());
  const l2 = wp(B.handR).distanceTo(wp(B.foreArmR));
  const poleR = Hpos.clone().addScaledVector(fLocal.clone().normalize().applyQuaternion(Hq), -l2);
  log.ikR = twoBone(B.upperArmR, B.foreArmR, B.handR, Hpos, poleR);
  setWorldQuat(B.handR, Hq);
  holder.updateMatrixWorld(true);
  log.ikR.gripMiss = r3(wp(gripR).distanceTo(gripPt));

  // left fist: grip socket to the fist centre, elbow kept in its plane
  for (let it = 0; it < 4; it++) {
    const off = wp(gripL).sub(wp(B.handL));
    log.ikL = twoBone(B.upperArmL, B.foreArmL, B.handL, fistL.clone().sub(off), wp(B.foreArmL).add(new THREE.Vector3(0.15, 0, -0.15)));
    holder.updateMatrixWorld(true);
  }
  log.ikL.gripMiss = r3(wp(gripL).distanceTo(fistL));

  // feet: ankle cross-section of the boots
  const low = bakePts(body).filter(p => p.y > 0.13 && p.y < 0.2);
  const ankR = centroid(low.filter(p => p.x < -0.02)), ankL = centroid(low.filter(p => p.x > 0.02));
  log.feet = { userR: ankR.toArray().map(r3), userL: ankL.toArray().map(r3), gameR: wp(B.footR).toArray().map(r3), gameL: wp(B.footL).toArray().map(r3) };
  if (opt.legs !== false) {
    for (const [side, ank] of [['R', ankR], ['L', ankL]]) {
      const T = new THREE.Vector3(ank.x, wp(B['foot' + side]).y, ank.z);
      const fq = wq(B['foot' + side]);
      log['ikLeg' + side] = twoBone(B['thigh' + side], B['shin' + side], B['foot' + side], T, wp(B['shin' + side]).add(new THREE.Vector3(0, 0, 0.3)));
      setWorldQuat(B['foot' + side], fq);
    }
    holder.updateMatrixWorld(true);
  }

  // 3. weights: k nearest points of the game's own body in this same pose
  const gm = fig.mesh, gpos = gm.geometry.attributes.position, gsi = gm.geometry.attributes.skinIndex, gsw = gm.geometry.attributes.skinWeight;
  const N = gpos.count, P = new Float32Array(N * 3), v = new THREE.Vector3();
  for (let i = 0; i < N; i++) { v.fromBufferAttribute(gpos, i); gm.applyBoneTransform(i, v); v.applyMatrix4(gm.matrixWorld); P[3 * i] = v.x; P[3 * i + 1] = v.y; P[3 * i + 2] = v.z; }
  const CELL = 0.04, key = (x, y, z) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512), grid = new Map();
  for (let i = 0; i < N; i++) { const k = key(Math.floor(P[3 * i] / CELL), Math.floor(P[3 * i + 1] / CELL), Math.floor(P[3 * i + 2] / CELL)); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(i); }
  const K = opt.k || 6;
  const knn = (x, y, z) => {
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL), cz = Math.floor(z / CELL), best = [];
    for (let r = 0; r < 14; r++) {
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) !== r) continue;
        const a = grid.get(key(cx + dx, cy + dy, cz + dz)); if (!a) continue;
        for (const i of a) { const d = Math.hypot(P[3 * i] - x, P[3 * i + 1] - y, P[3 * i + 2] - z); if (best.length < K || d < best[best.length - 1][0]) { best.push([d, i]); best.sort((p, q) => p[0] - q[0]); if (best.length > K) best.pop(); } }
      }
      if (best.length >= K && best[best.length - 1][0] < r * CELL) break;
    }
    return best;
  };
  const far = [0, 0, 0, 0], farBy = {}; let maxD = 0;
  const skinMeshes = [];
  const armIdx = new Set(gm.skeleton.bones.map((b, i) => /^(upperArm|foreArm|hand|sh|dl)[LR]$/.test(b.name) ? i : -1).filter(i => i >= 0));
  const bones = gm.skeleton.bones, headIdx = bones.indexOf(B.head), crownY = wp(fig.sockets.headTop).y - 0.05;
  for (const m of body) {
    const geo = m.geometry.clone(); geo.applyMatrix4(m.matrixWorld);
    const pos = geo.attributes.position, n = pos.count, SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4), isCape = /silk:back/i.test(m.material.name);
    for (let i = 0; i < n; i++) {
      const best = knn(pos.getX(i), pos.getY(i), pos.getZ(i)), acc = new Map();
      const d0 = best.length ? best[0][0] : 1; maxD = Math.max(maxD, d0);
      if (d0 > 0.12) { const nm = m.material.name; farBy[nm] = (farBy[nm] || 0) + 1; }
      far[d0 < 0.03 ? 0 : d0 < 0.06 ? 1 : d0 < 0.12 ? 2 : 3]++;
      for (const [d, j] of best) { const w = 1 / Math.pow(d + 0.01, 2); for (let c = 0; c < 4; c++) { const bw = gsw.getComponent(j, c); if (bw > 0) { const bi = gsi.getComponent(j, c); if (isCape && armIdx.has(bi)) continue; acc.set(bi, (acc.get(bi) || 0) + bw * w); } } }
      if (pos.getY(i) > crownY) { acc.clear(); acc.set(headIdx, 1); }            // plumes and crown ride the head rigidly
      const top = [...acc.entries()].sort((p, q) => q[1] - p[1]).slice(0, 4), tot = top.reduce((s, e) => s + e[1], 0) || 1;
      top.forEach(([bi, w], c) => { SI[4 * i + c] = bi; SW[4 * i + c] = w / tot; });
      if (!top.length) { SI[4 * i] = bones.indexOf(B.pelvis); SW[4 * i] = 1; }
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
    const sm = new THREE.SkinnedMesh(geo, userMaterial(m.material)); sm.name = m.name; sm.frustumCulled = false; sm.userData.orig = m.material;
    skinMeshes.push(sm);
  }
  log.nearest = { under3cm: far[0], cm3to6: far[1], cm6to12: far[2], over12: far[3], max: r3(maxD), over12by: farBy };

  // 4. bind at this pose; hide the game's own body and weapon; the user's halberd rides the right grip
  const skel = new THREE.Skeleton(bones);
  const userGroup = new THREE.Group(); userGroup.name = 'user-model'; holder.add(userGroup);
  for (const sm of skinMeshes) { userGroup.add(sm); }
  holder.updateMatrixWorld(true);
  for (const sm of skinMeshes) sm.bind(skel);
  fig.root.traverse(o => { if (o.isMesh) o.visible = false; });
  const wGroup = new THREE.Group(); wGroup.name = 'Sky Piercer';
  for (const m of weapon) { const geo = m.geometry.clone(); geo.applyMatrix4(m.matrixWorld); const wm = new THREE.Mesh(geo, userMaterial(m.material)); wm.name = m.name; wm.frustumCulled = false; wm.userData.orig = m.material; wGroup.add(wm); }
  if (opt.slide !== false) {
    const butt = (pts, o, a) => Math.min(...pts.map(p => p.clone().sub(o).dot(a)));
    const gameButt = butt(bakePts([fig.weaponMesh], gInv), qg, GP.a);            // in grip frame, before the arm moved
    const userButt = butt(bakePts(weapon), gripPt, UP.a);
    const dz = gameButt - userButt;                                              // > 0: the game holds its pole nearer the butt
    wGroup.position.addScaledVector(UP.a, dz);
    log.slide = { gameButtBelowGrip: r3(-gameButt), userButtBelowGrip: r3(-userButt), slideUp: r3(dz) };
  }
  holder.add(wGroup); holder.updateMatrixWorld(true); gripR.attach(wGroup);
  const bindPose = fig._bones.map(b => [b.position.clone(), b.quaternion.clone(), b.scale.clone()]);
  st.rig = { holder, fig, skinMeshes, skel, wGroup, userGroup, bindPose };
  if (opt.skel) holder.add(boneLines(fig));
  holder.position.x = opt.x || 0;
  return log;
}

// game's own figure for side-by-side
function buildRef(x) {
  const holder = new THREE.Group(); st.scene.add(holder);
  const fig = SG.Figure.general(st.g, { lod: 'high', color: st.color, shadow: false });
  fig.setPose('idle', 0, { lean: false });
  holder.add(fig.root); holder.position.x = x || 0; holder.updateMatrixWorld(true);
  st.ref = { holder, fig };
}

function pose(fig, clip, t) { fig.setPose(clip, t, { lean: false }); }

// stage 2 check: rebound model at the binding pose, then the plain idle pose, front and side
function check() {
  const log = build({ skel: true });
  const h = st.rig.holder, shotsAt = () => [0, -90].map(d => { h.rotation.y = d * Math.PI / 180; h.updateMatrixWorld(true); st.skel_update && 0; return snap(); });
  const bindShots = shotsAt();
  pose(st.rig.fig, 'idle', 0); h.updateMatrixWorld(true);
  const idleShots = shotsAt();
  return Object.assign(log, { bind: pair(bindShots, 0.6, [240, 960]), idle: pair(idleShots, 0.6, [240, 960]) });
}

// frames: both figures, same clip, same time
function frames(a) {
  a = a || {};
  if (!st.rig) build({ x: a.side ? 0.95 : 0 });
  if (a.side && !st.ref) buildRef(-0.95);
  const out = {}, seq = [], yaw = (a.yaw != null ? a.yaw : -35) * Math.PI / 180, fps = a.fps || 12;
  for (const h of [st.rig.holder, st.ref && st.ref.holder]) if (h) h.rotation.y = yaw;
  for (const clip of a.clips || ['idle']) {
    const info = st.rig.fig.clipInfo(clip); if (!info) { out[clip + '_missing'] = 1; continue; }
    const n0 = Math.max(6, Math.round(info.dur * fps) + 1), reps = info.loop ? 2 : 1, n = info.loop ? (n0 - 1) * reps : n0, list = [];
    for (let i = 0; i < n; i++) {
      const t = info.loop ? (i % (n0 - 1)) / (n0 - 1) * info.dur : i / (n - 1) * info.dur;
      for (const f of [st.rig.fig, st.ref && st.ref.fig]) if (f) { pose(f, clip, t); if (f.update) f.update(1 / fps); }
      for (const h of [st.rig.holder, st.ref && st.ref.holder]) if (h) h.updateMatrixWorld(true);
      const c = snap();
      if (a.seq) { seq.push(label(c, clip, a)); continue; }
      list.push(a.scale ? pair([c], a.scale) : c.toDataURL('image/png'));
    }
    if (!a.seq) out[clip] = list;
    if (a.seq && a.hold) for (let k = 0; k < a.hold; k++) seq.push(seq[seq.length - 1]);
  }
  if (a.seq) out.seq = seq;
  return out;
}
function label(c, clip, a) {
  const crop = a.crop || [120, 1080], sc = a.scale || 0.6, w = Math.round((crop[1] - crop[0]) * sc), h = Math.round(V * sc);
  const o = document.createElement('canvas'); o.width = w; o.height = h; const x = o.getContext('2d');
  x.drawImage(c, crop[0], 0, crop[1] - crop[0], V, 0, 0, w, h);
  x.fillStyle = '#222'; x.font = 'bold 17px sans-serif'; x.textAlign = 'center'; x.fillText(clip, w / 2, 24);
  x.font = '13px sans-serif'; x.fillStyle = '#555';
  const px = m => (m * PPM + W / 2 - crop[0]) * sc;
  x.fillText("game's " + OPT.general, px(-0.95), h - 8); x.fillText(OPT.glb.split('/').pop() + ', rigged', px(0.95), h - 8);
  return o.toDataURL('image/png');
}

// keyframe sheet: rows of [clip, fraction of its length]; each cell = user's model (right) and the game's Lu Bu (left)
function sheet(a) {
  a = a || {};
  if (!st.rig) build({ x: 0.95 });
  if (!st.ref) buildRef(-0.95);
  const yaw = (a.yaw != null ? a.yaw : -35) * Math.PI / 180;
  st.rig.holder.rotation.y = st.ref.holder.rotation.y = yaw;
  const cells = a.cells || [['idle', 0]], cols = a.cols || 4, sc = a.scale || 0.5, crop = a.crop || [120, 1080];
  const cw = Math.round((crop[1] - crop[0]) * sc), ch = Math.round(V * sc), lab = 22;
  const c = document.createElement('canvas'); c.width = cw * cols; c.height = (ch + lab) * Math.ceil(cells.length / cols);
  const x = c.getContext('2d'); x.fillStyle = '#f1ece2'; x.fillRect(0, 0, c.width, c.height);
  cells.forEach(([clip, f], i) => {
    const info = st.rig.fig.clipInfo(clip) || { dur: 1 }, t = f * info.dur;
    for (const F of [st.rig.fig, st.ref.fig]) pose(F, clip, t);
    st.rig.holder.updateMatrixWorld(true); st.ref.holder.updateMatrixWorld(true);
    const s = snap(), cx = (i % cols) * cw, cy = Math.floor(i / cols) * (ch + lab);
    x.drawImage(s, crop[0], 0, crop[1] - crop[0], V, cx, cy + lab, cw, ch);
    x.fillStyle = '#222'; x.font = '15px sans-serif'; x.fillText(clip + '  t=' + t.toFixed(2) + 's', cx + 8, cy + 16);
    x.strokeStyle = '#c9bfae'; x.strokeRect(cx + 0.5, cy + 0.5, cw - 1, ch + lab - 1);
  });
  return { sheet: c.toDataURL('image/png') };
}

function bake(fig, clip, fps) {
  const info = fig.clipInfo(clip), n = Math.max(2, Math.round(info.dur * fps) + 1), times = new Float32Array(n);
  const bones = fig._bones, qv = bones.map(() => new Float32Array(n * 4)), pv = new Float32Array(n * 3), rv = new Float32Array(n * 3), pel = fig.bones.pelvis;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1) * info.dur; times[i] = t; pose(fig, clip, t);
    bones.forEach((b, j) => b.quaternion.toArray(qv[j], i * 4)); pel.position.toArray(pv, i * 3); bones[0].position.toArray(rv, i * 3);
  }
  const tracks = bones.map((b, j) => new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', times, qv[j]));
  tracks.push(new THREE.VectorKeyframeTrack(pel.name + '.position', times, pv), new THREE.VectorKeyframeTrack(bones[0].name + '.position', times, rv));
  return new THREE.AnimationClip(clip, info.dur, tracks);
}
async function exportRigged(a) {
  a = a || {};
  for (const k of ['rig', 'ref']) if (st[k]) { st.scene.remove(st[k].holder); st[k] = null; }
  build({ x: 0 });
  const { holder, fig, skinMeshes, wGroup, userGroup, bindPose } = st.rig;
  const names = Object.keys(SG.Figure.clips).filter(c => fig.clipInfo(c));
  const clips = names.map(c => bake(fig, c, a.fps || 30));
  fig._bones.forEach((b, j) => { b.position.copy(bindPose[j][0]); b.quaternion.copy(bindPose[j][1]); b.scale.copy(bindPose[j][2]); });
  holder.updateMatrixWorld(true);
  const rootBone = fig._bones[0], info = { rootBoneParent: rootBone.parent && (rootBone.parent.name || rootBone.parent.type), figRootName: fig.root.name };
  const ex = new THREE.Group(); ex.name = OPT.glb.split('/').pop().replace(/\.glb$/i, '') + ' (rigged)'; holder.add(ex); holder.updateMatrixWorld(true);
  ex.attach(rootBone); ex.attach(userGroup);
  for (const m of skinMeshes.concat(wGroup.children)) { const o = m.userData.orig; if (o.map) o.map.colorSpace = THREE.SRGBColorSpace; m.material = o; }
  ex.traverse(o => { if (o !== ex) o.userData = {}; });
  ex.userData = { source: OPT.glb.split('/').pop(), rig: 'Three Kingdoms game skeleton (32 bones), weights copied from the game figure', clips: names.length };
  const { GLTFExporter } = await import('../vendor/GLTFExporter.js');
  const buf = await new Promise((res, rej) => new GLTFExporter().parse(ex, res, rej, { binary: true, animations: clips, onlyVisible: true }));
  const u8 = new Uint8Array(buf); let b64 = ''; for (let i = 0; i < u8.length; i += 0x8000) b64 += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  // reload and check
  const { GLTFLoader: L2 } = await import('./GLTFLoader.js');
  const g2 = await new Promise((res, rej) => new L2().parse(buf, '', res, rej));
  let skinned = 0, joints = 0; g2.scene.traverse(o => { if (o.isSkinnedMesh) { skinned++; joints = o.skeleton.bones.length; } });
  return Object.assign(info, { bytes: u8.length, clips: names.length, reload: { animations: g2.animations.length, skinnedMeshes: skinned, joints }, glb: 'data:model/gltf-binary;base64,' + btoa(b64) });
}

// debug: colour each vertex by its strongest bone, bind pose and one clip pose, front and 3/4
function weightsViz(a) {
  a = a || {};
  if (!st.rig) build({ x: 0 });
  const { holder, fig, skinMeshes, bindPose } = st.rig, names = fig.mesh.skeleton.bones.map(b => b.name);
  const pal = {}, base = { pelvis: 0x7f7f7f, spine: 0x999999, chest: 0xbbbbbb, neck: 0xdddddd, head: 0xffffff, clavL: 0x2244aa, clavR: 0xaa4422, upperArmL: 0x3366ff, upperArmR: 0xff3333, foreArmL: 0x33ccff, foreArmR: 0xff9933, handL: 0x00ffff, handR: 0xffee00, shL: 0x8888ff, shR: 0xff88aa, dlL: 0x5555cc, dlR: 0xcc5555, cape1: 0x226622, cape2: 0x33aa33, cape3: 0x66ff66, skirtF: 0x996633, skirtB: 0x664422 };
  names.forEach(n => pal[n] = new THREE.Color(base[n] != null ? base[n] : 0x000000));
  for (const sm of skinMeshes) {
    const g = sm.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, n = si.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { let bi = 0, bw = -1; for (let c = 0; c < 4; c++) if (sw.getComponent(i, c) > bw) { bw = sw.getComponent(i, c); bi = si.getComponent(i, c); } const k = pal[names[bi]]; col[3 * i] = k.r; col[3 * i + 1] = k.g; col[3 * i + 2] = k.b; }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    sm.material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  }
  st.rig.wGroup.visible = false;
  const shots = [];
  for (const [clip, f] of [[null, 0], [a.clip || 'heavy', a.f != null ? a.f : 0.5]]) {
    if (clip) { const info = fig.clipInfo(clip); pose(fig, clip, f * info.dur); } else fig._bones.forEach((b, j) => { b.position.copy(bindPose[j][0]); b.quaternion.copy(bindPose[j][1]); });
    for (const d of [0, -35]) { holder.rotation.y = d * Math.PI / 180; holder.updateMatrixWorld(true); shots.push(snap()); }
  }
  return { viz: pair(shots, 0.5, [330, 870]) };
}

window.RIG = { setup, diag, overlay, build, check, frames, sheet, exportRigged, weightsViz, st };
window.RIG_READY = true;
